'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const model3d = require('../src/model3d');
const tool = require('../src/tools/model3dTools');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-3d-'));
const scene = () => [
  { nome:'corpo', forma:'cube', escala:[2,1,1], cor:'#336699' },
  { nome:'topo', forma:'sphere', posicao:[0,1,0], escala:[0.5,0.5,0.5], cor:'#E0AA44' },
  { nome:'aro', forma:'torus', posicao:[0,-1,0] }
];
// entradas das formas que precisam de pontos
const ENTRADAS = {
  mesh: { vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]], faces:[[0,1,2,3]] },
  lathe: { perfil:[[0,0],[0.4,0],[0.5,0.3],[0.3,0.8],[0,0.8]] },
  extrude: { contorno:[[0,0],[1,0],[1,0.4],[0.4,0.4],[0.4,1],[0,1]], altura:0.2 },
};
const uma = (o, extra) => model3d.buildScene({ objects:[o], ...extra }).objects[0];

/** O volume com sinal (positivo quando as faces olham para fora). */
function volume(o) {
  const p = o.pos;
  let v = 0;
  for (let f = 0; f < o.tri.length; f += 3) {
    const a = 3 * o.tri[f], b = 3 * o.tri[f + 1], c = 3 * o.tri[f + 2];
    v += p[a] * (p[b+1] * p[c+2] - p[b+2] * p[c+1]) - p[a+1] * (p[b] * p[c+2] - p[b+2] * p[c]) + p[a+2] * (p[b] * p[c+1] - p[b+1] * p[c]);
  }
  return v / 6;
}
/** Fechado e coerente: cada aresta aparece uma vez em cada sentido (duas faces, uma de cada lado). */
function fechadaECoerente(o) {
  const dir = new Map();
  for (let f = 0; f < o.tri.length; f += 3) {
    for (let k = 0; k < 3; k++) {
      const chave = o.tri[f + k] + ',' + o.tri[f + (k + 1) % 3];
      dir.set(chave, (dir.get(chave) || 0) + 1);
    }
  }
  for (const [chave, n] of dir) {
    const [a, b] = chave.split(',');
    if (n !== 1 || dir.get(b + ',' + a) !== 1) return false;
  }
  return true;
}
/** O GLB em JSON + BIN (só o que este gerador grava). */
function lerGlb(b) {
  const len = b.readUInt32LE(12);
  const doc = JSON.parse(b.toString('utf8', 20, 20 + len).trim());
  const binIni = 20 + len + 8;
  return { doc, bin: b.subarray(binIni, binIni + b.readUInt32LE(20 + len)) };
}
function dadosDoAcessor(g, i) {
  const a = g.doc.accessors[i], v = g.doc.bufferViews[a.bufferView];
  const n = a.count * (a.type === 'VEC3' ? 3 : 1);
  const tipo = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
  const copia = Buffer.from(g.bin.subarray(v.byteOffset, v.byteOffset + n * tipo.BYTES_PER_ELEMENT));
  return new tipo(copia.buffer, copia.byteOffset, n);
}
/** PNG RGBA deste projeto (src/png.js: filtro "nenhum" em toda linha) -> pixels. */
function lerPng(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), idat = [];
  for (let o = 8; o < buf.length;) {
    const len = buf.readUInt32BE(o);
    if (buf.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const bruto = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    assert.equal(bruto[y * (w * 4 + 1)], 0);
    bruto.copy(px, y * w * 4, y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1));
  }
  return { w, h, px, cor: (x, y) => [...px.subarray(4 * (y * w + x), 4 * (y * w + x) + 3)] };
}

test('valida formas, vetores, escalas, cores e índices da malha', () => {
  assert.equal(model3d.buildScene({objects:scene()}).objects.length, 3);
  assert.throws(() => model3d.buildScene({objects:[{forma:'nao-existe'}]}), /Forma não suportada/);
  assert.throws(() => model3d.buildScene({objects:[{forma:'cube', posicao:[1,2]}]}), /precisa ter/);
  assert.throws(() => model3d.buildScene({objects:[{forma:'cube', escala:[1,0,1]}]}), /fora do limite/);
  assert.throws(() => model3d.buildScene({objects:[{forma:'cube', cor:'blue'}]}), /Cor inválida/);
  assert.throws(() => model3d.buildScene({objects:[{forma:'mesh',vertices:[[0,0,0],[1,0,0],[0,1,0]],faces:[[0,1,4]]}]}), /Índice de face/);
  assert.throws(() => model3d.buildScene({objects:Array(model3d.MAX_OBJECTS+1).fill({forma:'cube'})}), /objetos/);
});

test('exporta GLB 2.0 estruturalmente válido e nunca sobrescreve', () => {
  const dir=tmp(), out=path.join(dir,'robot');
  const r=model3d.createModel({prompt:'robô',objects:scene(),output:out,format:'glb'});
  const b=fs.readFileSync(r.arquivo);
  assert.equal(b.toString('ascii',0,4),'glTF');
  assert.equal(b.readUInt32LE(4),2);
  assert.equal(b.readUInt32LE(8),b.length);
  const len=b.readUInt32LE(12);
  assert.equal(b.readUInt32LE(16),0x4E4F534A);
  const doc=JSON.parse(b.toString('utf8',20,20+len).trim());
  assert.equal(doc.asset.version,'2.0');
  assert.equal(doc.nodes.length,3);
  assert.equal(doc.materials.length,3);
  assert.equal(doc.accessors.length,9);
  const again=model3d.createModel({objects:[{forma:'cube'}],output:r.arquivo,format:'glb'});
  assert.match(again.arquivo,/robot-2\.glb$/);
});

test('exporta OBJ com MTL e STL ASCII', () => {
  const dir=tmp();
  const obj=model3d.createModel({objects:scene(),output:path.join(dir,'scene.obj'),format:'obj'});
  assert.equal(obj.arquivos.length,2);
  assert.match(fs.readFileSync(obj.arquivo,'utf8'),/mtllib scene\.mtl/);
  assert.match(fs.readFileSync(path.join(dir,'scene.mtl'),'utf8'),/newmtl material_1/);
  const stl=model3d.createModel({objects:[{forma:'cylinder'}],output:path.join(dir,'cylinder'),format:'stl'});
  const s=fs.readFileSync(stl.arquivo,'utf8');
  assert.match(s,/^solid cylinder/);
  assert.match(s,/facet normal/);
  assert.match(s,/endsolid cylinder/);
});

test('todas as primitivas e malha personalizada geram triângulos finitos', () => {
  for(const forma of model3d.SHAPES) {
    const obj={forma, ...(ENTRADAS[forma] || {})};
    const o=model3d.buildScene({objects:[obj]}).objects[0];
    assert.ok(o.positions.length>=3, forma);
    assert.ok(o.faces.length>=1, forma);
    assert.ok(o.positions.flat().every(Number.isFinite), forma);
    assert.equal(o.faces.flat().length%3,0);
  }
});

test('tool 3D existe e é acessível como ferramenta nativa do agente', async () => {
  assert.ok(tool.declarations.find(d=>d.name==='model3d'));
  const tools=require('../src/tools');
  assert.ok(tools.nomesNativos().includes('model3d'));
  const declarations=await tools.getAllDeclarations([]);
  assert.ok(!declarations.some(d=>d.name==='model3d')); // allowlist vazia continua sem ferramentas
});

test('cada forma fechada sai soldada, sem buraco, com as faces para fora e o volume certo', () => {
  // volumes exatos (prisma, pirâmide e extrusão) e os que só se aproximam com mais detalhe (a curva vira polígonos)
  const exatos = [
    [{ forma: 'cube', escala: [2, 1, 0.5] }, 1],
    [{ forma: 'cylinder' }, 3 * Math.sin(Math.PI / 12)], // 24 lados de raio 0,5: (24/2)·r²·sen(15°)
    [{ forma: 'cone' }, Math.sin(Math.PI / 12)],
    [{ forma: 'extrude', ...ENTRADAS.extrude }, (1 * 0.4 + 0.4 * 0.6) * 0.2], // o "L": 0,64 de área x 0,2
  ];
  for (const [o, v] of exatos) {
    const ob = uma({ ...o, posicao: [3, -2, 1], rotacao: [10, 20, 30] });
    assert.ok(ob.fechado && fechadaECoerente(ob), o.forma);
    assert.ok(Math.abs(volume(ob) - v) < 1e-9, o.forma + ': ' + volume(ob) + ' ≠ ' + v);
  }
  const curvos = [
    [{ forma: 'sphere' }, (4 / 3) * Math.PI * 0.125],
    [{ forma: 'torus' }, 2 * Math.PI ** 2 * 0.34 * 0.16 ** 2],
    [{ forma: 'capsule' }, Math.PI * 0.0625 * 0.5 + (4 / 3) * Math.PI * 0.25 ** 3],
    [{ forma: 'rounded_box', raio: 0.1 }, 0.512 + 0.2 * 3 * 0.64 + Math.PI * 0.01 * 2.4 + (4 / 3) * Math.PI * 0.001],
    [{ forma: 'lathe', perfil: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]] }, Math.PI * 0.25],
  ];
  for (const [o, v] of curvos) {
    let erroAntes = Infinity;
    for (const detalhe of ['baixo', 'medio', 'alto', 'ultra']) {
      const ob = uma({ ...o, detalhe });
      assert.ok(ob.fechado && fechadaECoerente(ob), o.forma + ' ' + detalhe);
      const erro = Math.abs(volume(ob) - v) / v;
      assert.ok(volume(ob) > 0, o.forma + ' ' + detalhe + ': faces para dentro');
      assert.ok(erro < erroAntes, o.forma + ' ' + detalhe + ': mais detalhe precisa chegar mais perto');
      erroAntes = erro;
    }
    assert.ok(erroAntes < 0.01, o.forma + ' no ultra erra ' + (erroAntes * 100).toFixed(2) + '%');
  }
  // o plano e um vaso sem tampa são abertos: aparecem dos dois lados
  for (const o of [{ forma: 'plane' }, { forma: 'lathe', perfil: [[0, 0], [0.3, 0], [0.35, 0.5], [0.2, 1]] }]) {
    const ob = uma(o);
    assert.equal(ob.fechado, false, o.forma);
    assert.equal(ob.duplaFace, true, o.forma);
  }
});

test('normais: o cubo e a borda do cilindro ficam com quina, a esfera fica lisa e suavizar 0 deixa facetado', () => {
  const normalDe = (o, v) => [o.vertNor[3 * v], o.vertNor[3 * v + 1], o.vertNor[3 * v + 2]];
  const cubo = uma({ forma: 'cube' });
  assert.equal(cubo.vertPos.length, 24, 'cada canto do cubo tem três normais (uma por face)');
  for (let v = 0; v < 24; v++) assert.equal(normalDe(cubo, v).filter((c) => Math.abs(Math.abs(c) - 1) < 1e-6).length, 1);
  // antes, a tampa e o lado do cilindro dividiam o vértice e a borda saía "inchada" (normal na diagonal)
  const cil = uma({ forma: 'cylinder' });
  let naBorda = 0;
  for (let v = 0; v < cil.vertPos.length; v++) {
    const y = cil.pos[3 * cil.vertPos[v] + 1], n = normalDe(cil, v);
    if (Math.abs(Math.abs(y) - 0.5) > 1e-9 || Math.hypot(cil.pos[3 * cil.vertPos[v]], cil.pos[3 * cil.vertPos[v] + 2]) < 0.4) continue;
    naBorda++;
    assert.ok(Math.abs(Math.abs(n[1]) - 1) < 1e-6 || Math.abs(n[1]) < 1e-6, 'normal da borda na diagonal: ' + n);
  }
  assert.equal(naBorda, 4 * 24, 'cada vértice da borda tem a normal da tampa e a do lado');
  const esfera = uma({ forma: 'sphere' });
  for (let v = 0; v < esfera.vertPos.length; v++) {
    const q = 3 * esfera.vertPos[v], p = [esfera.pos[q], esfera.pos[q + 1], esfera.pos[q + 2]], l = Math.hypot(...p), n = normalDe(esfera, v);
    assert.ok((p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / l > 0.99, 'a esfera precisa ficar lisa');
  }
  assert.equal(esfera.vertPos.length, esfera.pos.length / 3, 'lisa: um vértice do arquivo por ponto');
  const facetada = uma({ forma: 'sphere', suavizar: 0 });
  assert.ok(facetada.vertPos.length > 3 * esfera.vertPos.length, 'facetada: cada face com a própria normal');
  for (let f = 0; f < facetada.cantos.length / 3; f++) {
    for (let k = 0; k < 3; k++) {
      const n = normalDe(facetada, facetada.cantos[3 * f + k]);
      assert.ok(n[0] * facetada.faceN[3 * f] + n[1] * facetada.faceN[3 * f + 1] + n[2] * facetada.faceN[3 * f + 2] > 0.9999);
    }
  }
  // lados: a pirâmide (4) e o sextavado (6) ficam com quinas; o cilindro de 24 lados continua liso
  for (const [o, quina] of [[{ forma: 'cone', lados: 4 }, true], [{ forma: 'cylinder', lados: 6 }, true], [{ forma: 'cylinder', lados: 24 }, false]]) {
    const ob = uma(o);
    let todasDaFace = true;
    for (let f = 0; f < ob.cantos.length / 3; f++) {
      for (let k = 0; k < 3; k++) {
        const n = normalDe(ob, ob.cantos[3 * f + k]);
        if (n[0] * ob.faceN[3 * f] + n[1] * ob.faceN[3 * f + 1] + n[2] * ob.faceN[3 * f + 2] < 0.9999) todasDaFace = false;
      }
    }
    assert.equal(todasDaFace, quina, JSON.stringify(o));
  }
  assert.equal(uma({ forma: 'cone', lados: 4 }).tri.length / 3, 8, 'pirâmide: 4 lados e a base');
});

test('a malha escrita à mão com faces viradas ao contrário sai coerente e com volume positivo', () => {
  const vertices = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
  // um cubo com metade das faces no sentido errado (e uma repetida, que sai)
  const faces = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5],[4,5,6,7]];
  for (const lista of [faces, faces.map((f) => f.slice().reverse())]) {
    const o = uma({ forma: 'mesh', vertices, faces: lista });
    assert.ok(o.fechado && fechadaECoerente(o));
    assert.ok(Math.abs(volume(o) - 1) < 1e-12, 'volume ' + volume(o));
    assert.equal(o.vertPos.length, 24, 'as quinas da malha à mão também ficam certas');
  }
});

test('lathe e extrude: perfil descendo e contorno no sentido do relógio viram; contorno que se cruza é recusado', () => {
  const subindo = uma({ forma: 'lathe', perfil: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]] });
  const descendo = uma({ forma: 'lathe', perfil: [[0, 1], [0.5, 1], [0.5, 0], [0, 0]] });
  assert.ok(Math.abs(volume(subindo) - volume(descendo)) < 1e-12 && volume(descendo) > 0);
  // uma rosca pelo perfil (uma volta fechada, fora do eixo)
  const volta = [];
  for (let i = 0; i < 16; i++) volta.push([0.3 + 0.1 * Math.cos((i * Math.PI) / 8), 0.1 * Math.sin((i * Math.PI) / 8)]);
  for (const perfil of [[...volta, volta[0]], [...volta, volta[0]].reverse()]) {
    const rosca = uma({ forma: 'lathe', perfil });
    assert.ok(rosca.fechado && fechadaECoerente(rosca) && volume(rosca) > 0);
  }
  const horario = ENTRADAS.extrude.contorno.slice().reverse();
  const l = uma({ forma: 'extrude', contorno: horario, altura: 0.2 });
  assert.ok(l.fechado && Math.abs(volume(l) - 0.128) < 1e-9);
  // estrela côncava: área pela fórmula do laço
  const estrela = [];
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.2 : 0.5; estrela.push([r * Math.cos(a), r * Math.sin(a)]); }
  let area = 0;
  for (let i = 0; i < 10; i++) area += estrela[i][0] * estrela[(i + 1) % 10][1] - estrela[(i + 1) % 10][0] * estrela[i][1];
  const e = uma({ forma: 'extrude', contorno: estrela, altura: 0.1 });
  assert.ok(Math.abs(volume(e) - (Math.abs(area) / 2) * 0.1) < 1e-12);
  assert.throws(() => uma({ forma: 'extrude', contorno: [[0, 0], [1, 1], [1, 0], [0, 1]] }), /cruza ou encosta/);
  assert.throws(() => uma({ forma: 'extrude', contorno: [[0, 0], [1, 0], [0.5, 0], [0.5, 1]] }), /volta por cima/);
  assert.throws(() => uma({ forma: 'extrude', contorno: [[0, 0], [1, 0], [2, 0]] }), /3 pontos/);
  assert.throws(() => uma({ forma: 'extrude', contorno: Array.from({ length: model3d.MAX_CONTORNO + 1 }, (_, i) => [Math.cos(i), Math.sin(i)]) }), /contorno/);
  assert.throws(() => uma({ forma: 'lathe', perfil: Array.from({ length: model3d.MAX_PERFIL + 1 }, (_, i) => [1, i]) }), /perfil/);
  assert.throws(() => uma({ forma: 'lathe', perfil: [[-1, 0], [1, 1]] }), /fora do limite/);
});

test('capsule e rounded_box: as medidas são as da escala e as pontas não esticam', () => {
  const caixa = (o) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < o.pos.length; j++) { min[j % 3] = Math.min(min[j % 3], o.pos[j]); max[j % 3] = Math.max(max[j % 3], o.pos[j]); }
    return [0, 1, 2].map((k) => max[k] - min[k]);
  };
  const cap = uma({ forma: 'capsule', escala: [0.4, 2, 0.4], detalhe: 'alto' });
  caixa(cap).forEach((m, k) => assert.ok(Math.abs(m - [0.4, 2, 0.4][k]) < 1e-9));
  for (let j = 0; j < cap.pos.length; j += 3) {
    if (cap.pos[j + 1] <= 0.8) continue; // a ponta de cima: meia esfera de raio 0,2 em volta de (0, 0,8, 0)
    assert.ok(Math.abs(Math.hypot(cap.pos[j], cap.pos[j + 1] - 0.8, cap.pos[j + 2]) - 0.2) < 1e-9);
  }
  const placa = uma({ forma: 'rounded_box', escala: [2, 0.2, 1], raio: 0.05 });
  caixa(placa).forEach((m, k) => assert.ok(Math.abs(m - [2, 0.2, 1][k]) < 1e-9));
  for (let j = 0; j < placa.pos.length; j += 3) {
    const d = [Math.max(0, Math.abs(placa.pos[j]) - 0.95), Math.max(0, Math.abs(placa.pos[j + 1]) - 0.05), Math.max(0, Math.abs(placa.pos[j + 2]) - 0.45)];
    const l = Math.hypot(...d);
    assert.ok(Math.abs(l - 0.05) < 1e-9, 'todo ponto fica a 0,05 do miolo (as quinas são de raio 0,05)');
  }
  // um raio maior que a metade da menor medida vira a metade (sem erro e sem sair da caixa)
  caixa(uma({ forma: 'rounded_box', escala: [1, 0.2, 1], raio: 5 })).forEach((m, k) => assert.ok(Math.abs(m - [1, 0.2, 1][k]) < 1e-9));
});

test('GLB: materiais PBR, cor linear, vidro, emissão e os dados batem com o que o validador do glTF confere', () => {
  const dir = tmp();
  const r = model3d.createModel({ output: path.join(dir, 'materiais.glb'), objects: [
    { forma: 'cube', cor: '#336699' },
    { forma: 'sphere', material: 'ouro', posicao: [2, 0, 0] },
    { forma: 'sphere', material: 'vidro', posicao: [4, 0, 0] },
    { forma: 'cylinder', material: 'luz', cor: '#66E0FF', posicao: [6, 0, 0] },
    { forma: 'plane', metal: 0.5, rugosidade: 0.2, emissao: '#FF0000', opacidade: 1, posicao: [0, -1, 0], escala: [10, 1, 4] },
  ] });
  const g = lerGlb(fs.readFileSync(r.arquivo));
  const m = g.doc.materials;
  const lin = (c) => ((c / 255 + 0.055) / 1.055) ** 2.4;
  m[0].pbrMetallicRoughness.baseColorFactor.slice(0, 3).forEach((c, k) => assert.ok(Math.abs(c - lin([0x33, 0x66, 0x99][k])) < 1e-4));
  assert.deepEqual([m[1].pbrMetallicRoughness.metallicFactor, m[1].pbrMetallicRoughness.roughnessFactor], [1, 0.25]);
  assert.equal(m[2].alphaMode, 'BLEND');
  assert.equal(m[2].pbrMetallicRoughness.baseColorFactor[3], 0.2);
  assert.ok(m[3].emissiveFactor && m[3].emissiveFactor[2] > 0.7, 'a luz emite a própria cor');
  assert.deepEqual([m[4].pbrMetallicRoughness.metallicFactor, m[4].pbrMetallicRoughness.roughnessFactor], [0.5, 0.2]);
  assert.deepEqual(m[4].emissiveFactor, [1, 0, 0]);
  assert.equal(m[4].doubleSided, true);
  assert.equal(m[0].doubleSided, undefined, 'peça fechada: um lado só');
  for (const v of g.doc.bufferViews) assert.equal(v.byteOffset % 4, 0);
  for (const malha of g.doc.meshes) {
    const pr = malha.primitives[0], aPos = g.doc.accessors[pr.attributes.POSITION];
    const P = dadosDoAcessor(g, pr.attributes.POSITION), N = dadosDoAcessor(g, pr.attributes.NORMAL), I = dadosDoAcessor(g, pr.indices);
    // o mínimo e o máximo declarados são os do float32 gravado (o GLB antigo errava isso e a normal dos polos)
    for (let k = 0; k < 3; k++) {
      const col = P.filter((_, j) => j % 3 === k);
      assert.equal(aPos.min[k], Math.min(...col));
      assert.equal(aPos.max[k], Math.max(...col));
    }
    for (let j = 0; j < N.length; j += 3) assert.ok(Math.abs(Math.hypot(N[j], N[j + 1], N[j + 2]) - 1) < 1e-5);
    assert.ok(I.every((i) => i < aPos.count));
    assert.equal(g.doc.accessors[pr.indices].componentType, 5123, 'poucos vértices: índices de 16 bits');
    assert.equal(g.doc.accessors[pr.indices].max[0], Math.max(...I));
    assert.equal(g.doc.accessors[pr.indices].min[0], 0);
  }
});

test('OBJ com vn e faces v//vn, MTL com Pr, Pm, Ke e d, e STL fechado (cada aresta em duas faces)', () => {
  const dir = tmp();
  const r = model3d.createModel({ format: 'obj', output: path.join(dir, 'pecas.obj'), objects: [
    { forma: 'cube', material: 'ouro' }, { forma: 'sphere', material: 'vidro', posicao: [2, 0, 0] },
  ] });
  const linhas = fs.readFileSync(r.arquivo, 'utf8').split('\n');
  const v = linhas.filter((l) => l.startsWith('v ')).length, vn = linhas.filter((l) => l.startsWith('vn ')).length;
  const cena = model3d.buildScene({ objects: [{ forma: 'cube' }, { forma: 'sphere', posicao: [2, 0, 0] }] });
  assert.equal(v, cena.objects.reduce((s, o) => s + o.pos.length / 3, 0), 'um "v" por ponto soldado');
  assert.equal(vn, cena.vertices, 'um "vn" por normal de vértice');
  for (const l of linhas.filter((x) => x.startsWith('f '))) {
    const refs = l.slice(2).split(' ');
    assert.equal(refs.length, 3);
    for (const ref of refs) {
      const [a, b] = ref.split('//').map(Number);
      assert.ok(a >= 1 && a <= v && b >= 1 && b <= vn, ref);
    }
  }
  const mtl = fs.readFileSync(path.join(dir, 'pecas.mtl'), 'utf8');
  assert.match(mtl, /newmtl material_1\nKd [\d. ]+\nKa 0 0 0\nKs [\d. ]+\nNs 563\nPr 0\.25\nPm 1\nKe 0 0 0\nd 1\nillum 2/);
  assert.match(mtl, /newmtl material_2[\s\S]*Pm 0\n[\s\S]*d 0\.2\n/);
  const stl = model3d.createModel({ format: 'stl', output: path.join(dir, 'esfera.stl'), objects: [{ forma: 'sphere', detalhe: 'alto' }] });
  const vertices = fs.readFileSync(stl.arquivo, 'utf8').split('\n').filter((l) => l.startsWith('   vertex ')).map((l) => l.trim().slice(7));
  const arestas = new Map();
  for (let f = 0; f < vertices.length; f += 3) {
    for (let k = 0; k < 3; k++) {
      const a = vertices[f + k], b = vertices[f + (k + 1) % 3], chave = a < b ? a + '|' + b : b + '|' + a;
      arestas.set(chave, (arestas.get(chave) || 0) + 1);
    }
  }
  assert.ok([...arestas.values()].every((n) => n === 2), 'o STL da esfera fecha (pronto para fatiar)');
});

test('prévia: PNG com as quatro vistas, a cor da peça aparece, o fundo fica claro e o vidro deixa ver o que está atrás', () => {
  const dir = tmp();
  const r = model3d.createModel({ previa: true, output: path.join(dir, 'caixa.glb'), objects: [
    { forma: 'rounded_box', cor: '#CC2222', material: 'fosco', escala: [1, 1, 1] },
    { forma: 'sphere', material: 'vidro', posicao: [0, 0, 1.2], escala: [0.8, 0.8, 0.8] },
  ] });
  assert.match(r.previa, /caixa-previa\.png$/);
  const img = lerPng(fs.readFileSync(r.previa));
  assert.deepEqual([img.w, img.h], [1024, 1024]);
  const vermelho = ([cr, cg, cb]) => cr > cg + 60 && cr > cb + 60;
  // pelo vidro a caixa continua vermelha (mais clara, com o reflexo); um vidro leitoso, que escondia a caixa, dava 221,210,213
  const avermelhado = ([cr, cg, cb]) => cr > cg + 40 && cr > cb + 40;
  // cada vista tem a caixa vermelha (no LADO, a caixa aparece atrás do vidro)
  for (const [ox, oy] of [[0, 0], [512, 0], [0, 512], [512, 512]]) {
    let n = 0;
    for (let y = oy + 60; y < oy + 500; y += 4) for (let x = ox + 20; x < ox + 500; x += 4) if (vermelho(img.cor(x, y))) n++;
    assert.ok(n > 500, 'a vista em ' + ox + ',' + oy + ' precisa mostrar a peça (' + n + ')');
  }
  // de frente, o vidro fica na frente da caixa e a caixa continua vermelha atrás dele
  assert.ok(avermelhado(img.cor(512 + 256, 256)), 'pelo vidro: ' + img.cor(512 + 256, 256));
  // o canto da vista é fundo claro, e o nome da vista está escrito
  assert.ok(img.cor(500, 500).every((c) => c > 200));
  let escuros = 0;
  for (let y = 10; y < 24; y++) for (let x = 10; x < 140; x++) if (img.cor(x, y).every((c) => c < 120)) escuros++;
  assert.ok(escuros > 60, 'o nome PERSPECTIVA');
  // sem prévia, nada de PNG
  const sem = model3d.createModel({ output: path.join(dir, 'outra.glb'), objects: [{ forma: 'cube' }] });
  assert.equal(sem.previa, null);
  assert.ok(!fs.existsSync(path.join(dir, 'outra-previa.png')));
});

const lumDe = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test('prévia (v0.95.0): a sombra cai no chão e no que olha para cima, nunca na própria peça; de frente e de lado não há chão', () => {
  const previa = require('../src/model3dPrevia');
  // um chão de 4x4 no próprio modelo e uma caixa (apoiada nele ou solta no ar); a luz da sombra vem de cima, da esquerda
  // e de trás. De CIMA (vista ortográfica): 102,4 pixels por metro, x para a direita e z para baixo, o centro em (768, 768)
  const deCima = (altura) => {
    const img = lerPng(previa.renderizarPrevia(model3d.buildScene({ objects: [
      { nome: 'chao', forma: 'plane', escala: [4, 1, 4], cor: '#DDDDDD', material: 'fosco' },
      { nome: 'caixa', forma: 'box', escala: [0.8, 0.8, 0.8], posicao: [0, altura, 0], cor: '#3366CC', material: 'fosco' },
    ] })).png);
    return (x, z) => lumDe(img.cor(Math.round(768 + 102.4 * x), Math.round(768 + 102.4 * z)));
  };
  const apoiada = deCima(0.4), solta = deCima(1);
  const longe = [apoiada(-1.5, -1.5), apoiada(1.5, -1.5), apoiada(-1.5, 1.5), apoiada(-1.2, 0)];
  assert.ok(Math.max(...longe) - Math.min(...longe) <= 2, 'longe da caixa o chão é igual (sem sombra de si mesmo): ' + longe);
  // a caixa apoiada faz a sombra forte no contato, à direita e para baixo dela (o chão é uma peça do modelo)
  assert.ok(apoiada(0.45, 0.2) < 0.92 * longe[0], 'a sombra no contato: ' + apoiada(0.45, 0.2) + ' x ' + longe[0]);
  // a caixa solta no ar faz a sombra mais clara ali e mais espalhada (a borda macia cresce com a altura)
  assert.ok(solta(0.45, 0.2) > apoiada(0.45, 0.2) + 2, 'a solta é mais clara no contato: ' + solta(0.45, 0.2));
  assert.ok(solta(0.65, 0.5) < 0.95 * longe[0], 'e chega mais longe: ' + solta(0.65, 0.5));
  assert.ok(apoiada(-0.65, -0.5) > longe[0] - 2 && solta(-0.65, -0.5) > longe[0] - 2, 'do lado da luz não há sombra');
  // a tampa da caixa não faz sombra em si mesma: igual de ponta a ponta
  const tampa = [];
  for (const x of [-0.3, 0, 0.3]) for (const z of [-0.3, 0, 0.3]) tampa.push(apoiada(x, z));
  assert.ok(Math.max(...tampa) - Math.min(...tampa) <= 2, 'a tampa da caixa fica igual: ' + tampa);

  // sem chão no modelo: a sombra cai no fundo (o chão do estúdio) na perspectiva e de cima, nunca de frente nem de lado
  const so = lerPng(previa.renderizarPrevia(model3d.buildScene({ objects: [
    { forma: 'box', escala: [1, 1, 1], posicao: [0, 0.5, 0], cor: '#3366CC', material: 'fosco' },
  ] })).png);
  // de CIMA a caixa de 1 m ocupa 409,6 pixels; à direita dela (o lado da sombra) o fundo é mais escuro que à esquerda
  const fundoDeCima = (x) => lumDe(so.cor(Math.round(768 + 409.6 * x), 809));
  assert.ok(fundoDeCima(0.55) < fundoDeCima(-0.55) - 5, 'a sombra no chão do estúdio: ' + fundoDeCima(0.55) + ' x ' + fundoDeCima(-0.55));
  // de FRENTE e de LADO o chão fica de perfil: o fundo dos dois lados da caixa é igual em cada linha
  for (const [ox, oy] of [[512, 0], [0, 512]]) {
    for (const y of [150, 300, 430]) {
      const e = lumDe(so.cor(ox + 25, oy + y)), d = lumDe(so.cor(ox + 487, oy + y));
      assert.ok(Math.abs(e - d) <= 1, `sem chão na vista em ${ox},${oy} (linha ${y}): ${e} x ${d}`);
    }
  }
});

test('prévia (v0.95.0): bordas lisas (9 amostras em linhas e colunas diferentes) e o nome de cada vista dentro dela', () => {
  const previa = require('../src/model3dPrevia');
  // uma caixa girada 12°: a borda de cima, de FRENTE, é uma reta quase deitada. Em cada coluna, onde a luz cruza o meio
  // do caminho entre o fundo e o escuro (interpolado entre os dois pixels); sem antisserrilhado essa posição anda em
  // degraus de um pixel (desvio de 0,29 px da reta), com 2x2 em grade (a v0.94.0) 0,17 px
  const img = lerPng(previa.renderizarPrevia(model3d.buildScene({ objects: [
    { forma: 'box', escala: [1.6, 1, 1], rotacao: [0, 0, 12], cor: '#3366CC', material: 'fosco' },
  ] })).png);
  const pontos = [];
  for (let x = 672; x < 872; x++) {
    const fundo = lumDe(img.cor(x, 20)), limite = fundo - 40;
    let y = 20;
    while (y < 480 && lumDe(img.cor(x, y)) >= limite) y++;
    assert.ok(y < 480, 'a borda aparece na coluna ' + x);
    const a0 = lumDe(img.cor(x, y - 1)), a1 = lumDe(img.cor(x, y));
    pontos.push([x, y - 1 + (a0 - limite) / (a0 - a1)]);
  }
  const n = pontos.length, mx = pontos.reduce((s, p) => s + p[0], 0) / n, my = pontos.reduce((s, p) => s + p[1], 0) / n;
  let num = 0, den = 0;
  for (const [x, y] of pontos) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
  const b = num / den, desvio = Math.sqrt(pontos.reduce((s, [x, y]) => s + (y - (my + b * (x - mx))) ** 2, 0) / n);
  assert.ok(Math.abs(b + Math.tan((12 * Math.PI) / 180)) < 0.01, 'a borda tem a inclinação da caixa: ' + b);
  assert.ok(desvio < 0.14, 'a borda inclinada fica lisa (desvio da reta em pixels): ' + desvio);

  // numa prévia pequena (64 pixels por vista) "PERSPECTIVA" não cabe: ela para na linha entre as vistas, e o começo de
  // FRENTE (x 65 e 66) continua fundo claro
  const pequena = lerPng(previa.renderizarPrevia(model3d.buildScene({ objects: [{ forma: 'cube' }] }), { lado: 64 }).png);
  assert.deepEqual([pequena.w, pequena.h], [128, 128]);
  for (let y = 3; y <= 13; y++) {
    for (const x of [65, 66]) assert.ok(pequena.cor(x, y).every((c) => c > 150), `o nome da perspectiva invadiu FRENTE em ${x},${y}: ${pequena.cor(x, y)}`);
  }
  let letras = 0;
  for (let y = 5; y <= 11; y++) for (let x = 5; x < 63; x++) if (pequena.cor(x, y).every((c) => c < 120)) letras++;
  assert.ok(letras > 40, 'o nome continua escrito dentro da vista: ' + letras);
});

test('ferramenta: grava o modelo e a prévia, avisa o chat, a IA confere a prévia e nada é sobrescrito', async () => {
  const dir = tmp();
  const avisadas = [], perguntas = [];
  const parar = require('../src/midiaGerada').observar((f) => avisadas.push(path.basename(f)));
  const olhar = async (arquivo, pergunta, o) => { perguntas.push({ arquivo: path.basename(arquivo), pergunta, temSinal: !!(o && o.signal) }); return '- a perna da mesa\u0007 flutua\n'; };
  try {
    const args = { acao: 'gerar', prompt: 'mesa de madeira ⟦com⟧ 4 pernas', saida: path.join(dir, 'mesa.glb'), detalhe: 'alto', objetos: [
      { nome: 'tampo', forma: 'rounded_box', escala: [1.2, 0.05, 0.7], raio: 0.02, posicao: [0, 0.75, 0], material: 'madeira' },
      { nome: 'perna', forma: 'cylinder', escala: [0.05, 0.72, 0.05], posicao: [0.5, 0.36, 0.3], material: 'madeira' },
    ] };
    const r1 = await tool.execute('model3d', args, { olhar });
    assert.match(r1, /^Modelo 3D criado: .*mesa\.glb \| GLB \| 2 objetos/);
    assert.match(r1, /Tamanho: 1,2 × 0,775 × 0,7/);
    assert.match(r1, /Prévia: .*mesa-previa\.png/);
    assert.match(r1, /- a perna da mesa flutua/, 'a revisão volta limpa (sem o caractere de controle)');
    assert.deepEqual(avisadas, ['mesa-previa.png']);
    assert.equal(perguntas.length, 1);
    assert.equal(perguntas[0].arquivo, 'mesa-previa.png');
    assert.ok(perguntas[0].temSinal, 'o "Parar" corta a revisão');
    assert.match(perguntas[0].pergunta, /⟦mesa de madeira com 4 pernas⟧/, 'o pedido não fecha o trecho de dados');
    const r2 = await tool.execute('model3d', { ...args, conferir: false }, { olhar });
    assert.match(r2, /mesa-2\.glb/);
    assert.match(r2, /mesa-2-previa\.png/);
    assert.equal(perguntas.length, 1, 'conferir: false não pergunta ao modelo');
    const r3 = await tool.execute('model3d', { ...args, previa: false, formato: 'obj' }, { olhar });
    assert.match(r3, /mesa\.obj, .*mesa\.mtl \| OBJ/);
    assert.doesNotMatch(r3, /Prévia:/);
    assert.equal(perguntas.length, 1);
    const r4 = await tool.execute('model3d', { ...args, formato: 'stl' }, { olhar: async () => { throw new Error('sem chave'); } });
    assert.match(r4, /Não deu para olhar a prévia agora \(sem chave\)/);
    assert.match(r4, /O STL guarda só a forma/);
    // o OBJ e o STL pedidos com "mesa.glb" trocam a extensão (não viram "mesa.glb.obj"); a prévia do STL acha o nome livre
    assert.deepEqual(fs.readdirSync(dir).sort(), ['mesa-2-previa.png', 'mesa-2.glb', 'mesa-previa-2.png', 'mesa-previa.png', 'mesa.glb', 'mesa.mtl', 'mesa.obj', 'mesa.stl']);
    assert.match(model3d.uniquePath(path.join(dir, 'peca.v2'), 'obj'), /peca\.v2\.obj$/, 'outra extensão fica no nome');
  } finally { parar(); }
});

test('ferramenta: valores estranhos viram erro em português, sem travar nem derrubar', async () => {
  const dir = tmp();
  const t0 = Date.now();
  const casos = [
    [{ forma: { toString: 1 } }, /Forma não suportada: \(vazia\)/],
    [{ forma: 'cube', cor: { valueOf: 'x' } }, /Cor inválida no objeto 1/],
    [{ forma: 'cube', posicao: [{}, 0, 0] }, /fora do limite/],
    [{ forma: 'cube', material: '__proto__' }, /Material desconhecido/],
    [{ forma: 'cube', material: 'constructor' }, /Material desconhecido/],
    [{ forma: 'cube', detalhe: 'toString' }, /Detalhe inválido/],
    [{ forma: 'cube', lados: 3 }, null], // lados só vale para cylinder, cone e lathe: no cubo é ignorado
    [{ forma: 'cylinder', lados: 2 }, /lados do objeto 1 fora do limite/],
    [{ forma: 'cube', opacidade: 0 }, /opacidade do objeto 1 fora do limite/],
    [{ forma: 'cube', suavizar: 181 }, /suavizar do objeto 1 fora do limite/],
    [{ forma: 'lathe', perfil: [[0, 0], [0, 0]] }, /2 pontos diferentes/],
    [{ forma: 'lathe', perfil: [[0, 0], [0, 1]] }, /sem área/],
    [{ forma: 'extrude', contorno: [[0, 0], [1, 0], [1, 1]], altura: 'muito' }, /altura do objeto 1 fora do limite/],
  ];
  for (const [o, esperado] of casos) {
    const r = await tool.execute('model3d', { acao: 'gerar', prompt: 'teste', previa: false, saida: path.join(dir, 'x.glb'), objetos: [o] });
    if (esperado) assert.match(r, esperado, JSON.stringify(o));
    else assert.match(r, /^Modelo 3D criado/, JSON.stringify(o));
  }
  // um nome enorme não trava a limpeza do nome
  const nome = 'a' + '_'.repeat(200000);
  assert.equal(model3d.buildScene({ objects: [{ forma: 'cube', nome }] }).objects[0].name, 'a');
  assert.match(await tool.execute('model3d', { acao: 'gerar', prompt: 'x', saida: 'a\0b', objetos: [{ forma: 'cube' }] }), /caminho de saída inválido/);
  assert.match(await tool.execute('model3d', { acao: 'gerar', prompt: { a: 1 }, objetos: [{ forma: 'cube' }] }), /descreva o modelo/);
  // um campo de texto que chegou como lista ou objeto é erro (nunca o padrão calado, que gravaria outro arquivo)
  assert.match(await tool.execute('model3d', { acao: 'gerar', prompt: 'x', formato: ['glb'], saida: path.join(dir, 'y.glb'), previa: false, objetos: [{ forma: 'cube' }] }), /formato inválido/);
  assert.match(await tool.execute('model3d', { acao: 'gerar', prompt: 'x', saida: { caminho: 'z.glb' }, previa: false, objetos: [{ forma: 'cube' }] }), /caminho de saída inválido/);
  assert.ok(!fs.existsSync(path.join(dir, 'y.glb')) && !fs.existsSync(path.join(process.cwd(), 'modelo-3d.glb')));
  // uma cena grande demais é recusada pelo limite, não por falta de memória
  const muitas = Array.from({ length: 30 }, () => ({ forma: 'lathe', detalhe: 'ultra', perfil: Array.from({ length: 200 }, (_, i) => [0.5, i / 100]) }));
  assert.throws(() => model3d.buildScene({ objects: muitas }), /limite de geometria/);
  assert.ok(Date.now() - t0 < 20000, 'os casos estranhos terminam rápido');
});

test('worker: o prazo e o "Parar" cortam o modelo sem gravar nada', async () => {
  const { montarNoWorker } = require('../src/model3dTrabalho');
  const dir = tmp();
  const pedido = { objects: Array.from({ length: 20 }, (_, i) => ({ forma: 'sphere', detalhe: 'ultra', posicao: [i, 0, 0] })), format: 'glb', output: path.join(dir, 'lento.glb'), previa: path.join(dir, 'lento-previa.png') };
  await assert.rejects(montarNoWorker(pedido, { prazoMs: 1 }), /passou de 0 s e foi cortado/);
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 30);
  await assert.rejects(montarNoWorker(pedido, { signal: ctrl.signal }), (e) => e.parado === true);
  setTimeout(() => require('../src/emAndamento').interromperTodos(), 30);
  await assert.rejects(montarNoWorker(pedido), (e) => e.parado === true);
  await assert.rejects(montarNoWorker({ ...pedido, objects: [{ forma: 'cube', nome: () => 1 }] }), /não são dados/);
  const certo = await montarNoWorker({ ...pedido, objects: [{ forma: 'cube' }] });
  assert.deepEqual(certo.arquivos.map((a) => [path.basename(a.caminho), a.previa, a.bytes instanceof Uint8Array]), [['lento.glb', false, true], ['lento-previa.png', true, true]]);
  assert.deepEqual(fs.readdirSync(dir), [], 'o worker só calcula; quem chamou grava');
});
