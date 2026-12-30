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
// a linguagem do assunto e a etiqueta dela lá: o título de uma pergunta de JavaScript quase nunca diz "javascript"
const ETIQUETAS = Object.freeze({
  __proto__: null, javascript: 'javascript', js: 'javascript', typescript: 'typescript', python: 'python', python3: 'python', java: 'java', kotlin: 'kotlin', swift: 'swift', php: 'php', ruby: 'ruby', rust: 'rust',
  golang: 'go', go: 'go', dart: 'dart', flutter: 'flutter', react: 'reactjs', reactjs: 'reactjs', angular: 'angular', vue: 'vue.js', node: 'node.js', nodejs: 'node.js', css: 'css', html: 'html', sql: 'sql', mysql: 'mysql',
  postgres: 'postgresql', postgresql: 'postgresql', mongodb: 'mongodb', docker: 'docker', bash: 'bash', git: 'git', django: 'django', pandas: 'pandas', android: 'android',
});
const MUITOS_VOTOS = 10;
const VOTOS_DE_SOBRA = 50;
/** As buscas com uma palavra a menos ("fetch timeout" sem "abort"): a pergunta certa raramente tem no título todas as da pessoa. */
function comUmaAMenos(palavras) {
  const p = palavras.slice(0, 4);
  return p.length <= 2 ? [p] : p.map((_, i) => p.filter((__, j) => j !== i));
}
/**
 * O Stack Overflow: as perguntas que mais falam do assunto e a melhor resposta de cada uma. A ordem do serviço sozinha trazia
 * uma pergunta parecida e sem votos: aqui contam a ordem dele, as palavras no título, os votos e, no fim, os votos da resposta
 * (é ela que a pessoa vai usar). Se nenhuma resposta boa apareceu, procura de novo com uma palavra a menos, pelas mais votadas.
 */
async function noStackOverflow(buscar, { consulta, emPortugues = false, quantos = 3 }) {
  const site = emPortugues ? 'pt.stackoverflow' : 'stackoverflow';
  const pedir = (caminho, campos) => json(buscar, comBusca(STACK, `/2.3${caminho}`, { site, order: 'desc', ...campos }));
  const palavras = palavrasDe(consulta);
  const doAssunto = palavras.filter((p) => !(p in ETIQUETAS));
  const etiqueta = ETIQUETAS[palavras.find((p) => p in ETIQUETAS) || ''] || '';
  /** Quantas palavras do assunto a pergunta tem, no título ou (a linguagem) na etiqueta. */
  const doTema = (x, titulo) => palavras.filter((p) => pontos([p], titulo, '') > 0 || (p in ETIQUETAS && Array.isArray(x.tags) && x.tags.includes(ETIQUETAS[p]))).length;
  const melhores = new Map(); // a pergunta -> { id, titulo, tema, vale, respostas }
  const juntar = (listas) => {
    for (const l of listas) {
      if (l.status === 'rejected') continue;
      lista(objeto(l.value) ? l.value.items : null).forEach((x, i) => {
        const titulo = linha(semEntidades(comoTexto(x.title)), 160);
        if (!Number.isSafeInteger(x.question_id) || x.question_id <= 0 || !titulo || votosDe(x) < 0 || x.answer_count === 0) return;
        // cada palavra do assunto no título vale mais do que dobrar os votos: uma pergunta famosa de outro assunto não passa na frente
        const tema = doTema(x, titulo);
        const vale = Math.log2(1 + votosDe(x)) + 2 * tema - i / 2 + (melhores.has(x.question_id) ? 1 : 0);
        const antes = melhores.get(x.question_id);
        if (!antes) melhores.set(x.question_id, { id: x.question_id, titulo, tema, vale, respostas: null });
        else Object.assign(antes, { vale: Math.max(vale, antes.vale), tema: Math.max(tema, antes.tema) });
      });
    }
  };
  /** As respostas das melhores perguntas que ainda não as têm, num pedido só. */
  const lerRespostas = async () => {
    const faltam = [...melhores.values()].sort((a, b) => b.vale - a.vale).slice(0, 8).filter((p) => !p.respostas);
    if (!faltam.length) return;
    const r = await pedir(`/questions/${faltam.map((x) => x.id).join(';')}/answers`, { sort: 'votes', filter: 'withbody', pagesize: '60' });
    const respostas = lista(objeto(r) ? r.items : null);
    for (const p of faltam) p.respostas = respostas.filter((x) => x.question_id === p.id && votosDe(x) >= 0).sort((a, b) => votosDe(b) - votosDe(a));
  };
  const votosDaMelhor = (p) => (p.respostas && p.respostas.length ? votosDe(p.respostas[0]) : -1);
  // só as que falam de pelo menos metade do assunto: uma famosa que só cita a linguagem ("O que é o Docker?") não responde nada
  const prontas = () => [...melhores.values()].filter((p) => votosDaMelhor(p) >= 0 && p.tema * 2 >= palavras.length)
    .map((p) => ({ ...p, vale: p.vale + 1.5 * Math.log2(1 + votosDaMelhor(p)) })).sort((a, b) => b.vale - a.vale);

  // a busca dos trechos olha também dentro das respostas; a avançada, as perguntas com todas as palavras (em português, sem o "como", "um", "por"...)
  const listas = await Promise.allSettled([
    pedir('/search/excerpts', { sort: 'relevance', q: consulta, pagesize: '15' }),
    pedir('/search/advanced', { sort: 'relevance', q: emPortugues && palavras.length ? palavras.join(' ') : consulta, answers: '1', pagesize: '12' }),
  ]);
  if (listas.every((l) => l.status === 'rejected')) throw listas[0].reason;
  juntar(listas);
  await lerRespostas();
  let achadas = prontas();
  if (!emPortugues && doAssunto.length >= 2 && !achadas.some((p) => votosDaMelhor(p) >= VOTOS_DE_SOBRA)) {
    // (com `q`, e não `title`: no título ele exige as palavras juntas, nessa ordem, e "fetch timeout" só achava "Jenkins git fetch timeout")
    juntar(await Promise.allSettled(comUmaAMenos(doAssunto).map((p) => pedir('/search/advanced', { sort: 'relevance', q: p.join(' '), ...(etiqueta ? { tagged: etiqueta } : {}), answers: '1', pagesize: '8' }))));
    await lerRespostas().catch(() => {}); // (o que já veio vale)
    achadas = prontas();
  }
  // com uma resposta votada na mão, a que ninguém votou só ocupa lugar
  if (achadas.some((p) => votosDaMelhor(p) >= MUITOS_VOTOS)) achadas = achadas.filter((p) => votosDaMelhor(p) > 0);
  return achadas.slice(0, quantos).map((p) => {
    // a aceita resolveu o caso de quem perguntou; quando outra tem muito mais votos, é a que resolve hoje
    const aceita = p.respostas.find((x) => x.is_accepted === true);
    const melhor = aceita && votosDe(p.respostas[0]) < votosDe(aceita) + 10 ? aceita : p.respostas[0];
    const texto = deHtml(melhor.body, 1500);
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
