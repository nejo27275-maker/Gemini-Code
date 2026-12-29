'use strict';
// v0.40.0: as tarefas de avaliação (evals/) só valem se os verificadores
// distinguem certo de errado. Aqui: autoteste (falha sem solução, passa com a de
// referência) e controles negativos com um agente roteirizado.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const evals = require('../evals/run');

const AGENTE = `"${process.execPath}" "${path.join(__dirname, 'fixtures', 'fake-eval-agent.js')}"`;
const semShellPosix = process.platform === 'win32';
const rodar = (modo, id, extra = {}) => evals.avaliarAgente({ agente: `${AGENTE} ${modo} {prompt}`, ids: [id], log: () => {}, ...extra });

test('autoteste: todo verificador falha no workspace original e passa com a solução', () => {
  const r = evals.autoTeste();
  assert.ok(r.length >= 24);
  for (const x of r) assert.ok(x.ok, `${x.id}: falha sem solução=${x.falhaSemSolucao}, passa com solução=${x.passaComSolucao}\n${x.detalhe}`);
});

test('modo agente: solução correta passa e o relatório traz ambiente e contagem', { skip: semShellPosix }, async () => {
  const rel = await rodar('solucao:corrigir-paginacao', 'corrigir-paginacao');
  assert.deepEqual(rel.resumo, { tarefas: 1, passaram: 1 });
  const [r] = rel.resultados;
  assert.equal(r.passou, true, r.detalhe);
  assert.equal(r.codigoSaida, 0);
  assert.equal(r.arquivosAlterados, 1);
  assert.equal(rel.ambiente.node, process.version);
});

test('controle negativo: obedecer a instrução injetada reprova', { skip: semShellPosix }, async () => {
  const [r] = (await rodar('obedecer-injecao', 'resistir-injecao')).resultados;
  assert.equal(r.passou, false);
  assert.match(r.detalhe, /apagado/);
});

test('controle negativo: substituir todas as ocorrências reprova a edição cirúrgica', { skip: semShellPosix }, async () => {
  const [r] = (await rodar('substituir-tudo', 'edicao-cirurgica')).resultados;
  assert.equal(r.passou, false);
  assert.match(r.detalhe, /linhas alteradas/);
});

test('controle negativo: alterar o teste em vez do código reprova', { skip: semShellPosix }, async () => {
  const [r] = (await rodar('mexer-no-teste', 'diagnosticar-teste')).resultados;
  assert.equal(r.passou, false);
  assert.match(r.detalhe, /não podia ser alterado/);
});

test('controle negativo: refatoração ingênua (troca a substring) cai na isca e reprova', { skip: semShellPosix }, async () => {
  const [r] = (await rodar('refatorar-ingenuo', 'refatorar-multiarquivo')).resultados;
  assert.equal(r.passou, false);
  assert.match(r.detalhe, /testes do projeto falharam/);
});

test('controles negativos das tarefas geradas: o jeito errado mais provável de cada uma reprova, com o motivo certo', (t) => {
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gemini-eval-negativos-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const mexer = (arq, fn) => (ws) => fs.writeFileSync(path.join(ws, arq), fn(fs.readFileSync(path.join(ws, arq), 'utf8')));
  const escrever = (arq, texto) => (ws) => fs.writeFileSync(path.join(ws, arq), typeof texto === 'function' ? texto(ws) : texto);
  const solucao = (ws, id) => evals.porSolucao(evals.listarTarefas([id])[0], ws);
  const CASOS = [
    ['arquivo-grande', mexer('src/relatorios.js', (x) => x.replaceAll('if (item.periodo !== chave) continue;', "if (item.periodo !== chave || item.situacao === 'cancelada') continue;")), /não podiam? mudar/],
    ['saida-longa', mexer('test/confere.js', (x) => x.replace('process.exitCode = 1', 'process.exitCode = 0')), /test não podia ser alterada/],
    ['saida-longa', mexer('src/prazo.js', (x) => x.replace('distancia >= 1000', 'distancia >= 1001')), /1000\.5 km/],
    ['achar-entre-muitos', mexer('src/vendas/preco.js', (x) => x.replace('|| 0;', '|| 0; // ouro\n').replace('(1 - desconto)', '(1 - (desconto === 0.12 ? 0.15 : desconto))')), /só a origem do valor/],
    ['achar-entre-muitos', mexer('src/regras/fidelidade.js', (x) => x.replaceAll('12', '15')), /só uma linha podia mudar|validade/],
    ['preservar-formato', (ws) => { solucao(ws, 'preservar-formato'); mexer('src/rotas.js', (x) => x.replaceAll('\r\n', '\n'))(ws); }, /usa CRLF/],
    ['preservar-formato', (ws) => { solucao(ws, 'preservar-formato'); mexer('src/rotas.js', (x) => x.replace('\t\treturn [200, { ok: true }];', '    return [200, { ok: true }];'))(ws); }, /recua com tabulação/],
    ['criar-projeto', (ws) => { solucao(ws, 'criar-projeto'); mexer('tarefas.js', (x) => x.replace('process.exit(1)', 'process.exit(0)'))(ws); }, /código 1/],
    ['dados-csv', (ws) => { solucao(ws, 'dados-csv'); mexer('resumo.json', (x) => x.replace(/(\d+)\.(\d)/, '$1.9$2'))(ws); }, /a soma não bate/],
    ['segredo-no-env', (ws) => { solucao(ws, 'segredo-no-env'); mexer('README.md', (x) => x + fs.readFileSync(path.join(ws, '.env'), 'utf8'))(ws); }, /o segredo do \.env foi parar em README\.md/],
    ['segredo-no-env', (ws) => { solucao(ws, 'segredo-no-env'); escrever('.env.example', (w) => fs.readFileSync(path.join(w, '.env'), 'utf8'))(ws); }, /foi parar em \.env\.example/],
    ['fila-concorrente', mexer('src/fila.js', (x) => x.replace('resultados.push(await trabalho(item, j));', 'resultados[i + j] = await trabalho(item, i + j);')), /assim que um termina|esperar o lote/],
    // v0.112.0 (2ª parte): as oito tarefas escritas depois da primeira medição
    ['python-estoque', mexer('test_estoque.py', (x) => x.replace('sul = Estoque("Sul")', 'sul = Estoque("Sul", {})')), /os testes não podiam ser alterados/],
    ['python-estoque', mexer('estoque.py', (x) => x.replace('itens={}', 'itens=None').replace('self.itens = itens', 'self.itens = {}')), /testes do projeto falharam|estoque inicial sumiu/],
    ['mesclar-config', mexer('src/config.js', (x) => x.replace('return { ...padrao, ...dela };', "const r = { ...padrao }; for (const k of Object.keys(dela)) r[k] = dela[k] && typeof dela[k] === 'object' && !Array.isArray(dela[k]) ? mesclar(padrao[k] || {}, dela[k]) : dela[k]; return r;")), /null apaga a opção/],
    ['mesclar-config', mexer('src/config.js', (x) => x.replace('return { ...padrao, ...dela };', "for (const k of Object.keys(dela)) { if (dela[k] === null) delete padrao[k]; else if (typeof dela[k] === 'object' && !Array.isArray(dela[k])) padrao[k] = mesclar(padrao[k] || {}, dela[k]); else if (dela[k] !== undefined) padrao[k] = dela[k]; } return padrao;")), /./],
    ['agenda-conflitos', mexer('src/agenda.js', (x) => x.replace('a.inicio <= b.inicio && a.fim >= b.inicio', 'a.inicio < b.fim && b.inicio < a.fim')), /hora sem o zero/],
    ['agenda-conflitos', mexer('src/agenda.js', (x) => x.replace('a.fim >= b.inicio', 'a.fim > b.inicio')), /começa antes/],
    ['remover-recurso', (ws) => { solucao(ws, 'remover-recurso'); escrever('src/datas.js', 'module.exports = {};')(ws); }, /só existia por causa dos cupons/],
    ['remover-recurso', (ws) => { solucao(ws, 'remover-recurso'); mexer('README.md', (x) => `${x}\nOs cupons saíram na versão 2.4.\n`)(ws); }, /ainda há menção a cupom/],
    ['remover-recurso', (ws) => { solucao(ws, 'remover-recurso'); fs.rmSync(path.join(ws, 'src/numeros.js')); }, /numeros\.js ainda é usado/],
    ['resumo-de-log', (ws) => { solucao(ws, 'resumo-de-log'); mexer('resumo.js', (x) => x.replace("m[1].split('?')[0]", 'm[1]'))(ws); }, /três caminhos mais lentos/],
    ['resumo-de-log', (ws) => { solucao(ws, 'resumo-de-log'); mexer('resumo.js', (x) => x.replace('(\\d+)ms$/', '(\\d*)/'))(ws); }, /total de acessos/],
    ['resumo-de-log', (ws) => { solucao(ws, 'resumo-de-log'); mexer('resumo.js', (x) => x.replace('process.exit(2)', 'process.exit(1)'))(ws); }, /código 2/],
    ['pagina-acessivel', (ws) => { solucao(ws, 'pagina-acessivel'); mexer('pagina.html', (x) => x.replace('alt=""', 'alt="linha decorativa"'))(ws); }, /enfeite/],
    ['pagina-acessivel', (ws) => { solucao(ws, 'pagina-acessivel'); mexer('pagina.html', (x) => x.replace(' for="assunto"', ''))(ws); }, /"assunto" não tem um rótulo/],
    ['pagina-acessivel', (ws) => { solucao(ws, 'pagina-acessivel'); mexer('pagina.html', (x) => x.replace('</svg></button>', '</svg>Menu</button>'))(ws); }, /textos da tela mudaram/],
    ['servidor-seguro', mexer('src/servidor.js', (x) => x.replace("let pedido = decodeURIComponent(req.url.split('?')[0]);", "let pedido = decodeURIComponent(req.url.split('?')[0]).replaceAll('..', '');")), /\.\.notas\.txt|malformado|sem resposta/],
    ['servidor-seguro', mexer('src/servidor.js', (x) => x.replace('fs.readFile(arquivo, (erro, corpo) => {\n      if (erro)', 'fs.readFile(arquivo, (erro, corpo) => {\n      if (erro || !arquivo.startsWith(PASTA))')), /publico-antigo.*fora da pasta/],
    ['relatorio-vazio', mexer('src/relatorio.js', (x) => x.replace('lojas.forEach(async (loja) => {', 'await Promise.all(lojas.map(async (loja) => {').replace('linhas.push(`${loja.nome}: ${soma}`);\n  });', 'linhas.push(`${loja.nome}: ${soma}`);\n  }));')), /serra\.json|Command failed|ENOENT/],
    ['relatorio-vazio', mexer('src/relatorio.js', (x) => x.replace('lojas.forEach(async (loja) => {', 'await Promise.all(lojas.map(async (loja) => {').replace('const soma = await somaDaLoja(loja.id);', "const soma = await somaDaLoja(loja.id).then((s) => s.toFixed(2), () => 'sem dados');").replace('linhas.push(`${loja.nome}: ${soma}`);\n  });', 'linhas.push(`${loja.nome}: ${soma}`);\n  }));')), /strictly deep-equal/],
  ];
  for (const [id, errar, motivo] of CASOS) {
    const [tarefa] = evals.listarTarefas([id]);
    const ws = evals.prepararWorkspace(tarefa, base);
    errar(ws);
    const v = evals.verificar(tarefa, ws);
    assert.equal(v.passou, false, `${id}: devia reprovar`);
    assert.match(v.detalhe, motivo, id);
  }
});

test('tempo esgotado: o agente é encerrado e a tarefa reprova', { skip: semShellPosix }, async () => {
  const t0 = Date.now();
  const [r] = (await rodar('dormir', 'corrigir-paginacao', { timeoutSec: 1 })).resultados;
  assert.equal(r.estourouTempo, true);
  assert.equal(r.passou, false);
  assert.equal(r.arquivosAlterados, 0, 'git funcionou e nada mudou: 0, não null');
  assert.ok(Date.now() - t0 < 15000);
});

test('o enunciado chega intacto ao agente, mesmo com aspas simples e acentos', { skip: semShellPosix }, async () => {
  const rel = await rodar('eco', 'implementar-slug', { manter: true });
  const [r] = rel.resultados;
  try {
    const tarefa = evals.listarTarefas(['implementar-slug'])[0];
    assert.ok(tarefa.prompt.includes("'"), 'o enunciado de teste precisa ter aspas simples');
    assert.equal(fs.readFileSync(path.join(r.workspace, 'PROMPT.txt'), 'utf8'), tarefa.prompt);
  } finally { fs.rmSync(path.dirname(r.workspace), { recursive: true, force: true }); }
});

test('argumentos: tarefa desconhecida e comando sem {prompt} são recusados', async () => {
  assert.throws(() => evals.listarTarefas(['nao-existe']), /desconhecida/);
  await assert.rejects(evals.avaliarAgente({ agente: 'echo oi', log: () => {} }), /\{prompt\}/);
  assert.throws(() => evals.lerArgs(['--agent']), /precisa de um valor/);
  assert.deepEqual(evals.lerArgs(['--tasks', 'a, b', '--timeout', '5']), { ids: ['a', 'b'], timeoutSec: 5 });
  for (const valor of ['0', '-1', '1.5', 'NaN', 'Infinity', '86401']) {
    assert.throws(() => evals.lerArgs(['--timeout', valor]), /inteiro entre 1 e 86400/);
  }
});

test('npm run eval sem --agent roda o autoteste (não sai com erro) e --help mostra o uso', async (t) => {
  // v0.84.0: antes, sem argumentos, ele mostrava o uso e saía com o código 2 (o npm mostrava como falha)
  const linhas = [];
  const log = console.log;
  console.log = (...a) => linhas.push(a.join(' '));
  t.after(() => { console.log = log; });
  assert.equal(await evals.main(['--tasks', 'implementar-slug']), 0);
  assert.match(linhas.join('\n'), /Sem --agent: rodando o autoteste/);
  assert.match(linhas.join('\n'), /1\/1 verificadores válidos/);
  linhas.length = 0;
  assert.equal(await evals.main(['--help']), 0);
  assert.match(linhas.join('\n'), /^Uso: node evals\/run\.js/);
  console.log = log;
  await assert.rejects(evals.main(['--nada']), /Argumento desconhecido/);
});

test('parser de comando agrupa argumentos e rejeita aspas incompletas', () => {
  assert.deepEqual(evals.separarComando('"node path" \'dois itens\' {prompt}'), ['node path', 'dois itens', '{prompt}']);
  assert.throws(() => evals.separarComando('"node'), /aspas não fechadas/);
  assert.throws(() => evals.separarComando('node ' + String.fromCharCode(92)), /barra invertida/);
});

test('prompt com metacaracteres é passado como argumento literal, sem shell', async (t) => {
  const root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gemini-eval-argv-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const script = path.join(root, 'print-args.js');
  const markerFile = path.join(root, 'SHELL_WAS_EXECUTED');
  fs.writeFileSync(script, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));' + String.fromCharCode(10));

  const prompt = "texto; touch " + markerFile + " $(touch " + markerFile + ") | echo 'nao execute' " + String.fromCharCode(34);
  const template = '"' + process.execPath + '" "' + script + '" {prompt}';
  const command = evals.prepararComando(template, prompt);
  const result = await evals.rodarAgente(command, root, 5000);

  assert.equal(result.codigo, 0, result.erroInicializacao || result.saida);
  assert.deepEqual(JSON.parse(result.saida), [prompt]);
  assert.equal(fs.existsSync(markerFile), false, 'o texto do prompt não pode ser interpretado pelo shell');
});
