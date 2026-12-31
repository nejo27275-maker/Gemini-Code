'use strict';
// v0.112.0: abrir a versão web numa internet lenta, num navegador de verdade. O servidor do teste prende os scripts até a
// conferência terminar (nada depende de tempo). O que precisa valer:
//   - na primeira visita, o que já vem na página é o que fica: quando os scripts chegam, nenhum texto da tela troca ou
//     sai do lugar, e nada pula (o mesmo "layout shift" que o Lighthouse mede);
//   - quem pode ter algo guardado não vê a tela de quem chega: a parte que depende disso espera invisível, no lugar dela;
//   - a chave que a pessoa já estava digitando no cartão que veio na página não se perde;
//   - os desenhos que a montagem já escreve (a lista de funções, o bichinho) são os mesmos que a página faria;
//   - se um arquivo não chega, a página abre de novo sozinha, uma vez; se faltar outra vez, diz o que houve.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-visita-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const wc = require('../src/webCommands');
const { papel } = require('../src/web/papel');
const A = require('./auditoriaPagina');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', webmanifest: 'application/manifest+json' };
const PAGINAS = ['/', ...Object.keys(wc.PAGINAS_DO_SITE).filter((n) => n !== 'index.html').map((n) => `/${n.replace(/\.html$/, '')}`), '/web'];
const CHAVE = `AI${'za'}${'Vv3_-'.repeat(7)}`; // de mentira

/** O site publicado, com um portão nos scripts: `fechar()` prende os que forem pedidos, `abrir()` solta. */
async function publicar(t, { app = false } = {}) {
  const arquivos = wc.arquivosDaWeb();
  let presos = null;
  const ruins = new Map(); // o arquivo -> { vezes, como }: as próximas vezes que ele não chega direito
  const pedidos = [];
  const s = http.createServer((req, res) => {
    const nome = decodeURIComponent(req.url.split(/[?#]/)[0]).slice(1) || 'index.html';
    const achado = [nome, `${nome}.html`].find((n) => Object.prototype.hasOwnProperty.call(arquivos, n));
    if (!achado || (achado === 'sw.js' && !app)) { res.writeHead(404); return res.end(); } // (sem o sw.js, toda visita é a primeira)
    pedidos.push(achado);
    const ruim = ruins.get(achado);
    const mandar = ruim && ruim.vezes-- > 0 ? () => { res.writeHead(ruim.como === 'vazio' ? 200 : 503, { 'content-type': TIPOS[achado.split('.').pop()], 'cache-control': 'no-store' }); res.end(); } : () => { res.writeHead(200, { 'content-type': TIPOS[achado.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(arquivos[achado]); };
    if (presos && achado.endsWith('.js') && achado !== 'web-inicio.js') presos.push(mandar); else mandar();
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => { s.closeAllConnections(); s.close(); });
  return {
    base: `http://127.0.0.1:${s.address().port}`,
    ruins, pedidos,
    fechar: () => { presos = []; },
    abrir: () => { const fila = presos || []; presos = null; for (const f of fila) f(); },
  };
}
async function navegador(t) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = A.criarSessao(nav);
  await ses.emular(A.TELAS.celular, 'light');
  return { nav, ses };
}

/* global document, innerHeight, getComputedStyle, PerformanceObserver, NodeFilter */
/** Cada texto que a pessoa vê na primeira tela, e onde ele está. */
function retrato() {
  const saida = [];
  const todos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = todos.nextNode(); n; n = todos.nextNode()) {
    const texto = n.textContent.trim().replace(/\s+/g, ' ');
    const e = n.parentElement;
    if (!texto || e.closest('script, style, option') || getComputedStyle(e).visibility === 'hidden') continue;
    const faixa = document.createRange();
    faixa.selectNodeContents(n);
    const r = faixa.getBoundingClientRect();
    if (r.width > 1 && r.height > 1 && r.top < innerHeight) saida.push({ texto, x: Math.round(r.left), y: Math.round(r.top) });
  }
  return saida;
}
/** Quanto a página pulou desde que abriu (0: nada), e o que pulou. */
function pulos() {
  return new Promise((ok) => {
    const lista = [];
    const olho = new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) lista.push({ valor: e.value, o: e.sources.map((s) => (s.node ? `${s.node.nodeName.toLowerCase()}${s.node.id ? `#${s.node.id}` : ''} de ${Math.round(s.previousRect.y)} para ${Math.round(s.currentRect.y)}` : '?')) });
    });
    olho.observe({ type: 'layout-shift', buffered: true });
    setTimeout(() => ok({ soma: lista.reduce((a, x) => a + x.valor, 0), lista }), 80);
  });
}
const naPagina = (ses, f) => ses.js(`(${f.toString()})()`);
const PRONTA = "document.readyState === 'complete' && document.documentElement.dataset.pronta === 'sim'";
const COM_ESTILO = "document.readyState !== 'loading' && getComputedStyle(document.documentElement).getPropertyValue('--acento').trim() !== '' && !document.querySelector('.espera[data-visita]:not([hidden])') === !document.querySelector('.espera[data-visita]')";
/** Abre com os scripts presos, espera a página aparecer com o estilo dela, e devolve o que está na tela. */
async function abrirPreso(site, nav, ses, caminho) {
  site.fechar();
  await nav.enviar('Page.navigate', { url: `${site.base}${caminho}` });
  await ses.esperar(`location.pathname + location.hash === ${JSON.stringify(caminho)} && ${COM_ESTILO}`);
}

test('primeira visita: com os scripts atrasados, tudo o que já está na tela fica no lugar quando eles chegam, em todas as páginas', { skip: pular, timeout: 240000 }, async (t) => {
  const site = await publicar(t);
  const { nav, ses } = await navegador(t);
  // o que muda mesmo: uma linha que diz o que a página está fazendo, e o endereço do site, que só o navegador sabe
  const MUDAM = { '/aparelho': ['Conferindo…'], '/aprendizado': ['Abrindo…'], '/aliados': ['Abrindo…'], '/central': ['Conferindo o servidor…'], '/dia': ['este endereço', 'este endereço/dia'] };
  for (const pagina of PAGINAS) {
    await abrirPreso(site, nav, ses, pagina);
    const antes = await naPagina(ses, retrato);
    assert.ok(antes.length >= 2, `${pagina}: já aparece alguma coisa sem os scripts (${antes.map((x) => x.texto).join(' | ')})`);
    site.abrir();
    await ses.esperar(PRONTA, 20000);
    await A.dormir(250); // as chamadas da página ao "servidor" dela terminam
    const depois = await naPagina(ses, retrato);
    const sumiu = antes.filter((a) => !(MUDAM[pagina] || []).includes(a.texto)
      && !depois.some((d) => d.texto === a.texto && Math.abs(d.x - a.x) <= 1 && Math.abs(d.y - a.y) <= 1));
    assert.deepEqual(sumiu, [], `${pagina}: trocou ou saiu do lugar (o que estava na tela antes dos scripts)`);
    const p = await naPagina(ses, pulos);
    assert.ok(p.soma <= 0.01, `${pagina} pulou ${p.soma.toFixed(3)}: ${JSON.stringify(p.lista)}`);
  }
});

test('a saudação do chat já aparece certa antes dos scripts, a qualquer hora, e é a mesma depois', { skip: pular, timeout: 60000 }, async (t) => {
  const site = await publicar(t);
  const { nav, ses } = await navegador(t);
  const titulo = "document.getElementById('vazio-titulo').innerText.trim()";
  for (const hora of [4, 5, 11, 12, 17, 18]) { // as fronteiras das três partes do dia
    const falta = ((hora - new Date().getUTCHours() + 36) % 24) - 12; // Etc/GMT+3 é 3 horas A MENOS que a de Londres
    await nav.enviar('Emulation.setTimezoneOverride', { timezoneId: falta === 0 ? 'Etc/GMT' : `Etc/GMT${falta > 0 ? '-' : '+'}${Math.abs(falta)}` });
    await abrirPreso(site, nav, ses, '/chat');
    const antes = await ses.js(titulo);
    assert.equal(antes, `${hora >= 5 && hora < 12 ? 'Bom dia' : hora >= 12 && hora < 18 ? 'Boa tarde' : 'Boa noite'}! Como posso ajudar?`, `às ${hora}h`);
    site.abrir();
    await ses.esperar(PRONTA, 20000);
    assert.equal(await ses.js(titulo), antes, `às ${hora}h, depois dos scripts`);
  }
});

test('quem pode ter algo guardado não vê a tela de quem chega: a parte espera invisível, e o que está fazendo aparece', { skip: pular, timeout: 120000 }, async (t) => {
  const site = await publicar(t);
  const { nav, ses } = await navegador(t);
  const visto = (sel) => `getComputedStyle(document.querySelector(${JSON.stringify(sel)})).visibility`;
  // um endereço que pede outra parte da página vale como "já esteve aqui" (o mesmo caminho de quem volta)
  for (const [pagina, sel] of [['/estudo', '#lista-vazia'], ['/dia', '#conectar'], ['/web', '#sem-chave'], ['/chat', '#vazio-chave'], ['/voz', '#painel .chave'], ['/biblia', '#sem-biblia'], ['/chaves', '#gemini-estado'], ['/bichinho', '#humor']]) {
    await abrirPreso(site, nav, ses, `${pagina}#x`);
    assert.equal(await ses.js(visto(sel)), 'hidden', `${pagina}: ${sel} espera`);
    assert.equal(await ses.js(visto('header')), 'visible', `${pagina}: o topo já aparece`);
    if (pagina === '/dia') assert.equal(await ses.js(visto('#status')), 'visible', 'o "Lendo…" aparece enquanto o resto espera');
    site.abrir();
    await ses.esperar(PRONTA, 20000);
    assert.equal(await ses.js(visto(sel)), 'visible', `${pagina}: depois, aparece`);
  }
});

test('de volta com o app instalado (o service worker) e coisas guardadas: a página abre certa, sem pular', { skip: pular, timeout: 120000 }, async (t) => {
  const site = await publicar(t, { app: true });
  const { ses } = await navegador(t);
  await ses.abrir(`${site.base}/estudo`, { espera: 0 });
  await ses.esperar('navigator.serviceWorker.controller !== null', 30000);
  await ses.js(`(() => { const e = window.__estudo; const N = window.EstudoNucleo;
    const b = N.novoBaralho ? null : null; void b;
    e.usar({ v: 1, baralhos: [{ id: 'b1', nome: 'História do Brasil', cartoes: [{ id: 'c1', frente: 'Quando foi a Independência?', verso: '1822' }] }] }); return true; })()`);
  for (const pagina of ['/estudo', '/bichinho', '/dia', '/chat', '/voz', '/web', '/chaves', '/biblia', '/musica', '/treino', '/automacoes']) {
    await ses.abrir(`${site.base}${pagina}`, { espera: 0 });
    await ses.esperar(PRONTA, 20000);
    await A.dormir(200);
    assert.equal(await ses.js("document.documentElement.classList.contains('primeira-visita')"), false, `${pagina}: não é a primeira visita`);
    const p = await naPagina(ses, pulos);
    assert.ok(p.soma <= 0.01, `${pagina} pulou ${p.soma.toFixed(3)}: ${JSON.stringify(p.lista)}`);
    if (pagina === '/estudo') {
      assert.match(await ses.js("document.getElementById('baralhos').textContent"), /História do Brasil/);
      assert.equal(await ses.js("document.getElementById('lista-vazia').hidden"), true);
    }
  }
});

test('a chave que a pessoa já digitava no cartão que veio na página continua lá quando os scripts chegam (chat e voz)', { skip: pular, timeout: 60000 }, async (t) => {
  const site = await publicar(t);
  const { nav, ses } = await navegador(t);
  for (const pagina of ['/chat', '/voz']) {
    await abrirPreso(site, nav, ses, pagina);
    assert.equal(await ses.js("document.querySelectorAll('.chave').length"), 1);
    assert.equal(await ses.js("document.querySelector('.chave [type=submit]').disabled"), true, 'sem os scripts, o botão ainda não funciona, e mostra isso');
    await ses.js("document.querySelector('.chave-campo').focus()");
    await nav.enviar('Input.insertText', { text: CHAVE });
    site.abrir();
    await ses.esperar(PRONTA, 20000);
    assert.equal(await ses.js("document.querySelectorAll('.chave').length"), 1, `${pagina}: um cartão só`);
    assert.equal(await ses.js("document.querySelector('.chave-campo').value"), CHAVE, `${pagina}: o que foi digitado fica`);
    assert.equal(await ses.js("document.querySelector('.chave [type=submit]').disabled"), false);
  }
});

test('os desenhos que já vêm na página são os que ela mesma faria: a primeira categoria das funções, igual letra por letra, e o bichinho', { skip: pular, timeout: 60000 }, async (t) => {
  const site = await publicar(t);
  const { nav, ses } = await navegador(t);
  await abrirPreso(site, nav, ses, '/funcoes');
  const abertas = "[...document.querySelectorAll('#categorias > details[open]')].map((d) => d.innerHTML)";
  const titulos = "[...document.querySelectorAll('#categorias > details > summary')].map((s) => s.outerHTML)";
  const antes = [await ses.js(abertas), await ses.js(titulos), await ses.js("document.getElementById('resumo').textContent")];
  assert.equal(antes[0].length, 1);
  assert.equal(antes[1].length, require('../src/site/publico/funcoes-nucleo').CATEGORIAS.length);
  await ses.js("window.__primeira = document.querySelector('#categorias > details'); __primeira.querySelector('a.funcao').focus()");
  site.abrir();
  await ses.esperar(PRONTA, 20000);
  assert.deepEqual([await ses.js(abertas), await ses.js(titulos), await ses.js("document.getElementById('resumo').textContent")], antes);
  assert.ok(await ses.js("document.querySelectorAll('#categorias .funcao').length") > 40, 'e as outras categorias chegam com os scripts');
  // v0.116.0: a que veio pronta não é trocada por outra igual (quem estava nela com o Tab, ou com o dedo, continua), e a busca vale nela
  assert.deepEqual(await ses.js("[document.querySelector('#categorias > details') === __primeira, document.activeElement === __primeira.querySelector('a.funcao')]"), [true, true]);
  const buscar = (q) => ses.js(`(() => { const b = document.getElementById('busca'); b.value = ${JSON.stringify(q)}; b.dispatchEvent(new Event('input')); return [[...__primeira.querySelectorAll('li')].filter((x) => !x.hidden).length, [...__primeira.querySelectorAll('section')].filter((x) => !x.hidden).length, __primeira.hidden]; })()`);
  const tudo = await buscar('');
  const nome = await ses.js("[...__primeira.querySelectorAll('a.funcao strong')].at(-1).textContent"); // (o da primeira é também o da categoria inteira)
  const [linhas, secoes, escondida] = await buscar(nome);
  assert.ok(linhas >= 1 && linhas < tudo[0] && secoes >= 1 && !escondida, `${nome}: ${linhas} de ${tudo[0]}`);
  assert.deepEqual(await buscar('nada com este nome'), [0, 0, true]);
  assert.deepEqual([await buscar(''), tudo[2]], [tudo, false]);

  // o professor do xadrez: a frase que veio na página fica; quando ele tem o que dizer, ela sai, e volta depois
  await abrirPreso(site, nav, ses, '/xadrez');
  await ses.js("window.__frase = document.querySelector('.professor-vazio')");
  site.abrir();
  await ses.esperar(PRONTA, 20000);
  await ses.esperar('window.__xadrez && document.querySelectorAll(".casa").length === 64');
  assert.equal(await ses.js("document.querySelector('.professor-vazio') === __frase"), true);
  await ses.js("document.getElementById('btn-dica').click()");
  await ses.esperar("!document.querySelector('.professor-vazio') && /Dica/.test(document.getElementById('professor').textContent)");
  await ses.js("window.__xadrez.comecar({ modo: 'dois' })");
  await ses.esperar("/^Dois jogadores/.test((document.querySelector('#professor > .professor-vazio:only-child') || {}).textContent)");

  await abrirPreso(site, nav, ses, '/bichinho');
  const partes = "[...document.querySelectorAll('#btn-tuim svg > g')].map((g) => g.childElementCount)";
  const [fundo, corpo] = await ses.js(partes);
  assert.ok(fundo >= 1 && corpo >= 8, `o bichinho já está desenhado (${fundo}, ${corpo})`);
  site.abrir();
  await ses.esperar(PRONTA, 20000);
  assert.deepEqual((await ses.js(partes)).slice(0, 1), [fundo]);
});

test('papel: o "document" da montagem escreve HTML escapado, e recusa o que a CSP recusaria', () => {
  const doc = papel();
  const a = doc.createElement('a');
  a.className = 'x "y"';
  a.setAttribute('href', '/a?b=1&c=<2>');
  a.append('1 < 2 & "aspas"', doc.createElement('br'));
  assert.equal(String(a), '<a class="x &quot;y&quot;" href="/a?b=1&amp;c=&lt;2&gt;">1 &lt; 2 &amp; "aspas"<br></a>');
  const d = doc.createElement('details');
  d.setAttribute('open', '');
  d.textContent = '<script>';
  d.replaceChildren('oi');
  assert.equal(String(d), '<details open>oi</details>');
  for (const nome of ['onclick', 'ONload', 'style', 'a b', '"']) assert.throws(() => a.setAttribute(nome, 'x'), /não entra/, nome);
  assert.throws(() => doc.createElement('a><script'), /não é um elemento/);
});

test('um arquivo que não chega: a página abre de novo sozinha, uma vez; se faltar outra vez, diz o que houve e deixa tentar', { skip: pular, timeout: 120000 }, async (t) => {
  const site = await publicar(t);
  const { nav, ses } = await navegador(t);
  const aberturas = (nome) => site.pedidos.filter((n) => n === nome).length;
  const AVISO = "document.getElementById('aviso-pela-metade')";
  const inteira = async (caminho, prova) => { await ses.esperar(`location.pathname === ${JSON.stringify(caminho)} && ${PRONTA} && ${prova}`, 20000); await A.dormir(200); assert.equal(await ses.js(`Boolean(${AVISO})`), false, caminho); };

  // faltou uma vez (o servidor falhou, ou o arquivo veio vazio): ninguém precisa fazer nada
  for (const [caminho, pagina, arquivo, como] of [['/chat', 'chat.html', 'resposta-nucleo.js', 'erro'], ['/xadrez', 'xadrez.html', 'resposta-nucleo.js', 'vazio'], ['/estudo', 'estudo.html', 'sistema.css', 'erro'], ['/treino', 'treino.html', 'treino.css', 'vazio']]) {
    site.pedidos.length = 0;
    site.ruins.set(arquivo, { vezes: 1, como });
    await nav.enviar('Page.navigate', { url: `${site.base}${caminho}` });
    await inteira(caminho, 'window.GeminiMelhorar && window.GeminiSite');
    assert.equal(aberturas(pagina), 2, `${caminho}: abriu de novo uma vez`);
  }

  // falta sempre: não fica abrindo sem parar, e o aviso aparece por cima do que a página tem
  site.pedidos.length = 0;
  site.ruins.set('comum.js', { vezes: 99, como: 'erro' });
  await nav.enviar('Page.navigate', { url: `${site.base}/musica` });
  await ses.esperar(`Boolean(${AVISO})`);
  await A.dormir(300);
  assert.equal(aberturas('musica.html'), 2);
  assert.match(await ses.js(`${AVISO}.textContent`), /^Esta página não abriu inteira: um arquivo dela não chegou/);
  assert.equal(await ses.js("getComputedStyle(document.querySelector('.espera')).visibility"), 'visible', 'o que esperava os scripts aparece');
  for (const tema of ['light', 'dark']) { // o aviso passa na mesma auditoria das páginas
    await ses.emular(A.TELAS.pequeno, tema);
    assert.deepEqual((await naPagina(ses, A.auditar)).filter((p) => /aviso-pela-metade|Abrir de novo|Fechar este aviso|sai da tela|rola para o lado/.test(p)), [], tema);
  }
  await ses.emular(A.TELAS.celular, 'light');
  site.ruins.clear();
  await ses.js(`${AVISO}.querySelector('button').click()`);
  await inteira('/musica', 'window.GeminiSite');
  assert.equal(aberturas('musica.html'), 3);

  // a pessoa já estava escrevendo quando o arquivo falhou: nada de abrir de novo por cima do texto dela
  site.pedidos.length = 0;
  site.fechar();
  site.ruins.set('segredos-nucleo.js', { vezes: 1, como: 'erro' });
  await nav.enviar('Page.navigate', { url: `${site.base}/voz` });
  await ses.esperar(`location.pathname === '/voz' && document.readyState !== 'loading' && document.querySelector('.chave-campo')`);
  await ses.js(`document.querySelector('.chave-campo').value = ${JSON.stringify(CHAVE)}`);
  site.abrir();
  await ses.esperar(`Boolean(${AVISO})`, 20000);
  assert.equal(aberturas('voz.html'), 1);

  // depois de aberta, um arquivo que a página carrega mais tarde não faz nada disso
  site.ruins.clear();
  await nav.enviar('Page.navigate', { url: `${site.base}/plugins` });
  await inteira('/plugins', 'window.GeminiSite');
  site.pedidos.length = 0;
  site.ruins.set('model3d-web.js', { vezes: 1, como: 'erro' });
  await ses.js("new Promise((ok) => { const s = document.createElement('script'); s.src = '/model3d-web.js'; s.onerror = () => ok(true); document.head.append(s); })");
  await ses.js("setTimeout(() => { throw new Error('de teste'); }, 0)");
  await A.dormir(300);
  assert.equal(aberturas('plugins.html'), 0);
  assert.equal(await ses.js(`Boolean(${AVISO})`), false);
});
