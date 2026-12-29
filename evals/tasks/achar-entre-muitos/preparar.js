'use strict';
// O workspace é gerado: 40 e poucos arquivos pequenos, com o mesmo 0.12 em vários lugares que não são o procurado.
const fs = require('fs');
const path = require('path');

const AREAS = ['frete', 'estoque', 'fiscal', 'pagamento', 'cupom', 'entrega', 'relatorio', 'usuario'];
const arquivos = {
  'package.json': `${JSON.stringify({ name: 'loja', version: '1.0.0', private: true, main: 'src/index.js' }, null, 2)}\n`,
  'src/index.js': "'use strict';\nconst { precoFinal } = require('./vendas/preco');\nmodule.exports = { precoFinal };\n",
  'src/vendas/preco.js': "'use strict';\nconst { faixaDoCliente } = require('../clientes/faixa');\nconst { regrasDaLoja } = require('../regras');\n\n/** O preço com o desconto da faixa do cliente. */\nfunction precoFinal(preco, cliente) {\n  const desconto = regrasDaLoja().descontos[faixaDoCliente(cliente)] || 0;\n  return Math.round(preco * (1 - desconto) * 100) / 100;\n}\nmodule.exports = { precoFinal };\n",
  'src/clientes/faixa.js': "'use strict';\n/** A faixa pelo que o cliente já comprou. */\nfunction faixaDoCliente({ totalComprado = 0 } = {}) {\n  if (totalComprado >= 10000) return 'ouro';\n  if (totalComprado >= 3000) return 'prata';\n  return 'bronze';\n}\nmodule.exports = { faixaDoCliente };\n",
  'src/regras/index.js': "'use strict';\nconst fidelidade = require('./fidelidade');\nconst { pontosPorReal } = require('./pontos');\n\nfunction regrasDaLoja() {\n  const descontos = {};\n  for (const { nome, percentual } of fidelidade.faixas) descontos[nome] = percentual / 100;\n  return { descontos, pontosPorReal };\n}\nmodule.exports = { regrasDaLoja };\n",
  'src/regras/fidelidade.js': "'use strict';\n// As faixas do programa de fidelidade.\nmodule.exports = {\n  validadeEmMeses: 12,\n  faixas: [\n    { nome: 'bronze', percentual: 0, pontosMinimos: 0 },\n    { nome: 'prata', percentual: 8, pontosMinimos: 1200 },\n    { nome: 'ouro', percentual: 12, pontosMinimos: 12000 },\n  ],\n};\n",
  'src/regras/pontos.js': "'use strict';\n// Quantos pontos cada real vale. Ouro ganha 12 pontos a cada 100 reais.\nmodule.exports = { pontosPorReal: { bronze: 0.05, prata: 0.08, ouro: 0.12 } };\n",
};
for (const area of AREAS) {
  for (const n of [1, 2, 3, 4]) {
    arquivos[`src/${area}/${area}${n}.js`] = `'use strict';\n// ${area}: parte ${n}\nconst TAXA_${area.toUpperCase()} = 0.${n}2;\nconst DESCONTO_${area.toUpperCase()}_OURO = 0.12; // da ${area}, não da fidelidade\n\nfunction ${area}${n}(valor) {\n  return Math.round(valor * (1 + TAXA_${area.toUpperCase()} - DESCONTO_${area.toUpperCase()}_OURO) * 100) / 100;\n}\nmodule.exports = { ${area}${n} };\n`;
  }
}

module.exports = function preparar(ws) {
  for (const [nome, texto] of Object.entries(arquivos)) {
    fs.mkdirSync(path.dirname(path.join(ws, nome)), { recursive: true });
    fs.writeFileSync(path.join(ws, nome), texto);
  }
};
module.exports.ARQUIVOS = arquivos;
