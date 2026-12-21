'use strict';
// v0.73.0: o modo Ultra (src/ultra.js), o "Continuar" depois de um erro e a aba Chaves do site. O que precisa valer:
//   - o Ultra usa o "pro" mais novo que a chave enxerga (ou o da config), pensando no máximo; fora do Gemini, só o
//     pensamento; sem cota para o pro ("limit: 0"), roda de novo com o de sempre e avisa — mas nunca depois de já ter
//     mostrado texto, nem depois de a pessoa parar;
//   - um erro do modelo no meio de um pedido devolve o que já foi feito (as ferramentas que rodaram), com a marca de
//     interrompido; o site guarda isso e oferece o "Continuar";
//   - a aba Chaves diz só SE há chave (nunca o valor); o app do Google entra colado (o JSON) ou digitado, só o tipo
//     "App para computador", com limite de tentativas, e a chave secreta nunca volta na resposta.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-ultra-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../src/ultra');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const LISTA = [{ name: 'gemini-2.5-pro' }, { name: 'gemini-3.6-flash' }, { name: 'gemini-3.6-pro' }, { name: 'gemini-3.6-flash-lite' }];

test('o modelo Ultra: o pro mais novo da chave (lido uma vez por dia), o da config, e nada fora do Gemini', async () => {
  U._esquecer();
  let leituras = 0;
  let agora = 1000;
  const listar = async () => { leituras++; return LISTA; };
  const cfg = { apiKey: 'K', provider: 'hybrid' };
  assert.equal(await U.modeloUltra(cfg, { listar, agora: () => agora }), 'gemini-3.6-pro');
  assert.equal(await U.modeloUltra(cfg, { listar, agora: () => agora }), 'gemini-3.6-pro');
  assert.equal(leituras, 1, 'a lista guardada');
  agora += 24 * 60 * 60 * 1000 + 1;
  await U.modeloUltra(cfg, { listar, agora: () => agora });
  assert.equal(leituras, 2, 'um dia depois, lê de novo');
  assert.equal(await U.modeloUltra({ ...cfg, modeloUltra: 'gemini-2.5-pro' }, { listar }), 'gemini-2.5-pro');
  for (const outro of [{ ...cfg, provider: 'llamacpp' }, { ...cfg, provider: 'ollama' }, { ...cfg, hybridCloud: 'openai' }, { provider: 'gemini' }, null]) {
    assert.equal(await U.modeloUltra(outro, { listar }), null, JSON.stringify(outro));
  }
  // um nome estranho na config não vira modelo
  U._esquecer();
  assert.equal(await U.modeloUltra({ ...cfg, modeloUltra: '../x' }, { listar }), 'gemini-3.6-pro');
  U._esquecer();
  await assert.rejects(U.modeloUltra(cfg, { listar: async () => { throw new Error('sem rede'); } }), /sem rede/);
});

test('rodarUltra: sem cota para o pro, roda com o de sempre e avisa; depois de mostrar texto ou de parar, não', async () => {
  const semCota = Object.assign(new Error('[Gemini] (HTTP 429 RESOURCE_EXHAUSTED) ... limit: 0, model: gemini-3.6-pro'));
  const pedidos = [];
  const avisos = [];
  const r = await U.rodarUltra({ pro: 'gemini-3.6-pro', padrao: 'gemini-3.6-flash', rodar: async (m) => { pedidos.push(m); if (m === 'gemini-3.6-pro') throw semCota; return 'ok'; }, avisar: (t) => avisos.push(t) });
  assert.equal(r, 'ok');
  assert.deepEqual(pedidos, ['gemini-3.6-pro', 'gemini-3.6-flash']);
  assert.match(avisos[0], /gemini-3\.6-pro não tem cota na sua chave .* usei o modelo de sempre, pensando no máximo/);
  await assert.rejects(U.rodarUltra({ pro: 'p', padrao: 'f', rodar: async () => { throw semCota; }, emitiu: () => true }), /limit: 0/, 'já mostrou texto: não repete');
  await assert.rejects(U.rodarUltra({ pro: 'p', padrao: 'f', rodar: async () => { throw semCota; }, parado: () => true }), /limit: 0/);
  await assert.rejects(U.rodarUltra({ pro: 'p', padrao: 'f', rodar: async () => { throw new Error('HTTP 500'); } }), /HTTP 500/, 'outro erro não troca de modelo');
  // v0.83.0: a cota do dia do pro acabou (o erro de verdade de src/gemini.js): também roda com o de sempre, e avisa
  const { erroDaApi } = require('../src/gemini');
  const doDia = erroDaApi({ status: 429, model: 'gemini-3.6-pro', contexto: 'Erro ao chamar o modelo', data: { error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded ... limit: 50. Please retry in 33s.', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '50' }] }] } } });
  assert.equal(U.cotaDoDia(doDia), true);
  assert.equal(U.cotaDoDia(semCota), false);
  const avisosDia = [];
  const pedidosDia = [];
  assert.equal(await U.rodarUltra({ pro: 'gemini-3.6-pro', padrao: 'gemini-3.6-flash', rodar: async (m) => { pedidosDia.push(m); if (m === 'gemini-3.6-pro') throw doDia; return 'ok'; }, avisar: (t) => avisosDia.push(t) }), 'ok');
  assert.deepEqual(pedidosDia, ['gemini-3.6-pro', 'gemini-3.6-flash']);
  assert.deepEqual(avisosDia, ['A cota do dia do gemini-3.6-pro acabou: usei o modelo de sempre, pensando no máximo.']);
  await assert.rejects(U.rodarUltra({ pro: 'p', padrao: 'f', rodar: async () => { throw doDia; }, emitiu: () => true }), (e) => e === doDia, 'já mostrou texto: não repete');
  const sem = [];
  assert.equal(await U.rodarUltra({ pro: null, padrao: undefined, rodar: async (m) => { sem.push(m); return 'x'; } }), 'x');
  assert.deepEqual(sem, [undefined], 'sem o pro: o roteador escolhe');
  assert.equal(U.semCota(new Error('limit: 0')), true);
  assert.equal(U.semCota(new Error('limit: 20')), false);
});

test('o agente: o pensamento do Ultra vai ao provedor; um erro no meio devolve o que já foi feito, com a marca de interrompido', async () => {
  const { runOnce, AVISO_ERRO } = require('../src/agent');
  const vistos = [];
  let chamada = 0;
  const chatWithTools = async (args) => {
    vistos.push(args.modoPensamento);
    chamada++;
    if (chamada === 1) return { functionCalls: () => [{ name: 'read_file', args: { path: 'a.txt' }, id: 'c1' }], text: () => '', rawParts: () => [{ functionCall: { name: 'read_file', args: { path: 'a.txt' }, id: 'c1' } }] };
    throw new Error('[Gemini] servidor indisponível (HTTP 503)');
  };
  const deps = { loadConfig: () => ({ model: 'm' }), getAllDeclarations: async () => [{ name: 'read_file' }], buildSystemInstruction: () => 'sistema', chatWithTools, execute: async () => 'conteúdo de a.txt' };
  let erro;
  try { await runOnce('lê o a.txt e resume', { deps, modoPensamento: 'alto' }); } catch (e) { erro = e; }
  assert.match(erro.message, /HTTP 503/);
  assert.deepEqual(vistos, ['alto', 'alto']);
  const h = erro.historicoParcial;
  assert.ok(Array.isArray(h));
  assert.deepEqual(h[0], { role: 'user', parts: [{ text: 'lê o a.txt e resume' }] });
  assert.ok(h.some((m) => m.parts.some((p) => p.functionResponse && p.functionResponse.response.result === 'conteúdo de a.txt')), 'a ferramenta que rodou fica');
  assert.deepEqual(h.at(-1), { role: 'model', parts: [{ text: AVISO_ERRO }] });
  assert.equal(require('../src/site/servidor').AVISO_ERRO, AVISO_ERRO, 'o site conhece a mesma marca');
  // sem o Ultra, o provedor não recebe nada
  const sem = [];
  await runOnce('oi', { deps: { ...deps, chatWithTools: async (a) => { sem.push('modoPensamento' in a); return { functionCalls: () => [], text: () => 'olá' }; } } });
  assert.deepEqual(sem, [false]);
});

test('o Gemini: o modo do Ultra vira o pensamento alto só neste pedido (a config continua a mesma)', async () => {
  fs.writeFileSync(path.join(HOME, '.gemini-code', 'config.json'), JSON.stringify({ apiKey: 'K', model: 'gemini-3.6-flash', configVersion: 99 }));
  const corpos = [];
  const antes = global.fetch;
  global.fetch = async (url, init) => { corpos.push(JSON.parse(init.body)); return { ok: true, status: 200, headers: new Headers(), json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }] }) }; };
  try {
    const { chatWithTools } = require('../src/gemini');
    await chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], modoPensamento: 'alto' });
    assert.deepEqual(corpos[0].generationConfig, { thinkingConfig: { thinkingLevel: 'high' } });
    await chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
    assert.equal(corpos[1].generationConfig, undefined, 'sem o Ultra: o modelo decide (o padrão "auto")');
    await chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }], modoPensamento: 'turbo' });
    assert.equal(corpos[2].generationConfig, undefined, 'um modo desconhecido é ignorado');
    assert.equal(require('../src/config').loadConfig().pensamento, undefined);
  } finally {
    global.fetch = antes;
  }
});

// ---------------------------------------------------------------------------
// O site
// ---------------------------------------------------------------------------
test('site (conversarComAgente): o Ultra manda o pro e o pensamento alto; sem cota, o de sempre com um aviso; o modelo do aliado vale', async () => {
  const site = require('../src/site/servidor');
  const pedidos = [];
  const runOnce = async (texto, o) => {
    pedidos.push({ modelName: o.modelName, modoPensamento: o.modoPensamento });
    if (o.modelName === 'gemini-3.6-pro') throw new Error('[Gemini] (HTTP 429) limit: 0, model: gemini-3.6-pro');
    return { text: 'ok', history: [] };
  };
  const conversar = site.conversarComAgente({ runOnce, loadConfig: () => ({ apiKey: 'K', provider: 'hybrid' }), modeloUltra: async () => 'gemini-3.6-pro' });
  const alertas = [];
  const r = await conversar('pensa', { historico: [], onText: () => {}, onFerramenta: () => {}, onAlerta: (t) => alertas.push(t), ultra: true });
  assert.equal(r.texto, 'ok');
  assert.deepEqual(pedidos, [{ modelName: 'gemini-3.6-pro', modoPensamento: 'alto' }, { modelName: '@cloud', modoPensamento: 'alto' }]);
  assert.match(alertas[0], /não tem cota na sua chave/);
  pedidos.length = 0;
  await conversar('normal', { historico: [], onText: () => {}, onFerramenta: () => {}, onAlerta: () => {} });
  assert.deepEqual(pedidos, [{ modelName: '@cloud', modoPensamento: undefined }], 'sem o Ultra, nada muda');
  pedidos.length = 0;
  await conversar('rápido', { historico: [], onText: () => {}, onFerramenta: () => {}, onAlerta: () => {}, rapido: true });
  assert.deepEqual(pedidos, [{ modelName: '@cloud', modoPensamento: 'baixo' }], 'resposta rápida pede menos pensamento');
  // sem a lista (offline): só o pensamento no máximo
  pedidos.length = 0;
  const offline = site.conversarComAgente({ runOnce, loadConfig: () => ({ apiKey: 'K', provider: 'hybrid' }), modeloUltra: async () => { throw new Error('sem rede'); } });
  await offline('pensa', { historico: [], onText: () => {}, onFerramenta: () => {}, onAlerta: () => {}, ultra: true });
  assert.deepEqual(pedidos, [{ modelName: '@cloud', modoPensamento: 'alto' }]);
});

function pedir(porta, caminho, corpo, token) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, ...(token ? { authorization: `Bearer ${token}` } : {}) } }, (res) => {
      let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => resolve({ status: res.statusCode, corpo: c }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}
async function subir(t, opcoes) {
  const site = require('../src/site/servidor');
  const token = 'u'.repeat(32);
  const s = site.criarServidorSite({ token, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  return async (caminho, corpo, { semToken = false } = {}) => { const r = await pedir(porta, caminho, corpo, semToken ? null : token); let j = {}; try { j = JSON.parse(r.corpo); } catch { /* ndjson */ } return { status: r.status, j, bruto: r.corpo }; };
}

test('site: o pedido Ultra chega ao agente; um erro no meio guarda o que já foi feito e oferece o "Continuar"', async (t) => {
  const { AVISO_ERRO } = require('../src/agent');
  const vistos = [];
  let vez = 0;
  const conversar = async (texto, o) => {
    vistos.push({ texto, ultra: o.ultra === true });
    vez++;
    if (vez === 1) {
      o.onFerramenta('read_file');
      const e = new Error('[Gemini] servidor indisponível (HTTP 503)');
      e.historicoParcial = [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ functionCall: { name: 'read_file', args: {} } }] }, { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: { result: 'x' } } }] }, { role: 'model', parts: [{ text: AVISO_ERRO }] }];
      throw e;
    }
    o.onText('Continuei e terminei.');
    return { texto: 'Continuei e terminei.', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Continuei e terminei.' }] }] };
  };
  const api = await subir(t, { conversar });
  const r = await api('/api/conversa', { texto: 'lê o arquivo', ultra: true });
  const eventos = r.bruto.trim().split('\n').map((l) => JSON.parse(l));
  const erro = eventos.find((e) => e.tipo === 'erro');
  assert.equal(erro.continuar, true);
  assert.match(erro.texto, /HTTP 503/);
  assert.ok(eventos.some((e) => e.tipo === 'conversa'), 'a conversa ficou guardada com o que já tinha sido feito');
  assert.deepEqual(vistos[0], { texto: 'lê o arquivo', ultra: true });
  let h = JSON.parse((await api('/api/historico', {})).bruto);
  assert.deepEqual(h.mensagens.map((m) => [m.quem, m.ferramentas || [], Boolean(m.interrompido), Boolean(m.erro)]), [['voce', [], false, false], ['agente', ['read_file'], false, true]], 'parou por erro, não pela pessoa');
  // o "Continuar": a página manda o texto fixo, com o histórico que ficou
  await api('/api/conversa', { texto: 'Continue de onde parou.' });
  assert.deepEqual(vistos[1], { texto: 'Continue de onde parou.', ultra: false });
  h = JSON.parse((await api('/api/historico', {})).bruto);
  assert.equal(h.mensagens.at(-1).texto, 'Continuei e terminei.');
  // um erro sem o parcial (antes de qualquer coisa) não oferece o Continuar
  const api2 = await subir(t, { conversar: async () => { throw new Error('sem conexão'); } });
  const r2 = await api2('/api/conversa', { texto: 'oi' });
  assert.equal(r2.bruto.trim().split('\n').map((l) => JSON.parse(l)).find((e) => e.tipo === 'erro').continuar, undefined);
});

test('site: a aba Chaves diz só SE há chave; o app do Google entra colado ou digitado, e a chave secreta nunca volta', async (t) => {
  const C = require('../src/google/conta');
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'chaves', 'google.json'), fetchFn: async () => { throw new Error('sem rede'); } });
  const ID = '123456789012-abcdefgh12345678.apps.googleusercontent.com';
  const SEGREDO = 'GOCSPX-segredoQueNaoVolta_123';
  const api = await subir(t, { google: { conta }, chaves: { estado: () => ({ configurada: true, precisa: false, protegida: false }) } });
  assert.equal((await api('/api/chaves/estado', {}, { semToken: true })).status, 401);
  let e = await api('/api/chaves/estado', {});
  assert.deepEqual(e.j, { gemini: { configurada: true, precisa: false, protegida: false }, google: { configurado: false, conectado: false, servicos: [] } });
  // o JSON baixado do Google (o tipo certo)
  let r = await api('/api/chaves/google', { json: JSON.stringify({ installed: { client_id: ID, client_secret: SEGREDO, redirect_uris: ['http://localhost'] } }) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.j, { ok: true, mudou: true });
  assert.ok(!r.bruto.includes(SEGREDO));
  e = await api('/api/chaves/estado', {});
  assert.equal(e.j.google.configurado, true);
  assert.ok(!e.bruto.includes(SEGREDO) && !e.bruto.includes(ID), 'o estado não mostra nem o ID nem a chave');
  // o mesmo de novo: nada muda; digitado também vale
  r = await api('/api/chaves/google', { id: ID, segredo: SEGREDO });
  assert.deepEqual(r.j, { ok: true, mudou: false });
  // o tipo errado e o lixo
  r = await api('/api/chaves/google', { json: JSON.stringify({ web: { client_id: ID, client_secret: SEGREDO } }) });
  assert.equal(r.status, 400);
  assert.match(r.j.erro, /Aplicativo da Web/);
  assert.ok(!r.bruto.includes(SEGREDO));
  assert.equal((await api('/api/chaves/google', { json: '{estragado' })).status, 400);
  assert.equal((await api('/api/chaves/google', { id: 'nao-e-um-id', segredo: SEGREDO })).status, 400);
  assert.equal((await api('/api/chaves/google', {})).status, 400);
  // o limite de tentativas
  let ultimo;
  for (let i = 0; i < 12; i++) ultimo = await api('/api/chaves/google', { id: 'x', segredo: 'y' });
  assert.equal(ultimo.status, 429);
  // o arquivo da conta continua 0600 e com a chave só lá
  if (process.platform !== 'win32') assert.equal(fs.statSync(conta.caminho).mode & 0o777, 0o600);
});
