// src/clarear.js (v0.67.0) — "deixar a foto clara": mede a foto antes e monta a receita do ImageMagick pelas medidas.
// O "melhorar" sem IA era uma receita fixa (-auto-level, um pouco de cor, -enhance e nitidez). Numa foto escura com uma
// lâmpada acesa, o -auto-level não fazia nada (a foto já tinha um ponto preto e um branco) e ela continuava escura.
// Agora uma passada do ImageMagick mede a foto: uma miniatura para a luz, a cor e as zonas, e um recorte do centro, no
// tamanho real, para o granulado. A receita sai das medidas, nesta ordem:
//   granulado  -selective-blur: alisa só o que difere menos que o granulado medido (borda e letra ficam). Vem antes
//              de clarear, e decide pelo granulado que vai APARECER depois de clarear.
//   luz        -level preto,branco,gama: numa foto apagada o branco desce até o ponto mais claro dela (0,1%), como
//              abrir o diafragma; um véu (névoa, foto desbotada) tira o preto e o branco; o gama leva o meio da foto
//              (a mediana) para perto de 42%, até o limite da intensidade. O que já está estourado não é cortado.
//   contraluz  quando há zonas escuras ao lado de zonas claras (o rosto contra a janela), uma cópia clareada entra
//              só onde a luz desfocada é escura: foto x (1 - m) + cópia x m.
//   cor        -modulate: devolve a saturação que o gama tira (simulado na miniatura).
//   nitidez    -unsharp do tamanho da foto, com o limiar acima do granulado; nada de nitidez numa foto que tinha
//              muito granulado (ele voltaria).
// Medido em cenas com a verdade conhecida (escura, contraluz, névoa e normal; docs/CLAREAR.md). Os operadores são os
// mesmos no ImageMagick 6 e no 7. No 7 (com HDRI) os valores não são cortados sozinhos, então toda conta de cor vem
// seguida de "-clamp", e as contas ficam só nos canais de cor ("-channel RGB").
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const C = '-clamp';
const MINI = 256; // a miniatura (256x256, a proporção não importa para a luz e a cor)
const RECORTE = 512; // o recorte do centro, no tamanho real, para o granulado
const BLOCO = 8; // o granulado é medido em blocos de 8x8; vale o dos blocos mais lisos (céu, parede, pele)

// leve: mexe pouco (uma foto que já está boa); normal: o padrão; forte: foto bem escura ou bem apagada
const INTENSIDADES = Object.freeze({
  leve: Object.freeze({ alvo: 0.38, gamaMax: 1.5, pretoMax: 0.3, contraluz: 0.25, cor: 1, nitidez: 0.5, ruido: 0.8 }),
  normal: Object.freeze({ alvo: 0.42, gamaMax: 2.2, pretoMax: 0.45, contraluz: 0.4, cor: 1.04, nitidez: 0.7, ruido: 1 }),
  forte: Object.freeze({ alvo: 0.46, gamaMax: 2.8, pretoMax: 0.5, contraluz: 0.55, cor: 1.1, nitidez: 0.9, ruido: 1.25 }),
});
const RUIDO_MINIMO = 2.2; // abaixo disso (na escala 0..255) o granulado não aparece: alisar só tiraria textura

const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
// números curtos nos argumentos ("2.13", não "2.1300000000000003")
const num = (v, casas = 2) => String(Number(v.toFixed(casas)));

/** Luma (Rec. 709, nos valores da foto) de 0 a 255. */
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Medidas da miniatura RGBA (4 bytes por pixel): o histograma da luz, a média, a mediana, os extremos (0,1% de cada
 * lado), quanto está escuro, claro ou estourado, a cor média e se há transparência. Os pixels quase transparentes não
 * contam. A miniatura fica junto (`mini`): a receita simula nela o que a curva faz com a cor.
 */
function medirMiniatura(buf) {
  const n = Math.floor((buf ? buf.length : 0) / 4);
  const hist = new Array(256).fill(0);
  let soma = 0;
  let somaCroma = 0;
  let contados = 0;
  let transparente = false;
  for (let i = 0; i < n; i++) {
    const r = buf[i * 4];
    const g = buf[i * 4 + 1];
    const b = buf[i * 4 + 2];
    const a = buf[i * 4 + 3];
    if (a < 255) transparente = true;
    if (a < 128) continue;
    const y = Math.min(255, Math.round(luma(r, g, b)));
    hist[y]++;
    soma += y;
    somaCroma += Math.max(r, g, b) - Math.min(r, g, b);
    contados++;
  }
  if (!contados) return null;
  const quantil = (q) => {
    const alvo = q * contados;
    let acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= alvo) return v / 255; }
    return 1;
  };
  const fracao = (de, ate) => { let s = 0; for (let v = de; v <= ate; v++) s += hist[v]; return s / contados; };
  return {
    hist,
    mini: buf,
    media: soma / contados / 255,
    mediana: quantil(0.5),
    p001: quantil(0.001),
    p999: quantil(0.999),
    escuros: fracao(0, 38), // abaixo de 15%
    claros: fracao(179, 255), // acima de 70%
    estourados: fracao(250, 255),
    croma: somaCroma / contados / 255,
    transparente,
  };
}

/**
 * O granulado (o desvio do ruído, na escala 0..255) do recorte RGB (3 bytes por pixel). Em cada bloco de 8x8, a luz
 * menos o plano que melhor passa por ela (o degradê do céu não conta como ruído); o desvio que sobra é o granulado do
 * bloco. Vale o percentil 25 dos blocos — os lisos (céu, parede, pele) —, porque borda e textura também sobram.
 * Mede também o granulado "manchado" que o JPEG deixa (o que só olha o pixel vizinho via um terço dele).
 */
function medirRuido(buf, w, h) {
  if (!buf || w < BLOCO || h < BLOCO || buf.length < w * h * 3) return 0;
  const y = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) y[i] = luma(buf[i * 3], buf[i * 3 + 1], buf[i * 3 + 2]);
  const c0 = (BLOCO - 1) / 2;
  let sxx = 0;
  for (let k = 0; k < BLOCO; k++) sxx += (k - c0) ** 2;
  sxx *= BLOCO;
  const desvios = [];
  for (let by = 0; by + BLOCO <= h; by += BLOCO) {
    for (let bx = 0; bx + BLOCO <= w; bx += BLOCO) {
      let soma = 0;
      let sx = 0;
      let sy = 0;
      for (let r = 0; r < BLOCO; r++) {
        for (let c = 0; c < BLOCO; c++) {
          const v = y[(by + r) * w + bx + c];
          soma += v;
          sx += (c - c0) * v;
          sy += (r - c0) * v;
        }
      }
      const a = soma / (BLOCO * BLOCO);
      const b = sx / sxx;
      const d = sy / sxx;
      let e = 0;
      for (let r = 0; r < BLOCO; r++) {
        for (let c = 0; c < BLOCO; c++) {
          const resto = y[(by + r) * w + bx + c] - (a + b * (c - c0) + d * (r - c0));
          e += resto * resto;
        }
      }
      desvios.push(Math.sqrt(e / (BLOCO * BLOCO - 3)));
    }
  }
  if (!desvios.length) return 0;
  desvios.sort((p, q) => p - q);
  return desvios[Math.floor((desvios.length - 1) * 0.25)];
}

/**
 * Quanto multiplicar a saturação para a foto manter a cor em relação à luz depois da curva (simulado na miniatura RGBA):
 * a razão (croma média / luz média) de antes dividida pela de depois. 1 sem miniatura ou numa foto sem cor.
 */
function fatorDeCor(mini, preto, branco, gama) {
  if (!mini || mini.length < 4) return 1;
  const tabela = new Float64Array(256);
  for (let v = 0; v < 256; v++) tabela[v] = curva(v / 255, preto, branco, gama) * 255;
  let croma = 0; let luz = 0; let croma2 = 0; let luz2 = 0;
  for (let i = 0; i + 3 < mini.length; i += 4) {
    if (mini[i + 3] < 128) continue;
    const r = mini[i]; const g = mini[i + 1]; const b = mini[i + 2];
    croma += Math.max(r, g, b) - Math.min(r, g, b);
    luz += luma(r, g, b);
    const r2 = tabela[r]; const g2 = tabela[g]; const b2 = tabela[b];
    croma2 += Math.max(r2, g2, b2) - Math.min(r2, g2, b2);
    luz2 += luma(r2, g2, b2);
  }
  if (croma < 1 || croma2 < 1 || luz < 1 || luz2 < 1) return 1;
  return (croma / luz) / (croma2 / luz2);
}

/**
 * As zonas da miniatura RGBA (256x256 em 8x8 células): a luz média de cada célula, a fração de células escuras
 * (< 20%) e claras (> 45%), e o histograma da luz dos pixels das células que não são escuras e das que são. Contraluz é
 * LUGAR: um rosto escuro contra uma janela clara (o histograma sozinho não separa isso de uma foto só contrastada).
 */
function zonas(mini) {
  const lado = Math.round(Math.sqrt((mini ? mini.length : 0) / 4));
  const N = 8;
  const histClaro = new Array(256).fill(0);
  const histEscuro = new Array(256).fill(0);
  if (!mini || lado < N) return { escuras: 0, claras: 0, histClaro, histEscuro };
  const passo = lado / N;
  const somas = new Float64Array(N * N);
  const contas = new Uint32Array(N * N);
  const celula = (i) => Math.min(N - 1, Math.floor(Math.floor(i / lado) / passo)) * N + Math.min(N - 1, Math.floor((i % lado) / passo));
  for (let i = 0; i < lado * lado; i++) {
    if (mini[i * 4 + 3] < 128) continue;
    const k = celula(i);
    somas[k] += luma(mini[i * 4], mini[i * 4 + 1], mini[i * 4 + 2]) / 255;
    contas[k]++;
  }
  const media = Array.from(somas, (s, k) => (contas[k] ? s / contas[k] : -1));
  const validas = media.filter((v) => v >= 0);
  if (!validas.length) return { escuras: 0, claras: 0, histClaro, histEscuro };
  for (let i = 0; i < lado * lado; i++) {
    if (mini[i * 4 + 3] < 128) continue;
    const y = Math.min(255, Math.round(luma(mini[i * 4], mini[i * 4 + 1], mini[i * 4 + 2])));
    if (media[celula(i)] < 0.2) histEscuro[y]++; else histClaro[y]++;
  }
  return {
    escuras: validas.filter((v) => v < 0.2).length / validas.length,
    claras: validas.filter((v) => v > 0.45).length / validas.length,
    histClaro,
    histEscuro,
  };
}

/** A mediana (0 a 1) de um histograma de 256 casas; `curva` (opcional) transforma cada casa antes. */
function medianaDe(hist, f = (v) => v) {
  const total = hist.reduce((a, b) => a + b, 0);
  if (!total) return 0;
  for (let v = 0, acc = 0; v < 256; v++) { acc += hist[v]; if (acc >= total / 2) return f(v / 255); }
  return f(1);
}

/** A curva do -level (preto, branco, gama) num valor de 0 a 1. */
const curva = (v, preto, branco, gama) => Math.pow(limitar((v - preto) / Math.max(1e-6, branco - preto), 0, 1), 1 / gama);

/**
 * O histograma depois da curva: a fração escura (< 25%) e a clara (> 60%), e a mediana só da parte escura (para o
 * contraluz saber quanto clarear ali).
 */
function preverLuz(hist, preto, branco, gama) {
  let total = 0;
  let escuros = 0;
  let claros = 0;
  const escuras = [];
  for (let v = 0; v < 256; v++) {
    const n = hist[v];
    if (!n) continue;
    const s = curva(v / 255, preto, branco, gama);
    total += n;
    if (s < 0.25) { escuros += n; escuras.push([s, n]); } else if (s > 0.6) claros += n;
  }
  let medianaEscura = 0;
  for (let i = 0, acc = 0; i < escuras.length; i++) { acc += escuras[i][1]; if (acc >= escuros / 2) { medianaEscura = escuras[i][0]; break; } }
  return total ? { escuros: escuros / total, claros: claros / total, medianaEscura } : { escuros: 0, claros: 0, medianaEscura: 0 };
}

/**
 * A receita (puro): os argumentos do ImageMagick entre a leitura da foto (já endireitada) e a gravação, e o que foi
 * feito, em palavras. `m`: as medidas (medirMiniatura + `ruido`, `w`, `h`). Sem medidas, a receita fixa de antes.
 * @returns {{ ops: string[], passos: string[], luz: { preto: number, branco: number, gama: number } }}
 */
function receita(m, { intensidade = 'normal', ampliar = 1 } = {}) {
  const I = INTENSIDADES[intensidade];
  if (!I) throw new Error(`intensidade: use ${Object.keys(INTENSIDADES).join(', ')}.`);
  const fator = Number(ampliar) > 1 ? Math.min(4, Math.round(Number(ampliar))) : 1;
  const ampliarOps = fator > 1 ? ['-filter', 'Lanczos', '-resize', `${fator * 100}%`] : [];
  if (!m) {
    return {
      ops: ['-auto-level', C, '-modulate', '100,108', C, '-enhance', ...ampliarOps, '-unsharp', '0x0.8+0.8+0.01', C],
      passos: ['luz, cor e nitidez (receita fixa)'],
      luz: { preto: 0, branco: 1, gama: 1 },
    };
  }
  // as contas de cor só nos canais de cor (a transparência de um PNG fica como está); o +channel volta ao padrão
  // antes do que muda o tamanho ou junta imagens
  const ops = ['-channel', 'RGB'];
  const passos = [];
  const w = Number(m.w) || 0;
  const h = Number(m.h) || 0;

  // 1. a luz. Quanto mais escura a foto (o ponto mais claro dela longe do branco), mais o branco desce até esse
  // ponto, como abrir o diafragma; numa foto de luz boa ele quase não mexe (o ponto mais claro de um retrato sem
  // brilho não precisa virar branco). O preto sobe até o ponto mais escuro só quando há um véu (névoa, vidro, foto
  // desbotada); o que já está estourado fica como está.
  const z = zonas(m.mini);
  const contraluz = !m.transparente && w >= 16 && h >= 16 && z.escuras >= 0.2 && z.claras >= 0.2;
  const topo = Math.min(1, (Number(m.p999) || 1) + 0.02);
  const base = Math.max(0, (Number(m.p001) || 0) - 0.03);
  // um véu aperta a foto pelos dois lados (o preto sobe e o branco desce): tirar o véu é esticar os dois
  const veu = limitar((base - 0.05) / 0.15, 0, 1);
  const apagada = Math.max(limitar((0.4 - m.mediana) / 0.2, 0, 1), limitar((0.75 - topo) / 0.25, 0, 1), veu);
  let branco = m.estourados >= 0.002 ? 1 : 1 - (1 - topo) * (0.35 + 0.65 * apagada);
  let preto = Math.min(I.pretoMax, base * limitar((base - 0.02) / 0.12, 0.25, 1));
  if (branco - preto < 0.3) { const meio0 = (branco + preto) / 2; preto = Math.max(0, meio0 - 0.15); branco = Math.min(1, preto + 0.3); }
  // o gama leva o meio da foto (a mediana, depois do preto e do branco) para perto do alvo; no contraluz, o meio da
  // parte bem iluminada (a parte escura clareia sozinha, no passo 3)
  const mediana = contraluz ? medianaDe(z.histClaro) : m.mediana;
  const meio = limitar((mediana - preto) / (branco - preto), 0.01, 1);
  let gama = 1;
  if (meio < I.alvo - 0.05) gama = limitar(Math.log(meio) / Math.log(I.alvo), 1, I.gamaMax);
  else if (meio > 0.78) gama = limitar(Math.log(meio) / Math.log(0.66), 0.75, 1);
  gama = Number(gama.toFixed(2));
  preto = Number(preto.toFixed(3));
  branco = Number(branco.toFixed(3));
  const mexeNaLuz = preto > 0.004 || branco < 0.996 || gama !== 1;
  // no contraluz, quanto a parte escura ainda precisa clarear depois da curva
  const medianaEscura = contraluz ? medianaDe(z.histEscuro, (v) => curva(v, preto, branco, gama)) : 0;
  const alvoEscuro = I.contraluz >= 0.4 ? 0.34 : 0.28;
  const gamaLocal = contraluz ? Number(limitar(Math.log(Math.max(0.03, medianaEscura)) / Math.log(alvoEscuro), 1, 2.4).toFixed(2)) : 1;

  // 2. o granulado, ANTES da luz. Decide pelo granulado que vai aparecer depois de clarear (a inclinação da curva no
  // meio da foto), e alisa mais quando ele vai crescer.
  const ruido = Number(m.ruido) || 0;
  const v = limitar((m.mediana - preto) / (branco - preto), 0.02, 1);
  const inclinacao = (g, x) => (1 / g) * Math.pow(limitar(x, 0.02, 1), 1 / g - 1);
  const ganho = Math.max(1, inclinacao(gama, v) / (branco - preto) * (gamaLocal > 1.05 ? inclinacao(gamaLocal, medianaEscura) : 1));
  const visivel = ruido * ganho;
  const forteRuido = visivel >= 5;
  if (visivel >= RUIDO_MINIMO) {
    const limiar = limitar(((3.5 * ruido * Math.sqrt(ganho) * I.ruido) / 255) * 100, 1, 10);
    ops.push('-selective-blur', forteRuido ? `3x1.5+${num(limiar, 1)}%` : `2x1+${num(limiar, 1)}%`, C);
    passos.push('menos granulado');
  }
  if (mexeNaLuz) {
    ops.push('-level', `${num(preto * 100, 1)}%,${num(branco * 100, 1)}%,${num(gama)}`, C);
    const de = Math.round(m.mediana * 100);
    const para = Math.round(curva(m.mediana, preto, branco, gama) * 100);
    if (veu >= 0.5) passos.push('sem o véu (névoa ou foto desbotada): o preto e o branco de volta');
    else if (para >= de + 4) passos.push(`clareada (o meio da foto foi de ${de}% para uns ${para}%)`);
    else if (para <= de - 4) passos.push(`menos estourada (o meio da foto foi de ${de}% para uns ${para}%)`);
    if (veu < 0.5 && (preto > 0.004 || (branco < 0.996 && para < de + 4))) passos.push('mais contraste');
  }

  // 3. contraluz: uma cópia clareada (gama) entra só onde a luz da foto, desfocada, é escura: o rosto contra a
  // janela clareia e a janela fica. A mistura é foto x (1 - m) + cópia x m, só com Multiply e Plus, que fazem a
  // mesma conta no ImageMagick 6 e no 7 (a máscara como terceira imagem do -composite não é garantida igual nos dois).
  if (contraluz && gamaLocal > 1.05) {
    const forca = Math.min(100, Math.round(I.contraluz * 100 * limitar(z.escuras / 0.3, 0.6, 1)) + 40);
    ops.push('+channel',
      // [1] a máscara m: 1 onde a luz desfocada é escura (abaixo de 20%), 0 onde é clara (acima de 55%)
      '(', '-clone', '0', '-colorspace', 'Gray', '-resize', '10%', '-blur', '0x2', '-resize', `${w}x${h}!`, '-negate',
      '-level', '45%,80%', C, '+level', `0%,${forca}%`, C, '-colorspace', 'sRGB', ')',
      // [2] 1 - m
      '(', '-clone', '1', '-negate', ')',
      // [3] a cópia clareada x m; [4] a foto x (1 - m)
      '(', '-clone', '0', '-level', `0%,100%,${num(gamaLocal)}`, C, '-clone', '1', '-compose', 'Multiply', '-composite', C, ')',
      '(', '-clone', '0', '-clone', '2', '-compose', 'Multiply', '-composite', C, ')',
      '-delete', '0-2', '-compose', 'Plus', '-composite', '-compose', 'Over', C, '-channel', 'RGB');
    passos.push('contraluz: a parte escura clareou mais que a clara');
  }

  // 4. a cor: o gama tira saturação (aproxima as cores do cinza); ela volta na mesma medida, e um pouco mais pela
  // intensidade. Simulado na miniatura. O preto e o branco não entram na conta: tirar um véu devolve a cor que ele
  // tinha tirado.
  const sat = Math.round(limitar((100 * I.cor * fatorDeCor(m.mini, preto, branco, gama)) / fatorDeCor(m.mini, preto, branco, 1), 90, 140));
  if (Math.abs(sat - 100) >= 2) { ops.push('-modulate', `100,${sat}`, C); passos.push(sat > 100 ? 'cor de volta' : 'cor no ponto'); }

  // 5. ampliar e 6. nitidez: do tamanho final, com o limiar acima do granulado; numa foto que tinha muito granulado,
  // a nitidez traria ele de volta
  if (fator > 1) { ops.push('+channel', ...ampliarOps, C, '-channel', 'RGB'); passos.push(`ampliada ${fator}x`); }
  if (!forteRuido) {
    const lado = Math.max(w, h) * fator;
    const sigma = limitar(lado / 2400, 0.6, 1.6);
    const limiarNitidez = limitar(0.015 + (2 * ruido) / 255, 0.015, 0.06);
    ops.push('-unsharp', `0x${num(sigma)}+${num(I.nitidez)}+${num(limiarNitidez, 3)}`, C);
    passos.push('nitidez');
  }
  ops.push('+channel');
  return { ops, passos, luz: { preto, branco, gama } };
}

/**
 * Mede a foto numa passada do ImageMagick: o tamanho (já endireitada), a miniatura e o recorte do centro. Os dois
 * arquivos crus vão para uma pasta temporária nossa e saem dela no fim.
 * @returns {Promise<object>} as medidas para a receita: medirMiniatura + `ruido`, `w`, `h`
 */
async function medir(magick, arquivo, { rodar = require('./imagem').rodar } = {}) {
  const { CODER } = require('./imagem');
  const coder = CODER[path.extname(arquivo).toLowerCase()];
  if (!coder) throw new Error('use .png, .jpg, .webp ou .gif');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-clarear-'));
  try {
    const tamanho = path.join(pasta, 'tamanho.txt');
    const recorte = path.join(pasta, 'recorte.rgb');
    const mini = path.join(pasta, 'mini.rgba');
    await rodar(magick, [`${coder}:${arquivo}`, '-delete', '1--1', '-auto-orient', '-depth', '8',
      '-format', '%w %h', '-write', `info:${tamanho}`,
      '(', '+clone', '-alpha', 'off', '-gravity', 'center', '-crop', `${RECORTE}x${RECORTE}+0+0`, '+repage', '-write', `rgb:${recorte}`, '+delete', ')',
      '-resize', `${MINI}x${MINI}!`, `rgba:${mini}`]);
    const [w, h] = fs.readFileSync(tamanho, 'utf8').trim().split(/\s+/).map(Number);
    if (!(w > 0 && h > 0)) throw new Error('não consegui ler o tamanho da foto.');
    const medidas = medirMiniatura(fs.readFileSync(mini));
    if (!medidas) throw new Error('a foto está toda transparente.');
    const rw = Math.min(RECORTE, w);
    const rh = Math.min(RECORTE, h);
    return { ...medidas, w, h, ruido: medirRuido(fs.readFileSync(recorte), rw, rh) };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

/** O resumo das medidas para a pessoa: "luz 18% → 44%, granulado 6,1 → 2,0". */
function resumo(antes, depois) {
  const pct = (v) => `${Math.round(v * 100)}%`;
  const g = (v) => v.toFixed(1).replace('.', ',');
  const partes = [`luz média ${pct(antes.media)} → ${pct(depois.media)}`];
  if (antes.ruido >= RUIDO_MINIMO || depois.ruido >= RUIDO_MINIMO) partes.push(`granulado ${g(antes.ruido)} → ${g(depois.ruido)}`);
  return partes.join(', ');
}

module.exports = { INTENSIDADES, RUIDO_MINIMO, MINI, RECORTE, medirMiniatura, medirRuido, zonas, medianaDe, preverLuz, fatorDeCor, curva, receita, medir, resumo };
