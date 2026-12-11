'use strict';
// v0.69.0: o "Google" falso dos testes (saiu de tests/google.test.js para a página "Meu dia" e as automações usarem o
// mesmo): o token (que confere o PKCE de verdade: o S256 do verificador contra o desafio da URL de autorizar), a
// revogação e as APIs (por rotas), e um "navegador" que volta ao 127.0.0.1 com um GET de verdade.
const http = require('http');
const crypto = require('crypto');
const C = require('../../src/google/conta');

const CLIENTE = Object.freeze({ id: '123456789012-abcdefgh12345678.apps.googleusercontent.com', segredo: 'GOCSPX-segredoDoCliente_123' });
const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Uma resposta como a do fetch. */
function resposta(status, corpo, cabecalhos = {}) {
  const texto = typeof corpo === 'string' ? corpo : JSON.stringify(corpo);
  return { ok: status >= 200 && status < 300, status, headers: new Headers(cabecalhos), json: async () => JSON.parse(texto), text: async () => texto };
}

/**
 * O "Google" falso. Guarda cada pedido para conferir. `opcoes.escopo` é o que o "consentimento" devolve;
 * `estado.renovacao = 'invalid_grant'` recusa a renovação; `estado.rotas` ([regex, (url, opcoes) => resposta]) são as APIs.
 */
function googleFalso(opcoes = {}) {
  const pedidos = [];
  const estado = { acessos: 0, revogados: [], codigos: new Map(), ...opcoes };
  const fetchFn = async (url, o = {}) => {
    pedidos.push({ url: String(url), o });
    const u = new URL(url);
    if (u.href === C.TOKEN) {
      const b = new URLSearchParams(o.body);
      if (b.get('client_id') !== CLIENTE.id || b.get('client_secret') !== CLIENTE.segredo) return resposta(401, { error: 'invalid_client', error_description: 'segredo-que-nao-pode-vazar' });
      if (b.get('grant_type') === 'authorization_code') {
        const esperado = estado.codigos.get(b.get('code'));
        if (!esperado) return resposta(400, { error: 'invalid_grant', error_description: 'codigo-desconhecido' });
        // o PKCE de verdade: o desafio da URL de autorizar é o SHA-256 do verificador mandado aqui
        if (b64url(crypto.createHash('sha256').update(b.get('code_verifier') || '').digest()) !== esperado.desafio) return resposta(400, { error: 'invalid_grant' });
        if (b.get('redirect_uri') !== esperado.retorno) return resposta(400, { error: 'redirect_uri_mismatch' });
        estado.acessos++;
        return resposta(200, {
          access_token: `ya29.acesso-${estado.acessos}`, expires_in: 3599, token_type: 'Bearer',
          ...(estado.semRenovacao ? {} : { refresh_token: '1//renovacao-ficticia' }),
          // como o de verdade: os escopos que a pessoa autorizou (os pedidos na URL), ou os que o teste mandar
          scope: estado.escopo || esperado.escopo || Object.values(C.ESCOPOS).join(' '),
        });
      }
      if (b.get('grant_type') === 'refresh_token') {
        if (estado.renovacao === 'invalid_grant' || b.get('refresh_token') !== '1//renovacao-ficticia') return resposta(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
        estado.acessos++;
        return resposta(200, { access_token: `ya29.acesso-${estado.acessos}`, expires_in: 3599 });
      }
      return resposta(400, { error: 'unsupported_grant_type' });
    }
    if (u.href === C.REVOGAR) {
      if (estado.revogarFalha) throw new TypeError('fetch failed');
      estado.revogados.push(new URLSearchParams(o.body).get('token'));
      return resposta(200, {});
    }
    const auth = o.headers && o.headers.authorization;
    if (!/^Bearer ya29\./.test(auth || '')) return resposta(401, { error: { code: 401 } });
    if (estado.recusarAcesso && auth === `Bearer ${estado.recusarAcesso}`) return resposta(401, { error: { code: 401 } });
    if (estado.rotas) for (const [re, f] of estado.rotas) if (re.test(u.href)) return f(u, o);
    return resposta(404, { error: { code: 404 } });
  };
  return { fetchFn, pedidos, estado };
}

/** Simula o navegador voltando do Google para o endereço de retorno (um pedido HTTP de verdade no 127.0.0.1). */
function visitar(url, { host, metodo = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ hostname: u.hostname, port: u.port, path: `${u.pathname}${u.search}`, method: metodo, headers: host ? { host } : {} }, (res) => {
      let corpo = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { corpo += c; });
      res.on('end', () => resolve({ status: res.statusCode, corpo, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

/**
 * A pessoa autoriza no "Google": registra o código para o desafio do PKCE da URL e volta ao 127.0.0.1 com ele.
 * @returns {Promise<{ status: number }>} a resposta da página de retorno
 */
async function autorizar(g, urlDeAutorizar, codigo = `4/0Ab-codigo_${crypto.randomBytes(6).toString('hex')}`) {
  const a = new URL(urlDeAutorizar);
  g.estado.codigos.set(codigo, { desafio: a.searchParams.get('code_challenge'), retorno: a.searchParams.get('redirect_uri'), escopo: a.searchParams.get('scope') });
  const volta = new URL(a.searchParams.get('redirect_uri'));
  volta.searchParams.set('state', a.searchParams.get('state'));
  volta.searchParams.set('code', codigo);
  return visitar(volta.href);
}

/** Uma conta conectada (pelo entrar de verdade, com o navegador simulado). */
async function contaConectada({ arquivo, ...opcoes } = {}) {
  const g = googleFalso(opcoes);
  let agora = Date.UTC(2026, 10, 19, 13, 0);
  const conta = C.criarConta({ arquivo, fetchFn: g.fetchFn, agora: () => agora });
  conta.configurar(CLIENTE);
  const r = await conta.entrar({
    servicos: opcoes.servicos,
    abrirUrl: async (url) => { g.ultimaVolta = await autorizar(g, url); return true; },
  });
  return { g, conta, r, avancar: (ms) => { agora += ms; } };
}

module.exports = { CLIENTE, b64url, resposta, googleFalso, visitar, autorizar, contaConectada };
