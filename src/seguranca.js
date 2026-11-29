'use strict';
// src/seguranca.js (v0.73.0) — a segurança da conversa no Node. O núcleo (as regras, os safetySettings do Gemini e o
// filtro de palavrões) é o mesmo das páginas: src/site/publico/seguranca-nucleo.js.
//   config segurancaConversa: 'padrao' (o padrão) | 'familia' | 'desligada' — os safetySettings mandados ao Gemini;
//   config filtroPalavroes: true (o padrão) | false — o que aparece no terminal e no site sai sem palavrão.
// As regras de conduta (REGRAS) entram sempre na instrução de sistema do agente (src/agent.js).
const N = require('./site/publico/seguranca-nucleo');

const NIVEIS_OK = Object.freeze(['padrao', 'familia', 'desligada']);
const nivelDaConfig = (cfg) => (cfg && NIVEIS_OK.includes(cfg.segurancaConversa) ? cfg.segurancaConversa : 'padrao');
const filtroLigado = (cfg) => !(cfg && cfg.filtroPalavroes === false);
/** O filtro do streaming, ou um que não mexe em nada (o filtro desligado na config). */
function filtroDaConfig(cfg) {
  if (filtroLigado(cfg)) return N.criarFiltro();
  return { empurrar: (t) => String(t ?? ''), fim: () => '' };
}

module.exports = { ...N, NIVEIS_OK, nivelDaConfig, filtroLigado, filtroDaConfig };
