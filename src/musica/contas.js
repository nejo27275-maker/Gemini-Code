// src/musica/contas.js (v0.86.0) — as contas pesadas da ferramenta "musica" fora da linha principal do Node, num
// worker_thread com prazo: o som de um efeito, o WAV de uma música e a análise de um áudio. Antes elas rodavam no
// meio do servidor do site: num celular, um efeito de 60 s ou a análise de um áudio longo deixavam o site parado
// (nem o "Parar" chegava). Agora o site segue respondendo, "Parar" e o Ctrl+C do chat cortam a conta na hora
// (src/emAndamento.js) e uma conta que passa do prazo é encerrada. Os núcleos são os mesmos da página
// (src/site/publico/efeitos-nucleo.js e musica-nucleo.js), então o som é o mesmo byte a byte.
'use strict';

const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const PRAZO_PADRAO_MS = 120000;
const TIPOS = Object.freeze(['efeito', 'wav', 'analisar']);

/** "2 min", "45 s", "300 ms": o prazo em texto, para o erro. */
function textoDoPrazo(ms) {
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  return s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`;
}

/**
 * @param {{ tipo: 'efeito', plano: object } | { tipo: 'wav', musica: object } | { tipo: 'analisar', amostras: Float32Array, taxa: number }} pedido
 * @param {{ prazoMs?: number, signal?: AbortSignal }} [o]
 * @returns {Promise<object>} efeito: { bytes, segundos }; wav: { bytes, segundos }; analisar: o resultado de analisarAudio
 */
function fazer(pedido, { prazoMs = PRAZO_PADRAO_MS, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (!pedido || !TIPOS.includes(pedido.tipo)) { reject(new Error('conta de música desconhecida.')); return; }
    if (signal && signal.aborted) { reject(Object.assign(new Error('parado'), { parado: true })); return; }
    let w;
    try {
      w = new Worker(__filename, { workerData: { musicaGeminiCode: true } });
    } catch (e) { reject(e); return; }
    let feito = false;
    let andamento = null;
    const passou = pedido.tipo === 'analisar' ? 'a análise passou de %s e foi cortada' : 'o som passou de %s e foi cortado';
    const relogio = setTimeout(() => terminar(reject, new Error(passou.replace('%s', textoDoPrazo(prazoMs)))), prazoMs);
    const aoParar = () => terminar(reject, Object.assign(new Error('parado'), { parado: true }));
    function terminar(fn, valor) {
      if (feito) return;
      feito = true;
      clearTimeout(relogio);
      if (signal) signal.removeEventListener('abort', aoParar);
      if (andamento) andamento.fim();
      w.terminate().catch(() => {});
      fn(valor);
    }
    if (signal) signal.addEventListener('abort', aoParar, { once: true });
    // o Ctrl+C do chat e o "Parar" do site também cortam (src/emAndamento.js)
    andamento = require('../emAndamento').acompanharTarefa(aoParar);
    w.once('message', (m) => (m && m.ok ? terminar(resolve, m.r) : terminar(reject, new Error((m && m.erro) || 'a conta de música falhou'))));
    w.once('error', (e) => terminar(reject, e));
    w.once('exit', (codigo) => terminar(reject, new Error(`a conta de música parou sem resposta (código ${codigo})`)));
    // as amostras vão para o worker sem cópia (quem pediu não as usa mais)
    const transferir = pedido.tipo === 'analisar' && pedido.amostras instanceof Float32Array ? [pedido.amostras.buffer] : [];
    w.postMessage(pedido, transferir);
  });
}

/** No worker: a conta pedida, com os mesmos núcleos da página. */
function calcularAqui(m) {
  const N = require('../site/publico/musica-nucleo');
  if (m.tipo === 'efeito') {
    const som = require('../site/publico/efeitos-nucleo').sintetizarEfeito(m.plano);
    return { bytes: N.wav(som), segundos: som.segundos };
  }
  if (m.tipo === 'wav') {
    const musica = N.validarMusica(m.musica);
    return { bytes: N.wav(N.renderizar(musica, { taxa: 44100 })), segundos: N.duracao(musica) };
  }
  if (m.tipo === 'analisar') {
    if (!(m.amostras instanceof Float32Array)) throw new Error('áudio inválido.');
    return N.analisarAudio(m.amostras, m.taxa);
  }
  throw new Error('conta de música desconhecida.');
}

if (!isMainThread && workerData && workerData.musicaGeminiCode) {
  parentPort.once('message', (m) => {
    try {
      const r = calcularAqui(m || {});
      parentPort.postMessage({ ok: true, r }, r && r.bytes instanceof Uint8Array ? [r.bytes.buffer] : []);
    } catch (e) { parentPort.postMessage({ ok: false, erro: String((e && e.message) || e) }); }
  });
}

module.exports = { fazer, PRAZO_PADRAO_MS, TIPOS };
