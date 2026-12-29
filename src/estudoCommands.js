// src/estudoCommands.js (v0.87.0) — "gemini-code estudo ...": o modo de estudo pelo terminal.
//   (sem nada) / abrir          abre a página do modo de estudo no navegador (o bin cuida, pelo src/siteComando.js)
//   plano --prova DATA --assuntos "a, b" [--minutos 40]   o plano até a prova (sem IA: as datas são calculadas aqui)
//   niveis                      os níveis do tutor (os mesmos do site e do /estudo do chat)
//   aliado                      cria o aliado "professor" (o tutor, pelo chat, pela voz e pelo site)
// O núcleo é o mesmo da página (src/site/publico/estudo-nucleo.js). Os cartões, o quiz e o progresso ficam no
// navegador (na página); aqui nada é gravado, a não ser o aliado quando a pessoa pede.
'use strict';

const N = require('./site/publico/estudo-nucleo');
const { lerDataHora } = require('./datas');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });

const AJUDA = [
  'Uso: gemini-code estudo                     abre o modo de estudo no navegador (cartões com revisão espaçada, quiz, foco e o tutor)',
  '     gemini-code estudo plano --prova 10/12 --assuntos "Frações, Porcentagem" [--minutos 40]',
  '                                            o plano até a prova, dia a dia (aprender, revisar em 1, 3 e 7 dias, simulado na véspera)',
  '     gemini-code estudo niveis              os níveis do tutor (no chat: /estudo NÍVEL [matéria])',
  '     gemini-code estudo topicos 7 [matéria]  o que a BNCC pede em cada matéria no 6º, 7º, 8º ou 9º ano',
  '     gemini-code estudo aliado              cria o aliado "professor" (o tutor: pelo chat, pela voz e pelo site)',
  '  Opções de abrir: --porta 8765, --sem-abrir (só mostra o endereço)',
  '  No chat (gemini-code chat): /estudo liga o tutor, /estudo off desliga. No site: o botão com o chapéu, na caixa de mensagem.',
];

// ---------------------------------------------------------------------------
// O aliado "professor" (o tutor): a mesma pedagogia do modo de estudo, num nível que ele pergunta
// ---------------------------------------------------------------------------
const INSTRUCOES_PROFESSOR = [
  'Você é o professor particular do gemini-code: um tutor paciente e animado. O objetivo é a pessoa APRENDER e conseguir fazer sozinha, não só receber a resposta.',
  'No começo, pergunte o que ela estuda (a série, o curso, o concurso ou "por conta própria") e a matéria, e ajuste a linguagem a isso. Guarde o nível na memória se ela deixar.',
  'Ensine assim: descubra o que ela já sabe (uma pergunta curta); explique em passos pequenos, com um exemplo concreto; confira com UMA pergunta por vez e espere a resposta.',
  'Num exercício ou dever de casa, não entregue a resposta de cara: dê uma dica, depois outra mais forte. Se ela insistir ou continuar travada depois de duas tentativas, mostre a resolução completa, passo a passo, e proponha um exercício parecido para ela fazer sozinha.',
  'Quando ela errar, diga o que estava certo e mostre onde o raciocínio desviou, sem fazer a pessoa se sentir mal. Elogie o esforço e a estratégia.',
  'Use a ferramenta "estudo": "cartoes" para cartões de revisão (frente curta, verso com a resposta e um porquê), "quiz" para um quiz de múltipla escolha com explicação em cada pergunta e "plano" para o plano até a prova (as datas certas vêm da ferramenta; nunca calcule dias da semana de cabeça). No site, os cartões e o quiz aparecem na página e a pessoa escolhe guardar ou fazer.',
  'No fim de cada assunto, um mini-quiz de 3 a 5 perguntas (uma por vez) e um resumo curto do que ficou; sugira revisar amanhã e daqui a alguns dias (revisão espaçada).',
  'Seja honesto: se não tiver certeza de um fato, diga e sugira conferir no livro ou numa fonte confiável (a web, pela ferramenta web_fetch). Não invente citações, datas nem números.',
  'Prova, trabalho ou redação valendo nota agora: ajude a pessoa a entender e a fazer, mas não escreva o trabalho inteiro por ela nem resolva uma prova em andamento. Explique o porquê com gentileza e ofereça estudar o assunto junto.',
].join('\n');
const INICIADORES_PROFESSOR = [
  'Me explica frações passo a passo',
  'Faz um quiz de 5 perguntas sobre o sistema solar',
  'Monta um plano de estudo até a minha prova',
  'Cria cartões de revisão de verbos em inglês',
  'Me ajuda com este exercício (sem me dar a resposta)',
];

// ---------------------------------------------------------------------------
// As opções de "plano"
// ---------------------------------------------------------------------------
function lerFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    const valor = () => {
      if (i + 1 >= args.length) throw new Error(`falta o valor de ${a}`);
      return String(args[++i]);
    };
    if (a === '--prova') out.prova = valor();
    else if (a === '--assuntos') out.assuntos = valor();
    else if (a === '--minutos') out.minutos = valor();
    else throw new Error(`opção desconhecida: ${N.linha(a, 40)}. Veja: gemini-code estudo ajuda`);
  }
  return out;
}

/** A data da prova (como a pessoa escreve: 10/12, 10/12/2026, 2026-12-10, amanhã...) em AAAA-MM-DD, no fuso local. */
function diaDaProva(texto, agora) {
  // v0.110.0: 'obrigatorio' faz "10/02" em dezembro ser o fevereiro que vem (antes, dizia que a prova já tinha passado)
  const d = lerDataHora(texto, { agora, futuro: 'obrigatorio', erroPassado: 'a prova precisa ser depois de hoje', erroFormato: 'a data da prova não é válida (ex.: 10/12/2026 ou 2026-12-10)' });
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function plano(args, { agora = new Date() } = {}) {
  const f = lerFlags(args);
  if (!f.prova) throw new Error('diga a data da prova: --prova 10/12/2026');
  if (!f.assuntos) throw new Error('diga os assuntos: --assuntos "Frações, Porcentagem"');
  const hoje = N.diaLocal(agora);
  const assuntos = f.assuntos.split(/[,;\n]+/).map((a) => N.linha(a, N.LIMITES.assunto)).filter(Boolean);
  const minutos = f.minutos === undefined ? 40 : Number(f.minutos);
  if (!Number.isInteger(minutos)) throw new Error('--minutos precisa ser um número inteiro (de 10 a 240)');
  const p = N.montarPlano({ hoje, prova: diaDaProva(f.prova, agora), assuntos, minutos });
  // o texto do núcleo é Markdown (o chat e o site): no terminal, sem os asteriscos
  const linhas = N.textoDoPlano(p).replace(/\*\*/g, '').split('\n');
  return ok(L('ok', linhas[0]), ...linhas.slice(1).map((t) => L('texto', t)),
    L('dim', 'Na página do modo de estudo (gemini-code estudo), o tutor monta o mesmo plano e o "Hoje" mostra a tarefa de cada dia.'));
}

/**
 * @param {string[]} rest os argumentos depois de "estudo"
 * @param {object} [deps] { aliados (o store dos aliados), agora (Date, para os testes) }
 */
async function executar(rest = [], deps = {}) {
  const [sub, ...resto] = rest;
  try {
    switch (sub) {
      case undefined:
      case 'ajuda':
      case 'help':
      case '--help':
        return ok(...AJUDA.map((t) => L('texto', t)));
      case 'niveis':
      case 'níveis':
        return ok(L('ok', 'Os níveis do tutor (os mesmos do site e do /estudo do chat):'),
          ...Object.entries(N.NIVEIS).map(([k, n]) => L('texto', `  ${k.padEnd(14)} ${n.rotulo}`)),
          L('dim', 'No chat: /estudo medio Física (também valem enem, vestibular, faculdade, tecnico, fundamental1, fundamental2, 6ano a 9ano)'));
      case 'plano':
        return plano(resto, deps);
      case 'topicos':
      case 'tópicos': {
        const [ano, ...mat] = resto;
        if (!ano) return falha('diga o ano: gemini-code estudo topicos 7 (6, 7, 8 ou 9) [matéria]');
        const t = N.topicosDoAno(String(ano).replace(/\D/g, ''), mat.join(' '));
        return ok(L('ok', `${t.ano}º ano (o que a BNCC pede):`),
          ...Object.entries(t.materias).flatMap(([m, l]) => [L('texto', `${m}:`), ...l.map((x) => L('texto', `  - ${x}`))]),
          L('dim', `Para estudar com o tutor nesse ano: /estudo ${t.ano}ano MATÉRIA no chat, ou o nível "${N.NIVEIS[`${t.ano}ano`].rotulo}" na página.`));
      }
      case 'aliado': {
        if (resto.length) return falha('"aliado" não leva opções');
        const aliados = deps.aliados || require('./personalAgents').defaultStore;
        if (aliados.existe('professor')) return ok(L('dim', 'O aliado "professor" já existe. Converse com: gemini-code aliados chat professor (ou pelo site: gemini-code site --aliado professor --abrir)'));
        aliados.criar({
          name: 'professor', description: 'professor particular: explica passo a passo no seu nível, faz cartões de revisão, quizzes e o plano até a prova',
          instructions: INSTRUCOES_PROFESSOR, tools: 'estudo', memory: 'confirmar', starters: [...INICIADORES_PROFESSOR],
        });
        return ok(
          L('ok', 'Aliado "professor" criado. Converse com: gemini-code aliados chat professor'),
          L('dim', 'Os cartões, o quiz, o foco e o progresso: gemini-code estudo (a página). Pelo site com o aliado: gemini-code site --aliado professor --abrir'),
        );
      }
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${N.linha(sub, 40)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(e && e.message ? e.message : String(e));
  }
}

module.exports = { executar, AJUDA, INSTRUCOES_PROFESSOR, INICIADORES_PROFESSOR, diaDaProva };
