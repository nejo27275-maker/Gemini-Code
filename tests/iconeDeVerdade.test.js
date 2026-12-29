'use strict';
// v0.107.0: o ícone do Gemini Code numa máquina de verdade: criado com "app atalho", aberto pelo menu do sistema, e a janela
// dele conferida na tela. Com o site ligado, clicar de novo traz a mesma janela para a frente; "app desligar" e "app atalho
// remover" não deixam nada. E os lembretes que voltam quando a pessoa entra no computador ("routines boot"): aqui, o que o
// sistema faz ao entrar é feito à mão, porque estas máquinas não podem ser reiniciadas no meio do teste.
// Roda no CI no Windows, no Mac e no Linux (X11 e Wayland): .github/workflows/computador.yml.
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
const janela = require('../src/pc/janela');
const aoLigar = require('../src/pc/aoLigar');
const rotinas = require('../src/servicoRotinas');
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

/** Se a janela não aparece, o porquê: numa máquina do CI, sem isso, só dá para adivinhar. */
async function porque(t) {
  const dizer = (x) => t.diagnostic(String(x).slice(0, 4000));
  const a = siteAnotado();
  dizer(`o site: ${a ? `porta ${a.porta}, pid ${a.pid}, ${vivo(a.pid) ? 'ligado' : 'morto'}` : 'desligado'}; o navegador padrão: ${await janela.padrao(c)}`);
  if (process.env.GEMINI_CODE_GUARDAR_ICONE) await c.fazer('print', process.env.GEMINI_CODE_GUARDAR_ICONE).catch((e) => dizer(e.message));
  if (SISTEMA === 'windows') return;
  dizer(spawnSync('ps', ['-axo', 'pid,ppid,etime,args'], { encoding: 'utf8' }).stdout.split('\n').filter((l) => /chrom|edge|firefox|safari|gemini-code/i.test(l) && !/--type=/.test(l)).map((l) => l.slice(0, 230)).join('\n'));
  if (SISTEMA !== 'linux') return;
  for (const j of await janela.jeitos(c)) {
    const r = spawnSync(j.arquivo, [...j.args('about:blank'), '--enable-logging=stderr'], { argv0: j.argv0, timeout: 8000, encoding: 'utf8' });
    dizer(`${j.nome} (${j.arquivo}), 8 segundos: código ${r.status}, sinal ${r.signal}\n${String(r.stderr).slice(-1800)}`);
  }
}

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

test('o ícone: criar, abrir pelo menu, a janela na tela, clicar de novo, desligar e tirar', { skip: pular, timeout: 400000 }, async (t) => {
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
  // numa máquina nova, o Mac confere o navegador inteiro antes de abri-lo pela primeira vez
  const [chat] = await ate('a janela do chat', async () => { const l = await janelas(CHAT); return l.length ? l : null; }, 160000).catch(async (e) => { await porque(t); throw e; });
  t.diagnostic(`o clique, com ele desligado: ${Date.now() - t0} ms; ${JSON.stringify(chat)}`);
  if (SISTEMA === 'linux' && Date.now() - t0 > 20000) await porque(t);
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
  if (deNos) gemini('app', 'atalho', 'remover'); // se o teste de cima parou no meio
  assert.deepEqual(await arquivos(), []);
  deNos = true;
  t.diagnostic(gemini('app', 'atalho', '--todos', '--sem-mesa').trim().split('\n')[0]);
  const feitos = await arquivos();
  assert.equal(feitos.length, ATALHOS.length, feitos.join(' | '));
  for (const f of feitos.slice(0, 3)) conferirIcone(f);
  if (SISTEMA !== 'linux') assert.deepEqual(feitos.map((f) => path.basename(f).replace(/\.(?:lnk|app)$/, '').normalize()).sort(), ATALHOS.map((a) => a.nome).sort());
  assert.match(gemini('app', 'atalho', 'remover'), new RegExp(`Tirei os ${ATALHOS.length} ícones`));
  assert.deepEqual(await arquivos(), []);
});

/** O que o sistema faz quando a pessoa entra no computador, com o arquivo que nós criamos. */
function entrarNoComputador(arq) {
  if (SISTEMA === 'linux') return void execFileSync('gio', ['launch', arq], { cwd: '/', stdio: 'ignore' });
  if (SISTEMA === 'windows') return void execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Start-Process -FilePath $env:GC_LNK'], { env: { ...process.env, GC_LNK: arq } });
  const conta = `gui/${process.getuid()}`;
  spawnSync('launchctl', ['bootout', `${conta}/${aoLigar.ROTULO_DO_MAC}`], { timeout: 20000 });
  for (let i = 0; i < 10; i++) {
    const r = spawnSync('launchctl', ['bootstrap', conta, arq], { encoding: 'utf8', timeout: 20000 });
    if (r.status === 0) return;
    spawnSync('sleep', ['1']);
    if (i === 9) assert.fail(r.stderr);
  }
}

test('os lembretes voltam quando a pessoa entra no computador: criar, entrar, parar e tirar', { skip: pular, timeout: 180000 }, async (t) => {
  if (SISTEMA === 'linux') c.env.XDG_CURRENT_DESKTOP = process.env.XDG_CURRENT_DESKTOP = 'GNOME'; // um ambiente que abre a pasta autostart
  assert.deepEqual([aoLigar.instalado(c), rotinas.estado()], ['', { rodando: false }], 'este computador já usa o serviço de rotinas: o teste mexeria nele');
  t.after(() => { for (const x of [['boot', 'remover'], ['parar']]) spawnSync(process.execPath, [app.BIN, 'routines', ...x], { timeout: 60000 }); });
  const antes = new Set((await c.fazer('janelas')).map((j) => j.id));
  let t0 = Date.now();
  t.diagnostic(gemini('routines', 'boot', '--sim').trim().replace(/\n+/g, ' | '));
  t.diagnostic(`criar e já ligar: ${Date.now() - t0} ms`);
  const arq = aoLigar.instalado(c);
  assert.ok(fs.existsSync(arq), arq);
  if (SISTEMA === 'linux' && c.tem('desktop-file-validate')) execFileSync('desktop-file-validate', [arq], { stdio: 'pipe' });
  if (SISTEMA === 'mac') execFileSync('plutil', ['-lint', arq], { stdio: 'pipe' });
  const { pid } = rotinas.estado();
  assert.ok(pid, 'já está ligado agora');
  assert.match(gemini('routines', 'ligar'), /já está ligado/, 'nunca dois');

  gemini('routines', 'parar');
  await ate('o serviço parar', () => !rotinas.estado().rodando && !vivo(pid), 20000);
  await espera(2500);
  assert.equal(rotinas.estado().rodando, false, 'parado pela pessoa, ele fica parado');

  t0 = Date.now();
  entrarNoComputador(arq);
  await ate('o serviço voltar ao entrar no computador', () => rotinas.estado().rodando, 40000);
  t.diagnostic(`ao entrar no computador, ele volta em ${Date.now() - t0} ms: ${JSON.stringify(rotinas.estado())}`);
  if (SISTEMA === 'linux') assert.equal(fs.readlinkSync(`/proc/${rotinas.estado().pid}/cwd`), CASA, 'trabalha na pasta da pessoa');
  await espera(1500);
  assert.deepEqual((await c.fazer('janelas')).filter((j) => !antes.has(j.id)), [], 'nenhuma janela fica na tela');

  // um lembrete marcado para daqui a pouco sai sozinho, pelo serviço que o sistema ligou (ele olha a lista a cada 15 s)
  const lista = require('../src/routines');
  const { id } = lista.create({ name: 'Teste do Gemini Code', trigger: { type: 'once', runAt: new Date(Date.now() + 3000).toISOString(), timezone: 'America/Recife' }, action: { type: 'lembrete', titulo: 'Gemini Code', texto: 'Lembrete do teste' } });
  t.after(() => { try { lista.pause(id); } catch { /* já rodou */ } try { lista.remove(id); } catch { /* fica na lista */ } });
  lista.activate(id);
  t0 = Date.now();
  const [saiu] = await ate('o lembrete sair', () => { const l = lista.executions({ routineId: id }).filter((e) => e.status !== 'em_execucao'); return l.length ? l : null; }, 45000);
  t.diagnostic(`o lembrete: ${Date.now() - t0} ms; ${JSON.stringify(saiu)}`);
  assert.equal(saiu.ok !== false && !/fal/i.test(saiu.status), true, JSON.stringify(saiu));

  gemini('routines', 'boot', 'remover');
  assert.equal(aoLigar.instalado(c), '');
  assert.equal(fs.existsSync(arq), false);
  assert.equal(rotinas.estado().rodando, true, 'tirar não para o que está rodando');
  gemini('routines', 'parar');
  await ate('o serviço parar no fim', () => !rotinas.estado().rodando, 20000);
});
