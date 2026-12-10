'use strict';
// v0.52.0: criar imagem com a API do Gemini — o pedido de verdade (formato da rede no imageConfig, a chave no
// cabeçalho), o erro de cota explicado, "sempre" nesta execução, e a imagem criada avisada ao modo site.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-criarimagem-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-criarimagem-proj-'));

const test = require('node:test');
const assert = require('node:assert/strict');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
// chave fictícia montada em pedaços: o security scan do próprio projeto acusaria o formato de uma chave real
const CHAVE = ['AIza', 'ChaveDeTeste1234567890abcdefghijklm'].join('');
const gravarConfig = (extra = {}) => fs.writeFileSync(path.join(HOME, '.gemini-code', 'config.json'), JSON.stringify({ configVersion: 99, apiKey: CHAVE, ...extra }));
gravarConfig();
test.after(() => { for (const d of [HOME, PROJ]) fs.rmSync(d, { recursive: true, force: true }); });
// v0.94.0: o automático lê a lista de modelos da chave uma vez por dia; cada teste começa sem ela
test.beforeEach(() => { require('../src/modelosDeMidia')._esquecer(); gravarConfig(); });

/** Troca o fetch global por um falso que guarda os pedidos. */
function fetchFalso(t, responder) {
  const pedidos = [];
  const original = global.fetch;
  global.fetch = async (url, init = {}) => {
    pedidos.push({ url: String(url), init, corpo: init.body ? JSON.parse(init.body) : null });
    const { status = 200, json } = responder(pedidos.at(-1));
    return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => { global.fetch = original; });
  return pedidos;
}
const imagemOk = { candidates: [{ content: { parts: [{ text: 'aqui está' }, { inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }] } }] };

// v0.94.0: a lista de modelos da chave (GET models) e o pedido da imagem no mesmo fetch falso
const LISTA = { models: ['gemini-3.6-flash', 'gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3-pro-image', 'gemini-2.5-flash-image'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) };
const ehLista = (p) => /\/v1beta\/models\?pageSize=/.test(p.url);
const pedidosDeImagem = (pedidos) => pedidos.filter((p) => !ehLista(p));

test('o pedido de verdade: o melhor Nano Banana da chave, chave no cabeçalho (nunca na URL), formato e tamanho no imageConfig', async (t) => {
  const pedidos = fetchFalso(t, (p) => ({ json: ehLista(p) ? LISTA : imagemOk }));
  const gemini = require('../src/gemini');
  const img = await gemini.generateImage({ prompt: 'um café aconchegante', aspecto: '9:16' });
  assert.equal(img.mimeType, 'image/png');
  assert.equal(img.nomeDoModelo, 'Nano Banana 3');
  assert.equal(img.tamanho, '2K', 'o padrão é 2K');
  const p = pedidosDeImagem(pedidos)[0];
  assert.match(p.url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-nano-banana-3:generateContent$/);
  for (const q of pedidos) {
    assert.ok(!q.url.includes('AIza'), 'a chave não vai na URL');
    assert.equal(q.init.headers['x-goog-api-key'], CHAVE);
  }
  assert.deepEqual(p.corpo.generationConfig, { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '9:16', imageSize: '2K' } });
  assert.deepEqual(p.corpo.contents[0].parts.at(-1), { text: 'um café aconchegante' });
  assert.ok(!('maxOutputTokens' in p.corpo.generationConfig), 'o Nano Banana não aceita maxOutputTokens');
  await gemini.generateImage({ prompt: 'sem formato' });
  assert.deepEqual(pedidosDeImagem(pedidos)[1].corpo.generationConfig, { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { imageSize: '2K' } }, 'sem formato, o modelo escolhe');
  assert.equal(pedidos.filter(ehLista).length, 1, 'a lista de modelos é lida uma vez');
});

test('o modelo antigo escolhido pela pessoa: sem imageSize (ele não aceita), só a proporção', async (t) => {
  gravarConfig({ imageModel: 'gemini-2.5-flash-image', imagemTamanho: '4K' });
  const pedidos = fetchFalso(t, () => ({ json: imagemOk }));
  const gemini = require('../src/gemini');
  const img = await gemini.generateImage({ prompt: 'um café', aspecto: '16:9' });
  assert.match(img.avisos.join(' '), /só faz cerca de 1024 px/);
  assert.equal(pedidos.length, 1, 'modelo fixo: sem ler a lista');
  assert.match(pedidos[0].url, /\/models\/gemini-2\.5-flash-image:generateContent$/);
  assert.deepEqual(pedidos[0].corpo.generationConfig, { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '16:9' } });
});

test('8K, fundo transparente e qualidade máxima chegam ao Nano Banana 3; a imagem salva é a final, nunca o rascunho do pensamento', async (t) => {
  const RASCUNHO = Buffer.from('rascunho').toString('base64');
  const resposta = { candidates: [{ content: { parts: [
    { text: 'pensando na composição', thought: true },
    { inlineData: { mimeType: 'image/png', data: RASCUNHO }, thought: true },
    { text: 'pronto' },
    { inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } },
  ] } }] };
  const pedidos = fetchFalso(t, (p) => ({ json: ehLista(p) ? LISTA : resposta }));
  const gemini = require('../src/gemini');
  const img = await gemini.generateImage({ prompt: 'um adesivo de gato', tamanho: '8k', fundo: 'transparente', qualidade: 'maxima', aspecto: '1:1' });
  assert.equal(img.data, PNG.toString('base64'), 'a imagem final, não a de rascunho (thought: true)');
  const p = pedidosDeImagem(pedidos)[0];
  assert.deepEqual(p.corpo.generationConfig, {
    responseModalities: ['TEXT', 'IMAGE'],
    imageConfig: { aspectRatio: '1:1', imageSize: '8K', background: 'TRANSPARENT' },
    thinkingConfig: { thinkingLevel: 'HIGH', includeThoughts: false },
  });
  // só rascunhos: não é imagem
  fetchFalso(t, (q) => ({ json: ehLista(q) ? LISTA : { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: RASCUNHO }, thought: true }] } }] } }));
  await assert.rejects(() => gemini.generateImage({ prompt: 'x' }), /O modelo não retornou imagem/);
});

test('o modelo não pôde (cota, ocupado): o automático tenta o reserva do mesmo tamanho e preço, e avisa; outro erro não troca', async (t) => {
  const pedidos = fetchFalso(t, (p) => {
    if (ehLista(p)) return { json: LISTA };
    if (p.url.includes('gemini-nano-banana-3')) return { status: 429, json: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generate_content_paid_tier_requests, limit: 0, model: gemini-nano-banana-3' } } };
    return { json: imagemOk };
  });
  const gemini = require('../src/gemini');
  const avisos = [];
  const img = await gemini.generateImage({ prompt: 'um farol', avisar: (m) => avisos.push(m) });
  assert.equal(img.nomeDoModelo, 'Nano Banana 2.1', 'o Pro custaria mais: pulou');
  assert.deepEqual(pedidosDeImagem(pedidos).map((p) => p.url.match(/models\/([^:]+)/)[1]), ['gemini-nano-banana-3', 'gemini-nano-banana-2.1']);
  assert.match(avisos[0], /O Nano Banana 3 não pôde agora \(sem cota na sua chave\): usei o Nano Banana 2\.1, no mesmo tamanho e sem custar mais\./);
  // com o modo contínuo desligado, não troca
  gravarConfig({ modoContinuo: false });
  require('../src/modelosDeMidia')._esquecer();
  await assert.rejects(() => gemini.generateImage({ prompt: 'um farol' }), /limit: 0/);
  // um pedido recusado (400) não troca de modelo
  gravarConfig();
  require('../src/modelosDeMidia')._esquecer();
  const p400 = fetchFalso(t, (p) => (ehLista(p) ? { json: LISTA } : { status: 400, json: { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Invalid value at imageConfig' } } }));
  await assert.rejects(() => gemini.generateImage({ prompt: 'x' }), /HTTP 400/);
  assert.equal(pedidosDeImagem(p400).length, 1);
});

test('troca de modelo (0.95.0): o aviso só sai depois que o reserva deu a foto, com todos os que não puderam', async (t) => {
  const TRES = { models: ['gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) };
  const semCota = (m) => ({ status: 429, json: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: `Quota exceeded for metric: generate_content_paid_tier_requests, limit: 0, model: ${m}` } } });
  let darNoTerceiro = true;
  const pedidos = fetchFalso(t, (p) => {
    if (ehLista(p)) return { json: TRES };
    const m = p.url.match(/models\/([^:]+)/)[1];
    return m === 'gemini-3.1-flash-lite-image' && darNoTerceiro ? { json: imagemOk } : semCota(m);
  });
  const gemini = require('../src/gemini');
  const avisos = [];
  // em 1K os três custam o mesmo: dois reservas
  const img = await gemini.generateImage({ prompt: 'um farol', tamanho: '1K', avisar: (m) => avisos.push(m) });
  assert.equal(img.nomeDoModelo, 'Nano Banana 2 Lite');
  assert.deepEqual(avisos, ['O Nano Banana 3 e o Nano Banana 2.1 não puderam agora (sem cota na sua chave): usei o Nano Banana 2 Lite, no mesmo tamanho e sem custar mais.']);
  // nenhum deu: nenhum "usei", e o erro diz quem foi tentado
  darNoTerceiro = false;
  avisos.length = 0;
  const antes = pedidosDeImagem(pedidos).length;
  await assert.rejects(() => gemini.generateImage({ prompt: 'um farol', tamanho: '1K', avisar: (m) => avisos.push(m) }),
    /Modo contínuo: tentei Nano Banana 3, Nano Banana 2\.1, Nano Banana 2 Lite; nenhum respondeu agora\./);
  assert.deepEqual(avisos, [], 'sem dizer que usou um modelo que também falhou');
  assert.equal(pedidosDeImagem(pedidos).length - antes, 3, 'no máximo 3 modelos por foto');
});

test('sem resposta em 5 minutos: a mensagem diz o que fazer e o pedido NÃO é repetido (o Google pode ter cobrado)', async (t) => {
  const original = global.fetch;
  let imagens = 0;
  global.fetch = async (url) => {
    if (/models\?pageSize=/.test(String(url))) return new Response(JSON.stringify(LISTA), { status: 200 });
    imagens++;
    const causa = Object.assign(new Error('Headers Timeout Error'), { code: 'UND_ERR_HEADERS_TIMEOUT', name: 'HeadersTimeoutError' });
    throw Object.assign(new TypeError('fetch failed'), { cause: causa });
  };
  t.after(() => { global.fetch = original; });
  const gemini = require('../src/gemini');
  await assert.rejects(() => gemini.generateImage({ prompt: 'x', tamanho: '8K', qualidade: 'maxima' }), /levou mais de 5 minutos.*tamanho menor \(2K\)/s);
  assert.equal(imagens, 1, 'sem repetir sozinho');
});

test('aumentar com IA: só a foto no pedido (sem texto nem proporção), task UPSCALE e o tamanho; só o Nano Banana 3', async (t) => {
  const foto = path.join(PROJ, 'pequena.png');
  fs.writeFileSync(foto, PNG);
  const pedidos = fetchFalso(t, (p) => ({ json: ehLista(p) ? LISTA : imagemOk }));
  const imagem = require('../src/imagem');
  const r = await imagem.aumentar(foto, { tamanho: '4k' });
  assert.match(path.basename(r.arquivo), /^pequena-4k\.png$/);
  assert.equal(r.modelo, 'Nano Banana 3');
  const p = pedidosDeImagem(pedidos)[0];
  assert.match(p.url, /\/models\/gemini-nano-banana-3:generateContent$/);
  assert.deepEqual(p.corpo.generationConfig, { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { task: 'UPSCALE', imageSize: '4K' } });
  assert.equal(p.corpo.contents[0].parts.length, 1, 'só a imagem');
  assert.ok(p.corpo.contents[0].parts[0].inlineData, 'a foto vai como inlineData');
  // a chave sem o Nano Banana 3, ou outro modelo fixo: erro claro antes de gastar
  require('../src/modelosDeMidia')._esquecer();
  const semNb3 = { models: [{ name: 'models/gemini-3-pro-image', supportedGenerationMethods: ['generateContent'] }] };
  const antes = fetchFalso(t, (q) => ({ json: ehLista(q) ? semNb3 : imagemOk }));
  await assert.rejects(() => imagem.aumentar(foto, {}), /só no Nano Banana 3, e a sua chave não o lista/);
  assert.equal(pedidosDeImagem(antes).length, 0);
  gravarConfig({ imageModel: 'gemini-3-pro-image' });
  await assert.rejects(() => imagem.aumentar(foto, {}), /só no Nano Banana 3 \(gemini-nano-banana-3\); a sua chave usa o Nano Banana Pro/);
  gravarConfig();
  await assert.rejects(() => imagem.planejar({ aumentar: true, tamanho: '16K' }), /tamanho "16K" inválido: use 2K, 4K, 8K ou max/);
  assert.match(require('../src/modelosDeMidia').planoDeAumentar('gemini-nano-banana-3', '1K').avisos.join(' '), /de 2K a 8K: usei 2K/);
});

test('o Google barrou o pedido sem explicar: a mensagem diz que foi o filtro, não a conta', async (t) => {
  fetchFalso(t, (p) => ({ json: ehLista(p) ? LISTA : { candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [] } }] } }));
  const gemini = require('../src/gemini');
  await assert.rejects(() => gemini.generateImage({ prompt: 'x' }), /O Google barrou o pedido \(IMAGE_SAFETY\): mude a descrição/);
});

test('imagem.gerar: formato da rede vira a proporção certa; formato desconhecido é recusado antes de gastar cota', async () => {
  const imagem = require('../src/imagem');
  const pedidos = [];
  const generateImage = async (o) => { pedidos.push(o); return { mimeType: 'image/png', data: PNG.toString('base64') }; };
  const casos = [['feed', '4:5'], ['stories', '9:16'], ['reels', '9:16'], ['quadrado', '1:1'], ['youtube', '16:9'], ['3:2', '3:2'], ['original', undefined], [undefined, undefined]];
  for (const [formato, esperado] of casos) {
    const r = await imagem.gerar('um pôr do sol', { formato, cwd: PROJ, generateImage });
    assert.equal(pedidos.at(-1).aspecto, esperado, String(formato));
    assert.ok(fs.readFileSync(r.arquivo).equals(PNG));
  }
  const antes = pedidos.length;
  await assert.rejects(() => imagem.gerar('x', { formato: 'banner', cwd: PROJ, generateImage }), /formato "banner" desconhecido/);
  // v0.95.0: um objeto com toString estragado no pedido é "sem descrição", nunca o erro do V8
  const hostil = { toString: 1, valueOf: 1 };
  await assert.rejects(() => imagem.gerar(hostil, { cwd: PROJ, generateImage }), /descreva a imagem que você quer/);
  await assert.rejects(() => imagem.editar(path.join(PROJ, 'nada.png'), hostil, { cwd: PROJ, generateImage }), /diga o que mudar na imagem/);
  assert.equal(pedidos.length, antes, 'não chamou a API');
});

test('cota de imagem zerada (limit: 0): a mensagem fala do modelo de IMAGEM, do plano pago e do comando certo', async (t) => {
  gravarConfig({ imageModel: 'gemini-2.5-flash-image' });
  fetchFalso(t, () => ({ status: 429, json: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-2.5-flash-image' } } }));
  const gemini = require('../src/gemini');
  await assert.rejects(() => gemini.generateImage({ prompt: 'x' }), (e) => {
    assert.match(e.message, /modelo de imagem gemini-2\.5-flash-image não tem cota liberada/);
    assert.match(e.message, /plano pago/);
    assert.match(e.message, /gemini-code config set-image-model/);
    assert.doesNotMatch(e.message, /config set-model NOME/, 'não manda trocar o modelo do chat');
    return true;
  });
  const cc = require('../src/configCommands');
  const salvos = [];
  assert.match(cc.aplicar('set-image-model', ['gemini-3-pro-image-preview'], (x) => salvos.push(x)), /Modelo de imagem: gemini-3-pro-image-preview/);
  assert.deepEqual(salvos, [{ imageModel: 'gemini-3-pro-image-preview' }]);
  assert.match(cc.aplicar('set-image-model', ['../../x y'], () => {}), /^Uso:/);
  // v0.94.0: auto, o tamanho e a qualidade
  assert.match(cc.aplicar('set-image-model', ['AUTO'], (x) => salvos.push(x)), /automático/);
  assert.deepEqual(salvos.at(-1), { imageModel: '' });
  assert.match(cc.aplicar('set-image-model', ['gemini-nano-banana-3'], (x) => salvos.push(x)), /\(Nano Banana 3\)/);
  // v0.96.0: pelo apelido (o padrão diz que é o padrão; outro diz como voltar ao padrão)
  assert.match(cc.aplicar('set-image-model', ['nano', 'banana', '3'], (x) => salvos.push(x)), /^Modelo de imagem: gemini-nano-banana-3 \(Nano Banana 3\) .*É o padrão/);
  assert.deepEqual(salvos.at(-1), { imageModel: 'gemini-nano-banana-3' });
  assert.match(cc.aplicar('set-image-model', ['pro'], (x) => salvos.push(x)), /^Modelo de imagem: gemini-3-pro-image \(Nano Banana Pro\) .*O padrão é o Nano Banana 3: gemini-code config set-image-model auto\.$/);
  assert.deepEqual(salvos.at(-1), { imageModel: 'gemini-3-pro-image' });
  assert.match(cc.aplicar('set-image-model', ['NB3'], (x) => salvos.push(x)), /Nano Banana 3/);
  assert.match(cc.aplicar('set-imagem-tamanho', ['8k'], (x) => salvos.push(x)), /Tamanho da foto com IA: 8K/);
  assert.deepEqual(salvos.at(-1), { imagemTamanho: '8K' });
  assert.match(cc.aplicar('set-imagem-tamanho', ['max'], (x) => salvos.push(x)), /o maior que o modelo fizer/);
  assert.match(cc.aplicar('set-imagem-qualidade', ['máxima'], (x) => salvos.push(x)), /máxima/);
  assert.deepEqual(salvos.at(-1), { imagemQualidade: 'maxima' });
  const antes = salvos.length;
  for (const ruim of [['16K'], [], [{ toString() { throw new Error('x'); } }], ['__proto__'], ['gpt-image-1'], ['gemini-3.6-flash']]) {
    assert.match(cc.aplicar('set-imagem-tamanho', ruim, (x) => salvos.push(x)), /^Uso:/);
    assert.match(cc.aplicar('set-imagem-qualidade', ruim, (x) => salvos.push(x)), /^Uso:/);
    assert.match(cc.aplicar('set-image-model', ruim, (x) => salvos.push(x)), /^Uso:/);
  }
  assert.equal(salvos.length, antes, 'nada gravado com valor errado');
});

test('config v6: o antigo padrão gemini-2.5-flash-image vira o automático, com aviso; um modelo escolhido fica', () => {
  const { migrarConfig, DEFAULT_CONFIG } = require('../src/config');
  assert.equal(DEFAULT_CONFIG.imageModel, '');
  assert.equal(DEFAULT_CONFIG.imagemTamanho, '2K');
  const { config, avisos } = migrarConfig({ configVersion: 5, imageModel: 'gemini-2.5-flash-image' });
  assert.equal('imageModel' in config, false);
  assert.match(avisos.join(' '), /melhor Nano Banana que a sua chave tiver/);
  const fica = migrarConfig({ configVersion: 5, imageModel: 'gemini-3-pro-image' });
  assert.equal(fica.config.imageModel, 'gemini-3-pro-image');
  assert.deepEqual(fica.avisos, []);
});

test('ferramenta "imagem": gerar pergunta (cota), "sempre" libera nesta execução, o formato chega, e a imagem é avisada ao modo site', async () => {
  const imagemTools = require('../src/tools/imagemTools');
  const midiaGerada = require('../src/midiaGerada');
  imagemTools._resetarSessao();
  const perguntas = [];
  const respostas = ['sempre'];
  const pedidos = [];
  imagemTools._testar({
    ask: async (q) => { perguntas.push(q); return respostas.shift() || 'n'; },
    loadConfig: () => ({}),
    imagem: () => {
      const real = require('../src/imagem');
      const MM = require('../src/modelosDeMidia');
      return {
        ...real,
        // o plano de verdade (pedido, preço), sem ler a lista do Google
        planejar: (o) => real.planejar({ ...o, planejarImagem: async (c, p) => ({ ...MM.planoDaImagem('gemini-nano-banana-3', { ...p, tamanho: p.tamanho || '2K' }), reservas: [] }) }),
        gerar: async (p, o) => { pedidos.push(o); const f = path.join(PROJ, `gerada-${pedidos.length}.png`); fs.writeFileSync(f, PNG); return { arquivo: f, modo: 'ia', modelo: o.plano.nome, tamanho: o.plano.tamanho, avisos: o.plano.avisos }; },
      };
    },
  });
  const avisadas = [];
  const parar = midiaGerada.observar((f) => avisadas.push(path.basename(f)));
  const antes = process.cwd();
  process.chdir(PROJ);
  try {
    const r1 = await imagemTools.execute('imagem', { acao: 'gerar', prompt: 'um gato astronauta', formato: 'stories' });
    assert.match(r1, /^Imagem criada \(com IA, Nano Banana 3 2K\): gerada-1\.png/);
    assert.match(perguntas[0], /\(s\/n\/sempre\) $/);
    // v0.94.0: a pergunta mostra o modelo, o tamanho, a proporção e o preço antes de gastar
    assert.match(perguntas[0], /Nano Banana 3, 2K, 9:16 — cerca de US\$ 0,05 no plano pago/);
    assert.equal(pedidos[0].formato, 'stories');
    assert.equal(pedidos[0].plano.imageConfig.aspectRatio, '9:16', 'a geração usa o plano que a pessoa viu');
    const r2 = await imagemTools.execute('imagem', { acao: 'gerar', prompt: 'outro gato' });
    assert.match(r2, /gerada-2\.png/);
    assert.equal(perguntas.length, 1, '"sempre": a segunda não perguntou');
    assert.deepEqual(avisadas, ['gerada-1.png', 'gerada-2.png'], 'o modo site recebe a imagem criada');
    // "sempre" vale até o preço aprovado: uma 8K (bem mais cara) pergunta de novo, e diz que pode demorar
    respostas.push('s');
    const r3 = await imagemTools.execute('imagem', { acao: 'gerar', prompt: 'um pôster', tamanho: '8K', fundo: 'transparente', proporcao: '1:4' });
    assert.match(r3, /gerada-3\.png/);
    assert.equal(perguntas.length, 2);
    assert.match(perguntas[1], /Nano Banana 3, 8K, 1:4, fundo transparente — cerca de US\$ 0,34 no plano pago\. Pode levar alguns minutos\./);
    // valores errados são recusados antes de perguntar
    assert.match(await imagemTools.execute('imagem', { acao: 'gerar', prompt: 'x', tamanho: '16K' }), /^Erro: tamanho "16K" inválido/);
    assert.match(await imagemTools.execute('imagem', { acao: 'gerar', prompt: 'x', fundo: 'verde' }), /^Erro: fundo "verde" inválido/);
    assert.match(await imagemTools.execute('imagem', { acao: 'gerar', prompt: 'x', qualidade_ia: 'ultra' }), /^Erro: qualidade "ultra" inválida/);
    assert.equal(perguntas.length, 2, 'nenhuma pergunta para um pedido errado');
    imagemTools._resetarSessao();
    assert.equal(await imagemTools.execute('imagem', { acao: 'gerar', prompt: 'mais um' }), 'Cancelado pelo usuário.', 'sem "sempre", "não" cancela');
  } finally {
    process.chdir(antes);
    parar();
    imagemTools._resetarSessao();
  }
});
