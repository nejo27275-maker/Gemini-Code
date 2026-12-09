// src/model3d.js — modelos 3D por peças: GLB 2.0, OBJ+MTL e STL, sem dependências e sem rodar código gerado.
// v0.94.0, um modelo mais bonito e mais certo:
// - mais detalhe ("detalhe": baixo, medio, alto, ultra) e "lados" em cylinder/cone/lathe (prisma, pirâmide, sextavado);
// - normais certas: os vértices repetidos são soldados e cada aresta vira quina pelo ângulo entre as faces ("suavizar",
//   padrão 60°, como o "auto smooth" dos editores). Antes a borda de um cilindro saía "inchada" (a tampa e o lado
//   dividiam o vértice) e a malha escrita à mão saía sem normais próprias;
// - faces viradas para fora: as faces vizinhas concordam (a malha da IA também) e um objeto fechado tem volume positivo;
// - materiais PBR por objeto (metal, rugosidade, emissão, opacidade) e predefinições (ouro, vidro, madeira...). A cor
//   #RRGGBB que a pessoa escreve é sRGB (como ela vê); o glTF e o MTL guardam a cor linear, então ela é convertida
//   (antes a cor ia crua e o modelo abria desbotado nos visualizadores);
// - formas novas: capsule, rounded_box, lathe (perfil girado) e extrude (contorno com espessura);
// - "montar" só calcula (os bytes de cada arquivo e da prévia em PNG, src/model3dPrevia.js) e pode rodar num worker
//   (src/model3dTrabalho.js); "createModel" calcula e grava, sempre arquivo novo (flag 'wx').
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FORMATS = new Set(['glb', 'obj', 'stl']);
const SHAPES = new Set(['cube', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'mesh', 'capsule', 'rounded_box', 'lathe', 'extrude']);
const MAX_OBJECTS = 80;
const MAX_TRIANGLES = 200000; // a cena toda (v0.94.0: era 40.000)
const MAX_VERTICES = 150000; // os vértices que vão para o arquivo, com as quinas separadas
const MAX_MALHA_VERTICES = 20000; // a malha escrita à mão (forma "mesh")
const MAX_MALHA_FACES = 40000;
const MAX_PERFIL = 200; // pontos do perfil do "lathe"
const MAX_CONTORNO = 500; // pontos do contorno do "extrude"
const SUAVIZAR_PADRAO = 60; // graus: abaixo disso entre duas faces a superfície fica lisa; acima, quina

const tabela = (o) => Object.freeze(Object.assign(Object.create(null), o));
const proprio = (t, chave) => typeof chave === 'string' && Object.prototype.hasOwnProperty.call(t, chave);
/** Texto de fora: só string, ou número finito como texto; qualquer outra coisa (um objeto, uma lista) vira ''. */
const comoTexto = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
/** Número de fora: number, ou texto não vazio pelo Number; o resto é NaN (um objeto nunca chega ao Number()). */
const numeroDe = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const semAcento = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const chaveDe = (v) => semAcento(comoTexto(v).slice(0, 80)).trim().toLowerCase().replace(/[\s-]+/g, '_');
const vazio = (v) => v === undefined || v === null || v === '';

const clampNum = (v, label, min = -10000, max = 10000) => {
  const n = numeroDe(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(label + ' fora do limite permitido.');
  return n;
};
const opcional = (v, padrao, label, min, max) => (vazio(v) ? padrao : clampNum(v, label, min, max));
function vec(v, fallback, label, positive = false) {
  const a = v == null ? fallback : v;
  if (!Array.isArray(a) || a.length !== 3) throw new Error(label + ' precisa ter [x,y,z].');
  return a.map((n, i) => clampNum(n, label + '[' + i + ']', positive ? 0.001 : -10000, positive ? 1000 : 10000));
}

const COR_PADRAO = '#8AA8C8';
const paraLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
/** #RRGGBB (sRGB, a cor que a pessoa vê) -> [r, g, b] linear (o que o glTF e o MTL guardam). */
function corLinear(valor, onde) {
  const s = comoTexto(valor);
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) throw new Error('Cor inválida' + onde + ': use #RRGGBB.');
  return [1, 3, 5].map((i) => paraLinear(parseInt(s.slice(i, i + 2), 16) / 255));
}
function nameOf(value, fallback) {
  // corta antes das expressões: um nome enorme de "_" faria a busca do fim voltar muitas vezes
  const s = semAcento(comoTexto(value).slice(0, 200)).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, 60);
  return s || fallback;
}

// os nomes em português também valem
const APELIDOS_FORMA = tabela({
  cubo: 'cube', caixa: 'cube', box: 'cube', esfera: 'sphere', bola: 'sphere', cilindro: 'cylinder', toro: 'torus',
  rosca: 'torus', anel: 'torus', plano: 'plane', malha: 'mesh', capsula: 'capsule', caixa_arredondada: 'rounded_box',
  roundedbox: 'rounded_box', torno: 'lathe', revolucao: 'lathe', perfil: 'lathe', extrusao: 'extrude', contorno: 'extrude',
});
function formaDe(v) {
  const k = chaveDe(vazio(v) ? 'cube' : v);
  const forma = SHAPES.has(k) ? k : proprio(APELIDOS_FORMA, k) ? APELIDOS_FORMA[k] : null;
  if (!forma) throw new Error('Forma não suportada: ' + (k.slice(0, 40) || '(vazia)') + '. Use: ' + [...SHAPES].join(', ') + '.');
  return forma;
}

/** Quantas vezes o detalhe padrão: baixo (estilo low-poly) a ultra. */
const DETALHES = tabela({ baixo: 0.5, medio: 1, alto: 2, ultra: 4 });
function detalheDe(v, onde) {
  if (vazio(v)) return null;
  const k = chaveDe(v);
  if (!proprio(DETALHES, k)) throw new Error('Detalhe inválido' + onde + ': use baixo, medio, alto ou ultra.');
  return k;
}

// As predefinições de material. As cores de metal vêm da refletância medida (ouro, prata, cobre, cromo, ferro,
// alumínio), em sRGB; "luz" brilha com a própria cor.
const MATERIAIS = tabela({
  padrao: Object.freeze({ metal: 0, rugosidade: 0.6 }),
  plastico: Object.freeze({ metal: 0, rugosidade: 0.35 }),
  fosco: Object.freeze({ metal: 0, rugosidade: 0.9 }),
  borracha: Object.freeze({ metal: 0, rugosidade: 0.95, cor: '#2B2B2B' }),
  madeira: Object.freeze({ metal: 0, rugosidade: 0.7, cor: '#8B5A2B' }),
  pedra: Object.freeze({ metal: 0, rugosidade: 0.9, cor: '#8C8782' }),
  ceramica: Object.freeze({ metal: 0, rugosidade: 0.2, cor: '#F1EEE7' }),
  tecido: Object.freeze({ metal: 0, rugosidade: 1, cor: '#5D6F8F' }),
  vidro: Object.freeze({ metal: 0, rugosidade: 0.05, opacidade: 0.2, cor: '#E8F1F8' }),
  metal: Object.freeze({ metal: 1, rugosidade: 0.35, cor: '#C6C6C8' }),
  cromo: Object.freeze({ metal: 1, rugosidade: 0.06, cor: '#C4C5C4' }),
  aluminio: Object.freeze({ metal: 1, rugosidade: 0.3, cor: '#F5F6F6' }),
  ouro: Object.freeze({ metal: 1, rugosidade: 0.25, cor: '#FFE39D' }),
  prata: Object.freeze({ metal: 1, rugosidade: 0.2, cor: '#FCFAF5' }),
  cobre: Object.freeze({ metal: 1, rugosidade: 0.3, cor: '#FAD1C2' }),
  luz: Object.freeze({ metal: 0, rugosidade: 0.5, cor: '#FFF4D6', emite: true }),
});
function materialDe(o, n) {
  let nome = 'padrao';
  if (!vazio(o.material)) {
    nome = chaveDe(o.material);
    if (!proprio(MATERIAIS, nome)) throw new Error('Material desconhecido no objeto ' + n + '. Use: ' + Object.keys(MATERIAIS).join(', ') + '.');
  }
  const base = MATERIAIS[nome];
  const corDada = o.cor ?? o.color;
  const cor = corLinear(vazio(corDada) ? (base.cor || COR_PADRAO) : corDada, ' no objeto ' + n);
  const metal = opcional(o.metal, base.metal, 'metal do objeto ' + n, 0, 1);
  const rugosidade = opcional(o.rugosidade, base.rugosidade, 'rugosidade do objeto ' + n, 0, 1);
  const opacidade = opcional(o.opacidade, base.opacidade === undefined ? 1 : base.opacidade, 'opacidade do objeto ' + n, 0.05, 1);
  let emissao = null;
  if (!vazio(o.emissao)) emissao = corLinear(o.emissao, ' na emissão do objeto ' + n);
  else if (base.emite) emissao = cor.slice();
  return { nome, cor, metal, rugosidade, opacidade, emissao };
}

/** Gira o perfil [[raio, y], ...] em volta do eixo y; fx/fz esticam o raio em x e z (a cápsula oval). */
function girar(perfil, seg, add, quad, fx = 1, fz = 1) {
  const inicio = [];
  for (const [r, y] of perfil) {
    inicio.push(add([r * fx, y, 0]));
    for (let j = 1; j < seg; j++) {
      const a = (Math.PI * 2 * j) / seg;
      add([r * Math.cos(a) * fx, y, r * Math.sin(a) * fz]);
    }
  }
  for (let i = 0; i + 1 < perfil.length; i++) {
    for (let j = 0; j < seg; j++) {
      const k = (j + 1) % seg;
      // com o perfil subindo, as faces olham para fora (o raio cresce)
      quad(inicio[i] + j, inicio[i + 1] + j, inicio[i + 1] + k, inicio[i] + k);
    }
  }
}

/** Uma caixa de dims [x,y,z] com as arestas e os cantos arredondados (raio r, cs passos por quarto de volta). */
function caixaArredondada(dims, r, cs, add, quad) {
  const a = dims.map((d) => Math.max(0, d / 2 - r));
  // a coordenada ao longo de um eixo: o meio reto e, nas pontas, a tangente de ângulos iguais (0 a 45° nesta face;
  // a face vizinha faz os outros 45°), então o arco sai com passos iguais
  const coords = (ai) => {
    const v = [];
    for (let k = cs; k >= 1; k--) v.push(-(ai + r * Math.tan((Math.PI / 4) * (k / cs))));
    v.push(-ai, ai);
    for (let k = 1; k <= cs; k++) v.push(ai + r * Math.tan((Math.PI / 4) * (k / cs)));
    return v;
  };
  const C = [coords(a[0]), coords(a[1]), coords(a[2])];
  const projetar = (v) => {
    const c = v.map((x, i) => Math.max(-a[i], Math.min(a[i], x)));
    const d = v.map((x, i) => x - c[i]);
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    return c.map((x, i) => x + (r * d[i]) / l);
  };
  // [eixo da face, sinal, eixo u, eixo v] com u × v = a normal da face (então a face olha para fora)
  for (const [eixo, sinal, eu, ev] of [[0, 1, 1, 2], [0, -1, 2, 1], [1, 1, 2, 0], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 1, 0]]) {
    const U = C[eu], V = C[ev], W = V.length;
    let base = -1;
    for (let i = 0; i < U.length; i++) {
      for (let j = 0; j < W; j++) {
        const v = [0, 0, 0];
        v[eixo] = sinal * (a[eixo] + r);
        v[eu] = U[i];
        v[ev] = V[j];
        const id = add(projetar(v));
        if (base < 0) base = id;
      }
    }
    for (let i = 0; i + 1 < U.length; i++) {
      for (let j = 0; j + 1 < W; j++) quad(base + i * W + j, base + (i + 1) * W + j, base + (i + 1) * W + j + 1, base + i * W + j + 1);
    }
  }
}

const cruz2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Os segmentos ab e cd se tocam (inclui encostar numa ponta, com a tolerância tol)? */
function seTocam(a, b, c, d, tol) {
  const d1 = cruz2(c, d, a), d2 = cruz2(c, d, b), d3 = cruz2(a, b, c), d4 = cruz2(a, b, d);
  if (((d1 > tol && d2 < -tol) || (d1 < -tol && d2 > tol)) && ((d3 > tol && d4 < -tol) || (d3 < -tol && d4 > tol))) return true;
  const noSegmento = (p, q, x) => Math.min(p[0], q[0]) - 1e-12 <= x[0] && x[0] <= Math.max(p[0], q[0]) + 1e-12 &&
    Math.min(p[1], q[1]) - 1e-12 <= x[1] && x[1] <= Math.max(p[1], q[1]) + 1e-12;
  return (Math.abs(d1) <= tol && noSegmento(c, d, a)) || (Math.abs(d2) <= tol && noSegmento(c, d, b)) ||
    (Math.abs(d3) <= tol && noSegmento(a, b, c)) || (Math.abs(d4) <= tol && noSegmento(a, b, d));
}

/**
 * Limpa o contorno [[x, z], ...] do "extrude": tira pontos repetidos e pontos no meio de uma reta, recusa um contorno
 * que cruza ou encosta nele mesmo, e devolve no sentido de área positiva com os triângulos das tampas (orelhas).
 */
function prepararContorno(pontos, n) {
  let pts = [];
  for (const p of pontos) {
    const ult = pts[pts.length - 1];
    if (!ult || ult[0] !== p[0] || ult[1] !== p[1]) pts.push(p);
  }
  while (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
  for (const p of pts) { mx = Math.min(mx, p[0]); my = Math.min(my, p[1]); Mx = Math.max(Mx, p[0]); My = Math.max(My, p[1]); }
  const escala = Math.max(Mx - mx, My - my, 1e-9);
  const tol = escala * escala * 1e-12;
  // todos numa reta só (inclui ir e voltar pela mesma reta): não há área para levantar
  if (pts.length >= 3) {
    let longe = pts[0], dist = -1;
    for (const p of pts) {
      const d = (p[0] - pts[0][0]) ** 2 + (p[1] - pts[0][1]) ** 2;
      if (d > dist) { dist = d; longe = p; }
    }
    if (pts.every((p) => Math.abs(cruz2(pts[0], longe, p)) <= tol)) pts = [];
  }
  // pontos no meio de uma reta saem; voltar pela mesma reta (uma "agulha") não tem área: recusa
  for (let mudou = true; mudou && pts.length >= 3;) {
    mudou = false;
    for (let i = 0; i < pts.length && pts.length >= 3; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      if (Math.abs(cruz2(a, b, c)) > tol) continue;
      if ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) <= 0) {
        throw new Error('O contorno do objeto ' + n + ' volta por cima dele mesmo (uma ponta sem largura).');
      }
      pts.splice(i, 1);
      mudou = true;
      i--;
    }
  }
  if (pts.length < 3) throw new Error('O contorno do objeto ' + n + ' precisa de ao menos 3 pontos que não estejam numa reta só.');
  const k = pts.length;
  for (let i = 0; i < k; i++) {
    for (let j = i + 2; j < k; j++) {
      if (i === 0 && j === k - 1) continue; // vizinhos pelo fechamento
      if (seTocam(pts[i], pts[(i + 1) % k], pts[j], pts[(j + 1) % k], tol)) {
        throw new Error('O contorno do objeto ' + n + ' cruza ou encosta nele mesmo; desenhe a volta sem cruzar as linhas.');
      }
    }
  }
  let area = 0;
  for (let i = 0; i < k; i++) area += pts[i][0] * pts[(i + 1) % k][1] - pts[(i + 1) % k][0] * pts[i][1];
  if (area < 0) pts = pts.reverse();
  return { pts, tris: orelhas(pts, tol, n) };
}

/** Triângulos de um polígono simples de área positiva, cortando "orelhas" (O(n²) no caso comum). */
function orelhas(pts, tol, n) {
  const k = pts.length;
  const ant = new Int32Array(k), prox = new Int32Array(k);
  for (let i = 0; i < k; i++) { ant[i] = (i + k - 1) % k; prox[i] = (i + 1) % k; }
  const dentro = (p, a, b, c) => cruz2(a, b, p) >= -tol && cruz2(b, c, p) >= -tol && cruz2(c, a, p) >= -tol;
  const ehOrelha = (i) => {
    const a = ant[i], c = prox[i];
    if (cruz2(pts[a], pts[i], pts[c]) <= tol) return false; // côncavo ou reto
    for (let j = prox[c]; j !== a; j = prox[j]) if (dentro(pts[j], pts[a], pts[i], pts[c])) return false;
    return true;
  };
  const tris = [];
  let restam = k, i = 0, semAchar = 0;
  while (restam > 3) {
    const a = ant[i], c = prox[i];
    if (Math.abs(cruz2(pts[a], pts[i], pts[c])) <= tol) {
      // ficou numa reta depois de um corte: sai sem triângulo
      prox[a] = c; ant[c] = a; restam--; i = c; semAchar = 0;
    } else if (ehOrelha(i)) {
      tris.push([a, i, c]);
      prox[a] = c; ant[c] = a; restam--; i = c; semAchar = 0;
    } else {
      i = prox[i];
      if (++semAchar > restam) throw new Error('Não deu para fechar as tampas do contorno do objeto ' + n + '.');
    }
  }
  if (Math.abs(cruz2(pts[ant[i]], pts[i], pts[prox[i]])) > tol) tris.push([ant[i], i, prox[i]]);
  return tris;
}

function geometry(shape, input, index, { k = 1, escala = [1, 1, 1] } = {}) {
  const n = index + 1;
  const p = [], f = [];
  const add = (v) => { p.push(v); return p.length - 1; };
  const tri = (a, b, c) => f.push([a, b, c]);
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  const segmentos = (base) => (vazio(input.lados) ? Math.max(8, Math.round(base * k))
    : Math.round(clampNum(input.lados, 'lados do objeto ' + n, 3, 128)));
  let jaEscalado = false;
  if (shape === 'cube') {
    const faces = [
      [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]],
      [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]],
      [[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5]],
      [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5]],
      [[-0.5,0.5,0.5],[0.5,0.5,0.5],[0.5,0.5,-0.5],[-0.5,0.5,-0.5]],
      [[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[0.5,-0.5,0.5],[-0.5,-0.5,0.5]]
    ];
    for (const face of faces) quad(...face.map(add));
  } else if (shape === 'plane') {
    [[-0.5,0,-0.5],[0.5,0,-0.5],[0.5,0,0.5],[-0.5,0,0.5]].forEach(add);
    tri(0, 2, 1); tri(0, 3, 2);
  } else if (shape === 'mesh') {
    if (!Array.isArray(input.vertices) || input.vertices.length < 3 || input.vertices.length > MAX_MALHA_VERTICES ||
        !Array.isArray(input.faces) || !input.faces.length || input.faces.length > MAX_MALHA_FACES) {
      throw new Error('Objeto ' + n + ': malha requer 3..' + MAX_MALHA_VERTICES + ' vértices e de 1 a ' + MAX_MALHA_FACES + ' faces.');
    }
    for (const v of input.vertices) p.push(vec(v, null, 'Vértice do objeto ' + n, false));
    for (const face of input.faces) {
      if (!Array.isArray(face) || face.length < 3 || face.length > 32) throw new Error('Face personalizada inválida no objeto ' + n + '.');
      const ids = face.map(i => {
        if (!Number.isInteger(i) || i < 0 || i >= p.length) throw new Error('Índice de face fora da malha no objeto ' + n + '.');
        return i;
      });
      for (let j = 1; j < ids.length - 1; j++) tri(ids[0], ids[j], ids[j + 1]);
    }
  } else if (shape === 'sphere') {
    const aneis = Math.max(4, Math.round(12 * k)), seg = Math.max(8, Math.round(24 * k));
    for (let r = 0; r <= aneis; r++) {
      const a = Math.PI * r / aneis;
      for (let s = 0; s <= seg; s++) {
        const b = Math.PI * 2 * s / seg;
        p.push([0.5 * Math.sin(a) * Math.cos(b), 0.5 * Math.cos(a), 0.5 * Math.sin(a) * Math.sin(b)]);
      }
    }
    for (let r = 0; r < aneis; r++) for (let s = 0; s < seg; s++) {
      const a = r * (seg + 1) + s, b = a + seg + 1;
      if (r > 0) tri(a, a + 1, b);
      if (r < aneis - 1) tri(a + 1, b + 1, b);
    }
  } else if (shape === 'cylinder' || shape === 'cone') {
    const seg = segmentos(24), bottom = [], top = [];
    for (let s = 0; s < seg; s++) {
      const a = Math.PI * 2 * s / seg, x = 0.5 * Math.cos(a), z = 0.5 * Math.sin(a);
      bottom.push(add([x, -0.5, z]));
      if (shape === 'cylinder') top.push(add([x, 0.5, z]));
    }
    if (shape === 'cone') {
      const apex = add([0, 0.5, 0]);
      for (let s = 0; s < seg; s++) tri(bottom[s], apex, bottom[(s + 1) % seg]);
    } else {
      for (let s = 0; s < seg; s++) {
        const m = (s + 1) % seg;
        quad(bottom[s], top[s], top[m], bottom[m]);
      }
      const tc = add([0, 0.5, 0]);
      for (let s = 0; s < seg; s++) tri(top[s], tc, top[(s + 1) % seg]);
    }
    const bc = add([0, -0.5, 0]);
    for (let s = 0; s < seg; s++) tri(bc, bottom[s], bottom[(s + 1) % seg]);
  } else if (shape === 'torus') {
    const maior = Math.max(8, Math.round(24 * k)), menor = Math.max(8, Math.round(12 * k));
    const r = opcional(input.raio, 0.16, 'raio do objeto ' + n, 0.01, 0.25), R = 0.5 - r;
    for (let u = 0; u <= maior; u++) for (let v = 0; v <= menor; v++) {
      const a = Math.PI * 2 * u / maior, b = Math.PI * 2 * v / menor, q = R + r * Math.cos(b);
      p.push([q * Math.cos(a), r * Math.sin(b), q * Math.sin(a)]);
    }
    for (let u = 0; u < maior; u++) for (let v = 0; v < menor; v++) {
      const a = u * (menor + 1) + v, b = a + menor + 1;
      quad(a, a + 1, b + 1, b);
    }
  } else if (shape === 'capsule') {
    // escala = [largura, altura, profundidade]: as pontas são meias esferas de verdade (não esticadas)
    jaEscalado = true;
    const rx = escala[0] / 2, rz = escala[2] / 2, h = escala[1], r = Math.min(rx, rz, h / 2);
    const aneis = Math.max(3, Math.round(6 * k)), perfil = [];
    for (let i = 0; i <= aneis; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * (i / aneis); perfil.push([Math.cos(a), -h / 2 + r + r * Math.sin(a)]); }
    for (let i = 0; i <= aneis; i++) { const a = (Math.PI / 2) * (i / aneis); perfil.push([Math.cos(a), h / 2 - r + r * Math.sin(a)]); }
    girar(perfil, segmentos(24), add, quad, rx, rz);
  } else if (shape === 'rounded_box') {
    // escala = as medidas da caixa; raio = o raio das quinas, na mesma unidade (não estica com a caixa)
    jaEscalado = true;
    const menor = Math.min(escala[0], escala[1], escala[2]);
    const r = Math.min(opcional(input.raio, menor * 0.1, 'raio do objeto ' + n, 0, 1000), menor / 2);
    caixaArredondada(escala, r, Math.max(2, Math.round(4 * k)), add, quad);
  } else if (shape === 'lathe') {
    const lista = input.perfil;
    if (!Array.isArray(lista) || lista.length < 2 || lista.length > MAX_PERFIL) {
      throw new Error('Objeto ' + n + ': lathe precisa de "perfil" com 2..' + MAX_PERFIL + ' pontos [raio, altura].');
    }
    let perfil = [];
    for (const pt of lista) {
      if (!Array.isArray(pt) || pt.length !== 2) throw new Error('Cada ponto do perfil do objeto ' + n + ' é [raio, altura].');
      const q = [clampNum(pt[0], 'raio do perfil do objeto ' + n, 0, 1000), clampNum(pt[1], 'altura do perfil do objeto ' + n, -1000, 1000)];
      const ult = perfil[perfil.length - 1];
      if (!ult || ult[0] !== q[0] || ult[1] !== q[1]) perfil.push(q);
    }
    if (perfil.length < 2) throw new Error('Objeto ' + n + ': o perfil precisa de ao menos 2 pontos diferentes.');
    // o lado de fora fica à direita de quem anda pelo perfil subindo; um perfil descendo é virado
    let giro = 0;
    for (let i = 0; i + 1 < perfil.length; i++) giro += (perfil[i + 1][1] - perfil[i][1]) * (perfil[i][0] + perfil[i + 1][0]);
    if (giro < 0) perfil = perfil.reverse();
    girar(perfil, segmentos(32), add, quad);
  } else if (shape === 'extrude') {
    const lista = input.contorno;
    if (!Array.isArray(lista) || lista.length < 3 || lista.length > MAX_CONTORNO) {
      throw new Error('Objeto ' + n + ': extrude precisa de "contorno" com 3..' + MAX_CONTORNO + ' pontos [x, z].');
    }
    const pontos = lista.map((pt) => {
      if (!Array.isArray(pt) || pt.length !== 2) throw new Error('Cada ponto do contorno do objeto ' + n + ' é [x, z].');
      return [clampNum(pt[0], 'x do contorno do objeto ' + n), clampNum(pt[1], 'z do contorno do objeto ' + n)];
    });
    const altura = opcional(input.altura, 0.2, 'altura do objeto ' + n, 0.001, 1000);
    const { pts, tris } = prepararContorno(pontos, n);
    const baixo = pts.map(([x, z]) => add([x, -altura / 2, z])), alto = pts.map(([x, z]) => add([x, altura / 2, z]));
    for (const [a, b, c] of tris) { tri(baixo[a], baixo[b], baixo[c]); tri(alto[a], alto[c], alto[b]); }
    for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; quad(baixo[i], alto[i], alto[j], baixo[j]); }
  }
  if (!p.length || !f.length) throw new Error('A geometria ' + shape + ' não produziu faces.');
  return { positions: p, faces: f, jaEscalado };
}
function transform(v, scale, rot, pos) {
  let [x, y, z] = [v[0] * scale[0], v[1] * scale[1], v[2] * scale[2]];
  const [rx, ry, rz] = rot.map(n => n * Math.PI / 180);
  let c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y*c-z*s, y*s+z*c];
  c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x*c+z*s, -x*s+z*c];
  c = Math.cos(rz); s = Math.sin(rz); [x, y] = [x*c-y*s, x*s+y*c];
  return [x + pos[0], y + pos[1], z + pos[2]];
}

/**
 * Solda os vértices no mesmo lugar (as costuras da esfera, os polos, a malha da IA) e tira os triângulos sem área e os
 * repetidos. @returns {{ pos: Float64Array, tri: Uint32Array }}
 */
function soldar(pontos, faces) {
  let mx = Infinity, my = Infinity, mz = Infinity, Mx = -Infinity, My = -Infinity, Mz = -Infinity;
  for (const v of pontos) {
    if (v[0] < mx) mx = v[0]; if (v[0] > Mx) Mx = v[0];
    if (v[1] < my) my = v[1]; if (v[1] > My) My = v[1];
    if (v[2] < mz) mz = v[2]; if (v[2] > Mz) Mz = v[2];
  }
  const diag = Math.max(Math.hypot(Mx - mx, My - my, Mz - mz), 1e-9);
  const eps = diag * 1e-7;
  const mapa = new Map(), novo = new Int32Array(pontos.length), pos = [];
  for (let i = 0; i < pontos.length; i++) {
    const v = pontos[i];
    const chave = Math.round(v[0] / eps) + ',' + Math.round(v[1] / eps) + ',' + Math.round(v[2] / eps);
    let id = mapa.get(chave);
    if (id === undefined) { id = pos.length / 3; mapa.set(chave, id); pos.push(v[0], v[1], v[2]); }
    novo[i] = id;
  }
  const P = Float64Array.from(pos), N = P.length / 3, minimo = diag * diag * 1e-12;
  const vistos = new Set(), tri = [];
  for (const face of faces) {
    const a = novo[face[0]], b = novo[face[1]], c = novo[face[2]];
    if (a === b || b === c || a === c) continue;
    const ux = P[3*b] - P[3*a], uy = P[3*b+1] - P[3*a+1], uz = P[3*b+2] - P[3*a+2];
    const vx = P[3*c] - P[3*a], vy = P[3*c+1] - P[3*a+1], vz = P[3*c+2] - P[3*a+2];
    if (Math.hypot(uy*vz - uz*vy, uz*vx - ux*vz, ux*vy - uy*vx) <= minimo) continue;
    const [s0, s1, s2] = [a, b, c].sort((x, y) => x - y);
    const chave = (s0 * N + s1) * N + s2;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    tri.push(a, b, c);
  }
  return { pos: P, tri: Uint32Array.from(tri) };
}

/**
 * Vira as faces para concordarem com as vizinhas (cada aresta usada por duas faces vai num sentido em uma e no outro
 * na outra), ficando com o sentido da maioria em cada pedaço; um pedaço fechado fica com volume positivo (as faces
 * olham para fora). Muda `tri` no lugar. @returns {{ fechado: boolean, pedacos: number }}
 */
function orientar(pos, tri) {
  const m = tri.length / 3, n = pos.length / 3;
  const prox = (c) => (c % 3 === 2 ? c - 2 : c + 1);
  // viz[c] = o canto da face vizinha do outro lado da aresta que sai do canto c; -1 = borda; -2 = mais de duas faces
  const viz = new Int32Array(3 * m).fill(-1), primeira = new Map();
  for (let c = 0; c < 3 * m; c++) {
    const a = tri[c], b = tri[prox(c)], chave = a < b ? a * n + b : b * n + a;
    const ant = primeira.get(chave);
    if (ant === undefined) primeira.set(chave, c);
    else if (ant >= 0 && viz[ant] === -1) { viz[ant] = c; viz[c] = ant; } else {
      if (ant >= 0) { if (viz[ant] >= 0) viz[viz[ant]] = -2; viz[ant] = -2; primeira.set(chave, -1); }
      viz[c] = -2;
    }
  }
  const virada = new Uint8Array(m), pedaco = new Int32Array(m).fill(-1), ordem = new Int32Array(m);
  const comeco = (c, f) => (virada[f] ? tri[prox(c)] : tri[c]); // onde começa a aresta do canto c, no sentido atual
  let topo = 0, pedacos = 0, tudoFechado = true;
  for (let f0 = 0; f0 < m; f0++) {
    if (pedaco[f0] !== -1) continue;
    const inicio = topo;
    ordem[topo++] = f0;
    pedaco[f0] = pedacos;
    let fechado = true, viradas = 0;
    for (let q = inicio; q < topo; q++) {
      const f = ordem[q];
      for (let k = 0; k < 3; k++) {
        const c = 3 * f + k, c2 = viz[c];
        if (c2 < 0) { fechado = false; continue; }
        const g = (c2 / 3) | 0;
        if (pedaco[g] !== -1) continue;
        if (tri[c2] === comeco(c, f)) { virada[g] = 1; viradas++; } // a vizinha vai no mesmo sentido: vira
        pedaco[g] = pedacos;
        ordem[topo++] = g;
      }
    }
    const virar = () => { for (let q = inicio; q < topo; q++) virada[ordem[q]] ^= 1; };
    if (viradas * 2 > topo - inicio) virar();
    if (fechado) {
      let vol = 0;
      for (let q = inicio; q < topo; q++) {
        const f = ordem[q], a = 3 * tri[3 * f], b = 3 * tri[3 * f + (virada[f] ? 2 : 1)], c = 3 * tri[3 * f + (virada[f] ? 1 : 2)];
        vol += pos[a] * (pos[b+1] * pos[c+2] - pos[b+2] * pos[c+1]) - pos[a+1] * (pos[b] * pos[c+2] - pos[b+2] * pos[c]) +
          pos[a+2] * (pos[b] * pos[c+1] - pos[b+1] * pos[c]);
      }
      if (vol < 0) virar();
    } else tudoFechado = false;
    pedacos++;
  }
  for (let f = 0; f < m; f++) if (virada[f]) { const t = tri[3 * f + 1]; tri[3 * f + 1] = tri[3 * f + 2]; tri[3 * f + 2] = t; }
  return { fechado: tudoFechado, pedacos };
}

/**
 * As normais de cada canto: a média (pelo ângulo do canto) das faces em volta do vértice que fazem menos que `graus`
 * com a face do canto; acima disso é quina e o vértice se divide. Num vértice com muitas faces (> 64) as faces são
 * juntadas em grupos (até 32) para a conta não crescer com o quadrado.
 * @returns {{ vertPos: Uint32Array, vertNor: Float32Array, cantos: Uint32Array, faceN: Float64Array }}
 */
function normais(pos, tri, graus) {
  const n = pos.length / 3, m = tri.length / 3;
  const fn = new Float64Array(3 * m), ang = new Float64Array(3 * m);
  const angulo = (ax, ay, az, bx, by, bz) => {
    const l = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
    return l > 0 ? Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / l))) : 0;
  };
  for (let f = 0; f < m; f++) {
    const a = 3 * tri[3 * f], b = 3 * tri[3 * f + 1], c = 3 * tri[3 * f + 2];
    const abx = pos[b] - pos[a], aby = pos[b+1] - pos[a+1], abz = pos[b+2] - pos[a+2];
    const acx = pos[c] - pos[a], acy = pos[c+1] - pos[a+1], acz = pos[c+2] - pos[a+2];
    const bcx = pos[c] - pos[b], bcy = pos[c+1] - pos[b+1], bcz = pos[c+2] - pos[b+2];
    let nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    fn[3 * f] = nx; fn[3 * f + 1] = ny; fn[3 * f + 2] = nz;
    ang[3 * f] = angulo(abx, aby, abz, acx, acy, acz);
    ang[3 * f + 1] = angulo(-abx, -aby, -abz, bcx, bcy, bcz);
    ang[3 * f + 2] = Math.max(0, Math.PI - ang[3 * f] - ang[3 * f + 1]);
  }
  // os cantos de cada vértice, em lista compacta
  const ini = new Uint32Array(n + 1);
  for (let c = 0; c < 3 * m; c++) ini[tri[c] + 1]++;
  for (let i = 0; i < n; i++) ini[i + 1] += ini[i];
  const cur = ini.slice(0, n), lista = new Uint32Array(3 * m);
  for (let c = 0; c < 3 * m; c++) lista[cur[tri[c]]++] = c;
  // liso se o cosseno passar disso: um ângulo igual ao limite fica sempre vincado (a margem tira o empate do
  // arredondamento), e faces no mesmo plano sempre dividem o vértice, até com suavizar 0
  const limite = graus >= 180 ? -Infinity : Math.min(Math.cos((graus * Math.PI) / 180) + 1e-6, 1 - 1e-9);
  const nc = new Float64Array(9 * m);
  const ponha = (c, x, y, z, f) => {
    const l = Math.hypot(x, y, z);
    if (l > 1e-12) { nc[3 * c] = x / l; nc[3 * c + 1] = y / l; nc[3 * c + 2] = z / l; } else { nc[3 * c] = fn[3 * f]; nc[3 * c + 1] = fn[3 * f + 1]; nc[3 * c + 2] = fn[3 * f + 2]; }
  };
  const vertPos = new Uint32Array(3 * m), vertNor = new Float32Array(9 * m), cantos = new Uint32Array(3 * m), origem = new Uint32Array(3 * m);
  let V = 0;
  const novoVertice = (p, c) => { vertPos[V] = p; vertNor[3*V] = nc[3*c]; vertNor[3*V+1] = nc[3*c+1]; vertNor[3*V+2] = nc[3*c+2]; origem[V] = c; return V++; };
  for (let p = 0; p < n; p++) {
    const s = ini[p], e = ini[p + 1];
    if (e - s <= 64) {
      for (let i = s; i < e; i++) {
        const c = lista[i], f = (c / 3) | 0;
        let x = 0, y = 0, z = 0;
        for (let j = s; j < e; j++) {
          const c2 = lista[j], g = (c2 / 3) | 0;
          if (g !== f && fn[3*f] * fn[3*g] + fn[3*f+1] * fn[3*g+1] + fn[3*f+2] * fn[3*g+2] <= limite) continue;
          x += fn[3 * g] * ang[c2]; y += fn[3 * g + 1] * ang[c2]; z += fn[3 * g + 2] * ang[c2];
        }
        ponha(c, x, y, z, f);
      }
      // cantos com a mesma normal dividem o vértice do arquivo
      const primeiro = V;
      for (let i = s; i < e; i++) {
        const c = lista[i];
        let v = -1;
        for (let w = primeiro; w < V; w++) {
          const o = origem[w];
          if (Math.abs(nc[3*o] - nc[3*c]) < 1e-6 && Math.abs(nc[3*o+1] - nc[3*c+1]) < 1e-6 && Math.abs(nc[3*o+2] - nc[3*c+2]) < 1e-6) { v = w; break; }
        }
        cantos[c] = v >= 0 ? v : novoVertice(p, c);
      }
    } else {
      const grupos = [], somas = [], verts = [], grupoDe = new Int32Array(e - s);
      for (let i = s; i < e; i++) {
        const c = lista[i], f = (c / 3) | 0;
        let g = -1;
        for (let j = 0; j < grupos.length; j++) {
          const r = grupos[j];
          if (fn[3*f] * fn[3*r] + fn[3*f+1] * fn[3*r+1] + fn[3*f+2] * fn[3*r+2] > limite) { g = j; break; }
        }
        if (g < 0 && grupos.length < 32) { g = grupos.length; grupos.push(f); somas.push([0, 0, 0]); verts.push(-1); }
        if (g >= 0) { somas[g][0] += fn[3*f] * ang[c]; somas[g][1] += fn[3*f+1] * ang[c]; somas[g][2] += fn[3*f+2] * ang[c]; }
        grupoDe[i - s] = g; // -1: sem grupo (passou de 32), fica com a normal da própria face
      }
      for (let i = s; i < e; i++) {
        const c = lista[i], f = (c / 3) | 0, g = grupoDe[i - s];
        if (g < 0) { ponha(c, 0, 0, 0, f); cantos[c] = novoVertice(p, c); continue; }
        ponha(c, somas[g][0], somas[g][1], somas[g][2], grupos[g]);
        if (verts[g] < 0) verts[g] = novoVertice(p, c);
        cantos[c] = verts[g];
      }
    }
  }
  return { vertPos: vertPos.slice(0, V), vertNor: vertNor.slice(0, 3 * V), cantos, faceN: fn };
}

/** Um objeto da cena, pronto para gravar. */
function construirObjeto(o, i, detalheCena) {
  const n = i + 1;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Objeto ' + n + ' inválido.');
  const shape = formaDe(o.forma ?? o.shape);
  const pos = vec(o.posicao ?? o.position, [0, 0, 0], 'Posição do objeto ' + n);
  const rot = vec(o.rotacao ?? o.rotation, [0, 0, 0], 'Rotação do objeto ' + n);
  const scale = vec(o.escala ?? o.scale, shape === 'capsule' ? [0.5, 1, 0.5] : [1, 1, 1], 'Escala do objeto ' + n, true);
  const detalhe = detalheDe(o.detalhe, ' no objeto ' + n) || detalheCena || 'medio';
  const material = materialDe(o, n);
  const suavizar = opcional(o.suavizar, SUAVIZAR_PADRAO, 'suavizar do objeto ' + n, 0, 180);
  const raw = geometry(shape, o, i, { k: DETALHES[detalhe], escala: scale });
  const final = raw.jaEscalado ? [1, 1, 1] : scale;
  const malha = soldar(raw.positions.map((v) => transform(v, final, rot, pos)), raw.faces);
  if (!malha.tri.length) throw new Error('Objeto ' + n + ' (' + shape + '): a forma ficou sem área (tamanho zero?).');
  const { fechado } = orientar(malha.pos, malha.tri);
  const obj = {
    name: nameOf(o.nome ?? o.name, 'objeto_' + n), shape, detalhe, material, fechado,
    duplaFace: !fechado, // uma folha (plane, um vaso aberto) aparece dos dois lados
    pos: malha.pos, tri: malha.tri, ...normais(malha.pos, malha.tri, suavizar),
  };
  // compatível com quem lia listas [x, y, z] e [a, b, c]
  Object.defineProperties(obj, {
    positions: { enumerable: false, get() { const r = []; for (let j = 0; j < this.pos.length; j += 3) r.push([this.pos[j], this.pos[j+1], this.pos[j+2]]); return r; } },
    faces: { enumerable: false, get() { const r = []; for (let j = 0; j < this.tri.length; j += 3) r.push([this.tri[j], this.tri[j+1], this.tri[j+2]]); return r; } },
  });
  return obj;
}

function buildScene({ prompt, objects, detalhe } = {}) {
  if (!Array.isArray(objects) || objects.length < 1 || objects.length > MAX_OBJECTS) throw new Error('A cena precisa ter de 1 a ' + MAX_OBJECTS + ' objetos.');
  const detalheCena = detalheDe(detalhe, '');
  let triangles = 0, vertices = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const built = objects.map((o, i) => {
    const obj = construirObjeto(o, i, detalheCena);
    triangles += obj.tri.length / 3;
    vertices += obj.vertPos.length;
    if (vertices > MAX_VERTICES || triangles > MAX_TRIANGLES) {
      throw new Error('A cena ultrapassa o limite de geometria (' + MAX_TRIANGLES + ' triângulos e ' + MAX_VERTICES + ' vértices): use detalhe menor ou menos peças.');
    }
    for (let j = 0; j < obj.pos.length; j++) { const k = j % 3; if (obj.pos[j] < min[k]) min[k] = obj.pos[j]; if (obj.pos[j] > max[k]) max[k] = obj.pos[j]; }
    return obj;
  });
  return { prompt: comoTexto(prompt).trim().slice(0, 1000), objects: built, triangles, vertices, min, max };
}

function align4(n) { return (n + 3) & ~3; }
const LE = os.endianness() === 'LE';
/** Os bytes de um array tipado em little-endian (o que o glTF pede), sem copiar quando a máquina já é LE. */
function bytesLE(ta) {
  if (LE) return Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength);
  const b = Buffer.alloc(ta.byteLength);
  for (let i = 0; i < ta.length; i++) {
    if (ta instanceof Float32Array) b.writeFloatLE(ta[i], i * 4);
    else if (ta instanceof Uint16Array) b.writeUInt16LE(ta[i], i * 2);
    else b.writeUInt32LE(ta[i], i * 4);
  }
  return b;
}
const arred = (x) => Math.round(x * 1e4) / 1e4;

function glb(scene) {
  const binParts = [], views = [], accessors = [];
  let offset = 0;
  const push = (buffer, target) => {
    const pad = Buffer.alloc(align4(buffer.length) - buffer.length);
    const view = views.length;
    views.push({ buffer: 0, byteOffset: offset, byteLength: buffer.length, target });
    binParts.push(buffer, pad); offset += buffer.length + pad.length;
    return view;
  };
  const meshes = [], nodes = [], materials = [];
  scene.objects.forEach((o, i) => {
    const V = o.vertPos.length, P = new Float32Array(3 * V);
    for (let v = 0; v < V; v++) { const q = 3 * o.vertPos[v]; P[3*v] = o.pos[q]; P[3*v+1] = o.pos[q+1]; P[3*v+2] = o.pos[q+2]; }
    // o mínimo e o máximo do POSITION precisam ser os valores float32 gravados (o validador do glTF compara)
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < P.length; j++) { const k = j % 3; if (P[j] < min[k]) min[k] = P[j]; if (P[j] > max[k]) max[k] = P[j]; }
    const I = V <= 65535 ? Uint16Array.from(o.cantos) : o.cantos;
    const bPos = push(bytesLE(P), 34962), bNor = push(bytesLE(o.vertNor), 34962), bIdx = push(bytesLE(I), 34963);
    const aPos = accessors.length; accessors.push({ bufferView:bPos, componentType:5126, count:V, type:'VEC3', min, max });
    const aNor = accessors.length; accessors.push({ bufferView:bNor, componentType:5126, count:V, type:'VEC3' });
    let maxIndex = 0; for (const value of I) if (value > maxIndex) maxIndex = value;
    const aIdx = accessors.length; accessors.push({ bufferView:bIdx, componentType: I instanceof Uint16Array ? 5123 : 5125, count:I.length, type:'SCALAR', min:[0], max:[maxIndex] });
    const m = o.material;
    const mat = { name:'material_'+(i+1), pbrMetallicRoughness:{ baseColorFactor:[...m.cor.map(arred), arred(m.opacidade)], metallicFactor:arred(m.metal), roughnessFactor:arred(m.rugosidade) } };
    if (m.emissao) mat.emissiveFactor = m.emissao.map((c) => arred(Math.min(1, c)));
    if (m.opacidade < 1) mat.alphaMode = 'BLEND';
    if (o.duplaFace) mat.doubleSided = true;
    materials.push(mat);
    meshes.push({ name:o.name, primitives:[{ attributes:{ POSITION:aPos, NORMAL:aNor }, indices:aIdx, material:i, mode:4 }] });
    nodes.push({ name:o.name, mesh:i });
  });
  const bin = Buffer.concat(binParts);
  const doc = { asset:{ version:'2.0', generator:'Gemini Code 3D' }, scene:0, scenes:[{ nodes:nodes.map((_,i)=>i) }], nodes, meshes, materials, accessors, bufferViews:views, buffers:[{ byteLength:bin.length }] };
  const json = Buffer.from(JSON.stringify(doc), 'utf8');
  const jsonPad = Buffer.concat([json, Buffer.alloc(align4(json.length)-json.length, 0x20)]);
  const binPad = Buffer.concat([bin, Buffer.alloc(align4(bin.length)-bin.length)]);
  const total = 12 + 8 + jsonPad.length + 8 + binPad.length;
  const header = Buffer.alloc(12); header.write('glTF',0); header.writeUInt32LE(2,4); header.writeUInt32LE(total,8);
  const jHead = Buffer.alloc(8); jHead.writeUInt32LE(jsonPad.length,0); jHead.writeUInt32LE(0x4E4F534A,4);
  const bHead = Buffer.alloc(8); bHead.writeUInt32LE(binPad.length,0); bHead.writeUInt32LE(0x004E4942,4);
  return Buffer.concat([header,jHead,jsonPad,bHead,binPad]);
}
const num = (x) => String(Math.round(x * 1e6) / 1e6);
function objFiles(scene, out) {
  const base = path.basename(out, '.obj'), mtl = base + '.mtl';
  const lines = ['# Gemini Code 3D', 'mtllib ' + mtl], mats = ['# Gemini Code 3D (cores lineares, como o glTF)'];
  let offP = 1, offN = 1;
  scene.objects.forEach((o, i) => {
    lines.push('o ' + o.name, 'usemtl material_' + (i+1));
    for (let j = 0; j < o.pos.length; j += 3) lines.push('v ' + num(o.pos[j]) + ' ' + num(o.pos[j+1]) + ' ' + num(o.pos[j+2]));
    for (let j = 0; j < o.vertNor.length; j += 3) lines.push('vn ' + num(o.vertNor[j]) + ' ' + num(o.vertNor[j+1]) + ' ' + num(o.vertNor[j+2]));
    for (let j = 0; j < o.cantos.length; j += 3) {
      const canto = (c) => (o.vertPos[c] + offP) + '//' + (c + offN);
      lines.push('f ' + canto(o.cantos[j]) + ' ' + canto(o.cantos[j+1]) + ' ' + canto(o.cantos[j+2]));
    }
    offP += o.pos.length / 3; offN += o.vertPos.length;
    const m = o.material, c3 = (v) => v.map((x) => num(x)).join(' ');
    // Ns pela rugosidade como o Blender lê (rugosidade = 1 - raiz(Ns/1000)); Pr/Pm/Ke são a extensão PBR do MTL
    mats.push('newmtl material_' + (i+1), 'Kd ' + c3(m.cor), 'Ka 0 0 0', 'Ks ' + (m.metal >= 0.5 ? c3(m.cor) : '0.5 0.5 0.5'),
      'Ns ' + num(Math.round((1 - m.rugosidade) ** 2 * 1000)), 'Pr ' + num(m.rugosidade), 'Pm ' + num(m.metal),
      'Ke ' + (m.emissao ? c3(m.emissao) : '0 0 0'), 'd ' + num(m.opacidade), 'illum 2', '');
  });
  return [{ caminho: out, bytes: Buffer.from(lines.join('\n') + '\n', 'utf8') }, { caminho: path.join(path.dirname(out), mtl), bytes: Buffer.from(mats.join('\n'), 'utf8') }];
}
function stlText(scene, solid) {
  const out = ['solid ' + solid];
  for (const o of scene.objects) {
    for (let f = 0; f < o.tri.length / 3; f++) {
      const v = (k) => { const q = 3 * o.tri[3 * f + k]; return num(o.pos[q]) + ' ' + num(o.pos[q+1]) + ' ' + num(o.pos[q+2]); };
      out.push(' facet normal ' + num(o.faceN[3*f]) + ' ' + num(o.faceN[3*f+1]) + ' ' + num(o.faceN[3*f+2]), '  outer loop',
        '   vertex ' + v(0), '   vertex ' + v(1), '   vertex ' + v(2), '  endloop', ' endfacet');
    }
  }
  out.push('endsolid ' + solid);
  return out.join('\n')+'\n';
}
const EXTENSOES_DE_MODELO = new Set(['.glb', '.gltf', '.obj', '.mtl', '.stl', '.fbx', '.ply']);
/** Um caminho livre com a extensão do formato ("-2", "-3"... se já existir; o OBJ também olha o .mtl). */
function uniquePath(file, ext) {
  let target = path.resolve(file);
  const atual = path.extname(target).toLowerCase();
  if (atual !== '.' + ext) {
    // "mesa.glb" pedido como OBJ vira "mesa.obj" (não "mesa.glb.obj"); outra extensão fica como parte do nome
    if (EXTENSOES_DE_MODELO.has(atual)) target = target.slice(0, -atual.length);
    target += '.' + ext;
  }
  const stem = target.slice(0, -(ext.length+1));
  for (let n=2; fs.existsSync(target) || (ext==='obj' && fs.existsSync(stem+'.mtl')); n++) target = stem+'-'+n+'.'+ext;
  return target;
}
/** Onde vai a prévia de um modelo: "<nome>-previa.png" ao lado dele, sem tomar o lugar de um arquivo. */
function caminhoDaPrevia(arquivo) {
  const abs = path.resolve(arquivo);
  return uniquePath(abs.slice(0, abs.length - path.extname(abs).length) + '-previa', 'png');
}

/** O que a cena tem, para a resposta: tamanho, peças abertas e materiais usados. */
function resumoDaCena(scene, formato) {
  const medida = (k) => (Number.isFinite(scene.max[k] - scene.min[k]) ? Math.round((scene.max[k] - scene.min[k]) * 1000) / 1000 : 0);
  return {
    formato, objetos: scene.objects.length, vertices: scene.vertices, triangulos: scene.triangles,
    tamanho: [medida(0), medida(1), medida(2)],
    abertos: scene.objects.filter((o) => !o.fechado).map((o) => o.name),
    materiais: [...new Set(scene.objects.map((o) => o.material.nome))],
  };
}

/**
 * Só calcula: os bytes de cada arquivo (e da prévia em PNG, se `previa` for o caminho dela). Não grava nada, então
 * pode rodar num worker (src/model3dTrabalho.js); os caminhos já vêm decididos por quem chamou.
 * @returns {{ arquivos: { caminho: string, bytes: Buffer, previa?: true }[], resumo: object }}
 */
function montar({ prompt, objects, detalhe, format = 'glb', output = 'modelo-3d.glb', previa = null } = {}) {
  const fmt = comoTexto(format).toLowerCase();
  if (!FORMATS.has(fmt)) throw new Error('Formato precisa ser glb, obj ou stl.');
  const scene = buildScene({ prompt, objects, detalhe });
  const out = path.resolve(comoTexto(output) || 'modelo-3d.' + fmt);
  const arquivos = fmt === 'glb' ? [{ caminho: out, bytes: glb(scene) }] : fmt === 'obj' ? objFiles(scene, out)
    : [{ caminho: out, bytes: Buffer.from(stlText(scene, path.basename(out, '.stl')), 'utf8') }];
  if (previa) arquivos.push({ caminho: path.resolve(comoTexto(previa)), bytes: require('./model3dPrevia').renderizarPrevia(scene).png, previa: true });
  return { arquivos, resumo: resumoDaCena(scene, fmt) };
}

/** Grava arquivos novos (flag 'wx': nunca por cima de um que já existe). */
function gravarArquivos(arquivos) {
  for (const a of arquivos) {
    fs.mkdirSync(path.dirname(a.caminho), { recursive: true });
    fs.writeFileSync(a.caminho, a.bytes, { flag: 'wx' });
  }
}

function createModel({ prompt, objects, detalhe, format = 'glb', output = 'modelo-3d.glb', previa = false } = {}) {
  const fmt = comoTexto(format).toLowerCase();
  if (!FORMATS.has(fmt)) throw new Error('Formato precisa ser glb, obj ou stl.');
  const out = uniquePath(comoTexto(output) || 'modelo-3d.' + fmt, fmt);
  const destino = previa ? caminhoDaPrevia(out) : null;
  const r = montar({ prompt, objects, detalhe, format: fmt, output: out, previa: destino });
  gravarArquivos(r.arquivos);
  const modelo = r.arquivos.filter((a) => !a.previa);
  return { arquivo: out, arquivos: modelo.map((a) => a.caminho), previa: destino, ...r.resumo, bytes: modelo.reduce((s, a) => s + a.bytes.length, 0) };
}
module.exports = {
  FORMATS, SHAPES, MAX_OBJECTS, MAX_VERTICES, MAX_TRIANGLES, MAX_PERFIL, MAX_CONTORNO, MATERIAIS, DETALHES, SUAVIZAR_PADRAO,
  buildScene, montar, createModel, gravarArquivos, uniquePath, caminhoDaPrevia, comoTexto,
};
