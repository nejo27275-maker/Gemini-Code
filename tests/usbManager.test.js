'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const modules = require('../usb/modules');
const permissions = require('../usb/permissions');
const apiBuilder = require('../usb/api-builder');

test('catálogo USB lista módulos sem fingir que opcionais estão instalados', () => {
  const items = modules.inspectModules();
  assert.ok(items.some(item => item.id === 'core' && item.available));
  assert.ok(items.some(item => item.id === 'local-models' && !item.available));
});

test('caminhos de módulos não podem escapar da pasta base', () => {
  assert.throws(() => modules.resolveInside('/tmp/project', '../outside'), /sai da pasta/);
  assert.throws(() => modules.resolveInside('/tmp/project', '/etc/passwd'), /inválido/);
});

test('permissões reais são negadas por padrão e escopos desconhecidos são recusados', () => {
  assert.deepEqual(permissions.SCOPES, ['start_local_server', 'create_local_api', 'access_usb_storage']);
  assert.ok(permissions.SCOPES.every(scope => permissions.DENY_BY_DEFAULT[scope] === false));
  assert.throws(() => permissions.set('root_access', true), /desconhecida/);
});

test('construtor de API exige autorização e não sobrescreve destino', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-usb-api-'));
  const target = path.join(dir, 'new-api');
  try {
    assert.match(apiBuilder.TEMPLATE, /127\.0\.0\.1/);
    assert.throws(() => apiBuilder.buildApi(target, () => { throw new Error('Permissão negada'); }), /Permissão negada/);
    const created = apiBuilder.buildApi(target, () => true);
    assert.equal(created.host, '127.0.0.1');
    assert.equal(fs.existsSync(path.join(target, 'server.js')), true);
    assert.throws(() => apiBuilder.buildApi(target, () => true), /já existe/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
