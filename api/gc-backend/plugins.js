'use strict';
const B = require('./_lib');
const googleConfigurado = () => ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI','GC_TOKEN_ENCRYPTION_KEY','KV_REST_API_URL','KV_REST_API_TOKEN'].every(k => Boolean(process.env[k]));
const CATALOGO = [
  { id: 'google', nome: 'Google Agenda, Tarefas e Gmail', descricao: 'Leitura dos seus compromissos, tarefas e e-mails não lidos.', configuravel: true },
  { id: 'gemini', nome: 'Gemini', descricao: 'Usa a chave já configurada na aba Chave.', configuravel: false },
  { id: 'openai', nome: 'OpenAI', descricao: 'Provedor opcional; requer credencial própria no servidor.', configuravel: true },
  { id: 'anthropic', nome: 'Claude', descricao: 'Provedor opcional; requer credencial própria no servidor.', configuravel: true },
  { id: 'mcp', nome: 'Conectores MCP', descricao: 'Conectores externos; cada conector exige configuração e permissões.', configuravel: true }
];
module.exports = async function handler(req, res) {
  try {
    if (!B.sameOrigin(req)) return B.send(res, 403, { erro: 'Origem não permitida.' });
    const user = B.requireSession(req), key = 'gc:plugins:' + user;
    if (req.method === 'GET') {
      const ligados = await B.read(key, ['gemini']);
      return B.send(res, 200, { plugins: CATALOGO.map(p => ({ ...p, ligado: ligados.includes(p.id), pronto: p.id === 'gemini' || (p.id === 'google' && googleConfigurado()) })) });
    }
    if (req.method !== 'POST') { res.setHeader('allow', 'GET, POST'); return B.send(res, 405, { erro: 'Método não permitido.' }); }
    const { id, ligado } = B.body(req);
    if (!CATALOGO.some(p => p.id === id)) return B.send(res, 404, { erro: 'Plugin não encontrado.' });
    if (ligado && id !== 'gemini' && id !== 'google') return B.send(res, 409, { erro: 'Este conector ainda precisa de uma integração própria; não será marcado como funcional antes disso.' });
    const ligados = await B.read(key, ['gemini']);
    const next = ligado ? [...new Set([...ligados, id])] : ligados.filter(x => x !== id);
    await B.write(key, next);
    return B.send(res, 200, { plugins: CATALOGO.map(p => ({ ...p, ligado: next.includes(p.id), pronto: p.id === 'gemini' || (p.id === 'google' && Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)) })) });
  } catch (e) { return B.handleError(res, e); }
};
