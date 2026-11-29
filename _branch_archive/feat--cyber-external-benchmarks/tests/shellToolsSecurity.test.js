'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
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

test('run_shell com sandbox falha fechado se Bubblewrap não estiver disponível', { skip: process.platform !== 'linux' }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-no-bwrap-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const binDir = path.join(root, 'bin');
  fs.mkdirSync(binDir);
  fs.symlinkSync('/bin/sh', path.join(binDir, 'sh'));
  const marker = path.join(root, 'NAO_EXECUTAR');
  const previousPath = process.env.PATH;
  process.env.PATH = binDir;
  try {
    const output = await shellTools.runCommand(`touch ${JSON.stringify(marker)}`, {
      timeoutMs: 5000,
      maxBuffer: 1024 * 1024,
      cwd: root,
      sandbox: true
    });
    assert.match(output, /Execução bloqueada: sandbox obrigatório indisponível/);
    assert.equal(fs.existsSync(marker), false, 'nenhum comando pode rodar fora do sandbox');
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  }
});


test('run_shell bloqueia cwd fora do workspace antes de pedir confirmação', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-outside-cwd-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const output = await shellTools.execute('run_shell', { command: 'echo NAO_EXECUTAR', cwd: root });
  assert.match(output, /Execução bloqueada: Bloqueado: ferramentas de leitura da IA/);
});
