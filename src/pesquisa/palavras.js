// src/pesquisa/palavras.js (v0.112.0) — as palavras de uma busca (src/pesquisa.js) e o quanto um texto fala delas: é como a
// notícia, a pergunta do Stack Overflow e o artigo certos vêm antes dos que só passaram perto.
'use strict';

const { semAcento } = require('./texto');

const VAZIAS = new Set(('a o as os um uma uns umas de da do das dos em no na nos nas ao aos por para pra pelo pela com sem sobre que quem qual quais como onde quando e ou se mais muito '
  + 'hoje ontem agora amanha semana mes ano dia dias ultima ultimas ultimo ultimos principal principais novidade novidades noticia noticias manchete manchetes aconteceu acontecendo acontece '
  + 'esta estao foi sao ser tem teve brasil brasileiro brasileira brasileiros pais mundo mundial news latest today world the of in on for and to is are about what happened '
  + 'an it my how why when does not with from after before using nao depois antes').split(' '));
const pedacos = (t) => semAcento(t).split(/[^a-z0-9]+/);
/** As palavras que dizem o assunto ("quais as últimas notícias sobre juros?" -> ['juros']). */
const palavrasDe = (t) => [...new Set(pedacos(t).filter((p) => p.length >= 2 && !VAZIAS.has(p)))].slice(0, 8);
// "eleição" acha "eleições", "juro" acha "juros"; uma sigla de duas ou três letras (STF, PIB) tem que ser ela mesma
const raiz = (p) => (p.length >= 8 ? p.slice(0, -3) : p.length === 7 ? p.slice(0, -2) : p.length >= 5 ? p.slice(0, -1) : p);
/** Quanto um texto fala do assunto (0: não fala o bastante). No título vale mais. */
function pontos(palavras, titulo, resumo) {
  const noTitulo = pedacos(titulo);
  const noResumo = pedacos(resumo);
  let achadas = 0;
  let total = 0;
  for (const p of palavras) {
    const r = raiz(p);
    const bate = p.length <= 3 ? (x) => x === p : (x) => x.startsWith(r);
    const quanto = noTitulo.some(bate) ? 2 : noResumo.some(bate) ? 1 : 0;
    if (quanto) achadas++;
    total += quanto;
  }
  return achadas >= Math.ceil(palavras.length / 2) ? total : 0;
}

module.exports = { pedacos, palavrasDe, pontos };
