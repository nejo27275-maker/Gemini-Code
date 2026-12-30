// src/tools/pesquisaTools.js (v0.112.0) — a ferramenta "pesquisar": a busca na internet, com as fontes (src/pesquisa.js).
// Antes, o agente do terminal e do celular só abria um endereço que já conhecia (web_fetch) ou dirigia um navegador.
//
// - Quem responde: os números (moeda, juros, inflação), o tempo, a hora, a versão de um programa e um CEP saem direto da fonte certa
//   (exatos e sem custo). O resto vai ao Google, com a chave do Gemini da pessoa; sem chave, ou quando a chave não tem a
//   pesquisa (a grátis dos modelos novos não tem), às fontes abertas. A recusa fica lembrada por um dia: a busca seguinte não
//   gasta um pedido à toa.
// - O que sai do aparelho: só o texto da busca, para endereços fixos. Uma chave ou senha dentro dele impede a busca. Com um
//   modelo do aparelho respondendo, a primeira busca pergunta (quem escolheu um modelo local não espera nada saindo).
// - Antes da IA (src/pesquisa/antes.js, `adiantar`): quando a mensagem inteira é uma pergunta dessas de resposta certa, o agente
//   busca primeiro e o dado vai junto da mensagem: um pedido à IA, em vez de dois.
// - Limites: MAX_POR_PEDIDO buscas por pedido da pessoa (somando as dos subagentes); a mesma busca não vai duas vezes.
// - Desligar: config set-pesquisa off. Só as fontes abertas: config set-pesquisa abertas.
'use strict';

const { AsyncLocalStorage } = require('async_hooks');
const crypto = require('crypto');
const path = require('path');
const P = require('../pesquisa');
const Rs = require('../pesquisa/responder');
const { NOME, declaracao } = require('../pesquisa/declaracao');

const MODOS = Object.freeze(['on', 'abertas', 'off']);
const PRAZO_GOOGLE_MS = 25000;
const PRAZO_ADIANTADA_MS = 4000; // a busca feita antes da IA não segura a resposta: passou disso, a mensagem vai sem ela
const DIA_MS = 24 * 60 * 60 * 1000;
const ORIGENS = new Set(Object.values(P.ENDERECOS));

const declarations = [declaracao];

const modoDaPesquisa = (cfg) => (cfg && MODOS.includes(cfg.pesquisa) ? cfg.pesquisa : 'on');

// as fontes deste pedido: uma coleta por runOnce; a de um subagente conta também para o pedido de quem o chamou
const contexto = new AsyncLocalStorage();
const novaColeta = () => Rs.novaColeta(contexto.getStore() || null);
const dentro = (coleta, fn) => contexto.run(coleta, fn);

// ---------------------------------------------------------------------------
// a rede
// ---------------------------------------------------------------------------
/** O texto de um dos endereços fixos (o DNS conferido na hora de conectar, sem seguir redirecionamento, com prazo e tamanho). */
async function buscarNaRede(url, { signal = null, prazoMs = P.LIMITES.prazoMs, maximo = P.LIMITES.resposta_bytes, fetchFn = (u, o) => require('../redeSegura').fetchComDnsFixado(u, o) } = {}) {
  if (!ORIGENS.has(new URL(url).origin)) throw new Error('fora da lista de fontes');
  const prazo = AbortSignal.timeout(prazoMs);
  let r;
  try {
    r = await fetchFn(url, { headers: { accept: 'application/json, text/xml;q=0.9, */*;q=0.5', 'user-agent': 'gemini-code (pesquisar)', 'cache-control': 'no-cache' }, signal: signal ? AbortSignal.any([prazo, signal]) : prazo });
  } catch { throw signal && signal.aborted ? new Error('parado') : prazo.aborted ? new Error('demorou demais') : Object.assign(new Error('sem conexão'), { passageiro: true }); }
  if (!r.ok) {
    if (r.body && typeof r.body.cancel === 'function') await r.body.cancel().catch(() => {});
    throw P.erroHttp(r.status);
  }
  const partes = [];
  let total = 0;
  try {
    for await (const p of r.body) {
      total += p.length;
      if (total > maximo) throw new Error('respondeu grande demais');
      partes.push(p);
    }
  } catch (e) {
    if (/grande demais/.test(String(e && e.message))) throw e;
    throw prazo.aborted ? new Error('demorou demais') : Object.assign(new Error('a conexão caiu no meio'), { passageiro: !(signal && signal.aborted) });
  }
  return Buffer.concat(partes).toString('utf8');
}

/** A recusa da pesquisa do Google, lembrada entre execuções (só a data e um pedaço do resumo da chave, nunca a chave). */
function memoria(arquivo = () => path.join(require('../config').HOME_DIR, 'pesquisa.json')) {
  const daChave = (chave) => crypto.createHash('sha256').update(String(chave)).digest('hex').slice(0, 16);
  let lida = null;
  const ler = () => {
    if (!lida) { try { lida = require('../jsonStore').lerJson(arquivo(), (j) => Boolean(j) && typeof j === 'object' && !Array.isArray(j), () => ({})); } catch { lida = {}; } }
    return lida;
  };
  return {
    /** null: não se sabe; { modelo: '' }: a chave não tem a pesquisa; { modelo }: o modelo que pesquisou. */
    lembrada(chave, agora) {
      const m = ler();
      return m.conta === daChave(chave) && Number.isFinite(m.em) && agora - m.em >= 0 && agora - m.em < DIA_MS && typeof m.modelo === 'string' ? { modelo: m.modelo } : null;
    },
    lembrar(chave, modelo, agora) {
      lida = { em: agora, conta: daChave(chave), modelo };
      try { require('../jsonStore').escreverJson(arquivo(), lida, { mode: 0o600 }); } catch { /* sem gravar: vale só nesta execução */ }
    },
  };
}

// os modelos 2.5 ainda têm a pesquisa de graça para algumas chaves antigas; o Google não os dá mais a chaves novas, então só
// valem quando a lista da própria chave os traz
const COM_PESQUISA_GRATIS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

/** Pergunta ao Google com a chave da pessoa. @returns {Promise<{ json: object } | { motivo: string }>} */
async function noGoogle(consulta, { cfg, signal, d }) {
  const Q = require('../melhorarPedido');
  const M = require('../site/publico/melhorar-nucleo');
  const GE = require('../site/publico/gemini-erros-nucleo');
  const q = Q.comQuem(cfg);
  if (q.indisponivel) return { motivo: '' }; // sem chave não há o que explicar: vão as fontes abertas
  const agora = d.agora();
  const lembrada = d.memoria.lembrada(q.c.apiKey, agora);
  if (lembrada && !lembrada.modelo) return { motivo: 'a sua chave do Gemini não tem a pesquisa do Google' };
  const fila = [lembrada ? lembrada.modelo : q.modelo];
  let ultimo = '';
  for (let i = 0; i < fila.length && i < 3; i++) {
    const modelo = fila[i];
    const r = await Q.pedir(q.c, modelo, () => P.corpoDoGoogle({ consulta, agora, seguranca: q.seguranca, pensamento: M.pensamentoMinimo(modelo) }), { fetchFn: d.fetchGoogle, signal, prazoMs: PRAZO_GOOGLE_MS });
    if (r.json) {
      if (!lembrada || lembrada.modelo !== modelo) d.memoria.lembrar(q.c.apiKey, modelo, agora);
      return { json: r.json };
    }
    if (!r.status) return { motivo: r.motivo }; // o prazo, o "Parar" ou sem internet: nada a concluir sobre a chave
    const erro = GE.lerErro({ status: r.status, corpo: r.erro });
    if (erro.trocarChave || ['ocupado', 'cota-do-minuto'].includes(erro.tipo)) return { motivo: r.motivo };
    ultimo = r.motivo;
    if (i === 0) {
      const nomes = new Set((await d.modelosDaChave().catch(() => [])).map((n) => String(n).replace(/^models\//, '')));
      fila.push(...COM_PESQUISA_GRATIS.filter((m) => nomes.has(m) && !fila.includes(m)));
    }
  }
  d.memoria.lembrar(q.c.apiKey, '', agora);
  return { motivo: `a sua chave do Gemini não tem a pesquisa do Google (${ultimo})` };
}

// ---------------------------------------------------------------------------
// a ferramenta
// ---------------------------------------------------------------------------
let liberado = false; // o "sempre" de quem usa um modelo do aparelho, até o programa fechar

function criarExecute(deps = {}) {
  const d = {
    loadConfig: () => require('../config').loadConfig(),
    ask: (t) => require('../ui/prompt').ask(t),
    papel: () => require('../security').getSessionRole(),
    solo: (cfg) => require('../solo').ativo(cfg),
    modelosDaChave: () => require('../gemini').modelosDaChave(),
    fetchGoogle: (u, o) => fetch(u, require('../conexao').comConexao(o)),
    buscar: buscarNaRede,
    memoria: memoria(),
    agora: () => Date.now(),
    ...deps,
  };
  return async function execute(name, args) {
    if (name !== NOME) throw new Error(`Ferramenta de pesquisa desconhecida: ${name}`);
    let cfg;
    try { cfg = d.loadConfig() || {}; } catch { cfg = {}; }
    const modo = modoDaPesquisa(cfg);
    if (modo === 'off') return 'A busca na internet está desligada pela pessoa (gemini-code config set-pesquisa on liga de novo). Responda com o que você sabe e diga que não pesquisou.';
    if (d.solo(cfg)) return 'Erro: no modo solo nada sai do aparelho: a busca na internet não funciona.';
    // com um modelo do aparelho respondendo, a primeira busca pergunta (quem o escolheu não espera nada saindo)
    const autorizar = async (consulta) => {
      if (liberado || !require('../escolhaDeModelo').ehLocal(cfg.provider) || require('../permissions').permitido(NOME, args || {}, cfg)) return '';
      const { paraExibir } = require('../ui/textoSeguro');
      const r = String((await d.ask(`\n[gemini-code] A IA quer pesquisar na internet: "${paraExibir(consulta)}" (só este texto sai do aparelho).\nPermitir? (s/n/sempre) `)) || '').trim().toLowerCase();
      if (r === 'sempre') liberado = true;
      else if (r !== 's' && r !== 'y') return 'A pessoa não quis esta busca na internet. Responda com o que você sabe e diga que não pesquisou.';
      return '';
    };
    const ctrl = new AbortController();
    const tarefa = require('../emAndamento').acompanharTarefa(() => ctrl.abort());
    const coleta = contexto.getStore() || null;
    const teto = (coleta && coleta.prazoMs) || P.LIMITES.prazoMs;
    try {
      return await Rs.responder(args, {
        coleta, autorizar, agora: d.agora(), parado: () => ctrl.signal.aborted,
        buscar: (u, o = {}) => d.buscar(u, { ...o, prazoMs: Math.min(o.prazoMs || P.LIMITES.prazoMs, teto), signal: o.signal ? AbortSignal.any([ctrl.signal, o.signal]) : ctrl.signal }),
        // um convidado nunca gasta a chave do dono
        google: modo === 'on' && d.papel() !== 'guest' ? (consulta) => noGoogle(consulta, { cfg, signal: ctrl.signal, d }) : null,
        temSegredo: (t) => require('../site/publico/segredos-nucleo').acharSegredos(t).length > 0 || require('../cofre').mascararSaida(t) !== t,
      });
    } finally { tarefa.fim(); }
  };
}

/** As fontes para guardar num arquivo ou passar a outro programa: as do Google só pelo nome (os termos dele). */
const paraGuardar = (r) => (r && Array.isArray(r.fontes) ? { fontes: r.fontes.map(({ titulo, uri, google }) => (google ? { titulo } : { titulo, uri })), consultas: r.consultas || [] } : {});

/** Várias buscas pedidas de uma vez podem rodar juntas? Não quando a primeira ainda pergunta (um modelo do aparelho). */
function podeJunto(cfg) {
  return liberado || !require('../escolhaDeModelo').ehLocal(cfg && cfg.provider);
}

/**
 * A busca que dá para fazer antes de perguntar à IA (os argumentos da ferramenta), ou null: a mensagem não é uma pergunta de
 * resposta certa, a busca está desligada, ou ela ainda teria de perguntar (um modelo do aparelho).
 */
function adiantar(texto, cfg) {
  if (modoDaPesquisa(cfg) === 'off' || !podeJunto(cfg) || require('../solo').ativo(cfg || {})) return null;
  const a = require('../pesquisa/antes').antesDaIA(texto);
  return a ? { consulta: a.consulta, tipo: a.tipo } : null;
}

module.exports = {
  declarations, execute: criarExecute(), criarExecute, NOME, MODOS, PRAZO_ADIANTADA_MS, modoDaPesquisa, podeJunto, adiantar, achou: Rs.achou, paraGuardar, MAX_POR_PEDIDO: Rs.MAX_POR_PEDIDO, novaColeta, dentro, buscarNaRede, memoria,
  _esquecerLiberado: () => { liberado = false; },
};
