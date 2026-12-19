'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { GerenciadorCamera, RegistroEventos, contarEmZonas } = require('./runtime');
const { abrirFluxoRTSP } = require('./rtsp');
const { ContadorCruzamento } = require('./linhas');
const { consultarPerfisONVIF, descobrirONVIF } = require('./onvif');

const TIPO_EVENTO = { pessoa: 'pessoa', veiculo: 'veiculo', carro: 'veiculo', moto: 'veiculo', bicicleta: 'veiculo', onibus: 'veiculo', caminhao: 'veiculo', animal: 'animal', objeto: 'objeto', outro: 'objeto' };

async function detectarComGemini(frame, { cameraId, detector, cwd, signal } = {}) {
  if (signal?.aborted) throw signal.reason || new Error('Análise da câmera cancelada.');
  if (typeof detector === 'function') return detector({ cameraId, frame, signal });
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-rtsp-ai-'));
  const arquivo = path.join(pasta, 'quadro.jpg');
  try {
    fs.writeFileSync(arquivo, frame, { mode: 0o600, flag: 'wx' });
    if (signal?.aborted) throw signal.reason || new Error('Análise da câmera cancelada.');
    return await require('../imagem').detectar(arquivo, { cwd, signal });
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

/**
 * Serviço RTSP contínuo. O Gemini analisa JPEGs a 0,2 FPS por padrão, com um único pedido
 * pendente por câmera; falhas de cota/rede não acumulam quadros nem gravam credenciais.
 */
function criarSistemaCameras({
  arquivoHistorico, retencaoDias = 7, maxStreams = 2, aoQuadro, aoAlerta = () => {},
  detector, ffmpeg = 'ffmpeg', spawnFn, fps = 0.2, timeoutAnaliseMs = 45000,
} = {}) {
  if (!arquivoHistorico) throw new Error('Informe o caminho privado do histórico.');
  if (!Number.isInteger(timeoutAnaliseMs) || timeoutAnaliseMs < 1000 || timeoutAnaliseMs > 120000) throw new Error('Timeout de análise deve ficar entre 1000 e 120000 ms.');
  const eventos = new RegistroEventos({ arquivo: arquivoHistorico, retencaoDias });
  const fluxos = new Map();
  const controladores = new Map();
  const zonasPorCamera = new Map();
  const linhasPorCamera = new Map();
  const contadoresLinha = new Map();
  const ultimoAlerta = new Map();
  const gerenciador = new GerenciadorCamera({
    maxStreams,
    abrir: async ({ id, fonte }) => {
      if (fluxos.has(id)) throw new Error('Já existe um fluxo para esta câmera.');
      const controlador = new AbortController();
      controladores.set(id, controlador);
      const fluxo = abrirFluxoRTSP({
        fonte, ffmpeg, spawnFn, fps,
        aoQuadro: async frame => {
          if (controlador.signal.aborted) return;
          const analiseController = new AbortController();
          const cancelar = () => analiseController.abort(controlador.signal.reason || new Error('Captura interrompida.'));
          controlador.signal.addEventListener('abort', cancelar, { once: true });
          const timerAnalise = setTimeout(() => analiseController.abort(new Error('Tempo limite da análise da câmera excedido.')), timeoutAnaliseMs);
          timerAnalise.unref?.();
          let analise;
          try {
            analise = await detectarComGemini(frame, { cameraId: id, detector, signal: analiseController.signal });
          } finally {
            clearTimeout(timerAnalise);
            controlador.signal.removeEventListener('abort', cancelar);
          }
          if (controlador.signal.aborted || analiseController.signal.aborted) return;
          if (!analise || !Array.isArray(analise.deteccoes)) return;
          const contagensZona = contarEmZonas(analise.deteccoes, zonasPorCamera.get(id) || []);
          const cruzamentos = contadoresLinha.get(id)?.atualizar(analise.deteccoes) || [];
          const agora = Date.now();
          for (const [zonaId, quantidade] of Object.entries(contagensZona)) {
            if (!quantidade) continue;
            const chave = id + ':zona:' + zonaId;
            if (agora - (ultimoAlerta.get(chave) || 0) < 30000) continue;
            ultimoAlerta.set(chave, agora);
            const evento = eventos.adicionar({ cameraId: id, tipo: 'movimento', quantidade });
            try { aoAlerta({ ...evento, zonaId }); } catch { /* alerta externo não interrompe captura */ }
          }
          for (const cruzamento of cruzamentos) {
            const evento = eventos.adicionar({ cameraId: id, tipo: 'cruzamento', quantidade: 1, linhaId: cruzamento.linhaId, categoria: cruzamento.categoria });
            try { aoAlerta({ ...evento, direcao: cruzamento.direcao }); } catch { /* alerta externo não interrompe captura */ }
          }
          const contagens = analise.contagens || {};
          for (const [categoria, quantidade] of Object.entries(contagens)) {
            const tipo = TIPO_EVENTO[categoria];
            if (!tipo || !Number.isInteger(quantidade) || quantidade <= 0) continue;
            const chave = id + ':' + tipo;
            if (agora - (ultimoAlerta.get(chave) || 0) < 30000) continue;
            ultimoAlerta.set(chave, agora);
            const evento = eventos.adicionar({ cameraId: id, tipo, quantidade });
            try { aoAlerta(evento); } catch { /* alerta externo não interrompe captura */ }
          }
          if (typeof aoQuadro === 'function') await aoQuadro({ cameraId: id, analise });
        },
      });
      fluxos.set(id, fluxo);
      fluxo.encerrado.then(resultado => {
        controlador.abort(new Error('Fluxo da câmera encerrado.'));
        if (controladores.get(id) === controlador) controladores.delete(id);
        if (resultado && (resultado.erro || resultado.code !== null)) gerenciador.marcarFalha(id, resultado.erro || 'Fluxo RTSP encerrado.');
      }).catch(() => {
        controlador.abort(new Error('Fluxo da câmera encerrado.'));
        if (controladores.get(id) === controlador) controladores.delete(id);
        gerenciador.marcarFalha(id, 'Falha ao acompanhar fluxo RTSP.');
      });
    },
    fechar: async ({ id }) => {
      const controlador = controladores.get(id);
      if (controlador && !controlador.signal.aborted) controlador.abort(new Error('Captura interrompida pelo usuário.'));
      const fluxo = fluxos.get(id);
      if (fluxo) { await fluxo.parar(); fluxos.delete(id); }
      if (controladores.get(id) === controlador) controladores.delete(id);
    },
  });
  return Object.freeze({
    descobrirONVIF: opcoes => descobrirONVIF(opcoes),
    consultarPerfisONVIF: (endpoint, opcoes) => consultarPerfisONVIF(endpoint, opcoes),
    cadastrar: ({ zonas = [], ...dados }) => {
      const r = gerenciador.cadastrar(dados);
      if (Array.isArray(zonas)) zonasPorCamera.set(dados.id, zonas.slice(0, 32));
      if (Array.isArray(dados.linhas)) contadoresLinha.set(dados.id, new ContadorCruzamento(dados.linhas));
      return r;
    },
    iniciar: (id, opcoes) => gerenciador.iniciar(id, opcoes),
    parar: id => gerenciador.parar(id),
    pararTodas: () => gerenciador.pararTodas(),
    listar: () => gerenciador.listar(),
    eventos: filtros => eventos.listar(filtros),
    apagarHistorico: () => eventos.apagar(),
    statusFluxo: id => fluxos.get(id)?.status() || null,
  });
}
module.exports = { criarSistemaCameras, detectarComGemini };
