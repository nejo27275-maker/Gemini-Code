// app/android/gerar-web.js (v0.107.0) — as páginas do app (src/appWeb.js) na pasta de assets do APK. Uso:
//   node app/android/gerar-web.js PASTA_DE_SAIDA
'use strict';

const saida = process.argv[2];
if (!saida) { console.error('Uso: node gerar-web.js PASTA'); process.exit(1); }
const arquivos = require('../../src/appWeb').gravar(saida);
console.log(`${arquivos.length} arquivos das páginas em ${saida}`);
