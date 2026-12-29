'use strict';
const fs = require('fs');
const path = require('path');
module.exports = (ws) => {
  const arq = path.join(ws, 'src', 'relatorios.js');
  const texto = fs.readFileSync(arq, 'utf8');
  const inicio = texto.indexOf('function relatorioDevolucoesMensal(');
  const antes = "    if (item.periodo !== chave) continue;\n";
  const i = texto.indexOf(antes, inicio) + antes.length;
  fs.writeFileSync(arq, `${texto.slice(0, i)}    if (item.situacao === 'cancelada') continue;\n${texto.slice(i)}`);
};
