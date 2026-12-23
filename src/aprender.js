'use strict';
// src/aprender.js (v0.107.0) — aprender sozinha, neste aparelho: o site, o chat do terminal e o "gemini-code aprender".
// O que decide, escolhe, confere e estuda está no núcleo (src/site/publico/aprender-nucleo.js, o mesmo da versão web).
// Aqui, só o que é do aparelho: onde fica guardado, com quem a reflexão fala e a busca na Wikipédia.
//
// Guardado em ~/.gemini-code/aprendizado/aprendizado.json (0600). As ferramentas da IA não leem nem gravam essa pasta
// (src/config.js). Só a conversa da própria pessoa com o agente geral ensina: nunca uma rotina, um convidado, um
// subagente, o zap ou um aliado (que tem a memória dele).
const fs = require('fs');
const path = require('path');
const N = require('./site/publico/aprender-nucleo');
const { lerJson, escreverJson } = require('./jsonStore');

const PRAZO_REFLEXAO_MS = 20000;
const PRAZO_WIKIPEDIA_MS = 15000;
const MAX_WIKIPEDIA = 3 * 1024 * 1024;
const LOCAIS = new Set(['llamacpp', 'ollama', 'code-ia']);

/** O arquivo, numa pasta de verdade (nunca um link, que levaria a leitura e a escrita para outro lugar). */
function guardado({ pasta = require('./config').APRENDIZADO_DIR } = {}) {
  const arquivo = path.join(pasta, 'aprendizado.json');
  const conferir = (p, tipo) => {
    let st;
    try { st = fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
    if (st.isSymbolicLink() || !st[tipo]()) throw new Error(`${p} não é ${tipo === 'isFile' ? 'um arquivo comum' : 'uma pasta comum'} (é um link?): não abro o aprendizado`);
    return true;
  };
  return {
    arquivo,
    ler: () => (conferir(pasta, 'isDirectory') && conferir(arquivo, 'isFile') ? lerJson(arquivo, (j) => Boolean(j) && typeof j === 'object' && Array.isArray(j.itens), N.vazio) : null),
    gravar(estado) {
      if (!conferir(pasta, 'isDirectory')) fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
      conferir(arquivo, 'isFile');
      escreverJson(arquivo, estado, { mode: 0o600 });
    },
  };
}

/** O JSON de um dos dois endereços fixos da Wikipédia (o núcleo monta a URL; qualquer outra é recusada). */
async function buscarNaWikipedia(url, { sinal = null, fetchFn = (u, o) => require('./redeSegura').fetchComDnsFixado(u, o) } = {}) {
  if (!Object.values(N.WIKIS).includes(new URL(url).origin)) throw new Error('fora da Wikipédia');
  const signal = AbortSignal.any([AbortSignal.timeout(PRAZO_WIKIPEDIA_MS), ...(sinal ? [sinal] : [])]);
  let r;
  try { r = await fetchFn(url, { headers: { accept: 'application/json', 'user-agent': 'gemini-code-estudo' }, signal }); } catch { throw new Error('não consegui abrir a Wikipédia (sem internet?)'); }
  if (!r.ok) throw new Error(`a Wikipédia respondeu com erro (HTTP ${r.status})`);
  const partes = [];
  let total = 0;
  for await (const p of r.body) { total += p.length; if (total > MAX_WIKIPEDIA) throw new Error('o artigo é grande demais'); partes.push(p); }
  try { return JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { throw new Error('a Wikipédia respondeu algo que não entendi'); }
}

/**
 * Uma pergunta à IA (a reflexão ou o estudo), sempre a quem já responde nas conversas: o que a pessoa escreveu não passa
 * por outra empresa. No Gemini, a reflexão vai ao modelo rápido; o estudo, ao que responde (é o que ELE sabe que está em
 * prova). null: o modo solo ou um modelo do aparelho (não gasta o celular da pessoa com isso).
 */
async function perguntar(pergunta, { sinal = null, estudo = false, modelName = '' } = {}, d = {}) {
  const cfg = (d.loadConfig || require('./config').loadConfig)();
  if (require('./solo').ativo(cfg)) return null;
  const provider = d.provider || require('./provider');
  const modelo = modelName || require('./conselho').modeloDoConselho(cfg);
  const quem = provider.escolher({ cfg, modelName: modelo, history: [] }).provider;
  if (LOCAIS.has(quem)) return null;
  if (!estudo && quem === 'gemini') {
    const r = await (d.curta || require('./melhorarPedido').perguntar)(pergunta, { cfg, signal: sinal, prazoMs: PRAZO_REFLEXAO_MS });
    if (typeof r.texto === 'string') return r.texto;
    if (!r.indisponivel) throw new Error(r.motivo);
  }
  const r = await provider.chatWithTools({
    ...(modelo ? { modelName: modelo } : {}), systemInstruction: pergunta.sistema, history: [{ role: 'user', parts: [{ text: pergunta.texto }] }],
    tools: [], respostaJson: pergunta.esquema, nivel: 'simples', ...(sinal ? { signal: sinal } : {}),
  });
  return r && typeof r.text === 'function' ? r.text() : '';
}

/** Quem aprende neste aparelho. `modelName()`: o modelo que a pessoa escolheu nesta conversa (o /ia e o /model do chat). */
function criar({ pasta, modelName = () => '', perguntarFn = perguntar, buscarFn = buscarNaWikipedia, agora, aoErro } = {}) {
  const g = guardado(pasta ? { pasta } : {});
  return N.criarAprendiz({
    ler: g.ler, gravar: g.gravar,
    perguntar: (p, o) => perguntarFn(p, { ...o, modelName: modelName() || '' }),
    buscar: (url, o) => buscarFn(url, o),
    acharSegredos: require('./site/publico/segredos-nucleo').acharSegredos,
    ...(agora ? { agora } : {}), ...(aoErro ? { aoErro } : {}),
  });
}

/** Nesta execução ela pode aprender com a conversa? (nunca numa sessão de convidado, nem sem ninguém olhando) */
function podeAqui() {
  try { return require('./security').getSessionRole() !== 'guest' && !require('./ui/prompt').perguntasSuspensas(); } catch { return false; }
}

/**
 * Para uma conversa da própria pessoa em que ela só usa o que já sabe, sem anotar nada novo (o widget do Termux, a voz do
 * terminal): o que juntar às opções do runOnce, ou {}. Nunca lança.
 */
async function usarNotas(texto, { conversa = '', pasta } = {}) {
  try {
    if (require('./security').getSessionRole() === 'guest') return {};
    const n = await criar(pasta ? { pasta } : {}).preparar(texto, { conversa, aprende: false });
    return n.fixo || n.junto ? { aprendido: { fixo: n.fixo, junto: n.junto } } : {};
  } catch { return {}; }
}

module.exports = { criar, podeAqui, usarNotas, perguntar, buscarNaWikipedia, guardado, PRAZO_REFLEXAO_MS };
