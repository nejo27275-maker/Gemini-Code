/* model3d-web.js (v0.106.0) — o modelo 3D do celular (src/model3d.js, a prévia em PNG e a ferramenta model3d) para o
 * chat da versão web, sem mudar uma linha: "gemini-code webapp exportar" põe os arquivos no lugar da linha marcada
 * abaixo (FONTES). O carregador é o de modulos-web.js, com o pouco do Node do node-web.js; nada é gravado em disco (o
 * web-servicos.js chama só o "montar", que devolve os bytes do arquivo e da prévia). Nunca roda código do modelo. */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);
})();
