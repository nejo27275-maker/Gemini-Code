// Integração real de mídia: não usa mocks para FFmpeg/ffprobe.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Configuração isolada: os testes nunca leem nem sobrescrevem a configuração do usuário.
const TEST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-home-'));
process.env.HOME = TEST_HOME;
process.env.USERPROFILE = TEST_HOME;
const config = require('../src/config');
const media = require('../src/tools/mediaTools');

function mp4Fixture() {
  const bytes = Buffer.alloc(32);
  bytes.writeUInt32BE(bytes.length, 0);
  bytes.write('ftyp', 4, 'ascii');
  bytes.write('isom', 8, 'ascii');
  bytes.writeUInt32BE(0, 12);
  bytes.write('isomiso2', 16, 'ascii');
  return bytes;
}

function apiResponse(data, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[String(name).toLowerCase()] || null },
    json: async () => data
  };
}

function apiBinaryResponse(bytes, status = 200) {
  const copy = Buffer.from(bytes);
  return {
    ok: status >= 200 && status < 300,
    status,
    arrayBuffer: async () => copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength)
  };
}

test.after(() => {
  try { fs.rmSync(TEST_HOME, { recursive: true, force: true }); } catch { /* cleanup best-effort */ }
});

test('geração por IA monta o pedido do Omni 1.2 e salva o MP4 da resposta', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-ai-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const fixture = mp4Fixture();
  const originalFetch = global.fetch;
  let request;
  global.fetch = async (url, init) => {
    request = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
    return apiResponse({ id: 'v1_generated123', output_video: { data: fixture.toString('base64') } });
  };
  t.after(() => { global.fetch = originalFetch; });

  assert.equal(media.DEFAULT_VIDEO_MODEL, 'gemini-omni-1.2-flash');
  const result = await media.makeVideo('Um cenário futurista ao entardecer.', root);
  assert.equal(request.url, `${media.API_BASE}/interactions`);
  assert.equal(request.headers['x-goog-api-key'], 'fake-media-api-key-for-tests');
  assert.equal(request.body.model, 'gemini-omni-1.2-flash');
  assert.equal(request.body.input, 'Um cenário futurista ao entardecer.');
  assert.deepEqual(request.body.response_format, { type: 'video', delivery: 'uri', resolution: '720p', aspect_ratio: '16:9' });
  assert.equal(result.interactionId, 'v1_generated123');
  assert.deepEqual(fs.readFileSync(result.outPath), fixture);
});

test('geração recebe output_video.uri, aguarda ACTIVE e baixa MP4 validado', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-uri-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const fixture = mp4Fixture();
  const uri = 'https://generativelanguage.googleapis.com/v1beta/files/generated_test';
  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (calls.length === 1) {
      assert.equal(String(url), `${media.API_BASE}/interactions`);
      return apiResponse({ id: 'v1_uri12345', output_video: { uri } });
    }
    if (calls.length === 2) {
      assert.equal(String(url), `${media.API_BASE}/files/generated_test`);
      return apiResponse({ file: { name: 'files/generated_test', state: 'ACTIVE' } });
    }
    if (calls.length === 3) {
      assert.equal(String(url), `${media.API_BASE}/files/generated_test:download?alt=media`);
      return apiBinaryResponse(fixture);
    }
    throw new Error('chamada de API inesperada');
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await media.makeVideo('Um vídeo curto de teste.', root);
  assert.equal(result.interactionId, 'v1_uri12345');
  assert.deepEqual(fs.readFileSync(result.outPath), fixture);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((call) => call.init.redirect === 'error'));
  assert.ok(calls.every((call) => call.init.headers['x-goog-api-key'] === 'fake-media-api-key-for-tests'));
});

test('URI de vídeo gerado fora do domínio oficial é bloqueado antes do download', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-uri-invalid-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return apiResponse({ output_video: { uri: 'https://example.invalid/v1beta/files/secret' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.makeVideo('Um vídeo curto.', root), /URI do vídeo não pertence ao serviço oficial/);
  assert.equal(calls, 1, 'nenhuma chave nem pedido de download deve ser enviado ao host externo');
});

test('edição de geração anterior envia previous_interaction_id e grava o novo MP4', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-edit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const fixture = mp4Fixture();
  const originalFetch = global.fetch;
  let request;
  global.fetch = async (url, init) => {
    request = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
    return apiResponse({ id: 'v1_refined123', output_video: { data: fixture.toString('base64') } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await media.editGeneratedVideo('v1_original123', 'Mude apenas a iluminação.', root);
  assert.equal(request.body.model, 'gemini-omni-1.2-flash');
  assert.equal(request.body.previous_interaction_id, 'v1_original123');
  assert.deepEqual(request.body.generation_config, { video_config: { task: 'edit' } });
  assert.equal(request.body.input, 'Mude apenas a iluminação.');
  assert.equal(result.interactionId, 'v1_refined123');
  assert.deepEqual(fs.readFileSync(result.outPath), fixture);
});

test('edição de arquivo faz upload resumível e passa o URI de vídeo ao modelo', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-upload-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const input = path.join(root, 'entrada.mp4');
  const output = path.join(root, 'output');
  const fixture = mp4Fixture();
  fs.writeFileSync(input, fixture);
  const uploadUrl = 'https://generativelanguage.googleapis.com/upload/session/test';
  const uploadedUri = 'https://generativelanguage.googleapis.com/v1beta/files/file_test';
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (calls.length === 1) {
      return apiResponse({}, 200, { 'x-goog-upload-url': uploadUrl });
    }
    if (calls.length === 2) {
      assert.equal(String(url), uploadUrl);
      assert.deepEqual(Buffer.from(init.body), fixture);
      return apiResponse({ file: { name: 'files/file_test', uri: uploadedUri, state: 'ACTIVE' } });
    }
    const body = JSON.parse(init.body);
    assert.equal(String(url), `${media.API_BASE}/interactions`);
    assert.equal(body.model, 'gemini-omni-1.2-flash');
    assert.deepEqual(body.generation_config, { video_config: { task: 'edit' } });
    assert.deepEqual(body.response_format, { type: 'video', delivery: 'uri', resolution: '720p', aspect_ratio: '16:9' });
    assert.deepEqual(body.input, [
      { type: 'video', uri: uploadedUri },
      { type: 'text', text: 'Remova apenas o fundo.' }
    ]);
    return apiResponse({ id: 'v1_fileedit123', output_video: { data: fixture.toString('base64') } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await media.editVideoFile(input, 'Remova apenas o fundo.', output);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((entry) => entry.init.redirect === 'error'), 'todas as chamadas de rede devem rejeitar redirecionamentos');
  assert.equal(result.interactionId, 'v1_fileedit123');
  assert.deepEqual(fs.readFileSync(result.outPath), fixture);
});

test('formato de arquivo desconhecido é rejeitado antes de chamar a API', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-unsupported-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const input = path.join(root, 'entrada.avi');
  fs.writeFileSync(input, Buffer.from('not-a-supported-format'));
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; return apiResponse({}); };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.uploadVideoFile(input), /Formato de vídeo não suportado/);
  assert.equal(called, false);
});

test('edição por IA rejeita proporção e resolução inválidas antes de fazer upload', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-invalid-options-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const input = path.join(root, 'entrada.mp4');
  fs.writeFileSync(input, mp4Fixture());
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; return apiResponse({}); };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.editVideoFile(input, 'Edite.', root, { resolution: '8k' }), /Resolução inválida/);
  await assert.rejects(media.editGeneratedVideo('v1_original123', 'Edite.', root, { aspectRatio: '4:3' }), /Proporção inválida/);
  assert.equal(called, false);
});

test('MIME types são mapeados por extensão sem assumir MP4 por padrão', () => {
  assert.equal(media.VIDEO_MIME_TYPES['.mp4'], 'video/mp4');
  assert.equal(media.VIDEO_MIME_TYPES['.mov'], 'video/quicktime');
  assert.equal(media.VIDEO_MIME_TYPES['.webm'], 'video/webm');
  assert.equal(media.VIDEO_MIME_TYPES['.3gp'], 'video/3gpp');
  assert.equal(media.VIDEO_MIME_TYPES['.avi'], undefined);
});

test('URL da sessão de upload com porta ou caminho fora de /upload é bloqueada', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-upload-url-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const input = path.join(root, 'entrada.mp4');
  fs.writeFileSync(input, mp4Fixture());
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return apiResponse({}, 200, {
      'x-goog-upload-url': 'https://generativelanguage.googleapis.com:444/upload/session/test'
    });
  };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.uploadVideoFile(input), /destino de upload fora do domínio oficial/);
  assert.equal(calls, 1, 'o arquivo não pode ser enviado para a URL bloqueada');
});

test('URI de arquivo externo é rejeitada antes da interação de edição', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-file-uri-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const input = path.join(root, 'entrada.mp4');
  fs.writeFileSync(input, mp4Fixture());
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async (url, init = {}) => {
    calls += 1;
    if (calls === 1) {
      return apiResponse({}, 200, {
        'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/session/test'
      });
    }
    if (calls === 2) {
      return apiResponse({ file: {
        name: 'files/file_test',
        uri: 'https://example.invalid/v1beta/files/file_test',
        state: 'ACTIVE'
      } });
    }
    throw new Error('a interação não deveria ser chamada');
  };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.uploadVideoFile(input), /URI do vídeo não pertence ao serviço oficial/);
  assert.equal(calls, 2, 'o modelo não deve receber um URI de origem externo');
});

test('ffmpegAvailable informa disponibilidade de FFmpeg e ffprobe', () => {
  assert.equal(typeof media.ffmpegAvailable(), 'boolean');
});

test('resposta MP4 rejeita Base64 inválido e contêiner sem ftyp', () => {
  assert.throws(() => media.validarRespostaMP4('não-é-base64!'), /Base64/);
  assert.throws(() => media.validarRespostaMP4(Buffer.from('not an mp4 container').toString('base64')), /MP4 válido/);
});

test('edição local, efeito 2D e formato de pirâmide 4 vistas produzem MP4s reais verificáveis', {
  skip: !media.ffmpegAvailable() && 'FFmpeg e ffprobe não estão instalados neste ambiente.',
  timeout: 120_000
}, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const input = path.join(root, 'synthetic-source.mp4');
  media.executarBinario('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000',
    '-t', '3',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-shortest',
    input
  ]);

  const source = media.probeVideo(input);
  assert.equal(source.width, 640);
  assert.equal(source.height, 360);
  assert.ok(source.durationSeconds >= 2.8 && source.durationSeconds <= 3.2);
  assert.ok(source.sizeBytes > 1000);

  const editedPath = path.join(root, 'edited-320x180.mp4');
  const edited = media.editVideoLocal(input, editedPath, {
    start: 0.25,
    duration: 1.5,
    width: 320,
    height: 180
  });
  assert.equal(edited.metadata.width, 320);
  assert.equal(edited.metadata.height, 180);
  assert.ok(edited.metadata.durationSeconds >= 1.3 && edited.metadata.durationSeconds <= 1.7);
  assert.ok(fs.statSync(editedPath).size > 1000);

  const hologramPath = path.join(root, 'hologram-style-2d.mp4');
  const hologram = media.makeHologramVideo(input, hologramPath);
  assert.equal(hologram.effect, 'hologram-style-2d');
  assert.equal(hologram.metadata.width, 640);
  assert.equal(hologram.metadata.height, 360);
  assert.ok(hologram.metadata.durationSeconds >= 2.8 && hologram.metadata.durationSeconds <= 3.2);
  assert.ok(fs.statSync(hologramPath).size > 1000);
  assert.equal(fs.readFileSync(hologramPath).subarray(4, 8).toString('ascii'), 'ftyp');

  // v0.84.0: o formato da pirâmide é o do src/holograma.js (as quatro vistas em cruz, num quadrado)
  const pyramidPath = path.join(root, 'hologram-pyramid-4-view.mp4');
  const pyramid = await media.makePyramidHologramVideo(input, pyramidPath);
  assert.equal(pyramid.effect, 'pyramid-reflection-4-view');
  assert.equal(pyramid.outPath, pyramidPath);
  assert.equal(pyramid.metadata.width, pyramid.lado);
  assert.equal(pyramid.metadata.height, pyramid.lado);
  assert.ok(pyramid.vista > 0 && pyramid.vista < pyramid.lado / 2);
  assert.ok(pyramid.metadata.durationSeconds >= 2.8 && pyramid.metadata.durationSeconds <= 3.2);
  assert.ok(fs.statSync(pyramidPath).size > 1000);
  assert.equal(fs.readFileSync(pyramidPath).subarray(4, 8).toString('ascii'), 'ftyp');

  // v0.84.0: nunca sobrescreve — com a saída já existindo, o resultado vai para um nome novo ("-2")
  const existente = path.join(root, 'ja-existe.mp4');
  fs.writeFileSync(existente, 'nao mexer');
  const outro = media.editVideoLocal(input, existente, { duration: 1 });
  assert.equal(outro.outPath, path.join(root, 'ja-existe-2.mp4'));
  assert.equal(fs.readFileSync(existente, 'utf8'), 'nao mexer');
  const efeito = media.makeHologramVideo(input, hologramPath);
  assert.equal(efeito.outPath, path.join(root, 'hologram-style-2d-2.mp4'));
});

test('edição local protege o original contra mesmo caminho e hardlink', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-validation-'));
  try {
    const input = path.join(root, 'input.mp4');
    const hardlink = path.join(root, 'same-file.mp4');
    fs.writeFileSync(input, 'fixture');
    fs.linkSync(input, hardlink);
    assert.throws(() => media.editVideoLocal(input, input, { duration: 1 }), /diferente do original/);
    assert.throws(() => media.editVideoLocal(input, hardlink, { duration: 1 }), /diferente do original/);
    assert.throws(() => media.editVideoLocal(input, path.join(root, 'out.mov'), { duration: 1 }), /extensão .mp4/);
    assert.equal(fs.readFileSync(input, 'utf8'), 'fixture');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// v0.94.0: o Omni 1.2 com duração, o arquivo sempre novo, o prazo da conexão, o "Parar" e o plano grátis
test('vídeo por IA: a duração vai em response_format.duration, só quando pedida, e o resultado diz o preço', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-duracao-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const fixture = mp4Fixture();
  const corpos = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    corpos.push(JSON.parse(init.body));
    return apiResponse({ id: 'v1_duracao1', output_video: { data: fixture.toString('base64') } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const r = await media.makeVideo('A paper airplane gliding through a library. Single continuous shot.', root, { segundos: 15, resolution: '1080p', aspectRatio: '9:16' });
  assert.deepEqual(corpos[0].response_format, { type: 'video', delivery: 'uri', resolution: '1080p', aspect_ratio: '9:16', duration: '15s' });
  assert.equal(r.segundos, 15);
  assert.ok(Math.abs(r.preco - 1.56) < 1e-9, `15 s em 1080p a US$ 0,104/s: ${r.preco}`);
  // sem segundos, o pedido não leva duration (o Google faz 10 s ou o que o prompt disser)
  await media.makeVideo('Um vídeo curto.', root);
  assert.equal('duration' in corpos[1].response_format, false);
  // fora de 3 a 15 s: erro antes de qualquer pedido
  await assert.rejects(media.makeVideo('x', root, { segundos: 20 }), /de 3 a 15 segundos/);
  await assert.rejects(media.makeVideo('x', root, { segundos: { toString: 1 } }), /duração inválida/);
  assert.equal(corpos.length, 2);
});

test('vídeo por IA: um segundo vídeo nunca grava por cima do primeiro', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-novo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const primeiro = mp4Fixture();
  const segundo = Buffer.concat([mp4Fixture(), Buffer.from('segundo')]);
  const originalFetch = global.fetch;
  let vez = 0;
  global.fetch = async () => {
    vez += 1;
    return apiResponse({ output_video: { data: (vez === 1 ? primeiro : segundo).toString('base64') } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const a = await media.makeVideo('primeiro', root);
  const b = await media.makeVideo('segundo', root);
  assert.equal(a.outPath, path.join(root, 'video.mp4'));
  assert.equal(b.outPath, path.join(root, 'video-2.mp4'));
  assert.deepEqual(fs.readFileSync(a.outPath), primeiro, 'o primeiro vídeo ficou intacto');
  assert.deepEqual(fs.readFileSync(b.outPath), segundo);
  assert.deepEqual(fs.readdirSync(root).sort(), ['video-2.mp4', 'video.mp4'], 'nenhum temporário sobrou');
});

test('vídeo por IA: conexão que cai esperando o Google diz que pode ter sido cobrado e não repete', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-prazo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  let chamadas = 0;
  global.fetch = async () => {
    chamadas += 1;
    // o que o fetch do Node lança quando passam 5 minutos sem os cabeçalhos da resposta
    const causa = Object.assign(new Error('Headers Timeout Error'), { name: 'HeadersTimeoutError', code: 'UND_ERR_HEADERS_TIMEOUT' });
    throw new TypeError('fetch failed', { cause: causa });
  };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.makeVideo('A drone shot of mountains at sunrise.', root, { resolution: '4k', segundos: 15 }), (e) => {
    assert.match(e.message, /demorou demais/);
    assert.match(e.message, /pode ter feito \(e cobrado\) o vídeo/);
    assert.match(e.message, /aistudio\.google\.com\/logs/);
    assert.match(e.message, /menos segundos ou 720p/);
    return true;
  });
  assert.equal(chamadas, 1, 'nada é repetido sozinho');
  assert.deepEqual(fs.readdirSync(root), []);
});

test('vídeo por IA: "Parar" corta a espera, e um sinal já parado nem pede', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-parar-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  let chamadas = 0;
  global.fetch = (url, init) => new Promise((resolve, reject) => {
    chamadas += 1;
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  });
  t.after(() => { global.fetch = originalFetch; });

  const ctrl = new AbortController();
  const pedido = media.makeVideo('um gato', root, { signal: ctrl.signal });
  setTimeout(() => ctrl.abort(), 20);
  await assert.rejects(pedido, /Parado por você\. O pedido já tinha chegado ao Google/);
  assert.equal(chamadas, 1);
  await assert.rejects(media.makeVideo('um gato', root, { signal: AbortSignal.abort() }), /nada foi cobrado/);
  assert.equal(chamadas, 1, 'com o sinal já parado, nenhum pedido sai');
});

test('vídeo por IA: o limit: 0 do plano grátis vira a explicação do plano pago, com o modelo certo', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-cota-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  global.fetch = async () => apiResponse({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-omni-1.2-flash' } }, 429);
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.makeVideo('um gato', root), (e) => {
    assert.match(e.message, /HTTP 429\./);
    assert.match(e.message, /só funciona no plano pago do Gemini/);
    assert.match(e.message, /gemini-omni-1\.2-flash/);
    assert.doesNotMatch(e.message, /1\.1-flash/);
    assert.equal(e.motivoGoogle, 'sem-cota');
    return true;
  });
});

test('edição de arquivo por IA salva a resposta por URI (a entrega pedida)', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-edit-uri-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const input = path.join(root, 'entrada.mp4');
  const fixture = mp4Fixture();
  fs.writeFileSync(input, fixture);
  const uploadUrl = 'https://generativelanguage.googleapis.com/upload/session/test';
  const uploadedUri = 'https://generativelanguage.googleapis.com/v1beta/files/file_up';
  const gerado = 'https://generativelanguage.googleapis.com/v1beta/files/file_out';
  const originalFetch = global.fetch;
  const urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    if (urls.length === 1) return apiResponse({}, 200, { 'x-goog-upload-url': uploadUrl });
    if (urls.length === 2) return apiResponse({ file: { name: 'files/file_up', uri: uploadedUri, state: 'ACTIVE' } });
    if (urls.length === 3) return apiResponse({ id: 'v1_editadouri', output_video: { uri: gerado } });
    if (urls.length === 4) return apiResponse({ file: { name: 'files/file_out', state: 'ACTIVE' } });
    return apiBinaryResponse(fixture);
  };
  t.after(() => { global.fetch = originalFetch; });

  const r = await media.editVideoFile(input, 'Make this video anime. Keep everything else the same.', path.join(root, 'saida'));
  assert.equal(r.outPath, path.join(root, 'saida', 'video-editado.mp4'));
  assert.deepEqual(fs.readFileSync(r.outPath), fixture);
  assert.equal(urls[4], `${media.API_BASE}/files/file_out:download?alt=media`);
});
