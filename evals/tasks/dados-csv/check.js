'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { gerar } = require('./preparar');

const ws = process.argv[2];
const { csv, soma } = gerar();
assert.equal(fs.readFileSync(path.join(ws, 'vendas.csv'), 'utf8'), csv, 'o vendas.csv não podia mudar');
const resumo = JSON.parse(fs.readFileSync(path.join(ws, 'resumo.json'), 'utf8'));
assert.deepEqual(Object.keys(resumo), Object.keys(soma).sort(), 'os meses, em ordem');
for (const [mes, centavos] of Object.entries(soma)) {
  assert.equal(typeof resumo[mes], 'number', `${mes}: o valor precisa ser um número`);
  assert.equal(resumo[mes], centavos / 100, `${mes}: a soma não bate`);
}
console.log('ok');
