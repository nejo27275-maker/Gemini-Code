// src/automacoes/motor.js (v0.63.0) — roda uma automação: confere tudo de novo (o arquivo pode ter sido mexido à
// mão), começa no nó de início e segue as ligações (na condição, "sim" ou "não") até acabar. Roda sempre como uma
// rotina: ninguém responde perguntas (suspenderPerguntas: as confirmações viram "não"), no máximo MAX_PASSOS nós, e
// um nó que falha para a automação (sem tentar de novo: um agente gastaria cota e refaria ações).
// O "Parar" do site e o Ctrl+C cortam pelo `signal` (e pelo src/emAndamento.js).
'use strict';

const { TIPOS, limpar } = require('./nos');
const { validarFluxo } = require('./fluxos');

const MAX_PASSOS = 100;
const MAX_TEXTO_HTTP = 64 * 1024;

/** O que um nó usa do mundo de fora. Trocável nos testes. */
function depsPadrao() {
  return {
    notificar: (titulo, texto) => require('../routineRunner').notificarSistema(titulo, texto),
    dormir: (ms, signal) => new Promise((resolve, reject) => {
      if (signal && signal.aborted) { reject(Object.assign(new Error('parado'), { parado: true })); return; }
      const t = setTimeout(resolve, ms);
      if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('parado'), { parado: true })); }, { once: true });
    }),
    http: httpPadrao,
    agente: (rotina) => require('../routineRunner').executeAgente(rotina),
    adb: (rotina) => require('../routineRunner').executeAdb(rotina),
    biblia: () => require('../biblia'),
    antivirus: () => require('../antivirus'),
    // v0.69.0: o Google da pessoa, só para o resumo do dia (sem IA; dos e-mails, só o número)
    google: () => {
      const conta = require('../google/conta').criarConta();
      const S = require('../google/servicos');
      return {
        conectado: () => conta.estado().conectado,
        resumoDoDia: (o) => S.resumoDoDia(S.criarApi(conta), { ...o, tem: (s) => conta.tem(s), agora: new Date() }),
      };
    },
    agora: () => new Date(),
  };
}

/**
 * Abre um endereço pelo src/redeSegura.js (o endereço é conferido na hora de conectar, inclusive um IP escrito na URL).
 * Endereços da rede de casa só com ROUTINE_ALLOW_PRIVATE_TARGETS=1, como nas rotinas; sem isso o nó falha. Não segue
 * redirecionamento (o status aparece). Erro de rede vira status 0 (a automação decide o que fazer com "fora do ar").
 */
async function httpPadrao(url, { metodo = 'GET', timeoutMs = 15000, signal } = {}) {
  const { fetchComDnsFixado } = require('../redeSegura');
  const ctrl = new AbortController();
  const relogio = setTimeout(() => ctrl.abort(), timeoutMs);
  const aoParar = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', aoParar, { once: true }); }
  const inicio = Date.now();
  try {
    const res = await fetchComDnsFixado(url, { method: metodo, signal: ctrl.signal, headers: { 'user-agent': 'gemini-code-automacao', accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.5' }, permitirPrivado: process.env.ROUTINE_ALLOW_PRIVATE_TARGETS === '1' });
    let texto = '';
    const tipo = String(res.headers.get('content-type') || '').slice(0, 200);
    if (metodo === 'GET' && res.body) {
      // texto, JSON e XML (também os "+json" das APIs, como application/vnd.api+json)
      if (/^(text\/|application\/([a-z0-9.-]+\+)?(json|xml|xhtml))/i.test(tipo)) {
        const leitor = res.body.getReader();
        const partes = [];
        let n = 0;
        for (;;) {
          const { value, done } = await leitor.read();
          if (done) break;
          partes.push(Buffer.from(value));
          n += value.length;
          if (n >= MAX_TEXTO_HTTP) { await leitor.cancel().catch(() => {}); break; }
        }
        texto = Buffer.concat(partes).subarray(0, MAX_TEXTO_HTTP).toString('utf8');
      } else await res.body.cancel().catch(() => {});
    }
    return { status: res.status, ok: res.status >= 200 && res.status < 300, ms: Date.now() - inicio, texto, tipo };
  } catch (e) {
    if (signal && signal.aborted) throw Object.assign(new Error('parado'), { parado: true });
    // Endereço da rede de casa sem a permissão é configuração (o nó falha com a explicação), não "fora do ar": senão
    // um "Se o site caiu" avisaria a cada execução que um site que nunca foi aberto caiu.
    if (e && e.code === 'ERR_DESTINO_PRIVADO') throw new Error(`${limpar(e.message, 200)} Endereços da rede de casa só com ROUTINE_ALLOW_PRIVATE_TARGETS=1 (como nas rotinas).`, { cause: e });
    return { status: 0, ok: false, ms: Date.now() - inicio, texto: '', erro: ctrl.signal.aborted ? `não respondeu em ${Math.round(timeoutMs / 1000)} s` : limpar(e.message, 200) };
  } finally {
    clearTimeout(relogio);
    if (signal) signal.removeEventListener('abort', aoParar);
  }
}

/**
 * Roda a automação. @returns {Promise<{ ok, passos: {no, tipo, ok, ms, resumo?, erro?, caminho?}[], ms, erro?, parado? }>}
 * @param {object} fluxo
 * @param {{ deps?: object, signal?: AbortSignal, aoPasso?: (passo) => void, origem?: string }} [o]
 */
async function executar(fluxo, { deps: trocas = {}, signal, aoPasso = () => {}, origem = 'manual' } = {}) {
  const f = validarFluxo(fluxo);
  const deps = { ...depsPadrao(), ...trocas };
  const porId = new Map(f.nos.map((n) => [n.id, n]));
  const agora = deps.agora();
  const saidas = {
    agora: {
      data: agora.toLocaleDateString('pt-BR'),
      hora: `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`,
      origem,
    },
  };
  const passos = [];
  const inicio = Date.now();
  const liberar = require('../ui/prompt').suspenderPerguntas();
  // o Ctrl+C e o "Parar" também cortam a automação no meio (entre um nó e outro, e na espera)
  const ctrl = new AbortController();
  const aoParar = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', aoParar, { once: true }); }
  const andamento = require('../emAndamento').acompanharTarefa(aoParar);
  try {
    let atual = f.inicio;
    for (let n = 0; atual && n < MAX_PASSOS; n++) {
      if (ctrl.signal.aborted) return { ok: false, parado: true, passos, ms: Date.now() - inicio, erro: 'parada por você' };
      const no = porId.get(atual);
      const tipo = TIPOS[no.tipo];
      const t0 = Date.now();
      try {
        const r = await tipo.executar(no.config, { saidas, deps, signal: ctrl.signal, fluxo: f, no });
        saidas[no.id] = r.saida && typeof r.saida === 'object' ? r.saida : {};
        const passo = { no: no.id, tipo: no.tipo, ok: true, ms: Date.now() - t0, resumo: limpar(r.resumo || '', 300) };
        if (no.tipo === 'condicao') passo.caminho = r.resultado ? 'sim' : 'nao';
        passos.push(passo);
        aoPasso(passo);
        atual = no.tipo === 'condicao' ? (r.resultado ? no.sim : no.nao) : no.proximo;
      } catch (e) {
        const parado = Boolean(e && e.parado) || ctrl.signal.aborted;
        const passo = { no: no.id, tipo: no.tipo, ok: false, ms: Date.now() - t0, erro: limpar(parado ? 'parado' : (e && e.message) || e, 300) };
        passos.push(passo);
        aoPasso(passo);
        return { ok: false, passos, ms: Date.now() - inicio, erro: `${tipo.nome} (${no.id}): ${passo.erro}`, ...(parado ? { parado: true } : {}) };
      }
    }
    if (atual) return { ok: false, passos, ms: Date.now() - inicio, erro: `passou de ${MAX_PASSOS} passos` };
    return { ok: true, passos, ms: Date.now() - inicio };
  } finally {
    andamento.fim();
    if (signal) signal.removeEventListener('abort', aoParar);
    liberar();
  }
}

module.exports = { executar, depsPadrao, httpPadrao, MAX_PASSOS };
