'use strict';
// tests/sistemaDoTeste.js (v0.107.0) — o que muda nos testes de um sistema para o outro. A suíte roda no Linux, no Mac e
// no Windows (.github/workflows/computador.yml); o que só existe num deles está em tests/soNoLinux.json, com o motivo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WINDOWS = process.platform === 'win32';

/** As permissões do arquivo (0600, 0700). O Windows não as mostra nos bits do modo (lá quem guarda é a pasta da conta). */
function conferirModo(arquivo, modo) {
  const real = fs.statSync(arquivo).mode & 0o777; // tem que existir em todo sistema
  if (!WINDOWS) assert.equal(real, modo, arquivo);
}

/** Um caminho escrito com "/" no teste, do jeito que este sistema o escreve. */
const local = (p) => p.split('/').join(path.sep);

/** O texto com os caminhos escritos com "/" (para comparar uma saída que mostra um caminho). */
const comBarra = (t) => (WINDOWS ? String(t).replace(/\\/g, '/') : String(t));

/** Uma pasta temporária só deste arquivo de teste: o Windows lê TEMP e TMP; os outros, TMPDIR. */
function usarPastaTemporaria(pasta) { for (const v of ['TMPDIR', 'TEMP', 'TMP']) process.env[v] = pasta; }

module.exports = { WINDOWS, conferirModo, local, comBarra, usarPastaTemporaria };
