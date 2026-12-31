'use strict';
// v0.115.0: a escolha do tema na tela, num Chrome/Chromium de verdade: a escolha vale em todas as páginas e desde o primeiro
// desenho, a barra do navegador acompanha, outra aba acompanha, "automático" segue o aparelho, e cada página passa na auditoria
// com o tema CONTRÁRIO ao do aparelho (é aí que uma cor esquecida aparece).
const D = require('./webDeMentira'); // antes de tudo: ele cria a pasta pessoal do teste
const test = require('node:test');
const assert = require('node:assert/strict');
const { pular, HOME, abrir, servir, ir, recarregar, js, esperar } = D;
const A = require('./auditoriaPagina');
const wc = require('../src/webCommands');

const doAparelho = (nav, tema) => nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }] });
/** Claro ou escuro, pelo fundo que a página pinta de verdade. */
const NA_TELA = `(() => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--fundo').trim(); c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return r + g + b < 200 ? 'escuro' : 'claro'; })()`;
const naTela = (nav) => js(nav, NA_TELA);
const barra = (nav) => js(nav, '[...document.querySelectorAll("meta[name=theme-color]")].filter((m) => matchMedia(m.media).matches).map((m) => m.content)');
const escolher = (nav, valor) => js(nav, `document.querySelector('input[name="tema"][value="${valor}"]').click()`);
// o tema em que a página estava quando o corpo dela começou a existir (antes disso nada foi desenhado)
const NO_COMECO = 'new MutationObserver((_, o) => { if (!document.body) return; o.disconnect(); window.__noComeco = document.documentElement.dataset.tema || ""; }).observe(document, { childList: true, subtree: true });';

test('a escolha vale na hora, em toda página, desde o primeiro desenho e nas outras abas; "automático" volta a seguir o aparelho', { skip: pular, timeout: 90000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/`, { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: NO_COMECO });
  await doAparelho(nav, 'light');
  await recarregar(nav);
  assert.equal(await naTela(nav), 'claro');
  assert.deepEqual(await barra(nav), ['#ffffff']);
  assert.equal(await js(nav, 'document.querySelector(\'input[name="tema"]:checked\').value'), '', 'de fábrica, o do aparelho');

  await escolher(nav, 'escuro');
  assert.equal(await naTela(nav), 'escuro');
  assert.equal(await js(nav, 'getComputedStyle(document.documentElement).colorScheme'), 'dark', 'as barras de rolagem e os campos do navegador também');
  assert.deepEqual(await barra(nav), ['#141924']);
  for (const pagina of ['/estudo', '/xadrez', '/musica', '/web', '/aovivo']) {
    await ir(nav, `${base}${pagina}`);
    assert.deepEqual([await js(nav, 'window.__noComeco'), await naTela(nav), await barra(nav)], ['escuro', 'escuro', ['#141924']], pagina);
  }
  // nos Ajustes da versão web, a mesma escolha
  await ir(nav, `${base}/web#ajustes`);
  assert.equal(await js(nav, 'document.querySelector(\'input[name="tema"]:checked\').value'), 'escuro');
  await escolher(nav, 'claro');
  await doAparelho(nav, 'dark');
  assert.equal(await naTela(nav), 'claro', 'o claro escolhido num aparelho escuro');
  await ir(nav, `${base}/`);
  assert.deepEqual([await js(nav, 'window.__noComeco'), await naTela(nav), await js(nav, 'document.querySelector(\'input[name="tema"]:checked\').value')], ['claro', 'claro', 'claro']);
  // outra aba trocou
  await js(nav, 'localStorage.setItem("gc-tema", "escuro"); window.dispatchEvent(new StorageEvent("storage", { key: "gc-tema" }))');
  assert.deepEqual([await naTela(nav), await js(nav, 'document.querySelector(\'input[name="tema"]:checked\').value')], ['escuro', 'escuro']);
  // automático: o do aparelho, na hora em que ele muda
  await escolher(nav, '');
  assert.equal(await js(nav, 'localStorage.getItem("gc-tema")'), null);
  assert.equal(await naTela(nav), 'escuro');
  await doAparelho(nav, 'light');
  assert.equal(await naTela(nav), 'claro');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('no site do aparelho, a mesma escolha: a página do comando também abre no tema guardado', { skip: pular, timeout: 60000 }, async (t) => {
  const { criarServidorSite } = require('../src/site/servidor');
  const s = criarServidorSite({ pasta: HOME, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => { s.servidor.close(); s.servidor.closeAllConnections(); });
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: NO_COMECO });
  await doAparelho(nav, 'dark');
  await esperar(nav, 'document.readyState === "complete"');
  assert.equal(await naTela(nav), 'escuro');
  await escolher(nav, 'claro');
  for (const pagina of ['/estudo', '/plugins', '/bichinho']) { // (o modo voz do aparelho, "/", é escuro sempre: a esfera)
    await ir(nav, `http://127.0.0.1:${s.servidor.address().port}${pagina}`);
    assert.deepEqual([await js(nav, 'window.__noComeco'), await naTela(nav)], ['claro', 'claro'], pagina);
  }
});

const paginas = Object.keys(wc.PAGINAS_DO_SITE).filter((n) => n !== 'chat.html').map((n) => (n === 'index.html' ? '/' : `/${n.replace(/\.html$/, '')}`)).concat('/web');
for (const [escolhido, aparelho] of [['escuro', 'light'], ['claro', 'dark']]) {
  test(`o tema ${escolhido} num aparelho ${aparelho === 'dark' ? 'escuro' : 'claro'}: todas as páginas da versão web passam na auditoria`, { skip: pular, timeout: 150000 }, async (t) => {
    const base = await servir(t);
    const problemas = [];
    const fila = [...paginas];
    const uma = async () => {
      const nav = await abrir(`${base}/funcoes`);
      try {
        await js(nav, `localStorage.setItem('gc-tema', '${escolhido}')`);
        const ses = A.criarSessao(nav);
        for (let p = fila.shift(); p; p = fila.shift()) {
          await ses.emular(A.TELAS.celular, aparelho);
          await ses.abrir(`${base}${p}`);
          assert.equal(await naTela(nav), p === '/voz' ? 'escuro' : escolhido, p); // (o modo voz é escuro sempre: a esfera)
          problemas.push(...(await ses.problemas()).filter(A.menosODaCentral).map((x) => `${p}: ${x}`));
        }
      } finally { await nav.fechar(); }
    };
    await Promise.all([uma(), uma()]);
    assert.deepEqual(problemas, []);
  });
}
