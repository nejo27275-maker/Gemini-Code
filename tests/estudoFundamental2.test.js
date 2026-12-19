'use strict';
// v0.104.0: o modo de estudo para o Fundamental 2 (6º ao 9º ano): um nível por ano com o que a BNCC pede, os
// assuntos pelo terminal ("gemini-code estudo topicos 7") e a proteção de quem é menor de idade na instrução do tutor.
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../src/site/publico/estudo-nucleo');
const T = require('../src/estudo/terminal');
const cmds = require('../src/estudoCommands');

test('um nível por ano do Fundamental 2, com a idade e os assuntos daquele ano', () => {
  for (const ano of [6, 7, 8, 9]) {
    const n = N.NIVEIS[`${ano}ano`];
    assert.ok(n, `${ano}ano`);
    assert.equal(n.rotulo, `Fundamental 2 — ${ano}º ano`);
    assert.match(n.como, new RegExp(`no ${ano}º ano`));
    for (const m of ['Matemática', 'Português', 'Ciências', 'História', 'Geografia', 'Inglês']) {
      assert.ok(N.TOPICOS_F2[ano][m].length >= 5, `${ano}º ano, ${m}`);
      assert.ok(n.como.includes(`${m}: ${N.TOPICOS_F2[ano][m][0]}`));
    }
  }
  assert.match(N.NIVEIS['9ano'].como, /Bhaskara/);
  assert.match(N.NIVEIS['6ano'].como, /frações/);
  assert.match(N.NIVEIS['anos-finais'].como, /pergunte numa frase/, 'sem o ano, o tutor pergunta');
  assert.equal(Object.isFrozen(N.TOPICOS_F2[7]), true);
});

test('topicosDoAno: o ano inteiro ou uma matéria (sem acento, pelo começo); ano ou matéria errados dão erro claro', () => {
  assert.deepEqual(Object.keys(N.topicosDoAno(7).materias), ['Matemática', 'Português', 'Ciências', 'História', 'Geografia', 'Inglês']);
  assert.deepEqual(Object.keys(N.topicosDoAno('9', 'matematica').materias), ['Matemática']);
  assert.deepEqual(Object.keys(N.topicosDoAno(8, 'HIST').materias), ['História']);
  const copia = N.topicosDoAno(6, 'ingles').materias['Inglês'];
  copia.push('x');
  assert.equal(N.TOPICOS_F2[6]['Inglês'].includes('x'), false, 'quem recebe não muda a tabela');
  for (const ano of [5, 10, 'abc', {}, null]) assert.throws(() => N.topicosDoAno(ano), /6, 7, 8 ou 9/);
  assert.throws(() => N.topicosDoAno(7, 'astrologia'), /matéria desconhecida/);
  assert.throws(() => N.topicosDoAno(7, 'constructor'), /matéria desconhecida/);
});

test('a instrução do tutor protege criança e adolescente (e só eles)', () => {
  for (const nivel of ['anos-iniciais', 'anos-finais', '6ano', '7ano', '8ano', '9ano']) {
    const i = N.instrucaoDoTutor({ nivel, materia: 'Frações' });
    assert.match(i, /nunca peça o nome completo, a escola, o endereço/, nivel);
    assert.match(i, /Disque 100/);
    assert.match(i, /188/);
    assert.equal(N.ehMenor(nivel), true);
  }
  for (const nivel of ['medio', 'superior', 'concurso', 'livre', 'qualquer']) {
    assert.doesNotMatch(N.instrucaoDoTutor({ nivel }), /Disque 100/, nivel);
    assert.equal(N.ehMenor(nivel), false);
  }
});

test('/estudo no terminal entende o ano do jeito que a pessoa escreve', () => {
  for (const [termo, nivel] of [['7ano', '7ano'], ['7º', '7ano'], ['7o', '7ano'], ['7', '7ano'], ['sétimo', '7ano'], ['Nono', '9ano'], ['6-ano', '6ano'], ['oitavo', '8ano']]) {
    assert.equal(T.acharNivel(termo), nivel, termo);
  }
  assert.equal(T.acharNivel('5ano'), null);
});

test('gemini-code estudo topicos 7 [matéria]', async () => {
  const texto = (r) => r.linhas.map((l) => l.texto).join('\n');
  let r = await cmds.executar(['topicos', '7', 'matemática']);
  assert.equal(r.codigo, 0);
  assert.match(texto(r), /7º ano/);
  assert.match(texto(r), /equações do 1º grau/);
  assert.doesNotMatch(texto(r), /Português/);
  r = await cmds.executar(['topicos', '9º']);
  assert.equal(r.codigo, 0);
  assert.match(texto(r), /Inglês:/);
  r = await cmds.executar(['topicos']);
  assert.equal(r.codigo, 1);
  r = await cmds.executar(['topicos', '4']);
  assert.equal(r.codigo, 1);
  assert.match(texto(r), /6, 7, 8 ou 9/);
  assert.match(texto(await cmds.executar(['niveis'])), /Fundamental 2 — 8º ano/);
});

test('v0.105.0: refazer só as erradas (as alternativas em outra ordem, a certa acompanha) e os temas do nível', () => {
  const quiz = N.validarQuiz({ titulo: 'Frações', materia: 'Matemática', perguntas: [
    { pergunta: '1/2 + 1/2?', opcoes: ['1', '2', '1/4'], certa: 0, explicacao: 'Metade mais metade é um inteiro.' },
    { pergunta: '2 × 3?', opcoes: ['5', '6'], certa: 1 },
    { pergunta: '3/3?', opcoes: ['1', '0', '3'], certa: 0 },
  ] });
  const r = N.corrigir(quiz, [1, 1, null]); // errou a 1ª, acertou a 2ª, pulou a 3ª
  let n = 0;
  const sorte = () => [0.1, 0.9, 0.5, 0.2][n++ % 4];
  const q = N.refazerErradas(quiz, r.itens, { sorte });
  assert.equal(q.titulo, 'Refazer: Frações');
  assert.equal(q.materia, 'Matemática');
  assert.deepEqual(q.perguntas.map((p) => p.pergunta), ['1/2 + 1/2?', '3/3?']);
  for (const [i, p] of q.perguntas.entries()) {
    const orig = quiz.perguntas[i === 0 ? 0 : 2];
    assert.equal(p.opcoes[p.certa], orig.opcoes[orig.certa], 'a certa continua certa');
    assert.deepEqual([...p.opcoes].sort(), [...orig.opcoes].sort());
  }
  assert.equal(q.perguntas[0].explicacao, 'Metade mais metade é um inteiro.');
  // refazer de novo não empilha o "Refazer:"
  assert.equal(N.refazerErradas(q, N.corrigir(q, [null, null]).itens).titulo, 'Refazer: Frações');
  assert.equal(N.refazerErradas(quiz, N.corrigir(quiz, [0, 1, 0]).itens), null, 'acertou tudo');
  assert.equal(N.refazerErradas(quiz, null), null);
  assert.throws(() => N.refazerErradas({ perguntas: [] }, []));

  assert.deepEqual(N.temasDoNivel('8ano'), N.topicosDoAno(8).materias);
  for (const fora of ['medio', 'fundamental', 'xyz', undefined]) assert.equal(N.temasDoNivel(fora), null, String(fora));
});
