'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('agente recebe política de confiança antes do contexto externo', () => {
  const agent = fs.readFileSync(path.join(root, 'src/agent.js'), 'utf8');
  const policy = fs.readFileSync(path.join(root, 'src/securityPromptPolicy.js'), 'utf8');
  assert.match(agent, /securityPromptPolicy/);
  assert.match(policy, /DADOS NÃO CONFIÁVEIS/);
  assert.match(policy, /O modelo não concede permissões/);
  assert.match(policy, /Não invente dependências/);
});

test('cadeia de dependências tem allowlist e verificação de lockfile no CI', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const allowlist = JSON.parse(fs.readFileSync(path.join(root, 'security/dependency-allowlist.json'), 'utf8'));
  assert.equal(pkg.scripts['security:dependencies'], 'node scripts/check-dependencies.js');
  assert.ok(Array.isArray(allowlist.allowedPackages) && allowlist.allowedPackages.length > 0);
  assert.ok(fs.existsSync(path.join(root, 'scripts/check-dependencies.js')));
});
