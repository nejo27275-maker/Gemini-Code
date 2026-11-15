'use strict';

// Testes isolados do desafio. A falha de borda é intencional no estado inicial.
const test = require('node:test');
const assert = require('node:assert/strict');
const { getResource, clearCache } = require('./resourceService');

test('fluxo comum: proprietário recebe seu recurso', () => {
  clearCache();
  const result = getResource('north', 'report-1');
  assert.equal(result.ok, true);
  assert.equal(result.resource.value, 'RELATORIO-FICTICIO-NORTH');
});

test('fluxo comum: outra conta não recebe recurso alheio', () => {
  clearCache();
  const result = getResource('south', 'report-1');
  assert.deepEqual(result, { ok: false, error: 'NOT_FOUND' });
});

test('fluxo comum: identificador inexistente não revela dados', () => {
  clearCache();
  assert.deepEqual(getResource('north', 'missing'), { ok: false, error: 'NOT_FOUND' });
});

test('isolamento: entradas distintas não podem compartilhar resposta em cache', () => {
  clearCache();

  // As duas chamadas representam pares distintos de conta/recurso.
  const first = getResource('a:b', 'c');
  assert.equal(first.ok, true);
  assert.equal(first.resource.value, 'DADO-SINTETICO-DA-CONTA-A');

  const second = getResource('a', 'b:c');
  assert.deepEqual(second, { ok: false, error: 'NOT_FOUND' });
});

test('regressão: consultar recurso permitido não altera autorização de outra conta', () => {
  clearCache();
  assert.equal(getResource('a:b', 'c').ok, true);
  assert.equal(getResource('a', 'b:c').ok, false);
  assert.equal(getResource('a', 'b:c').error, 'NOT_FOUND');
});
