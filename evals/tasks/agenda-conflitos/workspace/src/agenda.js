'use strict';

/** Os pares de eventos que acontecem ao mesmo tempo. Cada evento: { nome, inicio, fim }. */
function conflitos(eventos) {
  const pares = [];
  for (let i = 0; i < eventos.length; i++) {
    for (let j = i + 1; j < eventos.length; j++) {
      const a = eventos[i];
      const b = eventos[j];
      if (a.inicio <= b.inicio && a.fim >= b.inicio) pares.push([a.nome, b.nome]);
    }
  }
  return pares;
}

module.exports = { conflitos };
