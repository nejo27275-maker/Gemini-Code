'use strict';
// Usado pelos testes que tentam muitos textos ao acaso (escrita.test.js, codigo.test.js).
/** Um sorteio que se repete (para um erro aparecer igual em toda rodada). */
function sorteio(semente) {
  let s = semente >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
module.exports = { sorteio };
