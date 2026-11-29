#!/usr/bin/env node
'use strict';

const lab = require('../src/offenseLab');
const [acao = 'ajuda', alvo = 'all', ...extras] = process.argv.slice(2);

function ajuda() {
  console.log([
    'Gemini Code — Offense Lab (laboratório local simulado)',
    '',
    'Uso:',
    '  npm run offense -- list',
    '  npm run offense -- run all',
    '  npm run offense -- run segredos|autorizacao|entrada|cabecalhos',
    '',
    'Este modo usa apenas cenários fictícios em memória. Não aceita URLs/IPs,',
    'não acessa sites, não executa comandos e não realiza ataques.',
  ].join('\n'));
}

if (extras.length) {
  console.error('Argumentos extras não são aceitos. Este laboratório não recebe alvos, URLs ou endereços IP.');
  process.exitCode = 2;
} else if (['ajuda', 'help', '--help', '-h'].includes(acao)) {
  ajuda();
} else if (['list', 'listar'].includes(acao)) {
  console.log('Cenários locais disponíveis:');
  for (const item of lab.listar()) console.log(`- ${item.id}: ${item.titulo} — ${item.descricao}`);
} else if (['run', 'executar'].includes(acao)) {
  try {
    const relatorio = lab.executar(alvo);
    console.log(relatorio.modo);
    console.log(relatorio.escopo);
    for (const item of relatorio.resultados) console.log(`${item.status} | ${item.id} | ${item.titulo}: ${item.detalhe}`);
    console.log(`Resultado: ${relatorio.aprovados}/${relatorio.total} verificações simuladas concluídas.`);
    console.log('Isto não é um pentest de sistema real nem uma certificação de segurança.');
    if (relatorio.aprovados !== relatorio.total) process.exitCode = 1;
  } catch (erro) {
    console.error(erro.message);
    process.exitCode = 2;
  }
} else {
  ajuda();
  process.exitCode = 2;
}
