// src/documentosTrabalho.js (v0.116.0) — ler um documento fora da linha principal do Node, num worker_thread com prazo (como
// src/model3dTrabalho.js): um PDF de 500 páginas leva um ou dois segundos num celular, e um arquivo feito para travar é cortado, em vez
// de parar o site ou o chat. "Parar" e o Ctrl+C também cortam. O worker só lê os bytes que recebe: nunca abre outro arquivo nem a rede.
'use strict';

const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const PRAZO_DOCUMENTO_MS = 60000;
const MAX_MEMORIA = 768 * 1024 * 1024; // o que a leitura pode crescer (uma planilha de 200 mil linhas usa uns 300 MB)
const parado = () => Object.assign(new Error('parado'), { parado: true, codigo: 'parado' });

/**
 * O mesmo que documentos.lerDocumento, sem segurar quem chamou.
 * @param {Uint8Array} bytes @param {{ nome?: string, senha?: string, prazoMs?: number, maxMemoria?: number, signal?: AbortSignal }} [o]
 */
function lerNoWorker(bytes, { nome = '', senha = '', prazoMs = PRAZO_DOCUMENTO_MS, maxMemoria = MAX_MEMORIA, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(parado()); return; }
    let w;
    try { w = new Worker(__filename, { workerData: { documentoGeminiCode: true }, resourceLimits: { maxOldGenerationSizeMb: 1024 } }); } catch (e) { reject(e); return; }
    let feito = false;
    let andamento = null;
    const semMemoria = () => terminar(reject, Object.assign(new Error('o documento é grande demais para a memória daqui'), { codigo: 'grande' }));
    // o resourceLimits não segura a memória em todo Node (medido: 256 MB pedidos, mais de 2 GB usados), e a falta dela derruba o programa
    // inteiro, e não só o worker: quem espera olha o quanto cresceu
    const antes = process.memoryUsage.rss();
    const vigia = setInterval(() => { if (process.memoryUsage.rss() - antes > maxMemoria) semMemoria(); }, 100);
    const relogio = setTimeout(() => terminar(reject, Object.assign(new Error(`a leitura passou de ${Math.round(prazoMs / 1000)} s e foi cortada`), { codigo: 'prazo' })), prazoMs);
    const aoParar = () => terminar(reject, parado());
    function terminar(fn, valor) {
      if (feito) return;
      feito = true;
      clearTimeout(relogio);
      clearInterval(vigia);
      if (signal) signal.removeEventListener('abort', aoParar);
      if (andamento) andamento.fim();
      w.terminate().catch(() => {});
      fn(valor);
    }
    if (signal) signal.addEventListener('abort', aoParar, { once: true });
    andamento = require('./emAndamento').acompanharTarefa(aoParar);
    w.once('message', (m) => (m && m.ok ? terminar(resolve, m.r) : terminar(reject, Object.assign(new Error((m && m.erro) || 'não consegui ler o documento'), { codigo: (m && m.codigo) || 'estragado' }))));
    w.once('error', (e) => { if (e && e.code === 'ERR_WORKER_OUT_OF_MEMORY') semMemoria(); else terminar(reject, e); });
    w.once('exit', (codigo) => terminar(reject, new Error(`a leitura do documento parou sem resposta (código ${codigo})`)));
    w.postMessage({ bytes, nome, senha });
  });
}

if (!isMainThread && workerData && workerData.documentoGeminiCode) {
  parentPort.once('message', ({ bytes, nome, senha }) => {
    require('./documentos').lerDocumento(bytes, { nome, senha }).then(
      (r) => parentPort.postMessage({ ok: true, r }),
      // só os nossos erros têm texto para mostrar: o de dentro do Node não diz nada a quem pediu
      (e) => parentPort.postMessage({ ok: false, codigo: e && e.codigo, erro: e && e.codigo ? e.message : 'não consegui ler o documento (o arquivo está estragado)' }),
    );
  });
}

module.exports = { lerNoWorker, PRAZO_DOCUMENTO_MS };
