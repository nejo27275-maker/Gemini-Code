// src/documentos/marcacao.js (v0.116.0) — percorre XML e HTML sem biblioteca (as partes de um Word, de uma planilha, de um EPUB,
// uma página salva): uma passada só, sem voltar atrás, e sem entidades externas nem DTD (o arquivo não manda buscar nada).
'use strict';

const NOMEADAS = Object.freeze(Object.assign(Object.create(null), {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwj: '', zwnj: '', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚',
  ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', hellip: '…', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', deg: '°', ordf: 'ª', ordm: 'º',
  sect: '§', para: '¶', plusmn: '±', times: '×', divide: '÷', frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³', micro: 'µ', euro: '€', pound: '£', yen: '¥', cent: '¢',
  iexcl: '¡', iquest: '¿', szlig: 'ß', aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ', oslash: 'ø', Oslash: 'Ø', aring: 'å', Aring: 'Å', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔',
  minus: '−', le: '≤', ge: '≥', ne: '≠', asymp: '≈', infin: '∞', radic: '√', sum: '∑', prod: '∏', dagger: '†', Dagger: '‡', permil: '‰', acute: '´', cedil: '¸', uml: '¨', macr: '¯',
}));
const DIACRITICOS = Object.freeze(Object.assign(Object.create(null), { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327', caron: '\u030c' }));

/** "&ccedil;" → "ç", "&#231;" → "ç". O que não conheço fica como está. */
function semEntidades(t) {
  if (t.indexOf('&') < 0) return t;
  return t.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,9});/g, (tudo, e) => {
    if (e[0] === '#') {
      const c = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : '';
    }
    if (e in NOMEADAS) return NOMEADAS[e];
    const m = /^([A-Za-z])(grave|acute|circ|tilde|uml|cedil|caron)$/.exec(e);
    return m ? (m[1] + DIACRITICOS[m[2]]).normalize('NFC') : tudo;
  });
}

/** O valor de um atributo da marca (`dentro`: o que há entre "<nome" e ">"). Sem o prefixo, vale o de qualquer um: "val" acha "w:val". */
function atributo(dentro, nome) {
  for (let i = dentro.indexOf(nome); i >= 0; i = dentro.indexOf(nome, i + nome.length)) {
    const antes = dentro.charCodeAt(i - 1);
    if (i > 0 && antes !== 58 && antes !== 32 && antes !== 10 && antes !== 13 && antes !== 9) continue;
    let p = i + nome.length;
    while (dentro.charCodeAt(p) <= 32) p++;
    if (dentro.charCodeAt(p) !== 61) continue;
    p++;
    while (dentro.charCodeAt(p) <= 32) p++;
    const q = dentro[p];
    if (q !== '"' && q !== "'") { const m = /^[^\s>"']*/.exec(dentro.slice(p, p + 2000)); return semEntidades(m[0]); }
    const z = dentro.indexOf(q, p + 1);
    return z < 0 ? '' : semEntidades(dentro.slice(p + 1, z));
  }
  return '';
}

/**
 * Passa pelo texto chamando abre(nome, dentro, vazia), fecha(nome) e texto(t) (as entidades já trocadas). O nome vem sem o prefixo
 * ("w:p" → "p"); `prefixo` é o terceiro argumento de quem precisar. `html`: um "<" solto é texto, e script/style são pulados.
 */
function percorrer(xml, { abre = () => {}, fecha = () => {}, texto = () => {} }, { html = false } = {}) {
  const n = xml.length;
  let p = 0;
  while (p < n) {
    const a = xml.indexOf('<', p);
    if (a < 0) { texto(semEntidades(xml.slice(p))); return; }
    const c = xml.charCodeAt(a + 1);
    const letra = (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 95;
    if (html && !letra && c !== 47 && c !== 33 && c !== 63) { texto(semEntidades(xml.slice(p, a + 1))); p = a + 1; continue; }
    if (a > p) texto(semEntidades(xml.slice(p, a)));
    if (c === 33 || c === 63) {
      if (xml.startsWith('<!--', a)) { const z = xml.indexOf('-->', a + 4); p = z < 0 ? n : z + 3; } else if (xml.startsWith('<![CDATA[', a)) {
        const z = xml.indexOf(']]>', a + 9);
        texto(xml.slice(a + 9, z < 0 ? n : z));
        p = z < 0 ? n : z + 3;
      } else { const z = xml.indexOf('>', a); p = z < 0 ? n : z + 1; }
      continue;
    }
    const fechando = c === 47;
    let q = a + (fechando ? 2 : 1);
    const ini = q;
    while (q < n) { const k = xml.charCodeAt(q); if (k <= 32 || k === 47 || k === 62) break; q++; }
    const inteiro = xml.slice(ini, Math.min(q, ini + 80));
    const nome = inteiro.slice(inteiro.lastIndexOf(':') + 1);
    let aspas = 0;
    const d = q;
    for (; q < n; q++) {
      const k = xml.charCodeAt(q);
      if (aspas) { if (k === aspas) aspas = 0; } else if (k === 34 || k === 39) aspas = k; else if (k === 62) break;
    }
    if (q >= n && aspas) { q = xml.indexOf('>', d); if (q < 0) return; } // a aspa que não fecha: vale até o próximo ">"
    p = q + 1;
    if (fechando) { fecha(html ? nome.toLowerCase() : nome); continue; }
    const vazia = xml.charCodeAt(q - 1) === 47;
    const n2 = html ? nome.toLowerCase() : nome;
    abre(n2, xml.slice(d, vazia ? q - 1 : q), vazia, inteiro);
    if (vazia) fecha(n2);
    else if (html && (n2 === 'script' || n2 === 'style')) { // o que há dentro não é texto nem marca
      const re = n2 === 'script' ? /<\/script/gi : /<\/style/gi;
      re.lastIndex = p;
      const z = re.exec(xml);
      p = z ? z.index : n;
    }
  }
}

/** Sem os espaços no fim de cada linha. (Uma expressão como / +$/ recomeça a cada espaço: numa linha com um milhão deles, não acaba.) */
const semEspacoNoFim = (t) => (t.indexOf('\n') < 0 ? t.trimEnd() : t.split('\n').map((l) => l.trimEnd()).join('\n'));

/** Uma pilha de acentos numa letra só (30 já é mais do que qualquer língua usa): com milhares, trocar "a + acento" por "á" não acaba. */
const semPilhaDeAcentos = (t) => t.replace(/(\p{M}{30})\p{M}+/gu, '$1');

const BLOCOS = new Set('address article aside blockquote body caption center dd div dl dt fieldset figcaption figure footer form header hr main nav ol p pre section table tbody tfoot thead title ul details summary'.split(' '));
const CALADAS = new Set('script style noscript template svg head math iframe object select button'.split(' '));

/** Uma página salva (ou o capítulo de um EPUB) em texto: títulos com "#", itens com "-", tabelas em linhas. @returns {{ texto, titulo }} */
function htmlParaTexto(html, max = 2000000) {
  const linhas = [];
  let linha = '';
  let marca = ''; // o "# " ou o "- " da linha que está sendo montada
  let total = 0;
  let calada = 0;
  let titulo = '';
  let noTitulo = false;
  let crua = 0; // <pre>
  let celulas = null;
  const listas = [];
  const quebrar = (vazia = false) => {
    const t = (crua ? linha.trimEnd() : linha.replace(/[ \t\r\n\f]+/g, ' ').trim());
    linha = '';
    if (celulas) { if (t && celulas.length) celulas[celulas.length - 1] += (celulas[celulas.length - 1] ? ' ' : '') + t; return; }
    if (t) { linhas.push(marca + t); total += marca.length + t.length + 1; marca = ''; }
    if (vazia && linhas.length && linhas[linhas.length - 1] !== '') linhas.push('');
  };
  /** A linha da tabela acabou (o "</tr>" e o "</td>" podem não estar escritos). */
  const fecharLinha = () => {
    if (!celulas) return;
    quebrar();
    const c = celulas;
    celulas = null;
    linha = c.some(Boolean) ? `| ${c.map((x) => x.replace(/\|/g, '/')).join(' | ')} |` : '';
    quebrar();
  };
  /** Uma tabela dentro da outra: a de fora só arruma a página, e o que já veio dela sai em linhas comuns. */
  const soltarCelulas = () => {
    if (!celulas) return;
    quebrar();
    const c = celulas;
    celulas = null;
    for (const t of c) { linha = t; quebrar(); }
  };
  percorrer(html, {
    abre(n, dentro, vazia) {
      if (n === 'title' && !titulo) { noTitulo = true; return; }
      if (CALADAS.has(n)) { if (!vazia) calada++; return; }
      if (calada) return;
      if (n === 'br') { quebrar(); return; }
      if (/^h[1-6]$/.test(n)) { quebrar(true); marca = `${'#'.repeat(Number(n[1]))} `; return; }
      if (n === 'table') soltarCelulas();
      if (/^(tr|thead|tbody|tfoot)$/.test(n)) { fecharLinha(); quebrar(); if (n === 'tr') celulas = []; return; }
      if (n === 'td' || n === 'th') { quebrar(); if (celulas) celulas.push(''); return; }
      if (n === 'ol' || n === 'ul') { quebrar(); if (listas.length < 40) listas.push(n === 'ol' ? 1 : 0); return; }
      if (n === 'li') { quebrar(); const l = listas.length - 1; marca = `${'  '.repeat(Math.max(0, Math.min(l, 6)))}${l >= 0 && listas[l] ? `${listas[l]++}.` : '-'} `; return; }
      if (n === 'img') { const alt = atributo(dentro, 'alt').trim(); if (alt) linha += ` [imagem: ${alt.slice(0, 200)}] `; return; }
      if (n === 'pre') { quebrar(true); crua++; return; }
      if (BLOCOS.has(n)) quebrar(n === 'p' || n === 'table');
    },
    fecha(n) {
      if (n === 'title') { noTitulo = false; return; }
      if (CALADAS.has(n)) { calada = Math.max(0, calada - 1); return; }
      if (calada) return;
      if (/^h[1-6]$/.test(n)) { quebrar(true); marca = ''; return; }
      if (n === 'td' || n === 'th') { quebrar(); return; }
      if (/^(tr|thead|tbody|tfoot|table)$/.test(n)) { fecharLinha(); quebrar(n === 'table'); return; }
      if (n === 'ol' || n === 'ul') { quebrar(listas.length <= 1); listas.pop(); return; }
      if (n === 'pre') { quebrar(true); crua = Math.max(0, crua - 1); return; }
      if (n === 'li') { quebrar(); marca = ''; return; }
      if (BLOCOS.has(n)) quebrar(n === 'p' || n === 'table');
    },
    texto(t) {
      if (noTitulo) { titulo += t; return; }
      if (calada || total > max) return;
      if (crua) { const p = t.split(/\r?\n/); p.forEach((x, i) => { linha += x; if (i < p.length - 1) { linhas.push(linha.trimEnd()); total += linha.length; linha = ''; } }); return; }
      linha += t;
    },
  }, { html: true });
  fecharLinha();
  quebrar();
  return { texto: linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim(), titulo: titulo.replace(/\s+/g, ' ').trim().slice(0, 200) };
}

module.exports = { percorrer, atributo, semEntidades, htmlParaTexto, semEspacoNoFim, semPilhaDeAcentos };
