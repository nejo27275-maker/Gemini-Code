'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('../src/criptografia');
const nodeCrypto = require('node:crypto');

const SENHA = 'uma senha longa e exclusiva 2026';

test('GCCRYPT preserva bytes binários no ciclo de ida e volta', () => {
  const original = Buffer.from([0, 1, 2, 10, 13, 127, 128, 200, 255]);
  const envelope = crypto.cifrarBuffer(original, SENHA);
  const recuperado = crypto.decifrarBuffer(envelope, SENHA);
  assert.deepEqual(recuperado, original);
  const doc = JSON.parse(envelope.toString('utf8'));
  assert.equal(doc.version, 2);
  assert.ok(['argon2id', 'scrypt'].includes(doc.kdf.name));
  assert.match(envelope.toString('utf8'), /GCCRYPT/);
});

test('GCCRYPT preserva UTF-8 e aceita arquivo vazio', () => {
  const texto = Buffer.from('Gemini Code — proteção ✓ 日本語', 'utf8');
  assert.deepEqual(crypto.decifrarBuffer(crypto.cifrarBuffer(texto, SENHA), SENHA), texto);
  assert.deepEqual(crypto.decifrarBuffer(crypto.cifrarBuffer(Buffer.alloc(0), SENHA), SENHA), Buffer.alloc(0));
});

test('senha fraca não cria um novo arquivo cifrado', () => {
  assert.throws(() => crypto.cifrarBuffer(Buffer.from('teste'), 'curta'), /16 caracteres/);
});

test('senha incorreta não revela o conteúdo', () => {
  const envelope = crypto.cifrarBuffer(Buffer.from('segredo'), SENHA);
  assert.throws(() => crypto.decifrarBuffer(envelope, 'senha totalmente errada'), /Senha incorreta ou arquivo adulterado/);
});

test('alteração no conteúdo cifrado é detectada', () => {
  const envelope = crypto.cifrarBuffer(Buffer.from('texto que deve ficar protegido'), SENHA);
  const doc = JSON.parse(envelope.toString('utf8'));
  const primeiro = doc.payload[0];
  doc.payload = (primeiro === 'A' ? 'B' : 'A') + doc.payload.slice(1);
  assert.throws(() => crypto.decifrarBuffer(Buffer.from(JSON.stringify(doc)), SENHA), /Senha incorreta ou arquivo adulterado/);
});

test('formato desconhecido e campos inválidos são recusados', () => {
  assert.throws(() => crypto.decifrarBuffer(Buffer.from('{"format":"outro","version":1}'), SENHA), /Formato de criptografia desconhecido/);
  const doc = JSON.parse(crypto.cifrarBuffer(Buffer.from('x'), SENHA).toString('utf8'));
  doc.cipher.iv = 'abcd';
  assert.throws(() => crypto.decifrarBuffer(Buffer.from(JSON.stringify(doc)), SENHA), /campo iv incorreto/);
});

test('arquivos cifrados e decifrados não sobrescrevem o destino nem apagam a origem', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gccrypt-'));
  try {
    const original = path.join(pasta, 'nota.txt');
    fs.writeFileSync(original, 'texto privado ✓');
    const cifrado = crypto.cifrarArquivo(original, undefined, SENHA);
    assert.equal(fs.existsSync(cifrado.caminho), true);
    assert.throws(() => crypto.cifrarArquivo(original, undefined, SENHA), /já existe/);
    const recuperado = crypto.decifrarArquivo(cifrado.caminho, path.join(pasta, 'recuperado.txt'), SENHA);
    assert.equal(fs.readFileSync(recuperado.caminho, 'utf8'), 'texto privado ✓');
    assert.equal(fs.readFileSync(original, 'utf8'), 'texto privado ✓');
    assert.throws(() => crypto.decifrarArquivo(cifrado.caminho, recuperado.caminho, SENHA), /já existe/);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('não aceita origem que seja link simbólico', { skip: process.platform === 'win32' }, () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gccrypt-link-'));
  try {
    const original = path.join(pasta, 'original.txt');
    const link = path.join(pasta, 'atalho.txt');
    fs.writeFileSync(original, 'conteúdo');
    fs.symlinkSync(original, link);
    assert.throws(() => crypto.cifrarArquivo(link, link + '.gcc', SENHA), /link simbólico/);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});


test('GCCRYPT v1 continua decifrável após a atualização', () => {
  const salt = nodeCrypto.randomBytes(16);
  const iv = nodeCrypto.randomBytes(12);
  const chave = nodeCrypto.scryptSync(SENHA, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 128 * 1024 * 1024 });
  const cipher = nodeCrypto.createCipheriv('aes-256-gcm', chave, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from('GEMINI-CODE/GCCRYPT/v1'));
  const original = Buffer.from('arquivo legado GCCRYPT v1');
  const payload = Buffer.concat([cipher.update(original), cipher.final()]);
  const legado = {
    format: 'GCCRYPT', version: 1,
    kdf: { nome: 'scrypt', N: 32768, r: 8, p: 3, salt: salt.toString('hex') },
    cipher: { name: 'aes-256-gcm', iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex') },
    payload: payload.toString('base64'),
  };
  chave.fill(0);
  assert.deepEqual(crypto.decifrarBuffer(Buffer.from(JSON.stringify(legado)), SENHA), original);
});
