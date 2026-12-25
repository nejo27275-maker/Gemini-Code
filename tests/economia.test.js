'use strict';
// v0.59.0: o gemini-code gastando menos crédito (src/economia.js, src/usage.js, src/gemini.js, src/agent.js).
// O pedido que vai ao Gemini é conferido de verdade (o fetch é trocado): o pensamento só vai quando o modo pede e
// com o campo certo, a API que recusa recebe o pedido de novo sem ele, a leitura repetida não é reenviada e o
// começo do pedido (sistema, ferramentas e histórico) fica igual de um passo para o outro — é o que o cache do
// Gemini precisa para cobrar 90% menos.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-economia-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
const gravarConfig = (extra) => fs.writeFileSync(path.join(HOME, '.gemini-code', 'config.json'), JSON.stringify({ apiKey: 'K', model: 'gemini-3.6-flash', configVersion: 99, ...extra }));
gravarConfig({});

const test = require('node:test');
const assert = require('node:assert/strict');
const economia = require('../src/economia');
const usage = require('../src/usage');
const gemini = require('../src/gemini');
const { runOnce } = require('../src/agent');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

test('pensamento: "auto" deixa o modelo decidir; "economico" só baixa depois do 1º passo; o campo certo por família', () => {
  const c = economia.configDoPensamento;
  assert.equal(c({ modelo: 'gemini-3.6-flash', passo: 3, modo: 'auto' }), null);
  assert.equal(c({ modelo: 'gemini-3.6-flash', passo: 0, modo: 'economico' }), null, 'o 1º passo de cada pedido pensa à vontade');
  assert.deepEqual(c({ modelo: 'gemini-3.6-flash', passo: 1, modo: 'economico' }), { thinkingLevel: 'low' });
  assert.deepEqual(c({ modelo: 'models/gemini-3.1-pro-preview', passo: 0, modo: 'baixo' }), { thinkingLevel: 'low' });
  assert.deepEqual(c({ modelo: 'gemini-4-argon', passo: 0, modo: 'alto' }), { thinkingLevel: 'high' });
  assert.deepEqual(c({ modelo: 'gemini-2.5-flash', passo: 2, modo: 'economico' }), { thinkingBudget: 1024 });
  assert.deepEqual(c({ modelo: 'gemini-2.5-pro', passo: 0, modo: 'alto' }), { thinkingBudget: -1 });
  for (const m of ['gemma-3-27b-it', 'gemini-flash-latest', 'gemini-2.0-flash', 'qwen3', '']) assert.equal(c({ modelo: m, passo: 5, modo: 'baixo' }), null, m);
  assert.equal(c({ modelo: 'gemini-3.6-flash', passo: 5, modo: 'qualquer' }), null);
});

test('leituras repetidas: a mesma leitura com o mesmo resultado vira um aviso curto; mudou, vai inteira', () => {
  const m = economia.criarMemoriaDeLeituras();
  const grande = 'x'.repeat(2000);
  assert.equal(m.conferir('read_file', { path: 'a.js' }, grande, 0), null);
  const aviso = m.conferir('read_file', { path: 'a.js' }, grande, 3);
  assert.match(aviso, /mesmo resultado da chamada igual no passo 1/);
  assert.ok(aviso.length < 200);
  assert.equal(m.conferir('read_file', { path: 'a.js' }, `${grande}!`, 4), null, 'o arquivo mudou');
  assert.equal(m.conferir('search_files', { b: 1, a: 2 }, grande, 0), null);
  assert.match(m.conferir('search_files', { a: 2, b: 1 }, grande, 1), /passo 1/, 'a ordem dos argumentos não importa');
  assert.equal(m.conferir('run_shell', { command: 'ls' }, grande, 0), null);
  assert.equal(m.conferir('run_shell', { command: 'ls' }, grande, 1), null, 'só leituras: um comando pode ter efeito');
  assert.equal(m.conferir('list_dir', { path: '.' }, 'curto', 0), null);
  assert.equal(m.conferir('list_dir', { path: '.' }, 'curto', 1), null, 'curto não vale a troca');
  m.esquecer();
  assert.equal(m.conferir('read_file', { path: 'a.js' }, `${grande}!`, 9), null, 'depois de esquecer, vai inteira');
  assert.equal(m.economizados, 4000);
});

test('uso: conta o que veio do cache do Gemini e o pensamento, e mostra a economia', () => {
  usage.zerar();
  usage.registrar({ modelo: 'gemini-3.6-flash', uso: { promptTokenCount: 10000, cachedContentTokenCount: 8000, candidatesTokenCount: 300, thoughtsTokenCount: 700, totalTokenCount: 11000 } });
  usage.registrar({ modelo: 'gemini-3.6-flash', uso: { promptTokenCount: 10000, totalTokenCount: 10100 } });
  const e = usage.estado();
  assert.equal(e.cache, 8000);
  assert.equal(e.pensamento, 700);
  assert.equal(e.porModelo['gemini-3.6-flash'].cache, 8000);
  assert.equal(Math.round(usage.economiaDaEntrada() * 100), 36);
  const r = usage.resumo();
  assert.match(r, /Do cache: 8\.000 dos 20\.000 tokens de entrada \(no Gemini e no Claude, 90% mais baratos\)/);
  assert.match(r, /~36% mais barata/);
  assert.match(r, /Pensamento do modelo: 700 tokens/);
  usage.zerar();
  usage.registrar({ modelo: 'x', uso: { promptTokenCount: 10, cachedContentTokenCount: 999 } });
  assert.equal(usage.estado().cache, 10, 'nunca mais cache que entrada');
  usage.zerar();
});

test('uso: o cache do Claude desconta o que custou gravar, e o das outras IAs não entra na conta da economia', () => {
  usage.zerar();
  // Claude: 10.000 de entrada, 6.000 lidos do cache (a 10%) e 2.000 gravados (a 125%)
  usage.registrar({ modelo: 'claude:claude-opus-5-5', uso: { promptTokenCount: 10000, cachedContentTokenCount: 6000, cacheCreationTokenCount: 2000, totalTokenCount: 10500 } });
  let e = usage.estado();
  assert.equal(e.cache, 6000);
  assert.equal(e.cacheGravado, 2000);
  // 6.000 x 0,9 - 2.000 x 0,25 = 4.900 dos 10.000
  assert.equal(Math.round(usage.economiaDaEntrada() * 100), 49);
  let r = usage.resumo();
  assert.match(r, /Do cache: 6\.000 dos 10\.000 tokens de entrada/);
  assert.match(r, /2\.000 gravados no cache do Claude \(25% mais caros\)/);
  assert.match(r, /~49% mais barata/);
  assert.doesNotMatch(r, /outras IAs/);

  // GPT: o desconto varia de modelo para modelo; a conta continua só com o que se sabe (é o mínimo poupado)
  usage.registrar({ modelo: 'gpt:gpt-5.5', uso: { promptTokenCount: 10000, cachedContentTokenCount: 9000, totalTokenCount: 10100 } });
  e = usage.estado();
  assert.equal(e.cache, 15000);
  assert.equal(e.cacheOutras, 9000);
  assert.equal(Math.round(usage.economiaDaEntrada() * 100), 25, '4.900 dos 20.000: o do GPT não entra');
  r = usage.resumo();
  assert.match(r, /~25% mais barata, sem contar o cache das outras IAs \(9\.000 tokens\), cujo desconto varia/);

  // só uma IA de desconto desconhecido: nada de porcentagem inventada
  usage.zerar();
  usage.registrar({ modelo: 'deepseek:deepseek-chat', uso: { promptTokenCount: 4000, cachedContentTokenCount: 3000, totalTokenCount: 4100 } });
  assert.equal(usage.economiaDaEntrada(), 0);
  r = usage.resumo();
  assert.match(r, /Do cache: 3\.000 dos 4\.000 tokens de entrada .* — sem contar o cache das outras IAs \(3\.000 tokens\), cujo desconto varia/);
  assert.doesNotMatch(r, /mais barata/);

  // gravar mais do que se leu (a primeira chamada de uma conversa): a economia não fica negativa
  usage.zerar();
  usage.registrar({ modelo: 'claude:claude-opus-5-5', uso: { promptTokenCount: 8000, cachedContentTokenCount: 0, cacheCreationTokenCount: 7000, totalTokenCount: 8100 } });
  assert.equal(usage.economiaDaEntrada(), 0);
  assert.doesNotMatch(usage.resumo(), /mais barata/);
  assert.match(usage.resumo(), /7\.000 gravados no cache do Claude/);
  // o gravado nunca passa do que sobrou da entrada
  usage.zerar();
  usage.registrar({ modelo: 'claude:x', uso: { promptTokenCount: 100, cachedContentTokenCount: 60, cacheCreationTokenCount: 999 } });
  assert.equal(usage.estado().cacheGravado, 40);
  usage.zerar();
});

function respostaOk() {
  return {
    ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ candidates: [{ content: { parts: [{ text: 'feito' }] } }], usageMetadata: { promptTokenCount: 5000, cachedContentTokenCount: 4500, totalTokenCount: 5010 } }),
  };
}

test('v0.107.0: no "auto", um pedido simples pensa pouco só no primeiro passo; a voz e o tamanho escolhido entram na instrução; quem escolheu outro modo continua nele', async () => {
  const semStream = { enableStreaming: false }; // a resposta de mentira vem inteira
  gravarConfig({ ...semStream });
  const corpos = [];
  global.fetch = async (url, o) => { corpos.push(JSON.parse(o.body)); return respostaOk(); };
  const { conversarComAgente } = require('../src/site/servidor');
  const perguntar = conversarComAgente();
  const mandar = async (texto, o = {}) => { corpos.length = 0; await perguntar(texto, { historico: [], onText: () => {}, onFerramenta: () => {}, onAlerta: () => {}, ...o }); return corpos[0]; };
  let c = await mandar('oi', { nivel: 'simples' });
  assert.deepEqual(c.generationConfig, { thinkingConfig: { thinkingLevel: 'low' } });
  assert.match(c.systemInstruction.parts[0].text, /COMO RESPONDER:[\s\S]*Comece pela resposta, em uma ou duas frases/);
  c = await mandar('resolva a equação x² - 5x + 6 = 0', { nivel: 'dificil' });
  assert.equal(c.generationConfig, undefined, 'o difícil fica com o modelo');
  // vai ser ouvida: curta, sem listas nem tabelas, seja qual for o tamanho escolhido
  gravarConfig({ ...semStream, tamanhoResposta: 'completa' });
  c = await mandar('me conta uma curiosidade', { nivel: 'simples', voz: true });
  assert.match(c.systemInstruction.parts[0].text, /A resposta vai ser lida em voz alta/);
  assert.doesNotMatch(c.systemInstruction.parts[0].text, /Tamanho: completa/);
  c = await mandar('me conta uma curiosidade', { nivel: 'simples' });
  assert.match(c.systemInstruction.parts[0].text, /Tamanho: completa/);
  // depois de uma ferramenta, quem decide é o modelo
  assert.deepEqual([0, 1].map((passo) => economia.configDoPensamento({ modelo: 'gemini-3.6-flash', passo, modo: 'auto', nivel: 'simples' })), [{ thinkingLevel: 'low' }, null]);
  // quem escolheu "alto" continua no alto, e o Ultra também
  gravarConfig({ ...semStream, pensamento: 'alto' });
  c = await mandar('oi', { nivel: 'simples' });
  assert.deepEqual(c.generationConfig, { thinkingConfig: { thinkingLevel: 'high' } });
  gravarConfig({});
});

test('o pedido ao Gemini: com "economico" vai o thinkingLevel no passo 2; a API que recusa recebe o pedido de novo sem ele', async () => {
  gravarConfig({ pensamento: 'economico' });
  const corpos = [];
  global.fetch = async (url, o) => { corpos.push(JSON.parse(o.body)); return respostaOk(); };
  await gemini.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], systemInstruction: 's', tools: [], passo: 0 });
  await gemini.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], systemInstruction: 's', tools: [], passo: 1 });
  assert.equal(corpos[0].generationConfig, undefined);
  assert.deepEqual(corpos[1].generationConfig, { thinkingConfig: { thinkingLevel: 'low' } });

  // um modelo que não aceita: 400 citando o thinking -> de novo sem, e não manda mais
  gravarConfig({ pensamento: 'baixo', model: 'gemini-3.9-teste' });
  corpos.length = 0;
  let vez = 0;
  global.fetch = async (url, o) => {
    corpos.push(JSON.parse(o.body));
    vez++;
    if (vez === 1) return { ok: false, status: 400, statusText: 'Bad Request', headers: { get: () => null }, json: async () => ({ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'thinking_level is not supported by this model.' } }) };
    return respostaOk();
  };
  const r = await gemini.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], systemInstruction: 's', tools: [], passo: 1 });
  assert.equal(r.text(), 'feito');
  assert.equal(corpos.length, 2);
  assert.deepEqual(corpos[0].generationConfig, { thinkingConfig: { thinkingLevel: 'low' } });
  assert.equal(corpos[1].generationConfig, undefined);
  await gemini.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], systemInstruction: 's', tools: [], passo: 2 });
  assert.equal(corpos[2].generationConfig, undefined, 'o modelo ficou anotado');
  // outro erro 400 (sem falar de thinking) não é repetido
  gravarConfig({ pensamento: 'baixo', model: 'gemini-3.6-flash' });
  global.fetch = async () => ({ ok: false, status: 400, statusText: 'x', headers: { get: () => null }, json: async () => ({ error: { message: 'contents is required' } }) });
  await assert.rejects(() => gemini.chatWithTools({ history: [], systemInstruction: 's', tools: [], passo: 1 }), /contents is required/);
  gravarConfig({});
});

test('no agente: a leitura repetida não é reenviada, o passo chega ao modelo e o começo do pedido fica igual (cache)', async () => {
  const pedidos = [];
  const roteiro = [
    [{ name: 'read_file', args: { path: 'grande.js' }, id: 'a1' }],
    [{ name: 'read_file', args: { path: 'grande.js' }, id: 'a2' }],
    null,
  ];
  let i = 0;
  const chatWithTools = async (args) => {
    pedidos.push(JSON.parse(JSON.stringify({ passo: args.passo, sistema: args.systemInstruction, ferramentas: args.tools, historico: args.history })));
    const c = roteiro[i++];
    if (!c) return { functionCalls: () => [], text: () => 'pronto', rawParts: () => [{ text: 'pronto' }] };
    return { functionCalls: () => c, text: () => '', rawParts: () => c.map((x) => ({ functionCall: x })) };
  };
  const conteudo = 'linha de código\n'.repeat(200);
  const execute = async () => conteudo;
  const declaracoes = [{ name: 'read_file', description: 'lê', parameters: { type: 'object', properties: { path: { type: 'string' } } } }];
  const { text, history } = await runOnce('leia duas vezes', { deps: { loadConfig: () => ({}), getAllDeclarations: async () => declaracoes, buildSystemInstruction: () => 'sistema fixo', chatWithTools, execute } });
  assert.equal(text, 'pronto');
  assert.deepEqual(pedidos.map((p) => p.passo), [0, 1, 2]);
  const respostas = history.flatMap((m) => (m.parts || []).filter((p) => p.functionResponse)).map((p) => p.functionResponse.response.result);
  assert.equal(respostas[0], conteudo, 'a primeira leitura vai inteira');
  assert.match(respostas[1], /mesmo resultado da chamada igual no passo 1/);
  assert.ok(respostas[1].length < 200);
  // cada pedido começa exatamente como o anterior: só cresce no fim
  for (let k = 1; k < pedidos.length; k++) {
    assert.equal(pedidos[k].sistema, pedidos[k - 1].sistema);
    assert.deepEqual(pedidos[k].ferramentas, pedidos[k - 1].ferramentas);
    assert.deepEqual(pedidos[k].historico.slice(0, pedidos[k - 1].historico.length), pedidos[k - 1].historico);
  }
});

test('config set-pensamento: só os modos conhecidos', () => {
  const { aplicar } = require('../src/configCommands');
  const salvos = [];
  assert.match(aplicar('set-pensamento', ['economico'], (o) => salvos.push(o)), /bem menos crédito/);
  assert.deepEqual(salvos, [{ pensamento: 'economico' }]);
  assert.match(aplicar('set-pensamento', ['turbo'], (o) => salvos.push(o)), /^Uso:/);
  assert.equal(salvos.length, 1);
});


function respostaRecusaPensamento(nivel) {
  return {
    ok: false, status: 400, statusText: 'Bad Request', headers: { get: () => null },
    json: async () => ({ error: { code: 400, status: 'INVALID_ARGUMENT', message: `thinkingLevel ${nivel} is not supported by this model` } }),
  };
}

test('Gemini 4 Hydrogen tenta o raciocínio mais alto aceito e memoriza o nível compatível', async () => {
  const antigoFetch = global.fetch;
  const avisos = [];
  const corpos = [];
  try {
    gravarConfig({ model: 'gemini-4-hydrogen', pensamento: 'auto' });
    gemini._esquecerTrocas();
    let chamadas = 0;
    global.fetch = async (_url, opcoes) => {
      corpos.push(JSON.parse(opcoes.body));
      chamadas++;
      return chamadas === 1 ? respostaRecusaPensamento('high') : respostaOk();
    };
    const historico = [{ role: 'user', parts: [{ text: 'corrige o bug no app.js' }] }];
    const r = await gemini.chatWithTools({ history: historico, onAviso: (m) => avisos.push(m) });
    assert.equal(r.text(), 'feito');
    assert.deepEqual(corpos.map((b) => b.generationConfig?.thinkingConfig?.thinkingLevel), ['XHIGH', 'HIGH']);
    assert.match(avisos[0], /não aceitou raciocínio máximo \(XHIGH\); tentando alto/);

    corpos.length = 0;
    global.fetch = async (_url, opcoes) => { corpos.push(JSON.parse(opcoes.body)); return respostaOk(); };
    await gemini.chatWithTools({ history: historico, onAviso: (m) => avisos.push(m) });
    assert.deepEqual(corpos.map((b) => b.generationConfig?.thinkingConfig?.thinkingLevel), ['HIGH']);
  } finally {
    global.fetch = antigoFetch;
    gravarConfig({});
    gemini._esquecerTrocas();
  }
});

test('Gemini 4 Hydrogen tenta níveis menores e continua sem thinkingConfig se todos forem recusados', async () => {
  const antigoFetch = global.fetch;
  const corpos = [];
  try {
    gravarConfig({ model: 'gemini-4-hydrogen', pensamento: 'alto' });
    gemini._esquecerTrocas();
    let chamadas = 0;
    global.fetch = async (_url, opcoes) => {
      corpos.push(JSON.parse(opcoes.body));
      chamadas++;
      return chamadas <= 3 ? respostaRecusaPensamento(['XHIGH', 'HIGH', 'MEDIUM'][chamadas - 1]) : respostaOk();
    };
    const avisos = [];
    const r = await gemini.chatWithTools({
      history: [{ role: 'user', parts: [{ text: 'corrige o bug no app.js' }] }],
      onAviso: (m) => avisos.push(m),
    });
    assert.equal(r.text(), 'feito');
    assert.deepEqual(corpos.slice(0, 3).map((b) => b.generationConfig?.thinkingConfig?.thinkingLevel), ['XHIGH', 'HIGH', 'MEDIUM']);
    assert.equal(corpos[3].generationConfig, undefined);
    assert.equal(avisos.length, 3);
  } finally {
    global.fetch = antigoFetch;
    gravarConfig({});
    gemini._esquecerTrocas();
  }
});

test('v0.104.0: "auto" adaptativo — conversa curta e simples vai com pensamento baixo; trabalho de verdade, o modelo decide', async () => {
  const simples = ['oi', 'tudo bem?', 'valeu!', 'bom dia', 'qual a capital da França?', 'obrigado, ficou ótimo'];
  const trabalho = ['cria um site', 'corrige o bug no app.js', 'quanto é 2+2', 'me explica frações', 'por que o céu é azul?',
    'abre o youtube', 'roda os testes', 'faz um quiz de ciências', 'ok\n```js\nx()\n```', 'leia src/agent.js', 'a'.repeat(161), 'oi\n\n\noi'];
  for (const t of simples) assert.equal(economia.pedidoSimples(t), true, t);
  for (const t of trabalho) assert.equal(economia.pedidoSimples(t), false, t);
  for (const t of [undefined, null, {}, '', '   ']) assert.equal(economia.pedidoSimples(t), false);
  const c = economia.configDoPensamento;
  assert.deepEqual(c({ modelo: 'gemini-3.6-flash', passo: 0, modo: 'auto', pedido: 'oi' }), { thinkingLevel: 'low' });
  assert.deepEqual(c({ modelo: 'gemini-2.5-flash', passo: 0, modo: 'auto', pedido: 'oi' }), { thinkingBudget: 0 }, 'v0.107.0: no 2.5 Flash dá para não pensar nada num "oi" (antes, 1024)');
  assert.equal(c({ modelo: 'gemini-3.6-flash', passo: 1, modo: 'auto', pedido: 'oi' }), null, 'passos de ferramenta: o modelo decide');
  assert.equal(c({ modelo: 'gemini-3.6-flash', passo: 0, modo: 'auto', pedido: 'corrige o bug' }), null);
  assert.equal(c({ modelo: 'gemini-3.6-flash', passo: 0, modo: 'auto', pedido: 'oi', adaptativo: false }), null);
  assert.deepEqual(c({ modelo: 'gemini-3.6-flash', passo: 0, modo: 'alto', pedido: 'oi' }), { thinkingLevel: 'high' }, 'o modo fixo vence');

  // o pedido de verdade ao Gemini
  gravarConfig({});
  const corpos = [];
  global.fetch = async (url, o) => { corpos.push(JSON.parse(o.body)); return respostaOk(); };
  const h = (t) => [{ role: 'user', parts: [{ text: t }] }];
  await gemini.chatWithTools({ history: h('oi, tudo bem?'), systemInstruction: 's', tools: [], passo: 0 });
  await gemini.chatWithTools({ history: h('corrige o bug no app.js'), systemInstruction: 's', tools: [], passo: 0 });
  assert.deepEqual(corpos[0].generationConfig, { thinkingConfig: { thinkingLevel: 'low' } });
  assert.equal(corpos[1].generationConfig, undefined);
  gravarConfig({ pensamentoAdaptativo: false });
  await gemini.chatWithTools({ history: h('oi, tudo bem?'), systemInstruction: 's', tools: [], passo: 0 });
  assert.equal(corpos[2].generationConfig, undefined, 'desligado: o modelo sempre decide');
  gravarConfig({});
});

test('v0.104.0: no Hydrogen, uma conversa simples tenta o raciocínio baixo primeiro; recusado, segue a escada', async () => {
  const antigoFetch = global.fetch;
  const corpos = [];
  try {
    gravarConfig({ model: 'gemini-4-hydrogen', pensamento: 'auto' });
    gemini._esquecerTrocas();
    global.fetch = async (_url, o) => { corpos.push(JSON.parse(o.body)); return respostaOk(); };
    await gemini.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onAviso: () => {} });
    assert.deepEqual(corpos.map((b) => b.generationConfig?.thinkingConfig?.thinkingLevel), ['LOW']);
    corpos.length = 0;
    let n = 0;
    global.fetch = async (_url, o) => {
      corpos.push(JSON.parse(o.body));
      n++;
      return n === 1 ? { ok: false, status: 400, statusText: 'Bad Request', headers: { get: () => null }, json: async () => ({ error: { code: 400, message: 'thinking_level LOW is not supported' } }) } : respostaOk();
    };
    const r = await gemini.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'valeu' }] }], onAviso: () => {} });
    assert.equal(r.text(), 'feito');
    assert.deepEqual(corpos.map((b) => b.generationConfig?.thinkingConfig?.thinkingLevel), ['LOW', 'XHIGH']);
  } finally {
    global.fetch = antigoFetch;
    gravarConfig({});
    gemini._esquecerTrocas();
  }
});
