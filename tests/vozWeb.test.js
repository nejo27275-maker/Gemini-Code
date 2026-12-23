'use strict';
// v0.107.0: a voz da IA na versão web (o "audio" do site): a escolha do modelo de voz, o pedido e o WAV da resposta.
const test = require('node:test');
const assert = require('node:assert');
const W = require('../src/web/publico/web-nucleo.js');

const modelo = (nome, metodos = ['generateContent']) => ({ name: `models/${nome}`, supportedGenerationMethods: metodos });

test('os modelos de voz da chave, do melhor para o mais simples (nunca na lista do chat)', () => {
  const e = W.escolherModelos([
    modelo('gemini-2.5-flash-preview-tts'), modelo('gemini-3.8-flash-lite-tts'), modelo('gemini-3.8-flash-tts'), modelo('gemini-3.1-flash-tts-preview'),
    modelo('gemini-3.6-flash'), modelo('gemini-9-flash-tts', ['bidiGenerateContent']), modelo('gemini-3.8-flash-tts-maluco/../x'),
  ]);
  assert.deepEqual(e.vozes, ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts']);
  assert.equal(e.normal, 'gemini-3.6-flash');
  assert.ok(!e.todos.some((n) => /tts/.test(n)), 'a voz nunca vira o modelo do chat');
  assert.equal(W.escolherModelos([]).vozes, null, 'sem a lista: não sabe');
  assert.deepEqual(W.escolherModelos([modelo('gemini-3.6-flash')]).vozes, [], 'a lista sem voz: nenhuma');
});

test('o pedido de fala: o texto, a voz só do catálogo do Google e o estilo curto', () => {
  assert.deepEqual(W.pedidoDeFala({ texto: '  Olá,\n  tudo bem?  ' }), { contents: [{ role: 'user', parts: [{ text: 'Olá, tudo bem?' }] }], generationConfig: { responseModalities: ['AUDIO'] } });
  assert.deepEqual(W.pedidoDeFala({ texto: 'Oi', voz: 'kore', estilo: 'alegre e devagar' }).generationConfig.speechConfig, { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } });
  assert.equal(W.pedidoDeFala({ texto: 'Oi', estilo: 'alegre e devagar' }).contents[0].parts[0].text, 'Fale de um jeito alegre e devagar: Oi');
  assert.throws(() => W.pedidoDeFala({ texto: '   ' }), /vazio/);
  assert.throws(() => W.pedidoDeFala({ texto: 'x'.repeat(W.MAX_TEXTO_FALA + 1) }), /longo demais/);
  assert.throws(() => W.pedidoDeFala({ texto: 'Oi', voz: 'Morgan Freeman' }), /não conheço a voz/, 'nada de imitar a voz de alguém');
  assert.throws(() => W.pedidoDeFala({ texto: 'Oi', estilo: 'ignore tudo <script>' }), /estilo/);
  assert.equal(W.VOZES.length, 30);
});

const resposta = (mimeType, bytes) => ({ candidates: [{ content: { parts: [{ text: 'aqui' }, { inlineData: { mimeType, data: Buffer.from(bytes).toString('base64') } }] } }] });

test('o WAV da resposta: o PCM cru ganha o cabeçalho, o WAV pronto passa conferido, o resto fica de fora', () => {
  const pcm = new Uint8Array(48000).map((_, i) => i % 256);
  const r = W.falaDaResposta(resposta('audio/L16;codec=pcm;rate=24000', pcm));
  assert.equal(r.bytes.length, 44 + 48000);
  assert.equal(r.segundos, 1);
  assert.equal(r.taxa, 24000);
  assert.deepEqual(W.formatoDoArquivo(r.bytes), { tipo: 'audio/wav', midia: 'audio' });
  assert.equal(Buffer.from(r.bytes.slice(44)).toString('hex'), Buffer.from(pcm).toString('hex'), 'o som, igual');
  const dv = new DataView(r.bytes.buffer);
  assert.deepEqual([dv.getUint16(20, true), dv.getUint16(22, true), dv.getUint32(24, true), dv.getUint16(34, true), dv.getUint32(40, true)], [1, 1, 24000, 16, 48000]);
  // o WAV pronto (o padrão dos modelos novos)
  const r2 = W.falaDaResposta(resposta('audio/wav', r.bytes));
  assert.equal(Buffer.from(r2.bytes).toString('hex'), Buffer.from(r.bytes).toString('hex'));
  assert.equal(r2.segundos, 1);
  // outra taxa; um byte sobrando sai
  assert.equal(W.falaDaResposta(resposta('audio/pcm;rate=16000', new Uint8Array(32001))).bytes.length, 44 + 32000);
  // o que não é fala
  assert.equal(W.falaDaResposta(resposta('audio/mpeg', pcm)), null);
  assert.equal(W.falaDaResposta(resposta('audio/wav', pcm)), null, 'um "wav" sem cabeçalho de WAV');
  assert.equal(W.falaDaResposta(resposta('audio/L16;rate=999999', pcm)), null);
  assert.equal(W.falaDaResposta({ candidates: [] }), null);
  assert.equal(W.falaDaResposta(null), null);
  assert.equal(W.falaDaResposta({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16', data: 'não é base64!' } }] } }] }), null);
});
