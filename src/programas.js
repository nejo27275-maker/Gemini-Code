// src/programas.js (v0.107.0) — achar um programa instalado (ffmpeg, ImageMagick, adb...) no Windows, no Mac e no
// Linux, sempre pelo caminho inteiro. Cada módulo procurava do seu jeito, e no Windows quase nenhum achava (lá o
// arquivo é "ffmpeg.exe", e um "ffmpeg" sem caminho seria procurado antes na pasta ATUAL, a do projeto).
// Para um programa que roda sem ninguém aprovar, use src/sandbox.js (acharProgramaConfiavel): ele também recusa o que o
// modelo possa ter plantado.
'use strict';

const fs = require('fs');
const path = require('path');

const absolutas = (lista, p) => lista.filter((d) => typeof d === 'string' && d && p.isAbsolute(d));

/**
 * As pastas em que os instaladores de cada sistema põem programas, além do PATH: um ícone do Mac abre com um PATH curto
 * (sem o Homebrew), e um terminal aberto antes da instalação não enxerga o que o winget acabou de pôr.
 */
function pastasDeProgramas({ plataforma = process.platform, env = process.env } = {}) {
  if (plataforma === 'darwin') return ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin'];
  if (plataforma !== 'win32') return [];
  const w = path.win32;
  return absolutas([
    env.LOCALAPPDATA && w.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'),
    env.ProgramData && w.join(env.ProgramData, 'chocolatey', 'bin'),
    env.USERPROFILE && w.join(env.USERPROFILE, 'scoop', 'shims'),
  ], w);
}

/** As pastas do PATH que são caminhos inteiros (uma relativa apontaria para dentro do projeto). */
function pastasDoPath({ plataforma = process.platform, env = process.env } = {}) {
  const p = plataforma === 'win32' ? path.win32 : path.posix;
  return absolutas(String(env.PATH || env.Path || '').split(p.delimiter).map((d) => d.replace(/^"(.*)"$/, '$1')), p);
}

/** O arquivo existe, é um arquivo comum e pode rodar? */
function podeRodar(p) {
  try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile(); } catch { return false; }
}

/**
 * O caminho inteiro do primeiro destes programas que existir, ou null. No Windows só vale um .exe (um .cmd só roda por
 * um shell).
 * @param {string|string[]} nomes em ordem de preferência ("magick", "convert")
 * @param {{ env?: object, plataforma?: string, pastas?: string[], pode?: (p: string) => boolean }} [o] `pastas`: antes do PATH
 */
function acharNoPath(nomes, { env = process.env, plataforma = process.platform, pastas = [], pode = podeRodar } = {}) {
  const p = plataforma === 'win32' ? path.win32 : path.posix;
  const onde = [...pastas, ...pastasDoPath({ plataforma, env }), ...pastasDeProgramas({ plataforma, env })];
  for (const nome of [].concat(nomes)) {
    const arquivo = plataforma === 'win32' && !/\.exe$/i.test(nome) ? `${nome}.exe` : nome;
    for (const dir of onde) { const c = p.join(dir, arquivo); if (pode(c)) return c; }
  }
  return null;
}

/** Como acharNoPath, mas no Windows vale também um .cmd ou .bat (o npx, o claude...): quem abre é o comoIniciar. */
function acharPrograma(comando, { env = process.env, plataforma = process.platform, pode = podeRodar } = {}) {
  if (plataforma !== 'win32') return path.isAbsolute(comando) ? (pode(comando) ? comando : null) : acharNoPath(comando, { env, plataforma, pode });
  const w = path.win32;
  const nomes = /\.(?:exe|com|cmd|bat)$/i.test(comando) ? [comando] : ['.exe', '.cmd', '.bat'].map((f) => comando + f);
  const pastas = w.isAbsolute(comando) ? [''] : /[\\/]/.test(comando) ? [] : [...pastasDoPath({ plataforma, env }), ...pastasDeProgramas({ plataforma, env })];
  return pastas.flatMap((d) => nomes.map((n) => (d ? w.join(d, n) : n))).find(pode) || null;
}

/**
 * Um argumento para um .cmd: aspas em volta, e cada símbolo do cmd com "^" duas vezes, porque ele é lido duas vezes (na
 * linha do cmd e dentro do .cmd, no "%*"). Sem isso, um & num argumento viraria outro comando.
 */
function argumentoDoCmd(a) {
  const t = String(a);
  if (/^[\w@.:/\\+-]+$/.test(t)) return t; // nada para o cmd entender errado
  const entreAspas = `"${t.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
  const escapado = (x) => x.replace(/[()\][%!^"`<>&|;, *?]/g, '^$&');
  return escapado(escapado(entreAspas));
}

/**
 * Como abrir um programa pelo nome com spawn/execFile, sem shell: { arquivo, args, opcoes }. Fora do Windows, do jeito que
 * veio. No Windows o npx e o npm são ".cmd", que o Node se recusa a abrir direto: o deles roda pelo próprio Node, e
 * qualquer outro .cmd, pelo cmd.exe com os argumentos escapados. O que não foi achado volta como veio (o spawn diz ENOENT).
 */
function comoIniciar(comando, args = [], { env = process.env, plataforma = process.platform, pode = podeRodar } = {}) {
  const direto = { arquivo: comando, args: args.map(String), opcoes: {} };
  if (plataforma !== 'win32') return direto;
  const w = path.win32;
  const achado = acharPrograma(comando, { env, plataforma, pode });
  if (!achado) return direto;
  if (!/\.(?:cmd|bat)$/i.test(achado)) return { ...direto, arquivo: achado };
  const doNpm = /^(npm|npx)\.cmd$/i.exec(w.basename(achado));
  const cli = doNpm && w.join(w.dirname(achado), 'node_modules', 'npm', 'bin', `${doNpm[1].toLowerCase()}-cli.js`);
  const node = w.join(w.dirname(achado), 'node.exe');
  if (cli && pode(cli) && pode(node)) return { arquivo: node, args: [cli, ...direto.args], opcoes: {} };
  const cmd = w.join(require('./pc/sistema').raizDoWindows(env), 'System32', 'cmd.exe');
  const linha = [`"${achado}"`, ...args.map(argumentoDoCmd)].join(' ');
  return { arquivo: cmd, args: ['/d', '/s', '/c', `"${linha}"`], opcoes: { windowsVerbatimArguments: true } };
}

module.exports = { acharNoPath, acharPrograma, pastasDoPath, pastasDeProgramas, comoIniciar };
