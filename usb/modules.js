'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST = path.join(__dirname, 'manifest.json');

function loadManifest() {
  const data = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  if (!Array.isArray(data.modules)) throw new Error('Manifesto sem catálogo de módulos.');
  return data;
}

function resolveInside(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)) {
    throw new Error('Caminho de módulo inválido.');
  }
  const base = path.resolve(root);
  const target = path.resolve(base, relative);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error('O caminho do módulo sai da pasta do projeto.');
  }
  return target;
}

function inspectModules(root = ROOT) {
  return loadManifest().modules.map(module => {
    const target = resolveInside(root, module.path);
    const exists = fs.existsSync(target);
    let bytes = 0;
    if (exists) {
      const stat = fs.statSync(target);
      if (stat.isFile()) bytes = stat.size;
      else if (stat.isDirectory()) {
        const stack = [target];
        while (stack.length) {
          const current = stack.pop();
          for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const full = path.join(current, entry.name);
            if (entry.isSymbolicLink()) continue;
            if (entry.isDirectory()) stack.push(full);
            else if (entry.isFile()) bytes += fs.statSync(full).size;
          }
        }
      }
    }
    return {
      id: module.id,
      path: module.path,
      required: Boolean(module.required),
      available: exists,
      bytes,
      installMode: module.download || 'bundled',
    };
  });
}

function verifySha256(file, expected) {
  if (!/^[a-f0-9]{64}$/i.test(String(expected || ''))) {
    throw new Error('SHA-256 esperado inválido.');
  }
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  return { ok: hash.toLowerCase() === expected.toLowerCase(), actual: hash };
}

module.exports = { ROOT, loadManifest, resolveInside, inspectModules, verifySha256 };
