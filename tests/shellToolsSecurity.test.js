'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// v0.84.0: a pasta do usuário é temporária (o teste do convidado grava a configuração; nunca a de verdade)
const TEST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-sec-home-'));
process.env.HOME = TEST_HOME;
process.env.USERPROFILE = TEST_HOME;
test.after(() => fs.rmSync(TEST_HOME, { recursive: true, force: true }));
const shellTools = require('../src/tools/shellTools');

test('run_shell redige tokens conhecidos antes de devolver stdout e stderr', { skip: process.platform === 'win32' }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-redact-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const token = 'ghp_' + 'E'.repeat(36);
  const js = 'process.stdout.write("GITHUB_TOKEN=' + token + '"); process.stderr.write(" token=" + "' + token + '")';
  const command = process.execPath + " -e '" + js + "'";
  const output = await shellTools.runCommand(command, {
    timeoutMs: 5000,
    maxBuffer: 1024 * 1024,
    cwd: root
  });

  assert.equal(output.includes(token), false, 'stdout/stderr não podem expor o token original');
  assert.match(output, /segredo omitido/);
});

test('shell_status redige tokens conhecidos salvos no log', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-log-redact-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const token = 'ghp_' + 'G'.repeat(36);
  const log = path.join(root, 'background.log');
  fs.writeFileSync(log, 'iniciado\nGITHUB_TOKEN=' + token + '\nfim\n');

  const output = shellTools.ultimasLinhas(log, 20);
  assert.equal(output.includes(token), false);
  assert.match(output, /segredo omitido/);
});

test('run_shell não herda credenciais nem opções de inicialização do agente', () => {
  const env = shellTools.criarAmbienteShell({
    PATH: '/usr/bin',
    HOME: '/home/test-user',
    JAVA_HOME: '/opt/java',
    GITHUB_TOKEN: 'token-ficticio',
    GEMINI_API_KEY: 'chave-ficticia',
    AWS_SECRET_ACCESS_KEY: 'segredo-ficticio',
    OPENAI_API_KEY: 'chave-ficticia',
    SSH_AUTH_SOCK: '/tmp/agent.sock',
    NODE_OPTIONS: '--require /tmp/inject.js',
    BASH_ENV: '/tmp/profile.sh',
    LD_PRELOAD: '/tmp/inject.so',
    PYTHONPATH: '/tmp/python-inject',
    JAVA_TOOL_OPTIONS: '-javaagent:/tmp/agent.jar'
  });

  assert.deepEqual(env, {
    PATH: '/usr/bin',
    HOME: '/home/test-user',
    JAVA_HOME: '/opt/java'
  });
});

test('run_shell no Termux mantém só o LD_PRELOAD do termux-exec (sem ele, "#!/usr/bin/env node" não roda)', () => {
  // v0.84.0: a junção dos ramos tirava todo LD_PRELOAD do run_shell, e o "npm test" parava de rodar no celular
  const lib = '/data/data/com.termux/files/usr/lib';
  for (const termuxExec of [`${lib}/libtermux-exec.so`, `${lib}/libtermux-exec-ld-preload.so`]) {
    const env = shellTools.criarAmbienteShell({ PATH: '/data/data/com.termux/files/usr/bin', LD_PRELOAD: termuxExec });
    assert.equal(env.LD_PRELOAD, termuxExec);
  }
  for (const outro of [
    '/tmp/inject.so',
    `${lib}/libinject.so`,
    `${lib}/libtermux-exec.so:/tmp/inject.so`,
    `${lib}/../../../../tmp/libtermux-exec.so`,
    `/data/data/com.termux/files/home/libtermux-exec.so`,
  ]) {
    assert.equal(shellTools.criarAmbienteShell({ LD_PRELOAD: outro }).LD_PRELOAD, undefined, outro);
  }
  // só o LD_PRELOAD: outra variável de inicialização com o mesmo caminho continua de fora
  assert.equal(shellTools.criarAmbienteShell({ LD_LIBRARY_PATH: `${lib}/libtermux-exec.so` }).LD_LIBRARY_PATH, undefined);
  // a regra é uma só para o run_shell e o run_checks
  const { criarAmbienteDeTeste } = require('../src/tools/checkTools');
  for (const [valor, passa] of [[`${lib}/libtermux-exec.so`, true], [`${lib}/libinject.so`, false]]) {
    const ambiente = criarAmbienteDeTeste({ PATH: '/usr/bin', LD_PRELOAD: valor });
    try {
      assert.equal(ambiente.env.LD_PRELOAD, passa ? valor : undefined, valor);
    } finally {
      ambiente.cleanup();
    }
  }
});

test('run_shell com sandbox falha fechado quando a sandbox não funciona', async (t) => {
  // v0.84.0: a sandbox é a do src/sandbox.js; aqui ela responde como num sistema sem bwrap (o macOS), e nada roda
  const sandbox = require('../src/sandbox');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-no-bwrap-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const marker = path.join(root, 'NAO_EXECUTAR');
  const output = await shellTools.runCommand(`touch ${JSON.stringify(marker)}`, {
    timeoutMs: 5000,
    maxBuffer: 1024 * 1024,
    cwd: root,
    sandbox: true,
    verificarSandbox: () => sandbox.verificar({ plataforma: 'darwin' }),
  });
  assert.match(output, /Execução bloqueada: sandbox obrigatório indisponível/);
  assert.equal(fs.existsSync(marker), false, 'nenhum comando pode rodar fora do sandbox');
});

test('run_shell do convidado: cwd fora do projeto é bloqueado antes de perguntar', async (t) => {
  // v0.84.0: só o convidado fica preso ao projeto (o dono escolhe a pasta, e o comando pede confirmação)
  const config = require('../src/config');
  const security = require('../src/security');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-outside-cwd-'));
  const projeto = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-projeto-'));
  const cwdAntes = process.cwd();
  t.after(() => {
    security.clearSession();
    process.chdir(cwdAntes);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(projeto, { recursive: true, force: true });
  });
  config.saveConfig({ apiKeyLocked: security.encriptar('K', 'dono'), apiKeyLockedGuest: security.encriptar('K', 'convidado'), apiKey: '' });
  process.chdir(projeto);
  assert.equal(security.unlock('convidado'), true);
  const output = await shellTools.execute('run_shell', { command: 'echo NAO_EXECUTAR', cwd: root });
  assert.match(output, /^Execução bloqueada: Bloqueado: a sessão de convidado só lê arquivos dentro do projeto/);
});
