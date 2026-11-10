// Procedural 3D model exporter: GLB 2.0, OBJ/MTL and STL. No generated scripts are executed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const FORMATS = new Set(['glb', 'obj', 'stl']);
const SHAPES = new Set(['cube', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'mesh']);
const MAX_OBJECTS = 80, MAX_TRIANGLES = 40000, MAX_VERTICES = 20000;
const clampNum = (v, label, min = -10000, max = 10000) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(label + ' fora do limite permitido.');
  return n;
};
function vec(v, fallback, label, positive = false) {
  const a = v == null ? fallback : v;
  if (!Array.isArray(a) || a.length !== 3) throw new Error(label + ' precisa ter [x,y,z].');
  return a.map((n, i) => clampNum(n, label + '[' + i + ']', positive ? 0.001 : -10000, positive ? 1000 : 10000));
}
function color(value) {
  const s = String(value || '#8AA8C8');
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) throw new Error('Cor inválida: use #RRGGBB.');
  return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
}
function nameOf(value, fallback) {
  const s = String(value || fallback).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, 60);
  return s || fallback;
}
function geometry(shape, input, index) {
  const p = [], f = [];
  const add = (v) => { const id = p.length; p.push(v); return id; };
  const tri = (a, b, c) => f.push([a, b, c]);
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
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
    if (!Array.isArray(input.vertices) || input.vertices.length < 3 || input.vertices.length > MAX_VERTICES ||
        !Array.isArray(input.faces) || !input.faces.length || input.faces.length > MAX_TRIANGLES) {
      throw new Error('Objeto ' + (index + 1) + ': malha requer 3..' + MAX_VERTICES + ' vértices e ao menos uma face.');
    }
    for (const v of input.vertices) p.push(vec(v, null, 'Vértice', false));
    for (const face of input.faces) {
      if (!Array.isArray(face) || face.length < 3 || face.length > 32) throw new Error('Face personalizada inválida.');
      const ids = face.map(n => {
        if (!Number.isInteger(n) || n < 0 || n >= p.length) throw new Error('Índice de face fora da malha.');
        return n;
      });
      for (let k = 1; k < ids.length - 1; k++) tri(ids[0], ids[k], ids[k + 1]);
    }
  } else if (shape === 'sphere') {
    const rings = 12, seg = 24;
    for (let r = 0; r <= rings; r++) {
      const a = Math.PI * r / rings;
      for (let s = 0; s <= seg; s++) {
        const b = Math.PI * 2 * s / seg;
        p.push([0.5 * Math.sin(a) * Math.cos(b), 0.5 * Math.cos(a), 0.5 * Math.sin(a) * Math.sin(b)]);
      }
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
      const a = r * (seg + 1) + s, b = a + seg + 1;
      if (r > 0) tri(a, b, a + 1);
      if (r < rings - 1) tri(a + 1, b, b + 1);
    }
  } else if (shape === 'cylinder' || shape === 'cone') {
    const seg = 24, bottom = [], top = [];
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
        const n = (s + 1) % seg;
        quad(bottom[s], top[s], top[n], bottom[n]);
      }
      const tc = add([0, 0.5, 0]);
      for (let s = 0; s < seg; s++) tri(top[s], tc, top[(s + 1) % seg]);
    }
    const bc = add([0, -0.5, 0]);
    for (let s = 0; s < seg; s++) tri(bc, bottom[(s + 1) % seg], bottom[s]);
  } else if (shape === 'torus') {
    const major = 24, minor = 10, R = 0.34, r = 0.16;
    for (let u = 0; u <= major; u++) for (let v = 0; v <= minor; v++) {
      const a = Math.PI * 2 * u / major, b = Math.PI * 2 * v / minor, q = R + r * Math.cos(b);
      p.push([q * Math.cos(a), r * Math.sin(b), q * Math.sin(a)]);
    }
    for (let u = 0; u < major; u++) for (let v = 0; v < minor; v++) {
      const a = u * (minor + 1) + v, b = a + minor + 1;
      quad(a, a + 1, b + 1, b);
    }
  }
  if (!p.length || !f.length) throw new Error('A geometria ' + shape + ' não produziu faces.');
  return { positions: p, faces: f };
}
function transform(v, scale, rot, pos) {
  let [x, y, z] = [v[0] * scale[0], v[1] * scale[1], v[2] * scale[2]];
  const [rx, ry, rz] = rot.map(n => n * Math.PI / 180);
  let c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y*c-z*s, y*s+z*c];
  c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x*c+z*s, -x*s+z*c];
  c = Math.cos(rz); s = Math.sin(rz); [x, y] = [x*c-y*s, x*s+y*c];
  return [x + pos[0], y + pos[1], z + pos[2]];
}
function normal(a, b, c) {
  const ab = b.map((n, i) => n - a[i]), ac = c.map((n, i) => n - a[i]);
  const v = [ab[1]*ac[2]-ab[2]*ac[1], ab[2]*ac[0]-ab[0]*ac[2], ab[0]*ac[1]-ab[1]*ac[0]];
  const l = Math.hypot(...v) || 1;
  return v.map(n => n / l);
}
function buildScene({ prompt, objects }) {
  if (!Array.isArray(objects) || objects.length < 1 || objects.length > MAX_OBJECTS) throw new Error('A cena precisa ter de 1 a ' + MAX_OBJECTS + ' objetos.');
  let triangles = 0, vertices = 0;
  const built = objects.map((o, i) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Objeto ' + (i + 1) + ' inválido.');
    const shape = String(o.forma || o.shape || 'cube').toLowerCase();
    if (!SHAPES.has(shape)) throw new Error('Forma não suportada: ' + shape);
    const pos = vec(o.posicao ?? o.position, [0,0,0], 'Posição');
    const rot = vec(o.rotacao ?? o.rotation, [0,0,0], 'Rotação');
    const scale = vec(o.escala ?? o.scale, [1,1,1], 'Escala', true);
    const raw = geometry(shape, o, i);
    const points = raw.positions.map(v => transform(v, scale, rot, pos));
    vertices += points.length; triangles += raw.faces.length;
    if (vertices > MAX_VERTICES || triangles > MAX_TRIANGLES) throw new Error('A cena ultrapassa o limite de geometria.');
    const normals = new Array(points.length).fill(0).map(() => [0,0,0]);
    for (const face of raw.faces) {
      const n = normal(points[face[0]], points[face[1]], points[face[2]]);
      for (const id of face) for (let k = 0; k < 3; k++) normals[id][k] += n[k];
    }
    const unit = normals.map(v => { const l = Math.hypot(...v) || 1; return v.map(n => n/l); });
    return { name: nameOf(o.nome || o.name, 'objeto_' + (i+1)), shape, color: color(o.cor || o.color), positions: points, normals: unit, faces: raw.faces };
  });
  return { prompt: String(prompt || '').trim().slice(0, 1000), objects: built, triangles, vertices };
}
function align4(n) { return (n + 3) & ~3; }
function glb(scene) {
  const binParts = [], views = [], accessors = [];
  let offset = 0;
  const push = (buffer, target) => {
    const pad = Buffer.alloc(align4(buffer.length) - buffer.length);
    const data = Buffer.concat([buffer, pad]);
    const view = views.length;
    views.push({ buffer: 0, byteOffset: offset, byteLength: buffer.length, target });
    binParts.push(data); offset += data.length;
    return view;
  };
  const f32 = arr => { const b = Buffer.alloc(arr.length * 4); arr.forEach((n, i) => b.writeFloatLE(n, i*4)); return b; };
  const u32 = arr => { const b = Buffer.alloc(arr.length * 4); arr.forEach((n, i) => b.writeUInt32LE(n, i*4)); return b; };
  const meshes = [], nodes = [], materials = [];
  scene.objects.forEach((o, i) => {
    const flat = o.positions.flat(), norm = o.normals.flat(), idx = o.faces.flat();
    const bPos = push(f32(flat), 34962), bNor = push(f32(norm), 34962), bIdx = push(u32(idx), 34963);
    const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    for (const p of o.positions) for (let k=0;k<3;k++) { min[k]=Math.min(min[k],p[k]); max[k]=Math.max(max[k],p[k]); }
    const aPos = accessors.length; accessors.push({ bufferView:bPos, componentType:5126, count:o.positions.length, type:'VEC3', min, max });
    const aNor = accessors.length; accessors.push({ bufferView:bNor, componentType:5126, count:o.normals.length, type:'VEC3' });
    let maxIndex = 0; for (const value of idx) if (value > maxIndex) maxIndex = value;
    const aIdx = accessors.length; accessors.push({ bufferView:bIdx, componentType:5125, count:idx.length, type:'SCALAR', min:[0], max:[maxIndex] });
    materials.push({ name:'material_'+(i+1), pbrMetallicRoughness:{ baseColorFactor:[...o.color,1], metallicFactor:0.05, roughnessFactor:0.8 } });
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
function objFiles(scene, out) {
  const base = path.basename(out, '.obj'), mtl = base + '.mtl';
  const lines = ['mtllib ' + mtl], mats = [];
  let offset = 1;
  scene.objects.forEach((o, i) => {
    const hex = o.color.map(v => Math.round(v * 255).toString(16).padStart(2,'0')).join('');
    lines.push('o ' + o.name, 'usemtl material_' + (i+1));
    for (const v of o.positions) lines.push('v ' + v.join(' '));
    for (const f of o.faces) lines.push('f ' + f.map(n => n + offset).join(' '));
    offset += o.positions.length;
    mats.push('newmtl material_' + (i+1), 'Kd ' + o.color.join(' '), 'Ka 0 0 0', 'Ks 0.05 0.05 0.05', 'Ns 16', '');
  });
  return [{ path:out, data:lines.join('\n')+'\n' }, { path:path.join(path.dirname(out),mtl), data:mats.join('\n') }];
}
function stlText(scene, solid) {
  const out = ['solid ' + solid];
  for (const o of scene.objects) for (const f of o.faces) {
    const a=o.positions[f[0]], b=o.positions[f[1]], c=o.positions[f[2]], n=normal(a,b,c);
    out.push(' facet normal '+n.join(' '), '  outer loop', '   vertex '+a.join(' '), '   vertex '+b.join(' '), '   vertex '+c.join(' '), '  endloop', ' endfacet');
  }
  out.push('endsolid ' + solid);
  return out.join('\n')+'\n';
}
function uniquePath(file, ext) {
  let target = path.resolve(file);
  if (path.extname(target).toLowerCase() !== '.'+ext) target += '.'+ext;
  const stem = target.slice(0, -(ext.length+1));
  for (let n=2; fs.existsSync(target) || (ext==='obj' && fs.existsSync(stem+'.mtl')); n++) target = stem+'-'+n+'.'+ext;
  return target;
}
function createModel({ prompt, objects, format='glb', output='modelo-3d.glb' } = {}) {
  const fmt = String(format).toLowerCase();
  if (!FORMATS.has(fmt)) throw new Error('Formato precisa ser glb, obj ou stl.');
  const scene = buildScene({ prompt, objects });
  const out = uniquePath(output, fmt);
  fs.mkdirSync(path.dirname(out), { recursive:true });
  const files = fmt==='glb' ? [{path:out,data:glb(scene)}]
    : fmt==='obj' ? objFiles(scene,out) : [{path:out,data:stlText(scene,path.basename(out,'.stl'))}];
  for (const file of files) fs.writeFileSync(file.path, file.data, { flag:'wx' });
  return { arquivo:out, arquivos:files.map(f=>f.path), formato:fmt, objetos:scene.objects.length, vertices:scene.vertices, triangulos:scene.triangles, bytes:files.reduce((n,f)=>n+Buffer.byteLength(f.data),0) };
}
module.exports = { FORMATS, SHAPES, MAX_OBJECTS, MAX_VERTICES, MAX_TRIANGLES, buildScene, createModel, uniquePath };
