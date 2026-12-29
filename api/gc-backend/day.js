'use strict';
// O dia da pessoa no Google (só leitura): os compromissos de hoje e de amanhã no fuso DELA, as tarefas e quantos e-mails não
// lidos. Uma parte que falha não derruba as outras, e o texto de erro do Google nunca sai daqui.
const B = require('./_lib');
const { registro } = require('./google');

const FUSO_OK = /^[A-Za-z0-9_+\-/]{1,64}$/;
const texto = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');

/** O fuso que a página mandou, se for de verdade; senão, o de Brasília. */
function fusoValido(v) {
  try { if (typeof v === 'string' && FUSO_OK.test(v)) return new Intl.DateTimeFormat('en', { timeZone: v }).resolvedOptions().timeZone; } catch { /* não existe */ }
  return 'America/Sao_Paulo';
}
/** Quantos milissegundos o relógio daquele fuso está à frente do UTC no instante `t`. */
function deslocamento(t, fuso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}
/** Quando começa, naquele fuso, o dia de `agora` (mais 1 = amanhã...). A segunda volta acerta o horário de verão. */
function inicioDoDia(agora, fuso, mais = 0) {
  const [a, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora).split('-').map(Number);
  const meiaNoite = Date.UTC(a, m - 1, d + mais);
  let t = meiaNoite;
  for (let i = 0; i < 2; i++) t = meiaNoite - deslocamento(t, fuso);
  return new Date(t);
}

async function google(url, token) {
  let r;
  try { r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(B.PRAZO_MS) }); } catch { throw new Error('o Google não respondeu a tempo'); }
  if (r.status === 401 || r.status === 403) throw new Error('o Google não deixou ler: conecte de novo e aceite este acesso');
  if (r.status === 429) throw new Error('o Google pediu para esperar um pouco');
  const d = r.ok ? await r.json().catch(() => null) : null;
  if (!d) throw new Error('o Google não respondeu direito');
  return d;
}
/** O acesso de agora (vale uma hora) a partir do que ficou guardado. null: a pessoa tirou a permissão, ou ela venceu. */
async function acesso(guardado, user) {
  let refresh;
  try { refresh = B.decrypt(guardado.refresh, registro(user)); } catch { return null; } // a chave da cifra mudou na Vercel, ou o registro não é desta sessão
  let r;
  try {
    r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, redirect: 'error', signal: AbortSignal.timeout(B.PRAZO_MS),
      body: new URLSearchParams({ client_id: B.secret('GOOGLE_CLIENT_ID'), client_secret: B.secret('GOOGLE_CLIENT_SECRET'), refresh_token: refresh, grant_type: 'refresh_token' }),
    });
  } catch (e) { if (e.status) throw e; throw B.erro(502, 'O Google não respondeu a tempo. Tente de novo em instantes.'); }
  const d = await r.json().catch(() => ({}));
  if (r.ok && typeof d.access_token === 'string') return d.access_token;
  if (d.error === 'invalid_grant') return null;
  throw B.erro(502, 'O Google recusou a renovação do acesso. Confira o cliente OAuth configurado na Vercel.');
}

async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    if (req.method !== 'GET') { res.setHeader('allow', 'GET'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    const user = B.requireSession(req);
    await B.limitar(req);
    const guardado = await B.read(registro(user));
    const desligado = (mais = {}) => B.send(res, 200, { conectado: false, configurar: '/api/gc-backend/google', falta: B.faltam(B.PARA_O_GOOGLE), ...mais });
    if (!guardado || !guardado.refresh) return desligado();
    const token = await acesso(guardado, user);
    if (!token) { await B.remove(registro(user)); return desligado({ expirou: true }); }
    const agora = new Date();
    const fuso = fusoValido(req.query && req.query.fuso);
    const [de, ate] = [inicioDoDia(agora, fuso), inicioDoDia(agora, fuso, 2)];
    const erros = {};
    const parte = (nome, fn, vazio) => fn().catch((e) => { erros[nome] = e.message; return vazio; });
    const [eventos, tarefas, emails] = await Promise.all([
      parte('agenda', async () => {
        const d = await google(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${new URLSearchParams({ timeMin: de.toISOString(), timeMax: ate.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '50', timeZone: fuso })}`, token);
        return (Array.isArray(d.items) ? d.items : []).map((e) => ({
          id: texto(e.id, 200), titulo: texto(e.summary) || '(sem título)', diaTodo: Boolean(e.start && e.start.date),
          inicio: texto(e.start && (e.start.dateTime || e.start.date), 40), fim: texto(e.end && (e.end.dateTime || e.end.date), 40), local: texto(e.location),
        }));
      }, []),
      parte('tarefas', async () => {
        const d = await google('https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=20', token);
        const listas = (Array.isArray(d.items) ? d.items : []).slice(0, 5);
        const cada = await Promise.all(listas.map(async (l) => {
          const t = await google(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(l.id)}/tasks?showCompleted=false&maxResults=20`, token);
          return (Array.isArray(t.items) ? t.items : []).filter((x) => texto(x.title)).map((x) => ({ titulo: texto(x.title), prazo: texto(x.due, 40) || null, lista: texto(l.title, 80) }));
        }));
        return cada.flat().sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999'));
      }, []),
      // o número certo é o da caixa de entrada; o "resultSizeEstimate" de uma busca é só um palpite
      parte('emails', async () => Number((await google('https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX', token)).messagesUnread) || 0, null),
    ]);
    return B.send(res, 200, { conectado: true, conta: texto(guardado.email, 200), eventos, tarefas, emailsNaoLidos: emails, erros, fuso, atualizadoEm: agora.toISOString() });
  } catch (e) { return B.handleError(res, e); }
}
module.exports = handler;
module.exports.inicioDoDia = inicioDoDia;
module.exports.fusoValido = fusoValido;
