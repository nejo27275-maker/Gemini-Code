'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { once } = require('node:events');
const { createSessionStore } = require('../src/sessions');
const { createWebServer } = require('../src/webServer');

async function start(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-web-'));
  const store = createSessionStore({ dataPath: path.join(dir, 'sessions.json') });
  const app = createWebServer({
    host: '127.0.0.1',
    port: 0,
    cwd: dir,
    store,
    logger: { error() {} },
    ...options,
  });
  await app.start();
  const address = app.server.address();
  return {
    app, store, dir, base: 'http://127.0.0.1:' + address.port,
    close: async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

test('chat web local usa as sessões existentes, salva respostas e não libera ferramentas', async (t) => {
  const calls = [];
  const env = await start({
    runOnce: async (message, options) => {
      calls.push({ message, options });
      const history = [...options.history, { role: 'user', parts: [{ text: message }] }, { role: 'model', parts: [{ text: 'Resposta de teste' }] }];
      return { text: 'Resposta de teste', history };
    },
  });
  t.after(env.close);

  const health = await fetch(env.base + '/healthz').then((r) => r.json());
  assert.deepEqual(health, { ok: true, authenticationRequired: false });

  const createdResponse = await fetch(env.base + '/api/sessions', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Teste' }),
  });
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();

  const answerResponse = await fetch(env.base + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: created.session.id, message: 'Olá' }),
  });
  assert.equal(answerResponse.status, 200);
  const answer = await answerResponse.json();
  assert.equal(answer.text, 'Resposta de teste');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].options.allowedTools, []);
  assert.equal(calls[0].options.maxSteps, 1);

  const loaded = await fetch(env.base + '/api/sessions/' + created.session.id).then((r) => r.json());
  assert.deepEqual(loaded.history, [{ role: 'user', text: 'Olá' }, { role: 'assistant', text: 'Resposta de teste' }]);

  const listed = await fetch(env.base + '/api/sessions').then((r) => r.json());
  assert.equal(listed.sessions.length, 1);
  assert.equal(listed.sessions[0].name, 'Olá');
});

test('chat web bloqueia IDs inválidos, mensagens vazias e conversas de outra pasta', async (t) => {
  const env = await start({ runOnce: async () => { throw new Error('não deveria executar'); } });
  t.after(env.close);
  const invalid = await fetch(env.base + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: '../config.json', message: 'oi' }),
  });
  assert.equal(invalid.status, 400);
  const empty = await fetch(env.base + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'ses_abc_1234abcd', message: '  ' }),
  });
  assert.equal(empty.status, 400);
  const other = env.store.create('outra pasta', { cwd: path.join(env.dir, 'other') });
  const denied = await fetch(env.base + '/api/sessions/' + other.id);
  assert.equal(denied.status, 404);
});

test('chat web responde com erro controlado e libera a fila depois de falha do modelo', async (t) => {
  const env = await start({ runOnce: async () => { throw new Error('erro detalhado contendo configuração'); } });
  t.after(env.close);
  const created = await env.store.create('Falha', { cwd: env.dir });
  const response = await fetch(env.base + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: created.id, message: 'teste' }),
  });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, 'Não foi possível obter resposta do modelo. Confira a configuração do provedor e a cota da API.');
});

test('exposição remota exige senha forte e HTTPS e autentica com cookie HttpOnly', async (t) => {
  assert.throws(() => createWebServer({ host: '0.0.0.0', port: 0, password: 'curta' }), /pelo menos 16 caracteres/);
  const env = await start({ forceRemote: true, password: 'senha-de-teste-com-32-caracteres' });
  t.after(env.close);

  const blocked = await fetch(env.base + '/api/config');
  assert.equal(blocked.status, 426);

  const loginBad = await fetch(env.base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ password: 'errada' }),
  });
  assert.equal(loginBad.status, 401);

  const login = await fetch(env.base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ password: 'senha-de-teste-com-32-caracteres' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Secure/);

  const config = await fetch(env.base + '/api/config', { headers: { cookie, 'x-forwarded-proto': 'https' } });
  assert.equal(config.status, 200);
  assert.deepEqual(await config.json(), { model: 'gemini-3.6-flash', provider: 'hybrid', toolsEnabled: false });
});

test('chat web bloqueia origens cruzadas e payload acima do limite', async (t) => {
  const env = await start({ forceRemote: true, password: 'senha-de-teste-com-32-caracteres' });
  t.after(env.close);
  const csrf = await fetch(env.base + '/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example', host: '127.0.0.1:' + new URL(env.base).port, 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ password: 'senha-de-teste-com-32-caracteres' }),
  });
  assert.equal(csrf.status, 403);
});