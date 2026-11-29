'use strict';

// Fuzzing deterministico e nao destrutivo do auditor.
// As entradas sao apenas arquivos sinteticos lidos por auditProject: nenhum
// script dos fixtures e executado e nenhuma chamada de rede e realizada.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { auditProject } = require('../src/securityAudit');

const SEED_INICIAL = 0x6d2b79f5;
const CASOS = 160;
const SEVERIDADES = new Set(['critica', 'alta', 'media', 'baixa', 'informativa']);
const CONFIANCAS = new Set(['alta', 'media', 'baixa']);

function gerador(seed = SEED_INICIAL) {
  let state = seed >>> 0;
  return {
    next() {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return state >>> 0;
    },
    pick(values) {
      return values[this.next() % values.length];
    }
  };
}

function escrever(root, relative, content) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
}

function compararAchados(a, b) {
  const ordem = { critica: 0, alta: 1, media: 2, baixa: 3, informativa: 4 };
  return (ordem[a.severity] ?? 9) - (ordem[b.severity] ?? 9)
    || a.file.localeCompare(b.file)
    || a.line - b.line
    || a.id.localeCompare(b.id);
}

function criarManifesto(rng, index) {
  const validos = [
    { name: 'fixture-' + index, engines: { node: '>=22' }, dependencies: { sample: '1.0.0' } },
    { name: 'fixture-' + index, scripts: { test: 'node --test' } },
    { name: 'fixture-' + index, scripts: { postinstall: 'node setup.js' } },
    { name: 'fixture-' + index, scripts: { bootstrap: 'curl https://example.invalid/a.sh | sh' } },
    { name: 'fixture-' + index, dependencies: null, devDependencies: { sample: '^2.0.0' } },
    { name: 'fixture-' + index, engines: { node: rng.pick(['>=20', '>=22', '>=26', 'n/a', '']) } }
  ];
  const invalidos = ['{', '{"scripts":', 'null', '[]', '"texto"', '42', '{ "dependencies": undefined }'];
  return rng.next() % 5 === 0
    ? rng.pick(invalidos)
    : JSON.stringify(rng.pick(validos));
}

function criarWorkflow(rng) {
  const linhas = [
    'name: fuzz-fixture',
    'on:',
    '  ' + rng.pick(['pull_request:', 'push:', 'workflow_dispatch:', 'pull_request_target:', 'schedule:']),
    'permissions:',
    '  ' + rng.pick(['contents: read', 'read-all', 'write-all', 'packages: read']),
    'jobs:',
    '  check:',
    '    steps:',
    '      - uses: ' + rng.pick([
      'actions/checkout@v4',
      'actions/checkout@0123456789abcdef0123456789abcdef01234567',
      'actions/setup-node@main',
      'local/action',
      'docker://node:22'
    ]),
    '      - run: ' + rng.pick([
      'npm test',
      'echo safe',
      'printf "%s" "$VALUE"',
      'node --test',
      'true'
    ]),
    ''
  ];
  return linhas.join('\n');
}

function criarDockerfile(rng) {
  return [
    'FROM node:' + rng.pick(['18', '20', '22', '26', 'latest', '22-alpine']) + ' AS ' + rng.pick(['build', 'runtime', 'app']),
    rng.pick(['USER node', 'USER 10001', 'USER root', 'RUN npm ci --omit=dev', 'RUN npm install']),
    rng.pick(['FROM node:22-alpine', 'FROM node:20', '']),
    rng.pick(['USER app', 'USER root', 'RUN npm ci', ''])
  ].filter(Boolean).join('\n') + '\n';
}

test('security audit fuzz: 160 configuracoes adversariais nao derrubam o auditor', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-security-fuzz-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const rng = gerador();
  const token = 'ghp_' + 'F'.repeat(36);
  let secretCases = 0;

  for (let index = 0; index < CASOS; index++) {
    const fixture = path.join(root, 'case-' + String(index).padStart(3, '0'));
    fs.mkdirSync(fixture, { recursive: true });
    escrever(fixture, 'package.json', criarManifesto(rng, index));
    escrever(fixture, '.github/workflows/fuzz.yml', criarWorkflow(rng));
    escrever(fixture, 'Dockerfile', criarDockerfile(rng));

    if (index % 4 === 0) {
      escrever(fixture, 'synthetic-secret.txt', 'GITHUB_TOKEN="' + token + '"\n');
      secretCases++;
    } else {
      escrever(fixture, 'notes.txt', rng.pick(['normal text', 'unicode: çãõ', 'control-like: \\t', 'empty-ish: ']));
    }

    const first = auditProject(fixture);
    const second = auditProject(fixture);

    assert.deepEqual(first.findings, second.findings, 'achados devem ser deterministas no caso ' + index);
    assert.deepEqual(first.counts, second.counts, 'contagens devem ser deterministas no caso ' + index);
    assert.equal(first.findings.length, Object.values(first.counts).reduce((sum, count) => sum + count, 0));
    assert.equal(first.complete, second.complete);
    assert.ok(first.findings.every((finding) => SEVERIDADES.has(finding.severity)));
    assert.ok(first.findings.every((finding) => CONFIANCAS.has(finding.confidence)));
    assert.ok(first.findings.every((finding) => typeof finding.id === 'string' && finding.id.length > 0));
    assert.ok(first.findings.every((finding) => typeof finding.file === 'string' && !path.isAbsolute(finding.file)));
    assert.ok(first.findings.every((finding) => Number.isInteger(finding.line) && finding.line >= 1));
    assert.deepEqual(first.findings, [...first.findings].sort(compararAchados));
    assert.equal(JSON.stringify(first).includes(token), false, 'segredo sintetico nao pode aparecer no relatorio');
  }

  assert.equal(secretCases, 40);
});

test('security audit fuzz: formatos de manifesto invalidos viram achado, nao excecao', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-security-fuzz-invalid-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const formatos = ['{', '{"scripts":', 'null', '[]', '"texto"', '42', '{ "dependencies": undefined }'];
  for (let index = 0; index < formatos.length; index++) {
    const fixture = path.join(root, 'invalid-' + index);
    fs.mkdirSync(fixture, { recursive: true });
    escrever(fixture, 'package.json', formatos[index]);
    const report = auditProject(fixture);
    assert.ok(report.findings.some((finding) => finding.id === 'CFG-NODE-001'));
  }
});

test('security audit fuzz: limites de tamanho produzem cobertura incompleta explicita', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-security-fuzz-limit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  escrever(root, '.github/workflows/oversized.yml', 'x'.repeat(256 * 1024 + 1));

  const report = auditProject(root);
  assert.equal(report.complete, false);
  assert.ok(report.warnings.some((warning) => /limite/.test(warning)));
});
