#!/usr/bin/env node
'use strict';

// Auditoria estática local e não invasiva. Não faz requisições de rede,
// não executa arquivos do projeto e não testa sistemas externos.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const JSON_OUTPUT = process.argv.includes('--json');
const SKIP = new Set(['.git', 'node_modules', 'coverage', 'dist', 'build', '.next']);
const EXTENSIONS = new Set(['.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx', '.html', '.yml', '.yaml', '.sh', '.py']);
const RULES = [
  { id: 'JS-EVAL', severity: 'high', re: /\beval\s*\(/g, message: 'Uso de eval: pode executar texto não confiável.' },
  { id: 'JS-FUNCTION', severity: 'medium', re: /\bnew\s+Function\s*\(/g, message: 'Construtor Function: cria código dinamicamente.' },
  { id: 'DOM-INNERHTML', severity: 'medium', re: /\.innerHTML\s*=/g, message: 'Atribuição a innerHTML: confira escape/sanitização.' },
  { id: 'PROC-EXEC', severity: 'high', re: /\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*\(/g, message: 'Execução de processo: confira argumentos e origem dos dados.' },
  { id: 'SECRET-LITERAL', severity: 'critical', re: /\b(?:api[_-]?key|secret|access[_-]?token|password)\b\s*[:=]\s*['"][A-Za-z0-9_./+=-]{16,}['"]/gi, message: 'Possível segredo literal no código; não exibe o valor.' },
  { id: 'TLS-DISABLED', severity: 'high', re: /\b(?:rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0)\b/g, message: 'Verificação TLS aparentemente desativada.' },
  { id: 'BIND-ALL', severity: 'medium', re: /\b(?:listen|host)\s*[:(][^;\n]{0,100}(?:0\.0\.0\.0|::)['"]/g, message: 'Possível serviço exposto em todas as interfaces.' }
];

function walk(dir, files = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') && ent.name !== '.github') continue;
    if (ent.isDirectory()) {
      if (!SKIP.has(ent.name)) walk(path.join(dir, ent.name), files);
    } else if (ent.isFile() && EXTENSIONS.has(path.extname(ent.name).toLowerCase())) {
      files.push(path.join(dir, ent.name));
    }
  }
  return files;
}

if (process.argv.includes('--help')) {
  console.log('Uso: node scripts/defensive-audit.js [pasta] [--json]');
  process.exit(0);
}
if (!fs.existsSync(ROOT) || !fs.statSync(ROOT).isDirectory()) {
  console.error('Diretório de análise inválido.');
  process.exit(2);
}

const findings = [];
for (const file of walk(ROOT)) {
  let content;
  try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
  const lines = content.split(/\r?\n/);
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (let i = 0; i < lines.length; i++) {
      if (rule.re.test(lines[i])) {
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
}
const result = {
  mode: 'static-local-only',
  files_scanned: walkCount(ROOT),
  findings,
  note: 'Heurísticas podem gerar falsos positivos e não substituem revisão humana, testes dinâmicos autorizados ou scanners especializados.'
};
function walkCount(root) { return walk(root, []).length; }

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
