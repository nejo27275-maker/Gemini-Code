'use strict';
// v0.89.0: o Conselho no Node — a resposta em JSON do Gemini (o esquema vai no pedido, junto do pensamento; o modelo
// sem o modo JSON recebe o pedido de novo sem ele), src/conselho.js (o modelo escolhido, as perguntas sem ferramentas,
// o modo solo e o code-ia recusados, um conselheiro por vez num modelo do aparelho, os avisos sem repetir, o erro que
// para tudo) e o site (o pedido conferido antes do cofre, o andamento, o veredito na conversa com o título, o
// histórico sem a marca, parar no meio e os erros).
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-conselho-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
const gravarConfig = (extra) => fs.writeFileSync(path.join(HOME, '.gemini-code', 'config.json'), JSON.stringify({ apiKey: 'K', model: 'gemini-3.6-flash', configVersion: 99, ...extra }));
gravarConfig({});

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const N = require('../src/site/publico/conselho-nucleo');
const gemini = require('../src/gemini');
const conselho = require('../src/conselho');
const { REGRAS } = require('../src/seguranca');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const IDEIA = 'Vender marmitas fit para quem trabalha no centro da cidade, com entrega de bicicleta e assinatura semanal.';
const opiniao = (nota, extra = {}) => JSON.stringify({ recusa: false, resumo: `Na minha lente, nota ${nota}.`, pros: ['tem demanda no almoço'], contras: ['margem apertada'], premissas: ['gente pagaria toda semana'], teste: 'vender 20 marmitas numa semana', pergunta: 'quanto custa cada marmita?', gravidade: 'baixa', confianca: 'media', nota, ...extra });
const relator = (veredito = 'testar-antes', extra = {}) => JSON.stringify({ recusa: false, frase: 'Dá para testar antes de investir.', forcas: ['demanda'], riscos: ['margem'], mudancas: ['começar com um prédio'], premissas: ['recorrência'], teste: { oQue: 'a recorrência', como: 'pré-venda no WhatsApp', sucesso: '15 assinaturas', prazo: '1 semana' }, mudaria: 'o custo por marmita', divergencias: '', perguntas: ['qual o preço?'], veredito, ...extra });

function respostaOk(texto = '{"ok":true}') {
  return {
    ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ candidates: [{ content: { parts: [{ text: texto }] } }], usageMetadata: { promptTokenCount: 10, totalTokenCount: 12 } }),
  };
}
const recusa400 = (message) => ({ ok: false, status: 400, statusText: 'Bad Request', headers: { get: () => null }, json: async () => ({ error: { code: 400, status: 'INVALID_ARGUMENT', message } }) });

test('conselho no Gemini: o esquema JSON vai no generationConfig junto do pensamento, e o modelo sem o modo JSON recebe o pedido de novo sem ele', async (t) => {
  const fetchAntes = global.fetch;
  t.after(() => { global.fetch = fetchAntes; gravarConfig({}); });
  const b = gemini.montarBody({ history: [], tools: [], systemInstruction: 's', pensamento: { thinkingLevel: 'low' }, respostaJson: N.ESQUEMA_CONSELHEIRO });
  assert.deepEqual(b.generationConfig, { thinkingConfig: { thinkingLevel: 'low' }, responseMimeType: 'application/json', responseSchema: N.ESQUEMA_CONSELHEIRO });
  assert.equal(b.tools, undefined, 'o conselho pergunta sem ferramentas');
  assert.equal(gemini.montarBody({ history: [], tools: [] }).generationConfig, undefined, 'sem pensamento e sem esquema, nada');
  assert.equal(gemini.montarBody({ history: [], tools: [], respostaJson: [1] }).generationConfig, undefined, 'só um objeto vira esquema');
  assert.deepEqual(gemini.montarBody({ history: [], tools: [], pensamento: { thinkingBudget: 1024 } }).generationConfig, { thinkingConfig: { thinkingBudget: 1024 } }, 'o pensamento sozinho continua igual');

  gravarConfig({ pensamento: 'baixo' });
  const corpos = [];
  global.fetch = async (url, o) => { corpos.push(JSON.parse(o.body)); return respostaOk(); };
  const pergunta = (extra) => gemini.chatWithTools({ history: [{ role: 'user', parts: [{ text: 'avalie' }] }], systemInstruction: 's', tools: [], ...extra });
  assert.equal((await pergunta({ respostaJson: N.ESQUEMA_RELATOR })).text(), '{"ok":true}');
  assert.equal(corpos[0].generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(corpos[0].generationConfig.responseSchema, JSON.parse(JSON.stringify(N.ESQUEMA_RELATOR)));
  assert.deepEqual(corpos[0].generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  assert.equal(corpos[0].tools, undefined);

  // o modelo não tem o modo JSON: o mesmo pedido, uma vez, sem o esquema (o pensamento continua; o formato vai escrito)
  corpos.length = 0;
  let vez = 0;
  global.fetch = async (url, o) => { corpos.push(JSON.parse(o.body)); vez++; return vez === 1 ? recusa400('JSON mode is not enabled for this model') : respostaOk('{"x":1}'); };
  assert.equal((await pergunta({ respostaJson: N.ESQUEMA_CONSELHEIRO })).text(), '{"x":1}');
  assert.equal(corpos.length, 2);
  assert.equal(corpos[1].generationConfig.responseSchema, undefined);
  assert.equal(corpos[1].generationConfig.responseMimeType, undefined);
  assert.deepEqual(corpos[1].generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  assert.deepEqual(corpos[1].contents, corpos[0].contents);

  // outro 400 não se repete; sem esquema, uma recusa que fala de JSON também não
  let n = 0;
  global.fetch = async () => { n++; return recusa400('contents is required'); };
  await assert.rejects(() => pergunta({ respostaJson: N.ESQUEMA_CONSELHEIRO }), /contents is required/);
  assert.equal(n, 1);
  n = 0;
  global.fetch = async () => { n++; return recusa400('Invalid JSON payload received.'); };
  await assert.rejects(() => pergunta({}), /Invalid JSON payload/);
  assert.equal(n, 1);
  assert.equal(gemini.recusouJson(Object.assign(new Error('response_schema is not supported'), { status: 400 })), true);
  assert.equal(gemini.recusouJson(Object.assign(new Error('JSON mode'), { status: 500 })), false);
  assert.equal(gemini.recusouJson(null), false);

  // parado no meio: nada de repetir
  n = 0;
  const ctrl = new AbortController();
  global.fetch = async () => { n++; ctrl.abort(); return recusa400('JSON mode is not enabled for this model'); };
  await assert.rejects(() => pergunta({ respostaJson: N.ESQUEMA_CONSELHEIRO, signal: ctrl.signal }));
  assert.equal(n, 1, 'depois do "Parar", nenhum pedido a mais');
});

test('conselho no Node: cada pergunta vai sem ferramentas, com o esquema, a instrução do conselheiro e as regras; o híbrido com a chave vai para a nuvem', async () => {
  const pedidos = [];
  const chat = async (o) => { pedidos.push(o); return { text: () => (o.respostaJson === N.ESQUEMA_RELATOR ? relator() : opiniao(6)) }; };
  const eventos = [];
  const r = await conselho.avaliar({ ideia: IDEIA, pedido: { objetivo: 'negocio', recursos: 'R$ 2 mil' }, chat, aoEvento: (ev) => eventos.push(ev), loadConfig: () => ({ provider: 'hybrid', apiKey: 'K' }) });
  assert.equal(r.recusa, false);
  assert.equal(r.veredito, 'testar-antes');
  assert.equal(pedidos.length, 6);
  for (const p of pedidos) {
    assert.deepEqual(p.tools, [], 'nunca com ferramentas: o conselho só opina');
    assert.equal(p.modelName, '@cloud', 'o modelo do aparelho pode nem estar instalado: como o site');
    assert.equal(p.history.length, 1);
    assert.equal(p.history[0].role, 'user');
    assert.ok(p.history[0].parts[0].text.includes('⟦'), 'a ideia vai delimitada, como dado');
    assert.ok(p.signal && typeof p.signal.aborted === 'boolean', 'cada pergunta leva o sinal do prazo e do "Parar"');
    assert.equal(typeof p.onAviso, 'function');
    assert.ok(p.systemInstruction.includes(REGRAS), 'as regras de conduta vão em toda pergunta');
  }
  assert.equal(pedidos.filter((p) => p.respostaJson === N.ESQUEMA_CONSELHEIRO).length, 5);
  assert.equal(pedidos[5].respostaJson, N.ESQUEMA_RELATOR, 'o relator por último, com o esquema dele');
  assert.equal(new Set(pedidos.slice(0, 5).map((p) => p.systemInstruction)).size, 5, 'cada conselheiro com a sua lente');
  assert.deepEqual(eventos.map((e) => e.etapa), ['inicio', 'conselheiro', 'conselheiro', 'conselheiro', 'conselheiro', 'conselheiro', 'relator']);

  // fora do híbrido (ou sem a chave da nuvem), o roteador decide; um modelo pedido vale
  pedidos.length = 0;
  await conselho.avaliar({ ideia: IDEIA, chat, loadConfig: () => ({ provider: 'gemini', apiKey: 'K' }) });
  assert.ok(pedidos.every((p) => !('modelName' in p)));
  pedidos.length = 0;
  await conselho.avaliar({ ideia: IDEIA, chat, modelName: 'gemini-3.6-pro', loadConfig: () => ({ provider: 'hybrid', apiKey: 'K' }) });
  assert.ok(pedidos.every((p) => p.modelName === 'gemini-3.6-pro'));
  assert.equal(conselho.modeloDoConselho({ provider: 'hybrid', apiKey: '' }), undefined);
  assert.equal(conselho.modeloDoConselho({}), undefined, 'sem a chave, o roteador decide');
  assert.equal(conselho.modeloDoConselho({ apiKey: 'K' }), '@cloud', 'o padrão é o híbrido');
});

test('conselho no Node: o modo solo e o code-ia não têm um modelo que escreva; no aparelho, um conselheiro por vez com mais prazo', async () => {
  let perguntas = 0;
  const chat = async (o) => { perguntas++; return { text: () => (o.respostaJson === N.ESQUEMA_RELATOR ? relator() : opiniao(5)) }; };
  await assert.rejects(() => conselho.avaliar({ ideia: IDEIA, chat, loadConfig: () => ({ modoSolo: true, provider: 'code-ia' }) }), (e) => e.status === 409 && e.fatal === true && /modo solo/.test(e.message) && /gemini-code solo off/.test(e.message));
  await assert.rejects(() => conselho.avaliar({ ideia: IDEIA, chat, loadConfig: () => ({ provider: 'code-ia' }) }), (e) => e.status === 409 && /code-ia só responde o que já tem guardado/.test(e.message));
  assert.equal(perguntas, 0, 'recusado antes de perguntar');

  // o modelo do aparelho (llama.cpp): um de cada vez (ele atende um pedido por vez) e 5 minutos por pergunta
  const vistos = [];
  let rodando = 0;
  let maximo = 0;
  const lento = async (o) => {
    rodando++;
    maximo = Math.max(maximo, rodando);
    await new Promise((r) => setTimeout(r, 5));
    rodando--;
    vistos.push(o.modelName);
    return { text: () => (o.respostaJson === N.ESQUEMA_RELATOR ? relator() : opiniao(5)) };
  };
  const r = await conselho.avaliar({ ideia: IDEIA, chat: lento, loadConfig: () => ({ provider: 'llamacpp' }) });
  assert.equal(r.recusa, false);
  assert.equal(maximo, 1);
  assert.equal(vistos.length, 6);
  assert.equal(conselho.PRAZO_LOCAL_MS, 300000);
  // na nuvem, até três ao mesmo tempo
  rodando = 0;
  maximo = 0;
  await conselho.avaliar({ ideia: IDEIA, chat: lento, loadConfig: () => ({ provider: 'gemini', apiKey: 'K' }) });
  assert.equal(maximo, N.CONCORRENCIA);
});

test('conselho no Node: o aviso do modelo trocado aparece uma vez só; a chave recusada para o conselho na hora', async () => {
  const avisos = [];
  const chat = async (o) => {
    o.onAviso('gemini-3.6-flash sem cota hoje: continuando com gemini-3.6-flash-lite.');
    o.onAviso('');
    return { text: () => (o.respostaJson === N.ESQUEMA_RELATOR ? relator() : opiniao(7)) };
  };
  await conselho.avaliar({ ideia: IDEIA, chat, aoAviso: (t) => avisos.push(t), loadConfig: () => ({ provider: 'gemini', apiKey: 'K' }) });
  assert.deepEqual(avisos, ['gemini-3.6-flash sem cota hoje: continuando com gemini-3.6-flash-lite.']);
  // quem mostra o aviso e dá erro não derruba o conselho
  const r = await conselho.avaliar({ ideia: IDEIA, chat, aoAviso: () => { throw new Error('tela'); }, loadConfig: () => ({ provider: 'gemini', apiKey: 'K' }) });
  assert.equal(r.recusa, false);

  // a chave recusada: um erro que nenhum conselheiro resolve — para no primeiro (um de cada vez para contar)
  let n = 0;
  const chave = async () => { n++; throw Object.assign(new Error('API key not valid'), { status: 400, trocarChave: true, paraPessoa: 'A chave do Gemini foi recusada.' }); };
  await assert.rejects(() => conselho.avaliar({ ideia: IDEIA, chat: chave, concorrencia: 1, loadConfig: () => ({ provider: 'gemini', apiKey: 'K' }) }), (e) => e.trocarChave === true);
  assert.equal(n, 1);
  // quem decide o que para tudo
  const f = conselho.fatalNoNode;
  assert.equal(f(Object.assign(new Error('x'), { status: 403 })), true);
  assert.equal(f(Object.assign(new Error('x'), { quotaExceeded: true, status: 429 })), true, 'a cota que acabou em todos os modelos');
  assert.equal(f(Object.assign(new Error('x'), { status: 429 })), false, 'um 429 de minuto: os outros conselheiros ainda tentam');
  assert.equal(f(Object.assign(new Error('x'), { status: 408 })), false);
  assert.equal(f(Object.assign(new Error('x'), { status: 503 })), false);
  assert.equal(f(new Error('rede')), false);
  assert.equal(f(null), false);
});

// ---------------------------------------------------------------------------
// O site
// ---------------------------------------------------------------------------
function pedir(porta, caminho, { metodo = 'POST', corpo, token } = {}) {
  return new Promise((resolve, reject) => {
    const dados = corpo === undefined ? null : Buffer.from(JSON.stringify(corpo));
    const req = http.request({
      host: '127.0.0.1', port: porta, path: caminho, method: metodo,
      headers: { host: `127.0.0.1:${porta}`, ...(dados ? { 'content-type': 'application/json', 'content-length': dados.length } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    }, (res) => {
      const partes = [];
      res.on('data', (d) => partes.push(d));
      res.on('end', () => resolve({ status: res.statusCode, corpo: Buffer.concat(partes).toString('utf8'), headers: res.headers }));
    });
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}
const linhas = (r) => r.corpo.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));

async function abrirSite(t, extra = {}) {
  const site = require('../src/site/servidor');
  const { criarStore } = require('../src/conversas');
  const pasta = fs.mkdtempSync(path.join(HOME, 'site-'));
  const token = 'c'.repeat(32);
  const conversados = [];
  const s = site.criarServidorSite({
    token, pasta, conversas: criarStore({ pasta: path.join(pasta, 'conversas') }), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    filtroPalavroesLigado: () => true,
    conversar: async (texto, op) => {
      conversados.push(texto);
      op.onText('Combinado.');
      return { texto: 'Combinado.', historico: [...op.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Combinado.' }] }] };
    },
    ...extra,
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  return { s, porta, token, conversados, api: (caminho, corpo) => pedir(porta, caminho, { token, corpo }) };
}

test('conselho no site: o andamento chega à página, o veredito entra na conversa (com o título) e o histórico mostra só "Conselho: <ideia>"', async (t) => {
  const chamadas = [];
  const { api, conversados } = await abrirSite(t, {
    conselho: async (o) => {
      chamadas.push(o);
      // o núcleo de verdade, com uma IA de mentira (uma das opiniões tem um palavrão: o que aparece sai sem ele)
      return N.reunir({
        ideia: o.ideia, pedido: o.pedido, conversa: o.conversa, aoEvento: o.aoEvento, signal: o.signal,
        perguntar: async ({ esquema, papel }) => (esquema === N.ESQUEMA_RELATOR ? relator('vale-com-mudancas') : opiniao(papel === 'cetico' ? 5 : 7, papel === 'mercado' ? { resumo: 'Essa porra de margem é apertada.' } : {})),
      });
    },
  });
  // uma conversa antes: o conselho recebe as falas como contexto (e a fala dele não é a opinião do conselho)
  assert.equal((await api('/api/conversa', { texto: 'Estou pensando em vender marmitas.' })).status, 200);
  const r = await api('/api/conversa', { texto: IDEIA, conselho: { objetivo: 'negocio', recursos: 'R$ 2 mil e uma bicicleta', publico: 'quem trabalha no centro' }, ultra: true, melhorar: true, ateTerminar: true });
  assert.equal(r.status, 200, r.corpo);
  const evs = linhas(r);
  assert.equal(chamadas.length, 1);
  assert.equal(conversados.length, 1, 'o conselho não passa pelo agente (nem pelo Ultra, nem pelo melhorar)');
  assert.deepEqual(chamadas[0].pedido, { objetivo: 'negocio', recursos: 'R$ 2 mil e uma bicicleta', publico: 'quem trabalha no centro' });
  assert.equal(chamadas[0].ideia, IDEIA);
  assert.deepEqual(chamadas[0].conversa.map((m) => m.quem), ['voce', 'agente']);
  assert.ok(evs.every((e) => e.tipo !== 'melhorado'), 'o conselho não melhora o pedido');
  const estados = evs.filter((e) => e.tipo === 'estado').map((e) => e.texto);
  assert.equal(estados[0], 'O conselho está avaliando a sua ideia (0 de 5 já opinaram)…');
  assert.ok(estados.includes('O conselho está avaliando a sua ideia (5 de 5 já opinaram)…'));
  assert.equal(estados.at(-1), 'O relator está juntando as opiniões no veredito…');
  const doConselho = evs.filter((e) => e.tipo === 'conselho');
  assert.deepEqual(doConselho[0], { tipo: 'conselho', etapa: 'inicio', conselheiros: N.CONSELHEIROS.map((c) => ({ id: c.id, nome: c.nome, emoji: c.emoji })) });
  assert.deepEqual(doConselho.slice(1, 6).map((e) => e.id).sort(), N.CONSELHEIROS.map((c) => c.id).sort());
  assert.ok(doConselho.slice(1, 6).every((e) => e.etapa === 'conselheiro' && e.estado === 'pronto' && typeof e.nota === 'number'));
  assert.deepEqual(doConselho[6], { tipo: 'conselho', etapa: 'relator' });
  const resposta = evs.find((e) => e.tipo === 'resposta');
  assert.match(resposta.texto, /^## 👥 Conselho: ✅ Vale, com mudanças|^## 👥 Conselho: /);
  assert.match(resposta.texto, /\| Conselheiro \| Nota \| Em resumo \|/);
  assert.match(resposta.texto, /\| Essa \S+ de margem é apertada\. \|/, 'a opinião do mercado está na tabela...');
  assert.doesNotMatch(resposta.texto, /porra/, '...sem o palavrão: o que aparece passa pelo filtro');
  const conversa = evs.find((e) => e.tipo === 'conversa');
  assert.ok(conversa && conversa.id, 'a conversa ficou guardada');
  assert.equal(evs.at(-1).tipo, 'fim');

  // o histórico: a fala é "Conselho: <ideia>" (o objetivo vai depois da marca, fora da tela) e o veredito é do modelo
  const h = JSON.parse((await api('/api/historico', {})).corpo);
  const voce = h.mensagens.filter((m) => m.quem === 'voce').map((m) => m.texto);
  assert.deepEqual(voce, ['Estou pensando em vender marmitas.', `${N.PREFIXO}${IDEIA}`]);
  const agente = h.mensagens.filter((m) => m.quem === 'agente').map((m) => m.texto);
  assert.ok(agente[1].startsWith(N.TITULO));
  assert.doesNotMatch(agente[1], /porra/);
  // a conversa continua com o agente: ele recebe o histórico com o pedido inteiro (a marca e o objetivo)
  await api('/api/conversa', { texto: 'E se eu cobrar R$ 25?' });
  assert.equal(conversados.at(-1), 'E se eu cobrar R$ 25?');
  // um conselho novo não se ancora no veredito anterior
  await api('/api/conversa', { texto: IDEIA, conselho: true });
  const textos = chamadas[1].conversa.map((m) => m.texto);
  assert.ok(textos.includes(`${N.PREFIXO}${IDEIA}`));
  assert.equal(N.contextoDaConversa(chamadas[1].conversa).includes(N.TITULO), false, 'o veredito de antes fica fora do contexto');
  const lista = JSON.parse((await api('/api/conversas/lista', {})).corpo);
  assert.equal(lista.conversas[0].titulo, 'Estou pensando em vender marmitas.', 'a conversa que já existia guarda o título dela');
});

test('conselho no site: a conversa que começa no conselho tem o título "Conselho: ..."; parar no meio não guarda nada', async (t) => {
  let liberar = null;
  const { api, porta, token } = await abrirSite(t, {
    conselho: async (o) => N.reunir({
      ideia: o.ideia, pedido: o.pedido, aoEvento: o.aoEvento, signal: o.signal, concorrencia: 1,
      perguntar: async ({ esquema, signal }) => {
        if (liberar) await new Promise((resolve, reject) => { liberar.push(resolve); signal.addEventListener('abort', () => reject(Object.assign(new Error('parado'), { name: 'AbortError' })), { once: true }); });
        return esquema === N.ESQUEMA_RELATOR ? relator() : opiniao(6);
      },
    }),
  });
  const r = await api('/api/conversa', { texto: `  ${IDEIA}  `, conselho: {} });
  assert.equal(r.status, 200, r.corpo);
  const lista = JSON.parse((await api('/api/conversas/lista', {})).corpo);
  assert.equal(lista.conversas.length, 1);
  assert.match(lista.conversas[0].titulo, /^Conselho: Vender marmitas fit/);

  // parar no meio: a resposta diz "interrompido", nada entra na conversa e a próxima pergunta funciona
  await api('/api/limpar', {});
  liberar = [];
  const emCurso = pedir(porta, '/api/conversa', { token, corpo: { texto: IDEIA, conselho: true } });
  while (!liberar.length) await new Promise((x) => setTimeout(x, 5));
  const ocupado = await api('/api/conversa', { texto: IDEIA, conselho: true });
  assert.equal(ocupado.status, 409, 'um conselho (ou uma conversa) de cada vez');
  assert.equal((await api('/api/parar', {})).status, 200);
  const parado = linhas(await emCurso);
  assert.deepEqual(parado.find((e) => e.tipo === 'resposta'), { tipo: 'resposta', texto: '', interrompido: true });
  assert.ok(!parado.some((e) => e.tipo === 'erro' || e.tipo === 'conversa'));
  const h = JSON.parse((await api('/api/historico', {})).corpo);
  assert.deepEqual(h.mensagens, [], 'parado: nada entra na conversa');
  assert.equal(h.ocupado, false);
  liberar = null;
  assert.equal((await api('/api/conversa', { texto: IDEIA, conselho: true })).status, 200);
});

test('conselho no site: o pedido é conferido antes de tudo (e antes do cofre); os erros chegam como erro, com a chave quando é ela', async (t) => {
  let chamou = 0;
  let falha = null;
  const { api } = await abrirSite(t, {
    conselho: async (o) => {
      chamou++;
      if (falha) throw falha;
      return N.reunir({ ideia: o.ideia, pedido: o.pedido, perguntar: async ({ esquema }) => (esquema === N.ESQUEMA_RELATOR ? relator() : opiniao(6)) });
    },
  });
  const ruins = [
    [{ texto: 'ideia curta', conselho: true }, /^conselho: conte um pouco mais da ideia/],
    [{ texto: IDEIA, conselho: { objetivo: 'ficar-rico' } }, /^conselho: objetivo desconhecido/],
    [{ texto: IDEIA, conselho: { nota: 10 } }, /^conselho: campo desconhecido no pedido ao conselho: nota/],
    [{ texto: IDEIA, conselho: 'sim' }, /^conselho: pedido ao conselho inválido/],
    [{ texto: IDEIA, conselho: { recursos: 'x'.repeat(N.MAX_RECURSOS + 1) } }, /passou de 300 caracteres/],
    [{ texto: `${IDEIA} ${'muito '.repeat(600)}`, conselho: true }, /^conselho: a ideia passou de 3000 caracteres/],
    [{ texto: IDEIA, conselho: true, estudo: { nivel: 'medio' } }, /sem o que está aberto em outra página/],
    [{ texto: IDEIA, conselho: true, xadrez: { lances: [] } }, /sem o que está aberto em outra página/],
    [{ texto: IDEIA, conselho: { recursos: `a chave ${'AI'}za${'Sy'}${'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r'}` } }, /tire a chave dos campos/],
  ];
  for (const [corpo, motivo] of ruins) {
    const r = await api('/api/conversa', corpo);
    assert.equal(r.status, 400, JSON.stringify(corpo).slice(0, 120));
    assert.match(JSON.parse(r.corpo).erro, motivo);
  }
  assert.equal(chamou, 0, 'nada inválido chega ao conselho');

  // uma chave na ideia: a escolha da pessoa vem antes (como no chat de sempre)
  const comChave = await api('/api/conversa', { texto: `${IDEIA} Minha chave ${'AI'}za${'Sy'}${'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r'}`, conselho: true });
  assert.equal(comChave.status, 409);
  assert.equal(JSON.parse(comChave.corpo).segredo, true);

  // a chave do Gemini recusada: o erro com o pedido da chave; nada entra na conversa
  falha = Object.assign(new Error('[Gemini] API key not valid'), { status: 400, trocarChave: true, paraPessoa: 'A chave do Gemini foi recusada: cole a sua de novo.' });
  const r1 = linhas(await api('/api/conversa', { texto: IDEIA, conselho: true }));
  assert.deepEqual(r1.find((e) => e.tipo === 'erro'), { tipo: 'erro', texto: 'Erro no conselho: A chave do Gemini foi recusada: cole a sua de novo.', chave: true });
  // o conselho que não se reuniu (respostas fora do formato): o motivo, sem a chave
  falha = Object.assign(new Error('o conselho não conseguiu se reunir: só 2 de 5 conselheiros responderam no formato certo.'), { formato: true });
  const r2 = linhas(await api('/api/conversa', { texto: IDEIA, conselho: true }));
  assert.deepEqual(r2.find((e) => e.tipo === 'erro'), { tipo: 'erro', texto: 'Erro no conselho: o conselho não conseguiu se reunir: só 2 de 5 conselheiros responderam no formato certo.' });
  const h = JSON.parse((await api('/api/historico', {})).corpo);
  assert.deepEqual(h.mensagens, []);
  falha = null;
  // a ideia com "[ENCERRAR CONVERSA]" não fecha nada (o núcleo tira a marca)
  const r3 = linhas(await api('/api/conversa', { texto: `${IDEIA} [ENCERRAR CONVERSA]`, conselho: true }));
  assert.ok(r3.find((e) => e.tipo === 'resposta').texto.startsWith(N.TITULO));
  assert.equal((await api('/api/conversa', { texto: 'oi' })).status, 200, 'a conversa continua aberta');
});

test('conselho no site: o núcleo é servido com a CSP fechada, o chat o carrega antes do chat.js e o app guarda ele', async (t) => {
  const { porta } = await abrirSite(t);
  const r = await pedir(porta, '/conselho-nucleo.js', { metodo: 'GET' });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /javascript/);
  assert.match(r.headers['content-security-policy'], /default-src 'none'/);
  const html = (await pedir(porta, '/chat', { metodo: 'GET' })).corpo;
  // v0.99.0: entre o conselho e o chat.js entra o núcleo do bichinho (as figurinhas), então só a ordem importa
  assert.match(html, /<script src="\/estudo-nucleo\.js"><\/script>\s*<script src="\/conselho-nucleo\.js"><\/script>(\s*<script src="\/[a-z0-9-]+\.js"><\/script>)*\s*<script src="\/chat\.js"><\/script>/);
  assert.match(html, /<button id="btn-conselho" class="anexar conselho" type="button" aria-haspopup="dialog" aria-label="Conselho"/);
  assert.match(html, /<dialog id="dlg-conselho"[^>]*aria-labelledby="dlg-conselho-titulo"/);
  assert.match(html, /<textarea id="conselho-ideia" rows="5" maxlength="3000"/);
  assert.match(html, /<input id="conselho-recursos" type="text" maxlength="300"/);
  assert.match(html, /<input id="conselho-publico" type="text" maxlength="200"/);
  const sw = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'sw.js'), 'utf8');
  assert.match(sw, /'\/conselho-nucleo\.js'/);
  const js = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'chat.js'), 'utf8');
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  // a versão web: a mesma marca do pedido (a conversa aparece em toda página, e só o chat carrega o núcleo), e o núcleo
  // vai no build (o chat o carrega) e no service worker dela
  const webApi = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', 'publico', 'web-api.js'), 'utf8');
  const marca = /const MARCA_CONSELHO = '([^']*)';/.exec(webApi);
  assert.ok(marca, 'a marca do conselho na web-api.js');
  assert.equal(marca[1].replace(/\\n/g, '\n'), N.MARCA_CONSELHO);
  const wc = require('../src/webCommands');
  const web = wc.arquivosDaWeb();
  assert.ok(Object.prototype.hasOwnProperty.call(web, 'conselho-nucleo.js'));
  assert.match(web['sw.js'], /"\/conselho-nucleo\.js"/);
  // v0.103.0: na web os scripts são "defer" (baixam juntos e rodam na mesma ordem)
  assert.match(web['index.html'], /<script defer src="\/conselho-nucleo\.js"><\/script>(\s*<script defer src="\/[a-z0-9-]+\.js"><\/script>)*\s*<script defer src="\/chat\.js"><\/script>/);
});

test('conselho no site (v0.90.0): "Avaliar de novo" — a nota de antes é a que o servidor calculou, só com o veredito ainda na conversa e o mesmo objetivo; o evento "veredito" leva só as mudanças e as perguntas', async (t) => {
  let nota = 5;
  const vistos = [];
  const { api } = await abrirSite(t, {
    conselho: async (o) => {
      vistos.push(o);
      return N.reunir({
        ideia: o.ideia, pedido: o.pedido, conversa: o.conversa, aoEvento: o.aoEvento, signal: o.signal,
        perguntar: async ({ esquema }) => (esquema === N.ESQUEMA_RELATOR ? relator('testar-antes') : opiniao(nota)),
      });
    },
  });
  const negocio = { objetivo: 'negocio' };
  const resposta = (r) => linhas(r).find((e) => e.tipo === 'resposta').texto;
  const ANTES = /\*\*Antes das mudanças:\*\*/;
  // "conselhoDeNovo" é true ou false (conferido antes de chamar o conselho)
  let r = await api('/api/conversa', { texto: IDEIA, conselho: negocio, conselhoDeNovo: 'sim' });
  assert.equal(r.status, 400);
  assert.equal(JSON.parse(r.corpo).erro, 'conselho: "conselhoDeNovo" é true ou false');
  assert.equal(vistos.length, 0);

  // "de novo" sem um conselho antes: nada de "antes"; o evento "veredito" vem antes da resposta, só com as duas listas
  r = await api('/api/conversa', { texto: IDEIA, conselho: negocio, conselhoDeNovo: true });
  let evs = linhas(r);
  assert.doesNotMatch(evs.find((e) => e.tipo === 'resposta').texto, ANTES);
  const iVeredito = evs.findIndex((e) => e.tipo === 'conselho' && e.etapa === 'veredito');
  assert.deepEqual(evs[iVeredito], { tipo: 'conselho', etapa: 'veredito', mudancas: ['começar com um prédio'], perguntas: ['qual o preço?'] });
  assert.ok(iVeredito < evs.findIndex((e) => e.tipo === 'resposta'));

  // com o veredito na conversa e o mesmo objetivo: a nota de antes aparece ao lado (a nova é do conselho novo)
  nota = 7;
  const comMudanca = N.ideiaComMudancas({ ideia: IDEIA, mudancas: ['começar com um prédio'], perguntas: ['qual o preço?'], respostas: ['R$ 25'] }).texto;
  r = await api('/api/conversa', { texto: comMudanca, conselho: negocio, conselhoDeNovo: true });
  let md = resposta(r);
  assert.match(md, /\*\*Antes das mudanças:\*\* 5 de 10 \(🧪 Teste antes de investir\) → \*\*agora:\*\* 7 de 10 \(\+2\)/);
  assert.match(md, /a nota subir não prova que vai dar certo/);
  assert.equal(vistos.at(-1).ideia, comMudanca);
  assert.equal(N.contextoDaConversa(vistos.at(-1).conversa).includes('Antes das mudanças'), false, 'o conselho novo não vê a nota de antes');
  assert.equal(N.contextoDaConversa(vistos.at(-1).conversa).includes(N.TITULO), false, 'nem o veredito de antes');
  // sem "conselhoDeNovo", nada de "antes" (um conselho comum)
  r = await api('/api/conversa', { texto: IDEIA, conselho: negocio });
  assert.doesNotMatch(resposta(r), ANTES);
  // outro objetivo muda os pesos: as notas não se comparam
  nota = 4;
  r = await api('/api/conversa', { texto: IDEIA, conselho: { objetivo: 'pessoal' }, conselhoDeNovo: true });
  assert.doesNotMatch(resposta(r), ANTES);
  // uma conversa nova não tem o veredito: nada de "antes"
  await api('/api/limpar', {});
  r = await api('/api/conversa', { texto: IDEIA, conselho: { objetivo: 'pessoal' }, conselhoDeNovo: true });
  assert.doesNotMatch(resposta(r), ANTES);
  // a nota que cai também aparece, com o aviso
  nota = 3;
  r = await api('/api/conversa', { texto: IDEIA, conselho: { objetivo: 'pessoal' }, conselhoDeNovo: true });
  md = resposta(r);
  assert.match(md, /\*\*Antes das mudanças:\*\* 4 de 10 \(.+\) → \*\*agora:\*\* 3 de 10 \(-1\)/);
  assert.match(md, /A nota caiu/);
  // o histórico guarda o veredito com a linha "antes" (é o que a pessoa viu)
  const h = JSON.parse((await api('/api/historico', {})).corpo);
  assert.match(h.mensagens.filter((m) => m.quem === 'agente').at(-1).texto, /Antes das mudanças/);
});

test('conselho no site (v0.91.0): o "Avaliar de novo" volta depois de recarregar e num servidor novo ao reabrir a conversa; limpar e trocar de aliado tiram', async (t) => {
  const { criarStore } = require('../src/conversas');
  const store = criarStore({ pasta: fs.mkdtempSync(path.join(HOME, 'conselho-memoria-')) });
  let nota = 5;
  const conselhoFalso = async (o) => N.reunir({
    ideia: o.ideia, pedido: o.pedido, conversa: o.conversa, aoEvento: o.aoEvento, signal: o.signal,
    perguntar: async ({ esquema }) => (esquema === N.ESQUEMA_RELATOR ? relator('testar-antes') : opiniao(nota)),
  });
  const conversar = async (texto, op) => ({ texto: 'ok', historico: [...op.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] });
  const aliados = { listar: () => [{ nome: 'treinador', descricao: '' }], abrir: (nome) => ({ nome, conversar, sugestoes: [] }) };
  const negocio = { objetivo: 'negocio' };
  const ANTES = /\*\*Antes das mudanças:\*\* 5 de 10 \(🧪 Teste antes de investir\) → \*\*agora:\*\* 7 de 10 \(\+2\)/;
  const historico = async (api) => JSON.parse((await api('/api/historico', {})).corpo);

  // o servidor de antes: um conselho; o histórico (o que a página lê ao recarregar) manda o botão, no índice do veredito
  const a = await abrirSite(t, { conversas: store, conselho: conselhoFalso, aliados });
  await a.api('/api/conversa', { texto: 'oi' });
  await a.api('/api/conversa', { texto: IDEIA, conselho: negocio });
  let h = await historico(a.api);
  assert.deepEqual(h.conselhoDeNovo, { indice: 3, ideia: IDEIA, pedido: { objetivo: 'negocio', recursos: '', publico: '' }, mudancas: ['começar com um prédio'], perguntas: ['qual o preço?'] });
  assert.match(h.mensagens[h.conselhoDeNovo.indice].texto, /^## 👥 Conselho/);
  // uma conversa depois do veredito não tira o botão (ele continua debaixo do veredito)
  await a.api('/api/conversa', { texto: 'e agora?' });
  h = await historico(a.api);
  assert.equal(h.conselhoDeNovo.indice, 3);
  const id = h.conversa.id;
  assert.equal(store.abrir(id).conselho.nota, 5, 'a memória foi guardada com a conversa');

  // um servidor novo (o site reiniciado): a conversa nova não tem o botão; reabrir a antiga traz ele e a nota de antes
  const b = await abrirSite(t, { conversas: store, conselho: conselhoFalso, aliados });
  assert.equal((await historico(b.api)).conselhoDeNovo, undefined);
  assert.equal((await b.api('/api/conversas/abrir', { id })).status, 200);
  h = await historico(b.api);
  assert.equal(h.conselhoDeNovo.indice, 3);
  nota = 7;
  const comMudanca = N.ideiaComMudancas({ ideia: IDEIA, mudancas: h.conselhoDeNovo.mudancas, perguntas: h.conselhoDeNovo.perguntas, respostas: ['R$ 25'] }).texto;
  let r = await b.api('/api/conversa', { texto: comMudanca, conselho: negocio, conselhoDeNovo: true });
  assert.match(linhas(r).find((e) => e.tipo === 'resposta').texto, ANTES, 'a nota de antes veio do que estava guardado');
  h = await historico(b.api);
  assert.equal(h.conselhoDeNovo.indice, 7, 'agora o botão é o do veredito novo');
  assert.equal(h.conselhoDeNovo.ideia, comMudanca);
  assert.equal(store.abrir(id).conselho.nota, 7);

  // limpar começa outra conversa: nada de botão; reabrir traz de novo
  await b.api('/api/limpar', {});
  assert.equal((await historico(b.api)).conselhoDeNovo, undefined);
  await b.api('/api/conversas/abrir', { id });
  assert.equal((await historico(b.api)).conselhoDeNovo.indice, 7);
  // trocar de aliado também começa outra conversa
  assert.equal((await b.api('/api/aliado', { nome: 'treinador' })).status, 200);
  assert.equal((await historico(b.api)).conselhoDeNovo, undefined);
  // uma memória plantada no arquivo que não bate com o veredito da conversa não vira botão nem nota de antes
  const c = store.abrir(id);
  fs.writeFileSync(path.join(store.pasta(), `${id}.json`), JSON.stringify({ ...c, conselho: { ...c.conselho, md: 'outro texto' } }));
  await b.api('/api/aliado', { nome: null });
  await b.api('/api/conversas/abrir', { id });
  assert.equal((await historico(b.api)).conselhoDeNovo, undefined);
  nota = 7;
  r = await b.api('/api/conversa', { texto: comMudanca, conselho: negocio, conselhoDeNovo: true });
  assert.doesNotMatch(linhas(r).find((e) => e.tipo === 'resposta').texto, /Antes das mudanças/);
});
