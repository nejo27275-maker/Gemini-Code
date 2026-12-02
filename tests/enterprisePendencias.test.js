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
    // v0.84.0: o atalho pode levar opções depois do módulo (o usb:check roda "usb/launcher.js --check")
    const comando = String(pkg.scripts[script] || '');
    assert.ok(comando === 'node ' + relative || comando.startsWith('node ' + relative + ' '), script + ': ' + comando);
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

test('workflows do Nítido GPU Pro validam, compilam e executam Android Lint', () => {
  const validator = path.join(root, 'nitido-gpu-v2', 'tests', 'validate_pro.py');
  assert.ok(fs.existsSync(validator));
  const canonical = fs.readFileSync(path.join(root, '.github/workflows', 'nitido-gpu-apk.yml'), 'utf8');
  assert.ok(canonical.includes('python3 tests/validate_pro.py'));
  assert.match(canonical, /gradle :app:assembleDebug/);
  assert.match(canonical, /gradle :app:lintDebug/);
  assert.match(canonical, /nitido-gpu-pro-3\.0-debug/);

  const manual = fs.readFileSync(path.join(root, '.github/workflows', 'nitido-gpu-v2.26.yml'), 'utf8');
  assert.ok(manual.includes('workflow_dispatch:'));
  assert.ok(manual.includes('python3 tests/validate_pro.py'));
  assert.match(manual, /gradle :app:assembleDebug/);
  assert.match(manual, /gradle :app:lintDebug/);
  assert.doesNotMatch(manual, /pull_request:/);
});

test('Nítido GPU Pro implementa OpenGL ES 3.0 sem serviço privilegiado de sistema', () => {
  const base = path.join(root, 'nitido-gpu-v2', 'app', 'src', 'main');
  const manifest = fs.readFileSync(path.join(base, 'AndroidManifest.xml'), 'utf8');
  const activity = fs.readFileSync(path.join(base, 'java/com/nitido/gpu/MainActivity.kt'), 'utf8');
  const renderer = fs.readFileSync(path.join(base, 'java/com/nitido/gpu/GpuRenderer.kt'), 'utf8');
  const gradle = fs.readFileSync(path.join(root, 'nitido-gpu-v2/app/build.gradle.kts'), 'utf8');
  assert.match(manifest, /glEsVersion="0x00030000"/);
  assert.match(activity, /FrameMetrics\.GPU_DURATION/);
  assert.match(activity, /PowerManager\.OnThermalStatusChangedListener/);
  assert.match(activity, /Intent\.ACTION_OPEN_DOCUMENT/);
  assert.match(activity, /ImageDecoder\.createSource/);
  assert.match(renderer, /GLES30\.glFramebufferTexture2D/);
  assert.match(renderer, /GLUtils\.texImage2D/);
  assert.match(renderer, /uHasImage/);
  assert.match(renderer, /COMPOSITE_FRAGMENT_SHADER/);
  assert.match(gradle, /versionName = "3\.0\.0-pro"/);
  assert.doesNotMatch(manifest, /AccessibilityService|ScalerService/);
});
