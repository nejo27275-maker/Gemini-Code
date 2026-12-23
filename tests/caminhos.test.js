'use strict';
// v0.107.0: src/caminhos.js — comparar caminhos como o DISCO compara, no Windows, no Mac e no Linux. As contas de cada
// sistema rodam em qualquer máquina; os testes "de verdade" usam o disco da máquina em que a suíte está (o CI roda esta
// mesma suíte num Windows e num Mac).
const fs = require('fs');
const os = require('os');
const path = require('path');
const CASA = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-caminhos-'));
process.env.HOME = CASA;
process.env.USERPROFILE = CASA;
const DAQUI = process.cwd();
process.chdir(CASA);

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/caminhos');
const protegidos = require('../src/tools/protectedPaths');
const { HOME_DIR } = require('../src/config');

test.after(() => { process.chdir(DAQUI); fs.rmSync(CASA, { recursive: true, force: true, maxRetries: 3 }); });

/** A mesma pasta por outro nome (um link de pasta; no Windows, uma junção, que não pede administrador). */
const ligarPasta = (alvo, link) => fs.symlinkSync(alvo, link, 'junction');
/** Um link de arquivo. No Windows ele pede administrador ou o modo de desenvolvedor: devolve false quando não dá. */
function ligarArquivo(alvo, link) {
  try { fs.symlinkSync(alvo, link, 'file'); return true; } catch (e) { if (process.platform === 'win32' && e.code === 'EPERM') return false; throw e; }
}
/** O disco daqui separa "A" de "a"? */
const separaCaixa = (() => { fs.writeFileSync(path.join(CASA, 'caixa-Teste'), ''); return !fs.existsSync(path.join(CASA, 'CAIXA-TESTE')); })();

test('Windows: maiúsculas, fluxo, ponto e espaço no fim, "\\\\?\\", o disco pela rede e "/" dão a mesma forma', () => {
  const alvo = C.dobrarCaminho('C:\\Users\\Ana\\.gemini-code\\hooks.json', 'win32');
  for (const outro of [
    'c:\\users\\ANA\\.GEMINI-CODE\\HOOKS.JSON', 'C:/Users/Ana/.gemini-code/hooks.json', 'C:\\Users\\Ana\\.gemini-code\\hooks.json::$DATA',
    'C:\\Users\\Ana\\.gemini-code\\hooks.json.', 'C:\\Users\\Ana\\.gemini-code. .\\hooks.json  ', '\\\\?\\C:\\Users\\Ana\\.gemini-code\\hooks.json',
    '\\\\.\\C:\\Users\\Ana\\.gemini-code\\hooks.json', '\\\\localhost\\C$\\Users\\Ana\\.gemini-code\\hooks.json', '\\\\?\\UNC\\127.0.0.1\\c$\\Users\\Ana\\.gemini-code\\hooks.json',
  ]) assert.equal(C.dobrarCaminho(outro, 'win32'), alvo, outro);
  assert.notEqual(C.dobrarCaminho('C:\\Users\\Ana\\.gemini-code\\hooks2.json', 'win32'), alvo);
  assert.notEqual(C.dobrarCaminho('D:\\Users\\Ana\\.gemini-code\\hooks.json', 'win32'), alvo, 'outro disco é outro arquivo');
  assert.ok(C.dentroDe('c:\\PROJETO\\src\\a.js', 'C:\\Projeto', 'win32'));
  assert.ok(!C.dentroDe('C:\\Projeto-2\\a.js', 'C:\\Projeto', 'win32'), 'o começo do nome não basta');
  assert.ok(C.dentroDe('C:\\qualquer', 'C:\\', 'win32'), 'a raiz contém tudo');
  assert.deepEqual(C.partesDoCaminho('C:\\P\\.GIT::$INDEX_ALLOCATION\\Config.', 'win32'), ['p', '.git', 'config']);
});

test('Mac: maiúsculas, acento junto ou separado e os invisíveis que o disco ignora; no Linux nada muda', () => {
  assert.ok(C.mesmoCaminho('/Users/ana/Ação.txt', '/users/ANA/Ac\u0327a\u0303o.txt', 'darwin'));
  assert.equal(C.dobrarNome('.g\u200Cit', 'darwin'), '.git');
  assert.equal(C.dobrarNome('.G\uFEFFIT', 'darwin'), '.git');
  assert.ok(!C.mesmoCaminho('/a/x:y', '/a/x', 'darwin'), 'no Mac, ":" faz parte do nome');
  assert.ok(!C.mesmoCaminho('/a/X', '/a/x', 'linux'));
  assert.equal(C.dobrarNome('Nome. ', 'linux'), 'Nome. ');
  assert.ok(C.dentroDe('/a/b', '/a', 'linux') && C.dentroDe('/a', '/a', 'linux') && C.dentroDe('/x', '/', 'linux') && !C.dentroDe('/ab', '/a', 'linux'));
  // o "s" comprido (U+017F) e o sinal de Kelvin (U+212A): o disco do Windows e o do Mac os juntam ao "s" e ao "k"
  assert.equal(C.dobrarNome('\u017Fegredo\u212A', 'darwin'), 'segredok');
});

test('nome ruim no Windows: fluxo escondido, nome reservado, ponto no fim; nos outros sistemas tudo passa', () => {
  assert.match(C.nomeRuimNoWindows('src/notas.txt:oculto', 'win32'), /não pode ter :/);
  assert.match(C.nomeRuimNoWindows('C:\\p\\o que é?.md', 'win32'), /não pode ter \?/);
  for (const n of ['nul', 'CON', 'aux.txt', 'pasta/com1.log', 'LPT9']) assert.match(C.nomeRuimNoWindows(n, 'win32'), /reservado do Windows/, n);
  assert.match(C.nomeRuimNoWindows('fim.', 'win32'), /ponto nem espaço/);
  for (const n of ['C:\\p\\a.js', 'src/console.js', '..\\x\\com10.txt', './a/b.txt', '\\\\?\\C:\\p\\a.js', 'auxiliar.txt']) assert.equal(C.nomeRuimNoWindows(n, 'win32'), null, n);
  assert.equal(C.nomeRuimNoWindows('a:b?.txt', 'linux'), null);
});

test('de verdade: o arquivo protegido por outra escrita (a caixa, o fluxo, o disco pela rede) continua protegido', () => {
  fs.mkdirSync(HOME_DIR, { recursive: true });
  const hooks = path.join(HOME_DIR, 'hooks.json');
  // o caso que passava: o arquivo ainda NÃO existe, então não há número de arquivo para comparar
  fs.rmSync(hooks, { force: true });
  assert.equal(protegidos.isProtected(hooks), true);
  const outras = [];
  if (!separaCaixa) outras.push(path.join(HOME_DIR, 'HOOKS.JSON'), path.join(path.dirname(HOME_DIR), '.GEMINI-CODE', 'Hooks.Json'), path.join(HOME_DIR.toUpperCase(), 'hooks.json'));
  if (process.platform === 'win32') outras.push(`${hooks}::$DATA`, `${hooks}.`, `${hooks} `, `\\\\?\\${hooks}`, `\\\\localhost\\${hooks[0]}$${hooks.slice(2)}`, hooks.replace(/\\/g, '/'));
  for (const o of outras) assert.equal(protegidos.isProtected(o), true, `não existe ainda: ${o}`);
  fs.writeFileSync(hooks, '{}');
  for (const o of outras) assert.equal(protegidos.isProtected(o), true, `existe: ${o}`);
  assert.equal(protegidos.isProtected(path.join(HOME_DIR, 'hooks-2.json')), false);
  // e a pasta .git de um projeto
  const projeto = fs.mkdtempSync(path.join(CASA, 'projeto-'));
  fs.mkdirSync(path.join(projeto, '.git'));
  for (const n of ['.git', ...(separaCaixa ? [] : ['.GIT', '.Git']), ...(process.platform === 'win32' ? ['.git.', '.git::$INDEX_ALLOCATION'] : [])]) {
    assert.equal(protegidos.arquivoQueRodaNoGit(path.join(projeto, n, 'config')), true, n);
  }
  assert.equal(protegidos.arquivoQueRodaNoGit(path.join(projeto, '.gitignore')), false);
  // um segredo pelo nome
  assert.equal(protegidos.isSecretName('.env'), true);
  assert.equal(protegidos.isSecretName('.env.example'), false);
  if (process.platform === 'win32') for (const n of ['.env.', '.env ', '.env::$DATA', '.ENV']) assert.equal(protegidos.isSecretName(n), true, JSON.stringify(n));
});

test('de verdade: o mesmo lugar por um link de pasta — o nome mostrado, o desfazer e a regra "negar"', async () => {
  const real = fs.mkdtempSync(path.join(CASA, 'de-verdade-'));
  const atalho = path.join(CASA, `atalho-${path.basename(real)}`);
  ligarPasta(real, atalho);
  fs.mkdirSync(path.join(real, 'musicas'));
  const arquivo = path.join(atalho, 'musicas', 'a.wav');
  fs.writeFileSync(arquivo, 'x');
  assert.equal(C.paraMostrar(arquivo, real), 'musicas/a.wav', 'a pessoa está na pasta de verdade, o arquivo veio pelo atalho');
  assert.equal(C.paraMostrar(path.join(real, 'novo', 'b.wav'), atalho), 'novo/b.wav', 'ao contrário, e ainda sem existir');
  assert.equal(C.paraMostrar('musicas/a.wav', real), 'musicas/a.wav');
  assert.equal(C.paraMostrar(real, atalho), '.');
  const longe = path.join(path.parse(CASA).root, 'x', 'y.txt');
  assert.equal(C.paraMostrar(longe, real), longe, 'fora e longe: inteiro, nunca uma fila de ".."');
  assert.equal(C.paraMostrar(path.join(path.dirname(real), 'vizinho.txt'), real), '../vizinho.txt', 'fora e perto: relativo');

  const rewind = require('../src/rewind');
  rewind.definirPasta(fs.mkdtempSync(path.join(CASA, 'rewind-')));
  rewind.iniciarTurno('dois nomes', { cwd: real });
  rewind.registrar(arquivo);
  rewind.registrar(path.join(real, 'musicas', 'a.wav'));
  assert.equal(rewind.finalizarTurno().arquivos, 1, 'o mesmo arquivo conta uma vez');

  const permissoes = require('../src/permissions');
  process.chdir(real);
  try {
    const cfg = { permissoes: { negar: ['read_file(musicas/*)'] } };
    assert.ok(permissoes.negada('read_file', { path: 'musicas/a.wav' }, cfg));
    assert.ok(permissoes.negada('read_file', { path: arquivo }, cfg), 'pelo atalho a regra também vale');
    assert.ok(permissoes.negada('edit_files', { edits: [{ path: arquivo }] }, { permissoes: { negar: ['edit_file(musicas/*)'] } }));
    assert.equal(permissoes.negada('read_file', { path: 'outra/a.wav' }, cfg), null);
    if (!separaCaixa) assert.ok(permissoes.negada('read_file', { path: 'MUSICAS/A.WAV' }, cfg), 'e com outra caixa, onde é o mesmo arquivo');
    if (process.platform === 'win32') for (const p of ['musicas\\a.wav', 'musicas\\a.wav::$DATA', 'musicas\\a.wav.']) assert.ok(permissoes.negada('read_file', { path: p }, cfg), p);
  } finally { process.chdir(CASA); }
});

test('abrirSemLink: recusa o link no fim do caminho, também sem a opção do sistema (o caso do Windows)', (t) => {
  const alvo = path.join(CASA, 'alvo.txt');
  const link = path.join(CASA, 'link.txt');
  fs.writeFileSync(alvo, 'conteúdo');
  const jeitos = [undefined, { semSeguir: 0 }]; // o do sistema, e o que confere à mão
  for (const o of jeitos) {
    const fd = C.abrirSemLink(alvo, fs.constants.O_RDONLY, undefined, o);
    assert.equal(fs.readFileSync(fd, 'utf8'), 'conteúdo');
    fs.closeSync(fd);
    assert.throws(() => C.abrirSemLink(path.join(CASA, 'nao-existe'), fs.constants.O_RDONLY, undefined, o), { code: 'ENOENT' });
    const novo = path.join(CASA, `novo-${o ? 1 : 0}.txt`);
    const f2 = C.abrirSemLink(novo, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600, o);
    fs.writeSync(f2, 'novo');
    fs.closeSync(f2);
    assert.equal(fs.readFileSync(novo, 'utf8'), 'novo');
  }
  if (!ligarArquivo(alvo, link)) { t.diagnostic('sem permissão para criar um link de arquivo neste Windows'); return; }
  for (const o of jeitos) assert.throws(() => C.abrirSemLink(link, fs.constants.O_RDONLY, undefined, o), { code: 'ELOOP' });
});

test('na pasta da pessoa: o que roda sozinho no próximo login conta como fora do projeto, em cada sistema', () => {
  const r = protegidos.rodaSozinho;
  for (const p of ['AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\x.cmd', 'NTUSER.DAT', 'ntuser.dat.LOG1', 'Documents\\WindowsPowerShell\\profile.ps1',
    'Documents\\PowerShell\\Microsoft.PowerShell_profile.ps1', 'OneDrive\\Documents\\PowerShell\\profile.ps1', 'OneDrive - Escola\\Documentos\\WindowsPowerShell\\profile.ps1']) {
    assert.equal(r(p, 'win32'), true, p);
  }
  for (const p of ['Documents\\trabalho.md', 'projetos\\appdata.js', 'Desktop\\a.txt', 'Documents\\PowerShell-notas.txt']) assert.equal(r(p, 'win32'), false, p);
  assert.equal(r('Library/LaunchAgents/x.plist', 'darwin'), true);
  assert.equal(r('Biblioteca/x.txt', 'darwin'), false);
  assert.equal(r('Library/x', 'linux'), false);
});
