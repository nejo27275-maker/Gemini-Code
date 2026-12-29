'use strict';
// Abre (ou renova) a sessão deste navegador, diz o que falta configurar e, com "apagar", some com tudo o que é dela.
const B = require('./_lib');
module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    const falta = B.faltam(B.PARA_ABRIR);
    if (falta.length) return B.send(res, 503, { erro: 'O servidor da Central ainda não foi configurado.', falta });
    await B.limitar(req);
    if (req.method === 'POST' && B.body(req).acao === 'apagar') {
      const id = B.requireSession(req);
      await require('./google').desconectar(id);
      await B.remove(...B.DA_PESSOA.map((k) => k + id));
      B.endSession(res);
      return B.send(res, 200, { apagado: true });
    }
    if (!await B.renovar(req, res)) B.newSession(res);
    return B.send(res, 200, { autenticado: true, sessao: 'ativa' });
  } catch (e) { return B.handleError(res, e); }
};
