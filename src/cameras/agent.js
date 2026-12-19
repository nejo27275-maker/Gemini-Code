'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarSistemaCameras } = require('./index');

let sistema = null;
function obterSistema({ maxStreams = 2, retencaoDias = 7, aoAlerta = evento => require('./notificacao').notificarTermux(evento) } = {}) {
  if (sistema) return sistema;
  const pasta = path.join(os.homedir(), '.gemini-code');
  fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
  sistema = criarSistemaCameras({
    arquivoHistorico: path.join(pasta, 'camera-events.json'),
    maxStreams,
    retencaoDias,
    aoAlerta,
  });
  return sistema;
}
function resetarSistemaParaTeste() { sistema = null; }
module.exports = { obterSistema, resetarSistemaParaTeste };
