'use strict';
// src/iaCommands.js (v0.100.0) — "gemini-code ia ...": as outras IAs (src/ias.js) pelo terminal, e o que o "/ia" do
// chat mostra. A chave é pedida sem aparecer na tela (perguntarSegredos), nunca como argumento: o histórico do shell
// guardaria. Antes de guardar, a chave é conferida com a empresa sem gastar crédito (a lista de modelos); uma chave
// recusada (401) nunca é guardada. Nada aqui mostra uma chave, nem o que a pessoa digitou no lugar de um nome (podia
// ser a chave colada no lugar errado): só se a chave existe e de onde ela vem.
const ias = require('./ias');
const { paraTerminal } = require('./ui/textoSeguro');

const L = (nivel, texto) => ({ nivel, texto });

// o provedor de antes de "ia usar" (para "ia usar voltar"): só os que já existiam; uma IA da tabela nunca é o "antes"
const PROVEDORES_DE_ANTES = Object.freeze(['hybrid', 'gemini', 'openai', 'ollama', 'llamacpp', 'code-ia']);
const PALAVRAS_GEMINI = Object.freeze(['gemini', 'google']);
const PALAVRAS_AUTOMATICO = Object.freeze(['hibrido', 'híbrido', 'hybrid', 'auto', 'automatico', 'automático']);
const MAX_MODELOS_MOSTRADOS = 80;
// um filtro que dá para repetir na tela (o resto da busca vale, só não aparece)
const FILTRO_MOSTRAVEL = /^[A-Za-z0-9._:/@+-]{1,64}$/;

const comoTexto = (t) => (typeof t === 'string' ? t : '');
const sim = (r) => ['s', 'sim', 'y', 'yes'].includes(comoTexto(r).trim().toLowerCase());
/** Texto do config ou de uma empresa numa linha da tela: sem controles do terminal, uma linha, curto. */
const limpo = (t, max = 128) => paraTerminal(comoTexto(t)).replace(/\s+/g, ' ').trim().slice(0, max);
const ehChaveDeVerdade = (t) => ias.CHAVE_OK.test(comoTexto(t).trim()) && comoTexto(t).trim().length >= 20;

/** Os ids numa lista que cabe na tela: [recuo + "claude (Claude), gpt (GPT)...", ...]. */
function linhasDeIds(ids, recuo = '  ', largura = 96) {
  const linhas = [];
  let atual = '';
  for (const id of ids) {
    const ia = ias.info(id);
    const pedaco = ia.nome.toLowerCase() === id ? id : `${id} (${ia.nome})`;
    if (atual && atual.length + pedaco.length + 2 > largura) { linhas.push(`${recuo}${atual},`); atual = ''; }
    atual += `${atual ? ', ' : ''}${pedaco}`;
  }
  return atual ? [...linhas, `${recuo}${atual}`] : linhas;
}
const DE_UMA = Object.freeze(ias.IDS.filter((id) => !ias.IAS[id].varias));
const DE_VARIAS = Object.freeze(ias.IDS.filter((id) => ias.IAS[id].varias));

const AJUDA = [
  'As outras IAs — cada uma com a SUA chave, só no endereço oficial da empresa:',
  ...linhasDeIds(DE_UMA),
  'Uma chave só para os modelos de várias empresas (Llama, Qwen, DeepSeek, GLM, Kimi, GPT-OSS...):',
  ...linhasDeIds(DE_VARIAS),
  '  gemini-code ia                       a lista: quem tem chave, o modelo de cada uma e quem responde agora',
  '  gemini-code ia chave claude          guarda a chave (pedida sem aparecer na tela; conferida antes, sem gastar)',
  '        [--sem-conferir] guarda sem perguntar à empresa (sem internet, por exemplo)',
  '  gemini-code ia usar claude           passa a responder com o Claude (gemini-code ia usar voltar desfaz)',
  '  gemini-code ia usar gemini|hibrido   volta ao Gemini, ou ao automático (o local no simples, a nuvem no pesado)',
  '  gemini-code ia nuvem claude          no automático, o Claude responde os pedidos pesados (gemini volta ao Gemini)',
  '  gemini-code ia modelo claude [NOME]  mostra ou troca o modelo (padrao volta ao de sempre)',
  '  gemini-code ia modelos gpt [filtro]  os modelos que a sua chave enxerga',
  '  gemini-code ia testar [claude]       confere as chaves sem gastar; --gerar pede um "ok" de verdade (gasta pouco)',
  '  gemini-code ia apagar claude         apaga a chave guardada neste aparelho',
  '  gemini-code ia reserva [on|off]      a reserva da Anthropic: quando o Claude recusa, outro modelo dela continua',
  'No chat: /ia mostra a lista, /ia claude usa o Claude só nesta conversa, /ia auto volta ao do config.',
  'As chaves ficam no config deste aparelho (só o seu usuário lê; a IA não lê nem recebe). A chave de',
  'segurança (config set-passphrase) protege só a chave do Gemini, não estas.',
  'Também vale a variável de cada empresa (ANTHROPIC_API_KEY, OPENAI_API_KEY...); a guardada vale mais.',
  'Fotos, vídeos, músicas com IA e o "Meu dia" continuam com a chave do Gemini.',
];

// os flags que nunca levam valor ("--sem-conferir claude" não engole o "claude")
const BOOLEANOS = Object.freeze(['sem-conferir', 'gerar', 'sim']);
// "gemini-code ia reserva on|off" (tabela sem protótipo: "constructor" e "__proto__" não ligam nem desligam nada)
const LIGAR_RESERVA = Object.freeze(Object.assign(Object.create(null), {
  on: true, ligar: true, ligada: true, sim: true, off: false, desligar: false, desligada: false, nao: false, 'não': false,
}));

/** Os flags de "ia": --nome valor, --nome (verdadeiro) e o resto em `_`. Tabela sem protótipo. */
function lerFlags(itens) {
  const flags = Object.create(null);
  flags._ = [];
  for (let i = 0; i < itens.length; i++) {
    const it = comoTexto(itens[i]);
    if (!it) continue; // um argumento vazio ("") não é nome nem chave
    if (it.startsWith('--') && it.length > 2) {
      const nome = it.slice(2);
      const prox = itens[i + 1];
      flags[nome] = !BOOLEANOS.includes(nome) && typeof prox === 'string' && !prox.startsWith('--') ? comoTexto(itens[++i]) : true;
    } else flags._.push(it);
  }
  return flags;
}

const { rotulo } = ias;

/** O nome de quem é a nuvem do modo automático (para a pessoa). */
function nomeDaNuvem(cfg) {
  const n = ias.nuvem(cfg);
  if (n.provider === 'openai') return `a API compatível com a OpenAI${n.model ? ` (${limpo(n.model)})` : ''}`;
  if (ias.existe(n.provider)) return `o ${ias.info(n.provider).nome}`;
  return `o Gemini${cfg.model ? ` (${limpo(cfg.model)})` : ''}`;
}

/** Quem responde agora, em palavras (o "Agora responde:" da lista, do /ia e do /model). */
function quemResponde(cfg = {}) {
  let solo = false;
  try { solo = require('./solo').ativo(cfg); } catch { /* sem o modo solo */ }
  if (solo) return 'o code-ia (o modo solo está ligado: gemini-code solo off para usar outra IA)';
  const p = typeof cfg.provider === 'string' && cfg.provider ? cfg.provider : 'hybrid';
  if (ias.existe(p)) {
    const ia = ias.info(p);
    const m = ias.modeloConfigurado(p, cfg);
    return `o ${rotulo(ia)}, ${m ? `modelo ${m}` : 'o modelo mais novo da sua chave'}`;
  }
  if (p === 'gemini') return `o Gemini${cfg.model ? ` (${limpo(cfg.model)})` : ''}`;
  if (p === 'openai') return `a API compatível com a OpenAI${cfg.openaiModel ? ` (${limpo(cfg.openaiModel)})` : ''}`;
  if (p === 'ollama') return 'o Ollama (local)';
  if (p === 'llamacpp') return 'o modelo local (llama.cpp)';
  if (p === 'code-ia') return 'o code-ia (local)';
  const n = ias.nuvem(cfg);
  const temNuvem = n.temChave || (n.provider === 'gemini' && Boolean(cfg.apiKeyLocked));
  if (!temNuvem) return `o modelo local — falta a chave da nuvem do automático, ${nomeDaNuvem(cfg)}`;
  return `automático: o modelo local nos pedidos simples e ${nomeDaNuvem(cfg)} nos pesados`;
}

/** O provedor de "ia usar voltar": o de antes da primeira IA da tabela (sem nada guardado, o automático). */
function provedorDeAntes(cfg = {}) {
  const guardado = cfg.providerAntesDaIa;
  return typeof guardado === 'string' && PROVEDORES_DE_ANTES.includes(guardado) ? guardado : 'hybrid';
}

/**
 * Quem responde agora, em poucas palavras (a escolha da IA no chat do site). No automático, o site manda o pedido para
 * a nuvem quando ela tem chave (modeloDoSite, em src/site/servidor.js), então é ela que aparece.
 */
function rotuloCurto(cfg = {}) {
  let solo = false;
  try { solo = require('./solo').ativo(cfg); } catch { /* sem o modo solo */ }
  if (solo) return 'code-ia (modo solo)';
  const p = typeof cfg.provider === 'string' && cfg.provider ? cfg.provider : 'hybrid';
  if (ias.existe(p)) return rotulo(ias.info(p));
  if (p === 'gemini') return 'Gemini';
  if (p === 'openai') return 'API compatível com a OpenAI';
  if (p === 'ollama') return 'Ollama (local)';
  if (p === 'llamacpp') return 'modelo local (llama.cpp)';
  if (p === 'code-ia') return 'code-ia (local)';
  const n = ias.nuvem(cfg);
  const temNuvem = n.temChave || (n.provider === 'gemini' && Boolean(cfg.apiKeyLocked));
  if (!temNuvem) return 'Automático (modelo local)';
  return `Automático (${ias.existe(n.provider) ? ias.info(n.provider).nome : n.provider === 'openai' ? 'API OpenAI' : 'Gemini'})`;
}

/**
 * O modelo próprio de um aliado (gemini-code aliados editar NOME --modelo ...), como o chat do site mostra: "o Gemini
 * (gemini-3.6-pro)", "o Claude (Anthropic), modelo claude-haiku-5-5". Uma chave colada no lugar do modelo nunca aparece.
 */
function modeloDoAliadoParaMostrar(modelo, cfg = {}) {
  const m = comoTexto(modelo).trim();
  if (!m) return '';
  const i = m.indexOf(':');
  const pedacos = [m, m.replace(/^@/, ''), i > 0 ? m.slice(i + 1).trim() : ''];
  if (pedacos.some((p) => p && ias.pareceChave(p, cfg))) return 'o modelo próprio dele';
  return descreverModeloDaConversa(m, cfg);
}

/**
 * A escolha da IA no chat do site: quem responde agora primeiro (`atual`), depois as outras IAs com chave (guardada ou
 * da variável do ambiente) e, com uma delas respondendo, "Voltar ao de antes". O `valor` de cada uma é o que a rota
 * /api/chaves/ias/usar aceita (o id, ou "voltar"); o de quem já responde fora da tabela é '' (nada a trocar). Sem outra
 * IA com chave, a lista tem uma só e a página esconde a caixa; no modo solo, nenhuma. Com um aliado de modelo próprio
 * aberto (`modeloDoAliado`), a escolha não vale para ele: a lista é só o modelo dele, marcada `fixa` (a página trava).
 */
function escolhasDoChat(cfg = {}, { modeloDoAliado = '' } = {}) {
  let solo = false;
  try { solo = require('./solo').ativo(cfg); } catch { /* sem o modo solo */ }
  if (solo) return [];
  const emUso = ias.iaEmUso(cfg);
  const lista = [{ valor: emUso || '', rotulo: rotuloCurto(cfg), atual: true }];
  for (const id of ias.IDS) {
    if (id !== emUso && ias.chaveDe(id, cfg)) lista.push({ valor: id, rotulo: rotulo(ias.info(id)), atual: false });
  }
  if (emUso) lista.push({ valor: 'voltar', rotulo: `Voltar ao de antes: ${rotuloCurto({ ...cfg, provider: provedorDeAntes(cfg) })}`, atual: false });
  const doAliado = modeloDoAliadoParaMostrar(modeloDoAliado, cfg);
  if (lista.length > 1 && doAliado) return [{ valor: '', rotulo: `Modelo do aliado: ${doAliado}`, atual: true, fixa: true }];
  return lista;
}

// os nomes de modelo que são, sem dúvida, de outra IA (para o "/model claude-opus-5-5" do chat apontar o /ia)
const PREFIXOS_DE_MODELO = Object.freeze([
  ['claude-', 'claude'], ['gpt-', 'gpt'], ['chatgpt-', 'gpt'], ['deepseek-', 'deepseek'], ['grok-', 'xai'],
  ['mistral-', 'mistral'], ['ministral-', 'mistral'], ['codestral-', 'mistral'], ['magistral-', 'mistral'],
]);

/** A IA de um nome que a pessoa escreveu no /model: um apelido ("claude") ou um modelo dela ("gpt-5"); senão null. */
function iaDoModelo(nome) {
  const t = comoTexto(nome).trim();
  const id = ias.idDe(t);
  if (id) return { id, modelo: '' };
  const minusculo = t.toLowerCase();
  const achado = PREFIXOS_DE_MODELO.find(([p]) => minusculo.startsWith(p));
  return achado && ias.MODELO_OK.test(t) ? { id: achado[1], modelo: t } : null;
}

/** O que responde nesta conversa do chat: o modelo da sessão ("@claude", "gpt:gpt-5", "@local"...) ou o do config. */
function descreverModeloDaConversa(modelo, cfg = {}) {
  let solo = false;
  try { solo = require('./solo').ativo(cfg); } catch { /* sem o modo solo */ }
  if (solo || typeof modelo !== 'string' || !modelo) return quemResponde(cfg);
  if (modelo === '@local') return `o modelo local (llama.cpp: ${limpo(cfg.llamaCppModel || 'local-model')})`;
  if (modelo === '@codeia' || modelo === 'code-ia' || modelo === 'codeia') return 'o code-ia (local)';
  if (modelo === '@cloud') return `a nuvem: ${nomeDaNuvem(cfg)}`;
  if (modelo === '@gemini') return `o Gemini${cfg.model ? ` (${limpo(cfg.model)})` : ''}`;
  if (modelo === '@openai') return `a API compatível com a OpenAI${cfg.openaiModel ? ` (${limpo(cfg.openaiModel)})` : ''}`;
  const i = modelo.indexOf(':');
  const id = modelo.startsWith('@') ? modelo.slice(1) : i > 0 ? modelo.slice(0, i) : '';
  if (ias.existe(id)) {
    const ia = ias.info(id);
    const escolhido = i > 0 && !modelo.startsWith('@') ? modelo.slice(i + 1).trim() : ias.modeloConfigurado(id, cfg);
    return `o ${rotulo(ia)}, ${escolhido ? `modelo ${limpo(escolhido)}` : 'o modelo mais novo da sua chave'}`;
  }
  if (modelo.startsWith('openai:')) return `a API compatível com a OpenAI (${limpo(modelo.slice(7))})`;
  if (modelo.startsWith('ollama:')) return `o Ollama (${limpo(modelo.slice(7))})`;
  if (modelo.startsWith('llamacpp:')) return `o modelo local (llama.cpp: ${limpo(modelo.slice(9))})`;
  return `o Gemini (${limpo(modelo)})`;
}

/** As linhas da lista (gemini-code ia, e o /ia do chat). */
function linhasDaLista(cfg, { noChat = false } = {}) {
  const linhas = [L('texto', 'As outras IAs (cada uma com a SUA chave, só no endereço oficial da empresa):')];
  const resumo = ias.resumo(cfg);
  // v0.107.0: são dezenas: as com chave (e a que responde) com os detalhes, as outras só pelo nome
  const comDetalhe = resumo.filter((r) => r.temChave || r.emUso);
  const largura = Math.max(0, ...comDetalhe.map((r) => r.id.length));
  for (const r of comDetalhe) {
    const cabeca = `  ${r.id.padEnd(largura)}  ${rotulo(ias.info(r.id))}`;
    linhas.push(L(r.emUso ? 'ok' : 'texto', `${cabeca}: ${r.temChave ? `chave ${r.chave}` : `sem chave. Pegue em ${r.ondePegar}`}; modelo ${r.modelo}${r.emUso ? '  ← responde agora' : ''}`));
  }
  const faltam = new Set(resumo.filter((r) => !comDetalhe.includes(r)).map((r) => r.id));
  const grupo = (titulo, ids) => { const l = linhasDeIds(ids.filter((id) => faltam.has(id)), '    '); if (l.length) linhas.push(L('texto', `  ${titulo}`), ...l.map((t) => L('dim', t))); };
  grupo('Sem chave ainda:', DE_UMA);
  grupo('Sem chave ainda, uma chave só para os modelos de várias empresas:', DE_VARIAS);
  if (faltam.size) linhas.push(L('dim', '  Onde pegar a chave de cada uma: gemini-code ia chave ID'));
  linhas.push(L('texto', `Agora responde: ${quemResponde(cfg)}.`));
  const emUso = ias.iaEmUso(cfg);
  if (emUso && !ias.chaveDe(emUso, cfg)) linhas.push(L('aviso', `O ${ias.info(emUso).nome} está escolhido, mas sem chave: gemini-code ia chave ${emUso}`));
  const lado = ias.nuvem(cfg);
  if ((cfg.provider || 'hybrid') === 'hybrid' && ias.existe(lado.provider) && !lado.temChave) {
    linhas.push(L('aviso', `A nuvem do automático é o ${ias.info(lado.provider).nome}, mas sem chave: gemini-code ia chave ${lado.provider}`));
  }
  if (noChat) {
    linhas.push(L('dim', 'Nesta conversa: /ia ID usa essa IA (ex.: /ia claude), /ia ID MODELO um modelo dela, /ia auto volta ao do config.'));
    linhas.push(L('dim', 'Guardar uma chave: fora do chat, gemini-code ia chave ID (ela não aparece na tela).'));
  } else {
    linhas.push(L('dim', 'Guardar uma chave: gemini-code ia chave ID (sem aparecer na tela). Usar: gemini-code ia usar ID. Mais: gemini-code ia ajuda'));
  }
  linhas.push(L('dim', 'As chaves ficam no config deste aparelho (só o seu usuário lê; a IA não lê). A chave de segurança protege só a do Gemini.'));
  return linhas;
}

/**
 * O que "usar" muda no config (o "gemini-code ia usar" e o botão Usar da página Chaves fazem o mesmo):
 * { mudar, id?, voltou? } ou { erro: 'solo' | 'uso' | 'sem-chave', id? }. `alvo`: um id ou apelido da tabela,
 * "voltar" (o provedor de antes da primeira IA), "gemini"/"google" ou "hibrido"/"auto". Não grava nada.
 */
function planoDeUso(alvo, cfg = {}) {
  let solo = false;
  try { solo = require('./solo').ativo(cfg); } catch { /* sem o modo solo */ }
  if (solo) return { erro: 'solo' };
  const a = comoTexto(alvo).trim().toLowerCase();
  if (a === 'voltar') return { mudar: { provider: provedorDeAntes(cfg), providerAntesDaIa: undefined }, voltou: true };
  if (PALAVRAS_GEMINI.includes(a) || PALAVRAS_AUTOMATICO.includes(a)) {
    return { mudar: { provider: PALAVRAS_GEMINI.includes(a) ? 'gemini' : 'hybrid', providerAntesDaIa: undefined } };
  }
  const id = ias.idDe(a);
  if (!id) return { erro: 'uso' };
  if (!ias.chaveDe(id, cfg)) return { erro: 'sem-chave', id };
  const atual = typeof cfg.provider === 'string' && cfg.provider ? cfg.provider : 'hybrid';
  // o "de antes" é o provedor de antes da PRIMEIRA IA (trocar do Claude para o GPT não esquece o automático)
  return { mudar: { provider: id, ...(ias.existe(atual) ? {} : { providerAntesDaIa: PROVEDORES_DE_ANTES.includes(atual) ? atual : undefined }) }, id };
}

const AVISO_NO_COMANDO = (id) => [
  L('erro', 'Não escreva a chave no comando: o histórico do terminal guarda tudo o que você digita.'),
  L('texto', `Rode só: gemini-code ia chave ${id || 'ID'}, e cole a chave quando eu pedir (ela não aparece na tela).`),
  L('aviso', 'Se a chave já foi escrita num comando, crie uma nova no site da empresa e apague a antiga.'),
];

/**
 * gemini-code ia [lista|chave|usar|nuvem|modelo|modelos|testar|apagar|ajuda]. Devolve { linhas, codigo }.
 * deps: { perguntarSegredos, ask, mostrar, fetchFn, chatWithTools, loadConfig, saveConfig } (trocáveis nos testes).
 */
async function executar(args, deps = {}) {
  const itens = Array.isArray(args) ? args.map(comoTexto) : [];
  const [subBruto, ...resto] = itens;
  const sub = (subBruto || 'lista').trim().toLowerCase();
  const load = typeof deps.loadConfig === 'function' ? deps.loadConfig : () => require('./config').loadConfig();
  const save = typeof deps.saveConfig === 'function' ? deps.saveConfig : (p) => require('./config').saveConfig(p);
  const prompt = () => require('./ui/prompt');
  const perguntarSegredos = deps.perguntarSegredos || ((p) => prompt().perguntarSegredos(p));
  const perguntar = deps.ask || ((q) => prompt().ask(q));
  const fetchFn = typeof deps.fetchFn === 'function' ? deps.fetchFn : fetch;
  const flags = lerFlags(resto);
  const linhas = [];
  const fim = (codigo = 0) => ({ linhas, codigo });
  // o que já foi dito aparece antes de uma pergunta ou de uma espera (senão a tela fica parada sem explicação)
  const mostrarJa = () => { if (typeof deps.mostrar === 'function' && linhas.length) deps.mostrar(linhas.splice(0)); };
  const ask = async (q) => { mostrarJa(); return perguntar(q); };
  const perguntarEscondido = async (ps) => { mostrarJa(); return perguntarSegredos(ps); };
  const soloLigado = (cfg) => { try { return require('./solo').ativo(cfg); } catch { return false; } };
  const usoDeId = (oQue) => `Qual IA? gemini-code ia ${oQue} ${ias.USO_DOS_IDS}`;

  // a ajuda também depois do subcomando ("ia chave --help"): nada roda
  if (['ajuda', 'help', '--help', '-h'].includes(sub) || resto.some((r) => r === '--help' || r === '-h')) {
    return { linhas: AJUDA.map((t) => L('texto', t)), codigo: 0 };
  }

  if (['lista', 'listar', 'list', 'status', 'ls'].includes(sub)) {
    linhas.push(...linhasDaLista(load()));
    return fim();
  }

  if (sub === 'chave' || sub === 'key') {
    const [alvo, ...extra] = flags._;
    const outrosFlags = Object.keys(flags).filter((k) => k !== '_' && k !== 'sem-conferir');
    const id = ias.idDe(alvo);
    // a chave escrita no comando (no lugar do nome, depois dele ou num --flag): recusa sem repetir nada
    if (extra.length || outrosFlags.length || (!id && ehChaveDeVerdade(alvo))) { linhas.push(...AVISO_NO_COMANDO(id)); return fim(1); }
    if (!id) { linhas.push(L('erro', usoDeId('chave'))); return fim(1); }
    const ia = ias.info(id);
    const cfg = load();
    const { origem } = ias.chaveCom(id, cfg);
    linhas.push(L('texto', `Chave do ${rotulo(ia)}. Pegue a sua em ${ia.ondePegar}.`));
    if (origem === 'guardada') linhas.push(L('dim', 'Já tem uma guardada: a nova substitui (vazio não muda nada).'));
    else if (origem === 'ambiente') linhas.push(L('dim', `Hoje ela vem do ambiente (${ia.ambiente}); a guardada passa a valer no lugar.`));
    const [valor] = await perguntarEscondido([`Chave do ${ia.nome} (não aparece na tela): `]);
    const chave = ias.normalizarChave(id, valor);
    if (!chave) { linhas.push(L('aviso', 'Nada foi guardado: a chave veio vazia.')); return fim(1); }
    const problema = ias.problemaNaChave(id, chave);
    if (problema) { linhas.push(L('erro', `Nada foi guardado: ${problema}`)); return fim(1); }
    let conferida = null;
    if (flags['sem-conferir'] !== true) {
      linhas.push(L('dim', `Conferindo com ${new URL(ias.IAS[id].base).host} (só a lista de modelos: não gasta crédito)...`));
      mostrarJa();
      conferida = await ias.conferirChave(id, chave, { fetchFn });
      if (conferida.recusada) { linhas.push(L('erro', `Nada foi guardado: ${conferida.motivo}`)); return fim(1); }
    }
    const g = ias.guardarChave(id, chave, { load, save });
    if (!g.ok) { linhas.push(L('erro', `Nada foi guardado: ${g.erro}`)); return fim(1); }
    if (!conferida) linhas.push(L('ok', `Chave do ${ia.nome} guardada (sem conferir com a empresa).`));
    else if (conferida.ok) linhas.push(L('ok', `Chave do ${ia.nome} guardada: ${conferida.motivo}`));
    else {
      linhas.push(L('aviso', `Chave do ${ia.nome} guardada, mas não deu para conferir agora: ${conferida.motivo}`));
      linhas.push(L('dim', `Se ela estiver errada, o primeiro pedido avisa. Confira depois com: gemini-code ia testar ${id}`));
    }
    const depois = load();
    if (depois.provider !== id) linhas.push(L('dim', `Para usar: gemini-code ia usar ${id} (ou só numa conversa do chat: /ia ${id}).`));
    if (origem === 'ambiente') linhas.push(L('dim', `A guardada vale mais que a da variável ${ia.ambiente}.`));
    return fim();
  }

  if (sub === 'usar' || sub === 'use') {
    const alvo = comoTexto(flags._[0]).trim().toLowerCase();
    const uso = `Uso: gemini-code ia usar gemini|hibrido|voltar|${ias.USO_DOS_IDS}`;
    if (!alvo) { linhas.push(L('erro', uso)); return fim(1); }
    const plano = planoDeUso(alvo, load());
    if (plano.erro === 'solo') { linhas.push(L('erro', 'Modo solo ligado: só o code-ia responde. Para usar outra IA, rode antes: gemini-code solo off')); return fim(1); }
    if (plano.erro === 'uso') {
      linhas.push(L('erro', ehChaveDeVerdade(flags._[0]) ? 'Isso parece uma chave: não escreva a chave no comando (o histórico do terminal guarda).' : uso));
      return fim(1);
    }
    if (plano.erro === 'sem-chave') {
      const ia = ias.info(plano.id);
      linhas.push(L('erro', `Falta a chave do ${ia.nome}: gemini-code ia chave ${plano.id}. Pegue a sua em ${ia.ondePegar}.`));
      return fim(1);
    }
    save(plano.mudar);
    const agora = load();
    if (plano.voltou) { linhas.push(L('ok', `Voltei: agora responde ${quemResponde(agora)}.`)); return fim(); }
    linhas.push(L('ok', `Agora responde ${quemResponde(agora)}.`));
    if (plano.id) {
      linhas.push(L('dim', `Trocar o modelo: gemini-code ia modelo ${plano.id} NOME. Voltar ao de antes: gemini-code ia usar voltar.`));
      linhas.push(L('dim', 'Fotos, vídeos, músicas com IA e o "Meu dia" continuam com a chave do Gemini.'));
    } else if (agora.provider === 'gemini' && !agora.apiKey && !agora.apiKeyLocked) linhas.push(L('aviso', 'Falta a chave do Gemini: gemini-code config set-key'));
    return fim();
  }

  if (sub === 'nuvem' || sub === 'cloud') {
    const alvo = comoTexto(flags._[0]).trim().toLowerCase();
    const cfg = load();
    if (!alvo) {
      linhas.push(L('texto', `No modo automático, os pedidos pesados vão para ${nomeDaNuvem(cfg)}.`));
      linhas.push(L('dim', `Trocar: gemini-code ia nuvem gemini|${ias.USO_DOS_IDS}`));
      return fim();
    }
    let lado;
    if (PALAVRAS_GEMINI.includes(alvo)) lado = 'gemini';
    else {
      const id = ias.idDe(alvo);
      if (!id) {
        linhas.push(L('erro', ehChaveDeVerdade(flags._[0]) ? 'Isso parece uma chave: não escreva a chave no comando (o histórico do terminal guarda).' : `Uso: gemini-code ia nuvem gemini|${ias.USO_DOS_IDS}`));
        return fim(1);
      }
      if (!ias.chaveDe(id, cfg)) { linhas.push(L('erro', `Falta a chave do ${ias.info(id).nome}: gemini-code ia chave ${id}`)); return fim(1); }
      lado = id;
    }
    save({ hybridCloud: lado });
    const agora = load();
    linhas.push(L('ok', `No modo automático, os pedidos pesados vão para ${nomeDaNuvem(agora)}.`));
    if ((agora.provider || 'hybrid') !== 'hybrid') linhas.push(L('dim', `Isso vale no modo automático; agora responde ${quemResponde(agora)} (gemini-code ia usar hibrido).`));
    return fim();
  }

  if (sub === 'modelo' || sub === 'model') {
    const [alvo, nome] = flags._;
    const id = ias.idDe(alvo);
    if (!id) { linhas.push(L('erro', usoDeId('modelo'))); return fim(1); }
    const ia = ias.info(id);
    const cfg = load();
    if (nome === undefined) {
      const m = ias.modeloConfigurado(id, cfg);
      const escolhidos = cfg.iaModelos && typeof cfg.iaModelos === 'object' ? cfg.iaModelos : {};
      const daPessoa = Object.prototype.hasOwnProperty.call(escolhidos, id) && m && m !== ia.modeloPadrao;
      linhas.push(L('texto', `Modelo do ${ia.nome}: ${m || 'o mais novo da lista da sua chave'}${daPessoa ? ' (escolhido por você)' : m ? ' (o padrão)' : ''}.`));
      linhas.push(L('dim', `Trocar: gemini-code ia modelo ${id} NOME (os nomes: gemini-code ia modelos ${id}); padrao volta ao de sempre.`));
      return fim();
    }
    const r = ias.guardarModelo(id, nome, { load, save });
    if (!r.ok) { linhas.push(L('erro', `Nada mudou: ${r.erro}`)); return fim(1); }
    const novo = ias.modeloConfigurado(id, load());
    const voltou = !nome.trim() || ['padrao', 'padrão', 'auto'].includes(nome.trim().toLowerCase());
    if (voltou) { linhas.push(L('ok', `Modelo do ${ia.nome}: de volta ao ${novo || 'mais novo da lista da sua chave'}.`)); return fim(); }
    linhas.push(L('ok', `Modelo do ${ia.nome}: ${novo}.`));
    if (ias.chaveDe(id, cfg)) {
      try {
        const nomes = await ias.listarModelos(id, { cfg: load(), fetchFn });
        if (!nomes.includes(novo)) linhas.push(L('aviso', `Não achei esse nome na lista da sua chave (${nomes.length} modelos). Confira com: gemini-code ia modelos ${id}`));
      } catch (err) {
        linhas.push(L('dim', `Não deu para conferir na lista agora (${limpo(err && err.message, 200)}).`));
      }
    }
    return fim();
  }

  if (sub === 'modelos' || sub === 'models') {
    const [alvo, filtro] = flags._;
    const id = ias.idDe(alvo);
    if (!id) { linhas.push(L('erro', usoDeId('modelos'))); return fim(1); }
    const ia = ias.info(id);
    const cfg = load();
    if (!ias.chaveDe(id, cfg)) { linhas.push(L('erro', `Falta a chave do ${ia.nome}: gemini-code ia chave ${id}`)); return fim(1); }
    linhas.push(L('dim', `Lendo a lista do ${ia.nome} (não gasta crédito)...`));
    mostrarJa();
    let nomes;
    try { nomes = await ias.listarModelos(id, { cfg, fetchFn, forcar: true }); } catch (err) {
      linhas.push(L('erro', limpo(err && err.message, 300) || 'Não deu para ler a lista.'));
      return fim(1);
    }
    const f = comoTexto(filtro).trim().toLowerCase();
    const achados = f ? nomes.filter((n) => n.toLowerCase().includes(f)) : nomes;
    const emUso = ias.modeloConfigurado(id, cfg) || ias.escolherDaLista(id, nomes);
    const comFiltro = f ? (FILTRO_MOSTRAVEL.test(f) ? ` com "${f}"` : ' com o filtro') : '';
    linhas.push(L('texto', `${achados.length} ${achados.length === 1 ? 'modelo' : 'modelos'} que a sua chave do ${ia.nome} enxerga${comFiltro}:`));
    for (const n of achados.slice(0, MAX_MODELOS_MOSTRADOS)) linhas.push(L(n === emUso ? 'ok' : 'texto', `  ${n}${n === emUso ? '  ← o que uso' : ''}`));
    if (achados.length > MAX_MODELOS_MOSTRADOS) {
      linhas.push(L('dim', `  ... e mais ${achados.length - MAX_MODELOS_MOSTRADOS} (filtre: gemini-code ia modelos ${id} PARTE-DO-NOME)`));
    }
    if (emUso && !nomes.includes(emUso)) linhas.push(L('aviso', `O modelo escolhido (${emUso}) não está na lista da sua chave: gemini-code ia modelo ${id} NOME`));
    return fim();
  }

  if (sub === 'testar' || sub === 'test' || sub === 'conferir') {
    const [alvo] = flags._;
    const cfg = load();
    let ids;
    if (alvo) {
      const id = ias.idDe(alvo);
      if (!id) { linhas.push(L('erro', usoDeId('testar'))); return fim(1); }
      ids = [id];
    } else ids = ias.IDS.filter((id) => ias.chaveDe(id, cfg));
    if (!ids.length) { linhas.push(L('texto', 'Nenhuma IA com chave ainda. Guarde uma com: gemini-code ia chave ID')); return fim(); }
    const gerar = flags.gerar === true;
    if (gerar && soloLigado(cfg)) { linhas.push(L('erro', 'Modo solo ligado: nenhum pedido sai para outra IA. Para testar, rode antes: gemini-code solo off')); return fim(1); }
    let falhas = 0;
    for (const id of ids) {
      const ia = ias.info(id);
      if (!ias.chaveDe(id, cfg)) { linhas.push(L('aviso', `${ia.nome}: sem chave (gemini-code ia chave ${id}).`)); falhas++; continue; }
      mostrarJa();
      // a mesma conferência de antes de guardar (o OpenRouter em GET /key: a lista dele é pública e não confere nada)
      const t = await ias.testarChave(id, { cfg, fetchFn });
      if (!t.ok) {
        linhas.push(L('erro', limpo(t.motivo, 300) || `${ia.nome}: não deu para conferir.`));
        if (t.origem === 'ambiente' && t.recusada) linhas.push(L('dim', `  A chave vem da variável ${ia.ambiente}: corrija lá, ou guarde outra com: gemini-code ia chave ${id}`));
        falhas++;
        continue;
      }
      linhas.push(L(t.publica ? 'aviso' : 'ok', limpo(t.motivo, 300)));
      const escolhido = ias.modeloConfigurado(id, cfg);
      if (t.nomes && escolhido && !t.nomes.includes(escolhido)) {
        linhas.push(L('aviso', `  O modelo ${limpo(escolhido)} não aparece na lista da chave: veja com gemini-code ia modelos ${id} (e troque com: gemini-code ia modelo ${id} NOME)`));
      } else if (t.nomes && !escolhido && !ias.escolherDaLista(id, t.nomes)) {
        linhas.push(L('aviso', `  Não achei um modelo de conversa na lista da chave: escolha com gemini-code ia modelo ${id} NOME`));
      }
      if (!gerar) continue;
      mostrarJa();
      try {
        const conversar = typeof deps.chatWithTools === 'function' ? deps.chatWithTools : (a) => require('./provider').chatWithTools(a);
        const r = await conversar({
          modelName: `@${id}`,
          systemInstruction: 'Responda só com a palavra ok.',
          history: [{ role: 'user', parts: [{ text: 'Diga ok.' }] }],
          tools: [],
        });
        const texto = limpo(r && typeof r.text === 'function' ? r.text() : '', 120);
        linhas.push(L(texto ? 'ok' : 'aviso', texto ? `${ia.nome}: respondeu "${texto}".` : `${ia.nome}: respondeu sem texto.`));
        if (!texto) falhas++;
      } catch (err) {
        linhas.push(L('erro', `${ia.nome}: o pedido não deu certo (${limpo(err && err.message, 300) || 'sem detalhe'}).`));
        falhas++;
      }
    }
    if (!gerar) linhas.push(L('dim', 'Isso só leu a lista de modelos (não gasta crédito). Um pedido de verdade (gasta pouco): gemini-code ia testar ID --gerar'));
    return fim(falhas ? 1 : 0);
  }

  // a reserva da Anthropic (src/providers/anthropic.js, fallbacks: "default"): ligada por padrão (claudeReserva ausente)
  if (sub === 'reserva' || sub === 'fallback') {
    const alvo = comoTexto(flags._[0]).trim().toLowerCase();
    if (flags._.length > 1 || (alvo && !Object.prototype.hasOwnProperty.call(LIGAR_RESERVA, alvo))) {
      linhas.push(L('erro', ehChaveDeVerdade(flags._[0]) ? 'Isso parece uma chave: não escreva a chave no comando (o histórico do terminal guarda).' : 'Uso: gemini-code ia reserva [on|off]'));
      return fim(1);
    }
    const explicar = (ligada) => (ligada
      ? 'LIGADA: quando o Claude recusa por uma regra de segurança da Anthropic, outro modelo dela continua a resposta, e um aviso diz qual.'
      : 'desligada: quando o Claude recusa, você lê o motivo e a resposta para ali.');
    if (alvo) {
      const ligar = LIGAR_RESERVA[alvo];
      // ligada é o padrão: o campo sai do config (o ausente vale como ligado)
      save({ claudeReserva: ligar ? undefined : false });
    }
    const ligada = load().claudeReserva !== false;
    linhas.push(L(alvo ? 'ok' : 'texto', `A reserva da Anthropic está ${explicar(ligada)}`));
    linhas.push(L('dim', ligada ? 'Ela só vale nos modelos que aceitam (os novos). Desligar: gemini-code ia reserva off' : 'Ligar de novo: gemini-code ia reserva on'));
    return fim();
  }

  if (sub === 'apagar' || sub === 'remover' || sub === 'tirar') {
    const id = ias.idDe(flags._[0]);
    if (!id) { linhas.push(L('erro', usoDeId('apagar'))); return fim(1); }
    const ia = ias.info(id);
    const cfg = load();
    const { origem } = ias.chaveCom(id, cfg);
    if (origem !== 'guardada') {
      if (origem === 'ambiente') {
        linhas.push(L('aviso', `A chave do ${ia.nome} não está guardada aqui: ela vem da variável ${ia.ambiente}. Tire de lá (o arquivo que define a variável, como o ~/.bashrc).`));
        return fim(1);
      }
      linhas.push(L('texto', `Não há chave do ${ia.nome} guardada.`));
      return fim();
    }
    if (flags.sim !== true && !sim(await ask(`Apagar a chave do ${ia.nome} deste aparelho? (s/N) `))) { linhas.push(L('texto', 'Nada mudou.')); return fim(); }
    ias.apagarChave(id, { load, save });
    linhas.push(L('ok', `Chave do ${ia.nome} apagada deste aparelho. Para cancelar a chave de vez, apague também em ${ia.ondePegar}.`));
    const depois = load();
    const doAmbiente = ias.chaveCom(id, depois).origem === 'ambiente';
    if (doAmbiente) linhas.push(L('dim', `A variável ${ia.ambiente} ainda tem uma chave: ela passa a valer.`));
    if (!doAmbiente && depois.provider === id) linhas.push(L('aviso', `O ${ia.nome} era quem respondia: sem a chave, os pedidos vão falhar. Volte com: gemini-code ia usar voltar`));
    if (!doAmbiente && depois.hybridCloud === id) linhas.push(L('aviso', `O ${ia.nome} era a nuvem do automático: gemini-code ia nuvem gemini`));
    return fim();
  }

  // "gemini-code ia claude": quase certo que a pessoa quis usar
  const id = ias.idDe(sub);
  if (id) { linhas.push(L('erro', `Quis dizer: gemini-code ia usar ${id}? (ou gemini-code ia ajuda)`)); return fim(1); }
  linhas.push(L('erro', ehChaveDeVerdade(subBruto) ? 'Isso parece uma chave: não escreva a chave no comando (o histórico do terminal guarda). Use: gemini-code ia chave ID' : 'Subcomando desconhecido. Veja: gemini-code ia ajuda'));
  return fim(1);
}

module.exports = { executar, planoDeUso, quemResponde, rotuloCurto, escolhasDoChat, modeloDoAliadoParaMostrar, nomeDaNuvem, linhasDaLista, descreverModeloDaConversa, iaDoModelo, rotulo, AJUDA };
