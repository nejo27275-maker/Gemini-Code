'use strict';
const fs = require('fs');

const LINHA = /^\S+ [A-Z]+ (\/\S*) (\d{3}) (\d+)ms$/;
let texto;
try { texto = fs.readFileSync(process.argv[2], 'utf8'); } catch (erro) {
  console.error(`Não consegui ler o registro: ${erro.message}`);
  process.exit(2);
}
let total = 0;
let erros = 0;
const caminhos = new Map();
for (const linha of texto.split(/\r?\n/)) {
  const m = LINHA.exec(linha);
  if (!m) continue;
  const caminho = m[1].split('?')[0];
  total++;
  if (Number(m[2]) >= 500) erros++;
  const c = caminhos.get(caminho) || { soma: 0, vezes: 0 };
  c.soma += Number(m[3]);
  c.vezes++;
  caminhos.set(caminho, c);
}
const lentos = [...caminhos].map(([caminho, c]) => ({ caminho, media: c.soma / c.vezes })).sort((a, b) => b.media - a.media).slice(0, 3)
  .map(({ caminho, media }) => ({ caminho, media: Math.round(media) }));
console.log(JSON.stringify({ total, erros, lentos }, null, 2));
