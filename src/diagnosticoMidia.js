// src/diagnosticoMidia.js (v0.54.0) — o ffmpeg, o ImageMagick e o app Termux:API abrem de verdade?
// "Está instalado" não basta: depois de um "pkg install" com o Termux desatualizado, o ffmpeg existe e não abre (falta
// uma biblioteca). Aqui cada um é chamado com "-version" (e o Termux:API com um comando que não pede permissão) e o
// resultado vira um aviso em português, com o conserto. Usado pelo "doctor", pelo "site" ao abrir e pelo "atualizar".
'use strict';

const { spawn } = require('child_process');
const { dicaDeBiblioteca, ehTermux } = require('./bibliotecaQuebrada');

const PRAZO_VERSAO_MS = 8000;
const PRAZO_TERMUX_MS = 4000;

/** Roda um programa com prazo, sem deixar nada para trás, e devolve o que saiu (nunca rejeita). */
function rodarComPrazo(arquivo, args, { prazoMs, spawnFn = spawn } = {}) {
  return new Promise((resolve) => {
    let filho;
    try { filho = spawnFn(arquivo, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { resolve({ abriu: false, saida: '', erro: String((e && e.message) || e) }); return; }
    let saida = '';
    let erro = '';
    let fim = false;
    let estourou = false;
    const terminar = (r) => { if (fim) return; fim = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => {
      estourou = true;
      if (process.platform !== 'win32') { try { require('./sandbox').matarDescendentes(filho.pid, 'SIGKILL'); } catch { /* sem /proc */ } }
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
      terminar({ abriu: true, codigo: null, saida, erro, prazo: true });
    }, prazoMs);
    filho.stdout.on('data', (d) => { if (saida.length < 65536) saida += d; });
    filho.stderr.on('data', (d) => { if (erro.length < 65536) erro += d; });
    filho.on('error', (e) => terminar({ abriu: false, saida, erro: String((e && e.message) || e) }));
    filho.on('close', (codigo) => { if (!estourou) terminar({ abriu: true, codigo, saida, erro }); });
  });
}

/**
 * Um programa de mídia: { encontrado, funciona, caminho, versao } ou { encontrado, funciona: false, erro, dica }.
 * @param {{ nome: string, caminho: string|null, args: string[], versao: RegExp }} p
 */
async function checarPrograma({ nome, caminho, args, versao }, { spawnFn, termux = ehTermux() } = {}) {
  if (!caminho) return { encontrado: false, funciona: false };
  const r = await rodarComPrazo(caminho, args, { prazoMs: PRAZO_VERSAO_MS, spawnFn });
  const texto = `${r.saida}\n${r.erro}`;
  const m = versao.exec(texto);
  if (r.abriu && r.codigo === 0 && m) return { encontrado: true, funciona: true, caminho, versao: m[1] };
  const dica = dicaDeBiblioteca(texto, { programa: nome, termux }).replace(/^ — /, '');
  const primeira = String(r.erro || r.saida || '').trim().split('\n')[0].slice(0, 300);
  return {
    encontrado: true, funciona: false, caminho,
    erro: r.prazo ? 'não respondeu a tempo' : primeira || `saiu com o código ${r.codigo}`,
    dica: dica || `${nome} está instalado, mas não abriu. ${termux ? 'Tente: pkg upgrade' : 'Tente reinstalar.'}`,
  };
}

/**
 * O app Termux:API responde? Só no Termux. O pacote ("pkg install termux-api") sem o app fica esperando para sempre:
 * por isso o prazo. O comando de teste (a bateria) não pede permissão nenhuma.
 * @returns {Promise<{ termux: boolean, pacote?: boolean, app?: boolean }>}
 */
async function checarTermuxApi({ spawnFn, termux = ehTermux(), achar } = {}) {
  if (!termux) return { termux: false };
  let programa;
  try {
    const sb = require('./sandbox');
    let extras = [];
    try { extras = require('./config').loadConfig().pastasGravaveis || []; } catch { /* sem config */ }
    // como o bwrap e o termux-speech-to-text: só um que o modelo não pode ter plantado
    programa = (achar || ((n) => sb.acharProgramaConfiavel(n, { proibidas: sb.areasDoModelo({ extras }) })))('termux-battery-status');
  } catch { programa = null; }
  if (!programa) return { termux: true, pacote: false, app: false };
  const r = await rodarComPrazo(programa, [], { prazoMs: PRAZO_TERMUX_MS, spawnFn });
  return { termux: true, pacote: true, app: Boolean(r.abriu && !r.prazo && r.codigo === 0 && /\{/.test(r.saida)) };
}

/** Tudo de uma vez (em paralelo). */
async function checarMidia({ spawnFn, termux = ehTermux(), ffmpeg, magick, achar } = {}) {
  const video = require('./video');
  const imagem = require('./imagem');
  const cFfmpeg = ffmpeg === undefined ? video.acharFfmpeg() : ffmpeg;
  const cMagick = magick === undefined ? imagem.acharMagick() : magick;
  const [f, m, t] = await Promise.all([
    checarPrograma({ nome: 'o ffmpeg', caminho: cFfmpeg, args: ['-hide_banner', '-version'], versao: /ffmpeg version (\S+)/ }, { spawnFn, termux }),
    checarPrograma({ nome: 'o ImageMagick', caminho: cMagick, args: ['-version'], versao: /Version: ImageMagick (\S+)/ }, { spawnFn, termux }),
    checarTermuxApi({ spawnFn, termux, achar }),
  ]);
  return { ffmpeg: f, imagemagick: m, termuxApi: t };
}

/** Só o que está quebrado, em português, com o conserto (nada quando está tudo certo ou só não instalado). */
function avisosDeMidia(estado) {
  const avisos = [];
  if (estado.ffmpeg.encontrado && !estado.ffmpeg.funciona) avisos.push(`O ffmpeg está instalado, mas não abre: editar vídeo não vai funcionar. ${estado.ffmpeg.dica}`);
  if (estado.imagemagick.encontrado && !estado.imagemagick.funciona) avisos.push(`O ImageMagick está instalado, mas não abre: editar foto e a prancheta em PNG não vão funcionar. ${estado.imagemagick.dica}`);
  const t = estado.termuxApi;
  if (t.termux && t.pacote && !t.app) {
    avisos.push('O app Termux:API não respondeu. Sem ele, o microfone pelo Termux, as notificações e o "copiar" não funcionam: instale o app Termux:API (da mesma loja de onde veio o Termux; o pacote sozinho não basta) e abra-o uma vez.');
  }
  return avisos;
}

module.exports = { checarMidia, checarPrograma, checarTermuxApi, avisosDeMidia, rodarComPrazo };
