'use strict';
const B = require('./_lib');
async function google(path, token) {
  const r = await fetch('https://www.googleapis.com' + path, { headers: { authorization: 'Bearer ' + token } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error && d.error.message || 'O Google recusou a consulta.'), { status: r.status === 401 ? 401 : 502 });
  return d;
}
module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    if (req.method !== 'GET') { res.setHeader('allow', 'GET'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    const user = B.requireSession(req), saved = await B.read('gc:google:' + user);
    if (!saved || !saved.refresh) return B.send(res, 200, { conectado: false, configurar: '/api/gc-backend/google?acao=conectar' });
    const clientId = B.secret('GOOGLE_CLIENT_ID'), clientSecret = B.secret('GOOGLE_CLIENT_SECRET');
    const refresh = B.decrypt(saved.refresh);
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: 'refresh_token' }) });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok) throw Object.assign(new Error('Não foi possível renovar a autorização do Google. Reconecte a conta.'), { status: 401 });
    const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString(), end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2).toISOString();
    const [events, tasksLists, unread] = await Promise.all([
      google('/calendar/v3/calendars/primary/events?timeMin=' + encodeURIComponent(start) + '&timeMax=' + encodeURIComponent(end) + '&singleEvents=true&orderBy=startTime&maxResults=50', token.access_token),
      google('/tasks/v1/users/@me/lists?maxResults=20', token.access_token),
      google('/gmail/v1/users/me/messages?q=is%3Aunread+in%3Ainbox&maxResults=10', token.access_token)
    ]);
    const tasks = await Promise.all((tasksLists.items || []).slice(0, 5).map(async list => {
      const d = await google('/tasks/v1/lists/' + encodeURIComponent(list.id) + '/tasks?showCompleted=false&maxResults=20', token.access_token);
      return (d.items || []).map(t => ({ titulo: t.title, prazo: t.due || null, lista: list.title }));
    }));
    return B.send(res, 200, {
      conectado: true, conta: saved.email || '', eventos: (events.items || []).map(e => ({ id: e.id, titulo: e.summary || '(sem título)', inicio: e.start && (e.start.dateTime || e.start.date), fim: e.end && (e.end.dateTime || e.end.date), local: e.location || '' })),
      tarefas: tasks.flat(), emailsNaoLidos: Number(unread.resultSizeEstimate) || (unread.messages || []).length, atualizadoEm: now.toISOString()
    });
  } catch (e) { return B.handleError(res, e); }
};
