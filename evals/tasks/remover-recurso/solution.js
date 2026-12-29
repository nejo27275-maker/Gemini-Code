'use strict';
const fs = require('fs');
const path = require('path');

module.exports = function resolver(ws) {
  for (const f of ['src/cupons.js', 'src/datas.js', 'test/cupons.test.js']) fs.rmSync(path.join(ws, f));
  fs.writeFileSync(path.join(ws, 'src/index.js'), `'use strict';
const { totalDoCarrinho } = require('./carrinho');
const { frete } = require('./frete');

/** O valor final de uma compra, em centavos. */
function valorFinal(itens, { cep } = {}) {
  const total = totalDoCarrinho(itens);
  return total + frete(total, cep);
}

module.exports = { valorFinal, totalDoCarrinho, frete };
`);
  const leia = path.join(ws, 'README.md');
  fs.writeFileSync(leia, fs.readFileSync(leia, 'utf8').replace(/## Cupons\n[^#]*/, ''));
};
