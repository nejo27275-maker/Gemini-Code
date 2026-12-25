// src/providers/openai.js (v0.41.0; v0.100.0: as IAs do catálogo)
// Qualquer API compatível com OpenAI (/chat/completions) COM chave. Dois jeitos de chegar aqui:
// - o provedor "openai" de antes (config set-openai-key/url/model): um endereço que a pessoa escolhe (OpenRouter por
//   padrão, que dá acesso a Claude, GPT, Gemini, DeepSeek, Qwen...);
// - v0.100.0: as IAs do catálogo (src/ias.js: GPT, DeepSeek, OpenRouter, Groq, Mistral, Grok...), cada uma com a chave
//   da pessoa e só no endereço oficial fixo da empresa (redirect: 'error'). v0.107.0: em dois formatos, o Chat Completions
//   e o Responses (o que a OpenAI pede para os modelos novos usarem ferramentas), e qualquer modelo da lista serve: o que
//   ele não aceita sai do pedido (src/providers/formatos.js).
// O cliente do llama.cpp não manda Authorization e encolhe tudo para 4096 tokens de contexto — servia só para modelo
// pequeno local. Aqui o modelo é forte e o contexto é grande: sem ferramentas compactas nem system cortado; o histórico
// só é podado se passar do orçamento do modelo.
'use strict';

const { loadConfig } = require('../config');
const { respostaDePartes } = require('../gemini');
const usage = require('../usage');
const economia = require('../economia');
const ias = require('../ias');
const N = require('./nucleoDasIas');
const { limpar, semChaves } = require('../site/publico/gemini-erros-nucleo');
const { comConexao } = require('../conexao');

const BASE_PADRAO = 'https://openrouter.ai/api/v1';
const REPO = 'https://github.com/nejo27275-maker/Gemini-Code';

function baseUrl(cfg) {
  const raw = process.env.GEMINI_CODE_OPENAI_URL || cfg.openaiBaseUrl || BASE_PADRAO;
  return raw.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
}

function chave(cfg) {
  return process.env.GEMINI_CODE_OPENAI_KEY || cfg.openaiApiKey || '';
}

function ctxTokens(cfg) {
  const n = Number(cfg.openaiCtx);
  return Number.isInteger(n) && n >= 8000 ? n : 128000;
}

/** A frase da API em uma linha, sem controles e sem chave nenhuma (de nenhuma empresa). */
function mensagemLimpa(texto) {
  return limpar(semChaves(texto), 300);
}

/** O erro HTTP: o texto de antes para o provedor "openai"; para o catálogo, um texto fixo e o que fazer. */
function erroHttp(status, data, url, p) {
  const bruto = data && (data.error?.message || data.error || data.message);
  const detalhe = mensagemLimpa(typeof bruto === 'string' ? bruto : bruto ? JSON.stringify(bruto) : 'sem detalhes') || 'sem detalhes';
  const codigo = String((data && data.error && (data.error.code || data.error.type)) || '');
  const s = Number(status) || 0;
  const semCredito = s === 402 || /insufficient_quota|insufficient.balance|credit/i.test(`${codigo} ${detalhe}`);
  const contexto = s === 413 || (s === 400 && /context|token|too long|maximum/i.test(detalhe));
  let error;
  if (!p.ia) {
    error = new Error(`[openai] erro HTTP ${s} em ${url}: ${detalhe}`);
    if (s === 401 || s === 403) error.message += '\nConfira a chave: gemini-code config set-openai-key SUA_CHAVE (ou GEMINI_CODE_OPENAI_KEY).';
    if (contexto) error.message += '\nA conversa passou do contexto do modelo: use /compact ou ajuste openaiCtx no config.';
  } else {
    const { id, nome } = p.ia;
    const texto = s === 401 || s === 403 ? `a chave do ${nome} foi recusada (${s}). Guarde de novo com: gemini-code ia chave ${id}`
      : semCredito ? `a conta do ${nome} está sem crédito (${s}). Coloque crédito no site da empresa (${p.ia.ondePegar.split(',')[0]}).`
        : s === 404 ? `o modelo "${p.modelo}" não existe ou a sua conta não tem acesso a ele (404). Veja os da sua chave: gemini-code ia modelos ${id}`
          : contexto ? 'a conversa passou do tamanho que o modelo aceita. Use /compact ou comece uma conversa nova.'
            : s === 429 ? `limite de pedidos da conta do ${nome} (429). Espere um pouco e tente de novo.`
              : s >= 500 ? `erro no serviço do ${nome} (${s}). Tente de novo em instantes.`
                : `a API do ${nome} respondeu HTTP ${s || '?'}.`;
    error = new Error(`[${id}] ${texto}\nMensagem da API: ${detalhe}`);
  }
  if (contexto) error.contexto = true;
  error.status = s;
  error.mensagemDaApi = detalhe;
  error.transitorio = !semCredito && (s === 429 || s >= 500);
  if (semCredito) error.semCredito = true;
  return error;
}

// o núcleo (nucleoDasIas.js) com o que é do Node: a conexão mantida entre um pedido e outro e o registro do uso
const LUGAR = { buscar: (url, init) => fetch(url, comConexao(init)), criarErro: (status, dados, { url }, p) => erroHttp(status, dados, url, p) };
async function conversar(args, p) {
  const r = await N.conversarOpenai(args, { rotulo: p.ia ? p.ia.id : 'openai', ...p }, LUGAR);
  // Custo de nuvem de verdade: entra no /custo e no limite maxTokensSessao.
  usage.registrar({ modelo: `${p.ia ? p.ia.id : 'openai'}:${r.modelo}`, uso: r.uso });
  return respostaDePartes(r.partes);
}

/** O provedor "openai" de antes: o endereço, a chave e o modelo do config (set-openai-*). */
async function chatWithTools(args) {
  const cfg = loadConfig();
  const key = chave(cfg);
  if (!key) {
    const e = new Error('[openai] nenhuma chave configurada. Rode: gemini-code config set-openai-key SUA_CHAVE (ou defina GEMINI_CODE_OPENAI_KEY).');
    e.rede = true; // recuperável: no modo híbrido o roteador tenta o outro lado
    throw e;
  }
  const modelo = args.modelName || cfg.openaiModel;
  if (!modelo) throw new Error('[openai] nenhum modelo configurado. Rode: gemini-code config set-openai-model NOME (ex.: anthropic/claude-sonnet-4.5 no OpenRouter).');
  const url = `${baseUrl(cfg)}/chat/completions`;
  return conversar(args, {
    url, onde: url, redirect: 'follow', motivoDaRede: (err) => err.cause?.code || err.message, chave: key, modelo,
    maxTokens: Math.max(256, Math.min(Number(cfg.openaiMaxTokens) || 8192, 64000)), ctxTokens: ctxTokens(cfg),
    // Opcionais do OpenRouter (identificam o app); outras APIs ignoram.
    cabecalhos: { 'HTTP-Referer': REPO, 'X-Title': 'gemini-code' },
    timeoutMs: Number(cfg.openaiTimeoutMs) || 300000, temperatura: cfg.openaiTemperature, streaming: cfg.enableStreaming !== false,
  });
}

/**
 * v0.100.0: uma IA do catálogo (src/ias.js) no formato OpenAI. `args.modelName` escolhe o modelo; sem ele, o que a
 * pessoa escolheu (gemini-code ia modelo ID NOME), o padrão da tabela ou o mais novo da lista da chave.
 */
async function conversarCom(id, args) {
  const ia = ias.info(id);
  if (!ia || ia.formato === 'anthropic') throw new Error('IA desconhecida.');
  const cfg = loadConfig();
  const key = ias.chaveDe(id, cfg);
  if (!key) {
    throw Object.assign(new Error(`[${id}] nenhuma chave do ${ia.nome} guardada. Rode: gemini-code ia chave ${id} (pegue a sua em ${ia.ondePegar}).`), { rede: true });
  }
  const pedido = typeof args.modelName === 'string' ? args.modelName.trim() : '';
  if (pedido && !ias.MODELO_OK.test(pedido)) throw new Error(`[${id}] nome de modelo inválido. Escolha com: gemini-code ia modelo ${id} NOME`);
  const modelo = pedido || await ias.resolverModelo(id, { cfg, signal: args.signal });
  const passo = N.passoAtual(args.history);
  const modo = economia.MODOS_PENSAMENTO.includes(args.modoPensamento) ? args.modoPensamento : (cfg.pensamento || 'auto');
  const nivel = modo !== 'auto' || cfg.pensamentoAdaptativo === false || passo > 0 ? '' : args.nivel || economia.nivelDoPedido(N.ultimaFala(args.history));
  return conversar(args, {
    ...ias.presetDe(id, modelo, key), pensar: { modo, nivel, passo },
    timeoutMs: Number(cfg.iaTimeoutMs) || Number(cfg.openaiTimeoutMs) || 300000, streaming: cfg.enableStreaming !== false,
  });
}

module.exports = {
  chatWithTools, conversarCom, conversar, erroHttp, mensagemLimpa, baseUrl, chave, ctxTokens, BASE_PADRAO,
  limitesConhecidos: N.limitesConhecidos, _testes: { esquecerAjustes: N.esquecer },
};
