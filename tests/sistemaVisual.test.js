'use strict';
// v0.110.0: um visual só. As cores, os botões, os campos e as abas de toda página saem do sistema.css; aqui se confere que
// ele entra em todas, no lugar certo, que o contraste passa (claro e escuro) e que nenhuma página volta a ter a cor dela.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..', 'src');
const PUB = path.join(RAIZ, 'site', 'publico');
const WEB = path.join(RAIZ, 'web', 'publico');
const ler = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const SEM_FOLHA = new Set(['widget.html', 'previa.html']); // o widget do Android e a moldura da prévia de um site: não são páginas do app
const paginas = [...fs.readdirSync(PUB).map((n) => [PUB, n]), ...fs.readdirSync(WEB).map((n) => [WEB, n])]
  .filter(([, n]) => n.endsWith('.html') && !SEM_FOLHA.has(n));

const cores = (css) => Object.fromEntries([...css.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2].toLowerCase()]));
function temas(css) {
  const i = css.indexOf('@media (prefers-color-scheme: dark)');
  const f = css.indexOf('\n}\n', i);
  const claro = cores(css.slice(0, i));
  return { claro, escuro: { ...claro, ...cores(css.slice(i, f)) } };
}
function contraste(a, b) {
  const luz = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
function matiz(h) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const M = Math.max(r, g, b);
  const d = M - Math.min(r, g, b);
  if (!d) return 0;
  return (60 * (M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) + 360) % 360;
}

test('sistema visual: toda página usa o sistema.css, por último (no modo voz, que é escuro, antes da folha dele)', () => {
  assert.ok(paginas.length >= 25, `poucas páginas: ${paginas.length}`);
  for (const [pasta, nome] of paginas) {
    const folhas = [...ler(pasta, nome).matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)].map((m) => m[1]);
    assert.equal(folhas.filter((f) => f === 'sistema.css').length, 1, `${nome}: ${folhas}`);
    assert.equal(folhas.indexOf('sistema.css'), nome === 'index.html' ? 0 : folhas.length - 1, `${nome}: ${folhas}`);
  }
});

test('sistema visual: o texto passa de 4,5:1 e a borda de um campo de 3:1, no claro e no escuro; o acento é azul', () => {
  for (const [tema, c] of Object.entries(temas(ler(PUB, 'sistema.css')))) {
    const fundos = ['--fundo', '--superficie', '--superficie-2'];
    for (const t of ['--texto', '--texto-2', '--acento', '--ok', '--perigo', '--alerta']) {
      for (const f of fundos) assert.ok(contraste(c[t], c[f]) >= 4.5, `${tema}: ${t} sobre ${f} = ${contraste(c[t], c[f]).toFixed(2)}`);
    }
    for (const [t, f] of [['--acento-texto', '--acento'], ['--acento-texto', '--acento-forte'], ['--acento', '--acento-fraco'], ['--alerta', '--alerta-fundo'], ['--texto', '--aviso-fundo']]) {
      assert.ok(contraste(c[t], c[f]) >= 4.5, `${tema}: ${t} sobre ${f} = ${contraste(c[t], c[f]).toFixed(2)}`);
    }
    for (const f of ['--fundo', '--superficie']) assert.ok(contraste(c['--borda-campo'], c[f]) >= 3, `${tema}: a borda do campo sobre ${f}`);
    for (const a of ['--acento', '--acento-forte']) assert.ok(matiz(c[a]) > 205 && matiz(c[a]) < 230, `${tema}: ${a} (${c[a]}) não é azul`);
    // v0.112.0: o degradê da marca vai do azul ao ciano (as cores do ícone do app), e o texto do botão passa nas duas pontas
    for (const m of ['--marca-1', '--marca-2', '--marca-1-forte', '--marca-2-forte']) {
      assert.ok(matiz(c[m]) > 185 && matiz(c[m]) < 230, `${tema}: ${m} (${c[m]}) saiu do azul e do ciano`);
      assert.ok(contraste(c['--acento-texto'], c[m]) >= 4.5, `${tema}: --acento-texto sobre ${m} = ${contraste(c['--acento-texto'], c[m]).toFixed(2)}`);
    }
    assert.ok(contraste(c['--perigo'], c['--perigo-fundo']) >= 4.5, `${tema}: --perigo sobre --perigo-fundo`);
    // v0.113.0: a capa é azul nas duas pontas, e o texto dela passa nas duas
    for (const f of ['--capa-1', '--capa-2']) {
      assert.ok(matiz(c[f]) > 200 && matiz(c[f]) < 230, `${tema}: ${f} (${c[f]}) não é azul`);
      for (const x of ['--texto', '--texto-2', '--acento']) assert.ok(contraste(c[x], c[f]) >= 4.5, `${tema}: ${x} sobre ${f} = ${contraste(c[x], c[f]).toFixed(2)}`);
    }
  }
});

// v0.113.0: o desenho que já vem escrito na página (a capa, o título de uma seção, uma ideia) é um dos nossos, igual ao do
// núcleo: se um deles mudar lá, a página que ficou com o antigo aparece aqui
test('sistema visual: os desenhos escritos nas páginas são os do desenhos-nucleo.js, e toda capa tem o desenho, o título e o texto', () => {
  const D = require('../src/site/publico/desenhos-nucleo');
  const nossos = new Set(Object.values(D.DESENHOS));
  const RE = /<(?:span class="ladrilho" aria-hidden="true"|h[23][^>]*class="com-desenho[^"]*"[^>]*|button class="ideia"[^>]*)><svg viewBox="0 0 24 24"(?: aria-hidden="true")?><path d="([^"]+)"\/><\/svg>/g;
  let desenhos = 0;
  let capas = 0;
  for (const [pasta, nome] of paginas) {
    const html = ler(pasta, nome);
    for (const [, d] of html.matchAll(RE)) { desenhos++; assert.ok(nossos.has(d), `${nome}: um desenho que não é do núcleo: ${d.slice(0, 60)}`); }
    assert.equal((html.match(/class="(?:com-desenho[^"]*)"/g) || []).length, (html.match(/class="com-desenho[^"]*"[^>]*>(?:\s*)<svg/g) || []).length, `${nome}: um título "com-desenho" sem desenho`);
    const partes = html.split('<div class="capa">').slice(1);
    capas += partes.length;
    assert.ok(partes.length <= 1, `${nome}: uma capa só`);
    for (const c of partes) assert.match(c, /^\s*<span class="ladrilho" aria-hidden="true"><svg [^>]*><path d="[^"]+"\/><\/svg><\/span>\s*<div>\s*<p class="capa-titulo">[^<]{8,60}<\/p>\s*<p class="explica[^"]*"/, nome);
  }
  assert.ok(capas >= 12 && desenhos >= 40, `${capas} capas, ${desenhos} desenhos`);
});

test('sistema visual: nenhuma outra folha define de novo uma cor comum (nem a do chat) nem traz degradê roxo', () => {
  const comuns = ['--fundo', '--superficie', '--superficie-2', '--borda', '--texto', '--texto-2', '--acento', '--acento-texto', '--sombra', '--perigo'];
  const livres = new Set(['sistema.css', 'app.css']); // app.css: a tela escura do modo voz
  for (const nome of fs.readdirSync(PUB).filter((n) => n.endsWith('.css'))) {
    const css = ler(PUB, nome);
    if (!livres.has(nome)) for (const c of comuns) assert.ok(!new RegExp(`(^|[\\s;{])${c}:`).test(css), `${nome} define ${c}: a cor comum fica no sistema.css`);
    for (const g of css.match(/(?:linear|radial|conic)-gradient\([^;]*/g) || []) {
      for (const cor of g.match(/#[0-9a-f]{6}\b/gi) || []) {
        const m = matiz(cor.toLowerCase());
        assert.ok(!(m > 245 && m < 335) || contraste(cor, '#ffffff') < 1.1, `${nome}: degradê roxo (${cor})`);
      }
    }
  }
});

test('sistema visual: com as animações do aparelho desligadas, nada ganha uma transição (nem a mínima, que atrasa cada mudança um quadro)', () => {
  for (const nome of fs.readdirSync(PUB).filter((n) => n.endsWith('.css'))) assert.doesNotMatch(ler(PUB, nome), /transition-duration/, nome);
  assert.match(ler(PUB, 'sistema.css'), /prefers-reduced-motion: reduce\) \{ \*, ::before, ::after \{ transition: none !important; \} \}/);
});
