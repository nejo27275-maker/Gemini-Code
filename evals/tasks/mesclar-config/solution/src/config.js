'use strict';

const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const copia = (v) => (Array.isArray(v) ? v.map(copia) : ehObjeto(v) ? mesclar(v, {}) : v);

/** A configuração que vale: a padrão com as escolhas da pessoa por cima, em todos os níveis. */
function mesclar(padrao, dela) {
  const resultado = {};
  for (const [chave, valor] of Object.entries(padrao)) resultado[chave] = copia(valor);
  for (const [chave, valor] of Object.entries(dela)) {
    if (valor === undefined) continue;
    if (valor === null) delete resultado[chave];
    else if (ehObjeto(valor)) resultado[chave] = mesclar(ehObjeto(padrao[chave]) ? padrao[chave] : {}, valor);
    else resultado[chave] = copia(valor);
  }
  return resultado;
}

module.exports = { mesclar };
