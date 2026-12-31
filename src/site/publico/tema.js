/* tema.js (v0.115.0) — o tema que a pessoa escolheu: claro, escuro ou, sem escolha, o do aparelho. Roda antes do primeiro
 * desenho de toda página (senão ela abriria clara e escureceria na frente da pessoa); na versão web, vai dentro do
 * web-inicio.js. A escolha fica só neste navegador. Quem muda as cores são as folhas de estilo (src/site/temaDaFolha.js);
 * quem precisa saber do tema no meio de um script pergunta a GeminiTema.escuro() e ouve o evento "gc-tema". */
(() => {
  const CHAVE = 'gc-tema';
  const raiz = document.documentElement;
  const doAparelho = window.matchMedia('(prefers-color-scheme: dark)');
  const valido = (t) => (t === 'claro' || t === 'escuro' ? t : '');
  // a cor da barra do navegador: a página traz a do claro e a do escuro; com um tema escolhido, as duas viram a dele
  const barras = [...document.querySelectorAll('meta[name="theme-color"][media]')].map((m) => [m, m.content]);
  let agora = '';
  function ler() { try { return valido(localStorage.getItem(CHAVE)); } catch { return ''; } } // sem armazenamento: o do aparelho
  function vestir(t) {
    agora = t;
    if (t) raiz.dataset.tema = t; else delete raiz.dataset.tema;
    const dele = t && barras.find(([m]) => m.media.includes(t === 'escuro' ? 'dark' : 'light'));
    for (const [m, cor] of barras) m.content = dele ? dele[1] : cor;
    window.dispatchEvent(new Event('gc-tema'));
  }
  vestir(ler());
  window.GeminiTema = Object.freeze({
    ler: () => agora,
    escuro: () => (agora ? agora === 'escuro' : doAparelho.matches),
    por(t) {
      try { if (valido(t)) localStorage.setItem(CHAVE, t); else localStorage.removeItem(CHAVE); } catch { /* vale até fechar a página */ }
      vestir(valido(t));
    },
  });
  doAparelho.addEventListener('change', () => { if (!agora) window.dispatchEvent(new Event('gc-tema')); });
  window.addEventListener('storage', (e) => { if (e.key === CHAVE || e.key === null) vestir(ler()); }); // outra aba do site trocou
})();
