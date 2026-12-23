'use strict';
// v0.100.0: as IAs do catálogo no formato da OpenAI (src/providers/openai.js conversarCom): GPT, DeepSeek, OpenRouter,
// Groq, Mistral e Grok. Um servidor local imita /models e /chat/completions; os testes trocam o endereço fixo por ele
// (ias._testes). Confere o corpo de cada empresa, o raciocínio do DeepSeek que volta, as imagens, os erros com texto
// fixo, o corte no limite de tamanho e o Gemini sem as partes das outras IAs. v0.107.0: o GPT no formato Responses (o
// servidor imita /responses também), a Perplexity com as fontes, o esforço do Ultra e o ajuste a cada modelo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-outras-ias-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const usage = require('../src/usage');
const ias = require('../src/ias');
const openai = require('../src/providers/openai');
const claude = require('../src/providers/anthropic');
const gemini = require('../src/gemini');
for (const id of ias.IDS) delete process.env[ias.IAS[id].ambiente];

// chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade)
const parte = 'chaveficticiadeteste0123456789';
const CHAVES = {
  gpt: ['sk', 'proj', parte].join('-'),
  deepseek: ['sk', parte].join('-'),
  groq: ['gsk', parte].join('_'),
  mistral: parte.toUpperCase().slice(0, 32),
  perplexity: ['pplx', parte].join('-'),
  xai: ['xai', parte].join('-'),
  openrouter: ['sk', 'or', 'v1', parte].join('-'),
  kimi: ['sk', 'kimi', parte].join('-'),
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
  openai._testes.esquecerAjustes();
  ias._testes.definir({ bases: Object.fromEntries(ias.IDS.map((id) => [id, base(id)])) });
  config.saveConfig({ iaChaves: { ...CHAVES }, iaModelos: undefined, enableStreaming: true, provider: 'hybrid', hybridCloud: undefined });
  usage.zerar();
});

const pedaco = (delta, extra = {}) => ({ choices: [{ index: 0, delta, finish_reason: null }], ...extra });
const fimDe = (motivo, uso) => ({ choices: [{ index: 0, delta: {}, finish_reason: motivo }], ...(uso ? { usage: uso } : {}) });
const FERRAMENTAS = [{ name: 'read_file', description: 'Lê arquivo', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }];
const conversa = (texto = 'oi') => [{ role: 'user', parts: [{ text: texto }] }];
// o formato Responses: o texto aos pedaços, os itens prontos e o fim
const texto = (...pedacos) => pedacos.map((delta) => ({ type: 'response.output_text.delta', item_id: 'm1', delta }));
const item = (i) => ({ type: 'response.output_item.done', item: i });
const chamada = (call_id, name, args, mais = {}) => item({ type: 'function_call', id: `fc_${call_id}`, call_id, name, arguments: args, status: 'completed', ...mais });
const completa = (uso, mais = {}) => ({ type: 'response.completed', response: { model: 'x', ...(uso ? { usage: uso } : {}), ...mais } });
const incompleta = (reason) => ({ type: 'response.incomplete', response: { incomplete_details: { reason } } });
const posts = () => pedidos.filter((p) => p.metodo === 'POST');

test('GPT: o mais novo da lista da chave, no formato Responses, Bearer, nada guardado na empresa e o cache no /custo', async () => {
  resposta = (p) => (p.metodo === 'GET'
    ? { status: 200, json: { data: [{ id: 'gpt-5.2' }, { id: 'gpt-5.5' }, { id: 'gpt-5.5-mini' }, { id: 'whisper-1' }] } }
    : { sse: [...texto('Olá', '!'), completa({ input_tokens: 1000, output_tokens: 5, total_tokens: 1005, input_tokens_details: { cached_tokens: 800 } })] });
  const vistos = [];
  const r = await openai.conversarCom('gpt', { systemInstruction: 'sistema', history: conversa(), tools: FERRAMENTAS, onText: (t) => vistos.push(t) });
  assert.equal(r.text(), 'Olá!');
  assert.deepEqual(vistos, ['Olá', '!']);
  const [lista, chat] = pedidos;
  assert.equal(lista.url, '/gpt/v1/models');
  assert.equal(chat.url, '/gpt/v1/responses');
  assert.equal(chat.headers.authorization, `Bearer ${CHAVES.gpt}`);
  // "oi" é um pedido simples: pouco raciocínio na primeira rodada (a resposta começa antes)
  assert.deepEqual(chat.body, {
    model: 'gpt-5.5', input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'oi' }] }], instructions: 'sistema',
    max_output_tokens: 32000, store: false, stream: true, include: ['reasoning.encrypted_content'], reasoning: { effort: 'low' },
    tools: [{ type: 'function', name: 'read_file', description: 'Lê arquivo', parameters: FERRAMENTAS[0].parameters, strict: false }],
  });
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

test('GPT com ferramentas: o raciocínio cifrado e a fase voltam na mesma pergunta, e a chamada cortada não roda', async () => {
  config.saveConfig({ iaModelos: { gpt: 'gpt-6.2-sol' } });
  const cifrado = { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'CIFRADO' };
  resposta = () => ({ sse: [item(cifrado), ...texto('Vou ler.'), item({ type: 'message', id: 'm1', phase: 'commentary', content: [{ type: 'output_text', text: 'Vou ler.' }] }), chamada('c1', 'read_file', '{"path":"a.txt"}'), completa()] });
  const r = await openai.conversarCom('gpt', { history: conversa('leia a.txt'), tools: FERRAMENTAS });
  assert.deepEqual(r.functionCalls(), [{ name: 'read_file', args: { path: 'a.txt' }, id: 'c1' }]);
  const partes = r.rawParts();
  assert.deepEqual(partes.slice(0, 3), [{ gpt: { item: cifrado } }, { gpt: { fase: 'commentary' } }, { text: 'Vou ler.' }]);
  // o Gemini (a conversa pode trocar de IA no meio) nunca recebe essas partes
  assert.ok(!JSON.stringify(gemini.montarBody({ history: [...conversa(), { role: 'model', parts: partes }], tools: [] }).contents).includes('CIFRADO'));

  resposta = () => ({ sse: [...texto('Diz oi.'), completa()] });
  const historia = [...conversa('leia a.txt'), { role: 'model', parts: partes }, { role: 'user', parts: [{ functionResponse: { name: 'read_file', id: 'c1', response: { result: 'oi' } } }] }];
  await openai.conversarCom('gpt', { history: historia, tools: FERRAMENTAS });
  assert.deepEqual(pedidos[1].body.input.slice(1), [
    cifrado, { type: 'message', role: 'assistant', content: 'Vou ler.', phase: 'commentary' },
    { type: 'function_call', call_id: 'c1', name: 'read_file', arguments: '{"path":"a.txt"}' }, { type: 'function_call_output', call_id: 'c1', output: 'oi' },
  ]);
  assert.equal(pedidos[1].body.reasoning, undefined, 'depois de uma ferramenta, o modelo decide quanto pensar');
  // na pergunta seguinte, o raciocínio da anterior não vai (a API o descarta, e ele pesa)
  await openai.conversarCom('gpt', { history: [...historia, { role: 'model', parts: [{ text: 'Diz oi.' }] }, ...conversa('e agora?')], tools: FERRAMENTAS });
  assert.ok(!JSON.stringify(pedidos[2].body.input).includes('CIFRADO'));

  // cortada no limite: a completa roda, a última (pela metade) vira um erro claro para o modelo
  resposta = () => ({ sse: [chamada('c1', 'read_file', '{"path":"a.txt"}'), chamada('c2', 'read_file', '{"path":"b.t', { status: 'incomplete' }), incompleta('max_output_tokens')] });
  const [c1, c2] = (await openai.conversarCom('gpt', { history: conversa(), tools: FERRAMENTAS })).functionCalls();
  assert.deepEqual(c1.args, { path: 'a.txt' });
  assert.ok(c2.args.__argsInvalidos.startsWith(claude.CORTADA_ARGS));

  // a conexão que cai no meio nunca passa por uma resposta inteira; um erro no meio do fluxo é lido como o de sempre
  resposta = () => ({ sse: texto('pela meta') });
  await assert.rejects(openai.conversarCom('gpt', { history: conversa(), tools: [] }), (e) => e.rede && /caiu no meio da resposta/.test(e.message));
  resposta = () => ({ sse: [{ type: 'response.failed', response: { error: { code: 'rate_limit_exceeded', message: 'Rate limit reached' } } }] });
  await assert.rejects(openai.conversarCom('gpt', { history: conversa(), tools: [] }), (e) => e.status === 429 && e.transitorio && /limite de pedidos/.test(e.message));
});

test('GPT de pesquisa: só existe no Chat Completions, com max_completion_tokens, e o Responses inteiro sem fluxo também serve', async () => {
  resposta = () => ({ sse: [pedaco({ content: 'Achei.' }), fimDe('stop')] });
  const r = await openai.conversarCom('gpt', { systemInstruction: 's', history: conversa(), tools: [], modelName: 'gpt-5-search-api' });
  assert.equal(r.text(), 'Achei.');
  assert.equal(pedidos[0].url, '/gpt/v1/chat/completions');
  assert.equal(pedidos[0].body.max_completion_tokens, 32000);
  assert.equal(pedidos[0].body.max_tokens, undefined, 'os modelos novos da OpenAI recusam max_tokens');
  assert.deepEqual(pedidos[0].body.stream_options, { include_usage: true });
  assert.deepEqual(pedidos[0].body.messages[0], { role: 'system', content: 's' });
  resposta = () => ({ status: 200, json: { status: 'completed', output: [{ type: 'message', id: 'm', content: [{ type: 'output_text', text: 'Inteira.' }] }] } });
  const vistos = [];
  assert.equal((await openai.conversarCom('gpt', { history: conversa(), tools: [], modelName: 'gpt-5.5', onText: (t) => vistos.push(t) })).text(), 'Inteira.');
  assert.deepEqual(vistos, ['Inteira.']);
});

test('Perplexity: pesquisa na web no Responses, e as fontes entram no fim da resposta, uma vez', async () => {
  resposta = (p) => (p.metodo === 'GET' ? { status: 200, json: { data: [{ id: 'openai/gpt-6.2-sol' }, { id: 'perplexity/sonar' }] } } : { sse: [
    item({ type: 'search_results', results: [{ id: 1, url: 'https://ibge.exemplo/pop_(2026)', title: 'População [2026]' }, { id: 2, url: 'javascript:alert(1)', title: 'x' }] }),
    ...texto('São 213 milhões [1].'), completa({ input_tokens: 9, output_tokens: 4 }),
  ] });
  const vistos = [];
  const r = await openai.conversarCom('perplexity', { history: conversa('quantos habitantes tem o Brasil?'), tools: FERRAMENTAS, onText: (t) => vistos.push(t) });
  const [, post] = pedidos;
  assert.equal(post.url, '/perplexity/v1/responses');
  assert.equal(post.body.model, 'perplexity/sonar');
  assert.deepEqual(post.body.tools.map((t) => t.type), ['web_search', 'function']);
  assert.equal(post.body.include, undefined, 'o raciocínio cifrado é só da OpenAI');
  assert.equal(r.text(), 'São 213 milhões [1].\n\n**Fontes**\n- (1) [População 2026](https://ibge.exemplo/pop_%282026%29)');
  assert.equal(vistos.join(''), r.text());
  // com uma chamada de ferramenta, as fontes esperam a resposta final
  resposta = () => ({ sse: [item({ type: 'search_results', results: [{ id: 1, url: 'https://a.exemplo/', title: 'A' }] }), chamada('c1', 'read_file', '{"path":"a"}', { thought_signature: 'ASSINADA' }), completa()] });
  const r2 = await openai.conversarCom('perplexity', { history: conversa(), tools: FERRAMENTAS });
  assert.deepEqual(r2.rawParts(), [{ perplexity: { chamada: 'c1', assinatura: 'ASSINADA' } }, { functionCall: { name: 'read_file', args: { path: 'a' }, id: 'c1' } }]);
});

test('o Ultra pede o máximo de cada modelo, do jeito de cada empresa; o modo econômico e quem não tem o campo', async () => {
  const pronta = (p) => (p.url.endsWith('/responses') ? { sse: [...texto('ok'), completa()] } : { sse: [pedaco({ content: 'ok' }), fimDe('stop')] });
  resposta = pronta;
  const corpo = async (id, modelName, mais = {}) => { pedidos = []; await openai.conversarCom(id, { history: conversa(), tools: [], modelName, modoPensamento: 'alto', ...mais }); return posts()[0].body; };
  assert.deepEqual((await corpo('gpt', 'gpt-6.3-astra')).reasoning, { effort: 'xhigh' });
  const classico = await corpo('gpt', 'gpt-4o');
  assert.equal(classico.reasoning, undefined);
  assert.equal(classico.include, undefined, 'sem raciocínio, nada de pedir o cifrado (a API recusaria)');
  const ds = await corpo('deepseek', 'deepseek-v4-pro');
  assert.deepEqual([ds.thinking, ds.reasoning_effort], [{ type: 'enabled' }, 'max']);
  assert.deepEqual((await corpo('openrouter', 'anthropic/claude-opus-5.5')).reasoning, { effort: 'xhigh' });
  assert.equal((await corpo('xai', 'grok-4.7')).reasoning_effort, 'xhigh');
  assert.equal((await corpo('mistral', 'mistral-large-4')).reasoning_effort, 'high');
  // sem o Ultra: o pedido simples pensa pouco, o normal deixa com o modelo, e o "auto" fixo também
  assert.equal((await corpo('xai', 'grok-4.7', { modoPensamento: undefined })).reasoning_effort, 'low');
  assert.equal((await corpo('xai', 'grok-4.7', { modoPensamento: undefined, history: conversa('explique a diferença entre TCP e UDP com um exemplo') })).reasoning_effort, undefined);
  assert.equal((await corpo('xai', 'grok-4.7', { modoPensamento: undefined, nivel: 'dificil' })).reasoning_effort, undefined);
  config.saveConfig({ pensamentoAdaptativo: false });
  try { assert.equal((await corpo('xai', 'grok-4.7', { modoPensamento: undefined })).reasoning_effort, undefined); } finally { config.saveConfig({ pensamentoAdaptativo: undefined }); }
});

test('qualquer modelo da lista serve: o que ele recusa sai do pedido, uma vez, com um aviso do que muda, e fica lembrado', async () => {
  // um modelo sem ferramentas, sem imagens, com pouco espaço e sem instruções à parte: quatro recusas, uma resposta
  const recusas = [
    [(b) => b.tools, 'This model does not support tools'], [(b) => JSON.stringify(b).includes('base64'), 'This is not a multimodal model'],
    [(b) => b.max_tokens > 2048, 'max_tokens must be less than or equal to 2048'], [(b) => b.messages[0].role === 'system', "role 'system' is not supported by this model"],
  ];
  resposta = (p) => { const r = recusas.find(([achou]) => achou(p.body)); return r ? { status: 400, json: { error: { message: r[1] } } } : { sse: [pedaco({ content: 'ok' }), fimDe('stop')] }; };
  const avisos = [];
  const pergunta = [{ role: 'user', parts: [{ text: 'o que é isto?' }, { inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] }];
  const pedir = () => openai.conversarCom('kimi', { systemInstruction: 'seja breve', history: pergunta, tools: FERRAMENTAS, modelName: 'moonshot-v1-8k', onAviso: (t) => avisos.push(t) });
  assert.equal((await pedir()).text(), 'ok');
  assert.equal(pedidos.length, 5);
  assert.deepEqual(avisos, ['O Moonshot V1 8K não usa ferramentas: ele responde aqui só conversando, sem mexer em arquivos nem na internet.', 'O Moonshot V1 8K não vê imagens: a foto não foi para ele.']);
  assert.match(pedidos[4].body.messages[0].content, /^Instruções para esta conversa:\nseja breve/);
  assert.deepEqual(openai.limitesConhecidos('kimi', 'moonshot-v1-8k'), { semFerramentas: true, semImagens: true });
  assert.deepEqual(openai.limitesConhecidos('kimi', 'kimi-k3'), { semFerramentas: false, semImagens: false });
  // a segunda pergunta já vai certa, sem repetir o aviso; outro modelo da mesma empresa não herda nada
  pedidos = [];
  await pedir();
  assert.equal(pedidos.length, 1);
  assert.equal(avisos.length, 2);
  resposta = () => ({ sse: [pedaco({ content: 'ok' }), fimDe('stop')] });
  await openai.conversarCom('kimi', { history: pergunta, tools: FERRAMENTAS, modelName: 'kimi-k3' });
  assert.ok(pedidos[1].body.tools);

  // a mesma recusa duas vezes não vira um laço, e uma chave recusada nunca é "ajustada"
  pedidos = [];
  resposta = () => ({ status: 400, json: { error: { message: 'tools are not supported' } } });
  await assert.rejects(openai.conversarCom('kimi', { history: conversa(), tools: FERRAMENTAS, modelName: 'kimi-k9' }), (e) => e.status === 400);
  assert.equal(pedidos.length, 2);
  pedidos = [];
  resposta = () => ({ status: 401, json: { error: { message: 'tools are not supported' } } });
  await assert.rejects(openai.conversarCom('kimi', { history: conversa(), tools: FERRAMENTAS, modelName: 'kimi-k3' }), /chave do Kimi foi recusada/);
  assert.equal(pedidos.length, 1);
});

test('depois de "Parar" ou de mostrar texto, nenhum ajuste repete o pedido; e a lista já lida evita a recusa', async () => {
  const parar = new AbortController();
  resposta = () => { parar.abort(); return { status: 400, json: { error: { message: 'tools are not supported' } } }; };
  await assert.rejects(openai.conversarCom('kimi', { history: conversa(), tools: FERRAMENTAS, modelName: 'kimi-k3', signal: parar.signal }));
  assert.equal(pedidos.length, 1);
  pedidos = [];
  resposta = () => ({ sse: [...texto('Come'), { type: 'error', code: 'invalid_prompt', message: 'tools are not supported' }] });
  await assert.rejects(openai.conversarCom('gpt', { history: conversa(), tools: FERRAMENTAS, modelName: 'gpt-5.5', onText: () => {} }));
  assert.equal(pedidos.length, 1, 'um pedaço já apareceu: repetir duplicaria o texto');
  // o OpenRouter diz na lista o que cada modelo aceita e quem respondeu no automático
  pedidos = [];
  resposta = (p) => (p.metodo === 'GET' ? { status: 200, json: { data: [{ id: 'x/pequeno', context_length: 16000, supported_parameters: ['temperature'], architecture: { input_modalities: ['text'], output_modalities: ['text'] } }] } }
    : { sse: [{ model: 'x/quem-foi', ...pedaco({ content: 'ok' }) }, fimDe('stop', { prompt_tokens: 3, completion_tokens: 1 })] });
  await ias.modelosDeResposta('openrouter');
  const avisos = [];
  await openai.conversarCom('openrouter', { history: conversa(), tools: FERRAMENTAS, modelName: 'x/pequeno', onAviso: (t) => avisos.push(t) });
  assert.equal(posts().length, 1);
  assert.equal(posts()[0].body.tools, undefined);
  assert.equal(posts()[0].body.max_tokens, 8000, 'metade do contexto dele, no máximo');
  assert.match(avisos[0], /não usa ferramentas/);
  await openai.conversarCom('openrouter', { history: conversa(), tools: [] });
  assert.ok(usage.estado().porModelo['openrouter:x/quem-foi'], 'o uso vai para o modelo que respondeu');
});

test('DeepSeek: o raciocínio volta entre uma ferramenta e outra, o de todas as perguntas, e o que falta é preenchido', async () => {
  config.saveConfig({ iaModelos: { deepseek: 'deepseek-v4-flash' } });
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
  assert.equal(pedidos[0].body.model, 'deepseek-v4-flash');

  // a volta da ferramenta: o raciocínio vai junto da mensagem do assistente
  resposta = () => ({ sse: [pedaco({ content: 'O arquivo diz oi.' }), fimDe('stop')] });
  const historia = [...conversa('leia a.txt'), { role: 'model', parts: partes }, { role: 'user', parts: [{ functionResponse: { name: 'read_file', id: 'call_1', response: { conteudo: 'oi' } } }] }];
  await openai.conversarCom('deepseek', { history: historia, tools: FERRAMENTAS });
  const assistente = pedidos[1].body.messages.find((m) => m.role === 'assistant');
  assert.equal(assistente.reasoning_content, 'preciso ler o arquivo');

  // v0.107.0: o V4 pede o das rodadas com ferramentas também numa pergunta nova; e quando ele cobra o de uma mensagem que
  // não tem (de outro modelo, de antes), ela leva um espaço, e isso fica lembrado
  const nova = [...historia, { role: 'model', parts: [{ text: 'O arquivo diz oi.' }] }, ...conversa('e agora?')];
  let cobrou = 0;
  resposta = (p) => (p.body.messages.some((m) => m.role === 'assistant' && !m.reasoning_content)
    ? (cobrou++, { status: 400, json: { error: { message: 'The `reasoning_content` in the thinking mode must be passed back to the API.' } } }) : { sse: [pedaco({ content: 'ok' }), fimDe('stop')] });
  await openai.conversarCom('deepseek', { history: nova, tools: FERRAMENTAS });
  assert.deepEqual(pedidos[3].body.messages.filter((m) => m.role === 'assistant').map((m) => m.reasoning_content), ['preciso ler o arquivo', ' ']);
  await openai.conversarCom('deepseek', { history: nova, tools: FERRAMENTAS });
  assert.equal(cobrou, 1);
  openai._testes.esquecerAjustes();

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
  resposta = (p) => ({ sse: p.url.endsWith('/responses') ? [...texto('vi'), completa()] : [pedaco({ content: 'vi' }), fimDe('stop')] });
  config.saveConfig({ iaModelos: { gpt: 'gpt-5.5', groq: 'llama-3.3-70b-versatile' } });
  const foto = [{ role: 'user', parts: [{ text: 'o que é?' }, { inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] }];
  await openai.conversarCom('gpt', { history: foto, tools: [] });
  assert.deepEqual(pedidos[0].body.input[0].content[1], { type: 'input_image', image_url: 'data:image/png;base64,iVBORw0KGgo=', detail: 'auto' });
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
  config.saveConfig({ iaModelos: { gpt: 'gpt-5.5', xai: 'grok-4.7' } });
  // no Responses
  resposta = () => ({ sse: [...texto('Um texto'), incompleta('max_output_tokens')] });
  assert.equal((await openai.conversarCom('gpt', { history: conversa(), tools: [] })).text(), `Um texto\n\n${claude.AVISO_CORTADA}`);
  resposta = () => ({ sse: [...texto('Parte'), incompleta('content_filter')] });
  assert.match((await openai.conversarCom('gpt', { history: conversa(), tools: [] })).text(), /^Parte\n\nA resposta foi interrompida pelo filtro/);
  // no Chat Completions
  resposta = () => ({ sse: [pedaco({ content: 'Um texto que' }), fimDe('length')] });
  const vistos = [];
  const r = await openai.conversarCom('xai', { history: conversa(), tools: [], onText: (t) => vistos.push(t) });
  assert.equal(r.text(), `Um texto que\n\n${claude.AVISO_CORTADA}`);
  assert.equal(vistos.join(''), r.text(), 'a pessoa também vê o aviso');

  resposta = () => ({
    sse: [
      pedaco({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }] }),
      pedaco({ tool_calls: [{ index: 1, id: 'c2', function: { name: 'read_file', arguments: '{"path":"b.t' } }] }),
      fimDe('length'),
    ],
  });
  const r2 = await openai.conversarCom('xai', { history: conversa(), tools: FERRAMENTAS });
  const [c1, c2] = r2.functionCalls();
  assert.deepEqual(c1.args, { path: 'a.txt' }, 'a chamada completa roda');
  assert.ok(c2.args.__argsInvalidos.startsWith(claude.CORTADA_ARGS), 'a cortada vira um erro claro para o modelo');

  resposta = () => ({ sse: [pedaco({ content: 'Parte' }), fimDe('content_filter')] });
  const r3 = await openai.conversarCom('xai', { history: conversa(), tools: [] });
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
