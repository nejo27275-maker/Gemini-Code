'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const usb = require('../usb/launcher');
const packageJson = require('../package.json');

test('atalho web documentado continua disponível', () => {
  assert.equal(packageJson.scripts.web, 'node cyber-web/server.js');
  assert.equal(packageJson.scripts['cyber:web'], 'node cyber-web/server.js');
});

test('manifesto USB define plataformas e inicialização manual', () => {
  const manifest = usb.readManifest();
  assert.equal(manifest.targetStorageGiB, 16);
  assert.equal(manifest.recommendedDeviceGiB, 32);
  assert.deepEqual(manifest.platforms, ['windows', 'linux', 'macos', 'android', 'termux']);
  assert.equal(manifest.safety.manualStartOnly, true);
  assert.equal(manifest.safety.autoRunOnUsbInsert, false);
});

test('verificador reconhece a estrutura real do projeto', () => {
  const result = usb.validateLayout(path.resolve(__dirname, '..'));
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
});

test('detecção de plataforma identifica sistemas suportados', () => {
  assert.equal(usb.getPlatform('win32'), 'windows');
  assert.equal(usb.getPlatform('darwin'), 'macos');
  assert.equal(usb.getPlatform('android'), 'android');
  assert.equal(usb.getPlatform('linux', {}), 'linux');
  assert.equal(usb.getPlatform('linux', { PREFIX: '/data/data/com.termux/files/usr' }), 'termux');
  assert.equal(usb.getPlatform('freebsd'), 'unsupported');
});
