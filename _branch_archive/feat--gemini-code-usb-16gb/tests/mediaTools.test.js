'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-media-tests-home-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;

const config = require('../src/config');
const media = require('../src/tools/mediaTools');

function pasta(prefix = 'gemini-media-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function mp4Fixture() {
  const bytes = Buffer.alloc(48);
  bytes.writeUInt32BE(bytes.length, 0);
  bytes.write('ftyp', 4, 'ascii');
  bytes.write('isom', 8, 'ascii');
  bytes.writeUInt32BE(0x200, 12);
  bytes.write('isomiso2', 16, 'ascii');
  return bytes;
}

function resposta(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

test('vídeo IA usa Gemini Omni estável e grava MP4 vindo da resposta REST', async (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  const fixture = mp4Fixture();
  let request;
  global.fetch = async (url, init) => {
    request = { url, init, body: JSON.parse(init.body) };
    return resposta({
      id: 'v1_fake123456',
      status: 'completed',
      steps: [{
        type: 'model_output',
        content: [{ type: 'video', mime_type: 'video/mp4', data: fixture.toString('base64') }]
      }]
    });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await media.makeVideo('Uma cidade futurista ao pôr do sol.', root, {
    resolution: '360p',
    aspectRatio: '9:16'
  });

  assert.equal(request.url, media.API_BASE + '/interactions');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.headers['x-goog-api-key'], 'fake-media-api-key-for-tests');
  assert.equal(request.url.includes('fake-media-api-key'), false);
  assert.equal(request.body.model, 'gemini-omni-1.1-flash');
  assert.equal(request.body.input, 'Uma cidade futurista ao pôr do sol.');
  assert.deepEqual(request.body.response_format, {
    type: 'video',
    resolution: '360p',
    aspect_ratio: '9:16'
  });
  assert.equal(result.model, 'gemini-omni-1.1-flash');
  assert.equal(result.interactionId, 'v1_fake123456');
  assert.deepEqual(fs.readFileSync(result.outPath), fixture);
});

test('edição por IA usa previous_interaction_id para continuar uma geração', async (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  const fixture = mp4Fixture();
  let body;
  global.fetch = async (_url, init) => {
    body = JSON.parse(init.body);
    return resposta({
      id: 'v1_edited123',
      output_video: { data: fixture.toString('base64') }
    });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await media.editGeneratedVideo(
    'v1_original123',
    'Deixe a iluminação mais cinematográfica e preserve todo o resto.',
    root
  );

  assert.equal(body.previous_interaction_id, 'v1_original123');
  assert.equal(body.model, 'gemini-omni-1.1-flash');
  assert.equal(body.input, 'Deixe a iluminação mais cinematográfica e preserve todo o resto.');
  assert.match(result.outPath, /video-editado\.mp4$/);
  assert.deepEqual(fs.readFileSync(result.outPath), fixture);
});

test('edição por IA pode enviar um MP4 pequeno e valida o arquivo antes da chamada', async (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const inputPath = path.join(root, 'entrada.mp4');
  const fixture = mp4Fixture();
  fs.writeFileSync(inputPath, fixture);
  const originalFetch = global.fetch;
  let body;
  global.fetch = async (_url, init) => {
    body = JSON.parse(init.body);
    return resposta({
      steps: [{
        type: 'model_output',
        content: [{ type: 'video', mime_type: 'video/mp4', data: fixture.toString('base64') }]
      }]
    });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await media.editVideoFile(inputPath, 'Remova o fundo e mantenha o objeto.', root);
  assert.equal(body.input[0].type, 'video');
  assert.equal(body.input[0].mime_type, 'video/mp4');
  assert.equal(Buffer.from(body.input[0].data, 'base64').equals(fixture), true);
  assert.equal(body.input[1].type, 'text');
  assert.equal(result.model, 'gemini-omni-1.1-flash');
  assert.deepEqual(fs.readFileSync(result.outPath), fixture);
});

test('o provedor não é chamado quando o MP4 enviado é grande demais', async (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const inputPath = path.join(root, 'grande.mp4');
  fs.writeFileSync(inputPath, Buffer.alloc(media.MAX_INLINE_VIDEO_BYTES + 1));
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; return resposta({}); };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(
    media.editVideoFile(inputPath, 'Edite este vídeo.', root),
    /excede 12 MiB/
  );
  assert.equal(called, false);
});

test('erros de permissão do modelo são claros e não expõem credenciais', async (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  global.fetch = async () => resposta({
    error: { message: 'Model access denied. request token ghp_' + 'Z'.repeat(36) }
  }, 403);
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(
    media.makeVideo('Teste de geração.', root),
    (error) => {
      assert.match(error.message, /HTTP 403/);
      assert.doesNotMatch(error.message, /Z{20}/);
      return true;
    }
  );
});

test('identificadores e parâmetros incorretos são rejeitados sem chamada de rede', async (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  config.saveConfig({ apiKey: 'fake-media-api-key-for-tests' });
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; return resposta({}); };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(media.makeVideo(''), /descrição não vazia/);
  await assert.rejects(media.makeVideo('prompt', root, { resolution: '8k' }), /Resolução inválida/);
  await assert.rejects(media.editGeneratedVideo('../etc/passwd', 'prompt', root), /ID da interação/);
  assert.equal(called, false);
});

test('FFmpeg edita vídeo sintético real, corta duração e redimensiona', {
  skip: !media.ffmpegAvailable()
}, (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const input = path.join(root, 'synthetic-input.mp4');
  const output = path.join(root, 'trim-scale.mp4');
  media.executarBinario('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=880:duration=3',
    '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', input
  ]);
  const started = process.hrtime.bigint();
  const result = media.editVideoLocal(input, output, {
    start: 0.5, duration: 1.5, width: 320, height: 180
  });
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;

  assert.equal(fs.existsSync(output), true);
  assert.equal(result.metadata.width, 320);
  assert.equal(result.metadata.height, 180);
  assert.ok(result.metadata.durationSeconds >= 1.3 && result.metadata.durationSeconds <= 1.7);
  assert.ok(result.metadata.sizeBytes > 1000);
  assert.ok(elapsedMs > 0);
});

test('efeito holograma 2D gera outro vídeo válido e altera os pixels do frame', {
  skip: !media.ffmpegAvailable()
}, (t) => {
  const root = pasta();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const input = path.join(root, 'source.mp4');
  const output = path.join(root, 'hologram.mp4');
  media.executarBinario('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=2',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', input
  ]);
  const sourceStats = media.probeVideo(input);
  const result = media.makeHologramVideo(input, output);
  const outputStats = media.probeVideo(output);

  const frameHash = (file) => {
    const probe = media.executarBinario('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-i', file,
      '-frames:v', '1', '-f', 'framemd5', '-'
    ]);
    return probe.stdout.split(/\r?\n/).filter((line) => line && !line.startsWith('#')).at(-1)?.split(',').at(-1)?.trim();
  };

  assert.equal(result.effect, 'hologram-style-2d');
  assert.equal(outputStats.width, sourceStats.width);
  assert.equal(outputStats.height, sourceStats.height);
  assert.ok(outputStats.durationSeconds > 1.8);
  assert.notEqual(frameHash(input), frameHash(output), 'o filtro deve alterar os pixels, não apenas copiar o arquivo');
});

test('edição local não sobrescreve o original e rejeita dimensões inválidas', () => {
  assert.throws(() => media.editVideoLocal('/tmp/in.mp4', '/tmp/in.mp4', { duration: 1 }), /diferente do original/);
  assert.throws(() => media.editVideoLocal('/tmp/in.mp4', '/tmp/out.mp4', { width: 321 }), /número par/);
});

test.after(() => {
  try { fs.rmSync(HOME, { recursive: true, force: true }); } catch { /* cleanup */ }
});
