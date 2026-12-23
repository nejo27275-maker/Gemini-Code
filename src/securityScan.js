// Scanner heuristico de segredos: informa arquivo/linha/tipo, nunca o valor detectado.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_FILES = 20000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FINDINGS = 1000;
const MAX_WARNINGS = 1000;
const SKIP_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '.gemini-code', 'vendor']);
const RULES = [
  { name: 'chave privada', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { name: 'token GitHub', regex: /\b(?:gh[pousr]_[A-Za-z0-9_]{25,}|github_pat_[A-Za-z0-9_]{25,})\b/g },
  { name: 'chave Google API', regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g }, // v0.82.0: nem toda chave tem 39
  { name: 'chave Google API (AQ.)', regex: /\bAQ\.(?=(?:[0-9A-Za-z_-]|\.[0-9A-Za-z_-]){20})[0-9A-Za-z_.-]+/g }, // v0.84.0: as chaves novas
  { name: 'chave OpenAI', regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{28,}\b/g }, // também a da Anthropic (sk-ant-), a do OpenRouter (sk-or-) e a do DeepSeek
  { name: 'chave Groq', regex: /\bgsk_[A-Za-z0-9]{20,}\b/g }, // v0.100.0
  { name: 'chave xAI', regex: /\bxai-[A-Za-z0-9]{20,}\b/g }, // v0.100.0
  // v0.107.0: Perplexity, NVIDIA, Cerebras, Hugging Face e o gateway da Vercel (as mesmas de segredos-nucleo.js)
  { name: 'chave de IA', regex: /\b(?:pplx-|nvapi-|csk-|hf_|vck_)[A-Za-z0-9]{20,}\b/g },
  { name: 'chave AWS', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'token Slack', regex: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g },
  // v0.75.0: a string de conexão de um banco com a senha dentro (a do MongoDB Atlas é a mais colada em código)
  { name: 'string de conexão com senha', regex: /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|mariadb|rediss?|amqps?):\/\/[^\s:@/"'`]+:([^\s@"'`]{3,})@/gi, group: 1 },
  { name: 'chave Stripe', regex: /\b[sr]k_live_[0-9A-Za-z]{16,}\b/g },
  { name: 'segredo em atribuição', regex: /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|secret)\b\s*[:=]\s*["']([A-Za-z0-9/+_.=-]{24,})["']/gi, group: 1 },
];
const PLACEHOLDER = /(?:your[_ -]?|replace|example|placeholder|changeme|change[_ -]?me|process\.env|os\.environ|dummy|fake|test[_ -]?secret|<[^>]*>|\$\{|^(?:senha|password|pass|usuario|user|secret|segredo)$|exemplo|sua[_ -]senha)/i;

function adicionarAviso(warnings, texto) {
  if (warnings.length < MAX_WARNINGS) warnings.push(texto);
}

function dentroDaRaiz(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

// Symlinks, unreadable files and files above the size limit are not silently
// treated as clean: they make coverage incomplete. Known dependency/build
// folders are intentionally excluded and listed in SKIP_DIRS.
function walk(root) {
  const output = [];
  const warnings = [];
  let limiteAtingido = false;

  function visit(dir) {
    if (limiteAtingido) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      adicionarAviso(warnings, path.relative(root, dir) + ': diretório não pôde ser listado (' + (error.code || 'erro') + ').');
      return;
    }

    for (const entry of entries) {
      if (limiteAtingido) break;
      const absolute = path.join(dir, entry.name);
      const relative = path.relative(root, absolute);

      if (entry.isSymbolicLink()) {
        adicionarAviso(warnings, relative + ': link simbólico ignorado para não sair da pasta analisada.');
        continue;
      }
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) visit(absolute);
        continue;
      }
      if (!entry.isFile()) continue;

      let stat;
      try {
        stat = fs.lstatSync(absolute);
      } catch (error) {
        adicionarAviso(warnings, relative + ': metadados não puderam ser lidos (' + (error.code || 'erro') + ').');
        continue;
      }
      if (!stat.isFile() || stat.isSymbolicLink()) {
        adicionarAviso(warnings, relative + ': arquivo mudou de tipo durante a listagem; ignorado.');
        continue;
      }
      if (stat.size > MAX_FILE_BYTES) {
        adicionarAviso(warnings, relative + ': excede o limite de ' + MAX_FILE_BYTES + ' bytes; não foi analisado.');
        continue;
      }
      if (output.length >= MAX_FILES) {
        adicionarAviso(warnings, 'Limite de ' + MAX_FILES + ' arquivos excedido; a cobertura foi interrompida.');
        limiteAtingido = true;
        break;
      }
      output.push(absolute);
    }
  }

  visit(root);
  return { files: output, warnings, warningsTruncated: warnings.length >= MAX_WARNINGS };
}

function lerArquivoSeguro(root, absolute) {
  let fd;
  try {
    const real = fs.realpathSync(absolute);
    if (!dentroDaRaiz(root, real)) {
      return { content: null, warning: 'destino fora da pasta analisada; arquivo ignorado.' };
    }

    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0);
    fd = fs.openSync(absolute, flags);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return { content: null, warning: 'não é um arquivo regular; arquivo ignorado.' };
    if (stat.size > MAX_FILE_BYTES) return { content: null, warning: 'excede o limite de tamanho durante a leitura; arquivo ignorado.' };

    // Leia no máximo MAX_FILE_BYTES + 1 bytes. A verificação posterior do
    // tamanho detecta arquivos que cresceram enquanto eram analisados.
    const buffer = Buffer.alloc(Math.min(MAX_FILE_BYTES + 1, Math.max(1, stat.size + 1)));
    let bytesRead = 0;
    while (bytesRead < buffer.length) {
      const count = fs.readSync(fd, buffer, bytesRead, buffer.length - bytesRead, bytesRead);
      if (count === 0) break;
      bytesRead += count;
    }
    const after = fs.fstatSync(fd);
    if (bytesRead > MAX_FILE_BYTES || after.size > MAX_FILE_BYTES || bytesRead !== after.size) {
      return { content: null, warning: 'mudou de tamanho durante a leitura ou ultrapassou o limite; arquivo ignorado.' };
    }
    return { content: buffer.subarray(0, bytesRead).toString('utf8'), warning: null };
  } catch (error) {
    return { content: null, warning: 'não pôde ser lido (' + (error.code || 'erro de leitura') + ').' };
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* descritor já fechado */ }
    }
  }
}

/**
 * As regras num texto só (v0.106.0): devolve { findings: [{ file, line, type }], truncated } — onde e de que tipo,
 * NUNCA o valor achado. Puro (não lê disco): o scanSecrets usa por arquivo e a versão web usa com os arquivos que a
 * pessoa escolheu no navegador. `max`: quantos achados no máximo (o resto marca truncated).
 */
function acharNoTexto(content, file = '', { max = MAX_FINDINGS } = {}) {
  const findings = [];
  let truncated = false;
  if (typeof content !== 'string' || content.includes('\0')) return { findings, truncated }; // binário não vira texto
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const rule of RULES) {
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(line)) !== null) {
        const candidate = rule.group ? match[rule.group] : match[0];
        if (!candidate || PLACEHOLDER.test(candidate)) continue;
        if (findings.length < max) findings.push({ file, line: idx + 1, type: rule.name });
        else truncated = true;
        break; // no máximo uma ocorrência por regra/linha
      }
    }
  });
  return { findings, truncated };
}

function scanSecrets(root = process.cwd()) {
  const workspace = fs.realpathSync(path.resolve(root));
  if (!fs.statSync(workspace).isDirectory()) throw new Error('Informe uma pasta de projeto válida.');

  const walked = walk(workspace);
  const warnings = [...walked.warnings];
  const findings = [];
  let scannedFiles = 0;
  let findingsTruncated = false;

  for (const absolute of walked.files) {
    const relative = path.relative(workspace, absolute);
    const loaded = lerArquivoSeguro(workspace, absolute);
    if (loaded.warning) {
      adicionarAviso(warnings, relative + ': ' + loaded.warning);
      continue;
    }
    scannedFiles++;
    const content = loaded.content;
    const r = acharNoTexto(content, relative, { max: MAX_FINDINGS - findings.length });
    findings.push(...r.findings);
    if (r.truncated) findingsTruncated = true;
  }

  if (findingsTruncated) adicionarAviso(warnings, 'Limite de ' + MAX_FINDINGS + ' achados exibidos atingido; existem mais ocorrências.');
  if (walked.warningsTruncated) adicionarAviso(warnings, 'Limite de avisos de cobertura atingido; podem existir itens adicionais não analisados.');

  const complete = warnings.length === 0 && !findingsTruncated;
  return {
    root: workspace,
    scannedFiles,
    findings,
    truncatedFindings: findingsTruncated,
    complete,
    warnings,
    summary: findings.length
      ? findings.length + ' ocorrência(s) potencial(is); revisão manual necessária.'
      : complete
        ? 'Nenhum padrão conhecido detectado. Isso não garante ausência de segredos.'
        : 'Nenhum padrão conhecido detectado nos arquivos lidos, mas a cobertura ficou incompleta.',
  };
}

// As mesmas regras mascaram segredos antes de gravar em log (src/decisionLog.js).
const MASCARAR = [...RULES, { name: 'token Bearer', regex: /\bBearer\s+([A-Za-z0-9._~+/-]{20,}=*)/g, group: 1 }];

function mascararSegredos(texto) {
  if (typeof texto !== 'string' || !texto) return texto;
  let saida = texto;
  for (const regra of MASCARAR) {
    saida = saida.replace(regra.regex, (inteiro, grupo) => {
      const valor = regra.group ? grupo : inteiro;
      if (!valor) return inteiro;
      return inteiro.replace(valor, valor.slice(0, 4) + '…[segredo omitido]');
    });
  }
  return saida;
}

module.exports = { scanSecrets, acharNoTexto, mascararSegredos, MAX_FILES, MAX_FILE_BYTES, MAX_FINDINGS, MAX_WARNINGS, SKIP_DIRS };
