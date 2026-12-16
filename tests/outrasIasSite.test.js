'use strict';
// v0.100.0: o cartão "Outras IAs" da página Chaves do site (as rotas /api/chaves/ias/*). O que precisa valer:
//   - o estado diz só SE há chave e de onde ela vem (guardada ou de uma variável do ambiente), o modelo e quem
//     responde agora: nunca o valor de uma chave;
//   - guardar confere a chave com a empresa antes (a lista de modelos, no endereço oficial, com redirect: 'error'):
//     uma recusada (401) nunca fica; sem internet (ou 403, 429...) fica com o aviso; a chave nunca volta numa resposta,
//     num erro ou no log; um pedido por vez e um limite de tentativas;
//   - usar e voltar fazem o mesmo que o "gemini-code ia usar" (o provedor de antes guardado), nunca sem chave, nunca no
//     modo solo e nunca durante uma resposta; apagar só a guardada; o modelo e a lista de modelos da chave;
//   - ids e textos estranhos dão 400 em português (nunca 500 nem o texto do V8).
// A internet é um fetch falso (fetchIas): nada sai daqui.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-ias-site-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
const AMBIENTES = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY'];
for (const v of AMBIENTES) delete process.env[v];
delete process.env.GEMINI_CODE_SOLO;
delete process.env.GEMINI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const ias = require('../src/ias');
const config = require('../src/config');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade)
const parte = 'chaveficticiadeteste0123456789';
const FALSAS = {
  claude: ['sk', 'ant', 'api03', parte].join('-'),
  claude2: ['sk', 'ant', 'api03', 'outra', parte].join('-'),
  gpt: ['sk', 'proj', parte].join('-'),
  groq: ['gsk', parte].join('_'),
  openrouter: ['sk', 'or', 'v1', parte].join('-'),
};
const TODAS = Object.values(FALSAS);
const INTERNO = /Cannot convert|TypeError|ERR_INVALID_ARG_TYPE|object Object|undefined/;

function semChave(texto, onde) {
  for (const c of TODAS) {
    assert.ok(!texto.includes(c), `${onde}: a chave nunca aparece`);
    assert.ok(!texto.includes(c.slice(-12)), `${onde}: nem um pedaço dela`);
  }
}

/** Um fetch falso: `responder(url, opts)` devolve { status, corpo } ou um Error; guarda cada chamada. */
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

function zerar() {
  ias._testes.esquecer();
  config.saveConfig({ iaChaves: undefined, iaModelos: undefined, provider: undefined, providerAntesDaIa: undefined, hybridCloud: undefined, modoSolo: undefined });
  for (const v of AMBIENTES) delete process.env[v];
  delete process.env.GEMINI_CODE_SOLO;
}
test.beforeEach(zerar);

const TOKEN = 'i'.repeat(32);
function pedir(porta, caminho, corpo) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, authorization: `Bearer ${TOKEN}` } }, (res) => {
      let c = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { c += d; });
      res.on('end', () => { let j = {}; try { j = JSON.parse(c); } catch { /* ndjson */ } resolve({ status: res.statusCode, j, bruto: c }); });
    });
    req.on('error', reject);
    req.end(dados);
  });
}
async function subir(t, opcoes = {}) {
  const site = require('../src/site/servidor');
  const logs = [];
  const s = site.criarServidorSite({
    token: TOKEN, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false,
    log: (l) => logs.push(String(l)), conversar: async () => ({ texto: 'ok', historico: [] }), ...opcoes,
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const api = (caminho, corpo) => pedir(porta, caminho, corpo);
  api.logs = logs;
  api.porta = porta;
  return api;
}
const daIa = (estado, id) => estado.ias.find((x) => x.id === id);

test('site: o estado das outras IAs diz só SE há chave e de onde ela vem, o modelo e quem responde agora', async (t) => {
  const api = await subir(t);
  const r = await api('/api/chaves/ias/estado', {});
  assert.equal(r.status, 200, r.bruto);
  assert.deepEqual(r.j.ias.map((x) => x.id), ias.IDS);
  for (const x of r.j.ias) {
    assert.equal(x.chave, null, x.id);
    assert.equal(x.emUso, false);
    assert.equal(typeof x.ondePegar, 'string');
  }
  assert.equal(daIa(r.j, 'claude').rotulo, 'Claude (Anthropic)');
  assert.equal(daIa(r.j, 'claude').modelo, 'claude-opus-5-5');
  assert.equal(daIa(r.j, 'claude').prefixo, 'sk-ant-api');
  assert.equal(daIa(r.j, 'gpt').modelo, '', 'o GPT escolhe o mais novo da lista da chave');
  assert.equal(daIa(r.j, 'openrouter').rotulo, 'OpenRouter (vários modelos com uma chave só)');
  assert.equal(r.j.outra, false);
  assert.equal(r.j.solo, false);
  assert.match(r.j.agora, /^o modelo local — falta a chave da nuvem do automático, o Gemini/);
  // a do ambiente aparece com o nome da variável (nunca o valor), e a guardada vale mais
  process.env.ANTHROPIC_API_KEY = FALSAS.claude2;
  const amb = await api('/api/chaves/ias/estado', {});
  assert.equal(daIa(amb.j, 'claude').chave, 'ambiente');
  assert.equal(daIa(amb.j, 'claude').variavel, 'ANTHROPIC_API_KEY');
  semChave(amb.bruto, 'estado');
  config.saveConfig({ iaChaves: { claude: FALSAS.claude } });
  const guardada = await api('/api/chaves/ias/estado', {});
  assert.equal(daIa(guardada.j, 'claude').chave, 'guardada');
  assert.equal(daIa(guardada.j, 'claude').variavel, undefined);
  semChave(guardada.bruto, 'estado');
  // sem o token: 401, como toda rota
  const semToken = await new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: api.porta, path: '/api/chaves/ias/estado', method: 'POST', headers: { host: `127.0.0.1:${api.porta}`, 'content-type': 'application/json' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.end('{}');
  });
  assert.equal(semToken, 401);
});

test('site: guardar confere a chave com a empresa antes; a recusada nunca fica; sem internet fica com o aviso; a chave nunca volta nem vai para o log', async (t) => {
  let resposta = { status: 401, corpo: { error: { message: `a chave ${FALSAS.claude} não vale` } } };
  const fetchIas = fetchFalso(() => resposta);
  const api = await subir(t, { fetchIas });
  // recusada (401): nada guardado, e nem o corpo da resposta (que repete a chave) aparece
  let r = await api('/api/chaves/ias/guardar', { id: 'claude', chave: FALSAS.claude });
  assert.equal(r.status, 400, r.bruto);
  assert.match(r.j.erro, /^Nada foi guardado: Claude: a chave foi recusada \(401\)/);
  semChave(r.bruto, 'recusada');
  assert.equal(ias.chaveCom('claude', config.loadConfig()).origem, null);
  // o pedido foi ao endereço oficial, com a chave só no cabeçalho e sem seguir redirecionamento
  assert.equal(fetchIas.chamadas[0].url, 'https://api.anthropic.com/v1/models?limit=1000');
  assert.equal(fetchIas.chamadas[0].headers['x-api-key'], FALSAS.claude);
  assert.equal(fetchIas.chamadas[0].redirect, 'error');
  assert.equal(fetchIas.chamadas[0].temSinal, true, 'com prazo');
  // aceita: guardada, colada com o que costuma vir junto (aspas, "export NOME=")
  resposta = { status: 200, corpo: listaDe('claude-opus-5-5', 'claude-sonnet-5-5') };
  r = await api('/api/chaves/ias/guardar', { id: 'claude', chave: `export ANTHROPIC_API_KEY="${FALSAS.claude}"` });
  assert.equal(r.status, 200, r.bruto);
  assert.equal(r.j.conferida, true);
  assert.equal(r.j.motivo, 'o Claude aceitou a chave (2 modelos na lista).');
  assert.equal(daIa(r.j.estado, 'claude').chave, 'guardada');
  semChave(r.bruto, 'guardada');
  assert.equal(config.loadConfig().iaChaves.claude, FALSAS.claude, 'guardada sem o "export" e as aspas');
  // sem internet: guardada, com o aviso (o primeiro pedido avisa se ela estiver errada)
  resposta = new TypeError('fetch failed');
  r = await api('/api/chaves/ias/guardar', { id: 'gpt', chave: FALSAS.gpt });
  assert.equal(r.status, 200, r.bruto);
  assert.equal(r.j.conferida, false);
  assert.match(r.j.motivo, /não consegui falar com api\.openai\.com \(sem conexão\)/);
  assert.equal(config.loadConfig().iaChaves.gpt, FALSAS.gpt);
  // 429 da empresa: também fica, com o motivo
  resposta = { status: 429, corpo: {} };
  r = await api('/api/chaves/ias/guardar', { id: 'groq', chave: FALSAS.groq });
  assert.equal(r.status, 200);
  assert.match(r.j.motivo, /limite de pedidos por minuto \(429\)/);
  // a chave de outra empresa no lugar errado: recusada antes de qualquer pedido, sem repetir a chave
  const antes = fetchIas.chamadas.length;
  r = await api('/api/chaves/ias/guardar', { id: 'gpt', chave: FALSAS.groq });
  assert.equal(r.status, 400);
  assert.equal(r.j.erro, 'Nada foi guardado: isso parece uma chave do Groq (modelos abertos, muito rápidos), não do GPT.');
  semChave(r.bruto, 'outra empresa');
  r = await api('/api/chaves/ias/guardar', { id: 'claude', chave: 'curta' });
  assert.equal(r.status, 400);
  assert.match(r.j.erro, /não parece uma chave de API/);
  r = await api('/api/chaves/ias/guardar', { id: 'claude', chave: '   ' });
  assert.equal(r.status, 400);
  assert.equal(r.j.erro, 'cole a chave primeiro: nada foi guardado');
  assert.equal(fetchIas.chamadas.length, antes, 'nada saiu para a internet');
  // o log diz o que aconteceu, sem a chave
  assert.ok(api.logs.some((l) => l === '[site] chave do Claude guardada (conferida com a empresa)'), api.logs.join('\n'));
  assert.ok(api.logs.some((l) => l === '[site] chave do GPT guardada (não deu para conferir agora)'), api.logs.join('\n'));
  semChave(api.logs.join('\n'), 'log');
});

test('site: guardar confere uma chave por vez e tem limite de tentativas', async (t) => {
  let soltar;
  const espera = new Promise((r) => { soltar = r; });
  const fetchIas = fetchFalso(async () => { await espera; return { status: 200, corpo: listaDe('claude-opus-5-5') }; });
  const api = await subir(t, { fetchIas });
  const primeira = api('/api/chaves/ias/guardar', { id: 'claude', chave: FALSAS.claude });
  for (let i = 0; i < 50 && !fetchIas.chamadas.length; i++) await new Promise((r) => setTimeout(r, 20));
  let segunda;
  try { segunda = await api('/api/chaves/ias/guardar', { id: 'claude', chave: FALSAS.claude2 }); } finally { soltar(); }
  assert.equal(segunda.status, 409);
  assert.equal(segunda.j.erro, 'já estou conferindo uma chave');
  assert.equal((await primeira).status, 200);
  assert.equal(config.loadConfig().iaChaves.claude, FALSAS.claude, 'a segunda não passou por cima');
  // 10 conferências em 10 minutos; a 11ª espera
  const api2 = await subir(t, { fetchIas: fetchFalso(() => ({ status: 401, corpo: {} })) });
  let ultimo;
  for (let i = 0; i < 11; i++) ultimo = await api2('/api/chaves/ias/guardar', { id: 'claude', chave: FALSAS.claude });
  assert.equal(ultimo.status, 429);
  assert.equal(ultimo.j.erro, 'tentativas demais: espere alguns minutos');
});

test('site: usar e voltar fazem o mesmo que o "gemini-code ia usar"; nunca sem chave, no modo solo ou durante uma resposta', async (t) => {
  let soltar = null;
  const conversar = async (texto, o) => {
    await new Promise((r) => { soltar = r; });
    return { texto: 'ok', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
  };
  const api = await subir(t, { conversar });
  let r = await api('/api/chaves/ias/usar', { id: 'claude' });
  assert.equal(r.status, 409);
  assert.equal(r.j.erro, 'falta a chave do Claude: guarde a chave primeiro');
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, gpt: FALSAS.gpt }, provider: 'gemini' });
  r = await api('/api/chaves/ias/usar', { id: 'claude' });
  assert.equal(r.status, 200, r.bruto);
  assert.equal(r.j.estado.agora, 'o Claude (Anthropic), modelo claude-opus-5-5');
  assert.equal(r.j.estado.outra, true);
  assert.equal(daIa(r.j.estado, 'claude').emUso, true);
  let cfg = config.loadConfig();
  assert.equal(cfg.provider, 'claude');
  assert.equal(cfg.providerAntesDaIa, 'gemini');
  // do Claude para o GPT: o "de antes" continua o Gemini
  r = await api('/api/chaves/ias/usar', { id: 'gpt' });
  assert.equal(r.status, 200);
  assert.equal(config.loadConfig().providerAntesDaIa, 'gemini');
  semChave(r.bruto, 'usar');
  assert.ok(api.logs.includes('[site] agora responde: o GPT (OpenAI), o modelo mais novo da sua chave'), api.logs.join('\n'));
  // durante uma resposta: nada muda (a resposta termina mesmo se uma conferência falhar, senão o servidor não fecha)
  const conversa = api('/api/conversa', { texto: 'oi' });
  for (let i = 0; i < 100 && !soltar; i++) await new Promise((res) => setTimeout(res, 20));
  assert.ok(soltar, 'a resposta começou');
  try {
    r = await api('/api/chaves/ias/usar', { id: 'voltar' });
    assert.equal(r.status, 409);
    assert.equal(r.j.erro, 'espere a resposta terminar para trocar de IA');
    assert.equal((await api('/api/chaves/ias/apagar', { id: 'gpt' })).status, 409);
    assert.equal((await api('/api/chaves/ias/modelo', { id: 'gpt', modelo: 'gpt-5' })).status, 409);
    assert.equal(config.loadConfig().provider, 'gpt');
  } finally {
    soltar();
    await conversa;
  }
  // voltar: o provedor de antes da primeira IA
  r = await api('/api/chaves/ias/usar', { id: 'voltar' });
  assert.equal(r.status, 200, r.bruto);
  cfg = config.loadConfig();
  assert.equal(cfg.provider, 'gemini');
  assert.equal(cfg.providerAntesDaIa, undefined);
  assert.equal(r.j.estado.outra, false);
  r = await api('/api/chaves/ias/usar', { id: 'hibrido' });
  assert.equal(r.status, 200, r.bruto);
  assert.equal(config.loadConfig().provider, 'hybrid');
  // o modo solo: só o code-ia responde
  process.env.GEMINI_CODE_SOLO = '1';
  r = await api('/api/chaves/ias/usar', { id: 'claude' });
  assert.equal(r.status, 409);
  assert.match(r.j.erro, /modo solo está ligado/);
  const estadoSolo = await api('/api/chaves/ias/estado', {});
  assert.equal(estadoSolo.j.solo, true);
  assert.match(estadoSolo.j.agora, /^o code-ia/);
  delete process.env.GEMINI_CODE_SOLO;
  // só o id da tabela e as três palavras (nada de apelido nem de chave no lugar do nome)
  for (const alvo of ['chatgpt', FALSAS.claude, 'local', '']) {
    r = await api('/api/chaves/ias/usar', { id: alvo });
    assert.equal(r.status, 400, alvo === FALSAS.claude ? 'a chave' : alvo);
    assert.equal(r.j.erro, 'IA desconhecida');
    semChave(r.bruto, 'usar com a chave no lugar do nome');
  }
});

test('site: a escolha da IA no topo do chat vem do servidor; com um aliado de modelo próprio aberto, só o modelo dele, travada', async (t) => {
  // aliados de mentira: "revisor" tem modelo próprio, "simples" não, "colado" tem uma chave no lugar do modelo
  const conversar = async (texto, o) => ({ texto: 'ok', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] });
  const MODELOS = { revisor: 'gemini-3.6-pro', simples: '', colado: `claude:${FALSAS.claude}` };
  const sumidos = new Set(); // removidos ou estragados depois de abertos: não dá para reler
  let relerQuebra = false;
  const aliados = {
    listar: () => Object.keys(MODELOS).map((nome) => ({ nome, descricao: '' })),
    abrir: (nome) => (nome ? { nome, conversar, sugestoes: null, modelo: MODELOS[nome] } : { nome: null, conversar, sugestoes: null }),
    modeloDe: (nome) => {
      if (relerQuebra) throw new Error('falhou ao reler');
      return sumidos.has(nome) ? null : MODELOS[nome];
    },
  };
  const api = await subir(t, { conversar, aliados });
  const escolhas = async () => {
    const r = await api('/api/chaves/ias/estado', {});
    assert.equal(r.status, 200, r.bruto);
    semChave(r.bruto, 'estado');
    return { lista: r.j.escolhas.map((e) => `${e.atual ? '*' : ''}${e.valor}=${e.rotulo}${e.fixa ? ' [fixa]' : ''}`), aliado: r.j.aliadoComModelo };
  };
  assert.deepEqual(await escolhas(), { lista: ['*=Automático (modelo local)'], aliado: undefined }, 'sem outra IA com chave: nada a escolher');
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, gpt: FALSAS.gpt }, provider: 'gemini' });
  const normal = ['*=Gemini', 'claude=Claude (Anthropic)', 'gpt=GPT (OpenAI)'];
  assert.deepEqual(await escolhas(), { lista: normal, aliado: undefined });
  // trocar pela caixa é o "usar" de sempre: a lista volta com a nova primeiro e o "Voltar ao de antes"
  let r = await api('/api/chaves/ias/usar', { id: 'claude' });
  assert.equal(r.status, 200, r.bruto);
  assert.deepEqual(r.j.estado.escolhas.map((e) => e.valor), ['claude', 'gpt', 'voltar']);
  assert.equal(r.j.estado.escolhas.at(-1).rotulo, 'Voltar ao de antes: Gemini');
  r = await api('/api/chaves/ias/usar', { id: 'voltar' });
  assert.equal(r.status, 200, r.bruto);
  assert.deepEqual(await escolhas(), { lista: normal, aliado: undefined });
  // o aliado com modelo próprio: a escolha não vale para ele
  assert.equal((await api('/api/aliado', { nome: 'revisor' })).status, 200);
  assert.deepEqual(await escolhas(), { lista: ['*=Modelo do aliado: o Gemini (gemini-3.6-pro) [fixa]'], aliado: 'revisor' });
  // uma conversa com ele fica guardada (para abrir de novo depois)
  assert.equal((await api('/api/conversa', { texto: 'oi revisor' })).status, 200);
  // o aliado sem modelo próprio e o agente geral: a escolha de sempre
  assert.equal((await api('/api/aliado', { nome: 'simples' })).status, 200);
  assert.deepEqual(await escolhas(), { lista: normal, aliado: undefined });
  assert.equal((await api('/api/aliado', { nome: null })).status, 200);
  assert.deepEqual(await escolhas(), { lista: normal, aliado: undefined });
  // abrir pela lista a conversa com o aliado de modelo próprio trava a caixa de novo
  const lista = await api('/api/conversas/lista', {});
  const doRevisor = (lista.j.conversas || []).find((c) => c.aliado === 'revisor');
  assert.ok(doRevisor, lista.bruto);
  assert.equal((await api('/api/conversas/abrir', { id: doRevisor.id })).status, 200);
  assert.deepEqual(await escolhas(), { lista: ['*=Modelo do aliado: o Gemini (gemini-3.6-pro) [fixa]'], aliado: 'revisor' });
  // uma chave colada no lugar do modelo do aliado nunca vai para a página
  assert.equal((await api('/api/aliado', { nome: 'colado' })).status, 200);
  assert.deepEqual(await escolhas(), { lista: ['*=Modelo do aliado: o modelo próprio dele [fixa]'], aliado: 'colado' });
  // cada mensagem relê o aliado (um "aliados editar" com o site aberto vale na hora): a caixa relê também
  const doRevisorAberto = ['*=Modelo do aliado: o Gemini (gemini-3.6-pro) [fixa]'];
  assert.equal((await api('/api/aliado', { nome: 'revisor' })).status, 200);
  MODELOS.revisor = '';
  assert.deepEqual(await escolhas(), { lista: normal, aliado: undefined }, 'o modelo próprio saiu: a escolha volta a valer para ele');
  MODELOS.revisor = '@claude';
  assert.deepEqual(await escolhas(), { lista: ['*=Modelo do aliado: o Claude (Anthropic), modelo claude-opus-5-5 [fixa]'], aliado: 'revisor' });
  // removido ou estragado depois de aberto (sem como reler): a conversa segue com a versão aberta, e a caixa também
  sumidos.add('revisor');
  assert.deepEqual(await escolhas(), { lista: doRevisorAberto, aliado: 'revisor' });
  sumidos.clear();
  relerQuebra = true;
  assert.deepEqual(await escolhas(), { lista: doRevisorAberto, aliado: 'revisor' }, 'reler falhou: o de quando ele foi aberto');
  relerQuebra = false;
  // o aliado aberto sem modelo que ganha um trava; sumido depois, volta ao de quando abriu (sem modelo: destrava)
  assert.equal((await api('/api/aliado', { nome: 'simples' })).status, 200);
  MODELOS.simples = 'gpt:gpt-5.2';
  assert.deepEqual(await escolhas(), { lista: ['*=Modelo do aliado: o GPT (OpenAI), modelo gpt-5.2 [fixa]'], aliado: 'simples' }, 'ganhou um modelo próprio: trava');
  sumidos.add('simples');
  assert.deepEqual(await escolhas(), { lista: normal, aliado: undefined });
});

test('site: o aliado do começo (gemini-code site --aliado NOME) com modelo próprio também trava a escolha da IA', async (t) => {
  config.saveConfig({ iaChaves: { claude: FALSAS.claude } });
  const api = await subir(t, { aliado: 'revisor', modeloDoAliado: 'claude:claude-haiku-5-5' });
  const r = await api('/api/chaves/ias/estado', {});
  assert.equal(r.status, 200, r.bruto);
  assert.deepEqual(r.j.escolhas, [{ valor: '', rotulo: 'Modelo do aliado: o Claude (Anthropic), modelo claude-haiku-5-5', atual: true, fixa: true }]);
  assert.equal(r.j.aliadoComModelo, 'revisor');
  // o agora (o cartão da página Chaves) continua dizendo quem responde pelo config
  assert.match(r.j.agora, /^o modelo local|^automático/);
});

test('site: apagar só a chave guardada (a do ambiente fica onde está) e avisa quando ela respondia', async (t) => {
  const api = await subir(t);
  let r = await api('/api/chaves/ias/apagar', { id: 'claude' });
  assert.equal(r.status, 404);
  assert.equal(r.j.erro, 'não há chave do Claude guardada');
  process.env.ANTHROPIC_API_KEY = FALSAS.claude2;
  r = await api('/api/chaves/ias/apagar', { id: 'claude' });
  assert.equal(r.status, 409);
  assert.match(r.j.erro, /ela vem da variável ANTHROPIC_API_KEY/);
  semChave(r.bruto, 'apagar do ambiente');
  delete process.env.ANTHROPIC_API_KEY;
  config.saveConfig({ iaChaves: { claude: FALSAS.claude, gpt: FALSAS.gpt }, provider: 'claude', providerAntesDaIa: 'hybrid', hybridCloud: 'claude' });
  r = await api('/api/chaves/ias/apagar', { id: 'claude' });
  assert.equal(r.status, 200, r.bruto);
  assert.deepEqual(r.j.avisos, [
    'O Claude era quem respondia: sem a chave, os pedidos vão falhar. Toque em "Voltar ao de antes".',
    'O Claude era a nuvem do automático: troque no terminal com gemini-code ia nuvem gemini.',
  ]);
  assert.deepEqual(config.loadConfig().iaChaves, { gpt: FALSAS.gpt }, 'a outra chave ficou');
  assert.equal(daIa(r.j.estado, 'claude').chave, null);
  semChave(r.bruto, 'apagar');
  assert.ok(api.logs.includes('[site] chave do Claude apagada deste aparelho'));
  // a última: o campo some do config
  r = await api('/api/chaves/ias/apagar', { id: 'gpt' });
  assert.equal(r.status, 200);
  assert.equal(config.loadConfig().iaChaves, undefined);
});

test('site: o modelo de cada IA e a lista de modelos que a chave enxerga', async (t) => {
  let resposta = { status: 200, corpo: listaDe('gpt-4.1', 'gpt-5', 'gpt-5.2', 'gpt-5.2-mini', 'o3') };
  const fetchIas = fetchFalso(() => resposta);
  const api = await subir(t, { fetchIas });
  let r = await api('/api/chaves/ias/modelos', { id: 'gpt' });
  assert.equal(r.status, 409);
  assert.equal(r.j.erro, 'falta a chave do GPT: guarde a chave primeiro');
  assert.equal(fetchIas.chamadas.length, 0);
  config.saveConfig({ iaChaves: { gpt: FALSAS.gpt } });
  r = await api('/api/chaves/ias/modelos', { id: 'gpt' });
  assert.equal(r.status, 200, r.bruto);
  assert.deepEqual(r.j, { modelos: ['gpt-4.1', 'gpt-5', 'gpt-5.2', 'gpt-5.2-mini', 'o3'], total: 5, emUso: 'gpt-5.2', naLista: true });
  assert.equal(fetchIas.chamadas[0].url, 'https://api.openai.com/v1/models');
  assert.equal(fetchIas.chamadas[0].headers.Authorization, `Bearer ${FALSAS.gpt}`);
  // trocar o modelo; um nome estranho não muda nada; vazio volta ao padrão
  r = await api('/api/chaves/ias/modelo', { id: 'gpt', modelo: 'gpt-5' });
  assert.equal(r.status, 200, r.bruto);
  assert.equal(daIa(r.j.estado, 'gpt').modelo, 'gpt-5');
  assert.equal(daIa(r.j.estado, 'gpt').escolhido, true);
  r = await api('/api/chaves/ias/modelo', { id: 'gpt', modelo: '../etc/passwd x' });
  assert.equal(r.status, 400);
  assert.match(r.j.erro, /^Nada mudou: nome de modelo inválido/);
  assert.equal(config.loadConfig().iaModelos.gpt, 'gpt-5');
  // a chave colada no campo do modelo (o erro mais provável de quem cola): recusada, sem guardar e sem voltar na resposta
  for (const colada of [FALSAS.gpt, FALSAS.claude2, FALSAS.groq]) {
    r = await api('/api/chaves/ias/modelo', { id: 'gpt', modelo: colada });
    assert.equal(r.status, 400);
    assert.equal(r.j.erro, 'Nada mudou: isso parece uma chave, não o nome de um modelo. A chave vai em: gemini-code ia chave gpt (ou no campo "A chave" da página Chaves).');
    semChave(r.bruto, 'modelo com cara de chave');
  }
  assert.equal(config.loadConfig().iaModelos.gpt, 'gpt-5');
  assert.equal(fetchIas.chamadas.length, 1, 'nenhum pedido com a chave colada');
  r = await api('/api/chaves/ias/modelo', { id: 'gpt', modelo: '' });
  assert.equal(r.status, 200);
  assert.equal(config.loadConfig().iaModelos, undefined);
  assert.equal(daIa(r.j.estado, 'gpt').escolhido, false);
  // a recusa da empresa vira um texto fixo (nunca o corpo da resposta)
  resposta = { status: 401, corpo: { error: { message: `chave ${FALSAS.gpt} inválida` } } };
  r = await api('/api/chaves/ias/modelos', { id: 'gpt' });
  assert.equal(r.status, 502);
  assert.equal(r.j.erro, 'GPT: a chave foi recusada (401): confira se copiou a chave inteira e se ela ainda existe.');
  semChave(r.bruto, 'modelos');
});

test('site: ids e textos estranhos nas rotas das outras IAs dão 400/404 em português, nunca 500', async (t) => {
  const fetchIas = fetchFalso(() => ({ status: 200, corpo: listaDe('x') }));
  const api = await subir(t, { fetchIas });
  const HOSTIL = { toString: 1, valueOf: 1 };
  const casos = [
    ['/api/chaves/ias/guardar', { id: HOSTIL, chave: FALSAS.claude }, 400],
    ['/api/chaves/ias/guardar', { id: '__proto__', chave: FALSAS.claude }, 400],
    ['/api/chaves/ias/guardar', { id: 'constructor', chave: FALSAS.claude }, 400],
    ['/api/chaves/ias/guardar', { id: ['claude'], chave: FALSAS.claude }, 400],
    ['/api/chaves/ias/guardar', { id: 'claude', chave: HOSTIL }, 400],
    ['/api/chaves/ias/guardar', { id: 'claude', chave: [FALSAS.claude] }, 400],
    ['/api/chaves/ias/usar', { id: HOSTIL }, 400],
    ['/api/chaves/ias/usar', { id: 'toString' }, 400],
    ['/api/chaves/ias/apagar', { id: '__proto__' }, 400],
    ['/api/chaves/ias/modelo', { id: 'gpt', modelo: HOSTIL }, 400],
    ['/api/chaves/ias/modelo', { id: 'hasOwnProperty', modelo: 'x' }, 400],
    ['/api/chaves/ias/modelos', { id: HOSTIL }, 400],
    ['/api/chaves/ias/qualquer', {}, 404],
  ];
  for (const [caminho, corpo, status] of casos) {
    const r = await api(caminho, corpo);
    assert.equal(r.status, status, `${caminho}: ${r.bruto}`);
    assert.doesNotMatch(r.bruto, INTERNO, caminho);
    semChave(r.bruto, caminho);
  }
  assert.equal(fetchIas.chamadas.length, 0, 'nada saiu para a internet');
  assert.equal(config.loadConfig().iaChaves, undefined, 'nada foi guardado');
  assert.equal(Object.prototype.desativado, undefined);
});
