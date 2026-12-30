'use strict';
// tests/pesquisaFontes.test.js (v0.112.0) — cada fonte aberta da busca na internet (src/pesquisa/), com respostas de mentira no
// formato de cada serviço. Os serviços de verdade são conferidos por scripts/conferir-fontes.js (.github/workflows/fontes.yml).
const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const P = require('../src/pesquisa');
const S = require('../src/pesquisa/saber');
const N = require('../src/pesquisa/noticias');
const M = require('../src/pesquisa/numeros');
const C = require('../src/pesquisa/clima');
const L = require('../src/pesquisa/lugares');
const V = require('../src/pesquisa/versoes');
const W = require('../src/pesquisa/palavras');

const AGORA = Date.UTC(2026, 11, 29, 15, 0, 0);
beforeEach(() => V._esquecer());

/** Um `buscar` de mentira: [parte do endereço, resposta (texto, objeto ou erro)]. Guarda os endereços pedidos. */
function rede(...regras) {
  const pedidos = [];
  const buscar = async (url) => {
    pedidos.push(String(url));
    const r = regras.find(([parte]) => String(url).includes(parte));
    if (!r) throw new Error('sem conexão');
    const v = typeof r[1] === 'function' ? r[1](String(url)) : r[1];
    if (v instanceof Error) throw v;
    return typeof v === 'string' ? v : JSON.stringify(v);
  };
  return { buscar, pedidos };
}
const WIKI = {
  query: {
    search: [{ title: 'Santos Dumont', snippet: 'com o <span class="searchmatch">14-bis</span> em Paris' }],
    pages: [{ title: 'Pioneiros da aviação', index: 2, extract: 'Lista de pioneiros.' }, { title: 'Santos Dumont', index: 1, extract: 'Alberto Santos Dumont foi um aeronauta brasileiro.' }],
  },
};

// ---------------------------------------------------------------------------
// saber: a Wikipédia, o Stack Overflow e o CEP
// ---------------------------------------------------------------------------
test('a Wikipédia: o começo de cada artigo, na ordem da busca, com o pedaço que fala do assunto', async () => {
  const { buscar, pedidos } = rede(['pt.wikipedia.org', WIKI]);
  const itens = await S.naWikipedia(buscar, { consulta: '14-bis & voo' });
  assert.deepStrictEqual(itens.map((x) => x.titulo), ['Santos Dumont', 'Pioneiros da aviação']);
  assert.strictEqual(itens[0].uri, 'https://pt.wikipedia.org/wiki/Santos_Dumont');
  assert.strictEqual(itens[0].trecho, 'Alberto Santos Dumont foi um aeronauta brasileiro.\n(no artigo: "…com o 14-bis em Paris…")');
  const u = new URL(pedidos[0]);
  assert.strictEqual(u.origin + u.pathname, 'https://pt.wikipedia.org/w/api.php');
  assert.strictEqual(u.searchParams.get('srsearch'), '14-bis & voo');
});

test('o Stack Overflow: a melhor resposta de cada pergunta, com o código em blocos', async () => {
  const { buscar, pedidos } = rede(
    ['/search/excerpts', { items: [] }],
    ['/search/advanced', { items: [{ question_id: 11, title: 'Fetch &amp; timeout', link: 'https://mau.exemplo' }, { question_id: 12, title: 'Sem resposta boa' }, { question_id: 13, title: 'Pergunta mal avaliada', score: -3 }] }],
    ['/questions/11;12/answers', { items: [
      { question_id: 11, is_accepted: false, score: 45, body: '<p>outra</p>', creation_date: 1500000000 },
      { question_id: 11, is_accepted: true, score: 41, body: '<p>Use <code>AbortSignal.timeout</code>:</p><pre class="lang-js"><code>if (a &lt; b) fetch(url)\n</code></pre>', last_activity_date: 1700000000 },
    ] }]);
  const itens = await S.noStackOverflow(buscar, { consulta: 'fetch timeout' });
  assert.strictEqual(itens.length, 1);
  assert.deepStrictEqual([itens[0].titulo, itens[0].uri, itens[0].quando], ['Fetch & timeout', 'https://stackoverflow.com/q/11', '2023']);
  assert.strictEqual(itens[0].trecho, 'Resposta aceita (41 votos):\nUse `AbortSignal.timeout`:\n\n```\nif (a < b) fetch(url)\n\n```');
  assert.ok(pedidos.every((u) => u.startsWith('https://api.stackexchange.com/2.3/')));
});

test('o Stack Overflow: a pergunta que resolve vem antes da que só passou perto, e quem decide são os votos da resposta', async () => {
  // o que o serviço mandou de verdade: a primeira era de 2013, sobre outra biblioteca e com uma resposta sem votos
  const { buscar, pedidos } = rede(
    ['/search/excerpts', { items: [
      { item_type: 'question', question_id: 1, title: 'Mobile Client browser aborting an ajax call after certain timeout', score: 3 }, { item_type: 'answer', answer_id: 77, question_id: 5, title: 'How to abort a fetch request?', score: 640 }] }],
    ['/search/advanced', { items: [
      { question_id: 1, title: 'Mobile Client browser aborting an ajax call after certain timeout', score: 3 }, { question_id: 2, title: 'do any browsers support setting a timeout on an XmlHttpRequest that is in progress?', score: 1 },
      { question_id: 3, title: 'Outra coisa', score: 4 }, { question_id: 4, title: 'Fetch API request timeout?', score: 520 }] }],
    ['/answers', (url) => {
      assert.match(url, /\/questions\/5;4;1;2;3\/answers\?/, 'as respostas de todas as candidatas vêm num pedido só');
      return { items: [
        { question_id: 4, is_accepted: true, score: 80, body: '<p>Promise.race</p>', creation_date: 1500000000 }, { question_id: 4, is_accepted: false, score: 400, body: '<p>AbortSignal.timeout</p>', creation_date: 1700000000 },
        { question_id: 5, is_accepted: false, score: 640, body: '<p>AbortController</p>' }, { question_id: 1, is_accepted: false, score: 0, body: '<p>jQuery</p>' }, { question_id: 2, is_accepted: false, score: -2, body: '<p>ruim</p>' }] };
    }]);
  const itens = await S.noStackOverflow(buscar, { consulta: 'javascript fetch abort after timeout' });
  assert.deepStrictEqual(itens.map((x) => [x.titulo, x.trecho]), [
    ['How to abort a fetch request?', 'Resposta mais votada (640 votos):\nAbortController'], ['Fetch API request timeout?', 'Resposta mais votada (400 votos):\nAbortSignal.timeout'],
  ], 'a que tem muito mais votos passa a aceita; a que ninguém votou e a negativa não entram');
  assert.strictEqual(pedidos.length, 3);
});

test('o Stack Overflow: sem resposta boa, procura de novo com uma palavra a menos, pelas mais votadas', async () => {
  // o que aconteceu de verdade: a que exige todas as palavras só achou duas perguntas fracas, sem o AbortController
  const fraca = { items: [{ question_id: 1, title: 'Jest: abort a pending timeout', score: 1, answer_count: 1 }] };
  const respostas = (url) => ({ items: [...url.matchAll(/(\d+)(?=[;/])/g)].map(([, id]) => ({ question_id: Number(id), score: id === '4' ? 610 : 2, body: `<p>resposta da ${id}</p>` })) });
  let r = rede(['/search/excerpts', { items: [] }], ['/search/advanced?site=stackoverflow&order=desc&sort=relevance', fraca], ['title=fetch+timeout', { items: [{ question_id: 4, title: 'Fetch API request timeout?', score: 520 }, { question_id: 9, title: 'Fetch sem resposta', score: 900, answer_count: 0 }] }],
    ['title=', { items: [] }], ['/answers', respostas]);
  assert.deepStrictEqual((await S.noStackOverflow(r.buscar, { consulta: 'javascript fetch abort after timeout' })).map((x) => x.uri), ['https://stackoverflow.com/q/4', 'https://stackoverflow.com/q/1']);
  const deNovo = r.pedidos.map((u) => new URL(u).searchParams).filter((q) => q.has('title'));
  // sem exigir a etiqueta da linguagem: a "Fetch API request timeout?" de verdade não tem a "javascript"
  assert.deepStrictEqual(deNovo.map((q) => [q.get('title'), q.get('tagged'), q.get('sort')]), [['abort timeout', null, 'votes'], ['fetch timeout', null, 'votes'], ['fetch abort', null, 'votes']]);
  assert.deepStrictEqual(r.pedidos.map((u) => new URL(u).pathname).filter((x) => x.endsWith('/answers')), ['/2.3/questions/1/answers', '/2.3/questions/4/answers'], 'as respostas de cada pergunta são lidas uma vez só');
  // em português o site é pequeno: não insiste
  r = rede(['/search/excerpts', { items: [] }], ['/search/advanced', fraca], ['/answers', respostas]);
  await S.noStackOverflow(r.buscar, { consulta: 'cancelar fetch com prazo', emPortugues: true });
  assert.strictEqual(r.pedidos.length, 3);
});

test('o Stack Overflow: uma pergunta famosa que só cita a linguagem não entra; a etiqueta conta como o nome dela', async () => {
  const perguntas = [{ question_id: 1, title: 'How is Docker different from a virtual machine?', score: 4000 }, { question_id: 2, title: 'Copying files from Docker container to host', score: 3500 }, { question_id: 3, title: 'cp files out to host', tags: ['docker'], score: 40 }];
  const respostas = { items: [1, 2, 3].map((id) => ({ question_id: id, score: 100, body: `resposta ${id}` })) };
  const itens = await S.noStackOverflow(rede(['/search/', { items: perguntas }], ['/answers', respostas]).buscar, { consulta: 'docker copy files host' });
  assert.deepStrictEqual(itens.map((x) => x.uri), ['https://stackoverflow.com/q/2', 'https://stackoverflow.com/q/3']);
});

test('o Stack Overflow: uma busca que falha não derruba a outra; as duas fora do ar dão o motivo', async () => {
  const boa = { items: [{ question_id: 4, title: 'Fetch API request timeout?', score: 520 }] };
  const respostas = { items: [{ question_id: 4, score: 610, body: '<p>AbortSignal</p>' }] };
  for (const qual of ['/search/excerpts', '/search/advanced']) assert.strictEqual((await S.noStackOverflow(rede([qual, boa], ['/answers', respostas]).buscar, { consulta: 'fetch timeout' }))[0].uri, 'https://stackoverflow.com/q/4', qual);
  await assert.rejects(S.noStackOverflow(rede(['/search/excerpts', new Error('respondeu com erro (HTTP 429)')]).buscar, { consulta: 'fetch timeout' }), /HTTP 429/);
  // a segunda rodada fora do ar: vale o que já veio
  const itens = await S.noStackOverflow(rede(['sort=relevance', { items: [{ question_id: 1, title: 'fetch', score: 1 }] }], ['/questions/1/answers', { items: [{ question_id: 1, score: 2, body: 'serve' }] }]).buscar, { consulta: 'fetch timeout' });
  assert.deepStrictEqual(itens.map((x) => x.trecho), ['Resposta mais votada (2 votos):\nserve']);
});

test('uma busca de código sem o texto em inglês também pergunta ao Stack Overflow em português', async () => {
  const { buscar, pedidos } = rede(
    ['/search/advanced?site=pt.stackoverflow&', { items: [{ question_id: 7, title: 'Como cancelar um fetch?', score: 12 }] }], ['/questions/7/answers?site=pt.stackoverflow', { items: [{ question_id: 7, is_accepted: true, score: 9, body: '<p>Com o AbortController.</p>' }] }],
    ['site=pt.stackoverflow', { items: [] }], ['site=stackoverflow', { items: [] }],
    ['en.wikipedia.org', { query: { search: [], pages: [{ title: 'Constrained Application Protocol', index: 1, extract: 'An Internet application protocol for constrained devices.' }] } }]);
  const r = await P.pesquisarAberto({ consulta: 'cancelar um fetch', tipo: 'codigo' }, { buscar, agora: AGORA });
  assert.deepStrictEqual(r.itens.map((x) => [x.titulo, x.uri, x.site]), [['Como cancelar um fetch?', 'https://pt.stackoverflow.com/q/7', 'Stack Overflow em português']], 'e um artigo que só passou perto fica de fora');
  pedidos.length = 0;
  await P.pesquisarAberto({ consulta: 'cancelar um fetch', ingles: 'abort fetch', tipo: 'codigo' }, { buscar, agora: AGORA }).catch(() => {});
  assert.ok(!pedidos.some((u) => u.includes('pt.stackoverflow')), 'com o texto em inglês, basta o de sempre');
});

test('o CEP: o endereço dele, só quando a busca é mesmo de um CEP', async () => {
  const { buscar, pedidos } = rede(['viacep.com.br/ws/01001000/', { cep: '01001-000', logradouro: 'Praça da Sé', complemento: 'lado ímpar', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP', ddd: '11' }], ['viacep.com.br/ws/99999999/', { erro: 'true' }]);
  const r = await P.pesquisarAberto({ consulta: 'qual o endereço do CEP 01001-000?' }, { buscar, agora: AGORA });
  assert.deepStrictEqual([r.certa, r.itens.length, r.itens[0].trecho], [true, 1, 'Praça da Sé, lado ímpar, Sé, São Paulo (SP). DDD 11.']);
  assert.strictEqual(pedidos.length, 1);
  assert.deepStrictEqual(await S.noCep(buscar, { consulta: '99999-999' }), []);
  for (const t of ['ligue 11 98765-4321', 'pedido 1234567890', 'o número 01001000 é par?', '']) assert.strictEqual(S.cepDe(t), '', t);
});

// ---------------------------------------------------------------------------
// as notícias
// ---------------------------------------------------------------------------
const RSS = (...itens) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Agência Brasil</title>${itens.map(([titulo, link, resumo, data]) => `<item>
  <title>${titulo}</title> <link>${link}</link> <imagem-destaque>https://imagens.exemplo/x.jpg</imagem-destaque>
  <description> &lt;p&gt;&lt;a href=&quot;${link}&quot;&gt; &lt;img src=&quot;https://cdn.exemplo/logo.svg&quot; alt=&quot;Logo&quot;&gt; &lt;/a&gt;&lt;/p&gt;${resumo}&lt;img src=&quot;https://agencia.exemplo/ebc.gif?id=1&amp;amp;o=rss&quot; /&gt;</description>
  ${data ? `<pubDate>${data}</pubDate>` : ''} </item>`).join('\n')}</channel></rss>`;
const DA_AGENCIA = (caminho) => `https://agenciabrasil.ebc.com.br/${caminho}`;

test('a Agência Brasil: as notícias do assunto, a mais certa primeiro, sem o HTML nem os contadores de visita', async () => {
  const { buscar, pedidos } = rede(
    ['/rss/ultimasnoticias/', RSS(['Copacabana terá esquema especial', DA_AGENCIA('geral/1'), 'Festa de Ano Novo.', 'Tue, 29 Dec 2026 12:00:00 -0300'], ['Copom mantém taxa em 13,75%', DA_AGENCIA('economia/2'), 'O Banco Central decidiu os &lt;b&gt;juros&lt;/b&gt; do mês.', 'Mon, 28 Dec 2026 12:00:00 -0300'])],
    ['/rss/economia/', RSS(['Juro do cartão cai &amp; surpreende', DA_AGENCIA('economia/3'), 'Dados de novembro.', 'Sun, 27 Dec 2026 12:00:00 -0300'], ['Copom mantém taxa em 13,75%', DA_AGENCIA('economia/2'), 'Repetida: juros.'], ['Sem cadeado: juros', 'http://velho.exemplo/4', 'x'])]);
  const itens = await N.naAgenciaBrasil(buscar, { consulta: 'quais as últimas notícias sobre os juros?' });
  assert.deepStrictEqual(itens.map((x) => [x.titulo, x.uri, x.quando, x.trecho]), [
    ['Juro do cartão cai & surpreende', DA_AGENCIA('economia/3'), '27/12/2026', 'Dados de novembro.'],
    ['Copom mantém taxa em 13,75%', DA_AGENCIA('economia/2'), '28/12/2026', 'O Banco Central decidiu os juros do mês.'],
  ]);
  assert.deepStrictEqual(pedidos.map((u) => /rss\/([a-z-]+)\//.exec(u)[1]), ['ultimasnoticias', 'economia']);
  // pedido pelo nome, o canal é o assunto: vêm as dele, e as últimas de tudo não entram na frente
  pedidos.length = 0;
  assert.deepStrictEqual((await N.naAgenciaBrasil(buscar, { consulta: 'notícias de economia' })).map((x) => x.titulo), ['Juro do cartão cai & surpreende', 'Copom mantém taxa em 13,75%']);
  assert.deepStrictEqual((await N.naAgenciaBrasil(buscar, { consulta: 'economia e juros' })).map((x) => x.titulo), ['Juro do cartão cai & surpreende', 'Copom mantém taxa em 13,75%']);
  assert.ok(pedidos.every((u) => u.includes('/rss/economia/')));
  for (const [consulta, canais] of [['notícias do mundo', ['internacional']], ['o que está acontecendo no mundo', ['internacional']], ['esportes hoje', ['esportes']], ['política e justiça', ['politica', 'justica']], ['notícias de hoje', ['ultimasnoticias']], ['guerra na Ucrânia', ['ultimasnoticias', 'internacional']]]) {
    const r = rede(['/rss/', RSS(['X', DA_AGENCIA('x/1'), 'x'])]);
    await N.naAgenciaBrasil(r.buscar, { consulta });
    assert.deepStrictEqual(r.pedidos.map((u) => /rss\/([a-z-]+)\//.exec(u)[1]), canais, consulta);
  }
  // sem assunto, as mais novas; um canal fora do ar não derruba o outro
  assert.deepStrictEqual((await N.naAgenciaBrasil(buscar, { consulta: 'notícias de hoje no Brasil' })).map((x) => x.quando), ['29/12/2026', '28/12/2026']);
  assert.strictEqual((await N.naAgenciaBrasil(rede(['/rss/ultimasnoticias/', RSS(['Vacina nova', DA_AGENCIA('saude/1'), 'x'])]).buscar, { consulta: 'vacina' })).length, 1);
  await assert.rejects(() => N.naAgenciaBrasil(rede().buscar, { consulta: 'vacina' }), /sem conexão/);
});

test('o resumo de uma notícia vem sem a lista das relacionadas', async () => {
  const { buscar } = rede(['/rss/ultimasnoticias/', RSS(['Calor no fim do ano', DA_AGENCIA('saude/9'), '&lt;p&gt;O calor afeta os idosos.&lt;/p&gt;&lt;h3&gt;Notícias relacionadas:&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;&lt;a href=&quot;/a&quot;&gt;País terá 953 municípios em alerta&lt;/a&gt;&lt;/li&gt;&lt;li&gt;Outra&lt;/li&gt;&lt;/ul&gt;&lt;p&gt;Beber água é o primeiro cuidado.&lt;/p&gt;', 'Tue, 29 Dec 2026 12:00:00 -0300'])]);
  assert.strictEqual((await N.naAgenciaBrasil(buscar, { consulta: 'notícias' }))[0].trecho, 'O calor afeta os idosos. Beber água é o primeiro cuidado.');
});

test('as palavras do assunto: plural e singular se acham, uma sigla tem que ser ela mesma', () => {
  assert.deepStrictEqual(W.palavrasDe('Quais as últimas notícias sobre a eleição no Brasil hoje?'), ['eleicao']);
  assert.ok(W.pontos(['eleicao'], 'Eleições de outubro', '') > 0);
  assert.ok(W.pontos(['juros'], 'O juro caiu', '') > W.pontos(['juros'], 'Economia', 'o juro caiu'));
  assert.strictEqual(W.pontos(['pib'], 'Pibic abre vagas', ''), 0);
  assert.strictEqual(W.pontos(['greve', 'onibus', 'recife'], 'Greve dos professores', ''), 0, 'uma palavra de três não basta');
  assert.deepStrictEqual(N.canaisDe('jogo do Flamengo'), ['esportes']);
  assert.deepStrictEqual(N.canaisDe('receita de bolo'), []);
  assert.strictEqual(N.assuntoDoIbge('qual a população de Recife?'), 'população');
  assert.strictEqual(N.assuntoDoIbge('filme novo'), '');
});

test('o IBGE: a notícia do número do país, com o link seguro', async () => {
  const { buscar, pedidos } = rede(['servicodados.ibge.gov.br', { items: [
    { titulo: 'Desocupação cai para 5,0% &amp; é a menor', introducao: '<p>População ocupada chegou a 103,8 milhões</p>', data_publicacao: '29/12/2026 09:00:00', link: 'http://agenciadenoticias.ibge.gov.br/x/49192-a.html' },
    { titulo: 'De outro lugar', introducao: 'x', data_publicacao: '28/12/2026', link: 'http://ibge.gov.br.exemplo.invalid/x' },
  ] }]);
  const itens = await N.noIbge(buscar, { consulta: 'notícias do desemprego' });
  assert.deepStrictEqual(itens, [{ titulo: 'Desocupação cai para 5,0% & é a menor', uri: 'https://agenciadenoticias.ibge.gov.br/x/49192-a.html', site: 'IBGE', quando: '29/12/2026', trecho: 'População ocupada chegou a 103,8 milhões' }]);
  assert.strictEqual(new URL(pedidos[0]).searchParams.get('busca'), 'desocupação');
  assert.deepStrictEqual(await N.noIbge(buscar, { consulta: 'receita de bolo' }), []);
  assert.strictEqual(pedidos.length, 1, 'fora do assunto dele, nem pergunta');
});

test('o mundo: cada acontecimento com o jornal que o contou, sem vir só de uma parte', async () => {
  const texto = (n) => ['{{Current events|year=2026|month=12|day=29}}', `'''Armed conflicts and attacks'''`, '*[[War in X|X war]]',
    ...Array.from({ length: 4 }, (_, i) => `**[[Country A|A]]n forces ''advance'' in [[Town ${i}]] and the fighting goes on for the day ${n}. [https://www.reuters.com/world/${n}-${i} (Reuters)]`),
    `'''Sports'''`, `*[[Team B]] wins the '''cup''' number ${n} after a long final match{{flag|B}} in front of a full stadium. [https://www.bbc.co.uk/sport/${n} (BBC Sport)]`,
    '*Sem link nenhum nesta linha comprida o bastante para passar.', '*Curta. [https://a.exemplo/x (X)]', '*Endereço que não serve nesta linha comprida o bastante. [http://velho.exemplo/x (Y)]'].join('\n');
  const { buscar, pedidos } = rede(['December_29', { parse: { wikitext: texto(29) } }], ['December_28', { parse: { wikitext: texto(28) } }]);
  const itens = await N.noMundo(buscar, { consulta: 'notícias do mundo', ingles: 'world news', quantos: 5 }, AGORA);
  assert.deepStrictEqual(itens.map((x) => [x.site, x.quando]), [['Reuters, pela Wikipédia em inglês', '29/12/2026'], ['Reuters, pela Wikipédia em inglês', '29/12/2026'], ['BBC Sport, pela Wikipédia em inglês', '29/12/2026'],
    ['Reuters, pela Wikipédia em inglês', '28/12/2026'], ['Reuters, pela Wikipédia em inglês', '28/12/2026']]);
  assert.strictEqual(itens[0].titulo, 'An forces advance in Town 0 and the fighting goes on for the day 29.');
  assert.strictEqual(itens[0].uri, 'https://www.reuters.com/world/29-0');
  assert.strictEqual(pedidos.length, 2);
  // com assunto, só o que fala dele
  assert.deepStrictEqual((await N.noMundo(buscar, { consulta: 'quem ganhou a taça', ingles: 'cup final winner' }, AGORA)).map((x) => x.uri), ['https://www.bbc.co.uk/sport/29', 'https://www.bbc.co.uk/sport/28']);
});

test('a tecnologia: o Hacker News só quando o assunto é dele, e só com link seguro', async () => {
  const { buscar, pedidos } = rede(['hn.algolia.com', { hits: [
    { title: 'New model released', url: 'https://www.exemplo.com/a', points: 321, created_at_i: AGORA / 1000 - 3600, objectID: '1' },
    { title: 'Ask HN: something', url: null, points: 50, created_at_i: AGORA / 1000, objectID: '42' }, { title: 'Ruim', url: 'javascript:alert(1)', objectID: '1/../x' },
  ] }]);
  const itens = await N.noHackerNews(buscar, { consulta: 'novidades de IA', ingles: 'AI model release' }, AGORA);
  assert.deepStrictEqual(itens.map((x) => [x.titulo, x.uri, x.site, x.trecho]), [['New model released', 'https://www.exemplo.com/a', 'exemplo.com, pelo Hacker News', '(em inglês; 321 pontos)'],
    ['Ask HN: something', 'https://news.ycombinator.com/item?id=42', 'news.ycombinator.com, pelo Hacker News', '(em inglês; 50 pontos)']]);
  assert.match(new URL(pedidos[0]).searchParams.get('numericFilters'), /^points>10,created_at_i>\d+$/);
  assert.deepStrictEqual(await N.noHackerNews(buscar, { consulta: 'receita de bolo', ingles: 'cake recipe' }, AGORA), []);
  assert.strictEqual(pedidos.length, 1);
});

test('numa busca geral a notícia é um extra: ela tem um prazo curto e não segura a resposta', async () => {
  const prazos = [];
  const buscar = async (url, o = {}) => { if (/agenciabrasil/.test(url)) { prazos.push(o.prazoMs); throw new Error('demorou demais'); } return JSON.stringify(WIKI); };
  const r = await P.pesquisarAberto({ consulta: 'Santos Dumont' }, { buscar, agora: AGORA });
  assert.deepStrictEqual(prazos, [2500]);
  assert.ok(r.itens.length >= 2);
  assert.match(r.falhas.join(), /Agência Brasil: demorou demais/);
});

// ---------------------------------------------------------------------------
// os números
// ---------------------------------------------------------------------------
test('a cotação: a mais nova do Banco Central, com o dia útil anterior', async () => {
  const { buscar, pedidos } = rede(['olinda.bcb.gov.br', { value: [
    { cotacaoCompra: 5.1, cotacaoVenda: 5.2, dataHoraCotacao: '2026-12-28 13:05:00.123', tipoBoletim: 'Fechamento PTAX' },
    { cotacaoCompra: 5.4, cotacaoVenda: 5.46, dataHoraCotacao: '2026-12-29 11:04:30.5', tipoBoletim: 'Intermediário' },
    { cotacaoCompra: 5.3, cotacaoVenda: 5.36, dataHoraCotacao: '2026-12-29 10:04:30.5', tipoBoletim: 'Abertura' },
    { cotacaoCompra: 0, cotacaoVenda: 9999, dataHoraCotacao: '2026-12-29 12:00:00', tipoBoletim: 'estragada' },
  ] }]);
  const { itens: [x] } = await M.nosNumeros(buscar, { consulta: 'cotação do dólar hoje' }, AGORA);
  assert.strictEqual(x.titulo, 'Cotação oficial (PTAX): dólar');
  assert.strictEqual(x.quando, '29/12/2026 às 11:04');
  assert.match(x.trecho, /^1 USD = R\$ 5,4000 \(compra\) e R\$ 5,4600 \(venda\), boletim "Intermediário"\. No dia útil anterior \(28\/12\/2026\), a venda era R\$ 5,2000: alta de 5,00%\./);
  assert.match(pedidos[0], /^https:\/\/olinda\.bcb\.gov\.br\/olinda\/servico\/PTAX\/versao\/v1\/odata\/CotacaoMoedaPeriodo\(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao\)\?%40moeda='USD'&%40dataInicial='12-17-2026'&%40dataFinalCotacao='12-29-2026'&%24top=100&%24format=json$/);
  const siglas = (t) => M.moedasDe(t).map((m) => m[0]);
  assert.deepStrictEqual([siglas('dólar canadense'), siglas('dólar e euro'), siglas('peixe')], [['CAD'], ['USD', 'EUR'], []]);
  assert.strictEqual((await M.nosNumeros(buscar, { consulta: 'dólar, euro e libra' }, AGORA)).itens.length, 3);
  assert.deepStrictEqual(await M.nosNumeros(buscar, { consulta: 'peixe' }, AGORA), { itens: [], falhas: [] });
  // uma que falha não leva a outra: o dólar chega, e a resposta diz quem não respondeu
  const semEuro = rede(["moeda='EUR'", new Error('respondeu com erro (HTTP 503)')], ['olinda.bcb.gov.br', await buscar('https://olinda.bcb.gov.br/x')]);
  const r = await P.pesquisarAberto({ consulta: 'dólar e euro', tipo: 'cotacao' }, { buscar: semEuro.buscar, agora: AGORA });
  assert.deepStrictEqual([r.itens.length, r.certa, r.falhas], [1, true, ['Banco Central: respondeu com erro (HTTP 503)']]);
});

test('os juros, a inflação e os outros índices: o valor mais novo de cada série, em qualquer ordem que ela venha', async () => {
  const SERIES = {
    432: [['25/01/2027', '13.75'], ['27/01/2027', '13.75']], 4389: [['24/12/2026', '13.65'], ['22/12/2026', '1.00']], 433: [['01/10/2026', '0.14'], ['01/11/2026', '0.36']], 13522: [['01/11/2026', '4.82']],
    1619: [['01/12/2026', '1621.00']], 195: [['28/12/2026', '0.6714']], 24369: [['01/11/2026', '5.0']], 188: [['01/11/2026', '-0.41']],
  };
  const { buscar } = rede(['api.bcb.gov.br', (u) => SERIES[/sgs\.(\d+)\//.exec(u)[1]].map(([data, valor]) => ({ data, valor }))]);
  const de = async (consulta) => (await M.nosNumeros(buscar, { consulta }, AGORA)).itens.map((x) => x.trecho);
  assert.deepStrictEqual(await de('quanto está a selic e o cdi?'), ['Meta da taxa Selic (os juros básicos), definida pelo Copom: 13,75% ao ano.', 'CDI: 13,65% ao ano (taxa do dia 24/12/2026).']);
  assert.deepStrictEqual(await de('inflação'), ['IPCA de novembro de 2026: 0,36%. Acumulado em 12 meses até novembro de 2026: 4,82%.']);
  assert.deepStrictEqual(await de('salário mínimo'), ['Salário mínimo nacional em dezembro de 2026: R$ 1.621,00.']);
  assert.deepStrictEqual(await de('INPC e desemprego'), ['INPC de novembro de 2026: -0,41%.', 'Taxa de desocupação (PNAD Contínua, do IBGE), trimestre encerrado em novembro de 2026: 5,0%.']);
  assert.match((await de('poupança'))[0], /feito em 28\/12\/2026 rende 0,6714% em um mês/);
  // só uma das duas séries da inflação respondeu: vale a que veio
  const meia = rede(['api.bcb.gov.br', (u) => (/sgs\.433\//.test(u) ? [{ data: '01/11/2026', valor: '0.36' }] : [])]);
  assert.strictEqual((await M.nosNumeros(meia.buscar, { consulta: 'ipca' }, AGORA)).itens[0].trecho, 'IPCA de novembro de 2026: 0,36%.');
});

test('as criptomoedas: o preço em reais, com a variação do dia', async () => {
  const { buscar, pedidos } = rede(['api.mercadobitcoin.net', [{ pair: 'BTC-BRL', high: '279999.00000000', low: '270500.00000000', last: '272352.00000000', open: '276687.00000000', date: AGORA / 1000 }, { pair: 'DOGE-BRL', last: '0.81230000' }]]);
  const { itens } = await M.nosNumeros(buscar, { consulta: 'bitcoin e dogecoin' }, AGORA);
  assert.match(itens[0].trecho, /^1 BTC = R\$ 272\.352,00 \(última negociação nesta corretora\)\. Nas últimas 24 horas: queda de 1,57%, entre R\$ 270\.500,00 e R\$ 279\.999,00\./);
  assert.match(itens[1].trecho, /^1 DOGE = R\$ 0,8123 \(/);
  assert.strictEqual(pedidos.length, 1);
  assert.match(pedidos[0], /symbols=BTC-BRL,DOGE-BRL$/);
});

// ---------------------------------------------------------------------------
// o tempo
// ---------------------------------------------------------------------------
test('a cidade: sai de uma frase inteira, com o estado quando ele vem', () => {
  const casos = {
    'previsão do tempo em Campinas SP amanhã': ['Campinas', 'sao paulo'], 'Campinas, SP': ['Campinas', 'sao paulo'], 'Recife': ['Recife', ''],
    'como está o tempo no Rio de Janeiro hoje?': ['Rio de Janeiro', ''], 'vai chover em Santos nos próximos dias': ['Santos', ''],
    'temperatura em São José dos Campos - SP': ['São José dos Campos', 'sao paulo'], 'clima de Lisboa, Portugal': ['Lisboa', 'portugal'],
  };
  for (const [texto, [nome, regiao]] of Object.entries(casos)) assert.deepStrictEqual(C.lerLugar(texto), { nome, regiao }, texto);
});

test('o tempo: a cidade certa entre as de mesmo nome, agora e nos próximos dias, sem número impossível', async () => {
  const lugares = [
    { name: 'Campinas', admin1: 'Santa Catarina', country: 'Brasil', country_code: 'BR', latitude: -27.6, longitude: -48.6, population: 900 },
    { name: 'Campinas', admin1: 'São Paulo', country: 'Brasil', country_code: 'BR', latitude: -22.90556, longitude: -47.06083, population: 1080113 },
    { name: 'Campinas', admin1: 'X', country: 'Y', country_code: 'YY', latitude: 900, longitude: 0 },
  ];
  const previsao = {
    current: { temperature_2m: 24.6, apparent_temperature: 999, relative_humidity_2m: 61, weather_code: 3, wind_speed_10m: 12.2 },
    daily: { time: ['2026-12-29', '2026-12-30', 'ontem'], weather_code: [61, 0, 0], temperature_2m_max: [28.4, 30.1, 1], temperature_2m_min: [19.5, 20, 1], precipitation_sum: [4.25, 0, 0], precipitation_probability_max: [80, 5, 0] },
  };
  const { buscar, pedidos } = rede(['geocoding-api.open-meteo.com', { results: lugares }], ['api.open-meteo.com/v1/forecast', previsao]);
  const [x] = await C.noTempo(buscar, { consulta: 'Campinas, SP' });
  assert.strictEqual(x.titulo, 'O tempo em Campinas, São Paulo, Brasil');
  const [agora, hoje, amanha, mais] = x.trecho.split('\n');
  assert.match(agora, /^Agora: 25°, .+umidade 61%, vento 12 km\/h\.$/);
  assert.doesNotMatch(agora, /999|sensação/);
  assert.match(hoje, /^Hoje, terça 29\/12: 20° a 28°, .+chance de chuva 80% \(4,3 mm\)\.$/);
  assert.match(amanha, /^Amanhã, quarta 30\/12: 20° a 30°/);
  assert.strictEqual(mais, undefined);
  const u = new URL(pedidos[1]);
  assert.deepStrictEqual([u.searchParams.get('latitude'), u.searchParams.get('longitude')], ['-22.91', '-47.06']);
  assert.match((await C.noTempo(buscar, { consulta: 'Campinas' }))[0].titulo, /São Paulo/, 'sem o estado, a maior delas');
  // um lugar da nossa lista é um pedido só: a previsão
  const so = rede(['/v1/forecast', previsao]);
  for (const [t, titulo] of [['Santiago', 'O tempo em Santiago, Chile'], ['previsão do tempo no Japão', 'O tempo em Tóquio, Japão'], ['floripa', 'O tempo em Florianópolis, Santa Catarina, Brasil'], ['vai chover em MG amanhã?', 'O tempo em Belo Horizonte, Minas Gerais, Brasil']]) assert.strictEqual((await C.noTempo(so.buscar, { consulta: t }))[0].titulo, titulo, t);
  assert.strictEqual(so.pedidos.length, 4);
});

test('os lugares da lista: os nomes que se usam no Brasil, e cada um no seu país', () => {
  const de = (nome, regiao) => { const r = L.conhecidos({ nome, regiao }); return r ? r.lugares.map((x) => `${x.nome}, ${x.sigla}`).join('; ') : null; };
  for (const [nome, certo] of [['Nova York', 'Nova York, US'], ['nova iorque', 'Nova York, US'], ['NY', 'Nova York, US'], ['Moscou', 'Moscou, RU'], ['Madri', 'Madri, ES'], ['Cingapura', 'Singapura, SG'], ['COPENHAGUE', 'Copenhague, DK'], ['Nova Délhi', 'Nova Délhi, IN'],
    ['Amsterdã', 'Amsterdã, NL'], ['Havaí', 'Honolulu, US'], ['Dubai', 'Dubai, AE'], ['Rio', 'Rio de Janeiro, BR'], ['BH', 'Belo Horizonte, BR'], ['SP', 'São Paulo, BR'], ['Acre', 'Rio Branco, BR'], ['Pará', 'Belém, BR'], ['Holanda', 'Amsterdã, NL'], ['Inglaterra', 'Londres, GB'],
    ['China', 'Pequim, CN'], ['Itália', 'Roma, IT'], ['EUA', 'Nova York, US; Chicago, US; Denver, US; Los Angeles, US'], ['Canadá', 'Toronto, CA; Winnipeg, CA; Calgary, CA; Vancouver, CA']]) assert.strictEqual(de(nome), certo, nome);
  for (const [nome, regiao, certo] of [['Santiago', 'chile', 'Santiago, CL'], ['Paris', 'franca', 'Paris, FR'], ['Miami', 'estados unidos', 'Miami, US'], ['Salvador', 'bahia', 'Salvador, BR'], ['Paris', 'texas', null], ['Nova Iorque', 'maranhao', null], ['Santiago', 'rio grande do sul', null]]) assert.strictEqual(de(nome, regiao), certo, `${nome}, ${regiao}`);
  for (const nome of ['', 'Xique-Xique', '__proto__', 'constructor', 'toString', null, undefined, {}]) assert.strictEqual(de(nome), null, String(typeof nome));
  const { lista, porSigla, cidades, capitais } = L._todos();
  assert.deepStrictEqual(capitais.map(({ nome, lat, lon }) => ({ nome, lat, lon })), require('../src/automacoes/fluxos').CIDADES, 'as capitais são as mesmas do Meu dia e das automações');
  for (const c of lista) {
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180 && c.nome && c.pais, c.nome);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone: c.fuso }), c.nome);
  }
  for (const p of porSigla.values()) for (const r of p.representantes) assert.strictEqual((cidades.get(r.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase()) || {}).sigla, p.sigla, `${p.nome}: ${r}`);
});

test('um lugar fora da lista: o que o serviço de cidades traz, sem aeroporto nem lugarejo na frente da cidade', async () => {
  const x = (name, admin1, country_code, population, resto = {}) => ({ name, admin1, country: { BR: 'Brasil', US: 'EUA', PH: 'Filipinas', ES: 'Espanha', LK: 'Sri Lanka' }[country_code], country_code, latitude: 1, longitude: 1, feature_code: 'PPL', population, timezone: 'America/Sao_Paulo', ...resto });
  const de = async (consulta, ...results) => { const r = rede(['geocoding', { results }]); const [h] = await C.noRelogio(r.buscar, { consulta: `que horas são em ${consulta}` }, AGORA); return [h ? h.titulo : null, r.pedidos]; };
  const santas = [x('Santa Cruz de Tenerife', 'Canárias', 'ES', 211359), x('Santa Cruz', 'Metro Manila', 'PH', 126735), x('Santa Cruz do Sul', 'Rio Grande do Sul', 'BR', 138270), x('Santa Cruz', 'Rio Grande do Norte', 'BR', 35797)];
  let [titulo, pedidos] = await de('Santa Cruz, RN', ...santas);
  assert.strictEqual(titulo, 'A hora em Santa Cruz, Rio Grande do Norte, Brasil');
  assert.strictEqual(new URL(pedidos[0]).searchParams.get('count'), '100', 'com o estado dito, a lista inteira');
  assert.strictEqual((await de('Santa Cruz', ...santas))[0], 'A hora em Santa Cruz, Rio Grande do Norte, Brasil', 'a do Brasil, entre as de tamanho parecido');
  assert.strictEqual((await de('Santa Cruz, RN', ...santas.slice(0, 2)))[0], null, 'não está no estado que a pessoa disse: nada, em vez da das Filipinas');
  assert.strictEqual((await de('Campinas, RJ', x('Campinas', 'São Paulo', 'BR', 1080113)))[0], 'A hora em Campinas, São Paulo, Brasil', 'o estado errado: o título diz onde é');
  assert.strictEqual((await de('Paris, Texas', x('Paris', 'Texas', 'US', 24782)))[0], 'A hora em Paris, Texas, EUA');
  assert.strictEqual((await de('Colombo', x('Colombo', 'Western', 'LK', 648034), x('Colombo', 'Paraná', 'BR', 232432)))[0], 'A hora em Colombo, Paraná, Brasil');
  assert.strictEqual((await de('Cidadezinha', x('Cidadezinha do Norte', '', 'PH', 90000), x('Aeroporto de Cidadezinha', 'Bahia', 'BR', 9e6, { feature_code: 'AIRP' }), x('Cidadezinha', 'Bahia', 'BR', undefined)))[0], 'A hora em Cidadezinha, Bahia, Brasil');
  // um país inteiro vem sem o fuso: quem diz é a previsão
  const pais = rede(['geocoding', { results: [x('Sri Lanka', '', 'LK', 21e6, { feature_code: 'PCLI', timezone: undefined })] }], ['/v1/forecast', { timezone: 'Asia/Colombo' }]);
  assert.match((await C.noRelogio(pais.buscar, { consulta: 'que horas são no Sri Lanka' }, AGORA))[0].trecho, /20:30 de terça, 29\/12\/2026 em Sri Lanka \(Asia\/Colombo, UTC\+5:30\)/);
});

// ---------------------------------------------------------------------------
// as versões
// ---------------------------------------------------------------------------
test('a hora: a de um lugar da lista e a do aparelho, sem internet; a de outro lugar, com o fuso que o Open-Meteo diz', async () => {
  const lugar = (nome, pais, fuso) => ({ results: [{ name: nome, country: pais, latitude: 1, longitude: 1, population: 9e6, timezone: fuso }] });
  const { buscar, pedidos } = rede(['name=Vladimir', lugar('Vladimir', 'Rússia', 'Europe/Moscow')], ['name=Marte', lugar('Marte', 'Longe', 'Lua/Base')], ['name=Nada', {}]);
  const em = async (consulta) => (await C.noRelogio(buscar, { consulta }, AGORA))[0];
  const toquio = await em('que horas são em Tóquio?');
  assert.strictEqual(toquio.titulo, 'A hora em Tóquio, Japão');
  assert.match(toquio.trecho, /^Agora são 00:00 de quarta, 30\/12\/2026 em Tóquio, Japão \(Asia\/Tokyo, UTC\+9\)\./);
  assert.match((await em('hora em Katmandu')).trecho, /20:45 de terça, 29\/12\/2026.*UTC\+5:45/);
  assert.match((await em('que horas são agora em Nova York')).trecho, /10:00 de terça, 29\/12\/2026.*UTC-5/);
  const eua = await em('que horas são nos Estados Unidos?');
  assert.strictEqual(eua.titulo, 'A hora: Estados Unidos');
  assert.match(eua.trecho, /^Estados Unidos, com mais de um fuso horário\. Agora são:\n- 10:00 de terça, 29\/12\/2026 em Nova York \(UTC-5\)\n- 09:00 .+ em Chicago, Illinois \(UTC-6\)\n- 08:00 .+ em Denver, Colorado \(UTC-7\)\n- 07:00 .+ em Los Angeles, Califórnia \(UTC-8\)\nNo aparelho/);
  assert.deepStrictEqual([toquio.uri, toquio.site, pedidos], ['', 'o relógio do aparelho', []], 'nada disso precisou de internet');
  assert.match((await em('que horas são em Vladimir')).trecho, /18:00 de terça, 29\/12\/2026 em Vladimir, Rússia \(Europe\/Moscow, UTC\+3\)/);
  assert.strictEqual(await em('que horas são em Marte'), undefined, 'um fuso que não existe não vira hora nenhuma');
  assert.strictEqual(await em('que horas são em Nada'), undefined);
  pedidos.length = 0;
  for (const t of ['que horas são?', 'hora certa', 'que horas são agora', 'que horas são aqui?']) { const r = await em(t); assert.match(r.trecho, /^Agora são \d\d:\d\d de /, t); assert.strictEqual(r.uri, '', t); }
  assert.deepStrictEqual(pedidos, []);
});

test('a conta da conversão vem pronta, na cotação do dia, e só quando a pessoa disse quanto', async () => {
  const { buscar } = rede(['CotacaoMoedaPeriodo', { value: [{ cotacaoCompra: 5.6791, cotacaoVenda: 5.68, dataHoraCotacao: '2026-12-29 13:07:26.5', tipoBoletim: 'Fechamento' }] }], ['tickers?symbols=BTC-BRL', [{ pair: 'BTC-BRL', last: '270000', open: '270000', high: '271000', low: '269000', date: 1798545600 }]]);
  const de = async (consulta) => (await M.nosNumeros(buscar, { consulta }, AGORA)).itens[0].trecho;
  assert.match(await de('quanto é 100 dólares em reais?'), / 100 USD = R\$ 568,00\./);
  assert.match(await de('500 reais em dólar'), / R\$ 500,00 = 88,03 USD\./);
  assert.match(await de('quanto dá R$ 1.500,50 em dólares'), / R\$ 1\.500,50 = 264,17 USD\./);
  assert.match(await de('2 mil dólares'), / 2\.000 USD = R\$ 11\.360,00\./);
  assert.match(await de('0,005 bitcoin em reais'), / 0,005 BTC = R\$ 1\.350,00\./);
  for (const t of ['quanto está o dólar?', '1 dólar', 'dólar hoje', 'dólar em 29/12']) assert.doesNotMatch(await de(t), /\d USD = R\$ [\d.]+,\d\d\.|= [\d.,]+ USD\./, t);
  for (const [t, n] of [['1.500,50', 1500.5], ['10.000', 10000], ['1,5', 1.5], ['0,005', 0.005], ['1.000.000', 1e6], ['2,50', 2.5], ['0', null], ['', null], ['1a', null], ['9'.repeat(30), null]]) assert.strictEqual(M.lerNumero(t), n, t);
  assert.strictEqual(M.lerNumero('1,5', 'mil'), 1500);
});

test('o que a busca de versão pergunta: o programa, o pacote com a linguagem dele, a linha', () => {
  const casos = {
    'qual a última versão do Node.js?': ['', 'node.js', ''], 'npm react': ['npm', 'react', ''], 'npm @angular/core': ['npm', '@angular/core', ''], '@angular/core': ['npm', '@angular/core', ''],
    'versão mais nova do pacote python requests': ['pypi', 'requests', ''], 'pip django': ['pypi', 'django', ''], 'laravel/framework': ['packagist', 'laravel/framework', ''], 'crate serde': ['crates', 'serde', ''],
    'github.com/gin-gonic/gin': ['go', 'github.com/gin-gonic/gin', ''], 'com.google.guava:guava': ['maven', 'com.google.guava:guava', ''], 'até quando o python 3.10 tem suporte?': ['', 'python', '3.10'],
    'suporte do ubuntu 22.04': ['', 'ubuntu', '22.04'], 'versão atual do npm': ['npm', 'npm', ''], 'latest version of golang': ['go', 'golang', ''], 'react native': ['', 'react native', ''],
  };
  for (const [texto, [registro, alvo, linhaDela]] of Object.entries(casos)) assert.deepStrictEqual(V.lerAlvo(texto), { registro, alvo, linhaDela }, texto);
});

test('comparar versões: números, e não letras; um teste (beta, rc) não é a mais nova', () => {
  assert.strictEqual(V.maisNova(['9.9.0', '10.0.0', '10.0.0-rc.1', '2.10', 'v3.0']), '10.0.0');
  assert.strictEqual(V.maisNova(['5.2.20', '6.0.11', '6.1b1', '6.1.4', '6.2a1', '6.2.dev3']), '6.1.4');
  assert.strictEqual(V.maisNova(['33.7.0-jre', '33.8.0-jre', '34.0-SNAPSHOT', 'r09']), '33.8.0-jre');
  assert.strictEqual(V.maisNova(['4.0.0-M1', '1.0.0.post2', '1.0.0']), '1.0.0.post2');
  assert.strictEqual(V.maisNova(['nenhuma', '']), '');
});

const PRODUTOS = { result: [{ name: 'nodejs', aliases: ['node'], label: 'Node.js' }, { name: 'ubuntu', aliases: ['ubuntu-linux'], label: 'Ubuntu' }, { name: 'linux', aliases: [], label: 'Linux Kernel' }] };
const NODE = { result: { name: 'nodejs', label: 'Node.js', releases: [
  { name: '26', label: '26 (LTS)', releaseDate: '2026-05-05', isLts: true, isEol: false, eolFrom: '2029-04-30', isMaintained: true, latest: { name: '26.15.1', date: '2026-12-17' } },
  { name: '24', label: '24 (LTS)', releaseDate: '2025-05-06', isLts: true, isEol: false, eolFrom: '2028-04-30', isMaintained: true, latest: { name: '24.20.0', date: '2026-12-10' } },
  { name: '18', label: '18', releaseDate: '2022-04-19', isLts: true, isEol: true, eolFrom: '2025-04-30', isMaintained: false, latest: { name: '18.20.8', date: '2025-03-27' } },
] } };

test('a versão de um programa: a mais nova, as que têm suporte e até quando', async () => {
  const { buscar, pedidos } = rede(['/api/v1/products/nodejs/', NODE], ['/api/v1/products/linux/', { result: { label: 'Linux Kernel', releases: [{ name: '6.18', label: '6.18 (LTS)', isLts: true, isMaintained: true, latest: { name: '6.18.44', date: '2026-12-20' } }] } }], ['/api/v1/products/ubuntu/', { result: { label: 'Ubuntu', releases: [{ name: '24.04', label: '24.04 LTS', isMaintained: true, eolFrom: '2029-05-31', latest: { name: '24.04.4', date: '2026-02-12' } }] } }], ['/api/v1/products/', PRODUTOS]);
  const r = await P.pesquisarAberto({ consulta: 'qual a última versão do node?', tipo: 'versao' }, { buscar, agora: AGORA });
  assert.strictEqual(r.certa, true);
  assert.deepStrictEqual([r.itens[0].titulo, r.itens[0].uri, r.itens[0].quando], ['Versões: Node.js', 'https://endoflife.date/nodejs', '17/12/2026']);
  assert.strictEqual(r.itens[0].trecho, 'A mais nova: 26.15.1 (17/12/2026).\nCom suporte hoje:\n- 26 (LTS): 26.15.1, de 17/12/2026; suporte até 30/04/2029\n- 24 (LTS): 24.20.0, de 10/12/2026; suporte até 30/04/2028');
  const velha = await V.nasVersoes(buscar, { consulta: 'node 18.3 ainda tem suporte?' }, AGORA);
  assert.match(velha.itens[0].trecho, /\nA que você perguntou: 18 \(LTS\): 18\.20\.8, de 27\/03\/2025; sem suporte desde 30\/04\/2025\.\n/);
  assert.match((await V.nasVersoes(buscar, { consulta: 'ubuntu 24' }, AGORA)).itens[0].trecho, /A que você perguntou: 24\.04 LTS/);
  assert.match((await V.nasVersoes(buscar, { consulta: 'versão atual do kernel linux' }, AGORA)).itens[0].trecho, /^A mais nova: 6\.18\.44 \(20\/12\/2026\)\./);
  assert.match((await V.nasVersoes(buscar, { consulta: 'node 99' }, AGORA)).itens[0].trecho, /A linha 99 não está na lista deles\./);
  assert.strictEqual(pedidos.filter((u) => u.endsWith('/products/')).length, 1, 'a lista dos produtos é lida uma vez só');
});

test('o suporte pago ou estendido não passa pelo suporte de todos', async () => {
  // o formato de verdade (29/12/2026): o Node 20 perdeu o suporte em abril, e o serviço ainda o dá como mantido (o pago continua)
  const linhas = [
    { name: '27', label: '27', releaseDate: '2026-11-04', isLts: false, isEol: false, eolFrom: '2027-06-01', isEoes: null, eoesFrom: null, isMaintained: true, latest: { name: '27.1.0', date: '2026-12-20' } },
    { name: '26', label: '26 (LTS)', releaseDate: '2026-05-05', isLts: true, isEol: false, eolFrom: '2029-04-30', isEoes: null, eoesFrom: null, isMaintained: true, latest: { name: '26.15.1', date: '2026-12-17' } },
    { name: '20', label: '20 (LTS)', releaseDate: '2023-04-18', isLts: true, isEol: true, eolFrom: '2026-04-30', isEoes: false, eoesFrom: null, isMaintained: true, latest: { name: '20.20.2', date: '2026-03-24' } },
    { name: '18', label: '18 (LTS)', releaseDate: '2022-04-19', isLts: true, isEol: true, eolFrom: '2025-04-30', isEoes: false, eoesFrom: '2030-04-02', isMaintained: true, latest: { name: '18.20.8', date: '2025-03-27' } }];
  const { buscar } = rede(['/api/v1/products/nodejs/', { result: { label: 'Node.js', releases: linhas } }], ['/api/v1/products/', PRODUTOS]);
  assert.strictEqual((await V.nasVersoes(buscar, { consulta: 'versão do node' }, AGORA)).itens[0].trecho, 'A mais nova: 27.1.0 (20/12/2026).\nA de suporte longo (LTS) mais nova: 26.15.1 (17/12/2026).\n'
    + 'Com suporte hoje:\n- 27: 27.1.0, de 20/12/2026; suporte até 01/06/2027\n- 26 (LTS): 26.15.1, de 17/12/2026; suporte até 30/04/2029\nSem o suporte normal, só com o pago ou estendido: 20 (LTS), 18 (LTS).');
  const de = async (n) => /A que você perguntou: (.+)\n/.exec((await V.nasVersoes(buscar, { consulta: `suporte do node ${n}` }, AGORA)).itens[0].trecho)[1];
  assert.strictEqual(await de(20), '20 (LTS): 20.20.2, de 24/03/2026; sem suporte desde 30/04/2026 (daí em diante, só o suporte pago ou estendido).');
  assert.strictEqual(await de(18), '18 (LTS): 18.20.8, de 27/03/2025; sem suporte desde 30/04/2025 (daí em diante, só o suporte pago ou estendido, até 02/04/2030).');
});

test('a versão de um pacote: a de hoje, como instalar e o aviso de um pacote abandonado', async () => {
  const { buscar, pedidos } = rede(
    ['registry.npmjs.org/@angular%2Fcore/latest', { version: '22.3.4', license: 'MIT', engines: { node: '>=24' } }], ['registry.npmjs.org/request/latest', { version: '2.88.2', deprecated: 'request has been deprecated' }],
    ['pypi.org/rss/project/django/', '<rss><channel><title>x</title><item>\n<title>5.2.20</title></item><item><title>6.1.4</title></item><item><title>6.2b1</title></item></channel></rss>'],
    ['pypi.org/pypi/django/6.1.4/json', { info: { requires_python: '>=3.12', license_expression: 'BSD-3-Clause' }, urls: [{ upload_time: '2026-12-02T12:00:00' }] }],
    ['repo1.maven.org/maven2/com/google/guava/guava/maven-metadata.xml', '<metadata><versioning><release>33.8.0-jre</release><versions><version>9.0</version><version>33.8.0-jre</version></versions></versioning></metadata>'],
    ['', new Error('respondeu com erro (HTTP 404)')]);
  const de = async (consulta) => (await V.nasVersoes(buscar, { consulta }, AGORA)).itens;
  assert.deepStrictEqual((await de('npm @angular/core'))[0], { titulo: '@angular/core no npm', uri: 'https://www.npmjs.com/package/@angular/core', site: 'npm', trecho: 'Versão mais nova: 22.3.4.\nPara usar: npm install @angular/core@22.3.4\nPrecisa de Node >=24.\nLicença: MIT.' });
  assert.match((await de('npm request'))[0].trecho, /AVISO do autor: request has been deprecated$/);
  const [django] = await de('pip django');
  assert.deepStrictEqual([django.quando, django.trecho], ['02/12/2026', 'Versão mais nova: 6.1.4 (02/12/2026).\nPara usar: pip install django==6.1.4\nPrecisa de Python >=3.12.\nLicença: BSD-3-Clause.']);
  assert.match((await de('com.google.guava:guava'))[0].trecho, /^Versão mais nova: 33\.8\.0-jre\.\nPara usar: com\.google\.guava:guava:33\.8\.0-jre$/);
  assert.deepStrictEqual(await de('npm nao-existe'), [], 'um pacote que não existe não é uma falha do serviço');
  const antes = pedidos.length;
  for (const mau of ['npm ../../x', 'pip a/b', 'npm a b/../c']) await de(mau);
  assert.ok(pedidos.slice(antes).every((u) => !u.includes('..')), 'nenhum nome sai do caminho dele');
});

test('com o endoflife.date fora do ar, um pacote de mesmo nome não passa pelo programa', async () => {
  const { buscar } = rede(['registry.npmjs.org/ubuntu/latest', { version: '2.0.0' }]);
  const r = await V.nasVersoes(buscar, { consulta: 'versão mais nova do ubuntu' }, AGORA);
  assert.deepStrictEqual(r, { itens: [], falhas: ['endoflife.date: sem conexão'] });
});

// ---------------------------------------------------------------------------
// o que qualquer serviço pode mandar
// ---------------------------------------------------------------------------
test('valores esquisitos de cada serviço não derrubam a leitura', async () => {
  const esquisitos = ['[]', 'null', '3', '"a"', '[{"data":{},"valor":[]},{"data":"01/01/2026","valor":"abc"},{"pair":"BTC-BRL","last":{},"date":"x"},null]', '{"query":[],"items":{},"hits":7,"value":"x","results":[null,3,[]],"result":{"releases":3}}',
    '{"parse":{"wikitext":{"toString":1}},"hits":[{"title":[],"url":"javascript:1","objectID":{}}],"result":[{"name":{"toString":1},"aliases":7},{"name":"dolar","aliases":[{}],"label":3}],"version":{"a":1}}',
    '{"query":{"search":[{"title":{"toString":1},"snippet":[]}],"pages":[{"title":{},"extract":3,"index":{"valueOf":1}},{"title":"ok","extract":{}}]}}',
    '{"items":[{"question_id":"1;2"},{"question_id":-4},{"question_id":5,"title":{"toString":1}}],"hits":[{"title":{"toString":1},"url":"https://a.b/c"},{"title":"x","url":"javascript:alert(1)"}]}',
    '{"value":[{"dataHoraCotacao":"2026-12-29 10:00","cotacaoCompra":{"valueOf":1},"cotacaoVenda":"NaN"}],"results":[{"name":"X","latitude":"9","longitude":200}]}',
    '<rss><item><title>x</title><link>javascript:alert(1)</link></item><item><title></title></item><item></rss>'];
  for (const cru of esquisitos) {
    for (const tipo of P.TIPOS) {
      for (const consulta of ['dólar em Recife', 'bitcoin e selic', 'cep 01001000', 'tecnologia', 'npm dolar', 'desemprego']) {
        V._esquecer();
        const r = await P.pesquisarAberto({ consulta, ingles: 'dollar', tipo }, { buscar: async () => cru, agora: AGORA });
        assert.ok(Array.isArray(r.itens) && r.itens.every((x) => typeof x.titulo === 'string' && x.titulo && /^https:/.test(x.uri)), `${tipo} ${consulta}: ${cru.slice(0, 60)}`);
      }
    }
  }
  for (const tipo of P.TIPOS) { // uma página de erro no lugar do JSON
    V._esquecer();
    const r = await P.pesquisarAberto({ consulta: 'dólar', tipo }, { buscar: async () => 'Service unavailable, try again later', agora: AGORA });
    assert.deepStrictEqual(r.itens, []);
    assert.ok(r.falhas.length && r.falhas.every((f) => /não entendi/.test(f)), tipo);
  }
});

test('os leitores continuam rápidos com um texto feito para travar', async () => {
  const n = 300000;
  const maus = ['<item>'.repeat(n / 6), `<item><title>${'&'.repeat(n)}`, `*${'[['.repeat(n / 2)}`, `*[https://${'a'.repeat(n)}`, `<item><title>1.${'0.'.repeat(n / 2)}</title>`, `${'<version>'.repeat(n / 9)}`, `<description>${'<'.repeat(n)}`];
  const comecou = Date.now();
  for (const mau of maus) {
    N.lerRss(mau, 'x');
    N.lerAcontecimentos({ parse: { wikitext: mau } }, 'x');
    for (const consulta of ['pip x', 'com.a.b:c', 'notícias de hoje']) { V._esquecer(); await P.pesquisarAberto(P.lerPedido({ consulta }), { buscar: async () => mau, agora: AGORA }); }
    V.lerAlvo(mau); P.lerPedido({ consulta: mau });
  }
  assert.ok(Date.now() - comecou < 4000, `${Date.now() - comecou} ms`);
});
