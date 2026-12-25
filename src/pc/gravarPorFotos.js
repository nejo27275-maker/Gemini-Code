'use strict';
// src/pc/gravarPorFotos.js (v0.107.0) — grava a tela no Wayland tirando uma foto atrás da outra (grim) e entregando cada uma
// ao ffmpeg, no tempo em que foi tirada. Para quando não há o wf-recorder ou quando ele trava: no Ubuntu 26.04 com os
// pacotes "amd64v3", o 0.6.0 fica girando para sempre e não atende nem o pedido para sair (src/pc/linux.js, gravador).
//   node gravarPorFotos.js GRIM FFMPEG SEGUNDOS SAIDA
const { spawn, execFile } = require('child_process');

const CADA_MS = 1000 / 15;
const [grim, ffmpeg, segundos, saida] = process.argv.slice(2);
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const foto = () => new Promise((resolve, reject) => { execFile(grim, ['-t', 'ppm', '-'], { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 }, (e, b) => (e ? reject(e) : resolve(b))); });

const video = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-use_wallclock_as_timestamps', '1', '-f', 'image2pipe', '-c:v', 'ppm', '-i', '-', '-vf', 'fps=15,crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-n', saida], { stdio: ['pipe', 'ignore', 'inherit'] });
let parar = false;
process.on('SIGINT', () => { parar = true; });
video.on('error', (e) => { process.stderr.write(e.message); process.exit(1); });
video.on('exit', (codigo) => { process.exitCode = codigo === null ? 1 : codigo; parar = true; });
video.stdin.on('error', () => { parar = true; }); // o ffmpeg já saiu

(async () => {
  const fim = Date.now() + Number(segundos) * 1000;
  while (!parar && Date.now() < fim) {
    const antes = Date.now();
    if (!video.stdin.write(await foto())) await Promise.race([new Promise((r) => { video.stdin.once('drain', r); }), new Promise((r) => { video.once('exit', r); })]);
    await espera(Math.max(0, antes + CADA_MS - Date.now()));
  }
  video.stdin.end();
})().catch((e) => { process.stderr.write(e.message); video.kill('SIGINT'); process.exitCode = 1; });
