'use strict';
// v0.96.0: o núcleo da foto com IA (src/site/publico/imagem-nucleo.js), o mesmo arquivo no Node (o terminal e o site do
// celular) e no navegador (a versão web): o Nano Banana 3 como padrão, a ordem e o aviso da chave, os apelidos, o pedido
// lido de fora, o corpo do pedido ao Google, a imagem final da resposta (nunca o rascunho do pensamento), o tipo pelos
// bytes e o aviso do reserva em palavras.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../src/site/publico/imagem-nucleo');
const GE = require('../src/site/publico/gemini-erros-nucleo');

const HOSTIS = [null, undefined, 42, true, {}, [], { toString() { throw new Error('x'); } }, { toString: 5, valueOf: 5 }, '__proto__', 'constructor', 'toString', 'hasOwnProperty'];

test('núcleo da imagem: o mesmo arquivo roda no navegador (sem require), com o Nano Banana 3 primeiro', () => {
  const codigo = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'imagem-nucleo.js'), 'utf8');
  const self = { GeminiErros: GE };
  vm.runInNewContext(codigo, { self });
  assert.equal(self.GeminiImagem.NB3, 'gemini-nano-banana-3');
  assert.equal(self.GeminiImagem.MODELOS_IMAGEM[0].id, self.GeminiImagem.NB3, 'o padrão é o primeiro da tabela');
  assert.deepEqual(Object.keys(self.GeminiImagem).sort(), Object.keys(I).sort());
  // sem lookbehind (o Safari antigo não abriria a versão web inteira) e sem nada de fora
  assert.doesNotMatch(codigo, /\(\?<[=!]/);
  assert.doesNotMatch(codigo, /\b(?:fetch|XMLHttpRequest|localStorage|document)\b/);
});

test('núcleo da imagem: a ordem da chave — só os da tabela, do melhor para o mais simples; sem lista (ou só modelos de texto), a tabela inteira, sem dizer que leu', () => {
  const tabela = I.MODELOS_IMAGEM.map((m) => m.id);
  assert.deepEqual(I.ordemDaChave(['models/gemini-3.6-flash', 'gemini-3.1-flash-image', 'models/gemini-nano-banana-3', 'gemini-nano-banana-2.1']),
    { ordem: ['gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-image'], lida: true });
  // os objetos da lista do Google ({ name }) também valem
  assert.deepEqual(I.ordemDaChave([{ name: 'models/gemini-3-pro-image' }]), { ordem: ['gemini-3-pro-image'], lida: true });
  // a -preview mais nova, quando a estável não está na lista
  assert.deepEqual(I.ordemDaChave(['gemini-nano-banana-3-preview-11-2026', 'gemini-nano-banana-3-preview-12-2026']).ordem, ['gemini-nano-banana-3-preview-12-2026']);
  for (const nada of [null, undefined, [], ['gemini-3.6-flash', 'gemini-3.6-pro'], 'gemini-nano-banana-3', 42, {}]) {
    assert.deepEqual(I.ordemDaChave(nada), { ordem: tabela, lida: false }, JSON.stringify(nada));
  }
  for (const h of HOSTIS) assert.doesNotThrow(() => I.ordemDaChave([h, 'gemini-nano-banana-3']));
  assert.deepEqual(I.ordemDaChave([...HOSTIS, 'gemini-nano-banana-3']).ordem, ['gemini-nano-banana-3']);
});

test('núcleo da imagem: o aviso quando a chave não lista o Nano Banana 3, com o modelo que vai no lugar', () => {
  assert.equal(I.avisoSemNb3(['gemini-nano-banana-3', 'gemini-3-pro-image']), null);
  assert.equal(I.avisoSemNb3(['gemini-nano-banana-3-preview-12-2026']), null, 'a prévia dele também é ele');
  assert.equal(I.avisoSemNb3(['gemini-3-pro-image', 'gemini-nano-banana-2.1']),
    'o Nano Banana 3 (o padrão) não aparece na lista de modelos da sua chave: vou usar o Nano Banana Pro, o melhor que ela tem.');
  assert.match(I.avisoSemNb3(['gemini-2.5-flash-image']), /vou usar o Nano Banana \(2\.5 Flash Image\), o melhor que ela tem\.$/);
  assert.equal(I.avisoSemNb3([]), null);
  for (const h of HOSTIS) assert.doesNotThrow(() => I.avisoSemNb3(h));
  // a ordem da chave e o aviso juntos: a lista sem o Nano Banana 3 avisa; a que não foi lida não avisa (tenta ele primeiro)
  const semNb3 = I.ordemDaChave(['gemini-nano-banana-2.1']);
  assert.equal(semNb3.lida, true);
  assert.match(I.avisoSemNb3(semNb3.ordem), /vou usar o Nano Banana 2\.1/);
  const naoLida = I.ordemDaChave(null);
  assert.equal(naoLida.ordem[0], I.NB3);
  assert.equal(I.avisoSemNb3(naoLida.ordem), null);
});

test('núcleo da imagem: os apelidos dos modelos (nb3, "Nano Banana 3", pro, 2.1, lite...) e o nome do Google; o resto é null', () => {
  const casos = {
    nb3: I.NB3, 'NB 3': I.NB3, 'Nano Banana 3': I.NB3, 'nano-banana-3': I.NB3, nano_banana_3: I.NB3, '  NANO   BANANA 3 ': I.NB3, 'banana 3': I.NB3, 'models/gemini-nano-banana-3': I.NB3,
    auto: 'auto', AUTO: 'auto', automático: 'auto', 'padrão': 'auto', melhor: 'auto', 'nano banana': 'auto',
    pro: 'gemini-3-pro-image', 'Nano Banana Pro': 'gemini-3-pro-image', 'nano-banana-pro': 'gemini-3-pro-image',
    '2.1': 'gemini-nano-banana-2.1', 'NB2.1': 'gemini-nano-banana-2.1', 'nano banana 2.1': 'gemini-nano-banana-2.1',
    nb2: 'gemini-3.1-flash-image', 'Nano Banana 2': 'gemini-3.1-flash-image', '2': 'gemini-3.1-flash-image',
    lite: 'gemini-3.1-flash-lite-image', 'nano banana 2 lite': 'gemini-3.1-flash-lite-image',
    'nano banana 2.5': 'gemini-2.5-flash-image', nb1: 'gemini-2.5-flash-image',
    // um modelo de imagem novo (fora da tabela) passa pelo nome do Google
    'gemini-4-flash-image-preview': 'gemini-4-flash-image-preview', 'gemini-nano-banana-4': 'gemini-nano-banana-4', 'nano-banana-pro-preview': 'nano-banana-pro-preview',
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.equal(I.modeloDoApelido(texto), esperado, texto);
  // o de outra empresa não vai para o Google (seria um 404 depois de perguntar); nem um caminho, nem texto solto
  for (const nao of ['gemini-3.6-flash', 'gpt-image-1', 'dall-e-3', 'flux-image-pro', 'bananas', 'banana!', 'nano banana 9', '', ' ', 'x'.repeat(101), '../gemini-image', 'gemini image']) {
    assert.equal(I.modeloDoApelido(nao), null, nao);
  }
  for (const h of HOSTIS) assert.equal(I.modeloDoApelido(h), null, String(typeof h));
  // todo apelido leva a um modelo da tabela (ou ao automático)
  const ids = new Set(I.MODELOS_IMAGEM.map((m) => m.id));
  for (const [apelido, id] of Object.entries(I.APELIDOS_IMAGEM)) assert.ok(id === 'auto' || ids.has(id), apelido);
});

test('núcleo da imagem: o pedido lido de fora — o tamanho até o teto (a versão web vai até 4K, com aviso), o fundo e a qualidade; o que não entende é um erro antes de gastar', () => {
  assert.deepEqual(I.lerPedido({ formato: 'stories', tamanho: '2k', fundo: 'Transparente', qualidade: 'máxima' }),
    { aspecto: '9:16', tamanho: '2K', fundo: 'transparente', qualidade: 'maxima', avisos: [] });
  assert.deepEqual(I.lerPedido({}), { aspecto: undefined, tamanho: undefined, fundo: 'auto', qualidade: 'normal', avisos: [] });
  assert.equal(I.lerPedido({}, { qualidadePadrao: 'rapida' }).qualidade, 'rapida');
  assert.equal(I.lerPedido({ formato: '16:9' }, { editar: true }).aspecto, undefined, 'editar mantém a proporção da foto');
  const web = { maxTamanho: '4K' };
  assert.deepEqual(I.lerPedido({ tamanho: '8K' }, web), { aspecto: undefined, tamanho: '4K', fundo: 'auto', qualidade: 'normal', avisos: ['aqui a foto vai até 4K (uma 8K pesa demais para o navegador): usei 4K.'] });
  assert.equal(I.lerPedido({ tamanho: 'max' }, web).tamanho, '4K');
  assert.deepEqual(I.lerPedido({ tamanho: 'max' }, web).avisos, []);
  assert.equal(I.lerPedido({ tamanho: '0,5K' }, web).tamanho, '512');
  assert.equal(I.lerPedido({ tamanho: 'max' }).tamanho, 'MAX', 'sem teto (o terminal), o maior do modelo');
  assert.throws(() => I.lerPedido({ tamanho: 'enorme' }, web), /tamanho "enorme" inválido: use 512, 1K, 2K, 4K ou max\./);
  assert.throws(() => I.lerPedido({ fundo: 'xadrez' }), /fundo "xadrez" inválido/);
  assert.throws(() => I.lerPedido({ qualidade: 'ultra' }), /qualidade "ultra" inválida/);
  assert.throws(() => I.lerPedido({ formato: 'constructor' }), /formato "constructor" desconhecido/);
  for (const h of HOSTIS) {
    for (const campo of ['formato', 'tamanho', 'fundo', 'qualidade']) {
      try { I.lerPedido({ [campo]: h }, web); } catch (e) { assert.ok(e instanceof Error && !/Cannot convert/.test(e.message), `${campo}: ${e.message}`); }
    }
    assert.doesNotThrow(() => I.lerPedido(h, h));
  }
});

test('núcleo da imagem: o corpo do pedido ao Google — só o que o modelo aceita, os pensamentos não voltam, a foto para editar antes do texto e o aumentar sem texto', () => {
  const nb3 = I.planoDaImagem(I.NB3, { tamanho: '2K', aspecto: '1:1' });
  assert.deepEqual(I.corpoDoPedido(nb3, 'um gato', []), {
    contents: [{ role: 'user', parts: [{ text: 'um gato' }] }],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '1:1', imageSize: '2K' } },
  });
  const maxima = I.planoDaImagem(I.NB3, { tamanho: '4K', fundo: 'transparente', qualidade: 'maxima' });
  assert.deepEqual(I.corpoDoPedido(maxima, 'um logo').generationConfig, {
    responseModalities: ['TEXT', 'IMAGE'], imageConfig: { imageSize: '4K', background: 'TRANSPARENT' }, thinkingConfig: { thinkingLevel: 'HIGH', includeThoughts: false },
  });
  const foto = { inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } };
  assert.deepEqual(I.corpoDoPedido(nb3, 'troque o fundo', [foto]).contents[0].parts, [foto, { text: 'troque o fundo' }]);
  const aumentar = I.planoDeAumentar(I.NB3, '4K');
  assert.deepEqual(I.corpoDoPedido(aumentar, 'ignorado', [foto]).contents[0].parts, [foto], 'aumentar vai só com a foto (um texto é um 400)');
  // o antigo não aceita imageSize: o pedido não leva
  assert.deepEqual(I.corpoDoPedido(I.planoDaImagem('gemini-2.5-flash-image', { tamanho: '4K' }), 'x').generationConfig, { responseModalities: ['TEXT', 'IMAGE'] });
  for (const h of HOSTIS) assert.doesNotThrow(() => I.corpoDoPedido(nb3, h, h));
});

test('núcleo da imagem: a resposta do Google — a imagem final (nunca o rascunho do pensamento) ou o motivo de não ter vindo', () => {
  const rascunho = { inlineData: { mimeType: 'image/png', data: 'UkFTQ1VOSE8=' }, thought: true };
  const final = { inlineData: { mimeType: 'image/png', data: 'RklOQUw=' } };
  const resposta = (parts, extra = {}) => ({ candidates: [{ content: { parts }, finishReason: 'STOP', ...extra }] });
  assert.equal(I.imagemFinal(I.partesDaResposta(resposta([rascunho, { text: 'Aqui está.' }, final]))), final);
  assert.equal(I.imagemFinal(I.partesDaResposta(resposta([rascunho]))), null, 'só o rascunho não é resultado');
  assert.equal(I.semImagem(resposta([{ text: 'Não posso criar imagens de pessoas reais.' }])), 'O modelo não retornou imagem. Ele disse: "Não posso criar imagens de pessoas reais."');
  assert.equal(I.semImagem(resposta([{ text: 'pensando...', thought: true }])), 'O modelo não retornou imagem. Verifique se sua conta tem acesso à geração de imagem no Google AI Studio (só no plano pago).', 'o pensamento não é a explicação');
  assert.match(I.semImagem({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }), /O Google barrou o pedido \(PROHIBITED_CONTENT\): mude a descrição\./);
  assert.match(I.semImagem(resposta([], { finishReason: 'IMAGE_SAFETY' })), /O Google barrou o pedido \(IMAGE_SAFETY\)/);
  // o texto do modelo passa limpo (sem controles nem bidi) e curto
  const sujo = I.semImagem(resposta([{ text: `ok\u202Etxt.exe\u0000 ${'a'.repeat(900)}` }]));
  assert.ok(!['\u202E', '\u0000'].some((c) => sujo.includes(c)), 'sem bidi nem NUL');
  assert.ok(sujo.length < 500);
  for (const h of HOSTIS) {
    assert.equal(I.imagemFinal(I.partesDaResposta(h)), null);
    assert.equal(typeof I.semImagem(h), 'string');
    assert.equal(I.imagemFinal(h), null);
  }
});

test('núcleo da imagem: o tipo pelos primeiros bytes (PNG, JPEG, WebP), num Buffer ou num Uint8Array; o resto é null', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
  const webp = Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ', 'latin1');
  assert.equal(I.tipoDaImagem(png), 'image/png');
  assert.equal(I.tipoDaImagem(new Uint8Array(png)), 'image/png');
  assert.equal(I.tipoDaImagem(jpeg), 'image/jpeg');
  assert.equal(I.tipoDaImagem(webp), 'image/webp');
  assert.equal(I.tipoDaImagem(Buffer.from('GIF89a......')), null, 'GIF não é o que o Google devolve');
  assert.equal(I.tipoDaImagem(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')), null);
  assert.equal(I.tipoDaImagem(png.subarray(0, 8)), null, 'curto demais');
  assert.equal(I.tipoDaImagem(Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt ', 'latin1')), null, 'um WAV também começa com RIFF');
  for (const h of HOSTIS) assert.equal(I.tipoDaImagem(h), null);
  assert.equal(I.EXTENSOES['image/png'], '.png');
  assert.equal(I.EXTENSOES.constructor, undefined, 'a tabela não herda nada');
});

test('núcleo da imagem: o aviso do reserva diz o motivo em palavras (nunca o código), só depois que ele fez a foto', () => {
  assert.equal(I.avisoDaReserva(['Nano Banana 3'], 'cota-do-dia', 'Nano Banana 2.1'), 'O Nano Banana 3 não pôde agora (a cota do dia acabou): usei o Nano Banana 2.1, no mesmo tamanho e sem custar mais.');
  assert.equal(I.avisoDaReserva(['Nano Banana 3', 'Nano Banana 2.1'], 'ocupado', 'Nano Banana 2 Lite'), 'O Nano Banana 3 e o Nano Banana 2.1 não puderam agora (o Google estava sem capacidade): usei o Nano Banana 2 Lite, no mesmo tamanho e sem custar mais.');
  assert.equal(I.avisoDaReserva(['A', 'B', 'C'], 'sem-cota', 'D'), 'O A, o B e o C não puderam agora (sem cota na sua chave): usei o D, no mesmo tamanho e sem custar mais.');
  // todo motivo que troca de modelo tem a frase dele
  for (const tipo of ['cota-do-dia', 'cota-do-minuto', 'cota', 'sem-cota', 'ocupado', 'modelo-sumiu']) {
    assert.equal(GE.trocaDeModelo(tipo), true, tipo);
    assert.ok(Object.prototype.hasOwnProperty.call(I.MOTIVOS_DA_RESERVA, tipo), tipo);
    assert.doesNotMatch(I.avisoDaReserva(['X'], tipo, 'Y'), new RegExp(`\\(${tipo}\\)`));
  }
  // um motivo desconhecido (ou de fora) não aparece; um nome com controles sai limpo
  for (const h of [...HOSTIS, 'outro', '']) assert.equal(I.avisoDaReserva(['X'], h, 'Y'), 'O X não pôde agora: usei o Y, no mesmo tamanho e sem custar mais.', typeof h);
  for (const h of HOSTIS) assert.doesNotThrow(() => I.avisoDaReserva([h, h], 'cota', h));
  const limpo = I.avisoDaReserva(['Nano\u202E Banana\u0007'], 'cota', 'Y\u200B');
  assert.ok(!['\u202E', '\u0007', '\u200B'].some((c) => limpo.includes(c)), 'sem bidi, BEL nem largura zero');
  assert.equal(I.avisoDaReserva([], 'cota', 'Y'), 'O modelo escolhido não pôde agora (a cota acabou por agora): usei o Y, no mesmo tamanho e sem custar mais.');
});

test('núcleo da imagem: o resumo da pergunta e o preço (o que a pessoa aprova antes de gastar)', () => {
  assert.equal(I.resumoDaImagem(I.planoDaImagem(I.NB3, { tamanho: '2K', aspecto: '1:1' })), 'Nano Banana 3, 2K, 1:1 — cerca de US$ 0,05 no plano pago');
  assert.equal(I.resumoDaImagem(I.planoDaImagem(I.NB3, { tamanho: '4K', fundo: 'transparente', qualidade: 'maxima' })), 'Nano Banana 3, 4K, fundo transparente, qualidade máxima — cerca de US$ 0,11 no plano pago');
  assert.equal(I.resumoDaImagem(I.planoDeAumentar(I.NB3, '8K')), 'Nano Banana 3, 8K, aumentar a foto — cerca de US$ 0,34 no plano pago');
  assert.equal(I.resumoDaImagem(I.planoDaImagem('gemini-9-image', {})), 'gemini-9-image', 'fora da tabela: sem preço inventado');
  assert.equal(I.dinheiro(0.004), 'menos de US$ 0,01');
  assert.equal(I.dinheiro(3.135), 'US$ 3,14');
  for (const h of HOSTIS.filter((x) => typeof x !== 'number')) assert.equal(I.dinheiro(h), null);
  for (const n of [-1, NaN, Infinity]) assert.equal(I.dinheiro(n), null);
  // o automático: o melhor da ordem e as reservas do mesmo tamanho, proporção e fundo, sem custar mais
  const plano = I.planoAutomatico(I.ordemDaChave(['gemini-nano-banana-3', 'gemini-3-pro-image', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-image']).ordem, { tamanho: '2K', aspecto: '1:1' });
  assert.equal(plano.modelo, I.NB3);
  assert.deepEqual(plano.reservas.map((r) => r.modelo), ['gemini-nano-banana-2.1'], 'o Pro e o 2 custam mais em 2K');
  assert.ok(plano.reservas.length < I.MAX_TENTATIVAS_IMAGEM);
});
