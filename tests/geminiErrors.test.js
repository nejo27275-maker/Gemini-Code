'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { erroDaApi } = require('../src/gemini');

const msg429 =
  'You exceeded your current quota, please check your plan and billing details. ' +
  '* Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-3.1-pro';

test('429 com "limit: 0" explica que a métrica não libera chamadas e sugere escolher outro modelo Gemini', () => {
  const e = erroDaApi({
    status: 429,
    data: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: msg429 } },
    model: 'gemini-3.1-pro-preview',
    contexto: 'Erro ao chamar o modelo',
  });
  assert.match(e.message, /HTTP 429 RESOURCE_EXHAUSTED/);
  assert.match(e.message, /limit: 0/);
  assert.match(e.message, /set-model NOME_DO_MODELO/);
  assert.match(e.message, /somente a API Gemini/);
  assert.equal(e.quotaExceeded, true);
  assert.ok(e.message.includes(msg429), 'mantém a mensagem original do Google');
  assert.doesNotMatch(e.message, /Bad Request/);
});

test('429 sem tempo de espera não recomenda repetir em sequência', () => {
  const e = erroDaApi({ status: 429, data: { error: { message: 'Resource has been exhausted' } }, model: 'm', contexto: 'x' });
  assert.match(e.message, /não informou um tempo seguro/);
  assert.match(e.message, /não repita em sequência/);
  assert.equal(e.retryAfterSeconds, undefined);
});

test('429 extrai espera da mensagem e métrica/limite sem sugerir o mesmo modelo', () => {
  const e = erroDaApi({
    status: 429,
    data: { error: { status: 'RESOURCE_EXHAUSTED', message:
      'Quota exceeded for metric: generate_content_free_tier_requests, limit: 5, model: gemini-3.6-flash. Please retry in 52.38s.' } },
    model: 'gemini-3.6-flash',
    contexto: 'Erro ao chamar o modelo',
  });
  assert.equal(e.retryAfterSeconds, 53);
  assert.equal(e.quotaMetric, 'generate_content_free_tier_requests');
  assert.match(e.message, /aguardar aproximadamente 53 segundo/);
  assert.match(e.message, /limite informado: 5/);
  assert.doesNotMatch(e.message, /set-model gemini-3\.6-flash/);
  assert.match(e.message, /NÃO repetiu a chamada automaticamente/);
});

test('429 extrai RetryInfo protobuf e cabeçalho Retry-After', () => {
  const eBody = erroDaApi({
    status: 429,
    data: { error: { status: 'RESOURCE_EXHAUSTED', message: 'quota exceeded', details: [
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12.4s' },
    ] } },
    model: 'm', contexto: 'x',
  });
  assert.equal(eBody.retryAfterSeconds, 13);

  const eHeader = erroDaApi({ status: 429, data: { error: { message: 'quota exceeded' } }, retryAfter: '7', model: 'm', contexto: 'x' });
  assert.equal(eHeader.retryAfterSeconds, 7);
});

test('403 e 404 têm dicas próprias; outros status mantêm a mensagem crua', () => {
  assert.match(erroDaApi({ status: 403, data: { error: { message: 'nope' } }, model: 'm', contexto: 'x' }).message, /chave recusada/);
  assert.match(erroDaApi({ status: 404, data: { error: { message: 'nf' } }, model: 'm', contexto: 'x' }).message, /modelo não encontrado ou não disponível pra contas novas/);
  assert.match(erroDaApi({ status: 400, data: { error: { message: 'boom' } }, model: 'm', contexto: 'x' }).message, /HTTP 400.*boom/);
});

// v0.83.0: o motivo de cada recusa vem do núcleo comum (tests/geminiErros.test.js); aqui, o que o terminal e o site
// recebem: a mensagem com o cabeçalho técnico (o terminal), a frase curta `paraPessoa` (a página) e as marcas
const CHAVE_FALSA = 'AI' + 'zaSyD3m0Ch4v3D3Ment1r4_0123456789abc';
const info = (reason) => ({ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'googleapis.com' });

test('v0.83.0: a chave restrita a outras APIs diz o motivo, onde trocar, e marca a chave para a página pedir de novo', () => {
  const e = erroDaApi({
    status: 403, model: 'gemini-3.6-flash', contexto: 'Erro ao chamar o modelo (streaming)',
    data: { error: { code: 403, status: 'PERMISSION_DENIED', message: 'Requests to this API generativelanguage.googleapis.com method google.ai.generativelanguage.v1beta.GenerativeService.StreamGenerateContent are blocked.', details: [info('API_KEY_SERVICE_BLOCKED')] } },
  });
  assert.match(e.message, /HTTP 403 PERMISSION_DENIED.*: chave recusada — a chave está restrita a outras APIs, e a do Gemini não está na lista\. .*Generative Language API.*gemini-code config set-key\./);
  assert.match(e.message, /\nMensagem original: Requests to this API/);
  assert.equal(e.trocarChave, true);
  assert.equal(e.motivoGoogle, 'chave-sem-esta-api');
  assert.equal(e.status, 403);
  assert.match(e.paraPessoa, /^A chave está restrita a outras APIs, e a do Gemini não está na lista\. .* Troque a chave na página Chaves do site ou com: gemini-code config set-key\. \(o Google disse: Requests to this API/);
  assert.doesNotMatch(e.paraPessoa, /\[Gemini\]|HTTP 403|Mensagem original/, 'a frase da página não tem o cabeçalho técnico');
});

test('v0.83.0: a chave que o Google devolve na frase (a conta suspensa) e o IP da pessoa não aparecem em lugar nenhum', () => {
  const suspensa = erroDaApi({ status: 403, model: 'm', contexto: 'x', data: { error: { status: 'PERMISSION_DENIED', message: `Permission denied: Consumer 'api_key:${CHAVE_FALSA}' has been suspended.`, details: [info('CONSUMER_SUSPENDED')] } } });
  assert.ok(!suspensa.message.includes(CHAVE_FALSA) && !suspensa.paraPessoa.includes(CHAVE_FALSA));
  assert.match(suspensa.message, /o Google suspendeu o projeto ou a conta dessa chave\..*\nMensagem original: Permission denied: Consumer 'api_key:\[chave\]' has been suspended\./s);
  assert.equal(suspensa.trocarChave, false, 'outra chave do mesmo projeto não resolve');
  const ip = erroDaApi({ status: 403, model: 'm', contexto: 'x', data: { error: { message: 'The provided API key has an IP address restriction. The originating IP address of the call (203.0.113.7) violates this restriction.', details: [info('API_KEY_IP_ADDRESS_BLOCKED')] } } });
  assert.ok(!ip.message.includes('203.0.113.7') && !ip.paraPessoa.includes('203.0.113.7'));
  assert.match(ip.message, /restrição de IP/);
  // sem o JSON do erro (só o corpo cru), a chave também sai
  const cru = erroDaApi({ status: 400, model: 'm', contexto: 'x', data: { qualquer: `key=${CHAVE_FALSA}` } });
  assert.ok(!cru.message.includes(CHAVE_FALSA));
});

test('v0.83.0: a cota do dia não manda esperar segundos (nem marca a espera), diz quando volta e como trocar de modelo', () => {
  const e = erroDaApi({
    status: 429, model: 'gemini-3.6-pro', contexto: 'Erro ao chamar o modelo',
    data: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 50, model: gemini-3.6-pro\nPlease retry in 33.5s.', details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '50' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33s' }] } },
  });
  assert.equal(e.quotaExceeded, true);
  assert.equal(e.cotaDoDia, true);
  assert.equal(e.motivoGoogle, 'cota-do-dia');
  assert.equal(e.retryAfterSeconds, undefined, 'o "tente em 33 s" não vale para a cota do dia');
  assert.match(e.message, /A cota do dia do modelo gemini-3\.6-pro acabou\. Ela volta à meia-noite do horário do Pacífico/);
  assert.match(e.message, /Não adianta repetir agora/);
  assert.match(e.message, /\/model NOME no chat do terminal, ou gemini-code config set-model NOME/);
  assert.doesNotMatch(e.message, /aguardar aproximadamente/);
  assert.match(e.paraPessoa, /^A cota do dia desse modelo acabou\. Ela volta à meia-noite do horário do Pacífico.*Para trocar o modelo/);
  assert.equal(e.trocarChave, false);
});

test('v0.83.0: a região, o plano grátis fora do país e a conversa grande demais têm a sua frase (sem pedir outra chave)', () => {
  for (const [status, message, re] of [
    [400, 'User location is not supported for the API use.', /não libera a API do Gemini na região.*VPN/],
    [400, 'Gemini API free tier is not available in your country. Please enable billing on your project in Google AI Studio.', /plano grátis do Gemini não vale no país/],
    [400, 'The input token count (1200000) exceeds the maximum number of tokens allowed (1048576).', /conversa ficou grande demais.*conversa nova/],
  ]) {
    const e = erroDaApi({ status, model: 'm', contexto: 'x', data: { error: { code: status, status: 'INVALID_ARGUMENT', message } } });
    assert.match(e.message, re, message);
    assert.match(e.paraPessoa, re, message);
    assert.equal(e.trocarChave, false, message);
  }
});
