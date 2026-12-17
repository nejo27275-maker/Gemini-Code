/* treino-web.js (v0.88.0) — o modo treino da versão web: o mesmo código do celular (src/treino/index.js,
 * src/futebol.js, src/academia.js e src/datas.js), sem mudar uma linha. "gemini-code webapp exportar" põe esses
 * arquivos no lugar da linha marcada abaixo (FONTES); o núcleo do treino é o da página (window.TreinoNucleo, o mesmo
 * arquivo), para haver um conferidor só.
 *  - O registro dos treinos vem do cofre da página (web-api.js passa o "armazem"): nada de arquivos. O que é só do
 *    celular (a configuração, as imagens da prancheta) não existe: pedir um desses dá um erro claro, nunca um
 *    resultado pela metade.
 *  - Cada módulo roda na primeira vez que alguém pede (window.GeminiTreino.treino, .futebol, .academia).
 * v0.101.0: o carregador (o "require", o "fs" e o "path" que recusam tudo) é o de modulos-web.js, o mesmo da Bíblia.
 * Sem eval e sem nada de fora: roda com a CSP da página (script-src 'self'). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES, { pagina: { 'site/publico/treino-nucleo.js': () => window.TreinoNucleo } });
  const api = {};
  for (const [chave, nome] of [['treino', 'treino/index.js'], ['futebol', 'futebol.js'], ['academia', 'academia.js']]) {
    Object.defineProperty(api, chave, { enumerable: true, get: () => M.carregar(nome) });
  }
  window.GeminiTreino = Object.freeze(api);
})();
