'use strict';
// v0.73.0: o botão Ultra e o "Continuar" no chat, e a página Chaves, num Chrome/Chromium de verdade (o agente é de
// mentira). O que precisa valer: o Ultra vai no pedido e fica lembrado na aba; depois de um erro com o que já foi feito
// guardado, o "Continuar" manda o texto fixo e some; a página Chaves esvazia os campos na hora, nunca mostra uma chave
// e guarda o app do Google colado. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-ultra-nav-'));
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
async function abrir(url) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR });
  await nav.abrir(url);
  return nav;
}
async function js(nav, expr) {
  const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
  return r.result ? r.result.value : undefined;
}
async function esperar(nav, expr, ms = 15000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* trocando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const clicar = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).click()`);
async function mandar(nav, texto) {
  await js(nav, `(() => { const t = document.getElementById('texto'); t.value = ${JSON.stringify(texto)}; document.getElementById('form').requestSubmit(); })()`);
  await esperar(nav, '!document.getElementById("app").dataset.ocupado && document.querySelectorAll(".msg-agente").length > 0');
}

test('chat no navegador: o Ultra vai no pedido (e fica lembrado); depois de um erro, o "Continuar" segue de onde parou', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const { AVISO_ERRO } = require('../src/agent');
  const pedidos = [];
  let falhar = true;
  const conversar = async (texto, o) => {
    pedidos.push({ texto, ultra: o.ultra === true });
    if (falhar && texto === 'faz a tarefa') {
      falhar = false;
      o.onFerramenta('read_file');
      const e = new Error('[Gemini] servidor indisponível (HTTP 503)');
      e.historicoParcial = [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: AVISO_ERRO }] }];
      throw e;
    }
    o.onText(`Feito: ${texto}`);
    return { texto: `Feito: ${texto}`, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: `Feito: ${texto}` }] }] };
  };
  const s = site.criarServidorSite({ conversar, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  await esperar(nav, 'document.getElementById("btn-ultra") && !document.getElementById("texto").disabled');
  assert.equal(await js(nav, 'document.getElementById("btn-ultra").getAttribute("aria-pressed")'), 'false');
  await clicar(nav, 'btn-ultra');
  assert.equal(await js(nav, 'document.getElementById("btn-ultra").getAttribute("aria-pressed")'), 'true');
  await mandar(nav, 'oi');
  assert.deepEqual(pedidos[0], { texto: 'oi', ultra: true });
  // recarregando, o Ultra continua ligado nesta aba
  await js(nav, 'window.__paginaAntiga = true; location.reload()');
  await esperar(nav, '!window.__paginaAntiga && document.getElementById("btn-ultra").getAttribute("aria-pressed") === "true"');
  await clicar(nav, 'btn-ultra');
  // o erro: aparece o "Continuar"; tocar manda o texto fixo, e o botão some
  await js(nav, `(() => { const t = document.getElementById('texto'); t.value = 'faz a tarefa'; document.getElementById('form').requestSubmit(); })()`);
  await esperar(nav, 'document.querySelector(".msg-continuar button") !== null');
  assert.equal(await js(nav, 'document.querySelector(".msg-continuar button").textContent'), 'Continuar de onde parou');
  assert.deepEqual(pedidos[1], { texto: 'faz a tarefa', ultra: false });
  await js(nav, 'document.querySelector(".msg-continuar button").click()');
  await esperar(nav, 'document.querySelector(".msg-continuar") === null && !document.getElementById("app").dataset.ocupado');
  await esperar(nav, '[...document.querySelectorAll(".msg-agente")].some((m) => m.textContent.includes("Feito: Continue de onde parou."))');
  assert.deepEqual(pedidos[2], { texto: 'Continue de onde parou.', ultra: false });
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('a página Chaves no navegador: o estado sem valor nenhum, os campos esvaziam na hora e o app do Google colado fica guardado', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const C = require('../src/google/conta');
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav', 'google.json'), fetchFn: async () => { throw new Error('sem rede'); } });
  const ID = '123456789012-abcdefgh12345678.apps.googleusercontent.com';
  const SEGREDO = 'GOCSPX-segredoQueNaoVolta_123';
  let chaveGuardada = '';
  const chaves = {
    estado: () => ({ configurada: Boolean(chaveGuardada), precisa: !chaveGuardada, protegida: false }),
    validar: async (k) => { if (k.endsWith('RUIM')) throw Object.assign(new Error('recusada'), { recusada: true }); return true; },
    salvar: (k) => { chaveGuardada = k; },
  };
  const s = site.criarServidorSite({ conversar: async () => ({ texto: '', historico: [] }), chaves, google: { conta }, ouvirNoAparelho: null });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chaves'));
  t.after(() => nav.fechar());
  await esperar(nav, '/Nenhuma chave guardada/.test(document.getElementById("gemini-estado").textContent)');
  assert.match(await js(nav, 'document.getElementById("google-estado").textContent'), /Nenhum app do Google guardado/);
  // a chave do Gemini: a recusada não fica; a boa fica, e nenhuma aparece na página
  const ruim = `AIza${'X'.repeat(31)}RUIM`;
  const boa = `AIza${'Ab1_-'.repeat(7)}`;
  await js(nav, `document.getElementById('gemini-chave').value = ${JSON.stringify(ruim)}; document.getElementById('form-gemini').requestSubmit()`);
  assert.equal(await js(nav, 'document.getElementById("gemini-chave").value'), '', 'o campo esvazia na hora');
  await esperar(nav, '/recusou/.test(document.getElementById("gemini-msg").textContent)');
  assert.equal(chaveGuardada, '');
  await js(nav, `document.getElementById('gemini-chave').value = ${JSON.stringify(boa)}; document.getElementById('form-gemini').requestSubmit()`);
  await esperar(nav, '/conferida e guardada/.test(document.getElementById("gemini-msg").textContent)');
  assert.equal(chaveGuardada, boa);
  await esperar(nav, '/Chave guardada ✓/.test(document.getElementById("gemini-estado").textContent)');
  // o app do Google colado
  const json = JSON.stringify({ installed: { client_id: ID, client_secret: SEGREDO, redirect_uris: ['http://localhost'] } });
  await js(nav, `document.getElementById('google-json').value = ${JSON.stringify(json)}; document.getElementById('form-google').requestSubmit()`);
  assert.equal(await js(nav, 'document.getElementById("google-json").value'), '', 'o que foi colado sai da tela na hora');
  await esperar(nav, '/app do Google guardado/.test(document.getElementById("google-msg").textContent)');
  await esperar(nav, '/App do Google guardado ✓. Falta conectar/.test(document.getElementById("google-estado").textContent)');
  assert.equal(conta.estado().configurado, true);
  assert.equal(await js(nav, `document.documentElement.outerHTML.includes(${JSON.stringify(SEGREDO)}) || document.documentElement.outerHTML.includes(${JSON.stringify(boa)})`), false, 'nenhuma chave na página');
  // o tipo errado: o motivo, e nada muda
  await js(nav, `document.getElementById('google-json').value = ${JSON.stringify(JSON.stringify({ web: { client_id: ID, client_secret: SEGREDO } }))}; document.getElementById('form-google').requestSubmit()`);
  await esperar(nav, '/Aplicativo da Web/.test(document.getElementById("google-msg").textContent)');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('a página Chaves no navegador: "Testar tudo" manda as caixas marcadas e mostra cada linha só como texto', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const vistos = [];
  let soltar = null;
  const testarTudo = async (opcoes) => {
    vistos.push(opcoes);
    await new Promise((r) => { soltar = r; });
    return [
      { estado: 'ok', nome: 'Internet', texto: 'funcionando' },
      { estado: 'falhou', nome: 'Chave do Gemini', texto: '<img src=x onerror="window.__xss=1">recusada', dica: 'confira em aistudio.google.com/apikey' },
      { estado: 'aviso', nome: 'Serviço de rotinas', texto: 'desligado' },
      { estado: 'pulado', nome: 'Notificação', texto: 'não testada' },
    ];
  };
  const s = site.criarServidorSite({ conversar: async () => ({ texto: '', historico: [] }), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, testarTudo });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chaves'));
  t.after(() => nav.fechar());
  await esperar(nav, '/Chave guardada/.test(document.getElementById("gemini-estado").textContent)');
  assert.equal(await js(nav, 'document.getElementById("testar-lista").hidden'), true, 'antes do teste, sem lista');
  await js(nav, `localStorage.setItem('gc-dia-cidade', 'Recife'); document.getElementById('testar-notificar').checked = true; document.getElementById('form-testar').requestSubmit()`);
  assert.equal(await js(nav, 'document.getElementById("testar").disabled'), true, 'um teste por vez também na página');
  assert.match(await js(nav, 'document.getElementById("testar-msg").textContent'), /Testando de verdade/);
  const fim = Date.now() + 10000;
  while (!soltar && Date.now() < fim) await new Promise((r) => setTimeout(r, 20));
  soltar();
  await esperar(nav, 'document.querySelectorAll("#testar-lista li").length === 4');
  assert.deepEqual(vistos.map((o) => [o.ultra, o.notificar, o.cidade]), [[false, true, 'Recife']], 'as caixas e a cidade do "Meu dia"');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#testar-lista li")].map((li) => [li.className, li.querySelector(".res-icone").textContent])'),
    [['res res-ok', '✓'], ['res res-falhou', '✗'], ['res res-aviso', '!'], ['res res-pulado', '–']]);
  assert.equal(await js(nav, 'document.querySelectorAll("#testar-lista img").length'), 0, 'o texto nunca vira HTML');
  assert.equal(await js(nav, 'window.__xss'), undefined);
  assert.match(await js(nav, 'document.querySelectorAll("#testar-lista li")[1].textContent'), /Chave do Gemini: <img src=x onerror="window.__xss=1">recusada→ confira em aistudio\.google\.com\/apikey/);
  assert.equal(await js(nav, 'document.getElementById("testar-msg").textContent'), 'Resumo: 1 funcionando, 1 com aviso, 1 com problema, 1 não testado.');
  assert.equal(await js(nav, 'document.getElementById("testar-msg").classList.contains("erro")'), true);
  assert.equal(await js(nav, 'document.getElementById("testar").disabled'), false);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
