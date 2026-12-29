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
const { detectarComandos, execute, projetoDe } = checkTools;
const prompt = require('../src/ui/prompt');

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

// v0.112.0: mais tipos de projeto. Os comandos são listas fixas; nada do projeto entra neles.
test('reconhece os testes de cada linguagem pelos arquivos do projeto', () => {
  const projeto = (arquivos) => {
    const dir = pastaTemp();
    for (const [nome, texto] of Object.entries(arquivos)) { fs.mkdirSync(path.dirname(path.join(dir, nome)), { recursive: true }); fs.writeFileSync(path.join(dir, nome), texto); }
    return detectarComandos(dir).map((c) => { assert.ok(c.args.every((a) => typeof a === 'string') && !/[;&|`$]/.test(c.cmd), c.cmd); return c.label; });
  };
  const unittest = 'import unittest\nclass T(unittest.TestCase):\n    pass\n';
  const casos = [
    [{ 'package.json': '{"scripts":{"test":"vitest run","typecheck":"tsc --noEmit"}}' }, ['npm test', 'npm run typecheck']],
    [{ 'package.json': '{}', 'test/a.test.js': "const test = require('node:test');" }, ['node --test']],
    [{ 'a.test.mjs': "import test from 'node:test';" }, ['node --test']],
    [{ 'package.json': '{}', 'test/a.test.js': "test('do jest', () => {});" }, []],
    [{ 'test_conta.py': unittest }, ['unittest']],
    [{ 'pyproject.toml': '', 'tests/test_conta.py': unittest }, ['unittest']],
    [{ 'pyproject.toml': '', 'tests/test_conta.py': 'def test_a():\n    assert 1\n' }, ['pytest']],
    [{ 'tests/test_a.py': unittest, 'tests/test_b.py': 'import pytest\n' }, ['pytest']],
    [{ 'conta.py': 'x = 1\n' }, []],
    [{ 'Cargo.toml': '' }, ['cargo test']], [{ 'go.mod': 'module x\n' }, ['go test']],
    [{ 'pom.xml': '<project/>' }, ['mvn test']], [{ 'build.gradle.kts': '' }, ['gradle test']],
    [{ 'Loja.sln': '' }, ['dotnet test']], [{ 'Loja.csproj': '' }, ['dotnet test']], [{ 'deno.json': '{}' }, ['deno test']],
    [{ 'composer.json': '{"scripts":{"test":"phpunit"}}' }, ['composer test']], [{ 'composer.json': '{"scripts":[]}' }, []],
    [{ Gemfile: '', 'spec/a_spec.rb': '' }, ['rspec']], [{ Gemfile: '' }, []],
    [{ 'pubspec.yaml': 'name: x\ndependencies:\n  flutter:\n    sdk: flutter\n', 'test/a_test.dart': '' }, ['flutter test']],
    [{ 'pubspec.yaml': 'name: x\n', 'test/a_test.dart': '' }, ['dart test']],
    [{ 'Package.swift': '' }, ['swift test']], [{ 'mix.exs': '' }, ['mix test']],
    [{ Makefile: 'build:\n\ttrue\ntest: build\n\ttrue\n' }, ['make test']], [{ 'package.json': '{"scripts":"x"}' }, []],
  ];
  for (const [arquivos, esperado] of casos) assert.deepEqual(projeto(arquivos), esperado, JSON.stringify(arquivos));
});

test('unittest na pasta tests roda de verdade; um programa que falta não vira erro do código', async () => {
  const dir = pastaTemp();
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'conta.py'), 'def soma(a, b):\n    return a - b\n');
  fs.writeFileSync(path.join(dir, 'tests', 'test_conta.py'), 'import unittest\nfrom conta import soma\n\nclass T(unittest.TestCase):\n    def test_soma(self):\n        self.assertEqual(soma(2, 3), 5)\n');
  const { rodar } = checkTools;
  const [comando] = detectarComandos(dir);
  const falhou = await rodar(comando, dir);
  assert.equal(falhou.ok, false);
  assert.match(falhou.saida, /-1 != 5/);
  fs.writeFileSync(path.join(dir, 'conta.py'), 'def soma(a, b):\n    return a + b\n');
  fs.rmSync(path.join(dir, '__pycache__'), { recursive: true, force: true });
  assert.equal((await rodar(comando, dir)).ok, true);

  // sem o programa: "ignorado", e nunca "tudo passou"
  const semGo = pastaTemp(); fs.writeFileSync(path.join(semGo, 'mix.exs'), '');
  trust.definir(semGo, 'confiar'); // (no Windows e no Mac não há sandbox: sem ninguém aprovando, só um projeto confiado roda)
  const caminho = process.env.PATH; const ask = prompt.ask;
  process.env.PATH = pastaTemp(); prompt.ask = async () => 's'; checkTools.sessao.confirmado = false;
  let saida;
  try { saida = await execute('run_checks', { cwd: semGo }); } finally { process.env.PATH = caminho; prompt.ask = ask; checkTools.sessao.confirmado = false; }
  assert.match(saida, /^Nenhuma verificação rodou .*: não diga que os testes passaram\./);
  assert.match(saida, /mix test \(ignorado: o programa "mix" não está instalado neste aparelho\)/);
});

test('o ambiente dos testes acha a linguagem instalada na pasta da pessoa, nunca as pastas com senha', () => {
  const { criarAmbienteDeTeste } = checkTools;
  const casa = require('../src/config').pastaDoUsuario();
  for (const p of ['.rustup', 'go/pkg/mod', '.cargo', '.gradle', '.m2']) fs.mkdirSync(path.join(casa, p), { recursive: true });
  const { env, cleanup } = criarAmbienteDeTeste({ PATH: '/usr/bin', RBENV_ROOT: '/opt/rbenv', PYENV_ROOT: 'relativo', JAVA_HOME: '/opt/java', CARGO_HOME: path.join(casa, '.cargo'), GRADLE_USER_HOME: '/x' });
  cleanup();
  assert.equal(env.RUSTUP_HOME, path.join(casa, '.rustup'));
  assert.equal(env.GOMODCACHE, path.join(casa, 'go/pkg/mod'));
  assert.equal(env.RBENV_ROOT, '/opt/rbenv');
  assert.equal(env.JAVA_HOME, '/opt/java');
  for (const nome of ['PYENV_ROOT', 'CARGO_HOME', 'GRADLE_USER_HOME', 'GOCACHE']) assert.equal(env[nome], undefined, nome);
  assert.ok(!Object.values(env).some((v) => /\.cargo|\.gradle|\.m2/.test(v)));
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

test('a pasta do projeto: a mais próxima com testes, sem sair da pasta em que a pessoa está (v0.112.0)', () => {
  const raiz = path.resolve('/p'); const app = path.join(raiz, 'app');
  const acha = (pasta, com, de = raiz) => projetoDe(pasta, de, (p) => (com.includes(p) ? [{}] : []));
  assert.equal(acha(path.join(app, 'src', 'x'), [app, raiz]), app);
  assert.equal(acha('app/src', [raiz]), raiz, 'um caminho relativo é a partir da raiz');
  assert.equal(acha(raiz, []), null);
  assert.equal(acha(app, [path.resolve('/')]), null, 'nunca acima da raiz');
  assert.equal(acha(path.resolve('/fora/src'), [path.resolve('/fora')]), null, 'fora da raiz, só a própria pasta');
  assert.equal(acha(path.resolve('/fora'), [path.resolve('/fora')]), path.resolve('/fora'));
  assert.equal(acha(path.resolve('/projeto2/src'), [path.resolve('/projeto2')], path.resolve('/projeto')), null, 'um nome que só começa igual é outra pasta');
});

test('run_checks numa subpasta sem testes roda os do projeto dela e diz isso; a confiança é a da pasta que roda (v0.112.0)', async () => {
  const dir = fs.realpathSync(pastaTemp()); const cwdAntes = process.cwd();
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "require(\'fs\').writeFileSync(\'marcador.txt\', process.cwd())"' } }));
  process.chdir(dir);
  try {
    trust.definir(dir, 'negar');
    assert.match(await execute('run_checks', { cwd: 'src' }), /marcado como não confiável/);
    assert.equal(fs.existsSync(path.join(dir, 'marcador.txt')), false);
    trust.definir(dir, 'confiar');
    const r = await execute('run_checks', { cwd: 'src' });
    assert.ok(r.startsWith(`Todas as verificações passaram. (Em "src" não há testes: rodei os do projeto, em ${dir}.)`), r);
    assert.equal(fs.readFileSync(path.join(dir, 'marcador.txt'), 'utf8'), dir);
    assert.ok((await execute('run_checks', {})).startsWith('Todas as verificações passaram.\n'), 'na própria pasta, sem o aviso');
  } finally { process.chdir(cwdAntes); }
});

test('run_checks erra com clareza quando o diretório não existe', async () => {
  const resultado = await execute('run_checks', { cwd: path.join(os.tmpdir(), 'nao-existe-' + Date.now()) });
  assert.match(resultado, /Erro: diretório não existe/);
});

// v0.84.0: sem ninguém aprovando (confirmShell desligado) e sem sandbox (o Termux), só projeto confiado roda; com a
// sandbox, roda isolado (tests/sandbox.test.js). Um projeto negado não roda nunca.
async function semSandbox(fn) {
  const sandbox = require('../src/sandbox');
  const original = sandbox.verificar;
  sandbox.verificar = async () => ({ ok: false, motivo: 'sem sandbox neste teste' });
  try { return await fn(); } finally { sandbox.verificar = original; }
}

test('run_checks bloqueia scripts automáticos em projeto ainda não confiado (sem ninguém aprovando e sem sandbox)', async () => {
  const dir = pastaTemp();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "require(\'fs\').writeFileSync(\'marcador.txt\', \'executou\')"' } }));
  const cwdAntes = process.cwd();
  process.chdir(dir);
  let resultado;
  try { resultado = await semSandbox(() => execute('run_checks', { cwd: dir })); }
  finally { process.chdir(cwdAntes); }
  assert.match(resultado, /projeto ainda não foi confiado/);
  assert.equal(fs.existsSync(path.join(dir, 'marcador.txt')), false, 'o script do projeto não foi executado');
  trust.definir(dir, 'negar');
  process.chdir(dir);
  try { resultado = await execute('run_checks', { cwd: dir }); }
  finally { process.chdir(cwdAntes); }
  assert.match(resultado, /marcado como não confiável/);
  assert.equal(fs.existsSync(path.join(dir, 'marcador.txt')), false);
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

test('sandbox prepara root somente leitura, workspace gravável e rede isolada, sem os .env e as chaves', { skip: process.platform !== 'linux' }, () => {
  // v0.84.0: a sandbox é a do src/sandbox.js (a mesma do run_shell); o ramo tinha outra, com as mesmas garantias
  const sandbox = require('../src/sandbox');
  const dir = fs.realpathSync(pastaTemp());
  fs.writeFileSync(path.join(dir, '.env'), 'FAKE_CANARY=not-for-model');
  fs.writeFileSync(path.join(dir, '.env.example'), 'FAKE_CANARY=');
  fs.writeFileSync(path.join(dir, 'private.pem'), 'FAKE_PRIVATE_KEY');
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'config'), '[remote origin]\nurl = https://user:FAKE_GIT_TOKEN@example.invalid/repo.git\n');
  fs.writeFileSync(path.join(dir, '.git', 'config.worktree'), '[core]\nworktree = /private/path\n');
  fs.writeFileSync(path.join(dir, '.git-credentials'), 'https://user:FAKE_GIT_CREDENTIAL@example.invalid\n');
  let hardLink = false;
  try { fs.linkSync(path.join(dir, '.env'), path.join(dir, 'ordinary-name.txt')); hardLink = true; } catch { /* FS sem hard link */ }
  fs.mkdirSync(path.join(dir, '.ssh'));
  fs.writeFileSync(path.join(dir, '.ssh', 'id_ed25519'), 'FAKE_SSH_KEY');
  fs.mkdirSync(path.join(dir, '.env-venv', 'bin'), { recursive: true }); // uma pasta ".env..." é o venv do Python
  const prep = sandbox.montar('true', {
    info: { arquivo: '/usr/bin/bwrap', disableUserns: true }, cfg: {}, cwd: dir, projeto: dir, home: HOME_FALSO,
    env: { PATH: process.env.PATH || '/usr/bin:/bin', HOME: HOME_FALSO, LANG: 'C.UTF-8', GITHUB_TOKEN: 'falso-nao-deve-ser-passado' },
  });
  const a = prep.args;
  const vazio = (alvo) => a.some((x, i) => x === alvo && a[i - 1] === '/dev/null' && a[i - 2] === '--ro-bind');
  const pastaVazia = (alvo) => a.some((x, i) => x === alvo && a[i - 1] === '--tmpfs');
  assert.ok(a.includes('--unshare-all'), 'rede e namespaces não são compartilhados');
  assert.ok(a.some((x, i) => x === '/' && a[i - 1] === '/' && a[i - 2] === '--ro-bind'), 'sistema de arquivos do host fica somente leitura');
  assert.ok(a.some((x, i) => x === dir && a[i - 1] === dir && a[i - 2] === '--bind'), 'o projeto é montado para escrita');
  assert.ok(vazio(path.join(dir, '.env')), '.env é substituído por arquivo vazio');
  assert.ok(!vazio(path.join(dir, '.env.example')), 'o .env de exemplo continua visível (só tem os nomes)');
  assert.ok(vazio(path.join(dir, 'private.pem')), 'chave privada fica invisível');
  if (hardLink) assert.ok(vazio(path.join(dir, 'ordinary-name.txt')), 'hard link com nome comum também fica invisível');
  assert.ok(pastaVazia(path.join(dir, '.ssh')), 'pasta de chaves SSH fica oculta');
  assert.ok(!pastaVazia(path.join(dir, '.env-venv')), 'a pasta do venv não é escondida');
  assert.ok(vazio(path.join(dir, '.git', 'config')), 'config Git local que pode conter token fica invisível');
  assert.ok(vazio(path.join(dir, '.git', 'config.worktree')), 'config Git do worktree fica invisível');
  assert.ok(vazio(path.join(dir, '.git-credentials')), 'arquivo de credenciais Git fica invisível');
  assert.equal(prep.env.GITHUB_TOKEN, undefined, 'o token do ambiente não entra');
  assert.deepEqual(a.slice(-3), ['/bin/sh', '-c', 'true']);
});

test('sandbox Bubblewrap obrigatório falha fechado quando o executável solicitado não existe', async () => {
  const dir = pastaTemp();
  const { rodar } = require('../src/tools/checkTools');
  const result = await rodar({
    label: 'missing-binary',
    bin: 'gemini-code-executable-that-does-not-exist',
    args: ['--version']
  }, dir);

  assert.equal(result.ok, false);
  assert.equal(result.sandboxed, false);
  assert.equal(result.motivo, 'programa não encontrado');
  assert.match(result.saida, /não encontrado|não está instalado/);
});

test('run_checks falha fechado se Bubblewrap inicia mas rejeita criar o namespace', async () => {
  const dir = pastaTemp();
  const fakeBin = pastaTemp();
  const marker = path.join(dir, 'CHILD_WAS_STARTED');
  // v0.84.0: a verificação da sandbox (src/sandbox.js) roda o bwrap de verdade antes; aqui ela responde como quando o
  // bwrap não consegue criar o namespace
  assert.ok(fakeBin);
  const previousPath = process.env.PATH;
  try {
    const { rodar } = require('../src/tools/checkTools');
    const result = await rodar({
      label: 'must-not-start',
      bin: process.execPath,
      args: ['-e', 'require("fs").writeFileSync(' + JSON.stringify(marker) + ', "executed")']
    }, dir, { sandbox: true, verificarSandbox: async () => ({ ok: false, motivo: 'o bwrap não conseguiu isolar um comando aqui: bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted' }) });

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
  assert.ok(binDir);
  // v0.84.0: com a sandbox no modo "sempre" e sem ela funcionando aqui, nada roda (o padrão "auto" pergunta)
  config.saveConfig({ confirmShell: false, shellSandbox: 'sempre' });
  try {
    const cwdAntes = process.cwd();
    process.chdir(dir);
    let resultado;
    try { resultado = await semSandbox(() => execute('run_checks', { cwd: dir })); }
    finally { process.chdir(cwdAntes); }
    assert.match(resultado, /a sandbox está no modo "sempre", mas não funciona aqui/);
    assert.equal(fs.existsSync(marker), false, 'script de projeto não pode rodar sem sandbox');
  } finally {
    config.saveConfig({ confirmShell: false, shellSandbox: 'auto' });
  }
});

test('run_checks do convidado bloqueia cwd fora do projeto', async () => {
  // v0.84.0: só o convidado fica preso ao projeto (o dono escolhe a pasta)
  const security = require('../src/security');
  const dir = pastaTemp();
  const projeto = pastaTemp();
  const cwdAntes = process.cwd();
  config.saveConfig({ apiKeyLocked: security.encriptar('K', 'dono'), apiKeyLockedGuest: security.encriptar('K', 'convidado'), apiKey: '' });
  process.chdir(projeto);
  try {
    assert.equal(security.unlock('convidado'), true);
    const resultado = await execute('run_checks', { cwd: dir });
    assert.match(resultado, /^run_checks bloqueado: Bloqueado: a sessão de convidado só lê arquivos dentro do projeto/);
  } finally {
    security.clearSession();
    process.chdir(cwdAntes);
    config.saveConfig({ apiKeyLocked: undefined, apiKeyLockedGuest: undefined });
  }
});

test('run_checks com sandbox: true só roda isolado; sem a sandbox, não roda (v0.84.0)', async () => {
  const dir = pastaTemp();
  fs.writeFileSync(path.join(dir, 'write-marker.js'), "require('fs').writeFileSync('NAO_EXECUTAR', 'executou');");
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node write-marker.js' } }));
  trust.definir(dir, 'confiar');
  const cwdAntes = process.cwd();
  process.chdir(dir);
  let resultado;
  try { resultado = await semSandbox(() => execute('run_checks', { cwd: dir, sandbox: true })); }
  finally { process.chdir(cwdAntes); }
  assert.match(resultado, /^run_checks bloqueado: o pedido foi só na sandbox, mas ela não funciona aqui/);
  assert.equal(fs.existsSync(path.join(dir, 'NAO_EXECUTAR')), false, 'nada do projeto rodou');
  assert.match(await execute('run_checks', { cwd: dir, sandbox: 'sim' }), /"sandbox" precisa ser true ou false/);
});
