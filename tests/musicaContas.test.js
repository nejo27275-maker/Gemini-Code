'use strict';
// v0.86.0: as contas pesadas da ferramenta "musica" (o som de um efeito, o WAV de uma música e a análise de um áudio)
// num worker_thread com prazo (src/musica/contas.js): o mesmo resultado, byte a byte, que a conta feita na hora; a
// linha principal segue livre (o site responde) e "Parar", o Ctrl+C e o prazo cortam.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const C = require('../src/musica/contas');
const E = require('../src/site/publico/efeitos-nucleo');
const N = require('../src/site/publico/musica-nucleo');
const emAndamento = require('../src/emAndamento');

// um pedido que leva alguns segundos aqui (4 efeitos, 60 s): dá tempo de parar no meio
const LONGO = 'chuva forte com trovão, vento e mar, 60 segundos';

/** Quantas vezes um relógio de 5 ms bateu enquanto `p` corria (0 quando a linha principal ficou presa). */
async function batidasDurante(p) {
  let n = 0;
  const relogio = setInterval(() => { n++; }, 5);
  try { return { r: await p, n }; } finally { clearInterval(relogio); }
}

test('contas da música: o efeito feito no worker é o mesmo, byte a byte, e a linha principal segue livre', async () => {
  const descricao = 'tempestade, 20 segundos';
  const plano = E.entenderEfeito(descricao);
  const { r, n } = await batidasDurante(C.fazer({ tipo: 'efeito', plano }));
  assert.ok(r.bytes instanceof Uint8Array);
  assert.equal(r.segundos, 20);
  assert.ok(Buffer.from(r.bytes).equals(Buffer.from(E.wavDoEfeito(descricao).bytes)), 'o mesmo WAV que a conta na hora');
  assert.ok(n >= 5, `o relógio bateu ${n} vezes enquanto o som era feito`);
  // a conta feita na hora, para comparar: a linha principal fica presa
  let presa = 0;
  const relogio = setInterval(() => { presa++; }, 5);
  E.wavDoEfeito(descricao);
  clearInterval(relogio);
  assert.equal(presa, 0);
});

test('contas da música: o WAV de uma música e a análise de um áudio no worker dão o mesmo resultado', async () => {
  const musica = N.compor({ estilo: 'lofi', tom: 'E', escala: 'menor', compassos: 2 });
  const w = await C.fazer({ tipo: 'wav', musica });
  assert.ok(Buffer.from(w.bytes).equals(Buffer.from(N.wav(N.renderizar(N.validarMusica(musica), { taxa: 44100 })))));
  assert.equal(w.segundos, N.duracao(musica));
  // um lá de 440 Hz por 3 s: a análise no worker é a mesma da feita aqui
  const taxa = 22050;
  const amostras = new Float32Array(3 * taxa);
  for (let i = 0; i < amostras.length; i++) amostras[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / taxa);
  const aqui = N.analisarAudio(amostras, taxa);
  const copia = new Float32Array(amostras);
  const la = await C.fazer({ tipo: 'analisar', amostras: copia, taxa });
  assert.equal(copia.length, 0, 'as amostras foram para o worker sem cópia');
  assert.deepEqual(la, aqui);
});

test('contas da música: "Parar", o Ctrl+C, o prazo e um pedido errado cortam ou recusam', async () => {
  const plano = E.entenderEfeito(LONGO);
  // o Ctrl+C do chat e o "Parar" do site (src/emAndamento.js)
  let t0 = Date.now();
  setTimeout(() => emAndamento.interromperTodos(), 100);
  await assert.rejects(C.fazer({ tipo: 'efeito', plano }), (e) => e.parado === true && e.message === 'parado');
  assert.ok(Date.now() - t0 < 2000, `parou em ${Date.now() - t0} ms`);
  // o sinal de quem chamou
  const ac = new AbortController();
  t0 = Date.now();
  setTimeout(() => ac.abort(), 100);
  await assert.rejects(C.fazer({ tipo: 'efeito', plano }, { signal: ac.signal }), (e) => e.parado === true);
  assert.ok(Date.now() - t0 < 2000);
  await assert.rejects(C.fazer({ tipo: 'efeito', plano }, { signal: ac.signal }), (e) => e.parado === true, 'já parado: nem começa');
  // o prazo (a análise diz que foi a análise)
  await assert.rejects(C.fazer({ tipo: 'efeito', plano }, { prazoMs: 200 }), /^Error: o som passou de 200 ms e foi cortado$/);
  await assert.rejects(C.fazer({ tipo: 'analisar', amostras: new Float32Array(22050), taxa: 22050 }, { prazoMs: 1 }), /^Error: a análise passou de 1 ms e foi cortada$/);
  // pedidos errados
  await assert.rejects(C.fazer({ tipo: 'rodar', plano }), /conta de música desconhecida/);
  await assert.rejects(C.fazer(null), /conta de música desconhecida/);
  await assert.rejects(C.fazer({ tipo: 'efeito', plano: { efeitos: [{ id: '__proto__' }] } }), /plano de efeito inválido/);
  await assert.rejects(C.fazer({ tipo: 'analisar', amostras: [1, 2, 3], taxa: 22050 }), /áudio inválido/);
});

test('ferramenta: "Parar" no meio do efeito não grava nada; o efeito seguinte sai normal', async (t) => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-musica-contas-'));
  const antes = process.cwd();
  process.chdir(proj);
  t.after(() => { process.chdir(antes); fs.rmSync(proj, { recursive: true, force: true }); });
  const mt = require('../src/tools/musicaTools');
  mt._testar({ papel: () => null });
  setTimeout(() => emAndamento.interromperTodos(), 100);
  assert.equal(await mt.execute('musica', { acao: 'efeito', descricao: LONGO }), 'Parado a pedido: o som não foi feito e nada foi gravado.');
  const pasta = path.join(proj, 'musicas');
  assert.deepEqual(fs.existsSync(pasta) ? fs.readdirSync(pasta) : [], []);
  assert.match(await mt.execute('musica', { acao: 'efeito', descricao: 'sino', segundos: 1 }), /^Efeito feito no aparelho, sem IA: sino, 1 s\.\nGravado: musicas\/sino\.wav /);
  // a análise parada no meio diz que foi a análise (não "o som")
  fs.writeFileSync(path.join(proj, 'la.wav'), Buffer.from(N.wav(N.renderizar(N.compor({ estilo: 'calma', compassos: 1 }), { taxa: 22050 }))));
  const contas = () => ({ fazer: async () => { throw Object.assign(new Error('parado'), { parado: true }); } });
  mt._testar({ contas });
  t.after(() => mt._testar({ contas: () => C }));
  assert.equal(await mt.execute('musica', { acao: 'analisar', arquivo: 'la.wav' }), 'Parado a pedido: a análise não terminou.');
});
