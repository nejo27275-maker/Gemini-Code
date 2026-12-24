// src/processoComPrazo.js (v0.55.0) — roda um programa com prazo e sem deixar nada para trás.
// Para os comandos do Termux:API (que ficam esperando para sempre quando o app não está instalado), para os testes
// de "abre de verdade?" do diagnóstico de mídia e para as funções do computador (src/pc). Sempre por argumentos
// (spawn), nunca por uma linha de shell.
'use strict';

const { spawn } = require('child_process');
const { matarArvore } = require('./arvoreDeProcessos');

/**
 * @param {string} arquivo
 * @param {string[]} args
 * @param {{ prazoMs: number, entrada?: string, spawnFn?: Function, maxSaida?: number, env?: object, cwd?: string, solta?: boolean, argv0?: string }} o
 *   `argv0` (v0.107.0): o nome com que o programa foi chamado. O shutdown do Linux é um atalho para o systemctl, que decide
 *   o que fazer por esse nome.
 *   `entrada`: texto para o stdin. `solta` (v0.107.0): o programa deixa um filho vivo guardando algo (o xclip segura a
 *   área de transferência até alguém copiar outra coisa) — vale quando ELE sai, e a saída dele não é lida.
 *   `parar` (v0.107.0): o "Parar" e o Ctrl+C também param este. true: como num terminal (SIGINT); um texto: escreve isso na
 *   entrada dele (o "q" do ffmpeg, que no Windows é o único jeito de ele fechar o vídeo direito). `signal`: encerra na hora.
 * @returns {Promise<{ abriu: boolean, codigo?: number|null, saida: string, erro: string, prazo?: boolean, interrompido?: boolean }>} nunca rejeita
 */
function rodarComPrazo(arquivo, args, { prazoMs, entrada, spawnFn = spawn, maxSaida = 8 * 1024 * 1024, env, cwd, solta = false, argv0, parar = false, signal } = {}) {
  return new Promise((resolve) => {
    let filho;
    const canal = solta ? 'ignore' : 'pipe';
    const comEntrada = entrada !== undefined || typeof parar === 'string';
    const opcoes = { stdio: [comEntrada ? 'pipe' : 'ignore', canal, canal], windowsHide: true, ...(env ? { env } : {}), ...(cwd ? { cwd } : {}), ...(argv0 ? { argv0 } : {}) };
    try { filho = spawnFn(arquivo, args, opcoes); } catch (e) { resolve({ abriu: false, saida: '', erro: String((e && e.message) || e) }); return; }
    let saida = '';
    let erro = '';
    let fim = false;
    let estourou = false;
    const encerrar = (r) => { estourou = true; if (filho.pid) matarArvore(filho.pid); else { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } } terminar({ abriu: true, codigo: null, saida, erro, ...r }); };
    const cancelar = () => encerrar({ interrompido: true });
    const acompanhado = parar ? require('./emAndamento').acompanhar(filho, typeof parar === 'string' ? { parar: () => filho.stdin.write(parar), prazoMs: 8000 } : { prazoMs: 8000 }) : null;
    const terminar = (r) => {
      if (fim) return;
      fim = true;
      clearTimeout(timer);
      if (acompanhado) acompanhado.fim();
      if (signal) signal.removeEventListener('abort', cancelar);
      resolve(acompanhado && acompanhado.interrompido() ? { ...r, interrompido: true } : r);
    };
    const timer = setTimeout(() => encerrar({ prazo: true }), prazoMs);
    if (signal) { if (signal.aborted) setImmediate(cancelar); else signal.addEventListener('abort', cancelar, { once: true }); }
    // decodifica por fluxo: um acento cortado entre dois pedaços não vira um caractere quebrado
    if (!solta) {
      if (filho.stdout.setEncoding) filho.stdout.setEncoding('utf8');
      if (filho.stderr.setEncoding) filho.stderr.setEncoding('utf8');
      filho.stdout.on('data', (d) => { if (saida.length < maxSaida) saida += d; });
      filho.stderr.on('data', (d) => { if (erro.length < 65536) erro += d; });
    }
    filho.on('error', (e) => terminar({ abriu: false, saida, erro: String((e && e.message) || e) }));
    filho.on(solta ? 'exit' : 'close', (codigo) => { if (!estourou) terminar({ abriu: true, codigo, saida, erro }); });
    if (comEntrada && filho.stdin) {
      filho.stdin.on('error', () => { /* o programa saiu antes de ler */ });
      if (entrada !== undefined) filho.stdin.end(String(entrada));
    }
  });
}

module.exports = { rodarComPrazo };
