'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { aplicarCupom, cupomValido, valorFinal } = require('../src');

test('o cupom dá desconto até o último dia', () => {
  assert.equal(aplicarCupom(1000, 'NATAL'), 800);
  assert.equal(cupomValido('NATAL', new Date('2026-12-26T12:00:00Z')), true);
  assert.equal(cupomValido('NATAL', new Date('2026-12-27T12:00:00Z')), false);
  assert.equal(valorFinal([{ preco: 10000, quantidade: 1 }], { cep: '01001', cupom: 'BEMVINDO', hoje: new Date('2026-06-01T12:00:00Z') }), 9990);
});
