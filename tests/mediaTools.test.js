// Integração real de mídia: não usa mocks para FFmpeg/ffprobe.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const media = require('../src/tools/mediaTools');

test('ffmpegAvailable informa disponibilidade de FFmpeg e ffprobe', () => {
  assert.equal(typeof media.ffmpegAvailable(), 'boolean');
});

test('resposta MP4 rejeita Base64 inválido e contêiner sem ftyp', () => {
  assert.throws(() => media.validarRespostaMP4('não-é-base64!'), /Base64/);
  assert.throws(() => media.validarRespostaMP4(Buffer.from('not an mp4 container').toString('base64')), /MP4 válido/);
});

test('edição local e efeito holográfico 2D produzem MP4s reais verificáveis', {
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
});

test('edição local protege o arquivo original e valida a extensão de saída', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-validation-'));
  try {
    const input = path.join(root, 'input.mp4');
    fs.writeFileSync(input, 'fixture');
    assert.throws(() => media.editVideoLocal(input, input, { duration: 1 }), /diferente do original/);
    assert.throws(() => media.editVideoLocal(input, path.join(root, 'out.mov'), { duration: 1 }), /extensão .mp4/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
