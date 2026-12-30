// src/site/icones.js (v0.59.0) — os ícones do app (o site instalado no celular, o atalho do Termux:Widget e o app de
// Android): desenhados aqui, pixel a pixel, e gravados em PNG (src/png.js) — nada de imagem binária no repositório.
// A esfera da marca (a mesma das páginas: a .esfera de sistema.css, com o anel), num fundo escuro de cantos redondos; o azul
// é a cor principal e não há roxo (v0.115.0). "mascaravel":
// fundo inteiro e a esfera dentro da área segura (o Android recorta o ícone no formato do aparelho).
'use strict';

const { pngRgba } = require('../png');

const cache = new Map();

const misturar = (a, b, t) => a + (b - a) * t;
const limitar = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const entre = (a, b, t) => [misturar(a[0], b[0], t), misturar(a[1], b[1], t), misturar(a[2], b[2], t)];

// o fundo de todos: azul-noite, mais claro embaixo (`t`: a altura, de 0 a 1)
const FUNDO = Object.freeze([[11, 21, 48], [16, 44, 104]]);
const fundoEm = (t) => entre(FUNDO[0], FUNDO[1], t);
// as cores da .esfera de sistema.css, da luz para a sombra
const ESFERA = Object.freeze([[0.05, [234, 249, 255]], [0.2, [143, 227, 251]], [0.46, [59, 166, 238]], [0.74, [31, 95, 214]], [1, [26, 63, 156]]]);
function corDaEsfera(p) {
  const i = ESFERA.findIndex(([ate]) => p < ate);
  if (i === 0) return ESFERA[0][1];
  if (i < 0) return ESFERA[ESFERA.length - 1][1];
  return entre(ESFERA[i - 1][1], ESFERA[i][1], (p - ESFERA[i - 1][0]) / (ESFERA[i][0] - ESFERA[i - 1][0]));
}

/** RGBA de um ícone n x n. */
function desenhar(n, { mascaravel = false } = {}) {
  const px = new Uint8ClampedArray(n * n * 4);
  const c = n / 2;
  const R = n * (mascaravel ? 0.207 : 0.31); // (no adaptável, o anel inteiro dentro do círculo que o Android recorta: 66 de 108)
  const canto = mascaravel ? 0 : n * 0.22;
  const AMOSTRAS = 4; // 4x4 por pixel nas bordas: sem serrilhado
  // o anel: uma elipse inclinada em volta da esfera
  const anelA = R * 1.42;
  const anelB = R * 0.42;
  const anelInc = -0.38;
  const cosI = Math.cos(anelInc);
  const sinI = Math.sin(anelInc);
  const meiaLargura = Math.max(0.55, n * 0.009);
  /** A distância de um ponto até a linha do anel (a mesma largura na ponta e no meio). */
  const ateOAnel = (ax, ay) => {
    const q = Math.hypot(ax / anelA, ay / anelB);
    return q < 0.01 ? n : Math.abs(q - 1) * q / Math.hypot(ax / (anelA * anelA), ay / (anelB * anelB));
  };

  const dentroDoFundo = (x, y) => {
    if (!canto) return true;
    const dx = Math.max(canto - x, 0, x - (n - canto));
    const dy = Math.max(canto - y, 0, y - (n - canto));
    return dx * dx + dy * dy <= canto * canto;
  };
  /** A cor de um ponto do ícone (um ponto fora do fundo de cantos redondos é transparente). */
  function amostra(fx, fy) {
    if (!dentroDoFundo(fx, fy)) return null;
    const dx = fx - c;
    const dy = fy - c;
    const d = Math.hypot(dx, dy);
    // brilho em volta da esfera
    const brilho = d > R ? Math.exp(-(((d - R) / (n * 0.12)) ** 2)) * 0.6 : 0;
    let [cr, cg, cb] = entre(fundoEm(fy / n), [56, 150, 248], brilho);
    // o anel: a metade de cima passa atrás da esfera, a de baixo na frente (mesma força: sem emenda nas pontas)
    const ax = dx * cosI + dy * sinI;
    const ay = -dx * sinI + dy * cosI;
    const noAnel = limitar(meiaLargura - ateOAnel(ax, ay) + 0.5) * 0.85;
    const anel = (r0, g0, b0) => entre([r0, g0, b0], [199, 236, 255], noAnel);
    if (noAnel > 0 && ay < 0) [cr, cg, cb] = anel(cr, cg, cb);
    if (d <= R) {
      // a luz vem de cima, à esquerda: o degradê redondo da página (o centro em 34% 28%, até o canto mais longe)
      [cr, cg, cb] = corDaEsfera(Math.hypot(dx + R * 0.32, dy + R * 0.44) / (R * 1.953));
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
    if (ateOAnel(ax, ay) < meiaLargura + 1.5) return true;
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

// ---------------------------------------------------------------------------
// v0.63.0: os ícones dos outros atalhos (o xadrez, a Bíblia e as automações). O mesmo fundo azul-noite, com um
// símbolo feito de formas simples. Cada forma é uma distância com sinal (negativa dentro), então a borda sai lisa
// com uma conta por pixel, sem amostrar o pixel 16 vezes.
// ---------------------------------------------------------------------------
function sdCaixa(x, y, cx, cy, hw, hh, r = 0) {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const sdCirculo = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
function sdSegmento(x, y, ax, ay, bx, by, largura) {
  const pax = x - ax;
  const pay = y - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = limitar((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h) - largura / 2;
}
/** Um trapézio em pé (centrado em x = 0): meia largura w0 em y0 e w1 em y1. */
function sdTrapezio(x, y, y0, y1, w0, w1) {
  const t = limitar((y - y0) / (y1 - y0));
  const k = Math.hypot(1, (w1 - w0) / (y1 - y0)); // a inclinação do lado
  return Math.max((Math.abs(x) - (w0 + (w1 - w0) * t)) / k, y0 - y, y - y1);
}

/** Um losango centrado na origem, com meias diagonais `a` (deitada) e `b` (em pé): a distância até o lado mais perto. */
function sdLosango(x, y, a, b) {
  return (Math.abs(x) / a + Math.abs(y) / b - 1) * (a * b) / Math.hypot(a, b);
}

const BRANCO = [248, 250, 252];
const CIANO = [103, 232, 249];
const AZUL = [30, 64, 175];
const NOITE = [12, 16, 34];
const OURO = [251, 191, 36];

// o peão: cabeça, gola, corpo e base
const sdPeao = (u, v) => Math.min(sdCirculo(u, v, 0, -0.43, 0.2), sdCaixa(u, v, 0, -0.18, 0.21, 0.055, 0.04),
  sdTrapezio(u, v, -0.16, 0.42, 0.12, 0.3), sdCaixa(u, v, 0, 0.53, 0.42, 0.1, 0.06));
const sdCruz = (u, v) => Math.min(sdCaixa(u, v, -0.04, -0.08, 0.085, 0.5, 0.03), sdCaixa(u, v, -0.04, -0.27, 0.33, 0.085, 0.03));

/** As camadas de cada símbolo, pintadas em ordem: a forma (em unidades de -1 a 1) e a cor (fixa ou por ponto). */
const SIMBOLOS = Object.freeze({
  // um tabuleiro 4 x 4 com um peão na frente
  xadrez: [
    { forma: (u, v) => sdCaixa(u, v, 0, 0, 0.95, 0.95, 0.14), cor: (u, v) => ((Math.floor((u + 0.95) / 0.475) + Math.floor((v + 0.95) / 0.475)) % 2 ? AZUL : [56, 189, 248]) },
    { forma: (u, v) => sdPeao(u, v) - 0.075, cor: NOITE },
    { forma: sdPeao, cor: BRANCO },
  ],
  // um livro (as páginas aparecendo) com a cruz dourada
  biblia: [
    { forma: (u, v) => sdCaixa(u, v, 0.1, 0.08, 0.64, 0.86, 0.1), cor: [254, 243, 199] },
    { forma: (u, v) => sdCaixa(u, v, -0.04, -0.04, 0.66, 0.88, 0.12), cor: (u, v) => entre([59, 130, 246], [29, 78, 216], (v + 1) / 2) },
    { forma: (u, v) => sdCaixa(u, v, -0.6, -0.04, 0.035, 0.8, 0.02), cor: [147, 197, 253] },
    { forma: sdCruz, cor: OURO },
  ],
  // três nós ligados: o gatilho em cima, o "sim" (verde) e o "não" (vermelho) embaixo
  automacoes: [
    { forma: (u, v) => Math.min(sdSegmento(u, v, 0, -0.5, -0.53, 0.5, 0.14), sdSegmento(u, v, 0, -0.5, 0.53, 0.5, 0.14)), cor: [148, 163, 184] },
    { forma: (u, v) => sdCaixa(u, v, 0, -0.55, 0.42, 0.3, 0.11), cor: CIANO },
    { forma: (u, v) => sdCaixa(u, v, -0.53, 0.55, 0.42, 0.3, 0.11), cor: [74, 222, 128] },
    { forma: (u, v) => sdCaixa(u, v, 0.53, 0.55, 0.42, 0.3, 0.11), cor: [248, 113, 113] },
    // o "play" no gatilho: um triângulo deitado (o trapézio com os eixos trocados), a ponta para a direita
    { forma: (u, v) => sdTrapezio(v + 0.55, u, -0.13, 0.17, 0.16, 0), cor: NOITE },
  ],
  // v0.66.0: o modo treino — um cronômetro com o mostrador verde de campo, os quatro traços e o ponteiro
  treino: [
    { forma: (u, v) => Math.min(sdCaixa(u, v, 0, -0.8, 0.17, 0.1, 0.04), sdCaixa(u, v, 0, -0.68, 0.07, 0.08, 0.02)), cor: BRANCO },
    { forma: (u, v) => sdSegmento(u, v, 0.5, -0.5, 0.64, -0.64, 0.14), cor: BRANCO },
    { forma: (u, v) => sdCirculo(u, v, 0, 0.1, 0.76), cor: BRANCO },
    { forma: (u, v) => sdCirculo(u, v, 0, 0.1, 0.62), cor: (u, v) => entre([34, 197, 94], [21, 128, 61], (v + 1) / 2) },
    {
      forma: (u, v) => Math.min(sdSegmento(u, v, 0, -0.44, 0, -0.32, 0.07), sdSegmento(u, v, 0, 0.52, 0, 0.64, 0.07),
        sdSegmento(u, v, -0.54, 0.1, -0.42, 0.1, 0.07), sdSegmento(u, v, 0.42, 0.1, 0.54, 0.1, 0.07)),
      cor: [220, 252, 231],
    },
    { forma: (u, v) => Math.min(sdSegmento(u, v, 0, 0.1, 0.27, -0.2, 0.11), sdCirculo(u, v, 0, 0.1, 0.09)), cor: BRANCO },
  ],
  // v0.67.0: o estúdio de música — duas colcheias ligadas, brancas, num disco do ciano ao azul
  musica: [
    { forma: (u, v) => sdCirculo(u, v, 0, 0, 0.96), cor: (u, v) => entre([14, 165, 233], [29, 78, 216], (v + 1) / 2) },
    {
      forma: (u, v) => Math.min(
        sdSegmento(u, v, -0.24, -0.5, 0.5, -0.66, 0.12), // a barra que liga
        sdSegmento(u, v, -0.24, -0.5, -0.24, 0.4, 0.065), sdSegmento(u, v, 0.5, -0.66, 0.5, 0.24, 0.065), // as hastes
        sdCirculo(u, v, -0.4, 0.44, 0.2), sdCirculo(u, v, 0.34, 0.28, 0.2)), // as cabeças
      cor: BRANCO,
    },
  ],
  // v0.69.0: "Meu dia" — a folha do calendário (o topo azul com as duas argolas) e o visto verde
  dia: [
    { forma: (u, v) => sdCaixa(u, v, 0, 0.1, 0.8, 0.76, 0.14), cor: BRANCO },
    { forma: (u, v) => Math.max(sdCaixa(u, v, 0, 0.1, 0.8, 0.76, 0.14), v + 0.28), cor: [37, 99, 235] },
    { forma: (u, v) => Math.min(sdCaixa(u, v, -0.4, -0.7, 0.075, 0.17, 0.06), sdCaixa(u, v, 0.4, -0.7, 0.075, 0.17, 0.06)), cor: [226, 232, 240] },
    { forma: (u, v) => Math.min(sdSegmento(u, v, -0.36, 0.26, -0.1, 0.5, 0.16), sdSegmento(u, v, -0.1, 0.5, 0.38, -0.02, 0.16)), cor: [22, 163, 74] },
  ],
  // v0.115.0: a Gemini Câmera — o corpo branco com o visor em cima, a lente nas cores da marca e o brilho nela
  camera: [
    { forma: (u, v) => Math.min(sdTrapezio(u, v, -0.76, -0.42, 0.26, 0.42) - 0.03, sdCaixa(u, v, 0, 0.1, 0.94, 0.64, 0.2)), cor: BRANCO },
    { forma: (u, v) => sdCirculo(u, v, 0, 0.1, 0.46), cor: [26, 63, 156] },
    { forma: (u, v) => sdCirculo(u, v, 0, 0.1, 0.34), cor: (u, v) => entre([143, 227, 251], [31, 95, 214], (u + v + 0.6) / 1.3) },
    { forma: (u, v) => sdCirculo(u, v, -0.12, -0.03, 0.08), cor: BRANCO },
    { forma: (u, v) => sdCirculo(u, v, 0.7, -0.28, 0.07), cor: [59, 166, 238] },
  ],
  // v0.87.0: o modo de estudo — o capelo de formatura (a copa, o tampo em losango e a borla dourada) num disco verde
  estudo: [
    { forma: (u, v) => sdCirculo(u, v, 0, 0, 0.96), cor: (u, v) => entre([16, 185, 129], [4, 120, 87], (v + 1) / 2) },
    { forma: (u, v) => sdTrapezio(u, v, -0.12, 0.4, 0.46, 0.4) - 0.04, cor: [30, 41, 59] },
    { forma: (u, v) => sdLosango(u, v + 0.2, 0.92, 0.4), cor: NOITE },
    {
      forma: (u, v) => Math.min(sdSegmento(u, v, 0, -0.2, 0.62, 0.02, 0.07), sdSegmento(u, v, 0.62, 0.02, 0.62, 0.4, 0.07),
        sdTrapezio(u - 0.62, v, 0.34, 0.64, 0.05, 0.13), sdCirculo(u, v, 0, -0.2, 0.08)),
      cor: OURO,
    },
  ],
  // v0.99.0: o bichinho — o Tuim de frente: o topete, o corpo verde, a barriga clara, os olhos com brilho, as
  // bochechas e o bico laranja
  bichinho: [
    { forma: (u, v) => Math.min(sdSegmento(u, v, -0.04, -0.7, -0.16, -0.98, 0.16), sdSegmento(u, v, 0.06, -0.7, 0.24, -0.94, 0.16)), cor: [21, 128, 61] },
    { forma: (u, v) => sdCirculo(u, v, 0, 0.08, 0.86), cor: (u, v) => entre([74, 222, 128], [22, 163, 74], (v + 1) / 2) },
    { forma: (u, v) => Math.max(sdCirculo(u, v, 0, 0.5, 0.5), sdCirculo(u, v, 0, 0.08, 0.86)), cor: [220, 252, 231] },
    { forma: (u, v) => Math.min(sdCirculo(u, v, -0.54, 0.14, 0.11), sdCirculo(u, v, 0.54, 0.14, 0.11)), cor: [251, 113, 133] },
    { forma: (u, v) => Math.min(sdCirculo(u, v, -0.3, -0.12, 0.15), sdCirculo(u, v, 0.3, -0.12, 0.15)), cor: NOITE },
    { forma: (u, v) => Math.min(sdCirculo(u, v, -0.25, -0.18, 0.055), sdCirculo(u, v, 0.35, -0.18, 0.055)), cor: BRANCO },
    { forma: (u, v) => sdTrapezio(u, v, 0.02, 0.28, 0.18, 0) - 0.02, cor: [245, 158, 11] },
  ],
});

/** RGBA de um ícone de símbolo n x n. */
function desenharSimbolo(tipo, n, { mascaravel = false } = {}) {
  const camadas = SIMBOLOS[tipo];
  if (!camadas) throw new Error(`ícone desconhecido: ${tipo}`);
  const px = new Uint8ClampedArray(n * n * 4);
  const c = n / 2;
  // o símbolo vai de -1 a 1 em unidades de H pixels; no adaptável, dentro da área que nenhum formato corta
  const H = n * (mascaravel ? 0.22 : 0.3);
  const canto = mascaravel ? 0 : n * 0.22;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const fx = x + 0.5;
      const fy = y + 0.5;
      const fundo = mascaravel ? 1 : limitar(0.5 - sdCaixa(fx, fy, c, c, c, c, canto));
      if (fundo <= 0) continue;
      let cor = fundoEm(fy / n);
      const u = (fx - c) / H;
      const v = (fy - c) / H;
      for (const k of camadas) {
        const a = limitar(0.5 - k.forma(u, v) * H);
        if (a <= 0) continue;
        const cc = typeof k.cor === 'function' ? k.cor(u, v) : k.cor;
        cor = entre(cor, cc, a);
      }
      const i = (y * n + x) * 4;
      px[i] = cor[0];
      px[i + 1] = cor[1];
      px[i + 2] = cor[2];
      px[i + 3] = 255 * fundo;
    }
  }
  return px;
}

/** Os pixels (RGBA) do ícone de um atalho. */
const pixelsDe = (tipo, n) => (tipo === 'esfera' ? desenhar(n) : desenharSimbolo(tipo, n));

/** O PNG do ícone de um atalho: 'esfera' (o de sempre), 'xadrez', 'biblia', 'automacoes', 'treino' (v0.66.0), 'musica' (v0.67.0), 'dia' (v0.69.0), 'estudo' (v0.87.0), 'bichinho' (v0.99.0) ou 'camera' (v0.115.0). */
function iconeDe(tipo, n, { mascaravel = false } = {}) {
  if (tipo === 'esfera') return icone(n, { mascaravel });
  const chave = `${tipo}:${n}:${mascaravel}`;
  if (!cache.has(chave)) cache.set(chave, pngRgba(n, n, desenharSimbolo(tipo, n, { mascaravel })));
  return cache.get(chave);
}

/**
 * v0.107.0: o ícone de um atalho do Windows (.ico): os tamanhos pequenos em bitmap, que toda parte do Windows lê, e o de 256
 * em PNG.
 */
function icoDe(tipo) {
  const bitmap = (n) => {
    const px = pixelsDe(tipo, n);
    const mascara = Math.ceil(n / 32) * 4 * n; // a máscara antiga, toda zero: quem manda é a transparência dos pixels
    const b = Buffer.alloc(40 + n * n * 4 + mascara);
    b.writeUInt32LE(40, 0); b.writeInt32LE(n, 4); b.writeInt32LE(n * 2, 8); b.writeUInt16LE(1, 12); b.writeUInt16LE(32, 14); b.writeUInt32LE(n * n * 4 + mascara, 20);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const de = (y * n + x) * 4;
        b.set([px[de + 2], px[de + 1], px[de], px[de + 3]], 40 + ((n - 1 - y) * n + x) * 4); // de baixo para cima, em BGRA
      }
    }
    return b;
  };
  const imagens = [16, 24, 32, 48, 256].map((n) => ({ n, dados: n === 256 ? iconeDe(tipo, n) : bitmap(n) }));
  const cab = Buffer.alloc(6 + 16 * imagens.length);
  cab.writeUInt16LE(1, 2); cab.writeUInt16LE(imagens.length, 4);
  let onde = cab.length;
  imagens.forEach(({ n, dados }, i) => {
    const e = 6 + 16 * i;
    cab[e] = n % 256; cab[e + 1] = n % 256; // 0 quer dizer 256
    cab.writeUInt16LE(1, e + 4); cab.writeUInt16LE(32, e + 6); cab.writeUInt32LE(dados.length, e + 8); cab.writeUInt32LE(onde, e + 12);
    onde += dados.length;
  });
  return Buffer.concat([cab, ...imagens.map((x) => x.dados)]);
}

/** v0.107.0: o ícone de um aplicativo do Mac (.icns): um PNG de cada tamanho, com o código que o macOS dá a ele. */
function icnsDe(tipo) {
  const partes = [['icp4', 16], ['ic11', 32], ['icp5', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512]].map(([codigo, n]) => {
    const png = iconeDe(tipo, n);
    const cab = Buffer.alloc(8);
    cab.write(codigo, 0, 'latin1'); cab.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([cab, png]);
  });
  const corpo = Buffer.concat(partes);
  const cab = Buffer.alloc(8);
  cab.write('icns', 0, 'latin1'); cab.writeUInt32BE(corpo.length + 8, 4);
  return Buffer.concat([cab, corpo]);
}

module.exports = { icone, desenhar, iconeDe, icoDe, icnsDe, desenharSimbolo, SIMBOLOS, FUNDO, ESFERA };
