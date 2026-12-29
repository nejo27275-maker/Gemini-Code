'use strict';
// v0.87.0: o modo de estudo pelo terminal — o "/estudo" do chat (src/estudo/terminal.js: o nível por apelido, a
// matéria limpa, ligar, desligar e listar; a instrução do tutor somada à do modo plano) e o "gemini-code estudo"
// (src/estudoCommands.js: o plano até a prova sem IA, os níveis e o aliado "professor"). E os conjuntos de ferramentas
// dos aliados, todos com descrição (antes, oito apareciam como "undefined" em "aliados ver").
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/estudo/terminal');
const C = require('../src/estudoCommands');
const N = require('../src/site/publico/estudo-nucleo');

const BID = String.fromCharCode(0x202e); // um caractere de direção (bidi), escrito por código para não ficar escondido aqui
const textos = (r) => r.linhas.map((l) => l.texto).join('\n');

test('estudo no terminal: /estudo liga, desliga, troca o nível pelo apelido e a matéria, e lista os níveis', () => {
  assert.equal(T.interpretar('/estudante'), null, 'outro comando');
  assert.equal(T.interpretar('oi'), null);
  // sem nada: liga com o padrão; ligado: desliga
  const ligado = T.interpretar('/estudo');
  assert.deepEqual(ligado.estudo, { nivel: N.NIVEL_PADRAO, materia: '' });
  assert.match(ligado.aviso, /^Modo de estudo LIGADO \(Por conta própria\)/);
  assert.deepEqual(T.interpretar('/estudo', { atual: ligado.estudo }).estudo, null);
  // o nível pelo jeito que a pessoa fala (com acento, maiúscula), e a matéria depois
  assert.deepEqual(T.interpretar('/estudo ENEM Física').estudo, { nivel: 'medio', materia: 'Física' });
  assert.deepEqual(T.interpretar('/Estudo médio').estudo, { nivel: 'medio', materia: '' });
  assert.deepEqual(T.interpretar('/estudo faculdade Cálculo 2').estudo, { nivel: 'superior', materia: 'Cálculo 2' });
  assert.deepEqual(T.interpretar('/estudo fundamental1').estudo.nivel, 'anos-iniciais');
  assert.deepEqual(T.interpretar('/estudo concurso').estudo.nivel, 'concurso');
  // só a matéria: o nível de antes (o atual, ou o último deste chat)
  assert.deepEqual(T.interpretar('/estudo Química', { atual: { nivel: 'superior', materia: 'Física' } }).estudo, { nivel: 'superior', materia: 'Química' });
  assert.deepEqual(T.interpretar('/estudo on', { ultimo: { nivel: 'concurso', materia: 'Direito' } }).estudo, { nivel: 'concurso', materia: 'Direito' });
  // trocar só o nível mantém a matéria
  assert.deepEqual(T.interpretar('/estudo enem', { atual: { nivel: 'livre', materia: 'Biologia' } }).estudo, { nivel: 'medio', materia: 'Biologia' });
  // desligar
  assert.equal(T.interpretar('/estudo off', { atual: { nivel: 'medio', materia: '' } }).estudo, null);
  assert.match(T.interpretar('/estudo off').aviso, /já estava desligado/);
  // listar não muda nada
  const lista = T.interpretar('/estudo niveis', { atual: { nivel: 'medio', materia: 'x' } });
  assert.deepEqual(lista.estudo, { nivel: 'medio', materia: 'x' });
  for (const n of Object.values(N.NIVEIS)) assert.ok(lista.aviso.includes(n.rotulo));
  // nada estranho vira nível: uma chave herdada é texto (a matéria), e a matéria sai limpa e curta
  assert.deepEqual(T.interpretar('/estudo __proto__').estudo, { nivel: N.NIVEL_PADRAO, materia: '__proto__' });
  assert.equal(T.acharNivel('constructor'), null);
  const sujo = T.interpretar(`/estudo medio Hist${BID}ória\n do Brasil`).estudo;
  assert.equal(sujo.nivel, 'medio');
  assert.ok(sujo.materia.startsWith('Hist') && sujo.materia.endsWith('do Brasil'), sujo.materia);
  assert.ok(!sujo.materia.includes(BID) && !sujo.materia.includes('\n'), 'sem o caractere de direção nem a quebra de linha');
  assert.ok(T.interpretar(`/estudo ${'x'.repeat(500)}`).estudo.materia.length <= N.LIMITES.materia);
});

test('estudo no terminal: a instrução do tutor vai junto da do modo plano, que continua limitando as ferramentas', () => {
  const plano = { allowedTools: ['read_file'], extraSystemInstruction: 'SÓ PLANEJE.' };
  const estudo = { nivel: 'anos-finais', materia: 'Frações' };
  const o = T.opcoes(plano, estudo);
  assert.deepEqual(o.allowedTools, ['read_file']);
  assert.ok(o.extraSystemInstruction.startsWith('SÓ PLANEJE.\n\nMODO DE ESTUDO LIGADO.'));
  assert.ok(o.extraSystemInstruction.includes(`Nível: ${N.NIVEIS['anos-finais'].rotulo}.`));
  assert.ok(o.extraSystemInstruction.includes('"Frações"'));
  assert.deepEqual(T.opcoes({}, estudo), { extraSystemInstruction: N.instrucaoDoTutor(estudo) });
  assert.equal(T.opcoes(plano, null), plano, 'desligado: as opções de antes, iguais');
  assert.deepEqual(T.opcoes(undefined, null), {});
  assert.equal(T.descrever(null), '');
  assert.equal(T.descrever(estudo), `${N.NIVEIS['anos-finais'].rotulo} · Frações`);
});

test('estudo no terminal: "gemini-code estudo plano" monta o plano até a prova sem IA, com as datas certas', async () => {
  const agora = new Date(2026, 11, 3, 10, 0); // quinta-feira, 03/12/2026, no fuso local
  const r = await C.executar(['plano', '--prova', '08/12/2026', '--assuntos', 'Frações; Porcentagem', '--minutos', '30'], { agora });
  assert.equal(r.codigo, 0);
  const t = textos(r);
  assert.match(t, /^Plano até a prova \(ter 08\/12\), uns 30 min por dia:/);
  assert.match(t, /- qui 03\/12 — aprender: Frações \(30 min\)/);
  assert.match(t, /- seg 07\/12 — revisão geral/);
  assert.match(t, /- ter 08\/12 — dia da prova/);
  assert.ok(!t.includes('**'), 'sem o Markdown no terminal');
  // a data como a pessoa escreve (o ano é o de agora) e em AAAA-MM-DD
  assert.equal(C.diaDaProva('10/12', agora), '2026-12-10');
  assert.equal(C.diaDaProva('2027-01-15', agora), '2027-01-15');
  assert.equal(C.diaDaProva('10/02', agora), '2027-02-10', 'sem o ano, em dezembro, fevereiro é o que vem');
  // os erros dizem o que fazer
  const erro = async (args, re) => { const x = await C.executar(['plano', ...args], { agora }); assert.equal(x.codigo, 1); assert.match(textos(x), re); };
  await erro([], /data da prova/);
  await erro(['--prova', '08/12/2026'], /os assuntos/);
  await erro(['--prova', '01/12/2026', '--assuntos', 'a'], /depois de hoje/);
  await erro(['--prova', '31/02/2027', '--assuntos', 'a'], /não é válida/);
  await erro(['--prova', '08/12/2026', '--assuntos', 'a', '--minutos', '5'], /de 10 a 240/);
  await erro(['--prova', '08/12/2026', '--assuntos', 'a', '--minutos', 'meia hora'], /número inteiro/);
  await erro(['--prova'], /falta o valor de --prova/);
  await erro(['--prova', '08/12/2026', '--assuntos', 'a', '--rapido'], /opção desconhecida: --rapido/);
});

test('estudo no terminal: "gemini-code estudo" lista os níveis, explica o uso e recusa o subcomando desconhecido', async () => {
  const niveis = await C.executar(['niveis']);
  assert.equal(niveis.codigo, 0);
  for (const [k, n] of Object.entries(N.NIVEIS)) assert.ok(textos(niveis).includes(`${k.padEnd(14)} ${n.rotulo}`), k);
  assert.match(textos(await C.executar(['ajuda'])), /gemini-code estudo plano --prova/);
  const x = await C.executar([`zz${BID}z`]);
  assert.equal(x.codigo, 1);
  assert.ok(!textos(x).includes(BID), 'o que a pessoa digitou volta limpo');
});

test('estudo no terminal: "gemini-code estudo aliado" cria o "professor" uma vez só, com o conjunto "estudo"', async () => {
  const criados = [];
  const aliados = { existe: (n) => criados.some((a) => a.name === n), criar: (a) => { criados.push(a); return a; } };
  const r = await C.executar(['aliado'], { aliados });
  assert.equal(r.codigo, 0);
  assert.match(textos(r), /Aliado "professor" criado/);
  assert.equal(criados.length, 1);
  assert.equal(criados[0].tools, 'estudo');
  assert.equal(criados[0].memory, 'confirmar');
  assert.match(criados[0].instructions, /não entregue a resposta de cara/);
  assert.match(criados[0].instructions, /não escreva o trabalho inteiro por ela/);
  const deNovo = await C.executar(['aliado'], { aliados });
  assert.match(textos(deNovo), /já existe/);
  assert.equal(criados.length, 1);
  assert.equal((await C.executar(['aliado', '--forcar'], { aliados })).codigo, 1);
  // o conjunto "estudo" tem a ferramenta do tutor e a web (para conferir um fato), nada que grave ou rode comandos
  const P = require('../src/personalAgents');
  assert.deepEqual(P.PRESETS.estudo, ['estudo', 'pesquisar', 'web_fetch']);
  // de verdade, num store temporário: o nome passa na regra dos aliados e o conjunto vira a lista certa
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-professor-'));
  try {
    const store = P.createPersonalAgentStore({ dir: pasta });
    assert.equal((await C.executar(['aliado'], { aliados: store })).codigo, 0);
    assert.deepEqual(store.carregar('professor').tools, ['estudo', 'pesquisar', 'web_fetch']);
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('aliados: todo conjunto de ferramentas tem descrição (nenhum aparece como "undefined" em aliados ver)', () => {
  const P = require('../src/personalAgents');
  const { DESCRICAO_PRESETS } = require('../src/personalAgentCommands');
  for (const k of Object.keys(P.PRESETS)) {
    assert.equal(typeof DESCRICAO_PRESETS[k], 'string', k);
    assert.ok(DESCRICAO_PRESETS[k].length > 10, k);
  }
  const C2 = require('../src/personalAgentCommands');
  const store = { listarConhecimento: () => [], listarMemoria: () => [] };
  for (const k of Object.keys(P.PRESETS)) {
    const tools = P.PRESETS[k] === null ? null : [...P.PRESETS[k]];
    const linhas = C2.descrever({ name: 'x', description: 'teste', instructions: 'oi', tools, memory: 'off', starters: [], model: null }, store);
    const tudo = JSON.stringify(linhas);
    assert.ok(!tudo.includes('undefined'), `${k}: ${tudo}`);
  }
});
