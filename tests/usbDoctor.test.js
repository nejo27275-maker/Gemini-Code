'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const doctor = require('../usb/doctor');

test('diagnóstico USB é somente leitura e descreve componentes opcionais', async () => {
  const result = await doctor.diagnose();
  assert.equal(typeof result.ok, 'boolean');
  assert.ok(Array.isArray(result.checks));
  assert.ok(result.checks.some(item => item.id === 'runtime'));
  assert.ok(Array.isArray(result.optionalModulesMissing));
  assert.match(result.note, /somente leitura/);
});

test('verificação de porta informa disponibilidade sem iniciar serviço permanente', async () => {
  const net = require('node:net');
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const result = await doctor.checkPort(port);
    assert.equal(result.available, false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
