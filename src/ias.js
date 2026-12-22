// src/ias.js (v0.100.0)
// As outras IAs (pedido da pessoa: "acesso a todas as IAs do mundo: Claude, GPT, DeepSeek e etc."). Cada uma com a
// chave da PRÓPRIA pessoa e só no endereço oficial fixo da empresa (nunca um endereço vindo do modelo, de uma página
// ou de um arquivo). O Claude fala direto com a API da Anthropic (src/providers/anthropic.js, sem biblioteca nova:
// a escolha da pessoa); as outras falam o formato compatível com a OpenAI (src/providers/openai.js com o preset daqui).
// O OpenRouter dá acesso a centenas de modelos (de várias empresas) com uma chave só.
//
// A chave fica no config (0600, em SECRET_PATHS e PROTECTED_PATHS: o modelo não lê nem escreve), em `iaChaves`, ou na
// variável de ambiente de cada empresa (ANTHROPIC_API_KEY...). A guardada ganha da do ambiente: a do ambiente pode ser
// de outro programa. Toda saída de ferramenta passa pela máscara (src/cofre.js chavesDoGeminiCode), e nenhuma mensagem
// daqui repete uma chave.
'use strict';

const { loadConfig, saveConfig } = require('./config');

const REPO = 'https://github.com/nejo27275-maker/Gemini-Code';

/** Tabela sem protótipo e congelada: "constructor", "__proto__" e "toString" nunca são uma IA. */
function tabela(o) {
  const t = Object.create(null);
  for (const [k, v] of Object.entries(o)) t[k] = Object.freeze({ id: k, ...v });
  return Object.freeze(t);
}

// prefixos que só uma empresa usa (para dizer "isto parece uma chave do X" quando colam no lugar errado)
const PREFIXOS_CONHECIDOS = Object.freeze([
  { prefixo: 'sk-ant-', ia: 'claude' },
  { prefixo: 'sk-or-', ia: 'openrouter' },
  { prefixo: 'gsk_', ia: 'groq' },
  { prefixo: 'xai-', ia: 'xai' },
  { prefixo: 'AIza', ia: 'gemini' },
  { prefixo: 'AQ.', ia: 'gemini' },
]);

const IAS = tabela({
  claude: {
    nome: 'Claude', empresa: 'Anthropic', formato: 'anthropic',
    base: 'https://api.anthropic.com/v1', ambiente: 'ANTHROPIC_API_KEY',
    // o modelo atual da Anthropic (a documentação oficial); outro: gemini-code ia modelo claude NOME
    modeloPadrao: 'claude-opus-5-5',
    ondePegar: 'platform.claude.com, em "API keys" (a conta do Console é separada da assinatura do claude.ai)',
    prefixos: ['sk-ant-api'],
    // o raciocínio conta dentro do max_tokens: 64 mil cabe o raciocínio e uma resposta longa
    maxTokens: 64000, contexto: 1000000,
  },
  gpt: {
    nome: 'GPT', empresa: 'OpenAI', formato: 'openai',
    base: 'https://api.openai.com/v1', ambiente: 'OPENAI_API_KEY',
    // sem nome fixo: o mais novo da lista da própria chave (escolherDaLista), porque os nomes mudam a cada versão
    modeloPadrao: '', lista: 'gpt',
    ondePegar: 'platform.openai.com, em "API keys"',
    prefixos: ['sk-'],
    // os modelos novos da OpenAI recusam "max_tokens" (pedem "max_completion_tokens", que inclui o raciocínio)
    campoMaxTokens: 'max_completion_tokens', maxTokens: 32000, contexto: 128000, opcoesDeStream: true, imagens: true,
  },
  deepseek: {
    nome: 'DeepSeek', empresa: 'DeepSeek', formato: 'openai',
    base: 'https://api.deepseek.com', ambiente: 'DEEPSEEK_API_KEY',
    // deepseek-chat usa ferramentas; deepseek-reasoner pensa antes (gemini-code ia modelo deepseek deepseek-reasoner)
    modeloPadrao: 'deepseek-chat',
    ondePegar: 'platform.deepseek.com, em "API keys"',
    prefixos: ['sk-'],
    // o deepseek-chat não recebe imagens; o deepseek-reasoner pede o raciocínio de volta entre uma ferramenta e outra
    maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: false, devolverRaciocinio: true,
  },
  openrouter: {
    nome: 'OpenRouter', empresa: 'OpenRouter (vários modelos com uma chave só)', formato: 'openai',
    base: 'https://openrouter.ai/api/v1', ambiente: 'OPENROUTER_API_KEY',
    // o roteador automático do OpenRouter escolhe o modelo; para um fixo: gemini-code ia modelo openrouter anthropic/...
    modeloPadrao: 'openrouter/auto',
    ondePegar: 'openrouter.ai, em "Keys"',
    prefixos: ['sk-or-'],
    maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: true,
    // opcionais do OpenRouter (identificam o app); não carregam nada da pessoa
    cabecalhos: { 'HTTP-Referer': REPO, 'X-Title': 'gemini-code' },
  },
  groq: {
    nome: 'Groq', empresa: 'Groq (modelos abertos, muito rápidos)', formato: 'openai',
    base: 'https://api.groq.com/openai/v1', ambiente: 'GROQ_API_KEY',
    modeloPadrao: '', lista: 'groq',
    ondePegar: 'console.groq.com, em "API Keys"',
    prefixos: ['gsk_'],
    // a maioria dos modelos da Groq não recebe imagens
    maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: false,
  },
  mistral: {
    nome: 'Mistral', empresa: 'Mistral AI', formato: 'openai',
    base: 'https://api.mistral.ai/v1', ambiente: 'MISTRAL_API_KEY',
    modeloPadrao: 'mistral-large-latest',
    ondePegar: 'console.mistral.ai, em "API Keys"',
    prefixos: [],
    // a API da Mistral recusa campos que não conhece: sem stream_options; imagens só em alguns modelos (não arrisca)
    maxTokens: 8192, contexto: 128000, opcoesDeStream: false, imagens: false,
  },
  xai: {
    nome: 'Grok', empresa: 'xAI', formato: 'openai',
    base: 'https://api.x.ai/v1', ambiente: 'XAI_API_KEY',
    modeloPadrao: '', lista: 'xai',
    ondePegar: 'console.x.ai, em "API Keys"',
    prefixos: ['xai-'],
    maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: true,
  },
});

const IDS = Object.freeze(Object.keys(IAS));
// apelidos que a pessoa escreve (gemini-code ia usar chatgpt): tabela sem protótipo, lida com hasOwnProperty
const APELIDOS = (() => {
  const t = Object.create(null);
  const por = {
    claude: ['claude', 'anthropic'],
    gpt: ['gpt', 'chatgpt', 'openai'],
    deepseek: ['deepseek', 'deep-seek'],
    openrouter: ['openrouter', 'open-router'],
    groq: ['groq'],
    mistral: ['mistral', 'mistralai', 'le-chat'],
    xai: ['xai', 'grok', 'x-ai'],
  };
  for (const [id, nomes] of Object.entries(por)) for (const n of nomes) t[n] = id;
  return Object.freeze(t);
})();

const CHAVE_OK = /^[A-Za-z0-9_.-]{20,300}$/;
// nomes de modelo: os da OpenRouter têm "/" e ":" (anthropic/claude-..., deepseek/deepseek-r1:free)
const MODELO_OK = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
const MAX_LISTA_BYTES = 8 * 1024 * 1024; // a lista de modelos do OpenRouter passa de 1 MB
const PRAZO_LISTA_MS = 15000;
const VALIDADE_LISTA_MS = 60 * 60 * 1000;

const comoTexto = (t) => (typeof t === 'string' ? t : '');
const daTabela = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function existe(id) { return daTabela(IAS, id); }
function info(id) { return existe(id) ? IAS[id] : null; }

/** Como a IA aparece para a pessoa: "Claude (Anthropic)", "DeepSeek" (a empresa tem o mesmo nome), "OpenRouter (vários
 *  modelos com uma chave só)" (a descrição já começa com o nome: sem repetir). */
function rotulo(ia) {
  if (!ia) return '';
  if (ia.empresa === ia.nome) return ia.nome;
  return ia.empresa.startsWith(`${ia.nome} `) ? ia.empresa : `${ia.nome} (${ia.empresa})`;
}

// só os testes trocam o endereço (por um servidor local), e só pelo código: nem o config nem uma variável de ambiente
const testes = { bases: null };
/** O endereço da API desta IA: sempre o fixo da tabela, fora dos testes. */
function baseDe(id) {
  const ia = info(id);
  if (!ia) return '';
  return testes.bases && daTabela(testes.bases, id) ? testes.bases[id] : ia.base;
}

/** O id de uma IA a partir do que a pessoa escreveu ("ChatGPT", "grok", "claude"), ou null. */
function idDe(texto) {
  const t = comoTexto(texto).trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!t || t.length > 40) return null;
  return daTabela(APELIDOS, t) ? APELIDOS[t] : null;
}

// v0.105.0: a variável do ambiente (na versão web não há ambiente: nada)
function doAmbienteDe(nome) {
  try { return process.env[nome]; } catch { return ''; }
}

function objetoDoConfig(cfg, campo) {
  const v = cfg && cfg[campo];
  return ehObjeto(v) ? v : {};
}

/** De onde vem a chave desta IA: { chave, origem: 'guardada'|'ambiente'|null }. Nunca mostre `chave`. */
function chaveCom(id, cfg = loadConfig()) {
  const ia = info(id);
  if (!ia) return { chave: '', origem: null };
  const guardadas = objetoDoConfig(cfg, 'iaChaves');
  const guardada = daTabela(guardadas, id) ? comoTexto(guardadas[id]).trim() : '';
  if (guardada) return { chave: guardada, origem: 'guardada' };
  const doAmbiente = comoTexto(doAmbienteDe(ia.ambiente)).trim();
  if (doAmbiente) return { chave: doAmbiente, origem: 'ambiente' };
  return { chave: '', origem: null };
}
function chaveDe(id, cfg) { return chaveCom(id, cfg).chave; }

/**
 * Um "nome de modelo" que é, na verdade, uma chave colada no campo errado: o começo de uma chave conhecida, um bloco
 * longo de letras e números sem separador (a chave da Mistral; todo nome de modelo tem "-", ".", "/", ":" ou "_") ou
 * igual a uma das chaves desta config. Nunca é guardado, nunca vai num pedido e nunca aparece numa tela.
 */
const COMECO_DE_CHAVE = /^(?:sk-|gsk_|xai-|AIza|AQ\.)/;
const BLOCO_DE_CHAVE = /^(?=[A-Za-z0-9]*[0-9])(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{24,}$/;
function pareceChave(texto, cfg = loadConfig()) {
  const t = comoTexto(texto).trim();
  if (!t) return false;
  if (COMECO_DE_CHAVE.test(t) || BLOCO_DE_CHAVE.test(t)) return true;
  return IDS.some((id) => chaveCom(id, cfg).chave === t);
}

/** O modelo que a pessoa escolheu para esta IA (ou o padrão da tabela; '' = escolher da lista da chave). */
function modeloConfigurado(id, cfg = loadConfig()) {
  const ia = info(id);
  if (!ia) return '';
  const modelos = objetoDoConfig(cfg, 'iaModelos');
  const escolhido = daTabela(modelos, id) ? comoTexto(modelos[id]).trim() : '';
  return escolhido && MODELO_OK.test(escolhido) && !pareceChave(escolhido, cfg) ? escolhido : ia.modeloPadrao;
}

/**
 * O problema de uma chave colada (texto para a pessoa), ou null. Nunca repete a chave: diz só o que parece estar
 * errado. Um prefixo de OUTRA empresa é recusado ("isto parece uma chave do Groq").
 */
function problemaNaChave(id, chave) {
  const ia = info(id);
  if (!ia) return 'IA desconhecida.';
  const c = comoTexto(chave).trim();
  if (!c) return 'a chave está vazia.';
  if (/\s/.test(c)) return 'a chave tem espaço ou quebra de linha no meio: copie de novo, só a chave.';
  if (!CHAVE_OK.test(c)) return 'isso não parece uma chave de API (só letras, números, "-", "_" e ".", de 20 a 300 caracteres).';
  if (id === 'claude' && c.startsWith('sk-ant-oat')) {
    return 'isso é um token de login (OAuth), não uma chave de API. Crie uma chave de API em ' + ia.ondePegar + '.';
  }
  if (id === 'claude' && c.startsWith('sk-ant-admin')) {
    return 'isso é uma chave de administrador (Admin API), que não conversa. Crie uma chave de API comum em ' + ia.ondePegar + '.';
  }
  const outra = PREFIXOS_CONHECIDOS.find((p) => c.startsWith(p.prefixo) && p.ia !== id);
  if (outra) {
    const nomeOutra = outra.ia === 'gemini' ? 'do Google (Gemini): para ela, use gemini-code config set-key' : `do ${rotulo(IAS[outra.ia])}`;
    return `isso parece uma chave ${nomeOutra}, não do ${ia.nome}.`;
  }
  if (ia.prefixos.length && !ia.prefixos.some((p) => c.startsWith(p))) {
    return `a chave do ${ia.nome} começa com "${ia.prefixos[0]}". Pegue em ${ia.ondePegar}.`;
  }
  return null;
}

/**
 * A chave como a pessoa colou, sem o que costuma vir junto dela: espaços nas pontas, aspas em volta, "export ",
 * "NOME_DA_VARIAVEL=" (a linha inteira de um .env) e "Bearer ". Não inventa nada: o resto passa por problemaNaChave.
 */
function normalizarChave(id, texto) {
  const ia = info(id);
  let c = comoTexto(texto).trim();
  for (let i = 0; i < 4; i++) {
    const antes = c;
    if (/^export\s+/i.test(c)) c = c.replace(/^export\s+/i, '');
    if (ia && c.startsWith(`${ia.ambiente}=`)) c = c.slice(ia.ambiente.length + 1);
    if (/^bearer\s+/i.test(c)) c = c.replace(/^bearer\s+/i, '');
    if (c.length >= 2 && (c[0] === '"' || c[0] === "'" || c[0] === '`') && c[c.length - 1] === c[0]) c = c.slice(1, -1);
    c = c.trim();
    if (c === antes) break;
  }
  return c;
}

/** Guarda a chave (depois de conferir). Devolve { ok, erro? }. Uma chave vazia nunca apaga a guardada. */
function guardarChave(id, chave, { load = loadConfig, save = saveConfig } = {}) {
  const problema = problemaNaChave(id, chave);
  if (problema) return { ok: false, erro: problema };
  const atual = objetoDoConfig(load(), 'iaChaves');
  const nova = Object.create(null);
  for (const k of Object.keys(atual)) if (existe(k) && comoTexto(atual[k])) nova[k] = atual[k];
  nova[id] = comoTexto(chave).trim();
  save({ iaChaves: { ...nova } });
  esquecerListas(id);
  return { ok: true };
}

function apagarChave(id, { load = loadConfig, save = saveConfig } = {}) {
  if (!existe(id)) return false;
  const atual = objetoDoConfig(load(), 'iaChaves');
  if (!daTabela(atual, id)) return false;
  const nova = {};
  for (const k of Object.keys(atual)) if (k !== id && existe(k) && comoTexto(atual[k])) nova[k] = atual[k];
  save({ iaChaves: Object.keys(nova).length ? nova : undefined });
  esquecerListas(id);
  return true;
}

/** Guarda o modelo escolhido ('' ou 'padrao' volta ao padrão). Devolve { ok, erro? }. */
function guardarModelo(id, modelo, { load = loadConfig, save = saveConfig } = {}) {
  if (!existe(id)) return { ok: false, erro: 'IA desconhecida.' };
  const m = comoTexto(modelo).trim();
  const voltar = !m || m === 'padrao' || m === 'padrão' || m === 'auto';
  if (!voltar && !MODELO_OK.test(m)) return { ok: false, erro: 'nome de modelo inválido (letras, números e . _ : / @ + -; até 128).' };
  const cfg = load();
  // a chave colada no campo do modelo: nada é guardado nem repetido (a chave tem o lugar dela)
  if (!voltar && pareceChave(m, cfg)) return { ok: false, erro: `isso parece uma chave, não o nome de um modelo. A chave vai em: gemini-code ia chave ${id} (ou no campo "A chave" da página Chaves).` };
  const atual = objetoDoConfig(cfg, 'iaModelos');
  const novo = {};
  for (const k of Object.keys(atual)) if (k !== id && existe(k) && MODELO_OK.test(comoTexto(atual[k]))) novo[k] = atual[k];
  if (!voltar) novo[id] = m;
  save({ iaModelos: Object.keys(novo).length ? novo : undefined });
  return { ok: true };
}

/** A IA que responde agora (provider = uma IA da tabela), ou null. */
function iaEmUso(cfg = loadConfig()) {
  return existe(cfg.provider) ? cfg.provider : null;
}

/**
 * O lado "nuvem" do modo híbrido (e do /cloud): o Gemini (padrão), a API OpenAI de antes (hybridCloud: 'openai') ou
 * uma IA da tabela (hybridCloud: 'claude', 'gpt'...). `model` vazio = o provedor escolhe (o da pessoa ou o padrão).
 */
function nuvem(cfg = loadConfig()) {
  if (cfg.hybridCloud === 'openai') return { provider: 'openai', model: cfg.openaiModel, temChave: Boolean(require('./providers/openai').chave(cfg)) };
  if (existe(cfg.hybridCloud)) return { provider: cfg.hybridCloud, model: '', temChave: Boolean(chaveDe(cfg.hybridCloud, cfg)) };
  return { provider: 'gemini', model: cfg.model, temChave: Boolean(cfg.apiKey) };
}

/** O site, o Ultra e o Conselho dependem do Gemini? (provider gemini, ou híbrido com o Gemini como nuvem) */
function dependeDoGemini(cfg = loadConfig()) {
  const p = cfg.provider || 'hybrid';
  return p === 'gemini' || (p === 'hybrid' && nuvem(cfg).provider === 'gemini');
}

// --- a lista de modelos da chave (grátis: não gera nada) ---------------------------------------------------------

const listas = new Map(); // id -> { em, nomes }
function esquecerListas(id) { if (id) listas.delete(id); else listas.clear(); }

// v0.105.0: sem o Buffer do Node (o mesmo arquivo roda na versão web, no navegador): o TextDecoder dos dois
async function lerCorpoLimitado(res, max) {
  if (!res.body || typeof res.body.getReader !== 'function') return new TextDecoder('utf-8').decode(new Uint8Array(await res.arrayBuffer()).subarray(0, max));
  const reader = res.body.getReader();
  const leitor = new TextDecoder('utf-8');
  let texto = '';
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { try { await reader.cancel(); } catch { /* já fechou */ } throw Object.assign(new Error('a lista de modelos veio grande demais'), { grande: true }); }
    texto += leitor.decode(value, { stream: true });
  }
  return texto + leitor.decode();
}

function cabecalhosDe(id, chave) {
  const ia = info(id);
  if (ia.formato === 'anthropic') return { 'x-api-key': chave, 'anthropic-version': require('./providers/anthropic').VERSAO_API };
  return { Authorization: `Bearer ${chave}`, ...(ia.cabecalhos || {}) };
}

// o que cada recusa quer dizer (texto fixo: nunca o corpo da resposta, que pode repetir a chave)
const POR_STATUS = Object.freeze(Object.assign(Object.create(null), {
  401: 'a chave foi recusada (401): confira se copiou a chave inteira e se ela ainda existe',
  403: 'a chave não tem permissão para listar os modelos (403)',
  402: 'a conta está sem crédito ou com a cobrança pendente (402)',
  429: 'limite de pedidos por minuto (429): espere um pouco',
}));

/**
 * Um GET com ESTA chave no endereço fixo da IA: o prazo, redirect: 'error' e, numa recusa, um erro com texto fixo
 * ({ status, chaveRecusada } para quem decide; { rede } quando nem chegou). `oQue` só entra no texto de um HTTP sem
 * explicação própria.
 */
async function pedirComChave(id, caminho, chave, { fetchFn = fetch, signal, oQue = 'a lista de modelos' } = {}) {
  const ia = info(id);
  const base = baseDe(id);
  const prazo = AbortSignal.timeout(PRAZO_LISTA_MS);
  let res;
  try {
    res = await fetchFn(base + caminho, { headers: cabecalhosDe(id, chave), redirect: 'error', signal: signal ? AbortSignal.any([signal, prazo]) : prazo });
  } catch (err) {
    if (signal && signal.aborted) throw err;
    throw Object.assign(new Error(`não consegui falar com ${new URL(base).host} (${err && err.name === 'TimeoutError' ? 'sem resposta em 15 s' : 'sem conexão'}).`), { rede: true });
  }
  if (!res || !res.ok) {
    try { await res?.body?.cancel?.(); } catch { /* nada a ler */ }
    const s = Number(res && res.status) || 0;
    throw Object.assign(new Error(`${ia.nome}: ${POR_STATUS[s] || `${oQue} respondeu HTTP ${s}`}.`), { status: s, chaveRecusada: s === 401 });
  }
  return res;
}

/** A lista que ESTA chave enxerga, sem o guardado (para listarModelos e para conferir uma chave antes de guardar). */
async function pedirLista(id, chave, { fetchFn, signal } = {}) {
  const ia = info(id);
  const res = await pedirComChave(id, ia.formato === 'anthropic' ? '/models?limit=1000' : '/models', chave, { fetchFn, signal });
  let dados;
  try { dados = JSON.parse(await lerCorpoLimitado(res, MAX_LISTA_BYTES)); } catch (err) {
    throw new Error(`${ia.nome}: a lista de modelos veio ${err && err.grande ? 'grande demais' : 'num formato que não entendi'}.`, { cause: err });
  }
  const itens = Array.isArray(dados && dados.data) ? dados.data : Array.isArray(dados && dados.models) ? dados.models : [];
  const nomes = [];
  const vistos = new Set();
  const somar = (v) => {
    const n = comoTexto(v).trim();
    if (n && MODELO_OK.test(n) && !vistos.has(n)) { vistos.add(n); nomes.push(n); }
  };
  for (const item of itens.slice(0, 5000)) {
    somar(item && (item.id || item.name));
    // a Mistral lista os apelidos ("mistral-large-latest") dentro do modelo: eles também valem num pedido
    if (item && Array.isArray(item.aliases)) for (const apelido of item.aliases.slice(0, 10)) somar(apelido);
  }
  return nomes;
}

// a conferência de uma chave: o OpenRouter em GET /key (a lista dele é pública: não confere nada), as outras pela lista
// de modelos. Devolve os nomes (null no OpenRouter) ou lança o erro de pedirComChave.
async function pedirConferencia(id, chave, { fetchFn, signal } = {}) {
  if (id === 'openrouter') {
    const res = await pedirComChave(id, '/key', chave, { fetchFn, signal, oQue: 'a conferência da chave' });
    try { await lerCorpoLimitado(res, 64 * 1024); } catch { /* a resposta só importa pelo status */ }
    return null;
  }
  return pedirLista(id, chave, { fetchFn, signal });
}

/**
 * Os nomes dos modelos que a chave enxerga (GET /models: não gasta crédito de geração). Lança um erro com texto fixo
 * (nunca o corpo da resposta nem a chave). `fetchFn` é trocável nos testes.
 */
async function listarModelos(id, { cfg = loadConfig(), fetchFn = fetch, forcar = false, signal } = {}) {
  const ia = info(id);
  if (!ia) throw new Error('IA desconhecida.');
  const chave = chaveDe(id, cfg);
  if (!chave) throw Object.assign(new Error(`sem chave do ${ia.nome}. Guarde com: gemini-code ia chave ${id}`), { semChave: true });
  const guardada = listas.get(id);
  if (!forcar && guardada && Date.now() - guardada.em < VALIDADE_LISTA_MS) return guardada.nomes;
  const nomes = await pedirLista(id, chave, { fetchFn, signal });
  listas.set(id, { em: Date.now(), nomes });
  return nomes;
}

/**
 * Confere uma chave ANTES de guardar, sem gastar crédito: lê a lista de modelos com ela (o OpenRouter mostra a
 * lista a qualquer um, então ele confere em GET /key). Devolve { ok, motivo, modelos?, recusada?, rede? }:
 * - ok: a empresa aceitou a chave (`modelos` = quantos ela enxerga, quando veio a lista);
 * - recusada: a empresa disse que a chave não vale (401): não guarde;
 * - qualquer outro problema (sem internet, 403, 429, crédito, um endereço que não respondeu): não deu para conferir,
 *   e `motivo` diz por quê (quem chama guarda com um aviso).
 * Nunca guarda nada nem a lista (a chave ainda não é a da pessoa), e nenhum texto repete a chave.
 */
async function conferirChave(id, chave, { fetchFn = fetch, signal } = {}) {
  const ia = info(id);
  if (!ia) return { ok: false, recusada: true, motivo: 'IA desconhecida.' };
  const problema = problemaNaChave(id, chave);
  if (problema) return { ok: false, recusada: true, motivo: problema };
  const c = comoTexto(chave).trim();
  try {
    const nomes = await pedirConferencia(id, c, { fetchFn, signal });
    if (!nomes) return { ok: true, motivo: `o ${ia.nome} aceitou a chave.` };
    return { ok: true, modelos: nomes.length, motivo: `o ${ia.nome} aceitou a chave (${nomes.length} ${nomes.length === 1 ? 'modelo' : 'modelos'} na lista).` };
  } catch (err) {
    if (signal && signal.aborted) throw err;
    const motivo = comoTexto(err && err.message) || `${ia.nome}: não deu para conferir.`;
    if (err && err.chaveRecusada) return { ok: false, recusada: true, motivo };
    return { ok: false, motivo, ...(err && err.rede ? { rede: true } : {}) };
  }
}

/**
 * Confere a chave que a IA usa HOJE (a guardada, ou a da variável do ambiente), sem gastar crédito: a mesma conferência
 * de antes de guardar (o OpenRouter em GET /key, as outras pela lista de modelos), e a lista nova entra no guardado (a
 * chave já é a da pessoa). Para o "gemini-code ia testar" e o "Testar tudo". Devolve
 * { ok, motivo, origem, nomes?, semChave?, recusada?, rede?, status? } (`nomes` só quando veio a lista; `motivo` sempre
 * começa com o nome da IA e nunca repete a chave). Nunca lança, a não ser num "Parar" (o `signal`).
 */
async function testarChave(id, { cfg = loadConfig(), fetchFn = fetch, signal } = {}) {
  const ia = info(id);
  if (!ia) return { ok: false, origem: null, motivo: 'IA desconhecida.' };
  const { chave, origem } = chaveCom(id, cfg);
  if (!chave) return { ok: false, origem, semChave: true, motivo: `${ia.nome}: sem chave (guarde com: gemini-code ia chave ${id}).` };
  const problema = problemaNaChave(id, chave);
  if (problema) return { ok: false, origem, recusada: true, motivo: `${ia.nome}: ${problema}` };
  try {
    const nomes = await pedirConferencia(id, chave, { fetchFn, signal });
    if (!nomes) return { ok: true, origem, motivo: `${ia.nome}: a chave vale (conferida em ${new URL(baseDe(id)).host}).` };
    listas.set(id, { em: Date.now(), nomes });
    return { ok: true, origem, nomes, motivo: `${ia.nome}: a chave vale (${nomes.length} ${nomes.length === 1 ? 'modelo' : 'modelos'} na lista).` };
  } catch (err) {
    if (signal && signal.aborted) throw err;
    const texto = comoTexto(err && err.message) || 'não deu para conferir.';
    // "não consegui falar com HOST" vem sem o nome: com várias IAs na tela, cada linha diz de quem é
    const motivo = texto.startsWith(`${ia.nome}: `) ? texto : `${ia.nome}: ${texto}`;
    return {
      ok: false, origem, motivo,
      ...(err && err.chaveRecusada ? { recusada: true } : {}), ...(err && err.rede ? { rede: true } : {}),
      ...(err && Number.isInteger(err.status) && err.status ? { status: err.status } : {}),
    };
  }
}

// versão de um nome ("gpt-5.2" -> [5, 2]; "grok-4" -> [4, 0])
function versao(m, re) {
  const r = re.exec(m);
  return r ? [Number(r[1]), Number(r[2] || 0)] : null;
}
const maisNovo = (a, b) => (b.v[0] - a.v[0]) || (b.v[1] - a.v[1]) || a.nome.length - b.nome.length;

/**
 * O modelo de conversa mais novo da lista, para as IAs sem nome fixo (os nomes mudam a cada versão). Só nomes de
 * conversa com ferramentas: nada de áudio, imagem, tempo real, busca, transcrição, voz ou incorporação. '' = nenhum.
 */
function escolherDaLista(id, nomes) {
  const ia = info(id);
  const lista = (Array.isArray(nomes) ? nomes : []).filter((n) => typeof n === 'string' && MODELO_OK.test(n));
  if (!ia || !ia.lista) return '';
  if (ia.lista === 'gpt') {
    // gpt-5, gpt-5.1, gpt-4.1, gpt-4o: só o nome puro (sem -mini, -nano, -pro, -codex, -chat-latest, -audio, data...)
    const re = /^gpt-(\d{1,2})(?:\.(\d{1,2}))?o?$/;
    const c = lista.map((nome) => ({ nome, v: versao(nome, re) })).filter((x) => x.v).sort(maisNovo);
    return c.length ? c[0].nome : '';
  }
  if (ia.lista === 'xai') {
    const re = /^grok-(\d{1,2})(?:\.(\d{1,2}))?(?:-latest)?$/;
    const c = lista.map((nome) => ({ nome, v: versao(nome, re) })).filter((x) => x.v).sort(maisNovo);
    return c.length ? c[0].nome : '';
  }
  if (ia.lista === 'groq') {
    // a Groq troca os modelos com frequência: a preferência é por família, o primeiro que a chave tiver
    const preferidos = [/^openai\/gpt-oss-120b$/, /^moonshotai\/kimi-k2/, /^meta-llama\/llama-4-maverick/, /^llama-3\.3-70b-versatile$/, /^qwen\/qwen3-32b$/];
    for (const re of preferidos) { const achado = lista.find((n) => re.test(n)); if (achado) return achado; }
    return '';
  }
  return '';
}

/**
 * O modelo para um pedido: o escolhido pela pessoa, o padrão da tabela ou o mais novo da lista da chave. Lança um
 * erro claro quando a lista não tem nenhum que sirva (a pessoa escolhe com gemini-code ia modelo).
 */
async function resolverModelo(id, { cfg = loadConfig(), fetchFn, signal } = {}) {
  const configurado = modeloConfigurado(id, cfg);
  if (configurado) return configurado;
  const nomes = await listarModelos(id, { cfg, fetchFn, signal });
  const escolhido = escolherDaLista(id, nomes);
  if (escolhido) return escolhido;
  throw new Error(`${IAS[id].nome}: não achei um modelo de conversa na lista da chave. Veja a lista com: gemini-code ia modelos ${id}; escolha com: gemini-code ia modelo ${id} NOME`);
}

/** Uma linha por IA para a pessoa (sem chave nenhuma): nome, se tem chave e de onde, o modelo e se é a que responde. */
function resumo(cfg = loadConfig()) {
  const emUso = iaEmUso(cfg);
  return IDS.map((id) => {
    const ia = IAS[id];
    const { origem } = chaveCom(id, cfg);
    return {
      id, nome: ia.nome, empresa: ia.empresa,
      chave: origem === 'guardada' ? 'guardada' : origem === 'ambiente' ? `do ambiente (${ia.ambiente})` : 'sem chave',
      temChave: Boolean(origem),
      modelo: modeloConfigurado(id, cfg) || '(o mais novo da lista da chave)',
      emUso: emUso === id,
      ondePegar: ia.ondePegar,
    };
  });
}

/** As chaves desta tabela que estão em uso (guardadas ou do ambiente), para a máscara das saídas. */
function chavesParaMascarar(cfg = loadConfig()) {
  const lista = [];
  for (const id of IDS) {
    const { chave } = chaveCom(id, cfg);
    if (chave) lista.push({ nome: IAS[id].ambiente, valor: chave });
  }
  return lista;
}

module.exports = {
  IAS, IDS, APELIDOS, CHAVE_OK, MODELO_OK, existe, info, rotulo, idDe, baseDe, chaveDe, chaveCom, modeloConfigurado, pareceChave, problemaNaChave,
  normalizarChave, guardarChave, apagarChave, guardarModelo, iaEmUso, nuvem, dependeDoGemini, listarModelos, conferirChave,
  testarChave, escolherDaLista, resolverModelo, resumo, chavesParaMascarar, esquecerListas,
  _testes: {
    definir({ bases = null } = {}) { testes.bases = bases; },
    esquecer() { testes.bases = null; listas.clear(); },
  },
};
