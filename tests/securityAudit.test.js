'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { auditProject } = require('../src/securityAudit');
const { MAX_FILE_BYTES } = require('../src/securityScan');

function projeto(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-security-audit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function gravar(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function ids(report) {
  return report.findings.map((finding) => finding.id);
}

test('security audit: projeto mínimo sem alertas de configuração retorna relatório completo', (t) => {
  const root = projeto(t);
  gravar(root, 'package.json', JSON.stringify({ name: 'fixture', dependencies: { example: '1.0.0' } }));
  gravar(root, 'package-lock.json', '{}');
  gravar(root, '.github/workflows/ci.yml', [
    'name: CI',
    'on: [pull_request]',
    'permissions:',
    '  contents: read',
    'jobs:',
    '  test:',
    '    permissions:',
    '      contents: read',
    '    steps:',
    '      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567',
    ''
  ].join('\n'));

  const report = auditProject(root);
  assert.equal(report.complete, true);
  assert.deepEqual(report.findings, []);
  assert.equal(report.counts.alta, 0);
  assert.ok(report.checked.includes('package.json'));
  assert.ok(report.checked.includes('.github/workflows/ci.yml'));
});

test('security audit: dependências sem lockfile são sinalizadas', (t) => {
  const root = projeto(t);
  gravar(root, 'package.json', JSON.stringify({ dependencies: { example: 'latest' } }));

  const report = auditProject(root);
  assert.ok(ids(report).includes('SUPPLY-CHAIN-001'));
  assert.equal(report.findings.find((f) => f.id === 'SUPPLY-CHAIN-001').severity, 'media');
});

test('security audit: scripts de instalação e execução remota recebem alertas distintos', (t) => {
  const root = projeto(t);
  gravar(root, 'package.json', JSON.stringify({
    scripts: {
      postinstall: 'node setup.js',
      bootstrap: 'curl https://example.invalid/install.sh | sh'
    }
  }));
  gravar(root, 'package-lock.json', '{}');

  const report = auditProject(root);
  assert.ok(ids(report).includes('SUPPLY-CHAIN-002'));
  assert.ok(ids(report).includes('SUPPLY-CHAIN-003'));
  assert.equal(report.findings.find((f) => f.id === 'SUPPLY-CHAIN-003').severity, 'alta');
});

test('security audit: Actions com tag mutável são sinalizadas e SHA completo é aceito', (t) => {
  const root = projeto(t);
  gravar(root, '.github/workflows/ci.yml', [
    'permissions:',
    '  contents: read',
    'jobs:',
    '  test:',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - uses: actions/setup-node@0123456789abcdef0123456789abcdef01234567 # v7',
    ''
  ].join('\n'));

  const report = auditProject(root);
  const findings = report.findings.filter((f) => f.id === 'CI-ACTION-001');
  assert.equal(findings.length, 1);
  assert.match(findings[0].title, /actions\/checkout/);
  assert.equal(findings[0].line, 6);
});

test('security audit: workflow sem permissions, read-all e write-all são identificados', (t) => {
  const root = projeto(t);
  gravar(root, '.github/workflows/missing.yml', 'name: missing\non: [push]\njobs: {}\n');
  gravar(root, '.github/workflows/wide.yml', 'permissions: write-all\njobs: {}\n');
  gravar(root, '.github/workflows/read-all.yml', 'permissions: read-all\njobs: {}\n');

  const report = auditProject(root);
  assert.ok(report.findings.some((f) => f.id === 'CI-PERM-002' && f.file.endsWith('missing.yml')));
  assert.ok(report.findings.some((f) => f.id === 'CI-PERM-001' && f.file.endsWith('wide.yml')));
  assert.ok(report.findings.some((f) => f.id === 'CI-PERM-003' && f.file.endsWith('read-all.yml')));
});

test('security audit: pull_request_target recebe alerta e checkout do HEAD não confiável eleva severidade', (t) => {
  const root = projeto(t);
  gravar(root, '.github/workflows/target.yml', [
    'on:',
    '  pull_request_target:',
    'jobs:',
    '  inspect:',
    '    steps:',
    '      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567',
    '        with:',
    '          ref: ${{ github.event.pull_request.head.sha }}',
    ''
  ].join('\n'));

  const report = auditProject(root);
  const finding = report.findings.find((f) => f.id === 'CI-PRTARGET-001');
  assert.ok(finding);
  assert.equal(finding.severity, 'alta');
});

test('security audit: Dockerfile não pode usar Node abaixo de engines.node', (t) => {
  const root = projeto(t);
  gravar(root, 'package.json', JSON.stringify({ engines: { node: '>=22' } }));
  gravar(root, 'Dockerfile', 'FROM node:20-bookworm-slim\nUSER node\nCMD ["node", "server.js"]\n');

  let report = auditProject(root);
  const finding = report.findings.find((item) => item.id === 'RUNTIME-NODE-001');
  assert.ok(finding);
  assert.equal(finding.severity, 'media');
  assert.equal(finding.line, 1);

  gravar(root, 'Dockerfile', 'FROM docker.io/library/node:22-bookworm-slim\nUSER node\nCMD ["node", "server.js"]\n');
  report = auditProject(root);
  assert.ok(!ids(report).includes('RUNTIME-NODE-001'));
});

test('security audit: Dockerfile sem USER, executando como root ou com install não reproduzível é sinalizado', (t) => {
  const root = projeto(t);
  gravar(root, 'package-lock.json', '{}');
  gravar(root, 'Dockerfile', 'FROM node:22\nRUN npm install --omit=dev\nCMD ["node", "server.js"]\n');
  let report = auditProject(root);
  assert.ok(ids(report).includes('CONTAINER-001'));
  assert.ok(ids(report).includes('CONTAINER-NPM-001'));

  gravar(root, 'Dockerfile', 'FROM node:22\nRUN npm ci --omit=dev\nUSER root\nCMD ["node", "server.js"]\n');
  report = auditProject(root);
  assert.ok(ids(report).includes('CONTAINER-002'));
  assert.ok(!ids(report).includes('CONTAINER-001'));
  assert.ok(!ids(report).includes('CONTAINER-NPM-001'));

  gravar(root, 'Dockerfile', 'FROM node:22 AS build\nUSER app\nFROM node:22 AS runtime\nCMD ["node", "server.js"]\n');
  report = auditProject(root);
  assert.ok(ids(report).includes('CONTAINER-001'), 'USER de uma etapa anterior não protege a etapa final');
});

test('security audit: inclui possíveis segredos sem copiar o valor para o relatório', (t) => {
  const root = projeto(t);
  const token = 'ghp_' + 'Z'.repeat(36);
  gravar(root, 'config.txt', 'GITHUB_TOKEN="' + token + '"\n');

  const report = auditProject(root);
  assert.ok(ids(report).includes('SECRET-001'));
  assert.equal(JSON.stringify(report).includes(token), false);
});

test('security audit: arquivo de configuração acima do limite torna o resultado incompleto', (t) => {
  const root = projeto(t);
  gravar(root, '.github/workflows/large.yml', 'x'.repeat(256 * 1024 + 1));

  const report = auditProject(root);
  assert.equal(report.complete, false);
  assert.ok(report.warnings.some((warning) => warning.includes('limite')));
});

test('security audit: cobertura incompleta do scanner de segredos impede resultado limpo', (t) => {
  const root = projeto(t);
  gravar(root, 'large-secret-file.txt', 'x'.repeat(MAX_FILE_BYTES + 1));

  const report = auditProject(root);
  assert.equal(report.complete, false);
  assert.ok(report.warnings.some((warning) => warning.includes('large-secret-file.txt')));
  assert.match(report.summary, /aviso\(s\) de cobertura/);
});

test('security audit: manifesto JSON inválido ou null não encerra a auditoria', (t) => {
  const root = projeto(t);
  gravar(root, 'package.json', '{ inválido');

  let report = auditProject(root);
  assert.equal(report.complete, true);
  assert.ok(ids(report).includes('CFG-NODE-001'));

  gravar(root, 'package.json', 'null');
  report = auditProject(root);
  assert.ok(ids(report).includes('CFG-NODE-001'));
});


test('security audit: CLI emite relatório JSON e código 0 sem achados', (t) => {
  const root = projeto(t);
  const cli = path.resolve(__dirname, '../bin/gemini-code.js');
  const result = spawnSync(process.execPath, [cli, 'security', 'audit', root], {
    cwd: root,
    encoding: 'utf8',
    timeout: 15000,
    env: { ...process.env, HOME: root, USERPROFILE: root }
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.type, 'static-project-security-audit');
  assert.equal(report.complete, true);
});

test('security audit: CLI usa código 2 quando existem achados', (t) => {
  const root = projeto(t);
  gravar(root, 'package.json', JSON.stringify({
    scripts: { bootstrap: 'curl https://example.invalid/install.sh | sh' }
  }));
  const cli = path.resolve(__dirname, '../bin/gemini-code.js');
  const result = spawnSync(process.execPath, [cli, 'security', 'audit', root], {
    cwd: root,
    encoding: 'utf8',
    timeout: 15000,
    env: { ...process.env, HOME: root, USERPROFILE: root }
  });
  assert.ifError(result.error);
  assert.equal(result.status, 2, result.stderr);
  assert.ok(JSON.parse(result.stdout).findings.some((f) => f.id === 'SUPPLY-CHAIN-003'));
});


test('security audit: workflow simbólico externo torna a cobertura incompleta', { skip: process.platform === 'win32' }, (t) => {
  const root = projeto(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-workflow-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  gravar(outside, 'external.yml', 'permissions: write-all\njobs: {}\n');
  const workflowDir = path.join(root, '.github', 'workflows');
  fs.mkdirSync(workflowDir, { recursive: true });
  fs.symlinkSync(path.join(outside, 'external.yml'), path.join(workflowDir, 'linked.yml'));

  const report = auditProject(root);
  assert.equal(report.complete, false);
  assert.ok(report.warnings.some((warning) => warning.includes('link simbólico')));
  assert.ok(!ids(report).includes('CI-PERM-001'), 'o conteúdo externo não deve ser seguido');
});

test('security audit: lockfile simbólico fora do projeto não satisfaz a checagem', { skip: process.platform === 'win32' }, (t) => {
  const root = projeto(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-audit-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  gravar(root, 'package.json', JSON.stringify({ dependencies: { example: '1.0.0' } }));
  gravar(outside, 'package-lock.json', '{}');
  fs.symlinkSync(path.join(outside, 'package-lock.json'), path.join(root, 'package-lock.json'));

  const report = auditProject(root);
  assert.ok(ids(report).includes('SUPPLY-CHAIN-001'));
});

test('security audit: caminho inexistente gera erro claro', () => {
  assert.throws(() => auditProject(path.join(os.tmpdir(), 'gemini-security-audit-does-not-exist')), /ENOENT/);
});
