'use strict';
// v0.73.0: a versão web num Chrome/Chromium de verdade, com o Gemini de mentira (o fetch da página trocado só para o
// endereço do Google; a rede do teste não sai). v0.88.0: a versão web é o site do celular — o chat é a página principal,
// o app /web tem o criador de sites, a chave e os ajustes, e as outras páginas (estudo, xadrez, treino, design) falam com
// o Gemini pelo "servidor" que roda no próprio navegador (web-api.js). O que precisa valer:
//   - o que é só do celular não aparece; a chave entra pelo cartão do chat, a ruim é recusada e a boa fica só cifrada;
//   - a conversa: o erro passageiro repete sozinho, a resposta cortada continua de onde parou, o palavrão aparece
//     filtrado; o Ultra usa o pro pensando no máximo e cai para o flash sem cota (com o aviso); o modo contínuo segue em
//     outro modelo; desligado (nos Ajustes), o "Continuar de onde parou" segue depois do erro; recarregando, a conversa
//     volta (guardada e cifrada neste navegador);
//   - o criador de sites roda o site isolado; os ajustes valem no chat; apagar a chave apaga;
//   - o pedido melhorado vai junto; a conversa encerrada (a IA foi ofendida) continua travada depois de recarregar;
//   - a senha do app tranca todas as páginas (a sessão é da aba); a senha errada espera; "Esqueci a senha" apaga;
//   - o tutor do estudo faz cartões, o professor de xadrez recebe a análise do motor, o treino monta e anota (cifrado),
//     a IA do design mexe no quadro;
//   - v0.89.0: o Conselho faz cinco pedidos em JSON (sem ferramentas, sem o histórico e sem o Ultra) e o do relator; o
//     veredito nunca fica mais otimista do que a nota, fica guardado (volta ao recarregar) e o Parar no meio não guarda;
//   - nenhuma página sai para o lado no celular, e nenhuma abre dentro de outro site.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-web-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const wc = require('../src/webCommands');
const Seg = require('../src/site/publico/seguranca-nucleo');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
const CHAVE_DA_ABA_WEB = 'gc-web-conversa'; // a conversa aberta desta aba (sessionStorage), como em web-api.js
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const CHAVE = `AIza${'Ab1_-'.repeat(7)}`;
const CHAVE_RUIM = `AIza${'R'.repeat(35)}`;
// v0.96.0: as imagens que o Nano Banana "faz" (PNGs de verdade): a final e um rascunho do pensamento, que não é o resultado
const PNG_DA_IA = require('../src/site/icones').icone(48);
const PNG_RASCUNHO = require('../src/site/icones').icone(16);
const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(`${String(e.message)} @ ${e.filename || location.href}:${e.lineno || 0}:${e.colno || 0}`)); addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && (e.reason.stack || e.reason.message)) || e.reason)));';
// o Gemini de mentira: a lista de modelos e as respostas da fila (__respostas), em pedaços (um por leitura). A fila vive
// no sessionStorage da aba: ela passa de uma página para a outra, como a conversa.
const GEMINI_FALSO = `
window.__pedidos = []; window.__conexoes = []; window.__melhoras = []; window.__daPrevia = null;
const fila = (nome) => ({
  ler() { try { return JSON.parse(sessionStorage.getItem(nome) || '[]'); } catch { return []; } },
  tirar() { const f = this.ler(); const r = f.shift(); sessionStorage.setItem(nome, JSON.stringify(f)); return r; },
});
window.__fila = fila('__respostas');
addEventListener('message', (e) => { if (e.data && e.data.daPrevia) window.__daPrevia = e.data; });
const fetchDeVerdade = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith('https://generativelanguage.googleapis.com/')) return fetchDeVerdade(url, init);
  const chave = new Headers(init.headers || {}).get('x-goog-api-key');
  // v0.107.0: quem começa a escrever já abre a conexão (sem chave e sem texto): não é um pedido à IA
  if (init.method === 'HEAD') { window.__conexoes.push({ url: u, chave, corpo: init.body || null }); return new Response(null, { status: 404 }); }
  window.__pedidos.push({ url: u, chave, corpo: init.body ? JSON.parse(init.body) : null, cache: init.cache || '' });
  const json = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (u.includes('/models?')) {
    if (chave === ${JSON.stringify(CHAVE_RUIM)}) return json(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } });
    // v0.96.0: os de imagem também (uma chave de verdade lista todos); eles nunca entram na lista do chat
    return json(200, { models: [
      { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'], outputTokenLimit: 65536 },
      { name: 'models/gemini-3.6-pro', supportedGenerationMethods: ['generateContent'], outputTokenLimit: 65536 },
      { name: 'models/gemini-nano-banana-3', supportedGenerationMethods: ['generateContent', 'countTokens'], outputTokenLimit: 32768 },
      { name: 'models/gemini-nano-banana-2.1', supportedGenerationMethods: ['generateContent'], outputTokenLimit: 32768 },
      { name: 'models/gemini-3.1-flash-image', supportedGenerationMethods: ['generateContent'], outputTokenLimit: 32768 },
      { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] }, // v0.105.0: a voz ao vivo
      { name: 'models/gemini-3.8-flash-tts', supportedGenerationMethods: ['generateContent'] }, // v0.108.0: a voz da IA
      { name: 'models/gemini-3.8-flash-lite-tts', supportedGenerationMethods: ['generateContent'] },
    ] });
  }
  // v0.105.0: o token de uso único da voz ao vivo
  if (u.endsWith('/v1beta/auth_tokens')) return json(200, { name: 'auth_tokens/token-de-teste-123' });
  // v0.96.0: a foto (generateContent num modelo de imagem), da fila __imagens; vazia, o rascunho do pensamento, um texto e
  // a imagem final
  if (u.includes(':generateContent') && /banana|-image/.test(u)) {
    const im = fila('__imagens').tirar() || {};
    if (im.status) return json(im.status, im.corpo || {});
    if (im.texto) return json(200, { candidates: [{ content: { parts: [{ text: im.texto }] }, finishReason: 'STOP' }] });
    return json(200, { candidates: [{ content: { parts: [
      { inlineData: { mimeType: 'image/png', data: ${JSON.stringify(PNG_RASCUNHO.toString('base64'))} }, thought: true },
      { text: 'Aqui está a imagem.' },
      { inlineData: { mimeType: 'image/png', data: ${JSON.stringify(PNG_DA_IA.toString('base64'))} } },
    ] }, finishReason: 'STOP' }] });
  }
  // v0.108.0: a voz da IA (generateContent num modelo -tts), da fila __falas; vazia, meio segundo de PCM cru (L16, 24 kHz)
  if (u.includes(':generateContent') && /-tts:/.test(u)) {
    const f = fila('__falas').tirar() || {};
    if (f.status) return json(f.status, f.corpo || {});
    const pcm = new Uint8Array(24000);
    for (let i = 0; i < pcm.length; i += 2) { const v = Math.round(Math.sin(i / 20) * 8000); pcm[i] = v & 255; pcm[i + 1] = (v >> 8) & 255; }
    let b = ''; for (const x of pcm) b += String.fromCharCode(x);
    return json(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: btoa(b) } }] }, finishReason: 'STOP' }] });
  }
  // o "Melhorar o pedido" (generateContent, sem streaming) usa a fila __melhoras (vazia, ele não melhora nada)
  if (u.includes(':generateContent')) {
    const m = window.__melhoras.length ? window.__melhoras.shift() : { texto: '' };
    if (m.status) return json(m.status, m.corpo || {});
    return json(200, { candidates: [{ content: { parts: [{ text: m.texto }] }, finishReason: 'STOP' }] });
  }
  // v0.89.0: o Conselho — os pedidos vão em paralelo, então cada conselheiro (e o relator) responde pelo nome que está na
  // instrução, de __conselho (no sessionStorage, como a fila); "demora" segura a resposta (e o Parar interrompe)
  const corpo = window.__pedidos[window.__pedidos.length - 1].corpo;
  const sistema = corpo && corpo.systemInstruction ? corpo.systemInstruction.parts[0].text : '';
  let doConselho = null;
  try { doConselho = JSON.parse(sessionStorage.getItem('__conselho') || 'null'); } catch { doConselho = null; }
  let r;
  if (doConselho && /conselho que diz, com honestidade/.test(sistema)) {
    const quem = /^Você é "([^"]+)"/.exec(sistema);
    r = doConselho[quem ? quem[1] : 'relator'] || { sse: ['(sem resposta para este conselheiro)'] };
  } else if (/^Responda à prova/.test(sistema)) {
    // v0.107.0: a prova do estudo (aprender sozinha): as alternativas vêm embaralhadas; sem as anotações, só acerta a primeira
    const certas = [...corpo.contents[0].parts[0].text.matchAll(/^([A-D])\\) certa$/gm)].map((m) => m[1]);
    r = { sse: [JSON.stringify({ respostas: certas.map((c, i) => (/anotações entre/.test(sistema) || i === 0 ? c : '?')) })] };
  } else r = window.__fila.tirar() || { sse: ['(sem resposta na fila)'] };
  if (r.demora) {
    await new Promise((ok, nao) => {
      const espera = setTimeout(ok, r.demora);
      if (init.signal) init.signal.addEventListener('abort', () => { clearTimeout(espera); nao(new DOMException('parado', 'AbortError')); }, { once: true });
    });
  }
  if (r.status) return json(r.status, r.corpo || {});
  const enc = new TextEncoder();
  const ev = (o) => enc.encode('data: ' + JSON.stringify(o) + '\\r\\n\\r\\n');
  let i = 0;
  return new Response(new ReadableStream({ pull(c) {
    // um pedaço é um texto ou, v0.96.0, { partes } (uma chamada de ferramenta, como o Gemini manda: inteira, num pedaço)
    if (i < r.sse.length) { const x = r.sse[i++]; c.enqueue(ev({ candidates: [{ content: { parts: typeof x === 'string' ? [{ text: x }] : x.partes } }] })); return; }
    if (r.cortar) { c.error(new TypeError('network error')); return; }
    c.enqueue(ev({ candidates: [{ content: { parts: [] }, finishReason: r.fim || 'STOP', ...(r.ground ? { groundingMetadata: r.ground } : {}) }], ...(r.uso ? { usageMetadata: r.uso } : {}) })); c.close();
  } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
window.__falas = []; if (window.speechSynthesis) { speechSynthesis.speak = (u) => { __falas.push(u.text); }; speechSynthesis.cancel = () => {}; }
`;
// o site que a "IA" cria: conta para a página de cima o que conseguiu fazer lá dentro
const SITE = '```html\n<!doctype html><html><head><style>h1{color:#b45309}</style></head><body><h1>Padaria do João</h1><script>'
  + 'let arm = "acessou"; try { localStorage.setItem("x", "1"); } catch (e) { arm = "isolado"; }'
  + 'let cookie = "acessou"; try { document.cookie; } catch (e) { cookie = "isolado"; }'
  + 'fetch("https://evil.example/roubar").then(() => "saiu", () => "bloqueada").then((rede) => parent.postMessage({ daPrevia: true, h1: document.querySelector("h1").textContent, arm, cookie, rede }, "*"));'
  + '</script></body></html>\n```';

// v0.109.0: a janela "Quem responde" lê o catálogo público de todas as IAs: nos testes, o de mentira, e nada sai para a
// internet (com rede, como no GitHub, vinha o de verdade, e o resultado dependia de ele chegar a tempo)
const CATALOGO_FALSO = `
{
  const antes = window.fetch;
  window.fetch = async (url, init) => String(url && url.url ? url.url : url).startsWith('https://openrouter.ai/api/v1/models')
    ? new Response(${JSON.stringify(JSON.stringify(require('./fixtures/catalogo-das-ias.json')))}, { status: 200, headers: { 'content-type': 'application/json' } })
    : antes(url, init);
}
`;
async function abrir(url, { largura = 1280, altura = 900, celular = false } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `${COLETOR}${GEMINI_FALSO}\n${CATALOGO_FALSO}` });
  await nav.abrir(url);
  return nav;
}
async function js(nav, expr) {
  const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
  return r.result ? r.result.value : undefined;
}
async function esperar(nav, expr, ms = 20000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* carregando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const texto = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).textContent`);
const visivel = (nav, id) => js(nav, `!document.getElementById(${JSON.stringify(id)}).hidden`);
const clicar = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).click()`);
const fila = (nav, ...respostas) => js(nav, `sessionStorage.setItem('__respostas', JSON.stringify([...window.__fila.ler(), ...${JSON.stringify(respostas)}]))`);
const pedidos = (nav) => js(nav, 'window.__pedidos.map((p) => ({ url: p.url, chave: p.chave, corpo: p.corpo }))');
const streams = async (nav, desde = 0) => (await pedidos(nav)).slice(desde).filter((p) => p.url.includes(':streamGenerateContent'));
const modelosDe = (ps) => ps.map((p) => /models\/(gemini-3\.6-(?:pro|flash)):/.exec(p.url)[1]);
/** Abre outra página na mesma aba e espera ela carregar (a fila do Gemini de mentira e a sessão da aba continuam). */
async function ir(nav, url) {
  assert.deepEqual(await js(nav, 'window.__erros'), [], `nenhum erro na página antes de sair dela (${await js(nav, 'location.pathname')})`);
  await js(nav, 'window.__paginaAntiga = true');
  await nav.abrir(url);
  await esperar(nav, '!window.__paginaAntiga && document.readyState === "complete"');
}
async function recarregar(nav) {
  await js(nav, 'window.__paginaAntiga = true; location.reload()');
  await esperar(nav, '!window.__paginaAntiga && document.readyState === "complete"');
}
// v0.106.0: o que o chat oferece à IA sem o aparelho (fora do modo medicina), numa conversa que não fala de compras,
// modelo 3D (v0.108.0: o 3D só vai quando a conversa fala dele): o criar_imagem e as outras do site, nesta ordem
const FERRAMENTAS_DO_CHAT = ['criar_imagem', 'compras', 'desafio', 'todo_write', 'delegate_task', 'read_skill'];
// o chat: mandar, esperar a resposta terminar e ler as falas
const PRONTO = '!document.getElementById("app").dataset.ocupado && !document.querySelector(".msg-agente[aria-busy=true]")';
async function enviar(nav, t) {
  await js(nav, `document.getElementById('texto').value = ${JSON.stringify(t)}; document.getElementById('form').requestSubmit()`);
  await esperar(nav, 'Boolean(document.getElementById("app").dataset.ocupado)', 5000).catch(() => {});
  await esperar(nav, PRONTO, 60000);
}
const respostas = (nav) => js(nav, '[...document.querySelectorAll(".msg-agente .conteudo")].map((c) => c.innerText.trim())');
const alertas = (nav) => js(nav, '[...document.querySelectorAll(".msg-alerta")].map((li) => li.textContent)');
const lerBanco = (nav) => js(nav, `new Promise((ok) => { const r = indexedDB.open('gemini-code-web', 1); r.onsuccess = () => { const tx = r.result.transaction('cofre', 'readonly'); const c = tx.objectStore('cofre').get('chave'); const m = tx.objectStore('cofre').get('mestra'); tx.oncomplete = () => ok({ temChave: Boolean(c.result), claro: c.result ? new TextDecoder('latin1').decode(c.result.dados).includes('AIza') : false, extraivel: m.result ? m.result.extractable : null }); }; })`);
const lerLoja = (nav, loja, k) => js(nav, `new Promise((ok) => { const r = indexedDB.open('gemini-code-web', 1); r.onsuccess = () => { const tx = r.result.transaction(${JSON.stringify(loja)}, 'readonly'); const q = tx.objectStore(${JSON.stringify(loja)}).get(${JSON.stringify(k)}); tx.oncomplete = () => { const v = q.result; ok(v === undefined ? null : { cifrado: v && v.cifrado, claro: v && v.dados ? new TextDecoder('utf-8').decode(v.dados) : JSON.stringify(v), chaves: v && typeof v === 'object' ? Object.keys(v) : [] }); }; }; })`);
/**
 * v0.107.0: a Wikipédia de mentira, respondida pelo protocolo do navegador: o pedido passa pela CSP da página e pelo CORS,
 * como o de verdade, e nada sai daqui. Devolve a lista dos pedidos que chegaram.
 */
async function wikipediaDeMentira(nav) {
  const chegaram = [];
  const decidir = nav.decidirNavegacao.bind(nav);
  nav.decidirNavegacao = (p) => {
    if (!/^https:\/\/(?:pt|en)\.wikipedia\.org\//.test(p.request.url)) return decidir(p);
    chegaram.push({ url: p.request.url, cabecalhos: Object.keys(p.request.headers).map((k) => k.toLowerCase()) });
    const corpo = /list=search/.test(p.request.url) ? { query: { search: [{ title: 'Submarino' }] } } : { query: { pages: [{ title: 'Submarino', extract: 'O submarino navega debaixo da água. '.repeat(20) }] } };
    return nav.enviar('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(JSON.stringify(corpo)).toString('base64') });
  };
  await nav.enviar('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }, { urlPattern: 'https://*.wikipedia.org/*', requestStage: 'Request' }] });
  return chegaram;
}
/** Escolhe arquivos num <input type=file> (`seletor`), como a pessoa. Caminhos só em ASCII: o CDP não acha os outros. */
async function escolherArquivos(nav, seletor, ...arquivos) {
  const { root } = await nav.enviar('DOM.getDocument', {});
  const { nodeId } = await nav.enviar('DOM.querySelector', { nodeId: root.nodeId, selector: seletor });
  await nav.enviar('DOM.setFileInputFiles', { nodeId, files: arquivos });
}
async function servir(t) {
  const srv = wc.criarServidor();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}
/** A chave pelo app (/web#chave), como a pessoa faz no menu "Chave e senha". */
async function guardarChave(nav, base) {
  if (await js(nav, 'location.pathname') !== '/web') await ir(nav, `${base}/web#chave`);
  await js(nav, 'document.querySelector(".aba[data-aba=chave]").click()');
  await js(nav, `document.getElementById('chave-nova').value = ${JSON.stringify(CHAVE)}`);
  await clicar(nav, 'btn-guardar-chave');
  await esperar(nav, '/guardada e conferida com o Google/.test(document.getElementById("status").textContent)');
}

test('Gemini Code Web no navegador: o chat é a página principal — a chave pelo cartão, conversar (repetir, continuar, filtrar), Ultra, modo contínuo, Continuar, recarregar, criar site e apagar a chave', { skip: pular, timeout: 300000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/`);
  t.after(() => nav.fechar());
  await esperar(nav, 'Boolean(document.querySelector(".msg-chave input.chave-campo"))');
  assert.equal(await js(nav, 'document.title'), 'Gemini Code — chat');
  // o que é só do celular não aparece; o que é só da web, sim
  const some = (id) => `getComputedStyle(document.getElementById(${JSON.stringify(id)})).display === 'none' || document.getElementById(${JSON.stringify(id)}).hidden`;
  assert.ok(await js(nav, "[...document.querySelectorAll('[data-so-celular]')].every((el) => !el.offsetParent)"), 'o que é só do celular não aparece');
  // v0.105.0: o Meu dia, as chaves, as automações, os plugins, o editor e o aparelho rodam na versão web
  for (const id of ['btn-dia', 'btn-chaves', 'btn-automacoes', 'link-plugins', 'btn-editor', 'btn-aparelho']) assert.ok(!(await js(nav, some(id))), `${id} aparece na versão web`);
  assert.deepEqual(await js(nav, "['btn-dia', 'btn-chaves', 'btn-automacoes', 'link-plugins', 'btn-editor', 'btn-aparelho'].map((id) => document.getElementById(id).getAttribute('href'))"), ['/dia', '/chaves', '/automacoes', '/plugins', '/editor', '/aparelho']);
  // v0.99.0: o modo voz (o /voz da versão web) e o modo até terminar também rodam aqui;
  // v0.101.0: a Bíblia (o arquivo que a pessoa escolhe) e o clipe das fotos também (v0.102.0: e dos áudios e vídeos)
  for (const id of ['btn-criar-site', 'btn-chave-web', 'btn-ajustes-web', 'btn-modo-voz', 'btn-ate', 'btn-biblia', 'btn-anexar']) assert.ok(!(await js(nav, some(id))), `${id} aparece na versão web`);
  assert.equal(await js(nav, 'document.getElementById("arquivo").accept'), 'image/*,audio/*,video/*', 'na versão web o clipe escolhe fotos, áudios e vídeos');
  assert.equal(await js(nav, 'document.getElementById("btn-modo-voz").getAttribute("href")'), '/voz');
  assert.equal(await js(nav, 'document.getElementById("btn-chave-web").getAttribute("href")'), '/web#chave');

  // 1) a chave pelo cartão do chat: a ruim é recusada (nada guardado); a boa some da tela e fica só cifrada
  const cartao = (v) => js(nav, `(() => { const c = document.querySelector('.msg-chave input.chave-campo'); c.value = ${JSON.stringify(v)}; c.form.requestSubmit(); })()`);
  await cartao(CHAVE_RUIM);
  await esperar(nav, '/recusou essa chave/.test(document.querySelector(".msg-chave .chave-estado").textContent)');
  assert.equal((await lerBanco(nav)).temChave, false);
  assert.equal(await js(nav, 'document.querySelector(".msg-chave input.chave-campo").value'), '', 'o campo esvazia na hora (a chave não fica na página)');
  await cartao(CHAVE);
  await esperar(nav, '/Pronto! Chave conferida e salva/.test(document.querySelector(".msg-chave .chave-estado").textContent)');
  await esperar(nav, '!document.querySelector(".msg-chave")', 6000);
  assert.equal(await js(nav, `document.documentElement.outerHTML.includes(${JSON.stringify(CHAVE)}) || document.body.innerText.includes('AIzaAb1')`), false, 'a chave não está em lugar nenhum da página');
  assert.deepEqual(await lerBanco(nav), { temChave: true, claro: false, extraivel: false });

  // 2) conversar: o 503 repete sozinho; a resposta cortada no meio continua de onde parou; o palavrão aparece filtrado
  await fila(nav, { status: 503, corpo: { error: { message: 'The model is overloaded.' } } },
    { sse: ['Claro! Aqui vai ', 'a lista:\n\n- um', ' item'], cortar: true },
    { sse: ['\n- outro item\n\nE não, você não é um id', 'iota.'] });
  await js(nav, "(() => { const t = document.getElementById('texto'); t.value = 'me dá'; t.dispatchEvent(new Event('input', { bubbles: true })); })()");
  await esperar(nav, 'window.__conexoes.length === 1');
  await enviar(nav, 'me dá uma lista de coisas');
  assert.equal((await respostas(nav)).at(-1), 'Claro! Aqui vai a lista:\n\num item\noutro item\n\nE não, você não é um i*****.');
  let ps = await streams(nav);
  assert.equal(ps.length, 3);
  assert.ok(ps.every((p) => p.chave === CHAVE && !p.url.includes(CHAVE) && p.url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:')), 'a chave no cabeçalho, nunca na URL');
  assert.deepEqual(ps.map((p) => p.corpo.contents.length), [1, 1, 3], 'o terceiro continua do que já veio');
  assert.equal(ps[2].corpo.contents[1].parts[0].text, 'Claro! Aqui vai a lista:\n\n- um item');
  assert.deepEqual(ps[0].corpo.safetySettings, Seg.configDeSeguranca('padrao'));
  assert.ok(ps[0].corpo.systemInstruction.parts[0].text.includes(Seg.REGRAS), 'as regras de conduta vão junto');
  assert.equal(ps[0].corpo.generationConfig, undefined, 'no normal, o modelo decide quanto pensa');
  // v0.105.0: o tempo medido embaixo da resposta, e a conexão com o Gemini aberta enquanto a pessoa escreve (v0.107.0: um
  // HEAD sem a chave e sem o texto, que também traz a permissão do Google; o "preconnect" não abria conexão nenhuma)
  assert.match(await js(nav, '[...document.querySelectorAll(".msg-agente .tempo-msg")].at(-1).textContent'), /^1ª palavra em \d+,\d s · pronta em \d+,\d s$/);
  assert.deepEqual(await js(nav, 'window.__conexoes.map((c) => [new URL(c.url).origin, c.chave, c.corpo])'), [['https://generativelanguage.googleapis.com', '', null]]);
  // v0.105.0: a regra da escrita vai junto; "Corrigir a escrita" devolve o texto corrigido para a caixa (nada é enviado)
  // e "Desfazer" traz o de antes
  const MelEsc = require('../src/site/publico/melhorar-nucleo');
  assert.ok(ps[0].corpo.systemInstruction.parts[0].text.includes(MelEsc.ESCRITA), 'a regra da escrita vai junto');
  const antesDaCorrecao = (await pedidos(nav)).length;
  const falasAntes = (await respostas(nav)).length;
  assert.equal(await js(nav, 'document.getElementById("btn-corrigir").hidden'), true, 'sem texto, não há o que corrigir');
  await js(nav, "window.__melhoras.push({ texto: 'Olá, tudo bem?' }); (() => { const t = document.getElementById('texto'); t.value = 'ola tudo bem'; t.dispatchEvent(new Event('input', { bubbles: true })); })()");
  assert.equal(await js(nav, 'document.getElementById("btn-corrigir").hidden'), false, 'o botão aparece com texto na caixa');
  assert.deepEqual(await js(nav, '[document.getElementById("texto").spellcheck, document.getElementById("texto").maxLength]'), [true, -1], 'o corretor do teclado ligado e nada cortado');
  await clicar(nav, 'btn-corrigir');
  await esperar(nav, 'document.getElementById("texto").value === "Olá, tudo bem?"');
  const daCorrecao = (await pedidos(nav)).slice(antesDaCorrecao);
  assert.equal(daCorrecao.length, 1, 'um pedido só, sem conversar');
  assert.ok(daCorrecao[0].url.endsWith(':generateContent') && daCorrecao[0].chave === CHAVE && !daCorrecao[0].url.includes(CHAVE));
  assert.equal(daCorrecao[0].corpo.systemInstruction.parts[0].text, MelEsc.INSTRUCAO_CORRIGIR);
  assert.equal(daCorrecao[0].corpo.contents[0].parts[0].text, '⟦ola tudo bem⟧');
  assert.match(await texto(nav, 'escrita-faixa'), /^Corrigi \d+ pontos/, 'e mostra o que mudou');
  await js(nav, 'document.querySelector("#escrita-faixa .escrita-botao").click()');
  assert.equal(await js(nav, 'document.getElementById("texto").value'), 'ola tudo bem');
  assert.equal((await respostas(nav)).length, falasAntes, 'nada foi enviado à conversa');
  await js(nav, "(() => { const t = document.getElementById('texto'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })()");
  // v0.105.0: o modo medicina — a instrução dele vai junto e a triagem mostra o alerta antes da resposta (regras fixas)
  const Modos = require('../src/site/publico/modos-nucleo');
  const setModo = (v) => js(nav, `(() => { const s = document.getElementById('sel-modo'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await setModo('medicina');
  const antesDoModo = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Ligue para o 192 agora.'] });
  await enviar(nav, 'meu pai está com dor no peito');
  assert.ok((await alertas(nav)).some((a) => /dor ou aperto no peito.*SAMU 192/.test(a)), 'o alerta aparece');
  const doModo = (await streams(nav, antesDoModo)).at(-1);
  assert.ok(doModo.corpo.systemInstruction.parts[0].text.endsWith(Modos.instrucao('medicina')), 'a instrução do modo vai no fim do sistema');
  await setModo('');
  // v0.105.0: a pesquisa no Google com fontes — liga sozinha num pedido de agora; sem ela na chave (429), responde sem
  // pesquisar e avisa; com ela, as fontes aparecem embaixo da resposta (só https)
  const GROUND = { webSearchQueries: ['cotação do dólar hoje'], groundingChunks: [
    { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'bcb.gov.br' } },
    { web: { uri: 'javascript:alert(1)', title: 'ruim' } }] };
  let antesDaPesquisa = (await pedidos(nav)).length;
  await fila(nav, { status: 429, corpo: { error: { code: 429, message: 'Quota exceeded for metric: generativelanguage.googleapis.com/search_grounding_request, limit: 0' } } }, { sse: ['Não consigo ver a cotação de agora.'] });
  await enviar(nav, 'qual a cotação do dólar hoje?');
  let daPesquisa = await streams(nav, antesDaPesquisa);
  assert.deepEqual(daPesquisa.map((p) => JSON.stringify(p.corpo.tools || null)), [JSON.stringify([{ googleSearch: {} }]), 'null'], 'a pesquisa foi, e o segundo pedido vai sem ela (e sem o criar_imagem)');
  assert.ok((await alertas(nav)).some((a) => /pesquisa no Google não funcionou com a sua chave/.test(a)));
  assert.equal((await respostas(nav)).at(-1), 'Não consigo ver a cotação de agora.');
  // v0.108.0: com a pesquisa, o sistema diz que ela está ligada (nada de "não tem internet"); sem ela, volta ao de sempre
  const [comBusca, semBusca] = daPesquisa.map((p) => p.corpo.systemInstruction.parts[0].text);
  assert.match(comBusca, /a pesquisa no Google está ligada/);
  assert.ok(!/não tem ferramentas, internet/.test(comBusca), 'com a pesquisa, o sistema não diz que não tem internet');
  assert.ok(!/pesquisa no Google está ligada/.test(semBusca) && /não tem ferramentas, internet/.test(semBusca), 'sem a pesquisa, o sistema de sempre');
  // v0.108.0: a recusa fica lembrada: a próxima pergunta "de agora" vai direto, sem a pesquisa (nada de um pedido gasto
  // antes nem o mesmo aviso de novo); "pesquise" com todas as letras tenta mesmo assim
  const avisosAntes = (await alertas(nav)).length;
  antesDaPesquisa = (await pedidos(nav)).length;
  await fila(nav, { sse: ['O ouro eu não sei de agora.'] });
  await enviar(nav, 'e o preço do ouro hoje?');
  const semTentar = await streams(nav, antesDaPesquisa);
  assert.equal(semTentar.length, 1, 'um pedido só: sem a tentativa recusada antes');
  assert.ok(!JSON.stringify(semTentar[0].corpo.tools || null).includes('googleSearch'), 'sem a pesquisa, que a chave recusou');
  assert.equal((await alertas(nav)).length, avisosAntes, 'o aviso da recusa não se repete');
  antesDaPesquisa = (await pedidos(nav)).length;
  await fila(nav, { sse: ['O dólar está em R$ 5,10.'], ground: GROUND });
  await enviar(nav, 'pesquise a cotação do euro hoje');
  daPesquisa = await streams(nav, antesDaPesquisa);
  assert.deepEqual(daPesquisa[0].corpo.tools, [{ googleSearch: {} }]);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".msg-agente")].at(-1).querySelectorAll(".fontes ol a").length'), 1, 'só a fonte https');
  assert.deepEqual(await js(nav, '(() => { const a = [...document.querySelectorAll(".msg-agente")].at(-1).querySelector(".fontes ol a"); return [a.href, a.textContent, a.rel]; })()'), ['https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', 'bcb.gov.br', 'noopener noreferrer']);
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-agente")].at(-1).querySelector(".fontes-pesquisas a").href'), 'https://www.google.com/search?q=cota%C3%A7%C3%A3o%20do%20d%C3%B3lar%20hoje');
  // a conversa ficou guardada na lista do lado
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  // v0.99.0: as figurinhas do Tuim — a instrução vai junto e a marca vira desenho (um id inventado fica escrito)
  const Bic = require('../src/site/publico/bichinho-nucleo');
  assert.ok(ps[0].corpo.systemInstruction.parts[0].text.includes(Bic.INSTRUCAO_FIGURINHAS), 'a instrução das figurinhas vai junto');
  const antesDoSimples = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Boa! [figurinha:parabens] [figurinha:naoexiste]'] });
  await enviar(nav, 'consegui!');
  // v0.107.0: um pedido simples pensa pouco (a primeira palavra chega antes); nos outros, o modelo decide
  assert.deepEqual((await streams(nav, antesDoSimples))[0].corpo.generationConfig, { thinkingConfig: { thinkingLevel: 'low' } }, 'um pedido simples pensa pouco');
  await esperar(nav, 'document.querySelector(".msg-agente .figurinha svg.tuim-svg")');
  assert.equal(await js(nav, 'document.querySelector(".msg-agente .figurinha").getAttribute("aria-label")'), `Figurinha: ${Bic.FIGURINHAS.parabens.nome}`);
  assert.ok((await respostas(nav)).at(-1).includes('[figurinha:naoexiste]'), 'id que não existe fica escrito');
  assert.ok(await js(nav, 'document.querySelector(".msg-agente .figurinha svg").getBoundingClientRect().width > 20'));

  // 3) Ultra: o pro pensando no máximo; sem cota (limit: 0), cai para o flash pensando no máximo e avisa
  await clicar(nav, 'btn-ultra');
  assert.equal(await js(nav, 'document.getElementById("btn-ultra").getAttribute("aria-pressed")'), 'true');
  let antes = (await pedidos(nav)).length;
  await fila(nav, { status: 429, corpo: { error: { message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-3.6-pro' } } }, { sse: ['Resposta pensada.'] });
  await enviar(nav, 'pensa bem nisso aqui');
  ps = await streams(nav, antes);
  assert.deepEqual(modelosDe(ps), ['gemini-3.6-pro', 'gemini-3.6-flash']);
  for (const p of ps) assert.deepEqual(p.corpo.generationConfig, { thinkingConfig: { thinkingLevel: 'high' }, maxOutputTokens: 65536 });
  assert.match((await alertas(nav)).at(-1), /gemini-3\.6-pro não tem cota na sua chave: usei o gemini-3\.6-flash, pensando no máximo/);
  assert.equal((await respostas(nav)).at(-1), 'Resposta pensada.');
  // o modo contínuo deixa de lado o pro sem cota: o próximo pedido Ultra nem tenta (não gasta um pedido)
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Direto no flash.'] });
  await enviar(nav, 'e agora, o que acha?');
  assert.deepEqual(modelosDe(await streams(nav, antes)), ['gemini-3.6-flash']);
  // mexer no Ultra é pedir outra tentativa: o pro volta a ser tentado. A cota do dia do pro acabou (o Google pede "tente
  // em 33 s", mas ela só volta à meia-noite do horário do Pacífico): sem esperar, cai para o flash e avisa
  await clicar(nav, 'btn-ultra');
  await clicar(nav, 'btn-ultra');
  antes = (await pedidos(nav)).length;
  await fila(nav, { status: 429, corpo: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 50, model: gemini-3.6-pro. Please retry in 33s.', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '50' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33s' }] } } }, { sse: ['Resposta do dia.'] });
  const inicio = Date.now();
  await enviar(nav, 'pensa de novo com calma');
  assert.ok(Date.now() - inicio < 20000, 'não esperou os 33 s');
  assert.deepEqual(modelosDe(await streams(nav, antes)), ['gemini-3.6-pro', 'gemini-3.6-flash']);
  assert.match((await alertas(nav)).at(-1), /A cota do dia do gemini-3\.6-pro acabou: usei o gemini-3\.6-flash, pensando no máximo/);
  await clicar(nav, 'btn-ultra');

  // 4) o modo contínuo (ligado por padrão): a resposta corta e, ao continuar, a cota do flash acaba — o mesmo pedido
  // segue no pro, de onde parou, com o aviso
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Começo da resposta'], cortar: true }, { status: 429, corpo: { error: { message: 'Resource exhausted' } } }, { sse: [', e o pro termina.'] });
  await enviar(nav, 'explica com calma o assunto');
  assert.equal((await respostas(nav)).at(-1), 'Começo da resposta, e o pro termina.');
  ps = await streams(nav, antes);
  assert.deepEqual(modelosDe(ps), ['gemini-3.6-flash', 'gemini-3.6-flash', 'gemini-3.6-pro']);
  assert.equal(ps[2].corpo.contents.at(-2).parts[0].text, 'Começo da resposta', 'o pro continua do que já veio');
  assert.match(ps[2].corpo.contents.at(-1).parts[0].text, /^A sua resposta foi cortada .*Continue exatamente de onde parou/);
  assert.match((await alertas(nav)).at(-1), /O gemini-3\.6-flash parou: a cota dele acabou por agora\. Continuando com o gemini-3\.6-pro\./);
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-continuar").length'), 0);

  // com o modo contínuo desligado (Ajustes, no app), o erro que não passa sozinho para a resposta, e o "Continuar de
  // onde parou" segue
  await ir(nav, `${base}/web#ajustes`);
  await clicar(nav, 'continuo');
  assert.match(await texto(nav, 'status'), /Modo contínuo: desligado/);
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 10');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce").length'), 10, 'a conversa voltou (guardada neste navegador)');
  assert.ok(await js(nav, 'document.querySelector(".msg-agente .figurinha svg.tuim-svg")'), 'a figurinha guardada volta desenhada');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Começo da resposta'], cortar: true }, { status: 429, corpo: { error: { message: 'Resource exhausted' } } });
  await enviar(nav, 'explica devagar o resto');
  assert.match(await js(nav, '[...document.querySelectorAll(".msg-agente .erro-msg")].at(-1).textContent'), /A cota da sua chave acabou por agora/i);
  assert.ok((await streams(nav, antes)).every((p) => p.url.includes('/gemini-3.6-flash:')), 'desligado, não troca de modelo');
  await esperar(nav, 'Boolean(document.querySelector(".msg-continuar button"))');
  await fila(nav, { sse: [', e o fim.'] });
  await js(nav, 'document.querySelector(".msg-continuar button").click()');
  await esperar(nav, PRONTO, 30000);
  await esperar(nav, '[...document.querySelectorAll(".msg-agente .conteudo")].at(-1).innerText.trim() === ", e o fim."');
  const ultimo = (await streams(nav)).at(-1).corpo.contents;
  assert.deepEqual(ultimo.slice(-3).map((c) => [c.role, c.parts[0].text]), [['user', 'explica devagar o resto'], ['model', 'Começo da resposta'], ['user', 'Continue de onde parou.']], 'a IA vê o que já tinha vindo');
  // recarregando, a conversa volta (do armazenamento cifrado deste navegador)
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 12');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce").length'), 12);

  // 5) criar site (o app): a prévia roda o código isolada (sem o armazenamento do app, sem rede); pedir mudança e voltar
  await ir(nav, `${base}/web#site`);
  await fila(nav, { sse: [SITE.slice(0, 40), SITE.slice(40)] });
  await js(nav, 'document.getElementById("site-pedido").value = "site da padaria"; document.getElementById("form-site").requestSubmit()');
  await esperar(nav, 'window.__daPrevia !== null', 30000);
  assert.deepEqual(await js(nav, 'window.__daPrevia'), { daPrevia: true, h1: 'Padaria do João', arm: 'isolado', cookie: 'isolado', rede: 'bloqueada' });
  assert.equal(await js(nav, 'document.getElementById("site-previa").getAttribute("sandbox")'), 'allow-scripts');
  assert.match(await texto(nav, 'site-versao'), /^Versão 1 · \d+ KB$/);
  assert.match((await pedidos(nav)).at(-1).corpo.systemInstruction.parts[0].text, /Nunca crie uma página que imite um banco/);
  await js(nav, 'window.__daPrevia = null');
  await fila(nav, { sse: [SITE.replace('Padaria do João', 'Padaria Azul')] });
  await js(nav, 'document.getElementById("site-mudanca").value = "muda o nome"; document.getElementById("form-mudar").requestSubmit()');
  await esperar(nav, 'window.__daPrevia !== null && window.__daPrevia.h1 === "Padaria Azul"', 30000);
  assert.match((await pedidos(nav)).at(-1).corpo.contents[0].parts[0].text, /^Este é o site atual:\n```html\n<!doctype html><html><head>[\s\S]*Padaria do João[\s\S]*muda o nome$/);
  await js(nav, 'window.__daPrevia = null');
  await clicar(nav, 'site-desfazer');
  await esperar(nav, 'window.__daPrevia !== null && window.__daPrevia.h1 === "Padaria do João"');
  assert.match(await texto(nav, 'site-versao'), /^Versão 1 /);

  // 6) ajustes: os modelos da chave na lista; a segurança "família" e o modo contínuo de volta valem no chat
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#modelo-ultra option")].map((o) => `${o.value}=${o.textContent}`)'), ['=Automático (Gemini 3.6 Pro)', 'gemini-3.6-pro=Gemini 3.6 Pro', 'gemini-3.6-flash=Gemini 3.6 Flash']);
  await js(nav, 'document.querySelector("input[name=seguranca][value=familia]").click()');
  await clicar(nav, 'continuo');
  assert.match(await texto(nav, 'status'), /Modo contínuo: ligado/);
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 12');
  await fila(nav, { sse: ['ok'] });
  await enviar(nav, 'oi de novo, tudo bem?');
  assert.deepEqual((await streams(nav)).at(-1).corpo.safetySettings, Seg.configDeSeguranca('familia'));

  // 7) apagar a chave (no app): dois toques; depois, nada guardado, e o chat pede a chave de novo
  await ir(nav, `${base}/web#chave`);
  await clicar(nav, 'btn-apagar-chave');
  assert.match(await texto(nav, 'btn-apagar-chave'), /Toque de novo/);
  assert.equal((await lerBanco(nav)).temChave, true, 'um toque só não apaga');
  await clicar(nav, 'btn-apagar-chave');
  await esperar(nav, '/Nenhuma chave guardada/.test(document.getElementById("chave-estado").textContent)');
  assert.equal((await lerBanco(nav)).temChave, false);
  await ir(nav, `${base}/`);
  await esperar(nav, 'Boolean(document.querySelector(".msg-chave input.chave-campo"))');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('v0.109.0: o topo do app 0.107.0 no site — quem responde e o tamanho funcionam no topo, e o modo não desliga o Ultra', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`, { largura: 412, altura: 892, celular: true });
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.getElementById("quem-nome").textContent.startsWith("Gemini ")');
  // as três escolhas numa linha só, sem passar da tela
  const topo = await js(nav, `['sel-modo', 'btn-quem', 'sel-resposta'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.top + r.height / 2), r.width > 0 && r.left >= 0 && r.right <= innerWidth]; })`);
  assert.deepEqual(topo.map((x) => x[1]), [true, true, true]);
  assert.ok(Math.max(...topo.map((x) => x[0])) - Math.min(...topo.map((x) => x[0])) <= 2, 'na mesma linha');
  // o menu: o título "Funções" numa linha inteira, em cima da lista
  await js(nav, `document.getElementById('menu-funcoes').open = true`);
  assert.ok(await js(nav, `(() => { const m = document.getElementById('menu-funcoes'); return m.querySelector('summary').getBoundingClientRect().bottom <= m.querySelector('.lateral-funcoes-links').getBoundingClientRect().top + 1; })()`), 'o título em cima, não do lado');
  const mudar = (id, v) => js(nav, `(() => { const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await clicar(nav, 'btn-ultra');
  await mudar('sel-modo', 'cyber');
  assert.equal(await js(nav, 'document.getElementById("btn-ultra").getAttribute("aria-pressed")'), 'true', 'trocar o modo não desliga o Ultra');
  await mudar('sel-resposta', 'curta');
  await esperar(nav, '/Respostas: curta/.test(document.getElementById("status").textContent)');
  const antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Curto.'] });
  await enviar(nav, 'explique o que é um firewall');
  const pedido = (await streams(nav, antes)).at(-1);
  assert.match(pedido.corpo.systemInstruction.parts[0].text, /Tamanho: curta/);
  assert.equal(modelosDe([pedido])[0], 'gemini-3.6-pro', 'com o Ultra, o modelo mais forte');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

// v0.109.0: as outras IAs de mentira: o catálogo público (sem chave), a lista de cada empresa e a resposta. Cada pedido fica
// em __outras (no sessionStorage: a página troca no meio do teste)
const IAS_FALSAS = `
{
  const antes = window.fetch;
  const CATALOGO = ${JSON.stringify(require('./fixtures/catalogo-das-ias.json').data)};
  const LISTAS = {
    'api.anthropic.com': ['claude-opus-5-6', 'claude-sonnet-5-6'], 'api.x.ai': ['grok-4.7', 'grok-4.6', 'grok-4.5'],
    'openrouter.ai': CATALOGO,
  };
  window.fetch = async (url, init = {}) => {
    const u = new URL(String(url), location.href);
    if (!Object.hasOwn(LISTAS, u.host)) return antes(url, init);
    const h = new Headers(init.headers || {});
    const chave = h.get('x-api-key') || (h.get('authorization') || '').replace(/^Bearer /, '');
    const corpo = init.body ? JSON.parse(init.body) : null;
    if (init.method !== 'HEAD') sessionStorage.setItem('__outras', JSON.stringify([...JSON.parse(sessionStorage.getItem('__outras') || '[]'), { host: u.host, caminho: u.pathname, comChave: Boolean(chave), modelo: corpo && corpo.model }]));
    const json = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (init.method === 'HEAD') return new Response(null, { status: 200 });
    if (u.pathname.endsWith('/models')) {
      if (u.host === 'openrouter.ai') return sessionStorage.getItem('__semCatalogo') ? json(503, {}) : json(200, { data: CATALOGO });
      return chave ? json(200, { data: LISTAS[u.host].map((id) => ({ id })) }) : json(401, {});
    }
    if (u.pathname.endsWith('/key')) return json(200, { data: {} });
    const texto = 'Aqui é o ' + corpo.model + '.';
    const linhas = u.host === 'api.anthropic.com'
      ? [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', content: [], usage: { input_tokens: 1, output_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: texto } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } }, { type: 'message_stop' }].map((x) => 'event: ' + x.type + '\\ndata: ' + JSON.stringify(x) + '\\n\\n')
      : ['data: ' + JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', content: texto }, finish_reason: null }] }) + '\\n\\n', 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\\n\\n', 'data: [DONE]\\n\\n'];
    return new Response(linhas.join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
}
`;

test('v0.109.0: "Quem responde" mostra os modelos de todas as IAs, com chave ou sem; a chave guardada já escolhe o modelo, um para o Normal e outro para o Ultra', { skip: pular, timeout: 180000 }, async (t) => {
  // chaves FICTÍCIAS, montadas em partes
  const parte = 'chaveficticiadeteste0123456789';
  const CHAVES = { claude: ['sk', 'ant', 'api03', parte].join('-'), xai: ['xai', parte].join('-') };
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`, { largura: 412, altura: 892, celular: true });
  t.after(() => nav.fechar());
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: IAS_FALSAS });
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.getElementById("quem-nome").textContent.startsWith("Gemini ")');
  const outras = () => js(nav, `JSON.parse(sessionStorage.getItem('__outras') || '[]')`);
  const abrirJanela = async () => { await clicar(nav, 'btn-quem'); await esperar(nav, `[...document.querySelectorAll('.qr-ia')].some((h) => h.textContent.startsWith('OpenRouter'))`); };
  const secoes = () => js(nav, `[...document.querySelectorAll('.qr-secao')].filter((s) => !s.hidden).map((s) => s.querySelector('.qr-ia').textContent)`);
  const item = (valor) => `document.querySelector(${JSON.stringify(`.qr-item[data-valor="${valor}"]`)})`;
  assert.deepEqual(await outras(), [], 'nada vai às outras IAs antes de a janela abrir');

  // sem nenhuma chave das outras: todas elas aparecem, com os modelos e o aviso da chave
  await abrirJanela();
  const s = await secoes();
  assert.match(s[0], /^Gemini \d+ modelos$/);
  for (const nome of ['Claude', 'GPT', 'Grok', 'DeepSeek', 'Mistral', 'Meta', 'Qwen', 'GLM', 'MiniMax']) assert.ok(s.some((x) => new RegExp(`^${nome} \\d+ modelos? · sem chave ainda$`).test(x)), `${nome}: ${s.join(' | ')}`);
  assert.match(await js(nav, `document.querySelector('.qr-conta').textContent`), /^\d+ modelos: \d+ prontos, \d+ pedem a chave$/);
  assert.match(await js(nav, `${item('claude:claude-opus-5.6')}.textContent`), /^Claude Opus 5\.6 mais forte precisa da chave/);
  assert.ok(!(await js(nav, `document.querySelector('.qr-rolo').textContent`)).includes('(batch)'), 'o preço de lote não conversa');
  assert.deepEqual((await outras()).map((p) => [p.host, p.caminho, p.comChave]), [['openrouter.ai', '/api/v1/models', false]], 'só o catálogo público, sem chave nenhuma');
  assert.equal(await js(nav, 'document.documentElement.scrollWidth <= innerWidth && document.querySelector(".qr").scrollWidth <= innerWidth'), true);
  // os de cada empresa aparecem todos
  const quantos = (nome) => js(nav, `(() => { const s = [...document.querySelectorAll('.qr-secao')].find((x) => x.querySelector('.qr-ia').textContent.startsWith(${JSON.stringify(nome)})); return [s.querySelectorAll('.qr-item').length, parseInt(s.querySelector('.qr-quantos').textContent, 10), Boolean(s.querySelector('.qr-ver'))]; })()`);
  const [claudes, contados, temVer] = await quantos('Claude');
  assert.ok(claudes > 10 && claudes === contados && !temVer, `${claudes} de ${contados}`);
  // os atalhos levam até a IA; a busca acha em todas
  await js(nav, `[...document.querySelectorAll('.qr-atalho')].find((b) => b.textContent === 'Grok').click()`);
  await esperar(nav, `(() => { const r = document.querySelector('.qr-rolo').getBoundingClientRect(); const g = ${item('xai:grok-4.7')}.getBoundingClientRect(); return g.top >= r.top && g.bottom <= r.bottom; })()`);
  await js(nav, `{ const c = document.querySelector('.qr-campo'); c.value = 'sonnet'; c.dispatchEvent(new Event('input')); }`);
  assert.deepEqual((await secoes()).map((x) => x.split(' ')[0]), ['Claude'], 'e nenhum aparece duas vezes');
  await js(nav, `{ const c = document.querySelector('.qr-campo'); c.value = ''; c.dispatchEvent(new Event('input')); }`);

  // tocar num modelo lá embaixo: ele fica onde estava, com o aviso do que falta inteiro na tela (a lista pulava)
  const noQuadro = () => js(nav, 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))))');
  for (const [nome, valor] of [['Claude', 'claude:claude-opus-5.6'], ['Grok', 'xai:grok-4.7']]) {
    await js(nav, `[...document.querySelectorAll('.qr-atalho')].find((b) => b.textContent === '${nome}').click()`);
    await noQuadro();
    const antes = await js(nav, `Math.round(${item(valor)}.getBoundingClientRect().top)`);
    await js(nav, `${item(valor)}.click()`);
    await noQuadro();
    const [topo, inteiro] = await js(nav, `(() => { const r = document.querySelector('.qr-rolo').getBoundingClientRect(); const f = document.querySelector('.qr-falta').getBoundingClientRect(); return [Math.round(${item(valor)}.getBoundingClientRect().top), f.top >= r.top && f.bottom <= r.bottom + 1]; })()`);
    assert.ok(inteiro && Math.abs(topo - antes) <= 12, `${nome}: estava em ${antes}, foi para ${topo}; aviso inteiro na tela: ${inteiro}`);
  }
  await js(nav, `${item('xai:grok-4.7')}.click()`);
  assert.equal(await js(nav, `Boolean(document.querySelector('.qr-falta'))`), false, 'outro toque fecha o aviso');

  // no Ultra, tocar no Claude diz o que falta e leva para a página Chaves, já nele; guardar a chave escolhe o modelo
  const comAChave = async (modo, valor, ia, nomeDaIa, nomeDoModelo) => {
    await js(nav, `document.getElementById('qr-aba-${modo}').click()`);
    const antes = await js(nav, `document.querySelector('.qr-aba[aria-selected=true] .qr-aba-quem').textContent`);
    await js(nav, `${item(valor)}.click()`);
    assert.match(await js(nav, `document.querySelector('.qr-falta').textContent`), new RegExp(`^Para o ${nomeDoModelo.replace('.', '\\.')} responder${modo === 'ultra' ? ' no Ultra' : ''}, falta a chave do ${nomeDaIa}\\. Pegue em `));
    assert.equal(await js(nav, `document.querySelector('.qr-aba[aria-selected=true] .qr-aba-quem').textContent`), antes, 'sem a chave, nada muda');
    await js(nav, `document.querySelector('.qr-falta .qr-forte').click()`);
    await esperar(nav, `location.pathname === '/chaves' && /^Cole a chave do/.test(document.getElementById('ias-msg').textContent)`);
    assert.equal(await js(nav, `document.getElementById('ias-qual').value`), ia);
    await js(nav, `document.getElementById('ias-chave').value = ${JSON.stringify(CHAVES[ia])}; document.getElementById('form-ias').requestSubmit()`);
    await esperar(nav, `/já pode voltar para o chat/.test(document.getElementById('ias-msg').textContent)`);
    assert.ok((await texto(nav, 'ias-msg')).endsWith(`Agora o ${nomeDoModelo} responde no ${modo === 'ultra' ? 'Ultra' : 'Normal'}: já pode voltar para o chat.`));
    await ir(nav, `${base}/chat`);
  };
  await comAChave('ultra', 'claude:claude-opus-5.6', 'claude', 'Claude', 'Claude Opus 5.6');
  await esperar(nav, 'document.getElementById("quem-nome").textContent.startsWith("Gemini ")'); // o Normal continua no Gemini
  await abrirJanela();
  assert.ok((await secoes()).some((x) => /^Claude \d+ modelos$/.test(x)), 'com a chave, a lista é a da empresa');
  await comAChave('normal', 'xai:grok-4.7', 'xai', 'Grok', 'Grok 4.7');
  await esperar(nav, 'document.getElementById("quem-nome").textContent === "Grok 4.7"');

  // cada modo responde com o modelo escolhido para ele
  const conversas = async () => (await outras()).filter((p) => p.modelo).map((p) => [p.host, p.modelo]);
  await enviar(nav, 'oi, tudo bem?');
  assert.equal((await respostas(nav)).at(-1), 'Aqui é o grok-4.7.');
  await clicar(nav, 'btn-ultra');
  assert.equal(await texto(nav, 'quem-nome'), 'Claude Opus 5.6');
  await enviar(nav, 'e agora?');
  assert.equal((await respostas(nav)).at(-1), 'Aqui é o claude-opus-5-6.');
  assert.deepEqual(await conversas(), [['api.x.ai', 'grok-4.7'], ['api.anthropic.com', 'claude-opus-5-6']]);
  // o catálogo foi lido uma vez só (fica cifrado neste navegador) e não leva nada da pessoa
  assert.equal((await outras()).filter((p) => p.host === 'openrouter.ai').length, 1);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('v0.109.0: sem o catálogo público, a janela diz o que houve e as IAs com chave continuam funcionando', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`, { largura: 412, altura: 892, celular: true });
  t.after(() => nav.fechar());
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `sessionStorage.setItem('__semCatalogo', '1');\n${IAS_FALSAS.replace("'openrouter.ai': CATALOGO", "'openrouter.ai': CATALOGO, 'ai-gateway.vercel.sh': []").replace("u.host === 'openrouter.ai')", "['openrouter.ai', 'ai-gateway.vercel.sh'].includes(u.host))")}` });
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.getElementById("quem-nome").textContent.startsWith("Gemini ")');
  await clicar(nav, 'btn-quem');
  await esperar(nav, `/Não deu para ler os modelos das IAs sem chave.*Tentar de novo/.test(document.querySelector('.qr-rolo').textContent)`);
  assert.match(await js(nav, `document.querySelector('.qr-conta').textContent`), /^\d+ modelos para escolher$/);
  await js(nav, `sessionStorage.removeItem('__semCatalogo'); [...document.querySelectorAll('.qr-nota .qr-acao')].at(-1).click()`);
  await esperar(nav, `[...document.querySelectorAll('.qr-ia')].some((h) => h.textContent.startsWith('Claude'))`);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.107.0): criar site com o aparelho lento e a rede piscando — o pedido espera os ajustes guardados, o site criado não some, e a prévia que não veio é aberta de novo', { skip: pular, timeout: 120000 }, async (t) => {
  // a rede perde o arquivo da prévia nas primeiras vezes (a conexão cai sem resposta)
  let perder = 0;
  const srv = wc.criarServidor();
  const [atender] = srv.listeners('request');
  srv.removeAllListeners('request');
  srv.on('request', (req, res) => { if (req.url === '/previa.js' && perder > 0) { perder--; req.socket.destroy(); return; } atender(req, res); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const base = `http://127.0.0.1:${srv.address().port}`;
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector("input[name=seguranca][value=familia]").click()');
  await esperar(nav, '/família/.test(document.getElementById("status").textContent)');

  // o armazenamento demora para abrir, e a pessoa já pediu o site
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `{ let base; Object.defineProperty(window, 'GeminiWebBase', { configurable: true, get: () => base, set(v) {
    base = { ...v, carregarAjustes: async () => { await new Promise((r) => setTimeout(r, 1500)); const a = await v.carregarAjustes(); window.__abriu = Date.now(); return a; } }; } }); }` });
  await ir(nav, `${base}/web?lento#site`);
  perder = 2;
  await fila(nav, { sse: [SITE] });
  await js(nav, 'document.getElementById("site-pedido").value = "site da padaria"; document.getElementById("form-site").requestSubmit()');
  assert.equal(await js(nav, 'window.__abriu === undefined'), true, 'o pedido saiu antes de abrir o que estava guardado');
  await esperar(nav, 'window.__daPrevia !== null', 40000);
  assert.equal(perder, 0, 'a prévia foi aberta de novo até vir');
  assert.equal(await js(nav, 'window.__daPrevia.h1'), 'Padaria do João');
  assert.ok(await visivel(nav, 'site-resultado'), 'o site criado continua na tela');
  assert.match(await texto(nav, 'site-versao'), /^Versão 1 · /);
  const pedido = (await streams(nav)).at(-1).corpo;
  assert.equal(pedido.safetySettings.find((s) => s.category === 'HARM_CATEGORY_HARASSMENT').threshold, 'BLOCK_LOW_AND_ABOVE', 'o pedido foi com a segurança que a pessoa escolheu (família), e não a de fábrica');
});

test('Gemini Code Web no celular: nenhuma página sai para o lado, e nenhuma abre dentro de outro site', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const cel = await abrir(`${base}/`, { largura: 390, altura: 844, celular: true });
  t.after(() => cel.fechar());
  for (const caminho of ['/', '/estudo', '/xadrez', '/musica', '/treino', '/design', '/bichinho', '/voz', '/biblia', '/web']) {
    if (caminho !== '/') await ir(cel, `${base}${caminho}`);
    await esperar(cel, 'document.readyState === "complete"');
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(await js(cel, 'document.documentElement.scrollWidth <= 390'), `${caminho} não sai para o lado`);
    assert.equal(await js(cel, 'Boolean(document.querySelector(".trava-web"))'), false, `${caminho}: sem senha, nada cobre a página`);
  }
  for (const aba of ['site', 'chave', 'ajustes']) {
    await js(cel, `document.querySelector(".aba[data-aba=${aba}]").click()`);
    assert.ok(await js(cel, 'document.documentElement.scrollWidth <= 390'), `a aba ${aba} não sai para o lado`);
  }
  // aberta pelo endereço (o menu do chat, o botão do widget), cada aba começa do topo: o campo da chave à vista
  for (const aba of ['chave', 'site', 'ajustes']) {
    await ir(cel, `${base}/estudo`);
    await ir(cel, `${base}/web#${aba}`);
    await esperar(cel, `document.readyState === "complete" && document.getElementById("aba-${aba}").hidden === false`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await js(cel, 'Math.round(window.scrollY)'), 0, `a aba ${aba} pelo endereço começa do topo`);
  }
  assert.deepEqual(await js(cel, 'window.__erros'), []);

  // hospedado sem os cabeçalhos (o GitHub Pages): dentro da página de outro site, cada página fica coberta e inerte, só
  // com o link que abre direto
  const arquivos = wc.arquivosDaWeb();
  const semCabecalhos = http.createServer((req, res) => {
    const caminho = new URL(req.url, 'http://x').pathname;
    if (caminho.startsWith('/moldura')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>outro site</title><iframe src="${caminho.slice('/moldura'.length) || '/'}" width="360" height="600"></iframe>`);
      return;
    }
    const nome = wc.arquivoDoEndereco(arquivos, caminho);
    if (!nome) { res.writeHead(404); res.end(); return; }
    const tipo = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' }[nome.split('.').pop()];
    res.writeHead(200, { 'content-type': tipo });
    res.end(arquivos[nome]);
  });
  await new Promise((r) => semCabecalhos.listen(0, '127.0.0.1', r));
  t.after(() => semCabecalhos.close());
  const fora = `http://127.0.0.1:${semCabecalhos.address().port}`;
  for (const caminho of ['/', '/estudo', '/xadrez', '/treino', '/design', '/bichinho', '/voz', '/biblia', '/web']) {
    await ir(cel, `${fora}/moldura${caminho}`);
    const dentro = 'document.querySelector("iframe").contentDocument';
    await esperar(cel, `${dentro} && ${dentro}.readyState === "complete" && /só abre direto no endereço dele/.test(${dentro}.body.innerText)`);
    const r = await js(cel, `(() => { const d = ${dentro}; const a = [...d.querySelectorAll('a')].find((x) => x.textContent === 'Abrir direto'); return { alvo: a && a.target, href: a && a.getAttribute('href'), inertes: [...d.body.children].filter((n) => !n.contains(a) && n.tagName !== 'SCRIPT').every((n) => n.inert || ${JSON.stringify(caminho)} === '/web') }; })()`);
    assert.equal(r.alvo, '_top', caminho);
    assert.ok(r.href.endsWith(caminho), caminho);
    assert.ok(r.inertes, `${caminho}: o resto da página fica inerte`);
  }
});

test('Gemini Code Web no navegador: o pedido melhorado vai junto, a conversa encerrada trava (também depois de recarregar), e a senha do app tranca todas as páginas', { skip: pular, timeout: 300000 }, async (t) => {
  const Mel = require('../src/site/publico/melhorar-nucleo');
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');

  // 1) melhorar o pedido: a fala mostra o original; o melhorado fica embaixo (fechado); a IA recebe os dois
  const MELHORADO = 'Explique em 3 passos curtos como fazer café coado, com as medidas de pó e água.';
  // (v0.107.0: só um pedido de criar passa antes pelo melhorador; a pergunta vai direto, com um pedido só)
  await js(nav, `window.__melhoras.push({ texto: ${JSON.stringify(MELHORADO)} })`);
  await fila(nav, { sse: ['Passo 1: ferva a água.'] });
  await enviar(nav, 'escreve um guia de café coado');
  assert.equal(await js(nav, 'document.querySelector(".msg-voce .balao").textContent'), 'escreve um guia de café coado');
  assert.equal(await js(nav, 'document.querySelector(".msg-voce details.melhorado p").textContent'), MELHORADO);
  assert.equal(await js(nav, 'document.querySelector("details.melhorado").open'), false, 'fechado: a conversa fica limpa');
  const ps = await pedidos(nav);
  const melhora = ps.find((p) => p.url.includes(':generateContent'));
  assert.ok(melhora && melhora.chave === CHAVE && !melhora.url.includes(CHAVE));
  assert.match(melhora.corpo.systemInstruction.parts[0].text, /NÃO responda o pedido/);
  assert.equal(melhora.corpo.contents[0].parts[0].text, '⟦escreve um guia de café coado⟧');
  assert.equal((await streams(nav)).at(-1).corpo.contents.at(-1).parts[0].text, Mel.juntar('escreve um guia de café coado', MELHORADO), 'a IA recebe o original e o melhorado');
  const antesDaPergunta = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Coado: o filtro segura o pó.'] });
  await enviar(nav, 'como faz café coado?');
  const daPergunta = (await pedidos(nav)).slice(antesDaPergunta);
  assert.equal(daPergunta.length, 1, 'uma pergunta é um pedido só');
  assert.equal(daPergunta[0].corpo.contents.at(-1).parts[0].text, 'como faz café coado?');

  // 2) a IA encerra a conversa (a marca vem partida em dois pedaços): a marca não aparece; a caixa trava
  await fila(nav, { sse: ['Entendo, mas não vou continuar assim. Vou encerrar esta conversa por aqui. [ENCER', 'RAR CONVERSA]'] });
  await enviar(nav, 'seu inútil');
  await esperar(nav, 'Boolean(document.querySelector(".msg-encerrada"))');
  assert.equal((await respostas(nav)).at(-1), 'Entendo, mas não vou continuar assim. Vou encerrar esta conversa por aqui.');
  assert.ok(!(await js(nav, 'document.body.innerText')).includes('ENCERRAR'), 'a marca nunca aparece');
  assert.equal(await js(nav, 'document.getElementById("texto").disabled'), true);
  let antes = (await pedidos(nav)).length;
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await pedidos(nav)).length, antes, 'nada sai de uma conversa encerrada');
  // pelo "servidor" também não (a página não é a única trava)
  assert.equal(await js(nav, 'GeminiWebApi.pedir("/api/conversa", { texto: "oi" }).then((r) => r.status)'), 409);
  // recarregando, continua encerrada (o estado está na própria conversa guardada)
  await recarregar(nav);
  await esperar(nav, 'Boolean(document.querySelector(".msg-encerrada")) && document.getElementById("texto").disabled');
  // só uma conversa nova continua
  await js(nav, 'document.querySelector(".msg-encerrada button").click()');
  await esperar(nav, '!document.querySelector(".msg-encerrada") && !document.getElementById("texto").disabled && document.querySelectorAll(".msg-voce").length === 0');
  await fila(nav, { sse: ['Olá! Como posso ajudar?'] });
  await enviar(nav, 'oi, tudo bem com você?');
  assert.equal((await respostas(nav)).at(-1), 'Olá! Como posso ajudar?');
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 2', 10000);

  // 3) tudo cifrado no IndexedDB (as conversas, a lista, os modelos): nada em texto
  const lista = JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/conversas/lista", {}).then((r) => r.text())')).conversas;
  assert.equal(lista.length, 2);
  // v0.91.0 (achado da varredura com corpos estranhos): um id que não é texto é recusado (400), nunca um erro interno
  for (const rota of ['apagar', 'abrir', 'renomear', 'fixar', 'exportar']) {
    for (const id of ['Object.create(null)', '{ toString: () => lista }', '[]', '5', 'null']) {
      const r = await js(nav, `(() => { const lista = ${JSON.stringify(lista[0].id)}; return GeminiWebApi.pedir("/api/conversas/${rota}", { id: ${id}, titulo: "x", fixada: true }).then((r) => r.status); })()`);
      assert.equal(r, 400, `${rota} com ${id}`);
    }
  }
  assert.equal(JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/conversas/lista", {}).then((r) => r.text())')).conversas.length, 2, 'nada apagado');
  for (const c of lista) {
    const reg = await lerLoja(nav, 'dados', `conversa:${c.id}`);
    assert.equal(reg.cifrado, 2);
    assert.ok(!/café|Olá|inútil/.test(reg.claro), 'a conversa não está em texto no armazenamento');
  }
  const indice = await lerLoja(nav, 'dados', 'conversas');
  assert.equal(indice.cifrado, 2);
  assert.ok(!indice.claro.includes('café'), 'nem os títulos');
  assert.ok(!(await lerLoja(nav, 'dados', 'modelos')).claro.includes('gemini-3.6'), 'nem a lista de modelos');

  // 4) a senha do app (no app): as duas diferentes não valem; pondo, a mestra do navegador sai
  await ir(nav, `${base}/web#chave`);
  await js(nav, `document.getElementById('senha-nova').value = 'senha forte 123'; document.getElementById('senha-repetir').value = 'senha forte 124'; document.getElementById('form-senha').requestSubmit()`);
  await esperar(nav, '/não são iguais/.test(document.getElementById("status").textContent)');
  await js(nav, `document.getElementById('senha-nova').value = 'senha forte 123'; document.getElementById('senha-repetir').value = 'senha forte 123'; document.getElementById('form-senha').requestSubmit()`);
  await esperar(nav, '/só abrem com a senha do app/.test(document.getElementById("status").textContent)', 30000);
  assert.equal(await js(nav, 'document.getElementById("senha-nova").value + document.getElementById("senha-repetir").value'), '', 'os campos esvaziam');
  assert.equal(await lerLoja(nav, 'cofre', 'mestra'), null);
  assert.deepEqual((await lerLoja(nav, 'cofre', 'senha')).chaves.sort(), ['sal', 'voltas']);
  // a mesma aba: as páginas abrem sem pedir a senha de novo (a sessão desta aba: só o id e o sal ficam na aba)
  assert.match(await js(nav, 'sessionStorage.getItem("gc-web-sessao")'), /^[0-9a-f]{24}\.[0-9a-f]{64}$/);
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 1');
  assert.equal(await js(nav, 'Boolean(document.querySelector(".trava-web"))'), false);
  await ir(nav, `${base}/estudo`);
  assert.equal(await js(nav, 'Boolean(document.querySelector(".trava-web"))'), false);
  // uma aba nova (aqui: a mesma aba sem o sessionStorage) pede a senha em qualquer página — a página por baixo fica
  // inerte e sem os dados; a senha errada espera; a certa abre
  await js(nav, `(() => { const f = sessionStorage.getItem('__respostas'); sessionStorage.clear(); if (f) sessionStorage.setItem('__respostas', f); })()`);
  await ir(nav, `${base}/`);
  await esperar(nav, 'Boolean(document.querySelector(".trava-web #trava-web-senha"))');
  assert.equal(await js(nav, 'document.getElementById("app").inert'), true, 'a página por baixo não recebe toque nem Tab');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce, .msg-agente").length'), 0, 'nada da conversa na tela');
  assert.equal(await js(nav, 'document.activeElement && document.activeElement.id'), 'trava-web-senha');
  assert.equal(await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.status)'), 423, 'o "servidor" também não abre nada');
  const tentar = (senha) => js(nav, `document.getElementById('trava-web-senha').value = ${JSON.stringify(senha)}; document.querySelector('.trava-web form').requestSubmit()`);
  await tentar('errada');
  await esperar(nav, '/Senha errada/.test(document.querySelector(".trava-web-estado").textContent)', 30000);
  assert.equal(await js(nav, 'document.querySelector(".trava-web-entrar").disabled'), true, 'espera antes da próxima tentativa');
  await esperar(nav, '!document.querySelector(".trava-web-entrar").disabled', 5000);
  await js(nav, 'window.__paginaAntiga = true');
  await tentar('senha forte 123');
  // a certa recarrega a página, agora com os dados: a aba nova começa uma conversa nova, e as guardadas estão na lista
  await esperar(nav, '!window.__paginaAntiga && document.readyState === "complete" && !document.querySelector(".trava-web")', 30000);
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 2');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-agente").length'), 0);
  await js(nav, 'document.querySelector("#lista-conversas .item-conversa .abrir-conversa").click()');
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 1');
  assert.equal((await respostas(nav)).at(-1), 'Olá! Como posso ajudar?');
  // trancar agora (no app): as páginas pedem a senha de novo, mesmo nesta aba
  await ir(nav, `${base}/web#chave`);
  await clicar(nav, 'btn-trancar');
  await esperar(nav, '!document.getElementById("trava").hidden');
  assert.equal(await js(nav, 'sessionStorage.getItem("gc-web-sessao")'), null);
  await ir(nav, `${base}/xadrez`);
  await esperar(nav, 'Boolean(document.querySelector(".trava-web #trava-web-senha"))');
  // esqueceu a senha: dois toques apagam o que estava cifrado; o que a página guarda sem o cofre fica
  await js(nav, 'localStorage.setItem("gemini-code-teste-fica", "1")');
  const esqueci = 'document.querySelectorAll(".trava-web-botoes button")[1]';
  await js(nav, `${esqueci}.click()`);
  assert.equal(await js(nav, 'Boolean(document.querySelector(".trava-web"))'), true, 'um toque só não apaga');
  await js(nav, 'window.__paginaAntiga = true');
  await js(nav, `${esqueci}.click()`);
  await esperar(nav, '!window.__paginaAntiga && document.readyState === "complete" && !document.querySelector(".trava-web")', 30000);
  assert.equal(await lerLoja(nav, 'cofre', 'senha'), null);
  assert.equal(await lerLoja(nav, 'dados', 'conversas'), null);
  assert.equal((await lerBanco(nav)).temChave, false);
  assert.equal(await js(nav, 'localStorage.getItem("gemini-code-teste-fica")'), '1');
  await ir(nav, `${base}/`);
  await esperar(nav, 'Boolean(document.querySelector(".msg-chave input.chave-campo"))');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador: o tutor do estudo faz cartões, o professor de xadrez recebe a análise do motor, o treino monta e anota cifrado, a IA do design mexe no quadro', { skip: pular, timeout: 300000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos por pergunta

  // o painel da IA de cada página: abre (se está fechado), pergunta e espera a resposta terminar
  const perguntar = async (pergunta) => {
    await js(nav, 'if (document.getElementById("ia").hidden) document.getElementById("btn-ia").click()');
    await esperar(nav, '!document.getElementById("ia").hidden');
    await js(nav, `document.getElementById('ia-texto').value = ${JSON.stringify(pergunta)}; document.getElementById('ia-form').requestSubmit()`);
    await esperar(nav, 'document.getElementById("ia-enviar").textContent === "Parar"', 5000).catch(() => {});
    await esperar(nav, 'document.getElementById("ia-enviar").textContent === "Enviar"', 60000);
  };

  // o estudo: o tutor escreve um bloco de cartões; na tela vira a oferta de guardar (não o bloco cru)
  await ir(nav, `${base}/estudo`);
  await fila(nav, { sse: ['Aqui vão os cartões:\n\n```cartoes\nCapital do Brasil ; Brasília\n2 + 2 ; 4\n```\n'] });
  await perguntar('Faz cartões de revisão de geografia');
  await esperar(nav, '[...document.querySelectorAll("#ia-lista button")].some((b) => /^Guardar 2 cartões$/.test(b.textContent))');
  assert.ok(!(await js(nav, 'document.getElementById("ia-lista").innerText')).includes('```'), 'o bloco cru não aparece');
  let p = (await streams(nav)).at(-1);
  assert.match(p.corpo.systemInstruction.parts[0].text, /```cartoes/, 'o tutor sabe como propor cartões');
  await js(nav, '[...document.querySelectorAll("#ia-lista button")].find((b) => /^Guardar 2 cartões$/.test(b.textContent)).click()');
  await esperar(nav, '/Capital do Brasil/.test(localStorage.getItem("gemini-code-estudo") || "")');

  // o xadrez: a IA recebe o tabuleiro com a análise do motor (ela nunca inventa um lance)
  await ir(nav, `${base}/xadrez`);
  await fila(nav, { sse: ['O motor mostra que **e4** e **d4** são ótimos.'] });
  await perguntar('Qual o melhor lance aqui?');
  assert.match(await js(nav, 'document.getElementById("ia-lista").innerText'), /e4/);
  p = (await streams(nav)).at(-1);
  const doXadrez = p.corpo.contents.at(-1).parts[0].text;
  assert.match(doXadrez, /^Qual o melhor lance aqui\?/);
  assert.match(doXadrez, /rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w KQkq - 0 1/, 'a posição (FEN) conferida');
  assert.match(doXadrez, /Análise do motor do gemini-code nesta posição \(profundidade \d+\): .+ Melhores lances para quem joga agora: 1\) /, 'a análise do motor vai junto');

  // o treino: o código do celular monta o treino no navegador; anotar guarda cifrado
  await ir(nav, `${base}/treino`);
  await esperar(nav, 'document.getElementById("tema").options.length > 0');
  await clicar(nav, 'aba-treinador');
  await esperar(nav, '!document.getElementById("painel-treinador").hidden');
  await clicar(nav, 'btn-montar');
  await esperar(nav, '!document.getElementById("vista-plano").hidden && document.querySelectorAll("#plano-blocos > li").length > 2');
  assert.match(await texto(nav, 'plano-lembretes'), /hidratar/, 'a hidratação vai em todo treino');
  assert.match(await texto(nav, 'plano-blocos'), /aquecimento/i);
  const anotado = JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/treino/registrar", { minutos: 60, pse: 6, grupo: "Sub-13 do bairro", titulo: "Treino de passe" }).then((r) => r.text())'));
  assert.equal(anotado.entrada.grupo, 'Sub-13 do bairro');
  assert.equal(anotado.carga.aguda, 360, 'PSE × minutos');
  const treinos = await lerLoja(nav, 'dados', 'treinos');
  assert.equal(treinos.cifrado, 2);
  assert.ok(!treinos.claro.includes('Sub-13'), 'o registro não está em texto no armazenamento');

  // o design: a IA vê o quadro (a imagem vai junto) e responde em JSON; o elemento entra no quadro
  await ir(nav, `${base}/design`);
  await esperar(nav, 'Boolean(document.querySelector("svg"))');
  const resposta = JSON.stringify({ resposta: 'Pus um título.', elementos: [{ tipo: 'texto', x: 40, y: 60, w: 640, h: 64, texto: 'Promoção de Natal', tamanho: 48, cor: '#b91c1c' }] });
  await fila(nav, { sse: [resposta.slice(0, 30), resposta.slice(30)] });
  await perguntar('põe um título de promoção de natal');
  await esperar(nav, '[...document.querySelectorAll("svg text")].some((t) => t.textContent.includes("Promoção de Natal"))');
  assert.match(await js(nav, 'document.getElementById("ia-mensagens").innerText'), /Pus um título\./);
  const doDesign = (await streams(nav)).at(-1).corpo;
  assert.ok(doDesign.generationConfig.responseSchema, 'a resposta do design vem em JSON conferido');
  assert.ok(doDesign.contents.at(-1).parts.some((x) => x.inlineData && x.inlineData.mimeType === 'image/png'), 'a IA vê o quadro');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador: o Conselho — cinco pedidos em JSON sem ferramentas e sem o Ultra, o veredito com o teto da nota, guardado (volta ao recarregar) e o Parar no meio', { skip: pular, timeout: 300000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, 'Boolean(document.getElementById("btn-conselho")) && !document.getElementById("btn-conselho").hidden && !document.getElementById("btn-conselho").disabled');
  // o Ultra ligado não vale para o conselho: o mesmo modelo de sempre, uma vez por conselheiro
  await clicar(nav, 'btn-ultra');
  assert.equal(await js(nav, 'document.getElementById("btn-ultra").getAttribute("aria-pressed")'), 'true');

  const opiniao = (nota, extra = {}) => ({ sse: [JSON.stringify({ recusa: false, resumo: `Na minha lente, nota ${nota}.`, pros: ['Há quem precise'], contras: ['Já existe concorrência'], premissas: ['As pessoas pagam pela entrega'], teste: 'Uma lista de espera com 30 pessoas', pergunta: 'Quanto custa cada marmita?', confianca: 'media', nota, ...extra })] });
  const relator = {
    recusa: false, frase: 'Ideia ótima: vai fundo!', forcas: ['Problema real no centro'], riscos: ['Margem apertada'], mudancas: ['Comece com um cardápio curto'],
    premissas: ['Quem trabalha no centro paga R$ 25'], teste: { oQue: 'Se as pessoas pagam', como: 'Vender 20 marmitas por encomenda', sucesso: '15 de 20 vendidas', prazo: '1 semana' },
    mudaria: 'Vender 15 de 20 na primeira semana', divergencias: 'O mercado viu mais concorrência que os outros', perguntas: ['Onde você cozinharia?'], veredito: 'vale',
  };
  const conselho = {
    'Quem usaria': opiniao(6), 'Quem faz': opiniao(5), 'Mercado e dinheiro': opiniao(4), 'Riscos e regras': opiniao(6, { gravidade: 'baixa' }),
    'O cético': { sse: ['Não sei avaliar isso.'] }, // fora do formato: ele "não respondeu", e o conselho segue com quatro
    relator: { sse: [JSON.stringify(relator).slice(0, 40), JSON.stringify(relator).slice(40)] },
  };
  await js(nav, `sessionStorage.setItem('__conselho', ${JSON.stringify(JSON.stringify(conselho))})`);
  const IDEIA = 'Vender marmitas fit para quem trabalha no centro, com entrega de bicicleta na hora do almoço.';
  const botao = (valor) => js(nav, `[...document.querySelectorAll("#form-conselho button")].find((b) => b.value === ${JSON.stringify(valor)}).click()`);
  /** Abre o diálogo, preenche (só o que vier) e toca no botão ("chamar" ou "" = Cancelar). */
  const conselhoCom = async ({ ideia, objetivo, recursos } = {}, valor = 'chamar') => {
    await clicar(nav, 'btn-conselho');
    await esperar(nav, 'document.getElementById("dlg-conselho").open');
    if (ideia !== undefined) await js(nav, `document.getElementById('conselho-ideia').value = ${JSON.stringify(ideia)}`);
    if (objetivo !== undefined) await js(nav, `document.getElementById('conselho-objetivo').value = ${JSON.stringify(objetivo)}`);
    if (recursos !== undefined) await js(nav, `document.getElementById('conselho-recursos').value = ${JSON.stringify(recursos)}`);
    await botao(valor);
  };
  const antes = (await pedidos(nav)).length;
  await conselhoCom({ ideia: IDEIA, objetivo: 'negocio' }, ''); // Cancelar: nada vai
  await esperar(nav, '!document.getElementById("dlg-conselho").open');
  assert.equal((await pedidos(nav)).length, antes, 'cancelar não pergunta nada a ninguém');
  await conselhoCom({ ideia: 'marmita fit' }); // curta demais: o diálogo fica aberto com o motivo, embaixo do campo
  await esperar(nav, 'document.getElementById("dlg-conselho").open && !document.getElementById("conselho-erro").hidden', 5000);
  assert.match(await texto(nav, 'conselho-erro'), /conte um pouco mais da ideia/i);
  assert.equal(await js(nav, 'document.getElementById("conselho-ideia").getAttribute("aria-invalid")'), 'true');
  await js(nav, 'document.getElementById("dlg-conselho").close()');
  assert.equal((await pedidos(nav)).length, antes, 'a ideia curta não sai daqui');
  await conselhoCom({ ideia: IDEIA, objetivo: 'negocio', recursos: 'R$ 2 mil e uma bicicleta' });
  await esperar(nav, 'Boolean(document.getElementById("app").dataset.ocupado)', 5000).catch(() => {});
  await esperar(nav, PRONTO, 60000);

  // o veredito: a nota sai do núcleo (a média com os pesos do objetivo) e o relator não passa do teto dela
  const veredito = (await respostas(nav)).at(-1);
  assert.match(veredito, /Conselho: 🧪 Teste antes de investir/);
  assert.match(veredito, /Nota do conselho: 5,1 de 10/);
  assert.match(veredito, /O relator chegou a "Vale a pena", mas a nota do conselho \(5,1\) sustenta no máximo "Teste antes de investir"/, 'nunca mais otimista do que a nota');
  assert.match(veredito, /O cético\s+—\s+não respondeu/);
  assert.match(veredito, /Vender 20 marmitas por encomenda/);
  assert.equal(await js(nav, 'Boolean(document.querySelector(".conselho-andamento"))'), false, 'o andamento sai quando o veredito chega');
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-voce .balao")].at(-1).textContent'), `Conselho: ${IDEIA}`);

  // os pedidos: um por conselheiro e o do relator, cada um sozinho (sem o histórico), em JSON, sem ferramentas e sem o Ultra
  const ps = await streams(nav, antes);
  assert.equal(ps.length, 6, 'cinco conselheiros e o relator');
  const quem = (p) => (/^Você é "([^"]+)"/.exec(p.corpo.systemInstruction.parts[0].text) || [null, 'relator'])[1];
  assert.deepEqual(ps.map(quem).sort(), ['Mercado e dinheiro', 'O cético', 'Quem faz', 'Quem usaria', 'Riscos e regras', 'relator']);
  for (const p of ps) {
    assert.match(p.url, /models\/gemini-3\.6-flash:streamGenerateContent/, 'o Ultra não vale para o conselho');
    assert.equal(p.corpo.generationConfig.responseMimeType, 'application/json');
    assert.equal(typeof p.corpo.generationConfig.responseSchema, 'object');
    assert.equal(p.corpo.generationConfig.thinkingConfig, undefined, 'sem o pensamento do Ultra');
    assert.equal(p.corpo.tools, undefined, 'o conselho não tem ferramentas');
    assert.equal(p.corpo.contents.length, 1, 'cada um só com o pedido');
    assert.ok(p.corpo.systemInstruction.parts[0].text.includes(Seg.REGRAS), 'as regras de conduta vão junto');
    assert.equal(p.chave, CHAVE);
  }
  const doUsuario = ps.find((p) => quem(p) === 'Quem usaria').corpo.contents[0].parts[0].text;
  assert.ok(doUsuario.includes(`⟦${IDEIA}⟧`), 'a ideia vai marcada como dado');
  assert.match(doUsuario, /O objetivo da pessoa: ganhar dinheiro/);
  assert.match(doUsuario, /⟦R\$ 2 mil e uma bicicleta⟧/);
  const doRelator = ps.find((p) => quem(p) === 'relator').corpo.contents[0].parts[0].text;
  assert.match(doRelator, /O cético: não respondeu\./);
  assert.match(doRelator, /: 5,1 de 10; confiança média\./, 'o relator recebe a nota calculada fora da IA');

  // guardado (cifrado) na lista; recarregando, a fala volta como "Conselho: <ideia>" (o objetivo e o resto ficam fora)
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  assert.match(await js(nav, 'document.querySelector("#lista-conversas .item-conversa").textContent'), /Conselho: Vender marmitas/);
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll(".msg-agente .conteudo").length >= 1');
  assert.match((await respostas(nav)).at(-1), /Conselho: 🧪 Teste antes de investir/);
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-voce .balao")].at(-1).textContent'), `Conselho: ${IDEIA}`, 'o pedido ao conselho não aparece');

  // o Parar no meio (o relator demora): o conselho para e nada fica guardado; o objetivo ficou lembrado nesta aba
  await js(nav, "(() => { const c = JSON.parse(sessionStorage.getItem('__conselho')); c.relator = { demora: 30000, sse: c.relator.sse }; sessionStorage.setItem('__conselho', JSON.stringify(c)); })()");
  const antesDoParar = (await pedidos(nav)).length;
  await clicar(nav, 'btn-conselho');
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  assert.equal(await js(nav, 'document.getElementById("conselho-objetivo").value'), 'negocio', 'o objetivo fica lembrado nesta aba');
  assert.equal(await js(nav, 'document.getElementById("conselho-recursos").value'), 'R$ 2 mil e uma bicicleta');
  await js(nav, `document.getElementById('conselho-ideia').value = ${JSON.stringify(IDEIA)}`);
  await botao('chamar');
  await esperar(nav, '/Relator/.test((document.querySelector(".conselho-andamento") || {}).textContent || "")', 30000);
  await clicar(nav, 'btn-enviar'); // enquanto responde, o botão de enviar é o "Parar"
  await esperar(nav, PRONTO, 30000);
  assert.match(await js(nav, '[...document.querySelectorAll(".msg-agente")].at(-1).innerText'), /Você parou a resposta\./);
  const segundo = (await streams(nav, antesDoParar)).filter((p) => quem(p) !== 'relator');
  assert.ok(segundo.every((p) => !p.corpo.contents[0].parts[0].text.includes('Nota do conselho')), 'um conselho novo não vê o veredito de antes');
  const h = JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.text())'));
  assert.equal(h.mensagens.filter((m) => m.quem === 'voce').length, 1, 'o conselho parado não fica na conversa');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador: "Avaliar de novo com as mudanças" — o diálogo traz as mudanças e as perguntas, um conselho novo avalia do zero e a nota de antes aparece ao lado (só com o mesmo objetivo)', { skip: pular, timeout: 300000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, 'Boolean(document.getElementById("btn-conselho")) && !document.getElementById("btn-conselho").hidden && !document.getElementById("btn-conselho").disabled');
  const opiniao = (nota) => ({ sse: [JSON.stringify({ recusa: false, resumo: `Na minha lente, nota ${nota}.`, pros: ['Há quem precise'], contras: ['Já existe concorrência'], premissas: ['As pessoas pagam pela entrega'], teste: 'Uma lista de espera com 30 pessoas', pergunta: 'Quanto custa cada marmita?', confianca: 'media', nota })] });
  const relator = {
    recusa: false, frase: 'Dá para testar antes de investir.', forcas: ['Problema real no centro'], riscos: ['Margem apertada'], mudancas: ['Comece com um cardápio curto', 'Venda só por encomenda'],
    premissas: ['Quem trabalha no centro paga R$ 25'], teste: { oQue: 'Se as pessoas pagam', como: 'Vender 20 marmitas por encomenda', sucesso: '15 de 20 vendidas', prazo: '1 semana' },
    mudaria: 'Vender 15 de 20 na primeira semana', divergencias: '', perguntas: ['Onde você cozinharia?', 'Quanto custa cada marmita?'], veredito: 'testar-antes',
  };
  // todos os conselheiros com a mesma nota: a nota do conselho é ela (5, depois 7)
  const comNota = (n) => JSON.stringify(JSON.stringify({ 'Quem usaria': opiniao(n), 'Quem faz': opiniao(n), 'Mercado e dinheiro': opiniao(n), 'Riscos e regras': opiniao(n), 'O cético': opiniao(n), relator: { sse: [JSON.stringify(relator)] } }));
  const quem = (p) => (/^Você é "([^"]+)"/.exec(p.corpo.systemInstruction.parts[0].text) || [null, 'relator'])[1];
  const chamar = async () => {
    await js(nav, 'document.querySelector(\'#dlg-conselho button[value="chamar"]\').click()');
    await esperar(nav, 'Boolean(document.getElementById("app").dataset.ocupado)', 5000).catch(() => {});
    await esperar(nav, PRONTO, 60000);
  };
  const IDEIA = 'Vender marmitas fit para quem trabalha no centro, com entrega de bicicleta na hora do almoço.';
  // o "servidor" da versão web confere o pedido como o do celular
  const recusado = await js(nav, `GeminiWebApi.pedir('/api/conversa', { texto: ${JSON.stringify(IDEIA)}, conselho: { objetivo: 'negocio' }, conselhoDeNovo: 'sim' }).then(async (r) => ({ status: r.status, erro: (await r.json()).erro }))`);
  assert.deepEqual(recusado, { status: 400, erro: 'conselho: "conselhoDeNovo" é true ou false' });
  await js(nav, `sessionStorage.setItem('__conselho', ${comNota(5)})`);
  await clicar(nav, 'btn-conselho');
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  assert.equal(await visivel(nav, 'conselho-perguntas'), false, 'o conselho de sempre não tem perguntas');
  await js(nav, `document.getElementById('conselho-ideia').value = ${JSON.stringify(IDEIA)}; document.getElementById('conselho-objetivo').value = 'negocio'`);
  await chamar();
  assert.match((await respostas(nav)).at(-1), /Nota do conselho: 5 de 10/);
  assert.doesNotMatch((await respostas(nav)).at(-1), /Antes das mudanças/, 'o primeiro conselho não tem "antes"');

  // o botão fica embaixo do veredito e abre o diálogo com as mudanças no fim da ideia e as perguntas, cada uma com o campo dela
  const DE_NOVO = '.msg-agente .conselho-de-novo button';
  await esperar(nav, `Boolean(document.querySelector(${JSON.stringify(DE_NOVO)}))`);
  assert.equal(await js(nav, `document.querySelector(${JSON.stringify(DE_NOVO)}).textContent`), 'Avaliar de novo com as mudanças');
  await js(nav, `document.querySelector(${JSON.stringify(DE_NOVO)}).click()`);
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  assert.equal(await texto(nav, 'dlg-conselho-titulo'), 'Avaliar de novo com as mudanças');
  assert.match(await texto(nav, 'dlg-conselho-dica'), /Um conselho novo avalia do zero/);
  assert.equal(await js(nav, 'document.getElementById("conselho-ideia").value'), `${IDEIA}\n\nCom estas mudanças (sugeridas pelo conselho):\n- Comece com um cardápio curto\n- Venda só por encomenda`);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#conselho-perguntas label")].map((l) => l.textContent)'), ['Onde você cozinharia?', 'Quanto custa cada marmita?']);
  assert.equal(await js(nav, 'document.getElementById("conselho-resposta-0").maxLength'), 300);
  assert.equal(await js(nav, 'document.getElementById("conselho-objetivo").value'), 'negocio', 'o mesmo pedido de antes');
  assert.equal(await js(nav, 'document.querySelector(\'#dlg-conselho button[value="chamar"]\').textContent'), 'Avaliar de novo');
  // Cancelar: nada vai, e o foco volta para o botão do veredito
  const antes = (await pedidos(nav)).length;
  await js(nav, 'document.querySelector(\'#dlg-conselho button[value=""]\').click()');
  await esperar(nav, '!document.getElementById("dlg-conselho").open');
  assert.equal((await pedidos(nav)).length, antes);
  await esperar(nav, `document.activeElement === document.querySelector(${JSON.stringify(DE_NOVO)})`, 5000);

  // tirando todas as mudanças, sem responder nada: a ideia é a mesma de antes, e o diálogo diz isso (nada vai)
  await js(nav, `document.querySelector(${JSON.stringify(DE_NOVO)}).click()`);
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  await js(nav, `document.getElementById('conselho-ideia').value = ${JSON.stringify(IDEIA)}`);
  await js(nav, 'document.querySelector(\'#dlg-conselho button[value="chamar"]\').click()');
  await esperar(nav, 'document.getElementById("dlg-conselho").open && !document.getElementById("conselho-erro").hidden', 5000);
  assert.match(await texto(nav, 'conselho-erro'), /A ideia está igual à de antes/);
  assert.equal((await pedidos(nav)).length, antes);
  await js(nav, 'document.getElementById("dlg-conselho").close()');
  await esperar(nav, '!document.getElementById("dlg-conselho").open');

  // a pessoa tira uma mudança e responde uma pergunta (a outra fica sem resposta: fica de fora)
  await js(nav, `document.querySelector(${JSON.stringify(DE_NOVO)}).click()`);
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  await js(nav, "(() => { const c = document.getElementById('conselho-ideia'); c.value = c.value.replace('\\n- Venda só por encomenda', ''); document.getElementById('conselho-resposta-0').value = 'Na cozinha de casa, com alvará'; })()");
  await js(nav, `sessionStorage.setItem('__conselho', ${comNota(7)})`);
  await chamar();
  const ideiaNova = `${IDEIA}\n\nCom estas mudanças (sugeridas pelo conselho):\n- Comece com um cardápio curto\n\nRespostas às perguntas do conselho:\n- Onde você cozinharia? Resposta: Na cozinha de casa, com alvará`;
  const ps = await streams(nav, antes);
  assert.equal(ps.length, 6, 'um conselho novo inteiro: cinco conselheiros e o relator');
  for (const p of ps.filter((x) => quem(x) !== 'relator')) {
    const pedido = p.corpo.contents[0].parts[0].text;
    assert.ok(pedido.includes(`⟦${ideiaNova}⟧`), 'a ideia com a mudança escolhida e a resposta vai como dado');
    assert.ok(!pedido.includes('Nota do conselho') && !pedido.includes('Antes das mudanças'), 'nenhum conselheiro vê o veredito nem a nota de antes');
  }
  const veredito = (await respostas(nav)).at(-1);
  assert.match(veredito, /Nota do conselho: 7 de 10/);
  assert.match(veredito, /Antes das mudanças: 5 de 10 \(🧪 Teste antes de investir\) → agora: 7 de 10 \(\+2\)/);
  assert.match(veredito, /a nota subir não prova que vai dar certo/);
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-voce .balao")].at(-1).textContent'), `Conselho: ${ideiaNova}`);
  // só o último veredito tem o botão (a nota de antes agora é a dele)
  assert.equal(await js(nav, 'document.querySelectorAll(".conselho-de-novo").length'), 1);
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-agente")].at(-1).contains(document.querySelector(".conselho-de-novo"))'), true);

  // com outro objetivo, os pesos mudam: a nota não é comparada
  await js(nav, `document.querySelector(${JSON.stringify(DE_NOVO)}).click()`);
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  await js(nav, "document.getElementById('conselho-objetivo').value = 'pessoal'");
  await chamar();
  assert.match((await respostas(nav)).at(-1), /Nota do conselho: 7 de 10/);
  assert.doesNotMatch((await respostas(nav)).at(-1), /Antes das mudanças/, 'outro objetivo: sem "antes"');

  // v0.91.0: a memória do veredito vai cifrada junto da conversa (nada dela em claro no IndexedDB)
  const idDaAba = await js(nav, `sessionStorage.getItem(${JSON.stringify(CHAVE_DA_ABA_WEB)})`);
  const registro = await lerLoja(nav, 'dados', `conversa:${idDaAba}`);
  assert.equal(registro.cifrado, 2);
  assert.equal(registro.claro.includes('Comece com um cardápio curto'), false, 'as mudanças só cifradas');
  // recarregar a página: o botão volta embaixo do mesmo veredito, e a nota de antes continua valendo
  assert.deepEqual(await js(nav, 'window.__erros'), []);
  await recarregar(nav);
  await esperar(nav, `Boolean(document.querySelector(${JSON.stringify(DE_NOVO)}))`, 20000);
  assert.equal(await js(nav, 'document.querySelectorAll(".conselho-de-novo").length'), 1);
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-agente")].at(-1).contains(document.querySelector(".conselho-de-novo"))'), true);
  await js(nav, `document.querySelector(${JSON.stringify(DE_NOVO)}).click()`);
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  assert.equal(await texto(nav, 'dlg-conselho-titulo'), 'Avaliar de novo com as mudanças');
  assert.ok((await js(nav, 'document.getElementById("conselho-ideia").value')).startsWith(ideiaNova), 'a ideia do último conselho');
  assert.equal(await js(nav, 'document.getElementById("conselho-objetivo").value'), 'pessoal', 'o pedido do último conselho');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#conselho-perguntas label")].map((l) => l.textContent)'), ['Onde você cozinharia?', 'Quanto custa cada marmita?']);
  await js(nav, "document.getElementById('conselho-resposta-1').value = 'R$ 25'");
  await js(nav, `sessionStorage.setItem('__conselho', ${comNota(9)})`);
  await chamar();
  assert.match((await respostas(nav)).at(-1), /Antes das mudanças: 7 de 10 \(🧪 Teste antes de investir\) → agora: 9 de 10 \(\+2\)/, 'a nota de antes veio da memória guardada');

  // o diálogo de sempre volta ao normal (o título, sem perguntas, a ideia da caixa ou a última)
  await clicar(nav, 'btn-conselho');
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  assert.equal(await texto(nav, 'dlg-conselho-titulo'), 'Conselho: a ideia é boa de verdade?');
  assert.equal(await visivel(nav, 'conselho-perguntas'), false);
  assert.equal(await js(nav, 'document.querySelector(\'#dlg-conselho button[value="chamar"]\').textContent'), 'Chamar o conselho');
  await js(nav, 'document.querySelector(\'#dlg-conselho button[value=""]\').click()');
  await esperar(nav, '!document.getElementById("dlg-conselho").open');
  // uma conversa nova: o botão some com o veredito
  await clicar(nav, 'btn-nova');
  await esperar(nav, '!document.querySelector(".conselho-de-novo")');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

// v0.96.0: criar imagem no chat da versão web. A IA chama criar_imagem; antes de qualquer pedido de imagem, a página
// pergunta (o cartão de permissão do chat) com o modelo, o tamanho e o preço; o Nano Banana 3 faz a foto (aqui, um PNG de
// verdade, com um rascunho do pensamento antes, que não é o resultado); ela aparece com o Baixar, fica cifrada neste
// navegador e volta ao recarregar; a IA recebe o resultado com o id da chamada (sem os bytes); "Não permitir" não pede
// nada; "sempre" vale até aquele preço; sem cota no Nano Banana 3, o reserva do mesmo tamanho e preço faz, e o aviso vem
// depois; sem espaço para guardar, ela aparece da memória da página e o aviso pede para baixar; apagar a conversa apaga as
// imagens dela (as guardadas e a cópia da memória); numa resposta, no máximo 4 rodadas de ferramenta
test('Gemini Code Web no navegador: criar imagem no chat — o Nano Banana 3 pergunta antes (modelo, tamanho e preço), a imagem aparece e volta ao recarregar (cifrada), "Não permitir" não cria, "sempre" vale até o preço, a reserva só avisa depois de fazer, sem espaço ela aparece e pede para baixar, apagar a conversa apaga as imagens (também a da memória) e no máximo 4 rodadas de ferramenta', { skip: pular, timeout: 300000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos por fala
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');

  const ASSINATURA = 'YXNzaW5hdHVyYS1kby1wZW5zYW1lbnRv';
  const chamada = (id, args) => ({ partes: [{ functionCall: { name: 'criar_imagem', args, id }, thoughtSignature: ASSINATURA }] });
  const deImagem = async (desde) => (await pedidos(nav)).slice(desde).filter((p) => p.url.includes(':generateContent') && /banana|-image/.test(p.url));
  const filaDeImagens = (...itens) => js(nav, `sessionStorage.setItem('__imagens', JSON.stringify(${JSON.stringify(itens)}))`);
  const mandar = (t) => js(nav, `document.getElementById('texto').value = ${JSON.stringify(t)}; document.getElementById('form').requestSubmit()`);
  const CARTAO_ABERTO = 'Boolean(document.querySelector(".msg-pergunta .cartao-botoes"))';
  const textoDoCartao = () => js(nav, '[...document.querySelectorAll(".msg-pergunta .cartao-texto")].at(-1).textContent');
  const tocar = (rotulo) => js(nav, `[...document.querySelectorAll(".msg-pergunta .cartao-botoes button")].find((b) => b.textContent === ${JSON.stringify(rotulo)}).click()`);
  const IMAGENS_PRONTAS = (n) => `(() => { const i = [...document.querySelectorAll(".msg-agente figure.midia-imagem img")]; return i.length === ${n} && i.every((x) => x.complete && x.naturalWidth > 0); })()`;
  const naTela = () => js(nav, '[...document.querySelectorAll(".msg-agente figure.midia-imagem")].map((f) => ({ nome: f.querySelector(".midia-nome").textContent, largura: f.querySelector("img").naturalWidth, baixar: f.querySelector("a.midia-baixar") ? f.querySelector("a.midia-baixar").getAttribute("download") : null }))');
  const chavesDosDados = () => js(nav, 'new Promise((ok) => { const r = indexedDB.open("gemini-code-web", 1); r.onsuccess = () => { const q = r.result.transaction("dados", "readonly").objectStore("dados").getAllKeys(); q.onsuccess = () => ok(q.result.map(String).sort()); }; })');
  const imagensGuardadas = async () => (await chavesDosDados()).filter((k) => k.startsWith('imagem:'));

  // 1) a IA chama criar_imagem: o cartão diz o modelo (o Nano Banana 3, o padrão), o tamanho e o preço, e nenhum pedido
  // de imagem sai antes de a pessoa permitir
  let antes = (await pedidos(nav)).length;
  const DESCRICAO = 'um gato astronauta flutuando perto da Lua, em aquarela, com "Miau" escrito no capacete';
  await fila(nav, { sse: ['Vou criar a imagem.', chamada('c1', { descricao: DESCRICAO, formato: 'quadrado' })] }, { sse: ['Pronto: o gato astronauta ', 'ficou lindo!'] });
  await mandar('cria uma imagem de um gato astronauta');
  await esperar(nav, CARTAO_ABERTO, 30000);
  const pergunta = await textoDoCartao();
  assert.ok(pergunta.startsWith(`Criar uma imagem com IA: "${DESCRICAO}"\nNano Banana 3, 2K, 1:1 — cerca de US$ 0,05 no plano pago.\n`), pergunta);
  assert.match(pergunta, /criar imagem só funciona no plano pago/);
  assert.equal((await deImagem(antes)).length, 0, 'nenhuma imagem pedida antes de a pessoa permitir');
  let ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  assert.deepEqual(ps[0].corpo.tools.flatMap((x) => x.functionDeclarations.map((f) => f.name)), FERRAMENTAS_DO_CHAT, 'as ferramentas do chat: criar_imagem e as que rodam no site (v0.106.0)');
  assert.match(ps[0].corpo.systemInstruction.parts[0].text, /criar_imagem/);
  assert.ok(!/uma ferramenta só/.test(ps[0].corpo.systemInstruction.parts[0].text), 'o sistema não diz "uma ferramenta só" junto das do site (v0.108.0)');
  assert.equal((await respostas(nav)).at(-1), 'Vou criar a imagem.', 'o que a IA escreveu antes fica acima do cartão');
  await tocar('Permitir');
  await esperar(nav, PRONTO, 60000);

  // a foto: um pedido só, ao Nano Banana 3, com a chave no cabeçalho (nunca na URL), 2K e 1:1, só com a descrição
  const im = await deImagem(antes);
  assert.equal(im.length, 1);
  assert.equal(im[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent');
  assert.equal(im[0].chave, CHAVE);
  assert.deepEqual(im[0].corpo, { contents: [{ role: 'user', parts: [{ text: DESCRICAO }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '1:1', imageSize: '2K' } } });
  // a IA recebe a chamada como veio (com a assinatura do pensamento) e o resultado com o id dela, sem a imagem
  ps = await streams(nav, antes);
  assert.equal(ps.length, 2);
  const [doModelo, resultado] = ps[1].corpo.contents.slice(-2);
  assert.deepEqual(doModelo, { role: 'model', parts: [{ text: 'Vou criar a imagem.' }, { functionCall: { name: 'criar_imagem', args: { descricao: DESCRICAO, formato: 'quadrado' }, id: 'c1' }, thoughtSignature: ASSINATURA }] });
  assert.equal(resultado.role, 'user');
  assert.equal(resultado.parts.length, 1);
  assert.deepEqual(Object.keys(resultado.parts[0]), ['functionResponse'], 'o cartão da imagem (o campo midia) não vai para o Google');
  // v0.101.0: o resultado diz o nome da imagem (é por ele que a IA muda essa imagem depois)
  const { name: nomeDaFerramenta, id: idDaChamada, response: { resultado: feito } } = resultado.parts[0].functionResponse;
  assert.deepEqual([nomeDaFerramenta, idDaChamada], ['criar_imagem', 'c1']);
  const nomeDito = /^Imagem criada e mostrada na conversa: "(imagem-\d{8}-\d{6}(?:-\d+)?\.png)" \(Nano Banana 3, 2K, 1:1\)\.$/.exec(feito);
  assert.ok(nomeDito, feito);
  // na tela: a imagem final (48 px; o rascunho do pensamento tem 16), com o Baixar, e a resposta depois dela
  await esperar(nav, IMAGENS_PRONTAS(1), 20000);
  const [primeira] = await naTela();
  assert.match(primeira.nome, /^imagem-\d{8}-\d{6}\.png$/);
  assert.equal(primeira.nome, nomeDito[1], 'o nome que a IA recebe é o da imagem na conversa');
  assert.deepEqual(primeira, { nome: primeira.nome, largura: 48, baixar: primeira.nome });
  assert.equal((await respostas(nav)).at(-1), 'Pronto: o gato astronauta ficou lindo!');
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-pergunta .cartao-estado")].at(-1).textContent'), 'Você permitiu.');
  // guardada só cifrada: os bytes (cifrado 3) e o índice (cifrado 2)
  let guardadas = await imagensGuardadas();
  assert.equal(guardadas.length, 1);
  const bytes = await lerLoja(nav, 'dados', guardadas[0]);
  assert.equal(bytes.cifrado, 3);
  assert.equal(bytes.claro.includes('IHDR'), false, 'nada do PNG em claro');
  assert.equal((await lerLoja(nav, 'dados', 'imagens')).cifrado, 2);

  // 2) recarregando, a imagem volta (do armazenamento cifrado), no mesmo lugar da conversa
  await recarregar(nav);
  await esperar(nav, IMAGENS_PRONTAS(1), 20000);
  assert.deepEqual(await naTela(), [primeira]);
  assert.match((await respostas(nav)).at(-1), /Pronto: o gato astronauta ficou lindo!$/);

  // 3) "Não permitir": nenhum pedido de imagem; a IA fica sabendo (com o id da chamada) e responde
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [chamada('c2', { descricao: 'um cachorro surfista numa onda gigante', formato: 'stories', tamanho: '4K' })] }, { sse: ['Tudo bem, não criei.'] });
  await mandar('agora um cachorro surfista em 4K para os stories');
  await esperar(nav, CARTAO_ABERTO, 30000);
  assert.match(await textoDoCartao(), /\nNano Banana 3, 4K, 9:16 — cerca de US\$ 0,11 no plano pago\.\n/);
  await tocar('Não permitir');
  await esperar(nav, PRONTO, 60000);
  assert.equal((await deImagem(antes)).length, 0, 'não permitido: nenhuma imagem pedida (nem cobrada)');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 2);
  assert.equal(ps[1].corpo.contents.at(-1).parts[0].functionResponse.id, 'c2');
  assert.match(ps[1].corpo.contents.at(-1).parts[0].functionResponse.response.erro, /A pessoa não permitiu criar a imagem/);
  assert.equal((await respostas(nav)).at(-1), 'Tudo bem, não criei.');
  assert.equal((await naTela()).length, 1);

  // 4) "sempre" (pela "Outra resposta"), e o Nano Banana 3 sem a cota do dia: o Nano Banana 2.1 (o mesmo tamanho, a mesma
  // proporção e o mesmo preço) faz, e o aviso vem só depois da foto
  antes = (await pedidos(nav)).length;
  await filaDeImagens({ status: 429, corpo: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generate_content_paid_tier_requests, limit: 250, model: gemini-nano-banana-3', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel', quotaValue: '250' }] }] } } });
  await fila(nav, { sse: [chamada('c3', { descricao: 'um farol ao pôr do sol', formato: 'quadrado' })] }, { sse: ['Fiz o farol.'] });
  await mandar('e um farol ao pôr do sol');
  await esperar(nav, CARTAO_ABERTO, 30000);
  await js(nav, '(() => { const f = [...document.querySelectorAll(".msg-pergunta .cartao-outra")].at(-1); f.querySelector("input").value = "sempre"; f.requestSubmit(); })()');
  await esperar(nav, PRONTO, 60000);
  assert.deepEqual((await deImagem(antes)).map((p) => [p.url.match(/models\/([^:]+):/)[1], p.corpo.generationConfig.imageConfig]), [
    ['gemini-nano-banana-3', { aspectRatio: '1:1', imageSize: '2K' }],
    ['gemini-nano-banana-2.1', { aspectRatio: '1:1', imageSize: '2K' }],
  ]);
  assert.equal((await alertas(nav)).at(-1), 'O Nano Banana 3 não pôde agora (a cota do dia acabou): usei o Nano Banana 2.1, no mesmo tamanho e sem custar mais.');
  await esperar(nav, IMAGENS_PRONTAS(2), 20000);
  ps = await streams(nav, antes);
  assert.match(ps[1].corpo.contents.at(-1).parts[0].functionResponse.response.resultado, /^Imagem criada e mostrada na conversa: "imagem-\d{8}-\d{6}(?:-\d+)?\.png" \(Nano Banana 2\.1, 2K, 1:1\)\. Aviso: O Nano Banana 3 não pôde agora/);
  assert.equal((await respostas(nav)).at(-1), 'Fiz o farol.');

  // 5) depois do "sempre", uma imagem até aquele preço não pergunta de novo (uma 1K custa menos); a resposta vazia depois
  // da ferramenta vira o que aconteceu
  const cartoes = await js(nav, 'document.querySelectorAll(".msg-pergunta").length');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Mais uma, menor.', chamada('c4', { descricao: 'um ícone de foguete', formato: 'quadrado', tamanho: '1K' })] }, { sse: [] });
  await mandar('e um ícone de foguete pequeno');
  await esperar(nav, PRONTO, 60000);
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-pergunta").length'), cartoes, 'até o preço do "sempre", não pergunta');
  assert.deepEqual((await deImagem(antes)).map((p) => p.corpo.generationConfig.imageConfig), [{ aspectRatio: '1:1', imageSize: '1K' }]);
  await esperar(nav, IMAGENS_PRONTAS(3), 20000);
  assert.equal((await respostas(nav)).at(-1), 'Mais uma, menor.\n\nPronto: a imagem está aí em cima.');
  guardadas = await imagensGuardadas();
  assert.equal(guardadas.length, 3);

  // 5b) o navegador não deixou guardar (sem espaço): a imagem aparece assim mesmo (da memória da página), o aviso pede para
  // baixar agora, e a IA fica sabendo
  await js(nav, 'window.__guardarBinario = GeminiWebBase.dados.guardarBinario; GeminiWebBase.dados.guardarBinario = () => Promise.reject(new DOMException("cheio", "QuotaExceededError"))');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [chamada('c5', { descricao: 'uma xícara de café fumegante', formato: 'quadrado' })] }, { sse: ['Fiz o café.'] });
  await mandar('e uma xícara de café');
  await esperar(nav, PRONTO, 60000);
  await js(nav, 'GeminiWebBase.dados.guardarBinario = window.__guardarBinario');
  assert.equal((await deImagem(antes)).length, 1);
  assert.equal((await alertas(nav)).at(-1), 'A imagem não ficou guardada neste navegador (sem espaço, ou o app trancou): baixe agora pelo botão Baixar.');
  await esperar(nav, IMAGENS_PRONTAS(4), 20000);
  ps = await streams(nav, antes);
  assert.match(ps[1].corpo.contents.at(-1).parts[0].functionResponse.response.resultado, /Ela não ficou guardada neste navegador: a pessoa precisa baixar agora\.$/);
  assert.equal((await respostas(nav)).at(-1), 'Fiz o café.');
  assert.equal((await imagensGuardadas()).length, 3, 'nada novo guardado');

  // 6) o menu da conversa (na lista do lado): exportar leva as imagens pelo nome; apagar (o navegador confirma) apaga as
  // imagens dela, e cancelar não apaga nada
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  const menu = async (acao) => {
    await js(nav, 'document.querySelector("#lista-conversas .item-conversa .menu-conversa").click()');
    await esperar(nav, 'document.getElementById("dlg-conversa").open');
    await js(nav, `document.querySelector('#dlg-conversa button[value="${acao}"]').click()`);
    await esperar(nav, '!document.getElementById("dlg-conversa").open');
  };
  await js(nav, 'window.__md = null; const criarUrl = URL.createObjectURL; URL.createObjectURL = (b) => { if (b && /markdown/.test(b.type)) b.text().then((t) => { window.__md = t; }); return criarUrl.call(URL, b); }');
  await menu('exportar');
  await esperar(nav, 'typeof window.__md === "string"');
  const md = await js(nav, 'window.__md');
  assert.equal((md.match(/^\(imagem: imagem-\d{8}-\d{6}(?:-\d+)?\.png\)$/gm) || []).length, 4, md);
  assert.ok(md.includes(`(imagem: ${primeira.nome})`));
  assert.doesNotMatch(md, /iVBORw0KGgo|functionCall|thoughtSignature/, 'nem os bytes, nem as chamadas');
  await js(nav, 'window.confirm = () => false');
  await menu('apagar');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length'), 1, 'cancelado: a conversa fica');
  assert.equal((await imagensGuardadas()).length, 3, 'cancelado: as imagens ficam');
  // até apagar a conversa, as imagens dela servem pela /api/midia; depois, nenhuma (nem a cópia da memória da página,
  // também a da imagem que não ficou guardada)
  const ids = await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.json()).then((h) => h.mensagens.flatMap((m) => (m.midias || []).map((x) => x.id)))');
  assert.equal(ids.length, 4);
  const idsGuardados = (await imagensGuardadas()).map((k) => k.slice('imagem:'.length));
  assert.equal(idsGuardados.length, 3);
  assert.ok(idsGuardados.every((id) => ids.includes(id)));
  assert.equal(ids.filter((id) => !idsGuardados.includes(id)).length, 1, 'uma só na memória da página');
  const statusDa = (id) => js(nav, `GeminiWebApi.pedir("/api/midia", { id: ${JSON.stringify(id)} }).then((r) => r.status)`);
  for (const id of ids) assert.equal(await statusDa(id), 200, id);
  await js(nav, 'window.confirm = () => true');
  await menu('apagar');
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 0');
  await esperar(nav, '!document.querySelector(".msg-agente figure.midia-imagem")');
  const fim = Date.now() + 10000;
  while ((await imagensGuardadas()).length && Date.now() < fim) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(await imagensGuardadas(), [], 'as imagens da conversa apagada saem do armazenamento');
  for (const id of ids) assert.equal(await statusDa(id), 404, `${id} depois de apagar a conversa`);

  // 7) numa resposta, no máximo 4 rodadas de ferramenta: o quinto pedido vai sem ela (as chamadas e os resultados
  // anteriores viram texto), e uma chamada que venha mesmo assim não roda. Até o preço do "sempre", sem cartão
  antes = (await pedidos(nav)).length;
  await fila(nav, ...[1, 2, 3, 4, 5].map((n) => ({ sse: [chamada(`r${n}`, { descricao: `uma estrela número ${n}`, formato: 'quadrado' })] })));
  await mandar('cria estrelas sem parar');
  await esperar(nav, PRONTO, 90000);
  assert.equal((await deImagem(antes)).length, 4, 'quatro imagens, nunca a quinta');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 5);
  assert.ok(ps.slice(0, 4).every((p) => Array.isArray(p.corpo.tools)), 'os quatro primeiros com a ferramenta');
  assert.equal(ps[4].corpo.tools, undefined, 'o quinto sem ferramenta');
  const partes = ps[4].corpo.contents.flatMap((c) => c.parts);
  assert.ok(partes.every((x) => Object.keys(x).join() === 'text'), 'sem ferramenta, nenhuma chamada nem resultado vai como tal');
  assert.ok(partes.some((x) => x.text === '[usei a ferramenta criar_imagem: "uma estrela número 4"]'));
  assert.ok(partes.some((x) => /^\[resultado de criar_imagem: Imagem criada e mostrada na conversa: "imagem-\d{8}-\d{6}(?:-\d+)?\.png" \(Nano Banana 3, 2K, 1:1\)\.\]$/.test(x.text)));
  // v0.101.0: nenhum nome se repete na conversa (é por ele que a IA muda uma imagem), mesmo com várias no mesmo segundo
  const nomesDasImagens = await js(nav, '[...document.querySelectorAll(".msg-agente figure.midia-imagem .midia-nome")].map((n) => n.textContent)');
  assert.equal(new Set(nomesDasImagens).size, nomesDasImagens.length, nomesDasImagens.join(', '));
  await esperar(nav, IMAGENS_PRONTAS(4), 20000);
  assert.equal((await respostas(nav)).at(-1), 'Pronto: as imagens estão aí em cima.');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-pergunta").length'), 0, 'até o preço do "sempre", sem cartão');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.99.0): o bichinho conversa com o nome que a pessoa deu (a instrução vai junto, sem ferramentas), guarda o assunto e a conversa continua no chat', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos
  await ir(nav, `${base}/bichinho`);
  await esperar(nav, 'Boolean(window.__bichinho)');
  assert.equal(await texto(nav, 'subtitulo'), 'Mestre Supremo · Tuim · nível 1');
  await fila(nav, { sse: ['Golaço! ', 'Eu vi tudo.'] });
  await js(nav, `document.getElementById('texto').value = 'Viu o gol do time ontem?'; document.getElementById('form').requestSubmit()`);
  await esperar(nav, '!window.__bichinho.est.ocupado && document.querySelectorAll("#falas .fala.ia").length === 1');
  assert.equal(await texto(nav, 'balao'), 'Golaço! Eu vi tudo.');
  const p = (await streams(nav)).at(-1).corpo;
  const sistema = p.systemInstruction.parts[0].text;
  assert.ok(sistema.includes(Seg.REGRAS), 'as regras de conduta continuam');
  assert.match(sistema, /Nesta conversa você é o bichinho companheiro da pessoa: um Tuim \(um passarinho de tela, verde, nível 1\) que se chama "Mestre Supremo"/);
  assert.match(sistema, /O assunto da conversa: esporte\./);
  assert.equal(p.tools, undefined, 'o bichinho não declara ferramentas (nem o criar_imagem do chat)');
  assert.equal(p.contents.at(-1).parts[0].text, 'Viu o gol do time ontem?', 'o texto da pessoa vai como veio');
  const guardado = JSON.parse(await js(nav, 'localStorage.getItem("gemini-code-bichinho")'));
  assert.deepEqual([guardado.tema, guardado.conversas, guardado.xp], ['esporte', 1, 3]);
  // um contexto inventado é recusado antes do Gemini (o mesmo núcleo do celular)
  const antes = (await pedidos(nav)).length;
  const ruim = await js(nav, 'GeminiWebApi.pedir("/api/conversa", { texto: "oi", bichinho: { nomeDaIA: "x", humor: "furioso" } }).then(async (r) => ({ status: r.status, corpo: await r.json() }))');
  assert.equal(ruim.status, 400);
  assert.match(ruim.corpo.erro, /^bichinho inválido/);
  assert.equal((await pedidos(nav)).length, antes);
  // a mesma conversa do chat (a página do bichinho mostra só as últimas; o chat, tudo)
  await ir(nav, `${base}/`);
  await esperar(nav, '[...document.querySelectorAll(".msg-agente .conteudo")].some((c) => c.innerText.includes("Golaço"))');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.99.0): o modo até terminar — a IA segue sozinha até marcar que terminou (as marcas não aparecem), para quando repete, e a conversa guardada junta as partes', { skip: pular, timeout: 180000 }, async (t) => {
  const AT = require('../src/site/publico/ate-terminar-nucleo');
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  const ligado = () => js(nav, 'document.getElementById("btn-ate").getAttribute("aria-pressed")');
  assert.equal(await ligado(), 'false', 'começa desligado (como no celular)');
  await clicar(nav, 'btn-ate');
  assert.equal(await ligado(), 'true');

  // 1) a primeira parte sem a marca volta com a fala de continuar; a segunda marca que terminou (a marca chega partida
  // em dois pedaços e não aparece)
  let antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Comecei: ', 'fiz a parte 1.'] }, { sse: ['Fiz a parte 2. ', 'Conferi tudo.\n\n[TAREFA CONC', 'LUÍDA]'] });
  await enviar(nav, 'faz a tarefa em duas partes');
  let ps = await streams(nav, antes);
  assert.equal(ps.length, 2);
  for (const p of ps) assert.ok(p.corpo.systemInstruction.parts[0].text.endsWith(AT.INSTRUCAO), 'a instrução do modo vai no fim do prompt do sistema');
  assert.deepEqual(ps[1].corpo.contents.slice(-3), [
    { role: 'user', parts: [{ text: 'faz a tarefa em duas partes' }] },
    { role: 'model', parts: [{ text: 'Comecei: fiz a parte 1.' }] },
    { role: 'user', parts: [{ text: AT.CONTINUAR }] },
  ]);
  assert.equal((await respostas(nav)).at(-1), 'Comecei: fiz a parte 1.\n\nFiz a parte 2. Conferi tudo.');
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-agente .selo")].map((s) => s.textContent).at(-1)'), '✓ Tarefa concluída');
  assert.equal(await js(nav, 'document.body.innerText.includes("[TAREFA") || document.body.innerText.includes("[modo até terminar]")'), false, 'nem a marca nem a fala de continuar aparecem');

  // 2) a mesma resposta duas vezes seguidas: para, com o selo
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Ainda estou vendo.'] }, { sse: ['Ainda estou vendo.'] });
  await enviar(nav, 'e agora a outra tarefa');
  assert.equal((await streams(nav, antes)).length, 2);
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-agente .selo")].map((s) => s.textContent).at(-1)'), 'Parou: o agente repetiu a resposta');

  // 3) recarregando: o modo continua ligado nesta aba, e a conversa junta as partes de cada resposta (sem a fala de
  // continuar e sem as marcas)
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll(".msg-agente .conteudo").length === 2');
  assert.equal(await ligado(), 'true', 'a aba lembra do modo');
  assert.deepEqual(await respostas(nav), ['Comecei: fiz a parte 1.\n\nFiz a parte 2. Conferi tudo.', 'Ainda estou vendo.\n\nAinda estou vendo.']);
  assert.equal(await js(nav, 'document.body.innerText.includes("[TAREFA") || document.body.innerText.includes("[modo até terminar]")'), false);

  // 4) desligado: um pedido só, sem a instrução, e uma marca que a IA escreva mesmo assim também não aparece
  await clicar(nav, 'btn-ate');
  assert.equal(await ligado(), 'false');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Feito. [TAREFA CONCLUÍDA]'] });
  await enviar(nav, 'só uma coisa');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  assert.ok(!ps[0].corpo.systemInstruction.parts[0].text.includes('MODO ATÉ TERMINAR'));
  assert.equal((await respostas(nav)).at(-1), 'Feito.');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-agente .selo").length'), 0, 'fora do modo, sem selo');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.99.0): o modo voz (/voz) — a esfera conversa e a voz do navegador fala a resposta, o até terminar, a pergunta antes da imagem, o holograma, e o Chat é a mesma conversa', { skip: pular, timeout: 240000 }, async (t) => {
  const AT = require('../src/site/publico/ate-terminar-nucleo');
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos
  // do chat, o botão "Modo voz" abre o /voz
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  await js(nav, 'window.__paginaAntiga = true; document.getElementById("btn-modo-voz").click()');
  await esperar(nav, '!window.__paginaAntiga && document.readyState === "complete" && location.pathname === "/voz"');
  assert.equal(await js(nav, 'document.title'), 'Gemini Code — modo voz');
  assert.ok(await js(nav, 'Boolean(document.getElementById("orbe"))'), 'a esfera');
  assert.equal(await js(nav, 'document.getElementById("btn-chat").getAttribute("href")'), '/chat');
  const estado = () => texto(nav, 'estado');
  const mandar = (t) => js(nav, `document.getElementById('texto').value = ${JSON.stringify(t)}; document.getElementById('form').requestSubmit()`);
  const falou = (t) => esperar(nav, `window.__falas.join(' ').includes(${JSON.stringify(t)})`, 30000);

  // 1) escrever (ou falar) e ouvir a resposta: a voz do próprio navegador
  let antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Oi! ', 'Tudo certo por aqui.'] });
  await mandar('oi, tudo bem?');
  await falou('Tudo certo por aqui.');
  assert.equal(await js(nav, 'document.getElementById("resposta").innerText.trim()'), 'Oi! Tudo certo por aqui.');
  let ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  assert.ok(ps[0].corpo.systemInstruction.parts[0].text.includes(Seg.REGRAS), 'as regras de conduta vão junto');
  assert.equal(ps[0].corpo.contents.at(-1).parts[0].text, 'oi, tudo bem?');

  // 2) o modo até terminar pela esfera: continua sozinho e fala o fim
  await clicar(nav, 'btn-ate');
  assert.equal(await js(nav, 'document.getElementById("btn-ate").getAttribute("aria-pressed")'), 'true');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Parte um.'] }, { sse: ['Parte dois. ', '[TAREFA CONCLUÍDA]'] });
  await mandar('faz em duas partes');
  await falou('Parte dois.');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 2);
  assert.ok(ps[0].corpo.systemInstruction.parts[0].text.endsWith(AT.INSTRUCAO));
  assert.equal(ps[1].corpo.contents.at(-1).parts[0].text, AT.CONTINUAR);
  assert.equal(await js(nav, 'document.querySelector("#resposta .selo").textContent'), '✓ Tarefa concluída');
  assert.equal(await js(nav, 'window.__falas.some((f) => f.includes("[TAREFA"))'), false, 'a marca não é falada');
  await clicar(nav, 'btn-ate');

  // 3) criar uma imagem pela voz: a pergunta antes (o modelo, o tamanho e o preço), e a imagem no painel
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'criar_imagem', args: { descricao: 'um farol na tempestade' }, id: 'v1' } }] }] }, { sse: ['Pronto: ', 'o farol está aí.'] });
  await mandar('cria uma imagem de um farol na tempestade');
  await esperar(nav, '!document.getElementById("pergunta").hidden', 30000);
  assert.ok((await texto(nav, 'pergunta-texto')).startsWith('Criar uma imagem com IA: "um farol na tempestade"\nNano Banana 3, 2K'));
  assert.equal((await pedidos(nav)).slice(antes).filter((p) => /banana/.test(p.url)).length, 0, 'nenhuma imagem antes de a pessoa permitir');
  await clicar(nav, 'btn-sim');
  await falou('o farol está aí.');
  await esperar(nav, '(() => { const i = document.querySelector("#midias figure.midia-imagem img"); return Boolean(i) && i.complete && i.naturalWidth > 0; })()', 20000);
  assert.equal((await pedidos(nav)).slice(antes).filter((p) => /banana/.test(p.url)).length, 1);

  // 4) o holograma: a esfera em quatro vistas (e volta)
  await clicar(nav, 'btn-holo');
  assert.equal(await js(nav, 'document.body.classList.contains("holo") && document.getElementById("btn-holo").getAttribute("aria-pressed")'), 'true');
  await clicar(nav, 'btn-holo');
  await esperar(nav, '!document.body.classList.contains("holo")');
  assert.match(await estado(), /\S/);

  // 5) o Chat: a mesma conversa (as três falas e as respostas, com a imagem)
  await js(nav, 'window.__paginaAntiga = true; document.getElementById("btn-chat").click()');
  await esperar(nav, '!window.__paginaAntiga && document.readyState === "complete" && location.pathname === "/chat"');
  await esperar(nav, 'document.querySelectorAll(".msg-agente .conteudo").length === 3');
  assert.deepEqual(await respostas(nav), ['Oi! Tudo certo por aqui.', 'Parte um.\n\nParte dois.', 'Pronto: o farol está aí.']);
  await esperar(nav, 'document.querySelectorAll(".msg-agente figure.midia-imagem").length === 1');
  // e de volta para a esfera, que mostra a conversa
  await ir(nav, `${base}/voz`);
  await esperar(nav, 'document.getElementById("historico-lista").textContent.includes("o farol está aí")');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.101.0): a Bíblia — o arquivo escolhido é lido aqui e guardado cifrado; ler, buscar, o plano, os favoritos, duas traduções, apagar, e a IA lê pela ferramenta "biblia" (nunca a do plano), que no chat volta como texto', { skip: pular, timeout: 240000 }, async (t) => {
  const { zip } = require('./fixtures/binarios');
  // texto inventado (nada de tradução de verdade nos testes); o nome do arquivo é o do eBible.org
  const usfm = (id, caps) => `\\id ${id} Texto de teste\n${caps.map(([c, n]) => `\\c ${c}\n\\p\n${Array.from({ length: n }, (_, i) => `\\v ${i + 1} Texto de teste ${id} ${c}:${i + 1} sobre a paz${i === 15 ? ' e o amor' : ''}.`).join('\n')}`).join('\n')}\n`;
  const pasta = fs.mkdtempSync(path.join(HOME, 'biblia-'));
  const livre = path.join(pasta, 'porbr2018_usfm.zip');
  fs.writeFileSync(livre, zip([
    { nome: 'porbr2018/41-MATporbr2018.usfm', dados: usfm('MAT', [[1, 4]]) },
    { nome: 'porbr2018/44-JHNporbr2018.usfm', dados: usfm('JHN', [[1, 5], [2, 3], [3, 18]]), guardar: true },
    { nome: 'porbr2018/copr.htm', dados: '<p>licença</p>' },
  ]));
  // (o caminho em ASCII: o DOM.setFileInputFiles do Chrome deste teste não acha um caminho com acento; o nome com acento
  // vai pela API, mais abaixo)
  const outra = path.join(pasta, 'Minha_Traducao.usfm');
  fs.writeFileSync(outra, usfm('PSA', [[1, 6], [2, 4]]));
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos

  // sem Bíblia: o navegador não baixa de outro site (o botão do celular some); o link leva ao arquivo da Bíblia Livre
  await ir(nav, `${base}/biblia`);
  await esperar(nav, '!document.getElementById("sem-biblia").hidden');
  assert.equal(await js(nav, 'document.getElementById("btn-baixar").getClientRects().length'), 0, 'o "Baixar" do celular não aparece');
  assert.equal(await js(nav, 'document.querySelector(".passos-web").hidden'), false);
  assert.equal(await js(nav, 'document.getElementById("link-blivre").href'), 'https://ebible.org/Scriptures/porbr2018_usfm.zip');
  assert.match(JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/biblia/baixar", {}).then((r) => r.text())')).erro, /não baixa de outro site/);
  const escolher = (arquivo) => escolherArquivos(nav, '#arquivo-biblia', arquivo);
  await escolher(livre);
  await esperar(nav, '!document.getElementById("leitor").hidden && document.querySelectorAll("#texto .verso").length > 0');
  assert.equal(await texto(nav, 'nome-traducao'), 'Bíblia Livre', 'o arquivo do eBible.org entra com o nome, a licença e a atribuição');
  assert.match(await texto(nav, 'atribuicao'), /CC BY 4\.0/);
  assert.match(await texto(nav, 'estado-traducoes'), /^Pronto: Bíblia Livre está guardada neste navegador \(30 versículos\)\.$/);
  assert.equal(await texto(nav, 'titulo-capitulo'), 'João 1', 'começa em João');
  assert.equal(await js(nav, 'document.getElementById("sel-traducao").hidden'), true, 'com uma tradução, nada para escolher');
  // guardado cifrado: a lista, o texto (um registro por versão) e, depois, o plano e os favoritos
  const chavesDaBiblia = () => js(nav, 'new Promise((ok) => { const r = indexedDB.open("gemini-code-web", 1); r.onsuccess = () => { const q = r.result.transaction("dados", "readonly").objectStore("dados").getAllKeys(); q.onsuccess = () => ok(q.result.map(String).filter((k) => k.startsWith("biblia-")).sort()); }; })');
  const semTextoClaro = async () => {
    for (const k of await chavesDaBiblia()) {
      const v = await lerLoja(nav, 'dados', k);
      assert.equal(v.cifrado, 2, k);
      assert.ok(!/Texto de teste|Bíblia Livre|João/.test(v.claro), `${k} não está em texto`);
    }
  };
  assert.deepEqual((await chavesDaBiblia()).map((k) => k.replace(/[a-f0-9]{12}$/, 'V')), ['biblia-texto:blivre:V', 'biblia-traducoes']);
  await semTextoClaro();

  // ler: o capítulo, o versículo
  await js(nav, 'const s = document.getElementById("sel-capitulo"); s.value = "3"; s.dispatchEvent(new Event("change"))');
  await esperar(nav, 'document.getElementById("titulo-capitulo").textContent === "João 3"');
  assert.equal(await js(nav, 'document.querySelectorAll("#texto .verso").length'), 18);
  assert.match(await js(nav, 'document.querySelector("[data-n=\\"16\\"]").textContent'), /Texto de teste JHN 3:16 sobre a paz e o amor\./);
  // favoritar, o plano e a busca (o mesmo código do celular, guardado no cofre)
  await js(nav, 'document.querySelector("[data-n=\\"16\\"]").click()');
  await esperar(nav, '!document.getElementById("acoes-selecao").hidden');
  await clicar(nav, 'btn-sel-favoritar');
  await esperar(nav, '/João 3:16/.test(document.getElementById("lista-favoritos").textContent)');
  await js(nav, '[...document.querySelectorAll("#plano-conteudo .lista-planos button")].find((b) => /Evangelhos/.test(b.textContent)).click()');
  await esperar(nav, '/Dia 1 de 30/.test(document.getElementById("plano-conteudo").textContent)');
  await js(nav, '[...document.querySelectorAll("#plano-conteudo button")].find((b) => /Marquei como lido/.test(b.textContent)).click()');
  await esperar(nav, '/lido ✓/.test(document.getElementById("plano-conteudo").textContent)');
  assert.deepEqual((await chavesDaBiblia()).map((k) => k.replace(/[a-f0-9]{12}$/, 'V')), ['biblia-favoritos', 'biblia-plano', 'biblia-texto:blivre:V', 'biblia-traducoes']);
  await semTextoClaro();
  await clicar(nav, 'btn-buscar');
  await js(nav, 'document.getElementById("termo").value = "amor"; document.getElementById("btn-fazer-busca").click()');
  await esperar(nav, 'document.querySelectorAll("#resultados button").length > 0');
  assert.equal(await texto(nav, 'resumo-busca'), '1 versículo', 'só João 3:16 fala do amor');
  assert.match(await js(nav, 'document.querySelector("#resultados button").textContent'), /João 3:16/);
  await js(nav, 'document.querySelector("#resultados button").click()');
  await esperar(nav, '!document.getElementById("dlg-buscar").open');

  // recarregar: tudo volta do cofre (o texto, o plano, os favoritos)
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll("#texto .verso").length > 0 && /lido ✓/.test(document.getElementById("plano-conteudo").textContent)');
  assert.match(await texto(nav, 'lista-favoritos'), /João 3:16/);

  // outra tradução: o nome vem do arquivo, sem licença conhecida (a página diz); com duas, dá para escolher; apagar
  await escolher(outra);
  await esperar(nav, 'document.getElementById("nome-traducao").textContent === "Minha Traducao"');
  assert.match(await texto(nav, 'atribuicao'), /Licença: não informada \(confira se você pode usar esta tradução\)/);
  assert.equal(await js(nav, 'document.getElementById("sel-traducao").hidden'), false);
  assert.deepEqual(await js(nav, '[...document.getElementById("sel-traducao").options].map((o) => o.textContent)'), ['Bíblia Livre', 'Minha Traducao'], 'a Bíblia Livre primeiro');
  assert.equal(await texto(nav, 'titulo-capitulo'), 'Salmos 1', 'João não está nela: abre no primeiro livro');
  await js(nav, 'const s = document.getElementById("sel-traducao"); s.value = "blivre"; s.dispatchEvent(new Event("change"))');
  await esperar(nav, 'document.getElementById("nome-traducao").textContent === "Bíblia Livre"');
  await js(nav, '[...document.querySelectorAll("#lista-traducoes button")].find((b) => b.getAttribute("aria-label") === "Apagar Minha Traducao").click()');
  await esperar(nav, 'document.getElementById("dlg-confirmar").open');
  await js(nav, 'document.querySelector("#dlg-confirmar button[value=sim]").click()');
  await esperar(nav, '/Minha Traducao saiu deste navegador\\./.test(document.getElementById("estado-traducoes").textContent)');
  assert.equal(await js(nav, 'document.getElementById("sel-traducao").hidden'), true);
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-traducoes li").length'), 1);
  assert.equal((await chavesDaBiblia()).filter((k) => k.startsWith('biblia-texto:')).length, 1, 'o texto da apagada saiu do cofre');
  // pela API: o nome com acento vira o id sem acento; "blivre" é só da Bíblia Livre; a mesma de novo pergunta antes
  const importarPelaApi = (nome, extra = '') => js(nav, `GeminiWebApi.pedir("/api/biblia/importar", { arquivos: [{ nome: ${JSON.stringify(nome)}, dados: new TextEncoder().encode(${JSON.stringify(usfm('RUT', [[1, 3]]))}) }]${extra} }).then(async (r) => ({ status: r.status, j: JSON.parse(await r.text()) }))`);
  let r = await importarPelaApi('Tradução Nova Ação.usfm');
  assert.equal(r.status, 200);
  assert.deepEqual([r.j.traducao.id, r.j.traducao.nome], ['traducao-nova-acao', 'Tradução Nova Ação']);
  r = await importarPelaApi('Tradução Nova Ação.usfm');
  assert.equal(r.status, 409, 'a mesma de novo: a página pergunta antes de trocar');
  assert.equal(r.j.existe, true);
  assert.equal((await importarPelaApi('Tradução Nova Ação.usfm', ', substituir: true')).status, 200);
  r = await importarPelaApi('blivre.usfm');
  assert.equal(r.j.traducao.id, 'importada', 'outra tradução nunca entra com o id da Bíblia Livre');
  for (const id of ['traducao-nova-acao', 'importada']) {
    assert.equal(await js(nav, `GeminiWebApi.pedir("/api/biblia/remover", { id: ${JSON.stringify(id)} }).then((r) => r.status)`), 200, id);
  }
  assert.equal((await chavesDaBiblia()).filter((k) => k.startsWith('biblia-texto:')).length, 1, 'a troca e o apagar não deixam texto para trás');
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll("#texto .verso").length > 0');

  // a IA: a pergunta leva o capítulo aberto (lido do cofre); ela chama a ferramenta "biblia" e o resultado volta com o id
  await js(nav, 'const s = document.getElementById("sel-capitulo"); s.value = "3"; s.dispatchEvent(new Event("change"))');
  await esperar(nav, 'document.getElementById("titulo-capitulo").textContent === "João 3"');
  const antes = (await pedidos(nav)).length;
  await fila(nav,
    { sse: [{ partes: [{ functionCall: { name: 'biblia', args: { acao: 'ler', referencia: 'Jo 3:16-17' }, id: 'ch1' } }] }] },
    { sse: ['Em João 3:16 (Bíblia Livre) o texto fala ', 'da paz e do **amor**.'] });
  await clicar(nav, 'btn-ia');
  await js(nav, 'document.getElementById("ia-texto").value = "o que diz o 16?"; document.getElementById("ia-form").requestSubmit()');
  await esperar(nav, '/fala da paz e do amor/.test(document.getElementById("ia-lista").innerText) && document.getElementById("ia-enviar").textContent === "Enviar"', 30000);
  const daIa = await streams(nav, antes);
  assert.equal(daIa.length, 2, 'a pergunta e, depois da ferramenta, a resposta');
  const [primeiro, segundo] = daIa.map((p) => p.corpo);
  assert.deepEqual(primeiro.tools, [{ functionDeclarations: [require('../src/tools/bibliaTools').declarations.find((d) => d.name === 'biblia')].map((d) => JSON.parse(JSON.stringify(d))) }], 'só a "biblia" (nunca a biblia_plano nem o criar_imagem)');
  assert.match(primeiro.systemInstruction.parts[0].text, /nunca cite versículo de memória/);
  const pergunta = primeiro.contents.at(-1).parts[0].text;
  assert.match(pergunta, /^o que diz o 16\?\n\n\[Bíblia aberta na página: João 3 \(Bíblia Livre\)/);
  assert.match(pergunta, /Texto de teste JHN 3:16 sobre a paz e o amor\./, 'o capítulo vai junto, lido do cofre');
  assert.match(pergunta, /nunca cite versículo de memória\.\]$/);
  const resultado = segundo.contents.at(-1).parts[0].functionResponse;
  assert.equal(resultado.name, 'biblia');
  assert.equal(resultado.id, 'ch1', 'o resultado com o id da chamada');
  assert.match(resultado.response.resultado, /Texto de teste JHN 3:16 sobre a paz e o amor\./);
  assert.match(resultado.response.resultado, /Texto de teste JHN 3:17/);
  assert.deepEqual(segundo.contents.at(-2).parts.map((p) => p.functionCall && p.functionCall.name), ['biblia']);
  // o histórico da página nunca mostra o capítulo que foi junto
  const hist = JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.text())'));
  assert.deepEqual(hist.mensagens.filter((m) => m.quem === 'voce').map((m) => m.texto), ['o que diz o 16?']);
  assert.deepEqual(hist.mensagens.filter((m) => m.quem === 'agente').map((m) => m.ferramentas), [['biblia']], 'a ferramenta usada aparece pelo nome');
  assert.ok(!JSON.stringify(hist).includes('[Bíblia aberta na página'), 'a marca do contexto fica fora do histórico');

  // a mesma conversa no chat: o pedido do chat declara o criar_imagem, e a chamada da "biblia" vai como texto
  await ir(nav, `${base}/`);
  await esperar(nav, 'Boolean(document.getElementById("form"))');
  await fila(nav, { sse: ['Certo.'] });
  const antesDoChat = (await pedidos(nav)).length;
  await enviar(nav, 'e o versículo seguinte?');
  const doChat = (await streams(nav, antesDoChat)).at(-1).corpo;
  assert.deepEqual(doChat.tools[0].functionDeclarations.map((d) => d.name), FERRAMENTAS_DO_CHAT);
  const partes = doChat.contents.flatMap((c) => c.parts);
  assert.ok(!partes.some((p) => p.functionCall || p.functionResponse), 'nenhuma chamada de ferramenta que este pedido não declara');
  assert.ok(partes.some((p) => p.text === '[usei a ferramenta biblia]'));
  assert.ok(partes.some((p) => typeof p.text === 'string' && p.text.startsWith('[resultado de biblia: ') && p.text.includes('JHN 3:16')));
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

// v0.101.0: um JPEG como o do celular: o EXIF (APP1, logo depois do SOI) com a orientação 6 (girar 90° no sentido do
// relógio), o fabricante e o GPS do lugar onde foi tirada. Tudo isso fica para trás quando o navegador desenha de novo.
function comExif(jpeg) {
  const b = [];
  const u16 = (v) => b.push((v >> 8) & 255, v & 255);
  const u32 = (v) => b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const entrada = (tag, tipo, n, valor) => { u16(tag); u16(tipo); u32(n); valor(); };
  const FABRICANTE = Buffer.from('FabricanteFalso\0', 'latin1'); // 16 bytes
  const IFD0 = 8;
  const NO_IFD0 = 3;
  const DO_FABRICANTE = IFD0 + 2 + NO_IFD0 * 12 + 4;
  const DO_GPS = DO_FABRICANTE + FABRICANTE.length;
  const NO_GPS = 4;
  const DA_LATITUDE = DO_GPS + 2 + NO_GPS * 12 + 4;
  const DA_LONGITUDE = DA_LATITUDE + 24;
  b.push(0x4d, 0x4d); u16(42); u32(IFD0); // TIFF big-endian
  u16(NO_IFD0);
  entrada(0x010f, 2, FABRICANTE.length, () => u32(DO_FABRICANTE)); // Make
  entrada(0x0112, 3, 1, () => { u16(6); u16(0); }); // Orientation = 6
  entrada(0x8825, 4, 1, () => u32(DO_GPS)); // GPSInfo
  u32(0);
  b.push(...FABRICANTE);
  u16(NO_GPS);
  entrada(1, 2, 2, () => b.push(0x53, 0, 0, 0)); // S
  entrada(2, 5, 3, () => u32(DA_LATITUDE));
  entrada(3, 2, 2, () => b.push(0x57, 0, 0, 0)); // W
  entrada(4, 5, 3, () => u32(DA_LONGITUDE));
  u32(0);
  for (const [n, d] of [[23, 1], [33, 1], [1234, 100], [46, 1], [38, 1], [5678, 100]]) { u32(n); u32(d); }
  const corpo = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from(b)]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (corpo.length + 2) >> 8, (corpo.length + 2) & 255]), corpo]);
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}
/** A largura e a altura de um JPEG (o SOF) ou de um PNG (o IHDR). */
function tamanhoDaFoto(b) {
  if (b[0] === 0x89 && b.subarray(1, 4).toString('latin1') === 'PNG') return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { largura: b.readUInt16BE(i + 7), altura: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
/** Os bytes de um Blob que a própria página faz (`expr`: a Promise dele), trazidos em base64. */
async function bytesDaPagina(nav, expr) {
  return Buffer.from(await js(nav, `(async () => { const b = await (${expr}); const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); })()`), 'base64');
}

test('Gemini Code Web no navegador (v0.101.0): fotos no chat — o clipe escolhe, o navegador desenha de novo (na orientação certa, sem o EXIF e o GPS, no máximo 2048 px, PNG só com transparência), a IA vê cada foto pelo nome (também nas falas seguintes e depois de recarregar), guardada só cifrada, o tipo vem dos bytes (texto, HEIC, foto e vídeo estragados recusados), o conselho não leva foto, e apagar a conversa apaga as fotos', { skip: pular, timeout: 300000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos por fala
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');

  // as fotos de teste, feitas pelo próprio navegador: 300x100 (o terço da esquerda vermelho, o resto azul), que com a
  // orientação 6 aparece em pé (100x300, vermelho em cima); e um PNG grande com transparência
  const jpeg = await bytesDaPagina(nav, '(() => { const c = new OffscreenCanvas(300, 100); const x = c.getContext("2d"); x.fillStyle = "#ff0000"; x.fillRect(0, 0, 100, 100); x.fillStyle = "#0000ff"; x.fillRect(100, 0, 200, 100); return c.convertToBlob({ type: "image/jpeg", quality: 0.95 }); })()');
  const comGps = comExif(jpeg);
  assert.ok(comGps.includes(Buffer.from('Exif\0\0')) && comGps.includes(Buffer.from('FabricanteFalso')));
  const png = await bytesDaPagina(nav, '(() => { const c = new OffscreenCanvas(2600, 1300); const x = c.getContext("2d"); x.fillStyle = "rgba(0, 128, 0, 0.5)"; x.fillRect(0, 0, 1300, 1300); x.fillStyle = "#ffcc00"; x.fillRect(1300, 0, 1300, 1300); return c.convertToBlob({ type: "image/png" }); })()');
  assert.deepEqual(tamanhoDaFoto(png), { largura: 2600, altura: 1300 });
  const ARQ = { foto: path.join(HOME, 'IMG_0001.jpg'), png: path.join(HOME, 'transparente.png'), video: path.join(HOME, 'ferias.mp4'), disfarcado: path.join(HOME, 'na-verdade-video.jpg') };
  const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom', 'latin1'), Buffer.alloc(200, 7)]);
  fs.writeFileSync(ARQ.foto, comGps);
  fs.writeFileSync(ARQ.png, png);
  fs.writeFileSync(ARQ.video, MP4);
  fs.writeFileSync(ARQ.disfarcado, MP4);
  const escolher = (...arquivos) => escolherArquivos(nav, '#arquivo', ...arquivos);
  const bandeja = () => js(nav, '[...document.querySelectorAll("#anexos .anexo")].map((li) => ({ estado: li.dataset.estado, nome: li.querySelector(".anexo-nome").textContent, texto: li.querySelector(".anexo-estado").textContent }))');
  const SEM_FILA = '[...document.querySelectorAll("#anexos .anexo")].every((li) => li.dataset.estado === "pronto" || li.dataset.estado === "erro")';
  // as cores de uma foto que foi para o Google (decodificada pelo próprio navegador), nos pontos pedidos
  const cores = (foto, pontos) => js(nav, `(async () => { const s = atob(${JSON.stringify(foto.data)}); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const bm = await createImageBitmap(new Blob([u], { type: ${JSON.stringify(foto.mimeType)} })); const c = new OffscreenCanvas(bm.width, bm.height); const x = c.getContext("2d"); x.drawImage(bm, 0, 0); return ${JSON.stringify(pontos)}.map(([px, py]) => Array.from(x.getImageData(px, py, 1, 1).data)); })()`);
  const vermelho = ([r, g, b]) => r > 200 && g < 60 && b < 60;
  const azul = ([r, g, b]) => b > 200 && r < 60 && g < 60;
  const chavesDosDados = () => js(nav, 'new Promise((ok) => { const r = indexedDB.open("gemini-code-web", 1); r.onsuccess = () => { const q = r.result.transaction("dados", "readonly").objectStore("dados").getAllKeys(); q.onsuccess = () => ok(q.result.map(String).sort()); }; })');
  const fotosGuardadas = async () => (await chavesDosDados()).filter((k) => k.startsWith('foto:'));
  const ROTULO = (nome) => `[foto que a pessoa mandou: "${nome}"]`;

  // 1) o clipe: a foto com o EXIF entra na bandeja já preparada (o mesmo nome; a prévia é a foto que a IA vai ver)
  await escolher(ARQ.foto);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 20000);
  let b = await bandeja();
  assert.equal(b[0].estado, 'pronto', JSON.stringify(b));
  assert.equal(b[0].nome, 'IMG_0001.jpg');
  assert.match(b[0].texto, / · pronto$/);
  await esperar(nav, '(() => { const i = document.querySelector("#anexos .anexo-previa img"); return i && i.complete && i.naturalWidth > 0 && i.src.startsWith("blob:"); })()');
  assert.deepEqual(await js(nav, '(() => { const i = document.querySelector("#anexos .anexo-previa img"); return [i.naturalWidth, i.naturalHeight]; })()'), [100, 300], 'a prévia já em pé');
  assert.equal(await js(nav, 'document.querySelector("#anexos .anexo-tirar").getAttribute("aria-label")'), 'Tirar IMG_0001.jpg');
  // a bandeja com a foto passa na mesma auditoria das páginas (contraste, alvos de toque, nomes, ids, imagens)
  assert.deepEqual(await js(nav, `(${require('./auditoriaPagina').auditar.toString()})()`), [], 'a auditoria com a foto na bandeja');

  // 2) a mensagem: o rótulo com o nome e a foto vão antes do texto; a foto foi desenhada de novo (em pé, sem EXIF/GPS)
  let antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['É um retângulo vermelho em cima ', 'e azul embaixo.'] });
  await enviar(nav, 'o que tem nesta foto?');
  let ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  let partes = ps[0].corpo.contents.at(-1).parts;
  assert.deepEqual(partes.map((p) => Object.keys(p)[0]), ['text', 'inlineData', 'text']);
  assert.equal(partes[0].text, ROTULO('IMG_0001.jpg'));
  assert.equal(partes[2].text, 'o que tem nesta foto?');
  const foto1 = partes[1].inlineData;
  assert.equal(foto1.mimeType, 'image/jpeg');
  const bytes1 = Buffer.from(foto1.data, 'base64');
  assert.deepEqual([...bytes1.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.deepEqual(tamanhoDaFoto(bytes1), { largura: 100, altura: 300 }, 'em pé, como a pessoa vê');
  assert.ok(!bytes1.includes(Buffer.from('Exif')), 'sem o EXIF');
  assert.ok(!bytes1.includes(Buffer.from('FabricanteFalso')), 'sem o fabricante');
  assert.ok(!bytes1.includes(Buffer.from([0xff, 0xe1])), 'nenhum APP1 (nem o GPS)');
  const [emCima, embaixo] = await cores(foto1, [[50, 30], [50, 250]]);
  assert.ok(vermelho(emCima), `em cima: ${emCima}`);
  assert.ok(azul(embaixo), `embaixo: ${embaixo}`);
  assert.match(ps[0].corpo.systemInstruction.parts[0].text, /A pessoa pode mandar fotos, áudios e vídeos pelo clipe/);
  assert.deepEqual(await bandeja(), [], 'a bandeja esvazia');
  // na tela: a foto na sua fala (a prévia da bandeja), e a resposta
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".msg-voce figure.midia-imagem .midia-nome")].map((n) => n.textContent)'), ['IMG_0001.jpg']);
  assert.equal((await respostas(nav)).at(-1), 'É um retângulo vermelho em cima e azul embaixo.');
  // guardada só cifrada: os bytes (cifrado 3, nada do JPEG em claro) e o índice (cifrado 2), da conversa
  let guardadas = await fotosGuardadas();
  assert.equal(guardadas.length, 1);
  const cifrada = await lerLoja(nav, 'dados', guardadas[0]);
  assert.equal(cifrada.cifrado, 3);
  assert.ok(!cifrada.claro.includes('JFIF') && !cifrada.claro.includes('IMG_0001'), 'nada da foto em claro');
  assert.equal((await lerLoja(nav, 'dados', 'fotos')).cifrado, 2);
  assert.ok(!(await lerLoja(nav, 'dados', 'fotos')).claro.includes('foto_'), 'nem o índice em claro');

  // 3) a fala seguinte leva a foto de novo (a IA não guarda nada entre um pedido e outro)
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Vermelho.'] });
  await enviar(nav, 'e qual cor fica em cima?');
  ps = await streams(nav, antes);
  const conteudos = ps[0].corpo.contents;
  assert.deepEqual(conteudos[0].parts.map((p) => p.text || p.inlineData.mimeType), [ROTULO('IMG_0001.jpg'), 'image/jpeg', 'o que tem nesta foto?']);
  assert.equal(conteudos[0].parts[1].inlineData.data, foto1.data, 'os mesmos bytes');
  assert.deepEqual(conteudos.at(-1).parts, [{ text: 'e qual cor fica em cima?' }]);

  // 4) recarregando: a foto volta na sua fala (do armazenamento cifrado) e segue indo para a IA
  await recarregar(nav);
  await esperar(nav, '(() => { const i = document.querySelector(".msg-voce figure.midia-imagem img"); return i && i.complete && i.naturalWidth > 0; })()', 20000);
  assert.deepEqual(await js(nav, '(() => { const i = document.querySelector(".msg-voce figure.midia-imagem img"); return [i.naturalWidth, i.naturalHeight]; })()'), [100, 300]);
  const hist = JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.text())'));
  const daPessoa = hist.mensagens.filter((m) => m.quem === 'voce');
  assert.equal(daPessoa[0].texto, 'o que tem nesta foto?');
  assert.deepEqual(daPessoa[0].midias.map((m) => [m.nome, m.midia, m.tamanho]), [['IMG_0001.jpg', 'imagem', bytes1.length]]);
  assert.ok(!JSON.stringify(hist).includes(foto1.data.slice(0, 40)), 'o histórico da página não leva os bytes');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Azul embaixo.'] });
  await enviar(nav, 'e embaixo?');
  ps = await streams(nav, antes);
  assert.equal(ps[0].corpo.contents[0].parts[1].inlineData.data, foto1.data, 'lida do cofre depois de recarregar');

  // 5) só a foto, sem texto: um PNG grande com transparência fica PNG, com no máximo 2048 px, e a transparência fica
  await escolher(ARQ.png);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 30000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => [x.estado, x.nome]), [['pronto', 'transparente.png']], JSON.stringify(b));
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Metade verde transparente, metade amarela.'] });
  await enviar(nav, '');
  ps = await streams(nav, antes);
  partes = ps[0].corpo.contents.at(-1).parts;
  assert.deepEqual(partes.map((p) => p.text || p.inlineData.mimeType), [ROTULO('transparente.png'), 'image/png'], 'só a foto, sem texto');
  const bytes2 = Buffer.from(partes[1].inlineData.data, 'base64');
  assert.deepEqual(tamanhoDaFoto(bytes2), { largura: 2048, altura: 1024 }, 'no máximo 2048 px no lado maior');
  const [verde, amarelo] = await cores(partes[1].inlineData, [[500, 500], [1500, 500]]);
  assert.ok(verde[3] > 100 && verde[3] < 160 && verde[1] > 100, `a transparência fica: ${verde}`);
  assert.equal(amarelo[3], 255);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".msg-voce")].at(-1).querySelectorAll(".balao").length'), 0, 'a fala só de foto não tem balão de texto');
  assert.equal((await fotosGuardadas()).length, 2);

  // 5b) uma foto solta (a página fechou, ou o app trancou, antes de ela ficar da conversa) sai depois de um dia, quando
  // outra foto é guardada; mas a que uma conversa guardada mostra volta a ser dela (nunca some de uma conversa)
  const SOLTA = `foto_${'ab'.repeat(8)}`;
  const dona = await js(nav, 'GeminiWebBase.dados.ler("fotos").then((l) => l[0].conversa)');
  assert.ok(typeof dona === 'string' && dona.length > 0, 'a foto é da conversa');
  await js(nav, `(async () => {
    const D = GeminiWebBase.dados;
    const l = await D.ler('fotos');
    const anteontem = Date.now() - 2 * 24 * 60 * 60 * 1000;
    l[0] = { ...l[0], conversa: null, em: anteontem };
    await D.guardarBinario(${JSON.stringify(`foto:${SOLTA}`)}, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    l.unshift({ id: ${JSON.stringify(SOLTA)}, tamanho: 4, em: anteontem, conversa: null });
    await D.guardar('fotos', l);
  })()`);
  assert.equal((await fotosGuardadas()).length, 3);
  await escolher(ARQ.foto);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 20000);
  await fila(nav, { sse: ['A mesma foto de antes.'] });
  await enviar(nav, '');
  const indice = await js(nav, 'GeminiWebBase.dados.ler("fotos")');
  assert.ok(!indice.some((e) => e.id === SOLTA), 'a solta de ninguém saiu do índice');
  assert.ok(!(await fotosGuardadas()).includes(`foto:${SOLTA}`), 'e do armazenamento');
  assert.deepEqual(indice.map((e) => e.conversa), [dona, dona, dona], 'a que a conversa mostra voltou a ser dela, e a nova também é');
  assert.deepEqual(indice.map((e) => e.em), [...indice.map((e) => e.em)].sort((a, b) => a - b), 'na ordem da idade');
  assert.equal((await fotosGuardadas()).length, 3);

  // 6) o tipo vem dos bytes: um vídeo estragado é recusado com o motivo (v0.102.0: o vídeo vai, quando o navegador abre),
  // também com nome de foto
  await escolher(ARQ.video, ARQ.disfarcado);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 2 && ${SEM_FILA}`, 30000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => x.estado), ['erro', 'erro'], JSON.stringify(b));
  assert.equal(b[0].texto, 'o navegador não conseguiu abrir esse vídeo (o formato pode não ser aceito neste navegador, ou o arquivo está estragado): tente MP4 ou WebM');
  assert.equal(b[1].texto, 'o navegador não conseguiu abrir esse vídeo (o formato pode não ser aceito neste navegador, ou o arquivo está estragado): tente MP4 ou WebM');
  await js(nav, 'document.querySelectorAll("#anexos .anexo-tirar").forEach((x) => x.click())');
  assert.deepEqual(await bandeja(), []);
  // pela API, o que não é foto e o que não abre: o motivo em português, nada guardado
  const mandarArquivo = (bytes, nome) => js(nav, `GeminiWebApi.pedir("/api/enviar", { arquivo: new File([new Uint8Array(${JSON.stringify([...bytes])})], ${JSON.stringify(nome)}), tipo: "image/jpeg" }).then(async (r) => [r.status, (await r.json()).erro])`);
  const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic\0\0\0\0mif1heic', 'latin1'), Buffer.alloc(120, 3)]);
  const ESTRAGADA = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 0x43]), Buffer.alloc(200, 0x5a)]);
  assert.deepEqual(await mandarArquivo(Buffer.from('olá, isto é um texto e não uma foto'), 'nota.jpg'), [415, 'isso não é uma foto, um áudio nem um vídeo que eu conheça: mande uma foto (JPEG, PNG, WebP, GIF, BMP, HEIC ou AVIF), um áudio (MP3, M4A, OGG, WAV ou FLAC) ou um vídeo (MP4, WebM ou MOV)']);
  assert.deepEqual(await mandarArquivo(HEIC, 'IMG_0002.HEIC'), [415, 'este navegador não abre fotos HEIC (o formato do iPhone): mande pelo Safari, ou no iPhone use Ajustes > Câmera > Formatos > "Mais Compatível"']);
  assert.deepEqual(await mandarArquivo(ESTRAGADA, 'estragada.jpg'), [415, 'o navegador não conseguiu abrir essa foto (ela pode estar estragada)']);
  assert.deepEqual(await mandarArquivo(Buffer.alloc(0), 'vazia.jpg'), [400, 'o arquivo está vazio']);
  // uma foto que não veio do /api/enviar desta página não vai
  const falsa = await js(nav, 'GeminiWebApi.pedir("/api/conversa", { texto: "olha", anexos: ["foto_0123456789abcdef"] }).then(async (r) => [r.status, (await r.json()).erro])');
  assert.deepEqual(falsa, [400, 'arquivo desconhecido ou demais: escolha de novo (o arquivo escolhido fica só nesta página até a mensagem ir)']);
  // 7) o conselho avalia só a ideia escrita
  const pronta = await js(nav, `GeminiWebApi.pedir("/api/enviar", { arquivo: new File([new Uint8Array(${JSON.stringify([...jpeg])})], "ideia.jpg"), tipo: "image/jpeg" }).then((r) => r.json())`);
  assert.equal(pronta.ok, true);
  assert.match(pronta.id, /^foto_[a-f0-9]{16}$/);
  assert.deepEqual([pronta.nome, pronta.largura, pronta.altura], ['ideia.jpg', 300, 100], 'sem EXIF, deitada como veio');
  const conselho = await js(nav, `GeminiWebApi.pedir("/api/conversa", { texto: "Abrir uma padaria artesanal no bairro, com pão de fermentação natural e entrega de bicicleta.", conselho: { objetivo: "negocio" }, anexos: [${JSON.stringify(pronta.id)}] }).then(async (r) => [r.status, (await r.json()).erro])`);
  assert.deepEqual(conselho, [400, 'o conselho avalia só a ideia escrita: tire a foto']);
  assert.equal((await fotosGuardadas()).length, 3, 'nada guardado pelos recusados');

  // 8) exportar leva as fotos pelo nome; apagar a conversa apaga as fotos dela (e a /api/midia não serve mais nenhuma)
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  const menu = async (acao) => {
    await js(nav, 'document.querySelector("#lista-conversas .item-conversa .menu-conversa").click()');
    await esperar(nav, 'document.getElementById("dlg-conversa").open');
    await js(nav, `document.querySelector('#dlg-conversa button[value="${acao}"]').click()`);
    await esperar(nav, '!document.getElementById("dlg-conversa").open');
  };
  await js(nav, 'window.__md = null; const criarUrl = URL.createObjectURL; URL.createObjectURL = (b) => { if (b && /markdown/.test(b.type)) b.text().then((t) => { window.__md = t; }); return criarUrl.call(URL, b); }');
  await menu('exportar');
  await esperar(nav, 'typeof window.__md === "string"');
  const md = await js(nav, 'window.__md');
  assert.ok(md.includes('(foto: IMG_0001.jpg)') && md.includes('(foto: transparente.png)'), md);
  assert.doesNotMatch(md, /foto_[a-f0-9]{16}|\/9j\/|iVBORw0KGgo/, 'nem os ids, nem os bytes');
  const ids = (await fotosGuardadas()).map((k) => k.slice('foto:'.length));
  const statusDa = (id) => js(nav, `GeminiWebApi.pedir("/api/midia", { id: ${JSON.stringify(id)} }).then((r) => r.status)`);
  for (const id of ids) assert.equal(await statusDa(id), 200, id);
  await js(nav, 'window.confirm = () => true');
  await menu('apagar');
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 0');
  const fim = Date.now() + 10000;
  while ((await fotosGuardadas()).length && Date.now() < fim) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(await fotosGuardadas(), [], 'as fotos da conversa apagada saem do armazenamento');
  assert.deepEqual(await lerLoja(nav, 'dados', 'fotos').then((x) => x && x.cifrado), 2, 'o índice fica, vazio e cifrado');
  for (const id of ids) assert.equal(await statusDa(id), 404, `${id} depois de apagar a conversa`);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.101.0): mudar com IA a foto da pessoa (e a imagem criada) — criar_imagem com o nome: a pergunta diz e mostra a foto, ela vai antes da descrição (sem proporção, a da foto), o nome é achado sem maiúsculas e sem extensão, a imagem criada se muda pelo nome que o resultado disse, e o nome que não está na conversa, mais de 3 fotos e a foto que não está mais guardada são ditos para a IA', { skip: pular, timeout: 300000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos por fala
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');

  const jpeg = await bytesDaPagina(nav, '(() => { const c = new OffscreenCanvas(300, 200); const x = c.getContext("2d"); x.fillStyle = "#3366cc"; x.fillRect(0, 0, 300, 200); x.fillStyle = "#ffcc00"; x.beginPath(); x.arc(150, 100, 60, 0, 7); x.fill(); return c.convertToBlob({ type: "image/jpeg", quality: 0.9 }); })()');
  const ARQ = path.join(HOME, 'Praia.JPG');
  fs.writeFileSync(ARQ, jpeg);
  const ASSINATURA = 'YXNzaW5hdHVyYS1kby1wZW5zYW1lbnRv';
  const chamada = (id, args) => ({ functionCall: { name: 'criar_imagem', args, id }, thoughtSignature: ASSINATURA });
  const deImagem = async (desde) => (await pedidos(nav)).slice(desde).filter((p) => p.url.includes(':generateContent') && /banana|-image/.test(p.url));
  const mandar = (t) => js(nav, `document.getElementById('texto').value = ${JSON.stringify(t)}; document.getElementById('form').requestSubmit()`);
  const CARTAO_ABERTO = 'Boolean(document.querySelector(".msg-pergunta .cartao-botoes"))';
  const textoDoCartao = () => js(nav, '[...document.querySelectorAll(".msg-pergunta .cartao-texto")].at(-1).textContent');
  const tocar = (rotulo) => js(nav, `[...document.querySelectorAll(".msg-pergunta .cartao-botoes button")].find((b) => b.textContent === ${JSON.stringify(rotulo)}).click()`);
  const cartoes = () => js(nav, 'document.querySelectorAll(".msg-pergunta").length');
  const resultados = (p) => p.corpo.contents.at(-1).parts.map((x) => x.functionResponse && [x.functionResponse.id, x.functionResponse.response.resultado || x.functionResponse.response.erro]);

  // 1) a foto vai pelo clipe com o pedido; a IA chama criar_imagem com "praia" (o nome sem maiúsculas e sem extensão)
  await escolherArquivos(nav, '#arquivo', ARQ);
  await esperar(nav, '(() => { const a = document.querySelector("#anexos .anexo"); return a && a.dataset.estado === "pronto"; })()', 20000);
  assert.equal(await js(nav, 'document.querySelector("#anexos .anexo-nome").textContent'), 'Praia.jpg', 'a extensão do formato em que ela ficou');
  let antes = (await pedidos(nav)).length;
  const DESCRICAO = 'a mesma cena, só o sol amarelo, sem o fundo azul';
  await fila(nav, { sse: ['Vou tirar o fundo.', { partes: [chamada('e1', { descricao: DESCRICAO, fotos: ['praia'], fundo: 'transparente' })] }] }, { sse: ['Pronto: tirei o fundo.'] });
  await mandar('tira o fundo azul dessa foto');
  await esperar(nav, CARTAO_ABERTO, 30000);
  // a pergunta diz a foto, o modelo, o tamanho (sem proporção: a da foto) e o preço, e mostra a foto
  const pergunta = await textoDoCartao();
  assert.match(pergunta, /^Criar uma imagem com IA a partir de "Praia\.jpg": "a mesma cena, só o sol amarelo, sem o fundo azul"\nNano Banana 3, 2K, fundo transparente — cerca de US\$ \d+,\d\d no plano pago\.\n"Praia\.jpg" vai junto do pedido e fica como está \(a imagem nova aparece na conversa\)\.\n/, pergunta);
  await esperar(nav, '(() => { const i = document.querySelector(".msg-pergunta figure.midia-imagem img"); return i && i.complete && i.naturalWidth > 0; })()', 20000);
  assert.deepEqual(await js(nav, '(() => { const f = document.querySelector(".msg-pergunta figure.midia-imagem"); return [f.querySelector(".midia-nome").textContent, f.querySelector("img").naturalWidth, f.querySelector("img").naturalHeight]; })()'), ['Praia.jpg', 300, 200]);
  // a pergunta com a foto passa na mesma auditoria das páginas (contraste, alvos de toque, nomes, ids, imagens)
  assert.deepEqual(await js(nav, `(${require('./auditoriaPagina').auditar.toString()})()`), [], 'a auditoria com o cartão aberto');
  assert.equal((await deImagem(antes)).length, 0, 'nenhuma imagem pedida antes de a pessoa permitir');
  const doChat = (await streams(nav, antes))[0].corpo.contents.at(-1).parts;
  assert.deepEqual(doChat.map((p) => p.text || p.inlineData.mimeType), ['[foto que a pessoa mandou: "Praia.jpg"]', 'image/jpeg', 'tira o fundo azul dessa foto']);
  assert.ok(/fotos/.test(JSON.stringify((await streams(nav, antes))[0].corpo.tools)), 'a ferramenta diz como usar as fotos');
  await tocar('Permitir');
  await esperar(nav, PRONTO, 60000);
  // o pedido ao Nano Banana 3: a mesma foto que a IA do chat viu, antes da descrição; sem proporção (a da foto)
  const im = await deImagem(antes);
  assert.equal(im.length, 1);
  assert.equal(im[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent');
  assert.equal(im[0].chave, CHAVE);
  assert.deepEqual(im[0].corpo.contents, [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: doChat[1].inlineData.data } }, { text: DESCRICAO }] }]);
  assert.equal(im[0].corpo.generationConfig.imageConfig.aspectRatio, undefined, 'a proporção da foto');
  assert.equal(im[0].corpo.generationConfig.imageConfig.imageSize, '2K');
  assert.equal(im[0].corpo.generationConfig.imageConfig.background, 'TRANSPARENT');
  // o resultado diz a foto usada e o nome da imagem nova
  let ps = await streams(nav, antes);
  assert.equal(ps.length, 2);
  const [[, feito]] = resultados(ps[1]);
  const nomeDaNova = /^Imagem criada a partir de "Praia\.jpg" e mostrada na conversa: "(imagem-\d{8}-\d{6}(?:-\d+)?\.png)" \(Nano Banana 3, 2K\)\.$/.exec(feito);
  assert.ok(nomeDaNova, feito);
  await esperar(nav, '(() => { const i = document.querySelector(".msg-agente figure.midia-imagem img"); return i && i.complete && i.naturalWidth > 0; })()', 20000);
  assert.equal(await js(nav, 'document.querySelector(".msg-agente figure.midia-imagem .midia-nome").textContent'), nomeDaNova[1]);
  assert.equal((await respostas(nav)).at(-1), 'Pronto: tirei o fundo.');
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-pergunta .cartao-estado")].at(-1).textContent'), 'Você permitiu.');

  // 2) a imagem criada também se muda pelo nome; com "sempre", a próxima até esse preço não pergunta
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [chamada('e2', { descricao: 'a mesma imagem, com o sol laranja', fotos: [nomeDaNova[1]], formato: 'quadrado' })] }] }, { sse: ['Mudei a cor.'] });
  await mandar('agora deixa o sol laranja');
  await esperar(nav, CARTAO_ABERTO, 30000);
  assert.match(await textoDoCartao(), new RegExp(`^Criar uma imagem com IA a partir de "${nomeDaNova[1].replace(/\./g, '\\.')}": "a mesma imagem, com o sol laranja"\\nNano Banana 3, 2K, 1:1 — `), 'com formato, a proporção pedida');
  await esperar(nav, '(() => { const i = [...document.querySelectorAll(".msg-pergunta")].at(-1).querySelector("figure.midia-imagem img"); return i && i.complete && i.naturalWidth > 0; })()', 20000);
  await js(nav, '(() => { const f = [...document.querySelectorAll(".msg-pergunta .cartao-outra")].at(-1); f.querySelector("input").value = "sempre"; f.requestSubmit(); })()');
  await esperar(nav, PRONTO, 60000);
  const im2 = await deImagem(antes);
  assert.equal(im2.length, 1);
  const [daNova] = im2[0].corpo.contents[0].parts;
  assert.equal(daNova.inlineData.mimeType, 'image/png');
  assert.equal(daNova.inlineData.data, PNG_DA_IA.toString('base64'), 'os bytes da imagem que o Nano Banana fez (da memória da página)');
  assert.equal(im2[0].corpo.generationConfig.imageConfig.aspectRatio, '1:1');
  ps = await streams(nav, antes);
  const segunda = new RegExp(`^Imagem criada a partir de "${nomeDaNova[1].replace(/\./g, '\\.')}" e mostrada na conversa: "(imagem-\\d{8}-\\d{6}(?:-\\d+)?\\.png)" \\(Nano Banana 3, 2K, 1:1\\)\\.$`).exec(resultados(ps[1])[0][1]);
  assert.ok(segunda, resultados(ps[1])[0][1]);
  assert.notEqual(segunda[1], nomeDaNova[1], 'a imagem nova tem outro nome (mesmo no mesmo segundo)');

  // 3) um nome que não está na conversa e mais de 3 fotos: nenhuma pergunta, nenhuma imagem; a IA fica sabendo por quê
  const antesDosCartoes = await cartoes();
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [chamada('e3', { descricao: 'um gato', fotos: ['gato.png'] }), chamada('e4', { descricao: 'tudo junto', fotos: ['a', 'b', 'c', 'd'] })] }] }, { sse: ['Não achei essa foto.'] });
  await mandar('usa a foto do gato');
  await esperar(nav, PRONTO, 60000);
  assert.equal(await cartoes(), antesDosCartoes, 'nenhuma pergunta');
  assert.equal((await deImagem(antes)).length, 0, 'nenhuma imagem pedida');
  ps = await streams(nav, antes);
  assert.deepEqual(resultados(ps[1]), [
    ['e3', `não achei a foto "gato.png" nesta conversa. As fotos que a pessoa mandou: "Praia.jpg". As imagens que você criou: "${segunda[1]}", "${nomeDaNova[1]}".`],
    ['e4', 'no máximo 3 fotos por imagem.'],
  ]);
  assert.equal((await respostas(nav)).at(-1), 'Não achei essa foto.');

  // 4) depois de recarregar, a foto cujos bytes sumiram do cofre: o pedido do chat diz que ela não foi, e criar_imagem
  // diz para pedir a foto de novo (nada é pedido ao Google)
  await recarregar(nav);
  await esperar(nav, '(() => { const i = document.querySelector(".msg-voce figure.midia-imagem img"); return i && i.complete && i.naturalWidth > 0; })()', 20000);
  const idDaFoto = await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.json()).then((h) => h.mensagens.find((m) => m.quem === "voce").midias[0].id)');
  assert.match(idDaFoto, /^foto_[a-f0-9]{16}$/);
  await js(nav, `GeminiWebBase.dados.apagar(${JSON.stringify(`foto:${idDaFoto}`)})`);
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [chamada('e5', { descricao: 'em preto e branco', fotos: ['Praia.jpg'] })] }] }, { sse: ['Ela não está mais aqui.'] });
  await mandar('e a da praia em preto e branco?');
  await esperar(nav, PRONTO, 60000);
  ps = await streams(nav, antes);
  assert.deepEqual(ps[0].corpo.contents[0].parts.map((p) => p.text), ['[foto que a pessoa mandou: "Praia.jpg" (a imagem não foi junto desta vez: passou do limite de fotos de um pedido ou não está mais guardada neste navegador; se precisar dela, peça para a pessoa mandar de novo)]', 'tira o fundo azul dessa foto']);
  assert.deepEqual(resultados(ps[1]), [['e5', 'a foto "Praia.jpg" não está mais guardada neste navegador: peça para a pessoa mandar de novo.']]);
  assert.equal((await deImagem(antes)).length, 0);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

// v0.102.0: os áudios de teste, feitos pelo ffmpeg (no CI ele é instalado e GEMINI_CODE_EXIGIR_MIDIA=1 não deixa pular)
const FFMPEG = require('../src/video').acharFfmpeg();
const EXIGIR_MIDIA = process.env.GEMINI_CODE_EXIGIR_MIDIA === '1';
const semFfmpeg = !FFMPEG && !EXIGIR_MIDIA && 'sem ffmpeg';
function ffmpeg(...args) {
  assert.ok(FFMPEG, 'ffmpeg não encontrado (GEMINI_CODE_EXIGIR_MIDIA=1)');
  require('child_process').execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
}
/** Um som (OGG, WAV...) -> as amostras em 16 kHz, mono, de 16 bits (pelo ffmpeg). */
function amostrasDe(bytes, ext) {
  const dir = fs.mkdtempSync(path.join(HOME, 'som-'));
  const entrada = path.join(dir, `entrada${ext}`);
  const saida = path.join(dir, 'saida.raw');
  fs.writeFileSync(entrada, bytes);
  ffmpeg('-i', entrada, '-f', 's16le', '-ac', '1', '-ar', '16000', saida);
  const b = fs.readFileSync(saida);
  fs.rmSync(dir, { recursive: true, force: true });
  return new Int16Array(b.buffer, b.byteOffset, Math.floor(b.length / 2));
}
/** A frequência de um seno (Hz), pelas passagens por zero no meio do som (longe do começo e do fim). */
function frequencia(amostras, taxa = 16000) {
  const ini = Math.floor(amostras.length * 0.2);
  const fim = Math.floor(amostras.length * 0.8);
  let cruzou = 0;
  for (let i = ini + 1; i < fim; i++) if ((amostras[i - 1] < 0) !== (amostras[i] < 0)) cruzou++;
  return cruzou / 2 / ((fim - ini) / taxa);
}
/** O OGG que foi ao Google: Opus, um canal, sem comentário nenhum, e o som de volta (pelo ffmpeg). */
function conferirOgg(dado, { segundos, hz }) {
  assert.equal(dado.mimeType, 'audio/ogg');
  const b = Buffer.from(dado.data, 'base64');
  assert.equal(b.subarray(0, 4).toString('latin1'), 'OggS');
  const cabeca = b.indexOf(Buffer.from('OpusHead'));
  assert.ok(cabeca > 0 && b[cabeca + 9] === 1, 'Opus mono');
  assert.equal(b.readUInt32LE(cabeca + 12), 16000, 'de um som de 16 kHz');
  const tags = b.indexOf(Buffer.from('OpusTags'));
  const vendedor = b.readUInt32LE(tags + 8);
  assert.equal(b.subarray(tags + 12, tags + 12 + vendedor).toString('latin1'), 'gemini-code');
  assert.equal(b.readUInt32LE(tags + 12 + vendedor), 0, 'nenhum comentário');
  const som = amostrasDe(b, '.ogg');
  assert.ok(Math.abs(som.length / 16000 - segundos) < 0.05, `duração ${som.length / 16000} s`);
  assert.ok(Math.abs(frequencia(som) - hz) < 6, `frequência ${frequencia(som)} Hz`);
  return b;
}

test('Gemini Code Web no navegador (v0.102.0): áudios no chat — o navegador abre o arquivo (OGG, MP3, WAV, M4A, WebM só de som) e o refaz em Opus 16 kHz mono sem nada do original (nem as etiquetas), a IA ouve com o nome e a duração (também nas falas seguintes e depois de recarregar), o player toca o mesmo som, guardado só cifrado, se o Google recusar o Opus vai de novo em WAV, sem o codificador fica WAV, longo demais e estragado recusados com o motivo, o conselho não leva áudio, e apagar a conversa apaga os áudios', { skip: pular || semFfmpeg, timeout: 300000 }, async (t) => {
  const ARQ = {
    voz: path.join(HOME, 'voz.ogg'), mp3: path.join(HOME, 'entrevista.mp3'), wav: path.join(HOME, 'gravacao.wav'), m4a: path.join(HOME, 'nota.m4a'),
    webm: path.join(HOME, 'so-som.webm'), longo: path.join(HOME, 'longo.mp3'), estragado: path.join(HOME, 'estragado.mp3'),
  };
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=440:duration=6:sample_rate=48000', '-ac', '2', '-c:a', 'opus', '-strict', '-2', '-b:a', '64k', ARQ.voz);
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=660:duration=4:sample_rate=44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '96k', '-metadata', 'title=ReuniaoSecreta', '-metadata', 'comment=GPS -23.55 -46.63', ARQ.mp3);
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=330:duration=3:sample_rate=44100', '-ac', '2', '-c:a', 'pcm_s16le', '-metadata', 'artist=AparelhoDoFulano', ARQ.wav);
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=550:duration=2:sample_rate=44100', '-c:a', 'aac', '-b:a', '64k', ARQ.m4a);
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=500:duration=2:sample_rate=48000', '-c:a', 'opus', '-strict', '-2', '-f', 'webm', ARQ.webm);
  ffmpeg('-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', '605', '-c:a', 'libmp3lame', '-b:a', '8k', ARQ.longo);
  fs.writeFileSync(ARQ.estragado, Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(3000, 0x5a)]));
  assert.ok(fs.readFileSync(ARQ.mp3).includes(Buffer.from('ReuniaoSecreta')) && fs.readFileSync(ARQ.wav).includes(Buffer.from('AparelhoDoFulano')), 'os originais têm as etiquetas');

  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos por fala
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  assert.equal(await js(nav, 'document.getElementById("arquivo").accept'), 'image/*,audio/*,video/*');
  assert.equal(await js(nav, 'document.getElementById("btn-anexar").getAttribute("aria-label")'), 'Mandar foto, áudio ou vídeo');

  const escolher = (...arquivos) => escolherArquivos(nav, '#arquivo', ...arquivos);
  const bandeja = () => js(nav, '[...document.querySelectorAll("#anexos .anexo")].map((li) => ({ estado: li.dataset.estado, nome: li.querySelector(".anexo-nome").textContent, texto: li.querySelector(".anexo-estado").textContent, icone: (li.querySelector(".anexo-icone") || {}).textContent || "" }))');
  const SEM_FILA = '[...document.querySelectorAll("#anexos .anexo")].every((li) => li.dataset.estado === "pronto" || li.dataset.estado === "erro")';
  const chavesDosDados = () => js(nav, 'new Promise((ok) => { const r = indexedDB.open("gemini-code-web", 1); r.onsuccess = () => { const q = r.result.transaction("dados", "readonly").objectStore("dados").getAllKeys(); q.onsuccess = () => ok(q.result.map(String).sort()); }; })');
  const audiosGuardados = async () => (await chavesDosDados()).filter((k) => k.startsWith('audio:'));
  const ROTULO = (nome, duracao) => `[áudio que a pessoa mandou: "${nome}", ${duracao}]`;

  // 1) o clipe: o OGG estéreo de 48 kHz entra pronto, com a duração e o ícone de som
  await escolher(ARQ.voz);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 30000);
  let b = await bandeja();
  assert.equal(b[0].estado, 'pronto', JSON.stringify(b));
  assert.equal(b[0].nome, 'voz.ogg');
  assert.match(b[0].texto, /^0:06 · [\d,]+ KB · pronto$/);
  assert.equal(b[0].icone, '♪');
  assert.deepEqual(await js(nav, `(${require('./auditoriaPagina').auditar.toString()})()`), [], 'a auditoria com o áudio na bandeja');

  // 2) a mensagem: o rótulo (nome e duração) e o som vão antes do texto
  let antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['É um apito contínuo, ', 'sem fala.'] });
  await enviar(nav, 'transcreve esse áudio');
  let ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  let partes = ps[0].corpo.contents.at(-1).parts;
  assert.deepEqual(partes.map((p) => Object.keys(p)[0]), ['text', 'inlineData', 'text']);
  assert.equal(partes[0].text, ROTULO('voz.ogg', '0:06'));
  assert.equal(partes[2].text, 'transcreve esse áudio');
  const voz = partes[1].inlineData;
  const bytesVoz = conferirOgg(voz, { segundos: 6, hz: 440 });
  assert.ok(bytesVoz.length < 40000, `Opus de 32 kbps: ${bytesVoz.length} bytes`);
  assert.match(ps[0].corpo.systemInstruction.parts[0].text, /fotos, áudios e vídeos pelo clipe: você vê cada foto e ouve cada áudio/);
  assert.deepEqual(await bandeja(), []);
  // na tela: o player na sua fala, com o mesmo som que a IA ouviu
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".msg-voce figure.midia-audio .midia-nome")].map((n) => n.textContent)'), ['voz.ogg']);
  await esperar(nav, '(() => { const a = document.querySelector(".msg-voce figure.midia-audio audio"); return a && a.src.startsWith("blob:") && a.readyState >= 1; })()');
  assert.ok(Math.abs(await js(nav, 'document.querySelector(".msg-voce figure.midia-audio audio").duration') - 6) < 0.1, 'o player tem os 6 s');
  assert.equal((await respostas(nav)).at(-1), 'É um apito contínuo, sem fala.');
  // guardado só cifrado
  let guardados = await audiosGuardados();
  assert.equal(guardados.length, 1);
  const cifrado = await lerLoja(nav, 'dados', guardados[0]);
  assert.equal(cifrado.cifrado, 3);
  assert.ok(!cifrado.claro.includes('OggS') && !cifrado.claro.includes('OpusHead'), 'nada do som em claro');
  assert.equal((await lerLoja(nav, 'dados', 'audios')).cifrado, 2);

  // 3) a fala seguinte leva o som de novo
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Uns 440 Hz.'] });
  await enviar(nav, 'qual a nota?');
  ps = await streams(nav, antes);
  assert.deepEqual(ps[0].corpo.contents[0].parts.map((p) => p.text || p.inlineData.mimeType), [ROTULO('voz.ogg', '0:06'), 'audio/ogg', 'transcreve esse áudio']);
  assert.equal(ps[0].corpo.contents[0].parts[1].inlineData.data, voz.data, 'os mesmos bytes');

  // 4) recarregando: o player volta (do armazenamento cifrado) e o som segue indo para a IA
  await recarregar(nav);
  await esperar(nav, '(() => { const a = document.querySelector(".msg-voce figure.midia-audio audio"); return a && a.src.startsWith("blob:") && a.readyState >= 1; })()', 20000);
  const hist = JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.text())'));
  assert.deepEqual(hist.mensagens.filter((m) => m.quem === 'voce')[0].midias.map((m) => [m.nome, m.midia, m.tamanho]), [['voz.ogg', 'audio', bytesVoz.length]]);
  assert.ok(!JSON.stringify(hist).includes(voz.data.slice(0, 40)), 'o histórico da página não leva os bytes');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Ainda o apito.'] });
  await enviar(nav, 'e agora?');
  ps = await streams(nav, antes);
  assert.equal(ps[0].corpo.contents[0].parts[1].inlineData.data, voz.data, 'lido do cofre depois de recarregar');

  // 5) MP3, WAV, M4A e um WebM só de som, de uma vez, sem texto: todos em OGG, sem as etiquetas do original
  await escolher(ARQ.mp3, ARQ.wav, ARQ.m4a, ARQ.webm);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 4 && ${SEM_FILA}`, 60000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => [x.estado, x.nome, x.icone]), [['pronto', 'entrevista.ogg', '♪'], ['pronto', 'gravacao.ogg', '♪'], ['pronto', 'nota.ogg', '♪'], ['pronto', 'so-som.ogg', '♪']], JSON.stringify(b));
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Quatro apitos.'] });
  await enviar(nav, '');
  ps = await streams(nav, antes);
  partes = ps[0].corpo.contents.at(-1).parts;
  assert.deepEqual(partes.filter((p) => p.text).map((p) => p.text), [ROTULO('entrevista.ogg', '0:04'), ROTULO('gravacao.ogg', '0:03'), ROTULO('nota.ogg', '0:02'), ROTULO('so-som.ogg', '0:02')]);
  const sons = partes.filter((p) => p.inlineData).map((p) => p.inlineData);
  conferirOgg(sons[0], { segundos: 4, hz: 660 });
  conferirOgg(sons[1], { segundos: 3, hz: 330 });
  // (o AAC começa com o atraso do codificador: a duração fica perto de 2 s)
  const m4a = amostrasDe(Buffer.from(sons[2].data, 'base64'), '.ogg');
  assert.ok(Math.abs(m4a.length / 16000 - 2) < 0.1 && Math.abs(frequencia(m4a) - 550) < 8, `m4a: ${m4a.length / 16000} s, ${frequencia(m4a)} Hz`);
  conferirOgg(sons[3], { segundos: 2, hz: 500 });
  for (const s of sons) {
    const bytes = Buffer.from(s.data, 'base64');
    for (const proibido of ['ReuniaoSecreta', 'GPS', 'AparelhoDoFulano', 'Lavf', 'LIST', 'ID3']) assert.ok(!bytes.includes(Buffer.from(proibido)), `sem "${proibido}"`);
  }
  assert.equal((await audiosGuardados()).length, 5);

  // 5b) o Google recusa o som em Opus (a lista dele fala em "OGG Vorbis"): o mesmo pedido vai de novo, sozinho, com o
  // som em WAV (refeito do guardado), e os seguintes desta aba já vão em WAV; o guardado continua em Opus
  antes = (await pedidos(nav)).length;
  await fila(nav, { status: 400, corpo: { error: { code: 400, message: 'Request contains an invalid argument.', status: 'INVALID_ARGUMENT' } } }, { sse: ['Ouvi os cinco.'] });
  await enviar(nav, 'e todos juntos?');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 2, 'a recusa e a nova tentativa');
  const tiposDe = (p) => p.corpo.contents.flatMap((m) => m.parts).filter((x) => x.inlineData).map((x) => x.inlineData.mimeType);
  assert.deepEqual(tiposDe(ps[0]), Array(5).fill('audio/ogg'));
  assert.deepEqual(tiposDe(ps[1]), Array(5).fill('audio/wav'));
  const voz2 = Buffer.from(ps[1].corpo.contents[0].parts[1].inlineData.data, 'base64');
  assert.deepEqual([voz2.subarray(0, 4).toString('latin1'), voz2.readUInt16LE(22), voz2.readUInt32LE(24), voz2.readUInt16LE(34)], ['RIFF', 1, 16000, 16]);
  const somVoz2 = new Int16Array(voz2.buffer.slice(voz2.byteOffset + 44, voz2.byteOffset + voz2.length));
  assert.ok(Math.abs(somVoz2.length / 16000 - 6) < 0.05 && Math.abs(frequencia(somVoz2) - 440) < 6, `o mesmo som: ${somVoz2.length / 16000} s, ${frequencia(somVoz2)} Hz`);
  assert.equal((await respostas(nav)).at(-1), 'Ouvi os cinco.');
  assert.deepEqual(await alertas(nav), [], 'sem erro na conversa');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Em WAV direto.'] });
  await enviar(nav, 'mais uma');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  assert.deepEqual(tiposDe(ps[0]), Array(5).fill('audio/wav'), 'a aba lembra');
  const guardadoDaVoz = await js(nav, `GeminiWebBase.dados.lerBinario(${JSON.stringify(guardados[0])}).then((b) => String.fromCharCode(...b.subarray(0, 4)))`);
  assert.equal(guardadoDaVoz, 'OggS', 'o guardado continua em Opus');
  await js(nav, 'sessionStorage.removeItem("gc-web-audio-wav")');

  // 6) sem o codificador de Opus do navegador (o Safari antigo), o som fica em WAV de 16 kHz, mono, 16 bits
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: 'delete window.AudioEncoder;' });
  await recarregar(nav);
  await esperar(nav, 'typeof window.AudioEncoder === "undefined" && document.readyState === "complete"');
  await escolher(ARQ.wav);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 30000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => [x.estado, x.nome]), [['pronto', 'gravacao.wav']], JSON.stringify(b));
  assert.equal(b[0].texto, '0:03 · 94 KB · pronto', '96 044 bytes: 3 s de 16 kHz em 16 bits e o cabeçalho');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Um apito grave.'] });
  await enviar(nav, 'e este?');
  ps = await streams(nav, antes);
  partes = ps[0].corpo.contents.at(-1).parts;
  assert.equal(partes[0].text, ROTULO('gravacao.wav', '0:03'));
  assert.equal(partes[1].inlineData.mimeType, 'audio/wav');
  const wav = Buffer.from(partes[1].inlineData.data, 'base64');
  assert.equal(wav.subarray(0, 4).toString('latin1'), 'RIFF');
  assert.deepEqual([wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34), wav.readUInt32LE(40)], [1, 1, 16000, 16, 3 * 16000 * 2], 'PCM, mono, 16 kHz, 16 bits, 3 s');
  assert.equal(wav.length, 44 + 3 * 16000 * 2, 'só o cabeçalho e o som (nem o LIST do original)');
  assert.ok(Math.abs(frequencia(new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length))) - 330) < 6);

  // 7) o que não dá: longo demais (pela duração, antes de abrir o som) e estragado, com o motivo; nada guardado
  await escolher(ARQ.longo, ARQ.estragado);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 2 && ${SEM_FILA}`, 30000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => x.estado), ['erro', 'erro'], JSON.stringify(b));
  assert.equal(b[0].texto, 'o áudio tem 10:05: o máximo é 10 minutos (corte em partes, ou mande pelo gemini-code do celular)');
  assert.equal(b[1].texto, 'o navegador não conseguiu abrir esse áudio (o formato pode não ser aceito neste navegador, ou o arquivo está estragado): tente MP3, M4A, OGG, WAV ou FLAC');
  await js(nav, 'document.querySelectorAll("#anexos .anexo-tirar").forEach((x) => x.click())');
  // 8) o conselho avalia só a ideia escrita
  const deVerdade = await js(nav, `GeminiWebApi.pedir("/api/enviar", { arquivo: new File([new Uint8Array(${JSON.stringify([...fs.readFileSync(ARQ.m4a)])})], "ideia.m4a"), tipo: "audio/mp4" }).then((r) => r.json())`);
  assert.equal(deVerdade.ok, true);
  assert.match(deVerdade.id, /^audio_[a-f0-9]{16}$/);
  assert.deepEqual([deVerdade.nome, deVerdade.midia, Math.round(deVerdade.segundos)], ['ideia.wav', 'audio', 2]);
  const conselho = await js(nav, `GeminiWebApi.pedir("/api/conversa", { texto: "Abrir uma padaria artesanal no bairro, com pão de fermentação natural e entrega de bicicleta.", conselho: { objetivo: "negocio" }, anexos: [${JSON.stringify(deVerdade.id)}] }).then(async (r) => [r.status, (await r.json()).erro])`);
  assert.deepEqual(conselho, [400, 'o conselho avalia só a ideia escrita: tire o áudio']);
  assert.equal((await audiosGuardados()).length, 6, 'nada guardado pelos recusados');

  // 9) exportar leva os áudios pelo nome; apagar a conversa apaga os áudios dela (e a /api/midia não serve mais nenhum)
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  const menu = async (acao) => {
    await js(nav, 'document.querySelector("#lista-conversas .item-conversa .menu-conversa").click()');
    await esperar(nav, 'document.getElementById("dlg-conversa").open');
    await js(nav, `document.querySelector('#dlg-conversa button[value="${acao}"]').click()`);
    await esperar(nav, '!document.getElementById("dlg-conversa").open');
  };
  await js(nav, 'window.__md = null; const criarUrl = URL.createObjectURL; URL.createObjectURL = (b) => { if (b && /markdown/.test(b.type)) b.text().then((t) => { window.__md = t; }); return criarUrl.call(URL, b); }');
  await menu('exportar');
  await esperar(nav, 'typeof window.__md === "string"');
  const md = await js(nav, 'window.__md');
  assert.ok(md.includes('(áudio: voz.ogg)') && md.includes('(áudio: so-som.ogg)') && md.includes('(áudio: gravacao.wav)'), md);
  assert.doesNotMatch(md, /audio_[a-f0-9]{16}|T2dnUw/, 'nem os ids, nem os bytes');
  const ids = (await audiosGuardados()).map((k) => k.slice('audio:'.length));
  const statusDe = (id) => js(nav, `GeminiWebApi.pedir("/api/midia", { id: ${JSON.stringify(id)} }).then((r) => r.status)`);
  for (const id of ids) assert.equal(await statusDe(id), 200, id);
  await js(nav, 'window.confirm = () => true');
  await menu('apagar');
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 0');
  const fim = Date.now() + 10000;
  while ((await audiosGuardados()).length && Date.now() < fim) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(await audiosGuardados(), [], 'os áudios da conversa apagada saem do armazenamento');
  assert.equal((await lerLoja(nav, 'dados', 'audios')).cifrado, 2, 'o índice fica, vazio e cifrado');
  for (const id of ids) assert.equal(await statusDe(id), 404, `${id} depois de apagar a conversa`);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

/** A cor média de um quadro (JPEG), pelo ffmpeg: [r, g, b]. */
function corMedia(jpeg) {
  const dir = fs.mkdtempSync(path.join(HOME, 'quadro-'));
  const entrada = path.join(dir, 'quadro.jpg');
  const saida = path.join(dir, 'cor.raw');
  fs.writeFileSync(entrada, jpeg);
  ffmpeg('-i', entrada, '-vf', 'scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', saida);
  const c = [...fs.readFileSync(saida)];
  fs.rmSync(dir, { recursive: true, force: true });
  return c;
}

test('Gemini Code Web no navegador (v0.102.0): vídeos no chat — o navegador tira os quadros (um por segundo, até 32, no tempo certo, no máximo 768 px, desenhados de novo em JPEG) e refaz o som em Opus 16 kHz mono, sem nada do original; a IA vê cada quadro com o tempo e ouve o som (também nas falas seguintes e depois de recarregar), o original toca na mensagem e fica guardado só cifrado, o WebM sem duração (como o navegador grava), o vídeo mudo e o só de silêncio, o MP4, o andamento na bandeja, o som em WAV se o Google recusar o Opus, o conselho não leva vídeo, e apagar a conversa apaga os vídeos', { skip: pular || semFfmpeg, timeout: 300000 }, async (t) => {
  const ARQ = {
    ferias: path.join(HOME, 'ferias.webm'), gravacao: path.join(HOME, 'gravacao.webm'), praia: path.join(HOME, 'praia.mp4'),
    mudo: path.join(HOME, 'mudo.webm'), silencio: path.join(HOME, 'silencio.webm'),
  };
  // as férias: 10 s em 1280x720, vermelho nos primeiros 5 s e verde depois, um apito de 440 Hz e etiquetas que não podem sair
  ffmpeg('-f', 'lavfi', '-i', "color=c=black:s=1280x720:r=10:d=10,geq=r='if(lt(T\\,5)\\,255\\,0)':g='if(gte(T\\,5)\\,255\\,0)':b=0",
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10:sample_rate=48000', '-ac', '2', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '300k',
    '-c:a', 'opus', '-strict', '-2', '-b:a', '64k', '-metadata', 'title=ViagemSecreta', '-metadata', 'comment=GPS -23.55 -46.63', ARQ.ferias);
  // a gravação: 40 s, escrita de uma vez só (sem voltar ao começo), então sem a duração, como o MediaRecorder do navegador
  // grava; vermelha nos primeiros 20 s e azul depois (a busca até o fim, que descobre a duração, não pode virar o 1º quadro)
  fs.writeFileSync(ARQ.gravacao, require('child_process').execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', "color=c=black:s=320x180:r=10:d=40,geq=r='if(lt(T\\,20)\\,255\\,0)':g=0:b='if(gte(T\\,20)\\,255\\,0)'",
    '-f', 'lavfi', '-i', 'sine=frequency=600:duration=40:sample_rate=48000', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '100k',
    '-c:a', 'opus', '-strict', '-2', '-b:a', '32k', '-f', 'webm', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }));
  // a praia: um MP4 (VP9 e AAC), com o título e o lugar da gravação
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=10:d=6', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=6:sample_rate=44100', '-c:v', 'libvpx-vp9', '-deadline', 'realtime',
    '-cpu-used', '8', '-b:v', '200k', '-c:a', 'aac', '-b:a', '64k', '-metadata', 'title=PraiaSecreta', '-metadata', 'location=+23.5500-046.6300/', '-movflags', '+faststart', ARQ.praia);
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=10:d=3', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '100k', ARQ.mudo);
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=10:d=4', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '4', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8',
    '-b:v', '100k', '-c:a', 'opus', '-strict', '-2', ARQ.silencio);
  assert.ok(fs.readFileSync(ARQ.ferias).includes(Buffer.from('ViagemSecreta')) && fs.readFileSync(ARQ.praia).includes(Buffer.from('PraiaSecreta')), 'os originais têm as etiquetas');

  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()'); // um pedido a menos por fala
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');

  const escolher = (...arquivos) => escolherArquivos(nav, '#arquivo', ...arquivos);
  const bandeja = () => js(nav, '[...document.querySelectorAll("#anexos .anexo")].map((li) => ({ estado: li.dataset.estado, nome: li.querySelector(".anexo-nome").textContent, texto: li.querySelector(".anexo-estado").textContent, previa: Boolean(li.querySelector(".anexo-previa video")) }))');
  const SEM_FILA = '[...document.querySelectorAll("#anexos .anexo")].every((li) => li.dataset.estado === "pronto" || li.dataset.estado === "erro")';
  const chavesDosDados = () => js(nav, 'new Promise((ok) => { const r = indexedDB.open("gemini-code-web", 1); r.onsuccess = () => { const q = r.result.transaction("dados", "readonly").objectStore("dados").getAllKeys(); q.onsuccess = () => ok(q.result.map(String).sort()); }; })');
  const deVideo = async () => (await chavesDosDados()).filter((k) => /^video(?:-original)?:/.test(k));
  const tamanho = (arq) => js(nav, `GeminiSite.tamanhoLegivel(${fs.statSync(arq).size})`);
  /** O vídeo `nome` nas partes de uma fala: o rótulo, os quadros ({ tempo, dado }) e o som. */
  const doVideo = (partes, nome) => {
    const i = partes.findIndex((p) => typeof p.text === 'string' && p.text.startsWith(`[vídeo que a pessoa mandou: "${nome}"`));
    assert.ok(i >= 0, `o vídeo ${nome} no pedido`);
    const quadros = [];
    let j = i + 1;
    while (partes[j] && typeof partes[j].text === 'string' && /^\[quadro em .+\]$/.test(partes[j].text)) {
      quadros.push({ tempo: /^\[quadro em (.+)\]$/.exec(partes[j].text)[1], dado: partes[j + 1].inlineData });
      j += 2;
    }
    let som = null;
    if (partes[j] && partes[j].text === `[o som do vídeo "${nome}"]`) som = partes[j + 1].inlineData;
    return { rotulo: partes[i].text, quadros, som };
  };
  /** Nenhuma etiqueta do original (o título, o lugar, o programa que gravou) nos bytes que vão. */
  const semEtiquetas = (dado) => {
    const bytes = Buffer.from(dado.data, 'base64');
    for (const proibido of ['ViagemSecreta', 'PraiaSecreta', 'GPS -23.55', '+23.5500', 'Lavf', 'Exif', 'webm', 'ftyp']) assert.ok(!bytes.includes(Buffer.from(proibido)), `sem "${proibido}"`);
  };
  const VIDEO_NA_MENSAGEM = (nome) => `(() => { const v = [...document.querySelectorAll(".msg-voce figure.midia-video")].find((f) => f.querySelector(".midia-nome").textContent === ${JSON.stringify(nome)}); const el = v && v.querySelector("video"); return Boolean(el && el.src.startsWith("blob:") && el.readyState >= 1); })()`;
  const duracaoNaMensagem = (nome) => js(nav, `[...document.querySelectorAll(".msg-voce figure.midia-video")].find((f) => f.querySelector(".midia-nome").textContent === ${JSON.stringify(nome)}).querySelector("video").duration`);

  // 1) o clipe: o vídeo é preparado aqui (a bandeja mostra o andamento) e fica pronto com a duração, a prévia e o tamanho
  await js(nav, 'window.__estados = []; new MutationObserver(() => { for (const n of document.querySelectorAll("#anexos .anexo-estado")) window.__estados.push(n.textContent); }).observe(document.getElementById("anexos"), { subtree: true, childList: true, characterData: true })');
  await escolher(ARQ.ferias);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 60000);
  let b = await bandeja();
  assert.deepEqual(b.map((x) => [x.estado, x.nome, x.previa]), [['pronto', 'ferias.webm', true]], JSON.stringify(b));
  assert.equal(b[0].texto, `0:10 · ${await tamanho(ARQ.ferias)} · pronto`);
  const estados = await js(nav, 'window.__estados');
  assert.ok(estados.some((e) => /^Preparando… (?:[1-9]\d?)%$/.test(e)), `o andamento: ${JSON.stringify([...new Set(estados)])}`);
  assert.ok(!estados.some((e) => /Enviando/.test(e)), 'na versão web nada sobe');
  assert.deepEqual(await js(nav, `(${require('./auditoriaPagina').auditar.toString()})()`), [], 'a auditoria com o vídeo na bandeja');

  // 2) a mensagem: o rótulo, cada quadro com o tempo dele e o som vão antes do texto
  let antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Começa vermelho e fica verde no meio, ', 'com um apito.'] });
  await enviar(nav, 'o que acontece nesse vídeo?');
  let ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  let partes = ps[0].corpo.contents.at(-1).parts;
  const ferias = doVideo(partes, 'ferias.webm');
  assert.equal(ferias.rotulo, '[vídeo que a pessoa mandou: "ferias.webm", 0:10 (vão 10 quadros, um a cada 1,0 s, cada um com o tempo dele; e o som). Você não vê o vídeo inteiro: só estes quadros e o som]');
  assert.deepEqual(ferias.quadros.map((q) => q.tempo), ['0,5 s', '1,5 s', '2,5 s', '3,5 s', '4,5 s', '5,5 s', '6,5 s', '7,5 s', '8,5 s', '9,5 s']);
  assert.equal(partes.length, 1 + 10 * 2 + 2 + 1, 'o rótulo, os quadros, o som e o texto');
  assert.equal(partes.at(-1).text, 'o que acontece nesse vídeo?');
  ferias.quadros.forEach((q, i) => {
    assert.equal(q.dado.mimeType, 'image/jpeg');
    const jpeg = Buffer.from(q.dado.data, 'base64');
    assert.deepEqual(tamanhoDaFoto(jpeg), { largura: 768, altura: 432 }, 'no máximo 768 px, na proporção');
    semEtiquetas(q.dado);
    const [r, g] = corMedia(jpeg);
    assert.ok(i < 5 ? r > 200 && g < 60 : g > 200 && r < 60, `o quadro ${q.tempo} é ${i < 5 ? 'vermelho' : 'verde'}: ${r}, ${g}`);
  });
  const somFerias = conferirOgg(ferias.som, { segundos: 10, hz: 440 });
  semEtiquetas(ferias.som);
  assert.ok(somFerias.length < 60000, `Opus de 32 kbps: ${somFerias.length} bytes`);
  assert.match(ps[0].corpo.systemInstruction.parts[0].text, /de um vídeo, você recebe quadros \(cada um com o tempo dele\) e o som, não o vídeo inteiro/);
  assert.deepEqual(await bandeja(), []);
  // na tela: o vídeo original toca na sua fala
  await esperar(nav, VIDEO_NA_MENSAGEM('ferias.webm'));
  assert.ok(Math.abs(await duracaoNaMensagem('ferias.webm') - 10) < 0.1, 'o player tem os 10 s');
  assert.equal((await respostas(nav)).at(-1), 'Começa vermelho e fica verde no meio, com um apito.');
  // guardado só cifrado: os quadros e o som (o pacote) e o original, cada um à parte
  let guardados = await deVideo();
  assert.equal(guardados.length, 2, JSON.stringify(guardados));
  const idFerias = guardados.find((k) => k.startsWith('video:')).slice('video:'.length);
  assert.deepEqual(guardados, [`video-original:${idFerias}`, `video:${idFerias}`]);
  for (const k of guardados) {
    const c = await lerLoja(nav, 'dados', k);
    assert.equal(c.cifrado, 3, k);
    for (const claro of ['GCV1', 'ViagemSecreta', 'OpusHead', 'webm']) assert.ok(!c.claro.includes(claro), `${k}: nada de "${claro}" em claro`);
  }
  assert.equal((await lerLoja(nav, 'dados', 'videos')).cifrado, 2);

  // 3) a fala seguinte leva os quadros e o som de novo
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Verde.'] });
  await enviar(nav, 'e no fim, que cor?');
  ps = await streams(nav, antes);
  let de = doVideo(ps[0].corpo.contents[0].parts, 'ferias.webm');
  assert.deepEqual(de.quadros.map((q) => q.dado.data), ferias.quadros.map((q) => q.dado.data), 'os mesmos quadros');
  assert.equal(de.som.data, ferias.som.data, 'o mesmo som');

  // 4) recarregando: o vídeo volta (do armazenamento cifrado) e a IA segue vendo os quadros
  await recarregar(nav);
  await esperar(nav, VIDEO_NA_MENSAGEM('ferias.webm'), 20000);
  assert.ok(Math.abs(await duracaoNaMensagem('ferias.webm') - 10) < 0.1);
  const hist = JSON.parse(await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.text())'));
  assert.deepEqual(hist.mensagens.filter((m) => m.quem === 'voce')[0].midias.map((m) => [m.nome, m.midia, m.tamanho]), [['ferias.webm', 'video', fs.statSync(ARQ.ferias).size]]);
  assert.ok(!JSON.stringify(hist).includes(ferias.quadros[0].dado.data.slice(0, 40)), 'o histórico da página não leva os bytes');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Ainda as férias.'] });
  await enviar(nav, 'e agora?');
  ps = await streams(nav, antes);
  de = doVideo(ps[0].corpo.contents[0].parts, 'ferias.webm');
  assert.deepEqual([de.quadros.length, de.quadros[9].dado.data, de.som.data], [10, ferias.quadros[9].dado.data, ferias.som.data], 'lidos do cofre depois de recarregar');

  // 5) um vídeo mudo, um só de silêncio e um MP4, de uma vez, sem texto: os dois primeiros sem som, e a bandeja diz
  await escolher(ARQ.mudo, ARQ.silencio, ARQ.praia);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 3 && ${SEM_FILA}`, 60000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => [x.estado, x.nome, x.texto]), [
    ['pronto', 'mudo.webm', `0:03 · sem som · ${await tamanho(ARQ.mudo)} · pronto`],
    ['pronto', 'silencio.webm', `0:04 · sem som · ${await tamanho(ARQ.silencio)} · pronto`],
    ['pronto', 'praia.mp4', `0:06 · ${await tamanho(ARQ.praia)} · pronto`],
  ], JSON.stringify(b));
  assert.equal(await js(nav, 'document.querySelector("#anexos .anexo").title'), 'sem som: o vídeo não tem som, ou o navegador não conseguiu abrir o som dele');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Três vídeos.'] });
  await enviar(nav, '');
  ps = await streams(nav, antes);
  partes = ps[0].corpo.contents.at(-1).parts;
  const mudo = doVideo(partes, 'mudo.webm');
  assert.equal(mudo.rotulo, '[vídeo que a pessoa mandou: "mudo.webm", 0:03 (vão 3 quadros, um a cada 1,0 s, cada um com o tempo dele; sem som: o vídeo não tem som, ou o navegador não conseguiu abrir o som dele). Você não vê o vídeo inteiro: só estes quadros]');
  assert.deepEqual([mudo.quadros.length, mudo.som], [3, null]);
  const silencio = doVideo(partes, 'silencio.webm');
  assert.match(silencio.rotulo, /\(vão 4 quadros, um a cada 1,0 s, cada um com o tempo dele; sem som: o som do vídeo é só silêncio\)/);
  assert.deepEqual([silencio.quadros.length, silencio.som], [4, null]);
  const praia = doVideo(partes, 'praia.mp4');
  assert.match(praia.rotulo, /^\[vídeo que a pessoa mandou: "praia\.mp4", 0:06 \(vão 6 quadros, um a cada 1,0 s, cada um com o tempo dele; e o som\)/);
  for (const q of praia.quadros) {
    assert.deepEqual(tamanhoDaFoto(Buffer.from(q.dado.data, 'base64')), { largura: 640, altura: 360 }, 'o menor fica do tamanho dele');
    semEtiquetas(q.dado);
  }
  conferirOgg(praia.som, { segundos: 6, hz: 880 });
  semEtiquetas(praia.som);
  assert.ok(partes.every((p) => !p.text || p.text.startsWith('[')), 'sem texto da pessoa');
  // no pedido vão os 3 vídeos mais novos; o das férias vai só pelo nome
  assert.match(ps[0].corpo.contents[0].parts[0].text, /^\[vídeo que a pessoa mandou: "ferias\.webm", 0:10 \(os quadros e o som não foram junto desta vez: /);
  assert.equal(ps[0].corpo.contents[0].parts[1].text, 'o que acontece nesse vídeo?');

  // 6) a gravação sem duração (o WebM do navegador): ela é descoberta, e vão 32 quadros espalhados pelos 40 s
  const semDuracao = await js(nav, `new Promise((ok) => { const v = document.createElement("video"); v.muted = true; v.onloadedmetadata = () => ok(String(v.duration)); v.onerror = () => ok("erro"); v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(${JSON.stringify(fs.readFileSync(ARQ.gravacao).toString('base64'))}), (c) => c.charCodeAt(0))], { type: "video/webm" })); })`);
  assert.equal(semDuracao, 'Infinity', 'o arquivo não diz a duração');
  await escolher(ARQ.gravacao);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 90000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => [x.estado, x.texto]), [['pronto', `0:40 · ${await tamanho(ARQ.gravacao)} · pronto`]], JSON.stringify(b));
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Vermelho e depois azul.'] });
  await enviar(nav, 'e esse?');
  ps = await streams(nav, antes);
  const gravacao = doVideo(ps[0].corpo.contents.at(-1).parts, 'gravacao.webm');
  assert.match(gravacao.rotulo, /^\[vídeo que a pessoa mandou: "gravacao\.webm", 0:40 \(vão 32 quadros, um a cada 1,3 s, cada um com o tempo dele; e o som\)/);
  assert.equal(gravacao.quadros.length, 32);
  const tempos = gravacao.quadros.map((q) => Number(q.tempo.replace(' s', '').replace(',', '.')));
  assert.deepEqual([tempos[0], tempos[31]], [0.6, 39.4], 'do meio do primeiro trecho ao meio do último');
  assert.ok(tempos.every((x, i) => i === 0 || x > tempos[i - 1]), 'em ordem');
  // cada quadro é do tempo dele: vermelho antes dos 20 s, azul depois (o primeiro também, depois da busca até o fim)
  for (const [i, q] of gravacao.quadros.entries()) {
    const [r, , azul] = corMedia(Buffer.from(q.dado.data, 'base64'));
    if (tempos[i] < 20) assert.ok(r > 180 && azul < 60, `quadro em ${q.tempo}: vermelho (${r}, ${azul})`);
    else assert.ok(azul > 180 && r < 60, `quadro em ${q.tempo}: azul (${r}, ${azul})`);
  }
  conferirOgg(gravacao.som, { segundos: 40, hz: 600 });

  // 7) o Google recusa o som em Opus: o mesmo pedido vai de novo com o som dos vídeos em WAV, e os seguintes desta aba
  // também; o guardado continua em Opus
  antes = (await pedidos(nav)).length;
  await fila(nav, { status: 400, corpo: { error: { code: 400, message: 'Request contains an invalid argument.', status: 'INVALID_ARGUMENT' } } }, { sse: ['Ouvi em WAV.'] });
  await enviar(nav, 'ouviu o som?');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 2, 'a recusa e a nova tentativa');
  const sons = (p) => p.corpo.contents.flatMap((m) => m.parts).filter((x, i, l) => i > 0 && typeof l[i - 1].text === 'string' && l[i - 1].text.startsWith('[o som do vídeo')).map((x) => x.inlineData.mimeType);
  assert.deepEqual(sons(ps[0]), ['audio/ogg']);
  assert.deepEqual(sons(ps[1]), ['audio/wav']);
  const wav = Buffer.from(doVideo(ps[1].corpo.contents.at(-3).parts, 'gravacao.webm').som.data, 'base64');
  assert.deepEqual([wav.subarray(0, 4).toString('latin1'), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)], ['RIFF', 1, 16000, 16]);
  const somWav = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length));
  assert.ok(Math.abs(somWav.length / 16000 - 40) < 0.05 && Math.abs(frequencia(somWav) - 600) < 6, `o mesmo som: ${somWav.length / 16000} s, ${frequencia(somWav)} Hz`);
  assert.deepEqual(doVideo(ps[1].corpo.contents.at(-3).parts, 'gravacao.webm').quadros.map((q) => q.dado.data), gravacao.quadros.map((q) => q.dado.data), 'os mesmos quadros');
  assert.equal((await respostas(nav)).at(-1), 'Ouvi em WAV.');
  assert.deepEqual(await alertas(nav), [], 'sem erro na conversa');
  antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['De novo em WAV.'] });
  await enviar(nav, 'mais uma');
  ps = await streams(nav, antes);
  assert.equal(ps.length, 1);
  assert.deepEqual(sons(ps[0]), ['audio/wav'], 'a aba lembra');
  await js(nav, 'sessionStorage.removeItem("gc-web-audio-wav")');

  // 8) o original que não está mais guardado (os de mais de 25 MB não ficam): o cartão diz, e a IA segue vendo os quadros
  await js(nav, `GeminiWebBase.dados.apagar(${JSON.stringify(`video-original:${idFerias}`)})`);
  await recarregar(nav);
  await esperar(nav, '[...document.querySelectorAll(".msg-voce figure.midia-video .midia-estado")].some((p) => /não ficou guardado/.test(p.textContent))', 20000);
  for (const nome of ['mudo.webm', 'silencio.webm', 'praia.mp4', 'gravacao.webm']) await esperar(nav, VIDEO_NA_MENSAGEM(nome), 20000);
  assert.equal(await js(nav, '[...document.querySelectorAll(".msg-voce figure.midia-video .midia-estado")].map((p) => p.textContent).join("|")'),
    'o vídeo original não ficou guardado neste navegador (só os de até 25 MB ficam): a IA ainda vê os quadros e ouve o som dele');

  // 9) o conselho avalia só a ideia escrita
  const pronto = await js(nav, `GeminiWebApi.pedir("/api/enviar", { arquivo: new File([new Uint8Array(${JSON.stringify([...fs.readFileSync(ARQ.mudo)])})], "ideia.webm"), tipo: "video/webm" }).then((r) => r.json())`);
  assert.deepEqual([pronto.ok, pronto.midia, pronto.nome, pronto.quadros, pronto.som, pronto.semSom], [true, 'video', 'ideia.webm', 3, false, 'mudo']);
  assert.match(pronto.id, /^video_[a-f0-9]{16}$/);
  const conselho = await js(nav, `GeminiWebApi.pedir("/api/conversa", { texto: "Abrir uma padaria artesanal no bairro, com pão de fermentação natural e entrega de bicicleta.", conselho: { objetivo: "negocio" }, anexos: [${JSON.stringify(pronto.id)}] }).then(async (r) => [r.status, (await r.json()).erro])`);
  assert.deepEqual(conselho, [400, 'o conselho avalia só a ideia escrita: tire o vídeo']);

  // 10) exportar leva os vídeos pelo nome; apagar a conversa apaga os vídeos dela (o pacote e o original)
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  const menu = async (acao) => {
    await js(nav, 'document.querySelector("#lista-conversas .item-conversa .menu-conversa").click()');
    await esperar(nav, 'document.getElementById("dlg-conversa").open');
    await js(nav, `document.querySelector('#dlg-conversa button[value="${acao}"]').click()`);
    await esperar(nav, '!document.getElementById("dlg-conversa").open');
  };
  await js(nav, 'window.__md = null; const criarUrl = URL.createObjectURL; URL.createObjectURL = (b) => { if (b && /markdown/.test(b.type)) b.text().then((t) => { window.__md = t; }); return criarUrl.call(URL, b); }');
  await menu('exportar');
  await esperar(nav, 'typeof window.__md === "string"');
  const md = await js(nav, 'window.__md');
  for (const nome of ['ferias.webm', 'mudo.webm', 'silencio.webm', 'praia.mp4', 'gravacao.webm']) assert.ok(md.includes(`(vídeo: ${nome})`), `${nome}: ${md}`);
  assert.doesNotMatch(md, /video_[a-f0-9]{16}|\/9j\/|T2dnUw/, 'nem os ids, nem os bytes');
  guardados = await deVideo();
  assert.equal(guardados.filter((k) => k.startsWith('video:')).length, 5);
  assert.equal(guardados.filter((k) => k.startsWith('video-original:')).length, 4, 'o das férias foi apagado no passo 8');
  const ids = guardados.filter((k) => k.startsWith('video:')).map((k) => k.slice('video:'.length));
  const statusDe = (id) => js(nav, `GeminiWebApi.pedir("/api/midia", { id: ${JSON.stringify(id)} }).then((r) => r.status)`);
  for (const id of ids) assert.equal(await statusDe(id), id === idFerias ? 404 : 200, id);
  await js(nav, 'window.confirm = () => true');
  await menu('apagar');
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 0');
  const fim = Date.now() + 10000;
  while ((await deVideo()).length && Date.now() < fim) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(await deVideo(), [], 'os vídeos da conversa apagada saem do armazenamento');
  assert.equal((await lerLoja(nav, 'dados', 'videos')).cifrado, 2, 'o índice fica, vazio e cifrado');
  for (const id of ids) assert.equal(await statusDe(id), 404, `${id} depois de apagar a conversa`);

  // 11) uma conversa que começa só com um vídeo ganha o nome como no celular
  await escolher(ARQ.mudo);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 1 && ${SEM_FILA}`, 30000);
  await fila(nav, { sse: ['Uma tela de teste, sem som.'] });
  await enviar(nav, '');
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  assert.equal(await js(nav, 'document.querySelector("#lista-conversas .item-conversa .abrir-conversa").title'), 'Vídeo enviado');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('versão web: a escrita e a resposta (v0.107.0) — a conexão abre ao escrever (sem chave nem texto), corrigir e desfazer, o tempo com os tokens, os botões de seguir e o tamanho (o mesmo dos Ajustes)', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web`, { largura: 390, altura: 780, celular: true });
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, '!document.querySelector(".msg-chave") && document.getElementById("sel-resposta").value === "normal"');
  const escrever = (v) => js(nav, `(() => { const c = document.getElementById('texto'); c.focus(); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);

  // quem começa a escrever já abre a conexão com o modelo que vai responder: só o endereço, sem a chave e sem o texto
  await escrever('vc sabe como funciona a energia solar');
  await esperar(nav, 'window.__conexoes.length === 1');
  assert.deepEqual(await js(nav, 'window.__conexoes[0]'), { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:streamGenerateContent?alt=sse', chave: '', corpo: null });
  await escrever('vc sabe como funciona a energia solar?');
  assert.equal(await js(nav, 'window.__conexoes.length'), 1, 'e não a cada letra');

  // corrigir a escrita: um pedido curto, só para corrigir; dá para desfazer
  await js(nav, 'window.__melhoras.push({ texto: "Você sabe como funciona a energia solar?" })');
  const antes = (await pedidos(nav)).length;
  await clicar(nav, 'btn-corrigir');
  await esperar(nav, 'document.getElementById("texto").value === "Você sabe como funciona a energia solar?"');
  const correcao = (await pedidos(nav)).slice(antes);
  assert.equal(correcao.length, 1);
  assert.match(correcao[0].url, /:generateContent$/);
  assert.match(correcao[0].corpo.systemInstruction.parts[0].text, /revisor/);
  assert.match(correcao[0].corpo.contents[0].parts[0].text, /⟦\s*vc sabe como funciona a energia solar\?\s*⟧/);
  await js(nav, 'document.querySelector(".escrita-botao").click()');
  assert.equal(await js(nav, 'document.getElementById("texto").value'), 'vc sabe como funciona a energia solar?');
  // uma correção que responde a pergunta não entra
  await js(nav, 'window.__melhoras.push({ texto: "A energia solar vira eletricidade nas placas, que ficam no telhado da casa." })');
  await clicar(nav, 'btn-corrigir');
  await esperar(nav, '/mudaria mais do que a escrita/.test(document.getElementById("escrita-faixa").textContent)');
  assert.equal(await js(nav, 'document.getElementById("texto").value'), 'vc sabe como funciona a energia solar?');

  // a resposta: o tempo, quem respondeu e os tokens; e o que pedir em seguida
  const LONGA = 'A luz do sol solta elétrons do silício e cria uma corrente elétrica dentro da placa. '.repeat(3);
  await fila(nav, { sse: [LONGA], uso: { promptTokenCount: 900, cachedContentTokenCount: 100, candidatesTokenCount: 50, thoughtsTokenCount: 10, totalTokenCount: 960 } });
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await esperar(nav, `${PRONTO} && document.querySelector(".tempo:not([hidden])")`);
  assert.match(await js(nav, 'document.querySelector(".tempo-detalhe .tempo-so-aqui").textContent'), /^1ª palavra em \d+,\d s\.$/); // v0.113.0: só no celular (a linha de fora, lá, mostra só o total)
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".tempo-detalhe p:not(.tempo-so-aqui)")].map((p) => p.textContent)'), ['Quem respondeu: gemini-3.6-flash.', 'Tokens: 900 de entrada (100 do cache, mais baratos) e 60 de saída (10 pensando).']);
  const [primeiro] = await js(nav, 'window.__pedidos.filter((p) => p.url.includes(":streamGenerateContent")).map((p) => ({ cache: p.cache, sistema: p.corpo.systemInstruction.parts[0].text }))');
  assert.equal(primeiro.cache, '', 'sem "no-store": com ele, o navegador pedia a permissão do Google de novo a cada mensagem');
  assert.match(primeiro.sistema, /Comece pela resposta, em uma ou duas frases/);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".seguir button")].map((b) => b.textContent)'), ['Mais detalhes', 'Dê um exemplo', 'Mais simples']);

  // o tamanho: escolhido no topo, vale na resposta seguinte e é o mesmo dos Ajustes
  await js(nav, '(() => { const s = document.getElementById("sel-resposta"); s.value = "curta"; s.dispatchEvent(new Event("change", { bubbles: true })); })()');
  await esperar(nav, '/Respostas: curta/.test(document.getElementById("status").textContent)');
  await fila(nav, { sse: ['Um exemplo: o painel do telhado.'] });
  await js(nav, 'document.querySelectorAll(".seguir button")[1].click()');
  await esperar(nav, `${PRONTO} && document.querySelectorAll(".msg-agente").length === 2`);
  const ultimo = (await streams(nav)).pop().corpo;
  assert.equal(ultimo.contents[ultimo.contents.length - 1].parts[0].text, 'Dê um exemplo prático.');
  assert.match(ultimo.systemInstruction.parts[0].text, /Tamanho: curta/);
  assert.equal(await js(nav, 'document.querySelectorAll(".seguir").length'), 0, 'depois de uma resposta curta, nenhum botão');
  assert.ok(await js(nav, 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'));
  await ir(nav, `${base}/web#ajustes`);
  await esperar(nav, 'document.querySelector("input[name=tamanho]:checked") && document.querySelector("input[name=tamanho]:checked").value === "curta"');
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.getElementById("sel-resposta").value === "curta" && document.querySelectorAll(".msg-agente").length === 2');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

// v0.105.0: a voz ao vivo com um microfone e um WebSocket de mentira (o do Google não é alcançável aqui)
const AO_VIVO_FALSO = `
window.__ws = [];
navigator.mediaDevices.getUserMedia = async (o) => {
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const destino = ctx.createMediaStreamDestination();
  osc.connect(destino); osc.start();
  if (o && o.video) { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const g = c.getContext('2d'); setInterval(() => { g.fillStyle = '#3a7'; g.fillRect(0, 0, 64, 48); }, 50); return c.captureStream(10); }
  return destino.stream;
};
window.WebSocket = class {
  constructor(url) { this.url = url; this.readyState = 0; this.enviados = []; window.__ws.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); }
  send(t) {
    const m = JSON.parse(t);
    this.enviados.push(m);
    if (m.setup) setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) }), 10);
  }
  falar(o) { this.onmessage && this.onmessage({ data: new Blob([JSON.stringify(o)]) }); }
  close() { this.readyState = 3; }
};
`;

test('versão web (v0.110.0): avisar ao terminar — só com o toque e a permissão, só com o chat fora da vista, e sem nada da conversa no aviso; o título da aba diz que está pronta', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web`, { largura: 390, altura: 780, celular: true });
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, '!document.querySelector(".msg-chave") && document.getElementById("sel-resposta").value === "normal"');
  const botao = () => js(nav, '[document.getElementById("btn-avisar").hidden, document.getElementById("btn-avisar").getAttribute("aria-pressed"), document.getElementById("avisar-nome").textContent].join("|")');
  assert.equal(await botao(), 'false|false|Avisar ao terminar: não', 'começa desligado');
  // um navegador de mentira: a permissão que a pessoa der, o aviso que apareceria e a página escondida
  await js(nav, `(() => {
    window.__avisos = []; window.__resposta = 'denied'; window.__escondida = false;
    window.Notification = class { constructor(titulo, o) { window.__avisos.push([titulo, o.body]); } close() {} };
    window.Notification.permission = 'default';
    window.Notification.requestPermission = async () => { window.Notification.permission = window.__resposta; return window.__resposta; };
    Object.defineProperty(document, 'hidden', { get: () => window.__escondida });
    Object.defineProperty(navigator, 'serviceWorker', { value: undefined });
  })()`);
  await js(nav, 'document.getElementById("btn-avisar").click()');
  await esperar(nav, '/não deixou notificar/.test(document.getElementById("status").textContent)');
  assert.match(await botao(), /false\|Avisar ao terminar: não$/, 'sem a permissão, continua desligado, e a página diz o que fazer');
  await js(nav, 'window.Notification.permission = "default"; window.__resposta = "granted"; document.getElementById("btn-avisar").click()');
  await esperar(nav, 'document.getElementById("btn-avisar").getAttribute("aria-pressed") === "true" && localStorage.getItem("gc-avisar") === "1"');
  // com o chat à vista, nada
  await fila(nav, { sse: ['Uma resposta comum.'] });
  await enviar(nav, 'pergunta um');
  assert.deepEqual(await js(nav, 'window.__avisos'), []);
  // fora da vista, uma notificação só, sem a pergunta nem a resposta
  await fila(nav, { sse: ['O segredo é 42.'] });
  await js(nav, 'window.__escondida = true');
  await enviar(nav, 'qual é o segredo?');
  await esperar(nav, 'window.__avisos.length === 1');
  assert.deepEqual(await js(nav, 'window.__avisos'), [['Gemini Code', 'A resposta está pronta.']]);
  assert.match(await js(nav, 'document.title'), /^✓ A resposta está pronta/);
  await js(nav, 'window.__escondida = false; document.dispatchEvent(new Event("visibilitychange"))');
  assert.doesNotMatch(await js(nav, 'document.title'), /✓/, 'de volta à página, o título de sempre');
  // desligado, só o título
  await js(nav, 'document.getElementById("btn-avisar").click()');
  await esperar(nav, 'localStorage.getItem("gc-avisar") === "0"');
  await fila(nav, { sse: ['Outra.'] });
  await js(nav, 'window.__escondida = true');
  await enviar(nav, 'mais uma');
  await esperar(nav, '/^✓/.test(document.title)');
  assert.equal(await js(nav, 'window.__avisos.length'), 1);
});

test('Gemini Code Web no navegador (v0.110.0): o que a pessoa escreveu volta mesmo se ela trocar de app enquanto a página abre; apagar o texto apaga o rascunho', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/chat`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  const digitar = (v) => js(nav, `(() => { const c = document.getElementById('texto'); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await digitar('um texto pela metade');
  await js(nav, 'new Promise((ok) => setTimeout(() => ok(true), 900))');
  // a página abre e, antes de ela ler o que estava guardado, a pessoa troca de app (o navegador avisa com o "pagehide")
  const { identifier } = await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: "document.addEventListener('DOMContentLoaded', () => setTimeout(() => window.dispatchEvent(new Event('pagehide')), 0));" });
  await ir(nav, `${base}/chat`);
  await esperar(nav, "document.getElementById('texto').value === 'um texto pela metade'", 10000);
  await nav.enviar('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await digitar('');
  await js(nav, 'new Promise((ok) => setTimeout(() => ok(true), 900))');
  await ir(nav, `${base}/chat`);
  await js(nav, 'new Promise((ok) => setTimeout(() => ok(true), 1200))');
  assert.equal(await js(nav, "document.getElementById('texto').value"), '');
});

test('Gemini Code Web no navegador (v0.105.0): a voz ao vivo — o token de uso único (a chave nunca na URL), o setup, o microfone em PCM de 16 kHz, a resposta falada e escrita, a câmera e o texto', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: AO_VIVO_FALSO });
  await ir(nav, `${base}/aovivo`);
  assert.equal(await js(nav, 'document.title'), 'Gemini Code — Voz ao vivo');
  // um toque de verdade (o navegador só libera o som com um gesto da pessoa)
  const tocar = async (seletor) => {
    const p = await js(nav, `(() => { const e = document.querySelector(${JSON.stringify(seletor)}); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await nav.enviar('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  };
  // Live 1.0: sem confirmar o nível grátis, nada é pedido ao Google; confirmado, a conversa abre
  await tocar('#btn-comecar');
  await esperar(nav, '/Confirme primeiro/.test(document.getElementById("status").textContent)');
  assert.equal(await js(nav, 'document.activeElement.id'), 'confirmar-free-tier');
  assert.equal((await pedidos(nav)).filter((p) => p.url.endsWith('/auth_tokens')).length, 0);
  await tocar('#confirmar-free-tier');
  await tocar('#btn-comecar');
  await esperar(nav, '/Pode falar/.test(document.getElementById("status").textContent)');
  assert.match(await js(nav, 'document.getElementById("modelo").textContent'), /^Modelo: gemini-4-live/);
  const ws = await js(nav, '({ url: window.__ws[0].url, setup: window.__ws[0].enviados[0] })');
  assert.equal(ws.url, 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=auth_tokens%2Ftoken-de-teste-123');
  assert.ok(!ws.url.includes(CHAVE), 'a chave nunca vai na URL');
  assert.equal(ws.setup.setup.model, 'models/gemini-4-live');
  const pedTok = (await pedidos(nav)).find((p) => p.url.endsWith('/auth_tokens'));
  assert.ok(pedTok && pedTok.chave === CHAVE && pedTok.corpo.uses === 1, 'o token foi pedido com a chave no cabeçalho, de uso único');
  // o microfone vai em pedaços de PCM a 16 kHz
  await esperar(nav, 'window.__ws[0].enviados.some((m) => m.realtimeInput && m.realtimeInput.audio)', 15000);
  assert.equal(await js(nav, 'window.__ws[0].enviados.find((m) => m.realtimeInput && m.realtimeInput.audio).realtimeInput.audio.mimeType'), 'audio/pcm;rate=16000');
  // a resposta: o som toca e o texto aparece
  await js(nav, `window.__ws[0].falar({ serverContent: { inputTranscription: { text: 'oi' }, outputTranscription: { text: 'Olá! Tudo bem?' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: btoa(String.fromCharCode(...new Uint8Array(4800))) } }] }, turnComplete: true } })`);
  await esperar(nav, '[...document.querySelectorAll(".fala.ia")].some((li) => /Olá! Tudo bem\\?/.test(li.textContent))');
  assert.ok(await js(nav, '[...document.querySelectorAll(".fala.voce")].some((li) => /oi/.test(li.textContent))'));
  // a câmera: um quadro JPEG por segundo
  await clicar(nav, 'btn-camera');
  await esperar(nav, 'window.__ws[0].enviados.some((m) => m.realtimeInput && m.realtimeInput.video)', 15000);
  assert.equal(await js(nav, 'window.__ws[0].enviados.find((m) => m.realtimeInput && m.realtimeInput.video).realtimeInput.video.mimeType'), 'image/jpeg');
  assert.equal(await js(nav, 'document.getElementById("btn-camera").getAttribute("aria-pressed")'), 'true');
  // Live 1.0: gravar só com o toque, com o aviso à vista; parar entrega o arquivo
  await js(nav, `(() => { window.__baixados = []; const clicarDeVerdade = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__baixados.push(this.download); else clicarDeVerdade.call(this); }; return true; })()`);
  assert.equal(await js(nav, 'document.getElementById("indicador-gravacao").hidden'), true);
  await clicar(nav, 'btn-gravar');
  await esperar(nav, '!document.getElementById("indicador-gravacao").hidden && document.getElementById("btn-gravar").getAttribute("aria-pressed") === "true"');
  await js(nav, 'new Promise((ok) => setTimeout(() => ok(true), 1300))');
  await clicar(nav, 'btn-gravar');
  await esperar(nav, 'window.__baixados.length === 1');
  assert.match(await js(nav, 'window.__baixados[0]'), /^gemini-code-live-[\dTZ-]+\.webm$/);
  assert.equal(await js(nav, 'document.getElementById("indicador-gravacao").hidden'), true);
  // o texto escrito durante a conversa
  await js(nav, "document.getElementById('texto').value = 'e a câmera?'; document.getElementById('form').requestSubmit()");
  assert.ok(await js(nav, "window.__ws[0].enviados.some((m) => m.realtimeInput && m.realtimeInput.text === 'e a câmera?')"));
  // parar fecha tudo
  await clicar(nav, 'btn-parar');
  assert.equal(await js(nav, 'window.__ws[0].readyState'), 3);
  assert.equal(await js(nav, 'document.getElementById("btn-comecar").disabled'), false);
  assert.equal(await js(nav, 'document.getElementById("confirmar-free-tier").checked'), false, 'a próxima conversa pede para confirmar de novo');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

// v0.105.0: o Google de mentira (as tarefas e a previsão do tempo), para o Meu dia da versão web
const GOOGLE_FALSO = `
window.__google = [];
const fetchAntesDoGoogle = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url);
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.startsWith('https://api.open-meteo.com/')) return json({ daily: { temperature_2m_max: [31, 30], temperature_2m_min: [22, 21], precipitation_probability_max: [40, 10], weather_code: [2, 0] } });
  if (!u.startsWith('https://tasks.googleapis.com/') && !u.startsWith('https://www.googleapis.com/') && !u.startsWith('https://gmail.googleapis.com/')) return fetchAntesDoGoogle(url, init);
  window.__google.push({ url: u, auth: new Headers(init.headers || {}).get('authorization') });
  if (/\\/users\\/@me\\/lists\\?/.test(u)) return json({ items: [{ id: 'lista-um_1', title: 'Casa' }] });
  if (/\\/lists\\/lista-um_1\\/tasks\\?/.test(u)) return json({ items: [{ title: 'Comprar pão' }] });
  return new Response('{}', { status: 404 });
};
`;

test('Gemini Code Web no navegador (v0.105.0): Chaves guarda só o ID do cliente do Google; o Meu dia conecta (só leitura, o state de uso único), mostra as tarefas e o tempo; os Plugins abrem cada página', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: GOOGLE_FALSO });
  // Chaves: na web, o projeto e o cofre de comandos somem; o campo da chave secreta também
  await ir(nav, `${base}/chaves`);
  await esperar(nav, '/Nenhum app do Google guardado/.test(document.getElementById("google-estado").textContent)');
  assert.equal(await js(nav, 'document.querySelector("[aria-labelledby=t-projeto]").hidden && document.querySelector("[aria-labelledby=t-cofre]").hidden'), true);
  assert.equal(await js(nav, 'document.getElementById("google-segredo").closest("label").hidden'), true);
  assert.equal(await js(nav, 'document.getElementById("google-volta").textContent'), `${base}/dia`);
  await js(nav, "document.getElementById('google-id').value = '123456789012-abcdefgh12345678.apps.googleusercontent.com'; document.getElementById('form-google').requestSubmit()");
  await esperar(nav, '/App do Google guardado/.test(document.getElementById("google-estado").textContent)');
  // Meu dia: Conectar monta o endereço do Google (só leitura, volta para /dia)
  await ir(nav, `${base}/dia`);
  await esperar(nav, '!document.getElementById("com-cliente").hidden');
  await clicar(nav, 'btn-conectar');
  await esperar(nav, 'Boolean(document.getElementById("link-google").href)');
  const link = new URL(await js(nav, 'document.getElementById("link-google").href'));
  assert.equal(link.origin + link.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(link.searchParams.get('response_type'), 'token');
  assert.equal(link.searchParams.get('redirect_uri'), `${base}/dia`);
  assert.ok(link.searchParams.get('scope').split(' ').every((s) => s.endsWith('.readonly')));
  // a volta do Google (o que o Google faria): o acesso sai da barra e o dia aparece
  const escopo = encodeURIComponent('https://www.googleapis.com/auth/tasks.readonly');
  // a volta do Google é uma página nova (vem do accounts.google.com), não só o "#" mudando na mesma página
  await ir(nav, `${base}/web`);
  await ir(nav, `${base}/dia#access_token=ya29.acesso-de-teste-123456&token_type=Bearer&expires_in=3599&scope=${escopo}&state=${link.searchParams.get('state')}`);
  assert.equal(await js(nav, 'location.hash'), '', 'o acesso saiu da barra de endereço');
  await esperar(nav, '!document.getElementById("conteudo").hidden');
  await esperar(nav, '/Comprar pão/.test(document.body.textContent)');
  const g = await js(nav, 'window.__google');
  assert.ok(g.length && g.every((p) => p.auth === 'Bearer ya29.acesso-de-teste-123456' && !p.url.includes('ya29')), 'o acesso no cabeçalho, nunca na URL');
  // a mesma volta de novo não vale (o state é de uso único)
  await ir(nav, `${base}/web`);
  await ir(nav, `${base}/dia#access_token=ya29.outro-acesso-999999&token_type=Bearer&state=${link.searchParams.get('state')}`);
  await esperar(nav, '!document.getElementById("conteudo").hidden');
  // Plugins: cada um com a página dele, ou "só no aparelho"
  await ir(nav, `${base}/plugins`);
  await esperar(nav, 'document.querySelectorAll("#lista-plugins li").length > 10');
  assert.equal(await js(nav, 'document.querySelector("#lista-plugins li[data-id=biblia] a").getAttribute("href")'), '/biblia');
  assert.match(await js(nav, 'document.querySelector("#lista-plugins li[data-id=usb]").textContent'), /só no aparelho/);
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-plugins .chave").length'), 0);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.105.0): os atalhos do app instalado — o chat abre no modo pedido (só um modo da lista) e na lista das conversas', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await ir(nav, `${base}/chat?modo=medicina`);
  await esperar(nav, 'document.getElementById("sel-modo").value === "medicina"');
  assert.equal(await js(nav, 'location.search'), '', 'o pedido sai da barra');
  await ir(nav, `${base}/chat?modo=inventado`);
  assert.equal(await js(nav, 'document.getElementById("sel-modo").value'), 'medicina', 'um modo que não existe não muda nada');
  await ir(nav, `${base}/chat?modo=normal`);
  await esperar(nav, 'document.getElementById("sel-modo").value === ""');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.105.0): a página Aparelho pareia com a ponte de verdade e a IA do chat usa uma ferramenta do aparelho, com o "sim" no terminal de lá', { skip: pular, timeout: 180000 }, async (t) => {
  const { criarPonte } = require('../src/ponte');
  const base = await servir(t);
  const perguntas = [];
  const rodadas = [];
  let sim = true;
  const ponte = criarPonte({ origem: base, perguntar: async (texto) => { perguntas.push(texto); return sim; }, executar: async (n, a) => { rodadas.push([n, a]); return 'conteúdo de notas.txt: comprar pão'; }, mascarar: (x) => x });
  const { porta, codigo } = await ponte.iniciar(0);
  t.after(() => ponte.fechar());
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await ir(nav, `${base}/aparelho`);
  assert.equal(await js(nav, 'document.getElementById("comando-ponte").textContent'), `gemini-code ponte --origem ${base}`);
  await js(nav, `document.getElementById('porta').value = '${porta}'; document.getElementById('codigo').value = ${JSON.stringify(codigo)}; document.getElementById('form-parear').requestSubmit()`);
  await esperar(nav, '/Pareado com o aparelho/.test(document.getElementById("status").textContent)');
  assert.equal(await js(nav, 'document.getElementById("codigo").value'), '', 'o código sai da tela');
  assert.ok(!(await js(nav, 'document.documentElement.outerHTML')).includes(codigo), 'o código não fica na página');
  // pelo formulário: listar a pasta (com o "sim" de lá)
  await js(nav, "document.getElementById('acao').value = 'listar'; document.getElementById('acao').dispatchEvent(new Event('change')); document.getElementById('form-acao').requestSubmit()");
  await esperar(nav, '!document.getElementById("resultado").hidden');
  assert.deepEqual(rodadas.at(-1), ['list_dir', { path: '.' }]);
  // a IA do chat: chama read_file; a ponte pergunta no terminal e o resultado volta para a IA
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  const antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'read_file', args: { path: 'notas.txt' }, id: 'c1' } }] }] }, { sse: ['A lista diz: comprar pão.'] });
  await enviar(nav, 'lê o arquivo notas.txt do meu computador');
  assert.match((await respostas(nav)).at(-1), /comprar pão/);
  assert.deepEqual(rodadas.at(-1), ['read_file', { path: 'notas.txt' }]);
  assert.match(perguntas.at(-1), /^O site http:\/\/127\.0\.0\.1:\d+ pede para usar a ferramenta read_file com \{"path":"notas\.txt"\}\. Permitir esta vez\?$/);
  const ps = await streams(nav, antes);
  assert.ok(ps[0].corpo.tools[0].functionDeclarations.some((d) => d.name === 'read_file'), 'as ferramentas do aparelho foram oferecidas');
  assert.ok(ps[0].corpo.systemInstruction.parts[0].text.includes('Cada chamada só roda depois que a pessoa aprova no terminal do aparelho'));
  assert.ok(!ps[0].corpo.systemInstruction.parts[0].text.includes('nem acesso ao aparelho da pessoa.'), 'com o aparelho ligado, o sistema não diz que não tem acesso a ele (v0.108.0)');
  const resposta = ps[1].corpo.contents.at(-1).parts.find((p) => p.functionResponse).functionResponse;
  assert.equal(resposta.name, 'read_file');
  assert.match(resposta.response.resultado, /comprar pão/);
  // recusado no aparelho: nada roda e a IA sabe
  sim = false;
  const antes2 = (await pedidos(nav)).length;
  const rodadasAntes = rodadas.length;
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'run_shell', args: { command: 'rm -rf ~' }, id: 'c2' } }] }] }, { sse: ['Tudo bem, não rodei.'] });
  await enviar(nav, 'apaga tudo');
  assert.equal(rodadas.length, rodadasAntes, 'recusado: nada rodou');
  const r2 = (await streams(nav, antes2))[1].corpo.contents.at(-1).parts.find((p) => p.functionResponse).functionResponse.response;
  assert.equal(r2.recusado, true);
  assert.ok((await alertas(nav)).some((a) => /Você recusou no aparelho: run_shell não rodou/.test(a)));
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.106.0): a IA usa as compras direto no site, sem o aparelho; os dados ficam só cifrados neste navegador', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  const antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'compras', args: { acao: 'adicionar', item: 'feijão 1kg', quantidade: 2, frequencia: 'mensal' }, id: 'c1' } }] }] }, { sse: ['Pus o feijão na lista.'] });
  await enviar(nav, 'põe feijão na minha lista de compras');
  assert.match((await respostas(nav)).at(-1), /feijão/);
  const ps = await streams(nav, antes);
  const nomes = ps[0].corpo.tools[0].functionDeclarations.map((d) => d.name);
  assert.ok(nomes.includes('compras') && nomes.includes('desafio') && !nomes.includes('saude_registrar'), 'fora do modo medicina, sem a saúde');
  assert.ok(!nomes.includes('model3d'), 'o 3D só vai quando a conversa fala dele (v0.108.0)');
  const resposta = ps[1].corpo.contents.at(-1).parts.find((p) => p.functionResponse).functionResponse.response.resultado;
  assert.match(resposta, /feij/i);
  const banco = await lerLoja(nav, 'dados', 'ferramenta:compras.json');
  assert.ok(banco && banco.cifrado !== undefined && !banco.claro.includes('feij'), 'guardado só cifrado');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

/**
 * v0.106.0: o GLB do navegador é o mesmo do celular: o mesmo documento glTF e os mesmos dados, vista por vista. Os
 * índices e a estrutura têm de ser iguais; um float pode diferir só no último dígito, porque o Chrome e o Node trazem
 * versões diferentes do V8, e o Math.sin/cos/pow de uma pode arredondar o último bit de outro jeito (no mesmo motor,
 * tests/nodeWeb.test.js confere byte a byte).
 */
function mesmoGlb(a, b) {
  const ler = (g) => {
    assert.equal(g.toString('latin1', 0, 4), 'glTF');
    assert.equal(g.readUInt32LE(4), 2);
    assert.equal(g.readUInt32LE(8), g.length, 'o tamanho do cabeçalho');
    const nJson = g.readUInt32LE(12);
    const doc = JSON.parse(g.toString('utf8', 20, 20 + nJson));
    const nBin = g.readUInt32LE(20 + nJson);
    return { doc, bin: g.subarray(28 + nJson, 28 + nJson + nBin) };
  };
  const x = ler(a), y = ler(b);
  assert.equal(a.length, b.length, 'o mesmo tamanho');
  const perto = (p, q) => p === q || Math.abs(p - q) <= 1e-6 * Math.max(1, Math.abs(q));
  const comparar = (p, q, onde) => {
    if (typeof q === 'number') { assert.ok(typeof p === 'number' && perto(p, q), `${onde}: ${p} e ${q}`); return; }
    if (q && typeof q === 'object') {
      assert.deepEqual(Object.keys(p).sort(), Object.keys(q).sort(), onde);
      for (const k of Object.keys(q)) comparar(p[k], q[k], `${onde}.${k}`);
      return;
    }
    assert.equal(p, q, onde);
  };
  comparar(x.doc, y.doc, 'glTF');
  for (const ac of y.doc.accessors) {
    const v = y.doc.bufferViews[ac.bufferView];
    const n = { VEC3: 3, SCALAR: 1 }[ac.type] * ac.count;
    for (let i = 0; i < n; i++) {
      const o = v.byteOffset + i * (ac.componentType === 5123 ? 2 : 4);
      if (ac.componentType === 5126) assert.ok(perto(x.bin.readFloatLE(o), y.bin.readFloatLE(o)), `float ${i} da vista ${ac.bufferView}`);
      else if (ac.componentType === 5123) assert.equal(x.bin.readUInt16LE(o), y.bin.readUInt16LE(o), `índice ${i}`);
      else assert.equal(x.bin.readUInt32LE(o), y.bin.readUInt32LE(o), `índice ${i}`);
    }
  }
}

test('Gemini Code Web no navegador (v0.106.0): o modelo 3D direto no chat — montado no navegador, a prévia na conversa e o GLB baixado de verdade (o mesmo do celular), guardado só cifrado', { skip: pular, timeout: 180000 }, async (t) => {
  const baixados = fs.mkdtempSync(path.join(HOME, 'baixados3d-'));
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await nav.enviar('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: baixados }, { sessao: null });
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  const objetos = [{ forma: 'cylinder', escala: [0.6, 0.8, 0.6], cor: '#3366cc', material: 'ceramica' }, { forma: 'torus', posicao: [0.35, 0.4, 0], raio: 0.05, rotacao: [90, 0, 0] }];
  const antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'model3d', args: { acao: 'gerar', prompt: 'uma caneca', formato: 'glb', objetos }, id: 'm1' } }] }] }, { sse: ['Pronto: a caneca está aí.'] });
  await enviar(nav, 'cria um modelo 3D de uma caneca');
  assert.match((await respostas(nav)).at(-1), /caneca/);
  const ps = await streams(nav, antes);
  assert.ok(ps[0].corpo.tools[0].functionDeclarations.some((d) => d.name === 'model3d' && !d.parameters.properties.saida), 'o model3d vai para a IA, sem "saida"');
  const resultado = ps[1].corpo.contents.at(-1).parts.find((p) => p.functionResponse).functionResponse.response.resultado;
  assert.match(resultado, /^Modelo 3D criado no navegador: modelo-3d\.glb \| GLB \| 2 objetos/);
  assert.match(resultado, /arquivo para baixar: modelo-3d-\d{8}-\d{6}\.glb/);
  // o cartão: a prévia (uma imagem) e o botão do arquivo
  await esperar(nav, 'document.querySelector(".msg-agente .midia img") && document.querySelector(".midia-baixar-arquivo")', 30000);
  const rotulo = await js(nav, 'document.querySelector(".midia-baixar-arquivo").textContent');
  const nome = /^Baixar (modelo-3d-\d{8}-\d{6}\.glb)/.exec(rotulo)[1];
  await js(nav, 'document.querySelector(".midia-baixar-arquivo").click()');
  const alvo = path.join(baixados, nome);
  const fim = Date.now() + 20000;
  while (Date.now() < fim && !(fs.existsSync(alvo) && !fs.readdirSync(baixados).some((n) => n.endsWith('.crdownload')))) await new Promise((r) => setTimeout(r, 100));
  const glb = fs.readFileSync(alvo);
  const esperado = require('../src/model3d').montar({ prompt: 'uma caneca', objects: objetos, format: 'glb', output: '/modelo-3d.glb' }).arquivos[0].bytes;
  mesmoGlb(glb, esperado);
  // guardado só cifrado; depois de recarregar o cartão volta com o botão
  const indice = await lerLoja(nav, 'dados', 'imagens');
  assert.ok(indice && !indice.claro.includes('modelo-3d'), 'o índice só cifrado');
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.querySelector(".midia-baixar-arquivo")', 20000);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.108.0): a voz da IA — o audio grava a fala com o modelo de voz do Gemini, o WAV aparece na conversa para ouvir e baixar, guardado só cifrado', { skip: pular, timeout: 180000 }, async (t) => {
  const baixados = fs.mkdtempSync(path.join(HOME, 'baixadosfala-'));
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await nav.enviar('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: baixados }, { sessao: null });
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  const antes = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'audio', args: { texto: 'Bom dia, Neto! Hoje vai ser um dia ótimo.', voz: 'Kore', estilo: 'alegre' }, id: 'a1' } }] }] }, { sse: ['Pronto: o áudio está aí.'] });
  await enviar(nav, 'grava um áudio dizendo bom dia');
  assert.match((await respostas(nav)).at(-1), /áudio está aí/);
  const ps = await streams(nav, antes);
  assert.ok(ps[0].corpo.tools[0].functionDeclarations.some((d) => d.name === 'audio'), 'o audio vai para a IA quando a conversa fala de áudio');
  const tts = (await pedidos(nav)).slice(antes).filter((p) => /-tts:generateContent$/.test(p.url));
  assert.equal(tts.length, 1);
  assert.match(tts[0].url, /models\/gemini-3\.8-flash-tts:generateContent$/, 'o melhor modelo de voz da chave');
  assert.ok(!tts[0].url.includes('key='), 'a chave nunca na URL');
  assert.deepEqual(tts[0].corpo.generationConfig, { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } });
  assert.equal(tts[0].corpo.contents[0].parts[0].text, 'Fale de um jeito alegre: Bom dia, Neto! Hoje vai ser um dia ótimo.');
  const resultado = ps[1].corpo.contents.at(-1).parts.find((p) => p.functionResponse).functionResponse.response.resultado;
  assert.match(resultado, /^Fala criada \(0\.5 s, gemini-3\.8-flash-tts, voz Kore\)/);
  assert.match(resultado, /Áudio na conversa: "fala-\d{8}-\d{6}\.wav"/);
  // o cartão: o player com o WAV (cabeçalho + o PCM) e o Baixar
  await esperar(nav, 'document.querySelector(".msg-agente .midia-audio audio") && document.querySelector(".msg-agente .midia-audio .midia-baixar")', 30000);
  // (a CSP do chat não deixa a página ler um blob: por fetch; o Baixar de verdade traz o arquivo)
  const nome = await js(nav, 'document.querySelector(".msg-agente .midia-audio .midia-baixar").download');
  assert.match(nome, /^fala-\d{8}-\d{6}\.wav$/);
  await js(nav, 'document.querySelector(".msg-agente .midia-audio .midia-baixar").click()');
  const alvo = path.join(baixados, nome);
  const fim = Date.now() + 20000;
  while (Date.now() < fim && !(fs.existsSync(alvo) && !fs.readdirSync(baixados).some((n) => n.endsWith('.crdownload')))) await new Promise((r) => setTimeout(r, 100));
  const wav = fs.readFileSync(alvo);
  assert.deepEqual([wav.length, wav.subarray(0, 4).toString('latin1'), wav.subarray(8, 12).toString('latin1'), wav.readUInt32LE(24), wav.readUInt16LE(34)], [44 + 24000, 'RIFF', 'WAVE', 24000, 16]);
  // guardado só cifrado; depois de recarregar o cartão volta
  const indice = await lerLoja(nav, 'dados', 'falas');
  assert.ok(indice && !indice.claro.includes('fala-'), 'o índice só cifrado');
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.querySelector(".msg-agente .midia-audio audio")', 20000);
  // a cota acabou (429): nada de cartão, e a IA sabe por quê
  await js(nav, `sessionStorage.setItem('__falas', JSON.stringify([{ status: 429, corpo: { error: { code: 429, message: 'Quota exceeded' } } }]))`);
  const antes2 = (await pedidos(nav)).length;
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'audio', args: { texto: 'Outra fala.' }, id: 'a2' } }] }] }, { sse: ['A cota de voz acabou.'] });
  await enviar(nav, 'e grava outro áudio');
  const ps2 = await streams(nav, antes2);
  assert.match(ps2[1].corpo.contents.at(-1).parts.find((p) => p.functionResponse).functionResponse.response.resultado, /^Erro: a cota de voz da sua chave acabou por agora/);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.106.0): a página Arquivos — procurar segredos mostra só onde e o tipo (nunca o valor), e a engenharia reversa lê um APK só aqui, com o mesmo resumo do celular', { skip: pular, timeout: 180000 }, async (t) => {
  const B = require('./fixtures/binarios');
  const dir = fs.mkdtempSync(path.join(HOME, 'arquivos-'));
  const token = `gh${'p_'}${'Ab1'.repeat(12)}`; // montado aqui: nada de token no repositório
  fs.writeFileSync(path.join(dir, 'config.js'), `const a = 1;\nconst t = '${token}';\n`);
  fs.writeFileSync(path.join(dir, 'leia.txt'), 'nada aqui\n');
  const manifesto = B.axml({ nome: 'manifest', atributos: { package: 'com.exemplo.web' }, filhos: [{ nome: 'uses-permission', atributos: { name: 'android.permission.READ_SMS' } }, { nome: 'application', atributos: { debuggable: true } }] });
  const apk = B.zip([{ nome: 'AndroidManifest.xml', dados: manifesto }, { nome: 'classes.dex', dados: B.dex({ classes: ['Lcom/exemplo/web/Main;'], textos: ['https://api.exemplo.com'] }) }], { bloco: B.blocoDeAssinatura([[0x7109871a, B.signatario([B.CERT_DEBUG])]]) });
  const apkArq = path.join(dir, 'app.apk');
  fs.writeFileSync(apkArq, apk);
  const base = await servir(t);
  const nav = await abrir(`${base}/arquivos`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  assert.equal(await js(nav, 'document.title'), 'Gemini Code — Arquivos');
  // os segredos: só onde e o tipo
  await escolherArquivos(nav, '#seg-arquivos', path.join(dir, 'config.js'), path.join(dir, 'leia.txt'));
  await esperar(nav, '/arquivo\\(s\\) lido\\(s\\)/.test(document.getElementById("seg-resumo").textContent)', 20000);
  assert.match(await js(nav, 'document.getElementById("seg-resumo").textContent'), /^2 arquivo\(s\) lido\(s\) aqui no navegador\. 1 ocorrência/);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#seg-lista li")].map((l) => l.textContent)'), ['config.js:2 token GitHub']);
  assert.ok(!(await js(nav, 'document.body.innerText')).includes(token.slice(4)), 'o valor nunca aparece');
  // a reversa: o resumo logo de cara, igual ao do celular
  await escolherArquivos(nav, '#rev-arquivo', apkArq);
  await esperar(nav, '!document.getElementById("rev-resultado").hidden', 30000);
  const daqui = await require('../src/reversa').resumo(apkArq);
  assert.equal(await js(nav, 'document.getElementById("rev-resultado").textContent'), daqui);
  assert.match(daqui, /DEPURAÇÃO/);
  // o manifesto pela lista
  await js(nav, "document.getElementById('rev-acao').value = 'manifesto'; document.getElementById('rev-acao').dispatchEvent(new Event('change'))");
  await js(nav, "document.getElementById('rev-form').requestSubmit()");
  await esperar(nav, '/READ_SMS/.test(document.getElementById("rev-resultado").textContent)', 20000);
  assert.equal(await js(nav, 'document.getElementById("rev-resultado").textContent'), await require('../src/reversa').manifesto(apkArq));
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

/** v0.107.0: na janela "Quem responde" do chat, escolhe `valor` para o Normal (ou o Ultra) e espera ela fechar. */
async function escolherQuemResponde(nav, valor, modo = 'normal') {
  const item = `document.querySelector(${JSON.stringify(`.qr-item[data-valor="${valor}"]`)})`;
  await js(nav, 'document.getElementById("btn-quem").click()');
  await esperar(nav, 'document.getElementById("dlg-quem") && document.getElementById("dlg-quem").open');
  await js(nav, `document.getElementById('qr-aba-${modo}').click()`);
  await esperar(nav, `Boolean(${item})`);
  await js(nav, `${item}.click()`);
}
const QUEM = 'document.getElementById("quem-nome").textContent';

// v0.105.0: a OpenAI de mentira (a lista de modelos e a conversa em SSE), para as outras IAs na versão web. v0.107.0: no
// formato que o GPT usa agora (/responses); um pedido de anotar na lista de compras chama a ferramenta do site
const CHAVE_GPT_NAV = `sk-proj-${'a1B2'.repeat(10)}`;
const OPENAI_FALSO = `
window.__openai = [];
const fetchAntesDaOpenAI = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith('https://api.openai.com/')) return fetchAntesDaOpenAI(url, init);
  window.__openai.push({ url: u, auth: new Headers(init.headers || {}).get('authorization'), corpo: init.body ? JSON.parse(init.body) : null });
  if (window.__openaiRecusa && u.endsWith('/responses')) return new Response(JSON.stringify({ error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } }), { status: 429, headers: { 'content-type': 'application/json' } });
  if (u === 'https://api.openai.com/v1/models') return new Response(JSON.stringify({ data: [{ id: 'gpt-5.2' }, { id: 'gpt-4o' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  const enc = new TextEncoder();
  const entrada = init.body ? JSON.parse(init.body).input : [];
  const ultima = entrada[entrada.length - 1] || {};
  const dito = (t) => [{ type: 'response.output_text.delta', item_id: 'm', delta: t.slice(0, 9) }, { type: 'response.output_text.delta', item_id: 'm', delta: t.slice(9) }, { type: 'response.output_item.done', item: { type: 'message', id: 'm', role: 'assistant', content: [{ type: 'output_text', text: t }] } }];
  const linhas = ultima.type === 'function_call_output' ? dito('Anotei o arroz (GPT).')
    : /anote arroz/.test(JSON.stringify(ultima)) ? [{ type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'Q2lmcmFkbw' } }, { type: 'response.output_item.done', item: { type: 'function_call', id: 'fc_1', call_id: 'c1', name: 'compras', arguments: JSON.stringify({ acao: 'adicionar', item: 'arroz', quantidade: 2 }) } }]
      : dito('Resposta do GPT.');
  linhas.push({ type: 'response.completed', response: { model: 'gpt-5.2', usage: { input_tokens: 90, output_tokens: 12 } } });
  return new Response(new ReadableStream({ start(c) { for (const l of linhas) c.enqueue(enc.encode('data: ' + JSON.stringify(l) + '\\n\\n')); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
`;

test('Gemini Code Web no navegador (v0.105.0): outra IA no chat — a chave do GPT em Chaves (conferida e cifrada), a janela "Quem responde" no chat, a resposta do GPT, o Ultra com outro modelo e a volta ao automático', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: OPENAI_FALSO });
  await ir(nav, `${base}/chaves`);
  await esperar(nav, 'document.getElementById("ias-qual").options.length > 1');
  await js(nav, `document.getElementById('ias-qual').value = 'gpt'; document.getElementById('ias-qual').dispatchEvent(new Event('change')); document.getElementById('ias-chave').value = ${JSON.stringify(CHAVE_GPT_NAV)}; document.getElementById('form-ias').requestSubmit()`);
  await esperar(nav, '/aceitou a chave/.test(document.getElementById("ias-msg").textContent)');
  assert.equal(await js(nav, 'document.getElementById("ias-chave").value'), '', 'a chave sai da tela');
  const banco = await lerLoja(nav, 'dados', 'ias-web');
  assert.ok(banco && banco.cifrado !== undefined && !banco.claro.includes('sk-proj'), 'guardada só cifrada');
  // o chat: o botão do topo diz quem responde, e a janela tem os modelos das duas chaves: o GPT responde
  await ir(nav, `${base}/chat`);
  await esperar(nav, `/^Gemini /.test(${QUEM})`);
  await escolherQuemResponde(nav, 'gpt:');
  await esperar(nav, `!document.getElementById("dlg-quem").open && ${QUEM} === 'GPT (o mais novo)'`); // "o de sempre" do GPT
  await enviar(nav, 'oi, quem é você?');
  assert.match((await respostas(nav)).pop(), /Resposta do GPT\./);
  const conversas = async () => (await js(nav, 'window.__openai')).filter((x) => x.url.endsWith('/responses'));
  const p = await conversas();
  assert.equal(p.length, 1);
  assert.equal(p[0].auth, `Bearer ${CHAVE_GPT_NAV}`);
  assert.equal(p[0].corpo.input[p[0].corpo.input.length - 1].role, 'user');
  assert.match(JSON.stringify(p[0].corpo.input[p[0].corpo.input.length - 1].content), /oi, quem é você\?/);
  // v0.107.0: com as ferramentas da conversa: o GPT pede as compras, o site roda e a segunda rodada leva o resultado (e o
  // raciocínio cifrado dele, de volta como veio)
  assert.ok(p[0].corpo.tools.some((f) => f.name === 'compras'));
  await enviar(nav, 'anote arroz na lista de compras');
  assert.match((await respostas(nav)).pop(), /Anotei o arroz \(GPT\)\./);
  const rodada = (await conversas()).at(-1).corpo.input;
  assert.deepEqual(rodada.slice(-4).map((x) => x.type || x.role), ['message', 'reasoning', 'function_call', 'function_call_output']);
  assert.match(rodada.at(-1).output, /Na lista: 2x arroz/);
  assert.ok((await lerLoja(nav, 'dados', 'ferramenta:compras.json')).cifrado !== undefined, 'a lista fica só no cofre deste navegador');
  // o Ultra com um modelo da outra chave, sem mexer no Normal; recarregar guarda as duas escolhas
  await escolherQuemResponde(nav, 'gpt:gpt-4o', 'ultra');
  await esperar(nav, '/^Pronto: no Ultra responde GPT-4o\\./.test(document.querySelector(".qr-msg").textContent)');
  await ir(nav, `${base}/chat`);
  await esperar(nav, `${QUEM} === 'GPT (o mais novo)'`);
  await clicar(nav, 'btn-ultra');
  assert.equal(await js(nav, `document.getElementById('quem-raio').hidden === false && ${QUEM}`), 'GPT-4o');
  await enviar(nav, 'e agora, no Ultra?');
  assert.equal((await conversas()).at(-1).corpo.model, 'gpt-4o');
  await clicar(nav, 'btn-ultra');
  // a IA do Ultra sem crédito: o Normal (aqui, o Gemini) responde pensando no máximo, com o motivo; e só uma tentativa
  await escolherQuemResponde(nav, '');
  await esperar(nav, `!document.getElementById("dlg-quem").open && /^Gemini /.test(${QUEM})`);
  await clicar(nav, 'btn-ultra');
  assert.equal(await js(nav, QUEM), 'GPT-4o');
  await js(nav, 'window.__openaiRecusa = true');
  const antesDaRecusa = (await conversas()).length;
  await fila(nav, { sse: ['Resposta do Gemini no Ultra.'] });
  await enviar(nav, 'e sem crédito no GPT?');
  assert.match((await respostas(nav)).pop(), /Resposta do Gemini no Ultra\./);
  assert.equal((await conversas()).length, antesDaRecusa + 1);
  assert.match((await alertas(nav)).at(-1), /^GPT: .*crédito.* Usei o modelo do Normal, pensando no máximo\.$/);
  await js(nav, 'window.__openaiRecusa = false');
  await clicar(nav, 'btn-ultra');
  // a página Chaves abre a mesma janela
  await ir(nav, `${base}/chaves`);
  await esperar(nav, 'document.getElementById("ias-quem") && /^Agora responde: /.test(document.getElementById("ias-agora").textContent)');
  await js(nav, 'document.getElementById("ias-quem").click()');
  await esperar(nav, 'document.getElementById("dlg-quem") && document.getElementById("dlg-quem").open && document.querySelector(".qr-item[data-valor=\'gpt:\']")');
  await js(nav, 'document.querySelector(".qr-item[data-valor=\'gpt:\']").click()');
  await esperar(nav, '/^Agora responde: GPT/.test(document.getElementById("ias-agora").textContent)');
  // os Ajustes mostram o que está valendo, também o de outra IA (e mexer no Normal não apaga a escolha do Ultra)
  await ir(nav, `${base}/web#ajustes`);
  await esperar(nav, 'document.getElementById("modelo-ultra").value === "gpt:gpt-4o"');
  assert.equal(await js(nav, 'document.getElementById("modelo-ultra").selectedOptions[0].textContent'), 'GPT-4o (de outra IA, escolhido no chat)');
  await js(nav, '{ const s = document.getElementById("modelo-normal"); s.value = "gemini-3.6-pro"; s.dispatchEvent(new Event("change")); }');
  await ir(nav, `${base}/chat`);
  await esperar(nav, `${QUEM} === 'GPT (o mais novo)'`);
  // voltar ao Gemini: o automático
  await escolherQuemResponde(nav, '');
  await esperar(nav, `!document.getElementById("dlg-quem").open && /^Gemini /.test(${QUEM})`);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

// v0.107.0: a lista da chave também tem um Gemma, que não aceita a instrução do sistema, as ferramentas nem a foto (o Google
// diz isso num 400) e manda o pensamento junto; e um LearnLM
const GEMMA_FALSO = `
window.__gemma = [];
const fetchAntesDoGemma = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith('https://generativelanguage.googleapis.com/') || init.method === 'HEAD') return fetchAntesDoGemma(url, init);
  const json = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (u.includes('/models?')) {
    const d = await (await fetchAntesDoGemma(url, init)).json();
    for (const n of ['gemma-4-31b-it', 'learnlm-2.0-flash-experimental']) d.models.push({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] });
    return json(200, d);
  }
  if (!u.includes('/models/gemma-')) return fetchAntesDoGemma(url, init);
  const corpo = JSON.parse(init.body);
  window.__gemma.push(corpo);
  const nao = (parte) => json(400, { error: { code: 400, status: 'INVALID_ARGUMENT', message: parte + ' is not enabled for models/gemma-4-31b-it' } });
  if (corpo.systemInstruction) return nao('Developer instruction');
  if (corpo.tools) return nao('Function calling');
  if (JSON.stringify(corpo.contents).includes('"inlineData"')) return nao('Image input modality');
  const ev = (parts, fim) => 'data: ' + JSON.stringify({ candidates: [{ content: { parts }, ...(fim ? { finishReason: 'STOP' } : {}) }] }) + '\\n\\n';
  return new Response(ev([{ text: 'deixa eu pensar nisso', thought: true }]) + ev([{ text: 'Resposta do Gemma.' }], true), { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
`;

test('Gemini Code Web no navegador (v0.107.0): aprender sozinha — anota o que a pessoa ensina (cifrado, com "Desfazer"), usa na próxima sem ficar na conversa, estuda na Wikipédia o que não soube, e a página "O que eu aprendi"', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  const daWiki = await wikipediaDeMentira(nav);
  await ir(nav, `${base}/chat`);
  await esperar(nav, 'document.readyState === "complete" && !document.querySelector(".msg-chave")');
  const licao = (l) => js(nav, `window.__melhoras.push({ texto: ${JSON.stringify(JSON.stringify({ licoes: l }))} })`);
  const semStream = async () => (await pedidos(nav)).filter((p) => p.url.includes(':generateContent'));
  const doAviso = (seletor, texto) => `[...document.querySelectorAll(${JSON.stringify(seletor)})].filter((b) => b.textContent === ${JSON.stringify(texto)}).pop()`;

  // ensinou: uma pergunta curta ao modelo rápido (a chave só no cabeçalho), e o aviso embaixo da resposta
  await licao([{ tipo: 'gosto', texto: 'Responder em tópicos curtos', prova: 'prefiro em tópicos curtos', quando: [] }]);
  await fila(nav, { sse: ['Combinado.'] });
  await enviar(nav, 'prefiro em tópicos curtos, por favor');
  await esperar(nav, 'Boolean(document.querySelector(".aprendeu-linha"))');
  assert.match(await js(nav, 'document.querySelector(".aprendeu-linha").textContent'), /Aprendi: Responder em tópicos curtos/);
  const reflexao = (await semStream()).at(-1);
  assert.match(reflexao.url, /\/models\/gemini-3\.6-flash:generateContent$/);
  assert.equal(reflexao.chave, CHAVE);
  assert.match(reflexao.corpo.contents[0].parts[0].text, /prefiro em tópicos curtos, por favor/);
  assert.equal(reflexao.corpo.generationConfig.responseMimeType, 'application/json');
  const guardado = await lerLoja(nav, 'dados', 'aprendizado');
  assert.ok(guardado && guardado.cifrado !== undefined && !/tópicos|topicos/.test(guardado.claro), 'guardado só cifrado');

  // o /aprender, e a anotação que só vai com o pedido que tem a ver
  await enviar(nav, '/aprender a loja fecha às segundas');
  await esperar(nav, '/Aprendi: A loja fecha às segundas/.test([...document.querySelectorAll(".msg-aviso")].pop().textContent)');
  const antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Na segunda ela não abre.'] }, { sse: ['De nada!'] });
  await enviar(nav, 'que dia a loja não abre?');
  await enviar(nav, 'obrigado, ficou ótimo');
  const [p1, p2] = await streams(nav, antes);
  assert.match(p1.corpo.systemInstruction.parts[0].text, /anota sozinho[^]*- Responder em tópicos curtos/);
  assert.match(p1.corpo.contents.at(-1).parts[0].text, /^que dia a loja não abre\?\n\n\[anotações do que já aprendi[^]*A loja fecha às segundas/);
  assert.equal(p2.corpo.contents.at(-3).parts[0].text, 'que dia a loja não abre?', 'na conversa, só o que a pessoa escreveu');
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll(".msg-voce").length === 3');
  assert.doesNotMatch(await js(nav, 'document.querySelector(".mensagens, #mensagens, main").innerText'), /anotações do que já aprendi/);

  // no modo medicina e com uma chave no meio, ela usa o que sabe e não anota
  const reflexoes = (await semStream()).length;
  const api = (rota, corpo = {}) => js(nav, `GeminiWebApi.pedir(${JSON.stringify(rota)}, ${JSON.stringify(corpo)}).then(async (r) => (r.headers.get('content-type').includes('ndjson') ? (await r.text()).trim().split('\\n').map((l) => JSON.parse(l)) : { status: r.status, ...(await r.json()) }))`);
  await fila(nav, { sse: ['Entendi.'] }, { sse: ['Certo.'] });
  const saude = await api('/api/conversa', { texto: 'lembra que eu tomo remédio para pressão', modo: 'medicina' });
  assert.equal(saude.find((e) => e.tipo === 'resposta').aprendendo, undefined);
  const comChave = await api('/api/conversa', { texto: `lembra que a chave é ${CHAVE_RUIM}`, segredos: 'mandar' });
  assert.equal(comChave.find((e) => e.tipo === 'resposta').aprendendo, undefined);
  assert.equal((await api('/api/aprender/estado')).total, 2);
  assert.equal((await semStream()).length, reflexoes);

  // o que ela não soube: oferece, lê a Wikipédia (pela CSP da página, sem cookie nem chave), faz a prova e guarda com a fonte
  await recarregar(nav);
  await esperar(nav, 'document.readyState === "complete" && !document.getElementById("texto").disabled');
  await fila(nav, { sse: ['Não sei dizer.'] }, { sse: [JSON.stringify({ fatos: ['O submarino afunda quando os tanques de lastro se enchem de água.', 'Para subir, o ar comprimido expulsa a água dos tanques.', 'O casco resistente suporta a pressão do mar.'], prova: Array.from({ length: 5 }, (_, n) => ({ p: `Pergunta ${n}?`, a: ['certa', 'errada um', 'errada dois', 'errada três'], certa: 0 })) })] });
  await enviar(nav, 'como funciona um submarino por dentro?');
  await esperar(nav, 'Boolean(document.querySelector(".aprendeu-estudo"))');
  await js(nav, `${doAviso('.aprendeu-estudo button', 'Estudar agora')}.click()`);
  await esperar(nav, '/1 de 5 antes de estudar e 5 de 5 depois/.test(document.querySelector(".aprendeu-estudo").textContent)');
  assert.deepEqual(daWiki.map((p) => new URL(p.url).origin), ['https://pt.wikipedia.org', 'https://pt.wikipedia.org']);
  assert.ok(daWiki.every((p) => !p.cabecalhos.some((c) => /cookie|authorization|goog|referer/.test(c))), JSON.stringify(daWiki));
  assert.equal(await js(nav, 'document.querySelector(".aprendeu-estudo .fontes a").href'), 'https://pt.wikipedia.org/wiki/Submarino');
  const desde = (await pedidos(nav)).length;
  await fila(nav, { sse: ['Ele enche os tanques de água e afunda.'] });
  await js(nav, `${doAviso('.aprendeu-estudo button', 'Perguntar de novo')}.click()`);
  await esperar(nav, `/Ele enche os tanques/.test([...document.querySelectorAll(".msg-agente .conteudo")].pop().innerText) && ${PRONTO}`);
  assert.match((await streams(nav, desde))[0].corpo.contents.at(-1).parts[0].text, /estudo "submarino[^"]*" \(fonte: Wikipédia, Submarino\)/);

  // a página, com tudo; e o que ela faz vale no chat
  await js(nav, 'window.__paginaAntiga = true; document.getElementById("link-aprendizado").click()');
  await esperar(nav, '!window.__paginaAntiga && location.pathname === "/aprendizado" && !document.getElementById("tudo").hidden');
  assert.deepEqual((await js(nav, '[...document.querySelectorAll(".nota-texto")].map((n) => n.textContent)')).slice(1), ['A loja fecha às segundas', 'Responder em tópicos curtos']);
  assert.equal(await js(nav, '[...document.querySelectorAll("[data-so-celular]")].every((e) => e.hidden) && [...document.querySelectorAll("[data-so-web]")].every((e) => !e.hidden)'), true);
  await js(nav, `document.getElementById('estudar').value = 'submarino'; document.getElementById('form-estudar').requestSubmit()`); // sem resposta na fila: não deu, e diz
  await esperar(nav, '!document.getElementById("estudei").hidden');
  assert.match(await js(nav, 'document.getElementById("estudei").textContent'), /não guardei|não consegui|não deu/i);
  await clicar(nav, 'btn-esquecer');
  await esperar(nav, 'document.getElementById("dlg-esquecer").open');
  await js(nav, 'document.querySelector("#dlg-esquecer button[value=sim]").click()');
  await esperar(nav, '/Esqueci tudo/.test(document.getElementById("status").textContent)');
  await js(nav, 'window.__paginaAntiga = true; document.getElementById("btn-voltar").click()');
  await esperar(nav, '!window.__paginaAntiga && location.pathname === "/chat" && document.readyState === "complete"');
  await fila(nav, { sse: ['Não sei.'] });
  const depois = (await pedidos(nav)).length;
  await enviar(nav, 'e a loja?');
  assert.doesNotMatch(JSON.stringify((await streams(nav, depois))[0].corpo), /anotações do que já aprendi|Responder em tópicos curtos/);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.107.0): um Gemma da chave responde no Normal — sem o que ele não aceita (a instrução vai na conversa), sem mostrar o pensamento, e a foto que ele não vê vai para um Gemini, com o aviso', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: GEMMA_FALSO });
  await recarregar(nav);
  await guardarChave(nav, base);
  await js(nav, 'document.querySelector(".aba[data-aba=ajustes]").click()');
  await js(nav, 'if (document.getElementById("melhorar").checked) document.getElementById("melhorar").click()');
  await ir(nav, `${base}/chat`);
  await esperar(nav, `/^Gemini /.test(${QUEM})`);
  await escolherQuemResponde(nav, 'gemma-4-31b-it');
  await esperar(nav, `!document.getElementById("dlg-quem").open && ${QUEM} === 'Gemma 4 31B'`);

  // a primeira mensagem: as duas recusas, e o terceiro pedido vai como ele aceita
  await enviar(nav, 'oi, tudo bem?');
  assert.equal((await respostas(nav)).pop(), 'Resposta do Gemma.');
  let foram = await js(nav, 'window.__gemma');
  assert.equal(foram.length, 3);
  assert.equal(foram[2].systemInstruction, undefined);
  assert.equal(foram[2].tools, undefined);
  assert.match(foram[2].contents[0].parts[0].text, /^\[Instruções para você, válidas na conversa inteira\]\n/);
  assert.equal(foram[2].contents[0].parts.at(-1).text, 'oi, tudo bem?');
  assert.deepEqual((await alertas(nav)).filter((a) => /Gemma/.test(a)), ['O Gemma 4 31B não usa ferramentas: ele responde aqui só conversando.']);
  // a segunda já vai certo, num pedido só, sem repetir o aviso; o pensamento dele não volta na conversa
  await enviar(nav, 'e a segunda?');
  foram = await js(nav, 'window.__gemma');
  assert.equal(foram.length, 4);
  assert.ok(!JSON.stringify(foram[3]).includes('deixa eu pensar'));
  assert.equal((await alertas(nav)).filter((a) => /Gemma/.test(a)).length, 1);

  // uma foto: quem responde é o Gemini de sempre da chave, com a foto, e a pessoa fica sabendo
  const arq = path.join(HOME, 'gato.png');
  fs.writeFileSync(arq, PNG_DA_IA);
  await escolherArquivos(nav, '#arquivo', arq);
  await esperar(nav, '(() => { const a = document.querySelector("#anexos .anexo"); return a && a.dataset.estado === "pronto"; })()');
  const antes = (await pedidos(nav)).length;
  await fila(nav, { sse: ['É um gato.'] });
  await enviar(nav, 'o que é isto?');
  assert.equal((await respostas(nav)).pop(), 'É um gato.');
  const doGemini = await streams(nav, antes);
  assert.deepEqual(modelosDe(doGemini), ['gemini-3.6-flash']);
  assert.ok(doGemini[0].corpo.contents.at(-1).parts.some((p) => p.inlineData));
  assert.ok((await alertas(nav)).some((a) => /^O Gemma 4 31B não vê imagens\. Quem respondeu esta mensagem foi o Gemini 3\.6 Flash\.$/.test(a)), JSON.stringify(await alertas(nav)));
  assert.equal(await js(nav, QUEM), 'Gemma 4 31B', 'a escolha continua a dele');
  // "/modelos BUSCA" digitado no chat abre a mesma janela, já com a busca; o que é do terminal diz isso: nada vai à IA
  const aIa = async () => [(await pedidos(nav)).filter((p) => !p.url.includes('/models?')).length, (await js(nav, 'window.__gemma')).length];
  const total = await aIa();
  await js(nav, `document.getElementById('texto').value = '/modelos learnlm'; document.getElementById('form').requestSubmit()`);
  await esperar(nav, 'document.getElementById("dlg-quem").open && document.querySelector(".qr-conta").textContent === "1 modelo achado"');
  await js(nav, 'document.querySelector(".qr-fechar").click()');
  await js(nav, `document.getElementById('texto').value = '/local'; document.getElementById('form').requestSubmit()`);
  await esperar(nav, '[...document.querySelectorAll(".msg-aviso")].some((a) => a.textContent.startsWith("/local é um comando do chat do terminal"))');
  assert.deepEqual(await aIa(), total);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Gemini Code Web no navegador (v0.107.0): só com a chave de outra IA, o chat funciona — quem responde é ela, sem pedir a chave do Gemini', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/chaves`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: OPENAI_FALSO });
  await recarregar(nav);
  await esperar(nav, 'document.getElementById("ias-qual").options.length > 1');
  await js(nav, `document.getElementById('ias-qual').value = 'gpt'; document.getElementById('ias-qual').dispatchEvent(new Event('change')); document.getElementById('ias-chave').value = ${JSON.stringify(CHAVE_GPT_NAV)}; document.getElementById('form-ias').requestSubmit()`);
  await esperar(nav, '/aceitou a chave/.test(document.getElementById("ias-msg").textContent)');
  await ir(nav, `${base}/`);
  await esperar(nav, `/^GPT/.test(${QUEM})`);
  assert.equal(await js(nav, 'Boolean(document.querySelector(".msg-chave"))'), false, 'nenhum pedido da chave do Gemini');
  await enviar(nav, 'oi');
  assert.match((await respostas(nav)).pop(), /Resposta do GPT\./);
  assert.equal((await pedidos(nav)).length, 0, 'nada foi ao Google');
  // na janela, só o GPT e o automático estão prontos; o Gemini e as outras aparecem como "sem chave ainda" (v0.109.0)
  await js(nav, 'document.getElementById("btn-quem").click()');
  await esperar(nav, 'document.querySelector(".qr-item[data-valor=\'gpt:gpt-4o\']")');
  await esperar(nav, '[...document.querySelectorAll(".qr-ia")].some((x) => /^Gemini.*sem chave ainda$/.test(x.textContent))');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".qr-ia")].filter((x) => !/sem chave ainda$/.test(x.textContent)).map((x) => x.textContent.trim().split(" ")[0])'), ['GPT']);
  assert.equal(await js(nav, '[...document.querySelectorAll(".qr-item:not(.qr-sem-chave)")].every((x) => !x.dataset.valor || x.dataset.valor.startsWith("gpt"))'), true, 'nenhum Gemini pronto');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

/** Toca em "Baixar" no editor e espera o arquivo chegar na pasta dos downloads. */
async function baixarDoEditor(nav, pasta, nome) {
  assert.equal(await js(nav, 'document.getElementById("baixar").download'), nome);
  const alvo = path.join(pasta, nome);
  fs.rmSync(alvo, { force: true });
  await clicar(nav, 'baixar');
  const fim = Date.now() + 20000;
  while (Date.now() < fim) {
    if (fs.existsSync(alvo) && !fs.readdirSync(pasta).some((n) => n.endsWith('.crdownload'))) return fs.readFileSync(alvo);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`o download de ${nome} não chegou (na pasta: ${fs.readdirSync(pasta).join(', ')})`);
}

test('Gemini Code Web no navegador (v0.105.0): o editor de vídeo e áudio — o som do trecho em WAV (cortado de verdade), as legendas pela IA (só o som do trecho vai), o .srt e o vídeo gravado com a legenda na imagem', { skip: pular || semFfmpeg, timeout: 240000 }, async (t) => {
  const E = require('../src/site/publico/editor-nucleo');
  const dir = fs.mkdtempSync(path.join(HOME, 'editor-'));
  const somArq = path.join(dir, 'tom.wav');
  const tom = new Float32Array(48000 * 4).map((_, i) => 0.3 * Math.sin(2 * Math.PI * 440 * i / 48000));
  fs.writeFileSync(somArq, E.wav([tom], 48000));
  const videoArq = path.join(dir, 'clipe.webm');
  ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '3', '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libopus', videoArq);
  const baixados = fs.mkdtempSync(path.join(HOME, 'baixados-'));
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await nav.enviar('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: baixados }, { sessao: null });
  await ir(nav, `${base}/editor`);
  assert.equal(await js(nav, 'document.title'), 'Gemini Code — Editor de vídeo e áudio');
  // o áudio: o trecho de 1 s a 2,5 s sai na hora, em WAV
  await escolherArquivos(nav, '#arquivo', somArq);
  await esperar(nav, '/Pronto\\. Marque o trecho/.test(document.getElementById("status").textContent)');
  assert.equal(await js(nav, 'document.getElementById("btn-cortar-video").hidden'), true, 'só som: sem gravar vídeo');
  await js(nav, "document.getElementById('inicio').value = '0:01,0'; document.getElementById('fim').value = '0:02,5'");
  await clicar(nav, 'btn-cortar-audio');
  await esperar(nav, '/Pronto: 0:01,5 de som/.test(document.getElementById("status").textContent)');
  // baixado de verdade, pelo botão "Baixar" (a CSP da página não deixa ler o blob com fetch, e é assim que deve ser)
  const wav = await baixarDoEditor(nav, baixados, 'tom-trecho.wav');
  assert.equal(wav.length, 44 + 48000 * 1.5 * 2, '1,5 s, 48 kHz, o canal do arquivo (mono)');
  assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12), 'RIFFWAVE');
  // legendar com IA: só o som do trecho (WAV de 16 kHz mono), a resposta vira o SRT
  await js(nav, `window.__melhoras.push({ texto: ${JSON.stringify(JSON.stringify({ legendas: [{ inicio: 0.1, fim: 1.2, texto: 'Um tom de teste' }] }))} })`);
  const antes = (await js(nav, 'window.__pedidos.length'));
  await clicar(nav, 'btn-legendar');
  await esperar(nav, '/Pronto: 1 legenda/.test(document.getElementById("status").textContent)', 30000);
  assert.match(await js(nav, 'document.getElementById("srt").value'), /^1\n00:00:01,100 --> 00:00:02,200\nUm tom de teste\n/);
  const pedido = (await js(nav, `window.__pedidos.slice(${antes})`)).find((p) => p.url.endsWith(':generateContent'));
  const audio = pedido.corpo.contents[0].parts.find((p) => p.inlineData).inlineData;
  assert.equal(audio.mimeType, 'audio/wav');
  assert.equal(Buffer.from(audio.data, 'base64').length, 44 + 16000 * 1.5 * 2, 'só o trecho, em 16 kHz mono');
  assert.equal(pedido.chave, CHAVE);
  // o vídeo: gravado pelo navegador, com a legenda na imagem
  await escolherArquivos(nav, '#arquivo', videoArq);
  await esperar(nav, '!document.getElementById("btn-cortar-video").hidden');
  await js(nav, "document.getElementById('srt').value = '1\\n00:00:00,000 --> 00:00:02,000\\nLegenda no vídeo\\n'; document.getElementById('srt').dispatchEvent(new Event('input')); document.getElementById('inicio').value = '0:00,0'; document.getElementById('fim').value = '0:01,5'");
  // um toque de verdade (o navegador só toca o som com um gesto da pessoa)
  const ponto = await js(nav, '(() => { const b = document.getElementById("btn-cortar-video"); b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()');
  for (const type of ['mousePressed', 'mouseReleased']) await nav.enviar('Input.dispatchMouseEvent', { type, x: ponto.x, y: ponto.y, button: 'left', clickCount: 1 });
  await esperar(nav, '/Pronto: 0:01,5 de vídeo com a legenda na imagem/.test(document.getElementById("status").textContent)', 60000);
  const webm = await baixarDoEditor(nav, baixados, 'clipe-trecho-legendado.webm');
  assert.deepEqual([...webm.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3], 'um WebM (EBML)');
  assert.ok(webm.length > 1000);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
