'use strict';
// v0.54.0: o install.sh de verdade, rodando num Termux de mentira (pkg, dpkg e npm falsos, PREFIX e HOME temporários).
// O que ele promete: "pkg upgrade" antes de instalar qualquer coisa (senão uma biblioteca fica para trás, como o
// libplacebo do ffmpeg), nada do que a pessoa colar no terminal é engolido pelo pkg, o Node de quem já tem não é
// trocado, a falta do ffmpeg/ImageMagick não para a instalação, e o comando aponta para ESTA pasta.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const test = require('node:test');
const assert = require('node:assert/strict');

const RAIZ = path.join(__dirname, '..');
const SCRIPT = path.join(RAIZ, 'install.sh');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-instalador-'));
test.after(() => fs.rmSync(BASE, { recursive: true, force: true }));

const pular = process.platform === 'win32' ? 'só Unix' : (spawnSync('bash', ['--version']).status === 0 ? false : 'sem bash');

function achar(nome) {
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(dir, nome);
    try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch { /* segue */ }
  }
  return null;
}

/** Um Termux de mentira: devolve como rodar o instalador nele e onde ficou o registro do que foi chamado. */
function termuxFalso({ comNode = true } = {}) {
  const dir = fs.mkdtempSync(path.join(BASE, 'termux-'));
  const falsos = path.join(dir, 'falsos');
  const ferramentas = path.join(dir, 'ferramentas');
  const prefix = path.join(dir, 'usr');
  const home = path.join(dir, 'home');
  const registro = path.join(dir, 'registro.txt');
  for (const d of [falsos, ferramentas, path.join(prefix, 'bin'), home]) fs.mkdirSync(d, { recursive: true });
  // só as ferramentas que o script usa (assim dá para tirar o node do caminho)
  for (const nome of ['sh', 'bash', 'dirname', 'basename', 'mkdir', 'cp', 'chmod', 'ln', 'cat']) {
    const real = achar(nome);
    assert.ok(real, `falta "${nome}" para o teste`);
    fs.symlinkSync(real, path.join(ferramentas, nome));
  }
  if (comNode) fs.symlinkSync(process.execPath, path.join(ferramentas, 'node'));
  const falso = (nome, corpo) => fs.writeFileSync(path.join(falsos, nome), `#!/bin/sh\necho "${nome} $*" >> "$REGISTRO"\n${corpo}\nexit 0\n`, { mode: 0o755 });
  // se o pkg conseguisse ler o teclado, engoliria o que a pessoa colou: aqui isso fica registrado
  falso('pkg', [
    'if IFS= read -r linha; then echo "ENGOLIU: $linha" >> "$REGISTRO"; fi',
    'case "$1" in upgrade) [ -n "$FALHAR_UPGRADE" ] && exit 1;; esac',
    'case "$*" in *ffmpeg*) [ -n "$FALHAR_MIDIA" ] && exit 1;; esac',
    'case "$*" in *android-tools*) [ -n "$FALHAR_ADB" ] && exit 1;; esac',
  ].join('\n'));
  falso('dpkg', 'if IFS= read -r linha; then echo "ENGOLIU: $linha" >> "$REGISTRO"; fi');
  falso('npm', 'if IFS= read -r linha; then echo "ENGOLIU: $linha" >> "$REGISTRO"; fi\n[ -n "$FALHAR_NPM" ] && exit 1');
  const rodar = (extra = {}, { semPrefix = false } = {}) => {
    const env = { PATH: `${falsos}${path.delimiter}${ferramentas}`, HOME: home, REGISTRO: registro, NO_COLOR: '1', ...(semPrefix ? {} : { PREFIX: prefix }), ...extra };
    return spawnSync(path.join(ferramentas, 'bash'), [SCRIPT], { env, encoding: 'utf8', input: 'gemini-code site --abrir\noutra linha colada\n', timeout: 120000 });
  };
  const chamadas = () => (fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').trim().split('\n').filter(Boolean) : []);
  return { dir, prefix, home, rodar, chamadas };
}

test('install.sh: sintaxe válida, e todo comando do pkg/dpkg/npm roda sem ler o teclado', { skip: pular }, () => {
  assert.equal(spawnSync('bash', ['-n', SCRIPT]).status, 0, 'bash -n');
  const linhas = fs.readFileSync(SCRIPT, 'utf8').split('\n');
  const comandos = linhas.map((l, i) => ({ l: l.trim(), i })).filter(({ l }) => /^(pkg|dpkg|npm)\s/.test(l) || /^\s*pkg install/.test(l));
  assert.ok(comandos.length >= 5, `achei ${comandos.length} comandos`);
  for (const { l, i } of comandos) assert.match(l, /<\/dev\/null/, `linha ${i + 1} lê o teclado: ${l}`);
});

test('install.sh num Termux de mentira: "pkg upgrade" primeiro, nada colado é engolido, o Node de quem já tem fica, o comando aponta para esta pasta', { skip: pular, timeout: 180000 }, () => {
  const t = termuxFalso();
  const r = t.rodar();
  assert.equal(r.status, 0, `saiu com ${r.status}: ${r.stdout}\n${r.stderr}`);
  const c = t.chamadas();
  assert.match(c[0], /^pkg upgrade -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold$/, 'o upgrade vem antes de tudo, sem parar para perguntar');
  assert.match(c[1], /^dpkg --configure -a$/, 'termina o que ficou pela metade');
  assert.ok(c.indexOf(c.find((x) => /^pkg install .*ffmpeg imagemagick$/.test(x))) > 1, 'o ffmpeg e o ImageMagick só depois do upgrade');
  assert.ok(c.some((x) => /^pkg install .* git termux-api$/.test(x)));
  assert.ok(c.indexOf(c.find((x) => /^pkg install .* android-tools$/.test(x))) > 1, 'o adb (v0.58.0) só depois do upgrade');
  assert.ok(!c.some((x) => /nodejs/.test(x)), 'já tem Node: não troca o Node da pessoa');
  assert.ok(c.some((x) => /^npm install --omit=dev/.test(x)));
  assert.deepEqual(c.filter((x) => x.startsWith('ENGOLIU')), [], 'o que foi colado no terminal não foi engolido');
  // o comando aponta para ESTA pasta (um gemini-code antigo no caminho não responde mais)
  const link = path.join(t.prefix, 'bin', 'gemini-code');
  assert.equal(fs.readlinkSync(link), path.join(RAIZ, 'bin', 'gemini-code.js'));
  // conhecimento e skills instalados
  assert.ok(fs.existsSync(path.join(t.home, '.gemini-code', 'knowledge', 'GEMINI.md')));
  assert.ok(fs.readdirSync(path.join(t.home, '.gemini-code', 'skills')).length > 0);
  assert.match(r.stdout, /Instalação concluída: gemini-code v\d+\.\d+\.\d+/);
  assert.match(r.stdout, /gemini-code site --abrir/);
  assert.match(r.stdout, /Para atualizar depois: gemini-code atualizar/);

  // de novo: o que a pessoa editou no conhecimento não é sobrescrito
  const meu = path.join(t.home, '.gemini-code', 'knowledge', 'GEMINI.md');
  fs.writeFileSync(meu, 'meu conhecimento');
  assert.equal(t.rodar().status, 0);
  assert.equal(fs.readFileSync(meu, 'utf8'), 'meu conhecimento');
});

test('install.sh: sem o ffmpeg/ImageMagick, o adb e o npm a instalação termina (com aviso); sem o upgrade, para', { skip: pular, timeout: 180000 }, () => {
  const t = termuxFalso();
  const r = t.rodar({ FALHAR_MIDIA: '1', FALHAR_NPM: '1', FALHAR_ADB: '1' });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /Aviso: não deu para instalar o ffmpeg\/ImageMagick agora/);
  assert.match(r.stdout, /Aviso: não deu para instalar o adb agora/);
  assert.match(r.stdout, /Aviso: o npm install falhou/);
  assert.match(r.stdout, /Instalação concluída/);

  const u = termuxFalso();
  const r2 = u.rodar({ FALHAR_UPGRADE: '1' });
  assert.notEqual(r2.status, 0, 'o upgrade falhou: não segue instalando por cima de pacotes velhos');
  assert.deepEqual(u.chamadas().filter((x) => /^pkg install/.test(x)), []);
  assert.equal(fs.existsSync(path.join(u.prefix, 'bin', 'gemini-code')), false);
});

test('install.sh: sem Node instala o nodejs-lts; fora do Termux explica e não mexe em nada', { skip: pular, timeout: 180000 }, () => {
  const t = termuxFalso({ comNode: false });
  const r = t.rodar();
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.ok(t.chamadas().some((x) => /^pkg install .* nodejs-lts$/.test(x)), 'sem Node: instala');
  assert.match(r.stdout, /Instalação concluída: gemini-code/);

  const fora = termuxFalso();
  const r2 = fora.rodar({}, { semPrefix: true });
  assert.equal(r2.status, 1);
  assert.match(r2.stdout, /Este instalador é para o Termux/);
  assert.deepEqual(fora.chamadas(), []);
});
