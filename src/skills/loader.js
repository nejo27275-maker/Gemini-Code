// src/skills/loader.js
// Skills = pastas com um SKILL.md descrevendo boas práticas/instruções para
// um tipo de tarefa (igual ao formato usado pelo Claude Code). O agente lê
// só o título+descrição de cada skill no prompt do sistema, e usa a
// ferramenta "read_skill" para carregar o conteúdo completo quando precisar.
// v0.84.0 (junção dos ramos): a leitura segura do ramo cyber-external-benchmarks (arquivo regular, sem link nem
// hard link, com limite de tamanho por skill e no total) e a busca pelo nome e pela pasta da skill (v0.45.1).
'use strict';

const fs = require('fs');
const path = require('path');
const { SKILLS_DIR } = require('../config');

const MAX_SKILL_FILE_BYTES = 128 * 1024; // um SKILL.md é texto; maior que isso não cabe no contexto
const MAX_SKILL_TOTAL_BYTES = 2 * 1024 * 1024;
const MAX_SKILLS = 100;

function parseFrontMatter(content) {
  // v0.3.10: aceita CRLF (SKILL.md editado no Windows/sincronizado) e BOM; antes o front matter era ignorado.
  content = content.replace(/^\uFEFF/, '');
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: content };
  const meta = {};
  const linhas = match[1].split(/\r?\n/);
  for (let i = 0; i < linhas.length; i++) {
    const line = linhas[i];
    if (/^\s/.test(line)) continue; // continuação de um bloco já lido
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    let valor = line.slice(idx + 1).trim();
    // v0.46.0: bloco do YAML ("description: >" ou "|", com as linhas seguintes recuadas) — antes a descrição
    // virava só ">" e o agente não sabia para que servia a skill (engenharia-agente vinha assim)
    if (/^[>|][+-]?$/.test(valor)) {
      const bloco = [];
      while (i + 1 < linhas.length && (/^\s+\S/.test(linhas[i + 1]) || linhas[i + 1].trim() === '')) bloco.push(linhas[++i].trim());
      valor = valor.startsWith('|') ? bloco.join('\n').trim() : bloco.join(' ').replace(/\s+/g, ' ').trim();
    } else if (/^(["']).*\1$/.test(valor)) {
      valor = valor.slice(1, -1);
    }
    meta[line.slice(0, idx).trim()] = valor;
  }
  return { meta, body: content.slice(match[0].length) };
}

/**
 * Lê apenas um arquivo regular e limitado. lstat + O_NOFOLLOW evitam que uma
 * skill use symlink para importar arquivos externos ou segredos para o prompt.
 */
function lerArquivoSkillSeguro(arquivo, maxBytes = MAX_SKILL_FILE_BYTES) {
  let fd;
  try {
    const antes = fs.lstatSync(arquivo);
    if (antes.isSymbolicLink() || !antes.isFile() || antes.nlink > 1 || antes.size > maxBytes) return null;

    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
    fd = fs.openSync(arquivo, flags);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink > 1 || stat.size > maxBytes) return null;

    const conteudo = fs.readFileSync(fd, 'utf8');
    if (Buffer.byteLength(conteudo, 'utf8') > maxBytes) return null;
    return conteudo;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* descritor já fechado */ }
    }
  }
}

function listSkills(extraDirs = []) {
  const dirs = [SKILLS_DIR, ...(Array.isArray(extraDirs) ? extraDirs : [])];
  const skills = [];
  let totalBytes = 0;

  for (const dir of dirs) {
    if (skills.length >= MAX_SKILLS || totalBytes >= MAX_SKILL_TOTAL_BYTES) break;

    let raiz;
    try {
      const stat = fs.lstatSync(dir);
      if (stat.isSymbolicLink() || !stat.isDirectory()) continue;
      raiz = fs.realpathSync(dir);
    } catch {
      continue; // não existe / sem permissão
    }

    let entries;
    try {
      entries = fs.readdirSync(raiz, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (skills.length >= MAX_SKILLS || totalBytes >= MAX_SKILL_TOTAL_BYTES) break;
      if (!entry.isDirectory()) continue;

      const skillDir = path.join(raiz, entry.name);
      const skillFile = path.join(skillDir, 'SKILL.md');
      try {
        const stat = fs.lstatSync(skillDir);
        if (stat.isSymbolicLink() || !stat.isDirectory()) continue;
      } catch {
        continue;
      }

      // um SKILL.md ilegível, link ou grande demais não entra (nem derruba o prompt do sistema)
      const restante = MAX_SKILL_TOTAL_BYTES - totalBytes;
      const conteudo = lerArquivoSkillSeguro(skillFile, Math.min(MAX_SKILL_FILE_BYTES, restante));
      if (conteudo === null) continue;

      totalBytes += Buffer.byteLength(conteudo, 'utf8');
      const { meta } = parseFrontMatter(conteudo);
      skills.push({
        name: meta.name || entry.name,
        description: meta.description || '(sem descrição)',
        path: skillFile,
      });
    }
  }
  return skills;
}

function readSkill(skillPath) {
  if (typeof skillPath !== 'string' || !skillPath.trim() || path.basename(skillPath) !== 'SKILL.md') {
    throw new Error('Caminho de skill inválido: informe um arquivo SKILL.md.');
  }
  const { isSecret, MSG_SEGREDO } = require('../tools/protectedPaths');
  if (isSecret(skillPath)) throw new Error(MSG_SEGREDO);

  const conteudo = lerArquivoSkillSeguro(skillPath);
  if (conteudo === null) {
    throw new Error('Skill não pôde ser lida: arquivo inexistente, não regular, link simbólico ou acima do limite de 128 KB.');
  }
  return parseFrontMatter(conteudo).body.trim();
}

/** As pastas de skills que o read_skill aceita: as instaladas (~/.gemini-code/skills) e as do projeto. */
function pastasPermitidas(cwd = process.cwd()) {
  return [path.join(cwd, 'skills'), path.join(cwd, '.gemini-code', 'skills')];
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

/**
 * v0.45.1: o modelo passava a PASTA da skill (EISDIR cru) ou só o NOME ("engenharia-agente"). Agora: pasta com
 * SKILL.md vale; nome sem barra procura entre as skills conhecidas. Devolve o caminho do arquivo, ou null.
 */
function resolverSkill(pedido, conhecidas) {
  const p = path.resolve(pedido);
  try {
    const st = fs.statSync(p);
    if (st.isFile()) return p;
    if (st.isDirectory() && fs.existsSync(path.join(p, 'SKILL.md'))) return path.join(p, 'SKILL.md');
  } catch { /* não existe: tenta pelo nome */ }
  if (/[\\/]/.test(pedido)) return null;
  const nome = pedido.trim().toLowerCase();
  const achada = conhecidas.find((s) => s.name.toLowerCase() === nome || path.basename(path.dirname(s.path)).toLowerCase() === nome);
  return achada ? achada.path : null;
}

const declarations = [
  {
    name: 'read_skill',
    description: 'Lê o conteúdo completo de uma skill pelo caminho do SKILL.md.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' } },
      required: ['path'],
    },
  },
];

async function execute(name, args) {
  if (name !== 'read_skill') throw new Error(`Ferramenta de skill desconhecida: ${name}`);
  if (typeof args.path !== 'string' || !args.path) return 'Erro: read_skill precisa de "path" (caminho do SKILL.md).';
  // read_skill lê qualquer caminho: sem isto, era outro jeito de ler os segredos.
  const { isSecret, foraDoProjetoParaConvidado, MSG_SEGREDO } = require('../tools/protectedPaths');
  if (isSecret(args.path)) return MSG_SEGREDO;
  // Convidado: só skills instaladas (~/.gemini-code/skills) ou do projeto.
  const fora = foraDoProjetoParaConvidado(args.path) && foraDoProjetoParaConvidado(args.path, SKILLS_DIR);
  if (fora) return fora;
  const conhecidas = listSkills(pastasPermitidas());
  const arquivo = resolverSkill(args.path, conhecidas);
  if (!arquivo) {
    const nomes = listSkills().map((s) => s.name);
    return `Erro: skill não encontrada: ${args.path}${nomes.length ? ` (instaladas: ${nomes.join(', ')})` : ''}`;
  }
  // o caminho resolvido (pasta -> SKILL.md, nome -> arquivo) passa pelas mesmas travas
  if (isSecret(arquivo)) return MSG_SEGREDO;
  const foraR = foraDoProjetoParaConvidado(arquivo) && foraDoProjetoParaConvidado(arquivo, SKILLS_DIR);
  if (foraR) return foraR;
  // v0.84.0 (do ramo): só uma SKILL.md descoberta numa pasta de skills permitida — o read_skill não é outro read_file
  if (!conhecidas.some((s) => real(s.path) === real(arquivo))) {
    let tamanho = 0;
    try { tamanho = fs.statSync(arquivo).size; } catch { /* sem stat: a mensagem de sempre */ }
    const numaPasta = [SKILLS_DIR, ...pastasPermitidas()].some((d) => real(path.dirname(path.dirname(arquivo))) === real(d));
    if (numaPasta && path.basename(arquivo) === 'SKILL.md' && tamanho > MAX_SKILL_FILE_BYTES) {
      return `Erro: ${args.path} tem ${tamanho} bytes — grande demais para uma skill (máximo ${MAX_SKILL_FILE_BYTES}).`;
    }
    return 'Bloqueado: read_skill só pode ler SKILL.md descoberta em uma pasta de skills permitida (as instaladas, skills/ ou .gemini-code/skills do projeto).';
  }
  try {
    return readSkill(arquivo);
  } catch (e) {
    return `Erro: ${e.message}`;
  }
}

module.exports = {
  listSkills,
  readSkill,
  declarations,
  execute,
  MAX_SKILL_FILE_BYTES,
  MAX_SKILL_TOTAL_BYTES,
  MAX_SKILLS,
};
