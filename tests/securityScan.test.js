'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { scanSecrets, mascararSegredos, MAX_FILE_BYTES } = require('../src/securityScan');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('secret scan detects common patterns without revealing values', () => {
  const root = tempDir('gc-secret-scan-');
  try {
    const apiToken = ['sk-proj-', 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG'].join('');
    fs.writeFileSync(path.join(root, 'config.env'), 'OPENAI_API_KEY="' + apiToken + '"\n');
    fs.writeFileSync(path.join(root, 'ok.txt'), 'API_KEY="YOUR_API_KEY_HERE"\n');
    const result = scanSecrets(root);
    assert.ok(result.findings.some((f) => f.file === 'config.env' && f.type === 'chave OpenAI'));
    assert.ok(!JSON.stringify(result).includes(apiToken));
    assert.equal(result.findings.some((f) => f.file === 'ok.txt'), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('v0.84.0: a varredura acha as chaves novas do Google ("AQ.") e as antigas ("AIza"), sem mostrar o valor', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-secret-scan-aq-'));
  const nova = ['AQ', '.Ab8RN6LxQw3rTy-_9zQw3rTy-_9zQw3rTy'].join('');
  const antiga = ['AIza', 'SyAbcdefghijklmnopqrstuvwxyz012345'].join('');
  fs.writeFileSync(path.join(root, 'app.js'), `const a = "${nova}";\nconst b = "${antiga}";\n`);
  const result = scanSecrets(root);
  assert.deepEqual(result.findings.map((f) => f.type).sort(), ['chave Google API', 'chave Google API (AQ.)']);
  assert.ok(!JSON.stringify(result).includes(nova) && !JSON.stringify(result).includes(antiga));
});

test('secret scan skips binary content and dependency trees', () => {
  const root = tempDir('gc-secret-scan-skip-');
  try {
    fs.mkdirSync(path.join(root, 'node_modules', 'package'), { recursive: true });
    const apiToken = ['AIza', '012345678901234567890123456789012345'].join('');
    fs.writeFileSync(path.join(root, 'node_modules', 'package', 'secret.js'), apiToken);
    fs.writeFileSync(path.join(root, 'image.bin'), Buffer.from([0, 1, 2, 3]));
    const result = scanSecrets(root);
    assert.equal(result.findings.length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('secret scan searches nested project files and reports relative paths only', () => {
  const root = tempDir('gc-secret-scan-nested-');
  try {
    const nested = path.join(root, 'config', 'local');
    fs.mkdirSync(nested, { recursive: true });
    const token = 'ghp_' + 'A'.repeat(36);
    fs.writeFileSync(path.join(nested, 'settings.txt'), 'GITHUB_TOKEN="' + token + '"\n');
    const result = scanSecrets(root);
    assert.ok(result.findings.some((f) => f.file === path.join('config', 'local', 'settings.txt') && f.line === 1 && f.type === 'token GitHub'));
    assert.ok(!JSON.stringify(result).includes(token));
    assert.ok(result.findings.every((finding) => !path.isAbsolute(finding.file)));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('secret masking redacts provider tokens and bearer credentials', () => {
  const githubToken = 'ghp_' + 'B'.repeat(36);
  const bearerToken = 'Bearer ' + 'T0k3n'.repeat(8);
  const output = mascararSegredos('GITHUB_TOKEN=' + githubToken + '; Authorization: ' + bearerToken);
  assert.ok(!output.includes(githubToken));
  assert.ok(!output.includes(bearerToken));
  assert.match(output, /ghp_…\[segredo omitido\]/);
  assert.equal(mascararSegredos('npm test && git status'), 'npm test && git status');
});

test('v0.100.0: as chaves do Groq, do xAI, do OpenRouter e da Anthropic são achadas e mascaradas', () => {
  const corpo = 'ChaveFalsaDeTeste0123456789abcdefghij';
  const chaves = [['gsk', corpo].join('_'), ['xai', corpo].join('-'), ['sk', 'or', 'v1', corpo].join('-'), ['sk', 'ant', 'api03', corpo].join('-')];
  const root = tempDir('gc-secret-scan-ias-');
  try {
    fs.writeFileSync(path.join(root, 'chaves.env'), chaves.map((c, i) => `CHAVE_${i}=${c}`).join('\n'));
    const tipos = scanSecrets(root).findings.map((f) => f.type);
    assert.deepEqual(tipos, ['chave Groq', 'chave xAI', 'chave OpenAI', 'chave OpenAI']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  const saida = mascararSegredos(chaves.join(' '));
  for (const c of chaves) assert.ok(!saida.includes(c), c.slice(0, 6));
  assert.equal(mascararSegredos('o gsk_curto e a xai-curta'), 'o gsk_curto e a xai-curta');
});

test('secret scan does not follow symbolic links outside the selected workspace', { skip: process.platform === 'win32' }, () => {
  const root = tempDir('gc-secret-scan-root-');
  const outside = tempDir('gc-secret-scan-outside-');
  try {
    const externalToken = 'ghp_' + 'C'.repeat(36);
    fs.writeFileSync(path.join(outside, 'outside.txt'), externalToken);
    fs.symlinkSync(outside, path.join(root, 'external-link'), 'dir');
    const result = scanSecrets(root);
    assert.equal(result.findings.length, 0);
    assert.equal(result.scannedFiles, 0);
    assert.equal(result.complete, false, 'ignorar um link deve deixar a cobertura como incompleta');
    assert.ok(result.warnings.some((warning) => warning.includes('external-link')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('secret scan marks oversized files as incomplete instead of silently clean', () => {
  const root = tempDir('gc-secret-scan-large-');
  try {
    fs.writeFileSync(path.join(root, 'large.txt'), 'x'.repeat(MAX_FILE_BYTES + 1));
    const result = scanSecrets(root);
    assert.equal(result.findings.length, 0);
    assert.equal(result.complete, false);
    assert.ok(result.warnings.some((warning) => warning.includes('large.txt') && warning.includes('limite')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('secret scan rejects a file path when a directory is required', () => {
  const root = tempDir('gc-secret-scan-invalid-');
  const file = path.join(root, 'not-a-directory.txt');
  try {
    fs.writeFileSync(file, 'fixture');
    assert.throws(() => scanSecrets(file));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('security scan CLI usa código 3 quando a cobertura está incompleta', (t) => {
  const root = tempDir('gc-secret-scan-cli-');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'large.txt'), 'x'.repeat(MAX_FILE_BYTES + 1));

  const cli = path.resolve(__dirname, '../bin/gemini-code.js');
  const result = spawnSync(process.execPath, [cli, 'security', 'scan', root], {
    cwd: root,
    encoding: 'utf8',
    timeout: 15000,
    env: { ...process.env, HOME: root, USERPROFILE: root }
  });

  assert.ifError(result.error);
  assert.equal(result.status, 3, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.complete, false);
  assert.ok(report.warnings.some((warning) => warning.includes('large.txt')));
});
