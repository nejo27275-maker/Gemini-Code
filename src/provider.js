// src/provider.js
// Roteador online/local. O modo padrão usa llama.cpp sem Ollama; depois do download
// de um GGUF, a inferência local funciona sem internet. Com chave Gemini, o modo híbrido
// também pode enviar pedidos complexos à nuvem e fazer fallback se um lado cair.
// `modelName`: '@local', '@cloud', '@codeia', 'ollama:NOME', '@claude'/'claude:MODELO' (v0.100.0: as outras IAs) ou
// modelo Gemini explícito.
'use strict';

const { loadConfig } = require('./config');
const gemini = require('./gemini');
const ollama = require('./providers/ollama');
const llamacpp = require('./providers/llamacpp');
const codeia = require('./providers/codeia');
const openai = require('./providers/openai');
const anthropic = require('./providers/anthropic');
const ias = require('./ias');
const usage = require('./usage');

// Provedores que rodam na máquina (não gastam cota; só o tamanho do prompt é guardado).
const LOCAIS = new Set(['llamacpp', 'ollama', 'code-ia']);

// v0.41.0: lado "nuvem" do modo híbrido: Gemini (padrão) ou uma API compatível com
// OpenAI com chave (hybridCloud: 'openai'); v0.100.0: ou uma IA da tabela (src/ias.js: Claude, GPT, DeepSeek...).
const nuvem = (cfg) => ias.nuvem(cfg);

/** v0.100.0: "@claude" (o modelo que a pessoa escolheu para a IA) ou "claude:MODELO" (um modelo dela). */
function iaDoNome(nome) {
  if (typeof nome !== 'string') return null;
  if (nome.startsWith('@') && ias.existe(nome.slice(1))) return { provider: nome.slice(1), model: '' };
  const i = nome.indexOf(':');
  if (i > 0 && ias.existe(nome.slice(0, i))) return { provider: nome.slice(0, i), model: nome.slice(i + 1).trim() };
  return null;
}
const solo = require('./solo');

const PALAVRAS_PESADAS = /\b(refator\w*|arquitet\w*|debug\w*|depur\w*|otimiz\w*|analis\w*|analys\w*|migr\w*|segur\w*|vulnerab\w*|implement\w*|projet[eo]\w*|design|algoritm\w*|por ?que|explique em detalhe|revis[ea]\w*|performance|concorr\w*|race condition)\b/i;

/** Última mensagem de texto escrita pelo usuário (ignora resultados de ferramenta). */
function ultimoTextoDoUsuario(history) {
  for (let i = (history || []).length - 1; i >= 0; i--) {
    const t = history[i];
    if (t.role !== 'user') continue;
    const texto = (t.parts || []).filter((p) => typeof p.text === 'string').map((p) => p.text).join('');
    if (texto) return texto;
  }
  return '';
}

function tamanhoDoHistorico(history) {
  return JSON.stringify(history || []).length;
}

/** Heurística simples e previsível: o que vale a nuvem? */
function pedidoPesado(history, cfg) {
  const texto = ultimoTextoDoUsuario(history);
  const limite = Number(cfg.hybridComplexityChars) || 600;
  if (texto.length > limite) return true;
  if ((texto.match(/```/g) || []).length >= 2) return true;
  if (PALAVRAS_PESADAS.test(texto)) return true;
  // conversa já grande demais pro contexto do modelo local
  // v0.37.0: o modelo local é o llama.cpp (contexto próprio), não o Ollama.
  const numCtx = Number(cfg.llamaCppCtx) || 4096;
  if (tamanhoDoHistorico(history) > numCtx * 2.5) return true;
  return false;
}

function escolher({ cfg, modelName, history }) {
  // v0.39.0: modo solo — só o code-ia, não importa o que foi pedido (/cloud, /local, modelo explícito...).
  if (solo.ativo(cfg)) return { provider: 'code-ia', model: 'code-ia', motivo: 'modo solo' };
  if (modelName === '@codeia' || modelName === 'code-ia' || modelName === 'codeia') return { provider: 'code-ia', model: 'code-ia', motivo: 'forçado (/codeia)' };
  if (modelName === '@local') return { provider: 'llamacpp', model: cfg.llamaCppModel || 'local-model', motivo: 'forçado (/local)' };
  if (modelName === '@cloud') { const n = nuvem(cfg); return { provider: n.provider, model: n.model, motivo: 'forçado (/cloud)' }; }
  if (modelName === '@openai') return { provider: 'openai', model: cfg.openaiModel, motivo: 'forçado (@openai)' };
  if (typeof modelName === 'string' && modelName.startsWith('openai:')) {
    return { provider: 'openai', model: modelName.slice('openai:'.length) || cfg.openaiModel, motivo: 'modelo openai explícito' };
  }
  if (typeof modelName === 'string' && modelName.startsWith('llamacpp:')) {
    return { provider: 'llamacpp', model: modelName.slice('llamacpp:'.length) || cfg.llamaCppModel || 'local-model', motivo: 'modelo local llama.cpp explícito' };
  }
  if (typeof modelName === 'string' && modelName.startsWith('ollama:')) {
    return { provider: 'ollama', model: modelName.slice('ollama:'.length) || cfg.ollamaModel, motivo: 'modelo local explícito' };
  }
  const ia = iaDoNome(modelName);
  if (ia) return { ...ia, motivo: `IA escolhida (${ia.provider})` };
  if (modelName === '@gemini') return { provider: 'gemini', model: cfg.model, motivo: 'forçado (@gemini)' };
  if (modelName) return { provider: 'gemini', model: modelName, motivo: 'modelo explícito' };

  const modo = cfg.provider || 'hybrid';
  if (modo === 'code-ia') return { provider: 'code-ia', model: 'code-ia', motivo: 'provider=code-ia' };
  if (modo === 'openai') return { provider: 'openai', model: cfg.openaiModel, motivo: 'provider=openai' };
  if (ias.existe(modo)) return { provider: modo, model: '', motivo: `provider=${modo}` };
  if (modo === 'ollama') return { provider: 'ollama', model: cfg.ollamaModel, motivo: 'provider=ollama (compatibilidade)' };
  if (modo === 'llamacpp') return { provider: 'llamacpp', model: cfg.llamaCppModel || 'local-model', motivo: 'provider=llamacpp' };
  if (modo === 'hybrid') {
    const n = nuvem(cfg);
    if (!n.temChave) return { provider: 'llamacpp', model: cfg.llamaCppModel || 'local-model', motivo: 'sem chave da nuvem: local via llama.cpp' };
    return pedidoPesado(history, cfg)
      ? { provider: n.provider, model: n.model, motivo: 'pedido pesado: nuvem' }
      : { provider: 'llamacpp', model: cfg.llamaCppModel || 'local-model', motivo: 'pedido simples: local via llama.cpp' };
  }
  // Sem chave online, use um modelo generativo local em vez da base pré-indexada.
  if (!cfg.apiKey && cfg.codeIaAuto !== false) return { provider: 'llamacpp', model: cfg.llamaCppModel || 'local-model', motivo: 'sem API key: LLM local via llama.cpp' };
  return { provider: 'gemini', model: cfg.model, motivo: 'provider=gemini' };
}

function erroRecuperavel(err) {
  if (!err) return false;
  return Boolean(err.rede || err.transitorio || err.quotaExceeded || err.contexto || err.name === 'TypeError' || /cota da API atingida|Nenhuma API key/.test(err.message || ''));
}

async function chamar(escolha, args) {
  if (solo.ativo() && escolha.provider !== 'code-ia') throw solo.erroSolo(`chamada ao provedor ${escolha.provider}`);
  const fn = escolha.provider === 'code-ia' ? codeia.chatWithTools
    : escolha.provider === 'ollama' ? ollama.chatWithTools
      : escolha.provider === 'llamacpp' ? llamacpp.chatWithTools
        : escolha.provider === 'openai' ? openai.chatWithTools
          // v0.100.0: as outras IAs, cada uma com a chave da pessoa
          : escolha.provider === 'claude' ? anthropic.chatWithTools
            : ias.existe(escolha.provider) ? (a) => openai.conversarCom(escolha.provider, a)
              : gemini.chatWithTools;
  // v0.15.0: limite de tokens por sessão (só vale para a nuvem; local não gasta cota) e contagem de chamadas locais.
  if (!LOCAIS.has(escolha.provider)) usage.checarLimite(loadConfig().maxTokensSessao);
  const r = await fn({ ...args, modelName: escolha.model });
  if (LOCAIS.has(escolha.provider)) usage.registrar({ local: true, promptTokens: r && r.promptTokens });
  return r;
}

// v0.104.0: no modo híbrido, o modelo local desligado (o llama.cpp recusou a conexão) não é tentado de novo a cada
// mensagem por alguns minutos: o pedido vai direto para a nuvem, sem o aviso repetido. Volta a tentar depois.
const LOCAL_DESLIGADO_MS = 5 * 60 * 1000;
let localDesligadoAte = 0;
let avisouLocalDesligado = false;
const localRecusou = (err) => Boolean(err && err.rede && /ECONNREFUSED|ENOENT|EHOSTUNREACH/.test(String(err.message)));
function _esquecerLocal() { localDesligadoAte = 0; avisouLocalDesligado = false; }

async function chatWithTools(args) {
  const cfg = loadConfig();
  let escolha = escolher({ cfg, modelName: args.modelName, history: args.history });
  const hibridoSemForcar = (cfg.provider || 'hybrid') === 'hybrid' && !args.modelName && !solo.ativo(cfg);
  if (hibridoSemForcar && escolha.provider === 'llamacpp' && Date.now() < localDesligadoAte) {
    const n = nuvem(cfg);
    if (n.temChave) escolha = { provider: n.provider, model: n.model, motivo: 'o modelo local está desligado: nuvem' };
  }
  if (process.env.GEMINI_CODE_DEBUG_ROUTER) console.error(`[router] ${escolha.provider}:${escolha.model} (${escolha.motivo})`);

  let emitiu = false;
  const onText = args.onText ? (t) => { emitiu = true; args.onText(t); } : undefined;
  const chamadaArgs = { ...args, onText };

  try {
    return await chamar(escolha, chamadaArgs);
  } catch (err) {
    // v0.48.1: o usuário mandou parar — nada de tentar o outro lado (gastaria cota depois do "Parar")
    if (args.signal && args.signal.aborted) throw err;
    // Só o modo híbrido troca de lado sozinho — e só se nada foi impresso
    // ainda (senão o texto sairia duplicado).
    const hibrido = (cfg.provider || 'hybrid') === 'hybrid' && !args.modelName;
    if (solo.ativo(cfg) || !hibrido || emitiu || !erroRecuperavel(err)) throw err;
    const n = nuvem(cfg);
    const outro = !LOCAIS.has(escolha.provider)
      ? { provider: 'llamacpp', model: cfg.llamaCppModel || 'local-model' }
      : n.temChave ? { provider: n.provider, model: n.model } : null;
    if (!outro) {
      // sem chave e sem o modelo local: dizer também o caminho mais fácil (a chave grátis do Gemini)
      if (escolha.provider === 'llamacpp' && localRecusou(err)) {
        err.message += '\nOu use o Gemini: pegue uma chave grátis em https://aistudio.google.com/apikey e guarde com: gemini-code config set-key SUA_CHAVE';
      }
      throw err;
    }
    // v0.84.0: o aviso vai para onde o modo contínuo avisa (a tela ou a página); sem quem mostre, o terminal
    // v0.100.0: as outras IAs vão sem nome de modelo (o provedor escolhe): "claude", não "claude:"
    const nomeDe = (e) => (e.model ? `${e.provider}:${e.model}` : e.provider);
    let aviso = `${nomeDe(escolha)} indisponível (${String(err.message).split('\n')[0].slice(0, 200)}). Continuando com ${nomeDe(outro)}.`;
    if (escolha.provider === 'llamacpp' && localRecusou(err)) {
      localDesligadoAte = Date.now() + LOCAL_DESLIGADO_MS;
      aviso = avisouLocalDesligado ? '' : `O modelo local (llama.cpp) não está ligado; respondo pela nuvem (${nomeDe(outro)}). Para usar o local: gemini-code llamacpp start`;
      avisouLocalDesligado = true;
    }
    if (aviso) {
      if (typeof args.onAviso === 'function') { try { args.onAviso(aviso); } catch { /* quem mostra não derruba a troca */ } } else console.error(`[router] ${aviso}`);
    }
    return chamar(outro, chamadaArgs);
  }
}

module.exports = { chatWithTools, escolher, pedidoPesado, ultimoTextoDoUsuario, erroRecuperavel, nuvem, iaDoNome, _esquecerLocal, LOCAL_DESLIGADO_MS };
