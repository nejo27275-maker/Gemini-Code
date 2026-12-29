'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/site/publico/gemini-erros-nucleo');

test('Hydrogen usa Helium como fallback antes do Flash quando a chave oferece ambos', () => {
  const fila = E.modelosDeReserva([
    'gemini-4-hydrogen',
    'gemini-helium',
    'gemini-3.8-flash',
  ], 'gemini-4-hydrogen', { pular: ['gemini-4-hydrogen'] });
  assert.equal(fila[0], 'gemini-helium');
});

test('Helium pode recorrer a Hydrogen e Flash sem saltar para outra família premium', () => {
  const fila = E.modelosDeReserva([
    'gemini-4-pro',
    'gemini-4-hydrogen',
    'gemini-helium',
    'gemini-3.8-flash',
  ], 'gemini-helium', { pular: ['gemini-helium'] });
  assert.deepEqual(fila, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
});

test('Neon é reconhecido na ordem de reserva da família Gemini', () => {
  const fila = E.modelosDeReserva([
    'gemini-4-neon',
    'gemini-helium',
    'gemini-3.8-flash',
  ], 'gemini-3.8-flash', { pular: ['gemini-3.8-flash'] });
  assert.equal(fila[0], 'gemini-4-neon');
});
