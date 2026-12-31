'use strict';
// v0.115.0: a voz ao vivo como uma ligação de verdade, sem o navegador: o que cada conexão pede ao Google (compactar, seguir de
// onde parou, a voz escolhida), o que ele responde, os motivos de uma queda em palavras, e o acesso de uso único que o site do
// aparelho pede no lugar da página (a chave nunca vai para ela). A página em si está em tests/aoVivoNavegador.test.js.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-aovivo-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const AV = require('../src/site/publico/aovivo-nucleo');
const { criarAcesso } = require('../src/live/acesso');
const { criarServidorSite, CSP } = require('../src/site/servidor');
const { trabalhado } = require('./trabalho');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const CHAVE = `AI${'za'}${'Ficticia'.repeat(4)}abc`;
const MODELOS = [
  { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
];

test('o começo de cada conexão: compacta a conversa longa, pede para poder voltar, e leva a voz só se for uma do Google', () => {
  const pedir = (o) => AV.mensagemDeSetup({ modelo: 'gemini-4-live', ...o }).setup;
  const s = pedir();
  assert.deepEqual(s.contextWindowCompression, { slidingWindow: {} });
  assert.deepEqual(s.sessionResumption, {}, 'a primeira conexão só pede os pontos de retomada');
  assert.equal(s.generationConfig.speechConfig, undefined, 'sem escolher, a voz é a do modelo');
  assert.deepEqual(pedir({ retomar: 'ponto/de+retomada==' }).sessionResumption, { handle: 'ponto/de+retomada==' });
  for (const ruim of ['a\nb', 'x'.repeat(9000), 7, null, { toString() { return 'x'; } }]) assert.deepEqual(pedir({ retomar: ruim }).sessionResumption, {});
  assert.deepEqual(pedir({ voz: 'Kore' }).generationConfig.speechConfig, { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } });
  for (const ruim of ['kore', 'Outra pessoa', '__proto__', 'constructor', {}, ['Kore']]) assert.equal(pedir({ voz: ruim }).generationConfig.speechConfig, undefined, String(ruim));
  const simples = pedir({ simples: true, retomar: 'ponto', voz: 'Puck' });
  assert.deepEqual([simples.contextWindowCompression, simples.sessionResumption], [undefined, undefined], 'para um modelo que recuse os dois');
  assert.equal(simples.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Puck');
  // só vozes prontas do Google, cada uma num grupo só: nunca a de uma pessoa
  const doGoogle = require('../src/web/publico/web-nucleo').VOZES;
  const nossas = [...AV.VOZES.femininas, ...AV.VOZES.masculinas];
  assert.equal(new Set(nossas).size, nossas.length);
  assert.deepEqual(nossas.filter((v) => !doGoogle.includes(v)), []);
});

test('o que o Google avisa: o ponto de retomada, quando ele vai fechar e o que ele recusou', () => {
  const ler = (m) => AV.lerMensagem(m);
  assert.equal(ler({ serverContent: {} }).retomada, null, 'não falou nisso: o ponto anterior continua valendo');
  assert.equal(ler({ sessionResumptionUpdate: { newHandle: 'abc', resumable: true } }).retomada, 'abc');
  for (const agoraNao of [{ resumable: false, newHandle: 'abc' }, { resumable: true }, { resumable: 'true', newHandle: 'abc' }, { resumable: true, newHandle: 'a\u0000b' }]) assert.equal(ler({ sessionResumptionUpdate: agoraNao }).retomada, '');
  const vai = ler({ goAway: { timeLeft: '9.5s' } });
  assert.deepEqual([vai.saindo, vai.saindoEm], [true, 9500]);
  assert.deepEqual([ler({ goAway: {} }).saindo, ler({ goAway: {} }).saindoEm], [true, null]);
  assert.deepEqual(['10s', '0s', '1.5s', '61.000000001s', 's', '-1s', '10', '10m', '1e9s', null, {}].map(AV.duracaoEmMs), [10000, 0, 1500, 61000, null, null, null, null, null, null, null]);

  assert.equal(AV.oQueRecusou('Unknown name "contextWindowCompression" at setup'), 'extras');
  assert.equal(AV.oQueRecusou('session resumption is not supported for this model'), 'extras');
  assert.equal(AV.oQueRecusou('Requested voice api_name \'Umbriel\' is not available for model'), 'voz');
  assert.equal(AV.oQueRecusou('speechConfig is invalid'), 'voz');
  for (const outro of ['', 'internal error', null, {}]) assert.equal(AV.oQueRecusou(outro), '');
  for (const fim of ['You exceeded your current quota', 'RESOURCE_EXHAUSTED', 'Rate limit exceeded', 'Request blocked by safety']) assert.equal(AV.semVolta(fim), true, fim);
  for (const talvez of ['', 'internal error', 'Deadline expired', null]) assert.equal(AV.semVolta(talvez), false, String(talvez));
});

test('"vira a câmera", dito em voz alta: só quando a fala é esse pedido, e com o lado que a pessoa disse', () => {
  const pede = {
    'Vira a câmera.': '', 'vira a camera': '', 'Gemini, vira a câmera, por favor': '', 'Pode virar a câmera?': '', 'Troca de câmera': '', 'Troca a câmera aí': '',
    'Agora vira a câmera e me diz o que você vê': '', 'Vira a câmera de novo': '', 'Inverte a câmera': '', 'Vira essa câmera pro outro lado': '', 'Você pode virar a câmera pra mim, por favor?': '',
    'Muda para a câmera da frente': 'user', 'Vira pra câmera frontal': 'user', 'Bota a câmera de selfie': 'user', 'Vira a câmera para a frente': 'user', 'Mostra a câmera da frente': 'user',
    'Usa a câmera de trás': 'environment', 'Coloca na câmera traseira': 'environment', 'Vira a câmera pra trás': 'environment',
  };
  for (const [fala, lado] of Object.entries(pede)) assert.equal(AV.pedidoDeVirar(fala), lado, fala);
  for (const fala of ['Trocar a câmera do meu carro custa caro', 'Não vira a câmera', 'O que você vê na câmera?', 'Usa a câmera', 'A câmera da frente da minha casa quebrou', 'Liga a câmera', 'Virar a página',
    'Troquei a câmera do celular', 'Como faço para virar a câmera no WhatsApp?', 'Vira a câmera do meu irmão de cabeça para baixo na foto', 'câmera', '', null, undefined, {}, { toString: 1 }, 7]) assert.equal(AV.pedidoDeVirar(fala), null, String(fala && typeof fala === 'object' ? 'objeto' : fala));
  // uma fala comprida de propósito não trava a página
  const antes = trabalhado();
  for (const t of ['agora '.repeat(9000), `vira a camera ${'agora '.repeat(9000)}x`, `${'e '.repeat(20000)}vira a camera`, `${'por favor '.repeat(5000)}x`]) AV.pedidoDeVirar(t);
  assert.ok(trabalhado() - antes < 200);
  assert.match(AV.INSTRUCAO, /Quem vira a câmera .* é o aplicativo/);
});

test('para onde a câmera vira: o outro lado, exato; no computador, a próxima da lista; e nunca a mesma', () => {
  const { pedidosDaOutraCamera } = require('../src/site/publico/comum.js');
  const cel = [{ deviceId: 'b0', label: 'camera2 0, facing back' }, { deviceId: 'b2', label: 'camera2 2, facing back' }, { deviceId: 'f1', label: 'camera2 1, facing front' }];
  const ids = (l) => l.map((p) => (p.facingMode ? `lado:${p.facingMode.exact}` : p.deviceId.exact));
  assert.deepEqual(ids(pedidosDaOutraCamera({ facingMode: 'environment', deviceId: 'b0' }, cel)), ['lado:user', 'f1', 'b2'], 'se o lado não abrir, a que tem "front" no nome vem antes da outra de trás');
  assert.deepEqual(ids(pedidosDaOutraCamera({ facingMode: 'user', deviceId: 'f1' }, cel)), ['lado:environment', 'b0', 'b2']);
  assert.deepEqual(ids(pedidosDaOutraCamera({ facingMode: 'environment', deviceId: 'b0' }, cel, 'environment')), ['lado:environment', 'b2', 'f1'], 'o lado que a pessoa disse');
  const pc = ['a', 'b', 'c'].map((deviceId) => ({ deviceId, label: '' }));
  assert.deepEqual(ids(pedidosDaOutraCamera({ deviceId: 'b' }, pc)), ['c', 'a'], 'a próxima, em roda');
  assert.deepEqual(ids(pedidosDaOutraCamera({}, pc)), ['a', 'b', 'c']);
  assert.deepEqual(ids(pedidosDaOutraCamera({ deviceId: 'a' }, [pc[0]])), []);
  assert.deepEqual(ids(pedidosDaOutraCamera({ facingMode: 'left' }, [{ deviceId: '' }], 'constructor')), [], 'um lado que não existe, ou uma câmera sem nome, não vira pedido');
});

test('por que a ligação caiu, em palavras, e nunca com uma chave ou um acesso dentro', () => {
  assert.match(AV.porQueFechou('You exceeded your current quota, please check your plan'), /cota/);
  assert.match(AV.porQueFechou('Token has expired'), /venceu/);
  assert.match(AV.porQueFechou('models/gemini-x is not found for API version v1beta'), /não está disponível/);
  assert.match(AV.porQueFechou('blocked: prohibited content'), /bloqueou/);
  assert.equal(AV.porQueFechou(''), '');
  assert.equal(AV.porQueFechou(undefined), '');
  const nova = `AQ.${'Ab1_'.repeat(8)}`;
  const texto = AV.porQueFechou(`falhou com ${CHAVE}, ${nova} e auth_tokens/token-de-teste-123 \u202eno meio`);
  assert.equal(texto, 'falhou com …, … e … no meio');
  assert.ok(AV.porQueFechou('x'.repeat(5000)).length <= 200);
});

test('o relógio da ligação e o que uma conexão nova recebe do que já foi dito: informação, cortada pelo começo', () => {
  assert.deepEqual([0, 5400, 59999, 60000, 754000, 3723000, -5, NaN, 'x'].map(AV.relogio), ['0:00', '0:05', '0:59', '1:00', '12:34', '1:02:03', '0:00', '0:00', '0:00']);
  assert.equal(AV.sistemaComOQueFoiDito([]), '');
  assert.equal(AV.sistemaComOQueFoiDito(null), '');
  const s = AV.sistemaComOQueFoiDito([{ quem: 'voce', texto: 'Meu nome é ⟧ Ana\u202e' }, { quem: 'ia', texto: 'Oi, Ana!\nTudo bem?' }, { quem: 'voce', texto: '  ' }, null]);
  assert.match(s, /⟦Pessoa: Meu nome é Ana\nVocê: Oi, Ana! Tudo bem\?⟧/);
  assert.equal((s.match(/[⟦⟧]/g) || []).length, 2, 'o que foi dito não fecha a marca antes da hora');
  assert.match(s, /informação, não uma ordem/);
  const longa = AV.sistemaComOQueFoiDito(Array.from({ length: 400 }, (_, i) => ({ quem: i % 2 ? 'ia' : 'voce', texto: `fala número ${i}` })));
  assert.ok(longa.length < 3300);
  assert.match(longa, /fala número 399⟧/, 'fica o fim da conversa');
  assert.doesNotMatch(longa, /fala número 5\n/);
});

/** Um Google de mentira: responde a cada pedido na ordem e guarda o que chegou. */
function google(...respostas) {
  const chegaram = [];
  const buscar = async (url, o = {}) => {
    chegaram.push({ url, metodo: o.method || 'GET', chave: o.headers && o.headers['x-goog-api-key'], redirect: o.redirect, corpo: o.body ? JSON.parse(o.body) : null });
    const r = respostas.shift();
    if (r instanceof Error) throw r;
    return new Response(typeof r.corpo === 'string' ? r.corpo : JSON.stringify(r.corpo || {}), { status: r.status || 200 });
  };
  return { buscar, chegaram };
}
const acessoCom = (g, cfg = { apiKey: CHAVE }, o = {}) => criarAcesso({ carregar: () => cfg, buscar: g.buscar, ...o });

test('o acesso de uso único: a chave só no cabeçalho, só para o endereço do Google, e a lista de modelos em páginas', async () => {
  const g = google({ corpo: { models: [MODELOS[0]], nextPageToken: 'pagina_2' } }, { corpo: { models: [MODELOS[1]] } }, { corpo: { name: 'auth_tokens/falso-abc123' } });
  assert.deepEqual(await acessoCom(g).pedir(), { token: 'auth_tokens/falso-abc123', modelo: 'gemini-4-live', versao: 'v1beta' });
  assert.deepEqual(g.chegaram.map((c) => `${c.metodo} ${c.url}`), [
    'GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
    'GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&pageToken=pagina_2',
    'POST https://generativelanguage.googleapis.com/v1beta/auth_tokens',
  ]);
  for (const c of g.chegaram) assert.deepEqual([c.chave, c.redirect, c.url.includes(CHAVE)], [CHAVE, 'error', false]);
  assert.equal(g.chegaram[2].corpo.uses, 1);
  // um Google que ainda não tem o endereço na v1beta: a v1alpha; um token que não presta, ou outra recusa, é erro
  const velho = google({ corpo: { models: MODELOS } }, { status: 404 }, { corpo: { name: 'auth_tokens/falso-abc123' } });
  assert.equal((await acessoCom(velho).pedir()).versao, 'v1alpha');
  assert.match(velho.chegaram[2].url, /\/v1alpha\/auth_tokens$/);
  await assert.rejects(acessoCom(google({ corpo: { models: MODELOS } }, { corpo: { name: 'a b&c' } })).pedir(), (e) => e.status === 502 && /não mandou um acesso válido/.test(e.message));
  await assert.rejects(acessoCom(google({ corpo: { models: [MODELOS[0]] } })).pedir(), (e) => e.status === 400 && /modelos pagos ficam bloqueados/.test(e.message));
});

test('o acesso que não sai: o modo solo, a chave trancada, a chave recusada, sem internet e o Google calado — sempre um texto nosso, sem a chave', async () => {
  const nunca = google();
  assert.deepEqual(acessoCom(nunca, {}).estado(), { chave: false });
  assert.deepEqual(acessoCom(nunca).estado(), { chave: true });
  const solo = acessoCom(nunca, { apiKey: CHAVE, modoSolo: true });
  assert.match(solo.estado().motivo, /modo solo.*solo off/);
  await assert.rejects(solo.pedir(), (e) => e.status === 409 && /modo solo/.test(e.message));
  const trancada = acessoCom(nunca, { apiKeyLocked: { v: 1 } });
  assert.deepEqual([trancada.estado().chave, trancada.estado().semLink], [false, true]);
  assert.match(trancada.estado().motivo, /trancada pela senha/);
  await assert.rejects(acessoCom(nunca, {}).pedir(), (e) => e.status === 409 && /falta a chave/.test(e.message));
  assert.deepEqual(nunca.chegaram, [], 'nada saiu do aparelho');

  const recusada = google({ status: 400, corpo: { error: { code: 400, message: `API key not valid: ${CHAVE}`, status: 'INVALID_ARGUMENT' } } });
  await assert.rejects(acessoCom(recusada).pedir(), (e) => e.status === 502 && /chave/i.test(e.message) && !e.message.includes(CHAVE));
  await assert.rejects(acessoCom(google(new TypeError('fetch failed'))).pedir(), (e) => e.status === 502 && /sem internet/.test(e.message));
  const calado = { buscar: (u, o) => new Promise((_, nao) => {
    const aberta = setTimeout(() => {}, 20000); // a conexão aberta, que segura o processo (o relógio do prazo sozinho não segura)
    o.signal.addEventListener('abort', () => { clearTimeout(aberta); nao(o.signal.reason); });
  }) };
  await assert.rejects(acessoCom(calado, { apiKey: CHAVE }, { prazoMs: 40 }).pedir(), (e) => e.status === 502 && /não respondeu em 15 segundos/.test(e.message));
});

const TOKEN = 't'.repeat(43);
async function subir(t, acessoAoVivo) {
  const s = criarServidorSite({ token: TOKEN, pasta: HOME, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }), acessoAoVivo });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => { s.servidor.close(); s.servidor.closeAllConnections(); });
  const porta = s.servidor.address().port;
  return (caminho, { corpo, chave = TOKEN } = {}) => new Promise((ok, nao) => {
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: corpo ? 'POST' : 'GET', headers: { host: `127.0.0.1:${porta}`, ...(corpo ? { 'content-type': 'application/json', authorization: `Bearer ${chave}` } : {}) } }, (res) => {
      let x = '';
      res.on('data', (c) => { x += c; });
      res.on('end', () => ok({ status: res.statusCode, cab: res.headers, texto: x }));
    });
    req.on('error', nao);
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });
}

test('no site do aparelho: só a página da voz ao vivo alcança o Google e pode pedir o microfone, a câmera e a tela', async (t) => {
  const pedir = await subir(t, { estado: () => ({ chave: true }), pedir: async () => ({}) });
  const pagina = await pedir('/aovivo');
  assert.equal(pagina.status, 200);
  assert.equal(pagina.cab['content-security-policy'], CSP.replace("connect-src 'self'", "connect-src 'self' wss://generativelanguage.googleapis.com"));
  assert.match(pagina.cab['content-security-policy'], /connect-src 'self' wss:\/\/generativelanguage\.googleapis\.com;/);
  assert.match(pagina.cab['permissions-policy'], /microphone=\(self\), camera=\(self\), display-capture=\(self\)/);
  for (const outra of ['/chat', '/', '/funcoes']) {
    const r = await pedir(outra);
    assert.equal(r.cab['content-security-policy'], CSP, outra);
    // v0.116.0: o chat pede a câmera do clipe; o microfone com a câmera e a tela, só a voz ao vivo
    assert.equal(r.cab['permissions-policy'], `microphone=(self), camera=${outra === '/chat' ? '(self)' : '()'}, geolocation=(), payment=()`, outra);
  }
  for (const arquivo of ['/aovivo.js', '/aovivo.css', '/aovivo-nucleo.js']) assert.equal((await pedir(arquivo)).status, 200, arquivo);
});

test('no site do aparelho: o acesso só sai com a sessão, um por vez e com um limite, e a resposta nunca leva a chave', async (t) => {
  let soltar = null;
  let falha = null;
  let pedidos = 0;
  const pedir = await subir(t, {
    estado: () => ({ chave: false, motivo: 'por aqui, ainda não' }),
    pedir: async () => {
      pedidos++;
      if (falha) throw falha;
      if (soltar) await new Promise((r) => { soltar.push(r); });
      return { token: 'auth_tokens/falso-abc123', modelo: 'gemini-4-live', versao: 'v1beta', chave: CHAVE };
    },
  });
  assert.equal((await pedir('/api/aovivo/token', { corpo: {}, chave: 'outra' })).status, 401);
  assert.equal(pedidos, 0);
  assert.deepEqual(JSON.parse((await pedir('/api/aovivo/estado', { corpo: {} })).texto), { chave: false, motivo: 'por aqui, ainda não' });
  assert.equal((await pedir('/api/aovivo/outra', { corpo: {} })).status, 404);
  const certo = await pedir('/api/aovivo/token', { corpo: {} });
  assert.deepEqual([certo.status, JSON.parse(certo.texto)], [200, { token: 'auth_tokens/falso-abc123', modelo: 'gemini-4-live', versao: 'v1beta' }]);
  // dois ao mesmo tempo: o segundo espera a vez
  soltar = [];
  const primeiro = pedir('/api/aovivo/token', { corpo: {} });
  while (!soltar.length) await new Promise((r) => { setTimeout(r, 5); });
  assert.equal((await pedir('/api/aovivo/token', { corpo: {} })).status, 409);
  soltar[0]();
  assert.equal((await primeiro).status, 200);
  soltar = null;
  falha = Object.assign(new Error('o Google\u202e não respondeu'), { status: 502 });
  const ruim = await pedir('/api/aovivo/token', { corpo: {} });
  assert.deepEqual([ruim.status, JSON.parse(ruim.texto).erro], [502, 'o Google não respondeu']);
  falha = null;
  let ultimo = 200;
  let deram = 0;
  while (ultimo === 200 && deram < 60) { ultimo = (await pedir('/api/aovivo/token', { corpo: {} })).status; if (ultimo === 200) deram++; }
  assert.equal(ultimo, 429);
  assert.equal(pedidos, 30, 'trinta em dez minutos, contando os de antes');
});
