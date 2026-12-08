'use strict';
// src/google/avisos.js (v0.72.0) — "Avisar antes" de um compromisso, na página "Meu dia": um lembrete de uma vez (a
// rotina "lembrete": só a notificação no horário, sem IA nem rede), criado pela própria pessoa na página.
//   - só as rotinas da categoria "meu-dia" passam por aqui: tirar um aviso nunca apaga outra rotina;
//   - um aviso por compromisso (o mesmo de novo não duplica; outro "quanto antes" troca), no máximo MAX_AVISOS;
//   - só para os próximos ATE_DIAS dias, e nunca para um horário que já passou (ou que falta menos de 1 minuto);
//   - o título vem do Google Agenda (pode ter sido escrito por outra pessoa, num convite): vai limpo e curto, só como o
//     texto da notificação (o lembrete o passa como argumento, nunca por um shell).
// Um aviso perdido (o serviço de rotinas desligado na hora) não toca atrasado: a rotina é de uma vez, com a política
// "skip" das rotinas (um "daqui a 15 min" uma hora depois só confundiria).
const { semControlesInvisiveis } = require('../ui/textoSeguro');

const CATEGORIA = 'meu-dia';
const ANTES_OK = Object.freeze([5, 10, 15, 30, 60, 120]);
const MAX_AVISOS = 50;
const ATE_DIAS = 31;
const PREFIXO = 'Meu dia: ';
// o compromisso fica na descrição da rotina: "aviso:<início em ISO>:<minutos antes>"
const DESCRICAO = /^aviso:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z):(\d{1,3})$/;
const ID_OK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_OK = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

// sem os controles C0 (o ESC, a quebra de linha) nem os invisíveis e de direção: uma linha, curta
// v0.92.0: só texto ou número viram texto (String() de um objeto que a página mandou quebrava com o erro interno do V8)
const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
const semC0 = (t) => Array.from(comoTexto(t), (c) => { const cp = c.codePointAt(0); return cp < 0x20 || cp === 0x7f ? ' ' : c; }).join('');
const umaLinha = (t, max) => semC0(semControlesInvisiveis(comoTexto(t))).replace(/\s+/g, ' ').trim().slice(0, max);
const p2 = (n) => String(n).padStart(2, '0');
const hora = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
/** "15 min", "1 hora", "2 horas" */
const rotuloAntes = (min) => (min < 60 ? `${min} min` : min === 60 ? '1 hora' : `${min / 60} horas`);
const erro = (texto, status) => Object.assign(new Error(texto), { status });

/**
 * @param {{ rotinas?: object, agora?: () => Date }} o `rotinas`: a loja de rotinas (src/routines.js; trocável nos testes)
 */
function criarAvisos({ rotinas = null, agora = () => new Date() } = {}) {
  const rot = () => rotinas || require('../routines').createRoutineStore();

  function deUmaRotina(r) {
    const m = r && r.category === CATEGORIA && r.trigger && r.trigger.type === 'once' ? DESCRICAO.exec(String(r.description || '')) : null;
    if (!m) return null;
    const nome = String(r.name || '');
    return { id: r.id, inicio: m[1], antes: Number(m[2]), quando: r.trigger.runAt, titulo: nome.startsWith(PREFIXO) ? nome.slice(PREFIXO.length) : nome, status: r.status };
  }

  /** Os avisos que ainda vão tocar (ativos e no futuro), do mais perto ao mais longe. */
  function listar() {
    const t = agora().getTime();
    return rot().list({ category: CATEGORIA }).map(deUmaRotina)
      .filter((a) => a && a.status === 'ativa' && new Date(a.quando).getTime() > t)
      .map((a) => ({ id: a.id, inicio: a.inicio, antes: a.antes, quando: a.quando, titulo: a.titulo }))
      .sort((a, b) => a.quando.localeCompare(b.quando));
  }

  /** Tira um aviso (só da categoria "meu-dia"). */
  function tirar(id) {
    const r = typeof id === 'string' && ID_OK.test(id) ? rot().get(id) : null;
    if (!r || r.category !== CATEGORIA) throw erro('esse aviso não existe (já tocou ou foi tirado)', 404);
    if (r.status === 'ativa' || r.status === 'em_execucao') { try { rot().pause(id); } catch { /* terminou agora */ } }
    rot().remove(id);
    return true;
  }

  /**
   * Marca o aviso de um compromisso. @returns {{ aviso, ja, trocou }} `ja`: já estava marcado igual (nada mudou).
   */
  function criar({ titulo, inicio, local, antes } = {}) {
    const nome = umaLinha(titulo, 80);
    if (!nome) throw erro('o compromisso precisa de um título', 400);
    // só a data ISO que a própria página recebeu do servidor (o Date do JavaScript aceita textos soltos e inventa uma data)
    const ini = typeof inicio === 'string' && ISO_OK.test(inicio) ? new Date(inicio) : new Date(NaN);
    if (Number.isNaN(ini.getTime())) throw erro('a hora do compromisso não veio certa', 400);
    const min = Number(antes);
    if (!ANTES_OK.includes(min)) throw erro(`escolha quanto tempo antes: ${ANTES_OK.join(', ')} minutos`, 400);
    const agoraMesmo = agora();
    if (ini.getTime() > agoraMesmo.getTime() + ATE_DIAS * 86400000) throw erro(`dá para avisar só dos compromissos dos próximos ${ATE_DIAS} dias`, 400);
    const quando = new Date(ini.getTime() - min * 60000);
    if (quando.getTime() <= agoraMesmo.getTime() + 60000) {
      throw erro(ini.getTime() <= agoraMesmo.getTime() ? 'esse compromisso já começou' : `falta menos de ${rotuloAntes(min)} para o compromisso: escolha avisar mais perto da hora`, 400);
    }
    const lugar = umaLinha(local, 100);
    const inicioIso = ini.toISOString();
    const atuais = listar();
    const mesmo = atuais.find((a) => a.inicio === inicioIso && a.titulo === nome);
    if (mesmo && mesmo.antes === min) return { aviso: mesmo, ja: true, trocou: false };
    if (!mesmo && atuais.length >= MAX_AVISOS) throw erro(`já há ${MAX_AVISOS} avisos marcados: tire algum antes`, 409);
    const r = rot().create({
      name: `${PREFIXO}${nome}`,
      description: `aviso:${inicioIso}:${min}`,
      trigger: { type: 'once', runAt: quando.toISOString() },
      action: { type: 'lembrete', titulo: `Daqui a ${rotuloAntes(min)}`, texto: `${nome} às ${hora(ini)}${lugar ? ` (${lugar})` : ''}` },
      category: CATEGORIA,
    }, agoraMesmo);
    try {
      rot().activate(r.id, agoraMesmo);
    } catch (e) {
      try { rot().remove(r.id); } catch { /* nada a desfazer */ }
      throw e;
    }
    // o novo já está valendo: só agora sai o de antes (se algo falhar no meio, fica um aviso, nunca nenhum)
    if (mesmo) { try { tirar(mesmo.id); } catch { /* já tinha tocado */ } }
    const novo = deUmaRotina(rot().get(r.id));
    return { aviso: { id: novo.id, inicio: novo.inicio, antes: novo.antes, quando: novo.quando, titulo: novo.titulo }, ja: false, trocou: Boolean(mesmo) };
  }

  return { listar, criar, tirar };
}

module.exports = { CATEGORIA, ANTES_OK, MAX_AVISOS, ATE_DIAS, PREFIXO, rotuloAntes, criarAvisos };
