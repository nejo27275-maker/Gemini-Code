'use strict';
const { totalDoCarrinho } = require('./carrinho');
const { aplicarCupom, cupomValido } = require('./cupons');
const { frete } = require('./frete');

/** O valor final de uma compra, em centavos. */
function valorFinal(itens, { cep, cupom, hoje = new Date() } = {}) {
  let total = totalDoCarrinho(itens);
  if (cupom && cupomValido(cupom, hoje)) total = aplicarCupom(total, cupom);
  return total + frete(total, cep);
}

module.exports = { valorFinal, totalDoCarrinho, aplicarCupom, cupomValido, frete };
