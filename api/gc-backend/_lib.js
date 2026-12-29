'use strict';
const crypto = require('node:crypto');

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(data));
}
function secret(name) {
  const value = process.env[name];
  if (!value) throw Object.assign(new Error('Configuração do backend ausente: ' + name), { status: 503 });
  return value;
}
function sign(value) {
  return crypto.createHmac('sha256', secret('GC_SESSION_SECRET')).update(value).digest('base64url');
}
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(x => x.trim()).filter(Boolean).map(x => {
    const i = x.indexOf('=');
    return [x.slice(0, i), decodeURIComponent(x.slice(i + 1))];
  }));
}
function session(req) {
  const raw = cookies(req).gc_session || '';
  const [id, exp, sig] = raw.split('.');
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const expected = sign(id + '.' + exp);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return id;
}
function newSession(res) {
  const id = crypto.randomBytes(24).toString('hex');
  const exp = String(Date.now() + 30 * 86400000);
  const value = id + '.' + exp + '.' + sign(id + '.' + exp);
  res.setHeader('set-cookie', 'gc_session=' + encodeURIComponent(value) + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000');
  return id;
}
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
function requireSession(req) {
  const id = session(req);
  if (!id) throw Object.assign(new Error('Sessão inválida. Atualize a página para criar uma sessão segura.'), { status: 401 });
  return id;
}
function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return {};
}
async function kv(command, ...args) {
  const base = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!base || !token) throw Object.assign(new Error('Armazenamento não configurado. Adicione KV_REST_API_URL e KV_REST_API_TOKEN na Vercel.'), { status: 503 });
  const response = await fetch(base.replace(/\/$/, '') + '/pipeline', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify([[command, ...args]])
  });
  if (!response.ok) throw Object.assign(new Error('Falha no armazenamento persistente.'), { status: 502 });
  const result = await response.json();
  if (result[0] && result[0].error) throw Object.assign(new Error('Falha no armazenamento persistente.'), { status: 502 });
  return result[0] && result[0].result;
}
async function read(key, fallback = null) {
  const value = await kv('GET', key);
  if (value == null) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
async function write(key, value) { await kv('SET', key, JSON.stringify(value)); }
async function remove(key) { await kv('DEL', key); }
function encrypt(value) {
  const key = Buffer.from(secret('GC_TOKEN_ENCRYPTION_KEY'), 'base64');
  if (key.length !== 32) throw Object.assign(new Error('GC_TOKEN_ENCRYPTION_KEY deve ser uma chave base64 de 32 bytes.'), { status: 503 });
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(x => x.toString('base64url')).join('.');
}
function decrypt(value) {
  const key = Buffer.from(secret('GC_TOKEN_ENCRYPTION_KEY'), 'base64');
  if (key.length !== 32) throw new Error('Chave de criptografia inválida.');
  const [iv, tag, data] = value.split('.').map(x => Buffer.from(x, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
function handleError(res, error) { send(res, error.status || 500, { erro: error.message || 'Erro interno.' }); }
module.exports = { send, secret, session, newSession, sameOrigin, requireSession, body, read, write, remove, encrypt, decrypt, handleError };
