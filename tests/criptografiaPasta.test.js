'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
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


test('snapshot GCCRYPT inclui exatamente os arquivos commitados no HEAD do branch', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gccrypt-git-'));
  const repo = path.join(base, 'repo');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
  try {
    // v0.93.0: sem "init -b" (só existe a partir do Git 2.28) e sem a assinatura de commit do Git desta máquina (um
    // gpg que não responde falhava o commit): o teste roda igual em qualquer Git
    git('init', '-q');
    git('symbolic-ref', 'HEAD', 'refs/heads/branch-protegido');
    git('config', 'user.name', 'GCCRYPT Tests');
    git('config', 'user.email', 'gccrypt-tests@example.invalid');
    git('config', 'commit.gpgsign', 'false');
    fs.writeFileSync(path.join(repo, 'README.md'), 'Conteúdo privado do branch');
    fs.writeFileSync(path.join(repo, 'src', 'app.js'), 'module.exports = 42;\n');
    fs.writeFileSync(path.join(repo, 'script.sh'), '#!/bin/sh\necho protegido\n');
    if (process.platform !== 'win32') fs.chmodSync(path.join(repo, 'script.sh'), 0o755);
    git('add', '--all');
    git('commit', '-q', '-m', 'snapshot fixture');
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(repo, 'nao-rastreado.txt'), 'não deve entrar no snapshot');

    const arquivoCofre = path.join(base, 'branch.gccbranchvault');
    const criado = vault.criptografarBranch(repo, arquivoCofre, SENHA);
    assert.equal(criado.branch, 'branch-protegido');
    assert.equal(criado.commit, commit);
    assert.equal(criado.arquivos, 3);
    const bytesCofre = fs.readFileSync(arquivoCofre);
    assert.equal(bytesCofre.includes(Buffer.from('README.md')), false);
    assert.equal(bytesCofre.includes(Buffer.from('Conteúdo privado do branch')), false);

    const destino = path.join(base, 'branch-restaurado');
    const recuperado = vault.decifrarPasta(arquivoCofre, destino, SENHA);
    assert.equal(recuperado.arquivos, 3);
    assert.equal(fs.readFileSync(path.join(destino, 'README.md'), 'utf8'), 'Conteúdo privado do branch');
    assert.equal(fs.readFileSync(path.join(destino, 'src', 'app.js'), 'utf8'), 'module.exports = 42;\n');
    assert.equal(fs.existsSync(path.join(destino, 'nao-rastreado.txt')), false);
    if (process.platform !== 'win32') {
      assert.notEqual(fs.statSync(path.join(destino, 'script.sh')).mode & 0o111, 0);
    }
    // com o HEAD solto: o cofre sai igual, com "(detached HEAD)" no lugar do nome do branch
    git('checkout', '-q', '--detach');
    const solto = vault.criptografarBranch(repo, path.join(base, 'solto.gccbranchvault'), SENHA);
    assert.equal(solto.branch, '(detached HEAD)');
    assert.equal(solto.commit, commit);
    assert.equal(solto.arquivos, 3);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
