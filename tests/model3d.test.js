'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const model3d = require('../src/model3d');
const tool = require('../src/tools/model3dTools');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-3d-'));
const scene = () => [
  { nome:'corpo', forma:'cube', escala:[2,1,1], cor:'#336699' },
  { nome:'topo', forma:'sphere', posicao:[0,1,0], escala:[0.5,0.5,0.5], cor:'#E0AA44' },
  { nome:'aro', forma:'torus', posicao:[0,-1,0] }
];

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
    const obj=forma==='mesh'
      ? {forma,vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],faces:[[0,1,2,3]]}
      : {forma};
    const o=model3d.buildScene({objects:[obj]}).objects[0];
    assert.ok(o.positions.length>=3);
    assert.ok(o.faces.length>=1);
    assert.ok(o.positions.flat().every(Number.isFinite));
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
