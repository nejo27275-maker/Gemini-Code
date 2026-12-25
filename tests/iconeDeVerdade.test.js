'use strict';
// v0.107.0: o ícone do Gemini Code numa máquina de verdade: criado com "app atalho", aberto pelo menu do sistema, e a janela
// dele conferida na tela. Com o site ligado, clicar de novo traz a mesma janela para a frente; "app desligar" e "app atalho
// remover" não deixam nada. Roda no CI no Windows, no Mac e no Linux (X11 e Wayland): .github/workflows/computador.yml.
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const pular = process.env.GEMINI_CODE_EXIGIR_PC === '1' ? false : 'cria ícones e abre janelas nesta máquina: só roda com GEMINI_CODE_EXIGIR_PC=1 (o CI liga)';
const SISTEMA = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
const PASTA = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-icone-')));
// no Linux tudo segue a pasta da pessoa, e o teste usa uma vazia; o Windows e o Mac abrem os ícones com a da conta de verdade
if (SISTEMA === 'linux') {
  for (const v of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME']) delete process.env[v];
  process.env.HOME = PASTA;
  fs.mkdirSync(path.join(PASTA, 'Área de trabalho'));
  fs.mkdirSync(path.join(PASTA, '.config'));
  fs.writeFileSync(path.join(PASTA, '.config', 'user-dirs.dirs'), 'XDG_DESKTOP_DIR="$HOME/Área de trabalho"\n');
}
const CASA = require('../src/config').pastaDoUsuario();
const pc = require('../src/computador');
const ferramenta = require('../src/tools/computadorTools');
const { siteAnotado } = require('../src/siteComando');
const { acharLnk } = require('../src/pc/atalhos');
const app = require('../src/pc/app');
const c = pc.preparado();
ferramenta._testar({ ask: async () => 's', suspensas: () => false, papel: () => null, loadConfig: () => ({}) });

const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function ate(oQue, f, prazoMs = 45000) {
  for (const fim = Date.now() + prazoMs; ;) {
    const r = await f();
    if (r) return r;
    if (Date.now() > fim) assert.fail(`não aconteceu: ${oQue}\n${JSON.stringify(await c.fazer('janelas').catch((e) => e.message))}`);
    await espera(200);
  }
}
/** Um comando do gemini-code, como a pessoa escreve no terminal. */
function gemini(...args) {
  const r = spawnSync(process.execPath, [app.BIN, ...args], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 150000, windowsHide: true });
  assert.equal(r.status, 0, `gemini-code ${args.join(' ')}\n${r.stdout}\n${r.stderr}${r.error || ''}`);
  return r.stdout;
}
async function usar(acao, args = {}) {
  const r = await ferramenta.execute('computador', { acao, ...args });
  assert.doesNotMatch(r, /^Erro/, `${acao} ${JSON.stringify(args)}`);
  return r;
}
const CHAT = /^Gemini Code — chat/;
const DESIGN = /^Gemini Code — Design/;
const janelas = async (titulo) => (await c.fazer('janelas')).filter((j) => titulo.test(j.titulo));
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Os arquivos que os ícones ocupam: no menu e na área de trabalho. */
async function arquivos() {
  if (SISTEMA === 'windows') return acharLnk(c, ['Programs', 'DesktopDirectory', 'Startup']);
  const pastas = SISTEMA === 'mac' ? [path.join(CASA, 'Applications')] : [path.join(CASA, '.local', 'share', 'applications'), path.join(CASA, 'Área de trabalho')];
  return pastas.flatMap((d) => { try { return fs.readdirSync(d).filter((n) => /^gemini/i.test(n)).map((n) => path.join(d, n)); } catch { return []; } });
}
/** Numa máquina nova, o navegador abre as boas-vindas antes de tudo: aqui ele fica como o de quem já o usou uma vez. */
function navegadorJaUsado() {
  const pastas = SISTEMA === 'windows' ? ['Google\\Chrome\\User Data', 'Microsoft\\Edge\\User Data'].map((p) => path.join(process.env.LOCALAPPDATA, p))
    : SISTEMA === 'mac' ? [path.join(CASA, 'Library', 'Application Support', 'Google', 'Chrome')] : [path.join(CASA, '.config', 'google-chrome')];
  for (const p of pastas) { if (fs.existsSync(p)) continue; fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, 'First Run'), ''); }
}
/** O que outro programa lê no ícone. */
function conferirIcone(arq) {
  if (SISTEMA === 'linux') {
    if (c.tem('desktop-file-validate')) execFileSync('desktop-file-validate', [arq], { stdio: 'pipe' });
    return execFileSync('gio', ['info', '-a', 'metadata::trusted', arq], { encoding: 'utf8' });
  }
  if (SISTEMA === 'mac') {
    execFileSync('plutil', ['-lint', path.join(arq, 'Contents', 'Info.plist')], { stdio: 'pipe' });
    return execFileSync('sips', ['-g', 'pixelWidth', path.join(arq, 'Contents', 'Resources', 'icone.icns')], { encoding: 'utf8' });
  }
  const r = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:GC_LNK); $s | Select-Object TargetPath,Arguments,WorkingDirectory,WindowStyle,IconLocation | ConvertTo-Json -Compress'], { encoding: 'utf8', env: { ...process.env, GC_LNK: arq } }));
  assert.equal(r.TargetPath.toLowerCase(), process.execPath.toLowerCase());
  assert.ok(r.Arguments.includes('app abrir'), r.Arguments);
  assert.equal(r.WindowStyle, 7, 'a janela do Node começa minimizada');
  assert.ok(fs.existsSync(r.IconLocation.replace(/,0$/, '')), r.IconLocation);
  return JSON.stringify(r);
}

let deNos = false;
test.after(async () => {
  if (pular) return;
  // se algo falhou no meio: nada fica ligado, aberto nem criado
  const a = siteAnotado();
  if (a && a.semTerminal) spawnSync(process.execPath, [app.BIN, 'app', 'desligar'], { timeout: 60000 });
  if (deNos) spawnSync(process.execPath, [app.BIN, 'app', 'atalho', 'remover'], { timeout: 60000 });
  try { for (const j of [...await janelas(CHAT), ...await janelas(DESIGN)]) await c.fazer('fechar', j.id); } catch { /* sem janelas */ }
  await espera(1500);
  fs.rmSync(PASTA, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

test('o ícone: criar, abrir pelo menu, a janela na tela, clicar de novo, desligar e tirar', { skip: pular, timeout: 280000 }, async (t) => {
  assert.deepEqual([await arquivos(), siteAnotado()], [[], null], 'este computador já tem os ícones ou o site ligado: o teste mexeria neles');
  navegadorJaUsado();
  deNos = true;
  t.diagnostic(gemini('app', 'atalho').trim().replace(/\n+/g, ' | '));
  const feitos = await arquivos();
  assert.equal(feitos.length, SISTEMA === 'mac' ? 1 : 2, feitos.join(' | '));
  for (const f of feitos) t.diagnostic(`${f}: ${conferirIcone(f).trim().replace(/\s+/g, ' ')}`);

  // pelo menu do sistema: ele precisa ter visto o ícone novo
  await ate('o menu mostrar o ícone', async () => (await usar('apps')).split('\n').includes('Gemini Code'), 60000);
  const antes = new Set((await c.fazer('janelas')).map((j) => j.id));
  const clicar = async () => { const t0 = Date.now(); await usar('abrir', { alvo: 'Gemini Code' }); return t0; };
  let t0 = await clicar();
  let chat;
  try { [chat] = await ate('a janela do chat', async () => { const l = await janelas(CHAT); return l.length ? l : null; }, 60000); } catch (e) {
    // o motivo: o que está rodando, o site e o mesmo comando do ícone, com o que ele diz
    if (SISTEMA !== 'windows') t.diagnostic(spawnSync('ps', ['-axo', 'pid,ppid,args'], { encoding: 'utf8' }).stdout.split('\n').filter((l) => /gemini-code|[Cc]hrome.*--app/.test(l)).map((l) => l.slice(0, 220)).slice(0, 12).join(' | '));
    t.diagnostic(`site: ${JSON.stringify(siteAnotado(), (k, v) => (k === 'token' ? undefined : v))}`);
    const r = spawnSync(process.execPath, [app.BIN, 'app', 'abrir'], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 90000 });
    t.diagnostic(`o mesmo pelo terminal: código ${r.status} ${r.stdout} ${r.stderr}`.replace(/token=[^\s&]+/g, 'token=…').replace(/\n+/g, ' | ').slice(0, 1500));
    await espera(5000);
    t.diagnostic(`janelas depois: ${JSON.stringify(await c.fazer('janelas').catch((x) => x.message)).slice(0, 600)}`);
    throw e;
  }
  t.diagnostic(`o clique, com ele desligado: ${Date.now() - t0} ms; ${JSON.stringify(chat)}`);
  const site = siteAnotado();
  assert.equal(site.semTerminal, true);
  assert.equal(fs.realpathSync(site.pasta), fs.realpathSync(path.join(CASA, 'GeminiCode')), 'trabalha na pasta GeminiCode');
  // nenhuma janela de terminal fica: só a do Gemini Code é nova
  const novas = await ate('só sobrar a janela dele', async () => { const l = (await c.fazer('janelas')).filter((j) => !antes.has(j.id)); return l.length === 1 ? l : null; }, 20000);
  assert.match(novas[0].titulo, CHAT);
  await espera(1500);
  const foto = path.join(PASTA, 'icone.png');
  await usar('tela', { arquivo: foto });
  if (process.env.GEMINI_CODE_GUARDAR_ICONE) fs.copyFileSync(foto, process.env.GEMINI_CODE_GUARDAR_ICONE);

  t0 = Date.now();
  gemini('app', 'abrir', 'design');
  const [design] = await ate('a janela do Design', async () => { const l = await janelas(DESIGN); return l.length ? l : null; });
  t.diagnostic(`outra página, com ele ligado: ${Date.now() - t0} ms; ${JSON.stringify(design)}`);
  assert.equal(siteAnotado().pid, site.pid, 'o mesmo site');
  if (SISTEMA !== 'mac') {
    await ate('a do Design ficar na frente', async () => (await janelas(DESIGN))[0].frente, 10000);
    t0 = await clicar();
    await ate('a do chat voltar para a frente', async () => (await janelas(CHAT)).some((j) => j.frente), 20000);
    t.diagnostic(`o clique, com a janela aberta: ${Date.now() - t0} ms`);
    await espera(1500);
    assert.deepEqual((await janelas(CHAT)).map((j) => j.id), [chat.id], 'a mesma janela, e não mais uma');
  }

  assert.match(gemini('app', 'desligar'), /Gemini Code desligado/);
  await ate('o site terminar', () => !vivo(site.pid), 15000);
  assert.equal(siteAnotado(), null);
  assert.match(gemini('app', 'desligar'), /já está desligado/);

  // de novo, pelo ícone: na mesma porta, para as páginas acharem o que guardaram no navegador
  await clicar();
  const outro = await ate('ligar de novo', () => siteAnotado());
  assert.equal(outro.porta, site.porta);
  assert.notEqual(outro.pid, site.pid);
  await ate('a segunda janela', async () => (await janelas(CHAT)).length === 2 || (SISTEMA === 'mac' && (await janelas(CHAT)).length));
  gemini('app', 'desligar');
  // uma de cada vez, lendo a lista de novo: no Mac, o número de cada janela muda quando outra do mesmo app fecha
  for (let vez = 0; vez < 5; vez++) { const [j] = [...await janelas(CHAT), ...await janelas(DESIGN)]; if (!j) break; await c.fazer('fechar', j.id); await espera(700); }
  await ate('as janelas fecharem', async () => !(await janelas(CHAT)).length && !(await janelas(DESIGN)).length, 15000);

  assert.match(gemini('app', 'atalho', 'remover'), /Suas conversas e arquivos ficaram como estavam/);
  assert.deepEqual(await arquivos(), []);
  await ate('o ícone sair do menu', async () => !(await usar('apps')).split('\n').includes('Gemini Code'), 60000);
});

test('um ícone para cada página, e tirar todos', { skip: pular, timeout: 180000 }, async (t) => {
  const { ATALHOS } = require('../src/appCommands');
  t.diagnostic(gemini('app', 'atalho', '--todos', '--sem-mesa').trim().split('\n')[0]);
  const feitos = await arquivos();
  assert.equal(feitos.length, ATALHOS.length, feitos.join(' | '));
  for (const f of feitos.slice(0, 3)) conferirIcone(f);
  if (SISTEMA !== 'linux') assert.deepEqual(feitos.map((f) => path.basename(f).replace(/\.(?:lnk|app)$/, '').normalize()).sort(), ATALHOS.map((a) => a.nome).sort());
  assert.match(gemini('app', 'atalho', 'remover'), new RegExp(`Tirei os ${ATALHOS.length} ícones`));
  assert.deepEqual(await arquivos(), []);
});
