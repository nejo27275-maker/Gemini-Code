'use strict';
// src/modelosCommands.js (v0.107.0) — "gemini-code modelos" e o "/modelos" do chat: quem responde no Normal e no Ultra,
// escolhido entre TODOS os modelos de resposta das chaves da pessoa (o Gemini e as outras IAs) e os deste aparelho. É a
// mesma escolha da janela "Quem responde" do site: as regras moram em src/escolhaDeModelo.js e modelos-nucleo.js; aqui só
// a leitura das listas, os números para escolher e o texto da tela.
//
// Ler uma lista não gasta crédito. Nada aqui mostra uma chave, nem repete o que parece uma (colada no lugar do nome).
const E = require('./escolhaDeModelo');
const ias = require('./ias');
const MN = require('./site/publico/modelos-nucleo');
const { quemResponde } = require('./iaCommands');
const { paraTerminal } = require('./ui/textoSeguro');

const L = (nivel, texto) => ({ nivel, texto });
const POUCOS = 12; // de cada IA, quando há várias (o resto: pelo nome dela ou --todos)
const SO_UMA = 40; // com uma IA só
const MUITOS = 60; // de cada IA, numa busca
const TODOS = 1000;
const LEITURAS_JUNTAS = 4;
const MAX_PERGUNTAS = 6; // da escolha pelo número, antes de desistir
const AUTOMATICO = Object.freeze(['auto', 'automatico', 'padrao']);
// uma busca que dá para repetir na tela (o resto vale, só não aparece)
const MOSTRAVEL = /^[\p{L}\p{N} ._:/@+-]{1,64}$/u;

const comoTexto = (t) => (typeof t === 'string' ? t : '');
const limpo = (t, max = 200) => paraTerminal(comoTexto(t)).replace(/\s+/g, ' ').trim().slice(0, max);
const simples = (t) => comoTexto(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const quantos = (n) => `${n} ${n === 1 ? 'modelo' : 'modelos'}`;
const NOME_DO_MODO = Object.freeze(Object.assign(Object.create(null), { normal: 'Normal', ultra: 'Ultra' }));
const ehModo = (t) => typeof t === 'string' && Object.prototype.hasOwnProperty.call(NOME_DO_MODO, t);

const AJUDA = [
  'Quem responde, entre todos os modelos de resposta das suas chaves (o Gemini e as outras IAs) e os deste aparelho:',
  '  gemini-code modelos                  quem responde agora e a lista, com números',
  '  gemini-code modelos PALAVRAS         procura (ex.: modelos flash, modelos grátis, modelos openrouter llama)',
  '  gemini-code modelos normal [MODELO]  troca quem responde no dia a dia (sem o modelo, mostra a lista e pergunta)',
  '  gemini-code modelos ultra [MODELO]   troca quem responde com o Ultra ligado',
  '        MODELO: um pedaço do nome que só um tenha, o nome inteiro, ID:NOME (ex.: claude:NOME) ou auto',
  '        [--todos] a lista inteira de cada IA   [--atualizar] lê as listas de novo (elas valem por uma hora)',
  '        [--chave] os nomes que a chave do Gemini enxerga, também os de imagem, voz e vídeo',
  'No chat: /modelos, /modelos PALAVRAS, /modelos normal N e /modelos ultra N (N: o número da última lista mostrada).',
  'Ler as listas não gasta crédito. A chave de outra IA: gemini-code ia chave ID (ela não aparece na tela).',
];

const leitoresDoAparelho = () => ({
  gemini: (o) => require('./gemini').modelosDeResposta(o),
  ia: (id, o) => ias.modelosDeResposta(id, o),
  ollama: () => require('./providers/ollama').listarModelosLocais(),
});

/** As listas de todas as IAs com chave e dos modelos locais, lidas ao mesmo tempo: [{ id, nome, itens } | { ..., erro }]. */
async function lerGrupos(cfg, { ler, forcar = false, so = null, signal } = {}) {
  const grupos = E.grupos(cfg, { locais: true }).filter((g) => !so || so === g.id);
  const lidos = new Array(grupos.length);
  let proximo = 0;
  const leitor = async () => {
    while (proximo < grupos.length) {
      const i = proximo++;
      const g = grupos[i];
      try { lidos[i] = { ...g, itens: await E.lista(g.id, cfg, { ler, forcar, signal }) }; } catch (e) {
        lidos[i] = { ...g, itens: [], erro: limpo(e && (e.paraPessoa || e.message)).replace(/^\[[^\]]*\]\s*/, '') || 'sem resposta', ...(g.id === 'ollama' ? { desligado: true } : {}) };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(LEITURAS_JUNTAS, grupos.length) }, leitor));
  return lidos;
}

/** O estado (quem responde em cada modo), com o "pro" do Ultra automático quando a lista da chave já foi lida. */
function estadoDe(cfg) {
  const { DEFAULT_CONFIG } = require('./config');
  let solo = false;
  try { solo = require('./solo').ativo(cfg); } catch { /* sem o modo solo */ }
  return E.estado(cfg, { solo, padrao: DEFAULT_CONFIG.model, pro: require('./ultra').proConhecido(cfg), locais: true });
}
const textoDoNormal = (estado, cfg) => (estado.normal.automatico ? quemResponde(cfg) : estado.normal.rotulo);
const textoDoUltra = (estado) => (!estado.ultra.automatico ? estado.ultra.rotulo
  : estado.ultra.mesmo ? 'o mesmo do Normal, pensando no máximo' : `automático: ${estado.ultra.rotulo}`);
function linhasDeQuemResponde(estado, cfg) {
  return [L('ok', `Normal: ${textoDoNormal(estado, cfg)}`), L('ok', `Ultra:  ${textoDoUltra(estado)}`)];
}

/** Quem está escolhido (ou o que o automático usa hoje), para marcar na lista. */
function marcaDe(m, grupo, estado) {
  const usa = (e) => (e.valor ? m.valor === e.valor : e.ia === grupo.id && Boolean(e.modelo) && m.id === e.modelo && !m.deSempre);
  return ['normal', 'ultra'].filter((modo) => usa(estado[modo]))
    .map((modo) => `${NOME_DO_MODO[modo]}${estado[modo].valor ? '' : ' (automático)'}`).join(' e ');
}

/**
 * As linhas numeradas das listas: { linhas, mostrados, total }. `mostrados`: o valor de cada número, para a escolha.
 * `texto`: a busca; `todos`: sem o limite de cada IA.
 */
function linhasDosModelos(lidos, { texto = '', todos = false, estado, comando }) {
  const linhas = [];
  const mostrados = [];
  let total = 0;
  const deFora = lidos.filter((g) => !g.local && g.itens.length);
  for (const g of lidos) {
    const achados = MN.procurar(g.itens, texto, [g.id, g.nome]);
    if (!achados.length) continue;
    const daIa = texto && [simples(g.id), simples(g.nome)].includes(simples(texto)); // só o nome dela: a lista toda
    const limite = todos || daIa ? TODOS : texto ? MUITOS : deFora.length > 1 ? POUCOS : SO_UMA;
    let vao = achados.slice(0, limite);
    // o escolhido aparece sempre, mesmo que esteja lá embaixo na lista
    for (const m of achados.slice(limite)) if (marcaDe(m, g, estado)) vao = [m, ...vao];
    const distintos = new Set(achados.map((m) => m.id)).size; // "o de sempre" costuma estar na lista também
    total += distintos;
    linhas.push(L('texto', ''), L('texto', `${limpo(g.nome, 60)} · ${quantos(distintos)}`));
    for (const m of vao) {
      mostrados.push(m.valor);
      const marca = marcaDe(m, g, estado);
      const detalhes = [m.nome === m.id ? '' : m.id, ...(m.marcas || []).filter((x) => !g.local || x !== 'neste aparelho'), m.semFerramentas ? 'só conversa, sem ferramentas' : ''].filter(Boolean);
      linhas.push(L(marca ? 'ok' : 'texto', `${String(mostrados.length).padStart(4)}  ${limpo(m.nome, 90)}${detalhes.length ? ` · ${detalhes.map((d) => limpo(d, 130)).join(' · ')}` : ''}${marca ? `  ← ${marca}` : ''}`));
    }
    if (achados.length > vao.length) linhas.push(L('dim', `      e mais ${achados.length - vao.length}: ${texto ? 'escreva mais do nome' : `${comando} ${g.id}`}`));
  }
  return { linhas, mostrados, total };
}
const linhasDosErros = (lidos, { comDesligado = false } = {}) => lidos.filter((g) => g.erro && (comDesligado || !g.desligado))
  .map((g) => L('aviso', g.desligado ? `${limpo(g.nome, 60)}: não respondeu (desligado ou não instalado).` : `${limpo(g.nome, 60)}: não deu para ler a lista agora (${g.erro}).`));

const repetir = (texto) => (MOSTRAVEL.test(texto) ? ` com "${limpo(texto, 64)}"` : ' com isso');

/**
 * O que a pessoa quis dizer com `alvo`, sem ir à rede: { valor } (automático, o nome de uma IA, ID:NOME ou um nome do
 * Gemini), { numero } ou { texto } (uma busca nas listas).
 */
function lerAlvo(alvo) {
  const cru = comoTexto(alvo).trim();
  const t = simples(cru);
  if (AUTOMATICO.includes(t)) return { valor: '' };
  if (/^\d{1,4}$/.test(t)) return { numero: Number(t) };
  if (t === 'local') return { valor: 'llamacpp:' };
  if (t === 'codeia') return { valor: 'code-ia:' };
  if (E.ehLocal(t)) return { valor: `${t}:` };
  const id = ias.idDe(cru);
  if (id) return { valor: `${id}:` };
  const e = MN.lerEscolha(cru, E.existe);
  return e && e.ia ? { valor: cru, conferir: e } : { texto: cru };
}

/** Os modelos que a busca acha em todas as listas ("o de sempre" fora: ele repete um da lista). Um nome igual vale sozinho. */
function acharPeloTexto(lidos, texto) {
  const achados = lidos.flatMap((g) => MN.procurar(g.itens, texto, [g.id, g.nome]).map((m) => ({ g, m })));
  const semRepetir = achados.filter((x) => !x.m.deSempre);
  const candidatos = semRepetir.length ? semRepetir : achados;
  const t = simples(texto);
  const iguais = candidatos.filter((x) => simples(x.m.id) === t || simples(x.m.nome) === t);
  return iguais.length === 1 ? iguais : candidatos;
}

/**
 * gemini-code modelos [PALAVRAS | normal|ultra [MODELO|auto] | ajuda] e o /modelos do chat. Devolve { linhas, codigo,
 * mostrados?, mudou?, chave? } (mudou: 'normal' ou 'ultra'; chave: colaram uma no lugar do nome).
 * deps: { mostrar, ask, interativo, noChat, mostrados, ler, loadConfig, saveConfig } (trocáveis nos testes).
 */
async function executar(args, deps = {}) {
  const itens = (Array.isArray(args) ? args : []).map((a) => comoTexto(a).trim()).filter(Boolean);
  const opcoes = new Set(itens.filter((a) => a.startsWith('--')).map((a) => simples(a.slice(2))));
  const palavras = itens.filter((a) => !a.startsWith('--'));
  const load = typeof deps.loadConfig === 'function' ? deps.loadConfig : () => require('./config').loadConfig();
  const save = typeof deps.saveConfig === 'function' ? deps.saveConfig : (p) => require('./config').saveConfig(p);
  const perguntar = deps.ask || ((q) => require('./ui/prompt').ask(q));
  const ler = deps.ler || leitoresDoAparelho();
  const noChat = deps.noChat === true;
  const comando = noChat ? '/modelos' : 'gemini-code modelos';
  const linhas = [];
  const fim = (codigo = 0, mais = {}) => ({ linhas, codigo, ...mais });
  const mostrarJa = () => { if (typeof deps.mostrar === 'function' && linhas.length) deps.mostrar(linhas.splice(0)); };

  if (opcoes.has('help') || ['ajuda', 'help', '-h'].includes(simples(palavras[0]))) return { linhas: AJUDA.map((t) => L('texto', t)), codigo: 0 };
  const cfg = load();
  if (palavras.some((p) => ias.pareceChave(p, cfg) || ias.pareceChave(p.slice(p.indexOf(':') + 1), cfg))) {
    linhas.push(L('erro', 'Isso parece uma chave, não o nome de um modelo: não escreva a chave aqui (o histórico do terminal guarda).'));
    linhas.push(L('texto', 'Para guardar uma chave: gemini-code ia chave ID (ela não aparece na tela).'));
    return fim(1, { chave: true });
  }
  if (estadoDe(cfg).solo) {
    linhas.push(L('aviso', 'Modo solo ligado: só o code-ia responde. Para escolher outro modelo: gemini-code solo off'));
    return fim(1);
  }
  const lendo = () => { linhas.push(L('dim', 'Lendo as listas dos seus modelos (não gasta crédito)...')); mostrarJa(); };
  const forcar = opcoes.has('atualizar');
  const todos = opcoes.has('todos');
  const lerTudo = async (so = null) => {
    const lidos = await lerGrupos(cfg, { ler, forcar, so });
    // a lista da chave do Gemini também diz qual é o "pro" do Ultra automático
    const g = lidos.find((x) => x.id === 'gemini' && x.itens.length);
    if (g && cfg.apiKey) require('./ultra').lembrarLista(cfg, g.itens.map((m) => m.id));
    return lidos;
  };

  if (opcoes.has('chave')) {
    // os nomes que servem ao resto do gemini-code (config set-image-model, por exemplo), não só os que conversam
    try {
      const nomes = await (deps.listarDaChave || (() => require('./gemini').listarModelos()))();
      if (!nomes.length) { linhas.push(L('aviso', 'Nenhum modelo Gemini disponível para essa chave.')); return fim(1); }
      linhas.push(L('texto', `O que a sua chave do Gemini enxerga (${quantos(nomes.length)}), também os de imagem, voz e vídeo:`));
      for (const m of nomes) linhas.push(L('texto', `  ${limpo(m.name)}${m.displayName ? ` · ${limpo(m.displayName)}` : ''}`));
      return fim();
    } catch (e) { linhas.push(L('erro', limpo(e && (e.paraPessoa || e.message), 400) || 'Não deu para ler a lista.')); return fim(1); }
  }

  const modo = simples(palavras[0]);
  if (!ehModo(modo)) {
    const texto = ['lista', 'listar', 'list'].includes(modo) ? palavras.slice(1).join(' ') : palavras.join(' ');
    lendo();
    const lidos = await lerTudo();
    const estado = estadoDe(cfg);
    const r = linhasDosModelos(lidos, { texto, todos, estado, comando });
    linhas.push(...linhasDeQuemResponde(estado, cfg));
    linhas.push(...r.linhas);
    if (!r.mostrados.length) linhas.push(L('texto', ''), L('aviso', texto ? `Nenhum modelo${repetir(texto)} nas suas listas.` : 'Nenhum modelo para escolher ainda.'));
    linhas.push(L('texto', ''), ...linhasDosErros(lidos, { comDesligado: todos || simples(texto) === 'ollama' }));
    linhas.push(L('dim', noChat ? 'Trocar: /modelos normal N ou /modelos ultra N (N: o número da lista); auto no lugar do número volta ao automático.'
      : 'Trocar: gemini-code modelos normal (ou ultra): mostra a lista e pergunta o número; auto volta ao automático.'));
    const { semChave } = estado;
    if (semChave.total) linhas.push(L('dim', `Mais modelos: faltam as chaves de ${semChave.total} ${semChave.total === 1 ? 'IA' : 'IAs'} (${semChave.nomes.join(', ')}${semChave.total > semChave.nomes.length ? '...' : ''}). ${noChat ? 'Fora do chat: ' : ''}gemini-code ia`));
    return fim(0, { mostrados: r.mostrados });
  }

  // ---- trocar quem responde no Normal ou no Ultra ----
  const nomeDoModo = NOME_DO_MODO[modo];
  const trocar = (valor, item = null, { semConferir = false } = {}) => {
    const p = E.planejar(modo, valor, cfg, { locais: true });
    if (p.erro) {
      linhas.push(L('erro', `Nada mudou: ${p.texto}.`));
      if (p.erro === 'sem-chave') {
        const e = MN.lerEscolha(valor, E.existe);
        const daIa = e && ias.existe(e.ia) ? ias.info(e.ia) : null;
        linhas.push(L('texto', daIa ? `${noChat ? 'Fora do chat: ' : ''}gemini-code ia chave ${e.ia}. Pegue a sua em ${daIa.ondePegar}.` : 'gemini-code config set-key (a chave: aistudio.google.com/apikey)'));
      }
      return fim(1);
    }
    save(p.mudar);
    try { require('./gemini').esquecerPausados(); } catch { /* sem o provedor do Gemini */ }
    const depois = load();
    const estado = estadoDe(depois);
    linhas.push(L('ok', estado[modo].automatico
      ? `No ${nomeDoModo}, de volta ao automático: ${modo === 'normal' ? quemResponde(depois) : textoDoUltra(estado).replace(/^automático: /, '')}.`
      : `No ${nomeDoModo} agora responde: ${estado[modo].rotulo}.`));
    if (item && item.semFerramentas) linhas.push(L('aviso', 'Esse modelo não usa ferramentas: ele só conversa (não lê arquivos nem roda comandos).'));
    if (semConferir) linhas.push(L('dim', 'Não deu para conferir esse nome na lista agora: se ele não existir, a primeira resposta avisa.'));
    if (modo === 'ultra') linhas.push(L('dim', noChat ? 'Ligar o Ultra: /ultra' : 'Ele responde com o Ultra ligado: /ultra no chat, ou o botão do raio no site.'));
    if (!estado[modo].automatico) linhas.push(L('dim', `Vale também no site. Voltar ao automático: ${comando} ${modo} auto`));
    return fim(0, { mudou: modo });
  };
  /** Mostra a lista (inteira ou de uma busca) e devolve o valor de cada número. */
  const mostrarLista = (lidos, texto) => {
    const r = linhasDosModelos(lidos, { texto, todos, estado: estadoDe(cfg), comando });
    linhas.push(...r.linhas, L('texto', ''));
    return r.mostrados;
  };

  const alvo = lerAlvo(palavras.slice(1).join(' '));
  if (alvo.numero !== undefined) {
    const valor = Array.isArray(deps.mostrados) ? deps.mostrados[alvo.numero - 1] : undefined;
    if (valor !== undefined) return trocar(valor);
    linhas.push(L('erro', Array.isArray(deps.mostrados) && deps.mostrados.length ? `A última lista vai de 1 a ${deps.mostrados.length}.`
      : noChat ? 'O número é o da última lista mostrada: rode /modelos antes.' : `Rode só "${comando} ${modo}": mostro a lista e pergunto o número.`));
    return fim(1);
  }
  if (alvo.valor !== undefined && !alvo.conferir) return trocar(alvo.valor);
  if (alvo.conferir) {
    // um nome escrito inteiro: confere na lista daquela IA (um nome errado só apareceria na primeira resposta)
    const { ia, modelo } = alvo.conferir;
    const p = E.planejar(modo, alvo.valor, cfg, { locais: true });
    if (p.erro || !modelo || (E.ehLocal(ia) && ia !== 'ollama')) return trocar(alvo.valor);
    lendo();
    const [g] = await lerTudo(ia);
    const item = g ? g.itens.find((m) => m.id === modelo && !m.deSempre) || g.itens.find((m) => m.id === modelo) : null;
    if (item || !g || g.erro) return trocar(alvo.valor, item, { semConferir: !item });
    linhas.push(L('erro', `Nada mudou: não achei esse nome na lista do ${limpo(g.nome, 60)}. Os nomes: ${comando} ${ia}`));
    return fim(1);
  }

  // uma busca (ou nada): as listas
  lendo();
  const lidos = await lerTudo();
  let texto = alvo.texto;
  let mostrados = [];
  for (let vez = 0; vez < MAX_PERGUNTAS; vez++) {
    const achados = texto ? acharPeloTexto(lidos, texto) : null;
    if (achados && achados.length === 1) return trocar(achados[0].m.valor, achados[0].m);
    if (achados && !achados.length) linhas.push(L('aviso', `Nenhum modelo${repetir(texto)} nas suas listas.`));
    else {
      mostrados = mostrarLista(lidos, texto);
      if (!mostrados.length) linhas.push(L('aviso', 'Nenhum modelo para escolher ainda.'));
      linhas.push(...linhasDosErros(lidos));
      if (texto) linhas.push(L('texto', `${achados.length} modelos${repetir(texto)}: ${deps.interativo ? 'qual deles?' : 'escreva mais do nome, ou escolha pelo número.'}`));
      else linhas.push(L('texto', `Hoje no ${nomeDoModo}: ${modo === 'normal' ? textoDoNormal(estadoDe(cfg), cfg) : textoDoUltra(estadoDe(cfg))}.`));
    }
    if (!deps.interativo) {
      linhas.push(L('dim', noChat ? `Escolha: /modelos ${modo} N (o número da lista), um pedaço do nome ou auto.` : `Escolha: ${comando} ${modo} NOME (ou um pedaço dele que só um tenha), ou auto.`));
      // sem escolha é uma consulta; uma busca que não achou UM modelo não mudou nada (um script precisa saber)
      return fim(texto ? 1 : 0, mostrados.length ? { mostrados } : {});
    }
    mostrarJa();
    const resposta = comoTexto(await perguntar(`Quem responde no ${nomeDoModo}? O número, um pedaço do nome ou auto (Enter não muda): `)).trim();
    if (!resposta) { linhas.push(L('dim', 'Nada mudou.')); return fim(); }
    if (ias.pareceChave(resposta, cfg)) { linhas.push(L('erro', 'Isso parece uma chave, não o nome de um modelo: nada mudou.')); return fim(1, { chave: true }); }
    const novo = lerAlvo(resposta);
    if (novo.numero !== undefined) {
      if (mostrados[novo.numero - 1] !== undefined) {
        const valor = mostrados[novo.numero - 1];
        return trocar(valor, lidos.flatMap((g) => g.itens).find((m) => m.valor === valor));
      }
      linhas.push(L('aviso', `Os números vão de 1 a ${mostrados.length}.`));
      texto = '';
      continue;
    }
    if (novo.valor !== undefined && !novo.conferir) return trocar(novo.valor);
    texto = resposta;
  }
  linhas.push(L('aviso', 'Nada mudou.'));
  return fim(1);
}

module.exports = { executar, AJUDA, lerGrupos, linhasDosModelos, lerAlvo, acharPeloTexto, linhasDeQuemResponde, estadoDe };
