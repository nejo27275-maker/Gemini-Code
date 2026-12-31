'use strict';
// api/gc-backend/_lib.js — o servidor da Central (funções da Vercel): a sessão, o armazenamento e a cifra, num lugar só.
//  - Sessão anônima por navegador: um número sorteado, assinado (HMAC) e guardado num cookie que a página não lê. Ela se
//    renova com o uso; sem uso, o que foi guardado some sozinho (GUARDA_S).
//  - Nada de fora vira texto de erro: só as nossas frases saem; um erro inesperado é "Erro interno do servidor.".
//  - Todo pedido para fora tem prazo e não segue redirecionamento (levaria a credencial para outro lugar).
const crypto = require('node:crypto');

const DIA_MS = 86400000;
const SESSAO_MS = 30 * DIA_MS;
const RENOVA_MS = DIA_MS; // depois de um dia, o próximo uso renova a sessão
const GUARDA_S = 40 * 86400; // 40 dias sem abrir a Central: o que ela guardou some
const PRAZO_MS = 8000;
const POR_MINUTO = 90; // pedidos por minuto de cada endereço de internet
const DA_PESSOA = Object.freeze(['gc:google:', 'gc:auto:', 'gc:plugins:']); // tudo o que o servidor guarda de alguém (plugins: da primeira versão)
const ID_SESSAO = /^[a-f0-9]{48}$/;
// "__Host-": o navegador só aceita o cookie que veio deste endereço mesmo, por https (um subdomínio não consegue plantar outro)
const COOKIE_DA_SESSAO = '__Host-gc_session';

const erro = (status, texto, mais = {}) => Object.assign(new Error(texto), { status, ...mais });

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(data));
}
function secret(name) {
  const value = process.env[name];
  if (!value) throw erro(503, `Configuração do backend ausente: ${name}`, { falta: [name] });
  return value;
}
function sign(value) {
  const chave = secret('GC_SESSION_SECRET');
  if (chave.length < 32) throw erro(503, 'GC_SESSION_SECRET é curto demais: gere outro com "openssl rand -hex 32".', { falta: ['GC_SESSION_SECRET'] });
  return crypto.createHmac('sha256', chave).update(value).digest('base64url');
}
/** Dois textos iguais? No mesmo tempo, sejam quais forem. */
function iguais(a, b) {
  const [x, y] = [Buffer.from(String(a)), Buffer.from(String(b))];
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------------------------------------------------------------------------
// Cookies e sessão
// ---------------------------------------------------------------------------
function cookies(req) {
  const achados = Object.create(null);
  for (const parte of String((req.headers && req.headers.cookie) || '').split(';').slice(0, 50)) {
    const i = parte.indexOf('=');
    if (i < 1) continue;
    try { achados[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim()); } catch { /* cookie de outro site, escrito de outro jeito */ }
  }
  return achados;
}
/** Junta um cookie aos que a resposta já leva (dois setHeader seguidos apagariam o primeiro). */
function setCookie(res, name, value, maxAge) {
  const antes = typeof res.getHeader === 'function' ? res.getHeader('set-cookie') : undefined;
  const novo = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
  res.setHeader('set-cookie', [...(Array.isArray(antes) ? antes : antes ? [antes] : []), novo]);
}
/** A sessão do pedido: { id, exp } ou null (não veio, venceu ou não foi assinada por nós). */
function lerSessao(req) {
  const [id, exp, sig] = (cookies(req)[COOKIE_DA_SESSAO] || '').split('.');
  if (!id || !exp || !sig || !ID_SESSAO.test(id) || !(Number(exp) > Date.now())) return null;
  return iguais(sig, sign(`${id}.${exp}`)) ? { id, exp: Number(exp) } : null;
}
const session = (req) => { const s = lerSessao(req); return s ? s.id : null; };
function darSessao(res, id) {
  const exp = String(Date.now() + SESSAO_MS);
  setCookie(res, COOKIE_DA_SESSAO, `${id}.${exp}.${sign(`${id}.${exp}`)}`, SESSAO_MS / 1000);
  return id;
}
const newSession = (res) => darSessao(res, crypto.randomBytes(24).toString('hex'));
const endSession = (res) => setCookie(res, COOKIE_DA_SESSAO, '', 0);
/** Quem usa todo dia nunca perde a sessão: ela (e o que está guardado) ganha mais prazo no primeiro uso de cada dia. */
async function renovar(req, res) {
  const s = lerSessao(req);
  if (!s || s.exp - Date.now() > SESSAO_MS - RENOVA_MS) return Boolean(s);
  darSessao(res, s.id);
  if (temArmazenamento()) await pipeline(DA_PESSOA.map((k) => ['EXPIRE', k + s.id, GUARDA_S])).catch(() => { /* fica para o próximo uso */ });
  return true;
}
/** O pedido saiu de uma página deste site? O que muda algo (não GET) tem de dizer de onde veio. */
function sameOrigin(req) {
  const h = req.headers || {};
  if (h['sec-fetch-site'] && !['same-origin', 'none'].includes(h['sec-fetch-site'])) return false;
  if (!h.origin) return req.method === 'GET' || req.method === 'HEAD' || req.method === undefined;
  try { return new URL(h.origin).host === h.host; } catch { return false; }
}
function requireSession(req) {
  const id = session(req);
  if (!id) throw erro(401, 'Sessão inválida. Atualize a página para criar uma sessão segura.');
  return id;
}
function body(req) {
  let b;
  try { b = req.body; } catch { throw erro(400, 'O pedido precisa ser um JSON.'); } // a Vercel lê o JSON aqui, e um estragado estoura
  if (b === undefined || b === null || b === '') return {};
  if (typeof b !== 'object' || Array.isArray(b) || Buffer.isBuffer(b)) throw erro(400, 'O pedido precisa ser um JSON.');
  if (JSON.stringify(b).length > 64 * 1024) throw erro(413, 'O pedido é grande demais.');
  return b;
}

// ---------------------------------------------------------------------------
// Armazenamento (Upstash Redis / Vercel KV, pela API REST)
// ---------------------------------------------------------------------------
const doArmazenamento = () => [process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN];
const temArmazenamento = () => doArmazenamento().every(Boolean);
/** Vários comandos num pedido só; devolve o resultado de cada um. */
async function pipeline(comandos) {
  const [base, token] = doArmazenamento();
  if (!base || !token) throw erro(503, 'Armazenamento não configurado. Adicione KV_REST_API_URL e KV_REST_API_TOKEN na Vercel.', { falta: ['KV_REST_API_URL', 'KV_REST_API_TOKEN'] });
  const falhou = () => erro(502, 'O armazenamento não respondeu. Tente de novo em instantes.');
  let resultado;
  try {
    if (new URL(base).protocol !== 'https:') throw new Error('sem https');
    const r = await fetch(`${base.replace(/\/$/, '')}/pipeline`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(comandos), redirect: 'error', signal: AbortSignal.timeout(PRAZO_MS),
    });
    if (!r.ok) throw new Error('recusado');
    resultado = await r.json();
  } catch { throw falhou(); }
  if (!Array.isArray(resultado) || resultado.length !== comandos.length || resultado.some((x) => !x || x.error)) throw falhou();
  return resultado.map((x) => x.result);
}
async function read(key, fallback = null) {
  const [value] = await pipeline([['GET', key]]);
  if (value === null || value === undefined) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
async function write(key, value) { await pipeline([['SET', key, JSON.stringify(value), 'EX', GUARDA_S]]); }
async function remove(...keys) { await pipeline([['DEL', ...keys]]); }
/** Freio: tantos pedidos por minuto de cada endereço de internet (guardado só como resumo). Sem armazenamento, nada a proteger. */
async function limitar(req, max = POR_MINUTO) {
  if (!temArmazenamento()) return;
  const h = req.headers || {};
  const ip = String(h['x-real-ip'] || h['x-forwarded-for'] || '').split(',')[0].trim() || 'sem-endereco';
  const chave = `gc:freio:${sign(`ip:${ip}`).slice(0, 22)}:${Math.floor(Date.now() / 60000)}`;
  const [n] = await pipeline([['INCR', chave], ['EXPIRE', chave, 120]]);
  if (Number(n) > max) throw erro(429, 'Muitos pedidos em pouco tempo. Espere um minuto e tente de novo.');
}

// ---------------------------------------------------------------------------
// A cifra do acesso ao Google (AES-256-GCM). `dono`: a chave do registro; o texto cifrado copiado para o registro de outra
// sessão não abre.
// ---------------------------------------------------------------------------
function chaveDaCifra() {
  const key = Buffer.from(secret('GC_TOKEN_ENCRYPTION_KEY'), 'base64');
  if (key.length !== 32) throw erro(503, 'GC_TOKEN_ENCRYPTION_KEY deve ser uma chave base64 de 32 bytes.', { falta: ['GC_TOKEN_ENCRYPTION_KEY'] });
  return key;
}
function encrypt(value, dono) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', chaveDaCifra(), iv).setAAD(Buffer.from(dono));
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((x) => x.toString('base64url')).join('.');
}
function decrypt(value, dono) {
  const [iv, tag, data] = String(value).split('.').map((x) => Buffer.from(x, 'base64url'));
  if (!iv || !tag || !data || iv.length !== 12 || tag.length !== 16) throw new Error('cifra estragada');
  const decipher = crypto.createDecipheriv('aes-256-gcm', chaveDaCifra(), iv).setAAD(Buffer.from(dono));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/** Só as nossas frases saem: a de um erro inesperado pode trazer um endereço, uma chave ou um caminho do servidor. */
function handleError(res, e) {
  const nosso = Boolean(e && e.status);
  send(res, nosso ? e.status : 500, { erro: nosso ? e.message : 'Erro interno do servidor.', ...(nosso && e.falta ? { falta: e.falta } : {}) });
}

// ---------------------------------------------------------------------------
// O que falta configurar (só os nomes, nunca um valor)
// ---------------------------------------------------------------------------
const PARA_ABRIR = Object.freeze(['GC_SESSION_SECRET', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']);
const PARA_O_GOOGLE = Object.freeze(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI', 'GC_TOKEN_ENCRYPTION_KEY']);
const OUTRO_NOME = Object.freeze({ KV_REST_API_URL: 'UPSTASH_REDIS_REST_URL', KV_REST_API_TOKEN: 'UPSTASH_REDIS_REST_TOKEN' }); // auditoria-defensiva: ignorar (é o nome da variável, e não o valor)
const faltam = (nomes) => nomes.filter((n) => !process.env[n] && !(OUTRO_NOME[n] && process.env[OUTRO_NOME[n]]));

module.exports = {
  send, secret, session, newSession, endSession, renovar, sameOrigin, requireSession, body, cookies, setCookie, iguais, limitar,
  read, write, remove, encrypt, decrypt, handleError, erro, faltam, PARA_ABRIR, PARA_O_GOOGLE, DA_PESSOA, PRAZO_MS,
};
