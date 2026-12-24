'use strict';
// v0.107.0: a lista do que não roda no Windows ou no Mac (tests/soNoLinux.json, usada por scripts/testes.js) é curta, tem
// motivo e fala de testes que existem — um nome trocado deixaria a lista velha sem ninguém ver.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const RAIZ = path.join(__dirname, '..');
const lista = JSON.parse(fs.readFileSync(path.join(__dirname, 'soNoLinux.json'), 'utf8'));

test('a lista do que não roda fora do Linux: cada teste existe, uma vez só, com o motivo e os sistemas', () => {
  assert.equal(new Set(lista.map((t) => `${t.arquivo}\n${t.teste}`)).size, lista.length, 'sem repetição');
  for (const t of lista) {
    assert.deepEqual(Object.keys(t).sort(), ['arquivo', 'fora', 'motivo', 'teste'], t.teste);
    const fonte = fs.readFileSync(path.join(RAIZ, t.arquivo), 'utf8');
    assert.ok(fonte.includes(`test('${t.teste}'`), `${t.arquivo} não tem o teste "${t.teste}"`);
    assert.ok(t.motivo.length > 20, `${t.teste}: diga o motivo`);
    assert.ok(t.fora.length && t.fora.every((s) => s === 'win32' || s === 'darwin'), `${t.teste}: ${t.fora}`);
  }
});

test('a opção que tira um teste da rodada pega só ele, pelo nome inteiro', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'gemini-code-lista-'));
  try {
    const arq = path.join(dir, 'x.test.js');
    fs.writeFileSync(arq, "const test = require('node:test'); test('achar (o bwrap): só um', () => { throw new Error('rodou'); }); test('achar (o bwrap): só um e outro', () => {});");
    const padrao = `--test-skip-pattern=/^${'achar (o bwrap): só um'.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$/`;
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT; // senão o node de dentro acha que é um arquivo desta rodada
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', padrao, arq], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /^# pass 1$/m);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
