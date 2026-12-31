// src/trocarArquivo.js (v0.113.0) — pôr um arquivo pronto no lugar do antigo (o fim de toda gravação atômica: um temporário ao
// lado e a troca de nome) e apagar um arquivo.
//
// No Windows os dois são recusados ("sem permissão") enquanto outro programa está com o arquivo aberto: o antivírus que confere
// o que acabou de ser gravado, ou outra janela do gemini-code. Isso passa num instante, então aqui é tentado de novo por até 2 s.
// Nos outros sistemas "sem permissão" é mesmo falta de permissão: o erro sobe na hora.
'use strict';

const fs = require('fs');

const ESPERA_MS = 2000;
const OCUPADO = Object.freeze(['EPERM', 'EACCES', 'EBUSY']);
const dormir = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
/** Este erro é só o Windows com o arquivo ocupado (ou ainda sendo apagado)? */
const passaLogo = (e) => process.platform === 'win32' && Boolean(e) && OCUPADO.includes(e.code);

/** Faz `fn` e, enquanto o Windows disser que o arquivo está ocupado, tenta de novo. */
function insistir(fn, { esperaMs = ESPERA_MS } = {}) {
  const ate = Date.now() + esperaMs;
  for (let pausa = 5; ; pausa = Math.min(pausa * 2, 80)) {
    try { return fn(); } catch (e) { if (!passaLogo(e) || Date.now() >= ate) throw e; }
    dormir(pausa);
  }
}
const trocarArquivo = (novo, destino, o) => insistir(() => fs.renameSync(novo, destino), o);
/** Apaga; se o arquivo já não existe, está feito. */
const apagarArquivo = (p, o) => insistir(() => fs.rmSync(p, { force: true }), o);
/** Apaga uma pasta e tudo o que há nela. (O rmSync do Node 22 não insiste com uma pasta em uso, nem com maxRetries.) */
const apagarPastaInteira = (p, o) => insistir(() => fs.rmSync(p, { recursive: true, force: true, maxRetries: 3 }), o);

module.exports = { trocarArquivo, apagarArquivo, apagarPastaInteira, insistir, passaLogo, dormir };
