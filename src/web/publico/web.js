/* web.js (v0.73.0; v0.74.0: tudo criptografado, a senha do app, o pedido melhorado e a conversa encerrada) — a versão
 * web do gemini-code, para qualquer navegador (sem Termux): a conversa com o Gemini, o criador de site, a aba da chave
 * e os ajustes. A chave vai só para o endereço fixo da API (a CSP desta página não deixa ir para outro lugar), dentro
 * do cabeçalho x-goog-api-key. Tudo o que o app guarda (a chave, a conversa, os sites e os ajustes) fica cifrado no
 * IndexedDB (o cofre do web-nucleo.js) e a chave nunca aparece de volta na tela. O que o modelo escreve entra na página
 * só como texto (o Markdown seguro do comum.js). */
(function () {
  'use strict';

  // v0.74.0: hospedado de verdade (o GitHub Pages não deixa mandar o cabeçalho frame-ancestors): o app não roda dentro
  // da página de outro site, que poderia enganar os seus toques
  if (window.top !== window.self) {
    document.body.replaceChildren();
    const p = document.createElement('p');
    p.textContent = 'Por segurança, o Gemini Code Web só abre direto no endereço dele, nunca dentro de outro site.';
    const a = document.createElement('a');
    a.href = location.href;
    a.target = '_top';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Abrir direto';
    document.body.append(p, a);
    return;
  }

  const W = window.GeminiWeb;
  const Seg = window.GeminiSeguranca;
  const Mel = window.GeminiMelhorar;
  const GE = window.GeminiErros; // v0.84.0: o modo contínuo (trocaDeModelo, pausaDoModelo, modelosDeReserva, avisoDaTroca)
  const Sg = window.GeminiSegredos; // v0.75.0: reconhecer uma chave colada (a string do MongoDB, um token)
  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  // v0.83.0: uma frase de erro com a primeira letra maiúscula e o ponto final (as do núcleo de erros já vêm com ponto)
  const frase = (t) => { const s = String(t || '').trim(); const c = s.charAt(0).toUpperCase() + s.slice(1); return /[.!?)…]$/.test(c) ? c : `${c}.`; };
  const criar = (tag, classe, texto) => {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  const dormir = (ms, sinal) => new Promise((ok) => {
    const t = setTimeout(ok, ms);
    if (sinal) sinal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true });
  });

  // ---------------------------------------------------------------------------
  // O armazenamento: IndexedDB, só deste navegador. O cofre (a loja "cofre") guarda a chave do Gemini e a chave dos
  // dados; a loja "dados" guarda o resto, sempre cifrado por ela.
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
  const cofre = W.criarCofre({
    cripto: window.crypto,
    guardar: (k, v) => op('cofre', 'readwrite', (s) => s.put(v, k)),
    ler: (k) => op('cofre', 'readonly', (s) => s.get(k)),
    apagar: (k) => op('cofre', 'readwrite', (s) => s.delete(k)),
    // trocar a senha mexe em várias chaves do cofre: numa transação só (ou tudo, ou nada)
    lote: (ops) => op('cofre', 'readwrite', (s) => { for (const o of ops) { if (o.apagar) s.delete(o.k); else s.put(o.v, o.k); } return null; }),
  });
  const CHAVES_DOS_DADOS = ['ajustes', 'conversa', 'site', 'modelos'];
  const dadosCrus = {
    ler: (k) => op('dados', 'readonly', (s) => s.get(k)).catch(() => undefined),
    guardar: (k, v) => op('dados', 'readwrite', (s) => s.put(v, k)),
    apagar: (k) => op('dados', 'readwrite', (s) => s.delete(k)).catch(() => undefined),
  };
  // tudo o que vai para a loja "dados" passa cifrado; o que ficou em texto (do v0.73.0) passa a ficar cifrado agora
  const dados = {
    async ler(k) {
      const v = await dadosCrus.ler(k);
      if (v === undefined || v === null) return undefined;
      if (cofre.ehCifrado(v)) {
        try { return await cofre.decifrar(v); } catch (e) { if (e && e.trancado) throw e; return undefined; }
      }
      await dados.guardar(k, v);
      return v;
    },
    async guardar(k, v) {
      try { await dadosCrus.guardar(k, await cofre.cifrar(v)); } catch { /* trancado ou sem espaço: fica só na memória */ }
    },
    apagar: (k) => dadosCrus.apagar(k),
  };

  // ---------------------------------------------------------------------------
  // Os ajustes
  // ---------------------------------------------------------------------------
  const AJUSTES_PADRAO = { seguranca: 'padrao', filtro: true, modeloNormal: '', modeloUltra: '', ultra: false, siteUltra: false, melhorar: true, continuo: true };
  let ajustes = { ...AJUSTES_PADRAO };
  const modeloOk = (m) => m === '' || W.MODELO_OK.test(String(m));
  function aplicarAjustes(a) {
    const x = a && typeof a === 'object' ? a : {};
    ajustes = {
      seguranca: ['padrao', 'familia'].includes(x.seguranca) ? x.seguranca : 'padrao',
      filtro: x.filtro !== false,
      modeloNormal: modeloOk(x.modeloNormal) ? String(x.modeloNormal || '') : '',
      modeloUltra: modeloOk(x.modeloUltra) ? String(x.modeloUltra || '') : '',
      ultra: x.ultra === true,
      siteUltra: x.siteUltra === true,
      melhorar: x.melhorar !== false,
      continuo: x.continuo !== false,
    };
    for (const r of document.querySelectorAll('input[name="seguranca"]')) r.checked = r.value === ajustes.seguranca;
    $('filtro').checked = ajustes.filtro;
    $('ultra').checked = ajustes.ultra;
    $('site-ultra').checked = ajustes.siteUltra;
    $('melhorar').checked = ajustes.melhorar;
    $('continuo').checked = ajustes.continuo;
    $('nota-ultra').hidden = !ajustes.ultra;
  }
  const guardarAjustes = () => dados.guardar('ajustes', ajustes);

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
    if (!forcar && guardada && guardada.escolha && Date.now() - guardada.em < 86400000) { escolha = guardada.escolha; mostrarModelos(); return escolha; }
    try {
      escolha = await cofre.usarChave((chave) => lerListaDeModelos(chave));
      await dados.guardar('modelos', { em: Date.now(), escolha });
    } catch (e) {
      if (e && (e.semChave || e.trancado)) throw e;
      escolha = (guardada && guardada.escolha) || W.escolherModelos([]);
    }
    mostrarModelos();
    return escolha;
  }
  function mostrarModelos() {
    if (!escolha) return;
    for (const [id, atual, auto] of [['modelo-normal', ajustes.modeloNormal, escolha.normal], ['modelo-ultra', ajustes.modeloUltra, escolha.ultra]]) {
      const sel = $(id);
      sel.textContent = '';
      const o = criar('option', '', `Automático (${auto})`);
      o.value = '';
      sel.append(o);
      for (const nome of escolha.todos) { const x = criar('option', '', nome); x.value = nome; sel.append(x); }
      sel.value = escolha.todos.includes(atual) ? atual : '';
    }
    $('modelos-estado').textContent = escolha.todos.length ? `A sua chave enxerga ${escolha.todos.length} modelos de texto.` : 'Ainda não deu para ler a lista de modelos da sua chave.';
  }

  // ---------------------------------------------------------------------------
  // Um pedido ao Gemini (streaming), e o gerar: repete o erro passageiro e continua a resposta cortada
  // ---------------------------------------------------------------------------
  async function transmitir({ contents, modelo, ultra, sistema, sinal }, aoTexto) {
    const corpo = W.montarPedido({ historico: contents, sistema, ultra, modelo, limites: (escolha && escolha.limites) || {}, seguranca: Seg.configDeSeguranca(ajustes.seguranca) });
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

  /**
   * @returns {{ texto, modelo, aviso?, erro?, pendente?, parado?, semChave? }} `pendente`: dá para tocar em Continuar
   * (o que já veio fica em `texto`). O que aparece aos pedaços (`aoVisivel`) sai sem a marca de encerrar e, com
   * `filtrar`, sem palavrão; `texto` guarda a resposta inteira (com a marca, que mantém a conversa encerrada).
   */
  const pausados = {}; // v0.84.0: modelo -> até quando (ms) não vale tentar de novo (o modo contínuo)
  const pausado = (m) => { const ate = pausados[m]; if (!ate) return false; if (ate > Date.now()) return true; delete pausados[m]; return false; };
  const modelosPausados = () => Object.keys(pausados).filter(pausado);
  // mexer no Ultra ou na escolha do modelo é a pessoa pedindo outra tentativa: os modelos de lado voltam
  const esquecerPausados = () => { for (const m of Object.keys(pausados)) delete pausados[m]; };
  async function gerar({ base, sistema, ultra, filtrar, aoVisivel, aoEstado, sinal, parcial = '' }) {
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
    while (voltas++ < 30) {
      const antes = texto.length;
      try {
        const r = await transmitir({ contents: texto ? W.pedidoParaContinuar(base, texto) : base, modelo, ultra, sistema, sinal }, (p) => {
          texto += p;
          mostrar(marcas.empurrar(p));
        });
        if (r.bloqueio) { soltar(); return { texto, modelo, erro: 'O pedido foi bloqueado pelo filtro de segurança. Escreva de outro jeito.' }; }
        if (W.FIM_BLOQUEADO.has(r.fim)) { soltar(); return { texto, modelo, erro: 'A resposta foi bloqueada pelo filtro de segurança.' }; }
        if (r.fim === 'MAX_TOKENS' || !r.fim) {
          if (!texto) throw Object.assign(new Error('vazio'), { classe: { repetir: true, mensagem: 'a resposta veio vazia' } });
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
            aoEstado(aviso);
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
          aoEstado(aviso);
          continue;
        }
        if (c.modeloSumiu && !texto && !trocouModelo) {
          trocouModelo = true;
          try { escolhida = await modelos({ forcar: true }); } catch { /* fica a de antes */ }
          modelo = ultra ? escolhida.ultra : escolhida.normal;
          aoEstado(`O modelo escolhido não existe mais: usando o ${modelo}.`);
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
        return { texto, modelo, erro: c.mensagem, pendente: true, chaveRuim: Boolean(c.chaveRuim) };
      }
    }
    soltar();
    return { texto, modelo, erro: 'tentei muitas vezes e não terminou', pendente: true };
  }

  // ---------------------------------------------------------------------------
  // v0.74.0: o "Melhorar o pedido" — um pedido curto ao modelo rápido, antes de ir para a IA que responde. Falhou ou
  // demorou: vai como a pessoa escreveu. O que vai é o original + o melhorado (melhorar-nucleo.js: vale o original).
  // ---------------------------------------------------------------------------
  const PRAZO_MELHORAR_MS = 15000;
  async function melhorarPedido(texto, sinal) {
    if (!ajustes.melhorar || !Mel.precisaMelhorar(texto)) return {};
    let escolhida;
    try { escolhida = await modelos(); } catch { return {}; }
    const modelo = ajustes.modeloNormal || escolhida.normal;
    if (!W.MODELO_OK.test(modelo)) return {};
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), PRAZO_MELHORAR_MS);
    const parar = () => ctrl.abort();
    if (sinal) sinal.addEventListener('abort', parar, { once: true });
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
      if (sinal) sinal.removeEventListener('abort', parar);
    }
  }
  /** O pedido melhorado embaixo da fala (fechado), ou por que não deu. */
  function mostrarMelhorado(depoisDe, melhorado, motivo = '') {
    if (melhorado) {
      const d = criar('details', 'melhorado');
      d.append(criar('summary', '', 'Pedido melhorado'), criar('p', '', melhorado));
      depoisDe.after(d);
      return d;
    }
    if (motivo) { const p = criar('p', 'melhorado-falhou', `Não deu para melhorar (${motivo}): foi como você escreveu.`); depoisDe.after(p); return p; }
    return null;
  }

  // ---------------------------------------------------------------------------
  // A conversa
  // ---------------------------------------------------------------------------
  const SISTEMA = [
    'Você é o Gemini Code Web, um assistente útil, direto e gentil, em português do Brasil (ou no idioma da pessoa).',
    'Use Markdown simples: parágrafos curtos, listas, negrito e blocos de código com a linguagem.',
    'Você não tem acesso à internet, a arquivos nem ao aparelho: trabalha só com o que a pessoa escreve aqui. Não invente fatos: quando não souber, diga.',
    Seg.REGRAS,
  ].join(' ');
  let conversa = [];
  let pendente = null; // { parcial, ultra, bolha } — a resposta que parou num erro (o Continuar segue dela)
  let parador = null;

  function rolarAoFim() { window.scrollTo({ top: document.body.scrollHeight }); }
  function mostrarFala(quem, texto, { modelo = '' } = {}) {
    const div = criar('div', `msg ${quem}`);
    const corpo = criar('div', 'corpo');
    div.append(corpo);
    if (quem === 'voce') corpo.textContent = texto;
    else preencherResposta(div, corpo, texto, modelo);
    $('mensagens').append(div);
    return { div, corpo };
  }
  function preencherResposta(div, corpo, texto, modelo) {
    div.classList.remove('escrevendo');
    const semMarca = Seg.semMarcaEncerrar(texto);
    const visivel = ajustes.filtro ? Seg.filtrarPalavroes(semMarca) : semMarca;
    corpo.textContent = '';
    corpo.append(G.montarMarkdown(G.analisarMarkdown(visivel)));
    let rodape = div.querySelector('.rodape');
    if (!rodape) { rodape = criar('div', 'rodape'); div.append(rodape); }
    rodape.textContent = '';
    if (modelo) rodape.append(criar('span', 'modelo', modelo));
    const copiar = criar('button', '', 'copiar');
    copiar.type = 'button';
    copiar.addEventListener('click', () => { G.copiarTexto(visivel); status('Copiado.'); });
    rodape.append(copiar);
    if (G.podeFalar()) {
      const ouvir = criar('button', '', 'ouvir');
      ouvir.type = 'button';
      ouvir.addEventListener('click', () => {
        if (ouvir.textContent === 'parar') { G.pararFala(); ouvir.textContent = 'ouvir'; return; }
        ouvir.textContent = 'parar';
        G.falar(visivel, { aoTerminar: () => { ouvir.textContent = 'ouvir'; } });
      });
      rodape.append(ouvir);
    }
  }
  /** A bolha da resposta enquanto ela chega (texto puro; vira Markdown no fim). */
  function bolhaEscrevendo() {
    const div = criar('div', 'msg ia escrevendo');
    const corpo = criar('div', 'corpo');
    div.append(corpo);
    $('mensagens').append(div);
    return { div, corpo };
  }
  function desenharConversa() {
    $('mensagens').textContent = '';
    for (const m of conversa) {
      const t = (m.parts || []).map((p) => p.text || '').join('');
      if (m.role === 'user') {
        const { original, melhorado } = Mel.separar(t);
        const f = mostrarFala('voce', original);
        if (melhorado) mostrarMelhorado(f.div, melhorado);
      } else mostrarFala('ia', t, { modelo: m.modelo || '' });
    }
    marcarEncerrada(Seg.historicoEncerrado(conversa));
  }
  const guardarConversa = () => dados.guardar('conversa', conversa.slice(-200).map((m) => ({ role: m.role, parts: [{ text: (m.parts || []).map((p) => p.text || '').join('').slice(0, 100000) }], ...(m.modelo ? { modelo: m.modelo } : {}) })));

  // v0.74.0: a IA encerrou a conversa (foi ofendida): a caixa trava, e só uma conversa nova continua
  let encerrada = false;
  function marcarEncerrada(sim) {
    encerrada = Boolean(sim);
    $('caixa-encerrada').hidden = !encerrada;
    $('texto').disabled = encerrada;
    $('btn-enviar').disabled = encerrada || Boolean(parador);
    $('texto').placeholder = encerrada ? 'Conversa encerrada: comece uma nova' : 'Escreva aqui…';
  }

  function ocupado(sim, { site = false } = {}) {
    $('btn-enviar').disabled = sim || encerrada;
    $('btn-criar-site').disabled = sim;
    $(site ? 'btn-site-parar' : 'btn-parar').hidden = !sim;
    if (!sim) { $('btn-parar').hidden = true; $('btn-site-parar').hidden = true; }
  }
  function estadoDaConversa(texto) { $('estado').hidden = !texto; $('estado').textContent = texto || ''; }

  async function responder({ continuar = false } = {}) {
    const ultra = continuar && pendente ? pendente.ultra : $('ultra').checked;
    const alvo = continuar && pendente ? pendente.bolha : bolhaEscrevendo();
    const parcial = continuar && pendente ? pendente.parcial : '';
    pendente = null;
    $('caixa-continuar').hidden = true;
    parador = new AbortController();
    ocupado(true);
    estadoDaConversa(ultra ? 'Ultra: pensando no máximo…' : 'Pensando…');
    const r = await gerar({
      base: conversa, sistema: SISTEMA, ultra, filtrar: ajustes.filtro, sinal: parador.signal, parcial,
      aoVisivel: (v) => { estadoDaConversa(''); alvo.corpo.textContent += v; rolarAoFim(); },
      aoEstado: estadoDaConversa,
    });
    parador = null;
    ocupado(false);
    estadoDaConversa(r.aviso || '');
    if (r.trancado) { alvo.div.remove(); await trancarAgora(); return; }
    if (r.semChave || r.chaveRuim) mostrarSemChave(true);
    if (r.erro && r.pendente) {
      pendente = { parcial: r.texto, ultra, bolha: alvo };
      $('erro-conversa').textContent = `Parou. ${frase(r.erro)}`;
      $('caixa-continuar').hidden = false;
      if (!r.texto) alvo.div.remove();
      return;
    }
    if (r.texto) {
      conversa.push({ role: 'model', parts: [{ text: r.texto }], modelo: r.modelo });
      preencherResposta(alvo.div, alvo.corpo, r.texto, r.modelo + (ultra ? ' · ultra' : ''));
    } else alvo.div.remove();
    if (r.erro) status(frase(r.erro), true);
    else if (r.parado) status('Resposta parada.');
    else status('');
    await guardarConversa();
    if (Seg.historicoEncerrado(conversa)) { marcarEncerrada(true); status(Seg.AVISO_ENCERRADA); rolarAoFim(); }
  }
  /** Se a pessoa escreve de novo em vez de tocar em Continuar, o que já tinha vindo fica na conversa. */
  function fecharPendente() {
    if (!pendente) return;
    if (pendente.parcial) {
      conversa.push({ role: 'model', parts: [{ text: pendente.parcial }] });
      preencherResposta(pendente.bolha.div, pendente.bolha.corpo, pendente.parcial, '(cortada)');
    }
    pendente = null;
    $('caixa-continuar').hidden = true;
  }
  // v0.75.0: uma chave colada na conversa. Aqui não há o cofre de segredos (ele é do gemini-code do Termux): a pessoa
  // tira a chave, manda assim ou cancela. Os botões respondem só a pergunta desta vez.
  let respostaChave = null;
  const rotulosDe = (achados) => [...new Set(achados.map((a) => a.rotulo))].join(', ');
  function perguntarChave(achados) {
    $('caixa-chave-titulo').textContent = `Isso parece ${achados.length > 1 ? 'ter chaves' : 'uma chave'} (${rotulosDe(achados)}).`;
    $('caixa-chave').hidden = false;
    $('chave-tirar').focus();
    return new Promise((resolve) => {
      respostaChave = (v) => { respostaChave = null; $('caixa-chave').hidden = true; resolve(v); };
    });
  }
  $('chave-tirar').addEventListener('click', () => { if (respostaChave) respostaChave('tirar'); });
  $('chave-mandar').addEventListener('click', () => { if (respostaChave) respostaChave('mandar'); });
  $('chave-cancelar').addEventListener('click', () => { if (respostaChave) respostaChave(''); });
  const chavesEm = (texto) => (Sg ? Sg.acharSegredos(String(texto || '').slice(0, 200000)) : []);

  $('form-conversa').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    let texto = $('texto').value.trim();
    if (!texto || parador || respostaChave) return;
    if (encerrada) { status(Seg.AVISO_ENCERRADA, true); return; }
    const achados = chavesEm(texto);
    if (achados.length) {
      const escolha = await perguntarChave(achados);
      if (!escolha) { status('Nada foi enviado: tire a chave do texto, ou mande de novo.'); $('texto').focus(); return; }
      if (escolha === 'tirar') texto = Sg.tirarDoTexto(texto, achados);
    }
    fecharPendente();
    $('texto').value = '';
    const fala = mostrarFala('voce', texto);
    rolarAoFim();
    // v0.74.0: o pedido melhorado vai junto (o original na tela; o melhorado embaixo, fechado)
    let enviado = texto;
    if (ajustes.melhorar && Mel.precisaMelhorar(texto)) {
      parador = new AbortController();
      ocupado(true);
      estadoDaConversa('✨ Melhorando o seu pedido…');
      const m = await melhorarPedido(texto, parador.signal);
      parador = null;
      ocupado(false);
      estadoDaConversa('');
      // "Parar" enquanto melhorava: nada vai, e o pedido volta para a caixa
      if (m.parado) { fala.div.remove(); $('texto').value = texto; status('Parado: o pedido voltou para a caixa.'); return; }
      if (m.melhorado) enviado = Mel.juntar(texto, m.melhorado);
      mostrarMelhorado(fala.div, m.melhorado || '', m.motivo || '');
    }
    conversa.push({ role: 'user', parts: [{ text: enviado }] });
    await guardarConversa();
    rolarAoFim();
    responder();
  });
  $('texto').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && window.matchMedia('(pointer: fine)').matches) { ev.preventDefault(); $('form-conversa').requestSubmit(); }
  });
  $('btn-continuar').addEventListener('click', () => { if (pendente && !parador && !encerrada) responder({ continuar: true }); });
  $('btn-parar').addEventListener('click', () => { if (parador) parador.abort(); });
  function conversaNova() {
    if (parador) return;
    conversa = [];
    pendente = null;
    $('caixa-continuar').hidden = true;
    $('mensagens').textContent = '';
    G.pararFala();
    marcarEncerrada(false);
    guardarConversa();
    status('Conversa nova.');
  }
  $('btn-nova').addEventListener('click', conversaNova);
  $('btn-nova-encerrada').addEventListener('click', () => { conversaNova(); $('texto').focus(); });
  $('ultra').addEventListener('change', () => { ajustes.ultra = $('ultra').checked; $('nota-ultra').hidden = !ajustes.ultra; esquecerPausados(); guardarAjustes(); });

  // ---------------------------------------------------------------------------
  // O criador de site
  // ---------------------------------------------------------------------------
  const SISTEMA_SITE = `${W.REGRAS_DO_CRIADOR} ${Seg.REGRAS}`;
  let versoes = []; // os HTML, do primeiro ao atual
  let pendenteSite = null; // { base, parcial, ultra }
  function estadoDoSite(texto) { $('site-estado').hidden = !texto; $('site-estado').textContent = texto || ''; }
  function mostrarPrevia(html) {
    const antigo = $('site-previa');
    const novo = antigo.cloneNode(false); // um documento novo a cada versão (nada da anterior fica rodando)
    novo.addEventListener('load', () => { if (novo.contentWindow) novo.contentWindow.postMessage({ tipo: 'gc-previa', html }, '*'); }, { once: true });
    novo.src = 'previa.html';
    antigo.replaceWith(novo);
  }
  function mostrarSite() {
    const html = versoes[versoes.length - 1];
    $('site-resultado').hidden = !html;
    if (!html) return;
    $('site-versao').textContent = `Versão ${versoes.length} · ${Math.max(1, Math.round(html.length / 1024))} KB`;
    // v0.75.0: uma chave dentro do código fica pública com o site (quem abrir, vê): avisa e pergunta antes de baixar
    const achados = chavesEm(html);
    $('site-chave').hidden = !achados.length;
    $('site-chave').textContent = achados.length
      ? `⚠️ O código do site tem ${achados.length > 1 ? 'chaves' : 'uma chave'} dentro (${rotulosDe(achados)}): quem abrir o site vê. Peça "tire a chave do código" antes de publicar.`
      : '';
    $('site-desfazer').hidden = versoes.length < 2;
    mostrarPrevia(html);
  }
  function mostrarSiteMelhorado(texto) {
    $('site-melhorado').hidden = !texto;
    $('site-melhorado-texto').textContent = texto || '';
  }
  async function gerarSite({ base, ultra, continuar = false }) {
    const parcial = continuar && pendenteSite ? pendenteSite.parcial : '';
    pendenteSite = null;
    $('site-caixa-continuar').hidden = true;
    parador = new AbortController();
    ocupado(true, { site: true });
    let recebidos = parcial.length;
    estadoDoSite(ultra ? 'Ultra: pensando no site…' : 'Pensando no site…');
    const r = await gerar({
      base, sistema: SISTEMA_SITE, ultra, filtrar: false, sinal: parador.signal, parcial,
      aoVisivel: (v) => { recebidos += v.length; estadoDoSite(`Escrevendo o site… ${Math.max(1, Math.round(recebidos / 1024))} KB`); },
      aoEstado: estadoDoSite,
    });
    parador = null;
    ocupado(false);
    if (r.trancado) { await trancarAgora(); return; }
    if (r.semChave || r.chaveRuim) mostrarSemChave(true);
    if (r.erro && r.pendente) {
      pendenteSite = { base, parcial: r.texto, ultra };
      $('site-erro').textContent = `Parou. ${frase(r.erro)}`;
      $('site-caixa-continuar').hidden = false;
      estadoDoSite('');
      return;
    }
    if (r.parado) { estadoDoSite('Parado.'); return; }
    if (r.erro) { estadoDoSite(''); status(frase(r.erro), true); return; }
    const html = W.extrairHtml(Seg.semMarcaEncerrar(r.texto));
    if (!html) { estadoDoSite('Não veio um site: tente descrever de outro jeito.'); return; }
    versoes.push(html);
    if (versoes.length > 20) versoes.shift();
    await dados.guardar('site', versoes);
    estadoDoSite(r.aviso || 'Pronto. Veja a prévia, peça mudanças ou baixe.');
    mostrarSite();
  }
  /** O pedido do site melhorado antes (o mesmo "Melhorar o pedido" da conversa). */
  async function pedidoDoSite(texto) {
    if (!ajustes.melhorar || !Mel.precisaMelhorar(texto)) { mostrarSiteMelhorado(''); return texto; }
    parador = new AbortController();
    ocupado(true, { site: true });
    estadoDoSite('✨ Melhorando o seu pedido…');
    const m = await melhorarPedido(texto, parador.signal);
    parador = null;
    ocupado(false);
    estadoDoSite('');
    mostrarSiteMelhorado(m.melhorado || '');
    if (m.parado) return null;
    return m.melhorado ? Mel.juntar(texto, m.melhorado) : texto;
  }
  /** v0.75.0: a descrição do site com uma chave: um site de uma página é público, então a chave sai (ou nada vai). */
  function semChaveNoPedido(texto) {
    const achados = chavesEm(texto);
    if (!achados.length) return texto;
    const ok = window.confirm(`A descrição parece ter ${achados.length > 1 ? 'chaves' : 'uma chave'} (${rotulosDe(achados)}). Um site de uma página é público: a chave não pode ir para o código. Tirar a chave e continuar?`);
    return ok ? Sg.tirarDoTexto(texto, achados) : null;
  }
  const chaveNoSiteOk = (html) => !chavesEm(html).length || window.confirm('O código do site tem uma chave dentro: quem abrir o site vê. Continuar mesmo assim?');
  $('form-site').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const escrito = $('site-pedido').value.trim();
    if (!escrito || parador) { if (!escrito) status('Descreva o site que você quer.', true); return; }
    const pedido = semChaveNoPedido(escrito);
    if (pedido === null) { status('Nada foi enviado: tire a chave da descrição.'); return; }
    if (pedido !== escrito) $('site-pedido').value = pedido;
    const final = await pedidoDoSite(pedido);
    if (final === null) { estadoDoSite('Parado.'); return; }
    gerarSite({ base: [{ role: 'user', parts: [{ text: final }] }], ultra: $('site-ultra').checked });
  });
  $('form-mudar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const escrita = $('site-mudanca').value.trim();
    const atual = versoes[versoes.length - 1];
    if (!escrita || !atual || parador) return;
    const mudanca = semChaveNoPedido(escrita);
    if (mudanca === null) { status('Nada foi enviado: tire a chave do pedido.'); return; }
    $('site-mudanca').value = '';
    const final = await pedidoDoSite(mudanca);
    if (final === null) { estadoDoSite('Parado.'); return; }
    gerarSite({ base: [{ role: 'user', parts: [{ text: W.pedidoDeMudanca(atual, final) }] }], ultra: $('site-ultra').checked });
  });
  $('btn-site-continuar').addEventListener('click', () => { if (pendenteSite && !parador) gerarSite({ base: pendenteSite.base, ultra: pendenteSite.ultra, continuar: true }); });
  $('btn-site-parar').addEventListener('click', () => { if (parador) parador.abort(); });
  $('site-ultra').addEventListener('change', () => { ajustes.siteUltra = $('site-ultra').checked; guardarAjustes(); });
  $('site-baixar').addEventListener('click', () => {
    const html = versoes[versoes.length - 1];
    if (!html || !chaveNoSiteOk(html)) return;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const a = criar('a');
    a.href = url;
    a.download = 'index.html';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status('Baixado: index.html (abra no navegador ou publique de graça no Netlify Drop ou no GitHub Pages).');
  });
  $('site-copiar').addEventListener('click', () => { const html = versoes[versoes.length - 1]; if (html && chaveNoSiteOk(html)) { G.copiarTexto(html); status('Código copiado.'); } });
  $('site-desfazer').addEventListener('click', () => { if (versoes.length > 1) { versoes.pop(); dados.guardar('site', versoes); mostrarSite(); status('Voltei à versão anterior.'); } });
  $('site-tela').addEventListener('click', () => { const f = $('site-previa'); if (f.requestFullscreen) f.requestFullscreen().catch(() => status('O navegador não deixou abrir em tela cheia.', true)); });

  // ---------------------------------------------------------------------------
  // A aba da chave (só de escrita: depois de guardada, não aparece mais) e a senha do app
  // ---------------------------------------------------------------------------
  function mostrarSemChave(sem) { $('sem-chave').hidden = !sem; }
  async function mostrarEstadoDaChave() {
    let e;
    try { e = await cofre.estado(); } catch (err) { $('chave-estado').textContent = `Não dá para guardar a chave neste navegador: ${err.message}.`; mostrarSemChave(true); return; }
    $('chave-estado').textContent = e.guardada ? `Chave guardada neste aparelho desde ${new Date(e.desde).toLocaleDateString('pt-BR')}. Ela não aparece mais, nem para você.` : 'Nenhuma chave guardada.';
    $('btn-apagar-chave').hidden = !e.guardada;
    mostrarSemChave(!e.guardada);
    // a senha do app
    $('senha-estado').textContent = e.comSenha
      ? 'Com senha: a chave e as conversas só abrem depois de digitá-la.'
      : 'Sem senha: tudo fica criptografado com uma chave deste navegador, mas quem abrir este navegador consegue usar.';
    $('campo-senha-atual').hidden = !e.comSenha;
    $('btn-senha').textContent = e.comSenha ? 'Trocar a senha' : 'Pôr a senha';
    $('btn-trancar').hidden = !e.comSenha;
    $('btn-tirar-senha').hidden = !e.comSenha;
  }
  $('btn-guardar-chave').addEventListener('click', async () => {
    const campo = $('chave');
    const t = campo.value.trim();
    campo.value = ''; // sai da tela na hora
    if (!W.CHAVE_OK.test(t)) { status('Formato de chave inválido: confira se você copiou a chave completa do Google AI Studio (começa com AQ. ou AIza), sem espaços ou texto extra.', true); return; }
    $('btn-guardar-chave').disabled = true;
    status('Conferindo a chave com o Google…');
    let conferida = false;
    let lista = null;
    try {
      lista = await lerListaDeModelos(t);
      conferida = true;
    } catch (e) {
      const c = e && e.classe;
      if (c && c.chaveRuim) { $('btn-guardar-chave').disabled = false; status(`O Google recusou essa chave. ${c.mensagem}`, true); return; }
    }
    try {
      await cofre.guardarChave(t);
      if (lista) { escolha = lista; await dados.guardar('modelos', { em: Date.now(), escolha }); mostrarModelos(); }
      status(conferida ? 'Chave guardada e conferida com o Google. Ela não aparece mais, nem para você.' : 'Chave guardada (não deu para conferir agora: sem internet?). Ela não aparece mais, nem para você.');
    } catch (e) {
      status(`Não guardei: ${e.message}`, true);
    }
    $('btn-guardar-chave').disabled = false;
    mostrarEstadoDaChave();
  });
  $('chave').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); $('btn-guardar-chave').click(); } });
  /** Botões perigosos: o primeiro toque pede confirmação; o segundo (em 5 s) faz. */
  function duploToque(botao, rotuloConfirma, fazer) {
    const original = botao.textContent;
    let armado = 0;
    botao.addEventListener('click', async () => {
      if (Date.now() - armado > 5000) {
        armado = Date.now();
        botao.textContent = rotuloConfirma;
        setTimeout(() => { if (Date.now() - armado >= 5000) botao.textContent = original; }, 5100);
        return;
      }
      armado = 0;
      botao.textContent = original;
      await fazer();
    });
  }
  duploToque($('btn-apagar-chave'), 'Toque de novo para apagar a chave', async () => {
    await cofre.apagarChave().catch(() => {});
    await dados.apagar('modelos');
    escolha = null;
    status('Chave apagada deste aparelho.');
    mostrarEstadoDaChave();
  });
  // pôr ou trocar a senha (os campos esvaziam na hora)
  $('form-senha').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const atual = $('senha-atual').value;
    const nova = $('senha-nova').value;
    const repetir = $('senha-repetir').value;
    for (const id of ['senha-atual', 'senha-nova', 'senha-repetir']) $(id).value = '';
    if (nova !== repetir) { status('As duas senhas novas não são iguais. Nada mudou.', true); return; }
    $('btn-senha').disabled = true;
    status('Criptografando com a senha…');
    try {
      await cofre.definirSenha(nova, { atual });
      ultimoUso = Date.now();
      status('Pronto: agora a chave e as conversas só abrem com a senha do app. Guarde-a bem: não tem como recuperar.');
    } catch (e) {
      status(`Não mudei: ${e.message}.`, true);
    }
    $('btn-senha').disabled = false;
    mostrarEstadoDaChave();
  });
  $('btn-tirar-senha').addEventListener('click', async () => {
    const atual = $('senha-atual').value;
    $('senha-atual').value = '';
    if (!atual) { status('Digite a senha atual (no campo "Senha atual") para tirar a senha.', true); return; }
    try {
      await cofre.tirarSenha(atual);
      status('Senha tirada: tudo continua criptografado, com a chave deste navegador.');
    } catch (e) {
      status(`Não tirei: ${e.message}.`, true);
    }
    mostrarEstadoDaChave();
  });
  $('btn-trancar').addEventListener('click', () => trancarAgora('Trancado.'));

  // ---------------------------------------------------------------------------
  // v0.74.0: a trava (com a senha do app): nada abre antes dela; tranca sozinho depois de 15 minutos sem uso
  // ---------------------------------------------------------------------------
  const TRANCAR_DEPOIS_MS = 15 * 60 * 1000;
  let ultimoUso = Date.now();
  let errosDaSenha = 0;
  for (const nome of ['pointerdown', 'keydown', 'input']) window.addEventListener(nome, () => { ultimoUso = Date.now(); }, { capture: true, passive: true });
  function mostrarTrava(sim, motivo = '') {
    $('trava').hidden = !sim;
    document.querySelector('.abas').hidden = sim;
    for (const p of ['conversa', 'site', 'chave', 'ajustes']) $(`aba-${p}`).hidden = sim || p !== abaAtual;
    if (sim) { mostrarSemChave(false); $('trava-erro').textContent = motivo || ''; $('senha-abrir').value = ''; $('senha-abrir').focus(); }
  }
  async function trancarAgora(motivo = '') {
    if (parador) parador.abort();
    const trancou = await cofre.trancar().catch(() => false);
    if (!trancou) return;
    // o que estava aberto sai da tela e da memória
    conversa = [];
    versoes = [];
    pendente = null;
    pendenteSite = null;
    escolha = null;
    $('mensagens').textContent = '';
    $('site-resultado').hidden = true;
    mostrarSiteMelhorado('');
    G.pararFala();
    status('');
    mostrarTrava(true, motivo);
  }
  async function talvezTrancar() {
    if (parador) { ultimoUso = Date.now(); return; } // nunca no meio de uma resposta
    if (Date.now() - ultimoUso < TRANCAR_DEPOIS_MS) return;
    const e = await cofre.estado().catch(() => null);
    if (e && e.comSenha && !e.trancado) await trancarAgora('Trancado depois de 15 minutos sem uso.');
  }
  setInterval(talvezTrancar, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') talvezTrancar(); });
  $('form-destrancar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const senha = $('senha-abrir').value;
    $('senha-abrir').value = '';
    if (!senha) return;
    $('btn-destrancar').disabled = true;
    $('trava-erro').textContent = 'Abrindo…';
    let ok;
    try { ok = await cofre.destrancar(senha); } catch { ok = false; }
    if (!ok) {
      errosDaSenha++;
      // cada erro espera mais (até 30 s): adivinhar a senha pela tela fica lento
      const espera = Math.min(30, 2 ** (errosDaSenha - 1));
      $('trava-erro').textContent = `Senha errada. Tente de novo em ${espera} s.`;
      setTimeout(() => { $('btn-destrancar').disabled = false; if ($('trava-erro').textContent.startsWith('Senha errada')) $('trava-erro').textContent = 'Senha errada.'; }, espera * 1000);
      return;
    }
    errosDaSenha = 0;
    ultimoUso = Date.now();
    $('btn-destrancar').disabled = false;
    $('trava-erro').textContent = '';
    mostrarTrava(false);
    await carregarTudo();
    status('Aberto.');
  });

  // ---------------------------------------------------------------------------
  // Ajustes e abas
  // ---------------------------------------------------------------------------
  for (const r of document.querySelectorAll('input[name="seguranca"]')) r.addEventListener('change', () => { if (r.checked) { ajustes.seguranca = r.value; guardarAjustes(); status('Segurança da conversa: ' + (r.value === 'familia' ? 'família.' : 'padrão.')); } });
  $('filtro').addEventListener('change', () => { ajustes.filtro = $('filtro').checked; guardarAjustes(); });
  $('melhorar').addEventListener('change', () => { ajustes.melhorar = $('melhorar').checked; guardarAjustes(); status(ajustes.melhorar ? 'Melhorar o pedido: ligado.' : 'Melhorar o pedido: desligado.'); });
  $('continuo').addEventListener('change', () => { ajustes.continuo = $('continuo').checked; esquecerPausados(); guardarAjustes(); status(ajustes.continuo ? 'Modo contínuo: ligado.' : 'Modo contínuo: desligado.'); });
  $('modelo-normal').addEventListener('change', () => { ajustes.modeloNormal = $('modelo-normal').value; esquecerPausados(); guardarAjustes(); });
  $('modelo-ultra').addEventListener('change', () => { ajustes.modeloUltra = $('modelo-ultra').value; esquecerPausados(); guardarAjustes(); });
  async function apagarTudo(mensagem) {
    if (parador) parador.abort();
    await cofre.apagarTudo().catch(() => {});
    for (const k of CHAVES_DOS_DADOS) await dados.apagar(k);
    escolha = null;
    conversa = [];
    versoes = [];
    pendente = null;
    pendenteSite = null;
    $('mensagens').textContent = '';
    $('site-resultado').hidden = true;
    mostrarSiteMelhorado('');
    marcarEncerrada(false);
    aplicarAjustes(AJUSTES_PADRAO);
    mostrarTrava(false);
    status(mensagem);
    mostrarEstadoDaChave();
  }
  duploToque($('btn-apagar-tudo'), 'Toque de novo para apagar TUDO deste aparelho', () => apagarTudo('Tudo apagado deste aparelho.'));
  duploToque($('btn-esqueci'), 'Toque de novo: apaga a chave, as conversas e os sites', () => apagarTudo('Tudo apagado: comece de novo pondo a sua chave na aba Chave.'));
  let abaAtual = 'conversa';
  function abrirAba(nome) {
    abaAtual = nome;
    for (const b of document.querySelectorAll('.aba')) b.setAttribute('aria-selected', String(b.dataset.aba === nome));
    for (const p of ['conversa', 'site', 'chave', 'ajustes']) $(`aba-${p}`).hidden = p !== nome;
    if (nome === 'ajustes' && escolha) mostrarModelos();
  }
  for (const b of document.querySelectorAll('.aba')) b.addEventListener('click', () => abrirAba(b.dataset.aba));

  // ---------------------------------------------------------------------------
  // Começar
  // ---------------------------------------------------------------------------
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname))) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* sem o app instalável: a página funciona igual */ });
  }
  /** Tudo o que o app guarda, aberto (depois da senha, se houver). */
  async function carregarTudo() {
    try {
      aplicarAjustes(await dados.ler('ajustes'));
      const guardada = await dados.ler('conversa');
      conversa = Array.isArray(guardada) ? guardada.filter((m) => m && (m.role === 'user' || m.role === 'model') && Array.isArray(m.parts)) : [];
      desenharConversa();
      const sites = await dados.ler('site');
      versoes = Array.isArray(sites) ? sites.filter((h) => typeof h === 'string' && h.length <= W.MAX_HTML).slice(-20) : [];
      mostrarSite();
      await mostrarEstadoDaChave();
      const m = await dados.ler('modelos');
      if (m && m.escolha) { escolha = m.escolha; mostrarModelos(); }
    } catch (e) {
      if (e && e.trancado) { mostrarTrava(true); return; }
      status(`Não consegui abrir o que estava guardado: ${e && e.message ? e.message : e}.`, true);
    }
  }
  (async () => {
    let e;
    try { e = await cofre.estado(); } catch { e = null; }
    if (e && e.trancado) { mostrarTrava(true); return; }
    await carregarTudo();
  })();
})();
