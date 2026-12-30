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
//
// v0.84.0 (junção com o ramo cyber-external-benchmarks): cada comando é uma lista fixa (programa + argumentos,
// sem shell); fora da sandbox ele roda com um ambiente limpo (só PATH, idioma e terminal, uma pasta pessoal
// temporária e CI=true: os scripts do projeto não herdam tokens nem o ~/.npmrc da pessoa); a saída mascara tokens
// conhecidos; a aprovação vale por pasta; e, sem ninguém aprovando e sem sandbox, só roda em projeto confiado. A
// sandbox é a do src/sandbox.js (a mesma do run_shell), que agora também esconde os .env e as chaves do projeto.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadConfig, pastaDoUsuario } = require('../config');
const prompt = require('../ui/prompt'); // pelo objeto: os testes trocam prompt.ask
const { paraExibir } = require('../ui/textoSeguro');
const sandbox = require('../sandbox');
const emAndamento = require('../emAndamento');
const { rodarComando } = require('../rodarComando');
const { comoIniciar } = require('../programas');
const { mascararSegredos } = require('../securityScan');

const TIMEOUT_MS = 120000;
const MAX_BUFFER = 1024 * 1024 * 10;

// Scripts de teste pertencem ao projeto e podem ser arbitrários: o ambiente é montado por lista, não herdado.
const VARIAVEIS_TESTE_PERMITIDAS = [
  'PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT',
  'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM',
  // Termux: o "pkg" e os scripts dele precisam do PREFIX; o Android, destas duas
  'PREFIX', 'ANDROID_DATA', 'ANDROID_ROOT',
  // v0.112.0: só dizem onde uma linguagem está instalada
  'JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'GOROOT', 'DOTNET_ROOT', 'VIRTUAL_ENV', 'CONDA_PREFIX', 'GEM_HOME', 'GEM_PATH',
];
// v0.112.0: o HOME temporário esconde os arquivos da pessoa, e escondia também as linguagens instaladas na pasta dela e o que
// elas já baixaram: o cargo não achava o Rust, o go compilava tudo de novo, um pytest do "pip install --user" sumia. Só entram
// pastas que não guardam senha (a ~/.cargo, a ~/.gradle e a ~/.m2 inteiras guardam, e ficam de fora).
const PASTAS_DAS_LINGUAGENS = [
  ['RUSTUP_HOME', ['.rustup']], ['GOMODCACHE', ['go/pkg/mod']], ['GOCACHE', ['.cache/go-build', 'Library/Caches/go-build', 'AppData/Local/go-build']],
  ['PYENV_ROOT', ['.pyenv']], ['RBENV_ROOT', ['.rbenv']], ['ASDF_DATA_DIR', ['.asdf']], ['VOLTA_HOME', ['.volta']],
  ['NUGET_PACKAGES', ['.nuget/packages']], ['MIX_HOME', ['.mix']], ['PYTHONUSERBASE', ['.local', 'AppData/Roaming/Python']],
];
/** Onde estão as linguagens da pessoa: o que ela definiu no ambiente ou a pasta de costume, se existir. */
function pastasDasLinguagens(origem, casa) {
  const achadas = {};
  for (const [variavel, pastas] of PASTAS_DAS_LINGUAGENS) {
    if (typeof origem[variavel] === 'string' && path.isAbsolute(origem[variavel])) { achadas[variavel] = origem[variavel]; continue; }
    const pasta = casa && pastas.map((p) => path.join(casa, p)).find((p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
    if (pasta) achadas[variavel] = pasta;
  }
  return achadas;
}
// No Termux o LD_PRELOAD é o termux-exec, que faz os scripts "#!/usr/bin/env node" (node_modules/.bin) rodarem no
// Android. Só esse passa; qualquer outra biblioteca injetada fica de fora. Uma regra só, a do run_shell.
const { TERMUX_EXEC } = require('./shellTools');

function criarAmbienteDeTeste(origem = process.env) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-checks-'));
  const env = {};
  for (const key of VARIAVEIS_TESTE_PERMITIDAS) {
    if (origem[key] !== undefined) env[key] = origem[key];
  }
  if (typeof origem.LD_PRELOAD === 'string' && TERMUX_EXEC.test(origem.LD_PRELOAD)) env.LD_PRELOAD = origem.LD_PRELOAD;
  Object.assign(env, pastasDasLinguagens(origem, pastaDoUsuario()));
  env.HOME = home;
  env.USERPROFILE = home;
  env.TMPDIR = os.tmpdir();
  env.TMP = os.tmpdir();
  env.TEMP = os.tmpdir();
  env.APPDATA = path.join(home, 'AppData', 'Roaming');
  env.LOCALAPPDATA = path.join(home, 'AppData', 'Local');
  fs.mkdirSync(env.APPDATA, { recursive: true });
  fs.mkdirSync(env.LOCALAPPDATA, { recursive: true });
  // CI=true evita o modo watch (jest/vitest/react-scripts) que ficava pendurado até o timeout.
  env.CI = 'true';

  let encerrado = false;
  return {
    env,
    cleanup() {
      if (encerrado) return;
      encerrado = true;
      try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* limpeza best-effort */ }
    },
  };
}

function localizarExecutavel(nome, searchPath = process.env.PATH || '') {
  if (typeof nome !== 'string' || !nome) return null;
  // v0.107.0: no Windows o programa é "python.exe" ("python" sozinho nunca era achado, e o pytest nunca rodava lá)
  const nomes = process.platform === 'win32' && !path.extname(nome) ? [`${nome}.exe`, `${nome}.cmd`] : [nome];
  const candidatos = path.isAbsolute(nome)
    ? nomes
    : searchPath.split(path.delimiter).filter(Boolean).flatMap((dir) => nomes.map((n) => path.join(dir, n)));
  for (const candidato of candidatos) {
    try {
      if (fs.statSync(candidato).isFile()) {
        if (process.platform !== 'win32') fs.accessSync(candidato, fs.constants.X_OK);
        return path.resolve(candidato); // sem seguir o atalho: o cargo é um atalho do rustup, que decide o que fazer pelo nome
      }
    } catch { /* tenta o próximo diretório */ }
  }
  return null;
}

const npm = () => (process.platform === 'win32' ? 'npm.cmd' : 'npm');
const python = () => (process.platform === 'win32' ? 'python' : 'python3');
const comando = (label, bin, args) => ({ label, cmd: [bin === npm() ? 'npm' : bin, ...args].join(' '), bin, args });

const TESTE_DO_NODE = /^(?:test|.+[.\-_]test)\.[cm]?js$/;
const TESTE_DO_PYTHON = /^(?:test_.+|.+_test)\.py$/;
const PASTAS_DE_TESTE = ['test', 'tests', '__tests__', 'spec'];
const MAX_MARCADOR = 256 * 1024;

/** Os arquivos de teste da raiz e das pastas de teste dela (sem descer mais, sem seguir link), até `max`. */
function arquivosDeTeste(cwd, re, max = 20) {
  const achados = [];
  for (const pasta of ['.', ...PASTAS_DE_TESTE]) {
    let entradas;
    try { entradas = fs.readdirSync(path.join(cwd, pasta), { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      if (e.isFile() && re.test(e.name)) achados.push(path.join(pasta, e.name));
      if (achados.length >= max) return achados;
    }
  }
  return achados;
}

// Ordem importa. Cada entrada roda só se o arquivo marcador existir no cwd. `cmd` é o texto mostrado na pergunta e o que a
// sandbox roda; `bin` + `args`, o que roda fora dela (sem shell): listas fixas daqui, nunca um texto do projeto.
// v0.112.0: além de npm, pytest e make: o typecheck do npm, um projeto de Node com testes e sem script, unittest (sem
// precisar do pytest), Rust, Go, Java/Kotlin (Maven e Gradle), .NET, Deno, PHP, Ruby, Dart/Flutter, Swift e Elixir.
function detectarComandos(cwd) {
  const tem = (nome) => fs.existsSync(path.join(cwd, nome));
  const ler = (nome) => {
    try {
      const p = path.join(cwd, nome);
      const st = fs.statSync(p);
      return st.isFile() && st.size <= MAX_MARCADOR ? fs.readFileSync(p, 'utf8') : '';
    } catch { return ''; }
  };
  const json = (nome) => { try { const v = JSON.parse(ler(nome)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const scriptsDe = (nome) => { const s = json(nome).scripts; return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; };
  const comandos = [];

  const scripts = scriptsDe('package.json');
  // v0.3.7: o `npm init` gera "test": "echo \"Error: no test specified\" && exit 1".
  // Rodar isso sempre "falhava" e mandava o agente atrás de um erro
  // que não existe — script de teste de mentira não conta.
  const testeDoNpm = scripts.test && !/no test specified/i.test(scripts.test);
  if (testeDoNpm) comandos.push(comando('npm test', npm(), ['test']));
  if (scripts.lint) comandos.push(comando('npm run lint', npm(), ['run', 'lint']));
  const tipos = ['typecheck', 'type-check', 'check-types'].find((s) => scripts[s]);
  if (tipos) comandos.push(comando(`npm run ${tipos}`, npm(), ['run', tipos]));
  // sem script de teste, mas com arquivos do node:test: o próprio Node acha e roda
  if (!testeDoNpm && arquivosDeTeste(cwd, TESTE_DO_NODE).some((f) => /['"]node:test['"]/.test(ler(f)))) comandos.push(comando('node --test', 'node', ['--test']));

  if (tem('deno.json') || tem('deno.jsonc')) comandos.push(comando('deno test', 'deno', ['test', '--no-prompt']));

  const testesPy = arquivosDeTeste(cwd, TESTE_DO_PYTHON);
  const marcadorPy = tem('pytest.ini') || tem('pyproject.toml') || tem('setup.py') || tem('requirements.txt');
  if (marcadorPy || testesPy.length) {
    const textos = testesPy.map(ler);
    // só unittest: roda sem instalar nada; com pytest em algum lugar (ou sem saber), o pytest, que também roda os dois
    if (textos.length && textos.every((t) => /\bunittest\b/.test(t) && !/\bpytest\b/.test(t))) {
      const pasta = path.dirname(testesPy[0]);
      comandos.push(comando('unittest', python(), ['-m', 'unittest', 'discover', '-s', pasta, '-p', path.basename(testesPy[0]).startsWith('test_') ? 'test_*.py' : '*_test.py',
        ...(pasta !== '.' && tem(path.join(pasta, '__init__.py')) ? ['-t', '.'] : [])]));
    } else comandos.push(comando('pytest', python(), ['-m', 'pytest', '-q']));
  }

  if (tem('Cargo.toml')) comandos.push(comando('cargo test', 'cargo', ['test', '--quiet']));
  if (tem('go.mod')) comandos.push(comando('go test', 'go', ['test', './...']));
  if (tem('pom.xml')) comandos.push(comando('mvn test', 'mvn', ['-q', '-B', 'test']));
  if (tem('build.gradle') || tem('build.gradle.kts')) comandos.push(comando('gradle test', 'gradle', ['test', '--console=plain', '-q']));
  let nomes = [];
  try { nomes = fs.readdirSync(cwd); } catch { /* pasta ilegível: sem marcadores */ }
  if (nomes.some((n) => /\.(?:slnx?|csproj|fsproj)$/i.test(n))) comandos.push(comando('dotnet test', 'dotnet', ['test', '--nologo', '-v', 'q']));
  if (scriptsDe('composer.json').test) comandos.push(comando('composer test', 'composer', ['test', '--no-interaction']));
  if (tem('Gemfile') && tem('spec')) comandos.push(comando('rspec', 'bundle', ['exec', 'rspec', '--no-color']));
  const pubspec = ler('pubspec.yaml');
  if (pubspec && tem('test')) comandos.push(/^\s*sdk:\s*flutter\b/m.test(pubspec) ? comando('flutter test', 'flutter', ['test']) : comando('dart test', 'dart', ['test']));
  if (tem('Package.swift')) comandos.push(comando('swift test', 'swift', ['test']));
  if (tem('mix.exs')) comandos.push(comando('mix test', 'mix', ['test']));

  // v0.3.8: sem alvo "test" o make falha com "No rule to make target" — o mesmo
  // tipo de falso alarme que a v0.3.7 corrigiu no npm/pytest.
  if (/^test\s*:/m.test(ler('Makefile'))) comandos.push(comando('make test', 'make', ['test']));

  return comandos;
}

// Sem shell. v0.107.0: no Windows, o npm.cmd abre pelo próprio Node (comoIniciar: o cmd procurava o programa "C:\Program"),
// e no fim do prazo tudo o que ele abriu sai junto.
function rodarPrograma(bin, args, o) {
  const c = comoIniciar(bin, args);
  return rodarComando(c.arquivo, c.args, { ...o, opcoes: c.opcoes });
}

// o texto que a sandbox roda (sh -c): os argumentos entre aspas simples, nada interpretado
const aspas = (a) => `'${String(a).replace(/'/g, "'\\''")}'`;
const textoDoComando = (c) => c.cmd || [c.bin, ...c.args].map(aspas).join(' ');

const valido = (c) => Boolean(c) && typeof c.bin === 'string' && Boolean(c.bin)
  && Array.isArray(c.args) && c.args.every((a) => typeof a === 'string');

/**
 * Roda um comando do detector. Com `prep` (src/sandbox.js), pelo bwrap; com `sandbox: true` e sem `prep`, confere a
 * sandbox antes e falha fechado (nada do projeto começa sem ela); sem nenhum dos dois, direto, com o ambiente limpo.
 * v0.45.1: `timeoutMs` é o maior entre 2 min e o shellTimeoutMs do config (suíte grande passava dos 2 min fixos).
 * @returns {Promise<{ok, ignorado, saida, motivo, sandboxed, sandboxState, interrompido?}>}
 */
async function rodar(comando, cwd, { prep = null, timeoutMs = TIMEOUT_MS, sandbox: exigirSandbox = false, verificarSandbox = () => sandbox.verificar(), cfg } = {}) {
  if (!valido(comando)) {
    return { ok: false, ignorado: null, saida: 'Comando interno inválido: esperado executável e lista de argumentos.', motivo: 'comando rejeitado', sandboxed: false, sandboxState: 'none' };
  }
  if (exigirSandbox && !prep) {
    const info = await verificarSandbox();
    if (!info || !info.ok) {
      return {
        ok: false, ignorado: null, sandboxed: false, sandboxState: 'failed', motivo: 'sandbox indisponível',
        saida: `Execução bloqueada: sandbox obrigatório indisponível (${info ? info.motivo : 'sem resposta'}); nenhum comando do projeto foi iniciado.`,
      };
    }
    let config = cfg;
    if (!config) { try { config = loadConfig() || {}; } catch { config = {}; } }
    prep = sandbox.montar(textoDoComando(comando), { info, cfg: config, cwd, env: { ...process.env, CI: 'true' } });
  }

  let ambiente = null;
  let binario = null;
  if (!prep) {
    try { ambiente = criarAmbienteDeTeste(); } catch (error) {
      return { ok: false, ignorado: null, saida: `Não foi possível criar o ambiente temporário para os testes: ${error.message}`, motivo: 'falha ao preparar ambiente temporário', sandboxed: false, sandboxState: 'none' };
    }
    binario = localizarExecutavel(comando.bin, ambiente.env.PATH);
    if (!binario) {
      ambiente.cleanup();
      return { ok: false, ignorado: null, saida: `Executável não encontrado no PATH: ${comando.bin} (o programa não está instalado?)`, motivo: 'programa não encontrado', sandboxed: false, sandboxState: 'none' };
    }
  }

  return new Promise((resolve) => {
    let acompanhado = null; // v0.49.1: o Ctrl+C/"Parar" interrompe (src/emAndamento.js)
    const tratar = (err, stdout, stderr) => {
      if (acompanhado) acompanhado.fim();
      if (ambiente) ambiente.cleanup();
      const sandboxed = Boolean(prep);
      if (acompanhado && acompanhado.interrompido()) {
        return resolve({ ok: false, ignorado: null, interrompido: true, saida: mascararSegredos(require('../cofre').mascararSaida(emAndamento.textoInterrompido(stdout, stderr))), motivo: 'interrompido pelo usuário', sandboxed, sandboxState: sandboxed ? 'active' : 'none' });
      }
      // os valores do cofre inteiros antes dos tokens pelo formato (cortado pelo formato, o valor já não seria achado)
      const saida = mascararSegredos(require('../cofre').mascararSaida([stdout, stderr].filter(Boolean).join('\n').trim() || '(sem saída)'));
      // v0.3.7: nem todo exit code != 0 é falha do código do usuário.
      //  - pytest sai com 5 quando não encontrou nenhum teste;
      //  - "No module named pytest" = ferramenta não instalada, não teste quebrado.
      let ignorado = null;
      if (err && comando.label === 'pytest') {
        if (err.code === 5) ignorado = 'nenhum teste encontrado';
        else if (/No module named pytest/i.test(saida)) ignorado = 'pytest não está instalado (pip install pytest)';
      }
      resolve({
        ok: !err || !!ignorado,
        ignorado,
        saida,
        sandboxed,
        sandboxState: sandboxed ? 'active' : 'none',
        motivo: err ? (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'saída grande demais' : err.killed ? 'timeout' : `exit code ${err.code ?? '?'}`) : null,
      });
    };
    const aoComecar = (filho) => { acompanhado = emAndamento.acompanhar(filho, prep ? { sandboxId: prep.id } : {}); };
    const vez = prep
      ? sandbox.rodar(prep, { timeoutMs, maxBuffer: MAX_BUFFER, aoComecar })
      : rodarPrograma(binario, comando.args, { cwd, timeoutMs, maxBuffer: MAX_BUFFER, env: ambiente.env, aoComecar });
    vez.then(({ err, stdout, stderr }) => tratar(err, stdout, stderr));
  });
}

const declarations = [
  {
    name: 'run_checks',
    description:
      'Roda os testes e o lint do projeto (acha sozinho: npm, node:test, pytest, unittest, cargo, go, maven, gradle, .NET, ' +
      'make...). Use depois de editar código, antes de dizer que terminou; se falhar, corrija e rode de novo.',
    parameters: {
      type: 'object',
      properties: {
        cwd: { type: 'string', description: 'Diretório do projeto a verificar (padrão: diretório atual)' },
        sandbox: {
          type: 'boolean',
          description: 'true: roda só isolado (sem rede, gravando só no projeto, sem os .env e as chaves); sem a sandbox ' +
            'aqui, não roda. Use para código não confiável ou recém-importado.',
        },
      },
    },
  },
];

// v0.3.9: run_checks executa npm test / make test — ou seja, scripts do
// package.json que o próprio modelo pode ter acabado de editar — sem passar
// pela confirmação do run_shell. Agora, com confirmShell ligado, pergunta UMA
// vez por sessão (mostrando os comandos exatos) antes da primeira execução.
// v0.84.0 (do ramo): a aprovação vale para a PASTA aprovada, não para qualquer outra. `confirmado` continua existindo
// para os testes antigos: true aprova todas as pastas; false esquece todas.
const sessao = {
  confirmados: new Set(),
  todas: false,
  get confirmado() { return this.todas; },
  set confirmado(v) { this.todas = Boolean(v); if (!v) this.confirmados.clear(); },
};

function chaveDaPasta(cwd) {
  try { return fs.realpathSync(cwd); } catch { return path.resolve(cwd); }
}
const aprovada = (cwd) => sessao.todas || sessao.confirmados.has(chaveDaPasta(cwd));

// v0.45.1: a aprovação da sessão vale para "npm test" — mas o script por trás é do projeto e o modelo pode tê-lo
// editado DEPOIS. Mesma regra do run_shell (src/sandbox.js): o que roda sem uma pessoa aprovar NESTA chamada vai
// para a sandbox (aprovação de antes, confirmShell desligado, rotina); "sempre" isola tudo. Convidado do cowork
// (sessão "só leitura") roda os testes só na sandbox, ou com uma pergunta a cada vez se ela não existir aqui.
// v0.84.0 (do ramo): sem ninguém aprovando agora e sem sandbox (o Termux, por exemplo), os scripts só rodam num
// projeto confiado ("gemini-code confianca confiar"): um repositório clonado não ganha execução automática.
async function decidir(comandos, cfg, cwd, { soNaSandbox = false } = {}) {
  const convidado = (() => { try { return require('../security').getSessionRole() === 'guest'; } catch { return false; } })();
  // v0.84.0: "sandbox: true" pedido pela IA vale como o modo "sempre" nesta chamada (nunca afrouxa um "sempre" do config)
  const modo = soNaSandbox ? 'sempre' : sandbox.modoDe(cfg);
  const info = modo === 'off' && !convidado ? null : await sandbox.verificar();
  const temSandbox = Boolean(info && info.ok);
  const semNinguem = prompt.perguntasSuspensas();
  const precisaAprovar = convidado ? !temSandbox : (cfg.confirmShell !== false && !aprovada(cwd));
  if (modo === 'sempre' && !temSandbox) {
    return {
      erro: soNaSandbox
        ? `run_checks bloqueado: o pedido foi só na sandbox, mas ela não funciona aqui (${info.motivo}). Os testes não rodaram.`
        : `Erro: a sandbox está no modo "sempre", mas não funciona aqui (${info.motivo}). Os testes não rodaram.`,
    };
  }
  const perguntar = precisaAprovar && !(semNinguem && temSandbox);
  const naSandbox = temSandbox && (modo === 'sempre' || convidado || !perguntar);
  if (!perguntar && !naSandbox && (cfg.confirmShell === false || semNinguem) && !require('../trust').projetoLiberado(cwd)) {
    return {
      erro: 'run_checks bloqueado: este projeto ainda não foi confiado, ninguém está aprovando agora e não há sandbox aqui. ' +
        'Revise o repositório e rode "gemini-code confianca confiar" nesta pasta para permitir a execução automática dos scripts.',
    };
  }
  if (perguntar) {
    const lista = comandos.map((c) => `  ${paraExibir(c.cmd)}`).join('\n');
    const resposta = String(await prompt.ask(`\n[gemini-code] run_checks vai executar:\n${lista}\n${convidado ? 'Permitir? (s/n) ' : 'Permitir nesta pasta nesta sessão? (s/n) '}`)).toLowerCase();
    if (resposta !== 's' && resposta !== 'y') return { cancelado: true };
    if (!convidado) sessao.confirmados.add(chaveDaPasta(cwd));
  }
  return { naSandbox, info };
}

/**
 * v0.112.0: a pasta do projeto de `pasta`: ela mesma ou a mais próxima acima que tenha verificações, sem sair de `raiz` (de uma
 * pasta de fora, só ela mesma). null se nenhuma tiver. Quem pede para conferir "src" quer os testes do projeto dela.
 */
function projetoDe(pasta, raiz = process.cwd(), detectar = detectarComandos) {
  const topo = path.resolve(raiz);
  let p = path.resolve(topo, pasta);
  const dentro = p === topo || p.startsWith(topo.endsWith(path.sep) ? topo : topo + path.sep);
  for (;;) {
    if (detectar(p).length) return p;
    if (!dentro || p === topo) return null;
    p = path.dirname(p);
  }
}

async function execute(name, args) {
  if (name !== 'run_checks') throw new Error(`Ferramenta de verificação desconhecida: ${name}`);
  args = args || {};
  if (args.cwd != null && typeof args.cwd !== 'string') return 'Erro: "cwd" precisa ser texto (a pasta do projeto).';
  if (args.sandbox != null && typeof args.sandbox !== 'boolean') return 'Erro: "sandbox" precisa ser true ou false.';
  const pedida = args.cwd || process.cwd();
  if (!fs.existsSync(pedida) || !fs.statSync(pedida).isDirectory()) {
    return `Erro: diretório não existe: ${pedida}`;
  }
  // v0.84.0 (do ramo): o convidado não escolhe outra pasta (a HOME, outro projeto) para rodar os scripts
  const foraDoWorkspace = require('./protectedPaths').foraDoProjetoParaConvidado(pedida);
  if (foraDoWorkspace) return `run_checks bloqueado: ${foraDoWorkspace}`;
  // numa subpasta sem testes (src/), valem os do projeto dela; a confiança e a pergunta são as da pasta que vai rodar
  const acima = projetoDe(pedida);
  const subiu = acima !== null && acima !== path.resolve(pedida);
  const cwd = subiu ? acima : pedida;
  // um projeto marcado como não confiável não roda os scripts dele, nem com a pessoa aprovando
  if (require('../trust').estado(cwd) === 'negar') {
    return 'run_checks bloqueado: este projeto foi marcado como não confiável ("gemini-code confianca negar"). Os scripts dele não rodam.';
  }

  const comandos = detectarComandos(cwd);
  if (!comandos.length) {
    return (
      'Nenhum comando de teste/lint reconhecido neste diretório (procurei os scripts "test" e "lint" do package.json, ' +
      'testes de node:test, pytest, unittest, Rust, Go, Java, .NET, Deno, PHP, Ruby, Dart, Swift e Elixir, e um Makefile ' +
      'com alvo "test"). Se o projeto tiver uma forma própria de rodar testes, use run_shell; se não tiver nenhuma, confira cada regra ' +
      'do pedido rodando o código com run_shell, com casos diferentes do exemplo dado (o vazio, os limites, uma entrada errada).'
    );
  }

  let cfg = {};
  try { cfg = loadConfig() || {}; } catch { /* config ilegível: padrões seguros (pergunta) */ }
  const decisao = await decidir(comandos, cfg, cwd, { soNaSandbox: args.sandbox === true });
  if (decisao.erro) return decisao.erro;
  if (decisao.cancelado) return 'run_checks cancelado pelo usuário. Não rode os testes por outro meio sem o usuário pedir.';
  const timeoutMs = Math.max(TIMEOUT_MS, Number(cfg.shellTimeoutMs) || 0);

  const partes = [];
  let algumFalhou = false;
  let interrompido = false;
  let rodaram = 0;
  for (const comando of comandos) {
    // v0.112.0: o programa não está instalado aqui (o cargo, o go, o gradle...): não é um erro do código
    if (!localizarExecutavel(comando.bin)) {
      partes.push(`--- ${comando.label} (ignorado: o programa "${comando.bin}" não está instalado neste aparelho) ---`);
      continue;
    }
    const prep = decisao.naSandbox ? sandbox.montar(comando.cmd, { info: decisao.info, cfg, cwd, env: { ...process.env, CI: 'true' } }) : null;
    const resultado = await rodar(comando, cwd, { prep, timeoutMs });
    if (!resultado.ok) algumFalhou = true;
    if (!resultado.ignorado) rodaram++;
    partes.push(
      `--- ${comando.label} (${resultado.ignorado ? `ignorado: ${resultado.ignorado}` : resultado.ok ? 'passou' : `falhou: ${resultado.motivo}`}) ---\n${resultado.saida}`
    );
    // v0.49.1: Ctrl+C/"Parar" — não começa a próxima verificação
    if (resultado.interrompido) { interrompido = true; break; }
  }
  if (interrompido) return `Verificações interrompidas pelo usuário (Ctrl+C ou "Parar"). Não rode de novo sem ele pedir.\n\n${partes.join('\n\n')}`;
  const cabecalho = algumFalhou
    ? 'Alguma verificação falhou — corrija o problema e rode run_checks de novo antes de concluir.'
    : rodaram ? 'Todas as verificações passaram.'
      : 'Nenhuma verificação rodou (os testes deste projeto não funcionam neste aparelho): não diga que os testes passaram.';
  const nota = !decisao.naSandbox ? ''
    : algumFalhou && sandbox.podeSerDoIsolamento(partes.join('\n'))
      ? '\n[sandbox: sem rede e gravando só na pasta do projeto; .env e chaves do projeto ficam invisíveis. Se a falha veio disso (ex.: o teste baixa algo ou lê o .env), rode o comando com run_shell e fora_da_sandbox: true — o usuário confirma.]'
      : '\n[rodou na sandbox]';
  const onde = subiu ? ` (Em "${args.cwd}" não há testes: rodei os do projeto, em ${cwd}.)` : '';
  return `${cabecalho}${onde}\n\n${partes.join('\n\n')}${nota}`;
}

module.exports = {
  declarations, execute, detectarComandos, rodar, sessao, criarAmbienteDeTeste, VARIAVEIS_TESTE_PERMITIDAS,
  localizarExecutavel, projetoDe,
};
