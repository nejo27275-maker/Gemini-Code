// src/xadrez/eventos.js (v0.61.0) — a ferramenta "xadrez" (ação "mostrar") desenha setas e casas no tabuleiro da
// página de xadrez do site, enquanto a pessoa conversa por ela. Sem ninguém ouvindo (o terminal, uma rotina), não
// faz nada e devolve false: a ferramenta diz ao modelo que descreva em texto.
// Só passa o que já foi conferido (um FEN que o motor aceita, lances UCI, casas, um título curto e limpo). A página
// confere tudo de novo antes de desenhar.
'use strict';

const ouvintes = new Set();

/**
 * @param {{ fen?: string, setas?: string[], casas?: string[], texto?: string }} ev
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
