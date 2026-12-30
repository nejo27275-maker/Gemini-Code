// src/pesquisa/saber.js (v0.112.0) — as fontes de conhecimento da busca (src/pesquisa.js): a Wikipédia, o Stack Overflow
// (código, em inglês e em português) e o endereço de um CEP (ViaCEP). Cada uma devolve [{ titulo, uri, site, quando?, trecho }].
'use strict';

const { WIKIS } = require('../site/publico/aprender-nucleo');
const { comoTexto, linha, paragrafos, objeto, lista, numero, semEntidades, deHtml, comBusca, json } = require('./texto');
const { palavrasDe, pontos } = require('./palavras');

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

const votosDe = (x) => numero(x.score, -1e6, 1e7) || 0;
/**
 * O Stack Overflow: as perguntas que mais falam do assunto e a melhor resposta de cada uma. Há duas buscas lá: a das perguntas
 * parecidas com uma frase e a que exige todas as palavras (de uma frase inteira ela acha pouco); vão as duas juntas. Só pela
 * ordem do serviço vinha na frente uma pergunta parecida e sem votos: aqui contam a ordem dele, as palavras do título e os votos.
 */
async function noStackOverflow(buscar, { consulta, emPortugues = false, quantos = 3 }) {
  const site = emPortugues ? 'pt.stackoverflow' : 'stackoverflow';
  const comum = { site, order: 'desc', sort: 'relevance', pagesize: '12' };
  const listas = await Promise.allSettled([
    json(buscar, comBusca(STACK, '/2.3/similar', { ...comum, title: consulta })), json(buscar, comBusca(STACK, '/2.3/search/advanced', { ...comum, q: consulta, answers: '1' })),
  ]);
  if (listas.every((l) => l.status === 'rejected')) throw listas[0].reason;
  const palavras = palavrasDe(consulta);
  const noTitulo = (titulo) => palavras.filter((p) => pontos([p], titulo, '') > 0).length;
  const melhores = new Map();
  for (const l of listas) {
    if (l.status === 'rejected') continue;
    lista(objeto(l.value) ? l.value.items : null).forEach((x, i) => {
      const titulo = linha(semEntidades(comoTexto(x.title)), 160);
      if (!Number.isSafeInteger(x.question_id) || x.question_id <= 0 || !titulo || votosDe(x) < 0 || x.answer_count === 0) return;
      // cada palavra do assunto no título vale mais do que dobrar os votos: uma pergunta famosa de outro assunto não passa na frente
      const vale = Math.log2(1 + votosDe(x)) + 2 * noTitulo(titulo) - i / 2 + (melhores.has(x.question_id) ? 1 : 0);
      const antes = melhores.get(x.question_id);
      if (!antes || vale > antes.vale) melhores.set(x.question_id, { id: x.question_id, titulo, vale });
    });
  }
  const perguntas = [...melhores.values()].sort((a, b) => b.vale - a.vale).slice(0, quantos);
  if (!perguntas.length) return [];
  const r = await json(buscar, comBusca(STACK, `/2.3/questions/${perguntas.map((x) => x.id).join(';')}/answers`, { site, order: 'desc', sort: 'votes', filter: 'withbody', pagesize: '30' }));
  const respostas = lista(objeto(r) ? r.items : null);
  return perguntas.map((p) => {
    const dela = respostas.filter((x) => x.question_id === p.id).sort((a, b) => votosDe(b) - votosDe(a));
    // a aceita resolveu o caso de quem perguntou; quando outra tem muito mais votos, é a que resolve hoje
    const aceita = dela.find((x) => x.is_accepted === true);
    const melhor = aceita && votosDe(dela[0]) < votosDe(aceita) + 10 ? aceita : dela[0];
    const texto = melhor && votosDe(melhor) >= 0 ? deHtml(melhor.body, 1500) : '';
    if (!texto) return null;
    const quando = numero(melhor.last_activity_date, 1, 1e11) || numero(melhor.creation_date, 1, 1e11);
    return {
      titulo: p.titulo, uri: `https://${emPortugues ? 'pt.' : ''}stackoverflow.com/q/${p.id}`, site: emPortugues ? 'Stack Overflow em português' : 'Stack Overflow',
      ...(quando ? { quando: `${new Date(quando * 1000).getUTCFullYear()}` } : {}),
      trecho: `${melhor === aceita ? 'Resposta aceita' : 'Resposta mais votada'} (${votosDe(melhor)} ${votosDe(melhor) === 1 ? 'voto' : 'votos'}):\n${texto}`,
    };
  }).filter(Boolean);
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
