// src/design/eventos.js (v0.59.0) — avisa quem quer saber que a ferramenta "design" acabou de mudar um design (o
// modo site, para a página recarregar o quadro na hora). Sem ninguém ouvindo, não faz nada. Só passa o caminho: quem
// ouve confere se é um design da pasta dele.
'use strict';

const path = require('path');

const ouvintes = new Set();

/** A ferramenta chama com o arquivo que acabou de gravar. Nunca lança. */
function avisar(caminho) {
  if (typeof caminho !== 'string' || !caminho || caminho.includes('\0')) return;
  const abs = path.resolve(caminho);
  for (const fn of [...ouvintes]) {
    try { fn(abs); } catch { /* um ouvinte com problema não derruba a ferramenta */ }
  }
}

/** @returns {() => void} para de ouvir */
function observar(fn) {
  ouvintes.add(fn);
  return () => { ouvintes.delete(fn); };
}

module.exports = { avisar, observar };
