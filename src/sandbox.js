// src/sandbox.js
// v0.45.0 — sandbox do sistema operacional para o run_shell (Linux, com bubblewrap).
//
// Antes, a única barreira do run_shell era a confirmação (confirmShell) e as heurísticas de texto
// (destrutivo, arquivo protegido). Com confirmShell:false, uma regra "permitir" ou uma rotina, o comando
// rodava com todos os poderes do usuário: um texto de página da web que convencesse o modelo podia ler
// ~/.ssh, mandar a chave para fora ou deixar algo no ~/.bashrc. Agora esses comandos rodam isolados:
//   - o disco inteiro fica SÓ LEITURA, menos a pasta do projeto (e as pastas extras que o usuário liberar);
//   - /tmp e /run são vazios e descartáveis (somem com o comando, junto com os sockets do sistema);
//   - ~/.gemini-code (chave da API, tokens, regras) e as pastas de credencial comuns (~/.ssh, ~/.aws,
//     perfis de navegador...) ficam invisíveis, e variáveis de ambiente com cara de segredo não passam;
//   - sem rede (só se o usuário ligar shellSandboxRede);
//   - a pasta .git inteira fica só leitura: com ela gravável, um hook, o core.fsmonitor do .git/config ou um
//     .git/commondir apontando para outra config fariam o próximo "git" do usuário (ou o autoGit) rodar um
//     comando plantado FORA da sandbox. Commit e checkout pedem para sair dela (fora_da_sandbox);
//   - um filtro seccomp nega criar socket AF_UNIX, io_uring e o chaveiro do kernel: com o disco só leitura ainda
//     dá para CONECTAR num socket que já existe (docker.sock, D-Bus, X11, ssh-agent) e sair por ele;
//   - sem capabilities, sem criar user namespace dentro, processos isolados (PID) e nova sessão (sem TIOCSTI).
// Só Linux: Android/Termux não deixa criar namespaces e o macOS ainda não é suportado aqui.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { caminhoReal, dentroDe, realDoDisco } = require('./caminhos');
const { matarDescendentes } = require('./arvoreDeProcessos');

const MODOS = Object.freeze(['off', 'auto', 'sempre']);

/** Pastas e arquivos de credencial comuns (relativos à HOME) que a sandbox esconde. */
const CREDENCIAIS_HOME = Object.freeze([
  '.ssh', '.gnupg', '.aws', '.azure', '.kube', '.docker', '.config/gcloud', '.config/gh', '.config/hub',
  '.netrc', '.gitconfig', '.git-credentials', '.npmrc', '.yarnrc', '.pypirc', '.Xauthority', '.password-store', '.pki',
  '.local/share/keyrings', '.mozilla', '.config/google-chrome', '.config/chromium', '.config/BraveSoftware',
  '.config/microsoft-edge',
]);

// Variáveis que dão acesso a algo fora da sandbox (sockets de sessão) ou que têm cara de segredo.
// NODE_TEST_CONTEXT (v0.112.0): com ele, um "node --test" acha que está dentro de outro, pula os testes e diz que passou
const VARS_FORA = new Set(['SSH_AUTH_SOCK', 'DBUS_SESSION_BUS_ADDRESS', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'GPG_AGENT_INFO', 'NODE_TEST_CONTEXT']);
const VAR_SEGREDO = /(^|_)(API_?KEY|ACCESS_?KEY|KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|AUTH|COOKIE|SESSION)(_|$)/i;
// GIT_CONFIG_COUNT/KEY_n/VALUE_n é configuração do git passada por ambiente (pode levar um cabeçalho com token).
// Sai inteira: tirar só o KEY_n faz o git recusar todo comando ("missing config key").
const VAR_GIT_CONFIG = /^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+)$/;

function modoDe(cfg) {
  const m = cfg && cfg.shellSandbox;
  return MODOS.includes(m) ? m : 'auto';
}

// ---------------------------------------------------------------------------
// Filtro seccomp (BPF clássico, o formato que o bwrap --seccomp lê de um descritor).
// ---------------------------------------------------------------------------
// negadas: io_uring_setup/enter/register (425-427 nos dois; cria socket por fora do seccomp) e
// add_key/request_key/keyctl (chaveiro do kernel, que fica fora do namespace).
const ARCH = {
  x64: { audit: 0xC000003E, socket: 41, x32: true, negadas: [425, 426, 427, 248, 249, 250] },
  arm64: { audit: 0xC00000B7, socket: 198, x32: false, negadas: [425, 426, 427, 217, 218, 219] },
};
const AF_UNIX = 1;
const RET_ALLOW = 0x7FFF0000;
const RET_EPERM = 0x00050000 | 1;

/** Monta o programa; os saltos são resolvidos por rótulo. Devolve null em arquitetura sem filtro. */
function filtroSeccomp(arch = process.arch) {
  const a = ARCH[arch];
  if (!a) return null;
  const prog = []; // { code, jt, jf, k } com jt/jf como rótulo ou número
  const rotulos = {};
  const ld = (off) => prog.push({ code: 0x20, jt: 0, jf: 0, k: off }); // BPF_LD|BPF_W|BPF_ABS
  const jeq = (k, jt, jf) => prog.push({ code: 0x15, jt, jf, k });
  const jge = (k, jt, jf) => prog.push({ code: 0x35, jt, jf, k });
  const ret = (k) => prog.push({ code: 0x06, jt: 0, jf: 0, k });
  const rot = (nome) => { rotulos[nome] = prog.length; };

  ld(4); // seccomp_data.arch
  jeq(a.audit, 'nativo', 'nega'); // outra ABI (32 bits): nega tudo — evita o socketcall de 32 bits
  rot('nativo');
  ld(0); // seccomp_data.nr
  if (a.x32) jge(0x40000000, 'nega', 0); // ABI x32 usa números com esse bit
  jeq(a.socket, 'socket', 0);
  for (const nr of a.negadas) jeq(nr, 'nega', 0);
  ret(RET_ALLOW);
  rot('socket'); // BPF só salta para a frente: cada caminho termina no seu próprio "ret"
  ld(16); // args[0] (família), 32 bits baixos
  jeq(AF_UNIX, 'nega', 0);
  ret(RET_ALLOW);
  rot('nega');
  ret(RET_EPERM);

  const buf = Buffer.alloc(prog.length * 8);
  prog.forEach((ins, i) => {
    const salto = (alvo) => {
      if (typeof alvo === 'number') return alvo;
      const d = rotulos[alvo] - (i + 1);
      if (!(d >= 0 && d <= 255)) throw new Error(`seccomp: salto inválido para ${alvo}`);
      return d;
    };
    buf.writeUInt16LE(ins.code, i * 8);
    buf.writeUInt8(salto(ins.jt), i * 8 + 2);
    buf.writeUInt8(salto(ins.jf), i * 8 + 3);
    buf.writeUInt32LE(ins.k >>> 0, i * 8 + 4);
  });
  return buf;
}

// ---------------------------------------------------------------------------
// Descobrir o bwrap e conferir que ele funciona AQUI (userns, seccomp e flags).
// ---------------------------------------------------------------------------
const LOCAIS_BWRAP = Object.freeze(['/usr/bin/bwrap', '/usr/local/bin/bwrap', '/bin/bwrap']);

/**
 * Onde o modelo grava sem perguntar (projeto, temporária, pastas liberadas; a HOME se o projeto a contém).
 * Um "bwrap" ali pode ter sido plantado por ele — e o gemini-code o rodaria FORA de qualquer sandbox.
 */
function areasDoModelo({ cwd = process.cwd(), home = homeUsuario(), extras = [] } = {}) {
  const r = (p) => caminhoReal(p); // uma pasta que ainda não existe também: o que vale é onde ela vai ficar
  const homeReal = r(home);
  const cwdReal = r(cwd);
  const lista = [r(os.tmpdir()), dentro(homeReal, cwdReal) ? homeReal : cwdReal];
  for (const d of Array.isArray(extras) ? extras : []) { const x = expandirHome(d, home); if (path.isAbsolute(x)) lista.push(r(x)); }
  return lista;
}

/**
 * Acha um programa que o gemini-code roda SEM ninguém aprovar na hora (o bwrap; desde a v0.50.0, o python3 e o bash
 * que conferem a sintaxe depois de uma edição): pastas do sistema primeiro; do PATH, só caminho absoluto fora das
 * áreas do modelo (um programa plantado ali rodaria sem aprovação) e que o grupo/outros não podem trocar.
 * v0.107.0: no Windows, o programa termina em .exe (um .cmd só roda por um shell) e as permissões não aparecem nos bits
 * do modo (todo arquivo gravável dá 666: nenhum programa passava); lá valem a pasta e o dono. E num disco que não
 * separa maiúsculas (Windows e Mac), "C:\\Projeto" e "c:\\projeto" são a mesma pasta.
 */
function acharProgramaConfiavel(nome, { locais = [], env = process.env, proibidas = [], plataforma = process.platform } = {}) {
  const win = plataforma === 'win32';
  const nomes = win && !/\.exe$/i.test(nome) ? [`${nome}.exe`] : [nome];
  const doPath = require('./programas').pastasDoPath({ plataforma, env }).flatMap((d) => nomes.map((n) => path.join(d, n)));
  // a pasta proibida pode ter vindo por outro nome (um link; no Mac, /var é um link de /private/var)
  const fora = [...new Set(proibidas.flatMap((d) => [d, caminhoReal(d)]))];
  for (const p of [...locais, ...doPath]) {
    let r;
    let st;
    try { fs.accessSync(p, fs.constants.X_OK); r = realDoDisco(p); st = fs.statSync(r); } catch { continue; }
    if (!st.isFile() || (!win && (st.mode & 0o022))) continue; // gravável pelo grupo/outros: alguém pode trocar
    if (fora.some((d) => dentroDe(r, d, plataforma))) continue;
    return r;
  }
  return null;
}

/** Acha o bwrap (as mesmas regras de acharProgramaConfiavel). */
function acharBwrap(env = process.env, { proibidas = [] } = {}) {
  return acharProgramaConfiavel('bwrap', { locais: LOCAIS_BWRAP, env, proibidas });
}

/** Flags de isolamento comuns (fora os mounts). */
function flagsIsolamento({ rede = false, disableUserns = true } = {}) {
  return [
    '--unshare-all', ...(rede ? ['--share-net'] : []),
    '--unshare-user', ...(disableUserns ? ['--disable-userns'] : []),
    '--die-with-parent', '--new-session', '--cap-drop', 'ALL',
  ];
}

/** Roda o bwrap com o filtro no fd 3; devolve { codigo, saida }. Nunca lança. */
function rodarSonda(arquivo, args, bpf, timeoutMs = 5000) {
  return new Promise((resolve) => {
    let saida = '';
    let filho;
    try {
      filho = spawn(arquivo, args, { stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
    } catch (err) { return resolve({ codigo: -1, saida: err.message }); }
    const t = setTimeout(() => { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }, timeoutMs);
    filho.stdout.on('data', (d) => { saida += d; });
    filho.stderr.on('data', (d) => { saida += d; });
    filho.stdio[3].on('error', () => { /* bwrap saiu antes de ler */ });
    filho.stdio[3].end(bpf);
    filho.on('error', (err) => { clearTimeout(t); resolve({ codigo: -1, saida: err.message }); });
    filho.on('close', (codigo) => { clearTimeout(t); resolve({ codigo, saida: saida.trim() }); });
  });
}

const cache = new Map();

/**
 * A sandbox funciona nesta máquina? Resultado guardado por caminho do bwrap.
 * @returns {Promise<{ok:boolean, motivo?:string, arquivo?:string, disableUserns?:boolean}>}
 */
function verificar({ plataforma = process.platform, arch = process.arch, arquivo } = {}) {
  if (plataforma === 'android') return Promise.resolve({ ok: false, motivo: 'o Android (Termux) não deixa um app comum criar os namespaces que a sandbox usa' });
  if (plataforma === 'darwin') return Promise.resolve({ ok: false, motivo: 'no macOS a sandbox ainda não é suportada pelo gemini-code' });
  if (plataforma !== 'linux') return Promise.resolve({ ok: false, motivo: `a sandbox só existe no Linux (aqui: ${plataforma})` });
  const bpf = filtroSeccomp(arch);
  if (!bpf) return Promise.resolve({ ok: false, motivo: `sem filtro seccomp para a arquitetura ${arch}` });
  let extras = [];
  try { extras = require('./config').loadConfig().pastasGravaveis; } catch { /* sem config: só projeto e temporária */ }
  const bwrap = arquivo || acharBwrap(process.env, { proibidas: areasDoModelo({ extras }) });
  if (!bwrap) return Promise.resolve({ ok: false, motivo: 'o bubblewrap (bwrap) não está instalado — ex.: sudo apt install bubblewrap' });
  if (!cache.has(bwrap)) {
    cache.set(bwrap, (async () => {
      const base = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc'];
      const fim = ['--seccomp', '3', '--', '/bin/sh', '-c', 'true'];
      let r = await rodarSonda(bwrap, [...base, ...flagsIsolamento(), ...fim], bpf);
      if (r.codigo === 0) return { ok: true, arquivo: bwrap, disableUserns: true };
      // bwrap antigo (< 0.8) não conhece --disable-userns: funciona sem ele
      if (/disable-userns/.test(r.saida)) {
        r = await rodarSonda(bwrap, [...base, ...flagsIsolamento({ disableUserns: false }), ...fim], bpf);
        if (r.codigo === 0) return { ok: true, arquivo: bwrap, disableUserns: false };
      }
      const linha = (r.saida.split('\n').find((l) => l.trim()) || `código ${r.codigo}`).slice(0, 200);
      const dica = /uid map|Permission denied|Operation not permitted|No permissions/i.test(r.saida)
        ? ' (o sistema bloqueia user namespaces: no Ubuntu 24.04, veja o perfil do AppArmor para o bwrap)'
        : '';
      return { ok: false, motivo: `o bwrap não conseguiu isolar um comando aqui: ${linha}${dica}` };
    })());
  }
  return cache.get(bwrap);
}

function limparCache() { cache.clear(); }

// ---------------------------------------------------------------------------
// Montagem do comando
// ---------------------------------------------------------------------------
function real(p) { try { return realDoDisco(p); } catch { return null; } }
const dentro = (p, base) => dentroDe(p, base);

function expandirHome(p, home) {
  const s = String(p || '').trim();
  if (s === '~') return home;
  if (s.startsWith('~/')) return path.join(home, s.slice(2));
  return s;
}

/**
 * Pastas em que o comando pode gravar: a do projeto e as extras do config. Recusa a raiz, a HOME e
 * qualquer pasta que contenha a HOME (gravar ~/.bashrc é sair da sandbox no próximo terminal).
 * @returns {{gravaveis:string[], avisos:string[]}}
 */
function areasGravaveis({ projeto = process.cwd(), extras = [], home = homeUsuario(), escondidos = [] } = {}) {
  const gravaveis = [];
  const avisos = [];
  const homeReal = real(home) || path.resolve(home);
  const candidatos = [{ dir: projeto, origem: 'projeto' }, ...(Array.isArray(extras) ? extras : []).map((d) => ({ dir: expandirHome(d, home), origem: 'pastasGravaveis' }))];
  for (const { dir, origem } of candidatos) {
    if (!dir || !path.isAbsolute(dir)) { avisos.push(`${origem}: "${dir}" não é um caminho absoluto — ignorado`); continue; }
    const r = real(dir);
    if (!r) { avisos.push(`${origem}: ${dir} não existe — ignorado`); continue; }
    if (!fs.statSync(r).isDirectory()) { avisos.push(`${origem}: ${dir} não é uma pasta — ignorado`); continue; }
    if (r === path.parse(r).root || dentro(homeReal, r)) {
      avisos.push(origem === 'projeto'
        ? `a pasta atual (${r}) é a raiz, a sua HOME ou contém a HOME: na sandbox ela fica só leitura — abra o gemini-code na pasta do projeto`
        : `${origem}: ${r} contém a sua HOME — ignorado`);
      continue;
    }
    if (escondidos.some((e) => dentro(r, e))) { avisos.push(`${origem}: ${r} fica numa pasta escondida pela sandbox — ignorado`); continue; }
    if (!gravaveis.includes(r)) gravaveis.push(r);
  }
  return { gravaveis, avisos };
}

/** Caminhos reais a esconder: ~/.gemini-code, os arquivos protegidos (podem ser links) e as credenciais. */
function caminhosEscondidos({ home = homeUsuario(), homeDir, protegidos = [] } = {}) {
  const lista = [];
  const add = (p) => {
    const r = real(p);
    if (!r || r === '/' || lista.some((x) => dentro(r, x.caminho))) return;
    let st;
    try { st = fs.statSync(r); } catch { return; }
    if (!st.isDirectory() && !st.isFile()) return;
    lista.push({ caminho: r, pasta: st.isDirectory() });
  };
  if (homeDir) add(homeDir);
  protegidos.forEach(add);
  CREDENCIAIS_HOME.forEach((rel) => add(path.join(home, rel)));
  return lista;
}

/**
 * O que esconder dentro das áreas graváveis (um passeio só, sem seguir links, até MAX_ENTRADAS_AREAS entradas):
 *  - config/config.worktree dos repositórios (também os de worktree e submódulo, pelo "gitdir:"): podem conter tokens
 *    em URLs e opções do Git capazes de executar programas em operações futuras (do main);
 *  - v0.84.0 (do ramo cyber-external-benchmarks): arquivos e pastas com nome de segredo (.env, chave privada, .ssh,
 *    .npmrc, as credenciais do Git...: isSecretName) e os hard links para esses arquivos, mesmo com outro nome. O comando
 *    na sandbox volta para a IA: sem isto, um "cat .env" isolado mostrava a chave que o read_file esconde.
 * Os .env de exemplo continuam visíveis (só têm os nomes). Um projeto grande demais para o passeio vira um aviso.
 */
const MAX_ENTRADAS_AREAS = 20000;
function escondidosNasAreas(gravaveis = []) {
  const { isSecretName } = require('./tools/protectedPaths');
  const encontrados = new Map(); // caminho -> pasta?
  // pastas grandes que não guardam as chaves do projeto (dependências, caches, ambientes do Python)
  const ignorar = new Set(['node_modules', '.cache', 'dist', 'build', 'coverage', '_branch_archive', '.venv', 'venv', '__pycache__', '.tox', '.mypy_cache', '.pytest_cache', '.next', '.gradle']);
  const pendentes = [...gravaveis];
  const visitados = new Set();
  const inodesSecretos = new Set();
  const arquivos = []; // { caminho, chave } dos arquivos comuns, para achar os hard links depois
  let contagem = 0;
  let cortado = false;
  const esconder = (caminho, pasta) => { if (!encontrados.has(caminho)) encontrados.set(caminho, pasta); };

  function inspecionarMarcador(marcador) {
    let gitDir = null;
    try {
      const stat = fs.lstatSync(marcador);
      if (stat.isDirectory()) {
        gitDir = real(marcador) || marcador;
      } else if (stat.isFile()) {
        // Worktrees e submódulos apontam para o gitdir por um arquivo "gitdir: ...".
        const conteudo = fs.readFileSync(marcador, 'utf8').slice(0, 4096);
        const match = conteudo.match(/^gitdir:\s*(.+)\s*$/mi);
        if (match) {
          const destino = path.resolve(path.dirname(marcador), match[1].trim());
          const destinoReal = real(destino);
          if (destinoReal && fs.statSync(destinoReal).isDirectory()) gitDir = destinoReal;
        }
      }
    } catch { /* marcador ausente/ilegível: não inventa caminho */ }
    if (!gitDir) return;

    for (const nome of ['config', 'config.worktree']) {
      const candidato = path.join(gitDir, nome);
      try {
        const stat = fs.lstatSync(candidato);
        if (!stat.isFile() && !stat.isSymbolicLink()) continue;
        esconder(real(candidato) || candidato, false);
      } catch { /* arquivo ausente é normal */ }
    }
  }

  while (pendentes.length) {
    const diretorio = pendentes.pop();
    const caminho = real(diretorio) || path.resolve(diretorio);
    if (visitados.has(caminho)) continue;
    visitados.add(caminho);
    let entradas;
    try { entradas = fs.readdirSync(caminho, { withFileTypes: true }); }
    catch { continue; }
    for (const entrada of entradas) {
      if (++contagem > MAX_ENTRADAS_AREAS) { cortado = true; break; }
      const absoluto = path.join(caminho, entrada.name);
      if (entrada.name === '.git') {
        inspecionarMarcador(absoluto);
        continue;
      }
      if (entrada.isSymbolicLink()) {
        // o link não é seguido; um link com nome de segredo (ou para um segredo) fica vazio
        const alvo = real(absoluto);
        if (isSecretName(entrada.name) || (alvo && isSecretName(path.basename(alvo)))) esconder(absoluto, false);
        continue;
      }
      if (entrada.isDirectory()) {
        // uma pasta ".env" é quase sempre o ambiente do Python (venv), não um arquivo de chaves: nem esconde nem desce
        if (/^\.env/i.test(entrada.name)) continue;
        if (isSecretName(entrada.name)) esconder(absoluto, true);
        else if (!ignorar.has(entrada.name)) pendentes.push(absoluto);
        continue;
      }
      if (!entrada.isFile()) continue;
      let st;
      try { st = fs.lstatSync(absoluto); } catch { continue; }
      const chave = st.ino ? `${st.dev}:${st.ino}` : null;
      if (isSecretName(entrada.name)) {
        esconder(absoluto, false);
        if (chave) inodesSecretos.add(chave);
      } else if (chave && st.nlink > 1) {
        arquivos.push({ caminho: absoluto, chave });
      }
    }
    if (cortado) break;
  }
  for (const a of arquivos) if (inodesSecretos.has(a.chave)) esconder(a.caminho, false);

  const lista = [...encontrados].map(([c, pasta]) => ({ caminho: c, pasta }));
  if (cortado) lista.cortado = true;
  return lista;
}

function ambiente(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (VARS_FORA.has(k) || VAR_SEGREDO.test(k) || VAR_GIT_CONFIG.test(k)) continue;
    out[k] = v;
  }
  out.TMPDIR = '/tmp';
  out.GOCACHE = '/tmp/go-build'; // v0.112.0: a pasta pessoal é só leitura lá dentro, e o go não compila sem gravar a dele
  out.GEMINI_CODE_SANDBOX = '1';
  return out;
}

/**
 * Monta a chamada do bwrap para um comando de shell.
 * @returns {{arquivo:string, args:string[], env:object, gravaveis:string[], avisos:string[], bpf:Buffer, rede:boolean}}
 */
/** O que a sandbox libera e esconde com este config (sem efeito colateral; usado também pelo "gemini-code sandbox"). */
function resumo({ cfg = {}, projeto = process.cwd(), home = homeUsuario() } = {}) {
  const config = require('./config');
  const escondidos = caminhosEscondidos({
    home, homeDir: config.HOME_DIR, protegidos: [...config.PROTECTED_PATHS, ...config.SECRET_PATHS, ...config.PROTECTED_DIRS],
  });
  const { gravaveis, avisos } = areasGravaveis({
    projeto, extras: cfg.pastasGravaveis, home, escondidos: escondidos.map((e) => e.caminho),
  });
  const nasAreas = escondidosNasAreas(gravaveis);
  for (const e of nasAreas) if (!escondidos.some((x) => dentro(e.caminho, x.caminho))) escondidos.push(e);
  if (nasAreas.cortado) {
    avisos.push(`a pasta tem mais de ${MAX_ENTRADAS_AREAS} arquivos: .env e chaves em pastas mais fundas podem ficar visíveis`);
  }
  return { rede: cfg.shellSandboxRede === true, escondidos, gravaveis, avisos };
}

function montar(comando, {
  info, cfg = {}, cwd, projeto = process.cwd(), home = homeUsuario(), env = process.env,
} = {}) {
  const { rede, escondidos, gravaveis, avisos } = resumo({ cfg, projeto, home });

  const args = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp'];
  if (fs.existsSync('/run')) {
    args.push('--tmpfs', '/run');
    if (rede) {
      // o resolv.conf costuma apontar para /run (systemd-resolved, NetworkManager): sem ele, sem DNS
      const resolv = real('/etc/resolv.conf');
      if (resolv && resolv.startsWith('/run/')) args.push('--ro-bind', path.dirname(resolv), path.dirname(resolv));
    }
  }
  for (const g of gravaveis) {
    args.push('--bind', g, g);
    // .git (pasta, ou o arquivo "gitdir:" de worktree/submódulo) só leitura e impossível de renomear
    const git = path.join(g, '.git');
    let existe = false;
    try { const st = fs.lstatSync(git); existe = st.isDirectory() || st.isFile(); } catch { /* não é repositório */ }
    if (existe) args.push('--ro-bind', git, git);
  }
  // v0.45.1: a pasta onde o comando roda (cwd do run_shell/run_checks) fora das graváveis e debaixo do /tmp ou /run
  // sumia (lá dentro eles são vazios) e o bwrap falhava com "Can't chdir". Aparece só leitura — gravável seria um
  // jeito de o modelo liberar qualquer pasta (ex.: ~/.config) só escolhendo o cwd.
  const dir = real(path.resolve(cwd || projeto)) || path.resolve(cwd || projeto);
  const sumiria = ['/tmp', '/run'].some((t) => dentro(dir, t));
  if (sumiria && !gravaveis.some((g) => dentro(dir, g)) && !escondidos.some((e) => dentro(dir, e.caminho))) {
    args.push('--ro-bind', dir, dir);
  }
  for (const e of escondidos) {
    // vazio e só leitura: gravar ali falha na hora, em vez de sumir sem aviso
    if (e.pasta) args.push('--tmpfs', e.caminho, '--remount-ro', e.caminho);
    else args.push('--ro-bind', '/dev/null', e.caminho);
  }
  // v0.47.0: marca única desta execução nos argumentos (e no ambiente do comando). O bwrap de dentro do namespace é
  // um fork do de fora (mesma linha de comando): é por ela que matarSandbox acha um órfão que nasceu no meio do encerrar.
  const id = crypto.randomBytes(8).toString('hex');
  args.push('--setenv', 'GEMINI_CODE_SANDBOX', id);
  args.push(...flagsIsolamento({ rede, disableUserns: info.disableUserns !== false }), '--chdir', dir, '--seccomp', '3', '--', '/bin/sh', '-c', comando);
  return { arquivo: info.arquivo, args, env: ambiente(env), gravaveis, avisos, bpf: filtroSeccomp(), rede, id };
}

// v0.49.2: a pasta do usuário sempre absoluta (src/config.js). Com HOME vazio, o os.homedir() dava '' e as credenciais
// escondidas (.ssh, .aws...) eram procuradas na pasta ATUAL — as de verdade ficavam visíveis dentro da sandbox.
function homeUsuario() { return require('./config').pastaDoUsuario(); }

/**
 * v0.47.0: encerra uma execução da sandbox sem deixar órfão. O bwrap de fora cria o de dentro (pid 1 do namespace) por
 * fork, sem exec. Se o de fora morresse entre a busca pelos filhos e esse fork, o de dentro ficava órfão — e com ele o
 * comando — para sempre (o --die-with-parent só liga no FIM da montagem; visto uma vez numa suíte carregada). Agora:
 * mata os descendentes e o de fora, e por meio segundo varre o /proc atrás de quem carrega a marca desta execução
 * (`--setenv GEMINI_CODE_SANDBOX <id>` na linha de comando), matando também os descendentes dele.
 */
function matarSandbox(pid, id) {
  matarDescendentes(pid);
  try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ }
  if (!id) return;
  const marca = `\0GEMINI_CODE_SANDBOX\0${id}\0`;
  const varrer = () => {
    let nomes;
    try { nomes = fs.readdirSync('/proc'); } catch { return; }
    for (const n of nomes) {
      if (!/^\d+$/.test(n) || Number(n) === pid) continue;
      let cmd;
      try { cmd = fs.readFileSync(`/proc/${n}/cmdline`, 'utf8'); } catch { continue; }
      if (!cmd.includes(marca)) continue;
      matarDescendentes(Number(n));
      try { process.kill(Number(n), 'SIGKILL'); } catch { /* já saiu */ }
    }
  };
  varrer();
  let vezes = 0;
  const relogio = setInterval(() => { varrer(); if (++vezes >= 10) clearInterval(relogio); }, 50);
  if (relogio.unref) relogio.unref();
}

/**
 * Roda um comando montado por montar(): o filtro seccomp vai pelo fd 3 (por isso spawn, e não exec), stdin
 * fechado, prazo e limite de saída. Devolve { err, stdout, stderr } com err no formato do exec (null,
 * { code }, { killed: true } ou { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }). Nunca lança.
 */
function rodar(prep, { timeoutMs, maxBuffer = 10 * 1024 * 1024, aoComecar } = {}) {
  return new Promise((resolve) => {
    const saidas = [[], []];
    let tamanho = 0;
    let estourou = false;
    let expirou = false;
    let terminou = false;
    let filho;
    try {
      filho = spawn(prep.arquivo, prep.args, { env: prep.env, stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
    } catch (err) {
      return resolve({ err: { code: err.code || err.message }, stdout: '', stderr: '' });
    }
    // v0.49.1: quem chama acompanha o processo (src/emAndamento.js: o "Parar" interrompe, e ao sair nada fica órfão)
    if (typeof aoComecar === 'function') { try { aoComecar(filho); } catch { /* quem acompanha não derruba o comando */ } }
    const matar = () => matarSandbox(filho.pid, prep.id);
    const relogio = timeoutMs ? setTimeout(() => { expirou = true; matar(); }, timeoutMs) : null;
    const acabar = (err) => {
      if (terminou) return;
      terminou = true;
      if (relogio) clearTimeout(relogio);
      resolve({ err, stdout: Buffer.concat(saidas[0]).toString('utf8'), stderr: Buffer.concat(saidas[1]).toString('utf8') });
    };
    [filho.stdout, filho.stderr].forEach((stream, i) => stream.on('data', (d) => {
      tamanho += d.length;
      if (tamanho > maxBuffer) { estourou = true; matar(); return; }
      saidas[i].push(d);
    }));
    filho.stdio[3].on('error', () => { /* bwrap saiu antes de ler o filtro */ });
    filho.stdio[3].end(prep.bpf);
    filho.on('error', (err) => acabar({ code: err.code || err.message }));
    filho.on('close', (codigo, sinal) => acabar(
      estourou ? { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }
        : expirou ? { killed: true }
          : codigo === 0 ? null : { code: codigo ?? sinal }
    ));
  });
}

/** Uma linha para o modelo (e o status) dizendo o que a sandbox permite. */
function descrever({ gravaveis = [], rede = false } = {}) {
  const onde = gravaveis.length ? gravaveis.join(', ') : 'nenhuma pasta (só um /tmp descartável)';
  return `${rede ? 'com rede' : 'sem rede'}; grava só em ${onde}${gravaveis.length ? ' e num /tmp descartável' : ''} (o .git só lê); ~/.gemini-code e credenciais invisíveis`;
}

// v0.112.0: a explicação do isolamento só vai junto de um erro que pode ter vindo dele (gravar fora, a rede, um arquivo
// escondido); na falha de um teste ela era só texto a mais, repetido a cada comando
const DO_ISOLAMENTO = /read-only|somente leitura|permission denied|permiss[ãa]o negada|not permitted|n[ãa]o permitida|no such file|n[ãa]o encontrad|cannot (?:stat|access|open|create|touch)|can't cd|could not resolve|name resolution|resolver|network|unreachable|connection|conex[ãa]o|proxy|\b(?:EROFS|EACCES|EPERM|ENOENT|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAFNOSUPPORT)\b|getaddrinfo|socket|\.env\b/i;
const podeSerDoIsolamento = (texto) => DO_ISOLAMENTO.test(String(texto || '').slice(-20000));

module.exports = {
  podeSerDoIsolamento, MODOS, CREDENCIAIS_HOME, LOCAIS_BWRAP, modoDe, filtroSeccomp, acharBwrap, acharProgramaConfiavel, areasDoModelo, verificar, limparCache, flagsIsolamento,
  areasGravaveis, caminhosEscondidos, escondidosNasAreas, MAX_ENTRADAS_AREAS, ambiente, resumo, montar, rodar, descrever, matarSandbox,
};
