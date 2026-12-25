'use strict';
// v0.75.0: o cofre de segredos num Chrome/Chromium de verdade (o agente e o Gemini são de mentira). O que precisa valer:
//   - o chat do site: colar a string do MongoDB abre a pergunta antes de mandar; "Cancelar" não manda nada e devolve o
//     texto; "Guardar no cofre" manda só o nome ($MONGODB_URI), e a chave some da tela (também depois de recarregar);
//   - a página Chaves: guardar uma chave (o nome vem do tipo), o campo esvazia na hora, a lista nunca mostra o valor, apagar;
//   - a versão web (sem o cofre; v0.88.0: no chat, a página principal): a chave colada sai do pedido com "Tirar a chave e
//     mandar"; o site gerado com uma chave dentro (no app, /web#site) mostra o aviso e pergunta antes de baixar.
// Os valores de exemplo são montados em pedaços (a varredura de segredos do projeto não pode acusar este arquivo).
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-cofre-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const C = require('../src/cofre');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const SENHA_DB = 'Senh4' + 'Forte!x9';
const URI = 'mongodb+srv://joao:' + encodeURIComponent(SENHA_DB) + '@cluster0.ab1cd.mongodb.net/loja';
const STRIPE = 'sk_' + 'live_' + 'a1B2c3D4e5F6g7H8i9J0k1L2';
const CHAVE = `AIza${'Ab1_-'.repeat(7)}`;

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';
async function abrir(url, extra = '') {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR + extra });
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
    try { if (await js(nav, expr)) return true; } catch { /* trocando de página */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const clicar = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).click()`);
const semValor = async (nav) => {
  const tudo = await js(nav, 'document.documentElement.outerHTML + " " + document.body.innerText + " " + [...document.querySelectorAll("input,textarea")].map((e) => e.value).join(" ")');
  return !tudo.includes(SENHA_DB) && !tudo.includes(encodeURIComponent(SENHA_DB)) && !tudo.includes(STRIPE);
};

test('chat do site e página Chaves no navegador: a chave colada pergunta antes; "Guardar no cofre" manda só o nome; a página Chaves só de escrita', { skip: pular, timeout: 180000 }, async (t) => {
  const site = require('../src/site/servidor');
  const cofre = C.criarCofre({ pasta: path.join(fs.mkdtempSync(path.join(HOME, 'c-')), 'cofre'), scrypt: { N: 16384, r: 8, p: 1 } });
  const recebidos = [];
  const conversar = async (texto, o) => {
    recebidos.push(texto);
    o.onText('Certo, vou usar process.env.MONGODB_URI.');
    return { texto: 'Certo, vou usar process.env.MONGODB_URI.', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Certo, vou usar process.env.MONGODB_URI.' }] }] };
  };
  const s = site.criarServidorSite({ conversar, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, cofreSegredos: cofre });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  await esperar(nav, '!document.getElementById("texto").disabled && window.GeminiSegredos');
  const mensagem = `faz o cadastro da loja usando o meu banco ${URI}`;
  const colar = () => js(nav, `(() => { const t = document.getElementById('texto'); t.value = ${JSON.stringify(mensagem)}; document.getElementById('form').requestSubmit(); })()`);

  // 1) Cancelar: nada vai, e o texto volta para a caixa
  await colar();
  await esperar(nav, 'document.getElementById("dlg-segredo").open');
  assert.match(await js(nav, 'document.getElementById("segredo-lista").textContent'), /MongoDB: vai como \$MONGODB_URI/);
  await js(nav, 'document.querySelector("#dlg-segredo button[value=\\"\\"]").click()');
  await esperar(nav, '!document.getElementById("dlg-segredo").open && document.getElementById("texto").value.length > 0');
  assert.equal(recebidos.length, 0, 'nada foi para o agente');
  assert.equal(await js(nav, 'document.querySelectorAll(".msg-voce").length'), 0);
  // v0.105.0: o rascunho da caixa nunca guarda a chave no armazenamento da aba (nem depois do tempo do rascunho)
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(await js(nav, 'sessionStorage.getItem("gc-rascunho-chat")'), null, 'a chave de volta na caixa não vai para o rascunho');

  // 2) Guardar no cofre: o agente recebe só o nome; a tela mostra o nome e o aviso do cofre
  await js(nav, 'document.getElementById("texto").value = ""');
  await colar();
  await esperar(nav, 'document.getElementById("dlg-segredo").open');
  await js(nav, 'document.querySelector("#dlg-segredo button[value=guardar]").click()');
  await esperar(nav, '!document.getElementById("app").dataset.ocupado && document.querySelectorAll(".msg-agente").length > 0 && document.querySelector(".no-cofre")');
  assert.equal(recebidos.length, 1);
  assert.equal(recebidos[0].split('\n\n')[0], 'faz o cadastro da loja usando o meu banco $MONGODB_URI');
  assert.ok(!recebidos[0].includes(SENHA_DB));
  assert.equal(await js(nav, 'document.querySelector(".msg-voce .balao").textContent'), 'faz o cadastro da loja usando o meu banco $MONGODB_URI');
  assert.match(await js(nav, 'document.querySelector(".no-cofre").textContent'), /Guardado no cofre de segredos \(cifrado\): MONGODB_URI\. A IA recebeu só o nome/);
  assert.ok(await semValor(nav), 'a chave não ficou em lugar nenhum da página');
  assert.deepEqual(cofre.usar(['MONGODB_URI']), { MONGODB_URI: URI });
  // recarregando: o histórico tem o nome, nunca a chave nem a nota para a IA
  await js(nav, 'window.__antiga = true; location.reload()');
  await esperar(nav, '!window.__antiga && document.querySelectorAll(".msg-voce .balao").length === 1 && !document.getElementById("texto").disabled');
  assert.equal(await js(nav, 'document.querySelector(".msg-voce .balao").textContent'), 'faz o cadastro da loja usando o meu banco $MONGODB_URI');
  assert.ok(!(await js(nav, 'document.body.innerText')).includes('[cofre de segredos'));
  assert.ok(await semValor(nav));

  // 3) a página Chaves: a lista sem valor; guardar outra (o nome vem do tipo); o campo esvazia; apagar
  const token = /#t=([^&]+)/.exec(s.endereco('/chaves'))[1];
  await js(nav, `window.__antiga = true; location.href = '/chaves#t=${token}'`);
  await esperar(nav, '!window.__antiga && document.getElementById("cofre-lista") && !document.getElementById("cofre-lista").hidden');
  assert.match(await js(nav, 'document.getElementById("cofre-estado").textContent'), /1 chave guardada ✓/);
  assert.match(await js(nav, 'document.getElementById("cofre-lista").textContent'), /MONGODB_URIMongoDB · cluster0\.ab1cd\.mongodb\.net · colada no chat do site/);
  await js(nav, `(() => { const v = document.getElementById('cofre-valor'); v.value = ${JSON.stringify(STRIPE)}; v.dispatchEvent(new Event('input')); })()`);
  assert.equal(await js(nav, 'document.getElementById("cofre-nome").value'), 'STRIPE_SECRET_KEY', 'o nome comum do tipo');
  await js(nav, 'document.getElementById("form-cofre").requestSubmit()');
  assert.equal(await js(nav, 'document.getElementById("cofre-valor").value'), '', 'o valor sai da tela na hora');
  await esperar(nav, '/Pronto: STRIPE_SECRET_KEY guardada \\(Stripe\\)/.test(document.getElementById("cofre-msg").textContent)');
  await esperar(nav, 'document.querySelectorAll(".cofre-item").length === 2');
  assert.ok(await semValor(nav), 'nem a lista, nem os campos têm um valor');
  assert.deepEqual(cofre.usar(['STRIPE_SECRET_KEY']), { STRIPE_SECRET_KEY: STRIPE });
  // um nome do sistema é recusado na própria página
  await js(nav, `(() => { document.getElementById('cofre-valor').value = 'x1234567'; document.getElementById('cofre-nome').value = 'PATH'; document.getElementById('form-cofre').requestSubmit(); })()`);
  await esperar(nav, '/Nome recusado: PATH é um nome do sistema/.test(document.getElementById("cofre-msg").textContent)');
  // apagar (com o "sim" da pessoa)
  await js(nav, 'window.confirm = () => true; document.querySelector(".cofre-item:last-child button").click()');
  await esperar(nav, 'document.querySelectorAll(".cofre-item").length === 1 && /saiu do cofre/.test(document.getElementById("cofre-msg").textContent)');
  assert.deepEqual(cofre.nomesSeAberto(), ['MONGODB_URI']);
  assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), []);
});

// o Gemini de mentira da versão web: a lista de modelos e as respostas da fila (__respostas)
const GEMINI_FALSO = `
window.__pedidos = []; window.__respostas = [];
const fetchDeVerdade = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith('https://generativelanguage.googleapis.com/')) return fetchDeVerdade(url, init);
  window.__pedidos.push({ url: u, corpo: init.body ? String(init.body) : '' });
  const json = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (u.includes('/models?')) return json(200, { models: [{ name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'], outputTokenLimit: 65536 }] });
  if (u.includes(':generateContent')) return json(200, { candidates: [{ content: { parts: [{ text: '' }] }, finishReason: 'STOP' }] });
  const r = window.__respostas.length ? window.__respostas.shift() : { sse: ['ok'] };
  const enc = new TextEncoder();
  const ev = (o) => enc.encode('data: ' + JSON.stringify(o) + '\\r\\n\\r\\n');
  let i = 0;
  return new Response(new ReadableStream({ pull(c) {
    if (i < r.sse.length) { c.enqueue(ev({ candidates: [{ content: { parts: [{ text: r.sse[i++] }] } }] })); return; }
    c.enqueue(ev({ candidates: [{ content: { parts: [] }, finishReason: 'STOP' }] })); c.close();
  } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
};`;

test('versão web no navegador (v0.88.0: no chat, a página principal): a chave colada sai com "Tirar a chave e mandar"; o site com uma chave dentro avisa e pergunta antes de baixar', { skip: pular, timeout: 180000 }, async (t) => {
  const wc = require('../src/webCommands');
  const srv = wc.criarServidor();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const base = `http://127.0.0.1:${srv.address().port}`;
  const nav = await abrir(`${base}/web#chave`, GEMINI_FALSO);
  t.after(() => nav.fechar());
  await esperar(nav, 'Boolean(document.getElementById("chave-nova")) && window.GeminiSegredos');
  await js(nav, 'document.querySelector(".aba[data-aba=chave]").click()');
  await js(nav, `document.getElementById('chave-nova').value = ${JSON.stringify(CHAVE)}`);
  await clicar(nav, 'btn-guardar-chave');
  await esperar(nav, '/guardada e conferida com o Google/.test(document.getElementById("status").textContent)');
  // o chat (a página principal): com a chave guardada, sem o cartão da chave
  await js(nav, 'window.__antiga = true');
  await nav.abrir(`${base}/`);
  await esperar(nav, '!window.__antiga && document.readyState === "complete" && window.GeminiSegredos && !document.querySelector(".msg-chave")');
  const dlg = 'document.getElementById("dlg-segredo")';
  const pedidosDeConversa = () => js(nav, 'window.__pedidos.filter((p) => p.url.includes(":streamGenerateContent")).map((p) => p.corpo)');
  const mandar = (texto) => js(nav, `(() => { document.getElementById('texto').value = ${JSON.stringify(texto)}; document.getElementById('form').requestSubmit(); })()`);

  // Cancelar: nada vai, e o texto volta para a caixa
  await mandar(`conecta no ${URI} e lista os pedidos`);
  await esperar(nav, `${dlg}.open`);
  assert.equal(await js(nav, 'document.getElementById("dlg-segredo-titulo").textContent'), 'Isso parece uma chave');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#segredo-lista li")].map((li) => li.textContent)'), ['MongoDB'], 'o que é a chave, nunca o valor');
  assert.deepEqual(await js(nav, `[...${dlg}.querySelectorAll('button')].filter((b) => b.checkVisibility()).map((b) => b.textContent)`), ['Tirar a chave e mandar', 'Mandar com a chave mesmo assim', 'Cancelar'], 'sem o cofre (só do celular)');
  await js(nav, `${dlg}.querySelector('button[value=""]').click()`);
  await esperar(nav, `!${dlg}.open && /conecta no mongodb/.test(document.getElementById("texto").value)`);
  assert.equal((await pedidosDeConversa()).length, 0);
  // Tirar a chave e mandar: nem o Gemini, nem a tela, nem a conversa guardada ficam com ela
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await esperar(nav, `${dlg}.open`);
  await js(nav, `${dlg}.querySelector('button[value=tirar]').click()`);
  await esperar(nav, '!document.getElementById("app").dataset.ocupado && document.querySelectorAll(".msg-agente").length === 1 && !document.querySelector(".msg-agente[aria-busy=true]")', 30000);
  const corpo = (await pedidosDeConversa()).join(' ');
  assert.match(corpo, /conecta no \[chave \(MongoDB\) tirada\] e lista os pedidos/);
  assert.ok(!corpo.includes(SENHA_DB) && !corpo.includes(encodeURIComponent(SENHA_DB)), 'a chave não foi para o Gemini');
  assert.equal(await js(nav, 'document.querySelector(".msg-voce .balao").textContent'), 'conecta no [chave (MongoDB) tirada] e lista os pedidos');
  const guardada = await js(nav, 'GeminiWebApi.pedir("/api/historico", {}).then((r) => r.text())');
  assert.ok(guardada.includes('[chave (MongoDB) tirada]') && !guardada.includes(encodeURIComponent(SENHA_DB)), 'a conversa guardada também não');
  assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), []);

  // o site com uma chave dentro (o app, /web#site): o aviso, e baixar pergunta antes
  await js(nav, 'window.__antiga = true');
  await nav.abrir(`${base}/web#site`);
  await esperar(nav, '!window.__antiga && document.readyState === "complete" && !document.getElementById("aba-site").hidden');
  const SITE = '```html\n<!doctype html><html><body><h1>Loja</h1><script>const stripe = "' + STRIPE + '";</script></body></html>\n```';
  await js(nav, `window.__respostas.push({ sse: [${JSON.stringify(SITE)}] })`);
  await js(nav, `(() => { document.getElementById('site-pedido').value = 'uma loja com pagamento pelo Stripe'; document.getElementById('form-site').requestSubmit(); })()`);
  await esperar(nav, '!document.getElementById("site-resultado").hidden && !document.getElementById("site-chave").hidden', 30000);
  assert.match(await js(nav, 'document.getElementById("site-chave").textContent'), /O código do site tem uma chave dentro \(Stripe\): quem abrir o site vê/);
  const perguntas = await js(nav, 'window.__perguntas = []; window.confirm = (m) => { __perguntas.push(m); return false; }; document.getElementById("site-baixar").click(); window.__perguntas');
  assert.equal(perguntas.length, 1);
  assert.match(perguntas[0], /tem uma chave dentro: quem abrir o site vê/);
  assert.doesNotMatch(await js(nav, 'document.getElementById("status").textContent'), /Baixado/, 'não baixou');
  // a descrição com uma chave: tira antes de ir (ou nada vai)
  const antes = (await js(nav, 'window.__pedidos.length'));
  await js(nav, `(() => { window.confirm = () => false; document.getElementById('site-pedido').value = ${JSON.stringify(`uma loja com a chave ${STRIPE}`)}; document.getElementById('form-site').requestSubmit(); })()`);
  await esperar(nav, '/Nada foi enviado: tire a chave da descrição/.test(document.getElementById("status").textContent)');
  assert.equal(await js(nav, 'window.__pedidos.length'), antes);
  assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), []);
});

test('chat do site no navegador (v0.76.0): a IA pede a chave — o cartão com campo de senha; a chave vai para o cofre e some da tela', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const ST = require('../src/tools/segredosTools');
  const resultados = [];
  const conversar = async (texto, o) => {
    const r = await ST.execute('pedir_segredo', { nome: 'MONGODB_URI', motivo: 'conectar o site da loja ao banco' });
    resultados.push(r);
    o.onText('Pronto, a chave está no cofre.');
    return { texto: 'Pronto, a chave está no cofre.', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Pronto, a chave está no cofre.' }] }] };
  };
  const s = site.criarServidorSite({ conversar, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  await esperar(nav, '!document.getElementById("texto").disabled');
  await js(nav, `(() => { document.getElementById('texto').value = 'conecta a loja no banco'; document.getElementById('form').requestSubmit(); })()`);
  await esperar(nav, 'document.querySelector(".cartao-segredo input[type=password]")');
  const noCartao = await js(nav, 'document.querySelector(".cartao-segredo").textContent');
  assert.match(noCartao, /A IA pede uma chave para o projeto: MONGODB_URI/);
  assert.match(noCartao, /a IA não vê o valor[\s\S]*Para quê \(segundo a IA\): conectar o site da loja ao banco/, 'o aviso vem antes do campo');
  // vazio: pede para colar (o cartão continua)
  await js(nav, 'document.querySelector(".cartao-segredo-form").requestSubmit()');
  await esperar(nav, '/Cole a chave primeiro/.test(document.querySelector(".cartao-segredo .cartao-estado").textContent)');
  await js(nav, `(() => { const c = document.querySelector('.cartao-segredo input'); c.value = ${JSON.stringify(URI)}; document.querySelector('.cartao-segredo-form').requestSubmit(); })()`);
  await esperar(nav, '/foi para o cofre/.test(document.querySelector(".cartao-segredo .cartao-estado").textContent) && !document.getElementById("app").dataset.ocupado');
  assert.match(resultados[0], /^Guardada no cofre: MONGODB_URI/);
  assert.deepEqual(C.padrao().usar(['MONGODB_URI']), { MONGODB_URI: URI });
  assert.ok(await semValor(nav), 'a chave não ficou na página');
  assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), []);
});

test('chat do site no navegador (v0.77.0): duas chaves num cartão só — a dica sem o valor, o <db_password> segura o envio, uma fica para depois', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const ST = require('../src/tools/segredosTools');
  const resultados = [];
  const conversar = async (texto, o) => {
    resultados.push(await ST.execute('pedir_segredo', { motivo: 'a loja', chaves: [{ nome: 'LOJA_MONGODB_URI', motivo: 'o banco dos pedidos' }, { nome: 'LOJA_STRIPE_SECRET_KEY', motivo: 'cobrar no site' }] }));
    o.onText('Certo.');
    return { texto: 'Certo.', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Certo.' }] }] };
  };
  const s = site.criarServidorSite({ conversar, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  await esperar(nav, '!document.getElementById("texto").disabled');
  await js(nav, `(() => { document.getElementById('texto').value = 'liga a loja no banco e no stripe'; document.getElementById('form').requestSubmit(); })()`);
  await esperar(nav, 'document.querySelectorAll(".cartao-segredo input[type=password]").length === 2');
  const cartao = await js(nav, 'document.querySelector(".cartao-segredo").textContent');
  assert.match(cartao, /A IA pede 2 chaves para o projeto/);
  assert.match(cartao, /LOJA_MONGODB_URI[\s\S]*o banco dos pedidos[\s\S]*LOJA_STRIPE_SECRET_KEY[\s\S]*cobrar no site/);
  const colar = (i, valor) => js(nav, `(() => { const c = document.querySelectorAll('.cartao-segredo input')[${i}]; c.value = ${JSON.stringify(valor)}; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const dica = (i) => js(nav, `(() => { const d = document.querySelectorAll('.cartao-segredo .valor-dica')[${i}]; return d.hidden ? '' : d.dataset.tipo + ': ' + d.textContent; })()`);
  // o marcador do Atlas: a dica diz o que fazer e o envio não sai
  await colar(0, URI.replace(encodeURIComponent(SENHA_DB), '<db_password>'));
  assert.match(await dica(0), /^erro: Troque <db_password> pela senha do usuário do banco/);
  await js(nav, 'document.querySelector(".cartao-segredo-form").requestSubmit()');
  await esperar(nav, '/Confira as chaves marcadas/.test(document.querySelector(".cartao-segredo .cartao-estado").textContent)');
  assert.equal(C.padrao().nomesSeAberto().includes('LOJA_MONGODB_URI'), false, 'nada saiu');
  // a string certa: a dica diz o tipo e o cluster, nunca o valor
  await colar(0, URI);
  assert.match(await dica(0), /^ok: Parece: MongoDB \(cluster0\.ab1cd\.mongodb\.net\) · \d+ caracteres\.$/);
  // a do Stripe fica vazia (para depois)
  await js(nav, 'document.querySelector(".cartao-segredo-form").requestSubmit()');
  await esperar(nav, '/foi para o cofre/.test(document.querySelector(".cartao-segredo .cartao-estado").textContent) && !document.getElementById("app").dataset.ocupado');
  assert.match(await js(nav, 'document.querySelector(".cartao-segredo .cartao-estado").textContent'), /🔒 LOJA_MONGODB_URI foi para o cofre \(cifrado\)\. A IA não vê o valor\.Ficou para depois: LOJA_STRIPE_SECRET_KEY\./);
  assert.match(resultados[0], /Guardada no cofre: LOJA_MONGODB_URI \(MongoDB/);
  assert.match(resultados[0], /A pessoa não deu agora: LOJA_STRIPE_SECRET_KEY/);
  assert.deepEqual(C.padrao().usar(['LOJA_MONGODB_URI']), { LOJA_MONGODB_URI: URI });
  assert.ok(await semValor(nav), 'a chave não ficou na página');
  assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), []);
});

test('página de voz no navegador (v0.77.0): o painel com um campo por chave; os valores vão para o cofre e somem', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const ST = require('../src/tools/segredosTools');
  const resultados = [];
  const conversar = async (texto, o) => {
    resultados.push(await ST.execute('pedir_segredo', { motivo: 'o app de entregas', chaves: [{ nome: 'VOZ_MONGODB_URI' }, { nome: 'VOZ_STRIPE_SECRET_KEY' }] }));
    o.onText('Pronto.');
    return { texto: 'Pronto.', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Pronto.' }] }] };
  };
  const s = site.criarServidorSite({ conversar, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/'));
  t.after(() => nav.fechar());
  await esperar(nav, 'document.getElementById("form") && !document.getElementById("texto").disabled');
  await js(nav, `(() => { document.getElementById('texto').value = 'configura o app'; document.getElementById('form').requestSubmit(); })()`);
  await esperar(nav, '!document.getElementById("pedido-segredo").hidden && document.querySelectorAll("#segredo-campos input[type=password]").length === 2');
  assert.equal(await js(nav, 'document.getElementById("segredo-titulo").textContent'), 'A IA pede 2 chaves');
  assert.match(await js(nav, 'document.getElementById("segredo-campos").textContent'), /VOZ_MONGODB_URI[\s\S]*VOZ_STRIPE_SECRET_KEY/);
  assert.match(await js(nav, 'document.getElementById("segredo-aviso").textContent'), /^Para quê \(segundo a IA\): o app de entregas\. Ela vai direto para o cofre/, 'o motivo comum uma vez só');
  await js(nav, `(() => { const c = document.querySelectorAll('#segredo-campos input'); c[0].value = ${JSON.stringify(URI)}; c[1].value = ${JSON.stringify(STRIPE)}; c[1].dispatchEvent(new Event('input', { bubbles: true })); })()`);
  assert.match(await js(nav, 'document.querySelectorAll("#segredo-campos .valor-dica")[1].textContent'), /^Parece: Stripe/);
  await js(nav, 'document.getElementById("form-segredo").requestSubmit()');
  await esperar(nav, 'document.getElementById("pedido-segredo").hidden && !document.getElementById("app").dataset.ocupado');
  assert.match(resultados[0], /Guardadas no cofre: VOZ_MONGODB_URI \(MongoDB[^)]*\), VOZ_STRIPE_SECRET_KEY \(Stripe\)/);
  assert.deepEqual(C.padrao().usar(['VOZ_MONGODB_URI', 'VOZ_STRIPE_SECRET_KEY']), { VOZ_MONGODB_URI: URI, VOZ_STRIPE_SECRET_KEY: STRIPE });
  assert.equal(await js(nav, 'document.querySelectorAll("#segredo-campos input").length'), 0, 'os campos saíram da página');
  assert.ok(await semValor(nav), 'nenhum valor ficou na página');
  assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), []);
});

test('página Chaves no navegador (v0.78.0): as chaves deste projeto — o que falta, a dica sem o valor, o <db_password> segura, guardar e o .env com um toque', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const cofre = C.criarCofre({ pasta: path.join(fs.mkdtempSync(path.join(HOME, 'c-')), 'cofre'), scrypt: { N: 16384, r: 8, p: 1 } });
  const JWT_VALOR = 'um-segredo-' + 'de-verdade-' + '4711';
  const raiz = fs.mkdtempSync(path.join(HOME, 'loja-'));
  fs.mkdirSync(path.join(raiz, 'src'));
  fs.mkdirSync(path.join(raiz, 'web'));
  fs.writeFileSync(path.join(raiz, '.env.example'), 'MONGODB_URI=\nSTRIPE_SECRET_KEY=\n');
  fs.writeFileSync(path.join(raiz, '.env'), `JWT_SECRET=${JWT_VALOR}\n`);
  fs.writeFileSync(path.join(raiz, 'src', 'app.js'), 'process.env.MONGODB_URI; process.env.STRIPE_SECRET_KEY; process.env.JWT_SECRET;\n');
  fs.writeFileSync(path.join(raiz, 'web', 'main.ts'), 'import.meta.env.VITE_OPENAI_API_KEY;\n');
  const s = site.criarServidorSite({ conversar: async () => ({ texto: '', historico: [] }), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, cofreSegredos: cofre, pasta: raiz });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chaves'), 'window.confirm = () => true;');
  t.after(() => nav.fechar());
  await esperar(nav, 'document.querySelectorAll("#projeto-lista .projeto-item").length === 3');
  assert.match(await js(nav, 'document.getElementById("projeto-estado").textContent'), /lê 3 chaves: 0 no cofre ✓, 3 faltam\./);
  assert.match(await js(nav, 'document.getElementById("projeto-lista").textContent'), /JWT_SECRETem texto no \.env[\s\S]*MONGODB_URIfalta[\s\S]*O projeto lê em: \.env\.example, src\/app\.js:1/);
  assert.match(await js(nav, 'document.getElementById("projeto-avisos").textContent'), /VITE_OPENAI_API_KEY vai para o navegador de quem abre o site/);
  assert.equal(await js(nav, 'document.getElementById("projeto-env").textContent'), 'Levar do .env para o cofre (JWT_SECRET)');
  const colar = (nome, valor) => js(nav, `(() => { const c = document.querySelector('#projeto-lista input[aria-label="O valor de ${nome}"]'); c.value = ${JSON.stringify(valor)}; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const dica = (nome) => js(nav, `(() => { const c = document.querySelector('#projeto-lista input[aria-label="O valor de ${nome}"]'); const d = c.nextElementSibling; return d.hidden ? '' : d.dataset.tipo + ': ' + d.textContent; })()`);
  // o <db_password>: a dica diz o que fazer, o envio não sai e o valor fica no campo
  await colar('MONGODB_URI', URI.replace(encodeURIComponent(SENHA_DB), '<db_password>'));
  assert.match(await dica('MONGODB_URI'), /^erro: Troque <db_password>/);
  await js(nav, 'document.getElementById("form-projeto").requestSubmit()');
  await esperar(nav, '/Confira as chaves marcadas/.test(document.getElementById("projeto-msg").textContent)');
  assert.deepEqual(cofre.nomesSeAberto(), []);
  // a string certa
  await colar('MONGODB_URI', URI);
  assert.match(await dica('MONGODB_URI'), /^ok: Parece: MongoDB \(cluster0\.ab1cd\.mongodb\.net\)/);
  await js(nav, 'document.getElementById("form-projeto").requestSubmit()');
  await esperar(nav, '/Pronto: MONGODB_URI no cofre/.test(document.getElementById("projeto-msg").textContent)');
  await esperar(nav, '/1 no cofre ✓, 2 faltam/.test(document.getElementById("projeto-estado").textContent)');
  assert.deepEqual(cofre.usar(['MONGODB_URI']), { MONGODB_URI: URI });
  // o .env com um toque (o confirm da página responde "sim")
  await clicar(nav, 'projeto-env');
  await esperar(nav, '/Levei JWT_SECRET para o cofre/.test(document.getElementById("projeto-msg").textContent)');
  await esperar(nav, '/2 no cofre ✓, 1 falta/.test(document.getElementById("projeto-estado").textContent) && document.getElementById("projeto-env").hidden');
  assert.deepEqual(cofre.usar(['JWT_SECRET']), { JWT_SECRET: JWT_VALOR });
  // o "Outras chaves" com a mesma dica
  await js(nav, `(() => { document.getElementById('cofre-nome').value = 'OUTRA_MONGODB_URI'; const v = document.getElementById('cofre-valor'); v.value = ${JSON.stringify(URI.replace(encodeURIComponent(SENHA_DB), '<db_password>'))}; v.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  assert.match(await js(nav, 'document.getElementById("cofre-dica").textContent'), /^Troque <db_password>/);
  await js(nav, 'document.getElementById("form-cofre").requestSubmit()');
  await esperar(nav, '/Confira o valor/.test(document.getElementById("cofre-msg").textContent)');
  assert.equal(cofre.nomesSeAberto().includes('OUTRA_MONGODB_URI'), false);
  await js(nav, 'document.getElementById("cofre-valor").value = ""');
  assert.ok(await semValor(nav), 'nenhum valor na página');
  assert.ok(!(await js(nav, 'document.documentElement.outerHTML')).includes(JWT_VALOR), 'o valor do .env nunca chega na página');
  assert.deepEqual(JSON.parse(await js(nav, 'JSON.stringify(window.__erros)')), []);
});
