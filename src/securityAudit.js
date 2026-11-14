// Auditoria estática defensiva de configurações comuns de projeto.
// Não executa scripts, não acessa a rede e não altera arquivos.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { scanSecrets } = require('./securityScan');

const MAX_CONFIG_BYTES = 256 * 1024;
const MAX_WORKFLOWS = 100;
const ACTION_SHA = /^[a-f0-9]{40}$/i;
const SEVERIDADE = { critica: 0, alta: 1, media: 2, baixa: 3, informativa: 4 };

function dentroDaRaiz(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function lerArquivoRegular(root, relative, warnings) {
  const absolute = path.resolve(root, relative);
  if (!dentroDaRaiz(root, absolute)) {
    warnings.push(relative + ': caminho fora da pasta analisada; arquivo ignorado.');
    return null;
  }

  let fd;
  try {
    const linkStat = fs.lstatSync(absolute);
    if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
      warnings.push(relative + ': não é um arquivo regular; arquivo ignorado.');
      return null;
    }

    const real = fs.realpathSync(absolute);
    if (!dentroDaRaiz(root, real)) {
      warnings.push(relative + ': destino fora da pasta analisada; arquivo ignorado.');
      return null;
    }

    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
    fd = fs.openSync(real, flags);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      warnings.push(relative + ': tipo de arquivo mudou durante a leitura; arquivo ignorado.');
      return null;
    }
    if (stat.size > MAX_CONFIG_BYTES) {
      warnings.push(relative + ': excede o limite de ' + MAX_CONFIG_BYTES + ' bytes; verificação incompleta.');
      return null;
    }
    return fs.readFileSync(fd, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    warnings.push(relative + ': não foi possível ler (' + (error.code || 'erro de leitura') + ').');
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* descritor já fechado */ }
    }
  }
}

function adicionar(findings, finding) {
  findings.push(finding);
}

function auditarPacote(root, findings, warnings, checked) {
  const raw = lerArquivoRegular(root, 'package.json', warnings);
  if (raw === null) return null;

  checked.push('package.json');
  let pkg;
  try {
    pkg = JSON.parse(raw);
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error('manifesto não é objeto');
  } catch {
    adicionar(findings, {
      id: 'CFG-NODE-001', severity: 'alta', confidence: 'alta',
      file: 'package.json', line: 1,
      title: 'Manifesto package.json inválido',
      recommendation: 'Corrija o JSON e valide o manifesto antes de instalar dependências.'
    });
    return null;
  }

  const engineRange = typeof pkg.engines?.node === 'string' ? pkg.engines.node.trim() : '';
  const engineMatch = engineRange.match(/^(?:>=|>|~|\^)?\s*v?(\d+)/);
  const requiredNodeMajor = engineMatch ? Number(engineMatch[1]) : null;

  const deps = ['dependencies', 'devDependencies', 'optionalDependencies']
    .reduce((total, key) => total + Object.keys(pkg[key] || {}).length, 0);
  if (deps > 0) {
    const lockfiles = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock'];
    const hasRegularLockfile = lockfiles.some((name) => {
      try {
        const file = path.join(root, name);
        const stat = fs.lstatSync(file);
        return stat.isFile() && !stat.isSymbolicLink() && dentroDaRaiz(root, fs.realpathSync(file));
      } catch { return false; }
    });
    if (!hasRegularLockfile) {
      adicionar(findings, {
        id: 'SUPPLY-CHAIN-001', severity: 'media', confidence: 'alta',
        file: 'package.json', line: 1,
        title: 'Dependências sem lockfile detectado',
        recommendation: 'Gere e versione o lockfile do gerenciador utilizado para tornar instalações reproduzíveis.'
      });
    }
  }

  const scripts = pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
  for (const hook of ['preinstall', 'install', 'postinstall']) {
    if (typeof scripts[hook] === 'string' && scripts[hook].trim()) {
      adicionar(findings, {
        id: 'SUPPLY-CHAIN-002', severity: 'media', confidence: 'media',
        file: 'package.json', line: 1,
        title: 'Script de ciclo de instalação definido: ' + hook,
        recommendation: 'Revise a origem, o conteúdo e a necessidade do script; mantenha scripts de instalação no menor privilégio.'
      });
    }
  }

  for (const [name, command] of Object.entries(scripts)) {
    if (typeof command === 'string' && /\b(?:curl|wget)\b[^;\n]*\|\s*(?:sudo\s+)?(?:ba)?sh\b/i.test(command)) {
      adicionar(findings, {
        id: 'SUPPLY-CHAIN-003', severity: 'alta', confidence: 'alta',
        file: 'package.json', line: 1,
        title: 'Script "' + name + '" baixa e executa conteúdo remoto',
        recommendation: 'Evite executar conteúdo remoto diretamente; fixe a origem, valide integridade e revise o artefato antes da execução.'
      });
    }
  }
  return Number.isInteger(requiredNodeMajor) ? requiredNodeMajor : null;
}

function listarWorkflows(root, warnings) {
  const relative = '.github/workflows';
  const absolute = path.join(root, relative);
  try {
    const stat = fs.lstatSync(absolute);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      warnings.push(relative + ': diretório ausente, inválido ou link simbólico.');
      return [];
    }
    const real = fs.realpathSync(absolute);
    if (!dentroDaRaiz(root, real)) {
      warnings.push(relative + ': diretório aponta para fora da pasta analisada.');
      return [];
    }
    const entries = fs.readdirSync(real, { withFileTypes: true });
    const linkedWorkflows = entries
      .filter((entry) => entry.isSymbolicLink() && /\.(?:yml|yaml)$/i.test(entry.name));
    if (linkedWorkflows.length) {
      warnings.push(relative + ': workflow(s) em link simbólico ignorado(s): ' + linkedWorkflows.map((entry) => entry.name).join(', ') + '.');
    }
    const files = entries
      .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && /\.(?:yml|yaml)$/i.test(entry.name))
      .map((entry) => path.posix.join(relative, entry.name))
      .sort();
    if (files.length > MAX_WORKFLOWS) {
      warnings.push(relative + ': limite de ' + MAX_WORKFLOWS + ' workflows excedido; verificação incompleta.');
      return files.slice(0, MAX_WORKFLOWS);
    }
    return files;
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    warnings.push(relative + ': não foi possível listar (' + (error.code || 'erro de leitura') + ').');
    return [];
  }
}

function auditarWorkflow(file, content, findings) {
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const match = lines[index].match(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/);
    if (!match) continue;
    const action = match[1].replace(/^['"]|['"]$/g, '');
    if (action.startsWith('./') || action.startsWith('docker://')) continue;

    const at = action.lastIndexOf('@');
    const ref = at >= 0 ? action.slice(at + 1) : '';
    if (!ACTION_SHA.test(ref)) {
      adicionar(findings, {
        id: 'CI-ACTION-001', severity: 'media', confidence: 'alta',
        file, line: index + 1,
        title: 'GitHub Action sem SHA imutável: ' + (action.split('@')[0]),
        recommendation: 'Fixe a Action em um SHA completo de 40 caracteres e mantenha a versão legível em comentário.'
      });
    }
  }

  if (/^\s*permissions\s*:\s*write-all\b/im.test(content)) {
    adicionar(findings, {
      id: 'CI-PERM-001', severity: 'alta', confidence: 'alta',
      file, line: 1,
      title: 'Workflow concede write-all ao GITHUB_TOKEN',
      recommendation: 'Substitua write-all por permissões mínimas explícitas no workflow ou em cada job.'
    });
  } else if (/^\s*permissions\s*:\s*read-all\b/im.test(content)) {
    adicionar(findings, {
      id: 'CI-PERM-003', severity: 'media', confidence: 'alta',
      file, line: 1,
      title: 'Workflow concede read-all ao GITHUB_TOKEN',
      recommendation: 'Prefira permissões explícitas somente para os recursos que cada job realmente precisa ler.'
    });
  } else if (!/^\s{0,6}permissions\s*:/m.test(content)) {
    adicionar(findings, {
      id: 'CI-PERM-002', severity: 'media', confidence: 'alta',
      file, line: 1,
      title: 'Workflow sem bloco permissions explícito',
      recommendation: 'Declare permissões mínimas para GITHUB_TOKEN no nível do workflow e amplie por job somente quando necessário.'
    });
  }

  if (/^\s*pull_request_target\s*:/m.test(content)) {
    const checkoutUntrusted = /uses:\s*actions\/checkout@[^\s#]+[\s\S]{0,500}?ref:\s*\$\{\{\s*github\.event\.pull_request\.head\.(?:sha|ref)/i.test(content);
    adicionar(findings, {
      id: 'CI-PRTARGET-001', severity: checkoutUntrusted ? 'alta' : 'media',
      confidence: checkoutUntrusted ? 'alta' : 'media',
      file, line: 1,
      title: checkoutUntrusted
        ? 'Workflow usa pull_request_target para obter código do PR'
        : 'Workflow usa o evento privilegiado pull_request_target',
      recommendation: 'Revise cuidadosamente permissões, checkout, artefatos e execução de código externo. Prefira pull_request para validar código não confiável.'
    });
  }
}

function auditarDockerfile(root, findings, warnings, checked, requiredNodeMajor) {
  const raw = lerArquivoRegular(root, 'Dockerfile', warnings);
  if (raw === null) return;
  checked.push('Dockerfile');

  const dockerLines = raw.split(/\r?\n/);
  const hasPackageLock = ['package-lock.json', 'npm-shrinkwrap.json'].some((name) => {
    try {
      const stat = fs.lstatSync(path.join(root, name));
      return stat.isFile() && !stat.isSymbolicLink();
    } catch { return false; }
  });
  const hasNpmCi = dockerLines.some((line) => /^\s*RUN\s+.*\bnpm\s+ci\b/i.test(line));
  if (hasPackageLock && !hasNpmCi) {
    for (let index = 0; index < dockerLines.length; index++) {
      if (/^\s*RUN\s+.*\bnpm\s+install\b/i.test(dockerLines[index])) {
        adicionar(findings, {
          id: 'CONTAINER-NPM-001', severity: 'media', confidence: 'media',
          file: 'Dockerfile', line: index + 1,
          title: 'Dockerfile usa npm install apesar de existir lockfile',
          recommendation: 'Prefira npm ci para instalar exatamente as versões bloqueadas no package-lock.json.'
        });
      }
    }
  }

  if (Number.isInteger(requiredNodeMajor)) {
    const lines = raw.split(/\r?\n/);
    for (let index = 0; index < lines.length; index++) {
      const match = lines[index].match(/^\s*FROM\s+(?:--platform=\S+\s+)?(?:[^\s/]+\/)*node:(\d+)(?:[.@_-]|$)/i);
      if (match && Number(match[1]) < requiredNodeMajor) {
        adicionar(findings, {
          id: 'RUNTIME-NODE-001', severity: 'media', confidence: 'alta',
          file: 'Dockerfile', line: index + 1,
          title: 'Imagem Node ' + match[1] + ' abaixo do mínimo ' + requiredNodeMajor + ' declarado em package.json',
          recommendation: 'Atualize a imagem base para uma versão Node compatível com engines.node e valide a imagem no CI.'
        });
      }
    }
  }

  // USER de uma etapa anterior não se aplica automaticamente após um novo FROM.
  let effectiveUser = null;
  for (const line of raw.split(/\r?\n/)) {
    if (/^\s*FROM\s+/i.test(line)) effectiveUser = null;
    const match = line.match(/^\s*USER\s+(.+?)\s*$/i);
    if (match) effectiveUser = match[1].trim();
  }
  if (!effectiveUser) {
    adicionar(findings, {
      id: 'CONTAINER-001', severity: 'media', confidence: 'media',
      file: 'Dockerfile', line: 1,
      title: 'Dockerfile não declara usuário não privilegiado',
      recommendation: 'Avalie criar um usuário sem privilégios e declarar USER antes de iniciar a aplicação.'
    });
  } else if (/^(?:root|0)(?:\s|$)/i.test(effectiveUser)) {
    adicionar(findings, {
      id: 'CONTAINER-002', severity: 'media', confidence: 'alta',
      file: 'Dockerfile', line: 1,
      title: 'Dockerfile termina configurado para execução como root',
      recommendation: 'Use um usuário dedicado sem privilégios quando a aplicação permitir.'
    });
  }
}

function auditProject(root = process.cwd()) {
  const workspace = fs.realpathSync(path.resolve(root));
  if (!fs.statSync(workspace).isDirectory()) throw new Error('Informe uma pasta de projeto válida.');

  const findings = [];
  const warnings = [];
  const checked = [];

  try {
    const secrets = scanSecrets(workspace);
    checked.push('secret-scan:' + secrets.scannedFiles + ' arquivos');
    for (const item of secrets.findings) {
      adicionar(findings, {
        id: 'SECRET-001', severity: 'alta', confidence: 'media',
        file: item.file, line: item.line,
        title: 'Possível ' + item.type + ' detectado',
        recommendation: 'Confirme se o valor é uma credencial real; se for, revogue/rotacione e remova-o do histórico conforme o processo de resposta a segredos.'
      });
    }
    // Ausência de achados só significa "limpo" quando o scanner conseguiu
    // percorrer toda a área que declara analisar. Não esconda links, arquivos
    // grandes, erros de leitura ou limites de cobertura.
    for (const warning of secrets.warnings || []) {
      warnings.push('Scanner de segredos: ' + warning);
    }
    if (secrets.complete === false && !(secrets.warnings || []).length) {
      warnings.push('Scanner de segredos: cobertura incompleta sem detalhe adicional.');
    }
  } catch (error) {
    warnings.push('Scanner de segredos incompleto: ' + error.message);
  }

  const requiredNodeMajor = auditarPacote(workspace, findings, warnings, checked);

  const workflows = listarWorkflows(workspace, warnings);
  for (const file of workflows) {
    const content = lerArquivoRegular(workspace, file, warnings);
    if (content === null) continue;
    checked.push(file);
    auditarWorkflow(file, content, findings);
  }

  auditarDockerfile(workspace, findings, warnings, checked, requiredNodeMajor);

  findings.sort((a, b) =>
    (SEVERIDADE[a.severity] ?? 9) - (SEVERIDADE[b.severity] ?? 9)
    || a.file.localeCompare(b.file)
    || a.line - b.line
    || a.id.localeCompare(b.id)
  );

  const counts = Object.fromEntries(Object.keys(SEVERIDADE).map((severity) => [
    severity, findings.filter((item) => item.severity === severity).length
  ]));

  return {
    root: workspace,
    type: 'static-project-security-audit',
    complete: warnings.length === 0,
    checked,
    findings,
    counts,
    warnings,
    summary: findings.length + ' achado(s) para revisão; ' + warnings.length + ' aviso(s) de cobertura. Esta auditoria estática não certifica que o projeto é seguro.'
  };
}

module.exports = { auditProject, MAX_CONFIG_BYTES, MAX_WORKFLOWS };
