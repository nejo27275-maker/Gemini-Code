'use strict';
// src/webCommands.js (v0.73.0) — "gemini-code webapp": a versão web do gemini-code, para qualquer navegador (sem Termux).
//   gemini-code webapp [--porta 8090] [--sem-abrir]   serve neste aparelho (só 127.0.0.1) e abre no navegador
//   gemini-code webapp exportar PASTA                 a pasta pronta para publicar de graça (GitHub Pages, Netlify, Cloudflare)
// O app não tem servidor: a conversa vai do navegador direto para o Gemini, com a chave da própria pessoa (a aba
// "Chave": cifrada no aparelho, nunca mostrada de volta). Nada do celular (arquivos, comandos, adb) existe nele.
const fs = require('fs');
const path = require('path');
const http = require('http');

const L = (nivel, texto) => ({ nivel, texto });
const PUBLICO_WEB = path.join(__dirname, 'web', 'publico');
const PUBLICO_SITE = path.join(__dirname, 'site', 'publico');
const VERSAO = require('../package.json').version;

// a mesma CSP da meta do index.html (aqui também como cabeçalho, mais frame-ancestors, que a meta não aceita)
const CSP_APP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; connect-src https://generativelanguage.googleapis.com; frame-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const CSP_PREVIA = "default-src 'none'; script-src 'self' 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src https: data: blob:; font-src https: data:; media-src https: data: blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";

const MANIFESTO = {
  name: 'Gemini Code Web', short_name: 'Gemini Web', description: 'Conversa com o Gemini e criador de sites, com a sua própria chave (fica só no aparelho).',
  lang: 'pt-BR', start_url: './', scope: './', display: 'standalone', background_color: '#0e1226', theme_color: '#0e1226',
  icons: [
    { src: 'icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icone-mascara-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
const ARQUIVOS_DO_APP = ['index.html', 'web.js', 'web.css', 'web-nucleo.js', 'previa.html', 'previa.js', 'seguranca-nucleo.js', 'comum.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'icone-mascara-512.png'];
const SW = () => `/* sw.js — o Gemini Code Web abre sem internet (a conversa precisa de rede). Só os arquivos do próprio app; o Gemini
 * (outro endereço) nunca passa por aqui. A rede primeiro: uma versão nova aparece assim que publicada. */
'use strict';
const CACHE = 'gemini-code-web-${VERSAO}';
const ARQUIVOS = ['./', ${ARQUIVOS_DO_APP.map((a) => `'${a}'`).join(', ')}];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
`;
const LEIA_ME = `Gemini Code Web (v${VERSAO}) — a versão do gemini-code para qualquer navegador

O que tem: a conversa com o Gemini (com o modo Ultra), o criador de sites (com a prévia e o download) e a aba da
chave. Não tem as ferramentas do celular (arquivos, comandos, TV, Google): isso é só no gemini-code do Termux.

A chave: cada pessoa põe a SUA chave do Gemini (grátis em aistudio.google.com/apikey) na aba "Chave". Ela fica
cifrada só no navegador de quem usa e não aparece mais na tela, nem para o dono. Quem publica este app não vê a
chave de ninguém: o app não tem servidor, e a conversa vai do navegador direto para o Google.

Publicar de graça (precisa de um endereço https):
  - Netlify Drop: abra app.netlify.com/drop e arraste esta pasta.
  - GitHub Pages: crie um repositório, envie os arquivos desta pasta e ligue o Pages (Settings > Pages).
  - Cloudflare Pages: crie um projeto e envie esta pasta.
Depois, no celular: abra o endereço e use "Instalar app" (Android) ou "Adicionar à Tela de Início" (iPhone).

Testar no próprio aparelho: gemini-code webapp (abre em http://127.0.0.1).
`;

/** Os arquivos do app (nome -> conteúdo). */
function arquivosDaWeb() {
  const ler = (pasta, n) => fs.readFileSync(path.join(pasta, n));
  const { icone } = require('./site/icones');
  const html = ler(PUBLICO_WEB, 'index.html').toString('utf8');
  if (!html.includes('http-equiv="Content-Security-Policy"')) throw new Error('o index.html da versão web perdeu a CSP');
  return {
    'index.html': html,
    'web.js': ler(PUBLICO_WEB, 'web.js'), 'web.css': ler(PUBLICO_WEB, 'web.css'), 'web-nucleo.js': ler(PUBLICO_WEB, 'web-nucleo.js'),
    'previa.html': ler(PUBLICO_WEB, 'previa.html'), 'previa.js': ler(PUBLICO_WEB, 'previa.js'),
    'seguranca-nucleo.js': ler(PUBLICO_SITE, 'seguranca-nucleo.js'), 'comum.js': ler(PUBLICO_SITE, 'comum.js'),
    'manifest.webmanifest': `${JSON.stringify(MANIFESTO, null, 2)}\n`, 'sw.js': SW(),
    'icone-192.png': icone(192), 'icone-512.png': icone(512), 'icone-mascara-512.png': icone(512, { mascaravel: true }),
  };
}

/** Grava o app em `pasta` (nova ou vazia), mais o LEIA-ME. @returns {string[]} os arquivos */
function exportar(pasta) {
  const destino = path.resolve(String(pasta || ''));
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  if (!pasta) throw new Error('diga a pasta nova: gemini-code webapp exportar ./gemini-web');
  const { HOME_DIR } = require('./config');
  const dentroDaConfig = destino === path.resolve(HOME_DIR) || destino.startsWith(path.resolve(HOME_DIR) + path.sep);
  if (dentroDaConfig || isProtected(destino) || isSecret(destino)) throw new Error('essa pasta é protegida do gemini-code (a pasta da configuração): escolha outra');
  if (fs.existsSync(destino)) {
    const st = fs.lstatSync(destino);
    if (!st.isDirectory() || st.isSymbolicLink()) throw new Error(`${pasta} já existe e não é uma pasta`);
    if (fs.readdirSync(destino).length) throw new Error(`${pasta} não está vazia: escolha uma pasta nova`);
  }
  fs.mkdirSync(destino, { recursive: true });
  const arquivos = { ...arquivosDaWeb(), 'LEIA-ME.txt': LEIA_ME };
  for (const [nome, conteudo] of Object.entries(arquivos)) fs.writeFileSync(path.join(destino, nome), conteudo, { flag: 'wx' });
  return Object.keys(arquivos);
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
/**
 * O servidor deste aparelho: só 127.0.0.1, só GET/HEAD, só os arquivos do app (da memória), o Host conferido
 * (DNS rebinding) e os cabeçalhos de segurança (a CSP do app; a da prévia, que deixa o site rodar isolado).
 */
function criarServidor() {
  const arquivos = arquivosDaWeb();
  return http.createServer((req, res) => {
    const porta = req.socket.localPort;
    const host = String(req.headers.host || '');
    if (host !== `127.0.0.1:${porta}` && host !== `localhost:${porta}`) { res.writeHead(421, { 'content-type': 'text/plain; charset=utf-8' }); res.end('endereço errado'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); res.end(); return; }
    let nome;
    try { nome = decodeURIComponent(new URL(req.url, `http://${host}`).pathname).replace(/^\/+/, '') || 'index.html'; } catch { res.writeHead(400); res.end(); return; }
    if (!Object.prototype.hasOwnProperty.call(arquivos, nome)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('não encontrado'); return; }
    const corpo = Buffer.from(arquivos[nome]);
    const cab = {
      'content-type': TIPOS[path.extname(nome)] || 'application/octet-stream', 'content-length': corpo.length,
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache',
      'cross-origin-resource-policy': 'same-origin',
    };
    if (nome === 'index.html') Object.assign(cab, { 'content-security-policy': CSP_APP, 'cross-origin-opener-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' });
    if (nome === 'previa.html') cab['content-security-policy'] = CSP_PREVIA;
    // a prévia roda numa origem opaca (sandbox sem allow-same-origin): o script dela é "de outra origem" para o navegador
    if (nome === 'previa.js') cab['cross-origin-resource-policy'] = 'cross-origin';
    res.writeHead(200, cab);
    res.end(req.method === 'HEAD' ? undefined : corpo);
  });
}

const AJUDA = [
  'Gemini Code Web — a versão para qualquer navegador (sem Termux): conversa com o Gemini (com o modo Ultra) e criador de sites.',
  '  gemini-code webapp [--porta 8090] [--sem-abrir]   serve neste aparelho (http://127.0.0.1) e abre no navegador',
  '  gemini-code webapp exportar PASTA                 a pasta pronta para publicar de graça (Netlify Drop, GitHub Pages, Cloudflare Pages)',
  '  A chave do Gemini vai na aba "Chave": fica cifrada só no navegador e não aparece mais, nem para você.',
];

/**
 * @returns {Promise<{ linhas, codigo, servir? }>} `servir`: { porta, abrir } — o bin sobe o servidor e espera o Ctrl+C
 */
async function executar(args, deps = {}) {
  const [sub, ...resto] = args;
  const ok = (...linhas) => ({ linhas, codigo: 0 });
  const falha = (texto) => ({ linhas: [L('erro', texto)], codigo: 1 });
  if (['ajuda', 'help', '--help'].includes(sub)) return ok(...AJUDA.map((t) => L('texto', t)));
  if (sub === 'exportar') {
    try {
      const pasta = resto[0];
      const feitos = (deps.exportar || exportar)(pasta);
      return ok(
        L('ok', `Gemini Code Web em ${path.resolve(pasta)}: ${feitos.length} arquivos.`),
        L('texto', 'Publique de graça: arraste a pasta em app.netlify.com/drop (ou GitHub Pages / Cloudflare Pages). Veja o LEIA-ME.txt.'),
        L('dim', 'Cada pessoa põe a própria chave do Gemini na aba "Chave": quem publica não vê a chave de ninguém.'),
      );
    } catch (e) {
      return falha(e.message);
    }
  }
  const flags = { _: [] };
  for (let i = 0; i < [sub, ...resto].length; i++) {
    const a = [sub, ...resto][i];
    if (a === undefined) continue;
    if (a === '--sem-abrir') flags.semAbrir = true;
    else if (a === '--porta') flags.porta = [sub, ...resto][++i];
    else if (a !== 'servir') return falha(`não conheço "webapp ${a}". Veja: gemini-code webapp ajuda`);
  }
  const porta = flags.porta === undefined ? 8090 : Number(flags.porta);
  if (!Number.isInteger(porta) || porta < 0 || porta > 65535) return falha('porta inválida (use um número de 1 a 65535).');
  return { linhas: [], codigo: 0, servir: { porta, abrir: !flags.semAbrir } };
}

module.exports = { AJUDA, CSP_APP, CSP_PREVIA, MANIFESTO, ARQUIVOS_DO_APP, arquivosDaWeb, exportar, criarServidor, executar };
