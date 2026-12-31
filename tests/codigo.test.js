'use strict';
// v0.115.0: as cores do código que a IA escreve (src/site/publico/codigo-nucleo.js), nas páginas e no terminal. O texto do
// código nunca muda, a cor de uma linha só depende das de cima, e um texto torto não trava nem lança.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/site/publico/codigo-nucleo');
const T = require('../src/ui/respostaTerminal');
const { sorteio } = require('./sorteio');
const { trabalhado } = require('./trabalho');

const ESC = String.fromCharCode(27);
const juntar = (linhas) => linhas.map((ps) => ps.map((p) => p[1]).join('')).join('\n');
/** As partes de um código que têm a classe pedida. */
const partes = (codigo, lingua, classe) => C.linhas(codigo, lingua).flat().filter((p) => p[0] === classe).map((p) => p[1]);

test('cada linguagem com as partes dela: palavras, textos, números, comentários e nomes', () => {
  const js = "import { a } from './x.js'; // oi\nclass Bola extends Coisa {\n  async rolar(n = 0xff) { return /ab+[/]/g.test(n) ? 10 / 2 : null; }\n}\nconst s = `duas\nlinhas`; /* um\ndois */ let b = \"it's\";";
  assert.deepEqual(partes(js, 'js', 'k'), ['import', 'from', 'class', 'extends', 'async', 'return', 'const', 'let']);
  assert.deepEqual(partes(js, 'JavaScript', 't'), ["'./x.js'", '/ab+[/]/g', '`duas', 'linhas`', '"it\'s"'], 'a barra de dividir não abre uma expressão regular');
  assert.deepEqual(partes(js, 'ts', 'c'), ['// oi', '/* um', 'dois */'], 'um comentário e um texto atravessam a linha');
  assert.deepEqual(partes(js, 'tsx', 'n'), ['0xff', '10', '2', 'null']);
  assert.deepEqual(partes(js, 'js', 'i'), ['Bola', 'Coisa']);
  assert.deepEqual(partes(js, 'js', 'f'), ['rolar', 'test']);

  const py = '@app.get("/x")\nasync def soma(a, b=1.5):\n    """Doc\n    longa"""\n    return a if a is None else \'é\'  # fim';
  assert.deepEqual(partes(py, 'python', 'k'), ['async', 'def', 'return', 'if', 'is', 'else']);
  assert.deepEqual(partes(py, 'py', 't'), ['"/x"', '"""Doc', '    longa"""', "'é'"]);
  assert.deepEqual(partes(py, 'py', 'f'), ['@app', 'get', 'soma']);
  assert.deepEqual(partes(py, 'py', 'c'), ['# fim']);

  const sh = '$ npm install --save-dev eslint # uma vez\nexport PORTA=8080 && node a.js "$PORTA"\ncurl https://x.y/#a';
  assert.deepEqual(partes(sh, 'bash', 'f'), ['npm', 'node', 'curl'], 'o comando; o "$" da frente é do terminal');
  assert.deepEqual(partes(sh, 'sh', 'a'), ['--save-dev']);
  assert.deepEqual(partes(sh, 'zsh', 'c'), ['# uma vez'], 'o "#" de um endereço não é comentário');

  const html = '<!doctype html>\n<!-- um\ndois --><p class="a b" hidden>Olá &amp; tchau</p>\n<style>\n.a { color: #fff; }\n</style>\n<script>\nconst x = 1;\n</script>';
  assert.deepEqual(partes(html, 'html', 'c'), ['<!-- um', 'dois -->']);
  assert.deepEqual(partes(html, 'html', 'a'), ['html', 'class', 'hidden', 'color'], 'dentro de <style>, é CSS');
  assert.deepEqual(partes(html, 'svg', 'k'), ['const'], 'dentro de <script>, é JavaScript');
  assert.deepEqual(partes(html, 'xml', 'n'), ['&amp;', '#fff', '1']);

  assert.deepEqual(partes('.a > p:hover, #b { color: rgba(0, 0, 0, .5); --x: 1px }', 'css', 'a'), ['color', '--x']);
  assert.deepEqual(partes('SELECT nome FROM x WHERE a = \'b\' -- oi', 'sql', 'k'), ['SELECT', 'FROM', 'WHERE']);
  assert.deepEqual(partes('{ "a": "b", "c": [1, true] }', 'json', 'a'), ['"a"', '"c"'], 'o nome do campo não é um texto');
  assert.deepEqual(partes('nome: x # y\nlista:\n  - uses: a/b@v1\nurl: http://x', 'yaml', 'a'), ['nome', 'lista', 'uses', 'url']);
  assert.deepEqual(partes('# x\nCHAVE=a=b\n[parte]', 'env', 'a'), ['CHAVE']);
  assert.deepEqual([partes('-a\n+b\n c', 'diff', 'menos'), partes('-a\n+b\n c', 'diff', 'mais')], [['-a'], ['+b']]);
});

test('uma linguagem que não conheço (ou nenhuma) fica sem cor; os nomes das crases, na tela, por extenso', () => {
  for (const nome of ['', 'cobol', '__proto__', 'constructor', 'toString', null, undefined, 5, {}]) {
    assert.equal(C.lingua(nome), '', String(typeof nome));
    assert.deepEqual(C.linhas('const a = 1;\n// b', nome), [[['', 'const a = 1;']], [['', '// b']]]);
  }
  assert.deepEqual(['js', 'PY', '{.python}', 'c#', 'bash', 'diff', '', 'cobol', '__proto__'].map(C.nomeDe), ['JavaScript', 'Python', 'Python', 'C#', 'Terminal', 'O que mudou', 'Texto', 'cobol', '__proto__']);
  for (const l of Object.values(C.APELIDOS)) assert.ok(C.LINGUAS.includes(l), l);
});

test('o texto do código nunca muda, e a cor de uma linha só depende das de cima', () => {
  const acaso = sorteio(115);
  const PECAS = ['\n', '\n', ' ', '"', "'", '`', '/', '*', '/*', '*/', '//', '#', '<', '>', '<!--', '-->', '<script>', '</script>', '<style>', '</style>', '=', ':', '{', '}', '(', ')', '\\', '$', '${', 'a', 'if', 'const', '1', '.', '-', '--', '@', '"""', "'''", 'é', '\u{1F600}', '&amp;', ';', '[', ']', '\t', '+', '|', '\r'];
  const nomeDaLingua = (l) => Object.keys(C.APELIDOS).find((a) => C.APELIDOS[a] === l);
  for (const l of C.LINGUAS) {
    const nome = nomeDaLingua(l);
    for (let vez = 0; vez < 400; vez++) {
      let texto = '';
      for (let k = Math.floor(acaso() * 60); k >= 0; k--) texto += PECAS[Math.floor(acaso() * PECAS.length)];
      const tudo = C.linhas(texto, nome);
      assert.equal(juntar(tudo), texto, `${l}: ${JSON.stringify(texto)}`);
      const linhas = texto.split('\n');
      const ate = Math.floor(acaso() * linhas.length) + 1;
      assert.deepEqual(C.linhas(linhas.slice(0, ate).join('\n'), nome), tudo.slice(0, ate), `${l}: o que vem depois não muda o que já saiu`);
    }
  }
});

test('texto hostil não demora: aspas sem par, barras, chaves e marcas abertas, numa linha só ou em muitas', () => {
  const n = C.MAX_PINTADO;
  for (const l of C.LINGUAS) {
    const nome = Object.keys(C.APELIDOS).find((a) => C.APELIDOS[a] === l);
    for (const h of ["'", "\\'", '=/[', '(/', 'a:', ' ', 'a ', ': ', '${', '"', '`', '/*', '<', '<a b="', '&', '<!--', '<script></script>', '{a:', '#', '0x', '"""']) {
      for (const larga of [true, false]) {
        const texto = larga ? h.repeat(Math.ceil(n / h.length)) : `${h.repeat(Math.max(1, Math.floor(60 / h.length)))}\n`.repeat(Math.ceil(n / 61));
        const inicio = trabalhado();
        assert.equal(juntar(C.linhas(texto, nome)).length, texto.length);
        assert.ok(trabalhado() - inicio < 1500, `${l} ${JSON.stringify(h)}: ${trabalhado() - inicio} ms`);
      }
    }
  }
});

test('no terminal: o código sai com cor, e aos pedaços fica igual, com as cores, ao desenhado de uma vez', () => {
  const acaso = sorteio(116);
  const resposta = "```js\nconst texto = 'não é o fim'; // comentário\nconsole.log(texto, 42);\n/* aberto\naté aqui */ return null;\n```\n\n- item:\n  ```py\n  def soma(a):\n      return \"oi\"\n  ```\n\n```diff\n-a\n+b\n```";
  const inteira = T.desenhar(resposta, { largura: 80 });
  assert.ok(inteira.includes(`${ESC}[36mconst${ESC}[0m`), 'a palavra da linguagem');
  assert.ok(inteira.includes(`${ESC}[32m'não é o fim'`), 'o texto');
  assert.ok(inteira.includes(`${ESC}[31m-a`) && inteira.includes(`${ESC}[32m+b`), 'o que saiu e o que entrou');
  for (let vez = 0; vez < 60; vez++) {
    const d = T.criar({ largura: 80 });
    let saida = '';
    for (let i = 0; i < resposta.length;) { const k = 1 + Math.floor(acaso() * 9); saida += d.empurrar(resposta.slice(i, i + k)); i += k; }
    assert.equal(saida + d.fim(), inteira);
  }
});

test('todo pedaço com cor tem a cor dele na folha das páginas, legível no fundo do código', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'escrita.css'), 'utf8');
  const fonte = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'codigo-nucleo.js'), 'utf8');
  const luz = (hex) => { const f = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const classes = new Set([...fonte.matchAll(/sai\.por\('([a-z]+)'/g), ...fonte.matchAll(/\? '(mais|menos|k|f)'/g)].map((m) => m[1]));
  assert.ok(classes.size >= 8, [...classes].join(' '));
  for (const c of classes) {
    const m = new RegExp(`^\\.cod-${c} \\{ color: (#[0-9a-f]{6});`, 'm').exec(css);
    assert.ok(m, `.cod-${c}`);
    for (const fundo of ['#13171d', '#080b12']) assert.ok((luz(m[1]) + 0.05) / (luz(fundo) + 0.05) >= 4.5, `.cod-${c} em ${fundo}`);
  }
});
