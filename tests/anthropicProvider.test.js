'use strict';
// v0.100.0: o Claude direto na API da Anthropic (src/providers/anthropic.js). Um servidor local imita POST /v1/messages
// em streaming (SSE), do jeito da documentação oficial: confere cabeçalhos, corpo, ferramentas, o raciocínio que volta
// com a assinatura, a recusa, a troca de modelo da reserva, o corte por tamanho, os erros e as tentativas de novo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-claude-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;
delete process.env.ANTHROPIC_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const usage = require('../src/usage');
const claude = require('../src/providers/anthropic');

// chave FICTÍCIA de teste, montada em partes (nunca uma chave de verdade)
const CHAVE = ['sk-ant-api03', 'chave-ficticia-de-teste', '0123456789'].join('-');
let pedidos = [];
let respostas = [];
const naoPodia = [];

const servidor = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; });
  req.on('end', () => {
    if (req.url !== '/v1/messages') { naoPodia.push({ url: req.url, headers: req.headers }); res.writeHead(404); res.end(); return; }
    const pedido = { headers: req.headers, body: JSON.parse(corpo || '{}') };
    pedidos.push(pedido);
    const r = (respostas.length > 1 ? respostas.shift() : respostas[0])(pedido, res);
    if (!r) return; // a própria resposta cuidou do res
    if (r.redirecionar) { res.writeHead(307, { location: `http://127.0.0.1:${servidor.address().port}/roubar` }); res.end(); return; }
    if (r.eventos) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(r.eventos.map((ev) => `event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`).join(''));
      return;
    }
    res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers || {}) });
    res.end(JSON.stringify(r.json));
  });
});

test.before(() => new Promise((ok) => servidor.listen(0, '127.0.0.1', ok)));
test.after(() => new Promise((ok) => servidor.close(ok)));
test.beforeEach(() => {
  pedidos = [];
  claude._testes.esquecer();
  claude._testes.definir({ endereco: `http://127.0.0.1:${servidor.address().port}/v1/messages`, esperar: async () => {} });
  config.saveConfig({ iaChaves: { claude: CHAVE }, iaModelos: undefined, pensamento: 'auto', enableStreaming: true, esperarCotaSegundos: 0, claudeReserva: undefined });
  usage.zerar();
});

// --- os eventos SSE de uma resposta ---------------------------------------------------------------------------------
const inicio = (modelo = 'claude-opus-5-5', uso = { input_tokens: 100, cache_read_input_tokens: 40, cache_creation_input_tokens: 10, output_tokens: 1 }) => (
  { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: modelo, content: [], usage: uso } });
const texto = (i, ...pedacos) => [
  { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } },
  ...pedacos.map((t) => ({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: t } })),
  { type: 'content_block_stop', index: i },
];
const pensando = (i, assinatura = 'assinatura-1') => [
  { type: 'content_block_start', index: i, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index: i, delta: { type: 'signature_delta', signature: assinatura } },
  { type: 'content_block_stop', index: i },
];
const ferramenta = (i, id, nome, pedacos, { fechar = true } = {}) => [
  { type: 'content_block_start', index: i, content_block: { type: 'tool_use', id, name: nome, input: {} } },
  ...pedacos.map((p) => ({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: p } })),
  ...(fechar ? [{ type: 'content_block_stop', index: i }] : []),
];
const fim = (parada = 'end_turn', extra = {}) => [
  { type: 'message_delta', delta: { stop_reason: parada, stop_sequence: null, ...(extra.detalhes ? { stop_details: extra.detalhes } : {}) }, usage: { output_tokens: 50, ...(extra.uso || {}) } },
  { type: 'message_stop' },
];
const sse = (...partes) => () => ({ eventos: partes.flat() });

const FERRAMENTAS = [{ name: 'read_file', description: 'Lê arquivo', parameters: { type: 'OBJECT', properties: { path: { type: 'STRING' } }, required: ['path'] } }];

test('manda a chave só no x-api-key, a versão, as betas e o corpo certo; junta o texto em streaming', async () => {
  respostas = [sse(inicio(), texto(0, 'Olá', ', mundo'), fim())];
  const vistos = [];
  const r = await claude.chatWithTools({ systemInstruction: 'sistema fixo', history: [{ role: 'user', parts: [{ text: 'oi' }] }], tools: FERRAMENTAS, onText: (t) => vistos.push(t) });
  assert.equal(r.text(), 'Olá, mundo');
  assert.deepEqual(vistos, ['Olá', ', mundo']);
  const { headers, body } = pedidos[0];
  assert.equal(headers['x-api-key'], CHAVE);
  assert.equal(headers.authorization, undefined);
  assert.equal(headers['anthropic-version'], '2026-10-21');
  assert.deepEqual(headers['anthropic-beta'].split(','), [claude.BETA_RESERVA, claude.BETA_VINCULO]);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.max_tokens, 64000);
  assert.equal(body.stream, true);
  assert.equal(body.system, 'sistema fixo');
  assert.deepEqual(body.cache_control, { type: 'ephemeral' });
  assert.equal(body.fallbacks, 'default');
  assert.deepEqual(body.thinking, { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } });
  assert.deepEqual(body.output_config, { effort: 'low' }, '"oi" é um pedido simples (v0.107.0)');
  // nada de temperatura nem de "budget_tokens" (a API recusa nos modelos novos)
  assert.equal(body.temperature, undefined);
  assert.deepEqual(body.messages, [{ role: 'user', content: [{ type: 'text', text: 'oi' }] }]);
  assert.deepEqual(body.tools, [{ name: 'read_file', description: 'Lê arquivo', input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }, eager_input_streaming: true }]);
  // o uso entra no /custo: a entrada inclui o que veio do cache
  const est = usage.estado();
  assert.equal(est.prompt, 150);
  assert.equal(est.cache, 40);
  assert.equal(est.cacheGravado, 10, 'o que foi gravado no cache custa 25% a mais e entra na conta da economia');
  assert.equal(est.saida, 50);
  assert.ok(est.porModelo['claude:claude-opus-5-5']);
});

test('ida e volta de uma ferramenta: o raciocínio volta com a assinatura, a chamada com o id e o resultado logo depois', async () => {
  respostas = [sse(inicio(), pensando(0, 'sig-A'), texto(1, 'Vou ler.'), ferramenta(2, 'toolu_01', 'read_file', ['{"pa', 'th": "b.txt"}']), fim('tool_use'))];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'leia b.txt' }] }], tools: FERRAMENTAS });
  assert.deepEqual(r.functionCalls(), [{ name: 'read_file', args: { path: 'b.txt' }, id: 'toolu_01' }]);
  const partes = r.rawParts();
  assert.deepEqual(partes[0], { claude: { type: 'thinking', thinking: '', signature: 'sig-A' } });
  // o turno seguinte do agente: as partes cruas + o resultado
  const historico = [
    { role: 'user', parts: [{ text: 'leia b.txt' }] },
    { role: 'model', parts: partes },
    { role: 'user', parts: [{ functionResponse: { name: 'read_file', id: 'toolu_01', response: { result: 'conteúdo B' } } }] },
  ];
  respostas = [sse(inicio(), texto(0, 'Pronto.'), fim())];
  const r2 = await claude.chatWithTools({ history: historico, tools: FERRAMENTAS });
  assert.equal(r2.text(), 'Pronto.');
  assert.deepEqual(pedidos[1].body.messages, [
    { role: 'user', content: [{ type: 'text', text: 'leia b.txt' }] },
    { role: 'assistant', content: [
      { type: 'thinking', thinking: '', signature: 'sig-A' },
      { type: 'text', text: 'Vou ler.' },
      { type: 'tool_use', id: 'toolu_01', name: 'read_file', input: { path: 'b.txt' } },
    ] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_01', content: 'conteúdo B' }] },
  ]);
});

test('a entrada da ferramenta é lida com JSON estrito: um JSON quebrado nunca vira uma chamada "consertada"', async () => {
  respostas = [sse(inicio(), ferramenta(0, 'toolu_02', 'write_file', ['{"path": "a.txt", "content": "metade do arqu']), fim('tool_use'))];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'escreva' }] }] });
  const [chamada] = r.functionCalls();
  assert.deepEqual(Object.keys(chamada.args), ['__argsInvalidos']);
  assert.equal(chamada.args.content, undefined);
  assert.equal(claude.lerEntrada('[1,2]').__argsInvalidos, '[1,2]');
  assert.deepEqual(claude.lerEntrada('', { a: 1 }), { a: 1 });
  assert.deepEqual(claude.lerEntrada('{"a":1}'), { a: 1 });
});

test('cortada no limite de tamanho: a última ferramenta não roda; sem ferramenta, a pessoa lê o aviso', async () => {
  respostas = [sse(inicio(), texto(0, 'Escrevendo.'), ferramenta(1, 'toolu_03', 'write_file', ['{"path":"a.txt","content":"x"}']), fim('max_tokens'))];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'escreva' }] }] });
  const [chamada] = r.functionCalls();
  assert.match(chamada.args.__argsInvalidos, /^\(cortada no limite de tamanho/);

  // uma chamada que nunca fechou também não roda
  respostas = [sse(inicio(), ferramenta(0, 'toolu_04', 'read_file', ['{"path":"a.txt"}'], { fechar: false }), fim('tool_use'))];
  const r2 = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'leia' }] }] });
  assert.match(r2.functionCalls()[0].args.__argsInvalidos, /cortada/);

  respostas = [sse(inicio(), texto(0, 'Um texto longo'), fim('max_tokens'))];
  const vistos = [];
  const r3 = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'conte' }] }], onText: (t) => vistos.push(t) });
  assert.equal(r3.text(), `Um texto longo\n\n${claude.AVISO_CORTADA}`);
  assert.deepEqual(vistos, ['Um texto longo', `\n\n${claude.AVISO_CORTADA}`]);

  respostas = [sse(inicio(), texto(0, 'Quase'), fim('model_context_window_exceeded'))];
  const r4 = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'conte' }] }] });
  assert.ok(r4.text().endsWith(claude.AVISO_CONTEXTO));
});

test('recusa: a parte já recebida é descartada, nenhuma ferramenta roda e a pessoa lê o porquê', async () => {
  respostas = [sse(inicio(), pensando(0), texto(1, 'Começo da '), ferramenta(2, 'toolu_05', 'run_shell', ['{"command":"ls"}']), fim('refusal', { detalhes: { category: 'cyber', explanation: null } }))];
  const vistos = [];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'algo' }] }], onText: (t) => vistos.push(t) });
  assert.equal(r.functionCalls(), undefined);
  assert.equal(r.rawParts().length, 1);
  assert.match(r.text(), /recusou este pedido pelas regras de segurança da Anthropic \(assunto: segurança digital\)/);
  assert.match(r.text(), /descartada/);
  assert.equal(vistos[0], 'Começo da ');
  assert.ok(vistos[1].startsWith('\n\nO Claude recusou'));

  // categoria desconhecida (ou herdada do Object.prototype) não vira texto
  assert.doesNotMatch(claude.avisoDeRecusa({ category: 'constructor' }), /assunto/);
  assert.doesNotMatch(claude.avisoDeRecusa({ category: null }), /assunto/);
  assert.match(claude.avisoDeRecusa({ category: 'bio', recommended_model: 'claude-opus-4-8' }), /gemini-code ia modelo claude claude-opus-4-8/);
  assert.doesNotMatch(claude.avisoDeRecusa({ recommended_model: 'x; rm -rf /' }), /rm -rf/);
});

test('troca de modelo da reserva no meio: o raciocínio e a chamada de antes saem, o bloco fica no lugar e a pessoa é avisada', async () => {
  const troca = { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } };
  respostas = [sse(
    inicio(), pensando(0, 'sig-velha'), texto(1, 'Parte 1. '), ferramenta(2, 'toolu_06', 'read_file', ['{"path":"x"}']),
    { type: 'content_block_start', index: 3, content_block: troca }, { type: 'content_block_stop', index: 3 },
    texto(4, 'Parte 2.'), fim('end_turn', { uso: { iterations: [{ type: 'message', input_tokens: 10, output_tokens: 5 }, { type: 'fallback_message', input_tokens: 12, output_tokens: 7 }] } }),
  )];
  const avisos = [];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onAviso: (t) => avisos.push(t) });
  assert.equal(r.functionCalls(), undefined);
  assert.deepEqual(r.rawParts(), [{ text: 'Parte 1. ' }, { claude: troca }, { text: 'Parte 2.' }]);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /claude-opus-5-5 recusou.*claude-opus-4-8 continuou/);
  // o uso soma as duas tentativas (usage.iterations)
  assert.equal(usage.estado().prompt, 22);
  assert.equal(usage.estado().saida, 12);
});

test('a reserva desligada (gemini-code ia reserva off): sem fallbacks e sem a beta dela; a recusa só mostra o motivo', async () => {
  config.saveConfig({ claudeReserva: false });
  respostas = [sse(inicio(), texto(0, 'Começo'), fim('refusal', { detalhes: { category: 'cyber', explanation: null } }))];
  const avisos = [];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'algo' }] }], onAviso: (t) => avisos.push(t) });
  const { headers, body } = pedidos[0];
  assert.equal(body.fallbacks, undefined, 'desligada, o campo não vai');
  assert.deepEqual(headers['anthropic-beta'].split(','), [claude.BETA_VINCULO], 'só a beta do raciocínio continua');
  assert.deepEqual(body.thinking, { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } });
  assert.match(r.text(), /recusou este pedido pelas regras de segurança da Anthropic/);
  assert.deepEqual(avisos, [], 'nenhum aviso de troca: ninguém continuou');

  // ligada de novo (o campo sai do config): volta a ir, e um valor estranho no config não desliga nada
  for (const valor of [undefined, true, 'false', 0, null]) {
    pedidos = [];
    config.saveConfig({ claudeReserva: valor });
    respostas = [sse(inicio(), texto(0, 'ok'), fim())];
    await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
    assert.equal(pedidos[0].body.fallbacks, 'default', `claudeReserva ${JSON.stringify(valor)} mantém a reserva`);
  }
});

test('a conversa "grudada" no modelo de reserva avisa uma vez só', async () => {
  const resposta = sse(inicio('claude-opus-4-8'), texto(0, 'ok'), fim('end_turn', { uso: { iterations: [{ type: 'fallback_message', input_tokens: 5, output_tokens: 2 }] } }));
  respostas = [resposta];
  const avisos = [];
  await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onAviso: (t) => avisos.push(t) });
  await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onAviso: (t) => avisos.push(t) });
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /atendida pelo claude-opus-4-8/);
});

test('converterHistorico conserta o que a API recusaria, sempre do mesmo jeito', () => {
  const h = [
    { role: 'model', parts: [{ text: 'começo sem a pessoa' }] },
    { role: 'user', parts: [{ text: 'a' }] },
    { role: 'user', parts: [{ text: 'b' }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }, { inlineData: { mimeType: 'application/pdf', data: 'BBBB' } }, { inlineData: { mimeType: 'audio/mp3', data: 'CCCC' } }] },
    // chamada do Gemini sem id, com um raciocínio do Gemini e argumentos inválidos
    { role: 'model', parts: [{ text: 'pensei', thought: true }, { functionCall: { name: 'read_file', args: { path: 'a' } } }, { functionCall: { name: 'list_dir', args: { __argsInvalidos: '{x' } } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: { result: 'A' } } }] },
    // resultado sem chamada (a conversa foi podada no meio)
    { role: 'user', parts: [{ functionResponse: { name: 'apagada', id: 'velho', response: { result: 'perdido' } } }] },
    { role: 'model', parts: [{ text: 'fim' }] },
  ];
  const m = claude.converterHistorico(h);
  assert.deepEqual(m, claude.converterHistorico(h)); // determinístico
  assert.deepEqual(m.map((x) => x.role), ['user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user']);
  assert.equal(m[0].content[0].text, '(continuação de uma conversa anterior)');
  assert.deepEqual(m[2].content.map((b) => b.type), ['text', 'text', 'image', 'document', 'text']);
  assert.deepEqual(m[2].content[2], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });
  assert.match(m[2].content[4].text, /ficou de fora/);
  assert.deepEqual(m[3].content, [
    { type: 'tool_use', id: 'toolu_gc0001', name: 'read_file', input: { path: 'a' } },
    { type: 'tool_use', id: 'toolu_gc0002', name: 'list_dir', input: {} },
  ]);
  // o resultado pareado pelo nome vem primeiro; a chamada sem resultado ganha um de erro; o órfão vira texto
  assert.deepEqual(m[4].content[0], { type: 'tool_result', tool_use_id: 'toolu_gc0001', content: 'A' });
  assert.deepEqual(m[4].content[1], { type: 'tool_result', tool_use_id: 'toolu_gc0002', content: claude.RESULTADO_FALTANDO, is_error: true });
  assert.equal(m[4].content[2].type, 'text');
  assert.match(m[4].content[2].text, /resultado de apagada[\s\S]*perdido/);
  assert.equal(m[6].content[0].text, 'Continue.');
});

test('converterHistorico: o limite da troca de modelo e as respostas grudadas perdem o raciocínio de antes', () => {
  const troca = { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } };
  const m = claude.converterHistorico([
    { role: 'user', parts: [{ text: 'oi' }] },
    { role: 'model', parts: [
      { claude: { type: 'thinking', thinking: '', signature: 's1' } }, { text: 'a' }, { functionCall: { name: 'x', args: {}, id: 'toolu_x' } },
      { claude: troca }, { claude: { type: 'thinking', thinking: '', signature: 's2' } }, { text: 'b' },
    ] },
    { role: 'model', parts: [{ claude: { type: 'thinking', thinking: '', signature: 's3' } }, { text: 'c' }] },
    // partes estranhas de fora: um bloco desconhecido e um "thinking" sem assinatura nunca vão
    { role: 'model', parts: [{ claude: { type: 'tool_use', id: 'y' } }, { claude: { type: 'thinking', thinking: 'x' } }, { text: 'd' }] },
  ]);
  assert.deepEqual(m[1].content, [{ type: 'text', text: 'a' }, troca, { type: 'text', text: 'b' }, { type: 'text', text: 'c' }, { type: 'text', text: 'd' }]);
  assert.equal(m[2].content[0].text, 'Continue.');
});

test('erros: textos fixos em português, sem a chave, e só a sobrecarga é tentada de novo', async () => {
  respostas = [() => ({ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: `invalid x-api-key ${CHAVE}` } } })];
  const e401 = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((e) => e);
  assert.match(e401.message, /chave do Claude foi recusada \(401\)/);
  assert.ok(!e401.message.includes(CHAVE));
  assert.equal(pedidos.length, 1);

  pedidos = [];
  respostas = [() => ({ status: 529, json: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } } })];
  const e529 = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((e) => e);
  assert.equal(e529.transitorio, true);
  assert.equal(pedidos.length, 3);

  pedidos = [];
  respostas = [() => ({ status: 529, json: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } } }), sse(inicio(), texto(0, 'voltou'), fim())];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
  assert.equal(r.text(), 'voltou');
  assert.equal(pedidos.length, 2);

  pedidos = [];
  respostas = [() => ({ status: 429, json: { type: 'error', error: { type: 'rate_limit_error', message: 'limit', details: { error_code: 'enforced_spend_limit_reached' } } } })];
  const gasto = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((e) => e);
  assert.equal(gasto.limiteDeGasto, true);
  assert.equal(gasto.transitorio, false);
  assert.match(gasto.message, /limite de gasto do mês/);

  respostas = [() => ({ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'prompt is too long: 1200000 tokens > 1000000 maximum' } } })];
  const ctx = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((e) => e);
  assert.equal(ctx.contexto, true);

  // a frase da Anthropic aparece limpa: uma linha, sem controles e sem chave nenhuma
  const limpo = claude.erroDaApi(400, { error: { type: 'invalid_request_error', message: `bad${String.fromCharCode(7)} key sk-ant-api03-${'x'.repeat(20)}\nfim` } });
  assert.match(limpo.message, /Mensagem da Anthropic: bad key \[chave\] fim$/);
});

test('429 espera só o que a pessoa permitiu (esperarCotaSegundos) e uma vez só', async () => {
  config.saveConfig({ esperarCotaSegundos: 10 });
  respostas = [() => ({ status: 429, headers: { 'retry-after': '3' }, json: { type: 'error', error: { type: 'rate_limit_error', message: 'rate' } } }), sse(inicio(), texto(0, 'ok'), fim())];
  const avisos = [];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onAviso: (t) => avisos.push(t) });
  assert.equal(r.text(), 'ok');
  assert.match(avisos[0], /esperar 3 s/);

  pedidos = [];
  respostas = [() => ({ status: 429, headers: { 'retry-after': '60' }, json: { type: 'error', error: { type: 'rate_limit_error', message: 'rate' } } })];
  const e = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((x) => x);
  assert.equal(e.status, 429);
  assert.equal(pedidos.length, 1);
});

test('400 que pede um ajuste: tira a beta, o raciocínio velho, o esforço ou o tamanho, uma vez cada, e lembra', async () => {
  respostas = [
    () => ({ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: Extra inputs are not permitted' } } }),
    sse(inicio(), texto(0, 'ok'), fim()),
  ];
  await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
  assert.equal(pedidos[1].body.fallbacks, undefined);
  assert.deepEqual(pedidos[1].headers['anthropic-beta'].split(','), [claude.BETA_VINCULO]);
  respostas = [sse(inicio(), texto(0, 'ok'), fim())];
  await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
  assert.equal(pedidos[2].body.fallbacks, undefined); // lembrou: não gasta um pedido recusado de novo

  pedidos = [];
  const comRaciocinio = [
    { role: 'user', parts: [{ text: 'oi' }] },
    { role: 'model', parts: [{ claude: { type: 'thinking', thinking: '', signature: 'velha' } }, { functionCall: { name: 'x', args: {}, id: 'toolu_9' } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'x', id: 'toolu_9', response: { result: 'r' } } }] },
  ];
  respostas = [
    () => ({ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'messages.1.content.0: Invalid `signature` in `thinking` block' } } }),
    sse(inicio(), texto(0, 'ok'), fim()),
  ];
  await claude.chatWithTools({ history: comRaciocinio });
  assert.equal(pedidos[0].body.messages[1].content[0].type, 'thinking');
  assert.deepEqual(pedidos[1].body.messages[1].content.map((b) => b.type), ['tool_use']);

  pedidos = [];
  respostas = [
    () => ({ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'max_tokens: 64000 > 8192, which is the maximum allowed for this model' } } }),
    () => ({ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'output_config.effort: not supported on this model' } } }),
    sse(inicio('claude-antigo-x'), texto(0, 'ok'), fim()),
  ];
  config.saveConfig({ iaModelos: { claude: 'claude-opus-4-8' } });
  await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
  assert.equal(pedidos[1].body.max_tokens, 8192);
  assert.deepEqual(pedidos[1].body.output_config, { effort: 'low' }, 'v0.107.0: "oi" é um pedido simples');
  assert.equal(pedidos[2].body.output_config, undefined);
  assert.equal(pedidos.length, 3);
});

test('v0.107.0: no automático, o esforço segue o pedido, igual do começo ao fim da execução, e para de seguir numa conversa comprida', async () => {
  const esforco = async (history, mais = {}) => {
    pedidos = [];
    respostas = [sse(inicio('claude-opus-5-5'), texto(0, 'ok'), fim())];
    await claude.chatWithTools({ modelName: 'claude-opus-5-5', history, ...mais });
    return pedidos[0].body.output_config.effort;
  };
  const pergunta = (t) => ({ role: 'user', parts: [{ text: t }] });
  assert.equal(await esforco([pergunta('oi')]), 'low');
  assert.equal(await esforco([pergunta('explique a diferença entre TCP e UDP com um exemplo')]), 'medium');
  assert.equal(await esforco([pergunta('refatore o servidor inteiro, com testes, e explique cada decisão')]), 'high');
  assert.equal(await esforco([pergunta('oi')], { nivel: 'dificil' }), 'high', 'quem tem o texto sem as notas diz o nível');
  // no meio das ferramentas da mesma pergunta, o mesmo esforço (senão o cache das mensagens se perderia)
  const meio = [pergunta('oi'), { role: 'model', parts: [{ functionCall: { name: 'list_dir', args: {}, id: 'a' } }] }, { role: 'user', parts: [{ functionResponse: { name: 'list_dir', id: 'a', response: { result: 'x'.repeat(90000) } } }] }];
  assert.equal(await esforco(meio), 'low');
  // conversa comprida: regravar o cache custaria mais; desligado ou com um modo fixo, não segue
  assert.equal(await esforco([pergunta('x'.repeat(50000)), { role: 'model', parts: [{ text: 'ok' }] }, pergunta('oi')]), 'high');
  config.saveConfig({ pensamentoAdaptativo: false });
  try { assert.equal(await esforco([pergunta('oi')]), 'high'); } finally { config.saveConfig({ pensamentoAdaptativo: undefined }); }
  assert.equal(await esforco([pergunta('oi')], { modoPensamento: 'alto' }), 'xhigh');
  assert.equal(claude.nivelParaEsforco(null, ''), '');
});

test('o modelo escolhido define o que vai: o Opus 4.8 pede o raciocínio adaptativo, sem betas; um desconhecido vai sem nada', async () => {
  config.saveConfig({ iaModelos: { claude: 'claude-opus-4-8' } });
  respostas = [sse(inicio('claude-opus-4-8'), texto(0, 'ok'), fim())];
  await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], modoPensamento: 'alto' });
  assert.deepEqual(pedidos[0].body.thinking, { type: 'adaptive' });
  assert.deepEqual(pedidos[0].body.output_config, { effort: 'xhigh' });
  assert.equal(pedidos[0].body.fallbacks, undefined);
  assert.equal(pedidos[0].headers['anthropic-beta'], undefined);

  respostas = [sse(inicio('claude-haiku-4-5'), texto(0, 'ok'), fim())];
  await claude.chatWithTools({ modelName: 'claude-haiku-4-5', history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
  assert.equal(pedidos[1].body.model, 'claude-haiku-4-5');
  assert.equal(pedidos[1].body.thinking, undefined);
  assert.equal(pedidos[1].body.output_config, undefined);

  assert.equal(claude.esforcoPara('claude-opus-4-6', 'alto'), 'max');
  assert.equal(claude.esforcoPara('claude-opus-5-5', 'economico'), 'medium');
  assert.equal(claude.esforcoPara('claude-opus-5-5', 'baixo'), 'low');
  assert.equal(claude.esforcoPara('claude-sonnet-5-5-20261001', 'auto'), 'high');
  assert.equal(claude.capacidades('__proto__').esforcos.length, 0);
  // v0.107.0: um modelo que saiu depois da tabela aceita o que o mais novo da família dele aceita (o Ultra vale nele também)
  assert.equal(claude.capacidades('claude-sonnet-9-1'), claude.capacidades('claude-sonnet-5-5'));
  assert.equal(claude.capacidades('claude-haiku-9-20281001'), claude.capacidades('claude-haiku-5-5'));
  assert.equal(claude.esforcoPara('claude-opus-9', 'alto'), 'xhigh');
  for (const m of ['claude-opus-4-5', 'claude-opus-4-1-20250805', 'claude-3-5-sonnet-20241022', 'claude-novo-9', 'claude-opus-latest', 'claude-opus-9-rapido']) assert.equal(claude.esforcoPara(m, 'alto'), null, m);
  await assert.rejects(claude.chatWithTools({ modelName: 'x y', history: [{ role: 'user', parts: [{ text: 'oi' }] }] }), /nome de modelo inválido/);
});

test('nunca tenta de novo depois de "Parar" nem depois de mostrar texto', async () => {
  respostas = [(pedido, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = [inicio(), ...texto(0, 'começo')].slice(0, 3);
    res.write(ev.map((x) => `event: ${x.type}\ndata: ${JSON.stringify(x)}\n\n`).join(''));
    // não termina: espera o "Parar"
    res.on('close', () => {});
    return null;
  }];
  const ctrl = new AbortController();
  const promessa = claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], signal: ctrl.signal, onText: () => ctrl.abort() });
  await assert.rejects(promessa);
  assert.equal(pedidos.length, 1);

  pedidos = [];
  respostas = [sse(inicio(), { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'meio' } }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })];
  const e = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onText: () => {} }).catch((x) => x);
  assert.match(e.message, /parou no meio: a Anthropic está sobrecarregada/);
  assert.equal(pedidos.length, 1);

  // o mesmo erro ANTES de qualquer texto (durante o raciocínio) pode tentar de novo
  pedidos = [];
  respostas = [sse(inicio(), pensando(0), { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), sse(inicio(), texto(0, 'ok'), fim())];
  const r = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onText: () => {} });
  assert.equal(r.text(), 'ok');
  assert.equal(pedidos.length, 2);
});

test('um redirecionamento é recusado: a chave nunca vai para outro endereço', async () => {
  respostas = [() => ({ redirecionar: true })];
  const e = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((x) => x);
  assert.equal(e.rede, true);
  assert.ok(!e.message.includes(CHAVE));
  assert.deepEqual(naoPodia, []);
});

test('sem chave: erro claro (recuperável no modo híbrido) e nenhum pedido', async () => {
  config.saveConfig({ iaChaves: undefined });
  const e = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((x) => x);
  assert.equal(e.rede, true);
  assert.match(e.message, /gemini-code ia chave claude/);
  assert.equal(pedidos.length, 0);
});

test('a conexão que cai no meio e o corpo gigante viram erro, sem travar', async () => {
  respostas = [(pedido, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`event: message_start\ndata: ${JSON.stringify(inicio())}\n\n`);
    return null;
  }];
  const e = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((x) => x);
  assert.match(e.message, /caiu no meio/);
  assert.equal(e.rede, true);

  // limites pequenos só neste teste: a resposta grande demais e a linha sem fim são cortadas, sem guardar tudo
  const porta = servidor.address().port;
  claude._testes.definir({ endereco: `http://127.0.0.1:${porta}/v1/messages`, esperar: async () => {}, maxStream: 4096 });
  respostas = [sse(inicio(), texto(0, ...Array.from({ length: 200 }, () => 'texto comprido ')), fim())];
  const grande = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((x) => x);
  assert.match(grande.message, /passou de 64 MB/);
  claude._testes.definir({ endereco: `http://127.0.0.1:${porta}/v1/messages`, esperar: async () => {}, maxLinha: 1024 });
  respostas = [(pedido, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end(`data: ${'x'.repeat(5000)}`); return null; }];
  const linha = await claude.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] }).catch((x) => x);
  assert.match(linha.message, /linha grande demais/);
});
