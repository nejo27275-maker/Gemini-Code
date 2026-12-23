/* web-aprender.js (v0.107.0) — aprender sozinha na versão web (e no app do Android, que usa as mesmas páginas): o chat, o
 * modo voz, a página "O que eu aprendi" e o widget (que só usa o que ela já sabe). As regras são do núcleo
 * (aprender-nucleo.js, o mesmo do aparelho). Aqui, só o que é do navegador: onde fica guardado (cifrado, no cofre), com
 * quem a reflexão e o estudo falam (a IA que já responde no chat: nenhuma outra recebe o texto) e a busca na Wikipédia. */
(function () {
  'use strict';
  const N = window.GeminiAprender;
  const B = window.GeminiWebBase;
  const Mel = window.GeminiMelhorar;
  const CHAVE = 'aprendizado';
  const PRAZO_REFLEXAO_MS = 20000;
  const PRAZO_ESTUDO_MS = 120000;
  const PRAZO_WIKIPEDIA_MS = 15000;
  const MAX_WIKIPEDIA = 3 * 1024 * 1024;

  /** Um sinal com prazo que também para com o `sinal` de quem chamou. `soltar()` no fim. */
  function comPrazo(sinal, ms) {
    const ctrl = new AbortController();
    const parar = () => ctrl.abort();
    const prazo = setTimeout(parar, ms);
    if (sinal) { if (sinal.aborted) parar(); else sinal.addEventListener('abort', parar, { once: true }); }
    return { sinal: ctrl.signal, soltar() { clearTimeout(prazo); if (sinal) sinal.removeEventListener('abort', parar); } };
  }

  /** O JSON de um dos dois endereços fixos da Wikipédia (o núcleo monta a URL), sem cookie nem de onde veio. */
  async function buscar(url, { sinal } = {}) {
    if (!Object.values(N.WIKIS).includes(new URL(url).origin)) throw new Error('fora da Wikipédia');
    const p = comPrazo(sinal, PRAZO_WIKIPEDIA_MS);
    try {
      let r;
      try { r = await fetch(url, { headers: { accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: p.sinal }); } catch { throw new Error('não consegui abrir a Wikipédia (sem internet?)'); }
      if (!r.ok) throw new Error(`a Wikipédia respondeu com erro (HTTP ${r.status})`);
      const leitor = r.body.getReader();
      const letras = new TextDecoder();
      let texto = '';
      let total = 0;
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        total += value.length;
        if (total > MAX_WIKIPEDIA) { leitor.cancel().catch(() => {}); throw new Error('o artigo é grande demais'); }
        texto += letras.decode(value, { stream: true });
      }
      try { return JSON.parse(texto + letras.decode()); } catch { throw new Error('a Wikipédia respondeu algo que não entendi'); }
    } finally { p.soltar(); }
  }

  /**
   * Uma pergunta à IA (a reflexão ou o estudo), sempre a quem já responde no chat. No Gemini, a reflexão vai ao modelo
   * rápido; o estudo, ao que responde (é o que ELE sabe que está em prova). null: não há chave de ninguém.
   */
  async function perguntar(p, { sinal = null, estudo = false } = {}) {
    const S = window.GeminiWebServicos;
    const outra = S ? await S.outraIa() : null;
    if (!outra && !estudo) {
      const r = await B.perguntaCurta((o) => Mel.montarPergunta({ ...p, ...o }), sinal, PRAZO_REFLEXAO_MS);
      if (typeof r.texto === 'string') return r.texto;
      if (r.semChave) return null;
      throw new Error(r.motivo || 'parado');
    }
    const t = comPrazo(sinal, estudo ? PRAZO_ESTUDO_MS : PRAZO_REFLEXAO_MS);
    try {
      const r = await B.gerar({
        // outra IA responde pelo caminho do chat (o núcleo já pede "só o JSON"); no Gemini, o formato vai no pedido
        base: [{ role: 'user', parts: [{ text: p.texto }] }], sistema: p.sistema, ...(outra ? {} : { esquema: p.esquema }),
        ultra: false, filtrar: false, nivel: 'simples', sinal: t.sinal, aoVisivel: () => {},
      });
      if (r.trancado) throw Object.assign(new Error(r.erro), { trancado: true });
      if (r.semChave) return null;
      if (r.parado) throw new Error(sinal && sinal.aborted ? 'parado' : 'a IA demorou demais');
      if (r.erro) throw new Error(r.erro);
      return r.texto || '';
    } finally { t.soltar(); }
  }

  const comTrava = (fn) => (navigator.locks && typeof navigator.locks.request === 'function' ? navigator.locks.request('gemini-code-aprendizado', fn) : fn());
  window.GeminiWebAprender = N && B ? N.criarAprendiz({
    ler: () => B.dados.ler(CHAVE), gravar: (e) => B.dados.guardar(CHAVE, e), trava: comTrava, perguntar, buscar,
    acharSegredos: window.GeminiSegredos ? window.GeminiSegredos.acharSegredos : null,
  }) : null;
})();
