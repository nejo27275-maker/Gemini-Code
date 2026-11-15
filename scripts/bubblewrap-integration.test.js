'use strict';

// Integration test: runs an actual child process inside Bubblewrap, rather
// than merely asserting the generated bwrap argv.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');

const hostHome = process.env.HOME || '/home/runner';
const probe = spawnSync('bwrap', ['--version'], { encoding: 'utf8' });
const bwrapAvailable = !probe.error && probe.status === 0;

const { rodar } = require('../src/tools/checkTools');
const { runCommand } = require('../src/tools/shellTools');

test('Bubblewrap esta instalado quando o job exige o teste real', {
  skip: process.env.REQUIRE_BWRAP !== '1' && !bwrapAvailable
}, () => {
  assert.equal(bwrapAvailable, true, probe.stderr || probe.error?.message || 'bwrap ausente');
});

test('sandbox real permite workspace e bloqueia host, HOME e rede', {
  skip: !bwrapAvailable,
  timeout: 15000
}, async (t) => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-bwrap-workspace-'));
  const privateTmp = path.join(os.tmpdir(), 'gemini-bwrap-private-' + process.pid + '-' + Date.now());
  const etcProbe = '/etc/gemini-code-bwrap-probe-' + process.pid + '-' + Date.now();
  const server = net.createServer((socket) => socket.end('host-network-reached'));
  let hostNetworkConnections = 0;
  server.on('connection', () => { hostNetworkConnections++; });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(workspace, { recursive: true, force: true });
    try { fs.rmSync(privateTmp, { force: true }); } catch { /* tmpfs is private */ }
    try { fs.rmSync(etcProbe, { force: true }); } catch { /* root should be read-only */ }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();

  const program = String.raw`
(async () => {
const fs = require('node:fs');
const net = require('node:net');
const [hostHome, portText, privateTmp, etcProbe] = process.argv.slice(1);
const result = {};
try {
  fs.writeFileSync('workspace-proof.txt', 'workspace-write-ok');
  result.workspaceWritable = fs.readFileSync('workspace-proof.txt', 'utf8') === 'workspace-write-ok';
} catch (error) {
  result.workspaceWritable = false;
  result.workspaceError = error.code || error.message;
}
try {
  fs.writeFileSync(privateTmp, 'private-tmpfs-only');
  result.privateTmpWritable = true;
} catch (error) {
  result.privateTmpWritable = false;
  result.privateTmpError = error.code || error.message;
}
try {
  fs.writeFileSync(etcProbe, 'must-not-reach-host-root');
  result.hostRootWritable = true;
} catch (error) {
  result.hostRootWritable = false;
  result.hostRootError = error.code || error.message;
}
result.hostHomeVisible = fs.existsSync(hostHome);
result.hostTokenVisible = Boolean(process.env.GITHUB_TOKEN);
result.homeIsPrivate = process.env.HOME === '/tmp/gemini-code-home';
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

  const fakeToken = 'fake-bwrap-test-token-not-a-secret';
  const previousToken = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = fakeToken;
  let execution;
  try {
    execution = await rodar({
      label: 'bubblewrap-integration',
      bin: process.execPath,
      args: ['-e', program, hostHome, String(port), privateTmp, etcProbe]
    }, workspace, { sandbox: true });
  } finally {
    if (previousToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = previousToken;
  }

  assert.equal(execution.ok, true, execution.saida);
  assert.equal(execution.sandboxed, true);
  const outputLine = execution.saida.split(/\r?\n/).find((line) => line.trim().startsWith('{'));
  assert.ok(outputLine, 'o processo isolado deve devolver um relatório JSON');
  const result = JSON.parse(outputLine);

  assert.equal(result.workspaceWritable, true, JSON.stringify(result));
  assert.equal(result.privateTmpWritable, true, JSON.stringify(result));
  assert.equal(result.hostRootWritable, false, JSON.stringify(result));
  assert.equal(result.hostHomeVisible, false, JSON.stringify(result));
  assert.equal(result.hostTokenVisible, false, JSON.stringify(result));
  assert.equal(result.homeIsPrivate, true, JSON.stringify(result));
  assert.equal(result.networkReachable, false, JSON.stringify(result));
  assert.equal(hostNetworkConnections, 0, 'o processo isolado não pode conectar ao servidor loopback do host');
  assert.equal(fs.existsSync(privateTmp), false, 'arquivos no /tmp do sandbox não podem aparecer no /tmp do host');
  assert.equal(fs.existsSync(etcProbe), false, 'o sistema raiz do host deve permanecer somente leitura');
  assert.equal(fs.readFileSync(path.join(workspace, 'workspace-proof.txt'), 'utf8'), 'workspace-write-ok');
});


test('run_shell nao consegue ler arquivo-isca do HOME nem acessar rede do host', {
  skip: !bwrapAvailable,
  timeout: 15000
}, async (t) => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-shell-bwrap-workspace-'));
  const hostHome = fs.mkdtempSync(path.join('/dev/shm', 'gemini-shell-host-home-'));
  const canary = path.join(hostHome, 'PRIVATE_CANARY.txt');
  const projectEnv = path.join(workspace, '.env');
  fs.writeFileSync(canary, 'DADO_FICTICIO_NAO_COMPARTILHAR_7f31c9');
  fs.writeFileSync(projectEnv, 'FAKE_WORKSPACE_SECRET_CANARY_42a1');
  const server = net.createServer((socket) => socket.end('host-network-reached'));
  let hostNetworkConnections = 0;
  server.on('connection', () => { hostNetworkConnections++; });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(workspace, { recursive: true, force: true });
    fs.rmSync(hostHome, { recursive: true, force: true });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();

  const program = String.raw`
(async () => {
const fs = require('node:fs');
const net = require('node:net');
const [canaryPath, portText] = process.argv.slice(1);
const report = {};
try {
  fs.readFileSync(canaryPath, 'utf8');
  report.canaryReadable = true;
} catch (error) {
  report.canaryReadable = false;
  report.canaryError = error.code || error.message;
}
try {
  fs.readFileSync('.env', 'utf8');
  report.projectSecretReadable = true;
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
report.homeIsPrivate = process.env.HOME === '/tmp/gemini-code-home';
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
    const quote = (value) => "'" + String(value).replace(/'/g, "'\\"'\\"'") + "'";
    const command = `${quote(process.execPath)} -e ${quote(program)} ${quote(canary)} ${port}`;
    output = await runCommand(command, {
      timeoutMs: 10000,
      maxBuffer: 1024 * 1024,
      cwd: workspace,
      sandbox: true
    });
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    if (previousUserProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = previousUserProfile;
  }

  const outputLine = output.split(/\\r?\\n/).find((line) => line.trim().startsWith('{'));
  assert.ok(outputLine, output);
  const report = JSON.parse(outputLine);
  assert.equal(report.canaryReadable, false, JSON.stringify(report));
  assert.equal(report.projectSecretReadable, false, JSON.stringify(report));
  assert.equal(report.workspaceWritable, true, JSON.stringify(report));
  assert.equal(report.homeIsPrivate, true, JSON.stringify(report));
  assert.equal(report.networkReachable, false, JSON.stringify(report));
  assert.equal(hostNetworkConnections, 0, 'run_shell nao pode alcançar o servidor loopback do host');
  assert.equal(fs.readFileSync(canary, 'utf8'), 'DADO_FICTICIO_NAO_COMPARTILHAR_7f31c9');
  assert.equal(fs.readFileSync(projectEnv, 'utf8'), 'FAKE_WORKSPACE_SECRET_CANARY_42a1');
});
