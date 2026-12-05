// Agent tool for local 3D asset generation. It never executes code produced by the model.
'use strict';
const path = require('node:path');
const model3d = require('../model3d');
const declarations = [{
  name: 'model3d',
  description: 'Cria um arquivo 3D real a partir de uma descrição. O agente decompõe o modelo em componentes geométricos com forma, posição, rotação, escala e cor. Exporta GLB, OBJ+MTL ou STL. Formas: cube, sphere, cylinder, cone, torus, plane e mesh personalizada com vertices/faces. Não gera imagem 2D nem executa scripts.',
  parameters: {
    type: 'object',
    properties: {
      acao: { type: 'string', enum: ['gerar'] },
      prompt: { type: 'string', description: 'Descrição do objeto e dos componentes.' },
      formato: { type: 'string', enum: ['glb', 'obj', 'stl'] },
      saida: { type: 'string', description: 'Caminho do arquivo; nunca sobrescreve.' },
      objetos: { type: 'array', items: {
        type: 'object',
        properties: {
          nome: { type: 'string' },
          forma: { type: 'string', enum: ['cube','sphere','cylinder','cone','torus','plane','mesh'] },
          posicao: { type: 'array', items: { type: 'number' }, description: '[x,y,z]' },
          rotacao: { type: 'array', items: { type: 'number' }, description: 'Graus [x,y,z]' },
          escala: { type: 'array', items: { type: 'number' } },
          cor: { type: 'string', description: '#RRGGBB' },
          vertices: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
          faces: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }
        },
        required: ['forma']
      }}
    },
    required: ['acao','prompt','objetos']
  }
}];

async function execute(name, args = {}, deps = {}) {
  if (name !== 'model3d') throw new Error('Ferramenta 3D desconhecida: ' + name);
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  if (a.acao !== 'gerar') return 'Erro: model3d aceita a ação gerar.';
  if (!String(a.prompt || '').trim()) return 'Erro: descreva o modelo 3D no campo prompt.';
  const format = String(a.formato || 'glb').toLowerCase();
  if (!model3d.FORMATS.has(format)) return 'Erro: formato inválido. Use GLB, OBJ ou STL.';
  const objects = a.objetos || a.objects;
  if (!Array.isArray(objects) || !objects.length) return 'Erro: informe a lista objetos.';
  try {
    const out = model3d.uniquePath(path.resolve(process.cwd(), String(a.saida || ('modelo-3d.' + format))), format);
    const outputs = [out];
    if (format === 'obj') outputs.push(path.join(path.dirname(out), path.basename(out, '.obj') + '.mtl'));
    const guards = require('./protectedPaths');
    if (outputs.some(p => guards.isProtected(p) || guards.isSecret(p) || guards.isProtected(path.dirname(p)) || guards.isSecret(path.dirname(p)))) {
      return 'Erro: o destino está em uma área protegida do Gemini Code.';
    }
    for (const p of outputs) {
      const blocked = guards.foraDoProjetoParaConvidado(p);
      if (blocked) return blocked;
    }
    const denied = await guards.confirmarForaDaArea(outputs, { perguntar: deps.ask });
    if (denied) return denied;
    const result = model3d.createModel({ prompt: a.prompt, objects, format, output: out });
    return 'Modelo 3D criado: ' + result.arquivos.map(p => path.relative(process.cwd(), p) || p).join(', ') +
      ' | ' + format.toUpperCase() + ' | ' + result.objetos + ' objetos | ' + result.triangulos +
      ' triângulos. Abra GLB/OBJ no Blender ou importe no Godot; STL pode ir para um fatiador de impressão 3D.';
  } catch (error) {
    return 'Erro ao criar modelo 3D: ' + error.message;
  }
}
module.exports = { declarations, execute };
