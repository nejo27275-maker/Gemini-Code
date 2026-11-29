'use strict';

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { ROOT, readManifest, checkEnvironment } = require('./launcher');
const { inspectModules } = require('./modules');
const permissions = require('./permissions');

function checkPort(port = 4177, host = '127.0.0.1') {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', error => resolve({ available: false, code: error.code || 'ERROR' }));
    server.listen(port, host, () => server.close(() => resolve({ available: true })));
  });
}

async function diagnose(root = ROOT) {
  const manifest = readManifest();
  const environment = checkEnvironment(root);
  const modules = inspectModules(root);
  const requiredMissing = modules.filter(item => item.required && !item.available);
  const optionalMissing = modules.filter(item => !item.required && !item.available);
  const packagePath = path.join(root, 'package.json');
  let packageJson = null;
  let packageError = null;
  try {
    packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  } catch (error) {
    packageError = error.message;
  }
  const dependencyChecks = Object.keys(packageJson?.dependencies || {}).map(name => ({
    name,
    installed: fs.existsSync(path.join(root, 'node_modules', name, 'package.json')),
  }));
  const port = await checkPort(Number(process.env.GEMINI_CYBER_PORT || 4177));
  const permissionState = permissions.read();
  const checks = [
    { id: 'runtime', ok: environment.ok, detail: 'Node.js e estrutura básica' },
    { id: 'required-modules', ok: requiredMissing.length === 0, detail: requiredMissing.length ? requiredMissing.map(x => x.id).join(', ') : 'Todos presentes' },
    { id: 'package-json', ok: !packageError, detail: packageError || 'package.json válido' },
    { id: 'dependencies', ok: dependencyChecks.every(x => x.installed), detail: dependencyChecks.filter(x => !x.installed).map(x => x.name).join(', ') || 'Dependências declaradas presentes' },
    { id: 'local-port', ok: port.available, detail: port.available ? 'Porta disponível em 127.0.0.1' : 'Porta ocupada (' + port.code + ')' },
    { id: 'permissions', ok: permissions.SCOPES.every(scope => typeof permissionState[scope] === 'boolean'), detail: 'Permissões explícitas verificadas' },
  ];
  return {
    ok: checks.every(item => item.ok),
    name: manifest.name,
    platform: environment.platform,
    node: environment.node,
    freeBytes: environment.freeBytes,
    checks,
    optionalModulesMissing: optionalMissing.map(item => item.id),
    note: 'O diagnóstico é somente leitura; não instala, baixa, altera permissões nem inicia serviços.',
  };
}

if (require.main === module) {
  diagnose().then(result => {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (!result.ok) process.exitCode = 1;
  }).catch(error => {
    process.stderr.write('[ERRO] ' + error.message + '\n');
    process.exitCode = 1;
  });
}

module.exports = { checkPort, diagnose };
