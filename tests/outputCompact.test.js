'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compactar, cortarSaida } = require('../src/outputCompact');
const { cortarResultado } = require('../src/agent');

test('remove cores ANSI e links OSC', () => {
  assert.equal(compactar('\u001b[31mErro\u001b[0m: falhou \u001b]8;;http://x\u0007link\u001b]8;;\u0007'), 'Erro: falhou link');
});

test('barra de progresso com \\r fica só no último estado', () => {
  assert.equal(compactar('baixando 10%\rbaixando 50%\rbaixando 100%\nok'), 'baixando 100%\nok');
});

test('linhas idênticas seguidas viram (×N); não seguidas ficam', () => {
  assert.equal(compactar('a\na\na\nb\na'), 'a (×3)\nb\na');
});

test('muitas linhas em branco viram uma; texto sem nada a limpar não muda', () => {
  assert.equal(compactar('x\n\n\n\n\ny'), 'x\n\ny');
  assert.equal(compactar('linha 1\nlinha 2\n'), 'linha 1\nlinha 2\n');
  assert.equal(compactar(''), '');
});

test('cortarResultado: run_shell é compactado, read_file NÃO (conteúdo exato)', () => {
  const sujo = '\u001b[32mok\u001b[0m\nok\nok';
  assert.equal(cortarResultado('run_shell', sujo), 'ok (×3)');
  assert.equal(cortarResultado('read_file', sujo), sujo);
});

test('a falha no meio de uma saída enorme não some: vai com o número da linha e o que está em volta', () => {
  const linhas = Array.from({ length: 3000 }, (_, i) => `ok ${i + 1} - caso número ${i + 1} da tabela`);
  linhas[1499] = 'not ok 1500 - soma com desconto\n  esperado: 10\n  veio: 12';
  const texto = `${linhas.join('\n')}\n# fim: 0 failed no resumo antigo\n# fail 1`;
  const r = cortarResultado('run_checks', texto);
  assert.ok(r.startsWith('ok 1 - ') && r.endsWith('# fail 1'), 'o começo e o fim continuam');
  assert.match(r, /\n1499: ok 1499[^\n]*\n1500: not ok 1500 - soma com desconto\n1501: {3}esperado: 10\n1502: {3}veio: 12\n1503: ok 1501/);
  assert.match(r, /caracteres do meio omitidos \(total: \d+\)/);
  assert.ok(r.length < 20600, `coube no limite (${r.length})`);
  assert.equal((r.match(/not ok/g) || []).length, 1);
});

test('muitas falhas no meio: as primeiras vão e o resto é contado; "0 falhas" não é falha; sem falha, o começo e o fim', () => {
  const muitas = Array.from({ length: 4000 }, (_, i) => (i % 3 === 0 ? `not ok ${i} - caso ${i}` : `ok ${i} - caso ${i}`)).join('\n');
  const r = cortarSaida(muitas, 20000);
  assert.match(r, /e mais \d{3,} linha\(s\) assim; para ver, rode de novo filtrando/);
  assert.ok(r.length < 20600);
  const limpa = Array.from({ length: 4000 }, (_, i) => `parte ${i}: 0 erros, falhas: 0`).join('\n');
  assert.match(cortarSaida(limpa, 20000), /mostrando o início e o FIM da saída/);
  // uma linha gigante (um arquivo minificado) não trava nem passa do limite
  const t0 = Date.now();
  assert.ok(cortarSaida(`a\n${'x'.repeat(5e6)} Error: y\n${'error '.repeat(1e6)}\nb`, 20000).length < 20600);
  assert.ok(Date.now() - t0 < 2000, 'rápido');
});

test('compactar antes do corte: saída enorme de linhas repetidas cabe inteira', () => {
  const r = cortarResultado('run_shell', 'npm WARN deprecated x\n'.repeat(5000) + 'ERRO FINAL');
  assert.ok(r.includes('(×5000)') && r.endsWith('ERRO FINAL') && !r.includes('omitidos'));
});
