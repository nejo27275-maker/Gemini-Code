// src/pesquisa/saber.js (v0.112.0) — as fontes de conhecimento da busca (src/pesquisa.js): a Wikipédia, o Stack Overflow
// (código) e o endereço de um CEP (ViaCEP). Cada uma devolve [{ titulo, uri, site, quando?, trecho }].
'use strict';

const { WIKIS } = require('../site/publico/aprender-nucleo');
const { comoTexto, linha, paragrafos, objeto, lista, semEntidades, deHtml, comBusca, json } = require('./texto');

const STACK = 'https://api.stackexchange.com';
const CEP = 'https://viacep.com.br';

/** A Wikipédia: o começo de cada artigo achado e o pedaço dele que fala da busca. */
async function naWikipedia(buscar, { consulta, idioma = 'pt', quantos = 3 }) {
  const j = await json(buscar, comBusca(WIKIS[idioma], '/w/api.php', {
    action: 'query', format: 'json', formatversion: '2', origin: '*', redirects: '1',
    list: 'search', srsearch: consulta, srlimit: String(quantos), srprop: 'snippet',
    generator: 'search', gsrsearch: consulta, gsrlimit: String(quantos), prop: 'extracts', exintro: '1', explaintext: '1', exlimit: String(quantos), exchars: '1000',
  }));
  const q = objeto(j) && objeto(j.query) ? j.query : {};
  const pedaco = new Map(lista(q.search).map((x) => [comoTexto(x.title), deHtml(x.snippet, 300)]));
  return lista(q.pages).sort((a, b) => (Number(a.index) || 99) - (Number(b.index) || 99)).slice(0, quantos).map((p) => {
    const titulo = linha(p.title, 120);
    const comeco = paragrafos(p.extract, 1100);
    const achado = pedaco.get(comoTexto(p.title)) || '';
    // o pedaço que fala da busca só entra quando não é o próprio começo do artigo
    const trecho = achado && !comeco.replace(/\s+/g, ' ').includes(achado.replace(/\s+/g, ' ').slice(0, 60)) ? `${comeco}\n(no artigo: "…${achado}…")` : comeco;
    return titulo && trecho ? { titulo, uri: `${WIKIS[idioma]}/wiki/${encodeURIComponent(titulo.replace(/ /g, '_'))}`, site: idioma === 'pt' ? 'Wikipédia' : 'Wikipédia em inglês', trecho } : null;
  }).filter(Boolean);
}

/** O Stack Overflow: as perguntas mais parecidas e a melhor resposta de cada uma. */
async function noStackOverflow(buscar, { consulta, quantos = 3 }) {
  const j = await json(buscar, comBusca(STACK, '/2.3/search/advanced', { site: 'stackoverflow', q: consulta, answers: '1', order: 'desc', sort: 'relevance', pagesize: String(quantos) }));
  const perguntas = lista(objeto(j) ? j.items : null).filter((x) => Number.isSafeInteger(x.question_id) && x.question_id > 0).slice(0, quantos);
  if (!perguntas.length) return [];
  const ids = perguntas.map((x) => x.question_id);
  const r = await json(buscar, comBusca(STACK, `/2.3/questions/${ids.join(';')}/answers`, { site: 'stackoverflow', order: 'desc', sort: 'votes', filter: 'withbody', pagesize: '12' }));
  const respostas = lista(objeto(r) ? r.items : null);
  return perguntas.map((p) => {
    const dela = respostas.filter((x) => x.question_id === p.question_id);
    const melhor = dela.find((x) => x.is_accepted === true) || dela[0];
    const texto = melhor ? deHtml(melhor.body, 1500) : '';
    if (!texto) return null;
    const quando = Number(melhor.last_activity_date || melhor.creation_date);
    return {
      titulo: linha(semEntidades(comoTexto(p.title)), 160), uri: `https://stackoverflow.com/q/${p.question_id}`, site: 'Stack Overflow',
      ...(quando > 0 && quando < 1e11 ? { quando: `${new Date(quando * 1000).getUTCFullYear()}` } : {}),
      trecho: `${melhor.is_accepted === true ? 'Resposta aceita' : 'Resposta mais votada'}${Number.isSafeInteger(melhor.score) ? ` (${melhor.score} votos)` : ''}:\n${texto}`,
    };
  }).filter((x) => x && x.titulo);
}

/** O CEP dentro de uma busca ("qual o endereço do CEP 01001-000?"): só com a palavra CEP junto, ou quando a busca é só ele. */
function cepDe(texto) {
  const t = comoTexto(texto).slice(0, 200);
  const m = /(?:^|\D)(\d{5})-?(\d{3})(?!\d)/.exec(t);
  return m && (/\bcep\b/i.test(t) || /^\s*\d{5}-?\d{3}\s*$/.test(t)) ? `${m[1]}${m[2]}` : '';
}
async function noCep(buscar, { consulta }) {
  const cep = cepDe(consulta);
  if (!cep) return [];
  const j = await json(buscar, `${CEP}/ws/${cep}/json/`);
  if (!objeto(j) || j.erro || !linha(j.localidade, 80)) return [];
  const bonito = `${cep.slice(0, 5)}-${cep.slice(5)}`;
  const partes = [[j.logradouro, j.complemento].map((x) => linha(x, 120)).filter(Boolean).join(', '), linha(j.bairro, 80), `${linha(j.localidade, 80)}${linha(j.uf, 2) ? ` (${linha(j.uf, 2)})` : ''}`].filter(Boolean);
  return [{
    titulo: `Endereço do CEP ${bonito}`, uri: `${CEP}/ws/${cep}/json/`, site: 'ViaCEP',
    trecho: `${partes.join(', ')}.${linha(j.ddd, 3) ? ` DDD ${linha(j.ddd, 3)}.` : ''}`,
  }];
}

module.exports = { WIKIS, STACK, CEP, naWikipedia, noStackOverflow, cepDe, noCep };
