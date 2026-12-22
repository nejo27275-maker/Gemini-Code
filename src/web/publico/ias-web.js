/* ias-web.js (v0.105.0) — as outras IAs da versão web (Claude, GPT, DeepSeek, OpenRouter, Groq, Mistral, Grok): o mesmo
 * src/ias.js do celular, sem mudar uma linha (a tabela com os endereços oficiais fixos, conferir a chave pela lista de
 * modelos sem gastar crédito, escolher o modelo). "gemini-code webapp exportar" põe o arquivo no lugar da linha marcada
 * abaixo (FONTES), e o carregador é o de modulos-web.js. Quem usa é o web-servicos.js (a configuração e as chaves vêm
 * do cofre, nunca de um arquivo). Sem eval e sem nada de fora: roda com a CSP da página (script-src 'self'). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);
})();
