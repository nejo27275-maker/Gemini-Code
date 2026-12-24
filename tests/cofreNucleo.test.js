'use strict';
// v0.110.0: o cofre de arquivos do site (cofre-nucleo.js): o mesmo formato do celular, nos dois sentidos
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const N = require('../src/site/publico/cofre-nucleo');
const celular = require('../src/criptografia');

const hex = (b) => Buffer.from(b).toString('hex');
const SENHA = 'uma frase bem comprida';

test('cofre: o blake2b e o scrypt batem com o Node', async () => {
  for (const n of [0, 1, 127, 128, 129, 1000]) {
    const d = crypto.randomBytes(n);
    assert.equal(hex(N.blake2b(new Uint8Array(d), 64)), crypto.createHash('blake2b512').update(d).digest('hex'), `${n} bytes`);
  }
  const s = crypto.scryptSync('senha', 'sal', 32, { N: 1024, r: 8, p: 2 });
  assert.equal(hex(await N.scrypt(Buffer.from('senha'), Buffer.from('sal'), { N: 1024, r: 8, p: 2 })), hex(s));
});

test('cofre: o Argon2id bate com o vetor da RFC 9106 (e com o Node, quando ele tem)', async () => {
  const r = await N.argon2id(new Uint8Array(32).fill(1), new Uint8Array(16).fill(2), { memoria: 32, passadas: 3, trilhas: 4, segredo: new Uint8Array(8).fill(3), dados: new Uint8Array(12).fill(4) });
  assert.equal(hex(r), '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659');
  if (typeof crypto.argon2Sync !== 'function') return;
  const p = { message: Buffer.from('senha'), nonce: Buffer.alloc(16, 7), parallelism: 2, tagLength: 32, memory: 4096, passes: 3 };
  assert.equal(hex(await N.argon2id(new Uint8Array(p.message), new Uint8Array(p.nonce), { memoria: 4096, passadas: 3, trilhas: 2 })), hex(crypto.argon2Sync('argon2id', p)));
});

test('cofre: o que o site tranca abre no celular, e o contrário', async () => {
  const dados = crypto.randomBytes(50000);
  const doSite = await N.trancar(new Uint8Array(dados), SENHA);
  assert.deepEqual(celular.decifrarBuffer(Buffer.from(doSite), SENHA), dados);
  const doCelular = celular.cifrarBuffer(dados, SENHA);
  assert.deepEqual(Buffer.from(await N.abrir(new Uint8Array(doCelular), SENHA)), dados);
});

test('cofre: senha errada, arquivo mexido, senha curta e arquivo de fora não abrem nada', async () => {
  const t = await N.trancar(new Uint8Array([1, 2, 3]), SENHA);
  await assert.rejects(N.abrir(t, 'outra frase comprida'), /senha está errada/);
  const doc = JSON.parse(Buffer.from(t).toString());
  doc.payload = Buffer.from([9, 9, 9]).toString('base64');
  await assert.rejects(N.abrir(Buffer.from(JSON.stringify(doc)), SENHA), /mexido/);
  await assert.rejects(N.trancar(new Uint8Array(1), 'curta'), /pelo menos 16/);
  await assert.rejects(N.abrir(Buffer.from('oi'), SENHA), /não é um arquivo do cofre/);
  // um arquivo de fora não escolhe quanta memória a página gasta
  await assert.rejects(N.abrir(Buffer.from(JSON.stringify({ ...doc, kdf: { ...doc.kdf, N: 2 ** 24 } })), SENHA), /não conhece/);
});
