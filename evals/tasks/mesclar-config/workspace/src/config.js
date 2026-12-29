'use strict';

/** A configuração que vale: a padrão com as escolhas da pessoa por cima. */
function mesclar(padrao, dela) {
  return { ...padrao, ...dela };
}

module.exports = { mesclar };
