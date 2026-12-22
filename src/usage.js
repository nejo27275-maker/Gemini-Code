// src/usage.js
// Contador de uso de IA da sessão (v0.15.0): tokens REAIS que o Gemini informa (usageMetadata), chamadas locais
// (Ollama/code-ia, que não gastam cota) e um limite opcional por sessão. Fica só na memória do processo.
// Não guarda preço de propósito: tabelas de preço mudam; tokens são o dado confiável.
'use strict';

let est = novo();
let avisou = false;

// v0.59.0: cache = tokens de entrada que vieram do cache implícito do Gemini (90% mais baratos);
// pensamento = tokens de raciocínio (cobrados como saída)
// v0.100.0: o cache das outras IAs também conta. economizado = o que o cache poupou, em tokens de entrada, só onde o
// preço é conhecido (Gemini e Claude: lidos a 10%; gravar no do Claude custa 25% a mais); cacheOutras = o cache das
// outras (GPT, DeepSeek...), cujo desconto varia de modelo para modelo e não entra na conta.
function novo() { return { chamadas: 0, locais: 0, prompt: 0, saida: 0, cache: 0, cacheGravado: 0, cacheOutras: 0, economizado: 0, pensamento: 0, ultimoPrompt: 0, ultimoLocal: false, porModelo: {} }; }
const DESCONTO_CACHE = 0.9;
const ACRESCIMO_GRAVAR = 0.25; // o cache de 5 minutos do Claude (o que o provedor pede)
// os modelos do Gemini são registrados pelo nome; os das outras IAs, como "ia:modelo" (claude:..., gpt:..., openai:...)
const iaDoModelo = (modelo) => { const m = /^([a-z]+):/.exec(typeof modelo === 'string' ? modelo : ''); return m ? m[1] : 'gemini'; };
const n = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.floor(Number(x)) : 0);

/**
 * Registra uma chamada. `uso` = usageMetadata do Gemini ({promptTokenCount, candidatesTokenCount, totalTokenCount,
 * cachedContentTokenCount}); as outras IAs mandam no mesmo formato, e o Claude também cacheCreationTokenCount (os
 * tokens gravados no cache, que já estão em promptTokenCount).
 */
function registrar({ modelo = '?', uso, local = false, promptTokens = 0 } = {}) {
  if (local) {
    est.locais++;
    // v0.38.0: modelo local não gasta cota, mas o tamanho do prompt importa (contexto pequeno) — guarda para o auto-compact.
    if (n(promptTokens)) { est.ultimoPrompt = n(promptTokens); est.ultimoLocal = true; }
    return;
  }
  est.ultimoLocal = false;
  const prompt = n(uso && uso.promptTokenCount);
  const total = n(uso && uso.totalTokenCount);
  // total - prompt inclui os tokens de "pensamento", que também são cobrados como saída.
  const saida = total > prompt ? total - prompt : n(uso && uso.candidatesTokenCount);
  const cache = Math.min(prompt, n(uso && uso.cachedContentTokenCount));
  const gravado = Math.min(prompt - cache, n(uso && uso.cacheCreationTokenCount));
  const pensamento = n(uso && uso.thoughtsTokenCount);
  const ia = iaDoModelo(modelo);
  est.chamadas++;
  est.prompt += prompt;
  est.saida += saida;
  est.cache += cache;
  est.cacheGravado += gravado;
  if (ia === 'gemini' || ia === 'claude') est.economizado += cache * DESCONTO_CACHE - gravado * ACRESCIMO_GRAVAR;
  else est.cacheOutras += cache;
  est.pensamento += pensamento;
  if (prompt) est.ultimoPrompt = prompt;
  const m = est.porModelo[modelo] || (est.porModelo[modelo] = { chamadas: 0, prompt: 0, saida: 0, cache: 0 });
  m.chamadas++; m.prompt += prompt; m.saida += saida; m.cache = (m.cache || 0) + cache;
}

/**
 * Quanto a entrada saiu mais barata (0 a 1): o cache do Gemini e o do Claude saem 90% mais baratos, menos o acréscimo
 * de gravar no do Claude. O das outras IAs não entra (o desconto varia), então é o mínimo que se poupou.
 */
function economiaDaEntrada() {
  return est.prompt && est.economizado > 0 ? est.economizado / est.prompt : 0;
}

/** v0.103.0: o que foi gasto desde um `estado()` de antes (o detalhe embaixo de cada resposta no site), ou null. */
function desde(antes) {
  const chamadas = (e, m) => (Object.prototype.hasOwnProperty.call(e.porModelo, m) ? e.porModelo[m].chamadas : 0);
  const modelos = Object.keys(est.porModelo).filter((m) => chamadas(est, m) > chamadas(antes, m));
  if (!modelos.length) return null;
  return { modelo: modelos.slice(0, 3).join(' + '), entrada: est.prompt - antes.prompt, cache: est.cache - antes.cache, saida: est.saida - antes.saida, pensou: est.pensamento - antes.pensamento };
}

function total() { return est.prompt + est.saida; }
function estado() { return JSON.parse(JSON.stringify(est)); }
function zerar() { est = novo(); avisou = false; }
const fmt = (x) => x.toLocaleString('pt-BR');

function resumo({ limite = 0 } = {}) {
  // v0.90.0: "na nuvem" (antes dizia "ao Gemini" também com o provedor compatível com a OpenAI)
  const linhas = [`Chamadas à IA na nuvem: ${est.chamadas} | tokens: ${fmt(est.prompt)} de entrada + ${fmt(est.saida)} de saída = ${fmt(total())}`];
  if (est.cache || est.cacheGravado) {
    const pct = Math.round(economiaDaEntrada() * 100);
    let l = `Do cache: ${fmt(est.cache)} dos ${fmt(est.prompt)} tokens de entrada (no Gemini e no Claude, 90% mais baratos)`;
    if (est.cacheGravado) l += `; ${fmt(est.cacheGravado)} gravados no cache do Claude (25% mais caros)`;
    if (pct > 0) l += ` — a entrada saiu ~${pct}% mais barata`;
    if (est.cacheOutras) l += `${pct > 0 ? ',' : ' —'} sem contar o cache das outras IAs (${fmt(est.cacheOutras)} tokens), cujo desconto varia`;
    linhas.push(l);
  }
  if (est.pensamento) linhas.push(`Pensamento do modelo: ${fmt(est.pensamento)} tokens (cobrados como saída; menos com: gemini-code config set-pensamento economico)`);
  linhas.push(`Chamadas locais (Ollama/code-ia, sem custo): ${est.locais}`);
  if (est.ultimoPrompt) linhas.push(`Contexto da última chamada: ${fmt(est.ultimoPrompt)} tokens`);
  for (const [m, d] of Object.entries(est.porModelo)) linhas.push(`  ${m}: ${d.chamadas} chamada(s), ${fmt(d.prompt + d.saida)} tokens`);
  linhas.push(limite > 0 ? `Limite da sessão: ${fmt(total())} / ${fmt(limite)} tokens` : 'Limite da sessão: nenhum (defina maxTokensSessao na config).');
  return linhas.join('\n');
}

/** Lança se o limite foi estourado; avisa uma vez ao passar de 80%. Limite 0/ausente = sem limite. */
function checarLimite(limite) {
  const l = n(limite);
  if (!l) return;
  const t = total();
  if (t >= l) {
    const e = new Error(`Limite de tokens da sessão atingido (${fmt(t)}/${fmt(l)}). Opções: /compact, /local ou /codeia (sem custo), /custo zerar, ou aumente maxTokensSessao na config.`);
    e.orcamento = true;
    throw e;
  }
  if (!avisou && t >= l * 0.8) { avisou = true; console.error(`[custo] ${fmt(t)} de ${fmt(l)} tokens da sessão (80%+).`); }
}

// v0.41.0: depois de compactar, o tamanho da última chamada (a do resumo, no /compact ia) não vale mais para a
// conversa: sem isto o auto-compact rodava de novo logo no turno seguinte e apagava o resumo recém-feito.
function contextoCompactado() { est.ultimoPrompt = 0; }

/** O contexto da última chamada passou do limiar? (0 = desligado) */
function contextoGrande(limiar, { ctxLocal = 0 } = {}) {
  let l = n(limiar);
  if (l <= 0) return false; // 0 = desligado, vale para os dois casos
  // v0.38.0: se a última chamada foi no modelo local, o teto real é o contexto do servidor (compacta com 60% usado).
  if (est.ultimoLocal && n(ctxLocal)) l = Math.min(l, Math.floor(n(ctxLocal) * 0.6));
  return est.ultimoPrompt >= l;
}

module.exports = { registrar, desde, total, estado, zerar, resumo, checarLimite, contextoGrande, contextoCompactado, economiaDaEntrada, DESCONTO_CACHE };
