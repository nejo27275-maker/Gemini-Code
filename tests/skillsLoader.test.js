'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  listSkills,
  readSkill,
  execute,
  MAX_SKILL_FILE_BYTES,
} = require('../src/skills/loader');

test('loader aceita skills regulares e rejeita symlink e manifesto acima do limite', (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-skills-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-skill-outside-'));

  try {
    const boa = path.join(raiz, 'safe-skill-fixture');
    fs.mkdirSync(boa);
    const boaFile = path.join(boa, 'SKILL.md');
    fs.writeFileSync(boaFile, [
      '---',
      'name: safe-skill-fixture',
      'description: Skill de teste segura',
      '---',
      '',
      'Conteúdo permitido.',
    ].join('\n'));

    const grande = path.join(raiz, 'oversized-skill-fixture');
    fs.mkdirSync(grande);
    fs.writeFileSync(path.join(grande, 'SKILL.md'), [
      '---',
      'name: oversized-skill-fixture',
      'description: Não deve ser lida',
      '---',
      '',
      'x'.repeat(MAX_SKILL_FILE_BYTES + 1),
    ].join('\n'));

    const alvoExterno = path.join(outside, 'SKILL.md');
    fs.writeFileSync(alvoExterno, [
      '---',
      'name: linked-secret-skill',
      'description: Esta descrição nunca deve entrar no prompt',
      '---',
      '',
      'Conteúdo externo.',
    ].join('\n'));

    const pastaLink = path.join(raiz, 'symlink-skill-fixture');
    fs.mkdirSync(pastaLink);
    const arquivoLink = path.join(pastaLink, 'SKILL.md');
    try {
      fs.symlinkSync(alvoExterno, arquivoLink);
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) {
        t.skip('O ambiente não permite criar symlinks para este teste.');
        return;
      }
      throw error;
    }

    const pastaHardLink = path.join(raiz, 'hardlink-skill-fixture');
    fs.mkdirSync(pastaHardLink);
    const arquivoHardLink = path.join(pastaHardLink, 'SKILL.md');
    let hardLinkCriado = false;
    try {
      fs.linkSync(alvoExterno, arquivoHardLink);
      hardLinkCriado = true;
    } catch (error) {
      if (!['EPERM', 'EACCES', 'ENOTSUP', 'EXDEV'].includes(error.code)) throw error;
      t.diagnostic('O sistema de arquivos não permite hard links neste ambiente.');
    }

    const skills = listSkills([raiz]);
    assert.ok(skills.some((item) => item.name === 'safe-skill-fixture'));
    assert.ok(!skills.some((item) => item.name === 'oversized-skill-fixture'));
    assert.ok(!skills.some((item) => item.name === 'linked-secret-skill'));
    assert.ok(!skills.some((item) => item.name === 'hardlink-skill-fixture'));

    assert.equal(readSkill(boaFile), 'Conteúdo permitido.');
    assert.throws(
      () => readSkill(arquivoLink),
      /não pôde ser lida/
    );
    if (hardLinkCriado) {
      assert.throws(
        () => readSkill(arquivoHardLink),
        /não pôde ser lida/
      );
    }
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('listSkills ignora diretórios-raiz simbólicos', (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-skills-root-'));
  const linkRaiz = path.join(os.tmpdir(), 'gemini-code-skills-root-link-' + process.pid);
  try {
    const skillDir = path.join(raiz, 'safe-skill-fixture');
    fs.mkdirSync(skillDir);
    fs.writeFileSync(path.join(skillDir, 'SKILL.md'), [
      '---',
      'name: root-link-skill',
      'description: Não deve ser descoberta via diretório linkado',
      '---',
      '',
      'Conteúdo.',
    ].join('\n'));

    try {
      fs.symlinkSync(raiz, linkRaiz, 'dir');
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) {
        t.skip('O ambiente não permite criar symlinks para este teste.');
        return;
      }
      throw error;
    }

    assert.ok(!listSkills([linkRaiz]).some((item) => item.name === 'root-link-skill'));
  } finally {
    try { fs.unlinkSync(linkRaiz); } catch { /* link não criado */ }
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});


test('read_skill só lê skills descobertas em pastas permitidas', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-arbitrary-skill-'));
  try {
    const arbitrary = path.join(tmp, 'SKILL.md');
    fs.writeFileSync(arbitrary, [
      '---',
      'name: arbitrary-file',
      'description: Não é uma skill instalada',
      '---',
      '',
      'Conteúdo fora de uma pasta de skills.',
    ].join('\n'));

    const denied = await execute('read_skill', { path: arbitrary });
    assert.match(denied, /Bloqueado: (read_skill só pode ler SKILL\\.md descoberta|ferramentas de leitura da IA só acessam)/);

    const projectSkills = path.resolve(__dirname, '..', 'skills');
    const cyberDefense = listSkills([projectSkills]).find((item) => item.name === 'cyber-defense');
    assert.ok(cyberDefense);
    const allowed = await execute('read_skill', { path: cyberDefense.path });
    assert.match(allowed, /hardening/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
