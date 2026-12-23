// src/providers/anthropic.js (v0.100.0)
// O Claude direto na API da Anthropic (POST /v1/messages), sem biblioteca nova: o fetch do Node, sempre em streaming
// (o prazo é de inatividade, e o raciocínio de um modelo grande leva minutos). A escolha foi da pessoa ("API direta").
//
// O que este arquivo garante:
// - A chave vai só no cabeçalho x-api-key, só para o endereço fixo (redirect: 'error'), e nunca aparece num erro.
// - O raciocínio do Claude (blocos "thinking", com assinatura) volta para a API exatamente como veio: ele fica no
//   histórico como uma parte `{ claude: bloco }`, que só este provedor lê (o Gemini e os outros ignoram).
// - A entrada de uma ferramenta chega em pedaços (eager_input_streaming) e é lida com JSON.parse ESTRITO: um JSON
//   cortado nunca vira uma chamada "consertada" pela metade (um write_file com o arquivo cortado). Uma ferramenta
//   cortada pelo limite da resposta, ou de uma resposta recusada, nunca roda.
// - Recusa (stop_reason "refusal"): a parte da resposta já recebida é descartada e a pessoa lê o porquê. A reserva da
//   própria Anthropic (fallbacks: "default", beta) passa o pedido a outro modelo dela quando a recusa é de regra de
//   segurança; a troca aparece como aviso. Ela vem ligada; a pessoa desliga com "gemini-code ia reserva off".
// - Erros da API viram textos fixos em português (com a frase da Anthropic limpa, sem chave e em uma linha).
'use strict';

const { loadConfig } = require('../config');
const { respostaDePartes } = require('../gemini');
const usage = require('../usage');
const economia = require('../economia');
const ias = require('../ias');
const { limpar, semChaves } = require('../site/publico/gemini-erros-nucleo');
const { comConexao } = require('../conexao');
const C = require('./formatoClaude');
const N = require('./nucleoDasIas');

const ENDERECO = 'https://api.anthropic.com/v1/messages';
const MODELO_PADRAO = 'claude-opus-5-5';

const daTabela = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const comoTexto = (t) => (typeof t === 'string' ? t : '');

// --- erros ----------------------------------------------------------------------------------------------------------

function mensagemLimpa(texto) {
  return limpar(semChaves(comoTexto(texto)).replace(/sk-ant-[A-Za-z0-9_-]+/g, '[chave]'), 300);
}

const POR_TIPO = (() => {
  const t = Object.create(null);
  t.authentication_error = 'a chave do Claude foi recusada (401). Confira se copiou a chave inteira e se ela ainda existe; guarde de novo com: gemini-code ia chave claude';
  t.billing_error = 'a conta da Anthropic está sem crédito ou com a cobrança pendente (402). Veja em platform.claude.com, em "Billing".';
  t.permission_error = 'esta chave não tem permissão para isso (403).';
  t.not_found_error = 'o modelo não existe ou a sua conta não tem acesso a ele (404). Veja os da sua chave: gemini-code ia modelos claude';
  t.request_too_large = 'o pedido ficou grande demais para a API (413). Use /compact ou comece uma conversa nova.';
  t.rate_limit_error = 'limite de pedidos da sua conta na Anthropic (429). Espere um pouco e tente de novo.';
  t.api_error = 'erro interno na Anthropic (500). Tente de novo em instantes.';
  t.timeout_error = 'a Anthropic demorou demais para responder (504). Tente de novo.';
  t.overloaded_error = 'a Anthropic está sobrecarregada agora (529). Tente de novo em instantes.';
  t.invalid_request_error = 'a API da Anthropic recusou o pedido (400).';
  return Object.freeze(t);
})();
const TIPO_DO_STATUS = { 400: 'invalid_request_error', 401: 'authentication_error', 402: 'billing_error', 403: 'permission_error', 404: 'not_found_error', 413: 'request_too_large', 429: 'rate_limit_error', 500: 'api_error', 504: 'timeout_error', 529: 'overloaded_error' };
// o erro que chega no meio do streaming (evento "error") não tem status HTTP: vale o do tipo
const STATUS_DO_TIPO = (() => {
  const t = Object.create(null);
  for (const [s, tipo] of Object.entries(TIPO_DO_STATUS)) t[tipo] = Number(s);
  return Object.freeze(t);
})();

/** O erro da API em texto fixo, com as marcas que o roteador usa. Nunca leva a chave. */
function erroDaApi(status, corpo, { noMeio = false, emitiu = false, esperaS = null } = {}) {
  const er = corpo && ehObjeto(corpo.error) ? corpo.error : {};
  const tipo = typeof er.type === 'string' && daTabela(POR_TIPO, er.type) ? er.type : (TIPO_DO_STATUS[status] || '');
  const original = mensagemLimpa(er.message);
  const codigo = ehObjeto(er.details) && typeof er.details.error_code === 'string' ? er.details.error_code : '';
  const gasto = codigo === 'enforced_spend_limit_reached';
  const contexto = status === 413 || tipo === 'request_too_large' || /prompt is too long|context (?:window|length)/i.test(original);
  let texto = gasto
    ? 'a conta chegou ao limite de gasto do mês definido no Console da Anthropic (platform.claude.com, "Limits"). Aumente o limite ou espere o mês virar.'
    : contexto ? 'a conversa passou do tamanho que o modelo aceita. Use /compact ou comece uma conversa nova.'
      : tipo ? POR_TIPO[tipo] : `a API da Anthropic respondeu HTTP ${Number(status) || '?'}.`;
  if (noMeio) texto = `a resposta parou no meio: ${texto}`;
  const mostrarOriginal = original && (tipo === 'invalid_request_error' || tipo === 'permission_error' || tipo === 'not_found_error' || !tipo);
  const e = new Error(`[claude] ${texto}${mostrarOriginal ? `\nMensagem da Anthropic: ${original}` : ''}`);
  e.status = Number(status) || (tipo && daTabela(STATUS_DO_TIPO, tipo) ? STATUS_DO_TIPO[tipo] : 0);
  e.tipo = tipo;
  e.codigo = codigo;
  e.mensagemDaApi = original;
  e.emitiu = emitiu;
  if (esperaS != null) e.esperaS = esperaS;
  e.transitorio = !gasto && (tipo === 'rate_limit_error' || tipo === 'api_error' || tipo === 'timeout_error' || tipo === 'overloaded_error');
  if (contexto) e.contexto = true;
  if (gasto) e.limiteDeGasto = true;
  return e;
}

// --- o pedido -------------------------------------------------------------------------------------------------------

const testes = { endereco: null, fetchFn: null, esperar: null, maxStream: null, maxLinha: null };

/**
 * Conversa com o Claude no formato do agente (o mesmo de src/gemini.js chatWithTools). `modelName` escolhe o modelo;
 * sem ele, o que a pessoa escolheu (gemini-code ia modelo claude NOME) ou o padrão.
 */
async function chatWithTools({ modelName, systemInstruction, history, tools, onText, onAviso, signal, modoPensamento, nivel }) {
  const cfg = loadConfig();
  const chave = ias.chaveDe('claude', cfg);
  if (!chave) {
    // recuperável: no modo híbrido o roteador tenta o outro lado
    throw Object.assign(new Error('[claude] nenhuma chave do Claude guardada. Rode: gemini-code ia chave claude (pegue a sua em platform.claude.com, em "API keys").'), { rede: true });
  }
  const modelo = comoTexto(modelName) || ias.modeloConfigurado('claude', cfg) || MODELO_PADRAO;
  if (!ias.MODELO_OK.test(modelo)) throw new Error('[claude] nome de modelo inválido. Escolha com: gemini-code ia modelo claude NOME');
  const modo = economia.MODOS_PENSAMENTO.includes(modoPensamento) ? modoPensamento : (cfg.pensamento || 'auto');
  const r = await N.conversarClaude({ systemInstruction, history, tools, onText, onAviso, signal }, {
    ia: ias.info('claude'), rotulo: 'claude', onde: 'api.anthropic.com', url: testes.endereco || ENDERECO, chave, modelo, modo,
    nivel: modo === 'auto' && cfg.pensamentoAdaptativo !== false ? C.nivelParaEsforco(history, nivel) : '',
    // a reserva da Anthropic (fallbacks) vem ligada; a pessoa desliga com: gemini-code ia reserva off
    reserva: cfg.claudeReserva !== false, streaming: cfg.enableStreaming !== false, esperarCotaS: Number(cfg.esperarCotaSegundos) || 0,
    timeoutMs: Number(cfg.iaTimeoutMs) || Number(cfg.openaiTimeoutMs) || N.PRAZO_PADRAO_MS, maxStream: testes.maxStream, maxLinha: testes.maxLinha,
  }, {
    buscar: (url, init) => (testes.fetchFn || fetch)(url, comConexao(init)), criarErro: erroDaApi, esperar: testes.esperar || undefined,
  });
  usage.registrar({ modelo: `claude:${r.modelo}`, uso: r.uso });
  return respostaDePartes(r.partes);
}

const {
  converterHistorico, converterFerramentas, criarLeitor, montarPartes, ajusteDo400, capacidades, esforcoPara, nivelParaEsforco, lerEntrada,
  usoParaRegistro, avisoDeRecusa, VERSAO_API, BETA_RESERVA, BETA_VINCULO, PARTE, RESULTADO_FALTANDO, AVISO_CORTADA, AVISO_CONTEXTO, CORTADA_ARGS,
} = C;
module.exports = {
  chatWithTools, converterHistorico, converterFerramentas, criarLeitor, montarPartes, erroDaApi, ajusteDo400, capacidades,
  esforcoPara, nivelParaEsforco, lerEntrada, usoParaRegistro, avisoDeRecusa, ENDERECO, VERSAO_API, BETA_RESERVA, BETA_VINCULO, MODELO_PADRAO,
  PARTE, RESULTADO_FALTANDO, AVISO_CORTADA, AVISO_CONTEXTO, CORTADA_ARGS,
  _testes: {
    definir({ endereco = null, fetchFn = null, esperar: esp = null, maxStream = null, maxLinha = null } = {}) {
      Object.assign(testes, { endereco, fetchFn, esperar: esp, maxStream, maxLinha });
    },
    esquecer: N.esquecer,
  },
};
