'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const usbModules = require('../usb/modules');
const usbPermissions = require('../usb/permissions');
const { checkEnvironment } = require('../usb/launcher');
const { buildApi } = require('../usb/api-builder');
const cyberSecurity = require('./security');
const { criarLimitador } = require('../src/limitador');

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
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', chunk => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(Object.assign(new Error('Corpo da requisição muito grande.'), { status: 413 }));
      if (!size) return resolve({});
      try {
        const value = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          return reject(Object.assign(new Error('O corpo JSON deve ser um objeto.'), { status: 400 }));
        }
        resolve(value);
      } catch (error) {
        reject(error.status ? error : Object.assign(new Error('JSON inválido.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    cyberSecurity.verificarHost(req, PORT);
    const url = new URL(req.url, 'http://' + HOST + ':' + PORT);
    if (url.pathname.startsWith('/api/')) {
      const ip = req.socket.remoteAddress || 'unknown';
      if (!apiRateLimit.registrar(ip)) return send(res, 429, { error: 'Muitas requisições; aguarde antes de tentar novamente.' });
      cyberSecurity.verificarOrigem(req, PORT, {
        obrigatoria: ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)
      });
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
    if (req.method === 'GET' && url.pathname === '/api/cases') {
      const cases = readCases().map((item) => ({
        ...item,
        auditIntegrity: cyberSecurity.verificarConsistenciaCaso(item),
        evidenceIntegrity: cyberSecurity.verificarEvidencias(item.evidence, item.auditTrail)
      }));
      return send(res, 200, { cases });
    }
    if (req.method === 'POST' && url.pathname === '/api/cases') {
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        return send(res, 415, { error: 'Use Content-Type application/json.' });
      }
      const body = await readBody(req);
      const domain = cyberSecurity.parseDomain(body.domain);
      if (body.category !== undefined && !CATEGORIES.has(body.category)) {
        return send(res, 400, { error: 'Categoria inválida.' });
      }
      const category = body.category || 'other';
      const reason = String(body.reason || '').trim().slice(0, 1200);
      if (reason.length < 20) return send(res, 400, { error: 'Explique o motivo com pelo menos 20 caracteres.' });
      const items = readCases();
      if (items.some(item => item.domain === domain && item.state !== 'not_substantiated')) {
        return send(res, 409, { error: 'Já existe um caso ativo para esse domínio.' });
      }
      const now = new Date().toISOString();
      const item = {
        id: crypto.randomUUID(), domain, category, reason, state: 'pending',
        evidence: body.evidence === undefined ? [] : cyberSecurity.mesclarEvidenciasAtuais([], body.evidence),
        auditTrail: [],
        createdAt: now, updatedAt: now,
        notes: 'Recebido. Evidências ainda não foram verificadas; nenhuma acusação foi confirmada.'
      };
      cyberSecurity.registrarEvento(item, 'case_created', {
        domain: item.domain,
        category: item.category,
        state: item.state,
        reasonHash: cyberSecurity.fingerprintText(item.reason),
        notesHash: cyberSecurity.fingerprintText(item.notes),
        evidenceCount: item.evidence.length,
        evidenceRecords: item.evidence.filter(entry => entry.id && entry.fingerprint).map(entry => ({
          id: entry.id, fingerprint: entry.fingerprint
        }))
      }, { legado: false });
      items.unshift(item);
      save(items);
      return send(res, 201, { case: item });
    }
    const match = url.pathname.match(/^\/api\/cases\/([0-9a-f-]{36})$/i);
    if (req.method === 'PATCH' && match) {
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        return send(res, 415, { error: 'Use Content-Type application/json.' });
      }
      const body = await readBody(req);
      if (!STATES.has(body.state)) return send(res, 400, { error: 'Estado inválido.' });
      const items = readCases();
      const item = items.find(entry => entry.id === match[1]);
      if (!item) return send(res, 404, { error: 'Caso não encontrado.' });
      if (cyberSecurity.verificarConsistenciaCaso(item) === 'invalid') {
        return send(res, 409, { error: 'A integridade do histórico ou dos dados principais deste caso foi alterada. Preserve o caso e exporte os registros para revisão.' });
      }
      if (cyberSecurity.verificarEvidencias(item.evidence, item.auditTrail) === 'invalid') {
        return send(res, 409, { error: 'A integridade dos metadados de evidência foi alterada. Preserve o caso e exporte os registros para revisão.' });
      }
      const previousEvidenceCount = (item.evidence || []).length;
      if (body.evidence !== undefined) {
        item.evidence = cyberSecurity.mesclarEvidenciasAtuais(item.evidence, body.evidence);
      }
      const transicoes = {
        pending: ['reviewing', 'not_substantiated', 'referred'],
        reviewing: ['substantiated', 'not_substantiated', 'referred'],
        substantiated: ['reviewing', 'not_substantiated', 'referred'],
        not_substantiated: ['reviewing'],
        referred: ['reviewing', 'substantiated', 'not_substantiated']
      };
      if (body.state !== item.state && !transicoes[item.state]?.includes(body.state)) {
        return send(res, 409, { error: 'Transição de estado não permitida. Reabra o caso em análise antes de alterar a conclusão.' });
      }
      if (body.state === 'substantiated' && item.state !== 'reviewing' && item.state !== 'substantiated') {
        return send(res, 409, { error: 'Inicie a revisão humana antes de marcar o caso como fundamentado.' });
      }
      if (body.state === 'substantiated' && !item.evidence.some(entry => entry.url)) {
        return send(res, 400, { error: 'Registre uma fonte HTTPS antes de marcar o caso como fundamentado.' });
      }
      const previousState = item.state;
      item.state = body.state;
      if (body.notes !== undefined) item.notes = String(body.notes).trim().slice(0, 1200);
      item.updatedAt = new Date().toISOString();
      cyberSecurity.registrarEvento(item, 'case_updated', {
        from: previousState,
        to: item.state,
        domain: item.domain,
        category: item.category,
        reasonHash: cyberSecurity.fingerprintText(item.reason),
        notesHash: cyberSecurity.fingerprintText(item.notes),
        evidenceAdded: Math.max(0, item.evidence.length - previousEvidenceCount),
        evidenceRecords: item.evidence.slice(previousEvidenceCount).filter(entry => entry.id && entry.fingerprint).map(entry => ({
          id: entry.id, fingerprint: entry.fingerprint
        })),
        notesChanged: body.notes !== undefined
      });
      save(items);
      return send(res, 200, {
        case: {
          ...item,
          auditIntegrity: cyberSecurity.verificarConsistenciaCaso(item),
          evidenceIntegrity: cyberSecurity.verificarEvidencias(item.evidence, item.auditTrail)
        }
      });
    }
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/app.js') return send(res, 200, fs.readFileSync(path.join(PUB, 'app.js'), 'utf8'), 'text/javascript; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/style.css') return send(res, 200, fs.readFileSync(path.join(PUB, 'style.css'), 'utf8'), 'text/css; charset=utf-8');
    return send(res, 404, { error: 'Não encontrado.' });
  } catch (error) {
    return send(res, error.status || 400, { error: error.message || 'Erro inesperado.' });
  }
});

// O painel é loopback-only; limites curtos evitam conexões locais abandonadas.
server.headersTimeout = 10_000;
server.requestTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.maxHeadersCount = 40;

server.listen(PORT, HOST, () => {
  init();
  console.log('Gemini Cyber: http://' + HOST + ':' + PORT);
  console.log('Dados locais: ' + DB);
  console.log('Painel defensivo; nenhum ataque é executado.');
});
