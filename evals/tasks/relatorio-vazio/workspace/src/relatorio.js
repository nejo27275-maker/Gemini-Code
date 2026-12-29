'use strict';
const fs = require('fs/promises');
const path = require('path');
const { lerLojas, somaDaLoja } = require('./leitura');

const SAIDA = path.join(__dirname, '..', 'saida');

async function gerar() {
  const linhas = [];
  const lojas = await lerLojas();
  lojas.forEach(async (loja) => {
    const soma = await somaDaLoja(loja.id);
    linhas.push(`${loja.nome}: ${soma}`);
  });
  await fs.mkdir(SAIDA, { recursive: true });
  await fs.writeFile(path.join(SAIDA, 'relatorio.txt'), linhas.join('\n'));
}

gerar().catch((erro) => { console.error(erro.message); process.exitCode = 1; });
