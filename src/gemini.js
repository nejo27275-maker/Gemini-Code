// src/gemini.js
// Wrapper fino sobre @google/generative-ai, para não espalhar detalhes da SDK
// pelo resto do código.
'use strict';

const { loadConfig } = require('./config');
const usage = require('./usage');
// v0.83.0: o motivo de cada recusa do Google (o mesmo núcleo da versão web e do "Testar tudo")
const GE = require('./site/publico/gemini-erros-nucleo');
const MH = require('./modeloHydrogen');
// v0.107.0: os modelos de resposta que a chave enxerga (os Gemini, os Gemma e os LearnLM) e o que cada um não aceita
const MN = require('./site/publico/modelos-nucleo');
const { comConexao } = require('./conexao');

function exigirApiKey(cfg) {
  if (!cfg.apiKey) {
    throw new Error(
      'Nenhuma API key configurada. Rode: gemini-code config set-key SUA_CHAVE\n' +
      'Pegue uma chave grátis em https://aistudio.google.com/apikey'
    );
  }
}


// Erros transitórios do servidor do Google (ex.: 503 "high demand", visto no
// Termux com gemini-3.6-flash). Não são falha da conta nem do código: tentar
// de novo depois de alguns segundos costuma resolver.
const STATUS_TRANSITORIOS = new Set([500, 502, 503, 504]);
const ESPERAS_RETRY_MS = [2000, 5000, 10000, 20000];
// Só pra testes: GEMINI_CODE_RETRY_MS="0,0" zera as esperas.
function esperasPadrao() {
  const env = process.env.GEMINI_CODE_RETRY_MS;
  if (env !== undefined && env !== '') return env.split(',').map((n) => Number(n) || 0);
  return ESPERAS_RETRY_MS;
}

// v0.30.0: espera opcional para o 429 de cota POR MINUTO. Desligada por padrão (0), porque repetir sozinho
// gasta cota sem você ver. Ligue com `esperarCotaSegundos` na config (ex.: 60) ou GEMINI_CODE_WAIT429=60:
// se o Google disser "tente em Ns" com N <= esse teto, espera N+1s (com aviso) e repete UMA vez.
// Nunca repete "limit: 0" (o modelo não tem cota nesse projeto) nem 429 sem tempo informado.
function teto429Padrao() {
  const env = process.env.GEMINI_CODE_WAIT429;
  let v = env !== undefined && env !== '' ? Number(env) : NaN;
  if (!Number.isFinite(v)) { try { v = Number(loadConfig().esperarCotaSegundos); } catch { v = 0; } }
  return Number.isFinite(v) && v > 0 ? Math.min(v, 300) : 0;
}

async function esperaDo429(res, max) {
  if (!(max > 0) || typeof res.clone !== 'function') return null;
  let data = null;
  try { data = await res.clone().json(); } catch { /* corpo ilegível: sem tempo informado */ }
  const msg = String(data?.error?.message || '');
  if (/limit:\s*0\b/i.test(msg)) return null;
  // v0.83.0: a cota do dia também não: o Google às vezes pede "tente em 33 s", mas ela só volta no dia seguinte
  if (GE.lerErro({ status: 429, corpo: data, retryAfter: res.headers?.get?.('retry-after') }).tipo === 'cota-do-dia') return null;
  const s = extrairRetryDepois(data, res.headers?.get?.('retry-after'));
  if (s == null || s > max) return null;
  return Math.ceil(s) + 1;
}

// v0.104.0: o prazo de silêncio. Uma conexão de celular pode ficar "aberta" sem mandar nada (a rede caiu no meio, o
// Wi-Fi trocou): antes o chat esperava para sempre. Agora, se o Google passa este tempo sem mandar um byte (antes da
// resposta começar ou entre dois pedaços), o pedido é cancelado e vira um erro claro, que o modo contínuo trata como
// indisponibilidade (tenta outro modelo, se nada tiver saído ainda). O pensamento longo dos modelos fortes cabe com
// folga. Muda com "prazoSilencioSegundos" na config (30 a 900) ou GEMINI_CODE_PRAZO_SILENCIO_MS (testes).
const PRAZO_SILENCIO_MS = 180000;
function prazoSilencioMs(cfg) {
  const env = Number(process.env.GEMINI_CODE_PRAZO_SILENCIO_MS);
  if (Number.isFinite(env) && env > 0) return env;
  const s = Number(cfg && cfg.prazoSilencioSegundos);
  return Number.isFinite(s) && s >= 30 ? Math.min(s, 900) * 1000 : PRAZO_SILENCIO_MS;
}
/**
 * Um sinal que cai quando o de fora cai (o "Parar" da pessoa) ou quando passa `ms` sem `tocar()`. `estourou()` diz se
 * foi o prazo (e não a pessoa); `fim()` desliga o relógio.
 */
function vigiaDeSilencio(externo, ms) {
  const ctrl = new AbortController();
  let estouro = false;
  let timer = null;
  const armar = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { estouro = true; ctrl.abort(); }, ms);
    if (timer.unref) timer.unref();
  };
  const seguir = () => ctrl.abort();
  if (externo) {
    if (externo.aborted) ctrl.abort();
    else externo.addEventListener('abort', seguir, { once: true });
  }
  armar();
  return {
    signal: ctrl.signal,
    tocar: armar,
    estourou: () => estouro,
    fim: () => { clearTimeout(timer); if (externo) externo.removeEventListener('abort', seguir); },
  };
}
function erroDeSilencio(ms, model) {
  const e = new Error(`[gemini] o Google ficou ${Math.round(ms / 1000)} s sem mandar nada (${model}). A conexão pode ter caído no meio: confira a internet e mande de novo.`);
  e.transitorio = true;
  e.silencio = true;
  e.motivoGoogle = 'ocupado';
  return e;
}

/** v0.104.0: "fetch failed" não diz nada a ninguém: sem internet (ou o Google fora de alcance), em português. */
function erroSemConexao(err) {
  const causa = err && err.cause && err.cause.code ? `${err.message}: ${err.cause.code}` : (err && err.message) || 'falha de rede';
  const e = new Error(`[gemini] sem conexão com o Google (${causa}). Confira a internet (Wi-Fi ou dados móveis) e mande de novo.`, { cause: err });
  e.rede = true;
  return e;
}

async function fetchComRetry(url, init, opts = {}) {
  const esperas = opts.esperas || esperasPadrao();
  const aviso = opts.aviso || ((m) => console.error(m));
  const dormir = opts.dormir || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const max429 = opts.esperar429Max !== undefined ? opts.esperar429Max : teto429Padrao();
  let usou429 = false;
  for (let i = 0; ; i++) {
    let motivo;
    try {
      const res = await fetch(url, comConexao(init)); // v0.107.0: a conexão fica aberta entre um pedido e outro
      if (res.status === 429 && !usou429) {
        const seg = await esperaDo429(res, max429);
        if (seg != null) {
          usou429 = true;
          try { await res.body?.cancel?.(); } catch { /* ignora */ }
          aviso(`[gemini] cota por minuto atingida. Esperando ${seg}s e repetindo uma vez (esperarCotaSegundos=${max429})...`);
          await dormir(seg * 1000);
          i--; // não gasta tentativa do retry de servidor
          continue;
        }
      }
      if (!STATUS_TRANSITORIOS.has(res.status) || i >= esperas.length) return res;
      motivo = `HTTP ${res.status}`;
      try { await res.body?.cancel?.(); } catch { /* ignora */ }
    } catch (err) {
      // v0.48.1: parado pelo usuário (signal) não é falha de rede: nada de tentar de novo
      if (init && init.signal && init.signal.aborted) throw err;
      // erro de rede (sem internet, DNS...): só 1 nova tentativa, pra não
      // deixar o usuário esperando à toa quando está offline de verdade.
      if (opts.semRepetirFalhaDeRede || i >= Math.min(1, esperas.length)) throw erroSemConexao(err);
      motivo = `falha de rede: ${err.message}`;
    }
    aviso(`[gemini] servidor indisponível (${motivo}). Tentando de novo em ${esperas[i] / 1000}s (${i + 1}/${esperas.length})...`);
    await dormir(esperas[i]);
    if (init && init.signal && init.signal.aborted) throw Object.assign(new Error('[gemini] parado pelo usuário.'), { name: 'AbortError' });
  }
}

/**
 * Monta o Error de uma resposta HTTP de erro da API. Antes, toda falha saía
 * com o texto fixo "[NNN Bad Request]" (mesmo em 429/403/404), e o 429 vinha
 * com a mensagem crua do Google ("You exceeded your current quota, please
 * check your plan and billing details") — que parece "sem crédito" mesmo
 * quando a conta TEM crédito. Na prática o 429 quase sempre é cota do
 * PROJETO da chave para aquele MODELO (ex.: "limit: 0" = o modelo não tem
 * tier gratuito nesse projeto), não saldo. Aqui explicamos isso e mantemos a
 * mensagem original da API no fim, pra não esconder nada.
 */
function duracaoEmSegundos(valor) {
  if (typeof valor === 'number' && Number.isFinite(valor) && valor >= 0) return valor;
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  // Respostas da API Google costumam usar a duração protobuf, por exemplo "52.38s".
  const protobuf = texto.match(/^(\d+(?:\.\d+)?)s$/i);
  if (protobuf) return Number(protobuf[1]);
  // O cabeçalho HTTP Retry-After também pode ser um número de segundos.
  if (/^\d+(?:\.\d+)?$/.test(texto)) return Number(texto);
  const data = Date.parse(texto);
  if (Number.isFinite(data)) return Math.max(0, (data - Date.now()) / 1000);
  return null;
}

function extrairRetryDepois(data, retryAfter) {
  const detalhes = data?.error?.details;
  if (Array.isArray(detalhes)) {
    for (const detalhe of detalhes) {
      const tipo = String(detalhe?.['@type'] || '');
      if (tipo.endsWith('.RetryInfo') || detalhe?.retryDelay != null) {
        const segundos = duracaoEmSegundos(detalhe.retryDelay);
        if (segundos != null) return segundos;
      }
    }
  }
  const doCabecalho = duracaoEmSegundos(retryAfter);
  if (doCabecalho != null) return doCabecalho;
  const msg = String(data?.error?.message || '');
  const naMensagem = msg.match(/(?:please\s+)?retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)\b/i);
  return naMensagem ? Number(naMensagem[1]) : null;
}

// v0.83.0: onde trocar a chave e o modelo (o terminal e o site); o que houve e o que fazer vêm do núcleo comum
const DICA_CHAVE = 'Troque a chave na página Chaves do site ou com: gemini-code config set-key';
const DICA_MODELO = 'Para trocar o modelo: /model NOME no chat do terminal, ou gemini-code config set-model NOME';

function erroDaApi({ status, data, statusText, model, contexto, retryAfter }) {
  const lido = GE.lerErro({ status, corpo: data, retryAfter });
  // v0.83.0: a frase do Google sem chave, token nem IP (uma conta suspensa vem com "api_key:AIza..." nela, e a
  // restrição de IP cita o endereço da pessoa): ela vai para a tela, para a página e para os logs
  const msgOriginal = GE.semChaves(data?.error?.message || (data && Object.keys(data).length ? JSON.stringify(data) : '') || statusText || '');
  const statusApi = data?.error?.status || '';
  const cabecalho = `[Gemini] ${contexto} (HTTP ${status}${statusApi ? ' ' + statusApi : ''}, modelo ${model})`;
  // o motivo para quem chama (o site mostra `paraPessoa`, curto, e pede a chave de novo com `trocarChave`)
  const marcar = (e) => {
    e.status = status;
    e.motivoGoogle = lido.tipo;
    e.mensagemDoGoogle = msgOriginal; // a frase dele, limpa: diz qual parte do pedido o modelo não aceita
    e.trocarChave = lido.trocarChave;
    e.paraPessoa = MH.ehModeloHydrogen(model) && (status === 429 || statusApi === 'RESOURCE_EXHAUSTED')
      ? 'A cota do Gemini 4 Hydrogen para esta chave acabou. O gemini-code tenta outro modelo disponível; não ativa faturamento nem pede cartão.'
      : GE.textoParaPessoa(lido, { chave: `${DICA_CHAVE}.`, modelo: `${DICA_MODELO}.` });
    return e;
  };

  if (status === 429 || statusApi === 'RESOURCE_EXHAUSTED') {
    const limiteZero = msgOriginal.match(/limit:\s*0\b/i);
    const limiteMatch = msgOriginal.match(/limit:\s*(\d+)\b/i);
    const metricMatch = msgOriginal.match(/(?:metric|quotaMetric):\s*([^\s,]+)/i);
    const modeloMatch = msgOriginal.match(/model:\s*([^\s,]+)/i);
    const retrySeconds = extrairRetryDepois(data, retryAfter);
    const waitSeconds = retrySeconds == null ? null : Math.ceil(retrySeconds);
    let orientacao;
    const doDia = lido.tipo === 'cota-do-dia';

    if (doDia) {
      // v0.83.0: a cota do dia (o plano grátis dá poucos pedidos por dia a cada modelo): o "tente em N s" do Google não
      // vale para ela
      orientacao =
        `A cota do dia do modelo ${model} acabou. ${lido.oQueFazer}\n` +
        `Não adianta repetir agora: mesmo quando o Google pede "tente em alguns segundos", a cota do dia só volta no horário acima. ${DICA_MODELO}\n`;
    } else if (limiteZero && /imagem/i.test(contexto)) {
      // v0.52.0: no caso da imagem, o comando certo é outro (o modelo de imagem é separado do modelo do chat)
      orientacao =
        `O Google informou limit: 0: o modelo de imagem ${model} não tem cota liberada para a sua chave (hoje o Google só libera a geração de imagem no plano pago, com o faturamento ativo no projeto da chave).\n` +
        `Não adianta repetir. Ative o faturamento no Google AI Studio ou troque o modelo de imagem: gemini-code config set-image-model NOME_DO_MODELO (ou auto, o melhor que a chave tiver)\n`;
    } else if (limiteZero) {
      orientacao =
        `O Google informou limit: 0 para esta cota; esse modelo/operação não tem requisições liberadas nessa métrica para o projeto atual.\n` +
        `Não adianta repetir imediatamente. Para continuar usando somente a API Gemini, consulte os modelos e as cotas da sua chave; se escolher outro modelo Gemini, configure-o com: gemini-code config set-model NOME_DO_MODELO\n`;
    } else if (waitSeconds != null) {
      orientacao =
        `O Google pediu para aguardar aproximadamente ${waitSeconds} segundo(s) antes de tentar novamente. Aguarde esse tempo e envie a mensagem novamente.\n` +
        `A Gemini Code NÃO repetiu a chamada automaticamente, para evitar consumir mais cota ou gerar tentativas em sequência. Se voltar a falhar, a cota pode ser por minuto, por dia ou específica do projeto/modelo.\n`;
    } else {
      orientacao =
        `A cota de requisições foi excedida. A resposta não informou um tempo seguro para tentar novamente; não repita em sequência. Confira uso e limites do projeto/chave no Google AI Studio.\n`;
    }

    const detalhesQuota = [
      metricMatch ? `Métrica: ${metricMatch[1]}` : '',
      limiteMatch ? `limite informado: ${limiteMatch[1]}` : '',
      modeloMatch ? `modelo informado pela API: ${modeloMatch[1]}` : '',
    ].filter(Boolean).join('; ');
    const e = new Error(
      `${cabecalho}: limite de uso da API Gemini atingido.\n` +
      orientacao +
      (detalhesQuota ? `Detalhes da cota: ${detalhesQuota}.\n` : '') +
      `Consulte https://ai.google.dev/gemini-api/docs/rate-limits e https://aistudio.google.com/ para verificar os limites do projeto.\n` +
      `Mensagem original: ${msgOriginal}`
    );
    e.quotaExceeded = true;
    // v0.84.0 (do main, a correção do Termux de 19/11): o reserva só entra quando a API diz QUAL modelo esgotou (pela
    // frase ou pelos detalhes da cota); uma cota global sem modelo não troca de modelo sozinha
    const modeloDaCota = (modeloMatch && modeloMatch[1]) || lido.detalhes.modelo;
    if (modeloDaCota) e.quotaModel = String(modeloDaCota).replace(/[.,;]+$/, '').replace(/^models\//, '');
    if (waitSeconds != null && !doDia) e.retryAfterSeconds = waitSeconds;
    if (doDia) e.cotaDoDia = true;
    if (metricMatch) e.quotaMetric = metricMatch[1];
    return marcar(e);
  }
  if (STATUS_TRANSITORIOS.has(status)) {
    const err = new Error(
      `${cabecalho}: servidor do Google indisponível ou sobrecarregado — é temporário e NÃO é problema da sua conta.\n` +
      `Já tentei ${esperasPadrao().length} vezes com espera. Aguarde um minuto e mande de novo (ou troque de modelo com /model NOME).\n` +
      `Mensagem original: ${msgOriginal}`
    );
    err.transitorio = true; // usado pelo fallbackModel (chatWithTools)
    return marcar(err);
  }
  // v0.83.0: o motivo de verdade de cada recusa (antes, todo 401/403 era "chave recusada ou sem permissão"): a chave
  // inválida ou vencida, restrita a outras APIs, a sites, a IPs ou a apps, a API desligada no projeto
  if (lido.trocarChave) {
    return marcar(new Error(`${cabecalho}: chave recusada — ${lido.titulo}. ${lido.oQueFazer} ${DICA_CHAVE}.\nMensagem original: ${msgOriginal}`));
  }
  if (lido.tipo === 'modelo-sumiu') {
    return marcar(new Error(`${cabecalho}: modelo não encontrado ou não disponível pra contas novas (o Google desativa modelos antigos). Troque: gemini-code config set-model gemini-3.6-flash\nMensagem original: ${msgOriginal}`));
  }
  if (lido.tipo !== 'outro') {
    // a conta suspensa, o faturamento, a região, o plano grátis fora do país, a conversa grande demais
    return marcar(new Error(`${cabecalho}: ${lido.titulo}. ${lido.oQueFazer}\nMensagem original: ${msgOriginal}`));
  }
  return marcar(new Error(`${cabecalho}: ${msgOriginal}`));
}

/**
 * Resposta 200 mas sem nenhum "part" (bloqueio de segurança, MAX_TOKENS, etc.).
 * Antes isso virava silêncio: o chat imprimia "gemini-code>" e mais nada, sem
 * erro. Agora vira um erro que diz o motivo, se a API informou.
 */
function erroRespostaVazia({ bloqueio, finishReason, model }) {
  const motivo = bloqueio
    ? `bloqueada pelo filtro (blockReason: ${bloqueio})`
    : finishReason
      ? `sem conteúdo (finishReason: ${finishReason})`
      : 'vazia (a API não mandou nenhum conteúdo)';
  return new Error(
    `[Gemini] O modelo ${model} devolveu resposta ${motivo}. ` +
    'Tente de novo ou troque de modelo: gemini-code config set-model NOME'
  );
}

/**
 * Chama o modelo com histórico de mensagens + definição de ferramentas
 * (function calling), no formato usado pelo agente (agent.js).
 *
 * Bug (set/2026): mesmo chamando model.generateContent({contents}) direto
 * (pulando o startChat/sendMessage), o erro "Role 'function' is not
 * supported" continuou idêntico. Ou seja, a própria biblioteca
 * @google/generative-ai (arquivada pelo Google, sem mais atualizações)
 * reescreve o role de qualquer parte com functionResponse para "function"
 * em algum nível mais baixo, não importa por qual função da SDK a gente
 * entre. Não tem como desligar isso client-side.
 *
 * Solução: parar de usar a SDK pra essa chamada e falar direto com a API
 * REST do Google via fetch, montando o JSON à mão. Assim a gente controla
 * 100% do corpo da requisição e o role "user" (que a própria mensagem de
 * erro lista como válido) realmente vai pro Google do jeito que definimos
 * em agent.js, sem nenhuma camada no meio reescrevendo nada.
 */
// Monta o objeto de resposta compatível com o que agent.js já espera
// (response.text(), response.functionCalls() e response.rawParts()) a
// partir de uma lista de "parts" já acumulada (streaming ou não).
// v0.107.0: a parte do pensamento (thought: true), que alguns modelos da chave mandam junto (os Gemma), nunca é resposta.
const ehTextoDaResposta = (p) => Boolean(p) && typeof p.text === 'string' && p.thought !== true;
function respostaDePartes(parts) {
  return {
    text: () =>
      parts
        .filter(ehTextoDaResposta)
        .map((p) => p.text)
        .join(''),
    functionCalls: () => {
      // Preserva o "id" que o Gemini 3.5+ manda em cada functionCall — a
      // documentação atual do Google exige devolver esse mesmo id na
      // functionResponse; sem ele, o turno seguinte é rejeitado (às vezes
      // com uma mensagem de erro enganosa sobre "role" em vez de citar o
      // id faltando).
      const calls = parts
        .filter((p) => p.functionCall)
        .map((p) => ({
          name: p.functionCall.name,
          args: p.functionCall.args || {},
          id: p.functionCall.id,
        }));
      return calls.length ? calls : undefined;
    },
    // Parts crus exatamente como o Google devolveu (preserva id,
    // thoughtSignature e qualquer outro campo que a gente não conheça —
    // reconstruir esse objeto à mão jogava esses campos fora e quebrava o
    // turno seguinte).
    rawParts: () => parts,
  };
}

// v0.100.0: as partes das outras IAs (o raciocínio do Claude com a assinatura, o do DeepSeek) só servem para elas: o
// Gemini recusaria (400) uma parte com um campo que não conhece. Quem troca de IA no meio da conversa segue sem elas.
// v0.107.0: nem o pensamento escrito de uma resposta anterior (sem a assinatura, ele só gastaria tokens).
function soDoGemini(history) {
  if (!Array.isArray(history)) return history;
  const ias = require('./ias');
  const deOutra = (p) => p !== null && typeof p === 'object'
    && ((p.thought === true && !p.thoughtSignature && !p.functionCall) || Object.keys(p).some((k) => ias.existe(k)));
  let mudou = false;
  const saida = history.map((turno) => {
    if (!turno || !Array.isArray(turno.parts) || !turno.parts.some(deOutra)) return turno;
    mudou = true;
    const parts = turno.parts.filter((p) => !deOutra(p));
    return { ...turno, parts: parts.length ? parts : [{ text: '' }] };
  });
  return mudou ? saida : history;
}

function montarBody({ history, tools, systemInstruction, pensamento = null, seguranca = null, respostaJson = null }) {
  const geracao = {
    // v0.59.0: o pensamento por modo (src/economia.js); sem ele, o modelo decide (esforço máximo)
    ...(pensamento ? { thinkingConfig: pensamento } : {}),
    // v0.89.0: a resposta em JSON neste esquema (o Conselho: src/conselho.js); quem chama confere o que voltar
    ...(respostaJson && typeof respostaJson === 'object' && !Array.isArray(respostaJson) ? { responseMimeType: 'application/json', responseSchema: respostaJson } : {}),
  };
  return {
    contents: soDoGemini(history),
    // v0.73.0: os filtros de segurança (src/seguranca.js); desde o 2.5 o padrão do Google é "Off"
    ...(Array.isArray(seguranca) && seguranca.length ? { safetySettings: seguranca } : {}),
    ...(Object.keys(geracao).length ? { generationConfig: geracao } : {}),
    // v0.45.1: esquema JSON completo (MCP) traduzido para o subconjunto que a API aceita — src/schemaGemini.js
    ...(tools && tools.length ? { tools: [{ functionDeclarations: require('./schemaGemini').declaracoesParaGemini(tools) }] } : {}),
    ...(systemInstruction
      ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
      : {}),
  };
}

/**
 * Chama o modelo com histórico de mensagens + definição de ferramentas
 * (function calling), no formato usado pelo agente (agent.js).
 *
 * Item 4 da revisão (set/2026): antes só existia a chamada não-streaming —
 * com respostas de 10-30s (comuns no Gemini 3.1 Pro), o usuário ficava
 * olhando o cursor parado o tempo todo. Agora, se um callback `onText` for
 * passado, usamos o endpoint `:streamGenerateContent?alt=sse` e chamamos
 * `onText(pedaço)` conforme o texto vai chegando, mantendo o parse de
 * functionCall (que só vem completo, nunca em pedaços) para o final do
 * stream. Sem `onText`, o comportamento é idêntico ao de antes (uma
 * requisição, uma resposta completa) — usado por chamadas não-interativas
 * (workflows, cowork server, voice listen) onde não há pra quem imprimir.
 */
// v0.84.0: o modo contínuo (config modoContinuo, ligado por padrão; gemini-code config set-continuo on|off). Quando o
// Gemini recusa por um motivo que outro modelo resolve (a cota do dia, a do minuto, o "limit: 0", sem capacidade, o
// modelo que sumiu: gemini-erros-nucleo.js trocaDeModelo), o mesmo pedido vai para outro modelo da chave, com um aviso,
// e o que falhou fica de lado até a cota dele voltar (pausaDoModelo), para não ser tentado de novo a cada passo.
// A chave, a conta, o faturamento e a região não mudam com outro modelo: esses erros sobem como antes.
const pausados = new Map(); // modelo -> até quando (ms) não vale tentar de novo, neste processo
let listaDaChave = null; // { em, nomes, consultaOk, validaMs } — catálogo cacheado da chave
const pensamentoHydrogen = new Map(); // modelo -> nível de raciocínio que a API já aceitou
let hydrogenAusenteAvisado = false;
const MAX_TROCAS = 1;
const HORA_MS = 60 * 60 * 1000;

const semPrefixo = (m) => String(m || '').replace(/^models\//, '');
function pausado(modelo, agora = Date.now()) {
  const ate = pausados.get(semPrefixo(modelo));
  if (!ate) return false;
  if (ate > agora) return true;
  pausados.delete(semPrefixo(modelo));
  return false;
}

async function modelosDaChave({ listar = listarModelos } = {}) {
  if (listaDaChave && Date.now() - listaDaChave.em < listaDaChave.validaMs) return listaDaChave.nomes;
  let nomes = [];
  let consultaOk = false;
  try {
    const modelos = await listar();
    nomes = Array.isArray(modelos) ? modelos.map((m) => (typeof m === 'string' ? m : m && m.name)).filter((n) => typeof n === 'string') : [];
    consultaOk = true;
  } catch { /* sem lista: não concluir que a chave não tem Hydrogen */ }
  // uma consulta que falhou é lida de novo em 5 minutos; uma lista válida, em uma hora
  listaDaChave = { em: Date.now(), nomes, consultaOk, validaMs: consultaOk && nomes.length ? HORA_MS : 5 * 60 * 1000 };
  return nomes;
}

async function resolverModeloHydrogen(deps = {}) {
  const nomes = await modelosDaChave(deps);
  return { modelo: MH.encontrarModeloHydrogen(nomes), consultaOk: Boolean(listaDaChave && listaDaChave.consultaOk) };
}

/** O erro depois das trocas: diz os modelos que o modo contínuo já tentou (para ninguém tentar de novo à toa). */
function comTentados(err, tentados) {
  if (tentados.length < 2) return err;
  err.modelosTentados = [...tentados];
  const nota = `Modo contínuo: tentei ${tentados.map((m) => GE.limpar(m, 60)).join(', ')}; nenhum respondeu agora.`;
  try { err.message = `${err.message}\n${nota}`; } catch { /* mensagem só de leitura */ }
  if (typeof err.paraPessoa === 'string') err.paraPessoa = `${err.paraPessoa} ${nota}`;
  return err;
}

/** O próximo modelo para tentar: o reserva da config primeiro (a escolha da pessoa), depois a ordem do núcleo. */
async function proximoModelo(cfg, atual, tentados, deps = {}, avisar = () => {}) {
  const pular = [...tentados, ...[...pausados.keys()].filter((m) => pausado(m))];
  const reserva = semPrefixo(cfg.fallbackModel);
  if (reserva && reserva !== semPrefixo(atual) && !pular.includes(reserva)) return reserva;
  const lista = await modelosDaChave(deps);
  if (MH.ehModeloHydrogen(atual) && listaDaChave?.consultaOk
    && !MH.encontrarModeloHydrogen(lista) && !hydrogenAusenteAvisado) {
    hydrogenAusenteAvisado = true;
    avisar('sua chave ainda não enxerga o Gemini 4 Hydrogen. Continuando com o próximo modelo que ela lista.');
  }
  return GE.modelosDeReserva(lista, atual, { pular })[0] || null;
}

async function chatWithTools(args) {
  const cfg = loadConfig();
  if (!cfg.apiKey) exigirApiKey(cfg);
  const pedido = semPrefixo(args.modelName || cfg.model);
  const continuo = cfg.modoContinuo !== false;
  // Só troca antes de imprimir texto (senão a resposta parcial sairia duplicada) e nunca depois do "Parar".
  let emitiu = false;
  const onText = args.onText ? (t) => { emitiu = true; args.onText(t); } : undefined;
  const avisar = typeof args.onAviso === 'function' ? args.onAviso : (t) => console.error(`[gemini] ${t}`);
  const parado = () => Boolean(args.signal && args.signal.aborted);
  const tentados = [];
  let avisoHydrogenEnviado = false;
  let cotaSemModelo = false; // uma cota que o Google não diz de qual modelo é pode ser a do projeto inteiro
  let semMidia = []; // v0.107.0: a foto ou o som que nenhum modelo da chave recebeu
  let modelo = pedido;
  const avisarHydrogenEmUso = () => {
    // Adia o aviso genérico para não esconder a recusa específica de pensamento (por exemplo, XHIGH).
    if (avisoHydrogenEnviado || pensamentoHydrogen.get(modelo) === null
      || !MH.ehModeloHydrogen(pedido) || !MH.ehModeloHydrogen(modelo)
      || (Number(args.passo) || 0) !== 0) return;
    avisar('Gemini 4 Hydrogen em uso. A cota disponível depende da sua chave; não há garantia de uso grátis ilimitado.');
    avisoHydrogenEnviado = true;
  };
  // o modelo pedido está de lado (a cota do dia dele acabou há pouco, neste processo): começa direto por outro
  if (continuo && pausado(modelo)) {
    const proximo = await proximoModelo(cfg, modelo, [modelo], args.deps, avisar);
    if (proximo) { tentados.push(modelo); modelo = proximo; }
  }

  for (let trocas = 0; ; trocas++) {
    try {
      const r = await chatUmModelo({ ...args, modelName: modelo, onText, tirar: semMidia }, cfg);
      if (r && typeof r === 'object' && modelo !== pedido) r.modeloUsado = modelo;
      avisarHydrogenEmUso();
      return r;
    } catch (err) {
      avisarHydrogenEmUso();
      if (parado() || emitiu || !err) throw err;
      // v0.107.0: o modelo escolhido não vê a foto (ou não ouve o som): quem responde esta mensagem é um Gemini da mesma
      // chave, e a pessoa fica sabendo; sem outro (ou com o modo contínuo desligado), a mensagem vai sem a foto
      if (err.naoRecebe) {
        if (semMidia.includes(err.naoRecebe)) throw err;
        const outro = continuo && trocas < MAX_TROCAS ? GE.modelosDeReserva(await modelosDaChave(args.deps), modelo, { pular: [modelo, ...[...pausados.keys()].filter((m) => pausado(m))] })[0] : null;
        if (parado()) throw err;
        if (outro) {
          avisar(`${err.message} Quem respondeu esta mensagem foi o ${MN.nomeLegivel(outro)}.`);
          modelo = outro;
        } else {
          avisar(`${err.message} ${err.naoRecebe === 'imagens' ? 'A foto não foi para ele' : 'O som não foi para ele'}: escolha outro modelo para isso.`);
          semMidia = [...semMidia, err.naoRecebe];
        }
        continue;
      }
      const tipo = err.motivoGoogle;
      // a cota sem modelo identificado (a correção do Termux de 19/11: ela pode ser a do projeto) troca uma vez só;
      // se o outro modelo também bater na cota, para ali, sem gastar mais pedidos
      const semModelo = Boolean(err.quotaExceeded && !err.quotaModel && tipo !== 'sem-cota');
      if (continuo && GE.trocaDeModelo(tipo) && trocas < MAX_TROCAS && !(semModelo && cotaSemModelo)) {
        if (semModelo) cotaSemModelo = true;
        pausados.set(modelo, GE.pausaDoModelo(tipo, { esperaMs: (Number(err.retryAfterSeconds) || 0) * 1000 }));
        tentados.push(modelo);
        const proximo = await proximoModelo(cfg, modelo, tentados, args.deps, avisar);
        if (proximo && !parado()) {
          if (MH.ehModeloHydrogen(proximo)) {
            avisar(`Modelo trocado para Gemini 4 Hydrogen (${proximo}) após ${modelo} ficar indisponível.`);
          } else if (MH.ehModeloHydrogen(modelo)) {
            avisar(`Gemini 4 Hydrogen ficou indisponível; continuando com ${proximo}.`);
          } else {
            avisar(GE.avisoDaTroca({ de: modelo, para: proximo, tipo }));
          }
          modelo = proximo;
          continue;
        }
        throw comTentados(err, tentados);
      }
      // um erro que outro modelo não resolve, o limite de trocas ou a segunda cota sem modelo: para aqui
      if (continuo) throw comTentados(err, [...tentados, modelo]);
      // Modo contínuo desligado: o modelo reserva da config, uma vez, quando o principal falha por indisponibilidade
      // transitória ou por cota explicitamente específica daquele modelo — nunca repete a chamada esgotada nem muda
      // por cota global.
      const reserva = semPrefixo(cfg.fallbackModel);
      const quotaDoModelo = Boolean(err.quotaExceeded && err.quotaModel && semPrefixo(err.quotaModel) === modelo);
      if ((err.transitorio || quotaDoModelo) && reserva && reserva !== modelo) {
        avisar(`${modelo} continua indisponível; tentando o modelo reserva ${reserva}.`);
        return chatUmModelo({ ...args, modelName: reserva, onText }, cfg);
      }
      throw err;
    }
  }
}

/** A pessoa escolheu quem responde: os modelos que o modo contínuo deixou de lado (sem cota) voltam a ser tentados. */
function esquecerPausados() { pausados.clear(); }
/** Para os testes: esquece pausas, lista da chave, aviso de ausência e nível Hydrogen negociado. */
function _esquecerTrocas() { pausados.clear(); listaDaChave = null; hydrogenAusenteAvisado = false; pensamentoHydrogen.clear(); recusas.clear(); listaDeResposta = null; }

function recusouPensamentoHydrogen(err) {
  return Boolean(err && Number(err.status) === 400 && /thinking/i.test(String(err.message || '')));
}

async function chatHydrogenComPensamento(args, cfg, model) {
  // Hydrogen tenta XHIGH (o máximo), HIGH e MEDIUM; se todos forem recusados, omite thinkingConfig.
  const niveis = ['XHIGH', 'HIGH', 'MEDIUM', null];
  const guardado = pensamentoHydrogen.get(model);
  const inicio = guardado === undefined ? 0 : guardado === null ? niveis.length - 1 : Math.max(0, niveis.indexOf(guardado));
  const avisar = typeof args.onAviso === 'function' ? args.onAviso : (t) => console.error(`[gemini] ${t}`);
  for (let i = inicio; i < niveis.length; i++) {
    const nivel = niveis[i];
    const pensamento = nivel ? { thinkingLevel: nivel } : null;
    try {
      const resposta = await chatUmModeloCom({ ...args, pensamento }, cfg);
      pensamentoHydrogen.set(model, nivel);
      return resposta;
    } catch (err) {
      if (args.signal && args.signal.aborted) throw err;
      if (nivel && recusouPensamentoHydrogen(err)) {
        const proximo = niveis[i + 1];
        if (proximo) {
          const texto = nivel === 'XHIGH' ? 'máximo (XHIGH)' : nivel === 'HIGH' ? 'alto' : nivel === 'MEDIUM' ? 'médio' : 'baixo';
          const seguinte = proximo === 'HIGH' ? 'alto' : proximo === 'MEDIUM' ? 'médio' : 'baixo';
          avisar(`O Gemini 4 Hydrogen não aceitou raciocínio ${texto}; tentando ${seguinte}.`);
        } else {
          avisar('O Gemini 4 Hydrogen não aceitou os níveis de raciocínio; tentando sem configuração extra.');
        }
        pensamentoHydrogen.set(model, proximo);
        continue;
      }
      if (args.respostaJson && recusouJson(err)) {
        return chatUmModeloCom({ ...args, pensamento, respostaJson: null }, cfg);
      }
      throw err;
    }
  }
  pensamentoHydrogen.set(model, null);
  // O laço só termina depois da tentativa sem thinkingConfig; esta linha protege contra alterações futuras.
  return chatUmModeloCom({ ...args, pensamento: null }, cfg);
}

async function chatUmModelo(args, cfg) {
  const economia = require('./economia');
  const model = args.modelName || cfg.model;
  // O Hydrogen tenta o nível mais alto aceito quando o usuário deixa o pensamento automático ou pede alto.
  const modo = economia.MODOS_PENSAMENTO.includes(args.modoPensamento) ? args.modoPensamento : (cfg.pensamento || 'auto');
  // o "auto" na medida do pedido (src/economia.js): uma conversa curta e simples começa a responder bem mais cedo. Quem tem
  // o texto da pessoa sem as notas e os contextos já diz o que ele precisa (args.nivel); sem isso, vale a última fala dela
  const passo = Number(args.passo) || 0;
  const adaptativo = cfg.pensamentoAdaptativo !== false;
  const nivel = modo !== 'auto' || !adaptativo || passo > 0 ? '' : args.nivel || economia.nivelDoPedido(require('./provider').ultimoTextoDoUsuario(args.history));
  if (MH.ehModeloHydrogen(model) && (modo === 'auto' || modo === 'alto')) {
    if (nivel === 'simples' && pensamentoHydrogen.get(model) !== null) {
      try {
        return await chatUmModeloCom({ ...args, pensamento: { thinkingLevel: 'LOW' } }, cfg);
      } catch (err) {
        // o Hydrogen não aceitou o nível baixo: segue a escada de sempre (sem anotar nada)
        if ((args.signal && args.signal.aborted) || !recusouPensamentoHydrogen(err)) throw err;
      }
    }
    return chatHydrogenComPensamento(args, cfg, model);
  }
  const pensamento = economia.configDoPensamento({ modelo: model, passo, modo, nivel, adaptativo });
  try {
    return await chatUmModeloCom({ ...args, pensamento }, cfg);
  } catch (err) {
    // a API não aceitou o pensamento para este modelo: vai de novo sem ele (e não manda mais nesta execução)
    if (pensamento && !(args.signal && args.signal.aborted) && economia.recusouPensamento(err, model)) return chatUmModeloCom({ ...args, pensamento: null }, cfg);
    // v0.89.0: o modelo não aceita a resposta em JSON (o modo JSON não existe nele): vai de novo sem o esquema; o pedido
    // já diz o formato por escrito, e quem chama confere o JSON que voltar
    if (args.respostaJson && !(args.signal && args.signal.aborted) && recusouJson(err)) return chatUmModeloCom({ ...args, pensamento, respostaJson: null }, cfg);
    throw err;
  }
}

/** v0.89.0: o Google recusou o pedido por causa da resposta em JSON (o modelo não tem o modo JSON, ou o esquema). */
function recusouJson(err) {
  return Boolean(err && Number(err.status) === 400 && /json|schema|mime/i.test(String(err.message || '')));
}

// v0.107.0: a lista da chave traz modelos que não aceitam tudo (um Gemma pequeno não tem a instrução do sistema, as
// ferramentas ou a visão). O Google responde 400 e diz qual parte recusou: o mesmo pedido vai de novo sem ela, e o modelo
// fica anotado (o próximo pedido já vai certo). modelo -> Set de 'sistema', 'ferramentas', 'imagens', 'audios'.
const recusas = new Map();
const recusou = (model, o) => Boolean(recusas.get(model) && recusas.get(model).has(o));
function anotarRecusa(model, o) {
  if (!recusas.has(model)) recusas.set(model, new Set());
  recusas.get(model).add(o);
}
const DA_MIDIA = new Set(['imagens', 'audios']); // sem ela a resposta não serve: quem chama tenta outro modelo antes
function erroNaoRecebe(model, o, causa) {
  return Object.assign(new Error(MN.avisoDoConserto(o, model), { cause: causa }), { naoRecebe: o, status: 400 });
}

/** `tirar`: as mídias que vão como um aviso no lugar delas (não há outro modelo que as receba). */
async function chatUmModeloCom({ modelName, systemInstruction, history, tools, onText, onAviso, signal, pensamento, respostaJson = null, tirar = [] }, cfg) {
  if (!cfg.apiKey) {
    throw new Error(
      'Nenhuma API key configurada. Rode: gemini-code config set-key SUA_CHAVE\n' +
      'Pegue uma chave grátis em https://aistudio.google.com/apikey'
    );
  }

  const model = modelName || cfg.model;
  const seg = require('./seguranca');
  let body = montarBody({ history, tools, systemInstruction, pensamento, respostaJson, seguranca: seg.configDeSeguranca(seg.nivelDaConfig(cfg)) });
  for (const o of tirar) body = MN.consertar(body, o);
  for (const o of recusas.get(model) || []) {
    const novo = MN.consertar(body, o);
    if (DA_MIDIA.has(o) && JSON.stringify(novo.contents) !== JSON.stringify(body.contents)) throw erroNaoRecebe(model, o);
    body = novo;
  }
  for (;;) {
    try {
      return await enviarAoGemini({ model, body, onText, signal }, cfg);
    } catch (err) {
      const o = signal && signal.aborted ? '' : MN.consertoDoPedido({ status: err && err.status, mensagem: err && err.mensagemDoGoogle }, body);
      if (!o || recusou(model, o)) throw err;
      anotarRecusa(model, o);
      if (DA_MIDIA.has(o)) throw erroNaoRecebe(model, o, err);
      body = MN.consertar(body, o);
      const aviso = MN.avisoDoConserto(o, model);
      if (aviso) { if (typeof onAviso === 'function') onAviso(aviso); else console.error(`[gemini] ${aviso}`); }
    }
  }
}

async function enviarAoGemini({ model, body, onText, signal }, cfg) {
  const prazoMs = prazoSilencioMs(cfg);
  if (onText && cfg.enableStreaming !== false) {
    return chatWithToolsStream({ model, body, apiKey: cfg.apiKey, onText, signal, prazoMs });
  }

  // sem streaming a resposta só chega inteira: o prazo vale para o pedido todo (o dobro do de silêncio)
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const vigia = vigiaDeSilencio(signal, prazoMs * 2);
  let res;
  let data;
  try {
    res = await fetchComRetry(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cfg.apiKey,
      },
      body: JSON.stringify(body),
      signal: vigia.signal,
    });
    data = await res.json().catch((e) => { if (vigia.estourou()) throw e; return {}; });
  } catch (err) {
    if (vigia.estourou()) throw erroDeSilencio(prazoMs * 2, model);
    throw err;
  } finally {
    vigia.fim();
  }

  if (!res.ok) {
    throw erroDaApi({ status: res.status, data, statusText: res.statusText, retryAfter: res.headers?.get?.('retry-after'), model, contexto: 'Erro ao chamar o modelo' });
  }

  usage.registrar({ modelo: model, uso: data?.usageMetadata });
  const parts = data?.candidates?.[0]?.content?.parts || [];
  if (!parts.length) {
    throw erroRespostaVazia({
      bloqueio: data?.promptFeedback?.blockReason,
      finishReason: data?.candidates?.[0]?.finishReason,
      model,
    });
  }
  return respostaDePartes(parts);
}

/**
 * Versão em streaming (SSE) de chatWithTools. O endpoint manda vários
 * eventos "data: {...}" separados por linha em branco (CRLF ou LF), cada um com um pedaço da resposta no mesmo
 * formato de `candidates[0].content.parts`. Concatenamos os `text` de cada
 * pedaço chamando `onText` incrementalmente, e juntamos as `functionCall`
 * (que vêm inteiras num único pedaço, nunca fatiadas) para o final.
 */
async function chatWithToolsStream({ model, body, apiKey, onText, signal, prazoMs = PRAZO_SILENCIO_MS }) {
  const vigia = vigiaDeSilencio(signal, prazoMs);
  try {
    return await chatWithToolsStreamVigiado({ model, body, apiKey, onText, vigia });
  } catch (err) {
    if (vigia.estourou()) throw erroDeSilencio(prazoMs, model);
    throw err;
  } finally {
    vigia.fim();
  }
}

async function chatWithToolsStreamVigiado({ model, body, apiKey, onText, vigia }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
  const res = await fetchComRetry(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal: vigia.signal,
  });
  vigia.tocar();

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw erroDaApi({ status: res.status, data: errData, statusText: res.statusText, retryAfter: res.headers?.get?.('retry-after'), model, contexto: 'Erro ao chamar o modelo (streaming)' });
  }

  const todasPartes = [];
  let buffer = '';
  let bloqueio;
  let finishReason;
  let uso;
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf8');

  // Processa UM evento SSE já inteiro (as linhas "data: ..." dele).
  const processarEvento = (evento) => {
    const dados = evento
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('\n');
    if (!dados || dados === '[DONE]') return;
    let chunk;
    try {
      chunk = JSON.parse(dados);
    } catch {
      return; // evento malformado — ignora
    }
    if (chunk?.error) {
      throw erroDaApi({
        status: chunk.error.code || 500,
        data: chunk,
        model,
        contexto: 'Erro ao chamar o modelo (streaming)',
      });
    }
    if (chunk?.usageMetadata) uso = chunk.usageMetadata; // o último evento traz o total
    if (chunk?.promptFeedback?.blockReason) bloqueio = chunk.promptFeedback.blockReason;
    const cand = chunk?.candidates?.[0];
    if (cand?.finishReason) finishReason = cand.finishReason;
    for (const p of cand?.content?.parts || []) {
      todasPartes.push(p);
      if (ehTextoDaResposta(p) && p.text) onText(p.text);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    vigia.tocar();
    // Bug real (testado no Termux, set/2026): o Google separa os eventos SSE
    // com "\r\n\r\n", não "\n\n". Procurando só "\n\n" o parser nunca achava
    // o fim de nenhum evento: o chat respondia em branco, sem erro. Normaliza
    // CRLF -> LF no buffer inteiro a cada leitura (assim um "\r" que chegou no
    // fim de um pedaço e o "\n" no começo do próximo também se juntam).
    buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');

    // Cada evento SSE é separado por linha em branco.
    let boundary;
    while ((boundary = buffer.indexOf('\n\n')) !== -1) {
      const evento = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      processarEvento(evento);
    }
  }

  // Resto que ficou no buffer (último evento sem linha em branco no final).
  buffer = (buffer + decoder.decode()).replace(/\r\n/g, '\n');
  if (buffer.trim()) processarEvento(buffer);

  usage.registrar({ modelo: model, uso });
  if (!todasPartes.length) throw erroRespostaVazia({ bloqueio, finishReason, model });
  return respostaDePartes(todasPartes);
}

/**
 * Chamada simples de texto, sem ferramentas (usada por design/media
 * helpers). Item 14 da revisão (set/2026): migrado de @google/generative-ai
 * (lib arquivada pelo Google, sem mais atualizações — e já tínhamos
 * abandonado ela para chatWithTools por causa do bug de role "function")
 * para `fetch` direto na API REST, igual chatWithTools já fazia. Assim dá
 * pra remover a dependência de vez — o projeto fica só com `ws` e `chalk`.
 */
async function generateText({ prompt, modelName }) {
  const cfg = loadConfig();
  exigirApiKey(cfg);
  const model = modelName || cfg.fastModel;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const res = await fetchComRetry(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cfg.apiKey,
    },
    body: JSON.stringify(montarBody({ history: [{ role: 'user', parts: [{ text: prompt }] }], seguranca: require('./seguranca').configDeSeguranca(require('./seguranca').nivelDaConfig(cfg)) })),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw erroDaApi({ status: res.status, data, statusText: res.statusText, retryAfter: res.headers?.get?.('retry-after'), model, contexto: 'Erro ao gerar texto' });
  }

  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts
    .filter(ehTextoDaResposta)
    .map((p) => p.text)
    .join('');
}

// v0.94.0: o nome do modelo vai na URL só se passar MODELO_DE_IMAGEM_OK (letras, números, ponto, hífen e sublinhado);
// no máximo MAX_TENTATIVAS_IMAGEM (3) modelos por foto. v0.96.0: os dois, o corpo do pedido, a imagem final da resposta
// e o motivo de não ter vindo imagem saem do núcleo da foto (o mesmo da versão web)
const IM = require('./site/publico/imagem-nucleo');
const { MODELO_DE_IMAGEM_OK, MAX_TENTATIVAS_IMAGEM, imagemFinal } = IM;

/** O fetch passou do prazo do Node (5 min sem resposta): 4K e 8K pensando no máximo podem levar minutos. */
function demorouDemais(err) {
  // v0.104.0: olha a corrente de causas (o "sem conexão com o Google" embrulha o "fetch failed" do Node)
  for (let c = err, n = 0; c && n < 4; c = c.cause, n++) {
    if (c.code === 'UND_ERR_HEADERS_TIMEOUT' || c.code === 'UND_ERR_BODY_TIMEOUT' || c.name === 'HeadersTimeoutError' || c.name === 'TimeoutError') return true;
  }
  return false;
}

async function pedirImagem(cfg, plano, prompt, imagens, signal) {
  const model = plano.modelo;
  if (!MODELO_DE_IMAGEM_OK.test(model)) throw new Error(`nome de modelo de imagem inválido: "${GE.limpar(model, 60)}". Use: gemini-code config set-image-model auto`);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  // v0.46.0: `imagens` ([{ inlineData }], de src/imagens.js) entram antes do texto: é assim que se pede para EDITAR uma
  // foto. v0.94.0: o pensamento só nos modelos que o aceitam, e a ampliação (task UPSCALE) vai só com as imagens (um
  // texto no pedido é um 400). v0.96.0: o corpo vem do núcleo da foto (o mesmo da versão web)
  const corpo = IM.corpoDoPedido(plano, prompt, imagens);
  let res;
  try {
    res = await fetchComRetry(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cfg.apiKey,
      },
      body: JSON.stringify(corpo),
      ...(signal ? { signal } : {}),
    }, { semRepetirFalhaDeRede: true }); // v0.94.0: sem resposta, o Google pode ter feito (e cobrado) a imagem: não repete sozinho
  } catch (err) {
    if (demorouDemais(err)) {
      throw new Error(`[Gemini] O ${plano.nome} levou mais de 5 minutos e a conexão foi encerrada sem a imagem. Imagens 4K e 8K pensando no máximo podem demorar assim: tente de novo com um tamanho menor (2K) ou sem a qualidade máxima.`, { cause: err });
    }
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw erroDaApi({ status: res.status, data, statusText: res.statusText, retryAfter: res.headers?.get?.('retry-after'), model, contexto: 'Erro ao gerar imagem' });
  }

  const imagePart = imagemFinal(IM.partesDaResposta(data));
  // v0.46.0: quando o modelo recusa ou só comenta, o motivo vem em texto — mostra (antes sumia)
  if (!imagePart) throw new Error(IM.semImagem(data));
  return { mimeType: imagePart.inlineData.mimeType, data: imagePart.inlineData.data };
}

/**
 * Geração de imagem. v0.94.0: o plano (src/modelosDeMidia.js) diz o modelo — o da config, ou o melhor Nano Banana
 * que a chave enxerga — e só o que ele aceita (tamanho até 8K, proporção, fundo transparente, pensamento). Se o
 * modelo não puder agora (cota, ocupado, saiu do ar) e a escolha for automática, tenta um reserva do MESMO tamanho
 * e preço até o aprovado, e avisa. `plano` vem pronto da confirmação (o que a pessoa viu é o que roda).
 * Volta { mimeType, data (base64), modelo, nomeDoModelo, tamanho, avisos }.
 */
async function generateImage({ prompt, modelName, imagens = [], aspecto, tamanho, fundo, qualidade, plano, avisar, signal } = {}) {
  const cfg = loadConfig();
  exigirApiKey(cfg);
  const MM = require('./modelosDeMidia');
  const pedido = { aspecto, tamanho: tamanho === undefined || tamanho === null ? undefined : (MM.lerTamanho(tamanho) || undefined), fundo, qualidade };
  let p = plano;
  if (!p) {
    if (modelName) p = { ...MM.planoDaImagem(modelName, { ...pedido, tamanho: pedido.tamanho || MM.lerTamanho(cfg.imagemTamanho) || '2K' }), reservas: [] };
    else p = await MM.planejarImagem(cfg, pedido);
  }
  const tentativas = [p, ...(cfg.modoContinuo === false ? [] : (p.reservas || []))].slice(0, MAX_TENTATIVAS_IMAGEM);
  const tentados = [];
  let ultimo;
  for (const t of tentativas) {
    try {
      const img = await pedirImagem(cfg, t, prompt, imagens, signal);
      // v0.95.0: o aviso só depois que o reserva DEU a foto (antes dizia "usei o X" e o X também podia falhar),
      // com todos os que não puderam
      if (ultimo && typeof avisar === 'function') avisar(IM.avisoDaReserva(tentados, ultimo.motivoGoogle, t.nome));
      return { ...img, modelo: t.modelo, nomeDoModelo: t.nome, tamanho: t.tamanho, avisos: [...(t.avisos || [])] };
    } catch (e) {
      ultimo = e;
      tentados.push(t.nome);
      if (signal && signal.aborted) throw e;
      if (!(e && e.motivoGoogle && GE.trocaDeModelo(e.motivoGoogle))) throw e;
    }
  }
  throw comTentados(ultimo, tentados);
}

/**
 * Lista os modelos que a SUA chave realmente pode usar pra gerar texto. Existe
 * porque o Google desativa/restringe modelos sem aviso (ex.: 404 "no longer
 * available to new users") — em vez de adivinhar nomes, pergunta pra API.
 */
// v0.96.0: a lista vem em páginas (no máximo 1000 modelos cada; antes lia só os 200 primeiros): segue o nextPageToken
// até MAX_PAGINAS_DE_MODELOS páginas
const MAX_PAGINAS_DE_MODELOS = 5;
const PAGINA_OK = /^[A-Za-z0-9_.~=-]{1,512}$/;
/** Os itens da lista como o Google manda (todos os modelos que a chave enxerga). */
async function lerListaDaChave({ signal } = {}) {
  const cfg = loadConfig();
  exigirApiKey(cfg);
  const todos = [];
  let pagina = '';
  for (let i = 0; i < MAX_PAGINAS_DE_MODELOS; i++) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`;
    const res = await fetchComRetry(url, { headers: { 'x-goog-api-key': cfg.apiKey }, ...(signal ? { signal } : {}) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw erroDaApi({ status: res.status, data, statusText: res.statusText, retryAfter: res.headers?.get?.('retry-after'), model: '(lista de modelos)', contexto: 'Erro ao listar modelos' });
    }
    if (Array.isArray(data.models)) todos.push(...data.models);
    pagina = typeof data.nextPageToken === 'string' && PAGINA_OK.test(data.nextPageToken) ? data.nextPageToken : '';
    if (!pagina) break;
  }
  return todos;
}
async function listarModelos() {
  return (await lerListaDaChave())
    .filter((m) => m && typeof m.name === 'string' && Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent') && /gemini/.test(m.name))
    .map((m) => ({ name: m.name.replace(/^models\//, ''), displayName: typeof m.displayName === 'string' ? m.displayName : '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * v0.107.0: todos os modelos da chave que respondem numa conversa, prontos para escolher no Normal e no Ultra (os Gemini,
 * os Gemma e os LearnLM; sem os de imagem, voz e vídeo): [{ id, nome, marcas, contexto? }], o mais novo primeiro. Lida no
 * máximo uma vez por hora; `forcar` lê agora. A chave nova esquece a lista da antiga.
 */
let listaDeResposta = null; // { em, chave, itens }
async function modelosDeResposta({ forcar = false, ler = lerListaDaChave, signal } = {}) {
  const chave = loadConfig().apiKey || '';
  if (!forcar && listaDeResposta && listaDeResposta.chave === chave && Date.now() - listaDeResposta.em < HORA_MS) return listaDeResposta.itens;
  const itens = MN.arrumar('gemini', await ler({ signal }));
  listaDeResposta = { em: Date.now(), chave, itens };
  return itens;
}

module.exports = { chatWithTools, generateText, generateImage, erroDaApi, fetchComRetry, listarModelos, lerListaDaChave, modelosDeResposta, modelosDaChave, resolverModeloHydrogen, respostaDePartes, montarBody, recusouJson, esquecerPausados, _esquecerTrocas };
