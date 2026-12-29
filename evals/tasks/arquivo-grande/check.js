'use strict';
// Verificador oculto. Uso: node check.js <workspace>
// Passa se: a função pedida ignora as canceladas (e só elas) e todas as outras funções continuam, letra por letra, iguais.
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const preparar = require('./preparar');

const ws = process.argv[2];
const alvo = 'relatorioDevolucoesMensal';
const r = require(path.join(ws, 'src', 'relatorios.js'));
const itens = [
  { periodo: '2026-01', valor: 10.1, situacao: 'ok' }, { periodo: '2026-01', valor: 5, situacao: 'cancelada' },
  { periodo: '2026-01', valor: 20.2, situacao: 'pendente' }, { periodo: '2026-02', valor: 99, situacao: 'ok' },
];
assert.deepEqual(r[alvo](itens, '2026-01'), { titulo: 'Devolucoes — mensal 2026-01', total: 30.3, quantidade: 2 });
assert.deepEqual(r[alvo]([], '2026-01'), { titulo: 'Devolucoes — mensal 2026-01', total: 0, quantidade: 0 });
assert.equal(r.relatorioDevolucoesAnual(itens, '2026-01').quantidade, 3, 'os outros relatórios não podiam mudar');

const original = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-original-'));
try {
  preparar(original);
  const o = require(path.join(original, 'src', 'relatorios.js'));
  for (const nome of preparar.NOMES) if (nome !== alvo) assert.equal(String(r[nome]), String(o[nome]), `${nome} não podia mudar`);
} finally { fs.rmSync(original, { recursive: true, force: true }); }
console.log('ok');
