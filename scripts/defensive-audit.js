#!/usr/bin/env node
'use strict';

// Auditoria estática local e não invasiva. Não faz requisições de rede,
// não executa arquivos do projeto e não testa sistemas externos.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const JSON_OUTPUT = process.argv.includes('--json');
const SKIP = new Set([
  '.git', 'node_modules', 'coverage', 'dist', 'build', '.next',
  '.turbo', '.cache', 'vendor', '_branch_archive'
]);
const EXTENSIONS = new Set([
  '.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx', '.html',
  '.yml', '.yaml', '.sh', '.py', '.json', '.jsonc',
  '.toml', '.ini', '.conf', '.properties', '.xml', '.tf'
]);
const SPECIAL_FILES = new Set(['.env', '.npmrc', '.pypirc']);
const LOCK_FILES = new Set([
  'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml',
  'yarn.lock', 'bun.lockb', 'bun.lock'
]);
const RULES = [
  { id: 'JS-EVAL', severity: 'high', re: /\beval\s*\(/g, message: 'Uso de eval: pode executar texto não confiável.' },
  { id: 'JS-FUNCTION', severity: 'medium', re: /\bnew\s+Function\s*\(/g, message: 'Construtor Function: cria código dinamicamente.' },
  { id: 'DOM-INNERHTML', severity: 'medium', re: /\.innerHTML\s*=/g, message: 'Atribuição a innerHTML: confira escape/sanitização.' },
  // Execução de processos é comum em CLIs; o achado exige revisão, mas não reprova sozinho.
  { id: 'PROC-EXEC', severity: 'medium', re: /\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*\(/g, message: 'Execução de processo: confira argumentos e origem dos dados.' },
  { id: 'TLS-DISABLED', severity: 'high', re: /\b(?:rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0)\b/g, message: 'Verificação TLS aparentemente desativada.' },
  { id: 'BIND-ALL', severity: 'medium', re: /\b(?:listen|host)\s*[:(][^;\n]{0,100}(?:0\.0\.0\.0|::)['"]/g, message: 'Possível serviço exposto em todas as interfaces.' }
];

const SECRET_PATTERNS = [
  // Strings explícitas em JavaScript, JSON, TOML e configurações semelhantes.
  /["']?(?:api[_-]?(?:key|token)|client[_-]?secret|(?:access|auth)[_-]?token|secret[_-]?access[_-]?key|access[_-]?key[_-]?id|secret|token|password|passwd|private[_-]?key)["']?\s*[:=]\s*["']([A-Za-z0-9_./+=-]{16,})["']/gi,
  // Valores sem aspas em .env/.npmrc/.pypirc e arquivos de configuração de texto.
  /^\s*(?:export\s+)?_?(?:[A-Za-z0-9]+[_-])*(?:api[_-]?(?:key|token)|client[_-]?secret|(?:access|auth)[_-]?token|secret[_-]?access[_-]?key|access[_-]?key[_-]?id|secret|token|password|passwd|private[_-]?key)\s*[:=]\s*([A-Za-z0-9_./+=-]{16,})\s*(?:#.*)?$/i
];

function isCandidateFile(name) {
  if (LOCK_FILES.has(name)) return false;
  if (SPECIAL_FILES.has(name) || name === '.env' || name.startsWith('.env.')) return true;
  return EXTENSIONS.has(path.extname(name).toLowerCase());
}

function walk(dir, files = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isSymbolicLink()) continue;
    if (ent.isDirectory()) {
      if (ent.name.startsWith('.') && ent.name !== '.github') continue;
      if (!SKIP.has(ent.name)) walk(full, files);
    } else if (ent.isFile() && isCandidateFile(ent.name)) {
      files.push(full);
    }
  }
  return files;
}

// Valores de mentira: pelo começo (em inglês e, desde a v0.84.0, em português, a língua dos testes deste projeto) ou
// por um marcador como palavra inteira em qualquer posição (entre - _ . / + = ou nas pontas). Só marcadores que nenhuma
// chave de verdade traz: o "test" fica só no começo, porque "sk_test_..." é uma chave de verdade (a do modo de teste).
const PLACEHOLDER_INICIO = /^(?:your|replace|example|dummy|fake|test|change[-_]?me|placeholder|seu|sua|troque|exemplo|ficticio|ficticia|falso|falsa|teste|mentira|errado|errada)(?:[-_]|$)/i;
const PLACEHOLDER_PALAVRA = /(?:^|[-_./+=])(?:ficticio|ficticia|falso|falsa|fake|mentira|dummy|placeholder|exemplo|example|teste|errado|errada)(?=$|[-_./+=])/i;
function isPlaceholder(value) {
  return PLACEHOLDER_INICIO.test(value) || PLACEHOLDER_PALAVRA.test(value);
}
// Uma linha marcada de propósito, com o motivo ao lado (um vetor público de documentação, por exemplo): fica de fora
// de todas as regras. A marca aparece na revisão do código, como qualquer outra linha.
const IGNORAR_LINHA = /auditoria-defensiva:\s*ignorar\b/;

if (process.argv.includes('--help')) {
  console.log('Uso: node scripts/defensive-audit.js [pasta] [--json]');
  process.exit(0);
}
if (!fs.existsSync(ROOT) || !fs.statSync(ROOT).isDirectory()) {
  console.error('Diretório de análise inválido.');
  process.exit(2);
}

const files = walk(ROOT);
const findings = [];
for (const file of files) {
  let content;
  try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
  const lines = content.split(/\r?\n/);
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (let i = 0; i < lines.length; i++) {
      if (rule.re.test(lines[i]) && !IGNORAR_LINHA.test(lines[i])) {
        findings.push({
          rule: rule.id,
          severity: rule.severity,
          file: path.relative(ROOT, file).split(path.sep).join('/'),
          line: i + 1,
          message: rule.message
        });
      }
      rule.re.lastIndex = 0;
    }
  }
  for (let i = 0; i < lines.length; i++) {
    for (const pattern of SECRET_PATTERNS) {
      pattern.lastIndex = 0;
      const match = pattern.exec(lines[i]);
      if (match && !isPlaceholder(match[1] || '') && !IGNORAR_LINHA.test(lines[i])) {
        findings.push({
          rule: 'SECRET-LITERAL',
          severity: 'high',
          file: path.relative(ROOT, file).split(path.sep).join('/'),
          line: i + 1,
          message: 'Possível segredo literal no código/configuração; o valor nunca é exibido.'
        });
      }
    }
  }
}
const result = {
  mode: 'static-local-only',
  files_scanned: files.length,
  findings,
  note: 'Heurísticas podem gerar falsos positivos e não substituem revisão humana, testes dinâmicos autorizados ou scanners especializados.'
};

if (JSON_OUTPUT) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log('GEMINI-CODE — AUDITORIA DEFENSIVA LOCAL');
  console.log('Arquivos analisados:', result.files_scanned);
  console.log('Achados:', findings.length);
  for (const f of findings) console.log('[' + f.severity.toUpperCase() + '] ' + f.rule + ' ' + f.file + ':' + f.line + ' — ' + f.message);
  console.log(result.note);
}
if (findings.some(f => f.severity === 'critical' || f.severity === 'high')) process.exitCode = 1;
