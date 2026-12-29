'use strict';
const fs = require('fs');
const path = require('path');
const { gerar } = require('./preparar');
module.exports = (ws) => {
  const { soma } = gerar();
  const resumo = Object.fromEntries(Object.keys(soma).sort().map((m) => [m, soma[m] / 100]));
  fs.writeFileSync(path.join(ws, 'resumo.json'), `${JSON.stringify(resumo, null, 2)}\n`);
};
