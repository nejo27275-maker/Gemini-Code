'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

async function portaLivre() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function esperarServidor(baseUrl, child) {
  for (let tentativa = 0; tentativa < 80; tentativa++) {
    if (child.exitCode !== null) throw new Error('Gemini Cyber encerrou antes de iniciar.');
    try {
      const response = await fetch(baseUrl + '/api/health');
      if (response.ok) return;
    } catch { /* aguarda o bind local */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Tempo esgotado aguardando o servidor Cyber.');
}

test('Cyber HTTP: exige origem local, valida revisão e detecta alteração de evidências', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-cyber-http-'));
  const port = await portaLivre();
  const origin = 'http://127.0.0.1:' + port;
  const serverPath = path.resolve(__dirname, '../cyber-web/server.js');
  const child = spawn(process.execPath, [serverPath], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, HOME: home, USERPROFILE: home, GEMINI_CYBER_PORT: String(port) },
    stdio: 'ignore'
  });
  t.after(async () => {
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
    fs.rmSync(home, { recursive: true, force: true });
  });

  const base = origin;
  await esperarServidor(base, child);
  const post = (body, requestOrigin = origin) => fetch(base + '/api/cases', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(requestOrigin ? { origin: requestOrigin } : {})
    },
    body: JSON.stringify(body)
  });
  const patch = (id, body, requestOrigin = origin) => fetch(base + '/api/cases/' + id, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      ...(requestOrigin ? { origin: requestOrigin } : {})
    },
    body: JSON.stringify(body)
  });

  const withoutOrigin = await post({ domain: 'no-origin.example', reason: 'Teste de proteção de origem local.' }, '');
  assert.equal(withoutOrigin.status, 403);

  const crossOrigin = await post({ domain: 'cross-origin.example', reason: 'Teste de proteção de origem local.' }, 'https://attacker.example');
  assert.equal(crossOrigin.status, 403);

  const oversized = await fetch(base + '/api/cases', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ domain: 'large.example', reason: 'x'.repeat(25_000) })
  });
  assert.equal(oversized.status, 413);

  const nonObject = await fetch(base + '/api/cases', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(['not', 'an', 'object'])
  });
  assert.equal(nonObject.status, 400);

  const create = await post({
    domain: 'cyber-integrity-' + process.pid + '.example',
    category: 'malware_report',
    reason: 'Exemplo sintético para testar histórico e fontes verificáveis.',
    evidence: []
  });
  assert.equal(create.status, 201);
  const created = (await create.json()).case;
  assert.equal(created.auditTrail[0].action, 'case_created');

  const skipReview = await patch(created.id, { state: 'substantiated' });
  assert.equal(skipReview.status, 409, 'não deve permitir conclusão sem etapa de revisão humana');

  const startReview = await patch(created.id, {
    state: 'reviewing',
    evidence: [{ label: 'Fonte de teste', url: 'https://example.com/security-report' }]
  });
  assert.equal(startReview.status, 200);
  const reviewed = (await startReview.json()).case;
  assert.equal(reviewed.auditIntegrity, 'verified');
  assert.equal(reviewed.evidenceIntegrity, 'verified');
  assert.equal(reviewed.auditTrail.at(-1).details.evidenceAdded, 1);

  const substantiate = await patch(created.id, { state: 'substantiated' });
  assert.equal(substantiate.status, 200);

  const db = path.join(home, '.gemini-code', 'cyber', 'cases.json');
  const stored = JSON.parse(fs.readFileSync(db, 'utf8'));
  const item = stored.find(entry => entry.id === created.id);
  item.evidence[0].label = 'metadado alterado fora do painel';
  fs.writeFileSync(db, JSON.stringify(stored, null, 2));

  const list = await fetch(base + '/api/cases');
  const payload = await list.json();
  const tampered = payload.cases.find(entry => entry.id === created.id);
  assert.equal(tampered.evidenceIntegrity, 'invalid');
  const deniedMutation = await patch(created.id, { state: 'referred', evidence: item.evidence });
  assert.equal(deniedMutation.status, 409);

  // Restaurar o metadado original e remover a fonte inteira ainda deve ser detectado pela trilha.
  item.evidence[0].label = 'Fonte de teste';
  item.evidence = [];
  fs.writeFileSync(db, JSON.stringify(stored, null, 2));
  const afterRemoval = await fetch(base + '/api/cases');
  const removedPayload = await afterRemoval.json();
  const removed = removedPayload.cases.find(entry => entry.id === created.id);
  assert.equal(removed.evidenceIntegrity, 'invalid');

  // Alterar diretamente o estado também diverge da última transição registrada.
  item.evidence = [reviewed.evidence[0]];
  item.state = 'pending';
  fs.writeFileSync(db, JSON.stringify(stored, null, 2));
  const afterStateChange = await fetch(base + '/api/cases');
  const statePayload = await afterStateChange.json();
  const stateChanged = statePayload.cases.find(entry => entry.id === created.id);
  assert.equal(stateChanged.auditIntegrity, 'invalid');
  const deniedStateUpdate = await patch(created.id, { state: 'reviewing' });
  assert.equal(deniedStateUpdate.status, 409);
});
