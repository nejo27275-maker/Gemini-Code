// src/tools/index.js
'use strict';

const fileTools = require('./fileTools');
// v0.41.0: edição atômica em vários arquivos, busca por nome (glob) e leitura de páginas web.
const multiEditTools = require('./multiEditTools');
const globTools = require('./globTools');
const webTools = require('./webTools');
// v0.112.0: a busca na internet, com as fontes (o Google com a chave da pessoa; sem ela, as fontes abertas)
const pesquisaTools = require('./pesquisaTools');
const shellTools = require('./shellTools');
// v0.43.0: controlar aparelhos Android do usuário (TV, celular) por adb.
const adbTools = require('./adbTools');
// v0.44.0: navegador de verdade (Chrome/Chromium sem janela) controlado pelo agente.
const browserTools = require('./browserTools');
const searchTools = require('./searchTools');
const checkTools = require('./checkTools');
const mcpClient = require('./mcpClient');
const subagent = require('../subagent');
const skillLoader = require('../skills/loader');
const todoTools = require('./todoTools');
const workflowTools = require('./workflowTools');
// v0.42.0: memória e base de conhecimento dos agentes pessoais (só aparecem numa conversa com um deles).
const personalTools = require('./personalTools');
// v0.46.0: saúde (só no aliado de saúde) e imagens (gerar, editar, melhorar, descrever).
const saudeTools = require('./saudeTools');
const imagemTools = require('./imagemTools');
// v0.46.0: câmera e vídeo (sob demanda: aliado com o preset "midia") e a lista de compras (preset "compras").
const midiaTools = require('./midiaTools');
const comprasTools = require('./comprasTools');
// v0.47.0: redes sociais (publica só com o usuário confirmando) e o computador (mouse, teclado, tela) — sob demanda
const redesTools = require('./redesTools');
const computadorTools = require('./computadorTools');
const desafioTools = require('./desafioTools');
const futebolTools = require('./futebolTools'); // v0.52.0: o treinador de futebol (sob demanda)
const academiaTools = require('./academiaTools'); // v0.66.0: o treino de academia (sob demanda)
const musicaTools = require('./musicaTools'); // v0.67.0: o estúdio de música (sob demanda)
const estudoTools = require('./estudoTools'); // v0.87.0: o modo de estudo (cartões, quiz e o plano até a prova; sob demanda)
const googleTools = require('./googleTools'); // v0.68.0: o Gmail, a Agenda e as Tarefas do Google, só leitura (sob demanda, sensível)
// v0.55.0: o telefone (WhatsApp, ligação, SMS, e-mail, agenda) e o video game (RetroArch, controle no Android, ligar
// pela rede) — sob demanda: mexem em dado pessoal (a agenda) e em aparelhos
const telefoneTools = require('./telefoneTools');
const jogoTools = require('./jogoTools');
// v0.57.0: engenharia reversa só de leitura (o que um arquivo, programa ou APK é por dentro) — sob demanda
const reversaTools = require('./reversaTools');
// v0.58.0: a proteção do celular (apps perigosos, DNS contra anúncios/+18, Wi-Fi, golpes) — sob demanda: lê os apps
// do aparelho e muda configurações dele (sempre perguntando)
const protecaoTools = require('./protecaoTools');
// v0.59.0: o criador de design (a página /design do site): a IA vê e muda os quadros — sob demanda (cada declaração
// custa tokens em todo pedido); o site liga quando a pessoa conversa pela página de design
const criadorTools = require('./criadorTools');
// v0.60.0: o antivírus (varrer, downloads, quarentena) — sob demanda: lê arquivos da pessoa e isola (perguntando)
const antivirusTools = require('./antivirusTools');
// v0.61.0: o xadrez (analisar, avaliar o lance, dica, problemas, mostrar no tabuleiro) — sob demanda: só calcula, mas
// cada declaração custa tokens em todo pedido; o site liga quando a pessoa conversa pela página de xadrez
const xadrezTools = require('./xadrezTools');
// v0.62.0: a Bíblia — "biblia" (o texto instalado: ler, buscar, versículo do dia; o site liga pela página da Bíblia) e
// "biblia_plano" (o plano de leitura e os favoritos: pessoais, nunca ligada pelo site) — sob demanda
const bibliaTools = require('./bibliaTools');
// v0.63.0: as automações por nós — a IA só propõe (nunca salva, agenda ou roda); o site liga pela página de automações
const automacaoTools = require('./automacaoTools');
// v0.76.0: a IA pede a chave do projeto quando precisa (o valor vai direto para o cofre; ela nunca vê) e manda o print
// do site do projeto (aparece no chat; os erros do console voltam para ela)
const segredosTools = require('./segredosTools');
const printTools = require('./printTools');
// v0.84.0 (dos ramos gemini-code-completion e ci-hdr-test-metadata) — sob demanda, como as outras especiais (cada
// declaração custa tokens em todo pedido; o pendrive é hardware): liga pela página Plugins ou pelo ferramentasExtras
const godotTools = require('./godotTools'); // Godot sem janela: validar, importar, testar e executar (pergunta antes)
const securityTools = require('./securityTools'); // varredura de segredos do projeto (sem mostrar os valores)
const model3dTools = require('./model3dTools'); // objetos 3D (GLB, OBJ, STL) a partir de formas
const usbTools = require('./usbTools'); // pendrives: listar, copiar e ejetar (cópia e ejeção perguntam antes)
// v0.112.0: o pedido leve (src/agent.js): as ferramentas grandes que quase nenhum pedido usa entram pelo assunto da conversa,
// ou quando a IA pede com a mais_ferramentas
const ocasionais = require('./ocasionais');

// v0.41.0: lista VAZIA significa "nenhuma ferramenta"; só a AUSÊNCIA de lista
// (undefined/null) libera todas. Antes `[]` liberava tudo: um passo de workflow
// com `tools: []` rodado por `gemini-code agent run` recebia write_file e run_shell.
const semRestricao = (allowedNames) => allowedNames == null;

// v0.46.0: ferramentas SOB DEMANDA — só entram quando a lista de ferramentas as cita (um aliado com o preset
// "saude", "compras" ou "midia") ou quando o usuário as liga no config (ferramentasExtras). O chat comum não as
// carrega: cada declaração custa tokens em todo pedido, e dado de saúde não entra numa conversa qualquer.
const SOB_DEMANDA = [saudeTools, midiaTools, comprasTools, redesTools, computadorTools, desafioTools, futebolTools, academiaTools, telefoneTools, jogoTools, reversaTools, protecaoTools, criadorTools, antivirusTools, xadrezTools, bibliaTools, automacaoTools, musicaTools, estudoTools, googleTools, godotTools, securityTools, model3dTools, usbTools];
const nomeSobDemanda = (nome) => SOB_DEMANDA.some((m) => m.declarations.some((d) => d.name === nome));
// v0.51.0: ligadas só nesta execução do programa, como se estivessem no ferramentasExtras — o modo site liga o
// "video" quando a pessoa manda um vídeo (ou um áudio, para a trilha) pela página: ali ela pediu para mexer num vídeo.
// v0.59.0: e o "design" quando ela conversa pela página de design (só mexe nos designs do projeto).
// v0.61.0: e o "xadrez" quando ela conversa pela página de xadrez (só calcula e desenha no tabuleiro dela).
// v0.62.0: e a "biblia" (só o texto) pela página da Bíblia — nunca a "biblia_plano", que é pessoal.
// v0.63.0: e a "automacao" pela página de automações (só propõe: quem salva e agenda é a pessoa).
// v0.66.0: e o "futebol" e a "academia" pela página do modo treino (montam treinos e leem a carga e o progresso;
// anotar no registro pergunta antes).
// v0.67.0: e a "musica" pelo estúdio de música (compõe e mostra no estúdio; só grava arquivos novos em musicas/).
// v0.87.0: e o "estudo" pela página do modo de estudo, pelo botão "Estudo" do chat e pelo /estudo do terminal (só
// propõe cartões e quiz e monta o plano; não grava nada).
// Só as desta lista (nunca câmera, saúde, redes, computador...) e nunca alargam a lista de ferramentas de um aliado.
// v0.104.0: e o "model3d" (só grava arquivos novos), quando a pessoa pede um modelo 3D na conversa (ligarPeloPedido).
const LIGAVEIS_NA_SESSAO = Object.freeze(['video', 'design', 'xadrez', 'biblia', 'automacao', 'futebol', 'academia', 'musica', 'estudo', 'model3d']);
const extrasDaSessao = new Set();
function ligarNaSessao(nome) {
  if (!LIGAVEIS_NA_SESSAO.includes(nome)) return false;
  extrasDaSessao.add(nome);
  return true;
}
// v0.104.0: as ferramentas de criação na conversa comum, pelo que a pessoa pede ("faz um modelo 3D de uma cadeira",
// "cria uma música", "edita este vídeo"): antes só existiam nas páginas delas (o estúdio de música) ou com
// ferramentasExtras. Liga só a que o pedido cita, para o pedido de sempre continuar leve (e rápido); as que já
// estão ligadas ficam até o fim do processo (o começo do pedido não muda: o cache do Gemini continua valendo).
const PELO_PEDIDO = Object.freeze([
  ['model3d', /(^|[^\p{L}\d])(3d|3-d|modelo tridimensional|objeto tridimensional|stl|glb|impress[ãa]o 3|impressora 3)([^\p{L}\d]|$)/iu],
  ['musica', /(m[úu]sica|melodia|batida|\bbeats?\b|can[çc][ãa]o|efeito sonoro|trilha sonora|instrumental|\bjingle|\bmidi\b|acordes?\b)/iu],
  ['video', /(v[íi]deos?\b|\bclipes?\b|\breels?\b|\bshorts\b)/iu],
]);
/** @returns {string[]} as ferramentas que este pedido ligou agora (as que já estavam ligadas não contam) */
function ligarPeloPedido(texto) {
  if (typeof texto !== 'string' || !texto) return [];
  const t = texto.slice(0, 4000);
  const ligadas = [];
  for (const [nome, re] of PELO_PEDIDO) {
    if (re.test(t) && !extrasDaSessao.has(nome) && ligarNaSessao(nome)) ligadas.push(nome);
  }
  return ligadas;
}
function extrasLigados() {
  let lista = [];
  try {
    const cfg = require('../config').loadConfig().ferramentasExtras;
    if (Array.isArray(cfg)) lista = cfg;
  } catch { /* config ilegível: só as da sessão */ }
  return extrasDaSessao.size ? [...lista, ...extrasDaSessao] : lista;
}
function liberadaSobDemanda(nome, allowedNames) {
  return semRestricao(allowedNames) ? extrasLigados().includes(nome) : allowedNames.includes(nome);
}

/** v0.112.0: a busca na internet só é oferecida quando pode funcionar (config set-pesquisa off e o modo solo a tiram). */
function pesquisaLigada() {
  try {
    const cfg = require('../config').loadConfig();
    return pesquisaTools.modoDaPesquisa(cfg) !== 'off' && !require('../solo').ativo(cfg);
  } catch { return true; }
}

/**
 * @param {string[]} [allowedNames] Se informado, só devolve as ferramentas
 *   cujo nome está nessa lista (usado pelos agentes/personas de agents/*.json,
 *   campo "allowedTools"); `[]` = nenhuma. Sem lista, devolve todas.
 */
async function getAllDeclarations(allowedNames) {
  // Evita iniciar/consultar servidores MCP quando o perfil de permissão
  // só admite ferramentas locais (ex.: run --read-only). Só carregamos MCP
  // se não houver restrição ou se a allowlist pedir explicitamente uma delas.
  const needsMcp = semRestricao(allowedNames) || allowedNames.some((name) => name.startsWith('mcp__'));
  const mcpDecls = needsMcp ? await mcpClient.declarationsForGemini() : [];
  const all = [
    ...fileTools.declarations,
    ...multiEditTools.declarations,
    ...globTools.declarations,
    ...webTools.declarations,
    ...(pesquisaLigada() ? pesquisaTools.declarations : []),
    ...shellTools.declarations,
    ...adbTools.declarations,
    ...browserTools.declarations,
    ...imagemTools.declarations,
    ...searchTools.declarations,
    ...checkTools.declarations,
    ...todoTools.declarations,
    ...workflowTools.declarations,
    ...skillLoader.declarations,
    ...subagent.declarations,
    ...personalTools.declarations,
    ...segredosTools.declarations,
    ...printTools.declarations,
    ...SOB_DEMANDA.flatMap((m) => m.declarations).filter((d) => liberadaSobDemanda(d.name, allowedNames)),
    ...mcpDecls,
  ];
  if (semRestricao(allowedNames)) return all;
  return all.filter((d) => allowedNames.includes(d.name));
}

// v0.45.1: args que não são um objeto (null, lista, texto — vindos de um modelo local confuso, de um workflow ou
// do MCP) viravam TypeError cru dentro de cada ferramenta ("Cannot read properties of null"). Agora viram {} e a
// ferramenta responde com o erro dela ("precisa de path"). Caminho com byte nulo não é caminho: recusa aqui.
function normalizarArgs(args) {
  return args && typeof args === 'object' && !Array.isArray(args) ? args : {};
}
const CAMPOS_DE_CAMINHO = ['path', 'cwd', 'arquivo', 'pasta', 'destino'];

// v0.90.0: um campo que a declaração diz ser texto ou número e veio como objeto, true/false (ou lista, num número)
// não faz sentido em ferramenta nenhuma: a mensagem saía "ação desconhecida: [object Object]" ou o erro cru do Node
// ("The "paths[0]" argument must be of type string"). Agora a ferramenta nem roda e a IA lê qual campo e o tipo certo.
// Um número num campo de texto passa (a idade "12", um telefone sem aspas), uma lista também (os lances do xadrez), um
// campo sim/não fica com a ferramenta (cada uma lê "sim" do jeito dela), e um campo "..._json" que veio como objeto
// vira o JSON dele (a IA mandou a automação pronta em vez do texto).
const TIPOS_SIMPLES = Object.freeze({ string: 'texto', number: 'um número', integer: 'um número inteiro', boolean: 'true ou false', array: 'uma lista' });
let declaracoesNativas = null;
function declaracaoNativa(nome) {
  if (!declaracoesNativas) {
    declaracoesNativas = new Map();
    for (const m of [fileTools, multiEditTools, globTools, webTools, pesquisaTools, shellTools, searchTools, checkTools, todoTools, workflowTools,
      skillLoader, subagent, adbTools, browserTools, imagemTools, segredosTools, printTools, ocasionais, ...SOB_DEMANDA]) {
      for (const d of m.declarations) declaracoesNativas.set(d.name, d);
    }
  }
  return declaracoesNativas.get(nome) || null;
}
// v0.92.0: o mesmo DENTRO de listas e objetos. Uma lista num campo de texto só passa com textos e números (os lances do
// xadrez); com um objeto dentro, cada ferramenta fazia String() nele e a IA lia "[object Object]" ou o erro cru do V8
// ("Cannot convert object to primitive value", de um {"toString":1}). Um item de uma lista de textos que veio como
// objeto, um campo de texto dentro de um item (todos[0].content) e um objeto onde a declaração pede uma lista também.
const tipoDeclarado = (p) => (p && typeof p.type === 'string' ? p.type.toLowerCase() : '');
function valorComTipoErrado(campo, v, p, nivel) {
  if (v === null || v === undefined || nivel > 8) return null;
  const tipo = tipoDeclarado(p);
  if (tipo === 'string' || tipo === 'number' || tipo === 'integer') {
    if (typeof v === 'boolean') return { campo, tipo, veio: String(v) };
    if (Array.isArray(v)) {
      if (tipo !== 'string') return { campo, tipo, veio: 'uma lista' };
      const dentro = v.find((x) => x !== null && typeof x === 'object');
      return dentro === undefined ? null : { campo, tipo, veio: Array.isArray(dentro) ? 'uma lista com outra lista dentro' : 'uma lista com um objeto dentro' };
    }
    return typeof v === 'object' ? { campo, tipo, veio: 'um objeto' } : null;
  }
  if (tipo === 'array') {
    if (!Array.isArray(v)) return typeof v === 'object' ? { campo, tipo, veio: 'um objeto' } : null;
    if (!p.items || typeof p.items !== 'object') return null;
    for (let i = 0; i < v.length && i < 1000; i++) {
      const e = valorComTipoErrado(`${campo}[${i}]`, v[i], p.items, nivel + 1);
      if (e) return e;
    }
    return null;
  }
  if (tipo === 'object' && typeof v === 'object' && !Array.isArray(v) && p.properties && typeof p.properties === 'object') {
    for (const [k, sub] of Object.entries(p.properties)) {
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      const e = valorComTipoErrado(`${campo}.${k}`, v[k], sub, nivel + 1);
      if (e) return e;
    }
  }
  return null;
}

/** O primeiro campo com o tipo errado ({ campo, tipo, veio }), ou null; `args` já normalizado (um objeto). */
function campoComTipoErrado(nome, args) {
  const d = declaracaoNativa(nome);
  const props = d && d.parameters && d.parameters.properties;
  if (!props || typeof props !== 'object') return null;
  for (const [campo, p] of Object.entries(props)) {
    if (!Object.prototype.hasOwnProperty.call(args, campo)) continue;
    const v = args[campo];
    const tipo = tipoDeclarado(p);
    // um campo sim/não fica com a ferramenta (cada uma lê "sim" do jeito dela)
    if (v === null || v === undefined || !Object.prototype.hasOwnProperty.call(TIPOS_SIMPLES, tipo) || tipo === 'boolean') continue;
    if (tipo === 'string' && /_json$/.test(campo) && typeof v === 'object' && !Array.isArray(v)) {
      try { args[campo] = JSON.stringify(v); continue; } catch { return { campo, tipo, veio: 'um objeto' }; }
    }
    const errado = valorComTipoErrado(campo, v, p, 0);
    if (errado) return errado;
  }
  return null;
}

// v0.77.0: depois de gravar código, a IA fica sabendo das chaves que o texto NOVO lê do ambiente e ainda não estão no
// cofre (só os nomes), para pedir com pedir_segredo sem depender de lembrar; e de um nome público com cara de segredo
// (VITE_OPENAI_API_KEY), que vaza para o navegador. Cada nome é avisado uma vez por processo. Nunca numa rotina nem
// para um convidado, e só quando a gravação aconteceu ("Arquivo salvo:" / "Editado:").
const GRAVAM = new Set(['write_file', 'edit_file', 'edit_files']);
const chavesAvisadas = new Set();
function notaDeChaves(name, args, resultado) {
  if (!GRAVAM.has(name) || typeof resultado !== 'string' || !/^(?:Arquivo salvo|Editado):/m.test(resultado)) return resultado;
  try {
    if (require('../ui/prompt').perguntasSuspensas()) return resultado;
    if (require('../security').getSessionRole() === 'guest') return resultado;
    const trechos = name === 'write_file' ? [{ texto: args.content, arquivo: args.path }]
      : name === 'edit_file' ? [{ texto: args.new_text, arquivo: args.path }]
        : (Array.isArray(args.edits) ? args.edits : []).map((e) => ({ texto: e && e.new_text, arquivo: e && e.path }));
    const C = require('../chavesDoProjeto');
    const faltam = [];
    const vazam = [];
    let noCofre = null;
    for (const { texto, arquivo } of trechos.slice(0, 50)) {
      if (typeof texto !== 'string' || !texto || typeof arquivo !== 'string') continue;
      for (const s of C.segredosQueOCodigoLe(texto.slice(0, 512 * 1024), arquivo)) {
        if (s.vaza) { if (!chavesAvisadas.has(`vaza:${s.nome}`) && !vazam.includes(s.nome)) vazam.push(s.nome); continue; }
        if (s.publica || chavesAvisadas.has(s.nome) || faltam.includes(s.nome)) continue;
        if (!noCofre) {
          const cofre = require('../cofre').padrao();
          const e = cofre.estado();
          if (e.danificado || (e.existe && !e.aberto)) return resultado; // fechado: não dá para saber o que falta
          noCofre = new Set(cofre.nomesSeAberto());
        }
        if (!noCofre.has(s.nome)) faltam.push(s.nome);
      }
    }
    const notas = [];
    if (faltam.length) {
      for (const n of faltam) chavesAvisadas.add(n);
      notas.push(`[chaves] Este código lê ${faltam.join(', ')}, que ${faltam.length === 1 ? 'não está' : 'não estão'} no cofre de ` +
        'segredos. Antes de rodar ou entregar, peça com pedir_segredo (todas de uma vez: "todas": true); a pessoa digita ' +
        'escondido e você não vê o valor. Nunca escreva a chave no código.');
    }
    if (vazam.length) {
      for (const n of vazam) chavesAvisadas.add(`vaza:${n}`);
      notas.push(`[chaves] Atenção: ${vazam.join(', ')} ${vazam.length === 1 ? 'vai' : 'vão'} para o navegador de quem abre o site ` +
        '(o prefixo público põe o valor no JavaScript): uma chave secreta aí fica pública. Leia essa chave num servidor ' +
        '(uma função) com um nome sem o prefixo, e avise a pessoa.');
    }
    return notas.length ? `${resultado}\n${notas.join('\n')}` : resultado;
  } catch { return resultado; }
}

// v0.78.0: o comando falhou por falta de uma chave? Um nome de segredo na mesma linha de um erro de "não definida" (not
// defined, missing, undefined, KeyError...) vira um aviso para a IA: pedir com pedir_segredo (não está no cofre) ou
// rodar de novo com "segredos" (está no cofre, mas o comando não recebeu). Só quando o comando FALHOU; um nome que o
// comando recebeu (em "segredos" ou mascarado como «segredo NOME» na saída) não conta. Nunca numa rotina nem para um
// convidado; cada aviso uma vez por nome no processo.
const FALHOU = /^Erro ao executar \(|\(falhou: /m;
const LINHA_DE_FALTA = /(?:\bundefined\b|\bnot defined\b|\bis not set\b|\bnot set\b|\bmissing\b|\bis required\b|\brequired\b|\bmust be (?:a string|set|defined|provided)\b|\bKeyError\b|\bis empty\b|não (?:está )?definid[ao]|não encontrad[ao]|faltando|faltou)/i;
const MONGO_VAZIO = /`?uri`? parameter to `?openUri\(\)`? must be a string, got "undefined"/i;
const faltasAvisadas = new Set();
function notaDeFalta(name, args, resultado) {
  if ((name !== 'run_shell' && name !== 'run_checks') || typeof resultado !== 'string' || !FALHOU.test(resultado)) return resultado;
  try {
    if (require('../ui/prompt').perguntasSuspensas()) return resultado;
    if (require('../security').getSessionRole() === 'guest') return resultado;
    const C = require('../chavesDoProjeto');
    const passados = new Set(Array.isArray(args.segredos) ? args.segredos.filter((s) => typeof s === 'string') : []);
    for (const m of resultado.matchAll(/«segredo ([A-Z][A-Z0-9_]{1,63})»/g)) passados.add(m[1]);
    const candidatos = [];
    for (const linha of resultado.slice(0, 200000).split('\n')) {
      if (!LINHA_DE_FALTA.test(linha)) continue;
      for (const m of linha.replace(/«segredo [A-Z][A-Z0-9_]{1,63}»/g, ' ').matchAll(/\b[A-Z][A-Z0-9_]{1,63}\b/g)) {
        const n = m[0];
        if (C.ehNomeDeSegredo(n) && !C.ehPublica(n) && !passados.has(n) && !candidatos.includes(n)) candidatos.push(n);
      }
      if (candidatos.length >= 8) break;
    }
    const mongoVazio = MONGO_VAZIO.test(resultado) && !faltasAvisadas.has('mongo-vazio');
    if (!candidatos.length && !mongoVazio) return resultado;
    const cofre = require('../cofre').padrao();
    const e = cofre.estado();
    if (e.danificado || (e.existe && !e.aberto)) return resultado;
    const noCofre = new Set(cofre.nomesSeAberto());
    const faltam = candidatos.filter((n) => !noCofre.has(n) && !faltasAvisadas.has(n));
    const semPassar = candidatos.filter((n) => noCofre.has(n) && !faltasAvisadas.has(`passar:${n}`));
    const notas = [];
    if (faltam.length) {
      for (const n of faltam) faltasAvisadas.add(n);
      notas.push(`[chaves] O comando falhou e a saída fala de ${faltam.join(', ')}, que ${faltam.length === 1 ? 'não está' : 'não estão'} no ` +
        'cofre de segredos. Peça com pedir_segredo (a pessoa digita escondido; você não vê o valor) e rode de novo com "segredos".');
    }
    if (semPassar.length) {
      for (const n of semPassar) faltasAvisadas.add(`passar:${n}`);
      notas.push(`[chaves] ${semPassar.join(', ')} ${semPassar.length === 1 ? 'está' : 'estão'} no cofre, mas o comando não ` +
        `${semPassar.length === 1 ? 'recebeu' : 'recebeu essas chaves'}: rode de novo com "segredos": [${semPassar.map((n) => `"${n}"`).join(', ')}] (a pessoa confirma).`);
    }
    if (mongoVazio && !candidatos.length) {
      faltasAvisadas.add('mongo-vazio');
      notas.push('[chaves] O MongoDB recebeu um endereço vazio (undefined): a string de conexão não chegou ao programa. Rode com ' +
        '"segredos" (o nome que o código lê) ou, se ela não estiver no cofre, peça com pedir_segredo.');
    }
    return notas.length ? `${resultado}\n${notas.join('\n')}` : resultado;
  } catch { return resultado; }
}

async function execute(name, args, allowedNames) {
  if (!semRestricao(allowedNames) && !allowedNames.includes(name)) {
    throw new Error(`Ferramenta "${name}" não está liberada para este agente.`);
  }
  args = normalizarArgs(args);
  // v0.45.1: o provedor (src/providers/argumentos.js) não conseguiu ler o JSON dos argumentos: diz isso ao modelo
  if (typeof args.__argsInvalidos === 'string') {
    return `Erro: os argumentos de ${name} vieram em JSON inválido e a ferramenta não rodou. Reenvie a chamada com um ` +
      `objeto JSON válido (aspas duplas, sem vírgula sobrando). Recebido: ${args.__argsInvalidos}`;
  }
  const errado = campoComTipoErrado(name, args);
  if (errado) {
    return `Erro: "${errado.campo}" deve ser ${TIPOS_SIMPLES[errado.tipo]}, mas veio ${errado.veio}; a ferramenta ${name} não rodou. ` +
      'Reenvie a chamada com o valor no tipo certo.';
  }
  const comNulo = CAMPOS_DE_CAMINHO.find((c) => typeof args[c] === 'string' && args[c].includes('\0'));
  if (comNulo) return `Erro: "${comNulo}" tem um caractere nulo (\\0) — isso não é um caminho válido.`;
  // v0.90.0: nem num comando (o sistema recusa e a mensagem era o código cru do Node, ERR_INVALID_ARG_VALUE)
  const comandoComNulo = ['command', 'comando'].find((c) => typeof args[c] === 'string' && args[c].includes('\0'));
  if (comandoComNulo) return `Erro: "${comandoComNulo}" tem um caractere nulo (\\0) — um comando não pode ter esse caractere.`;
  if (fileTools.declarations.some((d) => d.name === name)) return notaDeChaves(name, args, await fileTools.execute(name, args));
  if (multiEditTools.declarations.some((d) => d.name === name)) return notaDeChaves(name, args, await multiEditTools.execute(name, args));
  if (globTools.declarations.some((d) => d.name === name)) return globTools.execute(name, args);
  if (webTools.declarations.some((d) => d.name === name)) return webTools.execute(name, args);
  if (name === pesquisaTools.NOME) return pesquisaTools.execute(name, args);
  if (shellTools.declarations.some((d) => d.name === name)) return notaDeFalta(name, args, await shellTools.execute(name, args));
  if (adbTools.declarations.some((d) => d.name === name)) return adbTools.execute(name, args);
  if (browserTools.declarations.some((d) => d.name === name)) return browserTools.execute(name, args);
  if (imagemTools.declarations.some((d) => d.name === name)) return imagemTools.execute(name, args);
  if (searchTools.declarations.some((d) => d.name === name)) return searchTools.execute(name, args);
  if (checkTools.declarations.some((d) => d.name === name)) return notaDeFalta(name, args, await checkTools.execute(name, args));
  if (todoTools.declarations.some((d) => d.name === name)) return todoTools.execute(name, args);
  if (workflowTools.declarations.some((d) => d.name === name)) return workflowTools.execute(name, args, { allowedPai: allowedNames });
  if (skillLoader.declarations.some((d) => d.name === name)) return skillLoader.execute(name, args);
  if (subagent.declarations.some((d) => d.name === name)) return subagent.execute(name, args, { allowedPai: allowedNames });
  if (personalTools.NOMES.includes(name)) return personalTools.execute(name, args);
  if (segredosTools.declarations.some((d) => d.name === name)) return segredosTools.execute(name, args);
  if (printTools.declarations.some((d) => d.name === name)) return printTools.execute(name, args);
  if (name === ocasionais.NOME) return ocasionais.execute(name, args);
  if (nomeSobDemanda(name)) {
    if (!liberadaSobDemanda(name, allowedNames)) {
      throw new Error(`Ferramenta "${name}" não está ligada nesta conversa (ela só entra num aliado que a use ou com: gemini-code config ferramentas-extras ${name}).`);
    }
    return SOB_DEMANDA.find((m) => m.declarations.some((d) => d.name === name)).execute(name, args);
  }
  if (name.startsWith('mcp__')) return mcpClient.execute(name, args);
  throw new Error(`Ferramenta desconhecida: ${name}`);
}

/** Nomes de todas as ferramentas nativas (sem MCP), estejam ou não disponíveis agora. */
function nomesNativos() {
  return [
    fileTools, multiEditTools, globTools, webTools, pesquisaTools, shellTools, searchTools,
    checkTools, todoTools, workflowTools, skillLoader, subagent, adbTools, browserTools, imagemTools, segredosTools, printTools, ...SOB_DEMANDA,
  ].flatMap((m) => m.declarations.map((d) => d.name)).concat(personalTools.NOMES);
}

/** v0.46.0: nomes das ferramentas sob demanda (só com allowlist que as cite ou em ferramentasExtras). */
function nomesSobDemanda() {
  return SOB_DEMANDA.flatMap((m) => m.declarations.map((d) => d.name));
}

module.exports = {
  getAllDeclarations, execute, nomesNativos, nomesSobDemanda, normalizarArgs, ligarNaSessao, ligarPeloPedido, LIGAVEIS_NA_SESSAO, ocasionais, stopMcp: mcpClient.stopAll,
  notaDeChaves, notaDeFalta, esquecerChavesAvisadas: () => { chavesAvisadas.clear(); faltasAvisadas.clear(); },
};
