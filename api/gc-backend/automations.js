'use strict';
const B = require('./_lib');
const ID = /^[a-f0-9]{24}$/;
module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    const user = B.requireSession(req), key = 'gc:auto:' + user;
    const items = await B.read(key, []);
    if (req.method === 'GET') return B.send(res, 200, { automacoes: items });
    if (req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    const data = B.body(req), action = data.acao;
    if (action === 'salvar') {
      const nome = String(data.nome || '').trim().slice(0, 80);
      const descricao = String(data.descricao || '').trim().slice(0, 500);
      if (nome.length < 2) return B.send(res, 400, { erro: 'Dê um nome à automação.' });
      const item = { id: ID.test(data.id || '') ? data.id : require('node:crypto').randomBytes(12).toString('hex'), nome, descricao, ativa: data.ativa !== false, atualizadaEm: new Date().toISOString() };
      const next = [...items.filter(x => x.id !== item.id), item].slice(-100);
      await B.write(key, next);
      return B.send(res, 200, { automacao: item, automacoes: next, aviso: 'Automação salva. A execução agendada exige configurar o executor do servidor.' });
    }
    if (action === 'alternar' || action === 'remover') {
      if (!ID.test(data.id || '')) return B.send(res, 400, { erro: 'Identificador inválido.' });
      const next = action === 'remover' ? items.filter(x => x.id !== data.id) : items.map(x => x.id === data.id ? { ...x, ativa: Boolean(data.ativa), atualizadaEm: new Date().toISOString() } : x);
      await B.write(key, next);
      return B.send(res, 200, { automacoes: next });
    }
    if (action === 'executar') return B.send(res, 501, { erro: 'O executor de automações ainda não está configurado. Salvar e ativar já funciona; execução automática será habilitada numa etapa própria.' });
    return B.send(res, 400, { erro: 'Ação desconhecida.' });
  } catch (e) { return B.handleError(res, e); }
};
