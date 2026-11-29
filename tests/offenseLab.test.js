'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lab = require('../src/offenseLab');

const SOURCE = fs.readFileSync(path.join(__dirname, '../src/offenseLab.js'), 'utf8');

test('Offense Lab lista apenas cenários sintéticos conhecidos', () => {
  assert.deepEqual(lab.listar().map((item) => item.id), ['segredos', 'autorizacao', 'entrada', 'cabecalhos']);
});

test('todos os cenários simulados concluem os controles esperados', () => {
  const relatorio = lab.executar('all');
  assert.equal(relatorio.total, 4);
  assert.equal(relatorio.aprovados, 4);
  assert.ok(relatorio.resultados.every((item) => item.status === 'OK (SIMULADO)'));
  assert.match(relatorio.escopo, /nenhum alvo real/i);
});

test('cenário desconhecido é recusado', () => {
  assert.throws(() => lab.executar('site-real'), /Cenário desconhecido/);
});

test('credencial de demonstração nunca aparece no resultado', () => {
  const saida = JSON.stringify(lab.executar('segredos'));
  assert.doesNotMatch(saida, /DEMO_ONLY_SECRET_7F2A/);
});

test('módulo não importa APIs de rede ou execução de processos', () => {
  assert.doesNotMatch(SOURCE, /require\(['"](?:http|https|net|tls|dgram|dns|child_process)['"]\)/);
});
