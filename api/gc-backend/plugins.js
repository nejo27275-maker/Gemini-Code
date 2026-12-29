'use strict';
// As integrações do servidor e o estado de cada uma: pronta, faltando configurar, ou que ainda não existe aqui (e onde ela já
// funciona). É só leitura: não há botão de ligar o que não faria nada.
const B = require('./_lib');

const CATALOGO = Object.freeze([
  { id: 'google', nome: 'Google Agenda, Tarefas e Gmail', descricao: 'Só leitura: os seus compromissos, as tarefas e quantos e-mails não lidos.', estado: () => (B.faltam([...B.PARA_ABRIR, ...B.PARA_O_GOOGLE]).length ? 'falta' : 'pronto') },
  { id: 'gemini', nome: 'Gemini', descricao: 'A chave fica cifrada no seu navegador (página Chaves) e não passa por este servidor.' },
  { id: 'ias', nome: 'OpenAI, Claude e outras IAs', descricao: 'No chat, com a sua chave (página Chaves). As chaves não passam por este servidor.' },
  { id: 'mcp', nome: 'Conectores MCP', descricao: 'No gemini-code instalado no aparelho (gemini-code mcp).' },
]);

module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    if (req.method !== 'GET') { res.setHeader('allow', 'GET'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    B.requireSession(req);
    await B.limitar(req);
    return B.send(res, 200, { plugins: CATALOGO.map(({ estado, ...p }) => ({ ...p, estado: estado ? estado() : 'fora' })) });
  } catch (e) { return B.handleError(res, e); }
};
