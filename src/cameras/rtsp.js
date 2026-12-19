'use strict';

// Captura RTSP local via FFmpeg com fila de um quadro e reconexão limitada.
const { spawn } = require('node:child_process');

function abrirFluxoRTSP({
  fonte, aoQuadro, ffmpeg = 'ffmpeg', spawnFn = spawn,
  maxFrameBytes = 2 * 1024 * 1024, fps = 0.2, maxTentativas = 5, backoffInicialMs = 1000,
  dormir = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  if (!fonte || typeof fonte.host !== 'string') throw new Error('Fonte RTSP não validada.');
  if (typeof aoQuadro !== 'function') throw new Error('Informe o callback de quadros.');
  if (!Number.isInteger(maxFrameBytes) || maxFrameBytes < 65536 || maxFrameBytes > 8 * 1024 * 1024) throw new Error('Limite de quadro inválido.');
  if (!Number.isFinite(fps) || fps < 0.2 || fps > 5) throw new Error('FPS de análise deve ficar entre 0,2 e 5.');
  if (!Number.isInteger(maxTentativas) || maxTentativas < 0 || maxTentativas > 10) throw new Error('Tentativas de reconexão inválidas.');
  if (!Number.isInteger(backoffInicialMs) || backoffInicialMs < 1 || backoffInicialMs > 30000) throw new Error('Intervalo de reconexão inválido.');
  const url = `${fonte.protocolo}//${fonte.host}:${fonte.porta}${fonte.caminho}`;
  const args = ['-nostdin','-hide_banner','-loglevel','error','-rtsp_transport','tcp','-i',url,'-an','-vf',`fps=${fps},scale=640:360:force_original_aspect_ratio=decrease`,'-f','image2pipe','-vcodec','mjpeg','pipe:1'];
  let child = null, childEncerrado = true, acumulado = Buffer.alloc(0), ocupado = false;
  let fechado = false, parado = false, erro = null, tentativas = 0, timer = null;
  let resolver;
  const encerrado = new Promise(resolve => { resolver = resolve; });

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
      ocupado = true;
      Promise.resolve().then(() => aoQuadro(quadro))
        .catch(e => { erro = String(e && e.message || e || 'falha na análise').slice(0,180); })
        .finally(() => { ocupado = false; processarBuffer(); });
    }
  }

  function finalizar() {
    if (fechado) return;
    fechado = true;
    resolver({ code: null, signal: null, erro, tentativas });
  }

  function iniciar() {
    if (parado || fechado) return;
    acumulado = Buffer.alloc(0);
    try {
      child = spawnFn(ffmpeg, args, { shell: false, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
      childEncerrado = false;
    } catch (e) {
      child = null;
      childEncerrado = true;
      erro = String(e && e.message || e).slice(0,180);
      reagendar();
      return;
    }
    child.stderr?.on('data', () => {});
    child.on('error', e => { erro = String(e && e.message || e).slice(0,180); });
    child.stdout.on('data', chunk => {
      if (parado || fechado) return;
      acumulado = Buffer.concat([acumulado, chunk]);
      if (acumulado.length > maxFrameBytes * 2) {
        const inicio = acumulado.lastIndexOf(Buffer.from([0xff,0xd8]));
        acumulado = inicio >= 0 ? acumulado.subarray(inicio) : Buffer.alloc(0);
      }
      processarBuffer();
    });
    child.once('close', (code, signal) => {
      childEncerrado = true;
      if (parado || fechado) { finalizar(); return; }
      erro = erro || (code ? `FFmpeg encerrou com código ${code}` : signal ? `FFmpeg encerrou: ${signal}` : 'Fluxo RTSP foi encerrado.');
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

  iniciar();
  return {
    get pid() { return child?.pid || null; },
    async parar() {
      if (parado) return encerrado;
      parado = true;
      if (timer) clearTimeout(timer);
      if (child && !childEncerrado && !fechado) child.kill('SIGTERM');
      else finalizar();
      return encerrado;
    },
    encerrado,
    status: () => ({ ativo: !fechado && !parado, reconexoes: tentativas, erro }),
  };
}
module.exports = { abrirFluxoRTSP };
