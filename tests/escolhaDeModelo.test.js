'use strict';
// v0.107.0: quem responde no Normal e no Ultra (src/escolhaDeModelo.js), o mesmo arquivo do site do celular, do terminal e
// da versão web. O que precisa valer:
//   - quem responde agora, em poucas palavras, para qualquer config (também um provider estranho);
//   - as listas só de quem tem chave, com quem responde agora na frente; os locais só no aparelho;
//   - planejar() só diz o que mudar: nunca sem a chave, nunca no modo solo, nunca uma chave colada no lugar do nome, e a
//     mensagem não repete o que foi colado; o que a janela oferece é sempre aceito;
//   - nenhuma chave sai daqui.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-escolha-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
const test = require('node:test');
const assert = require('node:assert/strict');
const ias = require('../src/ias');
for (const id of ias.IDS) delete process.env[ias.info(id).ambiente];
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_CODE_SOLO;
const E = require('../src/escolhaDeModelo');
const config = require('../src/config');
const ultra = require('../src/ultra');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade)
const parte = 'chaveficticiadeteste0123456789';
const FALSAS = {
  gemini: ['AI', 'zaFICTICIA', parte].join(''),
  claude: ['sk', 'ant', 'api03', parte].join('-'),
  gpt: ['sk', 'proj', parte].join('-'),
  groq: ['gsk', parte].join('_'),
};
const FLASH = 'gemini-3.6-flash';
const PRO = 'gemini-3.6-pro';
const COM = { provider: 'hybrid', apiKey: FALSAS.gemini, model: FLASH, iaChaves: { gpt: FALSAS.gpt, claude: FALSAS.claude } };
const noAparelho = { padrao: FLASH, locais: true };
const quem = (cfg, o = { padrao: FLASH }) => { const n = E.normal(cfg, o); return `${n.automatico ? '(automático) ' : ''}${n.rotulo} [${n.valor}]`; };
const noUltra = (cfg, o = { padrao: FLASH }) => { const n = E.ultra(cfg, o); return `${n.automatico ? '(automático) ' : ''}${n.mesmo ? '= ' : ''}${n.rotulo} [${n.valor}]`; };
function semChave(texto) {
  for (const c of Object.values(FALSAS)) assert.ok(!texto.includes(c) && !texto.includes(c.slice(-12)), 'a chave nunca sai');
}

test('quem responde no Normal, em poucas palavras, para cada config', () => {
  assert.equal(quem({}), '(automático) Modelo local []');
  assert.equal(quem({ provider: 'hybrid', apiKey: 'x', model: FLASH }), '(automático) Gemini 3.6 Flash []');
  assert.equal(quem({ provider: 'hybrid', apiKeyLocked: 'cifrada', model: FLASH }), '(automático) Gemini 3.6 Flash []', 'a chave trancada pela senha conta');
  assert.equal(quem({ provider: 'hybrid', apiKey: 'x', model: PRO }), 'Gemini 3.6 Pro [gemini-3.6-pro]', 'quem trocou o modelo escolheu');
  assert.equal(quem({ provider: 'gemini', apiKey: 'x', model: PRO }), 'Gemini 3.6 Pro [gemini-3.6-pro]');
  assert.equal(quem({ provider: 'hybrid', hybridCloud: 'claude', iaChaves: { claude: FALSAS.claude } }), '(automático) Claude Opus 5.5 []');
  assert.equal(quem({ provider: 'hybrid', hybridCloud: 'claude' }), '(automático) Modelo local []', 'a nuvem sem chave não responde');
  assert.equal(quem({ provider: 'claude', iaChaves: { claude: FALSAS.claude } }), 'Claude Opus 5.5 [claude:]');
  assert.equal(quem({ provider: 'claude', iaChaves: { claude: FALSAS.claude }, iaModelos: { claude: 'claude-sonnet-9' } }), 'Claude Sonnet 9 [claude:claude-sonnet-9]');
  assert.equal(quem({ provider: 'gpt', iaChaves: { gpt: FALSAS.gpt } }), 'GPT (o mais novo) [gpt:]', 'sem modelo na tabela: a lista da chave diz qual');
  assert.equal(quem({ provider: 'deepseek' }), 'DeepSeek (o mais novo) [deepseek:]', 'a IA em uso aparece mesmo se a chave saiu depois');
  assert.equal(quem({ provider: 'ollama', ollamaModel: 'qwen3:4b' }), 'qwen3:4b (local) [ollama:qwen3:4b]');
  assert.equal(quem({ provider: 'llamacpp' }), 'Modelo local [llamacpp:]');
  assert.equal(quem({ provider: 'code-ia' }), 'code-ia (local) [code-ia:]');
  assert.equal(quem({ provider: 'openai', openaiModel: 'local/llama-9' }), 'Sua API · Llama 9 [openai:local/llama-9]');
  // na versão web não há modelo local: sem a chave do Gemini, o automático é a primeira IA com chave
  assert.equal(quem({ iaChaves: { gpt: FALSAS.gpt } }, { semLocal: true }), '(automático) GPT (o mais novo) []');
  assert.equal(quem({}, { semLocal: true }), '(automático) Gemini []');
  for (const estranho of [{ toString: 1 }, ['claude'], 42, '__proto__', 'constructor', 'toString', 'x'.repeat(500)]) {
    assert.equal(quem({ provider: estranho }), '(automático) Modelo local []', 'um provider estranho nunca quebra');
    assert.equal(typeof E.normal({ provider: 'claude', iaModelos: estranho, iaChaves: estranho }).rotulo, 'string');
  }
});

test('quem responde no Ultra: a escolha que ainda vale, o "pro" da chave ou o mesmo do Normal', () => {
  assert.equal(noUltra({ apiKey: 'x', model: FLASH }), '(automático) O mais forte da sua chave []', 'a lista ainda não foi lida');
  assert.equal(noUltra({ apiKey: 'x', model: FLASH }, { padrao: FLASH, pro: PRO }), '(automático) Gemini 3.6 Pro []');
  assert.equal(noUltra({ ...COM, provider: 'claude' }), '(automático) = Claude Opus 5.5 []', 'quem usa outra IA fica com ela');
  assert.equal(noUltra({ ...COM, modeloUltra: 'claude:claude-opus-9' }), 'Claude Opus 9 [claude:claude-opus-9]');
  assert.equal(noUltra({ ...COM, modeloUltra: 'claude:' }), 'Claude Opus 5.5 [claude:]');
  assert.equal(noUltra({ ...COM, modeloUltra: 'gemma-4-31b-it' }), 'Gemma 4 31B [gemma-4-31b-it]');
  assert.equal(noUltra({ ...COM, modeloUltra: 'ollama:qwen3:4b' }), 'qwen3:4b (local) [ollama:qwen3:4b]');
  // a escolha de uma IA que perdeu a chave, uma chave no lugar do nome e textos tortos: volta o automático
  for (const m of ['groq:llama-9', `claude:${FALSAS.claude}`, FALSAS.gemini, '__proto__:x', 'constructor', { toString: 1 }, ['claude:x'], 'claude:a b', 'x'.repeat(5000)]) {
    assert.equal(E.escolhaDoUltra({ ...COM, modeloUltra: m }), null, `caso ${typeof m === 'string' ? m.slice(0, 12) : typeof m}`);
    assert.match(noUltra({ ...COM, modeloUltra: m }), /^\(automático\) O mais forte da sua chave/);
  }
  assert.equal(E.escolhaDoUltra({ modeloUltra: PRO }), null, 'sem a chave do Gemini, um Gemini no Ultra não vale');
});

test('as listas: só de quem tem chave, quem responde agora na frente, e os locais só no aparelho', () => {
  const ids = (cfg, o) => E.grupos(cfg, o).map((g) => g.id);
  assert.deepEqual(ids({}, { locais: true }), ['llamacpp', 'ollama', 'code-ia']);
  assert.deepEqual(ids(COM), ['gemini', 'claude', 'gpt']);
  assert.deepEqual(ids({ ...COM, provider: 'gpt' }, { locais: true }), ['gpt', 'gemini', 'claude', 'ollama', 'llamacpp', 'code-ia']);
  assert.deepEqual(ids({ ...COM, provider: 'openai', openaiModel: 'm' }, { locais: true })[0], 'openai');
  assert.ok(!ids(COM, { locais: true }).includes('openai'), 'a API de endereço livre só para quem configurou');
  process.env.GROQ_API_KEY = FALSAS.groq;
  try {
    assert.deepEqual(E.grupos(COM).at(-1), { id: 'groq', nome: 'Groq', varias: true }, 'a chave da variável do ambiente conta');
  } finally { delete process.env.GROQ_API_KEY; }
  const e = E.estado(COM, noAparelho);
  assert.deepEqual([e.normal.rotulo, e.ultra.rotulo], ['Gemini 3.6 Flash', 'O mais forte da sua chave']);
  assert.equal(e.semChave.total, ias.IDS.length - 2);
  assert.equal(e.semChave.nomes.length, 6, 'só alguns nomes: o resto é a conta');
  assert.equal(E.estado({}, noAparelho).semChave.nomes[0], 'Gemini');
  semChave(JSON.stringify(e));
});

test('v0.109.0: o catálogo mostra os modelos de quem ainda não tem chave, lido sem chave nenhuma', async () => {
  const CATALOGO = require('./fixtures/catalogo-das-ias.json');
  ias._testes.esquecer();
  const pedidos = [];
  const lido = await ias.catalogoPublico({ fetchFn: async (u, o) => { pedidos.push([String(u), o.headers, o.redirect]); return new Response(JSON.stringify(CATALOGO)); } });
  assert.deepEqual(pedidos, [['https://openrouter.ai/api/v1/models', {}, 'error']], 'nem chave nem nada da pessoa');
  assert.equal(await ias.catalogoPublico({ fetchFn: async () => assert.fail('guardado por uma hora') }), lido);
  const guardado = JSON.parse(JSON.stringify(lido)); // a versão web guarda e lê de novo

  const c = E.catalogo({ apiKey: FALSAS.gemini }, guardado);
  const de = (id, x = c) => x.grupos.find((g) => g.id === id);
  assert.deepEqual(c.grupos.slice(0, 3).map((g) => g.nome), ['Claude', 'GPT', 'Grok'], 'quem tem chave (o Gemini) fica de fora');
  assert.deepEqual(de('claude').modelos.slice(0, 2).map((m) => [m.valor, m.nome]), [['claude:claude-opus-5.6', 'Claude Opus 5.6'], ['claude:claude-sonnet-5.6', 'Claude Sonnet 5.6']], 'sem o preço de lote e sem o nome da empresa');
  assert.equal(de('xai').modelos[0].valor, 'xai:grok-4.7');
  assert.ok(!de('xai').modelos.some((m) => /stt/.test(m.id)), 'o que transcreve não conversa');
  assert.deepEqual(de('openrouter').modelos.map((m) => [m.valor, m.marcas]), [['openrouter:recursive/flint-v1.1:free', ['grátis']]], 'só o que ele tem a mais: nenhum modelo aparece duas vezes');
  assert.ok(c.outras.includes('Groq') && !c.outras.includes('Claude') && !c.outras.includes('OpenRouter'));
  assert.deepEqual(de('gemini', E.catalogo({}, guardado)).modelos.map((m) => m.valor), ['gemini-helium'], 'sem a chave do Gemini, ele também; o de imagem, não');
  // ver não é poder usar: sem a chave, a escolha é recusada
  for (const g of c.grupos) for (const m of g.modelos) assert.equal(E.planejar('ultra', m.valor, { apiKey: FALSAS.gemini }).erro, 'sem-chave', m.valor);
  // com a chave do OpenRouter, os mesmos modelos já respondem por ela
  const comOr = { apiKey: FALSAS.gemini, iaChaves: { openrouter: ['sk', 'or', 'v1', parte].join('-') } };
  const o = E.catalogo(comOr, guardado);
  assert.deepEqual([de('claude', o).via, de('claude', o).modelos[0].valor, de('openrouter', o)], ['openrouter', 'openrouter:anthropic/claude-opus-5.6', undefined]);
  assert.deepEqual(E.planejar('ultra', de('claude', o).modelos[0].valor, comOr).mudar, { modeloUltra: 'openrouter:anthropic/claude-opus-5.6' });
  assert.ok(!JSON.stringify(o).includes(parte));

  // o OpenRouter fora do ar: o da Vercel; os dois: um erro em português. Um catálogo torto não quebra
  ias._testes.esquecer();
  const daVercel = await ias.catalogoPublico({ fetchFn: async (u) => (String(u).startsWith('https://ai-gateway.vercel.sh/') ? new Response(JSON.stringify({ data: [{ id: 'anthropic/claude-opus-5.6', type: 'language' }, { id: 'anthropic/claude-opus-5.6-batch', type: 'language' }] })) : new Response('{}', { status: 503 })) });
  assert.deepEqual(E.catalogo({}, daVercel).grupos.map((g) => [g.id, g.modelos.map((m) => m.nome)]), [['claude', ['Claude Opus 5.6']]]);
  ias._testes.esquecer();
  await assert.rejects(ias.catalogoPublico({ fetchFn: async () => { throw new Error('ECONNREFUSED'); } }), /catálogo das outras IAs agora: confira a internet/);
  for (const torto of [undefined, {}, { itens: 7 }, { itens: [null, 1, {}, { id: 'sembarra' }, { id: 'anthropic/', name: {} }] }]) assert.deepEqual(E.catalogo({}, torto).grupos, []);
});

test('a linha "Automático" diz quem ele usa hoje, mesmo com uma escolha feita', () => {
  const a = (cfg) => E.estado(cfg, { ...noAparelho, pro: PRO }).automatico;
  assert.deepEqual(a(COM), { normal: 'Gemini 3.6 Flash', ultra: 'Gemini 3.6 Pro' });
  assert.deepEqual(a({ ...COM, provider: 'gemini', model: 'gemini-2.5-flash', modeloUltra: 'gpt:gpt-9' }), { normal: 'Gemini 3.6 Flash', ultra: 'Gemini 3.6 Pro' });
  assert.deepEqual(a({ ...COM, provider: 'claude' }), { normal: 'Gemini 3.6 Flash', ultra: 'O mesmo do Normal (Claude Opus 5.5), pensando no máximo' });
});

test('no modo solo só o code-ia responde: nada para escolher', () => {
  const e = E.estado(COM, { ...noAparelho, solo: true });
  assert.deepEqual([e.solo, e.grupos, e.normal.rotulo, e.ultra.rotulo], [true, [], 'code-ia (modo solo)', 'code-ia (modo solo)']);
  const p = E.planejar('normal', 'claude:', COM, { solo: true, locais: true });
  assert.equal(p.erro, 'solo');
  assert.equal(p.mudar, undefined);
});

test('a lista de cada IA vira escolhas prontas, com "o de sempre" das outras IAs no começo', async () => {
  const ler = {
    gemini: async () => [{ id: PRO, nome: 'Gemini 3.6 Pro', marcas: ['mais forte'] }],
    ia: async (id) => (id === 'claude' ? [{ id: 'claude-opus-9', nome: 'Claude Opus 9', marcas: [] }] : [{ id: 'gpt-9', nome: 'GPT 9', marcas: [] }, { id: 'gpt-8', nome: 'GPT 8', marcas: [] }]),
    ollama: async () => [{ name: 'qwen3:4b', sizeGB: 2.6 }, { name: 'nome com espaço' }, null, { name: { toString: 1 } }],
  };
  const valores = async (id, cfg = COM) => (await E.lista(id, cfg, { ler })).map((m) => `${m.valor}=${m.nome}`);
  assert.deepEqual(await valores('gemini'), ['gemini-3.6-pro=Gemini 3.6 Pro']);
  assert.deepEqual(await valores('claude'), ['claude:=O de sempre: Claude Opus 5.5', 'claude:claude-opus-9=Claude Opus 9']);
  assert.deepEqual((await valores('gpt'))[0], 'gpt:=O de sempre: GPT-9', 'sem modelo na tabela: o mais novo da lista');
  assert.deepEqual(await valores('ollama'), ['ollama:qwen3:4b=qwen3:4b']);
  assert.deepEqual((await E.lista('ollama', COM, { ler }))[0].marcas, ['neste aparelho', '2.6 GB']);
  assert.deepEqual(await valores('llamacpp'), ['llamacpp:=O modelo do llama.cpp']);
  assert.deepEqual(await valores('code-ia'), ['code-ia:=code-ia, o modelo próprio (sem internet)']);
  assert.deepEqual(await valores('openai'), []);
  assert.deepEqual(await valores('openai', { ...COM, openaiModel: 'org/llama-9' }), ['openai:org/llama-9=Llama 9']);
  for (const id of ['__proto__', 'constructor', '', undefined, { toString: 1 }]) await assert.rejects(E.lista(id, COM, { ler }), /IA desconhecida/);
  await assert.rejects(E.lista('gpt', COM, { ler: { ...ler, ia: async () => { throw new Error('a lista não veio'); } } }), /a lista não veio/);
  // tudo que a janela oferece é aceito por quem grava, no Normal e no Ultra
  for (const id of ['gemini', 'claude', 'gpt', 'ollama', 'llamacpp', 'code-ia']) {
    for (const m of await E.lista(id, COM, { ler })) for (const modo of ['normal', 'ultra']) assert.ok(E.planejar(modo, m.valor, COM, { locais: true }).mudar, `${modo} ${m.valor}`);
  }
});

test('planejar: só o que muda no config; voltar ao automático limpa; o provedor de antes é o de antes da primeira IA', () => {
  const mudar = (modo, valor, cfg = COM) => E.planejar(modo, valor, cfg, { locais: true }).mudar;
  assert.deepEqual(mudar('normal', PRO), { provider: 'gemini', model: PRO, providerAntesDaIa: undefined });
  assert.deepEqual(mudar('normal', ''), { provider: 'hybrid', model: undefined, providerAntesDaIa: undefined });
  assert.deepEqual(mudar('normal', 'claude:claude-opus-9'), { provider: 'claude', iaModelos: { claude: 'claude-opus-9' }, providerAntesDaIa: 'hybrid' });
  assert.deepEqual(mudar('normal', 'gpt:gpt-9', { ...COM, provider: 'claude', providerAntesDaIa: 'gemini', iaModelos: { claude: 'claude-opus-9' } }),
    { provider: 'gpt', iaModelos: { claude: 'claude-opus-9', gpt: 'gpt-9' } }, 'de uma IA para outra, o de antes fica');
  assert.deepEqual(mudar('normal', 'claude:', { ...COM, provider: 'claude', iaModelos: { claude: 'claude-opus-9' } }), { provider: 'claude', iaModelos: undefined }, 'o de sempre limpa a troca dela');
  assert.deepEqual(mudar('normal', 'ollama:qwen3:4b'), { provider: 'ollama', providerAntesDaIa: undefined, ollamaModel: 'qwen3:4b' });
  assert.deepEqual(mudar('normal', 'llamacpp:'), { provider: 'llamacpp', providerAntesDaIa: undefined });
  assert.deepEqual(mudar('ultra', 'claude:claude-opus-9'), { modeloUltra: 'claude:claude-opus-9' });
  assert.deepEqual(mudar('ultra', PRO), { modeloUltra: PRO });
  assert.deepEqual(mudar('ultra', ''), { modeloUltra: '' });

  const erro = (modo, valor, cfg = COM, o = { locais: true }) => E.planejar(modo, valor, cfg, o);
  assert.equal(erro('normal', 'groq:llama-9').erro, 'sem-chave');
  assert.equal(erro('ultra', 'groq:').texto, 'falta a chave do Groq: guarde a chave primeiro');
  assert.equal(erro('normal', PRO, { iaChaves: COM.iaChaves }).erro, 'sem-chave');
  assert.equal(erro('normal', 'ollama:qwen3:4b', COM, {}).erro, 'valor', 'na versão web não há modelo local');
  for (const modo of ['', 'Normal', '__proto__', null, { toString: 1 }]) assert.equal(erro(modo, PRO).erro, 'modo');
  for (const valor of [undefined, null, 1, {}, { toString: 1 }, [PRO], 'nada:x', '__proto__:x', 'claude:a b', 'gemini 3', 'x'.repeat(900), '../../etc']) assert.equal(erro('normal', valor).erro, 'valor');
  // uma chave colada no lugar do nome: nada muda e a mensagem não repete o que foi colado
  for (const c of [FALSAS.claude, `claude:${FALSAS.claude}`, FALSAS.gemini, `gpt:${FALSAS.gpt}`]) {
    const p = erro('ultra', c);
    assert.equal(p.erro, 'chave');
    assert.equal(p.mudar, undefined);
    semChave(JSON.stringify(p));
  }
});

test('no config de verdade: escolher, ler de volta e voltar ao automático (o modelo padrão some do arquivo, em vez de ficar preso nele)', () => {
  config.saveConfig({ apiKey: FALSAS.gemini, iaChaves: COM.iaChaves });
  const E2 = (modo, valor) => { const p = E.planejar(modo, valor, config.loadConfig(), { locais: true }); assert.ok(p.mudar, p.texto); config.saveConfig(p.mudar); return E.estado(config.loadConfig(), { padrao: config.DEFAULT_CONFIG.model, locais: true }); };
  const noDisco = () => JSON.parse(fs.readFileSync(config.CONFIG_PATH, 'utf8'));
  let e = E2('normal', PRO);
  assert.deepEqual([e.normal.valor, e.normal.automatico], [PRO, false]);
  e = E2('normal', 'claude:claude-opus-9');
  assert.equal(e.normal.valor, 'claude:claude-opus-9');
  assert.equal(noDisco().providerAntesDaIa, 'gemini');
  e = E2('ultra', 'gpt:gpt-9');
  assert.deepEqual([e.normal.valor, e.ultra.valor], ['claude:claude-opus-9', 'gpt:gpt-9'], 'um modo não mexe no outro');
  e = E2('normal', '');
  assert.deepEqual([e.normal.valor, e.normal.automatico, e.normal.modelo], ['', true, config.DEFAULT_CONFIG.model]);
  assert.equal('model' in noDisco(), false, 'uma versão nova com outro padrão vale para quem está no automático');
  e = E2('ultra', '');
  assert.equal(e.ultra.automatico, true);
  assert.equal(noDisco().iaChaves.claude, FALSAS.claude, 'as chaves não mudam');
});

test('o Ultra para o roteador: outra IA, um local ou o Gemini; a lista lida na janela já diz o "pro"; a conexão antes sem ir à rede', async () => {
  ultra._esquecer();
  const nunca = { listar: async () => { throw new Error('não devia ler a lista'); } };
  const m = (modeloUltra, mais = {}) => ultra.modeloUltra({ ...COM, modeloUltra, ...mais }, nunca);
  assert.equal(await m('claude:claude-opus-9'), 'claude:claude-opus-9');
  assert.equal(await m('claude:', { iaModelos: { claude: 'claude-haiku-9' } }), 'claude:claude-opus-5-5', 'o de sempre não é o modelo trocado no Normal');
  assert.equal(await m(PRO), PRO);
  assert.equal(await m('llamacpp:'), '@local');
  assert.equal(await m('code-ia:'), '@codeia');
  assert.equal(await m('ollama:qwen3:4b'), 'ollama:qwen3:4b');
  assert.equal(await m('', { provider: 'claude' }), null, 'quem usa outra IA fica com ela, só pensando no máximo');
  assert.equal(await ultra.modeloUltra({ ...COM, modeloUltra: 'claude:', modoSolo: true }, nunca), null);
  assert.equal(await ultra.modeloUltra({ ...COM }, { ...nunca, comOutraIa: true }), null, 'a conversa já é com outra IA (/ia)');
  assert.equal(ultra.proConhecido(COM), '');
  assert.equal(ultra.lembrarLista(COM, [FLASH, PRO, 'gemini-3.1-pro-preview', 'gemma-4-31b-it']), PRO);
  assert.equal(ultra.proConhecido(COM), PRO);
  assert.equal(await m(''), PRO, 'sem ler a lista de novo');
  assert.equal(ultra.proConhecido({ ...COM, apiKey: 'outra' }), '', 'a lista de uma chave não vale para outra');
  ultra._esquecer();

  assert.equal(ultra.quemNoUltra(COM), '');
  assert.equal(ultra.quemNoUltra({ ...COM, modeloUltra: PRO }), PRO);
  assert.equal(ultra.quemNoUltra({ ...COM, modeloUltra: 'claude:claude-opus-9' }), '@claude');
  assert.equal(ultra.quemNoUltra({ ...COM, modeloUltra: 'ollama:qwen3:4b' }), '@local');
  assert.equal(ultra.quemNoUltra({ ...COM, modeloUltra: 'groq:x' }), '');
});

test('rodarUltra: quando o modelo escolhido não pode responder, o do Normal responde e a pessoa sabe por quê', async () => {
  const casos = [
    ['claude:claude-opus-9', { status: 401 }, /^O Claude Opus 9 não respondeu \(a chave não foi aceita\): usei o modelo do Normal/],
    ['gpt:gpt-9', { status: 402 }, /^O GPT-9 não respondeu \(a conta está sem crédito\)/],
    ['gpt:gpt-9', { status: 429, limiteDeGasto: true }, /\(a conta chegou ao limite de gasto do mês\)/],
    ['@claude', { status: 404 }, /\(esse modelo não existe mais na sua conta\)/],
    [PRO, { status: 429, motivoGoogle: 'cota-do-dia' }, /^A cota do dia do gemini-3\.6-pro acabou/],
  ];
  for (const [pro, erro, aviso] of casos) {
    const avisos = [];
    const pedidos = [];
    const r = await ultra.rodarUltra({ pro, padrao: undefined, avisar: (t) => avisos.push(t), rodar: async (m) => { pedidos.push(m); if (m) throw Object.assign(new Error('x'), erro); return 'ok'; } });
    assert.equal(r, 'ok');
    assert.deepEqual(pedidos, [pro, undefined]);
    assert.match(avisos.join('\n'), aviso);
  }
  // um 500 (ou um Gemini com a chave recusada) não troca: o erro sobe; nem depois de mostrar texto
  for (const [pro, erro, emitiu] of [['claude:x', { status: 500 }, false], [PRO, { status: 401 }, false], ['claude:x', { status: 401 }, true]]) {
    await assert.rejects(ultra.rodarUltra({ pro, padrao: undefined, emitiu: () => emitiu, rodar: async (m) => { assert.equal(m, pro); throw Object.assign(new Error('subiu'), erro); } }), /subiu/);
  }
});
