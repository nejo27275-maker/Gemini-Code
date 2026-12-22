'use strict';
// v0.104.0: as ferramentas de criação (3D, música, vídeo) ligam no chat comum pelo que a pessoa pede, uma vez, e só
// sem lista de ferramentas (um aliado, um perfil, uma rotina e um subagente ficam como estão).
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-pelo-pedido-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
fs.writeFileSync(path.join(HOME, '.gemini-code', 'config.json'), JSON.stringify({ apiKey: 'K', model: 'gemini-3.6-flash', configVersion: 99 }));

const test = require('node:test');
const assert = require('node:assert/strict');
const tools = require('../src/tools');
const { runOnce } = require('../src/agent');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const nomes = async (lista) => (await tools.getAllDeclarations(lista)).map((d) => d.name);

test('o pedido liga só a ferramenta que ele cita, e só uma vez', async () => {
  assert.equal((await nomes()).includes('model3d'), false, 'o chat comum começa leve');
  assert.deepEqual(tools.ligarPeloPedido('oi, tudo bem?'), []);
  assert.deepEqual(tools.ligarPeloPedido('qual é o 3º planeta?'), []);
  assert.deepEqual(tools.ligarPeloPedido('faz um modelo 3D de uma cadeira'), ['model3d']);
  assert.deepEqual(tools.ligarPeloPedido('quero o STL para imprimir'), [], 'já estava ligada');
  assert.ok((await nomes()).includes('model3d'));
  assert.deepEqual(tools.ligarPeloPedido('cria uma música animada e um vídeo curto'), ['musica', 'video']);
  const todas = await nomes();
  for (const n of ['model3d', 'musica', 'video']) assert.ok(todas.includes(n), n);
  for (const n of ['camera', 'telefone', 'saude_registrar', 'redes', 'computador']) assert.equal(todas.includes(n), false, n);
  // uma lista de ferramentas (aliado, perfil, rotina) continua mandando
  assert.deepEqual(await nomes(['read_file']), ['read_file']);
  for (const t of [undefined, null, {}, 3]) assert.deepEqual(tools.ligarPeloPedido(t), []);
});

test('o agente liga pelo pedido da pessoa, nunca com uma lista de ferramentas', async () => {
  const pedidos = [];
  const deps = {
    loadConfig: () => ({}),
    chatWithTools: async (a) => { pedidos.push(a.tools.map((d) => d.name)); return { text: () => 'ok', functionCalls: () => undefined }; },
    buildSystemInstruction: () => 's',
  };
  // com deps.getAllDeclarations (os testes), nada é ligado; aqui vale o de verdade
  await runOnce('cria um modelo 3d de um vaso', { deps, allowedTools: ['read_file'] });
  assert.deepEqual(pedidos[0], ['read_file']);
});
