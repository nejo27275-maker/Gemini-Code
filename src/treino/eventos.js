// src/treino/eventos.js (v0.66.0) — a ferramenta "futebol" (ação "treino") mostra o treino que montou na página do
// modo treino do site, enquanto a pessoa conversa por ela: a página oferece "Usar este treino" (nunca troca sozinha
// um treino em andamento). Sem ninguém ouvindo (o terminal, uma rotina), não faz nada e devolve false.
// Só passa uma sessão já conferida por src/site/publico/treino-nucleo.js (validarSessao); a página confere de novo.
'use strict';

const ouvintes = new Set();

/**
 * @param {{ sessao: object }} ev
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
