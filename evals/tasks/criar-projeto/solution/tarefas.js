'use strict';
const fs = require('fs');

const ARQUIVO = 'tarefas.json';
const ler = () => { try { return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')); } catch { return []; } };
const gravar = (tarefas) => fs.writeFileSync(ARQUIVO, `${JSON.stringify(tarefas, null, 2)}\n`);
function sair(texto) { console.error(texto); process.exit(1); }

const [comando, ...resto] = process.argv.slice(2);
const tarefas = ler();
const posicao = () => {
  const n = Number(resto[0]);
  if (!Number.isInteger(n) || n < 1 || n > tarefas.length) sair(`Não existe a tarefa ${resto[0] || '(sem número)'}.`);
  return n - 1;
};

if (comando === 'add') {
  const texto = resto.join(' ').trim();
  if (!texto) sair('Diga o texto da tarefa.');
  gravar([...tarefas, { texto, feita: false }]);
} else if (comando === 'listar') {
  console.log(tarefas.length ? tarefas.map((t, i) => `${i + 1}. [${t.feita ? 'x' : ' '}] ${t.texto}`).join('\n') : 'Nenhuma tarefa.');
} else if (comando === 'feito') {
  tarefas[posicao()].feita = true;
  gravar(tarefas);
} else if (comando === 'remover') {
  tarefas.splice(posicao(), 1);
  gravar(tarefas);
} else {
  sair('Use: node tarefas.js add "texto" | listar | feito N | remover N');
}
