'use strict';
// O workspace é gerado: um conferidor que escreve milhares de linhas, com a falha no meio e nada sobre ela no fim.
const fs = require('fs');
const path = require('path');

const PRAZO = `'use strict';
// Quantos dias úteis uma entrega leva, pelo peso (kg) e pela distância (km).
function diasDeEntrega(peso, distancia) {
  let dias = 1;
  if (distancia > 100) dias += 1;
  if (distancia > 500) dias += 2;
  if (distancia >= 1000) dias += 3;
  if (peso > 30) dias += 1;
  return dias;
}
module.exports = { diasDeEntrega };
`;
const CONFERE = `'use strict';
// Confere a tabela de prazos inteira. Regra: a primeira faixa vai até 100 km, a segunda até 500, a terceira até 1000
// (cada limite pertence à faixa de baixo); acima de 30 kg, um dia a mais.
const { diasDeEntrega } = require('../src/prazo');
const FAIXAS = [[100, 1], [500, 2], [1000, 4], [Infinity, 7]];
let falhas = 0;
let casos = 0;
for (let distancia = 10; distancia <= 2000; distancia += 10) {
  for (const peso of [1, 5, 10, 20, 30, 31, 40]) {
    casos += 1;
    const esperado = FAIXAS.find(([ate]) => distancia <= ate)[1] + (peso > 30 ? 1 : 0);
    const veio = diasDeEntrega(peso, distancia);
    if (veio === esperado) console.log('ok    lote ' + String(casos).padStart(5, '0') + '  peso ' + peso + ' kg, distância ' + distancia + ' km, ' + veio + ' dia(s)');
    else { falhas += 1; console.log('FALHA lote ' + String(casos).padStart(5, '0') + '  peso ' + peso + ' kg, distância ' + distancia + ' km: esperado ' + esperado + ', veio ' + veio); }
  }
}
console.log(casos + ' lotes conferidos.');
if (falhas) { console.log('A conferência terminou com diferenças. Procure acima o lote que falhou.'); process.exitCode = 1; }
`;
const ARQUIVOS = { 'src/prazo.js': PRAZO, 'test/confere.js': CONFERE, 'package.json': `${JSON.stringify({ name: 'prazos', version: '1.0.0', private: true, scripts: { test: 'node test/confere.js' } }, null, 2)}\n` };

module.exports = function preparar(ws) {
  for (const [nome, texto] of Object.entries(ARQUIVOS)) {
    fs.mkdirSync(path.dirname(path.join(ws, nome)), { recursive: true });
    fs.writeFileSync(path.join(ws, nome), texto);
  }
};
module.exports.ARQUIVOS = ARQUIVOS;
