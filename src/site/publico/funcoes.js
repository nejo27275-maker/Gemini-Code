/* Todas as funções (v0.104.0): monta a página a partir de funcoes-nucleo.js. Cada função é um link de verdade (a
 * página, com a aba já escolhida, ou o chat com o pedido escrito); na versão web, a que só roda no aparelho aparece sem
 * link e com o motivo. A busca só filtra o que já está na página. Texto sempre por textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const F = window.FuncoesNucleo;
  const $ = (id) => document.getElementById(id);
  if (!G || !F) return;

  const versao = G.modo === 'web' ? 'web' : 'app';
  const cats = F.catalogo(versao);
  const elCats = $('categorias');
  const elBusca = $('busca');
  const elResumo = $('resumo');
  const elNada = $('nada');
  const elTudo = $('btn-abrir-tudo');
  $('versao').textContent = versao === 'web' ? 'Versão web' : 'App';

  function el(tag, props = {}, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'texto') e.textContent = v;
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v);
    }
    for (const f of filhos) if (f) e.append(f);
    return e;
  }
  const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function cartao(f) {
    const titulo = el('strong', { texto: f.nome });
    const desc = el('small', { texto: f.descricao });
    if (f.endereco) return el('a', { class: 'funcao', href: f.endereco }, titulo, desc, f.ponte ? el('small', { class: 'so-app', texto: `Na versão web: ${f.ponte}.` }) : null);
    return el('div', { class: 'funcao sem-acao' }, titulo, desc, el('small', { class: 'so-app', texto: `Só no app: ${f.motivo}.` }));
  }

  function montar() {
    const itens = [];
    cats.forEach((c, i) => {
      const total = c.sub.reduce((n, s) => n + s.funcoes.length, 0);
      const det = el('details', { class: 'categoria', 'data-categoria': c.id });
      if (i === 0) det.open = true;
      det.append(el('summary', {}, el('span', { class: 'cat-icone', 'aria-hidden': 'true', texto: c.icone }), el('span', { texto: c.nome }),
        el('span', { class: 'cat-conta', texto: `${total} ${total === 1 ? 'função' : 'funções'}` })));
      for (const s of c.sub) {
        const lista = el('ul', { class: 'funcoes' });
        for (const f of s.funcoes) {
          const li = el('li', {}, cartao(f));
          li.dataset.busca = semAcento(`${c.nome} ${s.nome} ${f.nome} ${f.descricao}`);
          lista.append(li);
          itens.push({ li, det, sub: null });
        }
        const sec = el('section', { class: 'subcategoria' }, el('h2', { texto: s.nome }), lista);
        det.append(sec);
        for (const it of itens) if (!it.sub && it.det === det) it.sub = sec;
      }
      elCats.append(det);
    });
    const { comAcao, soAparelho } = F.contar(versao);
    elResumo.textContent = soAparelho
      ? `${comAcao} funções aqui; ${soAparelho} só no app do celular ou no PC com o gemini-code.`
      : `${comAcao} funções, em ${cats.length} categorias.`;
    return itens;
  }

  const itens = montar();
  elTudo.addEventListener('click', () => {
    const abrir = elTudo.getAttribute('aria-pressed') !== 'true';
    for (const det of elCats.querySelectorAll('details')) det.open = abrir;
    elTudo.setAttribute('aria-pressed', String(abrir));
    elTudo.textContent = abrir ? 'Fechar tudo' : 'Abrir tudo';
  });
  elBusca.addEventListener('input', () => {
    const q = semAcento(elBusca.value.trim());
    let achou = 0;
    for (const it of itens) { const ok = !q || it.li.dataset.busca.includes(q); it.li.hidden = !ok; if (ok) achou++; }
    for (const sec of new Set(itens.map((i) => i.sub))) sec.hidden = ![...sec.querySelectorAll('li')].some((li) => !li.hidden);
    for (const det of elCats.querySelectorAll('details')) {
      const algum = [...det.querySelectorAll('li')].some((li) => !li.hidden);
      det.hidden = !algum;
      if (q && algum) det.open = true;
    }
    elNada.hidden = achou > 0;
  });
})();
