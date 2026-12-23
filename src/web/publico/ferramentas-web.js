/* ferramentas-web.js (v0.106.0) — as ferramentas do celular que rodam direto na versão web, sem o aparelho: a saúde
 * (só no modo medicina), as compras, os desafios e a lista de tarefas. O mesmo código do celular (src/saude.js,
 * src/compras.js, src/desafios.js, src/tools/*Tools.js), sem mudar uma linha: "gemini-code webapp exportar" põe os
 * arquivos no lugar da linha marcada abaixo (FONTES), e o carregador é o de modulos-web.js. Os dados não vão para
 * arquivo nenhum: o web-servicos.js troca o "jsonStore" por um que guarda no cofre deste navegador (cifrado). Sem eval
 * e sem nada de fora: roda com a CSP da página (script-src 'self'). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);
})();
