/* web-pesquisa.js (v0.114.0) — a busca na internet, com as fontes, na versão web e no app: a mesma ferramenta "pesquisar" do
 * celular (src/pesquisa.js), com o navegador perguntando direto às fontes abertas (Banco Central, Open-Meteo, Wikipédia, Agência
 * Brasil...). Antes, sem a pesquisa do Google na chave (a grátis dos modelos novos não tem), o chat respondia de cabeça.
 *  - Aqui fica só o leve: a declaração que a IA lê e quem carrega o pacote (pesquisa-web.js), que vem quando alguém pesquisa.
 *  - O que sai do navegador é o que a tabela de docs/PESQUISA.md diz (o texto da busca, a cidade, a moeda, o pacote, o CEP), só
 *    para os endereços fixos dela, sem cookies e sem dizer de que página veio. A CSP das páginas recusa qualquer outro.
 *  - O Packagist e o Maven não deixam um site perguntar: a busca diz isso, e as outras fontes seguem.
 *  - A escolha da pessoa (Ajustes): 'on', 'abertas' (sem o Google) ou 'off'. */
(function () {
  'use strict';
  const B = window.GeminiWebBase;
  const mod = (nome) => window.GeminiModulos.carregar(nome);
  const PRAZO_ADIANTADA_MS = 4000; // a busca feita antes da IA não segura a resposta: passou disso, a mensagem vai sem ela
  const PRAZO_DO_PACOTE_MS = 3000;

  // ---------------------------------------------------------------------------
  // o pacote, do próprio site (o service worker já guardou)
  // ---------------------------------------------------------------------------
  const abrir = () => ({ P: mod('pesquisa.js'), R: mod('pesquisa/responder.js'), antesDaIA: mod('pesquisa/antes.js').antesDaIA });
  let nucleo = null;
  let carregando = null;
  function pronto() {
    if (nucleo) return Promise.resolve(nucleo);
    if (!carregando) {
      carregando = new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = '/pesquisa-web.js';
        s.async = true;
        s.onload = () => ok();
        s.onerror = () => { s.remove(); falha(new Error('não baixou')); };
        document.head.append(s);
      }).then(() => { nucleo = abrir(); return nucleo; }).catch((e) => { carregando = null; throw e; });
    }
    return carregando;
  }
  /** O pacote já fica pronto enquanto a pessoa escreve, se está guardado no aparelho (baixar pela rede disputaria com a conversa). */
  function esquentar() {
    if (modo() !== 'off' && navigator.serviceWorker && navigator.serviceWorker.controller) pronto().catch(() => {});
  }

  // ---------------------------------------------------------------------------
  // a rede do navegador
  // ---------------------------------------------------------------------------
  const modo = () => B.ajustes().pesquisa;
  /** O texto de um dos endereços fixos, com prazo e limite de tamanho (os erros em palavras, como no aparelho). */
  async function buscarNaRede(url, { signal = null, prazoMs, maximo } = {}) {
    const { P } = nucleo;
    const origem = new URL(url).origin;
    if (!Object.values(P.ENDERECOS).includes(origem)) throw new Error('fora da lista de fontes');
    if (P.SEM_SITE.includes(origem)) throw new Error('não deixa um site consultar (no celular e no computador, o gemini-code consulta)');
    const ctrl = new AbortController();
    let venceu = false;
    const prazo = setTimeout(() => { venceu = true; ctrl.abort(); }, prazoMs || P.LIMITES.prazoMs);
    const parar = () => ctrl.abort();
    if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', parar, { once: true }); }
    const porQue = (texto) => (signal && signal.aborted ? new Error('parado') : venceu ? new Error('demorou demais') : Object.assign(new Error(texto), { passageiro: true }));
    try {
      let r;
      try {
        r = await fetch(url, { headers: { accept: 'application/json, text/xml;q=0.9, */*;q=0.5' }, signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' });
      } catch { throw porQue('sem conexão'); }
      if (!r.ok) throw P.erroHttp(r.status);
      const leitor = r.body.getReader();
      const letras = new TextDecoder();
      let texto = '';
      let total = 0;
      for (;;) {
        let p;
        try { p = await leitor.read(); } catch { throw porQue('a conexão caiu no meio'); }
        if (p.done) return texto + letras.decode();
        total += p.value.length;
        if (total > (maximo || P.LIMITES.resposta_bytes)) throw new Error('respondeu grande demais');
        texto += letras.decode(p.value, { stream: true });
      }
    } finally {
      clearTimeout(prazo);
      ctrl.abort(); // (o que sobrou de uma resposta que não serviu para de baixar)
      if (signal) signal.removeEventListener('abort', parar);
    }
  }

  // ---------------------------------------------------------------------------
  // a ferramenta
  // ---------------------------------------------------------------------------
  /** O que a IA lê sobre a ferramenta, ou null: a busca está desligada, ou esta página não a tem (o widget). */
  function declaracao() {
    if (modo() === 'off') return null;
    try { return JSON.parse(JSON.stringify(mod('pesquisa/declaracao.js').declaracao)); } catch { return null; }
  }
  const temSegredo = (texto) => window.GeminiSegredos.acharSegredos(texto).length > 0;
  /**
   * Uma busca pedida pela IA: o texto que ela lê. `coleta` (novaColeta): as fontes deste pedido da pessoa, para mostrar
   * embaixo da resposta. `prazoMs`: o limite de cada fonte; `soAbertas`: sem o Google.
   */
  async function responder(args, { coleta = null, sinal = null, prazoMs = 0, soAbertas = false } = {}) {
    let n;
    try { n = await pronto(); } catch { return 'Erro: a busca na internet não carregou nesta página (confira a internet e tente de novo). Diga à pessoa que não deu para pesquisar.'; }
    const teto = prazoMs || n.P.LIMITES.prazoMs;
    return n.R.responder(args, {
      coleta, temSegredo, parado: () => Boolean(sinal && sinal.aborted),
      buscar: (url, o = {}) => {
        const ctrl = new AbortController();
        for (const s of [sinal, o.signal]) if (s) { if (s.aborted) ctrl.abort(); else s.addEventListener('abort', () => ctrl.abort(), { once: true }); }
        return buscarNaRede(url, { ...o, prazoMs: Math.min(o.prazoMs || n.P.LIMITES.prazoMs, teto), signal: ctrl.signal });
      },
      google: soAbertas || modo() !== 'on' ? null : (consulta) => B.pesquisarNoGoogle(consulta, n.P.corpoDoGoogle, sinal),
    });
  }
  /** As fontes de um pedido da pessoa (uma por resposta; igual à do aparelho, src/pesquisa/responder.js). */
  const novaColeta = () => ({ fontes: [], consultas: [], buscas: 0, feitas: new Map(), pai: null });

  /**
   * Antes da IA: a mensagem inteira é uma pergunta que uma fonte responde ("quanto está o dólar?", "que horas são em Tóquio?")?
   * Então o dado vai junto dela, e a IA responde num pedido só. '' quando não é, ou quando a fonte não respondeu a tempo.
   * `soCertas`: sem as notícias (com a pesquisa do Google na chave, ela responde melhor).
   */
  async function adiantar(texto, { coleta, sinal, soCertas = false, aoBuscar = () => {} }) {
    if (modo() === 'off') return '';
    let pode = true;
    try { pode = mod('pesquisa/declaracao.js').podeSerCerta(texto); } catch { /* (no widget, quem diz é o pacote) */ }
    if (!pode) return '';
    let relogio;
    const n = await Promise.race([pronto().catch(() => null), new Promise((ok) => { relogio = setTimeout(ok, PRAZO_DO_PACOTE_MS, null); })]);
    clearTimeout(relogio);
    const a = n ? n.antesDaIA(texto) : null;
    if (!a || (soCertas && !a.certa) || (sinal && sinal.aborted)) return '';
    aoBuscar();
    const achado = await responder({ consulta: a.consulta, tipo: a.tipo }, { coleta, sinal, prazoMs: PRAZO_ADIANTADA_MS, soAbertas: true });
    return n.R.achou(achado) ? achado : '';
  }

  window.GeminiWebPesquisa = Object.freeze({ declaracao, responder, adiantar, novaColeta, esquentar, PRAZO_ADIANTADA_MS });
})();
