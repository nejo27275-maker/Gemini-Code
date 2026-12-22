/* servicos-web.js (v0.105.0) — o Meu dia, a previsão do tempo, as automações e os plugins da versão web: o mesmo código
 * do celular, sem mudar uma linha (src/google/servicos.js, meuDia.js e avisos.js, src/tempo.js, src/automacoes/nos.js,
 * fluxos.js e motor.js, src/plugins.js). "gemini-code webapp exportar" põe esses arquivos no lugar da linha marcada
 * abaixo (FONTES), e o carregador é o de modulos-web.js (o mesmo do treino e da Bíblia). Quem usa é o web-servicos.js.
 * Sem eval e sem nada de fora: roda com a CSP da página (script-src 'self'). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);
})();
