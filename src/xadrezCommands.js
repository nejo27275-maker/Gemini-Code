// src/xadrezCommands.js (v0.61.0) — "gemini-code xadrez ...": jogar e aprender xadrez pelo terminal.
//   (sem nada) / abrir           abre a página de xadrez no navegador (o bin cuida, pelo src/siteComando.js)
//   jogar [--nivel N] [--cor brancas|pretas|sorteio] [--sem-professor] [--fen FEN]   uma partida aqui, contra a máquina
//   analisar [FEN] [--pgn ARQ | --lances "1.e4 e5"] [--profundidade N]                 a análise de uma posição
//   problemas | problema [ID]    problemas de tática (sem ID: o próximo da lista)
//   licoes | licao ID            as lições
//   aliado                       cria o aliado "xadrez" (o professor)
// O motor é o mesmo da página (src/site/publico/xadrez-motor.js); a busca roda num worker_thread (src/xadrez/calcular.js).
'use strict';

const fs = require('fs');
const { trocarArquivo } = require('./trocarArquivo');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });

const AJUDA = [
  'Uso: gemini-code xadrez                     abre o xadrez no navegador (tabuleiro, professor, problemas e a IA vendo o jogo)',
  '     gemini-code xadrez jogar [--nivel 1-8] [--cor brancas|pretas|sorteio] [--sem-professor] [--fen "FEN"]',
  '                                            uma partida aqui no terminal, contra a máquina, com o professor comentando',
  '     gemini-code xadrez analisar "FEN" [--profundidade 1-8]   (ou --pgn ARQUIVO, ou --lances "1.e4 e5 2.Cf3")',
  '     gemini-code xadrez problemas | problema [ID]   problemas de tática (sem ID: o próximo)',
  '     gemini-code xadrez licoes | licao ID',
  '     gemini-code xadrez aliado               cria o aliado "xadrez" (o professor: pelo chat, pela voz e pelo site)',
  '  Opções de abrir: --porta 8765, --sem-abrir (só mostra o endereço)',
  '  Na partida: escreva o lance (e4, Cf3, O-O, e8=D ou e2e4) ou: dica, voltar, analisar, virar, pgn, ajuda, sair',
];

// ---------------------------------------------------------------------------
// O aliado "xadrez" (o professor)
// ---------------------------------------------------------------------------
const INSTRUCOES_XADREZ = [
  'Você é o professor de xadrez do gemini-code: joga, analisa e ensina, em português simples, com paciência e incentivo.',
  'Use SEMPRE a ferramenta "xadrez" para qualquer avaliação, lance ou linha: nunca jogue nem avalie "de cabeça" (modelos de linguagem erram muito no xadrez). Para conferir uma ideia, use "jogar" (aplica os lances e mostra a posição) e depois "analisar".',
  'Ensine pelos princípios: centro, desenvolvimento, roque, segurança do rei, peças ativas e estrutura de peões; as táticas (garfo, cravada, espeto, ataque descoberto, sobrecarga); os finais básicos (oposição, mate com dama e com torre).',
  'Quando a pessoa errar, explique o porquê com um exemplo concreto da posição e mostre o melhor lance (na página de xadrez: ação "mostrar", com setas). Comemore os acertos.',
  'Ajuste ao nível da pessoa: pergunte se ela é iniciante e use palavras simples antes dos nomes técnicos ("o cavalo ataca duas peças ao mesmo tempo: isso é um garfo").',
  'Para jogar contra a pessoa, use "lance_da_maquina" com o nível que ela pedir e diga o lance na notação em português (R rei, D dama, T torre, B bispo, C cavalo).',
  'Nos problemas, não entregue a solução: dê a dica (ação "problema") e confira a resposta com "conferir". Só mostre a solução se a pessoa pedir.',
  'O tabuleiro de verdade está na página de xadrez do site (gemini-code xadrez). No terminal, mostre a posição com o desenho que a ferramenta devolve.',
  'Não ajude a trapacear numa partida em andamento contra outra pessoa (online ou em torneio): é contra as regras. Ofereça analisar a partida depois que ela acabar.',
].join('\n');
const INICIADORES_XADREZ = ['Joga uma partida comigo (sou iniciante)', 'Me ensina a começar bem uma partida', 'Me dá um problema de tática', 'Analisa esta posição (vou colar o FEN)', 'Como dar mate com torre e rei?'];

// ---------------------------------------------------------------------------
// O tabuleiro no terminal: com cor (casas claras e escuras, peças brancas e pretas) quando o terminal tem cor; sem
// cor, letras (maiúsculas = brancas), que não confundem as cores.
// ---------------------------------------------------------------------------
const GLIFO = ['', '♟', '♞', '♝', '♜', '♛', '♚'];
const ESC = '\u001b[';
function linhasDoTabuleiro(M, pos, { brancasEmBaixo = true, ultimo = null, cor = false } = {}) {
  if (!cor) return M.desenhar(pos, { brancasEmBaixo, unicode: false }).split('\n');
  const ordem = brancasEmBaixo ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const out = [];
  for (const l of ordem) {
    let linha = `${8 - l} `;
    for (const c of ordem) {
      const s = l * 8 + c;
      const x = pos.t[s];
      const marcada = ultimo && (ultimo[0] === s || ultimo[1] === s);
      const fundo = marcada ? ((l + c) % 2 ? 136 : 186) : (l + c) % 2 ? 65 : 187;
      const peca = x ? `${ESC}1;38;5;${M.cor(x) ? 16 : 231}m${GLIFO[M.tipo(x)]}` : ' ';
      linha += `${ESC}48;5;${fundo}m ${peca} ${ESC}0m`;
    }
    out.push(linha);
  }
  out.push(`   ${ordem.map((c) => 'abcdefgh'[c]).join('  ')}`);
  return out;
}

// ---------------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------------
function lerFlags(args) {
  const f = { _: [] };
  const COM_VALOR = ['--nivel', '--cor', '--fen', '--pgn', '--lances', '--profundidade', '--porta'];
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (COM_VALOR.includes(a)) {
      if (i + 1 >= args.length) throw new Error(`${a} precisa de um valor`);
      f[a.slice(2)] = String(args[++i]);
    } else if (a === '--sem-professor') f.semProfessor = true;
    else if (a === '--sem-abrir') f.semAbrir = true;
    else if (a.startsWith('--')) throw new Error(`opção desconhecida: ${a.slice(0, 40)}`);
    else f._.push(a);
  }
  return f;
}
const nivelDe = (v) => {
  if (v === undefined) return 3;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 8) throw new Error('--nivel vai de 1 (iniciante) a 8 (máximo)');
  return n;
};

function partidaDosArgumentos(M, f) {
  if (f.pgn) {
    const st = fs.statSync(f.pgn);
    if (!st.isFile() || st.size > 2 * 1024 * 1024) throw new Error('o PGN precisa ser um arquivo de até 2 MB');
    return M.dePgn(fs.readFileSync(f.pgn, 'utf8'));
  }
  const fen = f.fen || (f._.length ? f._.join(' ') : M.INICIO);
  const partida = M.criarPartida(fen);
  if (f.lances) {
    for (const l of require('./tools/xadrezTools').listaDeLances(f.lances)) {
      if (!M.jogar(partida, l).ok) throw new Error(`o lance "${l.slice(0, 12)}" não é legal ali`);
    }
  }
  return partida;
}

/**
 * @param {string[]} args
 * @param {{ aliados?, calcular?, ask?, imprimir?: (linha) => void, escrever?: (texto) => void, cor?: boolean, aleatorio?: () => number, lerResolvidos?, gravarResolvidos? }} [deps]
 */
async function executar(args = [], deps = {}) {
  const M = require('./site/publico/xadrez-motor');
  const [sub, ...resto] = args;
  try {
    switch (sub) {
      case undefined:
      case 'ajuda':
      case 'help':
      case '--help':
        return ok(...AJUDA.map((t) => L('texto', t)));
      case 'analisar': {
        const f = lerFlags(resto);
        const partida = partidaDosArgumentos(M, f);
        const prof = f.profundidade === undefined ? 6 : Number(f.profundidade);
        if (!Number.isInteger(prof) || prof < 1 || prof > 8) return falha('--profundidade vai de 1 a 8');
        const calcular = deps.calcular || ((p, o) => require('./xadrez/calcular').calcular(p, o));
        const pos = partida.pos;
        const sit = M.situacao(pos);
        const linhas = linhasDoTabuleiro(M, pos, { cor: false }).map((t) => L('texto', t));
        if (sit.fim) return ok(...linhas, L('ok', `A partida acabou: ${sit.motivo} (${sit.resultado}).`));
        const r = await calcular({ tipo: 'analisar', fen: M.paraFen(pos), historico: [...pos.historico], profundidade: prof, tempoMs: prof >= 7 ? 10000 : 5000, linhas: 3 }, { prazoMs: 25000 });
        return ok(
          ...linhas,
          L('dim', `FEN: ${M.paraFen(pos)} — vez das ${pos.vez === M.BRANCO ? 'brancas' : 'pretas'}${sit.xeque ? ' (em xeque)' : ''}`),
          L('ok', `${r.emPalavras.charAt(0).toUpperCase()}${r.emPalavras.slice(1)} (olhando ${r.profundidade} ${r.profundidade === 1 ? 'lance' : 'lances'} à frente).`),
          ...r.melhores.map((x, i) => L('texto', `${i + 1}. ${x.san} — ${x.emPalavras}`)),
        );
      }
      case 'problemas': {
        const feitos = new Set((deps.lerResolvidos || lerResolvidos)());
        return ok(...M.PROBLEMAS.map((p) => L(feitos.has(p.id) ? 'ok' : 'texto', `${feitos.has(p.id) ? '✓' : '·'} ${p.id}: ${p.titulo} — ${p.tarefa}`)), L('dim', 'Resolver: gemini-code xadrez problema ID (sem ID: o próximo)'));
      }
      case 'problema':
        return await resolverProblema(M, resto[0], deps);
      case 'licoes':
        return ok(...M.LICOES.map((l) => L('texto', `${l.id}: ${l.titulo}`)), L('dim', 'Ler: gemini-code xadrez licao ID'));
      case 'licao': {
        const l = M.LICOES.find((x) => x.id === String(resto[0] || ''));
        if (!l) return falha(`lição desconhecida. Veja: gemini-code xadrez licoes`);
        const linhas = [L('ok', l.titulo), L('texto', l.texto)];
        if (l.fen) {
          linhas.push(...linhasDoTabuleiro(M, M.deFen(l.fen), { cor: false }).map((t) => L('texto', t)));
          linhas.push(L('dim', `Praticar contra a máquina: gemini-code xadrez jogar --fen "${l.fen}"`));
        }
        return ok(...linhas);
      }
      case 'aliado': {
        const aliados = deps.aliados || require('./personalAgents').defaultStore;
        if (aliados.existe('xadrez')) return ok(L('dim', 'O aliado "xadrez" já existe. Converse com: gemini-code aliados chat xadrez (ou pelo site: gemini-code site --abrir, e escolha "xadrez" no topo)'));
        aliados.criar({
          name: 'xadrez', description: 'professor de xadrez: joga, analisa e ensina com o motor do gemini-code (nunca inventa um lance)',
          instructions: INSTRUCOES_XADREZ, tools: 'xadrez', memory: 'confirmar', starters: [...INICIADORES_XADREZ],
        });
        return ok(
          L('ok', 'Aliado "xadrez" criado. Converse com: gemini-code aliados chat xadrez'),
          L('dim', 'O tabuleiro de verdade: gemini-code xadrez (a página; a IA dela vê o jogo e desenha setas). Pelo site com o aliado: gemini-code site --aliado xadrez --abrir'),
        );
      }
      case 'jogar':
        return await jogar(M, lerFlags(resto), deps);
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${String(sub).slice(0, 40)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(e && e.message ? e.message : String(e));
  }
}

// ---------------------------------------------------------------------------
// Os problemas resolvidos (só o id: ~/.gemini-code/xadrez-resolvidos.json)
// ---------------------------------------------------------------------------
function caminhoResolvidos() { return require('path').join(require('./config').HOME_DIR, 'xadrez-resolvidos.json'); }
function lerResolvidos() {
  try {
    const st = fs.lstatSync(caminhoResolvidos());
    if (!st.isFile() || st.size > 65536) return [];
    const r = JSON.parse(fs.readFileSync(caminhoResolvidos(), 'utf8'));
    return Array.isArray(r) ? r.filter((x) => typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x)) : [];
  } catch { return []; }
}
function gravarResolvidos(lista) {
  try {
    const p = caminhoResolvidos();
    fs.mkdirSync(require('path').dirname(p), { recursive: true, mode: 0o700 });
    const tmp = `${p}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify([...new Set(lista)].slice(0, 500)), { mode: 0o600 });
    trocarArquivo(tmp, p);
  } catch { /* sem gravar: só não marca */ }
}

// ---------------------------------------------------------------------------
// Jogar e resolver no terminal
// ---------------------------------------------------------------------------
function ferramentasDoTerminal(deps) {
  const cores = require('./terminalColors');
  return {
    ask: deps.ask || ((q) => require('./ui/prompt').ask(q)),
    imprimir: deps.imprimir || (() => {}),
    escrever: deps.escrever || ((t) => process.stdout.write(`${t}\n`)),
    cor: deps.cor === undefined ? cores.ativo : deps.cor,
    calcular: deps.calcular || ((p, o) => require('./xadrez/calcular').calcular(p, o)),
  };
}

async function resolverProblema(M, id, deps) {
  const t = ferramentasDoTerminal(deps);
  const feitos = new Set((deps.lerResolvidos || lerResolvidos)());
  const prob = id ? M.PROBLEMAS.find((p) => p.id === String(id)) : M.PROBLEMAS.find((p) => !feitos.has(p.id)) || M.PROBLEMAS[0];
  if (!prob) return falha('problema desconhecido. Veja: gemini-code xadrez problemas');
  const pos = M.deFen(prob.fen);
  t.imprimir(L('ok', `${prob.titulo} — ${prob.tarefa}. Jogam as ${pos.vez === M.BRANCO ? 'brancas' : 'pretas'}.`));
  for (const linha of linhasDoTabuleiro(M, pos, { brancasEmBaixo: pos.vez === M.BRANCO, cor: t.cor })) t.escrever(linha);
  t.imprimir(L('dim', 'Escreva o lance (ou: dica, solucao, sair).'));
  let vazias = 0;
  for (let tentativa = 0; tentativa < 50; tentativa++) {
    const r = String((await t.ask('Seu lance: ')) || '').trim();
    if (!r) { if (++vazias >= 3) return ok(L('dim', 'Sem resposta: até a próxima.')); continue; }
    vazias = 0;
    const cmd = r.toLowerCase();
    if (cmd === 'sair' || cmd === 'q') return ok(L('dim', 'Até a próxima!'));
    if (cmd === 'dica') { t.imprimir(L('aviso', `Dica: ${prob.dica}`)); continue; }
    if (cmd === 'solucao' || cmd === 'solução') {
      const m = M.lerLance(pos, prob.solucao);
      return ok(L('aviso', `A solução: ${M.san(pos, m)}. ${M.explicar(pos, m).texto}`));
    }
    const c = M.conferirProblema(prob, r);
    if (c.certo) {
      (deps.gravarResolvidos || gravarResolvidos)([...feitos, prob.id]);
      const prox = M.PROBLEMAS.find((p) => !feitos.has(p.id) && p.id !== prob.id);
      return ok(L('ok', `✓ ${c.texto}`), ...(prox ? [L('dim', `Próximo: gemini-code xadrez problema ${prox.id}`)] : [L('ok', 'Você resolveu todos os problemas!')]));
    }
    t.imprimir(L('aviso', c.texto));
  }
  return ok(L('dim', 'Muitas tentativas: veja a solução com "solucao" na próxima vez.'));
}

async function jogar(M, f, deps) {
  const t = ferramentasDoTerminal(deps);
  const nivel = nivelDe(f.nivel);
  let corDaPessoa;
  if (f.cor === undefined || /^(brancas?|w)$/i.test(f.cor)) corDaPessoa = M.BRANCO;
  else if (/^(pretas?|b)$/i.test(f.cor)) corDaPessoa = M.PRETO;
  else if (/^sorteio$/i.test(f.cor)) corDaPessoa = (deps.aleatorio || Math.random)() < 0.5 ? M.BRANCO : M.PRETO;
  else throw new Error('--cor é brancas, pretas ou sorteio');
  const professor = !f.semProfessor;
  const partida = M.criarPartida(f.fen || M.INICIO);
  let brancasEmBaixo = corDaPessoa === M.BRANCO;
  let dicaPasso = 0;
  const lado = (c) => (c === M.BRANCO ? 'brancas' : 'pretas');
  const ultimo = () => { const u = partida.lances[partida.lances.length - 1]; return u ? [M.casaDe(u.slice(0, 2)), M.casaDe(u.slice(2, 4))] : null; };
  const mostrar = () => { for (const linha of linhasDoTabuleiro(M, partida.pos, { brancasEmBaixo, ultimo: ultimo(), cor: t.cor })) t.escrever(linha); };
  const hoje = new Date();
  const data = `${hoje.getFullYear()}.${String(hoje.getMonth() + 1).padStart(2, '0')}.${String(hoje.getDate()).padStart(2, '0')}`;
  const pgn = () => M.paraPgn(partida, { data, brancas: corDaPessoa === M.BRANCO ? 'Você' : `Gemini Code (nível ${nivel})`, pretas: corDaPessoa === M.PRETO ? 'Você' : `Gemini Code (nível ${nivel})` });
  t.imprimir(L('ok', `Partida contra a máquina, nível ${nivel} (${M.NIVEIS[nivel].nome}). Você joga de ${lado(corDaPessoa)}.${professor ? ' O professor comenta os seus lances.' : ''}`));
  t.imprimir(L('dim', 'Escreva o lance (e4, Cf3, O-O, e8=D ou e2e4) ou: dica, voltar, analisar, virar, pgn, ajuda, sair.'));
  let vazias = 0;
  let mostrarTabuleiro = true;
  for (let voltas = 0; voltas < 5000; voltas++) {
    if (mostrarTabuleiro) mostrar();
    mostrarTabuleiro = true;
    const sit = M.situacao(partida.pos);
    if (sit.fim) {
      const venceu = sit.motivo === 'xeque-mate' ? ((sit.resultado === '1-0') === (corDaPessoa === M.BRANCO) ? 'Você venceu! Parabéns.' : 'A máquina venceu.') : `Empate: ${sit.motivo}.`;
      return ok(L('ok', sit.motivo === 'xeque-mate' ? `Xeque-mate! ${venceu}` : venceu), L('dim', 'A partida em PGN (para estudar ou colar na página de xadrez):'), ...pgn().split('\n').filter(Boolean).map((x) => L('texto', x)));
    }
    if (partida.pos.vez !== corDaPessoa) {
      t.imprimir(L('dim', 'A máquina está pensando…'));
      const r = await t.calcular({ tipo: 'lance', fen: M.paraFen(partida.pos), historico: [...partida.pos.historico], nivel }, { prazoMs: 20000 });
      const m = r && M.lerLance(partida.pos, r.uci);
      if (!m) return falha('a máquina não conseguiu jogar');
      const exp = M.explicar(partida.pos, m, { deQuem: 'adversario' }).texto;
      M.jogar(partida, m);
      t.imprimir(L('texto', `Máquina: ${r.san}. ${exp}`));
      dicaPasso = 0;
      continue;
    }
    const resp = String((await t.ask(`Seu lance${sit.xeque ? ' (você está em xeque)' : ''}: `)) || '').trim();
    if (!resp) {
      if (++vazias >= 3) return ok(L('dim', 'Sem resposta: a partida parou aqui.'), ...pgn().split('\n').filter(Boolean).map((x) => L('texto', x)));
      mostrarTabuleiro = false;
      continue;
    }
    vazias = 0;
    const cmd = resp.toLowerCase();
    if (cmd === 'sair' || cmd === 'q' || cmd === 'desistir') return ok(L('dim', 'Partida encerrada. O PGN dela:'), ...pgn().split('\n').filter(Boolean).map((x) => L('texto', x)));
    if (cmd === 'ajuda' || cmd === '?') { t.imprimir(L('dim', AJUDA[AJUDA.length - 1].trim())); mostrarTabuleiro = false; continue; }
    if (cmd === 'virar') { brancasEmBaixo = !brancasEmBaixo; continue; }
    if (cmd === 'pgn') { for (const x of pgn().split('\n').filter(Boolean)) t.imprimir(L('texto', x)); mostrarTabuleiro = false; continue; }
    if (cmd === 'voltar') {
      const n = partida.lances.length >= 2 ? 2 : partida.lances.length;
      if (!n) { t.imprimir(L('aviso', 'Não há lance para voltar.')); mostrarTabuleiro = false; continue; }
      M.voltar(partida, n);
      // jogando de pretas, voltar até o começo deixa a vez com a máquina: ela joga de novo
      t.imprimir(L('dim', n === 1 ? 'Voltei 1 lance.' : `Voltei ${n} lances.`));
      dicaPasso = 0;
      continue;
    }
    if (cmd === 'dica') {
      dicaPasso = Math.min(3, dicaPasso + 1);
      const d = await t.calcular({ tipo: 'dica', fen: M.paraFen(partida.pos), historico: [...partida.pos.historico], passo: dicaPasso }, { prazoMs: 15000 });
      t.imprimir(L('aviso', `Dica ${dicaPasso}/3: ${d.texto}`));
      mostrarTabuleiro = false;
      continue;
    }
    if (cmd === 'analisar') {
      const a = await t.calcular({ tipo: 'analisar', fen: M.paraFen(partida.pos), historico: [...partida.pos.historico], profundidade: 5, tempoMs: 3000, linhas: 3 }, { prazoMs: 15000 });
      t.imprimir(L('ok', `${a.emPalavras.charAt(0).toUpperCase()}${a.emPalavras.slice(1)}. Melhores: ${a.melhores.map((x) => x.san).join(', ')}.`));
      mostrarTabuleiro = false;
      continue;
    }
    const m = M.lerLance(partida.pos, resp);
    if (!m) { t.imprimir(L('aviso', `"${resp.slice(0, 20)}" não é um lance legal agora. Exemplos: e4, Cf3, Bxc4, O-O, e8=D, ou de-para: e2e4.`)); mostrarTabuleiro = false; continue; }
    const antes = { fen: M.paraFen(partida.pos), historico: [...partida.pos.historico], anteriores: [...partida.sansEn] };
    const r = M.jogar(partida, m);
    dicaPasso = 0;
    if (professor) {
      try {
        const a = await t.calcular({ tipo: 'avaliar', ...antes, lance: r.uci, profundidade: 4, tempoMs: 2000 }, { prazoMs: 15000 });
        const nivelLinha = a.classe === 'melhor' || a.classe === 'bom' ? 'ok' : 'aviso';
        t.imprimir(L(nivelLinha, `${a.rotulo} ${r.san}: ${a.explicacao}`));
        if (a.melhor) t.imprimir(L('dim', `Melhor era ${a.melhor.san}: ${a.melhor.explicacao} (para tentar de novo: voltar)`));
      } catch (e) { if (e && e.parado) throw e; t.imprimir(L('dim', `O professor não conseguiu avaliar: ${e.message}`)); }
    }
  }
  return ok(L('dim', 'Partida longa demais: encerrada.'));
}

module.exports = { executar, AJUDA, INSTRUCOES_XADREZ, INICIADORES_XADREZ, linhasDoTabuleiro, lerResolvidos, gravarResolvidos };
