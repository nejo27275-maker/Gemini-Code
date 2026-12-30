'use strict';
// v0.115.0: escrever num Android por adb (src/tecladoAndroid.js). Um "Android" de mentira executa o plano como o de verdade:
// o "input text" troca %s por espaço (como o Input.java) e só tem as letras do teclado virtual; uma tecla morta espera a
// próxima letra. O que chega ao campo tem de ser igual ao pedido. Conferido também num Android 13 emulado.
const test = require('node:test');
const assert = require('node:assert/strict');
const teclado = require('../src/tecladoAndroid');

const MORTA = { 68: '\u0300', 33: '\u0301', 37: '\u0302', 42: '\u0303', 49: '\u0308' };
const letra = (tecla) => String.fromCharCode(97 + Number(tecla) - 29);

/** O que aparece no campo depois destes comandos. */
function noCampo(comandos) {
  let campo = '';
  let morta = '';
  const entra = (c) => { campo += morta ? (c + morta).normalize('NFC') : c; morta = ''; };
  for (const [programa, acao, ...a] of comandos) {
    assert.equal(programa, 'input');
    if (acao === 'text') {
      // Input.java sendText: "%s" vira espaço; uma letra fora do teclado derruba o comando
      const texto = [...a[0]];
      for (let i = 0; i < texto.length; i++) {
        if (texto[i] === '%' && texto[i + 1] === 's') { entra(' '); i++; continue; }
        assert.match(texto[i], /^[\n\t\x20-\x7eçÇß]$/, `"${texto[i]}" não está no teclado do aparelho`);
        assert.notEqual(texto[i], ' ', 'um espaço cru parte o argumento no aparelho');
        entra(texto[i]);
      }
    } else if (acao === 'keyevent') entra(letra(a[0]));
    else {
      assert.equal(acao, 'keycombination');
      if (a[0] === '57') { assert.ok(MORTA[a[1]], a[1]); morta = MORTA[a[1]]; } else { assert.equal(a[0], '59'); entra(letra(a[1]).toUpperCase()); }
    }
  }
  assert.equal(morta, '', 'nenhuma tecla morta sobrando');
  return campo;
}
const escreve = (texto) => { const l = teclado.ler(texto); return { ...l, campo: noCampo(teclado.comandos(l.texto)) }; };

test('o português inteiro chega igual, maiúsculas também', () => {
  for (const texto of [
    'Olá, São João! Ação, coração, pinguim com trema: pingüim.',
    'ÁÉÍÓÚ ÀÈ ÂÊÔ ÃÕ Ç Ü ñ Ñ ß',
    'a;reboot $(x) `y` \'z\' "w" \\ | & < > # * ? ~ ^ { } [ ]',
    'linha um\nlinha dois\tfim',
  ]) {
    const r = escreve(texto);
    assert.deepEqual([r.campo, r.trocados, r.faltam], [texto, [], []]);
  }
});

test('"%s" que é do texto continua "%s" (o aparelho trocaria por espaço)', () => {
  for (const texto of ['100%sim', '%s', '%%s', '50% s', '50% sem juros, 100%seguro %s%s', '%', '% %', 'ã%são%']) assert.equal(escreve(texto).campo, texto, texto);
});

test('o que um teclado não tem vira o parecido, e isso é dito; o que não tem parecido é recusado', () => {
  const r = escreve('“Oi” — disse… 1º • dois\u00a0três');
  assert.equal(r.campo, '"Oi" - disse... 1o * dois três');
  assert.deepEqual(r.trocados, ['“ → "', '” → "', '— → -', '… → ...', 'º → o', '• → *'], 'o espaço diferente não precisa de aviso');
  assert.deepEqual(teclado.ler('oi 😀 привет 😀').faltam, ['😀', 'п', 'р', 'и', 'в', 'е', 'т']);
  for (const c of ['\u0000', '\u001b', '\u007f', '\u202e', '\u200b', '€', 'ą', '漢']) assert.deepEqual(teclado.ler(`a${c}b`).faltam, [c]);
  assert.equal(teclado.ler('a\r\nb\rc').texto, 'a\nb\nc');
  assert.equal(teclado.ler('a\u0303').texto, 'ã', 'o acento escrito separado se junta');
});

test('sem as teclas mortas, só os acentos saem: o ç fica', () => {
  assert.equal(teclado.semAcentos('Ação do João às 5: “maçã”'), 'Açao do Joao as 5: “maça”');
  assert.equal(teclado.comandos(teclado.semAcentos('São João')).length, 1);
});

test('textos sorteados: o que chega ao campo é sempre o pedido', () => {
  const letras = [...'abcdefghijklmnopqrstuvwxyzABCXYZ0123456789 %s%s  .,;:!?\'"$`\\áàâãéêíóôõúüçÁÀÂÃÉÊÍÓÔÕÚÜÇñÑ'];
  let semente = 7;
  const sorteio = (n) => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; };
  for (let i = 0; i < 3000; i++) {
    const texto = Array.from({ length: 1 + sorteio(40) }, () => letras[sorteio(letras.length)]).join('');
    assert.equal(escreve(texto).campo, texto, JSON.stringify(texto));
  }
});
