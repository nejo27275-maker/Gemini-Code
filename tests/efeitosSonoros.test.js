'use strict';
// v0.85.0: os efeitos sonoros feitos no aparelho (src/site/publico/efeitos-nucleo.js) e o leitor de descrições
// (src/site/publico/descricao-nucleo.js), que também transforma o texto de "gemini-code media music" em estilo, tom
// e andamento.
// Cada som é conferido pela análise do próprio áudio — a altura, o ritmo, a direção, o espectro, a cor do ruído e o
// lado do estéreo —, não de ouvido. Nenhum arquivo de áudio no repositório: tudo é feito aqui.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/site/publico/efeitos-nucleo');
const D = require('../src/site/publico/descricao-nucleo');
const N = require('../src/site/publico/musica-nucleo');

const TAXA = E.TAXA;
const BID = String.fromCharCode(0x202e); // um caractere de direção (bidi), escrito por código para não ficar escondido aqui

// ---------------------------------------------------------------------------
// As medidas
// ---------------------------------------------------------------------------
const cache = new Map();
/** O efeito pronto (com o áudio mono para medir), feito uma vez por descrição. */
function som(descricao, o = {}) {
  const chave = JSON.stringify([descricao, o]);
  if (!cache.has(chave)) {
    const r = E.wavDoEfeito(descricao, o);
    const [L, R] = r.som.canais;
    const x = new Float32Array(L.length);
    for (let i = 0; i < x.length; i++) x[i] = (L[i] + R[i]) / 2;
    cache.set(chave, { ...r, L, R, x });
  }
  return cache.get(chave);
}
const corte = (x, a, b) => x.subarray(Math.floor(a * TAXA), Math.min(x.length, Math.floor(b * TAXA)));
/** A potência média do espectro (Hann, metade sobreposta), num tamanho que cabe no trecho. */
function espectro(x, maior = 8192) {
  let tamanho = maior;
  while (tamanho > 512 && tamanho > x.length) tamanho /= 2;
  const { quadros } = N.espectro(x, TAXA, { tamanho, salto: tamanho / 2 });
  const pot = new Float64Array(tamanho / 2);
  for (const q of quadros) for (let k = 0; k < pot.length; k++) pot[k] += q[k] * q[k];
  return { pot, df: TAXA / tamanho };
}
/** A frequência mais forte do trecho (com interpolação entre as caixas). */
function pico(x, fmin = 50, fmax = 8000) {
  const { pot, df } = espectro(x);
  let k = Math.ceil(fmin / df);
  for (let j = k; j < Math.min(pot.length - 1, fmax / df); j++) if (pot[j] > pot[k]) k = j;
  const [a, b, c] = [pot[k - 1], pot[k], pot[k + 1]].map((v) => Math.log(v + 1e-30));
  const d = (a - c) / (2 * (a - 2 * b + c));
  return (k + (Number.isFinite(d) ? d : 0)) * df;
}
/** A frequência pelos cruzamentos do zero (serve para tons que mudam de altura depressa). */
function cruzamentos(x) {
  let z = 0;
  for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) z++;
  return z / 2 / (x.length / TAXA);
}
const rms = (x) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / Math.max(1, x.length)); };
/** A energia de uma faixa de frequências. */
function banda(x, f1, f2) {
  const { pot, df } = espectro(x, 4096);
  let s = 0;
  for (let k = Math.ceil(f1 / df); k < f2 / df && k < pot.length; k++) s += pot[k];
  return s;
}
function centroide(x) {
  const { pot, df } = espectro(x, 2048);
  let a = 0;
  let b = 0;
  for (let k = 1; k < pot.length; k++) { a += k * df * pot[k]; b += pot[k]; }
  return a / b;
}
/** Planura espectral (média geométrica / aritmética da potência): ~1 é ruído, ~0 é tom. */
function planura(x) {
  const { pot, df } = espectro(x, 2048);
  let lg = 0;
  let ar = 0;
  let n = 0;
  for (let k = Math.ceil(100 / df); k < 10000 / df; k++) { lg += Math.log(pot[k] + 1e-30); ar += pot[k]; n++; }
  return Math.exp(lg / n) / (ar / n);
}
/** Curtose da parte aguda (passa-alta): alta quando o som é feito de estalos. */
function curtoseAguda(x) {
  let y = 0;
  let ant = 0;
  let m2 = 0;
  let m4 = 0;
  for (const v of x) { y = 0.9 * y + v - ant; ant = v; m2 += y * y; m4 += y ** 4; }
  return (m4 / x.length) / (m2 / x.length) ** 2;
}
/** Os inícios (s): o volume (RMS em quadros de `ms`) passa de `sobe` x o máximo depois de ter caído abaixo de `desce`. */
function ataques(x, { ms = 5, sobe = 0.3, desce = 0.1 } = {}) {
  const w = Math.round((TAXA * ms) / 1000);
  const env = [];
  for (let i = 0; i + w <= x.length; i += w) env.push(rms(x.subarray(i, i + w)));
  const max = Math.max(...env);
  const t = [];
  let baixo = true;
  for (let i = 0; i < env.length; i++) {
    if (baixo && env[i] > sobe * max) { t.push((i * ms) / 1000); baixo = false; } else if (!baixo && env[i] < desce * max) baixo = true;
  }
  return t;
}
const perto = (real, alvo, tol, msg) => assert.ok(Math.abs(real - alvo) <= tol, `${msg}: ${real.toFixed(2)} (esperado ${alvo} ± ${tol})`);
const crescente = (v, msg) => { for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1], `${msg}: ${v.map(Math.round).join(' -> ')}`); };
const intervalos = (t) => t.slice(1).map((v, i) => v - t[i]);

// ---------------------------------------------------------------------------
// O som de cada efeito
// ---------------------------------------------------------------------------
test('cada efeito sozinho: estéreo 44,1 kHz, no tamanho dele, sem NaN nem DC, começa e termina em zero, pico em -1 dBFS', () => {
  for (const [id, d] of Object.entries(E.EFEITOS)) {
    const descricao = d.apelidos[0].split('|')[0];
    const r = som(descricao);
    assert.equal(r.plano.efeitos[0].id, id, `"${descricao}" é ${id}`);
    assert.equal(r.som.canais.length, 2);
    assert.equal(r.som.taxa, 44100);
    if (d.tipo === 'ambiente') perto(r.segundos, d.segundos, 0.001, `${id}: a duração padrão`);
    else assert.ok(r.segundos >= 0.1 && r.segundos <= 6, `${id}: ${r.segundos} s`);
    let maior = 0;
    let soma = 0;
    for (let i = 0; i < r.L.length; i++) {
      assert.ok(Number.isFinite(r.L[i]) && Number.isFinite(r.R[i]), `${id}: amostra ${i} inválida`);
      maior = Math.max(maior, Math.abs(r.L[i]), Math.abs(r.R[i]));
      soma += r.x[i];
    }
    perto(maior, E.PICO, 1e-4, `${id}: o pico`);
    assert.ok(Math.abs(soma / r.x.length) < 0.01, `${id}: sem nível DC`);
    assert.ok([r.L[0], r.R[0], r.L.at(-1), r.R.at(-1)].every((v) => v === 0), `${id}: começa e termina em zero (sem estalo)`);
    // o WAV de 16 bits de ida e volta
    const w = N.lerWav(r.bytes);
    assert.deepEqual([w.taxa, w.canais.length, w.canais[0].length], [44100, 2, r.L.length], `${id}: o WAV`);
    assert.ok(Math.abs(w.canais[0][1000 % r.L.length] - r.L[1000 % r.L.length]) < 1e-4);
  }
});

test('tons: o bip em 1000 Hz (grave 500, agudo 2000), o sino em Dó5, a campainha Mi5 e depois Dó5, a notificação Sol5 e depois Dó6', () => {
  perto(pico(som('bip').x), 1000, 3, 'bip');
  perto(pico(som('bip grave').x), 500, 3, 'bip grave');
  perto(pico(som('bip agudo').x), 2000, 4, 'bip agudo');
  perto(pico(som('sino').x), 523.25, 3, 'sino');
  perto(pico(som('sino grave').x), 261.63, 3, 'sino grave');
  perto(pico(som('sininho').x), 1046.5, 5, 'sininho (agudo)');
  const c = som('campainha').x;
  perto(pico(corte(c, 0.05, 0.5)), 659.25, 4, 'o "ding"');
  perto(pico(corte(c, 0.6, 1.6)), 523.25, 4, 'o "dong", uma terça maior abaixo');
  const n = som('notificação').x;
  perto(pico(corte(n, 0.02, 0.135)), 783.99, 12, 'a primeira nota');
  perto(pico(corte(n, 0.2, 0.7)), 1046.5, 5, 'a segunda, uma quarta acima');
  // o bip é um tom limpo: quase toda a energia fica em volta de 1000 Hz
  const b = corte(som('bip').x, 0.03, 0.3);
  assert.ok(banda(b, 950, 1050) / banda(b, 20, 20000) > 0.98, 'bip sem distorção');
});

test('a altura que anda: o laser desce, o pulo e a gota sobem, a moeda sobe em três notas (Dó6, Mi6, Sol6) e a sirene sobe e desce', () => {
  const l = som('laser').x;
  const laser = [0.025, 0.05, 0.08, 0.12, 0.17].map((a) => cruzamentos(corte(l, a, a + 0.015)));
  crescente(laser.slice().reverse(), 'o laser desce');
  assert.ok(laser[0] > 1500 && laser.at(-1) < 500, `de agudo a grave: ${laser.map(Math.round)}`);
  const p = som('pulo').x;
  crescente([0.03, 0.07, 0.12, 0.17].map((a) => cruzamentos(corte(p, a, a + 0.02))), 'o pulo sobe');
  const g = som('gota').x;
  const gota = [[0.0205, 0.0265], [0.04, 0.05], [0.07, 0.08]].map(([a, b]) => cruzamentos(corte(g, a, b)));
  crescente(gota, 'a gota sobe');
  assert.ok(gota.at(-1) / gota[0] > 1.4, `a gota sobe bem: ${gota.map(Math.round)}`);
  const m = som('moeda').x;
  [1046.5, 1318.51, 1567.98].forEach((alvo, i) => perto(pico(corte(m, 0.025 + i * 0.06, 0.075 + i * 0.06)), alvo, 12, `a nota ${i + 1} da moeda`));
  const s = som('sirene').x;
  const sirene = [0.05, 0.65, 1.3, 1.95, 2.55].map((a) => N.yin(corte(s, a, a + 0.05), TAXA, { fmin: 200, fmax: 3000 }).f0);
  perto(sirene[0], 650, 25, 'a sirene começa embaixo');
  perto(sirene[2], 1352, 30, 'chega em cima na metade do ciclo de 2,6 s');
  perto(sirene[4], 650, 25, 'e volta para baixo');
  assert.ok(sirene[1] > sirene[0] && sirene[1] < sirene[2] && sirene[3] < sirene[2] && sirene[3] > sirene[4], `sobe e desce: ${sirene.map(Math.round)}`);
});

test('ritmo: relógio por segundo (meio a 120 bpm), coração tum-tá a 70 bpm (120 acelerado), alarme de 4 bips, porta 3 batidas', () => {
  for (const d of intervalos(ataques(som('relógio').x))) perto(d, 1, 0.02, 'o relógio a 60 bpm');
  const r120 = ataques(som('relógio 120 bpm').x);
  assert.ok(r120.length >= 11, `${r120.length} tiques em 6 s`);
  for (const d of intervalos(r120)) perto(d, 0.5, 0.02, 'o relógio a 120 bpm');
  // o coração: as batidas fortes a cada 60/bpm, e a segunda ("tá") um terço de segundo depois
  const coracao = (texto, bpm) => {
    const t = ataques(som(texto).x, { ms: 25, sobe: 0.5, desce: 0.2 });
    const tum = t.filter((_, i) => i % 2 === 0);
    const ta = t.filter((_, i) => i % 2 === 1);
    for (const d of intervalos(tum)) perto(d, 60 / bpm, 0.06, `${texto}: tum a tum`);
    for (let i = 0; i < ta.length; i++) perto(ta[i] - tum[i], Math.min(0.33, (60 / bpm) * 0.38), 0.05, `${texto}: tum a tá`);
    return tum.length;
  };
  assert.ok(coracao('coração', 70) >= 6);
  assert.ok(coracao('coração acelerado', 120) >= 11);
  assert.ok(coracao('coração 90 bpm', 90) >= 8);
  // o despertador: 4 bips em meio segundo, meio segundo de silêncio, de novo
  const a = ataques(som('alarme').x);
  assert.ok(a.length >= 16, `${a.length} bips em 4 s`);
  for (let i = 0; i < 12; i++) perto(a[i] - a[i - (i % 4)], (i % 4) * 0.125, 0.01, `o bip ${i + 1} do alarme`);
  for (let i = 4; i < 12; i += 4) perto(a[i] - a[i - 4], 1, 0.01, 'um ciclo por segundo');
  perto(pico(som('alarme').x), 2000, 5, 'o alarme em 2 kHz');
  for (const d of intervalos(ataques(som('toc toc toc').x))) perto(d, 0.2, 0.03, 'as batidas na porta');
  assert.equal(ataques(som('toc toc toc').x).length, 3);
  assert.equal(ataques(som('batida na porta').x).length, 3, 'sem número, a porta leva 3 batidas');
  assert.equal(ataques(som('uma batida na porta').x).length, 1);
  assert.equal(ataques(som('3 bips').x).length, 3);
  assert.equal(ataques(som('bip bip bip bip').x).length, 4);
});

/** O período (ms) mais forte do volume entre `de` e `ate` ms (a autocorrelação do RMS em quadros de 1 ms). */
function periodoDoVolume(x, de, ate) {
  const w = Math.round(TAXA / 1000);
  const env = [];
  for (let i = 0; i + w <= x.length; i += w) env.push(rms(x.subarray(i, i + w)));
  const media = env.reduce((a, b) => a + b, 0) / env.length;
  const e = env.map((v) => v - media);
  let melhor = de;
  let maior = -Infinity;
  for (let lag = de; lag <= ate; lag++) {
    let s = 0;
    for (let i = 0; i + lag < e.length; i++) s += e[i] * e[i + lag];
    if (s / (e.length - lag) > maior) { maior = s / (e.length - lag); melhor = lag; }
  }
  return melhor;
}
/** A semelhança entre os dois lados (1 = iguais; perto de 0 = som largo). */
function correlacao(a, b) {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return ab / Math.sqrt(aa * bb);
}

test('v0.86.0: grilos agudos em pulsos de 32 ms e largos; telefone "trrrim" de dois sinos a 20 batidas por segundo', () => {
  const g = som('grilos');
  const f = pico(g.x, 1000, 9000);
  assert.ok(f > 3700 && f < 5300, `grilos: ${Math.round(f)} Hz`);
  perto(periodoDoVolume(g.x, 20, 45), 32, 2, 'grilos: um pulso a cada 32 ms');
  // cada grilo num lugar: há trechos claramente à esquerda e outros claramente à direita
  const lados = { e: 0, d: 0 };
  for (let s = 0; s + 0.04 <= 10; s += 0.04) {
    const l = rms(corte(g.L, s, s + 0.04));
    const r = rms(corte(g.R, s, s + 0.04));
    if (l > r * 1.6) lados.e++;
    else if (r > l * 1.6) lados.d++;
  }
  assert.ok(lados.e >= 5 && lados.d >= 5, `grilos: trechos à esquerda ${lados.e}, à direita ${lados.d}`);
  assert.ok(correlacao(g.L, g.R) < 0.95, 'grilos: os dois lados diferentes');
  // o telefone: 2 toques de 1 s, 3 s de um começo ao outro, com silêncio no meio; "3 vezes" dá 3
  const t2 = som('telefone tocando');
  assert.equal(t2.plano.efeitos[0].vezes, 2);
  const toque = corte(t2.x, 0.05, 0.95);
  const fr = pico(toque, 800, 3000);
  assert.ok(Math.abs(fr - 1250) < 40 || Math.abs(fr - 1610) < 50, `telefone: ${Math.round(fr)} Hz`);
  perto(periodoDoVolume(toque, 30, 80), 50, 3, 'telefone: o martelinho bate 20 vezes por segundo');
  assert.ok(rms(corte(t2.x, 1.8, 2.8)) < rms(toque) * 0.02, 'telefone: silêncio entre os toques');
  perto(rms(corte(t2.x, 3.05, 3.95)) / rms(toque), 1, 0.2, 'telefone: o segundo toque igual ao primeiro');
  const t3 = som('telefone tocando 3 vezes');
  assert.equal(t3.plano.efeitos[0].vezes, 3);
  assert.ok(rms(corte(t3.x, 6.05, 6.95)) > rms(corte(t3.x, 0.05, 0.95)) * 0.8, 'telefone: o terceiro toque');
});

test('v0.86.0: passos alternando os pés no andamento (110, correndo 170, devagar 80); digitação em rajadas de teclas agudas', () => {
  for (const [descricao, bpm] of [['passos', 110], ['passos correndo', 170], ['passos devagar', 80], ['passos a 140 bpm', 140]]) {
    const p = som(descricao, { segundos: 6 });
    assert.match(p.entendido, new RegExp(`\\(${bpm} bpm\\)`), descricao);
    const t = ataques(p.x, { ms: 5, sobe: 0.4, desce: 0.05 });
    const iv = intervalos(t);
    assert.ok(Math.abs(t.length - Math.round((6 * bpm) / 60)) <= 1, `${descricao}: ${t.length} passos`);
    for (const d of iv) perto(d, 60 / bpm, 0.03, `${descricao}: de um passo ao outro`);
    // um pé de cada lado: o passo par mais à esquerda, o ímpar mais à direita
    t.forEach((ini, k) => {
      const l = rms(corte(p.L, ini, ini + 0.1));
      const r = rms(corte(p.R, ini, ini + 0.1));
      assert.ok(k % 2 ? r > l * 1.3 : l > r * 1.3, `${descricao}: passo ${k} (E ${l.toFixed(3)} D ${r.toFixed(3)})`);
    });
    assert.ok(centroide(p.x) < 1500, `${descricao}: grave (${Math.round(centroide(p.x))} Hz)`);
  }
  const normal = som('digitando', { segundos: 20 });
  const rapida = som('digitando rápido', { segundos: 20 });
  const devagar = som('digitando devagar', { segundos: 20 });
  assert.equal(rapida.entendido, 'digitação (rápida), 20 s');
  assert.equal(devagar.entendido, 'digitação (devagar), 20 s');
  const teclas = (r) => ataques(r.x, { ms: 2, sobe: 0.2, desce: 0.03 }).length / 20;
  const [n, rp, dv] = [teclas(normal), teclas(rapida), teclas(devagar)];
  assert.ok(n > 4 && n < 9, `digitação: ${n.toFixed(1)} teclas por segundo`);
  assert.ok(rp > n * 1.25 && dv < n * 0.75, `digitação: rápida ${rp.toFixed(1)}, normal ${n.toFixed(1)}, devagar ${dv.toFixed(1)}`);
  assert.ok(centroide(normal.x) > 1500, `digitação: aguda (${Math.round(centroide(normal.x))} Hz)`);
  assert.ok(curtoseAguda(normal.x) > 20, 'digitação: feita de estalos');
});

test('v0.86.0: o rio corre sem parar e é mais grave que a chuva (a cachoeira mais ainda); a buzina é uma terça de 415 e 519 Hz', () => {
  const riacho = som('riacho');
  const cachoeira = som('cachoeira');
  assert.equal(riacho.entendido, 'rio leve, 12 s');
  assert.equal(cachoeira.entendido, 'rio forte, 12 s');
  for (const r of [riacho, cachoeira]) {
    const vols = [];
    for (let t = 0.6; t < 11.3; t += 0.1) vols.push(rms(corte(r.x, t, t + 0.1)));
    const media = vols.reduce((a, b) => a + b, 0) / vols.length;
    assert.ok(Math.min(...vols) > media * 0.35, `${r.entendido}: sem buracos (${(Math.min(...vols) / media).toFixed(2)})`);
  }
  const chuva = som('chuva');
  assert.ok(centroide(riacho.x) < centroide(chuva.x) * 0.7, `rio ${Math.round(centroide(riacho.x))} Hz x chuva ${Math.round(centroide(chuva.x))} Hz`);
  const grave = (r) => banda(r.x, 20, 400) / banda(r.x, 20, 10000);
  assert.ok(grave(cachoeira) > grave(riacho) * 1.5, `a cachoeira é mais grave: ${grave(cachoeira).toFixed(3)} x ${grave(riacho).toFixed(3)}`);
  assert.ok(curtoseAguda(riacho.x) > curtoseAguda(cachoeira.x), 'o riacho tem mais bolhas que a cachoeira');
  // a buzina: as duas notas e as repetições
  const b = som('buzina');
  const p1 = pico(corte(b.x, 0.05, 0.4), 300, 470);
  const p2 = pico(corte(b.x, 0.05, 0.4), 470, 700);
  perto(p1, 415, 6, 'buzina: a nota de baixo');
  perto(p2 / p1, 1.25, 0.02, 'buzina: uma terça maior');
  assert.equal(ataques(som('buzina 3 vezes').x).length, 3);
  const longa = som('buzina, 2 segundos');
  assert.equal(longa.entendido, 'buzina, 2 s');
  assert.ok(rms(corte(longa.x, 1.6, 1.9)) > rms(corte(longa.x, 0.1, 0.4)) * 0.8, 'a buzina pedida com 2 s dura 2 s');
  perto(pico(corte(som('buzina grave').x, 0.05, 0.4), 150, 235), 207.5, 4, 'buzina grave: uma oitava abaixo');
});

test('a cor do ruído: branco sobe 3 dB por oitava, rosa fica igual, marrom cai 3 dB (energia de cada oitava)', () => {
  const oitavas = (texto) => {
    const x = corte(som(texto).x, 0.5, 9);
    return [banda(x, 500, 1000) / banda(x, 250, 500), banda(x, 2000, 4000) / banda(x, 1000, 2000), banda(x, 8000, 16000) / banda(x, 4000, 8000)];
  };
  const [branco, rosa, marrom] = ['ruído branco', 'ruído rosa', 'ruído marrom'].map(oitavas);
  for (const r of branco) perto(r, 2, 0.2, 'branco');
  for (const r of rosa) perto(r, 1, 0.12, 'rosa');
  // o marrom é um integrador com perdas: perto de Nyquist a queda fica um pouco menor (a oitava de 8 a 16 kHz sobra)
  for (const r of marrom.slice(0, 2)) perto(r, 0.5, 0.09, 'marrom');
  assert.ok(marrom[2] < 0.7 && marrom[2] < rosa[2] && rosa[2] < branco[2], `marrom no agudo: ${marrom[2].toFixed(2)}`);
  assert.equal(som('pink noise').plano.efeitos[0].cor, 'rosa');
  assert.equal(som('ruído').plano.efeitos[0].cor, 'branco');
});

test('os sons de ambiente: chuva clara e larga, trovão e explosão graves, vento e mar no meio, fogueira de estalos, aplausos contínuos', () => {
  const meio = (t) => { const r = som(t); return corte(r.x, 0.5, r.segundos - 0.7); };
  const chuva = meio('chuva');
  assert.ok(planura(chuva) > 0.35, 'a chuva é um chiado (espectro largo)');
  assert.ok(centroide(chuva) > 2000, `a chuva é clara: ${Math.round(centroide(chuva))} Hz`);
  assert.ok(centroide(meio('chuva forte')) > centroide(meio('garoa')), 'chuva forte mais clara que garoa');
  const trovao = corte(som('trovão').x, 0.5, 5);
  assert.ok(banda(trovao, 20, 300) / banda(trovao, 20, 20000) > 0.85, 'o trovão é grave');
  const ex = som('explosão').x;
  assert.ok(banda(ex, 20, 150) / banda(ex, 20, 20000) > 0.7, 'a explosão é grave');
  assert.ok(centroide(corte(ex, 0, 0.1)) > 2 * centroide(corte(ex, 1, 1.5)), 'e o agudo some primeiro');
  const vento = centroide(meio('vento'));
  const mar = centroide(meio('mar'));
  assert.ok(vento > 300 && vento < 2000 && mar > 200 && mar < 1500, `vento ${Math.round(vento)} Hz, mar ${Math.round(mar)} Hz`);
  // as ondas: o volume (de 0,25 em 0,25 s) vai e volta
  const ondas = [];
  const x = som('mar').x;
  for (let a = 1; a < 18.5; a += 0.25) ondas.push(rms(corte(x, a, a + 0.25)));
  assert.ok(Math.max(...ondas) / Math.min(...ondas) > 3, 'as ondas sobem e descem');
  assert.ok(curtoseAguda(meio('fogueira')) > 20, 'a fogueira é feita de estalos');
  assert.ok(curtoseAguda(meio('chuva')) < 10 && curtoseAguda(meio('vento')) < 10, 'chuva e vento não');
  // aplausos: muita gente, sem buracos — o volume de cada meio segundo quase não muda
  const ap = som('aplausos').x;
  const partes = [1, 1.5, 2, 2.5, 3, 3.5].map((a) => rms(corte(ap, a, a + 0.5)));
  const media = partes.reduce((s, v) => s + v) / partes.length;
  assert.ok(Math.max(...partes.map((v) => Math.abs(v - media))) / media < 0.15, 'os aplausos são contínuos');
  assert.ok(ataques(corte(ap, 1, 4), { ms: 2, sobe: 0.5, desce: 0.3 }).length > 30, 'com muitas palmas');
  const passaros = corte(som('pássaros').x, 1, 11);
  assert.ok(banda(passaros, 2000, 7000) / banda(passaros, 20, 20000) > 0.8, 'os pássaros cantam agudo');
  assert.ok(planura(passaros) < 0.05, 'e cantam (tons, não chiado)');
});

test('o estéreo: o whoosh passa da esquerda para a direita; a chuva é larga (os dois lados diferentes); o bip fica no meio', () => {
  const w = som('whoosh');
  assert.ok(rms(corte(w.L, 0.05, 0.45)) > 1.3 * rms(corte(w.R, 0.05, 0.45)), 'começa na esquerda');
  assert.ok(rms(corte(w.R, 0.55, 0.95)) > 1.3 * rms(corte(w.L, 0.55, 0.95)), 'e termina na direita');
  const c = som('chuva');
  let igual = 0;
  for (let i = 44100; i < 88200; i++) if (Math.abs(c.L[i] - c.R[i]) < 1e-6) igual++;
  assert.ok(igual < 441, 'a chuva tem os dois lados diferentes');
  const b = som('bip');
  for (let i = 0; i < b.L.length; i += 97) assert.equal(b.L[i], b.R[i]);
});

test('a mesma descrição dá o mesmo som; outra semente dá outro; a duração e as repetições pedidas valem', () => {
  const a = E.wavDoEfeito('chuva forte, 3 segundos');
  const b = E.wavDoEfeito('Chuva FORTE, 3 segundos!');
  assert.equal(Buffer.compare(Buffer.from(a.bytes), Buffer.from(b.bytes)), 0, 'o mesmo texto (sem contar maiúsculas e pontuação), o mesmo som');
  const c = E.wavDoEfeito('chuva forte, 3 segundos', { semente: 7 });
  const d = E.wavDoEfeito('chuva forte, 3 segundos', { semente: 8 });
  assert.notEqual(Buffer.compare(Buffer.from(c.bytes), Buffer.from(d.bytes)), 0);
  assert.equal(E.wavDoEfeito('chuva forte, 3 segundos', { semente: 7 }).bytes.length, c.bytes.length);
  for (const [texto, s] of [['chuva 20 segundos', 20], ['vento por meio minuto', 30], ['mar 1,5 min', 60], ['fogueira 2s', 2], ['ruído rosa 0.5 s', 0.5]]) {
    perto(som(texto).segundos, s, 1e-3, texto);
  }
  perto(som('chuva 20 segundos', { segundos: 4 }).segundos, 4, 1e-3, 'os segundos de fora ganham do texto');
  const longo = E.entenderEfeito('chuva 2 minutos');
  assert.equal(longo.segundos, 60);
  assert.match(longo.avisos.join(' '), /de 0,1 a 60 segundos: usei 60/);
  assert.equal(E.entenderEfeito('bip 0.01 segundo').segundos, 0.1);
  // o bip longo sozinho tem o tamanho pedido
  perto(ataques(som('bip 2 segundos').x).length, 1, 0, 'um bip só');
  const bip = som('bip 2 segundos').x;
  assert.ok(rms(corte(bip, 1.9, 1.95)) > 0.3, 'o bip de 2 s soa até o fim');
  // as badaladas se sobrepõem (o sino ainda soa): cada uma é um salto de volume na hora certa, e não há outro
  const sinos = som('sino 3 vezes').x;
  const salto = (t) => rms(corte(sinos, t + 0.005, t + 0.055)) / rms(corte(sinos, Math.max(0, t - 0.05), t));
  for (const t of [0.02, 1.62, 3.22]) assert.ok(t === 0.02 || salto(t) > 1.4, `a badalada em ${t} s: ${salto(t).toFixed(2)}`);
  assert.ok(salto(2.4) < 1.1, 'nenhuma no meio');
  assert.equal(E.entenderEfeito('sino 3 vezes').efeitos[0].vezes, 3);
  perto(som('sino 3 vezes').segundos, 2 * 1.6 + 4.5, 1e-3, 'o tamanho de 3 badaladas');
  assert.equal(E.entenderEfeito('3 trovões').efeitos[0].vezes, 3);
  perto(som('3 trovões').segundos, 18, 1e-3, 'três trovões, 6 s cada');
});

test('entender a descrição: a força perto de cada efeito, "tempestade" vira três, o apelido mais longo ganha, repetições', () => {
  const ef = (texto) => E.entenderEfeito(texto).efeitos.map((e) => [e.id, e.forca, e.vezes, e.cor]);
  assert.deepEqual(ef('chuva forte com trovão'), [['chuva', 0.85, null, null], ['trovao', 0.5, null, null]]);
  assert.deepEqual(ef('chuva fraca e vento forte'), [['chuva', 0.25, null, null], ['vento', 0.85, null, null]]);
  assert.deepEqual(ef('uma leve brisa'), [['vento', 0.25, null, null]]);
  assert.deepEqual(ef('vento muito forte'), [['vento', 0.97, null, null]]);
  assert.deepEqual(ef('chuva bem fraca'), [['chuva', 0.1, null, null]]);
  assert.deepEqual(ef('muita chuva'), [['chuva', 0.85, null, null]]);
  assert.deepEqual(ef('som forte de explosão'), [['explosao', 0.85, null, null]], 'a força solta vale para quem não tem');
  assert.deepEqual(ef('tempestade'), [['chuva', 0.85, null, null], ['vento', 0.5, null, null], ['trovao', 0.5, null, null]]);
  assert.deepEqual(ef('tempestade forte').map((e) => e[1]), [0.85, 0.85, 0.85]);
  assert.deepEqual(ef('tempestade fraca').map((e) => e[1]), [0.25, 0.25, 0.25]);
  assert.deepEqual(ef('mar agitado'), [['mar', 0.85, null, null]]);
  assert.deepEqual(ef('mar calmo'), [['mar', 0.25, null, null]]);
  assert.deepEqual(ef('raio laser'), [['laser', 0.5, null, null]], '"raio laser" é laser, não trovão');
  assert.deepEqual(ef('raio'), [['trovao', 0.5, null, null]]);
  assert.deepEqual(ef('3 bips'), [['bip', 0.5, 3, null]]);
  assert.deepEqual(ef('bip bip bip'), [['bip', 0.5, 3, null]]);
  assert.deepEqual(ef('toc toc toc'), [['porta', 0.5, 3, null]]);
  assert.deepEqual(ef('toc toc'), [['porta', 0.5, 2, null]]);
  assert.deepEqual(ef('duas badaladas'), [['sino', 0.5, 2, null]]);
  assert.deepEqual(ef('sino tocando 5 vezes'), [['sino', 0.5, 5, null]]);
  assert.deepEqual(ef('moeda 4x'), [['moeda', 0.5, 4, null]]);
  assert.deepEqual(ef('ruído marrom'), [['ruido', 0.5, null, 'marrom']]);
  const p = E.entenderEfeito('sino grave');
  assert.equal(p.fator, 0.5);
  assert.equal(E.entenderEfeito('sininho').fator, 2);
  assert.equal(E.entenderEfeito('sino grave e agudo').fator, 1, 'os dois: nenhum');
  assert.equal(E.entenderEfeito('coração acelerado').ritmo, 'acelerado');
  assert.equal(E.entenderEfeito('coração 90 bpm').bpm, 90);
  assert.equal(E.textoDoPlano(E.entenderEfeito('coração acelerado'), 6), 'coração (120 bpm), 6 s');
  assert.equal(E.textoDoPlano(E.entenderEfeito('tempestade'), 20), 'chuva forte + vento + trovão, 20 s');
  assert.equal(E.textoDoPlano(E.entenderEfeito('bip forte'), 0.35), 'bip, 0,35 s', 'a força não muda um bip sozinho: o texto não diz');
  assert.equal(E.textoDoPlano(E.entenderEfeito('ruído rosa'), 10), 'ruído rosa, 10 s');
  assert.equal(E.textoDoPlano(E.entenderEfeito('toc toc toc'), 0.85), 'batida na porta 3 vezes, 0,85 s');
});

test('os limites: até 4 efeitos juntos, de 1 a 20 vezes e o bpm de 40 a 200, sempre com aviso', () => {
  const cinco = E.entenderEfeito('chuva, vento, mar, fogueira e pássaros');
  assert.deepEqual(cinco.efeitos.map((e) => e.id), ['chuva', 'vento', 'mar', 'fogueira']);
  assert.match(cinco.avisos.join(' '), /até 4 efeitos juntos/);
  const muitas = E.entenderEfeito('bip 25 vezes');
  assert.equal(muitas.efeitos[0].vezes, 20);
  assert.match(muitas.avisos.join(' '), /de 1 a 20 vezes/);
  const rapido = E.entenderEfeito('relógio 300 bpm');
  assert.equal(rapido.bpm, 200);
  assert.match(rapido.avisos.join(' '), /de 40 a 200/);
  assert.equal(E.entenderEfeito('chuva').avisos.length, 0);
  // um plano montado fora (sintetizarEfeito é exportado) também é conferido
  for (const ruim of [null, {}, { efeitos: [] }, { efeitos: [{ id: 'constructor' }] }, { efeitos: [{ id: '__proto__' }] }, { efeitos: Array(5).fill({ id: 'bip' }) }]) {
    assert.throws(() => E.sintetizarEfeito(ruim), /plano de efeito inválido/);
  }
  const estranho = E.sintetizarEfeito({ efeitos: [{ id: 'bip', forca: 'muito', vezes: 1e9, cor: '../x' }], segundos: 1e9, fator: 7, bpm: -1, semente: 'x' });
  perto(estranho.segundos, 60, 1e-3, 'números de fora voltam para dentro dos limites');
});

test('o erro nunca repete o texto da pessoa; com uma palavra perto, sugere o nosso nome', () => {
  const erro = (texto) => { try { E.entenderEfeito(texto); } catch (e) { return e.message; } assert.fail(`aceitou "${texto}"`); return ''; };
  const m = erro(`xyzzy <script>alert(1)</script> ${BID}`);
  assert.doesNotMatch(m, /xyzzy|script|alert/);
  assert.ok(!m.includes(BID));
  assert.match(m, /Sem IA, sei fazer: chuva, trovão/);
  assert.match(erro('trvao'), /quis dizer "trovão"/);
  assert.match(erro('chva'), /quis dizer "chuva"/);
  assert.match(erro('sirena'), /quis dizer "sirene"/);
  assert.match(erro(''), /descreva o som/);
  assert.match(erro('   ,,, !!!'), /descreva o som/);
});

test('a mistura: cada parte aparece no som (o sino na chuva, o trovão na tempestade, o coração no relógio)', () => {
  const cs = som('chuva e sino');
  assert.ok(banda(corte(cs.x, 2, 4), 510, 536) / banda(corte(cs.x, 2, 4), 20, 20000) > 0.2, 'o sino aparece');
  assert.ok(banda(corte(cs.x, 7, 9), 2000, 12000) / banda(corte(cs.x, 7, 9), 20, 20000) > 0.4, 'e a chuva continua depois');
  const t = som('tempestade');
  const tudo = corte(t.x, 0.5, t.segundos - 0.7);
  assert.ok(banda(tudo, 20, 250) / banda(tudo, 20, 20000) > 0.1, 'o ronco do trovão');
  assert.ok(banda(tudo, 2000, 12000) / banda(tudo, 20, 20000) > 0.15, 'o chiado da chuva');
  const rc = som('relógio e coração');
  assert.ok(banda(rc.x, 20, 200) / banda(rc.x, 20, 20000) > 0.05, 'o coração');
  assert.ok(banda(rc.x, 1400, 5000) / banda(rc.x, 20, 20000) > 0.05, 'o tique do relógio');
});

test('o acabamento: os picos raros (palmas, pingos) não decidem o volume de tudo; um tom não muda', () => {
  const fator = (t) => { const r = som(t); return 20 * Math.log10(E.PICO / rms(corte(r.x, 0.5, r.segundos - 0.7))); };
  assert.ok(fator('aplausos') < 21, `aplausos: ${fator('aplausos').toFixed(1)} dB entre o pico e a média`);
  assert.ok(fator('chuva') < 17, `chuva: ${fator('chuva').toFixed(1)} dB`);
  // a sirene tem o volume constante: o fator dela é o da própria onda (os harmônicos 1 a 6), o limitador não mexe
  const amps = [1, 0.5, 0.33, 0.22, 0.15, 0.1];
  let maior = 0;
  let soma = 0;
  for (let i = 0; i < 10000; i++) {
    let v = 0;
    for (let h = 0; h < amps.length; h++) v += amps[h] * Math.sin((2 * Math.PI * (h + 1) * i) / 10000);
    maior = Math.max(maior, Math.abs(v));
    soma += v * v;
  }
  perto(fator('sirene'), 20 * Math.log10(maior / Math.sqrt(soma / 10000)), 0.5, 'a sirene segue com o fator da onda dela');
});

test('é rápido: uma tempestade de 60 s fica pronta em poucos segundos (sem travar o aparelho por muito tempo)', () => {
  const t0 = Date.now();
  const r = E.wavDoEfeito('tempestade muito forte, 60 segundos');
  const ms = Date.now() - t0;
  perto(r.segundos, 60, 1e-3, 'a duração');
  assert.ok(ms < 20000, `${ms} ms`);
});

// ---------------------------------------------------------------------------
// O leitor de descrições (também o da música)
// ---------------------------------------------------------------------------
test('ler números do texto: segundos, minutos, "meio minuto", vezes, bpm, escritos com número ou por extenso', () => {
  assert.equal(D.normalizar('Chuva FORTE, com trovões!'), 'chuva forte com trovoes');
  assert.equal(D.normalizar('mar 2,5 min.'), 'mar 2.5 min');
  assert.equal(D.normalizar(`a${BID}b\u0007c`), 'a b c');
  assert.equal(D.normalizar('x'.repeat(1000)).length, D.MAX_TEXTO);
  const s = (t) => D.lerSegundos(D.normalizar(t));
  assert.deepEqual([s('20 segundos'), s('20s'), s('2 min'), s('1,5 minutos'), s('meio minuto'), s('uma hora'), s('vinte segundos'), s('chuva')], [20, 20, 120, 90, 30, 3600, 20, null]);
  const v = (t) => D.lerVezes(D.normalizar(t));
  assert.deepEqual([v('3 vezes'), v('duas vezes'), v('5x'), v('uma vez'), v('sino')], [3, 2, 5, 1, null]);
  const b = (t) => D.lerBpm(D.normalizar(t));
  assert.deepEqual([b('120 bpm'), b('a 90bpm'), b('bpm'), b('1200 bpm')], [120, 90, null, null]);
  assert.equal(D.semente('chuva'), D.semente('chuva'));
  assert.notEqual(D.semente('chuva'), D.semente('chuvas'));
});

test('ler o tom: "em lá menor", "fá sustenido", "tom de ré", "Am", "F#m", "E maior", "key of C"; "sol" e "do" soltos não', () => {
  const tom = (t) => D.lerTom(t, D.normalizar(t));
  assert.deepEqual(tom('bossa em lá menor'), { tom: 'A', escala: 'menor' });
  assert.deepEqual(tom('fá sustenido maior'), { tom: 'F#', escala: 'maior' });
  assert.deepEqual(tom('si bemol'), { tom: 'Bb', escala: null });
  assert.deepEqual(tom('tom de ré'), { tom: 'D', escala: null });
  assert.deepEqual(tom('em sol'), { tom: 'G', escala: null });
  assert.deepEqual(tom('lofi in F#m'), { tom: 'F#', escala: 'menor' });
  assert.deepEqual(tom('rock em E maior'), { tom: 'E', escala: 'maior' });
  assert.deepEqual(tom('C# minor'), { tom: 'C#', escala: 'menor' });
  assert.deepEqual(tom('Bb lofi'), { tom: 'Bb', escala: null });
  assert.deepEqual(tom('key of C'), { tom: 'C', escala: null });
  assert.deepEqual(tom('pop ♯F'), null, 'o sustenido antes da letra não é tom');
  for (const t of ['música do sol', 'sol de verão', 'la la la', 'A calm song', 'E no fim', 'pop', 'mi casa']) assert.equal(tom(t), null, t);
});

test('a música descrita: estilo (ou o mais perto, com aviso), tom, escala pelo clima, andamento e tamanho pela duração', () => {
  const m = (t) => D.entenderMusica(t, N);
  const bossa = m('bossa nova em lá menor, 30 segundos');
  assert.deepEqual([bossa.opcoes.estilo, bossa.opcoes.tom, bossa.opcoes.escala, bossa.opcoes.bpm, bossa.opcoes.compassos], ['bossa', 'A', 'menor', 120, 15]);
  assert.deepEqual(bossa.avisos, []);
  const composta = N.compor(bossa.opcoes);
  // v0.95.0: com 6 compassos ou mais a música tem forma, e o texto diz as partes na ordem
  assert.equal(D.textoDoEntendido(composta, 'bossa', N), 'Bossa nova, Lá menor, 120 bpm, 15 compassos (30 s); introdução, verso, refrão e final');
  // v0.86.0: "calma" num gênero deixa um pouco mais lenta (x 0,85); "pop calmo" é pop, e só "calma" é o estilo Calma
  const calma = m('bossa nova calma em lá menor, 30 segundos');
  assert.deepEqual([calma.opcoes.estilo, calma.opcoes.bpm, calma.opcoes.compassos], ['bossa', 102, 13]);
  assert.equal(D.textoDoEntendido(N.compor(calma.opcoes), 'bossa', N), 'Bossa nova, Lá menor, 102 bpm, 13 compassos (31 s); introdução, verso, refrão e final');
  assert.deepEqual([m('pop calmo').opcoes.estilo, m('pop calmo').opcoes.bpm], ['pop', 85]);
  assert.deepEqual([m('música calma para dormir').opcoes.estilo, m('música calma para dormir').opcoes.bpm], ['calma', 70]);
  assert.equal(m('rock calmo e rápido').opcoes.bpm, 150, 'o andamento escrito ganha do clima');
  const samba = m('samba animado');
  assert.deepEqual([samba.opcoes.estilo, samba.opcoes.escala], ['bossa', 'maior']);
  assert.match(samba.avisos[0], /não tenho "samba": usei o estilo mais perto, Bossa nova/);
  const triste = m('uma música triste');
  assert.deepEqual([triste.opcoes.estilo, triste.opcoes.escala], ['pop', 'menor']);
  assert.match(triste.avisos[0], /não achei um estilo/);
  assert.equal(m('rock rápido').opcoes.bpm, 150);
  assert.equal(m('lofi lento').opcoes.bpm, 64);
  assert.equal(m('funk 90 bpm').opcoes.bpm, 90);
  const rapido = m('funk 300 bpm');
  assert.equal(rapido.opcoes.bpm, 220);
  assert.match(rapido.avisos[0], /de 40 a 220 bpm/);
  assert.equal(m('pop 2 minutos').opcoes.compassos, 50);
  const longa = m('pop 5 minutos');
  assert.equal(longa.opcoes.compassos, 64);
  assert.match(longa.avisos[0], /de 1 a 64 compassos \(154 s neste andamento\)/);
  assert.equal(m('rock 16 compassos').opcoes.compassos, 16);
  assert.equal(m('trap pesado').opcoes.estilo, 'lofi');
  // o título: o texto da pessoa numa linha, sem controles, até 60 caracteres, com a primeira letra maiúscula
  const t = m(`bossa${BID} nova\u0007 ${'muito '.repeat(20)}`).opcoes.titulo;
  assert.ok(t.length <= 60 && !t.includes(BID) && !t.includes('\u0007') && t.startsWith('Bossa'), t);
  assert.equal(m('bossa').opcoes.semente, m('bossa').opcoes.semente, 'a mesma descrição, a mesma música');
  assert.throws(() => m('  '), /descreva a música/);
  // v0.86.0: o instrumento da melodia pelo nome; o que o estúdio não tem vira o mais perto, com aviso
  const instr = (d) => { const r = m(d); return [r.opcoes.instrumento || null, N.compor(r.opcoes).faixas.find((f) => f.nome === 'Melodia').instrumento, r.avisos]; };
  assert.deepEqual(instr('bossa nova no violão'), ['violao', 'violao', []]);
  assert.deepEqual(instr('lofi de piano elétrico'), ['eletrico', 'eletrico', []]);
  assert.deepEqual(instr('pop no piano'), ['piano', 'piano', []]);
  assert.deepEqual(instr('eletrônica com cordas'), ['pad', 'pad', []]);
  assert.deepEqual(instr('calma de caixinha de música'), ['sino', 'sino', []]);
  assert.deepEqual(instr('rock'), [null, 'sintetizador', []], 'sem pedir, o do estilo');
  const [flauta, tocada, avisoFlauta] = instr('sertanejo com flauta');
  assert.deepEqual([flauta, tocada], ['sintetizador', 'sintetizador']);
  assert.deepEqual(avisoFlauta, ['não tenho "flauta": a melodia vai no sintetizador, o mais perto.']);
  assert.match(instr('rock de guitarra')[2][0], /não tenho "guitarra": a melodia vai no violão/);
  const violao = m('bossa nova no violão, 20 segundos');
  assert.equal(D.textoDoEntendido(N.compor(violao.opcoes), 'bossa', N, violao.opcoes.instrumento), 'Bossa nova com a melodia no violão, Dó maior, 120 bpm, 10 compassos (20 s); verso, refrão e final');
  // o compor nunca põe a melodia na bateria nem num instrumento copiado (pedido de fora)
  for (const i of ['bateria', 'amostra', '__proto__', 'toString', 7]) assert.equal(N.compor({ estilo: 'pop', instrumento: i }).faixas.find((f) => f.nome === 'Melodia').instrumento, 'piano', String(i));
  // toda descrição dá uma música válida
  for (const d of ['samba', 'sertanejo em sol', 'eletrônica 128 bpm', 'calma para dormir 1 minuto', 'rock em C#m', 'pop alegre']) {
    const r = m(d);
    assert.deepEqual(N.validarMusica(N.compor(r.opcoes)).faixas.length > 0, true, d);
  }
});

// ---------------------------------------------------------------------------
// O comando: gemini-code media sound | media music
// ---------------------------------------------------------------------------
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
const cli = (args, { home, cwd }) => spawnSync(process.execPath, [CLI, ...args], {
  cwd, encoding: 'utf8', timeout: 120000, input: '', env: { ...process.env, HOME: home, USERPROFILE: home, GEMINI_API_KEY: '', GEMINI_CODE_SOLO: '' },
});
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const segundosDoWav = (f) => { const w = N.lerWav(fs.readFileSync(f)); return w.canais[0].length / w.taxa; };

test('media sound e media music: feitos no aparelho, em arquivos novos na pasta escolhida, dizendo o que foi entendido', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-efeitos-home-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-efeitos-proj-'));
  t.after(() => { for (const d of [home, cwd]) fs.rmSync(d, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(home, '.gemini-code'), { recursive: true });
  const rodar = (...args) => cli(['media', ...args], { home, cwd });

  const a = rodar('sound', 'chuva forte com trovão, 3 segundos');
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /Efeito feito no aparelho, sem IA: chuva forte \+ trovão, 3 s/);
  const primeiro = path.join(cwd, 'saida-media', 'chuva-forte-trovao.wav');
  assert.ok(a.stdout.includes(fs.realpathSync(primeiro)), 'o caminho do arquivo');
  perto(segundosDoWav(primeiro), 3, 1e-3, 'o WAV tem a duração pedida');
  const antes = hash(primeiro);
  // de novo: um arquivo novo, o primeiro fica como estava
  const b = rodar('sound', 'chuva forte com trovão, 3 segundos');
  assert.equal(b.status, 0, b.stderr);
  assert.ok(fs.existsSync(path.join(cwd, 'saida-media', 'chuva-forte-trovao-2.wav')));
  assert.equal(hash(primeiro), antes);
  assert.equal(hash(path.join(cwd, 'saida-media', 'chuva-forte-trovao-2.wav')), antes, 'a mesma descrição, o mesmo som');

  const m = rodar('music', 'samba animado, 20 segundos', 'sons');
  assert.equal(m.status, 0, m.stderr);
  assert.match(m.stdout, /Aviso: não tenho "samba": usei o estilo mais perto, Bossa nova/);
  assert.match(m.stdout, /Música feita no aparelho, sem IA: Bossa nova, Dó maior, 120 bpm, 10 compassos \(20 s\)/);
  const nomes = fs.readdirSync(path.join(cwd, 'sons')).sort();
  assert.deepEqual(nomes, ['samba-animado-20-segundos.mid', 'samba-animado-20-segundos.musica.json', 'samba-animado-20-segundos.wav']);
  const musica = N.validarMusica(JSON.parse(fs.readFileSync(path.join(cwd, 'sons', 'samba-animado-20-segundos.musica.json'), 'utf8')));
  assert.equal(musica.bpm, 120);
  perto(segundosDoWav(path.join(cwd, 'sons', 'samba-animado-20-segundos.wav')), 20, 2.5, 'a música tem perto de 20 s (com o fim de cada nota)');

  // um link com o nome do arquivo não é seguido: o som vai para um nome novo, o alvo do link não muda
  fs.mkdirSync(path.join(cwd, 'links'));
  const alvo = path.join(cwd, 'alvo.txt');
  fs.writeFileSync(alvo, 'não mexa');
  fs.symlinkSync(alvo, path.join(cwd, 'links', 'bip.wav'));
  const l = rodar('sound', 'bip', 'links');
  assert.equal(l.status, 0, l.stderr);
  assert.equal(fs.readFileSync(alvo, 'utf8'), 'não mexa');
  assert.ok(fs.existsSync(path.join(cwd, 'links', 'bip-2.wav')));
});

test('media sound e media music: descrição que não serve, pasta da configuração e uso errado dão erro claro, sem criar nada', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-efeitos-home-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-efeitos-proj-'));
  t.after(() => { for (const d of [home, cwd]) fs.rmSync(d, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(home, '.gemini-code'), { recursive: true });
  const rodar = (...args) => cli(['media', ...args], { home, cwd });
  const errado = rodar('sound', 'trvao', 'nada');
  assert.equal(errado.status, 1);
  assert.match(errado.stderr, /quis dizer "trovão"/);
  assert.equal(fs.existsSync(path.join(cwd, 'nada')), false, 'a pasta não é criada quando a descrição não serve');
  for (const sub of ['sound', 'music']) {
    const r = rodar(sub, sub === 'sound' ? 'bip' : 'pop', path.join(home, '.gemini-code', 'sons'));
    assert.equal(r.status, 1, sub);
    assert.match(r.stderr, /protegida do gemini-code/);
    assert.equal(fs.existsSync(path.join(home, '.gemini-code', 'sons')), false);
    const uso = rodar(sub);
    assert.equal(uso.status, 1);
    assert.match(uso.stderr, new RegExp(`Uso: gemini-code media ${sub} "descrição" \\[pasta\\]`));
  }
  assert.equal(rodar('music', '   ').status, 1);
  assert.deepEqual(fs.readdirSync(cwd), [], 'nada foi gravado');
});

test('media sound e media music rodam no modo solo (não usam outra IA); o vídeo por IA segue bloqueado', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-efeitos-home-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-efeitos-proj-'));
  t.after(() => { for (const d of [home, cwd]) fs.rmSync(d, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(home, '.gemini-code'), { recursive: true });
  fs.writeFileSync(path.join(home, '.gemini-code', 'config.json'), JSON.stringify({ configVersion: 99, provider: 'code-ia', modoSolo: true }));
  const som = cli(['media', 'sound', 'moeda'], { home, cwd });
  assert.equal(som.status, 0, som.stdout + som.stderr);
  assert.ok(fs.existsSync(path.join(cwd, 'saida-media', 'moeda.wav')));
  const musica = cli(['media', 'music', 'lofi'], { home, cwd });
  assert.equal(musica.status, 0, musica.stdout + musica.stderr);
  const video = cli(['media', 'video', 'um gato'], { home, cwd });
  assert.equal(video.status, 1);
  assert.match(video.stdout, /\[solo\]/);
});
