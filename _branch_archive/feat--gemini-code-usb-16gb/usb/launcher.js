'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const permissions = require('./permissions');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(__dirname, 'manifest.json');
const URL = 'http://127.0.0.1:4177';

function readManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
}

function validateLayout(root = ROOT) {
  const required = [
    'package.json',
    path.join('cyber-web', 'server.js'),
    path.join('cyber-web', 'public', 'index.html'),
    path.join('cyber-web', 'public', 'app.js'),
    path.join('cyber-web', 'public', 'style.css'),
    path.join('usb', 'manager.js'),
    path.join('usb', 'modules.js'),
    path.join('usb', 'permissions.js'),
    path.join('usb', 'api-builder.js'),
    path.join('usb', 'doctor.js'),
    path.join('usb', 'content-manager.js'),
    path.join('usb', 'resources.json'),
    path.join('usb', 'device-optimizer.js'),
  ];
  const missing = required.filter(file => !fs.existsSync(path.join(root, file)));
  return { ok: missing.length === 0, missing };
}

function getPlatform(platform = process.platform, env = process.env) {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'macos';
  if (platform === 'android') return 'android';
  if (platform === 'linux') {
    return env.TERMUX_VERSION || env.PREFIX?.includes('com.termux')
      ? 'termux'
      : 'linux';
  }
  return 'unsupported';
}

function checkEnvironment(root = ROOT) {
  const manifest = readManifest();
  const layout = validateLayout(root);
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const platform = getPlatform();
  let freeBytes = null;
  try {
    const stats = fs.statfsSync(root);
    freeBytes = stats.bavail * stats.bsize;
  } catch {}
  return {
    ok: layout.ok && nodeMajor >= manifest.runtime.nodeMajor && manifest.platforms.includes(platform),
    platform,
    node: process.versions.node,
    requiredNode: manifest.runtime.nodeMajor,
    missing: layout.missing,
    freeBytes,
  };
}

function openBrowser(platform) {
  if (platform === 'android' || platform === 'termux' || platform === 'unsupported') return;
  let command;
  let args;
  if (platform === 'windows') {
    command = process.env.COMSPEC || 'cmd.exe';
    args = ['/d', '/s', '/c', 'start "" ' + URL];
  } else if (platform === 'macos') {
    command = 'open';
    args = [URL];
  } else {
    command = 'xdg-open';
    args = [URL];
  }
  try {
    const child = spawn(command, args, { stdio: 'ignore', detached: true, windowsHide: true });
    child.once('error', () => process.stdout.write('Abra manualmente: ' + URL + os.EOL));
    child.unref();
  } catch {
    process.stdout.write('Abra manualmente: ' + URL + os.EOL);
  }
}

function start() {
  const status = checkEnvironment();
  if (!status.ok) {
    process.stderr.write('Não foi possível iniciar o Gemini-Code USB.\n');
    if (status.missing.length) process.stderr.write('Arquivos ausentes: ' + status.missing.join(', ') + '\n');
    if (Number(process.versions.node.split('.')[0]) < status.requiredNode) {
      process.stderr.write('Node.js ' + status.requiredNode + ' ou superior é necessário.\n');
    }
    if (status.platform === 'unsupported') process.stderr.write('Sistema operacional não suportado.\n');
    process.exitCode = 1;
    return;
  }

  try {
    permissions.requirePermission('start_local_server');
  } catch (error) {
    process.stderr.write('[PERMISSÃO] ' + error.message + '\n');
    process.stderr.write('Autorize antes de iniciar: node usb/manager.js allow start_local_server\n');
    process.exitCode = 1;
    return;
  }

  process.stdout.write('Gemini-Code USB · ' + status.platform + '\n');
  process.stdout.write('Node.js ' + status.node + ' · painel local ' + URL + '\n');
  process.stdout.write('Nenhum comando oculto será executado. Feche este terminal para encerrar.\n');

  const server = spawn(process.execPath, [path.join(ROOT, 'cyber-web', 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, GEMINI_CYBER_HOST: '127.0.0.1' },
    stdio: 'inherit',
    shell: false,
  });

  let stopping = false;
  const stop = signal => {
    if (stopping) return;
    stopping = true;
    if (server.exitCode === null && !server.killed) server.kill(signal || 'SIGTERM');
  };
  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));
  server.once('error', error => {
    process.stderr.write('Falha ao iniciar o servidor: ' + error.message + '\n');
    process.exitCode = 1;
  });
  server.once('exit', (code, signal) => {
    if (!stopping && code !== 0) process.exitCode = code || 1;
    if (signal && !stopping) process.stderr.write('Servidor encerrado por sinal: ' + signal + '\n');
  });

  if (status.platform !== 'android' && status.platform !== 'termux') {
    const timer = setTimeout(() => openBrowser(status.platform), 1200);
    timer.unref?.();
  }
}

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const result = checkEnvironment();
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exitCode = result.ok ? 0 : 1;
  } else {
    start();
  }
}

module.exports = { ROOT, URL, readManifest, validateLayout, getPlatform, checkEnvironment };
