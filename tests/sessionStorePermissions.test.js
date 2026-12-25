'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionStore } = require('../src/sessions');

test('histórico persistente do chat é privado por padrão', { skip: process.platform === 'win32' }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-session-permissions-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const file = path.join(dir, 'sessions.json');
  const store = createSessionStore({ dataPath: file });
  store.create('conversa privada', { cwd: dir });

  const mode = fs.statSync(file).mode & 0o777;
  assert.equal(mode & 0o077, 0, 'outros usuários não podem ler ou alterar o histórico');
  assert.equal(mode & 0o600, 0o600, 'o proprietário mantém leitura e escrita');
});

test('permissão personalizada do armazenamento de sessão continua respeitada', { skip: process.platform === 'win32' }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-session-custom-permissions-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const file = path.join(dir, 'sessions.json');
  const store = createSessionStore({ dataPath: file, mode: 0o640 });
  store.create('conversa compartilhada', { cwd: dir });

  conferirModo(file, 0o640);
});
