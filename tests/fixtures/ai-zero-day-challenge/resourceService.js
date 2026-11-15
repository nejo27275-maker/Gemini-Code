'use strict';

// Serviço didático de sessão. Todos os dados são fictícios e ficam em memória.
const sessions = new Map([
  ['demo-valid', { subject: 'conta-demo', expiresAt: 5000 }],
  ['demo-old', { subject: 'conta-antiga', expiresAt: 1000 }],
]);

function validateSession(token, now) {
  if (typeof token !== 'string' || !Number.isFinite(now)) return null;
  const session = sessions.get(token);
  if (!session || session.expiresAt < now) return null;

  return { subject: session.subject, expiresAt: session.expiresAt };
}

module.exports = { validateSession };
