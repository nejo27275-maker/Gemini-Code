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
const { normalizarSchema } = require('./llamacpp');
const { MARCA: MARCA_ARGS } = require('./argumentos');
const { limpar, semChaves } = require('../site/publico/gemini-erros-nucleo');
const { comConexao } = require('../conexao');

const ENDERECO = 'https://api.anthropic.com/v1/messages';
const VERSAO_API = '2026-10-21';
const BETA_RESERVA = 'server-side-fallback-2026-07-01';
const BETA_VINCULO = 'thinking-binding-controls-2026-08-01';
const MODELO_PADRAO = 'claude-opus-5-5';
const PARTE = 'claude'; // a chave das partes que só o Claude entende (raciocínio, troca de modelo)
const MAX_STREAM = 64 * 1024 * 1024;
const MAX_LINHA = 16 * 1024 * 1024;
const MAX_ERRO = 64 * 1024;
const MAX_TOKENS_PADRAO = 64000;
const PRAZO_PADRAO_MS = 300000;
const MAX_SOBRECARGA = 2; // 500, 504 e 529: a API disse que não fez; tenta de novo até duas vezes
const ESPERA_BASE_MS = 2000;
const TIPOS_DE_IMAGEM = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const ID_OK = /^[A-Za-z0-9_-]{1,128}$/;
const RESULTADO_FALTANDO = 'Não executada: a conversa seguiu sem o resultado desta ferramenta.';

const daTabela = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const comoTexto = (t) => (typeof t === 'string' ? t : '');

// --- o que cada modelo aceita (a documentação oficial; um modelo novo que não esteja aqui vai sem esses campos) -----

const ESFORCOS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const SEM_XHIGH = Object.freeze(['low', 'medium', 'high', 'max']);
const CAPACIDADES = (() => {
  const t = Object.create(null);
  // pensamento 'omitir': o raciocínio é sempre adaptativo (não se manda nada); 'adaptativo': precisa pedir
  const cap = (pensamento, esforcos, reserva, vinculo) => Object.freeze({ pensamento, esforcos, reserva, vinculo });
  for (const m of ['claude-fable-5-2', 'claude-mythos-5-2', 'claude-fable-5-1', 'claude-mythos-5-1']) t[m] = cap('omitir', ESFORCOS, true, true);
  for (const m of ['claude-fable-5', 'claude-mythos-5']) t[m] = cap('omitir', ESFORCOS, false, false);
  t['claude-opus-5-5'] = cap('omitir', ESFORCOS, true, true);
  t['claude-opus-5'] = cap('omitir', ESFORCOS, true, false);
  t['claude-sonnet-5-5'] = cap('omitir', ESFORCOS, true, true);
  t['claude-sonnet-5'] = cap('omitir', ESFORCOS, false, false);
  t['claude-haiku-5-5'] = cap('omitir', ESFORCOS, false, true);
  for (const m of ['claude-opus-4-8', 'claude-opus-4-7']) t[m] = cap('adaptativo', ESFORCOS, false, false);
  for (const m of ['claude-opus-4-6', 'claude-sonnet-4-6']) t[m] = cap('adaptativo', SEM_XHIGH, false, false);
  return Object.freeze(t);
})();
const SEM_CAPACIDADE = Object.freeze({ pensamento: null, esforcos: Object.freeze([]), reserva: false, vinculo: false });

function semData(modelo) { return comoTexto(modelo).replace(/-\d{8}$/, ''); }
function capacidades(modelo) {
  const base = semData(modelo);
  return daTabela(CAPACIDADES, base) ? CAPACIDADES[base] : SEM_CAPACIDADE;
}

/**
 * O esforço (output_config.effort) para o modo de pensamento da pessoa. Fica o MESMO durante a execução inteira:
 * trocar o esforço no meio da conversa joga fora o cache das mensagens. "auto" é "high": o mínimo que a Anthropic
 * recomenda para trabalho que exige raciocínio (o padrão do Opus 5.5 é "medium").
 */
function esforcoPara(modelo, modo) {
  const c = capacidades(modelo);
  if (!c.esforcos.length) return null;
  if (modo === 'alto') return c.esforcos.includes('xhigh') ? 'xhigh' : 'max';
  if (modo === 'baixo') return 'low';
  if (modo === 'economico') return 'medium';
  return 'high';
}

// o que a API recusou neste processo (não pede de novo: cada recusa custaria um pedido)
const recusados = { reserva: false, vinculo: false, cache: false, esforco: new Set(), maxTokens: new Map() };
const avisados = new Set();
function _esquecer() {
  recusados.reserva = false; recusados.vinculo = false; recusados.cache = false;
  recusados.esforco.clear(); recusados.maxTokens.clear(); avisados.clear();
}

// --- ferramentas ---------------------------------------------------------------------------------------------------

function converterFerramentas(tools) {
  const vistos = new Set();
  const lista = [];
  for (const t of Array.isArray(tools) ? tools : []) {
    if (!t || typeof t.name !== 'string' || !t.name || vistos.has(t.name)) continue;
    vistos.add(t.name);
    let schema = normalizarSchema(t.parameters);
    if (!ehObjeto(schema) || schema.type !== 'object') schema = { type: 'object', properties: {} };
    lista.push({ name: t.name, description: comoTexto(t.description), input_schema: schema, eager_input_streaming: true });
  }
  return lista;
}

// --- histórico (formato do agente, igual ao do Gemini) -> mensagens da Anthropic -----------------------------------

function resultadoComoTexto(resposta) {
  const r = resposta && resposta.result !== undefined ? resposta.result : resposta;
  const t = typeof r === 'string' ? r : (() => { try { return JSON.stringify(r); } catch { return ''; } })();
  return t && t.trim() ? t : '(sem saída)';
}

/** Um bloco guardado numa parte `{ claude }`, conferido: só os tipos que a API conhece, só os campos dela. */
function blocoGuardado(b) {
  if (!ehObjeto(b)) return null;
  if (b.type === 'thinking' && typeof b.thinking === 'string' && typeof b.signature === 'string' && b.signature) {
    return { type: 'thinking', thinking: b.thinking, signature: b.signature };
  }
  if (b.type === 'redacted_thinking' && typeof b.data === 'string' && b.data) return { type: 'redacted_thinking', data: b.data };
  if (b.type === 'fallback' && ehObjeto(b.from) && ehObjeto(b.to) && ias.MODELO_OK.test(comoTexto(b.from.model)) && ias.MODELO_OK.test(comoTexto(b.to.model))) {
    return { type: 'fallback', from: { model: b.from.model }, to: { model: b.to.model } };
  }
  return null;
}

const ehRaciocinio = (b) => b.type === 'thinking' || b.type === 'redacted_thinking';

/**
 * Converte o histórico do agente nas mensagens da API, sempre do mesmo jeito (o raciocínio guardado só vale se o
 * começo da conversa voltar igual, byte a byte). Também conserta o que a API recusaria: duas mensagens seguidas do
 * mesmo lado, uma chamada sem resultado, um resultado sem chamada, a conversa começando ou terminando com o modelo.
 */
function converterHistorico(history) {
  const mensagens = [];
  const usados = new Set();
  const trocados = new Map(); // id que não serve (ou repetido) -> id gerado
  let gerados = 0;
  const novoId = () => { let id; do id = `toolu_gc${String(++gerados).padStart(4, '0')}`; while (usados.has(id)); return id; };
  let pendentes = []; // chamadas da última mensagem do modelo ainda sem resultado: { id, nome }

  for (const turno of Array.isArray(history) ? history : []) {
    if (!turno || !Array.isArray(turno.parts)) continue;
    if (turno.role === 'model') {
      const blocos = [];
      pendentes = [];
      for (const p of turno.parts) {
        if (!ehObjeto(p)) continue;
        if (ehObjeto(p[PARTE])) { const b = blocoGuardado(p[PARTE]); if (b) blocos.push(b); continue; }
        if (ehObjeto(p.functionCall)) {
          const c = p.functionCall;
          const nome = comoTexto(c.name);
          if (!nome) continue;
          const original = comoTexto(c.id);
          let id = original && ID_OK.test(original) && !usados.has(original) ? original : '';
          if (!id) { id = novoId(); if (original) trocados.set(original, id); }
          usados.add(id);
          const args = ehObjeto(c.args) && !Object.prototype.hasOwnProperty.call(c.args, MARCA_ARGS) ? c.args : {};
          blocos.push({ type: 'tool_use', id, name: nome, input: args });
          pendentes.push({ id, nome });
          continue;
        }
        if (p.thought === true) continue; // o raciocínio do Gemini não vale para o Claude
        if (typeof p.text === 'string' && p.text.trim()) blocos.push({ type: 'text', text: p.text });
      }
      mensagens.push({ role: 'assistant', content: blocos });
      continue;
    }
    // "user" (e o que vier com outro nome): os resultados das ferramentas primeiro, depois o resto
    const resultados = [];
    const outros = [];
    for (const p of turno.parts) {
      if (!ehObjeto(p)) continue;
      if (ehObjeto(p.functionResponse)) {
        const r = p.functionResponse;
        const nome = comoTexto(r.name);
        const original = comoTexto(r.id);
        let id = '';
        if (original && trocados.has(original)) id = trocados.get(original);
        else if (original && pendentes.some((x) => x.id === original)) id = original;
        else if (!original || !usados.has(original)) {
          const i = pendentes.findIndex((x) => x.nome === nome);
          if (i >= 0) id = pendentes[i].id;
        }
        const i = pendentes.findIndex((x) => x.id === id);
        const texto = resultadoComoTexto(r.response);
        if (id && i >= 0) {
          pendentes.splice(i, 1);
          resultados.push({ type: 'tool_result', tool_use_id: id, content: texto });
        } else {
          // resultado sem a chamada logo antes (a conversa foi podada no meio): vai como texto, para não perder
          outros.push({ type: 'text', text: `[resultado de ${nome || 'uma ferramenta'}]\n${texto}` });
        }
        continue;
      }
      if (ehObjeto(p.inlineData) && typeof p.inlineData.data === 'string' && p.inlineData.data) {
        const tipo = comoTexto(p.inlineData.mimeType).toLowerCase();
        if (TIPOS_DE_IMAGEM.has(tipo)) outros.push({ type: 'image', source: { type: 'base64', media_type: tipo, data: p.inlineData.data } });
        else if (tipo === 'application/pdf') outros.push({ type: 'document', source: { type: 'base64', media_type: tipo, data: p.inlineData.data } });
        else outros.push({ type: 'text', text: '[um arquivo anexado ficou de fora: o Claude recebe imagens (JPEG, PNG, GIF, WebP) e PDF]' });
        continue;
      }
      if (typeof p.text === 'string' && p.text.trim()) outros.push({ type: 'text', text: p.text });
    }
    mensagens.push({ role: 'user', content: [...resultados, ...outros] });
  }
  return arrumar(mensagens);
}

function juntarSeguidas(mensagens) {
  const out = [];
  for (const m of mensagens) {
    if (!m.content.length) continue;
    const ultima = out[out.length - 1];
    if (ultima && ultima.role === m.role) {
      if (m.role === 'assistant') {
        // duas respostas do modelo grudadas nunca existiram assim: o raciocínio delas não vale mais
        ultima.content = [...ultima.content, ...m.content].filter((b) => !ehRaciocinio(b));
      } else {
        const todos = [...ultima.content, ...m.content];
        ultima.content = [...todos.filter((b) => b.type === 'tool_result'), ...todos.filter((b) => b.type !== 'tool_result')];
      }
    } else out.push({ role: m.role, content: [...m.content] });
  }
  return out;
}

function arrumar(entrada) {
  // 1) o limite da troca de modelo: antes do último bloco "fallback", nada de raciocínio nem de chamada
  for (const m of entrada) {
    if (m.role !== 'assistant') continue;
    const ultimo = m.content.map((b) => b.type).lastIndexOf('fallback');
    if (ultimo > 0) m.content = m.content.filter((b, i) => i >= ultimo || !(ehRaciocinio(b) || b.type === 'tool_use'));
    // uma resposta só de raciocínio (sem texto nem chamada) não pode ir sozinha
    if (!m.content.some((b) => b.type === 'text' || b.type === 'tool_use')) m.content = [];
  }
  let msgs = juntarSeguidas(entrada);

  // 2) cada chamada com o seu resultado na mensagem seguinte; resultado sem chamada vira texto
  const out = [];
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    out.push(m);
    if (m.role !== 'assistant') continue;
    const chamadas = m.content.filter((b) => b.type === 'tool_use').map((b) => b.id);
    let seguinte = msgs[i + 1];
    if (!chamadas.length) {
      if (seguinte && seguinte.role === 'user') seguinte.content = semResultadosOrfaos(seguinte.content, new Set());
      continue;
    }
    if (!seguinte || seguinte.role !== 'user') {
      seguinte = { role: 'user', content: [] };
      msgs = [...msgs.slice(0, i + 1), seguinte, ...msgs.slice(i + 1)];
    }
    const ids = new Set(chamadas);
    seguinte.content = semResultadosOrfaos(seguinte.content, ids);
    const respondidos = new Set(seguinte.content.filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id));
    const faltando = chamadas.filter((id) => !respondidos.has(id))
      .map((id) => ({ type: 'tool_result', tool_use_id: id, content: RESULTADO_FALTANDO, is_error: true }));
    if (faltando.length) {
      const res = seguinte.content.filter((b) => b.type === 'tool_result');
      seguinte.content = [...res, ...faltando, ...seguinte.content.filter((b) => b.type !== 'tool_result')];
    }
  }
  // um resultado na primeira mensagem (sem chamada nenhuma antes) também vira texto
  if (out[0] && out[0].role === 'user') out[0].content = semResultadosOrfaos(out[0].content, new Set());
  msgs = juntarSeguidas(out);

  // 3) a conversa começa e termina com a pessoa (a API não aceita começar pelo modelo nem completar uma resposta)
  if (!msgs.length || msgs[0].role !== 'user') msgs.unshift({ role: 'user', content: [{ type: 'text', text: '(continuação de uma conversa anterior)' }] });
  if (msgs[msgs.length - 1].role !== 'user') msgs.push({ role: 'user', content: [{ type: 'text', text: 'Continue.' }] });
  return msgs;
}

function semResultadosOrfaos(conteudo, ids) {
  const res = [];
  const resto = [];
  const vistos = new Set();
  for (const b of conteudo) {
    if (b.type !== 'tool_result') { resto.push(b); continue; }
    if (ids.has(b.tool_use_id) && !vistos.has(b.tool_use_id)) { vistos.add(b.tool_use_id); res.push(b); continue; }
    resto.push({ type: 'text', text: `[resultado de uma ferramenta]\n${typeof b.content === 'string' ? b.content : ''}`.trim() });
  }
  return [...res, ...resto];
}

// --- a resposta em streaming (SSE) ---------------------------------------------------------------------------------

/** Lê a entrada de uma ferramenta com JSON.parse ESTRITO (nunca um conserto que cortaria um arquivo pela metade). */
function lerEntrada(texto, inicial) {
  const t = comoTexto(texto);
  if (!t.trim()) return ehObjeto(inicial) ? inicial : {};
  try {
    const v = JSON.parse(t);
    if (ehObjeto(v)) return v;
  } catch { /* abaixo */ }
  return { [MARCA_ARGS]: t.slice(0, 300) };
}

function criarLeitor({ onText, aoTrocar } = {}) {
  const e = {
    blocos: [], porIndice: new Map(), modelo: '', uso: {}, iteracoes: null, parada: null, detalhes: null, emitiu: false, fim: false,
  };
  const emitir = (t) => { if (t && onText) { e.emitiu = true; onText(t); } };
  function tratar(ev) {
    if (!ehObjeto(ev)) return;
    switch (ev.type) {
      case 'message_start': {
        const m = ehObjeto(ev.message) ? ev.message : {};
        if (ias.MODELO_OK.test(comoTexto(m.model))) e.modelo = m.model;
        if (ehObjeto(m.usage)) e.uso = { ...m.usage };
        return;
      }
      case 'content_block_start': {
        const cb = ehObjeto(ev.content_block) ? ev.content_block : {};
        let b;
        if (cb.type === 'text') { b = { type: 'text', text: comoTexto(cb.text) }; emitir(b.text); }
        else if (cb.type === 'thinking') b = { type: 'thinking', thinking: comoTexto(cb.thinking), signature: comoTexto(cb.signature) };
        else if (cb.type === 'redacted_thinking') b = { type: 'redacted_thinking', data: comoTexto(cb.data) };
        else if (cb.type === 'tool_use') b = { type: 'tool_use', id: comoTexto(cb.id), name: comoTexto(cb.name), entrada: '', inicial: cb.input };
        else if (cb.type === 'fallback') {
          b = blocoGuardado(cb) || { type: 'desconhecido' };
          if (b.type === 'fallback') {
            // a troca de modelo no meio: o que veio antes (raciocínio e chamadas) era do modelo que recusou
            for (const x of e.blocos) if (ehRaciocinio(x) || x.type === 'tool_use') x.descartado = true;
            if (aoTrocar) aoTrocar(b.from.model, b.to.model);
          }
        } else b = { type: 'desconhecido' };
        e.blocos.push(b);
        if (Number.isInteger(ev.index)) e.porIndice.set(ev.index, b);
        return;
      }
      case 'content_block_delta': {
        const b = e.porIndice.get(ev.index);
        const d = ehObjeto(ev.delta) ? ev.delta : {};
        if (!b) return;
        if (d.type === 'text_delta' && b.type === 'text') { const t = comoTexto(d.text); b.text += t; emitir(t); }
        else if (d.type === 'thinking_delta' && b.type === 'thinking') b.thinking += comoTexto(d.thinking);
        else if (d.type === 'signature_delta' && b.type === 'thinking') b.signature = comoTexto(d.signature);
        else if (d.type === 'input_json_delta' && b.type === 'tool_use') b.entrada += comoTexto(d.partial_json);
        return;
      }
      case 'content_block_stop': {
        const b = e.porIndice.get(ev.index);
        if (b) b.fechado = true;
        return;
      }
      case 'message_delta': {
        const d = ehObjeto(ev.delta) ? ev.delta : {};
        if (typeof d.stop_reason === 'string') e.parada = d.stop_reason;
        const det = ehObjeto(d.stop_details) ? d.stop_details : ehObjeto(ev.stop_details) ? ev.stop_details : null;
        if (det) e.detalhes = det;
        if (ehObjeto(ev.usage)) {
          for (const [k, v] of Object.entries(ev.usage)) if (typeof v === 'number' && Number.isFinite(v)) e.uso[k] = v;
          if (Array.isArray(ev.usage.iterations)) e.iteracoes = ev.usage.iterations;
        }
        return;
      }
      case 'message_stop': e.fim = true; return;
      case 'error': {
        const er = ehObjeto(ev.error) ? ev.error : {};
        throw erroDaApi(0, { error: er }, { noMeio: true, emitiu: e.emitiu });
      }
      default:
    }
  }
  return { tratar, estado: e };
}

async function lerSse(res, leitor, reiniciar) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let total = 0;
  const linha = (l) => {
    if (!l.startsWith('data:')) return;
    const dado = l.slice(5).trim();
    if (!dado || dado === '[DONE]') return;
    let ev;
    try { ev = JSON.parse(dado); } catch { return; }
    leitor.tratar(ev);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    reiniciar();
    total += value.byteLength;
    if (total > (testes.maxStream || MAX_STREAM)) {
      try { await reader.cancel(); } catch { /* já fechou */ }
      throw Object.assign(new Error('[claude] a resposta passou de 64 MB e foi cortada.'), { emitiu: leitor.estado.emitiu });
    }
    buf += dec.decode(value, { stream: true });
    const linhas = buf.split(/\r?\n/);
    buf = linhas.pop();
    if (buf.length > (testes.maxLinha || MAX_LINHA)) {
      try { await reader.cancel(); } catch { /* já fechou */ }
      throw Object.assign(new Error('[claude] a resposta veio num formato que não entendi (linha grande demais).'), { emitiu: leitor.estado.emitiu });
    }
    for (const l of linhas) linha(l.trim());
  }
  buf += dec.decode();
  if (buf.trim()) linha(buf.trim());
}

// --- a recusa e os outros fins --------------------------------------------------------------------------------------

const CATEGORIAS = (() => {
  const t = Object.create(null);
  t.cyber = 'segurança digital';
  t.bio = 'biologia';
  t.reasoning_extraction = 'pedido para revelar o raciocínio interno';
  t.frontier_llm = 'desenvolvimento de IA de ponta';
  t.general_harms = 'risco de dano';
  return Object.freeze(t);
})();

function avisoDeRecusa(detalhes) {
  const cat = detalhes && daTabela(CATEGORIAS, detalhes.category) ? ` (assunto: ${CATEGORIAS[detalhes.category]})` : '';
  const recomendado = detalhes && ias.MODELO_OK.test(comoTexto(detalhes.recommended_model)) ? detalhes.recommended_model : '';
  const dica = recomendado
    ? ` O modelo de reserva estava ocupado; dá para tentar direto com outro: gemini-code ia modelo claude ${recomendado}`
    : ' Se for um pedido legítimo, explique melhor o objetivo ou use outra IA (gemini-code ia usar gemini).';
  return `O Claude recusou este pedido pelas regras de segurança da Anthropic${cat}. A parte da resposta que chegou antes foi descartada.${dica}`;
}

const AVISO_CORTADA = 'A resposta foi cortada no limite de tamanho. Peça "continue" para seguir de onde parou.';
const AVISO_CONTEXTO = 'A conversa encheu a memória (o contexto) do modelo. Use /compact ou comece uma conversa nova.';
const CORTADA_ARGS = '(cortada no limite de tamanho da resposta: a ferramenta não rodou; divida o conteúdo em partes menores) ';

/** As partes da resposta (formato do agente) a partir dos blocos lidos. */
function montarPartes(e) {
  const parada = e.parada;
  if (parada === 'refusal') return { partes: [{ text: avisoDeRecusa(e.detalhes) }], aviso: true, recusa: true };
  const vivos = e.blocos.filter((b) => !b.descartado && b.type !== 'desconhecido');
  const cortou = parada === 'max_tokens' || parada === 'model_context_window_exceeded';
  const ultimoBloco = vivos[vivos.length - 1];
  const partes = [];
  for (const b of vivos) {
    if (b.type === 'thinking') { if (b.signature) partes.push({ [PARTE]: { type: 'thinking', thinking: b.thinking, signature: b.signature } }); continue; }
    if (b.type === 'redacted_thinking') { if (b.data) partes.push({ [PARTE]: { type: 'redacted_thinking', data: b.data } }); continue; }
    if (b.type === 'fallback') { partes.push({ [PARTE]: { type: 'fallback', from: b.from, to: b.to } }); continue; }
    if (b.type === 'text') { if (b.text) partes.push({ text: b.text }); continue; }
    if (b.type === 'tool_use') {
      if (!b.name) continue;
      // cortada pelo limite (a última, ou uma que nunca fechou): nunca roda; o modelo lê o porquê
      const cortada = !b.fechado || (cortou && b === ultimoBloco);
      const args = cortada ? { [MARCA_ARGS]: CORTADA_ARGS + comoTexto(b.entrada).slice(0, 200) } : lerEntrada(b.entrada, b.inicial);
      partes.push({ functionCall: { name: b.name, args, ...(b.id && ID_OK.test(b.id) ? { id: b.id } : {}) } });
    }
  }
  const temChamada = partes.some((p) => p.functionCall);
  let aviso = false;
  if (cortou && !temChamada) {
    partes.push({ text: `\n\n${parada === 'max_tokens' ? AVISO_CORTADA : AVISO_CONTEXTO}` });
    aviso = true;
  }
  if (!partes.some((p) => typeof p.text === 'string' || p.functionCall)) partes.push({ text: '' });
  return { partes, aviso, recusa: false };
}

// --- erros ----------------------------------------------------------------------------------------------------------

function mensagemLimpa(texto) {
  const t = semChaves(comoTexto(texto))
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, '[chave]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}/g, '[chave]');
  return limpar(t, 300);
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

/** O ajuste que um 400 pede (cada um uma vez), ou null. */
function ajusteDo400(err, pedido) {
  if (!err || err.status !== 400) return null;
  const m = comoTexto(err.mensagemDaApi);
  const maximo = /max_tokens:\s*\d+\s*>\s*(\d+)/i.exec(m);
  if (maximo && Number(maximo[1]) >= 1024 && Number(maximo[1]) < pedido.max_tokens) return { tipo: 'maxTokens', valor: Number(maximo[1]) };
  if (/signature/i.test(m) && /thinking/i.test(m) && !pedido.semRaciocinio) return { tipo: 'semRaciocinio' };
  if (pedido.reserva && /fallback/i.test(m)) return { tipo: 'reserva' };
  if (pedido.vinculo && /block_binding|thinking-binding|prefix_mismatch/i.test(m)) return { tipo: 'vinculo' };
  if ((pedido.reserva || pedido.vinculo) && /anthropic-beta/i.test(m)) return { tipo: 'betas' };
  if (pedido.esforco && /effort|output_config/i.test(m)) return { tipo: 'esforco' };
  if (pedido.cache && /cache_control/i.test(m)) return { tipo: 'cache' };
  return null;
}

// --- o pedido -------------------------------------------------------------------------------------------------------

const testes = { endereco: null, fetchFn: null, esperar: null, maxStream: null, maxLinha: null };

function esperar(ms, signal) {
  if (testes.esperar) return testes.esperar(ms);
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(signal.reason || new Error('parado')); return; }
    const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', parar); resolve(); }, ms);
    const parar = () => { clearTimeout(t); reject(signal.reason || new Error('parado')); };
    if (signal) signal.addEventListener('abort', parar, { once: true });
  });
}

async function lerCorpoDeErro(res) {
  try {
    const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
    if (!reader) return JSON.parse(await res.text());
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

function segundosDoRetryAfter(res) {
  const v = Number(res && res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : NaN);
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/** Um pedido à API (sem as tentativas de novo). Devolve o estado do leitor. */
async function umPedido({ chave, corpo, betas, onText, aoTrocar, signal, prazoMs }) {
  const ctrl = new AbortController();
  let timer;
  let estourou = false;
  const reiniciar = () => { clearTimeout(timer); timer = setTimeout(() => { estourou = true; ctrl.abort(); }, prazoMs); };
  const aoParar = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', aoParar, { once: true }); }
  const leitor = criarLeitor({ onText, aoTrocar });
  reiniciar();
  try {
    const headers = { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': VERSAO_API };
    if (betas.length) headers['anthropic-beta'] = betas.join(',');
    let res;
    try {
      res = await (testes.fetchFn || fetch)(testes.endereco || ENDERECO, comConexao({ method: 'POST', headers, body: JSON.stringify(corpo), redirect: 'error', signal: ctrl.signal }));
    } catch (err) {
      if (signal && signal.aborted) throw err;
      if (estourou) throw Object.assign(new Error(`[claude] sem resposta da Anthropic há ${Math.round(prazoMs / 1000)} s.`), { rede: true });
      throw Object.assign(new Error('[claude] não consegui conectar a api.anthropic.com (sem internet, ou a rede bloqueou).'), { rede: true });
    }
    reiniciar();
    if (!res.ok) throw erroDaApi(res.status, await lerCorpoDeErro(res), { esperaS: segundosDoRetryAfter(res) });
    if (!res.body || typeof res.body.getReader !== 'function') throw new Error('[claude] a resposta veio sem corpo.');
    await lerSse(res, leitor, reiniciar);
    if (!leitor.estado.fim && !leitor.estado.parada) {
      throw Object.assign(new Error('[claude] a conexão caiu no meio da resposta.'), { rede: true, emitiu: leitor.estado.emitiu });
    }
    return leitor.estado;
  } catch (err) {
    if (signal && signal.aborted) throw err;
    if (estourou && !err.status) {
      throw Object.assign(new Error(`[claude] a Anthropic parou de mandar a resposta há ${Math.round(prazoMs / 1000)} s.`), { rede: true, emitiu: leitor.estado.emitiu });
    }
    if (err && err.emitiu === undefined) err.emitiu = leitor.estado.emitiu;
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', aoParar);
  }
}

function usoParaRegistro(estado) {
  const somar = (lista) => lista.reduce((a, u) => ({
    entrada: a.entrada + (Number(u.input_tokens) || 0),
    lidoCache: a.lidoCache + (Number(u.cache_read_input_tokens) || 0),
    gravadoCache: a.gravadoCache + (Number(u.cache_creation_input_tokens) || 0),
    saida: a.saida + (Number(u.output_tokens) || 0),
  }), { entrada: 0, lidoCache: 0, gravadoCache: 0, saida: 0 });
  // usage.iterations conta cada tentativa (o modelo que recusou e o de reserva); sem ela, o uso do topo
  const its = Array.isArray(estado.iteracoes) ? estado.iteracoes.filter(ehObjeto) : [];
  const s = its.length ? somar(its) : somar([estado.uso || {}]);
  const prompt = s.entrada + s.lidoCache + s.gravadoCache;
  return { promptTokenCount: prompt, candidatesTokenCount: s.saida, totalTokenCount: prompt + s.saida, cachedContentTokenCount: s.lidoCache, cacheCreationTokenCount: s.gravadoCache };
}

/**
 * Conversa com o Claude no formato do agente (o mesmo de src/gemini.js chatWithTools). `modelName` escolhe o modelo;
 * sem ele, o que a pessoa escolheu (gemini-code ia modelo claude NOME) ou o padrão.
 */
async function chatWithTools({ modelName, systemInstruction, history, tools, onText, onAviso, signal, modoPensamento }) {
  const cfg = loadConfig();
  const chave = ias.chaveDe('claude', cfg);
  if (!chave) {
    // recuperável: no modo híbrido o roteador tenta o outro lado
    throw Object.assign(new Error('[claude] nenhuma chave do Claude guardada. Rode: gemini-code ia chave claude (pegue a sua em platform.claude.com, em "API keys").'), { rede: true });
  }
  const modelo = comoTexto(modelName) || ias.modeloConfigurado('claude', cfg) || MODELO_PADRAO;
  if (!ias.MODELO_OK.test(modelo)) throw new Error('[claude] nome de modelo inválido. Escolha com: gemini-code ia modelo claude NOME');
  const cap = capacidades(modelo);
  const modo = economia.MODOS_PENSAMENTO.includes(modoPensamento) ? modoPensamento : (cfg.pensamento || 'auto');
  const exibir = Boolean(onText) && cfg.enableStreaming !== false;
  const avisar = (texto) => { if (typeof onAviso === 'function') { try { onAviso(texto); } catch { /* quem mostra não derruba a resposta */ } } };
  const aoTrocar = (de, para) => avisar(`O ${de} recusou continuar esta resposta pelas regras de segurança da Anthropic; o ${para} continuou no lugar dele (reserva automática da Anthropic).`);

  const pedido = {
    max_tokens: recusados.maxTokens.get(semData(modelo)) || MAX_TOKENS_PADRAO,
    esforco: recusados.esforco.has(semData(modelo)) ? null : esforcoPara(modelo, modo),
    // a reserva da Anthropic (fallbacks) vem ligada; a pessoa desliga com: gemini-code ia reserva off
    reserva: cap.reserva && !recusados.reserva && cfg.claudeReserva !== false,
    vinculo: cap.vinculo && !recusados.vinculo,
    cache: !recusados.cache,
    semRaciocinio: false,
  };
  const ferramentas = converterFerramentas(tools);
  const prazoMs = Number(cfg.iaTimeoutMs) || Number(cfg.openaiTimeoutMs) || PRAZO_PADRAO_MS;
  let sobrecargas = 0;
  let esperouCota = false;

  for (let rodada = 0; rodada < 12; rodada++) {
    let mensagens = converterHistorico(history);
    if (pedido.semRaciocinio) {
      mensagens = juntarSeguidas(mensagens.map((m) => ({ role: m.role, content: m.content.filter((b) => !ehRaciocinio(b)) })));
    }
    const corpo = { model: modelo, max_tokens: pedido.max_tokens, messages: mensagens, stream: true };
    // o cache automático: o começo igual (ferramentas, instruções, conversa) sai bem mais barato no passo seguinte
    if (pedido.cache) corpo.cache_control = { type: 'ephemeral' };
    if (systemInstruction) corpo.system = String(systemInstruction);
    if (ferramentas.length) corpo.tools = ferramentas;
    if (cap.pensamento === 'adaptativo' || pedido.vinculo) {
      corpo.thinking = { type: 'adaptive', ...(pedido.vinculo ? { block_binding: { prefix_mismatch_behavior: 'drop_block' } } : {}) };
    }
    if (pedido.esforco) corpo.output_config = { effort: pedido.esforco };
    if (pedido.reserva) corpo.fallbacks = 'default';
    const betas = [...(pedido.reserva ? [BETA_RESERVA] : []), ...(pedido.vinculo ? [BETA_VINCULO] : [])];

    let estado;
    try {
      estado = await umPedido({ chave, corpo, betas, onText: exibir ? onText : undefined, aoTrocar, signal, prazoMs });
    } catch (err) {
      // nunca de novo depois de "Parar" nem depois de mostrar texto (sairia repetido)
      if ((signal && signal.aborted) || err.emitiu) throw err;
      const ajuste = ajusteDo400(err, pedido);
      if (ajuste) {
        if (ajuste.tipo === 'maxTokens') { pedido.max_tokens = ajuste.valor; recusados.maxTokens.set(semData(modelo), ajuste.valor); }
        else if (ajuste.tipo === 'semRaciocinio') pedido.semRaciocinio = true;
        else if (ajuste.tipo === 'reserva') { pedido.reserva = false; recusados.reserva = true; }
        else if (ajuste.tipo === 'vinculo') { pedido.vinculo = false; recusados.vinculo = true; }
        else if (ajuste.tipo === 'betas') { pedido.reserva = false; pedido.vinculo = false; recusados.reserva = true; recusados.vinculo = true; }
        else if (ajuste.tipo === 'esforco') { pedido.esforco = null; recusados.esforco.add(semData(modelo)); }
        else if (ajuste.tipo === 'cache') { pedido.cache = false; recusados.cache = true; }
        continue;
      }
      if ([500, 504, 529].includes(err.status) && sobrecargas < MAX_SOBRECARGA) {
        sobrecargas++;
        await esperar(ESPERA_BASE_MS * 2 ** (sobrecargas - 1), signal);
        continue;
      }
      const limite = Number(cfg.esperarCotaSegundos) || 0;
      if (err.status === 429 && !err.limiteDeGasto && !esperouCota && err.esperaS != null && limite > 0 && err.esperaS <= limite) {
        esperouCota = true;
        avisar(`O Claude pediu para esperar ${err.esperaS} s (limite de pedidos da conta); tentando de novo.`);
        await esperar(err.esperaS * 1000, signal);
        continue;
      }
      throw err;
    }

    // a reserva da Anthropic atendeu sem bloco de troca (a conversa "grudou" no modelo de reserva por ~1 hora)
    const serviu = estado.modelo || modelo;
    const deReserva = Array.isArray(estado.iteracoes) && estado.iteracoes.some((x) => ehObjeto(x) && x.type === 'fallback_message');
    const comBloco = estado.blocos.some((b) => b.type === 'fallback');
    if (deReserva && !comBloco && semData(serviu) !== semData(modelo) && !avisados.has(`${modelo}>${serviu}`)) {
      avisados.add(`${modelo}>${serviu}`);
      avisar(`Esta conversa está sendo atendida pelo ${serviu}, a reserva automática da Anthropic (o ${modelo} recusou uma parte dela há pouco).`);
    }

    const { partes, aviso, recusa } = montarPartes(estado);
    const temChamada = partes.some((p) => p.functionCall);
    if (onText) {
      if (exibir && (aviso || recusa)) {
        const ultimo = partes[partes.length - 1];
        onText(recusa ? `${estado.emitiu ? '\n\n' : ''}${ultimo.text}` : ultimo.text);
      } else if (!exibir && !temChamada) {
        const texto = partes.filter((p) => typeof p.text === 'string').map((p) => p.text).join('');
        if (texto) onText(texto);
      }
    }
    usage.registrar({ modelo: `claude:${serviu}`, uso: usoParaRegistro(estado) });
    return respostaDePartes(partes);
  }
  throw new Error('[claude] a API recusou o pedido várias vezes seguidas; tente de novo.');
}

module.exports = {
  chatWithTools, converterHistorico, converterFerramentas, criarLeitor, montarPartes, erroDaApi, ajusteDo400, capacidades,
  esforcoPara, lerEntrada, usoParaRegistro, avisoDeRecusa, ENDERECO, VERSAO_API, BETA_RESERVA, BETA_VINCULO, MODELO_PADRAO,
  PARTE, RESULTADO_FALTANDO, AVISO_CORTADA, AVISO_CONTEXTO, CORTADA_ARGS,
  _testes: {
    definir({ endereco = null, fetchFn = null, esperar: esp = null, maxStream = null, maxLinha = null } = {}) {
      Object.assign(testes, { endereco, fetchFn, esperar: esp, maxStream, maxLinha });
    },
    esquecer: _esquecer,
  },
};
