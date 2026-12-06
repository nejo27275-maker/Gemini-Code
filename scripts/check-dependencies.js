#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

function nomeDoPacoteNoLock(caminho, entrada) {
  if (entrada && typeof entrada.name === 'string' && entrada.name) return entrada.name;
  const parte = String(caminho).split('node_modules/').pop().split('/');
  return parte[0] && parte[0].startsWith('@') ? parte.slice(0, 2).join('/') : parte[0];
}

function verificar(packageJson, lock, policy) {
  const erros = [];
  const permitidos = new Set(Array.isArray(policy.allowedPackages) ? policy.allowedPackages : []);
  const registries = Array.isArray(policy.allowedRegistries) ? policy.allowedRegistries : [];
  const diretas = {};
  for (const grupo of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const dependencias = packageJson[grupo] && typeof packageJson[grupo] === 'object' ? packageJson[grupo] : {};
    for (const [nome, versao] of Object.entries(dependencias)) {
      diretas[nome] = versao;
      if (!permitidos.has(nome)) erros.push('Pacote não aprovado na allowlist: ' + nome);
      if (typeof versao !== 'string' || /^(?:file:|link:|workspace:|git:|git\+|https?:|github:|npm:)/i.test(versao)) {
        erros.push('Especificação não reproduzível/externa recusada para ' + nome + ': ' + String(versao));
      }
    }
  }

  const temDependencias = Object.keys(diretas).length > 0;
  if (temDependencias && (!lock || typeof lock !== 'object' || !lock.packages || !lock.packages[''])) {
    erros.push('Dependências precisam de package-lock.json v2/v3 com pacote raiz.');
    return erros;
  }
  if (!temDependencias) return erros;
  if (!Number.isInteger(lock.lockfileVersion) || lock.lockfileVersion < 2) {
    erros.push('Lockfile npm antigo ou inválido; gere package-lock.json v2/v3.');
  }

  const raizLock = lock.packages[''];
  for (const [nome, versao] of Object.entries(diretas)) {
    const declarado = Object.assign({}, raizLock.dependencies, raizLock.devDependencies, raizLock.optionalDependencies)[nome];
    if (declarado !== versao) erros.push('package-lock.json não corresponde ao package.json para ' + nome);
    const lockEntry = lock.packages['node_modules/' + nome];
    if (!lockEntry) erros.push('Pacote direto ausente no lockfile: ' + nome);
  }

  for (const [caminho, entrada] of Object.entries(lock.packages)) {
    if (!caminho.startsWith('node_modules/')) continue;
    const nome = nomeDoPacoteNoLock(caminho, entrada);
    const aprovado = Boolean(nome) && permitidos.has(nome);
    if (!aprovado) erros.push('Dependência transitiva não aprovada na allowlist: ' + (nome || caminho));
    // o script de instalação é avisado mesmo num pacote fora da lista: é o risco que mais pesa (roda no npm install)
    if (entrada.hasInstallScript && !(policy.packagesWithInstallScripts || []).includes(nome)) {
      erros.push('Pacote com script de instalação exige aprovação explícita: ' + (nome || caminho));
    }
    if (!aprovado) continue;
    if (entrada.link) erros.push('Link local no lockfile não permitido: ' + nome);
    if (entrada.resolved) {
      let origem;
      try { origem = new URL(entrada.resolved); } catch { origem = null; }
      if (!origem || origem.protocol !== 'https:' || !registries.includes(origem.origin + '/')) {
        erros.push('Origem de download não aprovada no lockfile: ' + nome);
      }
      if (typeof entrada.integrity !== 'string' || !/^sha(?:256|384|512)-[A-Za-z0-9+/=]+$/.test(entrada.integrity)) {
        erros.push('Integridade criptográfica ausente/inválida no lockfile: ' + nome);
      }
    } else {
      erros.push('Pacote sem URL e integridade verificáveis no lockfile: ' + nome);
    }
  }
  return [...new Set(erros)];
}

function executar(root = process.cwd()) {
  const dir = path.resolve(root);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const lockPath = path.join(dir, 'package-lock.json');
  const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : null;
  const policy = JSON.parse(fs.readFileSync(path.join(dir, 'security', 'dependency-allowlist.json'), 'utf8'));
  return verificar(pkg, lock, policy);
}

if (require.main === module) {
  try {
    const erros = executar(process.argv[2] || process.cwd());
    if (erros.length) {
      console.error('Verificação da cadeia de dependências: BLOQUEADA');
      for (const erro of erros) console.error('- ' + erro);
      process.exitCode = 1;
    } else {
      console.log('Verificação da cadeia de dependências: aprovada (allowlist + lockfile + registry HTTPS + integrity).');
    }
  } catch (erro) {
    console.error('Não foi possível verificar as dependências:', erro.message);
    process.exitCode = 2;
  }
}

module.exports = { nomeDoPacoteNoLock, verificar, executar };
