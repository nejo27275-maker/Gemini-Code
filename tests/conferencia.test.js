'use strict';
// src/conferencia.js (v0.112.0): o gemini-code roda os testes do projeto antes de encerrar, se a IA mudou código e não
// conferiu; e, quando a pessoa limita a mudança, mostra à IA tudo o que ela mudou. HOME falso ANTES de qualquer require de src/.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-conferencia-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;

const test = require('node:test');
const assert = require('node:assert/strict');
const { criar, pastaComTestes, limiteDoPedido, MARCA, MAX_VOLTAS, _esquecer } = require('../src/conferencia');
const { runOnce } = require('../src/agent');
const prompt = require('../src/ui/prompt');
const { sessao } = require('../src/tools/checkTools');
const Conversas = require('../src/site/publico/conversas-nucleo');

test.after(() => fs.rmSync(HOME_FALSO, { recursive: true, force: true }));
const calado = async (f) => { const log = console.log; const linhas = []; console.log = (...a) => linhas.push(a.join(' ')); try { return { r: await f(), tela: linhas.join('\n') }; } finally { console.log = log; } };

/** Um projeto de verdade com um teste do node:test que passa quando soma.js soma. */
function projeto() {
  const dir = fs.mkdtempSync(path.join(HOME_FALSO, 'projeto-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', scripts: { test: 'node --test' } }));
  fs.writeFileSync(path.join(dir, 'soma.js'), 'module.exports = (a, b) => a - b;\n');
  fs.writeFileSync(path.join(dir, 'soma.test.js'), "const test = require('node:test'); const assert = require('node:assert'); const soma = require('./soma');\ntest('soma dois', () => assert.equal(soma(2, 3), 5));\n");
  return dir;
}
const texto = (t) => ({ functionCalls: () => [], text: () => t, rawParts: () => [{ text: t }] });
const chama = (name, args) => ({ functionCalls: () => [{ name, args }], text: () => '', rawParts: () => [{ functionCall: { name, args } }] });
const editar = (antes, depois) => chama('edit_file', { path: 'soma.js', old_text: antes, new_text: depois });

/** Roda o agente de verdade (ferramentas e testes reais) com uma IA que responde `respostas`, uma por pedido. */
async function rodar(dir, respostas, { pedido = 'conserte a soma', cfg = {}, resposta = 's', ...opts } = {}) {
  const pasta = process.cwd(); const ask = prompt.ask; const pedidos = []; const perguntas = [];
  process.chdir(dir); sessao.confirmado = false; _esquecer();
  prompt.ask = async (t) => { perguntas.push(t); return resposta; };
  let i = 0;
  try {
    const { r, tela } = await calado(() => runOnce(pedido, {
      deps: { loadConfig: () => ({ ...cfg }), buildSystemInstruction: () => 's', chatWithTools: async (o) => {
        pedidos.push(JSON.parse(JSON.stringify(o.history)));
        const agora = respostas[i++];
        if (typeof agora === 'function') return agora(o);
        if (o.onText && agora.text()) o.onText(agora.text());
        return agora;
      } }, ...opts,
    }));
    return { r, tela, pedidos, perguntas };
  } finally { process.chdir(pasta); prompt.ask = ask; sessao.confirmado = false; }
}

test('mudou e não testou: os testes rodam sozinhos; falhou, a IA vê a saída e corrige; passou, a resposta diz o que foi conferido', async () => {
  const dir = projeto();
  const { r, tela, pedidos, perguntas } = await rodar(dir, [editar('a - b', 'a * b'), texto('Pronto!'), editar('a * b', 'a + b'), texto('Agora sim: era uma multiplicação.')]);
  assert.match(tela, /o código mudou: conferindo antes de encerrar, com npm test/);
  assert.match(tela, /algo falhou: a IA vai ver a saída e corrigir/);
  // o terceiro pedido à IA leva a saída do teste que falhou
  const ultima = pedidos[2].at(-1);
  assert.equal(ultima.role, 'user');
  assert.ok(ultima.parts[0].text.startsWith(MARCA));
  assert.match(ultima.parts[0].text, /soma dois/);
  assert.match(ultima.parts[0].text, /Se já falhava antes ou não tem a ver com o pedido, não conserte/);
  assert.equal(pedidos.length, 4, 'passou na segunda conferência: nenhum pedido a mais à IA');
  assert.equal(r.text, 'Agora sim: era uma multiplicação.\n\n✔ Conferido depois da última mudança: npm test, tudo passou.');
  assert.equal(fs.readFileSync(path.join(dir, 'soma.js'), 'utf8'), 'module.exports = (a, b) => a + b;\n');
  assert.equal(perguntas.length, 1, 'a pasta é aprovada uma vez, com a pergunta de sempre');
  assert.match(perguntas[0], /run_checks vai executar:\n {2}npm test/);
  // na lista de falas da conversa, a mensagem do gemini-code não parece ter sido escrita pela pessoa
  const falas = Conversas.paraExibicao(r.history);
  assert.ok(!JSON.stringify(falas).includes(MARCA));
  assert.deepEqual(falas.filter((f) => f.quem === 'voce').map((f) => f.texto), ['conserte a soma']);
});

test('a IA já testou depois da última mudança: nada roda de novo', async () => {
  const dir = projeto();
  const { r, tela } = await rodar(dir, [editar('a - b', 'a + b'), chama('run_checks', {}), texto('Consertei e testei.')]);
  assert.equal(r.text, 'Consertei e testei.');
  assert.doesNotMatch(tela, /conferindo antes de encerrar/);
});

test('continua falhando: para depois de duas correções e a resposta avisa', async () => {
  const dir = projeto();
  const { r, pedidos } = await rodar(dir, [editar('a - b', 'a * b'), texto('1'), editar('a * b', 'a / b'), texto('2'), editar('a / b', 'a % b'), texto('3')]);
  assert.equal(pedidos.length, 2 * (MAX_VOLTAS + 1));
  assert.equal(r.text, '3\n\n⚠ As verificações do projeto ainda falham depois da última mudança (npm test).');
});

test('quem decide é a pessoa: "não rode os testes", a config, a recusa e a ferramenta fora da lista', async () => {
  const semConferir = async (opcoes) => {
    const { r, tela, perguntas } = await rodar(projeto(), [editar('a - b', 'a * b'), texto('Pronto!')], opcoes);
    return { r, tela, perguntas };
  };
  for (const pedido of ['conserte a soma, mas não rode os testes', 'mude a soma sem testar', 'Não precisa rodar nada, só mude']) {
    const { r, perguntas } = await semConferir({ pedido });
    assert.equal(r.text, 'Pronto!', pedido);
    assert.equal(perguntas.length, 0, pedido);
  }
  assert.equal((await semConferir({ cfg: { conferirAoTerminar: false } })).r.text, 'Pronto!');
  assert.equal((await semConferir({ allowedTools: ['edit_file'] })).r.text, 'Pronto!');
  const recusada = await semConferir({ resposta: 'n' });
  assert.equal(recusada.r.text, 'Pronto!', 'disse não: a resposta sai como a IA escreveu');
  assert.equal(recusada.perguntas.length, 1);
  // um pedido que fala de um teste que não passa continua sendo conferido
  assert.match((await rodar(projeto(), [editar('a - b', 'a + b'), texto('ok')], { pedido: 'o teste não passa e o programa não roda, conserte' })).r.text, /Conferido/);
});

test('só código conta, e só quando a gravação aconteceu; a pasta é a do projeto do arquivo', async () => {
  const p = path.resolve('/p'); const app = path.join(p, 'app');
  const roda = []; const c = (o) => criar({ pedido: 'x', liberada: true, cwd: p, detectar: (d) => (d === app || d === p && o ? [{ label: 'npm test' }] : []) });
  const passa = async (a) => { roda.push(a); return 'Todas as verificações passaram.'; };
  let k = c(false);
  k.registrar('write_file', { path: 'app/src/a.js' }, 'Arquivo salvo: app/src/a.js');
  assert.deepEqual(await k.conferir(passa), { passou: true, comandos: 'npm test' });
  assert.deepEqual(roda.pop(), { cwd: app });
  assert.equal(await k.conferir(passa), null, 'já conferido');
  k = c(true);
  for (const [nome, args, saida] of [['write_file', { path: 'LEIA.md' }, 'Arquivo salvo: LEIA.md'], ['edit_file', { path: 'a.js' }, 'Erro: trecho não encontrado'], ['read_file', { path: 'a.js' }, 'x'], ['write_file', { path: '/fora/a.js' }, 'Arquivo salvo: /fora/a.js']]) {
    k.registrar(nome, args, saida);
    assert.equal(await k.conferir(passa), null, nome + saida);
  }
  k.registrar('edit_files', { edits: [{ path: 'LEIA.md' }, { path: 'b.py' }] }, 'Editado: LEIA.md\nEditado: b.py');
  k.registrar('run_shell', { command: 'ls' }, 'x');
  assert.ok(await k.conferir(passa));
  k.registrar('edit_files', { edits: [{ path: 'b.py' }] }, 'Editado: b.py');
  k.registrar('run_shell', { command: 'python3 -m pytest b' }, 'x');
  assert.equal(await k.conferir(passa), null, 'a IA testou do jeito dela');
  // o que não é passou nem falhou (bloqueado, sem sandbox) não vira conclusão nenhuma
  k.registrar('edit_file', { path: 'a.js' }, 'Editado: a.js');
  assert.equal(await k.conferir(async () => 'run_checks bloqueado: este projeto ainda não foi confiado'), null);
  assert.equal(pastaComTestes('../fora/a.js', p, () => [1]), null);
});

test('o pedido que limita a mudança: as frases que contam e as que não', () => {
  for (const [pedido, frase] of [
    ['Em src/limites.js, mude o tempo de 30 para 45. Não altere mais nada no arquivo.', 'Não altere mais nada no arquivo.'],
    ['Ache o erro e corrija só ali.', 'Ache o erro e corrija só ali.'],
    ['Troque o título.\nDeixe o resto como está', 'Deixe o resto como está'],
  ]) assert.equal(limiteDoPedido(pedido), frase);
  for (const p of ['não mude as outras funções', 'nao mexe em outros arquivos', 'sem alterar as demais páginas', 'altere apenas o rodapé', 'só mude a cor do botão', 'conserte a soma, só isso', 'arruma isso e mantém os outros iguais',
    'o resto continua igual', "change the port and don't touch anything else", 'only change the title', 'leave everything else as is', 'Update the version, nothing else.']) assert.ok(limiteDoPedido(p), p);
  // uma condição do trabalho, ou um "só" que fala de outra coisa, não vira mais um pedido à IA
  for (const p of ['Não altere os arquivos de teste.', 'Corrija, sem mudar o nome nem os parâmetros.', 'Não mude o comportamento', 'a função deve aceitar só números', 'mostre apenas os ativos', 'crie um site com só uma página',
    'explique só o começo', 'qual o resto da divisão?', 'não sei o que mudar, nada funciona', 'renomeie a função em todo o projeto', 'just run the tests', '', undefined, { toString: 1 }]) assert.equal(limiteDoPedido(p), '', String(typeof p === 'object' ? 'objeto' : p));
});

/** Um projeto com o mesmo número em dois lugares: um a pessoa pediu para mudar, o outro é a história do arquivo. */
function comHistoria(dir = projeto()) {
  fs.writeFileSync(path.join(dir, 'soma.js'), 'module.exports = (a, b) => a + b;\n');
  fs.writeFileSync(path.join(dir, 'limites.js'), 'const ENVIO_MS = 30000;\nconst BUSCA_MS = 8000;\n\n// em 2024 o envio esperava 30000 ms\nmodule.exports = { ENVIO_MS, BUSCA_MS };\n');
  return dir;
}
const LIMITADO = { pedido: 'Em limites.js, mude ENVIO_MS para 45000. Não altere mais nada no arquivo.' };
const trocarTudo = chama('edit_file', { path: 'limites.js', old_text: '30000', new_text: '45000', replace_all: true });

test('mudou além do que o pedido deixa: a IA vê todas as linhas que mudaram, desfaz a que sobrou, e os testes rodam no fim', async () => {
  const dir = comHistoria(); const naTela = [];
  const volta = { functionCalls: () => [{ name: 'edit_file', args: { path: 'limites.js', old_text: 'esperava 45000 ms', new_text: 'esperava 30000 ms' } }], text: () => 'O comentário não era para mudar.', rawParts: () => [{ functionCall: { name: 'edit_file', args: {} } }] };
  const { r, tela, pedidos } = await rodar(dir, [trocarTudo, texto('Pronto, não mudei mais nada.'), volta, texto('ENVIO_MS agora é 45000.')], { ...LIMITADO, onText: (t) => naTela.push(t) });
  assert.match(tela, /o pedido limita a mudança: conferindo linha por linha o que mudou/);
  const conferir = pedidos[2].at(-1);
  assert.equal(conferir.role, 'user');
  assert.ok(conferir.parts[0].text.startsWith(MARCA));
  assert.match(conferir.parts[0].text, /"Não altere mais nada no arquivo\."/);
  assert.match(conferir.parts[0].text, /-1\tconst ENVIO_MS = 30000;\n\+1\tconst ENVIO_MS = 45000;/);
  assert.match(conferir.parts[0].text, /-4\t\/\/ em 2024 o envio esperava 30000 ms\n\+4\t\/\/ em 2024 o envio esperava 45000 ms/);
  assert.equal(fs.readFileSync(path.join(dir, 'limites.js'), 'utf8'), 'const ENVIO_MS = 45000;\nconst BUSCA_MS = 8000;\n\n// em 2024 o envio esperava 30000 ms\nmodule.exports = { ENVIO_MS, BUSCA_MS };\n');
  assert.equal(r.text, 'ENVIO_MS agora é 45000.\n\n✔ Conferido depois da última mudança: npm test, tudo passou.');
  assert.equal(pedidos.length, 4, 'a revisão acontece uma vez só');
  assert.equal(naTela.join(''), 'Pronto, não mudei mais nada.\n\nO comentário não era para mudar.\nENVIO_MS agora é 45000.\n\n✔ Conferido depois da última mudança: npm test, tudo passou.');
  assert.ok(!JSON.stringify(Conversas.paraExibicao(r.history)).includes(MARCA));
});

test('nada a desfazer: vale a resposta que já estava pronta, e a conferência não aparece nem fica na conversa', async () => {
  const naTela = []; const dir = comHistoria();
  const { r, pedidos } = await rodar(dir, [trocarTudo, texto('Mudei as duas.'), texto('OK')], { ...LIMITADO, onText: (t) => naTela.push(t) });
  assert.equal(pedidos.length, 3);
  assert.equal(r.text, 'Mudei as duas.\n\n✔ Conferido depois da última mudança: npm test, tudo passou.');
  assert.equal(naTela.join(''), r.text);
  assert.deepEqual(r.history.map((m) => m.role), ['user', 'model', 'user', 'model']);
  assert.ok(!JSON.stringify(r.history).includes(MARCA) && !/"OK"/.test(JSON.stringify(r.history)));
});

test('a revisão não custa um pedido quando não pode sobrar nada, e nunca estraga a resposta que já estava pronta', async () => {
  const umLugar = chama('edit_file', { path: 'limites.js', old_text: 'ENVIO_MS = 30000', new_text: 'ENVIO_MS = 45000' });
  const pedidosDe = async (respostas, opcoes) => (await rodar(comHistoria(), respostas, opcoes)).pedidos.length;
  assert.equal(await pedidosDe([umLugar, texto('ok')], LIMITADO), 2, 'uma linha num lugar só');
  assert.equal(await pedidosDe([trocarTudo, texto('ok')], { pedido: 'mude ENVIO_MS para 45000' }), 2, 'o pedido não limita nada');
  assert.equal(await pedidosDe([trocarTudo, texto('ok')], { ...LIMITADO, cfg: { conferirAoTerminar: false } }), 2, 'desligada na config');
  assert.equal(await pedidosDe([trocarTudo, chama('edit_file', { path: 'limites.js', old_text: 'esperava 45000', new_text: 'esperava 30000' }), texto('ok')], LIMITADO), 3, 'a própria IA já tinha desfeito');
  assert.equal(await pedidosDe([trocarTudo, texto('ok')], { ...LIMITADO, maxSteps: 4 }), 2, 'perto do limite de passos, a resposta vem primeiro');
  // a cota acabou, ou a pessoa tocou em "Parar", no meio da revisão: a resposta de antes vale
  const semCota = await rodar(comHistoria(), [trocarTudo, texto('Pronto.'), () => { throw new Error('cota'); }], LIMITADO);
  assert.match(semCota.r.text, /^Pronto\.\n\n✔ Conferido/);
  const parar = new AbortController();
  const parou = await rodar(comHistoria(), [trocarTudo, texto('Pronto.'), () => new Promise(() => { setTimeout(() => parar.abort(), 5); })], { ...LIMITADO, signal: parar.signal });
  assert.deepEqual([parou.r.text, parou.r.interrompido, parou.r.history.at(-1)], ['Pronto.', true, { role: 'model', parts: [{ text: 'Pronto.' }] }]);
});

test('o que a revisão mostra: arquivo novo, apagado e fim de linha; o que é segredo, binário ou grande demais fica de fora', () => {
  const dir = projeto(); const por = (n, t) => fs.writeFileSync(path.join(dir, n), t);
  const k = criar({ pedido: 'mude a.js e não mexa em mais nada', liberada: false, revisar: true, cwd: dir });
  const tudo = ['a.js', 'crlf.js', 'some.js', '.env', 'foto.js', 'grande.js', 'igual.js'];
  por('a.js', '1\n2\n3\n'); por('crlf.js', 'x\r\ny\r\n'); por('some.js', 'z\n'); por('.env', 'SENHA=falsa-de-teste\n'); por('foto.js', 'a\0b'); por('grande.js', 'g'.repeat(1024 * 1024 + 1)); por('igual.js', 'i\n');
  assert.equal(k.revisar(), null, 'nada mudou ainda');
  const so = criar({ pedido: 'crie novo.js e não mexa em mais nada', liberada: false, revisar: true, cwd: dir });
  so.antes('write_file', { path: 'so-novo.js' }); por('so-novo.js', 'n\n'.repeat(50));
  assert.equal(so.revisar(), null, 'só um arquivo novo: não há o que voltar a ser como era');
  k.antes('read_file', { path: 'a.js' });
  k.antes('edit_files', { edits: [...tudo.map((p) => ({ path: p })), null, { path: 7 }] });
  k.antes('write_file', { path: 'novo.js' });
  por('a.js', '1\nDOIS\n3\n'); por('crlf.js', 'X\ny\n'); fs.rmSync(path.join(dir, 'some.js')); por('.env', 'SENHA=outra-falsa\n'); por('foto.js', 'a\0c'); por('grande.js', 'h'); por('novo.js', 'n\nn\n');
  k.antes('edit_file', { path: 'a.js' }); // o que vale é como ele era antes da PRIMEIRA mudança
  por('a.js', '1\nDOIS\nTRES\n');
  const { mensagem: m, motivo } = k.revisar();
  assert.equal(motivo, 'o pedido limita a mudança: conferindo linha por linha o que mudou');
  assert.match(m, /a\.js:\n@@ .*\n 1\t1\n-2\t2\n-3\t3\n\+2\tDOIS\n\+3\tTRES/);
  assert.match(m, /crlf\.js:\n[^]*\+1\tX[^]*o fim de linha do arquivo inteiro também mudou/);
  assert.match(m, /some\.js: apagado \(1 linha\)/);
  assert.match(m, /novo\.js: arquivo novo \(2 linhas\)/);
  assert.doesNotMatch(m, /SENHA|falsa|\.env|foto\.js|grande\.js|igual\.js/);
  assert.equal(k.revisar(), null, 'uma vez por pedido');
});

// ---- as regras do pedido, num projeto sem testes ----
const DUAS_REGRAS = 'Em soma.js, soma(a, b) deveria somar dois números e, quando um deles não é um número, lançar um TypeError com a mensagem "só números". Hoje ela faz a conta errada. Corrija.';
function semTestes() {
  const dir = projeto();
  fs.rmSync(path.join(dir, 'soma.test.js')); fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "x" }');
  return dir;
}
const certa = "module.exports = (a, b) => { if (typeof a !== 'number' || typeof b !== 'number') throw new TypeError('só números'); return a + b; };";

test('projeto sem testes: a IA confere cada regra do pedido uma vez, conserta o que faltou, e a resposta final é a nova', async () => {
  const dir = semTestes(); const naTela = [];
  const { r, tela, pedidos } = await rodar(dir, [
    editar('a - b', 'a + b'), texto('Pronto, agora ela soma.'),
    chama('run_shell', { command: `node -e "try { console.log(require('./soma')('1', 2)) } catch (e) { console.log(e.name) }"` }),
    editar('module.exports = (a, b) => a + b;', certa), texto('Faltava recusar o que não é número. Agora as duas regras funcionam.'),
  ], { pedido: DUAS_REGRAS, cfg: { confirmShell: false, shellSandbox: 'nunca' }, onText: (t) => naTela.push(t) });
  assert.match(tela, /o projeto não tem testes: conferindo cada regra do pedido/);
  const conferir = pedidos[2].at(-1);
  assert.equal(conferir.role, 'user');
  assert.ok(conferir.parts[0].text.startsWith(MARCA));
  assert.ok(conferir.parts[0].text.includes(`«${DUAS_REGRAS}»`), 'o pedido vai de novo, inteiro');
  assert.match(conferir.parts[0].text, /você ainda não rodou o código depois dela/);
  assert.match(conferir.parts[0].text, /um caso DIFERENTE do exemplo do pedido/);
  assert.match(pedidos[3].at(-1).parts[0].functionResponse.response.result, /12/, 'a IA viu o que o código fazia com um texto');
  assert.equal(fs.readFileSync(path.join(dir, 'soma.js'), 'utf8'), `${certa}\n`);
  assert.equal(pedidos.length, 5, 'uma conferência só, mesmo com a mudança nova');
  assert.equal(r.text, 'Faltava recusar o que não é número. Agora as duas regras funcionam.');
  assert.match(naTela.join(''), /^Pronto, agora ela soma\.\n\nFaltava recusar/);
  assert.deepEqual(Conversas.paraExibicao(r.history).filter((f) => f.quem === 'voce').map((f) => f.texto), [DUAS_REGRAS]);
});

test('a conferência das regras só acontece quando vale a pena, e uma resposta "OK" não muda nada', async () => {
  const pedidosDe = async (dir, respostas, opcoes) => { const o = await rodar(dir, respostas, { pedido: DUAS_REGRAS, ...opcoes }); return [o.pedidos.length, o.r.text]; };
  const conserta = editar('a - b', 'a + b');
  assert.deepEqual(await pedidosDe(semTestes(), [conserta, texto('Pronto.'), texto('OK')]), [3, 'Pronto.']);
  assert.deepEqual(await pedidosDe(semTestes(), [conserta, texto('Pronto.')], { pedido: 'conserte a soma' }), [2, 'Pronto.'], 'um pedido curto tem uma exigência só');
  assert.deepEqual(await pedidosDe(semTestes(), [conserta, texto('Pronto.')], { pedido: `${DUAS_REGRAS} Não precisa testar.` }), [2, 'Pronto.'], 'a pessoa decide');
  assert.deepEqual(await pedidosDe(semTestes(), [conserta, texto('Pronto.')], { cfg: { conferirAoTerminar: false } }), [2, 'Pronto.'], 'desligada na config');
  assert.deepEqual(await pedidosDe(semTestes(), [conserta, texto('Pronto.')], { allowedTools: ['edit_file', 'read_file'] }), [2, 'Pronto.'], 'sem a run_shell não há como rodar');
  assert.deepEqual(await pedidosDe(semTestes(), [texto('Não mudei nada.')]), [1, 'Não mudei nada.']);
  assert.equal((await pedidosDe(projeto(), [conserta, texto('Pronto.')]))[0], 2, 'o projeto tem testes: são eles que rodam');
  // uma página se confere no navegador (print_site), não com a run_shell
  const pagina = chama('write_file', { path: 'pagina.html', content: '<h1>oi</h1>' });
  assert.deepEqual(await pedidosDe(semTestes(), [pagina, conserta, texto('Pronto.')]), [3, 'Pronto.']);
});

test('as duas conferências no mesmo pedido vão numa mensagem só', () => {
  const dir = semTestes(); const k = criar({ pedido: `${DUAS_REGRAS} Não altere mais nada.`, liberada: true, revisar: true, regras: true, cwd: dir });
  k.antes('edit_file', { path: 'soma.js' });
  fs.writeFileSync(path.join(dir, 'soma.js'), Array.from({ length: 9 }, (_, i) => `linha ${i}`).join('\n'));
  k.registrar('edit_file', { path: 'soma.js' }, 'Editado: soma.js');
  k.registrar('run_shell', { command: 'node soma.js' }, 'linha\n[exit code 0]');
  const { mensagem, motivo } = k.revisar();
  assert.equal(motivo, 'conferindo o que mudou e cada regra do pedido');
  assert.equal(mensagem.split(MARCA).length, 2);
  assert.match(mensagem, /O pedido limita o que pode mudar[^]*Este projeto não tem testes que provem a mudança\. Releia/);
  assert.equal(k.revisar(), null);
});
