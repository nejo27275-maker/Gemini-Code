'use strict';
const B = require('./_lib');
module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    let id = B.session(req);
    if (!id) id = B.newSession(res);
    return B.send(res, 200, { autenticado: true, sessao: 'ativa' });
  } catch (e) { return B.handleError(res, e); }
};
