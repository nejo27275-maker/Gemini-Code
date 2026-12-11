'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-hydrogen-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
const CONFIG = path.join(HOME, '.gemini-code', 'config.json');
fs.writeFileSync(CONFIG, JSON.stringify({ apiKey: 'MOCK_KEY_ONLY', model: 'gemini-3.6-flash', configVersion: 99 }));

const MH = require('../src/modeloHydrogen');
const gemini = require('../src/gemini');
const config = require('../src/config');
const { aplicarSetModel } = require('../src/configCommands');

const ID_REAL_MOCKADO = 'gemini-4-hydrogen-preview-2026-12-10';

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

test('apelidos Hydrogen reconhecidos sem gravar um ID presumido', () => {
  for (const alias of ['hidrogenio', 'hidrogen', 'hydrogen', 'gemini-4-hydrogen', 'HIDROGEN']) {
    assert.equal(MH.ehApelidoHydrogen(alias), true, alias);
  }
  assert.equal(MH.ehApelidoHydrogen('gemini-3.8-flash'), false);
});

test('a lista mockada resolve o nome exato que a chave devolveu', async () => {
  gemini._esquecerTrocas();
  const resolvido = await gemini.resolverModeloHydrogen({
    listar: async () => [
      { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash' },
      { name: `models/${ID_REAL_MOCKADO}`, displayName: 'Gemini 4 Hydrogen' },
    ],
  });
  assert.equal(resolvido.consultaOk, true);
  assert.equal(resolvido.modelo, ID_REAL_MOCKADO);
});

test('lista da chave sem Hydrogen não produz um ID inventado', async () => {
  gemini._esquecerTrocas();
  const resolvido = await gemini.resolverModeloHydrogen({
    listar: async () => [{ name: 'models/gemini-3.8-flash' }],
  });
  assert.equal(resolvido.consultaOk, true);
  assert.equal(resolvido.modelo, null);
});

test('falha de rede ao listar não é confundida com chave sem Hydrogen', async () => {
  gemini._esquecerTrocas();
  const resolvido = await gemini.resolverModeloHydrogen({ listar: async () => { throw new Error('offline'); } });
  assert.equal(resolvido.consultaOk, false);
  assert.equal(resolvido.modelo, null);
});

test('set-model hidrogenio persiste o ID exato resolvido e não o apelido', async () => {
  config.saveConfig({ model: 'gemini-3.6-flash' });
  gemini._esquecerTrocas();
  const mensagem = await aplicarSetModel(['hidrogenio'], config.saveConfig, {
    resolverModeloHydrogen: async () => ({ modelo: ID_REAL_MOCKADO, consultaOk: true }),
  });
  assert.match(mensagem, new RegExp(ID_REAL_MOCKADO));
  assert.equal(config.loadConfig().model, ID_REAL_MOCKADO);
});

test('set-model hydrogen sem modelo na lista avisa e preserva a configuração', async () => {
  config.saveConfig({ model: 'gemini-3.8-flash' });
  const mensagem = await aplicarSetModel(['hydrogen'], config.saveConfig, {
    resolverModeloHydrogen: async () => ({ modelo: null, consultaOk: true }),
  });
  assert.equal(mensagem.includes('sua chave ainda não enxerga o Gemini 4 Hydrogen'), true);
  assert.equal(config.loadConfig().model, 'gemini-3.8-flash');
});

test('set-model hydrogen sem lista disponível preserva a configuração', async () => {
  config.saveConfig({ model: 'gemini-3.8-flash' });
  const mensagem = await aplicarSetModel(['gemini-4-hydrogen'], config.saveConfig, {
    resolverModeloHydrogen: async () => ({ modelo: null, consultaOk: false }),
  });
  assert.match(mensagem, /Não consegui consultar os modelos/);
  assert.equal(config.loadConfig().model, 'gemini-3.8-flash');
});

test('model finder só aceita IDs Hydrogen do catálogo de texto', () => {
  assert.equal(MH.encontrarModeloHydrogen([
    { name: 'gemini-4-hydrogen-image' },
    { name: 'gemini-4-hydrogen-audio' },
    { name: `models/${ID_REAL_MOCKADO}` },
  ]), ID_REAL_MOCKADO);
  assert.equal(MH.encontrarModeloHydrogen([{ name: 'gemini-4-hydrogen-image' }]), null);
});
