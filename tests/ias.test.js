'use strict';
// v0.100.0: o catálogo das outras IAs (src/ias.js): os apelidos, as chaves (de onde vêm, o que é recusado, nunca
// repetidas), o modelo escolhido, a lista de modelos da chave (com um fetch falso: o endereço fixo, os cabeçalhos,
// redirect: 'error', o tamanho máximo), o modelo mais novo da lista, o lado nuvem do modo híbrido e o roteador.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-ias-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;
const test = require('node:test');
const assert = require('node:assert/strict');
const { ReadableStream } = require('node:stream/web');
const ias = require('../src/ias');
for (const id of ias.IDS) delete process.env[ias.IAS[id].ambiente];
const provider = require('../src/provider');
const configCommands = require('../src/configCommands');
const config = require('../src/config');

// chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade)
const parte = 'chaveficticiadeteste0123456789';
const FALSAS = {
  claude: ['sk', 'ant', 'api03', parte].join('-'),
  claudeOauth: ['sk', 'ant', 'oat01', parte].join('-'),
  claudeAdmin: ['sk', 'ant', 'admin01', parte].join('-'),
  gpt: ['sk', 'proj', parte].join('-'),
  deepseek: ['sk', parte].join('-'),
  openrouter: ['sk', 'or', 'v1', parte].join('-'),
  groq: ['gsk', parte].join('_'),
  mistral: parte.toUpperCase().slice(0, 32),
  xai: ['xai', parte].join('-'),
  gemini: ['AI', 'za', 'Sy', parte].join(''),
};
// v0.107.0: as outras empresas (as com um começo próprio de chave levam o delas)
const chaveFalsa = (id) => FALSAS[id] || `${ias.IAS[id].prefixos[0] || 'chave-ficticia-'}${parte}`;

test.beforeEach(() => { ias._testes.esquecer(); });
test.after(() => { fs.rmSync(HOME_FALSO, { recursive: true, force: true }); });

test('o catálogo: cada IA só no endereço oficial em https, numa tabela congelada e sem protótipo', () => {
  // um endereço novo ou trocado precisa passar por aqui (a chave da pessoa vai para ele)
  const hosts = {
    claude: 'api.anthropic.com', gpt: 'api.openai.com', deepseek: 'api.deepseek.com', openrouter: 'openrouter.ai',
    groq: 'api.groq.com', mistral: 'api.mistral.ai', xai: 'api.x.ai',
    perplexity: 'api.perplexity.ai', kimi: 'api.moonshot.ai', zai: 'api.z.ai', qwen: 'dashscope-intl.aliyuncs.com', minimax: 'api.minimax.io', meta: 'api.meta.ai',
    cohere: 'api.cohere.ai', maritaca: 'chat.maritaca.ai', nova: 'api.nova.amazon.com', ai21: 'api.ai21.com', reka: 'api.reka.ai', writer: 'api.writer.com', upstage: 'api.upstage.ai',
    inception: 'api.inceptionlabs.ai', xiaomi: 'api.xiaomimimo.com', stepfun: 'api.stepfun.ai', tencent: 'tokenhub-intl.tencentcloudmaas.com', byteplus: 'ark.ap-southeast.bytepluses.com',
    baidu: 'qianfan.baidubce.com', sarvam: 'api.sarvam.ai', huggingface: 'router.huggingface.co', nvidia: 'integrate.api.nvidia.com', github: 'models.github.ai', vercel: 'ai-gateway.vercel.sh',
    together: 'api.together.ai', fireworks: 'api.fireworks.ai', deepinfra: 'api.deepinfra.com', cerebras: 'api.cerebras.ai', sambanova: 'api.sambanova.ai', novita: 'api.novita.ai',
    nebius: 'api.tokenfactory.nebius.com', hyperbolic: 'api.hyperbolic.ai', siliconflow: 'api.siliconflow.com', baseten: 'inference.baseten.co', friendli: 'api.friendli.ai',
    wandb: 'api.inference.wandb.ai', scaleway: 'api.scaleway.ai', ovhcloud: 'oai.endpoints.kepler.ai.cloud.ovh.net', 'ollama-nuvem': 'ollama.com', poe: 'api.poe.com',
  };
  assert.deepEqual([...ias.IDS], Object.keys(hosts));
  const variaveis = new Set();
  const nomes = new Set();
  for (const id of ias.IDS) {
    const ia = ias.IAS[id];
    const u = new URL(ia.base);
    assert.equal(u.protocol, 'https:', id);
    assert.equal(u.host, hosts[id], id);
    assert.ok(!u.search && !u.hash && !u.username && !ia.base.endsWith('/'), id);
    if (ia.listaEm) assert.equal(new URL(ia.listaEm).origin, u.origin, `${id}: a lista fica na mesma API`);
    assert.equal(ias.baseDe(id), ia.base, 'fora dos testes, o endereço é sempre o da tabela');
    assert.ok(Object.isFrozen(ia), id);
    assert.ok(ia.ondePegar && /^[A-Z][A-Z0-9_]+$/.test(ia.ambiente), id);
    assert.ok(['anthropic', 'openai', 'responses'].includes(ia.formato), id);
    assert.ok(!variaveis.has(ia.ambiente) && !nomes.has(ia.nome), `${id}: sem repetir a variável nem o nome`);
    variaveis.add(ia.ambiente);
    nomes.add(ia.nome);
    const e = ias.enderecosDe(id);
    if (ia.formato !== 'anthropic') assert.ok((ia.formato === 'openai' ? e.openai : e.responses).startsWith(`${ia.base}/`), id);
    assert.equal(ias.formatoDoModelo(id, 'modelo-1'), ia.formato, id);
  }
  // nomes de variável que servem para outras coisas não são lidos (a chave de outra empresa iria para o endereço errado)
  for (const v of ['MODEL_API_KEY', 'API_KEY', 'GITHUB_TOKEN', 'GH_TOKEN', 'OPENAI_KEY']) assert.ok(!variaveis.has(v), v);
  assert.ok(Object.isFrozen(ias.IAS));
  assert.equal(Object.getPrototypeOf(ias.IAS), null);
  assert.throws(() => { ias.IAS.claude.base = 'https://outro.exemplo'; }, TypeError);
  assert.equal(ias.IAS.claude.base, 'https://api.anthropic.com/v1');
});

test('o formato e a chave de cada uma: o GPT no Responses (os de pesquisa no Chat), a Perplexity só no Responses, a Xiaomi no cabeçalho dela', () => {
  assert.deepEqual(ias.enderecosDe('gpt'), { openai: 'https://api.openai.com/v1/chat/completions', responses: 'https://api.openai.com/v1/responses' });
  assert.equal(ias.formatoDoModelo('gpt', 'gpt-6.2-sol'), 'responses');
  for (const m of ['gpt-5-search-api', 'gpt-4o-search-preview', 'gpt-4o-mini-search-preview-2025-03-11']) assert.equal(ias.formatoDoModelo('gpt', m), 'openai', m);
  assert.deepEqual(ias.enderecosDe('perplexity'), { openai: '', responses: 'https://api.perplexity.ai/v1/responses' });
  assert.equal(ias.enderecosDe('xai').responses, 'https://api.x.ai/v1/responses');
  assert.equal(ias.enderecosDe('writer').openai, 'https://api.writer.com/v1/chat');
  assert.deepEqual(ias.enderecosDe('claude'), { openai: '', responses: '' });
  assert.deepEqual(ias.enderecosDe('__proto__'), { openai: '', responses: '' });
  assert.equal(ias.formatoDoModelo('constructor', 'x'), '');
  assert.deepEqual(ias.cabecalhoDaChave(ias.IAS.xiaomi, 'k'), { 'api-key': 'k' });
  assert.deepEqual(ias.cabecalhoDaChave(ias.IAS.gpt, 'k'), { Authorization: 'Bearer k' });
  assert.deepEqual(ias.cabecalhoDaChave(null, 'k'), { Authorization: 'Bearer k' });
});

test('idDe: apelidos que a pessoa escreve, e nada herdado nem estranho vira IA', () => {
  const casos = {
    Claude: 'claude', ANTHROPIC: 'claude', ChatGPT: 'gpt', gpt: 'gpt', openai: 'gpt', 'Deep Seek': 'deepseek',
    'open router': 'openrouter', open_router: 'openrouter', Grok: 'xai', 'x-ai': 'xai', ' groq ': 'groq', mistral: 'mistral',
    Moonshot: 'kimi', GLM: 'zai', 'Hugging Face': 'huggingface', Sabiá: 'maritaca', 'amazon nova': 'nova', 'ollama cloud': 'ollama-nuvem',
  };
  for (const [texto, id] of Object.entries(casos)) assert.equal(ias.idDe(texto), id, texto);
  for (const id of ias.IDS) assert.equal(ias.idDe(id.toUpperCase()), id);
  for (const [apelido, id] of Object.entries(ias.APELIDOS)) assert.ok(ias.existe(id), apelido);
  for (const ruim of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '', 'gemini', 'llama', 'x'.repeat(41)]) {
    assert.equal(ias.idDe(ruim), null, ruim);
    assert.equal(ias.existe(ruim), false, ruim);
    assert.equal(ias.info(ruim), null, ruim);
  }
  for (const ruim of [null, undefined, 42, {}, [], { toString: () => 'claude' }, { toString: 1 }]) assert.equal(ias.idDe(ruim), null);
});

test('problemaNaChave: o formato, a chave de outra empresa, o token de login e a de administrador; nunca repete a chave', () => {
  for (const id of ias.IDS) assert.equal(ias.problemaNaChave(id, chaveFalsa(id)), null, id);
  const casos = [
    ['kimi', chaveFalsa('huggingface'), /parece uma chave do Hugging Face/],
    ['together', chaveFalsa('nvidia'), /parece uma chave do NVIDIA/],
    ['nvidia', chaveFalsa('kimi'), /começa com "nvapi-"/],
    ['huggingface', ['ghp', parte].join('_'), /parece uma chave do GitHub Models/],
    ['gpt', ['pplx', parte].join('-'), /parece uma chave do Perplexity/],
    ['claude', FALSAS.claudeOauth, /token de login \(OAuth\)/],
    ['claude', FALSAS.claudeAdmin, /administrador/],
    ['gpt', FALSAS.claude, /parece uma chave do Claude \(Anthropic\), não do GPT/],
    ['claude', FALSAS.groq, /parece uma chave do Groq/],
    ['deepseek', FALSAS.openrouter, /parece uma chave do OpenRouter/],
    ['gpt', FALSAS.gemini, /Google \(Gemini\): para ela, use gemini-code config set-key/],
    ['mistral', FALSAS.xai, /parece uma chave do Grok \(xAI\)/],
    ['groq', FALSAS.gpt, /começa com "gsk_"/],
    ['claude', FALSAS.gpt, /começa com "sk-ant-api"/],
    ['gpt', `${FALSAS.gpt.slice(0, 20)} ${FALSAS.gpt.slice(20)}`, /espaço ou quebra de linha/],
    ['gpt', 'sk-curta', /não parece uma chave de API/],
    ['gpt', `${FALSAS.gpt}<script>`, /não parece uma chave de API/],
    ['gpt', '', /vazia/],
    ['gpt', { toString: () => FALSAS.gpt }, /vazia/],
    ['nada', FALSAS.gpt, /IA desconhecida/],
  ];
  for (const [id, chave, re] of casos) {
    const msg = ias.problemaNaChave(id, chave);
    assert.match(String(msg), re, `${id}: ${msg}`);
    if (typeof chave === 'string' && chave.length >= 12) assert.ok(!msg.includes(chave.slice(4)), 'a mensagem nunca repete a chave');
  }
});

function configFalsa(inicial = {}) {
  let atual = JSON.parse(JSON.stringify(inicial));
  const salvos = [];
  return {
    load: () => JSON.parse(JSON.stringify(atual)),
    save: (o) => { salvos.push(o); atual = { ...atual, ...JSON.parse(JSON.stringify(o)) }; for (const k of Object.keys(o)) if (o[k] === undefined) delete atual[k]; },
    get atual() { return atual; },
    salvos,
  };
}

test('guardar e apagar a chave: confere antes, junta com as outras e descarta o que não é IA nem texto', () => {
  // um config estragado à mão: uma IA que não existe, "__proto__" e um valor que não é texto
  const c = configFalsa({ iaChaves: JSON.parse(`{"gpt":"${FALSAS.gpt}","inventada":"x","__proto__":"y","groq":42}`) });
  assert.deepEqual(ias.guardarChave('claude', FALSAS.claudeOauth, c), { ok: false, erro: ias.problemaNaChave('claude', FALSAS.claudeOauth) });
  assert.equal(c.salvos.length, 0, 'uma chave recusada não grava nada');
  assert.deepEqual(ias.guardarChave('claude', `  ${FALSAS.claude}\n`, c), { ok: true });
  assert.deepEqual(c.atual.iaChaves, { gpt: FALSAS.gpt, claude: FALSAS.claude });
  assert.equal(Object.getPrototypeOf(c.atual.iaChaves), Object.prototype);
  assert.equal(ias.apagarChave('deepseek', c), false, 'não havia chave do DeepSeek');
  assert.equal(ias.apagarChave('__proto__', c), false);
  assert.equal(ias.apagarChave('gpt', c), true);
  assert.deepEqual(c.atual.iaChaves, { claude: FALSAS.claude });
  assert.equal(ias.apagarChave('claude', c), true);
  assert.equal(c.atual.iaChaves, undefined, 'sem nenhuma chave, o campo some do config');
});

test('guardar o modelo: "padrao" volta ao padrão, um nome estranho é recusado e as outras escolhas ficam', () => {
  const c = configFalsa({ iaModelos: { gpt: 'gpt-5.5', xai: 'nome ruim com espaço' } });
  assert.deepEqual(ias.guardarModelo('claude', 'claude-sonnet-5-5', c), { ok: true });
  assert.deepEqual(c.atual.iaModelos, { gpt: 'gpt-5.5', claude: 'claude-sonnet-5-5' }, 'o nome ruim guardado à mão some');
  assert.equal(ias.modeloConfigurado('claude', c.atual), 'claude-sonnet-5-5');
  assert.equal(ias.modeloConfigurado('xai', { iaModelos: { xai: 'nome ruim' } }), '', 'um nome ruim no config vale como o padrão');
  assert.equal(ias.guardarModelo('claude', '../../etc', c).ok, false);
  assert.equal(ias.guardarModelo('claude', 'a b', c).ok, false);
  assert.equal(ias.guardarModelo('inventada', 'x', c).ok, false);
  assert.deepEqual(ias.guardarModelo('gpt', 'padrao', c), { ok: true });
  assert.deepEqual(c.atual.iaModelos, { claude: 'claude-sonnet-5-5' });
  assert.deepEqual(ias.guardarModelo('claude', 'auto', c), { ok: true });
  assert.equal(c.atual.iaModelos, undefined);
  assert.equal(ias.modeloConfigurado('claude', {}), 'claude-opus-5-5');
  assert.equal(ias.modeloConfigurado('openrouter', {}), 'openrouter/auto');
  assert.equal(ias.modeloConfigurado('gpt', {}), '', 'o GPT não tem nome fixo: o mais novo da lista da chave');
  assert.equal(ias.modeloConfigurado('nada', {}), '');
});

test('pareceChave (v0.100.0): a chave colada no campo do modelo é reconhecida, e nenhum nome de modelo de verdade', () => {
  // o começo de uma chave conhecida, o bloco sem separador (a da Mistral) e a do Google, com espaço em volta também
  for (const chave of [FALSAS.claude, FALSAS.claudeOauth, FALSAS.gpt, FALSAS.deepseek, FALSAS.openrouter, FALSAS.groq, FALSAS.mistral, FALSAS.xai, FALSAS.gemini, `AQ.${parte}`, ` ${FALSAS.gpt}\n`]) {
    assert.equal(ias.pareceChave(chave, {}), true, chave.slice(0, 6));
  }
  // uma chave sem formato conhecido só é reconhecida por ser igual a uma das chaves desta config (ou do ambiente)
  const estranha = 'chave-sem-formato-ficticia-de-teste';
  assert.equal(ias.pareceChave(estranha, {}), false);
  assert.equal(ias.pareceChave(estranha, { iaChaves: { mistral: estranha } }), true);
  process.env.DEEPSEEK_API_KEY = estranha;
  try { assert.equal(ias.pareceChave(estranha, {}), true, 'a da variável do ambiente conta'); } finally { delete process.env.DEEPSEEK_API_KEY; }
  // os nomes de verdade (com "-", ".", "/", ":"; datas; só letras; só números) nunca
  const nomes = [
    'claude-opus-5-5', 'claude-haiku-5-5', 'claude-3-5-sonnet-20241022', 'gpt-5.2', 'gpt-4o-mini-2024-07-18', 'o4-mini', 'o3',
    'deepseek-chat', 'deepseek-reasoner', 'openrouter/auto', 'anthropic/claude-opus-5.5', 'deepseek/deepseek-r1:free',
    'meta-llama/llama-4-maverick', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'qwen/qwen3-32b', 'mistral-large-latest',
    'codestral-2508', 'grok-4', 'grok-4.1-fast', 'skywork/skywork-r1', 'ministral8b', 'abcdefghijklmnopqrstuvwxyzabcdef', '1234567890123456789012345',
  ];
  for (const n of nomes) assert.equal(ias.pareceChave(n, { iaChaves: { claude: FALSAS.claude } }), false, n);
  for (const h of [null, undefined, 42, {}, [], { toString: () => FALSAS.gpt }, { toString: 1 }, '', '   ']) assert.equal(ias.pareceChave(h, {}), false);
  assert.equal(ias.pareceChave('gpt-5.2', { iaChaves: { toString: 1, claude: { toString: 1 } } }), false, 'um config estragado não quebra');
  assert.equal(ias.pareceChave('gpt-5.2', null), false);
});

test('guardar o modelo (v0.100.0): uma chave colada no campo do modelo nunca é guardada nem repetida, e a posta à mão vale como o padrão', () => {
  const estranha = 'chave-sem-formato-ficticia-de-teste';
  const c = configFalsa({ iaChaves: { mistral: estranha }, iaModelos: { claude: 'claude-sonnet-5-5' } });
  for (const [id, colada] of [['claude', FALSAS.claude], ['claude', FALSAS.mistral], ['openrouter', FALSAS.openrouter], ['gpt', estranha], ['xai', ` ${FALSAS.xai} `]]) {
    const r = ias.guardarModelo(id, colada, c);
    assert.equal(r.ok, false, id);
    assert.equal(r.erro, `isso parece uma chave, não o nome de um modelo. A chave vai em: gemini-code ia chave ${id} (ou no campo "A chave" da página Chaves).`);
    assert.ok(!r.erro.includes(colada.trim().slice(-12)), 'a mensagem nunca repete a chave');
  }
  assert.equal(c.salvos.length, 0, 'nada guardado');
  assert.deepEqual(c.atual.iaModelos, { claude: 'claude-sonnet-5-5' });
  // "padrao" continua voltando ao padrão (a conferência vem depois)
  assert.deepEqual(ias.guardarModelo('claude', 'padrao', c), { ok: true });
  assert.equal(c.atual.iaModelos, undefined);
  // uma chave posta à mão no config, no lugar do modelo, nunca vai num pedido: vale o padrão
  assert.equal(ias.modeloConfigurado('claude', { iaModelos: { claude: FALSAS.claude } }), 'claude-opus-5-5');
  assert.equal(ias.modeloConfigurado('mistral', { iaModelos: { mistral: FALSAS.mistral } }), 'mistral-large-latest');
  assert.equal(ias.modeloConfigurado('gpt', { iaModelos: { gpt: FALSAS.gpt } }), '', 'o GPT volta a escolher da lista');
  assert.equal(ias.modeloConfigurado('gpt', { iaChaves: { gpt: estranha }, iaModelos: { gpt: estranha } }), '');
});

test('de onde vem a chave: a guardada ganha da do ambiente; o resumo e a máscara nunca põem a chave onde não devem', () => {
  const daOutra = ['sk', 'ant', 'api03', 'outrachaveficticiadoambiente000'].join('-');
  process.env.ANTHROPIC_API_KEY = daOutra;
  try {
    assert.deepEqual(ias.chaveCom('claude', {}), { chave: daOutra, origem: 'ambiente' });
    assert.deepEqual(ias.chaveCom('claude', { iaChaves: { claude: FALSAS.claude } }), { chave: FALSAS.claude, origem: 'guardada' });
    assert.deepEqual(ias.chaveCom('claude', { iaChaves: { claude: '   ' } }), { chave: daOutra, origem: 'ambiente' }, 'uma guardada vazia não vale');
    assert.deepEqual(ias.chaveCom('claude', { iaChaves: 'texto' }), { chave: daOutra, origem: 'ambiente' });
    assert.deepEqual(ias.chaveCom('__proto__', {}), { chave: '', origem: null });
    const cfg = { iaChaves: { gpt: FALSAS.gpt }, provider: 'gpt' };
    const r = ias.resumo(cfg);
    assert.equal(r.length, ias.IDS.length);
    const claude = r.find((x) => x.id === 'claude');
    assert.equal(claude.chave, 'do ambiente (ANTHROPIC_API_KEY)');
    assert.equal(r.find((x) => x.id === 'gpt').chave, 'guardada');
    assert.equal(r.find((x) => x.id === 'gpt').emUso, true);
    assert.equal(r.find((x) => x.id === 'gpt').modelo, '(o mais novo da lista da chave)');
    assert.equal(r.find((x) => x.id === 'groq').chave, 'sem chave');
    const texto = JSON.stringify(r);
    assert.ok(!texto.includes(FALSAS.gpt) && !texto.includes(daOutra), 'o resumo nunca leva uma chave');
    assert.deepEqual(ias.chavesParaMascarar(cfg), [{ nome: 'ANTHROPIC_API_KEY', valor: daOutra }, { nome: 'OPENAI_API_KEY', valor: FALSAS.gpt }]);
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
  }
});

test('o lado nuvem do modo híbrido e quem depende do Gemini', () => {
  assert.equal(ias.nuvem({ apiKey: 'x', model: 'gemini-3.6-pro' }).provider, 'gemini');
  assert.deepEqual(ias.nuvem({ apiKey: 'x', model: 'm' }), { provider: 'gemini', model: 'm', temChave: true });
  assert.deepEqual(ias.nuvem({ hybridCloud: 'claude', iaChaves: { claude: FALSAS.claude } }), { provider: 'claude', model: '', temChave: true });
  assert.deepEqual(ias.nuvem({ hybridCloud: 'gpt' }), { provider: 'gpt', model: '', temChave: false });
  assert.equal(ias.nuvem({ hybridCloud: '__proto__', apiKey: 'x' }).provider, 'gemini');
  assert.equal(ias.nuvem({ hybridCloud: 'openai', openaiModel: 'm' }).provider, 'openai', 'a API OpenAI de antes continua');
  assert.equal(ias.dependeDoGemini({}), true);
  assert.equal(ias.dependeDoGemini({ provider: 'gemini' }), true);
  assert.equal(ias.dependeDoGemini({ provider: 'hybrid', hybridCloud: 'claude' }), false);
  assert.equal(ias.dependeDoGemini({ provider: 'claude' }), false);
  assert.equal(ias.dependeDoGemini({ provider: 'llamacpp' }), false);
  assert.equal(ias.iaEmUso({ provider: 'deepseek' }), 'deepseek');
  assert.equal(ias.iaEmUso({ provider: 'gemini' }), null);
});

// um fetch falso que guarda os pedidos
function fetchFalso(responder) {
  const pedidos = [];
  const fn = async (url, opcoes) => { pedidos.push({ url, opcoes }); return responder(url, opcoes, pedidos.length); };
  fn.pedidos = pedidos;
  return fn;
}
const jsonResp = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

test('lista de modelos do Claude: o endereço fixo, a chave só no x-api-key, a versão da API, redirect: error, e guarda por uma hora', async () => {
  const cfg = { iaChaves: { claude: FALSAS.claude } };
  const f = fetchFalso(() => jsonResp({ data: [{ id: 'claude-opus-5-5' }, { id: 'claude-sonnet-5-5' }, { id: 'claude-opus-5-5' }, { id: 'nome com espaço' }, { id: 7 }, null, 'texto'], has_more: false }));
  assert.deepEqual(await ias.listarModelos('claude', { cfg, fetchFn: f }), ['claude-opus-5-5', 'claude-sonnet-5-5']);
  const { url, opcoes } = f.pedidos[0];
  assert.equal(url, 'https://api.anthropic.com/v1/models?limit=1000');
  assert.equal(opcoes.headers['x-api-key'], FALSAS.claude);
  assert.equal(opcoes.headers['anthropic-version'], '2026-10-21');
  assert.equal(opcoes.headers.Authorization, undefined);
  assert.equal(opcoes.redirect, 'error');
  assert.ok(opcoes.signal, 'com prazo');
  await ias.listarModelos('claude', { cfg, fetchFn: f });
  assert.equal(f.pedidos.length, 1, 'a segunda vez vem da memória');
  await ias.listarModelos('claude', { cfg, fetchFn: f, forcar: true });
  assert.equal(f.pedidos.length, 2);
});

test('lista de modelos das IAs no formato OpenAI: Bearer, os cabeçalhos do OpenRouter e os erros com texto fixo', async () => {
  const fGpt = fetchFalso(() => jsonResp({ data: [{ id: 'gpt-5.5' }] }));
  await ias.listarModelos('gpt', { cfg: { iaChaves: { gpt: FALSAS.gpt } }, fetchFn: fGpt });
  assert.equal(fGpt.pedidos[0].url, 'https://api.openai.com/v1/models');
  assert.equal(fGpt.pedidos[0].opcoes.headers.Authorization, `Bearer ${FALSAS.gpt}`);
  assert.equal(fGpt.pedidos[0].opcoes.redirect, 'error');

  const fOr = fetchFalso(() => jsonResp({ data: [{ id: 'anthropic/claude-opus-5.5' }, { id: 'deepseek/deepseek-r1:free' }] }));
  assert.deepEqual(await ias.listarModelos('openrouter', { cfg: { iaChaves: { openrouter: FALSAS.openrouter } }, fetchFn: fOr }), ['anthropic/claude-opus-5.5', 'deepseek/deepseek-r1:free']);
  assert.equal(fOr.pedidos[0].url, 'https://openrouter.ai/api/v1/models');
  assert.equal(fOr.pedidos[0].opcoes.headers['X-Title'], 'gemini-code');

  // a chave recusada: o texto é nosso, nunca o corpo da resposta nem a chave
  const f401 = fetchFalso(() => jsonResp({ error: { message: `chave ${FALSAS.groq} inválida <b>` } }, 401));
  await assert.rejects(ias.listarModelos('groq', { cfg: { iaChaves: { groq: FALSAS.groq } }, fetchFn: f401 }), (err) => {
    assert.equal(err.chaveRecusada, true);
    assert.equal(err.status, 401);
    assert.match(err.message, /^Groq: a chave foi recusada \(401\)/);
    assert.ok(!err.message.includes(FALSAS.groq) && !err.message.includes('<b>'));
    return true;
  });
  await assert.rejects(ias.listarModelos('xai', { cfg: { iaChaves: { xai: FALSAS.xai } }, fetchFn: fetchFalso(() => jsonResp({}, 402)) }), /sem crédito/);
  await assert.rejects(ias.listarModelos('xai', { cfg: { iaChaves: { xai: FALSAS.xai } }, fetchFn: fetchFalso(() => jsonResp({}, 503)) }), /HTTP 503/);
  await assert.rejects(ias.listarModelos('mistral', { cfg: { iaChaves: { mistral: FALSAS.mistral } }, fetchFn: fetchFalso(() => new Response('<html>não é json')) }), /formato que não entendi/);
  await assert.rejects(ias.listarModelos('deepseek', { cfg: { iaChaves: { deepseek: FALSAS.deepseek } }, fetchFn: async () => { throw new TypeError('fetch failed'); } }), (err) => {
    assert.equal(err.rede, true);
    assert.match(err.message, /não consegui falar com api\.deepseek\.com \(sem conexão\)/);
    return true;
  });
  await assert.rejects(ias.listarModelos('gpt', { cfg: {}, fetchFn: fGpt }), (err) => err.semChave && /gemini-code ia chave gpt/.test(err.message));
  await assert.rejects(ias.listarModelos('__proto__', { cfg: {}, fetchFn: fGpt }), /IA desconhecida/);
});

test('testarChave (v0.100.0): a chave de hoje, o OpenRouter só em GET /key, os apelidos da Mistral e a lista nova guardada', async () => {
  // o OpenRouter: a lista dele é pública (aceitaria qualquer chave), então a conferência é GET /key
  const cfgOr = { iaChaves: { openrouter: FALSAS.openrouter } };
  const fOr = fetchFalso((url) => (url.endsWith('/key') ? jsonResp({ data: { label: 'sk-or-v1-...', usage: 0 } }) : jsonResp({ data: [] })));
  assert.deepEqual(await ias.testarChave('openrouter', { cfg: cfgOr, fetchFn: fOr }), { ok: true, origem: 'guardada', motivo: 'OpenRouter: a chave vale (conferida em openrouter.ai).' });
  assert.deepEqual(fOr.pedidos.map((p) => p.url), ['https://openrouter.ai/api/v1/key'], 'nunca a lista pública');
  assert.equal(fOr.pedidos[0].opcoes.headers.Authorization, `Bearer ${FALSAS.openrouter}`);
  assert.equal(fOr.pedidos[0].opcoes.headers['X-Title'], 'gemini-code');
  assert.equal(fOr.pedidos[0].opcoes.redirect, 'error');
  assert.ok(fOr.pedidos[0].opcoes.signal, 'com prazo');
  const recusa = await ias.testarChave('openrouter', { cfg: cfgOr, fetchFn: fetchFalso(() => jsonResp({ error: { message: `a chave ${FALSAS.openrouter} não existe` } }, 401)) });
  assert.deepEqual(recusa, { ok: false, origem: 'guardada', recusada: true, status: 401, motivo: 'OpenRouter: a chave foi recusada (401): confira se copiou a chave inteira e se ela ainda existe.' });

  // a Mistral (da variável do ambiente): os apelidos de cada modelo valem num pedido, sem repetir e só nomes bons
  const fMi = fetchFalso(() => jsonResp({ data: [{ id: 'mistral-large-2411', aliases: ['mistral-large-latest', 'mistral-large-2411', 'nome ruim', 7, null] }, { id: 'codestral-2508', aliases: 'não é lista' }] }));
  process.env.MISTRAL_API_KEY = FALSAS.mistral;
  try {
    const ok = await ias.testarChave('mistral', { cfg: {}, fetchFn: fMi });
    assert.deepEqual(ok, { ok: true, origem: 'ambiente', nomes: ['mistral-large-2411', 'mistral-large-latest', 'codestral-2508'], motivo: 'Mistral: a chave vale (3 modelos na lista).' });
    assert.equal(fMi.pedidos[0].url, 'https://api.mistral.ai/v1/models');
    // a lista nova fica guardada (a chave já é a da pessoa): a próxima leitura não pede de novo
    assert.deepEqual(await ias.listarModelos('mistral', { cfg: {}, fetchFn: async () => { throw new Error('não devia pedir'); } }), ok.nomes);
  } finally { delete process.env.MISTRAL_API_KEY; }

  // sem chave, a chave com problema (nenhum pedido sai) e uma IA que não existe
  const nunca = async () => { throw new Error('não devia pedir'); };
  assert.deepEqual(await ias.testarChave('gpt', { cfg: {}, fetchFn: nunca }), { ok: false, origem: null, semChave: true, motivo: 'GPT: sem chave (guarde com: gemini-code ia chave gpt).' });
  assert.deepEqual(await ias.testarChave('claude', { cfg: { iaChaves: { claude: FALSAS.claudeOauth } }, fetchFn: nunca }),
    { ok: false, origem: 'guardada', recusada: true, motivo: `Claude: ${ias.problemaNaChave('claude', FALSAS.claudeOauth)}` });
  assert.deepEqual(await ias.testarChave('__proto__', { cfg: {}, fetchFn: nunca }), { ok: false, origem: null, motivo: 'IA desconhecida.' });
  assert.equal((await ias.testarChave('claude', { cfg: { iaChaves: { claude: { toString: 1 } } }, fetchFn: nunca })).semChave, true);

  // os outros problemas: o status para quem decide, e o nome da IA em todo texto (também no "sem conexão")
  const groq = { iaChaves: { groq: FALSAS.groq } };
  assert.deepEqual(await ias.testarChave('groq', { cfg: groq, fetchFn: async () => jsonResp({}, 429) }), { ok: false, origem: 'guardada', status: 429, motivo: 'Groq: limite de pedidos por minuto (429): espere um pouco.' });
  assert.deepEqual(await ias.testarChave('groq', { cfg: groq, fetchFn: async () => { throw new TypeError('fetch failed'); } }), { ok: false, origem: 'guardada', rede: true, motivo: 'Groq: não consegui falar com api.groq.com (sem conexão).' });
  assert.deepEqual(await ias.testarChave('groq', { cfg: groq, fetchFn: async () => new Response('<html>') }), { ok: false, origem: 'guardada', motivo: 'Groq: a lista de modelos veio num formato que não entendi.' });
  const depois = fetchFalso(() => jsonResp({ data: [{ id: 'llama-3.3-70b-versatile' }] }));
  assert.deepEqual(await ias.listarModelos('groq', { cfg: groq, fetchFn: depois }), ['llama-3.3-70b-versatile']);
  assert.equal(depois.pedidos.length, 1, 'uma conferência que falhou não guarda lista');

  // um "Parar" passa adiante (não vira "não deu para conferir")
  const parar = new AbortController();
  const lenta = (url, opts) => new Promise((_, rejeitar) => opts.signal.addEventListener('abort', () => rejeitar(Object.assign(new Error('parado'), { name: 'AbortError' }))));
  const espera = ias.testarChave('claude', { cfg: { iaChaves: { claude: FALSAS.claude } }, fetchFn: lenta, signal: parar.signal });
  parar.abort();
  await assert.rejects(espera, (e) => e.name === 'AbortError');
});

test('v0.107.0: a lista com o que a empresa diz de cada modelo, os de resposta prontos para escolher, e a chave de quem tem a lista pública', async () => {
  const cfg = { iaChaves: { openrouter: FALSAS.openrouter, github: chaveFalsa('github'), kimi: chaveFalsa('kimi'), huggingface: chaveFalsa('huggingface'), xiaomi: chaveFalsa('xiaomi') } };
  const f = fetchFalso(() => jsonResp({ data: [
    { id: 'z-ai/glm-5.3:free', name: 'Z.ai: GLM 5.3 (free)', context_length: 1000000, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] }, supported_parameters: ['tools'] },
    { id: 'x/pinta', architecture: { input_modalities: ['text'], output_modalities: ['image'] } },
    { id: 'x/conversa', name: 'X: Conversa', context_length: 8000, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, supported_parameters: [] },
  ] }));
  assert.equal(ias.detalheDoModelo('openrouter', 'x/conversa'), null, 'antes de ler a lista, nada se sabe');
  assert.deepEqual(await ias.modelosDeResposta('openrouter', { cfg, fetchFn: f }), [
    { id: 'z-ai/glm-5.3:free', nome: 'Z.ai: GLM 5.3 (free)', marcas: ['grátis'], contexto: 1000000 }, { id: 'x/conversa', nome: 'X: Conversa', marcas: [], contexto: 8000, semFerramentas: true },
  ]);
  assert.deepEqual([ias.detalheDoModelo('openrouter', 'x/conversa').ferramentas, ias.detalheDoModelo('openrouter', 'z-ai/glm-5.3:free').entradas], [false, ['text', 'image']]);
  assert.equal(ias.detalheDoModelo('openrouter', 'outro'), null);
  // o GitHub lista em outro lugar da mesma API (um endereço fixo da tabela), numa lista sem "data"
  const gh = fetchFalso(() => jsonResp([{ id: 'openai/gpt-5', supported_output_modalities: ['text'] }]));
  assert.deepEqual(await ias.listarModelos('github', { cfg, fetchFn: gh }), ['openai/gpt-5']);
  assert.equal(gh.pedidos[0].url, 'https://models.github.ai/catalog/models');
  // a chave num cabeçalho com outro nome
  const mi = fetchFalso(() => jsonResp({ data: [{ id: 'mimo-v2.5-pro' }] }));
  await ias.listarModelos('xiaomi', { cfg, fetchFn: mi });
  assert.deepEqual(mi.pedidos[0].opcoes.headers, { 'api-key': cfg.iaChaves.xiaomi });

  // uma lista que só abre com a chave confere a chave; uma que abre sem ela, não (e isso é dito)
  const comChave = fetchFalso((url, o) => (o.headers.Authorization ? jsonResp({ data: [{ id: 'kimi-k3' }] }) : jsonResp({}, 401)));
  assert.equal((await ias.conferirChave('kimi', cfg.iaChaves.kimi, { fetchFn: comChave })).ok, true);
  assert.equal(comChave.pedidos.length, 2);
  assert.equal((await ias.testarChave('kimi', { cfg, fetchFn: comChave })).publica, undefined);
  const aberta = fetchFalso(() => jsonResp({ data: [{ id: 'openai/gpt-oss-120b' }] }));
  const c = await ias.conferirChave('huggingface', cfg.iaChaves.huggingface, { fetchFn: aberta });
  assert.deepEqual([c.ok, c.recusada, c.publica], [false, undefined, true]);
  assert.match(c.motivo, /^Hugging Face: a lista de modelos dela é pública/);
  const t = await ias.testarChave('huggingface', { cfg, fetchFn: aberta });
  assert.deepEqual([t.ok, t.publica, t.nomes], [true, true, ['openai/gpt-oss-120b']]);
  assert.match(t.motivo, /não prova a chave/);
  // as sete de antes continuam com um pedido só
  const um = fetchFalso(() => jsonResp({ data: [{ id: 'grok-4.7' }] }));
  await ias.conferirChave('xai', FALSAS.xai, { fetchFn: um });
  assert.equal(um.pedidos.length, 1);
});

test('lista de modelos grande demais é cortada no meio da leitura, e itens demais ficam nos 5000 primeiros', async () => {
  let enviados = 0;
  const grande = () => new Response(new ReadableStream({
    pull(ctrl) {
      if (enviados > 12) { ctrl.close(); return; }
      enviados++;
      ctrl.enqueue(new Uint8Array(1024 * 1024).fill(0x20));
    },
  }));
  await assert.rejects(ias.listarModelos('gpt', { cfg: { iaChaves: { gpt: FALSAS.gpt } }, fetchFn: async () => grande() }), /grande demais/);
  assert.ok(enviados <= 10, `parou de ler logo depois de 8 MB (leu ${enviados} MB)`);
  const muitos = { data: Array.from({ length: 6000 }, (_, i) => ({ id: `modelo-${i}` })) };
  const nomes = await ias.listarModelos('gpt', { cfg: { iaChaves: { gpt: FALSAS.gpt } }, fetchFn: async () => jsonResp(muitos), forcar: true });
  assert.equal(nomes.length, 5000);
});

test('o modelo mais novo da lista: só nomes de conversa, nada de mini, pro, áudio, imagem ou tempo real', () => {
  const gpt = ['gpt-4o', 'gpt-4.1', 'gpt-5', 'gpt-5.2', 'gpt-5.2-mini', 'gpt-5.5-pro', 'gpt-realtime', 'gpt-5.1', 'dall-e-3', 'gpt-image-1', 'o3', 'gpt-4o-audio-preview', 'gpt-5.2-2026-01-01'];
  assert.equal(ias.escolherDaLista('gpt', gpt), 'gpt-5.2');
  assert.equal(ias.escolherDaLista('gpt', ['gpt-6', 'gpt-5.9']), 'gpt-6');
  assert.equal(ias.escolherDaLista('xai', ['grok-3', 'grok-4', 'grok-4.1-fast', 'grok-2-image', 'grok-4-latest', 'grok-2-vision']), 'grok-4');
  assert.equal(ias.escolherDaLista('xai', ['grok-4.1', 'grok-4']), 'grok-4.1');
  assert.equal(ias.escolherDaLista('groq', ['llama-3.1-8b-instant', 'whisper-large-v3', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b']), 'openai/gpt-oss-120b');
  assert.equal(ias.escolherDaLista('groq', ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile']), 'llama-3.3-70b-versatile');
  assert.equal(ias.escolherDaLista('groq', ['whisper-large-v3']), '');
  assert.equal(ias.escolherDaLista('claude', ['claude-sonnet-5-5']), '', 'quem tem nome fixo não escolhe da lista');
  // v0.107.0: o de uso geral de cada família nova (o "sol" da OpenAI, o "flash" do DeepSeek V4), nunca o que saiu do ar
  assert.equal(ias.escolherDaLista('gpt', ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-luna', 'gpt-6.1-sol', 'gpt-5.5', 'gpt-6.2-sol-2026-09-01']), 'gpt-6.2-sol');
  assert.equal(ias.escolherDaLista('deepseek', ['deepseek-v4-pro', 'deepseek-v4-flash', 'deepseek-chat']), 'deepseek-v4-flash');
  assert.equal(ias.escolherDaLista('deepseek', ['deepseek-chat']), 'deepseek-chat');
  // as empresas novas: a família de uso geral ou, sem ela, o mais novo que responde
  assert.equal(ias.escolherDaLista('kimi', ['kimi-k3', 'kimi-k3.1-pro', 'moonshot-v1-8k']), 'kimi-k3.1-pro');
  assert.equal(ias.escolherDaLista('zai', ['glm-5.3-flash', 'glm-5.3', 'glm-4.7', 'cogview-4']), 'glm-5.3');
  assert.equal(ias.escolherDaLista('perplexity', ['openai/gpt-6.2-sol', 'perplexity/sonar']), 'perplexity/sonar');
  assert.equal(ias.escolherDaLista('together', ['black-forest-labs/FLUX.2-pro', 'moonshotai/Kimi-K3', 'openai/gpt-oss-120b']), 'openai/gpt-oss-120b');
  assert.equal(ias.escolherDaLista('huggingface', ['BAAI/bge-m3', 'google/gemma-4-31b-it']), 'google/gemma-4-31b-it');
  assert.equal(ias.escolherDaLista('huggingface', ['BAAI/bge-m3']), '');
  assert.equal(ias.escolherDaLista('gpt', ['gpt-9\n', null, 7, {}]), 'gpt-9', 'o espaço em volta de um nome da lista sai');
  assert.equal(ias.escolherDaLista('gpt', ['gpt 9', null, 7, {}, { id: { toString: 1 } }]), '');
  assert.equal(ias.escolherDaLista('gpt', 'gpt-5'), '');
  assert.equal(ias.escolherDaLista('__proto__', ['gpt-5']), '');
});

test('resolverModelo: o escolhido não consulta nada; sem escolha, o mais novo da chave; sem nenhum, diz o que fazer', async () => {
  const nunca = async () => { throw new Error('não devia consultar'); };
  assert.equal(await ias.resolverModelo('gpt', { cfg: { iaChaves: { gpt: FALSAS.gpt }, iaModelos: { gpt: 'gpt-5.5' } }, fetchFn: nunca }), 'gpt-5.5');
  assert.equal(await ias.resolverModelo('mistral', { cfg: { iaChaves: { mistral: FALSAS.mistral } }, fetchFn: nunca }), 'mistral-large-latest');
  assert.equal(await ias.resolverModelo('deepseek', { cfg: { iaChaves: { deepseek: FALSAS.deepseek } }, fetchFn: async () => jsonResp({ data: [{ id: 'deepseek-v4-flash' }, { id: 'deepseek-v4-pro' }] }) }), 'deepseek-v4-flash');
  const lista = async () => jsonResp({ data: [{ id: 'gpt-5.5' }, { id: 'gpt-5.5-mini' }, { id: 'gpt-5' }] });
  assert.equal(await ias.resolverModelo('gpt', { cfg: { iaChaves: { gpt: FALSAS.gpt } }, fetchFn: lista }), 'gpt-5.5');
  ias.esquecerListas();
  await assert.rejects(ias.resolverModelo('gpt', { cfg: { iaChaves: { gpt: FALSAS.gpt } }, fetchFn: async () => jsonResp({ data: [{ id: 'whisper-1' }] }) }), /gemini-code ia modelos gpt.*gemini-code ia modelo gpt NOME/s);
});

test('roteador: @claude, claude:MODELO, o provedor e o lado nuvem do híbrido escolhem a IA; openai continua o de antes', () => {
  const cfg = { provider: 'hybrid', apiKey: 'x', model: 'gemini-3.6-pro', iaChaves: { claude: FALSAS.claude } };
  assert.deepEqual(provider.escolher({ cfg, modelName: '@claude', history: [] }), { provider: 'claude', model: '', motivo: 'IA escolhida (claude)' });
  assert.deepEqual(provider.escolher({ cfg, modelName: 'claude:claude-sonnet-5-5', history: [] }), { provider: 'claude', model: 'claude-sonnet-5-5', motivo: 'IA escolhida (claude)' });
  assert.equal(provider.escolher({ cfg, modelName: 'openrouter:anthropic/claude-opus-5.5', history: [] }).model, 'anthropic/claude-opus-5.5');
  assert.equal(provider.escolher({ cfg, modelName: '@openai', history: [] }).provider, 'openai');
  assert.equal(provider.escolher({ cfg, modelName: 'openai:gpt-x', history: [] }).provider, 'openai');
  assert.equal(provider.escolher({ cfg, modelName: '@gemini', history: [] }).provider, 'gemini');
  assert.equal(provider.escolher({ cfg, modelName: '@__proto__', history: [] }).provider, 'gemini', 'nada herdado vira IA');
  assert.equal(provider.escolher({ cfg, modelName: 'constructor:x', history: [] }).provider, 'gemini');
  assert.equal(provider.escolher({ cfg: { ...cfg, provider: 'deepseek' }, history: [] }).provider, 'deepseek');
  const hib = { ...cfg, hybridCloud: 'claude' };
  assert.deepEqual(provider.escolher({ cfg: hib, modelName: '@cloud', history: [] }).provider, 'claude');
  const pesado = [{ role: 'user', parts: [{ text: 'refatore a arquitetura do projeto' }] }];
  assert.equal(provider.escolher({ cfg: hib, history: pesado }).provider, 'claude');
  assert.equal(provider.escolher({ cfg: { ...hib, iaChaves: {} }, history: pesado }).provider, 'llamacpp', 'sem a chave do Claude, o local');
  // o modo solo continua ganhando de tudo
  assert.equal(provider.escolher({ cfg: { ...cfg, modoSolo: true }, modelName: '@claude', history: [] }).provider, 'code-ia');
});

test('config set-provider e set-hybrid-cloud aceitam as IAs (pelo apelido também) e avisam quando falta a chave', () => {
  const salvos = [];
  const salvar = (o) => salvos.push(o);
  config.saveConfig({ iaChaves: { claude: FALSAS.claude } });
  assert.match(configCommands.aplicar('set-provider', ['ChatGPT'], salvar), /^Provedor definido: GPT \(gpt\)\. Falta a chave: gemini-code ia chave gpt\. Pegue a sua em platform\.openai\.com/);
  assert.equal(configCommands.aplicar('set-provider', ['claude'], salvar), 'Provedor definido: Claude (claude).');
  assert.equal(configCommands.aplicar('set-provider', ['openai'], salvar), 'Provedor definido: openai', '"openai" continua o provedor de antes');
  assert.match(configCommands.aplicar('set-provider', ['__proto__'], salvar), /^Uso:.*\|claude\|gpt\|deepseek\|openrouter\|groq\|mistral\|xai\|.*todas: gemini-code ia/);
  assert.equal(configCommands.aplicar('set-hybrid-cloud', ['anthropic'], salvar), 'Lado nuvem do modo hybrid: Claude.');
  assert.match(configCommands.aplicar('set-hybrid-cloud', ['grok'], salvar), /^Lado nuvem do modo hybrid: Grok\. Falta a chave: gemini-code ia chave xai\./);
  assert.equal(configCommands.aplicar('set-hybrid-cloud', ['openai'], salvar), 'Lado nuvem do modo hybrid: openai.');
  assert.match(configCommands.aplicar('set-hybrid-cloud', ['constructor'], salvar), /^Uso/);
  assert.deepEqual(salvos, [{ provider: 'gpt' }, { provider: 'claude' }, { provider: 'openai' }, { hybridCloud: 'claude' }, { hybridCloud: 'xai' }, { hybridCloud: 'openai' }]);
  config.saveConfig({ iaChaves: undefined });
});
