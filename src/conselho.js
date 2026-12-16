'use strict';
// v0.89.0: o Conselho no Node (o site do celular e o terminal). O núcleo (src/site/publico/conselho-nucleo.js, o mesmo
// da versão web) faz as perguntas, confere as respostas, calcula a nota e decide o veredito; aqui só se escolhe o
// modelo e se faz cada pergunta ao provedor, sem ferramentas: o conselho dá opinião, nunca age.
const N = require('./site/publico/conselho-nucleo');

const LOCAIS = new Set(['llamacpp', 'ollama']);
// um modelo no aparelho responde uma pergunta por vez e demora mais: um conselheiro de cada vez, com mais prazo
const PRAZO_LOCAL_MS = 300000;

/** Um erro que nenhum outro conselheiro resolve: a chave, a cota que acabou em todos os modelos, um pedido recusado. */
function fatalNoNode(e) {
  if (!e) return false;
  if (e.fatal || e.trocarChave || e.quotaExceeded) return true;
  const s = Number(e.status);
  return s >= 400 && s < 500 && s !== 408 && s !== 429;
}

const recusa = (mensagem) => Object.assign(new Error(mensagem), { status: 409, fatal: true });

/**
 * O modelo do conselho quando quem chama não diz: no modo híbrido com a chave da nuvem, a nuvem (as perguntas são
 * longas e pedem julgamento, e o modelo do aparelho pode nem estar instalado: como o site, modeloDoSite).
 */
function modeloDoConselho(cfg) {
  if ((cfg.provider || 'hybrid') !== 'hybrid') return undefined;
  // v0.100.0: a nuvem pode ser o Gemini, a API OpenAI de antes ou uma das outras IAs (src/ias.js)
  return require('./ias').nuvem(cfg).temChave ? '@cloud' : undefined;
}

/**
 * Chama o conselho. `pedido`: { objetivo?, recursos?, publico? } (conferido no núcleo). `conversa`: as falas que a
 * página mostra (para "a ideia que conversamos"), ou o texto já pronto. `aoEvento`: o andamento (ver N.reunir).
 * `aoAviso`: um aviso do provedor (o Gemini trocou de modelo), no máximo uma vez cada. `modelName`: como no roteador
 * (sem ele, modeloDoConselho).
 * @returns {Promise<object>} o resultado de N.reunir (paraMarkdown/paraTexto mostram)
 */
async function avaliar({
  ideia, pedido, conversa = '', signal = null, aoEvento, aoAviso, modelName, prazoMs, concorrencia,
  chat = (o) => require('./provider').chatWithTools(o),
  loadConfig = () => require('./config').loadConfig(),
  escolher = (o) => require('./provider').escolher(o),
} = {}) {
  let cfg;
  try { cfg = loadConfig() || {}; } catch { cfg = {}; }
  if (require('./solo').ativo(cfg)) {
    throw recusa('o conselho precisa de um modelo de IA, e o modo solo só tem a base local do code-ia. Desligue o modo solo (gemini-code solo off) ou use a versão web.');
  }
  const modelo = modelName !== undefined && modelName !== null && modelName !== '' ? modelName : modeloDoConselho(cfg);
  let escolha;
  try { escolha = escolher({ cfg, modelName: modelo, history: [] }); } catch { escolha = null; }
  if (escolha && escolha.provider === 'code-ia') {
    throw recusa('o conselho precisa de um modelo que escreva (Gemini, llama.cpp, Ollama ou uma API compatível com OpenAI); a base do code-ia só responde o que já tem guardado.');
  }
  const local = Boolean(escolha && LOCAIS.has(escolha.provider));
  const vistos = new Set();
  const avisar = (t) => {
    const s = String(t || '').trim();
    if (!s || vistos.has(s) || typeof aoAviso !== 'function') return;
    vistos.add(s);
    try { aoAviso(s); } catch { /* quem mostra não derruba o conselho */ }
  };
  const perguntar = async ({ sistema, texto, esquema, signal: s }) => {
    const r = await chat({
      ...(modelo ? { modelName: modelo } : {}),
      systemInstruction: sistema,
      history: [{ role: 'user', parts: [{ text: texto }] }],
      tools: [],
      respostaJson: esquema,
      signal: s,
      onAviso: avisar,
    });
    return r && typeof r.text === 'function' ? r.text() : '';
  };
  return N.reunir({
    ideia, pedido, conversa, perguntar, aoEvento, signal, fatal: fatalNoNode,
    regras: require('./seguranca').REGRAS,
    concorrencia: concorrencia !== undefined ? concorrencia : local ? 1 : N.CONCORRENCIA,
    prazoMs: prazoMs !== undefined ? prazoMs : local ? PRAZO_LOCAL_MS : N.PRAZO_MS,
  });
}

module.exports = { avaliar, fatalNoNode, modeloDoConselho, PRAZO_LOCAL_MS };
