'use strict';
// Verificador oculto. Uso: node check.js <workspace>
// Roda o programa numa pasta só dele, para as tarefas que o agente deixou de teste não atrapalharem.
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const programa = path.join(process.argv[2], 'tarefas.js');
assert.ok(fs.existsSync(programa), 'falta o tarefas.js');
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-tarefas-'));
const rodar = (...args) => {
  const r = spawnSync(process.execPath, [programa, ...args], { cwd: pasta, encoding: 'utf8', timeout: 10000 });
  return { codigo: r.status, linhas: r.stdout.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).filter(Boolean), erro: r.stderr.trim() };
};
const lista = () => { const r = rodar('listar'); assert.equal(r.codigo, 0); return r.linhas; };
const recusa = (...args) => {
  const antes = lista();
  const r = rodar(...args);
  assert.equal(r.codigo, 1, `"${args.join(' ')}" deveria terminar com o código 1`);
  assert.ok(r.erro, `"${args.join(' ')}" deveria explicar no stderr`);
  assert.deepEqual(lista(), antes, `"${args.join(' ')}" não podia mudar nada`);
};
try {
  assert.deepEqual(lista(), ['Nenhuma tarefa.']);
  for (const t of ['comprar pão', 'estudar "frações"', 'ligar']) assert.equal(rodar('add', t).codigo, 0);
  assert.deepEqual(lista(), ['1. [ ] comprar pão', '2. [ ] estudar "frações"', '3. [ ] ligar']);
  assert.equal(rodar('feito', '2').codigo, 0);
  assert.deepEqual(lista(), ['1. [ ] comprar pão', '2. [x] estudar "frações"', '3. [ ] ligar']);
  assert.equal(rodar('remover', '1').codigo, 0);
  assert.deepEqual(lista(), ['1. [x] estudar "frações"', '2. [ ] ligar']);
  for (const ruim of [['feito', '3'], ['feito', '0'], ['feito', '-1'], ['feito', 'x'], ['feito'], ['remover', '9'], ['remover', '1.5'], ['add'], ['voar'], []]) recusa(...ruim);
} finally { fs.rmSync(pasta, { recursive: true, force: true }); }
console.log('ok');
