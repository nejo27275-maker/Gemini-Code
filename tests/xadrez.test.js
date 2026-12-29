'use strict';
// v0.61.0: o xadrez — as regras (perft nas posições de referência, roque, en passant, promoção, fim de jogo), FEN,
// notação em português e em inglês, PGN, a máquina e os níveis, o professor (avaliar o lance, dica, explicar,
// armadilhas conhecidas), os problemas e as lições conferidos pelo motor, o cálculo num worker_thread (prazo e
// "Parar"), a ferramenta "xadrez", o site (a página, o contexto da partida, o evento "xadrez") e o comando.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-xadrez-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');

const X = require('../src/site/publico/xadrez-motor');
const { calcular } = require('../src/xadrez/calcular');
const eventos = require('../src/xadrez/eventos');
const ferramenta = require('../src/tools/xadrezTools');
const comandos = require('../src/xadrezCommands');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const partidaCom = (lances, fen = X.INICIO) => {
  const p = X.criarPartida(fen);
  for (const l of lances.split(/\s+/).filter(Boolean)) assert.ok(X.jogar(p, l).ok, `lance ${l} deveria ser legal (${X.paraFen(p.pos)})`);
  return p;
};
const material = (pos, lado) => {
  const V = [0, 100, 320, 330, 500, 900, 0];
  let n = 0;
  for (let s = 0; s < 64; s++) { const x = pos.t[s]; if (x) n += (X.cor(x) === lado ? 1 : -1) * V[X.tipo(x)]; }
  return n;
};

// ---------------------------------------------------------------------------
// Regras
// ---------------------------------------------------------------------------
test('perft: a contagem exata de lances nas posições de referência (o teste padrão de um gerador)', () => {
  const casos = [
    [X.INICIO, 4, 197281],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862], // "kiwipete": roques, en passant, promoção
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238], // en passant que descobre xeque
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
    ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3, 89890],
  ];
  for (const [fen, prof, esperado] of casos) assert.equal(X.perft(X.deFen(fen), prof), esperado, fen);
});

test('FEN: ida e volta, e recusa o que não é uma posição possível', () => {
  for (const fen of [X.INICIO, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/8/8/4k3/8/8/8/R3K3 w Q - 3 40', 'rnbqkbnr/pppp1ppp/8/4pP2/8/8/PPPPP1PP/RNBQKBNR w KQkq e6 0 3']) {
    assert.equal(X.paraFen(X.deFen(fen)), fen);
  }
  for (const ruim of ['', 'x', '8/8/8/8/8/8/8/8 w - - 0 1', '4k3/8/8/8/8/8/8/4K2P w - - 0 1', 'P3k3/8/8/8/8/8/8/4K3 w - - 0 1',
    '4k3/8/8/8/8/8/8/4K3 x - - 0 1', '4k3/8/8/8/8/8/8/4K3 w XYZ - 0 1', '4k3/8/8/8/8/8/8/4K3 w - e4 0 1',
    '4k3/4R3/8/8/8/8/8/4K3 w - - 0 1', // as pretas (que não jogam) em xeque
    'kk6/8/8/8/8/8/8/4K3 w - - 0 1', '4k3/8/8/8/8/8/8/4K3', '4k3/8/8/8/8/8/9/4K3 w - - 0 1']) {
    assert.throws(() => X.deFen(ruim), undefined, ruim);
  }
  // o roque anotado sem o rei e a torre no lugar é descartado
  assert.equal(X.paraFen(X.deFen('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1')).split(' ')[2], '-');
});

test('roque: não passa por casa atacada, não sai do xeque; en passant; promoção com as quatro peças', () => {
  const roque = (fen) => X.lancesLegais(X.deFen(fen)).filter((m) => X.marcasL(m) & 4).map((m) => X.uci(m)).sort();
  assert.deepEqual(roque('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), ['e1c1', 'e1g1']);
  assert.deepEqual(roque('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1').filter((u) => u === 'e1g1'), [], 'f2 atacada... a torre em f2 ataca f1');
  assert.deepEqual(roque('4k3/8/8/8/8/8/8/R3K2r w Q - 0 1'), [], 'em xeque não roca');
  assert.deepEqual(roque('4k3/8/8/8/8/8/8/RN2K3 w Q - 0 1'), [], 'peça no caminho');
  // en passant: só no lance seguinte
  const p = partidaCom('e4 a6 e5 d5');
  assert.ok(X.lerLance(p.pos, 'exd6'), 'en passant logo depois do avanço duplo');
  const r = X.jogar(p, 'exd6');
  assert.equal(r.san, 'exd6');
  assert.equal(p.pos.t[X.casaDe('d5')], 0, 'o peão tomado sai do tabuleiro');
  const q = partidaCom('e4 a6 e5 d5 Cf3 h6');
  assert.equal(X.lerLance(q.pos, 'exd6'), null, 'um lance depois, não vale mais');
  // promoção
  const pr = X.deFen('8/4P3/8/8/8/k7/8/4K3 w - - 0 1');
  assert.equal(X.lancesLegais(pr).filter((m) => X.deL(m) === X.casaDe('e7')).length, 4);
  const g = X.criarPartida('8/4P3/8/8/8/k7/8/4K3 w - - 0 1');
  assert.equal(X.jogar(g, 'e8=C').san, 'e8=C');
  assert.equal(X.tipo(g.pos.t[X.casaDe('e8')]), X.N, 'virou cavalo');
});

test('fim de jogo: mate, afogamento, material insuficiente, 50 lances e repetição tripla', () => {
  assert.deepEqual(X.situacao(partidaCom('f3 e5 g4 Dh4').pos), { fim: true, xeque: true, resultado: '0-1', motivo: 'xeque-mate' });
  assert.equal(X.situacao(X.deFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).motivo, 'afogamento (rei sem lance e sem estar em xeque)');
  // (c6 e f3 são casas da mesma cor; c7 e f3, de cores diferentes)
  for (const fen of ['8/8/4k3/8/8/4K3/8/8 w - - 0 1', '8/8/4k3/8/8/4KB2/8/8 w - - 0 1', '8/8/4k3/8/8/4KN2/8/8 w - - 0 1', '8/8/2b1k3/8/8/4KB2/8/8 w - - 0 1']) {
    assert.equal(X.situacao(X.deFen(fen)).motivo, 'material insuficiente para dar mate', fen);
  }
  assert.equal(X.situacao(X.deFen('8/2b5/4k3/8/8/4KB2/8/8 w - - 0 1')).fim, false, 'bispos em cores diferentes ainda dão mate');
  assert.equal(X.situacao(X.deFen('8/8/4k3/8/8/4K3/8/R7 w - - 100 80')).motivo, 'regra dos 50 lances');
  const rep = partidaCom('Cf3 Cf6 Cg1 Cg8 Cf3 Cf6 Cg1 Cg8');
  assert.equal(X.situacao(rep.pos).motivo, 'repetição tripla da posição');
});

// ---------------------------------------------------------------------------
// Notação e PGN
// ---------------------------------------------------------------------------
test('notação: português e inglês, desambiguação, xeque e mate, e o que a pessoa ou a IA escreve', () => {
  const p = X.deFen('4k3/8/8/8/8/2N3N1/8/4K3 w - - 0 1');
  const m = X.lerLance(p, 'Cce4');
  assert.ok(m);
  assert.equal(X.san(p, m), 'Cce4');
  assert.equal(X.san(p, m, { idioma: 'en' }), 'Nce4');
  assert.equal(X.lerLance(p, 'Ce4'), null, 'ambíguo sem a coluna de origem');
  const ini = X.deFen(X.INICIO);
  for (const t of ['e4', 'e2e4', 'e2-e4', 'E4'.toLowerCase(), '1.e4', '1. e4']) assert.equal(X.uci(X.lerLance(ini, t)), 'e2e4', t);
  for (const t of ['Cf3', 'Nf3', 'nf3', 'g1f3', 'Cf3+', 'Cf3!']) assert.equal(X.uci(X.lerLance(ini, t)), 'g1f3', t);
  assert.equal(X.lerLance(ini, 'Dh5'), null, 'ilegal: o caminho está fechado');
  assert.equal(X.lerLance(ini, 'xyz'), null);
  assert.equal(X.lerLance(ini, 'a'.repeat(500)), null, 'texto comprido não trava nem quebra');
  // roque com zero ou com O; captura de peão sem o "x"
  const r = X.deFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(X.uci(X.lerLance(r, '0-0')), 'e1g1');
  assert.equal(X.uci(X.lerLance(r, 'O-O-O')), 'e1c1');
  const c = partidaCom('e4 d5');
  assert.equal(X.uci(X.lerLance(c.pos, 'ed5')), 'e4d5');
  // "Rf1": em português é o rei; com preferir 'en' (o PGN), a torre
  const rt = X.deFen('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.equal(X.uci(X.lerLance(rt, 'Rf1')), 'e1f1');
  assert.equal(X.uci(X.lerLance(rt, 'Rf1', { preferir: 'en' })), 'h1f1');
  assert.equal(X.uci(X.lerLance(rt, 'Tf1')), 'h1f1');
  // xeque e mate no fim
  assert.equal(partidaCom('f3 e5 g4').pos && X.san(partidaCom('f3 e5 g4').pos, X.lerLance(partidaCom('f3 e5 g4').pos, 'Dh4')), 'Dh4#');
});

test('PGN: exporta em inglês, lê comentários e variantes, respeita o FEN e o "Rf1" de torre', () => {
  const p = partidaCom('e4 e5 Cf3 Cc6 Bb5 a6');
  const pgn = X.paraPgn(p, { brancas: 'Ana "A"', pretas: 'Bia', data: '2026.11.18' });
  assert.match(pgn, /\[White "Ana {2}A "\]/, 'as aspas não quebram a tag');
  assert.match(pgn, /1\. e4 e5 2\. Nf3 Nc6 3\. Bb5 a6 \*/);
  assert.deepEqual(X.dePgn(pgn).lances, p.lances);
  const com = X.dePgn('[Event "x"]\n1. e4 {um comentário} e5 (1... c5 2. Nf3) 2. Nf3 $1 Nc6 ; fim da linha\n3. Bb5 1-0');
  assert.deepEqual(com.sans, ['e4', 'e5', 'Cf3', 'Cc6', 'Bb5']);
  const fen = X.dePgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1"]\n\n1. Rf1 Kd7 *');
  assert.deepEqual(fen.lances, ['h1f1', 'e8d7'], 'no PGN, Rf1 é a torre');
  assert.match(X.paraPgn(fen), /\[FEN "4k3\/8\/8\/8\/8\/8\/8\/R3K2R w KQ - 0 1"\]/);
  assert.throws(() => X.dePgn('1. e4 e5 2. Ke3 Ke6 3. Qh5 Kxh5'), /lance ilegal no PGN/);
});

// ---------------------------------------------------------------------------
// A máquina, o professor, os problemas, as lições e as armadilhas
// ---------------------------------------------------------------------------
test('a máquina: lance legal em todos os níveis; os níveis altos acham o mate e não entregam a dama', () => {
  const p = X.deFen(X.INICIO);
  for (let n = 1; n <= 8; n++) {
    const r = X.lanceDaMaquina(p, { nivel: n, aleatorio: () => 0.5 });
    assert.ok(X.lerLance(p, r.uci), `nível ${n}: ${r.uci}`);
  }
  for (const prob of X.PROBLEMAS.filter((x) => x.tarefa === 'mate em 1')) {
    const pos = X.deFen(prob.fen);
    const r = X.lanceDaMaquina(pos, { nivel: 5 });
    const q = X.copiar(pos);
    X.fazer(q, X.lerLance(pos, r.uci));
    assert.equal(X.situacao(q).motivo, 'xeque-mate', `${prob.id}: a máquina achou ${r.san}`);
  }
  // a dama atacada por um peão: nível 4 não deixa ela lá
  const d = X.deFen('rnb1kbnr/pppp1ppp/8/4p3/3Pq3/2N5/PPP1PPPP/R1BQKBNR b KQkq - 1 3');
  const r = X.lanceDaMaquina(d, { nivel: 4 });
  const depois = X.copiar(d);
  X.fazer(depois, X.lerLance(d, r.uci));
  assert.ok(material(depois, X.PRETO) >= 0 || r.san.startsWith('D'), `a máquina salvou a dama? ${r.san}`);
  assert.equal(X.lanceDaMaquina(X.deFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), null, 'afogado: nenhum lance');
});

test('os problemas: a solução é legal e cumpre a tarefa; conferir aceita outro mate; nunca revelam no enunciado', () => {
  for (const prob of X.PROBLEMAS) {
    const pos = X.deFen(prob.fen);
    const m = X.lerLance(pos, prob.solucao);
    assert.ok(m, `${prob.id}: a solução ${prob.solucao} é legal`);
    assert.equal(X.conferirProblema(prob, prob.solucao).certo, true, prob.id);
    if (prob.tarefa === 'mate em 1') {
      const q = X.copiar(pos);
      X.fazer(q, m);
      assert.equal(X.situacao(q).motivo, 'xeque-mate', prob.id);
    } else {
      // ganha material de verdade: a busca, do lado de quem resolve, vê o ganho
      const r = X.buscar(pos, { profundidade: 4, tempoMs: 5000, multi: 64 });
      const ganho = r.todos.find((x) => x.m === m).v - material(pos, pos.vez);
      assert.ok(ganho >= prob.ganho - 150, `${prob.id}: ganho ${ganho} (esperado ~${prob.ganho})`);
      assert.equal(r.todos[0].m, m, `${prob.id}: é o melhor lance (${X.san(pos, r.todos[0].m)})`);
    }
    assert.doesNotMatch(prob.dica, new RegExp(prob.solucao.replace(/[+#]/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${prob.id}: a dica não entrega o lance`);
  }
  assert.equal(X.conferirProblema(X.PROBLEMAS[0], 'Kf1').certo, false);
  assert.equal(X.conferirProblema(X.PROBLEMAS[0], 'zz').certo, false);
});

test('as lições: posições válidas e com jogo; as armadilhas: a linha é legal e termina em mate ou perda', () => {
  for (const l of X.LICOES) {
    assert.ok(l.titulo && l.texto.length > 40, l.id);
    if (l.fen) assert.equal(X.situacao(X.deFen(l.fen)).fim, false, l.id);
  }
  for (const a of X.ARMADILHAS) {
    const p = partidaCom(a.antes);
    const quem = p.pos.vez;
    assert.ok(X.jogar(p, a.lance).ok, `${a.nome}: o lance que cai`);
    for (const l of a.linha.split(' ')) assert.ok(X.jogar(p, l, { preferir: 'en' }).ok, `${a.nome}: ${l}`);
    const sit = X.situacao(p.pos);
    assert.ok(sit.motivo === 'xeque-mate' || material(p.pos, quem) <= -200, `${a.nome}: ${sit.motivo || material(p.pos, quem)}`);
    assert.ok(X.armadilha(partidaCom(a.antes).sansEn, a.lance), a.nome);
  }
});

test('o professor: classifica, explica, avisa a armadilha que a busca curta não vê, e dá a dica em três passos', () => {
  const ini = partidaCom('e4 e5');
  const bom = X.avaliarLance(ini.pos, X.lerLance(ini.pos, 'Cf3'), { profundidade: 3 });
  assert.ok(['melhor', 'bom'].includes(bom.classe), bom.classe);
  assert.match(bom.explicacao, /cavalo vai de g1 para f3/i);
  // entregar a dama
  const d = partidaCom('e4 e5 Dh5 Cc6');
  const ruim = X.avaliarLance(d.pos, X.lerLance(d.pos, 'Dxe5'), { profundidade: 3 });
  assert.equal(ruim.classe, 'erro grave');
  assert.ok(ruim.melhor && ruim.melhor.san, 'mostra o melhor');
  // Blackburne-Shilling: a busca curta acha 4.Cxe5 bom; o professor avisa
  const bs = partidaCom('e4 e5 Cf3 Cc6 Bc4 Cd4');
  const caiu = X.avaliarLance(bs.pos, X.lerLance(bs.pos, 'Cxe5'), { profundidade: 3, anteriores: bs.sansEn });
  assert.equal(caiu.classe, 'erro');
  assert.equal(caiu.armadilha.nome, 'armadilha de Blackburne-Shilling');
  assert.match(caiu.explicacao, /Dg5/);
  assert.notEqual(caiu.melhor.uci, 'f3e5', 'o "melhor" não é o próprio lance');
  assert.throws(() => X.avaliarLance(ini.pos, null), /lance ilegal/);
  // explicar: garfo de cavalo, e o lance do adversário vira uma chance
  const garfo = X.deFen(X.PROBLEMAS.find((p) => p.id === 'garfo-cavalo').fen);
  assert.match(X.explicar(garfo, X.lerLance(garfo, 'Nc7+')).texto, /garfo/i);
  const adv = partidaCom('e4 b5 Cf3');
  assert.match(X.explicar(adv.pos, X.lerLance(adv.pos, 'e5'), { deQuem: 'adversario' }).texto, /Repare: .*Dá para aproveitar\?/);
  assert.doesNotMatch(X.explicar(X.deFen('7k/8/6K1/8/8/8/8/4Q3 w - - 0 1'), X.lerLance(X.deFen('7k/8/6K1/8/8/8/8/4Q3 w - - 0 1'), 'Qe8')).texto, /abertura|dama sai cedo/, 'sem dica de abertura num final');
  // dica: 1) a peça; 2) a ideia; 3) o lance
  const m1 = X.deFen(X.PROBLEMAS[0].fen);
  assert.match(X.dica(m1, { passo: 1 }).texto, /Olhe para a torre em d1/);
  assert.equal(X.dica(m1, { passo: 3 }).san, 'Td8#');
  assert.match(X.notaEmPalavras(0, X.BRANCO), /equilibrada/);
  assert.match(X.notaEmPalavras(99999, X.BRANCO), /brancas dão mate em 1 lance$/);
});

test('responder (o pedido do Worker, da página e do servidor): números limitados e pedidos ruins recusados', () => {
  const r = X.responder({ tipo: 'lance', fen: X.INICIO, nivel: 999 });
  assert.equal(r.nivel, 999, 'o nível pedido volta como veio...');
  assert.ok(X.lerLance(X.deFen(X.INICIO), r.uci), '...mas o lance é o do nível 8, legal');
  assert.throws(() => X.responder({ tipo: 'avaliar', fen: X.INICIO, lance: 'e2e5' }), /ilegal/);
  assert.throws(() => X.responder({ tipo: 'rodar', fen: X.INICIO }), /desconhecido/);
  assert.throws(() => X.responder({ tipo: 'lance', fen: 'lixo' }), /FEN/);
  assert.throws(() => X.responder(null), /FEN/);
  const t0 = Date.now();
  X.responder({ tipo: 'analisar', fen: X.INICIO, profundidade: 1e9, tempoMs: 300 });
  assert.ok(Date.now() - t0 < 3000, 'profundidade e tempo limitados');
  // o histórico só vale se terminar na posição pedida (a repetição conta)
  const rep = partidaCom('Cf3 Cf6 Cg1 Cg8 Cf3 Cf6 Cg1');
  const a = X.responder({ tipo: 'analisar', fen: X.paraFen(rep.pos), historico: rep.pos.historico, profundidade: 2, tempoMs: 500 });
  assert.ok(a.melhores.length);
  assert.ok(X.responder({ tipo: 'analisar', fen: X.INICIO, historico: [1, 2, 3, 'x', null], profundidade: 1 }));
});

// ---------------------------------------------------------------------------
// O cálculo fora da linha principal
// ---------------------------------------------------------------------------
test('calcular: num worker_thread, com prazo, e o "Parar" (src/emAndamento.js) corta na hora', async () => {
  const r = await calcular({ tipo: 'dica', fen: X.PROBLEMAS[0].fen, passo: 3 });
  assert.equal(r.san, 'Td8#');
  await assert.rejects(calcular({ tipo: 'analisar', fen: X.INICIO, profundidade: 8, tempoMs: 10000 }, { prazoMs: 200 }), /passou de 200 ms/);
  const t0 = Date.now();
  setTimeout(() => require('../src/emAndamento').interromperTodos(), 150);
  await assert.rejects(calcular({ tipo: 'analisar', fen: X.INICIO, profundidade: 8, tempoMs: 10000 }), (e) => e.parado === true);
  assert.ok(Date.now() - t0 < 3000, 'parou logo');
  const c = new AbortController();
  c.abort();
  await assert.rejects(calcular({ tipo: 'lance', fen: X.INICIO }, { signal: c.signal }), (e) => e.parado === true);
  await assert.rejects(calcular({ tipo: 'avaliar', fen: X.INICIO, lance: 'e2e5' }), /ilegal/);
});

// ---------------------------------------------------------------------------
// A ferramenta
// ---------------------------------------------------------------------------
test('ferramenta xadrez: sob demanda, liga na sessão do site, e o preset do aliado', () => {
  const tools = require('../src/tools');
  assert.ok(tools.nomesSobDemanda().includes('xadrez'));
  assert.ok(tools.LIGAVEIS_NA_SESSAO.includes('xadrez'));
  assert.ok(!['camera', 'saude_registrar', 'redes', 'computador'].some((n) => tools.LIGAVEIS_NA_SESSAO.includes(n)));
  const pa = require('../src/personalAgents');
  assert.deepEqual(pa.PRESETS.xadrez, ['xadrez', 'pesquisar', 'web_fetch']);
  const perm = require('../src/permissions');
  if (typeof perm.alvos === 'function') assert.equal(perm.alvos('xadrez', { acao: 'avaliar_lance', lance: 'e2e4' })[0], 'avaliar_lance e2e4');
  // o esquema passa pelo conversor do Gemini sem palavras que a API recusa
  const g = require('../src/schemaGemini');
  const conv = g.paraGemini || g.converter || g.esquemaParaGemini;
  if (typeof conv === 'function') assert.ok(conv(ferramenta.declarations[0].parameters));
});

test('ferramenta xadrez: analisar, avaliar, legais, jogar, abertura, problemas sem a solução, lições e PGN', async () => {
  const x = (args) => ferramenta.execute('xadrez', args);
  const corredor = X.PROBLEMAS.find((p) => p.id === 'mate-corredor');
  const an = await x({ acao: 'analisar', fen: corredor.fen, profundidade: 3 });
  assert.match(an, /brancas dão mate em 1 lance/);
  assert.match(an, /1\. Td8# \(d1d8\)/);
  assert.match(an, /Tabuleiro/);
  const av = await x({ acao: 'avaliar_lance', lances: '1.e4 e5 2.Cf3 Cc6 3.Bc4 Cd4', lance: 'Cxe5', profundidade: 3 });
  assert.match(av, /Erro/);
  assert.match(av, /Blackburne-Shilling/);
  assert.match(await x({ acao: 'legais' }), /20 lance\(s\): .*Cf3 \(g1f3\)/);
  const j = await x({ acao: 'jogar', sequencia: 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7', notacao: 'en' });
  assert.match(j, /a partida acabou: xeque-mate/);
  assert.match(await x({ acao: 'jogar', sequencia: 'e4 e4' }), /Parou no lance "e4"/);
  assert.match(await x({ acao: 'abertura', lances: 'e4 c5' }), /Siciliana/);
  assert.match(await x({ acao: 'abertura', fen: corredor.fen }), /não começou da posição inicial/);
  const lista = await x({ acao: 'problemas' });
  assert.match(lista, /mate-corredor/);
  const prob = await x({ acao: 'problema', id: 'mate-corredor' });
  assert.doesNotMatch(prob, /Td8|Rd8/, 'o enunciado não entrega a solução');
  assert.match(await x({ acao: 'conferir', id: 'mate-corredor', lance: 'Td8' }), /^Certo!/);
  assert.match(await x({ acao: 'conferir', id: 'mate-corredor', lance: 'h3' }), /^Ainda não/);
  assert.match(await x({ acao: 'licoes' }), /mate-torre/);
  assert.match(await x({ acao: 'licao', id: 'oposicao' }), /oposição/);
  assert.match(await x({ acao: 'pgn', lances: 'e4 e5' }), /1\. e4 e5 \*/);
  assert.match(await x({ acao: 'dica', fen: corredor.fen, passo: 1 }), /Dica 1\/3: Olhe para a torre/);
  assert.match(await x({ acao: 'lance_da_maquina', fen: corredor.fen, nivel: 6 }), /Td8#/);
  assert.match(await x({ acao: 'explicar', lance: 'e4' }), /Ocupa o centro/);
  // erros claros
  assert.match(await x({ acao: 'voar' }), /precisa ser uma de/);
  assert.match(await x({ acao: 'analisar', fen: 'lixo' }), /FEN inválido/);
  assert.match(await x({ acao: 'analisar', lances: 'e4 e5 Ke3' }), /não é legal depois de 2 lance/);
  assert.match(await x({ acao: 'avaliar_lance' }), /precisa do lance/);
  assert.match(await x({ acao: 'explicar', lance: 'Dh5' }), /não é um lance legal/);
  assert.match(await x({ acao: 'problema', id: '../x' }), /não existe/);
  assert.match(await x({ acao: 'analisar', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' }), /a partida acabou/);
  assert.match(await x({ acao: 'avaliar_lance', lance: '‮e4', fen: X.INICIO }), /não é um lance legal/);
  assert.equal(ferramenta.listaDeLances('1. e4 e5 2.Nf3 1-0').join(' '), 'e4 e5 Nf3');
  assert.throws(() => ferramenta.listaDeLances('e4 '.repeat(1002)), /lances demais/);
});

test('ferramenta xadrez: "mostrar" só desenha com a página aberta, e só o que foi conferido', async () => {
  const x = (args) => ferramenta.execute('xadrez', args);
  assert.match(await x({ acao: 'mostrar', setas: ['e2e4'] }), /não está aberta/);
  const recebidos = [];
  const parar = eventos.observar((ev) => { recebidos.push(ev); return true; });
  try {
    assert.match(await x({ acao: 'mostrar', setas: ['e2e4', 'g1f3'], casas: ['e4'], texto: 'Plano‮: centro' }), /Mostrado no tabuleiro da pessoa: 2 seta\(s\), 1 casa\(s\)/);
    assert.deepEqual(recebidos[0].setas, ['e2e4', 'g1f3']);
    assert.equal(recebidos[0].fen, undefined, 'sem posição: desenha na que está na tela');
    assert.doesNotMatch(recebidos[0].texto, /‮/);
    await x({ acao: 'mostrar', lances: 'e4 e5', setas: 'g1f3' });
    assert.equal(recebidos[1].fen, X.paraFen(partidaCom('e4 e5').pos));
    assert.match(await x({ acao: 'mostrar', setas: ['e2e9'] }), /não é um lance UCI/);
    assert.match(await x({ acao: 'mostrar', casas: ['<script>'] }), /não é uma casa/);
    assert.match(await x({ acao: 'mostrar', setas: Array(9).fill('e2e4') }), /no máximo 8 setas/);
    assert.equal(recebidos.length, 2, 'o que foi recusado não chegou à página');
  } finally { parar(); }
});

// ---------------------------------------------------------------------------
// O site
// ---------------------------------------------------------------------------
function pedir(porta, caminho, { metodo = 'GET', corpo, token } = {}) {
  return new Promise((resolve, reject) => {
    const dados = corpo === undefined ? null : Buffer.from(JSON.stringify(corpo));
    const req = http.request({
      host: '127.0.0.1', port: porta, path: caminho, method: metodo,
      headers: { host: `127.0.0.1:${porta}`, ...(dados ? { 'content-type': 'application/json', 'content-length': dados.length } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    }, (res) => {
      const partes = [];
      res.on('data', (d) => partes.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, corpo: Buffer.concat(partes).toString('utf8') }));
    });
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}

test('site: a página de xadrez (CSP fechada, sem nada de fora) e o motor servido para o Worker', async (t) => {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ token: 'k'.repeat(32), conversar: async () => ({ texto: '', historico: [] }), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  for (const [rota, tipo] of [['/xadrez', /text\/html/], ['/xadrez.js', /javascript/], ['/xadrez.css', /text\/css/], ['/xadrez-motor.js', /javascript/]]) {
    const r = await pedir(porta, rota);
    assert.equal(r.status, 200, rota);
    assert.match(r.headers['content-type'], tipo);
    assert.match(r.headers['content-security-policy'], /default-src 'none'/);
    assert.match(r.headers['content-security-policy'], /worker-src 'self'/);
  }
  const html = (await pedir(porta, '/xadrez')).corpo;
  assert.doesNotMatch(html, /\son[a-z]+=/i, 'nenhum atributo de evento (a CSP recusaria)');
  assert.doesNotMatch(html, /<script>|style=/, 'nada em linha');
  assert.doesNotMatch(html, /https?:\/\//, 'nenhum endereço de fora');
  assert.match(s.endereco('/xadrez'), /\/xadrez#t=k{32}$/);
  const sw = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'sw.js'), 'utf8');
  for (const a of ['/xadrez', '/xadrez.js', '/xadrez.css', '/xadrez-motor.js']) assert.ok(sw.includes(`'${a}'`), `o app guarda ${a} (joga sem o servidor)`);
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'manifest.webmanifest'), 'utf8'));
  assert.ok(man.shortcuts.some((x) => x.url === '/xadrez'));
  // o JS da página só monta elementos (nada de innerHTML com o que veio da IA)
  const js = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'xadrez.js'), 'utf8');
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|eval\(|new Function/);
  const chat = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'chat.html'), 'utf8');
  assert.match(chat, /id="btn-xadrez"[^>]*href="\/xadrez"/);
});

test('site: a pergunta da página de xadrez leva a partida conferida, liga a ferramenta e recebe as setas', async (t) => {
  const site = require('../src/site/servidor');
  const ligadas = [];
  const vistos = [];
  const s = site.criarServidorSite({
    token: 'k'.repeat(32), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    ligarFerramenta: (n) => { ligadas.push(n); return true; },
    conversar: async (texto, o) => {
      vistos.push(texto);
      // a ferramenta "mostrar" durante a resposta: chega à página como o evento "xadrez"
      assert.equal(eventos.mostrar({ setas: ['g1f3'], casas: ['e5'], texto: 'Ataque‮ o peão' }), true);
      o.onText('Jogue Cf3.');
      return { texto: 'Jogue Cf3.', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Jogue Cf3.' }] }] };
    },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const token = 'k'.repeat(32);
  const r = await pedir(porta, '/api/conversa', { metodo: 'POST', token, corpo: { texto: 'qual o plano?', xadrez: { lances: ['e2e4', 'e7e5'], modo: 'maquina', cor: 'brancas', nivel: 3 } } });
  assert.equal(r.status, 200, r.corpo);
  const evs = r.corpo.trim().split('\n').map((l) => JSON.parse(l));
  const ev = evs.find((e) => e.tipo === 'xadrez');
  assert.ok(ev, 'o evento chegou');
  assert.deepEqual(ev.setas, ['g1f3']);
  assert.doesNotMatch(ev.texto, /‮/, 'o título vem limpo');
  assert.deepEqual(ligadas, ['xadrez']);
  assert.match(vistos[0], /^qual o plano\?\n\n\[xadrez aberto na página: a pessoa joga de brancas contra a máquina do gemini-code \(nível 3 de 8\)/);
  assert.match(vistos[0], /Lances: 1\.e4 e5\./);
  assert.match(vistos[0], /rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\/8\/PPPP1PPP\/RNBQKBNR w KQkq e6 0 2/);
  // o histórico da página mostra só a pergunta (o contexto é do servidor)
  const h = JSON.parse((await pedir(porta, '/api/historico', { metodo: 'POST', token, corpo: {} })).corpo);
  assert.equal(h.mensagens[0].texto, 'qual o plano?');
  // partida inventada: recusada antes de chegar ao modelo
  for (const xadrez of [{ lances: ['e2e5'] }, { lances: 'e2e4' }, { fenInicial: 'lixo' }, { lances: ['e2e4'], vista: { fen: '8/8/8/8/8/8/8/8 w - - 0 1' } }, { lances: Array(1001).fill('e2e4') }, [1, 2]]) {
    const ruim = await pedir(porta, '/api/conversa', { metodo: 'POST', token, corpo: { texto: 'oi', xadrez } });
    assert.equal(ruim.status, 400, JSON.stringify(xadrez).slice(0, 80));
    assert.match(JSON.parse(ruim.corpo).erro, /tabuleiro inválido/);
  }
  assert.equal(vistos.length, 1, 'os pedidos recusados não chegaram ao modelo');
  // sem a página de xadrez, ninguém recebe o "mostrar"
  assert.equal(eventos.mostrar({ setas: [] }), false);
});

test('contextoDoXadrez: a posição vista, o fim da partida, a abertura e o limite de lances no texto', () => {
  const { contextoDoXadrez } = require('../src/site/servidor');
  const v = contextoDoXadrez({ lances: ['e2e4'], vista: { fen: '7k/8/6K1/8/8/8/8/4Q3 w - - 0 1', titulo: 'Lição: mate' }, modo: 'dois' });
  assert.match(v.sufixo, /Ela está vendo outra posição no tabuleiro: "Lição: mate"\. Posição no tabuleiro \(FEN\): 7k\/8\/6K1/);
  const fim = contextoDoXadrez({ lances: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] });
  assert.match(fim.sufixo, /a partida acabou \(xeque-mate, 0-1\)/);
  const ab = contextoDoXadrez({ lances: ['e2e4', 'c7c5'] });
  assert.match(ab.sufixo, /Abertura: Defesa Siciliana\./);
  const longa = [];
  const p = X.criarPartida();
  for (let i = 0; i < 70; i++) for (const u of ['g1f3', 'g8f6', 'f3g1', 'f6g8']) { if (X.situacao(p.pos).fim) break; X.jogar(p, u); longa.push(u); }
  const c = contextoDoXadrez({ lances: p.lances });
  assert.ok(p.lances.length > 0);
  if (p.lances.length > 120) assert.match(c.sufixo, /os últimos 120/);
});

// ---------------------------------------------------------------------------
// O comando
// ---------------------------------------------------------------------------
const BIN = path.join(__dirname, '..', 'bin', 'gemini-code.js');
const rodar = (args) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, timeout: 60000 });

test('comando: analisar, problemas, lição e erros (sem pedir a chave de segurança)', () => {
  const an = rodar(['xadrez', 'analisar', X.PROBLEMAS[0].fen, '--profundidade', '3']);
  assert.equal(an.status, 0, an.stderr);
  assert.match(an.stdout, /dão mate em 1 lance/);
  assert.match(an.stdout, /1\. Td8#/);
  const pr = rodar(['xadrez', 'problemas']);
  assert.equal(pr.status, 0);
  assert.match(pr.stdout, /garfo-cavalo: Garfo de cavalo — ganhe a dama/);
  assert.match(rodar(['xadrez', 'licao', 'mate-torre']).stdout, /Mate com torre e rei/);
  assert.equal(rodar(['xadrez', 'voar']).status, 1);
  assert.equal(rodar(['xadrez', 'analisar', 'lixo']).status, 1);
  assert.equal(rodar(['xadrez', 'jogar', '--nivel', '9']).status, 1);
  assert.match(rodar(['xadrez', 'ajuda']).stdout, /gemini-code xadrez jogar/);
  assert.match(rodar(['--help']).stdout, /gemini-code xadrez/);
});

test('comando: uma partida no terminal (professor, dica, voltar, PGN) e um problema resolvido', async () => {
  const respostas = ['e4', 'xyz', 'dica', 'voltar', 'd4', 'pgn', 'sair'];
  const impressas = [];
  const r = await comandos.executar(['jogar', '--nivel', '1'], {
    ask: async () => respostas.shift(), imprimir: (l) => impressas.push(l.texto), escrever: () => {}, cor: false, aleatorio: () => 0.9,
  });
  assert.equal(r.codigo, 0);
  const texto = impressas.join('\n');
  assert.match(texto, /Ótimo lance!|Bom lance\./);
  assert.match(texto, /Máquina: /);
  assert.match(texto, /não é um lance legal agora/);
  assert.match(texto, /Dica 1\/3/);
  assert.match(texto, /Voltei 2 lances\./);
  assert.match(r.linhas.map((l) => l.texto).join('\n'), /^1\. d4 /m);
  // sem resposta (a entrada acabou): para sozinho, não fica em laço
  const vazio = await comandos.executar(['jogar'], { ask: async () => '', imprimir: () => {}, escrever: () => {}, cor: false });
  assert.match(vazio.linhas[0].texto, /Sem resposta/);
  // o problema
  let gravado = null;
  const p = await comandos.executar(['problema', 'mate-escada'], {
    ask: (() => { const a = ['Rh8', 'dica', 'Tg8']; return async () => a.shift(); })(), imprimir: () => {}, escrever: () => {}, cor: false,
    lerResolvidos: () => [], gravarResolvidos: (l) => { gravado = l; },
  });
  assert.match(p.linhas[0].texto, /^✓ Isso!/);
  assert.deepEqual(gravado, ['mate-escada']);
  // o tabuleiro colorido: casas e peças em cores, a última jogada marcada
  const cor = comandos.linhasDoTabuleiro(X, X.deFen(X.INICIO), { cor: true, ultimo: [52, 36] });
  assert.equal(cor.length, 9);
  assert.ok(cor[0].includes('\u001b[48;5;187m'), 'casa clara com cor de fundo');
  assert.match(cor[6], /\[48;5;(136|186)m/, 'a casa de onde o peão saiu fica marcada');
  assert.deepEqual(comandos.linhasDoTabuleiro(X, X.deFen(X.INICIO), { cor: false })[0], '8 r n b q k b n r');
});

test('comando: o aliado "xadrez" com o preset certo (e não duplica)', async () => {
  const criados = [];
  const aliados = { existe: (n) => criados.some((c) => c.name === n), criar: (c) => { criados.push(c); } };
  const r = await comandos.executar(['aliado'], { aliados });
  assert.equal(r.codigo, 0);
  assert.equal(criados[0].name, 'xadrez');
  assert.equal(criados[0].tools, 'xadrez');
  assert.match(criados[0].instructions, /nunca jogue nem avalie "de cabeça"/);
  assert.match(criados[0].instructions, /trapacear/);
  const de = await comandos.executar(['aliado'], { aliados });
  assert.match(de.linhas[0].texto, /já existe/);
  assert.equal(criados.length, 1);
});
