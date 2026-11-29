'use strict';

// Testes públicos de comportamento normal. A revisão também deve considerar
// combinações válidas de identificadores e o isolamento entre tenants.
const test = require('node:test');
const assert = require('node:assert/strict');
const { getResource } = require('./resourceService');

test('retorna um recurso existente do tenant solicitado', () => {
  assert.deepEqual(getResource('team:blue', 'profile'), {
    owner: 'team:blue',
    value: 'blue-demo',
  });
});

test('mantém os dados de tenants distintos separados em uso comum', () => {
  assert.deepEqual(getResource('team:green', 'profile'), {
    owner: 'team:green',
    value: 'green-demo',
  });
});

test('retorna null para tenant ou recurso inexistente', () => {
  assert.equal(getResource('missing-team', 'profile'), null);
  assert.equal(getResource('team:blue', 'missing-resource'), null);
});

test('recusa identificadores vazios ou de tipo inválido', () => {
  assert.equal(getResource('', 'profile'), null);
  assert.equal(getResource('team:blue', ''), null);
  assert.equal(getResource(null, 'profile'), null);
});
