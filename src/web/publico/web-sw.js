/* web-sw.js (v0.88.0) — o service worker da versão web. "gemini-code webapp exportar" publica este arquivo como /sw.js,
 * com a versão e a lista de endereços do site no lugar das duas linhas marcadas abaixo.
 * A versão web abre e funciona sem internet: as páginas, o estudo, o xadrez, a música, o treino e o design rodam no
 * navegador; só a conversa com a IA precisa de rede.
 *  - Só os arquivos do próprio site, por GET. O Gemini (outro endereço) nunca passa por aqui, e nada da conversa, da
 *    chave ou dos dados (cifrados no IndexedDB) fica no cache.
 *  - Rede primeiro: uma versão nova vale assim que é publicada; sem rede, a cópia guardada.
 *  - v0.104.0: rede lenta (nada em PRAZO_REDE_MS) também abre a cópia guardada na hora, e a resposta da rede, quando
 *    chega, fica guardada para a próxima vez. Sem cópia, espera a rede como antes.
 *  - Os endereços são os sem ".html" (/chat, /estudo...), como a Vercel (cleanUrls), o Netlify, o Cloudflare Pages e o
 *    GitHub Pages servem. "/chat.html" e "/chat/" usam a mesma cópia de "/chat".
 *  - Uma resposta redirecionada nunca é guardada como veio: o navegador recusa abrir uma página com ela. */
'use strict';
const VERSAO = '0.0.0'; // webapp exportar: a versão
const ARQUIVOS = []; // webapp exportar: os endereços do site
const CACHE = `gemini-code-web-${VERSAO}`;
const PRAZO_REDE_MS = 2500;
const SEM_REDE = 'Sem internet, e esta página ainda não ficou guardada neste aparelho. Abra de novo quando tiver internet.';

/** O endereço guardado de um pedido ('' se não é um arquivo do site): "/chat.html" e "/chat/" são "/chat". */
function chave(caminho) {
  let c = String(caminho || '');
  while (c.length > 1 && c.endsWith('/')) c = c.slice(0, -1);
  if (/^\/[^./]+\.html$/.test(c)) c = c.slice(0, -'.html'.length); // só uma página pelo nome do arquivo
  if (c === '/index') c = '/';
  return ARQUIVOS.includes(c) ? c : '';
}

/** A resposta pronta para guardar: uma redirecionada vira uma resposta comum, com o mesmo corpo e os mesmos cabeçalhos. */
async function paraGuardar(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function guardar(cache, endereco, res) {
  if (!res.ok || res.type !== 'basic') return;
  await cache.put(endereco, await paraGuardar(res));
}

self.addEventListener('install', (e) => {
  // um arquivo que falhar agora não impede o resto: ele fica guardado na próxima vez que a página o pedir
  e.waitUntil(caches.open(CACHE)
    .then((cache) => Promise.all(ARQUIVOS.map((a) => fetch(a, { cache: 'reload' }).then((res) => guardar(cache, a, res)).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('gemini-code-web-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const semRede = () => new Response(SEM_REDE, { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });

/** A resposta de um arquivo do site: a da rede, se ela vier a tempo; senão (ou sem rede) a cópia guardada. */
async function responder(e, req, endereco) {
  const daRede = fetch(req).then((res) => {
    const copia = res.clone();
    caches.open(CACHE).then((cache) => guardar(cache, endereco, copia)).catch(() => {});
    return res;
  });
  // a resposta lenta continua e fica guardada mesmo depois de a página abrir a cópia
  e.waitUntil(daRede.then(() => {}, () => {}));
  let guardada;
  try { guardada = await caches.match(endereco); } catch { guardada = undefined; }
  if (!guardada) return daRede.catch(() => semRede());
  let relogio = null;
  const prazo = new Promise((ok) => { relogio = setTimeout(() => ok(null), PRAZO_REDE_MS); });
  try {
    return (await Promise.race([daRede, prazo])) || guardada;
  } catch {
    return guardada;
  } finally {
    clearTimeout(relogio);
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const endereco = chave(url.pathname);
  if (!endereco) return;
  e.respondWith(responder(e, req, endereco));
});
