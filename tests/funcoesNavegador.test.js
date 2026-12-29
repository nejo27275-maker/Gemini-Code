'use strict';
// v0.104.0: a página "Todas as funções" de ponta a ponta num Chrome/Chromium de verdade (o do CI): abre o /funcoes,
// pega cada link que a página mostra e segue um por um. A aba ("?aba=") tem de abrir de verdade na página de destino
// (a aba fica selecionada ou a ferramenta fica apertada, e o "?aba=" sai da barra); o pedido ("#pedido=") tem de cair
// escrito na caixa do chat sem ser enviado; e nenhuma página pode dar erro de script. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-funcoes-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const F = require('../src/site/publico/funcoes-nucleo');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';

async function js(nav, expr) {
  const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
  return r.result ? r.result.value : undefined;
}
async function esperar(nav, expr, ms = 20000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* trocando de página */ }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`não aconteceu: ${expr}\nendereço: ${await js(nav, 'location.href').catch(() => '?')}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}

test('todas as funções no navegador: cada link abre a página certa, com a aba aberta ou o pedido escrito', { skip: pular, timeout: 240000 }, async (t) => {
  const site = require('../src/site/servidor');
  const enviados = [];
  const s = site.criarServidorSite({
    chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto) => { enviados.push(texto); return { texto: '', historico: [] }; },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());

  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 412, height: 900, deviceScaleFactor: 1, mobile: true });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR });
  await nav.abrir(s.endereco('/funcoes'));
  await esperar(nav, 'document.querySelectorAll("#categorias details").length >= 5');

  // os links que a página mostra são exatamente os do catálogo do app
  const links = await js(nav, 'JSON.stringify([...document.querySelectorAll("a.funcao")].map((a) => [a.querySelector("strong").textContent, a.getAttribute("href")]))').then(JSON.parse);
  const esperado = [];
  for (const c of F.catalogo('app')) for (const sub of c.sub) for (const f of sub.funcoes) esperado.push([f.nome, f.endereco]);
  assert.deepEqual(links, esperado);
  assert.equal(await js(nav, 'document.querySelectorAll(".funcao.sem-acao").length'), 0, 'no app nada fica sem botão');

  // a busca acha sem acento e esconde o resto
  await js(nav, 'const b = document.getElementById("busca"); b.value = "musica"; b.dispatchEvent(new Event("input"))');
  const visiveis = await js(nav, '[...document.querySelectorAll("a.funcao")].filter((a) => a.closest("li").hidden === false).length');
  assert.ok(visiveis >= 5 && visiveis < links.length, `busca "musica": ${visiveis}`);

  // cada link a partir da própria página, como a pessoa faz: volta ao /funcoes e toca no link
  const funcoes = new URL(s.endereco('/funcoes')).origin + '/funcoes';
  for (const [i, [nome, href]] of links.entries()) {
    await nav.abrir(funcoes);
    await esperar(nav, `document.querySelectorAll("a.funcao").length === ${links.length}`);
    await js(nav, `window.__antes = true; document.querySelectorAll("a.funcao")[${i}].click()`);
    await esperar(nav, '!window.__antes && document.readyState === "complete"');
    if (href.startsWith('/chat#pedido=')) {
      const pedido = F.pedidoDe(href.slice('/chat'.length));
      await esperar(nav, `document.getElementById("texto") && document.getElementById("texto").value === ${JSON.stringify(pedido)}`);
      assert.equal(await js(nav, 'location.hash'), '', `${nome}: o pedido sai da barra`);
    } else if (href.includes('?aba=')) {
      const aba = href.split('?aba=')[1];
      const sel = `document.querySelector('[role="tab"][aria-controls="painel-${aba}"], [role="tab"][data-aba="${aba}"], button[data-ferramenta="${aba}"]')`;
      // a aba fica selecionada (ou a ferramenta apertada); o que só abre com um toque (o seletor de foto) fica em foco e marcado
      await esperar(nav, `(() => { const b = ${sel}; return b && (b.getAttribute("aria-selected") === "true" || b.getAttribute("aria-pressed") === "true"
        || (b.hasAttribute("data-precisa-toque") && document.activeElement === b && b.classList.contains("chamar-atencao"))); })()`);
      await esperar(nav, '!/[?&]aba=/.test(location.search)');
    }
    const erros = await js(nav, 'JSON.stringify(window.__erros)').then(JSON.parse);
    assert.deepEqual(erros, [], `${nome} (${href}): erro de script`);
  }
  assert.deepEqual(enviados, [], 'nenhum pedido foi enviado sozinho');
});

// v0.110.0: o mesmo na versão web (o que a Vercel publica): as funções abrem sem erro de script, sem passar da
// largura da tela do celular, e a aba pedida fica aberta. Foi assim que o atalho das conversas mostrou que não carregava
test('todas as funções na versão web: cada endereço do catálogo abre inteiro, sem erro e na largura do celular', { skip: pular, timeout: 240000 }, async (t) => {
  const srv = require('../src/webCommands').criarServidor();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 384, height: 832, deviceScaleFactor: 1, mobile: true });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const ruins = [];
  let vistas = 0;
  for (const c of F.catalogo('web')) for (const sub of c.sub) for (const f of sub.funcoes) {
    await nav.abrir('about:blank'); // o #pedido= sozinho não recarregaria o chat
    await nav.abrir(base + f.endereco);
    await esperar(nav, 'document.readyState === "complete" && location.href !== "about:blank"');
    const pedido = f.endereco.startsWith('/chat#pedido=') ? F.pedidoDe(f.endereco.slice('/chat'.length)) : '';
    if (pedido) await esperar(nav, `document.getElementById("texto").value === ${JSON.stringify(pedido)}`);
    await new Promise((r) => setTimeout(r, 250));
    const visto = JSON.parse(await js(nav, 'JSON.stringify({ erros: window.__erros, sobra: document.documentElement.scrollWidth - innerWidth, titulo: document.title })'));
    if (visto.erros.length || visto.sobra > 1 || !visto.titulo) ruins.push([f.nome, f.endereco, visto]);
    vistas++;
  }
  assert.deepEqual(ruins, []);
  // os apps de estudo: com a janela de criar o jogador aberta, o que está atrás não recebe toque nem Tab; criado, volta
  for (const u of ['/missao-saber', '/estudo-gamer']) {
    await nav.abrir(base + u);
    await esperar(nav, 'document.querySelector("body > .ov #inNome") && document.querySelector("nav").inert && document.querySelector("main").inert');
    await js(nav, 'document.getElementById("inNome").value = "Teste"; document.getElementById("btnCriar").click(); document.querySelectorAll("body > .ov").forEach((x) => x.remove())');
    await esperar(nav, '!document.querySelector("nav").inert');
    await js(nav, 'document.querySelectorAll("nav button").forEach((b) => b.click())');
    assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), [], u);
  }
  assert.equal(vistas, F.catalogo('web').reduce((n, c) => n + c.sub.reduce((m, x) => m + x.funcoes.length, 0), 0));
});
