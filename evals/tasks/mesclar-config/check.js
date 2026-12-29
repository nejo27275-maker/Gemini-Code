'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const path = require('path');

const { mesclar } = require(path.join(process.argv[2], 'src', 'config.js'));
const padrao = () => ({ tela: { tema: 'claro', zoom: 1, fonte: { nome: 'Inter', tamanho: 14 } }, idiomas: ['pt', 'en'], avisos: { email: true, som: false }, nome: 'app' });
const p = padrao();
assert.deepEqual(mesclar(p, { tela: { zoom: 2 } }), { ...padrao(), tela: { ...padrao().tela, zoom: 2 } }, 'o segundo nível');
assert.deepEqual(mesclar(p, { tela: { fonte: { tamanho: 18 } } }).tela.fonte, { nome: 'Inter', tamanho: 18 }, 'o terceiro nível');
assert.deepEqual(mesclar(p, { idiomas: ['es'] }).idiomas, ['es'], 'a lista da pessoa substitui a padrão');
assert.deepEqual(mesclar(p, { idiomas: [] }).idiomas, [], 'uma lista vazia também');
const semSom = mesclar(p, { nome: null, avisos: { som: null } });
assert.deepEqual([Object.hasOwn(semSom, 'nome'), Object.hasOwn(semSom.avisos, 'som'), semSom.avisos.email], [false, false, true], 'null apaga a opção');
assert.deepEqual(mesclar(p, { nome: undefined, tela: { tema: undefined }, avisos: undefined }), padrao(), 'undefined não muda nada');
assert.deepEqual(mesclar(p, { novo: { a: { b: 1 } }, avisos: { email: false, zero: 0, vazio: '' } }).avisos, { email: false, som: false, zero: 0, vazio: '' }, 'false, 0 e texto vazio valem');
assert.deepEqual(mesclar({ a: 1 }, { a: { b: 2 } }), { a: { b: 2 } }, 'um objeto no lugar de um número');
assert.deepEqual(mesclar({ a: { b: 2 } }, { a: 3 }), { a: 3 }, 'um número no lugar de um objeto');
assert.deepEqual(p, padrao(), 'a configuração padrão foi alterada');
const dela = { tela: { zoom: 3 }, idiomas: ['fr'], extra: { x: [1] } };
const r = mesclar(p, dela);
r.tela.fonte.nome = 'outra'; r.avisos.email = 'mudou'; r.idiomas.push('de'); r.extra.x.push(2); r.tela.zoom = 9;
assert.deepEqual(p, padrao(), 'mexer no resultado alterou a configuração padrão');
assert.deepEqual(dela, { tela: { zoom: 3 }, idiomas: ['fr'], extra: { x: [1] } }, 'mexer no resultado alterou a configuração da pessoa');
console.log('ok');
