'use strict';
// tests/pcFalso.js (v0.107.0) — computadores de mentira para os testes das funções do computador (src/computador.js): um
// que tem programas e responde a eles (o que cada sistema roda de verdade), e um que já tem janelas e botões.
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const pc = require('../src/computador');
const { lerPs } = require('../src/pc/sistema');

/**
 * Um sistema com os programas de `tem` (true: todos). `responder(passo)` devolve a saída de cada comando, ou { codigo, erro }
 * quando ele falha; passo = { arquivo, args, env, entrada, script (do PowerShell), linha ("wmctrl -lGpx") }. `opcoes`: as
 * mesmas, para quem monta o próprio contexto.
 */
function sistemaFalso(plataforma, { env = {}, tem = true, responder = () => '', ...o } = {}) {
  const feitos = [];
  const achar = (n) => (tem === true || tem.includes(n) ? `/usr/bin/${n}` : null);
  // no celular, os comandos do Termux:API têm um caminho só deles (src/termuxApi.js)
  const spawnFn = (programa, args) => {
    const passo = { arquivo: path.posix.basename(programa), args, linha: [path.posix.basename(programa), ...args].join(' ') };
    const filho = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { on() {}, end(t) { passo.entrada = t; } } });
    setImmediate(() => { feitos.push(passo); const r = responder(passo); if (typeof r === 'string') filho.stdout.emit('data', r); else if (r) filho.stderr.emit('data', r.erro || 'não deu'); filho.emit('close', r && typeof r === 'object' ? r.codigo || 1 : 0); });
    return filho;
  };
  const opcoes = {
    achar, termux: { achar, spawnFn }, ...o,
    execFileFn(arquivo, args, { env: ambiente }, cb) {
      const passo = { arquivo, args, env: ambiente, linha: [arquivo, ...args].join(' ') };
      if (arquivo === 'powershell.exe') { passo.script = lerPs({ args }); passo.linha = 'powershell.exe'; }
      setImmediate(() => {
        if (!arquivo.startsWith('/') && !achar(arquivo)) { cb(Object.assign(new Error('x'), { code: 'ENOENT' })); return; }
        feitos.push(passo);
        const r = responder(passo);
        if (r && typeof r === 'object') cb(Object.assign(new Error('falhou'), { code: r.codigo || 1 }), r.saida || '', r.erro || 'não deu'); else cb(null, r || '', '');
      });
      return { stdin: { on() {}, end(t) { passo.entrada = t; } } };
    },
  };
  const c = pc.preparado({ plataforma, env, ...opcoes });
  c.antepassados = [];
  return { c, feitos, opcoes, linhas: () => feitos.map((p) => p.linha) };
}

/**
 * A lixeira de mentira: nunca apaga. Só muda de lugar o que está DENTRO da pasta do teste; qualquer outro caminho é um erro.
 * Se a trava da ação de verdade falhasse, era aqui que o caminho errado chegaria.
 */
function guardarNaPastaDoTeste(pastaDoTeste, p) {
  const dentro = pastaDoTeste ? path.relative(pastaDoTeste, p) : '';
  if (!dentro || dentro.startsWith('..') || path.isAbsolute(dentro)) throw new Error(`fora da pasta do teste: ${p}`);
  fs.renameSync(p, path.join(fs.mkdtempSync(path.join(pastaDoTeste, 'lixeira-')), 'guardado'));
}

/**
 * Um computador com `janelas` e `itens` (os botões e campos da janela da frente). O que foi feito nele fica em `feitos`:
 * [['focar', 1], ['digitar', 'oi']]. `lado` troca ou tira (undefined) uma função dele. `pacienciaMs`: quanto ele espera uma
 * janela aparecer (aqui, nada).
 */
function computadorFalso({ sistema = 'linux', janelas = [], itens = [], lado: outras = {}, antepassados = [900], pacienciaMs = 0, ...o } = {}) {
  const feitos = [];
  const estado = { janelas: janelas.map((j) => ({ x: 0, y: 0, l: 800, a: 600, min: false, frente: false, app: '', ...j })), itens, som: { n: 40, mudo: false }, copiado: '' };
  const anota = (nome, f = () => undefined) => async (_c, ...args) => { feitos.push([nome, ...args]); return f(...args); };
  const lado = {
    janelas: async () => estado.janelas.map((j) => ({ ...j })),
    elementos: async (_c, j) => { const f = j || estado.janelas.find((k) => k.frente); return f ? { janela: f.titulo, pid: f.pid, itens: estado.itens } : { semJanela: true }; },
    focar: anota('focar', (id) => { for (const j of estado.janelas) j.frente = j.id === id; }),
    fechar: anota('fechar', (id) => { estado.janelas = estado.janelas.filter((j) => j.id !== id); }),
    mudarJanela: anota('mudarJanela'), clicar: anota('clicar'), mover: anota('mover'), arrastar: anota('arrastar'), rolar: anota('rolar'), teclas: anota('teclas'), digitar: anota('digitar'),
    print: anota('print', (saida) => fs.writeFileSync(saida, Buffer.from('89504e470d0a1a0a0000000d494844520000050000000320', 'hex'))),
    apps: async () => [], abrirApp: anota('abrirApp'), notificar: anota('notificar'),
    lerVolume: async () => ({ ...estado.som }), porVolume: anota('porVolume', (n) => { estado.som.n = n; }), mudo: anota('mudo', (m) => { estado.som.mudo = m; }),
    copiar: anota('copiar', (t) => { estado.copiado = t; }), lerCopiado: async () => estado.copiado,
    lixeira: anota('lixeira', (p) => guardarNaPastaDoTeste(o.cwd, p)), imprimir: anota('imprimir'), energia: anota('energia'), bloquear: anota('bloquear', () => true),
    ...outras,
  };
  const { plataforma, env } = { linux: { plataforma: 'linux', env: { DISPLAY: ':9' } }, wayland: { plataforma: 'linux', env: { WAYLAND_DISPLAY: 'wayland-9' } }, mac: { plataforma: 'darwin', env: {} }, windows: { plataforma: 'win32', env: {} }, servidor: { plataforma: 'linux', env: {} }, termux: { plataforma: 'android', env: {} } }[sistema];
  const c = pc.preparado({ plataforma, env, lado, achar: () => null, ...o });
  c.antepassados = antepassados;
  c.pacienciaMs = pacienciaMs;
  return { c, feitos, estado, lado };
}

module.exports = { sistemaFalso, computadorFalso };
