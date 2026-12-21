'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../src/web/publico/web-nucleo');
const E = require('../src/site/publico/gemini-erros-nucleo');

const model = (name) => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] });

test('Gemini Helium entra na seleção automática quando a chave o oferece', () => {
  const escolha = W.escolherModelos([
    model('gemini-3.8-flash'),
    model('gemini-4-hydrogen'),
    model('gemini-helium'),
  ]);
  assert.equal(escolha.normal, 'gemini-helium');
  assert.equal(escolha.todos.includes('gemini-helium'), true);
});

test('Neon e Carbon continuam acima do Helium para tarefas de maior capacidade', () => {
  const escolha = W.escolherModelos([
    model('gemini-helium'),
    model('gemini-4-neon'),
    model('gemini-4-carbon'),
  ]);
  assert.equal(escolha.normal, 'gemini-4-carbon');
});

test('Rápido e Ultra usam níveis de pensamento aceitos pelo Helium', () => {
  assert.deepEqual(W.pensamentoPara('gemini-helium', false, true), { thinkingLevel: 'low' });
  assert.deepEqual(W.pensamentoPara('gemini-helium', true, false), { thinkingLevel: 'xhigh' });
  assert.equal(W.pensamentoPara('gemini-helium', false, false), null);
});

test('Hydrogen usa Helium como próximo fallback antes do Flash', () => {
  const fila = E.modelosDeReserva([
    'gemini-4-hydrogen',
    'gemini-helium',
    'gemini-3.8-flash',
  ], 'gemini-4-hydrogen', { pular: ['gemini-4-hydrogen'] });
  assert.equal(fila[0], 'gemini-helium');
});
test('o seletor inclui todas as famílias de texto listadas pela chave, mesmo as novas', () => {
  const escolha = W.escolherModelos([
    model('gemini-4-carbon'),
    model('gemini-experimental-nova-familia'),
    model('gemini-2.5-flash'),
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
  ]);
  assert.deepEqual(escolha.todos, [
    'gemini-2.5-flash',
    'gemini-4-carbon',
    'gemini-experimental-nova-familia',
  ]);
  assert.equal(escolha.limites['gemini-experimental-nova-familia'], 0);
});


test('catálogo inclui todos os modelos da API, inclusive imagem, vídeo e embeddings', () => {
  const escolha = W.escolherModelos([
    model('gemini-4-carbon'),
    { name: 'models/imagen-4.0-generate', supportedGenerationMethods: ['predict'] },
    { name: 'models/veo-3.1-generate-preview', supportedGenerationMethods: ['predictLongRunning'] },
    { name: 'models/text-embedding-005', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-2.5-flash-native-audio-preview', supportedGenerationMethods: ['generateContent'] },
  ]);
  assert.deepEqual(escolha.catalogo.map((m) => m.nome), [
    'gemini-2.5-flash-native-audio-preview',
    'gemini-4-carbon',
    'imagen-4.0-generate',
    'text-embedding-005',
    'veo-3.1-generate-preview',
  ]);
  assert.deepEqual(escolha.todos, [
    'gemini-2.5-flash-native-audio-preview',
    'gemini-4-carbon',
  ]);
  assert.equal(escolha.catalogo.find((m) => m.nome === 'imagen-4.0-generate').metodos[0], 'predict');
});
