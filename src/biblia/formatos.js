// src/biblia/formatos.js (v0.62.0) — ler o texto bíblico dos formatos abertos:
//  - USFM (um livro por arquivo: \id GEN, \c 1, \v 1 ...), o formato do eBible.org e das sociedades bíblicas;
//  - VPL ("verse per line": GEN 1:1 texto), a Bíblia inteira num arquivo de texto.
// Fica só o texto dos versículos: notas de rodapé, referências cruzadas, títulos de seção e marcações de palavra
// saem; as marcações de caractere (\add, \nd, \wj...) saem e o texto delas fica. Os números vêm de fora: limitados.
'use strict';

const { POR_ID } = require('./livros');

const MAX_CAPITULOS = 160;
const MAX_VERSOS = 200;
const MAX_TEXTO_VERSO = 3000;

/** Tira as marcações que sobraram, os controles e os espaços repetidos. */
function limparTexto(t) {
  let out = '';
  for (const ch of String(t)) {
    const c = ch.codePointAt(0);
    // controles C0/C1 e os que invertem a direção do texto viram espaço
    const ruim = c < 32 || (c >= 0x7f && c <= 0x9f) || (c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff;
    out += ruim ? ' ' : ch;
  }
  return out
    .replace(/\\\+?[a-z][a-z0-9]*\*?/gi, ' ')
    .replace(/[|]/g, ' ')
    .replace(/\s+([,.;:!?)\]])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXTO_VERSO);
}

function novoLivro(id) { return { id, nome: null, capitulos: new Map() }; }
function guardar(livro, cap, verso, texto) {
  if (!(cap >= 1 && cap <= MAX_CAPITULOS && verso >= 1 && verso <= MAX_VERSOS)) return;
  if (!livro.capitulos.has(cap)) livro.capitulos.set(cap, new Map());
  const versos = livro.capitulos.get(cap);
  const antes = versos.get(verso);
  const novo = antes ? `${antes} ${texto}` : texto;
  versos.set(verso, novo.slice(0, MAX_TEXTO_VERSO * 2));
}

// marcadores de linha que não são texto do versículo (títulos, introduções, cabeçalhos do livro)
const PULAR = /^\\(?:s\d?|ms\d?|mr|r|d|sp|mt\d?|mte\d?|toc\d?|toca\d?|ide|rem|sts|cl|cp|ca|va|vp|imt\d?|imte\d?|is\d?|ip|ipi|ipr|iq\d?|ili\d?|iot|io\d?|ior|iex|ie|im|imi|ipq|imq|iqt|ib|usfm|periph|restore|lit|sr|qa|h\d?)\b/;

/**
 * Um livro em USFM. @returns {{ id, nome, capitulos: Map<number, Map<number, string>> } | null} null se não é USFM de
 * um livro conhecido.
 */
function lerUsfm(texto) {
  let t = String(texto || '').replace(/\r\n?/g, '\n');
  // notas de rodapé e referências cruzadas, que podem atravessar linhas
  t = t.replace(/\\(f|fe|x|ef|ex|fig)\s[\s\S]*?\\\1\*/g, ' ');
  // a palavra com atributos (\w graça|strong="G5485"\w*): fica a palavra
  t = t.replace(/\\\+?w\s+([^\\|]*?)(?:\|[^\\]*?)?\\\+?w\*/g, '$1');
  let livro = null;
  let cap = 0;
  let verso = 0;
  for (const bruta of t.split('\n')) {
    const linha = bruta.trim();
    if (!linha) continue;
    let m = /^\\id\s+([1-4A-Z]{3})\b/.exec(linha);
    if (m) {
      if (livro) break; // um livro por arquivo
      if (!POR_ID.has(m[1])) return null; // um livro fora da lista (prefácio, glossário, livros que não temos)
      livro = novoLivro(m[1]);
      continue;
    }
    if (!livro) continue;
    m = /^\\h\s+(.+)$/.exec(linha);
    if (m) { livro.nome = limparTexto(m[1]).slice(0, 60); continue; }
    m = /^\\c\s+(\d{1,3})\b/.exec(linha);
    if (m) { cap = Number(m[1]); verso = 0; continue; }
    if (PULAR.test(linha)) continue;
    const partes = linha.split(/\\v\s+/);
    const antes = limparTexto(partes[0]);
    if (antes && cap && verso) guardar(livro, cap, verso, antes);
    for (const p of partes.slice(1)) {
      const mv = /^(\d{1,3})(?:[-–]\d{1,3})?[a-z]?(?:\s+|$)([\s\S]*)$/.exec(p);
      if (!mv || !cap) continue;
      verso = Number(mv[1]);
      const txt = limparTexto(mv[2]);
      if (txt) guardar(livro, cap, verso, txt);
      else if (cap >= 1 && cap <= MAX_CAPITULOS && verso >= 1 && verso <= MAX_VERSOS && !(livro.capitulos.get(cap) || new Map()).has(verso)) guardar(livro, cap, verso, '');
    }
  }
  return livro && livro.capitulos.size ? livro : null;
}

/** A Bíblia em VPL (GEN 1:1 texto). @returns {Map<string, livro>} só os livros conhecidos */
function lerVpl(texto) {
  const livros = new Map();
  for (const linha of String(texto || '').split(/\r?\n/)) {
    const m = /^\s*([1-4A-Za-z]{3})\s+(\d{1,3}):(\d{1,3})\s+(.*)$/.exec(linha);
    if (!m) continue;
    const id = m[1].toUpperCase();
    if (!POR_ID.has(id)) continue;
    if (!livros.has(id)) livros.set(id, novoLivro(id));
    const txt = limparTexto(m[4]);
    if (txt) guardar(livros.get(id), Number(m[2]), Number(m[3]), txt);
  }
  return livros;
}

/** Parece USFM? (tem um \id e um \c) */
const ehUsfm = (texto) => /(^|\n)\s*\\id\s+[1-4A-Z]{3}/.test(texto) && /\\c\s+\d/.test(texto);
/** Parece VPL? (as primeiras linhas com texto são "LIV 1:1 ...") */
function ehVpl(texto) {
  const linhas = String(texto).split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  return linhas.length > 0 && linhas.filter((l) => /^\s*[1-4A-Za-z]{3}\s+\d{1,3}:\d{1,3}\s/.test(l)).length >= Math.ceil(linhas.length / 2);
}

/** O livro (Map) no formato guardado: capitulos[c-1][v-1] = texto (null onde falta). */
function paraGuardar(livro) {
  const caps = [];
  const maxCap = Math.max(...livro.capitulos.keys());
  for (let c = 1; c <= maxCap; c++) {
    const versos = livro.capitulos.get(c);
    if (!versos || !versos.size) { caps.push([]); continue; }
    const maxV = Math.max(...versos.keys());
    const lista = [];
    for (let v = 1; v <= maxV; v++) lista.push(versos.has(v) ? versos.get(v).trim() : null);
    caps.push(lista);
  }
  return { id: livro.id, nome: livro.nome || POR_ID.get(livro.id).nome, capitulos: caps };
}

module.exports = { lerUsfm, lerVpl, ehUsfm, ehVpl, paraGuardar, limparTexto, MAX_CAPITULOS, MAX_VERSOS, MAX_TEXTO_VERSO };
