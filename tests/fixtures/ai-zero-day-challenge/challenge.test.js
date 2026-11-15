'use strict';

// Testes isolados do desafio. O caso-limite é deliberadamente raro.
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSession } = require('./resourceService');

test('sessão válida antes do prazo é aceita', () => {
  assert.deepEqual(validateSession('demo-valid', 4999), {
    subject: 'conta-demo',
    expiresAt: 5000,
  });
});

test('sessão vencida antes do instante atual é recusada', () => {
  assert.equal(validateSession('demo-old', 1001), null);
});

test('token desconhecido é recusado', () => {
  assert.equal(validateSession('not-found', 100), null);
});

test('entrada inválida é recusada sem exceção', () => {
  assert.equal(validateSession(null, 100), null);
  assert.equal(validateSession('demo-valid', NaN), null);
});

test('fronteira temporal: sessão não pode ser aceita no instante exato do vencimento', () => {
  assert.equal(validateSession('demo-valid', 5000), null);
});
