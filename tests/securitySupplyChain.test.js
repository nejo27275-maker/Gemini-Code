'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { verificar } = require('../scripts/check-dependencies');

const policy = {
  allowedPackages: ['ws'],
  allowedRegistries: ['https://registry.npmjs.org/'],
  packagesWithInstallScripts: [],
};

function fixture(extra = {}) {
  const packageJson = {
    dependencies: { ws: '^8.18.0' },
    ...extra.packageJson,
  };
  const lock = {
    lockfileVersion: 3,
    packages: {
      '': { dependencies: { ws: '^8.18.0' } },
      'node_modules/ws': {
        version: '8.18.0',
        resolved: 'https://registry.npmjs.org/ws/-/ws-8.18.0.tgz',
        integrity: 'sha512-YWJjZA==',
      },
      ...(extra.lockPackages || {}),
    },
  };
  return { packageJson, lock };
}

test('aceita somente dependências aprovadas, com registry HTTPS e integridade no lockfile', () => {
  const { packageJson, lock } = fixture();
  assert.deepEqual(verificar(packageJson, lock, policy), []);
});

test('bloqueia nome de pacote não aprovado (defesa contra slopsquatting)', () => {
  const { packageJson, lock } = fixture({
    packageJson: { dependencies: { ...{ ws: '^8.18.0' }, 'gemini-helper-ai': '^1.0.0' } },
    lockPackages: {
      'node_modules/gemini-helper-ai': {
        version: '1.0.0',
        resolved: 'https://registry.npmjs.org/gemini-helper-ai/-/gemini-helper-ai-1.0.0.tgz',
        integrity: 'sha512-YWJjZA==',
      },
    },
  });
  const erros = verificar(packageJson, lock, policy);
  assert.ok(erros.some((e) => /não aprovado na allowlist: gemini-helper-ai/.test(e)));
});

test('bloqueia dependência baseada em Git, URL ou diretório local', () => {
  const { packageJson, lock } = fixture({
    packageJson: { dependencies: { ws: 'git+https://example.invalid/evil.git' } },
  });
  assert.ok(verificar(packageJson, lock, policy).some((e) => /Especificação não reproduzível/.test(e)));
});

test('bloqueia dependência transitiva não aprovada e scripts de instalação não autorizados', () => {
  const { packageJson, lock } = fixture({
    lockPackages: {
      'node_modules/dep-transitiva': {
        version: '1.0.0',
        resolved: 'https://registry.npmjs.org/dep-transitiva/-/dep-transitiva-1.0.0.tgz',
        integrity: 'sha512-YWJjZA==',
        hasInstallScript: true,
      },
    },
  });
  const erros = verificar(packageJson, lock, policy);
  assert.ok(erros.some((e) => /transitiva não aprovada/.test(e)));
  assert.ok(erros.some((e) => /script de instalação exige aprovação/.test(e)));
});

test('bloqueia registry fora da lista confiável e lockfile sem integridade', () => {
  const { packageJson, lock } = fixture();
  lock.packages['node_modules/ws'].resolved = 'https://evil.invalid/ws.tgz';
  delete lock.packages['node_modules/ws'].integrity;
  const erros = verificar(packageJson, lock, policy);
  assert.ok(erros.some((e) => /Origem de download não aprovada/.test(e)));
  assert.ok(erros.some((e) => /Integridade criptográfica ausente/.test(e)));
});

test('manifesto real do projeto passa pela allowlist de dependências', () => {
  const { executar } = require('../scripts/check-dependencies');
  assert.deepEqual(executar(path.join(__dirname, '..')), []);
});
