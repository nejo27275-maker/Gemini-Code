// tests/live.test.js — a conversa por voz (gemini-code live), com uma voz, um agente e um teclado de mentira. A de verdade, com
// som, está em tests/vozDeVerdade.test.js.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-live-'));
process.env.HOME = casa;
process.env.USERPROFILE = casa;
test.after(() => fs.rmSync(casa, { recursive: true, force: true }));

const { runLive, pareceComandoDeSaida } = require('../src/live/live');
const prompt = require('../src/ui/prompt');
const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('pareceComandoDeSaida: a palavra sozinha ou no fim da frase; no meio, ou dentro de outra coisa, não', () => {
  for (const t of ['parar', 'Sair', 'encerrar.', '  tchau  ', 'ok, pode parar', 'por hoje é só, vou sair']) assert.ok(pareceComandoDeSaida(t), t);
  for (const t of ['sair de férias mês que vem', 'crie um arquivo chamado parar.txt', 'qual a capital da França?']) assert.equal(pareceComandoDeSaida(t), false, t);
});

/**
 * Conversa inteira: `falas` é o que se ouve, na ordem (um texto, '' = ninguém falou, um Error = o microfone, ou uma função
 * que recebe { teclado, signal } e devolve isso); `agente(fala, opcoes)` responde.
 */
async function conversar({ falas, agente = async () => ({ text: 'certo.', history: [] }), demoraMs = 0, voz: trocar = {}, ...opcoes }) {
  const r = { ditas: [], cortadas: [], fechou: 0, pedidos: [], tela: '' };
  const teclado = { fn: null, quando(fn) { teclado.fn = fn; }, fechar() { r.tecladoFechou = true; }, escrever: (t) => teclado.fn && teclado.fn(t) };
  let i = 0;
  const voz = {
    criarOuvinte: (o) => {
      r.opcoesDoOuvinte = o;
      return {
        para: trocar.para || 'gemini',
        async ouvir({ signal, aoAbrir, aoEntender }) {
          aoAbrir();
          const f = falas[i++];
          const v = typeof f === 'function' ? await f({ teclado, signal }) : f;
          if (v instanceof Error) throw v;
          if (signal.aborted) return { parado: true };
          if (v) aoEntender();
          return v === undefined ? { parado: true } : v ? { texto: v } : { silencio: true };
        },
        fechar() { r.fechou += 1; },
      };
    },
    async falar(frase, { signal }) {
      r.ditas.push(frase);
      if (demoraMs) await dormir(demoraMs);
      if (signal.aborted) r.cortadas.push(frase);
    },
  };
  const tela = { write(t) { r.tela += t; } };
  await runLive({ ...opcoes, deps: { voz: { ...voz, ...trocar }, teclado, tela, runOnce: async (fala, o) => { r.pedidos.push({ fala, o }); return agente(fala, o, { teclado, r }); } } });
  return r;
}

test('live: ouve, responde falando a partir da primeira frase pronta e volta a ouvir, com a conversa inteira na memória', async () => {
  let faladoAntesDoFim = null;
  const r = await conversar({
    falas: ['', 'que horas são?', 'e amanhã?', 'pode parar'],
    async agente(fala, o, { r: agora }) {
      if (fala === 'que horas são?') {
        o.onText('São **dez** horas da ma');
        o.onText('nhã. E o dia está ');
        await dormir(30);
        faladoAntesDoFim = [...agora.ditas];
        o.onText('bonito.');
        return { text: 'São **dez** horas da manhã. E o dia está bonito.', history: [{ role: 'user', parts: [{ text: fala }] }, { role: 'model', parts: [{ text: 'São dez horas.' }] }] };
      }
      return { text: 'Amanhã é sábado.', history: [...o.history, { role: 'user', parts: [{ text: fala }] }] };
    },
  });
  assert.deepEqual(faladoAntesDoFim, ['São dez horas da manhã.'], 'a primeira frase sai enquanto o resto ainda chega, sem os asteriscos');
  assert.deepEqual(r.ditas, ['São dez horas da manhã.', 'E o dia está bonito.', 'Amanhã é sábado.', 'Até mais!']);
  assert.equal(r.pedidos[0].o.voz, true, 'o agente sabe que a resposta vai ser falada');
  assert.deepEqual(r.pedidos[0].o.history, []);
  assert.equal(r.pedidos[1].o.history.length, 2);
  assert.match(r.tela, /você disse: .*que horas são\?/);
  assert.match(r.tela, /vai para o Gemini, do Google/, 'diz para onde vai o som');
  assert.equal(r.fechou, 1, 'o microfone fecha no fim');
  assert.equal(r.tecladoFechou, true);
  assert.equal(r.opcoesDoOuvinte.pausaMs, 1000);
});

test('live: a palavra de saída não vai para o agente; sem voz, tudo por escrito', async () => {
  assert.equal((await conversar({ falas: ['sair'] })).pedidos.length, 0);
  const r = await conversar({ falas: ['oi', 'sair'], vozAtiva: false, agente: async () => ({ text: 'olá!', history: [] }) });
  assert.deepEqual(r.ditas, []);
  assert.match(r.tela, /olá!/);
  assert.equal(r.pedidos[0].o.voz, false);
});

test('live: Enter corta a fala (o texto continua chegando), e o que a pessoa escreve vale como fala', async () => {
  const r = await conversar({
    demoraMs: 40,
    falas: [async ({ teclado }) => { teclado.escrever('escrevi isto'); return 'não era para valer'; }, 'sair'],
    async agente(fala, o, { teclado }) {
      o.onText('Primeira frase aqui. Segunda frase aqui. ');
      await dormir(10);
      teclado.escrever('');
      o.onText('Terceira frase aqui.');
      return { text: 'Primeira frase aqui. Segunda frase aqui. Terceira frase aqui.', history: [] };
    },
  });
  assert.deepEqual(r.pedidos.map((p) => p.fala), ['escrevi isto']);
  assert.deepEqual(r.ditas, ['Primeira frase aqui.', 'Até mais!'], 'as que estavam na fila e as que ainda viriam não são faladas');
  assert.deepEqual(r.cortadas, ['Primeira frase aqui.']);
  assert.match(r.tela, /Terceira frase aqui\./);
  assert.match(r.tela, /parei de falar/);
});

test('live: uma permissão no meio é respondida no teclado, com um aviso falado, e a conversa segue', async () => {
  const perguntas = [];
  const voltar = prompt.definirPerguntador(async (p) => { perguntas.push(p); return 's'; });
  try {
    let resposta = [];
    const r = await conversar({
      falas: ['apague o arquivo', 'sair'],
      async agente() { resposta = [await prompt.ask('Apagar? (s/n) '), await prompt.ask('Tem certeza? (s/n) ')]; return { text: 'Apaguei.', history: [] }; },
    });
    assert.deepEqual(perguntas, ['Apagar? (s/n) ', 'Tem certeza? (s/n) ']);
    assert.deepEqual(resposta, ['s', 's']);
    assert.deepEqual(r.ditas, ['Preciso da sua permissão: olhe a tela e responda no teclado.', 'Preciso da sua permissão: olhe a tela e responda no teclado.', 'Apaguei.', 'Até mais!']);
    // no fim, quem responde volta a ser quem era
    assert.equal(await prompt.ask('outra? '), 's');
    assert.equal(perguntas.length, 3);
  } finally { voltar(); }
});

test('live: um erro num turno é dito e a conversa continua de onde estava; um microfone que não abre encerra', async () => {
  const parcial = [{ role: 'user', parts: [{ text: 'pergunta 1' }] }, { role: 'model', parts: [{ text: 'comecei' }] }];
  let vez = 0;
  let r = await conversar({
    falas: ['pergunta 1', 'continue', 'sair'],
    async agente() { vez += 1; if (vez === 1) throw Object.assign(new Error('a cota acabou'), { historicoParcial: parcial }); return { text: 'Pronto.', history: [] }; },
  });
  assert.match(r.ditas[0], /a cota acabou/);
  assert.deepEqual(r.pedidos[1].o.history, parcial, 'o que já foi feito não se perde');
  r = await conversar({ falas: [new Error('não achei um microfone neste computador.')] });
  assert.match(r.tela, /Não consegui ouvir: não achei um microfone/);
  assert.equal(r.fechou, 1);
  // só a transcrição falhou: dá para tentar de novo
  r = await conversar({ falas: [Object.assign(new Error('sem internet'), { texto: true }), 'oi', 'sair'] });
  assert.equal(r.pedidos.length, 1);
});

test('live: a voz que falha não derruba a conversa (segue por escrito), e sem ninguém falar ela termina sozinha', async () => {
  let r = await conversar({ falas: ['oi', 'de novo', 'sair'], agente: async (fala) => ({ text: `resposta a ${fala}`, history: [] }), voz: { para: 'aqui', falar: async () => { throw new Error('sem saída de som'); } } });
  assert.deepEqual(r.pedidos.map((p) => p.fala), ['oi', 'de novo']);
  assert.match(r.tela, /sigo por escrito: sem saída de som/);
  assert.match(r.tela, /resposta a de novo/);
  assert.match(r.tela, /o som não sai dele/, 'com o Whisper, diz que fica neste computador');
  r = await conversar({ falas: ['', '', ''], caladoMaxMs: 0 });
  assert.match(r.tela, /encerrei a conversa e fechei o microfone/);
  assert.equal(r.fechou, 1);
});

test('live: sem como ouvir, diz o que falta antes de começar', async () => {
  const voz = { criarOuvinte: () => { throw new Error('para ouvir, falta um programa de gravação.'); } };
  await assert.rejects(() => runLive({ deps: { voz } }), /falta um programa de gravação/);
});
