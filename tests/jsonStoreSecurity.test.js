'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { escreverJson } = require('../src/jsonStore');

test('escreverJson não segue um symlink no nome temporário previsível', { skip: process.platform === 'win32' }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-json-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const alvo = path.join(dir, 'sessions.json');
  const temporarioAntigo = alvo + '.tmp-' + process.pid;
  const vitima = path.join(dir, 'arquivo-inalteravel.txt');
  fs.writeFileSync(vitima, 'conteudo original');
  fs.symlinkSync(vitima, temporarioAntigo);

  escreverJson(alvo, { seguro: true }, { mode: 0o600 });

  assert.equal(fs.readFileSync(vitima, 'utf8'), 'conteudo original');
  assert.deepEqual(JSON.parse(fs.readFileSync(alvo, 'utf8')), { seguro: true });
  assert.equal(fs.lstatSync(temporarioAntigo).isSymbolicLink(), true);
});
