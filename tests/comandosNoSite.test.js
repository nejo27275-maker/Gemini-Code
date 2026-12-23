'use strict';
// v0.107.0: os comandos da barra (/) no chat do site, num Chrome/Chromium de verdade. A lista é a do chat do terminal;
// mandados do site, eles iam para a IA como texto (um pedido gasto à toa). O que precisa valer: os que a página sabe
// fazer acontecem nela (a janela dos modelos, o Ultra, a conversa nova, o estudo, o Conselho, o aliado); os do terminal
// e os de nome errado dizem isso, sem perder o que a pessoa escreveu; um caminho ou um texto comprido vai para a IA.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-barra-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
for (const v of Object.keys(process.env)) if (/_API_KEY$/.test(v)) delete process.env[v];
delete process.env.GEMINI_CODE_SOLO;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const config = require('../src/config');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));'
  + 'window.confirm = () => true;';
async function js(nav, expr) {
  const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
  return r.result ? r.result.value : undefined;
}
async function esperar(nav, expr, ms = 15000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* trocando */ }
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error(`não aconteceu: ${expr}\nna conversa: ${await js(nav, 'document.querySelector(".mensagens, #mensagens, main").innerText').catch(() => '?')}`);
}

test('os comandos da barra no chat do site: os da página acontecem nela, os do terminal dizem onde funcionam, e nenhum vai para a IA', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  config.saveConfig({ apiKey: ['AI', 'zaFICTICIA', 'chaveficticiadeteste0123456789'].join('') });
  const mandados = [];
  let soltar = null;
  let segurar = false;
  const conversar = async (texto, o) => {
    mandados.push(texto);
    if (segurar) { o.onText('Começando'); await new Promise((r) => { soltar = r; }); }
    return { texto: 'ok', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
  };
  const aliados = {
    listar: () => ['treinador', 'revisor'].map((nome) => ({ nome, descricao: '' })),
    abrir: (nome) => ({ nome: nome || null, conversar, sugestoes: null }),
  };
  const s = site.criarServidorSite({
    conversar, aliados, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false,
    fetchIas: async () => new Response('{}', { status: 503 }), lerModelosDoOllama: async () => { throw new Error('desligado'); },
    lerModelosDoGemini: async () => ['gemini-3.6-pro', 'gemini-3.6-flash', 'gemma-4-31b-it'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR });
  await nav.abrir(s.endereco('/chat'));
  await esperar(nav, 'document.getElementById("quem-nome").textContent === "Gemini 3.6 Flash"');

  const escrever = (v) => js(nav, `{ const c = document.getElementById('texto'); c.focus(); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); }`);
  const mandar = async (v) => { await escrever(v); await js(nav, 'document.getElementById("form").requestSubmit()'); };
  const caixa = () => js(nav, 'document.getElementById("texto").value');
  const aperta = (id) => js(nav, `document.getElementById(${JSON.stringify(id)}).getAttribute('aria-pressed')`);
  const status = () => js(nav, 'document.getElementById("status").textContent');
  const ultimoAviso = () => js(nav, '[...document.querySelectorAll(".msg-aviso")].pop()?.textContent || ""');
  const fechar = (id) => js(nav, `document.getElementById(${JSON.stringify(id)}).close()`);

  // a lista: os que funcionam aqui primeiro, os do terminal marcados
  await escrever('/');
  const lista = await js(nav, '[...document.querySelectorAll(".sugestao-comando")].map((b) => b.textContent)');
  assert.equal(lista.length, 12);
  assert.ok(lista.every((l) => !l.includes('(só no terminal)')), 'os da página primeiro');
  await escrever('/c');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".sugestao-comando")].map((b) => [b.querySelector(".sugestao-comando-nome").textContent.split(" ")[0], b.textContent.includes("(só no terminal)")])'),
    [['/clear', false], ['/codeia', false], ['/cloud', false], ['/conselho', false], ['/ciencia', true], ['/compact', true], ['/custo', true], ['/commands', true]]);

  // os modelos: a janela, com a busca escrita e na aba pedida
  await mandar('/modelos gemma');
  await esperar(nav, 'document.getElementById("dlg-quem")?.open && document.querySelector(".qr-conta").textContent === "1 modelo achado"');
  assert.equal(await js(nav, 'document.querySelector(".qr-campo").value'), 'gemma');
  assert.equal(await caixa(), '');
  await fechar('dlg-quem');
  await mandar('/modelos ultra pro');
  await esperar(nav, 'document.getElementById("dlg-quem").open && document.querySelector(".qr-campo").value === "pro"');
  assert.equal(await js(nav, 'document.getElementById("qr-aba-ultra").getAttribute("aria-selected")'), 'true');
  await fechar('dlg-quem');
  for (const c of ['/ia auto', '/model', '/auto']) {
    await mandar(c);
    await esperar(nav, 'document.getElementById("dlg-quem").open');
    assert.equal(await js(nav, 'document.querySelector(".qr-campo").value'), '', c);
    await fechar('dlg-quem');
  }

  // os botões da página
  await mandar('/ultra');
  assert.equal(await aperta('btn-ultra'), 'true');
  assert.match(await status(), /^Modo Ultra ligado/);
  await mandar('/ultra on');
  assert.equal(await aperta('btn-ultra'), 'true', '"on" com ele ligado não desliga');
  await mandar('/ULTRA off');
  assert.equal(await aperta('btn-ultra'), 'false');
  await mandar('/ate-terminar on');
  assert.equal(await aperta('btn-ate'), 'true');
  await mandar('/ate-terminar off');
  assert.equal(await aperta('btn-ate'), 'false');
  await mandar('/melhorar off');
  assert.equal(await aperta('btn-melhorar'), 'false');
  await mandar('/melhorar');
  assert.equal(await aperta('btn-melhorar'), 'true');

  // o estudo e o Conselho abrem os diálogos deles já com o que veio escrito
  await mandar('/estudo médio história do Brasil');
  await esperar(nav, 'document.getElementById("dlg-estudo").open');
  assert.deepEqual(await js(nav, '[document.getElementById("estudo-nivel").value, document.getElementById("estudo-materia").value]'), ['medio', 'história do Brasil']);
  await js(nav, 'document.querySelector("#dlg-estudo button[value=ligar]").click()');
  await esperar(nav, 'document.getElementById("btn-estudo").getAttribute("aria-pressed") === "true"');
  await mandar('/estudo off');
  assert.equal(await aperta('btn-estudo'), 'false');
  await mandar('/conselho vender bolo de pote na porta da escola, com entrega por bicicleta');
  await esperar(nav, 'document.getElementById("dlg-conselho").open');
  assert.equal(await js(nav, 'document.getElementById("conselho-ideia").value'), 'vender bolo de pote na porta da escola, com entrega por bicicleta');
  await fechar('dlg-conselho');
  await escrever('');

  // o aliado, sem sair da caixa; um que não existe diz isso
  await mandar('/aliado revisor');
  await esperar(nav, 'document.getElementById("status").textContent === \'Agora você conversa com o aliado "revisor".\'');
  await mandar('/aliado ninguem');
  assert.match(await ultimoAviso(), /^Não achei esse aliado/);
  await mandar('/aliado off');
  await esperar(nav, 'document.getElementById("status").textContent === "Agora você conversa com o agente geral."');

  // os do terminal e os de nome errado: a página diz, e o que a pessoa escreveu continua na caixa
  await mandar('/ciencia por que o céu é azul?');
  assert.equal(await ultimoAviso(), '/ciencia é um comando do chat do terminal (gemini-code chat). Nada foi mandado para a IA.');
  assert.equal(await caixa(), '/ciencia por que o céu é azul?');
  await mandar('/modelo');
  assert.equal(await ultimoAviso(), 'Comando desconhecido: /modelo. Você quis dizer: /modelos? Escreva só / para ver a lista. Nada foi mandado para a IA.');
  await mandar('/__proto__');
  assert.match(await ultimoAviso(), /^Comando desconhecido: \/__proto__\. Escreva só \//);
  assert.deepEqual(mandados, [], 'nada até aqui chamou a IA');

  // um caminho e um texto comprido que só começa parecido vão para a IA, inteiros
  await mandar('/etc/hosts o que é isto?');
  await esperar(nav, '!document.getElementById("app").dataset.ocupado && document.querySelectorAll(".msg-voce").length === 1');
  const comprido = `/model é o comando que troca o modelo, e eu queria entender melhor: ${'por quê? '.repeat(6)}`.trim();
  await mandar(comprido);
  await esperar(nav, '!document.getElementById("app").dataset.ocupado && document.querySelectorAll(".msg-voce").length === 2');
  assert.deepEqual(mandados, ['/etc/hosts o que é isto?', comprido]);

  // durante uma resposta (o Enter põe na fila): um comando espera na caixa, não na fila
  segurar = true;
  await mandar('oi');
  for (let i = 0; i < 100 && !soltar; i++) await new Promise((r) => setTimeout(r, 30));
  assert.ok(soltar, 'a resposta começou');
  await escrever('/nova');
  await js(nav, 'document.getElementById("btn-depois").click()');
  assert.equal(await ultimoAviso(), 'Espere a resposta terminar para usar /nova. Nada foi mandado para a IA.');
  assert.equal(await caixa(), '/nova');
  segurar = false;
  soltar();
  await esperar(nav, '!document.getElementById("app").dataset.ocupado');
  assert.equal(mandados.length, 3);

  // o Enter com o comando inteiro escrito vai na hora (com um pedaço, completa)
  const enter = () => js(nav, 'document.getElementById("texto").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))');
  await escrever('/no');
  await enter();
  assert.equal(await caixa(), '/nova');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce").length'), 3);
  await enter();
  await esperar(nav, 'document.querySelectorAll(".msg-voce").length === 0 && document.getElementById("status").textContent === "Conversa nova."');
  assert.equal(await caixa(), '');
  assert.equal(mandados.length, 3, 'a conversa nova não chamou a IA');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
