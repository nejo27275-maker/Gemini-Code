// src/pesquisa/texto.js (v0.112.0) — o texto que a busca na internet traz (src/pesquisa.js), limpo antes de qualquer uso: sem
// controles nem letras invisíveis, com tamanho limitado, e sem poder fechar o bloco de dados que a IA lê.
// Roda igual no Node e no navegador.
'use strict';

// eslint-disable-next-line no-control-regex
const INVISIVEIS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\u2066-\u2069\ufeff]/g;
const comoTexto = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
// nem abrir outra fonte: "[3] ..." no começo de uma linha é como a lista das fontes é escrita (e lida de volta pela página)
const semMarcas = (t) => t.replace(/[⟦⟧]/g, '').replace(/\[(?=\s*(?:fim da pesquisa|PESQUISA N))/gi, '(').replace(/^(\s*)\[(?=\d{1,3}\])/gm, '$1(');
const cortado = (t, max) => (t.length <= max ? t : `${t.slice(0, max).replace(/\s+\S*$/, '')}…`);
const linha = (v, max) => cortado(semMarcas(comoTexto(v).slice(0, max * 8).replace(INVISIVEIS, ' ')).replace(/\s+/g, ' ').trim(), max);
const paragrafos = (v, max) => cortado(semMarcas(comoTexto(v).slice(0, max * 8).replace(/\r\n?/g, '\n').replace(INVISIVEIS, ' ')).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), max);
const objeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const lista = (v) => (Array.isArray(v) ? v.filter(objeto) : []);
const numero = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
/** Um número que o serviço manda como texto ("5.1" -> 5.1), dentro do que faz sentido. */
const numeroEmTexto = (v, min, max) => (/^-?\d{1,15}(?:\.\d{1,12})?$/.test(comoTexto(v)) ? numero(Number(v), min, max) : null);
const semAcento = (t) => comoTexto(t).normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().trim();

const ENTIDADES = Object.freeze({ __proto__: null, amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' });
function semEntidades(t) {
  return t.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (inteira, nome) => {
    if (nome[0] !== '#') return ENTIDADES[nome.toLowerCase()] || inteira;
    const n = /^#x/i.test(nome) ? parseInt(nome.slice(2), 16) : Number(nome.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
  });
}
/** O HTML simples de uma resposta do Stack Overflow, de um trecho da Wikipédia ou de uma notícia -> texto, com o código em blocos. */
function deHtml(html, max) {
  const t = comoTexto(html).slice(0, max * 12)
    .replace(/<pre[^>]{0,200}>\s*(?:<code[^>]{0,200}>)?/gi, '\n```\n').replace(/(?:<\/code>)?\s*<\/pre>/gi, '\n```\n')
    .replace(/<\/?code[^>]{0,200}>/gi, '`').replace(/<li[^>]{0,200}>/gi, '\n- ')
    .replace(/<\/?(?:p|div|br|ul|ol|blockquote|h[1-6]|hr|table|tr)[^>]{0,200}>/gi, '\n')
    .replace(/<[^<>]{0,2000}>/g, '');
  return paragrafos(semEntidades(t), max);
}

/** Um endereço de outro site que pode virar link: https, sem espaço nem o que quebra um texto. */
const LINK = /^https:\/\/[^\s<>"'\\^`{|}]{4,500}$/;

const DIAS = Object.freeze(['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']);
const MESES = Object.freeze(['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']);
const dois = (n) => String(n).padStart(2, '0');
/** O dia de hoje no relógio de quem pergunta: "terça, 29/12/2026". */
const hoje = (agora) => { const d = new Date(agora); return `${DIAS[d.getDay()]}, ${dataDe(agora)}`; };
const dataDe = (ms) => { const d = new Date(ms); return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`; };
/** "2026-12-29..." -> "29/12/2026" ('' quando não é uma data). */
const daIso = (v) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(comoTexto(v)); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
/** 272352.5 -> "R$ 272.352,50" */
const dinheiro = (n, casas = 2) => { const [inteiro, resto] = n.toFixed(casas).split('.'); return `R$ ${inteiro.replace(/\B(?=(\d{3})+$)/g, '.')}${resto ? `,${resto}` : ''}`; };
const porCento = (n, casas = 2) => `${n.toFixed(casas).replace('.', ',')}%`;

const comBusca = (origem, caminho, campos) => `${origem}${caminho}?${new URLSearchParams(campos)}`;
async function json(buscar, url, opcoes) {
  const t = await buscar(url, opcoes);
  try { return JSON.parse(t); } catch { throw new Error('respondeu algo que não entendi'); }
}

module.exports = {
  comoTexto, cortado, linha, paragrafos, objeto, lista, numero, numeroEmTexto, semAcento, semEntidades, deHtml, LINK, DIAS, MESES, dois, hoje, dataDe, daIso, dinheiro, porCento, comBusca, json,
};
