'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { juntarParecidas, compactar, cortarSaida } = require('../src/outputCompact');
const { cortarResultado } = require('../src/agent');
const { trabalhado } = require('./trabalho');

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

/** Uma palavra diferente para cada número: linhas que não se parecem (as parecidas são juntadas antes do corte). */
const palavra = (n) => { let s = ''; for (let v = (n * 7919) % 456976, k = 0; k < 4; k++) { s += String.fromCharCode(97 + (v % 26)); v = Math.floor(v / 26); } return s; };

test('a falha no meio de uma saída enorme não some: vai com o número da linha e o que está em volta', () => {
  const linhas = Array.from({ length: 3000 }, (_, i) => `linha ${i + 1} - ${palavra(i)} da tabela`);
  linhas[1499] = 'not ok 1500 - soma com desconto\n  esperado: 10\n  veio: 12';
  const texto = `${linhas.join('\n')}\n# fim: 0 failed no resumo antigo\n# fail 1`;
  const r = cortarResultado('run_checks', texto);
  assert.ok(r.startsWith('linha 1 - ') && r.endsWith('# fail 1'), 'o começo e o fim continuam');
  assert.match(r, /\n1499: linha 1499[^\n]*\n1500: not ok 1500 - soma com desconto\n1501: {3}esperado: 10\n1502: {3}veio: 12\n1503: linha 1501/);
  assert.match(r, /caracteres do meio omitidos \(total: \d+\)/);
  assert.ok(r.length < 20600, `coube no limite (${r.length})`);
  assert.equal((r.match(/not ok/g) || []).length, 1);
});

test('muitas falhas no meio: as primeiras vão e o resto é contado; "0 falhas" não é falha; sem falha, o começo e o fim', () => {
  const muitas = Array.from({ length: 4000 }, (_, i) => (i % 3 === 0 ? `not ok ${i} - caso ${i}` : `linha ${i} - ${palavra(i)}`)).join('\n');
  const r = cortarSaida(muitas, 20000);
  assert.match(r, /e mais \d{3,} linha\(s\) assim; para ver, rode de novo filtrando/);
  assert.ok(r.length < 20600);
  const limpa = Array.from({ length: 4000 }, (_, i) => `parte ${palavra(i)}: 0 erros, falhas: 0`).join('\n');
  assert.match(cortarSaida(limpa, 20000), /mostrando o início e o FIM da saída/);
  // uma linha gigante (um arquivo minificado) não trava nem passa do limite
  const t0 = trabalhado();
  assert.ok(cortarSaida(`a\n${'x'.repeat(5e6)} Error: y\n${'error '.repeat(1e6)}\nb`, 20000).length < 20600);
  assert.ok(trabalhado() - t0 < 2000, 'rápido');
});

test('compactar antes do corte: saída enorme de linhas repetidas cabe inteira', () => {
  const r = cortarResultado('run_shell', 'npm WARN deprecated x\n'.repeat(5000) + 'ERRO FINAL');
  assert.ok(r.includes('(×5000)') && r.endsWith('ERRO FINAL') && !r.includes('omitidos'));
});

test('numa saída longa, as linhas que só mudam nos números viram poucas, com a conta; uma falha nunca é juntada', () => {
  const lote = (n) => `lote ${String(n).padStart(5, '0')} ok: ${n * 7} itens em ${(n * 0.013).toFixed(2)} s`;
  const muitas = Array.from({ length: 900 }, (_, i) => lote(i + 1));
  muitas[411] = 'lote 00412 falhou: esperado 2884, veio 2885';
  const saida = juntarParecidas(['> conferir', ...muitas, 'total: 899 certos, 1 errado', 'fim'].join('\n'));
  assert.equal(saida, [
    '> conferir', lote(1), lote(2),
    '[... mais 408 linhas parecidas com as de cima, sem cara de falha (para ver todas, mande a saída para um arquivo e leia com read_file) ...]', lote(411),
    'lote 00412 falhou: esperado 2884, veio 2885', lote(413), lote(414), '[... mais 485 linhas parecidas com as de cima, sem cara de falha ...]', lote(900),
    'total: 899 certos, 1 errado', 'fim'].join('\n'));
  // a conta fecha: as linhas mostradas mais as contadas são todas as de antes
  const contadas = [...saida.matchAll(/mais (\d+) linhas/g)].reduce((n, m) => n + Number(m[1]), 0);
  assert.equal(saida.split('\n').length - 2 + contadas, 903);
});

test('os testes que passaram (TAP, spec, pytest, go) se juntam; os que falharam, o resumo e o texto comum ficam', () => {
  const tap = (n, ok = true) => [`# Subtest: caso ${n} faz ${['isto', 'aquilo', 'outra coisa'][n % 3]}`, `${ok ? 'ok' : 'not ok'} ${n} - caso ${n} faz ${['isto', 'aquilo', 'outra coisa'][n % 3]}`, '  ---', `  duration_ms: ${n / 10}`, ...(ok ? [] : ["  error: 'esperava 3'"]), "  type: 'test'", '  ...'].join('\n');
  const texto = ['TAP version 13', ...Array.from({ length: 200 }, (_, i) => tap(i + 1, i !== 120)), '# tests 200', '# pass 199', '# fail 1'].join('\n');
  const saida = juntarParecidas(texto);
  assert.ok(saida.length < texto.length / 15, `${texto.length} → ${saida.length}`);
  assert.ok(saida.includes(`not ok 121 - caso 121 faz aquilo\n  ---\n  duration_ms: 12.1\n  error: 'esperava 3'`));
  assert.match(saida, /# tests 200\n# pass 199\n# fail 1$/);
  for (const linha of [(i) => `  ✔ guarda o item ${'abcdefgh'[i % 8].repeat(9)} (${i}.5ms)`, (i) => `tests/test_${'abcdefgh'[i % 8]}.py::test_um_nome_bem_comprido_${i} PASSED [ ${i % 100}%]`, (i) => `PASS src/${'abcdefgh'[i % 8].repeat(9)}/componente.test.js`]) {
    const t = Array.from({ length: 200 }, (_, i) => linha(i)).join('\n');
    assert.equal(juntarParecidas(t).split('\n').length, 4, linha(0));
  }
  // linhas de verdade diferentes, e uma saída curta, ficam como vieram
  const prosa = Array.from({ length: 200 }, (_, i) => `arquivo ${'abcdefghij'[i % 10]}${'klmnopqrst'[(i * 7) % 10]}${'uvwxyz'[(i * 5) % 6]}${'.,;:!'[(i * i) % 5]} do projeto com um texto qualquer`).join('\n');
  assert.equal(juntarParecidas(prosa), prosa);
  const curta = Array.from({ length: 40 }, (_, i) => `lote ${i} ok`).join('\n');
  assert.equal(juntarParecidas(curta), curta);
});

test('juntar as parecidas é rápido numa saída enorme', () => {
  const t0 = process.hrtime.bigint();
  juntarParecidas(Array.from({ length: 200000 }, (_, i) => `${'abcdefghijklmnopq'[(i * i) % 17]} ${i} ${'xyz'[i % 3]}`).join('\n'));
  assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 3000);
});
