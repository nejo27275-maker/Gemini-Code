// src/tecladoAndroid.js
// v0.115.0 — escrever num Android pelo adb, com acento. O "input text" do aparelho só tem as teclas do teclado virtual
// (ASCII, ç e ß): um "ã" no meio derrubava o comando inteiro e nada era escrito. Aqui o texto vira um plano: o que o
// teclado conhece vai em "input text"; a letra com acento vai como num teclado de verdade, a tecla morta (Alt + N = til) e
// depois a letra. Este arquivo só monta os comandos: quem roda, com cada argumento entre aspas, é src/tools/adbTools.js.
'use strict';

// códigos de tecla do Android: Alt e Shift, as teclas mortas do teclado virtual (grave, agudo, circunflexo, til, trema)
const ALT = '57';
const SHIFT = '59';
const TECLA_A = 29; // KEYCODE_A; as outras letras vêm em ordem
const MORTAS = new Map([['\u0300', '68'], ['\u0301', '33'], ['\u0302', '37'], ['\u0303', '42'], ['\u0308', '49']]);

// o que os textos trazem e um teclado não tem: vai o parecido, e a pessoa vê antes de confirmar
const PARECIDOS = new Map([
  ['\u201c', '"'], ['\u201d', '"'], ['\u201e', '"'], ['\u00ab', '"'], ['\u00bb', '"'],
  ['\u2018', "'"], ['\u2019', "'"], ['\u201a', "'"], ['\u00b4', "'"],
  ['\u2010', '-'], ['\u2011', '-'], ['\u2012', '-'], ['\u2013', '-'], ['\u2014', '-'], ['\u2212', '-'],
  ['\u2026', '...'], ['\u2022', '*'], ['\u00d7', 'x'], ['\u00ba', 'o'], ['\u00aa', 'a'],
  ['\u00a0', ' '], ['\u2007', ' '], ['\u2009', ' '], ['\u202f', ' '],
]);

const NO_TECLADO = /^[\n\t\x20-\x7e\u00e7\u00c7\u00df]$/;

/** A letra com acento em tecla morta + letra, ou null. */
function comAcento(letra) {
  const [base, marca, ...resto] = letra.normalize('NFD');
  if (resto.length || !MORTAS.has(marca) || !/^[A-Za-z]$/.test(base)) return null;
  return { morta: MORTAS.get(marca), base };
}

/**
 * O que vai ser escrito de verdade. @param {string} texto
 * @returns {{ texto: string, trocados: string[], faltam: string[], acentos: boolean }} `texto` já com os parecidos no
 *   lugar; `trocados`, "de → para"; `faltam`, o que não dá para escrever (emoji, outros alfabetos); `acentos`, se precisa
 *   das teclas mortas
 */
function ler(texto) {
  const trocados = new Set();
  const faltam = new Set();
  let acentos = false;
  let pronto = '';
  for (const c of String(texto).replace(/\r\n?/g, '\n').normalize('NFC')) {
    if (PARECIDOS.has(c)) {
      pronto += PARECIDOS.get(c);
      if (PARECIDOS.get(c) !== ' ') trocados.add(`${c} \u2192 ${PARECIDOS.get(c)}`);
    } else {
      if (!NO_TECLADO.test(c)) {
        if (comAcento(c)) acentos = true;
        else faltam.add(c);
      }
      pronto += c;
    }
  }
  return { texto: pronto, trocados: [...trocados], faltam: [...faltam], acentos };
}

/** O mesmo texto sem o que precisa de tecla morta, para o Android que não aperta duas teclas juntas ("ã" vira "a"; o ç fica). */
const semAcentos = (texto) => Array.from(texto, (c) => (NO_TECLADO.test(c) ? c : comAcento(c)?.base ?? c)).join('');

/**
 * Os comandos do aparelho, na ordem. @param {string} texto o de `ler`
 * @returns {string[][]} cada um é a lista de argumentos ("input", "text", "...")
 */
function comandos(texto) {
  const lista = [];
  let junto = '';
  const soltar = () => {
    // o "input text" escreve espaço no lugar de "%s": um "%s" que é do texto vai em dois pedaços
    for (const pedaco of junto.split(/(?<=%)(?=s)/)) if (pedaco) lista.push(['input', 'text', pedaco.replace(/ /g, '%s')]);
    junto = '';
  };
  for (const c of texto) {
    const a = NO_TECLADO.test(c) ? null : comAcento(c);
    if (!a) { junto += c; continue; }
    soltar();
    const tecla = String(TECLA_A + a.base.toLowerCase().charCodeAt(0) - 97);
    lista.push(['input', 'keycombination', ALT, a.morta], a.base === a.base.toLowerCase() ? ['input', 'keyevent', tecla] : ['input', 'keycombination', SHIFT, tecla]);
  }
  soltar();
  return lista;
}

module.exports = { ler, comandos, semAcentos };
