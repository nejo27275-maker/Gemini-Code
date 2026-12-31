'use strict';
// v0.113.0: o visual novo num navegador de verdade, na versão web. As fotos eu olhei; aqui fica o que ele FAZ:
//   - Criar site: uma ideia pronta vai para o campo e nada é mandado; o que a pessoa escreveu não se perde;
//   - soltar um arquivo na área dele abre (editor, Arquivos), e fora dela a página não vai embora;
//   - Oficina: no computador as ferramentas ficam numa coluna, e as setas para cima e para baixo trocam;
//   - Aliados: um pronto é criado com um toque, com o nome como se lê;
//   - o chat: com poucas conversas as Funções já vêm abertas na gaveta, e quem fecha fica com elas fechadas;
//   - a capa: no celular, o texto usa a largura toda; duas colunas só quando há o que pôr na segunda.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-visual-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const wc = require('../src/webCommands');
const A = require('./auditoriaPagina');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

/** Um navegador novo (sem nada guardado) com a versão web aberta em `caminho`. */
async function abrirWeb(t, tela = 'celular', antesDeTudo = '') {
  const s = wc.criarServidor();
  const servidor = s.servidor || s;
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  t.after(() => { servidor.closeAllConnections(); servidor.close(); });
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = A.criarSessao(nav);
  await ses.emular(A.TELAS[tela], 'light');
  if (antesDeTudo) await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: antesDeTudo });
  // nada desta prova pode sair para o Google
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__saiu = []; const f = window.fetch; window.fetch = (u, o) => { const e = String((u && u.url) || u); if (!e.startsWith("/") && !e.startsWith(location.origin)) window.__saiu.push(e); return f(u, o); };' });
  const ir = async (caminho) => {
    await nav.enviar('Page.navigate', { url: `${base}${caminho}` });
    await ses.esperar(`location.pathname === ${JSON.stringify(caminho)} && document.readyState === 'complete' && document.documentElement.dataset.pronta === 'sim'`, 20000);
  };
  return { ses, js: ses.js, ir };
}
const clicar = (js, seletor) => js(`document.querySelector(${JSON.stringify(seletor)}).click()`);

/* global document, DataTransfer, DragEvent, File, atob, getComputedStyle */
/** Arrasta um arquivo de mentira até `seletor` (do jeito que o navegador avisa) e, com `soltar`, solta. */
function arrastar(seletor, nome, tipo, base64, soltar) {
  const alvo = document.querySelector(seletor);
  const dados = new DataTransfer();
  dados.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], nome, { type: tipo }));
  const mandar = (t) => { const e = new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dados }); alvo.dispatchEvent(e); return e.defaultPrevented; };
  mandar('dragenter');
  const emCima = { destaque: alvo.dataset.soltando === 'true', aceita: mandar('dragover') };
  if (!soltar) { mandar('dragleave'); return { ...emCima, depois: alvo.dataset.soltando || '' }; }
  return { ...emCima, segurou: mandar('drop'), depois: alvo.dataset.soltando || '' };
}
const naPagina = (js, f, ...args) => js(`(${f.toString()})(${args.map((a) => JSON.stringify(a)).join(', ')})`);

/** Um WAV de meio segundo (um tom), para o editor abrir. */
function wav(segundos = 0.5, taxa = 8000) {
  const n = Math.round(segundos * taxa);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(taxa, 24); b.writeUInt32LE(taxa * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 440 * i) / taxa)), 44 + i * 2);
  return b;
}

test('Criar site: uma ideia pronta vai para o campo sem mandar nada, outra entra no lugar dela, e o texto da pessoa fica', { skip: pular, timeout: 90000 }, async (t) => {
  const { js, ir, ses } = await abrirWeb(t);
  await ir('/web');
  const pedidos = await js('[...document.querySelectorAll("#ideias [data-pedido]")].map((b) => b.dataset.pedido)');
  assert.equal(pedidos.length, 6);
  assert.equal(new Set(pedidos).size, 6);
  const toque = (i) => js(`document.querySelectorAll("#ideias [data-pedido]")[${i}].click()`);
  const campo = () => js('document.getElementById("site-pedido").value');
  await toque(0);
  assert.equal(await campo(), pedidos[0]);
  assert.equal(await js('document.activeElement.id'), 'site-pedido', 'o cursor vai para o campo: a pessoa muda o que quiser');
  await toque(3);
  assert.equal(await campo(), pedidos[3], 'uma ideia no lugar da outra, e não uma embaixo da outra');
  await js('document.getElementById("site-pedido").value = "Um site do meu time"');
  await toque(1);
  assert.equal(await campo(), `Um site do meu time\n${pedidos[1]}`);
  await toque(2);
  assert.equal(await campo(), `Um site do meu time\n${pedidos[1]}\n${pedidos[2]}`);
  assert.deepEqual(await js('window.__saiu'), [], 'nenhum pedido saiu');
  assert.deepEqual(await ses.problemas(), []);
});

test('soltar um arquivo: a área fica em destaque, ele abre no editor e em Arquivos, e solto fora a página continua', { skip: pular, timeout: 120000 }, async (t) => {
  const { js, ir, ses } = await abrirWeb(t, 'computador');
  await ir('/editor');
  const som = wav().toString('base64');
  assert.deepEqual(await naPagina(js, arrastar, '#soltar', 'tom.wav', 'audio/wav', som, false), { destaque: true, aceita: true, depois: '' }, 'passou por cima e foi embora');
  await js('window.__antes = true');
  assert.deepEqual(await naPagina(js, arrastar, 'body', 'tom.wav', 'audio/wav', som, true), { destaque: false, aceita: true, segurou: true, depois: '' }, 'solto fora da área, o navegador não abre o arquivo no lugar da página');
  assert.equal(await js('document.getElementById("soltar-nome").textContent'), 'Escolher vídeo ou áudio');
  assert.equal((await naPagina(js, arrastar, '#soltar', 'tom.wav', 'audio/wav', som, true)).depois, '');
  await ses.esperar('document.getElementById("soltar-nome").textContent === "Trocar o arquivo"');
  await ses.esperar('[...document.querySelectorAll("video, audio")].some((m) => m.duration > 0.4 && m.duration < 0.6)');
  assert.equal(await js('window.__antes === true && location.pathname'), '/editor');

  await ir('/arquivos');
  const texto = Buffer.from('ola do arquivo solto\n').toString('base64');
  await naPagina(js, arrastar, '#rev-soltar', 'nota.txt', 'text/plain', texto, true);
  await ses.esperar('/nota\\.txt/.test(document.querySelector("main").innerText)');
  assert.deepEqual(await js('window.__saiu'), [], 'o arquivo não saiu do navegador');
  assert.deepEqual(await ses.problemas(), []);
});

test('Oficina: no computador as ferramentas ficam numa coluna e as setas para cima e para baixo trocam; no celular, numa linha', { skip: pular, timeout: 90000 }, async (t) => {
  const { js, ir, ses } = await abrirWeb(t, 'computador');
  await ir('/oficina');
  const abas = () => js(`(() => { const a = [...document.querySelectorAll('#abas [role=tab]')]; const r = a.map((x) => x.getBoundingClientRect()); return {
    escolhida: a.findIndex((x) => x.getAttribute('aria-selected') === 'true'), foco: a.indexOf(document.activeElement), total: a.length,
    orientacao: document.getElementById('abas').getAttribute('aria-orientation'), emColuna: r[1].top > r[0].top + 10 && Math.abs(r[1].left - r[0].left) < 2 }; })()`);
  let a = await abas();
  assert.deepEqual([a.orientacao, a.emColuna, a.escolhida], ['vertical', true, 0]);
  await js("document.querySelectorAll('#abas [role=tab]')[0].focus()");
  await ses.tecla('ArrowDown');
  a = await abas();
  assert.deepEqual([a.escolhida, a.foco], [1, 1]);
  await ses.tecla('ArrowUp');
  await ses.tecla('ArrowUp');
  a = await abas();
  assert.deepEqual([a.escolhida, a.foco], [a.total - 1, a.total - 1], 'da primeira, para cima, vai à última');
  await ses.emular(A.TELAS.celular, 'light');
  await ses.esperar("document.getElementById('abas').getAttribute('aria-orientation') === 'horizontal'");
  assert.equal((await abas()).emColuna, false);
  assert.deepEqual(await ses.problemas(), []);
});

test('Aliados: um pronto tem o nome como se lê, o desenho dele, e entra nos seus com um toque', { skip: pular, timeout: 90000 }, async (t) => {
  const { js, ir, ses } = await abrirWeb(t);
  await ir('/aliados');
  await ses.esperar('document.querySelectorAll(".pronto").length > 5');
  const prontos = await js('[...document.querySelectorAll(".pronto")].map((li) => ({ nome: li.querySelector(".nota-texto").textContent, botao: li.querySelector("button").getAttribute("aria-label"), traco: li.querySelector(".ladrilho path").getAttribute("d") }))');
  for (const p of prontos) {
    assert.match(p.nome, /^\p{Lu}/u, `${p.nome}: com maiúscula`);
    assert.equal(p.botao, `Criar: ${p.nome}`);
  }
  assert.ok(new Set(prontos.map((p) => p.traco)).size >= prontos.length - 2, 'um desenho para cada um');
  assert.equal(await js('document.querySelectorAll("#meus > li").length'), 0);
  await clicar(js, '.pronto button[aria-label="Criar: Professor"]');
  await ses.esperar('/Pronto: professor está nos seus aliados/.test(document.querySelector("main").innerText)');
  await ses.esperar('/professor/i.test(document.getElementById("meus").textContent)');
  assert.equal(await js('[...document.querySelectorAll(".pronto .nota-texto")].some((p) => p.textContent === "Professor")'), false, 'o que já é seu sai dos prontos');
  assert.deepEqual(await js('window.__saiu'), []);
  assert.deepEqual(await ses.problemas(), []);
});

test('chat: com poucas conversas as Funções já vêm abertas na gaveta; quem fecha fica com elas fechadas', { skip: pular, timeout: 90000 }, async (t) => {
  const { js, ir, ses } = await abrirWeb(t);
  await ir('/chat');
  const aberta = () => js('document.getElementById("menu-funcoes").open');
  await clicar(js, '#btn-conversas');
  await ses.esperar('document.getElementById("btn-conversas").getAttribute("aria-expanded") === "true"');
  await ses.esperar('document.getElementById("menu-funcoes").open'); // quando a lista de conversas chega
  await new Promise((r) => { setTimeout(r, 450); }); // (quem fecha viu que elas abriram: um toque já a caminho não fecha)
  await clicar(js, '#menu-funcoes summary');
  assert.equal(await aberta(), false);
  await ses.tecla('Escape');
  await ses.esperar('document.getElementById("btn-conversas").getAttribute("aria-expanded") === "false"');
  await clicar(js, '#btn-conversas');
  await ses.esperar('document.getElementById("btn-conversas").getAttribute("aria-expanded") === "true"');
  assert.equal(await aberta(), false, 'a escolha da pessoa vale');
  assert.deepEqual(await ses.problemas(), []);
});

/** Na gaveta: o nome que quebra no meio de uma palavra ou não cabe, e quanto sobra para a lista de conversas. */
function gaveta() {
  const linhas = (e) => { const g = document.createRange(); g.selectNodeContents([...e.childNodes].find((n) => n.nodeType === 3 && n.data.trim())); return new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size; };
  const nomes = [...document.querySelectorAll('.lateral-funcoes .link-lateral span:not(.ladrilho), .escolha-tema label > span')].filter((e) => e.checkVisibility());
  return {
    quebrados: nomes.filter((e) => linhas(e) > e.textContent.trim().split(/\s+/).length || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()),
    colunas: new Set([...document.querySelectorAll('.lateral-funcoes-links .link-lateral')].filter((e) => e.checkVisibility()).map((e) => Math.round(e.getBoundingClientRect().left))).size,
    nomes: nomes.length, lista: Math.round(document.getElementById('lista-conversas').getBoundingClientRect().height),
    largura: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
}

test('a gaveta (v0.115.0): Funções e Ajustes, um aberto por vez; nenhum nome quebra nem é cortado em nove larguras; e as conversas continuam à vista num celular baixo', { skip: pular, timeout: 120000 }, async (t) => {
  const { js, ir, ses } = await abrirWeb(t);
  await ir('/chat');
  const abertos = () => js('["menu-funcoes", "menu-ajustes"].map((id) => document.getElementById(id).open)');
  for (const l of [320, 360, 390, 412, 768, 901, 1024, 1280, 1440]) {
    await ses.emular({ nome: String(l), width: l, height: 800, mobile: l < 600 }, 'light');
    await ir('/chat');
    if (l <= 900) { await clicar(js, '#btn-conversas'); await ses.esperar('document.getElementById("btn-conversas").getAttribute("aria-expanded") === "true"'); }
    for (const menu of ['menu-funcoes', 'menu-ajustes']) {
      // na gaveta do celular, sem conversas guardadas, as Funções se abrem sozinhas quando a lista chega; o resto, com o toque
      if (menu === 'menu-funcoes' && l <= 900) await ses.esperar('document.getElementById("menu-funcoes").open');
      else await clicar(js, `#${menu} summary`);
      assert.deepEqual(await abertos(), menu === 'menu-funcoes' ? [true, false] : [false, true], `${l}: abrir um fecha o outro`);
      const g = await naPagina(js, gaveta);
      assert.deepEqual([g.quebrados, g.largura], [[], false], `${menu} com ${l} px`);
      if (menu === 'menu-funcoes') assert.equal(g.colunas, 2, `com ${l} px`);
      assert.ok(g.nomes >= (menu === 'menu-funcoes' ? 18 : 5), `${menu} com ${l} px: ${g.nomes} nomes na tela`);
    }
  }
  // um celular baixo, com conversas guardadas: a lista não some atrás dos menus
  await js(`(async () => {
    const lista = [];
    for (let i = 0; i < 12; i++) {
      const c = { versao: 1, id: 'c_teste00_abcd12' + String(i).padStart(2, '0'), titulo: 'Uma conversa guardada, a de número ' + i, aliado: null, criadaEm: '2026-12-30T12:00:00.000Z', atualizadaEm: '2026-12-30T12:00:00.000Z', fixada: false, turnos: [], historico: [{ role: 'user', parts: [{ text: 'oi' }] }, { role: 'model', parts: [{ text: 'Olá!' }] }] };
      await GeminiWebBase.dados.guardar('conversa:' + c.id, c);
      lista.push(GeminiConversas.entradaDe(c));
    }
    await GeminiWebBase.dados.guardar('conversas', lista);
  })()`);
  await ses.emular({ nome: 'baixo', width: 363, height: 640, mobile: true }, 'dark');
  await ir('/chat');
  await clicar(js, '#btn-conversas');
  await ses.esperar('document.getElementById("btn-conversas").getAttribute("aria-expanded") === "true" && document.querySelectorAll("#lista-conversas .item-conversa").length === 12');
  assert.deepEqual(await abertos(), [false, false], 'com muitas conversas, a gaveta abre só com elas');
  for (const menu of ['menu-funcoes', 'menu-ajustes']) {
    await clicar(js, `#${menu} summary`);
    const { lista } = await naPagina(js, gaveta);
    assert.ok(lista >= 100, `${menu}: sobram ${lista} px para as conversas`);
  }
  assert.deepEqual(await ses.problemas(), []);
});

// v0.115.0: quem abria a gaveta antes de a lista chegar via as Funções abertas em cima das conversas ("não há nenhuma")
test('a gaveta aberta antes de a lista de conversas chegar espera por ela para abrir as Funções', { skip: pular, timeout: 90000 }, async (t) => {
  // a lista só responde quando a prova manda, com quantas conversas ela disser
  const LENTA = `(() => { let api; window.__lista = null; Object.defineProperty(window, 'GeminiWebApi', { configurable: true, get: () => api, set: (v) => { api = { ...v, pedir: async (caminho, ...resto) => {
    if (caminho !== '/api/conversas/lista') return v.pedir(caminho, ...resto);
    const quantas = await new Promise((ok) => { window.__lista = ok; });
    const conversas = Array.from({ length: quantas }, (_, i) => ({ id: 'c_teste00_abcd12' + String(i).padStart(2, '0'), titulo: 'Conversa ' + i, aliado: null, atualizadaEm: '2026-12-30T12:00:00.000Z', fixada: false }));
    return new Response(JSON.stringify({ conversas, atual: null }), { status: 200, headers: { 'content-type': 'application/json' } });
  } }; } }); })();`;
  const { js, ir, ses } = await abrirWeb(t, 'celular', LENTA);
  for (const [quantas, abre] of [[12, false], [2, true], [0, true]]) {
    await ir('/chat');
    await ses.esperar('typeof window.__lista === "function"');
    await clicar(js, '#btn-conversas');
    assert.equal(await js('document.getElementById("menu-funcoes").open'), false, 'ainda sem a lista, nada se abre sozinho');
    // a gaveta aberta pede a lista de novo: responde a última
    await js(`window.__lista(${quantas})`);
    await ses.esperar(`document.querySelectorAll("#lista-conversas .item-conversa").length === ${quantas} && document.getElementById("menu-funcoes").open === ${abre}`);
  }
  // v0.116.0: quem toca em "Funções" bem quando elas se abrem sozinhas queria abrir: elas ficam. Os toques seguintes abrem e fecham
  await ir('/chat');
  await ses.esperar('typeof window.__lista === "function"');
  await clicar(js, '#btn-conversas');
  const depois = await js(`(async () => {
    const menu = document.getElementById('menu-funcoes');
    window.__lista(0);
    while (!menu.open) await new Promise((r) => setTimeout(r, 0));
    const estados = [];
    for (let i = 0; i < 3; i++) { menu.querySelector('summary').click(); estados.push(menu.open); }
    return estados;
  })()`);
  assert.deepEqual(depois, [true, false, true]);
});

/** Onde está cada parte da capa e das colunas. */
function medidas() {
  const r = (e) => { const x = e.getBoundingClientRect(); return { x: Math.round(x.left), y: Math.round(x.top), l: Math.round(x.width), b: Math.round(x.bottom) }; };
  const capa = document.querySelector('.capa');
  const lado = document.querySelector('.com-lado > .lado');
  const primeiro = document.querySelector('.com-lado > :not(.lado):not([hidden])');
  return {
    capa: r(capa), desenho: r(capa.querySelector('.ladrilho')), titulo: r(capa.querySelector('.capa-titulo')), texto: r(capa.querySelector('.explica')),
    lado: lado && r(lado), primeiro: primeiro && r(primeiro), larga: document.documentElement.scrollWidth > document.documentElement.clientWidth, tela: document.documentElement.clientWidth,
    fundo: getComputedStyle(capa).backgroundImage,
  };
}

test('a capa: no celular o texto usa a largura toda; no computador fica ao lado do desenho, e as seções em duas colunas', { skip: pular, timeout: 120000 }, async (t) => {
  const { js, ir, ses } = await abrirWeb(t, 'pequeno');
  for (const p of ['/aliados', '/chaves', '/arquivos', '/aparelho']) {
    await ses.emular(A.TELAS.pequeno, 'light');
    await ir(p);
    let m = await naPagina(js, medidas);
    assert.match(m.fundo, /linear-gradient/, p);
    assert.ok(m.titulo.x > m.desenho.x + m.desenho.l && m.titulo.y < m.desenho.b, `${p}: o título ao lado do desenho`);
    assert.ok(m.texto.y >= m.desenho.b && m.texto.x === m.desenho.x && m.texto.l >= m.capa.l - 34, `${p}: o texto embaixo, na largura toda ${JSON.stringify(m)}`);
    assert.equal(m.larga, false, `${p}: nada passa da tela de 320`);
    if (m.lado) assert.ok(Math.abs(m.lado.x - m.primeiro.x) < 2, `${p}: uma coluna só no celular`);
    await ses.emular(A.TELAS.computador, 'light');
    m = await naPagina(js, medidas);
    assert.ok(m.texto.x === m.titulo.x && m.texto.x > m.desenho.x + m.desenho.l, `${p}: no computador o texto fica ao lado do desenho`);
    if (m.lado && m.lado.l) {
      assert.ok(m.lado.x > m.primeiro.x + m.primeiro.l && Math.abs(m.lado.l - m.primeiro.l) < 3, `${p}: duas colunas iguais ${JSON.stringify(m)}`);
      assert.ok(Math.abs(m.lado.y - m.primeiro.y) < 40, `${p}: as duas começam no alto`);
    }
    assert.equal(m.larga, false, p);
  }
  assert.deepEqual(await ses.problemas(), []);
});
