'use strict';
// v0.104.0: o prazo de silêncio do Gemini. Uma conexão de celular pode ficar aberta sem mandar nada; antes o chat
// esperava para sempre. Aqui o fetch é o de verdade, contra um servidor local que trava de propósito (o endereço do
// Google é trocado pelo do servidor), e o prazo é curto.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const test = require('node:test');
const assert = require('node:assert/strict');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-silencio-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.GEMINI_CODE_RETRY_MS = '0';
process.env.GEMINI_CODE_PRAZO_SILENCIO_MS = '400';
fs.mkdirSync(path.join(home, '.gemini-code'), { recursive: true });
fs.writeFileSync(path.join(home, '.gemini-code', 'config.json'), JSON.stringify({ apiKey: 'K', model: 'm-fake', modoContinuo: false, configVersion: 99 }));
const { chatWithTools } = require('../src/gemini');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const ev = (t) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\r\n\r\n`;

/** Um servidor que faz o que `modo` manda, e o fetch global apontando para ele. */
async function servidor(t, modo) {
  const abertas = new Set();
  const s = http.createServer((req, res) => {
    abertas.add(res);
    if (modo === 'mudo') return; // aceita e nunca responde
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    if (modo === 'para-no-meio') { res.write(ev('Começo ')); return; } // manda um pedaço e trava
    if (modo === 'devagar') {
      // três pedaços, 600 ms entre eles: cada um chega bem antes do prazo de 1500 ms, e o total passa dele
      let n = 0;
      const tick = setInterval(() => { res.write(ev(`p${n} `)); if (++n === 3) { clearInterval(tick); res.end(); } }, 600);
      return;
    }
    res.end(ev('ok'));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const original = global.fetch;
  const base = `http://127.0.0.1:${s.address().port}`;
  global.fetch = (url, init) => original(String(url).replace('https://generativelanguage.googleapis.com', base), init);
  t.after(() => { global.fetch = original; for (const r of abertas) r.destroy(); s.close(); });
}

test('o Google aceita e não manda nada: erro claro em vez de esperar para sempre', async (t) => {
  await servidor(t, 'mudo');
  const inicio = Date.now();
  await assert.rejects(chatWithTools({ history: [], onText: () => {} }), (e) => {
    assert.match(e.message, /ficou 0 s sem mandar nada \(m-fake\)\. A conexão pode ter caído/);
    assert.equal(e.transitorio, true);
    return true;
  });
  assert.ok(Date.now() - inicio < 5000, 'parou pelo prazo');
});

test('a resposta para no meio: o que já veio apareceu e o erro diz que a conexão caiu', async (t) => {
  await servidor(t, 'para-no-meio');
  const pedacos = [];
  await assert.rejects(chatWithTools({ history: [], onText: (p) => pedacos.push(p) }), /sem mandar nada/);
  assert.deepEqual(pedacos, ['Começo ']);
});

test('pedaços que chegam devagar, mas dentro do prazo entre um e outro, não são cortados', async (t) => {
  await servidor(t, 'devagar');
  const antes = process.env.GEMINI_CODE_PRAZO_SILENCIO_MS;
  process.env.GEMINI_CODE_PRAZO_SILENCIO_MS = '1500'; // folga: um computador ocupado atrasa um pedaço
  t.after(() => { process.env.GEMINI_CODE_PRAZO_SILENCIO_MS = antes; });
  const r = await chatWithTools({ history: [], onText: () => {} });
  assert.equal(r.text(), 'p0 p1 p2 ');
});

test('o Parar da pessoa continua sendo parar (não vira erro de conexão)', async (t) => {
  await servidor(t, 'mudo');
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 100);
  await assert.rejects(chatWithTools({ history: [], onText: () => {}, signal: ctrl.signal }), (e) => {
    assert.doesNotMatch(String(e.message), /sem mandar nada/);
    return true;
  });
});

test('sem streaming, o prazo vale para o pedido inteiro', async (t) => {
  await servidor(t, 'mudo');
  await assert.rejects(chatWithTools({ history: [] }), /ficou 1 s sem mandar nada/);
});

test('sem internet: uma nova tentativa e depois um erro em português (não "fetch failed")', async (t) => {
  const original = global.fetch;
  let chamadas = 0;
  global.fetch = async () => { chamadas++; throw new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }) }); };
  t.after(() => { global.fetch = original; });
  await assert.rejects(chatWithTools({ history: [], onText: () => {} }), (e) => {
    assert.match(e.message, /^\[gemini\] sem conexão com o Google \(fetch failed: ENOTFOUND\)\. Confira a internet/);
    assert.equal(e.rede, true);
    return true;
  });
  assert.equal(chamadas, 2);
});
