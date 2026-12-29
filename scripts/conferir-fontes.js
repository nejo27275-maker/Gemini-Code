'use strict';
// scripts/conferir-fontes.js (v0.112.0) — confere, na internet de verdade, se as fontes abertas da ferramenta "pesquisar"
// (src/pesquisa.js) respondem como o código espera: a Wikipédia, o Stack Overflow, o GDELT, o Banco Central e o Open-Meteo.
// Os testes de sempre usam respostas de mentira; este mostra o que cada serviço mandou agora, e se ele aceita um pedido vindo
// do navegador (a versão web usa as mesmas fontes). Não usa chave nenhuma.
//   node scripts/conferir-fontes.js
const P = require('../src/pesquisa');
const { buscarNaRede } = require('../src/tools/pesquisaTools');

const CASOS = [
  { nome: 'tempo', pedido: { consulta: 'Campinas, SP', tipo: 'tempo' }, serve: (x) => x.site === 'Open-Meteo' && /Hoje, .+°/.test(x.trecho) },
  { nome: 'cotação do dólar', pedido: { consulta: 'cotação do dólar hoje' }, serve: (x) => /1 USD = R\$ \d/.test(x.trecho) },
  { nome: 'cotação do euro', pedido: { consulta: 'euro', tipo: 'cotacao' }, serve: (x) => /1 EUR = R\$ \d/.test(x.trecho) },
  { nome: 'código', pedido: { consulta: 'cancelar um fetch depois de um prazo', ingles: 'javascript fetch abort after timeout', tipo: 'codigo' }, serve: (x) => x.site === 'Stack Overflow' && x.trecho.length > 80 },
  { nome: 'assunto geral', pedido: { consulta: 'Santos Dumont' }, serve: (x) => x.site === 'Wikipédia' && x.trecho.length > 80 },
  { nome: 'notícias', pedido: { consulta: 'juros do Banco Central do Brasil', ingles: 'Brazil central bank interest rate', tipo: 'noticias' }, serve: (x) => !/^Wikip/.test(x.site), avisa: true },
];

async function aceitaNavegador(nome, url) {
  try {
    const r = await fetch(url, { headers: { origin: 'https://exemplo.invalid', 'user-agent': 'gemini-code (conferir fontes)' }, signal: AbortSignal.timeout(15000) });
    const t = await r.text();
    console.log(`  ${nome}: HTTP ${r.status}, access-control-allow-origin: ${r.headers.get('access-control-allow-origin') || '(nenhum)'}, ${t.length} caracteres`);
  } catch (e) { console.log(`  ${nome}: ${e.message}`); }
}

// (v0.112.0, em estudo) endereços que podem virar fonte: o que cada um manda, em quanto tempo, e se aceita um navegador
const EM_ESTUDO = [
  'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml', 'https://agenciabrasil.ebc.com.br/feed/ultimasnoticias/feed.xml',
  'https://agenciabrasil.ebc.com.br/rss/economia/feed.xml', 'https://agenciabrasil.ebc.com.br/rss/esportes/feed.xml', 'https://agenciabrasil.ebc.com.br/rss/internacional/feed.xml',
  'https://pt.wikipedia.org/api/rest_v1/feed/featured/2026/12/29',
  'https://en.wikipedia.org/w/api.php?action=parse&page=Portal:Current_events/2026_December_28&prop=wikitext&format=json&formatversion=2&origin=*',
  'https://hn.algolia.com/api/v1/search?query=node.js%20release&tags=story&hitsPerPage=3',
  'https://api.gdeltproject.org/api/v2/doc/doc?query=brazil%20interest%20rate%20(sourcelang:por%20OR%20sourcelang:eng)&mode=artlist&format=json&maxrecords=10&timespan=1w',
  'https://servicodados.ibge.gov.br/api/v3/noticias/?busca=desemprego&qtd=3',
  ...[432, 4389, 433, 13522, 188, 195, 1619, 24369].map((n) => `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${n}/dados/ultimos/3?formato=json`),
  'https://api.mercadobitcoin.net/api/v4/tickers?symbols=BTC-BRL,ETH-BRL', 'https://api.coinbase.com/v2/prices/BTC-BRL/spot',
  'https://endoflife.date/api/v1/products/', 'https://endoflife.date/api/v1/products/nodejs/', 'https://endoflife.date/api/v1/products/python/releases/latest',
  'https://registry.npmjs.org/react/latest', 'https://pypi.org/pypi/django/json',
  'https://brasilapi.com.br/api/feriados/v1/2027', 'https://viacep.com.br/ws/01001000/json/',
];
async function estudar(url) {
  const comecou = Date.now();
  try {
    const r = await fetch(url, { headers: { origin: 'https://exemplo.invalid', 'user-agent': 'gemini-code (conferir fontes)' }, signal: AbortSignal.timeout(25000) });
    const t = await r.text();
    const item = t.indexOf('<item');
    console.log(`\n${url}\n  HTTP ${r.status} em ${Date.now() - comecou} ms, ${r.headers.get('content-type')}, CORS ${r.headers.get('access-control-allow-origin') || 'não'}, ${t.length} caracteres${r.redirected ? `, foi para ${r.url}` : ''}${item >= 0 ? `, ${t.split('<item').length - 1} itens` : ''}`);
    console.log(`  ${t.slice(item >= 0 ? item : 0, (item >= 0 ? item : 0) + 1500).replace(/\s+/g, ' ')}`);
  } catch (e) { console.log(`\n${url}\n  ${e.name}: ${e.message} em ${Date.now() - comecou} ms${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`); }
}
async function titulosDoBancoCentral() {
  for (const n of [432, 4389, 433, 13522, 188, 195, 1619, 24369]) {
    try {
      const j = await (await fetch(`https://dadosabertos.bcb.gov.br/api/3/action/package_search?q=${n}&rows=4`, { signal: AbortSignal.timeout(20000) })).json();
      console.log(`  ${n}: ${j.result.results.map((x) => `${x.name} (${x.title}; ${x.license_title})`).join(' | ')}`);
    } catch (e) { console.log(`  ${n}: ${e.message}`); }
  }
  try {
    const t = await (await fetch('https://agenciabrasil.ebc.com.br/sobre', { signal: AbortSignal.timeout(20000) })).text();
    const limpo = t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    console.log(`  Agência Brasil, sobre: ${(limpo.match(/.{0,300}reprodu.{0,500}/i) || ['(nada)'])[0]}`);
    const rss = await (await fetch('https://agenciabrasil.ebc.com.br/rss', { signal: AbortSignal.timeout(20000) })).text();
    console.log(`  endereços de RSS na página: ${[...new Set(rss.match(/[^"' ]*feed[^"' ]*/g) || [])].slice(0, 30).join(' ')}`);
  } catch (e) { console.log(`  Agência Brasil: ${e.message}`); }
}

(async () => {
  if (process.argv.includes('--estudo')) {
    await Promise.all(EM_ESTUDO.slice(0, 1).map(estudar));
    for (const u of EM_ESTUDO.slice(1)) await estudar(u);
    await titulosDoBancoCentral();
    return;
  }
  let ruins = 0;
  const crus = new Map();
  const buscar = async (url) => { const t = await buscarNaRede(url); crus.set(url, t); return t; };
  for (const c of CASOS) {
    crus.clear();
    const pedido = P.lerPedido(c.pedido);
    const comecou = Date.now();
    const r = await P.pesquisarAberto(pedido, { buscar });
    const bom = r.itens.some(c.serve);
    if (!bom && !c.avisa) ruins++;
    console.log(`\n${bom ? 'ok   ' : c.avisa ? 'aviso' : 'FALHA'} ${c.nome} (${pedido.tipo}, ${Date.now() - comecou} ms)${r.falhas.length ? ` — ${r.falhas.join('; ')}` : ''}`);
    for (const x of r.itens.slice(0, 4)) console.log(`  - ${x.titulo} [${x.site}${x.quando ? `, ${x.quando}` : ''}] ${x.uri}\n    ${x.trecho.slice(0, 420).replace(/\n/g, '\n    ')}`);
    if (!bom) for (const [url, t] of crus) console.log(`  cru ${url.slice(0, 160)}\n    ${t.slice(0, 700).replace(/\s+/g, ' ')}`);
  }
  console.log('\nVindo de um navegador (CORS):');
  await aceitaNavegador('Wikipédia', `${P.ENDERECOS.wikipedia}/w/api.php?action=query&format=json&origin=*&list=search&srsearch=lua`);
  await aceitaNavegador('Stack Exchange', `${P.ENDERECOS.codigo}/2.3/info?site=stackoverflow`);
  await aceitaNavegador('GDELT', `${P.ENDERECOS.noticias}/api/v2/doc/doc?query=brazil&mode=artlist&format=json&maxrecords=3`);
  await aceitaNavegador('Banco Central', `${P.ENDERECOS.moeda}/olinda/servico/PTAX/versao/v1/odata/Moedas?%24top=3&%24format=json`);
  await aceitaNavegador('Open-Meteo (lugares)', `${P.ENDERECOS.lugar}/v1/search?name=Recife&count=1&language=pt&format=json`);
  await aceitaNavegador('Open-Meteo (tempo)', `${P.ENDERECOS.tempo}/v1/forecast?latitude=-8.05&longitude=-34.88&current=temperature_2m`);
  console.log(ruins ? `\n${ruins} fonte(s) não responderam como o código espera.` : '\nAs fontes respondem como o código espera.');
  process.exit(ruins ? 1 : 0);
})();
