// src/pc/sistema.js (v0.107.0) — o que as funções do computador têm em comum no Windows, no Mac e no Linux:
//  - em que sistema estamos, dito para a pessoa e para a IA (que achava que estava sempre no Termux);
//  - achar um programa num lugar em que o modelo não grava (src/sandbox.js, acharProgramaConfiavel);
//  - montar PowerShell, AppleScript e JavaScript do Mac sem que um texto vire código: ele vai pela entrada, por
//    argumento ou entre aspas simples;
//  - rodar com prazo, sem janela piscando, e encerrar a árvore inteira quando passa da hora;
//  - o comando que instala o que falta, no gerenciador desta máquina.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

// ---------------------------------------------------------------------------
// Que sistema é este
// ---------------------------------------------------------------------------

/** A versão do macOS pela versão do núcleo dele (Darwin 24 = macOS 15; Darwin 25 = macOS 26). null se não der. */
function versaoDoMac(release) {
  const n = Number.parseInt(String(release || ''), 10);
  if (!Number.isInteger(n) || n < 20) return null;
  return n >= 25 ? n + 1 : n - 9;
}

/** O PRETTY_NAME do /etc/os-release ("Ubuntu 24.04.1 LTS"), limpo e curto. */
function nomeDoLinux(texto) {
  const m = /^PRETTY_NAME=(?:"([^"\n]*)"|([^\n]*))$/m.exec(String(texto || ''));
  const nome = String(m ? m[1] ?? m[2] : '').replace(/[^\p{L}\p{N} ._()/+-]/gu, '').trim().slice(0, 60);
  return nome || null;
}

const noTermux = (env = process.env) => Boolean(env.PREFIX && /com\.termux/.test(env.PREFIX));

/** O nome do sistema para a pessoa e para a IA: "Windows 11 Pro", "macOS 15", "Linux (Ubuntu 24.04 LTS)", "Android (Termux)". */
function nomeDoSistema({ plataforma = process.platform, env = process.env, release = os.release(), versao = os.version, lerOs = () => fs.readFileSync('/etc/os-release', 'utf8') } = {}) {
  if (plataforma === 'android' || noTermux(env)) return 'Android (Termux)';
  if (plataforma === 'win32') {
    let nome = '';
    try { nome = String(versao() || ''); } catch { /* fica pelo número */ }
    if (/^Windows [\w .()-]{1,50}$/.test(nome)) return nome;
    const build = Number(String(release).split('.')[2]);
    return Number.isInteger(build) && build >= 22000 ? 'Windows 11' : 'Windows';
  }
  if (plataforma === 'darwin') { const v = versaoDoMac(release); return v ? `macOS ${v}` : 'macOS'; }
  if (plataforma === 'linux') {
    let nome = null;
    try { nome = nomeDoLinux(lerOs()); } catch { /* sem o arquivo */ }
    return nome ? `Linux (${nome})` : 'Linux';
  }
  return String(plataforma);
}

// ---------------------------------------------------------------------------
// Achar programas
// ---------------------------------------------------------------------------

/** A pasta do Windows. Só um caminho com letra de unidade serve; senão, a de costume. */
function raizDoWindows(env = process.env) {
  const r = env.SystemRoot || env.SYSTEMROOT || env.windir;
  return typeof r === 'string' && /^[a-z]:\\[^<>|?*":]{1,200}$/i.test(r) ? r.replace(/\\+$/, '') : 'C:\\Windows';
}

// os programas do próprio Windows, pelo caminho inteiro: pelo nome, o Windows procura antes na pasta ATUAL — e um
// "powershell.exe" dentro de um projeto baixado rodaria no lugar do de verdade
const DO_WINDOWS = Object.freeze({
  __proto__: null,
  'powershell.exe': ['System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'],
  'cmd.exe': ['System32', 'cmd.exe'],
  'taskkill.exe': ['System32', 'taskkill.exe'],
  'rundll32.exe': ['System32', 'rundll32.exe'],
  'shutdown.exe': ['System32', 'shutdown.exe'],
  'reg.exe': ['System32', 'reg.exe'],
  'explorer.exe': ['explorer.exe'],
});

/**
 * O caminho de um programa que o gemini-code pode rodar, ou null. Os do próprio Windows, na pasta do sistema; os
 * outros, pelas regras de src/sandbox.js (nunca um que o modelo possa ter plantado no projeto).
 * `pastas`: onde procurar antes (um programa que o instalador não põe no PATH).
 */
function acharComando(nome, { env = process.env, plataforma = process.platform, existe = (p) => fs.existsSync(p), pastas = [] } = {}) {
  const n = String(nome || '');
  if (!/^[\w.+-]{1,64}$/.test(n)) return null;
  if (plataforma === 'win32') {
    const doSistema = DO_WINDOWS[n.toLowerCase()];
    if (doSistema) { const p = path.win32.join(raizDoWindows(env), ...doSistema); return existe(p) ? p : null; }
  }
  const sb = require('../sandbox');
  let extras = [];
  try { extras = require('../config').loadConfig().pastasGravaveis || []; } catch { /* só as áreas de sempre */ }
  const p = plataforma === 'win32' ? path.win32 : path.posix;
  const exe = plataforma === 'win32' && !/\.exe$/i.test(n) ? `${n}.exe` : n;
  const doSistema = plataforma === 'darwin' ? ['/usr/bin', '/bin', '/usr/sbin', '/sbin'] : plataforma === 'linux' ? ['/usr/sbin', '/sbin'] : [];
  const locais = [...doSistema, ...pastas, ...require('../programas').pastasDeProgramas({ plataforma, env })].map((d) => p.join(d, exe));
  return sb.acharProgramaConfiavel(n, { env, plataforma, locais, proibidas: sb.areasDoModelo({ extras }) });
}

const MARCA_DA_BUSCA = 'gemini-code';
/**
 * No Windows, um programa chamado só pelo nome é procurado antes na pasta ATUAL: um "git.exe" dentro de um projeto baixado
 * rodaria no lugar do de verdade. Esta variável do próprio Windows desliga isso (só a existência dela conta). Os
 * comandos que a pessoa pede ao run_shell não a recebem (veja criarAmbienteShell): lá, o "gradlew" da pasta tem que rodar.
 */
function naoProcurarNaPastaAtual({ plataforma = process.platform, env = process.env } = {}) {
  if (plataforma === 'win32' && !env.NoDefaultCurrentDirectoryInExePath) env.NoDefaultCurrentDirectoryInExePath = MARCA_DA_BUSCA;
}
/** A variável foi posta por nós (e não pela pessoa)? */
const buscaEhNossa = (nome, valor) => /^NoDefaultCurrentDirectoryInExePath$/i.test(nome) && valor === MARCA_DA_BUSCA;

// ---------------------------------------------------------------------------
// Montar comandos: { arquivo, args, entrada? } — nunca uma linha de shell
// ---------------------------------------------------------------------------

/** Um texto dentro de um script do PowerShell: entre aspas simples (a aspa dobra; nada lá dentro é interpretado). */
// as aspas "curvas" (U+2018 a U+201B) também fecham uma string de aspas simples no PowerShell: dobram do mesmo jeito
const psAspas = (s) => `'${String(s).replace(/['\u2018-\u201B]/g, '$&$&')}'`;

// erros em texto simples (e não no XML do PowerShell), saída em UTF-8 e sem barra de progresso
const PS_ANTES = "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=New-Object Text.UTF8Encoding $false; try { ";
// GetBaseException: o erro de dentro do C# sem o "Exception calling..." em volta
const PS_DEPOIS = ' } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }';
/** Lê a entrada inteira em UTF-8 para $t (sem depender da configuração do console). */
const PS_ENTRADA = '$t=(New-Object IO.StreamReader([Console]::OpenStandardInput(),(New-Object Text.UTF8Encoding $false))).ReadToEnd()';

/** Um script do PowerShell que vem com o Windows, em base64 (-EncodedCommand): nada passa por um shell. */
function ps(script, { entrada, sta = true } = {}) {
  return { arquivo: 'powershell.exe', args: argsDoPs(`${PS_ANTES}${script}${PS_DEPOIS}`, sta), ...(entrada === undefined ? {} : { entrada: String(entrada) }), script };
}
const argsDoPs = (inteiro, sta = true) => ['-NoLogo', '-NoProfile', '-NonInteractive', ...(sta ? ['-STA'] : []), '-ExecutionPolicy', 'Bypass', '-OutputFormat', 'Text', '-EncodedCommand', Buffer.from(inteiro, 'utf16le').toString('base64')];

/** O script de um comando montado por ps() (para os testes e o diagnóstico). */
function lerPs(cmd) {
  const i = cmd.args.indexOf('-EncodedCommand');
  return i < 0 ? '' : Buffer.from(cmd.args[i + 1], 'base64').toString('utf16le').slice(PS_ANTES.length, -PS_DEPOIS.length);
}

/** Roda um passo do PowerShell na sessão que fica aberta (src/pc/powershell.js). null: rode do jeito de sempre. */
async function naSessaoDoPs(caminho, passo, { preparo = '$null', sessao = require('./powershell'), ...o }) {
  const args = argsDoPs(`$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; ${require('./powershell').LACO(preparo)}`);
  const r = await sessao.pedir({ caminho, args, script: passo.script.replace(PS_ENTRADA, '$t=$args[0]'), entrada: passo.entrada }, o);
  return r && { ...r, erro: limpo(r.erro) };
}

/**
 * AppleScript. O texto vai por argumento (item 1 of argv), com o prefixo "T:" tirado no script: um texto começando com
 * "-e" seria lido pelo osascript como OUTRO comando.
 */
const osa = (linhas, argv = []) => ({ arquivo: 'osascript', args: [...linhas.flatMap((l) => ['-e', l]), ...argv.map((x) => `T:${x}`)] });
const osaArg = (n = 1) => `(text 3 thru -1 of (item ${n} of argv))`;
/** JavaScript do Mac (JXA): o script define run(argv); cada argumento chega com o prefixo "T:" (tire com .slice(2)). */
const jxa = (script, argv = []) => ({ arquivo: 'osascript', args: ['-l', 'JavaScript', '-e', script, ...argv.map((x) => `T:${x}`)] });

// ---------------------------------------------------------------------------
// Rodar
// ---------------------------------------------------------------------------

/** O erro de um programa, numa linha. Num texto comprido, o motivo está no começo ("opção inválida") ou no fim. */
function limpo(t, max = 300) {
  const s = require('../ui/textoSeguro').semControlesInvisiveis(String(t || '')).replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : `${s.slice(0, 110)} … ${s.slice(113 - max)}`;
}

/**
 * Roda um passo. Nunca rejeita: { ok, saida, erro, motivo?: 'nao-achei' | 'prazo' | 'falhou', codigo }. `erro` vem limpo e
 * curto; `erroInteiro`, como o programa escreveu.
 * `passo.solta`: o programa fica vivo guardando algo depois de aceitar a entrada (xclip, wl-copy): só espera ele aceitar.
 * `sessaoPs`: um passo do PowerShell vai pela sessão que fica aberta ({ preparo }: o que ela faz ao abrir; { sessao }: outra).
 * `execFileFn` (testes): recebe (arquivo, args, opções, callback), como o execFile.
 */
async function rodar(passo, { prazoMs = 20000, execFileFn, env, cwd, achar = acharComando, maxSaida, parar, sessaoPs, signal } = {}) {
  const { arquivo, args = [], entrada, solta = false } = passo;
  if (execFileFn) {
    return new Promise((resolve) => {
      try {
        const filho = execFileFn(arquivo, args, { timeout: prazoMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true, ...(env ? { env } : {}), ...(cwd ? { cwd } : {}) }, (err, stdout, stderr) => {
          if (err && err.code === 'ENOENT') return resolve({ ok: false, motivo: 'nao-achei', saida: '', erro: `não achei o programa "${arquivo}"` });
          if (err) return resolve({ ok: false, motivo: 'falhou', codigo: typeof err.code === 'number' ? err.code : null, saida: String(stdout || ''), erro: limpo(stderr || err.message), erroInteiro: String(stderr || '') });
          resolve({ ok: true, codigo: 0, saida: String(stdout || ''), erro: String(stderr || '') });
        });
        if (entrada !== undefined && filho && filho.stdin) { filho.stdin.on('error', () => { /* saiu antes de ler */ }); filho.stdin.end(entrada); }
      } catch (e) { resolve({ ok: false, motivo: 'falhou', saida: '', erro: limpo(e.message) }); }
    });
  }
  const caminho = path.isAbsolute(arquivo) ? arquivo : achar(arquivo);
  if (!caminho) return { ok: false, motivo: 'nao-achei', saida: '', erro: `não achei o programa "${arquivo}"` };
  if (sessaoPs && passo.script !== undefined && !solta) { const r = await naSessaoDoPs(caminho, passo, { ...sessaoPs, prazoMs, env, signal }); if (r) return r; }
  const argv0 = process.platform === 'win32' ? undefined : path.basename(arquivo);
  const r = await require('../processoComPrazo').rodarComPrazo(caminho, args, { prazoMs, entrada, env, cwd, solta, maxSaida, argv0, parar, signal });
  if (r.interrompido) return { ok: false, motivo: 'falhou', codigo: r.codigo, saida: r.saida, erro: 'parado pela pessoa', interrompido: true };
  if (!r.abriu) return { ok: false, motivo: /ENOENT/.test(r.erro) ? 'nao-achei' : 'falhou', saida: '', erro: limpo(r.erro) || `não consegui abrir o "${arquivo}"` };
  if (r.prazo) return { ok: false, motivo: 'prazo', saida: r.saida, erro: `o "${path.basename(arquivo)}" não respondeu em ${Math.round(prazoMs / 1000)} s` };
  if (r.codigo !== 0) return { ok: false, motivo: 'falhou', codigo: r.codigo, saida: r.saida, erro: limpo(r.erro) || limpo(r.saida) || `terminou com o código ${r.codigo}`, erroInteiro: r.erro };
  return { ok: true, codigo: 0, saida: r.saida, erro: r.erro };
}

// ---------------------------------------------------------------------------
// O que uma função do computador recebe
// ---------------------------------------------------------------------------

/** A sessão gráfica: 'x11', 'wayland', 'mac', 'windows' ou null (servidor, SSH, Termux). */
function sessaoDe({ plataforma = process.platform, env = process.env } = {}) {
  if (plataforma === 'darwin') return 'mac';
  if (plataforma === 'win32') return 'windows';
  if (plataforma !== 'linux' || noTermux(env)) return null;
  if (env.WAYLAND_DISPLAY && (env.XDG_SESSION_TYPE === 'wayland' || !env.DISPLAY)) return 'wayland';
  return env.DISPLAY ? 'x11' : null;
}
const sistemaDe = ({ plataforma = process.platform, env = process.env } = {}) => (plataforma === 'android' || noTermux(env) ? 'termux' : plataforma === 'darwin' ? 'mac' : plataforma === 'win32' ? 'windows' : 'linux');

/**
 * Onde a função vai rodar e como: { sistema, sessao, env, cwd, tem(programa), rodar(passo), exigir(passo), falta(...) }.
 * Os testes trocam `achar`, `execFileFn` e, no celular, `termux` (o { achar, spawnFn } de src/termuxApi.js).
 */
function contexto({ plataforma = process.platform, env = process.env, cwd = process.cwd(), sessao, achar, execFileFn, sessaoPs, termux } = {}) {
  const acha = achar || ((n) => acharComando(n, { env, plataforma }));
  const achados = new Map();
  const c = {
    plataforma, env, cwd, termux, sistema: sistemaDe({ plataforma, env }), sessao: sessao === undefined ? sessaoDe({ plataforma, env }) : sessao,
    achar(nome) { if (!achados.has(nome)) achados.set(nome, acha(nome) || null); return achados.get(nome); },
    tem: (nome) => Boolean(c.achar(nome)),
    /** `ingles`: a saída vai ser lida por programa ("Mute: yes", e não "Mudo: sim"). */
    rodar: (passo, { ingles = false, ...o } = {}) => rodar(passo, { execFileFn, achar: c.achar, cwd, env: ingles ? { ...env, LC_ALL: 'C' } : env, sessaoPs, ...o }),
    /** Como rodar(), mas devolve a saída e lança quando não dá certo. */
    async exigir(passo, o) { const r = await c.rodar(passo, o); if (!r.ok) throw new Error(r.erro); return r.saida; },
    /** Lança: falta um programa. `chaves`: as de PACOTES, da melhor para a pior. */
    falta(para, ...chaves) {
      const como = chaves.map((k) => comoInstalar(k, { plataforma, env, achar: c.achar })).find(Boolean);
      throw new Error(`para ${para}, falta um programa.${como ? ` Instale com: ${como}` : ''}`);
    },
  };
  return c;
}

// ---------------------------------------------------------------------------
// Como instalar o que falta
// ---------------------------------------------------------------------------

const GERENCIADORES = Object.freeze([
  { id: 'apt', programa: 'apt-get', comando: (p) => `sudo apt install ${p}` },
  { id: 'dnf', programa: 'dnf', comando: (p) => `sudo dnf install ${p}` },
  { id: 'pacman', programa: 'pacman', comando: (p) => `sudo pacman -S ${p}` },
  { id: 'zypper', programa: 'zypper', comando: (p) => `sudo zypper install ${p}` },
]);

// o pacote de cada programa em cada gerenciador; um texto só: o mesmo nome em todos
const PACOTES = Object.freeze({
  __proto__: null,
  ffmpeg: { apt: 'ffmpeg', dnf: 'ffmpeg-free', pacman: 'ffmpeg', zypper: 'ffmpeg', brew: 'ffmpeg', winget: 'Gyan.FFmpeg', termux: 'ffmpeg' },
  imagemagick: { apt: 'imagemagick', dnf: 'ImageMagick', pacman: 'imagemagick', zypper: 'ImageMagick', brew: 'imagemagick', winget: 'ImageMagick.ImageMagick', termux: 'imagemagick' },
  xdotool: 'xdotool', wmctrl: 'wmctrl', xclip: 'xclip', 'wl-clipboard': 'wl-clipboard', playerctl: 'playerctl', brightnessctl: 'brightnessctl',
  grim: 'grim', ydotool: 'ydotool', scrot: 'scrot', wtype: 'wtype', 'wf-recorder': 'wf-recorder', ddcutil: 'ddcutil', feh: 'feh',
  cups: { apt: 'cups-client', dnf: 'cups-client', pacman: 'cups', zypper: 'cups-client' },
  'pulseaudio-utils': { apt: 'pulseaudio-utils', dnf: 'pulseaudio-utils', pacman: 'libpulse', zypper: 'pulseaudio-utils' },
  notificar: { apt: 'libnotify-bin', dnf: 'libnotify', pacman: 'libnotify', zypper: 'libnotify-tools' },
  'espeak-ng': { apt: 'espeak-ng', dnf: 'espeak-ng', pacman: 'espeak-ng', zypper: 'espeak-ng', brew: 'espeak-ng', termux: 'espeak' },
  acessibilidade: { apt: 'python3-gi gir1.2-atspi-2.0', dnf: 'python3-gobject at-spi2-core', pacman: 'python-gobject at-spi2-core', zypper: 'python3-gobject typelib-1_0-Atspi-2_0' },
  imagesnap: { brew: 'imagesnap' }, blueutil: { brew: 'blueutil' },
  git: { apt: 'git', dnf: 'git', pacman: 'git', zypper: 'git', brew: 'git', winget: 'Git.Git', termux: 'git' },
  node: { apt: 'nodejs npm', dnf: 'nodejs npm', pacman: 'nodejs npm', zypper: 'nodejs22', brew: 'node', winget: 'OpenJS.NodeJS.LTS', termux: 'nodejs-lts' },
});

/** O gerenciador de pacotes desta máquina: 'apt', 'dnf', 'pacman', 'zypper', 'brew', 'winget', 'termux' ou null. */
function gerenciador({ plataforma = process.platform, env = process.env, achar = acharComando } = {}) {
  if (plataforma === 'android' || noTermux(env)) return 'termux';
  if (plataforma === 'win32') return 'winget';
  if (plataforma === 'darwin') return 'brew';
  if (plataforma !== 'linux') return null;
  const g = GERENCIADORES.find((x) => achar(x.programa));
  return g ? g.id : null;
}

/** "sudo apt install xclip" (o comando para a pessoa rodar), ou '' quando não há pacote para este sistema. */
function comoInstalar(chave, o = {}) {
  const linha = Object.prototype.hasOwnProperty.call(PACOTES, String(chave)) ? PACOTES[chave] : null;
  if (!linha) return '';
  const id = o.gerenciador || gerenciador(o) || 'apt';
  const linux = GERENCIADORES.find((g) => g.id === id);
  const pacote = typeof linha === 'string' ? (linux || id === 'termux' ? linha : '') : linha[id] || '';
  if (!pacote) return '';
  if (linux) return linux.comando(pacote);
  return id === 'brew' ? `brew install ${pacote}` : id === 'winget' ? `winget install -e --id ${pacote}` : `pkg install ${pacote}`;
}

module.exports = {
  nomeDoSistema, versaoDoMac, nomeDoLinux, noTermux, raizDoWindows, acharComando, naoProcurarNaPastaAtual, buscaEhNossa,
  psAspas, ps, lerPs, PS_ENTRADA, osa, osaArg, jxa, rodar, sessaoDe, sistemaDe, contexto, gerenciador, comoInstalar, PACOTES,
};
