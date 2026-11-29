'use strict';
// Protege segredos do ambiente contra subprocessos MCP, além do actions.log e URL de mídia.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-vazamento-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;

const test = require('node:test');
const assert = require('node:assert/strict');
const mcpClient = require('../src/tools/mcpClient');
const { logAcao, LOG_PATH } = require('../src/decisionLog');
const { mascararSegredos } = require('../src/securityScan');

const CHAVE_GOOGLE = 'AIza' + 'Sy'.repeat(17) + 'X'; // fictícia, formato de chave Google
const CHAVE_OPENAI = 'sk-' + 'a1B2'.repeat(10);

test('MCP herda somente ambiente básico; segredos precisam estar explícitos no mcp.json', async () => {
  const antes = { ...process.env };
  Object.assign(process.env, { GEMINI_API_KEY: CHAVE_GOOGLE, GEMINI_CODE_OPENAI_KEY: CHAVE_OPENAI, ROUTINE_API_TOKEN: 'x'.repeat(30), GITHUB_TOKEN_DE_TESTE: 'mantido' });
  const c = new mcpClient.McpConnection('env', { command: process.execPath, args: [path.join(__dirname, 'fixtures', 'fake-env-mcp.js')], env: { EXPLICITA: 'do-mcp-json', GITHUB_TOKEN_DE_TESTE: 'autorizado-no-mcp-json' } });
  try {
    c.start();
    await c.initialize();
    const r = await c.callTool('ler_env', { nomes: ['GEMINI_API_KEY', 'GEMINI_CODE_OPENAI_KEY', 'ROUTINE_API_TOKEN', 'GITHUB_TOKEN_DE_TESTE', 'EXPLICITA', 'PATH', 'HOME', 'NODE_OPTIONS'] });
    const env = JSON.parse(r.content[0].text);
    assert.equal(env.GEMINI_API_KEY, null);
    assert.equal(env.GEMINI_CODE_OPENAI_KEY, null);
    assert.equal(env.ROUTINE_API_TOKEN, null);
    assert.equal(env.GITHUB_TOKEN_DE_TESTE, 'autorizado-no-mcp-json', 'token só é enviado por configuração explícita');
    assert.equal(env.EXPLICITA, 'do-mcp-json', 'o env do mcp.json continua valendo');
    assert.ok(env.PATH);
    assert.equal(env.HOME, HOME_FALSO);
    assert.equal(env.NODE_OPTIONS, null, 'opções capazes de injetar módulos não são herdadas');
  } finally {
    c.stop();
    for (const k of Object.keys(process.env)) if (!(k in antes)) delete process.env[k];
    Object.assign(process.env, antes);
  }
});


test('allowlist de ambiente MCP remove tokens e opções de inicialização implícitas', () => {
  const ambiente = mcpClient.ambienteSemSegredosDoGeminiCode({
    PATH: '/usr/bin',
    HOME: '/home/teste',
    LANG: 'pt_BR.UTF-8',
    GITHUB_TOKEN: 'token-ficticio',
    AWS_ACCESS_KEY_ID: 'chave-ficticia',
    NODE_OPTIONS: '--require arquivo-injetado.js',
    GEMINI_API_KEY: 'chave-ficticia',
  });
  assert.deepEqual(ambiente, { PATH: '/usr/bin', HOME: '/home/teste', LANG: 'pt_BR.UTF-8' });
});

test('mascararSegredos: chaves conhecidas, Bearer e atribuição; texto comum intacto', () => {
  const t = mascararSegredos(`curl -H "Authorization: Bearer ${'t0k3n'.repeat(6)}" -d key=${CHAVE_GOOGLE} ${CHAVE_OPENAI}`);
  assert.doesNotMatch(t, new RegExp(CHAVE_GOOGLE));
  assert.doesNotMatch(t, new RegExp(CHAVE_OPENAI));
  assert.doesNotMatch(t, /t0k3nt0k3nt0k3nt0k3n/);
  assert.match(t, /AIza…\[segredo omitido\]/);
  assert.equal(mascararSegredos('npm test && git status'), 'npm test && git status');
  assert.equal(mascararSegredos(''), '');
});

test('actions.log não guarda chave em texto puro', () => {
  logAcao({ tool: 'run_shell', args: { command: `curl -H "x-goog-api-key: ${CHAVE_GOOGLE}" https://exemplo` }, resultado: `resposta com ${CHAVE_OPENAI}` });
  const log = fs.readFileSync(LOG_PATH, 'utf8');
  assert.doesNotMatch(log, new RegExp(CHAVE_GOOGLE));
  assert.doesNotMatch(log, new RegExp(CHAVE_OPENAI));
  assert.match(log, /segredo omitido/);
});

test('actions.log: segredo em atribuição dentro dos args (aspas escapadas pelo JSON) também é mascarado', () => {
  // Revisão adversarial da v0.41.0: a máscara rodava depois do JSON.stringify, e password = "..." virava password = \"...\".
  const SENHA = 'SenhaFicticiaDeTeste1234567890abc';
  logAcao({ tool: 'write_file', args: { path: '.env.local', content: `password = "${SENHA}"\napi_key: '${SENHA}x'` }, resultado: 'ok' });
  const log = fs.readFileSync(LOG_PATH, 'utf8');
  assert.doesNotMatch(log, new RegExp(SENHA));
  assert.match(log, /Senh…\[segredo omitido\]/);
});

test('mídia (Veo): a chave vai no cabeçalho, nunca na URL', async () => {
  const config = require('../src/config');
  config.saveConfig({ apiKey: CHAVE_GOOGLE });
  const chamadas = [];
  const fetchOriginal = global.fetch;
  global.fetch = async (url, opts = {}) => {
    chamadas.push({ url: String(url), headers: opts.headers || {} });
    return { ok: true, status: 200, json: async () => ({ name: 'operations/x', done: true, response: {} }) };
  };
  try {
    await require('../src/tools/mediaTools').makeVideo('um gato', HOME_FALSO).catch(() => {});
  } finally { global.fetch = fetchOriginal; }
  assert.ok(chamadas.length >= 1, 'deveria ter chamado a API');
  for (const c of chamadas) {
    assert.doesNotMatch(c.url, /key=/);
    assert.equal(c.headers['x-goog-api-key'], CHAVE_GOOGLE);
  }
});
