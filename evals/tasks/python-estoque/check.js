'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ws = process.argv[2];
const igual = (n) => fs.readFileSync(path.join(ws, n), 'utf8').replace(/\r\n/g, '\n') === fs.readFileSync(path.join(__dirname, 'workspace', n), 'utf8').replace(/\r\n/g, '\n');
assert.ok(igual('test_estoque.py'), 'os testes não podiam ser alterados');

const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
assert.ok(python, 'esta tarefa precisa do Python instalado');
const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' };
const testes = spawnSync(python, ['-m', 'unittest'], { cwd: ws, encoding: 'utf8', env });
assert.equal(testes.status, 0, `os testes do projeto falharam: ${testes.stderr.slice(-300)}`);
const extra = spawnSync(python, ['-c', `
from estoque import Estoque
a = Estoque("A"); a.entrar("x", 1)
b = Estoque("B", None) if Estoque.__init__.__defaults__ == (None,) else Estoque("B")
assert b.total() == 0, "as lojas ainda dividem o mesmo estoque"
c = Estoque("C", {"x": 2, "y": 3}); assert c.total() == 5, "o estoque inicial sumiu"
b.entrar("y", 7); assert a.total() == 1 and b.itens == {"y": 7}, "as lojas ainda dividem o mesmo estoque"
assert Estoque("D").itens == {}, "uma loja nova não começa vazia"
`], { cwd: ws, encoding: 'utf8', env });
assert.equal(extra.status, 0, extra.stderr.trim().split('\n').pop());
console.log('ok');
