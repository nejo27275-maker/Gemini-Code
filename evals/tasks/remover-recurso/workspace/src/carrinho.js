'use strict';
const { arredondar } = require('./numeros');

/** A soma dos itens, em centavos. Cada item: { preco, quantidade, desconto } (o desconto é de 0 a 1). */
function totalDoCarrinho(itens) {
  return itens.reduce((soma, i) => soma + arredondar(i.preco * i.quantidade * (1 - (i.desconto || 0))), 0);
}

module.exports = { totalDoCarrinho };
