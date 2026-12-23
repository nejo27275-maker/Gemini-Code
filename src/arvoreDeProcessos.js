// src/arvoreDeProcessos.js (v0.107.0) — encerrar um processo com TUDO o que ele abriu.
// Matar só o shell deixava o comando dele rodando sozinho (órfão): no Linux acontecia quando o prazo do run_shell
// acabava, no Mac e no Windows em todo "Parar". Quem é filho de quem vem do /proc (Linux e Android) ou do ps (Mac); no
// Windows, o taskkill do próprio sistema encerra a árvore.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

/** Todos os processos que dá para ver, por pai: Map(pai → [filhos]). Lança se o sistema não deixar ler. */
function filhosPorPai({ plataforma = process.platform, rodarFn = spawnSync } = {}) {
  const porPai = new Map();
  const guardar = (pid, ppid) => { if (!porPai.has(ppid)) porPai.set(ppid, []); porPai.get(ppid).push(pid); };
  if (plataforma === 'linux' || plataforma === 'android') {
    for (const n of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(n)) continue;
      let st;
      try { st = fs.readFileSync(`/proc/${n}/stat`, 'utf8'); } catch { continue; } // saiu agora, ou é de outra pessoa
      guardar(Number(n), Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]));
    }
    return porPai;
  }
  const r = rodarFn('/bin/ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8', timeout: 4000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  for (const linha of String((r && r.stdout) || '').split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(linha);
    if (m) guardar(Number(m[1]), Number(m[2]));
  }
  return porPai;
}

/** Os processos abertos por `pid`, e os abertos por eles (sem o próprio `pid`). [] se não der para saber. */
function descendentes(pid, o = {}) {
  let porPai;
  try { porPai = filhosPorPai(o); } catch { return []; }
  const todos = [];
  const vistos = new Set([pid]); // o ps e o /proc não são uma foto: um número reaproveitado não pode virar um laço
  const fila = [...(porPai.get(pid) || [])];
  while (fila.length) {
    const p = fila.shift();
    if (vistos.has(p)) continue;
    vistos.add(p);
    todos.push(p);
    fila.push(...(porPai.get(p) || []));
  }
  return todos;
}

/**
 * Manda `sinal` para tudo o que `pid` abriu (não para ele). Devolve quantos achou.
 * v0.49.1: o "Parar" manda SIGINT primeiro, como um terminal (src/emAndamento.js).
 */
function matarDescendentes(pid, sinal = 'SIGKILL', o = {}) {
  if ((o.plataforma || process.platform) === 'win32') return 0; // lá é o matarArvore, que leva o pai junto
  const todos = descendentes(pid, o);
  for (const p of todos) { try { process.kill(p, sinal); } catch { /* já saiu */ } }
  return todos.length;
}

/** O taskkill do Windows pelo caminho inteiro (pelo nome, um da pasta atual rodaria no lugar). */
const taskkill = (env = process.env) => {
  const raiz = [env.SystemRoot, env.SYSTEMROOT, env.windir].find((r) => typeof r === 'string' && /^[a-z]:\\[^<>|?*":]{1,200}$/i.test(r));
  return path.win32.join(raiz || 'C:\\Windows', 'System32', 'taskkill.exe');
};

/**
 * Encerra o processo e tudo o que ele abriu. Primeiro os descendentes: com o pai morto, os filhos trocam de pai e não
 * dá mais para achá-los. O Windows não tem sinais: lá tudo é encerrado na hora, seja qual for o `sinal`.
 * Síncrono de propósito: também roda na saída do programa, quando nada assíncrono termina mais.
 */
function matarArvore(pid, sinal = 'SIGKILL', { plataforma = process.platform, env = process.env, rodarFn = spawnSync } = {}) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  if (plataforma === 'win32') {
    let r;
    try { r = rodarFn(taskkill(env), ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 8000, stdio: 'ignore' }); } catch { r = null; }
    if (r && !r.error && r.status === 0) return true;
  } else matarDescendentes(pid, sinal, { plataforma, rodarFn });
  try { process.kill(pid, sinal); return true; } catch { return false; /* já saiu */ }
}

/**
 * Encerra um filho aberto por spawn. No Windows vai a árvore inteira: o "ffmpeg" instalado pelo Chocolatey é um atalho que
 * abre o programa de verdade, e encerrar só o atalho deixava o outro rodando, com a saída presa.
 */
function encerrarFilho(filho, sinal = 'SIGTERM', { plataforma = process.platform, matar = matarArvore } = {}) {
  if (plataforma === 'win32' && filho.pid && matar(filho.pid)) return true;
  try { return filho.kill(sinal); } catch { return false; /* já saiu */ }
}

module.exports = { filhosPorPai, descendentes, matarDescendentes, matarArvore, encerrarFilho };
