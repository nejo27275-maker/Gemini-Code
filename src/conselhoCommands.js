// src/conselhoCommands.js (v0.89.0) — o Conselho pelo terminal.
//   gemini-code conselho "a ideia" [--objetivo negocio|pessoal|social|trabalho|outro] [--tem "..."] [--para "..."] [--json]
//   gemini-code conselho objetivos      os objetivos (cada um muda o peso dos conselheiros na nota)
//   No chat (gemini-code chat): /conselho A IDEIA [--objetivo X] [--tem ...] [--para ...]; sem opções, o chat
//   pergunta o objetivo, o que a pessoa já tem e para quem é (Enter pula), como a janela do site.
// Cinco conselheiros avaliam a ideia, cada um pela sua lente e sem ver os outros, e o relator junta (src/conselho.js;
// sem ferramentas: o conselho só opina). A nota e o teto do veredito saem do núcleo (src/site/publico/conselho-nucleo.js,
// o mesmo do site e da versão web), não da IA. Daqui nada é gravado; no chat, o veredito entra na conversa (e na
// sessão), como no site, para a conversa seguir dali.
'use strict';

const N = require('./site/publico/conselho-nucleo');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });
const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const EXEMPLO = 'gemini-code conselho "Vender marmitas fit para as academias do bairro" --objetivo negocio --tem "R$ 2 mil e uma bicicleta"';
const AJUDA = Object.freeze([
  'Uso: gemini-code conselho "a ideia" [--objetivo negocio|pessoal|social|trabalho|outro] [--tem "..."] [--para "..."] [--json]',
  '  O Conselho diz se a ideia é boa de verdade: cinco conselheiros (quem usaria, quem faz, mercado e dinheiro, riscos e',
  '  regras, o cético) avaliam, cada um pela sua lente e sem ver os outros; o relator junta tudo num veredito com nota,',
  '  o que mudar e o teste mais barato para conferir antes de investir.',
  '  --objetivo   o que você quer com a ideia (muda o peso de cada conselheiro; veja: gemini-code conselho objetivos)',
  '  --tem        o que você já tem para começar (dinheiro, tempo, o que sabe fazer)',
  '  --para       para quem é',
  '  --json       o resultado inteiro em JSON (para scripts)',
  `  Ex.: ${EXEMPLO}`,
  '  No chat (gemini-code chat): /conselho A IDEIA (sem opções, ele pergunta o objetivo e o resto). No site: o botão 👥.',
  `  ${N.AVISO}`,
]);
const AJUDA_CHAT = Object.freeze([
  'Uso: /conselho A IDEIA [--objetivo negocio|pessoal|social|trabalho|outro] [--tem ...] [--para ...]',
  '  Cinco conselheiros avaliam a ideia (cada um pela sua lente, sem ver os outros) e o relator dá o veredito com nota.',
  '  Sem opções, eu pergunto o objetivo, o que você já tem e para quem é (Enter pula). As últimas falas desta conversa',
  '  vão junto (para entender "a ideia que conversamos"), e o veredito fica na conversa: depois, pergunte sobre ele.',
  '  Ex.: /conselho Vender marmitas fit para as academias do bairro --objetivo negocio --tem R$ 2 mil e uma bicicleta',
  '  /conselho de novo: avalia de novo com as mudanças que o último veredito sugeriu (você escolhe quais) e as suas',
  '  respostas às perguntas dele. É um conselho novo, do zero; com o mesmo objetivo, a nota de antes aparece ao lado.',
]);

// ---------------------------------------------------------------------------
// O objetivo: a chave da lista fixa do núcleo, o número do menu ou como a pessoa fala
// ---------------------------------------------------------------------------
const OBJETIVOS_NO_MENU = Object.freeze(Object.keys(N.ROTULOS_OBJETIVO));
const APELIDOS_OBJETIVO = Object.freeze({
  negocio: 'negocio', negocios: 'negocio', dinheiro: 'negocio', renda: 'negocio', 'renda-extra': 'negocio', empresa: 'negocio', vender: 'negocio', venda: 'negocio',
  pessoal: 'pessoal', hobby: 'pessoal', lazer: 'pessoal', diversao: 'pessoal',
  social: 'social', comunidade: 'social', ajudar: 'social', ong: 'social', voluntario: 'social',
  trabalho: 'trabalho', escola: 'trabalho', faculdade: 'trabalho', emprego: 'trabalho', estudo: 'trabalho',
  outro: 'outro', 'nao-sei': 'outro', naosei: 'outro',
});

/** O objetivo de um termo ("negocio", "Negócio", "dinheiro", "2"...) ou null. */
function acharObjetivo(termo) {
  const k = semAcento(termo).trim().replace(/\s+/g, '-');
  if (/^[1-9]$/.test(k)) return OBJETIVOS_NO_MENU[Number(k) - 1] || null;
  return tem(APELIDOS_OBJETIVO, k) ? APELIDOS_OBJETIVO[k] : null;
}

function linhasDosObjetivos() {
  return [
    'Os objetivos (mudam o peso de cada conselheiro na nota: uma ideia pode ser ótima como hobby e fraca como negócio):',
    ...OBJETIVOS_NO_MENU.map((k, i) => `  ${i + 1}) ${k.padEnd(9)} ${N.ROTULOS_OBJETIVO[k]}`),
    'Também valem: dinheiro, renda, hobby, comunidade, escola, faculdade. Sem objetivo, o conselho assume o mais provável e diz qual.',
  ];
}

const erro = (mensagem) => new Error(mensagem);
const desconhecida = (nome) => erro(`opção desconhecida: --${N.limpar(nome, 30)}. Veja: gemini-code conselho ajuda`);

/** Guarda o valor de uma opção no que foi lido (o objetivo conferido na hora). */
function guardar(out, nome, valor) {
  if (nome === 'objetivo') {
    const k = acharObjetivo(valor);
    if (!k) throw erro(`objetivo desconhecido: "${N.limpar(valor, 30)}". Use ${OBJETIVOS_NO_MENU.slice(0, -1).join(', ')} ou ${OBJETIVOS_NO_MENU[OBJETIVOS_NO_MENU.length - 1]}`);
    out.pedido.objetivo = k;
  } else if (nome === 'tem') out.pedido.recursos = valor;
  else if (nome === 'para') out.pedido.publico = valor;
  out.deu = true;
}

/**
 * As opções da linha de comando (já separada pelo shell): { ideia, pedido, json, deu } — `deu`: a pessoa passou
 * alguma opção do pedido. "--" encerra as opções (o resto é a ideia, mesmo começando com "--").
 */
function lerArgs(args) {
  const out = { ideia: '', pedido: {}, json: false, deu: false };
  const ideia = [];
  const lista = Array.isArray(args) ? args.map((a) => String(a)) : [];
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (a === '--') { ideia.push(...lista.slice(i + 1)); break; }
    const m = /^--([^=\s]+)(?:=([\s\S]*))?$/.exec(a);
    if (!m) { ideia.push(a); continue; }
    const nome = semAcento(m[1]);
    if (nome === 'json') { if (m[2] !== undefined) throw erro('--json não leva valor'); out.json = true; continue; }
    if (!['objetivo', 'tem', 'para'].includes(nome)) throw desconhecida(m[1]);
    let valor = m[2];
    if (valor === undefined) {
      if (i + 1 >= lista.length) throw erro(`falta o valor de --${nome}`);
      valor = lista[++i];
    }
    guardar(out, nome, valor);
  }
  out.ideia = ideia.join(' ');
  return out;
}

// Uma opção no meio do texto do chat: "--nome" no começo ou depois de um espaço
const OPCAO_NO_CHAT = /(^|\s)--([^\s=]+)(=|\s+|$)/g;
const ASPAS = Object.freeze({ '"': '"', '“': '”', '„': '”' });

/**
 * As opções do "/conselho" do chat, onde ninguém separa os argumentos: a ideia vem como foi escrita (com "d'água" e
 * tudo). O valor de uma opção vai entre aspas ("..." ou as “curvas” do teclado do celular) ou, sem aspas, é uma palavra
 * (--objetivo) ou vai até a próxima opção (--tem, --para). @returns {{ ideia, pedido, deu }}
 */
function lerDoChat(texto) {
  const s = String(texto || '');
  const out = { ideia: '', pedido: {}, deu: false };
  const ideia = [];
  let i = 0;
  while (i < s.length) {
    OPCAO_NO_CHAT.lastIndex = i;
    const m = OPCAO_NO_CHAT.exec(s);
    if (!m) { ideia.push(s.slice(i)); break; }
    ideia.push(s.slice(i, m.index));
    const nome = semAcento(m[2]);
    if (!['objetivo', 'tem', 'para'].includes(nome)) throw erro(`opção desconhecida: --${N.limpar(m[2], 30)}. Use --objetivo, --tem ou --para (/conselho ajuda)`);
    let j = m.index + m[0].length;
    let valor;
    const fecha = tem(ASPAS, s.charAt(j)) ? ASPAS[s.charAt(j)] : null;
    if (fecha) {
      const fim = s.indexOf(fecha, j + 1);
      if (fim < 0) throw erro(`faltou fechar as aspas de --${nome}`);
      valor = s.slice(j + 1, fim);
      j = fim + 1;
    } else if (nome === 'objetivo') {
      // "renda extra", "não sei": até três palavras, a mais longa que for um objetivo (o resto volta para a ideia)
      const palavras = [];
      const re = /\S+/g;
      re.lastIndex = j;
      for (let p = re.exec(s); p && palavras.length < 3 && !p[0].startsWith('--'); p = re.exec(s)) palavras.push({ t: p[0], fim: p.index + p[0].length });
      let n = palavras.length;
      while (n > 1 && !acharObjetivo(palavras.slice(0, n).map((x) => x.t).join(' '))) n--;
      valor = palavras.slice(0, n).map((x) => x.t).join(' ');
      if (n) j = palavras[n - 1].fim;
    } else {
      OPCAO_NO_CHAT.lastIndex = j;
      const prox = OPCAO_NO_CHAT.exec(s);
      const fim = prox ? prox.index : s.length;
      valor = s.slice(j, fim);
      j = fim;
    }
    if (!String(valor).trim() || (!fecha && /^--\S/.test(String(valor).trim()))) throw erro(`falta o valor de --${nome}`);
    guardar(out, nome, valor);
    i = j;
  }
  out.ideia = ideia.join(' ');
  return out;
}

/** Uma chave colada (a string do MongoDB, um token de API) iria para a IA: o conselho recusa antes de chamar. */
function temChave(...textos) {
  const S = require('./site/publico/segredos-nucleo');
  return textos.some((t) => S.acharSegredos(String(t || '')).length > 0);
}

/** O pedido e a ideia conferidos (o núcleo limpa e limita); um erro que a pessoa entende. */
function conferir({ ideia, pedido }) {
  const p = N.validarPedido(pedido);
  const texto = N.lerIdeia(ideia);
  if (temChave(texto)) throw erro('a ideia parece ter uma chave (uma senha, um token de API): ela iria para a IA. Tire a chave e chame o conselho de novo.');
  if (temChave(p.recursos, p.publico)) throw erro('tire a chave de "--tem" e "--para" (ela iria para a IA)');
  return { ideia: texto, pedido: p };
}

// ---------------------------------------------------------------------------
// O que aparece: o andamento e o veredito
// ---------------------------------------------------------------------------
/** A linha do andamento de um evento do núcleo (ou null). Os nomes vêm da lista fixa, nunca do evento. */
function linhaDoAndamento(ev) {
  if (!ev || typeof ev !== 'object') return null;
  if (ev.etapa === 'inicio') return L('dim', `👥 O conselho está avaliando a sua ideia: ${N.CONSELHEIROS.length} conselheiros, cada um pela sua lente e sem ver os outros…`);
  if (ev.etapa === 'conselheiro' && typeof ev.id === 'string' && tem(N.POR_ID, ev.id)) {
    const c = N.POR_ID[ev.id];
    const pronto = ev.estado === 'pronto' && typeof ev.nota === 'number' && Number.isFinite(ev.nota);
    const como = pronto ? `nota ${N.fmt(Math.max(0, Math.min(10, ev.nota)))}` : ev.estado === 'recusou' ? 'recusou avaliar' : 'não respondeu';
    return L('dim', `   ${c.emoji} ${c.nome}: ${como}`);
  }
  if (ev.etapa === 'relator') return L('dim', '   ⚖\ufe0f Relator: juntando as opiniões no veredito…');
  return null;
}

/** O veredito em linhas (N.paraTexto), com o filtro de palavrões do que aparece. */
function linhasDoVeredito(r, { filtrar = (t) => t } = {}) {
  const linhas = String(filtrar(N.paraTexto(r)) || '').split('\n').map((t) => L('texto', t));
  if (!linhas.length || !linhas[0].texto) return [];
  linhas[0].nivel = !r.recusa && r.veredito === 'vale' ? 'ok' : 'aviso';
  const ultima = linhas[linhas.length - 1];
  if (ultima.texto === N.AVISO) ultima.nivel = 'dim';
  return linhas;
}

/** O resultado para scripts: o de N.reunir, mais o rótulo do veredito e o aviso. */
function paraJson(r) {
  return JSON.stringify({ ...r, ...(r && !r.recusa ? { rotulo: N.ROTULOS_VEREDITO[r.veredito] } : {}), aviso: N.AVISO }, null, 2);
}

const mensagemDoErro = (e) => N.limpar(e && e.message ? e.message : String(e || 'falhou'), 600) || 'falhou';

// ---------------------------------------------------------------------------
// gemini-code conselho ...
// ---------------------------------------------------------------------------
/**
 * O comando. `aoAndamento(L)`: uma linha do andamento (o bin escreve no stderr, para o --json sair limpo);
 * `aoAviso(texto)`: um aviso do provedor (o Gemini trocou de modelo); `filtrar(texto)`: o filtro de palavrões.
 * @returns {Promise<{ linhas, codigo }>}
 */
async function executar(rest, {
  avaliar = (o) => require('./conselho').avaliar(o),
  aoAndamento = () => {},
  aoAviso = () => {},
  filtrar = (t) => t,
  signal = null,
} = {}) {
  const args = Array.isArray(rest) ? rest.map((a) => String(a)) : [];
  const sub = semAcento(args[0] || '');
  if (['ajuda', 'help', '--help', '-h'].includes(sub)) return ok(...AJUDA.map((t) => L('texto', t)));
  if (sub === 'objetivos' && args.length === 1) return ok(...linhasDosObjetivos().map((t) => L('texto', t)));
  let o;
  try { o = lerArgs(args); } catch (e) { return falha(mensagemDoErro(e)); }
  if (!o.ideia.trim()) return { linhas: [L('erro', 'Erro: escreva a ideia.'), ...AJUDA.map((t) => L('dim', t))], codigo: 1 };
  let c;
  try { c = conferir(o); } catch (e) { return falha(mensagemDoErro(e)); }
  let r;
  try {
    r = await avaliar({
      ideia: c.ideia, pedido: c.pedido, signal,
      aoEvento: (ev) => { const l = linhaDoAndamento(ev); if (l) aoAndamento(l); },
      aoAviso: (t) => aoAviso(N.limpar(t, 500)),
    });
  } catch (e) {
    if ((signal && signal.aborted) || (e && e.parado)) return { linhas: [L('aviso', 'Conselho parado.')], codigo: 130 };
    return { linhas: [L('erro', `Erro no conselho: ${mensagemDoErro(e)}`)], codigo: 1 };
  }
  if (o.json) return ok(L('texto', paraJson(r)));
  const linhas = linhasDoVeredito(r, { filtrar });
  if (!linhas.length) return falha('o conselho não chegou a um veredito');
  return ok(L('texto', ''), ...linhas);
}

// ---------------------------------------------------------------------------
// O "/conselho" do chat do terminal
// ---------------------------------------------------------------------------
/**
 * Interpreta a linha. null quando não é o comando; { linhas, codigo } para a ajuda, os objetivos ou um erro antes de
 * chamar a IA; senão { ideia, pedido, perguntar } (perguntar: nenhuma opção veio, então o chat pergunta).
 */
function interpretarNoChat(cmd) {
  const m = /^\/conselho(?:\s+([\s\S]*))?$/i.exec(String(cmd || '').trim());
  if (!m) return null;
  const resto = String(m[1] || '').trim();
  if (!resto || /^(ajuda|help|\?)$/i.test(resto)) return ok(...AJUDA_CHAT.map((t) => L('dim', t)));
  if (/^de\s+novo$/i.test(resto)) return { deNovo: true };
  if (/^objetivos$/i.test(resto)) return ok(...linhasDosObjetivos().map((t) => L('dim', t)));
  let o;
  try { o = lerDoChat(resto); } catch (e) { return falha(mensagemDoErro(e)); }
  if (!o.ideia.trim()) return falha('escreva a ideia depois de /conselho. Ex.: /conselho Vender marmitas fit para as academias do bairro');
  // a ideia é conferida antes das perguntas: ninguém responde três perguntas para depois saber que faltou algo
  try { N.lerIdeia(o.ideia); } catch (e) { return falha(mensagemDoErro(e)); }
  return { ideia: o.ideia, pedido: o.pedido, perguntar: !o.deu };
}

/**
 * As três perguntas (as mesmas da janela do site): o objetivo, o que a pessoa já tem e para quem é; Enter pula cada
 * uma. `perguntar(texto)` -> Promise<string> ('' quando cancelada). Devolve o pedido, ou null quando `parado()`.
 */
async function perguntarPedido({ perguntar, escrever = () => {}, parado = () => false }) {
  escrever(L('dim', 'O objetivo muda o peso de cada conselheiro na nota:'));
  OBJETIVOS_NO_MENU.forEach((k, i) => escrever(L('dim', `   ${i + 1}) ${N.ROTULOS_OBJETIVO[k]}`)));
  let objetivo = N.OBJETIVO_PADRAO;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const r = String(await perguntar(`Objetivo (1 a ${OBJETIVOS_NO_MENU.length}; Enter pula): `) || '').trim();
    if (parado()) return null;
    if (!r) break;
    const k = acharObjetivo(r);
    if (k) { objetivo = k; break; }
    escrever(L('aviso', tentativa ? 'Não entendi; fica "não sei" (o conselho assume o objetivo mais provável e diz qual).' : `Responda com o número (1 a ${OBJETIVOS_NO_MENU.length}) ou Enter para pular.`));
  }
  const texto = async (pergunta, max) => {
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const bruto = String(await perguntar(pergunta) || '');
      if (parado()) return null;
      const r = N.limpar(bruto, max + 1);
      if (temChave(bruto)) escrever(L('aviso', 'Isso parece uma chave (uma senha, um token): ela iria para a IA. Escreva sem a chave.'));
      else if (r.length > max) escrever(L('aviso', `Passou de ${max} caracteres: resuma.`));
      else return r;
    }
    escrever(L('aviso', '(fica sem: o conselho avalia sem isso)'));
    return '';
  };
  const recursos = await texto('O que você já tem para começar? (dinheiro, tempo, o que sabe fazer; Enter pula): ', N.MAX_RECURSOS);
  if (recursos === null) return null;
  const publico = await texto('Para quem é? (Enter pula): ', N.MAX_PUBLICO);
  if (publico === null) return null;
  return N.validarPedido({ objetivo, recursos, publico });
}

/**
 * v0.90.0: a memória do último conselho deste chat (guardada por quem chama, com a nota que ESTE processo calculou)
 * vale só enquanto o veredito dela ainda está na conversa (uma conversa nova ou outra sessão não têm "antes").
 */
function memoriaNaConversa(anterior, history) {
  if (!anterior || typeof anterior !== 'object' || typeof anterior.md !== 'string' || !anterior.md) return null;
  const esta = Array.isArray(history) && history.some((m) => m && m.role === 'model' && Array.isArray(m.parts) && m.parts.length === 1 && m.parts[0] && m.parts[0].text === anterior.md);
  return esta ? anterior : null;
}

/**
 * v0.90.0: "/conselho de novo" — cada mudança do último veredito (Enter inclui, "n" deixa de fora) e cada pergunta
 * (Enter pula; uma chave colada não vai). Devolve { ideia, fora, igual } (igual: nada mudou) ou null quando `parado()`.
 */
async function perguntarDeNovo({ anterior, perguntar, escrever = () => {}, parado = () => false }) {
  const { paraExibir } = require('./ui/textoSeguro');
  const d = N.paraAvaliarDeNovo(anterior) || { mudancas: [], perguntas: [] };
  const escolhidas = [];
  if (d.mudancas.length) escrever(L('dim', 'As mudanças que o conselho sugeriu (Enter inclui; "n" deixa de fora):'));
  for (const mudanca of d.mudancas) {
    const r = String(await perguntar(`  Incluir "${paraExibir(mudanca)}"? (S/n): `) || '').trim();
    if (parado()) return null;
    if (!/^n(ao|ão)?$/i.test(r)) escolhidas.push(mudanca);
  }
  const respostas = [];
  if (d.perguntas.length) escrever(L('dim', 'As perguntas do conselho (responda as que souber; Enter pula):'));
  for (const pergunta of d.perguntas) {
    let resposta = '';
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const bruto = String(await perguntar(`  ${paraExibir(pergunta)} `) || '');
      if (parado()) return null;
      const r = N.limpar(bruto, N.MAX_RESPOSTA_DA_PESSOA + 1);
      if (temChave(bruto)) escrever(L('aviso', 'Isso parece uma chave (uma senha, um token): ela iria para a IA. Escreva sem a chave.'));
      else if (r.length > N.MAX_RESPOSTA_DA_PESSOA) escrever(L('aviso', `Passou de ${N.MAX_RESPOSTA_DA_PESSOA} caracteres: resuma.`));
      else { resposta = r; break; }
    }
    respostas.push(resposta);
  }
  const { texto, fora } = N.ideiaComMudancas({ ideia: anterior.ideia, mudancas: escolhidas, perguntas: d.perguntas, respostas });
  return { ideia: texto, fora, igual: texto === N.limparTexto(anterior.ideia, N.MAX_IDEIA) };
}

/**
 * As falas da conversa do terminal como o conselho as lê: o mesmo filtro das conversas do site (sem resultados de
 * ferramenta e pensamentos, sem o que foi junto do pedido, como o contexto de um hook ou a nota do cofre).
 */
function conversaDoHistorico(history) {
  return require('./site/servidor').paraExibicao(Array.isArray(history) ? history : []);
}

/**
 * O "/conselho" no chat do terminal, do pedido ao veredito. `escrever(L)`: mostra uma linha; `perguntar(texto)`: uma
 * pergunta ao teclado; `history`: a conversa (o conselho lê as últimas falas, e o veredito entra nela). `ultra`: o
 * modo Ultra do chat (o conselho não usa: avisa). `anterior`: a `memoria` que o último conselho deste chat devolveu
 * (v0.90.0, para "/conselho de novo"). Devolve { history, resultado, memoria } com o pedido e o veredito no fim; null
 * quando a linha não é o comando; {} quando nada mudou (ajuda, erro, Ctrl+C).
 */
async function noChat(cmd, {
  history = [], modelName, signal = null, ultra = false, anterior = null,
  escrever = () => {}, perguntar = async () => '', filtrar = (t) => t,
  avaliar = (o) => require('./conselho').avaliar(o),
  encerrada = (h) => require('./seguranca').historicoEncerrado(h),
} = {}) {
  const i = interpretarNoChat(cmd);
  if (!i) return null;
  if (i.linhas) { i.linhas.forEach(escrever); return {}; }
  // a IA encerrou esta conversa (foi ofendida): o conselho também só numa conversa nova
  if (encerrada(history)) { escrever(L('aviso', `${require('./seguranca').AVISO_ENCERRADA} Digite /nova.`)); return {}; }
  const parado = () => Boolean(signal && signal.aborted);
  let ideia = i.ideia;
  let pedido = i.pedido;
  let antes = null;
  if (i.deNovo) {
    // v0.90.0: a mesma ideia e o mesmo pedido (o objetivo igual: as notas se comparam), com o que a pessoa escolher
    const memoria = memoriaNaConversa(anterior, history);
    if (!memoria) { escrever(L('aviso', 'Não há um veredito do conselho nesta conversa para avaliar de novo: use /conselho A IDEIA.')); return {}; }
    if (!N.paraAvaliarDeNovo(memoria)) { escrever(L('aviso', 'O último veredito não deixou mudanças nem perguntas: para avaliar outra versão, use /conselho A IDEIA NOVA.')); return {}; }
    const escolha = await perguntarDeNovo({ anterior: memoria, perguntar, escrever, parado });
    if (!escolha) { escrever(L('aviso', '(conselho cancelado: nada foi enviado)')); return {}; }
    if (escolha.igual) { escrever(L('aviso', 'A ideia ficou igual à de antes (nenhuma mudança e nenhuma resposta): o conselho não foi chamado.')); return {}; }
    if (escolha.fora) escrever(L('aviso', `${escolha.fora === 1 ? 'Um item não coube' : `${escolha.fora} itens não couberam`} no limite da ideia (${N.MAX_IDEIA} caracteres) e ficou de fora.`));
    ideia = escolha.ideia;
    pedido = memoria.pedido;
    antes = { nota: memoria.nota, veredito: memoria.veredito };
  } else if (i.perguntar) {
    pedido = await perguntarPedido({ perguntar, escrever, parado });
    if (!pedido) { escrever(L('aviso', '(conselho cancelado: nada foi enviado)')); return {}; }
  }
  let c;
  try { c = conferir({ ideia, pedido }); } catch (e) { escrever(L('erro', `Erro: ${mensagemDoErro(e)}`)); return {}; }
  if (ultra) escrever(L('dim', '(o conselho usa o modelo de sempre, sem o Ultra: são seis perguntas, e o Ultra gastaria a cota seis vezes)'));
  let r;
  try {
    r = await avaliar({
      ideia: c.ideia, pedido: c.pedido, conversa: conversaDoHistorico(history), signal,
      ...(modelName ? { modelName } : {}),
      aoEvento: (ev) => { const l = linhaDoAndamento(ev); if (l) escrever(l); },
      aoAviso: (t) => escrever(L('aviso', N.limpar(t, 500))),
    });
  } catch (e) {
    if (parado() || (e && e.parado)) { escrever(L('aviso', '(conselho parado: nada ficou na conversa)')); return {}; }
    escrever(L('erro', `Erro no conselho: ${mensagemDoErro(e)}`));
    return {};
  }
  const final = N.comAnterior(r, antes);
  const md = N.paraMarkdown(final);
  const linhas = linhasDoVeredito(final, { filtrar });
  if (!md || !linhas.length) { escrever(L('erro', 'Erro no conselho: ele não chegou a um veredito')); return {}; }
  escrever(L('texto', ''));
  linhas.forEach(escrever);
  const deNovo = N.paraAvaliarDeNovo(final);
  escrever(L('dim', `(o veredito ficou na conversa: pode perguntar sobre ele${deNovo ? '; /conselho de novo avalia com as mudanças' : ''})`));
  return {
    history: [...history, { role: 'user', parts: [{ text: N.falaDaPessoa(c.ideia, c.pedido) }] }, { role: 'model', parts: [{ text: md }] }],
    resultado: final,
    // v0.90.0: o que "/conselho de novo" precisa (a nota que este processo calculou; nunca lida de um texto da conversa)
    memoria: final.recusa ? null : { ideia: c.ideia, pedido: c.pedido, nota: final.nota, veredito: final.veredito, md, ...(deNovo || {}) },
  };
}

module.exports = {
  AJUDA, AJUDA_CHAT, APELIDOS_OBJETIVO, OBJETIVOS_NO_MENU,
  acharObjetivo, lerArgs, lerDoChat, conferir, linhaDoAndamento, linhasDoVeredito, paraJson,
  executar, interpretarNoChat, perguntarPedido, conversaDoHistorico, noChat, memoriaNaConversa, perguntarDeNovo,
};
