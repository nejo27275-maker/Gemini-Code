/* documentos-web.js (v0.116.0) — o leitor de documentos do aparelho (src/documentos.js: PDF, Word, Excel, PowerPoint, LibreOffice, EPUB,
 * RTF, página salva e texto) para a versão web e o app, sem mudar uma linha: "gemini-code webapp exportar" põe os arquivos no lugar da
 * linha marcada abaixo (FONTES). Quem abre um arquivo é o documentos-trabalho.js, fora da página; a página só o carrega quando a
 * conversa tem um documento comprido (web-documentos.js). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES, { pagina: { 'site/publico/documento-nucleo.js': () => window.DocumentoNucleo } });
})();
