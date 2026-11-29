// src/bibliotecaQuebrada.js (v0.53.3) — um programa (o ffmpeg, o ImageMagick) que nem abre porque falta uma
// biblioteca. No Termux é quase sempre uma atualização pela metade: um "pkg install" subiu o pacote de versão e uma
// dependência dele ficou para trás (ex.: o ffmpeg 9 pedindo o libplacebo.so.387). O conserto é atualizar tudo junto
// ("pkg upgrade"), mas a mensagem do sistema ("CANNOT LINK EXECUTABLE ... not found") não diz isso.
'use strict';

// o linker do Android (bionic), o do Linux (glibc) e o do macOS (dyld)
const PADRAO = /CANNOT LINK EXECUTABLE|error while loading shared libraries|library "[^"]+" not found|Library not loaded/i;

const ehTermux = (env = process.env) => /com\.termux/.test(String(env.PREFIX || '')) || Boolean(env.TERMUX_VERSION);

/**
 * Se o erro é de biblioteca faltando, devolve a dica para consertar (começa com " — "); senão, ''.
 * @param {string} texto a saída de erro do programa
 * @param {{ programa?: string, termux?: boolean }} [o]
 */
function dicaDeBiblioteca(texto, { programa = 'o programa', termux = ehTermux() } = {}) {
  if (!PADRAO.test(String(texto || ''))) return '';
  return termux
    ? ` — ${programa} não abre porque falta uma biblioteca: é uma atualização pela metade. Atualize tudo junto com "pkg upgrade" (sozinho, e responda o que ele perguntar) e tente de novo.`
    : ` — ${programa} não abre porque falta uma biblioteca do sistema: atualize os pacotes (ex.: sudo apt full-upgrade, ou brew upgrade) ou reinstale ${programa}.`;
}

module.exports = { dicaDeBiblioteca, ehTermux, PADRAO };
