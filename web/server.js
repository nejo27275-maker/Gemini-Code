'use strict';

// Interface web local do Gemini Code. Por segurança, só escuta em loopback
// e libera ferramentas de leitura; shell e escrita continuam fora da interface.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { runOnce } = require('../src/agent');
const { loadConfig } = require('../src/config');

const HOST = '127.0.0.1';
const PORT = Math.max(1024, Math.min(65535, Number(process.env.PORT) || 4173));
const PAGE = path.join(__dirname, 'index.html');
const sessions = new Map();
const ALLOWED_TOOLS = ['read_file', 'list_dir', 'search_files', 'read_skill'];
const MAX_BODY = 32 * 1024;
const MAX_SESSIONS = 100;

function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:",
    'Referrer-Policy': 'no-referrer',
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' && parsed.host === req.headers.host;
  } catch {
    return false;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY) {
        reject(new Error('Mensagem muito grande.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { reject(new Error('JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

function getSession(id) {
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) return null;
  return sessions.get(id) || null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));

  if (req.method === 'GET' && url.pathname === '/') {
    try { return send(res, 200, fs.readFileSync(PAGE, 'utf8'), 'text/html; charset=utf-8'); }
    catch { return send(res, 500, 'Não foi possível abrir a interface.', 'text/plain; charset=utf-8'); }
  }

  if (req.method === 'GET' && url.pathname === '/api/status') {
    try {
      const cfg = loadConfig();
      return send(res, 200, {
        ok: true,
        provider: cfg.provider || 'hybrid',
        model: cfg.model || 'modelo configurado',
        hasApiKey: Boolean(cfg.apiKey),
        mode: 'web-read-only',
      });
    } catch (error) {
      return send(res, 500, { error: error.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/reset') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'Origem não permitida.' });
    try {
      const body = await readBody(req);
      const id = body.sessionId;
      if (typeof id === 'string') sessions.delete(id);
      return send(res, 200, { ok: true });
    } catch (error) { return send(res, 400, { error: error.message }); }
  }

  if (req.method === 'POST' && url.pathname === '/api/chat') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'Origem não permitida.' });
    try {
      const body = await readBody(req);
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) return send(res, 400, { error: 'Digite uma mensagem.' });
      if (message.length > 12000) return send(res, 413, { error: 'Limite de 12.000 caracteres por mensagem.' });

      let id = body.sessionId;
      let session = getSession(id);
      if (!session) {
        if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
        id = crypto.randomUUID();
        session = { history: [], busy: false };
        sessions.set(id, session);
      }
      if (session.busy) return send(res, 429, { error: 'Esta conversa já está processando uma mensagem.' });
      session.busy = true;
      try {
        const result = await runOnce(message, {
          history: session.history,
          allowedTools: ALLOWED_TOOLS,
          maxSteps: 12,
        });
        session.history = result.history || session.history;
        return send(res, 200, { sessionId: id, text: result.text || '(sem resposta)' });
      } finally {
        session.busy = false;
      }
    } catch (error) {
      return send(res, 500, { error: error.message || 'Erro ao processar a mensagem.' });
    }
  }

  return send(res, 404, { error: 'Rota não encontrada.' });
});

server.listen(PORT, HOST, () => {
  console.log('Gemini Code Web: http://' + HOST + ':' + PORT);
  console.log('Modo seguro: ferramentas de leitura; sem shell ou escrita.');
});
