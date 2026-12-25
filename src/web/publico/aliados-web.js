/* aliados-web.js (v0.110.0) — os aliados (src/personalAgents.js) do celular na versão web, sem mudar uma linha: as regras
 * de um aliado (nome, instruções, ferramentas, iniciadores), a busca nos arquivos de conhecimento (BM25), a memória e a
 * instrução que vai para a IA. "gemini-code webapp exportar" põe os arquivos no lugar da linha marcada abaixo (FONTES).
 * Onde fica guardado é com o web-aliados.js (o cofre deste navegador): o "fs" continua recusando, e a configuração e as
 * sessões do celular são trocadas por módulos vazios, só para estes (o nome deles começa com "aliados/"). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);
})();
