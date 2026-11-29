'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const voiceClone = require('../src/voiceClone');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gc-voice-clone-'));
}

function fakes() {
  const calls = {};
  return {
    calls,
    executarFfmpegFn: async (bin, args) => {
      calls.ffmpeg = { bin, args };
      fs.writeFileSync(args[args.length - 1], Buffer.alloc(4096, 1));
    },
    executarPythonFn: async (python, script, payload) => {
      calls.python = { python, script, payload };
      fs.writeFileSync(payload.saida, Buffer.alloc(4096, 2));
      fs.writeFileSync(payload.saida.replace(/\.wav$/i, '.metadata.json'), JSON.stringify({
        synthetic_audio: true, voice_cloning: true, consent_basis_declared: payload.base_autorizacao,
      }));
    },
  };
}

test('clonagem local gera WAV e metadados somente após consentimento', async () => {
  const dir = tempDir();
  const ref = path.join(dir, 'referencia.m4a');
  fs.writeFileSync(ref, Buffer.alloc(1000, 1));
  const fake = fakes();
  try {
    const result = await voiceClone.gerar({
      texto: 'Olá, este é um teste de voz autorizado.',
      referencia: ref,
      textoReferencia: 'Esta é uma gravação curta da minha própria voz.',
      idioma: 'pt-BR',
      saida: 'voz.wav',
      baseAutorizacao: 'minha_voz',
      consentimentoConfirmado: true,
      cwd: dir,
      ffmpegBin: '/fake/ffmpeg',
      pythonBin: '/fake/python',
      executarFfmpegFn: fake.executarFfmpegFn,
      executarPythonFn: fake.executarPythonFn,
    });
    assert.equal(result.formato, 'wav');
    assert.equal(result.idioma, 'Portuguese');
    assert.equal(fs.existsSync(result.arquivo), true);
    assert.equal(fs.existsSync(result.metadados), true);
    assert.equal(fake.calls.ffmpeg.bin, '/fake/ffmpeg');
    assert.ok(fake.calls.ffmpeg.args.includes('24000'));
    assert.equal(fake.calls.python.payload.consentimento_confirmado, true);
    assert.equal(fake.calls.python.payload.base_autorizacao, 'minha_voz');
    assert.equal(fake.calls.python.payload.modelo, voiceClone.MODELS.small);
    assert.equal(fs.existsSync(fake.calls.python.payload.referencia), false); // temporário removido
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bloqueia clonagem sem confirmação, texto de referência ou base válida', async () => {
  await assert.rejects(() => voiceClone.gerar({
    texto: 'Olá', referencia: '/tmp/ref.wav', textoReferencia: 'Olá',
    baseAutorizacao: 'minha_voz', consentimentoConfirmado: false,
  }), /confirmação direta/);
  await assert.rejects(() => voiceClone.gerar({
    texto: 'Olá', referencia: '/tmp/ref.wav', textoReferencia: '',
    baseAutorizacao: 'minha_voz', consentimentoConfirmado: true,
  }), /transcrição exata/);
  await assert.rejects(() => voiceClone.gerar({
    texto: 'Olá', referencia: '/tmp/ref.wav', textoReferencia: 'Olá',
    baseAutorizacao: 'desconhecida', consentimentoConfirmado: true,
  }), /confirmação direta/);
});

test('valida idioma, modelo e formato de referência', async () => {
  assert.equal(voiceClone.normalizarIdioma('Portuguese'), 'Portuguese');
  assert.equal(voiceClone.normalizarIdioma('pt_br'), 'Portuguese');
  assert.throws(() => voiceClone.normalizarIdioma('Klingon'), /Idioma não suportado/);
  assert.equal(voiceClone.normalizarModelo(voiceClone.MODELS.large), voiceClone.MODELS.large);
  assert.throws(() => voiceClone.normalizarModelo('modelo-qualquer'), /Modelo de clonagem inválido/);

  const dir = tempDir();
  const ref = path.join(dir, 'reference.txt');
  fs.writeFileSync(ref, 'not audio');
  try {
    await assert.rejects(() => voiceClone.gerar({
      texto: 'Olá', referencia: ref, textoReferencia: 'Olá',
      baseAutorizacao: 'minha_voz', consentimentoConfirmado: true, cwd: dir,
    }), /Formato de referência não suportado/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('não sobrescreve áudio nem metadados existentes', async () => {
  const dir = tempDir();
  const ref = path.join(dir, 'referencia.wav');
  fs.writeFileSync(ref, Buffer.alloc(1000, 1));
  const fake = fakes();
  try {
    const args = {
      texto: 'Olá', referencia: ref, textoReferencia: 'Olá, minha voz.',
      baseAutorizacao: 'minha_voz', consentimentoConfirmado: true,
      cwd: dir, ffmpegBin: '/fake/ffmpeg', pythonBin: '/fake/python',
      executarFfmpegFn: fake.executarFfmpegFn, executarPythonFn: fake.executarPythonFn,
    };
    const first = await voiceClone.gerar({ ...args, saida: 'fala.wav' });
    const second = await voiceClone.gerar({ ...args, saida: 'fala.wav' });
    assert.match(second.arquivo, /fala-2\.wav$/);
    assert.ok(fs.existsSync(first.arquivo));
    assert.ok(fs.existsSync(second.arquivo));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a ferramenta voice_clone exige autorização explícita e confirmação interativa', async () => {
  const midia = require('../src/tools/midiaTools');
  const dir = tempDir();
  const ref = path.join(dir, 'voice.wav');
  fs.writeFileSync(ref, Buffer.alloc(1000, 1));
  let calls = 0;
  const args = {
    texto: 'Uma frase para teste.',
    referencia_audio: ref,
    texto_referencia: 'Esta é minha voz.',
    base_autorizacao: 'minha_voz',
    saida: path.join(dir, 'saida.wav'),
  };
  try {
    midia._testar({
      ask: async () => 'n',
      voiceClone: { destinoNovo: voiceClone.destinoNovo, gerar: async () => { calls++; throw new Error('não deveria rodar'); } },
    });
    const denied = await midia.execute('voice_clone', args);
    assert.match(denied, /cancelada/);
    assert.equal(calls, 0);

    midia._testar({
      ask: async () => 's',
      voiceClone: { destinoNovo: voiceClone.destinoNovo, gerar: async () => {
        calls++;
        const out = path.join(dir, 'saida.wav');
        const metadata = path.join(dir, 'saida.metadata.json');
        fs.writeFileSync(out, Buffer.alloc(2048, 2));
        fs.writeFileSync(metadata, '{}');
        return { arquivo: out, metadados: metadata, bytes: 2048 };
      } },
    });
    const allowed = await midia.execute('voice_clone', args);
    assert.match(allowed, /Áudio de voz autorizada gerado localmente/);
    assert.equal(calls, 1);
  } finally {
    midia._testar({
      ask: (q) => require('../src/ui/prompt').ask(q),
      voiceClone: null,
    });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
