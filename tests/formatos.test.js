'use strict';
// v0.107.0: os dois formatos das outras IAs (src/providers/formatos.js): o leitor do Chat Completions e o do Responses, o
// histórico de um para o outro, o esforço, e o que tirar do pedido quando um modelo recusa um pedaço dele.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ReadableStream } = require('node:stream/web');
const F = require('../src/providers/formatos');
const { converterTools } = require('../src/providers/llamacpp');
const { trabalhado } = require('./trabalho');

/** Uma resposta SSE em pedaços de `corte` bytes (o corte cai no meio das linhas e dos acentos, como na rede). */
function sse(eventos, corte = 7) {
  const bytes = new TextEncoder().encode(eventos.map((e) => (typeof e === 'string' ? e : `data: ${JSON.stringify(e)}\n\n`)).join(''));
  let i = 0;
  return new Response(new ReadableStream({ pull(c) { if (i >= bytes.length) c.close(); else { c.enqueue(bytes.subarray(i, i + corte)); i += corte; } } }));
}
const lerResponses = async (eventos, corte) => {
  const mostrado = [];
  const l = F.criarLeitorResponses({ aoTexto: (t) => mostrado.push(t) });
  await F.lerSse(sse(eventos, corte), l.tratar);
  return { ...l.estado, mostrado: mostrado.join('') };
};

test('o fluxo é lido em qualquer corte, ignora o que não é um evento, para quando pedem e tem um teto', async () => {
  for (const corte of [1, 2, 5, 64, 9999]) {
    const vistos = [];
    await F.lerSse(sse([': comentário\n', 'event: x\n', { a: 'maçã 🍎' }, 'data: [DONE]\n\n', 'data: {quebrado\n\n', 'data: 7\r\n\r\n', 'data: {"b":2}'], corte), (o) => { vistos.push(o); });
    assert.deepEqual(vistos, [{ a: 'maçã 🍎' }, { b: 2 }], `corte de ${corte}`);
  }
  const ate = [];
  let batidas = 0;
  await F.lerSse(sse([{ n: 1 }, { n: 2 }, { n: 3 }], 9999), (o) => { ate.push(o.n); return o.n < 2; }, { reiniciar: () => { batidas++; } });
  assert.deepEqual(ate, [1, 2]);
  assert.ok(batidas >= 1, 'cada pedaço reinicia o prazo');
  await assert.rejects(F.lerSse(sse([{ x: 'a'.repeat(500) }], 100), () => {}, { max: 200 }), /passou de 64 MB/);
});

test('o leitor do Chat Completions junta o texto, as chamadas em pedaços, o raciocínio, o uso e quem respondeu', async () => {
  const mostrado = [];
  const l = F.criarLeitorChat({ aoTexto: (t) => mostrado.push(t) });
  await F.lerSse(sse([
    { model: 'openai/gpt-6.2-sol', choices: [{ delta: { role: 'assistant', content: null, reasoning_content: 'pensando' } }] },
    { choices: [{ delta: { content: 'O' } }] }, { choices: [{ delta: { content: 'i' } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_', arguments: '{"pa' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'file', arguments: 'th":"a"}' } }, { index: 1, id: 'c2', function: { name: 'list_dir', arguments: { path: '.' } } }] } }] },
    { choices: [{ delta: {}, finish_reason: 'tool_calls' }] }, { choices: [], usage: { prompt_tokens: 10, completion_tokens: 3 } },
  ]), l.tratar);
  assert.deepEqual(l.estado, {
    texto: 'Oi', raciocinio: 'pensando', usage: { prompt_tokens: 10, completion_tokens: 3 }, parada: 'tool_calls', modelo: 'openai/gpt-6.2-sol',
    calls: [{ id: 'c1', name: 'read_file', args: '{"path":"a"}' }, { id: 'c2', name: 'list_dir', args: '{"path":"."}' }],
  });
  assert.equal(mostrado.join(''), 'Oi');
  assert.throws(() => F.criarLeitorChat({ criarErro: (s, d) => new Error(`${s} ${d.error.message}`) }).tratar({ error: { code: 429, message: 'devagar' } }), /429 devagar/);
  for (const x of [{ choices: 7 }, { choices: [null] }, { choices: [{ delta: { tool_calls: {} } }] }, { choices: [{ delta: { content: { toString: 1 } } }] }]) F.criarLeitorChat().tratar(x);
});

test('o leitor do Responses: o texto aos pedaços, o raciocínio cifrado, as chamadas, a fase, o uso e o fim', async () => {
  const eventos = [
    { type: 'response.created', response: { model: 'gpt-6.2-sol-2026-09-01' } },
    { type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'Q2lmcmFkbw', status: 'completed', content: ['fora'] } },
    { type: 'response.output_text.delta', item_id: 'm1', delta: 'Vou ' }, { type: 'response.output_text.delta', item_id: 'm1', delta: 'olhar.' },
    { type: 'response.output_item.done', item: { type: 'message', id: 'm1', role: 'assistant', phase: 'commentary', content: [{ type: 'output_text', text: 'Vou olhar.' }] } },
    { type: 'response.output_item.done', item: { type: 'function_call', id: 'fc_1', call_id: 'c1', name: 'read_file', arguments: '{"path":"a"}', status: 'completed' } },
    { type: 'response.completed', response: { model: 'gpt-6.2-sol-2026-09-01', output: [{ type: 'message', id: 'm1', content: [{ type: 'output_text', text: 'Vou olhar.' }] }], usage: { input_tokens: 50, input_tokens_details: { cached_tokens: 40 }, output_tokens: 9, output_tokens_details: { reasoning_tokens: 5 }, total_tokens: 59 } } },
    { type: 'response.output_text.delta', delta: 'depois do fim, nada vale' },
  ];
  for (const corte of [3, 50, 9999]) {
    const e = await lerResponses(eventos, corte);
    assert.equal(e.texto, 'Vou olhar.');
    assert.equal(e.mostrado, 'Vou olhar.');
    assert.equal(e.fim, 'completed');
    assert.equal(e.modelo, 'gpt-6.2-sol-2026-09-01');
    assert.deepEqual(e.partes, [
      { raciocinio: { type: 'reasoning', summary: [], encrypted_content: 'Q2lmcmFkbw', id: 'rs_1' } }, { texto: 'Vou olhar.', fase: 'commentary' },
      { chamada: { id: 'c1', name: 'read_file', args: '{"path":"a"}', cortada: false } },
    ]);
    assert.deepEqual(F.usoDoResponses(e.uso), { promptTokenCount: 50, candidatesTokenCount: 9, totalTokenCount: 59, cachedContentTokenCount: 40, thoughtsTokenCount: 5 });
  }
});

test('o Responses inteiro de uma vez, duas mensagens na mesma resposta, a recusa, a queda e os erros', async () => {
  const inteiro = F.criarLeitorResponses();
  inteiro.inteira({ status: 'completed', output: [{ type: 'message', id: 'm', content: [{ type: 'output_text', text: 'Oi' }] }], usage: { input_tokens: 1, output_tokens: 1 } });
  assert.deepEqual([inteiro.estado.texto, inteiro.estado.fim, inteiro.estado.partes], ['Oi', 'completed', [{ texto: 'Oi', fase: '' }]]);
  const duas = await lerResponses([
    { type: 'response.output_text.delta', item_id: 'a', delta: 'Um' }, { type: 'response.output_item.done', item: { type: 'message', id: 'a', phase: 'commentary', content: [{ text: 'Um' }] } },
    { type: 'response.output_text.delta', item_id: 'b', delta: 'Dois' }, { type: 'response.output_item.done', item: { type: 'message', id: 'b', phase: 'final_answer', content: [{ text: 'Dois' }] } }, { type: 'response.completed', response: {} },
  ]);
  assert.equal(duas.mostrado, 'Um\n\nDois');
  assert.deepEqual(duas.partes.map((p) => p.fase), ['commentary', 'final_answer']);
  assert.equal((await lerResponses([{ type: 'response.refusal.delta', delta: 'Não posso' }, { type: 'response.completed' }])).texto, 'Não posso');
  assert.equal((await lerResponses([{ type: 'response.output_text.delta', delta: 'pela meta' }])).fim, '', 'sem o fim anunciado, a conexão caiu');
  const cortada = await lerResponses([{ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c', name: 'write_file', arguments: '{"content":"pela me', status: 'incomplete' } }, { type: 'response.incomplete', response: { incomplete_details: { reason: 'max_output_tokens' } } }]);
  assert.equal(cortada.partes[0].chamada.cortada, true);
  assert.deepEqual([cortada.fim, cortada.motivo], ['incomplete', 'max_output_tokens']);
  assert.deepEqual((await lerResponses([{ type: 'response.failed', response: { error: { code: 'rate_limit_exceeded', message: 'devagar' } } }])).erro, { codigo: 'rate_limit_exceeded', mensagem: 'devagar' });
  assert.deepEqual((await lerResponses([{ type: 'error', code: 'server_error', message: 'caiu' }])).erro, { codigo: 'server_error', mensagem: 'caiu' });
  // raciocínio sem o texto cifrado não volta (a API não o aceitaria)
  assert.deepEqual((await lerResponses([{ type: 'response.output_item.done', item: { type: 'reasoning', id: 'r', summary: [] } }, { type: 'response.completed' }])).partes, []);
  for (const x of [{}, { type: 7 }, { type: 'response.output_item.done' }, { type: 'response.output_item.done', item: { type: 'message', content: 7 } }, { type: 'response.output_text.delta', delta: { toString: 1 } }, { type: 'response.completed', response: 7 }]) F.criarLeitorResponses().tratar(x);
});

test('as fontes da pesquisa: só http(s), sem repetir, sem controles no título e no máximo 12', async () => {
  const e = await lerResponses([
    { type: 'response.output_item.done', item: { type: 'search_results', results: [{ id: 1, url: 'https://a.exemplo/x', title: 'Título\u202e\n A' }, { id: 2, url: 'javascript:alert(1)', title: 'não' }, { url: 'https://a.exemplo/x' }, null, { url: 'https://b.exemplo/"onx' }] } },
    { type: 'response.output_item.done', item: { type: 'message', id: 'm', content: [{ type: 'output_text', text: 'Oi', annotations: [{ type: 'url_citation', url: 'http://c.exemplo/1', title: 'C' }] }] } },
    { type: 'response.reasoning.search_results', results: Array.from({ length: 30 }, (_, i) => ({ url: `https://d.exemplo/${i}` })) }, { type: 'response.completed' },
  ]);
  assert.deepEqual(e.fontes.slice(0, 2), [{ numero: 1, url: 'https://a.exemplo/x', titulo: 'Título A' }, { url: 'http://c.exemplo/1', titulo: 'C' }]);
  assert.equal(e.fontes.length, 12);
});

const CONVERSA = [
  { role: 'user', parts: [{ text: 'lê o arquivo a' }] },
  { role: 'model', parts: [{ gpt: { item: { type: 'reasoning', id: 'velho', summary: [], encrypted_content: 'v' } } }, { gpt: { fase: 'commentary' } }, { text: 'Vou ler.' }, { functionCall: { name: 'read_file', args: { path: 'a' }, id: 'c1' } }] },
  { role: 'user', parts: [{ functionResponse: { name: 'read_file', id: 'c1', response: { result: 'conteúdo' } } }] },
  { role: 'model', parts: [{ claude: { bloco: { type: 'thinking' } } }, { text: 'O arquivo diz: conteúdo.' }] },
  { role: 'user', parts: [{ text: 'e o b? olha esta foto' }, { inlineData: { mimeType: 'image/png', data: 'QUJD' } }] },
  { role: 'model', parts: [{ gpt: { item: { type: 'reasoning', id: 'novo', summary: [], encrypted_content: 'n' } } }, { functionCall: { name: 'read_file', args: { path: 'b' }, id: 'c2' } }, { functionCall: { name: 'list_dir', args: {} } }] },
  { role: 'user', parts: [{ functionResponse: { name: 'read_file', id: 'c2', response: { result: '' } } }] },
];

test('a conversa vira os itens do Responses: a fase volta, o raciocínio só o da pergunta em andamento, e toda chamada tem resultado', () => {
  const itens = F.itensDoHistorico(CONVERSA, { id: 'gpt' });
  assert.deepEqual(itens, [
    { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'lê o arquivo a' }] },
    { type: 'message', role: 'assistant', content: 'Vou ler.', phase: 'commentary' },
    { type: 'function_call', call_id: 'c1', name: 'read_file', arguments: '{"path":"a"}' },
    { type: 'function_call_output', call_id: 'c1', output: 'conteúdo' },
    { type: 'message', role: 'assistant', content: 'O arquivo diz: conteúdo.' },
    { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'e o b? olha esta foto' }, { type: 'input_image', image_url: 'data:image/png;base64,QUJD', detail: 'auto' }] },
    { type: 'reasoning', id: 'novo', summary: [], encrypted_content: 'n' },
    { type: 'function_call', call_id: 'c2', name: 'read_file', arguments: '{"path":"b"}' },
    { type: 'function_call', call_id: 'call_1', name: 'list_dir', arguments: '{}' },
    { type: 'function_call_output', call_id: 'c2', output: '(sem saída)' },
    { type: 'function_call_output', call_id: 'call_1', output: F.RESULTADO_FALTANDO },
  ]);
  // para outra empresa: nem o raciocínio nem a fase da OpenAI vão; sem imagens, o aviso
  const outra = F.itensDoHistorico(CONVERSA, { id: 'perplexity', imagens: false, avisoImagem: 'sem fotos aqui' });
  assert.ok(!JSON.stringify(outra).includes('encrypted') && !JSON.stringify(outra).includes('commentary') && !JSON.stringify(outra).includes('base64'));
  assert.match(JSON.stringify(outra), /1 arquivo\(s\) omitido\(s\): sem fotos aqui/);
  assert.ok(!JSON.stringify(F.itensDoHistorico(CONVERSA, { id: 'gpt', raciocinio: false })).includes('encrypted'));
  // a assinatura da chamada (Perplexity) volta na mesma chamada
  const assinada = F.itensDoHistorico([{ role: 'user', parts: [{ text: 'x' }] }, { role: 'model', parts: [{ perplexity: { chamada: 'c', assinatura: 'zz' } }, { functionCall: { name: 'f', args: {}, id: 'c' } }] }], { id: 'perplexity' });
  assert.equal(assinada[1].thought_signature, 'zz');
  // um resultado sem a chamada (conversa cortada) não vai, e um histórico estragado não quebra
  assert.deepEqual(F.itensDoHistorico([{ role: 'user', parts: [{ functionResponse: { name: 'f', response: {} } }] }]), []);
  assert.deepEqual(F.itensDoHistorico([null, 7, { role: 'model' }, { role: 'user', parts: 'x' }, { role: 'model', parts: [null, { text: 7 }] }]), []);
  assert.deepEqual(F.itensDoHistorico(null), []);
});

test('a conversa grande demais perde o começo numa mensagem da pessoa, nunca no meio de uma ferramenta', () => {
  const longa = [];
  for (let i = 0; i < 20; i++) longa.push({ role: 'user', parts: [{ text: `pergunta ${i} ${'x'.repeat(200)}` }] }, { role: 'model', parts: [{ functionCall: { name: 'f', args: {}, id: `c${i}` } }] }, { role: 'user', parts: [{ functionResponse: { name: 'f', id: `c${i}`, response: { result: 'ok' } } }] }, { role: 'model', parts: [{ text: `resposta ${i}` }] });
  const itens = F.itensDoHistorico(longa);
  const cortados = F.cortarItens(itens, 2000);
  assert.ok(JSON.stringify(cortados).length < 2300);
  assert.match(JSON.stringify(cortados[0]), /parte antiga da conversa foi omitida/);
  assert.equal(cortados[1].role, 'user');
  assert.deepEqual(cortados[cortados.length - 1], itens[itens.length - 1]);
  const abertas = new Set();
  for (const x of cortados) { if (x.type === 'function_call') abertas.add(x.call_id); if (x.type === 'function_call_output') assert.ok(abertas.has(x.call_id)); }
  assert.equal(F.cortarItens(itens, 1e9), itens);
  assert.equal(F.cortarItens([{ role: 'user', content: 'x'.repeat(100) }], 10).length, 1, 'uma pergunta só, mesmo grande, vai inteira');
});

test('as ferramentas no jeito do Responses, e a conversa delas em texto para quem não as aceita', () => {
  const [f] = F.ferramentasDoResponses(converterTools([{ name: 'read_file', description: 'Lê', parameters: { type: 'OBJECT', properties: { path: { type: 'STRING' } } } }]));
  assert.deepEqual(f, { type: 'function', name: 'read_file', description: 'Lê', parameters: { type: 'object', properties: { path: { type: 'string' } } }, strict: false });
  const itens = F.semFerramentasNaConversa(F.itensDoHistorico(CONVERSA, { id: 'gpt' }));
  assert.ok(itens.every((x) => x.type === 'message'));
  assert.match(JSON.stringify(itens), /usei a ferramenta read_file.*resultado da ferramenta read_file\]\\\\?\\?nconteúdo/);
  const chat = F.semFerramentasNaConversa([{ role: 'system', content: 's' }, { role: 'assistant', content: null, tool_calls: [{ id: 'c', function: { name: 'f' } }] }, { role: 'tool', tool_call_id: 'c', content: 'r' }, { role: 'user', content: 'e agora?' }]);
  assert.deepEqual(chat, [{ role: 'system', content: 's' }, { role: 'assistant', content: '[usei a ferramenta f]' }, { role: 'user', content: '[resultado da ferramenta f]\nr' }, { role: 'user', content: 'e agora?' }]);
});

const gpt = { id: 'gpt', esforco: 'reasoning_effort', formato: 'responses' };
const grok = { id: 'xai', esforco: 'reasoning_effort', formato: 'openai' };
const deepseek = { id: 'deepseek', esforco: 'thinking', esforcoMaximo: 'max', formato: 'openai' };

test('o esforço: o Ultra pede o máximo do modelo, o simples pede pouco só na primeira rodada, e quem não tem o campo não o recebe', () => {
  assert.equal(F.esforcoDe(gpt, 'gpt-6.2-sol', { modo: 'alto' }), 'xhigh');
  assert.equal(F.esforcoDe(gpt, 'gpt-5.1', { modo: 'alto' }), 'high');
  assert.equal(F.esforcoDe(gpt, 'o3', { modo: 'alto' }), 'high');
  for (const m of ['gpt-4o', 'gpt-4.1', 'gpt-3.5-turbo', 'chatgpt-4o-latest', 'gpt-5-chat-latest', 'ft:gpt-4o-mini:conta']) assert.equal(F.esforcoDe(gpt, m, { modo: 'alto' }), '', m);
  assert.equal(F.esforcoDe(grok, 'grok-4.7', { modo: 'alto' }), 'xhigh');
  assert.equal(F.esforcoDe(grok, 'grok-4.20-0309', { modo: 'alto' }), '');
  assert.equal(F.esforcoDe(deepseek, 'deepseek-v4-pro', { modo: 'alto' }), 'max');
  assert.equal(F.esforcoDe(gpt, 'gpt-6.2-sol', { modo: 'auto', nivel: 'simples' }), 'low');
  assert.equal(F.esforcoDe(gpt, 'gpt-6.2-sol', { modo: 'auto', nivel: 'simples', passo: 1 }), '');
  assert.equal(F.esforcoDe(gpt, 'gpt-6.2-sol', { modo: 'auto', nivel: 'dificil' }), '');
  assert.equal(F.esforcoDe(gpt, 'gpt-6.2-sol', { modo: 'economico', passo: 2 }), 'low');
  assert.equal(F.esforcoDe(gpt, 'gpt-6.2-sol', { modo: 'baixo' }), 'low');
  assert.equal(F.esforcoDe(null, 'x', { modo: 'alto' }), '');
  assert.deepEqual(F.campoDoEsforco(gpt, 'xhigh'), { reasoning: { effort: 'xhigh' } });
  assert.deepEqual(F.campoDoEsforco(grok, 'low'), { reasoning_effort: 'low' });
  assert.deepEqual(F.campoDoEsforco({ esforco: 'reasoning', formato: 'openai' }, 'high'), { reasoning: { effort: 'high' } });
  assert.deepEqual(F.campoDoEsforco(deepseek, 'max'), { thinking: { type: 'enabled' }, reasoning_effort: 'max' });
  assert.deepEqual(F.campoDoEsforco(gpt, ''), {});
});

test('cada recusa tira só o pedaço que o modelo não aceita (com as frases das empresas)', () => {
  const p = { formato: 'openai', temResponses: true, temChat: true, maxTokens: 32000, campoMaxTokens: 'max_tokens', ferramentas: true, imagens: true, esforco: 'xhigh', cifrado: true, fluxo: true, opcoesDeStream: true, temperatura: true, sistema: true, raciocinio: false, faltaRaciocinio: false };
  const casos = [
    ['This is not a chat model and thus not supported in the v1/chat/completions endpoint. Did you mean to use v1/responses?', {}, { tipo: 'formato', valor: 'responses' }],
    ['Function tools with reasoning_effort are not supported for gpt-6.1-sol in /v1/chat/completions. Please use /v1/responses instead.', {}, { tipo: 'formato', valor: 'responses' }],
    ['The model gpt-5-search-api is not supported with the Responses API.', { formato: 'responses' }, { tipo: 'formato', valor: 'openai' }],
    ["Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.", {}, { tipo: 'campoMaxTokens', valor: 'max_completion_tokens' }],
    ["Unrecognized request argument supplied: max_completion_tokens", { campoMaxTokens: 'max_completion_tokens' }, { tipo: 'campoMaxTokens', valor: 'max_tokens' }],
    ['max_tokens is too large: 32000. This model supports at most 16384 completion tokens, whereas you provided 32000.', {}, { tipo: 'maxTokens', valor: 16384 }],
    ['`max_tokens` must be less than or equal to `8,192`', {}, { tipo: 'maxTokens', valor: 8192 }],
    ['Invalid max_output_tokens value', {}, { tipo: 'maxTokens', valor: 8000 }],
    ['The reasoning_content in the thinking mode must be passed back to the API.', { raciocinio: true, faltaRaciocinio: true }, { tipo: 'preencherRaciocinio' }],
    ['reasoning_content is not a supported field', { raciocinio: true }, { tipo: 'semRaciocinio' }],
    ['unknown field reasoning_content', { raciocinio: true, faltaRaciocinio: true }, { tipo: 'semRaciocinio' }],
    ['Encrypted content is not supported with this model.', {}, { tipo: 'semCifrado' }],
    ["Unknown parameter: 'stream_options'", {}, { tipo: 'semOpcoesDeStream' }],
    ["Unsupported value: 'xhigh' is not supported with this model. Supported values are: 'low', 'medium', and 'high'. (reasoning_effort)", {}, { tipo: 'esforco', de: 'xhigh', valor: 'high' }],
    ["Invalid value for reasoning.effort: 'low'. Supported values are: 'medium', 'high'.", { esforco: 'low' }, { tipo: 'esforco', de: 'low', valor: 'medium' }],
    ["`reasoning_effort` 'xhigh' is not a valid level", {}, { tipo: 'esforco', de: 'xhigh', valor: 'high' }],
    ["Unsupported parameter: 'reasoning.effort' is not supported with this model.", {}, { tipo: 'semEsforco' }],
    ["Unsupported value: 'temperature' does not support 0.2 with this model.", { esforco: '' }, { tipo: 'semTemperatura' }],
    ['Your organization must be verified to stream this model.', { esforco: '' }, { tipo: 'semFluxo' }],
    ['No endpoints found that support tool use.', { esforco: '' }, { tipo: 'semFerramentas' }],
    ['registry.ollama.ai/library/gemma3 does not support tools', { esforco: '' }, { tipo: 'semFerramentas' }],
    ['No endpoints found that support image input', { esforco: '' }, { tipo: 'semImagens' }],
    ['gpt-oss-120b is not a multimodal model', { esforco: '' }, { tipo: 'semImagens' }],
    ["Developer instruction is not enabled for models/gemma-3-27b-it: role 'system' not supported", { esforco: '' }, { tipo: 'sistemaNaPergunta' }],
    ["This model's maximum context length is 8192 tokens. However, your messages resulted in 14000 tokens (2000 in the messages, 12000 in the functions).", { esforco: '' }, { tipo: 'semFerramentas', porTamanho: true }],
  ];
  for (const [mensagem, mais, esperado] of casos) for (const status of [400, 422]) assert.deepEqual(F.ajusteDoPedido({ status, mensagem }, { ...p, ...mais }), esperado, mensagem);
  // a chave, a cota, o serviço caído e o que não é sobre o formato sobem como erro
  for (const status of [401, 402, 403, 429, 500, 503]) assert.equal(F.ajusteDoPedido({ status, mensagem: 'tools are not supported' }, p), null, String(status));
  for (const mensagem of ['', 'O modelo não existe', 'Invalid request', { toString: 1 }, null]) assert.equal(F.ajusteDoPedido({ status: 400, mensagem }, p), null, String(JSON.stringify(mensagem)));
  // o que já saiu do pedido não é tirado de novo (senão o laço não terminaria)
  assert.equal(F.ajusteDoPedido({ status: 400, mensagem: 'tools are not supported' }, { ...p, ferramentas: false }), null);
  assert.equal(F.ajusteDoPedido({ status: 400, mensagem: 'use v1/responses' }, { ...p, formato: 'responses', temChat: false, ferramentas: false }), null);
  const antes = trabalhado();
  F.ajusteDoPedido({ status: 400, mensagem: `not ${'be '.repeat(3000)}${'role '.repeat(3000)}` }, p);
  assert.ok(trabalhado() - antes < 500);
});

test('o ajuste aplicado: um pedido novo, o esforço trocado só no valor recusado, e o aviso só do que muda para a pessoa', () => {
  const p = Object.freeze({ maxTokens: 9 });
  const casos = [['formato', { valor: 'responses' }, { formato: 'responses' }], ['maxTokens', { valor: 5 }, { maxTokens: 5 }], ['semRaciocinio', {}, { devolverRaciocinio: false }], ['semFerramentas', {}, { semFerramentas: true }], ['nada disso', {}, {}]];
  for (const [tipo, mais, esperado] of casos) assert.deepEqual(F.ajustar(p, { tipo, ...mais }), { ...p, ...esperado }, tipo);
  let q = F.ajustar(p, { tipo: 'esforco', de: 'max', valor: 'xhigh' });
  q = F.ajustar(q, { tipo: 'esforco', de: 'xhigh', valor: 'high' });
  assert.equal(F.esforcoAceito('max', q), 'high');
  assert.equal(F.esforcoAceito('low', q), 'low', 'o "pouco" do pedido simples continua');
  assert.equal(F.esforcoAceito('low', F.ajustar(q, { tipo: 'esforco', de: 'low', valor: '' })), '');
  assert.equal(F.esforcoAceito('low', { semEsforco: true }), '');
  assert.equal(F.esforcoAceito('low', { trocaDeEsforco: { low: 'medium', medium: 'low' } }).length > 0, true, 'uma volta não trava');
  assert.match(F.avisoDoAjuste({ tipo: 'semFerramentas' }, 'Sonar'), /^O Sonar não usa ferramentas/);
  assert.match(F.avisoDoAjuste({ tipo: 'semFerramentas', porTamanho: true }, 'GPT-4'), /pouco texto por vez/);
  assert.match(F.avisoDoAjuste({ tipo: 'semImagens' }, 'X'), /não vê imagens/);
  assert.equal(F.avisoDoAjuste({ tipo: 'maxTokens', valor: 1 }, 'X'), '');
});

test('as instruções vão dentro da primeira pergunta quando o modelo não aceita a mensagem de sistema', () => {
  assert.deepEqual(F.comSistemaNaPergunta([{ role: 'system', content: 'S' }, { role: 'user', content: 'P' }, { role: 'user', content: 'Q' }]).map((m) => m.role), ['user', 'user']);
  assert.match(F.comSistemaNaPergunta([{ role: 'system', content: 'S' }, { role: 'user', content: 'P' }])[0].content, /^Instruções para esta conversa:\nS\n\n---\n\nP$/);
  assert.equal(F.comSistemaNaPergunta([{ role: 'system', content: 'S' }, { role: 'user', content: [{ type: 'image_url' }] }])[0].content.length, 2);
  assert.deepEqual(F.comSistemaNaPergunta([{ role: 'user', content: 'P' }]), [{ role: 'user', content: 'P' }]);
  assert.equal(F.comSistemaNaPergunta([{ role: 'system', content: 'S' }]).length, 1);
});
