'use strict';
// src/appWeb.js (v0.107.0) — as páginas que vão dentro do app do Android (app/android): as mesmas da versão web
// (src/webCommands.js: o chat com as conversas e os modos, a voz, a voz ao vivo, o estudo, o xadrez, a música, o treino,
// o design, a Bíblia, o Meu dia, as automações, o editor de vídeo, o criador de sites, as chaves e os ajustes), mais a ponte com o Android (app-ponte.js) antes de
// todos os scripts de cada página e a página que responde o widget (widget.html). Quem usa: app/android/gerar-web.js.
const fs = require('fs');
const path = require('path');
const W = require('./webCommands');

const PUBLICO_WEB = path.join(__dirname, 'web', 'publico');
const PUBLICO_SITE = path.join(__dirname, 'site', 'publico');
const PONTE = 'app-ponte.js';
// o app não usa o service worker (as páginas já estão nele), o manifesto (é um app de verdade) nem a página de endereço errado
const SO_DO_NAVEGADOR = Object.freeze(['404.html', 'sw.js', 'receber-sw.js', 'manifest.webmanifest']);
const TIPOS = Object.freeze({
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
});
const MARCA_INDICE = '@gemini-code-paginas 1';
// no app, as mesmas frases dizem "app" onde a versão web diz "navegador" ou "versão web" (as da pessoa e as que a IA
// lê). A ordem conta: a mais comprida antes da que está dentro dela.
const TROCAS = Object.freeze([
  ['Esta é a versão web do Gemini Code (no navegador)', 'Este é o app do Gemini Code para Android'],
  ['neste navegador', 'neste app'],
  ['deste navegador', 'deste app'],
  ['quem abrir este navegador', 'quem abrir este app'],
  ['quem pegar este navegador', 'quem pegar este app'],
  ['os dados do navegador', 'os dados do app'],
  ['Na versão web, ', 'Aqui, '],
  ['na versão web, ', 'aqui, '],
  ['aqui, no navegador', 'aqui, no app'],
  ['aqui no navegador', 'aqui no app'],
  ['direto do seu navegador', 'direto do seu celular'],
  ['O navegador vai pedir', 'O Android vai pedir'],
  ['Ligue este site', 'Ligue este app'],
  ['Na versão web', 'No app'],
  ['na versão web', 'no app'],
  ['da versão web', 'do app'],
  ['a versão web', 'o app'],
  ['Versão web', 'App'],
]);

const ler = (pasta, nome) => fs.readFileSync(path.join(pasta, nome), 'utf8');

/** A página com a ponte antes do primeiro script (o web-inicio.js, que roda antes do desenho, não a usa). */
function comPonte(nome, html) {
  const i = html.search(/<script(?! id="gc-inicio")/);
  if (i < 0) throw new Error(`app: ${nome} não tem script`);
  if (html.includes(`/${PONTE}`)) throw new Error(`app: ${nome} já carrega a ponte`);
  return `${html.slice(0, i)}<script src="/${PONTE}"></script>\n${html.slice(i)}`;
}

const comoApp = (texto) => TROCAS.reduce((t, [de, para]) => t.split(de).join(para), texto);

/** Os arquivos do app (nome -> conteúdo). A prévia do criador de sites fica sem a ponte: ela roda código da IA. */
function arquivosDoApp() {
  const arquivos = {};
  for (const [nome, conteudo] of Object.entries(W.arquivosDaWeb())) {
    if (SO_DO_NAVEGADOR.includes(nome)) continue;
    const texto = /\.(?:html|js)$/.test(nome) ? comoApp(conteudo.toString()) : conteudo;
    const pagina = nome.endsWith('.html') && nome !== 'previa.html';
    arquivos[nome] = pagina ? comPonte(nome, texto) : texto;
  }
  arquivos[PONTE] = ler(PUBLICO_SITE, PONTE);
  arquivos['widget-nucleo.js'] = ler(PUBLICO_SITE, 'widget-nucleo.js');
  arquivos['widget-motor.js'] = ler(PUBLICO_WEB, 'widget-motor.js');
  arquivos['widget.html'] = comPonte('widget.html', W.todosDeUmaVez(W.paginaWeb('widget.html', ler(PUBLICO_WEB, 'widget.html'))));
  return arquivos;
}

/**
 * O índice que o app lê: uma linha por endereço, com os campos separados por tabulação —
 *   endereço  arquivo  tipo  Cabeçalho: valor ...
 * "/chat" é o chat.html, como na versão publicada. A última linha é "fim": sem ela, o app não usa o pacote.
 */
function indice(arquivos) {
  const linhas = [`${MARCA_INDICE}\t${W.VERSAO}`];
  for (const nome of Object.keys(arquivos).sort()) {
    const tipo = TIPOS[path.extname(nome)];
    if (!tipo) throw new Error(`app: não sei o tipo de ${nome}`);
    const cab = { ...W.cabecalhosDe(nome) };
    delete cab['cache-control']; // quem serve é o próprio app
    const campos = [nome, tipo, ...Object.entries(cab).map(([k, v]) => `${k}: ${v}`)];
    if (campos.some((c) => /[\t\n\r]/.test(c))) throw new Error(`app: um cabeçalho de ${nome} tem quebra de linha`);
    const enderecos = nome === 'index.html' ? ['/'] : [`/${nome.replace(/\.html$/, '')}`];
    for (const e of enderecos) linhas.push([e, ...campos].join('\t'));
  }
  linhas.push('fim');
  return `${linhas.join('\n')}\n`;
}

/** Grava as páginas e o índice numa pasta nova ou vazia. @returns {string[]} os arquivos */
function gravar(pasta) {
  const destino = path.resolve(pasta);
  if (fs.existsSync(destino) && fs.readdirSync(destino).length) throw new Error(`${pasta} não está vazia`);
  fs.mkdirSync(destino, { recursive: true });
  const arquivos = arquivosDoApp();
  for (const [nome, conteudo] of Object.entries(arquivos)) fs.writeFileSync(path.join(destino, nome), conteudo, { flag: 'wx' });
  fs.writeFileSync(path.join(destino, 'indice.txt'), indice(arquivos), { flag: 'wx' });
  return Object.keys(arquivos);
}

module.exports = { arquivosDoApp, indice, gravar, comPonte, MARCA_INDICE, SO_DO_NAVEGADOR, TROCAS };
