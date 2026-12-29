'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const comandos = require('../src/site/publico/comandos-chat');

test('slash commands: lista compartilhada inclui os comandos do terminal sem duplicatas', () => {
  const lista = comandos.listar();
  const nomes = lista.map((item) => item.comando);
  for (const nome of ['/help', '/ajuda', '/model', '/session', '/workflows', '/commands']) assert.ok(nomes.includes(nome), nome);
  assert.equal(new Set(nomes).size, nomes.length);
  assert.ok(lista.every((item) => item.comando.startsWith('/') && typeof item.descricao === 'string'));
  assert.equal(lista.length, 43, 'os 43 comandos do terminal aparecem no menu web (v0.107.0: /modelos e /aprender; v0.110.0: /rapido)');
  assert.deepEqual(comandos.filtrar('/todo').map((item) => item.comando), ['/todo']);
});

test('slash commands: filtra prefixos e não sugere texto comum nem comando com argumentos', () => {
  assert.deepEqual(comandos.filtrar('/mo').map((item) => item.comando), ['/modelos', '/model']);
  assert.deepEqual(comandos.filtrar('/work').map((item) => item.comando), ['/workflows']);
  assert.deepEqual(comandos.filtrar('/'), comandos.listar().slice(0, 12));
  assert.deepEqual(comandos.filtrar('olá'), []);
  assert.deepEqual(comandos.filtrar('/model hydrogen'), []);
  assert.deepEqual(comandos.filtrar('/mo '), []);
  assert.deepEqual(comandos.filtrar(' /mo'), []);
  assert.deepEqual(comandos.filtrar('/aj').map((item) => item.comando), ['/ajuda']);
  assert.deepEqual(comandos.filtrar('/zzzz'), []);
  assert.equal(comandos.filtrar('/', 3).length, 3);
});

test('slash commands: terminal e web carregam a mesma fonte sem duplicar a lista', () => {
  const raiz = path.join(__dirname, '..');
  const terminal = fs.readFileSync(path.join(raiz, 'bin/gemini-code.js'), 'utf8');
  const html = fs.readFileSync(path.join(raiz, 'src/site/publico/chat.html'), 'utf8');
  assert.match(terminal, /require\(['"]\.\.\/src\/site\/publico\/comandos-chat['"]\)/);
  assert.match(html, /<script src="\/comandos-chat\.js"><\/script>/);
  assert.doesNotMatch(terminal, /const CHAT_HELP = `/);
});
