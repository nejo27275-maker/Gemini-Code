// src/documentos/rtf.js (v0.116.0) — o texto de um .rtf (o que muitos sistemas de prefeitura, cartório e escola ainda exportam).
'use strict';

// grupos que não são o texto do documento
const CALADOS = new Set(('fonttbl colortbl stylesheet info pict object header headerl headerr headerf footer footerl footerr footerf ftnsep ftnsepc ftncn listtable listoverridetable '
  + 'rsidtbl generator themedata colorschememapping latentstyles datastore xmlnstbl mmathPr fldinst filetbl revtbl bkmkstart bkmkend shppict nonshppict template company operator').split(' '));
const TROCAS = Object.freeze(Object.assign(Object.create(null), {
  par: '\n', sect: '\n\n', page: '\n\n', line: '\n', row: '\n', cell: ' | ', nestcell: ' | ', nestrow: '\n', tab: '\t', emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”',
  emspace: ' ', enspace: ' ', qmspace: ' ',
}));
const PAGINAS = Object.freeze(Object.assign(Object.create(null), { 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 10000: 'macintosh', 65001: 'utf-8' }));

function decodificador(pagina) {
  const n = PAGINAS[pagina] || (pagina >= 1250 && pagina <= 1258 ? `windows-${pagina}` : 'windows-1252');
  try { return new TextDecoder(n); } catch { return new TextDecoder('windows-1252'); }
}

/** A linha sem os separadores de célula e os espaços que sobram no fim. */
function semCelulaVaziaNoFim(l) {
  let fim = l.length;
  while (l.startsWith(' | ', fim - 3) && fim >= 3) fim -= 3;
  return l.slice(0, fim).trimEnd();
}

/** @param {Buffer} b @returns {string} */
function rtfParaTexto(b, max = 2000000) {
  const s = b.toString('latin1');
  let dec = decodificador(1252);
  let saida = '';
  let bytes = []; // os \'e7 seguidos (um caractere pode ter dois)
  let e = { calado: false, pula: 1 };
  const pilha = [];
  let faltaPular = 0; // o que vem depois de um \u para quem não o conhece
  let novo = false; // logo depois de "{"
  const soltar = () => { if (bytes.length) { saida += dec.decode(Uint8Array.from(bytes)); bytes = []; } };
  const por = (t) => { if (e.calado || saida.length > max) return; if (faltaPular > 0) { const n = Math.min(faltaPular, t.length); faltaPular -= n; t = t.slice(n); if (!t) return; } soltar(); saida += t; };
  for (let p = 0; p < s.length;) {
    const c = s[p];
    if (c === '{') { soltar(); if (pilha.length < 2000) pilha.push({ ...e }); faltaPular = 0; novo = true; p++; continue; }
    if (c === '}') { soltar(); if (pilha.length) e = pilha.pop(); faltaPular = 0; novo = false; p++; continue; }
    if (c === '\r' || c === '\n') { p++; continue; }
    if (c !== '\\') {
      const z = s.slice(p, p + 4096).search(/[\\{}\r\n]/);
      const t = s.slice(p, z < 0 ? p + 4096 : p + z);
      p += t.length || 1;
      novo = false;
      if (!e.calado) por(/[\x80-\xff]/.test(t) ? dec.decode(Buffer.from(t, 'latin1')) : t);
      continue;
    }
    const d = s[p + 1];
    if (d === "'") {
      const h = parseInt(s.slice(p + 2, p + 4), 16);
      p += 4;
      if (faltaPular > 0) faltaPular--; else if (!e.calado && Number.isFinite(h)) bytes.push(h);
      continue;
    }
    if (d === '*') { if (novo) e.calado = true; p += 2; continue; } // um grupo que só quem conhece lê
    if (d === undefined || !/[a-zA-Z]/.test(d)) { por(d === '~' ? ' ' : d === '_' ? '-' : d === '\\' || d === '{' || d === '}' ? d : d === '\n' || d === '\r' ? '\n' : ''); p += 2; novo = false; continue; }
    const m = /^\\([a-zA-Z]{1,40})(-?\d{1,10})? ?/.exec(s.slice(p, p + 60));
    p += m[0].length;
    const [, k, v] = m;
    novo = false;
    if (CALADOS.has(k)) { e.calado = true; continue; }
    if (k === 'bin') { p += Math.max(0, Number(v) || 0); continue; }
    if (e.calado) continue;
    if (k === 'u') { faltaPular = 0; let n = Number(v) || 0; if (n < 0) n += 65536; if (n > 0 && n < 65536) por(String.fromCharCode(n)); faltaPular = e.pula; } else if (k === 'uc') e.pula = Math.min(10, Math.max(0, Number(v) || 0));
    else if (k === 'ansicpg') dec = decodificador(Number(v));
    else if (k in TROCAS) { faltaPular = 0; por(TROCAS[k]); }
  }
  soltar();
  return saida.split('\n').map(semCelulaVaziaNoFim).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { rtfParaTexto };
