'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const STORE = path.join(os.homedir(), '.gemini-code', 'usb', 'permissions.json');
const SCOPES = Object.freeze([
  'start_local_server',
  'create_local_api',
  'access_usb_storage',
]);
const DENY_BY_DEFAULT = Object.freeze(Object.fromEntries(SCOPES.map(scope => [scope, false])));

function read() {
  try {
    const data = JSON.parse(fs.readFileSync(STORE, 'utf8'));
    return { ...DENY_BY_DEFAULT, ...Object.fromEntries(SCOPES.map(scope => [scope, data[scope] === true])) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Não foi possível ler as permissões; nenhuma alteração foi feita.', { cause: error });
    return { ...DENY_BY_DEFAULT };
  }
}

function write(value) {
  const dir = path.dirname(STORE);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
  const temp = STORE + '.' + process.pid + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    fs.chmodSync(temp, 0o600);
    fs.renameSync(temp, STORE);
    fs.chmodSync(STORE, 0o600);
  } finally {
    try { if (fs.existsSync(temp)) fs.unlinkSync(temp); } catch {}
  }
}

function set(scope, allowed) {
  if (!SCOPES.includes(scope)) throw new Error('Permissão desconhecida: ' + scope);
  if (typeof allowed !== 'boolean') throw new Error('A permissão deve ser true ou false.');
  const current = read();
  current[scope] = allowed;
  write(current);
  return current;
}

function requirePermission(scope) {
  if (!SCOPES.includes(scope)) throw new Error('Permissão desconhecida: ' + scope);
  if (!read()[scope]) throw new Error('Permissão negada: ' + scope + '. Autorize explicitamente antes de continuar.');
  return true;
}

module.exports = { SCOPES, DENY_BY_DEFAULT, read, set, requirePermission };
