'use strict';
// v0.111.0: a página Central da versão web num Chromium de verdade, com o servidor dela (api/gc-backend) rodando atrás e o
// armazenamento e o Google de mentira (tests/centralFalsa.js): o servidor sem configurar, entrar no Google e voltar, o dia,
// as ideias (guardar, marcar, montar em Automações, apagar), apagar tudo, um site sem servidor; e a página auditada
// (contraste, toques, nomes, 320 px) com os dados na tela, no claro e no escuro.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-central-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const wc = require('../src/webCommands');
const A = require('./auditoriaPagina');
const { criarCentral, ROTAS, RAIZ } = require('./centralFalsa');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', webmanifest: 'application/manifest+json' };

/** O site como na Vercel: os arquivos da versão web e, se `servidor`, as funções de api/gc-backend. */
async function publicar(t, { servidor = true } = {}) {
  const arquivos = wc.arquivosDaWeb();
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/google-de-mentira') { // o Google aprova e volta com o mesmo state
      res.writeHead(302, { location: `/api/gc-backend/google?code=codigo-ficticio&state=${encodeURIComponent(u.searchParams.get('state'))}` });
      return res.end();
    }
    const rota = /^\/api\/gc-backend\/([a-z]+)$/.exec(u.pathname);
    if (rota && servidor && ROTAS.includes(rota[1])) {
      let corpo = '';
      for await (const p of req) corpo += p;
      req.query = Object.fromEntries(u.searchParams);
      req.body = corpo ? JSON.parse(corpo) : undefined;
      const porCabecalho = res.setHeader.bind(res);
      res.setHeader = (n, v) => porCabecalho(n, n === 'location' ? String(v).replace('https://accounts.google.com/o/oauth2/v2/auth', '/google-de-mentira') : v);
      return require(path.join(RAIZ, rota[1]))(req, res);
    }
    const nome = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    const achado = [nome, `${nome}.html`].find((n) => Object.prototype.hasOwnProperty.call(arquivos, n));
    if (!achado) { res.writeHead(404, { 'content-type': TIPOS.html }); return res.end('<!doctype html><title>404</title>'); }
    res.writeHead(200, { 'content-type': TIPOS[achado.split('.').pop()] || 'application/octet-stream', 'x-content-type-options': 'nosniff' });
    return res.end(arquivos[achado]);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  return `http://127.0.0.1:${srv.address().port}`;
}
async function abrir(t, url) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  t.after(() => nav.fechar());
  await nav.iniciar();
  await nav.abrir(url);
  const js = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
    return r.result ? r.result.value : undefined;
  };
  const esperar = async (expr, ms = 20000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await new Promise((r) => setTimeout(r, 60))) {
      try { if (await js(expr)) return; } catch { /* trocando de página */ }
    }
    throw new Error(`não aconteceu: ${expr}\nna tela: ${await js('document.body.innerText').catch(() => '?')}`);
  };
  return { nav, js, esperar, texto: (id) => js(`document.getElementById(${JSON.stringify(id)}).innerText.trim()`), tocar: (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`) };
}
const ESTADO = (re) => `${re}.test(document.getElementById('status').textContent)`;
const PRONTA = "!document.getElementById('servidor').hidden && !document.getElementById('btn-atualizar').disabled";

/** Um dia de exemplo relativo a hoje, no fuso do navegador (o mesmo desta máquina). */
function respostasDoGoogle() {
  const dia = (mais, hora) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + mais, hora).toISOString(); };
  const data = (mais) => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + mais)).toISOString().slice(0, 10); };
  return {
    '/calendars/primary/events': () => ({ items: [
      { id: 'a', summary: '<img src=x onerror=alert(1)> Dentista', start: { dateTime: dia(0, 23) }, end: { dateTime: dia(1, 0) }, location: 'Centro' },
      { id: 'b', summary: 'Prova de matemática', start: { dateTime: dia(1, 9) }, end: { dateTime: dia(1, 11) } },
      { id: 'c', summary: 'Aniversário', start: { date: data(1) }, end: { date: data(2) } },
    ] }),
    '/users/@me/lists': { items: [{ id: 'l1', title: 'Casa' }] },
    '/lists/l1/tasks': { items: [{ title: 'Pagar a conta', due: `${data(1)}T00:00:00.000Z` }, { title: 'Estudar' }] },
    '/labels/INBOX': { messagesUnread: 3 },
  };
}

test('Central no navegador: entrar no Google, o dia, as ideias, montar em Automações, apagar tudo; e a página auditada', { skip: pular, timeout: 180000 }, async (t) => {
  const c = criarCentral(t, { google: { respostas: respostasDoGoogle() } });
  const base = await publicar(t);
  const { nav, js, esperar, texto, tocar } = await abrir(t, `${base}/central`);
  await esperar(PRONTA);
  await esperar("!document.getElementById('btn-conectar').hidden");
  assert.match(await texto('google-estado'), /só de leitura/);
  assert.equal(await js('document.cookie'), '', 'a página não vê a sessão');

  // entrar no Google e voltar: a mensagem, o dia certo em cada parte e o endereço limpo
  await tocar('#btn-conectar');
  await esperar(ESTADO('/^Google conectado\\.$/'));
  await esperar("!document.getElementById('dia').hidden");
  assert.equal(await js('location.search'), '');
  assert.match(await texto('google-estado'), /^Conectado como pessoa@exemplo\.com/);
  const linhas = (id) => js(`[...document.querySelectorAll('#${id} > li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim())`);
  assert.deepEqual(await linhas('hoje'), ['23:00 <img src=x onerror=alert(1)> Dentista até 00:00 · Centro']);
  assert.deepEqual(await linhas('amanha'), ['09:00 Prova de matemática até 11:00', 'dia todo Aniversário']);
  assert.equal((await linhas('tarefas')).length, 2);
  assert.match(await texto('emails'), /^3 e-mails não lidos/);

  // as ideias: guardar pelo formulário, marcar como feita e reabrir
  await js("document.getElementById('ideia-nome').value = 'Bom dia'; document.getElementById('ideia-texto').value = 'Avisar o tempo às 7h'; document.getElementById('form-ideia').requestSubmit()");
  await esperar("document.querySelectorAll('#ideias > li').length === 1");
  assert.equal(await js("document.getElementById('ideia-nome').value"), '');
  const botao = (nome) => js(`[...document.querySelectorAll('#ideias button')].find((b) => b.textContent === ${JSON.stringify(nome)}).click()`);
  await botao('Já fiz');
  await esperar("document.querySelector('#ideias > li.feita')");
  await botao('Reabrir');
  await esperar("!document.querySelector('#ideias > li.feita')");
  assert.deepEqual(await js("[...document.querySelectorAll('#integracoes .selo')].map((s) => s.textContent)"), ['pronto', 'fora do servidor', 'fora do servidor', 'fora do servidor']);

  // a página com tudo na tela: contraste, toques, nomes, títulos e nada para o lado, no claro e no escuro
  const ses = A.criarSessao(nav);
  for (const [tela, tema] of [[A.TELAS.celular, 'light'], [A.TELAS.celular, 'dark'], [A.TELAS.computador, 'dark'], [A.TELAS.pequeno, 'light']]) {
    await ses.emular(tela, tema);
    assert.deepEqual(await ses.problemas(), [], `${tela.nome || tela.largura}, ${tema}`);
  }

  // montar: a ideia chega na caixa da IA da página Automações, sem mandar sozinha
  await botao('Montar');
  await esperar("location.pathname === '/automacoes' && document.getElementById('ia-texto') && document.getElementById('ia-texto').value");
  assert.equal(await js("document.getElementById('ia-texto').value"), 'Bom dia: Avisar o tempo às 7h');
  assert.equal(await js("document.querySelectorAll('#ia-lista > li').length"), 0, 'quem manda é a pessoa');
  await nav.abrir(`${base}/central`);
  await esperar(PRONTA);

  // apagar uma ideia pergunta antes; cancelar não apaga
  await esperar("document.querySelector('#ideias button')");
  await botao('Apagar');
  await esperar("document.getElementById('dlg-confirmar').open");
  assert.match(await texto('dlg-confirmar-texto'), /Apagar a ideia “Bom dia”\?/);
  await tocar('#dlg-confirmar button[value=""]');
  await esperar("!document.getElementById('dlg-confirmar').open");
  assert.equal(await js("document.querySelectorAll('#ideias > li').length"), 1);

  // apagar tudo: some do servidor e a página volta como nova
  await tocar('#btn-apagar');
  await esperar("document.getElementById('dlg-confirmar').open");
  await tocar('#dlg-confirmar-sim');
  await esperar(ESTADO('/foi apagado do servidor/'));
  assert.deepEqual([...c.banco.keys()].filter((k) => !k.startsWith('gc:freio:')), []);
  await esperar("!document.getElementById('btn-conectar').hidden && document.querySelectorAll('#ideias > li').length === 0");
});

test('Central no navegador: sem configurar ela diz os nomes que faltam; num site sem servidor, onde usar cada coisa', { skip: pular, timeout: 120000 }, async (t) => {
  const c = criarCentral(t, { ambiente: { KV_REST_API_URL: null, KV_REST_API_TOKEN: null } });
  const { nav, js, esperar, texto } = await abrir(t, `${await publicar(t)}/central`);
  await esperar("!document.getElementById('falta').hidden");
  assert.deepEqual(await js("[...document.querySelectorAll('#lista-falta code')].map((x) => x.textContent)"), ['KV_REST_API_URL', 'KV_REST_API_TOKEN']);
  assert.ok(await js("document.getElementById('servidor').hidden"));
  assert.deepEqual(await js("[...document.querySelectorAll('#falta a')].map((a) => a.getAttribute('href'))"), ['/dia', '/automacoes', '/plugins']);
  const ses = A.criarSessao(nav);
  await ses.emular(A.TELAS.pequeno, 'dark');
  assert.deepEqual((await ses.problemas()).filter((p) => !/status of 503 .*gc-backend\/session/.test(p)), [], 'fora o 503 que o próprio navegador anota');
  // o banco ligado, o Google ainda não: as ideias funcionam e o Google diz o que falta
  Object.assign(process.env, { KV_REST_API_URL: 'https://banco-ficticio.upstash.io', KV_REST_API_TOKEN: 'token-ficticio-do-banco' });
  delete process.env.GOOGLE_CLIENT_SECRET;
  await js("document.getElementById('btn-atualizar').click()");
  await esperar(PRONTA);
  await esperar("/GOOGLE_CLIENT_SECRET/.test(document.getElementById('google-estado').textContent)");
  assert.ok(await js("document.getElementById('btn-conectar').hidden"), 'sem botão que não funcionaria');
  // o banco caiu: a página diz, sem mostrar nada de dentro
  c.bancoFora = true;
  await js("document.getElementById('btn-atualizar').click()");
  await esperar(ESTADO('/armazenamento não respondeu/'));
  assert.doesNotMatch(await texto('status'), /ficticio|upstash/);
  // publicado sem as funções (GitHub Pages): a mesma explicação, sem um erro de JSON na tela
  await nav.abrir(`${await publicar(t, { servidor: false })}/central`);
  await esperar(ESTADO('/não tem o servidor da Central/'));
  assert.ok(await js("!document.getElementById('falta').hidden && document.getElementById('lista-falta').children.length === 0"));
});
