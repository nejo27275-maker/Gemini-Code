'use strict';
// O servidor da Central (api/gc-backend) sem a Vercel, sem o Upstash e sem o Google: os três de mentira, com o formato das
// respostas de verdade. Serve para tests/central.test.js (as rotas) e tests/centralNavegador.test.js (a página).
const path = require('node:path');

const RAIZ = path.join(__dirname, '..', 'api', 'gc-backend');
const ROTAS = Object.freeze(['session', 'google', 'day', 'automations', 'plugins']);
const AMBIENTE = Object.freeze({
  GC_SESSION_SECRET: 'ficticio-'.repeat(5),
  GC_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  KV_REST_API_URL: 'https://banco-ficticio.upstash.io', KV_REST_API_TOKEN: 'token-ficticio-do-banco',
  GOOGLE_CLIENT_ID: 'cliente-ficticio.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'segredo-ficticio-do-cliente',
  GOOGLE_REDIRECT_URI: 'https://site.exemplo/api/gc-backend/google',
});
const NOMES = [...Object.keys(AMBIENTE), 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];
const resposta = (corpo, status = 200) => new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

/** Liga o ambiente e as redes de mentira durante um teste. `google`: o que cada endereço do Google responde. */
function criarCentral(t, { ambiente = {}, google = {} } = {}) {
  const antes = Object.fromEntries(NOMES.map((n) => [n, process.env[n]]));
  for (const n of NOMES) delete process.env[n];
  for (const [n, v] of Object.entries({ ...AMBIENTE, ...ambiente })) if (v !== null) process.env[n] = v;
  const banco = new Map(); // chave -> { valor, prazo (s) }
  const pedidos = []; // o que saiu para fora
  const c = { banco, pedidos, google: { refresh: 'refresh-ficticio-1', recusar: null, ...google }, bancoFora: false };
  function comando([nome, chave, ...resto]) {
    if (nome === 'GET') return banco.has(chave) ? banco.get(chave).valor : null;
    if (nome === 'SET') { banco.set(chave, { valor: resto[0], prazo: resto[1] === 'EX' ? resto[2] : null }); return 'OK'; }
    if (nome === 'DEL') return [chave, ...resto].filter((k) => banco.delete(k)).length;
    if (nome === 'EXPIRE') { if (!banco.has(chave)) return 0; banco.get(chave).prazo = resto[0]; return 1; }
    if (nome === 'INCR') { const n = Number((banco.get(chave) || { valor: 0 }).valor) + 1; banco.set(chave, { valor: n, prazo: null }); return n; }
    throw new Error(`comando desconhecido: ${nome}`);
  }
  const original = globalThis.fetch;
  globalThis.fetch = async (endereco, o = {}) => {
    const u = new URL(endereco);
    const corpo = o.body ? String(o.body) : '';
    pedidos.push({ url: String(endereco), host: u.host, caminho: u.pathname, busca: u.searchParams, metodo: o.method || 'GET', cabecalhos: o.headers || {}, corpo, redirect: o.redirect, prazo: Boolean(o.signal) });
    if (u.host === 'banco-ficticio.upstash.io') {
      if (c.bancoFora) return resposta({ error: 'WRONGPASS token-ficticio-do-banco' }, 401);
      return resposta(JSON.parse(corpo).map((x) => ({ result: comando(x) })));
    }
    const g = c.google;
    if (u.host === 'oauth2.googleapis.com' && u.pathname === '/token') {
      const p = new URLSearchParams(corpo);
      if (g.recusar) return resposta({ error: g.recusar, error_description: 'texto do Google com cliente-ficticio' }, 400);
      return resposta(p.get('grant_type') === 'authorization_code' ? { access_token: 'acesso-ficticio', refresh_token: g.refresh, expires_in: 3599 } : { access_token: 'acesso-ficticio', expires_in: 3599 });
    }
    if (u.host === 'oauth2.googleapis.com' && u.pathname === '/revoke') return resposta({});
    if (u.pathname === '/oauth2/v2/userinfo') return resposta({ email: 'pessoa@exemplo.com' });
    const achado = Object.entries(g.respostas || {}).find(([parte]) => (u.host + u.pathname).includes(parte));
    if (achado) return typeof achado[1] === 'number' ? resposta({ error: { message: 'segredo interno do Google' } }, achado[1]) : resposta(typeof achado[1] === 'function' ? achado[1](u) : achado[1]);
    return resposta({ items: [] });
  };
  t.after(() => {
    globalThis.fetch = original;
    for (const [n, v] of Object.entries(antes)) if (v === undefined) delete process.env[n]; else process.env[n] = v;
  });
  return c;
}

/** Um navegador de mentira: guarda os cookies e fala com as rotas do jeito que a Vercel chama as funções. */
function criarNavegador() {
  const cookies = new Map();
  return {
    cookies,
    async pedir(rota, { metodo = 'GET', corpo, query = {}, cabecalhos = {}, ip = '203.0.113.7' } = {}) {
      const req = {
        method: metodo, query, body: corpo,
        headers: {
          host: 'site.exemplo', 'x-real-ip': ip, ...(metodo === 'GET' ? {} : { origin: 'https://site.exemplo', 'content-type': 'application/json' }),
          ...(cookies.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...cabecalhos,
        },
      };
      const postos = new Map();
      const r = { status: 0, texto: '', cabecalho: (n) => postos.get(n) };
      const res = { statusCode: 200, setHeader: (n, v) => postos.set(n.toLowerCase(), v), getHeader: (n) => postos.get(n.toLowerCase()), end(x = '') { r.texto = String(x); } };
      await require(path.join(RAIZ, rota))(req, res);
      r.status = res.statusCode;
      for (const linha of [].concat(postos.get('set-cookie') || [])) {
        const [par] = linha.split(';');
        const [k, v] = [par.slice(0, par.indexOf('=')), par.slice(par.indexOf('=') + 1)];
        if (/Max-Age=0\b/.test(linha)) cookies.delete(k); else cookies.set(k, v);
      }
      try { r.json = JSON.parse(r.texto); } catch { r.json = null; }
      return r;
    },
  };
}

module.exports = { criarCentral, criarNavegador, ROTAS, RAIZ, AMBIENTE };
