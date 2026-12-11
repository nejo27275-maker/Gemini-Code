// src/estudo/eventos.js (v0.87.0) — a ferramenta "estudo" (ações "cartoes" e "quiz") mostra o que fez na página do
// modo de estudo, enquanto a pessoa conversa por ela: a página oferece "Guardar estes cartões" e "Fazer o quiz" (nunca
// guarda sozinha). Sem ninguém ouvindo (o terminal, uma rotina), não faz nada e devolve false.
// Só passa o que já foi conferido por src/site/publico/estudo-nucleo.js (validarBaralho, validarQuiz); a página e o
// servidor conferem de novo.
'use strict';

const ouvintes = new Set();

/**
 * @param {{ baralho: object } | { quiz: object }} ev
 * @returns {boolean} alguém (a página aberta) recebeu
 */
function mostrar(ev) {
  let entregue = false;
  for (const fn of [...ouvintes]) {
    try { if (fn(ev) !== false) entregue = true; } catch { /* um ouvinte com problema não derruba a ferramenta */ }
  }
  return entregue;
}

/** @returns {() => void} para de ouvir */
function observar(fn) {
  ouvintes.add(fn);
  return () => { ouvintes.delete(fn); };
}

module.exports = { mostrar, observar };
