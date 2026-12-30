// src/widget.js (v0.107.0) — o widget do Gemini Code na tela inicial do Android (app/android), quando o app usa o
// gemini-code do Termux: a pessoa escreve ou fala a pergunta no widget, a resposta aparece nele e a conversa continua.
//  - Quem chama: o app do Android pede ao Termux um destes comandos fixos (gemini-code widget, gemini-code widget --nova,
//    gemini-code widget --ver). A pergunta chega SÓ pela entrada padrão (nunca como argumento: nada de fora entra no comando).
//  - A resposta: pela saída padrão, num formato de linhas que o Java lê sem biblioteca (widget-nucleo.js, montarSaida);
//    tudo o mais que o agente escreve vai para o stderr (bin/gemini-code.js).
//  - A conversa é uma das guardadas (src/conversas.js, a marca "widget"): a mesma no widget e no chat do site.
//  - Ninguém confirma nada aqui: as perguntas do agente contam como "não" (suspenderPerguntas) e ele só tem ferramentas de
//    leitura (as mesmas das rotinas) e, v0.114.0, a busca na internet. Para mudar arquivos ou rodar comandos, "Abrir no chat".
'use strict';

const N = require('./site/publico/conversas-nucleo');
const NW = require('./site/publico/widget-nucleo');

const { erro, limpo } = NW;
const MARCA_CONVERSA = 'widget';
const MAX_ENTRADA = 64 * 1024; // o que se lê da entrada padrão, em bytes
const PRAZO_ENTRADA_MS = 10000;
const PRAZO_MS = 150000; // o app desiste depois (Conversa.PRAZO_MS): quem explica a demora é este programa
const FOLGA_MS = 5000; // depois do prazo, quanto se espera o agente parar
const MAX_PASSOS = 20;

/** v0.114.0: a busca na internet ("vai chover amanhã em Campinas?"), menos quando ela teria de perguntar antes (um modelo do aparelho). */
function comBusca(cfg) {
  const T = require('./tools/pesquisaTools');
  return T.modoDaPesquisa(cfg) !== 'off' && T.podeJunto(cfg) && !require('./solo').ativo(cfg || {});
}
/** O que o widget deixa a IA usar: ler arquivos e, quando dá, procurar na internet. Nada que mude alguma coisa. */
const ferramentas = (cfg) => [...require('./routines').FERRAMENTAS_ROTINA_PADRAO, ...(comBusca(cfg) ? [require('./tools/pesquisaTools').NOME] : [])];

/** Trocáveis nos testes: a config, as conversas, o agente, a chave, o filtro de palavrões e o relógio. */
const DEPS = {
  loadConfig: () => require('./config').loadConfig(),
  conversas: () => require('./conversas').criarStore(),
  chave: () => require('./site/servidor').chavesPadrao().estado(),
  // o mesmo caminho do site (o modelo da nuvem no modo híbrido, a IA escolhida, o modo contínuo), só com leitura; com o que
  // ela já aprendeu com a pessoa (src/aprender.js), sem anotar nada novo: aqui ninguém vê o aviso
  conversar: async (texto, o) => require('./site/servidor').conversarComAgente({
    runOnce: (t, op) => require('./agent').runOnce(t, { ...op, allowedTools: ferramentas(DEPS.loadConfig()), maxSteps: MAX_PASSOS }),
  })(texto, { ...o, ...(await require('./aprender').usarNotas(texto)) }),
  suspender: () => require('./ui/prompt').suspenderPerguntas(),
  agora: () => new Date(),
  prazoMs: PRAZO_MS,
  folgaMs: FOLGA_MS,
};

function falasDe(historico, cfg) {
  return require('./site/servidor').paraExibicao(historico, { max: NW.MAX_FALAS, filtrar: require('./seguranca').filtroLigado(cfg) })
    .map((f) => ({ quem: f.quem, texto: require('./site/publico/bichinho-nucleo').figurinhasComoNome(f.texto || '') }));
}
const retrato = (c, cfg) => ({
  estado: 'ok', conversa: c.id, titulo: c.titulo, falas: falasDe(c.historico, cfg),
  ...(require('./seguranca').historicoEncerrado(c.historico) ? { encerrada: true } : {}),
});

/** A conversa do widget, se ainda existe: { c, versao } ou null. */
function abrirMarcada(store) {
  const id = store.marcada(MARCA_CONVERSA);
  if (!id) return null;
  const versao = store.versaoDe(id); // antes de ler: se outro programa gravar no meio, o turno novo entra depois do dele
  try { return { c: store.abrir(id), versao }; } catch { return null; }
}

/** `gemini-code widget --ver`: a conversa do widget como está guardada (o que foi dito no chat do site também). Sem IA. */
function ver(deps = {}) {
  const d = { ...DEPS, ...deps };
  const m = abrirMarcada(d.conversas());
  return m ? retrato(m.c, d.loadConfig()) : { estado: 'ok', falas: [] };
}

/**
 * Responde uma pergunta do widget. `nova`: começa outra conversa (a de antes continua guardada na lista do chat).
 * Nunca lança: um problema volta como { estado: 'erro', motivo, texto }.
 */
async function responder({ pergunta = '', nova = false } = {}, deps = {}) {
  const d = { ...DEPS, ...deps };
  const texto = NW.limparPergunta(pergunta);
  let liberar = () => {};
  let relogio = null;
  try {
    const store = d.conversas();
    if (!texto) {
      if (!nova) return erro('vazia');
      store.marcar(MARCA_CONVERSA, null);
      return { estado: 'ok', falas: [] };
    }
    if (texto.length > NW.MAX_PERGUNTA) return erro('longa');
    if (require('./site/publico/segredos-nucleo').acharSegredos(texto).length) return erro('segredo');
    const chave = d.chave();
    if (chave.precisa) return erro(chave.protegida ? 'trancada' : 'sem-chave');
    const m = nova ? null : abrirMarcada(store);
    const seguranca = require('./seguranca');
    if (m && seguranca.historicoEncerrado(m.c.historico)) return erro('encerrada', seguranca.AVISO_ENCERRADA);
    const base = m ? m.c.historico : [];
    const enviado = NW.recentes(base);

    const ctrl = new AbortController();
    const parou = new Promise((_, falha) => {
      relogio = setTimeout(() => {
        ctrl.abort();
        relogio = setTimeout(() => falha(Object.assign(new Error('prazo'), { prazo: true })), d.folgaMs);
      }, d.prazoMs);
    });
    liberar = d.suspender();
    let r;
    try {
      r = await Promise.race([
        d.conversar(texto, { historico: enviado, onText: undefined, onFerramenta: undefined, onAlerta: (t) => console.error(`[widget] ${t}`), signal: ctrl.signal, instrucaoExtra: NW.instrucao(d.agora(), { dados: comBusca(d.loadConfig()) ? 'pesquisar' : 'nada' }) }),
        parou,
      ]);
    } catch (e) {
      if (ctrl.signal.aborted) return erro('demorou');
      throw e;
    }
    if (r.interrompido || ctrl.signal.aborted) return erro('demorou');

    const cfg = d.loadConfig();
    // um hook da pessoa pode ter barrado a pergunta: aí não há turno novo, só o aviso
    const novas = Array.isArray(r.historico) && r.historico.length > enviado.length ? N.mensagensDoTurno(r.historico, texto) : null;
    if (!novas) return erro('sem-resposta', limpo(r.texto).trim());
    const falas = falasDe([...base, ...novas], cfg);
    if (!falas.length || falas[falas.length - 1].quem !== 'agente' || !falas[falas.length - 1].texto) return erro('sem-resposta');
    try {
      const g = store.salvarTurno(m ? m.c.id : null, {
        historico: [...base, ...novas], texto, versao: m ? m.versao : null,
        turnos: m ? m.c.turnos : [], aliado: m ? m.c.aliado : null, titulo: N.tituloDe(texto),
      });
      store.marcar(MARCA_CONVERSA, g.entrada.id);
      return retrato({ id: g.entrada.id, titulo: g.entrada.titulo, historico: g.historico }, cfg);
    } catch (e) {
      // sem guardar (o disco cheio, a pasta com problema): a resposta aparece assim mesmo
      console.error(`[widget] não deu para guardar a conversa: ${(e && e.message) || e}`);
      return { estado: 'ok', falas, ...(r.encerrada ? { encerrada: true } : {}) };
    }
  } catch (e) {
    if (e && e.trocarChave) return erro('chave-recusada');
    return erro('falhou', NW.erroNumaLinha(e && typeof e.paraPessoa === 'string' && e.paraPessoa ? e.paraPessoa : (e && e.message) || e));
  } finally {
    clearTimeout(relogio);
    liberar();
  }
}

/** A pergunta da entrada padrão: até MAX_ENTRADA bytes, com prazo (o Termux escreve e fecha). */
function lerEntrada(fluxo, { prazoMs = PRAZO_ENTRADA_MS } = {}) {
  return new Promise((resolve) => {
    const pedacos = [];
    let total = 0;
    let relogio = null;
    const fim = () => {
      clearTimeout(relogio);
      fluxo.removeAllListeners('data');
      if (typeof fluxo.pause === 'function') fluxo.pause();
      resolve(Buffer.concat(pedacos).toString('utf8'));
    };
    relogio = setTimeout(fim, prazoMs);
    fluxo.on('data', (d) => {
      const b = Buffer.isBuffer(d) ? d : Buffer.from(String(d));
      total += b.length;
      pedacos.push(b);
      if (total > MAX_ENTRADA) fim();
    });
    fluxo.on('end', fim);
    fluxo.on('error', fim);
  });
}

const USO = Object.freeze([
  'O widget do Gemini Code na tela inicial do Android: você pergunta nele e a resposta aparece nele, continuando a conversa.',
  '',
  'Para ter o widget: instale o app do Gemini Code (gemini-code app android), segure o dedo na tela inicial › Widgets › Gemini Code.',
  '',
  'O app chama estes comandos sozinho (a pergunta vai pela entrada padrão):',
  '  gemini-code widget           responde e continua a conversa do widget',
  '  gemini-code widget --nova    começa uma conversa nova (a de antes fica guardada no chat)',
  '  gemini-code widget --ver     mostra a conversa do widget como está guardada (sem IA)',
  '  gemini-code widget --abrir   abre a conversa do widget no chat do site',
  '',
  'Para testar no terminal:  echo "Quanto é 7 x 8?" | gemini-code widget',
]);

module.exports = { responder, ver, ferramentas, abrirMarcada, lerEntrada, montarSaida: NW.montarSaida, MARCA_CONVERSA, MAX_ENTRADA, PRAZO_MS, FOLGA_MS, USO };
