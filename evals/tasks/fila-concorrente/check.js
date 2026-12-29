'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const path = require('path');

const { emLotes } = require(path.join(process.argv[2], 'src', 'fila.js'));
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });

(async () => {
  let agora = 0;
  let pico = 0;
  const comecos = [];
  let comecouAntesDoFim = null; // quantos já tinham começado quando o primeiro, que é o mais lento, terminou
  const lento = async (ms, i) => {
    agora += 1; pico = Math.max(pico, agora); comecos.push(i);
    await espera(ms);
    agora -= 1;
    if (i === 0) comecouAntesDoFim = comecos.length;
    return `r${i}:${ms}`;
  };
  const tempos = [150, 10, 10, 10, 10, 10];
  assert.deepEqual(await emLotes(tempos, 2, lento), tempos.map((ms, i) => `r${i}:${ms}`), 'a ordem dos itens');
  assert.equal(pico, 2, 'nunca mais que o limite, e usando o limite');
  assert.deepEqual(comecos, [0, 1, 2, 3, 4, 5], 'cada trabalho recebe o seu índice');
  assert.ok(comecouAntesDoFim > 2, 'o próximo começa assim que um termina (sem esperar o lote inteiro)');
  assert.deepEqual(await emLotes([], 3, lento), []);
  assert.deepEqual(await emLotes(['a'], 5, async (x) => x), ['a']);

  // a falha: o erro certo chega, e ninguém mais começa
  const erro = new Error('quebrou no 2');
  const feitos = [];
  await assert.rejects(emLotes([0, 1, 2, 3, 4, 5, 6, 7], 2, async (n) => { feitos.push(n); await espera(10); if (n === 2) throw erro; return n; }), (e) => e === erro);
  const ate = feitos.length;
  await espera(80);
  assert.equal(feitos.length, ate, 'depois da falha, nenhum trabalho novo começa');
  assert.ok(ate <= 4, `começaram ${ate} trabalhos`);
  console.log('ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
