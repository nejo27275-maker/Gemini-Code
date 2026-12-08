// src/academia.js (v0.66.0) — o treino de academia: a biblioteca de exercícios (com as dicas de técnica), o montador
// (objetivo, nível, divisão e dia, cabendo no tempo) e a sugestão de carga pela "dupla progressão" (bateu o topo da
// faixa de repetições em todas as séries? sobe a carga). Peças puras e testáveis; o ao vivo e o registro ficam no modo
// treino (src/site/publico/treino-nucleo.js, src/treino).
// As faixas seguem as orientações gerais de treino de força (ACSM, modelos de progressão): força 4–6 repetições com
// descanso longo; hipertrofia 8–12; resistência 15–20 com descanso curto; iniciante começa leve, aprendendo a técnica.
// É um treino geral: não substitui o profissional de educação física, e as linhas de segurança vão em todo treino.
'use strict';

const N = require('./site/publico/treino-nucleo');

// nivel: o nível a partir do qual o exercício cabe (1 iniciante, 2 intermediário, 3 avançado)
const EX = (o) => Object.freeze({ tipo: 'reps', casa: false, cuidado: '', ...o, dicas: Object.freeze(o.dicas || []) });
const EXERCICIOS = Object.freeze([
  // ---- peito
  EX({ id: 'supino-reto-barra', nome: 'Supino reto com barra', grupo: 'peito', equipamento: 'barra', nivel: 2, dicas: ['escápulas juntas e para trás, pés firmes no chão', 'a barra desce até a linha do peito, cotovelos uns 45° do corpo', 'sobe sem tirar o quadril do banco'], cuidado: 'Com carga alta, alguém ajudando (ou os pinos de segurança).' }),
  EX({ id: 'supino-halteres', nome: 'Supino reto com halteres', grupo: 'peito', equipamento: 'halteres', nivel: 1, dicas: ['halteres descem ao lado do peito, cotovelos uns 45° do corpo', 'escápulas para trás o tempo todo', 'sobe juntando os halteres sem bater'] }),
  EX({ id: 'supino-inclinado-halteres', nome: 'Supino inclinado com halteres', grupo: 'peito', equipamento: 'halteres', nivel: 1, dicas: ['banco a uns 30°', 'desce controlando até a parte de cima do peito', 'não arqueie a lombar para empurrar'] }),
  EX({ id: 'crucifixo-halteres', nome: 'Crucifixo com halteres', grupo: 'peito', equipamento: 'halteres', nivel: 2, dicas: ['cotovelos levemente dobrados, fixos durante todo o movimento', 'abre até sentir alongar o peito, sem passar da linha do ombro', 'carga leve: é um exercício de alongamento sob tensão'] }),
  EX({ id: 'flexao', nome: 'Flexão de braço', grupo: 'peito', equipamento: 'peso do corpo', nivel: 1, casa: true, dicas: ['corpo reto como uma prancha, abdômen firme', 'mãos um pouco mais abertas que os ombros', 'mais fácil: joelhos no chão ou mãos num banco; mais difícil: pés elevados'] }),
  // ---- costas
  EX({ id: 'puxada-frontal', nome: 'Puxada frontal na polia', grupo: 'costas', equipamento: 'polia', nivel: 1, dicas: ['puxe a barra até a parte de cima do peito', 'peito aberto, sem jogar o tronco para trás', 'volte devagar até esticar os braços'] }),
  EX({ id: 'barra-fixa', nome: 'Barra fixa', grupo: 'costas', equipamento: 'peso do corpo', nivel: 3, dicas: ['mãos um pouco mais abertas que os ombros', 'sobe até o queixo passar a barra, sem balanço', 'mais fácil: com elástico ou na máquina de barra assistida'] }),
  EX({ id: 'remada-curvada', nome: 'Remada curvada com barra', grupo: 'costas', equipamento: 'barra', nivel: 2, dicas: ['tronco inclinado uns 45°, coluna neutra, joelhos levemente dobrados', 'puxe a barra até o umbigo, cotovelos junto ao corpo', 'sem dar tranco com o tronco'] }),
  EX({ id: 'remada-baixa', nome: 'Remada baixa na polia', grupo: 'costas', equipamento: 'polia', nivel: 1, dicas: ['coluna neutra, peito aberto', 'puxe com os cotovelos junto ao corpo e aperte as escápulas', 'volte devagar, sem curvar as costas'] }),
  EX({ id: 'remada-unilateral', nome: 'Remada unilateral com halter', grupo: 'costas', equipamento: 'halteres', nivel: 1, dicas: ['joelho e mão do mesmo lado apoiados no banco, costas retas', 'puxe o halter até a cintura', 'sem girar o tronco'] }),
  // ---- ombros
  EX({ id: 'desenvolvimento-halteres', nome: 'Desenvolvimento com halteres', grupo: 'ombros', equipamento: 'halteres', nivel: 1, dicas: ['sentado com as costas apoiadas', 'halteres sobem acima da cabeça sem bater', 'sem arquear a lombar'] }),
  EX({ id: 'elevacao-lateral', nome: 'Elevação lateral', grupo: 'ombros', equipamento: 'halteres', nivel: 1, dicas: ['braços levemente dobrados', 'sobe até a altura dos ombros, sem impulso', 'carga leve e movimento controlado'] }),
  EX({ id: 'face-pull', nome: 'Face pull na polia', grupo: 'ombros', equipamento: 'polia', nivel: 2, dicas: ['corda na altura do rosto', 'puxe abrindo os cotovelos para os lados', 'bom para a saúde do ombro: carga leve, muitas repetições'] }),
  // ---- braços
  EX({ id: 'rosca-direta', nome: 'Rosca direta com barra', grupo: 'biceps', equipamento: 'barra', nivel: 1, dicas: ['cotovelos parados ao lado do corpo', 'sem balançar o tronco', 'desce até esticar o braço'] }),
  EX({ id: 'rosca-alternada', nome: 'Rosca alternada com halteres', grupo: 'biceps', equipamento: 'halteres', nivel: 1, dicas: ['um braço de cada vez, girando a palma para cima na subida', 'cotovelo parado', 'desce devagar'] }),
  EX({ id: 'rosca-martelo', nome: 'Rosca martelo', grupo: 'biceps', equipamento: 'halteres', nivel: 1, dicas: ['palmas viradas uma para a outra', 'cotovelos parados', 'sem impulso'] }),
  EX({ id: 'triceps-polia', nome: 'Tríceps na polia com corda', grupo: 'triceps', equipamento: 'polia', nivel: 1, dicas: ['cotovelos parados ao lado do corpo', 'estende até o fim, abrindo a corda', 'volte devagar até uns 90°'] }),
  EX({ id: 'triceps-frances', nome: 'Tríceps francês com halter', grupo: 'triceps', equipamento: 'halteres', nivel: 2, dicas: ['halter atrás da cabeça, cotovelos apontando para cima', 'só o antebraço mexe', 'sem arquear a lombar'] }),
  // ---- pernas
  EX({ id: 'agachamento-livre', nome: 'Agachamento livre com barra', grupo: 'pernas', equipamento: 'barra', nivel: 2, dicas: ['pés na largura dos ombros, joelhos na direção dos pés', 'coluna neutra, desce até onde mantém a postura', 'sobe empurrando o chão'], cuidado: 'Com carga alta, use os pinos de segurança do rack.' }),
  EX({ id: 'leg-press', nome: 'Leg press 45°', grupo: 'pernas', equipamento: 'máquina', nivel: 1, dicas: ['pés na largura do quadril, no meio da plataforma', 'desce sem o quadril sair do banco', 'não trave os joelhos no alto'] }),
  EX({ id: 'agachamento-goblet', nome: 'Agachamento goblet com halter', grupo: 'pernas', equipamento: 'halteres', nivel: 1, dicas: ['halter junto ao peito, tronco alto', 'cotovelos passam por dentro dos joelhos', 'ótimo para aprender o agachamento'] }),
  EX({ id: 'cadeira-extensora', nome: 'Cadeira extensora', grupo: 'pernas', equipamento: 'máquina', nivel: 1, dicas: ['joelho alinhado ao eixo da máquina', 'estende sem tirar o quadril do banco', 'desce devagar'] }),
  EX({ id: 'agachamento-bulgaro', nome: 'Agachamento búlgaro', grupo: 'pernas', equipamento: 'halteres', nivel: 2, dicas: ['pé de trás apoiado num banco', 'desce reto, joelho da frente alinhado ao pé', 'comece sem peso até achar o equilíbrio'] }),
  EX({ id: 'agachamento-peso-corpo', nome: 'Agachamento livre (sem peso)', grupo: 'pernas', equipamento: 'peso do corpo', nivel: 1, casa: true, dicas: ['pés na largura dos ombros, braços à frente', 'quadril vai para trás, como quem senta', 'joelhos na direção dos pés'] }),
  EX({ id: 'afundo', nome: 'Afundo (avanço)', grupo: 'pernas', equipamento: 'peso do corpo', nivel: 1, casa: true, dicas: ['passo grande à frente', 'desce até o joelho de trás quase tocar o chão', 'joelho da frente alinhado ao pé'] }),
  EX({ id: 'mesa-flexora', nome: 'Mesa flexora', grupo: 'posterior', equipamento: 'máquina', nivel: 1, dicas: ['joelho alinhado ao eixo da máquina', 'dobra até onde dá sem tirar o quadril do banco', 'volta devagar'] }),
  EX({ id: 'stiff', nome: 'Stiff com halteres', grupo: 'posterior', equipamento: 'halteres', nivel: 2, dicas: ['coluna neutra o tempo todo', 'o quadril vai para trás, joelhos levemente dobrados', 'desce até sentir alongar atrás da coxa'] }),
  // ---- glúteos e panturrilha
  EX({ id: 'elevacao-pelvica', nome: 'Elevação pélvica com barra', grupo: 'gluteos', equipamento: 'barra', nivel: 2, dicas: ['costas apoiadas no banco, pés firmes', 'sobe o quadril apertando os glúteos, queixo baixo', 'use uma almofada na barra'] }),
  EX({ id: 'ponte-gluteo', nome: 'Ponte de glúteo', grupo: 'gluteos', equipamento: 'peso do corpo', nivel: 1, casa: true, dicas: ['deitado, joelhos dobrados, pés no chão', 'sobe o quadril apertando os glúteos', 'segura 1 segundo no alto'] }),
  EX({ id: 'panturrilha-em-pe', nome: 'Panturrilha em pé', grupo: 'panturrilha', equipamento: 'máquina', nivel: 1, dicas: ['sobe na ponta dos pés o mais alto que der', 'desce devagar, alongando', 'sem quicar'] }),
  // ---- abdômen e core
  EX({ id: 'prancha', nome: 'Prancha', grupo: 'abdomen', equipamento: 'peso do corpo', nivel: 1, casa: true, tipo: 'tempo', tempo: 40, dicas: ['corpo reto dos ombros aos pés', 'abdômen e glúteos contraídos', 'o quadril não cai nem sobe'] }),
  EX({ id: 'prancha-lateral', nome: 'Prancha lateral', grupo: 'abdomen', equipamento: 'peso do corpo', nivel: 1, casa: true, tipo: 'tempo', tempo: 30, dicas: ['cotovelo embaixo do ombro', 'corpo reto, quadril alto', 'uma série de cada lado'] }),
  EX({ id: 'abdominal', nome: 'Abdominal (crunch)', grupo: 'abdomen', equipamento: 'peso do corpo', nivel: 1, casa: true, dicas: ['tira só as escápulas do chão', 'mãos no peito ou ao lado da cabeça, sem puxar o pescoço', 'solta o ar ao subir'] }),
  EX({ id: 'perdigueiro', nome: 'Perdigueiro', grupo: 'abdomen', equipamento: 'peso do corpo', nivel: 1, casa: true, dicas: ['de quatro apoios, estende um braço e a perna oposta', 'coluna neutra, sem girar o quadril', 'alterna os lados'] }),
  // ---- cardio e condicionamento
  EX({ id: 'polichinelo', nome: 'Polichinelo', grupo: 'cardio', equipamento: 'peso do corpo', nivel: 1, casa: true, tipo: 'tempo', tempo: 45, dicas: ['ritmo constante', 'aterrissa com os joelhos levemente dobrados'] }),
  EX({ id: 'burpee', nome: 'Burpee', grupo: 'cardio', equipamento: 'peso do corpo', nivel: 2, casa: true, dicas: ['agacha, apoia as mãos, joga as pernas para trás e volta', 'sem deixar a lombar cair na prancha', 'mais fácil: sem o salto e sem a flexão'] }),
]);
const POR_ID = new Map(EXERCICIOS.map((e) => [e.id, e]));

const OBJETIVOS = Object.freeze({
  hipertrofia: { nome: 'Ganhar músculo (hipertrofia)', reps: '8-12', descanso: 90, series: [2, 3, 4] },
  forca: { nome: 'Ficar mais forte (força)', reps: '4-6', descanso: 150, series: [3, 4, 5], iniciante: { reps: '8-10', descanso: 120 } },
  resistencia: { nome: 'Resistência muscular', reps: '15-20', descanso: 45, series: [2, 3, 3] },
  emagrecer: { nome: 'Condicionamento (perder gordura)', reps: '12-15', descanso: 45, series: [2, 3, 3], cardioFinal: 15 },
});
const NIVEIS = Object.freeze({ iniciante: 'Iniciante (até uns 6 meses)', intermediario: 'Intermediário', avancado: 'Avançado' });
const NUM_NIVEL = { iniciante: 1, intermediario: 2, avancado: 3 };

// cada dia é uma lista de "vagas": em cada uma, o primeiro exercício que cabe no nível (e que ainda não entrou)
const DIVISOES = Object.freeze({
  'corpo-todo': {
    nome: 'Corpo todo', frequencia: '2 ou 3 vezes por semana, com um dia de descanso entre os treinos.',
    dias: { A: [['agachamento-livre', 'leg-press'], ['supino-reto-barra', 'supino-halteres'], ['remada-curvada', 'puxada-frontal'], ['desenvolvimento-halteres'], ['stiff', 'mesa-flexora'], ['elevacao-pelvica', 'ponte-gluteo'], ['rosca-alternada'], ['triceps-polia'], ['prancha']] },
  },
  ab: {
    nome: 'AB (superiores e inferiores)', frequencia: 'A e B alternados, 4 vezes por semana (A, B, descanso, A, B, descanso).',
    dias: {
      A: [['supino-reto-barra', 'supino-halteres'], ['barra-fixa', 'puxada-frontal'], ['supino-inclinado-halteres'], ['remada-curvada', 'remada-baixa'], ['desenvolvimento-halteres'], ['elevacao-lateral'], ['rosca-direta', 'rosca-alternada'], ['triceps-polia'], ['face-pull']],
      B: [['agachamento-livre', 'leg-press'], ['stiff', 'mesa-flexora'], ['agachamento-bulgaro', 'afundo'], ['elevacao-pelvica', 'ponte-gluteo'], ['cadeira-extensora'], ['mesa-flexora'], ['panturrilha-em-pe'], ['prancha'], ['abdominal']],
    },
  },
  abc: {
    nome: 'ABC (peito, costas, pernas)', frequencia: 'A, B e C em dias seguidos e um dia de descanso.',
    dias: {
      A: [['supino-reto-barra', 'supino-halteres'], ['supino-inclinado-halteres'], ['crucifixo-halteres', 'flexao'], ['desenvolvimento-halteres'], ['elevacao-lateral'], ['triceps-polia'], ['triceps-frances'], ['abdominal']],
      B: [['barra-fixa', 'puxada-frontal'], ['remada-curvada', 'remada-baixa'], ['remada-unilateral'], ['face-pull'], ['rosca-direta', 'rosca-alternada'], ['rosca-martelo'], ['prancha']],
      C: [['agachamento-livre', 'leg-press'], ['leg-press', 'agachamento-goblet'], ['stiff', 'mesa-flexora'], ['cadeira-extensora'], ['elevacao-pelvica', 'ponte-gluteo'], ['agachamento-bulgaro', 'afundo'], ['panturrilha-em-pe'], ['prancha-lateral']],
    },
  },
  casa: {
    nome: 'Em casa, sem equipamento', frequencia: '3 vezes por semana, em dias alternados.',
    dias: { A: [['agachamento-peso-corpo'], ['flexao'], ['afundo'], ['ponte-gluteo'], ['burpee', 'polichinelo'], ['prancha'], ['perdigueiro'], ['prancha-lateral'], ['abdominal']] },
  },
});

const AQUECIMENTO = { nome: 'Aquecimento: esteira, bicicleta ou elíptico leve', grupo: 'cardio', series: 1, tempo: 300, descanso: 60, texto: 'Ritmo em que dá para conversar. Depois, uma série leve do primeiro exercício.' };
const AQUECIMENTO_CASA = { nome: 'Aquecimento: marcha no lugar e mobilidade', grupo: 'cardio', series: 1, tempo: 300, descanso: 60, texto: 'Marcha no lugar, giros de ombro e de quadril, agachamentos leves.' };
const ALONGAMENTO = { nome: 'Volta à calma: alongamento leve', grupo: 'alongamento', series: 1, tempo: 300, descanso: 0, texto: 'Alongue os músculos que treinou, uns 20 a 30 segundos cada, sem dor.' };

// v0.92.0: só texto ou número viram texto (String() de um objeto vindo de fora quebrava com o erro interno do V8)
const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
const chave = (s) => comoTexto(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-');
function lerOpcao(valor, lista, rotulo, padrao) {
  if (valor === undefined || valor === null || valor === '') return padrao;
  const k = chave(valor).replace(/^a-?b-?c$/, 'abc').replace(/^a-?b$/, 'ab').replace(/^(corpo-inteiro|full-?body)$/, 'corpo-todo');
  if (!Object.prototype.hasOwnProperty.call(lista, k)) throw new Error(`${rotulo} desconhecido ("${comoTexto(valor).slice(0, 30)}"). Use: ${Object.keys(lista).join(', ')}.`);
  return k;
}

/** O texto de um exercício da biblioteca: as dicas e o cuidado. */
const textoDoExercicioDaBiblioteca = (e) => [...e.dicas.map((d) => `• ${d}`), ...(e.cuidado ? [`Cuidado: ${e.cuidado}`] : [])].join('\n');

/**
 * Monta o treino de academia de um dia.
 * @param {{ objetivo?, nivel?, divisao?, dia?, minutos? }} o
 */
function planejarAcademia(o = {}) {
  const objetivo = lerOpcao(o.objetivo, OBJETIVOS, 'objetivo', 'hipertrofia');
  const nivel = lerOpcao(o.nivel, NIVEIS, 'nível', 'iniciante');
  const divisao = lerOpcao(o.divisao, DIVISOES, 'divisão', nivel === 'iniciante' ? 'corpo-todo' : 'abc');
  const dias = DIVISOES[divisao].dias;
  const dia = (comoTexto(o.dia) || 'A').trim().toUpperCase();
  if (!dias[dia]) throw new Error(`a divisão "${divisao}" tem os dias ${Object.keys(dias).join(', ')}.`);
  const minutos = N.inteiro(o.minutos, 'os minutos', [20, 120], 60);
  const obj = OBJETIVOS[objetivo];
  const n = NUM_NIVEL[nivel];
  const reps = nivel === 'iniciante' && obj.iniciante ? obj.iniciante.reps : obj.reps;
  const descanso = nivel === 'iniciante' && obj.iniciante ? obj.iniciante.descanso : obj.descanso;
  const series = obj.series[n - 1];
  const casa = divisao === 'casa';
  // o tempo dos exercícios: o total menos o aquecimento, a volta à calma e o cardio do fim (num treino curto, os três
  // encurtam: 3 minutos de aquecimento e de alongamento, e o cardio do fim cabe no que sobra)
  const curto = minutos <= 30;
  const fixos = [{ ...(casa ? AQUECIMENTO_CASA : AQUECIMENTO), ...(curto ? { tempo: 180 } : {}) }];
  const fim = [];
  if (obj.cardioFinal) fim.push({ nome: 'Cardio no fim: esteira, bicicleta ou elíptico moderado', grupo: 'cardio', series: 1, tempo: (curto ? 5 : obj.cardioFinal) * 60, descanso: 60, texto: 'Ritmo em que dá para falar frases curtas, mas não cantar.' });
  fim.push({ ...ALONGAMENTO, ...(curto ? { tempo: 180 } : {}) });
  const tempoFixo = [...fixos, ...fim].reduce((a, e) => a + N.tempoDoExercicio(e) + e.descanso, 0);
  let livre = minutos * 60 - tempoFixo;
  const usados = new Set();
  const escolhidos = [];
  for (const vaga of dias[dia]) {
    const ex = vaga.map((id) => POR_ID.get(id)).find((e) => e && e.nivel <= n && !usados.has(e.id));
    if (!ex) continue;
    const item = {
      nome: ex.nome, grupo: ex.grupo, series: ex.tipo === 'tempo' ? Math.min(series, 3) : series,
      ...(ex.tipo === 'tempo' ? { tempo: ex.tempo } : { reps }), descanso, texto: textoDoExercicioDaBiblioteca(ex),
    };
    const custo = N.tempoDoExercicio(item) + item.descanso + 60; // + a troca de aparelho
    if (escolhidos.length >= 3 && custo > livre) break;
    livre -= custo;
    usados.add(ex.id);
    escolhidos.push(item);
  }
  // não coube no tempo (os 3 exercícios do mínimo, com muitas séries e descanso longo): tira séries, uma de cada vez,
  // do exercício com mais séries, até caber ou todos ficarem com 2
  const estimado = () => [...fixos, ...escolhidos, ...fim].reduce((a, e) => a + N.tempoDoExercicio(e) + e.descanso, 0);
  while (estimado() > minutos * 60 * 1.05) {
    const maior = escolhidos.filter((e) => e.series > 2).sort((a, b) => b.series - a.series)[0];
    if (!maior) break;
    maior.series--;
  }
  const lembretes = [`${DIVISOES[divisao].nome}: ${DIVISOES[divisao].frequencia}`];
  if (nivel === 'iniciante') lembretes.push('Primeiras semanas: carga leve para aprender o movimento; aumente aos poucos, sem pressa.');
  if (objetivo === 'forca' && nivel === 'iniciante') lembretes.push('Força pesada (4 a 6 repetições) depois de alguns meses de técnica: por enquanto, 8 a 10.');
  if (objetivo === 'emagrecer') lembretes.push('O que mais emagrece é a alimentação e a constância; o treino preserva os músculos e melhora o fôlego.');
  if (casa) lembretes.push('Em casa: espaço livre, chão que não escorrega e um tênis.');
  const previsto = Math.round(estimado() / 60);
  if (previsto < minutos * 0.6) lembretes.push(`Este treino leva uns ${previsto} minutos: para o seu nível e objetivo, é o bastante — mais tempo não é mais resultado.`);
  return N.validarSessao({
    tipo: 'academia', origem: 'treinador', objetivo: OBJETIVOS[objetivo].nome, nivel: NIVEIS[nivel], divisao: DIVISOES[divisao].nome, dia,
    titulo: `Treino ${dia} — ${DIVISOES[divisao].nome} · ${OBJETIVOS[objetivo].nome.replace(/ \(.*\)$/, '')}`,
    exercicios: [...fixos, ...escolhidos, ...fim], lembretes,
  });
}

/** O treino em Markdown, para o chat e para o terminal. */
function textoDaAcademia(s, { historico = {} } = {}) {
  const L = [`## ${s.titulo}`, `${s.exercicios.length} exercícios · uns ${N.formatarTempo(s.total)}${s.nivel ? ` · ${s.nivel}` : ''}`, ''];
  s.exercicios.forEach((e, i) => {
    L.push(`### ${i + 1}. ${e.nome} — ${N.textoDoExercicio(e)}`);
    if (e.texto) L.push(e.texto);
    const h = historico[e.nome];
    if (h && h.sugestao) L.push(`**Carga de hoje:** ${String(h.sugestao.kg).replace('.', ',')} kg — ${h.sugestao.motivo}.`);
    L.push('');
  });
  L.push('**Segurança:**', ...s.lembretes.map((x) => `- ${x}`));
  return L.join('\n');
}

/**
 * A carga de hoje pela "dupla progressão": com o peso da última vez, bateu o topo da faixa em todas as séries? Sobe
 * (2,5 kg em cima, 5 kg nas pernas). Ficou abaixo do começo da faixa? Mantém. Senão, mantém e busca mais repetições.
 * @param {{ reps?: {min,max}, tempo?, grupo, series }} ex
 * @param {{ series: {reps, kg}[] } | null} ultima
 */
function sugerirCarga(ex, ultima) {
  if (!ultima || !Array.isArray(ultima.series) || !ultima.series.length || ex.tempo || !ex.reps) return null;
  const comPeso = ultima.series.filter((s) => s.kg > 0);
  if (!comPeso.length) return null;
  const kg = Math.max(...comPeso.map((s) => s.kg));
  const doPeso = comPeso.filter((s) => s.kg === kg);
  const passo = ['pernas', 'gluteos', 'posterior'].includes(ex.grupo) ? 5 : 2.5;
  const fmt = (x) => String(x).replace('.', ',');
  if (doPeso.length >= Math.min(ex.series, ultima.series.length) && doPeso.every((s) => s.reps >= ex.reps.max)) {
    return { kg: kg + passo, motivo: `na última vez fez ${ex.reps.max} ou mais em todas as séries com ${fmt(kg)} kg: suba ${fmt(passo)} kg (ou o próximo peso que tiver)` };
  }
  if (doPeso.some((s) => s.reps < ex.reps.min)) return { kg, motivo: `na última vez ficou abaixo de ${ex.reps.min} repetições com ${fmt(kg)} kg: mantenha (ou tire um pouco, se a técnica caiu)` };
  return { kg, motivo: `mantenha ${fmt(kg)} kg e busque mais repetições` };
}

const opcoes = () => ({
  objetivos: Object.entries(OBJETIVOS).map(([id, o]) => ({ id, nome: o.nome })),
  niveis: Object.entries(NIVEIS).map(([id, nome]) => ({ id, nome })),
  divisoes: Object.entries(DIVISOES).map(([id, d]) => ({ id, nome: d.nome, dias: Object.keys(d.dias), frequencia: d.frequencia })),
});

module.exports = { EXERCICIOS, POR_ID, OBJETIVOS, NIVEIS, DIVISOES, planejarAcademia, textoDaAcademia, sugerirCarga, opcoes, textoDoExercicioDaBiblioteca };
