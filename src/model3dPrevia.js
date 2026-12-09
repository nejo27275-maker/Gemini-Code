// src/model3dPrevia.js (v0.94.0) — a prévia de um modelo 3D num PNG, desenhada aqui (sem GPU, sem navegador e sem
// dependências): quatro vistas (perspectiva, frente, lado e cima), luz de estúdio com o mesmo material do arquivo
// (cor, metal, rugosidade, emissão e opacidade), o contorno de cada peça e o nome de cada vista. A pessoa vê o modelo
// no chat do site e a IA confere o próprio trabalho (peça solta, proporção estranha) antes de dizer que terminou.
// É uma prévia: sem sombras projetadas nem reflexos de verdade; o visualizador de glTF mostra o modelo com mais luz.
'use strict';
const { pngRgba } = require('./png');

const AMOSTRAS = 2; // amostras por lado de cada pixel (antisserrilhado 2x2)
const TAN_FOV = Math.tan((15 * Math.PI) / 180); // metade de 30° de campo de visão na perspectiva
const OCUPA = 0.8; // quanto da vista o modelo ocupa

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ponto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const soma = (...vs) => [0, 1, 2].map((k) => vs.reduce((s, [p, v]) => s + p * v[k], 0));

// dir = de onde a câmera olha (do modelo para a câmera); cima = o que fica para cima na vista
const VISTAS = Object.freeze([
  Object.freeze({ nome: 'PERSPECTIVA', dir: norm([0.7, 0.5, 1]), cima: [0, 1, 0], perspectiva: true }),
  Object.freeze({ nome: 'FRENTE', dir: [0, 0, 1], cima: [0, 1, 0] }),
  Object.freeze({ nome: 'LADO', dir: [1, 0, 0], cima: [0, 1, 0] }),
  Object.freeze({ nome: 'CIMA', dir: [0, 1, 0], cima: [0, 0, -1] }),
]);

// luz em cores lineares: o céu e o chão do ambiente, e o "estúdio" que os metais refletem
const CEU = [0.42, 0.47, 0.55], CHAO = [0.17, 0.15, 0.13];
const ENV_CEU = [0.55, 0.62, 0.74], ENV_HORIZONTE = [0.9, 0.9, 0.9], ENV_CHAO = [0.16, 0.14, 0.12], ENV_MEDIO = [0.5, 0.5, 0.52];

const aces = (x) => { const y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); return y < 0 ? 0 : y > 1 ? 1 : y; };
const acesInverso = (y) => { const a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y, c = -0.14 * y; return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a); };
const paraSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const paraLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
// da luz linear (0..8) para o valor na tela (0..1), com o índice pela raiz (mais precisão no escuro)
const TOM = new Float32Array(4096);
for (let i = 0; i < TOM.length; i++) TOM[i] = paraSrgb(aces(8 * (i / 4095) ** 2));
const tela = (x) => (x <= 0 ? 0 : TOM[Math.min(4095, Math.round(Math.sqrt(x / 8) * 4095))]);
// o fundo: um cinza-claro em degradê, escrito na mesma luz (passa pelo mesmo tom e volta à cor escolhida)
const FUNDO_CIMA = [0xf4, 0xf6, 0xf9].map((c) => acesInverso(paraLinear(c / 255)));
const FUNDO_BAIXO = [0xdc, 0xe1, 0xe8].map((c) => acesInverso(paraLinear(c / 255)));

// letras 5x7, só as dos nomes fixos das vistas (nenhum texto de fora é desenhado)
const LETRAS = Object.freeze({
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
});

/** Todos os objetos num só conjunto de vértices e triângulos (com o dono de cada triângulo). */
function juntar(cena) {
  let V = 0, T = 0;
  for (const o of cena.objects) { V += o.vertPos.length; T += o.cantos.length / 3; }
  const P = new Float64Array(3 * V), N = new Float32Array(3 * V), I = new Uint32Array(3 * T), dono = new Uint8Array(T);
  let v0 = 0, t0 = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  cena.objects.forEach((o, j) => {
    for (let v = 0; v < o.vertPos.length; v++) {
      const q = 3 * o.vertPos[v], w = 3 * (v0 + v);
      for (let k = 0; k < 3; k++) {
        const x = o.pos[q + k];
        P[w + k] = x;
        N[w + k] = o.vertNor[3 * v + k];
        if (x < min[k]) min[k] = x;
        if (x > max[k]) max[k] = x;
      }
    }
    for (let t = 0; t < o.cantos.length / 3; t++) {
      for (let k = 0; k < 3; k++) I[3 * (t0 + t) + k] = v0 + o.cantos[3 * t + k];
      dono[t0 + t] = j;
    }
    v0 += o.vertPos.length;
    t0 += o.cantos.length / 3;
  });
  const centro = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
  const raio = Math.max(Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2, 1e-6);
  return { P, N, I, dono, V, T, centro, raio };
}

/** O material pronto para a conta da luz. */
function materialDaPrevia(o) {
  const m = o.material, base = m.cor, metal = m.metal, rug = Math.max(0.04, m.rugosidade);
  // o brilho das três luzes usa no mínimo 0,2: com a rugosidade de um espelho (vidro 0,05, cromo 0,06) ele vira um
  // ponto de um pixel, que na prévia parece sujeira; o reflexo do ambiente continua com a rugosidade de verdade
  const rugLuz = Math.max(0.2, rug), a = rugLuz * rugLuz;
  return {
    base, metal, rug,
    a2: a * a,
    k: ((rugLuz + 1) * (rugLuz + 1)) / 8,
    f0: base.map((c) => 0.04 + (c - 0.04) * metal),
    difusa: base.map((c) => (c * (1 - metal)) / Math.PI),
    ambiente: base.map((c) => c * (1 - metal)),
    emissao: m.emissao ? m.emissao.slice() : [0, 0, 0],
    alfa: m.opacidade,
    // como no GLB: só a peça aberta aparece dos dois lados; o vidro fechado mostra a face da frente, como nos visualizadores
    duplaFace: !!o.duplaFace,
  };
}

/** A cor (linear) de um ponto da superfície com normal n, vista de V, com as luzes da vista. */
function sombrear(nx, ny, nz, m, V, luzes, saida, o) {
  let nv = nx * V[0] + ny * V[1] + nz * V[2];
  if (nv < 0 && m.duplaFace) { nx = -nx; ny = -ny; nz = -nz; nv = -nv; }
  if (nv < 1e-3) nv = 1e-3;
  let r = m.emissao[0], g = m.emissao[1], b = m.emissao[2];
  // luz ambiente (céu em cima, chão embaixo)
  const t = 0.5 + 0.5 * ny;
  r += m.ambiente[0] * (CHAO[0] + (CEU[0] - CHAO[0]) * t);
  g += m.ambiente[1] * (CHAO[1] + (CEU[1] - CHAO[1]) * t);
  b += m.ambiente[2] * (CHAO[2] + (CEU[2] - CHAO[2]) * t);
  // o reflexo do ambiente (o que dá cara de metal), mais borrado quanto mais rugoso
  const ry = 2 * nv * ny - V[1];
  const s = Math.sqrt(Math.abs(ry)), fim = ry >= 0 ? ENV_CEU : ENV_CHAO, q = m.rug * m.rug;
  const fv = (1 - nv) ** 5;
  for (let c = 0; c < 3; c++) {
    const e = (ENV_HORIZONTE[c] + (fim[c] - ENV_HORIZONTE[c]) * s) * (1 - q) + ENV_MEDIO[c] * q;
    const f0 = m.f0[c], fr = f0 + (Math.max(1 - m.rug, f0) - f0) * fv;
    if (c === 0) r += fr * e; else if (c === 1) g += fr * e; else b += fr * e;
  }
  // as três luzes do estúdio (GGX, Smith e Schlick)
  for (const l of luzes) {
    const nl = nx * l.L[0] + ny * l.L[1] + nz * l.L[2];
    if (nl <= 0) continue;
    const nh = Math.max(0, nx * l.H[0] + ny * l.H[1] + nz * l.H[2]);
    const dd = nh * nh * (m.a2 - 1) + 1;
    const D = m.a2 / (Math.PI * dd * dd);
    const G = (nv / (nv * (1 - m.k) + m.k)) * (nl / (nl * (1 - m.k) + m.k));
    const brilho = (D * G) / (4 * nv * nl);
    const F0 = m.f0[0] + (1 - m.f0[0]) * l.fv, F1 = m.f0[1] + (1 - m.f0[1]) * l.fv, F2 = m.f0[2] + (1 - m.f0[2]) * l.fv;
    r += (m.difusa[0] * (1 - F0) + brilho * F0) * l.cor[0] * nl;
    g += (m.difusa[1] * (1 - F1) + brilho * F1) * l.cor[1] * nl;
    b += (m.difusa[2] * (1 - F2) + brilho * F2) * l.cor[2] * nl;
  }
  saida[o] = r; saida[o + 1] = g; saida[o + 2] = b;
}

/** Desenha uma vista (lado x lado pixels) no atlas, no canto (ox, oy). */
function desenharVista(d, mats, vista, lado, atlas, largura, ox, oy) {
  const S = AMOSTRAS, R = lado * S, RR = R * R;
  const V = vista.dir, f = [-V[0], -V[1], -V[2]];
  const dr = norm(cruz(f, vista.cima)), du = cruz(dr, f);
  // projeta: X, Y na vista; Q maior = mais perto (1/z na perspectiva, a profundidade negativa na ortográfica)
  const X = new Float64Array(d.V), Y = new Float64Array(d.V), Q = new Float64Array(d.V);
  const olho = vista.perspectiva ? soma([1, d.centro], [d.raio / Math.sin(Math.atan(TAN_FOV)), V]) : d.centro;
  for (let v = 0; v < d.V; v++) {
    const x = d.P[3 * v] - olho[0], y = d.P[3 * v + 1] - olho[1], z = d.P[3 * v + 2] - olho[2];
    const a = x * dr[0] + y * dr[1] + z * dr[2], b = x * du[0] + y * du[1] + z * du[2], p = x * f[0] + y * f[1] + z * f[2];
    if (vista.perspectiva) { X[v] = a / (p * TAN_FOV); Y[v] = b / (p * TAN_FOV); Q[v] = 1 / p; } else { X[v] = a; Y[v] = b; Q[v] = -p; }
  }
  let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
  for (let v = 0; v < d.V; v++) { if (X[v] < mx) mx = X[v]; if (X[v] > Mx) Mx = X[v]; if (Y[v] < my) my = Y[v]; if (Y[v] > My) My = Y[v]; }
  const escala = (OCUPA * R) / Math.max(Mx - mx, My - my, 1e-9), cx = (mx + Mx) / 2, cy = (my + My) / 2;
  const SX = new Float64Array(d.V), SY = new Float64Array(d.V);
  for (let v = 0; v < d.V; v++) { SX[v] = R / 2 + (X[v] - cx) * escala; SY[v] = R / 2 - (Y[v] - cy) * escala; }
  const persp = !!vista.perspectiva;

  // passa 1: as peças opacas no G-buffer (profundidade, normal e dono de cada amostra)
  const zb = new Float32Array(RR).fill(-Infinity), nb = new Float32Array(3 * RR), ob = new Int16Array(RR).fill(-1);
  const transparentes = [];
  for (let t = 0; t < d.T; t++) {
    const j = d.dono[t], m = mats[j];
    if (m.alfa < 1) { transparentes.push(t); continue; }
    cobrir(t, d, SX, SY, R, !m.duplaFace, (i, w0, w1, w2, a, b, c) => {
      const q = w0 * Q[a] + w1 * Q[b] + w2 * Q[c];
      if (q <= zb[i]) return;
      zb[i] = q;
      // na perspectiva a normal é interpolada com 1/z (correta na tela)
      const p0 = persp ? w0 * Q[a] : w0, p1 = persp ? w1 * Q[b] : w1, p2 = persp ? w2 * Q[c] : w2;
      nb[3 * i] = p0 * d.N[3 * a] + p1 * d.N[3 * b] + p2 * d.N[3 * c];
      nb[3 * i + 1] = p0 * d.N[3 * a + 1] + p1 * d.N[3 * b + 1] + p2 * d.N[3 * c + 1];
      nb[3 * i + 2] = p0 * d.N[3 * a + 2] + p1 * d.N[3 * b + 2] + p2 * d.N[3 * c + 2];
      ob[i] = j;
    });
  }

  // as luzes andam com a câmera: a principal em cima à esquerda, a de preencher à direita e a de contorno atrás
  const luzes = [
    [soma([-0.45, dr], [0.75, du], [0.5, V]), [2.5, 2.4, 2.25]],
    [soma([0.8, dr], [0.15, du], [0.55, V]), [0.5, 0.56, 0.68]],
    [soma([0.3, dr], [0.6, du], [-0.75, V]), [1.1, 1.1, 1.2]],
  ].map(([l, cor]) => { const L = norm(l), H = norm(soma([1, L], [1, V])); return { L, H, cor, fv: (1 - Math.max(0, ponto(V, H))) ** 5 }; });

  // passa 2: a cor de cada amostra (fundo em degradê ou a peça com a luz)
  const cor = new Float32Array(3 * RR);
  for (let y = 0; y < R; y++) {
    const t = y / (R - 1);
    const f0 = FUNDO_CIMA[0] + (FUNDO_BAIXO[0] - FUNDO_CIMA[0]) * t, f1 = FUNDO_CIMA[1] + (FUNDO_BAIXO[1] - FUNDO_CIMA[1]) * t;
    const f2 = FUNDO_CIMA[2] + (FUNDO_BAIXO[2] - FUNDO_CIMA[2]) * t;
    for (let x = 0; x < R; x++) {
      const i = y * R + x;
      if (ob[i] < 0) { cor[3 * i] = f0; cor[3 * i + 1] = f1; cor[3 * i + 2] = f2; continue; }
      const l = Math.hypot(nb[3 * i], nb[3 * i + 1], nb[3 * i + 2]) || 1;
      sombrear(nb[3 * i] / l, nb[3 * i + 1] / l, nb[3 * i + 2] / l, mats[ob[i]], V, luzes, cor, 3 * i);
    }
  }

  // passa 3: o contorno das peças (borda com o fundo, entre peças e onde a profundidade salta)
  const salto = d.raio * 0.04;
  const prof = (i) => (persp ? 1 / zb[i] : -zb[i]);
  const borda = new Uint8Array(RR);
  const difere = (i, k) => ob[i] !== ob[k] || (ob[i] >= 0 && Math.abs(prof(i) - prof(k)) > salto);
  for (let y = 0; y < R; y++) {
    for (let x = 0; x < R; x++) {
      const i = y * R + x;
      if (x + 1 < R && difere(i, i + 1)) { borda[i] = 1; borda[i + 1] = 1; }
      if (y + 1 < R && difere(i, i + R)) { borda[i] = 1; borda[i + R] = 1; }
    }
  }
  for (let i = 0; i < RR; i++) if (borda[i]) { cor[3 * i] *= 0.35; cor[3 * i + 1] *= 0.35; cor[3 * i + 2] *= 0.35; }

  // passa 4: as peças transparentes (vidro), de trás para a frente, por cima do que é opaco
  if (transparentes.length) {
    const fundo = (t) => Q[d.I[3 * t]] + Q[d.I[3 * t + 1]] + Q[d.I[3 * t + 2]];
    transparentes.sort((a, b) => fundo(a) - fundo(b));
    const tmp = new Float32Array(3);
    for (const t of transparentes) {
      const m = mats[d.dono[t]];
      // a peça fechada mostra só a face da frente (a de trás, com a normal para longe, saía branca de reflexo)
      cobrir(t, d, SX, SY, R, !m.duplaFace, (i, w0, w1, w2, a, b, c) => {
        if (w0 * Q[a] + w1 * Q[b] + w2 * Q[c] <= zb[i]) return;
        const p0 = persp ? w0 * Q[a] : w0, p1 = persp ? w1 * Q[b] : w1, p2 = persp ? w2 * Q[c] : w2;
        const nx = p0 * d.N[3 * a] + p1 * d.N[3 * b] + p2 * d.N[3 * c];
        const ny = p0 * d.N[3 * a + 1] + p1 * d.N[3 * b + 1] + p2 * d.N[3 * c + 1];
        const nz = p0 * d.N[3 * a + 2] + p1 * d.N[3 * b + 2] + p2 * d.N[3 * c + 2];
        const l = Math.hypot(nx, ny, nz) || 1;
        sombrear(nx / l, ny / l, nz / l, m, V, luzes, tmp, 0);
        // de lado o vidro reflete mais e esconde mais o que está atrás (Fresnel): a borda aparece
        const nv = Math.abs(nx * V[0] + ny * V[1] + nz * V[2]) / l;
        const alfa = m.alfa + (1 - m.alfa) * (0.04 + 0.96 * (1 - nv) ** 5);
        for (let k = 0; k < 3; k++) cor[3 * i + k] = cor[3 * i + k] * (1 - alfa) + tmp[k] * alfa;
      });
    }
  }

  // passa 5: o tom da tela e a média das amostras de cada pixel
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const i = 3 * ((y * S + sy) * R + x * S + sx);
          r += tela(cor[i]); g += tela(cor[i + 1]); b += tela(cor[i + 2]);
        }
      }
      const o = 4 * ((oy + y) * largura + ox + x), n = S * S;
      atlas[o] = Math.round((255 * r) / n); atlas[o + 1] = Math.round((255 * g) / n); atlas[o + 2] = Math.round((255 * b) / n); atlas[o + 3] = 255;
    }
  }
  escrever(atlas, largura, ox + 10, oy + 10, vista.nome);
}

/** Chama fn(i, w0, w1, w2, a, b, c) para cada amostra coberta pelo triângulo t (com as coordenadas baricêntricas). */
function cobrir(t, d, SX, SY, R, cortarCostas, fn) {
  const a = d.I[3 * t], b = d.I[3 * t + 1], c = d.I[3 * t + 2];
  const x0 = SX[a], y0 = SY[a], x1 = SX[b], y1 = SY[b], x2 = SX[c], y2 = SY[c];
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  // com o y da tela para baixo, a face que olha para a câmera tem área negativa
  if (!(Math.abs(area) > 1e-12) || (cortarCostas && area > 0)) return;
  const xi = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xf = Math.min(R - 1, Math.ceil(Math.max(x0, x1, x2)));
  const yi = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yf = Math.min(R - 1, Math.ceil(Math.max(y0, y1, y2)));
  const inv = 1 / area;
  for (let y = yi; y <= yf; y++) {
    const py = y + 0.5;
    for (let x = xi; x <= xf; x++) {
      const px = x + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv;
      if (w0 < -1e-9) continue;
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv;
      if (w1 < -1e-9) continue;
      const w2 = 1 - w0 - w1;
      if (w2 < -1e-9) continue;
      fn(y * R + x, w0, w1, w2, a, b, c);
    }
  }
}

/** O nome da vista em letras 5x7 (2x), num fundo claro para ler por cima do modelo. */
function escrever(atlas, largura, x0, y0, texto) {
  const e = 2, passo = 6 * e, w = texto.length * passo + 6, h = 7 * e + 8;
  for (let y = y0 - 4; y < y0 - 4 + h; y++) {
    for (let x = x0 - 4; x < x0 - 4 + w; x++) {
      const o = 4 * (y * largura + x);
      for (let k = 0; k < 3; k++) atlas[o + k] = Math.round(atlas[o + k] * 0.25 + 255 * 0.75);
    }
  }
  for (let n = 0; n < texto.length; n++) {
    const g = LETRAS[texto[n]];
    if (!g) continue;
    for (let ly = 0; ly < 7; ly++) {
      for (let lx = 0; lx < 5; lx++) {
        if (g[ly][lx] !== '1') continue;
        for (let dy = 0; dy < e; dy++) {
          for (let dx = 0; dx < e; dx++) {
            const o = 4 * ((y0 + ly * e + dy) * largura + x0 + n * passo + lx * e + dx);
            atlas[o] = 0x45; atlas[o + 1] = 0x50; atlas[o + 2] = 0x5e;
          }
        }
      }
    }
  }
}

/**
 * A prévia de uma cena de src/model3d.js (buildScene): um PNG de 2*lado x 2*lado com as quatro vistas.
 * @returns {{ png: Buffer, largura: number, altura: number, vistas: string[] }}
 */
function renderizarPrevia(cena, { lado = 512 } = {}) {
  const L = Math.max(64, Math.min(1024, Math.round(Number.isFinite(lado) ? lado : 512)));
  const W = 2 * L;
  const atlas = new Uint8ClampedArray(W * W * 4);
  const d = juntar(cena);
  const mats = cena.objects.map(materialDaPrevia);
  VISTAS.forEach((vista, k) => desenharVista(d, mats, vista, L, atlas, W, (k % 2) * L, Math.floor(k / 2) * L));
  // a linha entre as vistas
  for (let a = 0; a < W; a++) {
    for (const b of [L - 1, L]) {
      for (const o of [4 * (b * W + a), 4 * (a * W + b)]) { atlas[o] = 0xc8; atlas[o + 1] = 0xce; atlas[o + 2] = 0xd6; atlas[o + 3] = 255; }
    }
  }
  return { png: pngRgba(W, W, atlas), largura: W, altura: W, vistas: VISTAS.map((v) => v.nome) };
}

module.exports = { renderizarPrevia, VISTAS };
