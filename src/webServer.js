'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const sessions = require('./sessions');
const { loadConfig } = require('./config');
const { runOnce } = require('./agent');
const { criarLimitador } = require('./limitador');

const WEB_ROOT = path.join(__dirname, '..', 'web');
const COOKIE_NAME = 'gemini_code_web';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 32 * 1024;
const MAX_MESSAGE_CHARS = 10000;
const MAX_SESSIONS = 100;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const API_RATE_LIMIT = 120;
const API_RATE_WINDOW_MS = 60 * 1000;
const CHAT_RATE_LIMIT = 10;
const CHAT_RATE_WINDOW_MS = 60 * 1000;
const TRUSTED_PROXY_DEFAULTS = Object.freeze(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function parseHostHeader(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 255 || /[\s\/@?#\\]/.test(raw)) return null;
  try {
    const parsed = new URL('http://' + raw);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    return {
      hostname: parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ''),
      port: Number(parsed.port || 80),
    };
  } catch {
    return null;
  }
}

function normalizeIp(value) {
  const ip = String(value || '').toLowerCase();
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

function hostHeaderAllowed(req, { remote, allowedHosts, port, server }) {
  const host = parseHostHeader(req.headers.host);
  if (!host) return false;
  if (!remote) {
    const address = server.listening ? server.address() : null;
    const actualPort = address && typeof address === 'object' ? address.port : port;
    return isLoopback(host.hostname) && host.port === actualPort;
  }
  return allowedHosts.some((entry) => {
    const allowed = parseHostHeader(entry);
    return allowed && allowed.hostname === host.hostname
      && (allowed.port === 80 || allowed.port === host.port);
  });
}

function isLoopback(host) {
  const value = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  return value === '127.0.0.1' || value === '::1' || value === 'localhost';
}

function json(res, status, value, headers = {}) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...headers,
  });
  res.end(body);
}

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  res.setHeader('Cache-Control', 'no-store');
}

function cookieValue(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const item of raw.split(';')) {
    const index = item.indexOf('=');
    if (index < 0) continue;
    if (item.slice(0, index).trim() === name) return item.slice(index + 1).trim();
  }
  return '';
}

function parseCookies(req) {
  return cookieValue(req, COOKIE_NAME);
}

function readJson(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) {
      reject(Object.assign(new Error('Corpo da requisição muito grande.'), { status: 413 }));
      req.resume();
      return;
    }
    let size = 0;
    let oversized = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (oversized) return;
      size += chunk.length;
      if (size > limit) {
        oversized = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (oversized) {
        reject(Object.assign(new Error('Corpo da requisição muito grande.'), { status: 413 }));
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('JSON inválido.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function textFromHistory(history) {
  return (Array.isArray(history) ? history : []).slice(-100).map((item) => ({
    role: item.role === 'model' ? 'assistant' : 'user',
    text: (Array.isArray(item.parts) ? item.parts : [])
      .filter((part) => part && typeof part.text === 'string')
      .map((part) => part.text)
      .join('')
      .slice(0, 20000),
  })).filter((item) => item.text);
}

function createWebServer(options = {}) {
  const host = options.host || process.env.GEMINI_CODE_WEB_HOST || '127.0.0.1';
  const port = options.port == null ? Number(process.env.PORT || process.env.GEMINI_CODE_WEB_PORT || 8787) : Number(options.port);
  const remote = options.forceRemote === true || !isLoopback(host);
  const trustProxy = options.trustProxy === true || process.env.GEMINI_CODE_WEB_TRUST_PROXY === '1';
  const allowedHosts = (options.allowedHosts || process.env.GEMINI_CODE_WEB_ALLOWED_HOSTS || '')
    .toString().split(',').map((value) => value.trim()).filter(Boolean);
  const proxyAddresses = options.trustedProxyAddresses ?? process.env.GEMINI_CODE_WEB_TRUSTED_PROXY_ADDRESSES;
  const trustedProxyAddresses = Array.isArray(proxyAddresses)
    ? proxyAddresses.map(normalizeIp)
    : String(proxyAddresses || TRUSTED_PROXY_DEFAULTS.join(',')).split(',').map((value) => normalizeIp(value.trim())).filter(Boolean);
  const apiRateLimit = options.apiRateLimit ?? API_RATE_LIMIT;
  const apiRateWindowMs = options.apiRateWindowMs ?? API_RATE_WINDOW_MS;
  const chatRateLimit = options.chatRateLimit ?? CHAT_RATE_LIMIT;
  const chatRateWindowMs = options.chatRateWindowMs ?? CHAT_RATE_WINDOW_MS;
  const password = options.password ?? process.env.GEMINI_CODE_WEB_PASSWORD ?? '';
  const cwd = path.resolve(options.cwd || process.cwd());
  const store = options.store || sessions;
  const chat = options.runOnce || runOnce;
  const logger = options.logger || console;

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('Porta web inválida; use um número entre 0 e 65535.');
  }
  if (remote && (typeof password !== 'string' || password.length < 16)) {
    throw new Error('Para expor o chat fora do localhost, defina GEMINI_CODE_WEB_PASSWORD com pelo menos 16 caracteres.');
  }
  if (remote && allowedHosts.length === 0) {
    throw new Error('Acesso remoto exige GEMINI_CODE_WEB_ALLOWED_HOSTS com os nomes de host públicos autorizados.');
  }

  const loginSessions = new Map();
  const loginAttempts = new Map();
  const apiLimiter = criarLimitador({ max: apiRateLimit, janelaMs: apiRateWindowMs });
  const chatLimiter = criarLimitador({ max: chatRateLimit, janelaMs: chatRateWindowMs });
  let busy = false;
  const passwordDigest = remote ? crypto.createHash('sha256').update(password).digest() : null;

  function currentLogin(req) {
    if (!remote) return { authenticated: true, id: 'local' };
    const id = parseCookies(req);
    const found = loginSessions.get(id);
    if (!found) return null;
    if (found.expiresAt <= Date.now()) {
      loginSessions.delete(id);
      return null;
    }
    found.expiresAt = Date.now() + SESSION_TTL_MS;
    return { authenticated: true, id };
  }

  function cleanExpired() {
    const now = Date.now();
    for (const [id, data] of loginSessions) if (data.expiresAt <= now) loginSessions.delete(id);
    for (const [ip, data] of loginAttempts) if (data.resetAt <= now) loginAttempts.delete(ip);
    while (loginSessions.size > MAX_SESSIONS) loginSessions.delete(loginSessions.keys().next().value);
    while (loginAttempts.size > 512) loginAttempts.delete(loginAttempts.keys().next().value);
  }

  function originAllowed(req) {
    const origin = req.headers.origin;
    // O chat remoto autentica por cookie. Sem Origin não há como validar
    // que uma mutação partiu da própria interface; rejeite em vez de aceitar.
    // O modo local continua compatível com clientes sem cabeçalho Origin.
    if (!origin) return !remote;
    try {
      const parsed = new URL(origin);
      const requestHost = String(req.headers.host || '').toLowerCase();
      const expectedProtocol = remote ? 'https:' : (req.socket.encrypted ? 'https:' : 'http:');
      // Origin é uma origem serializada, não uma URL arbitrária: rejeita
      // userinfo, caminho/query e HTTP no modo remoto atrás de proxy TLS.
      return parsed.origin === origin
        && !parsed.username
        && !parsed.password
        && parsed.protocol === expectedProtocol
        && parsed.host.toLowerCase() === requestHost;
    } catch {
      return false;
    }
  }

  function requireSecureTransport(req) {
    if (!remote) return true;
    const forwardedHttps = trustProxy
      && trustedProxyAddresses.includes(normalizeIp(req.socket.remoteAddress))
      && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https';
    return Boolean(req.socket.encrypted || forwardedHttps);
  }

  function cookieHeader(value, maxAge) {
    const parts = [
      COOKIE_NAME + '=' + value,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      'Max-Age=' + maxAge,
    ];
    if (remote) parts.push('Secure');
    return parts.join('; ');
  }

  function belongsToThisWeb(session) {
    return session && path.resolve(session.cwd || '') === cwd;
  }

  async function handler(req, res) {
    securityHeaders(res);
    cleanExpired();

    if (!hostHeaderAllowed(req, { remote, allowedHosts, port, server })) {
      return json(res, 421, { error: 'Host não autorizado.' });
    }
    if (remote && !requireSecureTransport(req)) {
      return json(res, 426, { error: 'Acesso remoto exige HTTPS por um proxy confiável.' });
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      const ip = normalizeIp(req.socket.remoteAddress || 'unknown');
      if (!apiLimiter.registrar(ip)) {
        return json(res, 429, { error: 'Limite de requisições da API atingido. Aguarde antes de tentar novamente.' }, {
          'Retry-After': String(Math.max(1, Math.ceil(apiLimiter.restanteMs(ip) / 1000))),
        });
      }
      if (pathname === '/api/chat' && !chatLimiter.registrar(ip)) {
        return json(res, 429, { error: 'Limite de mensagens atingido. Aguarde antes de enviar outra.' }, {
          'Retry-After': String(Math.max(1, Math.ceil(chatLimiter.restanteMs(ip) / 1000))),
        });
      }
    }

    if (req.method === 'GET' && pathname === '/healthz') {
      return json(res, 200, { ok: true, authenticationRequired: remote });
    }

    if (req.method === 'GET' && pathname === '/') {
      try {
        const html = fs.readFileSync(path.join(WEB_ROOT, 'index.html'));
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': html.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        });
        return res.end(html);
      } catch {
        return json(res, 500, { error: 'Interface web não encontrada.' });
      }
    }

    if (req.method === 'GET' && pathname === '/app.js') {
      try {
        const script = fs.readFileSync(path.join(WEB_ROOT, 'app.js'));
        res.writeHead(200, {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Content-Length': script.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(script);
      } catch {
        return json(res, 500, { error: 'Script da interface web não encontrado.' });
      }
    }

    if (req.method === 'POST' && pathname === '/api/login') {
      if (!remote) return json(res, 200, { ok: true });
      if (!requireSecureTransport(req)) return json(res, 426, { error: 'Acesso remoto exige HTTPS no proxy.' });
      if (!originAllowed(req)) return json(res, 403, { error: 'Origem não autorizada.' });
      const ip = String(req.socket.remoteAddress || 'unknown').slice(0, 80);
      const attempt = loginAttempts.get(ip) || { count: 0, resetAt: Date.now() + LOGIN_WINDOW_MS };
      if (attempt.resetAt <= Date.now()) {
        attempt.count = 0;
        attempt.resetAt = Date.now() + LOGIN_WINDOW_MS;
      }
      if (attempt.count >= LOGIN_MAX_ATTEMPTS) {
        loginAttempts.set(ip, attempt);
        return json(res, 429, { error: 'Muitas tentativas. Aguarde 15 minutos.' });
      }
      let body;
      try { body = await readJson(req); } catch (error) { return json(res, error.status || 400, { error: error.message }); }
      const candidate = typeof body.password === 'string' ? body.password.slice(0, 1024) : '';
      const suppliedDigest = crypto.createHash('sha256').update(candidate).digest();
      if (!crypto.timingSafeEqual(suppliedDigest, passwordDigest)) {
        attempt.count++;
        loginAttempts.set(ip, attempt);
        return json(res, 401, { error: 'Senha incorreta.' });
      }
      loginAttempts.delete(ip);
      const id = crypto.randomBytes(32).toString('base64url');
      loginSessions.set(id, { expiresAt: Date.now() + SESSION_TTL_MS });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(id, SESSION_TTL_MS / 1000) });
    }

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && pathname !== '/api/login' && !originAllowed(req)) {
      return json(res, 403, { error: 'Origem não autorizada.' });
    }
    const login = currentLogin(req);
    if (!login) return json(res, 401, { error: 'Faça login para continuar.', authenticationRequired: true });

    if (req.method === 'POST' && pathname === '/api/logout') {
      if (remote) loginSessions.delete(login.id);
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0) });
    }

    if (req.method === 'GET' && pathname === '/api/config') {
      const cfg = loadConfig();
      return json(res, 200, {
        model: cfg.model || cfg.llamaCppModel || 'auto',
        provider: cfg.provider || 'hybrid',
        toolsEnabled: false,
      });
    }

    if (req.method === 'GET' && pathname === '/api/sessions') {
      const items = store.list({ limit: 200 }).filter((item) => path.resolve(item.cwd || '') === cwd);
      return json(res, 200, { sessions: items.map(({ id, name, createdAt, updatedAt, messageCount, modelName }) => ({
        id, name, createdAt, updatedAt, messageCount, modelName,
      })) });
    }

    if (req.method === 'POST' && pathname === '/api/sessions') {
      let body;
      try { body = await readJson(req); } catch (error) { return json(res, error.status || 400, { error: error.message }); }
      const name = typeof body.name === 'string' ? body.name.slice(0, 100) : 'Nova conversa';
      const created = store.create(name, { cwd, modelName: null, history: [] });
      return json(res, 201, { session: { id: created.id, name: created.name } });
    }

    const sessionMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)$/);
    if (sessionMatch) {
      const id = sessionMatch[1];
      const session = store.get(id);
      if (!belongsToThisWeb(session)) return json(res, 404, { error: 'Conversa não encontrada.' });

      if (req.method === 'GET') {
        return json(res, 200, {
          session: { id: session.id, name: session.name, createdAt: session.createdAt, updatedAt: session.updatedAt },
          history: textFromHistory(session.history),
        });
      }
      if (req.method === 'DELETE') {
        return json(res, store.remove(id, { yes: true }) ? 200 : 404, { ok: true });
      }
    }

    if (req.method === 'POST' && pathname === '/api/chat') {
      let body;
      try { body = await readJson(req); } catch (error) { return json(res, error.status || 400, { error: error.message }); }
      const id = typeof body.sessionId === 'string' ? body.sessionId : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!/^ses_[a-z0-9]+_[a-f0-9]+$/.test(id)) return json(res, 400, { error: 'ID de conversa inválido.' });
      if (!message || message.length > MAX_MESSAGE_CHARS) return json(res, 400, { error: 'A mensagem deve ter entre 1 e ' + MAX_MESSAGE_CHARS + ' caracteres.' });
      const session = store.get(id);
      if (!belongsToThisWeb(session)) return json(res, 404, { error: 'Conversa não encontrada.' });
      if (busy) return json(res, 409, { error: 'Já existe uma resposta em andamento. Aguarde terminar.' });
      busy = true;
      try {
        const result = await chat(message, {
          history: session.history,
          modelName: session.modelName || undefined,
          allowedTools: [],
          maxSteps: 1,
        });
        const title = session.history.length === 0 ? message.replace(/\s+/g, ' ').slice(0, 64) : session.name;
        const saved = store.save(id, { history: result.history, name: title });
        return json(res, 200, {
          text: String(result.text || ''),
          sessionId: id,
          name: saved.name,
          history: textFromHistory(saved.history),
        });
      } catch (error) {
        logger.error?.('[web chat] falha na resposta:', String(error && error.message || error).slice(0, 300));
        return json(res, 502, { error: 'Não foi possível obter resposta do modelo. Confira a configuração do provedor e a cota da API.' });
      } finally {
        busy = false;
      }
    }

    return json(res, 404, { error: 'Rota não encontrada.' });
  }

  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      json(res, 500, { error: 'Erro interno no servidor web.' });
      logger.error?.('[web] erro interno:', String(error && error.message || error).slice(0, 300));
    });
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.keepAliveTimeout = 5000;
  server.maxHeadersCount = 50;

  return {
    server,
    host,
    port,
    remote,
    async start() {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
      return server.address();
    },
    async close() {
      if (!server.listening) return;
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}

async function startWebServer(options = {}) {
  const app = createWebServer(options);
  const address = await app.start();
  const actualPort = typeof address === 'object' && address ? address.port : app.port;
  const shownHost = app.host === '0.0.0.0' ? 'localhost' : app.host;
  console.log('[gemini-code] Chat web disponível em http://' + shownHost + ':' + actualPort);
  if (app.remote) {
    console.log('[gemini-code] Exposição remota: senha, Host allowlist e HTTPS por proxy confiável são obrigatórios. Defina GEMINI_CODE_WEB_ALLOWED_HOSTS; se usar proxy, configure GEMINI_CODE_WEB_TRUST_PROXY=1.');
  } else {
    console.log('[gemini-code] Acesso local apenas. Para acesso remoto, use HTTPS + GEMINI_CODE_WEB_PASSWORD (16+ caracteres).');
  }
  return app;
}

module.exports = { createWebServer, startWebServer, textFromHistory, isLoopback };
