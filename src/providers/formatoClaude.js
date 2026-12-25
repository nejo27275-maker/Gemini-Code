// src/providers/formatoClaude.js (v0.107.0; veio do anthropic.js da v0.100.0)
// O formato da API da Anthropic (POST /v1/messages), sem rede nem config: o que cada modelo aceita, o histórico do agente
// nas mensagens dela, o corpo do pedido, a leitura da resposta e o que mudar quando ela recusa um pedaço. O mesmo arquivo
// roda no Node (anthropic.js) e, empacotado, na versão web: um conserto aqui vale nos dois.
'use strict';

const R = require('../site/publico/resposta-nucleo');
const { MODELO_OK } = require('../site/publico/modelos-nucleo');
const { MARCA: MARCA_ARGS } = require('./argumentos');
const { ehPergunta, normalizarSchema } = require('./formatos');

const VERSAO_API = '2026-10-21';
const BETA_RESERVA = 'server-side-fallback-2026-07-01';
const BETA_VINCULO = 'thinking-binding-controls-2026-08-01';
const PARTE = 'claude'; // a chave das partes que só o Claude entende (raciocínio, troca de modelo)
const MAX_TOKENS_PADRAO = 64000;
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

// v0.107.0: a pessoa escolhe qualquer modelo da lista da chave, também um que saiu depois desta tabela: ele aceita o que o
// mais novo da mesma família aceita (o que a API recusar sai do pedido, em ajusteDo400). Um mais antigo vai sem nada.
function versaoDoNome(modelo) {
  const m = /^claude-(fable|mythos|opus|sonnet|haiku)-(\d{1,2})(?:-(\d{1,2}))?$/.exec(modelo);
  return m ? { familia: m[1], versao: Number(m[2]) * 100 + Number(m[3] || 0) } : null;
}
const MAIS_NOVO_DA_FAMILIA = (() => {
  const t = Object.create(null);
  for (const nome of Object.keys(CAPACIDADES)) {
    const v = versaoDoNome(nome);
    if (!t[v.familia] || t[v.familia].versao < v.versao) t[v.familia] = { nome, versao: v.versao };
  }
  return Object.freeze(t);
})();

function semData(modelo) { return comoTexto(modelo).replace(/-\d{8}$/, ''); }
function capacidades(modelo) {
  const base = semData(modelo);
  if (daTabela(CAPACIDADES, base)) return CAPACIDADES[base];
  const v = versaoDoNome(base);
  return v && v.versao > MAIS_NOVO_DA_FAMILIA[v.familia].versao ? CAPACIDADES[MAIS_NOVO_DA_FAMILIA[v.familia].nome] : SEM_CAPACIDADE;
}

const ESFORCO_DO_NIVEL = Object.freeze(Object.assign(Object.create(null), { simples: 'low', normal: 'medium', dificil: 'high' }));
/**
 * O esforço (output_config.effort) para o modo de pensamento da pessoa. No "auto" (v0.107.0) ele segue o que o pedido
 * precisa (`nivel`, de resposta-nucleo.js): um pedido simples pensa pouco e a resposta começa antes; sem o nível, "high", o
 * mínimo que a Anthropic recomenda para trabalho que exige raciocínio.
 */
function esforcoPara(modelo, modo, nivel = '') {
  const c = capacidades(modelo);
  if (!c.esforcos.length) return null;
  if (modo === 'alto') return c.esforcos.includes('xhigh') ? 'xhigh' : 'max';
  if (modo === 'baixo') return 'low';
  if (modo === 'economico') return 'medium';
  return ESFORCO_DO_NIVEL[nivel] || 'high';
}
/**
 * O nível do pedido para o esforço, ou ''. Trocar o esforço joga fora o cache das mensagens: ele fica o MESMO durante a
 * execução inteira (sai da pergunta em andamento, que não muda), e numa conversa comprida, em que regravar o cache custaria
 * mais do que o pensamento economiza, não segue o pedido.
 */
const MAX_ADAPTA = 40000; // caracteres antes da pergunta (uns 10 mil tokens)
function nivelParaEsforco(history, nivel) {
  const turnos = Array.isArray(history) ? history : [];
  let i = turnos.length - 1;
  while (i > 0 && !ehPergunta(turnos[i])) i--;
  if (i > 0 && JSON.stringify(turnos.slice(0, i)).length > MAX_ADAPTA) return '';
  if (nivel) return nivel;
  const texto = ((turnos[i] && turnos[i].parts) || []).filter((p) => p && typeof p.text === 'string').map((p) => p.text).join('');
  return texto.trim() ? R.avaliar(texto).nivel : '';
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
  if (b.type === 'fallback' && ehObjeto(b.from) && ehObjeto(b.to) && MODELO_OK.test(comoTexto(b.from.model)) && MODELO_OK.test(comoTexto(b.to.model))) {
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

// --- a resposta em streaming (os eventos) ----------------------------------------------------------------------------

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

/**
 * O leitor dos eventos da resposta: `tratar(evento)` um por um; o resultado em `estado`. `criarErro(erro, emitiu)`: o erro
 * que chega no meio (evento "error").
 */
function criarLeitor({ onText, aoTrocar, criarErro = (er, emitiu) => Object.assign(new Error('erro no meio da resposta'), { tipo: comoTexto(er.type), emitiu }) } = {}) {
  const e = {
    blocos: [], porIndice: new Map(), modelo: '', uso: {}, iteracoes: null, parada: null, detalhes: null, emitiu: false, fim: false,
  };
  const emitir = (t) => { if (t && onText) { e.emitiu = true; onText(t); } };
  function tratar(ev) {
    if (!ehObjeto(ev)) return;
    switch (ev.type) {
      case 'message_start': {
        const m = ehObjeto(ev.message) ? ev.message : {};
        if (MODELO_OK.test(comoTexto(m.model))) e.modelo = m.model;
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
        throw criarErro(ehObjeto(ev.error) ? ev.error : {}, e.emitiu);
      }
      default:
    }
  }
  return { tratar, estado: e };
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

/** O texto da recusa. `web`: na versão web não há o terminal, e a troca de modelo fica no alto do chat. */
function avisoDeRecusa(detalhes, { web = false } = {}) {
  const cat = detalhes && daTabela(CATEGORIAS, detalhes.category) ? ` (assunto: ${CATEGORIAS[detalhes.category]})` : '';
  const recomendado = detalhes && MODELO_OK.test(comoTexto(detalhes.recommended_model)) ? detalhes.recommended_model : '';
  const dica = recomendado
    ? ` O modelo de reserva estava ocupado; dá para tentar direto com outro: ${web ? `escolha o ${recomendado} no alto do chat.` : `gemini-code ia modelo claude ${recomendado}`}`
    : ` Se for um pedido legítimo, explique melhor o objetivo ou use outra IA (${web ? 'no alto do chat' : 'gemini-code ia usar gemini'}).`;
  return `O Claude recusou este pedido pelas regras de segurança da Anthropic${cat}. A parte da resposta que chegou antes foi descartada.${dica}`;
}

const AVISO_CORTADA = 'A resposta foi cortada no limite de tamanho. Peça "continue" para seguir de onde parou.';
const AVISO_CONTEXTO = 'A conversa encheu a memória (o contexto) do modelo. Use /compact ou comece uma conversa nova.';
const AVISO_CONTEXTO_WEB = 'A conversa encheu a memória (o contexto) do modelo. Comece uma conversa nova.';
const CORTADA_ARGS = '(cortada no limite de tamanho da resposta: a ferramenta não rodou; divida o conteúdo em partes menores) ';

/** As partes da resposta (formato do agente) a partir dos blocos lidos. */
function montarPartes(e, { web = false } = {}) {
  const parada = e.parada;
  if (parada === 'refusal') return { partes: [{ text: avisoDeRecusa(e.detalhes, { web }) }], aviso: true, recusa: true };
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
    partes.push({ text: `\n\n${parada === 'max_tokens' ? AVISO_CORTADA : web ? AVISO_CONTEXTO_WEB : AVISO_CONTEXTO}` });
    aviso = true;
  }
  if (!partes.some((p) => typeof p.text === 'string' || p.functionCall)) partes.push({ text: '' });
  return { partes, aviso, recusa: false };
}

// --- o pedido -------------------------------------------------------------------------------------------------------

/** O que a API já recusou (quem chama guarda um destes: não pede de novo, porque cada recusa custa um pedido). */
const criarRecusados = () => ({ reserva: false, vinculo: false, cache: false, esforco: new Set(), maxTokens: new Map() });

/**
 * O que este pedido leva: { max_tokens, esforco, reserva, vinculo, cache, semRaciocinio }. `reserva`: a pessoa quer a
 * reserva da Anthropic (fallbacks), que só vai nos modelos que a aceitam.
 */
function pedidoPara(modelo, { recusados, modo = 'auto', nivel = '', reserva = true } = {}) {
  const cap = capacidades(modelo);
  const base = semData(modelo);
  return {
    max_tokens: recusados.maxTokens.get(base) || MAX_TOKENS_PADRAO,
    esforco: recusados.esforco.has(base) ? null : esforcoPara(modelo, modo, nivel),
    reserva: cap.reserva && !recusados.reserva && reserva,
    vinculo: cap.vinculo && !recusados.vinculo,
    cache: !recusados.cache,
    semRaciocinio: false,
  };
}

/** O corpo do pedido e as betas dele: { corpo, betas }. */
function montarCorpo({ modelo, sistema = '', history, ferramentas = [], pedido }) {
  let mensagens = converterHistorico(history);
  if (pedido.semRaciocinio) {
    mensagens = juntarSeguidas(mensagens.map((m) => ({ role: m.role, content: m.content.filter((b) => !ehRaciocinio(b)) })));
  }
  const corpo = { model: modelo, max_tokens: pedido.max_tokens, messages: mensagens, stream: true };
  // o cache automático: o começo igual (ferramentas, instruções, conversa) sai bem mais barato no passo seguinte
  if (pedido.cache) corpo.cache_control = { type: 'ephemeral' };
  if (sistema) corpo.system = String(sistema);
  if (ferramentas.length) corpo.tools = ferramentas;
  if (capacidades(modelo).pensamento === 'adaptativo' || pedido.vinculo) {
    corpo.thinking = { type: 'adaptive', ...(pedido.vinculo ? { block_binding: { prefix_mismatch_behavior: 'drop_block' } } : {}) };
  }
  if (pedido.esforco) corpo.output_config = { effort: pedido.esforco };
  if (pedido.reserva) corpo.fallbacks = 'default';
  return { corpo, betas: [...(pedido.reserva ? [BETA_RESERVA] : []), ...(pedido.vinculo ? [BETA_VINCULO] : [])] };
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
/** Tira do pedido o que a API recusou e anota em `recusados` (o próximo pedido já vai sem). */
function aplicarAjuste(pedido, ajuste, modelo, recusados) {
  const base = semData(modelo);
  if (ajuste.tipo === 'maxTokens') { pedido.max_tokens = ajuste.valor; recusados.maxTokens.set(base, ajuste.valor); }
  else if (ajuste.tipo === 'semRaciocinio') pedido.semRaciocinio = true;
  else if (ajuste.tipo === 'reserva') { pedido.reserva = false; recusados.reserva = true; }
  else if (ajuste.tipo === 'vinculo') { pedido.vinculo = false; recusados.vinculo = true; }
  else if (ajuste.tipo === 'betas') { pedido.reserva = false; pedido.vinculo = false; recusados.reserva = true; recusados.vinculo = true; }
  else if (ajuste.tipo === 'esforco') { pedido.esforco = null; recusados.esforco.add(base); }
  else if (ajuste.tipo === 'cache') { pedido.cache = false; recusados.cache = true; }
}

const avisoDaReserva = (de, para) => `O ${de} recusou continuar esta resposta pelas regras de segurança da Anthropic; o ${para} continuou no lugar dele (reserva automática da Anthropic).`;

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

module.exports = {
  capacidades, semData, esforcoPara, nivelParaEsforco, converterFerramentas, converterHistorico, lerEntrada, criarLeitor, montarPartes,
  avisoDeRecusa, avisoDaReserva, criarRecusados, pedidoPara, montarCorpo, ajusteDo400, aplicarAjuste, usoParaRegistro, MODELO_OK,
  VERSAO_API, BETA_RESERVA, BETA_VINCULO, PARTE, MAX_TOKENS_PADRAO, RESULTADO_FALTANDO, AVISO_CORTADA, AVISO_CONTEXTO, CORTADA_ARGS,
};
