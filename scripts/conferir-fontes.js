'use strict';
// scripts/conferir-fontes.js (v0.112.0) — confere, na internet de verdade, se as fontes abertas da ferramenta "pesquisar"
// (src/pesquisa.js e src/pesquisa/) respondem como o código espera. Os testes de sempre usam respostas de mentira; este mostra
// o que cada serviço mandou agora, confere os números de uma fonte com os de outra e vê se cada uma aceita um pedido vindo do
// navegador (a versão web usa as mesmas). Não usa chave nenhuma.
//   node scripts/conferir-fontes.js
const P = require('../src/pesquisa');
const N = require('../src/pesquisa/noticias');
const M = require('../src/pesquisa/numeros');
const C = require('../src/pesquisa/clima');
const { json } = require('../src/pesquisa/texto');
const { antesDaIA } = require('../src/pesquisa/antes');
const { buscarNaRede } = require('../src/tools/pesquisaTools');

const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const de = (site, minimo = 40) => (x) => x.site.startsWith(site) && x.trecho.length >= minimo;
const CASOS = [
  ['tempo', { consulta: 'Campinas, SP', tipo: 'tempo' }, (x) => x.site === 'Open-Meteo' && /Hoje, .+°/.test(x.trecho)],
  ['a hora num lugar', { consulta: 'que horas são em Tóquio?' }, (x) => /^Agora são \d\d:\d\d de .*Japão \(Asia\/Tokyo, UTC\+9\)/.test(x.trecho)],
  ['a hora no Brasil', { consulta: 'que horas são em Manaus' }, (x) => /America\/Manaus, UTC-4/.test(x.trecho)],
  ['uma conversão', { consulta: 'quanto é 100 dólares em reais?' }, (x) => /\. 100 USD = R\$ \d{3},\d\d\./.test(x.trecho)],
  ['cotação do dólar', { consulta: 'cotação do dólar hoje' }, (x) => /1 USD = R\$ \d/.test(x.trecho)],
  ['duas moedas', { consulta: 'dólar e euro' }, (x) => /1 EUR = R\$ \d/.test(x.trecho)],
  ['juros', { consulta: 'quanto está a selic?' }, (x) => /básicos\), definida pelo Copom: \d+,\d\d% ao ano/.test(x.trecho)],
  ['inflação', { consulta: 'inflação hoje' }, (x) => /IPCA de \S+ de \d{4}: -?\d+,\d\d%\. Acumulado em 12 meses/.test(x.trecho)],
  ['outros índices', { consulta: 'cdi, inpc, poupança e salário mínimo', tipo: 'cotacao' }, (x) => /R\$ \d\.\d{3},\d\d/.test(x.trecho)],
  ['desemprego', { consulta: 'taxa de desemprego' }, (x) => /PNAD/.test(x.trecho)],
  ['bitcoin', { consulta: 'quanto está o bitcoin' }, (x) => /1 BTC = R\$ [\d.]+,\d\d/.test(x.trecho)],
  ['CEP', { consulta: 'qual o endereço do CEP 01001-000?' }, (x) => /Praça da Sé/.test(x.trecho)],
  ['versão de um programa', { consulta: 'qual a última versão do Node.js?' }, (x) => x.site === 'endoflife.date' && /A mais nova: \d+\.\d+/.test(x.trecho) && /LTS/.test(x.trecho) && !/Com suporte hoje:[^]*\n- (?:14|16|18)\b[^]*/.test(x.trecho)],
  ['suporte de uma linha', { consulta: 'até quando o python 3.12 tem suporte?' }, (x) => /A que você perguntou: 3\.12.*suporte até/.test(x.trecho)],
  ['um sistema', { consulta: 'versão mais nova do ubuntu' }, (x) => /Ubuntu/.test(x.titulo)],
  ['pacote do npm', { consulta: 'npm react', tipo: 'versao' }, (x) => /npm install react@\d/.test(x.trecho)],
  ['pacote do Python', { consulta: 'pip django', tipo: 'versao' }, (x) => /pip install django==\d/.test(x.trecho)],
  ['pacote do Maven', { consulta: 'com.google.guava:guava', tipo: 'versao' }, (x) => /guava:\d/.test(x.trecho), 'avisa'],
  ['código', { consulta: 'cancelar um fetch depois de um prazo', ingles: 'javascript fetch abort after timeout', tipo: 'codigo' }, (x) => /^Stack Overflow/.test(x.site) && /AbortController|AbortSignal/.test(x.trecho)],
  ['código, só em português', { consulta: 'como ler um arquivo linha por linha em python', tipo: 'codigo' }, de('Stack Overflow em português', 80)],
  ['assunto geral', { consulta: 'Santos Dumont' }, de('Wikipédia', 80)],
  ['notícias de hoje', { consulta: 'quais as notícias de hoje?' }, de('Agência Brasil')],
  ['notícias de um assunto', { consulta: 'notícias sobre economia e juros' }, de('Agência Brasil'), 'avisa'],
  ['notícias do mundo', { consulta: 'notícias do mundo', ingles: 'world news' }, (x) => /pela Wikipédia/.test(x.site)],
  ['notícias de tecnologia', { consulta: 'novidades de inteligência artificial', ingles: 'AI model release', tipo: 'noticias' }, (x) => /Hacker News/.test(x.site)],
  ['números do país', { consulta: 'notícias do desemprego no Brasil' }, de('IBGE')],
];

// um lugar do jeito que a pessoa escreve -> o fuso da cidade que ela quis dizer
const LUGARES = [
  ['Nova York', 'America/New_York'], ['Moscou', 'Europe/Moscow'], ['Amsterdã', 'Europe/Amsterdam'], ['Madri', 'Europe/Madrid'], ['Cingapura', 'Asia/Singapore'], ['Copenhague', 'Europe/Copenhagen'],
  ['Seul', 'Asia/Seoul'], ['Nova Délhi', 'Asia/Kolkata'], ['Cidade do México', 'America/Mexico_City'], ['Santiago', 'America/Santiago'], ['Londres', 'Europe/London'], ['Lisboa', 'Europe/Lisbon'],
  ['Miami', 'America/New_York'], ['Los Angeles', 'America/Los_Angeles'], ['Dubai', 'Asia/Dubai'], ['Pequim', 'Asia/Shanghai'], ['Berlim', 'Europe/Berlin'], ['Buenos Aires', 'America/Argentina/Buenos_Aires'],
  ['Rio', 'America/Sao_Paulo'], ['Floripa', 'America/Sao_Paulo'], ['BH', 'America/Sao_Paulo'], ['Fernando de Noronha', 'America/Noronha'], ['Rio Branco', 'America/Rio_Branco'], ['Santa Cruz, RN', 'America/Fortaleza'],
  ['Japão', 'Asia/Tokyo'], ['Portugal', 'Europe/Lisbon'], ['Nova Zelândia', 'Pacific/Auckland'], ['Itália', 'Europe/Rome'], ['Havaí', 'Pacific/Honolulu'], ['China', 'Asia/Shanghai'], ['Londrina', 'America/Sao_Paulo'],
];

async function aceitaNavegador(nome, url) {
  try {
    const r = await fetch(url, { headers: { origin: 'https://exemplo.invalid', 'user-agent': 'gemini-code (conferir fontes)' }, signal: AbortSignal.timeout(15000) });
    const t = await r.text();
    console.log(`  ${nome}: HTTP ${r.status}, access-control-allow-origin: ${r.headers.get('access-control-allow-origin') || '(nenhum)'}, ${t.length} caracteres`);
  } catch (e) { console.log(`  ${nome}: ${e.message}`); }
}

(async () => {
  let ruins = 0;
  const crus = new Map();
  const umaVez = async (url, o) => { const t = await buscarNaRede(url, o); crus.set(url, t); return t; };
  const buscar = P.comOutraTentativa(umaVez); // (o pesquisarAberto já tenta de novo sozinho; as contas daqui, não)
  const conferir = (nome, bom, dito) => { if (!bom) ruins++; console.log(`${bom ? 'ok   ' : 'FALHA'} ${nome}: ${dito}`); };
  for (const [nome, args, serve, avisa] of CASOS) {
    crus.clear();
    const pedido = P.lerPedido(args);
    const comecou = Date.now();
    const r = await P.pesquisarAberto(pedido, { buscar: umaVez });
    const bom = r.itens.some(serve);
    if (!bom && !avisa) ruins++;
    console.log(`\n${bom ? 'ok   ' : avisa ? 'aviso' : 'FALHA'} ${nome}: "${args.consulta}" (${pedido.tipo}, ${Date.now() - comecou} ms)${r.falhas.length ? ` — ${r.falhas.join('; ')}` : ''}`);
    for (const x of r.itens.slice(0, 10)) console.log(`  - ${x.titulo} [${x.site}${x.quando ? `, ${x.quando}` : ''}] ${x.uri}\n    ${x.trecho.slice(0, 520).replace(/\n/g, '\n    ')}`);
    if (!bom) for (const [url, t] of crus) console.log(`  cru ${url.slice(0, 160)}\n    ${t.slice(0, 900).replace(/\s+/g, ' ')}`);
  }

  console.log('\nOs números de uma fonte com os de outra:');
  const serie = async (n, quantos) => (await json(buscar, `${P.ENDERECOS.series}/dados/serie/bcdata.sgs.${n}/dados/ultimos/${quantos}?formato=json`)).map((x) => Number(x.valor));
  const doIbge = async (busca) => json(buscar, `${P.ENDERECOS.ibge}/api/v3/noticias/?busca=${encodeURIComponent(busca)}&qtd=6`).then((j) => j.items.map((x) => `${x.titulo} ${x.introducao}`).join(' '));
  const pct = (v, casas = 2) => v.toFixed(casas).replace('.', ',');
  try {
    const meses = await serie(433, 12);
    const composto = (meses.reduce((t, v) => t * (1 + v / 100), 1) - 1) * 100;
    const [ano] = (await serie(13522, 1)).slice(-1);
    conferir('o IPCA de 12 meses é o dos 12 meses compostos', Math.abs(composto - ano) < 0.02, `${pct(composto)}% e ${pct(ano)}%`);
    const [selic, cdi] = [(await serie(432, 1))[0], (await serie(4389, 1))[0]];
    conferir('o CDI fica logo abaixo da Selic', selic - cdi >= 0 && selic - cdi < 0.3, `${pct(selic)}% e ${pct(cdi)}%`);
    conferir('o IPCA do mês é o que o IBGE noticiou', (await doIbge('IPCA')).includes(`${pct(meses.at(-1))}%`), `${pct(meses.at(-1))}%`);
    // o INPC não aparece no resumo das notícias: o número dele está nos dados do IBGE (a tabela 7063, o índice geral)
    const [inpc] = (await serie(188, 1)).slice(-1);
    const doSidra = await json(buscar, `${P.ENDERECOS.ibge}/api/v3/agregados/7063/periodos/-1/variaveis/44?localidades=N1[all]&classificacao=315[7169]`);
    const [mesDele, valorDele] = Object.entries(doSidra[0].resultados[0].series[0].serie)[0];
    conferir('o INPC do mês é o dos dados do IBGE', Number(valorDele) === inpc, `${pct(inpc)}% no Banco Central, ${valorDele}% em ${mesDele} no IBGE (${doSidra[0].variavel})`);
    const [desemprego] = (await serie(24369, 1)).slice(-1);
    conferir('o desemprego é o que o IBGE noticiou', (await doIbge('desocupação')).includes(`${pct(desemprego, 1)}%`), `${pct(desemprego, 1)}%`);
  } catch (e) { conferir('as séries', false, e.message); }

  console.log('\nOs lugares, do jeito que a pessoa escreve:');
  for (const [nome, fuso] of LUGARES) {
    crus.clear();
    const lugar = await C.acharLugar(buscar, C.lerLugar(nome)).catch((e) => ({ nome: e.message }));
    conferir(nome, Boolean(lugar) && lugar.fuso === fuso, lugar ? [lugar.nome, lugar.estado, lugar.pais, lugar.fuso, lugar.gente].filter(Boolean).join(', ') : 'não achou');
    if (!lugar || lugar.fuso !== fuso) {
      for (const t of crus.values()) { for (const x of JSON.parse(t).results || []) console.log(`    ${[x.name, x.admin1, x.country, x.feature_code, x.population, x.timezone].join(' | ')}`); }
    }
    await pausa(150);
  }

  console.log('\nExploração: o que cada busca do Stack Overflow traz');
  const doStack = async (caminho, campos) => {
    try {
      const j = JSON.parse(await umaVez(`${P.ENDERECOS.codigo}/2.3${caminho}?${new URLSearchParams({ site: 'stackoverflow', order: 'desc', pagesize: '8', ...campos })}`));
      return `[restam ${j.quota_remaining}] ${(j.items || []).slice(0, 6).map((x) => `${x.score} "${String(x.title).slice(0, 80)}"${x.item_type ? ` (${x.item_type})` : ''}`).join(' | ') || '(nada)'}`;
    } catch (e) { return e.message; }
  };
  for (const [frase, tag, resto] of [['javascript fetch abort after timeout', 'javascript', 'fetch abort timeout'], ['python read file line by line', 'python', 'read file line by line'], ['git undo last commit', 'git', 'undo last commit'],
    ['postgres upsert on conflict', 'postgresql', 'upsert on conflict'], ['react useEffect infinite loop', 'reactjs', 'useEffect infinite loop']]) {
    console.log(`  ${frase}`);
    console.log(`    parecidas: ${await doStack('/similar', { sort: 'relevance', title: frase })}`);
    console.log(`    parecidas por votos: ${await doStack('/similar', { sort: 'votes', title: frase })}`);
    console.log(`    avançada: ${await doStack('/search/advanced', { sort: 'relevance', q: frase, answers: '1' })}`);
    console.log(`    avançada por votos: ${await doStack('/search/advanced', { sort: 'votes', q: frase, answers: '1' })}`);
    console.log(`    avançada com a etiqueta, por votos: ${await doStack('/search/advanced', { sort: 'votes', q: resto, tagged: tag, answers: '1' })}`);
    console.log(`    avançada com a etiqueta: ${await doStack('/search/advanced', { sort: 'relevance', q: resto, tagged: tag, answers: '1' })}`);
    console.log(`    trechos: ${await doStack('/search/excerpts', { sort: 'relevance', q: frase })}`);
    await pausa(300);
  }

  // antes da IA: a mensagem inteira da pessoa, do jeito que ela escreve, já traz o dado
  console.log('\nAntes da IA (a mensagem da pessoa -> o dado, num pedido só):');
  for (const [fala, certo] of [['oi, quanto está o dólar hoje?', /1 USD = R\$/], ['vai chover amanhã em Campinas?', /Amanhã, .+°/], ['que horas são agora em Nova York?', /America\/New_York/], ['qual a última versão do node?', /A mais nova: \d/], ['de onde é o CEP 01001-000?', /Praça da Sé/], ['quais as notícias de hoje?', /Agência Brasil/]]) {
    const a = antesDaIA(fala);
    const comecou = Date.now();
    const r = a ? await P.pesquisarAberto(P.lerPedido(a), { buscar: umaVez }) : { itens: [], falhas: ['não reconheceu a pergunta'] };
    const achou = r.itens.find((x) => certo.test(`${x.trecho} ${x.site}`));
    conferir(`"${fala}"`, Boolean(achou), achou ? `${Date.now() - comecou} ms, ${achou.trecho.split('\n')[0].slice(0, 120)}` : r.falhas.join('; ') || 'veio outra coisa');
  }

  console.log('\nOs canais da Agência Brasil e as páginas que a pessoa abre:');
  for (const c of ['ultimasnoticias', ...N.CANAIS_DE_NOTICIA]) {
    try { const itens = N.lerRss(await buscar(`${N.AGENCIA}/rss/${c}/feed.xml`), 'x'); conferir(c, itens.length > 0 && itens.every((x) => x.em > 0), `${itens.length} notícias, a primeira de ${itens.length ? itens[0].quando || 'sem data' : '-'}`); } catch (e) { conferir(c, false, e.message); }
  }
  for (const u of new Set([...M.INDICES.map((i) => i.uri), 'https://www.mercadobitcoin.com.br/', 'https://endoflife.date/nodejs'])) {
    try { const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) gemini-code' }, signal: AbortSignal.timeout(20000) }); await r.arrayBuffer(); console.log(`  HTTP ${r.status} ${u}`); } catch (e) { console.log(`  ${e.message} ${u}`); }
  }

  console.log('\nVindo de um navegador (CORS):');
  const E = P.ENDERECOS;
  for (const [nome, url] of Object.entries({
    'Wikipédia': `${E.wikipedia}/w/api.php?action=query&format=json&origin=*&list=search&srsearch=lua`, 'Stack Exchange': `${E.codigo}/2.3/info?site=stackoverflow`, 'Agência Brasil': `${E.noticias}/rss/ultimasnoticias/feed.xml`,
    IBGE: `${E.ibge}/api/v3/noticias/?qtd=1`, 'Hacker News': `${E.tecnologia}/api/v1/search?tags=front_page&hitsPerPage=1`, PTAX: `${E.moeda}/olinda/servico/PTAX/versao/v1/odata/Moedas?%24top=3&%24format=json`,
    'Séries do BC': `${E.series}/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json`, 'Mercado Bitcoin': `${E.cripto}/api/v4/tickers?symbols=BTC-BRL`, 'Open-Meteo (lugares)': `${E.lugar}/v1/search?name=Recife&count=1&language=pt&format=json`,
    'Open-Meteo (tempo)': `${E.tempo}/v1/forecast?latitude=-8.05&longitude=-34.88&current=temperature_2m`, 'endoflife.date': `${E.versoes}/api/v1/products/nodejs/`, npm: `${E.npm}/react/latest`, PyPI: `${E.pypi}/rss/project/django/releases.xml`, ViaCEP: `${E.cep}/ws/01001000/json/`,
  })) { await aceitaNavegador(nome, url); await pausa(400); } // (pedidos colados fazem a Wikipédia mandar esperar)
  console.log(ruins ? `\n${ruins} fonte(s) não responderam como o código espera.` : '\nAs fontes respondem como o código espera.');
  process.exit(ruins ? 1 : 0);
})();
