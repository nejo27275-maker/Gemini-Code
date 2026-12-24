// src/providers/formatos.js (v0.107.0)
// Os dois formatos das outras IAs, sem rede nem config (o mesmo arquivo roda no Node e, empacotado, na versão web):
// - "openai": /chat/completions, o que quase todas as empresas aceitam;
// - "responses": /responses, o que a OpenAI pede para os modelos mais novos usarem ferramentas (e o da Perplexity).
//
// E o que faz QUALQUER modelo da lista servir: cada um aceita um pedaço diferente (há modelo sem ferramentas, sem
// imagens, sem instruções, sem esforço de raciocínio, com um limite de tamanho menor). Quando a empresa recusa o pedido
// e diz por quê, `ajusteDoPedido` lê o motivo e `ajustar` tira só aquilo; quem chama tenta de novo e lembra do ajuste.
// Cada ajuste acontece uma vez por pedido: um motivo que não muda nada sobe como erro.
'use strict';

const comoTexto = (t) => (typeof t === 'string' ? t : '');
const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const inteiro = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);

const MAX_STREAM = 64 * 1024 * 1024;
const MAX_ITEM = 2 * 1024 * 1024; // um item de raciocínio cifrado que volta para a API
const MAX_FONTES = 12;
const RESULTADO_FALTANDO = 'Não executada: a conversa seguiu sem o resultado desta ferramenta.';

// ---------------------------------------------------------------------------------------------------------------------
// O fluxo (SSE)
// ---------------------------------------------------------------------------------------------------------------------

/** Lê um corpo SSE até o fim: cada "data: {...}" vai para `aoDado` (que devolve false para parar antes). */
async function lerSse(response, aoDado, { reiniciar = () => {}, max = MAX_STREAM, maxLinha = Infinity } = {}) {
  const reader = response.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let total = 0;
  const linha = (l) => {
    const t = l.trim();
    if (!t.startsWith('data:')) return true;
    const dado = t.slice(5).trim();
    if (!dado || dado === '[DONE]') return true;
    let obj;
    try { obj = JSON.parse(dado); } catch { return true; }
    return !ehObjeto(obj) || aoDado(obj) !== false;
  };
  const fechar = async () => { try { await reader.cancel(); } catch { /* já fechou */ } };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    reiniciar();
    total += value.byteLength;
    if (total > max) {
      await fechar();
      throw Object.assign(new Error('A resposta do modelo passou de 64 MB e foi cortada.'), { transitorio: false, nosso: true });
    }
    buf += dec.decode(value, { stream: true });
    const linhas = buf.split(/\r?\n/);
    buf = linhas.pop();
    if (buf.length > maxLinha) {
      await fechar();
      throw Object.assign(new Error('A resposta veio num formato que não entendi (linha grande demais).'), { transitorio: false, nosso: true });
    }
    for (const l of linhas) if (!linha(l)) { await fechar(); return; }
  }
  buf += dec.decode();
  if (buf) linha(buf);
}

/** O leitor do /chat/completions: `tratar(obj)` por pedaço; o resultado em `estado`. */
function criarLeitorChat({ aoTexto, criarErro = (status, data) => Object.assign(new Error('erro no meio da resposta'), { status, data }) } = {}) {
  const estado = { texto: '', calls: [], raciocinio: '', usage: null, parada: '', modelo: '' };
  const tratar = (obj) => {
    if (obj.error) throw criarErro((ehObjeto(obj.error) && obj.error.code) || 500, { error: obj.error });
    if (obj.usage) estado.usage = obj.usage;
    if (typeof obj.model === 'string' && obj.model) estado.modelo = obj.model.slice(0, 128);
    const escolha = Array.isArray(obj.choices) ? obj.choices[0] : null;
    const fim = escolha && escolha.finish_reason;
    if (typeof fim === 'string' && fim) estado.parada = fim.slice(0, 40);
    const delta = (escolha && escolha.delta) || {};
    if (typeof delta.content === 'string' && delta.content) { estado.texto += delta.content; if (aoTexto) aoTexto(delta.content); }
    // o raciocínio que algumas empresas mandam à parte (a DeepSeek o pede de volta); nunca é mostrado
    const pensou = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : '';
    if (pensou) estado.raciocinio += pensou;
    for (const tc of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
      const i = Number.isInteger(tc.index) ? tc.index : estado.calls.length;
      const atual = estado.calls[i] || (estado.calls[i] = { id: undefined, name: '', args: '' });
      if (tc.id) atual.id = tc.id;
      if (tc.function?.name) atual.name += tc.function.name;
      if (tc.function?.arguments) atual.args += typeof tc.function.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function.arguments);
    }
    return true;
  };
  return { tratar, estado };
}

// ---------------------------------------------------------------------------------------------------------------------
// O histórico do agente
// ---------------------------------------------------------------------------------------------------------------------

const partesDe = (turno) => (Array.isArray(turno.parts) ? turno.parts.filter(ehObjeto) : []);
/** O turno é uma pergunta da pessoa (texto ou foto), e não o resultado de uma ferramenta? */
const ehPergunta = (turno) => ehObjeto(turno) && turno.role === 'user' && !partesDe(turno).some((p) => p.functionResponse)
  && partesDe(turno).some((p) => (typeof p.text === 'string' && p.text.trim()) || p.inlineData);
const resultadoComoTexto = (r) => {
  const v = r && r.result !== undefined ? r.result : r;
  const t = typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return ''; } })();
  return t && t.trim() ? t : '(sem saída)';
};

// ---------------------------------------------------------------------------------------------------------------------
// O formato Chat Completions (o llama.cpp local e quase todas as empresas)
// ---------------------------------------------------------------------------------------------------------------------

function normalizarSchema(value) {
  if (Array.isArray(value)) return value.map(normalizarSchema);
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = key === 'type' && typeof item === 'string' ? item.toLowerCase() : normalizarSchema(item);
  }
  return result;
}

function converterTools(tools) {
  return (tools || []).map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description || '',
      parameters: normalizarSchema(tool.parameters) || { type: 'object', properties: {} },
    },
  }));
}

/**
 * O histórico do agente (o formato do Gemini) nas mensagens do /chat/completions. As imagens (partes inlineData) viram
 * image_url com `imagens: true`; sem isso, um aviso em texto em vez de sumirem em silêncio.
 */
function mensagensDoHistorico(history, systemInstruction, { imagens = false, avisoImagem = 'o modelo local não recebe imagens' } = {}) {
  const messages = [];
  const pendingIds = new Map();
  let generatedId = 0;
  if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });

  for (const turn of history || []) {
    const parts = turn.parts || [];
    if (turn.role === 'model') {
      const content = parts.filter((part) => typeof part.text === 'string').map((part) => part.text).join('');
      const calls = parts.filter((part) => part.functionCall).map((part) => {
        const call = part.functionCall;
        const id = call.id || `call_${++generatedId}`;
        const ids = pendingIds.get(call.name) || [];
        ids.push(id);
        pendingIds.set(call.name, ids);
        return {
          id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.args || {}) },
        };
      });
      const message = { role: 'assistant', content: content || null };
      if (calls.length) message.tool_calls = calls;
      if (message.content || calls.length) messages.push(message);
      continue;
    }

    // Gemini guarda retorno de ferramentas em um turno "user". Convertemos
    // esses itens para mensagens "tool" exigidas pela API compatível com OpenAI.
    for (const part of parts) {
      if (!part.functionResponse) continue;
      const response = part.functionResponse;
      const ids = pendingIds.get(response.name) || [];
      const matchingIndex = response.id ? ids.indexOf(response.id) : 0;
      const id = response.id || (matchingIndex >= 0 && ids[matchingIndex]) || `call_${++generatedId}`;
      if (matchingIndex >= 0 && ids.length) ids.splice(matchingIndex, 1);
      messages.push({ role: 'tool', tool_call_id: id, content: resultadoComoTexto(response.response) });
    }
    const text = parts.filter((part) => typeof part.text === 'string').map((part) => part.text).join('');
    const figuras = parts.filter((part) => part.inlineData && part.inlineData.data);
    if (figuras.length && imagens) {
      // na ordem em que vieram: o nome de cada foto (e o tempo de cada quadro de um vídeo) fica ao lado da imagem dele
      const content = [];
      for (const p of parts) {
        const ultima = content[content.length - 1];
        if (p.inlineData && p.inlineData.data) content.push({ type: 'image_url', image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` } });
        else if (typeof p.text === 'string' && p.text) { if (ultima && ultima.type === 'text') ultima.text += p.text; else content.push({ type: 'text', text: p.text }); }
      }
      messages.push({ role: 'user', content });
    } else if (figuras.length) {
      messages.push({ role: 'user', content: `[${figuras.length} imagem(ns) omitida(s): ${avisoImagem}]\n${text}`.trim() });
    } else if (text) messages.push({ role: 'user', content: text });
  }
  return messages;
}

const CHARS_POR_TOKEN = 3; // estimativa conservadora para português/código
const estimarTokens = (texto) => Math.ceil(String(texto || '').length / CHARS_POR_TOKEN);
// Conteúdo em partes (imagem + texto): soma o texto e estima ~1 000 tokens (3 000 caracteres) por imagem.
const tamConteudo = (c) => (typeof c === 'string' ? c.length
  : Array.isArray(c) ? c.reduce((a, p) => a + (p.type === 'text' ? String(p.text || '').length : 3000), 0) : 0);
const tamMsg = (m) => tamConteudo(m.content) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0);

/**
 * Poda por orçamento (em caracteres). Mantém o system (truncado se passar de `maxSistemaChars`) e o que é mais
 * recente; nunca começa com mensagem "tool" órfã; trunca a última se sozinha estourar.
 */
function ajustarAoContexto(msgs, orcamentoChars, { maxSistemaChars = Infinity } = {}) {
  const sistema = msgs[0] && msgs[0].role === 'system' ? [{ ...msgs[0] }] : [];
  if (sistema.length && sistema[0].content.length > maxSistemaChars) {
    sistema[0].content = `${sistema[0].content.slice(0, Math.max(0, maxSistemaChars))}\n[... instruções adicionais omitidas para caber no contexto do modelo ...]`;
  }
  const resto = (sistema.length ? msgs.slice(1) : msgs.slice()).map((m) => ({ ...m }));
  const livre = Math.max(400, orcamentoChars - sistema.reduce((a, m) => a + tamMsg(m), 0));
  let total = 0;
  const mantidas = [];
  for (let i = resto.length - 1; i >= 0; i--) {
    const t = tamMsg(resto[i]);
    if (total + t > livre && mantidas.length) break;
    total += t;
    mantidas.unshift(resto[i]);
  }
  while (mantidas.length > 1 && mantidas[0].role === 'tool') mantidas.shift();
  const cortou = mantidas.length < resto.length;
  const ultima = mantidas[mantidas.length - 1];
  if (ultima && typeof ultima.content === 'string' && ultima.content.length > livre) {
    ultima.content = `${ultima.content.slice(0, livre)}\n[... truncado para caber no contexto do modelo ...]`;
  }
  const aviso = cortou ? [{ role: 'user', content: '[...parte antiga da conversa omitida para caber no contexto do modelo...]' }] : [];
  return [...sistema, ...aviso, ...mantidas];
}

// ---------------------------------------------------------------------------------------------------------------------
// O formato Responses
// ---------------------------------------------------------------------------------------------------------------------

/** As ferramentas do formato de sempre ({ type, function }) no do Responses (o nome em cima, sem o modo estrito). */
function ferramentasDoResponses(declaracoes) {
  return (Array.isArray(declaracoes) ? declaracoes : []).map((d) => ({
    type: 'function', name: d.function.name, description: d.function.description, parameters: d.function.parameters, strict: false,
  }));
}

/**
 * O histórico do agente nos itens do Responses. O raciocínio cifrado (as partes `{ [id]: { item } }`, que só este
 * formato lê) volta só da pergunta em andamento: o das anteriores a API descarta. Toda chamada leva um resultado (sem
 * ele a API recusa o pedido inteiro), e um resultado sem a chamada (conversa cortada) não vai.
 */
function itensDoHistorico(history, { id = '', imagens = true, avisoImagem = 'este modelo não recebe imagens', raciocinio = true } = {}) {
  const turnos = (Array.isArray(history) ? history : []).filter(ehObjeto);
  let ultima = -1;
  turnos.forEach((t, i) => { if (ehPergunta(t)) ultima = i; });
  const itens = [];
  const abertas = []; // chamadas ainda sem resultado: { call_id, name, em }
  const assinaturas = new Map();
  let n = 0;
  turnos.forEach((turno, i) => {
    const partes = partesDe(turno);
    if (turno.role === 'model') {
      let fase = '';
      let texto = '';
      const soltar = () => { if (texto.trim()) itens.push({ type: 'message', role: 'assistant', content: texto, ...(fase ? { phase: fase } : {}) }); texto = ''; fase = ''; };
      for (const p of partes) {
        const minha = id && Object.prototype.hasOwnProperty.call(p, id) && ehObjeto(p[id]) ? p[id] : null;
        if (minha) {
          if (ehObjeto(minha.item)) { soltar(); if (raciocinio && i > ultima) itens.push(minha.item); }
          if (minha.fase === 'commentary' || minha.fase === 'final_answer') { soltar(); fase = minha.fase; }
          if (typeof minha.chamada === 'string' && typeof minha.assinatura === 'string') assinaturas.set(minha.chamada, minha.assinatura);
          continue;
        }
        if (typeof p.text === 'string' && !p.thought) { texto += p.text; continue; }
        if (p.functionCall) {
          soltar();
          const call = p.functionCall;
          const callId = typeof call.id === 'string' && call.id ? call.id : `call_${++n}`;
          const item = { type: 'function_call', call_id: callId, name: comoTexto(call.name), arguments: JSON.stringify(ehObjeto(call.args) ? call.args : {}) };
          if (assinaturas.has(callId)) item.thought_signature = assinaturas.get(callId);
          itens.push(item);
          abertas.push(item);
        }
      }
      soltar();
      return;
    }
    const conteudo = [];
    let semVer = 0;
    for (const p of partes) {
      if (p.functionResponse) {
        const r = p.functionResponse;
        let k = r.id ? abertas.findIndex((a) => a.call_id === r.id) : -1;
        if (k < 0) k = abertas.findIndex((a) => a.name === r.name);
        if (k < 0) continue;
        const [aberta] = abertas.splice(k, 1);
        itens.push({ type: 'function_call_output', call_id: aberta.call_id, output: resultadoComoTexto(r.response) });
      } else if (typeof p.text === 'string' && p.text) conteudo.push({ type: 'input_text', text: p.text });
      else if (p.inlineData && p.inlineData.data) {
        if (imagens && /^image\//.test(comoTexto(p.inlineData.mimeType))) conteudo.push({ type: 'input_image', image_url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}`, detail: 'auto' });
        else semVer++;
      }
    }
    if (semVer) conteudo.push({ type: 'input_text', text: `[${semVer} arquivo(s) omitido(s): ${avisoImagem}]` });
    if (!conteudo.length) return;
    // uma mensagem da pessoa com chamadas abertas (a conversa foi parada no meio): cada uma leva o seu resultado antes
    fecharAbertas(itens, abertas);
    itens.push({ type: 'message', role: 'user', content: conteudo });
  });
  fecharAbertas(itens, abertas);
  return itens;
}
function fecharAbertas(itens, abertas) {
  while (abertas.length) { const a = abertas.shift(); itens.push({ type: 'function_call_output', call_id: a.call_id, output: RESULTADO_FALTANDO }); }
}

/** Os itens que cabem em `maxChars`, cortando o começo numa mensagem da pessoa (nunca no meio de uma ferramenta). */
function cortarItens(itens, maxChars) {
  const tamanho = (x) => JSON.stringify(x).length;
  let total = 0;
  const tamanhos = itens.map(tamanho);
  for (const t of tamanhos) total += t;
  if (total <= maxChars) return itens;
  const comecos = itens.map((x, i) => (x.role === 'user' ? i : -1)).filter((i) => i > 0);
  for (const i of comecos) {
    let resto = 0;
    for (let k = i; k < itens.length; k++) resto += tamanhos[k];
    if (resto <= maxChars || i === comecos[comecos.length - 1]) {
      return [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: '[...a parte antiga da conversa foi omitida para caber no contexto do modelo...]' }] }, ...itens.slice(i)];
    }
  }
  return itens;
}

// eslint-disable-next-line no-control-regex -- o título vem de um site: sem controles nem invisíveis
const INVISIVEIS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const fonteDe = (x) => {
  const url = comoTexto(x && x.url);
  if (!/^https?:\/\/[^\s<>"'`]{3,2000}$/i.test(url)) return null;
  return { ...(Number.isInteger(x.id) && x.id >= 0 && x.id < 10000 ? { numero: x.id } : {}), url, titulo: comoTexto(x.title).replace(INVISIVEIS, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) };
};

/**
 * O leitor do Responses. `estado.partes` guarda, na ordem: { texto, fase }, { raciocinio: item }, { chamada: { id, name,
 * args, cortada, assinatura } }. `estado.fim` é '' enquanto a API não disse que acabou: sem isso, a conexão caiu.
 */
function criarLeitorResponses({ aoTexto } = {}) {
  const estado = { texto: '', partes: [], uso: null, modelo: '', fim: '', motivo: '', erro: null, fontes: [] };
  let aberta = null; // a parte de texto em andamento
  let itemAberto = '';
  const comTexto = new Set(); // as mensagens cujo texto já veio aos pedaços
  const vistas = new Set();
  const somarFonte = (x) => { const f = fonteDe(x); if (f && !vistas.has(f.url) && estado.fontes.length < MAX_FONTES) { vistas.add(f.url); estado.fontes.push(f); } };
  const escrever = (t, item) => {
    if (!t) return;
    let pedaco = t;
    if (!aberta || (item && itemAberto && item !== itemAberto)) {
      // outra mensagem na mesma resposta (o comentário e, depois, a resposta final): separadas por uma linha em branco
      if (estado.texto && !/\n\s*$/.test(estado.texto)) { pedaco = `\n\n${t}`; }
      aberta = { texto: '', fase: '' };
      estado.partes.push(aberta);
    }
    if (item) { itemAberto = item; comTexto.add(item); }
    aberta.texto += pedaco;
    estado.texto += pedaco;
    if (aoTexto) aoTexto(pedaco);
  };
  const doItem = (item) => {
    if (item.type === 'message') {
      const conteudo = Array.isArray(item.content) ? item.content.filter(ehObjeto) : [];
      // sem os pedaços (uma resposta inteira de uma vez): o texto vem do item
      const jaVeio = comTexto.has(item.id) || (aberta && !itemAberto);
      if (!jaVeio) for (const c of conteudo) escrever(comoTexto(c.text) || comoTexto(c.refusal), comoTexto(item.id));
      for (const c of conteudo) for (const a of Array.isArray(c.annotations) ? c.annotations.slice(0, 200) : []) somarFonte(a);
      if (aberta && (item.phase === 'commentary' || item.phase === 'final_answer')) aberta.fase = item.phase;
      aberta = null;
      itemAberto = '';
      return;
    }
    aberta = null;
    itemAberto = '';
    if (item.type === 'reasoning') {
      if (typeof item.encrypted_content !== 'string' || !item.encrypted_content) return; // sem o cifrado, a API não aceita de volta
      const limpo = { type: 'reasoning', summary: Array.isArray(item.summary) ? item.summary : [], encrypted_content: item.encrypted_content };
      if (typeof item.id === 'string') limpo.id = item.id;
      if (JSON.stringify(limpo).length <= MAX_ITEM) estado.partes.push({ raciocinio: limpo });
    } else if (item.type === 'function_call' && comoTexto(item.name)) {
      estado.partes.push({ chamada: {
        id: comoTexto(item.call_id) || comoTexto(item.id), name: item.name, args: comoTexto(item.arguments),
        cortada: item.status === 'incomplete', ...(typeof item.thought_signature === 'string' ? { assinatura: item.thought_signature } : {}),
      } });
    } else if (item.type === 'search_results' && Array.isArray(item.results)) item.results.slice(0, 50).forEach(somarFonte);
  };
  const terminar = (r, fim) => {
    estado.fim = fim;
    if (!ehObjeto(r)) return;
    // um servidor que só manda o resultado no fim: os itens vêm todos aqui
    if (!estado.partes.length && Array.isArray(r.output)) for (const item of r.output) if (ehObjeto(item)) doItem(item);
    if (ehObjeto(r.usage)) estado.uso = r.usage;
    if (typeof r.model === 'string' && r.model) estado.modelo = r.model.slice(0, 128);
    if (ehObjeto(r.incomplete_details)) estado.motivo = comoTexto(r.incomplete_details.reason).slice(0, 60);
    if (ehObjeto(r.error)) estado.erro = { codigo: comoTexto(r.error.code), mensagem: comoTexto(r.error.message) };
  };
  const tratar = (ev) => {
    switch (ev.type) {
      case 'response.created': case 'response.in_progress':
        if (ehObjeto(ev.response) && typeof ev.response.model === 'string') estado.modelo = ev.response.model.slice(0, 128);
        break;
      case 'response.output_text.delta': case 'response.refusal.delta': escrever(comoTexto(ev.delta), comoTexto(ev.item_id)); break;
      case 'response.output_item.done': if (ehObjeto(ev.item)) doItem(ev.item); break;
      case 'response.reasoning.search_results': if (Array.isArray(ev.results)) ev.results.slice(0, 50).forEach(somarFonte); break;
      case 'response.completed': terminar(ev.response, 'completed'); return false;
      case 'response.incomplete': terminar(ev.response, 'incomplete'); return false;
      case 'response.failed': terminar(ev.response, 'failed'); return false;
      case 'error': {
        const e = ehObjeto(ev.error) ? ev.error : ev;
        estado.fim = 'failed';
        estado.erro = { codigo: comoTexto(e.code), mensagem: comoTexto(e.message) };
        return false;
      }
      default:
    }
    return true;
  };
  /** Uma resposta inteira (sem fluxo) pelo mesmo caminho. */
  const inteira = (r) => {
    if (ehObjeto(r)) terminar(r, r.status === 'incomplete' || r.status === 'failed' ? r.status : 'completed');
  };
  return { tratar, inteira, estado };
}

/** O uso do Responses nos nomes que o resto do código lê (src/usage.js). */
function usoDoResponses(uso) {
  const u = ehObjeto(uso) ? uso : {};
  const entrada = inteiro(u.input_tokens);
  const saida = inteiro(u.output_tokens);
  return {
    promptTokenCount: entrada, candidatesTokenCount: saida, totalTokenCount: inteiro(u.total_tokens) || entrada + saida,
    cachedContentTokenCount: inteiro(ehObjeto(u.input_tokens_details) && u.input_tokens_details.cached_tokens),
    thoughtsTokenCount: inteiro(ehObjeto(u.output_tokens_details) && u.output_tokens_details.reasoning_tokens),
  };
}
/** O mesmo para o /chat/completions. */
function usoDoChat(uso) {
  const u = ehObjeto(uso) ? uso : {};
  const entrada = inteiro(u.prompt_tokens);
  const saida = inteiro(u.completion_tokens);
  return {
    promptTokenCount: entrada, candidatesTokenCount: saida, totalTokenCount: inteiro(u.total_tokens) || entrada + saida,
    cachedContentTokenCount: inteiro(ehObjeto(u.prompt_tokens_details) && u.prompt_tokens_details.cached_tokens) || inteiro(u.prompt_cache_hit_tokens),
    thoughtsTokenCount: inteiro(ehObjeto(u.completion_tokens_details) && u.completion_tokens_details.reasoning_tokens),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// O esforço de raciocínio
// ---------------------------------------------------------------------------------------------------------------------

const NIVEIS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);

/** O maior esforço que vale pedir a este modelo ('' = ele não tem esse campo). Um palpite errado vira um ajuste. */
function maiorEsforco(ia, modelo) {
  if (!ia || !ia.esforco) return '';
  const m = comoTexto(modelo).toLowerCase().replace(/^ft:/, '');
  if (ia.id === 'gpt') {
    if (/^(?:gpt-[34]|chatgpt)/.test(m) || /chat/.test(m)) return ''; // os sem raciocínio e os do ChatGPT
    const v = /^gpt-(\d{1,2})(?:\.(\d{1,2}))?/.exec(m);
    if (v && (Number(v[1]) > 5 || (Number(v[1]) === 5 && Number(v[2] || 0) >= 2))) return 'xhigh';
    return 'high';
  }
  if (ia.id === 'xai') {
    if (/non-reasoning/.test(m)) return '';
    const v = /^grok-(\d{1,2})(?:\.(\d{1,2}))?/.exec(m);
    const n = v ? Number(v[1]) * 100 + Number(v[2] || 0) : 0;
    return n >= 406 && n !== 420 ? 'xhigh' : n >= 403 && n !== 420 ? 'high' : '';
  }
  return ia.esforcoMaximo || 'high';
}
/**
 * O esforço deste pedido, ou '' (o modelo decide). `modo`: o pensamento da pessoa ('alto' é o Ultra); `nivel`: o que o
 * pedido precisa (resposta-nucleo.js); `passo`: quantas rodadas de ferramenta já houve nesta pergunta.
 */
function esforcoDe(ia, modelo, { modo = 'auto', nivel = '', passo = 0 } = {}) {
  const maximo = maiorEsforco(ia, modelo);
  if (!maximo) return '';
  if (modo === 'alto') return maximo;
  if (modo === 'baixo') return 'low';
  if (modo === 'economico') return passo > 0 ? 'low' : '';
  return nivel === 'simples' && !(passo > 0) ? 'low' : '';
}
/** O esforço que este modelo aceita no lugar do pedido, pelo que a empresa já recusou (`ajustar`). */
function esforcoAceito(esforco, p) {
  if (p.semEsforco) return '';
  const troca = p.trocaDeEsforco || {};
  let e = esforco;
  for (let i = 0; i < NIVEIS.length && e && Object.prototype.hasOwnProperty.call(troca, e); i++) e = troca[e];
  return e;
}
/** O campo do esforço no corpo do pedido, do jeito de cada empresa. */
function campoDoEsforco(ia, esforco) {
  if (!esforco || !ia || !ia.esforco) return {};
  if (ia.formato === 'responses' || ia.esforco === 'reasoning') return { reasoning: { effort: esforco } };
  if (ia.esforco === 'thinking') return { thinking: { type: 'enabled' }, reasoning_effort: esforco };
  return { reasoning_effort: esforco };
}

// ---------------------------------------------------------------------------------------------------------------------
// Qualquer modelo: o que mudar quando a empresa recusa o pedido
// ---------------------------------------------------------------------------------------------------------------------

const NEGA = /(?:not|n't|no longer|never)\s+(?:be\s+|currently\s+|yet\s+)?(?:support|allow|enabl|permit|availab|accept|compatib|recogni)|cannot|can't|unsupported|unknown|unrecogni[sz]ed|unexpected|not a multimodal|extra (?:inputs|fields)|invalid|no endpoints|does not exist|must (?:not|be)|only supports?|is disabled/i;

/**
 * O ajuste para uma recusa (400, 404 ou 422), ou null. `erro`: { status, mensagem }; `p`: o que ESTE pedido leva:
 * { ferramentas, imagens, esforco, cifrado, fluxo, opcoesDeStream, temperatura, sistema, raciocinio, maxTokens,
 * campoMaxTokens, formato }. O tipo do ajuste é o que `ajustar` entende.
 */
function ajusteDoPedido(erro, p) {
  const s = Number(erro && erro.status) || 0;
  if (![400, 404, 422].includes(s)) return null;
  const m = comoTexto(erro.mensagem).slice(0, 2000);
  if (!m) return null;
  const nega = NEGA.test(m);
  // o endereço errado para este modelo: a OpenAI diz qual é o certo
  if (p.formato === 'openai' && p.temResponses && /v1\/responses|responses api/i.test(m)) return { tipo: 'formato', valor: 'responses' };
  if (p.formato === 'responses' && p.temChat && (/v1\/chat\/completions|chat completions/i.test(m) || (/responses api/i.test(m) && nega))) return { tipo: 'formato', valor: 'openai' };
  if (p.campoMaxTokens === 'max_tokens' && /max_completion_tokens/i.test(m) && /max_tokens/i.test(m) && nega) return { tipo: 'campoMaxTokens', valor: 'max_completion_tokens' };
  if (p.campoMaxTokens === 'max_completion_tokens' && nega && /max_completion_tokens/i.test(m) && !/\d{3}/.test(m)) return { tipo: 'campoMaxTokens', valor: 'max_tokens' };
  if (p.maxTokens > 1024 && /max_(?:completion_|output_)?tokens|completion tokens|output tokens/i.test(m)) {
    // o limite de verdade costuma vir na frase ("at most 16384 completion tokens"); sem ele, um quarto
    const numeros = (m.match(/\d[\d,._]{2,}/g) || []).map((x) => Number(x.replace(/[,._]/g, ''))).filter((x) => x >= 256 && x < p.maxTokens);
    return { tipo: 'maxTokens', valor: numeros.length ? Math.max(...numeros) : Math.max(1024, Math.floor(p.maxTokens / 4)) };
  }
  // o raciocínio de volta: uma empresa o cobra ("must be passed back"), outra não conhece o campo
  const cobra = /must|required|missing|passed back/i.test(m);
  if (p.faltaRaciocinio && cobra && /reasoning_content/i.test(m)) return { tipo: 'preencherRaciocinio' };
  if (p.raciocinio && (/reasoning_content/i.test(m) ? !cobra || nega : /reasoning/i.test(m) && !p.esforco)) return { tipo: 'semRaciocinio' };
  if (p.cifrado && /encrypted/i.test(m)) return { tipo: 'semCifrado' };
  if (p.opcoesDeStream && /stream_options/i.test(m)) return { tipo: 'semOpcoesDeStream' };
  if (p.esforco && /reasoning|effort|thinking/i.test(m)) {
    const citado = (n) => new RegExp(`(?:^|[^a-z])${n}(?:$|[^a-z])`, 'i').test(m);
    // a frase nem fala do valor: o campo inteiro não serve para este modelo
    if (!citado(p.esforco)) return { tipo: 'semEsforco' };
    const quer = NIVEIS.indexOf(p.esforco);
    const aceitos = NIVEIS.filter((n) => n !== p.esforco && n !== 'none' && new RegExp(`['"\`]${n}['"\`]`).test(m));
    // pediu muito: o maior que ele aceita (do "high" para cima; sem a lista na frase, o "high"); pediu pouco: o mais perto
    const valor = quer >= 4 ? aceitos.filter((n) => NIVEIS.indexOf(n) < quer && NIVEIS.indexOf(n) >= 4).pop() || (quer > 4 && !aceitos.length ? 'high' : '')
      : aceitos.find((n) => NIVEIS.indexOf(n) > quer) || aceitos[0] || '';
    return { tipo: 'esforco', de: p.esforco, valor };
  }
  if (p.temperatura && /temperature/i.test(m)) return { tipo: 'semTemperatura' };
  if (p.fluxo && /\bstream(?:ing|ed)?\b/i.test(m) && (nega || /verified/i.test(m))) return { tipo: 'semFluxo' };
  if (p.ferramentas && /\btools?\b|tool[ _-]?(?:use|call|choice)|function[ _-]?call|functions? (?:is|are)/i.test(m) && nega) return { tipo: 'semFerramentas' };
  if (p.imagens && /image|vision|multimodal|visual|input_modalit/i.test(m) && nega) return { tipo: 'semImagens' };
  if (p.sistema && /(?:system|developer)[ _-]?(?:role|message|prompt|instruction)|role[^.]{0,40}(?:system|developer)|instructions/i.test(m) && nega) return { tipo: 'sistemaNaPergunta' };
  // um modelo pequeno: as ferramentas do agente sozinhas já passam do contexto dele
  if (p.ferramentas && /context|too long|too many tokens|maximum.{0,40}tokens|reduce the length/i.test(m)) return { tipo: 'semFerramentas', porTamanho: true };
  return null;
}

/** O pedido com o ajuste aplicado (um objeto novo). */
function ajustar(p, ajuste) {
  switch (ajuste.tipo) {
    case 'formato': return { ...p, formato: ajuste.valor };
    case 'campoMaxTokens': return { ...p, campoMaxTokens: ajuste.valor };
    case 'maxTokens': return { ...p, maxTokens: ajuste.valor };
    case 'preencherRaciocinio': return { ...p, preencherRaciocinio: true };
    case 'semRaciocinio': return { ...p, devolverRaciocinio: false };
    case 'semCifrado': return { ...p, cifrado: false };
    case 'semOpcoesDeStream': return { ...p, opcoesDeStream: false };
    case 'esforco': return { ...p, trocaDeEsforco: { ...(p.trocaDeEsforco || {}), [ajuste.de]: ajuste.valor } };
    case 'semEsforco': return { ...p, semEsforco: true };
    case 'semTemperatura': return { ...p, semTemperatura: true };
    case 'semFluxo': return { ...p, fluxo: false };
    case 'semFerramentas': return { ...p, semFerramentas: true };
    case 'semImagens': return { ...p, semImagens: true };
    case 'sistemaNaPergunta': return { ...p, sistemaNaPergunta: true };
    default: return p;
  }
}
/** O aviso para a pessoa, só do que muda o que ela recebe ('' = um detalhe do formato, que não interessa). */
function avisoDoAjuste(ajuste, nome) {
  if (ajuste.tipo === 'semFerramentas') {
    return ajuste.porTamanho
      ? `O ${nome} aceita pouco texto por vez: ele responde aqui só conversando, sem as ferramentas (arquivos, comandos, internet).`
      : `O ${nome} não usa ferramentas: ele responde aqui só conversando, sem mexer em arquivos nem na internet.`;
  }
  if (ajuste.tipo === 'semImagens') return `O ${nome} não vê imagens: a foto não foi para ele.`;
  return '';
}

/**
 * A conversa sem as ferramentas, para um modelo que não as aceita: a chamada e o resultado viram texto (a pessoa pode ter
 * trocado de modelo no meio de uma conversa que usou ferramentas). Vale para as mensagens do chat e os itens do Responses.
 */
function semFerramentasNaConversa(lista) {
  const nomes = new Map();
  const saida = [];
  const somar = (role, texto) => {
    const antes = saida[saida.length - 1];
    if (antes && antes.role === role && typeof antes.content === 'string') antes.content += `\n\n${texto}`;
    else saida.push({ ...(lista.some((x) => x.type === 'message') ? { type: 'message' } : {}), role, content: texto });
  };
  for (const m of lista) {
    if (m.type === 'reasoning') continue;
    if (m.type === 'function_call') { nomes.set(m.call_id, m.name); somar('assistant', `[usei a ferramenta ${m.name}]`); continue; }
    if (m.type === 'function_call_output') { somar('user', `[resultado da ferramenta ${nomes.get(m.call_id) || ''}]\n${m.output}`); continue; }
    if (m.role === 'tool') { somar('user', `[resultado da ferramenta ${nomes.get(m.tool_call_id) || ''}]\n${m.content}`); continue; }
    if (Array.isArray(m.tool_calls)) {
      for (const c of m.tool_calls) nomes.set(c.id, c.function.name);
      somar('assistant', [comoTexto(m.content), ...m.tool_calls.map((c) => `[usei a ferramenta ${c.function.name}]`)].filter(Boolean).join('\n'));
      continue;
    }
    saida.push({ ...m });
  }
  return saida;
}

/** Com as instruções dentro da primeira pergunta (o modelo que não aceita a mensagem de sistema). */
function comSistemaNaPergunta(mensagens) {
  if (!mensagens.length || mensagens[0].role !== 'system') return mensagens;
  const [sistema, ...resto] = mensagens;
  const i = resto.findIndex((m) => m.role === 'user');
  const texto = `Instruções para esta conversa:\n${sistema.content}\n\n---\n\n`;
  if (i < 0) return [{ role: 'user', content: texto }, ...resto];
  const m = resto[i];
  const novo = typeof m.content === 'string' ? { ...m, content: texto + m.content } : { ...m, content: [{ type: 'text', text: texto }, ...m.content] };
  return [...resto.slice(0, i), novo, ...resto.slice(i + 1)];
}

// ---------------------------------------------------------------------------------------------------------------------
// O pedido inteiro
// ---------------------------------------------------------------------------------------------------------------------

// --- o raciocínio do DeepSeek no meio das ferramentas ---------------------------------------------------------------
// No modo que pensa, o DeepSeek pede de volta o raciocínio ("reasoning_content"): até o V3, só o das respostas da pergunta
// EM ANDAMENTO, entre uma ferramenta e outra; do V4 em diante (v0.107.0), o de todas as rodadas com ferramentas. Ele fica
// no histórico numa parte `{ deepseek: { raciocinio } }`, que só este formato lê (o Gemini e os outros ignoram).

const geraMensagem = (turno) => (turno.parts || []).some((p) => p && (p.functionCall || (typeof p.text === 'string' && p.text)));

/**
 * Põe o raciocínio guardado de volta nas mensagens do modelo: o da pergunta em andamento ou, com `todas`, o da conversa
 * inteira. `preencher`: uma mensagem sem raciocínio guardado (de outro modelo, de antes) leva um espaço, o mínimo que a
 * API aceita no lugar dele.
 */
function comRaciocinio(mensagens, history, id, { todas = false, preencher = false } = {}) {
  const turnos = Array.isArray(history) ? history : [];
  let ultimaPergunta = -1;
  turnos.forEach((t, i) => { if (ehPergunta(t)) ultimaPergunta = i; });
  const doModelo = [];
  turnos.forEach((t, i) => {
    if (!t || t.role !== 'model' || !geraMensagem(t)) return;
    const parte = (t.parts || []).find((p) => p && p[id] && typeof p[id].raciocinio === 'string');
    doModelo.push((todas || i > ultimaPergunta) && parte ? parte[id].raciocinio : null);
  });
  let k = 0;
  return mensagens.map((m) => {
    if (m.role !== 'assistant') return m;
    const r = doModelo[k++] || (preencher ? ' ' : '');
    return r ? { ...m, reasoning_content: r } : m;
  });
}

const temImagem = (history) => (Array.isArray(history) ? history : []).some((t) => ((t && t.parts) || []).some((x) => x && x.inlineData));

/** O corpo do pedido no formato de `p`, e o que ele leva (para saber o que ajustar se a empresa recusar). */
function montarPedido({ systemInstruction, history }, p, declaracoes) {
  const ferramentas = p.semFerramentas ? [] : declaracoes;
  const imagens = p.imagens !== false && !p.semImagens;
  const sistema = systemInstruction || '';
  const esforco = esforcoAceito(esforcoDe(p.ia, p.modelo, p.pensar), p);
  // Só poda se a conversa passar do contexto do modelo (com folga para a resposta).
  const maxTokens = Math.min(p.maxTokens, Math.max(1024, Math.floor(p.ctxTokens / 2)));
  const orcamentoChars = Math.max(20000, (p.ctxTokens - maxTokens - estimarTokens(JSON.stringify(ferramentas)) - 512) * CHARS_POR_TOKEN);
  const leva = {
    formato: p.formato, temResponses: Boolean(p.urls.responses), temChat: Boolean(p.urls.openai), maxTokens, campoMaxTokens: p.campoMaxTokens || 'max_tokens',
    ferramentas: ferramentas.length > 0, imagens: imagens && temImagem(history), esforco, fluxo: p.fluxo !== false, sistema: Boolean(sistema) && !p.sistemaNaPergunta,
  };
  if (p.formato === 'responses') {
    leva.campoMaxTokens = 'max_output_tokens';
    let itens = itensDoHistorico(history, { id: p.ia ? p.ia.id : '', imagens, avisoImagem: p.avisoImagem, raciocinio: p.cifrado !== false });
    itens = cortarItens(p.semFerramentas ? semFerramentasNaConversa(itens) : itens, Math.max(20000, orcamentoChars - sistema.length));
    if (sistema && p.sistemaNaPergunta) itens = [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: `Instruções para esta conversa:\n${sistema}` }] }, ...itens];
    const daCasa = (p.ia && p.ia.ferramentasDaCasa) || [];
    const todas = [...daCasa, ...ferramentasDoResponses(ferramentas)];
    leva.cifrado = Boolean(p.ia && p.ia.cifrado) && p.cifrado !== false && maiorEsforco(p.ia, p.modelo) !== '';
    const body = { model: p.modelo, input: itens, max_output_tokens: maxTokens, store: false };
    if (sistema && !p.sistemaNaPergunta) body.instructions = sistema;
    if (leva.fluxo) body.stream = true;
    if (todas.length) body.tools = todas;
    // o raciocínio cifrado volta entre uma ferramenta e outra (nada fica guardado na empresa: store false)
    if (leva.cifrado) body.include = ['reasoning.encrypted_content'];
    return { url: p.urls.responses, body: { ...body, ...campoDoEsforco({ ...p.ia, formato: 'responses' }, esforco) }, leva };
  }
  const base = mensagensDoHistorico(history, sistema, { imagens, avisoImagem: p.avisoImagem });
  const devolver = Boolean(p.ia && p.devolverRaciocinio);
  const comPensar = devolver ? comRaciocinio(base, history, p.ia.id, { todas: p.ia.raciocinioDeTodas === true, preencher: p.preencherRaciocinio === true }) : base;
  let mensagens = ajustarAoContexto(p.semFerramentas ? semFerramentasNaConversa(comPensar) : comPensar, orcamentoChars);
  if (p.sistemaNaPergunta) mensagens = comSistemaNaPergunta(mensagens);
  leva.raciocinio = mensagens.some((m) => m.reasoning_content);
  leva.faltaRaciocinio = devolver && p.ia.raciocinioDeTodas === true && !p.preencherRaciocinio;
  const body = { model: p.modelo, messages: mensagens, [leva.campoMaxTokens]: maxTokens };
  if (leva.fluxo) body.stream = true;
  leva.opcoesDeStream = leva.fluxo && p.opcoesDeStream !== false;
  if (leva.opcoesDeStream) body.stream_options = { include_usage: true };
  leva.temperatura = Number.isFinite(p.temperatura) && !p.semTemperatura;
  if (leva.temperatura) body.temperature = p.temperatura;
  if (ferramentas.length) body.tools = ferramentas;
  return { url: p.urls.openai, body: { ...body, ...campoDoEsforco(p.ia ? { ...p.ia, formato: 'openai' } : null, esforco) }, leva };
}

module.exports = {
  normalizarSchema, converterTools, mensagensDoHistorico, estimarTokens, tamMsg, ajustarAoContexto, comRaciocinio, montarPedido,
  ehPergunta, lerSse, criarLeitorChat, criarLeitorResponses, ferramentasDoResponses, itensDoHistorico, cortarItens, usoDoResponses, usoDoChat,
  maiorEsforco, esforcoDe, esforcoAceito, campoDoEsforco, ajusteDoPedido, ajustar, avisoDoAjuste, comSistemaNaPergunta, semFerramentasNaConversa, NIVEIS, RESULTADO_FALTANDO, MAX_STREAM,
};
