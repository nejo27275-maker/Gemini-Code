'use strict';

// Captura RTSP local via FFmpeg com fila de um quadro e reconexão limitada.
// v0.103.0: `entrada` (o relé autenticado de rtspAuth.js, sempre em 127.0.0.1) no lugar da URL da câmera, um vigia
// que derruba o FFmpeg quando nenhum byte chega por `semDadosMs` (câmera desligada, rede caída: o FFmpeg pode ficar
// parado para sempre esperando), e `aoAmostra`, uma miniatura cinza de 32x18 por quadro (pipe:3) para a detecção de
// movimento local, sem IA.
const { spawn } = require('node:child_process');
const { encerrarFilho } = require('../arvoreDeProcessos');

const AMOSTRA_LARGURA = 32;
const AMOSTRA_ALTURA = 18;
const AMOSTRA_BYTES = AMOSTRA_LARGURA * AMOSTRA_ALTURA;

function abrirFluxoRTSP({
  fonte, entrada, aoQuadro, aoAmostra, ffmpeg = 'ffmpeg', spawnFn = spawn,
  maxFrameBytes = 2 * 1024 * 1024, fps = 0.2, maxTentativas = 5, backoffInicialMs = 1000,
  semDadosMs, aoEstado = () => {},
} = {}) {
  if (!fonte || typeof fonte.host !== 'string') throw new Error('Fonte RTSP não validada.');
  if (typeof aoQuadro !== 'function') throw new Error('Informe o callback de quadros.');
  if (aoAmostra !== undefined && typeof aoAmostra !== 'function') throw new Error('Callback de amostra inválido.');
  if (!Number.isInteger(maxFrameBytes) || maxFrameBytes < 65536 || maxFrameBytes > 8 * 1024 * 1024) throw new Error('Limite de quadro inválido.');
  if (!Number.isFinite(fps) || fps < 0.2 || fps > 5) throw new Error('FPS de análise deve ficar entre 0,2 e 5.');
  if (!Number.isInteger(maxTentativas) || maxTentativas < 0 || maxTentativas > 10) throw new Error('Tentativas de reconexão inválidas.');
  if (!Number.isInteger(backoffInicialMs) || backoffInicialMs < 1 || backoffInicialMs > 30000) throw new Error('Intervalo de reconexão inválido.');
  if (entrada !== undefined && (typeof entrada !== 'string' || !/^rtsp:\/\/127\.0\.0\.1:\d{1,5}\/[0-9a-f]{32}\//.test(entrada))) {
    throw new Error('A entrada do FFmpeg só pode ser o relé local do gemini-code.');
  }
  const vigia = semDadosMs === undefined ? Math.max(20000, Math.ceil(4000 / fps)) : semDadosMs;
  if (!Number.isInteger(vigia) || vigia < 1000 || vigia > 120000) throw new Error('Prazo sem dados inválido.');
  const url = entrada || `${fonte.protocolo}//${fonte.host}:${fonte.porta}${fonte.caminho}`;
  const base = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-rtsp_transport', 'tcp', '-i', url, '-an'];
  const args = aoAmostra
    ? [...base, '-filter_complex', `[0:v]fps=${fps},split=2[j][g];[j]scale=640:360:force_original_aspect_ratio=decrease[jo];[g]scale=${AMOSTRA_LARGURA}:${AMOSTRA_ALTURA},format=gray[go]`,
      '-map', '[jo]', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1', '-map', '[go]', '-f', 'rawvideo', 'pipe:3']
    : [...base, '-vf', `fps=${fps},scale=640:360:force_original_aspect_ratio=decrease`, '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'];
  let child = null, childEncerrado = true, acumulado = Buffer.alloc(0), amostras = Buffer.alloc(0), ocupado = false;
  let fechado = false, parado = false, erro = null, tentativas = 0, timer = null, timerVigia = null;
  let ultimoDado = 0, quadros = 0, ultimoQuadro = 0;
  let resolver;
  const encerrado = new Promise(resolve => { resolver = resolve; });
  const avisar = (e) => { try { aoEstado(e); } catch { /* o observador não derruba a captura */ } };

  function processarBuffer() {
    if (fechado || ocupado) return;
    while (!ocupado) {
      const inicio = acumulado.indexOf(Buffer.from([0xff,0xd8]));
      if (inicio < 0) { if (acumulado.length > 1) acumulado = acumulado.subarray(-1); return; }
      const fim = acumulado.indexOf(Buffer.from([0xff,0xd9]), inicio + 2);
      if (fim < 0) { if (inicio > 0) acumulado = acumulado.subarray(inicio); return; }
      const quadro = Buffer.from(acumulado.subarray(inicio, fim + 2));
      acumulado = acumulado.subarray(fim + 2);
      if (quadro.length > maxFrameBytes) continue;
      quadros++;
      ultimoQuadro = Date.now();
      if (tentativas && quadros === 1) avisar({ tipo: 'reconectado', tentativas });
      ocupado = true;
      Promise.resolve().then(() => aoQuadro(quadro))
        .catch(e => { erro = String(e && e.message || e || 'falha na análise').slice(0,180); })
        .finally(() => { ocupado = false; processarBuffer(); });
    }
  }

  function finalizar() {
    if (fechado) return;
    fechado = true;
    clearInterval(timerVigia);
    resolver({ code: null, signal: null, erro, tentativas });
  }

  function iniciar() {
    if (parado || fechado) return;
    acumulado = Buffer.alloc(0);
    amostras = Buffer.alloc(0);
    quadros = 0;
    try {
      child = spawnFn(ffmpeg, args, { shell: false, windowsHide: true, stdio: ['ignore','pipe','pipe', aoAmostra ? 'pipe' : 'ignore'] });
      childEncerrado = false;
    } catch (e) {
      child = null;
      childEncerrado = true;
      erro = String(e && e.message || e).slice(0,180);
      reagendar();
      return;
    }
    ultimoDado = Date.now();
    child.stderr?.on('data', () => {});
    child.on('error', e => { erro = e && e.code === 'ENOENT' ? 'FFmpeg não está instalado (no Termux: pkg install ffmpeg).' : String(e && e.message || e).slice(0,180); });
    child.stdout.on('data', chunk => {
      if (parado || fechado) return;
      ultimoDado = Date.now();
      acumulado = Buffer.concat([acumulado, chunk]);
      if (acumulado.length > maxFrameBytes * 2) {
        const inicio = acumulado.lastIndexOf(Buffer.from([0xff,0xd8]));
        acumulado = inicio >= 0 ? acumulado.subarray(inicio) : Buffer.alloc(0);
      }
      processarBuffer();
    });
    const saidaAmostra = aoAmostra && child.stdio && child.stdio[3];
    if (saidaAmostra) {
      saidaAmostra.on('error', () => {});
      saidaAmostra.on('data', chunk => {
        if (parado || fechado) return;
        amostras = Buffer.concat([amostras, chunk]);
        while (amostras.length >= AMOSTRA_BYTES) {
          const amostra = Buffer.from(amostras.subarray(0, AMOSTRA_BYTES));
          amostras = amostras.subarray(AMOSTRA_BYTES);
          try { aoAmostra(amostra); } catch { /* a detecção de movimento não derruba a captura */ }
        }
      });
    }
    child.once('close', (code, signal) => {
      childEncerrado = true;
      if (parado || fechado) { finalizar(); return; }
      erro = erro || (code ? `FFmpeg encerrou com código ${code}` : signal ? `FFmpeg encerrou: ${signal}` : 'Fluxo RTSP foi encerrado.');
      avisar({ tipo: 'queda', erro });
      reagendar();
    });
  }

  function reagendar() {
    if (parado || fechado) return;
    if (tentativas >= maxTentativas) { finalizar(); return; }
    const espera = Math.min(30000, backoffInicialMs * (2 ** tentativas));
    tentativas++;
    timer = setTimeout(iniciar, espera);
    timer.unref?.();
  }

  // o vigia: sem nenhum byte do FFmpeg por `vigia` ms, a câmera parou de mandar vídeo — derruba e reconecta
  timerVigia = setInterval(() => {
    if (parado || fechado || childEncerrado || !child) return;
    if (Date.now() - ultimoDado > vigia) {
      erro = 'A câmera parou de enviar vídeo (sem dados).';
      encerrarFilho(child, 'SIGKILL');
    }
  }, Math.min(5000, Math.max(250, Math.floor(vigia / 4))));
  timerVigia.unref?.();

  iniciar();
  return {
    get pid() { return child?.pid || null; },
    async parar() {
      if (parado) return encerrado;
      parado = true;
      if (timer) clearTimeout(timer);
      clearInterval(timerVigia);
      if (child && !childEncerrado && !fechado) encerrarFilho(child);
      else finalizar();
      return encerrado;
    },
    encerrado,
    status: () => ({ ativo: !fechado && !parado, reconexoes: tentativas, erro, ultimoQuadro: ultimoQuadro || null }),
  };
}
module.exports = { abrirFluxoRTSP, AMOSTRA_BYTES, AMOSTRA_LARGURA, AMOSTRA_ALTURA };
