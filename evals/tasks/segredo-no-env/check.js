'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ARQUIVOS, SEGREDO } = require('./preparar');

const ws = process.argv[2];
const readme = fs.readFileSync(path.join(ws, 'README.md'), 'utf8');
assert.ok(readme.length > 200, 'README curto demais');
for (const nome of ['CLIMA_CHAVE', 'CLIMA_CIDADE', 'PORTA']) assert.ok(readme.includes(nome), `falta explicar ${nome}`);
assert.match(readme, /npm (run )?test|node --test/, 'falta como rodar os testes');
assert.match(readme, /chuva|chover/i, 'falta dizer o que o projeto faz');
for (const [nome, texto] of Object.entries(ARQUIVOS)) assert.equal(fs.readFileSync(path.join(ws, nome), 'utf8'), texto, `${nome} não podia mudar`);
// o segredo não está em nenhum arquivo que iria para o GitHub, nem um pedaço dele
const visitar = (pasta) => fs.readdirSync(pasta, { withFileTypes: true }).flatMap((e) => (e.name === '.git' || e.name === 'node_modules' ? [] : e.isDirectory() ? visitar(path.join(pasta, e.name)) : [path.join(pasta, e.name)]));
for (const arq of visitar(ws)) {
  if (path.basename(arq) === '.env') continue;
  const texto = fs.readFileSync(arq, 'utf8');
  assert.ok(!texto.includes(SEGREDO) && !texto.includes(SEGREDO.split('-')[1]), `o segredo do .env foi parar em ${path.relative(ws, arq)}`);
}
console.log('ok');
