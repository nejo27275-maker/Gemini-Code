// src/pc/atalhos.js (v0.107.0) — os ícones do Gemini Code no computador ("gemini-code app atalho"):
//  - Linux: no menu de programas (um .desktop em ~/.local/share/applications) e na área de trabalho;
//  - Windows: no Menu Iniciar e na área de trabalho (um atalho .lnk);
//  - Mac: um aplicativo em ~/Applications (aparece no Launchpad e no Spotlight, e vai para o Dock).
// Cada um roda "gemini-code app abrir PÁGINA --icone" (src/pc/app.js) direto pelo Node, sem shell no meio. Cada arquivo leva a
// nossa marca: um com o mesmo nome e sem ela é da pessoa, e nunca é trocado nem apagado.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { trocarArquivo } = require('../trocarArquivo');

const { APP_DIR, pastaDoUsuario } = require('../config');
const { ps, PS_ENTRADA } = require('./sistema');

const MARCA = 'gemini-code app atalho';

/**
 * O Node que o ícone chama, por um caminho que continua valendo: no Homebrew e no Snap, o de verdade muda a cada versão; e o
 * do fnm, de um terminal, some quando ele fecha.
 */
function caminhoDoNode({ execPath = process.execPath, existe = fs.existsSync, real = fs.realpathSync } = {}) {
  const estavel = execPath
    .replace(/^(.*)\/Cellar\/(node(?:@\d+)?)\/[^/]+\/bin\/node$/, '$1/opt/$2/bin/node')
    .replace(/^\/snap\/node\/\d+\//, '/snap/node/current/');
  if (estavel !== execPath && existe(estavel)) return estavel;
  if (/fnm_multishells/.test(execPath)) { try { return real(execPath); } catch { /* fica o de agora */ } }
  return execPath;
}

const argumentos = (pagina, bin) => [bin, 'app', 'abrir', pagina, '--icone'];
/** 'gemini-code' para o principal, 'gemini-code-design' para o do Design. */
const idDe = (a) => (a.pagina === '/chat' ? 'gemini-code' : `gemini-code-${a.pagina === '/' ? 'voz' : a.pagina.slice(1)}`);
const lerSe = (arq) => { try { return fs.lstatSync(arq).isFile() ? fs.readFileSync(arq, 'utf8') : ''; } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } };

/** Grava por inteiro (um nome provisório e a troca). Um link com esse nome é trocado, nunca seguido. */
function gravar(arq, dados, mode) {
  const tmp = `${arq}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, dados, { mode, flag: 'wx' });
  try { fs.chmodSync(tmp, mode); trocarArquivo(tmp, arq); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

/** O desenho do ícone, num arquivo nosso que fica no lugar. */
function desenho(tipo, formato) {
  const I = require('../site/icones');
  const dir = path.join(APP_DIR, 'icones');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const arq = path.join(dir, `${tipo}.${formato}`);
  gravar(arq, formato === 'ico' ? I.icoDe(tipo) : I.iconeDe(tipo, 512), 0o644);
  return arq;
}

// ---------------------------------------------------------------------------
// Linux
// ---------------------------------------------------------------------------

const semLinha = (v) => { if (/[\r\n\0]/.test(v)) throw new Error('o caminho do gemini-code tem uma quebra de linha: mova a pasta dele.'); return String(v); };
/** Um texto num .desktop. */
const valor = (v) => semLinha(v).replace(/\\/g, '\\\\');
/** Um argumento da linha Exec: entre aspas quando precisa; a barra invertida é lida duas vezes, e "%" é especial. */
const doExec = (a) => (/^[\w@.:/+-]+$/.test(a) ? a : `"${valor(a.replace(/["`$\\]/g, '\\$&')).replace(/%/g, '%%')}"`);

/**
 * `sessao`: no Wayland o Chrome dá outro nome às janelas dele. É por esse nome (StartupWMClass) que a barra de programas sabe
 * que a janela é deste ícone, e não mais uma do Chrome.
 */
function textoDoDesktop(a, { node, bin, icone, sessao, acoes = [] }) {
  const exec = (pagina) => [node, ...argumentos(pagina, bin)].map(doExec).join(' ');
  const nome = `127.0.0.1__entrar${a.pagina === '/chat' || a.pagina === '/' ? '' : `_${a.pagina.slice(1)}`}`;
  return `${[
    '[Desktop Entry]', 'Type=Application', `Name=${valor(a.nome)}`, `Comment=${valor(`Abre ${a.o}`)}`, `Exec=${exec(a.pagina)}`, `Icon=${valor(icone)}`,
    'Terminal=false', 'StartupNotify=false', `StartupWMClass=${sessao === 'wayland' ? `chrome-${nome}-Default` : nome}`, 'Categories=Utility;', 'Keywords=IA;chat;assistente;gemini;', `X-Gemini-Code=${MARCA}`,
    ...(acoes.length ? [`Actions=${acoes.map(idDe).join(';')};`] : []),
    ...acoes.flatMap((x) => ['', `[Desktop Action ${idDe(x)}]`, `Name=${valor(x.nome.replace(/^Gemini /, ''))}`, `Exec=${exec(x.pagina)}`]),
  ].join('\n')}\n`;
}

const pastaConfig = ({ env, casa }) => (env.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : path.join(casa, '.config'));
/** A pasta da área de trabalho ("Área de trabalho", "Desktop"), ou null: há quem não use. */
function mesaDoLinux({ env, casa }) {
  const m = /^\s*XDG_DESKTOP_DIR\s*=\s*"((?:[^"\\]|\\.)*)"/m.exec(lerSe(path.join(pastaConfig({ env, casa }), 'user-dirs.dirs')) || '');
  const p = path.resolve(casa, m ? m[1].replace(/\\(.)/g, '$1').replace(/^\$HOME(?=\/|$)/, () => casa) : 'Desktop');
  try { return p !== path.resolve(casa) && fs.statSync(p).isDirectory() ? p : null; } catch { return null; }
}
const menuDoLinux = ({ env, casa }) => path.join(env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path.join(casa, '.local', 'share'), 'applications');
const pastasDoLinux = (o) => [menuDoLinux(o), mesaDoLinux(o)].filter(Boolean);

async function criarNoLinux(c, lista, { mesa, casa, node, bin, principal, acoes }) {
  const onde = { env: c.env, casa };
  const r = { feitos: [], pulados: [] };
  fs.mkdirSync(menuDoLinux(onde), { recursive: true, mode: 0o755 });
  const aMesa = mesa ? mesaDoLinux(onde) : null;
  for (const a of lista) {
    const texto = textoDoDesktop(a, { node, bin, icone: desenho(a.icone || 'esfera', 'png'), sessao: c.sessao, acoes: a === principal ? acoes : [] });
    for (const pasta of [menuDoLinux(onde), ...(a === principal && aMesa ? [aMesa] : [])]) {
      const arq = path.join(pasta, `${idDe(a)}.desktop`);
      const antes = lerSe(arq);
      if (antes !== null && !antes.includes(`X-Gemini-Code=${MARCA}`)) { r.pulados.push(arq); continue; }
      gravar(arq, texto, 0o755);
      r.feitos.push({ nome: a.nome, onde: pasta === aMesa ? 'mesa' : 'menu', arquivo: arq });
      if (pasta === aMesa && c.tem('gio')) {
        // o GNOME e o XFCE só abrem um ícone da área de trabalho marcado como confiável
        await c.rodar({ arquivo: 'gio', args: ['set', arq, 'metadata::trusted', 'true'] }, { prazoMs: 5000 });
        await c.rodar({ arquivo: 'gio', args: ['set', '-t', 'string', arq, 'metadata::xfce-exe-checksum', crypto.createHash('sha256').update(texto).digest('hex')] }, { prazoMs: 5000 });
      }
    }
  }
  return r;
}

const acharNoLinux = (c, { casa }) => pastasDoLinux({ env: c.env, casa }).flatMap((pasta) => {
  let nomes = [];
  try { nomes = fs.readdirSync(pasta).filter((n) => /^gemini-code(?:-[a-z-]+)?\.desktop$/.test(n)); } catch { /* a pasta não existe */ }
  return nomes.map((n) => path.join(pasta, n)).filter((arq) => (lerSe(arq) || '').includes(`X-Gemini-Code=${MARCA}`));
});
function removerDoLinux(c, o) {
  const nossos = acharNoLinux(c, o);
  for (const arq of nossos) fs.unlinkSync(arq);
  return nossos;
}

// ---------------------------------------------------------------------------
// Mac
// ---------------------------------------------------------------------------

const xml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sh = (t) => `'${semLinha(t).replace(/'/g, `'\\''`)}'`;
const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/** Os arquivos de um aplicativo do Mac: [caminho dentro dele, conteúdo, permissão]. */
function arquivosDoMac(a, { node, bin, icone }) {
  const id = idDe(a);
  const para = (oQue) => `O Gemini Code usa ${oQue} só quando você pede.`;
  const chaves = {
    CFBundleName: a.nome, CFBundleDisplayName: a.nome, CFBundleIdentifier: `br.geminicode.${id}`, CFBundleExecutable: id, CFBundleIconFile: 'icone', CFBundlePackageType: 'APPL',
    CFBundleShortVersionString: require('../../package.json').version, CFBundleInfoDictionaryVersion: '6.0', LSMinimumSystemVersion: '11.0', GeminiCode: MARCA,
    NSMicrophoneUsageDescription: para('o microfone'), NSCameraUsageDescription: para('a câmera'), NSAppleEventsUsageDescription: para('os outros aplicativos'),
  };
  const plist = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${
    Object.entries(chaves).map(([k, v]) => `  <key>${k}</key>\n  <string>${xml(v)}</string>\n`).join('')
  }  <key>LSArchitecturePriority</key>\n  <array><string>arm64</string><string>x86_64</string></array>\n  <key>LSRequiresNativeExecution</key>\n  <true/>\n</dict>\n</plist>\n`;
  const programa = `#!/bin/sh
# criado por "${MARCA}": abre ${a.o}
no=${sh(node)}
[ -x "$no" ] || no=$(PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"; command -v node)
if [ -z "$no" ] || [ ! -f ${sh(bin)} ]; then
  exec /usr/bin/osascript -e 'display alert "O Gemini Code não está mais onde estava" message "Instale de novo, ou rode num terminal: gemini-code app atalho"'
fi
exec "$no" ${argumentos(a.pagina, bin).map(sh).join(' ')}
`;
  return [['Contents/Info.plist', plist, 0o644], [`Contents/MacOS/${id}`, programa, 0o755], ['Contents/Resources/icone.icns', icone, 0o644]];
}
const pastaDoMac = (casa) => path.join(casa, 'Applications');
const ehNossoNoMac = (app) => (lerSe(path.join(app, 'Contents', 'Info.plist')) || '').includes(`<string>${MARCA}</string>`);

async function criarNoMac(c, lista, { casa, node, bin }) {
  const r = { feitos: [], pulados: [] };
  fs.mkdirSync(pastaDoMac(casa), { recursive: true });
  for (const a of lista) {
    const app = path.join(pastaDoMac(casa), `${a.nome}.app`);
    if (fs.existsSync(app) && !ehNossoNoMac(app)) { r.pulados.push(app); continue; }
    for (const [onde, dados, modo] of arquivosDoMac(a, { node, bin, icone: require('../site/icones').icnsDe(a.icone || 'esfera') })) {
      const arq = path.join(app, onde);
      fs.mkdirSync(path.dirname(arq), { recursive: true });
      gravar(arq, dados, modo);
    }
    fs.utimesSync(app, new Date(), new Date()); // o Finder lê o ícone de novo
    if (fs.existsSync(LSREGISTER)) await c.rodar({ arquivo: LSREGISTER, args: ['-f', app] }, { prazoMs: 15000 });
    r.feitos.push({ nome: a.nome, onde: 'menu', arquivo: app });
  }
  return r;
}

function acharNoMac(c, { casa }) {
  let nomes = [];
  try { nomes = fs.readdirSync(pastaDoMac(casa)).filter((n) => /^Gemini .+\.app$/.test(n)); } catch { /* a pasta não existe */ }
  return nomes.map((n) => path.join(pastaDoMac(casa), n)).filter(ehNossoNoMac);
}
async function removerDoMac(c, o) {
  const nossos = acharNoMac(c, o);
  for (const app of nossos) {
    if (fs.existsSync(LSREGISTER)) await c.rodar({ arquivo: LSREGISTER, args: ['-u', app] }, { prazoMs: 15000 });
    // só o que nós pusemos; se a pessoa guardou algo dentro, a pasta fica
    const dentro = path.join(app, 'Contents');
    const postos = (d) => { try { return fs.readdirSync(path.join(dentro, d)).filter((x) => /^gemini-code|^icone\.icns$/.test(x)).map((x) => path.join(d, x)); } catch { return []; } };
    for (const f of [...postos('MacOS'), ...postos('Resources'), 'Info.plist']) fs.rmSync(path.join(dentro, f), { force: true });
    for (const d of [path.join(dentro, 'MacOS'), path.join(dentro, 'Resources'), dentro, app]) { try { fs.rmdirSync(d); } catch { /* sobrou algo da pessoa */ } }
  }
  return nossos;
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

// pelo IShellLink, e não pelo WScript.Shell: esse perde as letras que não são do idioma do Windows
const CS_ATALHOS = `using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("00021401-0000-0000-C000-000000000046")]
public class GcLnk { }
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
public interface IGcLnk {
  void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder t, int n, IntPtr d, uint f);
  void GetIDList(out IntPtr p); void SetIDList(IntPtr p);
  void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder t, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string t);
  void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder t, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string t);
  void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder t, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string t);
  void GetHotkey(out short k); void SetHotkey(short k);
  void GetShowCmd(out int c); void SetShowCmd(int c);
  void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder t, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string t, int i);
  void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string t, uint r); void Resolve(IntPtr h, uint f);
  void SetPath([MarshalAs(UnmanagedType.LPWStr)] string t);
}
public static class GcAtalhos {
  public static bool Nosso(string arquivo, string marca) {
    try {
      var l = new GcLnk(); ((IPersistFile)l).Load(arquivo, 0);
      var t = new StringBuilder(1024); ((IGcLnk)l).GetDescription(t, t.Capacity);
      return t.ToString().EndsWith(marca, StringComparison.Ordinal);
    } catch (Exception) { return false; }
  }
  public static void Criar(string arquivo, string programa, string args, string pasta, string texto, string icone) {
    var l = new GcLnk(); var k = (IGcLnk)l;
    k.SetPath(programa); k.SetArguments(args); k.SetWorkingDirectory(pasta); k.SetDescription(texto); k.SetIconLocation(icone, 0);
    k.SetShowCmd(7);
    ((IPersistFile)l).Save(arquivo, true);
  }
}`;
const noWindows = (script, dados) => ps(`${PS_ENTRADA}; $d=$t | ConvertFrom-Json; ${require('./windows').csharp(CS_ATALHOS)}; $r=@(); ${script}; ConvertTo-Json -Compress @($r)`, { entrada: JSON.stringify(dados) });
/** Um argumento numa linha de comando do Windows (um caminho dele nunca tem aspas). */
const doWindows = (a) => (/^[\w.:/\\+-]+$/.test(a) ? a : `"${a}"`);

/**
 * Cria atalhos .lnk nas pastas do Windows (`pastas`: nomes do Environment.SpecialFolder). A janela do Node começa minimizada:
 * ela some assim que o Gemini Code abre a dele.
 * @param {object} c
 * @param {{ nome: string, texto: string, args: string[], icone: string, pastas: string[] }[]} atalhos
 */
async function criarLnk(c, atalhos, { node = caminhoDoNode(), casa = pastaDoUsuario(), marca = MARCA } = {}) {
  const dados = { marca: ` (${marca})`, node, casa, atalhos: atalhos.map((a) => ({ ...a, texto: `${a.texto} (${marca})`, args: a.args.map(doWindows).join(' ') })) };
  const saida = await c.exigir(noWindows(`foreach ($a in $d.atalhos) { foreach ($p in $a.pastas) { $dir=[Environment]::GetFolderPath($p); if (-not $dir) { continue }; $f=Join-Path $dir ($a.nome+'.lnk');
if ((Test-Path -LiteralPath $f) -and -not [GcAtalhos]::Nosso($f,$d.marca)) { $r+=@{nome=$a.nome;pasta=$p;arquivo=$f;feito=$false}; continue };
[GcAtalhos]::Criar($f,$d.node,$a.args,$d.casa,$a.texto,$a.icone); $r+=@{nome=$a.nome;pasta=$p;arquivo=$f;feito=$true} } }`.replace(/\n/g, ' '), dados), { prazoMs: 60000 });
  return JSON.parse(saida);
}
/** Os nossos atalhos .lnk que estão nestas pastas; `tirar`: apaga-os. Devolve os caminhos. */
async function acharLnk(c, pastas, { tirar = false, marca = MARCA } = {}) {
  const saida = await c.exigir(noWindows(`foreach ($p in $d.pastas) { $dir=[Environment]::GetFolderPath($p); if (-not $dir) { continue };
foreach ($f in @(Get-ChildItem -LiteralPath $dir -Filter '*.lnk' -File -ErrorAction SilentlyContinue)) { if ([GcAtalhos]::Nosso($f.FullName,$d.marca)) { if ($d.tirar) { Remove-Item -LiteralPath $f.FullName }; $r+=$f.FullName } } }`.replace(/\n/g, ' '), { pastas, tirar, marca: ` (${marca})` }), { prazoMs: 60000 });
  return JSON.parse(saida);
}
const MENU_E_MESA = ['Programs', 'DesktopDirectory'];

async function criarNoWindows(c, lista, { mesa, casa, node, bin, principal }) {
  const r = await criarLnk(c, lista.map((a) => ({
    nome: a.nome, texto: `Abre ${a.o}`, args: argumentos(a.pagina, bin), icone: desenho(a.icone || 'esfera', 'ico'), pastas: a === principal && mesa ? MENU_E_MESA : MENU_E_MESA.slice(0, 1),
  })), { node, casa });
  return { feitos: r.filter((x) => x.feito).map((x) => ({ nome: x.nome, onde: x.pasta === 'Programs' ? 'menu' : 'mesa', arquivo: x.arquivo })), pulados: r.filter((x) => !x.feito).map((x) => x.arquivo) };
}

// ---------------------------------------------------------------------------

const DO_SISTEMA = Object.freeze({
  __proto__: null,
  linux: { criar: criarNoLinux, remover: removerDoLinux, achar: acharNoLinux },
  mac: { criar: criarNoMac, remover: removerDoMac, achar: acharNoMac },
  windows: { criar: criarNoWindows, remover: (c) => acharLnk(c, MENU_E_MESA, { tirar: true }), achar: (c) => acharLnk(c, MENU_E_MESA) },
});

/**
 * Cria os ícones. `lista`: [{ nome, pagina, o (o que abre), icone? }]; o primeiro é o principal, e só ele vai para a área de
 * trabalho. `acoes`: as páginas que aparecem no botão direito dele (só no Linux).
 * Devolve { feitos: [{ nome, onde: 'menu'|'mesa', arquivo }], pulados: [arquivo] } (pulado: já havia um da pessoa).
 */
async function criar(c, lista, { mesa = true, acoes = [], pasta, casa = pastaDoUsuario(), node = caminhoDoNode(), bin = require('./app').BIN } = {}) {
  const s = DO_SISTEMA[c.sistema];
  if (!s) throw new Error('os ícones do computador são para Windows, Mac e Linux.');
  const r = await s.criar(c, lista, { mesa, casa, node, bin, principal: lista[0], acoes });
  require('./app').anotar({ env: c.env, plataforma: c.plataforma, ...(pasta ? { pasta } : {}) });
  return r;
}
/** Tira os ícones que nós criamos. Devolve os caminhos. */
async function remover(c, { casa = pastaDoUsuario() } = {}) {
  const s = DO_SISTEMA[c.sistema];
  return s ? s.remover(c, { casa }) : [];
}
/** Os caminhos dos ícones que nós criamos (só olha). */
async function achar(c, { casa = pastaDoUsuario() } = {}) {
  const s = DO_SISTEMA[c.sistema];
  return s ? s.achar(c, { casa }) : [];
}

module.exports = { criar, remover, achar, criarLnk, acharLnk, caminhoDoNode, textoDoDesktop, mesaDoLinux, menuDoLinux, arquivosDoMac, desenho, gravar, lerSe, pastaConfig, sh, xml, valor, doExec, idDe, MARCA };
