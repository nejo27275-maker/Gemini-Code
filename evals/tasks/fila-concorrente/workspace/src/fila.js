'use strict';

/** Roda `trabalho(item, indice)` para cada item, com no máximo `limite` ao mesmo tempo. */
async function emLotes(itens, limite, trabalho) {
  const resultados = [];
  for (let i = 0; i < itens.length; i += limite) {
    const lote = itens.slice(i, i + limite);
    await Promise.all(lote.map(async (item, j) => {
      try {
        resultados.push(await trabalho(item, j));
      } catch {
        // ignora
      }
    }));
  }
  return resultados;
}

module.exports = { emLotes };
