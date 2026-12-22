'use strict';
// src/melhorarPedido.js (v0.74.0) — o "Melhorar o pedido" no Node (o site e o chat do terminal): um pedido curto ao
// Gemini (o modelo rápido da config), no endereço fixo, com a chave no cabeçalho, com prazo e sem repetir. Qualquer
// falha devolve o pedido como estava: melhorar nunca atrapalha a conversa. O que vai para a IA que responde tem o
// original e o melhorado (src/site/publico/melhorar-nucleo.js: se os dois discordarem, vale o original).
//   config melhorarPedido: true (o padrão: todo pedido melhora sozinho) ou false (gemini-code config set-melhorar).
const M = require('./site/publico/melhorar-nucleo');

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

/**
 * Melhora o pedido. @returns {Promise<{ texto: string, melhorado: string, motivo?: string, indisponivel?: true }>}
 * `texto`: o que vai para a IA (o original, ou o original + o melhorado); `motivo`: por que não melhorou (quando valia a
 * pena e não deu); `indisponivel`: não há o Gemini nesta config (quem chama não precisa avisar).
 */
async function melhorar(texto, { cfg = null, fetchFn = (...a) => fetch(...a), signal = null, prazoMs = PRAZO_MS } = {}) {
  const original = String(texto == null ? '' : texto);
  const sem = (motivo) => ({ texto: original, melhorado: '', ...(motivo ? { motivo } : {}) });
  if (!M.precisaMelhorar(original)) return sem('');
  const c = cfg || require('./config').loadConfig();
  // sem o Gemini (só o modelo local, ou a nuvem OpenAI): não há com quem melhorar — nada a avisar a cada pedido
  if (!c.apiKey) return { ...sem('sem a chave do Gemini'), indisponivel: true };
  const modelo = modeloDaConfig(c);
  if (!modelo) return { ...sem('sem um modelo do Gemini na configuração'), indisponivel: true };
  const seg = require('./seguranca');
  const corpo = M.montarCorpo({ texto: original, modelo, seguranca: seg.configDeSeguranca(seg.nivelDaConfig(c)) });
  const s = sinalCom(prazoMs, signal);
  try {
    const r = await fetchFn(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.apiKey }, body: JSON.stringify(corpo),
      redirect: 'error', signal: s.signal,
    });
    if (!r.ok) return sem(r.status === 429 ? 'a cota da chave acabou por agora' : `o Gemini respondeu com erro (HTTP ${r.status})`);
    const bruto = await r.text();
    if (bruto.length > MAX_RESPOSTA) return sem('a resposta veio grande demais');
    let json;
    try { json = JSON.parse(bruto); } catch { return sem('a resposta veio estragada'); }
    const melhorado = M.lerMelhorado(M.textoDaResposta(json), original);
    return melhorado ? { texto: M.juntar(original, melhorado), melhorado } : sem('');
  } catch {
    if (signal && signal.aborted) return sem('parado');
    return sem(s.signal.aborted ? 'demorou demais' : 'sem conexão com o Gemini');
  } finally {
    s.fim();
  }
}

/**
 * v0.105.0: "Corrigir a escrita" — a ortografia, os acentos e a pontuação do texto da caixa, pelo mesmo caminho do
 * melhorar (endereço fixo, chave no cabeçalho, prazo, sem repetir). Nada vai para a conversa.
 * @returns {Promise<{ texto: string, mudou: boolean, motivo?: string, indisponivel?: true }>}
 */
async function corrigir(texto, { cfg = null, fetchFn = (...a) => fetch(...a), signal = null, prazoMs = PRAZO_MS } = {}) {
  const original = String(texto == null ? '' : texto);
  const sem = (motivo) => ({ texto: original, mudou: false, ...(motivo ? { motivo } : {}) });
  if (!M.podeCorrigir(original)) return sem(original.trim().length > M.MAX_CORRIGIR ? `texto longo demais para corrigir de uma vez (máx. ${M.MAX_CORRIGIR})` : 'nada para corrigir');
  const c = cfg || require('./config').loadConfig();
  if (!c.apiKey) return { ...sem('a correção usa o Gemini: falta a chave'), indisponivel: true };
  const modelo = modeloDaConfig(c);
  if (!modelo) return { ...sem('a correção usa o Gemini: falta um modelo do Gemini na configuração'), indisponivel: true };
  const seg = require('./seguranca');
  const corpo = M.montarCorpoDaCorrecao({ texto: original, modelo, seguranca: seg.configDeSeguranca(seg.nivelDaConfig(c)) });
  const s = sinalCom(prazoMs, signal);
  try {
    const r = await fetchFn(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.apiKey }, body: JSON.stringify(corpo),
      redirect: 'error', signal: s.signal,
    });
    if (!r.ok) return sem(r.status === 429 ? 'a cota da chave acabou por agora' : `o Gemini respondeu com erro (HTTP ${r.status})`);
    const bruto = await r.text();
    if (bruto.length > MAX_RESPOSTA) return sem('a resposta veio grande demais');
    let json;
    try { json = JSON.parse(bruto); } catch { return sem('a resposta veio estragada'); }
    const corrigido = M.lerCorrigido(M.textoDaResposta(json), original);
    return corrigido ? { texto: corrigido, mudou: true } : sem('');
  } catch {
    if (signal && signal.aborted) return sem('parado');
    return sem(s.signal.aborted ? 'demorou demais' : 'sem conexão com o Gemini');
  } finally {
    s.fim();
  }
}

module.exports = { API, PRAZO_MS, ligado, modeloDaConfig, melhorar, corrigir };
