// src/musica/eventos.js (v0.67.0) — a ferramenta "musica" (ações "compor" e "propor") mostra a música que fez no
// estúdio do site, enquanto a pessoa conversa por ele: a página oferece "Ouvir" e "Usar esta música" (nunca troca
// sozinha a música aberta). Sem ninguém ouvindo (o terminal, uma rotina), não faz nada e devolve false.
// Só passa uma música já conferida por src/site/publico/musica-nucleo.js (validarMusica); a página confere de novo.
'use strict';

const ouvintes = new Set();

/**
 * @param {{ musica: object }} ev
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
