/* ias-web.js (v0.105.0) — as outras IAs da versão web: o mesmo código do celular, sem mudar uma linha (a tabela de
 * src/ias.js com os endereços oficiais fixos, conferir a chave pela lista de modelos sem gastar crédito, o pedido nos três
 * formatos e, v0.107.0, quem responde no Normal e no Ultra: src/escolhaDeModelo.js). "gemini-code webapp exportar" põe os
 * arquivos no lugar da linha marcada abaixo (FONTES), e o carregador é o de modulos-web.js. Quem usa é o web-servicos.js
 * (a configuração e as chaves vêm do cofre, nunca de um arquivo). Sem eval e sem nada de fora: roda com a CSP da página
 * (script-src 'self'). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);
})();
