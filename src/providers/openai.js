// src/providers/openai.js (v0.41.0; v0.100.0: as IAs do catálogo)
// Qualquer API compatível com OpenAI (/chat/completions) COM chave. Dois jeitos de chegar aqui:
// - o provedor "openai" de antes (config set-openai-key/url/model): um endereço que a pessoa escolhe (OpenRouter por
//   padrão, que dá acesso a Claude, GPT, Gemini, DeepSeek, Qwen...);
// - v0.100.0: as IAs do catálogo (src/ias.js: GPT, DeepSeek, OpenRouter, Groq, Mistral, Grok), cada uma com a chave
//   da pessoa e só no endereço oficial fixo da empresa (redirect: 'error').
// O cliente do llama.cpp não manda Authorization e encolhe tudo para 4096 tokens de contexto — servia só para modelo
// pequeno local. Aqui o modelo é forte e o contexto é grande: sem ferramentas compactas nem system cortado; o histórico
// só é podado se passar do orçamento do modelo.
'use strict';

const { loadConfig } = require('../config');
const { respostaDePartes } = require('../gemini');
const usage = require('../usage');
const ias = require('../ias');
const { converterHistorico, converterTools, ajustarAoContexto, lerStream, estimarTokens } = require('./llamacpp');
const { lerArgumentos, MARCA } = require('./argumentos');
const { AVISO_CORTADA, CORTADA_ARGS } = require('./anthropic');
const { limpar, semChaves } = require('../site/publico/gemini-erros-nucleo');
const { comConexao } = require('../conexao');

const BASE_PADRAO = 'https://openrouter.ai/api/v1';
const CHARS_POR_TOKEN = 3;
const REPO = 'https://github.com/nejo27275-maker/Gemini-Code';
const MAX_RACIOCINIO = 200000; // o raciocínio que volta (DeepSeek), em caracteres
const MAX_ERRO = 64 * 1024;
const AVISO_FILTRO = 'A resposta foi interrompida pelo filtro de conteúdo do serviço.';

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
  const t = semChaves(String(texto == null ? '' : texto))
    .replace(/\b(?:sk-ant-|sk-or-v1-|sk-proj-|sk-)[A-Za-z0-9_-]{12,}/g, '[chave]')
    .replace(/\b(?:gsk_|xai-)[A-Za-z0-9_-]{12,}/g, '[chave]');
  return limpar(t, 300);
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

async function lerJsonLimitado(response) {
  try {
    const reader = response.body && typeof response.body.getReader === 'function' ? response.body.getReader() : null;
    if (!reader) return await response.json();
    const pedacos = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ERRO) { try { await reader.cancel(); } catch { /* já fechou */ } break; }
      pedacos.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(pedacos).toString('utf8'));
  } catch { return {}; }
}

async function pedir({ url, headers, body, onText, timeoutMs, signal, p }) {
  const ctrl = new AbortController();
  let timer;
  let estourou = false;
  const rotulo = p.ia ? p.ia.id : 'openai';
  const onde = p.ia ? new URL(url).host : url;
  const reiniciar = () => { clearTimeout(timer); timer = setTimeout(() => { estourou = true; ctrl.abort(); }, timeoutMs); };
  // v0.48.1: o "Parar" do usuário corta a conexão também
  const aoParar = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', aoParar, { once: true }); }
  const criarErro = (status, data, u) => erroHttp(status, data, u || url, p);
  const semResposta = () => Object.assign(new Error(`[${rotulo}] sem resposta de ${onde} há ${Math.round(timeoutMs / 1000)}s.`), { rede: true });
  reiniciar();
  try {
    let response;
    try {
      // v0.100.0: as IAs do catálogo só no endereço oficial (um redirecionamento levaria a chave para outro lugar)
      response = await fetch(url, comConexao({ method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal, redirect: p.ia ? 'error' : 'follow' }));
    } catch (err) {
      if (signal && signal.aborted) throw err;
      if (estourou) throw semResposta();
      throw Object.assign(new Error(`[${rotulo}] não consegui conectar a ${onde} (${p.ia ? 'sem internet, ou a rede bloqueou' : err.cause?.code || err.message}).`), { rede: true });
    }
    reiniciar();
    if (!response.ok) throw criarErro(response.status, await lerJsonLimitado(response), url);
    // resposta inteira em JSON se a API ignorar o "stream"; o resto é SSE
    const json = /application\/json/i.test(String(response.headers?.get?.('content-type') || ''));
    if (!json && response.body && typeof response.body.getReader === 'function') {
      const r = await lerStream(response, onText, reiniciar, criarErro);
      // sem onText (nada exibido durante a leitura), quem chama ainda entrega o texto inteiro no fim
      return { texto: r.texto, calls: r.calls, usage: r.usage, raciocinio: r.raciocinio || '', parada: r.parada || '', jaEmitiu: Boolean(onText) };
    }
    const data = await response.json().catch(() => ({}));
    const message = data.choices?.[0]?.message || {};
    const texto = typeof message.content === 'string' ? message.content
      : Array.isArray(message.content) ? message.content.map((part) => part.text || '').join('') : '';
    const calls = (message.tool_calls || []).map((tc) => ({ id: tc.id, name: tc.function?.name || '', args: tc.function?.arguments ?? {} }));
    const raciocinio = typeof message.reasoning_content === 'string' ? message.reasoning_content : '';
    const fim = data.choices?.[0]?.finish_reason;
    return { texto, calls, usage: data.usage || null, raciocinio, parada: typeof fim === 'string' ? fim.slice(0, 40) : '', jaEmitiu: false };
  } catch (err) {
    if (signal && signal.aborted) throw err;
    if (estourou && !err.rede && !err.status) throw semResposta();
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', aoParar);
  }
}

// --- o raciocínio do DeepSeek no meio das ferramentas ---------------------------------------------------------------
// No modo que pensa (deepseek-reasoner), o DeepSeek pede de volta o raciocínio ("reasoning_content") das respostas da
// pergunta EM ANDAMENTO, entre uma ferramenta e outra; de perguntas anteriores, não. Ele fica no histórico numa parte
// `{ deepseek: { raciocinio } }`, que só este arquivo lê (o Gemini e os outros ignoram).

const geraMensagem = (turno) => (turno.parts || []).some((p) => p && (p.functionCall || (typeof p.text === 'string' && p.text)));
const ehPerguntaDaPessoa = (turno) => turno && turno.role === 'user'
  && (turno.parts || []).some((p) => p && typeof p.text === 'string' && p.text.trim())
  && !(turno.parts || []).some((p) => p && p.functionResponse);

/** Põe o raciocínio guardado de volta nas mensagens do modelo da pergunta em andamento. */
function comRaciocinio(mensagens, history, id) {
  const turnos = Array.isArray(history) ? history : [];
  let ultimaPergunta = -1;
  turnos.forEach((t, i) => { if (ehPerguntaDaPessoa(t)) ultimaPergunta = i; });
  const doModelo = [];
  turnos.forEach((t, i) => {
    if (!t || t.role !== 'model' || !geraMensagem(t)) return;
    const parte = (t.parts || []).find((p) => p && p[id] && typeof p[id].raciocinio === 'string');
    doModelo.push(i > ultimaPergunta && parte ? parte[id].raciocinio : null);
  });
  let k = 0;
  return mensagens.map((m) => {
    if (m.role !== 'assistant') return m;
    const r = doModelo[k++];
    return r ? { ...m, reasoning_content: r } : m;
  });
}

/**
 * O núcleo: um pedido em /chat/completions com o "preset" `p` (endereço, chave, modelo, limites e textos de erro).
 * Devolve a resposta no formato do agente (como src/gemini.js).
 */
async function conversar({ systemInstruction, history, tools, onText, signal }, p) {
  const declarations = converterTools(tools);
  const toolsTokens = estimarTokens(JSON.stringify(declarations));
  // Só poda se a conversa passar do contexto do modelo (com folga para a resposta).
  const orcamentoChars = Math.max(20000, (p.ctxTokens - p.maxTokens - toolsTokens - 512) * CHARS_POR_TOKEN);
  const base = converterHistorico(history, systemInstruction || '', { imagens: p.imagens !== false, avisoImagem: p.avisoImagem });

  // v0.43.4: sempre em streaming, mesmo quando nada é exibido (run, cowork, subagentes, workflows). Sem streaming a
  // resposta só chegava inteira no fim, e o prazo, que é de inatividade, virava limite da geração toda.
  const exibir = Boolean(onText) && p.streaming !== false;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${p.chave}`, ...(p.cabecalhos || {}) };
  let devolver = Boolean(p.devolverRaciocinio);
  let r;
  for (let tentativa = 0; ; tentativa++) {
    const mensagens = ajustarAoContexto(devolver && p.ia ? comRaciocinio(base, history, p.ia.id) : base, orcamentoChars);
    const body = { model: p.modelo, messages: mensagens, [p.campoMaxTokens || 'max_tokens']: p.maxTokens, stream: true };
    if (p.opcoesDeStream !== false) body.stream_options = { include_usage: true };
    if (Number.isFinite(p.temperatura)) body.temperature = p.temperatura;
    if (declarations.length) body.tools = declarations;
    try {
      r = await pedir({ url: p.url, headers, body, onText: exibir ? onText : undefined, timeoutMs: p.timeoutMs, signal, p });
      break;
    } catch (err) {
      // uma API que recusa o raciocínio de volta: vai de novo sem ele, uma vez
      const comRac = mensagens.some((m) => m.reasoning_content);
      if (tentativa === 0 && devolver && comRac && err.status === 400 && /reasoning/i.test(err.mensagemDaApi || '') && !(signal && signal.aborted)) {
        devolver = false;
        continue;
      }
      throw err;
    }
  }

  const parts = [];
  if (r.texto) parts.push({ text: r.texto });
  // v0.100.0: cortada no limite de tamanho ("length"): a última chamada pode ter os argumentos pela metade (um arquivo
  // escrito pela metade), então ela não roda; o modelo lê o motivo e divide o conteúdo
  const cortada = r.parada === 'length';
  const chamadas = r.calls.filter((c) => c && c.name);
  chamadas.forEach((c, i) => {
    // v0.45.1: JSON quebrado é consertado ou vira um erro claro para o modelo (antes: {} em silêncio)
    const args = cortada && i === chamadas.length - 1
      ? { [MARCA]: CORTADA_ARGS + String(typeof c.args === 'string' ? c.args : JSON.stringify(c.args ?? '')).slice(0, 200) }
      : lerArgumentos(c.args);
    parts.push({ functionCall: { name: c.name, args, ...(c.id ? { id: c.id } : {}) } });
  });
  const temChamada = parts.some((part) => part.functionCall);
  // uma resposta final cortada ou filtrada leva o aviso no fim (e aparece para a pessoa)
  const aviso = temChamada ? '' : cortada ? AVISO_CORTADA : r.parada === 'content_filter' ? AVISO_FILTRO : '';
  if (aviso) {
    const extra = `${r.texto ? '\n\n' : ''}${aviso}`;
    if (parts.length && typeof parts[0].text === 'string') parts[0].text += extra; else parts.unshift({ text: extra });
    if (r.jaEmitiu && onText) onText(extra);
    r.texto += extra;
  }
  // o raciocínio só importa entre uma ferramenta e outra (numa resposta final, a próxima pergunta não usa)
  if (p.devolverRaciocinio && p.ia && temChamada && r.raciocinio) parts.unshift({ [p.ia.id]: { raciocinio: r.raciocinio.slice(0, MAX_RACIOCINIO) } });
  if (!parts.length) parts.push({ text: '' });
  if (!r.jaEmitiu && r.texto && onText && !temChamada) onText(r.texto);

  // Custo de nuvem de verdade: entra no /custo e no limite maxTokensSessao.
  const u = r.usage || {};
  const cache = Number(u.prompt_tokens_details?.cached_tokens) || Number(u.prompt_cache_hit_tokens) || 0;
  usage.registrar({
    modelo: `${p.ia ? p.ia.id : 'openai'}:${p.modelo}`,
    uso: { promptTokenCount: u.prompt_tokens, candidatesTokenCount: u.completion_tokens, totalTokenCount: u.total_tokens, cachedContentTokenCount: cache },
  });
  return respostaDePartes(parts);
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
  return conversar(args, {
    url: `${baseUrl(cfg)}/chat/completions`, chave: key, modelo,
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
  if (!ia || ia.formato !== 'openai') throw new Error('IA desconhecida.');
  const cfg = loadConfig();
  const key = ias.chaveDe(id, cfg);
  if (!key) {
    throw Object.assign(new Error(`[${id}] nenhuma chave do ${ia.nome} guardada. Rode: gemini-code ia chave ${id} (pegue a sua em ${ia.ondePegar}).`), { rede: true });
  }
  const pedido = typeof args.modelName === 'string' ? args.modelName.trim() : '';
  if (pedido && !ias.MODELO_OK.test(pedido)) throw new Error(`[${id}] nome de modelo inválido. Escolha com: gemini-code ia modelo ${id} NOME`);
  const modelo = pedido || await ias.resolverModelo(id, { cfg, signal: args.signal });
  return conversar(args, {
    ia, url: `${ias.baseDe(id)}/chat/completions`, chave: key, modelo,
    maxTokens: ia.maxTokens, campoMaxTokens: ia.campoMaxTokens, ctxTokens: ia.contexto, cabecalhos: ia.cabecalhos,
    opcoesDeStream: ia.opcoesDeStream, imagens: ia.imagens, devolverRaciocinio: ia.devolverRaciocinio,
    avisoImagem: `o ${ia.nome} não recebe imagens por aqui`,
    timeoutMs: Number(cfg.iaTimeoutMs) || Number(cfg.openaiTimeoutMs) || 300000, streaming: cfg.enableStreaming !== false,
  });
}

module.exports = { chatWithTools, conversarCom, conversar, comRaciocinio, erroHttp, mensagemLimpa, baseUrl, chave, ctxTokens, BASE_PADRAO };
