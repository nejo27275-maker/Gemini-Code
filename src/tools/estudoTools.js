// src/tools/estudoTools.js (v0.87.0) — a ferramenta "estudo": o tutor do modo de estudo cria cartões de revisão, um
// quiz de múltipla escolha e o plano até a prova (com as datas e os dias da semana certos, feitos aqui, não pelo
// modelo). Ela só PROPÕE: os cartões, o quiz e o plano aparecem na página do modo de estudo (src/estudo/eventos.js;
// no chat, só os cartões) e a pessoa escolhe guardar ou fazer; nada é gravado aqui. Sem ninguém ouvindo (o terminal,
// o quiz no chat), devolve o texto para o modelo conduzir na conversa. Sob demanda (src/tools/index.js): o site liga
// quando a pessoa conversa pela página do modo de estudo ou com o botão "Estudo" do chat, e o /estudo do terminal
// também.
'use strict';

let deps = {
  nucleo: () => require('../site/publico/estudo-nucleo'),
  mostrar: (ev) => require('../estudo/eventos').mostrar(ev),
  agora: () => new Date(),
};

const ACOES = ['cartoes', 'quiz', 'plano'];
const MAX_CARTOES_POR_VEZ = 50;

const declarations = [
  {
    name: 'estudo',
    description:
      'O modo de estudo do gemini-code (você é o tutor). "cartoes": cartões de revisão sobre o que a pessoa está ' +
      'estudando (frente = uma pergunta curta; verso = a resposta curta e certa); "quiz": perguntas de múltipla escolha ' +
      '(2 a 5 alternativas, uma certa, com a explicação); "plano": o plano de estudo de hoje até a prova, com os ' +
      'assuntos (as datas e os dias da semana saem certos daqui). Os cartões e o quiz aparecem na página do modo de ' +
      'estudo e a pessoa escolhe guardar ou fazer: não repita o conteúdo deles na resposta.',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES },
        titulo: { type: 'string', description: 'cartoes: o nome do baralho (o assunto); quiz: o título' },
        materia: { type: 'string', description: 'a matéria (ex.: Matemática, Inglês)' },
        cartoes: {
          type: 'array', description: `cartoes: até ${MAX_CARTOES_POR_VEZ} por vez`,
          items: { type: 'object', properties: { frente: { type: 'string' }, verso: { type: 'string' } }, required: ['frente', 'verso'] },
        },
        perguntas: {
          type: 'array', description: 'quiz: até 30',
          items: {
            type: 'object',
            properties: {
              pergunta: { type: 'string' },
              opcoes: { type: 'array', items: { type: 'string' }, description: '2 a 5 alternativas, sem a letra na frente' },
              certa: { type: 'string', description: 'a letra da alternativa certa: A, B, C, D ou E' },
              explicacao: { type: 'string', description: 'por que a certa é a certa (curto)' },
            },
            required: ['pergunta', 'opcoes', 'certa'],
          },
        },
        prova: { type: 'string', description: 'plano: a data da prova (15/12, 2026-12-15 ou "amanhã")' },
        assuntos: { type: 'array', items: { type: 'string' }, description: 'plano: os assuntos que caem, na ordem de estudar' },
        minutos: { type: 'integer', description: 'plano: quanto tempo por dia, em minutos (10 a 240; o padrão é 40)' },
      },
      required: ['acao'],
    },
  },
];

const limpar = (t, max = 400) => require('../ui/textoSeguro').semControlesInvisiveis(String(t ?? '')).replace(/\s+/g, ' ').trim().slice(0, max);
const LETRAS = 'ABCDE';

function cartoes(a, E) {
  if (!Array.isArray(a.cartoes) || !a.cartoes.length) throw new Error('"cartoes" precisa da lista de { frente, verso }');
  if (a.cartoes.length > MAX_CARTOES_POR_VEZ) throw new Error(`no máximo ${MAX_CARTOES_POR_VEZ} cartões por vez (mande o resto numa segunda chamada)`);
  const hoje = E.diaLocal(deps.agora());
  const b = E.validarBaralho({ nome: a.titulo || a.materia || 'Cartões', materia: a.materia, cartoes: a.cartoes }, { hoje });
  // o que vai para a página: só o conteúdo (a agenda de revisão começa lá, como cartões novos)
  const baralho = { nome: b.nome, ...(b.materia ? { materia: b.materia } : {}), cartoes: b.cartoes.map((c) => ({ frente: c.frente, verso: c.verso })) };
  if (deps.mostrar({ baralho })) {
    const n = baralho.cartoes.length;
    return `Mostrei ${n} ${n === 1 ? 'cartão' : 'cartões'} ("${baralho.nome}") à pessoa, com o botão "Guardar": eles vão para o ` +
      'modo de estudo, para revisar com repetição espaçada. Não repita os cartões na resposta; diga só que estão lá.';
  }
  return [
    'A página do modo de estudo não está aberta, então os cartões não foram guardados. Mostre-os à pessoa numa lista ' +
      '(frente → verso) e diga que no site (gemini-code estudo), em Cartões › Colar, dá para colar estas linhas e ' +
      'revisar com repetição espaçada:',
    ...baralho.cartoes.map((c) => `${c.frente.replace(/\s+/g, ' ')} ; ${c.verso.replace(/\s+/g, ' ')}`),
  ].join('\n');
}

function quiz(a, E) {
  const q = E.validarQuiz({ titulo: a.titulo, materia: a.materia, perguntas: a.perguntas });
  if (deps.mostrar({ quiz: q })) {
    return `Mostrei o quiz "${q.titulo}" (${q.perguntas.length} pergunta${q.perguntas.length > 1 ? 's' : ''}) na página do ` +
      'modo de estudo: a pessoa responde lá e vê a correção com as explicações. Não diga as respostas agora.';
  }
  return [
    'A página do modo de estudo não está aberta: faça as perguntas UMA POR VEZ na conversa (com as alternativas), ' +
      'espere cada resposta e corrija com a explicação. No fim, diga quantas ela acertou.',
    `O gabarito (só para você, não mostre antes): ${q.perguntas.map((p, i) => `${i + 1}-${LETRAS[p.certa]}`).join(', ')}.`,
  ].join('\n');
}

function plano(a, E) {
  const { lerDataHora } = require('../datas');
  const agora = deps.agora();
  let data;
  try {
    data = lerDataHora(String(a.prova || ''), { agora, futuro: 'obrigatorio', erroPassado: 'a prova precisa ser depois de hoje' });
  } catch (e) {
    throw new Error(/depois de hoje/.test(e.message) ? e.message : 'a data da prova não deu para entender (use 15/12, 2026-12-15 ou "amanhã")', { cause: e });
  }
  const assuntos = Array.isArray(a.assuntos) ? a.assuntos : typeof a.assuntos === 'string' ? a.assuntos.split(/[,;\n]/) : [];
  const p = E.montarPlano({ hoje: E.diaLocal(agora), prova: E.diaLocal(data), assuntos, minutos: a.minutos === undefined ? 40 : a.minutos });
  // os assuntos na ordem do plano (já limpos e sem repetidos): é o que a página guarda para refazer o plano igual
  const lista = p.dias.flatMap((d) => d.tarefas).filter((t) => t.tipo === 'aprender').map((t) => t.assunto);
  const mostrado = deps.mostrar({ plano: { prova: p.prova, assuntos: lista, minutos: p.minutos } });
  return `${E.textoDoPlano(p)}\n\nMostre o plano assim (as datas e os dias da semana estão certos). Sugira guardar os cartões de cada assunto e fazer o simulado na véspera.`
    + (mostrado ? ' A página do modo de estudo também mostra o plano com o botão "Guardar o plano" (ele fica em Progresso e no "Hoje" dos cartões).' : '');
}

async function execute(name, args = {}) {
  if (name !== 'estudo') throw new Error(`Ferramenta desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const acao = String(a.acao || '');
  if (!ACOES.includes(acao)) return `Erro: "acao" precisa ser uma de: ${ACOES.join(', ')}.`;
  const E = deps.nucleo();
  try {
    if (acao === 'cartoes') return cartoes(a, E);
    if (acao === 'quiz') return quiz(a, E);
    return plano(a, E);
  } catch (e) {
    return `Erro: ${limpar(e && e.message ? e.message : e)}`;
  }
}

module.exports = { declarations, execute, ACOES, MAX_CARTOES_POR_VEZ, _setDeps: (d) => { deps = { ...deps, ...d }; } };
