// src/treinoCommands.js (v0.66.0) — "gemini-code treino ..." (src/treino): o registro dos treinos feitos e a carga do
// grupo, sem IA. Sem subcomando, o bin abre a página do modo treino no navegador (src/siteComando.js).
'use strict';

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Modo treino — o treino no campo (cronômetro, apito, voz, tela acesa) e a carga do time:',
  '  gemini-code treino                       abre a página no navegador: academia, futebol ou do seu jeito; comece e anote a PSE',
  '  gemini-code treino academia [--objetivo hipertrofia|forca|resistencia|emagrecer] [--nivel iniciante|intermediario|avancado]',
  '                              [--divisao corpo-todo|ab|abc|casa] [--dia A|B|C] [--minutos 60]   o treino de academia do dia',
  '  gemini-code treino progresso                as cargas de cada exercício da academia (a última vez e a melhor série)',
  '  gemini-code treino registrar --minutos 90 --pse 7 [--data ontem] [--grupo Sub-15] [--titulo "..."] [--nota "..."]',
  '  gemini-code treino carga [--grupo Sub-15]   a carga (últimos 7 dias, média de 4 semanas, ACWR, monotonia) e os últimos treinos',
  '  gemini-code treino lista [--grupo Sub-15]   os treinos anotados (com o ID)',
  '  gemini-code treino apagar ID                tira um treino do registro (pergunta antes)',
  '  PSE: 0 repouso · 1 muito, muito fácil · 2 fácil · 3 moderado · 4 um pouco difícil · 5 difícil · 7 muito difícil · 10 máximo',
];

const COM_VALOR = new Set(['minutos', 'pse', 'data', 'grupo', 'titulo', 'nota', 'objetivo', 'nivel', 'divisao', 'dia']);

/** Flags estritas: opção desconhecida é erro (não vira argumento sem querer). */
function lerFlags(itens) {
  const flags = { _: [] };
  for (let i = 0; i < itens.length; i++) {
    const it = String(itens[i]);
    if (!it.startsWith('--')) { flags._.push(it); continue; }
    const nome = it.slice(2);
    if (!COM_VALOR.has(nome)) throw new Error(`opção desconhecida: ${it}`);
    if (i + 1 >= itens.length) throw new Error(`falta o valor de ${it}`);
    flags[nome] = String(itens[++i]);
  }
  return flags;
}

const linhasDe = (texto) => String(texto).split('\n').map((t) => L('texto', t));
const dataBr = (iso) => iso.split('-').reverse().join('/');

/**
 * @param {string[]} args depois de "treino"
 * @param {{ registro?, ask? }} deps
 */
async function executar(args, deps = {}) {
  const [sub, ...resto] = args;
  const ok = (...linhas) => ({ linhas, codigo: 0 });
  const falha = (texto) => ({ linhas: [L('erro', texto)], codigo: 1 });
  if (!sub || ['ajuda', 'help', '--help'].includes(sub)) return ok(...AJUDA.map((t) => L('texto', t)));
  const T = require('./treino');
  const { paraTerminal, paraExibir } = require('./ui/textoSeguro');
  try {
    const f = lerFlags(resto);
    const reg = deps.registro || T.criarRegistro();
    switch (sub) {
      case 'registrar':
      case 'anotar': {
        if (f._.length) return falha(`não entendi "${paraTerminal(f._.join(' '))}": use --minutos e --pse (veja: gemini-code treino ajuda).`);
        const r = reg.adicionar({ minutos: f.minutos, pse: f.pse, data: f.data, grupo: f.grupo, titulo: f.titulo, nota: f.nota });
        const e = r.entrada;
        const c = reg.carga({ grupo: e.grupo });
        const linhas = [L('ok', `Anotado: ${dataBr(e.data)}, ${e.minutos} min, PSE ${String(e.pse).replace('.', ',')} = ${Math.round(e.pse * e.minutos)} UA (grupo "${paraTerminal(e.grupo)}").`)];
        if (r.aviso) linhas.push(L('aviso', paraTerminal(r.aviso)));
        if (c.carga) linhas.push(L('dim', `Últimos 7 dias: ${c.carga.aguda} UA · ACWR ${c.carga.acwr === null ? '—' : String(c.carga.acwr).replace('.', ',')}${c.carga.comBase === false ? ' (ainda sem base: menos de 3 semanas de registros)' : ''}. Veja tudo: gemini-code treino carga`));
        return ok(...linhas);
      }
      case 'academia': {
        if (f._.length) return falha(`não entendi "${paraTerminal(f._.join(' '))}" (veja: gemini-code treino ajuda).`);
        const A = require('./academia');
        const sessao = A.planejarAcademia({ objetivo: f.objetivo, nivel: f.nivel, divisao: f.divisao, dia: f.dia, minutos: f.minutos });
        const h = reg.historico(sessao.exercicios.map((e) => e.nome));
        const historico = {};
        for (const e of sessao.exercicios) if (h[e.nome]) historico[e.nome] = { ...h[e.nome], sugestao: A.sugerirCarga(e, h[e.nome].ultima) };
        return ok(...linhasDe(paraTerminal(A.textoDaAcademia(sessao, { historico }))), L('dim', 'Para fazer série por série, com o descanso cronometrado: gemini-code treino (aba Academia).'));
      }
      case 'progresso': {
        const h = reg.historico();
        const nomes = Object.keys(h);
        if (!nomes.length) return ok(L('dim', 'Nenhuma série de academia anotada ainda: no modo treino, cada "Fiz a série" anota as repetições e a carga.'));
        const fmt = (x) => String(x).replace('.', ',');
        return ok(...nomes.map((n) => {
          const x = h[n];
          return L('texto', paraTerminal(`${n}: ${dataBr(x.ultima.data)} ${x.ultima.series.map((s) => `${fmt(s.kg)}kg×${s.reps}`).join(' ')}${x.melhor ? ` · melhor ${fmt(x.melhor.kg)}kg×${x.melhor.reps} (1RM est. ${fmt(x.melhor.rm)} kg)` : ''}`));
        }));
      }
      case 'carga': {
        if (f._.length) return falha(`não entendi "${paraTerminal(f._.join(' '))}" (veja: gemini-code treino ajuda).`);
        return ok(...linhasDe(paraTerminal(T.textoDoRegistro(reg.carga({ grupo: f.grupo })))));
      }
      case 'lista':
      case 'listar': {
        const lista = reg.listar({ grupo: f.grupo, limite: 100 });
        if (!lista.length) return ok(L('dim', 'Nenhum treino anotado ainda. No fim de cada treino, a página do modo treino pergunta a PSE (ou: gemini-code treino registrar --minutos 90 --pse 7).'));
        return ok(...lista.map((s) => L('texto', paraTerminal(`${dataBr(s.data)}  ${s.grupo}  ${s.minutos} min  PSE ${String(s.pse).replace('.', ',')}  ${Math.round(s.pse * s.minutos)} UA${s.titulo ? `  ${s.titulo}` : ''}  [${s.id}]`))));
      }
      case 'apagar': {
        const id = f._[0];
        if (!id || f._.length > 1) return falha('uso: gemini-code treino apagar ID (o ID aparece em: gemini-code treino lista)');
        if (!T.ID_OK.test(id)) return falha('ID de treino inválido (veja em: gemini-code treino lista)');
        const alvo = reg.listar({ limite: T.MAX_REGISTROS }).find((s) => s.id === id);
        if (!alvo) return falha('esse treino não está no registro.');
        const ask = deps.ask || ((q) => require('./ui/prompt').ask(q));
        const r = String(await ask(`${paraExibir(`Apagar do registro o treino de ${dataBr(alvo.data)} (${alvo.grupo}, ${alvo.minutos} min, PSE ${alvo.pse})${alvo.titulo ? ` "${alvo.titulo}"` : ''}?`)} (s/N) `) || '').trim().toLowerCase();
        if (!['s', 'sim', 'y', 'yes'].includes(r)) return ok(L('dim', 'Nada foi apagado.'));
        reg.apagar(id);
        return ok(L('ok', 'Apagado do registro.'));
      }
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${paraTerminal(sub)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(`Erro: ${paraTerminal(e.message)}`);
  }
}

module.exports = { executar, AJUDA };
