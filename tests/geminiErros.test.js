'use strict';
// v0.83.0: o núcleo dos erros da API do Gemini (src/site/publico/gemini-erros-nucleo.js), o mesmo do chat do terminal,
// do site, do "Testar tudo", da página Chaves e da versão web. Os corpos de erro seguem o formato que o Google devolve
// (google.rpc.ErrorInfo com o `reason`, google.rpc.QuotaFailure com a cota que estourou, google.rpc.RetryInfo).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/site/publico/gemini-erros-nucleo');

// as chaves de mentira, montadas em partes (a varredura de segredos do projeto acusaria o texto inteiro)
const CHAVE = 'AI' + 'zaSyD3m0Ch4v3D3Ment1r4_0123456789abc';
const ESC = String.fromCodePoint(27);
const RLO = String.fromCodePoint(0x202e);
const info = (reason, metadata = {}) => ({ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'googleapis.com', metadata: { service: 'generativelanguage.googleapis.com', ...metadata } });
const erro = (code, status, message, details) => ({ error: { code, status, message, ...(details ? { details } : {}) } });
const cotaDoDia = (modelo = 'gemini-3.6-pro') => erro(429, 'RESOURCE_EXHAUSTED',
  `You exceeded your current quota, please check your plan and billing details.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 50, model: ${modelo}\nPlease retry in 33.5s.`, [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaDimensions: { location: 'global', model: modelo }, quotaValue: '50' }] },
    { '@type': 'type.googleapis.com/google.rpc.Help', links: [{ description: 'Learn more about Gemini API quotas', url: 'https://ai.google.dev/gemini-api/docs/rate-limits' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33s' },
  ]);

test('cada recusa do Google pelo motivo dos detalhes (ErrorInfo.reason): o tipo, se é a chave e se repete', () => {
  const casos = [
    [400, erro(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', [info('API_KEY_INVALID')]), 'chave-invalida', true],
    [400, erro(400, 'INVALID_ARGUMENT', 'API key expired. Please renew the API key.', [info('API_KEY_EXPIRED')]), 'chave-vencida', true],
    [403, erro(403, 'PERMISSION_DENIED', 'Requests to this API generativelanguage.googleapis.com method google.ai.generativelanguage.v1beta.GenerativeService.GenerateContent are blocked.', [info('API_KEY_SERVICE_BLOCKED')]), 'chave-sem-esta-api', true],
    [403, erro(403, 'PERMISSION_DENIED', 'Requests from referer <empty> are blocked.', [info('API_KEY_HTTP_REFERRER_BLOCKED')]), 'chave-so-em-sites', true],
    [403, erro(403, 'PERMISSION_DENIED', 'The provided API key has an IP address restriction. The originating IP address of the call (203.0.113.7) violates this restriction.', [info('API_KEY_IP_ADDRESS_BLOCKED')]), 'chave-so-em-ips', true],
    [403, erro(403, 'PERMISSION_DENIED', 'Requests from this Android client application <empty> are blocked.', [info('API_KEY_ANDROID_APP_BLOCKED')]), 'chave-so-em-apps', true],
    [403, erro(403, 'PERMISSION_DENIED', 'Generative Language API has not been used in project 123 before or it is disabled.', [info('SERVICE_DISABLED', { consumer: 'projects/123' })]), 'api-desligada', true],
    [403, erro(403, 'PERMISSION_DENIED', `Permission denied: Consumer 'api_key:${CHAVE}' has been suspended.`, [info('CONSUMER_SUSPENDED')]), 'conta-suspensa', false],
    [403, erro(403, 'PERMISSION_DENIED', 'This API method requires billing to be enabled.', [info('BILLING_DISABLED')]), 'faturamento', false],
  ];
  for (const [status, corpo, tipo, trocarChave] of casos) {
    const r = E.lerErro({ status, corpo });
    assert.equal(r.tipo, tipo, corpo.error.message);
    assert.equal(r.trocarChave, trocarChave, tipo);
    assert.equal(r.repetir, false, tipo);
    assert.ok(r.titulo && r.oQueFazer, tipo);
  }
});

test('sem os detalhes (o erro do meio do streaming, um proxy): o motivo pela frase do Google, e pelo status por último', () => {
  const tipo = (status, message) => E.lerErro({ status, corpo: { error: { message } } }).tipo;
  assert.equal(tipo(400, 'API key not valid. Please pass a valid API key.'), 'chave-invalida');
  assert.equal(tipo(400, 'API key expired. Please renew the API key.'), 'chave-vencida');
  assert.equal(tipo(403, 'Requests to this API generativelanguage.googleapis.com method x are blocked.'), 'chave-sem-esta-api');
  assert.equal(tipo(403, 'Requests from referer https://exemplo.com/ are blocked.'), 'chave-so-em-sites');
  assert.equal(tipo(403, 'The provided API key has an IP address restriction.'), 'chave-so-em-ips');
  assert.equal(tipo(403, 'Generative Language API has not been used in project 1 before or it is disabled. Enable it by visiting x then retry.'), 'api-desligada');
  assert.equal(tipo(403, "Consumer 'projects/1' has been suspended."), 'conta-suspensa');
  assert.equal(tipo(400, 'User location is not supported for the API use.'), 'regiao');
  assert.equal(tipo(400, 'Gemini API free tier is not available in your country. Please enable billing on your project in Google AI Studio.'), 'gratis-fora-do-pais');
  assert.equal(tipo(400, 'The input token count (1200000) exceeds the maximum number of tokens allowed (1048576).'), 'grande-demais');
  assert.equal(tipo(404, 'models/gemini-1.0-pro is not found for API version v1beta, or is not supported for generateContent.'), 'modelo-sumiu');
  assert.equal(tipo(404, ''), 'modelo-sumiu');
  assert.equal(tipo(401, 'Request had invalid authentication credentials.'), 'chave-invalida');
  assert.equal(tipo(403, 'nope'), 'sem-permissao');
  assert.equal(tipo(503, 'The model is overloaded. Please try again later.'), 'ocupado');
  assert.equal(tipo(500, 'An internal error has occurred.'), 'ocupado');
  assert.equal(tipo(418, 'teapot'), 'outro');
  assert.equal(tipo(0, ''), 'outro');
  // o status HTTP vence o nome do status do Google (um 404 com "UNAVAILABLE" é o modelo, não o Gemini ocupado)
  assert.equal(E.lerErro({ status: 404, corpo: { error: { status: 'UNAVAILABLE', message: 'not found' } } }).tipo, 'modelo-sumiu');
  assert.equal(E.lerErro({ status: 0, corpo: { error: { status: 'UNAVAILABLE', message: 'x' } } }).tipo, 'ocupado');
  assert.equal(E.lerErro({ status: 400, corpo: { error: { status: 'UNAVAILABLE', message: 'x' } } }).tipo, 'outro');
  // o ocupado repete sozinho (quem chama escolhe a espera)
  assert.deepEqual([E.lerErro({ status: 503 }).repetir, E.lerErro({ status: 503 }).esperaMs], [true, 0]);
});

test('a cota: a do dia não repete (mesmo com o "tente em 33 s" do Google) e diz a hora da volta; a do minuto espera o pedido', () => {
  // a do dia: o Google manda RetryInfo de 33 s, mas ela só volta à meia-noite do horário do Pacífico
  const agora = Date.parse('2026-12-01T15:00:00Z'); // 07:00 em Los Angeles (PST): a volta é 08:00 UTC do dia 2
  const dia = E.lerErro({ status: 429, corpo: cotaDoDia(), agora });
  assert.equal(dia.tipo, 'cota-do-dia');
  assert.equal(dia.repetir, false);
  assert.equal(dia.trocarChave, false);
  const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date('2026-12-02T08:00:00Z'));
  assert.equal(E.horaDaVolta(agora), hora);
  assert.match(dia.oQueFazer, new RegExp(`^Ela volta à meia-noite do horário do Pacífico \\(às ${hora} daqui\\)\\. Até lá, use outro modelo: cada um tem a sua cota\\.$`));
  assert.deepEqual([dia.detalhes.limite, dia.detalhes.modelo, dia.detalhes.quotaId], ['50', 'gemini-3.6-pro', 'GenerateRequestsPerDayPerProjectPerModel-FreeTier']);
  // no horário de verão dos EUA (PDT), a meia-noite de lá é uma hora mais cedo daqui
  const julho = Date.parse('2026-07-01T15:00:00Z');
  assert.equal(E.horaDaVolta(julho), new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date('2026-07-02T07:00:00Z')));
  if (process.env.TZ === 'America/Sao_Paulo') {
    assert.equal(E.horaDaVolta(agora), '05:00');
    assert.equal(E.horaDaVolta(julho), '04:00');
  }
  // a do dia também pela frase (sem os detalhes)
  assert.equal(E.lerErro({ status: 429, corpo: { error: { message: 'Quota exceeded for quota metric GenerateRequestsPerDay ... per day' } } }).tipo, 'cota-do-dia');
  // a do minuto: repete depois da espera pedida (+1 s), dos detalhes, do cabeçalho ou da frase
  const minuto = E.lerErro({ status: 429, corpo: erro(429, 'RESOURCE_EXHAUSTED', 'Quota exceeded ... limit: 5', [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: '5' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12.4s' }]) });
  assert.deepEqual([minuto.tipo, minuto.repetir, minuto.esperaMs, minuto.segundos], ['cota-do-minuto', true, 14000, 13]);
  assert.match(minuto.oQueFazer, /Espere uns 13 segundos/);
  assert.equal(E.lerErro({ status: 429, corpo: { error: { message: 'x' } }, retryAfter: '30' }).esperaMs, 31000);
  assert.equal(E.lerErro({ status: 429, corpo: { error: { message: 'Please retry in 5.2s.' } } }).esperaMs, 7000);
  const data = new Date(Date.parse('2026-12-01T15:00:20Z')).toUTCString();
  assert.equal(E.lerErro({ status: 429, corpo: {}, retryAfter: data, agora: Date.parse('2026-12-01T15:00:00Z') }).esperaMs, 21000, 'o Retry-After em data');
  // a de tokens por minuto (a conversa grande)
  assert.match(E.lerErro({ status: 429, corpo: erro(429, 'RESOURCE_EXHAUSTED', 'x', [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateContentInputTokensPerModelPerMinute-FreeTier', quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_input_token_count' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '20s' }]) }).titulo, /cota de texto por minuto .*conversa está grande/);
  // espera longa demais: não fica pendurado
  const longa = E.lerErro({ status: 429, corpo: { error: { message: 'x' } }, retryAfter: '300' });
  assert.deepEqual([longa.tipo, longa.repetir], ['cota', false]);
  // "limit: 0" (o modelo não tem cota na chave) vence a do dia e a do minuto
  assert.equal(E.lerErro({ status: 429, corpo: { error: { message: 'Quota exceeded for metric: x, limit: 0, model: gemini-3.6-pro. Please retry in 3s.' } } }).tipo, 'sem-cota');
  assert.equal(E.lerErro({ status: 429, corpo: erro(429, 'RESOURCE_EXHAUSTED', 'x', [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '0' }] }]) }).tipo, 'sem-cota');
});

test('v0.84.0: a chave nova ("AQ.") sai da frase do Google, e o ACCESS_TOKEN_TYPE_UNSUPPORTED tem o seu motivo', () => {
  const nova = 'AQ' + '.Ab8RN6LxQw3rTy-_9zQw3rTy-_9zQw3rTy';
  assert.equal(E.semChaves(`key ${nova}. fim`), 'key [chave]. fim');
  assert.equal(E.semChaves(`key ${'AQ'}.Ab8RN6LxQw3r.Ty-_9zQw3rTy fim`), 'key [chave] fim'); // em partes: a varredura acusaria
  const recusada = E.lerErro({ status: 401, corpo: erro(401, 'UNAUTHENTICATED', 'Request had invalid authentication credentials. Expected OAuth 2 access token, login cookie or other valid authentication credential.', [info('ACCESS_TOKEN_TYPE_UNSUPPORTED')]) });
  assert.equal(recusada.tipo, 'chave-nova-recusada');
  assert.equal(recusada.trocarChave, true);
  assert.match(E.textoParaPessoa(recusada), /^O Google recusou a chave nova \(a que começa com AQ\.\) com o erro ACCESS_TOKEN_TYPE_UNSUPPORTED\. É um problema conhecido do Google/);
  // sem os detalhes, pela frase
  assert.equal(E.lerErro({ status: 401, corpo: { error: { message: 'Expected OAuth 2 access token, login cookie or other valid authentication credential.' } } }).tipo, 'chave-nova-recusada');
});

test('a frase do Google sai sem chave, token nem IP, sem controles nem bidi, numa linha e no máximo 300', () => {
  const suspensa = E.lerErro({ status: 403, corpo: erro(403, 'PERMISSION_DENIED', `Permission denied: Consumer 'api_key:${CHAVE}' has been suspended.`, [info('CONSUMER_SUSPENDED')]) });
  assert.ok(!JSON.stringify(suspensa).includes(CHAVE), 'a chave que o Google devolve não aparece');
  assert.match(suspensa.original, /api_key:\[chave\]/);
  const ip = E.lerErro({ status: 403, corpo: erro(403, 'PERMISSION_DENIED', 'The provided API key has an IP address restriction. The originating IP address of the call (203.0.113.7) violates this restriction.') });
  assert.match(ip.original, /\(\[seu IP\]\)/);
  assert.ok(!JSON.stringify(ip).includes('203.0.113.7'));
  assert.match(E.semChaves('The originating IP address of the call (2001:db8:85a3::8a2e:370:7334) violates this restriction.'), /\(\[seu IP\]\)/);
  assert.equal(E.semChaves('model: gemini-3.6-flash, versão 12:30'), 'model: gemini-3.6-flash, versão 12:30', 'sem a palavra IP, nada de IPv6');
  assert.equal(E.semChaves('ya29.a0AfH6SMB token e Bearer abc.def'), '[token] token e Bearer [token]');
  const sujo = E.lerErro({ status: 418, corpo: { error: { message: `linha1\nlinha2 ${ESC}[2J ${RLO}x\u200b${'y'.repeat(600)}` } } });
  assert.ok(!sujo.original.includes(ESC) && !sujo.original.includes(RLO) && !sujo.original.includes('\n') && !sujo.original.includes('\u200b'));
  assert.equal(sujo.original.length, 300);
});

test('o link de ativação da API: só o do console do Google entra no "o que fazer"', () => {
  const desligada = (url) => E.lerErro({ status: 403, corpo: erro(403, 'PERMISSION_DENIED', 'Generative Language API has not been used in project 123 before or it is disabled.', [info('SERVICE_DISABLED', { activationUrl: url })]) });
  const bom = desligada('https://console.developers.google.com/apis/api/generativelanguage.googleapis.com/overview?project=123');
  assert.match(bom.oQueFazer, /O link do Google para ligar: https:\/\/console\.developers\.google\.com\/apis\/api\/generativelanguage\.googleapis\.com\/overview\?project=123$/);
  for (const ruim of ['https://evil.example/apis', 'http://console.developers.google.com/x', 'https://console.developers.google.com.evil.example/x', 'javascript:alert(1)', 'https://console.cloud.google.com/x y']) {
    assert.doesNotMatch(desligada(ruim).oQueFazer, /O link do Google/, ruim);
    assert.equal(desligada(ruim).detalhes.link, '', ruim);
  }
});

test('a frase para a pessoa: maiúscula, o que fazer, a dica de onde trocar a chave ou o modelo e a frase do Google', () => {
  const chave = E.lerErro({ status: 400, corpo: erro(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', [info('API_KEY_INVALID')]) });
  assert.equal(E.textoParaPessoa(chave, { chave: 'Cole a nova na página Chaves.', modelo: 'Troque o modelo.' }),
    'O Google não reconheceu a chave. Confira se copiou a chave inteira, ou crie outra em aistudio.google.com/apikey. Cole a nova na página Chaves. (o Google disse: API key not valid. Please pass a valid API key.)');
  const sumiu = E.lerErro({ status: 404, corpo: { error: { message: 'models/x is not found for API version v1beta' } } });
  assert.match(E.textoParaPessoa(sumiu, { chave: 'C.', modelo: 'Troque o modelo.' }), /Escolha outro modelo\. Troque o modelo\. \(o Google disse/);
  assert.doesNotMatch(E.textoParaPessoa(sumiu, { chave: 'C.' }), / C\./, 'a dica da chave só quando é a chave');
  assert.equal(E.textoParaPessoa(E.lerErro({ status: 503 })), 'O Gemini está ocupado agora (é do Google, não da sua chave). Espere um minuto e tente de novo.');
  assert.equal(E.textoParaPessoa(chave, { comOriginal: false }), 'O Google não reconheceu a chave. Confira se copiou a chave inteira, ou crie outra em aistudio.google.com/apikey.');
});

test('entradas estranhas não quebram: sem corpo, detalhes que não são lista, lixo nos detalhes, números como texto', () => {
  for (const corpo of [undefined, null, 'texto', 42, [], {}, { error: null }, { error: 'x' }, { error: { details: 'x' } }, { error: { details: [null, 1, 'x', { reason: 7 }, { violations: 'x' }, { '@type': 'x.QuotaFailure', violations: [null, 3] }, { retryDelay: {} }] } }]) {
    for (const status of [undefined, null, 'x', 0, 400, 403, 404, 429, 500]) {
      const r = E.lerErro({ status, corpo, retryAfter: {} });
      assert.ok(E.TEXTOS[r.tipo], `${JSON.stringify(corpo)} ${status}`);
      assert.equal(typeof E.textoParaPessoa(r), 'string');
    }
  }
  // um motivo que não é nome de motivo (minúsculas, grande demais) é ignorado
  assert.equal(E.lerErro({ status: 403, corpo: erro(403, 'PERMISSION_DENIED', 'x', [{ reason: 'api_key_invalid' }, { reason: 'A'.repeat(80) }]) }).tipo, 'sem-permissao');
});

// v0.84.0: o modo contínuo — o que outro modelo resolve, quanto tempo o modelo que falhou fica de lado, a ordem dos
// modelos de reserva e o aviso da troca (o mesmo núcleo no terminal, no site e na versão web)
test('o modo contínuo: só troca de modelo no que outro modelo resolve (cota, sem capacidade, modelo que sumiu)', () => {
  for (const tipo of ['cota-do-dia', 'cota-do-minuto', 'cota', 'sem-cota', 'ocupado', 'modelo-sumiu']) assert.equal(E.trocaDeModelo(tipo), true, tipo);
  // a chave, a conta, o faturamento, a região, o pedido grande demais ou recusado: outro modelo não muda nada
  for (const tipo of ['chave-invalida', 'chave-vencida', 'sem-permissao', 'api-desligada', 'faturamento', 'regiao', 'pedido-invalido', 'grande-demais', 'outro', undefined, null, '__proto__', 'constructor']) {
    assert.equal(E.trocaDeModelo(tipo), false, String(tipo));
  }
  // e cada tipo que o núcleo conhece e troca tem um texto
  for (const tipo of E.TROCA_RESOLVE) assert.ok(E.TEXTOS[tipo], tipo);
});

test('o modo contínuo: o modelo que falhou fica de lado até a cota voltar (a do dia: a meia-noite do Pacífico)', () => {
  const agora = Date.parse('2026-12-01T15:00:00Z'); // 07:00 em Los Angeles: a cota do dia volta 08:00 UTC do dia 2
  assert.equal(E.voltaDaCota(agora), Date.parse('2026-12-02T08:00:00Z'));
  assert.equal(E.pausaDoModelo('cota-do-dia', { agora }), Date.parse('2026-12-02T08:00:00Z'));
  assert.equal(E.voltaDaCota(Date.parse('2026-07-01T15:00:00Z')), Date.parse('2026-07-02T07:00:00Z'), 'no horário de verão de lá');
  // a do minuto: pelo menos 1 minuto, ou a espera que o Google pediu, se for maior
  assert.equal(E.pausaDoModelo('cota-do-minuto', { agora }), agora + 60000);
  assert.equal(E.pausaDoModelo('cota', { agora, esperaMs: 90000 }), agora + 90000);
  assert.equal(E.pausaDoModelo('cota', { agora, esperaMs: 'x' }), agora + 60000);
  assert.equal(E.pausaDoModelo('ocupado', { agora }), agora + 120000);
  // sem cota ("limit: 0") e o modelo que sumiu não voltam sozinhos no mesmo dia
  assert.equal(E.pausaDoModelo('sem-cota', { agora }), agora + 24 * 3600000);
  assert.equal(E.pausaDoModelo('modelo-sumiu', { agora }), agora + 24 * 3600000);
});

test('o modo contínuo: os modelos de reserva — o mesmo tipo primeiro, o mais novo antes, o estável antes da prévia; nada de voz, imagem ou embedding', () => {
  const lista = ['models/gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-3.6-flash-preview-09-2026', 'gemini-3.6-pro-preview',
    'gemini-3.6-flash-lite', 'gemini-2.5-flash-lite-preview-06-17', 'gemini-2.0-flash-001',
    // nada disto serve para continuar uma conversa de texto
    'gemini-2.5-pro-preview-tts', 'gemini-2.5-flash-preview-tts', 'gemini-2.0-flash-exp-image-generation', 'gemini-2.5-flash-image-preview',
    'gemini-3.6-flash-image', 'gemini-2.0-flash-live-001', 'gemini-2.5-flash-preview-native-audio-dialog', 'gemini-embedding-001', 'text-embedding-004',
    'gemini-2.5-computer-use-preview-10-2025', '../../evil', '', null, 42, { name: 'models/gemini-3.6-pro' }, 'gemini-3.6-flash'];
  assert.deepEqual(E.modelosDeReserva(lista, 'gemini-3.6-flash'), [
    'gemini-3.6-flash-preview-09-2026', 'gemini-2.5-flash', 'gemini-2.0-flash-001',
    'gemini-3.6-flash-lite', 'gemini-2.5-flash-lite-preview-06-17',
    'gemini-3.6-pro', 'gemini-3.6-pro-preview', 'gemini-2.5-pro',
  ]);
  // do pro, o primeiro é outro pro; o que já falhou ou está de lado não volta
  assert.deepEqual(E.modelosDeReserva(lista, 'models/gemini-3.6-pro', { pular: ['gemini-2.5-pro', 'models/gemini-3.6-flash-preview-09-2026'] }).slice(0, 3),
    ['gemini-3.6-pro-preview', 'gemini-3.6-flash', 'gemini-2.5-flash']);
  // um modelo de fora do padrão (o reserva da config, por exemplo) começa pelo flash
  assert.equal(E.modelosDeReserva(lista, 'meu-modelo')[0], 'gemini-3.6-flash');
  assert.deepEqual(E.modelosDeReserva(null, 'gemini-3.6-flash'), []);
  assert.deepEqual(E.modelosDeReserva(['gemini-3.6-flash'], 'gemini-3.6-flash'), [], 'sem outro modelo: nada');
});

test('o modo contínuo: o aviso da troca diz o motivo e o modelo novo, sem nada que esconda texto', () => {
  const agora = Date.parse('2026-12-01T15:00:00Z');
  const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date('2026-12-02T08:00:00Z'));
  assert.equal(E.avisoDaTroca({ de: 'gemini-3.6-pro', para: 'gemini-3.6-flash', tipo: 'cota-do-dia', agora }),
    `O gemini-3.6-pro parou: a cota do dia dele acabou (volta às ${hora}). Continuando com o gemini-3.6-flash.`);
  assert.equal(E.avisoDaTroca({ de: 'a', para: 'b', tipo: 'cota-do-minuto' }), 'O a parou: a cota por minuto dele acabou. Continuando com o b.');
  assert.equal(E.avisoDaTroca({ de: 'a', para: 'b', tipo: 'cota' }), 'O a parou: a cota dele acabou por agora. Continuando com o b.');
  assert.equal(E.avisoDaTroca({ de: 'a', para: 'b', tipo: 'sem-cota' }), 'O a parou: a sua chave não tem cota para ele. Continuando com o b.');
  assert.equal(E.avisoDaTroca({ de: 'a', para: 'b', tipo: 'ocupado' }), 'O a parou: o Google está sem capacidade para ele agora. Continuando com o b.');
  assert.equal(E.avisoDaTroca({ de: 'a', para: 'b', tipo: 'modelo-sumiu' }), 'O a parou: o Google não oferece mais esse modelo. Continuando com o b.');
  assert.equal(E.avisoDaTroca({ de: 'a', para: 'b', tipo: '__proto__' }), 'O a parou: ele não respondeu. Continuando com o b.');
  // o nome do modelo vem da lista da chave: sem controles nem bidi, e curto
  const aviso = E.avisoDaTroca({ de: `x${ESC}[2J${RLO}y`, para: 'z'.repeat(200), tipo: 'cota' });
  const controle = (c) => { const n = c.codePointAt(0); return n < 0x20 || (n >= 0x7f && n <= 0x9f) || (n >= 0x202a && n <= 0x202e) || (n >= 0x2066 && n <= 0x2069); };
  assert.equal([...aviso].some(controle), false, 'sem controles nem bidi');
  assert.ok(aviso.length < 200);
});
