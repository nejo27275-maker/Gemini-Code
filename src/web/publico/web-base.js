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
  const GE = window.GeminiErros; // v0.84.0: o modo contínuo (trocaDeModelo, pausaDoModelo, modelosDeReserva, avisoDaTroca)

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
      if (cofre.ehCifrado(v)) {
        try { return await cofre.decifrar(v); } catch (e) { if (e && e.trancado) throw e; return undefined; }
      }
      await dados.guardar(k, v).catch(() => {});
      return v;
    },
    /** Guarda cifrado. Trancado ou sem espaço: o erro sobe (quem chamou decide se avisa). */
    async guardar(k, v) { await dadosCrus.guardar(k, await cofre.cifrar(v)); },
    apagar: (k) => dadosCrus.apagar(k),
  };

  // ---------------------------------------------------------------------------
  // Os ajustes
  // ---------------------------------------------------------------------------
  const AJUSTES_PADRAO = Object.freeze({ seguranca: 'padrao', filtro: true, modeloNormal: '', modeloUltra: '', ultra: false, siteUltra: false, melhorar: true, continuo: true });
  const modeloOk = (m) => m === '' || W.MODELO_OK.test(String(m));
  function normalizarAjustes(a) {
    const x = a && typeof a === 'object' ? a : {};
    return {
      seguranca: ['padrao', 'familia'].includes(x.seguranca) ? x.seguranca : 'padrao',
      filtro: x.filtro !== false,
      modeloNormal: modeloOk(x.modeloNormal) ? String(x.modeloNormal || '') : '',
      modeloUltra: modeloOk(x.modeloUltra) ? String(x.modeloUltra || '') : '',
      ultra: x.ultra === true,
      siteUltra: x.siteUltra === true,
      melhorar: x.melhorar !== false,
      continuo: x.continuo !== false,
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
  async function lerListaDeModelos(chave) {
    const res = await fetch(`${W.API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': chave }, redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
    const corpo = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error('lista'), { classe: W.classificarErro({ status: res.status, corpo, retryAfter: res.headers.get('retry-after') }) });
    return W.escolherModelos(corpo.models);
  }
  async function modelos({ forcar = false } = {}) {
    if (escolha && !forcar) return escolha;
    const guardada = await dados.ler('modelos');
    if (!forcar && guardada && guardada.escolha && Date.now() - guardada.em < 86400000) { escolha = guardada.escolha; return escolha; }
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
    if (lista) await definirEscolha(lista);
    return { conferida: Boolean(lista) };
  }

  // ---------------------------------------------------------------------------
  // Um pedido ao Gemini (streaming), e o gerar: repete o erro passageiro e continua a resposta cortada
  // ---------------------------------------------------------------------------
  async function transmitir({ contents, modelo, ultra, sistema, sinal, imagem, esquema }, aoTexto) {
    const corpo = W.montarPedido({ historico: contents, sistema, ultra, modelo, limites: (escolha && escolha.limites) || {}, seguranca: Seg.configDeSeguranca(ajustes.seguranca), imagem, esquema });
    let res;
    try {
      res = await cofre.usarChave((chave) => fetch(W.enderecoDe(modelo), {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo),
        signal: sinal, redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
      }));
    } catch (e) {
      if (e && (e.semChave || e.trancado || (sinal && sinal.aborted))) throw e;
      throw Object.assign(new Error('rede'), { classe: { repetir: true, mensagem: 'sem conexão com o Gemini' } });
    }
    if (!res.ok) {
      const c = await res.json().catch(() => ({}));
      throw Object.assign(new Error('http'), { classe: W.classificarErro({ status: res.status, corpo: c, retryAfter: res.headers.get('retry-after') }) });
    }
    const leitor = res.body.getReader();
    const dec = new TextDecoder();
    const sse = W.criarLeitorSSE();
    let fim = '';
    let bloqueio = '';
    const tratar = (eventos) => {
      for (const ev of eventos) {
        const p = W.partesDoEvento(ev);
        if (p.texto) aoTexto(p.texto);
        if (p.fim) fim = p.fim;
        if (p.bloqueio) bloqueio = p.bloqueio;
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
    return { fim, bloqueio };
  }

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
   * tentativa recomeça do zero, e a resposta longa demais vira erro.
   */
  async function gerar({ base, sistema, ultra, filtrar, aoVisivel, aoEstado = () => {}, sinal, parcial = '', imagem = null, esquema = null }) {
    let escolhida;
    try { escolhida = await modelos(); } catch (e) { return { texto: parcial, erro: e.message, semChave: Boolean(e && e.semChave), trancado: Boolean(e && e.trancado) }; }
    let modelo = ultra ? (ajustes.modeloUltra || escolhida.ultra) : (ajustes.modeloNormal || escolhida.normal);
    const marcas = Seg.criarFiltroDeMarca();
    const filtro = filtrar ? Seg.criarFiltro() : null;
    const mostrar = (t) => { const v = filtro ? filtro.empurrar(t) : t; if (v) aoVisivel(v); };
    const soltar = () => { mostrar(marcas.fim()); if (filtro) { const v = filtro.fim(); if (v) aoVisivel(v); } };
    let texto = parcial;
    let aviso = '';
    let tentativas = 0;
    let continuacoes = 0;
    let voltas = 0;
    let trocouModelo = false;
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
          const r = await transmitir({ contents: texto ? W.pedidoParaContinuar(base, texto) : base, modelo, ultra, sistema, sinal, imagem, esquema }, (p) => {
            texto += p;
            mostrar(marcas.empurrar(p));
          });
          if (r.bloqueio) { soltar(); return { texto, modelo, erro: 'O pedido foi bloqueado pelo filtro de segurança. Escreva de outro jeito.' }; }
          if (W.FIM_BLOQUEADO.has(r.fim)) { soltar(); return { texto, modelo, erro: 'A resposta foi bloqueada pelo filtro de segurança.' }; }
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
          if (texto.length > antes) tentativas = 0; // andou: as tentativas recomeçam
          // v0.84.0: o modo contínuo — a cota (do dia, do minuto, "limit: 0"), sem capacidade ou o modelo que sumiu: o
          // mesmo pedido segue em outro modelo da chave (o que já veio continua dali), e o que falhou fica de lado
          // (o "ocupado" passa antes pelas tentativas de sempre no mesmo modelo, como no terminal: costuma voltar logo)
          if (ajustes.continuo && GE.trocaDeModelo(c.tipo) && trocas < 4 && (c.tipo !== 'ocupado' || tentativas >= W.ESPERAS_MS.length)) {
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
            modelo = ultra ? escolhida.ultra : escolhida.normal;
            aoEstado(`O modelo escolhido não existe mais: usando o ${modelo}.`, { aviso: true });
            continue;
          }
          if (c.repetir && tentativas < W.ESPERAS_MS.length) {
            const ms = c.esperaMs || W.ESPERAS_MS[tentativas];
            tentativas++;
            aoEstado(`${c.mensagem}: tentando de novo em ${Math.round(ms / 1000)} s (${tentativas}/${W.ESPERAS_MS.length})…`);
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
  const PRAZO_MELHORAR_MS = 15000;
  async function melhorarPedido(texto, sinal) {
    if (!Mel.precisaMelhorar(texto)) return {};
    let escolhida;
    try { escolhida = await modelos(); } catch { return {}; }
    const modelo = ajustes.modeloNormal || escolhida.normal;
    if (!W.MODELO_OK.test(modelo)) return {};
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), PRAZO_MELHORAR_MS);
    const parar = () => ctrl.abort();
    if (sinal) sinal.addEventListener('abort', parar, { once: true });
    const livre = ocupar();
    try {
      const corpo = Mel.montarCorpo({ texto, modelo, seguranca: Seg.configDeSeguranca(ajustes.seguranca) });
      const res = await cofre.usarChave((chave) => fetch(`${W.API}/models/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo),
        signal: ctrl.signal, redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
      }));
      if (!res.ok) return { motivo: res.status === 429 ? 'a cota da chave acabou por agora' : `o Gemini respondeu com erro (HTTP ${res.status})` };
      const melhorado = Mel.lerMelhorado(Mel.textoDaResposta(await res.json()), texto);
      return melhorado ? { melhorado } : {};
    } catch (e) {
      if (sinal && sinal.aborted) return { parado: true };
      if (e && (e.semChave || e.trancado)) return {};
      return { motivo: ctrl.signal.aborted ? 'demorou demais' : 'sem conexão com o Gemini' };
    } finally {
      clearTimeout(prazo);
      livre();
      if (sinal) sinal.removeEventListener('abort', parar);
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
    modelos, escolhaAtual: () => escolha, escolhaGuardada, definirEscolha, esquecerModelos, lerListaDeModelos, guardarChave,
    gerar, melhorarPedido, esquecerPausados,
    TRANCAR_DEPOIS_MS, aoMudar, ocupar, trancar, destrancar, abriu, apagarTudo, usou,
  });
})();
