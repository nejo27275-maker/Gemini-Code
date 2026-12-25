/* gemini-erros-nucleo.js (v0.83.0) — os erros da API do Gemini num lugar só. O mesmo arquivo roda no Node (o chat do
 * terminal, o site, o "Testar tudo" e a conferência da chave na página Chaves) e no navegador (a versão web), e todos
 * dizem a mesma coisa para o mesmo erro:
 *   - lerErro: o status HTTP, o JSON do erro e o Retry-After viram { tipo, titulo, oQueFazer, repetir, esperaMs, ... }.
 *     O motivo vem primeiro do `reason` que o Google manda nos detalhes (google.rpc.ErrorInfo) e da cota que estourou
 *     (google.rpc.QuotaFailure: a do minuto ou a do dia); o texto da mensagem é só o plano B;
 *   - semChaves: a frase do Google sem chave, token nem IP (uma conta suspensa vem com "api_key:AIza..." no texto, e a
 *     restrição de IP cita o endereço da pessoa);
 *   - textoParaPessoa: a frase curta para a pessoa, com a dica de onde trocar a chave ou o modelo em cada lugar.
 * Antes, cada lugar lia de um jeito, e um 403 era só "chave recusada" (a chave restrita a outras APIs, a outros sites, a
 * API desligada no projeto e a conta suspensa pedem coisas diferentes). A cota do dia vinha com "tente em 33 s" do
 * próprio Google: a versão web tentava de novo e dizia "a cota por minuto acabou", e a do dia só volta à meia-noite do
 * horário do Pacífico. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiErros = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_ORIGINAL = 300;
  // a espera que ainda vale repetir sozinho (mais que isso, a pessoa decide)
  const MAX_ESPERA_S = 60;
  const ESTUDIO = 'aistudio.google.com/apikey';
  // o link de ativação que o Google manda no erro da API desligada: só os endereços dele mesmo
  const LINK_DO_CONSOLE = /^https:\/\/console\.(?:developers|cloud)\.google\.com\/[\w./?=&%:-]{1,300}$/;

  /** Sem controles (C0/C1), sem bidi e sem quebra: uma linha, no máximo `max`. */
  function limpar(texto, max = MAX_ORIGINAL) {
    return Array.from(String(texto == null ? '' : texto), (c) => {
      const cp = c.codePointAt(0);
      const ruim = cp < 0x20 || (cp >= 0x7f && cp < 0xa0) || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x202a && cp <= 0x202e)
        || (cp >= 0x2060 && cp <= 0x2069) || cp === 0xfeff;
      return ruim ? ' ' : c;
    }).join('').replace(/\s+/g, ' ').trim().slice(0, max);
  }

  // v0.107.0: as chaves das outras empresas (o detector de chave colada, segredos-nucleo.js, conhece as mesmas)
  const CHAVES_DAS_IAS = /\b(?:sk-|gsk_|xai-|pplx-|nvapi-|hf_|csk-|vck_|gh[pousr]_|github_pat_)[0-9A-Za-z_-]{12,}/g;

  /** A frase da empresa sem chave nenhuma, token OAuth, "Bearer ..." nem o IP da pessoa. */
  function semChaves(texto) {
    let t = String(texto == null ? '' : texto)
      .replace(CHAVES_DAS_IAS, '[chave]')
      .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[chave]')
      .replace(/AQ\.[0-9A-Za-z_-]{6,}(?:\.[0-9A-Za-z_-]+)*/g, '[chave]') // v0.84.0: as chaves novas
      .replace(/ya29\.[0-9A-Za-z_.-]+/g, '[token]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [token]')
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[seu IP]');
    // IPv6 (também o comprimido, "2001:db8::1"): uma sequência de hexadecimais com pelo menos dois ":". Só quando a frase
    // fala de IP, e sem lookbehind (o Safari antigo não entende, e a versão web inteira pararia)
    if (/\bIP\b/i.test(t)) t = t.replace(/[0-9a-f:]{2,39}/gi, (m) => (m.split(':').length >= 3 ? '[seu IP]' : m));
    return t;
  }

  const ehDe = (d, tipo) => Boolean(d && typeof d === 'object' && String(d['@type'] || '').endsWith(`.${tipo}`));

  /** Os detalhes que importam: os motivos (ErrorInfo), as cotas (QuotaFailure), a espera (RetryInfo), o link. */
  function detalhesDo(corpo) {
    const erro = corpo && typeof corpo === 'object' && corpo.error && typeof corpo.error === 'object' ? corpo.error : {};
    const lista = Array.isArray(erro.details) ? erro.details.slice(0, 20) : [];
    const motivos = [];
    const cotas = [];
    let espera = null;
    let link = '';
    for (const d of lista) {
      if (!d || typeof d !== 'object') continue;
      if (typeof d.reason === 'string' && /^[A-Z0-9_]{2,60}$/.test(d.reason)) motivos.push(d.reason);
      if (ehDe(d, 'ErrorInfo') && d.metadata && typeof d.metadata.activationUrl === 'string' && LINK_DO_CONSOLE.test(d.metadata.activationUrl)) link = d.metadata.activationUrl;
      if (ehDe(d, 'QuotaFailure') && Array.isArray(d.violations)) {
        for (const v of d.violations.slice(0, 10)) {
          if (!v || typeof v !== 'object') continue;
          cotas.push({
            id: limpar(v.quotaId, 120), metrica: limpar(v.quotaMetric || v.subject, 160),
            modelo: limpar(v.quotaDimensions && v.quotaDimensions.model, 80), valor: limpar(v.quotaValue, 20),
          });
        }
      }
      if (d.retryDelay != null && espera == null) espera = segundos(d.retryDelay);
    }
    return {
      status: typeof erro.status === 'string' ? erro.status : '', mensagem: String(erro.message || ''), motivos, cotas, espera, link,
    };
  }

  /** "52.38s", 52.38 ou "52" -> 52.38; o resto -> null. */
  function segundos(valor) {
    if (typeof valor === 'number' && Number.isFinite(valor) && valor >= 0) return valor;
    const m = /^(\d+(?:\.\d+)?)s?$/i.exec(String(valor == null ? '' : valor).trim());
    return m ? Number(m[1]) : null;
  }

  /** v0.84.0: o instante (ms) em que a cota do dia volta — a próxima meia-noite do horário do Pacífico —, ou null. */
  function voltaDaCota(agora = Date.now()) {
    try {
      const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(agora));
      const n = (tipo) => Number((partes.find((p) => p.type === tipo) || {}).value || 0);
      const passados = n('hour') * 3600 + n('minute') * 60 + n('second');
      return agora + (24 * 3600 - passados) * 1000;
    } catch {
      return null;
    }
  }

  /** A hora daqui em que a cota do dia volta (a meia-noite do horário do Pacífico), "HH:MM", ou '' sem fuso no Intl. */
  function horaDaVolta(agora = Date.now()) {
    try {
      const volta = voltaDaCota(agora);
      if (volta === null) return '';
      return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(volta));
    } catch {
      return '';
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // v0.84.0: o modo contínuo — quando um pedido falha por um motivo que outro modelo resolve, o gemini-code troca de
  // modelo sozinho e continua o mesmo pedido (src/gemini.js no terminal e no site; web-nucleo.js na versão web).
  // A chave, a conta, o faturamento e a região não mudam com outro modelo: nesses, nada de trocar.
  // ---------------------------------------------------------------------------------------------------------------
  const TROCA_RESOLVE = new Set(['cota-do-dia', 'cota-do-minuto', 'cota', 'sem-cota', 'ocupado', 'modelo-sumiu']);
  /** Outro modelo resolve este tipo de erro (cada modelo tem a cota dele; um ocupado ou sumido não é o único)? */
  const trocaDeModelo = (tipo) => TROCA_RESOLVE.has(tipo);

  /** Até quando (ms) não vale tentar de novo o modelo que falhou com este tipo. */
  function pausaDoModelo(tipo, { agora = Date.now(), esperaMs = 0 } = {}) {
    if (tipo === 'cota-do-dia') return voltaDaCota(agora) || agora + 6 * 3600 * 1000;
    if (tipo === 'cota-do-minuto' || tipo === 'cota') return agora + Math.max(Number(esperaMs) || 0, 60 * 1000);
    if (tipo === 'ocupado') return agora + 2 * 60 * 1000;
    return agora + 24 * 3600 * 1000; // sem-cota ("limit: 0") e modelo-sumiu: não voltam sozinhos no mesmo dia
  }

  // Famílias de texto reconhecidas pelo ID que a própria chave devolve. O Hydrogen fica depois de Pro/Carbon/Argon
  // e antes de Flash; áudio, imagem, embeddings e modelos ao vivo não entram na fila de texto.
  const DA_RESERVA = /^gemini-(?:(\d+(?:\.\d+)?)-(pro|carbon|neon|argon|hydrogen|flash-lite|flash)|(helium))(?:-(preview|exp|latest)(?:-\d[\d.-]*)?|-\d{3})?$/;
  const ORDEM_DOS_TIPOS = ['pro', 'carbon', 'neon', 'argon', 'helium', 'hydrogen', 'flash', 'flash-lite'];

  function ordemDosTipos(atual, hydrogenDisponivel) {
    const tipo = atual && (atual[3] ? 'helium' : atual[2]);
    // Com Hydrogen no catálogo, o ranking automático mantém Pro/Carbon/Argon acima de Hydrogen e dos Flash.
    if (hydrogenDisponivel) {
      if (tipo === 'hydrogen') return ['hydrogen', 'helium', 'flash', 'flash-lite'];
      if (!atual || tipo === 'flash' || tipo === 'flash-lite') return ORDEM_DOS_TIPOS;
      return [tipo, ...ORDEM_DOS_TIPOS.filter((t) => t !== tipo)];
    }
    // Sem Hydrogen no catálogo, conserva o fallback tradicional: mesma família primeiro e Flash antes de Pro.
    const tradicionais = ['flash', 'flash-lite', 'pro', 'carbon', 'argon', 'hydrogen'];
    if (!tipo || tipo === 'flash') return tradicionais;
    if (tipo === 'flash-lite') return ['flash-lite', 'flash', 'pro', 'carbon', 'argon', 'hydrogen'];
    return [tipo, 'flash', 'flash-lite', ...['pro', 'carbon', 'argon', 'hydrogen'].filter((t) => t !== tipo)];
  }

  /**
   * A ordem depende do catálogo: com Hydrogen disponível, Pro/Carbon/Argon vêm antes de Hydrogen e Flash;
   * sem Hydrogen, preserva-se a reserva tradicional (mesma família primeiro, Flash antes de Pro). Se Hydrogen falhar,
   * só Flash/Flash-Lite são elegíveis. Em cada família, o mais novo vem antes e o estável antes da prévia. `pular` são
   * os que já falharam ou estão pausados; `lista` contém os nomes que a chave enxerga (com ou sem "models/").
   */
  function modelosDeReserva(lista, atual, { pular = [] } = {}) {
    const fora = new Set([String(atual || '').replace(/^models\//, ''), ...pular.map((m) => String(m || '').replace(/^models\//, ''))]);
    const doAtual = DA_RESERVA.exec(String(atual || '').replace(/^models\//, ''));
    const hydrogenDisponivel = (Array.isArray(lista) ? lista : []).some((item) => {
      const nome = String((item && item.name) || item || '').replace(/^models\//, '');
      const modelo = DA_RESERVA.exec(nome);
      return Boolean(modelo && (modelo[3] === 'helium' || modelo[2] === 'hydrogen'));
    });
    const tipos = ordemDosTipos(doAtual, hydrogenDisponivel);
    const vistos = new Set();
    const ok = [];
    for (const item of Array.isArray(lista) ? lista : []) {
      const nome = String((item && item.name) || item || '').replace(/^models\//, '');
      const v = DA_RESERVA.exec(nome);
      if (!v || fora.has(nome) || vistos.has(nome)) continue;
      // Depois que Hydrogen falha, a fila aceita só Flash/Flash-Lite, nunca outro modelo premium.
      if (doAtual && doAtual[2] === 'hydrogen' && !(v[3] === 'helium' || v[2] === 'flash' || v[2] === 'flash-lite')) continue;
      if (doAtual && doAtual[3] === 'helium' && !(v[3] === 'helium' || v[2] === 'hydrogen' || v[2] === 'flash' || v[2] === 'flash-lite')) continue;
      vistos.add(nome);
      ok.push({ nome, versao: Number(v[1] || 0), tipo: v[3] ? 'helium' : v[2], previa: Boolean(v[4]) });
    }
    const prioridade = (tipo) => {
      const indice = tipos.indexOf(tipo);
      return indice < 0 ? Number.MAX_SAFE_INTEGER : indice;
    };
    ok.sort((a, b) => (prioridade(a.tipo) - prioridade(b.tipo)) || (b.versao - a.versao)
      || (Number(a.previa) - Number(b.previa)) || a.nome.localeCompare(b.nome));
    return ok.map((x) => x.nome);
  }

  /** O aviso curto da troca, para a tela e a página: "o X ... (motivo); continuando com o Y". */
  const MOTIVOS_DA_TROCA = new Map([
    ['cota-do-minuto', 'a cota por minuto dele acabou'],
    ['cota', 'a cota dele acabou por agora'],
    ['sem-cota', 'a sua chave não tem cota para ele'],
    ['ocupado', 'o Google está sem capacidade para ele agora'],
    ['modelo-sumiu', 'o Google não oferece mais esse modelo'],
  ]);
  function avisoDaTroca({ de, para, tipo, agora = Date.now() } = {}) {
    const volta = tipo === 'cota-do-dia' ? horaDaVolta(agora) : '';
    const motivo = tipo === 'cota-do-dia' ? `a cota do dia dele acabou${volta ? ` (volta às ${volta})` : ''}`
      : (MOTIVOS_DA_TROCA.get(tipo) || 'ele não respondeu');
    return `O ${limpar(de, 60)} parou: ${motivo}. Continuando com o ${limpar(para, 60)}.`;
  }

  // cada tipo: o que houve e o que fazer (o lugar de trocar a chave ou o modelo, cada lugar põe o seu)
  const TEXTOS = {
    'chave-invalida': ['o Google não reconheceu a chave', `Confira se copiou a chave inteira, ou crie outra em ${ESTUDIO}.`],
    'chave-vencida': ['a chave venceu', `Crie uma chave nova em ${ESTUDIO}.`],
    // v0.84.0: a chave nova ("AQ.") que o Google recusa com ACCESS_TOKEN_TYPE_UNSUPPORTED: um problema conhecido dele com
    // algumas contas (o gemini-code já manda a chave do jeito certo, no cabeçalho x-goog-api-key, nunca como "Bearer")
    'chave-nova-recusada': ['o Google recusou a chave nova (a que começa com AQ.) com o erro ACCESS_TOKEN_TYPE_UNSUPPORTED',
      `É um problema conhecido do Google com algumas contas, não do gemini-code. Crie outra chave em ${ESTUDIO}, de preferência num projeto novo (se a sua conta ainda gerar uma chave "AIza", ela também serve). Se continuar, avise o Google no fórum discuss.ai.google.dev.`],
    'chave-sem-esta-api': ['a chave está restrita a outras APIs, e a do Gemini não está na lista',
      `No Google Cloud (Credenciais › a sua chave › Restrições de API), inclua a "Generative Language API", ou crie uma chave nova em ${ESTUDIO}.`],
    'chave-so-em-sites': ['a chave só aceita pedidos de alguns sites (restrição de sites)',
      'Os pedidos do gemini-code não levam o endereço de um site, então essa restrição barra todos. No Google Cloud (Credenciais › a sua chave), tire a restrição de sites, ou use uma chave sem ela.'],
    'chave-so-em-ips': ['a chave só aceita pedidos de alguns endereços de internet (restrição de IP)',
      'No celular o endereço muda (Wi-Fi, 4G). No Google Cloud (Credenciais › a sua chave), tire a restrição de IP, ou use uma chave sem ela.'],
    'chave-so-em-apps': ['a chave só aceita pedidos de um app Android ou iPhone específico',
      'No Google Cloud (Credenciais › a sua chave), tire a restrição de apps, ou use uma chave sem ela.'],
    'api-desligada': ['a API do Gemini está desligada no projeto dessa chave',
      `Ative a "Generative Language API" no projeto (Google Cloud › APIs e serviços), espere uns minutos e tente de novo, ou crie uma chave nova em ${ESTUDIO} (ela já vem com a API ligada).`],
    'conta-suspensa': ['o Google suspendeu o projeto ou a conta dessa chave',
      'Veja o motivo no AI Studio ou no Google Cloud. Uma chave de outro projeto pode funcionar; se a conta inteira foi suspensa, só o Google resolve.'],
    faturamento: ['esse modelo pede o faturamento ligado no projeto', 'Ligue o faturamento no AI Studio, ou use um modelo do plano grátis.'],
    'sem-permissao': ['o Google negou o pedido (sem permissão)', `Confira a chave e o projeto dela no AI Studio; uma chave nova em ${ESTUDIO} costuma resolver.`],
    regiao: ['o Google não libera a API do Gemini na região de onde o pedido saiu', 'Se estiver usando VPN, desligue e tente de novo.'],
    'gratis-fora-do-pais': ['o plano grátis do Gemini não vale no país de onde o pedido saiu', 'Se estiver usando VPN, desligue; senão, ligue o faturamento no AI Studio.'],
    'sem-cota': ['esse modelo não tem cota na sua chave (o plano grátis não inclui)', 'Use outro modelo (o de sempre), ou ligue o faturamento no AI Studio.'],
    'cota-do-dia': ['a cota do dia desse modelo acabou', ''],
    'cota-do-minuto': ['a cota por minuto da sua chave acabou', ''],
    cota: ['a cota da sua chave acabou por agora', 'Espere um pouco e tente de novo; o uso aparece no AI Studio.'],
    'modelo-sumiu': ['esse modelo não existe mais, ou não está liberado para a sua chave', 'Escolha outro modelo.'],
    'grande-demais': ['a conversa ficou grande demais para o modelo', 'Comece uma conversa nova (se precisar, peça antes um resumo do que importa e cole nela).'],
    ocupado: ['o Gemini está ocupado agora (é do Google, não da sua chave)', 'Espere um minuto e tente de novo.'],
    outro: ['o Gemini recusou o pedido', ''],
  };
  // os que se resolvem com outra chave (a página mostra de novo o campo da chave)
  const TROCAR_CHAVE = new Set(['chave-invalida', 'chave-vencida', 'chave-nova-recusada', 'chave-sem-esta-api', 'chave-so-em-sites', 'chave-so-em-ips', 'chave-so-em-apps', 'api-desligada', 'sem-permissao']);
  const DO_MOTIVO = {
    API_KEY_INVALID: 'chave-invalida', API_KEY_EXPIRED: 'chave-vencida', API_KEY_SERVICE_BLOCKED: 'chave-sem-esta-api',
    ACCESS_TOKEN_TYPE_UNSUPPORTED: 'chave-nova-recusada',
    API_KEY_HTTP_REFERRER_BLOCKED: 'chave-so-em-sites', API_KEY_IP_ADDRESS_BLOCKED: 'chave-so-em-ips',
    API_KEY_ANDROID_APP_BLOCKED: 'chave-so-em-apps', API_KEY_IOS_APP_BLOCKED: 'chave-so-em-apps',
    SERVICE_DISABLED: 'api-desligada', CONSUMER_SUSPENDED: 'conta-suspensa', BILLING_DISABLED: 'faturamento',
  };
  // o plano B: a frase da mensagem (um erro sem os detalhes, como o que vem no meio do streaming)
  const DA_FRASE = [
    [/ACCESS_TOKEN_TYPE_UNSUPPORTED|expected OAuth 2 access token/i, 'chave-nova-recusada'],
    [/api[ _]key not valid|API_KEY_INVALID/i, 'chave-invalida'],
    [/api[ _]key expired|API_KEY_EXPIRED/i, 'chave-vencida'],
    [/API_KEY_SERVICE_BLOCKED|requests to this api .{0,200}are blocked/i, 'chave-sem-esta-api'],
    [/REFERRER_BLOCKED|requests from referer .{0,200}are blocked/i, 'chave-so-em-sites'],
    [/IP_ADDRESS_BLOCKED|IP address restriction/i, 'chave-so-em-ips'],
    [/(?:ANDROID|IOS)_APP_BLOCKED|(?:android|ios) (?:client )?app(?:lication)?s? .{0,80}blocked/i, 'chave-so-em-apps'],
    [/SERVICE_DISABLED|has not been used in project|API .{0,80}is disabled/i, 'api-desligada'],
    [/CONSUMER_SUSPENDED|has been suspended/i, 'conta-suspensa'],
    [/BILLING_DISABLED|requires billing/i, 'faturamento'],
    [/user location is not supported/i, 'regiao'],
    [/free tier is not available in your country/i, 'gratis-fora-do-pais'],
    [/exceeds the maximum number of tokens|input token count .{0,80}exceeds/i, 'grande-demais'],
    [/is not found for API version|is not supported for generateContent|models\/[\w.-]+ is not found/i, 'modelo-sumiu'],
  ];

  /**
   * O erro do Google -> { tipo, titulo, oQueFazer, repetir, esperaMs, trocarChave, original, status, detalhes }.
   * `corpo`: o JSON do erro (ou nada); `retryAfter`: o cabeçalho; `agora`: para a hora da volta da cota do dia.
   */
  function lerErro({ status, corpo, retryAfter, agora } = {}) {
    const st = Number(status) || 0;
    const d = detalhesDo(corpo);
    const frase = d.mensagem;
    const original = limpar(semChaves(frase));
    // a espera pedida: nos detalhes (RetryInfo), no cabeçalho (segundos ou uma data) ou na frase ("retry in 33s")
    const naFrase = /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s/i.exec(frase);
    const doCabecalho = segundos(retryAfter) != null ? segundos(retryAfter)
      : (retryAfter && Number.isFinite(Date.parse(retryAfter)) ? Math.max(0, (Date.parse(retryAfter) - (agora == null ? Date.now() : agora)) / 1000) : null);
    const espera = d.espera != null ? d.espera : doCabecalho != null ? doCabecalho : naFrase ? Number(naFrase[1]) : null;
    const doDia = d.cotas.some((c) => /PerDay/i.test(c.id)) || /per[ _-]?day/i.test(frase);
    const tokens = d.cotas.some((c) => /Token/i.test(c.id) || /token/i.test(c.metrica)) || /input_token|tokens? per minute/i.test(frase);
    const limiteZero = /limit:\s*0\b/i.test(frase) || d.cotas.some((c) => c.valor === '0');
    const cota = d.cotas[0] || null;
    const metrica = (cota && cota.metrica) || ((/(?:metric|quotaMetric):\s*([^\s,]+)/i.exec(frase) || [])[1] || '');
    const limite = (cota && cota.valor) || ((/limit:\s*(\d+)\b/i.exec(frase) || [])[1] || '');
    const modelo = (cota && cota.modelo) || ((/model:\s*([\w.-]+)/i.exec(frase) || [])[1] || '');
    const detalhes = { motivos: d.motivos, metrica: limpar(metrica, 160), limite: limpar(limite, 20), modelo: limpar(modelo, 80), quotaId: cota ? cota.id : '', link: d.link };

    let tipo = '';
    for (const m of d.motivos) if (DO_MOTIVO[m]) { tipo = DO_MOTIVO[m]; break; }
    if (!tipo && (st === 429 || d.status === 'RESOURCE_EXHAUSTED')) tipo = limiteZero ? 'sem-cota' : doDia ? 'cota-do-dia' : (espera != null && espera <= MAX_ESPERA_S) || d.cotas.some((c) => /PerMinute/i.test(c.id)) ? 'cota-do-minuto' : 'cota';
    if (!tipo) for (const [re, t] of DA_FRASE) if (re.test(frase)) { tipo = t; break; }
    if (!tipo) {
      // o status HTTP decide primeiro; o nome do status do Google ("UNAVAILABLE") só sem ele ou num 5xx
      if (st === 404) tipo = 'modelo-sumiu';
      else if (st === 401) tipo = 'chave-invalida';
      else if (st === 403) tipo = 'sem-permissao';
      else if ([500, 502, 503, 504].includes(st) || ((!st || st >= 500) && ['UNAVAILABLE', 'INTERNAL', 'DEADLINE_EXCEEDED'].includes(d.status))) tipo = 'ocupado';
      else tipo = 'outro';
    }

    let [titulo, oQueFazer] = TEXTOS[tipo];
    let repetir = false;
    let esperaMs = 0;
    if (tipo === 'cota-do-dia') {
      const hora = horaDaVolta(agora == null ? Date.now() : agora);
      oQueFazer = `Ela volta à meia-noite do horário do Pacífico${hora ? ` (às ${hora} daqui)` : ''}. Até lá, use outro modelo: cada um tem a sua cota.`;
    } else if (tipo === 'cota-do-minuto') {
      if (tokens) titulo = 'a cota de texto por minuto da sua chave acabou (a conversa está grande)';
      if (espera != null && espera <= MAX_ESPERA_S) {
        repetir = true;
        esperaMs = (Math.ceil(espera) + 1) * 1000;
        oQueFazer = `Espere uns ${Math.ceil(espera)} segundos e tente de novo.`;
      } else oQueFazer = 'Espere um minuto e tente de novo.';
    } else if (tipo === 'ocupado') {
      repetir = true;
    } else if (tipo === 'outro') {
      titulo = `o Gemini respondeu com erro (HTTP ${st || '?'})`;
    }
    if (tipo === 'api-desligada' && d.link) oQueFazer += ` O link do Google para ligar: ${d.link}`;
    return {
      tipo, titulo, oQueFazer, repetir, esperaMs, trocarChave: TROCAR_CHAVE.has(tipo), original, status: st,
      segundos: espera == null ? null : Math.ceil(espera), detalhes,
    };
  }

  /**
   * A frase para a pessoa: o que houve, o que fazer, a dica do lugar (`chave`: onde trocar a chave; `modelo`: onde
   * trocar o modelo) e a frase do Google (limpa), se houver.
   */
  function textoParaPessoa(r, { chave = '', modelo = '', comOriginal = true } = {}) {
    const titulo = String(r.titulo || '');
    const partes = [`${titulo.charAt(0).toUpperCase()}${titulo.slice(1)}.`];
    if (r.oQueFazer) partes.push(r.oQueFazer);
    if (r.trocarChave && chave) partes.push(chave);
    if ((r.tipo === 'modelo-sumiu' || r.tipo === 'sem-cota' || r.tipo === 'cota-do-dia') && modelo) partes.push(modelo);
    if (comOriginal && r.original) partes.push(`(o Google disse: ${r.original})`);
    return partes.join(' ');
  }

  return {
    lerErro, textoParaPessoa, semChaves, CHAVES_DAS_IAS, limpar, horaDaVolta, voltaDaCota, segundos, TEXTOS, TROCAR_CHAVE, DO_MOTIVO, MAX_ESPERA_S,
    LINK_DO_CONSOLE, trocaDeModelo, pausaDoModelo, modelosDeReserva, avisoDaTroca, TROCA_RESOLVE,
  };
});
