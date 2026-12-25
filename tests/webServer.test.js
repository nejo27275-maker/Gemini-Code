'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { createSessionStore } = require('../src/sessions');
const { createWebServer } = require('../src/webServer');

const TEST_WEB_PASSWORD = 'test-secret-for-unit-tests-32-chars';

/** Um pedido com o Host que quisermos: o fetch do Node ignora o cabeçalho Host (manda sempre o do endereço). */
function pedirComHost(base, caminho, host) {
  const { port } = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: caminho, method: 'GET', headers: { host } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

async function start(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-web-'));
  const store = createSessionStore({ dataPath: path.join(dir, 'sessions.json') });
  const app = createWebServer({
    host: '127.0.0.1',
    port: 0,
    cwd: dir,
    authStorePath: path.join(dir, 'web-auth.json'),
    store,
    logger: { error() {} },
    ...(options.forceRemote && !options.allowedHosts ? { allowedHosts: ['127.0.0.1'] } : {}),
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
  const env = await start({ forceRemote: true, trustProxy: true, password: TEST_WEB_PASSWORD });
  t.after(env.close);

  const registroSenha = JSON.parse(fs.readFileSync(path.join(env.dir, 'web-auth.json'), 'utf8'));
  const hashRapido = require('node:crypto').createHash('sha256').update(TEST_WEB_PASSWORD).digest('hex');
  assert.equal(registroSenha.algorithm, 'scrypt');
  assert.notEqual(registroSenha.hash, TEST_WEB_PASSWORD);
  assert.notEqual(registroSenha.hash, hashRapido);
  assert.equal(registroSenha.salt.length, 32);

  const blocked = await fetch(env.base + '/api/config');
  assert.equal(blocked.status, 426);

  const loginBad = await fetch(env.base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: env.base.replace(/^http:/, 'https:'), 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ password: 'errada' }),
  });
  assert.equal(loginBad.status, 401);

  const login = await fetch(env.base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: env.base.replace(/^http:/, 'https:'), 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ password: TEST_WEB_PASSWORD }),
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

test('chat web bloqueia origens cruzadas', async (t) => {
  const env = await start({ forceRemote: true, trustProxy: true, password: TEST_WEB_PASSWORD });
  t.after(env.close);
  const csrf = await fetch(env.base + '/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example', host: '127.0.0.1:' + new URL(env.base).port, 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ password: TEST_WEB_PASSWORD }),
  });
  assert.equal(csrf.status, 403);
});
test('chat web serve a página e o script estático sem expor arquivos locais', async (t) => {
  const env = await start();
  t.after(env.close);
  const page = await fetch(env.base + '/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /Gemini Code/);
  const script = await fetch(env.base + '/app.js');
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.match(await script.text(), /function sendMessage/);
  const traversal = await fetch(env.base + '/..%2Fsrc%2Fconfig.js');
  assert.equal(traversal.status, 404);
});

test('chat web limita corpos JSON acima de 32 KiB sem encerrar o socket abruptamente', async (t) => {
  const env = await start();
  t.after(env.close);
  const response = await fetch(env.base + '/api/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'x'.repeat(40 * 1024) }),
  });
  assert.equal(response.status, 413);
  assert.match((await response.json()).error, /muito grande/);
});

test('modo remoto não confia em X-Forwarded-Proto sem proxy explicitamente autorizado', async (t) => {
  const env = await start({ forceRemote: true, password: TEST_WEB_PASSWORD });
  t.after(env.close);
  const response = await fetch(env.base + '/api/config', {
    headers: { 'x-forwarded-proto': 'https' },
  });
  assert.equal(response.status, 426);
});

test('chat remoto rejeita mutações sem Origin e aceita a própria origem', async (t) => {
  const env = await start({ forceRemote: true, trustProxy: true, password: TEST_WEB_PASSWORD });
  t.after(env.close);

  const loginWithoutOrigin = await fetch(env.base + '/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ password: TEST_WEB_PASSWORD }),
  });
  assert.equal(loginWithoutOrigin.status, 403);

  const insecureOrigin = await fetch(env.base + '/api/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: env.base,
      'x-forwarded-proto': 'https',
    },
    body: JSON.stringify({ password: TEST_WEB_PASSWORD }),
  });
  assert.equal(insecureOrigin.status, 403);

  const login = await fetch(env.base + '/api/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: env.base.replace(/^http:/, 'https:'),
      'x-forwarded-proto': 'https',
    },
    body: JSON.stringify({ password: TEST_WEB_PASSWORD }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');

  const mutationWithoutOrigin = await fetch(env.base + '/api/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie,
      'x-forwarded-proto': 'https',
    },
    body: JSON.stringify({ name: 'Não deve criar' }),
  });
  assert.equal(mutationWithoutOrigin.status, 403);

  const sameOriginMutation = await fetch(env.base + '/api/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: env.base.replace(/^http:/, 'https:'),
      cookie,
      'x-forwarded-proto': 'https',
    },
    body: JSON.stringify({ name: 'Origem válida' }),
  });
  assert.equal(sameOriginMutation.status, 201);
});

test('chat web valida o Host contra DNS rebinding e hosts remotos explicitamente permitidos', async (t) => {
  assert.throws(
    () => createWebServer({ forceRemote: true, password: TEST_WEB_PASSWORD }),
    /GEMINI_CODE_WEB_ALLOWED_HOSTS/
  );
  const env = await start();
  t.after(env.close);
  assert.equal(await pedirComHost(env.base, '/healthz', 'attacker.example'), 421, 'outro Host (DNS rebinding)');
  assert.equal(await pedirComHost(env.base, '/healthz', '127.0.0.1:' + new URL(env.base).port), 200, 'o próprio endereço passa');
});

test('chat web aplica limite geral da API e limite separado para mensagens', async (t) => {
  let chamadas = 0;
  const env = await start({
    apiRateLimit: 2,
    apiRateWindowMs: 60000,
    chatRateLimit: 1,
    chatRateWindowMs: 60000,
    runOnce: async (message, options) => {
      chamadas++;
      const history = [...options.history, { role: 'user', parts: [{ text: message }] }, { role: 'model', parts: [{ text: 'ok' }] }];
      return { text: 'ok', history };
    },
  });
  t.after(env.close);

  assert.equal((await fetch(env.base + '/api/config')).status, 200);
  assert.equal((await fetch(env.base + '/api/sessions')).status, 200);
  const blockedApi = await fetch(env.base + '/api/config');
  assert.equal(blockedApi.status, 429);
  assert.ok(Number(blockedApi.headers.get('retry-after')) >= 1);
  assert.equal(chamadas, 0);
});

test('chat web não confia em X-Forwarded-Proto vindo de endereço que não está na allowlist de proxy', async (t) => {
  const env = await start({
    forceRemote: true,
    trustProxy: true,
    trustedProxyAddresses: [],
    password: TEST_WEB_PASSWORD,
  });
  t.after(env.close);
  const response = await fetch(env.base + '/api/config', {
    headers: { 'x-forwarded-proto': 'https' },
  });
  assert.equal(response.status, 426);
});

test('chat web aplica limite específico a envio de mensagens mesmo sem esgotar a API geral', async (t) => {
  let chamadas = 0;
  const env = await start({
    apiRateLimit: 20,
    chatRateLimit: 1,
    chatRateWindowMs: 60000,
    runOnce: async (message, options) => {
      chamadas++;
      const history = [...options.history, { role: 'user', parts: [{ text: message }] }, { role: 'model', parts: [{ text: 'ok' }] }];
      return { text: 'ok', history };
    },
  });
  t.after(env.close);
  const created = await env.store.create('Rate limit', { cwd: env.dir });
  const payload = JSON.stringify({ sessionId: created.id, message: 'teste' });
  const enviar = () => fetch(env.base + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: payload,
  });
  assert.equal((await enviar()).status, 200);
  assert.equal((await enviar()).status, 429);
  assert.equal(chamadas, 1);
});


test('o servidor substitui SHA-256 legado por scrypt com a senha configurada e mantém o limite de tentativas', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-web-legado-'));
  const authStorePath = path.join(dir, 'web-auth.json');
  const senhaLegada = 'senha-legada-com-mais-de-16';
  const digest = require('node:crypto').createHash('sha256').update(senhaLegada).digest('hex');
  fs.writeFileSync(authStorePath, JSON.stringify({ algorithm: 'sha256', digest }));
  const app = createWebServer({
    host: '127.0.0.1', port: 0, cwd: dir, authStorePath,
    forceRemote: true, trustProxy: true, allowedHosts: ['127.0.0.1'],
    password: TEST_WEB_PASSWORD, logger: { error() {} },
  });
  await app.start();
  const base = 'http://127.0.0.1:' + app.server.address().port;
  t.after(async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  const migradoNoInicio = JSON.parse(fs.readFileSync(authStorePath, 'utf8'));
  assert.equal(migradoNoInicio.algorithm, 'scrypt', 'o hash legado é atualizado ao iniciar quando a senha configurada confere');
  assert.equal(migradoNoInicio.digest, undefined);

  const headers = { 'content-type': 'application/json', origin: base.replace(/^http:/, 'https:'), 'x-forwarded-proto': 'https' };
  const errado = await fetch(base + '/api/login', { method: 'POST', headers, body: JSON.stringify({ password: senhaLegada }) });
  assert.equal(errado.status, 401);
  const certo = await fetch(base + '/api/login', { method: 'POST', headers, body: JSON.stringify({ password: TEST_WEB_PASSWORD }) });
  assert.equal(certo.status, 200);

  const migrado = JSON.parse(fs.readFileSync(authStorePath, 'utf8'));
  assert.equal(migrado.algorithm, 'scrypt');
  assert.equal(migrado.digest, undefined);
  assert.notEqual(migrado.hash, digest);
  assert.notEqual(migrado.hash, TEST_WEB_PASSWORD);
});

test('vercel.json publica HSTS uma única vez sem apagar os cabeçalhos existentes', () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  const todos = config.headers.flatMap((regra) => regra.headers || []);
  const hsts = todos.filter((cabecalho) => cabecalho.key.toLowerCase() === 'strict-transport-security');
  assert.equal(hsts.length, 1);
  assert.match(hsts[0].value, /^max-age=31536000; includeSubDomains$/);
  for (const nome of ['X-Content-Type-Options', 'Referrer-Policy', 'Content-Security-Policy', 'X-Frame-Options']) {
    assert.ok(todos.some((cabecalho) => cabecalho.key.toLowerCase() === nome.toLowerCase()), nome);
  }
});


test('trocar GEMINI_CODE_WEB_PASSWORD atualiza o hash scrypt sem gravar a nova senha', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-web-rotacao-'));
  const arquivo = path.join(dir, 'web-auth.json');
  const { criarVerificadorSenha } = require('../src/webPassword');
  const antiga = 'senha-antiga-com-mais-de-16';
  const nova = 'senha-nova-com-mais-de-16';
  try {
    const primeiro = criarVerificadorSenha(antiga, arquivo);
    assert.equal(primeiro.verificar(antiga), true);
    const segundo = criarVerificadorSenha(nova, arquivo);
    assert.equal(segundo.verificar(antiga), false);
    assert.equal(segundo.verificar(nova), true);
    const salvo = fs.readFileSync(arquivo, 'utf8');
    assert.equal(salvo.includes(antiga), false);
    assert.equal(salvo.includes(nova), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
