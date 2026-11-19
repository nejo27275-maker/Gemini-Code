'use strict';
// v0.66.0: nenhum arquivo do programa tem caractere invisível de formatação — os de direção (bidi: U+202A a U+202E,
// U+2066 a U+2069, U+200E, U+200F e U+061C), os de largura zero (U+200B a U+200D, U+2060, U+FEFF) nem os separadores de
// linha (U+2028, U+2029). Escritos direto numa expressão, eles fazem o código aparecer diferente do que roda (o
// "Trojan Source"). Dois arquivos tinham isso numa expressão regular; agora o código usa os escapes (barra-u-202e).
// Os testes podem ter esses caracteres de propósito (são o ataque que o programa limpa) e ficam de fora.
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const RAIZ = path.join(__dirname, '..');
const PASTAS = ['src', 'bin', 'app', 'docs', 'scripts', 'evals', '.github'];
const SOLTOS = ['README.md', 'CHANGELOG.md', 'AGENTS.md', 'install.sh', 'package.json', 'eslint.config.js'];
const EXTENSOES = /\.(js|cjs|mjs|json|md|html|css|sh|java|xml|yml|yaml|webmanifest)$/;
// os de formatação (categoria Cf), menos o hífen suave (U+00AD), e os separadores de linha e de parágrafo
const INVISIVEL = /[\p{Cf}\u2028\u2029]/u;
const HIFEN_SUAVE = '\u00ad';

function arquivos(dir) {
  const out = [];
  let itens;
  try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const it of itens) {
    if (it.name === 'node_modules' || (it.name.startsWith('.git') && it.name !== '.github')) continue;
    const p = path.join(dir, it.name);
    if (it.isDirectory()) out.push(...arquivos(p));
    else if (it.isFile() && EXTENSOES.test(it.name)) out.push(p);
  }
  return out;
}

test('nenhum arquivo do programa tem caractere invisível de direção ou de largura zero (o código aparece como roda)', () => {
  const lista = [...PASTAS.flatMap((d) => arquivos(path.join(RAIZ, d))), ...SOLTOS.map((n) => path.join(RAIZ, n)).filter((p) => fs.existsSync(p))];
  assert.ok(lista.length > 100, `achou ${lista.length} arquivos`);
  const achados = [];
  for (const arq of lista) {
    const linhas = fs.readFileSync(arq, 'utf8').split('\n');
    linhas.forEach((l, i) => {
      for (const ch of l) {
        if (ch !== HIFEN_SUAVE && INVISIVEL.test(ch)) achados.push(`${path.relative(RAIZ, arq)}:${i + 1} U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
      }
    });
  }
  assert.deepEqual(achados, [], 'escreva o escape (barra-u e o código) em vez do caractere');
});

test('este próprio arquivo também não tem nenhum (o teste não esconde o que procura)', () => {
  const eu = fs.readFileSync(__filename, 'utf8');
  assert.ok(![...eu].some((ch) => INVISIVEL.test(ch) || ch === HIFEN_SUAVE));
});
