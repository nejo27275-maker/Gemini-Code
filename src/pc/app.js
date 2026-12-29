// src/pc/app.js (v0.107.0) — o Gemini Code como um programa do computador: o que cada ícone roda (src/pc/atalhos.js).
//  - "gemini-code app abrir": com o site já ligado, só abre a janela. Senão, liga o site num segundo processo, sem terminal,
//    que continua depois deste e se desliga sozinho quando não há nenhuma página aberta (src/siteComando.js, siteDoComputador);
//  - "gemini-code app desligar": desliga na hora;
//  - ele trabalha na pasta GeminiCode da pessoa, ou na que ela escolher ("app atalho --pasta");
//  - um ícone abre com um PATH mais curto que o do terminal: o do terminal em que os ícones foram criados fica anotado, para a
//    IA achar os mesmos programas (git, npm, ffmpeg) dos dois jeitos.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const { APP_DIR, pastaDoUsuario } = require('../config');

const BIN = path.join(__dirname, '..', '..', 'bin', 'gemini-code.js');
const PRAZO_LIGAR_MS = 60000;
const registro = () => path.join(APP_DIR, 'app.json');
const pastaPadrao = () => path.join(pastaDoUsuario(), 'GeminiCode');

/** O que ficou anotado ao criar os ícones: { path, pasta, aoLigar } (textos; '' se não há). `aoLigar`: src/pc/aoLigar.js, no Windows. */
function anotado() {
  let d = null;
  try { const st = fs.lstatSync(registro()); if (st.isFile() && st.size < 65536) d = JSON.parse(fs.readFileSync(registro(), 'utf8')); } catch { /* sem ícones ainda */ }
  const texto = (v) => (typeof v === 'string' && !v.includes('\0') ? v : '');
  return { path: texto(d && d.path), pasta: texto(d && d.pasta), aoLigar: texto(d && d.aoLigar) };
}
function anotar({ env = process.env, plataforma = process.platform, ...novo } = {}) {
  const { delimiter } = plataforma === 'win32' ? path.win32 : path.posix;
  require('../jsonStore').escreverJson(registro(), { ...anotado(), ...novo, path: require('../programas').pastasDoPath({ env, plataforma }).join(delimiter) }, { mode: 0o600 });
}

/**
 * O ambiente do site aberto por um ícone: as pastas do PATH do terminal, e as de agora que não estiverem nelas.
 * GEMINI_CODE_APP: não há terminal (src/pc/comum.js, quemLigar).
 */
function ambiente({ env = process.env, plataforma = process.platform, lido = anotado().path } = {}) {
  const { pastasDoPath } = require('../programas');
  const { delimiter } = plataforma === 'win32' ? path.win32 : path.posix;
  const nome = Object.keys(env).find((k) => (plataforma === 'win32' ? /^path$/i : /^PATH$/).test(k)) || 'PATH';
  const pastas = [...pastasDoPath({ plataforma, env: { PATH: lido } }).filter((d) => fs.existsSync(d)), ...pastasDoPath({ plataforma, env: { PATH: env[nome] } })];
  return { ...env, [nome]: [...new Set(pastas)].join(delimiter), GEMINI_CODE_APP: '1' };
}

/** A pasta de trabalho, criada se faltar. Nunca uma do próprio gemini-code. */
function prepararPasta(pasta) {
  const p = path.resolve(pasta);
  if (require('../tools/protectedPaths').isProtected(p) || p === path.dirname(APP_DIR)) throw new Error(`a pasta ${p} é do próprio Gemini Code: escolha outra.`);
  try { fs.mkdirSync(p, { recursive: true }); } catch (e) { if (e.code !== 'EEXIST') throw new Error(`não consegui criar a pasta ${p} (${e.code}).`, { cause: e }); }
  if (!fs.statSync(p).isDirectory()) throw new Error(`${p} não é uma pasta.`);
  return p;
}

/** Liga o site no segundo processo. Resolve quando ele já atende; rejeita com o motivo. */
function ligarSite({ pasta, env = ambiente(), prazoMs = PRAZO_LIGAR_MS, spawnFn = spawn } = {}) {
  return new Promise((resolve, reject) => {
    const filho = spawnFn(process.execPath, [BIN, 'site', '--sem-terminal'], { cwd: pasta, env, detached: true, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    const fim = (erro) => {
      clearTimeout(relogio);
      filho.removeAllListeners();
      filho.on('error', () => { /* já respondemos */ });
      if (filho.connected) filho.disconnect();
      filho.unref();
      if (erro) reject(new Error(erro)); else resolve();
    };
    const relogio = setTimeout(() => {
      require('../arvoreDeProcessos').encerrarFilho(filho, 'SIGKILL');
      fim(`o Gemini Code não ligou em ${Math.round(prazoMs / 1000)} segundos.`);
    }, prazoMs);
    filho.on('message', (m) => fim(m && typeof m.erro === 'string' ? m.erro : ''));
    filho.on('error', (e) => fim(`não consegui ligar o Gemini Code (${e.code || e.message}).`));
    filho.on('exit', (codigo) => fim(`o Gemini Code não ligou (código ${codigo}). Num terminal, o motivo aparece: gemini-code site --abrir`));
  });
}

/**
 * O segundo processo ("gemini-code site --sem-terminal"): liga o site, conta ao primeiro como foi e fica atendendo.
 * `aoDesligar`: como este processo termina quando ninguém mais usa o site.
 */
async function servir({ aoDesligar, S = require('../siteComando'), canal = process, sair = (codigo) => process.exit(codigo) } = {}) {
  const r = await S.siteDoComputador({ deps: { aoDesligar } });
  if (canal.send) await new Promise((ok) => { canal.send(r.codigo ? { erro: r.erro } : { ligou: true }, () => ok()); });
  else if (r.codigo) console.error(`Erro: ${r.erro}`);
  if (canal.connected) canal.disconnect();
  if (!r.servidor) sair(r.codigo);
}

/** O site que está ligado agora, ou null. */
async function ligado({ S = require('../siteComando'), site = require('../site/servidor') } = {}) {
  const a = S.siteAnotado();
  return a && await site.ehOSite(a.porta).catch(() => false) ? a : null;
}

/** O título da janela é o desta página? O começo muda (o nome da conversa, o tempo do foco no estudo). */
function tituloServe(pagina, titulo) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'publico', pagina === '/' ? 'index.html' : `${pagina.slice(1)}.html`), 'utf8');
  const fim = /<title>.* — (.*)<\/title>/.exec(html)[1];
  return [fim, ...(pagina === '/chat' ? ['Gemini Code'] : [])].some((x) => titulo.endsWith(` — ${x}`)) || (pagina === '/bichinho' && titulo.endsWith(' (bichinho)'));
}
/**
 * Clicar no ícone com a janela já aberta: ela vem para a frente, em vez de abrir outra igual. No Mac e em alguns ambientes
 * Wayland não dá para ver as janelas (ou o sistema pede uma permissão para isso): lá, abre mais uma.
 */
async function trazer(c, a, pagina) {
  if (c.sistema !== 'windows' && c.sistema !== 'linux') return false;
  if (!(await require('../siteComando').pedirAoSite(a, '/api/aberta', { pagina })).corpo.aberta) return false;
  try {
    const j = (await c.fazer('janelas')).find((x) => /chrom|edge|brave|vivaldi/i.test(x.app) && tituloServe(pagina, x.titulo));
    if (j) await c.fazer('focar', j.id);
    return Boolean(j);
  } catch { return false; }
}

/**
 * Abre uma página numa janela, ligando o site se preciso. Devolve { ligou } com `janela` (o navegador), `aba` ou `trouxe` (já
 * estava aberta).
 * @param {{ pagina?: string, pasta?: string, c?: object, deps?: object }} [o] `c`: de computador.preparado(); `pasta`: só vale
 * se o site ainda não está ligado
 */
async function abrirApp({ pagina = '/chat', pasta, c = require('../computador').preparado(), deps = {} } = {}) {
  const S = require('../siteComando');
  const ver = deps.ligado || ligado;
  let a = await ver();
  const ligou = !a;
  if (ligou) {
    await (deps.ligarSite || ligarSite)({ pasta: prepararPasta(pasta || anotado().pasta || pastaPadrao()) });
    a = await ver();
    if (!a) throw new Error('o Gemini Code ligou, mas não respondeu. Tente de novo.');
  } else if (await (deps.trazer || trazer)(c, a, pagina)) return { ligou, trouxe: true };
  const endereco = async () => { const url = await (deps.enderecoParaAbrir || S.enderecoParaAbrir)({ porta: a.porta, token: a.token, pagina }); return { url, chegou: S.jaChegou(a, url) }; };
  const r = await (deps.abrirJanela || require('./janela').abrirJanela)(c, endereco);
  if (!r) {
    if (ligou) await S.desligarSite(a); // sem janela, ninguém saberia que ele está ligado
    throw new Error('não consegui abrir o navegador. Instale o Chrome ou o Edge, ou abra num terminal: gemini-code site');
  }
  return { ligou, ...r };
}

/** Desliga o site ligado por um ícone. Devolve false se não havia nenhum; lança se ele não pode desligar agora. */
async function desligarApp({ deps = {} } = {}) {
  const a = await (deps.ligado || ligado)();
  if (!a) return false;
  const porque = await require('../siteComando').desligarSite(a);
  if (porque) throw new Error(porque);
  return true;
}

module.exports = { abrirApp, desligarApp, trazer, tituloServe, ligarSite, servir, ligado, ambiente, anotado, anotar, prepararPasta, pastaPadrao, BIN };
