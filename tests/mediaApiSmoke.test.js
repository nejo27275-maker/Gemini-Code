'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('teste real de vídeo exige opt-in explícito e não tenta rede por padrão', () => {
  const script = path.join(__dirname, '..', 'scripts', 'media-api-smoke.js');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-smoke-'));
  try {
    const result = spawnSync(process.execPath, [script], {
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, HOME: home, USERPROFILE: home, GEMINI_CODE_MEDIA_LIVE_TEST: '0', GEMINI_API_KEY: '' },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Teste real desativado para evitar consumo acidental/);
    assert.doesNotMatch(result.stderr, /AIza/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
