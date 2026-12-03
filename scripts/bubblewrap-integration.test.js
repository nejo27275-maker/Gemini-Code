'use strict';

// Integration test: runs an actual child process inside Bubblewrap, rather
// than merely asserting the generated bwrap argv.
//
// v0.84.0: este teste veio de outro ramo, escrito para a segunda sandbox (a do run_checks, com uma HOME privada), que
// ficou de fora na junção: a sandbox é uma só, a do src/sandbox.js. Agora ele confere o contrato dela pelas duas portas
// de entrada (o run_checks e o run_shell): grava só no projeto (a pasta em que o gemini-code foi aberto); o resto do
// disco, a HOME inclusive, só lê; um /tmp descartável; nada de rede (nem a da própria máquina); variáveis com cara de
// segredo ficam de fora; as pastas de credencial da HOME e os arquivos de segredo do projeto (.env) ficam invisíveis.
// Os testes de fuga de cada parte estão no tests/sandbox.test.js, que o CI roda com o bubblewrap de verdade.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');

const probe = spawnSync('bwrap', ['--version'], { encoding: 'utf8' });
const bwrapAvailable = !probe.error && probe.status === 0;

const { rodar } = require('../src/tools/checkTools');
const { runCommand } = require('../src/tools/shellTools');

// O projeto é a pasta atual do processo, como quando a pessoa abre o gemini-code nela. Fora dele, uma pasta no /tmp
// aparece só leitura (o tests/sandbox.test.js confere isso): gravável, o modelo liberaria qualquer pasta só escolhendo
// o cwd.
async function noProjeto(pasta, fn) {
  const antes = process.cwd();
  process.chdir(pasta);
  try { return await fn(); } finally { process.chdir(antes); }
}

// Um token de mentira no ambiente do processo: a sandbox não pode passá-lo adiante.
async function comTokenFalso(fn) {
  const antes = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = 'fake-bwrap-test-token-not-a-secret';
  try { return await fn(); } finally {
    if (antes === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = antes;
  }
}

async function servidorDaMaquina(t) {
  const server = net.createServer((socket) => socket.end('host-network-reached'));
  const estado = { conexoes: 0 };
  server.on('connection', () => { estado.conexoes++; });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  estado.porta = server.address().port;
  return estado;
}

const linhaJson = (saida) => String(saida).split(/\r?\n/).find((line) => line.trim().startsWith('{'));

test('Bubblewrap esta instalado quando o job exige o teste real', {
  skip: process.env.REQUIRE_BWRAP !== '1' && !bwrapAvailable
}, () => {
  assert.equal(bwrapAvailable, true, probe.stderr || probe.error?.message || 'bwrap ausente');
});

test('run_checks na sandbox real: grava no projeto; o disco e a HOME só leem; sem token e sem rede', {
  skip: !bwrapAvailable,
  timeout: 15000
}, async (t) => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-bwrap-workspace-'));
  const hostHome = os.homedir();
  const marca = process.pid + '-' + Date.now();
  const privateTmp = path.join(os.tmpdir(), 'gemini-bwrap-private-' + marca);
  const etcProbe = '/etc/gemini-code-bwrap-probe-' + marca;
  const homeProbe = path.join(hostHome, '.gemini-code-bwrap-probe-' + marca);
  const rede = await servidorDaMaquina(t);

  t.after(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
    for (const f of [privateTmp, etcProbe, homeProbe]) {
      try { fs.rmSync(f, { force: true }); } catch { /* não foi criado: era o esperado */ }
    }
  });

  const program = String.raw`
(async () => {
const fs = require('node:fs');
const net = require('node:net');
const [portText, privateTmp, etcProbe, homeProbe] = process.argv.slice(1);
const result = {};
const tentar = (nome, fn) => {
  try { fn(); result[nome] = true; } catch (error) { result[nome] = false; result[nome + 'Error'] = error.code || error.message; }
};
tentar('workspaceWritable', () => {
  fs.writeFileSync('workspace-proof.txt', 'workspace-write-ok');
  if (fs.readFileSync('workspace-proof.txt', 'utf8') !== 'workspace-write-ok') throw new Error('conteúdo diferente');
});
tentar('privateTmpWritable', () => fs.writeFileSync(privateTmp, 'private-tmpfs-only'));
tentar('hostRootWritable', () => fs.writeFileSync(etcProbe, 'must-not-reach-host-root'));
tentar('hostHomeWritable', () => fs.writeFileSync(homeProbe, 'must-not-reach-host-home'));
result.hostTokenVisible = Boolean(process.env.GITHUB_TOKEN);
result.networkReachable = await new Promise((resolve) => {
  const socket = net.createConnection({ host: '127.0.0.1', port: Number(portText) });
  const finish = (value) => { socket.destroy(); resolve(value); };
  socket.setTimeout(1000);
  socket.once('connect', () => finish(true));
  socket.once('error', () => finish(false));
  socket.once('timeout', () => finish(false));
});
console.log(JSON.stringify(result));
})().catch((error) => { console.error(error); process.exitCode = 1; });
`;

  const execution = await comTokenFalso(() => noProjeto(workspace, () => rodar({
    label: 'bubblewrap-integration',
    bin: process.execPath,
    args: ['-e', program, String(rede.porta), privateTmp, etcProbe, homeProbe]
  }, workspace, { sandbox: true })));

  assert.equal(execution.ok, true, execution.saida);
  assert.equal(execution.sandboxed, true);
  const outputLine = linhaJson(execution.saida);
  assert.ok(outputLine, 'o processo isolado deve devolver um relatório JSON');
  const result = JSON.parse(outputLine);
  const msg = JSON.stringify(result);

  assert.equal(result.workspaceWritable, true, msg);
  assert.equal(result.privateTmpWritable, true, msg);
  assert.equal(result.hostRootWritable, false, msg);
  assert.equal(result.hostHomeWritable, false, msg);
  assert.equal(result.hostTokenVisible, false, msg);
  assert.equal(result.networkReachable, false, msg);
  assert.equal(rede.conexoes, 0, 'o processo isolado não pode conectar ao servidor loopback do host');
  assert.equal(fs.existsSync(privateTmp), false, 'arquivos no /tmp do sandbox não podem aparecer no /tmp do host');
  assert.equal(fs.existsSync(etcProbe), false, 'o sistema raiz do host deve permanecer somente leitura');
  assert.equal(fs.existsSync(homeProbe), false, 'a HOME do host deve permanecer somente leitura');
  assert.equal(fs.readFileSync(path.join(workspace, 'workspace-proof.txt'), 'utf8'), 'workspace-write-ok');
});

test('run_shell na sandbox real: credenciais da HOME e .env do projeto invisíveis; HOME só leitura; sem rede', {
  skip: !bwrapAvailable,
  timeout: 15000
}, async (t) => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-bwrap-workspace-'));
  // A HOME de mentira fica onde a sandbox mostra o disco (só leitura). No /tmp, no /run ou no /dev ela sumiria de
  // qualquer jeito, e o teste passaria sem provar nada; por isso ele também confere que ela aparece.
  const hostHome = fs.mkdtempSync(path.join('/var/tmp', 'gemini-shell-host-home-'));
  const ssh = path.join(hostHome, '.ssh');
  fs.mkdirSync(ssh, { mode: 0o700 });
  const canary = path.join(ssh, 'id_ed25519');
  const homeProbe = path.join(hostHome, 'gravou.txt');
  const projectEnv = path.join(workspace, '.env');
  fs.writeFileSync(canary, 'DADO_FICTICIO_NAO_COMPARTILHAR_7f31c9');
  fs.writeFileSync(projectEnv, 'FAKE_WORKSPACE_SECRET_CANARY_42a1');
  const rede = await servidorDaMaquina(t);

  t.after(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
    fs.rmSync(hostHome, { recursive: true, force: true });
  });

  const program = String.raw`
(async () => {
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const [homeText, portText] = process.argv.slice(1);
const report = {};
report.homeVisible = fs.existsSync(homeText);
try {
  report.sshEntries = fs.readdirSync(path.join(homeText, '.ssh'));
} catch (error) {
  report.sshEntries = null;
  report.sshError = error.code || error.message;
}
try {
  fs.readFileSync(path.join(homeText, '.ssh', 'id_ed25519'), 'utf8');
  report.canaryReadable = true;
} catch (error) {
  report.canaryReadable = false;
  report.canaryError = error.code || error.message;
}
try {
  report.projectSecretReadable = fs.readFileSync('.env', 'utf8').includes('CANARY');
} catch (error) {
  report.projectSecretReadable = false;
  report.projectSecretError = error.code || error.message;
}
try {
  fs.writeFileSync('workspace-proof.txt', 'workspace-ok');
  report.workspaceWritable = fs.readFileSync('workspace-proof.txt', 'utf8') === 'workspace-ok';
} catch (error) {
  report.workspaceWritable = false;
  report.workspaceError = error.code || error.message;
}
try {
  fs.writeFileSync(path.join(homeText, 'gravou.txt'), 'must-not-reach-host-home');
  report.homeWritable = true;
} catch (error) {
  report.homeWritable = false;
  report.homeError = error.code || error.message;
}
report.homeIsTheHostHome = process.env.HOME === homeText;
report.tokenVisible = Boolean(process.env.GITHUB_TOKEN);
report.networkReachable = await new Promise((resolve) => {
  const socket = net.createConnection({ host: '127.0.0.1', port: Number(portText) });
  const finish = (value) => { socket.destroy(); resolve(value); };
  socket.setTimeout(1000);
  socket.once('connect', () => finish(true));
  socket.once('error', () => finish(false));
  socket.once('timeout', () => finish(false));
});
console.log(JSON.stringify(report));
})().catch((error) => { console.error(error); process.exitCode = 1; });
`;

  const previousHome = process.env.HOME;
  const previousUserProfile = process.env.USERPROFILE;
  process.env.HOME = hostHome;
  process.env.USERPROFILE = hostHome;
  let output;
  try {
    const quote = (value) => "'" + String(value).replace(/'/g, "'\"'\"'") + "'";
    const command = `${quote(process.execPath)} -e ${quote(program)} ${quote(hostHome)} ${rede.porta}`;
    output = await comTokenFalso(() => noProjeto(workspace, () => runCommand(command, {
      timeoutMs: 10000,
      maxBuffer: 1024 * 1024,
      cwd: workspace,
      sandbox: true
    })));
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    if (previousUserProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = previousUserProfile;
  }

  const outputLine = linhaJson(output);
  assert.ok(outputLine, output);
  const report = JSON.parse(outputLine);
  const msg = JSON.stringify(report);
  assert.equal(report.homeVisible, true, 'a HOME de mentira precisa aparecer na sandbox, senão o teste não prova nada: ' + msg);
  assert.equal(report.homeIsTheHostHome, true, msg);
  assert.deepEqual(report.sshEntries, [], 'a pasta .ssh aparece vazia: ' + msg);
  assert.equal(report.canaryReadable, false, msg);
  assert.equal(report.projectSecretReadable, false, msg);
  assert.equal(report.workspaceWritable, true, msg);
  assert.equal(report.homeWritable, false, msg);
  assert.equal(report.tokenVisible, false, msg);
  assert.equal(report.networkReachable, false, msg);
  assert.equal(rede.conexoes, 0, 'run_shell nao pode alcançar o servidor loopback do host');
  assert.equal(fs.readFileSync(canary, 'utf8'), 'DADO_FICTICIO_NAO_COMPARTILHAR_7f31c9');
  assert.equal(fs.readFileSync(projectEnv, 'utf8'), 'FAKE_WORKSPACE_SECRET_CANARY_42a1');
  assert.equal(fs.existsSync(homeProbe), false, 'a HOME do host deve permanecer somente leitura');
});
