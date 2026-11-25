/* web.js (v0.73.0) — a versão web do gemini-code, para qualquer navegador (sem Termux): a conversa com o Gemini, o
 * criador de site, a aba da chave e os ajustes. A chave vai só para o endereço fixo da API (a CSP desta página não
 * deixa ir para outro lugar), dentro do cabeçalho x-goog-api-key; ela fica cifrada no IndexedDB e nunca aparece de
 * volta na tela. O que o modelo escreve entra na página só como texto (o Markdown seguro do comum.js). */
(function () {
  'use strict';

  const W = window.GeminiWeb;
  const Seg = window.GeminiSeguranca;
  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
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
  // O armazenamento: IndexedDB (o cofre da chave e os dados do app), só deste navegador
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
  });
  const dados = {
    ler: (k) => op('dados', 'readonly', (s) => s.get(k)).catch(() => undefined),
    guardar: (k, v) => op('dados', 'readwrite', (s) => s.put(v, k)).catch(() => undefined),
    apagar: (k) => op('dados', 'readwrite', (s) => s.delete(k)).catch(() => undefined),
  };

  // ---------------------------------------------------------------------------
  // Os ajustes
  // ---------------------------------------------------------------------------
  const AJUSTES_PADRAO = { seguranca: 'padrao', filtro: true, modeloNormal: '', modeloUltra: '', ultra: false, siteUltra: false };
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
    };
    for (const r of document.querySelectorAll('input[name="seguranca"]')) r.checked = r.value === ajustes.seguranca;
    $('filtro').checked = ajustes.filtro;
    $('ultra').checked = ajustes.ultra;
    $('site-ultra').checked = ajustes.siteUltra;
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
      if (e && e.semChave) throw e;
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
      if (e && (e.semChave || (sinal && sinal.aborted))) throw e;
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
   * (o que já veio fica em `texto`).
   */
  async function gerar({ base, sistema, ultra, filtrar, aoVisivel, aoEstado, sinal, parcial = '' }) {
    let escolhida;
    try { escolhida = await modelos(); } catch (e) { return { texto: parcial, erro: e.message, semChave: Boolean(e && e.semChave) }; }
    let modelo = ultra ? (ajustes.modeloUltra || escolhida.ultra) : (ajustes.modeloNormal || escolhida.normal);
    const filtro = filtrar ? Seg.criarFiltro() : null;
    const soltar = () => { if (filtro) { const v = filtro.fim(); if (v) aoVisivel(v); } };
    let texto = parcial;
    let aviso = '';
    let tentativas = 0;
    let continuacoes = 0;
    let voltas = 0;
    let trocouModelo = false;
    while (voltas++ < 30) {
      const antes = texto.length;
      try {
        const r = await transmitir({ contents: texto ? W.pedidoParaContinuar(base, texto) : base, modelo, ultra, sistema, sinal }, (p) => {
          texto += p;
          const v = filtro ? filtro.empurrar(p) : p;
          if (v) aoVisivel(v);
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
        if (e && e.semChave) { soltar(); return { texto, modelo, erro: e.message, semChave: true }; }
        const c = (e && e.classe) || { repetir: false, mensagem: String((e && e.message) || e) };
        if (texto.length > antes) tentativas = 0; // andou: as tentativas recomeçam
        if (c.limiteZero && ultra && !texto && !trocouModelo && modelo !== escolhida.normal) {
          trocouModelo = true;
          aviso = `O ${modelo} não tem cota na sua chave: usei o ${escolhida.normal}, pensando no máximo.`;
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
    const visivel = ajustes.filtro ? Seg.filtrarPalavroes(texto) : texto;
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
      mostrarFala(m.role === 'user' ? 'voce' : 'ia', t, { modelo: m.modelo || '' });
    }
  }
  const guardarConversa = () => dados.guardar('conversa', conversa.slice(-200).map((m) => ({ role: m.role, parts: [{ text: (m.parts || []).map((p) => p.text || '').join('').slice(0, 100000) }], ...(m.modelo ? { modelo: m.modelo } : {}) })));

  function ocupado(sim, { site = false } = {}) {
    $('btn-enviar').disabled = sim;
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
    if (r.semChave || r.chaveRuim) mostrarSemChave(true);
    if (r.erro && r.pendente) {
      pendente = { parcial: r.texto, ultra, bolha: alvo };
      $('erro-conversa').textContent = `Parou: ${r.erro}.`;
      $('caixa-continuar').hidden = false;
      if (!r.texto) alvo.div.remove();
      return;
    }
    if (r.texto) {
      conversa.push({ role: 'model', parts: [{ text: r.texto }], modelo: r.modelo });
      preencherResposta(alvo.div, alvo.corpo, r.texto, r.modelo + (ultra ? ' · ultra' : ''));
    } else alvo.div.remove();
    if (r.erro) status(r.erro, true);
    else if (r.parado) status('Resposta parada.');
    else status('');
    guardarConversa();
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
  $('form-conversa').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const texto = $('texto').value.trim();
    if (!texto || parador) return;
    fecharPendente();
    $('texto').value = '';
    conversa.push({ role: 'user', parts: [{ text: texto }] });
    mostrarFala('voce', texto);
    guardarConversa();
    rolarAoFim();
    responder();
  });
  $('texto').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && window.matchMedia('(pointer: fine)').matches) { ev.preventDefault(); $('form-conversa').requestSubmit(); }
  });
  $('btn-continuar').addEventListener('click', () => { if (pendente && !parador) responder({ continuar: true }); });
  $('btn-parar').addEventListener('click', () => { if (parador) parador.abort(); });
  $('btn-nova').addEventListener('click', () => {
    if (parador) return;
    conversa = [];
    pendente = null;
    $('caixa-continuar').hidden = true;
    $('mensagens').textContent = '';
    G.pararFala();
    guardarConversa();
    status('Conversa nova.');
  });
  $('ultra').addEventListener('change', () => { ajustes.ultra = $('ultra').checked; $('nota-ultra').hidden = !ajustes.ultra; guardarAjustes(); });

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
    $('site-desfazer').hidden = versoes.length < 2;
    mostrarPrevia(html);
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
    if (r.semChave || r.chaveRuim) mostrarSemChave(true);
    if (r.erro && r.pendente) {
      pendenteSite = { base, parcial: r.texto, ultra };
      $('site-erro').textContent = `Parou: ${r.erro}.`;
      $('site-caixa-continuar').hidden = false;
      estadoDoSite('');
      return;
    }
    if (r.parado) { estadoDoSite('Parado.'); return; }
    if (r.erro) { estadoDoSite(''); status(r.erro, true); return; }
    const html = W.extrairHtml(r.texto);
    if (!html) { estadoDoSite('Não veio um site: tente descrever de outro jeito.'); return; }
    versoes.push(html);
    if (versoes.length > 20) versoes.shift();
    dados.guardar('site', versoes);
    estadoDoSite(r.aviso || 'Pronto. Veja a prévia, peça mudanças ou baixe.');
    mostrarSite();
  }
  $('form-site').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const pedido = $('site-pedido').value.trim();
    if (!pedido || parador) { if (!pedido) status('Descreva o site que você quer.', true); return; }
    gerarSite({ base: [{ role: 'user', parts: [{ text: pedido }] }], ultra: $('site-ultra').checked });
  });
  $('form-mudar').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const mudanca = $('site-mudanca').value.trim();
    const atual = versoes[versoes.length - 1];
    if (!mudanca || !atual || parador) return;
    $('site-mudanca').value = '';
    gerarSite({ base: [{ role: 'user', parts: [{ text: W.pedidoDeMudanca(atual, mudanca) }] }], ultra: $('site-ultra').checked });
  });
  $('btn-site-continuar').addEventListener('click', () => { if (pendenteSite && !parador) gerarSite({ base: pendenteSite.base, ultra: pendenteSite.ultra, continuar: true }); });
  $('btn-site-parar').addEventListener('click', () => { if (parador) parador.abort(); });
  $('site-ultra').addEventListener('change', () => { ajustes.siteUltra = $('site-ultra').checked; guardarAjustes(); });
  $('site-baixar').addEventListener('click', () => {
    const html = versoes[versoes.length - 1];
    if (!html) return;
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
  $('site-copiar').addEventListener('click', () => { const html = versoes[versoes.length - 1]; if (html) { G.copiarTexto(html); status('Código copiado.'); } });
  $('site-desfazer').addEventListener('click', () => { if (versoes.length > 1) { versoes.pop(); dados.guardar('site', versoes); mostrarSite(); status('Voltei à versão anterior.'); } });
  $('site-tela').addEventListener('click', () => { const f = $('site-previa'); if (f.requestFullscreen) f.requestFullscreen().catch(() => status('O navegador não deixou abrir em tela cheia.', true)); });

  // ---------------------------------------------------------------------------
  // A aba da chave (só de escrita: depois de guardada, não aparece mais)
  // ---------------------------------------------------------------------------
  function mostrarSemChave(sem) { $('sem-chave').hidden = !sem; }
  async function mostrarEstadoDaChave() {
    let e;
    try { e = await cofre.estado(); } catch (err) { $('chave-estado').textContent = `Não dá para guardar a chave neste navegador: ${err.message}.`; mostrarSemChave(true); return; }
    $('chave-estado').textContent = e.guardada ? `Chave guardada neste aparelho desde ${new Date(e.desde).toLocaleDateString('pt-BR')}. Ela não aparece mais, nem para você.` : 'Nenhuma chave guardada.';
    $('btn-apagar-chave').hidden = !e.guardada;
    mostrarSemChave(!e.guardada);
  }
  $('btn-guardar-chave').addEventListener('click', async () => {
    const campo = $('chave');
    const t = campo.value.trim();
    campo.value = ''; // sai da tela na hora
    if (!W.CHAVE_OK.test(t)) { status('Isso não parece uma chave do Gemini: ela começa com "AIza" e tem 39 letras e números.', true); return; }
    $('btn-guardar-chave').disabled = true;
    status('Conferindo a chave com o Google…');
    let conferida = false;
    let lista = null;
    try {
      lista = await lerListaDeModelos(t);
      conferida = true;
    } catch (e) {
      const c = e && e.classe;
      if (c && c.chaveRuim) { $('btn-guardar-chave').disabled = false; status(`O Google recusou essa chave: ${c.mensagem}.`, true); return; }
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

  // ---------------------------------------------------------------------------
  // Ajustes e abas
  // ---------------------------------------------------------------------------
  for (const r of document.querySelectorAll('input[name="seguranca"]')) r.addEventListener('change', () => { if (r.checked) { ajustes.seguranca = r.value; guardarAjustes(); status('Segurança da conversa: ' + (r.value === 'familia' ? 'família.' : 'padrão.')); } });
  $('filtro').addEventListener('change', () => { ajustes.filtro = $('filtro').checked; guardarAjustes(); });
  $('modelo-normal').addEventListener('change', () => { ajustes.modeloNormal = $('modelo-normal').value; guardarAjustes(); });
  $('modelo-ultra').addEventListener('change', () => { ajustes.modeloUltra = $('modelo-ultra').value; guardarAjustes(); });
  duploToque($('btn-apagar-tudo'), 'Toque de novo para apagar TUDO deste aparelho', async () => {
    if (parador) parador.abort();
    await cofre.apagarChave().catch(() => {});
    for (const k of ['modelos', 'conversa', 'site', 'ajustes']) await dados.apagar(k);
    escolha = null;
    conversa = [];
    versoes = [];
    pendente = null;
    pendenteSite = null;
    $('mensagens').textContent = '';
    $('site-resultado').hidden = true;
    aplicarAjustes(AJUSTES_PADRAO);
    status('Tudo apagado deste aparelho.');
    mostrarEstadoDaChave();
  });
  function abrirAba(nome) {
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
  (async () => {
    aplicarAjustes(await dados.ler('ajustes'));
    const guardada = await dados.ler('conversa');
    if (Array.isArray(guardada)) { conversa = guardada.filter((m) => m && (m.role === 'user' || m.role === 'model') && Array.isArray(m.parts)); desenharConversa(); }
    const sites = await dados.ler('site');
    if (Array.isArray(sites)) { versoes = sites.filter((h) => typeof h === 'string' && h.length <= W.MAX_HTML).slice(-20); mostrarSite(); }
    await mostrarEstadoDaChave();
    const m = await dados.ler('modelos');
    if (m && m.escolha) { escolha = m.escolha; mostrarModelos(); }
  })();
})();
