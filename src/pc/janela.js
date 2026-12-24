// src/pc/janela.js (v0.107.0) — abre uma página do Gemini Code numa janela só dela, sem abas nem barra de endereço: o modo
// "aplicativo" do Chrome, do Edge, do Brave, do Chromium e do Vivaldi. É o navegador da pessoa, com o perfil dela: o que as
// páginas guardam (os cartões de estudo, o xadrez, o bichinho) mora no navegador, e noutro pareceria ter sumido. Por isso o
// navegador padrão vem antes, se for um destes. Sem nenhum deles, a página abre numa aba do navegador padrão.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { jxa, acharComando } = require('./sistema');

const ESPERA_MS = 1200;
// na primeira vez de um navegador novo, o Mac o confere antes de abrir ("Verificando..."): desistir antes abria também o Safari
const ESPERA_DO_MAC_MS = 90000;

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

/** Os jeitos de abrir a janela, na ordem: [{ nome, arquivo, args, argv0? }]. `existe` e `achar` são trocáveis nos testes. */
async function jeitos(c, url, { existe = fs.existsSync, achar = (nome, pastas) => (pastas ? acharComando(nome, { env: c.env, plataforma: c.plataforma, pastas }) : c.achar(nome)), casa = require('../config').pastaDoUsuario() } = {}) {
  const dele = await padrao(c);
  const lista = [...NAVEGADORES].sort((a, b) => b.padrao.test(dele) - a.padrao.test(dele));
  const app = `--app=${url}`;
  const daCaixa = c.sistema === 'linux' ? dele.replace(/\.desktop$/, '') : '';
  const jeito = (n) => {
    if (c.sistema === 'mac') {
      const onde = ['/Applications', path.posix.join(casa, 'Applications')].map((d) => `${d}/${n.mac}.app`).find(existe);
      return onde && { arquivo: 'open', args: ['-na', onde, '--args', app], espera: true };
    }
    if (c.sistema === 'windows') {
      const [exe, ...dentro] = n.windows;
      const e = c.env;
      const pastas = [e.ProgramFiles || e.PROGRAMFILES, e['ProgramFiles(x86)'] || e['PROGRAMFILES(X86)'], e.LOCALAPPDATA].filter((d) => typeof d === 'string' && path.win32.isAbsolute(d)).map((d) => path.win32.join(d, ...dentro));
      // só nestas pastas: "chrome.exe" no PATH pode ser o do Chromium, ou outro
      const arquivo = achar(exe, pastas);
      return arquivo && pastas.some((d) => path.win32.dirname(arquivo).toLowerCase() === d.toLowerCase()) && { arquivo, args: [app] };
    }
    const nome = n.linux.find((x) => achar(x));
    return nome && { arquivo: achar(nome), args: [app], argv0: nome }; // o Snap escolhe o programa pelo nome com que foi chamado
  };
  return [
    ...(DO_FLATPAK.test(daCaixa) && achar('flatpak') ? [{ nome: 'o navegador do Flatpak', arquivo: achar('flatpak'), args: ['run', daCaixa, app] }] : []),
    ...lista.map((n) => ({ nome: n.nome, ...jeito(n) })).filter((j) => j.arquivo),
  ];
}

/** Abre um programa que segue vivo sem nós. false: não abriu, ou saiu logo com erro. */
function soltar({ arquivo, args, argv0 }, { env, cwd, esperaMs = ESPERA_MS, spawnFn = spawn } = {}) {
  return new Promise((resolve) => {
    let filho;
    try { filho = spawnFn(arquivo, args, { detached: true, stdio: 'ignore', env, cwd, ...(argv0 && process.platform !== 'win32' ? { argv0 } : {}) }); } catch { resolve(false); return; }
    const relogio = setTimeout(() => resolve(true), esperaMs); // o próprio navegador, que ainda não estava aberto
    filho.on('error', () => { clearTimeout(relogio); resolve(false); });
    filho.on('exit', (codigo) => { clearTimeout(relogio); resolve(codigo === 0); }); // já aberto: ele recebe o pedido e este sai
    filho.unref();
  });
}

/** Abre `url`. Devolve { janela: 'Google Chrome' }, { aba: true } (numa aba do navegador padrão) ou null (nada abriu). */
async function abrirJanela(c, url, o = {}) {
  for (const j of c.sistema === 'termux' ? [] : await jeitos(c, url, o)) {
    const abriu = j.espera ? (await c.rodar({ arquivo: j.arquivo, args: j.args }, { prazoMs: ESPERA_DO_MAC_MS })).ok : await soltar(j, { env: c.env, cwd: c.cwd, ...o });
    if (abriu) return { janela: j.nome };
  }
  return await (o.abrir || ((u) => require('../abrir').abrir(u, { c })))(url) ? { aba: true } : null;
}

module.exports = { abrirJanela, jeitos, padrao, soltar, NAVEGADORES };
