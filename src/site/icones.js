// src/site/icones.js (v0.59.0) — os ícones do app (o site instalado no celular, o atalho do Termux:Widget e o app de
// Android): desenhados aqui, pixel a pixel, e gravados em PNG (src/png.js) — nada de imagem binária no repositório.
// A esfera do modo voz (ciano e violeta, com brilho e um anel), num fundo escuro de cantos redondos. "mascaravel":
// fundo inteiro e a esfera dentro da área segura (o Android recorta o ícone no formato do aparelho).
'use strict';

const { pngRgba } = require('../png');

const cache = new Map();

const misturar = (a, b, t) => a + (b - a) * t;
const limitar = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** RGBA de um ícone n x n. */
function desenhar(n, { mascaravel = false } = {}) {
  const px = new Uint8ClampedArray(n * n * 4);
  const c = n / 2;
  const R = n * (mascaravel ? 0.27 : 0.31);
  const canto = mascaravel ? 0 : n * 0.22;
  const AMOSTRAS = 4; // 4x4 por pixel nas bordas: sem serrilhado
  // o anel: uma elipse inclinada em volta da esfera
  const anelA = R * 1.42;
  const anelB = R * 0.42;
  const anelInc = -0.38;
  const cosI = Math.cos(anelInc);
  const sinI = Math.sin(anelInc);
  const larguraAnel = Math.max(1, n * 0.012);

  const dentroDoFundo = (x, y) => {
    if (!canto) return true;
    const dx = Math.max(canto - x, 0, x - (n - canto));
    const dy = Math.max(canto - y, 0, y - (n - canto));
    return dx * dx + dy * dy <= canto * canto;
  };
  /** A cor de um ponto do ícone (um ponto fora do fundo de cantos redondos é transparente). */
  function amostra(fx, fy) {
    if (!dentroDoFundo(fx, fy)) return null;
    // fundo: azul-noite com um leve degradê
    const t = fy / n;
    let cr = misturar(14, 30, t);
    let cg = misturar(18, 16, t);
    let cb = misturar(38, 64, t);
    const dx = fx - c;
    const dy = fy - c;
    const d = Math.hypot(dx, dy);
    // brilho em volta da esfera
    const brilho = d > R ? Math.exp(-(((d - R) / (n * 0.11)) ** 2)) * 0.55 : 0;
    cr = misturar(cr, 103, brilho);
    cg = misturar(cg, 232, brilho);
    cb = misturar(cb, 249, brilho);
    // o anel: a metade de cima passa atrás da esfera, a de baixo na frente (mesma força: sem emenda nas pontas)
    const ax = dx * cosI + dy * sinI;
    const ay = -dx * sinI + dy * cosI;
    const el = Math.abs(Math.hypot(ax / anelA, ay / anelB) - 1) * Math.min(anelA, anelB);
    const noAnel = limitar(1 - el / larguraAnel) * 0.8;
    const anel = (r0, g0, b0) => [misturar(r0, 226, noAnel), misturar(g0, 210, noAnel), misturar(b0, 255, noAnel)];
    if (noAnel > 0 && ay < 0) [cr, cg, cb] = anel(cr, cg, cb);
    if (d <= R) {
      // a esfera: luz de cima à esquerda, ciano no centro, violeta na borda
      const nz = Math.sqrt(Math.max(0, 1 - (d / R) ** 2));
      const luz = limitar((-dx * 0.45 - dy * 0.55) / R * 0.5 + nz * 0.75);
      const borda = limitar(d / R) ** 1.6;
      const k = 0.55 + luz * 0.6;
      const sr = misturar(103, 124, borda) * k;
      const sg = misturar(232, 58, borda) * k;
      const sb = misturar(249, 237, borda) * k;
      // reflexo
      const rx = fx - (c - R * 0.36);
      const ry = fy - (c - R * 0.4);
      const ref = Math.exp(-((rx * rx + ry * ry) / ((R * 0.22) ** 2))) * 0.85;
      cr = misturar(sr, 255, ref);
      cg = misturar(sg, 255, ref);
      cb = misturar(sb, 255, ref);
    }
    if (noAnel > 0 && ay >= 0) [cr, cg, cb] = anel(cr, cg, cb);
    return [cr, cg, cb];
  }
  /** Perto de uma borda (do fundo, da esfera ou do anel): só aí vale amostrar o pixel em 4 x 4. */
  function pertoDeBorda(fx, fy) {
    const dx = fx - c;
    const dy = fy - c;
    if (Math.abs(Math.hypot(dx, dy) - R) < 1.5) return true;
    const ax = dx * cosI + dy * sinI;
    const ay = -dx * sinI + dy * cosI;
    if (Math.abs(Math.hypot(ax / anelA, ay / anelB) - 1) * Math.min(anelA, anelB) < larguraAnel + 1.5) return true;
    return canto > 0 && (fx < canto + 1 || fx > n - canto - 1) && (fy < canto + 1 || fy > n - canto - 1);
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const passos = pertoDeBorda(x + 0.5, y + 0.5) ? AMOSTRAS : 1;
      let r = 0;
      let g = 0;
      let b = 0;
      let cheias = 0;
      for (let sy = 0; sy < passos; sy++) {
        for (let sx = 0; sx < passos; sx++) {
          const cor = amostra(x + (sx + 0.5) / passos, y + (sy + 0.5) / passos);
          if (!cor) continue;
          r += cor[0];
          g += cor[1];
          b += cor[2];
          cheias++;
        }
      }
      if (!cheias) continue;
      px[i] = r / cheias;
      px[i + 1] = g / cheias;
      px[i + 2] = b / cheias;
      px[i + 3] = (255 * cheias) / (passos * passos);
    }
  }
  return px;
}

/** O PNG do ícone (guardado depois da primeira vez). */
function icone(n, { mascaravel = false } = {}) {
  const chave = `${n}:${mascaravel}`;
  if (!cache.has(chave)) cache.set(chave, pngRgba(n, n, desenhar(n, { mascaravel })));
  return cache.get(chave);
}

module.exports = { icone, desenhar };
