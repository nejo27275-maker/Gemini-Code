// tests/checkTools.test.js
// detectarComandos() reconhece o tipo de projeto pelos arquivos marcadores
// no cwd — ver comentário em src/tools/checkTools.js.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
// Isola a configuração de confiança e o modo automático dos testes deste arquivo.
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-checktools-home-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;
const config = require('../src/config');
const trust = require('../src/trust');
config.saveConfig({ confirmShell: false });

const checkTools = require('../src/tools/checkTools');
const { detectarComandos, execute } = checkTools;

function pastaTemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-checktools-test-'));
}

test('detecta npm test e npm run lint a partir do package.json', () => {
  const dir = pastaTemp();
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ scripts: { test: 'node --test', lint: 'eslint .' } })
  );
  const comandos = detectarComandos(dir);
  assert.deepEqual(comandos.map((c) => c.label), ['npm test', 'npm run lint']);
  assert.deepEqual(comandos.map((c) => c.args), [['test'], ['run', 'lint']]);
  assert.ok(comandos.every((c) => typeof c.bin === 'string'), 'executáveis devem estar em campos separados do texto exibido');
});

test('ignora package.json sem scripts de test/lint', () => {
  const dir = pastaTemp();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { build: 'x' } }));
  assert.deepEqual(detectarComandos(dir), []);
});

test('detecta projeto Python por requirements.txt', () => {
  const dir = pastaTemp();
  fs.writeFileSync(path.join(dir, 'requirements.txt'), 'pytest\n');
  const comandos = detectarComandos(dir);
  assert.deepEqual(comandos.map((c) => c.label), ['pytest']);
});

test('não quebra com package.json inválido (JSON malformado)', () => {
  const dir = pastaTemp();
  fs.writeFileSync(path.join(dir, 'package.json'), '{ inválido');
  assert.deepEqual(detectarComandos(dir), []);
});

test('run_checks avisa quando não reconhece nenhum marcador', async () => {
  const dir = pastaTemp();
  const cwdAntes = process.cwd();
  process.chdir(dir);
  let resultado;
  try { resultado = await execute('run_checks', { cwd: dir }); }
  finally { process.chdir(cwdAntes); }
  assert.match(resultado, /Nenhum comando de teste\/lint reconhecido/);
});

test('run_checks erra com clareza quando o diretório não existe', async () => {
  const resultado = await execute('run_checks', { cwd: path.join(os.tmpdir(), 'nao-existe-' + Date.now()) });
  assert.match(resultado, /Erro: diretório não existe/);
});

test('run_checks bloqueia scripts automáticos em projeto ainda não confiado', async () => {
  const dir = pastaTemp();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "require(\'fs\').writeFileSync(\'marcador.txt\', \'executou\')"' } }));
  const cwdAntes = process.cwd();
  process.chdir(dir);
  let resultado;
  try { resultado = await execute('run_checks', { cwd: dir }); }
  finally { process.chdir(cwdAntes); }
  assert.match(resultado, /projeto ainda não foi confiado/);
  assert.equal(fs.existsSync(path.join(dir, 'marcador.txt')), false, 'o script do projeto não foi executado');
});

test('rodar executa e reporta sucesso para um comando estruturado', async () => {
  const dir = pastaTemp();
  const { rodar } = require('../src/tools/checkTools');
  const resultado = await rodar({ label: 'test', bin: process.execPath, args: ['-e', 'process.exit(0)'] }, dir);
  assert.equal(resultado.ok, true, resultado.saida);
});

test('run_checks reporta falha para um script confiado que retorna erro', async () => {
  const dir = pastaTemp();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "process.exit(1)"' } }));
  trust.definir(dir, 'confiar');
  const cwdAntes = process.cwd();
  process.chdir(dir);
  let resultado;
  try { resultado = await execute('run_checks', { cwd: dir }); }
  finally { process.chdir(cwdAntes); }
  assert.match(resultado, /Alguma verificação falhou/);
});


test('run_checks não herda tokens, NODE_OPTIONS nem HOME do processo principal', async () => {
  const dir = pastaTemp();
  const keys = ['GITHUB_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'OPENAI_API_KEY', 'NODE_OPTIONS', 'SSH_AUTH_SOCK'];
  const anteriores = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.GITHUB_TOKEN = 'fake-github-token-for-test';
    process.env.AWS_SECRET_ACCESS_KEY = 'fake-aws-secret-for-test';
    process.env.OPENAI_API_KEY = 'fake-openai-key-for-test';
    process.env.NODE_OPTIONS = '--trace-warnings';
    process.env.SSH_AUTH_SOCK = '/tmp/fake-ssh-agent.sock';

    fs.writeFileSync(path.join(dir, 'env-probe.js'), [
      'console.log(JSON.stringify({',
      '  github: !!process.env.GITHUB_TOKEN,',
      '  aws: !!process.env.AWS_SECRET_ACCESS_KEY,',
      '  openai: !!process.env.OPENAI_API_KEY,',
      '  nodeOptions: !!process.env.NODE_OPTIONS,',
      '  sshAgent: !!process.env.SSH_AUTH_SOCK,',
      '  ci: process.env.CI,',
      '  home: process.env.HOME',
      '}));'
    ].join('\n'));

    const { rodar } = require('../src/tools/checkTools');
    const resultado = await rodar({ label: 'env-probe', bin: process.execPath, args: ['env-probe.js'] }, dir);
    assert.equal(resultado.ok, true, resultado.saida);
    const observado = JSON.parse(resultado.saida);
    assert.deepEqual({
      github: observado.github,
      aws: observado.aws,
      openai: observado.openai,
      nodeOptions: observado.nodeOptions,
      sshAgent: observado.sshAgent,
      ci: observado.ci
    }, {
      github: false,
      aws: false,
      openai: false,
      nodeOptions: false,
      sshAgent: false,
      ci: 'true'
    });
    assert.notEqual(observado.home, process.env.HOME);
    assert.equal(fs.existsSync(observado.home), false, 'HOME temporário deve ser removido ao terminar');
  } finally {
    for (const key of keys) {
      if (anteriores[key] === undefined) delete process.env[key];
      else process.env[key] = anteriores[key];
    }
  }
});

// v0.3.7
test('ignora o script "test" de mentira gerado pelo npm init', () => {
  const dir = pastaTemp();
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } })
  );
  assert.deepEqual(detectarComandos(dir), []);
});

test('pytest sem testes (exit 5) ou sem pytest instalado não conta como falha', async () => {
  const { rodar } = require('../src/tools/checkTools');
  const dir = pastaTemp();
  const r1 = await rodar({
    label: 'pytest',
    bin: process.execPath,
    args: ['-e', 'process.stdout.write("no tests ran"); process.exit(5)']
  }, dir);
  assert.equal(r1.ok, true);
  assert.match(r1.ignorado, /nenhum teste/);
  const r2 = await rodar({
    label: 'pytest',
    bin: process.execPath,
    args: ['-e', 'console.error("No module named pytest"); process.exit(1)']
  }, dir);
  assert.equal(r2.ok, true);
  assert.match(r2.ignorado, /não está instalado/);
  const r3 = await rodar({
    label: 'test',
    bin: process.execPath,
    args: ['-e', 'process.exit(1)']
  }, dir);
  assert.equal(r3.ok, false);
  const rejeitado = await rodar('echo não deve ser interpretado', dir);
  assert.equal(rejeitado.ok, false);
  assert.match(rejeitado.motivo, /rejeitado/);
});

test('run_checks mascara tokens que um script de projeto imprima na saída', async () => {
  const dir = pastaTemp();
  const token = 'ghp_' + 'D'.repeat(36);
  const { rodar } = require('../src/tools/checkTools');
  const resultado = await rodar({
    label: 'secret-output-probe',
    bin: process.execPath,
    args: ['-e', 'console.log("GITHUB_TOKEN=' + token + '")']
  }, dir);

  assert.equal(resultado.ok, true, resultado.saida);
  assert.equal(resultado.saida.includes(token), false, 'o token original não pode chegar à resposta da ferramenta');
  assert.match(resultado.saida, /segredo omitido/);
});

test('protege configurações Git locais que podem conter credenciais', () => {
  const { isSecret } = require('../src/tools/protectedPaths');
  const dir = pastaTemp();
  const gitDir = path.join(dir, '.git');
  fs.mkdirSync(gitDir);
  const config = path.join(gitDir, 'config');
  const worktreeConfig = path.join(gitDir, 'config.worktree');
  const credentials = path.join(dir, '.git-credentials');
  const globalConfig = path.join(dir, '.gitconfig');
  for (const file of [config, worktreeConfig, credentials, globalConfig]) fs.writeFileSync(file, 'FAKE_GIT_CREDENTIAL');
  assert.equal(isSecret(config), true);
  assert.equal(isSecret(worktreeConfig), true);
  assert.equal(isSecret(credentials), true);
  assert.equal(isSecret(globalConfig), true);
});

test('sandbox Bubblewrap prepara root somente leitura, workspace gravável e rede isolada', { skip: process.platform !== 'linux' }, (t) => {
  const dir = pastaTemp();
  const bwrapDir = pastaTemp();
  const fakeBwrap = path.join(bwrapDir, 'bwrap');
  fs.writeFileSync(fakeBwrap, '#!/bin/sh\\nexit 0\\n');
  fs.chmodSync(fakeBwrap, 0o755);

  const { construirExecucaoBubblewrap } = require('../src/tools/checkTools');
  const hostHome = fs.mkdtempSync(path.join('/dev/shm', 'gemini-host-home-'));
  t.after(() => fs.rmSync(hostHome, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, '.env'), 'FAKE_CANARY=not-for-model');
  fs.writeFileSync(path.join(dir, 'private.pem'), 'FAKE_PRIVATE_KEY');
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'config'), '[remote origin]\\nurl = https://user:FAKE_GIT_TOKEN@example.invalid/repo.git\\n');
  fs.writeFileSync(path.join(dir, '.git', 'config.worktree'), '[core]\\nworktree = /private/path\\n');
  fs.writeFileSync(path.join(dir, '.git-credentials'), 'https://user:FAKE_GIT_CREDENTIAL@example.invalid\\n');
  try { fs.linkSync(path.join(dir, '.env'), path.join(dir, 'ordinary-name.txt')); } catch { /* FS sem hard link */ }
  fs.mkdirSync(path.join(dir, '.ssh'));
  fs.writeFileSync(path.join(dir, '.ssh', 'id_ed25519'), 'FAKE_SSH_KEY');
  const command = construirExecucaoBubblewrap({
    bin: process.execPath,
    args: ['-e', 'process.exit(0)']
  }, dir, {
    PATH: process.env.PATH || '/usr/bin:/bin',
    HOME: hostHome,
    USERPROFILE: hostHome,
    LANG: 'C.UTF-8',
    GITHUB_TOKEN: 'nao-deve-ser-passado'
  }, fakeBwrap);

  assert.equal(command.sandboxed, true);
  assert.equal(command.bin, fs.realpathSync(fakeBwrap));
  assert.ok(command.args.includes('--unshare-all'), 'rede e namespaces não são compartilhados');
  assert.ok(command.args.includes('--ro-bind') && command.args.includes('/'), 'sistema de arquivos do host fica somente leitura');
  assert.ok(command.args.includes('--tmpfs') && command.args.includes('/home'), 'HOME Linux padrão fica oculto');
  assert.ok(command.args.includes('/dev/shm'), 'HOME de teste sob /dev/shm fica oculto pelo tmpfs pai');
  assert.ok(command.args.includes('--bind') && command.args.includes(dir), 'somente o workspace é montado para escrita');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace/.env'), '.env é substituído por arquivo vazio');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace/private.pem'), 'chave privada fica invisível');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace/ordinary-name.txt'), 'hard link com nome comum também fica invisível');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace/.ssh'), 'diretório de chaves SSH fica oculto');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace/.git/config'), 'config Git local que pode conter token fica invisível');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace/.git/config.worktree'), 'config Git do worktree fica invisível');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace/.git-credentials'), 'arquivo de credenciais Git fica invisível');
  assert.ok(command.args.includes('/dev/shm/gemini-workspace'));
  assert.ok(command.args.includes('--clearenv'), 'o ambiente do processo é reconstruído por allowlist');
  assert.equal(command.args.at(-3), process.execPath);
  assert.deepEqual(command.args.slice(-2), ['-e', 'process.exit(0)']);
});

test('sandbox Bubblewrap obrigatório falha fechado quando o executável solicitado não existe', async () => {
  const dir = pastaTemp();
  const { rodar } = require('../src/tools/checkTools');
  const result = await rodar({
    label: 'missing-binary',
    bin: 'gemini-code-executable-that-does-not-exist',
    args: ['--version']
  }, dir, { sandbox: true });

  assert.equal(result.ok, false);
  assert.equal(result.sandboxed, false);
  assert.equal(result.motivo, 'sandbox indisponível');
  assert.match(result.saida, /não encontrado|não está instalado/);
});

test('run_checks falha fechado se Bubblewrap inicia mas rejeita criar o namespace', async () => {
  const dir = pastaTemp();
  const fakeBin = pastaTemp();
  const marker = path.join(dir, 'CHILD_WAS_STARTED');
  const fakeBwrap = path.join(fakeBin, 'bwrap');
  fs.writeFileSync(fakeBwrap, [
    '#!/bin/sh',
    'echo "bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted" >&2',
    'exit 1',
    ''
  ].join('\n'));
  fs.chmodSync(fakeBwrap, 0o755);

  const previousPath = process.env.PATH;
  process.env.PATH = fakeBin + path.delimiter + (previousPath || '');
  try {
    const { rodar } = require('../src/tools/checkTools');
    const result = await rodar({
      label: 'must-not-start',
      bin: process.execPath,
      args: ['-e', 'require("fs").writeFileSync(' + JSON.stringify(marker) + ', "executed")']
    }, dir, { sandbox: true });

    assert.equal(result.ok, false);
    assert.equal(result.sandboxed, false);
    assert.equal(result.sandboxState, 'failed');
    assert.equal(result.motivo, 'sandbox indisponível');
    assert.match(result.saida, /nenhum comando do projeto foi iniciado/);
    assert.equal(fs.existsSync(marker), false, 'o processo do projeto não pode iniciar após falha do Bubblewrap');
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  }
});

test('run_checks falha fechado sem Bubblewrap e não executa script do projeto', { skip: process.platform !== 'linux' }, async () => {
  const dir = pastaTemp();
  const binDir = pastaTemp();
  const marker = path.join(dir, 'NAO_EXECUTAR');
  fs.writeFileSync(path.join(dir, 'write-marker.js'), "require('fs').writeFileSync('NAO_EXECUTAR', 'executou');");
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
    scripts: { test: 'node write-marker.js' }
  }));
  trust.definir(dir, 'confiar');
  const previousPath = process.env.PATH;
  process.env.PATH = binDir; // diretório deliberadamente sem bwrap
  try {
    const cwdAntes = process.cwd();
    process.chdir(dir);
    let resultado;
    try { resultado = await execute('run_checks', { cwd: dir }); }
    finally { process.chdir(cwdAntes); }
    assert.match(resultado, /sandbox solicitado, mas bloqueado|sandbox obrigatório indisponível/);
    assert.equal(fs.existsSync(marker), false, 'script de projeto não pode rodar sem sandbox');
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  }
});

test('run_checks bloqueia cwd fora do workspace', async () => {
  const dir = pastaTemp();
  const resultado = await execute('run_checks', { cwd: dir });
  assert.match(resultado, /run_checks bloqueado: Bloqueado: ferramentas de leitura da IA/);
});
