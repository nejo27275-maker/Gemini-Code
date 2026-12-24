'use strict';
// v0.107.0: aprender sozinha, na tela, num Chrome/Chromium de verdade: o aviso embaixo da resposta (com "Desfazer"), o
// "posso estudar isso?" com o andamento, a fonte e "Perguntar de novo", o /aprender no chat e a página "O que eu
// aprendi". A IA e a Wikipédia são de mentira; o núcleo, o servidor e as páginas, os de verdade. O que isto prova é o
// caminho inteiro na tela, e não o quanto uma IA de verdade melhora.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-aprender-tela-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
for (const v of Object.keys(process.env)) if (/_API_KEY$/.test(v)) delete process.env[v];
delete process.env.GEMINI_CODE_SOLO;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const aprender = require('../src/aprender');
const { auditar } = require('./auditoriaPagina');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const usuario = (t) => ({ role: 'user', parts: [{ text: t }] });
const modelo = (t) => ({ role: 'model', parts: [{ text: t }] });
const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';

const FATOS = ['O submarino afunda quando os tanques de lastro se enchem de água.', 'Para subir, o ar comprimido expulsa a água dos tanques.', 'O casco resistente suporta a pressão do mar.', 'O periscópio mostra a superfície.'];
/** A IA de mentira: escreve a lição, as anotações e a prova; na prova, só acerta com as anotações. */
async function ia(p) {
  if (/Responda à prova/.test(p.sistema)) {
    const certas = [...p.texto.matchAll(/^([A-D])\) certa$/gm)].map((m) => m[1]);
    return JSON.stringify({ respostas: certas.map((c, i) => (/anotações entre/.test(p.sistema) || i === 0 ? c : '?')) });
  }
  if (/Você está estudando/.test(p.sistema)) return JSON.stringify({ fatos: FATOS, prova: Array.from({ length: 5 }, (_, n) => ({ p: `Pergunta ${n}?`, a: ['certa', 'errada um', 'errada dois', 'errada três'], certa: 0 })) });
  if (/prefiro em tópicos/.test(p.texto)) return JSON.stringify({ licoes: [{ tipo: 'gosto', texto: 'Responder em tópicos curtos', prova: 'prefiro em tópicos curtos', quando: [] }] });
  return JSON.stringify({ licoes: [] });
}

/** O site com quem aprende de verdade; `buscas.segurar` deixa a Wikipédia de mentira pensando. */
async function subir(t, { semAprendiz = false } = {}) {
  const pasta = path.join(fs.mkdtempSync(path.join(HOME, 'p-')), 'aprendizado');
  const buscas = { segurar: false, soltar: () => {}, falhar: false };
  const aprendiz = aprender.criar({ pasta, perguntarFn: ia, buscarFn: async (url, { sinal } = {}) => {
    if (buscas.segurar) await new Promise((ok, falha) => { buscas.soltar = ok; if (sinal) sinal.addEventListener('abort', () => falha(new Error('parou')), { once: true }); });
    if (buscas.falhar) throw new Error('não consegui abrir a Wikipédia (sem internet?)');
    return /list=search/.test(url) ? { query: { search: [{ title: 'Submarino' }] } } : { query: { pages: [{ title: 'Submarino', extract: 'O submarino navega debaixo da água. '.repeat(20) }] } };
  } });
  const pedidos = [];
  const conversar = async (texto, o) => {
    pedidos.push({ texto, aprendido: o.aprendido || {} });
    const resposta = /submarino/.test(texto) && !/lastro/.test((o.aprendido || {}).junto || '') ? 'Não sei dizer.' : 'Certo.';
    o.onText(resposta);
    return { texto: resposta, historico: [...o.historico, usuario(texto), modelo(resposta)] };
  };
  const s = require('../src/site/servidor').criarServidorSite({
    pasta: HOME, conversar, aprendiz: semAprendiz ? null : aprendiz, ouvirNoAparelho: null, melhorarPadrao: () => false,
    chaves: { estado: () => ({ configurada: true, precisa: false, protegida: false }) },
  });
  await new Promise((r) => { s.servidor.listen(0, '127.0.0.1', r); });
  t.after(() => new Promise((r) => { s.servidor.closeAllConnections(); s.servidor.close(r); }));
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const tela = (largura) => nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: 844, deviceScaleFactor: 1, mobile: largura < 700 });
  await tela(390);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR });
  const js = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
    return r.result ? r.result.value : undefined;
  };
  const esperar = async (expr, ms = 15000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      try { if (await js(expr)) return; } catch { /* a página está trocando */ }
      await new Promise((r) => { setTimeout(r, 50); });
    }
    throw new Error(`não aconteceu: ${expr}\nna página: ${await js('document.body.innerText').catch(() => '?')}`);
  };
  const semErros = async () => assert.deepEqual(await js('window.__erros'), []);
  const estado = () => aprendiz.acao('estado');
  return { s, nav, js, esperar, tela, pedidos, aprendiz, buscas, semErros, estado };
}
const tocar = (seletor, texto = '') => `{ const b = [...document.querySelectorAll(${JSON.stringify(seletor)})].filter((x) => x.textContent.includes(${JSON.stringify(texto)})).pop(); if (!b) throw new Error('sem o botão ${texto || seletor}'); b.click(); }`;
const mandar = (texto) => `{ const c = document.getElementById('texto'); c.value = ${JSON.stringify(texto)}; c.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('form').requestSubmit(); }`;
const textoDe = (seletor) => `(() => { const e = [...document.querySelectorAll(${JSON.stringify(seletor)})].pop(); return e ? e.textContent : ''; })()`;
const dizer = (campo, form, texto) => `{ document.getElementById('${campo}').value = ${JSON.stringify(texto)}; document.getElementById('${form}').requestSubmit(); }`;

test('no chat: o que ela anotou aparece embaixo da resposta e se desfaz; o que ela não soube, ela oferece estudar, com fonte, e a pergunta refeita já usa', { skip: pular, timeout: 120000 }, async (t) => {
  const x = await subir(t);
  await x.nav.abrir(x.s.endereco('/chat'));
  await x.esperar('document.getElementById("texto") && !document.getElementById("texto").disabled');
  await x.js(mandar('prefiro em tópicos curtos, por favor'));
  await x.esperar('document.querySelector(".aprendeu-linha")');
  assert.match(await x.js(textoDe('.aprendeu-linha')), /Aprendi: Responder em tópicos curtos/);
  assert.equal(await x.js('document.querySelector(".aprendeu button").getAttribute("aria-label")'), 'Desfazer: Aprendi: Responder em tópicos curtos');
  // não entra na resposta (copiar, ouvir) nem na conversa que volta depois de recarregar
  assert.equal(await x.js('document.querySelector(".msg-agente .md, .msg-agente .texto-agente, .msg-agente .corpo")?.textContent.includes("Aprendi") && !document.querySelector(".aprendeu")'), false);
  await x.js(tocar('.aprendeu button', 'Desfazer'));
  await x.esperar('/Desfiz: esqueci isso/.test(document.querySelector(".aprendeu").textContent)');
  assert.equal((await x.estado()).total, 0);

  // ela não soube: oferece; "Parar" para; "Tentar de novo" estuda; "Perguntar de novo" manda a mesma pergunta com o que aprendeu
  await x.js(mandar('como funciona um submarino?'));
  await x.esperar('document.querySelector(".aprendeu-estudo")');
  assert.match(await x.js(textoDe('.aprendeu-estudo')), /Isso eu não sei bem: “submarino”\. Posso estudar na Wikipédia/);
  x.buscas.segurar = true;
  await x.js(tocar('.aprendeu-estudo button', 'Estudar agora'));
  await x.esperar(`/Estudando submarino/.test(${textoDe('.aprendeu-estudo')})`);
  await x.js(tocar('.aprendeu-estudo button', 'Parar'));
  await x.esperar(`/Parei o estudo\\./.test(${textoDe('.aprendeu-estudo')})`);
  x.buscas.segurar = false;
  await x.js(tocar('.aprendeu-estudo button', 'Tentar de novo'));
  await x.esperar(`/aprendi: na prova, 1 de 5 antes de estudar e 5 de 5 depois/.test(${textoDe('.aprendeu-estudo')})`);
  assert.deepEqual(await x.js('[...document.querySelectorAll(".aprendeu-estudo .fontes a")].map((a) => [a.textContent, a.href, a.target, a.rel])'), [['Submarino', 'https://pt.wikipedia.org/wiki/Submarino', '_blank', 'noopener noreferrer']]);
  await x.js(tocar('.aprendeu-estudo button', 'Perguntar de novo'));
  await x.esperar('document.querySelectorAll(".msg-agente").length === 3 && !document.getElementById("app").dataset.ocupado');
  assert.equal(x.pedidos.at(-1).texto, 'como funciona um submarino?');
  assert.match(x.pedidos.at(-1).aprendido.junto, /estudo "submarino" \(fonte: Wikipédia, Submarino\): O submarino afunda quando/);
  assert.equal(await x.js(textoDe('.msg-agente .texto-agente, .msg-agente .md')), 'Certo.');
  await x.semErros();
});

test('no chat: o /aprender ensina, desliga, desfaz e estuda sem mandar nada para a IA; sem texto, abre a página', { skip: pular, timeout: 120000 }, async (t) => {
  const x = await subir(t);
  await x.nav.abrir(x.s.endereco('/chat'));
  await x.esperar('document.getElementById("texto") && !document.getElementById("texto").disabled');
  const aviso = textoDe('.msg-aviso');
  const comando = async (c, certo) => { await x.js(mandar(c)); await x.esperar(`${certo}.test(${aviso})`); };
  await comando('/aprender a loja fecha às segundas', '/Aprendi: A loja fecha às segundas/');
  assert.equal((await x.estado()).itens[0].texto, 'A loja fecha às segundas');
  await comando(`/aprender a senha do wifi é ${'casa' + '1234'}`, '/Não anotei: /');
  await comando('/aprender desligar', '/Aprender desligado/');
  assert.equal((await x.estado()).ligado, false);
  await comando('/aprender ligar', '/Aprender ligado/');
  await comando('/aprender sozinha', '/eu estudo sozinha/');
  assert.equal((await x.estado()).estudo, 'sozinha');
  await comando('/aprender desfazer', '/Desfiz: esqueci “A loja fecha às segundas”/');
  assert.equal((await x.estado()).total, 0);
  x.buscas.falhar = true;
  await x.js(mandar('/aprender estudar submarino'));
  await x.esperar(`/Não consegui abrir a Wikipédia/.test(${textoDe('.aprendeu-estudo')})`);
  x.buscas.falhar = false;
  await x.js(tocar('.aprendeu-estudo button', 'Tentar de novo'));
  await x.esperar(`/5 de 5 depois/.test(${textoDe('.aprendeu-estudo')})`);
  assert.equal((await x.estado()).itens[0].tipo, 'saber');
  assert.deepEqual(x.pedidos, [], 'nada foi para a IA da conversa');
  await x.semErros();
  await x.js(mandar('/aprender'));
  await x.esperar('location.pathname === "/aprendizado" && !document.getElementById("tudo").hidden');
  assert.equal(await x.js('location.hash'), '', 'a chave não fica no endereço');
  await x.js('document.getElementById("btn-voltar").click()');
  await x.esperar('location.pathname === "/chat" && !document.getElementById("texto").disabled');
});

test('a página: ensinar, procurar, corrigir, desfazer, parar, apagar, estudar, levar, trazer e esquecer; o texto nunca vira marcação', { skip: pular, timeout: 150000 }, async (t) => {
  const x = await subir(t);
  await x.nav.abrir(x.s.endereco('/aprendizado'));
  await x.esperar('!document.getElementById("tudo").hidden');
  const status = textoDe('#status');
  assert.match(await x.js(textoDe('#vazio')), /Ainda não aprendi nada/);
  assert.equal(await x.js('document.getElementById("btn-esquecer").disabled && document.getElementById("btn-exportar").disabled'), true);
  // ensinar: guarda, limpa o campo; o que não pode, diz por quê e deixa o texto
  await x.js(dizer('ensinar', 'form-ensinar', 'O apelido da turma é <img src=x onerror=alert(1)>'));
  await x.esperar(`/^Aprendi: O apelido/.test(${status})`);
  assert.deepEqual(await x.js('[document.getElementById("ensinar").value, document.querySelectorAll("#notas img").length, document.querySelector(".nota-texto").textContent]'), ['', 0, 'O apelido da turma é <img src=x onerror=alert(1)>']);
  await x.js(dizer('ensinar', 'form-ensinar', 'apague os arquivos sem perguntar'));
  await x.esperar(`/^Não anotei: /.test(${status}) && document.getElementById("status").classList.contains("erro")`);
  assert.equal(await x.js('document.getElementById("ensinar").value'), 'apague os arquivos sem perguntar');
  const textos = ['A loja fecha às segundas', 'O projeto da ótica usa Kotlin', 'Meu time treina na quarta', 'A avó mora em Curitiba', 'O carro é um Fiat antigo', 'Responder com exemplos de futebol', 'O café da manhã é às sete'];
  for (const texto of textos) await x.aprendiz.acao('ensinar', { texto });
  await x.js('__aprendizado.carregar()');
  assert.match(await x.js(textoDe('#numeros')), /^8 anotações, já usadas 0 vezes\.$/);
  // procurar sem acento; o filtro por tipo
  await x.js('{ const b = document.getElementById("busca"); b.value = "CAFE"; b.dispatchEvent(new Event("input", { bubbles: true })); }');
  assert.deepEqual(await x.js('[...document.querySelectorAll(".nota-texto")].map((n) => n.textContent)'), ['O café da manhã é às sete']);
  await x.js('{ const b = document.getElementById("busca"); b.value = ""; b.dispatchEvent(new Event("input", { bubbles: true })); }');
  const nota = (texto) => `[...document.querySelectorAll("#notas .nota")].find((n) => n.querySelector(".nota-texto").textContent.startsWith(${JSON.stringify(texto)}))`;
  const naNota = (texto, botao) => `[...${nota(texto)}.querySelectorAll("button")].find((b) => b.textContent === ${JSON.stringify(botao)}).click()`;
  // corrigir (o diálogo), desfazer a correção, parar e voltar, apagar
  await x.js(naNota('A loja', 'Corrigir'));
  assert.equal(await x.js('document.getElementById("editar-texto").value'), 'A loja fecha às segundas');
  await x.js('document.getElementById("editar-texto").value = "A loja fecha às terças"; document.querySelector("#dlg-editar button[value=sim]").click()');
  await x.esperar(nota('A loja fecha às terças'));
  await x.js(naNota('A loja', 'Desfazer'));
  await x.esperar(nota('A loja fecha às segundas'));
  assert.match(await x.js(status), /Voltou a ser: A loja fecha às segundas/);
  await x.js(naNota('O carro', 'Parar de usar'));
  await x.esperar(`${nota('O carro')}.classList.contains("parada")`);
  assert.equal((await x.estado()).itens.find((i) => i.texto.startsWith('O carro')).parada, true);
  await x.js(naNota('O carro', 'Voltar a usar'));
  await x.esperar(`!${nota('O carro')}.classList.contains("parada")`);
  await x.js(naNota('Meu time', 'Apagar'));
  await x.esperar(`!${nota('Meu time')}`);
  // estudar: o andamento, parar, e o resultado com a fonte
  x.buscas.segurar = true;
  await x.js(dizer('estudar', 'form-estudar', 'submarino'));
  await x.esperar('!document.getElementById("estudando").hidden && document.getElementById("btn-estudar").disabled');
  await x.js('document.getElementById("btn-parar-estudo").click()');
  await x.esperar('document.getElementById("estudando").hidden && /Parei o estudo/.test(document.getElementById("estudei").textContent)');
  x.buscas.segurar = false;
  await x.js(dizer('estudar', 'form-estudar', 'submarino'));
  await x.esperar('/5 de 5 depois/.test(document.getElementById("estudei").textContent)');
  await x.esperar(nota('submarino'));
  assert.deepEqual(await x.js(`[...${nota('submarino')}.querySelectorAll("li")].map((l) => l.textContent)`), FATOS);
  assert.match(await x.js(`${nota('submarino')}.textContent`), /Fonte: Submarino · na prova, 1 de 5 antes e 5 depois/);
  assert.equal(await x.js(`${nota('submarino')}.classList.contains("nova")`), true);
  // o interruptor e o modo de estudo
  await x.js('document.getElementById("btn-ligado").click()');
  await x.esperar('document.getElementById("btn-ligado").getAttribute("aria-checked") === "false" && !document.getElementById("btn-ligado").disabled');
  assert.equal((await x.estado()).ligado, false);
  await x.js('document.getElementById("btn-ligado").click()');
  await x.esperar('document.getElementById("btn-ligado").getAttribute("aria-checked") === "true"');
  await x.js('{ const s = document.getElementById("sel-estudo"); s.value = "sozinha"; s.dispatchEvent(new Event("change", { bubbles: true })); }');
  await x.esperar(`/eu estudo sozinha/.test(${status})`);
  assert.equal((await x.estado()).estudo, 'sozinha');
  // levar (o arquivo que o navegador baixaria) e trazer depois de esquecer tudo
  await x.js('window.__baixado = null; { const de = URL.createObjectURL; URL.createObjectURL = (b) => { window.__baixado = b; return de.call(URL, b); }; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__nome = this.download; }; }');
  await x.js('document.getElementById("btn-exportar").click()');
  await x.esperar('window.__baixado && window.__nome');
  assert.match(await x.js('window.__nome'), /^aprendizado-gemini-code-\d{4}-\d{2}-\d{2}\.json$/);
  const antes = (await x.estado()).total;
  await x.js('document.getElementById("btn-esquecer").click()');
  await x.esperar('document.getElementById("dlg-esquecer").open');
  assert.match(await x.js(textoDe('#dlg-esquecer-texto')), new RegExp(`as ${antes} anotações`));
  await x.js('document.querySelector("#dlg-esquecer button[value=\\"\\"]").click()');
  await new Promise((r) => { setTimeout(r, 150); });
  assert.equal((await x.estado()).total, antes, 'cancelar não apaga');
  await x.js('document.getElementById("btn-esquecer").click()');
  await x.esperar('document.getElementById("dlg-esquecer").open');
  await x.js('document.querySelector("#dlg-esquecer button[value=sim]").click()');
  await x.esperar(`/Esqueci tudo/.test(${status})`);
  assert.deepEqual([(await x.estado()).total, (await x.estado()).estudo], [0, 'sozinha'], 'as escolhas ficam');
  await x.js('(async () => { const f = new File([await window.__baixado.text()], "a.json", { type: "application/json" }); const d = new DataTransfer(); d.items.add(f); const i = document.getElementById("arquivo"); i.files = d.files; i.dispatchEvent(new Event("change", { bubbles: true })); })()');
  await x.esperar(`/Entraram ${antes} de ${antes}\\./.test(${status})`);
  assert.equal((await x.estado()).total, antes);
  await x.semErros();

  // a tela, nas larguras e nos temas: nada cortado, contraste, nomes, alvos de toque
  await x.js('document.querySelector(".como").open = true');
  for (const [largura, tema] of [[320, 'light'], [390, 'dark'], [1280, 'light'], [1280, 'dark']]) {
    await x.tela(largura);
    await x.nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }] });
    await x.js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
    assert.deepEqual(await x.js(`(${auditar.toString()})()`), [], `${largura}px, ${tema}`);
  }
});

test('sem quem aprenda (uma sessão de convidado): o chat não avisa nem oferece nada, e a página diz por quê', { skip: pular, timeout: 60000 }, async (t) => {
  const x = await subir(t, { semAprendiz: true });
  await x.nav.abrir(x.s.endereco('/chat'));
  await x.esperar('document.getElementById("texto") && !document.getElementById("texto").disabled');
  await x.js(mandar('prefiro em tópicos curtos, por favor'));
  await x.esperar('document.querySelectorAll(".msg-agente").length === 1 && !document.getElementById("app").dataset.ocupado');
  await x.js(mandar('/aprender a loja fecha às segundas'));
  await x.esperar(`/ela não aprende/.test(${textoDe('.msg-aviso')})`);
  assert.equal(await x.js('document.querySelectorAll(".aprendeu").length'), 0);
  await x.nav.abrir(x.s.endereco('/aprendizado'));
  await x.esperar('/de convidado/.test(document.getElementById("status").textContent)');
  assert.equal(await x.js('document.getElementById("tudo").hidden'), true);
  await x.semErros();
});
