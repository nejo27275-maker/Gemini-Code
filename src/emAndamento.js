// src/emAndamento.js (v0.49.1) — os comandos de terminal que estão rodando AGORA em primeiro plano (run_shell,
// run_checks). O Ctrl+C do chat e o "Parar" do modo site os interrompem como um terminal faria: SIGINT no comando e em
// tudo que ele abriu (o git, por exemplo, ainda limpa o próprio lock), e quem não sair em 2 s leva SIGKILL. Uma sandbox
// (isolada, só lê o .git) é encerrada direto. E nenhum fica órfão quando o gemini-code sai.
'use strict';

const ativos = new Set();
const PRAZO_SIGKILL_MS = 2000;

const vivo = (filho) => filho.exitCode === null && filho.signalCode === null;

function sinalizar(item, sinal) {
  if (item.sandboxId !== undefined) { require('./sandbox').matarSandbox(item.filho.pid, item.sandboxId); return; }
  // v0.107.0: a árvore inteira também no Mac e no Windows (antes, lá, só o shell saía e o comando seguia sozinho)
  require('./arvoreDeProcessos').matarArvore(item.filho.pid, sinal);
}

/**
 * Acompanha um processo filho em primeiro plano (chame `fim()` quando ele terminar).
 * @param {import('child_process').ChildProcess} filho
 * @param {{ sandboxId?: string, parar?: () => void, prazoMs?: number }} [o] `sandboxId`: é uma sandbox (src/sandbox.js).
 *   v0.107.0: `parar`, o jeito dele de terminar direito, no lugar do SIGINT; `prazoMs`, quanto esperar antes do SIGKILL
 */
function acompanhar(filho, { sandboxId, parar, prazoMs = PRAZO_SIGKILL_MS } = {}) {
  const item = { filho, sandboxId, parar, prazoMs, interrompido: false };
  ativos.add(item);
  return { interrompido: () => item.interrompido, fim: () => { ativos.delete(item); } };
}

// v0.61.0: tarefas que não são um processo (o cálculo do xadrez num worker_thread): param chamando a função delas
const tarefas = new Set();
/**
 * Acompanha uma tarefa em primeiro plano que sabe parar sozinha. @param {() => void} parar
 * @returns {{ fim: () => void }} chame quando ela terminar
 */
function acompanharTarefa(parar) {
  const item = { parar };
  tarefas.add(item);
  return { fim: () => { tarefas.delete(item); } };
}

/** Interrompe todos os comandos em andamento (Ctrl+C / "Parar"). Devolve quantos eram. */
function interromperTodos() {
  let n = 0;
  for (const t of [...tarefas]) {
    tarefas.delete(t);
    n++;
    try { t.parar(); } catch { /* já tinha parado */ }
  }
  for (const item of ativos) {
    if (item.interrompido || !vivo(item.filho)) continue;
    item.interrompido = true;
    n++;
    if (item.parar) { try { item.parar(); } catch { /* já estava saindo */ } } else sinalizar(item, 'SIGINT');
    const t = setTimeout(() => { if (vivo(item.filho)) sinalizar(item, 'SIGKILL'); }, item.prazoMs);
    if (t.unref) t.unref();
  }
  return n;
}

/** O que a ferramenta devolve ao modelo quando o comando foi interrompido (com a saída que deu tempo de sair). */
function textoInterrompido(stdout, stderr) {
  const partes = [];
  if (stdout) partes.push(String(stdout));
  if (stderr) partes.push(`[stderr]\n${stderr}`);
  const saida = partes.join('\n').trim();
  return `Interrompido pelo usuário (Ctrl+C ou "Parar") antes de terminar. Não rode de novo sem ele pedir.${saida ? `\nSaída até ali:\n${saida}` : ''}`;
}

// saindo (Ctrl+C duas vezes, SIGTERM, fim do programa): nenhum comando em primeiro plano fica rodando sozinho
process.on('exit', () => { for (const item of ativos) if (vivo(item.filho)) sinalizar(item, 'SIGKILL'); });

module.exports = { acompanhar, acompanharTarefa, interromperTodos, textoInterrompido, PRAZO_SIGKILL_MS };
