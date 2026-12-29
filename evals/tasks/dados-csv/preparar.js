'use strict';
// O workspace é gerado: 1.200 vendas, com aspas, ponto e vírgula dentro do nome, milhar com ponto e a situação escrita de
// mais de um jeito. A conta é inteira, em centavos.
const fs = require('fs');
const path = require('path');

const CLIENTES = ['Ana Souza', '"Padaria do Zé; Filhos"', 'Loja Azul', '"Mercado ""Bom Preço"""', 'João Lima'];
const SITUACOES = ['paga', 'paga', 'pendente', 'cancelada', 'paga', 'Cancelada', 'paga'];
const brl = (centavos) => {
  const [r, c] = [Math.floor(centavos / 100), String(centavos % 100).padStart(2, '0')];
  return `${String(r).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c}`;
};
function gerar() {
  const linhas = ['data;cliente;valor;situacao'];
  const soma = {};
  let x = 20261229; // a mesma sequência em toda máquina
  for (let i = 0; i < 1200; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const mes = (x % 12) + 1;
    const dia = (Math.floor(x / 12) % 28) + 1;
    const centavos = 199 + (Math.floor(x / 7) % 350000);
    const situacao = SITUACOES[Math.floor(x / 97) % SITUACOES.length];
    const data = `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/2026`;
    linhas.push([data, CLIENTES[Math.floor(x / 31) % CLIENTES.length], brl(centavos), situacao].join(';'));
    const chave = `2026-${String(mes).padStart(2, '0')}`;
    if (situacao.toLowerCase() !== 'cancelada') soma[chave] = (soma[chave] || 0) + centavos;
  }
  return { csv: `${linhas.join('\n')}\n`, soma };
}
module.exports = function preparar(ws) { fs.writeFileSync(path.join(ws, 'vendas.csv'), gerar().csv); };
module.exports.gerar = gerar;
