'use strict';
// v0.108.0: o tamanho da resposta (o seletor do chat) com o mesmo texto no servidor do celular e na versão web.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Mo = require('../src/site/publico/modos-nucleo');

test('o tamanho da resposta: uma lista fechada, e o que não é dela fica "Na medida"', () => {
  assert.deepEqual(Object.keys(Mo.TAMANHOS), ['resumida', 'medida', 'completa']);
  for (const n of ['resumida', 'medida', 'completa']) assert.match(Mo.instrucaoDoTamanho(n), /^TAMANHO DA RESPOSTA: /);
  assert.match(Mo.instrucaoDoTamanho('resumida'), /Preserve avisos importantes e todos os passos necessários/, 'resumida não corta avisos');
  for (const x of [undefined, null, '', 'gigante', '__proto__', 'constructor', 42, {}]) assert.equal(Mo.instrucaoDoTamanho(x), Mo.TAMANHOS.medida, String(x));
  assert.ok(Object.isFrozen(Mo.TAMANHOS));
  // só quem manda a escolha ganha a instrução (o chat manda sempre; o bichinho, o estudo e os clientes antigos, não)
  assert.equal(Mo.instrucaoDoPedido({ texto: 'oi' }), '');
  assert.equal(Mo.instrucaoDoPedido({ texto: 'oi', nivelResposta: null }), '');
  assert.equal(Mo.instrucaoDoPedido(null), '');
  assert.equal(Mo.instrucaoDoPedido({ nivelResposta: 'completa' }), Mo.TAMANHOS.completa);
  assert.equal(Mo.instrucaoDoPedido({ nivelResposta: 'gigante' }), Mo.TAMANHOS.medida, 'um valor desconhecido: Na medida');
});

test('o servidor do celular e a versão web usam o mesmo texto do modos-nucleo.js', () => {
  const servidor = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'servidor.js'), 'utf8');
  assert.match(servidor, /require\('\.\/publico\/modos-nucleo'\)\.instrucaoDoPedido\(corpo\)/);
  assert.ok(!servidor.includes('TAMANHO DA RESPOSTA:'), 'nenhuma cópia do texto no servidor');
  const web = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', 'publico', 'web-api.js'), 'utf8');
  assert.match(web, /Mo\.instrucaoDoPedido\(corpo\)/);
});
