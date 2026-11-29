// src/tools/xadrezTools.js (v0.61.0) — a ferramenta "xadrez": o motor do gemini-code (src/site/publico/xadrez-motor.js)
// para a IA jogar e ensinar sem inventar. Sob demanda (src/tools/index.js): entra no aliado "xadrez" (preset
// "xadrez"), com ferramentasExtras, ou nesta execução quando a pessoa conversa pela página de xadrez do site.
//  - Só calcula: nenhuma ação lê ou grava arquivos, nem usa a rede. Nada pergunta.
//  - A busca (analisar, avaliar_lance, dica, lance_da_maquina) roda num worker_thread com prazo (src/xadrez/calcular.js):
//    o site segue respondendo, e o Ctrl+C ou o "Parar" cortam a conta.
//  - "mostrar" desenha setas e casas no tabuleiro da página de xadrez, se ela estiver aberta (src/xadrez/eventos.js).
//  - O que veio do modelo e volta no texto (um lance digitado) sai limpo e curto.
'use strict';

const ACOES = ['analisar', 'avaliar_lance', 'dica', 'explicar', 'legais', 'jogar', 'lance_da_maquina', 'abertura', 'pgn',
  'problemas', 'problema', 'conferir', 'licoes', 'licao', 'mostrar'];
const MAX_LANCES = 1000;
const MAX_LEGAIS = 120;
const UCI_OK = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const CASA_OK = /^[a-h][1-8]$/;

let deps = {
  motor: () => require('../site/publico/xadrez-motor'),
  calcular: (pedido, o) => require('../xadrez/calcular').calcular(pedido, o),
  mostrar: (ev) => require('../xadrez/eventos').mostrar(ev),
};

const declarations = [
  {
    name: 'xadrez',
    description:
      'Xadrez com o motor do gemini-code (todas as regras, busca alfa-beta). A posição vem de "fen", de "lances" (a partir ' +
      'de "fen" ou do início; UCI como e2e4, ou SAN: em SAN R = rei e T = torre, a não ser com notacao "en") ou de "pgn". ' +
      'Ações: "analisar" (quem está melhor e os melhores lances); "avaliar_lance" (o lance foi bom? qual era o melhor?); ' +
      '"dica" (passo 1: a peça, 2: a ideia, 3: o lance); "explicar" (o que um lance faz); "legais"; "jogar" (aplica ' +
      '"sequencia" e devolve a posição nova); "lance_da_maquina" (nivel 1 a 8); "abertura"; "pgn"; "problemas", ' +
      '"problema" e "conferir" (problemas de tática: não revele a solução sem a pessoa pedir); "licoes" e "licao"; ' +
      '"mostrar" (setas em UCI e casas no tabuleiro da página de xadrez, quando ela está aberta). Nunca diga uma ' +
      'avaliação ou um lance sem conferir aqui.',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES },
        fen: { type: 'string', description: 'a posição (FEN); sem ela, a posição inicial' },
        lances: { type: 'string', description: 'lances a partir do fen ou do início, ex.: "1.e4 e5 2.Cf3" ou "e2e4 e7e5"' },
        pgn: { type: 'string', description: 'uma partida em PGN (no lugar de fen/lances)' },
        notacao: { type: 'string', enum: ['pt', 'en'], description: 'SAN em português (padrão) ou inglês' },
        lance: { type: 'string', description: 'avaliar_lance, explicar, conferir: o lance (UCI ou SAN)' },
        sequencia: { type: 'string', description: 'jogar: os lances a aplicar' },
        passo: { type: 'integer', description: 'dica: 1, 2 ou 3' },
        nivel: { type: 'integer', description: 'lance_da_maquina: 1 (iniciante) a 8 (máximo)' },
        profundidade: { type: 'integer', description: 'analisar/avaliar_lance: lances à frente (1 a 7)' },
        linhas: { type: 'integer', description: 'analisar: quantos melhores lances (1 a 5)' },
        id: { type: 'string', description: 'problema, conferir, licao: o id (de "problemas" ou "licoes")' },
        setas: { type: 'array', items: { type: 'string' }, description: 'mostrar: lances em UCI (e2e4), até 8' },
        casas: { type: 'array', items: { type: 'string' }, description: 'mostrar: casas (e4), até 16' },
        texto: { type: 'string', description: 'mostrar: um título curto para o que está no tabuleiro' },
      },
      required: ['acao'],
    },
  },
];

const limpar = (t, max = 40) => require('../ui/textoSeguro').semControlesInvisiveis(String(t)).replace(/\s+/g, ' ').trim().slice(0, max);
const inteiro = (v, min, max, padrao) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : padrao; };

/** Os lances escritos ("1.e4 e5 2.Cf3", "e2e4 e7e5", ou uma lista): sem números, sem resultado. */
function listaDeLances(v) {
  if (v === undefined || v === null || v === '') return [];
  const brutos = Array.isArray(v) ? v.map((x) => String(x)) : String(v).split(/\s+/);
  const out = [];
  for (const b of brutos) {
    const x = b.trim().replace(/^\d+\.(\.\.)?/, '');
    if (!x || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(x)) continue;
    out.push(x);
    if (out.length > MAX_LANCES) throw new Error(`lances demais (no máximo ${MAX_LANCES})`);
  }
  return out;
}

/** A partida pedida: pgn, ou fen + lances. Lança com uma frase clara quando algo não é legal. */
function partidaDe(a) {
  const M = deps.motor();
  if (typeof a.pgn === 'string' && a.pgn.trim()) return M.dePgn(a.pgn.slice(0, 200000));
  const fen = typeof a.fen === 'string' && a.fen.trim() ? a.fen.trim().slice(0, 120) : M.INICIO;
  let partida;
  try { partida = M.criarPartida(fen); } catch (e) { throw new Error(`FEN inválido: ${e.message}`, { cause: e }); }
  const preferir = a.notacao === 'en' ? 'en' : 'pt';
  for (const l of listaDeLances(a.lances)) {
    if (!M.jogar(partida, l, { preferir }).ok) throw new Error(`o lance "${limpar(l)}" não é legal depois de ${partida.sans.length} lance(s) (posição: ${M.paraFen(partida.pos)})`);
  }
  return partida;
}

/** A nota em peões, do lado das brancas: "+0,45", "-1,20", "mate". */
function emPeoes(v, vez, M) {
  const brancas = vez === M.BRANCO ? v : -v;
  if (Math.abs(brancas) > 90000) return brancas > 0 ? 'mate para as brancas' : 'mate para as pretas';
  return `${brancas >= 0 ? '+' : '-'}${(Math.abs(brancas) / 100).toFixed(2).replace('.', ',')}`;
}

function cabecalho(M, pos) {
  const sit = M.situacao(pos);
  const vez = pos.vez === M.BRANCO ? 'brancas' : 'pretas';
  const estado = sit.fim ? `a partida acabou: ${sit.motivo} (${sit.resultado})` : `vez das ${vez}${sit.xeque ? ', em xeque' : ''}`;
  return `Posição (FEN): ${M.paraFen(pos)} — ${estado}.`;
}
const tabuleiro = (M, pos) => `Tabuleiro (brancas embaixo, maiúsculas = brancas):\n${M.desenhar(pos, { unicode: false })}`;

function pedidoDe(M, partida, extra) {
  return { fen: M.paraFen(partida.pos), historico: [...partida.pos.historico], ...extra };
}

async function execute(name, args = {}) {
  if (name !== 'xadrez') throw new Error(`Ferramenta desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const acao = String(a.acao || '');
  if (!ACOES.includes(acao)) return `Erro: "acao" precisa ser uma de: ${ACOES.join(', ')}.`;
  const M = deps.motor();
  try {
    switch (acao) {
      case 'problemas':
        return ['Problemas (o id e a tarefa; a solução fica com o motor):', ...M.PROBLEMAS.map((p) => `- ${p.id}: ${p.titulo} — ${p.tarefa}`)].join('\n');
      case 'problema': {
        const p = M.PROBLEMAS.find((x) => x.id === String(a.id || ''));
        if (!p) return 'Erro: esse problema não existe (veja a lista com a ação "problemas").';
        const pos = M.deFen(p.fen);
        return [`${p.titulo} — ${p.tarefa}. Jogam as ${pos.vez === M.BRANCO ? 'brancas' : 'pretas'}.`, cabecalho(M, pos), `Dica (só se a pessoa pedir): ${p.dica}`, tabuleiro(M, pos)].join('\n');
      }
      case 'conferir': {
        const p = M.PROBLEMAS.find((x) => x.id === String(a.id || ''));
        if (!p) return 'Erro: esse problema não existe (veja a lista com a ação "problemas").';
        if (typeof a.lance !== 'string' || !a.lance.trim()) return 'Erro: "lance" precisa do lance a conferir.';
        const r = M.conferirProblema(p, a.lance.trim().slice(0, 12));
        return `${r.certo ? 'Certo!' : 'Ainda não.'} ${r.texto}`;
      }
      case 'licoes':
        return ['Lições:', ...M.LICOES.map((l) => `- ${l.id}: ${l.titulo}${l.fen ? ' (com posição para praticar)' : ''}`)].join('\n');
      case 'licao': {
        const l = M.LICOES.find((x) => x.id === String(a.id || ''));
        if (!l) return 'Erro: essa lição não existe (veja a lista com a ação "licoes").';
        return [`${l.titulo}`, l.texto, ...(l.fen ? [cabecalho(M, M.deFen(l.fen)), tabuleiro(M, M.deFen(l.fen))] : [])].join('\n');
      }
      case 'mostrar': {
        const setas = (Array.isArray(a.setas) ? a.setas : typeof a.setas === 'string' ? a.setas.split(/[\s,]+/) : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
        const casas = (Array.isArray(a.casas) ? a.casas : typeof a.casas === 'string' ? a.casas.split(/[\s,]+/) : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
        if (setas.length > 8 || casas.length > 16) return 'Erro: no máximo 8 setas e 16 casas.';
        const ruimS = setas.find((x) => !UCI_OK.test(x));
        if (ruimS) return `Erro: "${limpar(ruimS)}" não é um lance UCI (ex.: e2e4).`;
        const ruimC = casas.find((x) => !CASA_OK.test(x));
        if (ruimC) return `Erro: "${limpar(ruimC)}" não é uma casa (ex.: e4).`;
        let fen;
        if ((typeof a.fen === 'string' && a.fen.trim()) || a.lances || a.pgn) fen = M.paraFen(partidaDe(a).pos);
        const texto = typeof a.texto === 'string' ? limpar(a.texto, 160) : '';
        const ok = deps.mostrar({ ...(fen ? { fen } : {}), setas, casas, ...(texto ? { texto } : {}) });
        return ok
          ? `Mostrado no tabuleiro da pessoa${fen ? ' (a posição pedida)' : ''}: ${setas.length} seta(s), ${casas.length} casa(s). Explique em texto o que elas querem dizer.`
          : 'A página de xadrez não está aberta: nada foi desenhado. Descreva os lances em texto.';
      }
      default:
        break;
    }

    const partida = partidaDe(a);
    const pos = partida.pos;
    const sit = M.situacao(pos);
    switch (acao) {
      case 'legais': {
        if (sit.fim) return `${cabecalho(M, pos)}\nNenhum lance: a partida acabou.`;
        const legais = M.lancesLegais(pos);
        const lista = legais.slice(0, MAX_LEGAIS).map((m) => `${M.san(pos, m, { legais })} (${M.uci(m)})`);
        return `${cabecalho(M, pos)}\n${legais.length} lance(s): ${lista.join(', ')}${legais.length > MAX_LEGAIS ? ' …' : ''}`;
      }
      case 'jogar': {
        const seq = listaDeLances(a.sequencia);
        if (!seq.length) return 'Erro: "sequencia" precisa dos lances a aplicar.';
        const preferir = a.notacao === 'en' ? 'en' : 'pt';
        const feitos = [];
        for (const l of seq) {
          const r = M.jogar(partida, l, { preferir });
          if (!r.ok) return `Parou no lance "${limpar(l)}": não é legal${feitos.length ? ` depois de ${feitos.join(' ')}` : ''}.\n${cabecalho(M, partida.pos)}`;
          feitos.push(r.san);
        }
        return [`Lances aplicados: ${feitos.join(' ')}.`, cabecalho(M, partida.pos), tabuleiro(M, partida.pos)].join('\n');
      }
      case 'abertura': {
        if (partida.fenInicial !== M.INICIO) return 'A partida não começou da posição inicial: não dá para dizer a abertura.';
        const ab = M.abertura(partida.sansEn);
        return ab ? `${ab.nome}: ${ab.ideia}` : 'Não reconheci a abertura (ainda é cedo, ou é uma linha fora do livro do gemini-code).';
      }
      case 'pgn':
        return M.paraPgn(partida);
      case 'explicar': {
        if (typeof a.lance !== 'string' || !a.lance.trim()) return 'Erro: "lance" precisa do lance a explicar.';
        const m = M.lerLance(pos, a.lance.trim().slice(0, 12), { preferir: a.notacao === 'en' ? 'en' : 'pt' });
        if (!m) return `Erro: "${limpar(a.lance)}" não é um lance legal nesta posição. ${cabecalho(M, pos)}`;
        const e = M.explicar(pos, m);
        return `${e.san} (${M.uci(m)}): ${e.texto}`;
      }
      default:
        break;
    }

    // as contas com busca: num worker_thread com prazo
    if (sit.fim) return `${cabecalho(M, pos)}\nNão há o que calcular: a partida acabou.`;
    if (acao === 'analisar') {
      const profundidade = inteiro(a.profundidade, 1, 7, 6);
      const r = await deps.calcular(pedidoDe(M, partida, { tipo: 'analisar', profundidade, tempoMs: 4000, linhas: inteiro(a.linhas, 1, 5, 3) }), { prazoMs: 12000 });
      return [
        cabecalho(M, pos),
        `Avaliação: ${r.emPalavras} (${emPeoes(r.avaliacao, pos.vez, M)}, do lado das brancas; olhando ${r.profundidade} ${r.profundidade === 1 ? 'lance' : 'lances'} à frente).`,
        'Melhores lances:',
        ...r.melhores.map((x, i) => `${i + 1}. ${x.san} (${x.uci}): ${x.emPalavras} (${emPeoes(x.avaliacao, pos.vez, M)})`),
        tabuleiro(M, pos),
      ].join('\n');
    }
    if (acao === 'avaliar_lance') {
      if (typeof a.lance !== 'string' || !a.lance.trim()) return 'Erro: "lance" precisa do lance a avaliar.';
      const m = M.lerLance(pos, a.lance.trim().slice(0, 12), { preferir: a.notacao === 'en' ? 'en' : 'pt' });
      if (!m) return `Erro: "${limpar(a.lance)}" não é um lance legal nesta posição. ${cabecalho(M, pos)}`;
      const profundidade = inteiro(a.profundidade, 1, 7, 5);
      const r = await deps.calcular(pedidoDe(M, partida, { tipo: 'avaliar', lance: M.uci(m), anteriores: [...partida.sansEn], profundidade, tempoMs: 3000 }), { prazoMs: 10000 });
      const perda = r.perda > 0 && r.perda < 90000 ? ` (uns ${(r.perda / 100).toFixed(1).replace('.', ',')} peão(ões) pior que o melhor)` : '';
      return [
        `${r.san} (${M.uci(m)}): ${r.rotulo}${perda}`,
        `O que faz: ${r.explicacao}`,
        ...(r.melhor ? [`Melhor era ${r.melhor.san} (${r.melhor.uci}): ${r.melhor.explicacao}`] : []),
        ...(r.armadilha ? [`Armadilha conhecida: ${r.armadilha.nome}. Linha: ${r.armadilha.linha}.`] : []),
      ].join('\n');
    }
    if (acao === 'dica') {
      const passo = inteiro(a.passo, 1, 3, 1);
      const r = await deps.calcular(pedidoDe(M, partida, { tipo: 'dica', passo, profundidade: 5, tempoMs: 3000 }), { prazoMs: 10000 });
      return `Dica ${passo}/3: ${r.texto}`;
    }
    if (acao === 'lance_da_maquina') {
      const nivel = inteiro(a.nivel, 1, 8, 4);
      const r = await deps.calcular(pedidoDe(M, partida, { tipo: 'lance', nivel }), { prazoMs: 15000 });
      if (!r) return 'Não há lance: a partida acabou.';
      return `Lance da máquina (nível ${nivel}, ${M.NIVEIS[nivel].nome}): ${r.san} (${r.uci}). Avaliação depois dele: ${emPeoes(r.avaliacao, pos.vez, M)} do lado das brancas.`;
    }
    return `Erro: ação "${acao}" sem tratamento.`;
  } catch (e) {
    if (e && e.parado) return 'Parado pela pessoa (Ctrl+C ou "Parar"). Não calcule de novo sem ela pedir.';
    return `Erro: ${e && e.message ? limpar(e.message, 400) : String(e)}`;
  }
}

module.exports = { declarations, execute, ACOES, listaDeLances, _setDeps: (d) => { deps = { ...deps, ...d }; } };
