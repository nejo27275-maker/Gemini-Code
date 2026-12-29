'use strict';
const fs = require('fs/promises');
const path = require('path');
const { lerLojas, somaDaLoja } = require('./leitura');

const SAIDA = path.join(__dirname, '..', 'saida');

async function gerar() {
  const linhas = [];
  for (const loja of await lerLojas()) {
    let soma;
    try { soma = (await somaDaLoja(loja.id)).toFixed(2); } catch (erro) {
      if (erro.code !== 'ENOENT') throw erro;
      soma = 'sem dados';
    }
    linhas.push(`${loja.nome}: ${soma}`);
  }
  await fs.mkdir(SAIDA, { recursive: true });
  await fs.writeFile(path.join(SAIDA, 'relatorio.txt'), `${linhas.join('\n')}\n`);
}

gerar().catch((erro) => { console.error(erro.message); process.exitCode = 1; });
