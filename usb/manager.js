'use strict';

const path = require('node:path');
const { checkEnvironment } = require('./launcher');
const modules = require('./modules');
const permissions = require('./permissions');
const { buildApi } = require('./api-builder');

function usage() {
  process.stdout.write([
    'Gemini-Code USB Manager',
    '  node usb/manager.js status',
    '  node usb/manager.js modules',
    '  node usb/manager.js permissions',
    '  node usb/manager.js allow <scope>',
    '  node usb/manager.js deny <scope>',
    '  node usb/manager.js create-api <new-folder>',
    '',
    'Permissões disponíveis: ' + permissions.SCOPES.join(', '),
  ].join('\n') + '\n');
}

function run(args = process.argv.slice(2)) {
  const [command, first, second] = args;
  if (command === 'status') {
    process.stdout.write(JSON.stringify(checkEnvironment(), null, 2) + '\n');
    return;
  }
  if (command === 'modules') {
    process.stdout.write(JSON.stringify(modules.inspectModules(), null, 2) + '\n');
    return;
  }
  if (command === 'permissions') {
    process.stdout.write(JSON.stringify(permissions.read(), null, 2) + '\n');
    return;
  }
  if (command === 'allow' || command === 'deny') {
    const result = permissions.set(first, command === 'allow');
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    return;
  }
  if (command === 'create-api') {
    if (!first) throw new Error('Informe uma pasta nova para a API, por exemplo ./minha-api-local.');
    const result = buildApi(path.resolve(first));
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    return;
  }
  usage();
  if (command) process.exitCode = 2;
}

if (require.main === module) {
  try { run(); }
  catch (error) {
    process.stderr.write('[ERRO] ' + error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { run, usage };
