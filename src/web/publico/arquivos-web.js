/* arquivos-web.js (v0.106.0) — a engenharia reversa (src/reversa) e a procura de segredos (src/securityScan.js) do
 * celular para a página Arquivos da versão web, sem mudar uma linha: "gemini-code webapp exportar" põe os arquivos no
 * lugar da linha marcada abaixo (FONTES). O carregador é o de modulos-web.js, com o pouco do Node do node-web.js (o
 * Buffer, o inflate do ZIP, os resumos e o certificado); o "fs" continua recusando: o arquivo vem do seletor do
 * navegador, só na memória (ArquivoNaMemoria). Sem eval e sem nada de fora: roda com a CSP da página. */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);
})();
