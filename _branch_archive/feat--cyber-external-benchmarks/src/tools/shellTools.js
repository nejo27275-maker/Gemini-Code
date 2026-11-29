// src/tools/shellTools.js
// Executa comandos de shell a pedido do modelo. Por segurança, pede
// confirmação no terminal antes de rodar qualquer coisa (a não ser que
// confirmShell:false esteja no config).
//
// Melhoria (2ª revisão, set/2026): antes usava `execSync`, que bloqueia a
// thread principal do Node por INTEIRO enquanto o comando roda. Isso
// anulava na prática o timeout de 20s do cliente MCP (o setTimeout não
// dispara com o event loop travado) e, mais grave ainda no `cowork server`,
// congelava o WebSocket inteiro — nenhum outro cliente conectado conseguia
// ser atendido enquanto um `run_shell` estivesse rodando, mesmo que fosse
// para outra tarefa. Um comando que nunca termina (ex.: o modelo digitar
// "npm run dev" ou "tail -f" por engano) travava o processo pra sempre, sem
// jeito de recuperar a não ser Ctrl+C matando tudo.
//
// Agora usa `exec` assíncrono (não bloqueia o event loop) com um timeout
// próprio configurável (`shellTimeoutMs`, padrão 2 minutos) que mata o
// comando sozinho se ele não terminar a tempo.
'use strict';

const { exec, execFile, spawn } = require('child_process');
const path = require('path');
const { loadConfig, PROTECTED_PATHS, PROTECTED_DIRS } = require('../config');
const { ask } = require('../ui/prompt');
const { paraExibir } = require('../ui/textoSeguro');
const { mascararSegredos } = require('../securityScan');
const VARIAVEIS_SHELL_SENSIVEIS = /(?:API[_-]?KEY|TOKEN|SECRET|PASS(?:WORD|WD)?|CREDENTIAL|AUTH(?:ORIZATION)?|PRIVATE[_-]?KEY|ACCESS[_-]?KEY|COOKIE|BEARER)/i;
const VARIAVEIS_SHELL_DE_INICIALIZACAO = /^(?:NODE_OPTIONS|NODE_PATH|BASH_ENV|ENV|ZDOTDIR|LD_PRELOAD|LD_LIBRARY_PATH|DYLD_.*|GIT_CONFIG_.*|PYTHONPATH|PYTHONHOME|PERL5OPT|RUBYOPT|RUBYLIB|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|NPM_CONFIG_USERCONFIG)$/i;

// O terminal continua executando no contexto do usuário e não é sandbox.
// Ainda assim, não deve herdar automaticamente credenciais do processo do
// agente nem mecanismos comuns de injeção via variáveis de inicialização.
// O usuário pode fornecer explicitamente uma variável dentro do comando
// aprovado quando uma tarefa legítima realmente precisar dela.
function criarAmbienteShell(source = process.env) {
  const env = {};
  for (const [key, value] of Object.entries(source || {})) {
    if (value === undefined || VARIAVEIS_SHELL_SENSIVEIS.test(key) || VARIAVEIS_SHELL_DE_INICIALIZACAO.test(key)) continue;
    env[key] = value;
  }
  return env;
}


// Achado num teste (set/2026): com confirmShell:false, o agente rodou um
// "node -e ...fs.writeFileSync(configPath...)" via run_shell e reescreveu
// sozinho o config.json (voltando model/fastModel/imageModel pra valores
// sem cota grátis / já descontinuados). O write_file tem trava própria
// (fileTools.js), mas o run_shell conseguia o mesmo resultado por fora,
// sem confirmação nenhuma. Agora: qualquer comando que mencione o caminho
// do config.json ou do mcp.json força confirmação MESMO com
// confirmShell:false — essa é a única exceção ao auto-aceite.
// v0.40.0: mesma lista do write_file (src/config.js), que inclui hooks.json e
// os tokens. É heurística (texto do comando), não barreira: a barreira é
// confirmShell, ligado por padrão.
// v0.42.0: pastas protegidas (agentes pessoais) pelo caminho completo ou pelo trecho ".gemini-code/aliados".
function touchesProtectedFile(command) {
  return PROTECTED_PATHS.some(
    (p) => command.includes(p) || command.includes(path.basename(p))
  ) || PROTECTED_DIRS.some(
    (d) => command.includes(d) || command.includes(path.join(path.basename(path.dirname(d)), path.basename(d)))
  );
}

// Item 2 do roadmap "top 1" (set/2026): mesmo com confirmShell:false, um
// comando que destrói dados sem chance de recuperação (apagar em massa,
// reescrever histórico do git, formatar) merece confirmação explícita —
// diferente de write_file/edit_file, aqui não dá pra fazer backup
// automático antes (o próprio comando decide o que apaga). Lista
// deliberadamente conservadora: prefere pedir confirmação a mais do que a
// menos.
const PADROES_DESTRUTIVOS = [
  /\brm\s+(-\w*r\w*f\w*|-\w*f\w*r\w*)\b/i, // rm -rf, rm -fr, rm -Rf...
  /\bgit\s+push\s+.*(--force|-f)\b/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+clean\s+.*-[a-z]*f/i,
  /\bdrop\s+(table|database)\b/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  />\s*\/dev\/sd/i,
  /\btruncate\s+-s\s*0\b/i,
  /\bchmod\s+-R\s+000\b/i,
  // v0.3.6 — o padrão antigo só pegava rm -rf; faltavam variações igualmente
  // irreversíveis (e o clássico "baixa e executa").
  /\brm\b[^|;&\n]*\s(-[a-z]*r[a-z]*|--recursive)\b/i, // rm -r, rm -r -f, rm --recursive
  /\bfind\b[^|;&\n]*\s-delete\b/i,
  /\bshred\b/i,
  /\bgit\s+branch\s+(-D\b|.*--delete\s+--force)/,
  /\bgit\s+checkout\s+(--\s+)?\.(\s|$)/,
  /\bgit\s+restore\s+(?!--staged)[^|;&\n]*\./i,
  /\bgit\s+stash\s+(drop|clear)\b/i,
  /\b(curl|wget)\b[^|;&\n]*\|\s*(sudo\s+)?(ba|z)?sh\b/i, // curl ... | sh
  /\bmv\s+[^|;&\n]*\s\/dev\/null\b/i,
];

function isDestructiveCommand(command) {
  return PADROES_DESTRUTIVOS.some((re) => re.test(command));
}

const declarations = [
  {
    name: 'run_shell',
    description: 'Executa um comando no shell do Termux/Linux e retorna a saída.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        cwd: { type: 'string', description: 'Diretório onde rodar o comando (padrão: diretório atual do processo)' },
        em_segundo_plano: { type: 'boolean', description: 'true para comandos que não terminam sozinhos (servidor de dev, watch): roda em segundo plano e devolve um id; veja a saída com shell_status.' },
      },
      required: ['command'],
    },
  },
  {
    name: 'shell_status',
    description: 'Mostra a saída recente e o estado de comandos iniciados com run_shell em_segundo_plano; com encerrar=true, encerra o comando. Sem id, lista todos.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Id devolvido pelo run_shell (ex.: bg1)' },
        encerrar: { type: 'boolean', description: 'true para encerrar o comando' },
        linhas: { type: 'integer', description: 'Quantas linhas finais da saída mostrar (padrão 40, máx. 400)' },
      },
    },
  },
];

// ---------------------------------------------------------------------------
// v0.41.0 — comandos em segundo plano (servidor de dev, watch). Antes run_shell só esperava o
// comando terminar: "npm run dev" travava até o timeout e era morto. Agora roda destacado, com
// a saída num log em ~/.gemini-code/shells/, e shell_status mostra/encerra. No máximo 5 ao
// mesmo tempo; todos são encerrados quando o gemini-code sai (sem processo órfão).
// ---------------------------------------------------------------------------
const MAX_SEGUNDO_PLANO = 5;
const segundoPlano = new Map();
let proximoId = 1;

// O grupo de processos pode sobreviver ao shell que o iniciou ("npm run dev &", "a & b"): o sh sai
// com 0 e o servidor continua. Por isso o limite e o encerramento olham o GRUPO, não só o código.
function grupoVivo(item) {
  if (process.platform === 'win32') return item.codigo === null;
  try { process.kill(-item.filho.pid, 0); } catch { return false; }
  return process.platform !== 'linux' || grupoTemProcessoNaoZumbi(item.filho.pid);
}

// kill(-pgid, 0) também responde por processo zumbi (morto, esperando o init recolher) — e em contêiner
// sem init de verdade ele nunca é recolhido: o comando encerrado contaria para sempre no limite.
function grupoTemProcessoNaoZumbi(pgid) {
  const fs = require('fs');
  try {
    for (const n of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(n)) continue;
      let st;
      try { st = fs.readFileSync(`/proc/${n}/stat`, 'utf8'); } catch { continue; }
      const [estado, , pgrp] = st.slice(st.lastIndexOf(')') + 2).split(' '); // estado ppid pgrp ...
      if (Number(pgrp) === pgid && estado !== 'Z') return true;
    }
    return false;
  } catch { return true; } // sem /proc: fica com a resposta do kill
}

function encerrarGrupo(item) {
  if (process.platform === 'win32') {
    if (item.codigo === null) { try { item.filho.kill('SIGTERM'); } catch { /* já saiu */ } }
    return;
  }
  try { process.kill(-item.filho.pid, 'SIGTERM'); } catch { /* grupo já acabou */ }
}

process.on('exit', () => { for (const item of segundoPlano.values()) encerrarGrupo(item); });

function criarExecucaoShellSandbox(command, cwd, env = criarAmbienteShell()) {
  if (process.platform !== 'linux') {
    throw new Error('sandbox obrigatório indisponível nesta plataforma; nenhum comando foi executado.');
  }
  const { construirExecucaoBubblewrap, localizarExecutavel } = require('./checkTools');
  const shell = localizarExecutavel('sh', env.PATH);
  if (!shell) throw new Error('shell POSIX não encontrado no PATH seguro.');
  return construirExecucaoBubblewrap({ bin: shell, args: ['-c', command] }, cwd || process.cwd(), env);
}

function iniciarSegundoPlano(command, cwd) {
  const ativos = [...segundoPlano.values()].filter(grupoVivo).length;
  if (ativos >= MAX_SEGUNDO_PLANO) return `Erro: já há ${ativos} comandos em segundo plano (máximo ${MAX_SEGUNDO_PLANO}). Encerre um com shell_status (encerrar: true).`;
  const fs = require('fs');
  const { HOME_DIR } = require('../config');
  const id = `bg${proximoId++}`;
  const dir = path.join(HOME_DIR, 'shells');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, `${process.pid}-${id}.log`);
  let execucao;
  const env = criarAmbienteShell();
  try {
    execucao = criarExecucaoShellSandbox(command, cwd, env);
  } catch (error) {
    return `Comando em segundo plano bloqueado: sandbox obrigatório indisponível — ${error.message}`;
  }
  const fd = fs.openSync(log, 'a');
  const filho = spawn(execucao.bin, execucao.args, {
    cwd: undefined,
    detached: true,
    stdio: ['ignore', fd, fd],
    env: { PATH: env.PATH || '' }
  });
  fs.closeSync(fd);
  const item = { id, command, log, filho, inicio: Date.now(), codigo: null };
  filho.on('exit', (codigo, sinal) => { item.codigo = codigo === null ? `sinal ${sinal}` : codigo; });
  filho.on('error', (err) => { item.codigo = `erro: ${err.message}`; });
  segundoPlano.set(id, item);
  return `Iniciado em segundo plano: id=${id} (pid ${filho.pid}). Veja a saída com shell_status {"id":"${id}"}; encerre com {"id":"${id}","encerrar":true}.`;
}

function ultimasLinhas(arquivo, n) {
  try {
    const fs = require('fs');
    const tam = fs.statSync(arquivo).size;
    const ler = Math.min(tam, 64 * 1024);
    const buf = Buffer.alloc(ler);
    const fd = fs.openSync(arquivo, 'r');
    fs.readSync(fd, buf, 0, ler, tam - ler);
    fs.closeSync(fd);
    const linhas = buf.toString('utf8').split('\n');
    if (linhas[linhas.length - 1] === '') linhas.pop();
    return mascararSegredos(linhas.slice(-n).join('\n') || '(sem saída ainda)');
  } catch { return '(sem saída ainda)'; }
}

function estadoDe(item, prefixo = '') {
  if (item.codigo === null) return 'rodando';
  const fim = `terminou (${prefixo}${item.codigo})`;
  return grupoVivo(item) ? `${fim}, mas deixou processos rodando no grupo — encerre com encerrar: true` : fim;
}

function statusSegundoPlano(args) {
  if (!args.id) {
    if (!segundoPlano.size) return 'Nenhum comando em segundo plano nesta sessão.';
    return [...segundoPlano.values()].map((i) => `${i.id}: ${estadoDe(i)} há ${Math.round((Date.now() - i.inicio) / 1000)}s — ${mascararSegredos(i.command)}`).join('\n');
  }
  const item = segundoPlano.get(String(args.id));
  if (!item) return `Erro: não há comando em segundo plano com id "${args.id}". Chame shell_status sem id para listar.`;
  if (args.encerrar) encerrarGrupo(item);
  const n = Math.min(400, Math.max(1, Math.floor(Number(args.linhas)) || 40));
  const estado = args.encerrar && grupoVivo(item) ? 'encerrando (sinal enviado)' : estadoDe(item, 'exit ');
  return `${item.id}: ${estado} — ${mascararSegredos(item.command)}\n--- últimas linhas ---\n${ultimasLinhas(item.log, n)}`;
}

// Item 7 da revisão (set/2026): antes não dava pra escolher `cwd` (todo
// comando rodava no diretório em que o próprio agente foi iniciado — em
// tarefas de várias etapas em pastas diferentes isso obrigava a prefixar
// tudo com "cd pasta && ..."), e `stdout || stderr` escondia o stderr
// sempre que também havia stdout (comum: um comando que imprime aviso no
// stderr e ainda assim produz saída normal). Agora as duas saídas vêm
// concatenadas e identificadas, junto com o exit code.
function runCommand(command, { timeoutMs, maxBuffer, cwd, sandbox = false }) {
  return new Promise((resolve) => {
    const concluir = (err, stdout, stderr) => {
      const partes = [];
      if (stdout) partes.push(stdout);
      if (stderr) partes.push(`[stderr]\\n${stderr}`);
      const saida = mascararSegredos(partes.join('\\n').trim() || '(sem saída)');

      if (err) {
        const motivo = err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
          ? 'a saída passou do limite de 10 MB e o comando foi interrompido — redirecione para um arquivo ou filtre com head/tail/grep'
          : err.killed
          ? `comando cancelado após ${timeoutMs}ms sem terminar (timeout)`
          : `exit code ${err.code ?? '?'}`;
        resolve(`Erro ao executar (${motivo}):\\n${saida}`);
      } else {
        resolve(`${saida}\\n[exit code 0]`);
      }
    };

    if (sandbox) {
      const env = criarAmbienteShell();
      let execucao;
      try {
        execucao = criarExecucaoShellSandbox(command, cwd, env);
      } catch (error) {
        resolve(`Execução bloqueada: sandbox obrigatório indisponível — ${error.message}`);
        return;
      }
      const child = execFile(execucao.bin, execucao.args, {
        encoding: 'utf8',
        maxBuffer,
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        env: { PATH: env.PATH || '' }
      }, concluir);
      if (timeoutMs) {
        setTimeout(() => {
          if (child.exitCode === null && !child.killed) child.kill('SIGKILL');
        }, timeoutMs + 2000).unref();
      }
      return;
    }

    // Mantido apenas para chamadas internas de teste/compatibilidade explícita.
    // A ferramenta run_shell abaixo sempre exige sandbox=true.
    const child = exec(
      command,
      { encoding: 'utf8', maxBuffer, timeout: timeoutMs, killSignal: 'SIGKILL', cwd: cwd || undefined, env: criarAmbienteShell() },
      concluir
    );
    if (timeoutMs) {
      setTimeout(() => {
        if (child.exitCode === null && !child.killed) child.kill('SIGKILL');
      }, timeoutMs + 2000).unref();
    }
  });
}

async function execute(name, args) {
  if (name === 'shell_status') return statusSegundoPlano(args || {});
  if (name !== 'run_shell') throw new Error(`Ferramenta de shell desconhecida: ${name}`);
  // Antes, command ausente estourava um TypeError cru em touchesProtectedFile.
  if (typeof args.command !== 'string' || !args.command.trim()) return 'Erro: run_shell precisa de "command" (texto não vazio).';
  const cfg = loadConfig();

  if (args.cwd && !require('fs').existsSync(args.cwd)) {
    return `Erro: diretório cwd não existe: ${args.cwd}`;
  }
  // Impede que o modelo monte HOME/documentos/outro projeto como workspace do sandbox.
  const foraDoWorkspace = require('./protectedPaths').foraDoProjetoParaConvidado(args.cwd || process.cwd());
  if (foraDoWorkspace) return `Execução bloqueada: ${foraDoWorkspace}`;

  const protegido = touchesProtectedFile(args.command);
  const destrutivo = isDestructiveCommand(args.command);
  // v0.41.0: "permitir" do config dispensa a confirmação só de comando simples (ver src/permissions.js).
  const permitido = require('../permissions').shellPermitido(args.command, cfg);

  if ((cfg.confirmShell && !permitido) || protegido || destrutivo) {
    // v0.43.2: o comando aparece SEM ser interpretado pelo terminal (src/ui/textoSeguro.js) — antes um
    // "\r" + "ESC[2K" no meio dele apagava a parte perigosa da tela e o usuário confirmava outra coisa.
    const linhas = args.command.split('\n').length;
    const exibido = `${linhas > 1 ? `(comando de ${linhas} linhas)\n  ` : ''}${paraExibir(args.command)}`;
    const pergunta = protegido
      ? `\n[gemini-code] ATENÇÃO: esse comando mexe no arquivo de configuração do gemini-code.\n  ${exibido}\nConfirmar mesmo assim? (s/n) `
      : destrutivo
      ? `\n[gemini-code] ATENÇÃO: esse comando parece destrutivo/irreversível.\n  ${exibido}\nConfirmar mesmo assim? (s/n) `
      : `\n[gemini-code] Rodar comando?\n  ${exibido}\n(s/n) `;
    const answer = (await ask(pergunta)).toLowerCase();
    if (answer !== 's' && answer !== 'y') {
      return 'Comando cancelado pelo usuário.';
    }
  }

  if (args.em_segundo_plano === true) return iniciarSegundoPlano(args.command, args.cwd);

  return runCommand(args.command, {
    timeoutMs: cfg.shellTimeoutMs,
    maxBuffer: 1024 * 1024 * 10,
    cwd: args.cwd,
    sandbox: true,
  });
}

module.exports = { declarations, execute, touchesProtectedFile, isDestructiveCommand, MAX_SEGUNDO_PLANO, runCommand, ultimasLinhas, criarAmbienteShell, VARIAVEIS_SHELL_SENSIVEIS, VARIAVEIS_SHELL_DE_INICIALIZACAO };
