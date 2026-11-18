// src/xadrez/calcular.js (v0.61.0) — as contas pesadas do xadrez (a busca: analisar, avaliar um lance, dica, o lance
// da máquina) fora da linha principal do Node, num worker_thread com prazo. Assim o site segue respondendo enquanto a
// ferramenta pensa (o "Parar", as outras páginas), "Parar" corta a conta na hora e uma conta que passa do prazo é
// encerrada. O motor é o mesmo da página (src/site/publico/xadrez-motor.js, api.responder).
'use strict';

const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const MOTOR = path.join(__dirname, '..', 'site', 'publico', 'xadrez-motor.js');
const PRAZO_PADRAO_MS = 15000;

/**
 * @param {object} pedido o mesmo do Web Worker: { tipo, fen, historico, nivel, lance, passo, profundidade, tempoMs, linhas }
 * @param {{ prazoMs?: number, signal?: AbortSignal }} [o]
 * @returns {Promise<object>} a resposta de api.responder
 */
function calcular(pedido, { prazoMs = PRAZO_PADRAO_MS, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(Object.assign(new Error('parado'), { parado: true })); return; }
    let w;
    try {
      // pouca memória: a tabela de transposição do motor tem limite, e um cálculo nunca precisa de mais que isso
      w = new Worker(__filename, { workerData: { xadrezGeminiCode: true }, resourceLimits: { maxOldGenerationSizeMb: 192 } });
    } catch (e) { reject(e); return; }
    let feito = false;
    let andamento = null;
    const prazo = prazoMs < 1000 ? `${prazoMs} ms` : `${Math.round(prazoMs / 1000)} s`;
    const relogio = setTimeout(() => terminar(reject, new Error(`o cálculo passou de ${prazo} e foi cortado`)), prazoMs);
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
    w.once('message', (m) => (m && m.ok ? terminar(resolve, m.r) : terminar(reject, new Error((m && m.erro) || 'o cálculo falhou'))));
    w.once('error', (e) => terminar(reject, e));
    w.once('exit', (codigo) => terminar(reject, new Error(`o cálculo parou sem resposta (código ${codigo})`)));
    w.postMessage(pedido);
  });
}

if (!isMainThread && workerData && workerData.xadrezGeminiCode) {
  const M = require(MOTOR);
  parentPort.once('message', (m) => {
    try { parentPort.postMessage({ ok: true, r: M.responder(m) }); } catch (e) { parentPort.postMessage({ ok: false, erro: String((e && e.message) || e) }); }
  });
}

module.exports = { calcular, MOTOR, PRAZO_PADRAO_MS };
