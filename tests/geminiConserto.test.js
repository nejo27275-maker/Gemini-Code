'use strict';
// v0.107.0: a lista da chave do Gemini traz modelos que não aceitam tudo (um Gemma pequeno não tem a instrução do sistema,
// as ferramentas ou a visão). O Google recusa com um 400 que diz qual parte: o mesmo pedido vai de novo sem ela, o modelo
// fica anotado, e a foto que ele não vê passa para outro modelo da chave, com um aviso. E o pensamento que alguns deles
// mandam junto (thought: true) nunca aparece como resposta. A rede aqui é falsa (as frases são as que o Google usa).
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-conserto-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.GEMINI_CODE_RETRY_MS = '0,0';
delete process.env.GEMINI_API_KEY;
fs.mkdirSync(path.join(home, '.gemini-code'), { recursive: true });
const cfgPath = path.join(home, '.gemini-code', 'config.json');
const escreverCfg = (extra = {}) => fs.writeFileSync(cfgPath, JSON.stringify({ apiKey: 'K', model: 'gemini-3.6-flash', configVersion: 99, ...extra }));
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const G = require('../src/gemini');
test.beforeEach(() => { G._esquecerTrocas(); escreverCfg(); });

const GEMMA = 'gemma-3-1b-it';
const ok = (parts) => new Response(JSON.stringify({ candidates: [{ content: { parts } }] }), { status: 200 });
const recusa = (message, status = 400) => new Response(JSON.stringify({ error: { code: status, status: status === 429 ? 'RESOURCE_EXHAUSTED' : 'INVALID_ARGUMENT', message } }), { status });
const SEM_SISTEMA = `Developer instruction is not enabled for models/${GEMMA}`;
const SEM_FERRAMENTAS = `Function calling is not enabled for models/${GEMMA}`;
const SEM_IMAGEM = `Image input modality is not enabled for models/${GEMMA}`;
const LISTA = ['gemini-3.6-flash', 'gemini-3.6-pro', GEMMA, 'learnlm-2.0-flash-experimental', 'gemini-3.6-flash-image'];

/** Um Google de mentira: `regra({ modelo, corpo })` responde a cada pedido; guarda o que foi pedido. */
function google(regra) {
  const pedidos = [];
  global.fetch = async (url, o = {}) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith('/models')) return new Response(JSON.stringify({ models: LISTA.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }), { status: 200 });
    const modelo = /models\/([^:]+):/.exec(u.pathname)[1];
    const corpo = JSON.parse(o.body);
    pedidos.push({ modelo, corpo });
    return regra({ modelo, corpo });
  };
  return pedidos;
}
const FERRAMENTA = [{ name: 'ler', description: 'lê', parameters: { type: 'object', properties: {} } }];
const FOTO = { inlineData: { mimeType: 'image/png', data: 'AAAA' } };
const temFoto = (corpo) => corpo.contents.some((c) => c.parts.some((p) => p.inlineData));

test('conserto: sem a instrução do sistema, ela vai dentro da primeira fala; sem ferramentas, o modelo só conversa e a pessoa fica sabendo; o próximo pedido já vai certo', async () => {
  const historia = [
    { role: 'user', parts: [{ text: 'leia o arquivo' }] },
    { role: 'model', parts: [{ functionCall: { name: 'ler', args: {} } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'ler', response: { resultado: 'conteúdo lido' } } }] },
  ];
  const antes = JSON.stringify(historia);
  const pedidos = google(({ corpo }) => (corpo.systemInstruction ? recusa(SEM_SISTEMA) : corpo.tools ? recusa(SEM_FERRAMENTAS) : ok([{ text: 'pronto' }])));
  const avisos = [];
  const pedir = () => G.chatWithTools({ modelName: GEMMA, systemInstruction: 'Responda em português.', history: historia, tools: FERRAMENTA, onAviso: (a) => avisos.push(a) });
  const r = await pedir();
  assert.equal(r.text(), 'pronto');
  assert.equal(pedidos.length, 3);
  const { corpo } = pedidos[2];
  assert.equal(corpo.systemInstruction, undefined);
  assert.equal(corpo.tools, undefined);
  assert.match(corpo.contents[0].parts[0].text, /Responda em português\./);
  assert.equal(corpo.contents[0].parts[1].text, 'leia o arquivo');
  assert.deepEqual(corpo.contents.slice(1).map((c) => c.parts[0].text), ['[usei a ferramenta ler]', '[resultado de ler: conteúdo lido]']);
  assert.equal(JSON.stringify(historia), antes, 'o histórico de quem chamou não muda');
  assert.equal(avisos.length, 1, 'a instrução não interessa à pessoa; as ferramentas, sim');
  assert.match(avisos[0], /ferramentas/);
  // anotado: o próximo pedido já vai do jeito dele, sem gastar as duas recusas de novo e sem repetir o aviso
  await pedir();
  assert.equal(pedidos.length, 4);
  assert.equal(avisos.length, 1);
  // é só desse modelo: outro recebe tudo
  await G.chatWithTools({ modelName: 'gemini-3.6-flash', systemInstruction: 'x', history: [{ role: 'user', parts: [{ text: 'oi' }] }], tools: FERRAMENTA }).catch(() => {});
  assert.ok(pedidos[4].corpo.systemInstruction && pedidos[4].corpo.tools);
});

test('conserto: um 400 de outra coisa sobe como erro, e a mesma recusa duas vezes não roda para sempre', async () => {
  let pedidos = google(() => recusa('Request contains an invalid argument.'));
  await assert.rejects(() => G.chatWithTools({ modelName: GEMMA, systemInstruction: 'x', history: [{ role: 'user', parts: [{ text: 'oi' }] }] }), /invalid argument/);
  assert.equal(pedidos.length, 1);
  G._esquecerTrocas();
  pedidos = google(() => recusa(SEM_SISTEMA)); // continua recusando mesmo sem a instrução
  await assert.rejects(() => G.chatWithTools({ modelName: GEMMA, systemInstruction: 'x', history: [{ role: 'user', parts: [{ text: 'oi' }] }] }), /Developer instruction/);
  assert.equal(pedidos.length, 2);
});

test('conserto: a foto que o modelo escolhido não vê vai para outro Gemini da chave, com o aviso; sem outro (ou com o modo contínuo desligado), vai a nota no lugar dela', async () => {
  const historia = [{ role: 'user', parts: [FOTO, { text: 'o que é isto?' }] }];
  const pedidos = google(({ modelo, corpo }) => (modelo === GEMMA && temFoto(corpo) ? recusa(SEM_IMAGEM) : ok([{ text: `respondeu ${modelo}` }])));
  const avisos = [];
  const pedir = () => G.chatWithTools({ modelName: GEMMA, history: historia, onAviso: (a) => avisos.push(a) });
  let r = await pedir();
  assert.equal(r.text(), 'respondeu gemini-3.6-flash');
  assert.deepEqual(pedidos.map((p) => p.modelo), [GEMMA, 'gemini-3.6-flash']);
  assert.ok(temFoto(pedidos[1].corpo));
  assert.match(avisos[0], /Quem respondeu esta mensagem foi o Gemini 3\.6 Flash\.$/);
  // já se sabe que ele não vê: a próxima foto vai direto para o outro, sem gastar a recusa
  await pedir();
  assert.deepEqual(pedidos.map((p) => p.modelo), [GEMMA, 'gemini-3.6-flash', 'gemini-3.6-flash']);
  // uma conversa sem foto continua com ele
  await G.chatWithTools({ modelName: GEMMA, history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
  assert.equal(pedidos.at(-1).modelo, GEMMA);
  // com o modo contínuo desligado, ninguém troca de modelo: a nota no lugar da foto, e o aviso
  escreverCfg({ modoContinuo: false });
  avisos.length = 0;
  r = await pedir();
  assert.equal(r.text(), `respondeu ${GEMMA}`);
  assert.ok(!temFoto(pedidos.at(-1).corpo));
  assert.match(pedidos.at(-1).corpo.contents[0].parts[0].text, /uma imagem que este modelo não consegue ver/);
  assert.match(avisos[0], /A foto não foi para ele: escolha outro modelo para isso\.$/);
});

test('o pensamento que o modelo manda junto (thought: true) nunca é resposta, nem na tela, nem no texto, nem no próximo pedido', async () => {
  const linhas = [{ text: 'deixa eu pensar', thought: true }, { text: 'A resposta ' }, { text: 'é 4.' }].map((p) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [p] } }] })}\n\n`).join('');
  google(() => new Response(linhas, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
  let tela = '';
  let r = await G.chatWithTools({ modelName: 'gemma-4-31b-it', history: [{ role: 'user', parts: [{ text: '2+2?' }] }], onText: (t) => { tela += t; } });
  assert.equal(tela, 'A resposta é 4.');
  assert.equal(r.text(), 'A resposta é 4.');
  const pedidos = google(() => ok([{ text: 'pensando', thought: true }, { text: 'oi!' }]));
  r = await G.chatWithTools({ modelName: 'gemma-4-31b-it', history: [
    { role: 'user', parts: [{ text: '2+2?' }] },
    { role: 'model', parts: [{ text: 'deixa eu pensar', thought: true }, { text: 'assinado', thought: true, thoughtSignature: 'abc' }, { text: 'é 4.' }] },
    { role: 'user', parts: [{ text: 'e agora?' }] },
  ] });
  assert.equal(r.text(), 'oi!');
  assert.deepEqual(pedidos[0].corpo.contents[1].parts.map((p) => p.text), ['assinado', 'é 4.'], 'o assinado volta como veio; o solto não gasta tokens');
});

test('modelosDeResposta: todos os que conversam (Gemini, Gemma e LearnLM), sem os de imagem; lida uma vez por hora, de novo com forcar ou com outra chave', async () => {
  let vezes = 0;
  const ler = async () => { vezes += 1; return LISTA.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })); };
  const nomes = (l) => l.map((m) => m.id).sort();
  assert.deepEqual(nomes(await G.modelosDeResposta({ ler })), ['gemini-3.6-flash', 'gemini-3.6-pro', GEMMA, 'learnlm-2.0-flash-experimental'].sort());
  await G.modelosDeResposta({ ler });
  assert.equal(vezes, 1);
  await G.modelosDeResposta({ ler, forcar: true });
  assert.equal(vezes, 2);
  escreverCfg({ apiKey: 'OUTRA' });
  await G.modelosDeResposta({ ler });
  assert.equal(vezes, 3);
});

test('esquecerPausados: a pessoa escolheu quem responde, e o modelo que o modo contínuo tinha deixado de lado volta a ser tentado', async () => {
  let esgotado = true;
  const pedidos = google(({ modelo }) => (modelo === 'gemini-3.6-pro' && esgotado
    ? new Response(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaDimensions: { model: 'gemini-3.6-pro' }, quotaValue: '50' }] }] } }), { status: 429 })
    : ok([{ text: `respondeu ${modelo}` }])));
  const pedir = async () => (await G.chatWithTools({ modelName: 'gemini-3.6-pro', history: [{ role: 'user', parts: [{ text: 'oi' }] }], onAviso: () => {} })).text();
  assert.equal(await pedir(), 'respondeu gemini-3.6-flash');
  assert.equal(await pedir(), 'respondeu gemini-3.6-flash');
  assert.deepEqual(pedidos.map((p) => p.modelo), ['gemini-3.6-pro', 'gemini-3.6-flash', 'gemini-3.6-flash'], 'de lado: não é tentado de novo');
  esgotado = false; // a pessoa ativou a cobrança, por exemplo, e escolheu o Pro de novo
  G.esquecerPausados();
  assert.equal(await pedir(), 'respondeu gemini-3.6-pro');
});
