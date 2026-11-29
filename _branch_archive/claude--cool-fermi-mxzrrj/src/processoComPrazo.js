// src/processoComPrazo.js (v0.55.0) — roda um programa com prazo e sem deixar nada para trás.
// Para os comandos do Termux:API (que ficam esperando para sempre quando o app não está instalado) e para os testes
// de "abre de verdade?" do diagnóstico de mídia. Sempre por argumentos (spawn), nunca por uma linha de shell.
'use strict';

const { spawn } = require('child_process');

/**
 * @param {string} arquivo
 * @param {string[]} args
 * @param {{ prazoMs: number, entrada?: string, spawnFn?: Function, maxSaida?: number }} o `entrada`: texto para o stdin
 * @returns {Promise<{ abriu: boolean, codigo?: number|null, saida: string, erro: string, prazo?: boolean }>} nunca rejeita
 */
function rodarComPrazo(arquivo, args, { prazoMs, entrada, spawnFn = spawn, maxSaida = 8 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    let filho;
    try { filho = spawnFn(arquivo, args, { stdio: [entrada === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); } catch (e) { resolve({ abriu: false, saida: '', erro: String((e && e.message) || e) }); return; }
    let saida = '';
    let erro = '';
    let fim = false;
    let estourou = false;
    const terminar = (r) => { if (fim) return; fim = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => {
      estourou = true;
      if (process.platform !== 'win32') { try { require('./sandbox').matarDescendentes(filho.pid, 'SIGKILL'); } catch { /* sem /proc */ } }
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
      terminar({ abriu: true, codigo: null, saida, erro, prazo: true });
    }, prazoMs);
    // decodifica por fluxo: um acento cortado entre dois pedaços não vira um caractere quebrado
    if (filho.stdout.setEncoding) filho.stdout.setEncoding('utf8');
    if (filho.stderr.setEncoding) filho.stderr.setEncoding('utf8');
    filho.stdout.on('data', (d) => { if (saida.length < maxSaida) saida += d; });
    filho.stderr.on('data', (d) => { if (erro.length < 65536) erro += d; });
    filho.on('error', (e) => terminar({ abriu: false, saida, erro: String((e && e.message) || e) }));
    filho.on('close', (codigo) => { if (!estourou) terminar({ abriu: true, codigo, saida, erro }); });
    if (entrada !== undefined && filho.stdin) {
      filho.stdin.on('error', () => { /* o programa saiu antes de ler */ });
      filho.stdin.end(String(entrada));
    }
  });
}

module.exports = { rodarComPrazo };
