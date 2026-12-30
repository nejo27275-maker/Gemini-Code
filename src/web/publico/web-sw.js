/* web-sw.js (v0.88.0; v0.107.0: a cópia do aparelho primeiro) — o service worker da versão web. "gemini-code webapp
 * exportar" publica este arquivo como /sw.js, com a versão e a lista de arquivos do site no lugar das duas linhas
 * marcadas abaixo. A versão web abre e funciona sem internet: as páginas, o estudo, o xadrez, a música, o treino e o
 * design rodam no navegador; só a conversa com a IA precisa de rede.
 *  - Só os arquivos do próprio site, por GET. O Gemini (outro endereço) nunca passa por aqui, e nada da conversa, da
 *    chave ou dos dados (cifrados no IndexedDB) fica no cache.
 *  - Depois da primeira visita as páginas abrem na hora, da cópia do aparelho, sem esperar a rede. Cada arquivo tem o
 *    resumo (SHA-256) dele aqui: a cópia só vale quando a versão INTEIRA está guardada e conferida. Enquanto falta um
 *    arquivo (a rede caiu no meio, ou o servidor mexe neles), é a rede primeiro; sem rede, ou com ela lenta (v0.105.0:
 *    nada em PRAZO_REDE_MS), a cópia que já houver, e a resposta da rede, quando chega, fica guardada.
 *  - Uma versão nova é baixada em segundo plano (só o que mudou) e vale a partir da próxima página aberta. Cada página
 *    fica com os arquivos da versão de onde ela veio até fechar: nunca se misturam duas versões. Se faltar um arquivo da
 *    nova, a de antes continua valendo e o download segue de onde parou na próxima visita.
 *  - Os endereços são os sem ".html" (/chat, /estudo...), como a Vercel (cleanUrls), o Netlify, o Cloudflare Pages e o
 *    GitHub Pages servem. "/chat.html" e "/chat/" usam a mesma cópia de "/chat".
 *  - Uma resposta redirecionada nunca é guardada como veio: o navegador recusa abrir uma página com ela. */
'use strict';
self.importScripts('/receber-sw.js'); // v0.115.0: o que outro app manda pelo "Compartilhar" (self.GeminiReceber)
const VERSAO = '0.0.0'; // webapp exportar: a versão
const ARQUIVOS = {}; // webapp exportar: os endereços do site, cada um com o resumo do arquivo
const PREFIXO = 'gemini-code-web-';
const CACHE = `${PREFIXO}${VERSAO}`;
const INTEIRA = '/__versao-inteira'; // a marca no cache: todos os arquivos desta versão estão guardados e conferidos
const PAGINAS = 'gemini-code-paginas'; // de que versão veio cada página aberta (o id dela -> o cache da versão)
const ACABOU_DE_ABRIR_MS = 60000;
const PRAZO_REDE_MS = 2500;
const TENTATIVAS = 2;
const SEM_REDE = 'Sem internet, e esta página ainda não ficou guardada neste aparelho. Abra de novo quando tiver internet.';

/** O endereço guardado de um pedido ('' se não é um arquivo do site): "/chat.html" e "/chat/" são "/chat". */
function chave(caminho) {
  let c = String(caminho || '');
  while (c.length > 1 && c.endsWith('/')) c = c.slice(0, -1);
  if (/^\/[^./]+\.html$/.test(c)) c = c.slice(0, -'.html'.length); // só uma página pelo nome do arquivo
  if (c === '/index') c = '/';
  return Object.prototype.hasOwnProperty.call(ARQUIVOS, c) ? c : '';
}

// ---------------------------------------------------------------------------
// Guardar uma versão inteira, conferida arquivo por arquivo
// ---------------------------------------------------------------------------
/** A resposta pronta para guardar: uma redirecionada vira uma resposta comum, com o mesmo corpo e os mesmos cabeçalhos. */
async function paraGuardar(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}
// v0.112.0: na primeira visita, a página e a instalação baixam os mesmos arquivos ao mesmo tempo. Escrever por cima da cópia
// que outra página está lendo naquela hora pode entregar a ela um arquivo vazio (uma página do Windows ficou sem um script):
// um de cada vez por endereço, e a cópia que já é a certa não é escrita de novo.
const escrevendo = new Map();
function guardar(cache, endereco, res) {
  const vez = (escrevendo.get(endereco) || Promise.resolve()).then(async () => {
    if (res.ok && res.type === 'basic' && !await conferida(await cache.match(endereco), endereco)) await cache.put(endereco, await paraGuardar(res));
    else if (res.body && !res.bodyUsed) res.body.cancel().catch(() => {});
  });
  const quieta = vez.catch(() => {}).then(() => { if (escrevendo.get(endereco) === quieta) escrevendo.delete(endereco); });
  escrevendo.set(endereco, quieta);
  return vez;
}
/** A resposta é o arquivo desta versão? (o site pode ter sido trocado no meio, ou o servidor pode mexer nos arquivos) */
async function conferida(res, endereco) {
  if (!res || !res.ok) return false;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer()));
  return Array.from(h.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('') === ARQUIVOS[endereco];
}
/** O que uma versão guardou para um endereço (undefined quando não há, sem criar o cache dela). */
const guardada = (versao, endereco) => caches.match(endereco, { cacheName: versao });

/** Guarda um arquivo desta versão. O que não mudou vem da cópia de outra versão, sem baixar de novo. */
async function trazer(cache, outras, endereco) {
  if (await conferida(await cache.match(endereco), endereco)) return true;
  for (const nome of outras) {
    const antiga = await guardada(nome, endereco);
    if (await conferida(antiga, endereco)) { await cache.put(endereco, antiga); return true; }
  }
  for (let i = 0; i < TENTATIVAS; i++) {
    let res;
    try { res = await fetch(endereco, { cache: i ? 'reload' : 'no-cache' }); } catch { continue; }
    const certa = await conferida(res, endereco);
    await guardar(cache, endereco, res); // mesmo diferente, serve para abrir sem internet
    if (certa) return Boolean(await cache.match(endereco));
  }
  return false;
}
const versoesGuardadas = async () => (await caches.keys()).filter((k) => k.startsWith(PREFIXO));
let inteira = false;
async function estaInteira() {
  if (!inteira) inteira = Boolean(await guardada(CACHE, INTEIRA));
  return inteira;
}
let completando = null;
/** Traz o que falta desta versão. @returns {Promise<boolean>} se ela está inteira */
function completar() {
  if (!completando) {
    completando = (async () => {
      if (await estaInteira()) return true;
      const cache = await caches.open(CACHE);
      const outras = (await versoesGuardadas()).filter((k) => k !== CACHE);
      const certos = await Promise.all(Object.keys(ARQUIVOS).map((a) => trazer(cache, outras, a).catch(() => false)));
      if (!certos.length || !certos.every(Boolean)) return false;
      await cache.put(INTEIRA, new Response(VERSAO));
      return true;
    })().catch(() => false);
  }
  return completando;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    if (!await completar()) {
      // faltou um arquivo: a versão de antes, inteira, continua valendo; a próxima visita baixa só o que falta
      for (const nome of await versoesGuardadas()) if (nome !== CACHE && await guardada(nome, INTEIRA)) throw new Error('a versão nova não veio inteira');
    }
    await self.skipWaiting();
  })());
});

// ---------------------------------------------------------------------------
// De que versão veio cada página aberta
// ---------------------------------------------------------------------------
const veioDe = new Map();
async function anotarPagina(id) {
  veioDe.set(id, CACHE);
  await (await caches.open(PAGINAS)).put(`/${id}`, new Response(JSON.stringify([CACHE, Date.now()])));
}
async function anotacao(cache, pedido) {
  try { const [versao, quando] = await (await cache.match(pedido)).json(); return { versao: String(versao), quando: Number(quando) || 0 }; } catch { return { versao: '', quando: 0 }; }
}
async function versaoDaPagina(id) {
  if (!id) return CACHE;
  if (!veioDe.has(id)) {
    const { versao } = await anotacao(await caches.open(PAGINAS), `/${id}`);
    veioDe.set(id, versao.startsWith(PREFIXO) && await caches.has(versao) ? versao : CACHE);
  }
  return veioDe.get(id);
}
/** Tira as anotações das páginas que fecharam. @returns {Promise<Set<string>>} as versões ainda em uso */
async function emUso() {
  const usadas = new Set([CACHE]);
  const cache = await caches.open(PAGINAS);
  for (const pedido of await cache.keys()) {
    const { versao, quando } = await anotacao(cache, pedido);
    if (Date.now() - quando < ACABOU_DE_ABRIR_MS || await self.clients.get(new URL(pedido.url).pathname.slice(1))) usadas.add(versao);
    else await cache.delete(pedido);
  }
  return usadas;
}

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const usadas = await emUso();
    for (const nome of await versoesGuardadas()) if (!usadas.has(nome)) await caches.delete(nome);
    await self.clients.claim();
  })());
});

// ---------------------------------------------------------------------------
// Responder
// ---------------------------------------------------------------------------
const semRede = () => new Response(SEM_REDE, { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
/** Enquanto a versão não está inteira: a da rede, se ela vier a tempo; senão (ou sem rede) a cópia que já houver. */
async function daRede(e, endereco) {
  let guardou = null;
  const pedido = fetch(e.request).then((res) => {
    const copia = res.clone();
    guardou = caches.open(CACHE).then((cache) => guardar(cache, endereco, copia)).catch(() => {});
    return res;
  });
  // a resposta lenta continua e fica guardada mesmo depois de a página abrir a cópia
  e.waitUntil(pedido.then(() => guardou, () => {}));
  const copia = await guardada(CACHE, endereco).catch(() => undefined);
  if (!copia) return pedido.catch(semRede);
  let relogio = null;
  const prazo = new Promise((ok) => { relogio = setTimeout(() => ok(null), PRAZO_REDE_MS); });
  // (a cópia de agora, e não a de antes da espera: ela pode ter sido trocada nesse meio-tempo)
  const deAgora = async () => await guardada(CACHE, endereco).catch(() => undefined) || copia;
  try { return (await Promise.race([pedido, prazo])) || await deAgora(); } catch { return deAgora(); } finally { clearTimeout(relogio); }
}
let arrumou = false;
async function responder(e, endereco) {
  const abrindo = e.request.mode === 'navigate';
  const versao = abrindo ? CACHE : await versaoDaPagina(e.clientId);
  const copia = versao !== CACHE || await estaInteira() ? await guardada(versao, endereco) : undefined;
  if (abrindo && copia && e.resultingClientId) e.waitUntil(anotarPagina(e.resultingClientId));
  return copia || daRede(e, endereco);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (self.GeminiReceber.eh(req, url)) { e.respondWith(self.GeminiReceber.responder(req)); return; }
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const endereco = chave(url.pathname);
  if (!endereco) return;
  const resposta = responder(e, endereco);
  e.respondWith(resposta);
  // em segundo plano, depois de a página receber o arquivo dela: o que faltou desta versão e as anotações velhas
  if (!inteira) e.waitUntil(resposta.then(() => completar(), () => {}));
  if (!arrumou) { arrumou = true; e.waitUntil(resposta.then(() => emUso()).catch(() => {})); }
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
