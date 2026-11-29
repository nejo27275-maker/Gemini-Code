// src/tools/checkTools.js
// Item 1 do roadmap "top 1" (set/2026): antes o agente editava arquivos e
// parava por ali — se a mudança quebrasse um teste ou o lint, só o usuário
// ia descobrir depois, rodando manualmente. `run_checks` dá ao modelo uma
// ferramenta pra rodar os testes/lint do PRÓPRIO projeto que ele está
// editando (detectado pelo cwd, não o do gemini-code) logo depois de mexer
// em código, e o system prompt (ver agent.js) instrui o modelo a chamar
// isso e tentar corrigir sozinho antes de dar a tarefa por concluída.
//
// Detecção deliberadamente simples (só olha arquivos marcadores no cwd) —
// não tenta adivinhar frameworks exóticos. Sem marcador conhecido, devolve
// uma mensagem dizendo isso, em vez de inventar um comando.
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { loadConfig } = require('../config');
const { ask } = require('../ui/prompt');
const { paraExibir } = require('../ui/textoSeguro');
const { mascararSegredos } = require('../securityScan');

const TIMEOUT_MS = 120000;
const MAX_BUFFER = 1024 * 1024 * 10;

// Scripts de teste pertencem ao projeto e podem ser arbitrários. Mesmo após
// confiança/aprovação, não devem herdar tokens do processo do Gemini Code.
// HOME temporário também evita ler credenciais/configurações do usuário via
// ~/.npmrc, ~/.gitconfig e arquivos equivalentes.
const VARIAVEIS_TESTE_PERMITIDAS = [
  'PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT',
  'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM'
];

function localizarExecutavel(nome, searchPath = process.env.PATH || '') {
  if (typeof nome !== 'string' || !nome) return null;
  const candidates = path.isAbsolute(nome)
    ? [nome]
    : searchPath.split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, nome));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) {
        fs.accessSync(candidate, fs.constants.X_OK);
        return fs.realpathSync(candidate);
      }
    } catch { /* tenta o próximo diretório */ }
  }
  return null;
}

function dentroDe(caminho, raiz) {
  const relative = path.relative(raiz, caminho);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

const MAX_ENTRADAS_SEGURAS_WORKSPACE = 20000;
const IGNORAR_SCAN_SEGREDOS = new Set(['node_modules', '.git', '.cache', 'dist', 'build', 'coverage']);
const ARQUIVOS_CONFIG_GIT_SENSIVEIS = ['config', 'config.worktree'];

/**
 * Descobre arquivos com nomes sensíveis no workspace para ocultá-los do processo isolado.
 * Também mascara hard links para esses arquivos. Symlinks não são seguidos.
 */
function coletarCaminhosSensíveisWorkspace(root) {
  const { isSecretName } = require('./protectedPaths');
  const pendentes = [root];
  const arquivos = [];
  const diretorios = [];
  const inodesSensíveis = new Set();
  let visitadas = 0;

  while (pendentes.length) {
    const dir = pendentes.pop();
    let entradas;
    try { entradas = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (error) {
      if (error && error.code === 'ENOENT') continue;
      throw new Error('não foi possível verificar todos os arquivos do workspace; execução bloqueada.');
    }
    for (const entrada of entradas) {
      if (++visitadas > MAX_ENTRADAS_SEGURAS_WORKSPACE) {
        throw new Error('workspace grande demais para inventário seguro de arquivos sensíveis; execução bloqueada.');
      }
      const absoluto = path.join(dir, entrada.name);
      let stat;
      try { stat = fs.lstatSync(absoluto); }
      catch (error) {
        if (error && error.code === 'ENOENT') continue;
        throw new Error('não foi possível verificar um arquivo do workspace; execução bloqueada.');
      }
      const relativo = path.relative(root, absoluto);
      if (stat.isSymbolicLink()) {
        let alvoReal = '';
        try { alvoReal = fs.realpathSync(absoluto); } catch { /* link quebrado: ainda ocultamos pelo nome */ }
        if (isSecretName(entrada.name) || (alvoReal && isSecretName(path.basename(alvoReal)))) {
          arquivos.push({ relativo, stat: null, sensivel: true });
        }
        continue;
      }
      if (stat.isDirectory()) {
        // Não percorremos o histórico de objetos do Git, que pode ser enorme.
        // Mas config/config.worktree podem guardar tokens em URLs e credenciais.
        if (entrada.name === '.git') {
          for (const nomeConfig of ARQUIVOS_CONFIG_GIT_SENSIVEIS) {
            const caminhoConfig = path.join(absoluto, nomeConfig);
            try {
              const configStat = fs.lstatSync(caminhoConfig);
              if (configStat.isFile() || configStat.isSymbolicLink()) {
                arquivos.push({
                  relativo: path.relative(root, caminhoConfig),
                  stat: configStat.isFile() ? configStat : null,
                  sensivel: true
                });
              }
            } catch (error) {
              if (!error || error.code !== 'ENOENT') {
                throw new Error('não foi possível verificar a configuração local do Git; execução bloqueada.');
              }
            }
          }
          continue;
        }
        if (isSecretName(entrada.name)) {
          diretorios.push(relativo);
          continue;
        }
        if (!IGNORAR_SCAN_SEGREDOS.has(entrada.name)) pendentes.push(absoluto);
      } else if (stat.isFile()) {
        arquivos.push({ relativo, stat, sensivel: isSecretName(entrada.name) });
        if (isSecretName(entrada.name) && stat.ino) inodesSensíveis.add(String(stat.dev) + ':' + String(stat.ino));
      }
    }
  }

  const arquivosSensíveis = arquivos
    .filter((item) => item.sensivel || (item.stat.ino && inodesSensíveis.has(String(item.stat.dev) + ':' + String(item.stat.ino))))
    .map((item) => item.relativo);
  return {
    diretorios: [...new Set(diretorios)],
    arquivos: [...new Set(arquivosSensíveis)],
  };
}

function construirExecucaoBubblewrap(comando, cwd, env, bubblewrapPath) {
  if (process.platform !== 'linux') {
    throw new Error('sandbox Bubblewrap disponível somente em Linux; nenhum comando foi executado.');
  }
  const resolvedCwd = fs.realpathSync(path.resolve(cwd));
  if (!fs.statSync(resolvedCwd).isDirectory()) throw new Error('workspace do sandbox não é uma pasta válida.');

  const bwrap = bubblewrapPath || localizarExecutavel('bwrap', env.PATH);
  if (!bwrap) throw new Error('Bubblewrap (bwrap) não está instalado ou não está no PATH; sandbox obrigatório não executado.');
  const resolvedBwrap = fs.realpathSync(bwrap);
  const bin = localizarExecutavel(comando.bin, env.PATH);
  if (!bin) throw new Error('Executável não encontrado no PATH seguro do sandbox: ' + comando.bin);

  // Bloqueia também os locais usuais de armazenamento compartilhado e o HOME real
  // (no Termux, por exemplo, ele fica em /data/data/<pacote>/files/home, não em /home).
  const hiddenRoots = ['/home', '/root', '/tmp', '/run', '/var', '/mnt', '/media', '/srv', '/dev', '/storage', '/sdcard', '/data/media'];
  for (const home of [env.HOME, env.USERPROFILE]) {
    if (typeof home !== 'string' || !path.isAbsolute(home) || path.resolve(home) === path.parse(home).root) continue;
    const resolvedHome = path.resolve(home);
    // Se /home ou /root já será ocultado, não tente montar um tmpfs aninhado nele.
    if (!hiddenRoots.some((root) => dentroDe(resolvedHome, root))) hiddenRoots.push(resolvedHome);
  }
  if (hiddenRoots.some((root) => dentroDe(bin, root))) {
    throw new Error('Executável está dentro de um diretório ocultado pelo sandbox: ' + bin);
  }

  const pathEntries = (env.PATH || '').split(path.delimiter).filter((entry) => {
    if (!path.isAbsolute(entry)) return false;
    const resolved = path.resolve(entry);
    return !hiddenRoots.some((root) => dentroDe(resolved, root)) && fs.existsSync(resolved);
  });
  const binaryDir = path.dirname(bin);
  if (!pathEntries.includes(binaryDir)) pathEntries.unshift(binaryDir);
  const safePath = [...new Set(pathEntries)].join(path.delimiter);

  if (dentroDe(resolvedCwd, '/dev')) {
    throw new Error('workspace dentro de /dev não é compatível com o sandbox.');
  }
  const workspaceMount = '/dev/shm/gemini-workspace';
  const args = [
    '--die-with-parent', '--new-session', '--unshare-all',
    '--ro-bind', '/', '/',
    '--dev', '/dev',
    '--tmpfs', '/dev/shm',
    '--dir', workspaceMount,
    '--bind', resolvedCwd, workspaceMount,
    '--proc', '/proc'
  ];
  for (const hidden of [...new Set(hiddenRoots)]) {
    if (hidden === '/dev') continue; // /dev é fornecido pelo próprio Bubblewrap
    if (fs.existsSync(hidden)) args.push('--tmpfs', hidden);
  }

  // Arquivos de credenciais dentro do próprio projeto também ficam invisíveis ao shell.
  const sensiveis = coletarCaminhosSensíveisWorkspace(resolvedCwd);
  for (const relativo of sensiveis.diretorios) {
    args.push('--tmpfs', path.posix.join(workspaceMount, relativo.split(path.sep).join('/')));
  }
  for (const relativo of sensiveis.arquivos) {
    args.push('--ro-bind', '/dev/null', path.posix.join(workspaceMount, relativo.split(path.sep).join('/')));
  }

  args.push(
    '--dir', '/tmp/gemini-code-home',
    '--chdir', workspaceMount,
    '--clearenv',
    '--setenv', 'PATH', safePath,
    '--setenv', 'HOME', '/tmp/gemini-code-home',
    '--setenv', 'USERPROFILE', '/tmp/gemini-code-home',
    '--setenv', 'TMPDIR', '/tmp',
    '--setenv', 'TMP', '/tmp',
    '--setenv', 'TEMP', '/tmp',
    '--setenv', 'CI', 'true'
  );
  for (const key of ['LANG', 'LC_ALL', 'LC_CTYPE', 'TERM']) {
    if (env[key] !== undefined) args.push('--setenv', key, env[key]);
  }
  args.push('--', bin, ...comando.args);
  return { bin: resolvedBwrap, args, sandboxed: true };
}

function criarAmbienteDeTeste() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-checks-'));
  const env = {};
  for (const key of VARIAVEIS_TESTE_PERMITIDAS) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  env.HOME = home;
  env.USERPROFILE = home;
  env.TMPDIR = os.tmpdir();
  env.TMP = os.tmpdir();
  env.TEMP = os.tmpdir();
  env.APPDATA = path.join(home, 'AppData', 'Roaming');
  env.LOCALAPPDATA = path.join(home, 'AppData', 'Local');
  fs.mkdirSync(env.APPDATA, { recursive: true });
  fs.mkdirSync(env.LOCALAPPDATA, { recursive: true });
  env.CI = 'true';

  let encerrado = false;
  return {
    env,
    cleanup() {
      if (encerrado) return;
      encerrado = true;
      try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* limpeza best-effort */ }
    }
  };
}

// Ordem importa: primeiro achado vence. Cada entrada roda só se o arquivo
// marcador existir no cwd.
function detectarComandos(cwd) {
  const tem = (nome) => fs.existsSync(path.join(cwd, nome));
  const comandos = [];

  if (tem('package.json')) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
      const scripts = pkg.scripts || {};
      // v0.3.7: o `npm init` gera "test": "echo \"Error: no test specified\" && exit 1".
      // Rodar isso sempre "falhava" e mandava o agente atrás de um erro
      // que não existe — script de teste de mentira não conta.
      if (scripts.test && !/no test specified/i.test(scripts.test)) comandos.push({ label: 'npm test', cmd: 'npm test', bin: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['test'] });
      if (scripts.lint) comandos.push({ label: 'npm run lint', cmd: 'npm run lint', bin: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['run', 'lint'] });
    } catch { /* package.json inválido: ignora este marcador */ }
  }
  if (tem('pytest.ini') || tem('pyproject.toml') || tem('setup.py') || tem('requirements.txt')) {
    comandos.push({ label: 'pytest', cmd: 'python3 -m pytest -q', bin: process.platform === 'win32' ? 'python' : 'python3', args: ['-m', 'pytest', '-q'] });
  }
  // v0.3.8: sem alvo "test" o make falha com "No rule to make target" — o mesmo
  // tipo de falso alarme que a v0.3.7 corrigiu no npm/pytest.
  if (tem('Makefile')) {
    try {
      if (/^test\s*:/m.test(fs.readFileSync(path.join(cwd, 'Makefile'), 'utf8'))) {
        comandos.push({ label: 'make test', cmd: 'make test', bin: 'make', args: ['test'] });
      }
    } catch { /* Makefile ilegível: ignora */ }
  }

  return comandos;
}

// Executa apenas vetores de comando criados pelos detectores acima.
// Em POSIX, execFile usa shell:false; no Windows, somente .cmd/.bat fixos
// passam pelo cmd.exe porque o Windows não os executa diretamente.
function executarArquivo(bin, args, options, callback) {
  if (process.platform === 'win32' && /\\.(?:cmd|bat)$/i.test(bin)) {
    const comspec = process.env.ComSpec || 'cmd.exe';
    // bin e args vêm exclusivamente de constantes internas do detector.
    const commandLine = [bin, ...args].join(' ');
    return execFile(comspec, ['/d', '/s', '/c', commandLine], options, callback);
  }
  return execFile(bin, args, { ...options, shell: false }, callback);
}

function rodar(comando, cwd, { sandbox = false } = {}) {
  return new Promise((resolve) => {
    if (!comando || typeof comando.bin !== 'string' || !Array.isArray(comando.args)
      || !comando.args.every((arg) => typeof arg === 'string')) {
      resolve({
        ok: false,
        ignorado: null,
        saida: 'Comando interno inválido: esperado executável e lista de argumentos.',
        motivo: 'comando rejeitado'
      });
      return;
    }

    let ambiente;
    try {
      ambiente = criarAmbienteDeTeste();
    } catch (error) {
      resolve({
        ok: false,
        ignorado: null,
        saida: 'Não foi possível criar ambiente temporário para os testes: ' + error.message,
        motivo: 'falha ao preparar ambiente temporário'
      });
      return;
    }

    const concluir = (resultado) => {
      ambiente.cleanup();
      resolve(resultado);
    };

    let execucao = { bin: comando.bin, args: comando.args, sandboxed: false };
    if (sandbox) {
      try {
        execucao = construirExecucaoBubblewrap(comando, cwd, ambiente.env);
      } catch (error) {
        concluir({
          ok: false,
          ignorado: null,
          saida: 'Execução bloqueada: ' + error.message,
          motivo: 'sandbox indisponível',
          sandboxed: false,
          sandboxState: 'failed'
        });
        return;
      }
    }

    try {
      executarArquivo(execucao.bin, execucao.args, {
        cwd,
        timeout: TIMEOUT_MS,
        maxBuffer: MAX_BUFFER,
        killSignal: 'SIGKILL',
        windowsHide: true,
        env: ambiente.env
      }, (err, stdout, stderr) => {
        let saida = mascararSegredos([stdout, stderr].filter(Boolean).join('\n').trim() || '(sem saída)');
        const erroInicializacaoSandbox = Boolean(
          execucao.sandboxed && err && (
            err.code === 'ENOENT' || /^\s*bwrap:/m.test(stderr || '')
          )
        );
        if (erroInicializacaoSandbox) {
          saida = 'Execução bloqueada: Bubblewrap não conseguiu inicializar; nenhum comando do projeto foi iniciado.\n' + saida;
        } else if (err && err.code === 'ENOENT') {
          saida = 'Executável não encontrado: ' + comando.bin;
        }
        let ignorado = null;
        if (err && comando.label === 'pytest' && !erroInicializacaoSandbox) {
          if (err.code === 5) ignorado = 'nenhum teste encontrado';
          else if (/No module named pytest/i.test(saida)) ignorado = 'pytest não está instalado (pip install pytest)';
        }
        concluir({
          ok: !err || !!ignorado,
          ignorado,
          saida,
          sandboxed: execucao.sandboxed && !erroInicializacaoSandbox,
          sandboxState: !execucao.sandboxed ? 'none' : erroInicializacaoSandbox ? 'failed' : 'active',
          motivo: erroInicializacaoSandbox
            ? 'sandbox indisponível'
            : err ? (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'saída grande demais' : err.killed ? 'timeout' : 'exit code ' + (err.code ?? '?')) : null
        });
      });
    } catch (error) {
      concluir({
        ok: false,
        ignorado: null,
        saida: error.message,
        motivo: 'falha ao iniciar verificação',
        sandboxed: execucao.sandboxed
      });
    }
  });
}

const declarations = [
  {
    name: 'run_checks',
    description:
      'Roda os testes e/ou lint do projeto atual (detectados automaticamente por arquivos como ' +
      'package.json, pytest.ini, Makefile no diretório). Use depois de editar código, para verificar ' +
      'se a mudança quebrou algo, antes de considerar a tarefa concluída. Se falhar, tente corrigir e ' +
      'rode de novo. Cada script é executado em Bubblewrap, sem acesso à rede e com o workspace como única área gravável; se o sandbox não estiver disponível, a execução é bloqueada.',
    parameters: {
      type: 'object',
      properties: {
        cwd: { type: 'string', description: 'Diretório do projeto a verificar (padrão: diretório atual)' },
      },
    },
  },
];

// run_checks executa scripts fornecidos pelo próprio projeto. Quando o usuário desativa as
// confirmações de shell, isso só pode ocorrer em pastas explicitamente confiadas; um repositório
// clonado não ganha execução automática só por conter package.json/Makefile. A confirmação é
// lembrada por pasta, não globalmente para todo o processo.
const sessao = { confirmados: new Set() };

function chaveDaPasta(cwd) {
  try { return fs.realpathSync(cwd); } catch { return path.resolve(cwd); }
}

async function confirmarSeNecessario(comandos, cwd) {
  const chave = chaveDaPasta(cwd);
  if (sessao.confirmados.has(chave)) return true;
  let confirmShell = true;
  try { confirmShell = loadConfig().confirmShell !== false; } catch { /* config ilegível: fica no seguro */ }
  if (!confirmShell) {
    if (!require('../trust').projetoLiberado(cwd)) return false;
    sessao.confirmados.add(chave);
    return true;
  }
  const lista = comandos.map((c) => `  ${paraExibir(c.cmd)}`).join('\n');
  const resposta = (await ask(`\n[gemini-code] run_checks vai executar:\n${lista}\nPermitir nesta pasta nesta sessão? (s/n) `)).toLowerCase();
  if (resposta === 's' || resposta === 'y') {
    sessao.confirmados.add(chave);
    return true;
  }
  return false;
}

async function execute(name, args) {
  if (name !== 'run_checks') throw new Error(`Ferramenta de verificação desconhecida: ${name}`);
  const cwd = args.cwd || process.cwd();
  if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
    return `Erro: diretório não existe: ${cwd}`;
  }
  // O cwd é fornecido pelo modelo: nunca permita que ele escolha HOME ou outra pasta do host.
  const foraDoWorkspace = require('./protectedPaths').foraDoProjetoParaConvidado(cwd);
  if (foraDoWorkspace) return `run_checks bloqueado: ${foraDoWorkspace}`;

  const comandos = detectarComandos(cwd);
  if (!comandos.length) {
    return (
      'Nenhum comando de teste/lint reconhecido neste diretório (procurei package.json com script ' +
      '"test"/"lint", pytest.ini/pyproject.toml/setup.py/requirements.txt, ou Makefile com alvo "test"). ' +
      'Se o projeto tiver uma forma própria de rodar testes, use run_shell diretamente.'
    );
  }

  if (!(await confirmarSeNecessario(comandos, cwd))) {
    let confirmShell = true;
    try { confirmShell = loadConfig().confirmShell !== false; } catch { /* seguro: exige decisão explícita */ }
    if (!confirmShell) {
      return 'run_checks bloqueado: este projeto ainda não foi confiado e confirmShell está desativado. Revise o repositório e rode "gemini-code confianca confiar" nesta pasta para permitir a execução automática dos scripts.';
    }
    return 'run_checks cancelado pelo usuário. Não rode os testes por outro meio sem o usuário pedir.';
  }

  const partes = [];
  let algumFalhou = false;
  for (const comando of comandos) {
    const { label } = comando;
    // Scripts de projeto são código arbitrário: executar sempre no sandbox, sem opção de bypass.
    const resultado = await rodar(comando, cwd, { sandbox: true });
    if (!resultado.ok) algumFalhou = true;
    const isolamento = resultado.sandboxState === 'active' ? 'Bubblewrap ativo' : resultado.sandboxState === 'failed' ? 'sandbox solicitado, mas bloqueado' : 'sem sandbox de sistema operacional';
    partes.push(
      `--- ${label} (${resultado.ignorado ? `ignorado: ${resultado.ignorado}` : resultado.ok ? 'passou' : `falhou: ${resultado.motivo}`}; ${isolamento}) ---\n${resultado.saida}`
    );
  }
  const cabecalho = algumFalhou
    ? 'Alguma verificação falhou — corrija o problema e rode run_checks de novo antes de concluir.'
    : 'Todas as verificações passaram.';
  return `${cabecalho}\n\n${partes.join('\n\n')}`;
}

module.exports = { declarations, execute, detectarComandos, rodar, sessao, criarAmbienteDeTeste, VARIAVEIS_TESTE_PERMITIDAS, construirExecucaoBubblewrap, localizarExecutavel, coletarCaminhosSensíveisWorkspace };
