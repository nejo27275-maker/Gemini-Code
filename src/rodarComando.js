// src/rodarComando.js (v0.107.0) — roda um comando em primeiro plano (run_shell e run_checks) até o fim, no Windows, no
// Mac e no Linux. O exec do Node, no fim do prazo, matava só o shell: o que ele tinha aberto seguia rodando sozinho, e
// um servidor deixado com "&" prendia a resposta até o prazo acabar. Aqui:
//  - no prazo, no limite de saída ou no "Parar", o comando sai com TUDO o que ele abriu (src/arvoreDeProcessos.js);
//  - quando o comando sai mas deixou algo segurando a saída, a resposta volta logo e diz isso;
//  - no Windows, a saída vem com os acentos certos e nenhuma janela preta pisca.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { matarArvore } = require('./arvoreDeProcessos');

const MAX_SAIDA = 10 * 1024 * 1024;
const ESPERA_DA_SAIDA_MS = 1500; // o comando saiu: quanto esperar, sem nada chegando, quem ainda segura a saída dele
const MAX_ESPERA_DA_SAIDA_MS = 10000;

// ---------------------------------------------------------------------------
// O shell de cada sistema
// ---------------------------------------------------------------------------

/**
 * Por onde o run_shell roda: { tipo: 'sh' | 'bash' | 'cmd', shell }. No Linux, no Mac e no Termux, o sh de sempre. No
 * Windows, o bash que vem com o Git (é o que a IA sabe escrever: ls, grep, aspas simples, &&) e, sem ele, o cmd. Nunca
 * o bash.exe da pasta do Windows: aquele é o do WSL, com outro disco.
 */
function shellDoSistema({ plataforma = process.platform, env = process.env, existe = (p) => fs.existsSync(p) } = {}) {
  if (plataforma !== 'win32') return { tipo: 'sh', shell: true };
  const pastas = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs')];
  for (const p of pastas) {
    if (typeof p !== 'string' || !path.win32.isAbsolute(p)) continue;
    const bash = path.win32.join(p, 'Git', 'bin', 'bash.exe');
    if (existe(bash)) return { tipo: 'bash', shell: bash };
  }
  return { tipo: 'cmd', shell: true };
}

let guardado = null;
const shellDaqui = () => { guardado ||= shellDoSistema(); return guardado; };

/** O comando pronto para o shell. No Windows, a saída passa para UTF-8 antes (senão "ação" voltava como "a??o"). */
function comandoDoShell(comando, tipo) {
  if (tipo === 'cmd') return `chcp 65001>nul & ${comando}`;
  // o espaço na frente: sem ele, um comando sem espaços chegaria ao bash do Git sem aspas, e um "*" seria trocado antes
  if (tipo === 'bash') return ` chcp.com 65001 >/dev/null 2>&1\n${comando}`;
  return comando;
}

/** O cmd só roda a primeira linha de um comando com várias: melhor dizer do que rodar pela metade. */
const soAPrimeiraLinha = (comando, tipo) => tipo === 'cmd' && /\r?\n\s*\S/.test(comando.trim());

// ---------------------------------------------------------------------------
// A saída
// ---------------------------------------------------------------------------

const utf8 = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
/** Os bytes da saída em texto. No Windows, um programa antigo ainda escreve no código do sistema: linha por linha. */
function textoDaSaida(pedacos, plataforma = process.platform) {
  const bytes = Buffer.concat(pedacos);
  if (plataforma !== 'win32') return bytes.toString('utf8');
  try { return utf8(bytes); } catch { /* alguma linha não é UTF-8 */ }
  const antigo = new TextDecoder('windows-1252');
  const linhas = [];
  for (let i = 0; i <= bytes.length;) {
    const fim = bytes.indexOf(10, i);
    const linha = bytes.subarray(i, fim < 0 ? bytes.length : fim);
    try { linhas.push(utf8(linha)); } catch { linhas.push(antigo.decode(linha)); }
    if (fim < 0) break;
    i = fim + 1;
  }
  return linhas.join('\n');
}

// ---------------------------------------------------------------------------
// Rodar
// ---------------------------------------------------------------------------

/**
 * Roda e espera. Nunca rejeita: { err, stdout, stderr, sobrou }.
 *  - `err` no formato do exec: null, { code }, { killed: true } (o prazo acabou) ou
 *    { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' } (saída demais);
 *  - `sobrou`: o comando terminou, mas algo que ele deixou rodando ainda segura a saída.
 * @param {string} arquivo o programa ou, com `opcoes.shell`, a linha inteira do comando
 * @param {string[]} args
 * @param {{ cwd?: string, env?: object, timeoutMs?: number, maxBuffer?: number, opcoes?: object, aoComecar?: Function, spawnFn?: Function }} [o]
 */
function rodarComando(arquivo, args, { cwd, env, timeoutMs, maxBuffer = MAX_SAIDA, opcoes = {}, aoComecar, spawnFn = spawn } = {}) {
  return new Promise((resolve) => {
    const saidas = [[], []];
    let tamanho = 0;
    let motivo = null; // 'prazo' | 'limite': fomos nós que encerramos
    let saiu = null;
    let espera = null;
    let ateQuando = 0;
    let fim = false;
    let filho;
    try {
      filho = spawnFn(arquivo, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...opcoes, cwd: cwd || undefined, env });
    } catch (err) {
      resolve({ err: { code: err.code || err.message }, stdout: '', stderr: '', sobrou: false });
      return;
    }
    if (typeof aoComecar === 'function') { try { aoComecar(filho); } catch { /* quem acompanha não derruba o comando */ } }

    const acabar = (err, sobrou = false) => {
      if (fim) return;
      fim = true;
      clearTimeout(relogio);
      clearTimeout(espera);
      // quem ficou para trás continua podendo escrever (a saída é lida e jogada fora) e não segura o gemini-code aberto
      if (sobrou) for (const s of [filho.stdout, filho.stderr]) { s.removeAllListeners('data'); s.resume(); if (s.unref) s.unref(); }
      resolve({ err, stdout: textoDaSaida(saidas[0]), stderr: textoDaSaida(saidas[1]), sobrou: sobrou && !motivo });
    };
    const resultado = () => (motivo === 'limite' ? { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }
      : motivo === 'prazo' ? { killed: true }
        : !saiu || saiu.codigo === 0 ? null : { code: saiu.codigo ?? saiu.sinal });
    // o "close" só vem quando ninguém mais segura a saída: um processo solto não pode prender a resposta
    const esperarSaida = () => {
      clearTimeout(espera);
      espera = setTimeout(() => acabar(resultado(), true), Math.min(ESPERA_DA_SAIDA_MS, Math.max(0, ateQuando - Date.now())));
    };
    const encerrar = (porque) => {
      if (motivo || fim) return;
      motivo = porque;
      matarArvore(filho.pid);
      ateQuando = Date.now() + ESPERA_DA_SAIDA_MS;
      esperarSaida();
    };
    const relogio = timeoutMs ? setTimeout(() => encerrar('prazo'), timeoutMs) : null;

    [filho.stdout, filho.stderr].forEach((fluxo, i) => fluxo.on('data', (d) => {
      if (motivo) return;
      tamanho += d.length;
      if (tamanho > maxBuffer) { encerrar('limite'); return; }
      saidas[i].push(d);
      if (saiu) esperarSaida();
    }));
    filho.on('error', (err) => { if (!saiu) acabar({ code: err.code || err.message }); });
    filho.on('exit', (codigo, sinal) => {
      saiu = { codigo, sinal };
      if (motivo) return;
      ateQuando = Date.now() + MAX_ESPERA_DA_SAIDA_MS;
      esperarSaida();
    });
    filho.on('close', (codigo, sinal) => { saiu ||= { codigo, sinal }; acabar(resultado()); });
  });
}

/** Roda uma linha de comando no shell deste sistema (veja rodarComando). */
function rodarNoShell(comando, o = {}) {
  const { tipo, shell } = shellDaqui();
  return rodarComando(comandoDoShell(comando, tipo), [], { ...o, opcoes: { ...(o.opcoes || {}), shell } });
}

module.exports = { rodarComando, rodarNoShell, shellDoSistema, shellDaqui, comandoDoShell, soAPrimeiraLinha, textoDaSaida, ESPERA_DA_SAIDA_MS };
