'use strict';

/** Roda `trabalho(item, indice)` para cada item, com no máximo `limite` ao mesmo tempo. */
async function emLotes(itens, limite, trabalho) {
  const resultados = new Array(itens.length);
  let proximo = 0;
  let falhou = false;
  async function operario() {
    while (!falhou && proximo < itens.length) {
      const i = proximo++;
      try {
        resultados[i] = await trabalho(itens[i], i);
      } catch (e) {
        falhou = true;
        throw e;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, operario));
  return resultados;
}

module.exports = { emLotes };
