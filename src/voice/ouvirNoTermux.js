// src/voice/ouvirNoTermux.js (v0.53.2, daqui desde a v0.107.0) — ouvir pelo microfone do celular com o Termux:API, que tem a sua própria
// permissão do microfone: o site usa quando o navegador não deixa, e o terminal, sempre. Sem o app, o termux-speech-to-text
// fica pendurado para sempre: por isso o prazo, e quem para mata o comando e o que ele abriu.
// Sem argumentos: nada da página entra no comando.
'use strict';

const PRAZO_OUVIR_MS = 45000;
/**
 * A saída do termux-speech-to-text: os parciais, um por linha, cada um com tudo o que ouviu até ali (vale o último).
 * Sem a permissão do microfone, o Termux:API escreve o pedido no lugar do texto (e abre a janela para permitir).
 */
function lerSaidaDoTermux(saida) {
  const linhas = String(saida || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (linhas.some((l) => /^Please grant the following permissions? to use this command/i.test(l))) return { texto: '', permissao: true };
  return { texto: linhas.length ? linhas[linhas.length - 1] : '', permissao: false };
}
/**
 * O termux-speech-to-text roda quando a pessoa toca no microfone, fora de qualquer sandbox: como o bwrap e o python3
 * (src/sandbox.js, acharProgramaConfiavel), só um que o modelo não pode ter plantado (fora do projeto, da temporária e
 * das pastas liberadas). No Termux ele fica em $PREFIX/bin.
 */
function programaDoTermux() {
  if (process.platform === 'win32' || process.env.GEMINI_CODE_FORCE_NO_TERMUX_API === '1') return null;
  try {
    const sb = require('../sandbox');
    let extras = [];
    try { extras = require('../config').loadConfig().pastasGravaveis || []; } catch { /* sem config: só as áreas de sempre */ }
    return sb.acharProgramaConfiavel('termux-speech-to-text', { proibidas: sb.areasDoModelo({ extras }) });
  } catch { return null; }
}
// nenhum fica ouvindo depois que o gemini-code sai (Ctrl+C no terminal)
const ouvintesVivos = new Set();
let saidaVigiada = false;
function matarOuvinte(filho) {
  if (!require('../arvoreDeProcessos').matarArvore(filho.pid)) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
}
/** Ouve pelo programa dado (o termux-speech-to-text) e devolve o texto. `signal` cancela; o prazo também. */
function ouvirCom(programa, { signal, prazoMs = PRAZO_OUVIR_MS } = {}) {
  return new Promise((resolve, reject) => {
    let filho;
    try { filho = require('child_process').spawn(programa, [], { stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { reject(e); return; }
    if (!saidaVigiada) { saidaVigiada = true; process.on('exit', () => { for (const f of ouvintesVivos) matarOuvinte(f); }); }
    ouvintesVivos.add(filho);
    let saida = '';
    let motivo = null;
    let fim = false;
    const matar = (m) => { if (fim || motivo) return; motivo = m; matarOuvinte(filho); };
    const timer = setTimeout(() => matar('prazo'), prazoMs);
    const aoAbortar = () => matar('cancelado');
    if (signal) { if (signal.aborted) aoAbortar(); else signal.addEventListener('abort', aoAbortar, { once: true }); }
    filho.stdout.setEncoding('utf8');
    filho.stdout.on('data', (d) => { if (saida.length < 1024 * 1024) saida += d; });
    const terminar = (erro, codigo) => {
      if (fim) return;
      fim = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', aoAbortar);
      ouvintesVivos.delete(filho);
      if (motivo) { reject(Object.assign(new Error(motivo === 'prazo' ? 'o Termux:API não respondeu' : 'cancelado'), { prazo: motivo === 'prazo', cancelado: motivo === 'cancelado' })); return; }
      if (erro) { reject(erro); return; }
      const lido = lerSaidaDoTermux(saida);
      if (lido.permissao) { reject(Object.assign(new Error('o Termux:API pediu a permissão do microfone'), { permissao: true })); return; }
      if (codigo !== 0 && !lido.texto) { reject(new Error(`o termux-speech-to-text saiu com o código ${codigo}`)); return; }
      resolve(lido.texto);
    };
    filho.on('error', (e) => terminar(e));
    filho.on('close', (codigo) => terminar(null, codigo));
    // morto por nós (prazo, cancelar): termina na saída, sem esperar o cano (algo que escapou ainda pode segurá-lo)
    filho.on('exit', () => { if (motivo) { terminar(null, null); try { filho.stdout.destroy(); } catch { /* já fechou */ } } });
  });
}

module.exports = { PRAZO_OUVIR_MS, lerSaidaDoTermux, programaDoTermux, ouvirCom };
