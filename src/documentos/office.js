// src/documentos/office.js (v0.116.0) — o texto de um Word, Excel ou PowerPoint (.docx, .xlsx, .pptx), dos mesmos do LibreOffice
// (.odt, .ods, .odp) e de um EPUB: todos são um ZIP com XML dentro. Sai em Markdown (títulos, listas numeradas como no documento,
// tabelas, as planilhas com a letra da coluna e o número da linha), sem o que foi apagado no "controlar alterações". Macros, imagens
// e objetos não são abertos.
'use strict';

const { lerZip, extrair } = require('../reversa/zip');
const { ArquivoNaMemoria } = require('../reversa/arquivo');
const { percorrer, atributo, htmlParaTexto, semEspacoNoFim } = require('./marcacao');

const MIB = 1024 * 1024;
const LIMITES = Object.freeze({ parte: 64 * MIB, tudo: 256 * MIB, letras: 2000000, celulas: 400000, colunas: 200, partes: 2000, naCelula: 32767 }); // (a maior célula do Excel)
const MAX_COLUNA = 16384; // a última que uma planilha tem (XFD)
const MAX_LINHA = 1048576;
const erro = (codigo, mensagem) => Object.assign(new Error(mensagem), { codigo });

/** O ZIP aberto na memória: as partes pelo nome. */
function abrirZip(bytes) {
  const arq = new ArquivoNaMemoria('documento', bytes);
  let z;
  try { z = lerZip(arq); } catch { throw erro('estragado', 'o arquivo está cortado ou estragado'); }
  const por = new Map(z.entradas.map((e) => [e.nome.replace(/\\/g, '/'), e]));
  let lidos = 0; // um arquivo pequeno pode virar gigabytes ao descompactar
  return {
    tem: (n) => por.has(n),
    nomes: () => [...por.keys()],
    /** O texto de uma parte ('' quando não existe). */
    texto(n) {
      const e = por.get(n);
      if (!e) return '';
      if (e.cifrado) throw erro('protegido', 'o documento tem senha');
      if (e.tamanho > LIMITES.parte || (lidos += e.tamanho) > LIMITES.tudo) throw erro('grande', 'o documento é grande demais para eu ler aqui');
      let b;
      try { b = extrair(arq, e, { max: Math.max(1, e.tamanho, e.compactado) }); } catch { throw erro('estragado', 'uma parte do arquivo está estragada'); }
      if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
      return b.toString('utf8').replace(/^\uFEFF/, '');
    },
  };
}

const juntarCaminho = (base, alvo) => {
  if (alvo.startsWith('/')) return alvo.slice(1);
  const p = base.split('/').slice(0, -1);
  for (const x of alvo.split('/')) { if (x === '..') p.pop(); else if (x && x !== '.') p.push(x); }
  return p.join('/');
};
/** As ligações de uma parte ("rId3" → o arquivo). */
function ligacoes(zip, parte) {
  const i = parte.lastIndexOf('/');
  const m = new Map();
  percorrer(zip.texto(`${parte.slice(0, i + 1)}_rels/${parte.slice(i + 1)}.rels`), {
    abre(n, d) { if (n === 'Relationship' && atributo(d, 'TargetMode') !== 'External') m.set(atributo(d, 'Id'), { alvo: juntarCaminho(parte, atributo(d, 'Target')), tipo: atributo(d, 'Type').split('/').pop() }); },
  });
  return m;
}
const limpa = (t) => t.replace(/[ \t\r\n]+/g, ' ').trim();
const celula = (t) => limpa(t).replace(/\|/g, '/');
/** O nível de um item, quantas vezes uma célula se repete: o arquivo pode dizer qualquer número. */
const nivelDe = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v)) || 0));
/** Uma tabela em Markdown (a primeira linha é o cabeçalho), sem as células vazias do fim de cada linha, até `max` letras. */
function tabelaEmTexto(linhas, max = LIMITES.letras, colunas = LIMITES.colunas) {
  let n = 0;
  for (const l of linhas) n = Math.max(n, l.length);
  n = Math.min(n, colunas);
  if (!n) return [];
  const linha = (l, ate) => { const c = []; for (let i = 0; i < ate; i++) c.push(l[i] || ''); return `| ${c.join(' | ')} |`; };
  const out = [linha(linhas[0], n), `|${' --- |'.repeat(n)}`];
  let letras = out[0].length + out[1].length;
  for (let i = 1; i < linhas.length && letras <= max; i++) {
    let ate = Math.min(n, linhas[i].length);
    while (ate > 1 && !linhas[i][ate - 1]) ate--;
    const t = linha(linhas[i], ate);
    letras += t.length + 1;
    out.push(t);
  }
  return out;
}
/** As linhas de uma planilha com o número de cada uma e a letra das colunas. @param {{ n: number|string, c: string[] }[]} linhas */
function planilhaEmTexto(linhas, fora = 0) {
  let largura = 0;
  for (const l of linhas) largura = Math.max(largura, l.c.length);
  const cabeca = [''];
  for (let i = 0; i < largura; i++) cabeca.push(letraDaColuna(i));
  const t = tabelaEmTexto([cabeca, ...linhas.map((l) => [String(l.n), ...l.c])], LIMITES.letras, LIMITES.colunas + 1); // (a primeira é a do número da linha)
  if (fora) t.push('', `[esta planilha vai até a coluna ${letraDaColuna(fora - 1)}: aqui estão só as primeiras ${LIMITES.colunas}]`);
  return t;
}

// ---------------------------------------------------------------------------
// Word
// ---------------------------------------------------------------------------
const ROMANOS = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
function numeroEscrito(n, formato) {
  if ((formato === 'lowerLetter' || formato === 'upperLetter') && n > 0) {
    const c = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.min(5, Math.floor((n - 1) / 26) + 1));
    return formato === 'upperLetter' ? c.toUpperCase() : c;
  }
  if (formato === 'lowerRoman' || formato === 'upperRoman') {
    let r = '';
    let x = Math.min(n, 3999);
    for (const [v, s] of ROMANOS) while (x >= v) { r += s; x -= v; }
    return formato === 'upperRoman' ? r.toUpperCase() : r;
  }
  if (formato === 'decimalZero') return String(n).padStart(2, '0');
  if (formato === 'ordinal') return `${n}º`;
  return String(n);
}

function estilosDoWord(zip) {
  const estilos = new Map();
  let e = null;
  percorrer(zip.texto('word/styles.xml'), {
    abre(n, d) {
      if (n === 'style') { e = { nome: '', base: '', num: '', nivel: 0, titulo: 0 }; estilos.set(atributo(d, 'styleId'), e); } else if (e) {
        if (n === 'name') e.nome = atributo(d, 'val').toLowerCase();
        else if (n === 'basedOn') e.base = atributo(d, 'val');
        else if (n === 'numId') e.num = atributo(d, 'val');
        else if (n === 'ilvl') e.nivel = nivelDe(atributo(d, 'val'), 8);
      }
    },
    fecha(n) { if (n === 'style') e = null; },
  });
  for (const x of estilos.values()) {
    const m = /^heading ([1-9])$/.exec(x.nome) || /^t[ií]tulo ([1-9])$/.exec(x.nome);
    x.titulo = m ? Number(m[1]) : x.nome === 'title' || x.nome === 'título' ? 1 : 0;
  }
  return {
    /** O valor do estilo ou dos que ele herda. */
    de(id, campo) { for (let i = 0, x = estilos.get(id); x && i < 12; i++, x = estilos.get(x.base)) if (x[campo]) return x[campo]; return campo === 'num' ? '' : 0; },
  };
}

function numeracaoDoWord(zip) {
  const abstratos = new Map();
  const nums = new Map();
  let a = null;
  let nivel = null;
  let num = null;
  percorrer(zip.texto('word/numbering.xml'), {
    abre(n, d) {
      if (n === 'abstractNum') { a = []; abstratos.set(atributo(d, 'abstractNumId'), a); } else if (n === 'num') { num = { abstrato: '', comeco: new Map() }; nums.set(atributo(d, 'numId'), num); } else if (n === 'abstractNumId' && num) num.abstrato = atributo(d, 'val');
      else if (n === 'lvl') { const i = Number(atributo(d, 'ilvl')) || 0; nivel = { formato: 'decimal', texto: '', comeca: 1 }; if (a && i < 9 && !num) a[i] = nivel; } else if (nivel) {
        if (n === 'numFmt') nivel.formato = atributo(d, 'val');
        else if (n === 'lvlText') nivel.texto = atributo(d, 'val');
        else if (n === 'start') nivel.comeca = Number(atributo(d, 'val')) || 1;
      }
    },
    fecha(n) { if (n === 'lvl') nivel = null; else if (n === 'abstractNum') a = null; else if (n === 'num') num = null; },
  });
  const contas = new Map(); // a mesma lista continua contando
  /** "3.2." para o próximo parágrafo desta lista, "-" para um marcador, '' quando não há número. */
  return (id, i) => {
    const x = nums.get(id);
    const niveis = x && abstratos.get(x.abstrato);
    const l = niveis && niveis[i];
    if (!l) return id && id !== '0' ? '-' : '';
    if (l.formato === 'bullet') return '-';
    if (l.formato === 'none') return '';
    let c = contas.get(x.abstrato);
    if (!c) { c = []; contas.set(x.abstrato, c); }
    c[i] = (c[i] === undefined ? l.comeca - 1 : c[i]) + 1;
    c.length = i + 1;
    for (let k = 0; k < i; k++) if (c[k] === undefined) c[k] = niveis[k] ? niveis[k].comeca : 1;
    return limpa((l.texto || `%${i + 1}.`).slice(0, 60).replace(/%([1-9])/g, (_, k) => (c[k - 1] === undefined ? '' : numeroEscrito(c[k - 1], (niveis[k - 1] || l).formato))));
  };
}

const CALADAS_DO_WORD = new Set(['del', 'moveFrom', 'instrText', 'delText', 'Fallback', 'rPr', 'sectPr', 'tblPr', 'trPr', 'tcPr', 'pict', 'object']);
/** O texto de uma parte do Word (o corpo, as notas): as linhas em Markdown. */
function partesDoWord(xml, { estilos, numero, aoComecar = null }, medida = {}) {
  const saida = [];
  let p = null; // o parágrafo aberto
  const fora = []; // os parágrafos em volta de uma caixa de texto
  const tabelas = [];
  let calada = 0;
  let total = 0;
  const por = (t) => { if (total < LIMITES.letras) { saida.push(t); total += t.length + 1; } else if (t) medida.cortado = true; };
  percorrer(xml, {
    abre(n, d, vazia) {
      if (calada || CALADAS_DO_WORD.has(n)) { if (!vazia && CALADAS_DO_WORD.has(n)) calada++; else if (vazia && CALADAS_DO_WORD.has(n)) calada++; return; }
      if (n === 'p') { if (p) fora.push(p); p = { t: '', estilo: '', num: null, nivel: null, lendo: false }; return; }
      if (n === 'tbl') { tabelas.push({ linhas: [], linha: null, celula: null }); return; }
      const tab = tabelas[tabelas.length - 1];
      if (tab && n === 'tr') { tab.linha = []; return; }
      if (tab && n === 'tc') { tab.celula = []; return; }
      if (aoComecar) aoComecar(n, d, por);
      if (!p) return;
      if (n === 'pStyle') p.estilo = atributo(d, 'val');
      else if (n === 'ilvl') p.nivel = nivelDe(atributo(d, 'val'), 8);
      else if (n === 'numId') p.num = atributo(d, 'val');
      else if (n === 't') p.lendo = true;
      else if (n === 'tab') p.t += p.t ? '\t' : '';
      else if (n === 'br' || n === 'cr') p.t += '\n';
      else if (n === 'noBreakHyphen') p.t += '-';
      else if (n === 'sym') { const c = parseInt(atributo(d, 'char'), 16); if (c >= 0x20 && c < 0xe000) p.t += String.fromCharCode(c); else if (c >= 0xf020) p.t += '•'; } else if (n === 'footnoteReference' || n === 'endnoteReference') p.t += `[nota ${atributo(d, 'id')}]`;
    },
    fecha(n) {
      if (CALADAS_DO_WORD.has(n)) { calada = Math.max(0, calada - 1); return; }
      if (calada) return;
      const tab = tabelas[tabelas.length - 1];
      if (n === 't') { if (p) p.lendo = false; } else if (n === 'p' && p) {
        const texto = semEspacoNoFim(p.t).trim();
        const titulo = estilos ? estilos.de(p.estilo, 'titulo') : 0;
        const id = p.num !== null ? p.num : estilos ? estilos.de(p.estilo, 'num') : '';
        const nivel = p.nivel !== null ? p.nivel : estilos ? estilos.de(p.estilo, 'nivel') : 0;
        const marca = texto && id && numero ? numero(id, nivel) : '';
        const linha = texto && `${titulo ? `${'#'.repeat(Math.min(6, titulo))} ` : marca && !titulo ? '  '.repeat(Math.min(nivel, 6)) : ''}${marca ? `${marca} ` : ''}${texto}`;
        p = fora.pop() || null;
        if (tab && tab.celula) { if (texto) tab.celula.push(marca ? `${marca} ${texto}` : texto); return; }
        if (linha) por(titulo ? `\n${linha}\n` : linha); else por('');
      } else if (tab && n === 'tc' && tab.celula) {
        const t = celula(tab.celula.join(' '));
        if (tab.linha && tab.linha.length < LIMITES.colunas) tab.linha.push(t); else if (t) medida.cortado = true;
        tab.celula = null;
      } else if (tab && n === 'tr' && tab.linha) { if (tab.linha.some(Boolean)) tab.linhas.push(tab.linha); tab.linha = null; } else if (n === 'tbl' && tab) {
        tabelas.pop();
        const pai = tabelas[tabelas.length - 1];
        if (pai && pai.celula) for (const l of tab.linhas) pai.celula.push(l.join(' '));
        else { por(''); for (const l of tabelaEmTexto(tab.linhas)) por(l); por(''); }
      }
    },
    texto(t) { if (p && p.lendo && !calada) p.t += t; },
  });
  return saida.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function lerWord(zip) {
  const principal = zip.tem('word/document.xml') ? 'word/document.xml' : [...ligacoes(zip, 'x').values()].map((x) => x.alvo).find((x) => /document\.xml$/.test(x)) || 'word/document.xml';
  const estilos = estilosDoWord(zip);
  const medida = { cortado: false };
  const partes = [partesDoWord(zip.texto(principal), { estilos, numero: numeracaoDoWord(zip) }, medida)];
  for (const [arquivo, marca] of [['word/footnotes.xml', 'footnote'], ['word/endnotes.xml', 'endnote']]) {
    const t = partesDoWord(zip.texto(arquivo), { aoComecar(n, d, por) { if (n === marca && !/separator/i.test(atributo(d, 'type'))) por(`\n[nota ${atributo(d, 'id')}]`); } }, medida).replace(/(\[nota [^\]]*\])\n/g, '$1 ').trim();
    if (t) partes.push(`Notas:\n${t}`);
  }
  const comentarios = partesDoWord(zip.texto('word/comments.xml'), { aoComecar(n, d, por) { if (n === 'comment') por(`\n- ${atributo(d, 'author') || 'alguém'}:`); } }, medida).replace(/:\n/g, ': ').trim();
  if (comentarios) partes.push(`Comentários:\n${comentarios}`);
  return { texto: partes.filter(Boolean).join('\n\n'), ...medida };
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------
const letraDaColuna = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
function colunaDaCelula(ref) { let n = 0; for (let i = 0; i < ref.length; i++) { const c = ref.charCodeAt(i); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; }
/** O número de série do Excel como data: 46387 → "31/12/2026". `como`: 'data', 'hora' ou 'duracao' (1,5 dia → "36:00"). */
function dataDoExcel(v, de1904, como) {
  const dois = (n) => String(n).padStart(2, '0');
  const comSegundos = (s) => (s % 60 ? `:${dois(s % 60)}` : '');
  if (como === 'duracao') { const s = Math.round(Math.abs(v) * 86400); return `${v < 0 ? '-' : ''}${Math.floor(s / 3600)}:${dois(Math.floor(s / 60) % 60)}${comSegundos(s)}`; }
  const comHora = como === 'hora';
  const d = new Date(Math.round((v + (de1904 ? 1462 : 0) - 25569) * 86400) * 1000);
  if (Number.isNaN(d.getTime())) return String(v);
  const hora = `${dois(d.getUTCHours())}:${dois(d.getUTCMinutes())}${comSegundos(d.getUTCSeconds())}`;
  if (v >= 0 && v < 1) return hora;
  return `${dois(d.getUTCDate())}/${dois(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}${comHora || v % 1 ? ` ${hora}` : ''}`;
}
function formatosDoExcel(zip) {
  const proprios = new Map();
  const xfs = [];
  let dentro = false;
  const tipo = (id) => {
    if ((id >= 14 && id <= 17) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return 'data';
    if (id === 46 || /\[(?:h+|m+|s+)\]/i.test(proprios.get(id) || '')) return 'duracao'; // ([h]:mm: as horas trabalhadas no mês)
    if ((id >= 18 && id <= 22) || id === 45 || id === 47) return 'hora';
    if (id === 9 || id === 10) return 'porcento';
    const f = (proprios.get(id) || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '').split(';')[0].toLowerCase();
    return /[dy]|mmm/.test(f) ? (/h/.test(f) ? 'hora' : 'data') : /h|ss/.test(f) ? 'hora' : f.includes('%') ? 'porcento' : '';
  };
  percorrer(zip.texto('xl/styles.xml'), {
    abre(n, d) { if (n === 'numFmt') proprios.set(Number(atributo(d, 'numFmtId')), atributo(d, 'formatCode').slice(0, 300)); else if (n === 'cellXfs') dentro = true; else if (n === 'xf' && dentro) xfs.push(Number(atributo(d, 'numFmtId')) || 0); },
    fecha(n) { if (n === 'cellXfs') dentro = false; },
  });
  return xfs.map(tipo);
}
function textosDoExcel(zip) {
  const lista = [];
  let t = null;
  let lendo = false;
  let calada = false;
  percorrer(zip.texto('xl/sharedStrings.xml'), {
    abre(n) { if (n === 'si') t = ''; else if (n === 'rPh') calada = true; else if (n === 't' && !calada) lendo = true; },
    fecha(n) { if (n === 't') lendo = false; else if (n === 'rPh') calada = false; else if (n === 'si') { lista.push(t); t = null; } },
    texto(x) { if (lendo && t !== null) t += x; },
  });
  return lista;
}

function lerExcel(zip) {
  const folhas = [];
  let de1904 = false;
  percorrer(zip.texto('xl/workbook.xml'), {
    abre(n, d) { if (n === 'sheet') folhas.push({ nome: atributo(d, 'name'), id: atributo(d, 'r:id') || atributo(d, 'id'), oculta: /hidden/i.test(atributo(d, 'state')) }); else if (n === 'workbookPr') de1904 = /^(1|true)$/.test(atributo(d, 'date1904')); },
  });
  const rel = ligacoes(zip, 'xl/workbook.xml');
  const textos = textosDoExcel(zip);
  const formatos = formatosDoExcel(zip);
  const partes = [];
  let celulas = 0;
  let letras = 0; // o mesmo texto pode estar em cem mil células
  let cortado = folhas.length > LIMITES.partes;
  const cheio = () => celulas >= LIMITES.celulas || letras > LIMITES.letras;
  for (const f of folhas.slice(0, LIMITES.partes)) {
    const alvo = rel.get(f.id);
    if (!alvo || !/worksheet/.test(alvo.tipo)) continue;
    const linhas = [];
    let linha = null;
    let c = null;
    let lendo = '';
    let proxima = 0;
    let fora = 0; // a última coluna escrita, quando passa das que cabem
    if (!cheio()) {
      percorrer(zip.texto(alvo.alvo), {
        abre(n, d) {
          if (n === 'row') { linha = { n: Number(atributo(d, 'r')) || (linhas.length ? linhas[linhas.length - 1].n + 1 : 1), c: [] }; proxima = 0; } else if (n === 'c' && linha) {
            const i = colunaDaCelula(atributo(d, 'r'));
            c = { i: i >= 0 ? i : proxima, tipo: atributo(d, 't'), estilo: Number(atributo(d, 's')) || 0, v: '', f: '' };
            proxima = c.i + 1;
          } else if (c && (n === 'v' || n === 't' || n === 'f')) lendo = n;
        },
        fecha(n) {
          if (n === 'v' || n === 't' || n === 'f') lendo = '';
          else if (n === 'c' && c) {
            let v = c.v;
            if (v === '' && c.f) { v = `=${c.f.slice(0, 300)}`; c.tipo = 'str'; } // a conta sem o resultado guardado
            if (c.tipo === 's') v = textos[Number(v)] || '';
            else if (c.tipo === 'b') v = v === '1' ? 'VERDADEIRO' : v === '0' ? 'FALSO' : v;
            else if (!c.tipo || c.tipo === 'n') {
              const x = Number(v);
              const q = formatos[c.estilo];
              if (v !== '' && Number.isFinite(x)) v = q === 'data' || q === 'hora' || q === 'duracao' ? dataDoExcel(x, de1904, q) : q === 'porcento' ? `${+(x * 100).toFixed(4)}%` : String(+x.toPrecision(15));
            }
            if (v !== '' && cheio()) cortado = true;
            else if (v !== '' && c.i < LIMITES.colunas) { linha.c[c.i] = celula(v.slice(0, LIMITES.naCelula)); celulas++; letras += linha.c[c.i].length + 3; } else if (v !== '') { fora = Math.max(fora, Math.min(c.i + 1, MAX_COLUNA)); cortado = true; }
            c = null;
          } else if (n === 'row' && linha) { if (linha.c.some(Boolean)) linhas.push(linha); linha = null; }
        },
        texto(t) { if (!c || !lendo) return; if (lendo === 'f') c.f += t; else if (!(c.tipo === 's' && lendo === 't')) c.v += t; },
      });
    } else cortado = true;
    const titulo = `## Planilha "${limpa(f.nome).slice(0, 120)}"${f.oculta ? ' (oculta)' : ''}`;
    if (!linhas.length && !fora) { partes.push(`${titulo}\n(vazia)`); continue; }
    partes.push(`${titulo}\n\n${planilhaEmTexto(linhas, fora).join('\n')}`);
  }
  return { texto: partes.join('\n\n'), total: partes.length, cortado };
}

// ---------------------------------------------------------------------------
// PowerPoint
// ---------------------------------------------------------------------------
function textoDoSlide(xml, { notas = false } = {}) {
  const linhas = [];
  let titulo = '';
  let forma = null;
  let p = null;
  let lendo = false;
  let tab = null;
  let linha = null;
  let cel = null;
  let calada = 0;
  percorrer(xml, {
    abre(n, d) {
      if (n === 'Fallback') { calada++; return; }
      if (calada) return;
      if (n === 'sp') forma = { tipo: '' };
      else if (n === 'ph' && forma) forma.tipo = atributo(d, 'type');
      else if (n === 'tbl') tab = [];
      else if (n === 'tr' && tab) linha = [];
      else if (n === 'tc' && linha) cel = [];
      else if (n === 'p') p = { t: '', nivel: 0 };
      else if (n === 'pPr' && p) p.nivel = nivelDe(atributo(d, 'lvl'), 6);
      else if (n === 't' && p) lendo = true;
      else if (n === 'br' && p) p.t += ' ';
    },
    fecha(n) {
      if (n === 'Fallback') { calada = Math.max(0, calada - 1); return; }
      if (calada) return;
      if (n === 't') lendo = false;
      else if (n === 'p' && p) {
        const t = limpa(p.t);
        const { nivel } = p;
        p = null;
        if (!t) return;
        const tipo = forma ? forma.tipo : '';
        if (/^(sldNum|dt|ftr|hdr|sldImg)$/.test(tipo)) return;
        if (cel) cel.push(t);
        else if (!notas && /^(title|ctrTitle)$/.test(tipo)) titulo += (titulo ? ' ' : '') + t;
        else linhas.push(notas ? t : `${'  '.repeat(nivel)}- ${t}`);
      } else if (n === 'tc' && cel) { linha.push(celula(cel.join(' '))); cel = null; } else if (n === 'tr' && linha) { tab.push(linha); linha = null; } else if (n === 'tbl' && tab) { linhas.push('', tabelaEmTexto(tab).join('\n'), ''); tab = null; } else if (n === 'sp') forma = null;
    },
    texto(t) { if (lendo && p && !calada) p.t += t; },
  });
  return { titulo, texto: linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}
function lerPowerPoint(zip) {
  const rel = ligacoes(zip, 'ppt/presentation.xml');
  const ordem = [];
  percorrer(zip.texto('ppt/presentation.xml'), { abre(n, d) { if (n === 'sldId') { const r = rel.get(atributo(d, 'r:id')); if (r) ordem.push(r.alvo); } } });
  const partes = [];
  let total = 0;
  let cortado = ordem.length > LIMITES.partes;
  for (const s of ordem.slice(0, LIMITES.partes)) {
    if (total > LIMITES.letras) { cortado = true; break; }
    const xml = zip.texto(s);
    const x = textoDoSlide(xml);
    const nota = [...ligacoes(zip, s).values()].find((r) => r.tipo === 'notesSlide');
    const n = nota ? textoDoSlide(zip.texto(nota.alvo), { notas: true }).texto : '';
    const oculto = /<p:sld\b[^>]*\bshow="0"/.test(xml.slice(0, 2000));
    const t = [`## Slide ${partes.length + 1}${oculto ? ' (oculto)' : ''}${x.titulo ? `: ${x.titulo}` : ''}`, x.texto, n && `Anotações: ${n}`].filter(Boolean).join('\n\n');
    total += t.length;
    partes.push(t);
  }
  return { texto: partes.join('\n\n'), total: ordem.length, cortado };
}

// ---------------------------------------------------------------------------
// LibreOffice
// ---------------------------------------------------------------------------
const VAZIAS_DO_ODF = new Set(['tracked-changes', 'annotation', 'page-number', 'sequence-decls', 'forms', 'automatic-styles', 'font-face-decls', 'scripts']);
function lerOdf(zip, tipo) {
  const partes = [];
  let total = 0;
  let calada = 0;
  const pilha = []; // os parágrafos abertos (uma nota dentro de outro)
  const listas = [];
  let itemNovo = false;
  const tabelas = [];
  let folhas = 0;
  let celulas = 0;
  let cortado = false;
  let notas = 0;
  const por = (t) => { if (total < LIMITES.letras) { partes.push(t); total += t.length + 1; } else if (t) cortado = true; };
  percorrer(zip.texto('content.xml'), {
    abre(n, d, vazia, inteiro) {
      if (VAZIAS_DO_ODF.has(n)) { calada++; return; }
      if (calada) return;
      const p = pilha[pilha.length - 1];
      if (n === 'h' || n === 'p') pilha.push({ t: '', titulo: n === 'h' ? nivelDe(atributo(d, 'outline-level'), 6) || 1 : 0 });
      else if (n === 'list') listas.push(0);
      else if (n === 'list-item') itemNovo = true;
      else if (n === 's' && p) p.t += ' '.repeat(nivelDe(atributo(d, 'c'), 200) || 1);
      else if (n === 'tab' && p) p.t += '\t';
      else if (n === 'line-break' && p) p.t += '\n';
      else if (n === 'page' && inteiro.startsWith('draw:')) { folhas++; por(`\n## Slide ${folhas}`); } else if (n === 'note' && p) p.t += ` [nota ${++notas}: `;
      else if (n === 'notes' && inteiro.startsWith('presentation:')) por('\nAnotações:');
      else if (n === 'table' && inteiro.startsWith('table:')) tabelas.push({ nome: atributo(d, 'name'), linhas: [], linha: null, n: 0, vezes: 1, cel: null, colunas: 0, fora: 0 });
      else if (n === 'table-row' && tabelas.length) { const t = tabelas[tabelas.length - 1]; t.linha = []; t.colunas = 0; t.vezes = nivelDe(atributo(d, 'number-rows-repeated'), MAX_LINHA) || 1; } else if ((n === 'table-cell' || n === 'covered-table-cell') && tabelas.length) { const t = tabelas[tabelas.length - 1]; t.cel = { t: [], vezes: nivelDe(atributo(d, 'number-columns-repeated'), MAX_COLUNA) || 1 }; }
    },
    fecha(n) {
      if (VAZIAS_DO_ODF.has(n)) { calada = Math.max(0, calada - 1); return; }
      if (calada) return;
      const tab = tabelas[tabelas.length - 1];
      if ((n === 'h' || n === 'p') && pilha.length) {
        const x = pilha.pop();
        const t = semEspacoNoFim(x.t).trim();
        const pai = pilha[pilha.length - 1];
        if (pai) { pai.t += limpa(t); return; }
        if (tab && tab.cel) { if (t) tab.cel.t.push(t); return; }
        if (x.titulo && t) por(`\n${'#'.repeat(x.titulo)} ${t}\n`);
        else if (listas.length && t) { por(`${'  '.repeat(Math.min(6, listas.length - 1))}${itemNovo ? '- ' : '  '}${t}`); itemNovo = false; } else por(t);
      } else if (n === 'note' && pilha.length) pilha[pilha.length - 1].t += ']';
      else if (n === 'list') { listas.pop(); } else if ((n === 'table-cell' || n === 'covered-table-cell') && tab && tab.cel) {
        const { vezes } = tab.cel;
        const t = tipo === 'ods' || vezes > 1 ? celula(tab.cel.t.join(' ')).slice(0, LIMITES.naCelula) : celula(tab.cel.t.join(' '));
        if (tab.linha) {
          for (let i = 0; i < vezes && tab.linha.length < LIMITES.colunas; i++) { tab.linha.push(t); if (t) celulas++; }
          tab.colunas += vezes;
          if (t && tab.colunas > LIMITES.colunas) { tab.fora = Math.max(tab.fora, Math.min(tab.colunas, MAX_COLUNA)); cortado = true; }
        }
        tab.cel = null;
      } else if (n === 'table-row' && tab && tab.linha) {
        while (tab.linha.length && !tab.linha[tab.linha.length - 1]) tab.linha.length--;
        if (tab.linha.length && celulas > LIMITES.celulas) cortado = true;
        else if (tab.linha.length) {
          const escritas = tab.vezes > 3 ? 1 : tab.vezes; // (a mesma linha mil vezes: basta dizer até onde)
          for (let i = 1; i <= escritas; i++) tab.linhas.push({ n: tab.n + i, c: tab.linha });
          if (escritas < tab.vezes) tab.linhas.push({ n: '…', c: [`(igual até a linha ${tab.n + tab.vezes})`] });
        }
        tab.n += tab.vezes;
        tab.linha = null;
      } else if (n === 'table' && tab) {
        tabelas.pop();
        if (tipo === 'ods') {
          folhas++;
          por(`\n## Planilha "${limpa(tab.nome).slice(0, 120)}"\n`);
          if (!tab.linhas.length && !tab.fora) por('(vazia)');
          else for (const l of planilhaEmTexto(tab.linhas, tab.fora)) por(l);
        } else if (tabelas.length && tabelas[tabelas.length - 1].cel) for (const l of tab.linhas) tabelas[tabelas.length - 1].cel.t.push(l.c.join(' '));
        else { por(''); for (const l of tabelaEmTexto(tab.linhas.map((l2) => l2.c))) por(l); por(''); }
      }
    },
    texto(t) { if (!calada && pilha.length) pilha[pilha.length - 1].t += t.replace(/[ \t\r\n]+/g, ' '); },
  });
  return { texto: partes.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\nAnotações:\n*(?=\n## Slide |$)/g, '\n').trim(), total: folhas, cortado };
}

// ---------------------------------------------------------------------------
// EPUB
// ---------------------------------------------------------------------------
function lerEpub(zip) {
  let raiz = '';
  percorrer(zip.texto('META-INF/container.xml'), { abre(n, d) { if (n === 'rootfile' && !raiz) raiz = atributo(d, 'full-path'); } });
  if (!raiz || !zip.tem(raiz)) throw erro('estragado', 'o EPUB está sem a lista dos capítulos');
  const itens = new Map();
  const ordem = [];
  let titulo = '';
  let lendo = false;
  percorrer(zip.texto(raiz), {
    abre(n, d) { if (n === 'item') itens.set(atributo(d, 'id'), juntarCaminho(raiz, decodificarUrl(atributo(d, 'href')))); else if (n === 'itemref') ordem.push(atributo(d, 'idref')); else if (n === 'title' && !titulo) lendo = true; },
    fecha(n) { if (n === 'title') lendo = false; },
    texto(t) { if (lendo) titulo += t; },
  });
  const partes = [];
  let total = 0;
  let cortado = ordem.length > LIMITES.partes;
  for (const id of ordem.slice(0, LIMITES.partes)) {
    const a = itens.get(id);
    if (!a || !zip.tem(a)) continue;
    if (total > LIMITES.letras) { cortado = true; break; }
    const t = htmlParaTexto(zip.texto(a)).texto;
    if (t) { partes.push(t); total += t.length; }
  }
  return { texto: partes.join('\n\n---\n\n'), titulo: limpa(titulo).slice(0, 200), total: partes.length, cortado };
}
function decodificarUrl(u) { try { return decodeURIComponent(u.split('#')[0]); } catch { return u; } }

/** O título que o autor pôs nas propriedades do arquivo. */
function tituloDoOffice(zip) {
  let t = '';
  let lendo = false;
  const xml = zip.texto('docProps/core.xml') || zip.texto('meta.xml');
  percorrer(xml.slice(0, 200000), { abre(n) { if (n === 'title' && !t) lendo = true; }, fecha(n) { if (n === 'title') lendo = false; }, texto(x) { if (lendo) t += x; } });
  return limpa(t).slice(0, 200);
}

/** Que documento é este ZIP? null quando não é nenhum dos que leio. */
function tipoDoZip(zip) {
  if (zip.tem('word/document.xml')) return 'docx';
  if (zip.tem('xl/workbook.xml')) return 'xlsx';
  if (zip.tem('ppt/presentation.xml')) return 'pptx';
  const m = zip.tem('mimetype') ? zip.texto('mimetype').trim() : '';
  if (m === 'application/epub+zip' || zip.tem('META-INF/container.xml')) return 'epub';
  const o = /^application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)/.exec(m);
  return o ? { text: 'odt', spreadsheet: 'ods', presentation: 'odp' }[o[1]] : null;
}

/** @returns {{ texto: string, titulo: string, total?: number, cortado?: boolean }} */
function lerOffice(zip, tipo) {
  if (tipo === 'epub') return lerEpub(zip);
  if (/^od/.test(tipo) && /<manifest:encryption-data/.test(zip.texto('META-INF/manifest.xml'))) throw erro('protegido', 'o documento tem senha');
  const r = tipo === 'docx' ? lerWord(zip) : tipo === 'xlsx' ? lerExcel(zip) : tipo === 'pptx' ? lerPowerPoint(zip) : lerOdf(zip, tipo);
  return { titulo: tituloDoOffice(zip), ...r };
}

module.exports = { abrirZip, tipoDoZip, lerOffice, LIMITES };
