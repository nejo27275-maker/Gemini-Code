'use strict';
const crypto = require('node:crypto');
const B = require('./_lib');
function setCookie(res, name, value, maxAge) {
  res.setHeader('set-cookie', name + '=' + encodeURIComponent(value) + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + maxAge);
}
function readCookie(req, name) {
  const part = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(name + '='));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
}
module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req) && req.method !== 'GET') return B.send(res, 403, { erro: 'Origem não permitida.' });
    const clientId = B.secret('GOOGLE_CLIENT_ID');
    const clientSecret = B.secret('GOOGLE_CLIENT_SECRET');
    const redirect = B.secret('GOOGLE_REDIRECT_URI');
    const user = B.requireSession(req);
    if (req.method !== 'GET') { res.setHeader('allow', 'GET'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    if (req.query && req.query.error) return B.send(res, 400, { erro: 'A autorização do Google foi cancelada.' });
    if (req.query && req.query.code) {
      const state = String(req.query.state || '');
      const expected = readCookie(req, 'gc_google_state');
      setCookie(res, 'gc_google_state', '', 0);
      if (!state || state !== expected) return B.send(res, 400, { erro: 'Estado OAuth inválido. Tente conectar novamente.' });
      const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: String(req.query.code), client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: 'authorization_code' }) });
      const token = await response.json();
      if (!response.ok || !token.refresh_token) return B.send(res, 502, { erro: 'O Google não forneceu uma autorização renovável. Tente novamente e aceite o acesso offline.' });
      let email = '';
      try {
        const profile = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { authorization: 'Bearer ' + token.access_token } });
        const p = await profile.json(); email = p.email || '';
      } catch {}
      await B.write('gc:google:' + user, { refresh: B.encrypt(token.refresh_token), email, conectadoEm: new Date().toISOString() });
      res.statusCode = 302; res.setHeader('location', '/central?google=conectado'); res.end(); return;
    }
    const state = crypto.randomBytes(24).toString('hex');
    setCookie(res, 'gc_google_state', state, 600);
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: 'code', access_type: 'offline', prompt: 'consent',
      include_granted_scopes: 'true', state,
      scope: ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events.readonly', 'https://www.googleapis.com/auth/tasks.readonly', 'https://www.googleapis.com/auth/gmail.readonly'].join(' ')
    }).toString();
    res.statusCode = 302; res.setHeader('location', url.toString()); res.end();
  } catch (e) { return B.handleError(res, e); }
};
