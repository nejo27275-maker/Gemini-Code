// src/reversa/elf.js (v0.57.0) — ler um ELF (programa ou biblioteca do Linux e do Android) sem executar nada:
// cabeçalho, segmentos, seções, bibliotecas de que ele precisa, funções que importa e exporta, o build-id e as
// proteções com que foi compilado (PIE, pilha não executável, RELRO, canário, FORTIFY).
// Todo número que vem do arquivo é conferido contra o tamanho dele e contra um teto antes de virar leitura.
'use strict';

const { MAQUINAS_ELF } = require('./arquivo');

const MAX_SEGMENTOS = 128;
const MAX_SECOES = 2048;
const MAX_DINAMICAS = 4096;
const MAX_SIMBOLOS = 50000;
const MAX_TABELA_NOMES = 16 * 1024 * 1024;
const MAX_NOME = 256;

const TIPOS = { 0: 'nenhum', 1: 'objeto (.o)', 2: 'executável (endereço fixo)', 3: 'biblioteca ou executável PIE', 4: 'despejo de memória (core)' };
const TIPOS_SEGMENTO = {
  0: 'NULL', 1: 'LOAD', 2: 'DYNAMIC', 3: 'INTERP', 4: 'NOTE', 5: 'SHLIB', 6: 'PHDR', 7: 'TLS',
  0x6474e550: 'GNU_EH_FRAME', 0x6474e551: 'GNU_STACK', 0x6474e552: 'GNU_RELRO', 0x6474e553: 'GNU_PROPERTY',
};
const TIPOS_SECAO = {
  0: 'NULL', 1: 'PROGBITS', 2: 'SYMTAB', 3: 'STRTAB', 4: 'RELA', 5: 'HASH', 6: 'DYNAMIC', 7: 'NOTE', 8: 'NOBITS', 9: 'REL',
  11: 'DYNSYM', 14: 'INIT_ARRAY', 15: 'FINI_ARRAY', 0x6ffffff6: 'GNU_HASH', 0x6ffffffd: 'VERDEF', 0x6ffffffe: 'VERNEED', 0x6fffffff: 'VERSYM',
};
const DT = { NULL: 0, NEEDED: 1, STRTAB: 5, STRSZ: 10, SONAME: 14, RPATH: 15, BIND_NOW: 24, RUNPATH: 29, FLAGS: 30, FLAGS_1: 0x6ffffffb };
const SISTEMAS = { 0: 'System V', 3: 'Linux', 6: 'Solaris', 9: 'FreeBSD', 12: 'OpenBSD', 97: 'ARM' };

/** Lê números de um Buffer na ordem de bytes do arquivo; fora do Buffer, devolve 0 (nunca lança). */
function leitor(buf, le) {
  const dentro = (pos, n) => Number.isFinite(pos) && pos >= 0 && pos + n <= buf.length;
  return {
    u8: (p) => (dentro(p, 1) ? buf[p] : 0),
    u16: (p) => (dentro(p, 2) ? (le ? buf.readUInt16LE(p) : buf.readUInt16BE(p)) : 0),
    u32: (p) => (dentro(p, 4) ? (le ? buf.readUInt32LE(p) : buf.readUInt32BE(p)) : 0),
    // 64 bits como número: acima de 2^53 não é posição de arquivo que exista, então a perda de precisão não importa
    u64: (p) => (dentro(p, 8) ? Number(le ? buf.readBigUInt64LE(p) : buf.readBigUInt64BE(p)) : 0),
    hex64: (p) => (dentro(p, 8) ? `0x${(le ? buf.readBigUInt64LE(p) : buf.readBigUInt64BE(p)).toString(16)}` : '0x0'),
  };
}

/** O texto que começa em `pos` e vai até o primeiro zero (no máximo MAX_NOME bytes). */
function textoEm(buf, pos) {
  if (!Number.isFinite(pos) || pos < 0 || pos >= buf.length) return '';
  let fim = buf.indexOf(0, pos);
  if (fim < 0 || fim - pos > MAX_NOME) fim = Math.min(buf.length, pos + MAX_NOME);
  return buf.toString('latin1', pos, fim);
}

const flagsDeSegmento = (f) => `${f & 4 ? 'R' : '-'}${f & 2 ? 'W' : '-'}${f & 1 ? 'X' : '-'}`;
const flagsDeSecao = (f) => `${f & 2 ? 'A' : ''}${f & 1 ? 'W' : ''}${f & 4 ? 'X' : ''}`;

/**
 * @param {import('./arquivo').Arquivo} arq
 * @returns {object} o que deu para ler; `notas` conta o que estava estranho ou ficou de fora
 */
function lerElf(arq) {
  const cab = arq.ler(0, 64);
  if (cab.length < 52 || cab.readUInt32BE(0) !== 0x7f454c46) throw new Error('não é um ELF (falta a assinatura 7f 45 4c 46).');
  const classe = cab[4] === 2 ? 64 : (cab[4] === 1 ? 32 : 0);
  if (!classe) throw new Error('ELF com classe desconhecida (nem 32 nem 64 bits).');
  if (classe === 64 && cab.length < 64) throw new Error('ELF de 64 bits com o cabeçalho cortado.');
  const le = cab[5] !== 2;
  const c = leitor(cab, le);
  const notas = [];
  const w = classe === 64;
  const r = {
    classe, ordem: le ? 'little-endian' : 'big-endian', sistema: SISTEMAS[cab[7]] || `ABI ${cab[7]}`,
    tipoCodigo: c.u16(16), tipo: TIPOS[c.u16(16)] || `tipo ${c.u16(16)}`,
    maquinaCodigo: c.u16(18), maquina: MAQUINAS_ELF[c.u16(18)] || `máquina ${c.u16(18)}`,
    entrada: w ? c.hex64(0x18) : `0x${c.u32(0x18).toString(16)}`,
    segmentos: [], secoes: [], totalSecoes: 0, interpretador: '', bibliotecas: [], soname: '', rpath: '', runpath: '',
    importados: [], exportados: [], totalImportados: 0, totalExportados: 0, buildId: '', temSimbolos: false, notas,
  };
  const phoff = w ? c.u64(0x20) : c.u32(0x1c);
  const shoff = w ? c.u64(0x28) : c.u32(0x20);
  const phentsize = c.u16(w ? 0x36 : 0x2a);
  const phnum = c.u16(w ? 0x38 : 0x2c);
  const shentsize = c.u16(w ? 0x3a : 0x2e);
  const shnum = c.u16(w ? 0x3c : 0x30);
  const shstrndx = c.u16(w ? 0x3e : 0x32);

  // --- segmentos ---
  const tamSeg = w ? 56 : 32;
  let dinamico = null;
  let temPilha = false;
  let pilhaExecutavel = false;
  let temRelro = false;
  const notasNoArquivo = [];
  if (phnum && phentsize >= tamSeg && phoff > 0 && phoff < arq.tamanho) {
    const n = Math.min(phnum, MAX_SEGMENTOS);
    if (phnum > n) notas.push(`${phnum} segmentos: li os ${n} primeiros.`);
    const tab = arq.ler(phoff, n * phentsize);
    const t = leitor(tab, le);
    for (let i = 0; i < n && (i + 1) * phentsize <= tab.length; i++) {
      const p = i * phentsize;
      const tipo = t.u32(p);
      const s = w
        ? { tipo, flags: t.u32(p + 4), offset: t.u64(p + 8), vaddr: t.u64(p + 16), filesz: t.u64(p + 32), memsz: t.u64(p + 40) }
        : { tipo, flags: t.u32(p + 24), offset: t.u32(p + 4), vaddr: t.u32(p + 8), filesz: t.u32(p + 16), memsz: t.u32(p + 20) };
      r.segmentos.push({ tipo: TIPOS_SEGMENTO[tipo] || `0x${tipo.toString(16)}`, permissoes: flagsDeSegmento(s.flags), offset: s.offset, endereco: s.vaddr, noArquivo: s.filesz, naMemoria: s.memsz });
      if (tipo === 2) dinamico = s;
      if (tipo === 3) r.interpretador = textoEm(arq.ler(s.offset, Math.min(s.filesz, MAX_NOME)), 0);
      if (tipo === 4) notasNoArquivo.push(s);
      if (tipo === 0x6474e551) { temPilha = true; pilhaExecutavel = Boolean(s.flags & 1); }
      if (tipo === 0x6474e552) temRelro = true;
    }
  } else if (phnum) notas.push('a tabela de segmentos aponta para fora do arquivo.');

  /** Endereço de memória -> posição no arquivo, pelos segmentos LOAD. */
  const paraArquivo = (endereco) => {
    for (const s of r.segmentos) {
      if (s.tipo === 'LOAD' && endereco >= s.endereco && endereco < s.endereco + s.noArquivo) return endereco - s.endereco + s.offset;
    }
    return -1;
  };

  // --- seções ---
  const tamSec = w ? 64 : 40;
  const brutas = [];
  if (shnum && shentsize >= tamSec && shoff > 0 && shoff < arq.tamanho) {
    const n = Math.min(shnum, MAX_SECOES);
    if (shnum > n) notas.push(`${shnum} seções: li as ${n} primeiras.`);
    const tab = arq.ler(shoff, n * shentsize);
    const t = leitor(tab, le);
    for (let i = 0; i < n && (i + 1) * shentsize <= tab.length; i++) {
      const p = i * shentsize;
      brutas.push(w
        ? { nomePos: t.u32(p), tipo: t.u32(p + 4), flags: t.u64(p + 8), addr: t.u64(p + 16), offset: t.u64(p + 24), size: t.u64(p + 32), link: t.u32(p + 40), entsize: t.u64(p + 56) }
        : { nomePos: t.u32(p), tipo: t.u32(p + 4), flags: t.u32(p + 8), addr: t.u32(p + 12), offset: t.u32(p + 16), size: t.u32(p + 20), link: t.u32(p + 24), entsize: t.u32(p + 36) });
    }
    const nomes = brutas[shstrndx] && brutas[shstrndx].tipo === 3 ? arq.ler(brutas[shstrndx].offset, Math.min(brutas[shstrndx].size, MAX_TABELA_NOMES)) : Buffer.alloc(0);
    for (const s of brutas) s.nome = textoEm(nomes, s.nomePos);
    r.totalSecoes = shnum;
    r.secoes = brutas.filter((s) => s.tipo !== 0).map((s) => ({ nome: s.nome, tipo: TIPOS_SECAO[s.tipo] || `0x${s.tipo.toString(16)}`, flags: flagsDeSecao(s.flags), endereco: s.addr, offset: s.offset, tamanho: s.size }));
    r.temSimbolos = brutas.some((s) => s.tipo === 2);
  } else if (shnum) notas.push('a tabela de seções aponta para fora do arquivo.');
  else notas.push('sem tabela de seções (arquivo "stripado" a fundo ou compactado): os símbolos não foram listados.');

  // --- a parte dinâmica: bibliotecas, nome, caminhos de busca e as marcas de "resolver tudo ao carregar" ---
  let bindNow = false;
  let marcaPie = false;
  if (dinamico && dinamico.filesz > 0) {
    const tamEnt = w ? 16 : 8;
    const tab = arq.ler(dinamico.offset, Math.min(dinamico.filesz, MAX_DINAMICAS * tamEnt));
    const t = leitor(tab, le);
    const entradas = [];
    for (let p = 0; p + tamEnt <= tab.length; p += tamEnt) {
      const marca = w ? t.u64(p) : t.u32(p);
      const valor = w ? t.u64(p + 8) : t.u32(p + 4);
      if (marca === DT.NULL) break;
      entradas.push([marca, valor]);
    }
    const de = (marca) => entradas.filter((e) => e[0] === marca).map((e) => e[1]);
    const strtab = de(DT.STRTAB)[0];
    const strsz = de(DT.STRSZ)[0] || 0;
    const posNomes = strtab !== undefined ? paraArquivo(strtab) : -1;
    const nomes = posNomes >= 0 ? arq.ler(posNomes, Math.min(strsz || MAX_TABELA_NOMES, MAX_TABELA_NOMES)) : Buffer.alloc(0);
    r.bibliotecas = de(DT.NEEDED).map((v) => textoEm(nomes, v)).filter(Boolean).slice(0, 500);
    r.soname = textoEm(nomes, de(DT.SONAME)[0]);
    r.rpath = textoEm(nomes, de(DT.RPATH)[0]);
    r.runpath = textoEm(nomes, de(DT.RUNPATH)[0]);
    bindNow = de(DT.BIND_NOW).length > 0 || de(DT.FLAGS).some((v) => v & 0x8) || de(DT.FLAGS_1).some((v) => v & 0x1);
    marcaPie = de(DT.FLAGS_1).some((v) => v & 0x08000000);
    if (!nomes.length && entradas.length) notas.push('não achei a tabela de nomes da parte dinâmica: as bibliotecas não foram listadas.');
  }

  // --- símbolos dinâmicos: o que ele importa (indefinido aqui) e o que exporta ---
  const dynsym = brutas.find((s) => s.tipo === 11);
  if (dynsym && brutas[dynsym.link]) {
    const tamSim = w ? 24 : 16;
    const total = Math.floor(dynsym.size / tamSim);
    const n = Math.min(total, MAX_SIMBOLOS);
    if (total > n) notas.push(`${total} símbolos dinâmicos: li os ${n} primeiros.`);
    const tab = arq.ler(dynsym.offset, n * tamSim);
    const nomes = arq.ler(brutas[dynsym.link].offset, Math.min(brutas[dynsym.link].size, MAX_TABELA_NOMES));
    const t = leitor(tab, le);
    for (let i = 1; i < n && (i + 1) * tamSim <= tab.length; i++) {
      const p = i * tamSim;
      const nome = textoEm(nomes, t.u32(p));
      if (!nome) continue;
      const info = t.u8(p + (w ? 4 : 12));
      const secao = t.u16(p + (w ? 6 : 14));
      const tipoSim = info & 0xf;
      const item = { nome, funcao: tipoSim === 2 || tipoSim === 10, fraco: (info >> 4) === 2 };
      if (secao === 0) r.importados.push(item); else if ((info >> 4) !== 0) r.exportados.push(item);
    }
    r.totalImportados = r.importados.length;
    r.totalExportados = r.exportados.length;
  }

  // --- build-id (uma nota GNU do tipo 3) ---
  const candidatas = [...notasNoArquivo.map((s) => [s.offset, s.filesz]), ...brutas.filter((s) => s.tipo === 7).map((s) => [s.offset, s.size])];
  for (const [pos, tam] of candidatas) {
    if (r.buildId) break;
    const nb = arq.ler(pos, Math.min(tam, 65536));
    const t = leitor(nb, le);
    for (let p = 0; p + 12 <= nb.length;) {
      const nomeTam = t.u32(p);
      const descTam = t.u32(p + 4);
      const tipo = t.u32(p + 8);
      const posNome = p + 12;
      const posDesc = posNome + Math.ceil(nomeTam / 4) * 4;
      if (nomeTam > 256 || descTam > 4096 || posDesc + descTam > nb.length) break;
      if (tipo === 3 && nb.toString('latin1', posNome, posNome + 3) === 'GNU') { r.buildId = nb.toString('hex', posDesc, posDesc + descTam); break; }
      p = posDesc + Math.ceil(descTam / 4) * 4;
    }
  }

  // --- as proteções ---
  const nomesImportados = new Set(r.importados.map((s) => s.nome));
  const executavel = r.tipoCodigo === 2 || (r.tipoCodigo === 3 && (Boolean(r.interpretador) || marcaPie));
  r.ehExecutavel = executavel;
  r.protecoes = {
    pie: r.tipoCodigo === 3 ? (executavel ? 'sim' : 'biblioteca (carrega em qualquer endereço)') : (r.tipoCodigo === 2 ? 'não' : 'não se aplica'),
    pilhaNaoExecutavel: temPilha ? (pilhaExecutavel ? 'não' : 'sim') : 'sem a marca GNU_STACK',
    relro: temRelro ? (bindNow ? 'completo' : 'parcial') : 'não',
    canario: nomesImportados.has('__stack_chk_fail') || nomesImportados.has('__stack_chk_guard') ? 'sim' : (dynsym ? 'não achei' : 'não deu para ver (sem símbolos dinâmicos)'),
    fortify: [...nomesImportados].some((n) => /^__\w+_chk$/.test(n) && n !== '__stack_chk_fail') ? 'sim' : (dynsym ? 'não achei' : 'não deu para ver (sem símbolos dinâmicos)'),
    simbolos: r.temSimbolos ? 'tem a tabela de símbolos (não foi "stripado")' : 'sem a tabela de símbolos ("stripado")',
  };
  return r;
}

module.exports = { lerElf, leitor, textoEm, TIPOS_SEGMENTO, TIPOS_SECAO };
