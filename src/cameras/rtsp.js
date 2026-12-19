'use strict';

// Captura RTSP de rede local via FFmpeg. Esta versão aceita streams sem autenticação.
// Não registra a URL completa, não usa shell e limita memória/quadros pendentes.
const { spawn } = require('node:child_process');
const { validarFonteRTSP } = require('./runtime');

function abrirFluxoRTSP({ fonte, aoQuadro, ffmpeg = 'ffmpeg', spawnFn = spawn, maxFrameBytes = 2 * 1024 * 1024, fps = 1 } = {}) {
  if (!fonte || typeof fonte.host !== 'string') throw new Error('Fonte RTSP não validada.');
  if (typeof aoQuadro !== 'function') throw new Error('Informe o callback de quadros.');
  if (!Number.isInteger(maxFrameBytes) || maxFrameBytes < 65536 || maxFrameBytes > 8 * 1024 * 1024) throw new Error('Limite de quadro inválido.');
  if (!Number.isFinite(fps) || fps < 0.2 || fps > 5) throw new Error('FPS de análise deve ficar entre 0,2 e 5.');
  const url = `${fonte.protocolo}//${fonte.host}:${fonte.porta}${fonte.caminho}`;
  const args = ['-nostdin','-hide_banner','-loglevel','error','-rtsp_transport','tcp','-i',url,'-an','-vf',`fps=${fps},scale=640:360:force_original_aspect_ratio=decrease`,'-f','image2pipe','-vcodec','mjpeg','pipe:1'];
  const child = spawnFn(ffmpeg, args, { shell: false, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  let acumulado = Buffer.alloc(0), ocupado = false, fechado = false, erro = null;
  const avisar = (e) => { erro = String(e && e.message || e || 'falha RTSP').replace(/rtsp(s)?:\\/\\/[^\\s]+/gi, '[fonte RTSP]').slice(0,180); };
  child.stderr?.on('data', () => {}); // stderr nunca é repassado: pode conter detalhes internos da fonte
  child.on('error', avisar);
  child.stdout.on('data', chunk => {
    if (fechado) return;
    acumulado = Buffer.concat([acumulado, chunk]);
    if (acumulado.length > maxFrameBytes * 2) {
      const inicio = acumulado.lastIndexOf(Buffer.from([0xff,0xd8]));
      acumulado = inicio >= 0 ? acumulado.subarray(inicio) : Buffer.alloc(0);
    }
    while (!ocupado) {
      const inicio = acumulado.indexOf(Buffer.from([0xff,0xd8]));
      if (inicio < 0) { if (acumulado.length > 1) acumulado = acumulado.subarray(-1); break; }
      const fim = acumulado.indexOf(Buffer.from([0xff,0xd9]), inicio + 2);
      if (fim < 0) { if (inicio > 0) acumulado = acumulado.subarray(inicio); break; }
      const quadro = Buffer.from(acumulado.subarray(inicio, fim + 2));
      acumulado = acumulado.subarray(fim + 2);
      if (quadro.length > maxFrameBytes) continue;
      ocupado = true;
      Promise.resolve().then(() => aoQuadro(quadro)).catch(avisar).finally(() => { ocupado = false; });
    }
  });
  const encerrado = new Promise(resolve => child.once('close', (code, signal) => { fechado = true; resolve({ code, signal, erro }); }));
  return {
    pid: child.pid || null,
    async parar() {
      if (!fechado) child.kill('SIGTERM');
      return encerrado;
    },
    encerrado,
    status: () => ({ ativo: !fechado, erro }),
  };
}
module.exports = { abrirFluxoRTSP };
