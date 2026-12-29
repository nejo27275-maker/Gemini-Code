'use strict';

/** O frete, em centavos: grátis a partir de R$ 200; mais barato na capital (CEP que começa com 0). */
function frete(total, cep = '') {
  if (total >= 20000) return 0;
  return String(cep).startsWith('0') ? 990 : 1990;
}

module.exports = { frete };
