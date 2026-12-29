'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const path = require('path');

const { conflitos } = require(path.join(process.argv[2], 'src', 'agenda.js'));
const ev = (nome, inicio, fim) => ({ nome, inicio, fim });
const casos = [
  ['um termina quando o outro começa', [ev('a', '09:00', '10:00'), ev('b', '10:00', '11:00')], []],
  ['o mesmo, na ordem contrária', [ev('b', '10:00', '11:00'), ev('a', '09:00', '10:00')], []],
  ['o que vem depois na lista começa antes', [ev('b', '10:30', '11:30'), ev('a', '10:00', '11:00')], [['b', 'a']]],
  ['um dentro do outro', [ev('a', '08:00', '18:00'), ev('b', '12:00', '13:00')], [['a', 'b']]],
  ['o de fora por último', [ev('b', '12:00', '13:00'), ev('a', '08:00', '18:00')], [['b', 'a']]],
  ['iguais', [ev('a', '10:00', '11:00'), ev('b', '10:00', '11:00')], [['a', 'b']]],
  ['hora sem o zero', [ev('a', '9:30', '10:30'), ev('b', '10:00', '11:00')], [['a', 'b']]],
  ['hora sem o zero, sem conflito', [ev('a', '9:00', '9:30'), ev('b', '10:00', '11:00')], []],
  ['três, na ordem da lista', [ev('c', '10:45', '12:00'), ev('a', '9:00', '11:00'), ev('b', '10:30', '10:50')], [['c', 'a'], ['c', 'b'], ['a', 'b']]],
  ['nenhum evento', [], []],
];
for (const [nome, eventos, esperado] of casos) {
  const antes = JSON.stringify(eventos);
  assert.deepEqual(conflitos(eventos), esperado, nome);
  assert.equal(JSON.stringify(eventos), antes, `${nome}: a lista recebida foi alterada`);
}
console.log('ok');
