// src/ui/fontesTerminal.js (v0.112.0) — as fontes de uma busca na internet, embaixo da resposta do terminal.
//  - cada fonte aberta com o endereço, para abrir ou copiar;
//  - as do Google só com o nome: o endereço que ele dá é um redirecionamento de umas duzentas letras. Num terminal com
//    cores, o nome é um link de verdade (OSC 8; quem não conhece mostra só o nome);
//  - o que foi pesquisado no Google, com o link da pesquisa: é o que ele pede junto de uma resposta feita com ela.
// Os nomes vêm de fora: sem controles, em uma linha. Num arquivo ou num pipe, nenhum código de terminal.
'use strict';

const { paraExibir } = require('./textoSeguro');

const ESC = String.fromCharCode(27);
const MAX = 20;
const nome = (t, max) => paraExibir(typeof t === 'string' ? t : '').replace(/\s+/g, ' ').trim().slice(0, max);
const LINK_OK = /^https:\/\/[\x21-\x7e]{4,2000}$/;
const comLink = (uri, texto) => `${ESC}]8;;${uri}${ESC}\\${texto}${ESC}]8;;${ESC}\\`;

/** @returns {string[]} as linhas (nenhuma sem fontes nem pesquisas) */
function linhasDasFontes(r, { cores = false } = {}) {
  const fontes = (r && Array.isArray(r.fontes) ? r.fontes : []).filter((f) => f && nome(f.titulo, 160)).slice(0, MAX);
  const consultas = (r && Array.isArray(r.consultas) ? r.consultas : []).map((q) => nome(q, 200)).filter(Boolean).slice(0, 6);
  const linhas = [];
  if (fontes.length) linhas.push('Fontes:');
  fontes.forEach((f, i) => {
    const titulo = nome(f.titulo, 160);
    const uri = LINK_OK.test(f.uri) ? f.uri : '';
    linhas.push(`${String(i + 1).padStart(3)}. ${uri && f.google && cores ? comLink(uri, titulo) : titulo}${uri && !f.google ? ` (${uri})` : ''}`);
  });
  for (const q of consultas) linhas.push(`Pesquisado no Google: ${q} (https://www.google.com/search?q=${encodeURIComponent(q)})`);
  return linhas;
}

module.exports = { linhasDasFontes };
