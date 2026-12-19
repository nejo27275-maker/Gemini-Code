'use strict';
const { spawn } = require('node:child_process');

function notificarTermux(evento, { spawnFn = spawn } = {}) {
  const id = String(evento?.cameraId || 'camera').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,32) || 'camera';
  const tipo = String(evento?.tipo || 'evento').slice(0,32);
  const quantidade = Number.isInteger(evento?.quantidade) ? evento.quantidade : 1;
  const zona = evento?.zonaId ? ' · zona ' + String(evento.zonaId).slice(0,32) : '';
  const content = `${tipo}: ${quantidade} detecção(ões) em ${id}${zona}`.slice(0,180);
  return new Promise(resolve => {
    let child;
    try {
      child = spawnFn('termux-notification', ['--title','Gemini Code · Câmera','--content',content,'--id','27182'], { shell:false, windowsHide:true, stdio:'ignore' });
    } catch { resolve(false); return; }
    child.once('error', () => resolve(false));
    child.once('close', code => resolve(code === 0));
  });
}
module.exports = { notificarTermux };
