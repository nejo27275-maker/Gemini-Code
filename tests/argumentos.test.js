'use strict';
// v0.45.1: argumentos de ferramenta vindos como texto JSON (llama.cpp, Ollama, OpenAI-compatível).
const test = require('node:test');
const assert = require('node:assert/strict');
const { lerArgumentos } = require('../src/providers/argumentos');
const tools = require('../src/tools');

test('JSON válido, objeto pronto e vazio', () => {
  assert.deepEqual(lerArgumentos('{"path":"a.txt"}'), { path: 'a.txt' });
  assert.deepEqual(lerArgumentos({ path: 'a.txt' }), { path: 'a.txt' });
  for (const v of [undefined, null, '', '   ']) assert.deepEqual(lerArgumentos(v), {});
});

test('erros comuns de modelo pequeno são consertados: vírgula sobrando e cerca ```json', () => {
  assert.deepEqual(lerArgumentos('{"path":"a.txt",}'), { path: 'a.txt' });
  assert.deepEqual(lerArgumentos('{"todos":[{"content":"x","status":"pending"},],}'), { todos: [{ content: 'x', status: 'pending' }] });
  assert.deepEqual(lerArgumentos('```json\n{"path":"a.txt"}\n```'), { path: 'a.txt' });
  assert.deepEqual(lerArgumentos('{"content":"a,}"}'), { content: 'a,}' }, 'JSON válido não é "consertado"');
});

test('o que não dá para ler vira um erro claro na ferramenta (e ela não roda)', async () => {
  const quebrado = lerArgumentos("{'path': 'a.txt'}");
  assert.equal(typeof quebrado.__argsInvalidos, 'string');
  assert.deepEqual(Object.keys(lerArgumentos('["a"]')), ['__argsInvalidos']);
  assert.deepEqual(Object.keys(lerArgumentos('"texto"')), ['__argsInvalidos']);
  const r = await tools.execute('read_file', quebrado);
  assert.match(r, /^Erro: os argumentos de read_file vieram em JSON inválido e a ferramenta não rodou/);
  assert.match(r, /Recebido: \{'path': 'a\.txt'\}/);
});

test('v0.90.0: um campo de texto ou número que veio como objeto, true/false ou lista (num número) não roda a ferramenta', async () => {
  const casos = [
    ['list_dir', { path: {} }, '"path" deve ser texto, mas veio um objeto'],
    ['adb', { acao: { x: 1 } }, '"acao" deve ser texto, mas veio um objeto'],
    ['browser', { acao: 'abrir', max_chars: [1] }, '"max_chars" deve ser um número inteiro, mas veio uma lista'],
    ['security_scan', { pasta: true }, '"pasta" deve ser texto, mas veio true'],
    ['godot', { acao: 'validar', projeto: false }, '"projeto" deve ser texto, mas veio false'],
  ];
  for (const [nome, args, texto] of casos) {
    const r = await tools.execute(nome, args, [nome]);
    assert.ok(r.startsWith(`Erro: ${texto}; a ferramenta ${nome} não rodou.`), `${nome}: ${r}`);
    assert.doesNotMatch(r, /\[object Object\]|must be of type/);
  }
  // o que já funcionava continua: um número num texto (a idade), uma lista num texto (os lances) e o JSON como objeto
  assert.match(await tools.execute('futebol', { acao: 'treino', categoria: 12, tema: 'posse' }, ['futebol']), /sub-13/);
  assert.match(await tools.execute('xadrez', { acao: 'analisar', lances: ['e4', 'e5'], tempo_ms: 200 }, ['xadrez']), /vez das brancas/);
  const fluxo = await tools.execute('automacao', { acao: 'validar', fluxo_json: { nome: 'x', nos: [] } }, ['automacao']);
  assert.match(fluxo, /pelo menos um nó/, 'o objeto virou o JSON dele e foi conferido como automação');
  // e o caminho em número (que o Node recusava com o erro cru dele) vira uma frase
  assert.equal(await tools.execute('security_scan', { pasta: 5 }, ['security_scan']), 'Erro: "pasta" deve ser o caminho de uma pasta (texto).');
});

test('v0.92.0: o tipo é conferido também DENTRO de listas e objetos (item de lista, campo de um item, objeto onde vai lista)', async () => {
  const casos = [
    // um item de uma lista de textos que veio como objeto: a ferramenta fazia String() nele
    ['jogo', { acao: 'controle', botoes: ['a', { x: 1 }] }, '"botoes[1]" deve ser texto, mas veio um objeto'],
    ['estudo', { acao: 'plano', prova: '20/12', assuntos: ['frações', { toString: 1, valueOf: 1 }] }, '"assuntos[1]" deve ser texto, mas veio um objeto'],
    // um campo de texto dentro de um item: {"toString":1} lançava "Cannot convert object to primitive value"
    ['todo_write', { todos: [{ content: { toString: 1 }, status: 'pending' }] }, '"todos[0].content" deve ser texto, mas veio um objeto'],
    ['estudo', { acao: 'quiz', perguntas: [{ pergunta: 'p', opcoes: ['a', { b: 1 }], certa: 'A' }] }, '"perguntas[0].opcoes[1]" deve ser texto, mas veio um objeto'],
    // um objeto onde a declaração pede uma lista
    ['estudo', { acao: 'plano', prova: '20/12', assuntos: { a: 'frações' } }, '"assuntos" deve ser uma lista, mas veio um objeto'],
    // uma lista num campo de texto passa só com textos e números (os lances do xadrez)
    ['xadrez', { acao: 'analisar', lances: ['e4', { toString: 1 }] }, '"lances" deve ser texto, mas veio uma lista com um objeto dentro'],
  ];
  for (const [nome, args, texto] of casos) {
    const r = await tools.execute(nome, args, [nome]);
    assert.ok(r.startsWith(`Erro: ${texto}; a ferramenta ${nome} não rodou.`), `${nome}: ${r}`);
    assert.doesNotMatch(r, /\[object Object\]|Cannot convert|must be of type/);
  }
  // o que é certo continua passando
  assert.doesNotMatch(await tools.execute('todo_write', { todos: [{ content: 'ler o README', status: 'pending' }] }), /^Erro/);
  assert.match(await tools.execute('xadrez', { acao: 'analisar', lances: ['e4', 'e5'], tempo_ms: 200 }, ['xadrez']), /vez das brancas/);
});

test('v0.90.0: um comando com caractere nulo não roda (a mensagem era o código cru do Node)', async () => {
  assert.equal(await tools.execute('run_shell', { command: 'echo a\u0000b' }), 'Erro: "command" tem um caractere nulo (\\0) — um comando não pode ter esse caractere.');
});
