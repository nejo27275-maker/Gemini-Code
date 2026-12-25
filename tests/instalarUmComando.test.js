'use strict';
// v0.110.0: o instalar.sh (Termux, Linux e Mac) e o instalar.ps1 (Windows). Aqui, numa casa nova e com um "GitHub" numa
// pasta; nas máquinas do GitHub (instalar.yml), baixando de verdade. O que ele promete: uma linha instala; rodar de novo
// não apaga nada da pessoa; um arquivo cortado pela internet não roda pela metade; e todo erro diz o que fazer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const RAIZ = path.join(__dirname, '..');
const SH = path.join(RAIZ, 'instalar.sh');
const PS1 = path.join(RAIZ, 'instalar.ps1');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-um-comando-'));
test.after(() => fs.rmSync(BASE, { recursive: true, force: true }));
const pular = process.platform === 'win32' ? 'só Unix' : (['bash', 'git', 'curl'].every((c) => spawnSync(c, ['--version']).status === 0) ? false : 'falta bash, git ou curl');

/** Um "GitHub" com um gemini-code pequeno (o --version, o atualizar de verdade e nenhuma dependência). */
function github() {
  const pasta = fs.mkdtempSync(path.join(BASE, 'github-'));
  const git = (...a) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=Teste', '-c', 'user.email=teste@exemplo.invalid', ...a], { cwd: pasta, stdio: 'pipe' });
  git('init', '--quiet', '-b', 'main');
  for (const d of ['bin', 'src']) fs.mkdirSync(path.join(pasta, d));
  const versao = (v) => {
    fs.writeFileSync(path.join(pasta, 'package.json'), JSON.stringify({ name: 'gemini-code', version: v, engines: { node: '>=22' } }));
    fs.writeFileSync(path.join(pasta, 'bin', 'gemini-code.js'), `if (process.argv[2] === 'atualizar') require('../src/atualizar').atualizar({ raiz: require('path').join(__dirname, '..') }).then((r) => { console.log(r.texto || r.depois); process.exitCode = r.ok ? 0 : 1; });\nelse console.log('gemini-code v${v}', process.argv.slice(2).join('|'));\n`);
    git('add', '-A'); git('commit', '--quiet', '-m', v);
  };
  fs.copyFileSync(path.join(RAIZ, 'src', 'atualizar.js'), path.join(pasta, 'src', 'atualizar.js'));
  versao('1.0.0');
  return { url: `file://${pasta}`, versao };
}
function rodar(casa, repo, { args = [], env = {}, entrada = fs.readFileSync(SH, 'utf8') } = {}) {
  const { PREFIX, ...limpo } = process.env; // no Termux de verdade, o caminho é o outro (o install.sh)
  assert.ok(PREFIX === undefined || typeof PREFIX === 'string');
  return spawnSync('bash', ['-s', '--', ...args], { input: entrada, encoding: 'utf8', timeout: 120000, cwd: casa, env: { ...limpo, HOME: casa, GEMINI_CODE_REPO: repo, ...env } });
}
const casaNova = () => fs.mkdtempSync(path.join(BASE, 'casa com espaço e acento é-'));

test('instalar.sh: uma linha instala, o comando abre com os argumentos inteiros, e rodar de novo atualiza sem apagar nada', { skip: pular, timeout: 180000 }, () => {
  const g = github();
  const casa = casaNova();
  fs.writeFileSync(path.join(casa, '.bashrc'), '# meu\n');
  let r = rodar(casa, g.url);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /Pronto: gemini-code v1\.0\.0/);
  const comando = path.join(casa, '.local', 'bin', 'gemini-code');
  assert.equal(spawnSync(comando, ['run', 'duas palavras'], { encoding: 'utf8' }).stdout.trim(), 'gemini-code v1.0.0 run|duas palavras');
  assert.match(fs.readFileSync(path.join(casa, '.bashrc'), 'utf8'), /^# meu\n\nexport PATH="\$HOME\/\.local\/bin:\$PATH" # gemini-code\n$/);
  fs.writeFileSync(path.join(casa, 'gemini-code', 'minha-nota.txt'), 'minha');
  g.versao('1.1.0');
  r = rodar(casa, g.url);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /Pronto: gemini-code v1\.1\.0/);
  assert.equal(fs.readFileSync(path.join(casa, 'gemini-code', 'minha-nota.txt'), 'utf8'), 'minha');
  assert.equal(fs.readFileSync(path.join(casa, '.bashrc'), 'utf8').match(/# gemini-code/g).length, 1, 'a linha do PATH entra uma vez só');
  assert.deepEqual(fs.readdirSync(casa).filter((n) => /baixando/.test(n)), []);
});

test('instalar.sh: cada erro diz o que houve e o que fazer, e não deixa nada pela metade', { skip: pular, timeout: 180000 }, () => {
  const g = github();
  const explica = (r, padrao) => { assert.notEqual(r.status, 0); assert.match(r.stderr, padrao); assert.match(r.stderr, /O que fazer: \S/); };
  // a pasta já existe e é de outra coisa
  let casa = casaNova();
  fs.mkdirSync(path.join(casa, 'gemini-code')); fs.writeFileSync(path.join(casa, 'gemini-code', 'foto.jpg'), 'x');
  explica(rodar(casa, g.url), /já existe e não é do gemini-code/);
  assert.deepEqual(fs.readdirSync(path.join(casa, 'gemini-code')), ['foto.jpg']);
  // sem internet (o GitHub não responde)
  casa = casaNova();
  explica(rodar(casa, 'file:///nao/existe'), /o download do GitHub falhou/);
  assert.deepEqual(fs.readdirSync(casa), []);
  // o comando já é de outro programa
  casa = casaNova();
  fs.mkdirSync(path.join(casa, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(casa, '.local', 'bin', 'gemini-code'), 'outro programa');
  explica(rodar(casa, g.url), /já existe outro programa/);
  assert.equal(fs.readFileSync(path.join(casa, '.local', 'bin', 'gemini-code'), 'utf8'), 'outro programa');
  // opção que não existe
  explica(rodar(casaNova(), g.url, { args: ['--rapido'] }), /não conheço a opção "--rapido"/);
  // o arquivo cortado no meio do download: nada roda
  casa = casaNova();
  const inteiro = fs.readFileSync(SH, 'utf8');
  for (const parte of [0.3, 0.7, 0.97]) {
    rodar(casa, g.url, { entrada: inteiro.slice(0, Math.floor(inteiro.length * parte)) });
    assert.deepEqual(fs.readdirSync(casa), [], `cortado em ${parte * 100}%`);
  }
});

test('os instaladores: só endereços oficiais em https, o Node conferido pelo SHA-256, sem administrador, e o do Windows só com ASCII', () => {
  const sh = fs.readFileSync(SH, 'utf8');
  const ps = fs.readFileSync(PS1, 'utf8');
  for (const t of [sh, ps]) {
    for (const m of t.matchAll(/https?:\/\/([^/\s"')>]+)/g)) assert.ok(['raw.githubusercontent.com', 'github.com', 'nodejs.org', 'git-scm.com'].includes(m[1]) && m[0].startsWith('https://'), m[0]);
    assert.doesNotMatch(t, /curl[^\n]*(-k|--insecure)\b|SkipCertificateCheck|http\.sslVerify/);
  }
  assert.ok(sh.indexOf('"$soma" != "$dito"') > 0 && sh.indexOf('"$soma" != "$dito"') < sh.indexOf('tar -xzf'), 'confere antes de abrir o pacote');
  // "sudo" só dentro das dicas que a pessoa lê, nunca rodado
  for (const l of sh.split('\n').filter((x) => /\bsudo\b/.test(x))) assert.match(l, /diz '[^']*sudo/, l);
  assert.doesNotMatch(ps, /RunAs|Set-ExecutionPolicy/i);
  assert.ok([...ps].every((c) => c.charCodeAt(0) < 128), 'o PowerShell 5 leria os acentos trocados');
  assert.equal(sh.trimEnd().split('\n').at(-1), 'instalar "$@"', 'só a última linha roda alguma coisa');
});
