'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pkg = require('../package.json');

const ROOT = path.resolve(__dirname, '..');

test('atalhos npm do painel Cyber apontam para o servidor local esperado', () => {
  assert.equal(pkg.scripts.web, 'node cyber-web/server.js');
  assert.equal(pkg.scripts['cyber:web'], 'node cyber-web/server.js');
  assert.ok(fs.existsSync(path.join(ROOT, 'cyber-web/server.js')));
  assert.ok(fs.existsSync(path.join(ROOT, 'cyber-web/public/index.html')));
});

test('atalhos npm do gerenciador USB apontam para módulos existentes', () => {
  const expected = {
    'usb:check': 'node usb/launcher.js --check',
    'usb:doctor': 'node usb/doctor.js',
    'usb:manager': 'node usb/manager.js',
    'usb:content': 'node usb/content-manager.js',
    'usb:device-check': 'node usb/device-optimizer.js',
  };
  for (const [name, command] of Object.entries(expected)) {
    assert.equal(pkg.scripts[name], command, name);
    const entryFile = command.match(/^node (\S+)/)?.[1];
    assert.ok(entryFile, name + ' deve ter um entrypoint Node');
    assert.ok(fs.existsSync(path.join(ROOT, entryFile)), entryFile);
  }
});

test('atalhos principais continuam abrindo o Modo Site completo', () => {
  const command = 'node bin/gemini-code.js site --abrir';
  assert.equal(pkg.scripts.start, command);
  assert.equal(pkg.scripts['start:web'], command);
});
