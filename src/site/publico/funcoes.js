/* Todas as funções (v0.104.0): monta a página a partir de funcoes-nucleo.js. Cada função é um link de verdade (a
 * página, com a aba já escolhida, ou o chat com o pedido escrito); na versão web, a que só roda no aparelho aparece sem
 * link e com o motivo. A busca só filtra o que já está na página. Texto sempre por textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const F = window.FuncoesNucleo;
  const D = window.DesenhosNucleo;
  const $ = (id) => document.getElementById(id);
  if (!G || !F || !D) return;

  const versao = G.modo === 'web' ? 'web' : 'app';
  const elCats = $('categorias');
  const elBusca = $('busca');
  const elNada = $('nada');
  const elTudo = $('btn-abrir-tudo');
  $('versao').textContent = versao === 'web' ? 'Versão web' : 'App';
  $('resumo').textContent = F.resumo(versao);

  const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const { categorias, itens } = F.montar(document, versao, (desenho) => D.ladrilho(desenho, document));
  for (const it of itens) it.busca = semAcento(`${it.c.nome} ${it.s.nome} ${it.f.nome} ${it.f.descricao}`);
  // na versão web, a primeira categoria já veio pronta (webCommands.js): ela fica como está, e só as outras são trocadas
  const pronta = elCats.firstElementChild;
  if (pronta && pronta.isEqualNode(categorias[0])) {
    const partes = (det) => [...det.querySelectorAll('li, section')];
    const daqui = partes(categorias[0]);
    const naPagina = partes(pronta);
    for (const it of itens) for (const k of ['li', 'sub']) if (daqui.includes(it[k])) it[k] = naPagina[daqui.indexOf(it[k])];
    while (elCats.children.length > 1) elCats.lastElementChild.remove();
    elCats.append(...categorias.slice(1));
  } else elCats.replaceChildren(...categorias);
  elTudo.addEventListener('click', () => {
    const abrir = elTudo.getAttribute('aria-pressed') !== 'true';
    for (const det of elCats.querySelectorAll('details')) det.open = abrir;
    elTudo.setAttribute('aria-pressed', String(abrir));
    elTudo.textContent = abrir ? 'Fechar tudo' : 'Abrir tudo';
  });
  elBusca.addEventListener('input', () => {
    const q = semAcento(elBusca.value.trim());
    let achou = 0;
    for (const it of itens) { const ok = !q || it.busca.includes(q); it.li.hidden = !ok; if (ok) achou++; }
    for (const sec of new Set(itens.map((i) => i.sub))) sec.hidden = ![...sec.querySelectorAll('li')].some((li) => !li.hidden);
    for (const det of elCats.querySelectorAll('details')) {
      const algum = [...det.querySelectorAll('li')].some((li) => !li.hidden);
      det.hidden = !algum;
      if (q && algum) det.open = true;
    }
    elNada.hidden = achou > 0;
  });
})();
