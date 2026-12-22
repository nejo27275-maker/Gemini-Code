'use strict';
const { spawn } = require('node:child_process');

const NOMES = { movimento: 'Movimento', pessoa: 'Pessoa', veiculo: 'Veículo', animal: 'Animal', objeto: 'Objeto', cruzamento: 'Cruzamento de linha', zona: 'Zona', falha: 'Falha', reconexao: 'Reconectada' };

/** Texto da notificação de um evento (sem URL, senha ou caminho: só nome, tipo, quantidade e a frase da IA). */
function textoDoAlerta(evento) {
  const nome = String(evento?.nome || evento?.cameraId || 'câmera').replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 40) || 'câmera';
  const tipo = Object.prototype.hasOwnProperty.call(NOMES, evento?.tipo) ? NOMES[evento.tipo] : 'Evento';
  const quantidade = Number.isInteger(evento?.quantidade) && evento.quantidade > 1 ? ` (${evento.quantidade})` : '';
  const zona = evento?.zonaId ? ` · zona ${String(evento.zonaId).replace(/[^\w-]/g, '').slice(0, 32)}` : '';
  const linha = evento?.linhaId ? ` · linha ${String(evento.linhaId).replace(/[^\w-]/g, '').slice(0, 32)}` : '';
  // eslint-disable-next-line no-control-regex -- a frase da IA vai sem controles para a notificação
  const descricao = typeof evento?.descricao === 'string' && evento.descricao.trim() ? `: ${evento.descricao.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim()}` : '';
  return { titulo: `Gemini Code · ${nome}`, conteudo: `${tipo}${quantidade}${zona}${linha}${descricao}`.slice(0, 240) };
}

function notificarTermux(evento, { spawnFn = spawn } = {}) {
  const { titulo, conteudo } = textoDoAlerta(evento);
  const id = 27182 + (Math.abs([...String(evento?.cameraId || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)) % 1000);
  return new Promise(resolve => {
    let child;
    try {
      child = spawnFn('termux-notification', ['--title', titulo, '--content', conteudo, '--id', String(id)], { shell:false, windowsHide:true, stdio:'ignore' });
    } catch { resolve(false); return; }
    child.once('error', () => resolve(false));
    child.once('close', code => resolve(code === 0));
  });
}
module.exports = { notificarTermux, textoDoAlerta };
