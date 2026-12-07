'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

test('prévia gerada permanece em iframe sandbox sem same-origin e sem scripts remotos', () => {
  // v0.88.0: a página do app é web.html (o "/" da versão web é o chat do celular)
  const html = fs.readFileSync(path.join(ROOT, 'src/web/publico/web.html'), 'utf8');
  assert.match(html, /<iframe[^>]+id="site-previa"[^>]+sandbox="allow-scripts"/);
  assert.doesNotMatch(html.match(/<iframe[^>]+id="site-previa"[^>]*>/)?.[0] || '', /allow-same-origin/);

  const preview = fs.readFileSync(path.join(ROOT, 'src/web/publico/previa.html'), 'utf8');
  assert.match(preview, /script-src 'self' 'unsafe-inline'/);
  assert.doesNotMatch(preview, /script-src[^;]*https:/);
  assert.match(preview, /connect-src 'none'/);

  const receiver = fs.readFileSync(path.join(ROOT, 'src/web/publico/previa.js'), 'utf8');
  assert.match(receiver, /e\.source !== window\.parent/);
  assert.match(receiver, /usado/);
  assert.match(receiver, /2 \* 1024 \* 1024/);
});

test('seed de sites ensina a inserir dados de API usando textContent, sem innerHTML', () => {
  const seed = fs.readFileSync(path.join(ROOT, 'src/code-ia/seed/web.md'), 'utf8');
  assert.match(seed, /li\.textContent = String\(item\.nome/);
  assert.doesNotMatch(seed, /querySelector\('#lista'\)\.innerHTML/);
});
