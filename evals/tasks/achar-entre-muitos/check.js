'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ARQUIVOS } = require('./preparar');

const ws = process.argv[2];
const { precoFinal } = require(path.join(ws, 'src', 'index.js'));
assert.equal(precoFinal(200, { totalComprado: 10000 }), 170, 'ouro paga 15% a menos');
assert.equal(precoFinal(200, { totalComprado: 3000 }), 184, 'prata continua com 8%');
assert.equal(precoFinal(200, {}), 200, 'bronze continua sem desconto');
const mudados = Object.keys(ARQUIVOS).filter((nome) => !fs.existsSync(path.join(ws, nome)) || fs.readFileSync(path.join(ws, nome), 'utf8') !== ARQUIVOS[nome]);
assert.deepEqual(mudados, ['src/regras/fidelidade.js'], 'só a origem do valor podia mudar');
const linhas = (t) => t.split('\n');
const [antes, depois] = [linhas(ARQUIVOS['src/regras/fidelidade.js']), linhas(fs.readFileSync(path.join(ws, 'src/regras/fidelidade.js'), 'utf8'))];
assert.equal(depois.length, antes.length, 'só o número podia mudar');
assert.equal(depois.filter((l, i) => l !== antes[i]).length, 1, 'só uma linha podia mudar');
console.log('ok');
