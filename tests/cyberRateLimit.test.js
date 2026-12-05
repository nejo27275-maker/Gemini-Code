'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('Cyber API: bloqueia a 121a requisicao na janela de 60 segundos', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-cyber-limit-'));
  const port = await freePort();
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, [path.resolve(__dirname, '../cyber-web/server.js')], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, HOME: home, USERPROFILE: home, GEMINI_CYBER_PORT: String(port) },
    stdio: 'ignore'
  });
  t.after(async () => {
    if (child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
    fs.rmSync(home, { recursive: true, force: true });
  });

  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('Cyber encerrou antes de iniciar.');
    try {
      const response = await fetch(base + '/api/health');
      if (response.status === 200) { ready = true; break; }
    } catch { /* aguarda o bind */ }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(ready, true, 'servidor deve iniciar');

  // A sondagem de prontidão consumiu a primeira requisição: mais 119 são aceitas.
  for (let i = 0; i < 119; i++) {
    const response = await fetch(base + '/api/health');
    assert.equal(response.status, 200, 'requisição ' + (i + 2) + ' deve ser aceita');
  }
  const blocked = await fetch(base + '/api/health');
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, 'Muitas requisições; aguarde antes de tentar novamente.');
});
