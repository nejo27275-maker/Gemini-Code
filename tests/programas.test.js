'use strict';
// v0.107.0: abrir um programa pelo nome, em cada sistema (src/programas.js comoIniciar). No Windows, o npx e o npm são
// ".cmd": o Node se recusa a abri-los direto, e os servidores MCP que começam com "npx" nunca ligavam lá.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { comoIniciar, acharPrograma } = require('../src/programas');
const { realDoDisco } = require('../src/caminhos');

const NODE = 'C:\\Program Files\\nodejs';
const env = { SystemRoot: 'C:\\Windows', PATH: `relativa;C:\\Windows\\System32;${NODE};C:\\Meus Programas` };
const noWindows = (existem, comando, args = []) => comoIniciar(comando, args, { env, plataforma: 'win32', pode: (p) => existem.includes(p) });

test('fora do Windows, o programa abre do jeito que veio', () => {
  for (const plataforma of ['linux', 'darwin', 'android']) {
    assert.deepEqual(comoIniciar('npx', ['-y', 'x', 1], { plataforma, pode: () => { throw new Error('não precisa procurar'); } }), { arquivo: 'npx', args: ['-y', 'x', '1'], opcoes: {} });
  }
});

test('Windows: o npx roda pelo Node dele; um .exe, pelo caminho inteiro; o que não existe volta como veio', () => {
  const npm = [`${NODE}\\npx.cmd`, `${NODE}\\npm.cmd`, `${NODE}\\node.exe`, `${NODE}\\node_modules\\npm\\bin\\npx-cli.js`, `${NODE}\\node_modules\\npm\\bin\\npm-cli.js`];
  assert.deepEqual(noWindows(npm, 'npx', ['-y', 'a&b']), { arquivo: `${NODE}\\node.exe`, args: [`${NODE}\\node_modules\\npm\\bin\\npx-cli.js`, '-y', 'a&b'], opcoes: {} });
  assert.equal(noWindows(npm, 'npm.cmd', ['test']).args[0], `${NODE}\\node_modules\\npm\\bin\\npm-cli.js`);
  assert.deepEqual(noWindows(['C:\\Meus Programas\\uvx.exe', 'C:\\Meus Programas\\uvx.cmd'], 'uvx', ['x']), { arquivo: 'C:\\Meus Programas\\uvx.exe', args: ['x'], opcoes: {} });
  assert.deepEqual(noWindows([], 'npx', ['x']), { arquivo: 'npx', args: ['x'], opcoes: {} });
  assert.deepEqual(noWindows(['relativa\\npx.cmd', 'npx.cmd', '.\\npx.cmd'], 'npx', []).arquivo, 'npx', 'nunca o que está na pasta do projeto');
});

test('achar: o caminho inteiro do que está no PATH, também um .cmd no Windows; pasta relativa não conta', () => {
  assert.equal(acharPrograma('claude', { env, plataforma: 'win32', pode: (p) => p === `${NODE}\\claude.cmd` }), `${NODE}\\claude.cmd`);
  assert.equal(acharPrograma('claude', { env, plataforma: 'win32', pode: (p) => p.startsWith('relativa') }), null);
  assert.equal(acharPrograma('git', { env: { PATH: 'aqui:/usr/bin:/bin' }, plataforma: 'linux', pode: (p) => p === '/bin/git' || p === 'aqui/git' }), '/bin/git');
  assert.equal(acharPrograma('/x/nao', { plataforma: 'linux', pode: () => false }), null);
});

test('Windows: outro .cmd vai pelo cmd.exe com o caminho entre aspas e cada símbolo escapado', () => {
  const r = noWindows(['C:\\Meus Programas\\servidor.cmd'], 'servidor', ['--porta', '3', 'a b', 'x"&calc&"']);
  assert.equal(r.arquivo, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(r.opcoes, { windowsVerbatimArguments: true });
  assert.deepEqual(r.args.slice(0, 3), ['/d', '/s', '/c']);
  assert.ok(r.args[3].startsWith('""C:\\Meus Programas\\servidor.cmd" --porta 3 ^^^"a^^^ b^^^" '), r.args[3]);
  assert.doesNotMatch(r.args[3].slice(2).replace(/^[^"]*"/, '').slice(0, -1), /(?<!\^)[&"<>|]/, 'nenhum símbolo solto depois do nome do programa');
});

test('de verdade: um programa aberto por um atalho de texto recebe os argumentos inteiros, e nada neles vira comando', () => {
  const dir = realDoDisco(fs.mkdtempSync(path.join(os.tmpdir(), 'gc programas & cia-')));
  try {
    const marca = path.join(dir, 'RODOU.txt');
    fs.writeFileSync(path.join(dir, 'eco.js'), 'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
    const atalho = path.join(dir, process.platform === 'win32' ? 'eco.cmd' : 'eco');
    fs.writeFileSync(atalho, process.platform === 'win32'
      ? `@echo off\r\n"${process.execPath}" "%~dp0eco.js" %*\r\n`
      : `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/eco.js" "$@"\n`, { mode: 0o755 });
    const args = ['simples', 'com espaço', 'aspas "dentro"', 'fim\\', 'a\\"b', `x"&echo oi>"${marca}"&"`, '%PATH%', '!PATH!', '^caret^', '<menor|cano>', '(parênteses)', 'ação', '', '*', '--x=1,2;3', '$(echo oi)', '`echo oi`'];
    for (const nome of ['eco', atalho]) {
      const ambiente = { ...process.env };
      for (const k of Object.keys(ambiente)) if (k.toUpperCase() === 'PATH') delete ambiente[k];
      ambiente.PATH = [dir, process.env.PATH].join(path.delimiter);
      const c = comoIniciar(nome, args, { env: ambiente });
      const r = spawnSync(c.arquivo, c.args, { ...c.opcoes, env: ambiente, encoding: 'utf8' });
      assert.equal(r.status, 0, String(r.error || r.stderr));
      assert.deepEqual(JSON.parse(r.stdout), args);
    }
    assert.equal(fs.existsSync(marca), false, 'nada nos argumentos rodou');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('de verdade: o npx deste computador abre pelo mesmo caminho', () => {
  const c = comoIniciar('npx', ['--version']);
  const r = spawnSync(c.arquivo, c.args, { ...c.opcoes, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, String(r.error || r.stderr));
  assert.match(r.stdout.trim(), /^\d+\.\d+/);
});
