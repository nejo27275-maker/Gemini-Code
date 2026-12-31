'use strict';
// v0.115.0: "gemini-code desinstalar" (src/desinstalar.js). No Linux e no Mac, de verdade: o instalar.sh instala numa casa nova, o
// comando cria os ícones e liga os lembretes, e o desinstalar desfaz tudo, sem encostar no que é da pessoa. No Windows, de
// verdade também, nas máquinas do GitHub (.github/workflows/instalar.yml); aqui, as partes dele.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync, spawn } = require('child_process');
const BASE = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-desinstalar-')));
process.env.HOME = path.join(BASE, 'casa-do-teste');
process.env.USERPROFILE = process.env.HOME;
fs.mkdirSync(process.env.HOME);

const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/desinstalar');
const { apagarPastaInteira } = require('../src/trocarArquivo');
const { comBarra } = require('./sistemaDoTeste');

const RAIZ = path.join(__dirname, '..');
const AQUI = process.cwd();
test.after(() => { process.chdir(AQUI); apagarPastaInteira(BASE); });
const temGit = spawnSync('git', ['--version']).status === 0;
const semGit = temGit ? false : 'sem git';
const soUnix = process.platform === 'win32' ? 'só Unix: no Windows, o instalar.yml faz de verdade' : (['bash', 'git', 'curl'].every((c) => spawnSync(c, ['--version']).status === 0) ? false : 'falta bash, git ou curl');
const git = (cwd, ...a) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=Teste', '-c', 'user.email=teste@exemplo.invalid', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const existe = (...p) => fs.existsSync(path.join(...p));
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const ate = async (fn, prazoMs = 15000) => { for (const fim = Date.now() + prazoMs; Date.now() < fim;) { if (fn()) return true; await new Promise((ok) => { setTimeout(ok, 50); }); } return false; };

let origem = null;
/** Um "GitHub" numa pasta, com o gemini-code de verdade (o que ele precisa para rodar). */
function github() {
  if (origem) return origem;
  const pasta = path.join(BASE, 'github');
  fs.mkdirSync(pasta);
  for (const n of ['bin', 'src', 'knowledge', 'skills', 'config-manager.js']) fs.cpSync(path.join(RAIZ, n), path.join(pasta, n), { recursive: true });
  const { dependencies, ...pacote } = require('../package.json');
  assert.ok(dependencies.ws, 'o de verdade instala o ws; aqui, sem internet');
  fs.writeFileSync(path.join(pasta, 'package.json'), JSON.stringify(pacote));
  fs.writeFileSync(path.join(pasta, '.gitignore'), 'node_modules/\n*.log\n.env\n');
  git(pasta, 'init', '--quiet'); git(pasta, 'checkout', '--quiet', '-b', 'main');
  git(pasta, 'add', '-A'); git(pasta, 'commit', '--quiet', '-m', 'tudo');
  origem = `file://${pasta}`;
  return origem;
}

/** Uma casa nova, com o que é da pessoa, e o gemini-code instalado nela pelo instalar.sh. */
function instalar() {
  const casa = fs.mkdtempSync(path.join(BASE, 'casa com espaço é '));
  const { PREFIX, XDG_CONFIG_HOME, XDG_DATA_HOME, ...env } = process.env;
  assert.ok([PREFIX, XDG_CONFIG_HOME, XDG_DATA_HOME].every((v) => v === undefined || typeof v === 'string'));
  Object.assign(env, { HOME: casa, USERPROFILE: casa, GEMINI_CODE_REPO: github(), XDG_CURRENT_DESKTOP: 'GNOME', PATH: String(process.env.PATH).split(path.delimiter).filter((d) => !d.includes('.local')).join(path.delimiter) });
  fs.writeFileSync(path.join(casa, '.bashrc'), '# meu\nalias ll="ls -l"\n');
  fs.mkdirSync(path.join(casa, '.gemini-code'));
  fs.writeFileSync(path.join(casa, '.gemini-code', 'config.json'), '{"tema":"meu"}');
  fs.mkdirSync(path.join(casa, 'GeminiCode'));
  fs.writeFileSync(path.join(casa, 'GeminiCode', 'desenho.txt'), 'meu');
  if (process.platform === 'linux') fs.mkdirSync(path.join(casa, 'Desktop'));
  const i = spawnSync('bash', ['-s', '--'], { input: fs.readFileSync(path.join(RAIZ, 'instalar.sh'), 'utf8'), encoding: 'utf8', timeout: 120000, cwd: casa, env });
  assert.equal(i.status, 0, `${i.stdout}\n${i.stderr}`);
  const comando = path.join(casa, '.local', 'bin', 'gemini-code');
  const rodar = (args, input = '') => { const r = spawnSync(comando, args, { cwd: casa, env, input, encoding: 'utf8', timeout: 90000 }); return { codigo: r.status, texto: `${r.stdout}${r.stderr}` }; };
  return { casa, comando, rodar, daPessoa: () => [fs.readFileSync(path.join(casa, '.bashrc'), 'utf8'), fs.readFileSync(path.join(casa, 'GeminiCode', 'desenho.txt'), 'utf8')] };
}

test('desinstalar de verdade: mostra a lista, "n" não muda nada, e o "s" desfaz tudo o que ele pôs, sem tocar no que é da pessoa', { skip: soUnix, timeout: 240000 }, async () => {
  const { casa, comando, rodar, daPessoa } = instalar();
  assert.match(rodar(['app', 'atalho']).texto, /Ícone pronto/);
  if (process.platform === 'linux') { const r = rodar(['routines', 'boot', '--sim']); assert.match(r.texto, /já está ligado agora/, r.texto); } else assert.match(rodar(['routines', 'ligar']).texto, /ligad/i);
  const { pid } = JSON.parse(fs.readFileSync(path.join(casa, '.gemini-code', 'rotinas-servico.json'), 'utf8'));
  assert.ok(vivo(pid), 'os lembretes estão ligados');

  let r = rodar(['desinstalar'], 'n\n');
  assert.equal(r.codigo, 0, r.texto);
  assert.match(r.texto, /Vai sair deste computador:\n {2}- os lembretes e as automações ligados em segundo plano\n/);
  assert.match(r.texto, /- o comando gemini-code \(~\/\.local\/bin\/gemini-code\)\n {2}- a linha dele em ~\/\.bashrc, (?:~\/\.zshrc, )?~\/\.profile\n {2}- o programa \(~\/gemini-code\)\nFica:\n {2}- as suas conversas, as chaves/);
  assert.match(r.texto, /- o que você criou \(~\/GeminiCode e os seus projetos\)/);
  assert.match(r.texto, /Nada mudou\.\s*$/);
  assert.ok(existe(comando) && existe(casa, 'gemini-code', 'bin') && vivo(pid));

  r = rodar(['desinstalar'], 's\n');
  assert.equal(r.codigo, 0, r.texto);
  assert.match(r.texto, /Pronto: o Gemini Code saiu deste computador\./);
  assert.match(r.texto, /continuam em ~\/\.gemini-code: se instalar de novo, tudo volta\. Para apagar: rm -rf ~\/\.gemini-code/);
  assert.ok(await ate(() => !vivo(pid)), 'os lembretes pararam');
  assert.deepEqual(fs.readdirSync(casa).filter((n) => !n.startsWith('.') && !['GeminiCode', 'Desktop', 'Applications', 'Library'].includes(n)), [], 'nem a pasta do programa, nem um pedaço dela');
  for (const p of [['.local', 'bin', 'gemini-code'], ['.local', 'share', 'applications', 'gemini-code.desktop'], ['Desktop', 'gemini-code.desktop'], ['Applications', 'Gemini Code.app'], ['.config', 'autostart', 'gemini-code-rotinas.desktop']]) assert.ok(!existe(casa, ...p), p.join('/'));
  assert.deepEqual(daPessoa(), ['# meu\nalias ll="ls -l"\n', 'meu'], 'o .bashrc volta a ser o que era');
  assert.equal(fs.readFileSync(path.join(casa, '.gemini-code', 'config.json'), 'utf8').includes('meu'), true);
});

test('desinstalar --tudo: só com a frase inteira, apaga também as conversas e as chaves; o que a pessoa criou fica', { skip: soUnix, timeout: 240000 }, () => {
  const { casa, rodar, daPessoa } = instalar();
  assert.match(rodar(['desinstalar', '--tudo', '--sim']).texto, /com o --tudo eu sempre pergunto/);
  assert.match(rodar(['desinstalar', '--rapido']).texto, /não conheço a opção "--rapido"/);
  for (const resposta of ['s\n', 'sim\n', 'apagar\n', '']) assert.match(rodar(['desinstalar', '--tudo'], resposta).texto, /E, para sempre: as suas conversas, as chaves[\s\S]*Nada mudou\./);
  assert.ok(existe(casa, '.gemini-code', 'config.json') && existe(casa, 'gemini-code', 'bin'));
  const r = rodar(['desinstalar', '--tudo'], 'Apagar tudo\n');
  assert.equal(r.codigo, 0, r.texto);
  assert.match(r.texto, /As chaves continuam valendo nos sites que as deram/);
  assert.ok(!existe(casa, '.gemini-code') && !existe(casa, 'gemini-code'));
  assert.equal(daPessoa()[1], 'meu');
});

test('desinstalar: com um arquivo da pessoa na pasta do programa, ela fica inteira (o resto sai); e a linha do PATH fica se outros programas a usam', { skip: soUnix, timeout: 240000 }, () => {
  const { casa, rodar } = instalar();
  fs.writeFileSync(path.join(casa, 'gemini-code', 'minha-nota.txt'), 'minha');
  fs.writeFileSync(path.join(casa, '.local', 'bin', 'outro'), '#!/bin/sh\n', { mode: 0o755 });
  const r = rodar(['desinstalar', '--sim']);
  assert.equal(r.codigo, 0, r.texto);
  assert.match(r.texto, /- a linha do PATH em [^\n]*: outros programas seus usam a mesma pasta \(outro\)/);
  assert.match(r.texto, /- a pasta do programa \(~\/gemini-code\), porque há nela um arquivo seu: minha-nota\.txt/);
  assert.equal(fs.readFileSync(path.join(casa, 'gemini-code', 'minha-nota.txt'), 'utf8'), 'minha');
  assert.ok(existe(casa, 'gemini-code', 'bin', 'gemini-code.js') && !existe(casa, '.local', 'bin', 'gemini-code') && existe(casa, '.local', 'bin', 'outro'));
  assert.match(fs.readFileSync(path.join(casa, '.bashrc'), 'utf8'), /# gemini-code/);
});

test('a pasta do programa só sai sem nada da pessoa: arquivo novo, ignorado ou mudado, gravação só daqui, stash e outra pasta do git', { skip: semGit, timeout: 120000 }, async () => {
  const remoto = path.join(BASE, 'r.git'); fs.mkdirSync(remoto); git(remoto, 'init', '--quiet', '--bare');
  const autor = path.join(BASE, 'autor'); fs.mkdirSync(autor); git(autor, 'init', '--quiet'); git(autor, 'checkout', '--quiet', '-b', 'main');
  for (const [n, t] of [['package.json', '{"name":"gemini-code"}'], ['package-lock.json', '{}'], ['.gitignore', 'node_modules/\n.env\n'], ['bin/gemini-code.js', '']]) { fs.mkdirSync(path.dirname(path.join(autor, n)), { recursive: true }); fs.writeFileSync(path.join(autor, n), t); }
  git(autor, 'add', '-A'); git(autor, 'commit', '--quiet', '-m', '1'); git(autor, 'push', '--quiet', `file://${remoto}`, 'HEAD:refs/heads/main');
  let n = 0;
  const nova = () => { const p = path.join(BASE, `instalada-${n++}`); git(BASE, 'clone', '--quiet', '--depth', '1', '-b', 'main', `file://${remoto}`, p); return p; };
  const p = nova();
  fs.mkdirSync(path.join(p, 'node_modules', 'ws'), { recursive: true }); fs.writeFileSync(path.join(p, 'node_modules', 'ws', 'x.js'), '');
  fs.writeFileSync(path.join(p, 'package-lock.json'), '{"refeito":"pelo npm"}');
  assert.deepEqual(await D.oQueEhDaPessoa(p), []);
  const com = async (mexer) => { const q = nova(); mexer(q); return (await D.oQueEhDaPessoa(q)).join('; '); };
  assert.equal(await com((q) => { fs.mkdirSync(path.join(q, 'meu projeto')); fs.writeFileSync(path.join(q, 'meu projeto', 'é.txt'), 'x'); }), 'um arquivo seu: meu projeto/');
  assert.equal(await com((q) => fs.writeFileSync(path.join(q, '.env'), 'x')), 'um arquivo seu: .env', 'o que o git ignora também é dela');
  assert.equal(await com((q) => fs.writeFileSync(path.join(q, 'bin', 'gemini-code.js'), '// meu')), 'um arquivo seu: bin/gemini-code.js');
  assert.match(await com((q) => { git(q, 'checkout', '--quiet', '-b', 'meu'); git(q, 'commit', '--quiet', '--allow-empty', '-m', 'meu'); git(q, 'checkout', '--quiet', 'main'); }), /^gravações do git que não estão no GitHub$/);
  assert.match(await com((q) => { fs.writeFileSync(path.join(q, 'bin', 'gemini-code.js'), '// meu'); git(q, 'stash'); }), /^mudanças guardadas com o git stash$/);
  assert.match(await com((q) => git(q, 'worktree', 'add', '--quiet', '--detach', path.join(BASE, 'outra-pasta'))), /outras pastas ligadas a ela pelo git/);
  const semNada = path.join(BASE, 'baixada-em-zip'); fs.mkdirSync(semNada);
  assert.deepEqual(await D.oQueEhDaPessoa(semNada), ['ela não veio do git']);

  // e a pasta certa: nunca a pasta pessoal, uma acima dela, nem uma de outra coisa
  assert.equal(D.ehAPastaDoPrograma(p, process.env.HOME), true);
  for (const [raiz, casa] of [[p, p], [p, path.join(p, 'bin')], [path.parse(BASE).root, process.env.HOME], [semNada, process.env.HOME]]) assert.equal(D.ehAPastaDoPrograma(raiz, casa), false, raiz);
});

test('o comando de cada instalador é reconhecido, e só ele: o do instalar.sh, o .cmd do Windows e o do Termux', () => {
  const casa = path.join(BASE, 'reconhecer'); const raiz = path.join(casa, "pasta d'água");
  fs.mkdirSync(path.join(raiz, 'bin'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'bin', 'gemini-code.js'), '');
  const por = (arq, texto) => { fs.mkdirSync(path.dirname(arq), { recursive: true }); fs.writeFileSync(arq, texto); };
  const achar = (o) => D.comandoInstalado({ casa, raiz, env: {}, plataforma: 'linux', termux: false, ...o });
  assert.equal(achar({}), null);
  const sh = path.join(casa, '.local', 'bin', 'gemini-code');
  por(sh, '#!/bin/sh\necho outro\n');
  assert.equal(achar({}), null, 'o de outro programa');
  const doInstalador = (p) => `#!/bin/sh\n${D.MARCA_DO_COMANDO}\nP='${p.replace(/'/g, "'\\''")}/bin/gemini-code.js'\nN='/usr/bin/node'\n`;
  por(sh, doInstalador(raiz));
  assert.deepEqual(achar({}), { arquivo: sh, jeito: 'sh', daqui: true });
  por(sh, doInstalador(path.join(casa, 'outra')));
  assert.equal(achar({}).daqui, false, 'abre outra pasta');
  // Windows
  const env = { LOCALAPPDATA: path.join(casa, 'Local'), USERPROFILE: casa };
  const cmd = path.join(env.LOCALAPPDATA, 'gemini-code', 'bin', 'gemini-code.cmd');
  assert.equal(achar({ plataforma: 'win32', env }), null);
  por(cmd, `@echo off\r\nnode "%USERPROFILE%${path.sep}pasta d'água${path.sep}bin${path.sep}gemini-code.js" %*\r\n`);
  assert.deepEqual(achar({ plataforma: 'win32', env }), { arquivo: cmd, jeito: 'cmd', daqui: true });
  por(cmd, '@echo off\r\nstart https://exemplo.invalid\r\n');
  assert.equal(achar({ plataforma: 'win32', env }), null);
});

test('no Termux: o link do comando, os atalhos da tela inicial e o Termux:Boot saem; um atalho da pessoa com o mesmo nome fica', { skip: process.platform === 'win32' ? 'só Unix' : semGit, timeout: 60000 }, async () => {
  const casa = fs.mkdtempSync(path.join(BASE, 'termux-'));
  const env = { PREFIX: path.join(casa, 'usr'), PATH: '/usr/bin:/bin' };
  fs.mkdirSync(path.join(env.PREFIX, 'bin'), { recursive: true });
  const raiz = path.join(casa, 'gemini-code');
  git(casa, 'clone', '--quiet', '--depth', '1', github(), raiz);
  fs.symlinkSync(path.join(raiz, 'bin', 'gemini-code.js'), path.join(env.PREFIX, 'bin', 'gemini-code'));
  const A = require('../src/appCommands');
  const S = require('../src/servicoRotinas');
  fs.mkdirSync(path.join(casa, '.shortcuts')); fs.writeFileSync(path.join(casa, '.shortcuts', 'Gemini Voz'), '#!/bin/sh\necho meu\n');
  A.criarAtalhos({ home: casa, prefix: env.PREFIX });
  S.instalarBoot({ home: casa, prefix: env.PREFIX });
  fs.writeFileSync(path.join(casa, '.shortcuts', 'icons', 'Gemini Design.png'), 'um desenho meu');
  const parados = { siteAnotado: () => null };
  const linhas = [];
  const codigo = await D.executar(['--sim'], {
    casa, raiz, env, termux: true, plataforma: 'android', site: parados, servico: { ...S, estado: () => ({ rodando: false }) }, modelo: { lerPid: () => null, vivo: () => false },
    ask: async () => { throw new Error('não pergunta com o --sim'); }, mostrar: (l) => linhas.push(...l),
  });
  const texto = linhas.map((l) => l.texto).join('\n');
  assert.equal(codigo, 0, texto);
  assert.match(texto, /Vai sair deste celular:\n {2}- o ligar junto com o celular \(o Termux:Boot\)\n {2}- os atalhos da tela inicial \(9\)\n {2}- o comando gemini-code \(~\/usr\/bin\/gemini-code\)\n {2}- o programa \(~\/gemini-code\)/);
  assert.deepEqual(fs.readdirSync(path.join(casa, '.shortcuts')).sort(), ['Gemini Voz', 'icons']);
  assert.deepEqual(fs.readdirSync(path.join(casa, '.shortcuts', 'icons')), ['Gemini Design.png']);
  assert.ok(!existe(casa, '.termux', 'boot', 'gemini-code-rotinas') && !existe(raiz));
  assert.throws(() => fs.lstatSync(path.join(env.PREFIX, 'bin', 'gemini-code')), /ENOENT/);
  // e o comando que tira só os atalhos (no Termux, ele criava em vez de tirar)
  A.criarAtalhos({ home: casa, prefix: env.PREFIX });
  assert.match((await A.executar(['atalho', 'remover'], { home: casa, termux: true })).linhas[0].texto, /^Tirei os 9 atalhos/);
  assert.match((await A.executar(['atalho', 'remover'], { home: casa, termux: true })).linhas[0].texto, /^Não havia nenhum atalho/);
});

test('antes de mexer: um site aberto num terminal impede, e uma falha no meio é dita, com o resto feito', async () => {
  const casa = path.join(BASE, 'antes'); const raiz = path.join(casa, 'programa');
  fs.mkdirSync(path.join(raiz, 'bin'), { recursive: true }); fs.writeFileSync(path.join(raiz, 'bin', 'gemini-code.js'), ''); fs.writeFileSync(path.join(raiz, 'package.json'), '{"name":"gemini-code"}');
  const { sistemaFalso } = require('./pcFalso');
  const { c } = sistemaFalso('linux', { env: {}, tem: false });
  const feito = [];
  const base = {
    casa, raiz, env: {}, termux: false, plataforma: 'linux', c, servico: { estado: () => ({ rodando: true }), parar: () => feito.push('parar'), esperar: async () => false },
    modelo: { lerPid: () => 77, vivo: (p) => p === 77, parar: () => { feito.push('modelo'); return { ok: true }; } }, site: { siteAnotado: () => ({ pid: 5, semTerminal: false }) },
    atalhos: { achar: async () => ['/a'], remover: async () => { feito.push('icones'); } }, aoLigar: { instalado: () => '', remover: async () => {} },
  };
  const rodar = async (args, o = {}, resposta = 's') => { const l = []; const perguntas = []; const codigo = await D.executar(args, { ...base, ...o, ask: async (q) => { perguntas.push(q); return resposta; }, mostrar: (x) => l.push(...x) }); return { codigo, perguntas, texto: l.map((x) => x.texto).join('\n') }; };
  let r = await rodar([]);
  assert.deepEqual([r.codigo, r.perguntas, feito], [1, [], []]);
  assert.match(r.texto, /o site está aberto num terminal: feche lá, com Ctrl\+C, e rode de novo \(processo 5\)/);
  r = await rodar([], { site: { siteAnotado: () => ({ pid: 5, semTerminal: true }), desligarSite: async () => 'há uma resposta em andamento.' } });
  assert.equal(r.codigo, 1);
  assert.deepEqual([r.perguntas, feito], [['Tirar? (s/N) '], ['parar', 'modelo', 'icones']]);
  assert.match(r.texto, /Não consegui tirar o Gemini Code aberto agora pelo ícone: há uma resposta em andamento\.\nNão consegui tirar os lembretes[^\n]*: eles não pararam a tempo\.\nTirei o modelo[^\n]*\nTirei o ícone do menu/);
  assert.match(comBarra(r.texto), /a pasta do programa \(~\/programa\): não foi o instalador que a pôs/);
  assert.match(r.texto, /Terminei, menos o que está dito acima\./);
});

test('no Windows: a pasta do comando sai do PATH da conta sem mexer nas outras, e o .cmd é apagado depois que o programa termina', { timeout: 60000 }, async () => {
  const { sistemaFalso } = require('./pcFalso');
  const pc = sistemaFalso('windows', {});
  await D.tirarDoPathDoWindows(pc.c, 'C:\\Users\\Ana\\AppData\\Local\\gemini-code\\bin');
  const passo = pc.feitos.at(-1);
  assert.deepEqual(JSON.parse(passo.entrada), { pasta: 'C:\\Users\\Ana\\AppData\\Local\\gemini-code\\bin' }, 'o caminho vai pela entrada, nunca no script');
  assert.match(passo.script, /DoNotExpandEnvironmentNames/);
  assert.match(passo.script, /GetValueKind\('Path'\)/);
  // o que apaga o .cmd, de verdade: espera o programa terminar
  const dir = path.join(BASE, 'Local', 'gemini-code', 'bin');
  fs.mkdirSync(dir, { recursive: true });
  const cmd = path.join(dir, 'gemini-code.cmd'); fs.writeFileSync(cmd, '@echo off');
  const programa = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1200)']);
  D.apagarDepois(cmd, { casa: BASE, pid: programa.pid });
  await new Promise((ok) => { setTimeout(ok, 700); });
  assert.ok(fs.existsSync(cmd), 'com o programa rodando, ele fica');
  assert.ok(await ate(() => !fs.existsSync(path.join(BASE, 'Local', 'gemini-code'))), 'depois, sai com as pastas dele');
  assert.ok(existe(BASE, 'Local'), 'e só as dele');
});
