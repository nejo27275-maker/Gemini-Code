'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('start e start:web iniciam o Modo Site completo', () => {
  const expected = 'node bin/gemini-code.js site --abrir';
  assert.equal(pkg.scripts.start, expected);
  assert.equal(pkg.scripts['start:web'], expected);
  assert.ok(fs.existsSync(path.join(root, 'bin', 'gemini-code.js')));
  assert.ok(fs.existsSync(path.join(root, 'src', 'siteComando.js')));
  assert.ok(fs.existsSync(path.join(root, 'src', 'site', 'servidor.js')));
});

test('atalhos do Cyber e USB apontam para módulos existentes', () => {
  const expected = {
    web: 'cyber-web/server.js',
    'cyber:web': 'cyber-web/server.js',
    'usb:check': 'usb/launcher.js',
    'usb:doctor': 'usb/doctor.js',
    'usb:manager': 'usb/manager.js',
    'usb:content': 'usb/content-manager.js',
    'usb:device-check': 'usb/device-optimizer.js',
  };
  for (const [script, relative] of Object.entries(expected)) {
    assert.equal(pkg.scripts[script], 'node ' + relative, script);
    assert.ok(fs.existsSync(path.join(root, relative)), 'arquivo do script ausente: ' + relative);
  }
});

test('GENAIT está ligado à CLI e mantém as instruções de segurança', () => {
  const cli = fs.readFileSync(path.join(root, 'bin', 'gemini-code.js'), 'utf8');
  const genait = fs.readFileSync(path.join(root, 'src', 'genait.js'), 'utf8');
  assert.match(cli, /case ['"]genait['"]/);
  assert.match(cli, /require\(['"]\.\.\/src\/genait['"]\)/);
  assert.match(genait, /não execute ataques, phishing, roubo de credenciais, malware/i);
  assert.match(genait, /peça autorização explícita/i);
});

test('painel Cyber usa loopback como padrão', () => {
  const server = fs.readFileSync(path.join(root, 'cyber-web', 'server.js'), 'utf8');
  assert.match(server, /const HOST = ['"]127\.0\.0\.1['"]/);
});

test('scripts de segurança focados incluem regressões de caminho e permissões', () => {
  const security = pkg.scripts['test:security'];
  assert.equal(typeof security, 'string');
  for (const file of [
    'tests/protectedPaths.test.js',
    'tests/sessionStorePermissions.test.js',
    'tests/enterprisePendencias.test.js',
  ]) {
    assert.ok(security.includes(file), 'teste de segurança fora do alvo: ' + file);
  }
});
