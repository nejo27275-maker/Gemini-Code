'use strict';
// v0.110.0: o README e o guia não prometem o que não funciona. Os exemplos marcados com "bash teste" rodam de verdade,
// numa pasta e numa casa novas, sem chave e sem internet; os links e as imagens existem; a versão do topo é a do pacote;
// e todo comando citado existe.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const RAIZ = path.join(__dirname, '..');
const BIN = path.join(RAIZ, 'bin', 'gemini-code.js');
const ler = (p) => fs.readFileSync(path.join(RAIZ, p), 'utf8');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-guia-'));
test.after(() => fs.rmSync(BASE, { recursive: true, force: true }));

/** Os blocos de código: [{ marca, linhas }]. */
function blocos(texto) {
  return [...texto.matchAll(/^```(\S[^\n]*)\n([\s\S]*?)^```$/gm)].map((m) => ({ marca: m[1].trim(), linhas: m[2].split('\n').filter((l) => l.trim()) }));
}
/** Uma linha de comando como o terminal divide (aspas duplas e simples). */
const dividir = (l) => [...l.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);

const GUIA = ler('docs/GUIA.md');
const DO_TESTE = blocos(GUIA).filter((b) => /^bash teste/.test(b.marca));

test('guia: todo exemplo marcado roda de verdade, sem chave, numa casa nova', { timeout: 240000 }, async (t) => {
  assert.ok(DO_TESTE.length >= 14, `só ${DO_TESTE.length} blocos`);
  const temMagick = ['magick', 'convert'].find((n) => spawnSync(n, ['-version']).status === 0 && !(process.platform === 'win32' && n === 'convert'));
  for (const [i, b] of DO_TESTE.entries()) {
    const comFoto = /foto/.test(b.marca);
    await t.test(b.linhas[0], { skip: comFoto && !temMagick ? 'sem o ImageMagick' : false }, () => {
      const casa = path.join(BASE, `casa${i}`);
      const pasta = path.join(BASE, `pasta${i}`);
      fs.mkdirSync(casa); fs.mkdirSync(pasta);
      fs.writeFileSync(path.join(pasta, 'nota.txt'), 'uma nota\n');
      if (comFoto) assert.equal(spawnSync(temMagick, ['-size', '400x300', 'gradient:gray20-gray60', 'foto.jpg'], { cwd: pasta }).status, 0);
      const env = { ...process.env, HOME: casa, USERPROFILE: casa, NO_COLOR: '1', GEMINI_API_KEY: '', GOOGLE_API_KEY: '' };
      for (const linha of b.linhas) {
        const [programa, ...args] = dividir(linha);
        assert.equal(programa, 'gemini-code', linha);
        const r = spawnSync(process.execPath, [BIN, ...args], { cwd: pasta, env, encoding: 'utf8', input: '', timeout: 60000 });
        assert.equal(r.status, 0, `${linha}\n${r.stdout}\n${r.stderr}`);
        assert.ok(r.stdout.trim(), `${linha}: não respondeu nada`);
        assert.doesNotMatch(r.stdout, /^Erro:/m, linha);
      }
    });
  }
});

test('README e guia: links e imagens existem, a versão é a do pacote e os comandos existem', () => {
  const ancora = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
  for (const nome of ['README.md', 'docs/GUIA.md', 'docs/HISTORICO.md']) {
    const texto = ler(nome).replace(/^```[\s\S]*?^```$/gm, '');
    const titulos = new Set([...texto.matchAll(/^#+ (.+)$/gm)].map((m) => ancora(m[1])));
    for (const m of texto.matchAll(/\]\(([^)\s]+)\)/g)) {
      const [alvo, parte] = m[1].split('#');
      if (/^https?:/.test(alvo)) continue;
      if (alvo) assert.ok(fs.existsSync(path.join(RAIZ, path.dirname(nome), alvo)), `${nome}: ${m[1]} não existe`);
      else assert.ok(titulos.has(decodeURIComponent(parte)), `${nome}: #${parte} não é um título`);
    }
  }
  const { version } = JSON.parse(ler('package.json'));
  assert.ok(ler('README.md').includes(`**Versão atual: ${version}**`), 'a versão no topo do README');
  const ajuda = spawnSync(process.execPath, [BIN, 'help'], { encoding: 'utf8', env: { ...process.env, HOME: BASE, USERPROFILE: BASE, NO_COLOR: '1' } }).stdout;
  const citados = new Set([...`${ler('README.md')}\n${GUIA}`.matchAll(/gemini-code ([a-z][a-z-]+)/g)].map((m) => m[1]));
  assert.ok(citados.size > 20);
  for (const c of citados) assert.ok(c === 'help' || new RegExp(`gemini-code (\\S*\\|)?${c}\\b`).test(ajuda), `"gemini-code ${c}" não está na ajuda`);
  // o instalador citado no README é o que está aqui
  for (const arq of ['instalar.sh', 'instalar.ps1']) { assert.ok(ler('README.md').includes(`/main/${arq}`)); assert.ok(fs.existsSync(path.join(RAIZ, arq))); }
});
