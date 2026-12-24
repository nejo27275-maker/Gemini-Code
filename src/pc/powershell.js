// src/pc/powershell.js (v0.107.0) — uma sessão do PowerShell que fica aberta enquanto a IA usa o Windows. Abrir um PowerShell
// e compilar o C# do mouse e das janelas a cada clique custa segundos; com a sessão, só o primeiro pedido espera.
//  - Roda só os scripts de src/pc/windows.js. O texto da pessoa ou da IA vai no campo "t", como dado.
//  - Um pedido por vez. O que passa do prazo (ou o "Parar") encerra a sessão, e o próximo pedido abre outra.
//  - Fecha sozinha depois de PARADA_MS sem uso, e quando o gemini-code sai (a entrada dela fecha).
'use strict';

const { spawn } = require('child_process');

const PARADA_MS = 4 * 60 * 1000;
const RESPOSTA = /^gc:(\d+):(ok|erro):([A-Za-z0-9+/=]*)\s*$/;

// lê um pedido por linha ({ n, s: script, t: texto }) e responde "gc:N:ok|erro:BASE64". `antes`: o que a sessão prepara
// uma vez só (o aviso de "tela nítida" só vale se vier antes de tudo). A resposta 0 diz que ela está pronta: se cair antes
// disso, nenhum pedido começou, e ele pode ser rodado de outro jeito.
const LACO = (antes) => `${antes}; $gcU=New-Object Text.UTF8Encoding $false; $gcE=New-Object IO.StreamReader([Console]::OpenStandardInput(),$gcU); $gcS=New-Object IO.StreamWriter([Console]::OpenStandardOutput(),$gcU); $gcS.AutoFlush=$true; $gcS.WriteLine('gc:0:ok:'); while ($null -ne ($gcL=$gcE.ReadLine())) { $gcP=ConvertFrom-Json $gcL; $gcO='ok'; try { $gcR=@(& ([ScriptBlock]::Create($gcP.s)) $gcP.t | ForEach-Object { [string]$_ }) -join [string][char]10 } catch { $gcO='erro'; $gcR=$_.Exception.GetBaseException().Message }; $gcS.WriteLine(('gc:{0}:{1}:{2}' -f $gcP.n,$gcO,[Convert]::ToBase64String($gcU.GetBytes([string]$gcR)))) }`;

/** Uma sessão à parte: a da voz (src/pc/voz.js) não faz um clique esperar o fim de uma fala. */
function criar() {
  let sessao = null;
  let fila = Promise.resolve();

  function abrir(caminho, args, { spawnFn, env }) {
    const s = { filho: spawnFn(caminho, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, ...(env ? { env } : {}) }), n: 0, resto: '', esperando: null, relogio: null, pronta: false, morta: false };
    const acabou = () => { s.morta = true; clearTimeout(s.relogio); if (sessao === s) sessao = null; if (s.esperando) s.esperando(null); };
    s.filho.on('error', acabou);
    s.filho.on('exit', acabou);
    s.filho.stdin.on('error', () => { /* ela saiu: o "exit" avisa */ });
    s.filho.stdout.setEncoding('utf8');
    s.filho.stdout.on('data', (d) => {
      s.resto += d;
      for (let i = s.resto.indexOf('\n'); i >= 0; i = s.resto.indexOf('\n')) {
        const m = RESPOSTA.exec(s.resto.slice(0, i));
        s.resto = s.resto.slice(i + 1);
        if (m && m[1] === '0') s.pronta = true;
        else if (m && Number(m[1]) === s.n && s.esperando) s.esperando({ ok: m[2] === 'ok', texto: Buffer.from(m[3], 'base64').toString('utf8') });
      }
    });
    // a sessão parada não segura o gemini-code aberto: quem segura é o prazo de cada pedido
    for (const x of [s.filho, s.filho.stdin, s.filho.stdout]) if (typeof x.unref === 'function') x.unref();
    return s;
  }

  /** Fecha a sessão (a entrada dela acaba, e o laço também). */
  function fechar() {
    const s = sessao;
    sessao = null;
    if (!s) return;
    clearTimeout(s.relogio);
    s.filho.stdin.end();
  }
  function encerrar(s) {
    if (sessao === s) sessao = null;
    if (s.filho.pid) require('../arvoreDeProcessos').matarArvore(s.filho.pid);
  }

  /**
   * Roda um script na sessão. Devolve { ok, saida, erro, motivo?, interrompido? } ou null quando a sessão não abre neste
   * computador (quem chama roda do jeito de sempre). `signal`: parar no meio, como o "Parar".
   */
  function pedir({ caminho, args, script, entrada = '' }, { prazoMs = 20000, env, spawnFn = spawn, signal } = {}) {
    const parado = { ok: false, motivo: 'falhou', saida: '', erro: 'parado pela pessoa', interrompido: true };
    const vez = fila.then(() => new Promise((resolve) => {
      if (signal && signal.aborted) { resolve(parado); return; }
      if (!sessao || sessao.morta) {
        try { sessao = abrir(caminho, args, { spawnFn, env }); } catch { resolve(null); return; }
      }
      const s = sessao;
      clearTimeout(s.relogio);
      s.n += 1;
      const acompanhado = require('../emAndamento').acompanhar(s.filho);
      const fim = (r) => {
        if (!s.esperando) return;
        s.esperando = null;
        clearTimeout(prazo);
        acompanhado.fim();
        if (signal) signal.removeEventListener('abort', parar);
        if (acompanhado.interrompido()) return resolve(parado);
        if (!s.morta) { s.relogio = setTimeout(() => { if (sessao === s) fechar(); }, PARADA_MS); s.relogio.unref(); }
        if (!r) return resolve(s.pronta ? { ok: false, motivo: 'falhou', saida: '', erro: 'o PowerShell fechou no meio do pedido' } : null);
        resolve(r.ok ? { ok: true, codigo: 0, saida: r.texto, erro: '' } : { ok: false, motivo: 'falhou', codigo: 1, saida: '', erro: r.texto });
      };
      const cortar = (r) => {
        s.esperando = null;
        clearTimeout(prazo);
        acompanhado.fim();
        if (signal) signal.removeEventListener('abort', parar);
        encerrar(s);
        resolve(r);
      };
      const parar = () => cortar(parado);
      const prazo = setTimeout(() => cortar({ ok: false, motivo: 'prazo', saida: '', erro: `o Windows não respondeu em ${Math.round(prazoMs / 1000)} s` }), prazoMs);
      if (signal) signal.addEventListener('abort', parar, { once: true });
      s.esperando = fim;
      s.filho.stdin.write(`${JSON.stringify({ n: s.n, s: script, t: String(entrada) })}\n`);
    }));
    fila = vez.catch(() => {});
    return vez;
  }

  return { pedir, fechar, aberta: () => Boolean(sessao) };
}

module.exports = { ...criar(), criar, LACO };
