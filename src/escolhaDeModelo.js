'use strict';
// src/escolhaDeModelo.js (v0.107.0) — quem responde no Normal e no Ultra, escolhido entre TODOS os modelos de resposta que a
// pessoa tem: os da chave do Gemini (Gemini, Gemma, LearnLM), os de cada outra IA com chave (src/ias.js) e, no aparelho, os
// locais (Ollama, llama.cpp, code-ia e a API compatível com a OpenAI). O mesmo arquivo serve o site do celular, o terminal
// e a versão web (dentro do ias-web.js): o que muda de um lugar para o outro é só como a lista de modelos é lida (`ler`).
//
// O valor de uma escolha é um texto (site/publico/modelos-nucleo.js lerEscolha): '' = automático; "gemini-3.6-pro" = um
// modelo da chave do Gemini; "claude:claude-opus-9" = um modelo de outra IA; "claude:" = o de sempre dela. No config, o
// Normal mora em provider + model (o Gemini) ou iaModelos (as outras), e o Ultra em modeloUltra (o texto inteiro).
//
// Nada aqui grava nem vai à rede: planejar() diz o que mudar no config (quem chama salva), e nada que sai daqui leva uma
// chave: só se ela existe.
const ias = require('./ias');
const MN = require('./site/publico/modelos-nucleo');

const comoTexto = (t) => (typeof t === 'string' ? t.trim() : '');
const MAX_VALOR = 200;

// o que roda no aparelho (ou no endereço que a pessoa pôs no config): só no gemini-code instalado
const LOCAIS = Object.freeze(Object.assign(Object.create(null), {
  ollama: Object.freeze({ id: 'ollama', nome: 'Ollama', rotulo: 'Ollama (neste aparelho)', campo: 'ollamaModel' }),
  llamacpp: Object.freeze({ id: 'llamacpp', nome: 'llama.cpp', rotulo: 'llama.cpp (neste aparelho)', campo: '' }),
  'code-ia': Object.freeze({ id: 'code-ia', nome: 'code-ia', rotulo: 'code-ia (neste aparelho)', campo: '' }),
  openai: Object.freeze({ id: 'openai', nome: 'Sua API', rotulo: 'A sua API compatível com a OpenAI', campo: 'openaiModel' }),
}));
const ehLocal = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(LOCAIS, id);
const existe = (id) => ias.existe(id) || ehLocal(id);

const temGemini = (cfg) => Boolean(cfg && (cfg.apiKey || cfg.apiKeyLocked));
const provedorDe = (cfg) => comoTexto(cfg.provider) || 'hybrid';
/** O modelo que a pessoa escolheu para uma IA ('' = o de sempre dela). */
function modeloDaPessoa(id, cfg) {
  const escolhidos = cfg.iaModelos !== null && typeof cfg.iaModelos === 'object' && !Array.isArray(cfg.iaModelos) ? cfg.iaModelos : {};
  const m = Object.prototype.hasOwnProperty.call(escolhidos, id) ? comoTexto(escolhidos[id]) : '';
  return m && ias.modeloConfigurado(id, cfg) === m ? m : '';
}

/**
 * Uma escolha pronta para mostrar: { valor, ia, modelo, automatico, rotulo }. `modelo` é o que vai responder ('' quando só
 * a lista da chave diz: o mais novo dela).
 */
function descrever(ia, modelo, cfg, { valor = MN.escreverEscolha(ia, modelo), automatico = false } = {}) {
  const pronto = (m, rotulo) => ({ valor, ia, modelo: m, automatico, rotulo });
  if (ia === 'gemini') return pronto(modelo, MN.nomeLegivel(modelo) || 'Gemini'); // "Gemini 3.6 Flash", "Gemma 4 31B"
  if (ias.existe(ia)) {
    const info = ias.info(ia);
    const m = modelo || ias.modeloConfigurado(ia, valor ? { ...cfg, iaModelos: undefined } : cfg);
    return pronto(m, m ? MN.rotuloDaEscolha(info, m) : `${info.nome} (o mais novo)`);
  }
  if (ia === 'ollama') { const m = modelo || comoTexto(cfg.ollamaModel); return pronto(m, `${MN.limpar(m) || 'Ollama'} (local)`); }
  if (ia === 'openai') { const m = modelo || comoTexto(cfg.openaiModel); return pronto(m, m ? `Sua API · ${MN.nomeLegivel(m)}` : 'Sua API'); }
  if (ia === 'code-ia') return pronto('', 'code-ia (local)');
  return pronto('', 'Modelo local');
}

/**
 * Quem responde no Normal. `padrao`: o modelo do Gemini de quem nunca escolheu (na versão web, o que a lista da chave deu).
 * O automático do aparelho é o local nos pedidos simples e a nuvem nos pesados; no site, com chave, é sempre a nuvem.
 * `semLocal` (a versão web, que não tem modelo local): sem a chave do Gemini, o automático é a primeira IA com chave.
 */
function normal(cfg = {}, { padrao = '', semLocal = false } = {}) {
  const p = provedorDe(cfg);
  if (ias.existe(p)) { const m = modeloDaPessoa(p, cfg); return descrever(p, m, cfg); }
  if (ehLocal(p)) return descrever(p, LOCAIS[p].campo ? comoTexto(cfg[LOCAIS[p].campo]) : '', cfg);
  if (p === 'gemini') return descrever('gemini', comoTexto(cfg.model), cfg);
  const nuvem = ias.nuvem(cfg);
  if (nuvem.provider !== 'gemini') return { ...descrever(nuvem.provider, comoTexto(nuvem.model), cfg, { valor: '', automatico: true }), ...(nuvem.temChave ? {} : { ia: 'llamacpp', modelo: '', rotulo: 'Modelo local' }) };
  if (!temGemini(cfg)) {
    const comChave = semLocal ? ias.IDS.find((id) => ias.chaveDe(id, cfg)) || 'gemini' : 'llamacpp';
    return descrever(comChave, ias.existe(comChave) ? modeloDaPessoa(comChave, cfg) : '', cfg, { valor: '', automatico: true });
  }
  const m = comoTexto(cfg.model);
  return m && padrao && m !== padrao ? descrever('gemini', m, cfg) : descrever('gemini', m || padrao, cfg, { valor: '', automatico: true });
}

/** A escolha do Ultra que está no config e ainda vale (a IA existe e tem chave), ou null (o automático). */
function escolhaDoUltra(cfg = {}) {
  const e = MN.lerEscolha(comoTexto(cfg.modeloUltra).slice(0, MAX_VALOR), existe);
  if (!e || !e.ia || (e.modelo && ias.pareceChave(e.modelo, cfg))) return null;
  if (e.ia === 'gemini') return temGemini(cfg) ? e : null;
  return ias.existe(e.ia) && !ias.chaveDe(e.ia, cfg) ? null : e;
}
/** O Ultra automático usa o "pro" da chave do Gemini? (Quem escolheu outra IA no Normal fica com ela, pensando no máximo.) */
const ultraDoGemini = (cfg = {}) => temGemini(cfg) && ias.dependeDoGemini(cfg);
/**
 * Quem responde no Ultra. `pro`: o "pro" mais novo da lista da chave, quando já foi lido. Sem escolha: ele, para quem usa o
 * Gemini; para quem usa outra IA, a mesma do Normal (`mesmo`), pensando no máximo.
 */
function ultra(cfg = {}, { padrao = '', pro = '', semLocal = false } = {}) {
  const e = escolhaDoUltra(cfg);
  if (e) return descrever(e.ia, e.modelo, cfg);
  if (ultraDoGemini(cfg)) {
    return pro ? descrever('gemini', pro, cfg, { valor: '', automatico: true })
      : { valor: '', ia: 'gemini', modelo: '', automatico: true, rotulo: 'O mais forte da sua chave' };
  }
  return { ...normal(cfg, { padrao, semLocal }), valor: '', automatico: true, mesmo: true };
}

/**
 * De onde dá para escolher, com quem responde agora na frente: [{ id, nome, varias? }]. O Gemini e as outras IAs só com
 * chave; os locais só no aparelho (`locais`). `semChave`: as que faltam (o nome, para a página Chaves).
 */
function grupos(cfg = {}, { locais = false, semLocal = false } = {}) {
  const lista = [];
  if (temGemini(cfg)) lista.push({ id: 'gemini', nome: 'Gemini' });
  for (const id of ias.IDS) if (ias.chaveDe(id, cfg)) lista.push({ id, nome: ias.info(id).nome, ...(ias.info(id).varias ? { varias: true } : {}) });
  if (locais) {
    for (const id of Object.keys(LOCAIS)) {
      // a API de endereço livre só aparece para quem configurou o modelo dela
      if (id !== 'openai') lista.push({ id, nome: LOCAIS[id].rotulo, local: true });
      else if (comoTexto(cfg.openaiModel) || provedorDe(cfg) === 'openai') lista.push({ id, nome: LOCAIS[id].rotulo });
    }
  }
  const emUso = normal(cfg, { semLocal }).ia;
  return [...lista.filter((g) => g.id === emUso), ...lista.filter((g) => g.id !== emUso)];
}
function semChave(cfg = {}) {
  return [...(temGemini(cfg) ? [] : ['Gemini']), ...ias.IDS.filter((id) => !ias.chaveDe(id, cfg)).map((id) => ias.info(id).nome)];
}

/** O que o automático usa hoje em cada modo, mesmo com uma escolha feita (o rótulo da linha "Automático" da janela). */
function automatico(cfg, { padrao, pro, semLocal }) {
  const semEscolha = { ...cfg, provider: 'hybrid', model: padrao || undefined };
  const doUltra = ultra({ ...cfg, modeloUltra: '' }, { padrao, pro, semLocal });
  return {
    normal: normal(semEscolha, { padrao, semLocal }).rotulo,
    ultra: doUltra.mesmo ? `O mesmo do Normal (${doUltra.rotulo}), pensando no máximo` : doUltra.rotulo,
  };
}

/** Tudo que a janela "Quem responde" precisa saber antes de ler as listas. Nenhuma chave aqui: só quem tem uma. */
function estado(cfg = {}, { solo = false, padrao = '', pro = '', locais = false, semLocal = false } = {}) {
  if (solo) {
    const s = { valor: '', ia: 'code-ia', modelo: '', automatico: true, rotulo: 'code-ia (modo solo)' };
    return { normal: s, ultra: s, automatico: { normal: s.rotulo, ultra: s.rotulo }, grupos: [], semChave: { total: 0, nomes: [] }, solo: true };
  }
  const faltam = semChave(cfg);
  return {
    normal: normal(cfg, { padrao, semLocal }), ultra: ultra(cfg, { padrao, pro, semLocal }), automatico: automatico(cfg, { padrao, pro, semLocal }),
    grupos: grupos(cfg, { locais, semLocal }),
    semChave: { total: faltam.length, nomes: faltam.slice(0, 6) }, solo: false,
  };
}

/**
 * Os modelos de resposta de um grupo, prontos para escolher: [{ valor, id, nome, marcas, contexto?, datado?,
 * semFerramentas?, deSempre? }]. `ler`: { gemini(o), ia(id, o), ollama(o) }, cada um devolve a lista já arrumada
 * (modelos-nucleo.js `arrumar`) ou, no Ollama, [{ name, sizeGB }]. Erro ao ler: sobe (cada grupo mostra o seu).
 */
async function lista(id, cfg = {}, { ler, forcar = false, signal } = {}) {
  if (id === 'gemini') return (await ler.gemini({ forcar, signal })).map((m) => ({ valor: m.id, ...m }));
  if (ias.existe(id)) {
    const itens = (await ler.ia(id, { cfg, forcar, signal })).map((m) => ({ valor: `${id}:${m.id}`, ...m }));
    const padrao = ias.modeloConfigurado(id, { ...cfg, iaModelos: undefined }) || ias.escolherDaLista(id, itens.map((m) => m.id));
    // "o de sempre": o da tabela ou o mais novo da lista (muda sozinho quando a empresa lança outro)
    return [...(padrao ? [{ valor: `${id}:`, id: padrao, nome: `O de sempre: ${MN.nomeLegivel(padrao)}`, marcas: [], deSempre: true }] : []), ...itens];
  }
  if (id === 'ollama') {
    return (await ler.ollama({ signal })).filter((m) => m && MN.MODELO_OK.test(comoTexto(m.name)))
      .map((m) => ({ valor: `ollama:${m.name}`, id: m.name, nome: m.name, marcas: ['neste aparelho', ...(m.sizeGB ? [`${m.sizeGB} GB`] : [])] }));
  }
  if (id === 'llamacpp') return [{ valor: 'llamacpp:', id: comoTexto(cfg.llamaCppModel) || 'local-model', nome: 'O modelo do llama.cpp', marcas: ['neste aparelho'] }];
  if (id === 'code-ia') return [{ valor: 'code-ia:', id: 'code-ia', nome: 'code-ia, o modelo próprio (sem internet)', marcas: ['neste aparelho'] }];
  if (id === 'openai') {
    const m = comoTexto(cfg.openaiModel);
    return m ? [{ valor: `openai:${m}`, id: m, nome: MN.nomeLegivel(m), marcas: [] }] : [];
  }
  throw new Error('IA desconhecida.');
}

// v0.109.0: o começo do nome de cada modelo no catálogo público (OpenRouter e Vercel) -> a IA da tabela, na ordem da tela
const DONOS = Object.freeze([
  ['gemini', ['google']], ['claude', ['anthropic']], ['gpt', ['openai']], ['xai', ['x-ai', 'xai']], ['deepseek', ['deepseek']],
  ['mistral', ['mistralai', 'mistral']], ['meta', ['meta', 'meta-llama']], ['kimi', ['moonshotai']], ['qwen', ['qwen', 'alibaba']],
  ['zai', ['z-ai', 'zai']], ['minimax', ['minimax']], ['perplexity', ['perplexity']], ['cohere', ['cohere']], ['nova', ['amazon']],
  ['nvidia', ['nvidia']], ['xiaomi', ['xiaomi']], ['tencent', ['tencent']], ['byteplus', ['bytedance-seed', 'bytedance']], ['baidu', ['baidu']],
  ['stepfun', ['stepfun']], ['ai21', ['ai21']], ['reka', ['rekaai']], ['writer', ['writer']], ['upstage', ['upstage']], ['inception', ['inception']],
]);
// "(batch)" é o preço de lote, que não responde numa conversa
const DE_LOTE = /[:-]batch$/;
const MAX_POR_IA = 300;
/**
 * O que as IAs SEM chave têm, pelo catálogo público (ias.js catalogoPublico): { fonte, grupos: [{ id, nome, empresa,
 * ondePegar, via?, modelos: [{ valor, id, nome, marcas, contexto? }] }], outras: [nomes] }. Quem já tem chave fica de fora (a
 * lista de verdade é a da empresa). `via`: com a chave do OpenRouter guardada, esses modelos já respondem por ela, e o
 * `valor` é o de lá; sem ela, o valor só diz o que a pessoa quer: planejar() recusa enquanto não houver a chave.
 */
function catalogo(cfg = {}, { fonte = '', itens = [] } = {}) {
  const lidos = (Array.isArray(itens) ? itens : []).slice(0, MN.MAX_ITENS).map((m) => MN.ler(m)).filter((m) => m && !DE_LOTE.test(m.id));
  const porOpenRouter = fonte === 'openrouter' && Boolean(ias.chaveDe('openrouter', cfg));
  // "Anthropic: Claude Opus 9" -> "Claude Opus 9" (a seção já diz de quem é)
  const semDono = (m, id) => MN.ler({
    id, name: m.exibir.replace(/^[^:]{1,40}:\s+/, ''), created: m.criado || undefined, context_length: m.contexto || undefined,
    ...(m.saidas ? { output_modalities: m.saidas } : {}), ...(m.conversa === null ? {} : { supports_chat: m.conversa }),
  });
  const grupos = [];
  for (const [id, comecos] of DONOS) {
    if (id === 'gemini' ? temGemini(cfg) : ias.chaveDe(id, cfg)) continue;
    const inteiro = new Map();
    const deles = [];
    for (const m of lidos) {
      const i = m.id.indexOf('/');
      const nome = m.id.slice(i + 1);
      // ":free", ":tee" e os outros sufixos são do OpenRouter, não da empresa
      if (i < 1 || !comecos.includes(m.id.slice(0, i)) || nome.includes(':') || inteiro.has(nome)) continue;
      const item = semDono(m, nome);
      if (item) { inteiro.set(nome, m.id); deles.push(item); }
    }
    const modelos = MN.arrumar(id, deles).slice(0, MAX_POR_IA).map((m) => ({ ...m, valor: porOpenRouter ? `openrouter:${inteiro.get(m.id)}` : id === 'gemini' ? m.id : `${id}:${m.id}` }));
    if (!modelos.length) continue;
    const info = ias.info(id);
    grupos.push({
      id, nome: info ? info.nome : 'Gemini', empresa: info ? info.empresa : 'Google', ondePegar: info ? info.ondePegar : 'aistudio.google.com, em "Get API key"',
      ...(porOpenRouter ? { via: 'openrouter' } : {}), modelos,
    });
  }
  // o OpenRouter: aqui só o que ele tem a mais (as empresas sem seção e os grátis), para nenhum modelo aparecer duas vezes
  const comSecao = new Set(DONOS.flatMap(([, comecos]) => comecos));
  const aMais = MN.arrumar('openrouter', lidos.filter((m) => !comSecao.has(m.id.slice(0, m.id.indexOf('/'))) || m.id.endsWith(':free')));
  if (fonte === 'openrouter' && !porOpenRouter && aMais.length) {
    const info = ias.info('openrouter');
    grupos.push({ id: 'openrouter', nome: info.nome, empresa: info.empresa, ondePegar: info.ondePegar, varias: true, modelos: aMais.map((m) => ({ ...m, valor: `openrouter:${m.id}` })) });
  }
  const nalista = new Set(grupos.map((g) => g.id));
  return { fonte, grupos, outras: ias.IDS.filter((id) => !ias.chaveDe(id, cfg) && !nalista.has(id)).map((id) => ias.info(id).nome) };
}

/**
 * O que muda no config para `valor` responder no `modo` ('normal' ou 'ultra'): { mudar, escolha } ou { erro, texto }
 * (erro: 'solo', 'modo', 'valor', 'chave' = colaram uma chave no lugar do nome, 'sem-chave'). O texto nunca repete o valor.
 */
function planejar(modo, valor, cfg = {}, { solo = false, padrao = '', locais = false } = {}) {
  if (solo) return { erro: 'solo', texto: 'o modo solo está ligado (só o code-ia responde): desligue no terminal com gemini-code solo off' };
  if (modo !== 'normal' && modo !== 'ultra') return { erro: 'modo', texto: 'escolha para o Normal ou para o Ultra' };
  const cru = typeof valor === 'string' ? valor.trim() : null;
  if (cru !== null && (ias.pareceChave(cru, cfg) || ias.pareceChave(cru.slice(cru.indexOf(':') + 1), cfg))) {
    return { erro: 'chave', texto: 'isso parece uma chave, não o nome de um modelo: a chave vai na página Chaves' };
  }
  const e = cru !== null && cru.length <= MAX_VALOR ? MN.lerEscolha(cru, (id) => ias.existe(id) || (locais && ehLocal(id))) : null;
  if (!e) return { erro: 'valor', texto: 'não conheço esse modelo: escolha um da lista' };
  if (e.ia === 'gemini' && !temGemini(cfg)) return { erro: 'sem-chave', texto: 'falta a chave do Gemini: guarde a chave primeiro' };
  if (ias.existe(e.ia) && !ias.chaveDe(e.ia, cfg)) return { erro: 'sem-chave', texto: `falta a chave do ${ias.info(e.ia).nome}: guarde a chave primeiro` };
  if (modo === 'ultra') return { mudar: { modeloUltra: MN.escreverEscolha(e.ia, e.modelo) }, escolha: e };
  if (!e.ia) return { mudar: { provider: 'hybrid', model: padrao || undefined, providerAntesDaIa: undefined }, escolha: e };
  if (e.ia === 'gemini') return { mudar: { provider: 'gemini', model: e.modelo, providerAntesDaIa: undefined }, escolha: e };
  if (ehLocal(e.ia)) {
    const { campo } = LOCAIS[e.ia];
    return { mudar: { provider: e.ia, providerAntesDaIa: undefined, ...(campo && e.modelo ? { [campo]: e.modelo } : {}) }, escolha: e };
  }
  const antes = provedorDe(cfg);
  const escolhidos = Object.create(null);
  for (const id of ias.IDS) { const m = id === e.ia ? e.modelo : modeloDaPessoa(id, cfg); if (m) escolhidos[id] = m; }
  return {
    mudar: {
      provider: e.ia, iaModelos: Object.keys(escolhidos).length ? { ...escolhidos } : undefined,
      // o "de antes" é o de antes da PRIMEIRA IA (gemini-code ia usar voltar: src/iaCommands.js)
      ...(ias.existe(antes) ? {} : { providerAntesDaIa: antes }),
    },
    escolha: e,
  };
}

module.exports = { LOCAIS, ehLocal, existe, normal, ultra, escolhaDoUltra, ultraDoGemini, grupos, semChave, estado, lista, catalogo, planejar };
