'use strict';
// Modelo reserva (fallbackModel) quando o principal fica em 503, e o comando
// "models" (listarModelos).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-fallback-'));
process.env.HOME = home;
process.env.GEMINI_CODE_RETRY_MS = '0,0'; // sem esperar nos testes
fs.mkdirSync(path.join(home, '.gemini-code'), { recursive: true });
const cfgPath = path.join(home, '.gemini-code', 'config.json');
const escreverCfg = (extra) =>
  fs.writeFileSync(cfgPath, JSON.stringify({ apiKey: 'K', model: 'principal', configVersion: 99, ...extra }));

const { chatWithTools, listarModelos, _esquecerTrocas } = require('../src/gemini');
// v0.84.0: cada teste começa sem modelos pausados nem a lista da chave guardada (o modo contínuo lembra os dois)
test.beforeEach(() => _esquecerTrocas());

const ok = (texto) => ({
  ok: true, status: 200, statusText: 'OK',
  json: async () => ({ candidates: [{ content: { parts: [{ text: texto }] } }] }),
});
const erro = (status, message = 'high demand') => ({
  ok: false, status, statusText: 'x',
  json: async () => ({ error: { code: status, status: 'UNAVAILABLE', message } }),
});

test('principal em 503 + fallbackModel definido: usa o reserva', async () => {
  escreverCfg({ fallbackModel: 'reserva' });
  const urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    return url.includes('/principal:') ? erro(503) : ok('veio do reserva');
  };
  const orig = console.error; console.error = () => {};
  try {
    const r = await chatWithTools({ history: [] });
    assert.strictEqual(r.text(), 'veio do reserva');
  } finally { console.error = orig; }
  assert.ok(urls.some((u) => u.includes('/reserva:')));
});

test('sem fallbackModel: o 503 vira erro (não inventa modelo)', async () => {
  escreverCfg({});
  global.fetch = async () => erro(503);
  const orig = console.error; console.error = () => {};
  try {
    await assert.rejects(() => chatWithTools({ history: [] }), /temporário/);
  } finally { console.error = orig; }
});

test('modo contínuo desligado: erro NÃO transitório (404) não aciona o reserva', async () => {
  escreverCfg({ fallbackModel: 'reserva', modoContinuo: false });
  const urls = [];
  global.fetch = async (url) => { urls.push(url); return erro(404, 'not found'); };
  await assert.rejects(() => chatWithTools({ history: [] }), /modelo não encontrado/);
  assert.ok(!urls.some((u) => u.includes('/reserva:')));
});

test('modo contínuo desligado: cota sem modelo identificado não aciona o reserva nem repete a chamada', async () => {
  escreverCfg({ fallbackModel: 'reserva', modoContinuo: false });
  const urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    return {
      ok: false, status: 429, statusText: 'Too Many Requests',
      headers: { get: () => null },
      json: async () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message:
        'Quota exceeded for metric: generate_content_free_tier_requests, limit: 5. Please retry in 8.2s.' } }),
    };
  };
  await assert.rejects(() => chatWithTools({ history: [] }), /aguardar aproximadamente 9 segundo/);
  assert.equal(urls.length, 1, '429 deve parar depois de uma única chamada');
  assert.ok(urls[0].includes('/principal:'), 'usa o modelo Gemini configurado');
  assert.ok(!urls.some((url) => url.includes('/reserva:')), 'cota sem modelo não troca de provedor');
});

test('cota explicitamente atribuída ao modelo principal usa fallback uma única vez', async () => {
  escreverCfg({ fallbackModel: 'reserva' });
  const urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    if (url.includes('/principal:')) {
      return {
        ok: false, status: 429, statusText: 'Too Many Requests',
        headers: { get: () => null },
        json: async () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message:
          'Quota exceeded for metric: generate_content_free_tier_requests, limit: 5, model: principal. Please retry in 8.2s.' } }),
      };
    }
    return ok('resposta do modelo reserva');
  };
  const originalError = console.error; console.error = () => {};
  try {
    const response = await chatWithTools({ history: [] });
    assert.equal(response.text(), 'resposta do modelo reserva');
  } finally { console.error = originalError; }
  assert.equal(urls.length, 2, 'usa somente uma chamada de fallback');
  assert.ok(urls[0].includes('/principal:'));
  assert.ok(urls[1].includes('/reserva:'));
});

test('listarModelos: só gemini com generateContent, ordenado', async () => {
  escreverCfg({});
  global.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({
      models: [
        { name: 'models/gemini-b', displayName: 'B', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
        { name: 'models/imagen-4', supportedGenerationMethods: ['predict'] },
        { name: 'models/gemini-a', displayName: 'A', supportedGenerationMethods: ['generateContent', 'countTokens'] },
      ],
    }),
  });
  const lista = await listarModelos();
  assert.deepStrictEqual(lista.map((m) => m.name), ['gemini-a', 'gemini-b']);
  assert.strictEqual(lista[0].displayName, 'A');
});

test('listarModelos (v0.96.0): segue as páginas da lista (o Nano Banana 3 pode estar na segunda), no máximo 5, e só com um token que cabe', async () => {
  escreverCfg({});
  const urls = [];
  const pagina = (models, nextPageToken) => ({ ok: true, status: 200, json: async () => ({ models, ...(nextPageToken === undefined ? {} : { nextPageToken }) }) });
  let respostas = [
    pagina([{ name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] }], 'pagina-2_tok=='),
    pagina([{ name: 'models/gemini-nano-banana-3', supportedGenerationMethods: ['generateContent'] }]),
  ];
  global.fetch = async (url) => { urls.push(String(url)); return respostas.shift(); };
  assert.deepStrictEqual((await listarModelos()).map((m) => m.name), ['gemini-3.6-flash', 'gemini-nano-banana-3']);
  assert.deepStrictEqual(urls, [
    'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
    'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&pageToken=pagina-2_tok%3D%3D',
  ]);
  // um token que não cabe (outro endereço, espaço) para ali; uma lista que nunca acaba para na quinta página
  urls.length = 0;
  respostas = [pagina([{ name: 'models/gemini-a', supportedGenerationMethods: ['generateContent'] }], '../x&key=1 2')];
  assert.deepStrictEqual((await listarModelos()).map((m) => m.name), ['gemini-a']);
  assert.equal(urls.length, 1);
  urls.length = 0;
  respostas = Array.from({ length: 9 }, (_, i) => pagina([{ name: `models/gemini-${i}`, supportedGenerationMethods: ['generateContent'] }], `p${i + 1}`));
  assert.equal((await listarModelos()).length, 5);
  assert.equal(urls.length, 5);
});

// ---------------------------------------------------------------------------------------------------------------
// v0.84.0: o modo contínuo (ligado por padrão): o mesmo pedido vai para outro modelo quando outro modelo resolve
// ---------------------------------------------------------------------------------------------------------------
const cotaDoDia = (modelo) => ({
  ok: false, status: 429, statusText: 'Too Many Requests',
  headers: { get: () => null },
  json: async () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.',
    details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests',
        quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaDimensions: { location: 'global', model: modelo }, quotaValue: '250' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33s' },
    ] } }),
});
const listaDaChave = (nomes) => ({
  ok: true, status: 200,
  json: async () => ({ models: nomes.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }),
});
const modeloDaUrl = (url) => (/\/models\/([^:/?]+):/.exec(String(url)) || [])[1];

test('modo contínuo: a cota do dia do modelo vai para o próximo da chave, avisa, e o esgotado fica de lado', async () => {
  escreverCfg({ model: 'gemini-3-flash' });
  const chamados = [];
  global.fetch = async (url) => {
    if (String(url).includes('/models?')) return listaDaChave(['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3-pro', 'gemini-2.5-flash-image']);
    const m = modeloDaUrl(url);
    chamados.push(m);
    return m === 'gemini-3-flash' ? cotaDoDia('gemini-3-flash') : ok(`veio do ${m}`);
  };
  const avisos = [];
  const r = await chatWithTools({ history: [], onAviso: (t) => avisos.push(t) });
  assert.strictEqual(r.text(), 'veio do gemini-2.5-flash');
  assert.strictEqual(r.modeloUsado, 'gemini-2.5-flash');
  assert.deepStrictEqual(chamados, ['gemini-3-flash', 'gemini-2.5-flash']);
  assert.strictEqual(avisos.length, 1);
  assert.match(avisos[0], /O gemini-3-flash parou: a cota do dia dele acabou.*Continuando com o gemini-2\.5-flash\./);
  // o próximo passo nem tenta o esgotado (não gasta um pedido nem repete o aviso)
  const r2 = await chatWithTools({ history: [], onAviso: (t) => avisos.push(t) });
  assert.strictEqual(r2.text(), 'veio do gemini-2.5-flash');
  assert.deepStrictEqual(chamados, ['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash']);
  assert.strictEqual(avisos.length, 1);
});

test('modo contínuo: o reserva da config vem primeiro; o 404 (modelo que sumiu) também troca', async () => {
  escreverCfg({ model: 'gemini-3-flash', fallbackModel: 'gemini-2.5-pro' });
  const chamados = [];
  global.fetch = async (url) => {
    if (String(url).includes('/models?')) return listaDaChave(['gemini-2.5-flash']);
    const m = modeloDaUrl(url);
    chamados.push(m);
    return m === 'gemini-3-flash' ? erro(404, 'models/gemini-3-flash is not found') : ok(`veio do ${m}`);
  };
  const avisos = [];
  const r = await chatWithTools({ history: [], onAviso: (t) => avisos.push(t) });
  assert.strictEqual(r.text(), 'veio do gemini-2.5-pro');
  assert.deepStrictEqual(chamados, ['gemini-3-flash', 'gemini-2.5-pro']);
  assert.match(avisos[0], /não oferece mais esse modelo\. Continuando com o gemini-2\.5-pro/);
});

test('modo contínuo: vários modelos esgotados seguem a ordem; sem mais nenhum, o erro diz quais tentou', async () => {
  escreverCfg({ model: 'gemini-3-flash' });
  const chamados = [];
  global.fetch = async (url) => {
    if (String(url).includes('/models?')) return listaDaChave(['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite']);
    const m = modeloDaUrl(url);
    chamados.push(m);
    return cotaDoDia(m);
  };
  const avisos = [];
  const e = await chatWithTools({ history: [], onAviso: (t) => avisos.push(t) }).then(() => null, (err) => err);
  assert.ok(e, 'sem nenhum modelo com cota, o erro sobe');
  assert.deepStrictEqual(chamados, ['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite']);
  assert.deepStrictEqual(e.modelosTentados, ['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite']);
  assert.strictEqual(avisos.length, 2);
  // a mensagem e o texto curto do site dizem o que o modo contínuo já tentou
  assert.match(e.message, /\nModo contínuo: tentei gemini-3-flash, gemini-2\.5-flash, gemini-2\.5-flash-lite; nenhum respondeu agora\.$/);
  assert.match(e.paraPessoa, / Modo contínuo: tentei gemini-3-flash, gemini-2\.5-flash, gemini-2\.5-flash-lite; nenhum respondeu agora\.$/);
});

test('modo contínuo: a cota sem modelo identificado troca uma vez só (pode ser a do projeto)', async () => {
  escreverCfg({ model: 'principal', fallbackModel: 'reserva' });
  const urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    return {
      ok: false, status: 429, statusText: 'Too Many Requests',
      headers: { get: () => null },
      json: async () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message:
        'Quota exceeded for metric: generate_content_free_tier_requests, limit: 5. Please retry in 8.2s.' } }),
    };
  };
  const e = await chatWithTools({ history: [], onAviso: () => {} }).then(() => null, (err) => err);
  assert.match(e.message, /aguardar aproximadamente 9 segundo/);
  assert.deepStrictEqual(urls.map(modeloDaUrl), ['principal', 'reserva']);
  assert.deepStrictEqual(e.modelosTentados, ['principal', 'reserva'], 'parou na segunda e diz as duas');
});

test('modo contínuo: a chave recusada, a conta ou o "Parar" não trocam de modelo', async () => {
  escreverCfg({ model: 'gemini-3-flash', fallbackModel: 'gemini-2.5-flash' });
  let urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    return { ok: false, status: 400, statusText: 'x', headers: { get: () => null },
      json: async () => ({ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.',
        details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID', domain: 'googleapis.com' }] } }) };
  };
  const e = await chatWithTools({ history: [], onAviso: () => {} }).then(() => null, (err) => err);
  assert.match(e.message, /chave/);
  assert.deepStrictEqual(urls.map(modeloDaUrl), ['gemini-3-flash']);
  assert.strictEqual(e.modelosTentados, undefined, 'um modelo só: nada de nota');
  assert.doesNotMatch(e.message, /Modo contínuo/);
  urls = [];
  const controle = new AbortController();
  global.fetch = async (url) => { urls.push(url); controle.abort(); return cotaDoDia('gemini-3-flash'); };
  await assert.rejects(() => chatWithTools({ history: [], signal: controle.signal, onAviso: () => {} }));
  assert.deepStrictEqual(urls.map(modeloDaUrl), ['gemini-3-flash'], 'depois do "Parar" nada é tentado');
});

test('o comando: config set-continuo on|off (e o uso quando o valor não presta)', async () => {
  escreverCfg({});
  const { loadConfig, saveConfig } = require('../src/config');
  const cc = require('../src/configCommands');
  const rodar = async ([sub, ...args]) => String(cc.aplicar(sub, args, saveConfig));
  assert.match(await rodar(['set-continuo', 'off']), /Modo contínuo: desligado/);
  assert.strictEqual(loadConfig().modoContinuo, false);
  assert.match(await rodar(['set-continuo', 'on']), /Modo contínuo: ligado/);
  assert.strictEqual(loadConfig().modoContinuo, true);
  assert.match(await rodar(['set-continuo', 'sim']), /^Uso: gemini-code config set-continuo on\|off/);
  assert.strictEqual(loadConfig().modoContinuo, true);
});


test('ranking automático: Pro, Carbon e Argon ficam acima de Hydrogen, que fica acima dos Flash antigos', () => {
  const GE = require('../src/site/publico/gemini-erros-nucleo');
  const lista = [
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-4-argon',
    'gemini-4-carbon',
    'gemini-4-pro',
  ];
  assert.deepStrictEqual(
    GE.modelosDeReserva(lista, 'gemini-3.6-flash'),
    ['gemini-4-pro', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.8-flash'],
  );
  assert.deepStrictEqual(
    GE.modelosDeReserva(lista, 'gemini-4-hydrogen'),
    ['gemini-3.8-flash', 'gemini-3.6-flash'],
  );
});

test('cota 429 do Hydrogen troca automaticamente para o próximo Flash disponível e avisa em uma linha', async () => {
  const hydrogen = 'gemini-4-hydrogen-preview-2026-12-10';
  escreverCfg({ model: hydrogen });
  const chamadas = [];
  global.fetch = async (url) => {
    if (String(url).includes('/models?')) return listaDaChave([hydrogen, 'gemini-3.8-flash', 'gemini-3.6-flash']);
    const modelo = modeloDaUrl(url);
    chamadas.push(modelo);
    return modelo === hydrogen ? cotaDoDia(hydrogen) : ok('resposta do Flash');
  };
  const avisos = [];
  const resposta = await chatWithTools({ history: [], onAviso: (m) => avisos.push(m) });
  assert.equal(resposta.text(), 'resposta do Flash');
  assert.deepStrictEqual(chamadas, [hydrogen, 'gemini-3.8-flash']);
  assert.equal(avisos.length, 2);
  assert.match(avisos[0], /Gemini 4 Hydrogen em uso/);
  assert.match(avisos[1], /Gemini 4 Hydrogen ficou indisponível; continuando com gemini-3\.8-flash/);
});
