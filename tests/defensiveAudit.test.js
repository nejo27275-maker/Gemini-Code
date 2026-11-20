'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '../scripts/defensive-audit.js');

function runAudit(dir) {
  return spawnSync(process.execPath, [SCRIPT, dir, '--json'], { encoding: 'utf8' });
}

test('auditoria detecta risco em código sem exibir valores sensíveis', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const evalName = ['ev', 'al'].join('');
  const keyName = ['api', '_key'].join('');
  const sensitive = ['local', 'only', 'secret', 'sample', 'value', '123456'].join('_');
  fs.writeFileSync(path.join(dir, 'sample.js'), [
    'const ' + keyName + ' = "' + sensitive + '";',
    'element.innerHTML = userInput;',
    evalName + '(userInput);'
  ].join('\n'));

  const run = runAudit(dir);
  assert.equal(run.status, 1);
  const report = JSON.parse(run.stdout);
  assert.equal(report.files_scanned, 1);
  assert.deepEqual(report.findings.map(f => f.rule).sort(), ['DOM-INNERHTML', 'JS-EVAL', 'SECRET-LITERAL']);
  assert.equal(run.stdout.includes(sensitive), false);
});

test('auditoria inclui JSON e arquivos .env e entende chaves em formatos diferentes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const keyName = ['access', '_token'].join('');
  const secretA = ['private', 'env', 'token', 'value', '123456'].join('_');
  const secretB = ['json', 'secret', 'value', '1234567890'].join('_');
  const clientSecretName = ['client', '_secret'].join('');
  const secretC = ['oauth', 'private', 'credential', '9876543210'].join('_');
  fs.writeFileSync(path.join(dir, '.env.local'), keyName.toUpperCase() + '=' + secretA + '\n');
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ [keyName]: secretB }));
  fs.writeFileSync(path.join(dir, 'oauth.json'), JSON.stringify({ [clientSecretName]: secretC }));
  fs.writeFileSync(path.join(dir, '.env.example'), 'API_KEY=your_api_key_here\n');
  const passwordName = ['pass', 'word'].join('');
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({ [passwordName]: 'not-scanned-lock-file-value' }));

  const run = runAudit(dir);
  assert.equal(run.status, 1);
  const report = JSON.parse(run.stdout);
  assert.equal(report.files_scanned, 4);
  assert.equal(report.findings.filter(f => f.rule === 'SECRET-LITERAL').length, 3);
  assert.equal(run.stdout.includes(secretA), false);
  assert.equal(run.stdout.includes(secretB), false);
  assert.equal(run.stdout.includes(secretC), false);
  assert.equal(report.findings.some(f => f.file === '.env.example'), false);
  assert.equal(report.findings.some(f => f.file === 'package-lock.json'), false);
});

test('auditoria ignora placeholders e aceita diretório limpo', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-clean-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'safe.js'), "console.log('ok');\n");
  fs.writeFileSync(path.join(dir, '.env.example'), 'API_KEY=replace_this_with_your_key\n');

  const run = runAudit(dir);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(run.stdout).findings.length, 0);
});

test('auditoria rejeita um caminho que não seja diretório', () => {
  const run = spawnSync(process.execPath, [SCRIPT, path.join(os.tmpdir(), 'gemini-audit-nao-existe')], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /Diretório de análise inválido/);
});
