'use strict';
// v0.115.0: a pessoa escolhe o tema (claro, escuro ou o do aparelho). Aqui, sem navegador: a folha de estilo que sai com a
// escolha (mesmo peso, mesmas linhas), o tema.js (o que ele guarda, a cor da barra) e cada página, que o carrega antes de tudo.
// O resultado na tela está em tests/temaNavegador.test.js.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const { comEscolhaDeTema } = require('../src/site/temaDaFolha');
const wc = require('../src/webCommands');

const PUBLICO = path.join(__dirname, '..', 'src', 'site', 'publico');
const DA_WEB = path.join(__dirname, '..', 'src', 'web', 'publico');
const folhas = [PUBLICO, DA_WEB].flatMap((p) => fs.readdirSync(p).filter((n) => n.endsWith('.css')).map((n) => path.join(p, n)));

test('a folha: a parte do escuro vale no aparelho escuro (menos com o claro escolhido) e com o escuro escolhido, com o mesmo peso', () => {
  const css = 'a { b: c; }\n@media (prefers-color-scheme: dark) {\n  :root { --fundo: #000; }\n  .x, .y > .z { color: red; /* nota */ }\n}\n.fim { d: e; }\n';
  const saida = comEscolhaDeTema(css);
  assert.equal(saida, 'a { b: c; }\n'
    + '@media (prefers-color-scheme: dark) { :root:where(:not([data-tema="claro"])) { --fundo: #000; } :where(:root:not([data-tema="claro"])) .x, :where(:root:not([data-tema="claro"])) .y > .z { color: red; } }\n\n\n'
    + ' :root:where([data-tema="escuro"]) { --fundo: #000; } :where(:root[data-tema="escuro"]) .x, :where(:root[data-tema="escuro"]) .y > .z { color: red; }\n.fim { d: e; }\n');
  assert.equal(comEscolhaDeTema('.a { b: c; }'), '.a { b: c; }', 'sem parte do escuro, nada muda');
  // o que ela não sabe repetir para o build, em vez de sair errado
  assert.throws(() => comEscolhaDeTema('@media (prefers-color-scheme: dark) { @supports (x: y) { a { b: c; } } }'), /só cabem regras simples/);
  assert.throws(() => comEscolhaDeTema('@media (prefers-color-scheme: dark) { a { b: c; }'), /não fecha/);
});

test('todas as folhas do site e da versão web saem com a escolha, sem trocar uma linha de lugar', () => {
  let comEscuro = 0;
  for (const arq of folhas) {
    const css = fs.readFileSync(arq, 'utf8');
    const saida = comEscolhaDeTema(css);
    assert.equal(saida.split('\n').length, css.split('\n').length, `${path.basename(arq)}: as linhas`);
    const partes = css.split('@media (prefers-color-scheme: dark) {').length - 1;
    assert.equal((css.match(/prefers-color-scheme:\s*dark/g) || []).length, partes, `${path.basename(arq)}: escrita de um jeito só`);
    if (!partes) { assert.equal(saida, css); continue; }
    comEscuro++;
    assert.ok(saida.includes('[data-tema="escuro"]') && saida.includes(':not([data-tema="claro"])'), arq);
    // o :where() não pesa: uma regra que ganhava de outra continua ganhando
    assert.equal((saida.match(/\[data-tema=/g) || []).length, (saida.match(/:where\([^()]*(?:\([^()]*\))?\)/g) || []).filter((w) => w.includes('data-tema')).length, `${path.basename(arq)}: a condição sempre dentro de um :where()`);
  }
  assert.ok(comEscuro >= 10, String(comEscuro));
  const web = wc.arquivosDaWeb();
  for (const n of ['sistema.css', 'chat.css', 'xadrez.css']) assert.match(String(web[n]), /\[data-tema="escuro"\]/, `${n} na versão web`);
});

test('cada página carrega o tema antes do primeiro desenho: o último da <head>, sem "defer"; o design sozinho (um arquivo só) segue o aparelho', () => {
  for (const n of fs.readdirSync(PUBLICO).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(PUBLICO, n), 'utf8');
    if (n === 'widget.html') { assert.doesNotMatch(html, /tema\.js/); continue; } // (o motor escondido do widget do Android)
    assert.ok(html.includes('<script src="/tema.js"></script>\n</head>'), n);
    assert.equal(html.split('/tema.js').length, 2, n);
  }
  const web = wc.arquivosDaWeb();
  assert.match(String(web['web-inicio.js']), /GeminiTema/, 'na versão web, dentro do web-inicio.js');
  assert.equal(web['tema.js'], undefined);
});

/** O tema.js numa página de mentira: o que está guardado, o tema do aparelho e as duas cores da barra do navegador. */
function pagina({ guardado = null, escuro = false, semGuardar = false } = {}) {
  const loja = new Map(guardado === null ? [] : [['gc-tema', guardado]]);
  const ouvintes = {};
  const doAparelho = { matches: escuro, addEventListener: (_, f) => { doAparelho.mudou = f; } };
  const barras = [{ media: '(prefers-color-scheme: light)', content: '#ffffff' }, { media: '(prefers-color-scheme: dark)', content: '#141924' }];
  const raiz = { dataset: {} };
  const eventos = [];
  const recusa = () => { throw new Error('sem armazenamento'); };
  const window = {
    matchMedia: () => doAparelho,
    addEventListener: (n, f) => { ouvintes[n] = f; },
    dispatchEvent: (e) => { eventos.push(e.type); },
  };
  vm.runInNewContext(fs.readFileSync(path.join(PUBLICO, 'tema.js'), 'utf8'), {
    window, document: { documentElement: raiz, querySelectorAll: () => barras },
    Event: class { constructor(t) { this.type = t; } },
    localStorage: semGuardar ? { getItem: recusa, setItem: recusa, removeItem: recusa } : { getItem: (k) => (loja.has(k) ? loja.get(k) : null), setItem: (k, v) => loja.set(k, v), removeItem: (k) => loja.delete(k) },
  });
  return { T: window.GeminiTema, raiz, barras, loja, eventos, ouvintes, doAparelho, cores: () => barras.map((b) => b.content) };
}

test('o tema.js: usa o que a pessoa escolheu, a barra do navegador acompanha, "automático" segue o aparelho, e um valor estranho não vale', () => {
  const novo = pagina({ escuro: true });
  assert.deepEqual([novo.T.ler(), novo.T.escuro(), novo.raiz.dataset.tema], ['', true, undefined]);
  novo.T.por('claro');
  assert.deepEqual([novo.T.ler(), novo.T.escuro(), novo.raiz.dataset.tema, novo.loja.get('gc-tema')], ['claro', false, 'claro', 'claro']);
  assert.deepEqual(novo.cores(), ['#ffffff', '#ffffff'], 'com um tema escolhido, a cor dele nas duas');
  novo.T.por('escuro');
  assert.deepEqual(novo.cores(), ['#141924', '#141924']);
  novo.T.por('');
  assert.deepEqual([novo.T.ler(), novo.raiz.dataset.tema, novo.loja.has('gc-tema')], ['', undefined, false]);
  assert.deepEqual(novo.cores(), ['#ffffff', '#141924'], 'de volta às do aparelho');
  // o aparelho trocou: só avisa quem segue ele
  const antes = novo.eventos.length;
  novo.doAparelho.mudou();
  assert.equal(novo.eventos.length, antes + 1);
  novo.T.por('escuro');
  const depois = novo.eventos.length;
  novo.doAparelho.mudou();
  assert.equal(novo.eventos.length, depois);
  // outra aba trocou (ou apagou tudo)
  novo.loja.set('gc-tema', 'claro');
  novo.ouvintes.storage({ key: 'outra-coisa' });
  assert.equal(novo.T.ler(), 'escuro');
  novo.ouvintes.storage({ key: 'gc-tema' });
  assert.equal(novo.T.ler(), 'claro');
  novo.loja.clear();
  novo.ouvintes.storage({ key: null });
  assert.equal(novo.T.ler(), '');

  assert.equal(pagina({ guardado: 'escuro' }).raiz.dataset.tema, 'escuro', 'já na abertura');
  for (const estranho of ['dark', '__proto__', '"><script>', '']) assert.equal(pagina({ guardado: estranho }).raiz.dataset.tema, undefined, estranho);
  novo.T.por('__proto__');
  assert.deepEqual([novo.T.ler(), novo.loja.has('gc-tema')], ['', false]);
  // sem armazenamento (uma aba fechada demais): vale até a página fechar
  const fechado = pagina({ semGuardar: true });
  fechado.T.por('escuro');
  assert.deepEqual([fechado.T.ler(), fechado.raiz.dataset.tema], ['escuro', 'escuro']);
});
