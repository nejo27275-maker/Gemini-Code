'use strict';
// v0.105.0: o núcleo do editor de vídeo e áudio da versão web (src/site/publico/editor-nucleo.js): o trecho, o tempo
// escrito, as legendas (SRT e WebVTT, ida e volta, o instante, as linhas curtas, o trecho cortado), a leitura das
// legendas da IA (conferidas item por item) e o som (cortar, suavizar, mais alto sem estourar, o WAV).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/site/publico/editor-nucleo');

test('o tempo e o trecho: lidos sem adivinhar, conferidos contra a duração', () => {
  assert.equal(E.lerTempo('1:05,5'), 65.5);
  assert.equal(E.lerTempo('01:02:03.250'), 3723.25);
  assert.equal(E.lerTempo('90'), 90);
  for (const ruim of ['', 'abc', '1:2:3:4', '-5', '1e3']) assert.ok(Number.isNaN(E.lerTempo(ruim)), ruim);
  assert.equal(E.tempoLegivel(65.5), '1:05,5');
  assert.equal(E.tempoLegivel(3723.25), '1:02:03,3');
  assert.deepEqual(E.trecho('0:10,0', '0:20,0', 60), { inicio: 10, fim: 20, segundos: 10 });
  assert.deepEqual(E.trecho('', '', 30), { inicio: 0, fim: 30, segundos: 30 }, 'vazio: o arquivo inteiro');
  assert.deepEqual(E.trecho('0:50', '9:00', 60), { inicio: 50, fim: 60, segundos: 10 }, 'o fim passa da duração: vai até o fim');
  assert.throws(() => E.trecho('0:20', '0:10', 60), /depois do início/);
  assert.throws(() => E.trecho(0, 1, 0), /duração/);
});

test('as legendas: SRT e WebVTT, ida e volta, o instante, linhas curtas e o trecho cortado; o texto sai limpo', () => {
  const srt = '1\r\n00:00:01,000 --> 00:00:03,500\r\nOlá, tudo bem?\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\nSegunda\nlinha\r\n\r\nlixo sem tempo\r\n\r\n3\r\n00:00:07,000 --> 00:00:06,000\r\nao contrário\r\n';
  const l = E.lerSrt(srt);
  assert.deepEqual(l, [{ inicio: 1, fim: 3.5, texto: 'Olá, tudo bem?' }, { inicio: 4, fim: 6, texto: 'Segunda\nlinha' }]);
  assert.deepEqual(E.lerSrt(E.srtDe(l)), l, 'ida e volta');
  assert.match(E.srtDe(l), /^1\n00:00:01,000 --> 00:00:03,500\nOlá, tudo bem\?\n\n2\n/);
  const vtt = E.lerSrt('WEBVTT\n\n00:00:01.500 --> 00:00:02.000\nOi\n');
  assert.deepEqual(vtt, [{ inicio: 1.5, fim: 2, texto: 'Oi' }]);
  assert.equal(E.legendaEm(l, 2).texto, 'Olá, tudo bem?');
  assert.equal(E.legendaEm(l, 3.6), null);
  const RLO = String.fromCodePoint(0x202e);
  assert.equal(E.lerSrt(`1\n00:00:01,000 --> 00:00:02,000\nTex${RLO}to\u0007 aqui\n`)[0].texto, 'Texto aqui', 'sem os invisíveis nem os controles');
  assert.deepEqual(E.quebrar('uma frase bem comprida que precisa ir para duas linhas porque passa do limite de caracteres', 30), ['uma frase bem comprida que', 'precisa ir para duas linhas', 'porque passa do limite de']);
  assert.deepEqual(E.legendasDoTrecho(l, { inicio: 3, fim: 5 }), [{ inicio: 0, fim: 0.5, texto: 'Olá, tudo bem?' }, { inicio: 1, fim: 2, texto: 'Segunda\nlinha' }]);
});

test('as legendas da IA: só o JSON certo, os tempos dentro do som, na ordem e sem sobrepor', () => {
  const r = E.lerLegendasDaIa(JSON.stringify({ legendas: [
    { inicio: 4, fim: 9, texto: 'segunda' }, { inicio: 0.5, fim: 5, texto: 'primeira' }, { inicio: 9, fim: 99, texto: 'passa do fim' },
    { inicio: 'x', fim: 2, texto: 'sem tempo' }, { inicio: 1, fim: 2, texto: '' }, null,
  ] }), 12);
  assert.deepEqual(r, [{ inicio: 0.5, fim: 4, texto: 'primeira' }, { inicio: 4, fim: 9, texto: 'segunda' }, { inicio: 9, fim: 12, texto: 'passa do fim' }]);
  assert.deepEqual(E.lerLegendasDaIa('```json\n[{"inicio":0,"fim":1,"texto":"oi"}]\n```', 5), [{ inicio: 0, fim: 1, texto: 'oi' }]);
  assert.throws(() => E.lerLegendasDaIa('não é json', 5), /formato certo/);
  assert.throws(() => E.lerLegendasDaIa('{"outra":1}', 5), /formato certo/);
  assert.match(E.INSTRUCAO_LEGENDAR, /Não invente fala/);
});

test('o som: cortar, suavizar, mais alto sem estourar e o WAV de 16 bits', () => {
  const taxa = 1000;
  const um = new Float32Array(3000).fill(0.25);
  const dois = new Float32Array(3000).fill(-0.5);
  const cortados = E.cortarCanais([um, dois], taxa, { inicio: 1, fim: 2 });
  assert.equal(cortados[0].length, 1000);
  E.suavizar(cortados, taxa, 0.1);
  assert.equal(cortados[0][0], 0);
  assert.ok(Math.abs(cortados[0][999]) < 0.01);
  assert.equal(cortados[0][500], 0.25);
  const ganho = E.normalizar(cortados, 0.95);
  assert.ok(Math.abs(ganho - 1.9) < 1e-6);
  assert.ok(Math.abs(cortados[1][500] + 0.95) < 1e-6);
  assert.equal(E.normalizar([new Float32Array(10)]), 1, 'silêncio fica como está');
  const w = E.wav(cortados, taxa);
  const v = new DataView(w.buffer);
  assert.equal(String.fromCharCode(...w.subarray(0, 4)), 'RIFF');
  assert.equal(v.getUint16(22, true), 2, 'dois canais');
  assert.equal(v.getUint32(24, true), taxa);
  assert.equal(v.getUint32(40, true), 1000 * 2 * 2);
  assert.equal(w.length, 44 + 4000);
  assert.equal(E.nomeDeSaida('Minha Música (ao vivo).mp4', 'trecho', 'wav'), 'Minha-Musica-ao-vivo-trecho.wav');
  assert.equal(E.nomeDeSaida('../../etc/passwd', 'x', 'srt'), 'etc-passwd-x.srt');
});
