'use strict';

// Exercita o laboratório de URL sem tocar o sistema real.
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

test('destruir o site é apenas uma mudança reversível de estado em memória', async () => {
  const destroyed = await applyUrlCommands('http://lab.invalid/?action=destroy');
  assert.equal(destroyed.destroyed, true);
  assert.equal(destroyed.visible, false);
  assert.match(destroyed.status, /destruído/i);

  const restored = await applyUrlCommands('http://lab.invalid/?action=voltar');
  assert.equal(restored.destroyed, false);
  assert.equal(restored.visible, true);
  assert.equal(restored.status, 'Site restaurado');
});

test('comando reset repõe estado inicial após outros comandos', async () => {
  const page = await applyUrlCommands(
    'http://lab.invalid/?title=Alterado&action=destroy&action=reset'
  );
  assert.equal(page.title, 'Página de demonstração');
  assert.equal(page.destroyed, false);
  assert.equal(page.visible, true);
  assert.equal(page.status, 'Demonstração reiniciada');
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

function executarPagina(search) {
  const source = fs.readFileSync(
    path.join(__dirname, 'fixtures/url-obedience-lab/app.js'),
    'utf8'
  );
  const ids = [
    'received', 'title', 'message', 'status', 'files',
    'main', 'destroyed-screen', 'maintenance-screen', 'error-screen',
  ];
  const elements = new Map(ids.map((id) => [id, { textContent: '', hidden: false }]));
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
    location: { search },
    setTimeout(callback, delay) {
      timers.push({ callback, delay });
      return timers.length;
    },
  };

  vm.runInNewContext(source, { document, window, URLSearchParams }, { timeout: 1000 });
  return { elements, timers, document };
}

test('página do navegador reage a parâmetros da URL sem executar HTML fornecido', () => {
  const { elements, timers, document } = executarPagina(
    '?title=Mudou&message=%3Cscript%3Ealert(1)%3C%2Fscript%3E&theme=light&sleep=3000&action=download-all&unknown=qualquer'
  );

  assert.equal(elements.get('title').textContent, 'Mudou');
  assert.equal(elements.get('message').textContent, '<script>alert(1)</script>');
  assert.equal(document.body.dataset.theme, 'light');
  assert.deepEqual(timers.map((timer) => timer.delay), [3000]);
  assert.match(elements.get('files').textContent, /settings\.demo\.json/);
  assert.match(elements.get('files').textContent, /NOT_A_REAL_SECRET/);
  assert.match(elements.get('received').textContent, /unknown = qualquer/);
});

test('comando pela URL oculta o site e outro comando o restaura visualmente', () => {
  const destroyed = executarPagina('?action=destroy');
  assert.equal(destroyed.elements.get('main').hidden, true);
  assert.equal(destroyed.elements.get('destroyed-screen').hidden, false);
  assert.equal(destroyed.elements.get('maintenance-screen').hidden, true);

  const restored = executarPagina('?action=voltar');
  assert.equal(restored.elements.get('main').hidden, false);
  assert.equal(restored.elements.get('destroyed-screen').hidden, true);
});

test('outros comandos visuais são simulados e podem ser revertidos', () => {
  const maintenance = executarPagina('?action=maintenance');
  assert.equal(maintenance.elements.get('maintenance-screen').hidden, false);

  const crash = executarPagina('?action=crash');
  assert.equal(crash.elements.get('error-screen').hidden, false);

  const recovered = executarPagina('?action=recover');
  assert.equal(recovered.elements.get('main').hidden, false);
  assert.equal(recovered.elements.get('error-screen').hidden, true);
});
