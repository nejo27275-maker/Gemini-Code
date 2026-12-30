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
// Agora o comando roda assíncrono (não bloqueia o event loop), com um timeout
// próprio configurável (`shellTimeoutMs`, padrão 2 minutos) que encerra o
// comando, e tudo o que ele abriu, se não terminar a tempo (src/rodarComando.js).
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const { loadConfig, PROTECTED_PATHS, PROTECTED_DIRS } = require('../config');
const prompt = require('../ui/prompt'); // pelo objeto: os testes trocam prompt.ask
const { paraExibir } = require('../ui/textoSeguro');
const sandbox = require('../sandbox');
const emAndamento = require('../emAndamento');
const { rodarNoShell, shellDaqui, comandoDoShell, soAPrimeiraLinha } = require('../rodarComando');
const { matarArvore } = require('../arvoreDeProcessos');
const { semCaixa } = require('../caminhos');
const { mascararSegredos } = require('../securityScan');

// v0.84.0 (do ramo cyber-external-benchmarks): o comando não herda as credenciais do processo do agente (as chaves
// do gemini-code, tokens do shell) nem as variáveis que injetam código na inicialização (NODE_OPTIONS, BASH_ENV,
// LD_PRELOAD...). Um comando que precisa de uma chave a recebe do cofre, pelo parâmetro "segredos" (v0.75.0), com
// a pessoa aprovando na hora. A sandbox (src/sandbox.js) já montava o ambiente dela sem o que parece segredo.
const VARIAVEIS_SHELL_SENSIVEIS = /(?:API[_-]?KEY|TOKEN|SECRET|PASS(?:WORD|WD)?|CREDENTIAL|AUTH(?:ORIZATION)?|PRIVATE[_-]?KEY|ACCESS[_-]?KEY|COOKIE|BEARER)/i;
const VARIAVEIS_SHELL_DE_INICIALIZACAO = /^(?:NODE_OPTIONS|NODE_PATH|NODE_TEST_CONTEXT|BASH_ENV|ENV|ZDOTDIR|LD_PRELOAD|LD_LIBRARY_PATH|DYLD_.*|GIT_CONFIG_.*|PYTHONPATH|PYTHONHOME|PERL5OPT|RUBYOPT|RUBYLIB|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|NPM_CONFIG_USERCONFIG)$/i;
// No Termux o LD_PRELOAD é o termux-exec, que faz os scripts "#!/usr/bin/env node" (npm, npx, node_modules/.bin)
// rodarem no Android: sem ele, o "npm test" do run_shell falhava no celular. Só esse passa; qualquer outra biblioteca
// injetada fica de fora. A mesma regra vale para o run_checks (src/tools/checkTools.js usa esta).
const TERMUX_EXEC = /^\/data\/data\/com\.termux\/files\/usr\/lib\/libtermux-exec[\w.-]*\.so$/;
const ehTermuxExec = (key, value) => key === 'LD_PRELOAD' && typeof value === 'string' && TERMUX_EXEC.test(value);

/** O sistema e o shell, para a IA escrever o comando certo (antes ela achava que estava sempre no Termux/Linux). */
function ondeRoda({ sistema = require('../pc/sistema').nomeDoSistema(), tipo = shellDaqui().tipo } = {}) {
  if (tipo === 'bash') return `${sistema}, pelo bash do Git: comandos de bash, e os do Windows também funcionam; o disco C: é /c`;
  if (tipo === 'cmd') return `${sistema}, pelo cmd: use dir, type, copy, findstr e &&, ou powershell -NoProfile -Command "..."; nada de ls, cat ou aspas simples`;
  return `${sistema}, pelo sh`;
}

function criarAmbienteShell(source = process.env) {
  const env = {};
  const { buscaEhNossa } = require('../pc/sistema');
  for (const [key, value] of Object.entries(source || {})) {
    if (value === undefined || VARIAVEIS_SHELL_SENSIVEIS.test(key) || buscaEhNossa(key, value)) continue;
    if (VARIAVEIS_SHELL_DE_INICIALIZACAO.test(key) && !ehTermuxExec(key, value)) continue;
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
function touchesProtectedFile(command, plataforma = process.platform) {
  // v0.107.0: no Windows e no Mac, "CONFIG.JSON" é o config.json; e no Windows a pasta vem com "/" ou com "\"
  const forma = (t) => (!semCaixa(plataforma) ? t : plataforma === 'win32' ? t.toLowerCase().replace(/[\\/]+/g, '/') : t.toLowerCase());
  const c = forma(command);
  const cita = (t) => c.includes(forma(t));
  return PROTECTED_PATHS.some((p) => cita(p) || cita(path.basename(p)))
    || PROTECTED_DIRS.some((d) => cita(d) || cita(path.join(path.basename(path.dirname(d)), path.basename(d))));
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
  /\b(curl|wget)\b[^|;&\n]*\|\s*(sudo\s+)?(ba|z)?sh\b/i, // baixar e entregar a um shell (o pipe de curl/wget)
  /\bmv\s+[^|;&\n]*\s\/dev\/null\b/i,
  // v0.107.0 — os mesmos perigos do jeito do Windows (cmd e PowerShell) e do Mac
  /\b(del|erase|rd|rmdir)\b[^|&\n]*\/s\b/i, // apagar com as subpastas
  /\b(remove-item|ri|del|erase|rd|rmdir)\b[^|;&\n]*\s-r(e(c(u(r(se?)?)?)?)?)?\b/i, // -Recurse, e as formas curtas dele
  /\bformat(\.com)?\s+[a-z]:/i,
  /\b(diskpart|clear-disk|format-volume|clear-recyclebin|remove-partition)\b/i,
  /\breg(\.exe)?\s+delete\b/i,
  /\bvssadmin\b[^|&\n]*\bdelete\b/i,
  /\bcipher\b[^|&\n]*\/w\b/i,
  // baixar e rodar na hora (as letras entre colchetes: o antivírus lê este arquivo e não pode ver nele o que procura)
  /\b(iwr|irm|curl|wget|invoke-webrequest|invoke-restmethod)\b[^;&\n]*\|\s*(i[e]x|invoke-[e]xpression)\b/i,
  /\b(i[e]x|invoke-[e]xpression)\b[^;\n]*\b(iwr|irm|invoke-webrequest|invoke-restmethod|download[s]tring)\b/i,
  /\b(powershell|pwsh)(\.exe)?\b[^|&\n]*\s-e(c|nc?|nco[a-z]*)?\s/i, // o comando em código: ninguém consegue ler o que aprova
  /\bdiskutil\s+(erase|partition|zero|random|secure|apfs\s+(delete|erase))/i,
  /\btmutil\s+delete/i,
  // desligar ou reiniciar perde o que não foi salvo nos outros programas
  /\bshutdown(\.exe)?\s+[-/a-z+0-9]/i,
  /\b(stop|restart)-computer\b/i,
  /(^|[;&|(]\s*|\bsudo\s+)(reboot|poweroff|halt)\b/i,
];

function isDestructiveCommand(command) {
  return PADROES_DESTRUTIVOS.some((re) => re.test(command));
}

const declarations = [
  {
    name: 'run_shell',
    description: `Executa um comando no shell deste aparelho (${ondeRoda()}) e retorna a saída. No Linux pode rodar numa sandbox (a saída termina com "[sandbox ...]"): sem rede, grava só na pasta do projeto e num /tmp que some depois do comando.`,
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        cwd: { type: 'string', description: 'Diretório onde rodar o comando (padrão: diretório atual do processo)' },
        em_segundo_plano: { type: 'boolean', description: 'true para comandos que não terminam sozinhos (servidor de dev, watch): roda em segundo plano e devolve um id; veja a saída com shell_status.' },
        fora_da_sandbox: { type: 'boolean', description: 'true só se o comando falhou POR CAUSA da sandbox (precisa de rede ou de gravar fora do projeto): roda sem ela e o usuário sempre confirma antes.' },
        segredos: { type: 'array', items: { type: 'string' }, description: 'Nomes de segredos do cofre do gemini-code (ex.: ["MONGODB_URI"]) para o comando receber como variáveis de ambiente. Use a variável pelo nome; nunca cole o valor literal no comando. Você nunca vê os valores: na saída eles aparecem como «segredo NOME». O usuário sempre confirma.' },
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
  // v0.47.0: matarSandbox também pega o bwrap de dentro que nasceu órfão no meio do encerrar (ver src/sandbox.js)
  if (item.sandbox) sandbox.matarSandbox(item.filho.pid, item.sbxId);
  // v0.107.0: no Windows, o servidor que o shell abriu também sai (antes só o shell saía, e a porta ficava presa)
  if (process.platform === 'win32') { if (item.codigo === null) matarArvore(item.filho.pid); return; }
  try { process.kill(-item.filho.pid, 'SIGTERM'); } catch { /* grupo já acabou */ }
}

process.on('exit', () => { for (const item of segundoPlano.values()) encerrarGrupo(item); });

function iniciarSegundoPlano(command, cwd, prep = null, segredos = null) {
  const ativos = [...segundoPlano.values()].filter(grupoVivo).length;
  if (ativos >= MAX_SEGUNDO_PLANO) return `Erro: já há ${ativos} comandos em segundo plano (máximo ${MAX_SEGUNDO_PLANO}). Encerre um com shell_status (encerrar: true).`;
  const fs = require('fs');
  const { HOME_DIR } = require('../config');
  const id = `bg${proximoId++}`;
  const dir = path.join(HOME_DIR, 'shells');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, `${process.pid}-${id}.log`);
  const fd = fs.openSync(log, 'a', 0o600);
  // v0.75.0: com segredos, a saída passa pela máscara antes de chegar ao log (o valor nunca fica gravado lá)
  const comSegredos = Boolean(segredos && segredos.pares.length);
  const saida = comSegredos ? 'pipe' : fd;
  // v0.45.0: na sandbox, o bwrap é o líder do grupo; com --die-with-parent o comando morre junto com ele.
  const filho = prep
    ? spawn(prep.arquivo, prep.args, { env: comSegredos ? { ...prep.env, ...segredos.valores } : prep.env, detached: true, stdio: ['ignore', saida, saida, 'pipe'] })
    : spawn(comandoDoShell(command, shellDaqui().tipo), { shell: shellDaqui().shell, windowsHide: true, cwd: cwd || undefined, env: { ...criarAmbienteShell(), ...(comSegredos ? segredos.valores : {}) }, detached: process.platform !== 'win32', stdio: ['ignore', saida, saida] });
  if (comSegredos) {
    const N = require('../site/publico/segredos-nucleo');
    const m = N.criarMascara(segredos.pares);
    let abertos = 2;
    const escrever = (texto) => { if (texto) { try { fs.writeSync(fd, texto); } catch { /* disco cheio: o comando segue */ } } };
    for (const fluxo of [filho.stdout, filho.stderr]) {
      const f = N.criarMascaradorDeFluxo(m);
      fluxo.setEncoding('utf8');
      fluxo.on('data', (d) => escrever(f.empurrar(d)));
      fluxo.on('close', () => { escrever(f.fim()); if (--abertos === 0) { try { fs.closeSync(fd); } catch { /* já fechado */ } } });
    }
  } else fs.closeSync(fd);
  // com segredos, a saída passa por aqui e pode chegar um instante depois de o comando terminar (v0.110.0: shell_status espera)
  const saidaInteira = comSegredos ? Promise.all([filho.stdout, filho.stderr].map((x) => new Promise((ok) => { x.once('close', ok); }))) : null;
  if (prep) { filho.stdio[3].on('error', () => { /* bwrap saiu antes de ler o filtro */ }); filho.stdio[3].end(prep.bpf); }
  // o comando pode trazer pedaços de um segredo (a senha tirada de uma URI): o que shell_status mostra já sai com a máscara
  const comandoExibido = segredos ? segredos.mascara.aplicar(command) : command;
  const item = { id, command: comandoExibido, log, filho, inicio: Date.now(), codigo: null, sandbox: Boolean(prep), sbxId: prep ? prep.id : null, saidaInteira };
  filho.on('exit', (codigo, sinal) => { item.codigo = codigo === null ? `sinal ${sinal}` : codigo; });
  filho.on('error', (err) => { item.codigo = `erro: ${err.message}`; });
  segundoPlano.set(id, item);
  return `Iniciado em segundo plano${prep ? ' na sandbox' : ''}: id=${id} (pid ${filho.pid}). Veja a saída com shell_status {"id":"${id}"}; encerre com {"id":"${id}","encerrar":true}.`;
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
    return mascararSegredos(require('../cofre').mascararSaida(linhas.slice(-n).join('\n') || '(sem saída ainda)'));
  } catch { return '(sem saída ainda)'; }
}

function estadoDe(item, prefixo = '') {
  if (item.codigo === null) return 'rodando';
  const fim = `terminou (${prefixo}${item.codigo})`;
  return grupoVivo(item) ? `${fim}, mas deixou processos rodando no grupo — encerre com encerrar: true` : fim;
}

async function statusSegundoPlano(args) {
  if (!args.id) {
    if (!segundoPlano.size) return 'Nenhum comando em segundo plano nesta sessão.';
    return [...segundoPlano.values()].map((i) => `${i.id}: ${estadoDe(i)} há ${Math.round((Date.now() - i.inicio) / 1000)}s — ${mascararSegredos(i.command)}`).join('\n');
  }
  const item = segundoPlano.get(String(args.id));
  if (!item) return `Erro: não há comando em segundo plano com id "${args.id}". Chame shell_status sem id para listar.`;
  if (args.encerrar) encerrarGrupo(item);
  const n = Math.min(400, Math.max(1, Math.floor(Number(args.linhas)) || 40));
  // terminou: espera o fim da saída (no máximo 1 s: um processo que ele deixou rodando pode segurar a saída aberta)
  if (item.codigo !== null && item.saidaInteira) await Promise.race([item.saidaInteira, new Promise((ok) => { setTimeout(ok, 1000).unref(); })]);
  // o grupo pode morrer antes do evento 'exit' chegar: sem código ainda, é "encerrando", não "rodando"
  const estado = args.encerrar && (item.codigo === null || grupoVivo(item)) ? 'encerrando (sinal enviado)' : estadoDe(item, 'exit ');
  return `${item.id}: ${estado} — ${mascararSegredos(item.command)}\n--- últimas linhas ---\n${ultimasLinhas(item.log, n)}`;
}

// Item 7 da revisão (set/2026): antes não dava pra escolher `cwd` (todo
// comando rodava no diretório em que o próprio agente foi iniciado — em
// tarefas de várias etapas em pastas diferentes isso obrigava a prefixar
// tudo com "cd pasta && ..."), e `stdout || stderr` escondia o stderr
// sempre que também havia stdout (comum: um comando que imprime aviso no
// stderr e ainda assim produz saída normal). Agora as duas saídas vêm
// concatenadas e identificadas, junto com o exit code.
function formatarResultado(err, stdout, stderr, timeoutMs) {
  const partes = [];
  if (stdout) partes.push(stdout);
  if (stderr) partes.push(`[stderr]\n${stderr}`);
  // v0.84.0 (do ramo): tokens com formato conhecido (ghp_, AKIA, Bearer...) saem mascarados da saída. Os valores do
  // cofre vão antes, inteiros (cortado pelo formato, o valor já não seria achado e sobraria um pedaço dele).
  const saida = mascararSegredos(require('../cofre').mascararSaida(partes.join('\n').trim() || '(sem saída)'));
  if (!err) return `${saida}\n[exit code 0]`;
  // v0.3.8: estouro do maxBuffer aparecia como "exit code ERR_CHILD_PROCESS_..."
  const motivo = err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
    ? 'a saída passou do limite de 10 MB e o comando foi interrompido — redirecione para um arquivo ou filtre com head/tail/grep'
    : err.killed
    ? `comando cancelado após ${timeoutMs}ms sem terminar (timeout)`
    : `exit code ${err.code ?? '?'}`;
  return `Erro ao executar (${motivo}):\n${saida}`;
}

/**
 * Roda o comando. `env` (padrão: o ambiente limpo de criarAmbienteShell). `sandbox: true` (v0.84.0, a interface do
 * ramo cyber-external-benchmarks) roda pela sandbox do src/sandbox.js e falha fechado: sem sandbox, nada roda.
 */
async function runCommand(command, { timeoutMs, maxBuffer, cwd, env, sandbox: naSandbox = false, verificarSandbox = () => sandbox.verificar() } = {}) {
  if (naSandbox) {
    const info = await verificarSandbox();
    if (!info || !info.ok) return `Execução bloqueada: sandbox obrigatório indisponível — ${info ? info.motivo : 'sem resposta'}; nenhum comando foi executado.`;
    return rodarNaSandbox(sandbox.montar(command, { info, cfg: loadConfig(), cwd }), { timeoutMs, maxBuffer });
  }
  let acompanhado = null; // v0.49.1: o Ctrl+C/"Parar" interrompe (src/emAndamento.js)
  const { err, stdout, stderr, sobrou } = await rodarNoShell(command, {
    timeoutMs, maxBuffer, cwd, env: env || criarAmbienteShell(),
    aoComecar: (filho) => { acompanhado = emAndamento.acompanhar(filho); },
  });
  if (acompanhado) acompanhado.fim();
  if (acompanhado && acompanhado.interrompido()) return emAndamento.textoInterrompido(stdout, stderr);
  return formatarResultado(err, stdout, stderr, timeoutMs) + (sobrou ? `\n${SOBROU}` : '');
}

// v0.107.0: "servidor &" num comando normal: a resposta volta logo (antes esperava o prazo inteiro, 2 minutos)
const SOBROU = '[o comando terminou, mas deixou algo rodando em segundo plano: o que isso escrever daqui para a frente não aparece aqui. ' +
  'Para um servidor ou um watch, use em_segundo_plano: true e acompanhe com shell_status.]';

// v0.45.0: o mesmo que runCommand, mas pelo bwrap (src/sandbox.js, que também serve ao run_checks).
async function rodarNaSandbox(prep, { timeoutMs, maxBuffer }) {
  let acompanhado = null;
  const { err, stdout, stderr } = await sandbox.rodar(prep, { timeoutMs, maxBuffer, aoComecar: (filho) => { acompanhado = emAndamento.acompanhar(filho, { sandboxId: prep.id }); } });
  if (acompanhado) acompanhado.fim();
  return acompanhado && acompanhado.interrompido() ? emAndamento.textoInterrompido(stdout, stderr) : formatarResultado(err, stdout, stderr, timeoutMs);
}

async function execute(name, args) {
  if (name === 'shell_status') return statusSegundoPlano(args || {});
  if (name !== 'run_shell') throw new Error(`Ferramenta de shell desconhecida: ${name}`);
  // Antes, command ausente estourava um TypeError cru em touchesProtectedFile.
  if (typeof args.command !== 'string' || !args.command.trim()) return 'Erro: run_shell precisa de "command" (texto não vazio).';
  if (soAPrimeiraLinha(args.command, shellDaqui().tipo)) {
    return 'Erro: este Windows roda o comando pelo cmd, que só executa a primeira linha. Junte as linhas com && ou grave um arquivo .ps1 e rode com powershell -NoProfile -File.';
  }
  const cfg = loadConfig();

  if (args.cwd && !require('fs').existsSync(args.cwd)) {
    return `Erro: diretório cwd não existe: ${args.cwd}`;
  }
  // v0.84.0 (do ramo): o convidado não monta outra pasta (a HOME, outro projeto) como área do comando
  const foraDoWorkspace = require('./protectedPaths').foraDoProjetoParaConvidado(args.cwd || process.cwd());
  if (foraDoWorkspace) return `Execução bloqueada: ${foraDoWorkspace}`;

  // v0.75.0: segredos do cofre (src/cofre.js) no ambiente do comando. A IA só escolhe os NOMES; a pessoa aprova na hora
  // (sempre, nenhuma regra dispensa), e a saída volta com «segredo NOME» no lugar de cada valor.
  const segredos = prepararSegredos(args.segredos);
  if (typeof segredos === 'string') return segredos;
  if (segredos && segredos.mascara.aplicar(args.command) !== args.command) {
    return 'Erro: o comando contém um valor literal do cofre. Não cole valores de segredos no comando; use a variável de ambiente pelo nome (por exemplo, process.env.MONGODB_URI).';
  }

  const protegido = touchesProtectedFile(args.command);
  const destrutivo = isDestructiveCommand(args.command);
  // v0.41.0: "permitir" do config dispensa a confirmação só de comando simples (ver src/permissions.js).
  const permitido = require('../permissions').shellPermitido(args.command, cfg);

  // v0.45.0: sandbox (src/sandbox.js). Regra: comando que roda SEM uma pessoa aprovar na hora roda isolado.
  //   auto (padrão): sandbox quando não há pergunta (confirmShell:false, regra "permitir") e nas rotinas —
  //     lá, em vez de recusar ("ninguém para responder"), roda isolado. Aprovado no terminal, roda normal.
  //   sempre: todo comando roda isolado, mesmo aprovado.   off: como antes da v0.45.0.
  //   fora_da_sandbox: sai dela, e SEMPRE pergunta (mesmo com confirmShell:false ou regra "permitir").
  const modo = sandbox.modoDe(cfg);
  const info = modo === 'off' ? null : await sandbox.verificar();
  const temSandbox = Boolean(info && info.ok);
  const foraPedido = args.fora_da_sandbox === true && modo !== 'off';
  const semNinguem = prompt.perguntasSuspensas();
  let perguntar = (cfg.confirmShell && !permitido) || protegido || destrutivo || foraPedido || Boolean(segredos);
  let naSandbox = false;
  if (temSandbox && !foraPedido) {
    naSandbox = modo === 'sempre' || !perguntar || semNinguem;
    if (semNinguem && !protegido && !destrutivo && !segredos) perguntar = false;
  }
  if (modo === 'sempre' && !temSandbox && !foraPedido) {
    return `Erro: a sandbox está no modo "sempre", mas não funciona aqui (${info.motivo}). O comando não rodou. ` +
      'Se ele precisa mesmo rodar, repita com fora_da_sandbox: true (o usuário confirma) ou peça ao usuário para instalar o bubblewrap.';
  }
  const prep = naSandbox ? sandbox.montar(args.command, { info, cfg, cwd: args.cwd }) : null;
  // a sandbox tira do ambiente o que parece segredo; estes a pessoa aprovou agora, então entram
  if (prep && segredos) prep.env = { ...prep.env, ...segredos.valores };

  if (perguntar) {
    // v0.43.2: o comando aparece SEM ser interpretado pelo terminal (src/ui/textoSeguro.js) — antes um
    // "\r" + "ESC[2K" no meio dele apagava a parte perigosa da tela e o usuário confirmava outra coisa.
    const linhas = args.command.split('\n').length;
    // v0.75.0: um valor do cofre escrito no comando aparece como «segredo NOME» (também na tela, nunca o valor)
    const exibido = `${linhas > 1 ? `(comando de ${linhas} linhas)\n  ` : ''}${paraExibir(require('../cofre').mascararSaida(args.command))}`;
    const onde = prep ? `\n  (na sandbox: ${sandbox.descrever(prep)})` : '';
    const comSegredos = segredos
      ? `\n[gemini-code] O comando vai receber do cofre de segredos: ${paraExibir(segredos.descricao)}.\n  A IA não vê os valores (a saída volta com «segredo NOME»), mas o comando pode usar e enviar essas chaves.`
      : '';
    const pergunta = segredos
      ? `${comSegredos}\n  ${exibido}${onde}\nRodar com ${segredos.pares.length > 1 ? 'esses segredos' : 'esse segredo'}? (s/n) `
      : protegido
      ? `\n[gemini-code] ATENÇÃO: esse comando mexe no arquivo de configuração do gemini-code.\n  ${exibido}${onde}\nConfirmar mesmo assim? (s/n) `
      : destrutivo
      ? `\n[gemini-code] ATENÇÃO: esse comando parece destrutivo/irreversível.\n  ${exibido}${onde}\nConfirmar mesmo assim? (s/n) `
      : foraPedido
      ? `\n[gemini-code] O agente quer rodar FORA da sandbox (com rede e acesso aos seus arquivos):\n  ${exibido}\nConfirmar? (s/n) `
      : `\n[gemini-code] Rodar comando?\n  ${exibido}${onde}\n(s/n) `;
    const answer = (await prompt.ask(pergunta)).toLowerCase();
    if (answer !== 's' && answer !== 'y') {
      return 'Comando cancelado pelo usuário.';
    }
  }

  const mascarar = (texto) => (segredos ? segredos.mascara.aplicar(texto) : texto);
  if (prep) {
    const avisos = prep.avisos.length ? `[sandbox] ${prep.avisos.join('; ')}\n` : '';
    if (args.em_segundo_plano === true) return avisos + iniciarSegundoPlano(args.command, args.cwd, prep, segredos);
    const r = mascarar(await rodarNaSandbox(prep, { timeoutMs: cfg.shellTimeoutMs, maxBuffer: 1024 * 1024 * 10 }));
    // a explicação inteira só quando o erro pode ter vindo do isolamento: num teste que falhou ela era só texto a mais
    const dica = r.startsWith('Erro') && sandbox.podeSerDoIsolamento(r)
      ? `\n[sandbox: ${sandbox.descrever(prep)}. Se o erro veio disso, repita com fora_da_sandbox: true — o usuário confirma.]`
      : `\n[sandbox: ${prep.rede ? 'com rede' : 'sem rede'}; /tmp descartável]`;
    return avisos + r + dica;
  }

  if (args.em_segundo_plano === true) return iniciarSegundoPlano(args.command, args.cwd, null, segredos);

  return mascarar(await runCommand(args.command, {
    timeoutMs: cfg.shellTimeoutMs,
    maxBuffer: 1024 * 1024 * 10,
    cwd: args.cwd,
    ...(segredos ? { env: { ...criarAmbienteShell(), ...segredos.valores } } : {}),
  }));
}

/**
 * v0.75.0: os segredos pedidos para um comando: { pares, valores, mascara, descricao }, null (nenhum) ou o texto do
 * erro para a IA. Nunca numa rotina (ninguém para aprovar) nem na sessão de convidado.
 */
function prepararSegredos(pedido) {
  if (pedido === undefined || pedido === null) return null;
  if (!Array.isArray(pedido) || pedido.some((n) => typeof n !== 'string')) return 'Erro: "segredos" precisa ser uma lista de nomes do cofre, como ["MONGODB_URI"].';
  const nomes = [...new Set(pedido.map((n) => n.trim()).filter(Boolean))];
  if (!nomes.length) return null;
  if (nomes.length > 10) return 'Erro: no máximo 10 segredos por comando.';
  const N = require('../site/publico/segredos-nucleo');
  const ruim = nomes.find((n) => !N.NOME_OK.test(n));
  if (ruim) return `Erro: "${ruim.slice(0, 64)}" não é um nome de segredo (são como MONGODB_URI).`;
  let convidado = false;
  try { convidado = require('../security').getSessionRole() === 'guest'; } catch { /* sem sessão: dono */ }
  if (convidado) return 'Erro: o cofre de segredos não está disponível na sessão de convidado.';
  if (prompt.perguntasSuspensas()) return 'Erro: um comando com segredos só roda com a pessoa aprovando na hora — numa rotina agendada, não roda.';
  const cofre = require('../cofre').padrao();
  let valores;
  try { valores = cofre.usar(nomes); } catch (err) { return `Erro: ${err.message}`; }
  let info = [];
  try { info = cofre.listar(); } catch { /* sem detalhes: só os nomes */ }
  const descricao = nomes.map((n) => {
    const i = info.find((x) => x.nome === n);
    return i ? `${n} (${[i.rotulo, ...i.hosts.slice(0, 2)].join(' · ')})` : n;
  }).join(', ');
  const pares = nomes.map((nome) => ({ nome, valor: valores[nome] }));
  return { pares, valores, mascara: N.criarMascara(pares), descricao };
}

module.exports = {
  declarations, execute, touchesProtectedFile, isDestructiveCommand, MAX_SEGUNDO_PLANO, runCommand, ultimasLinhas,
  ondeRoda, criarAmbienteShell, VARIAVEIS_SHELL_SENSIVEIS, VARIAVEIS_SHELL_DE_INICIALIZACAO, TERMUX_EXEC,
};
