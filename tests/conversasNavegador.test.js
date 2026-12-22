'use strict';
// v0.65.0: as conversas guardadas e os plugins num Chrome/Chromium de verdade: a lista do lado (agrupada por dia),
// mandar e a conversa aparecer, nova, abrir uma antiga e ver as falas dela, renomear, fixar, exportar, apagar a aberta,
// buscar, o celular (a lista desliza por cima) e a página de plugins (ligar, o sensível pergunta, conversar com um
// aliado). Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-conversas-nav-'));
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
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason))); '
  + 'window.confirm = () => true; window.__baixados = []; const _c = URL.createObjectURL; URL.createObjectURL = (b) => { window.__baixados.push(b); return _c.call(URL, b); }; '
  + 'window.__pedidos = []; const _f = window.fetch; window.fetch = function (u, o) { window.__pedidos.push(String((u && u.url) || u)); return _f.call(this, u, o); };';
async function abrir(url, { largura = 1280, altura = 860, celular = false } = {}) {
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
async function esperar(nav, expr, ms = 15000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* trocando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const clicar = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).click()`);
const titulos = (nav) => js(nav, '[...document.querySelectorAll(".item-conversa .abrir-conversa")].map((b) => b.firstChild.textContent)');
const grupos = (nav) => js(nav, '[...document.querySelectorAll(".grupo-conversas")].map((g) => g.textContent)');
async function mandar(nav, texto) {
  const antes = await js(nav, 'document.querySelectorAll(".msg-agente").length');
  await js(nav, `(() => { const t = document.getElementById('texto'); t.value = ${JSON.stringify(texto)}; document.getElementById('form').requestSubmit(); })()`);
  await esperar(nav, `document.querySelectorAll(".msg-agente").length > ${antes} && !document.getElementById("app").dataset.ocupado`);
}

test('conversas no navegador: a lista do lado, nova, abrir uma antiga, renomear, fixar, exportar, apagar, buscar e o celular', { skip: pular, timeout: 240000 }, async (t) => {
  const site = require('../src/site/servidor');
  const C = require('../src/conversas');
  const store = C.criarStore();
  // uma conversa de anteontem, já guardada
  const velha = C.criarStore({ agora: () => new Date(Date.now() - 2 * 86400000) }).salvar(null, {
    historico: [{ role: 'user', parts: [{ text: 'Como funciona a fotossíntese?' }] }, { role: 'model', parts: [{ text: 'A planta usa a **luz** do sol.' }] }], titulo: 'Como funciona a fotossíntese?',
  });
  const s = site.criarServidorSite({
    conversas: store, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto, o) => { const r = `Você disse: ${texto}`; o.onText(r); return { texto: r, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: r }] }] }; },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());

  // a lista aparece do lado (no computador), com a antiga
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 1');
  assert.equal(await js(nav, 'getComputedStyle(document.getElementById("lateral")).display'), 'flex');
  assert.deepEqual(await grupos(nav), ['Últimos 7 dias']);
  // mandar: a conversa nova aparece em "Hoje", marcada como a aberta, e o título da aba muda
  await mandar(nav, 'Me ajude a organizar as contas');
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 2');
  assert.deepEqual(await grupos(nav), ['Hoje', 'Últimos 7 dias']);
  assert.equal(await js(nav, 'document.querySelector(".item-conversa.atual .abrir-conversa").firstChild.textContent'), 'Me ajude a organizar as contas');
  await esperar(nav, 'document.title === "Me ajude a organizar as contas — Gemini Code"');
  // nova conversa (pela lista): a tela limpa e nada fica marcado
  await clicar(nav, 'btn-nova-lateral');
  await esperar(nav, 'document.querySelectorAll("#mensagens li").length === 0 && !document.querySelector(".item-conversa.atual")');
  await mandar(nav, 'Plano de estudos para o ENEM');
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 3');
  // abrir a antiga: as falas dela voltam (com o Markdown)
  await js(nav, `[...document.querySelectorAll(".abrir-conversa")].find((b) => b.textContent.includes("fotossíntese")).click()`);
  await esperar(nav, 'document.title.startsWith("Como funciona a fotossíntese?")');
  await esperar(nav, '[...document.querySelectorAll(".msg-agente")].some((m) => m.querySelector("strong") && m.querySelector("strong").textContent === "luz")');
  assert.equal(await js(nav, 'document.querySelector(".msg-voce .balao").textContent'), 'Como funciona a fotossíntese?');
  // continuar a antiga: ela sobe para "Hoje"
  await mandar(nav, 'E à noite?');
  await esperar(nav, `(${JSON.stringify(await titulos(nav))}, true) && document.querySelector(".item-conversa .abrir-conversa").firstChild.textContent === "Como funciona a fotossíntese?"`);
  assert.equal(store.abrir(velha.id).historico.length, 4);

  // o menu: renomear, fixar, exportar
  const menu = async (titulo) => {
    await js(nav, `[...document.querySelectorAll(".item-conversa")].find((i) => i.querySelector(".abrir-conversa").firstChild.textContent === ${JSON.stringify(titulo)}).querySelector(".menu-conversa").click()`);
    await esperar(nav, 'document.getElementById("dlg-conversa").open');
  };
  await menu('Plano de estudos para o ENEM');
  await js(nav, `(() => { document.getElementById('conversa-nome').value = 'ENEM 2027'; document.querySelector('#dlg-conversa button[value="renomear"]').click(); })()`);
  await esperar(nav, `[...document.querySelectorAll(".abrir-conversa")].some((b) => b.firstChild.textContent === "ENEM 2027")`);
  await menu('ENEM 2027');
  await js(nav, 'document.querySelector(\'#dlg-conversa button[value="fixar"]\').click()');
  await esperar(nav, 'document.querySelector(".grupo-conversas").textContent === "Fixadas"');
  assert.equal(await js(nav, 'document.querySelector(".item-conversa .abrir-conversa").firstChild.textContent'), 'ENEM 2027');
  await menu('ENEM 2027');
  await js(nav, 'document.querySelector(\'#dlg-conversa button[value="exportar"]\').click()');
  await esperar(nav, 'window.__baixados.length === 1');
  assert.match(await js(nav, 'window.__baixados[0].text()'), /^# ENEM 2027\n[\s\S]*## Você\n\nPlano de estudos para o ENEM/);
  // toques rápidos: renomear uma e já abrir o menu de outra, antes de o "close" do Chrome chegar. O nome digitado vai
  // para a primeira (antes, o "close" atrasado caía no menu da segunda e o nome novo se perdia)
  await js(nav, `(() => {
    const item = (t) => [...document.querySelectorAll(".item-conversa")].find((i) => i.querySelector(".abrir-conversa").firstChild.textContent === t);
    item('Me ajude a organizar as contas').querySelector('.menu-conversa').click();
    document.getElementById('conversa-nome').value = 'Minhas contas';
    document.querySelector('#dlg-conversa button[value="renomear"]').click();
    item('ENEM 2027').querySelector('.menu-conversa').click();
  })()`);
  assert.equal(await js(nav, 'document.getElementById("dlg-conversa").open && document.getElementById("conversa-nome").value'), 'ENEM 2027');
  await js(nav, 'new Promise((r) => setTimeout(r, 50))'); // o "close" atrasado chega aqui
  assert.equal(await js(nav, 'document.getElementById("dlg-conversa").open'), true, 'o menu da segunda continua aberto');
  await js(nav, 'document.querySelector(\'#dlg-conversa button[value=""]\').click()');
  await esperar(nav, `[...document.querySelectorAll(".abrir-conversa")].some((b) => b.firstChild.textContent === "Minhas contas")`);
  assert.deepEqual((await titulos(nav)).sort(), ['Como funciona a fotossíntese?', 'ENEM 2027', 'Minhas contas']);

  // buscar
  await js(nav, `(() => { const b = document.getElementById('busca-conversas'); b.value = 'CONTAS'; b.dispatchEvent(new Event('input')); })()`);
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 1');
  await js(nav, `(() => { const b = document.getElementById('busca-conversas'); b.value = 'pizza'; b.dispatchEvent(new Event('input')); })()`);
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 0 && document.getElementById("lista-conversas").textContent.includes("Nenhuma conversa com isso")');
  await js(nav, `(() => { const b = document.getElementById('busca-conversas'); b.value = ''; b.dispatchEvent(new Event('input')); })()`);
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 3');

  // apagar a aberta (a da fotossíntese): a tela vira nova
  await menu('Como funciona a fotossíntese?');
  await js(nav, 'document.querySelector(\'#dlg-conversa button[value="apagar"]\').click()');
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 2 && document.querySelectorAll("#mensagens li").length === 0');
  assert.equal(await js(nav, 'document.title'), 'Gemini Code — chat');
  assert.throws(() => store.abrir(velha.id), /não existe/);
  assert.deepEqual(await js(nav, 'window.__erros'), []);

  // no celular: a lista fica escondida; o botão do topo abre por cima e tocar numa conversa fecha
  const cel = await abrir(s.endereco('/chat'), { largura: 390, altura: 800, celular: true });
  t.after(() => cel.fechar());
  await esperar(cel, 'document.querySelectorAll(".item-conversa").length === 2');
  const fora = await js(cel, 'document.getElementById("lateral").getBoundingClientRect().right');
  assert.ok(fora <= 1, `escondida (right=${fora})`);
  await clicar(cel, 'btn-conversas');
  await esperar(cel, 'document.getElementById("lateral").getBoundingClientRect().left >= 0 && !document.getElementById("fundo-lateral").hidden');
  assert.ok(await js(cel, 'document.documentElement.scrollWidth <= innerWidth'), 'sem rolagem para o lado');
  await js(cel, `[...document.querySelectorAll(".abrir-conversa")].find((b) => b.textContent.includes("contas")).click()`);
  await esperar(cel, 'document.getElementById("fundo-lateral").hidden && document.title.includes("contas")');
  // o topo cabe: o botão da lista não fica por baixo de nada (depois que a lista termina de deslizar para fora)
  await esperar(cel, 'document.getElementById("lateral").getBoundingClientRect().right <= 1');
  assert.ok(await js(cel, '(() => { const b = document.getElementById("btn-conversas").getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest("#btn-conversas") !== null; })()'));
  assert.deepEqual(await js(cel, 'window.__erros'), []);
});

test('plugins no navegador: ligar, o sensível pergunta (cancelar não liga), conversar com um aliado e voltar ao chat', { skip: pular, timeout: 180000 }, async (t) => {
  const site = require('../src/site/servidor');
  const config = require('../src/config');
  const abertos = [];
  const aliados = {
    listar: () => [{ nome: 'treinador', descricao: 'Treinos de futebol por idade' }],
    abrir: (nome) => { abertos.push(nome); return { nome, conversar: async () => ({ texto: '', historico: [] }), sugestoes: [] }; },
  };
  const s = site.criarServidorSite({
    aliados, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  // o link da lista leva aos plugins com a chave
  await esperar(nav, 'document.getElementById("link-plugins")');
  await clicar(nav, 'link-plugins');
  await esperar(nav, 'location.pathname === "/plugins" && document.querySelectorAll(".plugin").length > 10');
  const chave = (id) => `document.querySelector('.plugin[data-id="${id}"] .chave')`;
  assert.equal(await js(nav, `${chave('xadrez')}.getAttribute("aria-checked")`), 'false');
  await js(nav, `${chave('xadrez')}.click()`);
  await esperar(nav, `${chave('xadrez')}.getAttribute("aria-checked") === "true"`);
  assert.deepEqual(config.loadConfig().ferramentasExtras, ['xadrez']);
  // a câmera: o aviso; cancelar não liga, ligar liga
  await js(nav, `${chave('camera')}.click()`);
  await esperar(nav, 'document.getElementById("dlg-sensivel").open');
  assert.match(await js(nav, 'document.getElementById("dlg-sensivel-texto").textContent'), /Cada foto ou gravação pergunta antes/);
  await js(nav, 'document.querySelector(\'#dlg-sensivel button[value="nao"]\').click()');
  await esperar(nav, '!document.getElementById("dlg-sensivel").open');
  assert.equal(await js(nav, `${chave('camera')}.getAttribute("aria-checked")`), 'false');
  assert.deepEqual(config.loadConfig().ferramentasExtras, ['xadrez']);
  await js(nav, `${chave('camera')}.click()`);
  await esperar(nav, 'document.getElementById("dlg-sensivel").open');
  await js(nav, 'document.querySelector(\'#dlg-sensivel button[value="sim"]\').click()');
  await esperar(nav, `${chave('camera')}.getAttribute("aria-checked") === "true"`);
  assert.deepEqual(config.loadConfig().ferramentasExtras, ['xadrez', 'camera', 'camera_ip']);
  // desligar os dois
  await js(nav, `${chave('xadrez')}.click()`);
  await esperar(nav, `${chave('xadrez')}.getAttribute("aria-checked") === "false"`);
  await js(nav, `${chave('camera')}.click()`);
  await esperar(nav, `${chave('camera')}.getAttribute("aria-checked") === "false"`);
  assert.deepEqual(config.loadConfig().ferramentasExtras, []);
  // toques rápidos (o "close" do Chrome chega numa tarefa depois do clique). Cancelar e tocar de novo na hora: a
  // pergunta nova não pode se responder sozinha com o "close" atrasado (antes, o "Ligar" da pessoa se perdia)
  const ligacoes = () => js(nav, 'window.__pedidos.filter((u) => u.endsWith("/api/plugins/ligar")).length');
  let antes = await ligacoes();
  await js(nav, `(() => { ${chave('camera')}.click(); document.querySelector('#dlg-sensivel button[value="nao"]').click(); ${chave('camera')}.click(); })()`);
  await js(nav, 'new Promise((r) => setTimeout(r, 50))'); // o "close" atrasado chega aqui
  assert.equal(await js(nav, 'document.getElementById("dlg-sensivel").open'), true, 'a pergunta nova continua esperando');
  await js(nav, 'document.querySelector(\'#dlg-sensivel button[value="sim"]\').click()');
  await esperar(nav, `${chave('camera')}.getAttribute("aria-checked") === "true"`);
  assert.equal(await ligacoes() - antes, 1);
  await js(nav, `${chave('camera')}.click()`);
  await esperar(nav, `${chave('camera')}.getAttribute("aria-checked") === "false"`);
  // ...e um "Cancelar" seguido de um "Ligar" na mesma hora: só o "Ligar" conta (antes, o "Cancelar" também ligava)
  antes = await ligacoes();
  await js(nav, `(() => { ${chave('camera')}.click(); document.querySelector('#dlg-sensivel button[value="nao"]').click(); ${chave('camera')}.click(); document.querySelector('#dlg-sensivel button[value="sim"]').click(); })()`);
  await esperar(nav, `${chave('camera')}.getAttribute("aria-checked") === "true"`);
  await js(nav, 'new Promise((r) => setTimeout(r, 300))');
  assert.equal(await ligacoes() - antes, 1, 'um pedido só');
  await js(nav, `${chave('camera')}.click()`);
  await esperar(nav, `${chave('camera')}.getAttribute("aria-checked") === "false"`);
  assert.deepEqual(config.loadConfig().ferramentasExtras, []);
  // conversar com o aliado: volta ao chat com ele
  await js(nav, '[...document.querySelectorAll(".aliado .botao")].find((b) => b.textContent === "Conversar").click()');
  await esperar(nav, 'location.pathname === "/chat" && document.getElementById("sel-aliado").value === "treinador"');
  assert.deepEqual(abertos, ['treinador']);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('figurinhas e reações no navegador: a figurinha vira desenho, a grade põe na caixa, a reação fica guardada', { skip: pular, timeout: 240000 }, async (t) => {
  const site = require('../src/site/servidor');
  const C = require('../src/conversas');
  const B = require('../src/site/publico/bichinho-nucleo');
  const store = C.criarStore();
  const pedidos = [];
  const s = site.criarServidorSite({
    conversas: store, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto, o) => {
      pedidos.push({ texto, instrucao: o.instrucaoExtra || '' });
      // a resposta volta com a figurinha que a pessoa pediu no texto (e uma marca inventada, que não desenha)
      const r = texto.includes('código')
        ? 'Olha:\n\n```js\nconst x = "[figurinha:oi]";\n```\n\nPronto.'
        : `Boa! [figurinha:parabens] [figurinha:naoexiste]`;
      o.onText(r);
      return { texto: r, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: r }] }] };
    },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  await esperar(nav, 'document.getElementById("btn-figurinhas") && !document.getElementById("btn-figurinhas").hidden');

  // a resposta com [figurinha:parabens]: vira desenho, com nome para quem não enxerga; a marca inventada fica escrita
  await mandar(nav, 'Terminei o trabalho!');
  await esperar(nav, 'document.querySelector(".msg-agente .figurinha")');
  const fig = 'document.querySelector(".msg-agente .figurinha")';
  assert.equal(await js(nav, `${fig}.getAttribute("role")`), 'img');
  assert.equal(await js(nav, `${fig}.getAttribute("aria-label")`), `Figurinha: ${B.FIGURINHAS.parabens.nome}`);
  assert.equal(await js(nav, `${fig}.querySelector("svg").getAttribute("class")`), `tuim-svg cor-${B.FIGURINHAS.parabens.cor} paleta-${B.FIGURINHAS.parabens.paleta}`);
  assert.ok(await js(nav, `${fig}.querySelector("svg").getBoundingClientRect().width > 20`), 'o desenho aparece de verdade');
  assert.ok(await js(nav, 'document.querySelector(".msg-agente .conteudo").textContent.includes("[figurinha:naoexiste]")'), 'id que não existe fica escrito');
  assert.ok(!(await js(nav, 'document.querySelector(".msg-agente .conteudo").textContent.includes("[figurinha:parabens]")')));
  // a IA só recebe a instrução das figurinhas porque esta página sabe desenhar
  assert.ok(pedidos[0].instrucao.includes('[figurinha:id]'), pedidos[0].instrucao);
  // dentro de código a marca não vira desenho (o código vai como está)
  await mandar(nav, 'me mostra o código');
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 2');
  assert.ok(await js(nav, '[...document.querySelectorAll(".msg-agente code")].some((c) => c.textContent.includes("[figurinha:oi]"))'));
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-agente:last-child .figurinha").length'), 0);

  // a grade: escolher uma põe a marca na caixa de mensagem (não manda sozinha)
  await clicar(nav, 'btn-figurinhas');
  await esperar(nav, 'document.getElementById("dlg-figurinhas").open');
  assert.equal(await js(nav, 'document.querySelectorAll("#figurinhas-grade .fig-item").length'), Object.keys(B.FIGURINHAS).length);
  assert.ok(await js(nav, 'document.querySelectorAll("#figurinhas-grade .fig-item svg").length === document.querySelectorAll("#figurinhas-grade .fig-item").length'), 'cada uma desenhada');
  await js(nav, 'document.querySelector(\'#figurinhas-grade .fig-item[value="oi"]\').click()');
  // o Chrome dispara o close do <dialog> numa tarefa depois, e a caixa só é escrita quando o abrirDialogo resolve
  await esperar(nav, '!document.getElementById("dlg-figurinhas").open && document.getElementById("texto").value !== ""');
  assert.equal(await js(nav, 'document.getElementById("texto").value'), '[figurinha:oi]');
  // mandada pela pessoa: o balão vira só o desenho
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await esperar(nav, '[...document.querySelectorAll(".msg-voce")].pop().querySelector(".balao.so-figurinha")');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce .balao.so-figurinha .figurinha").length'), 1);
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-agente").length'), 3);

  // a reação numa resposta: escolher, aparecer embaixo e ficar guardada neste navegador
  await js(nav, 'document.querySelector(".msg-agente .acao-reagir").click()');
  await esperar(nav, 'document.getElementById("dlg-reacao").open');
  const primeira = Object.keys(B.REACOES)[0];
  await js(nav, `document.querySelector('#reacoes-grade .reacao-item[value="${primeira}"]').click()`);
  await esperar(nav, 'document.querySelector(".msg-agente .reacao")');
  assert.equal(await js(nav, 'document.querySelector(".msg-agente .reacao .reacao-emoji").textContent'), B.REACOES[primeira].emoji);
  assert.equal(await js(nav, 'document.querySelector(".msg-agente .reacao").getAttribute("aria-label")'), `Tirar a reação ${B.REACOES[primeira].nome}`);
  const guardado = await js(nav, 'localStorage.getItem("gemini-code-reacoes")');
  // v0.99.0: guardada pela chave da resposta (do conteúdo dela), não pela posição do balão
  const chave1 = await js(nav, 'document.querySelector(".msg-agente").dataset.resposta');
  assert.match(chave1, require('../src/site/publico/conversas-nucleo').CHAVE_RESPOSTA_OK);
  assert.deepEqual(Object.values(JSON.parse(guardado))[0], { [chave1]: primeira }, guardado);
  // sair para outra conversa e voltar: a reação volta na mesma resposta
  await clicar(nav, 'btn-nova-lateral');
  await esperar(nav, 'document.querySelectorAll("#mensagens li").length === 0');
  await js(nav, '[...document.querySelectorAll(".abrir-conversa")].find((b) => b.textContent.includes("Terminei")).click()');
  await esperar(nav, 'document.querySelector(".msg-agente .reacao")');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-agente .reacao").length'), 1);
  assert.equal(await js(nav, 'document.querySelector(".msg-agente.msg-agente .reacao .reacao-emoji").textContent'), B.REACOES[primeira].emoji);
  assert.equal(await js(nav, 'document.querySelector(".msg-agente .reacao").closest(".msg-agente").dataset.resposta'), chave1);
  // as figurinhas da resposta guardada também voltam desenhadas
  assert.ok(await js(nav, 'document.querySelectorAll(".msg-agente .figurinha").length >= 1'));
  // tocar na reação tira ela (e sai do armazenamento)
  await js(nav, 'document.querySelector(".msg-agente .reacao").click()');
  await esperar(nav, '!document.querySelector(".msg-agente .reacao")');
  assert.equal(await js(nav, 'localStorage.getItem("gemini-code-reacoes")'), '{}');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('reações no navegador (v0.99.0): uma pergunta de permissão divide a resposta em dois balões, e a reação volta na resposta certa ao reabrir', { skip: pular, timeout: 240000 }, async (t) => {
  // o achado da revisão: guardada pela ordem do balão, a reação no segundo pedaço ia, ao reabrir (a resposta vira um
  // balão só), para a resposta seguinte
  const site = require('../src/site/servidor');
  const C = require('../src/conversas');
  const B = require('../src/site/publico/bichinho-nucleo');
  const prompt = require('../src/ui/prompt');
  const store = C.criarStore();
  const s = site.criarServidorSite({
    conversas: store, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, melhorarPadrao: () => false,
    conversar: async (texto, o) => {
      const fala = { role: 'user', parts: [{ text: texto }] };
      if (texto !== 'apaga o rascunho') {
        const r = `Resposta a ${texto}.`;
        o.onText(r);
        return { texto: r, historico: [...o.historico, fala, { role: 'model', parts: [{ text: r }] }] };
      }
      o.onText('Vou apagar o rascunho.');
      await prompt.ask('O agente quer apagar rascunho.txt. Permitir? (s/n) ');
      o.onText('Apaguei.');
      return {
        texto: 'Apaguei.',
        historico: [...o.historico, fala,
          { role: 'model', parts: [{ text: 'Vou apagar o rascunho.' }, { functionCall: { name: 'run_shell', args: { command: 'rm rascunho.txt' } } }] },
          { role: 'user', parts: [{ functionResponse: { name: 'run_shell', response: { result: 'ok' } } }] },
          { role: 'model', parts: [{ text: 'Apaguei.' }] }],
      };
    },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  await esperar(nav, 'document.getElementById("btn-figurinhas") && !document.getElementById("btn-figurinhas").hidden');
  const reagirEm = async (indice, reacao) => {
    await js(nav, `document.querySelectorAll(".msg-agente")[${indice}].querySelector(".acao-reagir").click()`);
    await esperar(nav, 'document.getElementById("dlg-reacao").open');
    await js(nav, `document.querySelector('#reacoes-grade .reacao-item[value="${reacao}"]').click()`);
    await esperar(nav, `document.querySelectorAll(".msg-agente")[${indice}].querySelector(".reacao")`);
  };
  const [r1, r2] = Object.keys(B.REACOES);

  await mandar(nav, 'primeira');
  // a resposta que pede permissão no meio: dois balões dela, com o cartão entre eles
  await js(nav, '(() => { const t = document.getElementById("texto"); t.value = "apaga o rascunho"; document.getElementById("form").requestSubmit(); })()');
  await esperar(nav, 'document.querySelector(".msg-pergunta .botao-primario")');
  await js(nav, 'document.querySelector(".msg-pergunta .botao-primario").click()');
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 3 && !document.getElementById("app").dataset.ocupado');
  const chaves = await js(nav, '[...document.querySelectorAll(".msg-agente")].map((li) => li.dataset.resposta)');
  assert.equal(chaves[1], chaves[2], 'os dois balões são a mesma resposta');
  assert.notEqual(chaves[0], chaves[1]);
  await mandar(nav, 'depois');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-agente").length'), 4);

  // reagir no segundo pedaço da resposta dividida, e na primeira resposta
  await reagirEm(2, r1);
  await reagirEm(0, r2);
  // reagir no primeiro pedaço tira do segundo (uma reação por resposta)
  await reagirEm(1, r2);
  assert.equal(await js(nav, 'Boolean(document.querySelectorAll(".msg-agente")[2].querySelector(".reacao"))'), false);
  await reagirEm(2, r1);
  assert.equal(await js(nav, 'Boolean(document.querySelectorAll(".msg-agente")[1].querySelector(".reacao"))'), false);
  const guardadas = Object.values(JSON.parse(await js(nav, 'localStorage.getItem("gemini-code-reacoes")')))[0];
  assert.deepEqual(guardadas, { [chaves[0]]: r2, [chaves[2]]: r1 });

  // reabrir: a resposta dividida vira um balão só, com a reação dela; a resposta seguinte fica sem nenhuma
  await clicar(nav, 'btn-nova-lateral');
  await esperar(nav, 'document.querySelectorAll("#mensagens li").length === 0');
  await js(nav, '[...document.querySelectorAll(".abrir-conversa")].find((b) => b.textContent.includes("primeira")).click()');
  await esperar(nav, 'document.querySelectorAll(".msg-agente").length === 3 && document.querySelectorAll(".msg-agente .reacao").length === 2');
  const depois = await js(nav, '[...document.querySelectorAll(".msg-agente")].map((li) => [li.querySelector(".conteudo").textContent, li.querySelector(".reacao .reacao-emoji") ? li.querySelector(".reacao .reacao-emoji").textContent : ""])');
  assert.deepEqual(depois, [
    ['Resposta a primeira.', B.REACOES[r2].emoji],
    ['Vou apagar o rascunho.Apaguei.', B.REACOES[r1].emoji],
    ['Resposta a depois.', ''],
  ]);
  // e recarregar a página dá o mesmo
  await js(nav, 'window.__antesDeRecarregar = true; location.reload()');
  await esperar(nav, '!window.__antesDeRecarregar && document.querySelectorAll(".msg-agente").length === 3 && document.querySelectorAll(".msg-agente .reacao").length === 2');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-agente")[2].querySelector(".reacao") === null'), true);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
