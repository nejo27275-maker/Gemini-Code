// src/model3dTrabalho.js (v0.94.0) — o modelo 3D e a prévia fora da linha principal do Node, num worker_thread com
// prazo (como src/musica/contas.js): uma cena grande no "ultra" e a prévia de quatro vistas levam de meio segundo a
// alguns segundos num celular, e no meio do servidor do site isso deixava a página parada (nem o "Parar" chegava).
// Agora o site segue respondendo, "Parar" e o Ctrl+C do chat cortam na hora (src/emAndamento.js) e uma conta que passa
// do prazo é encerrada. O worker só calcula (src/model3d.js `montar`): devolve os bytes, e quem chamou confere os
// caminhos e grava (arquivo novo, nunca por cima).
'use strict';

const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const PRAZO_MODELO_MS = 90000;

/**
 * @param {{ prompt?: string, objects: object[], detalhe?: string, format: string, output: string, previa?: string|null }} pedido
 * @param {{ prazoMs?: number, signal?: AbortSignal }} [o]
 * @returns {Promise<{ arquivos: { caminho: string, bytes: Uint8Array, previa: boolean }[], resumo: object }>}
 */
function montarNoWorker(pedido, { prazoMs = PRAZO_MODELO_MS, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(Object.assign(new Error('parado'), { parado: true })); return; }
    let w;
    try {
      w = new Worker(__filename, { workerData: { modelo3dGeminiCode: true } });
    } catch (e) { reject(e); return; }
    let feito = false;
    let andamento = null;
    const segundos = Math.round(prazoMs / 1000);
    const relogio = setTimeout(() => terminar(reject, new Error(`o modelo passou de ${segundos} s e foi cortado; use menos peças ou detalhe menor`)), prazoMs);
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
    // o Ctrl+C do chat e o "Parar" do site também cortam
    andamento = require('./emAndamento').acompanharTarefa(aoParar);
    w.once('message', (m) => (m && m.ok ? terminar(resolve, m.r) : terminar(reject, new Error((m && m.erro) || 'o modelo 3D falhou'))));
    w.once('error', (e) => terminar(reject, e));
    w.once('exit', (codigo) => terminar(reject, new Error(`o modelo 3D parou sem resposta (código ${codigo})`)));
    // um pedido que não dá para copiar para o worker (uma função no meio) não pode deixar o worker esperando
    try { w.postMessage(pedido); } catch { terminar(reject, new Error('o pedido do modelo tem valores que não são dados (só números, textos e listas)')); }
  });
}

if (!isMainThread && workerData && workerData.modelo3dGeminiCode) {
  parentPort.once('message', (m) => {
    try {
      const r = require('./model3d').montar(m || {});
      // cada arquivo num ArrayBuffer só dele (um Buffer pequeno pode morar num pedaço compartilhado do Node)
      const arquivos = r.arquivos.map((a) => ({ caminho: a.caminho, previa: !!a.previa, bytes: new Uint8Array(a.bytes) }));
      parentPort.postMessage({ ok: true, r: { arquivos, resumo: r.resumo } }, arquivos.map((a) => a.bytes.buffer));
    } catch (e) { parentPort.postMessage({ ok: false, erro: String((e && e.message) || e) }); }
  });
}

module.exports = { montarNoWorker, PRAZO_MODELO_MS };
