'use strict';
// v0.110.0: o aviso de que a resposta terminou, no chat do terminal: o sino (no Termux, o celular vibra; no computador, o som
// ou a barra piscando). Só depois de uma resposta demorada, para não tocar a cada frase. "avisarAoTerminar" na config muda
// os segundos; 0 desliga.
const PADRAO_S = 10;

/** Toca? `levouMs`: quanto a resposta demorou. */
function tocar(levouMs, cfg = {}) {
  const v = cfg && cfg.avisarAoTerminar;
  const segundos = v === false ? 0 : Number.isFinite(Number(v)) && v !== null && v !== '' && v !== true && v !== undefined ? Number(v) : PADRAO_S;
  return segundos > 0 && levouMs >= Math.min(segundos, 3600) * 1000;
}
module.exports = { tocar, PADRAO_S };
