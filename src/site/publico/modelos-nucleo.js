/* modelos-nucleo.js (v0.107.0) — todos os modelos de resposta, para escolher no Normal e no Ultra. O mesmo arquivo roda
 * nas páginas, na versão web e no Node (o site do celular e o terminal):
 *   - ler(bruto): um item da lista de modelos de qualquer empresa (cada uma manda de um jeito) num formato só;
 *   - responde(item, ia): se é um modelo que conversa. As listas misturam os de imagem, voz, vídeo, tradução ao vivo,
 *     moderação e busca por semelhança; quem não responde texto fica de fora. Quando a empresa diz o que o modelo faz,
 *     vale o que ela diz; sem isso, o nome;
 *   - nomeLegivel(id): "gemini-3.6-flash-lite" vira "Gemini 3.6 Flash-Lite"; o id certo continua aparecendo embaixo;
 *   - arrumar(ia, lista): os que respondem, o mais novo primeiro, as versões com data no fim, com as marcas (rápido, mais
 *     forte, prévia, grátis);
 *   - procurar(lista, texto): a busca, sem acento nem maiúscula;
 *   - lerEscolha/escreverEscolha: o valor guardado ('' = automático; "gemini-..." = um modelo do Gemini; "claude:NOME" =
 *     um modelo de outra IA; "claude:" = o de sempre dessa IA);
 *   - consertoDoPedido/consertar: a lista da chave do Gemini traz modelos que não aceitam tudo (um Gemma pequeno não tem
 *     a instrução do sistema, ferramentas ou visão). O Google diz qual parte recusou, e o pedido vai de novo sem ela.
 * Nenhum nome de modelo mora aqui: eles vêm da lista da chave da pessoa, e só passam por estas regras. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiModelos = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // o mesmo formato de src/ias.js: os nomes do OpenRouter têm "/" e ":"
  const MODELO_OK = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
  // o que a chave do Gemini serve por generateContent e conversa: os Gemini, os Gemma (abertos) e os LearnLM (estudo)
  const GEMINI_OK = /^(?:gemini|gemma|learnlm)-[a-z0-9.-]{1,60}$/;
  const IA_OK = /^[a-z][a-z0-9-]{0,30}$/;
  const MAX_ITENS = 5000;
  const MAX_NOME = 80;

  const comoTexto = (t) => (typeof t === 'string' ? t : '');
  const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const campo = (o, k) => (ehObjeto(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  // eslint-disable-next-line no-control-regex -- tirar os controles e os invisíveis do nome que vem de fora é o objetivo
  const INVISIVEIS = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|\u034f|[\ufe00-\ufe0f]/g;
  /** Uma linha curta, sem controles nem caracteres invisíveis (o nome vem de fora e aparece na tela). */
  const limpar = (t, max = MAX_NOME) => comoTexto(t).replace(INVISIVEIS, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const semAcento = (t) => comoTexto(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // ------------------------------------------------------------------------------------------------------------------
  // Um item da lista de qualquer empresa
  // ------------------------------------------------------------------------------------------------------------------
  const listaDeTextos = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => x.toLowerCase()).slice(0, 20) : null);
  const primeiro = (...vs) => vs.find((v) => v !== undefined && v !== null);
  function numero(v) {
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  /** Quando o modelo saiu, em segundos (created em segundos ou milissegundos; created_at em ISO). */
  function quando(bruto) {
    const n = numero(primeiro(campo(bruto, 'created'), campo(bruto, 'created_at'), campo(bruto, 'createdAt')));
    if (n !== null) return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
    const iso = comoTexto(primeiro(campo(bruto, 'created_at'), campo(bruto, 'createdAt'), campo(bruto, 'released_at')));
    const t = /^\d{4}-\d{2}-\d{2}/.test(iso) ? Date.parse(iso) : NaN;
    return Number.isFinite(t) && t > 0 ? Math.floor(t / 1000) : 0;
  }
  const LIDOS = new WeakSet(); // os itens que ler() já devolveu (uma marca no próprio objeto podia vir de fora)
  const TIPOS_QUE_CONVERSAM = Object.freeze(['chat', 'language', 'text', 'code', 'llm', 'vlm', 'text-generation', 'chat-completion']);
  const TIPOS_QUE_NAO = Object.freeze(['image', 'embedding', 'embeddings', 'moderation', 'rerank', 'reranking', 'audio', 'video', 'speech', 'transcribe', 'transcription', 'tts', 'stt', 'realtime', 'text-to-image', 'text-to-video', 'text-to-speech', 'automatic-speech-recognition']);

  /**
   * Um item da lista de modelos (de qualquer empresa) num formato só, ou null:
   * { id, exibir, criado, contexto, saidas, entradas, conversa, gratis, ferramentas }. `conversa`: true/false quando a
   * empresa diz o que o modelo faz; null quando só dá para saber pelo nome.
   */
  function ler(bruto) {
    const b = typeof bruto === 'string' ? { id: bruto } : bruto;
    if (!ehObjeto(b)) return null;
    if (LIDOS.has(b)) return b; // já passou por aqui (src/ias.js guarda a lista lida)
    const temId = typeof campo(b, 'id') === 'string';
    const id = (temId ? b.id : comoTexto(campo(b, 'name'))).trim().replace(/^models\//, '');
    if (!MODELO_OK.test(id)) return null;
    const arq = campo(b, 'architecture');
    const mod = campo(b, 'modalities');
    const cap = campo(b, 'capabilities');
    const saidas = listaDeTextos(primeiro(campo(arq, 'output_modalities'), campo(b, 'output_modalities'), campo(b, 'supported_output_modalities'), campo(mod, 'output')));
    const entradas = listaDeTextos(primeiro(campo(arq, 'input_modalities'), campo(b, 'input_modalities'), campo(b, 'supported_input_modalities'), campo(mod, 'input')));
    const tipo = comoTexto(primeiro(campo(b, 'model_type'), campo(b, 'type'))).toLowerCase();
    const metodos = listaDeTextos(campo(b, 'supportedGenerationMethods')); // o Gemini
    let conversa = null;
    if (typeof campo(cap, 'completion_chat') === 'boolean') conversa = cap.completion_chat; // a Mistral
    else if (typeof campo(b, 'supports_chat') === 'boolean') conversa = b.supports_chat; // a Fireworks
    else if (TIPOS_QUE_NAO.includes(tipo)) conversa = false;
    else if (TIPOS_QUE_CONVERSAM.includes(tipo)) conversa = true;
    if (saidas && saidas.length) conversa = conversa !== false && saidas.every((s) => s === 'text');
    if (metodos && !metodos.includes('generatecontent')) conversa = false;
    const preco = campo(b, 'pricing');
    const zero = (v) => numero(v) === 0;
    const gratis = /:free$/.test(id) || (ehObjeto(preco) && zero(campo(preco, 'prompt')) && zero(campo(preco, 'completion')));
    const parametros = listaDeTextos(campo(b, 'supported_parameters'));
    const ferramentas = parametros ? parametros.includes('tools') : typeof campo(cap, 'function_calling') === 'boolean' ? cap.function_calling : null;
    const exibir = limpar(primeiro(campo(b, 'display_name'), campo(b, 'displayName'), temId ? campo(b, 'name') : undefined, ''));
    const lido = {
      id, exibir: exibir === id ? '' : exibir, criado: quando(b),
      contexto: numero(primeiro(campo(b, 'context_length'), campo(b, 'context_window'), campo(b, 'max_context_length'), campo(b, 'max_input_tokens'), campo(b, 'inputTokenLimit'), campo(b, 'context_size'))) || 0,
      entradas, saidas, conversa, gratis, ferramentas,
    };
    LIDOS.add(lido);
    return lido;
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Quem responde
  // ------------------------------------------------------------------------------------------------------------------
  const palavras = (lista) => new RegExp(`(?:^|[^a-z0-9])(?:${lista.join('|')})(?=$|[^a-z0-9])`);
  // nunca conversam, mesmo quando a lista diz que a saída é texto: os que medem, vigiam, transcrevem ou leem páginas
  const NUNCA = palavras(['embed', 'embeds', 'embedding', 'embeddings', 'embedqa', 'rerank', 'reranker', 'reranking', 'rerankqa', 'retriever', 'reward',
    'moderation', 'guard', 'guardian', 'guardrail', 'guardrails', 'safeguard', 'shieldgemma', 'nemoguard', 'ocr', 'tts', 'transcribe', 'transcription',
    'transcriber', 'whisper', 'asr', 'stt', 'dall-e', 'sora', 'veo', 'imagen', 'lyria', 'aqa', 'container', 't2v', 'i2v', 'r2v', 's2v', 't2i', 'i2i']);
  // sem a empresa dizer o que o modelo faz: o nome diz que ele é de outra coisa
  const PELO_NOME = palavras(['image', 'images', 'imagine', 'banana', 'video', 'genie', 'music', 'audio', 'voice', 'speech', 'orpheus', 'playai',
    'live', 'realtime', 'streaming', 'translate', 'robotics', 'computer-use', 'deep-research', 'decision', 'decisions', 'parse',
    'multi-agent', 'flux', 'sdxl', 'stable-diffusion', 'seedream', 'seedance', 'ideogram', 'recraft', 'kling', 'hailuo', 'cogview', 'cogvideox',
    'kokoro', 'playground', 'clip', 'nvclip', 'bge', 'gte', 'e5', 'colbert', 'rank', 'babbage', 'davinci', 'turbo-instruct', 'parakeet', 'canary',
    'riva', 'fim']);
  /** O modelo responde texto numa conversa? `item`: o de ler(), ou só o nome. */
  function responde(item, ia = '') {
    const m = ler(item);
    if (!m || m.conversa === false) return false;
    const nome = m.id.toLowerCase();
    if (NUNCA.test(nome)) return false;
    if (ia === 'gemini' && (!GEMINI_OK.test(m.id) || /^gemini-omni-/.test(nome))) return false; // o Omni do Gemini faz vídeo
    return m.conversa === true || !PELO_NOME.test(nome);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // O nome para a pessoa
  // ------------------------------------------------------------------------------------------------------------------
  const tabela = (o) => Object.freeze(Object.assign(Object.create(null), o));
  const daTabela = (t, k) => (Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined);
  const ESCRITA = tabela({
    gpt: 'GPT', chatgpt: 'ChatGPT', oss: 'OSS', glm: 'GLM', llm: 'LLM', vl: 'VL', moe: 'MoE', ai: 'AI', openai: 'OpenAI', deepseek: 'DeepSeek',
    minimax: 'MiniMax', learnlm: 'LearnLM', ernie: 'ERNIE', mimo: 'MiMo', sabia: 'Sabiá', sabiazinho: 'Sabiazinho', openrouter: 'OpenRouter',
    api: 'API', lfm: 'LFM', olmo: 'OLMo', exaone: 'EXAONE', qwq: 'QwQ', xl: 'XL', codex: 'Codex', smollm: 'SmolLM', internlm: 'InternLM', nemo: 'Nemo',
  });
  const FAMILIA_COLADA = /^(?:gpt)$/; // "GPT-6.2 Sol", não "GPT 6.2 Sol"
  // o que o nome diz sobre a versão, e não sobre o modelo: sai do nome e vira um aviso ao lado
  const DE_PREVIA = Object.freeze(['preview', 'exp', 'experimental', 'beta', 'alpha']);
  const DATAS = [
    [/[-@](20\d{2})-(\d{2})-(\d{2})$/, (m) => `${m[3]}/${m[2]}/${m[1]}`],
    [/[-@](20\d{2})(\d{2})(\d{2})$/, (m) => `${m[3]}/${m[2]}/${m[1]}`],
    [/-(\d{2})-(20\d{2})$/, (m) => `${m[1]}/${m[2]}`],
    [/-(\d{4})$/, (m) => m[1]],
    [/-(00\d)$/, (m) => m[1]],
  ];
  /** O nome em partes: { base, data, previa, sempreNovo, daPessoa }. `base` é o que vem depois da última barra. */
  function partesDoNome(id) {
    let t = comoTexto(id);
    const daPessoa = /^ft:/.test(t); // um modelo da OpenAI ajustado pela pessoa: ft:BASE:conta::codigo
    if (daPessoa) t = t.split(':')[1] || t;
    t = t.replace(/:[a-z0-9-]+$/i, '').split('/').pop() || t; // ":free", ":thinking", ":latest"
    let data = '';
    let previa = false;
    let sempreNovo = false;
    for (let i = 0; i < 6; i++) {
      const antes = t;
      if (!data) for (const [re, escrever] of DATAS) { const m = re.exec(t); if (m) { data = escrever(m); t = t.slice(0, m.index); break; } }
      if (/-latest$/i.test(t)) { sempreNovo = true; t = t.slice(0, -7); }
      const ultima = /-([a-z]+)$/i.exec(t);
      if (ultima && DE_PREVIA.includes(ultima[1].toLowerCase())) { previa = true; t = t.slice(0, ultima.index); }
      if (t === antes) break;
    }
    // a prévia no meio ("gemini-3.1-pro-preview-customtools"): sai do nome do mesmo jeito
    const meio = t.replace(new RegExp(`-(?:${DE_PREVIA.join('|')})(?=-)`, 'gi'), '');
    if (meio !== t) { previa = true; t = meio; }
    return { base: t || comoTexto(id), data, previa, sempreNovo, daPessoa };
  }
  function palavra(p) {
    if (/[A-Z]/.test(p)) return p; // já veio escrito do jeito da empresa ("Llama", "Instruct")
    const fixa = daTabela(ESCRITA, p);
    if (fixa) return fixa;
    if (/^\d+(?:\.\d+)?[bkm]$/.test(p) || /^a\d+b$/.test(p) || /^[a-z]\d+(?:\.\d+)?$/.test(p)) return /^o\d/.test(p) ? p : p.toUpperCase(); // 27b, a4b, k3, v4, r1; o3 fica
    return p.charAt(0).toUpperCase() + p.slice(1);
  }
  /**
   * O nome para mostrar. `exibir`: o nome que a empresa deu (vale quando existe). Sem ele, sai do id: "claude-opus-4-5"
   * é "Claude Opus 4.5"; a prévia, o "sempre o mais novo" e a data vão entre parênteses.
   */
  function nomeLegivel(id, exibir = '') {
    const pronto = limpar(exibir);
    if (pronto && pronto.toLowerCase() !== comoTexto(id).toLowerCase()) return pronto;
    const p = partesDoNome(id);
    const pedacos = p.base.split(/[-_\s]+/).filter(Boolean);
    const juntos = [];
    for (let i = 0; i < pedacos.length; i++) {
      // "opus-4-5" é a versão 4.5: dois números curtos seguidos ("ministral-3-14b" não: o segundo é o tamanho)
      if (/^\d{1,2}$/.test(pedacos[i]) && /^\d{1,2}$/.test(pedacos[i + 1] || '')) { juntos.push(`${pedacos[i]}.${pedacos[i + 1]}`); i++; continue; }
      if (pedacos[i].toLowerCase() === 'it' && i === pedacos.length - 1 && i > 0) continue; // "gemma-4-31b-it" (o "it" é de instruções)
      juntos.push(pedacos[i]);
    }
    let nome = '';
    juntos.forEach((x, i) => {
      const antes = (juntos[i - 1] || '').toLowerCase();
      const colado = (FAMILIA_COLADA.test(antes) && (/^\d/.test(x) || x.toLowerCase() === 'oss')) || (antes === 'flash' && x.toLowerCase() === 'lite');
      nome += (i ? (colado ? '-' : ' ') : '') + palavra(x);
    });
    const avisos = [p.daPessoa ? 'ajustado por você' : '', p.sempreNovo ? 'sempre o mais novo' : '', p.previa ? 'prévia' : '', p.data].filter(Boolean);
    return limpar(`${nome || id}${avisos.length ? ` (${avisos.join(', ')})` : ''}`);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // A ordem, as marcas e a busca
  // ------------------------------------------------------------------------------------------------------------------
  const RAPIDO = palavras(['flash', 'lite', 'mini', 'nano', 'haiku', 'small', 'tiny', 'instant', 'fast', 'highspeed', 'air', 'turbo', 'edge']);
  const FORTE = palavras(['pro', 'opus', 'fable', 'mythos', 'ultra', 'max', 'large', 'heavy']);
  const LITE = palavras(['lite', 'nano', 'tiny']);
  /** As marcas de um modelo, na ordem em que aparecem: 'grátis', 'mais forte' ou 'rápido', e 'prévia'. */
  function marcas(item) {
    const m = ler(item);
    if (!m) return [];
    const nome = partesDoNome(m.id).base.toLowerCase();
    const rapido = RAPIDO.test(nome);
    return [m.gratis ? 'grátis' : '', FORTE.test(nome) && !rapido ? 'mais forte' : rapido ? 'rápido' : '', partesDoNome(m.id).previa ? 'prévia' : ''].filter(Boolean);
  }
  /**
   * A versão do nome num número que dá para comparar (3.6 -> 306, 5.11 -> 511; 0 = não diz). O tamanho ("70b") e as
   * datas não são versões. Só na xAI "4.20" é a 4.2 (ela veio antes da 4.3); nas outras, 3.10 vem depois da 3.9.
   */
  function versao(id) {
    const base = partesDoNome(id).base.toLowerCase();
    const m = /(?:^|[a-z-])(\d{1,2})(?:[.-](\d{1,2}))?(?![\d.]*[a-z]*\d*b(?:$|[^a-z0-9]))(?=$|[^0-9.])/.exec(base);
    if (!m) return 0;
    const menor = m[2] || '0';
    return Number(m[1]) * 100 + Number(/^grok/.test(base) && menor.length === 2 && menor.endsWith('0') ? menor[0] : menor);
  }
  // na chave do Gemini vêm três famílias: os Gemini primeiro, depois os Gemma (abertos, menores) e os LearnLM (estudo)
  const ordemDaFamilia = (id) => (/^gemini-/.test(id) ? 0 : /^gemma-/.test(id) ? 1 : 2);
  const ordemDoTipo = (nome) => (LITE.test(nome) ? 3 : RAPIDO.test(nome) ? 2 : FORTE.test(nome) ? 0 : 1);

  /**
   * Os modelos de resposta da lista de uma IA, prontos para a tela: [{ id, nome, marcas, contexto, datado, ferramentas }].
   * O mais novo primeiro (pela data que a empresa dá ou, sem ela, pela versão do nome); as versões com data (a mesma de
   * um nome que já está na lista) e as prévias depois das estáveis da mesma versão.
   */
  function arrumar(ia, lista) {
    const vistos = new Set();
    const itens = [];
    for (const bruto of (Array.isArray(lista) ? lista : []).slice(0, MAX_ITENS)) {
      const m = ler(bruto);
      if (!m || vistos.has(m.id) || !responde(m, ia)) continue;
      vistos.add(m.id);
      itens.push(m);
    }
    const nomes = new Set(itens.map((m) => m.id));
    // a data só ordena quando ela diz alguma coisa (há empresa que manda a mesma em todos, ou a de agora)
    const datas = new Set(itens.map((m) => m.criado).filter(Boolean));
    const comData = datas.size > 1 && itens.filter((m) => m.criado).length >= itens.length * 0.8;
    const prontos = itens.map((m) => {
      const p = partesDoNome(m.id);
      const semData = p.data ? m.id.slice(0, m.id.length - (m.id.length - (m.id.lastIndexOf(p.base) + p.base.length))) : '';
      return {
        m, previa: p.previa, comDataNoNome: Boolean(p.data), versao: p.sempreNovo && !versao(m.id) ? Infinity : versao(m.id), tipo: ordemDoTipo(p.base.toLowerCase()),
        datado: Boolean(p.data && semData && semData !== m.id && nomes.has(semData)),
      };
    });
    prontos.sort((a, b) => (Number(a.datado) - Number(b.datado))
      || (ia === 'gemini' ? ordemDaFamilia(a.m.id) - ordemDaFamilia(b.m.id) : 0)
      || (comData ? b.m.criado - a.m.criado : 0)
      || (b.versao === a.versao ? 0 : b.versao - a.versao)
      || (Number(a.previa) - Number(b.previa)) || (a.tipo - b.tipo) || (Number(a.comDataNoNome) - Number(b.comDataNoNome)) || (a.m.id < b.m.id ? -1 : 1));
    return prontos.map(({ m, datado }) => ({
      id: m.id, nome: nomeLegivel(m.id, m.exibir), marcas: marcas(m), ...(m.contexto ? { contexto: m.contexto } : {}),
      ...(datado ? { datado: true } : {}), ...(m.ferramentas === false ? { semFerramentas: true } : {}),
    }));
  }

  /**
   * A busca na lista pronta: todas as palavras, no nome, no id ou nas marcas. Vazio devolve a lista inteira. `nomes`: como
   * se chama o dono da lista ("openrouter", "OpenRouter"): só o nome dele traz tudo, e "openrouter llama" acha os Llama de lá.
   */
  function procurar(lista, texto, nomes = []) {
    const ps = semAcento(texto).slice(0, 80).split(/\s+/).filter(Boolean);
    const itens = Array.isArray(lista) ? lista : [];
    if (!ps.length) return itens;
    const donos = (Array.isArray(nomes) ? nomes : []).map(semAcento).filter(Boolean);
    if (donos.includes(ps.join(' '))) return itens;
    const com = (palavrasDaBusca) => itens.filter((m) => {
      const onde = semAcento(`${m.nome} ${m.id} ${(m.marcas || []).join(' ')}`);
      return palavrasDaBusca.every((p) => onde.includes(p));
    });
    const achados = com(ps);
    if (achados.length) return achados;
    const doDono = new Set(donos.flatMap((d) => d.split(/[^a-z0-9.]+/)));
    const resto = ps.filter((p) => !doDono.has(p));
    return !resto.length ? itens : resto.length < ps.length ? com(resto) : [];
  }

  // ------------------------------------------------------------------------------------------------------------------
  // A escolha guardada
  // ------------------------------------------------------------------------------------------------------------------
  /**
   * O valor guardado (o Normal ou o Ultra): { ia: '', modelo: '' } é o automático; { ia: 'gemini', modelo }; { ia:
   * 'claude', modelo } (modelo '' = o de sempre dessa IA). `existe(id)` diz se a IA está na tabela (src/ias.js). null =
   * não é uma escolha que valha.
   */
  function lerEscolha(valor, existe = () => false) {
    if (typeof valor !== 'string') return null;
    const v = valor.trim();
    if (!v || v === 'auto') return { ia: '', modelo: '' };
    if (GEMINI_OK.test(v)) return { ia: 'gemini', modelo: v };
    const i = v.indexOf(':');
    const id = i > 0 ? v.slice(0, i) : '';
    if (!IA_OK.test(id)) return null;
    const modelo = v.slice(i + 1).trim();
    if (id === 'gemini') return GEMINI_OK.test(modelo) ? { ia: 'gemini', modelo } : null;
    return existe(id) === true && (!modelo || MODELO_OK.test(modelo)) ? { ia: id, modelo } : null;
  }
  /** O contrário: o texto que fica guardado. */
  const escreverEscolha = (ia, modelo) => (!ia ? '' : ia === 'gemini' ? modelo : `${ia}:${modelo}`);
  /**
   * Quem responde, em poucas palavras: o nome do modelo e, quando ele não diz de quem é (ou a mesma chave serve modelos de
   * várias empresas), o nome da IA antes: "Claude Opus 9", "OpenRouter · Llama 4 Maverick", "Cohere · Command A".
   */
  function rotuloDaEscolha({ nome = '', varias = false } = {}, modelo = '', exibir = '') {
    const daIa = limpar(nome);
    if (!modelo) return daIa;
    const doModelo = nomeLegivel(modelo, exibir);
    return !daIa || (!varias && semAcento(doModelo).includes(semAcento(daIa))) ? doModelo : `${daIa} · ${doModelo}`;
  }

  // ------------------------------------------------------------------------------------------------------------------
  // O pedido ao Gemini que um modelo recusou por uma parte dele
  // ------------------------------------------------------------------------------------------------------------------
  const NAO_TEM = /(?:not|n't|no longer)\s+(?:be\s+|currently\s+|yet\s+)?(?:enabl|support|availab|allow|accept)|unsupported|cannot|can't/i;
  const MAX_RESULTADO = 4000; // o resultado de uma ferramenta que vira texto
  const partesDe = (corpo) => (Array.isArray(campo(corpo, 'contents')) ? corpo.contents : []).flatMap((c) => (Array.isArray(campo(c, 'parts')) ? c.parts : []));
  const temMidia = (corpo, tipo) => partesDe(corpo).some((p) => comoTexto(campo(campo(p, 'inlineData'), 'mimeType')).startsWith(tipo));
  /**
   * O que tirar deste pedido (o corpo que foi para o Gemini) quando ele volta com um 400, ou '': 'sistema' (a instrução
   * passa para dentro da primeira fala), 'ferramentas' (as chamadas viram texto), 'imagens' ou 'audios' (o modelo não vê
   * ou não ouve: quem chama decide se outro modelo responde). O pensamento e o JSON já têm o conserto deles.
   */
  function consertoDoPedido(erro, corpo) {
    if (campo(erro, 'status') !== 400) return '';
    const m = comoTexto(campo(erro, 'mensagem')).slice(0, 2000);
    if (!m || !NAO_TEM.test(m)) return '';
    if (campo(corpo, 'systemInstruction') && /(?:developer|system)[ _-]?(?:instruction|prompt|message|role)/i.test(m)) return 'sistema';
    if (campo(corpo, 'tools') && /function[ _-]?(?:call|declaration)|tool[ _-]?(?:use|call|config)|\btools?\b/i.test(m)) return 'ferramentas';
    if (temMidia(corpo, 'image/') && /image|vision|multimodal|input modalit/i.test(m) && !/audio|video/i.test(m)) return 'imagens';
    if (temMidia(corpo, 'audio/') && (/audio/i.test(m) || (/input modalit/i.test(m) && !/image|vision/i.test(m)))) return 'audios';
    return '';
  }
  /** Uma parte de ferramenta em texto (o modelo que não tem ferramentas recusa a chamada e o resultado no histórico). */
  function ferramentaEmTexto(p) {
    const fc = campo(p, 'functionCall');
    if (fc) return `[usei a ferramenta ${limpar(campo(fc, 'name'), 64)}]`;
    const r = campo(campo(p, 'functionResponse'), 'response');
    let t = typeof r === 'string' ? r : comoTexto(campo(r, 'resultado')) || comoTexto(campo(r, 'result')) || comoTexto(campo(r, 'erro')) || comoTexto(campo(r, 'error'));
    if (!t) { try { t = JSON.stringify(r) || ''; } catch { t = ''; } }
    return `[resultado de ${limpar(campo(campo(p, 'functionResponse'), 'name'), 64)}: ${t.slice(0, MAX_RESULTADO)}]`;
  }
  /** O mesmo pedido sem a parte recusada (um objeto novo: o histórico de quem chamou não muda). */
  function consertar(corpo, conserto) {
    if (conserto === 'sistema') {
      const { systemInstruction, ...resto } = corpo;
      const texto = (Array.isArray(campo(systemInstruction, 'parts')) ? systemInstruction.parts : []).map((p) => comoTexto(campo(p, 'text'))).filter(Boolean).join('\n\n');
      if (!texto) return resto;
      const contents = Array.isArray(resto.contents) ? resto.contents : [];
      const inicio = { text: `[Instruções para você, válidas na conversa inteira]\n${texto}\n[Fim das instruções. O que vem agora é a conversa com a pessoa.]` };
      return contents.length && contents[0].role === 'user'
        ? { ...resto, contents: [{ ...contents[0], parts: [inicio, ...(contents[0].parts || [])] }, ...contents.slice(1)] }
        : { ...resto, contents: [{ role: 'user', parts: [inicio] }, ...contents] };
    }
    const trocar = (f) => ({
      ...corpo,
      contents: (corpo.contents || []).map((c) => (Array.isArray(campo(c, 'parts')) && c.parts.some((p) => f(p) !== p) ? { ...c, parts: c.parts.map(f) } : c)),
    });
    if (conserto === 'ferramentas') {
      const novo = trocar((p) => (campo(p, 'functionCall') || campo(p, 'functionResponse') ? { text: ferramentaEmTexto(p) } : p));
      delete novo.tools;
      delete novo.toolConfig;
      return novo;
    }
    const midia = conserto === 'imagens' ? 'image/' : conserto === 'audios' ? 'audio/' : '';
    if (!midia) return corpo;
    const nota = conserto === 'imagens' ? '[aqui vai uma imagem que este modelo não consegue ver: diga isso à pessoa]' : '[aqui vai um áudio que este modelo não consegue ouvir: diga isso à pessoa]';
    return trocar((p) => (comoTexto(campo(campo(p, 'inlineData'), 'mimeType')).startsWith(midia) ? { text: nota } : p));
  }
  /** O aviso para a pessoa, só do que muda o que ela recebe ('' = um detalhe do formato). */
  function avisoDoConserto(conserto, modelo) {
    const nome = nomeLegivel(modelo);
    if (conserto === 'ferramentas') return `O ${nome} não usa ferramentas: ele responde aqui só conversando.`;
    if (conserto === 'imagens') return `O ${nome} não vê imagens.`;
    if (conserto === 'audios') return `O ${nome} não ouve áudio.`;
    return '';
  }

  return Object.freeze({
    MODELO_OK, GEMINI_OK, MAX_ITENS, ler, responde, nomeLegivel, partesDoNome, marcas, versao, arrumar, procurar, lerEscolha, escreverEscolha, rotuloDaEscolha,
    limpar,
    consertoDoPedido, consertar, avisoDoConserto,
  });
});
