'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const { URL } = require('node:url');
const { loadManifest } = require('./modules');
const permissions = require('./permissions');

const ROOT = path.resolve(__dirname, '..');
const CATALOG_FILE = path.join(__dirname, 'resources.json');
const INDEX_NAME = '.gemini-code-content.json';
const MODEL_DIR = 'models';
const GIB = 1024 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 60000;

function allowedHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'huggingface.co' ||
    host.endsWith('.huggingface.co') ||
    host === 'hf.co' ||
    host.endsWith('.hf.co');
}

function validateResource(resource) {
  if (!resource || typeof resource !== 'object' || Array.isArray(resource)) {
    throw new Error('Item de catálogo inválido.');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(String(resource.id || ''))) {
    throw new Error('ID de recurso inválido.');
  }
  if (typeof resource.name !== 'string' || !resource.name.trim()) {
    throw new Error('Nome de recurso ausente.');
  }
  if (resource.format !== 'gguf') {
    throw new Error('Formato não permitido. Somente modelos GGUF podem ser instalados.');
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.gguf$/i.test(String(resource.fileName || ''))) {
    throw new Error('Nome de arquivo GGUF inválido.');
  }
  let source;
  try {
    source = new URL(resource.sourceUrl);
  } catch {
    throw new Error('URL de origem inválida.');
  }
  if (source.protocol !== 'https:' || source.username || source.password || !allowedHost(source.hostname)) {
    throw new Error('A origem precisa ser HTTPS em um domínio permitido do Hugging Face.');
  }
  if (!/^[a-f0-9]{64}$/i.test(String(resource.sha256 || ''))) {
    throw new Error('SHA-256 do catálogo inválido.');
  }
  if (!Number.isSafeInteger(resource.sizeEstimateBytes) || resource.sizeEstimateBytes <= 0) {
    throw new Error('Tamanho estimado inválido.');
  }
  if (!Number.isSafeInteger(resource.maxBytes) ||
      resource.maxBytes < resource.sizeEstimateBytes ||
      resource.maxBytes > 16 * GIB) {
    throw new Error('Limite máximo de download inválido.');
  }
  if (typeof resource.license !== 'string' || !resource.license.trim() ||
      typeof resource.licenseUrl !== 'string' || !resource.licenseUrl.startsWith('https://')) {
    throw new Error('Licença e endereço da licença são obrigatórios.');
  }
  return resource;
}

function loadCatalog(file = CATALOG_FILE) {
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.resources)) {
    throw new Error('Formato do catálogo de conteúdo não reconhecido.');
  }
  const seen = new Set();
  catalog.resources.forEach(item => {
    validateResource(item);
    if (seen.has(item.id)) throw new Error('ID duplicado no catálogo: ' + item.id);
    seen.add(item.id);
  });
  return catalog;
}

function resolveTargetDirectory(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error('Informe a pasta raiz do pendrive.');
  }
  const absolute = path.resolve(input);
  const stat = fs.statSync(absolute);
  if (!stat.isDirectory()) throw new Error('O destino precisa ser uma pasta existente.');
  return fs.realpathSync(absolute);
}

function directoryBytes(directory) {
  if (!fs.existsSync(directory)) return 0;
  const rootStat = fs.lstatSync(directory);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new Error('A pasta de modelos não pode ser link simbólico nem arquivo.');
  }
  let total = 0;
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) total += fs.statSync(full).size;
    }
  }
  return total;
}

function availableBytes(directory) {
  if (typeof fs.statfsSync !== 'function') return null;
  try {
    const stats = fs.statfsSync(directory);
    return Number(stats.bavail) * Number(stats.bsize);
  } catch {
    return null;
  }
}

// v0.93.0: `espacoLivre` (para os testes) troca a leitura do disco: o teste do planejamento dependia do espaço livre da
// máquina que roda a suíte (550 MiB no /tmp) e falhava num ambiente pequeno, sem nada de errado no código.
function makePlan(id, targetInput, { espacoLivre = availableBytes } = {}) {
  const catalog = loadCatalog();
  const resource = catalog.resources.find(item => item.id === id);
  if (!resource) throw new Error('Recurso não encontrado no catálogo: ' + id);

  const target = resolveTargetDirectory(targetInput);
  const modelsPath = path.join(target, MODEL_DIR);
  if (fs.existsSync(modelsPath)) {
    const stat = fs.lstatSync(modelsPath);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error('O destino models/ não é uma pasta segura.');
    }
  }
  const destination = path.join(modelsPath, resource.fileName);
  if (fs.existsSync(destination)) throw new Error('O arquivo já existe; nada será sobrescrito.');

  const manifest = loadManifest();
  const budgetGiB = Number(manifest.content?.budgetGiB || manifest.targetStorageGiB || 16);
  const budgetBytes = Math.floor(budgetGiB * GIB);
  const usedBytes = directoryBytes(modelsPath);
  const livre = espacoLivre(target);
  const freeBytes = Number.isFinite(livre) && livre >= 0 ? livre : null;

  if (usedBytes + resource.maxBytes > budgetBytes) {
    throw new Error('O limite máximo deste modelo ultrapassaria o orçamento de conteúdo de ' + budgetGiB + ' GiB.');
  }
  if (freeBytes !== null && freeBytes < resource.maxBytes) {
    // v0.93.0: diz quanto precisa e quanto há (antes, só "insuficiente": não dava para saber quanto liberar)
    throw new Error('Espaço livre insuficiente para o limite máximo seguro do download: o arquivo pode chegar a ' +
      formatBytes(resource.maxBytes) + ' e há ' + formatBytes(freeBytes) + ' livres nesse destino. Libere espaço ou escolha outro.');
  }

  return {
    id: resource.id,
    name: resource.name,
    fileName: resource.fileName,
    license: resource.license,
    licenseUrl: resource.licenseUrl,
    sourceUrl: resource.sourceUrl,
    sha256: resource.sha256,
    sizeEstimateBytes: resource.sizeEstimateBytes,
    maxBytes: resource.maxBytes,
    target,
    destination,
    budgetBytes,
    usedBytes,
    freeBytes,
    remainingBudgetBytes: budgetBytes - usedBytes,
  };
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return 'desconhecido';
  if (bytes >= GIB) return (bytes / GIB).toFixed(2) + ' GiB';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MiB';
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KiB';
  return String(bytes) + ' bytes';
}


function getStorageStatus(targetInput) {
  const target = resolveTargetDirectory(targetInput);
  const modelsPath = path.join(target, MODEL_DIR);
  const usedBytes = directoryBytes(modelsPath);
  // Conta arquivos regulares em toda a pasta indicada, sem seguir links simbólicos.
  const directoryStoredBytes = directoryBytes(target);
  const freeBytes = availableBytes(target);
  const manifest = loadManifest();
  const budgetGiB = Number(manifest.content?.budgetGiB || manifest.targetStorageGiB || 16);
  const budgetBytes = Math.floor(budgetGiB * GIB);
  const resources = loadCatalog().resources.map(resource => {
    const filePath = path.join(modelsPath, resource.fileName);
    let actualBytes = 0;
    let present = false;
    if (fs.existsSync(filePath)) {
      const stat = fs.lstatSync(filePath);
      present = stat.isFile() && !stat.isSymbolicLink();
      if (present) actualBytes = stat.size;
    }
    return { id: resource.id, name: resource.name, present, actualBytes, estimatedBytes: resource.sizeEstimateBytes };
  });
  return {
    target,
    budgetBytes,
    budget: formatBytes(budgetBytes),
    modelsStoredBytes: usedBytes,
    modelsStored: formatBytes(usedBytes),
    directoryStoredBytes,
    directoryStored: formatBytes(directoryStoredBytes),
    percentOfBudget: Math.min(100, Number(((usedBytes / budgetBytes) * 100).toFixed(2))),
    remainingBudgetBytes: Math.max(0, budgetBytes - usedBytes),
    freeBytes,
    freeSpace: freeBytes === null ? 'indisponível' : formatBytes(freeBytes),
    resources,
    reachesBudget: usedBytes >= budgetBytes
  };
}

function requestResponse(urlText, redirects = 0) {
  const url = new URL(urlText);
  if (url.protocol !== 'https:' || url.username || url.password || !allowedHost(url.hostname)) {
    return Promise.reject(new Error('Redirecionamento para uma origem não permitida.'));
  }
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'Gemini-Code-USB/1.0' } }, response => {
      const status = Number(response.statusCode || 0);
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = response.headers.location;
        response.resume();
        if (!location || redirects >= MAX_REDIRECTS) {
          reject(new Error('Redirecionamento inválido ou limite excedido.'));
          return;
        }
        const nextUrl = new URL(location, url).toString();
        requestResponse(nextUrl, redirects + 1).then(resolve, reject);
        return;
      }
      if (status !== 200) {
        response.resume();
        reject(new Error('Download recusado pelo servidor (HTTP ' + status + ').'));
        return;
      }
      resolve(response);
    });
    request.setTimeout(REQUEST_TIMEOUT_MS, () => {
      request.destroy(new Error('Tempo limite do download excedido.'));
    });
    request.once('error', reject);
  });
}

async function downloadAndVerify(resource, temporaryPath) {
  const response = await requestResponse(resource.sourceUrl);
  const contentLength = Number(response.headers['content-length'] || 0);
  if (contentLength && contentLength > resource.maxBytes) {
    response.destroy();
    throw new Error('O servidor anunciou um arquivo maior que o limite permitido.');
  }

  const hash = crypto.createHash('sha256');
  let receivedBytes = 0;
  const verifier = new Transform({
    transform(chunk, encoding, callback) {
      receivedBytes += chunk.length;
      if (receivedBytes > resource.maxBytes) {
        callback(new Error('O download ultrapassou o limite máximo permitido.'));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    },
  });

  try {
    await pipeline(
      response,
      verifier,
      fs.createWriteStream(temporaryPath, { flags: 'wx', mode: 0o600 })
    );
  } catch (error) {
    try { fs.unlinkSync(temporaryPath); } catch {}
    throw error;
  }

  const actualSha256 = hash.digest('hex');
  if (receivedBytes === 0 || actualSha256.toLowerCase() !== resource.sha256.toLowerCase()) {
    try { fs.unlinkSync(temporaryPath); } catch {}
    throw new Error('Falha na verificação SHA-256. O arquivo parcial foi removido.');
  }
  return { bytes: receivedBytes, sha256: actualSha256 };
}

function readIndex(target) {
  const indexPath = path.join(target, INDEX_NAME);
  if (!fs.existsSync(indexPath)) return { schemaVersion: 1, installed: [] };
  const stat = fs.lstatSync(indexPath);
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('Índice de conteúdo inválido.');
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  if (index.schemaVersion !== 1 || !Array.isArray(index.installed)) {
    throw new Error('Índice de conteúdo não reconhecido.');
  }
  return index;
}

function writeIndex(target, index) {
  const indexPath = path.join(target, INDEX_NAME);
  const temporaryIndex = indexPath + '.' + process.pid + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temporaryIndex, JSON.stringify(index, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
  try {
    fs.renameSync(temporaryIndex, indexPath);
  } catch (error) {
    try { fs.unlinkSync(temporaryIndex); } catch {}
    throw error;
  }
}

async function installResource(id, targetInput, options = {}) {
  const requirePermission = typeof options.requirePermission === 'function'
    ? options.requirePermission
    : permissions.requirePermission;
  requirePermission('access_usb_storage');

  if (typeof options.confirm !== 'function') {
    throw new Error('A instalação exige confirmação explícita.');
  }
  const plan = makePlan(id, targetInput);
  const accepted = await options.confirm(plan);
  if (accepted !== true) return { cancelled: true };

  const modelsPath = path.join(plan.target, MODEL_DIR);
  if (!fs.existsSync(modelsPath)) fs.mkdirSync(modelsPath, { recursive: false });
  const modelsStat = fs.lstatSync(modelsPath);
  if (modelsStat.isSymbolicLink() || !modelsStat.isDirectory()) {
    throw new Error('A pasta models/ mudou e não é mais um destino seguro.');
  }
  const finalPath = path.join(modelsPath, plan.fileName);
  const temporaryPath = finalPath + '.part';
  if (fs.existsSync(finalPath) || fs.existsSync(temporaryPath)) {
    throw new Error('O arquivo de destino ou uma transferência parcial já existe.');
  }

  let installedPath = null;
  try {
    const verified = await downloadAndVerify(plan, temporaryPath);
    const actualUsedBytes = directoryBytes(modelsPath);
    if (actualUsedBytes > plan.budgetBytes) {
      throw new Error('O tamanho real ultrapassaria o orçamento de conteúdo; o arquivo temporário será descartado.');
    }
    fs.renameSync(temporaryPath, finalPath);
    installedPath = finalPath;

    const index = readIndex(plan.target);
    index.installed = index.installed.filter(item => item.id !== plan.id);
    index.installed.push({
      id: plan.id,
      name: plan.name,
      fileName: plan.fileName,
      bytes: verified.bytes,
      sha256: verified.sha256,
      license: plan.license,
      installedAt: new Date().toISOString(),
    });
    writeIndex(plan.target, index);
    return { ...verified, path: finalPath, id: plan.id, name: plan.name };
  } catch (error) {
    try { fs.unlinkSync(temporaryPath); } catch {}
    if (installedPath) {
      try { fs.unlinkSync(installedPath); } catch {}
    }
    throw error;
  }
}

async function askForConfirmation(plan) {
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error('A instalação requer um terminal interativo para confirmar o download.');
  }
  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    stdout.write('\nRecurso: ' + plan.name + '\n');
    stdout.write('Arquivo: ' + plan.fileName + '\n');
    stdout.write('Tamanho estimado: ' + formatBytes(plan.sizeEstimateBytes) + '\n');
    stdout.write('Licença: ' + plan.license + '\n');
    stdout.write('Destino: ' + plan.destination + '\n');
    stdout.write('Fonte HTTPS: ' + plan.sourceUrl + '\n');
    stdout.write('SHA-256 esperado: ' + plan.sha256 + '\n');
    stdout.write('Nada será executado. O arquivo será apenas salvo em models/.\n');
    const answer = await rl.question('Digite INSTALAR para confirmar: ');
    return answer.trim() === 'INSTALAR';
  } finally {
    rl.close();
  }
}

function listResources() {
  const catalog = loadCatalog();
  return catalog.resources.map(item => ({
    id: item.id,
    name: item.name,
    format: item.format,
    estimatedSize: formatBytes(item.sizeEstimateBytes),
    license: item.license,
    sourceUrl: item.sourceUrl,
  }));
}

function usage() {
  stdout.write([
    'Gemini-Code USB Content Manager',
    '  node usb/content-manager.js list',
    '  node usb/content-manager.js status <pasta-do-pendrive>',
    '  node usb/content-manager.js plan <pasta-do-pendrive>',
    '  node usb/content-manager.js install <id> <pasta-do-pendrive>',
    '',
    'A instalação exige permissão access_usb_storage, confirmação interativa e validação SHA-256.',
    'Somente arquivos GGUF de origens HTTPS aprovadas são aceitos.',
    'O planejamento reserva o limite máximo do arquivo, não apenas a estimativa.',
  ].join('\n') + '\n');
}

async function run(args = process.argv.slice(2)) {
  const [command, first, second] = args;
  if (command === 'list') {
    stdout.write(JSON.stringify(listResources(), null, 2) + '\n');
    return;
  }
  if (command === 'status') {
    if (!first) throw new Error('Informe a pasta do pendrive.');
    stdout.write(JSON.stringify(getStorageStatus(first), null, 2) + '\n');
    return;
  }
  if (command === 'plan') {
    if (!first) throw new Error('Informe a pasta do pendrive.');
    const target = resolveTargetDirectory(first);
    const manifest = loadManifest();
    const budgetGiB = Number(manifest.content?.budgetGiB || manifest.targetStorageGiB || 16);
    const modelPath = path.join(target, MODEL_DIR);
    const used = directoryBytes(modelPath);
    const free = availableBytes(target);
    const resources = loadCatalog().resources.map(item => ({
      id: item.id,
      name: item.name,
      estimatedSize: formatBytes(item.sizeEstimateBytes),
      maximumDownloadSize: formatBytes(item.maxBytes),
      fitsBudget: used + item.maxBytes <= budgetGiB * GIB,
      fitsFreeSpace: free === null ? null : free >= item.maxBytes,
      alreadyPresent: fs.existsSync(path.join(modelPath, item.fileName)),
    }));
    stdout.write(JSON.stringify({
      target,
      budget: budgetGiB + ' GiB',
      modelsAlreadyStored: formatBytes(used),
      freeSpace: free === null ? 'não disponível neste sistema' : formatBytes(free),
      resources,
      note: 'O plano não baixa nem grava arquivos.',
    }, null, 2) + '\n');
    return;
  }
  if (command === 'install') {
    if (!first || !second) throw new Error('Uso: install <id> <pasta-do-pendrive>');
    const result = await installResource(first, second, { confirm: askForConfirmation });
    if (result.cancelled) {
      stdout.write('Instalação cancelada; nenhum arquivo foi instalado.\n');
      return;
    }
    stdout.write(JSON.stringify({
      success: true,
      id: result.id,
      path: result.path,
      bytes: formatBytes(result.bytes),
      sha256: result.sha256,
    }, null, 2) + '\n');
    return;
  }
  usage();
  if (command) process.exitCode = 2;
}

if (require.main === module) {
  run().catch(error => {
    process.stderr.write('[ERRO] ' + error.message + '\n');
    process.exitCode = 1;
  });
}

module.exports = {
  ROOT,
  MODEL_DIR,
  GIB,
  allowedHost,
  validateResource,
  loadCatalog,
  resolveTargetDirectory,
  directoryBytes,
  availableBytes,
  makePlan,
  formatBytes,
  getStorageStatus,
  installResource,
  listResources,
  run,
};
