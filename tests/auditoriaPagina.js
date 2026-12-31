'use strict';
// v0.80.0: a auditoria de uma página no navegador de verdade (src/navegador.js), usada por tests/paginasAuditoria.test.js
// e tests/paginasEstados.test.js. Não é um teste (o nome não termina em .test.js).
//   - auditar(): roda dentro da página e devolve os problemas, um texto para cada (erros de layout, nomes, toques,
//     imagens, ids, títulos e regiões, contraste);
//   - criarSessao(nav): abrir uma página, emular a tela e o tema, conferir, e andar pelo Tab conferindo o foco.

/* global window, document, getComputedStyle */
function auditar() {
  const problemas = [];
  const vw = window.innerWidth;
  const visivel = (el) => {
    if (el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
  };
  const desc = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    else if (typeof el.className === 'string' && el.className.trim()) s += `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`;
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return t ? `${s} "${t}"` : s;
  };
  const nome = (el) => {
    const aria = el.getAttribute('aria-label');
    if (aria && aria.trim()) return aria.trim();
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
      if (t) return t;
    }
    if (el.labels && el.labels.length) {
      const t = [...el.labels].map((l) => l.textContent).join(' ').trim();
      if (t) return t;
    }
    if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) {
      const t = (el.textContent || '').trim();
      if (t) return t;
    }
    const titulo = el.getAttribute('title');
    if (titulo && titulo.trim()) return titulo.trim();
    if (el.tagName === 'INPUT' && ['submit', 'button', 'reset'].includes(el.type) && el.value) return el.value;
    const img = el.querySelector && el.querySelector('img[alt]');
    if (img && img.alt.trim()) return img.alt;
    return '';
  };

  if (!document.documentElement.lang) problemas.push('a página não diz a língua (<html lang>)');
  if (!document.title.trim()) problemas.push('a página não tem título');
  // v0.88.0: contra a largura do layout (clientWidth), não a da janela: no celular, uma página larga demais faz o Chrome
  // afastar o zoom, e a janela (innerWidth) cresce junto com ela — a Música saía 21 px para o lado e passava
  const largura = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > largura + 1) problemas.push(`rola para o lado (${document.documentElement.scrollWidth} px numa tela de ${largura})`);

  // títulos e regiões (WCAG 1.3.1 e 2.4.6): uma região principal, um h1 (pode ser só para o leitor de tela) e os
  // níveis sem pular (h1 → h3 sem h2)
  const existe = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const principais = [...document.querySelectorAll('main, [role=main]')].filter(existe);
  if (principais.length !== 1) problemas.push(`regiões principais (main): ${principais.length}, o certo é 1`);
  const titulos = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(existe);
  if (!titulos.some((h) => h.tagName === 'H1')) problemas.push('a página não tem um título h1');
  let nivelAntes = 0;
  for (const h of titulos) {
    const n = Number(h.tagName.slice(1));
    if (nivelAntes && n > nivelAntes + 1) problemas.push(`o título pula de h${nivelAntes} para h${n}: "${h.textContent.trim().slice(0, 40)}"`);
    nivelAntes = n;
  }

  // saindo da tela: o que não está dentro de um contêiner que rola ou corta
  const corta = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true;
    return false;
  };
  for (const el of document.querySelectorAll('body *')) {
    if (!visivel(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !corta(el)) {
      const pai = el.parentElement && el.parentElement.getBoundingClientRect();
      if (pai && (pai.right > vw + 1 || pai.left < -1)) continue; // o pai já conta
      problemas.push(`sai da tela: ${desc(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    }
  }

  const ids = new Map();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) problemas.push(`id repetido: ${id} (${n} vezes)`);

  const CONTROLES = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=switch], [role=checkbox]';
  for (const el of document.querySelectorAll(CONTROLES)) {
    if (!visivel(el)) continue;
    if (!nome(el)) {
      const exemplo = el.getAttribute('placeholder');
      problemas.push(exemplo ? `só o texto de exemplo como nome: ${desc(el)} ("${exemplo.slice(0, 30)}")` : `controle sem nome: ${desc(el)} ${el.outerHTML.slice(0, 100)}`);
    }
  }
  for (const el of document.querySelectorAll('[aria-hidden="true"]')) {
    for (const f of el.querySelectorAll(CONTROLES)) {
      if (visivel(f) && !f.disabled && f.getAttribute('tabindex') !== '-1') problemas.push(`recebe o foco dentro de aria-hidden: ${desc(f)}`);
    }
  }

  for (const el of document.querySelectorAll('button, a[href], [role=button], input[type=checkbox], input[type=radio], select')) {
    if (!visivel(el)) continue;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue; // link no meio do texto
    let r = el.getBoundingClientRect();
    if ((el.type === 'checkbox' || el.type === 'radio') && el.labels && el.labels.length) {
      let { left, top, right, bottom } = r; // tocar no rótulo marca a caixa: o alvo é a soma dos dois
      for (const l of el.labels) {
        const q = l.getBoundingClientRect();
        left = Math.min(left, q.left); top = Math.min(top, q.top); right = Math.max(right, q.right); bottom = Math.max(bottom, q.bottom);
      }
      r = { width: right - left, height: bottom - top };
    }
    if (Math.min(r.width, r.height) < 24) problemas.push(`alvo pequeno: ${desc(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }

  for (const img of document.querySelectorAll('img')) if (visivel(img) && !img.hasAttribute('alt')) problemas.push(`imagem sem alt: ${desc(img)}`);

  // v0.81.0: o que o leitor de tela e o controle por voz usam (WCAG 4.1.2, 1.3.1, 2.4.3 e 2.5.3)
  //   - toda referência por id existe; os valores ARIA são os da especificação; os papéis existem;
  //   - as abas ficam numa lista de abas e dizem se estão escolhidas;
  //   - nada interativo dentro de um botão ou link (o leitor de tela não anuncia o de dentro);
  //   - nenhum tabindex positivo (ele bagunça a ordem do Tab);
  //   - o nome de um controle contém o texto que aparece nele (quem usa a voz fala o que vê).
  for (const at of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-errormessage', 'aria-details', 'aria-flowto']) {
    for (const el of document.querySelectorAll(`[${at}]`)) {
      for (const id of el.getAttribute(at).split(/\s+/).filter(Boolean)) if (!document.getElementById(id)) problemas.push(`${at}="${id}" aponta para nada: ${desc(el)}`);
    }
  }
  for (const l of document.querySelectorAll('label[for]')) if (!document.getElementById(l.htmlFor)) problemas.push(`label for="${l.htmlFor}" aponta para nada`);
  const VALORES = {
    'aria-pressed': ['true', 'false', 'mixed'], 'aria-expanded': ['true', 'false'], 'aria-selected': ['true', 'false'], 'aria-checked': ['true', 'false', 'mixed'],
    'aria-hidden': ['true', 'false'], 'aria-current': ['page', 'step', 'location', 'date', 'time', 'true', 'false'], 'aria-live': ['off', 'polite', 'assertive'],
    'aria-modal': ['true', 'false'], 'aria-disabled': ['true', 'false'], 'aria-busy': ['true', 'false'], 'aria-invalid': ['true', 'false', 'grammar', 'spelling'],
    'aria-haspopup': ['true', 'false', 'menu', 'listbox', 'tree', 'grid', 'dialog'], 'aria-orientation': ['horizontal', 'vertical'],
  };
  for (const [at, ok] of Object.entries(VALORES)) for (const el of document.querySelectorAll(`[${at}]`)) if (!ok.includes(el.getAttribute(at))) problemas.push(`${at}="${el.getAttribute(at)}" não vale: ${desc(el)}`);
  const PAPEIS = new Set(['alert', 'alertdialog', 'application', 'article', 'banner', 'button', 'cell', 'checkbox', 'columnheader', 'combobox', 'complementary', 'contentinfo', 'definition', 'dialog', 'document', 'feed', 'figure', 'form', 'grid', 'gridcell', 'group', 'heading', 'img', 'link', 'list', 'listbox', 'listitem', 'log', 'main', 'marquee', 'math', 'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'navigation', 'none', 'note', 'option', 'presentation', 'progressbar', 'radio', 'radiogroup', 'region', 'row', 'rowgroup', 'rowheader', 'scrollbar', 'search', 'searchbox', 'separator', 'slider', 'spinbutton', 'status', 'switch', 'tab', 'table', 'tablist', 'tabpanel', 'term', 'textbox', 'timer', 'toolbar', 'tooltip', 'tree', 'treegrid', 'treeitem']);
  for (const el of document.querySelectorAll('[role]')) for (const r of el.getAttribute('role').split(/\s+/)) if (!PAPEIS.has(r)) problemas.push(`role="${r}" não existe: ${desc(el)}`);
  for (const t of document.querySelectorAll('[role=tab]')) {
    if (!t.closest('[role=tablist]')) problemas.push(`aba fora de uma lista de abas: ${desc(t)}`);
    if (!['true', 'false'].includes(t.getAttribute('aria-selected'))) problemas.push(`aba sem aria-selected: ${desc(t)}`);
  }
  const INTERATIVOS = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [tabindex]:not([tabindex="-1"])';
  for (const el of document.querySelectorAll('a[href], button, [role=button], [role=link]')) {
    for (const f of el.querySelectorAll(INTERATIVOS)) problemas.push(`interativo dentro de interativo: ${desc(f)} dentro de ${desc(el)}`);
  }
  for (const el of document.querySelectorAll('[tabindex]')) if (Number(el.getAttribute('tabindex')) > 0) problemas.push(`tabindex positivo: ${desc(el)}`);
  // um diálogo aberto tem nome (é o que o leitor de tela anuncia ao abrir)
  for (const d of document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog]')) {
    if (!visivel(d)) continue;
    const lb = d.getAttribute('aria-labelledby');
    const pelo = lb ? lb.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim() : '';
    if (!pelo && !(d.getAttribute('aria-label') || '').trim()) problemas.push(`diálogo sem nome: ${desc(d)}`);
  }
  const normal = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const textoVisivel = (el) => {
    let t = '';
    const andar = (n) => {
      if (n.nodeType === 3) { t += ` ${n.textContent}`; return; }
      if (n.nodeType !== 1 || n.getAttribute('aria-hidden') === 'true' || getComputedStyle(n).display === 'none') return;
      for (const f of n.childNodes) andar(f);
    };
    andar(el);
    return t;
  };
  for (const el of document.querySelectorAll('button[aria-label], a[aria-label], [role=button][aria-label], [role=tab][aria-label]')) {
    if (!visivel(el)) continue;
    const visto = normal(textoVisivel(el));
    if (!/\p{L}{2}/u.test(visto)) continue; // só um símbolo ou uma letra: não é um rótulo para falar
    if (!normal(el.getAttribute('aria-label')).includes(visto)) problemas.push(`o nome não contém o texto visível: "${visto.slice(0, 30)}" × aria-label "${el.getAttribute('aria-label').slice(0, 40)}" (${desc(el)})`);
  }

  // contraste: a cor do texto contra o fundo de verdade. v0.112.0: um degradê conta (cada cor dele é um fundo possível, e vale
  // a pior) e o que é meio transparente se mistura com o que está atrás; só uma foto (url) não dá para medir. Antes, tudo o
  // que tinha um degradê em algum pai ficava sem medir, e a página inteira ganhou um
  const daFuncao = (t) => {
    const n = t.slice(t.indexOf('(') + 1, -1).replace(/^srgb\s+/, '').split(/[\s,/]+/).filter(Boolean).map((x) => parseFloat(x) / (/%$/.test(x) ? 100 : 1));
    if (n.length < 3 || n.some(Number.isNaN)) return null;
    const k = t.startsWith('color(') ? 255 : 1; // color(srgb 0.1 0.2 0.3 / 0.5), como o navegador escreve um color-mix
    return { r: n[0] * k, g: n[1] * k, b: n[2] * k, a: n.length > 3 ? n[3] : 1 };
  };
  const coresDe = (txt) => (String(txt).match(/rgba?\([^)]*\)|color\(srgb [^)]*\)/g) || []).map(daFuncao).filter(Boolean);
  const rgb = (c) => coresDe(c)[0] || null;
  const lum = ({ r, g, b }) => {
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const misturar = (c, b) => ({ r: c.r * c.a + b.r * (1 - c.a), g: c.g * c.a + b.g * (1 - c.a), b: c.b * c.a + b.b * (1 - c.a), a: 1 });
  /** A pintura de um elemento (ou de uma camada ::before/::after dele): a cor e as cores do degradê; null se é uma foto. */
  const pintura = (cs) => {
    const img = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : '';
    if (/url\(|image-set\(|element\(/.test(img)) return null;
    const pontilhado = /^[\d.]+px/.test(cs.backgroundSize) && parseFloat(cs.backgroundSize) < 64; // os pontinhos de um quadro, não um fundo
    const c = rgb(cs.backgroundColor);
    return { cor: c && c.a > 0 ? c : null, paradas: pontilhado ? [] : coresDe(img) };
  };
  /** Todas as cores que podem estar atrás do texto de `el`, ou null quando há uma foto no caminho. */
  const fundos = (el) => {
    const camadas = [];
    for (let p = el; p; p = p.parentElement) {
      const caixa = p.getBoundingClientRect();
      // v0.80.0: uma camada (::before/::after) cobrindo o elemento entra na conta, como o amarelo da casa do último lance no xadrez
      for (const pseudo of ['::after', '::before']) {
        const ps = getComputedStyle(p, pseudo);
        if (!ps || ps.content === 'none' || ps.position !== 'absolute' || Number(ps.opacity) === 0) continue;
        if (!(parseFloat(ps.width) >= caixa.width * 0.9 && parseFloat(ps.height) >= caixa.height * 0.9)) continue;
        const x = pintura(ps);
        if (!x) return null;
        camadas.push(x);
      }
      const x = pintura(getComputedStyle(p));
      if (!x) return null;
      camadas.push(x);
      if ((x.cor && x.cor.a > 0.99) || (x.paradas.length && x.paradas.every((k) => k.a > 0.99))) break;
    }
    let atras = [{ r: 255, g: 255, b: 255, a: 1 }];
    for (const { cor, paradas } of camadas.reverse()) {
      if (cor) atras = atras.map((b) => misturar(cor, b));
      if (paradas.length) atras = paradas.flatMap((k) => atras.map((b) => misturar(k, b)));
      atras = [...new Map(atras.map((b) => [`${Math.round(b.r)},${Math.round(b.g)},${Math.round(b.b)}`, b])).values()].slice(0, 200);
    }
    return atras;
  };
  const vistos = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (!visivel(el)) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    // um texto com contorno (as peças brancas do xadrez) se lê pelo contorno
    const cor = rgb(parseFloat(cs.webkitTextStrokeWidth) >= 1 ? cs.webkitTextStrokeColor : cs.color);
    if (!cor || cor.a < 0.05) continue; // o texto pintado pelo degradê (background-clip: text)
    const possiveis = fundos(el);
    if (!possiveis) continue;
    const contra = (b) => { const [x, y] = [lum(misturar(cor, b)), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const bg = possiveis.reduce((pior, b) => (contra(b) < contra(pior) ? b : pior));
    const razao = contra(bg);
    const tam = parseFloat(cs.fontSize);
    const grande = tam >= 24 || (tam >= 18.66 && Number(cs.fontWeight) >= 700);
    if (razao < (grande ? 3 : 4.5)) {
      const chave = `${cs.color}|${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}`;
      if (!vistos.has(chave)) {
        vistos.add(chave);
        problemas.push(`contraste ${razao.toFixed(2)}:1: ${desc(el)} (${cs.color} sobre rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)}))`);
      }
    }
  }
  return problemas.slice(0, 30);
}

// O Tab, dentro da página. "comecar" guarda como cada elemento que recebe foco (e até 3 pais) aparece SEM o foco; a
// cada Tab, "passo" confere o elemento focado: visível, na tela, fora de aria-hidden e de inert, e com algum sinal de
// foco (o contorno, a sombra, a borda ou o fundo dele ou de um pai mudou: o :focus-within da caixa do chat conta).
function comecarTab() {
  const props = (x) => {
    const c = getComputedStyle(x);
    return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow, c.borderTopColor, c.borderBottomColor, c.borderLeftColor, c.backgroundColor, c.color, c.textDecorationLine].join('|');
  };
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const base = new Map();
  const FOCAVEIS = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';
  for (const el of document.querySelectorAll(FOCAVEIS)) {
    const cadeia = [el];
    for (let p = el.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) cadeia.push(p);
    base.set(el, cadeia.map(props));
  }
  window.__tabAuditoria = { base, props, vistos: [], parado: 0, ultimo: null };
  return base.size;
}
function passoTab() {
  const t = window.__tabAuditoria;
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { fim: false, problemas: [] };
  let d = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}`;
  if (!el.id && typeof el.className === 'string' && el.className.trim()) d += `.${el.className.trim().split(/\s+/)[0]}`;
  d += ` "${(el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 24)}"`;
  // um campo de data ou hora tem partes (dia, mês, ano): o Tab passa por elas sem sair do campo
  if (t.ultimo === el && /^(date|time|datetime-local|month|week)$/.test(el.type || '') && (t.partes = (t.partes || 0) + 1) < 5) return { fim: false, problemas: [] };
  if (t.ultimo === el) {
    // v0.112.0: numa página com um controle só (o Voltar), o Tab dá a volta e cai nele de novo: não é uma armadilha
    const outros = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]')]
      .filter((x) => x !== el && x.tabIndex >= 0 && !x.disabled && x.checkVisibility({ visibilityProperty: true }) && !x.closest('[inert]'));
    return { fim: true, problemas: outros.length ? [`o Tab não sai de ${d}`] : [], desc: d };
  }
  t.partes = 0;
  if (t.vistos.includes(el)) return { fim: true, problemas: [], desc: d }; // deu a volta
  t.ultimo = el;
  t.vistos.push(el);
  const problemas = [];
  // um campo de arquivo invisível por cima do botão (o rótulo): quem vê é o rótulo
  const rotulo = el.closest('label');
  const vis = Number(getComputedStyle(el).opacity) === 0 && rotulo && rotulo.getBoundingClientRect().width > 0 ? rotulo : el;
  const r = vis.getBoundingClientRect();
  const cs = getComputedStyle(vis);
  if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || Number(cs.opacity) === 0) problemas.push(`o foco foi para algo invisível: ${d}`);
  else if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) problemas.push(`o foco foi para fora da tela: ${d} [${Math.round(r.left)}, ${Math.round(r.top)}]`);
  if (el.closest('[aria-hidden="true"]')) problemas.push(`o foco foi para dentro de aria-hidden: ${d}`);
  if (el.closest('[inert]')) problemas.push(`o foco foi para dentro de inert: ${d}`);
  const antes = t.base.get(el);
  if (antes) {
    const cadeia = [el];
    for (let p = el.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) cadeia.push(p);
    const agora = cadeia.map(t.props);
    if (agora.every((v, i) => v === antes[i])) problemas.push(`sem sinal de foco: ${d}`);
  }
  return { fim: false, problemas, desc: d };
}

// v0.81.0: as animações sem fim que estão rodando (WCAG 2.2.2 e 2.3.3): com "menos movimento" não pode haver nenhuma
function animacoesSemFim() {
  const desc = (el) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${!el.id && typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : ''}` : '?');
  return document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity)
    .map((a) => `animação sem fim com "menos movimento": ${a.animationName || 'animação'} em ${desc(a.effect.target)}`);
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * v0.107.0: quem aprende (src/aprender.js), já com anotações de cada jeito (uma ensinada, uma tirada sozinha e usada, uma
 * parada, um caminho com passos, um estudo com a fonte) e um assunto por estudar. A IA é de mentira: escreve uma lição
 * quando a pessoa diz do que gosta.
 */
function aprendizDeExemplo(pasta) {
  const aprender = require('../src/aprender');
  const N = require('../src/site/publico/aprender-nucleo');
  const em = Date.now() - 86400000;
  const estado = N.lerEstado({ itens: [
    { id: 'exemplo1', tipo: 'fato', texto: 'A loja fecha às segundas', quando: ['loja'], prova: 'a loja fecha às segundas', em, pedida: true },
    { id: 'exemplo2', tipo: 'gosto', texto: 'Responder com exemplos de futebol', prova: 'gosto quando você usa futebol', em: em + 1, usos: 7, ajudou: 3, errou: 1, antes: { id: 'exemplo2', tipo: 'gosto', texto: 'Responder com exemplos', prova: 'gosto de exemplos', em } },
    { id: 'exemplo3', tipo: 'fato', texto: 'O carro é um Fiat antigo', quando: ['carro'], prova: 'meu carro é um Fiat antigo', em: em + 2, parada: true, errou: 2 },
    { id: 'exemplo4', tipo: 'receita', texto: 'Pôr a loja no ar', quando: ['loja', 'publicar'], passos: ['Rodar os testes', 'Montar com npm run build', 'Conferir o endereço'], prova: 'npm run build', em: em + 3 },
    { id: 'exemplo5', tipo: 'saber', texto: 'vulcões', quando: ['vulcões'], fatos: ['Um vulcão expele lava, gases e cinzas.', 'O Kilauea fica no Havaí.', 'O magma vira lava na superfície.'], fontes: [{ titulo: 'Vulcão', url: 'https://pt.wikipedia.org/wiki/Vulc%C3%A3o' }], nota: { sem: 1, com: 5, de: 5 }, em: em + 4 },
  ], lacunas: [{ id: 'lacuna01', assunto: 'fusão a frio', em, vezes: 2 }] });
  if (estado.itens.length !== 5 || estado.lacunas.length !== 1) throw new Error('o aprendizado de exemplo não passa no núcleo');
  aprender.guardado({ pasta }).gravar(estado);
  return aprender.criar({
    pasta, buscarFn: async () => { throw new Error('não consegui abrir a Wikipédia (sem internet?)'); },
    perguntarFn: async (p) => JSON.stringify({ licoes: /prefiro/.test(p.texto) ? [{ tipo: 'gosto', texto: 'Responder em tópicos curtos', prova: 'prefiro em tópicos curtos', quando: [] }] : [] }),
  });
}

/** As ações de sempre sobre um navegador do gemini-code (src/navegador.js). */
function criarSessao(nav) {
  const js = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
    return r.result ? r.result.value : undefined;
  };
  const esperar = async (expr, ms = 15000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      try { if (await js(expr)) return; } catch { /* trocando de página */ }
      await dormir(100);
    }
    throw new Error(`não aconteceu: ${expr}`);
  };
  const abrir = async (url, { espera = 700 } = {}) => {
    nav.tirarErros();
    await nav.abrir(url);
    await esperar('document.readyState === "complete"');
    await dormir(espera); // as chamadas da página ao servidor (histórico, estado) terminam
  };
  const emular = async (tela, tema, { menosMovimento = false } = {}) => {
    await nav.enviar('Emulation.setDeviceMetricsOverride', { width: tela.width, height: tela.height, deviceScaleFactor: 1, mobile: tela.mobile });
    await nav.enviar('Emulation.setTouchEmulationEnabled', tela.mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    await nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }, { name: 'prefers-reduced-motion', value: menosMovimento ? 'reduce' : 'no-preference' }] });
  };
  // v0.112.0: a cor no meio de uma transição não é a que a pessoa lê: espera acabarem as animações que têm fim. (Num Mac
  // lento do CI, 300 ms depois do toque, a transição de 0,12 s de um botão ainda estava no começo: o texto já era o do
  // botão ligado, e o fundo ainda o do desligado.)
  const assentar = () => esperar('document.getAnimations().every((a) => a.playState !== "running" || !a.effect || a.effect.getTiming().iterations === Infinity)', 5000).catch(() => {});
  /** Os problemas da página agora, mais os erros do console desde a última conferência. */
  const problemas = async () => { await assentar(); return [...nav.tirarErros(), ...(await js(`(${auditar.toString()})()`))]; };
  const tecla = async (key, code, vk, extra = {}) => {
    await nav.enviar('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...extra });
    await nav.enviar('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  };
  /** Anda pelo Tab até dar a volta (ou `max` paradas) e devolve os problemas do foco. As transições ficam desligadas
   *  por uma folha de estilo do próprio navegador (CDP), para a cor medida ser a final. */
  const teclado = async ({ max = 120 } = {}) => {
    await nav.enviar('DOM.enable');
    await nav.enviar('CSS.enable');
    const { frameTree } = await nav.enviar('Page.getFrameTree');
    const { styleSheetId } = await nav.enviar('CSS.createStyleSheet', { frameId: frameTree.frame.id });
    await nav.enviar('CSS.setStyleSheetText', { styleSheetId, text: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    await js(`(${comecarTab.toString()})()`);
    const achados = [];
    let paradas = 0;
    for (let i = 0; i < max; i++) {
      await tecla('Tab', 'Tab', 9);
      await dormir(20);
      const r = await js(`(${passoTab.toString()})()`);
      for (const p of r.problemas) if (!achados.includes(p)) achados.push(p);
      if (r.fim) break;
      if (r.desc) paradas++;
    }
    await nav.enviar('CSS.disable').catch(() => {});
    return { achados, paradas };
  };
  const animacoes = () => js(`(${animacoesSemFim.toString()})()`);
  /** v0.114.0: a página como ela está agora, no celular e no computador, nos dois temas (termina no computador, no claro). */
  /** Em cada tela e tema (`quais`: outras telas; `mais`: o que mais olhar em cada uma, uma lista de problemas). */
  const emTodas = async (quais = [[TELAS.celular, 'light'], [TELAS.celular, 'dark'], [TELAS.computador, 'dark'], [TELAS.computador, 'light']], mais = async () => []) => {
    const achados = [];
    for (const [tela, tema] of quais) {
      await emular(tela, tema);
      await dormir(150);
      achados.push(...[...await problemas(), ...await mais(tela)].map((p) => `${tela.nome}, ${tema}: ${p}`));
    }
    return achados;
  };
  return { js, esperar, abrir, emular, problemas, emTodas, tecla, teclado, animacoes };
}

const TELAS = Object.freeze({
  celular: Object.freeze({ nome: 'celular', width: 390, height: 844, mobile: true }),
  pequeno: Object.freeze({ nome: 'celular pequeno', width: 320, height: 640, mobile: true }),
  computador: Object.freeze({ nome: 'computador', width: 1280, height: 900, mobile: false }),
});
const PAGINAS = Object.freeze(['/', '/chat', '/chaves', '/dia', '/plugins', '/aprendizado', '/design', '/xadrez', '/biblia', '/treino', '/musica', '/estudo', '/bichinho', '/automacoes', '/funcoes', '/central']);

/** O servidor de testes da versão web só entrega os arquivos: a Central conta que o dela não está aqui (com ele, centralNavegador). */
const menosODaCentral = (problema) => !(problema.includes('status of 405') && problema.includes('/api/gc-backend/session'));

module.exports = { menosODaCentral, aprendizDeExemplo, auditar, comecarTab, passoTab, animacoesSemFim, criarSessao, dormir, TELAS, PAGINAS };
