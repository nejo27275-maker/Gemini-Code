/* sw.js (v0.59.0) — o site do gemini-code como app instalável (no Android: "Instalar app" ou "Adicionar à tela
 * inicial" no Chrome). Guarda as páginas e os arquivos delas para o app abrir mesmo com o gemini-code desligado: aí a
 * página mostra como ligar (abrir o Termux e rodar o comando). A API nunca passa por aqui (só GET das nossas páginas):
 * nada de conversa, chave ou design fica guardado no cache. Rede primeiro: a versão nova do gemini-code vale na hora. */
'use strict';
self.importScripts('/receber-sw.js'); // v0.115.0: o que outro app manda pelo "Compartilhar" (self.GeminiReceber)
const CACHE = 'gemini-code-0.116.0';
// v0.61.0: o xadrez abre e joga contra a máquina mesmo com o gemini-code desligado (o motor roda no navegador)
// v0.66.0: o modo treino também — o cronômetro e o apito funcionam no campo com o gemini-code desligado
// v0.67.0: e o estúdio de música (compor, tocar, copiar instrumento e ver um áudio rodam no navegador)
// v0.69.0: e a página "Meu dia" (sem o gemini-code ligado ela abre e diz como ligar; os dados vêm só da API)
// v0.86.0: e os efeitos sonoros do estúdio (feitos no navegador)
// v0.87.0: e o modo de estudo (cartões, quiz e o cronômetro de foco rodam no navegador; o tutor precisa do gemini-code)
// v0.89.0: o núcleo do Conselho (o chat confere o pedido com ele; o conselho em si precisa do gemini-code)
// v0.99.0: e o bichinho (ele vive no navegador: dar comida, brincar e o carinho funcionam sem o gemini-code; a conversa
// precisa dele)
// v0.100.0: a página Chaves com o cartão "Outras IAs" (o cache novo traz os arquivos dela)
// v0.107.0: o que a IA escreve (o Markdown e as contas) mora em arquivos próprios, que toda página de conversa carrega
const ARQUIVOS = ['/comandos-chat.js', '/chat', '/chat.js', '/chat.css', '/', '/app.js', '/app.css', '/comum.js', '/segredos-nucleo.js', '/modelos-nucleo.js', '/quem-responde.js', '/quem-responde.css', '/aprender-aviso.js', '/aprender-nucleo.js', '/conselho-nucleo.js', '/design', '/design.js',
  '/design.css', '/design-nucleo.js', '/xadrez', '/xadrez.js', '/xadrez.css', '/xadrez-motor.js', '/biblia', '/biblia.js', '/biblia.css',
  '/automacoes', '/automacoes.js', '/automacoes.css', '/plugins', '/plugins.js', '/plugins.css', '/aprendizado', '/aprendizado.js', '/aprendizado.css',
  '/treino', '/treino.js', '/treino.css', '/treino-nucleo.js', '/musica', '/musica.js', '/musica.css', '/musica-nucleo.js',
  '/descricao-nucleo.js', '/efeitos-nucleo.js', '/estudo', '/estudo.js', '/estudo.css', '/estudo-nucleo.js', '/modos-nucleo.js', '/documento-nucleo.js', '/tirar-foto.js', '/tirar-foto.css', '/aovivo', '/aovivo.js', '/aovivo.css', '/aovivo-nucleo.js', '/aovivo-quadro.js', '/editor', '/editor.js', '/editor.css', '/editor-nucleo.js', '/aparelho', '/aparelho.js', '/arquivos', '/arquivos.js', '/arquivos.css',
  '/aliados', '/aliados.js', '/aliados.css', '/oficina', '/oficina.js', '/oficina.css', '/oficina-midia.js', '/cofre-nucleo.js',
  '/bichinho', '/bichinho.js', '/bichinho.css', '/bichinho-nucleo.js', '/tuim.css',
  '/markdown-nucleo.js', '/formula-nucleo.js', '/codigo-nucleo.js', '/resposta-nucleo.js', '/escrita.css', '/sistema.css', '/tema.js',
  '/dia', '/dia.js', '/dia.css', '/central', '/central.js', '/central.css', '/chaves', '/chaves.js', '/chaves.css',
  '/cameras', '/cameras.js', '/cameras.css',
  '/funcoes', '/funcoes.js', '/funcoes.css', '/funcoes-nucleo.js', '/desenhos-nucleo.js',
  '/vtuber', '/vtuber.js', '/vtuber.css', '/vtuber-nucleo.js',
  '/minha-voz', '/minha-voz.js',
  '/manifest.webmanifest', '/icone-192.png', '/icone-512.png', '/icone-mascara-512.png',
  '/icone-xadrez-192.png', '/icone-biblia-192.png', '/icone-automacoes-192.png', '/icone-treino-192.png', '/icone-musica-192.png', '/icone-dia-192.png',
  '/icone-estudo-192.png', '/icone-bichinho-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== self.GeminiReceber.CAIXA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (self.GeminiReceber.eh(req, url)) { e.respondWith(self.GeminiReceber.responder(req)); return; }
  if (req.method !== 'GET' || url.origin !== self.location.origin || !ARQUIVOS.includes(url.pathname)) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copia)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(url.pathname).then((r) => r || new Response('O gemini-code não está rodando neste aparelho.', {
    status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' },
  }))));
});

// v0.110.0: tocar na notificação traz a página que já está aberta; sem nenhuma, abre o endereço dela (só daqui de dentro)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const pedido = String((e.notification.data && e.notification.data.abrir) || '/chat');
  const abrir = /^\/[a-z0-9-]*$/.test(pedido) ? pedido : '/chat';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((abas) => {
    const aba = abas.find((a) => new URL(a.url).pathname === abrir) || abas[0];
    return aba ? aba.focus() : self.clients.openWindow(abrir);
  }).catch(() => {}));
});
