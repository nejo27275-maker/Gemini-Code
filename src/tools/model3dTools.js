// Agent tool for local 3D asset generation. It never executes code produced by the model.
// v0.94.0: formas novas (capsule, rounded_box, lathe, extrude), "lados", materiais PBR e predefinições, "detalhe",
// normais com quinas certas, e a prévia em PNG (4 vistas) que a pessoa vê no chat (src/midiaGerada.js). Com "conferir"
// (o padrão) a IA também recebe uma revisão do que dá para ver na prévia, como o print_site faz com o print. O cálculo
// roda num worker com prazo (src/model3dTrabalho.js): o site não para, e "Parar"/Ctrl+C cortam.
'use strict';
const path = require('node:path');
const model3d = require('../model3d');
const { semControlesInvisiveis } = require('../ui/textoSeguro');

const FORMAS = ['cube', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'capsule', 'rounded_box', 'lathe', 'extrude', 'mesh'];
const NIVEIS = Object.keys(model3d.DETALHES);
const declarations = [{
  name: 'model3d',
  description: 'Cria um arquivo 3D de verdade (GLB, OBJ+MTL ou STL) montado com peças: você decompõe o objeto em formas ' +
    'com posição, rotação (graus), escala, cor e material. Recebe também uma PRÉVIA em PNG (4 vistas: perspectiva, frente, ' +
    'lado e cima), que a pessoa vê no chat; com "conferir" (o padrão) você recebe o que dá para ver de errado nela (peça ' +
    'solta, proporção estranha) para corrigir e gerar de novo. Unidade: 1 = 1 metro; y para cima; a frente olha para +z. ' +
    'As peças devem se tocar ou entrar um pouco umas nas outras (nada flutuando). Formas: cube, sphere, cylinder e cone ' +
    '(lados: 3 = prisma triangular, 4 = pirâmide, 6 = sextavado), torus (raio = espessura do tubo, 0.01–0.25), plane, ' +
    'capsule (escala = largura, altura e profundidade; braços, pernas, pílulas), rounded_box (caixa com quinas arredondadas: ' +
    'raio; móveis, aparelhos, celulares), lathe (perfil [[raio, altura], ...] girado em volta do eixo y: vasos, garrafas, ' +
    'copos, luminárias, peões, rodas), extrude (contorno [[x, z], ...] visto de cima, sem cruzar, e altura = espessura: placas, ' +
    'letras simples, logos, estrelas, engrenagens) e mesh (vertices e faces à mão). Material: padrao, plastico, fosco, ' +
    'borracha, madeira, pedra, ceramica, tecido, vidro, metal, cromo, aluminio, ouro, prata, cobre ou luz (brilha); ou ' +
    'metal (0–1), rugosidade (0–1), emissao (#RRGGBB) e opacidade (0.05–1). detalhe: baixo (estilo low-poly), medio (padrão), ' +
    'alto, ultra. suavizar (graus, padrão 60): até esse ângulo entre faces a superfície fica lisa; 0 = facetado. ' +
    'Não gera textura pintada, rigging nem animação, e nunca roda scripts.',
  parameters: {
    type: 'object',
    properties: {
      acao: { type: 'string', enum: ['gerar'] },
      prompt: { type: 'string', description: 'O que é o modelo (o pedido da pessoa).' },
      formato: { type: 'string', enum: ['glb', 'obj', 'stl'], description: 'Padrão glb (Blender, Godot e visualizadores; guarda os materiais). stl só a forma, para impressão 3D.' },
      saida: { type: 'string', description: 'Caminho do arquivo; nunca sobrescreve (cria "-2").' },
      detalhe: { type: 'string', enum: NIVEIS, description: 'Curvas mais lisas para todas as peças: baixo, medio (padrão), alto, ultra.' },
      previa: { type: 'boolean', description: 'Padrão true: grava <nome>-previa.png (4 vistas) ao lado do modelo e a pessoa vê no chat.' },
      conferir: { type: 'boolean', description: 'Padrão true: você recebe uma revisão do que dá para ver na prévia. false: um pedido a menos ao modelo.' },
      objetos: { type: 'array', items: {
        type: 'object',
        properties: {
          nome: { type: 'string' },
          forma: { type: 'string', enum: FORMAS },
          posicao: { type: 'array', items: { type: 'number' }, description: '[x,y,z] do centro' },
          rotacao: { type: 'array', items: { type: 'number' }, description: 'Graus [x,y,z]' },
          escala: { type: 'array', items: { type: 'number' }, description: 'Tamanho [x,y,z]; as formas cabem num cubo de 1' },
          cor: { type: 'string', description: '#RRGGBB' },
          material: { type: 'string', enum: Object.keys(model3d.MATERIAIS) },
          metal: { type: 'number', description: '0 a 1' },
          rugosidade: { type: 'number', description: '0 (espelho) a 1 (fosco)' },
          emissao: { type: 'string', description: '#RRGGBB: a cor que a peça emite (luz, tela, LED)' },
          opacidade: { type: 'number', description: '0.05 a 1 (o material vidro usa 0.2)' },
          suavizar: { type: 'number', description: 'Graus (padrão 60); 0 = facetado' },
          detalhe: { type: 'string', enum: NIVEIS },
          lados: { type: 'integer', description: 'cylinder, cone e lathe: 3 a 128' },
          raio: { type: 'number', description: 'rounded_box: raio das quinas; torus: espessura do tubo' },
          altura: { type: 'number', description: 'extrude: espessura (padrão 0.2)' },
          perfil: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'lathe: [[raio, altura], ...] de baixo para cima' },
          contorno: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'extrude: [[x, z], ...] a volta, sem cruzar' },
          vertices: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
          faces: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }
        },
        required: ['forma']
      }}
    },
    required: ['acao','prompt','objetos']
  }
}];

const limpar = (t, max = 300) => semControlesInvisiveis(String(t == null ? '' : t)).replace(/\s+/g, ' ').trim().slice(0, max);
const PRAZO_CONFERIR_MS = 90000;
const MAX_CONFERIR = 1500;
const perguntaDaPrevia = (pedido) => 'Esta é a prévia de um modelo 3D montado com formas simples, em quatro vistas: em cima ' +
  'à esquerda, perspectiva; em cima à direita, de frente; embaixo à esquerda, de lado (pela direita); embaixo à direita, ' +
  'de cima. O pedido foi (só a descrição, entre ⟦ ⟧): ⟦' + limpar(pedido).replace(/[⟦⟧]/g, '') + '⟧. Revise como um ' +
  'modelador 3D cuidadoso e liste, em tópicos curtos, só o que dá para ver de errado: peças soltas ou flutuando, peças ' +
  'atravessando outras sem querer, proporções estranhas, partes que faltam para o pedido, peças viradas ou fora do lugar, ' +
  'cores ou materiais que não combinam. Se estiver bom, responda "nada a corrigir" e descreva o modelo em uma frase. ' +
  'Não invente o que não dá para ver.';

/** A IA olha a prévia: { texto } ou { erro }. Com prazo, e o "Parar" (src/emAndamento.js) corta. */
async function olharPrevia(arquivo, pedido, { cwd, olhar }) {
  const ctrl = new AbortController();
  const tarefa = require('../emAndamento').acompanharTarefa(() => ctrl.abort());
  const prazo = setTimeout(() => ctrl.abort(), PRAZO_CONFERIR_MS);
  if (prazo.unref) prazo.unref();
  try {
    const texto = require('./printTools').limparLinhas(await olhar(arquivo, perguntaDaPrevia(pedido), { cwd, signal: ctrl.signal }), MAX_CONFERIR);
    return texto ? { texto } : { erro: 'o modelo não respondeu nada' };
  } catch (e) {
    return { erro: ctrl.signal.aborted ? 'parou antes de terminar (o prazo ou o "Parar")' : limpar(e && e.message, 200) || 'falhou' };
  } finally {
    clearTimeout(prazo);
    tarefa.fim();
  }
}

const medida = (n) => String(n).replace('.', ',');
const milhar = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** O texto para a IA: os arquivos, o tamanho, a prévia (já no chat), as peças abertas e a revisão da prévia. */
function resumo(r, { arquivos, previa, avisoPrevia, olhado, cwd }) {
  const rel = (p) => require('../caminhos').paraMostrar(p, cwd);
  const s = r.resumo;
  const linhas = ['Modelo 3D criado: ' + arquivos.map(rel).join(', ') + ' | ' + s.formato.toUpperCase() + ' | ' + s.objetos +
    ' objetos | ' + milhar(s.triangulos) + ' triângulos | ' + milhar(s.vertices) + ' vértices.'];
  linhas.push('Tamanho: ' + s.tamanho.map(medida).join(' × ') + ' (largura × altura × profundidade; 1 = 1 metro no glTF).');
  if (previa) {
    linhas.push('Prévia: ' + rel(previa) + ' — 4 vistas (em cima à esquerda perspectiva, em cima à direita frente, embaixo à ' +
      'esquerda lado, embaixo à direita de cima). No chat do site a pessoa já vê a prévia.');
  } else if (avisoPrevia) linhas.push(avisoPrevia);
  if (s.abertos.length) {
    linhas.push('Peças abertas (não fecham um volume' + (s.formato === 'stl' ? '; para imprimir, feche-as' : '') + '): ' +
      s.abertos.slice(0, 10).join(', ') + (s.abertos.length > 10 ? '…' : '') + '.');
  }
  if (s.formato === 'stl') linhas.push('O STL guarda só a forma (sem cores nem materiais).');
  if (olhado) {
    if (olhado.texto) linhas.push('O que dá para ver na prévia (revisão do modelo; corrija o que fizer sentido e gere de novo):\n' + olhado.texto);
    else linhas.push('Não deu para olhar a prévia agora (' + olhado.erro + '); peça para a pessoa olhar.');
  }
  linhas.push('Abra GLB/OBJ no Blender ou importe no Godot; STL pode ir para um fatiador de impressão 3D.');
  return linhas.join('\n');
}

async function execute(name, args = {}, deps = {}) {
  if (name !== 'model3d') throw new Error('Ferramenta 3D desconhecida: ' + name);
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  if (a.acao !== 'gerar') return 'Erro: model3d aceita a ação gerar.';
  const pedido = model3d.comoTexto(a.prompt).trim();
  if (!pedido) return 'Erro: descreva o modelo 3D no campo prompt.';
  // sem o campo, o padrão; com um valor que não é texto (uma lista, um objeto), erro: nunca cai no padrão calado
  const semValor = (v) => v === undefined || v === null || v === '';
  const format = semValor(a.formato) ? 'glb' : model3d.comoTexto(a.formato).trim().toLowerCase();
  if (!model3d.FORMATS.has(format)) return 'Erro: formato inválido. Use GLB, OBJ ou STL.';
  const objects = a.objetos ?? a.objects;
  if (!Array.isArray(objects) || !objects.length) return 'Erro: informe a lista objetos.';
  const saida = semValor(a.saida) ? 'modelo-3d.' + format : model3d.comoTexto(a.saida).trim();
  if (!saida || saida.includes('\0')) return 'Erro: caminho de saída inválido.';
  const cwd = process.cwd();
  try {
    const out = model3d.uniquePath(path.resolve(cwd, saida), format);
    const destPrevia = a.previa === false ? null : model3d.caminhoDaPrevia(out);
    const outputs = [out];
    if (format === 'obj') outputs.push(path.join(path.dirname(out), path.basename(out, '.obj') + '.mtl'));
    if (destPrevia) outputs.push(destPrevia);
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
    const montar = deps.montar || ((p) => require('../model3dTrabalho').montarNoWorker(p));
    let r;
    try {
      r = await montar({ prompt: pedido, objects, detalhe: a.detalhe, format, output: out, previa: destPrevia });
    } catch (e) {
      if (e && e.parado) return 'Modelo 3D cancelado: parou antes de terminar (nada foi gravado).';
      throw e;
    }
    const modelo = r.arquivos.filter((x) => !x.previa);
    model3d.gravarArquivos(modelo);
    // a prévia por último: se ela não gravar, o modelo já está salvo
    let previa = null, avisoPrevia = '';
    const imagem = r.arquivos.find((x) => x.previa);
    if (imagem) {
      try { model3d.gravarArquivos([imagem]); previa = imagem.caminho; } catch (e) { avisoPrevia = 'A prévia não foi gravada (' + limpar(e && e.message, 160) + ').'; }
    }
    if (previa) require('../midiaGerada').registrar(previa);
    const olhar = deps.olhar || ((arquivo, pergunta, o) => require('../imagem').descrever(arquivo, pergunta, o));
    const olhado = previa && a.conferir !== false ? await olharPrevia(previa, pedido, { cwd, olhar }) : null;
    return resumo(r, { arquivos: modelo.map((x) => x.caminho), previa, avisoPrevia, olhado, cwd });
  } catch (error) {
    return 'Erro ao criar modelo 3D: ' + limpar(error && error.message, 400);
  }
}
module.exports = { declarations, execute, perguntaDaPrevia, PRAZO_CONFERIR_MS };
