'use strict';
// v0.100.0: as IAs do catálogo no formato da OpenAI (src/providers/openai.js conversarCom): GPT, DeepSeek, OpenRouter,
// Groq, Mistral e Grok. Um servidor local imita /models e /chat/completions; os testes trocam o endereço fixo por ele
// (ias._testes). Confere o corpo de cada empresa, o raciocínio do DeepSeek que volta, as imagens, os erros com texto
// fixo, o corte no limite de tamanho e o Gemini sem as partes das outras IAs.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-outras-ias-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;
for (const v of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY']) delete process.env[v];

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const usage = require('../src/usage');
const ias = require('../src/ias');
const openai = require('../src/providers/openai');
const claude = require('../src/providers/anthropic');
const gemini = require('../src/gemini');

// chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade)
const parte = 'chaveficticiadeteste0123456789';
const CHAVES = {
  gpt: ['sk', 'proj', parte].join('-'),
  deepseek: ['sk', parte].join('-'),
  groq: ['gsk', parte].join('_'),
  mistral: parte.toUpperCase().slice(0, 32),
};

let pedidos = [];
let resposta = () => ({ status: 200, json: {} });
const servidor = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; });
  req.on('end', () => {
    const pedido = { metodo: req.method, url: req.url, headers: req.headers, body: corpo ? JSON.parse(corpo) : null };
    pedidos.push(pedido);
    const r = resposta(pedido);
    if (r.redirecionar) { res.writeHead(307, { location: `http://127.0.0.1:${servidor.address().port}/roubar` }); res.end(); return; }
    if (r.sse) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end([...r.sse.map((ev) => `data: ${JSON.stringify(ev)}\n\n`), 'data: [DONE]\n\n'].join(''));
      return;
    }
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(r.json));
  });
});
const base = (id) => `http://127.0.0.1:${servidor.address().port}/${id}/v1`;

test.before(() => new Promise((ok) => servidor.listen(0, '127.0.0.1', ok)));
test.after(() => new Promise((ok) => { ias._testes.esquecer(); servidor.close(ok); }));
test.beforeEach(() => {
  pedidos = [];
  ias._testes.esquecer();
  ias._testes.definir({ bases: Object.fromEntries(ias.IDS.map((id) => [id, base(id)])) });
  config.saveConfig({ iaChaves: { ...CHAVES }, iaModelos: undefined, enableStreaming: true, provider: 'hybrid', hybridCloud: undefined });
  usage.zerar();
});

const pedaco = (delta, extra = {}) => ({ choices: [{ index: 0, delta, finish_reason: null }], ...extra });
const fimDe = (motivo, uso) => ({ choices: [{ index: 0, delta: {}, finish_reason: motivo }], ...(uso ? { usage: uso } : {}) });
const FERRAMENTAS = [{ name: 'read_file', description: 'Lê arquivo', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }];
const conversa = (texto = 'oi') => [{ role: 'user', parts: [{ text: texto }] }];

test('GPT: o mais novo da lista da chave, max_completion_tokens, stream_options, Bearer e o cache no /custo', async () => {
  resposta = (p) => (p.metodo === 'GET'
    ? { status: 200, json: { data: [{ id: 'gpt-5.2' }, { id: 'gpt-5.5' }, { id: 'gpt-5.5-mini' }, { id: 'whisper-1' }] } }
    : { sse: [pedaco({ content: 'Olá' }), pedaco({ content: '!' }), fimDe('stop', { prompt_tokens: 1000, completion_tokens: 5, total_tokens: 1005, prompt_tokens_details: { cached_tokens: 800 } })] });
  const vistos = [];
  const r = await openai.conversarCom('gpt', { systemInstruction: 'sistema', history: conversa(), tools: FERRAMENTAS, onText: (t) => vistos.push(t) });
  assert.equal(r.text(), 'Olá!');
  assert.deepEqual(vistos, ['Olá', '!']);
  const [lista, chat] = pedidos;
  assert.equal(lista.url, '/gpt/v1/models');
  assert.equal(chat.url, '/gpt/v1/chat/completions');
  assert.equal(chat.headers.authorization, `Bearer ${CHAVES.gpt}`);
  assert.equal(chat.body.model, 'gpt-5.5');
  assert.equal(chat.body.max_completion_tokens, 32000);
  assert.equal(chat.body.max_tokens, undefined, 'os modelos novos da OpenAI recusam max_tokens');
  assert.equal(chat.body.stream, true);
  assert.deepEqual(chat.body.stream_options, { include_usage: true });
  assert.equal(chat.body.temperature, undefined);
  assert.deepEqual(chat.body.messages[0], { role: 'system', content: 'sistema' });
  assert.equal(chat.body.tools[0].function.name, 'read_file');
  const est = usage.estado();
  assert.equal(est.cache, 800);
  assert.equal(est.cacheOutras, 800, 'o desconto do cache do GPT varia: fica fora da conta da economia');
  assert.ok(est.porModelo['gpt:gpt-5.5']);
  // a segunda pergunta não consulta a lista de novo (fica uma hora na memória)
  pedidos = [];
  await openai.conversarCom('gpt', { history: conversa(), tools: [] });
  assert.deepEqual(pedidos.map((p) => p.metodo), ['POST']);
});

test('Mistral: sem stream_options (a API recusa campos que não conhece) e com max_tokens; um modelo pedido vai como está', async () => {
  resposta = () => ({ sse: [pedaco({ content: 'Bonjour' }), fimDe('stop')] });
  const r = await openai.conversarCom('mistral', { history: conversa(), tools: [], modelName: 'mistral-small-latest' });
  assert.equal(r.text(), 'Bonjour');
  assert.equal(pedidos.length, 1, 'com o modelo pedido, nada de lista');
  assert.equal(pedidos[0].body.model, 'mistral-small-latest');
  assert.equal(pedidos[0].body.max_tokens, 8192);
  assert.equal(pedidos[0].body.stream_options, undefined);
  await assert.rejects(openai.conversarCom('mistral', { history: conversa(), tools: [], modelName: 'nome com espaço' }), /nome de modelo inválido/);
});

test('DeepSeek: o raciocínio volta entre uma ferramenta e outra da mesma pergunta, nunca de uma pergunta anterior', async () => {
  resposta = () => ({
    sse: [
      pedaco({ reasoning_content: 'preciso ler ' }), pedaco({ reasoning_content: 'o arquivo' }),
      pedaco({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '{"path":' } }] }),
      pedaco({ tool_calls: [{ index: 0, function: { arguments: '"a.txt"}' } }] }),
      fimDe('tool_calls'),
    ],
  });
  const r1 = await openai.conversarCom('deepseek', { history: conversa('leia a.txt'), tools: FERRAMENTAS });
  const partes = r1.rawParts();
  assert.deepEqual(partes[0], { deepseek: { raciocinio: 'preciso ler o arquivo' } });
  assert.deepEqual(r1.functionCalls(), [{ name: 'read_file', args: { path: 'a.txt' }, id: 'call_1' }]);
  assert.equal(pedidos[0].body.model, 'deepseek-chat');

  // a volta da ferramenta: o raciocínio vai junto da mensagem do assistente
  resposta = () => ({ sse: [pedaco({ content: 'O arquivo diz oi.' }), fimDe('stop')] });
  const historia = [...conversa('leia a.txt'), { role: 'model', parts: partes }, { role: 'user', parts: [{ functionResponse: { name: 'read_file', id: 'call_1', response: { conteudo: 'oi' } } }] }];
  await openai.conversarCom('deepseek', { history: historia, tools: FERRAMENTAS });
  const assistente = pedidos[1].body.messages.find((m) => m.role === 'assistant');
  assert.equal(assistente.reasoning_content, 'preciso ler o arquivo');

  // numa pergunta nova, o raciocínio da anterior não vai
  const nova = [...historia, { role: 'model', parts: [{ text: 'O arquivo diz oi.' }] }, ...conversa('e agora?')];
  await openai.conversarCom('deepseek', { history: nova, tools: FERRAMENTAS });
  assert.ok(pedidos[2].body.messages.filter((m) => m.role === 'assistant').every((m) => m.reasoning_content === undefined));

  // uma API que recusa o raciocínio de volta: vai de novo sem ele, uma vez só
  pedidos = [];
  let vez = 0;
  resposta = () => (vez++ === 0 ? { status: 400, json: { error: { message: 'unknown field reasoning_content' } } } : { sse: [pedaco({ content: 'ok' }), fimDe('stop')] });
  const r4 = await openai.conversarCom('deepseek', { history: historia, tools: FERRAMENTAS });
  assert.equal(r4.text(), 'ok');
  assert.equal(pedidos.length, 2);
  assert.ok(pedidos[1].body.messages.every((m) => m.reasoning_content === undefined));
});

test('imagens: o GPT recebe a foto; o Groq não, e o modelo lê um aviso no lugar', async () => {
  resposta = () => ({ sse: [pedaco({ content: 'vi' }), fimDe('stop')] });
  config.saveConfig({ iaModelos: { gpt: 'gpt-5.5', groq: 'llama-3.3-70b-versatile' } });
  const foto = [{ role: 'user', parts: [{ text: 'o que é?' }, { inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] }];
  await openai.conversarCom('gpt', { history: foto, tools: [] });
  const doGpt = JSON.stringify(pedidos[0].body.messages);
  assert.match(doGpt, /data:image\/png;base64,iVBORw0KGgo=/);
  await openai.conversarCom('groq', { history: foto, tools: [] });
  const doGroq = JSON.stringify(pedidos[1].body.messages);
  assert.doesNotMatch(doGroq, /base64/);
  assert.match(doGroq, /o Groq não recebe imagens por aqui/);
});

test('erros: texto fixo com o que fazer, sem a chave; sem crédito não é "tente de novo"; redirecionamento recusado', async () => {
  config.saveConfig({ iaModelos: { gpt: 'gpt-5.5' } });
  const casos = [
    [401, { error: { message: `Incorrect API key provided: ${CHAVES.gpt}` } }, /^\[gpt\] a chave do GPT foi recusada \(401\)\. Guarde de novo com: gemini-code ia chave gpt/, { transitorio: false }],
    [429, { error: { code: 'insufficient_quota', message: 'You exceeded your current quota' } }, /sem crédito/, { semCredito: true, transitorio: false }],
    [404, { error: { message: 'The model does not exist' } }, /o modelo "gpt-5\.5" não existe.*gemini-code ia modelos gpt/, { transitorio: false }],
    [429, { error: { message: 'Rate limit reached' } }, /limite de pedidos/, { transitorio: true }],
    [400, { error: { message: 'This model\'s maximum context length is 128000 tokens' } }, /passou do tamanho/, { contexto: true }],
    [503, { error: { message: 'overloaded' } }, /erro no serviço do GPT \(503\)/, { transitorio: true }],
  ];
  for (const [status, json, re, flags] of casos) {
    resposta = () => ({ status, json });
    await assert.rejects(openai.conversarCom('gpt', { history: conversa(), tools: [] }), (err) => {
      assert.match(err.message, re, err.message);
      assert.ok(!err.message.includes(CHAVES.gpt), 'a chave nunca aparece');
      for (const [k, v] of Object.entries(flags)) assert.equal(Boolean(err[k]), v, `${status} ${k}`);
      return true;
    });
  }
  // um redirecionamento levaria a chave para outro lugar: recusado, e ninguém recebe a chave em /roubar
  resposta = (p) => (p.url.includes('/roubar') ? { status: 200, json: {} } : { redirecionar: true });
  await assert.rejects(openai.conversarCom('gpt', { history: conversa(), tools: [] }), /não consegui conectar/);
  assert.ok(!pedidos.some((p) => p.url.includes('/roubar')));
  // sem chave: o erro diz como guardar (e o modo híbrido pode tentar o outro lado)
  config.saveConfig({ iaChaves: {} });
  await assert.rejects(openai.conversarCom('gpt', { history: conversa(), tools: [] }), (err) => err.rede && /gemini-code ia chave gpt/.test(err.message));
});

test('cortada no limite de tamanho: a resposta final ganha o aviso, e a ferramenta pela metade não roda', async () => {
  config.saveConfig({ iaModelos: { gpt: 'gpt-5.5' } });
  resposta = () => ({ sse: [pedaco({ content: 'Um texto que' }), fimDe('length')] });
  const vistos = [];
  const r = await openai.conversarCom('gpt', { history: conversa(), tools: [], onText: (t) => vistos.push(t) });
  assert.equal(r.text(), `Um texto que\n\n${claude.AVISO_CORTADA}`);
  assert.equal(vistos.join(''), r.text(), 'a pessoa também vê o aviso');

  resposta = () => ({
    sse: [
      pedaco({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }] }),
      pedaco({ tool_calls: [{ index: 1, id: 'c2', function: { name: 'read_file', arguments: '{"path":"b.t' } }] }),
      fimDe('length'),
    ],
  });
  const r2 = await openai.conversarCom('gpt', { history: conversa(), tools: FERRAMENTAS });
  const [c1, c2] = r2.functionCalls();
  assert.deepEqual(c1.args, { path: 'a.txt' }, 'a chamada completa roda');
  assert.ok(c2.args.__argsInvalidos.startsWith(claude.CORTADA_ARGS), 'a cortada vira um erro claro para o modelo');

  resposta = () => ({ sse: [pedaco({ content: 'Parte' }), fimDe('content_filter')] });
  const r3 = await openai.conversarCom('gpt', { history: conversa(), tools: [] });
  assert.match(r3.text(), /^Parte\n\nA resposta foi interrompida pelo filtro de conteúdo do serviço\.$/);
});

test('o Gemini nunca recebe as partes guardadas pelas outras IAs (o raciocínio assinado do Claude, o do DeepSeek)', () => {
  const historia = [
    { role: 'user', parts: [{ text: 'oi' }] },
    { role: 'model', parts: [{ claude: { type: 'thinking', thinking: '', signature: 'abc' } }, { text: 'Olá' }, { functionCall: { name: 'read_file', args: {} } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: {} } }] },
    { role: 'model', parts: [{ deepseek: { raciocinio: 'pensando' } }] },
  ];
  const body = gemini.montarBody({ history: historia, tools: [] });
  const texto = JSON.stringify(body.contents);
  assert.doesNotMatch(texto, /signature|raciocinio|"claude"|"deepseek"/);
  assert.deepEqual(body.contents[1].parts, [{ text: 'Olá' }, { functionCall: { name: 'read_file', args: {} } }]);
  assert.deepEqual(body.contents[3].parts, [{ text: '' }], 'um turno que só tinha a parte de outra IA fica com um texto vazio');
  // uma conversa sem partes de outras IAs vai igual (o mesmo objeto: o prefixo do cache não muda)
  const so = [{ role: 'user', parts: [{ text: 'oi' }] }];
  assert.deepEqual(gemini.montarBody({ history: so, tools: [] }).contents, so);
});
