'use strict';
// v0.107.0: todos os modelos de resposta para escolher (src/site/publico/modelos-nucleo.js): ler a lista de cada empresa,
// quem responde texto, o nome para a pessoa, a ordem, as marcas, a busca e a escolha guardada.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const M = require('../src/site/publico/modelos-nucleo');
const { trabalhado } = require('./trabalho');

const nomes = (ia, lista) => M.arrumar(ia, lista).map((x) => x.id);

test('o mesmo arquivo serve a página e o Node', () => {
  const janela = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'modelos-nucleo.js'), 'utf8'), { self: janela });
  assert.deepEqual(Object.keys(janela.GeminiModelos), Object.keys(M));
});

test('a lista de cada empresa, cada uma do seu jeito, vira um formato só', () => {
  const casos = [
    // o Gemini
    [{ name: 'models/gemini-3.6-flash', displayName: 'Gemini 3.6 Flash', inputTokenLimit: 1048576, supportedGenerationMethods: ['generateContent', 'countTokens'] },
      { id: 'gemini-3.6-flash', exibir: 'Gemini 3.6 Flash', contexto: 1048576, conversa: null }],
    [{ name: 'models/gemini-embedding-2', supportedGenerationMethods: ['embedContent'] }, { id: 'gemini-embedding-2', conversa: false }],
    // a Anthropic
    [{ type: 'model', id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5', created_at: '2026-08-20T00:00:00Z' }, { id: 'claude-opus-5-5', exibir: 'Claude Opus 5.5', criado: Date.UTC(2026, 7, 20) / 1000 }],
    // o OpenRouter
    [{ id: 'z-ai/glm-5.3:free', name: 'Z.ai: GLM 5.3 (free)', created: 1790000000, context_length: 1000000, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools', 'temperature'], architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } },
      { id: 'z-ai/glm-5.3:free', exibir: 'Z.ai: GLM 5.3 (free)', criado: 1790000000, contexto: 1000000, gratis: true, ferramentas: true, conversa: true, entradas: ['text', 'image'] }],
    [{ id: 'x/pinta', architecture: { output_modalities: ['image', 'text'] } }, { conversa: false }],
    // a Mistral, a Fireworks (nome de recurso, milissegundos em texto não), a Together e o GitHub
    [{ id: 'mistral-ocr-latest', capabilities: { completion_chat: false, function_calling: false }, max_context_length: 32768 }, { conversa: false, ferramentas: false, contexto: 32768 }],
    [{ name: 'accounts/fireworks/models/glm-5p3', supports_chat: true, supports_image_input: false }, { id: 'accounts/fireworks/models/glm-5p3', conversa: true }],
    [{ id: 'black-forest-labs/FLUX.2-pro', type: 'image', created: 0 }, { conversa: false, criado: 0 }],
    [{ id: 'openai/gpt-5', supported_input_modalities: ['text', 'image'], supported_output_modalities: ['text'] }, { conversa: true }],
  ];
  for (const [bruto, esperado] of casos) {
    const lido = M.ler(bruto);
    for (const [k, v] of Object.entries(esperado)) assert.deepEqual(lido[k], v, `${lido.id}: ${k}`);
    assert.equal(M.ler(lido), lido, 'ler de novo o que já foi lido não perde nada');
  }
});

test('valores hostis da lista nunca quebram nem viram um modelo', () => {
  const veneno = { toString: 1, valueOf: 2 };
  for (const x of [null, undefined, 7, '', ' ', 'nome com espaço', '-x', 'a\nb', [], {}, veneno, { id: veneno }, { id: 'a'.repeat(200) }, { name: 7 }, { id: '<b>' }]) assert.equal(M.ler(x), null, String(JSON.stringify(x)));
  const lido = M.ler({ id: 'modelo-1', created: veneno, created_at: veneno, display_name: 'Nome\u202e\u0007 estranho\u200b', context_length: veneno, pricing: veneno, architecture: veneno, capabilities: [], supported_parameters: veneno });
  assert.equal(lido.exibir, 'Nome estranho');
  assert.equal(lido.criado, 0);
  assert.equal(lido.contexto, 0);
  // um objeto que só diz que já foi lido não pula a conferência
  assert.deepEqual(M.arrumar('gpt', [{ lido: true, id: 'a b' }, { __proto__: { id: 'herdado-1' } }]), []);
  assert.deepEqual(M.arrumar('gpt', 'gpt-5'), []);
});

test('só entra quem responde texto: nada de imagem, voz, vídeo, busca por semelhança, moderação ou tempo real', () => {
  const sim = [
    'gpt-6.2-sol', 'gpt-4o-mini', 'o3', 'chatgpt-4o-latest', 'gpt-5-search-api', 'claude-opus-5-5', 'claude-haiku-4-5-20251001', 'deepseek-v4-pro', 'grok-4.7', 'mistral-large-latest',
    'codestral-2508', 'qwen/qwen3.8-27b', 'meta-llama/Llama-4-Maverick-17B-128E-Instruct', 'openai/gpt-oss-120b', 'kimi-k3', 'glm-5.3-flash', 'sabia-4', 'command-a-plus-05-2026', 'openrouter/auto', 'ft:gpt-4o-mini-2024-07-18:conta::abc',
  ];
  const nao = [
    'gpt-image-1', 'dall-e-3', 'whisper-1', 'gpt-4o-transcribe', 'gpt-4o-mini-tts', 'gpt-realtime', 'gpt-4o-audio-preview', 'text-embedding-3-small', 'omni-moderation-latest', 'sora-2',
    'mistral-ocr-latest', 'voxtral-mini-transcribe-2507', 'grok-imagine-image', 'meta-llama/llama-guard-4-12b', 'openai/gpt-oss-safeguard-20b', 'wan-t2v-plus', 'qwen3-embedding-8b', 'jina-reranker-v3', 'o3-deep-research', 'kokoro-82m',
  ];
  for (const n of sim) assert.equal(M.responde(n), true, n);
  for (const n of nao) assert.equal(M.responde(n), false, n);
  // o que a empresa diz vale mais que o nome, menos para os que nunca conversam
  assert.equal(M.responde({ id: 'voice-chat-1', capabilities: { completion_chat: true } }), true);
  assert.equal(M.responde({ id: 'texto-1', architecture: { output_modalities: ['image'] } }), false);
  assert.equal(M.responde({ id: 'llama-guard-9', architecture: { output_modalities: ['text'] } }), false);
  // no Gemini: os que conversam (os Gemma e o LearnLM também), nunca imagem, voz ao vivo nem o Omni de vídeo
  const doGemini = ['gemini-3.6-flash', 'gemini-4-argon', 'gemma-4-31b-it', 'learnlm-2.0-flash', 'gemini-flash-latest'];
  for (const n of doGemini) assert.equal(M.responde(n, 'gemini'), true, n);
  for (const n of ['gemini-3-pro-image', 'gemini-nano-banana-3', 'gemini-omni-1.2-flash', 'gemini-2.5-flash-preview-tts', 'gemini-3-flash-live', 'veo-3', 'imagen-4', 'aqa', 'text-bison-001']) assert.equal(M.responde(n, 'gemini'), false, n);
});

test('o nome para a pessoa sai do id, e o que a empresa escreveu vale quando existe', () => {
  const casos = {
    'gemini-3.6-flash-lite': 'Gemini 3.6 Flash-Lite', 'gemini-3.1-pro-preview': 'Gemini 3.1 Pro (prévia)', 'gemini-flash-latest': 'Gemini Flash (sempre o mais novo)', 'gemma-4-31b-it': 'Gemma 4 31B',
    'gpt-6.2-sol': 'GPT-6.2 Sol', 'gpt-4o-2024-08-06': 'GPT-4o (06/08/2024)', 'openai/gpt-oss-120b': 'GPT-OSS 120B', 'gpt-5-search-api': 'GPT-5 Search API', o3: 'o3',
    'claude-opus-4-5-20251101': 'Claude Opus 4.5 (01/11/2025)', 'deepseek-v4-pro': 'DeepSeek V4 Pro', 'kimi-k3.1-pro': 'Kimi K3.1 Pro', 'glm-5.3': 'GLM 5.3', 'sabia-4': 'Sabiá 4',
    'command-a-plus-05-2026': 'Command A Plus (05/2026)', 'ministral-3-14b': 'Ministral 3 14B', 'qwen/qwen3.8-27b:free': 'Qwen3.8 27B',
  };
  for (const [id, nome] of Object.entries(casos)) assert.equal(M.nomeLegivel(id), nome, id);
  assert.equal(M.nomeLegivel('claude-opus-5-5', 'Claude Opus 5.5'), 'Claude Opus 5.5');
  assert.equal(M.nomeLegivel('gpt-5', 'GPT-5'), 'GPT-5', 'o nome igual ao id não conta');
  assert.equal(M.nomeLegivel('x-1', 'a\u202eb\nc'), 'a b c');
  assert.equal(M.nomeLegivel('constructor-1'), 'Constructor 1');
  assert.equal(M.nomeLegivel('constructor'), 'Constructor');
});

test('a ordem: o mais novo primeiro, a versão com data depois da sem data, a prévia depois da estável', () => {
  assert.deepEqual(nomes('gemini', ['gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-3.6-pro', 'gemini-3.6-flash-lite', 'gemini-3.10-pro', 'gemini-3.6-pro-preview'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] }))),
    ['gemini-3.10-pro', 'gemini-3.6-pro', 'gemini-3.6-flash', 'gemini-3.6-flash-lite', 'gemini-3.6-pro-preview', 'gemini-2.5-flash']);
  assert.deepEqual(nomes('xai', ['grok-4.20', 'grok-4.3', 'grok-4.7', 'grok-4']), ['grok-4.7', 'grok-4.3', 'grok-4.20', 'grok-4'], 'a 4.20 veio antes da 4.3');
  // com a data de cada um, a data manda
  assert.deepEqual(nomes('claude', [{ id: 'claude-sonnet-5', created_at: '2026-05-01T00:00:00Z' }, { id: 'claude-haiku-5-5', created_at: '2026-10-01T00:00:00Z' }, { id: 'claude-opus-5-5', created_at: '2026-08-01T00:00:00Z' }]),
    ['claude-haiku-5-5', 'claude-opus-5-5', 'claude-sonnet-5']);
  // a mesma data em todos não ordena nada
  assert.deepEqual(nomes('groq', ['llama-3.3-70b', 'llama-4-70b'].map((id) => ({ id, created: 5 }))), ['llama-4-70b', 'llama-3.3-70b']);
  const gpt = M.arrumar('gpt', ['gpt-4o-2024-08-06', 'gpt-4o', 'gpt-4-0613']);
  assert.deepEqual(gpt.map((x) => [x.id, Boolean(x.datado)]), [['gpt-4o', false], ['gpt-4-0613', false], ['gpt-4o-2024-08-06', true]], 'só vira "com data" quando o sem data também está na lista');
  assert.deepEqual(nomes('gpt', ['gpt-5', 'gpt-5', { id: 'gpt-5' }]), ['gpt-5'], 'sem repetir');
});

test('as marcas e o que a tela precisa de cada modelo', () => {
  assert.deepEqual(M.marcas('gemini-3.6-pro'), ['mais forte']);
  assert.deepEqual(M.marcas('gemini-3.6-flash-preview'), ['rápido', 'prévia']);
  assert.deepEqual(M.marcas('qwen/qwen3:free'), ['grátis']);
  assert.deepEqual(M.marcas('gemini-1'), [], '"mini" dentro de "gemini" não é a marca');
  assert.deepEqual(M.arrumar('openrouter', [{ id: 'a/b-1', name: 'A: B 1', context_length: 8192, supported_parameters: ['temperature'] }]), [{ id: 'a/b-1', nome: 'A: B 1', marcas: [], contexto: 8192, semFerramentas: true }]);
});

test('a busca: todas as palavras, sem acento, no nome, no id ou nas marcas', () => {
  const lista = M.arrumar('openrouter', ['google/gemini-3.6-flash', 'anthropic/claude-opus-5.5', 'maritaca/sabia-4', { id: 'z-ai/glm-5.3:free' }]);
  const achar = (t) => M.procurar(lista, t).map((x) => x.id);
  assert.deepEqual(achar('opus claude'), ['anthropic/claude-opus-5.5']);
  assert.deepEqual(achar('SABIÁ'), ['maritaca/sabia-4']);
  assert.deepEqual(achar('gratis'), ['z-ai/glm-5.3:free']);
  assert.deepEqual(achar('rapido gemini'), ['google/gemini-3.6-flash']);
  assert.deepEqual(achar('nada disso'), []);
  assert.equal(achar('  ').length, 4);
  assert.deepEqual(M.procurar(null, 'x'), []);
});

test('a busca com o nome de quem oferece: só o nome mostra todos os dela; com mais uma palavra, os dela que têm a palavra', () => {
  const lista = M.arrumar('gpt', ['gpt-5.2', 'gpt-5.2-mini', 'o3']);
  const dono = ['GPT', 'OpenAI', 'gpt'];
  const achar = (t, nomes = dono) => M.procurar(lista, t, nomes).map((x) => x.id).sort();
  assert.deepEqual(achar('openai'), ['gpt-5.2', 'gpt-5.2-mini', 'o3'], 'o o3 não tem "openai" no nome, mas é dela');
  assert.deepEqual(achar('OpenAI mini'), ['gpt-5.2-mini']);
  assert.deepEqual(achar('gpt'), ['gpt-5.2', 'gpt-5.2-mini', 'o3']);
  assert.deepEqual(achar('claude'), [], 'o nome de outra não traz nada daqui');
  assert.deepEqual(achar('claude mini'), [], 'uma palavra que não é daqui não some da busca');
  assert.deepEqual(achar('mini', null), ['gpt-5.2-mini']);
  assert.deepEqual(M.procurar(lista, { toString: 1 }, [{ toString: 1 }]).length, 3);
});

test('o que o modelo recusou sai do pedido: só com um 400 que diz isso, e só o que o pedido tinha', () => {
  const corpo = {
    systemInstruction: { parts: [{ text: 'Seja breve.' }] }, tools: [{ functionDeclarations: [] }],
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: 'AA' } }, { inlineData: { mimeType: 'audio/ogg', data: 'BB' } }, { text: 'oi' }] }],
  };
  const erro = (mensagem, status = 400) => ({ status, mensagem });
  const casos = [
    ['Developer instruction is not enabled for models/gemma-3-27b-it', 'sistema'], ['System instruction is not supported by this model', 'sistema'],
    ['Function calling is not enabled for models/gemma-3-27b-it', 'ferramentas'], ['Tool use is not supported', 'ferramentas'],
    ['Image input modality is not enabled for models/gemma-3-1b-it', 'imagens'], ['Audio input modality is not enabled for models/x', 'audios'],
    // nada disto diz o que o modelo não aceita: o erro sobe como veio
    ['API key not valid. Please pass a valid API key.', ''], ['Invalid value at contents[0]', ''], ['The model is overloaded', ''], ['', ''],
  ];
  for (const [m, esperado] of casos) assert.equal(M.consertoDoPedido(erro(m), corpo), esperado, m);
  // o mesmo texto com outro status, ou num pedido que não tinha aquilo, não conserta nada (e por isso nunca fica em volta)
  for (const s of [401, 403, 429, 500, null]) assert.equal(M.consertoDoPedido(erro('Function calling is not enabled', s), corpo), '', String(s));
  assert.equal(M.consertoDoPedido(erro('Function calling is not enabled'), { contents: [] }), '');
  assert.equal(M.consertoDoPedido(erro('Developer instruction is not enabled'), M.consertar(corpo, 'sistema')), '');
  assert.equal(M.consertoDoPedido(erro('Image input modality is not enabled'), M.consertar(corpo, 'imagens')), '');
  for (const x of [null, undefined, 7, 'texto', {}, { status: { toString: 1 }, mensagem: { toString: 1 } }]) assert.equal(M.consertoDoPedido(x, corpo), '');
  assert.equal(M.consertoDoPedido(erro('Function calling is not enabled'), null), '');
});

test('o pedido consertado: a instrução vai na conversa, as ferramentas viram texto, a foto vira uma nota; o histórico não muda', () => {
  const contents = [
    { role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: 'AA' } }, { text: 'oi' }] },
    { role: 'model', parts: [{ functionCall: { name: 'compras', args: {} } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'compras', response: { resultado: 'Na lista: arroz' } } }] },
  ];
  const corpo = { systemInstruction: { parts: [{ text: 'Seja breve.' }, { text: 'Fale português.' }] }, tools: [{}], toolConfig: {}, contents, generationConfig: { temperature: 1 } };
  const copia = JSON.stringify(corpo);
  const s = M.consertar(corpo, 'sistema');
  assert.equal(s.systemInstruction, undefined);
  assert.match(s.contents[0].parts[0].text, /^\[Instruções para você, válidas na conversa inteira\]\nSeja breve\.\n\nFale português\.\n\[Fim das instruções\./);
  assert.equal(s.contents[0].parts.length, 3, 'na frente da fala da pessoa, sem criar outra');
  assert.equal(s.contents.length, 3);
  // uma conversa que começa pela IA ganha uma fala da pessoa na frente
  assert.deepEqual(M.consertar({ ...corpo, contents: contents.slice(1) }, 'sistema').contents.map((c) => c.role), ['user', 'model', 'user']);
  const f = M.consertar(corpo, 'ferramentas');
  assert.deepEqual([f.tools, f.toolConfig], [undefined, undefined]);
  assert.equal(f.contents[1].parts[0].text, '[usei a ferramenta compras]');
  assert.equal(f.contents[2].parts[0].text, '[resultado de compras: Na lista: arroz]');
  const i = M.consertar(corpo, 'imagens');
  assert.match(i.contents[0].parts[0].text, /uma imagem que este modelo não consegue ver/);
  assert.equal(i.contents[0].parts[1].text, 'oi');
  assert.equal(M.consertar(corpo, 'outra coisa'), corpo);
  assert.equal(JSON.stringify(corpo), copia, 'o pedido de quem chamou fica como estava');
  assert.equal(M.avisoDoConserto('sistema', 'gemma-4-31b-it'), '', 'a instrução na conversa não muda a resposta: sem aviso');
  assert.equal(M.avisoDoConserto('ferramentas', 'gemma-4-31b-it'), 'O Gemma 4 31B não usa ferramentas: ele responde aqui só conversando.');
});

test('a escolha guardada: automático, um modelo do Gemini ou um modelo de outra IA', () => {
  const existe = (id) => ['claude', 'openrouter'].includes(id);
  const casos = [
    ['', { ia: '', modelo: '' }], ['auto', { ia: '', modelo: '' }], ['gemini-3.6-pro', { ia: 'gemini', modelo: 'gemini-3.6-pro' }], ['gemma-4-31b-it', { ia: 'gemini', modelo: 'gemma-4-31b-it' }],
    ['gemini:gemini-3.6-pro', { ia: 'gemini', modelo: 'gemini-3.6-pro' }], ['claude:claude-opus-5-5', { ia: 'claude', modelo: 'claude-opus-5-5' }], ['openrouter:z-ai/glm-5.3:free', { ia: 'openrouter', modelo: 'z-ai/glm-5.3:free' }],
    ['claude:', { ia: 'claude', modelo: '' }], // o de sempre dessa IA
    ['gpt:gpt-5', null], ['gpt:', null], ['gemini:', null], ['claude:a b', null], ['__proto__:x', null], ['gpt-5', null], ['gemini:gpt-5', null], [null, null], [{ toString: 1 }, null],
  ];
  for (const [valor, esperado] of casos) {
    const lida = M.lerEscolha(valor, existe);
    assert.deepEqual(lida, esperado, String(JSON.stringify(valor)));
    if (lida) assert.deepEqual(M.lerEscolha(M.escreverEscolha(lida.ia, lida.modelo), existe), lida, 'ida e volta');
  }
});

test('uma lista enorme e nomes feitos para travar terminam rápido', () => {
  const antes = trabalhado();
  const lista = Array.from({ length: 6000 }, (_, i) => ({ id: `empresa/modelo-${i % 90}.${i % 60}-${'a-1'.repeat(20)}-${i}`.slice(0, 128), created: i }));
  assert.equal(M.arrumar('openrouter', lista).length, M.MAX_ITENS);
  for (const n of ['-1'.repeat(60), '1.1'.repeat(40), 'a'.repeat(128), `x${'-latest'.repeat(18)}`, `x${'-preview'.repeat(15)}`]) { M.nomeLegivel(n); M.versao(n); M.marcas(n); M.responde(n); }
  assert.ok(trabalhado() - antes < 3000, `${trabalhado() - antes} ms`);
});
