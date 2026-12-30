'use strict';
// v0.73.0: "gemini-code testar" e o "Testar tudo" da página Chaves (src/testeReal.js). O que precisa valer:
//   - cada parte diz o que funcionou e o que não, com o conserto (a internet, a chave, o modelo, o Ultra, o Google, o
//     tempo, o Termux:API, a notificação, as rotinas e a mídia), na ordem, cada linha assim que sai;
//   - só o endereço fixo do Gemini, a chave no cabeçalho (nunca na URL), sem seguir redirecionamento e com prazo;
//   - nunca uma chave, um token ou um controle de terminal na saída (nem quando o Google devolve a chave no erro);
//   - sem internet, o resto da rede nem é tentado; uma etapa que trava vira "não terminou" (e o que ela disser depois é
//     ignorado); sem --ultra/--notificar/--sem-gerar, o que gasta ou incomoda não acontece;
//   - o site: um teste por vez, só com o token, e a resposta só tem textos limpos.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-testar-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
// v0.100.0: as outras IAs entram pelo config do teste (nunca por uma variável do ambiente de quem roda a suíte)
const AMBIENTES_IAS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY'];
for (const v of AMBIENTES_IAS) delete process.env[v];
delete process.env.GEMINI_CODE_SOLO;

const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/testeReal');
const U = require('../src/ultra');
const S = require('../src/google/servicos');
const C = require('../src/google/conta');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const CHAVE = `AIza${'Sy0_-'.repeat(7)}`;
const ESC = String.fromCharCode(27);
const RLO = String.fromCharCode(0x202e);
const MODELOS = {
  models: [
    { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent', 'countTokens'] },
    { name: 'models/gemini-3.6-pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
  ],
};
const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, headers: new Headers(), text: async () => (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)), body: null });
const OK_TEXTO = { candidates: [{ content: { parts: [{ text: 'pensando...', thought: true }, { text: 'ok' }] }, finishReason: 'STOP' }] };

/** fetch de mentira: [regex, fn(url, init)] na ordem; o resto é "sem rede". */
function fetchFalso(rotas, pedidos) {
  return async (url, init = {}) => {
    pedidos.push({ url: String(url), init });
    for (const [re, fn] of rotas) if (re.test(String(url))) return fn(String(url), init);
    throw new TypeError('fetch failed');
  };
}
const contaFalsa = ({ configurado = true, conectado = true, servicos = ['gmail', 'agenda', 'tarefas', 'drive'], acesso = async () => 'ya29.TOKEN-QUE-NAO-SAI' } = {}) => ({
  estado: () => ({ configurado, conectado, servicos }), acesso,
});
/** O Google de mentira, por trás do criarApi de verdade (o token no cabeçalho, os hosts fixos). */
function googleFalso(pedidos, { falhar = {} } = {}) {
  return fetchFalso([
    [/\/labels\/INBOX/, () => (falhar.gmail ? resposta(falhar.gmail, {}) : resposta(200, { messagesUnread: 3, messagesTotal: 40 }))],
    [/\/calendarList/, () => (falhar.agenda ? resposta(falhar.agenda, {}) : resposta(200, { items: [{ id: 'eu@exemplo.com', primary: true, summary: 'Eu' }, { id: 'pt-br#holiday@group.v.calendar.google.com', selected: true, summary: 'Feriados' }, { id: 'escondida@group.calendar.google.com', hidden: true }] }))],
    [/\/users\/@me\/lists/, () => (falhar.tarefas ? resposta(falhar.tarefas, {}) : resposta(200, { items: [{ id: 'abcdefgh', title: 'Minhas tarefas' }] }))],
    [/\/drive\/v3\/files/, () => (falhar.drive ? resposta(falhar.drive, {}) : resposta(200, { files: [] }))],
  ], pedidos);
}

/** Tudo funcionando; `extra` troca as partes. */
function montar(extra = {}) {
  const pedidos = [];
  const pedidosGoogle = [];
  const notas = [];
  const vistos = [];
  let relogio = 0;
  const deps = {
    cfg: { apiKey: CHAVE, provider: 'hybrid', model: 'gemini-3.6-flash' },
    fetchFn: fetchFalso([
      [/\/v1beta\/models\?pageSize=200$/, () => resposta(200, MODELOS)],
      [/:generateContent$/, () => resposta(200, OK_TEXTO)],
    ], pedidos),
    agora: () => (relogio += 1250),
    testarPortal: async () => ({ resultado: 'ok', status: 204 }),
    modeloUltra: async () => 'gemini-3.6-pro',
    contaGoogle: () => contaFalsa(),
    criarApiGoogle: (conta) => S.criarApi(conta, { fetchFn: googleFalso(pedidosGoogle) }),
    criarTempo: () => ({ achar: async (nome) => ({ nome, lat: -23.55, lon: -46.63 }), previsao: async (c) => ({ cidade: c.nome, hoje: { max: 28, min: 18, chuva: 40, condicao: 'nublado' }, amanha: null, de: 0 }) }),
    checarMidia: async () => ({ ffmpeg: { encontrado: true, funciona: true, versao: '7.1' }, imagemagick: { encontrado: true, funciona: true, versao: '7.1.1-43' }, termuxApi: { termux: true, pacote: true, app: true } }),
    notificar: async (t, c) => { notas.push([t, c]); return 'enviada'; },
    estadoRotinas: () => ({ rodando: true, pid: 123 }),
    rotinasAtivas: () => 2,
    lerPropriedade: async () => 'encrypted',
    testarNavegador: async () => ({ encontrado: true, versao: 'HeadlessChrome/131.0.6778.85', bytes: 5321 }),
    plataforma: 'android',
    aoTestar: (r) => vistos.push(r),
    ...extra,
  };
  return { deps, pedidos, pedidosGoogle, notas, vistos };
}
const de = (lista, nome) => lista.find((r) => r.nome === nome);

test('tudo funcionando: cada parte, na ordem, saindo aos poucos; o que gasta ou incomoda só quando pedido', async () => {
  const m = montar();
  const lista = await T.testarTudo({}, m.deps);
  assert.deepEqual(lista.map((r) => [r.nome, r.estado]), [
    ['Internet', 'ok'], ['Chave do Gemini', 'ok'], ['Modelo de sempre', 'ok'], ['Modo Ultra', 'pulado'], ['Outras IAs', 'pulado'],
    ['Google Gmail', 'ok'], ['Google Agenda', 'ok'], ['Google Tarefas', 'ok'], ['Google Drive', 'ok'],
    ['Previsão do tempo', 'ok'], ['Termux:API', 'ok'], ['Notificação', 'pulado'], ['Serviço de rotinas', 'ok'], ['ffmpeg', 'ok'], ['ImageMagick', 'ok'],
    ['Navegador dos prints', 'ok'], ['Criptografia do celular', 'ok'], ['Chave guardada', 'aviso'],
  ]);
  assert.deepEqual(m.vistos, lista, 'cada linha foi mostrada assim que saiu, na mesma ordem');
  assert.match(de(lista, 'Chave do Gemini').texto, /o Google aceitou \(3 modelos liberados para ela\)/, 'só os que geram texto');
  assert.match(de(lista, 'Modelo de sempre').texto, /^gemini-3\.6-flash respondeu em 1,3 s$/);
  assert.match(de(lista, 'Modo Ultra').texto, /usa o gemini-3\.6-pro/);
  assert.match(de(lista, 'Modo Ultra').dica, /gemini-code testar --ultra/);
  assert.match(de(lista, 'Google Gmail').texto, /3 não lidos/);
  assert.match(de(lista, 'Google Agenda').texto, /2 agendas marcadas/, 'a escondida não conta');
  assert.match(de(lista, 'Previsão do tempo').texto, /^São Paulo hoje: 28° \/ 18°, nublado, chance de chuva: 40%$/);
  assert.match(de(lista, 'Notificação').dica, /--notificar/);
  assert.match(de(lista, 'Serviço de rotinas').texto, /ligado \(2 rotinas ativas\)/);
  assert.equal(m.notas.length, 0, 'sem --notificar, nenhuma notificação');
  // um pedido à lista e UMA resposta curtinha (o Ultra não gastou nada)
  assert.deepEqual(m.pedidos.map((p) => p.url.replace(T.API_GEMINI, '')), ['/models?pageSize=200', '/models/gemini-3.6-flash:generateContent']);
  for (const p of m.pedidos) {
    assert.ok(p.url.startsWith('https://generativelanguage.googleapis.com/v1beta/'), p.url);
    assert.ok(!p.url.includes(CHAVE), 'a chave nunca na URL');
    assert.equal(p.init.headers['x-goog-api-key'], CHAVE);
    assert.equal(p.init.redirect, 'error');
    assert.ok(p.init.signal, 'com prazo');
  }
  assert.deepEqual(JSON.parse(m.pedidos[1].init.body), { contents: [{ role: 'user', parts: [{ text: T.PEDIDO }] }] });
  // o Google: o token só no cabeçalho, só os hosts das APIs
  assert.equal(m.pedidosGoogle.length, 4);
  for (const p of m.pedidosGoogle) {
    assert.ok(S.HOSTS.includes(new URL(p.url).hostname), p.url);
    assert.equal(p.init.headers.authorization, 'Bearer ya29.TOKEN-QUE-NAO-SAI');
    assert.ok(!p.url.includes('ya29'));
  }
  assert.ok(!JSON.stringify(lista).includes('ya29') && !JSON.stringify(lista).includes(CHAVE), 'nenhum segredo na saída');
  assert.equal(de(lista, 'Navegador dos prints').texto, 'abriu e tirou um print de teste (Chrome 131.0.6778.85)');
  assert.equal(T.resumo(lista), 'Resumo: 14 funcionando, 1 com aviso, 3 não testados.');
  assert.match(de(lista, 'Outras IAs').texto, /^nenhuma com chave \(é opcional: o Claude, o GPT, o DeepSeek/);
  assert.match(de(lista, 'Outras IAs').dica, /gemini-code ia/);
  assert.match(de(lista, 'Chave guardada').dica, /gemini-code config set-passphrase/);
});

test('a lista de modelos com nomes que não são texto (v0.96.0): eles são ignorados, e o resto do teste segue', async () => {
  const hostis = { models: [
    { name: { toString: 1 }, supportedGenerationMethods: ['generateContent'] },
    { name: { valueOf: 1, toString: 1 }, supportedGenerationMethods: ['generateContent'] },
    { name: ['models/gemini-3.6-pro'], supportedGenerationMethods: ['generateContent'] },
    { name: 42, supportedGenerationMethods: ['generateContent'] },
    ...MODELOS.models,
  ] };
  const m = montar();
  m.deps.fetchFn = fetchFalso([
    [/\/v1beta\/models\?pageSize=200$/, () => resposta(200, hostis)],
    [/:generateContent$/, () => resposta(200, OK_TEXTO)],
  ], m.pedidos);
  const lista = await T.testarTudo({}, m.deps);
  assert.equal(de(lista, 'Chave do Gemini').estado, 'ok');
  assert.match(de(lista, 'Chave do Gemini').texto, /o Google aceitou \(3 modelos liberados para ela\)/);
  assert.equal(de(lista, 'Modelo de sempre').estado, 'ok');
});

test('--ultra e --notificar: a resposta do modelo do Ultra e a notificação de teste; sem cota para o pro, só um aviso', async () => {
  const m = montar();
  let lista = await T.testarTudo({ ultra: true, notificar: true }, m.deps);
  assert.equal(de(lista, 'Modo Ultra').estado, 'ok');
  assert.match(de(lista, 'Modo Ultra').texto, /^gemini-3\.6-pro respondeu em/);
  assert.equal(m.pedidos.filter((p) => /gemini-3\.6-pro:generateContent$/.test(p.url)).length, 1);
  assert.equal(de(lista, 'Notificação').estado, 'ok');
  assert.match(de(lista, 'Notificação').texto, /confira se ela apareceu/);
  assert.deepEqual(m.notas, [['gemini-code: teste', 'Se você está vendo isto, as notificações do gemini-code funcionam.']]);

  // o plano grátis sem o pro: "limit: 0" -> aviso (o Ultra cai no de sempre), não problema
  const semCota = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3.6-pro' } };
  const m2 = montar();
  m2.deps.fetchFn = fetchFalso([
    [/\/models\?pageSize=200$/, () => resposta(200, MODELOS)],
    [/gemini-3\.6-pro:generateContent$/, () => resposta(429, semCota)],
    [/:generateContent$/, () => resposta(200, OK_TEXTO)],
  ], m2.pedidos);
  lista = await T.testarTudo({ ultra: true }, m2.deps);
  assert.equal(de(lista, 'Modo Ultra').estado, 'aviso');
  assert.match(de(lista, 'Modo Ultra').texto, /sem cota para o gemini-3\.6-pro na sua chave \(o plano grátis não inclui\): o Ultra usa o modelo de sempre, pensando no máximo/);
  assert.equal(de(lista, 'Modelo de sempre').estado, 'ok');

  // v0.83.0: a cota do dia do pro acabou -> aviso (o Ultra cai no de sempre até ela voltar), com a hora da volta
  const doDia = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 50, model: gemini-3.6-pro. Please retry in 33s.', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '50' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33s' }] } };
  const mDia = montar();
  mDia.deps.fetchFn = fetchFalso([
    [/\/models\?pageSize=200$/, () => resposta(200, MODELOS)],
    [/gemini-3\.6-pro:generateContent$/, () => resposta(429, doDia)],
    [/:generateContent$/, () => resposta(200, OK_TEXTO)],
  ], mDia.pedidos);
  lista = await T.testarTudo({ ultra: true }, mDia.deps);
  assert.equal(de(lista, 'Modo Ultra').estado, 'aviso');
  assert.match(de(lista, 'Modo Ultra').texto, /a cota do dia do gemini-3\.6-pro acabou: até ela voltar, o Ultra usa o modelo de sempre, pensando no máximo/);
  assert.match(de(lista, 'Modo Ultra').dica, /meia-noite do horário do Pacífico/);
  assert.equal(mDia.pedidos.filter((p) => /gemini-3\.6-pro:generateContent$/.test(p.url)).length, 1, 'uma tentativa só (sem esperar os 33 s)');

  // a notificação que não sai: o conserto do aparelho
  const m3 = montar({ notificar: async () => 'indisponível' });
  lista = await T.testarTudo({ notificar: true }, m3.deps);
  assert.equal(de(lista, 'Notificação').estado, 'falhou');
  assert.match(de(lista, 'Notificação').dica, /app Termux:API/);
  const m4 = montar({ notificar: async () => { throw new Error('x'); }, plataforma: 'linux' });
  lista = await T.testarTudo({ notificar: true }, m4.deps);
  assert.match(de(lista, 'Notificação').dica, /notify-send/);

  // o Ultra igual ao de sempre (a chave não enxerga um pro), e sem o Gemini na conversa
  lista = await T.testarTudo({ ultra: true }, montar({ modeloUltra: async () => 'gemini-3.6-flash' }).deps);
  assert.match(de(lista, 'Modo Ultra').texto, /usa o gemini-3\.6-flash \(o mesmo de sempre\), pensando no máximo/);
  lista = await T.testarTudo({}, montar({ modeloUltra: async () => null }).deps);
  assert.equal(de(lista, 'Modo Ultra').estado, 'pulado');
  // v0.107.0: o Ultra escolhido é de outra IA: nenhum pedido ao Google por ele (a chave dela é do passo "Outras IAs"); um
  // Gemma da chave do Gemini é testado como os outros dela
  const mOutra = montar({ modeloUltra: async () => 'claude:claude-opus-9' });
  lista = await T.testarTudo({ ultra: true }, mOutra.deps);
  assert.equal(de(lista, 'Modo Ultra').estado, 'pulado');
  assert.equal(de(lista, 'Modo Ultra').texto, 'usa o Claude Opus 9 (escolhido por você); a chave dele aparece em "Outras IAs"');
  assert.ok(!mOutra.pedidos.some((p) => /claude/.test(p.url)));
  for (const [nome, texto] of [['@local', 'modelo local'], ['@codeia', 'code-ia'], ['ollama:qwen3:4b', 'qwen3:4b']]) {
    lista = await T.testarTudo({ ultra: true }, montar({ modeloUltra: async () => nome }).deps);
    assert.match(de(lista, 'Modo Ultra').texto, new RegExp(`^usa o ${texto} \\(escolhido por você\\), que responde neste aparelho$`));
  }
  const mGemma = montar({ modeloUltra: async () => 'gemma-4-31b-it' });
  lista = await T.testarTudo({ ultra: true }, mGemma.deps);
  assert.match(de(lista, 'Modo Ultra').texto, /^gemma-4-31b-it respondeu em/);
  // o Ultra de verdade (src/ultra.js) recebe a lista já lida: nenhum pedido a mais
  U._esquecer();
  const m5 = montar({ modeloUltra: (cfg, o) => U.modeloUltra(cfg, o) });
  lista = await T.testarTudo({}, m5.deps);
  assert.match(de(lista, 'Modo Ultra').texto, /usa o gemini-3\.6-pro/);
  assert.equal(m5.pedidos.filter((p) => /pageSize/.test(p.url)).length, 1);
  U._esquecer();
});

test('--sem-gerar: nenhuma resposta pedida; o modelo só conferido na lista (fora dela: aviso com o nome certo)', async () => {
  const m = montar();
  let lista = await T.testarTudo({ gerar: false }, m.deps);
  assert.equal(m.pedidos.filter((p) => /generateContent/.test(p.url)).length, 0);
  assert.equal(de(lista, 'Modelo de sempre').estado, 'ok');
  assert.match(de(lista, 'Modelo de sempre').texto, /liberado para a sua chave \(sem pedir resposta\)/);
  const m2 = montar();
  m2.deps.cfg = { ...m2.deps.cfg, model: 'gemini-1.0-pro' };
  lista = await T.testarTudo({ gerar: false }, m2.deps);
  assert.equal(de(lista, 'Modelo de sempre').estado, 'aviso');
  assert.match(de(lista, 'Modelo de sempre').dica, /gemini-code config set-model gemini-3\.6-flash/, 'o flash mais novo da chave');
  // um nome que não pode ir no caminho do pedido nem é tentado
  const m3 = montar();
  m3.deps.cfg = { ...m3.deps.cfg, model: '../../x?y' };
  lista = await T.testarTudo({}, m3.deps);
  assert.equal(de(lista, 'Modelo de sempre').estado, 'falhou');
  assert.equal(m3.pedidos.filter((p) => /generateContent/.test(p.url) && !/gemini-3\.6-pro/.test(p.url)).length, 0);
});

test('os erros do Gemini em texto nosso, com o conserto, e nunca a chave (nem quando o Google a devolve)', async () => {
  const erro = (status, message, extra = {}) => T.erroDoGemini({ status, json: { error: { code: status, message, ...extra } } }, { modelo: 'gemini-3.6-flash' });
  let e = erro(400, `API key not valid. Please pass a valid API key. ${CHAVE}`, { details: [{ reason: 'API_KEY_INVALID' }] });
  assert.match(e.texto, /o Google recusou a chave/);
  assert.match(e.dica, /aistudio\.google\.com\/apikey/);
  assert.ok(!JSON.stringify(e).includes(CHAVE));
  e = erro(400, 'User location is not supported for the API use.');
  assert.match(e.texto, /não libera a API do Gemini na região/);
  assert.match(e.dica, /VPN/);
  assert.match(erro(403, 'Permission denied').texto, /o Google negou a chave \(o Google disse: "Permission denied"\)/);
  assert.match(erro(404, 'models/x is not found').texto, /gemini-3\.6-flash não existe ou não está liberado/);
  assert.equal(erro(429, 'Quota exceeded ... limit: 0, model: x').semCota, true);
  assert.match(erro(429, 'Quota exceeded ... limit: 15').texto, /a cota da sua chave acabou por agora/);
  assert.match(erro(503, 'overloaded').texto, /ocupado ou fora do ar agora \(HTTP 503\)/);
  // v0.83.0: o motivo de cada recusa, pelo `reason` que o Google manda nos detalhes
  const comMotivo = (status, message, reason) => T.erroDoGemini({ status, json: { error: { code: status, message, details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason }] } } }, { modelo: 'gemini-3.6-flash' });
  e = comMotivo(403, 'Requests to this API generativelanguage.googleapis.com method x are blocked.', 'API_KEY_SERVICE_BLOCKED');
  assert.equal(e.chaveRuim, true);
  assert.match(e.texto, /^a chave está restrita a outras APIs, e a do Gemini não está na lista \(o Google disse: "Requests to this API/);
  assert.match(e.dica, /Generative Language API/);
  e = comMotivo(403, 'Generative Language API has not been used in project 123 before or it is disabled.', 'SERVICE_DISABLED');
  assert.equal(e.chaveRuim, true);
  assert.match(e.texto, /^a API do Gemini está desligada no projeto dessa chave/);
  e = comMotivo(400, 'API key expired. Please renew the API key.', 'API_KEY_EXPIRED');
  assert.deepEqual([e.chaveRuim, e.texto], [true, 'o Google recusou a chave (venceu)']);
  e = comMotivo(403, 'The provided API key has an IP address restriction. The originating IP address of the call (203.0.113.7) violates this restriction.', 'API_KEY_IP_ADDRESS_BLOCKED');
  assert.ok(!JSON.stringify(e).includes('203.0.113.7'), 'o IP da pessoa não aparece');
  assert.match(e.texto, /restrição de IP/);
  // o resto leva a frase do Google, limpa: sem a chave, sem token, sem controles de terminal
  e = erro(418, `x ${CHAVE} ya29.abc-DEF Bearer qwe ${ESC}[31mvermelho${RLO}fim`);
  const tudo = JSON.stringify(e);
  assert.ok(!tudo.includes(CHAVE) && !tudo.includes('ya29.abc') && !tudo.includes('qwe'), tudo);
  assert.ok(!tudo.includes(ESC) && !tudo.includes(RLO));
  assert.match(e.texto, /\[chave\] \[token\] Bearer \[token\]/);
  // de ponta a ponta: a chave recusada para tudo o mais do Gemini
  const m = montar();
  m.deps.fetchFn = fetchFalso([[/pageSize=200/, () => resposta(400, { error: { code: 400, message: `API key not valid. ${CHAVE}`, details: [{ reason: 'API_KEY_INVALID' }] } })]], m.pedidos);
  const lista = await T.testarTudo({}, m.deps);
  assert.equal(de(lista, 'Chave do Gemini').estado, 'falhou');
  assert.equal(de(lista, 'Modelo de sempre'), undefined, 'com a chave recusada, não pede resposta');
  assert.ok(!JSON.stringify(lista).includes(CHAVE));
  // a resposta sem texto (bloqueada) é um aviso com o motivo
  const m2 = montar();
  m2.deps.fetchFn = fetchFalso([[/pageSize=200/, () => resposta(200, MODELOS)], [/generateContent/, () => resposta(200, { candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] })]], m2.pedidos);
  assert.match(de(await T.testarTudo({}, m2.deps), 'Modelo de sempre').texto, /respondeu sem texto \(SAFETY\)/);
  // o modelo de sempre sem cota: o nome uma vez só, e a dica nunca manda trocar pelo mesmo modelo
  const m5 = montar();
  m5.deps.fetchFn = fetchFalso([[/pageSize=200/, () => resposta(200, MODELOS)], [/generateContent/, () => resposta(429, { error: { code: 429, message: 'Quota exceeded ... limit: 0, model: gemini-3.6-flash' } })]], m5.pedidos);
  const semCotaNormal = de(await T.testarTudo({}, m5.deps), 'Modelo de sempre');
  assert.equal(semCotaNormal.texto, 'sem cota para o gemini-3.6-flash na sua chave (o plano grátis não inclui)');
  assert.equal(semCotaNormal.dica, 'veja os liberados com: gemini-code modelos');
  // a resposta que não chega a tempo / sem conexão no meio
  const m3 = montar();
  m3.deps.fetchFn = fetchFalso([[/pageSize=200/, () => resposta(200, MODELOS)], [/generateContent/, () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); }]], m3.pedidos);
  assert.match(de(await T.testarTudo({}, m3.deps), 'Modelo de sempre').texto, /não respondeu em 60 s/);
  const m4 = montar();
  m4.deps.fetchFn = fetchFalso([], m4.pedidos);
  assert.match(de(await T.testarTudo({}, m4.deps), 'Chave do Gemini').texto, /sem conexão com o Gemini/);
});

test('sem chave: problema quando a conversa usa o Gemini; só "não configurada" quando usa outro modelo', async () => {
  const m = montar();
  m.deps.cfg = { provider: 'hybrid', model: 'gemini-3.6-flash' };
  let lista = await T.testarTudo({}, m.deps);
  assert.equal(de(lista, 'Chave do Gemini').estado, 'falhou');
  assert.match(de(lista, 'Chave do Gemini').dica, /aistudio\.google\.com\/apikey/);
  assert.equal(m.pedidos.length, 0, 'sem chave, nenhum pedido ao Gemini');
  for (const cfg of [{ provider: 'llamacpp' }, { provider: 'hybrid', hybridCloud: 'openai' }, { provider: 'ollama' }]) {
    const m2 = montar();
    m2.deps.cfg = cfg;
    lista = await T.testarTudo({}, m2.deps);
    assert.equal(de(lista, 'Chave do Gemini').estado, 'pulado', JSON.stringify(cfg));
  }
});

// v0.100.0: as outras IAs. Chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade).
const PARTE_IA = 'chaveficticiadeteste0123456789';
const FALSAS_IA = {
  claude: ['sk', 'ant', 'api03', PARTE_IA].join('-'),
  gpt: ['sk', 'proj', PARTE_IA].join('-'),
  deepseek: ['sk', PARTE_IA].join('-'),
  openrouter: ['sk', 'or', 'v1', PARTE_IA].join('-'),
  groq: ['gsk', PARTE_IA].join('_'),
  mistral: `mistral${PARTE_IA}`,
  xai: ['xai', PARTE_IA].join('-'),
};
const HOSTS_IA = ['api.anthropic.com', 'api.openai.com', 'api.deepseek.com', 'openrouter.ai', 'api.groq.com', 'api.mistral.ai', 'api.x.ai'];
const listaIa = (...itens) => new Response(JSON.stringify({ data: itens.map((x) => (typeof x === 'string' ? { id: x } : x)) }), { status: 200, headers: { 'content-type': 'application/json' } });
// uma recusa cujo corpo repete a chave: o corpo nunca é lido nem mostrado
const recusaIa = (status) => new Response(JSON.stringify({ error: { message: `chave ${FALSAS_IA.claude} ${FALSAS_IA.gpt} inválida` } }), { status });
const ROTAS_GEMINI = [[/\/v1beta\/models\?pageSize=200$/, () => resposta(200, MODELOS)], [/:generateContent$/, () => resposta(200, OK_TEXTO)]];
const dasIas = (lista) => lista.filter((r) => /^Chave do /.test(r.nome) && r.nome !== 'Chave do Gemini').map((r) => [r.nome, r.estado, r.texto]);
const pedidosDasIas = (pedidos) => pedidos.filter((p) => HOSTS_IA.includes(new URL(p.url).hostname));
function semChaveDeIa(lista) {
  const bruto = JSON.stringify(lista);
  assert.ok(!bruto.includes(PARTE_IA), `nenhuma chave na saída: ${bruto}`);
}

test('as outras IAs (v0.100.0): cada chave conferida sem gastar (a lista; o OpenRouter em /key), o modelo de cada uma e nunca uma chave na saída', async () => {
  const m = montar();
  m.deps.cfg = {
    apiKey: CHAVE, provider: 'claude', model: 'gemini-3.6-flash',
    iaChaves: { claude: FALSAS_IA.claude, gpt: FALSAS_IA.gpt, openrouter: FALSAS_IA.openrouter, groq: FALSAS_IA.groq, mistral: FALSAS_IA.mistral },
    iaModelos: { mistral: 'mistral-large-latest' },
  };
  m.deps.fetchFn = fetchFalso([
    ...ROTAS_GEMINI,
    [/^https:\/\/api\.anthropic\.com\/v1\/models\?limit=1000$/, () => listaIa('claude-opus-5-5', 'claude-sonnet-5-5')],
    [/^https:\/\/api\.openai\.com\/v1\/models$/, () => listaIa('gpt-5.2', 'gpt-5.2-mini', 'whisper-1')],
    [/^https:\/\/openrouter\.ai\/api\/v1\/key$/, () => new Response('{"data":{"label":"teste"}}', { status: 200 })],
    [/^https:\/\/api\.groq\.com\/openai\/v1\/models$/, () => recusaIa(401)],
    // a Mistral põe os apelidos ("-latest") dentro do modelo
    [/^https:\/\/api\.mistral\.ai\/v1\/models$/, () => listaIa({ id: 'mistral-large-2411', aliases: ['mistral-large-latest'] })],
  ], m.pedidos);
  const lista = await T.testarTudo({}, m.deps);
  const nomes = lista.map((r) => r.nome);
  assert.ok(nomes.indexOf('Modo Ultra') < nomes.indexOf('Chave do Claude') && nomes.indexOf('Chave do Mistral') < nomes.indexOf('Google Gmail'), 'depois do Gemini e antes do Google, na ordem da tabela');
  assert.deepEqual(dasIas(lista), [
    ['Chave do Claude', 'ok', 'a chave vale (2 modelos na lista; usa o claude-opus-5-5) (responde agora)'],
    ['Chave do GPT', 'ok', 'a chave vale (3 modelos na lista; usa o gpt-5.2)'],
    ['Chave do OpenRouter', 'ok', 'a chave vale'],
    // uma recusa numa IA que a conversa não usa é um aviso
    ['Chave do Groq', 'aviso', 'a chave foi recusada (401): confira se copiou a chave inteira e se ela ainda existe'],
    ['Chave do Mistral', 'ok', 'a chave vale (2 modelos na lista; usa o mistral-large-latest)'],
  ]);
  assert.match(de(lista, 'Chave do Groq').dica, /^pegue outra em console\.groq\.com e guarde com: gemini-code ia chave groq/);
  assert.equal(lista.filter((r) => r.nome === 'Outras IAs').length, 0, 'com chaves, nada de "nenhuma"');
  // os pedidos: só a lista (ou /key), nos endereços oficiais, a chave só no cabeçalho, sem seguir redirecionamento
  const ped = pedidosDasIas(m.pedidos);
  assert.deepEqual(ped.map((p) => p.url).sort(), [
    'https://api.anthropic.com/v1/models?limit=1000', 'https://api.groq.com/openai/v1/models', 'https://api.mistral.ai/v1/models',
    'https://api.openai.com/v1/models', 'https://openrouter.ai/api/v1/key',
  ], 'nenhuma resposta pedida, e a lista pública do OpenRouter não confere nada');
  for (const p of ped) {
    assert.equal(p.init.redirect, 'error', p.url);
    assert.ok(p.init.signal, `com prazo: ${p.url}`);
    assert.ok(!p.url.includes(PARTE_IA), 'a chave nunca na URL');
  }
  const doClaude = ped.find((p) => p.url.includes('anthropic'));
  assert.equal(doClaude.init.headers['x-api-key'], FALSAS_IA.claude);
  assert.ok(doClaude.init.headers['anthropic-version']);
  assert.equal(doClaude.init.headers.Authorization, undefined);
  assert.equal(ped.find((p) => p.url.includes('openai')).init.headers.Authorization, `Bearer ${FALSAS_IA.gpt}`);
  semChaveDeIa(lista);
});

test('as outras IAs (v0.100.0): o modelo fora da lista, a lista sem modelo de conversa, quem responde sem chave, a recusa da que responde, a variável do ambiente e cada motivo', async () => {
  // o modelo escolhido que a chave não tem; a lista sem modelo de conversa; a nuvem do automático sem chave
  const m = montar();
  m.deps.cfg = { apiKey: CHAVE, provider: 'hybrid', hybridCloud: 'xai', model: 'gemini-3.6-flash', iaChaves: { claude: FALSAS_IA.claude, gpt: FALSAS_IA.gpt }, iaModelos: { claude: 'claude-velho-1' } };
  m.deps.fetchFn = fetchFalso([
    ...ROTAS_GEMINI,
    [/api\.anthropic\.com/, () => listaIa('claude-opus-5-5')],
    [/api\.openai\.com/, () => listaIa('whisper-1', 'dall-e-3')],
  ], m.pedidos);
  let lista = await T.testarTudo({}, m.deps);
  assert.deepEqual(dasIas(lista), [
    ['Chave do Claude', 'aviso', 'a chave vale (1 modelo na lista), mas o modelo claude-velho-1 não aparece nela'],
    ['Chave do GPT', 'aviso', 'a chave vale (2 modelos na lista), mas não achei um modelo de conversa nela'],
    ['Chave do Grok', 'falhou', 'sem chave (nuvem do automático): os pedidos vão falhar'],
  ]);
  assert.match(de(lista, 'Chave do Claude').dica, /gemini-code ia modelos claude \(e troque com: gemini-code ia modelo claude NOME\)/);
  assert.match(de(lista, 'Chave do GPT').dica, /gemini-code ia modelo gpt NOME/);
  assert.match(de(lista, 'Chave do Grok').dica, /^guarde com: gemini-code ia chave xai \(pegue em console\.x\.ai\), ou troque com: gemini-code ia nuvem gemini$/);
  assert.equal(pedidosDasIas(m.pedidos).filter((p) => p.url.includes('x.ai')).length, 0, 'sem chave, nenhum pedido');

  // a que responde, recusada e vinda de uma variável do ambiente; 429, 402, 403 e sem conexão
  process.env.GROQ_API_KEY = FALSAS_IA.groq;
  process.env.XAI_API_KEY = FALSAS_IA.xai;
  try {
    const m2 = montar();
    m2.deps.cfg = { provider: 'groq', iaChaves: { claude: FALSAS_IA.claude, gpt: FALSAS_IA.gpt, deepseek: FALSAS_IA.deepseek } };
    m2.deps.fetchFn = fetchFalso([
      ...ROTAS_GEMINI,
      [/api\.groq\.com/, () => recusaIa(401)],
      [/api\.anthropic\.com/, () => recusaIa(429)],
      [/api\.deepseek\.com/, () => recusaIa(402)],
      [/api\.x\.ai/, () => recusaIa(403)],
      // a OpenAI: sem rota, o fetch falso falha como sem rede
    ], m2.pedidos);
    lista = await T.testarTudo({}, m2.deps);
    assert.deepEqual(dasIas(lista), [
      ['Chave do Claude', 'aviso', 'limite de pedidos por minuto (429): espere um pouco'],
      ['Chave do GPT', 'aviso', 'não consegui falar com api.openai.com (sem conexão)'],
      ['Chave do DeepSeek', 'aviso', 'a conta está sem crédito ou com a cobrança pendente (402)'],
      ['Chave do Groq', 'falhou', 'a chave foi recusada (401): confira se copiou a chave inteira e se ela ainda existe (responde agora)'],
      ['Chave do Grok', 'aviso', 'a chave não tem permissão para listar os modelos (403)'],
    ]);
    assert.match(de(lista, 'Chave do Groq').dica, /^a chave vem da variável GROQ_API_KEY: corrija lá, ou guarde outra com: gemini-code ia chave groq$/);
    assert.equal(de(lista, 'Chave do Claude').dica, 'teste de novo daqui a um minuto');
    assert.match(de(lista, 'Chave do GPT').dica, /confira a internet/);
    assert.equal(de(lista, 'Chave do DeepSeek').dica, 'veja a cobrança da sua conta em platform.deepseek.com');
    assert.equal(de(lista, 'Chave do Grok').dica, 'confira as permissões da chave em console.x.ai');
    assert.equal(de(lista, 'Chave do Gemini').estado, 'pulado', 'sem a chave do Gemini e usando outra IA');
    semChaveDeIa(lista);
  } finally {
    delete process.env.GROQ_API_KEY;
    delete process.env.XAI_API_KEY;
  }

  // a chave de outra empresa no lugar errado: recusada sem pedido nenhum (a chave do Groq não vai para a OpenAI)
  const m3 = montar();
  m3.deps.cfg = { apiKey: CHAVE, model: 'gemini-3.6-flash', iaChaves: { gpt: FALSAS_IA.groq } };
  lista = await T.testarTudo({}, m3.deps);
  assert.equal(de(lista, 'Chave do GPT').estado, 'aviso');
  assert.match(de(lista, 'Chave do GPT').texto, /^isso parece uma chave do Groq .*, não do GPT$/);
  assert.equal(pedidosDasIas(m3.pedidos).length, 0);
  semChaveDeIa(lista);

  // o modo solo: nenhuma IA responde, então uma recusa é só um aviso
  const m4 = montar();
  m4.deps.cfg = { apiKey: CHAVE, model: 'gemini-3.6-flash', provider: 'claude', modoSolo: true, iaChaves: { claude: FALSAS_IA.claude } };
  m4.deps.fetchFn = fetchFalso([...ROTAS_GEMINI, [/api\.anthropic\.com/, () => recusaIa(401)]], m4.pedidos);
  lista = await T.testarTudo({}, m4.deps);
  assert.deepEqual(dasIas(lista).map((x) => x.slice(0, 2)), [['Chave do Claude', 'aviso']]);
  assert.ok(!de(lista, 'Chave do Claude').texto.includes('responde agora'));
});

test('as outras IAs sem internet (v0.100.0) e uma que trava: nenhuma conferência sai, e o prazo vira uma linha', async () => {
  const m = montar({ testarPortal: async () => ({ resultado: 'sem-internet' }) });
  m.deps.cfg = { apiKey: CHAVE, model: 'gemini-3.6-flash', provider: 'deepseek', iaChaves: { claude: FALSAS_IA.claude, gpt: FALSAS_IA.gpt } };
  const lista = await T.testarTudo({}, m.deps);
  assert.deepEqual(lista.slice(1, 6).map((r) => [r.nome, r.estado, r.texto]), [
    ['Chave do Gemini', 'pulado', 'sem internet'], ['Chave do Claude', 'pulado', 'sem internet'], ['Chave do GPT', 'pulado', 'sem internet'],
    ['Chave do DeepSeek', 'pulado', 'sem internet'], ['Google', 'pulado', 'sem internet'],
  ]);
  assert.equal(pedidosDasIas(m.pedidos).length, 0);
  // uma conferência que não volta: a etapa tem prazo, e o que vier depois é ignorado
  const m2 = montar({ prazos: { ias: 40 } });
  m2.deps.cfg = { apiKey: CHAVE, model: 'gemini-3.6-flash', iaChaves: { claude: FALSAS_IA.claude } };
  m2.deps.fetchFn = fetchFalso([...ROTAS_GEMINI, [/api\.anthropic\.com/, () => new Promise(() => {})]], m2.pedidos);
  const l2 = await T.testarTudo({}, m2.deps);
  assert.deepEqual([de(l2, 'Outras IAs').estado, de(l2, 'Outras IAs').texto], ['falhou', 'não terminou em 1 s']);
  assert.equal(de(l2, 'Chave do Claude'), undefined);
  assert.equal(de(l2, 'Previsão do tempo').estado, 'ok', 'o resto segue');
});

test('a internet: sem ela, o resto da rede nem é tentado; o teste do Android bloqueado tem um segundo endereço; o Wi-Fi que pede login é um aviso', async () => {
  const m = montar({ testarPortal: async () => ({ resultado: 'sem-internet' }) });
  let lista = await T.testarTudo({}, m.deps);
  assert.deepEqual(lista.slice(0, 5).map((r) => [r.nome, r.estado]), [
    ['Internet', 'falhou'], ['Chave do Gemini', 'pulado'], ['Outras IAs', 'pulado'], ['Google', 'pulado'], ['Previsão do tempo', 'pulado'],
  ]);
  assert.deepEqual(lista.slice(0, 5).filter((r) => r.nome !== 'Outras IAs').map((r) => r.texto), ['sem internet agora', 'sem internet', 'sem internet', 'sem internet']);
  assert.deepEqual(m.pedidos.map((p) => p.url), ['https://www.google.com/generate_204'], 'só o segundo endereço fixo');
  assert.equal(m.pedidosGoogle.length, 0);
  assert.ok(lista.some((r) => r.nome === 'ffmpeg'), 'o aparelho é testado mesmo sem internet');
  // o gstatic bloqueado, o google.com por https respondendo: segue
  const m2 = montar({ testarPortal: async () => ({ resultado: 'sem-internet' }) });
  m2.deps.fetchFn = fetchFalso([[/generate_204$/, () => ({ status: 204, ok: true, body: null })], [/pageSize=200/, () => resposta(200, MODELOS)], [/generateContent/, () => resposta(200, OK_TEXTO)]], m2.pedidos);
  lista = await T.testarTudo({}, m2.deps);
  assert.equal(de(lista, 'Internet').estado, 'ok');
  assert.equal(de(lista, 'Chave do Gemini').estado, 'ok');
  // o Wi-Fi que pede login: aviso, e o resto é tentado
  lista = await T.testarTudo({}, montar({ testarPortal: async () => ({ resultado: 'portal', status: 302, destino: 'login.wifi-da-loja.com' }) }).deps);
  assert.equal(de(lista, 'Internet').estado, 'aviso');
  assert.match(de(lista, 'Internet').texto, /pedindo login \(login\.wifi-da-loja\.com\)/);
  assert.equal(de(lista, 'Chave do Gemini').estado, 'ok');
});

test('uma etapa que trava vira "não terminou" (o que ela disser depois é ignorado); um erro inesperado vira uma linha', async () => {
  let soltar;
  const m = montar({ testarPortal: () => new Promise((r) => { soltar = r; }), prazos: { internet: 30 } });
  const lista = await T.testarTudo({}, m.deps);
  assert.equal(de(lista, 'Internet').estado, 'falhou');
  assert.match(de(lista, 'Internet').texto, /não terminou em 1 s/);
  assert.equal(de(lista, 'Chave do Gemini').texto, 'sem internet');
  const antes = lista.length;
  soltar({ resultado: 'ok' });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(lista.length, antes, 'a resposta atrasada não entra');
  assert.equal(lista.filter((r) => r.nome === 'Internet').length, 1);
  // um erro inesperado numa etapa: uma linha, e o resto continua
  const m2 = montar({ contaGoogle: () => { throw new Error('arquivo estragado'); } });
  const l2 = await T.testarTudo({}, m2.deps);
  assert.deepEqual([de(l2, 'Google').estado, de(l2, 'Google').texto], ['falhou', 'arquivo estragado']);
  assert.equal(de(l2, 'Previsão do tempo').estado, 'ok');
  // quem mostra as linhas falhando não derruba o teste
  const m3 = montar({ aoTestar: () => { throw new Error('tela'); } });
  assert.equal((await T.testarTudo({}, m3.deps)).length, 18);
});

test('o Google: não configurado, sem conectar, a entrada vencida (para tudo) e a API desligada de um serviço (só ele)', async () => {
  let lista = await T.testarTudo({}, montar({ contaGoogle: () => contaFalsa({ configurado: false, conectado: false }) }).deps);
  assert.deepEqual([de(lista, 'Google').estado, de(lista, 'Google').texto], ['pulado', 'não configurado (é opcional: o "Meu dia" e a secretária usam)']);
  lista = await T.testarTudo({}, montar({ contaGoogle: () => contaFalsa({ conectado: false }) }).deps);
  assert.equal(de(lista, 'Google').estado, 'falhou');
  assert.match(de(lista, 'Google').dica, /gemini-code google entrar/);
  lista = await T.testarTudo({}, montar({ contaGoogle: () => contaFalsa({ servicos: [] }) }).deps);
  assert.equal(de(lista, 'Google').estado, 'aviso');
  // a entrada vencida (os 7 dias do modo de teste): uma linha só, com o conserto
  const m = montar({ contaGoogle: () => contaFalsa({ acesso: async () => { throw C.erroDoGoogle('invalid_grant', 'a renovação do acesso'); } }) });
  lista = await T.testarTudo({}, m.deps);
  assert.deepEqual(lista.filter((r) => r.nome.startsWith('Google')).map((r) => [r.nome, r.estado]), [['Google', 'falhou']]);
  assert.match(de(lista, 'Google').texto, /a entrada no Google acabou/);
  assert.equal(m.pedidosGoogle.length, 0);
  // a API da Agenda desligada no projeto: só ela, com o conserto; as outras seguem
  const m2 = montar();
  m2.deps.criarApiGoogle = (conta) => S.criarApi(conta, { fetchFn: googleFalso(m2.pedidosGoogle, { falhar: { agenda: 403 } }) });
  lista = await T.testarTudo({}, m2.deps);
  assert.deepEqual(lista.filter((r) => r.nome.startsWith('Google')).map((r) => [r.nome, r.estado]), [['Google Gmail', 'ok'], ['Google Agenda', 'falhou'], ['Google Tarefas', 'ok'], ['Google Drive', 'ok']]);
  assert.match(de(lista, 'Google Agenda').dica, /ative a API desse serviço/);
  // só os serviços da entrada
  lista = await T.testarTudo({}, montar({ contaGoogle: () => contaFalsa({ servicos: ['agenda'] }) }).deps);
  assert.deepEqual(lista.filter((r) => r.nome.startsWith('Google')).map((r) => r.nome), ['Google Agenda']);
});

test('o aparelho: Termux:API, rotinas e mídia com o conserto certo; textos de programas limpos', async () => {
  const quebrado = { encontrado: true, funciona: false, erro: `CANNOT LINK EXECUTABLE "ffmpeg": ${ESC}[31mlibrary${RLO} not found`, dica: 'Tente: pkg upgrade' };
  const midia = (termuxApi) => async () => ({ ffmpeg: quebrado, imagemagick: { encontrado: false, funciona: false }, termuxApi });
  let lista = await T.testarTudo({}, montar({ checarMidia: midia({ termux: true, pacote: false, app: false }) }).deps);
  assert.match(de(lista, 'Termux:API').dica, /pkg install termux-api/);
  assert.equal(de(lista, 'ffmpeg').estado, 'falhou');
  assert.match(de(lista, 'ffmpeg').texto, /instalado, mas não abre: CANNOT LINK EXECUTABLE/);
  assert.ok(!de(lista, 'ffmpeg').texto.includes(ESC) && !de(lista, 'ffmpeg').texto.includes(RLO));
  assert.equal(de(lista, 'ffmpeg').dica, 'Tente: pkg upgrade');
  assert.deepEqual([de(lista, 'ImageMagick').estado, de(lista, 'ImageMagick').dica], ['pulado', 'rode: pkg install imagemagick']);
  lista = await T.testarTudo({}, montar({ checarMidia: midia({ termux: true, pacote: true, app: false }) }).deps);
  assert.match(de(lista, 'Termux:API').texto, /o app Termux:API não respondeu/);
  lista = await T.testarTudo({}, montar({ checarMidia: midia({ termux: false }) }).deps);
  assert.equal(de(lista, 'Termux:API').estado, 'pulado');
  lista = await T.testarTudo({}, montar({ checarMidia: async () => { throw new Error('x'); } }).deps);
  assert.equal(de(lista, 'ffmpeg'), undefined, 'sem o diagnóstico, sem linhas de mídia (e nada quebra)');
  // as rotinas
  lista = await T.testarTudo({}, montar({ estadoRotinas: () => ({ rodando: false }), rotinasAtivas: () => 0 }).deps);
  assert.equal(de(lista, 'Serviço de rotinas').estado, 'pulado');
  lista = await T.testarTudo({}, montar({ estadoRotinas: () => { throw new Error('x'); }, rotinasAtivas: () => 3 }).deps);
  assert.equal(de(lista, 'Serviço de rotinas').estado, 'aviso');
  assert.match(de(lista, 'Serviço de rotinas').texto, /desligado, com 3 rotinas ativas/);
  assert.match(de(lista, 'Serviço de rotinas').dica, /gemini-code routines ligar/);
  lista = await T.testarTudo({}, montar({ estadoRotinas: () => ({ rodando: true }), rotinasAtivas: () => 1 }).deps);
  assert.match(de(lista, 'Serviço de rotinas').texto, /ligado \(1 rotina ativa\)/);
  // a previsão: a cidade da pessoa, e o erro do serviço com o conserto
  lista = await T.testarTudo({ cidade: 'Recife' }, montar().deps);
  assert.match(de(lista, 'Previsão do tempo').texto, /^Recife hoje/);
  // v0.114.0: o lugar escolhido no "Meu dia" vai pronto (nada é procurado); um que não existe volta para o de sempre
  const semProcurar = { achar: () => { throw new Error('procurou'); }, previsao: async (c) => ({ cidade: c.nome, hoje: null }) };
  lista = await T.testarTudo({ cidade: { nome: 'Santa Cruz', lat: -6.23, lon: -36.02 } }, montar({ criarTempo: () => semProcurar }).deps);
  assert.match(de(lista, 'Previsão do tempo').texto, /^Santa Cruz hoje/);
  lista = await T.testarTudo({ cidade: { nome: 'x', lat: 900, lon: 0 } }, montar().deps);
  assert.match(de(lista, 'Previsão do tempo').texto, new RegExp(`^${T.CIDADE_PADRAO} hoje`));
  lista = await T.testarTudo({}, montar({ criarTempo: () => ({ achar: async (nome) => ({ nome }), previsao: async () => { throw new Error('a previsão do tempo não respondeu bem (HTTP 502)'); } }) }).deps);
  assert.match(de(lista, 'Previsão do tempo').dica, /api\.open-meteo\.com/);
});

test('semSegredos (v0.100.0): as chaves das outras IAs também viram [chave]; nomes de modelo e palavras comuns ficam', () => {
  const parte = 'chaveficticiadeteste0123456789';
  const chaves = [['sk', 'ant', 'api03', parte].join('-'), ['sk', 'proj', parte].join('-'), ['sk', 'or', 'v1', parte].join('-'), ['sk', parte].join('-'), ['gsk', parte].join('_'), ['xai', parte].join('-')];
  for (const chave of chaves) {
    assert.equal(T.semSegredos(`a chave ${chave} foi recusada`), 'a chave [chave] foi recusada', chave.slice(0, 6));
    assert.equal(T.limpo(`"${chave}".`), '"[chave]".');
  }
  // um nome de modelo, uma palavra com "sk-" no meio e um "sk-" curto não são chave
  for (const texto of ['claude-opus-5-5', 'skywork/skywork-r1', 'task-1234567890123456789 desk-top', 'grok-4.1-fast', 'risk-free sk-curta']) assert.equal(T.semSegredos(texto), texto);
});

test('formatar e resumir (o ícone pintado à parte, o conserto na linha de baixo)', () => {
  assert.equal(T.formatar({ estado: 'falhou', nome: 'Internet', texto: 'sem internet agora', dica: 'confira o Wi-Fi' }), '✗ Internet: sem internet agora\n    → confira o Wi-Fi');
  assert.equal(T.formatar({ estado: 'ok', nome: 'ffmpeg', texto: 'abre' }, { cor: (e, t) => `<${e}>${t}` }), '<ok>✓ ffmpeg: abre');
  assert.equal(T.resumo([{ estado: 'ok' }, { estado: 'aviso' }, { estado: 'falhou' }, { estado: 'falhou' }, { estado: 'pulado' }]), 'Resumo: 1 funcionando, 1 com aviso, 2 com problema, 1 não testado.');
  assert.equal(T.resumo([]), 'Resumo: 0 funcionando.');
});

// ---------------------------------------------------------------------------
// O site: o "Testar tudo" da página Chaves
// ---------------------------------------------------------------------------
function pedir(porta, caminho, corpo, token) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, ...(token ? { authorization: `Bearer ${token}` } : {}) } }, (res) => {
      let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => { let j = {}; try { j = JSON.parse(c); } catch { /* vazio */ } resolve({ status: res.statusCode, j }); });
    });
    req.on('error', reject);
    req.end(dados);
  });
}

test('site: "Testar tudo" com o token, um por vez, as opções da página e só textos limpos na resposta', async (t) => {
  const site = require('../src/site/servidor');
  const token = 't'.repeat(32);
  const chamadas = [];
  let soltar = null;
  const testarTudo = async (opcoes, deps) => {
    chamadas.push({ opcoes, temConta: typeof deps.contaGoogle === 'function' });
    if (opcoes.cidade === 'Lenta') await new Promise((r) => { soltar = r; });
    if (opcoes.cidade === 'Quebra') throw new Error(`deu ruim ${ESC}[2J`);
    return [
      { estado: 'ok', nome: 'Internet', texto: 'funcionando' },
      { estado: 'falhou', nome: `Chave${RLO}`, texto: `recusada Bearer abc ${ESC}[31m`, dica: `troque ${CHAVE}` },
      { estado: 'estranho', nome: 'X', texto: 'y' },
    ];
  };
  const s = site.criarServidorSite({ token, chaves: { estado: () => ({ configurada: true }) }, ouvirNoAparelho: null, testarTudo, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;

  assert.equal((await pedir(porta, '/api/chaves/testar', {}, null)).status, 401, 'sem o token, nada');
  assert.equal(chamadas.length, 0);
  const r = await pedir(porta, '/api/chaves/testar', { ultra: true, notificar: true, cidade: 'Recife' }, token);
  assert.equal(r.status, 200);
  assert.deepEqual(chamadas[0].opcoes, {
    gerar: true, ultra: true, notificar: true, cidade: 'Recife',
    dicaNotificar: 'marque "Mandar uma notificação de teste" e teste de novo',
    dicaUltra: 'marque "Testar também o modelo do Ultra" e teste de novo (gasta um pedido dele)',
  });
  assert.equal(chamadas[0].temConta, true, 'a mesma conta Google do site');
  assert.deepEqual(r.j.resultados.map((x) => x.estado), ['ok', 'falhou', 'falhou'], 'um estado desconhecido vira problema');
  const bruto = JSON.stringify(r.j);
  assert.ok(!bruto.includes(ESC) && !bruto.includes(RLO) && !bruto.includes(CHAVE) && !bruto.includes('abc'), bruto);
  assert.equal(r.j.resultados[1].texto, 'recusada Bearer [token] [31m');
  assert.equal(r.j.resumo, 'Resumo: 1 funcionando, 2 com problema.');
  // só "true" liga: qualquer outra coisa é não
  await pedir(porta, '/api/chaves/testar', { ultra: 'sim', notificar: 1 }, token);
  assert.deepEqual([chamadas[1].opcoes.ultra, chamadas[1].opcoes.notificar, chamadas[1].opcoes.cidade], [false, false, undefined]);
  // um por vez
  const lento = pedir(porta, '/api/chaves/testar', { cidade: 'Lenta' }, token);
  while (!soltar) await new Promise((x) => setTimeout(x, 5));
  const outro = await pedir(porta, '/api/chaves/testar', {}, token);
  assert.equal(outro.status, 409);
  soltar();
  assert.equal((await lento).status, 200);
  assert.equal((await pedir(porta, '/api/chaves/testar', {}, token)).status, 200, 'depois de terminar, pode de novo');
  // o teste que quebra: 500 com o motivo limpo (e libera o próximo)
  const q = await pedir(porta, '/api/chaves/testar', { cidade: 'Quebra' }, token);
  assert.equal(q.status, 500);
  assert.match(q.j.erro, /o teste parou: deu ruim/);
  assert.ok(!q.j.erro.includes(ESC));
  assert.equal((await pedir(porta, '/api/chaves/testar', {}, token)).status, 200);
});

test('gemini-code chaves: a página Chaves entra no site com a chave da sessão (no fragmento, nunca na busca)', () => {
  const sc = require('../src/siteComando');
  assert.ok(sc.PAGINAS.includes('/chaves'));
  const token = 'a'.repeat(32);
  assert.equal(sc.enderecoDe({ porta: 8765, token, pagina: '/chaves' }), `http://127.0.0.1:8765/chaves#t=${token}`);
  assert.equal(sc.enderecoDe({ porta: 8765, token, pagina: '/outra' }), `http://127.0.0.1:8765/chat#t=${token}`, 'uma página desconhecida vira o chat');
});

test('a criptografia (v0.74.0): a do celular pelo getprop do sistema, e a chave cifrada com senha ou não', async () => {
  let lista = await T.testarTudo({}, montar({ lerPropriedade: async () => 'unencrypted' }).deps);
  assert.equal(de(lista, 'Criptografia do celular').estado, 'aviso');
  assert.match(de(lista, 'Criptografia do celular').dica, /bloqueio de tela/);
  lista = await T.testarTudo({}, montar({ lerPropriedade: async () => { throw new Error('sem getprop'); } }).deps);
  assert.equal(de(lista, 'Criptografia do celular').estado, 'pulado');
  lista = await T.testarTudo({}, montar({ plataforma: 'linux' }).deps);
  assert.equal(de(lista, 'Criptografia do celular'), undefined, 'fora do Android, não conta');
  const m = montar();
  m.deps.cfg = { ...m.deps.cfg, apiKeyLocked: { blob: 'x' } };
  lista = await T.testarTudo({}, m.deps);
  assert.deepEqual([de(lista, 'Chave guardada').estado, de(lista, 'Chave guardada').texto], ['ok', 'cifrada com a sua chave de segurança']);
  const sem = montar();
  sem.deps.cfg = { provider: 'llamacpp' };
  lista = await T.testarTudo({}, sem.deps);
  assert.equal(de(lista, 'Chave guardada'), undefined, 'sem chave nenhuma, nada a dizer');
  // o getprop de verdade é o do sistema, com argv (nunca um shell)
  assert.equal(require('../src/fusoHorario').GETPROP, '/system/bin/getprop');
});

test('o navegador dos prints (v0.79.0): não instalado, o configurado que sumiu, o que não abre (texto limpo) e o que funciona', async () => {
  let lista = await T.testarTudo({}, montar({ testarNavegador: async () => ({ encontrado: false, configurado: '' }) }).deps);
  assert.deepEqual([de(lista, 'Navegador dos prints').estado, de(lista, 'Navegador dos prints').dica], ['pulado', 'rode: pkg install x11-repo && pkg install chromium']);
  lista = await T.testarTudo({}, montar({ plataforma: 'linux', testarNavegador: async () => ({ encontrado: false, configurado: '' }) }).deps);
  assert.equal(de(lista, 'Navegador dos prints').dica, 'instale o Chrome ou o Chromium');
  lista = await T.testarTudo({}, montar({ testarNavegador: async () => ({ encontrado: false, configurado: '/sumiu/chromium' }) }).deps);
  assert.deepEqual([de(lista, 'Navegador dos prints').estado, de(lista, 'Navegador dos prints').texto], ['falhou', 'o navegador configurado não existe']);
  assert.match(de(lista, 'Navegador dos prints').dica, /config set-navegador-path/);
  // o erro do Chromium chega limpo: sem controle, sem inversão de texto e sem chave
  lista = await T.testarTudo({}, montar({ testarNavegador: async () => { throw new Error(`error while loading shared libraries: libnss3.so${ESC}[2J${RLO} ${CHAVE}`); } }).deps);
  const l = de(lista, 'Navegador dos prints');
  assert.equal(l.estado, 'falhou');
  assert.match(l.texto, /^instalado, mas não abriu: error while loading shared libraries: libnss3\.so/);
  assert.ok(!l.texto.includes(ESC) && !l.texto.includes(RLO) && !l.texto.includes(CHAVE), l.texto);
  assert.match(l.dica, /pkg upgrade && pkg install chromium/);
  // travou: a etapa tem prazo, e o resto do teste segue
  lista = await T.testarTudo({}, montar({ testarNavegador: () => new Promise(() => {}), prazos: { navegador: 30 } }).deps);
  assert.match(de(lista, 'Navegador dos prints').texto, /não terminou em 1 s/);
  assert.equal(de(lista, 'Criptografia do celular').estado, 'ok');
});

test('o navegador dos prints de verdade (v0.79.0): abre, tira o print de teste e não grava nada; o configurado que não existe', { skip: require('../src/navegador').acharNavegador() ? false : 'nenhum Chrome/Chromium instalado', timeout: 60000 }, async () => {
  const P = require('../src/printSite');
  const pasta = fs.mkdtempSync(path.join(HOME, 'cwd-'));
  const antes = process.cwd();
  process.chdir(pasta);
  try {
    const r = await P.testarNavegador({ navegadorPath: '' });
    assert.equal(r.encontrado, true);
    assert.ok(r.bytes > 500, `o print tem ${r.bytes} bytes`);
    assert.match(r.versao, /Chrome|Chromium/);
    assert.deepEqual(fs.readdirSync(pasta), [], 'nenhum arquivo gravado');
  } finally {
    process.chdir(antes);
  }
  assert.deepEqual(await P.testarNavegador({ navegadorPath: path.join(HOME, 'nao-existe', 'chromium') }), { encontrado: false, configurado: path.join(HOME, 'nao-existe', 'chromium') });
});
