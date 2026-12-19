'use strict';

const { GerenciadorCamera, RegistroEventos, contarEmZonas } = require('./runtime');
const { abrirFluxoRTSP } = require('./rtsp');
const { descobrirONVIF } = require('./onvif');

/**
 * Cria um serviço RTSP local. O callback de análise é fornecido pelo app (Gemini/local).
 * Não inicia fontes ao cadastrar; iniciar() sempre exige consentimento explícito.
 */
function criarSistemaCameras({ arquivoHistorico, retencaoDias = 7, maxStreams = 2, aoQuadro, ffmpeg = 'ffmpeg', spawnFn } = {}) {
  if (typeof aoQuadro !== 'function') throw new Error('Configure aoQuadro com o detector de visão escolhido.');
  const eventos = new RegistroEventos({ arquivo: arquivoHistorico, retencaoDias });
  const fluxos = new Map();
  const gerenciador = new GerenciadorCamera({
    maxStreams,
    abrir: async ({ id, fonte }) => {
      if (fluxos.has(id)) throw new Error('Já existe um fluxo para esta câmera.');
      const fluxo = abrirFluxoRTSP({
        fonte, ffmpeg, spawnFn,
        aoQuadro: async frame => {
          const analise = await aoQuadro({ cameraId: id, frame });
          if (analise && Array.isArray(analise.deteccoes)) {
            const contagensZona = contarEmZonas(analise.deteccoes, analise.zonas || []);
            for (const [zonaId, quantidade] of Object.entries(contagensZona)) {
              if (quantidade > 0) eventos.adicionar({ cameraId: id, tipo: 'movimento', quantidade });
            }
            if (typeof analise.evento === 'string') {
              eventos.adicionar({ cameraId: id, tipo: analise.evento, quantidade: analise.deteccoes.length });
            }
          }
        },
      });
      fluxos.set(id, fluxo);
    },
    fechar: async ({ id }) => {
      const fluxo = fluxos.get(id);
      if (fluxo) { await fluxo.parar(); fluxos.delete(id); }
    },
  });
  return Object.freeze({
    descobrirONVIF: opcoes => descobrirONVIF(opcoes),
    cadastrar: dados => gerenciador.cadastrar(dados),
    iniciar: (id, opcoes) => gerenciador.iniciar(id, opcoes),
    parar: id => gerenciador.parar(id),
    pararTodas: () => gerenciador.pararTodas(),
    listar: () => gerenciador.listar(),
    eventos: filtros => eventos.listar(filtros),
    apagarHistorico: () => eventos.apagar(),
    statusFluxo: id => fluxos.get(id)?.status() || null,
  });
}
module.exports = { criarSistemaCameras };
