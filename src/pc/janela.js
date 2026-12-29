// src/pc/janela.js (v0.107.0) — abre uma página do Gemini Code numa janela só dela, sem abas nem barra de endereço: o modo
// "aplicativo" do Chrome, do Edge, do Brave, do Chromium e do Vivaldi. É o navegador da pessoa, com o perfil dela: o que as
// páginas guardam (os cartões de estudo, o xadrez, o bichinho) mora no navegador, e noutro pareceria ter sumido. Por isso o
// navegador padrão vem antes, se for um destes. Sem nenhum deles, a página abre numa aba do navegador padrão.
// Um navegador pode falhar calado (travar ao abrir, ou sair com erro depois de alguns segundos): só conta como aberto quando a
// página chega ao site; senão, vai o próximo.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { jxa, acharComando } = require('./sistema');

const ESPERA_MS = 1200;
// quanto esperar a página chegar antes de tentar o próximo: num computador lento, a primeira vez do navegador demora, e o Mac
// ainda confere o aplicativo inteiro
const chegarMs = (c) => (c.sistema === 'mac' ? 150000 : 45000);
const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });

// `padrao`: como o sistema chama cada um quando ele é o navegador padrão
const NAVEGADORES = Object.freeze([
  { nome: 'Google Chrome', padrao: /^(?:google-chrome|com\.google\.chrome|chromehtml)/i, linux: ['google-chrome', 'google-chrome-stable'], mac: 'Google Chrome', windows: ['chrome.exe', 'Google', 'Chrome', 'Application'] },
  { nome: 'Brave', padrao: /^(?:brave|com\.brave)/i, linux: ['brave-browser', 'brave'], mac: 'Brave Browser', windows: ['brave.exe', 'BraveSoftware', 'Brave-Browser', 'Application'] },
  { nome: 'Microsoft Edge', padrao: /^(?:microsoft-edge|com\.microsoft\.edge|msedge)/i, linux: ['microsoft-edge', 'microsoft-edge-stable'], mac: 'Microsoft Edge', windows: ['msedge.exe', 'Microsoft', 'Edge', 'Application'] },
  { nome: 'Chromium', padrao: /^(?:chromium|org\.chromium)/i, linux: ['chromium', 'chromium-browser'], mac: 'Chromium', windows: ['chrome.exe', 'Chromium', 'Application'] },
  { nome: 'Vivaldi', padrao: /^(?:vivaldi|com\.vivaldi)/i, linux: ['vivaldi-stable', 'vivaldi'], mac: 'Vivaldi', windows: ['vivaldi.exe', 'Vivaldi', 'Application'] },
]);
const DO_FLATPAK = /^(?:com\.google\.Chrome|com\.brave\.Browser|com\.microsoft\.Edge|org\.chromium\.Chromium)$/;

/** Como o sistema chama o navegador padrão ("google-chrome.desktop", "com.apple.Safari", "MSEdgeHTM"), ou ''. */
async function padrao(c) {
  const ler = async (passo) => { const r = await c.rodar(passo, { prazoMs: 8000 }); return r.ok ? r.saida.trim() : ''; };
  if (c.sistema === 'linux') return await ler({ arquivo: 'xdg-settings', args: ['get', 'default-web-browser'] }) || ler({ arquivo: 'xdg-mime', args: ['query', 'default', 'x-scheme-handler/http'] });
  if (c.sistema === 'mac') return ler(jxa("ObjC.import('AppKit'); function run() { const u = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('http://127.0.0.1')); return u.isNil() ? '' : ObjC.unwrap($.NSBundle.bundleWithURL(u).bundleIdentifier) || ''; }"));
  if (c.sistema !== 'windows') return '';
  const m = /REG_SZ\s+(\S+)/.exec(await ler({ arquivo: 'reg.exe', args: ['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', '/v', 'ProgId'] }));
  return m ? m[1] : '';
}

/** Os jeitos de abrir a janela, na ordem: [{ nome, arquivo, args(url), argv0? }]. `existe` e `achar` são trocáveis nos testes. */
async function jeitos(c, { existe = fs.existsSync, achar = (nome, pastas) => (pastas ? acharComando(nome, { env: c.env, plataforma: c.plataforma, pastas }) : c.achar(nome)), casa = require('../config').pastaDoUsuario() } = {}) {
  const dele = await padrao(c);
  const lista = [...NAVEGADORES].sort((a, b) => b.padrao.test(dele) - a.padrao.test(dele));
  const args = (url) => [`--app=${url}`];
  const daCaixa = c.sistema === 'linux' ? dele.replace(/\.desktop$/, '') : '';
  const jeito = (n) => {
    if (c.sistema === 'mac') {
      const onde = ['/Applications', path.posix.join(casa, 'Applications')].map((d) => `${d}/${n.mac}.app`).find(existe);
      return onde && { arquivo: 'open', args: (url) => ['-na', onde, '--args', ...args(url)] };
    }
    if (c.sistema === 'windows') {
      const [exe, ...dentro] = n.windows;
      const e = c.env;
      const pastas = [e.ProgramFiles || e.PROGRAMFILES, e['ProgramFiles(x86)'] || e['PROGRAMFILES(X86)'], e.LOCALAPPDATA].filter((d) => typeof d === 'string' && path.win32.isAbsolute(d)).map((d) => path.win32.join(d, ...dentro));
      // só nestas pastas: "chrome.exe" no PATH pode ser o do Chromium, ou outro
      const arquivo = achar(exe, pastas);
      return arquivo && pastas.some((d) => path.win32.dirname(arquivo).toLowerCase() === d.toLowerCase()) && { arquivo, args };
    }
    const nome = n.linux.find((x) => achar(x));
    return nome && { arquivo: achar(nome), args, argv0: nome }; // o Snap escolhe o programa pelo nome com que foi chamado
  };
  // o navegador instalado pelo sistema pode usar este mesmo nome: só é do Flatpak se o Flatpak o conhece
  const doFlatpak = DO_FLATPAK.test(daCaixa) && achar('flatpak') && (await c.rodar({ arquivo: 'flatpak', args: ['info', daCaixa] }, { prazoMs: 8000 })).ok;
  return [
    ...(doFlatpak ? [{ nome: 'o navegador do Flatpak', arquivo: achar('flatpak'), args: (url) => ['run', daCaixa, ...args(url)] }] : []),
    ...lista.map((n) => ({ nome: n.nome, ...jeito(n) })).filter((j) => j.arquivo),
  ];
}

/**
 * Abre o navegador, que segue vivo sem nós. Devolve { falhou, saiu }, que mudam sozinhos: `falhou`, se ele não abriu ou saiu
 * com erro; `saiu`, se terminou bem (já estava aberto: ele entrega o pedido e sai).
 */
function soltar(c, { arquivo, args, argv0 }, { prazoMs, spawnFn = spawn } = {}) {
  const r = { falhou: false, saiu: false };
  if (c.sistema === 'mac') { // o "open" responde quando o aplicativo abriu; se ele demora, o aplicativo continua abrindo
    c.rodar({ arquivo, args }, { prazoMs }).then((x) => { if (x.ok) r.saiu = true; else if (x.motivo !== 'prazo') r.falhou = true; });
    return r;
  }
  try {
    const filho = spawnFn(arquivo, args, { detached: true, stdio: 'ignore', env: c.env, cwd: c.cwd, ...(argv0 && process.platform !== 'win32' ? { argv0 } : {}) });
    filho.on('error', () => { r.falhou = true; });
    filho.on('exit', (codigo) => { if (codigo === 0) r.saiu = true; else r.falhou = true; });
    filho.unref();
  } catch { r.falhou = true; }
  return r;
}

/** A página chegou? Com `chegou` null (um site mais antigo não sabe dizer), basta o navegador não sair logo com erro. */
async function esperarChegar(chegou, navegador, { esperaMs = ESPERA_MS, prazoMs }) {
  const inicio = Date.now();
  for (let falhou = false; ;) {
    if (chegou && await chegou()) return true;
    if (falhou) return false;
    const passou = Date.now() - inicio;
    if (!chegou && !navegador.falhou && (navegador.saiu || passou >= esperaMs)) return true;
    if (passou >= prazoMs) return false;
    falhou = navegador.falhou; // e mais uma olhada: ele pode ter entregado o pedido antes de sair
    await dormir(passou < 3000 ? 100 : 400);
  }
}

/**
 * Abre a página na janela do primeiro navegador que der certo. `endereco()` dá { url, chegou } para cada tentativa: cada
 * endereço vale uma vez (src/siteComando.js, enderecoParaAbrir). Devolve { janela: 'Google Chrome' }, { aba: true } (numa aba
 * do navegador padrão) ou null (nada abriu).
 */
async function abrirJanela(c, endereco, o = {}) {
  const prazoMs = o.prazoMs || chegarMs(c);
  for (const j of c.sistema === 'termux' ? [] : await jeitos(c, o)) {
    const { url, chegou } = await endereco();
    if (await esperarChegar(chegou, soltar(c, { ...j, args: j.args(url) }, { ...o, prazoMs }), { ...o, prazoMs })) return { janela: j.nome };
  }
  const { url } = await endereco();
  return await (o.abrir || ((u) => require('../abrir').abrir(u, { c })))(url) ? { aba: true } : null;
}

module.exports = { abrirJanela, jeitos, padrao, soltar, NAVEGADORES };
