'use strict';
// Roteador (src/provider.js): escolha nuvem/local e fallback nos dois sentidos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-provider-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.GEMINI_CODE_RETRY_MS = '0,0';
fs.mkdirSync(path.join(home, '.gemini-code'), { recursive: true });
const cfgPath = path.join(home, '.gemini-code', 'config.json');
const cfg = (extra) => fs.writeFileSync(cfgPath, JSON.stringify({ configVersion: 99, apiKey: 'K', ...extra }));

const { escolher, pedidoPesado, chatWithTools } = require('../src/provider');
const H = (t) => [{ role: 'user', parts: [{ text: t }] }];
const base = { provider: 'hybrid', model: 'nuvem', ollamaModel: 'local', apiKey: 'K' };

test('escolha explícita manda: @local, @cloud, ollama:X, nome de modelo', () => {
  assert.equal(escolher({ cfg: base, modelName: '@local', history: [] }).provider, 'llamacpp');
  assert.equal(escolher({ cfg: base, modelName: '@cloud', history: [] }).provider, 'gemini');
  const o = escolher({ cfg: base, modelName: 'ollama:qwen3:8b', history: [] });
  assert.deepEqual([o.provider, o.model], ['ollama', 'qwen3:8b']);
  assert.equal(escolher({ cfg: base, modelName: 'gemini-x', history: [] }).model, 'gemini-x');
});

test('configuração padrão usa llama.cpp no modo híbrido', () => {
  const { DEFAULT_CONFIG } = require('../src/config');
  assert.equal(DEFAULT_CONFIG.provider, 'hybrid');
  const escolhido = escolher({ cfg: { ...DEFAULT_CONFIG, apiKey: 'K' }, history: H('oi') });
  assert.equal(escolhido.provider, 'llamacpp');
});

test('pergunta livre sem provedor salvo usa o LLM geral local via llama.cpp', async () => {
  fs.writeFileSync(cfgPath, JSON.stringify({ configVersion: 99, apiKey: '' }));
  const originalHost = process.env.OLLAMA_HOST;
  delete process.env.OLLAMA_HOST;
  let request;
  global.fetch = async (url, options) => {
    request = { url: String(url), body: JSON.parse(options.body) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Estrelas de nêutrons são restos densos de estrelas.' } }] }) };
  };
  try {
    const pergunta = 'Explique como se formam as estrelas de nêutrons';
    const resposta = await chatWithTools({ history: H(pergunta), tools: [] });
    assert.match(request.url, /127\.0\.0\.1:8080\/v1\/chat\/completions/);
    assert.equal(request.body.model, 'local-model');
    assert.equal(request.body.messages.at(-1).content, pergunta);
    assert.match(resposta.text(), /restos densos/);
  } finally {
    if (originalHost === undefined) delete process.env.OLLAMA_HOST;
    else process.env.OLLAMA_HOST = originalHost;
  }
});

test('provider gemini/ollama fixos', () => {
  assert.equal(escolher({ cfg: { ...base, provider: 'gemini' }, history: H('oi') }).provider, 'gemini');
  assert.equal(escolher({ cfg: { ...base, provider: 'ollama' }, history: H('refatore tudo') }).provider, 'ollama');
});

test('hybrid: simples vai pro local, pesado pra nuvem', () => {
  assert.equal(escolher({ cfg: base, history: H('lista os arquivos') }).provider, 'llamacpp');
  assert.equal(escolher({ cfg: base, history: H('refatore o módulo de auth') }).provider, 'gemini');
  assert.equal(escolher({ cfg: base, history: H('x'.repeat(700)) }).provider, 'gemini');
});

test('hybrid sem API key: sempre local', () => {
  assert.equal(escolher({ cfg: { ...base, apiKey: '' }, history: H('refatore tudo') }).provider, 'llamacpp');
});

test('a complexidade olha o texto do usuário, não o resultado de ferramenta', () => {
  const h = [
    ...H('lista os arquivos'),
    { role: 'user', parts: [{ functionResponse: { name: 'a', response: { result: 'refatore arquitetura '.repeat(50) } } }] },
  ];
  assert.equal(pedidoPesado(h, base), false);
});

test('hybrid: nuvem cai (sem internet) e volta resposta do local', async () => {
  cfg({ provider: 'hybrid', model: 'nuvem', ollamaModel: 'local' });
  const urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    if (url.includes('googleapis')) throw new TypeError('fetch failed');
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'resposta local' } }] }) };
  };
  const orig = console.error; console.error = () => {};
  try {
    const r = await chatWithTools({ history: H('refatore isso') }); // pesado -> tenta nuvem primeiro
    assert.equal(r.text(), 'resposta local');
  } finally { console.error = orig; }
  assert.ok(urls.some((u) => u.includes('googleapis')));
  assert.ok(urls.some((u) => u.includes('/v1/chat/completions')));
});

test('hybrid: cota Gemini esgotada usa o modelo local sem repetir a chamada à nuvem', async () => {
  cfg({ provider: 'hybrid', model: 'nuvem', ollamaModel: 'local' });
  const urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes('googleapis')) {
      return {
        ok: false, status: 429, statusText: 'Too Many Requests',
        headers: { get: () => null },
        json: async () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message:
          'Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, model: nuvem.' } }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'resposta local sem cota da nuvem' } }] }) };
  };
  const orig = console.error; console.error = () => {};
  try {
    const r = await chatWithTools({ history: H('refatore esse módulo de autenticação') });
    assert.equal(r.text(), 'resposta local sem cota da nuvem');
  } finally { console.error = orig; }
  // v0.84.0: o modo contínuo pode olhar a lista de modelos da chave (um GET), mas o pedido de resposta não se repete
  assert.equal(urls.filter((u) => u.includes('googleapis') && /:(stream)?[gG]enerateContent/.test(u)).length, 1);
  assert.ok(urls.some((u) => u.includes('/v1/chat/completions')));
});

test('hybrid: local desligado e resposta vem da nuvem', async () => {
  cfg({ provider: 'hybrid', model: 'nuvem', ollamaModel: 'local' });
  global.fetch = async (url) => {
    if (url.includes('/v1/chat/completions')) { const e = new TypeError('fetch failed'); e.cause = { code: 'ECONNREFUSED' }; throw e; }
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'resposta nuvem' }] } }] }) };
  };
  const orig = console.error; console.error = () => {};
  try {
    const r = await chatWithTools({ history: H('lista os arquivos') }); // simples -> tenta local primeiro
    assert.equal(r.text(), 'resposta nuvem');
  } finally { console.error = orig; }
});

test('hybrid: cota específica da nuvem cai uma vez para o provedor local', async () => {
  cfg({ provider: 'hybrid', model: 'nuvem', ollamaModel: 'local' });
  const urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes('googleapis')) {
      return {
        ok: false, status: 429, statusText: 'Too Many Requests',
        headers: { get: () => null },
        json: async () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message:
          'Quota exceeded for metric: generate_content_free_tier_requests, limit: 5, model: nuvem.' } }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'resposta local após cota' } }] }) };
  };
  const originalError = console.error; console.error = () => {};
  try {
    const response = await chatWithTools({ history: H('refatore a arquitetura deste projeto') });
    assert.equal(response.text(), 'resposta local após cota');
  } finally { console.error = originalError; }
  assert.equal(urls.filter((url) => url.includes('googleapis')).length, 1);
  assert.equal(urls.filter((url) => url.includes('/v1/chat/completions')).length, 1);
});

test('provider gemini fixo NÃO cai pro local sozinho', async () => {
  cfg({ provider: 'gemini', model: 'nuvem' });
  global.fetch = async () => { throw new TypeError('fetch failed'); };
  const orig = console.error; console.error = () => {};
  try {
    await assert.rejects(() => chatWithTools({ history: H('oi') }));
  } finally { console.error = orig; }
});

test('erro de auth (não recuperável) não troca de lado', async () => {
  cfg({ provider: 'hybrid', model: 'nuvem', ollamaModel: 'local' });
  let chamouLocal = false;
  global.fetch = async (url) => {
    if (url.includes('/v1/chat/completions')) { chamouLocal = true; return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'x' } }] }) }; }
    return { ok: false, status: 403, statusText: 'x', json: async () => ({ error: { message: 'no' } }) };
  };
  await assert.rejects(() => chatWithTools({ history: H('refatore isso') }), /chave recusada/);
  assert.equal(chamouLocal, false);
});

test('v0.104.0: híbrido com o llama.cpp desligado: avisa uma vez, depois vai direto à nuvem; sem chave, sugere a do Gemini', async () => {
  const provider = require('../src/provider');
  const gemini = require('../src/gemini');
  const llamacpp = require('../src/providers/llamacpp');
  const orig = { g: gemini.chatWithTools, l: llamacpp.chatWithTools };
  const chamadas = [];
  const recusa = () => Object.assign(new Error('[llama.cpp] Não consegui conectar a http://127.0.0.1:8080 (ECONNREFUSED).'), { rede: true });
  llamacpp.chatWithTools = async () => { chamadas.push('local'); throw recusa(); };
  gemini.chatWithTools = async () => { chamadas.push('nuvem'); return { text: () => 'ok', functionCalls: () => [] }; };
  try {
    provider._esquecerLocal();
    cfg({ provider: 'hybrid' });
    const avisos = [];
    const pedir = () => provider.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], onAviso: (a) => avisos.push(a) });
    await pedir();
    await pedir();
    await pedir();
    assert.deepEqual(chamadas, ['local', 'nuvem', 'nuvem', 'nuvem'], 'o local desligado só é tentado uma vez');
    assert.equal(avisos.length, 1);
    assert.match(avisos[0], /O modelo local \(llama\.cpp\) não está ligado; respondo pela nuvem/);

    provider._esquecerLocal();
    cfg({ provider: 'hybrid', apiKey: '' });
    await assert.rejects(pedir(), /ECONNREFUSED[\s\S]*Ou use o Gemini: pegue uma chave grátis/);
  } finally {
    gemini.chatWithTools = orig.g; llamacpp.chatWithTools = orig.l;
    provider._esquecerLocal();
  }
});
