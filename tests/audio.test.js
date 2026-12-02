'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const audio = require('../src/audio');

test('fala cria WAV novo usando argumentos sem shell', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-audio-'));
  let chamado;
  const r = await audio.gerarFala({
    texto: 'Olá mundo', cwd: dir, enginePath: '/fake/espeak-ng',
    execFileFn: (bin, args, opts, cb) => {
      chamado = { bin, args, opts };
      fs.writeFileSync(args[args.indexOf('-w') + 1], Buffer.alloc(64, 1));
      cb(null, '', '');
    },
  });
  assert.equal(r.formato, 'wav');
  assert.equal(fs.existsSync(r.arquivo), true);
  assert.equal(chamado.bin, '/fake/espeak-ng');
  assert.ok(chamado.args.includes('Olá mundo'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('recusa texto vazio, extensão errada e velocidade fora da faixa', async () => {
  await assert.rejects(() => audio.gerarFala({ texto: '' }), /texto/);
  await assert.rejects(() => audio.gerarFala({ texto: 'oi', saida: 'audio.mp3', enginePath: '/fake/espeak' }), /\.wav/);
  await assert.rejects(() => audio.gerarFala({ texto: 'oi', velocidade: 500, enginePath: '/fake/espeak' }), /velocidade/);
});
