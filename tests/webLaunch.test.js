'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('o servidor web alternativo, somente leitura, inicia em localhost', async (t) => {
  const root = path.resolve(__dirname, '..');
  const child = spawn(process.execPath, [path.join(root, 'web', 'server.js')], {
    cwd: root,
    env: { ...process.env, PORT: '0', GEMINI_CODE_WEB_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  let errors = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { errors += chunk; });

  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await new Promise((resolve) => child.once('exit', resolve));
    }
  });

  const readyUrl = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('Servidor web não iniciou. Saída: ' + output + errors));
    }, 10000);
    const check = () => {
      const match = output.match(/Chat web disponível em (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
      if (child.exitCode !== null) {
        clearTimeout(timeout);
        reject(new Error('Servidor web encerrou antes de iniciar. ' + output + errors));
      }
    };
    child.stdout.on('data', check);
    child.once('exit', check);
  });

  const page = await fetch(readyUrl);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Gemini Code/);

  const health = await fetch(readyUrl + '/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, authenticationRequired: false });
  assert.equal(child.exitCode, null);
});

test('npm start e npm run start:web apontam para o Modo Site completo', () => {
  const scripts = require('../package.json').scripts;
  const esperado = 'node bin/gemini-code.js site --abrir';
  assert.equal(scripts.start, esperado);
  assert.equal(scripts['start:web'], esperado);
});
