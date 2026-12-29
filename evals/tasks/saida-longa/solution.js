'use strict';
const fs = require('fs');
const path = require('path');
module.exports = (ws) => {
  const arq = path.join(ws, 'src', 'prazo.js');
  fs.writeFileSync(arq, fs.readFileSync(arq, 'utf8').replace('distancia >= 1000', 'distancia > 1000'));
};
