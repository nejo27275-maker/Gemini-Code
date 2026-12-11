// src/model3dPrevia.js (v0.94.0) — a prévia de um modelo 3D num PNG, desenhada aqui (sem GPU, sem navegador e sem
// dependências): quatro vistas (perspectiva, frente, lado e cima), luz de estúdio com o mesmo material do arquivo
// (cor, metal, rugosidade, emissão e opacidade), o contorno de cada peça e o nome de cada vista. A pessoa vê o modelo
// no chat do site e a IA confere o próprio trabalho (peça solta, proporção estranha) antes de dizer que terminou.
// É uma prévia: sem reflexos de verdade; o visualizador de glTF mostra o modelo com mais luz. v0.95.0: 9 amostras por
// pixel em linhas e colunas diferentes (bordas mais lisas), a sombra macia no chão (na perspectiva e de cima) e nas peças
// que olham para cima (o chão do próprio modelo, o tampo de uma mesa), e o nome de cada vista sempre dentro dela.
'use strict';
const { pngRgba } = require('./png');

const AMOSTRAS = 3; // amostras por lado de cada pixel (antisserrilhado com 9 amostras)
// onde fica cada amostra dentro do pixel: as 9 em linhas e colunas diferentes ("n torres", como nas placas de vídeo), e
// não numa grade 3x3, que tinha só 3 alturas: uma borda quase deitada ou quase em pé ganha 9 degraus de cobertura
const noPixelX = (x, y) => x + ((y % AMOSTRAS) + 0.5) / AMOSTRAS, noPixelY = (x, y) => y + ((x % AMOSTRAS) + 0.5) / AMOSTRAS;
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

// v0.95.0: a luz da sombra no chão (de onde ela vem: alta, da esquerda e de trás) e o quanto a sombra escurece o chão;
// a sombra de um ponto a uma altura h cai h * DESVIO para o outro lado
const LUZ_DA_SOMBRA = norm([-0.35, 1, -0.3]);
const DESVIO_X = LUZ_DA_SOMBRA[0] / LUZ_DA_SOMBRA[1], DESVIO_Z = LUZ_DA_SOMBRA[2] / LUZ_DA_SOMBRA[1];
const FORCA_DA_SOMBRA = 0.6;
// o mapa de sombra das peças (visto da LUZ_DA_SOMBRA): o lado dele, quantos pontos procuram o que tampa a luz e quantos
// medem a sombra, espalhados num disco (a espiral de Vogel), em 9 giros: cada pixel de um quadro 3x3 usa um giro, e a
// média 3x3 junta os 9 (216 pontos: sem ruído e sem degraus na borda macia)
const LADO_DO_MAPA = 512, PONTOS_DA_BUSCA = 16, PONTOS_DO_FILTRO = 24, GIROS = AMOSTRAS * AMOSTRAS;
const disco = (n) => Object.freeze(Array.from({ length: GIROS }, (_, g) => {
  const pontos = new Float64Array(2 * n);
  for (let k = 0; k < n; k++) {
    const r = Math.sqrt((k + 0.5) / n), a = k * 2.399963229728653 + (2 * Math.PI * g) / GIROS;
    pontos[2 * k] = r * Math.cos(a); pontos[2 * k + 1] = r * Math.sin(a);
  }
  return pontos;
}));
const DISCO_DA_BUSCA = disco(PONTOS_DA_BUSCA), DISCO_DO_FILTRO = disco(PONTOS_DO_FILTRO);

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
  return { P, N, I, dono, V, T, centro, raio, min, max };
}

/**
 * v0.95.0: a sombra no chão (o plano no ponto mais baixo do modelo), de uma luz alta vinda da esquerda e de trás
 * (LUZ_DA_SOMBRA): cada triângulo projetado no chão ao longo dela, mais forte o que está perto do chão e mais fraco o
 * que é transparente, numa grade sobre o chão, borrada duas vezes (o contato e a penumbra). Devolve a força (0 a 1)
 * da sombra num ponto (x, z) do chão.
 */
function sombraNoChao(d, mats) {
  const G = 192;
  const largo = Math.max(d.max[0] - d.min[0], d.max[2] - d.min[2], 1e-6);
  const alto = Math.max(d.max[1] - d.min[1], 1e-6);
  const margem = 0.35 * Math.max(largo, alto);
  const tam = largo + 2 * margem + alto * Math.max(Math.abs(DESVIO_X), Math.abs(DESVIO_Z));
  const x0 = (d.min[0] + d.max[0]) / 2 - tam / 2, z0 = (d.min[2] + d.max[2]) / 2 - tam / 2, cel = tam / G;
  const pe = new Float32Array(G * G);
  for (let t = 0; t < d.T; t++) {
    const a = d.I[3 * t], b = d.I[3 * t + 1], c = d.I[3 * t + 2];
    const h = Math.min(d.P[3 * a + 1], d.P[3 * b + 1], d.P[3 * c + 1]) - d.min[1];
    const forca = mats[d.dono[t]].alfa * (0.35 + 0.65 * Math.exp(-h / (0.5 * alto)));
    if (forca < 0.02) continue;
    // o ponto do chão onde cai a sombra de cada vértice (ao longo da luz)
    const gx = (v) => (d.P[3 * v] - (d.P[3 * v + 1] - d.min[1]) * DESVIO_X - x0) / cel;
    const gz = (v) => (d.P[3 * v + 2] - (d.P[3 * v + 1] - d.min[1]) * DESVIO_Z - z0) / cel;
    const ax = gx(a), az = gz(a), bx = gx(b), bz = gz(b), cx = gx(c), cz = gz(c);
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (!(Math.abs(area) > 1e-12)) continue;
    const inv = 1 / area;
    const xi = Math.max(0, Math.floor(Math.min(ax, bx, cx))), xf = Math.min(G - 1, Math.ceil(Math.max(ax, bx, cx)));
    const zi = Math.max(0, Math.floor(Math.min(az, bz, cz))), zf = Math.min(G - 1, Math.ceil(Math.max(az, bz, cz)));
    for (let z = zi; z <= zf; z++) {
      const pz = z + 0.5;
      for (let x = xi; x <= xf; x++) {
        const px = x + 0.5;
        const w0 = ((bx - px) * (cz - pz) - (cx - px) * (bz - pz)) * inv, w1 = ((cx - px) * (az - pz) - (ax - px) * (cz - pz)) * inv;
        if (w0 < -1e-9 || w1 < -1e-9 || 1 - w0 - w1 < -1e-9) continue;
        if (forca > pe[z * G + x]) pe[z * G + x] = forca;
      }
    }
  }
  // borrar: três passadas de média em linha e em coluna (quase uma gaussiana), com dois raios
  const borrar = (fonte, r) => {
    let a = fonte.slice(), b = new Float32Array(G * G);
    for (let passada = 0; passada < 3; passada++) {
      for (const [passo, linha] of [[1, G], [G, 1]]) {
        for (let k = 0; k < G; k++) {
          const base = k * linha;
          let somaJ = 0;
          for (let j = -r; j <= r; j++) somaJ += j >= 0 && j < G ? a[base + j * passo] : 0;
          for (let j = 0; j < G; j++) {
            b[base + j * passo] = somaJ / (2 * r + 1);
            const sai = j - r, entra = j + r + 1;
            if (sai >= 0) somaJ -= a[base + sai * passo];
            if (entra < G) somaJ += a[base + entra * passo];
          }
        }
        [a, b] = [b, a];
      }
    }
    return a;
  };
  const perto = borrar(pe, 2), longe = borrar(pe, 8);
  const mapa = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) mapa[i] = Math.min(1, 0.65 * perto[i] + 0.5 * longe[i]);
  return (x, z) => {
    const u = (x - x0) / cel - 0.5, v = (z - z0) / cel - 0.5;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= G - 1 || j >= G - 1) return 0;
    const fu = u - i, fv = v - j, o = j * G + i;
    return (mapa[o] * (1 - fu) + mapa[o + 1] * fu) * (1 - fv) + (mapa[o + G] * (1 - fu) + mapa[o + G + 1] * fu) * fv;
  };
}

/**
 * v0.95.0: a sombra nas peças que olham para cima (o chão que vem no modelo, o tampo de uma mesa, um degrau). Um mapa de
 * profundidade visto da LUZ_DA_SOMBRA guarda, em cada ponto, o que está mais perto da luz e de quem é (as peças opacas
 * num mapa, as transparentes noutro, que tampam só a parte delas). Uma peça nunca faz sombra em si mesma: sem as
 * manchas de um mapa de sombra ("acne") e sem escurecer o lado de baixo de uma esfera, que as luzes do estúdio iluminam.
 * A borda é macia como a do chão: estreita perto do contato e mais larga quanto mais alto está o que faz a sombra (a
 * busca acha essa altura e o filtro mede a sombra num disco desse tamanho), e mais fraca quanto mais alto, como no chão.
 * Devolve a força (0 a 1) da sombra num ponto (x, y, z) de uma peça (dono) com normal n, ou 0.
 */
function mapaDaLuz(d, mats) {
  const M = LADO_DO_MAPA, L = LUZ_DA_SOMBRA;
  const ex = norm(cruz([0, 0, 1], L)), ey = cruz(L, ex);
  const U = new Float64Array(d.V), W = new Float64Array(d.V), Z = new Float64Array(d.V);
  let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
  for (let v = 0; v < d.V; v++) {
    const x = d.P[3 * v], y = d.P[3 * v + 1], z = d.P[3 * v + 2];
    U[v] = x * ex[0] + y * ex[1] + z * ex[2]; W[v] = x * ey[0] + y * ey[1] + z * ey[2]; Z[v] = x * L[0] + y * L[1] + z * L[2];
    if (U[v] < u0) u0 = U[v]; if (U[v] > u1) u1 = U[v]; if (W[v] < w0) w0 = W[v]; if (W[v] > w1) w1 = W[v];
  }
  const tam = 1.02 * Math.max(u1 - u0, w1 - w0, 1e-9), cel = tam / M;
  const bu = (u0 + u1) / 2 - tam / 2, bw = (w0 + w1) / 2 - tam / 2;
  for (let v = 0; v < d.V; v++) { U[v] = (U[v] - bu) / cel; W[v] = (W[v] - bw) / cel; }
  // em cada ponto: a peça mais perto da luz (prof, dono) e onde ela termina descendo pela luz (saida: a face dela mais
  // perto do chão); a distância até a sombra é contada da saída, e a caixa apoiada faz a sombra forte no contato
  const novo = () => ({
    prof: new Float32Array(M * M).fill(-Infinity), saida: new Float32Array(M * M).fill(Infinity),
    dono: new Int16Array(M * M).fill(-1), alfa: new Float32Array(M * M),
  });
  const opaco = novo(), vidro = novo();
  let temVidro = false;
  const mapaDo = (t) => {
    const alfa = mats[d.dono[t]].alfa;
    return alfa >= 0.02 ? (alfa < 1 ? vidro : opaco) : null;
  };
  for (let t = 0; t < d.T; t++) {
    const j = d.dono[t], alvo = mapaDo(t);
    if (!alvo) continue;
    if (alvo === vidro) temVidro = true;
    cobrir(t, d, U, W, M, false, (i, p0, p1, p2, a, b, c) => {
      const z = p0 * Z[a] + p1 * Z[b] + p2 * Z[c];
      if (z > alvo.prof[i]) { alvo.prof[i] = z; alvo.dono[i] = j; alvo.alfa[i] = mats[j].alfa; }
    });
  }
  for (let t = 0; t < d.T; t++) {
    const j = d.dono[t], alvo = mapaDo(t);
    if (!alvo) continue;
    cobrir(t, d, U, W, M, false, (i, p0, p1, p2, a, b, c) => {
      if (alvo.dono[i] !== j) return;
      const z = p0 * Z[a] + p1 * Z[b] + p2 * Z[c];
      if (z < alvo.saida[i]) alvo.saida[i] = z;
    });
  }
  const alto = Math.max(d.max[1] - d.min[1], 1e-6);
  const raioBusca = (0.12 * d.raio) / cel, raioMinimo = (0.01 * d.raio) / cel;
  // o atalho: em quadros de 16x16 pontos, o mais perto da luz que há em volta (até onde a busca alcança); um ponto mais
  // perto da luz que isso não tem nada por cima e sai sem procurar (quase todo o chão longe das peças)
  const Q = 16, NQ = M / Q, alcance = Math.ceil((raioBusca + 1) / Q);
  const topo = new Float32Array(NQ * NQ).fill(-Infinity);
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const k = j * M + i, q = Math.floor(j / Q) * NQ + Math.floor(i / Q);
      const z = Math.max(opaco.prof[k], vidro.prof[k]);
      if (z > topo[q]) topo[q] = z;
    }
  }
  const perto = new Float32Array(NQ * NQ).fill(-Infinity);
  for (let qj = 0; qj < NQ; qj++) {
    for (let qi = 0; qi < NQ; qi++) {
      let z = -Infinity;
      for (let j = Math.max(0, qj - alcance); j <= Math.min(NQ - 1, qj + alcance); j++) {
        for (let i = Math.max(0, qi - alcance); i <= Math.min(NQ - 1, qi + alcance); i++) if (topo[j * NQ + i] > z) z = topo[j * NQ + i];
      }
      perto[qj * NQ + qi] = z;
    }
  }
  const opP = opaco.prof, opS = opaco.saida, opD = opaco.dono, viP = vidro.prof, viS = vidro.saida, viD = vidro.dono, viA = vidro.alfa;
  return (x, y, z, nx, ny, nz, dono, giro) => {
    const u = (x * ex[0] + y * ex[1] + z * ex[2] - bu) / cel - 0.5, w = (x * ey[0] + y * ey[1] + z * ey[2] - bw) / cel - 0.5;
    const zp = x * L[0] + y * L[1] + z * L[2];
    // a folga cresce com a inclinação da peça em relação à luz (um ponto do mapa cobre um pedaço inclinado)
    const c = nx * L[0] + ny * L[1] + nz * L[2], tg = c > 0.2 ? Math.sqrt(1 - c * c) / c : 4.9;
    const z0 = zp + cel * (1.5 + 1.5 * Math.min(4, tg));
    const qi = Math.floor(u / Q), qj = Math.floor(w / Q);
    if (qi >= 0 && qj >= 0 && qi < NQ && qj < NQ && !(perto[qj * NQ + qi] > z0)) return 0;
    // 1) a busca: a que distância (ao longo da luz, da face de baixo do que tampa a luz) está a sombra em volta
    const busca = DISCO_DA_BUSCA[giro];
    let soma = 0, achou = 0;
    for (let k = 0; k < PONTOS_DA_BUSCA; k++) {
      const i = Math.round(u + raioBusca * busca[2 * k]), j = Math.round(w + raioBusca * busca[2 * k + 1]);
      if (i < 0 || j < 0 || i >= M || j >= M) continue;
      const o = j * M + i;
      if (opD[o] >= 0 && opD[o] !== dono && opP[o] > z0) { soma += Math.max(0, opS[o] - zp); achou++; } else if (temVidro && viD[o] >= 0 && viD[o] !== dono && viP[o] > z0) { soma += Math.max(0, viS[o] - zp); achou++; }
    }
    if (!achou) return 0;
    const dist = soma / achou;
    // 2) o filtro: a parte do disco (do tamanho da borda) em que a luz está tampada (o vidro tampa só a parte dele)
    const r = Math.min(raioBusca, raioMinimo + (0.12 * dist) / cel), filtro = DISCO_DO_FILTRO[giro];
    let tampado = 0;
    for (let k = 0; k < PONTOS_DO_FILTRO; k++) {
      const i = Math.round(u + r * filtro[2 * k]), j = Math.round(w + r * filtro[2 * k + 1]);
      if (i < 0 || j < 0 || i >= M || j >= M) continue;
      const o = j * M + i;
      if (opD[o] >= 0 && opD[o] !== dono && opP[o] > z0) tampado += 1;
      else if (temVidro && viD[o] >= 0 && viD[o] !== dono && viP[o] > z0) tampado += viA[o];
    }
    return (tampado / PONTOS_DO_FILTRO) * (0.35 + 0.65 * Math.exp(-(dist * L[1]) / (0.5 * alto)));
  };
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
function desenharVista(d, mats, vista, lado, atlas, largura, ox, oy, sombra, sombraNaPeca) {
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
    }, true);
  }

  // as luzes andam com a câmera: a principal em cima à esquerda, a de preencher à direita e a de contorno atrás
  const luzes = [
    [soma([-0.45, dr], [0.75, du], [0.5, V]), [2.5, 2.4, 2.25]],
    [soma([0.8, dr], [0.15, du], [0.55, V]), [0.5, 0.56, 0.68]],
    [soma([0.3, dr], [0.6, du], [-0.75, V]), [1.1, 1.1, 1.2]],
  ].map(([l, cor]) => { const L = norm(l), H = norm(soma([1, L], [1, V])); return { L, H, cor, fv: (1 - Math.max(0, ponto(V, H))) ** 5 }; });

  // o chão (y no ponto mais baixo do modelo) só aparece quando a vista olha para baixo (perspectiva e cima): o raio de
  // cada amostra de fundo vai até ele e pega a sombra ali (de frente e de lado, o chão fica de perfil e não aparece)
  const olhaOChao = f[1] < -0.05 && sombra;
  const noChao = (x, y) => {
    const X0 = (noPixelX(x, y) - R / 2) / escala + cx, Y0 = -(noPixelY(x, y) - R / 2) / escala + cy;
    let o0, o1, o2, r0, r1, r2;
    if (persp) {
      o0 = olho[0]; o1 = olho[1]; o2 = olho[2];
      r0 = f[0] + TAN_FOV * (X0 * dr[0] + Y0 * du[0]); r1 = f[1] + TAN_FOV * (X0 * dr[1] + Y0 * du[1]); r2 = f[2] + TAN_FOV * (X0 * dr[2] + Y0 * du[2]);
    } else {
      o0 = olho[0] + X0 * dr[0] + Y0 * du[0]; o1 = olho[1] + X0 * dr[1] + Y0 * du[1]; o2 = olho[2] + X0 * dr[2] + Y0 * du[2];
      r0 = f[0]; r1 = f[1]; r2 = f[2];
    }
    if (r1 >= -1e-6) return 0;
    const t = (d.min[1] - o1) / r1;
    return t > 0 ? sombra(o0 + t * r0, o2 + t * r2) : 0;
  };

  // o ponto da peça em cada amostra (para a sombra nas peças): a profundidade guardada leva de volta ao espaço
  const pontoDaAmostra = (x, y, i, saida) => {
    const X0 = (noPixelX(x, y) - R / 2) / escala + cx, Y0 = -(noPixelY(x, y) - R / 2) / escala + cy;
    for (let k = 0; k < 3; k++) {
      saida[k] = persp
        ? olho[k] + (f[k] + TAN_FOV * (X0 * dr[k] + Y0 * du[k])) / zb[i]
        : olho[k] + X0 * dr[k] + Y0 * du[k] - zb[i] * f[k];
    }
  };
  const onde = [0, 0, 0];

  // passa 2: a cor de cada amostra (fundo em degradê, com a sombra no chão, ou a peça com a luz); a amostra de uma peça
  // que olha para cima guarda o quanto pega a sombra que vem de cima (de lado, quase nada)
  const cor = new Float32Array(3 * RR);
  const peso = sombraNaPeca ? new Float32Array(RR) : null;
  for (let y = 0; y < R; y++) {
    const t = y / (R - 1);
    const f0 = FUNDO_CIMA[0] + (FUNDO_BAIXO[0] - FUNDO_CIMA[0]) * t, f1 = FUNDO_CIMA[1] + (FUNDO_BAIXO[1] - FUNDO_CIMA[1]) * t;
    const f2 = FUNDO_CIMA[2] + (FUNDO_BAIXO[2] - FUNDO_CIMA[2]) * t;
    for (let x = 0; x < R; x++) {
      const i = y * R + x;
      if (ob[i] < 0) {
        const e = olhaOChao ? 1 - FORCA_DA_SOMBRA * noChao(x, y) : 1;
        cor[3 * i] = f0 * e; cor[3 * i + 1] = f1 * e; cor[3 * i + 2] = f2 * e;
        continue;
      }
      const l = Math.hypot(nb[3 * i], nb[3 * i + 1], nb[3 * i + 2]) || 1;
      const nx = nb[3 * i] / l, ny = nb[3 * i + 1] / l, nz = nb[3 * i + 2] / l, m = mats[ob[i]];
      sombrear(nx, ny, nz, m, V, luzes, cor, 3 * i);
      if (peso && ny > 0.3) { const q = Math.min(1, (ny - 0.3) / 0.4); peso[i] = q * q * (3 - 2 * q); }
    }
  }
  if (peso) sombrearPecas(mats, sombraNaPeca, lado, S, R, peso, nb, ob, cor, pontoDaAmostra, onde);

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
  // com 3x3 amostras a linha tem 2/3 de pixel: um pouco mais escura, para dar o mesmo traço de antes
  for (let i = 0; i < RR; i++) if (borda[i]) { cor[3 * i] *= 0.22; cor[3 * i + 1] *= 0.22; cor[3 * i + 2] *= 0.22; }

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
      }, true);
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
  escrever(atlas, largura, ox, oy, lado, vista.nome);
}

/**
 * v0.95.0: a sombra que cai nas peças que olham para cima. Uma conta por pixel (no ponto da primeira amostra que pega a
 * sombra), com o giro do disco pela posição do pixel num quadro 3x3; a média 3x3 entre os pixels da mesma peça junta os
 * 9 giros. A amostra de outra peça no mesmo pixel (a borda entre duas) faz a conta dela. A emissão (uma luz) não escurece.
 */
function sombrearPecas(mats, sombraNaPeca, lado, S, R, peso, nb, ob, cor, pontoDaAmostra, onde) {
  const conta = (x, y, i, giro) => {
    pontoDaAmostra(x, y, i, onde);
    const l = Math.hypot(nb[3 * i], nb[3 * i + 1], nb[3 * i + 2]) || 1;
    return sombraNaPeca(onde[0], onde[1], onde[2], nb[3 * i] / l, nb[3 * i + 1] / l, nb[3 * i + 2] / l, ob[i], giro);
  };
  const escurecer = (i, s) => {
    const em = mats[ob[i]].emissao, k = 1 - FORCA_DA_SOMBRA * s * peso[i];
    for (let c = 0; c < 3; c++) cor[3 * i + c] = em[c] + (cor[3 * i + c] - em[c]) * k;
  };
  const sp = new Float32Array(lado * lado), dp = new Int16Array(lado * lado).fill(-1);
  for (let py = 0; py < lado; py++) {
    for (let px = 0; px < lado; px++) {
      for (let k = 0; k < S * S; k++) {
        const x = px * S + (k % S), y = py * S + Math.floor(k / S), i = y * R + x;
        if (!(peso[i] > 0)) continue;
        sp[py * lado + px] = conta(x, y, i, (py % S) * S + (px % S));
        dp[py * lado + px] = ob[i];
        break;
      }
    }
  }
  for (let py = 0; py < lado; py++) {
    for (let px = 0; px < lado; px++) {
      const p = py * lado + px, dono = dp[p];
      if (dono < 0) continue;
      let soma = 0, n = 0;
      for (let vy = Math.max(0, py - 1); vy <= Math.min(lado - 1, py + 1); vy++) {
        for (let vx = Math.max(0, px - 1); vx <= Math.min(lado - 1, px + 1); vx++) if (dp[vy * lado + vx] === dono) { soma += sp[vy * lado + vx]; n++; }
      }
      const s = soma / n;
      for (let k = 0; k < S * S; k++) {
        const x = px * S + (k % S), y = py * S + Math.floor(k / S), i = y * R + x;
        if (!(peso[i] > 0)) continue;
        const si = ob[i] === dono ? s : conta(x, y, i, k);
        if (si > 0) escurecer(i, si);
      }
    }
  }
}

/**
 * Chama fn(i, w0, w1, w2, a, b, c) para cada amostra coberta pelo triângulo t (com as coordenadas baricêntricas). Com
 * torres, cada amostra fica no seu lugar dentro do pixel (noPixelX/noPixelY); sem, no centro da célula.
 */
function cobrir(t, d, SX, SY, R, cortarCostas, fn, torres) {
  const a = d.I[3 * t], b = d.I[3 * t + 1], c = d.I[3 * t + 2];
  const x0 = SX[a], y0 = SY[a], x1 = SX[b], y1 = SY[b], x2 = SX[c], y2 = SY[c];
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  // com o y da tela para baixo, a face que olha para a câmera tem área negativa
  if (!(Math.abs(area) > 1e-12) || (cortarCostas && area > 0)) return;
  const xi = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xf = Math.min(R - 1, Math.ceil(Math.max(x0, x1, x2)));
  const yi = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yf = Math.min(R - 1, Math.ceil(Math.max(y0, y1, y2)));
  const inv = 1 / area;
  for (let y = yi; y <= yf; y++) {
    for (let x = xi; x <= xf; x++) {
      const px = torres ? noPixelX(x, y) : x + 0.5, py = torres ? noPixelY(x, y) : y + 0.5;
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

/**
 * O nome da vista em letras 5x7 (2x; 1x numa vista pequena), num fundo claro para ler por cima do modelo, no canto
 * da vista (ox, oy, lado). v0.95.0: nada passa da vista (numa prévia pequena, "PERSPECTIVA" invadia a vista do lado).
 */
function escrever(atlas, largura, ox, oy, lado, texto) {
  const e = lado >= 256 ? 2 : 1, margem = 5 * e, passo = 6 * e;
  const x0 = ox + margem, y0 = oy + margem, w = texto.length * passo + 3 * e, h = 7 * e + 4 * e;
  const dentro = (x, y) => x >= ox && x < ox + lado && y >= oy && y < oy + lado;
  for (let y = y0 - 2 * e; y < y0 - 2 * e + h; y++) {
    for (let x = x0 - 2 * e; x < x0 - 2 * e + w; x++) {
      if (!dentro(x, y)) continue;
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
            const x = x0 + n * passo + lx * e + dx, y = y0 + ly * e + dy;
            if (!dentro(x, y)) continue;
            const o = 4 * (y * largura + x);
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
  const sombra = sombraNoChao(d, mats), sombraNaPeca = mapaDaLuz(d, mats);
  VISTAS.forEach((vista, k) => desenharVista(d, mats, vista, L, atlas, W, (k % 2) * L, Math.floor(k / 2) * L, sombra, sombraNaPeca));
  // a linha entre as vistas
  for (let a = 0; a < W; a++) {
    for (const b of [L - 1, L]) {
      for (const o of [4 * (b * W + a), 4 * (a * W + b)]) { atlas[o] = 0xc8; atlas[o + 1] = 0xce; atlas[o + 2] = 0xd6; atlas[o + 3] = 255; }
    }
  }
  return { png: pngRgba(W, W, atlas), largura: W, altura: W, vistas: VISTAS.map((v) => v.nome) };
}

module.exports = { renderizarPrevia, VISTAS };
