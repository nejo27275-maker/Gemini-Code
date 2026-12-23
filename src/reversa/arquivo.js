// src/reversa/arquivo.js (v0.57.0) — abrir um arquivo para ANALISAR (nunca para executar) e as leituras gerais:
// que tipo de arquivo é (pela assinatura, não pelo nome), os resumos (SHA-256, MD5) e a entropia, os textos que há
// dentro (ASCII e UTF-16), o hexdump de um trecho e a comparação de dois arquivos.
// Tudo com limite: cada leitura é um trecho de tamanho conhecido, dentro do arquivo; um número que veio do próprio
// arquivo (um tamanho, um deslocamento) nunca decide sozinho quanto ler. Um arquivo de segredos do gemini-code não abre.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MIB = 1024 * 1024;
const PEDACO = MIB;
const MAX_LEITURA = 64 * MIB; // o maior trecho que alguém pode pedir de uma vez
const MAX_RESUMO = 2048 * MIB; // acima disso, sem SHA-256 (levaria minutos num celular)
const MAX_TEXTOS_BYTES = 64 * MIB; // onde procurar textos
const MAX_COMPARAR = 256 * MIB;
const MAX_HEX = 4096;
const TEXTO_MAX = 4096; // de um texto maior que isso, guarda só o começo (ele conta uma vez, como no "strings")
const TIPOS_DE_TEXTO = ['todos', 'enderecos', 'emails', 'caminhos', 'sinais'];

const respirar = () => new Promise((r) => setImmediate(r));

/**
 * Texto que saiu de dentro de um arquivo, pronto para mostrar: sem caracteres de controle (C0, DEL, C1) e sem os que
 * invertem a direção da escrita (com eles um nome pode aparecer diferente do que é). Mais que `max`, corta com "…".
 */
function limparTexto(s, max = 200) {
  let limpo = '';
  for (const c of String(s ?? '')) {
    const cp = c.codePointAt(0);
    limpo += cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069) ? '?' : c;
    if (limpo.length > max) return `${limpo.slice(0, max)}…`;
  }
  return limpo;
}

/** Um arquivo aberto só para leitura, com as leituras sempre dentro dele. */
class Arquivo {
  constructor(caminho, fd, tamanho) {
    this.caminho = caminho;
    this.fd = fd;
    this.tamanho = tamanho;
  }

  /** Até `n` bytes a partir de `pos`. Fora do arquivo (ou com números ruins), devolve vazio em vez de lançar. */
  ler(pos, n) {
    if (this.fd === null || !Number.isFinite(pos) || !Number.isFinite(n) || pos < 0 || n <= 0 || pos >= this.tamanho) return Buffer.alloc(0);
    const quanto = Math.min(Math.floor(n), MAX_LEITURA, this.tamanho - Math.floor(pos));
    const buf = Buffer.alloc(quanto);
    const lidos = fs.readSync(this.fd, buf, 0, quanto, Math.floor(pos));
    return lidos === quanto ? buf : buf.subarray(0, lidos);
  }

  fechar() {
    if (this.fd !== null) { try { fs.closeSync(this.fd); } catch { /* já fechado */ } this.fd = null; }
  }
}

/** Um arquivo que já está na memória (uma entrada tirada de dentro de um ZIP): as mesmas leituras, com o mesmo cuidado. */
class ArquivoNaMemoria {
  constructor(caminho, buf) {
    this.caminho = caminho;
    this.buf = buf;
    this.tamanho = buf.length;
    this.naMemoria = true;
  }

  ler(pos, n) {
    if (!Number.isFinite(pos) || !Number.isFinite(n) || pos < 0 || n <= 0 || pos >= this.tamanho) return Buffer.alloc(0);
    const de = Math.floor(pos);
    return this.buf.subarray(de, de + Math.min(Math.floor(n), MAX_LEITURA, this.tamanho - de));
  }

  fechar() { /* nada a fechar */ }
}

const FORA_DO_DISCO = ['/proc/', '/sys/', '/dev/'];

/**
 * Abre o arquivo para análise. Recusa pasta, dispositivo, o que guarda segredos do gemini-code e o que não é arquivo
 * em disco (/proc, /sys, /dev). O arquivo aberto é o caminho já sem links: trocar o arquivo por um link no meio do
 * caminho não muda o que foi conferido.
 */
function abrir(caminho, { cwd = process.cwd() } = {}) {
  if (typeof caminho !== 'string' || !caminho.trim()) throw new Error('informe o arquivo.');
  if (caminho.includes('\0')) throw new Error('o caminho tem um caractere nulo: isso não é um caminho válido.');
  const { isSecret } = require('../tools/protectedPaths');
  const abs = path.resolve(cwd, caminho);
  if (isSecret(abs)) throw new Error('esse arquivo guarda segredos do gemini-code e não pode ser analisado.');
  let real;
  try { real = fs.realpathSync(abs); } catch (e) { throw new Error(`não encontrei ${caminho}.`, { cause: e }); }
  if (isSecret(real)) throw new Error('esse arquivo guarda segredos do gemini-code e não pode ser analisado.');
  if (FORA_DO_DISCO.some((p) => real.startsWith(p))) throw new Error(`${caminho} não é um arquivo em disco (${real.split('/').slice(0, 2).join('/')}): a análise é para arquivos de verdade.`);
  let fd;
  try {
    fd = fs.openSync(real, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  } catch (e) {
    if (e.code === 'EISDIR') throw new Error(`${caminho} é uma pasta: informe um arquivo.`, { cause: e });
    if (e.code === 'EACCES' || e.code === 'EPERM') throw new Error(`sem permissão para ler ${caminho}.`, { cause: e });
    throw new Error(`não consegui abrir ${caminho} (${e.code || e.message}).`, { cause: e });
  }
  let st;
  try { st = fs.fstatSync(fd); } catch (e) { fs.closeSync(fd); throw new Error(`não consegui ler ${caminho} (${e.code || e.message}).`, { cause: e }); }
  if (st.isDirectory()) { fs.closeSync(fd); throw new Error(`${caminho} é uma pasta: informe um arquivo.`); }
  if (!st.isFile()) { fs.closeSync(fd); throw new Error(`${caminho} não é um arquivo comum (é um dispositivo, um soquete ou um canal).`); }
  return new Arquivo(real, fd, st.size);
}

/**
 * Abre, usa e fecha (mesmo com erro). v0.106.0: `caminho` pode ser um ArquivoNaMemoria já pronto (a versão web: o
 * arquivo que a pessoa escolheu no navegador, lido só na memória da página), e aí nada do disco é tocado.
 */
async function comArquivo(caminho, opcoes, fn) {
  const arq = caminho instanceof ArquivoNaMemoria ? caminho : abrir(caminho, opcoes);
  try { return await fn(arq); } finally { arq.fechar(); }
}

// ---------------------------------------------------------------------------
// Que arquivo é este
// ---------------------------------------------------------------------------
const b = (...bytes) => Buffer.from(bytes);
const t = (texto) => Buffer.from(texto, 'latin1');
// [onde, assinatura, tipo, o que é]
const ASSINATURAS = [
  [0, b(0x7f, 0x45, 0x4c, 0x46), 'elf', 'programa ou biblioteca ELF (Linux, Android)'],
  [0, t('dex\n'), 'dex', 'código de app Android (DEX)'],
  [0, t('dey\n'), 'odex', 'código de app Android otimizado (ODEX)'],
  [0, b(0x03, 0x00, 0x08, 0x00), 'axml', 'XML binário do Android (AndroidManifest compilado)'],
  [0, b(0x02, 0x00, 0x0c, 0x00), 'arsc', 'tabela de recursos do Android (resources.arsc)'],
  [0, t('PK\x03\x04'), 'zip', 'arquivo ZIP'],
  [0, t('PK\x05\x06'), 'zip', 'arquivo ZIP vazio'],
  [0, b(0xfe, 0xed, 0xfa, 0xce), 'macho', 'programa Mach-O de 32 bits (macOS, iOS)'],
  [0, b(0xfe, 0xed, 0xfa, 0xcf), 'macho', 'programa Mach-O de 64 bits (macOS, iOS)'],
  [0, b(0xce, 0xfa, 0xed, 0xfe), 'macho', 'programa Mach-O de 32 bits (macOS, iOS)'],
  [0, b(0xcf, 0xfa, 0xed, 0xfe), 'macho', 'programa Mach-O de 64 bits (macOS, iOS)'],
  [0, t('\0asm'), 'wasm', 'módulo WebAssembly'],
  [0, b(0x1b, 0x4c, 0x75, 0x61), 'lua', 'Lua compilado (bytecode)'],
  [0, b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), 'png', 'imagem PNG'],
  [0, b(0xff, 0xd8, 0xff), 'jpeg', 'imagem JPEG'],
  [0, t('GIF87a'), 'gif', 'imagem GIF'],
  [0, t('GIF89a'), 'gif', 'imagem GIF'],
  [0, t('BM'), 'bmp', 'imagem BMP'],
  [0, t('II*\0'), 'tiff', 'imagem TIFF'],
  [0, t('MM\0*'), 'tiff', 'imagem TIFF'],
  [0, t('8BPS'), 'psd', 'imagem do Photoshop'],
  [0, t('%PDF-'), 'pdf', 'documento PDF'],
  [0, b(0x1f, 0x8b), 'gzip', 'arquivo compactado gzip'],
  [0, t('BZh'), 'bzip2', 'arquivo compactado bzip2'],
  [0, b(0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00), 'xz', 'arquivo compactado xz'],
  [0, b(0x28, 0xb5, 0x2f, 0xfd), 'zstd', 'arquivo compactado zstd'],
  [0, b(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c), '7z', 'arquivo 7-Zip'],
  [0, t('Rar!\x1a\x07'), 'rar', 'arquivo RAR'],
  [0, t('MSCF'), 'cab', 'arquivo CAB (Windows)'],
  [0, b(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), 'ole', 'documento antigo do Office ou instalador MSI (OLE)'],
  [0, t('!<arch>\ndebian-binary'), 'deb', 'pacote Debian (.deb)'],
  [0, t('!<arch>\n'), 'ar', 'arquivo ar (biblioteca estática .a)'],
  [0, b(0xed, 0xab, 0xee, 0xdb), 'rpm', 'pacote RPM'],
  [0, t('SQLite format 3\0'), 'sqlite', 'banco de dados SQLite'],
  [0, t('ANDROID!'), 'bootimg', 'imagem de boot do Android'],
  [0, b(0x3a, 0xff, 0x26, 0xed), 'sparse', 'imagem esparsa do Android'],
  [0, t('hsqs'), 'squashfs', 'sistema de arquivos SquashFS (firmware)'],
  [0, b(0x27, 0x05, 0x19, 0x56), 'uimage', 'imagem U-Boot (firmware)'],
  [0, t('OggS'), 'ogg', 'áudio ou vídeo Ogg'],
  [0, t('fLaC'), 'flac', 'áudio FLAC'],
  [0, t('ID3'), 'mp3', 'áudio MP3'],
  [0, b(0x1a, 0x45, 0xdf, 0xa3), 'matroska', 'vídeo Matroska ou WebM'],
  [0, t('wOFF'), 'woff', 'fonte WOFF'],
  [0, t('wOF2'), 'woff2', 'fonte WOFF2'],
  [0, t('OTTO'), 'otf', 'fonte OpenType'],
  [0, b(0x00, 0x01, 0x00, 0x00, 0x00), 'ttf', 'fonte TrueType'],
  [0, b(0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00), 'lnk', 'atalho do Windows (.lnk)'],
  [0, t('-----BEGIN '), 'pem', 'chave ou certificado em texto (PEM)'],
  [257, t('ustar'), 'tar', 'arquivo tar'],
  [0x8001, t('CD001'), 'iso', 'imagem de disco ISO'],
];
const MAQUINAS_ELF = { 3: 'x86 (32 bits)', 62: 'x86-64', 40: 'ARM (32 bits)', 183: 'ARM64', 8: 'MIPS', 243: 'RISC-V', 20: 'PowerPC', 21: 'PowerPC64', 22: 'S390', 2: 'SPARC', 258: 'LoongArch' };
const TIPOS_ELF = { 1: 'objeto (.o)', 2: 'executável', 3: 'biblioteca ou executável PIE', 4: 'despejo de memória (core)' };

/** Só o que dá para dizer pelos primeiros bytes. Puro: `cab` são os primeiros bytes, `extra(pos, n)` lê outros. */
function identificarBytes(cab, extra = () => Buffer.alloc(0)) {
  const em = (pos, assinatura) => {
    const pedaco = pos + assinatura.length <= cab.length ? cab.subarray(pos, pos + assinatura.length) : extra(pos, assinatura.length);
    return pedaco.length === assinatura.length && pedaco.equals(assinatura);
  };
  if (!cab.length) return { tipo: 'vazio', descricao: 'arquivo vazio' };
  // MZ: programa do Windows (PE) ou do DOS
  if (cab.length >= 0x40 && cab[0] === 0x4d && cab[1] === 0x5a) {
    const pos = cab.readUInt32LE(0x3c);
    return em(pos, t('PE\0\0')) ? { tipo: 'pe', descricao: 'programa ou biblioteca do Windows (PE: .exe, .dll)' } : { tipo: 'mz', descricao: 'programa do DOS (MZ, sem cabeçalho PE)' };
  }
  // CAFEBABE: Java (.class) ou Mach-O universal. No .class, depois vêm as versões (o número grande é >= 45).
  if (cab.length >= 8 && cab.readUInt32BE(0) === 0xcafebabe) {
    return cab.readUInt32BE(4) < 40 ? { tipo: 'macho', descricao: 'programa Mach-O universal (macOS, várias arquiteturas)' } : { tipo: 'class', descricao: `classe Java compilada (.class, versão ${cab.readUInt16BE(6)})` };
  }
  if (cab.length >= 12 && cab.subarray(0, 4).equals(t('RIFF'))) {
    const forma = cab.toString('latin1', 8, 12);
    const nomes = { WEBP: ['webp', 'imagem WebP'], WAVE: ['wav', 'áudio WAV'], 'AVI ': ['avi', 'vídeo AVI'] };
    return nomes[forma] ? { tipo: nomes[forma][0], descricao: nomes[forma][1] } : { tipo: 'riff', descricao: 'arquivo RIFF' };
  }
  if (cab.length >= 12 && cab.subarray(4, 8).equals(t('ftyp'))) return { tipo: 'mp4', descricao: 'vídeo ou áudio MP4/MOV/M4A/HEIC' };
  for (const [pos, assinatura, tipo, descricao] of ASSINATURAS) {
    if (!em(pos, assinatura)) continue;
    if (tipo === 'elf' && cab.length >= 20) {
      const le = cab[5] !== 2;
      const u16 = (p) => (le ? cab.readUInt16LE(p) : cab.readUInt16BE(p));
      const maquina = MAQUINAS_ELF[u16(18)] || `máquina ${u16(18)}`;
      return { tipo, descricao: `ELF de ${cab[4] === 2 ? 64 : 32} bits, ${maquina}: ${TIPOS_ELF[u16(16)] || 'tipo desconhecido'}` };
    }
    return { tipo, descricao };
  }
  // script ou texto?
  const amostra = cab.subarray(0, Math.min(cab.length, 4096));
  if (amostra[0] === 0x23 && amostra[1] === 0x21) {
    const linha = amostra.toString('latin1').split('\n')[0].slice(2).trim().slice(0, 80);
    return { tipo: 'script', descricao: `script (roda com: ${linha.replace(/[^\x20-\x7e]/g, '?') || '?'})` };
  }
  let ruins = 0;
  for (const c of amostra) if (c === 0 || (c < 0x09) || (c > 0x0d && c < 0x20 && c !== 0x1b)) ruins++;
  if (ruins === 0) {
    const s = amostra.toString('utf8').trimStart();
    if (/^<\?xml|^<!DOCTYPE|^<html|^<svg/i.test(s)) return { tipo: 'texto', descricao: 'texto XML ou HTML' };
    if (/^[{[]/.test(s)) return { tipo: 'texto', descricao: 'texto (parece JSON)' };
    return { tipo: 'texto', descricao: 'texto' };
  }
  return { tipo: 'desconhecido', descricao: 'formato não reconhecido pela assinatura' };
}

/** A entropia (0 a 8 bits por byte) de uma contagem de bytes. */
function entropiaDaContagem(contagem, total) {
  if (!total) return 0;
  let e = 0;
  for (let i = 0; i < 256; i++) {
    if (!contagem[i]) continue;
    const p = contagem[i] / total;
    e -= p * Math.log2(p);
  }
  return e;
}
function entropia(buf) {
  const contagem = new Float64Array(256);
  for (let i = 0; i < buf.length; i++) contagem[buf[i]]++;
  return entropiaDaContagem(contagem, buf.length);
}
/** O que a entropia sugere, em palavras. */
function lerEntropia(e) {
  if (e >= 7.5) return 'muito alta: parece compactado ou cifrado';
  if (e >= 6.8) return 'alta: código compactado, mídia ou dados densos';
  if (e >= 4.5) return 'normal para código ou dados';
  if (e >= 1) return 'baixa: texto simples ou muito espaço repetido';
  return 'quase tudo igual (zeros ou um byte repetido)';
}

/** SHA-256, MD5 e entropia, lendo o arquivo aos pedaços (sem prender o programa). */
async function resumir(arq, { maxBytes = MAX_RESUMO } = {}) {
  if (arq.tamanho > maxBytes) return { sha256: null, md5: null, entropia: null, grandeDemais: true };
  const sha = crypto.createHash('sha256');
  let md5 = null;
  try { md5 = crypto.createHash('md5'); } catch { /* sem MD5 neste Node (modo FIPS): fica só o SHA-256 */ }
  const contagem = new Float64Array(256);
  let total = 0;
  for (let pos = 0, i = 0; pos < arq.tamanho; pos += PEDACO, i++) {
    const p = arq.ler(pos, PEDACO);
    if (!p.length) break;
    sha.update(p);
    if (md5) md5.update(p);
    for (let k = 0; k < p.length; k++) contagem[p[k]]++;
    total += p.length;
    if (i % 8 === 7) await respirar();
  }
  return { sha256: sha.digest('hex'), md5: md5 ? md5.digest('hex') : null, entropia: entropiaDaContagem(contagem, total), grandeDemais: false };
}

// ---------------------------------------------------------------------------
// Os textos de dentro do arquivo
// ---------------------------------------------------------------------------
const imprimivel = (c) => (c >= 0x20 && c <= 0x7e) || c === 0x09;
const RE_URL = /\b(?:https?|ftp|wss?|file|content|market|intent):\/\/[^\s"'<>\\^`{|}]{3,}/gi;
const RE_IP = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
const RE_EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,6}\.[A-Za-z]{2,24}/g;
const RE_CAMINHO = /^(?:[A-Za-z]:\\[^\s]{2,}|(?:\.{0,2}\/)[\w.+@-]+(?:\/[\w.+@%-]+)+)/;
// palavras que valem um olhar numa análise (segredos embutidos, comandos, rede); achar uma delas não prova nada
const RE_SINAL = /passw(?:or)?d|senha|secret|token|api[_-]?key|private[ _-]?key|BEGIN [A-Z ]*PRIVATE KEY|authorization|bearer |credential|\/bin\/(?:ba)?sh|cmd\.exe|powershell|\bsu\b|chmod |\bwget |\bcurl |nc -e|base64 -d|\/etc\/passwd|\/etc\/shadow|\.onion|bitcoin|wallet|keylog|ransom|encrypt|decrypt|debugger|frida|xposed|magisk|emulator|virtualbox|vmware|sandbox|root(?:ed|kit)?\b/i;

const ipValido = (s) => s.split('.').every((p) => p.length <= 3 && Number(p) <= 255) && s !== '0.0.0.0';

/**
 * Procura textos (sequências de `min` ou mais caracteres de tela) em ASCII e em UTF-16, como o "strings".
 * `tipo`: "todos" ou só os que têm endereços (URLs, IPs), e-mails, caminhos de arquivo ou sinais (palavras que valem um
 * olhar). `filtro`: só os que contêm esse texto (sem diferenciar maiúsculas). O resultado junta os repetidos.
 * @returns {Promise<{itens: Array<{pos: number, texto: string, vezes: number, largo: boolean}>, total: number, unicos: number, cortado: boolean, lidos: number}>}
 */
async function textos(arq, { min = 4, limite = 200, filtro = '', tipo = 'todos', inicio = 0, tamanho = MAX_TEXTOS_BYTES } = {}) {
  const minimo = Math.min(64, Math.max(3, Math.floor(Number(min)) || 4));
  const maxItens = Math.min(1000, Math.max(1, Math.floor(Number(limite)) || 200));
  if (!TIPOS_DE_TEXTO.includes(tipo)) throw new Error(`tipo de texto desconhecido: use ${TIPOS_DE_TEXTO.join(', ')}.`);
  const alvo = String(filtro || '').toLowerCase().slice(0, 200);
  const de = Math.max(0, Math.floor(Number(inicio)) || 0);
  const ate = Math.min(arq.tamanho, de + Math.min(MAX_TEXTOS_BYTES, Math.max(1, Math.floor(Number(tamanho)) || MAX_TEXTOS_BYTES)));
  const vistos = new Map();
  const itens = [];
  let total = 0;
  let totalAscii = 0;
  let totalLargo = 0;
  // `longo`: o texto passou de TEXTO_MAX caracteres; ele conta UMA vez (como no "strings"), e guarda só o começo
  const guardar = (pos, texto, largo, longo = false) => {
    let valores = [texto];
    if (tipo === 'enderecos') {
      // um IP que já está dentro de um endereço não conta de novo
      const urls = texto.match(RE_URL) || [];
      valores = [...urls, ...(texto.replace(RE_URL, ' ').match(RE_IP) || []).filter(ipValido)];
    }
    if (tipo === 'emails') valores = texto.match(RE_EMAIL) || [];
    else if (tipo === 'caminhos') valores = RE_CAMINHO.test(texto) ? [texto] : [];
    else if (tipo === 'sinais') valores = RE_SINAL.test(texto) ? [texto] : [];
    for (const v of valores) {
      if (alvo && !v.toLowerCase().includes(alvo)) continue;
      total++;
      if (largo) totalLargo++; else totalAscii++;
      const ja = vistos.get(v);
      if (ja) { ja.vezes++; continue; }
      const item = { pos, texto: v, vezes: 1, largo, ...(longo && tipo === 'todos' ? { longo: true } : {}) };
      if (vistos.size < 200000) vistos.set(v, item);
      if (itens.length < maxItens) itens.push(item);
    }
  };
  // ASCII: o estado atravessa os pedaços. Um texto comprido continua sendo UM texto: guarda o começo (até TEXTO_MAX)
  // e conta o tamanho todo — antes ele virava vários, e a conta não batia com a do "strings".
  let aIni = -1;
  let aTexto = '';
  let aTam = 0;
  const acrescentarAscii = (p, inicioNoPedaco, fimNoPedaco) => {
    aTam += fimNoPedaco - inicioNoPedaco;
    if (aTexto.length < TEXTO_MAX) aTexto += p.toString('latin1', inicioNoPedaco, Math.min(fimNoPedaco, inicioNoPedaco + TEXTO_MAX - aTexto.length));
  };
  const fecharAscii = () => {
    if (aIni >= 0 && aTam >= minimo) guardar(aIni, aTexto, false, aTam > aTexto.length);
    aIni = -1; aTexto = ''; aTam = 0;
  };
  // UTF-16 (um byte de tela, um zero): sobra no máximo 1 byte de um pedaço para o outro
  let lIni = -1;
  let lTexto = '';
  let lTam = 0;
  const fecharLargo = () => {
    if (lIni >= 0 && lTam >= minimo) guardar(lIni, lTexto, true, lTam > lTexto.length);
    lIni = -1; lTexto = ''; lTam = 0;
  };
  let sobra = Buffer.alloc(0);
  for (let pos = de, i = 0; pos < ate; pos += PEDACO, i++) {
    const p = arq.ler(pos, Math.min(PEDACO, ate - pos));
    if (!p.length) break;
    let comeco = -1; // onde o texto em andamento começou NESTE pedaço
    for (let k = 0; k < p.length; k++) {
      if (imprimivel(p[k])) {
        if (comeco < 0) comeco = k;
        if (aIni < 0) aIni = pos + k;
      } else if (aIni >= 0) {
        if (comeco >= 0) acrescentarAscii(p, comeco, k);
        fecharAscii();
        comeco = -1;
      }
    }
    if (comeco >= 0) acrescentarAscii(p, comeco, p.length);
    // UTF-16
    const d = sobra.length ? Buffer.concat([sobra, p]) : p;
    const base = pos - sobra.length;
    let k = 0;
    while (k + 1 < d.length) {
      if (imprimivel(d[k]) && d[k + 1] === 0) {
        if (lIni < 0) lIni = base + k;
        if (lTexto.length < TEXTO_MAX) lTexto += String.fromCharCode(d[k]);
        lTam++;
        k += 2;
      } else {
        if (lIni >= 0) fecharLargo();
        k += 1;
      }
    }
    sobra = k < d.length ? Buffer.from(d.subarray(k)) : Buffer.alloc(0);
    if (i % 8 === 7) await respirar();
  }
  fecharAscii();
  fecharLargo();
  return { itens, total, totalAscii, totalLargo, unicos: vistos.size, cortado: ate < arq.tamanho || de > 0, lidos: ate - de };
}

// ---------------------------------------------------------------------------
// Hexdump e comparação
// ---------------------------------------------------------------------------
/** As linhas de um hexdump clássico: posição, 16 bytes em hexadecimal e os caracteres de tela. Puro. */
function hexdump(buf, base = 0) {
  const linhas = [];
  for (let i = 0; i < buf.length; i += 16) {
    const p = buf.subarray(i, i + 16);
    const hex = Array.from(p, (c) => c.toString(16).padStart(2, '0'));
    const meio = `${hex.slice(0, 8).join(' ')}  ${hex.slice(8).join(' ')}`.trimEnd();
    const tela = Array.from(p, (c) => (c >= 0x20 && c <= 0x7e ? String.fromCharCode(c) : '.')).join('');
    linhas.push(`${(base + i).toString(16).padStart(8, '0')}  ${meio.padEnd(49)} |${tela}|`);
  }
  return linhas;
}

/** "0x1f40", "8000", 8000 -> número (posição ou tamanho). */
function lerNumero(v, rotulo, { min = 0, max = Number.MAX_SAFE_INTEGER, padrao } = {}) {
  if (v === undefined || v === null || v === '') {
    if (padrao !== undefined) return padrao;
    throw new Error(`informe ${rotulo}.`);
  }
  const s = String(v).trim().toLowerCase();
  const n = /^0x[0-9a-f]+$/.test(s) ? parseInt(s, 16) : (/^\d+$/.test(s) ? Number(s) : NaN);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`${rotulo} precisa ser um número de ${min} a ${max} (decimal ou 0x... hexadecimal).`);
  return n;
}

/**
 * Compara dois arquivos byte a byte: onde começam a diferir, quantos bytes mudaram e os primeiros trechos diferentes.
 * @returns {Promise<{iguais: boolean, tamanhos: [number, number], primeiro: number|null, diferentes: number, trechos: Array<{pos, tamanho, a: string, b: string}>, cortado: boolean}>}
 */
async function comparar(a, bArq, { maxTrechos = 20, maxBytes = MAX_COMPARAR } = {}) {
  const comum = Math.min(a.tamanho, bArq.tamanho);
  const ate = Math.min(comum, maxBytes);
  const trechos = [];
  let diferentes = 0;
  let primeiro = null;
  let aberto = null; // o trecho diferente que ainda pode crescer
  const fecharTrecho = () => {
    if (!aberto) return;
    if (trechos.length < maxTrechos) {
      const n = Math.min(16, aberto.fim - aberto.ini);
      trechos.push({ pos: aberto.ini, tamanho: aberto.fim - aberto.ini, a: a.ler(aberto.ini, n).toString('hex'), b: bArq.ler(aberto.ini, n).toString('hex') });
    }
    aberto = null;
  };
  for (let pos = 0, i = 0; pos < ate; pos += PEDACO, i++) {
    const n = Math.min(PEDACO, ate - pos);
    const pa = a.ler(pos, n);
    const pb = bArq.ler(pos, n);
    const m = Math.min(pa.length, pb.length);
    if (!m) break;
    if (!(m === pa.length && m === pb.length && pa.equals(pb))) {
      for (let k = 0; k < m; k++) {
        if (pa[k] === pb[k]) continue;
        const onde = pos + k;
        diferentes++;
        if (primeiro === null) primeiro = onde;
        // diferenças a menos de 8 bytes uma da outra contam como o mesmo trecho
        if (aberto && onde - aberto.fim <= 8) aberto.fim = onde + 1;
        else { fecharTrecho(); aberto = { ini: onde, fim: onde + 1 }; }
      }
    }
    if (i % 8 === 7) await respirar();
  }
  fecharTrecho();
  if (primeiro === null && a.tamanho !== bArq.tamanho && ate === comum) primeiro = comum;
  return { iguais: a.tamanho === bArq.tamanho && diferentes === 0 && ate === comum, tamanhos: [a.tamanho, bArq.tamanho], primeiro, diferentes, trechos, cortado: ate < comum };
}

// ---------------------------------------------------------------------------
// Mapa de entropia, busca de bytes e arquivos escondidos dentro de outro
// ---------------------------------------------------------------------------
/**
 * A entropia de cada pedaço do arquivo, do começo ao fim: mostra onde há texto, código e trechos compactados ou
 * cifrados. Num arquivo grande, cada pedaço é medido por uma amostra do começo dele.
 * @returns {Promise<Array<{pos: number, tamanho: number, entropia: number}>>}
 */
async function mapaDeEntropia(arq, { blocos = 32, amostra = MIB } = {}) {
  const n = Math.min(128, Math.max(4, Math.floor(Number(blocos)) || 32));
  if (!arq.tamanho) return [];
  const tam = Math.max(256, Math.ceil(arq.tamanho / n));
  const mapa = [];
  for (let pos = 0, i = 0; pos < arq.tamanho; pos += tam, i++) {
    const tamanho = Math.min(tam, arq.tamanho - pos);
    mapa.push({ pos, tamanho, entropia: entropia(arq.ler(pos, Math.min(tamanho, amostra))) });
    if (i % 8 === 7) await respirar();
  }
  return mapa;
}

/** O que procurar: bytes em hexadecimal ("50 4b 03 04", "504b0304") ou um texto (procurado em UTF-8 e em UTF-16). */
function lerPadrao({ hex, texto } = {}) {
  if (hex !== undefined && hex !== null && String(hex).trim() !== '') {
    const h = String(hex).replace(/0x/gi, '').replace(/[\s,:-]/g, '');
    if (!/^(?:[0-9a-fA-F]{2}){1,64}$/.test(h)) throw new Error('os bytes a procurar precisam ser de 1 a 64, em hexadecimal, por exemplo "50 4b 03 04".');
    return [{ bytes: Buffer.from(h, 'hex'), como: 'bytes' }];
  }
  const t = String(texto ?? '');
  if (!t) throw new Error('informe o que procurar: bytes em hexadecimal (ex.: "50 4b 03 04") ou um texto.');
  if (t.length > 200) throw new Error('o texto a procurar passa de 200 caracteres.');
  const a = Buffer.from(t, 'utf8');
  const l = Buffer.from(t, 'utf16le');
  return a.length < 2 ? [{ bytes: a, como: 'texto' }] : [{ bytes: a, como: 'texto' }, { bytes: l, como: 'texto em UTF-16' }];
}

/**
 * Todas as posições em que um dos padrões aparece (até `maxBytes` do arquivo). Mostra as primeiras `limite`.
 * @returns {Promise<{itens: Array<{pos: number, como: string}>, total: number, cortado: boolean}>}
 */
async function buscar(arq, padroes, { limite = 50, maxBytes = MAX_COMPARAR } = {}) {
  const max = Math.min(500, Math.max(1, Math.floor(Number(limite)) || 50));
  const ate = Math.min(arq.tamanho, maxBytes);
  const maior = Math.max(...padroes.map((q) => q.bytes.length));
  const itens = [];
  let total = 0;
  for (let pos = 0, i = 0; pos < ate; pos += PEDACO, i++) {
    // cada pedaço leva um pouco do seguinte, para achar o que fica na emenda
    const p = arq.ler(pos, Math.min(PEDACO + maior - 1, ate - pos));
    if (!p.length) break;
    for (const q of padroes) {
      for (let k = p.indexOf(q.bytes); k >= 0 && k < PEDACO; k = p.indexOf(q.bytes, k + 1)) {
        total++;
        if (itens.length < max) itens.push({ pos: pos + k, como: q.como });
      }
    }
    if (i % 8 === 7) await respirar();
  }
  itens.sort((x, y) => x.pos - y.pos);
  return { itens, total, cortado: ate < arq.tamanho };
}

// o começo de cada tipo de arquivo que vale procurar no meio de outro, com uma conferência a mais para não confundir
// dados quaisquer com um arquivo: [nome, o que é, assinatura, confere(bytes a partir da assinatura)]
const EMBUTIDOS = [
  ['zip', 'ZIP (ou APK, JAR, documento do Office)', t('PK\x03\x04'), (d) => d.length >= 10 && d.readUInt16LE(4) <= 63 && [0, 8, 9, 12, 14, 93, 95, 99].includes(d.readUInt16LE(8))],
  ['gzip', 'dados compactados (gzip)', b(0x1f, 0x8b, 0x08), (d) => d.length >= 4 && (d[3] & 0xe0) === 0],
  ['png', 'imagem PNG', b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), (d) => d.toString('latin1', 12, 16) === 'IHDR'],
  ['jpeg', 'imagem JPEG', b(0xff, 0xd8, 0xff), (d) => (d[3] === 0xe0 && d.toString('latin1', 6, 10) === 'JFIF') || (d[3] === 0xe1 && d.toString('latin1', 6, 10) === 'Exif') || (d[3] === 0xdb && d[4] === 0x00)],
  ['gif', 'imagem GIF', t('GIF8'), (d) => /^GIF8[79]a/.test(d.toString('latin1', 0, 6))],
  ['pdf', 'documento PDF', t('%PDF-'), (d) => /^%PDF-[12]\.\d/.test(d.toString('latin1', 0, 8))],
  ['elf', 'programa ou biblioteca ELF', b(0x7f, 0x45, 0x4c, 0x46), (d) => (d[4] === 1 || d[4] === 2) && (d[5] === 1 || d[5] === 2) && d[6] === 1],
  ['dex', 'código de app Android (DEX)', t('dex\n0'), (d) => /^dex\n0\d\d\0/.test(d.toString('latin1', 0, 8))],
  ['sqlite', 'banco de dados SQLite', t('SQLite format 3\0'), () => true],
  ['7z', 'arquivo 7-Zip', b(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c), () => true],
  ['xz', 'dados compactados (xz)', b(0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00), () => true],
  ['bzip2', 'dados compactados (bzip2)', t('BZh'), (d) => d[3] >= 0x31 && d[3] <= 0x39 && d.subarray(4, 10).equals(b(0x31, 0x41, 0x59, 0x26, 0x53, 0x59))],
  ['squashfs', 'sistema de arquivos SquashFS (firmware)', t('hsqs'), (d) => d.length >= 30 && d.readUInt16LE(28) === 4],
  ['bootimg', 'imagem de boot do Android', t('ANDROID!'), () => true],
  ['pem', 'chave ou certificado em texto (PEM)', t('-----BEGIN '), (d) => /^-----BEGIN [A-Z0-9 ]{3,40}-----/.test(d.toString('latin1', 0, 60))],
  ['pe', 'programa do Windows (PE)', t('MZ'), null], // conferido à parte: precisa olhar mais longe
];

/**
 * Procura o começo de outros arquivos no meio deste (o que um instalador, um firmware ou um arquivo "colado" em outro
 * carrega). É pela assinatura: achar um começo não garante que o arquivo esteja inteiro ali.
 * @returns {Promise<{itens: Array<{pos: number, tipo: string, descricao: string, detalhe: string}>, porTipo: object, total: number, cortado: boolean}>}
 */
async function embutidos(arq, { limite = 200, maxBytes = MAX_COMPARAR } = {}) {
  const max = Math.min(1000, Math.max(1, Math.floor(Number(limite)) || 200));
  const ate = Math.min(arq.tamanho, maxBytes);
  const SOBRA = 64;
  const itens = [];
  const porTipo = {};
  let total = 0;
  let candidatosPe = 0;
  for (let pos = 0, i = 0; pos < ate; pos += PEDACO, i++) {
    const p = arq.ler(pos, Math.min(PEDACO + SOBRA, ate - pos));
    if (!p.length) break;
    for (const [tipo, descricao, assinatura, confere] of EMBUTIDOS) {
      for (let k = p.indexOf(assinatura); k >= 0 && k < PEDACO; k = p.indexOf(assinatura, k + 1)) {
        const onde = pos + k;
        let detalhe = '';
        if (tipo === 'pe') {
          // "MZ" aparece à toa em qualquer arquivo: só conta com o cabeçalho PE no lugar que o MZ aponta
          if (candidatosPe++ > 20000) break;
          const dos = arq.ler(onde, 64);
          if (dos.length < 64) continue;
          const lfanew = dos.readUInt32LE(0x3c);
          if (lfanew < 64 || lfanew > 4096 || arq.ler(onde + lfanew, 4).toString('latin1') !== 'PE\0\0') continue;
        } else {
          const d = p.subarray(k, k + SOBRA);
          if (!confere(d)) continue;
          if (tipo === 'pem') detalhe = limparTexto((/^-----BEGIN ([A-Z0-9 ]{3,40})-----/.exec(d.toString('latin1', 0, 60)) || [])[1] || '', 40);
        }
        if (onde === 0) continue; // o começo do próprio arquivo não é um arquivo escondido nele
        total++;
        porTipo[tipo] = porTipo[tipo] || { descricao, vezes: 0, primeiro: onde };
        porTipo[tipo].vezes++;
        if (itens.length < max) itens.push({ pos: onde, tipo, descricao, detalhe });
      }
    }
    if (i % 4 === 3) await respirar();
  }
  itens.sort((x, y) => x.pos - y.pos);
  return { itens, porTipo, total, cortado: ate < arq.tamanho };
}

module.exports = {
  MIB, MAX_LEITURA, MAX_RESUMO, MAX_TEXTOS_BYTES, MAX_COMPARAR, MAX_HEX, TEXTO_MAX, TIPOS_DE_TEXTO, ASSINATURAS, MAQUINAS_ELF,
  Arquivo, ArquivoNaMemoria, abrir, comArquivo, limparTexto, identificarBytes, mapaDeEntropia, lerPadrao, buscar, embutidos, EMBUTIDOS, entropia, entropiaDaContagem, lerEntropia, resumir, textos, hexdump, lerNumero, comparar,
};
