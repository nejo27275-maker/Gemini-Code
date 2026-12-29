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
const SOLTOS = ['README.md', 'CHANGELOG.md', 'AGENTS.md', 'install.sh', 'instalar.sh', 'instalar.ps1', 'package.json', 'eslint.config.js'];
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

/** Cada chamada que abre um programa, com os argumentos até o parêntese que a fecha: [{ onde, texto }]. */
function aberturas(arq) {
  const s = fs.readFileSync(arq, 'utf8');
  const achadas = [];
  for (const m of s.matchAll(/(?<![\w.]|function )(?:require\('child_process'\)\.)?(?:spawn|spawnSync|execFile|execFileSync|fork|spawnFn|execFileFn|rodarFn)\(/g)) {
    let nivel = 0;
    let fim = m.index + m[0].length - 1;
    for (; fim < s.length; fim++) {
      if (s[fim] === '(') nivel++;
      else if (s[fim] === ')' && --nivel === 0) break;
    }
    achadas.push({ onde: path.relative(RAIZ, arq).split(path.sep).join('/'), texto: s.slice(m.index, fim + 1).replace(/\s+/g, ' ') });
  }
  return achadas;
}

test('v0.107.0: no Windows, um programa que o gemini-code abre não faz uma janela preta piscar', () => {
  // aberto pelo ícone, o site não tem terminal: sem o "windowsHide", cada programa de linha de comando abriria um
  const SEM_JANELA_PRETA = [
    ['src/pc/janela.js', /spawnFn\(arquivo, args, \{ detached/, 'é o navegador: escondido, a janela dele não apareceria'],
    ['src/godot.js', /execFileFn\(binario/, 'é o jogo da pessoa, com janela'],
    ['src/segredosCommands.js', /comando\[0\]/, 'o comando da pessoa, no terminal dela'],
    ['src/zapCommands.js', /\.\.\.c\.opcoes, cwd/, 'o npm, no terminal da pessoa'],
    ['bin/gemini-code.js', /prep\.arquivo/, 'a sandbox, só no Linux'],
    ['src/sandbox.js', /./, 'a sandbox, só no Linux'],
    ['src/tools/shellTools.js', /spawn\(prep\.arquivo/, 'a sandbox, só no Linux'],
    ['src/pc/gravarPorFotos.js', /./, 'só no Linux'],
    ['src/arvoreDeProcessos.js', /\/bin\/ps/, 'só no Mac'], ['src/servicoRotinas.js', /'\/bin\/ps'/, 'só no Mac'],
    ['src/pc/termux.js', /./, 'só no Android'], ['src/fusoHorario.js', /./, 'só no Android'], ['src/testeReal.js', /GETPROP/, 'só no Android'],
    ['src/voice/ouvirNoTermux.js', /./, 'só no Android'], ['src/servicoRotinas.js', /spawnSync\(programa, \[\]/, 'só no Android'], ['src/localServer.js', /termux-wake/, 'só no Android'],
    ['src/processoComPrazo.js', /spawnFn\(arquivo, args, opcoes\)/, 'as opções, com ele, estão na linha de cima'],
    ['src/hooks.js', /spawnSync\((?:'sh'|comandoDoShell)/, 'as opções, com ele, estão na linha de cima'],
  ];
  const usadas = new Set();
  const faltam = [];
  let total = 0;
  for (const arq of ['src', 'bin'].flatMap((d) => arquivos(path.join(RAIZ, d))).filter((a) => a.endsWith('.js'))) {
    for (const { onde, texto } of aberturas(arq)) {
      total++;
      if (/windowsHide: ?true/.test(texto)) continue;
      const i = SEM_JANELA_PRETA.findIndex(([a, qual]) => a === onde && qual.test(texto));
      if (i < 0) faltam.push(`${onde}: ${texto.slice(0, 140)}`); else usadas.add(i);
    }
  }
  assert.ok(total > 40, `achou ${total} aberturas`);
  assert.deepEqual(faltam, [], 'ponha windowsHide: true, ou a exceção com o motivo');
  assert.deepEqual(SEM_JANELA_PRETA.filter((_, i) => !usadas.has(i)).map((x) => x[0]), [], 'uma exceção que não vale mais sai da lista');
  for (const a of ['src/processoComPrazo.js', 'src/hooks.js']) assert.match(fs.readFileSync(path.join(RAIZ, a), 'utf8'), /windowsHide: true/, a);
});

test('este próprio arquivo também não tem nenhum (o teste não esconde o que procura)', () => {
  const eu = fs.readFileSync(__filename, 'utf8');
  assert.ok(![...eu].some((ch) => INVISIVEL.test(ch) || ch === HIFEN_SUAVE));
});
