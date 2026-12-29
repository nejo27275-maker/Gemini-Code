'use strict';
// v0.107.0: os lembretes, as automações e as rotinas ligando junto com o computador (src/pc/aoLigar.js) e o que o serviço
// ganhou para isso (src/servicoRotinas.js). Aqui, com sistemas de mentira; num Windows, num Mac e num Linux de verdade,
// tests/iconeDeVerdade.test.js.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-aoligar-')));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/pc/aoLigar');
const app = require('../src/pc/app');
const sr = require('../src/servicoRotinas');
const config = require('../src/config');
const { sistemaFalso } = require('./pcFalso');
const { WINDOWS } = require('./sistemaDoTeste');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const novaCasa = () => fs.mkdtempSync(path.join(HOME, 'casa-'));
const NODE = '/usr/bin/node';
const BIN = '/opt/meus programas/100% "meu"/bin/gemini-code.js';
const erro = (codigo) => ({ codigo });

// ---------------------------------------------------------------------------
// Linux
// ---------------------------------------------------------------------------

test('Linux: um arquivo de início, que os ambientes comuns abrem com a sessão; tirar é só apagar o nosso', async () => {
  const casa = novaCasa();
  const { c, feitos } = sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME', PATH: '/usr/bin' } });
  assert.equal(L.instalado(c, { casa }), '');
  const r = await L.criar(c, { casa, node: NODE, bin: BIN });
  const arq = path.join(casa, '.config', 'autostart', 'gemini-code-rotinas.desktop');
  assert.deepEqual(r, { jeito: 'autostart', arquivo: arq });
  assert.equal(feitos.length, 0, 'nada mais é preciso');
  const linhas = fs.readFileSync(arq, 'utf8').split('\n');
  assert.ok(linhas.includes('Exec=/usr/bin/node "/opt/meus programas/100%% \\\\"meu\\\\"/bin/gemini-code.js" routines service --ao-ligar'), linhas.join('\n'));
  assert.ok(linhas.includes('Terminal=false'));
  assert.ok(!linhas.some((l) => l.startsWith('NoDisplay')), 'aparece na lista de início do sistema: a pessoa também tira por lá');
  assert.ok(fs.existsSync(linhas.find((l) => l.startsWith('Icon=')).slice(5)), 'com desenho');
  assert.equal(L.instalado(c, { casa }), arq);
  assert.ok(app.anotado().path.split(path.delimiter).includes('/usr/bin') || WINDOWS, 'o PATH deste terminal fica anotado: sem ele, o serviço não acharia os programas da pessoa');
  // de novo: o mesmo arquivo
  assert.equal((await L.criar(c, { casa, node: '/outro/node', bin: BIN })).arquivo, arq);
  assert.match(fs.readFileSync(arq, 'utf8'), /^Exec=\/outro\/node /m);
  assert.deepEqual(await L.remover(c, { casa }), [arq]);
  assert.deepEqual([fs.existsSync(arq), L.instalado(c, { casa }), await L.remover(c, { casa })], [false, '', []]);
});

test('Linux sem um ambiente que lê essa pasta: um serviço da conta no systemd; sem ele, o arquivo e um aviso', async () => {
  const casa = novaCasa();
  const { c, linhas } = sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: 'sway' } });
  const r = await L.criar(c, { casa, node: NODE, bin: BIN });
  const arq = path.join(casa, '.config', 'systemd', 'user', 'gemini-code-rotinas.service');
  assert.deepEqual(r, { jeito: 'systemd', arquivo: arq, ligou: true });
  assert.deepEqual(linhas(), ['show-environment', 'daemon-reload', 'enable gemini-code-rotinas.service', 'restart gemini-code-rotinas.service'].map((l) => `systemctl --user ${l}`));
  assert.ok(fs.readFileSync(arq, 'utf8').includes('ExecStart="/usr/bin/node" "/opt/meus programas/100%% \\"meu\\"/bin/gemini-code.js" "routines" "service" "--ao-ligar"\n'));
  assert.equal(L.instalado(c, { casa }), arq);
  linhas().length = 0;
  assert.deepEqual(await L.remover(c, { casa }), [arq]);
  assert.deepEqual(linhas().slice(-2), ['systemctl --user disable gemini-code-rotinas.service', 'systemctl --user daemon-reload'], 'não para o que está rodando agora');
  assert.equal(fs.existsSync(arq), false);

  // num servidor, sem ambiente nenhum: diz como ligar sem ninguém entrar
  const servidor = sistemaFalso('linux', { env: {} });
  assert.match((await L.criar(servidor.c, { casa, node: NODE, bin: BIN })).aviso, /loginctl enable-linger/);

  // o systemd recusou: não fica nada para trás
  const recusa = sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: 'i3' }, responder: (p) => (p.args.includes('enable') ? erro(1) : '') });
  await assert.rejects(L.criar(recusa.c, { casa: novaCasa(), node: NODE, bin: BIN }), /o systemd não aceitou/);

  // sem systemd (ou sem o da conta): o arquivo de início, dizendo o que fazer se o ambiente não o ler
  for (const o of [{ tem: [] }, { responder: () => erro(1) }]) {
    const outra = novaCasa();
    const x = sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: 'Hyprland' }, ...o });
    const f = await L.criar(x.c, { casa: outra, node: NODE, bin: BIN });
    assert.equal(f.jeito, 'autostart');
    assert.match(f.aviso, /o Hyprland pode não ler .*autostart\), ponha no arquivo de início do seu ambiente: gemini-code routines ligar$/);
  }
});

test('Linux: trocar de ambiente não deixa os dois jeitos ligados; XDG_CONFIG_HOME vale', async () => {
  const casa = novaCasa();
  const de = (nome, extra = {}) => sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: nome, ...extra } });
  const a = (await L.criar(de('sway').c, { casa, node: NODE, bin: BIN })).arquivo;
  const gnome = de('GNOME');
  const b = (await L.criar(gnome.c, { casa, node: NODE, bin: BIN })).arquivo;
  assert.deepEqual([fs.existsSync(a), fs.existsSync(b)], [false, true]);
  assert.ok(gnome.linhas().includes('systemctl --user disable gemini-code-rotinas.service'));
  const outra = path.join(casa, 'configs');
  const c = (await L.criar(de('KDE', { XDG_CONFIG_HOME: outra }).c, { casa, node: NODE, bin: BIN })).arquivo;
  assert.equal(c, path.join(outra, 'autostart', 'gemini-code-rotinas.desktop'));
});

test('um arquivo da pessoa com o mesmo nome fica como está, e um link nunca é seguido', { skip: WINDOWS && 'links e pastas do Linux e do Mac' }, async () => {
  const casa = novaCasa();
  const linux = sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: 'GNOME' } }).c;
  const mac = sistemaFalso('darwin');
  for (const [c, arq] of [
    [linux, path.join(casa, '.config', 'autostart', 'gemini-code-rotinas.desktop')],
    [mac.c, path.join(casa, 'Library', 'LaunchAgents', 'br.geminicode.rotinas.plist')],
  ]) {
    fs.mkdirSync(path.dirname(arq), { recursive: true });
    fs.writeFileSync(arq, 'meu');
    await assert.rejects(L.criar(c, { casa, node: NODE, bin: BIN, esperaMs: 0 }), /já existe um arquivo seu/);
    assert.deepEqual([fs.readFileSync(arq, 'utf8'), L.instalado(c, { casa }), await L.remover(c, { casa })], ['meu', '', []]);
    const alvo = path.join(casa, `alvo-${path.basename(arq)}`);
    fs.writeFileSync(alvo, `x ${L.MARCA}`);
    fs.rmSync(arq);
    fs.symlinkSync(alvo, arq);
    await assert.rejects(L.criar(c, { casa, node: NODE, bin: BIN, esperaMs: 0 }), /já existe um arquivo seu/);
    assert.deepEqual([fs.readFileSync(alvo, 'utf8'), await L.remover(c, { casa })], [`x ${L.MARCA}`, []]);
  }
  assert.equal(mac.feitos.length, 0, 'nem chega a chamar o launchctl');
});

test('systemd de verdade: ele lê o nosso serviço sem reclamar, com qualquer caminho; um caminho com quebra de linha é recusado', { skip: spawnSync('systemd-analyze', ['--version']).status !== 0 && 'sem o systemd-analyze' }, () => {
  const dir = novaCasa();
  const bin = path.join(dir, 'meus programas', '100% "meu" $HOME');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'gemini-code.js'), '');
  const reclama = (nome, texto) => {
    fs.writeFileSync(path.join(dir, nome), texto);
    return spawnSync('systemd-analyze', ['verify', '--user', '--man=no', path.join(dir, nome)], { encoding: 'utf8', timeout: 30000, env: { ...process.env, XDG_RUNTIME_DIR: dir } }).stderr.split('\n').filter((l) => l.includes(nome));
  };
  const texto = L.textoDoSystemd({ node: process.execPath, bin: path.join(bin, 'gemini-code.js') });
  assert.deepEqual(reclama('bom.service', texto), []);
  assert.equal(reclama('ruim.service', texto.replace(process.execPath, '/nao/existe')).length, 1, 'e ele reclama de um errado');
  assert.throws(() => L.textoDoSystemd({ node: NODE, bin: '/a\nExecStart=/bin/mal' }), /quebra de linha/);
  assert.throws(() => L.textoDoAutostart({ node: NODE, bin: '/a\nExec=/bin/mal', icone: '/i.png' }), /quebra de linha/);
});

// ---------------------------------------------------------------------------
// Mac e Windows
// ---------------------------------------------------------------------------

test('Mac: um item de início da conta, que volta sozinho se cair; o de antes sai primeiro', async () => {
  const casa = novaCasa();
  let vezes = 0;
  // o launchd recusa o novo enquanto o de antes ainda está saindo
  const { c, feitos, linhas } = sistemaFalso('darwin', { responder: (p) => (p.args[0] === 'bootstrap' && ++vezes < 3 ? erro(5) : '') });
  const r = await L.criar(c, { casa, node: NODE, bin: '/Users/zé/a & b/gemini-code.js', uid: 501, esperaMs: 1 });
  const arq = path.join(casa, 'Library', 'LaunchAgents', 'br.geminicode.rotinas.plist');
  assert.deepEqual(r, { jeito: 'mac', arquivo: arq, ligou: true });
  assert.deepEqual(linhas(), ['launchctl bootout gui/501/br.geminicode.rotinas', ...Array(3).fill(`launchctl bootstrap gui/501 ${arq}`)]);
  const plist = fs.readFileSync(arq, 'utf8');
  assert.match(plist, /<array>\s*<string>\/usr\/bin\/node<\/string>\s*<string>\/Users\/zé\/a &amp; b\/gemini-code\.js<\/string>\s*<string>routines<\/string>\s*<string>service<\/string>\s*<string>--ao-ligar<\/string>\s*<\/array>/);
  assert.match(plist, /<key>KeepAlive<\/key>\s*<dict>\s*<key>SuccessfulExit<\/key>\s*<false\/>/, 'parado pela pessoa, fica parado');
  if (spawnSync('python3', ['--version']).status === 0) {
    const lido = JSON.parse(spawnSync('python3', ['-I', '-c', 'import plistlib,json,sys; print(json.dumps(plistlib.load(open(sys.argv[1],"rb"))))', arq], { encoding: 'utf8' }).stdout);
    assert.deepEqual([lido.Label, lido.RunAtLoad, lido.KeepAlive, lido.WorkingDirectory], ['br.geminicode.rotinas', true, { SuccessfulExit: false }, casa]);
  }
  assert.equal(L.instalado(c, { casa }), arq);
  feitos.length = 0;
  assert.deepEqual(await L.remover(c, { casa }), [arq]);
  assert.equal(feitos.length, 0, 'o que está rodando agora continua');
  // sem uma sessão na tela (por SSH), o launchd não o liga agora; ele liga na próxima entrada
  const ssh = sistemaFalso('darwin', { responder: () => erro(125) });
  assert.equal((await L.criar(ssh.c, { casa, node: NODE, bin: BIN, uid: 501, esperaMs: 0 })).ligou, false);
});

test('Windows: um atalho na pasta Inicializar, que põe o serviço em segundo plano; um da pessoa fica como está', async () => {
  const casa = novaCasa();
  const lnk = path.join(casa, 'Gemini Code lembretes e automações.lnk');
  const pedidos = [];
  let feito = true;
  const { c } = sistemaFalso('win32', {
    responder: (p) => {
      const d = JSON.parse(p.entrada);
      pedidos.push(d);
      if (d.pastas) return JSON.stringify([lnk]);
      if (feito) fs.writeFileSync(lnk, 'x');
      return JSON.stringify([{ nome: d.atalhos[0].nome, pasta: 'Startup', arquivo: lnk, feito }]);
    },
  });
  assert.equal(L.instalado(c, { casa }), '');
  assert.deepEqual(await L.criar(c, { casa, node: 'C:\\node.exe', bin: 'C:\\gemini code\\gemini-code.js' }), { jeito: 'windows', arquivo: lnk });
  const [{ atalhos: [a], marca }] = pedidos;
  assert.deepEqual([a.nome, a.args, a.pastas, marca], ['Gemini Code lembretes e automações', '"C:\\gemini code\\gemini-code.js" routines ligar --ao-ligar', ['Startup'], ` (${L.MARCA})`]);
  assert.ok(a.texto.endsWith(marca) && a.texto.length < 260 && !/[<>:"/\\|?*]/.test(a.nome), 'a descrição leva a marca, e o nome serve de nome de arquivo');
  assert.equal(L.instalado(c, { casa }), lnk);
  assert.deepEqual(await L.remover(c, { casa }), [lnk]);
  assert.deepEqual([pedidos[1].pastas, pedidos[1].tirar, pedidos[1].marca], [['Startup'], true, marca]);
  fs.rmSync(lnk);
  assert.equal(L.instalado(c, { casa }), '', 'apagado à mão: já não liga');
  feito = false;
  await assert.rejects(L.criar(c, { casa, node: 'C:\\node.exe', bin: 'C:\\g.js' }), /já existe um atalho seu/);
});

// ---------------------------------------------------------------------------
// O serviço
// ---------------------------------------------------------------------------

test('ligar junto liga agora também; no celular, pelo Termux:Boot; onde não existe, diz', { skip: WINDOWS && 'os scripts do celular são do Linux' }, async () => {
  const casa = novaCasa();
  let ligados = 0;
  const ligar = () => { ligados++; };
  const { c } = sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: 'KDE' } });
  const o = { home: casa, c, termux: false, ligar };
  assert.deepEqual(sr.ligaJunto(o), { onde: 'computador', junto: false });
  const r = await sr.ligarJunto(true, o);
  assert.deepEqual([r.onde, r.junto, r.aviso, ligados], ['computador', true, undefined, 1]);
  assert.deepEqual(await sr.ligarJunto(false, o), { onde: 'computador', junto: false, arquivo: [r.arquivo] });
  assert.deepEqual((await sr.ligarJunto(false, o)).arquivo, []);
  assert.equal(ligados, 1, 'tirar não mexe no que está ligado');
  // o próprio sistema já o ligou: não liga outro
  const comSystemd = sistemaFalso('linux', { env: { XDG_CURRENT_DESKTOP: 'sway' } }).c;
  await sr.ligarJunto(true, { ...o, c: comSystemd });
  assert.equal(ligados, 1);
  // no celular
  const cel = { home: novaCasa(), prefix: '/data/data/com.termux/files/usr', termux: true, ligar };
  assert.deepEqual(sr.ligaJunto(cel), { onde: 'celular', junto: false });
  const b = await sr.ligarJunto(true, cel);
  assert.deepEqual([b.onde, b.junto, ligados], ['celular', true, 2]);
  assert.match(b.aviso, /Termux:Boot/);
  assert.deepEqual((await sr.ligarJunto(false, cel)).arquivo, [b.arquivo]);
  fs.writeFileSync(b.arquivo, '#!/bin/sh\necho meu\n');
  await assert.rejects(sr.ligarJunto(true, cel), /não foi criado pelo gemini-code/);
  assert.equal(ligados, 2);
  // um Android sem o Termux: não há como
  const { c: outro } = sistemaFalso('android');
  assert.equal(sr.ligaJunto({ ...o, c: outro }), null);
  await assert.rejects(L.criar(outro, { casa }), /Windows, Mac e Linux/);
});

test('depois de reiniciar o computador, a trava de antes não vale: no Mac pela linha de comando, no Windows pelo sinal', async (t) => {
  const arq = config.SERVICO_ROTINAS_PATH;
  t.after(() => fs.rmSync(arq, { force: true }));
  // o pid é deste teste: vivo, mas não é um serviço de rotinas (é o que acontece com um pid reaproveitado)
  const travar = (segundosAtras) => {
    fs.writeFileSync(arq, JSON.stringify({ pid: process.pid, desde: new Date().toISOString(), porta: 1 }));
    const d = new Date(Date.now() - segundosAtras * 1000);
    fs.utimesSync(arq, d, d);
  };
  travar(0);
  const mac = (linha) => sr.estado({ plataforma: 'darwin', lerPs: () => linha }).rodando;
  assert.equal(mac('/usr/local/bin/node /Users/zé/minhas coisas/gemini-code/bin/gemini-code.js routines service --ao-ligar\n'), true);
  assert.equal(mac('node /opt/homebrew/bin/gemini-code routines servico\n'), true);
  for (const outra of ['/Applications/Safari.app/Contents/MacOS/Safari\n', 'node /x/gemini-code.js site\n', 'node /x/gemini-code.js routines ligar\n', 'node /x/nao-gemini-code.js routines service\n', '', null]) assert.equal(mac(outra), false, String(outra));
  const windows = (uptime) => sr.estado({ plataforma: 'win32', uptime: () => uptime }).rodando;
  assert.equal(windows(5000), true);
  travar(90);
  assert.equal(windows(5000), true, 'o sinal é renovado a cada 30 segundos: um atraso não derruba');
  assert.equal(windows(60), false, 'o sinal é de antes de o computador ligar');
  travar(150);
  assert.equal(windows(5000), false);
  // o serviço renova o sinal sozinho, e para quando solta a trava
  t.mock.timers.enable({ apis: ['setInterval'] });
  fs.rmSync(arq);
  const soltar = sr.travar({ porta: 5 });
  const antes = new Date(Date.now() - 100000);
  fs.utimesSync(arq, antes, antes);
  t.mock.timers.tick(30000);
  assert.ok(Date.now() - fs.statSync(arq).mtimeMs < 5000, 'renovado');
  soltar();
  t.mock.timers.tick(60000);
  assert.equal(fs.existsSync(arq), false);
  // no Windows, parar termina o processo na hora, sem ele poder soltar a trava
  travar(0);
  const sinais = [];
  assert.deepEqual(sr.parar({ plataforma: 'win32', uptime: () => 5000, matar: (...a) => sinais.push(a) }), { parado: true, pid: process.pid });
  assert.deepEqual([sinais, fs.existsSync(arq)], [[[process.pid, 'SIGTERM']], false]);
});
