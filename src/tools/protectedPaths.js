// src/tools/protectedPaths.js
// Decide se um caminho pedido pelo modelo cai num arquivo protegido do próprio
// gemini-code. Compara o caminho REAL (symlinks resolvidos, inclusive quebrados —
// gravar num link quebrado cria o alvo — e pastas que são symlink) e o inode (hard
// link), porque um repositório clonado pode trazer docs/settings.json ->
// ~/.gemini-code/config.json.
'use strict';

const fs = require('fs');
const path = require('path');
const { PROTECTED_PATHS, PROTECTED_DIRS, SECRET_PATHS, SECRET_DIRS } = require('../config');

const MAX_SYMLINKS = 40;

function caminhoReal(p, saltos = 0) {
  const abs = path.resolve(p);
  try { return fs.realpathSync(abs); } catch { /* não existe ou é symlink quebrado */ }
  const pai = path.dirname(abs);
  if (pai === abs || saltos > MAX_SYMLINKS) return abs;
  const paiReal = caminhoReal(pai, saltos + 1);
  try {
    if (fs.lstatSync(abs).isSymbolicLink()) {
      return caminhoReal(path.resolve(paiReal, fs.readlinkSync(abs)), saltos + 1);
    }
  } catch { /* não existe: segue pelo pai */ }
  return path.join(paiReal, path.basename(abs));
}

function mesmoInode(a, b) {
  try {
    const sa = fs.statSync(a);
    const sb = fs.statSync(b);
    return sa.ino !== 0 && sa.dev === sb.dev && sa.ino === sb.ino;
  } catch { return false; }
}

function bateCom(lista, p) {
  const real = caminhoReal(p);
  return lista.some((prot) => real === caminhoReal(prot) || mesmoInode(real, prot));
}

const MAX_ENTRADAS_VARRIDAS = 5000;

/** Inodes dos arquivos dentro das pastas protegidas (para achar hard link). Varredura limitada. */
function inodesDasPastas(pastas) {
  const inodes = new Set();
  const pendentes = [...pastas];
  let vistas = 0;
  while (pendentes.length && vistas < MAX_ENTRADAS_VARRIDAS) {
    const dir = pendentes.pop();
    let entradas;
    try { entradas = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      if (++vistas > MAX_ENTRADAS_VARRIDAS) break;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) pendentes.push(p);
      else if (e.isFile()) { try { const s = fs.statSync(p); if (s.ino) inodes.add(`${s.dev}:${s.ino}`); } catch { /* sumiu */ } }
    }
  }
  return inodes;
}

/**
 * v0.42.0: dentro de uma pasta protegida (agentes pessoais). Caminho real dentro dela, ou hard link
 * para um arquivo de lá — só procurado quando o alvo tem mais de um link, que é raro.
 */
function dentroDePastaProtegida(p, pastas = PROTECTED_DIRS) {
  const real = caminhoReal(p);
  const reais = pastas.map((d) => caminhoReal(d));
  if (reais.some((d) => real === d || real.startsWith(d + path.sep))) return true;
  try {
    const s = fs.statSync(real);
    return s.isFile() && s.nlink > 1 && s.ino !== 0 && inodesDasPastas(reais).has(`${s.dev}:${s.ino}`);
  } catch { return false; }
}

/** Configurações do Git podem conter credenciais embutidas em URLs remotas. */
function isGitCredentialConfig(p) {
  const candidatos = [path.resolve(String(p)), caminhoReal(String(p))];
  return candidatos.some((candidato) => {
    const partes = candidato.split(path.sep).filter(Boolean).map((parte) => parte.toLowerCase());
    const dentroDeGitDir = partes.includes('.git');
    const nome = path.basename(candidato).toLowerCase();
    return (dentroDeGitDir && ['config', 'config.worktree', 'config.lock', 'config.worktree.lock'].includes(nome))
      || ['.gitconfig', '.git-credentials'].includes(nome);
  });
}

// v0.84.0 (do ramo cyber-external-benchmarks): nomes comuns de arquivos e pastas que costumam guardar credenciais
// ou chaves privadas. Os .env de exemplo (.env.example, .env.sample, .env.template...) ficam de fora: só têm os nomes
// das chaves, e o modelo precisa deles para saber o que o projeto usa.
const NOMES_DE_SEGREDO = /^(?:\.env(?:\..*)?|\.gitconfig|\.git-credentials|\.npmrc|\.pypirc|\.netrc|\.aws|\.ssh|\.gnupg|credentials(?:\..*)?|secrets(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519)|.*\.(?:pem|key|p12|pfx|jks|keystore))$/i;
const ENV_DE_EXEMPLO = /^\.env\.(?:example|sample|template|dist|tpl|modelo|exemplo)$/i;
const isSecretName = (nome) => typeof nome === 'string' && NOMES_DE_SEGREDO.test(nome) && !ENV_DE_EXEMPLO.test(nome);

/** O modelo não pode GRAVAR (config, MCP, tokens, agentes pessoais ou metadados/credenciais do Git). */
const isProtected = (p) =>
  bateCom(PROTECTED_PATHS, p) ||
  dentroDePastaProtegida(p) ||
  arquivoQueRodaNoGit(p) ||
  isGitCredentialConfig(p);
/**
 * Os segredos do próprio gemini-code (API key, segredos de MCP, tokens, as pastas secretas) e as credenciais do Git.
 * É o que o código do gemini-code nunca abre ao procurar as chaves de um projeto (src/chavesDoProjeto.js), que lê
 * os .env da pessoa só para levar os valores direto ao cofre.
 */
const isSecretDoGemini = (p) =>
  bateCom(SECRET_PATHS, p) ||
  dentroDePastaProtegida(p, SECRET_DIRS) ||
  isGitCredentialConfig(p);
/** O modelo não pode nem LER: os segredos do gemini-code e, pelo nome, os arquivos que costumam guardar chaves. */
const isSecret = (p) =>
  isSecretDoGemini(p) ||
  isSecretName(path.basename(String(p))) ||
  isSecretName(path.basename(caminhoReal(String(p))));

/**
 * Para varreduras (search_files): calcula UMA vez os inodes dos segredos que existem e
 * compara com o stat de cada arquivo (stat segue links, então pega symlink e hard link).
 * Sem inode (alguns sistemas de arquivos), cai na comparação completa.
 */
function verificadorDeSegredos({ porNome = true } = {}) {
  const inodes = new Set();
  for (const p of SECRET_PATHS) {
    try { const s = fs.statSync(p); if (s.ino) inodes.add(`${s.dev}:${s.ino}`); } catch { /* não existe */ }
  }
  // v0.46.0: os arquivos das pastas secretas (saúde) também — pelo caminho e pelo inode (link de fora para dentro)
  const pastas = SECRET_DIRS.map((d) => caminhoReal(d));
  for (const k of inodesDasPastas(pastas)) inodes.add(k);
  const naPasta = (arquivo) => { const r = path.resolve(arquivo); return pastas.some((d) => r === d || r.startsWith(d + path.sep)); };
  // v0.84.0: pelo nome também (.env, chave privada...), menos para quem só procura nomes de chaves (porNome: false)
  const peloNome = (arquivo) => porNome && (isSecretName(path.basename(arquivo)) || isSecretName(path.basename(caminhoReal(arquivo))));
  return (arquivo, stat) => naPasta(arquivo) || isGitCredentialConfig(arquivo) || peloNome(arquivo)
    || (stat && stat.ino ? inodes.has(`${stat.dev}:${stat.ino}`) : isSecretDoGemini(arquivo));
}

/**
 * v0.41.0: a sessão de convidado ("só leitura") lia QUALQUER arquivo da máquina (chaves SSH, outros
 * projetos). Agora só dentro da pasta em que o gemini-code foi aberto. Compara caminhos reais
 * (symlink e ".." não escapam). Sessão de dono: sem restrição.
 * @returns {string|null} mensagem de bloqueio ou null
 */
function foraDoProjetoParaConvidado(p, raiz = process.cwd()) {
  let papel = null;
  try { papel = require('../security').getSessionRole(); } catch { /* sem security: dono */ }
  if (papel !== 'guest') return null;
  const base = caminhoReal(raiz);
  const alvo = caminhoReal(p);
  if (alvo === base || alvo.startsWith(base + path.sep)) return null;
  return `Bloqueado: a sessão de convidado só lê arquivos dentro do projeto (${base}).`;
}

/**
 * v0.44.0: caminho para gravar um .png NOVO pedido pelo modelo (print do adb e do navegador): só `.png` e
 * nunca dentro das áreas protegidas do gemini-code. Quem grava usa a flag 'wx' (não sobrescreve nada).
 */
function destinoPngNovo(arquivo, prefixo = 'tela') {
  const destino = path.resolve(String(arquivo || `${prefixo}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`));
  if (path.extname(destino).toLowerCase() !== '.png') throw new Error('o print precisa ser salvo num arquivo .png.');
  if (isProtected(destino) || isSecret(destino)) throw new Error('esse caminho é protegido do gemini-code; escolha outro lugar para o print.');
  return destino;
}

/**
 * v0.45.0: o que está no .git roda comandos fora de qualquer controle — no próximo "git" do usuário ou no autoGit
 * do próprio gemini-code: hooks, core.fsmonitor/filtros no config, um .git/commondir ou um arquivo ".git"
 * ("gitdir: ...") apontando para outra config. O modelo não grava nada ali (nem o próprio ".git"); para mexer no
 * repositório, usa o comando git (run_shell, que pergunta ou roda na sandbox com o .git só leitura).
 */
function arquivoQueRodaNoGit(p) {
  // v0.84.0 (do main): confere o caminho escrito e o real; um ".git" que é link para outra pasta também conta.
  const temGit = (c) => c.split(path.sep).some((x) => x.toLowerCase() === '.git');
  return temGit(path.resolve(String(p))) || temGit(caminhoReal(String(p)));
}

const MSG_GIT =
  'Bloqueado: o que está no .git (hooks, config, commondir) roda comandos fora do controle do gemini-code — no ' +
  'próximo git do usuário — e não pode ser gravado por write_file/edit_file. Para mexer no repositório, use o ' +
  'comando git pelo run_shell; hooks, só o usuário instala.';

const contem = (base, alvo) => alvo === base || alvo.startsWith(base.endsWith(path.sep) ? base : base + path.sep);

/**
 * v0.45.0: o caminho fica FORA da área de trabalho (pasta do projeto, temporária do sistema e `pastasGravaveis`)?
 * Se a pasta do projeto for a HOME (ou a raiz), os arquivos e pastas "ponto" da HOME (~/.bashrc, ~/.config...)
 * contam como fora: são configuração que roda sozinha no próximo terminal/login.
 */
// v0.49.3: home pela pastaDoUsuario() (src/config.js) — com HOME vazio o os.homedir() dava '' (= a pasta atual)
function foraDaAreaDeTrabalho(p, { raiz = process.cwd(), extras = [], home = require('../config').pastaDoUsuario() } = {}) {
  const alvo = caminhoReal(p);
  const homeReal = caminhoReal(home);
  const raizReal = caminhoReal(raiz);
  const raizAbrangeHome = contem(raizReal, homeReal);
  const bases = [
    ...(raizAbrangeHome ? [] : [raizReal]),
    caminhoReal(require('os').tmpdir()),
    ...(Array.isArray(extras) ? extras : [])
      .map((d) => String(d || '').trim().replace(/^~(?=$|\/)/, home))
      .filter((d) => path.isAbsolute(d))
      .map((d) => caminhoReal(d))
      .filter((d) => !contem(d, homeReal)),
  ];
  if (bases.some((b) => contem(b, alvo))) return false;
  if (raizAbrangeHome && contem(raizReal, alvo) && contem(homeReal, alvo) && alvo !== homeReal) {
    return path.relative(homeReal, alvo).split(path.sep)[0].startsWith('.');
  }
  return true;
}

/**
 * Pergunta UMA vez antes de gravar fora da área de trabalho (config confirmarForaDoProjeto, ligado por padrão).
 * @returns {Promise<string|null>} mensagem de recusa, ou null para seguir
 */
async function confirmarForaDaArea(caminhos, { cfg, perguntar } = {}) {
  const config = cfg || require('../config').loadConfig();
  if (config.confirmarForaDoProjeto === false) return null;
  const fora = [...new Set(caminhos.map(String))].filter((c) => foraDaAreaDeTrabalho(c, { extras: config.pastasGravaveis }));
  if (!fora.length) return null;
  const { paraExibir } = require('../ui/textoSeguro');
  const ask = perguntar || require('../ui/prompt').ask;
  const lista = fora.slice(0, 10).map((c) => `  ${paraExibir(path.resolve(c))}`).join('\n') + (fora.length > 10 ? `\n  … (+${fora.length - 10})` : '');
  const r = String(await ask(`\n[gemini-code] O agente quer gravar FORA da pasta do projeto (${paraExibir(process.cwd())}):\n${lista}\nConfirmar? (s/n) `)).trim().toLowerCase();
  if (r === 's' || r === 'y' || r === 'sim') return null;
  return `Gravação cancelada: ${fora.length > 1 ? 'esses arquivos ficam' : 'esse arquivo fica'} fora da pasta do projeto e o usuário não confirmou. ` +
    'Grave dentro do projeto, ou peça ao usuário (ele pode liberar pastas com "gemini-code config add-pasta-gravavel DIR").';
}

const MSG_SEGREDO =
  'Bloqueado: este arquivo (ou o destino deste link) guarda ou costuma guardar segredos (API key, segredos de MCP, ' +
  'token de acesso, credenciais do Git, um .env ou uma chave privada) e não pode ser lido por ferramentas do modelo. ' +
  'Para ver a configuração do gemini-code, peça ao usuário para rodar "gemini-code config show" (mostra mascarado); ' +
  'para as chaves de um .env, use pedir_segredo com "todas" (o valor vai do arquivo para o cofre, sem passar pela IA).';

module.exports = {
  caminhoReal, mesmoInode, isProtected, isSecret, isSecretDoGemini, isSecretName, dentroDePastaProtegida,
  verificadorDeSegredos, foraDoProjetoParaConvidado, destinoPngNovo, isGitCredentialConfig,
  arquivoQueRodaNoGit, foraDaAreaDeTrabalho, confirmarForaDaArea, MSG_SEGREDO, MSG_GIT,
};
