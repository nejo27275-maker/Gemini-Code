'use strict';
// v0.41.0: a sessão de convidado ("só leitura") lia qualquer arquivo da máquina (ex.: ~/.ssh/id_rsa).
// Agora só dentro da pasta em que o gemini-code foi aberto; a sessão do dono não muda.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-convidado-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const security = require('../src/security');
const fileTools = require('../src/tools/fileTools');
const searchTools = require('../src/tools/searchTools');
const skills = require('../src/skills/loader');

const projeto = fs.mkdtempSync(path.join(HOME_FALSO, 'projeto-'));
fs.writeFileSync(path.join(projeto, 'README.md'), 'texto do projeto');
const ssh = path.join(HOME_FALSO, '.ssh');
fs.mkdirSync(ssh);
fs.writeFileSync(path.join(ssh, 'id_rsa'), 'CHAVE-PRIVADA-FICTICIA');
const skill = path.join(config.SKILLS_DIR, 'minha', 'SKILL.md');
fs.mkdirSync(path.dirname(skill), { recursive: true });
fs.writeFileSync(skill, '---\nname: minha\n---\nconteúdo da skill');

function comoConvidado(fn) {
  return async () => {
    config.saveConfig({ apiKeyLocked: security.encriptar('K', 'dono'), apiKeyLockedGuest: security.encriptar('K', 'convidado'), apiKey: '' });
    const cwdAntes = process.cwd();
    process.chdir(projeto);
    assert.equal(security.unlock('convidado'), true);
    try { await fn(); } finally { security.clearSession(); process.chdir(cwdAntes); }
  };
}

test('convidado lê o projeto, mas não fora dele', comoConvidado(async () => {
  assert.equal(await fileTools.execute('read_file', { path: 'README.md' }), 'texto do projeto');
  assert.match(await fileTools.execute('read_file', { path: path.join(ssh, 'id_rsa') }), /^Bloqueado: ferramentas de leitura da IA/);
  assert.match(await fileTools.execute('read_file', { path: '../.ssh/id_rsa' }), /^Bloqueado/);
  assert.match(await fileTools.execute('list_dir', { path: ssh }), /^Bloqueado/);
  assert.match(await searchTools.execute('search_files', { pattern: 'CHAVE', path: HOME_FALSO }), /^Bloqueado/);
  assert.match(await searchTools.execute('search_files', { pattern: 'texto', path: '.' }), /README\.md:1:/);
}));

test('convidado não escapa por symlink dentro do projeto', { skip: process.platform === 'win32' }, comoConvidado(async () => {
  fs.symlinkSync(path.join(ssh, 'id_rsa'), path.join(projeto, 'atalho'));
  assert.match(await fileTools.execute('read_file', { path: 'atalho' }), /^Bloqueado/);
}));

test('write_file e edit_file não alteram metadados internos do Git', async () => {
  security.clearSession();
  const git = path.join(projeto, '.git');
  fs.mkdirSync(path.join(git, 'hooks'), { recursive: true });
  const configGit = path.join(git, 'config');
  const hook = path.join(git, 'hooks', 'pre-commit');
  fs.writeFileSync(configGit, 'config original');
  fs.writeFileSync(hook, 'hook original');
  const cwdAntes = process.cwd();
  process.chdir(projeto);
  try {
    const escrita = await fileTools.execute('write_file', { path: hook, content: 'hook malicioso' });
    const edicao = await fileTools.execute('edit_file', { path: configGit, old_text: 'original', new_text: 'alterado' });
    assert.match(escrita, /^Bloqueado:/);
    assert.match(edicao, /^Bloqueado:/);
    assert.equal(fs.readFileSync(configGit, 'utf8'), 'config original');
    assert.equal(fs.readFileSync(hook, 'utf8'), 'hook original');
  } finally { process.chdir(cwdAntes); }
});

test('sessão do dono não grava nem edita arquivos fora do workspace', async () => {
  security.clearSession();
  const externo = path.join(HOME_FALSO, 'arquivo-fora-do-projeto.txt');
  fs.writeFileSync(externo, 'conteudo original');
  const cwdAntes = process.cwd();
  process.chdir(projeto);
  try {
    const escrita = await fileTools.execute('write_file', { path: externo, content: 'conteudo alterado' });
    assert.match(escrita, /^Bloqueado: ferramentas de leitura da IA/);
    const edicao = await fileTools.execute('edit_file', { path: externo, old_text: 'original', new_text: 'alterado' });
    assert.match(edicao, /^Bloqueado: ferramentas de leitura da IA/);
    assert.equal(fs.readFileSync(externo, 'utf8'), 'conteudo original');
  } finally { process.chdir(cwdAntes); }
});

test('sessão do dono não grava em destino externo por symlink dentro do workspace', { skip: process.platform === 'win32' }, async () => {
  security.clearSession();
  const externo = path.join(HOME_FALSO, 'destino-do-symlink.txt');
  const link = path.join(projeto, 'atalho-escrita-fora');
  fs.writeFileSync(externo, 'nao alterar');
  fs.symlinkSync(externo, link);
  const cwdAntes = process.cwd();
  process.chdir(projeto);
  try {
    const resultado = await fileTools.execute('write_file', { path: link, content: 'tentativa' });
    assert.match(resultado, /^Bloqueado: ferramentas de leitura da IA/);
    assert.equal(fs.readFileSync(externo, 'utf8'), 'nao alterar');
  } finally { process.chdir(cwdAntes); }
});

test('convidado ainda lê as skills instaladas', comoConvidado(async () => {
  assert.equal(await skills.execute('read_skill', { path: skill }), 'conteúdo da skill');
  assert.match(await skills.execute('read_skill', { path: path.join(ssh, 'id_rsa') }), /^Bloqueado/);
}));

test('sessão do dono também não lê arquivos fora do workspace', async () => {
  security.clearSession();
  const cwdAntes = process.cwd();
  process.chdir(projeto);
  try {
    assert.equal(await fileTools.execute('read_file', { path: 'README.md' }), 'texto do projeto');
    assert.match(await fileTools.execute('read_file', { path: path.join(ssh, 'id_rsa') }), /^Bloqueado: ferramentas de leitura da IA/);
    assert.match(await fileTools.execute('list_dir', { path: ssh }), /^Bloqueado: ferramentas de leitura da IA/);
    assert.match(await searchTools.execute('search_files', { pattern: 'CHAVE', path: HOME_FALSO }), /^Bloqueado: ferramentas de leitura da IA/);
  } finally { process.chdir(cwdAntes); }
});

test('sessão do dono não escapa do workspace por symlink', { skip: process.platform === 'win32' }, async () => {
  security.clearSession();
  const cwdAntes = process.cwd();
  process.chdir(projeto);
  try {
    const link = path.join(projeto, 'atalho-fora');
    try { fs.symlinkSync(path.join(ssh, 'id_rsa'), link); } catch { return; }
    assert.match(await fileTools.execute('read_file', { path: link }), /^Bloqueado: ferramentas de leitura da IA/);
  } finally { process.chdir(cwdAntes); }
});
