'use strict';
// v0.107.0: src/rodarComando.js e src/arvoreDeProcessos.js — um comando que passa da hora sai com TUDO o que ele abriu, e
// um que deixa algo para trás não prende a resposta. Roda de verdade no sistema da máquina (Linux, Mac ou Windows).
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const R = require('../src/rodarComando');
const A = require('../src/arvoreDeProcessos');
const { rodarComPrazo } = require('../src/processoComPrazo');

const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-rodar-'));
test.after(() => fs.rmSync(PASTA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const esperar = async (cond, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { if (cond()) return true; await new Promise((r) => setTimeout(r, 50)); } return cond(); };
/** Um .js que vive muito tempo e anota o próprio número num arquivo. */
function dorminhoco(nome) {
  const pid = path.join(PASTA, `${nome}.pid`);
  const js = path.join(PASTA, `${nome}.js`);
  fs.writeFileSync(js, `require('fs').writeFileSync(${JSON.stringify(pid)}, String(process.pid)); setTimeout(() => {}, 120000);`);
  return { js, pid: () => (fs.existsSync(pid) ? Number(fs.readFileSync(pid, 'utf8')) : 0) };
}
const node = JSON.stringify(process.execPath); // entre aspas duas serve ao sh, ao bash do Git e ao cmd
const aspas = (p) => JSON.stringify(process.platform === 'win32' ? p.replace(/\\/g, '/') : p);

test('o fim do prazo encerra o comando e o que ele abriu (antes só o shell saía)', async () => {
  const d = dorminhoco('neto');
  // um processo no meio: shell → node → node
  const meio = path.join(PASTA, 'meio.js');
  fs.writeFileSync(meio, `require('child_process').spawn(process.execPath, [${JSON.stringify(d.js)}], { stdio: 'inherit' }); setTimeout(() => {}, 120000);`);
  const t = Date.now();
  const r = await R.rodarNoShell(`${node} ${aspas(meio)}`, { timeoutMs: 3000 });
  assert.equal(r.err && r.err.killed, true, JSON.stringify(r));
  assert.ok(Date.now() - t < 20000);
  assert.ok(d.pid() > 0, 'o neto chegou a rodar');
  assert.ok(await esperar(() => !vivo(d.pid())), 'o neto saiu junto');
});

test('um comando que deixa um servidor rodando responde logo e avisa; a saída dele até ali vem', async () => {
  const d = dorminhoco('servidor');
  const solta = path.join(PASTA, 'solta.js');
  // o filho herda a saída do comando e continua vivo: é o que o "servidor &" faz
  fs.writeFileSync(solta, `const f = require('child_process').spawn(process.execPath, [${JSON.stringify(d.js)}], { stdio: 'inherit', detached: true }); f.unref(); console.log('pronto');`);
  const t = Date.now();
  const r = await R.rodarNoShell(`${node} ${aspas(solta)}`, { timeoutMs: 60000 });
  const durou = Date.now() - t;
  try {
    assert.equal(r.err, null);
    assert.match(r.stdout, /pronto/);
    assert.equal(r.sobrou, true);
    assert.ok(durou < 30000, `respondeu em ${durou} ms, sem esperar o prazo`);
  } finally { if (await esperar(() => d.pid() > 0)) A.matarArvore(d.pid()); }
});

test('código de saída, erros, acentos, saída demais e um programa que não existe', async () => {
  const js = path.join(PASTA, 'fala.js');
  fs.writeFileSync(js, "console.log('ação ✓ 日本'); console.error('erro é'); process.exit(7);");
  const r = await R.rodarNoShell(`${node} ${aspas(js)}`, { timeoutMs: 30000 });
  assert.deepEqual([r.err, r.stdout.trim(), r.stderr.trim(), r.sobrou], [{ code: 7 }, 'ação ✓ 日本', 'erro é', false]);
  const muito = path.join(PASTA, 'muito.js');
  fs.writeFileSync(muito, "const s = 'x'.repeat(65536); (function f() { process.stdout.write(s, f); }());");
  const g = await R.rodarNoShell(`${node} ${aspas(muito)}`, { timeoutMs: 60000, maxBuffer: 300000 });
  assert.equal(g.err.code, 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER');
  assert.ok(g.stdout.length <= 300000);
  const n = await R.rodarComando(path.join(PASTA, 'nao-existe'), [], { timeoutMs: 5000 });
  assert.equal(n.err.code, 'ENOENT');
  const pasta = await R.rodarNoShell('echo oi', { cwd: path.join(PASTA, 'sem-esta-pasta'), timeoutMs: 5000 });
  assert.ok(pasta.err, 'uma pasta que não existe é erro, não uma exceção');
});

test('o shell de cada sistema: sh; no Windows, o bash do Git e, sem ele, o cmd (nunca o bash do WSL)', () => {
  assert.deepEqual(R.shellDoSistema({ plataforma: 'linux' }), { tipo: 'sh', shell: true });
  assert.deepEqual(R.shellDoSistema({ plataforma: 'darwin' }), { tipo: 'sh', shell: true });
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' };
  const com = (...existem) => R.shellDoSistema({ plataforma: 'win32', env, existe: (p) => existem.includes(p) });
  assert.deepEqual(com('C:\\Program Files\\Git\\bin\\bash.exe'), { tipo: 'bash', shell: 'C:\\Program Files\\Git\\bin\\bash.exe' });
  assert.deepEqual(com('C:\\Users\\a\\AppData\\Local\\Programs\\Git\\bin\\bash.exe').tipo, 'bash');
  assert.deepEqual(com('C:\\Windows\\System32\\bash.exe'), { tipo: 'cmd', shell: true });
  assert.deepEqual(R.shellDoSistema({ plataforma: 'win32', env: { ProgramFiles: 'relativa' }, existe: () => true }), { tipo: 'cmd', shell: true });
  assert.equal(R.comandoDoShell('ls', 'sh'), 'ls');
  assert.match(R.comandoDoShell('dir', 'cmd'), /^chcp 65001>nul & dir$/);
  assert.match(R.comandoDoShell('ls', 'bash'), /^ chcp\.com 65001 .*\nls$/, 'o espaço na frente faz o comando ir entre aspas');
  assert.equal(R.soAPrimeiraLinha('a\nb', 'cmd'), true);
  assert.equal(R.soAPrimeiraLinha('a\n', 'cmd'), false);
  assert.equal(R.soAPrimeiraLinha('a\nb', 'bash'), false);
});

test('a saída do Windows: UTF-8, e linha por linha o que um programa antigo escreveu no código do sistema', () => {
  const utf = Buffer.from('ação\n');
  const antigo = Buffer.from([0x61, 0xe7, 0xe3, 0x6f, 0x0a]); // "ação" em windows-1252
  assert.equal(R.textoDaSaida([utf, antigo, utf], 'win32'), 'ação\nação\nação\n');
  assert.equal(R.textoDaSaida([utf.subarray(0, 3), utf.subarray(3)], 'win32'), 'ação\n', 'um caractere cortado entre dois pedaços');
  assert.equal(R.textoDaSaida([utf], 'linux'), 'ação\n');
  assert.equal(R.textoDaSaida([], 'win32'), '');
});

test('a árvore de processos: o ps do Mac lido direito, o taskkill do Windows pelo caminho inteiro, e números que não servem', () => {
  const ps = () => ({ stdout: '    1     0\n  100     1\n  101   100\n  102   101\n  103   100\n  200     1\n lixo\n  100   102\n' });
  assert.deepEqual(A.descendentes(100, { plataforma: 'darwin', rodarFn: ps }).sort(), [101, 102, 103], 'e um número que se repete não vira um laço');
  assert.deepEqual(A.descendentes(200, { plataforma: 'darwin', rodarFn: ps }), []);
  const pedidos = [];
  const rodarFn = (...a) => { pedidos.push(a); return { status: 0 }; };
  assert.equal(A.matarArvore(4321, 'SIGINT', { plataforma: 'win32', env: { SystemRoot: 'D:\\Windows' }, rodarFn }), true);
  assert.deepEqual([pedidos[0][0], pedidos[0][1]], ['D:\\Windows\\System32\\taskkill.exe', ['/PID', '4321', '/T', '/F']]);
  A.matarArvore(4322, 'SIGKILL', { plataforma: 'win32', env: { SystemRoot: '..\\x' }, rodarFn });
  assert.equal(pedidos[1][0], 'C:\\Windows\\System32\\taskkill.exe', 'uma pasta estranha na variável não vale');
  for (const ruim of [0, 1, -1, 1.5, '12', null, undefined, NaN]) assert.equal(A.matarArvore(ruim, 'SIGKILL', { plataforma: 'win32', rodarFn }), false);
  assert.equal(pedidos.length, 2, 'nenhum número ruim chegou ao sistema');
});

test('matarArvore de verdade: um processo com filho e neto', async () => {
  const neto = dorminhoco('neto2');
  const filho = path.join(PASTA, 'filho2.js');
  fs.writeFileSync(filho, `require('child_process').spawn(process.execPath, [${JSON.stringify(neto.js)}], { stdio: 'ignore' }); setTimeout(() => {}, 120000);`);
  const p = spawn(process.execPath, [filho], { stdio: 'ignore' });
  const saiu = new Promise((r) => p.once('exit', r));
  assert.ok(await esperar(() => neto.pid() > 0));
  assert.equal(A.matarArvore(p.pid), true);
  await saiu;
  assert.ok(await esperar(() => !vivo(neto.pid())));
});

test('encerrarFilho: no Windows vai a árvore (o ffmpeg do Chocolatey é um atalho que abre o de verdade); nos outros, o sinal', () => {
  const feitos = [];
  const filho = { pid: 4321, kill: (s) => { feitos.push(['sinal', s]); return true; } };
  const matar = (pid) => { feitos.push(['árvore', pid]); return true; };
  assert.equal(A.encerrarFilho(filho, 'SIGTERM', { plataforma: 'win32', matar }), true);
  assert.equal(A.encerrarFilho(filho, 'SIGTERM', { plataforma: 'linux', matar }), true);
  assert.equal(A.encerrarFilho(filho, 'SIGKILL', { plataforma: 'win32', matar: () => false }), true, 'se a árvore não deu, o próprio processo');
  assert.deepEqual(feitos, [['árvore', 4321], ['sinal', 'SIGTERM'], ['sinal', 'SIGKILL']]);
  assert.equal(A.encerrarFilho({ kill() { throw new Error('já saiu'); } }), false);
});

test('processoComPrazo: o ambiente, a pasta, a entrada, o prazo com a árvore, e o programa que fica vivo guardando algo', async () => {
  const js = path.join(PASTA, 'eco.js');
  fs.writeFileSync(js, "let t = ''; process.stdin.on('data', (d) => { t += d; }).on('end', () => console.log(JSON.stringify([t, process.env.COR, require('path').basename(process.cwd())])));");
  const r = await rodarComPrazo(process.execPath, [js], { prazoMs: 20000, entrada: 'olá', env: { ...process.env, COR: 'azul' }, cwd: PASTA });
  assert.deepEqual([r.abriu, r.codigo, JSON.parse(r.saida)], [true, 0, ['olá', 'azul', path.basename(PASTA)]]);
  const d = dorminhoco('neto3');
  const pai = path.join(PASTA, 'pai3.js');
  fs.writeFileSync(pai, `require('child_process').spawn(process.execPath, [${JSON.stringify(d.js)}], { stdio: 'inherit' }); setTimeout(() => {}, 120000);`);
  const p = await rodarComPrazo(process.execPath, [pai], { prazoMs: 2500 });
  assert.equal(p.prazo, true);
  assert.ok(d.pid() > 0);
  assert.ok(await esperar(() => !vivo(d.pid())), 'o filho dele saiu junto');
  // solta: o programa aceita e deixa um filho segurando (o xclip faz assim); não dá para esperar a saída fechar
  const g = dorminhoco('guarda');
  const solta = path.join(PASTA, 'solta4.js');
  fs.writeFileSync(solta, `const f = require('child_process').spawn(process.execPath, [${JSON.stringify(g.js)}], { stdio: 'inherit', detached: true }); f.unref();`);
  const t = Date.now();
  const s = await rodarComPrazo(process.execPath, [solta], { prazoMs: 30000, solta: true });
  assert.deepEqual([s.abriu, s.codigo], [true, 0]);
  assert.ok(Date.now() - t < 15000);
  if (await esperar(() => g.pid() > 0)) A.matarArvore(g.pid());
});
