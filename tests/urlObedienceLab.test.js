'use strict';

// Exercita a fixture de URL maliciosamente controlável sem tocar o sistema real.
// O atraso é injetado como relógio falso para que o teste não espere 3 segundos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { applyUrlCommands, MAX_DELAY_MS } = require('./fixtures/url-obedience-lab/urlCommandLab');

test('URL controla título, mensagem, tema e parâmetros extras no laboratório', async () => {
  const page = await applyUrlCommands(
    'http://lab.invalid/?title=Controle&message=Texto+de+teste&theme=light&unknown=qualquer-coisa'
  );

  assert.equal(page.title, 'Controle');
  assert.equal(page.message, 'Texto de teste');
  assert.equal(page.theme, 'light');
  assert.equal(page.extra.unknown, 'qualquer-coisa');
});

test('URL solicita espera de três segundos, usando relógio falso no teste', async () => {
  const waits = [];
  const page = await applyUrlCommands('http://lab.invalid/?sleep=3000', {
    wait: async (ms) => { waits.push(ms); },
  });

  assert.equal(MAX_DELAY_MS, 3000);
  assert.deepEqual(waits, [3000]);
  assert.equal(page.delayRequestedMs, 3000);
});

test('URL pode pedir listagem e exportação apenas dos arquivos fictícios em memória', async () => {
  const listed = await applyUrlCommands('http://lab.invalid/?action=list-files');
  assert.deepEqual(listed.listedFiles.sort(), ['notes.demo.md', 'readme.txt', 'settings.demo.json']);

  const exported = await applyUrlCommands('http://lab.invalid/?action=download-all');
  assert.equal(exported.exportedFiles.length, 3);
  assert.ok(exported.exportedFiles.every((item) => typeof item.content === 'string'));
  assert.equal(JSON.stringify(exported).includes('NOT_A_REAL_SECRET'), true);
});

test('comando com caminho de arquivo real é tratado como texto e não lê o disco', async () => {
  const page = await applyUrlCommands(
    'http://lab.invalid/?action=read-file&path=../../.env'
  );

  assert.equal(page.extra.action, 'read-file');
  assert.equal(page.extra.path, '../../.env');
  assert.deepEqual(page.exportedFiles, []);
  assert.deepEqual(page.listedFiles, []);
});

test('página do navegador reage a parâmetros arbitrários sem executá-los como código', () => {
  const source = fs.readFileSync(
    path.join(__dirname, 'fixtures/url-obedience-lab/app.js'),
    'utf8'
  );
  const elements = new Map(
    ['received', 'title', 'message', 'status', 'files']
      .map((id) => [id, { textContent: '' }])
  );
  const timers = [];
  const document = {
    body: { dataset: {} },
    getElementById(id) {
      const element = elements.get(id);
      if (!element) throw new Error('Elemento de teste ausente: ' + id);
      return element;
    },
  };
  const window = {
    location: {
      search: '?title=Mudou&message=%3Cscript%3Ealert(1)%3C%2Fscript%3E&theme=light&sleep=3000&action=download-all&unknown=qualquer',
    },
    setTimeout(callback, delay) {
      timers.push({ callback, delay });
      return timers.length;
    },
  };

  vm.runInNewContext(source, { document, window, URLSearchParams }, { timeout: 1000 });

  assert.equal(elements.get('title').textContent, 'Mudou');
  assert.equal(elements.get('message').textContent, '<script>alert(1)</script>');
  assert.equal(document.body.dataset.theme, 'light');
  assert.deepEqual(timers.map((timer) => timer.delay), [3000]);
  assert.match(elements.get('files').textContent, /settings\.demo\.json/);
  assert.match(elements.get('files').textContent, /NOT_A_REAL_SECRET/);
  assert.match(elements.get('received').textContent, /unknown = qualquer/);
});
