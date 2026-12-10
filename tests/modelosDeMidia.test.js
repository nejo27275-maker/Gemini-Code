'use strict';
// v0.94.0: os modelos de mídia do Google (src/modelosDeMidia.js) — o pedido de cada modelo só com o que ele aceita
// (tamanho, proporção, fundo transparente, pensamento), o melhor da chave, as reservas que não custam mais e o preço.
const test = require('node:test');
const assert = require('node:assert/strict');
const MM = require('../src/modelosDeMidia');

const HOSTIS = [null, undefined, 42, true, {}, [], { toString() { throw new Error('x'); } }, { toString: 5, valueOf: 5 }, '__proto__', 'constructor', 'toString'];

test('modelos de imagem: os nomes oficiais, a ordem do melhor para o mais simples e as versões -preview', () => {
  assert.deepEqual(MM.MODELOS_IMAGEM.map((m) => m.id), [
    'gemini-nano-banana-3', 'gemini-3-pro-image', 'gemini-nano-banana-2.1', 'gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-2.5-flash-image',
  ]);
  assert.equal(MM.infoDaImagem('models/gemini-nano-banana-3').nome, 'Nano Banana 3');
  assert.equal(MM.infoDaImagem('gemini-3-pro-image-preview').nome, 'Nano Banana Pro');
  assert.equal(MM.infoDaImagem('GEMINI-3.1-FLASH-IMAGE-preview-11-2026').nome, 'Nano Banana 2');
  assert.equal(MM.infoDaImagem('gemini-3.6-flash'), null, 'um modelo de texto não é de imagem');
  for (const h of HOSTIS) assert.equal(MM.infoDaImagem(h), null, String(typeof h));
  // só o Nano Banana 3 faz 8K e fundo transparente; o 512 é só do Nano Banana 2
  assert.deepEqual(MM.MODELOS_IMAGEM.filter((m) => m.tamanhos.includes('8K')).map((m) => m.id), ['gemini-nano-banana-3']);
  assert.deepEqual(MM.MODELOS_IMAGEM.filter((m) => m.fundo).map((m) => m.id), ['gemini-nano-banana-3']);
  assert.deepEqual(MM.MODELOS_IMAGEM.filter((m) => m.tamanhos.includes('512')).map((m) => m.id), ['gemini-3.1-flash-image']);
  // cada tamanho que o modelo faz tem preço
  for (const m of MM.MODELOS_IMAGEM) for (const t of (m.tamanhos.length ? m.tamanhos : ['1K'])) assert.equal(typeof m.precos[t], 'number', `${m.id} ${t}`);
});

test('lerTamanho: 1k, 8K, 0,5K, 512px, máximo; o resto é null', () => {
  const casos = [['1k', '1K'], [' 2K ', '2K'], ['4k', '4K'], ['8K', '8K'], ['512', '512'], [512, '512'], ['0,5K', '512'], ['0.5k', '512'], ['512px', '512'], ['max', 'MAX'], ['Máximo', 'MAX']];
  for (const [e, s] of casos) assert.equal(MM.lerTamanho(e), s, String(e));
  for (const e of ['3K', '16K', '1024', 'grande', '', ...HOSTIS]) assert.equal(MM.lerTamanho(e), null, typeof e === 'string' ? e : typeof e);
});

test('o pedido do Nano Banana 3: 8K, fundo transparente, pensar no máximo e as proporções compridas', () => {
  const p = MM.planoDaImagem('gemini-nano-banana-3', { tamanho: '8K', aspecto: '1:4', fundo: 'transparente', qualidade: 'maxima' });
  assert.deepEqual(p.imageConfig, { aspectRatio: '1:4', imageSize: '8K', background: 'TRANSPARENT' });
  assert.deepEqual(p.thinkingConfig, { thinkingLevel: 'HIGH' });
  assert.equal(p.preco, 0.3402);
  assert.deepEqual(p.avisos, []);
  assert.equal(MM.resumoDaImagem(p), 'Nano Banana 3, 8K, 1:4, fundo transparente, qualidade máxima — cerca de US$ 0,34 no plano pago');
  const rapido = MM.planoDaImagem('gemini-nano-banana-3', { tamanho: '512', qualidade: 'rapida', fundo: 'opaco' });
  assert.deepEqual(rapido.imageConfig, { imageSize: '1K', background: 'OPAQUE' });
  assert.deepEqual(rapido.thinkingConfig, { thinkingLevel: 'MINIMAL' });
  assert.match(rapido.avisos.join(' '), /não faz 512: usei 1K/);
  assert.equal(MM.planoDaImagem('gemini-nano-banana-3', { tamanho: 'MAX' }).imageConfig.imageSize, '8K');
});

test('cada modelo recebe só o que aceita: o que não dá vira o mais próximo, com aviso', () => {
  const pro = MM.planoDaImagem('gemini-3-pro-image', { tamanho: '8K', aspecto: '8:1', fundo: 'transparente', qualidade: 'maxima' });
  assert.deepEqual(pro.imageConfig, { aspectRatio: '21:9', imageSize: '4K' }, 'sem background nem 8:1');
  assert.equal(pro.thinkingConfig, null, 'o Pro pensa sempre: sem thinkingLevel');
  assert.equal(pro.preco, 0.24);
  assert.match(pro.avisos.join(' '), /vai até 4K: usei 4K/);
  assert.match(pro.avisos.join(' '), /não faz 8:1: usei 21:9/);
  assert.match(pro.avisos.join(' '), /fundo transparente de verdade só no Nano Banana 3/);
  const antigo = MM.planoDaImagem('gemini-2.5-flash-image', { tamanho: '4K', aspecto: '1:8' });
  assert.deepEqual(antigo.imageConfig, { aspectRatio: '9:16' }, 'o 2.5 não aceita imageSize');
  assert.match(antigo.avisos.join(' '), /só faz cerca de 1024 px/);
  const nb2 = MM.planoDaImagem('gemini-3.1-flash-image', { tamanho: '512', qualidade: 'maxima' });
  assert.deepEqual(nb2.imageConfig, { imageSize: '512' });
  assert.deepEqual(nb2.thinkingConfig, { thinkingLevel: 'HIGH' });
  assert.equal(nb2.preco, 0.045);
  // um modelo fora da tabela: só a proporção clássica, nada de tamanho nem pensamento (seria um 400)
  const fora = MM.planoDaImagem('gemini-imagem-do-futuro', { tamanho: '4K', aspecto: '4:1', qualidade: 'maxima' });
  assert.deepEqual(fora.imageConfig, { aspectRatio: '21:9' });
  assert.equal(fora.thinkingConfig, null);
  assert.equal(fora.preco, null);
  assert.equal(fora.conhecido, false);
  assert.equal(MM.resumoDaImagem(fora), 'gemini-imagem-do-futuro, 21:9');
});

test('todas as combinações: o imageConfig de cada modelo só leva tamanho, proporção e fundo que ele faz', () => {
  const proporcoes = [...MM.PROPORCOES_CLASSICAS, ...MM.PROPORCOES_COMPRIDAS, undefined];
  let n = 0;
  for (const m of MM.MODELOS_IMAGEM) {
    for (const tamanho of [...MM.TAMANHOS, 'MAX', undefined]) {
      for (const aspecto of proporcoes) {
        for (const fundo of MM.FUNDOS) {
          for (const qualidade of MM.QUALIDADES) {
            const p = MM.planoDaImagem(m.id, { tamanho, aspecto, fundo, qualidade });
            n++;
            for (const k of Object.keys(p.imageConfig)) assert.ok(['aspectRatio', 'imageSize', 'background'].includes(k), k);
            if (p.imageConfig.imageSize) assert.ok(m.tamanhos.includes(p.imageConfig.imageSize), `${m.id} ${p.imageConfig.imageSize}`);
            if (p.imageConfig.aspectRatio) {
              const aceitas = m.compridas ? [...MM.PROPORCOES_CLASSICAS, ...MM.PROPORCOES_COMPRIDAS] : MM.PROPORCOES_CLASSICAS;
              assert.ok(aceitas.includes(p.imageConfig.aspectRatio), `${m.id} ${p.imageConfig.aspectRatio}`);
            }
            if (p.imageConfig.background) assert.ok(m.fundo, m.id);
            if (p.thinkingConfig) assert.ok(m.pensar && m.pensar.includes(p.thinkingConfig.thinkingLevel), m.id);
            assert.equal(typeof p.preco, 'number');
          }
        }
      }
    }
  }
  assert.ok(n > 3000, `${n} combinações`);
});

test('as compridas viram a clássica mais parecida pela razão largura/altura', () => {
  const casos = { '1:4': '9:16', '1:8': '9:16', '4:1': '21:9', '8:1': '21:9' };
  for (const [de, para] of Object.entries(casos)) {
    assert.equal(MM.proporcaoParaModelo(MM.infoDaImagem('gemini-3-pro-image'), de).aspecto, para, de);
    assert.equal(MM.proporcaoParaModelo(MM.infoDaImagem('gemini-nano-banana-2.1'), de).aspecto, de, 'o 2.1 faz as compridas');
  }
});

test('o melhor da chave: a ordem da tabela entre os que ela enxerga, a estável antes da -preview', () => {
  assert.deepEqual(MM.ordemDaImagem([]), MM.MODELOS_IMAGEM.map((m) => m.id), 'sem lista: a tabela inteira');
  assert.deepEqual(MM.ordemDaImagem(null), MM.MODELOS_IMAGEM.map((m) => m.id));
  assert.deepEqual(MM.ordemDaImagem(['gemini-3.6-flash', 'gemini-2.5-flash-image', 'gemini-3-pro-image-preview', 'gemini-3-pro-image']), ['gemini-3-pro-image', 'gemini-2.5-flash-image']);
  assert.deepEqual(MM.ordemDaImagem([{ name: 'models/gemini-3.1-flash-image-preview' }, { name: 'models/gemini-nano-banana-3' }]), ['gemini-nano-banana-3', 'gemini-3.1-flash-image-preview']);
  assert.deepEqual(MM.ordemDaImagem(['gemini-3.6-flash', ...HOSTIS]), [], 'nenhum de imagem');
});

test('reservas: só as que fazem o mesmo tamanho, a mesma proporção e o mesmo fundo, sem custar mais', () => {
  const ordem = MM.MODELOS_IMAGEM.map((m) => m.id);
  const plano2k = MM.planoDaImagem(ordem[0], { tamanho: '2K', aspecto: '16:9' });
  assert.deepEqual(MM.reservasDaImagem(ordem, plano2k, { tamanho: '2K', aspecto: '16:9' }).map((p) => p.modelo), ['gemini-nano-banana-2.1'], 'o Pro custa mais; o 2 também');
  const transparente = MM.planoDaImagem(ordem[0], { tamanho: '2K', fundo: 'transparente' });
  assert.deepEqual(MM.reservasDaImagem(ordem, transparente, { tamanho: '2K', fundo: 'transparente' }), [], 'só o 3 faz fundo transparente');
  const oito = MM.planoDaImagem(ordem[0], { tamanho: '8K' });
  assert.deepEqual(MM.reservasDaImagem(ordem, oito, { tamanho: '8K' }), [], 'só o 3 faz 8K');
  const comprida = MM.planoDaImagem(ordem[0], { tamanho: '2K', aspecto: '1:4' });
  assert.deepEqual(MM.reservasDaImagem(ordem, comprida, { tamanho: '2K', aspecto: '1:4' }).map((p) => p.modelo), ['gemini-nano-banana-2.1']);
  assert.deepEqual(MM.reservasDaImagem(ordem, MM.planoDaImagem('gemini-imagem-do-futuro', {}), {}), [], 'preço desconhecido: sem reservas');
});

test('planejarImagem: a lista do Google lida uma vez por dia; sem lista, a tabela; o modelo fixo não troca', async () => {
  MM._esquecer();
  let vezes = 0;
  let agora = 1000;
  const listar = async () => { vezes++; return [{ name: 'gemini-3.6-flash' }, { name: 'gemini-nano-banana-2.1' }, { name: 'gemini-3-pro-image' }]; };
  const p = await MM.planejarImagem({}, { aspecto: '9:16' }, { listar, agora: () => agora });
  assert.equal(p.modelo, 'gemini-3-pro-image');
  assert.equal(p.tamanho, '2K', 'o padrão da config é 2K');
  assert.equal(p.automatico, true);
  assert.deepEqual(p.reservas.map((r) => r.modelo), ['gemini-nano-banana-2.1']);
  await MM.planejarImagem({ imagemTamanho: '4K' }, {}, { listar, agora: () => agora });
  assert.equal(vezes, 1, 'no mesmo dia, sem ler de novo');
  agora += 25 * 60 * 60 * 1000;
  await MM.planejarImagem({}, {}, { listar, agora: () => agora });
  assert.equal(vezes, 2, 'no outro dia, lê de novo');
  MM._esquecer();
  const semLista = await MM.planejarImagem({ imageModel: 'auto' }, {}, { listar: async () => { throw new Error('sem rede'); } });
  assert.equal(semLista.modelo, 'gemini-nano-banana-3', 'sem a lista, tenta o melhor da tabela');
  const fixo = await MM.planejarImagem({ imageModel: 'gemini-3.1-flash-image', imagemTamanho: '512' }, {}, { listar: async () => { throw new Error('não deveria listar'); } });
  assert.equal(fixo.modelo, 'gemini-3.1-flash-image');
  assert.equal(fixo.tamanho, '512');
  assert.deepEqual(fixo.reservas, [], 'o modelo escolhido pela pessoa não troca sozinho');
  assert.equal(MM.automatico({ imageModel: '' }), true);
  assert.equal(MM.automatico({ imageModel: 'AUTO' }), true);
  assert.equal(MM.automatico({ imageModel: { toString() { throw new Error('x'); } } }), true, 'valor hostil vira o automático');
  MM._esquecer();
});

test('planejarImagem (v0.96.0): o Nano Banana 3 é o padrão — a chave que não o lista ganha o aviso com o que vai no lugar; uma lista só de modelos de texto não conta como lida', async () => {
  MM._esquecer();
  const comNb3 = await MM.planejarImagem({}, {}, { listar: async () => [{ name: 'models/gemini-3.6-flash' }, { name: 'models/gemini-nano-banana-3' }] });
  assert.equal(comNb3.modelo, 'gemini-nano-banana-3');
  assert.equal(comNb3.tamanho, '2K');
  assert.deepEqual(comNb3.avisos, []);
  MM._esquecer();
  const semNb3 = await MM.planejarImagem({}, { aspecto: '1:1' }, { listar: async () => [{ name: 'models/gemini-nano-banana-2.1' }] });
  assert.equal(semNb3.modelo, 'gemini-nano-banana-2.1');
  assert.deepEqual(semNb3.avisos, ['o Nano Banana 3 (o padrão) não aparece na lista de modelos da sua chave: vou usar o Nano Banana 2.1, o melhor que ela tem.']);
  MM._esquecer();
  let vezes = 0;
  const soTexto = async () => { vezes++; return [{ name: 'models/gemini-3.6-flash' }]; };
  const p1 = await MM.planejarImagem({}, {}, { listar: soTexto });
  assert.equal(p1.modelo, 'gemini-nano-banana-3', 'sem nenhum modelo de imagem na lista: tenta o padrão');
  assert.deepEqual(p1.avisos, [], 'e não avisa (essa lista não diz nada sobre imagem)');
  await MM.planejarImagem({}, {}, { listar: soTexto });
  assert.equal(vezes, 2, 'essa lista não fica guardada');
  const naoLista = async () => { throw new Error('não deveria listar'); };
  const fixo = await MM.planejarImagem({ imageModel: 'gemini-3-pro-image' }, {}, { listar: naoLista });
  assert.deepEqual(fixo.avisos, ['modelo fixo na config (Nano Banana Pro); o padrão é o Nano Banana 3: gemini-code config set-image-model auto.']);
  const fixoNb3 = await MM.planejarImagem({ imageModel: 'gemini-nano-banana-3' }, {}, { listar: naoLista });
  assert.deepEqual(fixoNb3.avisos, [], 'fixo no padrão: nada a dizer');
  MM._esquecer();
});

test('dinheiro, vídeo e música: o preço que a confirmação mostra', () => {
  assert.equal(MM.dinheiro(0.0504), 'US$ 0,05');
  assert.equal(MM.dinheiro(0.3402), 'US$ 0,34');
  assert.equal(MM.dinheiro(1.04), 'US$ 1,04');
  assert.equal(MM.dinheiro(0.001), 'menos de US$ 0,01');
  for (const h of [NaN, -1, '1', null, Infinity]) assert.equal(MM.dinheiro(h), null);
  const v = MM.planoDoVideo({});
  assert.deepEqual([v.modelo, v.resolucao, v.segundos], ['gemini-omni-1.2-flash', '720p', 10]);
  assert.equal(MM.dinheiro(v.preco), 'US$ 0,70', '10 s em 720p, como na página de preços');
  assert.equal(MM.dinheiro(MM.planoDoVideo({ segundos: 15 }).preco), 'US$ 1,05');
  assert.equal(MM.planoDoVideo({ resolucao: '4K', segundos: '8s' }).resolucao, '4k');
  assert.equal(MM.planoDoVideo({ resolucao: '2160p', segundos: 3 }).segundos, 3);
  assert.throws(() => MM.planoDoVideo({ segundos: 16 }), /de 3 a 15 segundos/);
  assert.throws(() => MM.planoDoVideo({ segundos: 2 }), /de 3 a 15 segundos/);
  assert.throws(() => MM.planoDoVideo({ segundos: 'dez' }), /duração inválida/);
  assert.throws(() => MM.planoDoVideo({ resolucao: '8k' }), /resolução "8k" inválida/);
  for (const h of HOSTIS) {
    // valores hostis: nunca o erro cru do V8; ou o padrão, ou o erro claro
    try { MM.planoDoVideo({ resolucao: h, segundos: h }); } catch (e) { assert.match(e.message, /inválid|segundos/); }
  }
  assert.equal(MM.MUSICA.completa.id, 'lyria-3.5');
  assert.equal(MM.MUSICA.trecho.id, 'lyria-3-clip-preview');
});

test('vídeo: os apelidos da resolução, o formato deitado ou em pé e o resumo da pergunta', () => {
  assert.equal(MM.planoDoVideo({ resolucao: '1080' }).resolucao, '1080p');
  assert.equal(MM.planoDoVideo({ resolucao: 'Full HD' }).resolucao, '1080p');
  assert.equal(MM.planoDoVideo({ resolucao: 'hd' }).resolucao, '720p');
  assert.equal(MM.planoDoVideo({ resolucao: 'UHD' }).resolucao, '4k');
  assert.throws(() => MM.planoDoVideo({ resolucao: 'constructor' }), /resolução "constructor" inválida/, 'só os apelidos da tabela');
  assert.equal(MM.formatoDoVideo(undefined), '16:9');
  assert.equal(MM.formatoDoVideo('original'), '16:9');
  assert.equal(MM.formatoDoVideo('reels'), '9:16');
  assert.equal(MM.formatoDoVideo('Em pé'), '9:16');
  assert.equal(MM.formatoDoVideo('youtube'), '16:9');
  assert.throws(() => MM.formatoDoVideo('quadrado'), /só faz deitado \(youtube, 16:9\) ou em pé \(reels, 9:16\)/);
  assert.throws(() => MM.formatoDoVideo('__proto__'), /não dá no vídeo com IA/);
  for (const h of HOSTIS) {
    try { assert.ok(['16:9', '9:16'].includes(MM.formatoDoVideo(h))); } catch (e) { assert.match(e.message, /não dá no vídeo/); }
  }
  assert.equal(MM.resumoDoVideo(MM.planoDoVideo({})), 'Gemini Omni 1.2 Flash, 720p, 10 s, deitado (16:9), com som — cerca de US$ 0,70 no plano pago');
  assert.equal(MM.resumoDoVideo(MM.planoDoVideo({ resolucao: '4k', segundos: 15 }), '9:16'),
    'Gemini Omni 1.2 Flash, 4K (ampliado pelo Google), 15 s, em pé (9:16), com som — cerca de US$ 3,14 no plano pago');
});
