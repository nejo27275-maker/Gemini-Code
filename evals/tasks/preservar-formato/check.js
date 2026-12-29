'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROTAS } = require('./preparar');

const ws = process.argv[2];
const texto = fs.readFileSync(path.join(ws, 'src', 'rotas.js'), 'utf8');
const { rotas } = require(path.join(ws, 'src', 'rotas.js'));
assert.equal(typeof rotas['GET /saude'], 'function', 'falta a rota GET /saude');
assert.deepEqual(rotas['GET /saude']({ params: {}, corpo: null }), [200, { ok: true }]);
assert.deepEqual(rotas['GET /paes/:id']({ params: { id: '9' } })[0], 404);
assert.deepEqual(Object.keys(rotas).sort(), ['GET /paes', 'GET /paes/:id', 'GET /saude', 'POST /paes']);
assert.equal(/[^\r]\n/.test(texto), false, 'o arquivo usa CRLF, e apareceram linhas só com LF');
const novas = texto.split('\r\n');
const velhas = ROTAS.split('\r\n');
// toda linha antiga continua lá, na mesma ordem
let i = 0;
for (const l of novas) if (i < velhas.length && l === velhas[i]) i += 1;
assert.equal(i, velhas.length, 'uma linha que já existia mudou ou sumiu');
assert.equal(novas.filter((l) => /^ +\S/.test(l)).length, 0, 'o arquivo recua com tabulação, e apareceram espaços');
assert.ok(novas.length - velhas.length <= 8, 'entraram linhas demais');
console.log('ok');
