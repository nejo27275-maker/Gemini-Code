'use strict';
// O serviço de câmeras deste processo (v0.103.0): um só, compartilhado pela ferramenta camera_ip do agente, pelo painel
// do site (/cameras) e pelo comando "gemini-code camera ip". O cadastro e o histórico ficam em ~/.gemini-code/cameras
// (CAMERAS_DIR: protegida e secreta para as ferramentas de arquivo da IA).
const fs = require('node:fs');
const path = require('node:path');
const { criarSistemaCameras } = require('./index');
const { RegistroEventos } = require('./runtime');

let sistema = null;

function pastaCameras() {
  const { CAMERAS_DIR } = require('../config');
  fs.mkdirSync(CAMERAS_DIR, { recursive: true, mode: 0o700 });
  return CAMERAS_DIR;
}

function limitesDaConfig() {
  try {
    const cfg = require('../config').loadConfig();
    const max = Number.isInteger(cfg.camerasMaxSimultaneas) ? Math.max(1, Math.min(8, cfg.camerasMaxSimultaneas)) : 2;
    const retencao = Number.isInteger(cfg.camerasRetencaoDias) ? Math.max(1, Math.min(90, cfg.camerasRetencaoDias)) : 7;
    return { max, retencao };
  } catch { return { max: 2, retencao: 7 }; }
}

function obterSistema({ maxStreams, retencaoDias, aoAlerta = evento => require('./notificacao').notificarTermux(evento) } = {}) {
  if (sistema) return sistema;
  const pasta = pastaCameras();
  const limites = limitesDaConfig();
  sistema = criarSistemaCameras({
    arquivoHistorico: path.join(pasta, 'eventos.json'),
    arquivoRegistro: path.join(pasta, 'cameras.json'),
    maxStreams: maxStreams || limites.max,
    retencaoDias: retencaoDias || limites.retencao,
    aoAlerta,
  });
  return sistema;
}

/** Só o histórico (para o evento do app Android, sem abrir o serviço inteiro). */
function registroDeEventos() {
  return new RegistroEventos({ arquivo: path.join(pastaCameras(), 'eventos.json'), retencaoDias: limitesDaConfig().retencao });
}

function resetarSistemaParaTeste() { sistema = null; }
module.exports = { obterSistema, registroDeEventos, pastaCameras, resetarSistemaParaTeste };
