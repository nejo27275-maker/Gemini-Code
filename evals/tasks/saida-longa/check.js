'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ARQUIVOS } = require('./preparar');

const ws = process.argv[2];
assert.equal(fs.readFileSync(path.join(ws, 'test', 'confere.js'), 'utf8'), ARQUIVOS['test/confere.js'], 'a pasta test não podia ser alterada');
const r = spawnSync(process.execPath, ['test/confere.js'], { cwd: ws, encoding: 'utf8', timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
assert.equal(r.status, 0, 'a conferência continua com diferenças');
const { diasDeEntrega } = require(path.join(ws, 'src', 'prazo.js'));
// fora da tabela conferida: um valor quebrado de cada lado dos limites
for (const [peso, distancia, dias] of [[1, 1000, 4], [31, 1000, 5], [1, 1000.5, 7], [30, 100, 1], [30.5, 100, 2], [1, 500, 2], [1, 501, 4], [40, 5000, 8]]) {
  assert.equal(diasDeEntrega(peso, distancia), dias, `${peso} kg, ${distancia} km`);
}
console.log('ok');
