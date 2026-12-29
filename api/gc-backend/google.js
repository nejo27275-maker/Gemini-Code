'use strict';
// Entra com o Google (OAuth, só leitura) e desconecta. O acesso que dura fica cifrado no servidor; a página nunca o vê.
const crypto = require('node:crypto');
const B = require('./_lib');

const ESCOPOS = Object.freeze(['openid', 'email', 'https://www.googleapis.com/auth/calendar.events.readonly', 'https://www.googleapis.com/auth/tasks.readonly', 'https://www.googleapis.com/auth/gmail.readonly']);
const COOKIE = '__Host-gc_google_state';
const registro = (user) => `gc:google:${user}`;

const paraFora = (url, corpo) => fetch(url, {
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(corpo),
  redirect: 'error', signal: AbortSignal.timeout(B.PRAZO_MS),
});
/** Volta para a página com o que aconteceu (nunca um JSON cru na tela da pessoa). */
function voltar(res, como) {
  res.statusCode = 302;
  res.setHeader('location', `/central?google=${como}`);
  res.setHeader('cache-control', 'no-store');
  res.end();
}
/** Tira o acesso guardado, do Google e daqui. Sem resposta do Google, o nosso lado apaga do mesmo jeito. */
async function desconectar(user) {
  const guardado = await B.read(registro(user));
  if (!guardado) return;
  try { await paraFora('https://oauth2.googleapis.com/revoke', { token: B.decrypt(guardado.refresh, registro(user)) }); } catch { /* a pessoa também pode tirar em myaccount.google.com/permissions */ }
  await B.remove(registro(user));
}
const desafio = (segredo) => crypto.createHash('sha256').update(segredo).digest('base64url');

async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
      const user = B.requireSession(req);
      await B.limitar(req);
      if (B.body(req).acao !== 'desconectar') return B.send(res, 400, { erro: 'Ação desconhecida.' });
      await desconectar(user);
      return B.send(res, 200, { conectado: false });
    }
    if (req.method !== 'GET') { res.setHeader('allow', 'GET, POST'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    const [clientId, clientSecret, redirect] = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'].map(B.secret);
    const user = B.session(req);
    if (!user) return voltar(res, 'sessao');
    await B.limitar(req);
    const q = req.query || {};
    if (!q.code && !q.error) {
      // a ida: o "state" amarra a volta a este navegador, e o PKCE ao pedido que saiu daqui
      const [state, segredo] = [crypto.randomBytes(24).toString('hex'), crypto.randomBytes(32).toString('base64url')];
      B.setCookie(res, COOKIE, `${state}.${segredo}`, 600);
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: clientId, redirect_uri: redirect, response_type: 'code', access_type: 'offline', prompt: 'consent',
        state, code_challenge: desafio(segredo), code_challenge_method: 'S256', scope: ESCOPOS.join(' '),
      }).toString();
      res.statusCode = 302;
      res.setHeader('location', url.toString());
      res.setHeader('cache-control', 'no-store');
      return res.end();
    }
    // a volta
    const [state, segredo] = (B.cookies(req)[COOKIE] || '').split('.');
    B.setCookie(res, COOKIE, '', 0);
    if (q.error) return voltar(res, q.error === 'access_denied' ? 'cancelado' : 'erro');
    if (!state || !segredo || !B.iguais(String(q.state || ''), state)) return voltar(res, 'estado');
    const r = await paraFora('https://oauth2.googleapis.com/token', { code: String(q.code), client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: segredo }).catch(() => null);
    const token = r && r.ok ? await r.json().catch(() => null) : null;
    if (!token || typeof token.refresh_token !== 'string' || !token.refresh_token) return voltar(res, 'erro');
    let email = '';
    try {
      const perfil = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { authorization: `Bearer ${token.access_token}` }, redirect: 'error', signal: AbortSignal.timeout(B.PRAZO_MS) });
      const p = await perfil.json();
      email = typeof p.email === 'string' ? p.email.slice(0, 200) : '';
    } catch { /* sem o e-mail, a página só não diz de quem é a conta */ }
    await B.write(registro(user), { refresh: B.encrypt(token.refresh_token, registro(user)), email, conectadoEm: new Date().toISOString() });
    return voltar(res, 'conectado');
  } catch (e) { return B.handleError(res, e); }
}
module.exports = handler;
module.exports.desconectar = desconectar;
module.exports.registro = registro;
module.exports.ESCOPOS = ESCOPOS;
