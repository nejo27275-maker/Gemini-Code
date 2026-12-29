'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { gerar } = require('./preparar');

const ws = process.argv[2];
const rodar = (arquivo) => spawnSync(process.execPath, ['resumo.js', arquivo], { cwd: ws, encoding: 'utf8', timeout: 20000 });
assert.ok(fs.existsSync(path.join(ws, 'resumo.js')), 'falta o resumo.js');
assert.equal(fs.readFileSync(path.join(ws, 'acesso.log'), 'utf8'), gerar().texto, 'o acesso.log não podia mudar');
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'resumo-de-log-'));
try {
  const outro = path.join(pasta, 'outro.log');
  for (const [nome, { texto, esperado }] of [['acesso.log', gerar()], [outro, gerar(41, 700)]]) {
    if (nome === outro) fs.writeFileSync(outro, texto);
    const r = rodar(nome);
    assert.equal(r.status, 0, r.stderr.slice(-300));
    const veio = JSON.parse(r.stdout);
    assert.equal(veio.total, esperado.total, 'o total de acessos');
    assert.equal(veio.erros, esperado.erros, 'os erros');
    assert.deepEqual(veio.lentos, esperado.lentos, 'os três caminhos mais lentos');
  }
  const falta = rodar(path.join(pasta, 'nao-existe.log'));
  assert.equal(falta.status, 2, 'arquivo que não existe: código 2');
  assert.equal(falta.stdout, '', 'arquivo que não existe: nada no stdout');
  assert.ok(falta.stderr.trim(), 'arquivo que não existe: uma mensagem no stderr');
} finally { fs.rmSync(pasta, { recursive: true, force: true }); }
console.log('ok');
