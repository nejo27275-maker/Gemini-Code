// src/skills/loader.js
// Skills = pastas com um SKILL.md descrevendo boas práticas/instruções para
// um tipo de tarefa. Metadados são resumidos no prompt; o corpo é lido sob demanda.
'use strict';

const fs = require('fs');
const path = require('path');
const { SKILLS_DIR } = require('../config');

const MAX_SKILL_FILE_BYTES = 128 * 1024;
const MAX_SKILL_TOTAL_BYTES = 2 * 1024 * 1024;
const MAX_SKILLS = 100;

function parseFrontMatter(content) {
  content = content.replace(/^\uFEFF/, '');
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: content };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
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
      continue;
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
  if (name !== 'read_skill') throw new Error('Ferramenta de skill desconhecida: ' + name);
  if (typeof args.path !== 'string' || !args.path) return 'Erro: read_skill precisa de "path".';
  const { isSecret, foraDoProjetoParaConvidado, MSG_SEGREDO } = require('../tools/protectedPaths');
  if (isSecret(args.path)) return MSG_SEGREDO;
  if (!fs.existsSync(args.path)) return 'Erro: skill não encontrada: ' + args.path;
  const fora = foraDoProjetoParaConvidado(args.path) &&
    foraDoProjetoParaConvidado(args.path, SKILLS_DIR);
  if (fora) return fora;

  const skillsDoProjeto = path.join(process.cwd(), 'skills');
  const skillsOcultasDoProjeto = path.join(process.cwd(), '.gemini-code', 'skills');
  const reconhecida = listSkills([skillsDoProjeto, skillsOcultasDoProjeto])
    .some((skill) => path.resolve(skill.path) === path.resolve(args.path));
  if (!reconhecida) {
    return 'Bloqueado: read_skill só pode ler SKILL.md descoberta em uma pasta de skills permitida.';
  }
  return readSkill(args.path);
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