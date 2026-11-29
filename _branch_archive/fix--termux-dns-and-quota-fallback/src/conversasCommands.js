// src/conversasCommands.js (v0.65.0) — "gemini-code conversas ...": as conversas do site guardadas, pelo terminal.
//   (sem nada) / listar [--buscar TEXTO]   a lista (as fixadas primeiro, depois a mais recente)
//   ver ID                                 a conversa (as falas, sem os resultados das ferramentas)
//   exportar ID [--saida ARQUIVO.md]       em Markdown (nunca por cima de outro arquivo)
//   renomear ID "NOME" | fixar ID | soltar ID | apagar ID (pergunta)
'use strict';

const fs = require('fs');
const path = require('path');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });
const AJUDA = [
  'Uso: gemini-code conversas [listar] [--buscar TEXTO]     as conversas guardadas pelo site (como no ChatGPT)',
  '     gemini-code conversas ver ID | exportar ID [--saida conversa.md]',
  '     gemini-code conversas renomear ID "NOME" | fixar ID | soltar ID | apagar ID',
  '  No site (gemini-code site), a lista fica do lado do chat: abra uma antiga e continue de onde parou.',
];

function lerFlags(args) {
  const f = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a === '--buscar' || a === '--saida') {
      if (i + 1 >= args.length) throw new Error(`${a} precisa de um valor`);
      f[a.slice(2)] = String(args[++i]);
    } else if (a.startsWith('--')) throw new Error(`opção desconhecida: ${a.slice(0, 40)}`);
    else f._.push(a);
  }
  return f;
}
const quando = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '?'; };

/**
 * @param {string[]} args
 * @param {{ store?, ask?, paraExibicao? }} [deps]
 */
async function executar(args = [], deps = {}) {
  const C = require('./conversas');
  const store = deps.store || C.criarStore();
  const ask = deps.ask || ((q) => require('./ui/prompt').ask(q));
  const exibir = deps.paraExibicao || ((h, o) => require('./site/servidor').paraExibicao(h, o));
  const [sub, ...resto] = args;
  try {
    const f = lerFlags(resto);
    const exigir = () => {
      const id = f._[0];
      if (!id) throw new Error('diga o id da conversa (veja: gemini-code conversas)');
      return store.abrir(id);
    };
    switch (sub) {
      case undefined:
      case 'listar':
      case 'lista': {
        const lista = store.listar({ busca: f.buscar || '' });
        if (!lista.length) return ok(L('texto', f.buscar ? 'Nenhuma conversa com isso.' : 'Nenhuma conversa guardada ainda.'), L('dim', 'As conversas do site ficam guardadas sozinhas: gemini-code site'));
        return ok(...lista.map((e) => L(e.fixada ? 'ok' : 'texto', `${e.fixada ? '★ ' : ''}${e.id}  ${quando(e.atualizadaEm)}  ${e.titulo}${e.aliado ? ` (com ${e.aliado})` : ''} · ${e.mensagens} mensagem(ns)`)));
      }
      case 'ajuda':
      case 'help':
      case '--help':
        return ok(...AJUDA.map((t) => L('texto', t)));
      case 'ver': {
        const c = exigir();
        const linhas = [L('ok', `${c.titulo}  (${quando(c.criadaEm)}${c.aliado ? `, com ${c.aliado}` : ''})`)];
        for (const m of exibir(c.historico, { max: 10000 })) {
          if (m.quem === 'voce') linhas.push(L('texto', ''), L('ok', 'Você:'), L('texto', m.texto));
          else if (m.quem === 'agente') linhas.push(L('texto', ''), L('dim', 'Gemini Code:'), L('texto', m.texto || '(usou ferramentas)'));
          else linhas.push(L('dim', m.texto));
        }
        return ok(...linhas);
      }
      case 'exportar': {
        const c = exigir();
        const md = C.paraMarkdown(c, exibir(c.historico, { max: 10000 }));
        if (!f.saida) return ok(...md.split('\n').map((t) => L('texto', t)));
        const destino = path.resolve(f.saida);
        fs.writeFileSync(destino, md, { flag: 'wx', mode: 0o600 }); // nunca por cima de outro arquivo
        return ok(L('ok', `Exportada para ${destino}`));
      }
      case 'renomear': {
        const nome = f._.slice(1).join(' ');
        const e = store.renomear(f._[0] || '', nome);
        return ok(L('ok', `Agora se chama: ${e.titulo}`));
      }
      case 'fixar':
      case 'soltar': {
        const e = store.fixar(f._[0] || '', sub === 'fixar');
        return ok(L('ok', e.fixada ? `"${e.titulo}" fixada no topo.` : `"${e.titulo}" não está mais fixada.`));
      }
      case 'apagar':
      case 'remover': {
        const c = exigir();
        const r = await ask(`Apagar a conversa "${require('./ui/textoSeguro').paraExibir(c.titulo)}"? Ela não volta. (s/N) `);
        if (!/^\s*s(im)?\s*$/i.test(String(r || ''))) return ok(L('dim', 'Nada mudou.'));
        store.apagar(c.id);
        return ok(L('ok', 'Conversa apagada.'));
      }
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${String(sub).slice(0, 40)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(e && e.message ? e.message : String(e));
  }
}

module.exports = { executar, AJUDA };
