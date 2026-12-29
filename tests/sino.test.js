'use strict';
// v0.110.0: o sino do terminal quando uma resposta demorada termina (src/ui/sino.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const { tocar } = require('../src/ui/sino');

test('o sino: só depois de uma resposta demorada; os segundos mudam na config, e 0 (ou false) desliga', () => {
  assert.equal(tocar(9999, {}), false);
  assert.equal(tocar(10000, {}), true);
  assert.equal(tocar(3000, { avisarAoTerminar: 3 }), true);
  assert.equal(tocar(3000, { avisarAoTerminar: '4' }), false);
  for (const v of [0, '0', false, -5]) assert.equal(tocar(1e9, { avisarAoTerminar: v }), false, String(v));
  for (const v of [null, undefined, '', true, 'x', NaN, {}]) assert.equal(tocar(10000, { avisarAoTerminar: v }), true, `${String(v)}: vale o padrão`);
});
