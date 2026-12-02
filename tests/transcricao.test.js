'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const transcricao = require('../src/transcricao');

test('transcrição usa whisper.cpp e grava a legenda SRT', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-whisper-'));
  const input = path.join(dir, 'fala.mp4');
  const model = path.join(dir, 'modelo.bin');
  fs.writeFileSync(input, 'fake video');
  fs.writeFileSync(model, 'fake model');
  const r = await transcricao.transcrever(input, {
    cwd: dir, modelo: model, binario: '/fake/whisper-cli',
    execFileFn: (bin, args, opts, cb) => {
      const prefixo = args[args.indexOf('-of') + 1];
      fs.writeFileSync(prefixo + '.srt', '1\n00:00:00,000 --> 00:00:01,000\nOlá\n');
      cb(null, '', '');
    },
  });
  assert.equal(path.extname(r.arquivo), '.srt');
  assert.match(fs.readFileSync(r.arquivo, 'utf8'), /Olá/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('recusa formato errado e ausência de modelo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-whisper-'));
  const txt = path.join(dir, 'nota.txt');
  fs.writeFileSync(txt, 'x');
  await assert.rejects(() => transcricao.transcrever(txt), /Formato não suportado/);
  const input = path.join(dir, 'som.wav');
  fs.writeFileSync(input, 'audio');
  await assert.rejects(() => transcricao.transcrever(input, { binario: '/fake/whisper-cli', env: {} }), /Modelo Whisper/);
  fs.rmSync(dir, { recursive: true, force: true });
});
