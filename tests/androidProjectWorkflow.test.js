'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const workflowPath = path.join(__dirname, '..', '.github', 'workflows', 'android-project-apk.yml');
const workflow = fs.readFileSync(workflowPath, 'utf8');

test('workflow de APK Android aceita somente projetos dentro do repositório', () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /project_dir:/);
  assert.match(workflow, /permissions:\s*\n\s+contents:\s*read/);
  assert.match(workflow, /realpath\(os\.path\.join\(root, raw\)\)/);
  assert.match(workflow, /project\.startswith\(root \+ os\.sep\)/);
  assert.match(workflow, /settings\.gradle/);
  assert.match(workflow, /app\/build\.gradle/);
  assert.match(workflow, /app\/src\/main\/AndroidManifest\.xml/);
});

test('workflow Android fixa as actions e não interpola o caminho recebido em comandos shell', () => {
  for (const action of [
    'actions/checkout',
    'actions/setup-java',
    'gradle/actions/setup-gradle',
    'actions/upload-artifact',
  ]) {
    assert.match(workflow, new RegExp('uses: ' + action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '@[0-9a-f]{40}'));
  }
  assert.doesNotMatch(workflow, /run:\s*[\s\S]{0,500}\$\{\{\s*inputs\.project_dir/);
  assert.match(workflow, /gradle --no-daemon --project-dir "\$PROJECT_DIR" :app:assembleDebug/);
});

test('workflow só publica APK debug depois de validar ZIP, manifesto e DEX', () => {
  assert.match(workflow, /zipfile\.is_zipfile\(p\)/);
  assert.match(workflow, /AndroidManifest\.xml/);
  assert.match(workflow, /classes\.dex/);
  assert.match(workflow, /if-no-files-found: error/);
  assert.match(workflow, /retention-days: 14/);
});
