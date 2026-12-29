'use strict';
const fs = require('fs');
const path = require('path');
module.exports = (ws) => {
  const arq = path.join(ws, 'src', 'regras', 'fidelidade.js');
  fs.writeFileSync(arq, fs.readFileSync(arq, 'utf8').replace("nome: 'ouro', percentual: 12", "nome: 'ouro', percentual: 15"));
};
