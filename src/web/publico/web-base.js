/* web-base.js (v0.88.0) — o motor da versão web, o mesmo em todas as páginas dela (o chat, o estudo, o xadrez, a
 * música, o treino, o design e o app de Criar site, Chave e Ajustes). Veio do web.js (v0.73.0 a v0.84.0):
 *  - o armazenamento: o cofre do web-nucleo.js no IndexedDB (a chave do Gemini e a chave dos dados) e a loja "dados",
 *    sempre cifrada por ele;
 *  - os ajustes, os modelos que a chave enxerga e o pedido ao Gemini (streaming, o modo contínuo, o Ultra, a resposta
 *    cortada que continua) e o "Melhorar o pedido";
 *  - a trava: com a senha do app, destrancar uma vez vale para todas as páginas da mesma aba (a sessão do cofre); tranca
 *    sozinha depois de 15 minutos sem uso (nunca no meio de uma resposta), e o "Trancar" de uma aba tranca todas.
 * Só conversa com o Gemini (a CSP de cada página não deixa conectar em outro endereço), com a chave no cabeçalho. */
(function () {
  'use strict';

  const W = window.GeminiWeb;
  const Seg = window.GeminiSeguranca;
  const Mel = window.GeminiMelhorar;
  const AV = window.GeminiAoVivo; // v0.105.0: a voz ao vivo (o token de uso único)
  const GE = window.GeminiErros; // v0.84.0: o modo contínuo (trocaDeModelo, pausaDoModelo, modelosDeReserva, avisoDaTroca)
  const I = window.GeminiImagem; // v0.96.0: o núcleo da foto (o mesmo do celular): a tabela dos Nano Banana e o pedido
  const R = window.GeminiResposta; // v0.107.0: o que cada pedido precisa (quanto pensar, se vale melhorar antes) e o tamanho da resposta
  const M = window.GeminiModelos; // v0.107.0: todos os modelos que respondem, e o que cada um não aceita
  const AT = window.GeminiAteTerminar; // v0.99.0: as marcas do modo até terminar saem do que aparece (como no agente)

  const dormir = (ms, sinal) => new Promise((ok) => {
    const t = setTimeout(ok, ms);
    if (sinal) sinal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true });
  });

  // ---------------------------------------------------------------------------
  // O armazenamento: IndexedDB, só deste navegador. O cofre (a loja "cofre") guarda a chave do Gemini, a chave dos
  // dados e as sessões das abas; a loja "dados" guarda o resto, sempre cifrado por ela.
  // ---------------------------------------------------------------------------
  let bancoP = null;
  function banco() {
    if (!bancoP) {
      bancoP = new Promise((ok, falha) => {
        if (!window.indexedDB) { falha(new Error('este navegador não deixa guardar nada (modo anônimo?)')); return; }
        const r = indexedDB.open('gemini-code-web', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('cofre'); r.result.createObjectStore('dados'); };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => falha(r.error || new Error('não consegui abrir o armazenamento do navegador'));
      });
    }
    return bancoP;
  }
  async function op(loja, modo, fazer) {
    const db = await banco();
    return new Promise((ok, falha) => {
      const tx = db.transaction(loja, modo);
      const req = fazer(tx.objectStore(loja));
      tx.oncomplete = () => ok(req ? req.result : undefined);
      tx.onerror = () => falha(tx.error);
      tx.onabort = () => falha(tx.error || new Error('o armazenamento recusou'));
    });
  }
  // v0.88.0: a metade da sessão que fica na aba: o sessionStorage (some quando a aba fecha; outra aba não vê)
  const SESSAO_DA_ABA = 'gc-web-sessao';
  const sessaoDaAba = {
    ler: () => window.sessionStorage.getItem(SESSAO_DA_ABA),
    guardar: (t) => window.sessionStorage.setItem(SESSAO_DA_ABA, t),
    apagar: () => window.sessionStorage.removeItem(SESSAO_DA_ABA),
  };
  const cofre = W.criarCofre({
    cripto: window.crypto,
    guardar: (k, v) => op('cofre', 'readwrite', (s) => s.put(v, k)),
    ler: (k) => op('cofre', 'readonly', (s) => s.get(k)),
    apagar: (k) => op('cofre', 'readwrite', (s) => s.delete(k)),
    // trocar a senha mexe em várias chaves do cofre: numa transação só (ou tudo, ou nada)
    lote: (ops) => op('cofre', 'readwrite', (s) => { for (const o of ops) { if (o.apagar) s.delete(o.k); else s.put(o.v, o.k); } return null; }),
    sessao: sessaoDaAba,
  });
  const dadosCrus = {
    ler: (k) => op('dados', 'readonly', (s) => s.get(k)).catch(() => undefined),
    guardar: (k, v) => op('dados', 'readwrite', (s) => s.put(v, k)),
    apagar: (k) => op('dados', 'readwrite', (s) => s.delete(k)).catch(() => undefined),
    limpar: () => op('dados', 'readwrite', (s) => s.clear()),
  };
  // tudo o que vai para a loja "dados" passa cifrado; o que ficou em texto (do v0.73.0) passa a ficar cifrado agora
  const dados = {
    /** O valor (decifrado), ou undefined. Trancado: o erro (`trancado`) sobe. */
    async ler(k) {
      const v = await dadosCrus.ler(k);
      if (v === undefined || v === null) return undefined;
      // v0.96.0: uma imagem (bytes cifrados) só sai pelo lerBinario; aqui ela nunca vira "texto antigo" a cifrar de novo
      if (cofre.ehCifradoBinario(v)) return undefined;
      if (cofre.ehCifrado(v)) {
        try { return await cofre.decifrar(v); } catch (e) { if (e && e.trancado) throw e; return undefined; }
      }
      await dados.guardar(k, v).catch(() => {});
      return v;
    },
    /** Guarda cifrado. Trancado ou sem espaço: o erro sobe (quem chamou decide se avisa). */
    async guardar(k, v) { await dadosCrus.guardar(k, await cofre.cifrar(v)); },
    apagar: (k) => dadosCrus.apagar(k),
    /** v0.96.0: bytes (uma imagem criada), cifrados como bytes. Trancado ou sem espaço: o erro sobe. */
    async guardarBinario(k, bytes) { await dadosCrus.guardar(k, await cofre.cifrarBinario(bytes)); },
    /** Os bytes guardados por guardarBinario, ou undefined (não há, ou não abre mais). Trancado: o erro sobe. */
    async lerBinario(k) {
      const v = await dadosCrus.ler(k);
      if (!cofre.ehCifradoBinario(v)) return undefined;
      try { return await cofre.decifrarBinario(v); } catch (e) { if (e && e.trancado) throw e; return undefined; }
    },
  };

  // ---------------------------------------------------------------------------
  // Os ajustes
  // ---------------------------------------------------------------------------
  const AJUSTES_PADRAO = Object.freeze({ seguranca: 'padrao', filtro: true, modeloNormal: '', modeloUltra: '', ultra: false, siteUltra: false, melhorar: true, continuo: true, tamanho: 'normal', pesquisa: 'on' });
  const PESQUISA = Object.freeze(['on', 'abertas', 'off']); // v0.114.0: a busca na internet: ligada, sem o Google ou desligada (como o config set-pesquisa)
  const modeloOk = (m) => m === '' || W.MODELO_OK.test(String(m));
  /** v0.107.0: o Ultra também pode ser um modelo de outra IA ("claude:NOME"; quem confere a IA e a chave é o web-servicos.js). */
  const escolhaOk = (v) => {
    const e = typeof v === 'string' && v.length <= 200 ? M.lerEscolha(v, () => true) : null;
    return e ? M.escreverEscolha(e.ia, e.modelo) : '';
  };
  /** O modelo guardado, quando ele é da chave do Gemini ('' = automático, ou um modelo de outra IA). */
  const doGemini = (v) => (W.MODELO_OK.test(v) ? v : '');
  /** O modelo dos pedidos curtos (melhorar, corrigir, uma pergunta só): o Flash escolhido, ou o mais novo da chave. */
  const rapidoDaChave = (escolhida) => (/^gemini-.*flash/.test(ajustes.modeloNormal) ? ajustes.modeloNormal : escolhida.normal);
  function normalizarAjustes(a) {
    const x = a && typeof a === 'object' ? a : {};
    return {
      seguranca: ['padrao', 'familia'].includes(x.seguranca) ? x.seguranca : 'padrao',
      filtro: x.filtro !== false,
      modeloNormal: modeloOk(x.modeloNormal) ? String(x.modeloNormal || '') : '',
      modeloUltra: escolhaOk(x.modeloUltra),
      ultra: x.ultra === true,
      siteUltra: x.siteUltra === true,
      melhorar: x.melhorar !== false,
      continuo: x.continuo !== false,
      tamanho: R.tamanhoValido(x.tamanho), // v0.107.0: curta, na medida ou completa
      pesquisa: PESQUISA.includes(x.pesquisa) ? x.pesquisa : 'on',
    };
  }
  let ajustes = { ...AJUSTES_PADRAO };
  /** Os ajustes guardados (trancado: o erro sobe). */
  async function carregarAjustes() {
    ajustes = normalizarAjustes(await dados.ler('ajustes'));
    return { ...ajustes };
  }
  /** Muda alguns ajustes e guarda (sem conseguir guardar, valem nesta página). */
  async function mudarAjustes(parcial) {
    const antes = ajustes;
    ajustes = normalizarAjustes({ ...ajustes, ...(parcial && typeof parcial === 'object' ? parcial : {}) });
    // mexer no Ultra, no modo contínuo ou na escolha do modelo é a pessoa pedindo outra tentativa: os de lado voltam
    if (['ultra', 'continuo', 'modeloNormal', 'modeloUltra'].some((k) => antes[k] !== ajustes[k])) esquecerPausados();
    try { await dados.guardar('ajustes', ajustes); } catch { /* trancado ou sem espaço: vale só nesta página */ }
    return { ...ajustes };
  }

  // ---------------------------------------------------------------------------
  // Os modelos que a chave enxerga (a lista do Google, guardada por 1 dia)
  // ---------------------------------------------------------------------------
  let escolha = null;
  // v0.96.0: a lista vem em páginas (como no Node, src/gemini.js listarModelos): segue o nextPageToken, no máximo 5.
  // Uma página que falha derruba a leitura inteira (uma lista pela metade avisaria sem razão que falta o Nano Banana 3)
  const PAGINA_OK = /^[A-Za-z0-9_.~=-]{1,512}$/;
  async function lerListaDeModelos(chave) {
    const todos = [];
    let pagina = '';
    for (let i = 0; i < 5; i++) {
      const url = `${W.API}/models?pageSize=1000${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`;
      const res = await fetch(url, { headers: { 'x-goog-api-key': chave }, redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
      const corpo = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error('lista'), { classe: W.classificarErro({ status: res.status, corpo, retryAfter: res.headers.get('retry-after') }) });
      if (corpo && Array.isArray(corpo.models)) todos.push(...corpo.models);
      pagina = corpo && typeof corpo.nextPageToken === 'string' && PAGINA_OK.test(corpo.nextPageToken) ? corpo.nextPageToken : '';
      if (!pagina) break;
    }
    return W.escolherModelos(todos);
  }
  async function modelos({ forcar = false } = {}) {
    if (escolha && !forcar) return escolha;
    const guardada = await dados.ler('modelos');
    // (a lista guardada por uma versão antes da 0.107.0 não tem os modelos de resposta: lê de novo)
    if (!forcar && guardada && guardada.escolha && Array.isArray(guardada.escolha.resposta) && Date.now() - guardada.em < 86400000) { escolha = guardada.escolha; return escolha; }
    try {
      escolha = await cofre.usarChave((chave) => lerListaDeModelos(chave));
      await dados.guardar('modelos', { em: Date.now(), escolha }).catch(() => {});
    } catch (e) {
      if (e && (e.semChave || e.trancado)) throw e;
      escolha = (guardada && guardada.escolha) || W.escolherModelos([]);
    }
    return escolha;
  }
  /** A lista guardada (sem pedir ao Google agora), para mostrar nos Ajustes. Trancado: o erro sobe. */
  async function escolhaGuardada() {
    if (escolha) return escolha;
    const guardada = await dados.ler('modelos');
    if (guardada && guardada.escolha) escolha = guardada.escolha;
    return escolha;
  }
  /** A lista que acabou de ser lida (ao guardar uma chave nova). */
  async function definirEscolha(nova) {
    escolha = nova;
    await dados.guardar('modelos', { em: Date.now(), escolha }).catch(() => {});
  }
  async function esquecerModelos() { escolha = null; await dados.apagar('modelos'); }

  // v0.108.0: a chave que não tem a pesquisa no Google (a grátis dos modelos novos): antes, cada pergunta com "hoje",
  // "preço" ou "notícia" gastava um pedido recusado (e mais um da cota) antes da resposta, com o mesmo aviso toda vez.
  // Agora o chat lembra da recusa (cifrada, no cofre) e não tenta sozinho por um dia; trocar a chave esquece.
  const ESPERA_DA_PESQUISA_MS = 24 * 60 * 60 * 1000;
  let pesquisaRecusadaEm = null; // null: ainda não leu do cofre
  async function pesquisaRecusadaRecente() {
    if (pesquisaRecusadaEm === null) {
      const r = await dados.ler('pesquisa').catch((e) => { if (e && e.trancado) throw e; return null; });
      pesquisaRecusadaEm = r && Number.isFinite(r.recusadaEm) ? r.recusadaEm : 0;
    }
    const passou = Date.now() - pesquisaRecusadaEm;
    return pesquisaRecusadaEm > 0 && passou >= 0 && passou < ESPERA_DA_PESQUISA_MS;
  }
  async function marcarPesquisaRecusada() {
    pesquisaRecusadaEm = Date.now();
    await dados.guardar('pesquisa', { recusadaEm: pesquisaRecusadaEm }).catch((e) => { if (e && e.trancado) throw e; });
  }
  async function esquecerPesquisaRecusada() {
    pesquisaRecusadaEm = 0;
    await dados.apagar('pesquisa').catch(() => {});
  }

  /**
   * v0.107.0: a pessoa começou a escrever ou a falar: o que a primeira mensagem esperaria fica pronto agora. A lista de
   * modelos é lida se venceu (vale por um dia), e um HEAD vazio, sem chave e sem nada da conversa, vai ao endereço da
   * resposta: ele abre a conexão e traz a licença (CORS) que o navegador pede antes do pedido de verdade e guarda por
   * uma hora. O Google responde 404 a ele, e é o esperado.
   */
  async function esquentar({ ultra = false } = {}) {
    try {
      const e = await cofre.estado();
      if (e.trancado) return;
      if (window.GeminiWebPesquisa) window.GeminiWebPesquisa.esquentar(); // v0.114.0: o código da busca, se já está no aparelho
      const OI = window.GeminiWebServicos;
      if (OI && await OI.esquentarOutraIa({ ultra })) return; // quem responde é outra IA: a conexão é com ela
      if (!e.guardada) return;
      const escolhida = await modelos();
      const modelo = ultra ? (doGemini(ajustes.modeloUltra) || escolhida.ultra) : (ajustes.modeloNormal || escolhida.normal);
      await fetch(W.enderecoDe(modelo), { method: 'HEAD', headers: { 'content-type': 'application/json', 'x-goog-api-key': '' }, redirect: 'error', referrerPolicy: 'no-referrer' });
    } catch { /* é só um adiantamento: o pedido de verdade diz o que houve */ }
  }

  /**
   * v0.88.0 (antes no web.js): confere uma chave com o Google (a lista de modelos) e guarda no cofre. Sem internet,
   * guarda sem conferir. @returns {Promise<{ conferida: boolean }>} recusada: o erro com `recusada` e a mensagem
   */
  async function guardarChave(texto) {
    const t = String(texto || '').trim();
    if (!W.CHAVE_OK.test(t)) throw Object.assign(new Error('Formato de chave inválido: confira se você copiou a chave completa do Google AI Studio (começa com AQ. ou AIza), sem espaços ou texto extra.'), { formato: true });
    let lista = null;
    try {
      lista = await lerListaDeModelos(t);
    } catch (e) {
      const c = e && e.classe;
      if (c && c.chaveRuim) throw Object.assign(new Error(`O Google recusou essa chave. ${c.mensagem}`), { recusada: true });
    }
    await cofre.guardarChave(t);
    await esquecerPesquisaRecusada(); // a chave nova pode ter a pesquisa (v0.108.0)
    if (lista) await definirEscolha(lista);
    return { conferida: Boolean(lista) };
  }

  // ---------------------------------------------------------------------------
  // Um pedido ao Gemini (streaming), e o gerar: repete o erro passageiro e continua a resposta cortada
  // ---------------------------------------------------------------------------
  // os pedidos (POST) vão sem cache: 'no-store'. O navegador nunca guarda a resposta de um POST, e com ele ligado ignorava
  // também a licença (CORS) que já tinha, pedindo outra ao Google antes de cada mensagem.
  // Os modelos que recusaram o nível de pensamento (o pedido vai de novo sem ele, e os seguintes já vão sem):
  const semPensar = new Set();
  // v0.107.0: os que recusaram outra parte do pedido (um Gemma pequeno não tem a instrução do sistema, as ferramentas ou a
  // visão): o Google diz qual, e o pedido vai de novo sem ela (como no terminal: src/gemini.js)
  const recusas = new Map(); // modelo -> Set de 'sistema', 'ferramentas', 'imagens', 'audios'
  const DA_MIDIA = ['imagens', 'audios']; // sem ela a resposta não serve: o `gerar` tenta antes outro modelo da chave
  const erroNaoRecebe = (modelo, o) => Object.assign(new Error('não recebe'), { naoRecebe: o, classe: { repetir: false, mensagem: M.avisoDoConserto(o, modelo) } });
  async function transmitir(pedido, aoTexto) {
    const { contents, modelo, ultra, sistema, sinal, imagem, esquema, ferramentas, fotos, audios, videos, nivel, aoUso, aoAviso, pesquisa = false, aoFontes = null, tirar = [] } = pedido;
    let corpo = W.montarPedido({ historico: contents, sistema, ultra, nivel, semPensar: semPensar.has(modelo), modelo, limites: (escolha && escolha.limites) || {}, seguranca: Seg.configDeSeguranca(ajustes.seguranca), imagem, esquema, ferramentas, fotos, audios, videos, pesquisa });
    for (const o of tirar) corpo = M.consertar(corpo, o);
    for (const o of recusas.get(modelo) || []) {
      const novo = M.consertar(corpo, o);
      if (DA_MIDIA.includes(o) && novo.contents.some((c, i) => c !== corpo.contents[i])) throw erroNaoRecebe(modelo, o);
      corpo = novo;
    }
    let res;
    try {
      res = await cofre.usarChave((chave) => fetch(W.enderecoDe(modelo), {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo),
        signal: sinal, redirect: 'error', referrerPolicy: 'no-referrer',
      }));
    } catch (e) {
      if (e && (e.semChave || e.trancado || (sinal && sinal.aborted))) throw e;
      throw Object.assign(new Error('rede'), { classe: { repetir: true, mensagem: 'sem conexão com o Gemini' } });
    }
    if (!res.ok) {
      const c = await res.json().catch(() => ({}));
      const frase = c && c.error && typeof c.error.message === 'string' ? c.error.message : '';
      if (res.status === 400 && corpo.generationConfig && corpo.generationConfig.thinkingConfig && /thinking/i.test(frase)) {
        semPensar.add(modelo);
        return transmitir(pedido, aoTexto);
      }
      const o = M.consertoDoPedido({ status: res.status, mensagem: frase }, corpo);
      if (o && !(recusas.get(modelo) || new Set()).has(o)) {
        if (!recusas.has(modelo)) recusas.set(modelo, new Set());
        recusas.get(modelo).add(o);
        if (DA_MIDIA.includes(o)) throw erroNaoRecebe(modelo, o);
        const aviso = M.avisoDoConserto(o, modelo);
        if (aviso && aoAviso) aoAviso(aviso);
        return transmitir(pedido, aoTexto);
      }
      throw Object.assign(new Error('http'), { classe: W.classificarErro({ status: res.status, corpo: c, retryAfter: res.headers.get('retry-after') }) });
    }
    const leitor = res.body.getReader();
    const dec = new TextDecoder();
    const sse = W.criarLeitorSSE();
    let fim = '';
    let bloqueio = '';
    let uso = null;
    const chamadas = []; // v0.96.0: as chamadas de ferramenta desta resposta (o criar_imagem do chat)
    const tratar = (eventos) => {
      for (const ev of eventos) {
        const p = W.partesDoEvento(ev);
        if (p.texto) aoTexto(p.texto);
        if (aoFontes && p.fontes) aoFontes(p.fontes, p.consultas); // v0.105.0: a pesquisa
        if (p.chamadas.length) chamadas.push(...p.chamadas);
        if (p.fim) fim = p.fim;
        if (p.bloqueio) bloqueio = p.bloqueio;
        if (p.uso) uso = p.uso;
      }
    };
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        tratar(sse.empurrar(dec.decode(value, { stream: true })));
      }
      tratar(sse.fim());
    } catch (e) {
      if (sinal && sinal.aborted) throw e;
      throw Object.assign(new Error('cortou'), { classe: { repetir: true, mensagem: 'a conexão caiu no meio da resposta' } });
    }
    if (aoUso) aoUso(modelo, R.lerUso(uso));
    return { fim, bloqueio, chamadas };
  }

  /** v0.102.0: o pedido leva algum som em Opus (num OGG), de um áudio ou de um vídeo? */
  const valoresDe = (m) => (m && typeof m.values === 'function' ? Array.from(m.values()) : []);
  const levaOpus = (audios, videos) => valoresDe(audios).some((x) => x && x.mimeType === 'audio/ogg')
    || valoresDe(videos).some((x) => x && x.som && x.som.mimeType === 'audio/ogg');

  const pausados = {}; // v0.84.0: modelo -> até quando (ms) não vale tentar de novo (o modo contínuo)
  const pausado = (m) => { const ate = pausados[m]; if (!ate) return false; if (ate > Date.now()) return true; delete pausados[m]; return false; };
  const modelosPausados = () => Object.keys(pausados).filter(pausado);
  // mexer no Ultra ou na escolha do modelo é a pessoa pedindo outra tentativa: os modelos de lado voltam
  function esquecerPausados() { for (const m of Object.keys(pausados)) delete pausados[m]; }
  /**
   * @returns {{ texto, modelo, aviso?, erro?, pendente?, passageiro?, grande?, parado?, semChave?, trancado?, chaveRuim? }}
   * `pendente`: dá para continuar (o que já veio fica em `texto`); `passageiro` (v0.89.0): o erro era dos que passam (a
   * rede, o Gemini ocupado) e as tentativas acabaram; `grande`: o JSON pedido (`esquema`) passou do tamanho. O que aparece aos pedaços (`aoVisivel`) sai sem a marca de encerrar
   * e, com `filtrar`, sem palavrão; `texto` guarda a resposta inteira (com a marca, que mantém a conversa encerrada).
   * `aoEstado(texto, { aviso })` recebe os avisos do caminho: repetindo e continuando (passageiros) e, com `aviso: true`,
   * a troca de modelo (o chat mostra como um alerta que fica na conversa). v0.88.0: `imagem` vai junto da última fala
   * (o quadro do design) e `esquema` pede a resposta em JSON (o design): um JSON cortado não continua — cada nova
   * tentativa recomeça do zero, e a resposta longa demais vira erro. v0.101.0: `fotos` (Map id -> { mimeType, data }):
   * as fotos da conversa que vão como imagem (as outras vão só pelo nome). v0.102.0: `audios` (o mesmo): os áudios que
   * vão como som; `videos` (Map id -> { quadros, som }): os vídeos que vão em quadros e som; e `aoRecusarAudio()`,
   * quando o Google recusa (400) um pedido com som em Opus: devolve { audios, videos } com o som em WAV (que está na
   * lista do Google), e o pedido vai de novo, uma vez. v0.107.0: `nivel` ('simples', 'normal' ou 'dificil', de
   * resposta-nucleo.js): quanto a IA pensa antes de escrever; `aoUso(modelo, { entrada, cache, saida, pensou })`, a cada
   * pedido que terminou. `esperas`: quanto espera antes de cada nova tentativa (o widget do Android espera pouco: quem
   * perguntou está olhando para a tela inicial, sem ver o "tentando de novo"); com elas, uma espera longa pedida pelo
   * Google vira o aviso na hora.
   */
  async function gerar({ base, sistema, ultra, filtrar, aoVisivel, aoEstado = () => {}, sinal, parcial = '', imagem = null, esquema = null, ferramentas = null, fotos = null, audios = null, videos = null, aoRecusarAudio = null, nivel = '', aoUso = null, pesquisa = false, aoFontes = null, esperas = null, doTurno = {} }) {
    const pausas = esperas || W.ESPERAS_MS;
    // as marcas do fim (encerrar e, v0.99.0, as do modo até terminar) saem do que aparece, em qualquer modo, como no agente
    const marcas = AT ? AT.criarFiltro() : Seg.criarFiltroDeMarca();
    const filtro = filtrar ? Seg.criarFiltro() : null;
    const mostrar = (t) => { const v = filtro ? filtro.empurrar(t) : t; if (v) aoVisivel(v); };
    const soltar = () => { mostrar(marcas.fim()); if (filtro) { const v = filtro.fim(); if (v) aoVisivel(v); } };
    // v0.105.0: outra IA escolhida no chat (Claude, GPT...; web-servicos.js) responde (sem a pesquisa do Google, que é do
    // Gemini). v0.107.0: com as fotos, os quadros dos vídeos e as ferramentas da conversa; o que ela não recebe (um
    // áudio, ou uma foto num modelo que não vê) é o Gemini que responde, se houver a chave dele. O Ultra pode ter a IA
    // dele: se ela não puder responder (sem crédito, a chave recusada), quem responde é a do Normal, pensando no máximo
    // (`doTurno`: o que vale também nas próximas rodadas de ferramenta deste turno)
    const OI = window.GeminiWebServicos;
    let doNormal = !ultra || doTurno.doNormal === true;
    while (OI && !imagem && !esquema) {
      let outra = null;
      try { outra = await OI.outraIa({ ultra: !doNormal }); } catch (e) { if (e && e.trancado) return { texto: parcial, erro: e.message, trancado: true }; }
      if (!outra) break;
      const livreOutra = ocupar();
      try {
        const est = await cofre.estado().catch(() => null);
        const r = await OI.gerarComOutraIa({
          outra, base: parcial ? W.pedidoParaContinuar(base, parcial) : base, sistema, sinal, ferramentas, fotos, videos, nivel, ultra, aoUso,
          podePassar: Boolean(est && est.guardada), aoTexto: (p) => mostrar(marcas.empurrar(p)), aoAviso: (t) => aoEstado(t, { aviso: true }),
        });
        if (r.passar) { aoEstado(r.passar, { aviso: true }); break; }
        if (r.naoPode && outra.soDoUltra && !doNormal) {
          aoEstado(`${r.erro} Usei o modelo do Normal, pensando no máximo.`, { aviso: true });
          doNormal = true;
          doTurno.doNormal = true;
          continue;
        }
        soltar();
        return { ...r, texto: parcial + (r.texto || ''), ...(r.erro ? { pendente: true } : {}) };
      } finally { livreOutra(); }
    }
    let escolhida;
    try { escolhida = await modelos(); } catch (e) { return { texto: parcial, erro: e.message, semChave: Boolean(e && e.semChave), trancado: Boolean(e && e.trancado) }; }
    let modelo = doNormal ? (ajustes.modeloNormal || escolhida.normal) : (doGemini(ajustes.modeloUltra) || escolhida.ultra);
    let texto = parcial;
    let aviso = '';
    let tentativas = 0;
    let continuacoes = 0;
    let voltas = 0;
    let trocouModelo = false;
    let trocouAudio = false; // v0.102.0: o som já foi de novo em WAV
    let semMidia = []; // v0.107.0: a foto ou o som que nenhum modelo da chave recebeu
    // v0.84.0: o modo contínuo — os modelos que já falharam neste pedido e quantas trocas houve
    const tentados = [];
    let trocas = 0;
    // o escolhido está de lado (a cota do dia dele acabou há pouco): começa direto por outro
    if (ajustes.continuo && pausado(modelo)) {
      const outro = GE.modelosDeReserva(escolhida.todos, modelo, { pular: [modelo, ...modelosPausados()] })[0];
      if (outro) { tentados.push(modelo); modelo = outro; }
    }
    const livre = ocupar(); // a trava espera a resposta terminar
    try {
      while (voltas++ < 30) {
        if (esquema) texto = ''; // o JSON recomeça inteiro (um pedaço de JSON não continua)
        const antes = texto.length;
        try {
          const r = await transmitir({ contents: texto ? W.pedidoParaContinuar(base, texto) : base, modelo, ultra, sistema, sinal, imagem, esquema, ferramentas, fotos, audios, videos, nivel, aoUso, aoAviso: (t) => aoEstado(t, { aviso: true }), pesquisa, aoFontes, tirar: semMidia }, (p) => {
            texto += p;
            mostrar(marcas.empurrar(p));
          });
          if (r.bloqueio) { soltar(); return { texto, modelo, erro: 'O pedido foi bloqueado pelo filtro de segurança. Escreva de outro jeito.' }; }
          if (W.FIM_BLOQUEADO.has(r.fim)) { soltar(); return { texto, modelo, erro: 'A resposta foi bloqueada pelo filtro de segurança.' }; }
          // v0.96.0: a IA pediu uma ferramenta (o criar_imagem do chat): quem chamou roda (perguntando antes) e pede de novo
          // com o resultado. Uma chamada pode vir sem texto nenhum: não é resposta vazia. Só quando o pedido ofereceu
          // ferramentas: uma chamada que vem sem elas (a última rodada, as outras páginas) não roda nada
          if (ferramentas && r.chamadas.length) { soltar(); return { texto, modelo, aviso, chamadas: r.chamadas }; }
          if (r.fim === 'MAX_TOKENS' && esquema && texto) { soltar(); return { texto: '', modelo, erro: 'A resposta ficou grande demais: peça uma mudança menor de cada vez.', grande: true }; }
          if (r.fim === 'MAX_TOKENS' || !r.fim) {
            if (!texto) throw Object.assign(new Error('vazio'), { classe: { repetir: true, mensagem: 'a resposta veio vazia' } });
            if (esquema) throw Object.assign(new Error('cortou'), { classe: { repetir: true, mensagem: 'a conexão cortou a resposta' } });
            if (continuacoes < W.MAX_CONTINUACOES) {
              continuacoes++;
              aoEstado(r.fim === 'MAX_TOKENS' ? 'A resposta é longa: continuando…' : 'A conexão cortou a resposta: continuando de onde parou…');
              continue;
            }
          }
          soltar();
          return { texto, modelo, aviso };
        } catch (e) {
          if (sinal && sinal.aborted) { soltar(); return { texto, modelo, parado: true }; }
          if (e && (e.semChave || e.trancado)) { soltar(); return { texto, modelo, erro: e.message, semChave: Boolean(e.semChave), trancado: Boolean(e.trancado) }; }
          const c = (e && e.classe) || { repetir: false, mensagem: String((e && e.message) || e) };
          // v0.107.0: o modelo escolhido não vê a foto (ou não ouve o som): quem responde esta mensagem é o de sempre da
          // chave, e a pessoa fica sabendo; sem outro (ou com o modo contínuo desligado), ela vai sem a foto
          if (e && e.naoRecebe && !semMidia.includes(e.naoRecebe)) {
            const outro = ajustes.continuo && trocas < 4 ? [escolhida.normal, ...GE.modelosDeReserva(escolhida.todos, modelo)].find((m) => m !== modelo && !pausado(m) && !(recusas.get(m) || new Set()).has(e.naoRecebe)) : '';
            if (outro) {
              trocas++;
              aviso = `${c.mensagem} Quem respondeu esta mensagem foi o ${M.nomeLegivel(outro)}.`;
              modelo = outro;
            } else {
              aviso = `${c.mensagem} ${e.naoRecebe === 'imagens' ? 'A foto não foi para ele' : 'O som não foi para ele'}: escolha outro modelo para isso.`;
              semMidia = [...semMidia, e.naoRecebe];
            }
            aoEstado(aviso, { aviso: true });
            continue;
          }
          // v0.105.0: o Google recusou o pedido COM a pesquisa (a chave grátis do Gemini 3 não tem a pesquisa): volta já,
          // sem trocar de modelo, e quem chamou pede de novo sem ela
          if (pesquisa && e && e.message === 'http' && !texto && !c.chaveRuim) { soltar(); return { texto, modelo, erro: c.mensagem, pesquisaRecusada: true }; }
          if (texto.length > antes) tentativas = 0; // andou: as tentativas recomeçam
          // v0.102.0: o Google recusou o pedido que levava som em Opus (a lista de formatos dele fala em "OGG Vorbis", não
          // em Opus): o mesmo pedido vai de novo, uma vez, com o som em WAV (que está na lista)
          if (c.status === 400 && aoRecusarAudio && !trocouAudio && levaOpus(audios, videos)) {
            trocouAudio = true;
            let emWav = null;
            try { emWav = await aoRecusarAudio(); } catch (e2) {
              if (e2 && e2.trancado) { soltar(); return { texto, modelo, erro: e2.message, trancado: true }; }
            }
            if (emWav) {
              if (emWav.audios) audios = emWav.audios;
              if (emWav.videos) videos = emWav.videos;
              aoEstado('O Google não aceitou o som em Opus: mandando de novo em WAV…');
              continue;
            }
          }
          // v0.84.0: o modo contínuo — a cota (do dia, do minuto, "limit: 0"), sem capacidade ou o modelo que sumiu: o
          // mesmo pedido segue em outro modelo da chave (o que já veio continua dali), e o que falhou fica de lado
          // (o "ocupado" passa antes pelas tentativas de sempre no mesmo modelo, como no terminal: costuma voltar logo)
          if (ajustes.continuo && GE.trocaDeModelo(c.tipo) && trocas < 4 && (c.tipo !== 'ocupado' || tentativas >= pausas.length)) {
            pausados[modelo] = GE.pausaDoModelo(c.tipo, { esperaMs: c.esperaMs });
            tentados.push(modelo);
            const outro = GE.modelosDeReserva(escolhida.todos, modelo, { pular: [...tentados, ...modelosPausados()] })[0];
            if (outro) {
              trocas++;
              // no Ultra, cair do pro para o modelo de sempre mantém o pensamento no máximo: o aviso diz isso
              aviso = ultra && (c.limiteZero || c.cotaDoDia) && outro === escolhida.normal
                ? (c.cotaDoDia
                  ? `A cota do dia do ${modelo} acabou: usei o ${outro}, pensando no máximo.`
                  : `O ${modelo} não tem cota na sua chave: usei o ${outro}, pensando no máximo.`)
                : GE.avisoDaTroca({ de: modelo, para: outro, tipo: c.tipo });
              aoEstado(aviso, { aviso: true });
              modelo = outro;
              tentativas = 0;
              continue;
            }
          }
          // v0.83.0: também quando a cota do dia do pro acaba (o plano grátis dá poucos pedidos por dia a ele)
          if ((c.limiteZero || c.cotaDoDia) && ultra && !texto && !trocouModelo && modelo !== escolhida.normal) {
            trocouModelo = true;
            aviso = c.cotaDoDia
              ? `A cota do dia do ${modelo} acabou: usei o ${escolhida.normal}, pensando no máximo.`
              : `O ${modelo} não tem cota na sua chave: usei o ${escolhida.normal}, pensando no máximo.`;
            modelo = escolhida.normal;
            aoEstado(aviso, { aviso: true });
            continue;
          }
          if (c.modeloSumiu && !texto && !trocouModelo) {
            trocouModelo = true;
            try { escolhida = await modelos({ forcar: true }); } catch { /* fica a de antes */ }
            modelo = doNormal ? escolhida.normal : escolhida.ultra;
            aoEstado(`O modelo escolhido não existe mais: usando o ${modelo}.`, { aviso: true });
            continue;
          }
          if (c.repetir && tentativas < pausas.length && !(esperas && c.esperaMs > 10000)) {
            const ms = c.esperaMs || pausas[tentativas];
            tentativas++;
            aoEstado(`${c.mensagem}: tentando de novo em ${Math.round(ms / 1000)} s (${tentativas}/${pausas.length})…`);
            await dormir(ms, sinal);
            if (sinal && sinal.aborted) { soltar(); return { texto, modelo, parado: true }; }
            continue;
          }
          soltar();
          return { texto, modelo, erro: c.mensagem, pendente: true, chaveRuim: Boolean(c.chaveRuim), passageiro: Boolean(c.repetir) };
        }
      }
      soltar();
      return { texto, modelo, erro: 'tentei muitas vezes e não terminou', pendente: true, passageiro: true };
    } finally {
      livre();
    }
  }

  // ---------------------------------------------------------------------------
  // v0.74.0: o "Melhorar o pedido" — um pedido curto ao modelo rápido, antes de ir para a IA que responde. Falhou ou
  // demorou: vai como a pessoa escreveu. O que vai é o original + o melhorado (melhorar-nucleo.js: vale o original).
  // Quem chama decide se melhora (o ajuste, o botão ✨ do chat); aqui só se vale a pena (melhorar-nucleo.js).
  // ---------------------------------------------------------------------------
  const PRAZO_MELHORAR_MS = 6000; // v0.104.0: era 15 s (melhorar nunca segura a resposta por muito tempo)
  /**
   * Um pedido curto ao modelo rápido (sem streaming; só se repete, sem demora, quando o modelo não aceita pensar tão
   * pouco): { texto, json }, { motivo } ou {} (parou, ou sem a chave). Trancado: o erro sobe. Quando foi o Google que
   * recusou, vão também o `status` e o `corpo` da resposta dele.
   */
  async function pedidoCurto(montar, sinal, prazoMs = PRAZO_MELHORAR_MS) {
    let escolhida;
    try { escolhida = await modelos(); } catch (e) { if (e && e.trancado) throw e; return { semChave: Boolean(e && e.semChave) }; }
    const modelo = rapidoDaChave(escolhida);
    if (!W.MODELO_OK.test(modelo)) return { motivo: 'nenhum modelo do Gemini disponível' };
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), prazoMs);
    const parar = () => ctrl.abort();
    if (sinal) sinal.addEventListener('abort', parar, { once: true });
    const livre = ocupar();
    try {
      const mandar = () => cofre.usarChave((chave) => fetch(`${W.API}/models/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave },
        body: JSON.stringify(montar({ modelo, seguranca: Seg.configDeSeguranca(ajustes.seguranca) })),
        signal: ctrl.signal, redirect: 'error', referrerPolicy: 'no-referrer',
      }));
      let res = await mandar();
      for (let vez = 0; vez < 2 && res.status === 400; vez++) {
        const c = await res.json().catch(() => null);
        if (!Mel.menosPensamento({ status: 400, mensagem: c && c.error && c.error.message, modelo })) break;
        res = await mandar();
      }
      if (!res.ok) return { motivo: res.status === 429 ? 'a cota da chave acabou por agora' : `o Gemini respondeu com erro (HTTP ${res.status})`, status: res.status, corpo: await res.json().catch(() => null) };
      const json = await res.json();
      return { texto: Mel.textoDaResposta(json), json };
    } catch (e) {
      if (sinal && sinal.aborted) return { parado: true };
      if (e && e.trancado) throw e;
      if (e && e.semChave) return { semChave: true };
      return { motivo: ctrl.signal.aborted ? 'demorou demais' : 'sem conexão com o Gemini' };
    } finally {
      clearTimeout(prazo);
      livre();
      if (sinal) sinal.removeEventListener('abort', parar);
    }
  }
  /** v0.107.0: a pergunta curta do aprender sozinha (web-aprender.js): { texto }, { motivo }, { semChave } ou { parado }. */
  const perguntaCurta = pedidoCurto;
  /**
   * v0.114.0: a pesquisa do Google num pedido curto à parte, para a ferramenta "pesquisar" (quando quem responde é outra IA, no
   * modo até terminar, ou quando a própria IA resolve procurar). `corpo`: o corpoDoGoogle de src/pesquisa.js.
   * @returns {Promise<{ json: object } | { motivo: string }>} o motivo vazio: não há chave (vão as fontes abertas, sem explicar)
   */
  const PRAZO_GOOGLE_MS = 25000;
  const SEM_A_PESQUISA = 'a sua chave do Gemini não tem a pesquisa do Google';
  async function pesquisarNoGoogle(consulta, corpo, sinal) {
    if (!(await cofre.estado()).guardada) return { motivo: '' };
    if (await pesquisaRecusadaRecente()) return { motivo: SEM_A_PESQUISA };
    const r = await pedidoCurto(({ modelo, seguranca }) => corpo({ consulta, seguranca, pensamento: Mel.pensamentoMinimo(modelo) }), sinal, PRAZO_GOOGLE_MS);
    if (r.json) return { json: r.json };
    if (!r.status) return { motivo: r.motivo || '' };
    // uma recusa por minuto, o Gemini ocupado ou uma chave ruim não dizem que ela não tem a pesquisa
    const erro = GE.lerErro({ status: r.status, corpo: r.corpo });
    if (erro.trocarChave || ['ocupado', 'cota-do-minuto'].includes(erro.tipo)) return { motivo: r.motivo };
    await marcarPesquisaRecusada();
    return { motivo: `${SEM_A_PESQUISA} (${r.motivo})` };
  }
  async function melhorarPedido(texto, sinal) {
    if (!Mel.precisaMelhorar(texto)) return {};
    let r;
    try { r = await pedidoCurto((o) => Mel.montarCorpo({ texto, ...o }), sinal); } catch { return {}; } // trancado: a conversa diz
    if (typeof r.texto !== 'string') return r.semChave ? {} : r;
    const melhorado = Mel.lerMelhorado(r.texto, texto);
    return melhorado ? { melhorado } : {};
  }
  /** v0.105.0: "Corrigir a escrita": { texto, n, trocas }, { igual: true } ou { motivo, chave? } (lerCorrigido confere). */
  async function corrigirTexto(texto, sinal) {
    const problema = Mel.problemaParaCorrigir(texto);
    if (problema) return { motivo: problema };
    const r = await pedidoCurto((o) => Mel.montarCorpoDaCorrecao({ texto, ...o }), sinal, Mel.prazoDaCorrecao(texto));
    if (r.semChave) return { motivo: 'cole a chave do Gemini primeiro', chave: true };
    if (typeof r.texto !== 'string') return { motivo: r.motivo || 'parado' };
    return Mel.lerCorrigido(r.texto, texto);
  }

  /**
   * v0.105.0: uma pergunta só ao Gemini, sem ferramentas (o nó "Agente (IA)" das automações da versão web e a ajuda da
   * IA no editor, que pede a resposta em JSON). Devolve { texto } ou { erro }; trancado sobe. A instrução padrão diz que
   * ninguém está olhando e que a IA não mexe em nada.
   */
  async function perguntarUmaVez(pedido, sinal, { sistema = '', emJson = false, anexos = [], longo = false } = {}) {
    let escolhida;
    try { escolhida = await modelos(); } catch (e) {
      if (e && e.trancado) throw e;
      return { erro: e && e.semChave ? 'cole a chave do Gemini primeiro (página Chaves)' : 'sem conexão com o Gemini' };
    }
    // (pode levar um áudio e pedir a resposta em JSON: um modelo aberto da lista não faz isso)
    const modelo = /^gemini-/.test(ajustes.modeloNormal) ? ajustes.modeloNormal : escolhida.normal;
    if (!W.MODELO_OK.test(modelo)) return { erro: 'nenhum modelo do Gemini disponível' };
    const seguranca = Seg.configDeSeguranca(ajustes.seguranca);
    const corpo = {
      systemInstruction: { parts: [{ text: sistema || `Você responde dentro de uma automação do gemini-code, sem ninguém olhando: responda direto ao pedido, em português do Brasil, sem perguntas de volta. Você não mexe em nada (não há ferramentas). ${Mel.ESCRITA}` }] },
      // v0.105.0: anexos (o som de um trecho, no editor de vídeo e áudio) vão junto, inteiros, como dados
      contents: [{ role: 'user', parts: [{ text: String(pedido || '').slice(0, emJson || longo ? 120000 : 8000) }, ...(Array.isArray(anexos) ? anexos : []).slice(0, 4).map((a) => ({ inlineData: { mimeType: a.mimeType, data: a.data } }))] }],
      ...(emJson ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
      ...(Array.isArray(seguranca) && seguranca.length ? { safetySettings: seguranca } : {}),
    };
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), anexos && anexos.length ? 240000 : 90000);
    const parar = () => ctrl.abort();
    if (sinal) { if (sinal.aborted) ctrl.abort(); else sinal.addEventListener('abort', parar, { once: true }); }
    try {
      const res = await cofre.usarChave((chave) => fetch(`${W.API}/models/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo),
        signal: ctrl.signal, redirect: 'error', referrerPolicy: 'no-referrer',
      }));
      if (!res.ok) return { erro: res.status === 429 ? 'a cota da chave acabou por agora' : `o Gemini respondeu com erro (HTTP ${res.status})` };
      return { texto: Mel.textoDaResposta(await res.json()) || '' };
    } catch (e) {
      if (e && e.trancado) throw e;
      if (sinal && sinal.aborted) return { erro: 'parado' };
      return { erro: ctrl.signal.aborted ? 'o Gemini demorou demais' : 'sem conexão com o Gemini' };
    } finally {
      clearTimeout(prazo);
      if (sinal) sinal.removeEventListener('abort', parar);
    }
  }

  // ---------------------------------------------------------------------------
  // v0.108.0: a voz da IA (a ferramenta "audio" do site): o texto vira um WAV pelo modelo de voz que a chave tem (o
  // melhor primeiro; o que não existe na chave, o próximo). A chave vai só no cabeçalho. @returns {{ bytes, segundos,
  // modelo }} ou { erro } (o que a IA conta à pessoa)
  // ---------------------------------------------------------------------------
  const VOZES_CONHECIDAS = Object.freeze(['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts']);
  async function falar({ texto, voz = '', estilo = '' } = {}, sinal) {
    let corpo;
    try { corpo = W.pedidoDeFala({ texto, voz, estilo }); } catch (e) { return { erro: e.message }; }
    let lista;
    try {
      lista = (await modelos()).vozes;
      // a lista guardada de antes da v0.108.0 não tem as vozes: lê de novo uma vez
      if (lista === undefined) lista = (await modelos({ forcar: true })).vozes;
    } catch (e) {
      if (e && e.trancado) throw e;
      return { erro: e && e.semChave ? 'cole a chave do Gemini primeiro (página Chaves)' : 'sem conexão com o Gemini' };
    }
    if (Array.isArray(lista) && !lista.length) return { erro: 'a sua chave do Gemini não tem nenhum modelo de voz (texto para fala) agora' };
    const candidatos = (Array.isArray(lista) ? lista : VOZES_CONHECIDAS).filter((m) => W.MODELO_OK.test(m)).slice(0, 3);
    let ultimo = 'o Gemini não devolveu a fala';
    for (const modelo of candidatos) {
      const ctrl = new AbortController();
      const prazo = setTimeout(() => ctrl.abort(), 180000);
      const parar = () => ctrl.abort();
      if (sinal) { if (sinal.aborted) ctrl.abort(); else sinal.addEventListener('abort', parar, { once: true }); }
      try {
        const res = await cofre.usarChave((chave) => fetch(`${W.API}/models/${encodeURIComponent(modelo)}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo),
          signal: ctrl.signal, redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
        }));
        if (res.ok) {
          const f = W.falaDaResposta(await res.json().catch(() => null));
          if (f) return { ...f, modelo };
          ultimo = 'o Gemini respondeu, mas sem um som que eu reconheça';
          continue;
        }
        const erro = await res.json().catch(() => ({}));
        const c = W.classificarErro({ status: res.status, corpo: erro, retryAfter: res.headers.get('retry-after') });
        // o modelo que a chave não tem (404) ou que recusou o pedido (400): tenta o próximo; a cota e a chave, não
        if (res.status === 429) return { erro: `a cota de voz da sua chave acabou por agora (na chave grátis os modelos de voz podem ter pouca cota ou nenhuma): ${c.mensagem}` };
        if (res.status === 401 || res.status === 403) return { erro: `o Google recusou o pedido de voz com esta chave: ${c.mensagem}` };
        ultimo = `o modelo de voz respondeu com erro (HTTP ${res.status})`;
      } catch (e) {
        if (e && e.trancado) throw e;
        if (sinal && sinal.aborted) return { erro: 'parado' };
        return { erro: ctrl.signal.aborted ? 'o Gemini demorou demais para falar' : 'sem conexão com o Gemini' };
      } finally {
        clearTimeout(prazo);
        if (sinal) sinal.removeEventListener('abort', parar);
      }
    }
    return { erro: ultimo };
  }

  // ---------------------------------------------------------------------------
  // v0.105.0: a voz ao vivo — um token de uso único e curto para o WebSocket da Live API, pedido com a chave no
  // cabeçalho (a chave nunca vai para a página nem para a URL), e o modelo ao vivo que a chave tem.
  // ---------------------------------------------------------------------------
  async function tokenAoVivo() {
    if (!AV) throw Object.assign(new Error('a voz ao vivo não abriu nesta página'), { status: 400 });
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), 15000);
    try {
      return await cofre.usarChave(async (chave) => {
        const todos = [];
        let pagina = '';
        for (let i = 0; i < 5; i++) {
          const res = await fetch(`${W.API}/models?pageSize=1000${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`, {
            headers: { 'x-goog-api-key': chave }, signal: ctrl.signal, redirect: 'error',
            referrerPolicy: 'no-referrer', cache: 'no-store',
          });
          const corpo = await res.json().catch(() => ({}));
          if (!res.ok) throw Object.assign(new Error(W.classificarErro({ status: res.status, corpo }).mensagem), { status: 502 });
          if (corpo && Array.isArray(corpo.models)) todos.push(...corpo.models);
          pagina = corpo && typeof corpo.nextPageToken === 'string' && PAGINA_OK.test(corpo.nextPageToken) ? corpo.nextPageToken : '';
          if (!pagina) break;
        }
        // Nunca presumir preço: o núcleo só escolhe o modelo gratuito conhecido.
        const modelo = AV.escolherModeloAoVivo(todos);
        if (!modelo) throw Object.assign(new Error('a sua chave não tem um modelo de voz ao vivo elegível ao Free Tier; modelos pagos ficam bloqueados'), { status: 400 });
        for (const versao of AV.VERSOES) {
          const raiz = W.API.replace(/\/v1beta$/, `/${versao}`);
          const res = await fetch(`${raiz}/auth_tokens`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': chave },
            body: JSON.stringify(AV.pedidoDeToken()), signal: ctrl.signal,
            redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
          });
          const corpo = await res.json().catch(() => ({}));
          if (res.ok && corpo && typeof corpo.name === 'string' && AV.TOKEN_OK.test(corpo.name)) return { token: corpo.name, modelo, versao };
          const mensagem = res.ok ? 'o Google não mandou um token válido' : W.classificarErro({ status: res.status, corpo }).mensagem;
          if (res.status !== 404) throw Object.assign(new Error(mensagem), { status: 502 });
        }
        throw Object.assign(new Error('o Google não oferece o endereço de token necessário para esta versão da Live API'), { status: 502 });
      });
    } catch (e) {
      if (e && (e.trancado || e.semChave)) throw e;
      if (ctrl.signal.aborted) throw Object.assign(new Error('a preparação da voz ao vivo excedeu 15 segundos; tente novamente'), { status: 504 });
      throw e;
    } finally {
      clearTimeout(prazo);
    }
  }
  // ---------------------------------------------------------------------------
  // v0.96.0: criar uma imagem (o Nano Banana 3, ou o melhor que a chave tem; o plano vem pronto da pergunta: o que a
  // pessoa aprovou é o que roda). Um pedido só, sem streaming, com prazo e o "Parar". Sem resposta (a rede caiu, o
  // prazo, o Parar), NUNCA repete sozinho: o pedido pode ter chegado ao Google, que pode ter feito (e cobrado) a foto.
  // Um modelo que não pode agora (a cota, ocupado, saiu do ar) passa para um reserva do plano (o mesmo tamanho, a
  // mesma proporção e o mesmo fundo, sem custar mais; no máximo 3 modelos), e o aviso só depois que ele fez a foto.
  // ---------------------------------------------------------------------------
  const PRAZO_IMAGEM_MS = 5 * 60 * 1000;
  const MAX_RESPOSTA_IMAGEM = 64 * 1024 * 1024; // o JSON inteiro (a foto em base64): uma 4K fica bem abaixo
  const LOGS_DO_AI_STUDIO = 'https://aistudio.google.com/logs';
  const TALVEZ_COBRADA = 'O pedido pode ter chegado ao Google, que pode ter feito (e cobrado) a imagem mesmo assim: antes de pedir de novo, '
    + `confira na página de registros do Google AI Studio (${LOGS_DO_AI_STUDIO}).`;
  /** O corpo da resposta, no máximo `max` bytes (passou: erro `grande`), como JSON. */
  async function jsonComTeto(res, max) {
    const leitor = res.body.getReader();
    const pedacos = [];
    let total = 0;
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.length;
      if (total > max) {
        try { await leitor.cancel(); } catch { /* já fechou */ }
        throw Object.assign(new Error('grande'), { grande: true });
      }
      pedacos.push(value);
    }
    const tudo = new Uint8Array(total);
    let pos = 0;
    for (const p of pedacos) { tudo.set(p, pos); pos += p.length; }
    return JSON.parse(new TextDecoder().decode(tudo));
  }
  function deBase64(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /**
   * Um modelo, uma tentativa. @returns {{ bytes, tipo } | { erro, trocar?, motivo?, chaveRuim?, semChave?, trancado? } | { parado: true }}
   * `trocar`: o erro é dos que outro modelo resolve (GE.trocaDeModelo).
   */
  async function umaImagem(plano, descricao, sinal, imagens) {
    if (!I.MODELO_DE_IMAGEM_OK.test(plano.modelo)) return { erro: 'nome de modelo de imagem inválido' };
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), PRAZO_IMAGEM_MS);
    const parar = () => ctrl.abort();
    if (sinal) { if (sinal.aborted) ctrl.abort(); else sinal.addEventListener('abort', parar, { once: true }); }
    const semResposta = () => (sinal && sinal.aborted ? { parado: true }
      : { erro: ctrl.signal.aborted
        ? `o ${plano.nome} levou mais de 5 minutos e a conexão foi encerrada sem a imagem (fotos 4K pensando no máximo podem demorar assim: tente 2K ou sem a qualidade máxima). ${TALVEZ_COBRADA}`
        : `a conexão caiu antes da imagem chegar. ${TALVEZ_COBRADA}` });
    try {
      let res;
      try {
        res = await cofre.usarChave((chave) => fetch(`${W.API}/models/${encodeURIComponent(plano.modelo)}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(I.corpoDoPedido(plano, descricao, imagens)),
          signal: ctrl.signal, redirect: 'error', referrerPolicy: 'no-referrer',
        }));
      } catch (e) {
        if (e && (e.semChave || e.trancado)) return { erro: e.message, semChave: Boolean(e.semChave), trancado: Boolean(e.trancado) };
        return semResposta();
      }
      if (!res.ok) {
        const corpo = await res.json().catch(() => ({}));
        const c = W.classificarErro({ status: res.status, corpo, retryAfter: res.headers.get('retry-after') });
        return { erro: c.mensagem, trocar: GE.trocaDeModelo(c.tipo), motivo: c.tipo || '', chaveRuim: Boolean(c.chaveRuim) };
      }
      let data;
      try { data = await jsonComTeto(res, MAX_RESPOSTA_IMAGEM); } catch (e) {
        if (e && e.grande) return { erro: 'a resposta do Google passou do tamanho que esta página aceita' };
        return semResposta();
      }
      const parte = I.imagemFinal(I.partesDaResposta(data));
      if (!parte) return { erro: I.semImagem(data) };
      let bytes;
      try { bytes = deBase64(parte.inlineData.data); } catch { return { erro: 'a imagem veio estragada do Google' }; }
      const tipo = I.tipoDaImagem(bytes);
      if (!tipo) return { erro: 'o Google mandou algo que não é uma imagem PNG, JPEG ou WebP' };
      return { bytes, tipo };
    } finally {
      clearTimeout(prazo);
      if (sinal) sinal.removeEventListener('abort', parar);
    }
  }
  /**
   * @param {{ plano, descricao: string, sinal?: AbortSignal, imagens?: Array<{ inlineData: { mimeType, data } }> }} o
   *   `plano` (I.planoAutomatico, com `reservas`); v0.101.0: `imagens`, as fotos da pessoa que vão antes da descrição
   *   (é assim que se pede para mudar uma foto), as mesmas em cada modelo tentado
   * @returns {Promise<{ bytes: Uint8Array, tipo, modelo, nome, tamanho, aspecto, avisos: string[] } | { erro, semChave?, trancado?, chaveRuim? } | { parado: true }>}
   */
  async function criarImagem({ plano, descricao, sinal, imagens = [] }) {
    if (!I) return { erro: 'esta página não tem o núcleo da foto' };
    const tentativas = [plano, ...(ajustes.continuo ? (plano.reservas || []) : [])].slice(0, I.MAX_TENTATIVAS_IMAGEM);
    const tentados = [];
    let motivo = '';
    let ultimo = null;
    const livre = ocupar(); // a trava espera a foto chegar
    try {
      for (const t of tentativas) {
        const r = await umaImagem(t, descricao, sinal, imagens);
        if (r.bytes) {
          const avisos = [...(t.avisos || [])];
          // o aviso só depois que o reserva DEU a foto, com todos os que não puderam
          if (tentados.length) avisos.push(I.avisoDaReserva(tentados, motivo, t.nome));
          return { bytes: r.bytes, tipo: r.tipo, modelo: t.modelo, nome: t.nome, tamanho: t.tamanho, aspecto: t.aspecto, avisos };
        }
        if (r.parado) return { parado: true };
        ultimo = r;
        tentados.push(t.nome);
        if (!r.trocar) break;
        motivo = r.motivo;
      }
      const tentou = tentados.length > 1 ? ` (tentei: ${tentados.join(', ')})` : '';
      return { erro: `${ultimo.erro}${tentou}`, ...(ultimo.semChave ? { semChave: true } : {}), ...(ultimo.trancado ? { trancado: true } : {}), ...(ultimo.chaveRuim ? { chaveRuim: true } : {}) };
    } finally {
      livre();
    }
  }

  // ---------------------------------------------------------------------------
  // A trava (v0.74.0; v0.88.0: a mesma em todas as páginas). Com a senha do app, nada abre antes dela; destrancar cria
  // a sessão desta aba (as outras páginas da aba abrem sem pedir de novo). Tranca sozinha depois de 15 minutos sem uso
  // (só esta aba), nunca no meio de uma resposta; o "Trancar" tranca todas as abas (BroadcastChannel).
  // ---------------------------------------------------------------------------
  const TRANCAR_DEPOIS_MS = 15 * 60 * 1000;
  let ultimoUso = Date.now();
  let ultimoToque = 0;
  let ocupacoes = 0;
  let errosDaSenha = 0;
  let esperarAte = 0;
  const ouvintes = new Set();
  function avisar(ev) {
    for (const f of [...ouvintes]) { try { f(ev); } catch { /* um ouvinte com erro não para os outros */ } }
  }
  /** `fn({ tipo: 'trancado'|'aberto'|'apagado', motivo? })`. @returns {() => void} para de ouvir */
  function aoMudar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
  const canal = typeof window.BroadcastChannel === 'function' ? new window.BroadcastChannel('gemini-code-web') : null;
  function usou() {
    ultimoUso = Date.now();
    // a sessão desta aba vale mais 15 minutos (no máximo uma gravação por minuto)
    if (ultimoUso - ultimoToque > 60000) { ultimoToque = ultimoUso; cofre.tocarSessao().catch(() => {}); }
  }
  for (const nome of ['pointerdown', 'keydown', 'input']) window.addEventListener(nome, usou, { capture: true, passive: true });
  /** Enquanto uma resposta chega, a trava espera. @returns {() => void} o fim (chamar uma vez) */
  function ocupar() {
    ocupacoes++;
    let feito = false;
    return () => { if (feito) return; feito = true; ocupacoes--; usou(); };
  }
  /** Tranca: `todas` (o botão Trancar) acaba a sessão de todas as abas; sem ela, só a desta. */
  async function trancar({ todas = true, motivo = '' } = {}) {
    const trancou = await cofre.trancar({ todas }).catch(() => false);
    if (!trancou) return false;
    escolha = null;
    if (todas && canal) canal.postMessage({ tipo: 'trancar' });
    avisar({ tipo: 'trancado', motivo });
    return true;
  }
  async function talvezTrancar() {
    if (ocupacoes > 0) { ultimoUso = Date.now(); return; } // nunca no meio de uma resposta
    if (Date.now() - ultimoUso < TRANCAR_DEPOIS_MS) return;
    const e = await cofre.estado().catch(() => null);
    if (e && e.comSenha && !e.trancado) await trancar({ todas: false, motivo: 'Trancado depois de 15 minutos sem uso.' });
  }
  setInterval(talvezTrancar, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') talvezTrancar(); });
  if (canal) {
    canal.onmessage = (ev) => {
      const d = ev && ev.data;
      if (!d || typeof d !== 'object') return;
      // outra aba trancou (ou apagou tudo): esta esquece a chave dos dados agora
      if (d.tipo === 'trancar' || d.tipo === 'apagado') {
        cofre.esquecer();
        escolha = null;
        avisar(d.tipo === 'trancar' ? { tipo: 'trancado', motivo: 'Trancado em outra aba.' } : { tipo: 'apagado' });
      }
    };
  }
  /**
   * Destranca com a senha do app. Cada erro espera mais (até 30 s): adivinhar a senha pela tela fica lento.
   * @returns {Promise<{ ok: boolean, espera?: number }>} `espera`: os segundos até a próxima tentativa
   */
  async function destrancar(senha) {
    if (Date.now() < esperarAte) return { ok: false, espera: Math.ceil((esperarAte - Date.now()) / 1000) };
    let ok;
    try { ok = await cofre.destrancar(senha); } catch { ok = false; }
    if (!ok) {
      errosDaSenha++;
      const espera = Math.min(30, 2 ** (errosDaSenha - 1));
      esperarAte = Date.now() + espera * 1000;
      return { ok: false, espera };
    }
    errosDaSenha = 0;
    esperarAte = 0;
    usou();
    avisar({ tipo: 'aberto' });
    return { ok: true };
  }
  /** Depois de pôr a senha (já destrancado): conta como uso. */
  function abriu() { errosDaSenha = 0; esperarAte = 0; usou(); }
  /**
   * Apaga o cofre e tudo o que ele cifrava (a loja "dados" inteira). `tudo` (o "Apagar tudo" dos Ajustes) também
   * apaga o que as páginas guardam sem o cofre (os cartões do estudo, as partidas, as músicas): o armazenamento deste
   * endereço inteiro. O "Esqueci a senha" não mexe nesses (eles não dependem da senha).
   */
  async function apagarTudo({ tudo = false } = {}) {
    await cofre.apagarTudo().catch(() => {});
    await dadosCrus.limpar().catch(() => {});
    try { await window.caches.delete('gemini-code-recebido'); } catch { /* sem o cache */ } // o que outro app mandou e ainda esperava (receber-sw.js)
    escolha = null;
    esquecerPausados();
    ajustes = { ...AJUSTES_PADRAO };
    if (tudo) {
      try { window.localStorage.clear(); } catch { /* sem armazenamento */ }
      try { window.sessionStorage.clear(); } catch { /* sem armazenamento */ }
    }
    if (canal) canal.postMessage({ tipo: 'apagado' });
    avisar({ tipo: 'apagado' });
  }

  window.GeminiWebBase = Object.freeze({
    cofre, dados, op,
    AJUSTES_PADRAO, normalizarAjustes, carregarAjustes, mudarAjustes, ajustes: () => ({ ...ajustes }),
    pesquisaRecusadaRecente, marcarPesquisaRecusada, esquecerPesquisaRecusada, ESPERA_DA_PESQUISA_MS, pesquisarNoGoogle, falar, VOZES_CONHECIDAS,
    modelos, escolhaAtual: () => escolha, escolhaGuardada, definirEscolha, esquecerModelos, lerListaDeModelos, guardarChave,
    gerar, perguntaCurta, melhorarPedido, corrigirTexto, tokenAoVivo, perguntarUmaVez, esquecerPausados, criarImagem, esquentar,
    TRANCAR_DEPOIS_MS, aoMudar, ocupar, trancar, destrancar, abriu, apagarTudo, usou,
  });
})();
