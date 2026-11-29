'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ehTermux, ajustarDnsTermux } = require('../src/redeTermux');

test('reconhece o PREFIX padrão do Termux', () => {
  assert.equal(ehTermux({ platform: 'linux', env: { PREFIX: '/data/data/com.termux/files/usr' } }), true);
});

test('reconhece TERMUX_VERSION em Android/Linux', () => {
  assert.equal(ehTermux({ platform: 'linux', env: { TERMUX_VERSION: '0.118.0' } }), true);
  assert.equal(ehTermux({ platform: 'android', env: { TERMUX_APK_RELEASE: 'F_DROID' } }), true);
});

test('não altera DNS em Linux comum ou Windows', () => {
  const chamadas = [];
  const moduloDns = { setDefaultResultOrder: (v) => chamadas.push(v) };
  assert.equal(ajustarDnsTermux({ platform: 'linux', env: { HOME: '/home/user' }, moduloDns }), false);
  assert.equal(ajustarDnsTermux({ platform: 'win32', env: { PREFIX: '/data/data/com.termux/files/usr' }, moduloDns }), false);
  assert.deepEqual(chamadas, []);
});

test('aplica ipv4first no Termux e não falha em Nodes sem suporte', () => {
  const chamadas = [];
  const moduloDns = { setDefaultResultOrder: (v) => chamadas.push(v) };
  assert.equal(ajustarDnsTermux({ platform: 'linux', env: { PREFIX: '/data/data/com.termux/files/usr' }, moduloDns }), true);
  assert.deepEqual(chamadas, ['ipv4first']);
  assert.equal(ajustarDnsTermux({ platform: 'linux', env: { TERMUX_VERSION: 'x' }, moduloDns: {} }), false);
});

test('uma falha ao configurar DNS não impede a inicialização', () => {
  const moduloDns = { setDefaultResultOrder() { throw new Error('não suportado'); } };
  assert.equal(ajustarDnsTermux({ platform: 'linux', env: { TERMUX_VERSION: 'x' }, moduloDns }), false);
});
