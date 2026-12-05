// src/tools/protectedPaths.js
// Decide se um caminho pedido pelo modelo cai num arquivo protegido do próprio
// gemini-code. Compara o caminho REAL (symlinks resolvidos, inclusive quebrados —
// gravar num link quebrado cria o alvo — e pastas que são symlink) e o inode (hard
// link), porque um repositório clonado pode trazer docs/settings.json ->
// ~/.gemini-code/config.json.
'use strict';

const fs = require('fs');
const path = require('path');
const { PROTECTED_PATHS, PROTECTED_DIRS, SECRET_PATHS } = require('../config');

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

/** O modelo não pode GRAVAR (config, mcp.json, hooks.json, tokens, agentes pessoais). */
function dentroDeMetadataGit(p) {
  const real = caminhoReal(p);
  const partes = path.resolve(real).split(path.sep).filter(Boolean);
  return partes.includes('.git');
}

const isProtected = (p) =>
  bateCom(PROTECTED_PATHS, p) || dentroDePastaProtegida(p) || dentroDeMetadataGit(p);
// Nomes comuns de arquivos/pastas que costumam guardar credenciais ou chaves privadas.
const NOMES_DE_SEGREDO = /^(?:\.env(?:\..*)?|\.gitconfig|\.git-credentials|\.npmrc|\.pypirc|\.netrc|\.aws|\.ssh|\.gnupg|credentials(?:\..*)?|secrets(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519)|.*\.(?:pem|key|p12|pfx|jks|keystore))$/i;
const isSecretName = (nome) => typeof nome === 'string' && NOMES_DE_SEGREDO.test(nome);

/** O modelo não pode nem LER segredos conhecidos nem arquivos com nomes sensíveis. */
function isGitCredentialConfig(p) {
  const partes = path.resolve(String(p)).split(path.sep).filter(Boolean);
  const pai = partes.at(-2);
  const nome = partes.at(-1);
  return pai === '.git' && (nome === 'config' || nome === 'config.worktree');
}

const isSecret = (p) => {
  const real = caminhoReal(p);
  return bateCom(SECRET_PATHS, p) ||
    isGitCredentialConfig(p) || isGitCredentialConfig(real) ||
    isSecretName(path.basename(String(p))) ||
    isSecretName(path.basename(real));
};

/**
 * Para varreduras (search_files): calcula UMA vez os inodes dos segredos que existem e
 * compara com o stat de cada arquivo (stat segue links, então pega symlink e hard link).
 * Sem inode (alguns sistemas de arquivos), cai na comparação completa.
 */
function verificadorDeSegredos() {
  const inodes = new Set();
  for (const p of SECRET_PATHS) {
    try { const s = fs.statSync(p); if (s.ino) inodes.add(`${s.dev}:${s.ino}`); } catch { /* não existe */ }
  }
  return (arquivo, stat) => isSecret(arquivo) || (stat && stat.ino ? inodes.has(`${stat.dev}:${stat.ino}`) : false);
}

/**
 * v0.45.0: ferramentas de leitura do modelo ficam limitadas ao workspace em TODAS as sessões.
 * A sessão do dono não deve transformar o computador inteiro em contexto acessível ao modelo:
 * isso inclui chaves SSH, documentos pessoais e outros projetos. Compara caminhos reais para
 * impedir escapes por ".." e symlink. O usuário pode copiar explicitamente para o workspace
 * um arquivo que deseja disponibilizar ao agente.
 * @returns {string|null} mensagem de bloqueio ou null
 */
function foraDoProjetoParaConvidado(p, raiz = process.cwd()) {
  const base = caminhoReal(raiz);
  const alvo = caminhoReal(p);
  if (alvo === base || alvo.startsWith(base + path.sep)) return null;
  return `Bloqueado: ferramentas de leitura da IA só acessam arquivos dentro do projeto (${base}). Copie para o projeto apenas o arquivo que deseja compartilhar.`;
}

const MSG_SEGREDO =
  'Bloqueado: este arquivo (ou o destino deste link) pode guardar credenciais, tokens ou chaves privadas e não pode ser lido por ferramentas do modelo. ' +
  'Para ver a configuração do Gemini-Code, peça ao usuário para rodar "gemini-code config show" (mostra mascarado).';

module.exports = { caminhoReal, mesmoInode, isProtected, isSecret, dentroDePastaProtegida, dentroDeMetadataGit, verificadorDeSegredos, foraDoProjetoParaConvidado, isSecretName, MSG_SEGREDO };
