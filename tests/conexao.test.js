'use strict';
// v0.107.0: a conexão com a IA fica aberta entre um pedido e outro, e abre quando a pessoa começa a escrever
// (src/conexao.js, a rota /api/esquentar do site).
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const C = require('../src/conexao');

// chaves de mentira, montadas aos pedaços para o detector de segredos não as confundir com uma de verdade
const GEMINI = 'AI' + 'zaFICTICIAdeTESTE0123456789012345';
const CLAUDE = ['sk', 'ant', 'api' + '03', 'FICTICIAdeTESTE' + '0123456789012345'].join('-');

/** Um servidor HTTP feito à mão: conta as conexões e responde sem dizer por quanto tempo elas valem, como o Google. */
async function servidorCru(t) {
  const conexoes = new Set();
  let total = 0;
  const srv = net.createServer((c) => {
    total++;
    conexoes.add(c);
    c.on('error', () => {});
    c.on('close', () => conexoes.delete(c));
    c.on('data', (b) => { if (b.toString('latin1').includes('\r\n\r\n')) c.write('HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok'); });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  t.after(() => { for (const c of conexoes) c.destroy(); srv.close(); });
  return { url: `http://127.0.0.1:${srv.address().port}/`, total: () => total };
}

test('a conexão continua aberta depois de 5 segundos parada (o padrão do Node fecha em 4)', async (t) => {
  const s = await servidorCru(t);
  for (let i = 0; i < 2; i++) {
    const r = await fetch(s.url, C.comConexao({ method: 'GET' }));
    assert.equal(await r.text(), 'ok');
    if (!i) await new Promise((ok) => setTimeout(ok, 5000));
  }
  assert.equal(s.total(), 1, 'os dois pedidos usaram a mesma conexão');
});

test('com um proxy no lugar do despachante do Node, nada muda (o pedido segue pelo proxy)', () => {
  new Headers();
  // o que o fetch desta versão do Node usa (o Node 26 trocou o símbolo)
  const simbolo = C.SIMBOLOS.find((s) => globalThis[s]);
  assert.ok(simbolo, 'esta versão do Node guarda o despachante num símbolo conhecido');
  const antes = globalThis[simbolo];
  class EnvHttpProxyAgent {}
  try {
    globalThis[simbolo] = new EnvHttpProxyAgent();
    const init = { method: 'POST' };
    assert.equal(C.comConexao(init), init);
  } finally { globalThis[simbolo] = antes; }
  assert.ok(C.comConexao({ method: 'POST' }).dispatcher, 'de volta ao Node puro, a conexão mantida volta');
});

test('o destino só existe para quem responde pela internet e tem chave', () => {
  const casos = [
    [{ provider: 'gemini', apiKey: GEMINI }, undefined, C.GEMINI],
    [{ provider: 'gemini', apiKey: '' }, undefined, ''],
    [{ provider: 'llamacpp', apiKey: GEMINI }, undefined, ''],
    [{ provider: 'ollama', apiKey: GEMINI }, undefined, ''],
    [{ provider: 'openai', openaiBaseUrl: 'http://127.0.0.1:9/v1', apiKey: GEMINI }, undefined, ''],
    [{ provider: 'hybrid', apiKey: GEMINI }, '@cloud', C.GEMINI],
    [{ provider: 'hybrid', apiKey: GEMINI }, '@local', ''],
    [{ provider: 'gemini', apiKey: GEMINI, iaChaves: { claude: CLAUDE } }, '@claude', 'https://api.anthropic.com/'],
    [{ provider: 'gemini', apiKey: GEMINI, modoSolo: true }, undefined, C.GEMINI, 'solo'],
  ];
  for (const [cfg, modelName, esperado, pular] of casos) {
    if (pular && require('../src/solo').ativo(cfg)) { assert.equal(C.destino({ cfg, modelName }), ''); continue; }
    assert.equal(C.destino({ cfg, modelName }), esperado, JSON.stringify({ provider: cfg.provider, modelName }));
  }
});

test('o adiantamento é um HEAD na raiz do endereço oficial, sem chave, sem texto e no máximo um a cada poucos segundos', async () => {
  const real = globalThis.fetch;
  const feitos = [];
  globalThis.fetch = async (url, init) => { feitos.push({ url: String(url), init }); return new Response(null, { status: 404 }); };
  try {
    C._esquecer();
    const cfg = { provider: 'gemini', apiKey: GEMINI };
    assert.equal(C.esquentar({ cfg }), true);
    assert.equal(C.esquentar({ cfg }), false, 'de novo na hora: nada');
    assert.equal(feitos.length, 1);
    assert.equal(feitos[0].url, C.GEMINI);
    assert.equal(feitos[0].init.method, 'HEAD');
    assert.equal(feitos[0].init.headers, undefined);
    assert.equal(feitos[0].init.body, undefined);
    assert.equal(feitos[0].init.redirect, 'manual');
    assert.ok(!JSON.stringify(feitos[0], (k, v) => (k === 'dispatcher' || k === 'signal' ? undefined : v)).includes(GEMINI));
    // sem rede: não derruba nada
    C._esquecer();
    globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
    assert.equal(C.esquentar({ cfg }), true);
    // uma config que não abre também não
    C._esquecer();
    assert.equal(C.esquentar({ cfg: { get provider() { throw new Error('estragada'); } } }), false);
    await new Promise((ok) => setImmediate(ok));
  } finally { globalThis.fetch = real; C._esquecer(); }
});

test('a rota do site só abre a conexão para quem tem a chave da página, com o modelo do aliado aberto e nunca no meio de uma resposta', async (t) => {
  const { criarServidorSite } = require('../src/site/servidor');
  const chamadas = [];
  let soltar;
  const s = criarServidorSite({
    conversar: () => new Promise((ok) => { soltar = () => ok({ texto: 'pronto', historico: [] }); }),
    esquentar: (o) => { chamadas.push(o); },
    aliado: 'fulano', modeloDoAliado: '@claude',
  });
  await new Promise((ok) => s.servidor.listen(0, '127.0.0.1', ok));
  t.after(() => { s.servidor.closeAllConnections(); s.servidor.close(); });
  const base = `http://127.0.0.1:${s.servidor.address().port}`;
  const pedir = (caminho, corpo, token = s.token) => fetch(base + caminho, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(corpo || {}) });
  assert.equal((await pedir('/api/esquentar', {}, 'errada')).status, 401);
  assert.equal(chamadas.length, 0);
  assert.equal((await pedir('/api/esquentar')).status, 200);
  assert.deepEqual(chamadas, [{ modelName: '@claude' }]);
  const conversa = await pedir('/api/conversa', { texto: 'oi' });
  while (!soltar) await new Promise((ok) => setTimeout(ok, 5));
  assert.equal((await pedir('/api/esquentar')).status, 200);
  assert.equal(chamadas.length, 1, 'respondendo: nada a adiantar');
  soltar();
  await conversa.text();
});
