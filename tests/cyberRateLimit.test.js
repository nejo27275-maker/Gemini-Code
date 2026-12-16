'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { subirCyber } = require('./fixtures/servidorCyber');

test('Cyber API: bloqueia a 121a requisicao na janela de 60 segundos', async t => {
  // v0.99.0: o ajudante espera pela linha do servidor ligado, sem nenhuma requisição: a conta começa do zero
  const { base } = await subirCyber(t, { prefixo: 'gemini-cyber-limit-' });
  for (let i = 0; i < 120; i++) {
    const response = await fetch(base + '/api/health');
    assert.equal(response.status, 200, 'requisição ' + (i + 1) + ' deve ser aceita');
  }
  const blocked = await fetch(base + '/api/health');
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, 'Muitas requisições; aguarde antes de tentar novamente.');
});
