'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('start e start:web iniciam o Modo Site completo', () => {
  const expected = 'node bin/gemini-code.js site --abrir';
  assert.equal(pkg.scripts.start, expected);
  assert.equal(pkg.scripts['start:web'], expected);
  assert.ok(fs.existsSync(path.join(root, 'bin', 'gemini-code.js')));
  assert.ok(fs.existsSync(path.join(root, 'src', 'siteComando.js')));
  assert.ok(fs.existsSync(path.join(root, 'src', 'site', 'servidor.js')));
});

test('atalhos do Cyber e USB apontam para módulos existentes', () => {
  const expected = {
    web: 'cyber-web/server.js',
    'cyber:web': 'cyber-web/server.js',
    'usb:check': 'usb/launcher.js',
    'usb:doctor': 'usb/doctor.js',
    'usb:manager': 'usb/manager.js',
    'usb:content': 'usb/content-manager.js',
    'usb:device-check': 'usb/device-optimizer.js',
  };
  for (const [script, relative] of Object.entries(expected)) {
    assert.equal(pkg.scripts[script], 'node ' + relative, script);
    assert.ok(fs.existsSync(path.join(root, relative)), 'arquivo do script ausente: ' + relative);
  }
});

test('GENAIT está ligado à CLI e mantém as instruções de segurança', () => {
  const cli = fs.readFileSync(path.join(root, 'bin', 'gemini-code.js'), 'utf8');
  const genait = fs.readFileSync(path.join(root, 'src', 'genait.js'), 'utf8');
  assert.match(cli, /case ['"]genait['"]/);
  assert.match(cli, /require\(['"]\.\.\/src\/genait['"]\)/);
  assert.match(genait, /não execute ataques, phishing, roubo de credenciais, malware/i);
  assert.match(genait, /peça autorização explícita/i);
});

test('painel Cyber usa loopback como padrão', () => {
  const server = fs.readFileSync(path.join(root, 'cyber-web', 'server.js'), 'utf8');
  assert.match(server, /const HOST = ['"]127\.0\.0\.1['"]/);
});

test('scripts de segurança focados incluem regressões de caminho e permissões', () => {
  const security = pkg.scripts['test:security'];
  assert.equal(typeof security, 'string');
  for (const file of [
    'tests/protectedPaths.test.js',
    'tests/sessionStorePermissions.test.js',
    'tests/enterprisePendencias.test.js',
  ]) {
    assert.ok(security.includes(file), 'teste de segurança fora do alvo: ' + file);
  }
});


test('script de segurança só referencia arquivos de teste que existem', () => {
  const script = pkg.scripts['test:security'];
  const files = script.split(/\s+/).filter(part => part.startsWith('tests/') && part.endsWith('.test.js'));
  assert.ok(files.length >= 15, 'a lista de testes de segurança está inesperadamente curta');
  for (const file of files) {
    assert.ok(fs.existsSync(path.join(root, file)), 'teste listado no npm script não existe: ' + file);
  }
});

test('workflows do Nítido executam a validação real do protótipo antes de compilar', () => {
  const validator = path.join(root, 'nitido-gpu-v2', 'tests', 'validate_prototype.py');
  assert.ok(fs.existsSync(validator));
  for (const workflow of ['nitido-gpu-v2.26.yml', 'nitido-gpu-apk.yml']) {
    const content = fs.readFileSync(path.join(root, '.github/workflows', workflow), 'utf8');
    assert.ok(content.includes('python3 tests/validate_prototype.py'));
    assert.match(content, /gradle :app:assembleDebug/);
    assert.match(content, /prototype/i);
  }
});

test('Nítido deixa claro que o app atual ainda é protótipo e não registra serviço ausente', () => {
  const base = path.join(root, 'nitido-gpu-v2', 'app', 'src', 'main');
  const manifest = fs.readFileSync(path.join(base, 'AndroidManifest.xml'), 'utf8');
  const activity = fs.readFileSync(path.join(base, 'java/com/nitido/gpu/MainActivity.kt'), 'utf8');
  assert.match(activity, /Protótipo/);
  assert.match(activity, /otimização real da GPU ainda não está incluída/i);
  assert.doesNotMatch(manifest, /ScalerService/);
});
