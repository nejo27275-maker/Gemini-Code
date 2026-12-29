'use strict';
// v0.110.0: as funções que estavam paradas em outros ramos e voltaram (a resposta rápida, os acentos quebrados e o APK)
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/site/publico/markdown-nucleo');
const criador = require('../src/criador');

const CP = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
/** O texto como ele chega quando o UTF-8 é lido como Windows-1252. */
const quebrar = (t) => Array.from(Buffer.from(t, 'utf8'), (b) => (b >= 0x80 && b < 0xa0 ? CP[b - 0x80] : String.fromCharCode(b))).join('');

test('acentos quebrados voltam certos, e o texto certo não muda', () => {
  for (const t of ['Olá, você é “legal”… NÃO, à noite 😀 ação €5 — ok', 'AÇÃO É ÓTIMA', 'coração, pão e maçã → fim']) {
    assert.notEqual(quebrar(t), t);
    assert.equal(M.corrigirMojibake(quebrar(t)), t);
  }
  for (const t of ['“AMANHÔ é você…” e café”', 'NÃO, SÃO PAULO: maçã, À noite', 'MAÇÃ\u00a0verde', '', 'π ≈ 3,14']) assert.equal(M.corrigirMojibake(t), t);
  assert.equal(M.corrigirMojibake('use `OlÃ¡` e OlÃ¡'), 'use `OlÃ¡` e Olá', 'o código fica como veio');
  assert.equal(M.paraTexto('**VocÃª**'), '*Você*');
});

test('criar apk: um título que o Android leria como recurso, ou com aspas e barras, vira texto no manifesto e no Java', () => {
  const de = (titulo) => criador.montar({ tipo: 'apk', nome: 'meu-app', titulo });
  const rotulo = (a) => /android:label="([^"]*)"/.exec(a['app/src/main/AndroidManifest.xml'])[1];
  assert.equal(rotulo(de('@string/x')), '\\@string/x');
  assert.equal(rotulo(de('Zé & "Cia"')), 'Zé &amp; &quot;Cia&quot;');
  const java = Object.entries(de('a\\u000a"; x')).find(([n]) => n.endsWith('MainActivity.java'))[1];
  assert.ok(java.includes('setText("a\\\\u000a\\"; x")'), java.match(/setText\(.*/)[0]);
  assert.throws(() => criador.montar({ tipo: 'jogo', nome: 'x' }), /"site", "app" ou "apk"/);
});

test('o Rápido não faz o pedido a mais do "Melhorar" antes de responder (no site do aparelho e na web); com o Ultra, faz', () => {
  const ler = (...p) => require('fs').readFileSync(require('path').join(__dirname, '..', 'src', ...p), 'utf8');
  const web = ler('web', 'publico', 'web-api.js');
  assert.match(web, /const rapido = corpo\.rapido === true && corpo\.ultra !== true;/);
  assert.match(web, /const melhorarAgora = corpo\.melhorar === true && !rapido && /);
  assert.match(ler('site', 'servidor.js'), /const melhorarAgora = corpo\.melhorar === true && !\(corpo\.rapido === true && corpo\.ultra !== true\) && /);
});
