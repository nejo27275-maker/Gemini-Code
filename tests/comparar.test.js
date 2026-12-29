'use strict';
// evals/comparar.js: duas versões do gemini-code, as mesmas tarefas e o mesmo modelo. Aqui o modelo e o gemini-code são de
// mentira (nenhum é chamado): o que se confere é a conta, a ordem, a casa separada e que nada sobra.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const C = require('../evals/comparar');

/** Um servidor de modelo de mentira: responde em pedaços, com a conta dos tokens. */
async function modeloFalso(t) {
  const pedidos = [];
  const s = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      pedidos.push({ url: req.url, corpo: JSON.parse(corpo) });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const linha = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      linha({ choices: [{ delta: { content: 'Feito' } }] });
      linha({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'read_', arguments: '{"pa' } }] } }] });
      linha({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'file', arguments: 'th":"a"}' } }] }, finish_reason: 'tool_calls' }] });
      linha({ choices: [], usage: { prompt_tokens: 1000, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 900 } } });
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { s.close(r); s.closeAllConnections(); }));
  return { url: `http://127.0.0.1:${s.address().port}/v1`, pedidos };
}

/** Um "gemini-code" de mentira: faz `voltas` pedidos ao modelo da config da casa e aplica a solução (ou não). */
function versaoFalsa(t, { resolve, voltas }) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'versao-falsa-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  fs.mkdirSync(path.join(pasta, 'bin'));
  fs.writeFileSync(path.join(pasta, 'bin', 'gemini-code.js'), `
const fs = require('fs'); const path = require('path'); const os = require('os');
(async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.gemini-code', 'config.json'), 'utf8'));
  for (let i = 0; i < ${voltas}; i++) {
    const r = await fetch(cfg.openaiBaseUrl + '/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'system', content: 'x' }, { role: 'user', content: process.argv[3] }] }) });
    await r.text();
  }
  fs.appendFileSync(${JSON.stringify(path.join(pasta, 'casas.txt'))}, os.homedir() + '\\n');
  if (${resolve}) {
    const E = require(${JSON.stringify(path.join(__dirname, '..', 'evals', 'run.js'))});
    E.porSolucao(E.listarTarefas().find((x) => x.prompt === process.argv[3]), process.cwd());
  }
})();
`);
  return pasta;
}

test('compara duas versões: a conta por versão e por tarefa, a casa nova em cada rodada, a ordem trocada e as conversas', async (t) => {
  const modelo = await modeloFalso(t);
  const boa = versaoFalsa(t, { resolve: true, voltas: 2 });
  const ruim = versaoFalsa(t, { resolve: false, voltas: 3 });
  const conversas = fs.mkdtempSync(path.join(os.tmpdir(), 'conversas-'));
  t.after(() => fs.rmSync(conversas, { recursive: true, force: true }));
  const o = C.lerArgs(['--servidor', modelo.url, '--versao', `antes=${ruim}`, '--versao', `agora=${boa}`, '--tarefas', 'implementar-slug,edicao-cirurgica', '--rodadas', '2', '--conversas', conversas]);
  const linhas = [];
  const r = await C.comparar(o, { log: (l) => linhas.push(l) });
  assert.equal(r.resultados.length, 8);
  assert.deepEqual([r.resumo.porVersao.agora.passou, r.resumo.porVersao.agora.total], [4, 4]);
  assert.deepEqual([r.resumo.porVersao.antes.passou, r.resumo.porVersao.antes.total], [0, 4]);
  assert.deepEqual([r.resumo.porVersao.agora.pedidos, r.resumo.porVersao.antes.pedidos], [2, 3]);
  assert.deepEqual([r.resumo.porVersao.agora.tokensLidos, r.resumo.porVersao.agora.tokensEscritos], [1000, 40]);
  assert.deepEqual(r.resultados.map((x) => x.versao), ['antes', 'agora', 'agora', 'antes', 'antes', 'agora', 'agora', 'antes'], 'nenhuma versão vem sempre depois');
  assert.match(r.tabela, /\| implementar-slug \| 0\/2 \| 2\/2 \|/);
  assert.match(r.tabela, /\| \*\*Total\*\* \| \*\*0\/4 \(0%\)\*\* \| \*\*4\/4 \(100%\)\*\* \|/);
  assert.match(linhas[0], /^FALHOU {2}edicao-cirurgica {2}antes {2}rodada 1/);
  // cada rodada com a sua casa, que some no fim
  const casas = fs.readFileSync(path.join(boa, 'casas.txt'), 'utf8').trim().split('\n');
  assert.equal(new Set(casas).size, 4);
  assert.ok(casas.every((c) => c !== os.homedir() && !fs.existsSync(c)));
  // a conversa guardada: o que foi pedido e o que o modelo chamou, juntando os pedaços
  const guardada = JSON.parse(fs.readFileSync(path.join(conversas, 'implementar-slug-agora-1', '001.json'), 'utf8'));
  assert.deepEqual(guardada.chamadas, [{ nome: 'read_file', args: '{"path":"a"}' }]);
  assert.equal(guardada.ultima.role, 'user');
  assert.equal(guardada.reusados, 900);
  assert.match(C.contar(conversas), /### implementar-slug-agora-1\n {2}001 {2}\d+ s, 1000 lidos \(900 reusados\), 20 escritos, tool_calls\n {6}< user: .{20,}\n {6}> Feito\n {6}> read_file \{"path":"a"\}/);
  assert.equal(C.contar(path.join(conversas, 'nada')), 'Nenhuma conversa guardada.');
  assert.ok(modelo.pedidos.every((p) => p.url === '/v1/chat/completions'));
});

test('o que falta ou está errado para antes de ligar qualquer modelo', () => {
  const eu = path.join(__dirname, '..');
  assert.throws(() => C.lerArgs(['--versao', `agora=${eu}`]), /--servidor URL .* ou --motor e --modelo/);
  assert.throws(() => C.lerArgs(['--servidor', 'http://127.0.0.1:1/v1']), /pelo menos uma versão/);
  assert.throws(() => C.lerArgs(['--motor', 'x', '--versao', `agora=${eu}`]), /precisa de --modelo/);
  assert.throws(() => C.lerArgs(['--servidor', 'u', '--versao', 'agora=/nao/existe']), /Não achei o gemini-code/);
  assert.throws(() => C.lerArgs(['--servidor', 'u', '--versao', `agora=${eu}`, '--tarefas', 'inventada']), /Tarefa\(s\) desconhecida\(s\): inventada/);
  assert.throws(() => C.lerArgs(['--servidor', 'u', '--versao', `agora=${eu}`, '--rodadas', '0']), /número inteiro/);
  assert.throws(() => C.lerArgs(['--outra']), /Argumento desconhecido/);
});

test('o motor que não liga diz por quê, e não fica nada rodando', async () => {
  await assert.rejects(() => C.ligarMotor(process.execPath, '/nao/existe.gguf', { prazoMs: 20000 }), /não ligou/);
});

test('junta os relatórios de várias máquinas numa tabela só; modelos diferentes não se misturam', (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'relatorios-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  let rodada = 0;
  const r = (id, versao, passou) => ({ id, versao, rodada: Math.floor(rodada++ / 2) + 1, passou, pedidos: 4, lidos: 1000, escritos: 100, ms: 60000, estourouTempo: false });
  const gravar = (nome, modelo, resultados) => { fs.mkdirSync(path.join(pasta, nome)); fs.writeFileSync(path.join(pasta, nome, 'r.json'), JSON.stringify({ modelo, versoes: ['antes', 'agora'], resultados })); };
  gravar('a', 'm.gguf', [r('x', 'antes', false), r('x', 'agora', true)]);
  gravar('b', 'm.gguf', [r('y', 'antes', true), r('y', 'agora', true), r('y', 'antes', false), r('y', 'agora', true)]);
  fs.writeFileSync(path.join(pasta, 'outro.json'), '{"nada": 1}');
  const j = C.juntar(pasta);
  assert.match(j.tabela, /\| x \| 0\/1 \| 1\/1 \|\n\| y \| 1\/2 \| 2\/2 \|\n\| \*\*Total\*\* \| \*\*1\/3 \(33%\)\*\* \| \*\*3\/3 \(100%\)\*\* \|/);
  assert.match(j.tabela, /\| Paradas pelo limite de tempo \| 0 \| 0 \|/);
  assert.match(j.tabela, /Na mesma tarefa e rodada: só a "agora" acertou 2, só a "antes" acertou 0, e as duas deram no mesmo 1\. Se as duas fossem iguais, um placar assim ainda apareceria em 50% das medições\./);
  gravar('c', 'n.gguf', [r('x', 'antes', true)]);
  assert.throws(() => C.juntar(pasta), /modelos diferentes/);
  assert.throws(() => C.juntar(path.join(pasta, 'c', '..', 'vazia-nao-existe')), /ENOENT/);
});

test('os pares: só conta a mesma tarefa na mesma rodada, e a chance de ser sorte é a do teste do sinal', () => {
  const placar = (soAntes, soAgora, iguais = 0) => {
    const lista = []; let n = 0;
    const par = (a, b) => { n++; lista.push({ id: 't', rodada: n, versao: 'a', passou: a }, { id: 't', rodada: n, versao: 'b', passou: b }); };
    for (let i = 0; i < soAntes; i++) par(true, false);
    for (let i = 0; i < soAgora; i++) par(false, true);
    for (let i = 0; i < iguais; i++) par(true, true);
    return C.pares([...lista, { id: 'so-numa', rodada: 1, versao: 'a', passou: true }], ['a', 'b']);
  };
  assert.deepEqual(placar(0, 0, 5), { soAntes: 0, soAgora: 0, iguais: 5, sorte: 1 });
  // conferidos à mão com a soma dos binomiais: 2 × (1 + 10) / 1024, 2 × (1 + 8 + 28) / 256 e 2 × 1 / 2^12
  assert.equal(placar(1, 9).sorte, 22 / 1024);
  assert.equal(placar(6, 2).sorte, 74 / 256);
  assert.equal(placar(0, 12).sorte, 2 / 4096);
  assert.equal(placar(4, 4).sorte, 1);
  assert.equal(placar(9, 1).sorte, placar(1, 9).sorte, 'dos dois lados');
});

test('as tarefas que nunca serviram para ajustar o agente têm a linha delas, separada das conhecidas', () => {
  const reservadas = require('../evals/run').listarTarefas().filter((t) => t.reservada).map((t) => t.id);
  assert.equal(reservadas.length, 8);
  const r = (id, versao, passou) => ({ id, versao, rodada: 1, passou, pedidos: 1, lidos: 1, escritos: 1, ms: 1000, estourouTempo: !passou });
  const lista = [r('implementar-slug', 'antes', true), r('implementar-slug', 'agora', true), ...reservadas.slice(0, 2).flatMap((id, i) => [r(id, 'antes', false), r(id, 'agora', i === 0)])];
  const texto = C.tabela(C.resumir(lista, ['antes', 'agora']), ['antes', 'agora']);
  assert.match(texto, /\| só as tarefas já conhecidas \| 1\/1 \(100%\) \| 1\/1 \(100%\) \|\n\| só as que nunca serviram para ajustar nada \| 0\/2 \(0%\) \| 1\/2 \(50%\) \|\n\| Paradas pelo limite de tempo \| 2 \| 1 \|/);
  assert.doesNotMatch(C.tabela(C.resumir(lista.slice(0, 2), ['antes', 'agora']), ['antes', 'agora']), /nunca serviram/, 'com um grupo só, nada a separar');
});
