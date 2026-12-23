// src/providers/nucleoDasIas.js (v0.107.0)
// Um pedido a uma das outras IAs, do começo ao fim, nos três formatos (Chat Completions, Responses e o da Anthropic):
// monta o corpo, manda, lê o fluxo, tira do pedido o que a empresa recusou e devolve as partes no formato do agente.
//
// Ele não sabe onde está rodando. Quem chama dá:
// - `buscar(url, init)`: o fetch do lugar (no Node, com a conexão mantida; no navegador, sem credenciais);
// - `criarErro(status, dados, { url, noMeio, emitiu, esperaS }, p)`: o texto de cada recusa (no terminal, com os
//   comandos; na versão web, com as páginas). O erro leva `status` e `mensagemDaApi` (a frase da empresa já limpa), que
//   é de onde sai o ajuste do pedido.
// O mesmo arquivo roda no Node (openai.js e anthropic.js) e, empacotado, na versão web: um conserto aqui vale nos dois.
'use strict';

const F = require('./formatos');
const C = require('./formatoClaude');
const { lerArgumentos, MARCA } = require('./argumentos');
const { nomeLegivel, MODELO_OK } = require('../site/publico/modelos-nucleo');

const MAX_RACIOCINIO = 200000; // o raciocínio que volta (DeepSeek), em caracteres
const MAX_ERRO = 64 * 1024;
const MAX_LINHA = 16 * 1024 * 1024;
const PRAZO_PADRAO_MS = 300000; // de inatividade: cada pedaço que chega renova
const MAX_SOBRECARGA = 2; // 500, 504 e 529 da Anthropic: ela disse que não fez; tenta de novo até duas vezes
const ESPERA_BASE_MS = 2000;
const AVISO_FILTRO = 'A resposta foi interrompida pelo filtro de conteúdo do serviço.';
// um erro no meio do Responses traz um código em palavras, não um status HTTP
const STATUS_DO_CODIGO = Object.freeze(Object.assign(Object.create(null), { rate_limit_exceeded: 429, insufficient_quota: 402, context_length_exceeded: 400, invalid_prompt: 400, model_not_found: 404 }));

const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const comoTexto = (t) => (typeof t === 'string' ? t : '');
const parado = (signal) => Boolean(signal && signal.aborted);
const temCorpo = (response) => Boolean(response.body && typeof response.body.getReader === 'function');
const ehJson = (response) => /application\/json/i.test(String(response.headers?.get?.('content-type') || ''));

// ---------------------------------------------------------------------------------------------------------------------
// A rede
// ---------------------------------------------------------------------------------------------------------------------

/** O corpo de uma recusa em JSON, com teto ({} se não for JSON). */
async function lerJsonLimitado(response) {
  try {
    if (!temCorpo(response)) return JSON.parse(await response.text());
    const reader = response.body.getReader();
    const dec = new TextDecoder();
    let texto = '';
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ERRO) { try { await reader.cancel(); } catch { /* já fechou */ } break; }
      texto += dec.decode(value, { stream: true });
    }
    return JSON.parse(texto + dec.decode());
  } catch { return {}; }
}
function segundosDoRetryAfter(response) {
  const t = response.headers && typeof response.headers.get === 'function' ? response.headers.get('retry-after') : null;
  const v = t === null || t === '' ? NaN : Number(t);
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/** Manda o pedido e entrega a resposta a `ler(response, reiniciar)`. O "Parar" (`signal`) e o prazo cortam a conexão. */
async function pedir({ url, headers, body, signal, prazoMs = PRAZO_PADRAO_MS, redirect = 'error', p }, { buscar, criarErro }, ler) {
  const ctrl = new AbortController();
  let timer;
  let estourou = false;
  const reiniciar = () => { clearTimeout(timer); timer = setTimeout(() => { estourou = true; ctrl.abort(); }, prazoMs); };
  const aoParar = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', aoParar, { once: true }); }
  const quem = `[${p.rotulo}]`;
  const daRede = (texto) => Object.assign(new Error(`${quem} ${texto}`), { rede: true });
  const semResposta = () => daRede(`sem resposta de ${p.onde} há ${Math.round(prazoMs / 1000)}s.`);
  let chegou = false;
  reiniciar();
  try {
    const response = await buscar(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal, redirect });
    chegou = true;
    reiniciar();
    if (!response.ok) throw criarErro(response.status, await lerJsonLimitado(response), { url, esperaS: segundosDoRetryAfter(response) }, p);
    return await ler(response, reiniciar);
  } catch (err) {
    if (parado(signal) || err.rede || err.status !== undefined || err.nosso) throw err;
    if (estourou) throw semResposta();
    if (!chegou) throw daRede(`não consegui conectar a ${p.onde} (${p.motivoDaRede ? p.motivoDaRede(err) : 'sem internet, ou a rede bloqueou'}).`);
    // o fetch derruba a leitura com um TypeError quando a conexão cai no meio da resposta
    if (err instanceof TypeError) throw daRede(`a conexão com ${p.onde} caiu no meio da resposta.`);
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', aoParar);
  }
}
const lerFluxo = (response, tratar, reiniciar, p) => F.lerSse(response, tratar, { reiniciar, max: p.maxStream || F.MAX_STREAM, maxLinha: p.maxLinha || MAX_LINHA });

// ---------------------------------------------------------------------------------------------------------------------
// O que cada modelo já recusou (lembrado enquanto o processo ou a página vive: cada recusa custa uma ida e volta)
// ---------------------------------------------------------------------------------------------------------------------

const MAX_AJUSTES = 8;
const lembrados = new Map();
const avisados = new Set();
let recusados = C.criarRecusados(); // o mesmo, da Anthropic
function esquecer() { lembrados.clear(); avisados.clear(); recusados = C.criarRecusados(); }
const ondeFica = (p) => `${p.ia ? p.ia.id : p.url}|${p.modelo}`;
/** O que já se sabe que este modelo não faz: { semFerramentas, semImagens } (para a lista de modelos). */
function limitesConhecidos(id, modelo) {
  const l = lembrados.get(`${id}|${modelo}`) || {};
  return { semFerramentas: Boolean(l.semFerramentas), semImagens: Boolean(l.semImagens) };
}
const criarAviso = (onAviso) => (texto) => { if (texto && typeof onAviso === 'function') { try { onAviso(texto); } catch { /* quem mostra não derruba a resposta */ } } };

/** Quantas rodadas de ferramenta já houve na pergunta em andamento. */
function passoAtual(history) {
  const turnos = Array.isArray(history) ? history : [];
  let n = 0;
  for (let i = turnos.length - 1; i >= 0; i--) {
    if (F.ehPergunta(turnos[i])) break;
    if (turnos[i] && turnos[i].role === 'model') n++;
  }
  return n;
}
/** A última fala da pessoa (texto), para saber o que o pedido precisa quando quem chama não disse. */
function ultimaFala(history) {
  const turnos = Array.isArray(history) ? history : [];
  for (let i = turnos.length - 1; i >= 0; i--) {
    if (F.ehPergunta(turnos[i])) return turnos[i].parts.filter((x) => x && typeof x.text === 'string').map((x) => x.text).join('');
  }
  return '';
}

// ---------------------------------------------------------------------------------------------------------------------
// Chat Completions e Responses
// ---------------------------------------------------------------------------------------------------------------------

/** Lê a resposta (aos pedaços, ou inteira se a API ignorou o "stream") do Chat Completions. */
async function lerChat(response, reiniciar, aoTexto, criarErro, p) {
  if (!ehJson(response) && temCorpo(response)) {
    const { tratar, estado } = F.criarLeitorChat({ aoTexto, criarErro: (status, dados) => criarErro(status, dados, { url: p.url || '' }, p) });
    await lerFluxo(response, tratar, reiniciar, p);
    // sem aoTexto (nada exibido durante a leitura), quem chama ainda entrega o texto inteiro no fim
    return { ...estado, calls: estado.calls.filter(Boolean), jaEmitiu: Boolean(aoTexto) };
  }
  const dados = await response.json().catch(() => ({}));
  const escolha = (ehObjeto(dados) && Array.isArray(dados.choices) && ehObjeto(dados.choices[0]) && dados.choices[0]) || {};
  const mensagem = ehObjeto(escolha.message) ? escolha.message : {};
  const texto = typeof mensagem.content === 'string' ? mensagem.content
    : Array.isArray(mensagem.content) ? mensagem.content.map((parte) => comoTexto(parte && parte.text)).join('') : '';
  return {
    texto, jaEmitiu: false, usage: (ehObjeto(dados) && dados.usage) || null, raciocinio: comoTexto(mensagem.reasoning_content),
    parada: comoTexto(escolha.finish_reason).slice(0, 40), modelo: comoTexto(ehObjeto(dados) && dados.model).slice(0, 128),
    calls: (Array.isArray(mensagem.tool_calls) ? mensagem.tool_calls : []).filter(ehObjeto).map((tc) => ({ id: tc.id, name: comoTexto(tc.function?.name), args: tc.function?.arguments ?? {} })),
  };
}
/** O mesmo, do Responses. Sem o fim anunciado, a conexão caiu: um pedaço de resposta nunca passa por inteira. */
async function lerResponses(response, reiniciar, aoTexto, criarErro, url, p) {
  const leitor = F.criarLeitorResponses({ aoTexto });
  if (!ehJson(response) && temCorpo(response)) await lerFluxo(response, leitor.tratar, reiniciar, p);
  else leitor.inteira(await response.json().catch(() => null));
  const e = leitor.estado;
  if (e.fim === 'failed') throw criarErro(STATUS_DO_CODIGO[e.erro && e.erro.codigo] || 500, { error: { code: e.erro && e.erro.codigo, message: (e.erro && e.erro.mensagem) || 'a resposta falhou' } }, { url }, p);
  if (!e.fim) throw Object.assign(new Error(`[${p.rotulo}] a conexão com ${p.onde} caiu no meio da resposta.`), { rede: true });
  return { texto: e.texto, estado: e, modelo: e.modelo, jaEmitiu: Boolean(aoTexto) }; // o leitor mostra o texto também quando ele vem inteiro
}

/** As partes do agente a partir do que o Responses mandou (na ordem). */
function partesDoResponses(estado, p) {
  const partes = [];
  const id = p.ia ? p.ia.id : 'openai';
  const chamadas = estado.partes.filter((x) => x.chamada);
  const cortada = estado.fim === 'incomplete' && estado.motivo !== 'content_filter';
  for (const x of estado.partes) {
    if (x.raciocinio) { partes.push({ [id]: { item: x.raciocinio } }); continue; }
    if (x.chamada) {
      const c = x.chamada;
      // cortada no limite de tamanho: os argumentos podem estar pela metade, então a última chamada não roda
      const pelaMetade = c.cortada || (cortada && x === chamadas[chamadas.length - 1]);
      if (c.assinatura) partes.push({ [id]: { chamada: c.id, assinatura: c.assinatura } });
      partes.push({ functionCall: { name: c.name, args: pelaMetade ? { [MARCA]: C.CORTADA_ARGS + c.args.slice(0, 200) } : lerArgumentos(c.args), ...(c.id ? { id: c.id } : {}) } });
      continue;
    }
    if (!x.texto) continue;
    if (x.fase) partes.push({ [id]: { fase: x.fase } });
    partes.push({ text: x.texto });
  }
  return partes;
}
/** As fontes da pesquisa na web, no fim da resposta (os endereços vêm da empresa, conferidos em formatos.js). */
function linhasDasFontes(fontes) {
  if (!fontes.length) return '';
  const nome = (f) => (f.titulo || new URL(f.url).host).replace(/[[\]]/g, '');
  return `\n\n**Fontes**\n${fontes.map((f) => `- ${f.numero != null ? `(${f.numero}) ` : ''}[${nome(f)}](${f.url.replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))})`).join('\n')}`;
}

/**
 * Um pedido nos formatos da OpenAI, com o "preset" `p0`: o endereço (`url`, ou `urls` por formato), a chave, o modelo, os
 * limites, `rotulo` e `onde` (para os erros). Quando a empresa recusa um pedaço do pedido e diz qual, tira só ele e
 * tenta de novo; nunca depois de "Parar" nem depois de mostrar texto. Devolve { partes, texto, modelo, uso }.
 */
async function conversarOpenai(args, p0, lugar) {
  const { tools, onText, signal } = args;
  const declaracoes = F.converterTools(tools);
  const urls = p0.urls || { openai: p0.url };
  const preparar = (extra) => ({ ...p0, urls, formato: p0.formato || 'openai', ...extra, ...(extra.maxTokens ? { maxTokens: Math.min(extra.maxTokens, p0.maxTokens) } : {}) });
  const chaveDoAjuste = ondeFica(p0);
  let p = preparar(lembrados.get(chaveDoAjuste) || {});

  // v0.43.4: sempre em streaming, mesmo quando nada é exibido (run, cowork, subagentes, workflows). Sem streaming a
  // resposta só chegava inteira no fim, e o prazo, que é de inatividade, virava limite da geração toda.
  let emitiu = false;
  const aoTexto = onText && p.streaming !== false ? (t) => { emitiu = true; onText(t); } : undefined;
  const headers = { 'Content-Type': 'application/json', ...(p.cabecalhoDaChave || { Authorization: `Bearer ${p.chave}` }), ...(p.cabecalhos || {}) };
  const dizer = criarAviso(args.onAviso);
  const avisar = (ajuste) => {
    const marca = `${chaveDoAjuste}|${ajuste.tipo}`;
    const aviso = avisados.has(marca) ? '' : F.avisoDoAjuste(ajuste, nomeLegivel(p.modelo));
    if (aviso) { avisados.add(marca); dizer(aviso); }
  };
  // a empresa já disse na lista que este modelo não usa ferramentas: nem gasta o pedido
  if (p0.semFerramentas && declaracoes.length) avisar({ tipo: 'semFerramentas' });
  let r;
  for (let tentativa = 0; ; tentativa++) {
    const { url, body, leva } = F.montarPedido(args, p, declaracoes);
    try {
      r = await pedir({ url, headers, body, signal, prazoMs: p.timeoutMs, redirect: p.redirect, p }, lugar, (response, reiniciar) => (p.formato === 'responses'
        ? lerResponses(response, reiniciar, aoTexto, lugar.criarErro, url, p) : lerChat(response, reiniciar, aoTexto, lugar.criarErro, p)));
      break;
    } catch (err) {
      if (err.emitiu === undefined) err.emitiu = emitiu;
      const ajuste = tentativa < MAX_AJUSTES && !emitiu && !parado(signal)
        ? F.ajusteDoPedido({ status: err.status, mensagem: err.mensagemDaApi }, leva) : null;
      if (!ajuste) throw err;
      lembrados.set(chaveDoAjuste, F.ajustar(lembrados.get(chaveDoAjuste) || {}, ajuste));
      p = preparar(lembrados.get(chaveDoAjuste));
      avisar(ajuste);
    }
  }

  let partes = [];
  // v0.100.0: cortada no limite de tamanho ("length"): a última chamada pode ter os argumentos pela metade (um arquivo
  // escrito pela metade), então ela não roda; o modelo lê o motivo e divide o conteúdo
  let cortada;
  let filtrada;
  if (r.estado) {
    partes = partesDoResponses(r.estado, p);
    cortada = r.estado.fim === 'incomplete' && r.estado.motivo !== 'content_filter';
    filtrada = r.estado.fim === 'incomplete' && r.estado.motivo === 'content_filter';
  } else {
    if (r.texto) partes.push({ text: r.texto });
    cortada = r.parada === 'length';
    filtrada = r.parada === 'content_filter';
    const chamadas = r.calls.filter((c) => c.name);
    chamadas.forEach((c, i) => {
      // v0.45.1: JSON quebrado é consertado ou vira um erro claro para o modelo (antes: {} em silêncio)
      const argumentos = cortada && i === chamadas.length - 1
        ? { [MARCA]: C.CORTADA_ARGS + (typeof c.args === 'string' ? c.args : JSON.stringify(c.args ?? '')).slice(0, 200) }
        : lerArgumentos(c.args);
      partes.push({ functionCall: { name: c.name, args: argumentos, ...(c.id ? { id: c.id } : {}) } });
    });
  }
  const temChamada = partes.some((parte) => parte.functionCall);
  // uma resposta final cortada ou filtrada leva o aviso no fim (e aparece para a pessoa); a que pesquisou, as fontes
  const aviso = temChamada ? '' : cortada ? C.AVISO_CORTADA : filtrada ? AVISO_FILTRO : '';
  const fontes = !temChamada && r.estado && r.texto ? linhasDasFontes(r.estado.fontes) : '';
  if (aviso || fontes) {
    const extra = `${fontes}${aviso ? `${r.texto ? '\n\n' : ''}${aviso}` : ''}`;
    const ultima = [...partes].reverse().find((x) => typeof x.text === 'string');
    if (ultima) ultima.text += extra; else partes.push({ text: extra });
    if (r.jaEmitiu && onText) onText(extra);
    r.texto += extra;
  }
  // o raciocínio só importa entre uma ferramenta e outra (numa resposta final, a próxima pergunta não usa)
  if (p.devolverRaciocinio && p.ia && temChamada && r.raciocinio) partes.unshift({ [p.ia.id]: { raciocinio: r.raciocinio.slice(0, MAX_RACIOCINIO) } });
  if (!partes.some((x) => x.functionCall || typeof x.text === 'string')) partes.push({ text: '' });
  if (!r.jaEmitiu && r.texto && onText && !temChamada) onText(r.texto);
  // o roteador automático (openrouter/auto) diz quem respondeu de verdade
  const quem = /\/auto$/.test(p.modelo) && MODELO_OK.test(r.modelo || '') ? r.modelo : p.modelo;
  return { partes, texto: r.texto, modelo: quem, uso: r.estado ? F.usoDoResponses(r.estado.uso) : F.usoDoChat(r.usage) };
}

// ---------------------------------------------------------------------------------------------------------------------
// A Anthropic
// ---------------------------------------------------------------------------------------------------------------------

function esperarMs(ms, signal) {
  return new Promise((resolve, reject) => {
    if (parado(signal)) { reject(signal.reason || new Error('parado')); return; }
    const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', aoParar); resolve(); }, ms);
    const aoParar = () => { clearTimeout(t); reject(signal.reason || new Error('parado')); };
    if (signal) signal.addEventListener('abort', aoParar, { once: true });
  });
}

/**
 * Um pedido ao Claude, com o "preset" `p`: { url, chave, modelo, modo, nivel, reserva, timeoutMs, streaming, versao,
 * esperarCotaS, web, cabecalhos }. Os 500, 504 e 529 são tentados de novo (a API disse que não fez), e o 429 só dentro de
 * `esperarCotaS`. Devolve { partes, texto, modelo, uso, recusa }.
 */
async function conversarClaude(args, p, lugar) {
  const { systemInstruction, history, tools, onText, signal } = args;
  const { modelo } = p;
  const exibir = Boolean(onText) && p.streaming !== false;
  const avisar = criarAviso(args.onAviso);
  const pedido = C.pedidoPara(modelo, { recusados, modo: p.modo, nivel: p.nivel, reserva: p.reserva !== false });
  const ferramentas = C.converterFerramentas(tools);
  const esperar = lugar.esperar || esperarMs;
  let sobrecargas = 0;
  let esperouCota = false;

  for (let rodada = 0; rodada < 12; rodada++) {
    const { corpo, betas } = C.montarCorpo({ modelo, sistema: systemInstruction, history, ferramentas, pedido });
    const headers = { 'content-type': 'application/json', 'x-api-key': p.chave, 'anthropic-version': C.VERSAO_API, ...(p.cabecalhos || {}) };
    if (betas.length) headers['anthropic-beta'] = betas.join(',');
    const leitor = C.criarLeitor({
      onText: exibir ? onText : undefined, aoTrocar: (de, para) => avisar(C.avisoDaReserva(de, para)),
      criarErro: (er, emitiu) => lugar.criarErro(0, { error: er }, { noMeio: true, emitiu }, p),
    });
    const { estado } = leitor;
    try {
      await pedir({ url: p.url, headers, body: corpo, signal, prazoMs: p.timeoutMs, p }, lugar, async (response, reiniciar) => {
        if (!temCorpo(response)) throw Object.assign(new Error(`[${p.rotulo}] a resposta veio sem corpo.`), { nosso: true });
        await lerFluxo(response, leitor.tratar, reiniciar, p);
        if (!estado.fim && !estado.parada) throw Object.assign(new Error(`[${p.rotulo}] a conexão caiu no meio da resposta.`), { rede: true });
      });
    } catch (err) {
      if (err.emitiu === undefined) err.emitiu = estado.emitiu;
      // nunca de novo depois de "Parar" nem depois de mostrar texto (sairia repetido)
      if (parado(signal) || err.emitiu) throw err;
      const ajuste = C.ajusteDo400(err, pedido);
      if (ajuste) { C.aplicarAjuste(pedido, ajuste, modelo, recusados); continue; }
      if ([500, 504, 529].includes(err.status) && sobrecargas < MAX_SOBRECARGA) {
        sobrecargas++;
        await esperar(ESPERA_BASE_MS * 2 ** (sobrecargas - 1), signal);
        continue;
      }
      if (err.status === 429 && !err.limiteDeGasto && !esperouCota && err.esperaS != null && err.esperaS <= (p.esperarCotaS || 0)) {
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
    if (deReserva && !comBloco && C.semData(serviu) !== C.semData(modelo) && !avisados.has(`${modelo}>${serviu}`)) {
      avisados.add(`${modelo}>${serviu}`);
      avisar(`Esta conversa está sendo atendida pelo ${serviu}, a reserva automática da Anthropic (o ${modelo} recusou uma parte dela há pouco).`);
    }

    const { partes, aviso, recusa } = C.montarPartes(estado, { web: Boolean(p.web) });
    const temChamada = partes.some((parte) => parte.functionCall);
    const texto = partes.filter((parte) => typeof parte.text === 'string').map((parte) => parte.text).join('');
    if (onText) {
      if (exibir && (aviso || recusa)) {
        const ultimo = partes[partes.length - 1];
        onText(recusa ? `${estado.emitiu ? '\n\n' : ''}${ultimo.text}` : ultimo.text);
      } else if (!exibir && !temChamada && texto) onText(texto);
    }
    return { partes, texto, modelo: serviu, uso: C.usoParaRegistro(estado), recusa };
  }
  throw Object.assign(new Error(`[${p.rotulo}] a API recusou o pedido várias vezes seguidas; tente de novo.`), { nosso: true });
}

module.exports = {
  conversarOpenai, conversarClaude, passoAtual, ultimaFala, limitesConhecidos, esquecer, AVISO_FILTRO, PRAZO_PADRAO_MS,
};
