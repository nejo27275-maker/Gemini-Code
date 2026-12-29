'use strict';
// As ideias de automação guardadas no servidor. Quem monta e roda uma automação é a página Automações: aqui fica o rascunho
// (o nome e o que ela deve fazer), e a Central leva cada um para lá. O servidor não executa nada.
const crypto = require('node:crypto');
const B = require('./_lib');

const ID = /^[a-f0-9]{24}$/;
const MAX = 100;
const linha = (v, max) => (typeof v === 'string' ? Array.from(v, (c) => (c.codePointAt(0) < 0x20 || c.codePointAt(0) === 0x7f ? ' ' : c)).join('').trim().slice(0, max) : '');

module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    const key = `gc:auto:${B.requireSession(req)}`;
    await B.limitar(req);
    const data = req.method === 'POST' ? B.body(req) : {};
    const guardado = await B.read(key, []);
    const items = Array.isArray(guardado) ? guardado : [];
    if (req.method === 'GET') return B.send(res, 200, { automacoes: items });
    if (data.acao === 'salvar') {
      const [nome, descricao] = [linha(data.nome, 80), linha(data.descricao, 500)];
      if (nome.length < 2) return B.send(res, 400, { erro: 'Dê um nome à automação.' });
      const velho = items.find((x) => x.id === data.id);
      if (!velho && items.length >= MAX) return B.send(res, 409, { erro: `São no máximo ${MAX} ideias: apague uma para guardar outra.` });
      const item = { id: velho ? velho.id : crypto.randomBytes(12).toString('hex'), nome, descricao, ativa: data.ativa !== false, atualizadaEm: new Date().toISOString() };
      const next = velho ? items.map((x) => (x === velho ? item : x)) : [...items, item];
      await B.write(key, next);
      return B.send(res, 200, { automacao: item, automacoes: next, aviso: 'Guardada. Para ela rodar, monte em Automações: o servidor só guarda a ideia.' });
    }
    if (data.acao === 'alternar' || data.acao === 'remover') {
      if (!ID.test(typeof data.id === 'string' ? data.id : '')) return B.send(res, 400, { erro: 'Identificador inválido.' });
      const next = data.acao === 'remover' ? items.filter((x) => x.id !== data.id) : items.map((x) => (x.id === data.id ? { ...x, ativa: Boolean(data.ativa), atualizadaEm: new Date().toISOString() } : x));
      await B.write(key, next);
      return B.send(res, 200, { automacoes: next });
    }
    if (data.acao === 'executar') return B.send(res, 501, { erro: 'O servidor não executa automações: abra a página Automações, que monta e roda.' });
    return B.send(res, 400, { erro: 'Ação desconhecida.' });
  } catch (e) { return B.handleError(res, e); }
};
