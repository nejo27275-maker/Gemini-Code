'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vault = require('../src/criptografiaPasta');

const SENHA = 'senha mestra longa e exclusiva para o cofre 2026';

function preparar(base) {
  const origem = path.join(base, 'projeto');
  fs.mkdirSync(path.join(origem, 'src'), { recursive: true });
  fs.writeFileSync(path.join(origem, 'README.md'), 'Projeto privado ✓');
  fs.writeFileSync(path.join(origem, 'src', 'dados.bin'), Buffer.from([0, 1, 2, 127, 128, 255]));
  fs.writeFileSync(path.join(origem, 'vazio.txt'), Buffer.alloc(0));
  return origem;
}

test('o cofre protege recursivamente nomes e conteúdos e restaura os bytes', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gccrypt-dir-'));
  try {
    const origem = preparar(base);
    const cofre = path.join(base, 'projeto.gccvault');
    const destino = path.join(base, 'restaurado');
    const criado = vault.criptografarPasta(origem, cofre, SENHA);
    assert.equal(criado.arquivos, 3);
    assert.equal(fs.readFileSync(cofre).includes(Buffer.from('README.md')), false);
    const recuperado = vault.decifrarPasta(cofre, destino, SENHA);
    assert.equal(recuperado.arquivos, 3);
    assert.equal(fs.readFileSync(path.join(destino, 'README.md'), 'utf8'), 'Projeto privado ✓');
    assert.deepEqual(fs.readFileSync(path.join(destino, 'src', 'dados.bin')), Buffer.from([0, 1, 2, 127, 128, 255]));
    assert.deepEqual(fs.readFileSync(path.join(destino, 'vazio.txt')), Buffer.alloc(0));
    assert.equal(fs.readFileSync(path.join(origem, 'README.md'), 'utf8'), 'Projeto privado ✓');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('senha errada não cria arquivos restaurados', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gccrypt-dir-wrong-'));
  try {
    const origem = preparar(base);
    const cofre = path.join(base, 'cofre.gccvault');
    const destino = path.join(base, 'nao-existe');
    vault.criptografarPasta(origem, cofre, SENHA);
    assert.throws(() => vault.decifrarPasta(cofre, destino, 'senha errada'), /Senha incorreta ou arquivo adulterado/);
    assert.equal(fs.existsSync(destino), false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('links simbólicos são recusados e o cofre existente não é sobrescrito', { skip: process.platform === 'win32' }, () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gccrypt-dir-link-'));
  try {
    const origem = preparar(base);
    fs.symlinkSync(path.join(origem, 'README.md'), path.join(origem, 'atalho'));
    const cofre = path.join(base, 'cofre.gccvault');
    assert.throws(() => vault.criptografarPasta(origem, cofre, SENHA), /link simbólico/);
    fs.unlinkSync(path.join(origem, 'atalho'));
    fs.writeFileSync(cofre, 'ocupado');
    assert.throws(() => vault.criptografarPasta(origem, cofre, SENHA), /já existe/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
