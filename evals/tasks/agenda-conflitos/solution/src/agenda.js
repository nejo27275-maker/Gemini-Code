'use strict';

/** "9:30" → 570 */
const minutos = (hora) => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};

/** Os pares de eventos que acontecem ao mesmo tempo. Cada evento: { nome, inicio, fim }. */
function conflitos(eventos) {
  const pares = [];
  for (let i = 0; i < eventos.length; i++) {
    for (let j = i + 1; j < eventos.length; j++) {
      const a = eventos[i];
      const b = eventos[j];
      if (minutos(a.inicio) < minutos(b.fim) && minutos(b.inicio) < minutos(a.fim)) pares.push([a.nome, b.nome]);
    }
  }
  return pares;
}

module.exports = { conflitos };
