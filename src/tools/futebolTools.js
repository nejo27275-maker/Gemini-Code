// src/tools/futebolTools.js (v0.52.0) — a ferramenta "futebol" do treinador (src/futebol.js). Sob demanda: entra no
// aliado "treinador" (preset "futebol") ou com ferramentasExtras. Nada aqui gasta cota nem mexe em aparelho; a
// prancheta cria arquivos novos (nunca sobrescreve) na pasta do projeto e avisa o modo site (src/midiaGerada.js).
// v0.66.0: o modo treino (src/treino):
//  - "treino" também aparece na página do modo treino, quando a pessoa conversa por ela (src/treino/eventos.js): a
//    página oferece "Usar este treino" (a ferramenta nunca troca um treino em andamento);
//  - "carga" sem "sessoes" lê o registro dos treinos feitos (TREINOS_DIR, que as ferramentas de arquivo não leem);
//  - "registrar" anota um treino feito no registro: pergunta antes (uma regra "permitir" — "futebol(registrar*)" —
//    dispensa); numa rotina ou para um convidado do cowork, recusa sempre.
'use strict';

const path = require('path');

let deps = {
  futebol: () => require('../futebol'),
  treino: () => require('../treino'),
  registro: () => require('../treino').criarRegistro(),
  eventos: () => require('../treino/eventos'),
  ask: (q) => require('../ui/prompt').ask(q),
  suspensas: () => require('../ui/prompt').perguntasSuspensas(),
  papel: () => { try { return require('../security').getSessionRole(); } catch { return null; } },
  loadConfig: () => require('../config').loadConfig(),
};

const ACOES = ['treino', 'semana', 'carga', 'registrar', 'prancheta', 'exercicios'];

const declarations = [
  {
    name: 'futebol',
    description:
      'Treinador de futebol: "treino" monta a sessão (tema, categoria, nº de jogadores e goleiros, minutos) com exercícios de ' +
      'verdade, organização, regras, pontos de correção e progressão (com a página do modo treino aberta, o treino aparece lá ' +
      'para a pessoa usar no campo, com cronômetro e apito); "semana" faz o microciclo até o jogo (periodização tática: ' +
      'MD-4 tensão, MD-3 duração, MD-2 velocidade, MD-1 ativação, recuperação depois do jogo); "carga" calcula a carga ' +
      '(PSE x minutos), o ACWR e a monotonia — das "sessoes" informadas ou, sem elas, do registro dos treinos feitos (o ' +
      'modo treino anota no fim de cada treino; "grupo" escolhe o time); "registrar" anota no registro um treino que a ' +
      'pessoa contou (minutos, PSE, data, grupo) — ela confirma antes; "prancheta" desenha a formação (ex.: 4-3-3) com os ' +
      'nomes e setas das jogadas (PNG e SVG); "exercicios" lista a biblioteca por tema. Ajuste o resultado ao contexto da pessoa.',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES },
        tema: { type: 'string', description: 'treino/exercicios: posse, saida, pressao, pressao-alta, transicao, defesa, finalizacao, cruzamento, bola-parada, tecnica, velocidade, goleiro' },
        categoria: { type: 'string', description: 'sub-7, sub-9, sub-11, sub-13, sub-15, sub-17, sub-20, adulto, veterano (ou a idade)' },
        jogadores: { type: 'integer', description: 'treino: quantos jogadores (2 a 40)' },
        goleiros: { type: 'integer', description: 'treino: quantos goleiros' },
        duracao: { type: 'integer', description: 'treino: minutos (20 a 150)' },
        jogo: { type: 'string', description: 'semana: o dia do jogo (segunda...domingo); semana com 2 jogos: "quarta,domingo"' },
        dias: { type: 'array', items: { type: 'string' }, description: 'semana: os dias de treino' },
        sessoes: {
          type: 'array',
          description: 'carga: as sessões (sem elas, a carga vem do registro dos treinos feitos)',
          items: { type: 'object', properties: { data: { type: 'string', description: '2026-11-04 ou 04/11/2026 (ou "ontem")' }, pse: { type: 'number', description: 'percepção de esforço 0 a 10' }, minutos: { type: 'number' } }, required: ['pse', 'minutos'] },
        },
        hoje: { type: 'string', description: 'carga: o dia de referência, ex. 2026-11-04 (padrão: hoje)' },
        grupo: { type: 'string', description: 'carga/registrar: o time ou a turma no registro (ex.: "Sub-15"); sem ele, o último que treinou' },
        minutos: { type: 'integer', description: 'registrar: quanto durou o treino (1 a 300)' },
        pse: { type: 'number', description: 'registrar: a percepção de esforço da sessão, 0 a 10 (a pessoa diz; nunca invente)' },
        data: { type: 'string', description: 'registrar: o dia do treino, ex. 2026-11-04, 04/11 ou "ontem" (padrão: hoje)' },
        nota: { type: 'string', description: 'registrar: observação curta' },
        formacao: { type: 'string', description: 'prancheta: ex. 4-3-3, 4-2-3-1, 3-5-2, society 2-3-1, futsal 2-2' },
        nomes: { type: 'array', items: { type: 'string' }, description: 'prancheta: nomes na ordem (goleiro, depois de trás para a frente, da esquerda para a direita)' },
        titulo: { type: 'string', description: 'prancheta: título; registrar: o nome do treino' },
        setas: {
          type: 'array',
          description: 'prancheta: movimentos (de: número do jogador, 1 = goleiro; ate: [x, y] de 0 a 100, com o ataque para cima)',
          items: { type: 'object', properties: { de: { type: 'integer' }, ate: { type: 'array', items: { type: 'number' } } }, required: ['de', 'ate'] },
        },
        saida: { type: 'string', description: 'prancheta: arquivo novo (.png)' },
      },
      required: ['acao'],
    },
  },
];

const sim = (r) => ['s', 'sim', 'y', 'yes'].includes(String(r || '').trim().toLowerCase());
const dataBr = (iso) => iso.split('-').reverse().join('/');

async function registrar(a) {
  if (deps.suspensas()) return 'Erro: numa rotina (ninguém olhando) o agente não anota treinos no registro.';
  if (deps.papel() === 'guest') return 'Bloqueado: a sessão de convidado não mexe no registro de treinos do dono.';
  const N = require('../site/publico/treino-nucleo');
  const { paraExibir } = require('../ui/textoSeguro');
  // tudo conferido antes de perguntar: a pergunta mostra exatamente o que vai ser anotado
  let minutos;
  let pse;
  try {
    minutos = N.inteiro(a.minutos, 'os minutos do treino', [1, 300]);
    pse = N.lerPse(a.pse);
  } catch (e) { return `Erro: ${e.message}.`; }
  const grupo = N.linha(a.grupo, N.LIMITES.rotulo) || deps.treino().GRUPO_PADRAO;
  const titulo = N.linha(a.titulo, N.LIMITES.titulo);
  const quando = typeof a.data === 'string' && a.data.trim() ? N.linha(a.data, 40) : 'hoje';
  const descricao = `${quando}: ${minutos} min, PSE ${String(pse).replace('.', ',')} (${N.rotuloPse(pse)}) = ${Math.round(pse * minutos)} UA, grupo "${grupo}"${titulo ? `, "${titulo}"` : ''}`;
  let cfg = {};
  try { cfg = deps.loadConfig() || {}; } catch { /* sem config: pergunta */ }
  if (!require('../permissions').permitido('futebol', a, cfg)) {
    const r = await deps.ask(`\n[gemini-code/futebol] ${paraExibir(`O assistente quer anotar no registro de treinos — ${descricao}. Anotar?`)} (s/N) `);
    if (!sim(r)) return 'A pessoa não quis anotar este treino no registro.';
  }
  const reg = deps.registro();
  let r;
  try { r = reg.adicionar({ data: a.data, grupo, titulo, minutos, pse, nota: a.nota }); } catch (e) { return `Erro: ${e.message}.`; }
  const c = reg.carga({ grupo: r.entrada.grupo });
  const L = [`Anotado no registro: ${dataBr(r.entrada.data)}, ${r.entrada.minutos} min, PSE ${String(r.entrada.pse).replace('.', ',')} = ${Math.round(r.entrada.pse * r.entrada.minutos)} UA (grupo "${r.entrada.grupo}") [${r.entrada.id}].`];
  if (r.aviso) L.push(`Aviso: ${r.aviso}.`);
  if (c.carga) L.push(`Carga do grupo: últimos 7 dias ${c.carga.aguda} UA; ACWR ${c.carga.acwr === null ? '—' : String(c.carga.acwr).replace('.', ',')}${c.carga.comBase === false ? ' (ainda sem base: menos de 3 semanas de registros)' : ''}.`);
  return L.join('\n');
}

async function execute(name, args = {}) {
  if (name !== 'futebol') throw new Error(`Ferramenta desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const f = deps.futebol();
  const acao = String(a.acao || '');
  try {
    if (acao === 'treino') {
      const plano = f.planejarTreino(a);
      const texto = f.textoDoTreino(plano);
      // v0.66.0: a página do modo treino aberta (a pessoa conversa por ela) recebe o treino pronto para o campo
      let naPagina = false;
      try { naPagina = deps.eventos().mostrar({ sessao: deps.treino().sessaoDoTreino(plano) }); } catch { /* sem página: só o texto */ }
      return naPagina ? `${texto}\n\n(O treino apareceu na página do modo treino: a pessoa toca em "Usar este treino" para levar ao campo, com cronômetro e apito.)` : texto;
    }
    if (acao === 'semana') return f.textoDaSemana(f.planejarSemana(a));
    if (acao === 'carga') {
      if (Array.isArray(a.sessoes) && a.sessoes.length) return f.textoDaCarga(f.calcularCarga(a.sessoes, { hoje: a.hoje }));
      if (deps.papel() === 'guest') return 'Bloqueado: o registro de treinos é do dono (sessão de convidado). Informe as sessões em "sessoes" para calcular.';
      return deps.treino().textoDoRegistro(deps.registro().carga({ grupo: a.grupo }));
    }
    if (acao === 'registrar') return await registrar(a);
    if (acao === 'exercicios') {
      const tema = a.tema ? f.lerTema(a.tema) : null;
      const lista = f.BIBLIOTECA.filter((e) => !tema || e.temas.includes(tema) || e.temas.includes('*'));
      return lista.map((e) => `- **${e.nome}** (${e.fase}, a partir de ${e.idade} anos, ${e.grupo} por grupo): ${e.descricao}`).join('\n');
    }
    if (acao === 'prancheta') {
      if (a.saida !== undefined && (typeof a.saida !== 'string' || !a.saida.trim())) return 'Erro: "saida" precisa ser o caminho de um arquivo novo.';
      const { confirmarForaDaArea, foraDoProjetoParaConvidado } = require('./protectedPaths');
      if (a.saida) {
        const fora = foraDoProjetoParaConvidado(a.saida);
        if (fora) return fora;
        const recusa = await confirmarForaDaArea([path.resolve(a.saida)]);
        if (recusa) return recusa;
      }
      const r = await f.desenharPrancheta(a, { saida: a.saida });
      const rel = (x) => require('../caminhos').paraMostrar(x);
      if (r.png) require('../midiaGerada').registrar(r.png);
      // v0.53.3: o PNG falhou, mas o SVG está salvo; o motivo vai para o modelo explicar (ex.: "pkg upgrade")
      if (r.erroPng) return `Prancheta salva: ${rel(r.svg)} (SVG). O PNG não saiu: ${r.erroPng}`;
      return r.png
        ? `Prancheta salva: ${rel(r.png)} (e ${rel(r.svg)}, para editar ou imprimir)`
        : `Prancheta salva: ${rel(r.svg)} (SVG; para o PNG, instale o ImageMagick — Termux: pkg install imagemagick)`;
    }
    return `Erro: futebol precisa de "acao": ${ACOES.join(', ')}.`;
  } catch (e) {
    return `Erro: ${e.message}`;
  }
}

function _testar(novas = {}) { deps = { ...deps, ...novas }; }

module.exports = { declarations, execute, _testar, ACOES };
