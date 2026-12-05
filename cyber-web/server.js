'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { criarLimitador } = require('../src/limitador');
const usbModules = require('../usb/modules');
const usbPermissions = require('../usb/permissions');
const { checkEnvironment } = require('../usb/launcher');
const { buildApi } = require('../usb/api-builder');

const HOST = '127.0.0.1';
const PORT = Number(process.env.GEMINI_CYBER_PORT || 4177);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('GEMINI_CYBER_PORT deve ser uma porta entre 1 e 65535.');
const ROOT = path.join(os.homedir(), '.gemini-code', 'cyber');
const DB = path.join(ROOT, 'cases.json');
const PUB = path.join(__dirname, 'public');
const MAX_BODY = 24 * 1024;
const CATEGORIES = new Set(['child_safety_review', 'phishing', 'malware_report', 'fraud', 'harassment', 'other']);
const STATES = new Set(['pending', 'reviewing', 'substantiated', 'not_substantiated', 'referred']);
const apiRateLimit = criarLimitador({ max: 120, janelaMs: 60000, maxChaves: 256 });

function init() {
  fs.mkdirSync(ROOT, { recursive: true, mode: 0o700 });
  fs.chmodSync(ROOT, 0o700);
  if (!fs.existsSync(DB)) {
    const now = new Date().toISOString();
    const initial = ['xvideos.com', 'pornhub.com'].map(domain => ({
      id: crypto.randomUUID(), domain, category: 'child_safety_review',
      reason: 'Auditar publicamente medidas de proteção de menores e controles de idade. A classificação adulta, isoladamente, não comprova infração.',
      state: 'pending', evidence: [], createdAt: now, updatedAt: now,
      notes: 'Caso inicial solicitado pelo proprietário. Nenhuma conclusão foi feita.'
    }));
    save(initial);
  }
}

function readCases() {
  init();
  const data = JSON.parse(fs.readFileSync(DB, 'utf8'));
  if (!Array.isArray(data)) throw new Error('O arquivo de casos está inválido; os dados foram preservados.');
  return data;
}

function save(items) {
  fs.mkdirSync(ROOT, { recursive: true, mode: 0o700 });
  const temp = DB + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(items, null, 2), { mode: 0o600, flag: 'wx' });
    fs.chmodSync(temp, 0o600);
    fs.renameSync(temp, DB);
    fs.chmodSync(DB, 0o600);
  } finally {
    try { if (fs.existsSync(temp)) fs.unlinkSync(temp); } catch {}
  }
}

function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let tooLarge = false;
    req.on('data', chunk => {
      if (tooLarge) return;
      raw += chunk;
      if (Buffer.byteLength(raw) > MAX_BODY) {
        tooLarge = true;
        raw = '';
      }
    });
    req.on('end', () => {
      if (tooLarge) return reject(Object.assign(new Error('Corpo da requisição muito grande.'), { status: 413 }));
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(Object.assign(new Error('JSON inválido.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function parseDomain(value) {
  const input = String(value || '').trim().toLowerCase();
  let host;
  try {
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? new URL(input).hostname : input.split(/[/?#]/)[0].replace(/:\d+$/, '');
  host = candidate.replace(/\.$/, '');
  } catch { throw new Error('Domínio inválido.'); }
  if (host.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Informe um domínio público válido, como exemplo.com.');
  }
  return host;
}

function parseEvidence(value) {
  if (!Array.isArray(value)) throw new Error('Evidências devem ser uma lista.');
  if (value.length > 8) throw new Error('Registre no máximo 8 evidências por caso.');
  return value.map(item => {
    const label = String(item?.label || '').trim().slice(0, 120);
    const rawUrl = String(item?.url || '').trim();
    let url = '';
    if (rawUrl) {
      if (rawUrl.length > 500) throw new Error('O endereço da evidência é muito longo.');
      let parsed;
      try { parsed = new URL(rawUrl); } catch { throw new Error('Endereço de evidência inválido.'); }
      if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
        throw new Error('Evidências devem usar HTTPS e não podem conter credenciais.');
      }
      url = parsed.toString();
    }
    if (!label && !url) throw new Error('Cada evidência precisa de descrição ou endereço.');
    return { label, url };
  });
}

function checkOrigin(req, required = false) {
  const origin = req.headers.origin;
  if (!origin) {
    if (required) throw Object.assign(new Error('Origem ausente; alteração recusada para proteção contra CSRF.'), { status: 403 });
    return;
  }
  let parsed;
  try { parsed = new URL(origin); } catch { throw Object.assign(new Error('Origem não permitida.'), { status: 403 }); }
  if (parsed.username || parsed.password || !['http://127.0.0.1:' + PORT, 'http://localhost:' + PORT].includes(parsed.origin)) {
    throw Object.assign(new Error('Origem não permitida.'), { status: 403 });
  }
  if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') {
    throw Object.assign(new Error('Requisição cross-site recusada.'), { status: 403 });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const hostHeader = String(req.headers.host || '').toLowerCase();
    if (![ '127.0.0.1:' + PORT, 'localhost:' + PORT ].includes(hostHeader)) {
      throw Object.assign(new Error('Host não permitido.'), { status: 403 });
    }
    const hostHeader = String(req.headers.host || '').toLowerCase();
    if (hostHeader !== '127.0.0.1:' + PORT && hostHeader !== 'localhost:' + PORT) {
      return send(res, 421, { error: 'Host não autorizado.' });
    }
    const url = new URL(req.url, 'http://' + HOST + ':' + PORT);
    if (url.pathname.startsWith('/api/')) {
      const ip = req.socket.remoteAddress || 'unknown';
      if (!apiRateLimit.registrar(ip)) return send(res, 429, { error: 'Muitas requisições; aguarde antes de tentar novamente.' });
      checkOrigin(req, ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method));
    }
    if (req.method === 'GET' && url.pathname === '/api/usb/status') {
      return send(res, 200, {
        environment: checkEnvironment(),
        modules: usbModules.inspectModules(),
        permissions: usbPermissions.read(),
        permissionScopes: usbPermissions.SCOPES,
      });
    }
    if (req.method === 'POST' && url.pathname === '/api/usb/permissions') {
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        return send(res, 415, { error: 'Use Content-Type application/json.' });
      }
      const body = await readBody(req);
      if (typeof body.allowed !== 'boolean') return send(res, 400, { error: 'Informe allowed como true ou false.' });
      return send(res, 200, { permissions: usbPermissions.set(body.scope, body.allowed) });
    }
    if (req.method === 'POST' && url.pathname === '/api/usb/api') {
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        return send(res, 415, { error: 'Use Content-Type application/json.' });
      }
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      if (!/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(name)) {
        return send(res, 400, { error: 'Use um nome simples com letras, números, hífen ou sublinhado.' });
      }
      const target = path.join(os.homedir(), 'Gemini-Code-APIs', name);
      return send(res, 201, { api: buildApi(target) });
    }
    if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, { ok: true, service: 'gemini-cyber-local' });
    if (req.method === 'GET' && url.pathname === '/api/cases') return send(res, 200, { cases: readCases() });
    if (req.method === 'POST' && url.pathname === '/api/cases') {
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        return send(res, 415, { error: 'Use Content-Type application/json.' });
      }
      const body = await readBody(req);
      const domain = parseDomain(body.domain);
      const category = CATEGORIES.has(body.category) ? body.category : 'other';
      const reason = String(body.reason || '').trim().slice(0, 1200);
      if (reason.length < 20) return send(res, 400, { error: 'Explique o motivo com pelo menos 20 caracteres.' });
      const items = readCases();
      if (items.some(item => item.domain === domain && item.state !== 'not_substantiated')) {
        return send(res, 409, { error: 'Já existe um caso ativo para esse domínio.' });
      }
      const now = new Date().toISOString();
      const item = {
        id: crypto.randomUUID(), domain, category, reason, state: 'pending',
        evidence: body.evidence === undefined ? [] : parseEvidence(body.evidence),
        createdAt: now, updatedAt: now,
        notes: 'Recebido. Evidências ainda não foram verificadas; nenhuma acusação foi confirmada.'
      };
      items.unshift(item);
      save(items);
      return send(res, 201, { case: item });
    }
    const match = url.pathname.match(/^\/api\/cases\/([0-9a-f-]{36})$/i);
    if (req.method === 'PATCH' && match) {
      checkOrigin(req);
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        return send(res, 415, { error: 'Use Content-Type application/json.' });
      }
      const body = await readBody(req);
      if (!STATES.has(body.state)) return send(res, 400, { error: 'Estado inválido.' });
      const items = readCases();
      const item = items.find(entry => entry.id === match[1]);
      if (!item) return send(res, 404, { error: 'Caso não encontrado.' });
      if (body.evidence !== undefined) item.evidence = parseEvidence(body.evidence);
      if (body.state === 'substantiated' && !item.evidence.some(entry => entry.url)) {
        return send(res, 400, { error: 'Registre uma URL HTTPS verificável antes de marcar como fundamentado.' });
      }
      item.state = body.state;
      if (body.notes !== undefined) item.notes = String(body.notes).trim().slice(0, 1200);
      item.updatedAt = new Date().toISOString();
      save(items);
      return send(res, 200, { case: item });
    }
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/app.js') return send(res, 200, fs.readFileSync(path.join(PUB, 'app.js'), 'utf8'), 'text/javascript; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/style.css') return send(res, 200, fs.readFileSync(path.join(PUB, 'style.css'), 'utf8'), 'text/css; charset=utf-8');
    return send(res, 404, { error: 'Não encontrado.' });
  } catch (error) {
    return send(res, error.status || 400, { error: error.message || 'Erro inesperado.' });
  }
});
Object.assign(server, { headersTimeout: 10000, requestTimeout: 30000, keepAliveTimeout: 5000, maxHeadersCount: 64, maxConnections: 128 });

server.listen(PORT, HOST, () => {
  init();
  console.log('Gemini Cyber: http://' + HOST + ':' + PORT);
  console.log('Dados locais: ' + DB);
  console.log('Painel defensivo; nenhum ataque é executado.');
});
