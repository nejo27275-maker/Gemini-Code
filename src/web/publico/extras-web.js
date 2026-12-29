/* extras-web.js (v0.110.0) — as ferramentas grandes do chat que só vêm quando a IA chama uma delas (como o modelo 3D): o
 * treinador de futebol, a academia, o estúdio de música (com o instrumental da Lyria), o vídeo com IA (Gemini Omni), os
 * links do telefone e os sinais de golpe. O mesmo código do celular, sem mudar uma linha: "gemini-code webapp exportar"
 * põe os arquivos no lugar da linha marcada abaixo (FONTES); o nome de cada um começa com "extras/", para o disco de
 * mentira (na memória) e a configuração valerem só para eles. Quem chama e entrega é o web-extras.js. */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  // o disco de mentira: o que o vídeo com IA "grava" fica aqui, e o web-extras.js pega e apaga
  const disco = new Map();
  const erroDe = (code) => Object.assign(new Error(code), { code });
  const fs = Object.freeze({
    constants: Object.freeze({ COPYFILE_EXCL: 1 }),
    mkdirSync() {},
    existsSync: (c) => disco.has(c),
    writeFileSync(c, b) { if (disco.has(c)) throw erroDe('EEXIST'); disco.set(c, b); },
    linkSync(de, para) { if (!disco.has(de)) throw erroDe('ENOENT'); if (disco.has(para)) throw erroDe('EEXIST'); disco.set(para, disco.get(de)); },
    rmSync(c) { disco.delete(c); },
  });
  M.registrar(FONTES, { familia: 'extras/', nativos: Object.freeze({ fs, child_process: Object.freeze({}), process: Object.freeze({ pid: 1, cwd: () => '/web', env: Object.freeze({}), platform: 'web' }) }), pagina: { 'extras/disco.js': () => disco } });
})();
