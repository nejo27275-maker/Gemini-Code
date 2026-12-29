// src/pesquisa/noticias.js (v0.112.0) — as notícias da busca na internet (src/pesquisa.js), só de fontes públicas, sem chave:
//   - a Agência Brasil (a agência pública de notícias, pelos canais de RSS dela): as últimas e as do assunto;
//   - o IBGE (a agência de notícias dele), quando o assunto é um número do país;
//   - o mundo, pelos "Current events" da Wikipédia em inglês (cada acontecimento com o link do jornal que o contou);
//   - a tecnologia, pelo Hacker News.
// Um canal de RSS traz só as últimas (dez por assunto): uma notícia de meses atrás não está aqui, e a resposta diz isso.
'use strict';

const { WIKIS } = require('./saber');
const { comoTexto, cortado, linha, objeto, lista, semAcento, semEntidades, deHtml, LINK, dois, dataDe, comBusca, json } = require('./texto');

const AGENCIA = 'https://agenciabrasil.ebc.com.br';
const IBGE = 'https://servicodados.ibge.gov.br';
const HACKER = 'https://hn.algolia.com';

// ---------------------------------------------------------------------------
// as palavras da busca e o quanto uma notícia fala delas
// ---------------------------------------------------------------------------
const VAZIAS = new Set(('a o as os um uma uns umas de da do das dos em no na nos nas ao aos por para pra pelo pela com sem sobre que quem qual quais como onde quando e ou se mais muito '
  + 'hoje ontem agora amanha semana mes ano dia dias ultima ultimas ultimo ultimos principal principais novidade novidades noticia noticias manchete manchetes aconteceu acontecendo acontece '
  + 'esta estao foi sao ser tem teve brasil brasileiro brasileira brasileiros pais mundo mundial news latest today world the of in on for and to is are about what happened').split(' '));
/** As palavras que dizem o assunto ("quais as últimas notícias sobre juros?" -> ['juros']). */
const palavrasDe = (t) => [...new Set(semAcento(t).split(/[^a-z0-9]+/).filter((p) => p.length >= 2 && !VAZIAS.has(p)))].slice(0, 8);
// "eleição" acha "eleições", "juro" acha "juros"; uma sigla de duas ou três letras (STF, PIB) tem que ser ela mesma
const raiz = (p) => (p.length >= 8 ? p.slice(0, -3) : p.length === 7 ? p.slice(0, -2) : p.length >= 5 ? p.slice(0, -1) : p);
/** Quanto uma notícia fala do assunto (0: não fala o bastante). No título vale mais. */
function pontos(palavras, titulo, resumo) {
  const noTitulo = semAcento(titulo).split(/[^a-z0-9]+/);
  const noResumo = semAcento(resumo).split(/[^a-z0-9]+/);
  let achadas = 0;
  let total = 0;
  for (const p of palavras) {
    const r = raiz(p);
    const bate = p.length <= 3 ? (x) => x === p : (x) => x.startsWith(r);
    const quanto = noTitulo.some(bate) ? 2 : noResumo.some(bate) ? 1 : 0;
    if (quanto) achadas++;
    total += quanto;
  }
  return achadas >= Math.ceil(palavras.length / 2) ? total : 0;
}
/** As que falam do assunto, as que mais falam primeiro (sem assunto, as mais novas). */
function escolher(itens, palavras, quantos) {
  const vistos = new Set();
  return itens.map((x) => ({ x, n: palavras.length ? pontos(palavras, x.titulo, x.trecho) : 1 }))
    .filter(({ x, n }) => { const igual = semAcento(x.titulo).replace(/[^a-z0-9]+/g, ' ').slice(0, 80); if (!n || !x.titulo || vistos.has(igual)) return false; vistos.add(igual); return true; })
    .sort((a, b) => b.n - a.n || (b.x.em || 0) - (a.x.em || 0)).slice(0, quantos).map(({ x: { em, ...x } }) => x);
}

// ---------------------------------------------------------------------------
// a Agência Brasil
// ---------------------------------------------------------------------------
/** O texto da primeira marca com este nome num pedaço de XML (sem CDATA nem entidades). */
function daMarca(xml, nome) {
  const abre = xml.indexOf(`<${nome}>`);
  const fecha = abre < 0 ? -1 : xml.indexOf(`</${nome}>`, abre);
  if (fecha < 0) return '';
  const t = xml.slice(abre + nome.length + 2, fecha).trim();
  return t.startsWith('<![CDATA[') && t.endsWith(']]>') ? t.slice(9, -3) : semEntidades(t);
}
/** Um canal de RSS -> [{ titulo, uri, site, quando?, trecho, em }] */
function lerRss(xml, site) {
  return comoTexto(xml).split('<item>').slice(1, 41).map((cru) => {
    const item = cru.split('</item>')[0].slice(0, 60000);
    const uri = daMarca(item, 'link').trim();
    const ms = Date.parse(daMarca(item, 'pubDate'));
    const em = Number.isFinite(ms) ? ms : 0;
    return { titulo: linha(daMarca(item, 'title'), 220), uri: LINK.test(uri) ? uri : '', site, ...(em ? { quando: dataDe(em) } : {}), trecho: deHtml(daMarca(item, 'description'), 420).replace(/\s*\n\s*/g, ' '), em };
  }).filter((x) => x.titulo && x.uri);
}
// o canal de cada assunto (o de "ultimasnoticias" vai sempre)
const CANAIS = Object.freeze([
  ['economia', /juro|selic|inflac|dolar|banco|impost|tribut|bolsa|\bpib\b|econom|empreg|salario|preco|petrobras|comerci|industri|\bpix\b|credito|gasolina|combust|aposentad|\binss\b/],
  ['esportes', /futebol|\bjogos?\b|campeonat|brasileirao|\bcopa\b|libertadores|selecao|flamengo|palmeiras|corinthians|vasco|fluminense|botafogo|gremio|cruzeiro|volei|basquete|olimp|formula|atlet|esport|corrida|surfe/],
  ['internacional', /guerra|\beua\b|estados unidos|trump|china|russia|ucrania|israel|gaza|\bira\b|argentina|venezuela|cuba|\bonu\b|europa|internaciona|mundo|mundia|world/],
  ['politica', /president|\blula\b|congresso|senad|camara|deputad|ministr|governo|eleic|politic|partido|votac/],
  ['justica', /\bstf\b|\bstj\b|\btse\b|supremo|justica|julgament|tribunal|policia|pris[ao]|preso|crime/],
  ['saude', /saude|vacin|dengue|covid|\bsus\b|hospita|doenca|medic|gripe|virus|cancer/],
  ['educacao', /educac|escol|\benem\b|universidad|professor|alun|estudant|\bsisu\b|prouni|\bfies\b|ensino|vestibular/],
  ['direitos-humanos', /direitos humanos|indigen|quilombol|racis|lgbt|crianc/],
]);
const canaisDe = (consulta) => { const t = semAcento(consulta); return CANAIS.filter(([, re]) => re.test(t)).map(([c]) => c).slice(0, 2); };

async function naAgenciaBrasil(buscar, { consulta, quantos = 6, prazoMs }) {
  const canais = ['ultimasnoticias', ...canaisDe(consulta)];
  const erros = [];
  const partes = await Promise.all(canais.map(async (c) => { try { return lerRss(await buscar(`${AGENCIA}/rss/${c}/feed.xml`, { prazoMs }), 'Agência Brasil'); } catch (e) { erros.push(e); return []; } }));
  if (erros.length === canais.length) throw erros[0];
  return escolher(partes.flat(), palavrasDe(consulta), quantos);
}

// ---------------------------------------------------------------------------
// o IBGE: o número do país mais novo sobre o assunto
// ---------------------------------------------------------------------------
const DO_IBGE = Object.freeze([
  ['desocupação', /desempreg|desocupac/], ['INPC', /\binpc\b/], ['IPCA', /inflac|\bipca\b/], ['população', /populac|habitantes|\bcenso\b/], ['PIB', /\bpib\b/],
  ['rendimento', /\brenda\b|rendimento/], ['indústria', /industri/], ['varejo', /varejo|comercio/], ['serviços', /setor de servicos/], ['safra', /safra|colheita|agricultur/],
]);
const assuntoDoIbge = (consulta) => { const t = semAcento(consulta); const a = DO_IBGE.find(([, re]) => re.test(t)); return a ? a[0] : /\bibge\b/.test(t) ? palavrasDe(consulta).filter((p) => p !== 'ibge')[0] || '' : ''; };
async function noIbge(buscar, { consulta, quantos = 3, prazoMs }) {
  const assunto = assuntoDoIbge(consulta);
  if (!assunto) return [];
  const j = await json(buscar, comBusca(IBGE, '/api/v3/noticias/', { busca: assunto, qtd: String(quantos + 2) }), { prazoMs });
  return lista(objeto(j) ? j.items : null).map((x) => {
    const uri = comoTexto(x.link).replace(/^http:\/\/(?=(?:www\.|agenciadenoticias\.)?ibge\.gov\.br\/)/, 'https://');
    const quando = (/^\d\d\/\d\d\/\d{4}/.exec(comoTexto(x.data_publicacao)) || [''])[0];
    return { titulo: linha(semEntidades(comoTexto(x.titulo)), 220), uri: LINK.test(uri) ? uri : '', site: 'IBGE', ...(quando ? { quando } : {}), trecho: deHtml(x.introducao, 420).replace(/\s*\n\s*/g, ' ') };
  }).filter((x) => x.titulo && x.uri).slice(0, quantos);
}

// ---------------------------------------------------------------------------
// o mundo: os acontecimentos de hoje e de ontem, cada um com o jornal que o contou
// ---------------------------------------------------------------------------
const EM_INGLES = Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
const semWikitexto = (t) => t.replace(/^[*:\s]+/, '').replace(/\{\{[^{}]{0,300}\}\}/g, '').replace(/\[\[(?:[^[\]|]{0,200}\|)?([^[\]|]{0,200})\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^<>]{0,200}>/g, '');
function lerAcontecimentos(j, quando) {
  const texto = objeto(j) && objeto(j.parse) ? comoTexto(j.parse.wikitext).slice(0, 300000) : '';
  const saida = [];
  let secao = 0;
  for (const l of texto.split('\n')) {
    if (/^'''[^']/.test(l)) secao++;
    const link = l[0] === '*' ? /\[(https:\/\/[^\s\]]{4,500})(?:\s([^\]]{0,120}))?\]/.exec(l.slice(0, 4000)) : null;
    if (!link || !LINK.test(link[1])) continue;
    const frase = linha(semWikitexto(l.slice(0, link.index)), 420);
    if (frase.length < 30) continue;
    const jornal = linha(link[2], 60).replace(/^\(|\)$/g, '') || new URL(link[1]).hostname.replace(/^www\./, '');
    saida.push({ titulo: cortado(frase, 160), uri: link[1], site: `${jornal}, pela Wikipédia em inglês`, quando, trecho: frase.length > 160 ? frase : '', secao });
  }
  return saida;
}
async function noMundo(buscar, { consulta, ingles, quantos = 6 }, agora) {
  const dia = (ms) => {
    const d = new Date(ms);
    return json(buscar, comBusca(WIKIS.en, '/w/api.php', { action: 'parse', page: `Portal:Current_events/${d.getUTCFullYear()}_${EM_INGLES[d.getUTCMonth()]}_${d.getUTCDate()}`, prop: 'wikitext', format: 'json', formatversion: '2', origin: '*' }))
      .then((j) => lerAcontecimentos(j, `${dois(d.getUTCDate())}/${dois(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`));
  };
  const [hoje, ontem] = await Promise.all([dia(agora), dia(agora - 86400000)]);
  const palavras = palavrasDe(ingles || consulta);
  if (palavras.length) return escolher([...hoje, ...ontem], palavras, quantos).map(({ secao, ...x }) => x);
  // sem assunto: no máximo dois de cada parte, para não vir só guerra
  const deCada = new Map();
  return [...hoje, ...ontem].filter((x) => { const chave = `${x.quando}/${x.secao}`; const n = (deCada.get(chave) || 0) + 1; deCada.set(chave, n); return n <= 2; }).slice(0, quantos).map(({ secao, ...x }) => x);
}

// ---------------------------------------------------------------------------
// a tecnologia
// ---------------------------------------------------------------------------
const E_TECNOLOGIA = /tecnologi|program|software|javascript|python|linux|android|iphone|\bapple\b|google|microsoft|openai|\bias?\b|inteligencia artificial|\bchips?\b|nvidia|startup|\bai\b|hacker|ciberseg|tech/;
async function noHackerNews(buscar, { consulta, ingles, quantos = 5 }, agora) {
  if (!E_TECNOLOGIA.test(semAcento(`${consulta} ${ingles}`))) return [];
  const palavras = palavrasDe(ingles || consulta).filter((p) => !/^(?:tecnologia|tecnologias|technology|tech)$/.test(p));
  const j = await json(buscar, comBusca(HACKER, '/api/v1/search', palavras.length
    ? { query: palavras.join(' '), tags: 'story', numericFilters: `points>10,created_at_i>${Math.floor(agora / 1000) - 45 * 86400}`, hitsPerPage: String(quantos) }
    : { tags: 'front_page', hitsPerPage: String(quantos) }));
  return lista(objeto(j) ? j.hits : null).map((x) => {
    const id = /^\d{1,12}$/.test(comoTexto(x.objectID)) ? x.objectID : '';
    const uri = LINK.test(comoTexto(x.url)) ? x.url : id ? `https://news.ycombinator.com/item?id=${id}` : '';
    const em = Number.isSafeInteger(x.created_at_i) && x.created_at_i > 0 && x.created_at_i < 1e11 ? x.created_at_i * 1000 : 0;
    return { titulo: linha(x.title, 200), uri, site: uri ? `${new URL(uri).hostname.replace(/^www\./, '')}, pelo Hacker News` : '', ...(em ? { quando: dataDe(em) } : {}), trecho: Number.isSafeInteger(x.points) ? `(em inglês; ${x.points} pontos)` : '(em inglês)' };
  }).filter((x) => x.titulo && x.uri).slice(0, quantos);
}

const E_DO_MUNDO = /\bmundo\b|mundia|internaciona|world|global/;
/** Precisa olhar o mundo? Sem assunto, com um assunto de fora do país, ou quando a IA mandou a busca em inglês. */
const olharOMundo = (consulta, ingles) => { const t = semAcento(consulta); return !palavrasDe(consulta).length || Boolean(ingles) || E_DO_MUNDO.test(t) || canaisDe(t).includes('internacional'); };

module.exports = { AGENCIA, IBGE, HACKER, CANAIS_DE_NOTICIA: CANAIS.map(([c]) => c), palavrasDe, pontos, escolher, lerRss, canaisDe, naAgenciaBrasil, assuntoDoIbge, noIbge, lerAcontecimentos, noMundo, noHackerNews, olharOMundo };
