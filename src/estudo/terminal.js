// src/estudo/terminal.js (v0.87.0) — o "/estudo" do chat do terminal, o mesmo modo de estudo do site: a IA vira um
// tutor que explica passo a passo no nível da pessoa, pergunta para conferir e não entrega a resposta de cara.
// O nível vem de uma lista fixa (estudo-nucleo.js NIVEIS, com apelidos de como a pessoa fala) e a matéria é limpa
// (uma linha, sem controles, curta); a instrução é a mesma do site (instrucaoDoTutor). Vale só neste chat: nada é
// gravado. Com o modo plano, as duas instruções vão juntas (o plano continua limitando as ferramentas).
'use strict';

const N = require('../site/publico/estudo-nucleo');

// como a pessoa escreve o nível (sem acento, em minúsculas): o primeiro termo depois de /estudo
const APELIDOS = Object.freeze({
  'anos-iniciais': 'anos-iniciais', iniciais: 'anos-iniciais', fundamental1: 'anos-iniciais', 'fundamental-1': 'anos-iniciais',
  crianca: 'anos-iniciais', infantil: 'anos-iniciais',
  'anos-finais': 'anos-finais', finais: 'anos-finais', fundamental2: 'anos-finais', 'fundamental-2': 'anos-finais',
  // v0.104.0: o Fundamental 2 ano a ano (6ano, 6o, 6, sexto...)
  ...Object.fromEntries([[6, 'sexto'], [7, 'setimo'], [8, 'oitavo'], [9, 'nono']].flatMap(([a, nome]) =>
    [`${a}ano`, `${a}o`, `${a}`, `${a}-ano`, nome].map((k) => [k, `${a}ano`]))),
  medio: 'medio', 'ensino-medio': 'medio', enem: 'medio', vestibular: 'medio',
  superior: 'superior', faculdade: 'superior', universidade: 'superior', tecnico: 'superior',
  concurso: 'concurso', concursos: 'concurso', certificacao: 'concurso',
  livre: 'livre', adulto: 'livre',
});
const DESLIGAR = /^(off|sair|desligar|parar)$/i;
const LIGAR = /^(on|ligar)$/i;
const LISTAR = /^(niveis|níveis|nivel|nível|ajuda|help|\?)$/i;

const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[º°]/g, 'o').toLowerCase();

/** O nível de um termo ("médio", "ENEM", "faculdade"...) ou null. */
function acharNivel(termo) {
  const k = semAcento(termo);
  return Object.prototype.hasOwnProperty.call(APELIDOS, k) ? APELIDOS[k] : null;
}

/** "Ensino médio, ENEM e vestibular · Física" (para o aviso e o rótulo do prompt). */
function descrever(estudo) {
  if (!estudo) return '';
  return `${N.NIVEIS[N.nivelValido(estudo.nivel)].rotulo}${estudo.materia ? ` · ${estudo.materia}` : ''}`;
}

function textoDosNiveis() {
  const linhas = Object.entries(N.NIVEIS).map(([k, n]) => `  ${k.padEnd(14)} ${n.rotulo}`);
  return ['Níveis do modo de estudo (/estudo NÍVEL [matéria]):', ...linhas,
    'Também valem: enem, vestibular, faculdade, tecnico, fundamental1, fundamental2, 6ano a 9ano (ou sexto a nono). Ex.: /estudo 7ano matemática'].join('\n');
}

/**
 * Interpreta "/estudo ...". Devolve null quando a linha não é o comando; senão { estudo, aviso }, com `estudo` o novo
 * estado do chat ({ nivel, materia } ligado, null desligado) e `aviso` o texto para mostrar.
 *   /estudo                 liga (com o último nível e matéria deste chat) ou, ligado, desliga
 *   /estudo on | off        liga | desliga
 *   /estudo NÍVEL [matéria] liga nesse nível (e nessa matéria)
 *   /estudo matéria         liga com essa matéria, no nível de antes
 *   /estudo niveis          lista os níveis (não muda nada)
 */
function interpretar(cmd, { atual = null, ultimo = null } = {}) {
  const m = /^\/estudo(?:\s+([\s\S]*))?$/i.exec(String(cmd || '').trim());
  if (!m) return null;
  const arg = N.linha(m[1] || '', 200);
  const base = atual || ultimo || { nivel: N.NIVEL_PADRAO, materia: '' };
  const ligar = (nivel, materia) => {
    const estudo = { nivel: N.nivelValido(nivel), materia: N.linha(materia, N.LIMITES.materia) };
    return {
      estudo,
      aviso: `Modo de estudo LIGADO (${descrever(estudo)}): a IA explica passo a passo, pergunta para ver se você entendeu e não entrega a resposta de cara. `
        + 'Ela também faz cartões de revisão, quizzes e um plano até a prova. /estudo off desliga; /estudo niveis mostra os níveis.',
    };
  };
  if (LISTAR.test(arg)) return { estudo: atual, aviso: textoDosNiveis() };
  if (DESLIGAR.test(arg)) return { estudo: null, aviso: atual ? 'Modo de estudo desligado: as respostas voltam ao normal.' : 'O modo de estudo já estava desligado.' };
  if (!arg) return atual ? { estudo: null, aviso: 'Modo de estudo desligado: as respostas voltam ao normal.' } : ligar(base.nivel, base.materia);
  if (LIGAR.test(arg)) return ligar(base.nivel, base.materia);
  const [primeiro, ...resto] = arg.split(' ');
  const nivel = acharNivel(primeiro);
  if (nivel) return ligar(nivel, resto.join(' ') || (atual || ultimo || {}).materia || '');
  return ligar(base.nivel, arg);
}

/** As opções do turno: a instrução do tutor somada à do modo plano (que continua limitando as ferramentas). */
function opcoes(restricao, estudo) {
  const r = restricao || {};
  if (!estudo) return r;
  const instrucao = N.instrucaoDoTutor({ nivel: estudo.nivel, materia: estudo.materia });
  return { ...r, extraSystemInstruction: r.extraSystemInstruction ? `${r.extraSystemInstruction}\n\n${instrucao}` : instrucao };
}

module.exports = { interpretar, opcoes, descrever, acharNivel, textoDosNiveis, APELIDOS };
