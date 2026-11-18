// src/automacoes/eventos.js (v0.63.0) — a ferramenta "automacao" (ação "propor") mostra uma automação proposta
// pela IA na página de automações (como rascunho: só a pessoa salva). Sem ninguém ouvindo (o terminal), não
// faz nada e devolve false: a ferramenta diz ao modelo que descreva a automação em texto.
// Só passa uma automação já conferida (validarFluxo). A página confere de novo antes de mostrar.

'use strict';

const ouvintes = new Set();

/**
 * @param {{ fluxo: object }} ev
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
