// src/bibliaCommands.js (v0.62.0) — "gemini-code biblia ...": a Bíblia pelo terminal.
//   (sem nada) / abrir             abre a página da Bíblia no navegador (o bin cuida, pelo src/siteComando.js)
//   "João 3:16" | ler REF          um trecho (ou um capítulo inteiro)
//   dia                            o versículo do dia
//   buscar TERMO [--livro L]       busca uma palavra ou expressão
//   livros | traducoes
//   baixar                         baixa a Bíblia Livre (eBible.org, licença aberta CC BY 4.0) e instala
//   importar CAMINHO --id ID [--nome N] [--licenca L] [--atribuicao T] [--fonte F] [--substituir]
//   remover ID                     tira uma tradução (pergunta)
//   plano [planos|iniciar ID|marcar [DIA]|desmarcar DIA|parar]
//   favoritos | favoritar REF | desfavoritar REF
//   lembrete HH:MM | lembrete parar  um aviso por dia na hora da leitura (rotina "lembrete", sem IA)
//   aliado                         cria o aliado "biblia" (estudo bíblico)
'use strict';

const fs = require('fs');
const path = require('path');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });

const SUBCOMANDOS = ['ler', 'dia', 'buscar', 'livros', 'traducoes', 'traduções', 'baixar', 'importar', 'remover', 'plano', 'favoritos', 'favoritar', 'desfavoritar', 'lembrete', 'aliado', 'ajuda', 'help', '--help', 'abrir'];

const AJUDA = [
  'Uso: gemini-code biblia                         abre a Bíblia no navegador (ler, ouvir, planos, favoritos e a IA)',
  '     gemini-code biblia "João 3:16"              um trecho (ou um capítulo: "Salmos 23")',
  '     gemini-code biblia dia                      o versículo do dia',
  '     gemini-code biblia buscar "amor" [--livro João]',
  '     gemini-code biblia baixar                   baixa a Bíblia Livre (licença aberta) para este aparelho',
  '     gemini-code biblia importar ARQUIVO --id ID [--nome "Nome"] [--licenca "..."]   outra tradução (USFM em ZIP/pasta, ou VPL)',
  '     gemini-code biblia plano [planos|iniciar ano|marcar|desmarcar DIA|parar]',
  '     gemini-code biblia favoritos | favoritar "Fp 4:13" | desfavoritar "Fp 4:13"',
  '     gemini-code biblia lembrete 07:00 | lembrete parar   um aviso por dia na hora da leitura',
  '     gemini-code biblia aliado                   cria o aliado "biblia" (estudo, pelo chat, pela voz e pelo site)',
  '  Opções de abrir: --porta 8765, --sem-abrir (só mostra o endereço)',
];

const INSTRUCOES_BIBLIA = [
  'Você ajuda a pessoa a ler e estudar a Bíblia, em português simples, com respeito e carinho.',
  'Cite SEMPRE o texto que a ferramenta "biblia" devolve, com a referência e a tradução (ação "ler"); nunca cite versículo de memória. Se a Bíblia não estiver instalada, diga como instalar (gemini-code biblia baixar).',
  'Separe o que o texto diz do que é interpretação. Quando as tradições cristãs (católica, evangélicas, ortodoxa) entendem um trecho de jeitos diferentes, apresente as principais com respeito, sem dizer que uma é a certa, a não ser que a pessoa peça a visão de uma tradição.',
  'Explique o contexto: quem escreveu, para quem, quando, o gênero do livro (narrativa, poesia, profecia, carta) e o que vem antes e depois do trecho.',
  'Nunca use a Bíblia para desprezar ou atacar pessoas, grupos ou outras religiões. Não pressione decisões de fé.',
  'Para o plano de leitura e os favoritos use a ferramenta "biblia_plano" (são pessoais; trocar ou parar o plano pergunta à pessoa).',
  'Para conselho espiritual numa decisão pessoal séria, sugira também conversar com o pastor, o padre ou um líder da comunidade dela. Se a pessoa falar em se machucar ou em tirar a vida, acolha e passe o CVV (188, ligação grátis, 24 horas) e, em perigo agora, o SAMU (192).',
].join('\n');
const INICIADORES_BIBLIA = ['Qual é o versículo de hoje? Me explica', 'Me ajuda a começar um plano de leitura', 'O que é a parábola do filho pródigo?', 'Explica o Salmo 23', 'Onde a Bíblia fala sobre ansiedade?'];

function lerFlags(args) {
  const f = { _: [] };
  const COM_VALOR = ['--livro', '--traducao', '--id', '--nome', '--abreviacao', '--licenca', '--atribuicao', '--fonte', '--inicio', '--porta', '--timezone'];
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (COM_VALOR.includes(a)) {
      if (i + 1 >= args.length) throw new Error(`${a} precisa de um valor`);
      f[a.slice(2)] = String(args[++i]);
    } else if (a === '--substituir') f.substituir = true;
    else if (a === '--sem-abrir') f.semAbrir = true;
    else if (a.startsWith('--')) throw new Error(`opção desconhecida: ${a.slice(0, 40)}`);
    else f._.push(a);
  }
  return f;
}

/** O trecho em linhas: "16 Porque..." e a tradução. */
function linhasDoTrecho(r) {
  return [
    L('ok', `${r.referencia} (${r.traducao.nome})`),
    ...r.versos.map((v) => L('texto', `${v.n} ${v.t}`)),
    ...(r.traducao.atribuicao ? [L('dim', r.traducao.atribuicao)] : []),
  ];
}
function linhasDoPlano(B, e) {
  if (!e) return [L('texto', 'Nenhum plano de leitura. Os planos:'), ...Object.entries(B.PLANOS).map(([id, p]) => L('texto', `  ${id.padEnd(13)} ${p.nome}`)), L('dim', 'Começar: gemini-code biblia plano iniciar ano')];
  const barra = '█'.repeat(Math.round(e.porcentagem / 5)).padEnd(20, '░');
  return [
    L('ok', `${e.nome} — dia ${e.diaDeHoje} de ${e.dias}`),
    L(e.lidoHoje ? 'ok' : 'texto', `Hoje: ${e.hoje.texto}${e.lidoHoje ? ' ✓ lido' : ''}`),
    L('texto', `${barra} ${e.porcentagem}% · sequência: ${e.sequencia} ${e.sequencia === 1 ? 'dia' : 'dias'}`),
    ...(e.atrasados.length ? [L('aviso', `Atrasados: ${e.atrasados.length} ${e.atrasados.length === 1 ? 'dia' : 'dias'} (o primeiro: dia ${e.atrasados[0]}, ${B.textoDaLeitura(B.leiturasDoPlano(e.id, { canon: e.canon })[e.atrasados[0] - 1])})`)] : []),
    ...(e.terminou ? [L('ok', 'Você terminou o plano. Parabéns!')] : []),
    ...(!e.lidoHoje ? [L('dim', 'Leu? Marque com: gemini-code biblia plano marcar')] : []),
  ];
}

/**
 * @param {string[]} args
 * @param {{ biblia?, ask?, aliados?, rotinas?, fetch?, imprimir?, sinal?, hoje?: () => Date }} [deps]
 */
async function executar(args = [], deps = {}) {
  const B = deps.biblia || require('./biblia');
  const ask = deps.ask || ((q) => require('./ui/prompt').ask(q));
  const hoje = () => (deps.hoje ? deps.hoje() : new Date());
  let [sub, ...resto] = args;
  // "gemini-code biblia João 3:16": a referência direto
  if (sub !== undefined && !SUBCOMANDOS.includes(sub)) { resto = args; sub = 'ler'; }
  try {
    switch (sub) {
      case undefined:
      case 'ajuda':
      case 'help':
      case '--help':
        return ok(...AJUDA.map((t) => L('texto', t)));
      case 'ler': {
        const f = lerFlags(resto);
        if (!f._.length) return falha('diga o trecho, por exemplo: gemini-code biblia "João 3:16"');
        return ok(...linhasDoTrecho(B.ler(f._.join(' '), { traducao: f.traducao || null })));
      }
      case 'dia': {
        const f = lerFlags(resto);
        const v = B.versiculoDoDia({ data: hoje(), traducao: f.traducao || null });
        if (!v.texto) return ok(L('ok', `Versículo do dia: ${v.referencia}`), L('aviso', v.erro));
        return ok(L('ok', `Versículo do dia: ${v.referencia} (${v.traducao.nome})`), L('texto', v.texto));
      }
      case 'buscar': {
        const f = lerFlags(resto);
        const termo = f._.join(' ');
        const livro = f.livro ? B.livroDe(f.livro) : null;
        if (f.livro && !livro) return falha(`não reconheci o livro "${f.livro.slice(0, 40)}"`);
        const r = B.buscar(termo, { traducao: f.traducao || null, livro, max: 40 });
        if (!r.resultados.length) return ok(L('texto', `Nenhum versículo com "${termo.slice(0, 60)}" (${r.traducao.nome}).`));
        return ok(L('ok', `${r.total} ${r.total === 1 ? 'versículo' : 'versículos'} com "${termo.slice(0, 60)}"${r.total > r.resultados.length ? ` (os primeiros ${r.resultados.length})` : ''}:`), ...r.resultados.map((x) => L('texto', `${x.referencia}: ${x.trecho}`)));
      }
      case 'livros': {
        const f = lerFlags(resto);
        let ids = null;
        try { ids = new Set(B.traducao(f.traducao || null).livros.map((l) => l.id)); } catch { /* sem tradução: a lista inteira */ }
        const linha = (t) => B.LIVROS.filter((l) => l.testamento === t && (!ids || ids.has(l.id))).map((l) => `${l.nome} (${l.abrev})`).join(', ');
        return ok(L('ok', 'Antigo Testamento:'), L('texto', linha('AT')), L('ok', 'Novo Testamento:'), L('texto', linha('NT')), ...(ids ? [] : [L('dim', 'Nenhuma tradução instalada ainda: gemini-code biblia baixar')]));
      }
      case 'traducoes':
      case 'traduções': {
        const lista = B.traducoes();
        if (!lista.length) return ok(L('texto', 'Nenhuma tradução instalada.'), L('dim', 'Instale a Bíblia Livre (licença aberta): gemini-code biblia baixar'));
        return ok(...lista.flatMap((t, i) => [L('ok', `${t.id}${i === 0 ? ' (a principal)' : ''}: ${t.nome} — ${t.livros.length} livros, ${t.versos} versículos`), L('dim', `  Licença: ${t.licenca}${t.atribuicao ? ` · ${t.atribuicao}` : ''}`)]));
      }
      case 'baixar': {
        const imprimir = deps.imprimir || (() => {});
        imprimir(L('dim', `Baixando a Bíblia Livre de ${B.BIBLIA_LIVRE.fonte} (uns 2 MB)…`));
        let ultimo = 0;
        const t = await B.baixarBibliaLivre({
          fetch: deps.fetch, signal: deps.sinal,
          aoProgresso: (n) => { if (n - ultimo >= 512 * 1024) { ultimo = n; imprimir(L('dim', `  ${(n / 1024 / 1024).toFixed(1)} MB…`)); } },
        });
        return ok(
          L('ok', `Instalada: ${t.nome} — ${t.livros.length} livros, ${t.versos} versículos.`),
          L('dim', t.atribuicao),
          L('dim', 'Ler: gemini-code biblia "João 3:16" · no navegador: gemini-code biblia'),
        );
      }
      case 'importar': {
        const f = lerFlags(resto);
        if (!f._[0]) return falha('diga o arquivo: gemini-code biblia importar ARQUIVO --id ID');
        const id = f.id || path.basename(f._[0]).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
        const t = B.importar({ caminho: path.resolve(f._[0]) }, {
          id, nome: f.nome, abreviacao: f.abreviacao, licenca: f.licenca, atribuicao: f.atribuicao, fonte: f.fonte, substituir: Boolean(f.substituir),
        });
        return ok(L('ok', `Importada: ${t.nome} (id ${t.id}) — ${t.livros.length} livros, ${t.versos} versículos.`), L('dim', `Licença: ${t.licenca}`));
      }
      case 'remover': {
        const t = B.traducao(resto[0] || '__nenhuma__');
        const r = await ask(`Tirar a tradução "${t.nome}" (${t.id}) deste aparelho? (s/N) `);
        if (!/^\s*s(im)?\s*$/i.test(String(r || ''))) return ok(L('dim', 'Nada mudou.'));
        B.remover(t.id);
        return ok(L('ok', `Tradução "${t.nome}" removida.`));
      }
      case 'plano': {
        const [acao = 'status', ...mais] = resto;
        const f = lerFlags(mais);
        const dia = B.diaLocal(hoje());
        if (acao === 'status' || acao === 'hoje') return ok(...linhasDoPlano(B, B.estadoDoPlano({ hoje: dia })));
        if (acao === 'planos') return ok(...Object.entries(B.PLANOS).map(([id, p]) => L('texto', `${id.padEnd(13)} ${p.nome} (${p.dias} dias)`)));
        if (acao === 'iniciar') {
          const id = f._[0];
          if (!B.planoValido(id)) return falha(`diga o plano: ${Object.keys(B.PLANOS).join(', ')}`);
          const atual = B.estadoDoPlano({ hoje: dia });
          if (atual) {
            const r = await ask(`Trocar o plano "${atual.nome}" (${atual.porcentagem}% feito) por "${B.PLANOS[id].nome}"? O progresso se perde. (s/N) `);
            if (!/^\s*s(im)?\s*$/i.test(String(r || ''))) return ok(L('dim', 'Nada mudou.'));
          }
          let inicio = dia;
          if (f.inicio) {
            inicio = B.diaLocal(require('./datas').lerDataHora(f.inicio, { agora: hoje(), erroFormato: 'a data de início não ficou clara (ex.: 01/12/2026)' }));
          }
          let canon = '66';
          try { if (B.traducao().livros.some((l) => B.POR_ID.get(l.id) && B.POR_ID.get(l.id).deutero)) canon = '73'; } catch { /* sem tradução */ }
          return ok(L('ok', 'Plano começado.'), ...linhasDoPlano(B, B.iniciarPlano(id, { inicio, canon })));
        }
        if (acao === 'marcar' || acao === 'desmarcar') {
          const n = f._[0] === undefined ? null : Number(f._[0]);
          if (n !== null && !Number.isInteger(n)) return falha('o dia é um número (ex.: marcar 12)');
          const r = B.marcar({ dia: n, lido: acao === 'marcar', hoje: dia });
          return ok(L('ok', `Dia ${r.dia} ${acao === 'marcar' ? 'marcado como lido ✓' : 'desmarcado'}.`), ...linhasDoPlano(B, r.estado));
        }
        if (acao === 'parar') {
          const atual = B.estadoDoPlano({ hoje: dia });
          if (!atual) return ok(L('dim', 'Não há plano de leitura.'));
          const r = await ask(`Parar o plano "${atual.nome}" (${atual.porcentagem}% feito)? O progresso se perde. (s/N) `);
          if (!/^\s*s(im)?\s*$/i.test(String(r || ''))) return ok(L('dim', 'Nada mudou.'));
          B.pararPlano();
          return ok(L('ok', 'Plano parado.'));
        }
        return falha(`não conheço "plano ${String(acao).slice(0, 20)}" (planos, iniciar, marcar, desmarcar, parar)`);
      }
      case 'favoritos': {
        const lista = B.favoritos();
        if (!lista.length) return ok(L('texto', 'Nenhum favorito ainda. Guardar: gemini-code biblia favoritar "Fp 4:13"'));
        const linhas = [];
        for (const fav of lista) {
          let texto = '';
          try { texto = B.ler(fav.ref).versos.map((v) => v.t).join(' '); } catch { /* sem a tradução: só a referência */ }
          linhas.push(L('ok', fav.referencia), ...(texto ? [L('texto', `  ${texto.slice(0, 300)}`)] : []));
        }
        return ok(...linhas);
      }
      case 'favoritar':
      case 'desfavoritar': {
        const ref = resto.join(' ');
        const lista = sub === 'favoritar' ? B.favoritar(ref) : B.desfavoritar(ref);
        return ok(L('ok', sub === 'favoritar' ? 'Guardado nos favoritos.' : 'Tirado dos favoritos.'), L('dim', `Favoritos: ${lista.map((x) => x.referencia).join(', ') || 'nenhum'}`));
      }
      case 'lembrete':
        return lembrete(resto, deps);
      case 'aliado': {
        const aliados = deps.aliados || require('./personalAgents').defaultStore;
        if (aliados.existe('biblia')) return ok(L('dim', 'O aliado "biblia" já existe. Converse com: gemini-code aliados chat biblia (ou pelo site, escolhendo "biblia" no topo)'));
        aliados.criar({
          name: 'biblia', description: 'estudo bíblico: lê e explica a Bíblia instalada no aparelho, com respeito às tradições, e acompanha o plano de leitura',
          instructions: INSTRUCOES_BIBLIA, tools: 'biblia', memory: 'confirmar', starters: [...INICIADORES_BIBLIA],
        });
        return ok(L('ok', 'Aliado "biblia" criado. Converse com: gemini-code aliados chat biblia'), L('dim', 'A página da Bíblia (ler, ouvir, planos): gemini-code biblia · com o aliado no site: gemini-code site --aliado biblia --abrir'));
      }
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${String(sub).slice(0, 40)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(e && e.message ? e.message : String(e));
  }
}

/** O lembrete diário da leitura: uma rotina "lembrete" (só a notificação, sem IA). */
function lembrete(resto, deps) {
  const caminho = path.join(require('./config').BIBLIA_PESSOAL_DIR, 'lembrete.json');
  const routines = require('./routines');
  const rotinas = deps.rotinas || routines.createRoutineStore();
  let atual = null;
  try { atual = JSON.parse(fs.readFileSync(caminho, 'utf8')); } catch { /* sem lembrete */ }
  const tirar = () => { if (atual && atual.rotinaId) { try { rotinas.pause(atual.rotinaId); rotinas.remove(atual.rotinaId); } catch { /* já removida */ } } fs.rmSync(caminho, { force: true }); };
  const [hora] = resto;
  if (!hora) return ok(L('texto', atual ? `Lembrete da leitura às ${atual.hora}.` : 'Sem lembrete. Criar: gemini-code biblia lembrete 07:00'));
  if (hora === 'parar') { tirar(); return ok(L('ok', atual ? 'Lembrete da leitura desligado.' : 'Não havia lembrete.')); }
  const m = /^(\d{1,2})(?::|h)(\d{2})?$/.exec(hora);
  if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return falha('a hora é HH:MM (ex.: 07:00 ou 7h)');
  const hh = Number(m[1]);
  const mm = Number(m[2] || 0);
  tirar();
  const r = rotinas.create({
    name: 'Bíblia: a leitura do dia',
    trigger: { type: 'cron', expression: `${mm} ${hh} * * *`, timezone: routines.DEFAULT_TIMEZONE },
    action: { type: 'lembrete', titulo: 'Bíblia', texto: 'Hora da leitura da Bíblia. Veja a de hoje: gemini-code biblia plano' },
    category: 'biblia',
  });
  rotinas.activate(r.id);
  fs.mkdirSync(path.dirname(caminho), { recursive: true, mode: 0o700 });
  fs.writeFileSync(caminho, JSON.stringify({ hora: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, rotinaId: r.id }), { mode: 0o600 });
  return ok(L('ok', `Lembrete da leitura todo dia às ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}.`), L('dim', 'Ele chega como notificação quando o serviço de rotinas está ligado (gemini-code routines service).'));
}

module.exports = { executar, AJUDA, INSTRUCOES_BIBLIA, INICIADORES_BIBLIA, SUBCOMANDOS };
