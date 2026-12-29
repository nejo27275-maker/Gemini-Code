'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { totalDoCarrinho, frete, valorFinal } = require('../src');

test('o total do carrinho, com o desconto do item', () => {
  assert.equal(totalDoCarrinho([{ preco: 1999, quantidade: 2 }, { preco: 1000, quantidade: 1, desconto: 0.15 }]), 4848);
});

test('o frete', () => {
  assert.equal(frete(20000, '30110'), 0);
  assert.equal(frete(5000, '01001'), 990);
});

test('o valor final soma o frete', () => {
  assert.equal(valorFinal([{ preco: 5000, quantidade: 1 }], { cep: '30110' }), 6990);
});
