'use strict';
// v0.100.0: "gemini-code ia" (src/iaCommands.js): a chave pedida sem aparecer na tela e conferida antes de guardar
// (uma recusada nunca é guardada), nunca repetida em nenhuma linha, nem quando a pessoa a escreve no comando; usar,
// voltar, a nuvem do automático, o modelo, a lista de modelos, testar e apagar. A internet é um fetch falso: nada
// sai daqui.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-ia-cmd-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;
const AMBIENTES = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY'];
for (const v of AMBIENTES) delete process.env[v];
delete process.env.GEMINI_CODE_SOLO;
delete process.env.GEMINI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const ias = require('../src/ias');
const iaCmds = require('../src/iaCommands');
const config = require('../src/config');

// chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade)
const parte = 'chaveficticiadeteste0123456789';
const FALSAS = {
  claude: ['sk', 'ant', 'api03', parte].join('-'),
  claude2: ['sk', 'ant', 'api03', 'outra', parte].join('-'),
  claudeOauth: ['sk', 'ant', 'oat01', parte].join('-'),
  gpt: ['sk', 'proj', parte].join('-'),
  openrouter: ['sk', 'or', 'v1', parte].join('-'),
  groq: ['gsk', parte].join('_'),
};

const textoDe = (r) => r.linhas.map((l) => l.texto).join('\n');
function semChave(r, ...chaves) {
  const t = textoDe(r);
  for (const c of chaves) {
    assert.ok(!t.includes(c), 'a chave nunca aparece numa linha');
    assert.ok(!t.includes(c.slice(-12)), 'nem um pedaço dela');
  }
}
function lerConfigDoDisco() {
  return JSON.parse(fs.readFileSync(path.join(HOME_FALSO, '.gemini-code', 'config.json'), 'utf8'));
}
function zerar() {
  ias._testes.esquecer();
  config.saveConfig({ iaChaves: undefined, iaModelos: undefined, provider: undefined, providerAntesDaIa: undefined, hybridCloud: undefined, modoSolo: undefined, claudeReserva: undefined });
}

/** Um fetch falso: `responder(url, opts)` devolve { status, corpo }; guarda cada chamada (com os cabeçalhos). */
function fetchFalso(responder) {
  const chamadas = [];
  const fn = async (url, opts = {}) => {
    chamadas.push({ url: String(url), headers: { ...(opts.headers || {}) }, redirect: opts.redirect, temSinal: Boolean(opts.signal) });
    const r = await responder(String(url), opts);
    if (r instanceof Error) throw r;
    return new Response(typeof r.corpo === 'string' ? r.corpo : JSON.stringify(r.corpo || {}), { status: r.status || 200, headers: { 'content-type': 'application/json' } });
  };
  fn.chamadas = chamadas;
  return fn;
}
const listaDe = (...nomes) => ({ data: nomes.map((id) => ({ id })) });

test.beforeEach(zerar);
test.after(() => { fs.rmSync(HOME_FALSO, { recursive: true, force: true }); });

test('ia (v0.100.0): a lista sem chave nenhuma diz onde pegar cada uma e quem responde agora', async () => {
  const r = await iaCmds.executar([]);
  assert.equal(r.codigo, 0);
  const t = textoDe(r);
  // v0.107.0: são quase cinquenta, então as sem chave ficam só pelo nome, em dois grupos
  for (const id of ias.IDS) assert.match(t, new RegExp(`(?:^|, | {4,})${id}(?:,| \\(|$)`, 'm'), id);
  assert.match(t, /Sem chave ainda:\n {4}claude, gpt, deepseek/);
  assert.match(t, /uma chave só para os modelos de várias empresas:\n {4}openrouter, groq/);
  assert.match(t, /Onde pegar a chave de cada uma: gemini-code ia chave ID/);
  assert.match(t, /Agora responde: o modelo local — falta a chave da nuvem do automático, o Gemini/);
  assert.doesNotMatch(t, /openrouter \(OpenRouter/, 'o nome igual ao id não se repete');
  assert.match(t, /protege só a do Gemini/);
  // os outros nomes da lista dão no mesmo
  for (const sub of ['lista', 'listar', 'status', 'ls']) assert.equal(textoDe(await iaCmds.executar([sub])), t, sub);
});

test('ia chave (v0.100.0): pede sem aparecer na tela, confere na lista de modelos e guarda; nenhuma linha repete a chave', async () => {
  const perguntas = [];
  const f = fetchFalso(() => ({ corpo: listaDe('claude-opus-5-5', 'claude-sonnet-5-5') }));
  const mostradas = [];
  const r = await iaCmds.executar(['chave', 'claude'], {
    perguntarSegredos: async (ps) => { perguntas.push(ps); return [`  ${FALSAS.claude}  `]; },
    mostrar: (ls) => mostradas.push(...ls),
    fetchFn: f,
  });
  assert.equal(r.codigo, 0, textoDe(r));
  assert.deepEqual(perguntas, [['Chave do Claude (não aparece na tela): ']]);
  assert.match(mostradas.map((l) => l.texto).join('\n'), /Chave do Claude \(Anthropic\)\. Pegue a sua em platform\.claude\.com/, 'o "onde pegar" aparece antes da pergunta');
  assert.equal(f.chamadas.length, 1);
  assert.equal(f.chamadas[0].url, 'https://api.anthropic.com/v1/models?limit=1000');
  assert.equal(f.chamadas[0].headers['x-api-key'], FALSAS.claude, 'a chave vai só no cabeçalho, sem os espaços');
  assert.equal(f.chamadas[0].redirect, 'error');
  assert.ok(f.chamadas[0].temSinal, 'com prazo');
  assert.match(textoDe(r), /Chave do Claude guardada: o Claude aceitou a chave \(2 modelos na lista\)\./);
  assert.match(textoDe(r), /Para usar: gemini-code ia usar claude/);
  assert.equal(lerConfigDoDisco().iaChaves.claude, FALSAS.claude);
  semChave({ linhas: [...mostradas, ...r.linhas] }, FALSAS.claude);
  // a lista agora mostra que ela existe (sem mostrar a chave)
  const lista = await iaCmds.executar(['lista']);
  assert.match(textoDe(lista), /claude +Claude \(Anthropic\): chave guardada; modelo claude-opus-5-5/);
  semChave(lista, FALSAS.claude);
});

test('ia chave (v0.100.0): uma chave recusada (401) nunca é guardada, e a que já estava continua', async () => {
  config.saveConfig({ iaChaves: { claude: FALSAS.claude } });
  const f = fetchFalso(() => ({ status: 401, corpo: { error: { message: `invalid x-api-key ${FALSAS.claude2}` } } }));
  const r = await iaCmds.executar(['chave', 'claude'], { perguntarSegredos: async () => [FALSAS.claude2], fetchFn: f });
  assert.equal(r.codigo, 1);
  assert.match(textoDe(r), /Nada foi guardado: Claude: a chave foi recusada \(401\)/);
  assert.equal(lerConfigDoDisco().iaChaves.claude, FALSAS.claude, 'a guardada antes continua');
  semChave(r, FALSAS.claude, FALSAS.claude2);
});

test('ia chave (v0.100.0): sem internet (ou 403, 429) guarda com o aviso de que não deu para conferir', async () => {
  for (const [nome, resposta, motivo] of [
    ['rede', new TypeError('fetch failed'), /não consegui falar com api\.openai\.com \(sem conexão\)/],
    ['403', { status: 403 }, /não tem permissão para listar os modelos \(403\)/],
    ['429', { status: 429 }, /limite de pedidos por minuto \(429\)/],
    ['500', { status: 500 }, /a lista de modelos respondeu HTTP 500/],
  ]) {
    zerar();
    const r = await iaCmds.executar(['chave', 'gpt'], { perguntarSegredos: async () => [FALSAS.gpt], fetchFn: fetchFalso(() => resposta) });
    assert.equal(r.codigo, 0, nome);
    assert.match(textoDe(r), /Chave do GPT guardada, mas não deu para conferir agora:/, nome);
    assert.match(textoDe(r), motivo, nome);
    assert.match(textoDe(r), /gemini-code ia testar gpt/, nome);
    assert.equal(lerConfigDoDisco().iaChaves.gpt, FALSAS.gpt, nome);
    semChave(r, FALSAS.gpt);
  }
});

test('ia chave (v0.100.0): a chave escrita no comando é recusada sem perguntar nada e sem repetir a chave', async () => {
  let perguntou = false;
  const deps = { perguntarSegredos: async () => { perguntou = true; return ['']; }, fetchFn: async () => { throw new Error('não devia chamar'); } };
  for (const args of [
    ['chave', 'claude', FALSAS.claude],
    ['chave', FALSAS.claude],
    ['chave', 'claude', '--chave', FALSAS.claude],
    ['chave', 'claude', '--valor', FALSAS.claude],
  ]) {
    const r = await iaCmds.executar(args, deps);
    assert.equal(r.codigo, 1, args.join(' '));
    assert.match(textoDe(r), /Não escreva a chave no comando: o histórico do terminal guarda/);
    assert.match(textoDe(r), /crie uma nova no site da empresa e apague a antiga/);
    semChave(r, FALSAS.claude);
  }
  assert.equal(perguntou, false);
  assert.equal(fs.existsSync(path.join(HOME_FALSO, '.gemini-code', 'config.json')) ? lerConfigDoDisco().iaChaves : undefined, undefined);
  // no lugar de qualquer subcomando, também
  for (const args of [[FALSAS.claude], ['usar', FALSAS.claude], ['nuvem', FALSAS.claude]]) {
    const r = await iaCmds.executar(args, deps);
    assert.equal(r.codigo, 1);
    assert.match(textoDe(r), /parece uma chave: não escreva a chave no comando/);
    semChave(r, FALSAS.claude);
  }
});

test('ia chave (v0.100.0): limpa o que costuma vir junto (aspas, NOME=, export, Bearer) e recusa o que não é chave de API', async () => {
  for (const colada of [`"${FALSAS.claude}"`, `ANTHROPIC_API_KEY=${FALSAS.claude}`, `export ANTHROPIC_API_KEY='${FALSAS.claude}'`, `Bearer ${FALSAS.claude}`]) {
    zerar();
    const r = await iaCmds.executar(['chave', 'claude', '--sem-conferir'], { perguntarSegredos: async () => [colada] });
    assert.equal(r.codigo, 0, colada);
    assert.equal(lerConfigDoDisco().iaChaves.claude, FALSAS.claude);
    assert.match(textoDe(r), /guardada \(sem conferir com a empresa\)/);
  }
  const casos = [
    ['claude', FALSAS.claudeOauth, /token de login \(OAuth\), não uma chave de API/],
    ['claude', FALSAS.groq, /parece uma chave do Groq \(modelos abertos, muito rápidos\), não do Claude\./],
    ['gpt', FALSAS.claude, /parece uma chave do Claude/],
    ['claude', `${FALSAS.claude} ${FALSAS.claude}`, /espaço ou quebra de linha no meio/],
    ['claude', 'curta', /não parece uma chave de API/],
  ];
  for (const [id, colada, motivo] of casos) {
    zerar();
    const f = fetchFalso(() => ({ corpo: listaDe('x') }));
    const r = await iaCmds.executar(['chave', id], { perguntarSegredos: async () => [colada], fetchFn: f });
    assert.equal(r.codigo, 1, colada);
    assert.match(textoDe(r), motivo);
    assert.equal(f.chamadas.length, 0, 'nada vai para a empresa');
    semChave(r, FALSAS.claude, FALSAS.claudeOauth, FALSAS.groq);
  }
  // vazio não muda nada
  config.saveConfig({ iaChaves: { claude: FALSAS.claude } });
  const vazio = await iaCmds.executar(['chave', 'claude'], { perguntarSegredos: async () => ['   '] });
  assert.equal(vazio.codigo, 1);
  assert.match(textoDe(vazio), /Nada foi guardado: a chave veio vazia/);
  assert.equal(lerConfigDoDisco().iaChaves.claude, FALSAS.claude);
});

test('ia chave (v0.100.0): o OpenRouter confere em GET /key (a lista dele é pública) e a resposta não volta para a tela', async () => {
  const f = fetchFalso((url) => (url.endsWith('/key') ? { corpo: { data: { label: 'rótulo da pessoa', usage: 1 } } } : { status: 404 }));
  const r = await iaCmds.executar(['chave', 'openrouter'], { perguntarSegredos: async () => [FALSAS.openrouter], fetchFn: f });
  assert.equal(r.codigo, 0, textoDe(r));
  assert.deepEqual(f.chamadas.map((c) => c.url), ['https://openrouter.ai/api/v1/key']);
  assert.equal(f.chamadas[0].headers.Authorization, `Bearer ${FALSAS.openrouter}`);
  assert.match(textoDe(r), /o OpenRouter aceitou a chave\./);
  assert.doesNotMatch(textoDe(r), /rótulo da pessoa/);
  // 401 no /key: recusada
  zerar();
  const recusa = await iaCmds.executar(['chave', 'openrouter'], { perguntarSegredos: async () => [FALSAS.openrouter], fetchFn: fetchFalso(() => ({ status: 401 })) });
  assert.equal(recusa.codigo, 1);
  // 404 no /key (o endereço mudou): guarda com aviso, sem dizer que a chave é ruim
  zerar();
  const sumiu = await iaCmds.executar(['chave', 'openrouter'], { perguntarSegredos: async () => [FALSAS.openrouter], fetchFn: fetchFalso(() => ({ status: 404 })) });
  assert.equal(sumiu.codigo, 0);
  assert.match(textoDe(sumiu), /não deu para conferir agora: OpenRouter: a conferência da chave respondeu HTTP 404/);
  semChave(sumiu, FALSAS.openrouter);
});

test('ia usar (v0.100.0): só com chave; guarda o provedor de antes uma vez, e "voltar" volta a ele', async () => {
  config.saveConfig({ provider: 'gemini' });
  const sem = await iaCmds.executar(['usar', 'claude']);
  assert.equal(sem.codigo, 1);
  assert.match(textoDe(sem), /Falta a chave do Claude: gemini-code ia chave claude\. Pegue a sua em platform\.claude\.com/);
  assert.equal(config.loadConfig().provider, 'gemini');
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, gpt: FALSAS.gpt } });
  const r = await iaCmds.executar(['usar', 'Claude']);
  assert.equal(r.codigo, 0, textoDe(r));
  assert.match(textoDe(r), /Agora responde o Claude \(Anthropic\), modelo claude-opus-5-5\./);
  assert.match(textoDe(r), /continuam com a chave do Gemini/);
  let disco = lerConfigDoDisco();
  assert.equal(disco.provider, 'claude');
  assert.equal(disco.providerAntesDaIa, 'gemini');
  // outra IA por cima: o "antes" continua o Gemini (não vira o Claude)
  assert.equal((await iaCmds.executar(['usar', 'chatgpt'])).codigo, 0);
  disco = lerConfigDoDisco();
  assert.equal(disco.provider, 'gpt');
  assert.equal(disco.providerAntesDaIa, 'gemini');
  const volta = await iaCmds.executar(['usar', 'voltar']);
  assert.equal(volta.codigo, 0);
  assert.match(textoDe(volta), /Voltei: agora responde o Gemini/);
  disco = lerConfigDoDisco();
  assert.equal(disco.provider, 'gemini');
  assert.ok(!('providerAntesDaIa' in disco));
  // sem "antes" (ou um "antes" estranho no arquivo): volta ao automático
  config.saveConfig({ provider: 'claude', providerAntesDaIa: '__proto__' });
  await iaCmds.executar(['usar', 'voltar']);
  assert.equal(lerConfigDoDisco().provider, 'hybrid');
  // gemini e o automático pelos nomes de sempre
  for (const [alvo, p] of [['gemini', 'gemini'], ['hibrido', 'hybrid'], ['automático', 'hybrid'], ['auto', 'hybrid']]) {
    assert.equal((await iaCmds.executar(['usar', alvo])).codigo, 0, alvo);
    assert.equal(lerConfigDoDisco().provider, p, alvo);
  }
  assert.match(textoDe(await iaCmds.executar(['usar', 'gemini'])), /Falta a chave do Gemini: gemini-code config set-key/);
  assert.equal((await iaCmds.executar(['usar'])).codigo, 1);
  assert.equal((await iaCmds.executar(['usar', 'nenhuma'])).codigo, 1);
});

test('ia usar (v0.100.0): com o modo solo ligado, recusa sem mudar nada', async () => {
  config.saveConfig({ iaChaves: { claude: FALSAS.claude }, provider: 'hybrid' });
  process.env.GEMINI_CODE_SOLO = '1';
  try {
    const r = await iaCmds.executar(['usar', 'claude']);
    assert.equal(r.codigo, 1);
    assert.match(textoDe(r), /Modo solo ligado: só o code-ia responde/);
    assert.equal(lerConfigDoDisco().provider, 'hybrid');
    assert.match(textoDe(await iaCmds.executar(['testar', '--gerar'], { fetchFn: fetchFalso(() => ({ corpo: listaDe('a') })) })), /Modo solo ligado: nenhum pedido sai/);
    assert.match(iaCmds.quemResponde(config.loadConfig()), /^o code-ia \(o modo solo está ligado/);
  } finally {
    delete process.env.GEMINI_CODE_SOLO;
  }
});

test('ia nuvem (v0.100.0): a IA dos pedidos pesados no automático (só com chave), e o /cloud diz qual é', async () => {
  assert.match(textoDe(await iaCmds.executar(['nuvem'])), /os pedidos pesados vão para o Gemini/);
  assert.equal((await iaCmds.executar(['nuvem', 'claude'])).codigo, 1, 'sem chave');
  config.saveConfig({ iaChaves: { claude: FALSAS.claude } });
  const r = await iaCmds.executar(['nuvem', 'claude']);
  assert.equal(r.codigo, 0);
  assert.equal(lerConfigDoDisco().hybridCloud, 'claude');
  assert.match(textoDe(r), /os pedidos pesados vão para o Claude\./);
  const cfg = config.loadConfig();
  assert.equal(iaCmds.nomeDaNuvem(cfg), 'o Claude');
  assert.equal(iaCmds.quemResponde(cfg), 'automático: o modelo local nos pedidos simples e o Claude nos pesados');
  assert.equal(require('../src/provider').escolher({ cfg, modelName: '@cloud', history: [] }).provider, 'claude', 'o /cloud vai para ela');
  // fora do automático, avisa que vale só nele
  config.saveConfig({ provider: 'gemini' });
  assert.match(textoDe(await iaCmds.executar(['nuvem', 'gemini'])), /Isso vale no modo automático/);
  assert.equal(lerConfigDoDisco().hybridCloud, 'gemini');
});

test('ia modelo e ia modelos (v0.100.0): mostrar, trocar, voltar ao padrão e a lista da chave com o que está em uso', async () => {
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, gpt: FALSAS.gpt } });
  assert.match(textoDe(await iaCmds.executar(['modelo', 'claude'])), /Modelo do Claude: claude-opus-5-5 \(o padrão\)\./);
  assert.match(textoDe(await iaCmds.executar(['modelo', 'gpt'])), /Modelo do GPT: o mais novo da lista da sua chave\./);
  const f = fetchFalso(() => ({ corpo: listaDe('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5') }));
  const troca = await iaCmds.executar(['modelo', 'claude', 'claude-sonnet-5-5'], { fetchFn: f });
  assert.equal(troca.codigo, 0);
  assert.match(textoDe(troca), /Modelo do Claude: claude-sonnet-5-5\./);
  assert.doesNotMatch(textoDe(troca), /Não achei/);
  assert.equal(lerConfigDoDisco().iaModelos.claude, 'claude-sonnet-5-5');
  assert.match(textoDe(await iaCmds.executar(['modelo', 'claude'])), /claude-sonnet-5-5 \(escolhido por você\)/);
  ias._testes.esquecer();
  const fora = await iaCmds.executar(['modelo', 'claude', 'claude-nao-existe-1'], { fetchFn: f });
  assert.equal(fora.codigo, 0);
  assert.match(textoDe(fora), /Não achei esse nome na lista da sua chave \(3 modelos\)/);
  const invalido = await iaCmds.executar(['modelo', 'claude', 'nome com espaço;rm'], { fetchFn: f });
  assert.equal(invalido.codigo, 1);
  assert.equal(lerConfigDoDisco().iaModelos.claude, 'claude-nao-existe-1', 'nada mudou');
  const volta = await iaCmds.executar(['modelo', 'claude', 'padrao']);
  assert.match(textoDe(volta), /de volta ao claude-opus-5-5/);
  assert.ok(!lerConfigDoDisco().iaModelos, 'sem nenhum escolhido, o campo some');

  // a lista: forçada (não a guardada), o filtro sem diferença de maiúsculas, o "← o que uso" e o corte em 80
  const nomes = ['gpt-5.2', 'gpt-5.2-mini', 'gpt-4o', 'o4-mini', ...Array.from({ length: 90 }, (_, i) => `gpt-teste-${i}`)];
  const fl = fetchFalso(() => ({ corpo: listaDe(...nomes) }));
  const todos = await iaCmds.executar(['modelos', 'gpt'], { fetchFn: fl });
  assert.equal(todos.codigo, 0);
  assert.match(textoDe(todos), /94 modelos que a sua chave do GPT enxerga:/);
  assert.match(textoDe(todos), /^ {2}gpt-5\.2 {2}← o que uso$/m, 'o mais novo da lista é o que vai');
  assert.match(textoDe(todos), /\.\.\. e mais 14 \(filtre:/);
  const filtrado = await iaCmds.executar(['modelos', 'gpt', 'MINI'], { fetchFn: fl });
  assert.match(textoDe(filtrado), /2 modelos que a sua chave do GPT enxerga com "mini":/);
  assert.equal(fl.chamadas.length, 2, 'cada "modelos" lê de novo');
  const estranho = await iaCmds.executar(['modelos', 'gpt', 'a\u001b[2Jb'], { fetchFn: fl });
  assert.match(textoDe(estranho), /com o filtro:/);
  assert.ok(!textoDe(estranho).includes(String.fromCharCode(27)), 'nenhum ESC na tela');
  assert.equal((await iaCmds.executar(['modelos', 'deepseek'])).codigo, 1, 'sem chave');
});

test('ia testar (v0.100.0): confere só as que têm chave, sem gastar; --gerar faz um pedido mínimo pela IA certa', async () => {
  assert.match(textoDe(await iaCmds.executar(['testar'])), /Nenhuma IA com chave ainda/);
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, groq: FALSAS.groq } });
  const f = fetchFalso((url) => (url.includes('groq') ? { status: 401 } : { corpo: listaDe('claude-opus-5-5') }));
  const r = await iaCmds.executar(['testar'], { fetchFn: f });
  assert.equal(r.codigo, 1, 'uma falhou');
  assert.match(textoDe(r), /Claude: a chave vale \(1 modelo na lista\)\./);
  assert.match(textoDe(r), /Groq: a chave foi recusada \(401\)/);
  assert.match(textoDe(r), /não gasta crédito/);
  assert.equal(f.chamadas.length, 2);
  const pedidos = [];
  const g = await iaCmds.executar(['testar', 'claude', '--gerar'], {
    fetchFn: fetchFalso(() => ({ corpo: listaDe('claude-opus-5-5') })),
    chatWithTools: async (a) => { pedidos.push(a); return { text: () => 'ok\u001b]52;c;ZWNobyBvbGE=\u0007' }; },
  });
  assert.equal(g.codigo, 0, textoDe(g));
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].modelName, '@claude');
  assert.deepEqual(pedidos[0].tools, []);
  assert.match(textoDe(g), /Claude: respondeu "ok\\x1B\]52;c;ZWNobyBvbGE=\\x07"\./, 'o texto da IA não manda no terminal');
  const erro = await iaCmds.executar(['testar', 'claude', '--gerar'], {
    fetchFn: fetchFalso(() => ({ corpo: listaDe('claude-opus-5-5') })),
    chatWithTools: async () => { throw new Error('Claude: a conta está sem crédito (402).'); },
  });
  assert.equal(erro.codigo, 1);
  assert.match(textoDe(erro), /Claude: o pedido não deu certo \(Claude: a conta está sem crédito \(402\)\.\)/);
  assert.equal((await iaCmds.executar(['testar', 'xai'])).codigo, 1, 'pedida sem chave');
});

test('ia testar (v0.100.0): o OpenRouter confere em GET /key (a lista pública aceitaria qualquer chave), e o modelo de cada uma', async () => {
  config.saveConfig({ iaChaves: { openrouter: FALSAS.openrouter } });
  // a lista pública responde para qualquer um: se o teste olhasse para ela, uma chave apagada "valeria"
  const f = fetchFalso((url) => (url.endsWith('/key') ? { status: 401 } : { corpo: listaDe('openrouter/auto') }));
  const r = await iaCmds.executar(['testar', 'openrouter'], { fetchFn: f });
  assert.equal(r.codigo, 1);
  assert.match(textoDe(r), /OpenRouter: a chave foi recusada \(401\)/);
  assert.deepEqual(f.chamadas.map((c) => c.url), ['https://openrouter.ai/api/v1/key']);
  assert.equal(f.chamadas[0].redirect, 'error');
  semChave(r, FALSAS.openrouter);
  const ok = await iaCmds.executar(['testar', 'openrouter'], { fetchFn: fetchFalso(() => ({ corpo: { data: { label: 'x' } } })) });
  assert.equal(ok.codigo, 0, textoDe(ok));
  assert.match(textoDe(ok), /OpenRouter: a chave vale \(conferida em openrouter\.ai\)\./);
  assert.doesNotMatch(textoDe(ok), /não aparece na lista|Não achei um modelo/, 'sem lista, nada a dizer do modelo');

  // o modelo escolhido fora da lista e uma lista sem modelo de conversa: avisos com o que fazer (a chave vale)
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, gpt: FALSAS.gpt }, iaModelos: { claude: 'claude-nao-existe-1' } });
  const avisos = await iaCmds.executar(['testar'], { fetchFn: fetchFalso((url) => ({ corpo: url.includes('anthropic') ? listaDe('claude-opus-5-5') : listaDe('whisper-1', 'dall-e-3') })) });
  assert.equal(avisos.codigo, 0, textoDe(avisos));
  assert.match(textoDe(avisos), /Claude: a chave vale \(1 modelo na lista\)\.\n {2}O modelo claude-nao-existe-1 não aparece na lista da chave: veja com gemini-code ia modelos claude/);
  assert.match(textoDe(avisos), /GPT: a chave vale \(2 modelos na lista\)\.\n {2}Não achei um modelo de conversa na lista da chave: escolha com gemini-code ia modelo gpt NOME/);

  // a chave que vem da variável do ambiente: recusada, diz onde corrigir; sem internet, diz de quem é a linha
  zerar();
  process.env.GROQ_API_KEY = FALSAS.groq;
  try {
    const amb = await iaCmds.executar(['testar', 'groq'], { fetchFn: fetchFalso(() => ({ status: 401 })) });
    assert.equal(amb.codigo, 1);
    assert.match(textoDe(amb), /Groq: a chave foi recusada \(401\)[^\n]*\n {2}A chave vem da variável GROQ_API_KEY: corrija lá, ou guarde outra com: gemini-code ia chave groq/);
    semChave(amb, FALSAS.groq);
    const semRede = await iaCmds.executar(['testar', 'groq'], { fetchFn: fetchFalso(() => new TypeError('fetch failed')) });
    assert.equal(semRede.codigo, 1);
    assert.match(textoDe(semRede), /Groq: não consegui falar com api\.groq\.com \(sem conexão\)\./);
    assert.doesNotMatch(textoDe(semRede), /variável/, 'sem internet, a chave não tem culpa');
  } finally { delete process.env.GROQ_API_KEY; }
});

test('ia modelo (v0.100.0): uma chave colada no lugar do nome do modelo é recusada, sem guardar e sem repetir', async () => {
  config.saveConfig({ iaChaves: { claude: FALSAS.claude }, iaModelos: { claude: 'claude-sonnet-5-5' } });
  const nunca = fetchFalso(() => { throw new Error('não devia pedir'); });
  for (const colada of [FALSAS.claude, FALSAS.gpt, FALSAS.groq, `"${FALSAS.claude2}"`]) {
    const r = await iaCmds.executar(['modelo', 'claude', colada], { fetchFn: nunca });
    assert.equal(r.codigo, 1);
    assert.ok(/Nada mudou: (isso parece uma chave, não o nome de um modelo\. A chave vai em: gemini-code ia chave claude|nome de modelo inválido)/.test(textoDe(r)), textoDe(r));
    semChave(r, colada.replace(/"/g, ''));
  }
  assert.equal(nunca.chamadas.length, 0);
  assert.deepEqual(lerConfigDoDisco().iaModelos, { claude: 'claude-sonnet-5-5' }, 'nada mudou');
  assert.ok(!JSON.stringify(lerConfigDoDisco().iaModelos).includes('sk-'), 'nenhuma chave no lugar do modelo');
});

test('ia reserva (v0.100.0): ligada por padrão; off guarda false, on tira o campo; o resto é recusado sem mudar nada', async () => {
  let r = await iaCmds.executar(['reserva']);
  assert.equal(r.codigo, 0);
  assert.match(textoDe(r), /A reserva da Anthropic está LIGADA: quando o Claude recusa/);
  assert.match(textoDe(r), /Desligar: gemini-code ia reserva off/);
  assert.equal(lerConfigDoDisco().claudeReserva, undefined, 'só mostrar não escreve nada');

  r = await iaCmds.executar(['reserva', 'off']);
  assert.equal(r.codigo, 0);
  assert.match(textoDe(r), /A reserva da Anthropic está desligada: quando o Claude recusa, você lê o motivo/);
  assert.match(textoDe(r), /Ligar de novo: gemini-code ia reserva on/);
  assert.equal(lerConfigDoDisco().claudeReserva, false);
  r = await iaCmds.executar(['reserva']);
  assert.match(textoDe(r), /está desligada/);

  r = await iaCmds.executar(['fallback', 'LIGAR']);
  assert.equal(r.codigo, 0);
  assert.match(textoDe(r), /está LIGADA/);
  assert.ok(!Object.prototype.hasOwnProperty.call(lerConfigDoDisco(), 'claudeReserva'), 'ligada é o padrão: o campo sai do config');

  r = await iaCmds.executar(['reserva', 'desligada']);
  assert.equal(r.codigo, 0);
  assert.equal(lerConfigDoDisco().claudeReserva, false);
  // palavras estranhas, herdadas do Object.prototype, a mais e uma chave: erro, nada muda e a chave não volta
  for (const args of [['reserva', 'talvez'], ['reserva', 'constructor'], ['reserva', '__proto__'], ['reserva', 'on', 'off'], ['reserva', FALSAS.claude]]) {
    r = await iaCmds.executar(args);
    assert.equal(r.codigo, 1, args.join(' '));
    assert.equal(lerConfigDoDisco().claudeReserva, false, `${args.join(' ')} não muda nada`);
    semChave(r, FALSAS.claude);
  }
  assert.match(textoDe(await iaCmds.executar(['reserva', 'talvez'])), /Uso: gemini-code ia reserva \[on\|off\]/);
  assert.match(textoDe(await iaCmds.executar(['reserva', FALSAS.claude])), /Isso parece uma chave/);
  assert.ok(iaCmds.AJUDA.some((l) => l.includes('gemini-code ia reserva [on|off]')), 'a ajuda mostra o comando');
});

test('ia apagar (v0.100.0): pergunta antes, avisa quem ficou sem chave, e a da variável de ambiente não é "guardada"', async () => {
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, gpt: FALSAS.gpt }, provider: 'claude', hybridCloud: 'claude' });
  const nao = await iaCmds.executar(['apagar', 'claude'], { ask: async () => 'n' });
  assert.match(textoDe(nao), /Nada mudou/);
  assert.equal(lerConfigDoDisco().iaChaves.claude, FALSAS.claude);
  const perguntas = [];
  const r = await iaCmds.executar(['apagar', 'claude'], { ask: async (q) => { perguntas.push(q); return 's'; } });
  assert.equal(r.codigo, 0);
  assert.deepEqual(perguntas, ['Apagar a chave do Claude deste aparelho? (s/N) ']);
  assert.deepEqual(lerConfigDoDisco().iaChaves, { gpt: FALSAS.gpt }, 'só a do Claude saiu');
  assert.match(textoDe(r), /era quem respondia: sem a chave, os pedidos vão falhar\. Volte com: gemini-code ia usar voltar/);
  assert.match(textoDe(r), /era a nuvem do automático: gemini-code ia nuvem gemini/);
  assert.match(textoDe(r), /apague também em platform\.claude\.com/);
  assert.match(textoDe(await iaCmds.executar(['apagar', 'claude', '--sim'])), /Não há chave do Claude guardada/);
  await iaCmds.executar(['apagar', 'gpt', '--sim']);
  assert.ok(!lerConfigDoDisco().iaChaves, 'sem nenhuma, o campo some');
  process.env.ANTHROPIC_API_KEY = FALSAS.claude2;
  try {
    const amb = await iaCmds.executar(['apagar', 'claude', '--sim']);
    assert.equal(amb.codigo, 1);
    assert.match(textoDe(amb), /vem da variável ANTHROPIC_API_KEY/);
    semChave(amb, FALSAS.claude2);
    assert.match(textoDe(await iaCmds.executar(['lista'])), /chave do ambiente \(ANTHROPIC_API_KEY\)/);
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
  }
});

test('ia (v0.100.0): a ajuda em qualquer lugar, um subcomando desconhecido sem eco e argumentos estranhos sem quebrar', async () => {
  for (const args of [['ajuda'], ['--help'], ['chave', '--help'], ['usar', 'claude', '-h']]) {
    const r = await iaCmds.executar(args, { perguntarSegredos: async () => { throw new Error('não devia perguntar'); } });
    assert.equal(r.codigo, 0);
    assert.equal(r.linhas[0].texto, iaCmds.AJUDA[0], args.join(' '));
  }
  assert.match(textoDe(await iaCmds.executar(['claude'])), /Quis dizer: gemini-code ia usar claude\?/);
  const desconhecido = await iaCmds.executar(['abracadabra\u001b[31m']);
  assert.equal(desconhecido.codigo, 1);
  assert.doesNotMatch(textoDe(desconhecido), /abracadabra/);
  const hostis = [{ toString: 1 }, null, 7, ['x'], '__proto__', 'constructor', 'toString'];
  for (const h of hostis) {
    for (const sub of ['chave', 'usar', 'nuvem', 'modelo', 'modelos', 'testar', 'apagar']) {
      const r = await iaCmds.executar([sub, h, h], { perguntarSegredos: async () => [''], ask: async () => 'n', fetchFn: async () => { throw new Error('não devia chamar'); } });
      assert.ok([0, 1].includes(r.codigo), `${sub} ${String(typeof h)}`);
    }
    // o que não é texto vira '' (a lista); um nome que não é subcomando é recusado
    assert.equal((await iaCmds.executar([h])).codigo, typeof h === 'string' ? 1 : 0);
  }
  assert.equal((await iaCmds.executar('não é lista')).codigo, 0, 'sem lista: a lista');
  assert.ok(!Object.prototype.desativado && !Object.prototype.claude, 'nada no Object.prototype');
});

test('quemResponde, descreverModeloDaConversa e iaDoModelo (v0.100.0): o chat diz quem responde de verdade', () => {
  const cfg = { provider: 'hybrid', model: 'gemini-3.6-flash', apiKey: 'x', iaChaves: { claude: FALSAS.claude }, iaModelos: { claude: 'claude-sonnet-5-5' } };
  assert.equal(iaCmds.quemResponde(cfg), 'automático: o modelo local nos pedidos simples e o Gemini (gemini-3.6-flash) nos pesados');
  assert.equal(iaCmds.quemResponde({ ...cfg, apiKey: '', apiKeyLocked: 'cifrada' }), 'automático: o modelo local nos pedidos simples e o Gemini (gemini-3.6-flash) nos pesados', 'a chave trancada conta');
  assert.equal(iaCmds.quemResponde({ ...cfg, provider: 'claude' }), 'o Claude (Anthropic), modelo claude-sonnet-5-5');
  assert.equal(iaCmds.quemResponde({ ...cfg, provider: 'gpt' }), 'o GPT (OpenAI), o modelo mais novo da sua chave');
  assert.equal(iaCmds.quemResponde({ provider: 'gemini', model: 'gemini-3.6-pro' }), 'o Gemini (gemini-3.6-pro)');
  assert.equal(iaCmds.quemResponde({ provider: 'gemini', model: 'x\u001b[2Jy' }), 'o Gemini (x\\x1B[2Jy)');
  const d = (m) => iaCmds.descreverModeloDaConversa(m, cfg);
  assert.equal(d(undefined), iaCmds.quemResponde(cfg));
  assert.equal(d('@claude'), 'o Claude (Anthropic), modelo claude-sonnet-5-5');
  assert.equal(d('claude:claude-haiku-5-5'), 'o Claude (Anthropic), modelo claude-haiku-5-5');
  assert.equal(d('@xai'), 'o Grok (xAI), o modelo mais novo da sua chave');
  assert.equal(d('@gemini'), 'o Gemini (gemini-3.6-flash)');
  assert.equal(d('@cloud'), 'a nuvem: o Gemini (gemini-3.6-flash)');
  assert.equal(d('@local'), 'o modelo local (llama.cpp: local-model)');
  assert.equal(d('gemini-3.6-pro'), 'o Gemini (gemini-3.6-pro)');
  assert.deepEqual(iaCmds.iaDoModelo('claude'), { id: 'claude', modelo: '' });
  assert.deepEqual(iaCmds.iaDoModelo('ChatGPT'), { id: 'gpt', modelo: '' });
  assert.deepEqual(iaCmds.iaDoModelo('claude-opus-5-5'), { id: 'claude', modelo: 'claude-opus-5-5' });
  assert.deepEqual(iaCmds.iaDoModelo('gpt-5.2'), { id: 'gpt', modelo: 'gpt-5.2' });
  assert.deepEqual(iaCmds.iaDoModelo('grok-4'), { id: 'xai', modelo: 'grok-4' });
  for (const [i, nao] of ['gemini-3.6-pro', 'hydrogen', '', 'claude-; rm -rf', null, { toString: 1 }].entries()) assert.equal(iaCmds.iaDoModelo(nao), null, `caso ${i}`);
});

test('a escolha da IA no chat do site (v0.100.0): quem responde primeiro, as outras com chave, o "Voltar ao de antes", o aliado de modelo próprio e nada no modo solo', () => {
  const e = (cfg, o) => iaCmds.escolhasDoChat(cfg, o);
  const r = (lista) => lista.map((x) => `${x.atual ? '*' : ''}${x.valor}=${x.rotulo}${x.fixa ? ' [fixa]' : ''}`);
  // quem responde, em poucas palavras (no automático, o site usa a nuvem quando ela tem chave: src/site/servidor.js modeloDoSite)
  assert.equal(iaCmds.rotuloCurto({}), 'Automático (modelo local)');
  assert.equal(iaCmds.rotuloCurto({ provider: 'hybrid', apiKey: 'x' }), 'Automático (Gemini)');
  assert.equal(iaCmds.rotuloCurto({ provider: 'hybrid', apiKeyLocked: 'cifrada' }), 'Automático (Gemini)', 'a chave trancada conta, como no quemResponde');
  assert.equal(iaCmds.rotuloCurto({ provider: 'hybrid', hybridCloud: 'claude', iaChaves: { claude: FALSAS.claude } }), 'Automático (Claude)');
  assert.equal(iaCmds.rotuloCurto({ provider: 'hybrid', hybridCloud: 'claude' }), 'Automático (modelo local)', 'a nuvem sem chave não responde');
  assert.equal(iaCmds.rotuloCurto({ provider: 'hybrid', hybridCloud: 'openai', openaiApiKey: 'x' }), 'Automático (API OpenAI)');
  assert.equal(iaCmds.rotuloCurto({ provider: 'gemini' }), 'Gemini');
  assert.equal(iaCmds.rotuloCurto({ provider: 'claude' }), 'Claude (Anthropic)');
  assert.equal(iaCmds.rotuloCurto({ provider: 'openrouter' }), 'OpenRouter (vários modelos com uma chave só)');
  assert.equal(iaCmds.rotuloCurto({ provider: 'ollama' }), 'Ollama (local)');
  assert.equal(iaCmds.rotuloCurto({ provider: 'hybrid', modoSolo: true }), 'code-ia (modo solo)');
  for (const estranho of [{ toString: 1 }, ['claude'], 42, '__proto__', 'constructor']) {
    assert.equal(typeof iaCmds.rotuloCurto({ provider: estranho }), 'string', 'um provider estranho nunca quebra');
  }

  // sem outra IA com chave: uma opção só (a página esconde a caixa)
  assert.deepEqual(r(e({ provider: 'hybrid', apiKey: 'x' })), ['*=Automático (Gemini)']);
  // com chaves: quem responde primeiro, depois as outras na ordem da tabela
  const comChaves = { provider: 'hybrid', apiKey: 'x', iaChaves: { gpt: FALSAS.gpt, claude: FALSAS.claude } };
  assert.deepEqual(r(e(comChaves)), ['*=Automático (Gemini)', 'claude=Claude (Anthropic)', 'gpt=GPT (OpenAI)']);
  // com uma delas respondendo: ela primeiro, as outras, e o "Voltar ao de antes" (o provedor de antes da primeira IA)
  assert.deepEqual(r(e({ ...comChaves, provider: 'claude', providerAntesDaIa: 'gemini' })), ['*claude=Claude (Anthropic)', 'gpt=GPT (OpenAI)', 'voltar=Voltar ao de antes: Gemini']);
  assert.deepEqual(r(e({ ...comChaves, provider: 'gpt' })), ['*gpt=GPT (OpenAI)', 'claude=Claude (Anthropic)', 'voltar=Voltar ao de antes: Automático (Gemini)']);
  assert.deepEqual(r(e({ ...comChaves, provider: 'claude', providerAntesDaIa: '__proto__' })).at(-1), 'voltar=Voltar ao de antes: Automático (Gemini)', 'um "de antes" estranho volta ao automático');
  // a IA em uso sem chave (apagada depois) ainda aparece como a atual, e o "Voltar" continua
  assert.deepEqual(r(e({ provider: 'deepseek', apiKey: 'x', iaChaves: { claude: FALSAS.claude } })), ['*deepseek=DeepSeek', 'claude=Claude (Anthropic)', 'voltar=Voltar ao de antes: Automático (Gemini)']);
  // a chave da variável do ambiente conta (como em todo lugar)
  process.env.GROQ_API_KEY = FALSAS.groq;
  try {
    assert.deepEqual(r(e({ provider: 'gemini' })), ['*=Gemini', 'groq=Groq (modelos abertos, muito rápidos)']);
  } finally { delete process.env.GROQ_API_KEY; }
  // no modo solo, nada (só o code-ia responde)
  assert.deepEqual(e({ ...comChaves, modoSolo: true }), []);
  // cada opção que a página oferece é uma que o "usar" aceita, e nenhuma traz a chave
  for (const cfg of [comChaves, { ...comChaves, provider: 'claude', providerAntesDaIa: 'hybrid' }]) {
    for (const op of e(cfg).filter((x) => !x.atual)) assert.ok(iaCmds.planoDeUso(op.valor, cfg).mudar, `"${op.valor}" é aceito pelo usar`);
    const json = JSON.stringify(e(cfg));
    for (const c of [FALSAS.gpt, FALSAS.claude]) assert.ok(!json.includes(c) && !json.includes(c.slice(-12)), 'a chave nunca vai para a página');
  }

  // o aliado de modelo próprio: a escolha não vale para ele, então a lista é só o modelo dele, travada
  assert.deepEqual(r(e(comChaves, { modeloDoAliado: 'gemini-3.6-pro' })), ['*=Modelo do aliado: o Gemini (gemini-3.6-pro) [fixa]']);
  assert.deepEqual(r(e(comChaves, { modeloDoAliado: '@claude' })), ['*=Modelo do aliado: o Claude (Anthropic), modelo claude-opus-5-5 [fixa]'], 'o padrão do Claude');
  assert.deepEqual(r(e(comChaves, { modeloDoAliado: '@gpt' })), ['*=Modelo do aliado: o GPT (OpenAI), o modelo mais novo da sua chave [fixa]']);
  assert.deepEqual(r(e(comChaves, { modeloDoAliado: 'claude:claude-haiku-5-5' })), ['*=Modelo do aliado: o Claude (Anthropic), modelo claude-haiku-5-5 [fixa]']);
  assert.deepEqual(r(e(comChaves, { modeloDoAliado: '@local' })), ['*=Modelo do aliado: o modelo local (llama.cpp: local-model) [fixa]']);
  assert.deepEqual(r(e(comChaves, { modeloDoAliado: '' })), r(e(comChaves)), 'sem modelo próprio, a escolha normal');
  assert.deepEqual(r(e(comChaves, { modeloDoAliado: { toString: 1 } })), r(e(comChaves)), 'um modelo estranho é como nenhum');
  assert.deepEqual(r(e({ provider: 'hybrid', apiKey: 'x' }, { modeloDoAliado: 'gemini-3.6-pro' })), ['*=Automático (Gemini)'], 'sem outra IA com chave, nada a escolher nem a travar');
  // uma chave colada no lugar do modelo do aliado nunca aparece
  for (const colada of [FALSAS.claude, `claude:${FALSAS.claude}`, `@${FALSAS.gpt}`, `openai:${FALSAS.gpt}`, ['abc', 'DEF', '0123456789', 'ghijklmnop'].join('')]) {
    const lista = e(comChaves, { modeloDoAliado: colada });
    assert.deepEqual(r(lista), ['*=Modelo do aliado: o modelo próprio dele [fixa]']);
    assert.equal(iaCmds.modeloDoAliadoParaMostrar(colada, comChaves), 'o modelo próprio dele');
  }
});

test('ias.conferirChave (v0.100.0): nunca guarda nem a lista, e um "Parar" passa adiante', async () => {
  const f = fetchFalso(() => ({ corpo: listaDe('claude-opus-5-5') }));
  const r = await ias.conferirChave('claude', FALSAS.claude, { fetchFn: f });
  assert.deepEqual(r, { ok: true, modelos: 1, motivo: 'o Claude aceitou a chave (1 modelo na lista).' });
  assert.ok(!fs.existsSync(path.join(HOME_FALSO, '.gemini-code', 'config.json')) || !lerConfigDoDisco().iaChaves, 'nada guardado');
  // a lista conferida não fica guardada para a chave de verdade da pessoa
  config.saveConfig({ iaChaves: { claude: FALSAS.claude2 } });
  const depois = fetchFalso(() => ({ corpo: listaDe('outro') }));
  assert.deepEqual(await ias.listarModelos('claude', { fetchFn: depois }), ['outro']);
  assert.equal(depois.chamadas[0].headers['x-api-key'], FALSAS.claude2);
  assert.deepEqual(await ias.conferirChave('claude', FALSAS.claudeOauth, { fetchFn: f }), { ok: false, recusada: true, motivo: ias.problemaNaChave('claude', FALSAS.claudeOauth) });
  assert.equal((await ias.conferirChave('nenhuma', FALSAS.claude)).recusada, true);
  const parar = new AbortController();
  const lenta = (url, opts) => new Promise((_, rejeitar) => opts.signal.addEventListener('abort', () => rejeitar(Object.assign(new Error('parado'), { name: 'AbortError' }))));
  const espera = ias.conferirChave('claude', FALSAS.claude, { fetchFn: lenta, signal: parar.signal });
  parar.abort();
  await assert.rejects(espera, (e) => e.name === 'AbortError');
  assert.equal(ias.normalizarChave('claude', `  export ANTHROPIC_API_KEY="${FALSAS.claude}"  `), FALSAS.claude);
  assert.equal(ias.normalizarChave('claude', `OPENAI_API_KEY=${FALSAS.claude}`), `OPENAI_API_KEY=${FALSAS.claude}`, 'o NOME= de outra IA não sai (é um erro de quem colou)');
  assert.equal(ias.normalizarChave('claude', { toString: 1 }), '');
  assert.equal(ias.normalizarChave('claude', '"'), '"');
});
