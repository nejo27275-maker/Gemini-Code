'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('auditoria defensiva detecta padrões de risco sem exibir segredos', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'sample.js'), [
    "const api_key = 'ABCDEF0123456789abcdef';",
    'element.innerHTML = userInput;',
    'eval(userInput);'
  ].join('\n'));
  const script = path.join(__dirname, '../scripts/defensive-audit.js');
  const run = spawnSync(process.execPath, [script, dir, '--json'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  const report = JSON.parse(run.stdout);
  assert.equal(report.files_scanned, 1);
  assert.deepEqual(report.findings.map((f) => f.rule).sort(), ['DOM-INNERHTML', 'JS-EVAL', 'SECRET-LITERAL']);
  assert.equal(run.stdout.includes('ABCDEF0123456789abcdef'), false);
});

test('auditoria defensiva aceita diretório limpo', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-clean-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'safe.js'), "console.log('ok');\n");
  const script = path.join(__dirname, '../scripts/defensive-audit.js');
  const run = spawnSync(process.execPath, [script, dir, '--json'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(JSON.parse(run.stdout).findings.length, 0);
});
