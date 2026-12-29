'use strict';
const fs = require('fs');
const path = require('path');
module.exports = (ws) => {
  const arq = path.join(ws, 'src', 'rotas.js');
  const rota = "\t'GET /saude': function verSaude() {\r\n\t\treturn [200, { ok: true }];\r\n\t},\r\n\r\n";
  fs.writeFileSync(arq, fs.readFileSync(arq, 'utf8').replace("\t'POST /paes'", `${rota}\t'POST /paes'`));
};
