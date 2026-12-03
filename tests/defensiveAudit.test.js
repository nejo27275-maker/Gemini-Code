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

// v0.84.0: os testes deste projeto são em português — "token-de-teste", "chave FICTÍCIA", "falso" são valores de
// mentira; o "test" do inglês continua só no começo ("sk_test_..." é uma chave de verdade, a do modo de teste); e uma
// linha marcada de propósito (um vetor público de documentação) fica de fora
test('auditoria entende os marcadores em português, mantém a chave sk_test_ e respeita a linha marcada', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-pt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const tokenName = ['to', 'ken'].join('');
  const keyName = ['api', 'Key'].join('');
  const stripeLike = ['sk', 'test', 'A1b2C3d4E5f6G7h8I9j0K1l2'].join('_');
  const publico = ['370773112', 'GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb'].join('-');
  const marca = ['auditoria', 'defensiva: ignorar'].join('-');
  fs.writeFileSync(path.join(dir, 'mentiras.js'), [
    `const a = { ${tokenName}: 'token-de-teste-1234567890' };`,
    `const b = { ${keyName}: 'chave-FICTICIA-do-exemplo-123' };`,
    `const c = { ${tokenName}: 'errado-errado-errado-errado' };`,
    // (a chave Google de mentira vai em partes: a varredura de segredos do projeto acusaria o texto inteiro)
    `const d = { ${keyName}: '${['AIza', 'SECRET-falso-v0310-abc'].join('')}' };`,
    `const e = { ${tokenName}: '${publico}' }; // ${marca} (exemplo público da documentação)`,
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'reais.js'), [
    `const s = { ${keyName}: '${stripeLike}' };`,
    `const p = { ${tokenName}: '${publico}' };`,
    // "testemunha" não é o marcador "teste": a palavra tem que estar inteira
    `const q = { ${tokenName}: 'testemunha${'9'.repeat(12)}' };`,
  ].join('\n'));

  const run = runAudit(dir);
  assert.equal(run.status, 1);
  const report = JSON.parse(run.stdout);
  const achados = report.findings.filter(f => f.rule === 'SECRET-LITERAL');
  assert.deepEqual(achados.map(f => `${f.file}:${f.line}`).sort(), ['reais.js:1', 'reais.js:2', 'reais.js:3']);
  assert.equal(run.stdout.includes(stripeLike), false);
  assert.equal(run.stdout.includes(publico), false);
});
