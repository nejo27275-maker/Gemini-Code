'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { conflitos } = require('../src/agenda');

test('dois eventos que se cruzam', () => {
  assert.deepEqual(conflitos([{ nome: 'reunião', inicio: '10:00', fim: '11:00' }, { nome: 'médico', inicio: '10:30', fim: '11:30' }]), [['reunião', 'médico']]);
});

test('dois eventos longe um do outro', () => {
  assert.deepEqual(conflitos([{ nome: 'reunião', inicio: '10:00', fim: '11:00' }, { nome: 'jantar', inicio: '19:00', fim: '20:00' }]), []);
});
