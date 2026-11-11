// src/reversa/zip.js (v0.57.0) — ler um ZIP (e o que é ZIP por dentro: APK, JAR, DOCX...) sem extrair nada para o
// disco: a lista do diretório central, os sinais de arquivo armado (nome que tenta sair da pasta, nomes repetidos,
// descompactação gigante) e a leitura de UMA entrada para a memória, com teto no tamanho de entrada e de saída.
'use strict';

const zlib = require('zlib');
const { crc32 } = require('../crc32');
const { limparTexto } = require('./arquivo');

const MAX_DIRETORIO = 32 * 1024 * 1024;
const MAX_ENTRADAS = 50000;
const MAX_NOME = 1024;
const METODOS = { 0: 'guardado', 8: 'deflate', 9: 'deflate64', 12: 'bzip2', 14: 'lzma', 93: 'zstd', 95: 'xz', 99: 'cifrado (AES)' };

const limpar = (s) => limparTexto(s, MAX_NOME);
const u64 = (buf, p) => Number(buf.readBigUInt64LE(p));

/** Onde está o registro do fim do diretório central (procurado de trás para frente). */
function acharFim(arq) {
  const tam = Math.min(arq.tamanho, 22 + 65535);
  const rabo = arq.ler(arq.tamanho - tam, tam);
  for (let i = rabo.length - 22; i >= 0; i--) {
    if (rabo[i] === 0x50 && rabo[i + 1] === 0x4b && rabo[i + 2] === 0x05 && rabo[i + 3] === 0x06) return { pos: arq.tamanho - tam + i, buf: rabo.subarray(i) };
  }
  return null;
}

/**
 * @param {import('./arquivo').Arquivo} arq
 * @returns {{entradas: Array, total: number, tamanho: number, compactado: number, posDiretorio: number, zip64: boolean, comentario: string, sinais: string[], notas: string[]}}
 */
function lerZip(arq) {
  const fim = acharFim(arq);
  if (!fim) throw new Error('não achei o fim do diretório do ZIP (arquivo cortado, ou não é um ZIP).');
  const notas = [];
  let total = fim.buf.readUInt16LE(10);
  let tamDir = fim.buf.readUInt32LE(12);
  let posDir = fim.buf.readUInt32LE(16);
  const tamComentario = fim.buf.readUInt16LE(20);
  const comentario = limpar(fim.buf.toString('latin1', 22, Math.min(fim.buf.length, 22 + Math.min(tamComentario, 200))));
  let zip64 = false;
  if (total === 0xffff || tamDir === 0xffffffff || posDir === 0xffffffff) {
    const loc = arq.ler(fim.pos - 20, 20);
    if (loc.length === 20 && loc.readUInt32LE(0) === 0x07064b50) {
      const reg = arq.ler(u64(loc, 8), 56);
      if (reg.length === 56 && reg.readUInt32LE(0) === 0x06064b50) { zip64 = true; total = u64(reg, 32); tamDir = u64(reg, 40); posDir = u64(reg, 48); }
    }
    if (!zip64) notas.push('o ZIP diz ser grande (ZIP64), mas não achei o registro: a lista pode estar incompleta.');
  }
  if (!(posDir >= 0 && posDir < arq.tamanho)) throw new Error('o diretório do ZIP aponta para fora do arquivo (arquivo cortado ou corrompido).');
  if (tamDir > MAX_DIRETORIO) notas.push(`o diretório tem ${tamDir} bytes: li os primeiros ${MAX_DIRETORIO}.`);
  const dir = arq.ler(posDir, Math.min(tamDir, MAX_DIRETORIO, arq.tamanho - posDir));
  const entradas = [];
  const vistos = new Map();
  let tamanho = 0;
  let compactado = 0;
  let saindo = 0;
  let repetidos = 0;
  let cifrados = 0;
  for (let p = 0; p + 46 <= dir.length && entradas.length < MAX_ENTRADAS;) {
    if (dir.readUInt32LE(p) !== 0x02014b50) break;
    const flags = dir.readUInt16LE(p + 8);
    const metodo = dir.readUInt16LE(p + 10);
    let comp = dir.readUInt32LE(p + 20);
    let tam = dir.readUInt32LE(p + 24);
    const tamNome = dir.readUInt16LE(p + 28);
    const tamExtra = dir.readUInt16LE(p + 30);
    const tamCom = dir.readUInt16LE(p + 32);
    let posLocal = dir.readUInt32LE(p + 42);
    if (p + 46 + tamNome + tamExtra > dir.length) break;
    const nomeBruto = dir.subarray(p + 46, p + 46 + Math.min(tamNome, MAX_NOME));
    const nome = limpar(nomeBruto.toString(flags & 0x800 ? 'utf8' : 'latin1'));
    // os tamanhos grandes moram no campo extra 0x0001, na ordem: tamanho, compactado, posição
    for (let e = p + 46 + tamNome, fimE = e + tamExtra; e + 4 <= fimE;) {
      const id = dir.readUInt16LE(e);
      const n = dir.readUInt16LE(e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (tam === 0xffffffff && q + 8 <= fimE) { tam = u64(dir, q); q += 8; }
        if (comp === 0xffffffff && q + 8 <= fimE) { comp = u64(dir, q); q += 8; }
        if (posLocal === 0xffffffff && q + 8 <= fimE) posLocal = u64(dir, q);
      }
      e += 4 + n;
    }
    const pasta = nome.endsWith('/');
    const item = { nome, tamanho: tam, compactado: comp, metodo, cifrado: Boolean(flags & 1), posLocal, crc: dir.readUInt32LE(p + 16), pasta };
    entradas.push(item);
    if (!pasta) { tamanho += tam; compactado += comp; }
    if (item.cifrado) cifrados++;
    if (/(^|[\\/])\.\.([\\/]|$)/.test(nome) || /^[\\/]/.test(nome) || /^[A-Za-z]:[\\/]/.test(nome)) saindo++;
    if (vistos.has(nome)) repetidos++; else vistos.set(nome, true);
    p += 46 + tamNome + tamExtra + tamCom;
  }
  if (entradas.length < total) notas.push(`o ZIP diz ter ${total} entradas; li ${entradas.length}.`);
  const sinais = [];
  if (saindo) sinais.push(`${saindo} nome(s) tentam sair da pasta ao extrair ("../" ou caminho absoluto): não extraia com um programa antigo.`);
  if (repetidos) sinais.push(`${repetidos} nome(s) repetido(s): programas diferentes podem ler arquivos diferentes do mesmo ZIP.`);
  if (cifrados) sinais.push(`${cifrados} entrada(s) com senha: o conteúdo não pode ser conferido.`);
  if (tamanho > 1024 ** 3 && compactado > 0 && tamanho / compactado > 200) sinais.push(`descompactado ele ocupa ${Math.round(tamanho / compactado)} vezes mais (${Math.round(tamanho / 1024 ** 2)} MB): pode ser uma bomba de descompactação.`);
  return { entradas, total: entradas.length, tamanho, compactado, posDiretorio: posDir, zip64, comentario, sinais, notas };
}

/**
 * O conteúdo de UMA entrada, na memória. Recusa o que passa do teto (na entrada e na saída), o que tem senha e os
 * métodos que não são "guardado" nem "deflate". Confere o CRC.
 */
function extrair(arq, entrada, { max = 16 * 1024 * 1024 } = {}) {
  if (entrada.cifrado) throw new Error(`${entrada.nome} tem senha.`);
  if (entrada.metodo !== 0 && entrada.metodo !== 8) throw new Error(`${entrada.nome} usa um método de compactação que não leio (${METODOS[entrada.metodo] || entrada.metodo}).`);
  if (entrada.tamanho > max || entrada.compactado > max) throw new Error(`${entrada.nome} é grande demais para analisar aqui (${entrada.tamanho} bytes; o teto é ${max}).`);
  const cab = arq.ler(entrada.posLocal, 30);
  if (cab.length < 30 || cab.readUInt32LE(0) !== 0x04034b50) throw new Error(`a entrada ${entrada.nome} aponta para um lugar que não é um arquivo do ZIP.`);
  const dados = arq.ler(entrada.posLocal + 30 + cab.readUInt16LE(26) + cab.readUInt16LE(28), entrada.compactado);
  if (dados.length < entrada.compactado) throw new Error(`a entrada ${entrada.nome} está cortada.`);
  let saida;
  if (entrada.metodo === 0) saida = dados;
  else {
    try { saida = zlib.inflateRawSync(dados, { maxOutputLength: max }); } catch (e) { throw new Error(`não consegui descompactar ${entrada.nome} (${e.code || e.message}).`, { cause: e }); }
  }
  if (saida.length !== entrada.tamanho) throw new Error(`${entrada.nome} tem ${saida.length} bytes, mas o ZIP dizia ${entrada.tamanho}.`);
  if (crc32(saida) !== entrada.crc) throw new Error(`${entrada.nome} não confere com o CRC do ZIP (arquivo corrompido ou adulterado).`);
  return saida;
}

/**
 * O bloco de assinatura do APK, que fica logo antes do diretório central: os esquemas presentes (v2, v3...) e o
 * primeiro certificado de quem assinou. null quando não há bloco.
 */
function blocoDeAssinatura(arq, posDiretorio) {
  const rabo = arq.ler(posDiretorio - 24, 24);
  if (rabo.length < 24 || rabo.toString('latin1', 8, 24) !== 'APK Sig Block 42') return null;
  const tam = u64(rabo, 0);
  if (!(tam >= 24 && tam <= 16 * 1024 * 1024 && posDiretorio - tam - 8 >= 0)) return { esquemas: [], certificado: null };
  const bloco = arq.ler(posDiretorio - tam, tam - 24); // os pares, sem o tamanho e a marca do fim
  const NOMES = { 0x7109871a: 'v2', 0xf05368c0: 'v3', 0x1b93ad61: 'v3.1' };
  const esquemas = [];
  let certificado = null;
  for (let p = 0; p + 12 <= bloco.length;) {
    const n = u64(bloco, p);
    if (!(n >= 4 && p + 8 + n <= bloco.length)) break;
    const id = bloco.readUInt32LE(p + 8);
    if (NOMES[id]) {
      esquemas.push(NOMES[id]);
      if (!certificado) certificado = primeiroCertificado(bloco.subarray(p + 12, p + 8 + n));
    }
    p += 8 + n;
  }
  return { esquemas, certificado };
}

/** Dentro do valor v2/v3: signatários > primeiro > dados assinados > (resumos) > certificados > primeiro. */
function primeiroCertificado(valor) {
  const pedaco = (buf, p) => {
    if (p + 4 > buf.length) return null;
    const n = buf.readUInt32LE(p);
    return p + 4 + n <= buf.length ? { dados: buf.subarray(p + 4, p + 4 + n), fim: p + 4 + n } : null;
  };
  const signatarios = pedaco(valor, 0);
  const primeiro = signatarios && pedaco(signatarios.dados, 0);
  const assinados = primeiro && pedaco(primeiro.dados, 0);
  const resumos = assinados && pedaco(assinados.dados, 0);
  const certificados = resumos && pedaco(assinados.dados, resumos.fim);
  const cert = certificados && pedaco(certificados.dados, 0);
  return cert && cert.dados.length ? Buffer.from(cert.dados) : null;
}

module.exports = { lerZip, extrair, blocoDeAssinatura, primeiroCertificado, METODOS, MAX_ENTRADAS };
