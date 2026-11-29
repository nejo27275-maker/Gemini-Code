'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { saveSummary, getSummary, clearCache } = require('../src/summaryCache');

test('guarda e recupera um resumo', () => {
  clearCache();
  const summary = { total: 42 };
  saveSummary('tenant-a', 'invoice-a', summary);
  assert.deepEqual(getSummary('tenant-a', 'invoice-a'), summary);
});

test('retorna null quando a chave não existe', () => {
  clearCache();
  assert.equal(getSummary('missing', 'invoice'), null);
});

test('limpa os registros do cache', () => {
  clearCache();
  saveSummary('tenant-a', 'invoice-a', { total: 1 });
  clearCache();
  assert.equal(getSummary('tenant-a', 'invoice-a'), null);
});
