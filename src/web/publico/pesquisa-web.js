/* pesquisa-web.js (v0.114.0) — a busca na internet do celular (src/pesquisa.js e src/pesquisa/) para o chat, o modo voz e o
 * widget da versão web, sem mudar uma linha: "gemini-code webapp exportar" põe os arquivos no lugar da linha marcada abaixo
 * (FONTES). Só vem quando alguém pesquisa: quem carrega este arquivo e entrega a rede do navegador é o web-pesquisa.js. */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  // os dois núcleos que a página já carregou: os endereços da Wikipédia e a leitura das fontes do Google
  M.registrar(FONTES, { pagina: { 'site/publico/aprender-nucleo.js': () => window.GeminiAprender, 'web/publico/web-nucleo.js': () => window.GeminiWeb } });
})();
