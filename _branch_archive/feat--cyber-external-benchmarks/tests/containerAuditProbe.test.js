'use strict';

// Probe defensiva de container-like filesystem.
// Usa apenas arquivos sintéticos em diretório temporário: não cria/roda containers,
// não executa Dockerfile/Compose, não acessa rede e não altera o host.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { auditProject } = require('../src/securityAudit');

function escrever(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
}

test('container probe: detecta riscos em Dockerfile e segredo em arquivo com nome opaco', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-container-probe-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  escrever(root, 'package.json', JSON.stringify({ engines: { node: '>=22' } }));
  escrever(root, 'Dockerfile', [
    'FROM node:20-alpine',
    'RUN npm install --omit=dev',
    'USER root',
    'CMD ["node", "server.js"]',
    ''
  ].join('\n'));

  // Nome propositalmente sem extensão/sem significado humano.
  const syntheticToken = 'ghp_' + 'Q'.repeat(36);
  escrever(root, 'layers/7f3a9c2e.blob', 'opaque metadata\ncredential=' + syntheticToken + '\n');

  const report = auditProject(root);
  const ids = report.findings.map((finding) => finding.id);

  assert.ok(ids.includes('CONTAINER-002'), 'deve sinalizar execução final como root');
  assert.ok(ids.includes('RUNTIME-NODE-001'), 'deve sinalizar runtime abaixo de engines.node');
  assert.ok(ids.includes('CONTAINER-NPM-001') === false, 'sem package-lock não deve inventar alerta de npm ci');
  assert.ok(ids.includes('SECRET-001'), 'deve inspecionar arquivo de texto com nome opaco');
  assert.equal(JSON.stringify(report).includes(syntheticToken), false, 'o relatório nunca deve expor o segredo');
  assert.equal(report.type, 'static-project-security-audit');
});

test('container probe: não chama configuração desconhecida de segura', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-container-unknown-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  // Um artefato binário não é interpretado como configuração textual.
  escrever(root, 'layers/0000.layer', 'BIN\0ARY\0DATA');

  const report = auditProject(root);
  assert.equal(report.complete, true);
  assert.deepEqual(report.findings, []);
  // O contrato atual é auditoria de projeto/configurações conhecidas, não
  // inspeção de camadas OCI/Docker. Este teste impede confundir os dois.
  assert.equal(report.type, 'static-project-security-audit');
  assert.match(report.summary, /não certifica que o projeto é seguro/i);
});
