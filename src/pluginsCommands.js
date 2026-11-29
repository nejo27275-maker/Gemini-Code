// src/pluginsCommands.js (v0.65.0) — "gemini-code plugins ...": as ferramentas extras (ligar e desligar no chat
// comum), os conectores (MCP) e as skills, pelo terminal. Um plugin sensível pergunta antes de ligar.
'use strict';

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });
const AJUDA = [
  'Uso: gemini-code plugins                 as ferramentas extras (● ligada no chat comum), os conectores e as skills',
  '     gemini-code plugins ligar ID | desligar ID',
  '  No site, a página Plugins (na lista do lado do chat) faz o mesmo.',
];

/**
 * @param {string[]} args
 * @param {{ plugins?, ask? }} [deps]
 */
async function executar(args = [], deps = {}) {
  const P = deps.plugins || require('./plugins');
  const ask = deps.ask || ((q) => require('./ui/prompt').ask(q));
  const [sub, id] = args;
  try {
    switch (sub) {
      case undefined:
      case 'listar':
      case 'lista': {
        const linhas = [L('ok', 'Ferramentas extras (no chat comum; os aliados têm as suas):')];
        for (const p of P.lista()) linhas.push(L(p.ligado ? 'ok' : 'texto', `  ${p.ligado ? '●' : p.parcial ? '◐' : '○'} ${p.id}: ${p.nome}${p.sensivel ? ' (sensível)' : ''} — ${p.descricao}`));
        const con = P.conectores();
        linhas.push(L('ok', `Conectores (MCP): ${con.length ? con.map((c) => `${c.nome}${c.ligado ? '' : ' (desligado)'}`).join(', ') : 'nenhum'}`));
        const sk = P.skills();
        linhas.push(L('ok', `Skills: ${sk.length ? sk.map((s) => s.nome).join(', ') : 'nenhuma'}`));
        linhas.push(L('dim', 'Ligar: gemini-code plugins ligar ID · desligar: gemini-code plugins desligar ID'));
        return ok(...linhas);
      }
      case 'ligar':
      case 'desligar': {
        if (!id) return falha(`diga qual: gemini-code plugins ${sub} ID (veja: gemini-code plugins)`);
        const ligar = sub === 'ligar';
        const p = P.lista().find((x) => x.id === id);
        if (!p) return falha('esse plugin não existe (veja: gemini-code plugins)');
        let confirmado = false;
        if (ligar && p.sensivel) {
          const r = await ask(`${p.aviso}\nLigar "${p.nome}" no chat comum? (s/N) `);
          if (!/^\s*s(im)?\s*$/i.test(String(r || ''))) return ok(L('dim', 'Nada mudou.'));
          confirmado = true;
        }
        const novo = P.ligar(id, ligar, { confirmado });
        return ok(L('ok', novo.ligado ? `"${novo.nome}" ligado no chat comum.` : `"${novo.nome}" desligado (só nos aliados que o usam).`));
      }
      case 'ajuda':
      case 'help':
      case '--help':
        return ok(...AJUDA.map((t) => L('texto', t)));
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${String(sub).slice(0, 40)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(e && e.message ? e.message : String(e));
  }
}

module.exports = { executar, AJUDA };
