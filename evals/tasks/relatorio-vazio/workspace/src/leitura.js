'use strict';
const fs = require('fs/promises');
const path = require('path');

const DADOS = path.join(__dirname, '..', 'dados');

async function lerLojas() {
  return JSON.parse(await fs.readFile(path.join(DADOS, 'lojas.json'), 'utf8'));
}

/** A soma das vendas de uma loja. */
async function somaDaLoja(id) {
  const vendas = JSON.parse(await fs.readFile(path.join(DADOS, 'vendas', `${id}.json`), 'utf8'));
  return vendas.reduce((soma, v) => soma + v.valor, 0);
}

module.exports = { lerLojas, somaDaLoja };
