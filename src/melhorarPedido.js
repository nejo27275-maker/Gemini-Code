'use strict';
// src/melhorarPedido.js (v0.74.0) — o "Melhorar o pedido" no Node (o site e o chat do terminal): um pedido curto ao
// Gemini (o modelo rápido da config), no endereço fixo, com a chave no cabeçalho, com prazo e sem repetir. Qualquer
// falha devolve o pedido como estava: melhorar nunca atrapalha a conversa. O que vai para a IA que responde tem o
// original e o melhorado (src/site/publico/melhorar-nucleo.js: se os dois discordarem, vale o original).
// v0.105.0: e o "Corrigir a escrita", com o mesmo pedido curto.
//   config melhorarPedido: true (o padrão: todo pedido melhora sozinho) ou false (gemini-code config set-melhorar).
const M = require('./site/publico/melhorar-nucleo');
const { comConexao } = require('./conexao');

const API = 'https://generativelanguage.googleapis.com/v1beta';
// v0.104.0: 6 s (era 15): melhorar nunca pode segurar a resposta por muito tempo; passou disso, vai como a pessoa escreveu
const PRAZO_MS = 6000;
const MAX_RESPOSTA = 256 * 1024;

/** Ligado nesta config? (o padrão é ligado) */
const ligado = (cfg) => !cfg || cfg.melhorarPedido !== false;

/** O modelo que melhora: o rápido da config (ou o principal), se for um nome do Gemini. */
function modeloDaConfig(cfg) {
  for (const m of [cfg && cfg.fastModel, cfg && cfg.model]) if (typeof m === 'string' && M.MODELO_OK.test(m)) return m;
  return '';
}

/** O prazo e o "Parar" juntos (o AbortSignal.any não existe no Node 18). */
function sinalCom(prazoMs, signal) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(Object.assign(new Error('prazo'), { name: 'TimeoutError' })), prazoMs);
  const parar = () => ctrl.abort(signal.reason);
  if (signal) { if (signal.aborted) ctrl.abort(signal.reason); else signal.addEventListener('abort', parar, { once: true }); }
  return { signal: ctrl.signal, fim: () => { clearTimeout(timer); if (signal) signal.removeEventListener('abort', parar); } };
}

/** O corpo de uma recusa, para quem quer saber o motivo dela (null: veio sem corpo, ou a conexão caiu no meio). */
async function corpoDoErro(r) { try { return await r.json(); } catch { return null; } }

/**
 * Um pedido curto ao Gemini (sem streaming; só se repete, sem demora, quando o modelo não aceita pensar tão pouco).
 * `montar()`: o corpo do pedido. @returns {Promise<{ texto: string, json: object } | { motivo: string, status?: number, erro?: object }>}
 */
async function pedir(c, modelo, montar, { fetchFn, signal, prazoMs }) {
  const s = sinalCom(prazoMs, signal);
  const mandar = () => fetchFn(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.apiKey }, body: JSON.stringify(montar()),
    redirect: 'error', signal: s.signal,
  });
  try {
    let r = await mandar();
    let erro = null;
    for (let vez = 0; vez < 2 && r.status === 400; vez++) {
      erro = await corpoDoErro(r);
      if (!M.menosPensamento({ status: 400, mensagem: erro && erro.error && erro.error.message, modelo })) break;
      erro = null;
      r = await mandar();
    }
    if (!r.ok) {
      if (!erro) erro = await corpoDoErro(r);
      return { motivo: r.status === 429 ? 'a cota da chave acabou por agora' : `o Gemini respondeu com erro (HTTP ${r.status})`, status: r.status, erro };
    }
    const bruto = await r.text();
    if (bruto.length > MAX_RESPOSTA) return { motivo: 'a resposta veio grande demais' };
    let json;
    try { json = JSON.parse(bruto); } catch { return { motivo: 'a resposta veio estragada' }; }
    return { texto: M.textoDaResposta(json), json };
  } catch {
    if (signal && signal.aborted) return { motivo: 'parado' };
    return { motivo: s.signal.aborted ? 'demorou demais' : 'sem conexão com o Gemini' };
  } finally {
    s.fim();
  }
}

/** A chave e o modelo desta config para um pedido curto, ou por que não dá (`indisponivel`: não há o Gemini aqui). */
function comQuem(cfg) {
  const c = cfg || require('./config').loadConfig();
  if (!c.apiKey) return { motivo: 'sem a chave do Gemini', indisponivel: true, chave: true };
  const modelo = modeloDaConfig(c);
  if (!modelo) return { motivo: 'sem um modelo do Gemini na configuração', indisponivel: true };
  const seg = require('./seguranca');
  return { c, modelo, seguranca: seg.configDeSeguranca(seg.nivelDaConfig(c)) };
}

/**
 * Melhora o pedido. @returns {Promise<{ texto: string, melhorado: string, motivo?: string, indisponivel?: true }>}
 * `texto`: o que vai para a IA (o original, ou o original + o melhorado); `motivo`: por que não melhorou (quando valia a
 * pena e não deu); `indisponivel`: não há o Gemini nesta config (quem chama não precisa avisar).
 */
async function melhorar(texto, { cfg = null, fetchFn = (u, o) => fetch(u, comConexao(o)), signal = null, prazoMs = PRAZO_MS } = {}) {
  const original = String(texto == null ? '' : texto);
  const sem = (motivo) => ({ texto: original, melhorado: '', ...(motivo ? { motivo } : {}) });
  if (!M.precisaMelhorar(original)) return sem('');
  // sem o Gemini (só o modelo local, ou a nuvem OpenAI): não há com quem melhorar — nada a avisar a cada pedido
  const q = comQuem(cfg);
  if (q.indisponivel) return { ...sem(q.motivo), indisponivel: true };
  const r = await pedir(q.c, q.modelo, () => M.montarCorpo({ texto: original, modelo: q.modelo, seguranca: q.seguranca }), { fetchFn, signal, prazoMs });
  if (r.motivo) return sem(r.motivo);
  const melhorado = M.lerMelhorado(r.texto, original);
  return melhorado ? { texto: M.juntar(original, melhorado), melhorado } : sem('');
}

/**
 * v0.105.0: "Corrigir a escrita" (o botão da caixa de mensagem). @returns {Promise<{ texto, n, trocas } | { igual: true }
 * | { motivo, indisponivel? }>} O que a IA devolve é conferido em lerCorrigido: nunca muda o sentido, um número, um link
 * nem um código.
 */
async function corrigir(texto, { cfg = null, fetchFn = (u, o) => fetch(u, comConexao(o)), signal = null, prazoMs = 0 } = {}) {
  const original = typeof texto === 'string' ? texto : '';
  const problema = M.problemaParaCorrigir(original);
  if (problema) return { motivo: problema };
  const q = comQuem(cfg);
  if (q.chave) return { motivo: 'cole a chave do Gemini primeiro', indisponivel: true, chave: true };
  if (q.indisponivel) return { motivo: `corrigir a escrita precisa do Gemini (${q.motivo})`, indisponivel: true };
  const r = await pedir(q.c, q.modelo, () => M.montarCorpoDaCorrecao({ texto: original, modelo: q.modelo, seguranca: q.seguranca }), { fetchFn, signal, prazoMs: prazoMs || M.prazoDaCorrecao(original) });
  return r.motivo ? { motivo: r.motivo } : M.lerCorrigido(r.texto, original);
}

/**
 * v0.107.0: uma pergunta curta com a resposta em JSON (src/aprender.js), no mesmo modelo rápido.
 * @returns {Promise<{ texto: string } | { motivo: string, indisponivel?: true }>}
 */
async function perguntar(pergunta, { cfg = null, fetchFn = (u, o) => fetch(u, comConexao(o)), signal = null, prazoMs = 20000 } = {}) {
  const q = comQuem(cfg);
  if (q.indisponivel) return { motivo: q.motivo, indisponivel: true };
  const r = await pedir(q.c, q.modelo, () => M.montarPergunta({ ...pergunta, modelo: q.modelo, seguranca: q.seguranca }), { fetchFn, signal, prazoMs });
  return r.motivo ? { motivo: r.motivo } : { texto: r.texto };
}

module.exports = { API, PRAZO_MS, ligado, modeloDaConfig, comQuem, pedir, melhorar, corrigir, perguntar };
