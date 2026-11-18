'use strict';
// v0.61.0: a página de xadrez num Chrome/Chromium de verdade (o do CI do GitHub ou o desta máquina), pelo motor de
// navegador do próprio gemini-code (src/navegador.js, por CDP): tocar e arrastar as peças, a máquina respondendo pelo
// Web Worker, o professor, voltar, dica, análise com setas, promoção, um problema, a IA mostrando setas no tabuleiro e
// o tabuleiro no celular. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-xadrez-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';

async function abrir(url, { largura = 1280, altura = 800, celular = false } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR });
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
    try { if (await js(nav, expr)) return true; } catch { /* a página está trocando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const mouse = (nav, type, x, y) => nav.enviar('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse' });
async function arrastar(nav, pontos) {
  await nav.enviar('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pontos[0][0], y: pontos[0][1] });
  await mouse(nav, 'mousePressed', ...pontos[0]);
  for (const p of pontos.slice(1)) await mouse(nav, 'mouseMoved', ...p);
  await mouse(nav, 'mouseReleased', ...pontos[pontos.length - 1]);
}
const tocar = (nav, x, y) => arrastar(nav, [[x, y]]);
/** O centro da casa na tela (a casa "e2" → [x, y]), do jeito que a página desenhou (vale com o tabuleiro virado). */
async function centro(nav, nome) {
  const r = await js(nav, `(() => { const s = window.__xadrez.X.casaDe(${JSON.stringify(nome)}); const b = document.querySelector('[data-casa="' + s + '"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  return r;
}
async function lance(nav, de, para) {
  await tocar(nav, ...(await centro(nav, de)));
  await tocar(nav, ...(await centro(nav, para)));
}
const nLances = (nav) => js(nav, 'window.__xadrez.est.partida.lances.length');

test('xadrez no navegador: tocar, arrastar, a máquina, o professor, voltar, dica, análise, promoção, problema e a IA', { skip: pular, timeout: 180000 }, async (t) => {
  const site = require('../src/site/servidor');
  const eventos = require('../src/xadrez/eventos');
  const pedidos = [];
  const s = site.criarServidorSite({
    ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto, o) => {
      pedidos.push(texto);
      eventos.mostrar({ setas: ['g1f3', 'd2d4'], casas: ['e5'], texto: 'O plano: desenvolver e atacar e5' });
      o.onText('Desenvolva o cavalo: **Cf3** ataca e5.');
      return { texto: 'Desenvolva o cavalo: **Cf3** ataca e5.', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
    },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/xadrez'));
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__xadrez && document.querySelectorAll(".casa").length === 64');
  assert.equal(await js(nav, 'document.querySelectorAll(".peca:not(.fantasma)").length'), 32, 'as 32 peças no começo');
  assert.equal(await js(nav, 'location.hash'), '', 'a chave saiu da barra de endereço');

  // contra a máquina, nível 1, de brancas: tocar e2, tocar e4; a máquina responde pelo Worker
  await js(nav, 'window.__xadrez.comecar({ modo: "maquina", cor: 0, nivel: 1, professor: true })');
  await lance(nav, 'e2', 'e4');
  await esperar(nav, 'window.__xadrez.est.partida.lances.length === 2');
  assert.equal(await js(nav, 'window.__xadrez.est.partida.lances[0]'), 'e2e4');
  await esperar(nav, 'window.__xadrez.est.marcas[0] !== null && window.__xadrez.est.marcas[0] !== undefined');
  assert.match(await js(nav, 'document.getElementById("professor").textContent'), /e4/);
  assert.match(await js(nav, 'document.getElementById("estado").textContent'), /Sua vez/);
  // arrastar o cavalo de g1 para f3
  const [gx, gy] = await centro(nav, 'g1');
  const [fx, fy] = await centro(nav, 'f3');
  await arrastar(nav, [[gx, gy], [gx - 10, gy - 20], [(gx + fx) / 2, (gy + fy) / 2], [fx, fy]]);
  await esperar(nav, 'window.__xadrez.est.partida.lances.length === 4');
  assert.equal(await js(nav, 'window.__xadrez.est.partida.lances[2]'), 'g1f3');
  assert.equal(await js(nav, 'document.getElementById("fantasma").hidden'), true, 'a peça arrastada não fica pendurada');
  // um lance ilegal não muda nada
  await lance(nav, 'f3', 'f5');
  assert.equal(await nLances(nav), 4);
  // voltar: o seu lance e o da máquina
  await js(nav, 'document.getElementById("btn-desfazer").click()');
  await esperar(nav, 'window.__xadrez.est.partida.lances.length === 2');
  // dica e análise (com setas)
  await js(nav, 'document.getElementById("btn-dica").click()');
  await esperar(nav, '/Dica 1\\/3: Olhe para/.test(document.getElementById("professor").textContent)');
  await js(nav, 'document.getElementById("btn-analisar").click()');
  await esperar(nav, 'window.__xadrez.est.comentario && window.__xadrez.est.comentario.analise && window.__xadrez.est.comentario.analise.melhores');
  assert.ok(await js(nav, 'document.querySelectorAll("#setas polygon").length') >= 1, 'as setas da análise');
  assert.match(await js(nav, 'document.getElementById("lances").textContent'), /1\.e4/);
  // a abertura com o nome
  assert.equal(await js(nav, 'document.getElementById("abertura").hidden'), false);

  // promoção: com outra pessoa, o peão de e7 vira cavalo pela janela de escolha
  await js(nav, 'window.__xadrez.comecar({ modo: "dois", fen: "8/4P3/8/8/8/k7/8/4K3 w - - 0 1" })');
  await lance(nav, 'e7', 'e8');
  await esperar(nav, 'document.getElementById("dlg-promocao").open');
  assert.equal(await js(nav, 'document.querySelectorAll("#opcoes-promocao button").length'), 4);
  await js(nav, 'document.querySelector("#opcoes-promocao button[aria-label=cavalo]").click()');
  await esperar(nav, 'window.__xadrez.est.partida.lances[0] === "e7e8n"');
  assert.match(await js(nav, 'document.querySelector("[data-casa=\\"4\\"]").getAttribute("aria-label")'), /cavalo branco/);

  // um problema: o mate do corredor
  await js(nav, 'window.__xadrez.abrirProblema(window.__xadrez.X.PROBLEMAS.find((p) => p.id === "mate-corredor"))');
  await lance(nav, 'g1', 'h1'); // errado: o professor avisa e volta
  await esperar(nav, '/Ainda não/.test(document.getElementById("professor").textContent)');
  await esperar(nav, 'window.__xadrez.est.partida.lances.length === 0', 5000);
  await lance(nav, 'd1', 'd8');
  await esperar(nav, 'window.__xadrez.est.problema.resolvido === true');
  assert.match(await js(nav, 'document.getElementById("professor").textContent'), /✓/);
  assert.match(await js(nav, 'document.getElementById("lista-problemas").textContent'), /✓ Mate do corredor/);

  // a IA: a pergunta leva a partida; a resposta chega com Markdown seguro, e as setas dela aparecem no tabuleiro
  await js(nav, 'window.__xadrez.comecar({ modo: "maquina", cor: 0, nivel: 1 })');
  await lance(nav, 'e2', 'e4');
  await esperar(nav, 'window.__xadrez.est.partida.lances.length === 2');
  await js(nav, 'document.getElementById("btn-ia").click()');
  await js(nav, 'document.getElementById("ia-texto").value = "qual o plano?"; document.getElementById("ia-form").requestSubmit()');
  await esperar(nav, 'document.querySelector(".ia-msg.ia strong") && /Cf3/.test(document.querySelector(".ia-msg.ia").textContent)');
  await esperar(nav, 'document.querySelectorAll("#setas polygon").length === 2');
  assert.ok(await js(nav, 'document.querySelector(".casa.destaque")'), 'a casa que a IA marcou');
  assert.equal(pedidos.length, 1);
  assert.match(pedidos[0], /^qual o plano\?\n\n\[xadrez aberto na página: a pessoa joga de brancas contra a máquina/);
  assert.match(pedidos[0], /Lances: 1\.e4 /);
  // a página guarda a partida: recarregar e ela volta
  await nav.abrir(s.endereco('/xadrez'));
  await esperar(nav, 'window.__xadrez && window.__xadrez.est.partida.lances.length === 2');
  assert.deepEqual(await js(nav, 'window.__erros'), [], 'nenhum erro na página');
});

test('xadrez no celular: o tabuleiro cabe na tela e os botões aparecem; tocar funciona', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/xadrez'), { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__xadrez && document.querySelectorAll(".casa").length === 64');
  const caixa = await js(nav, 'JSON.stringify(document.getElementById("tabuleiro").getBoundingClientRect())').then(JSON.parse);
  assert.ok(caixa.width > 300 && caixa.x >= 0 && caixa.x + caixa.width <= 390, `o tabuleiro cabe: ${JSON.stringify(caixa)}`);
  assert.ok(Math.abs(caixa.width - caixa.height) < 2, 'quadrado');
  for (const id of ['btn-desfazer', 'btn-virar', 'btn-dica', 'btn-analisar', 'btn-nova', 'btn-ia']) {
    const r = await js(nav, `JSON.stringify(document.getElementById("${id}").getBoundingClientRect())`).then(JSON.parse);
    assert.ok(r.width > 0 && r.x >= 0 && r.x + r.width <= 390, `${id} visível: ${JSON.stringify(r)}`);
  }
  await js(nav, 'window.__xadrez.comecar({ modo: "dois" })');
  await lance(nav, 'd2', 'd4');
  await esperar(nav, 'window.__xadrez.est.partida.lances[0] === "d2d4"');
  // virar: as pretas embaixo, e o toque continua acertando a casa
  await js(nav, 'document.getElementById("btn-virar").click()');
  await lance(nav, 'd7', 'd5');
  await esperar(nav, 'window.__xadrez.est.partida.lances[1] === "d7d5"');
  // "Nova": o Esc no diálogo não começa outra partida
  await js(nav, 'document.getElementById("btn-nova").click()');
  await esperar(nav, 'document.getElementById("dlg-nova").open');
  await nav.enviar('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await nav.enviar('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await esperar(nav, '!document.getElementById("dlg-nova").open');
  assert.equal(await nLances(nav), 2, 'a partida continua');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
