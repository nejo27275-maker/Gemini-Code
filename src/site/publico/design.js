/* design.js (v0.59.0) — o criador de design do gemini-code (estilo Figma): a tela, as ferramentas (formas, texto,
 * caneta de curvas, lápis, pincel com pressão, marca-texto, borracha, imagem), seleção com alças e encaixe, camadas,
 * propriedades (inclusive a fonte das letras, do aparelho ou enviada), desfazer, abrir/salvar/exportar e a IA que vê
 * o desenho e mexe no quadro.
 * Dois jeitos de rodar: "site" (servido pelo gemini-code: salva na pasta do projeto, a IA é o agente) e "sozinho"
 * (o app exportado para qualquer navegador, inclusive o iPhone: salva no aparelho e a IA usa a chave da pessoa).
 * Tudo o que vai para a tela passa pelo núcleo (design-nucleo.js), que valida e escapa; o texto da IA entra só pelo
 * Markdown de comum.js, montado elemento por elemento. */
(function () {
  'use strict';
  const N = window.DesignNucleo;
  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const MODO = (document.querySelector('meta[name="gc-modo"]') || {}).content === 'sozinho' ? 'sozinho' : 'site';
  // o design pedido no endereço (#d=nome): lido antes de lerToken limpar o fragmento
  const pedidoInicial = (/[#&]d=([A-Za-z0-9_-]{1,80})/.exec(location.hash) || [])[1] || '';
  const token = MODO === 'site' && G ? G.lerToken() : '';
  const api = MODO === 'site' && G ? G.criarApi(token) : null;

  const tela = $('tela');
  const vistaG = $('vista');
  const mundoG = $('mundo');
  const sobreG = $('sobre');
  const defsEl = $('defs');
  const ta = $('editor-texto');
  const area = $('area');

  const est = {
    cena: N.novaCena(),
    arquivo: null,
    versao: null, // a marca da versão gravada que esta página conhece (o servidor recusa gravar por cima de outra)
    sel: [],
    ferramenta: 'mover',
    vista: { x: 40, y: 40, z: 1 },
    hist: N.criarHistorico(),
    ultimoRetrato: '[]',
    op: null,
    caneta: null,
    textoEditando: null,
    textoAntes: '',
    textoNovo: false,
    copiados: null,
    estilo: { cor: '#18181b', preenchimento: '#6366f1', espessura: { ...N.ESPESSURA_DO_MODO } },
    sujo: false,
    iaOcupada: false,
    espaco: false,
    hover: null,
    guias: [],
    area: null,
    borracha: null,
  };
  const arred = (n) => Math.round(n * 100) / 100;
  const svg = (tag) => document.createElementNS(SVGNS, tag);
  const h = (tag, props = {}, ...filhos) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'texto') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) el.append(f);
    return el;
  };

  // ---------------------------------------------------------------------------
  // Avisos
  // ---------------------------------------------------------------------------
  let timerDica = null;
  function dica(texto, ms = 2600) {
    const d = $('dica');
    d.textContent = texto;
    d.classList.add('visivel');
    clearTimeout(timerDica);
    timerDica = setTimeout(() => d.classList.remove('visivel'), ms);
  }
  const status = (t) => { $('salvo').textContent = t; };

  // ---------------------------------------------------------------------------
  // Medida do texto (a de verdade, com a fonte carregada)
  // ---------------------------------------------------------------------------
  const medidor = document.createElement('canvas').getContext('2d');
  function medir(texto, el) {
    medidor.font = N.fonteCss(el);
    return medidor.measureText(texto).width + Math.max(0, [...texto].length - 1) * (el.espacamento || 0);
  }
  function ajustarTexto(el) {
    const b = N.caixaDoTexto(el, medir);
    if (!el.larguraFixa) el.w = b.w;
    el.h = b.h;
  }
  /** A fonte existe neste aparelho? (o texto muda de largura com ela; sem ela, cai na de reserva) */
  const cacheFontes = new Map();
  function fonteExiste(css) {
    if (N.GENERICAS.includes(css) || est.cena.fontes.some((f) => f.nome === css)) return true;
    if (cacheFontes.has(css)) return cacheFontes.get(css);
    const larg = (f) => { medidor.font = `72px ${f}`; return medidor.measureText('mmmmmmmmmmlli WQ@#').width; };
    const existe = larg(`"${css}", monospace`) !== larg('monospace') || larg(`"${css}", serif`) !== larg('serif');
    cacheFontes.set(css, existe);
    return existe;
  }

  // ---------------------------------------------------------------------------
  // Imagens e fontes: data: <-> blob/ArrayBuffer
  // ---------------------------------------------------------------------------
  function bytesDeDataUrl(d) {
    const b64 = d.slice(d.indexOf(',') + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const blobDeDataUrl = (d) => new Blob([bytesDeDataUrl(d)], { type: d.slice(5, d.indexOf(';')) });
  function base64(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const lerDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  const carregarImagem = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('não deu para abrir a imagem')); i.src = url; });

  // na tela, as imagens vão por blob: (um data: de vários MB refeito a cada quadro deixaria tudo lento)
  const urlsRecurso = new Map();
  function cenaParaTela() {
    const recursos = {};
    for (const [id, r] of Object.entries(est.cena.recursos)) {
      let u = urlsRecurso.get(id);
      if (!u || u.dados !== r.dados) {
        if (u) URL.revokeObjectURL(u.url);
        u = { dados: r.dados, url: URL.createObjectURL(blobDeDataUrl(r.dados)) };
        urlsRecurso.set(id, u);
      }
      recursos[id] = { ...r, dados: u.url };
    }
    return { ...est.cena, recursos };
  }

  // ---------------------------------------------------------------------------
  // Desenhar: a cena (só o que mudou) e, por cima, a seleção (em pixels da tela)
  // ---------------------------------------------------------------------------
  const cache = new Map();
  let ultimosDefs = '';
  let agendado = false;
  function redesenhar() {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(() => { agendado = false; desenharCena(); desenharSobre(); });
  }

  function desenharCena() {
    const cena = cenaParaTela();
    const filhos = new Map();
    for (const el of est.cena.elementos) {
      const k = el.pai || '';
      if (!filhos.has(k)) filhos.set(k, []);
      filhos.get(k).push(el);
    }
    const vivos = new Set();
    const no = (el) => {
      vivos.add(el.id);
      let reg = cache.get(el.id);
      if (!reg || reg.tipo !== el.tipo) {
        reg = { tipo: el.tipo, g: svg('g'), assin: '', defs: '' };
        reg.g.setAttribute('data-id', el.id);
        if (el.tipo === 'quadro') { reg.corpo = svg('g'); reg.filhos = svg('g'); reg.g.append(reg.corpo, reg.filhos); }
        cache.set(el.id, reg);
      }
      const editando = est.textoEditando === el.id;
      const assin = JSON.stringify(el) + (editando ? '#' : '');
      if (reg.assin !== assin) {
        const defs = [];
        const markup = N.elementoSvg(el, cena, { medir, defs });
        if (el.tipo === 'quadro') {
          reg.corpo.innerHTML = markup;
          if (el.recortar) {
            const c = N.caixa(el);
            defs.push(`<clipPath id="cq-${el.id}"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}"${el.raio ? ` rx="${el.raio}"` : ''}/></clipPath>`);
            reg.filhos.setAttribute('clip-path', `url(#cq-${el.id})`);
          } else reg.filhos.removeAttribute('clip-path');
        } else reg.g.innerHTML = markup;
        reg.g.style.opacity = editando ? '0' : '';
        reg.defs = defs.join('');
        reg.assin = assin;
      }
      if (el.tipo === 'quadro') reg.filhos.replaceChildren(...(filhos.get(el.id) || []).map(no));
      return reg.g;
    };
    mundoG.replaceChildren(...(filhos.get('') || []).map(no));
    for (const id of [...cache.keys()]) if (!vivos.has(id)) cache.delete(id);
    const defs = [...cache.values()].map((r) => r.defs).join('');
    if (defs !== ultimosDefs) { defsEl.innerHTML = defs; ultimosDefs = defs; }
    const v = est.vista;
    vistaG.setAttribute('transform', `translate(${arred(v.x)} ${arred(v.y)}) scale(${v.z})`);
  }

  const paraTela = (x, y) => [x * est.vista.z + est.vista.x, y * est.vista.z + est.vista.y];
  const ALCAS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const ehLinha = (el) => el.tipo === 'linha' || el.tipo === 'seta';
  /** As alças de um elemento, em pixels da tela. */
  function alcasDe(el) {
    if (ehLinha(el)) return { p1: paraTela(el.x, el.y), p2: paraTela(el.x + el.w, el.y + el.h) };
    const c = N.caixa(el);
    const m = N.centro(el);
    const pts = { nw: [c.x, c.y], n: [c.x + c.w / 2, c.y], ne: [c.x + c.w, c.y], e: [c.x + c.w, c.y + c.h / 2], se: [c.x + c.w, c.y + c.h], s: [c.x + c.w / 2, c.y + c.h], sw: [c.x, c.y + c.h], w: [c.x, c.y + c.h / 2] };
    const out = {};
    for (const k of ALCAS) { const r = N.girarPonto(pts[k][0], pts[k][1], m.x, m.y, el.rot || 0); out[k] = paraTela(r.x, r.y); }
    if (el.tipo !== 'quadro') { const t = N.girarPonto(c.x + c.w / 2, c.y - 26 / est.vista.z, m.x, m.y, el.rot || 0); out.giro = paraTela(t.x, t.y); }
    return out;
  }
  function contornoNaTela(el) {
    if (ehLinha(el)) { const a = paraTela(el.x, el.y); const b = paraTela(el.x + el.w, el.y + el.h); return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`; }
    const c = N.caixa(el);
    const m = N.centro(el);
    const cs = [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]].map(([x, y]) => { const r = N.girarPonto(x, y, m.x, m.y, el.rot || 0); return paraTela(r.x, r.y); });
    return `M${cs.map((p) => `${arred(p[0])} ${arred(p[1])}`).join('L')}Z`;
  }

  function desenharSobre() {
    const v = est.vista;
    const p = [];
    for (const el of est.cena.elementos) {
      if (el.tipo !== 'quadro' || el.pai || !el.visivel) continue;
      const [sx, sy] = paraTela(el.x, el.y);
      p.push(`<text class="rotulo-quadro${est.sel.includes(el.id) ? ' selecionado' : ''}" data-quadro="${N.escAttr(el.id)}" x="${arred(sx)}" y="${arred(sy - 6)}">${N.esc(el.nome || 'Quadro')}</text>`);
    }
    if (est.hover && !est.sel.includes(est.hover)) { const el = N.porId(est.cena, est.hover); if (el) p.push(`<path class="sel-hover" d="${contornoNaTela(el)}"/>`); }
    const sel = selecionados();
    for (const el of sel) p.push(`<path class="sel-caixa" d="${contornoNaTela(el)}"/>`);
    if (sel.length > 1) {
      const c = N.caixaDeTodos(sel);
      const a = paraTela(c.x, c.y);
      p.push(`<rect class="sel-caixa" x="${arred(a[0])}" y="${arred(a[1])}" width="${arred(c.w * v.z)}" height="${arred(c.h * v.z)}"/>`);
    }
    if (sel.length === 1 && !sel[0].travado && !est.op?.tipo?.startsWith('traco')) {
      const al = alcasDe(sel[0]);
      for (const [k, [x, y]] of Object.entries(al)) {
        if (k === 'giro') p.push(`<circle class="alca-giro" cx="${arred(x)}" cy="${arred(y)}" r="5"/>`);
        else p.push(`<rect class="alca" x="${arred(x - 4.5)}" y="${arred(y - 4.5)}" width="9" height="9" rx="2"/>`);
      }
    }
    for (const g of est.guias) {
      if (g.eixo === 'x') { const x = arred(g.pos * v.z + v.x); p.push(`<line class="guia" x1="${x}" y1="0" x2="${x}" y2="100000"/>`); } else { const y = arred(g.pos * v.z + v.y); p.push(`<line class="guia" x1="0" y1="${y}" x2="100000" y2="${y}"/>`); }
    }
    if (est.area) { const a = paraTela(est.area.x, est.area.y); p.push(`<rect class="area-sel" x="${arred(a[0])}" y="${arred(a[1])}" width="${arred(est.area.w * v.z)}" height="${arred(est.area.h * v.z)}"/>`); }
    // o traço sendo desenhado e a curva da caneta, no espaço do desenho
    const mundo = [];
    const op = est.op;
    if (op && op.tipo === 'traco' && op.pontos.length) {
      const cor = N.escAttr(est.estilo.cor);
      const esp = est.estilo.espessura[op.modo];
      if (op.modo === 'pincel') mundo.push(`<path d="${N.contornoDoPincel(op.pontos, esp)}" fill="${cor}"/>`);
      else mundo.push(`<path d="${N.dDoTraco(op.pontos)}" fill="none" stroke="${cor}" stroke-width="${esp}" stroke-linecap="round" stroke-linejoin="round"${op.modo === 'marcador' ? ' opacity="0.45"' : ''}/>`);
    }
    if (est.caneta && est.caneta.nos.length) {
      const nos = est.caneta.nos;
      mundo.push(`<path d="${N.dDosNos(nos, false)}" fill="none" stroke="${N.escAttr(est.estilo.cor)}" stroke-width="${est.estilo.espessura.caneta}"/>`);
      if (est.caneta.hover && !op) { const u = nos[nos.length - 1]; mundo.push(`<path class="previa" d="M${u.x} ${u.y}C${u.sx} ${u.sy} ${est.caneta.hover.x} ${est.caneta.hover.y} ${est.caneta.hover.x} ${est.caneta.hover.y}" vector-effect="non-scaling-stroke"/>`); }
    }
    if (mundo.length) p.push(`<g transform="translate(${arred(v.x)} ${arred(v.y)}) scale(${v.z})">${mundo.join('')}</g>`);
    if (est.caneta) {
      est.caneta.nos.forEach((n, i) => {
        const [x, y] = paraTela(n.x, n.y);
        if (n.sx !== n.x || n.sy !== n.y) {
          const [ax, ay] = paraTela(n.ex, n.ey);
          const [bx, by] = paraTela(n.sx, n.sy);
          p.push(`<path class="alca-caneta" d="M${arred(ax)} ${arred(ay)}L${arred(bx)} ${arred(by)}"/><circle class="no-caneta" cx="${arred(bx)}" cy="${arred(by)}" r="3"/>`);
        }
        p.push(`<circle class="no-caneta${i === 0 ? ' primeiro' : ''}" cx="${arred(x)}" cy="${arred(y)}" r="5"/>`);
      });
    }
    if (est.borracha) { const [x, y] = paraTela(est.borracha.x, est.borracha.y); p.push(`<circle class="borracha-cursor" cx="${arred(x)}" cy="${arred(y)}" r="${raioBorracha() * v.z}"/>`); }
    sobreG.innerHTML = p.join('');
  }

  // ---------------------------------------------------------------------------
  // Vista: arrastar e zoom
  // ---------------------------------------------------------------------------
  const ZMIN = 0.05;
  const ZMAX = 32;
  function atualizarZoom() { $('btn-zoom').textContent = `${Math.round(est.vista.z * 100)}%`; }
  function zoomEm(pt, fator) {
    const v = est.vista;
    const z = Math.min(ZMAX, Math.max(ZMIN, v.z * fator));
    const wx = (pt.x - v.x) / v.z;
    const wy = (pt.y - v.y) / v.z;
    v.z = z;
    v.x = pt.x - wx * z;
    v.y = pt.y - wy * z;
    if (est.textoEditando) posicionarEditor(N.porId(est.cena, est.textoEditando));
    atualizarZoom();
    redesenhar();
  }
  const centroDaTela = () => { const r = tela.getBoundingClientRect(); return { x: r.width / 2, y: r.height / 2 }; };
  function verCaixa(c, margem = 40) {
    const r = tela.getBoundingClientRect();
    if (!c || !r.width) return;
    const z = Math.min(ZMAX, Math.max(ZMIN, Math.min((r.width - margem * 2) / Math.max(c.w, 1), (r.height - margem * 2) / Math.max(c.h, 1))));
    est.vista = { z, x: r.width / 2 - (c.x + c.w / 2) * z, y: r.height / 2 - (c.y + c.h / 2) * z };
    atualizarZoom();
    redesenhar();
  }
  const verTudo = () => verCaixa(N.caixaDeTodos(est.cena.elementos.filter((e) => e.visivel)) || { x: 0, y: 0, w: 400, h: 400 });
  const verSelecao = () => { const s = selecionados(); if (s.length) verCaixa(N.caixaDeTodos(s), 80); };

  // ---------------------------------------------------------------------------
  // Seleção e mudanças
  // ---------------------------------------------------------------------------
  const selecionados = () => est.sel.map((id) => N.porId(est.cena, id)).filter(Boolean);
  const selecionadoUnico = () => { const s = selecionados(); return s.length === 1 ? s[0] : null; };
  function selecionar(ids) {
    est.sel = [...new Set(ids)].filter((id) => N.porId(est.cena, id));
    atualizarPainel();
    atualizarCamadas();
    redesenhar();
  }
  function alternarSelecao(id) { selecionar(est.sel.includes(id) ? est.sel.filter((x) => x !== id) : [...est.sel, id]); }

  /** O que muda junto quando a seleção se move: os selecionados e o que mora nos quadros selecionados. */
  function idsParaMover() {
    const ids = new Set();
    for (const el of selecionados()) {
      if (el.travado) continue;
      ids.add(el.id);
      if (el.tipo === 'quadro') for (const d of N.descendentes(est.cena, el.id)) if (!d.travado) ids.add(d.id);
    }
    return [...ids];
  }

  function confirmar() {
    const r = N.retrato(est.cena);
    if (est.hist.registrar(r)) { est.ultimoRetrato = r; marcarSujo(); }
    atualizarBotoesHistorico();
    atualizarCamadas();
  }
  function aplicarRetrato(r) {
    est.cena.elementos = JSON.parse(r);
    est.ultimoRetrato = r;
    est.sel = est.sel.filter((id) => N.porId(est.cena, id));
    marcarSujo();
    atualizarBotoesHistorico();
    atualizarPainel();
    atualizarCamadas();
    redesenhar();
  }
  function desfazer() { if (est.textoEditando) terminarTexto(); if (est.iaOcupada) return; const r = est.hist.desfazer(); if (r) aplicarRetrato(r); }
  function refazer() { if (est.iaOcupada) return; const r = est.hist.refazer(); if (r) aplicarRetrato(r); }
  function atualizarBotoesHistorico() { $('btn-desfazer').disabled = !est.hist.podeDesfazer(); $('btn-refazer').disabled = !est.hist.podeRefazer(); }
  /** Volta ao último estado confirmado (um segundo dedo no meio de um desenho, por exemplo). */
  function cancelarOp() {
    if (!est.op) return;
    est.op = null;
    est.guias = [];
    est.area = null;
    est.cena.elementos = JSON.parse(est.ultimoRetrato);
    est.sel = est.sel.filter((id) => N.porId(est.cena, id));
    redesenhar();
  }

  /** Muda propriedades dos selecionados (validadas pelo núcleo). */
  function mudar(props, { registrar = true } = {}) {
    for (const id of est.sel) {
      const i = est.cena.elementos.findIndex((e) => e.id === id);
      if (i < 0) continue;
      const novo = N.validarElemento({ ...est.cena.elementos[i], ...props }, { recursos: est.cena.recursos });
      if (!novo) continue;
      if (novo.tipo === 'texto') ajustarTexto(novo);
      est.cena.elementos[i] = novo;
    }
    redesenhar();
    if (registrar) confirmar();
  }

  function adicionar(el, { selecionarNovo = true } = {}) {
    if (!el) return null;
    if (el.pai === null && el.tipo !== 'quadro') el.pai = N.quadroPara(est.cena, el);
    est.cena.elementos.push(el);
    if (selecionarNovo) selecionar([el.id]);
    return el;
  }

  function apagarSelecao() {
    const ids = new Set();
    for (const el of selecionados()) {
      if (el.travado) continue;
      ids.add(el.id);
      if (el.tipo === 'quadro') for (const d of N.descendentes(est.cena, el.id)) ids.add(d.id);
    }
    if (!ids.size) return;
    est.cena.elementos = est.cena.elementos.filter((e) => !ids.has(e.id));
    selecionar([]);
    confirmar();
  }

  /** Cópias com ids novos (os filhos dos quadros vão junto, apontando para o quadro novo). */
  function clonar(els, dx, dy) {
    const mapa = new Map();
    const todos = [];
    const incluir = (el) => { if (mapa.has(el.id)) return; mapa.set(el.id, N.novoId()); todos.push(el); if (el.tipo === 'quadro') N.descendentes(est.cena, el.id).forEach(incluir); };
    els.forEach(incluir);
    return todos.map((el) => ({ ...JSON.parse(JSON.stringify(el)), id: mapa.get(el.id), x: arred(el.x + dx), y: arred(el.y + dy), pai: el.pai && mapa.has(el.pai) ? mapa.get(el.pai) : el.pai }));
  }
  function duplicarSelecao({ deslocar = 16 } = {}) {
    const els = selecionados();
    if (!els.length) return;
    const copias = clonar(els, deslocar, deslocar);
    est.cena.elementos.push(...copias);
    const novos = new Set(copias.map((c) => c.id));
    selecionar(copias.filter((c) => !c.pai || !novos.has(c.pai)).map((c) => c.id));
    confirmar();
  }
  function copiar() {
    const els = selecionados();
    if (!els.length) return;
    const todos = clonar(els, 0, 0);
    const recursos = {};
    for (const el of todos) if (el.recurso && est.cena.recursos[el.recurso]) recursos[el.recurso] = est.cena.recursos[el.recurso];
    est.copiados = { elementos: todos, recursos };
    dica(`${els.length === 1 ? 'Copiado' : `${els.length} copiados`}`);
  }
  function colar() {
    if (!est.copiados) return;
    Object.assign(est.cena.recursos, est.copiados.recursos);
    const copias = clonar(est.copiados.elementos.filter((e) => !e.pai || !est.copiados.elementos.some((x) => x.id === e.pai)), 24, 24)
      .map((e) => N.validarElemento(e, { recursos: est.cena.recursos })).filter(Boolean);
    est.cena.elementos.push(...copias);
    selecionar(copias.filter((c) => !copias.some((x) => x.id === c.pai)).map((c) => c.id));
    est.copiados = { ...est.copiados, elementos: copias };
    confirmar();
  }

  /**
   * A ordem (frente/trás) entre os irmãos (o mesmo quadro). Os selecionados andam numa ordem que mantém a ordem entre
   * eles (para a frente: o de baixo primeiro; um passo acima: o de cima primeiro, senão um passaria o outro).
   */
  function ordem(dir) {
    const els = est.cena.elementos;
    const indice = (id) => els.findIndex((e) => e.id === id);
    const crescente = dir === 'frente' || dir === 'abaixo';
    const ids = est.sel.filter((id) => indice(id) >= 0).sort((a, b) => (crescente ? indice(a) - indice(b) : indice(b) - indice(a)));
    let mudou = false;
    for (const id of ids) {
      const i = indice(id);
      const el = els[i];
      const irmaos = [];
      els.forEach((e, k) => { if (e.pai === el.pai) irmaos.push(k); });
      const pos = irmaos.indexOf(i);
      const alvo = dir === 'frente' ? irmaos.length - 1 : dir === 'tras' ? 0 : dir === 'acima' ? Math.min(irmaos.length - 1, pos + 1) : Math.max(0, pos - 1);
      if (alvo === pos) continue;
      // tirar e pôr no índice do irmão-alvo deixa o elemento logo depois dele (subindo) ou logo antes (descendo)
      const destino = irmaos[alvo];
      els.splice(i, 1);
      els.splice(destino, 0, el);
      mudou = true;
    }
    if (!mudou) return;
    redesenhar();
    confirmar();
  }

  function alinharSel(modo) {
    const els = selecionados();
    if (!els.length) return;
    let ref = null;
    if (els.length === 1) { const q = els[0].pai && N.porId(est.cena, els[0].pai); if (!q) return dica('Selecione dois ou mais, ou um elemento dentro de um quadro.'); ref = N.caixa(q); }
    const pos = N.alinhar(els, modo, ref);
    moverPara(pos);
  }
  function distribuirSel(eixo) {
    const els = selecionados();
    if (els.length < 3) return dica('Distribuir precisa de 3 ou mais.');
    moverPara(N.distribuir(els, eixo));
  }
  /** Move elementos para posições novas (e o que mora nos quadros movidos vai junto). */
  function moverPara(pos) {
    for (const [id, p] of Object.entries(pos)) {
      const el = N.porId(est.cena, id);
      if (!el || el.travado) continue;
      const dx = p.x - el.x;
      const dy = p.y - el.y;
      el.x = p.x;
      el.y = p.y;
      if (el.tipo === 'quadro') for (const d of N.descendentes(est.cena, el.id)) { d.x = arred(d.x + dx); d.y = arred(d.y + dy); }
    }
    redesenhar();
    confirmar();
    atualizarPainel();
  }
  function reatribuirPais(ids) {
    for (const id of ids) {
      const el = N.porId(est.cena, id);
      if (el) el.pai = N.quadroPara(est.cena, el);
    }
  }

  // ---------------------------------------------------------------------------
  // Ponteiro (mouse, dedo e caneta)
  // ---------------------------------------------------------------------------
  const ponteiros = new Map();
  let pinca = null;
  const pontoTela = (e) => { const r = tela.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const paraMundo = (p) => ({ x: (p.x - est.vista.x) / est.vista.z, y: (p.y - est.vista.y) / est.vista.z });
  const pressao = (e) => (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5);
  const ferramentaAtual = () => (est.espaco ? 'mao' : est.ferramenta);
  const raioBorracha = () => 12 / est.vista.z + 2;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const meio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  function alcaEm(el, pt) {
    const al = alcasDe(el);
    let melhor = null;
    for (const [k, [x, y]] of Object.entries(al)) { const d = Math.hypot(pt.x - x, pt.y - y); if (d <= 14 && (!melhor || d < melhor.d)) melhor = { k, d }; }
    return melhor && melhor.k;
  }

  tela.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button === 1) { e.preventDefault(); est.op = { tipo: 'pan', inicio: pontoTela(e), vista0: { ...est.vista } }; return; }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { tela.setPointerCapture(e.pointerId); } catch { /* já solto */ }
    ponteiros.set(e.pointerId, pontoTela(e));
    if (ponteiros.size === 2) {
      cancelarOp();
      const [a, b] = [...ponteiros.values()];
      pinca = { d0: Math.max(1, dist(a, b)), m0: meio(a, b), vista0: { ...est.vista } };
      return;
    }
    if (ponteiros.size > 2 || pinca) return;
    apertar(e);
  });
  tela.addEventListener('pointermove', (e) => {
    if (ponteiros.has(e.pointerId)) ponteiros.set(e.pointerId, pontoTela(e));
    if (pinca) {
      if (ponteiros.size < 2) return;
      const [a, b] = [...ponteiros.values()];
      const z = Math.min(ZMAX, Math.max(ZMIN, pinca.vista0.z * (dist(a, b) / pinca.d0)));
      const m = meio(a, b);
      const wx = (pinca.m0.x - pinca.vista0.x) / pinca.vista0.z;
      const wy = (pinca.m0.y - pinca.vista0.y) / pinca.vista0.z;
      est.vista = { z, x: m.x - wx * z, y: m.y - wy * z };
      atualizarZoom();
      redesenhar();
      return;
    }
    mover(e);
  });
  const soltarPonteiro = (e) => {
    ponteiros.delete(e.pointerId);
    if (pinca) { if (!ponteiros.size) pinca = null; return; }
    soltar(e);
  };
  tela.addEventListener('pointerup', soltarPonteiro);
  tela.addEventListener('pointercancel', (e) => { ponteiros.delete(e.pointerId); if (!ponteiros.size) pinca = null; cancelarOp(); });
  tela.addEventListener('pointerleave', () => { if (est.hover || est.borracha) { est.hover = null; est.borracha = null; redesenhar(); } });
  tela.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomEm(pontoTela(e), Math.exp(-e.deltaY * 0.01));
    else { est.vista.x -= e.deltaX; est.vista.y -= e.deltaY; redesenhar(); }
  }, { passive: false });
  tela.addEventListener('dblclick', (e) => {
    if (est.caneta) { terminarCaneta(false); return; }
    const w = paraMundo(pontoTela(e));
    const el = N.elementoEm(est.cena, w.x, w.y, { tol: 6 / est.vista.z });
    if (el && el.tipo === 'texto') { selecionar([el.id]); editarTexto(el.id); }
  });

  function apertar(e) {
    const pt = pontoTela(e);
    const w = paraMundo(pt);
    const f = ferramentaAtual();
    if (f === 'mao') { est.op = { tipo: 'pan', inicio: pt, vista0: { ...est.vista } }; tela.classList.add('arrastando-mao'); return; }
    if (est.iaOcupada) { dica('A IA está mexendo no quadro: espere terminar ou pare.'); return; }
    if (est.textoEditando) terminarTexto();
    if (f === 'mover') { apertarMover(e, pt, w); return; }
    if (f === 'quadro' || f === 'retangulo' || f === 'elipse') { est.op = { tipo: 'forma', ferr: f, inicio: w, id: null }; return; }
    if (f === 'linha' || f === 'seta') { est.op = { tipo: 'linha', ferr: f, inicio: w, id: null }; return; }
    if (f === 'texto') {
      const el = N.elementoEm(est.cena, w.x, w.y, { tol: 4 / est.vista.z });
      if (el && el.tipo === 'texto' && !el.travado) { selecionar([el.id]); editarTexto(el.id); return; }
      est.op = { tipo: 'texto', inicio: w };
      return;
    }
    if (f === 'caneta') { apertarCaneta(w, pt); return; }
    if (f === 'lapis' || f === 'pincel' || f === 'marcador') { est.op = { tipo: 'traco', modo: f, pontos: [[w.x, w.y, pressao(e)]] }; redesenhar(); return; }
    if (f === 'borracha') { est.op = { tipo: 'borracha', apagados: 0 }; apagarEm(w); }
  }

  function apertarMover(e, pt, w) {
    const unico = selecionadoUnico();
    if (unico && !unico.travado) {
      const a = alcaEm(unico, pt);
      if (a === 'giro') {
        const m = N.centro(unico);
        est.op = { tipo: 'girar', id: unico.id, m, rot0: unico.rot, ang0: Math.atan2(w.y - m.y, w.x - m.x) * 180 / Math.PI };
        return;
      }
      if (a === 'p1' || a === 'p2') { est.op = { tipo: 'ponta', id: unico.id, qual: a, el0: { ...unico } }; return; }
      if (a) { est.op = { tipo: 'redim', id: unico.id, alca: a, el0: JSON.parse(JSON.stringify(unico)), c0: N.caixa(unico) }; return; }
    }
    const rotulo = e.target && e.target.closest ? e.target.closest('[data-quadro]') : null;
    let alvo = rotulo ? N.porId(est.cena, rotulo.getAttribute('data-quadro')) : N.elementoEm(est.cena, w.x, w.y, { tol: 6 / est.vista.z });
    // o fundo de um quadro com coisas dentro: seleção por área (como no Figma); o quadro vazio é pego e arrastado
    if (alvo && !rotulo && alvo.tipo === 'quadro' && !alvo.pai && N.descendentes(est.cena, alvo.id).length && !est.sel.includes(alvo.id)) alvo = null;
    if (alvo) {
      if (e.shiftKey) { alternarSelecao(alvo.id); return; }
      if (!est.sel.includes(alvo.id)) selecionar([alvo.id]);
      if (e.altKey) duplicarSelecao({ deslocar: 0 });
      const ids = idsParaMover();
      est.op = { tipo: 'mover', inicio: w, originais: new Map(ids.map((id) => { const el = N.porId(est.cena, id); return [id, { x: el.x, y: el.y }]; })), topo: est.sel.filter((id) => ids.includes(id)), moveu: false, clicado: alvo.id };
      return;
    }
    if (!e.shiftKey) selecionar([]);
    est.op = { tipo: 'area', inicio: w, adicionar: e.shiftKey, base: [...est.sel] };
  }

  function apertarCaneta(w, pt) {
    if (!est.caneta) { est.caneta = { nos: [] }; dica('Toque para cada ponto; arraste para curvar. Toque no primeiro ponto para fechar, ou no último para terminar.', 4000); }
    const nos = est.caneta.nos;
    if (nos.length >= 2) {
      const [px, py] = paraTela(nos[0].x, nos[0].y);
      if (Math.hypot(pt.x - px, pt.y - py) < 14) { terminarCaneta(true); return; }
      const u = nos[nos.length - 1];
      const [ux, uy] = paraTela(u.x, u.y);
      if (Math.hypot(pt.x - ux, pt.y - uy) < 14) { terminarCaneta(false); return; }
    }
    nos.push({ x: w.x, y: w.y, ex: w.x, ey: w.y, sx: w.x, sy: w.y });
    est.op = { tipo: 'caneta-alca', i: nos.length - 1, inicio: w };
    redesenhar();
  }
  function terminarCaneta(fechado) {
    const c = est.caneta;
    est.caneta = null;
    est.op = null;
    if (c && c.nos.length >= 2) {
      const el = N.caminhoDosNos(c.nos, { fechado, cor: est.estilo.cor, espessura: est.estilo.espessura.caneta });
      if (el) { adicionar(el); confirmar(); }
    }
    redesenhar();
  }

  function apagarEm(w) {
    const r = raioBorracha();
    const antes = est.cena.elementos.length;
    est.cena.elementos = est.cena.elementos.filter((el) => el.travado || !(el.tipo === 'caminho' || ehLinha(el)) || !N.tocaElemento(el, w.x, w.y, r));
    if (est.op && est.op.tipo === 'borracha') est.op.apagados += antes - est.cena.elementos.length;
    est.borracha = w;
    redesenhar();
  }

  function estiloDaForma(tipo) {
    if (tipo === 'quadro') return {};
    if (tipo === 'linha' || tipo === 'seta') return { contorno: est.estilo.cor };
    return { preenchimento: est.estilo.preenchimento };
  }

  function mover(e) {
    const pt = pontoTela(e);
    const w = paraMundo(pt);
    const op = est.op;
    const v = est.vista;
    if (!op) {
      const f = ferramentaAtual();
      if (f === 'mover' && e.pointerType === 'mouse') {
        const el = N.elementoEm(est.cena, w.x, w.y, { tol: 6 / v.z });
        const id = el ? el.id : null;
        if (id !== est.hover) { est.hover = id; redesenhar(); }
      } else if (f === 'borracha') { est.borracha = w; redesenhar(); } else if (f === 'caneta' && est.caneta) { est.caneta.hover = w; redesenhar(); }
      return;
    }
    switch (op.tipo) {
      case 'pan':
        est.vista.x = op.vista0.x + pt.x - (op.inicio.x);
        est.vista.y = op.vista0.y + pt.y - (op.inicio.y);
        redesenhar();
        break;
      case 'mover': {
        let dx = w.x - op.inicio.x;
        let dy = w.y - op.inicio.y;
        if (!op.moveu && Math.hypot(dx, dy) * v.z < 3) return;
        op.moveu = true;
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        est.guias = [];
        if (!e.ctrlKey && !e.metaKey) {
          const topo = op.topo.map((id) => { const o = op.originais.get(id); const el = N.porId(est.cena, id); return el && { ...el, x: o.x + dx, y: o.y + dy }; }).filter(Boolean);
          const movendo = N.caixaDeTodos(topo);
          if (movendo) {
            const outras = [];
            for (const el of est.cena.elementos) { if (!op.originais.has(el.id) && el.visivel) outras.push(N.caixaGirada(el)); if (outras.length > 600) break; }
            const s = N.encaixar(movendo, outras, 6 / v.z);
            dx += s.dx;
            dy += s.dy;
            est.guias = s.guias;
          }
        }
        for (const [id, o] of op.originais) { const el = N.porId(est.cena, id); if (el) { el.x = arred(o.x + dx); el.y = arred(o.y + dy); } }
        redesenhar();
        break;
      }
      case 'area': {
        est.area = { x: Math.min(op.inicio.x, w.x), y: Math.min(op.inicio.y, w.y), w: Math.abs(w.x - op.inicio.x), h: Math.abs(w.y - op.inicio.y) };
        redesenhar();
        break;
      }
      case 'redim': {
        const el = N.porId(est.cena, op.id);
        if (!el) return;
        const el0 = op.el0;
        const m0 = N.centro(el0);
        const local = N.girarPonto(w.x, w.y, m0.x, m0.y, -(el0.rot || 0));
        const proporcional = el0.tipo === 'imagem' ? !e.shiftKey : e.shiftKey;
        let nova = N.redimensionar(op.c0, op.alca, local.x, local.y, { proporcional, doCentro: e.altKey });
        if (el0.tipo === 'texto') nova = { ...nova, y: op.c0.y, h: op.c0.h };
        // girado: o canto oposto fica no lugar (sem isto o elemento escorrega ao crescer)
        if (el0.rot && !e.altKey) {
          const oposto = { n: 's', s: 'n', e: 'w', w: 'e', ne: 'sw', sw: 'ne', nw: 'se', se: 'nw' }[op.alca];
          const ptAlca = (c, k) => [c.x + (k.includes('e') ? c.w : k.includes('w') ? 0 : c.w / 2), c.y + (k.includes('s') ? c.h : k.includes('n') ? 0 : c.h / 2)];
          const [ax, ay] = ptAlca(op.c0, oposto);
          const fixo = N.girarPonto(ax, ay, m0.x, m0.y, el0.rot);
          const [bx, by] = ptAlca(nova, oposto);
          const agora = N.girarPonto(bx, by, nova.x + nova.w / 2, nova.y + nova.h / 2, el0.rot);
          nova = { ...nova, x: arred(nova.x + fixo.x - agora.x), y: arred(nova.y + fixo.y - agora.y) };
        }
        const novo = N.comCaixa(el0, nova);
        if (el0.tipo === 'texto') { novo.larguraFixa = true; ajustarTexto(novo); }
        Object.assign(el, novo);
        redesenhar();
        break;
      }
      case 'girar': {
        const el = N.porId(est.cena, op.id);
        if (!el) return;
        let rot = op.rot0 + Math.atan2(w.y - op.m.y, w.x - op.m.x) * 180 / Math.PI - op.ang0;
        if (e.shiftKey) rot = Math.round(rot / 15) * 15;
        el.rot = arred(((rot % 360) + 540) % 360 - 180);
        redesenhar();
        break;
      }
      case 'ponta': {
        const el = N.porId(est.cena, op.id);
        if (!el) return;
        const fim = { x: op.el0.x + op.el0.w, y: op.el0.y + op.el0.h };
        const ini = { x: op.el0.x, y: op.el0.y };
        let p = w;
        const ref = op.qual === 'p1' ? fim : ini;
        if (e.shiftKey) p = angulo45(ref, w);
        if (op.qual === 'p1') { el.x = arred(p.x); el.y = arred(p.y); el.w = arred(fim.x - p.x); el.h = arred(fim.y - p.y); } else { el.w = arred(p.x - ini.x); el.h = arred(p.y - ini.y); }
        redesenhar();
        break;
      }
      case 'forma': {
        if (!op.id && Math.hypot(w.x - op.inicio.x, w.y - op.inicio.y) * v.z < 4) return;
        if (!op.id) {
          const el = N.validarElemento({ tipo: op.ferr, x: op.inicio.x, y: op.inicio.y, w: 1, h: 1, nome: op.ferr === 'quadro' ? `Quadro ${est.cena.elementos.filter((x) => x.tipo === 'quadro').length + 1}` : '', ...estiloDaForma(op.ferr) });
          est.cena.elementos.push(el);
          op.id = el.id;
          est.sel = [el.id];
        }
        const el = N.porId(est.cena, op.id);
        let dx = w.x - op.inicio.x;
        let dy = w.y - op.inicio.y;
        if (e.shiftKey) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
        if (e.altKey) { el.x = arred(op.inicio.x - Math.abs(dx)); el.y = arred(op.inicio.y - Math.abs(dy)); el.w = arred(Math.abs(dx) * 2); el.h = arred(Math.abs(dy) * 2); } else {
          el.x = arred(Math.min(op.inicio.x, op.inicio.x + dx)); el.y = arred(Math.min(op.inicio.y, op.inicio.y + dy)); el.w = arred(Math.abs(dx)); el.h = arred(Math.abs(dy));
        }
        redesenhar();
        break;
      }
      case 'linha': {
        if (!op.id && Math.hypot(w.x - op.inicio.x, w.y - op.inicio.y) * v.z < 4) return;
        if (!op.id) {
          const el = N.validarElemento({ tipo: op.ferr, x: op.inicio.x, y: op.inicio.y, w: 0, h: 0, ...estiloDaForma(op.ferr) });
          est.cena.elementos.push(el);
          op.id = el.id;
          est.sel = [el.id];
        }
        const el = N.porId(est.cena, op.id);
        const p = e.shiftKey ? angulo45(op.inicio, w) : w;
        el.w = arred(p.x - op.inicio.x);
        el.h = arred(p.y - op.inicio.y);
        redesenhar();
        break;
      }
      case 'texto':
        est.area = { x: Math.min(op.inicio.x, w.x), y: Math.min(op.inicio.y, w.y), w: Math.abs(w.x - op.inicio.x), h: Math.abs(w.y - op.inicio.y) };
        redesenhar();
        break;
      case 'traco': {
        const eventos = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
        for (const ce of (eventos.length ? eventos : [e])) {
          if (op.pontos.length >= N.LIMITES.pontos) break;
          const q = paraMundo(pontoTela(ce));
          const u = op.pontos[op.pontos.length - 1];
          if (Math.hypot(q.x - u[0], q.y - u[1]) * v.z < 0.8) continue;
          op.pontos.push([q.x, q.y, pressao(ce)]);
        }
        redesenhar();
        break;
      }
      case 'caneta-alca': {
        const n = est.caneta && est.caneta.nos[op.i];
        if (!n || Math.hypot(w.x - op.inicio.x, w.y - op.inicio.y) * v.z < 3) return;
        n.sx = w.x; n.sy = w.y; n.ex = 2 * n.x - w.x; n.ey = 2 * n.y - w.y;
        redesenhar();
        break;
      }
      case 'borracha':
        apagarEm(w);
        break;
      default:
    }
  }

  function angulo45(a, b) {
    const ang = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d };
  }

  function soltar(e) {
    const op = est.op;
    est.op = null;
    est.guias = [];
    est.area = null;
    tela.classList.remove('arrastando-mao');
    if (!op) return;
    const w = paraMundo(pontoTela(e));
    switch (op.tipo) {
      case 'mover':
        if (op.moveu) { reatribuirPais(op.topo); confirmar(); } else if (!e.shiftKey && est.sel.length > 1) selecionar([op.clicado]);
        break;
      case 'area':
        if (Math.abs(w.x - op.inicio.x) * est.vista.z > 3 || Math.abs(w.y - op.inicio.y) * est.vista.z > 3) {
          const caixaArea = { x: Math.min(op.inicio.x, w.x), y: Math.min(op.inicio.y, w.y), w: Math.abs(w.x - op.inicio.x), h: Math.abs(w.y - op.inicio.y) };
          const ids = N.selecionarArea(est.cena, caixaArea);
          selecionar(op.adicionar ? [...op.base, ...ids] : ids);
        }
        break;
      case 'redim':
      case 'girar':
      case 'ponta':
        confirmar();
        break;
      case 'forma': {
        let el = op.id && N.porId(est.cena, op.id);
        if (!el) {
          const tam = op.ferr === 'quadro' ? { w: 390, h: 844 } : { w: 120, h: 120 };
          el = N.validarElemento({ tipo: op.ferr, x: op.inicio.x, y: op.inicio.y, ...tam, nome: op.ferr === 'quadro' ? `Quadro ${est.cena.elementos.filter((x) => x.tipo === 'quadro').length + 1}` : '', ...estiloDaForma(op.ferr) });
          est.cena.elementos.push(el);
        }
        el.pai = N.quadroPara(est.cena, el);
        selecionar([el.id]);
        escolherFerramenta('mover');
        confirmar();
        break;
      }
      case 'linha': {
        let el = op.id && N.porId(est.cena, op.id);
        if (!el) { el = N.validarElemento({ tipo: op.ferr, x: op.inicio.x, y: op.inicio.y, w: 120, h: 0, ...estiloDaForma(op.ferr) }); est.cena.elementos.push(el); }
        el.pai = N.quadroPara(est.cena, el);
        selecionar([el.id]);
        escolherFerramenta('mover');
        confirmar();
        break;
      }
      case 'texto': {
        const largo = Math.abs(w.x - op.inicio.x) * est.vista.z > 20;
        const el = N.validarElemento({ tipo: 'texto', texto: '', x: Math.min(op.inicio.x, w.x), y: Math.min(op.inicio.y, w.y), w: largo ? Math.abs(w.x - op.inicio.x) : 10, h: 30, larguraFixa: largo, cor: est.estilo.cor, tamanho: Math.round(24 / Math.max(0.25, Math.min(4, est.vista.z)) / 2) * 2 || 24 });
        ajustarTexto(el);
        adicionar(el);
        escolherFerramenta('mover');
        editarTexto(el.id, { novo: true });
        break;
      }
      case 'traco': {
        const el = N.caminhoDoTraco(op.pontos, op.modo, { cor: est.estilo.cor, espessura: est.estilo.espessura[op.modo] });
        if (el) { adicionar(el, { selecionarNovo: false }); confirmar(); }
        break;
      }
      case 'borracha':
        est.borracha = null;
        if (op.apagados) { est.sel = est.sel.filter((id) => N.porId(est.cena, id)); confirmar(); }
        break;
      default:
    }
    redesenhar();
    atualizarPainel();
  }

  // ---------------------------------------------------------------------------
  // Texto: editar no lugar
  // ---------------------------------------------------------------------------
  function posicionarEditor(el) {
    if (!el) return;
    const v = est.vista;
    const b = N.caixaDoTexto(el, medir);
    const c = N.caixa(el);
    const [x, y] = paraTela(c.x, c.y);
    const s = ta.style;
    s.left = `${x}px`;
    s.top = `${y}px`;
    s.width = `${(el.larguraFixa ? Math.abs(el.w) : Math.max(b.w, el.tamanho)) * v.z + 6}px`;
    s.height = `${Math.max(b.h, el.tamanho * el.alturaLinha) * v.z + 4}px`;
    s.fontFamily = N.cssDaFonte(el.fonte);
    s.fontSize = `${el.tamanho * v.z}px`;
    s.fontWeight = String(el.peso);
    s.fontStyle = el.italico ? 'italic' : 'normal';
    s.lineHeight = String(el.alturaLinha);
    s.letterSpacing = `${el.espacamento * v.z}px`;
    s.color = el.cor === 'none' ? 'inherit' : el.cor;
    s.textAlign = { esquerda: 'left', centro: 'center', direita: 'right', justificado: 'justify' }[el.alinhamento];
    s.textTransform = { normal: 'none', maiusculas: 'uppercase', minusculas: 'lowercase', titulo: 'capitalize' }[el.caixa];
    s.transform = el.rot ? `rotate(${el.rot}deg)` : '';
    s.transformOrigin = 'center';
    ta.classList.toggle('fixo', el.larguraFixa);
  }
  function editarTexto(id, { novo = false } = {}) {
    const el = N.porId(est.cena, id);
    if (!el || el.tipo !== 'texto' || el.travado) return;
    est.textoEditando = id;
    est.textoAntes = el.texto;
    est.textoNovo = novo;
    ta.value = el.texto;
    ta.hidden = false;
    posicionarEditor(el);
    ta.focus();
    if (!novo) ta.select();
    redesenhar();
  }
  function terminarTexto() {
    const id = est.textoEditando;
    if (!id) return;
    est.textoEditando = null;
    ta.hidden = true;
    const el = N.porId(est.cena, id);
    if (el && !el.texto.trim()) {
      est.cena.elementos = est.cena.elementos.filter((e) => e.id !== id);
      est.sel = est.sel.filter((x) => x !== id);
      if (!est.textoNovo) confirmar();
    } else if (el) {
      ajustarTexto(el);
      if (el.texto !== est.textoAntes || est.textoNovo) confirmar();
    }
    redesenhar();
    atualizarPainel();
  }
  ta.addEventListener('input', () => {
    const el = N.porId(est.cena, est.textoEditando);
    if (!el) return;
    el.texto = N.textoLimpo(ta.value, N.LIMITES.texto);
    ajustarTexto(el);
    posicionarEditor(el);
    redesenhar();
  });
  ta.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); terminarTexto(); }
  });
  ta.addEventListener('blur', () => terminarTexto());

  // ---------------------------------------------------------------------------
  // Ferramentas e teclado
  // ---------------------------------------------------------------------------
  const CLASSES_FERR = { mao: 'ferr-mao', quadro: 'ferr-forma', retangulo: 'ferr-forma', elipse: 'ferr-forma', linha: 'ferr-forma', seta: 'ferr-forma', texto: 'ferr-texto', caneta: 'ferr-desenho', lapis: 'ferr-desenho', pincel: 'ferr-desenho', marcador: 'ferr-desenho', borracha: 'ferr-borracha' };
  const DICAS_FERR = {
    quadro: 'Arraste para desenhar um quadro (ou toque para um do tamanho de celular).', texto: 'Toque para escrever; arraste para uma caixa de texto com largura fixa.',
    lapis: 'Desenhe com o dedo ou a caneta.', pincel: 'Pincel: com caneta, mais grosso onde você aperta.', marcador: 'Marca-texto: grosso e transparente.',
    borracha: 'Passe por cima dos traços para apagar.', mao: 'Arraste para mover a tela. Dois dedos: zoom.',
  };
  function escolherFerramenta(f) {
    if (est.caneta && f !== 'caneta') terminarCaneta(false);
    if (est.textoEditando) terminarTexto();
    if (f === 'imagem') { $('arq-imagem').click(); return; }
    est.ferramenta = f;
    for (const b of document.querySelectorAll('[data-ferramenta]')) b.setAttribute('aria-pressed', String(b.dataset.ferramenta === f));
    tela.setAttribute('class', `tela ${CLASSES_FERR[f] || ''}`.trim()); // SVG: className é só leitura
    if (DICAS_FERR[f]) dica(DICAS_FERR[f]);
    est.hover = null;
    redesenhar();
    atualizarPainel();
  }
  $('ferramentas').addEventListener('click', (e) => { const b = e.target.closest('[data-ferramenta]'); if (b) escolherFerramenta(b.dataset.ferramenta); });
  // a página "Todas as funções" pediu "Imagem no quadro": o navegador só abre o seletor de arquivo com um toque
  document.addEventListener('gc-aba-pedida', (e) => {
    if (e.detail && e.detail.aba === 'imagem') dica('Toque em Imagem (o botão marcado) para escolher a foto do aparelho.', 6000);
  });
  $('ferramentas').addEventListener('click', () => { for (const b of document.querySelectorAll('.chamar-atencao')) b.classList.remove('chamar-atencao'); }, true);
  $('cor-rapida').addEventListener('input', (e) => {
    est.estilo.cor = N.cor(e.target.value, est.estilo.cor);
    const s = selecionados();
    if (s.length && s.every((el) => el.tipo === 'texto' || el.tipo === 'caminho' || ehLinha(el))) {
      mudar(s[0].tipo === 'texto' ? { cor: est.estilo.cor } : s[0].tipo === 'caminho' ? { cor: est.estilo.cor } : { contorno: est.estilo.cor }, { registrar: false });
    }
  });
  $('cor-rapida').addEventListener('change', () => { if (est.sel.length) confirmar(); });

  const digitando = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  window.addEventListener('keydown', (e) => {
    if (digitando(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.key === ' ' && !est.espaco) { est.espaco = true; tela.classList.add('espaco'); e.preventDefault(); return; }
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) refazer(); else desfazer(); return; }
    if (mod && k === 'y') { e.preventDefault(); refazer(); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicarSelecao(); return; }
    if (mod && k === 'c') { copiar(); return; }
    if (mod && k === 'x') { copiar(); apagarSelecao(); return; }
    if (mod && k === 'a') { e.preventDefault(); selecionar(est.cena.elementos.filter((x) => !x.pai && x.visivel && !x.travado).map((x) => x.id)); return; }
    if (mod && (k === '=' || k === '+')) { e.preventDefault(); zoomEm(centroDaTela(), 1.25); return; }
    if (mod && k === '-') { e.preventDefault(); zoomEm(centroDaTela(), 0.8); return; }
    if (mod && k === '0') { e.preventDefault(); zoomEm(centroDaTela(), 1 / est.vista.z); return; }
    if (mod && e.key === ']') { e.preventDefault(); ordem(e.shiftKey ? 'frente' : 'acima'); return; }
    if (mod && e.key === '[') { e.preventDefault(); ordem(e.shiftKey ? 'tras' : 'abaixo'); return; }
    if (mod && k === 's') { e.preventDefault(); salvarAgora(true); return; }
    if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); verTudo(); return; }
    if (e.shiftKey && e.code === 'Digit2') { e.preventDefault(); verSelecao(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); apagarSelecao(); return; }
    if (e.key.startsWith('Arrow') && est.sel.length) {
      e.preventDefault();
      const passo = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[e.key];
      const pos = {};
      for (const el of selecionados()) pos[el.id] = { x: el.x + d[0], y: el.y + d[1] };
      moverPara(pos);
      return;
    }
    if (e.key === 'Enter') { if (est.caneta) terminarCaneta(false); else { const u = selecionadoUnico(); if (u && u.tipo === 'texto') { e.preventDefault(); editarTexto(u.id); } } return; }
    if (e.key === 'Escape') { if (est.caneta) terminarCaneta(false); else if (est.sel.length) selecionar([]); else escolherFerramenta('mover'); return; }
    if (mod || e.altKey) return;
    const atalhos = { v: 'mover', h: 'mao', f: 'quadro', r: 'retangulo', o: 'elipse', l: e.shiftKey ? 'seta' : 'linha', t: 'texto', p: e.shiftKey ? 'lapis' : 'caneta', b: 'pincel', m: 'marcador', e: 'borracha', i: 'imagem' };
    if (atalhos[k]) escolherFerramenta(atalhos[k]);
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ') { est.espaco = false; tela.classList.remove('espaco'); } });
  window.addEventListener('resize', () => redesenhar());

  // colar (uma imagem de fora, ou o que foi copiado aqui) e arrastar um arquivo para a tela
  window.addEventListener('paste', (e) => {
    if (digitando(e.target)) return;
    const arq = [...((e.clipboardData && e.clipboardData.files) || [])].find((f) => N.MIMES_IMAGEM.includes(f.type));
    if (arq) { e.preventDefault(); colocarImagem(arq); return; }
    if (est.copiados) { e.preventDefault(); colar(); return; }
    const t = e.clipboardData && e.clipboardData.getData('text/plain');
    if (t && t.trim()) {
      e.preventDefault();
      const c = paraMundo(centroDaTela());
      const el = N.validarElemento({ tipo: 'texto', texto: t.slice(0, 2000), x: c.x, y: c.y, cor: est.estilo.cor });
      ajustarTexto(el);
      adicionar(el);
      confirmar();
    }
  });
  area.addEventListener('dragover', (e) => e.preventDefault());
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = [...((e.dataTransfer && e.dataTransfer.files) || [])].find((x) => N.MIMES_IMAGEM.includes(x.type));
    if (f) colocarImagem(f, paraMundo(pontoTela(e)));
  });

  // ---------------------------------------------------------------------------
  // Imagens e fontes enviadas
  // ---------------------------------------------------------------------------
  async function colocarImagem(arquivo, onde) {
    if (!N.MIMES_IMAGEM.includes(arquivo.type)) { dica('Use PNG, JPEG, WebP ou GIF.'); return; }
    try {
      let dados = await lerDataUrl(arquivo);
      let img = await carregarImagem(dados);
      let w = img.naturalWidth;
      let hh = img.naturalHeight;
      // grande: reduz para no máximo 2400 px (o design fica leve para salvar e para a IA)
      if (Math.max(w, hh) > 2400 || arquivo.size > 2.5 * 1024 * 1024) {
        const esc = Math.min(1, 2400 / Math.max(w, hh));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * esc));
        c.height = Math.max(1, Math.round(hh * esc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const tipo = arquivo.type === 'image/png' ? 'image/png' : 'image/jpeg';
        dados = c.toDataURL(tipo, 0.88);
        w = c.width;
        hh = c.height;
        img = null;
      }
      const r = N.validarRecurso({ dados });
      if (!r) { dica('Imagem grande demais.'); return; }
      const id = N.novoId('r');
      est.cena.recursos[id] = { tipo: r.tipo, mime: r.mime, dados: r.dados };
      const u = selecionadoUnico();
      const quadro = u && u.tipo === 'quadro' ? u : (u && u.pai ? N.porId(est.cena, u.pai) : null);
      const rt = tela.getBoundingClientRect();
      const max = quadro ? quadro.w * 0.8 : (rt.width / est.vista.z) * 0.5;
      const esc = Math.min(1, max / w);
      const c = onde || (quadro ? { x: quadro.x + quadro.w / 2, y: quadro.y + quadro.h / 2 } : paraMundo(centroDaTela()));
      const el = N.validarElemento({ tipo: 'imagem', recurso: id, x: c.x - (w * esc) / 2, y: c.y - (hh * esc) / 2, w: w * esc, h: hh * esc, nome: N.nomeLimpo(arquivo.name || 'Imagem', 60) }, { recursos: est.cena.recursos });
      if (quadro) el.pai = quadro.id;
      adicionar(el);
      confirmar();
    } catch (e) { dica(`Não deu para usar a imagem: ${e.message}`); }
  }
  $('arq-imagem').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) colocarImagem(f); });

  function formatoDaFonte(b) {
    const s = String.fromCharCode(b[0], b[1], b[2], b[3]);
    if (s === 'wOF2') return 'woff2';
    if (s === 'wOFF') return 'woff';
    if (s === 'OTTO') return 'opentype';
    if ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || s === 'true') return 'truetype';
    return null;
  }
  const fontesCarregadas = new Set();
  async function registrarFonte(nome, buf) {
    if (fontesCarregadas.has(nome) || typeof FontFace === 'undefined') return;
    const face = new FontFace(nome, buf);
    await face.load();
    document.fonts.add(face);
    fontesCarregadas.add(nome);
  }
  function carregarFontesDaCena() {
    for (const f of est.cena.fontes) {
      registrarFonte(f.nome, bytesDeDataUrl(f.dados).buffer).then(() => { reajustarTextos(); redesenhar(); }).catch(() => dica(`A fonte "${f.nome}" não abriu neste navegador.`));
    }
  }
  function reajustarTextos() { for (const el of est.cena.elementos) if (el.tipo === 'texto') ajustarTexto(el); cache.clear(); }
  async function enviarFonte(arquivo) {
    if (arquivo.size > N.LIMITES.fonte) { dica('Fonte grande demais (até 3 MB).'); return; }
    const buf = await arquivo.arrayBuffer();
    const formato = formatoDaFonte(new Uint8Array(buf.slice(0, 4)));
    if (!formato) { dica('Isso não parece uma fonte (TTF, OTF, WOFF ou WOFF2).'); return; }
    let nome = N.nomeDeFonte(String(arquivo.name || '').replace(/\.[^.]+$/, ''), 'Minha fonte');
    if (N.GENERICAS.includes(nome)) nome = `${nome} (minha)`.replace(/[()]/g, '');
    try { await registrarFonte(nome, buf.slice(0)); } catch { dica('Essa fonte não abriu (arquivo danificado?).'); return; }
    const f = N.validarFonte({ nome, formato, dados: `data:${N.FORMATOS_FONTE[formato]};base64,${base64(buf)}` });
    if (!f) { dica('Não deu para usar essa fonte.'); return; }
    est.cena.fontes = est.cena.fontes.filter((x) => x.nome !== nome).concat(f).slice(-N.LIMITES.fontes);
    const textos = selecionados().filter((el) => el.tipo === 'texto');
    if (textos.length) mudar({ fonte: nome }); else { marcarSujo(); atualizarPainel(); }
    dica(`Fonte "${nome}" pronta${textos.length ? ' e aplicada' : ': escolha no texto'}.`);
  }
  $('arq-fonte').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) enviarFonte(f); });

  // ---------------------------------------------------------------------------
  // Painel de propriedades
  // ---------------------------------------------------------------------------
  // v0.80.0: h2 (era h3): o painel fica logo abaixo do h1 da página, sem pular nível
  const grupo = (titulo, ...filhos) => h('div', { class: 'grupo' }, titulo ? h('h2', { texto: titulo }) : null, ...filhos);
  const linha = (...filhos) => h('div', { class: 'linha' }, ...filhos);
  function numero(rotulo, valor, aoMudar, { min, max, passo = 1, titulo } = {}) {
    const inp = h('input', { type: 'number', value: String(arred(valor)), step: String(passo), title: titulo || rotulo, ...(min !== undefined ? { min: String(min) } : {}), ...(max !== undefined ? { max: String(max) } : {}) });
    inp.addEventListener('change', () => { const n = Number(inp.value); if (Number.isFinite(n)) aoMudar(n); });
    return h('label', {}, h('span', { texto: rotulo }), inp);
  }
  function corCampo(rotulo, valor, aoMudar, { permitirNenhuma = true } = {}) {
    const inp = h('input', { type: 'color', value: valor === 'none' ? '#000000' : valor.slice(0, 7), title: rotulo, 'aria-label': rotulo });
    const sem = permitirNenhuma ? h('input', { type: 'checkbox', checked: valor === 'none', title: 'Sem cor', 'aria-label': `${rotulo}: sem cor` }) : null;
    inp.addEventListener('input', () => { if (sem) sem.checked = false; aoMudar(inp.value, false); });
    inp.addEventListener('change', () => aoMudar(inp.value, true));
    if (sem) sem.addEventListener('change', () => aoMudar(sem.checked ? 'none' : inp.value, true));
    const campo = h('label', {}, h('span', { texto: rotulo }), inp);
    if (!sem) return campo;
    // v0.79.0: o "sem" tem o próprio rótulo. Dentro do rótulo da cor, tocar em "sem" abria o seletor de cor (um rótulo só
    // aponta para o primeiro campo) e a caixa de 13 px era o único alvo
    return h('div', { class: 'campo-cor' }, campo, h('label', { class: 'sem-cor', title: 'Sem cor' }, sem, h('span', { texto: 'sem' })));
  }
  function selecao(rotulo, opcoes, valor, aoMudar) {
    const s = h('select', { title: rotulo, 'aria-label': rotulo }, opcoes.map(([v, t, extra]) => h('option', { value: v, texto: t, selected: v === valor, class: extra || null })));
    s.addEventListener('change', () => aoMudar(s.value));
    return h('label', {}, h('span', { texto: rotulo }), s);
  }
  function alternar(opcoes, valor, aoMudar) {
    return h('div', { class: 'alternar' }, opcoes.map(([v, t, tit]) => h('button', { type: 'button', texto: t, title: tit || t, 'aria-pressed': String(v === valor), onclick: () => aoMudar(v) })));
  }
  const botao = (texto, aoClicar, titulo) => h('button', { class: 'botao', type: 'button', texto, title: titulo || texto, onclick: aoClicar });

  function opcoesDeFonte(atual) {
    const ops = [];
    for (const f of est.cena.fontes) ops.push([f.nome, `${f.nome} (sua)`]);
    for (const f of N.FONTES_DO_SISTEMA) ops.push([f.css, fonteExiste(f.css) ? f.nome : `${f.nome} — não tem neste aparelho`, fonteExiste(f.css) ? '' : 'fonte-indisponivel']);
    if (!ops.some(([v]) => v === atual)) ops.unshift([atual, `${atual}${fonteExiste(atual) ? '' : ' — não tem neste aparelho'}`]);
    return ops;
  }

  function atualizarPainel() {
    const box = $('aba-propriedades');
    const sel = selecionados();
    const partes = [];
    if (!sel.length) {
      partes.push(grupo('Novo quadro', h('div', { class: 'presets' }, N.QUADROS_PRONTOS.map((q) => h('button', { class: 'botao', type: 'button', title: `Novo quadro ${q.nome} (${q.w} x ${q.h})`, onclick: () => novoQuadro(q) }, q.nome, h('small', { texto: `${q.w} × ${q.h}` }))))));
      partes.push(grupo('Ferramentas',
        linha(corCampo('Traço e texto', est.estilo.cor, (v) => { est.estilo.cor = N.cor(v, est.estilo.cor); $('cor-rapida').value = est.estilo.cor.slice(0, 7); }, { permitirNenhuma: false }),
          corCampo('Formas', est.estilo.preenchimento, (v) => { est.estilo.preenchimento = N.cor(v, est.estilo.preenchimento); })),
        linha(numero('Lápis', est.estilo.espessura.lapis, (n) => { est.estilo.espessura.lapis = Math.max(0.5, Math.min(200, n)); }, { min: 0.5, passo: 0.5 }),
          numero('Pincel', est.estilo.espessura.pincel, (n) => { est.estilo.espessura.pincel = Math.max(1, Math.min(300, n)); }, { min: 1 }),
          numero('Marca-texto', est.estilo.espessura.marcador, (n) => { est.estilo.espessura.marcador = Math.max(2, Math.min(300, n)); }, { min: 2 }),
          numero('Caneta', est.estilo.espessura.caneta, (n) => { est.estilo.espessura.caneta = Math.max(0.5, Math.min(200, n)); }, { min: 0.5, passo: 0.5 }))));
      partes.push(grupo('Fontes', h('p', { class: 'vazio-painel', texto: est.cena.fontes.length ? `Suas fontes: ${est.cena.fontes.map((f) => f.nome).join(', ')}` : 'Use uma fonte sua (TTF, OTF, WOFF): ela vai junto no design, no PNG, no SVG e no site.' }),
        linha(botao('Enviar fonte…', () => $('arq-fonte').click()))));
      partes.push(grupo('Atalhos', h('p', { class: 'vazio-painel', texto: 'V mover · F quadro · R retângulo · O elipse · L linha · T texto · P caneta · Shift+P lápis · B pincel · E borracha · espaço+arrastar move a tela · Ctrl+Z desfaz · Shift+1 vê tudo' })));
    } else if (sel.length > 1) {
      partes.push(grupo(`${sel.length} selecionados`,
        linha(h('div', { class: 'botoes' }, [['esquerda', '⇤ Esquerda'], ['centro-h', '↔ Centro'], ['direita', 'Direita ⇥'], ['topo', '⤒ Topo'], ['centro-v', '↕ Meio'], ['base', 'Base ⤓']].map(([m, t]) => botao(t, () => alinharSel(m), `Alinhar: ${t}`)))),
        linha(h('div', { class: 'botoes' }, botao('Distribuir ↔', () => distribuirSel('x')), botao('Distribuir ↕', () => distribuirSel('y')))),
        linha(h('div', { class: 'botoes' }, botao('Duplicar', () => duplicarSelecao()), botao('Para a frente', () => ordem('frente')), botao('Para trás', () => ordem('tras')), botao('Apagar', apagarSelecao)))));
    } else {
      const el = sel[0];
      const pai = el.pai ? N.porId(est.cena, el.pai) : null;
      const ox = pai ? pai.x : 0;
      const oy = pai ? pai.y : 0;
      const nomeTipo = { quadro: 'Quadro', retangulo: 'Retângulo', elipse: 'Elipse', linha: 'Linha', seta: 'Seta', texto: 'Texto', caminho: { lapis: 'Lápis', pincel: 'Pincel', marcador: 'Marca-texto', caneta: 'Caneta' }[el.modo], imagem: 'Imagem' }[el.tipo];
      const nome = h('input', { type: 'text', value: el.nome, placeholder: nomeTipo, maxLength: 80, 'aria-label': 'Nome da camada' });
      nome.addEventListener('change', () => mudar({ nome: nome.value }));
      partes.push(grupo(`${nomeTipo}${pai ? ` em "${pai.nome || 'Quadro'}"` : ''}`, linha(h('label', {}, h('span', { texto: 'Nome' }), nome))));
      if (!ehLinha(el)) {
        partes.push(grupo('Posição e tamanho',
          linha(numero('X', el.x - ox, (n) => moverPara({ [el.id]: { x: n + ox, y: el.y } })), numero('Y', el.y - oy, (n) => moverPara({ [el.id]: { x: el.x, y: n + oy } }))),
          linha(numero('L', el.w, (n) => mudarCaixa(el, { w: Math.max(1, n) }), { min: 1 }), numero('A', el.h, (n) => mudarCaixa(el, { h: Math.max(1, n) }), { min: 1 }),
            el.tipo !== 'quadro' ? numero('Giro', el.rot, (n) => mudar({ rot: n }), { min: -180, max: 180 }) : null)));
      } else {
        partes.push(grupo('Linha', linha(numero('X1', el.x - ox, (n) => mudar({ x: n + ox, w: el.x + el.w - (n + ox) })), numero('Y1', el.y - oy, (n) => mudar({ y: n + oy, h: el.y + el.h - (n + oy) }))),
          linha(numero('X2', el.x + el.w - ox, (n) => mudar({ w: n + ox - el.x })), numero('Y2', el.y + el.h - oy, (n) => mudar({ h: n + oy - el.y })))));
      }
      if (el.tipo === 'texto') {
        const conteudo = h('textarea', { value: el.texto, 'aria-label': 'O texto', rows: 3 });
        conteudo.addEventListener('change', () => mudar({ texto: N.textoLimpo(conteudo.value, N.LIMITES.texto) }));
        partes.push(grupo('Texto',
          linha(conteudo),
          linha(selecao('Fonte', opcoesDeFonte(el.fonte), el.fonte, (v) => mudar({ fonte: v })), botao('Enviar fonte…', () => $('arq-fonte').click(), 'Use uma fonte sua (TTF, OTF, WOFF)')),
          linha(numero('Tamanho', el.tamanho, (n) => mudar({ tamanho: n }), { min: 1, max: 2000 }),
            selecao('Peso', [[100, 'Fina'], [200, 'Extra leve'], [300, 'Leve'], [400, 'Normal'], [500, 'Média'], [600, 'Seminegrito'], [700, 'Negrito'], [800, 'Extra negrito'], [900, 'Preta']].map(([v, t]) => [String(v), t]), String(el.peso), (v) => mudar({ peso: Number(v) }))),
          linha(alternar([['italico', 'I', 'Itálico'], ['sublinhado', 'S\u0332', 'Sublinhado'], ['riscado', 'R\u0336', 'Riscado']].map(([k, t, tit]) => [k, t, tit]), null, () => {}),
            alternar([['esquerda', '⇤', 'Alinhar à esquerda'], ['centro', '↔', 'Centralizar'], ['direita', '⇥', 'Alinhar à direita'], ['justificado', '☰', 'Justificar']], el.alinhamento, (v) => mudar({ alinhamento: v }))),
          linha(numero('Espaço entre letras', el.espacamento, (n) => mudar({ espacamento: n }), { passo: 0.5 }), numero('Altura da linha', el.alturaLinha, (n) => mudar({ alturaLinha: n }), { min: 0.5, max: 5, passo: 0.05 })),
          linha(selecao('Letras', [['normal', 'Como escrito'], ['maiusculas', 'MAIÚSCULAS'], ['minusculas', 'minúsculas'], ['titulo', 'Cada Palavra']], el.caixa, (v) => mudar({ caixa: v })),
            corCampo('Cor', el.cor, (v, reg) => mudar({ cor: v }, { registrar: reg }), { permitirNenhuma: false })),
          linha(corCampo('Contorno das letras', el.contorno, (v, reg) => mudar({ contorno: v, espessura: v === 'none' ? 0 : Math.max(1, el.espessura) }, { registrar: reg })),
            el.contorno !== 'none' ? numero('Espessura', el.espessura, (n) => mudar({ espessura: n }), { min: 0, passo: 0.5 }) : null),
          linha(h('label', {}, h('input', { type: 'checkbox', checked: el.larguraFixa, onchange: (e) => mudar({ larguraFixa: e.target.checked }) }), h('span', { texto: 'Largura fixa (quebra as linhas)' })))));
        // os três de estilo: cada um liga e desliga
        const estilos = partes[partes.length - 1].querySelector('.alternar');
        estilos.querySelectorAll('button').forEach((b, i) => {
          const chave = ['italico', 'sublinhado', 'riscado'][i];
          b.setAttribute('aria-pressed', String(el[chave]));
          b.onclick = () => mudar({ [chave]: !el[chave] });
        });
      }
      if (el.tipo === 'caminho') {
        partes.push(grupo('Traço', linha(corCampo('Cor', el.cor, (v, reg) => mudar({ cor: v }, { registrar: reg }), { permitirNenhuma: false }), numero('Espessura', el.espessura, (n) => mudar({ espessura: n }), { min: 0.5, passo: 0.5 })),
          el.modo === 'caneta' ? linha(corCampo('Preenchimento', el.preenchimento, (v, reg) => mudar({ preenchimento: v }, { registrar: reg })), h('label', {}, h('input', { type: 'checkbox', checked: el.fechado, onchange: (e) => mudar({ fechado: e.target.checked }) }), h('span', { texto: 'Fechada' }))) : null));
      }
      if (['quadro', 'retangulo', 'elipse'].includes(el.tipo)) {
        partes.push(grupo('Aparência',
          linha(corCampo('Preenchimento', el.preenchimento, (v, reg) => mudar({ preenchimento: v }, { registrar: reg })), el.tipo !== 'elipse' ? numero('Cantos', el.raio, (n) => mudar({ raio: n }), { min: 0 }) : null),
          linha(corCampo('Borda', el.contorno, (v, reg) => mudar({ contorno: v }, { registrar: reg })), el.contorno !== 'none' ? numero('Espessura', el.espessura, (n) => mudar({ espessura: n }), { min: 0, passo: 0.5 }) : null,
            el.tipo !== 'quadro' && el.contorno !== 'none' ? selecao('Tipo', [['', 'Contínua'], ['traco', 'Tracejada'], ['ponto', 'Pontilhada']], el.tracejado, (v) => mudar({ tracejado: v })) : null),
          el.tipo === 'quadro' ? linha(h('label', {}, h('input', { type: 'checkbox', checked: el.recortar, onchange: (e) => mudar({ recortar: e.target.checked }) }), h('span', { texto: 'Cortar o que passa da borda' }))) : null));
      }
      if (ehLinha(el)) {
        partes.push(grupo('Aparência', linha(corCampo('Cor', el.contorno, (v, reg) => mudar({ contorno: v }, { registrar: reg }), { permitirNenhuma: false }), numero('Espessura', el.espessura, (n) => mudar({ espessura: n }), { min: 0.5, passo: 0.5 })),
          linha(selecao('Tipo', [['', 'Contínua'], ['traco', 'Tracejada'], ['ponto', 'Pontilhada']], el.tracejado, (v) => mudar({ tracejado: v })),
            el.tipo === 'seta' ? h('label', {}, h('input', { type: 'checkbox', checked: el.pontaInicio, onchange: (e) => mudar({ pontaInicio: e.target.checked }) }), h('span', { texto: 'Ponta nos dois lados' })) : null)));
      }
      if (el.tipo === 'imagem') {
        partes.push(grupo('Imagem', linha(selecao('Ajuste', [['cobrir', 'Cobrir (corta)'], ['conter', 'Caber inteira'], ['esticar', 'Esticar']], el.ajuste, (v) => mudar({ ajuste: v })), numero('Cantos', el.raio, (n) => mudar({ raio: n }), { min: 0 }))));
      }
      if (['retangulo', 'elipse', 'texto'].includes(el.tipo)) {
        partes.push(grupo('Sombra', linha(h('label', {}, h('input', { type: 'checkbox', checked: Boolean(el.sombra), onchange: (e) => mudar({ sombra: e.target.checked ? { x: 0, y: 6, desfoque: 16, cor: '#00000040' } : null }) }), h('span', { texto: 'Com sombra' }))),
          el.sombra ? linha(numero('X', el.sombra.x, (n) => mudar({ sombra: { ...el.sombra, x: n } })), numero('Y', el.sombra.y, (n) => mudar({ sombra: { ...el.sombra, y: n } })), numero('Desfoque', el.sombra.desfoque, (n) => mudar({ sombra: { ...el.sombra, desfoque: n } }), { min: 0 })) : null));
      }
      const opac = h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(el.opacidade * 100)), 'aria-label': 'Opacidade' });
      opac.addEventListener('input', () => mudar({ opacidade: Number(opac.value) / 100 }, { registrar: false }));
      opac.addEventListener('change', () => confirmar());
      partes.push(grupo('Camada',
        linha(h('label', {}, h('span', { texto: 'Opacidade' }), opac)),
        linha(h('div', { class: 'botoes' }, botao('Duplicar', () => duplicarSelecao()), botao('Para a frente', () => ordem('frente')), botao('Para trás', () => ordem('tras')),
          botao(el.travado ? 'Destravar' : 'Travar', () => mudar({ travado: !el.travado })), botao('Apagar', apagarSelecao))),
        pai ? linha(h('div', { class: 'botoes' }, [['esquerda', '⇤'], ['centro-h', '↔'], ['direita', '⇥'], ['topo', '⤒'], ['centro-v', '↕'], ['base', '⤓']].map(([m, t]) => botao(t, () => alinharSel(m), `Alinhar no quadro: ${m}`)))) : null));
    }
    box.replaceChildren(...partes);
  }
  function mudarCaixa(el, props) {
    const c = N.caixa(el);
    const nova = { x: c.x, y: c.y, w: props.w !== undefined ? props.w : c.w, h: props.h !== undefined ? props.h : c.h };
    const i = est.cena.elementos.findIndex((e) => e.id === el.id);
    const novo = N.comCaixa(el, nova);
    if (novo.tipo === 'texto' && props.w !== undefined) { novo.larguraFixa = true; ajustarTexto(novo); }
    est.cena.elementos[i] = N.validarElemento(novo, { recursos: est.cena.recursos }) || el;
    redesenhar();
    confirmar();
    atualizarPainel();
  }
  function novoQuadro(q) {
    const ultimos = est.cena.elementos.filter((e) => e.tipo === 'quadro' && !e.pai);
    const x = ultimos.length ? Math.max(...ultimos.map((e) => e.x + e.w)) + 80 : 0;
    const el = N.validarElemento({ tipo: 'quadro', nome: `${q.nome} ${ultimos.length + 1}`, x, y: 0, w: q.w, h: q.h });
    est.cena.elementos.push(el);
    selecionar([el.id]);
    confirmar();
    verCaixa(N.caixa(el), 60);
  }

  // abas e o painel no celular
  $('painel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]');
    if (!b) return;
    for (const a of document.querySelectorAll('[data-aba]')) a.setAttribute('aria-selected', String(a === b));
    $('aba-propriedades').hidden = b.dataset.aba !== 'propriedades';
    $('aba-camadas').hidden = b.dataset.aba !== 'camadas';
    $('painel').classList.remove('recolhido');
    atualizarCamadas();
  });
  $('btn-painel').addEventListener('click', () => {
    const p = $('painel');
    p.classList.toggle('recolhido');
    $('btn-painel').setAttribute('aria-expanded', String(!p.classList.contains('recolhido')));
  });

  // ---------------------------------------------------------------------------
  // Camadas
  // ---------------------------------------------------------------------------
  const LETRA = { quadro: '#', retangulo: '▭', elipse: '◯', linha: '／', seta: '→', texto: 'T', caminho: '✎', imagem: '▣' };
  function rotuloDe(el) {
    if (el.nome) return el.nome;
    if (el.tipo === 'texto') return el.texto.split('\n')[0].slice(0, 40) || 'Texto';
    return { quadro: 'Quadro', retangulo: 'Retângulo', elipse: 'Elipse', linha: 'Linha', seta: 'Seta', caminho: 'Desenho', imagem: 'Imagem' }[el.tipo];
  }
  function atualizarCamadas() {
    if ($('aba-camadas').hidden) return;
    const filhos = new Map();
    for (const el of est.cena.elementos) { const k = el.pai || ''; if (!filhos.has(k)) filhos.set(k, []); filhos.get(k).push(el); }
    const itens = [];
    const add = (el, nivel) => { itens.push([el, nivel]); for (const f of [...(filhos.get(el.id) || [])].reverse()) add(f, nivel + 1); };
    for (const el of [...(filhos.get('') || [])].reverse()) add(el, 0);
    const icone = (d) => { const s = svg('svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = svg('path'); p.setAttribute('d', d); s.append(p); return s; };
    $('camadas').replaceChildren(...itens.map(([el, nivel]) => {
      const li = h('li', { class: `camada${est.sel.includes(el.id) ? ' selecionada' : ''}${el.visivel ? '' : ' escondida'}` },
        h('span', { class: 'tipo-camada', texto: LETRA[el.tipo] }),
        h('span', { class: 'nome-camada', texto: rotuloDe(el) }),
        h('button', { class: 'botao icone', type: 'button', title: el.visivel ? 'Esconder' : 'Mostrar', 'aria-label': el.visivel ? 'Esconder' : 'Mostrar', onclick: (e) => { e.stopPropagation(); const i = est.cena.elementos.indexOf(el); est.cena.elementos[i] = { ...el, visivel: !el.visivel }; confirmar(); redesenhar(); } },
          icone(el.visivel ? 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.9 8.4 2 12 2 12s4 7 10 7c1.6 0 3-.4 4.3-1.1')),
        h('button', { class: 'botao icone', type: 'button', title: el.travado ? 'Destravar' : 'Travar', 'aria-label': el.travado ? 'Destravar' : 'Travar', onclick: (e) => { e.stopPropagation(); const i = est.cena.elementos.indexOf(el); est.cena.elementos[i] = { ...el, travado: !el.travado }; confirmar(); redesenhar(); atualizarPainel(); } },
          icone(el.travado ? 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4' : 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 7.5-2')));
      li.style.paddingLeft = `${4 + nivel * 14}px`;
      li.addEventListener('click', (e) => { if (e.shiftKey) alternarSelecao(el.id); else selecionar([el.id]); });
      li.addEventListener('dblclick', () => verSelecao());
      return li;
    }));
  }

  // ---------------------------------------------------------------------------
  // Salvar e abrir
  // ---------------------------------------------------------------------------
  let timerSalvar = null;
  function marcarSujo() {
    est.sujo = true;
    status('…');
    clearTimeout(timerSalvar);
    timerSalvar = setTimeout(() => salvarAgora(), 1500);
  }
  async function chamar(caminho, corpo) {
    // v0.82.0: sem o servidor ou com a chave de antes, a faixa de comum.js (criarApi) já avisou, com o comando desta
    // página; aqui só o erro para quem chamou
    const res = await api(caminho, corpo);
    const j = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error(j.erro || 'sem a chave da sessão');
    if (!res.ok) throw Object.assign(new Error(j.erro || `HTTP ${res.status}`), { conflito: Boolean(j.conflito), status: res.status });
    return j;
  }
  let salvando = null;
  async function salvarAgora(forcar = false) {
    clearTimeout(timerSalvar);
    if (!est.sujo && !forcar && est.arquivo) return;
    if (salvando) { await salvando; if (!est.sujo) return; }
    est.cena.nome = N.nomeLimpo($('nome').value) || 'Meu design';
    status('Salvando…');
    const feito = (async () => {
      try {
        if (MODO === 'sozinho') await salvarLocal();
        else {
          const j = await chamar('/api/design/salvar', { arquivo: est.arquivo, versao: est.versao, cena: est.cena });
          est.arquivo = j.arquivo;
          est.versao = j.versao;
        }
        est.sujo = false;
        status('Salvo');
      } catch (e) {
        if (e.conflito) {
          // mudou em outro lugar (a IA, outra aba): carrega a versão de lá; "desfazer" volta a sua
          est.sujo = false;
          await recarregarDoServidor();
          dica('Este design mudou em outro lugar (a IA ou outra aba): carreguei a versão nova. Ctrl+Z (ou ↶) volta a sua.', 6000);
          return;
        }
        status('Não salvou');
        dica(`Não salvou: ${e.message}`);
      }
    })();
    salvando = feito;
    await feito;
    salvando = null;
  }
  $('nome').addEventListener('change', () => { est.cena.nome = N.nomeLimpo($('nome').value) || 'Meu design'; marcarSujo(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && est.sujo) salvarAgora(); });

  function carregarCena(obj, arquivo, versao = null) {
    est.cena = N.validarCena(obj);
    est.arquivo = arquivo || null;
    est.versao = versao;
    est.sel = [];
    est.caneta = null;
    cache.clear();
    mundoG.replaceChildren();
    $('nome').value = est.cena.nome;
    carregarFontesDaCena();
    reajustarTextos();
    est.ultimoRetrato = N.retrato(est.cena);
    est.hist.recomecar(est.ultimoRetrato);
    est.sujo = false;
    atualizarBotoesHistorico();
    atualizarPainel();
    atualizarCamadas();
    requestAnimationFrame(verTudo);
  }
  function cenaNova(nome) {
    const c = N.novaCena(nome);
    c.elementos.push(N.validarElemento({ tipo: 'quadro', nome: 'Celular 1', x: 0, y: 0, w: 390, h: 844 }));
    return c;
  }

  // IndexedDB (o app sozinho: iPhone, ou qualquer navegador sem o gemini-code)
  function abrirBd() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('gemini-code-design', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('designs', { keyPath: 'arquivo' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function bd(modo, fn) {
    const db = await abrirBd();
    return new Promise((res, rej) => {
      const tx = db.transaction('designs', modo);
      const req = fn(tx.objectStore('designs'));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
    });
  }
  const slug = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'design';
  async function salvarLocal() {
    if (!est.arquivo) {
      const existentes = new Set((await bd('readonly', (s) => s.getAllKeys())) || []);
      let nome = slug(est.cena.nome);
      for (let i = 2; existentes.has(nome); i++) nome = `${slug(est.cena.nome)}-${i}`;
      est.arquivo = nome;
    }
    await bd('readwrite', (s) => s.put({ arquivo: est.arquivo, nome: est.cena.nome, alterado: Date.now(), cena: est.cena }));
  }
  async function listar() {
    if (MODO === 'sozinho') return ((await bd('readonly', (s) => s.getAll())) || []).map((d) => ({ arquivo: d.arquivo, nome: d.nome, alterado: d.alterado })).sort((a, b) => b.alterado - a.alterado);
    return (await chamar('/api/design/lista', {})).designs || [];
  }
  /** A pessoa já mexeu no quadro (um traço no meio, um texto aberto, algo desenhado): o que ela fez vale mais. */
  const jaComecou = () => Boolean(est.sujo || est.op || est.caneta || est.textoEditando || est.cena.elementos.length);
  /** `inicial`: o que a página abre sozinha ao carregar (nunca por cima do que a pessoa já começou a desenhar). */
  async function abrir(arquivo, { inicial = false } = {}) {
    if (est.sujo) await salvarAgora();
    if (MODO === 'sozinho') { const d = await bd('readonly', (s) => s.get(arquivo)); if (d && !(inicial && jaComecou())) carregarCena(d.cena, d.arquivo); return; }
    const j = await chamar('/api/design/abrir', { arquivo });
    if (inicial && jaComecou()) return;
    carregarCena(j.cena, j.arquivo, j.versao);
  }

  $('btn-abrir').addEventListener('click', async () => {
    const lista = $('abrir-lista');
    lista.replaceChildren(h('li', { class: 'vazio-painel', texto: 'Carregando…' }));
    $('dlg-abrir').showModal();
    try {
      const ds = await listar();
      lista.replaceChildren(...(ds.length ? ds.map((d) => h('li', {}, h('button', { type: 'button', onclick: async () => { $('dlg-abrir').close(); try { await abrir(d.arquivo); } catch (e) { dica(`Não abriu: ${e.message}`); } } },
        h('span', { texto: d.nome || d.arquivo }), h('small', { texto: d.alterado ? new Date(d.alterado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '' })))) : [h('li', { class: 'vazio-painel', texto: 'Nenhum design ainda.' })]));
    } catch (e) { lista.replaceChildren(h('li', { class: 'vazio-painel', texto: `Não deu para listar: ${e.message}` })); }
  });
  $('abrir-novo').addEventListener('click', async () => {
    $('dlg-abrir').close();
    if (est.sujo) await salvarAgora();
    carregarCena(cenaNova('Novo design'), null);
    est.sujo = true;
    salvarAgora(true);
  });
  $('abrir-arquivo').addEventListener('click', () => $('arq-design').click());
  $('arq-design').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    $('dlg-abrir').close();
    try {
      if (f.size > 40 * 1024 * 1024) throw new Error('arquivo grande demais');
      const obj = JSON.parse(await f.text());
      if (est.sujo) await salvarAgora();
      carregarCena(obj, null);
      est.sujo = true;
      salvarAgora(true);
    } catch (err) { dica(`Não abriu: ${err.message}`); }
  });

  // ---------------------------------------------------------------------------
  // Exportar
  // ---------------------------------------------------------------------------
  function baixar(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  /** O PNG de um quadro (ou de tudo): o SVG do núcleo desenhado num canvas. */
  async function gerarPNG(alvo, escala = 2, { maxLado = 8192 } = {}) {
    const texto = N.paraSVG(est.cena, { quadro: alvo, medir });
    const m = /width="([\d.]+)" height="([\d.]+)"/.exec(texto);
    const w = Number(m[1]);
    const hh = Number(m[2]);
    const esc = Math.max(0.01, Math.min(escala, maxLado / Math.max(w, hh)));
    const url = URL.createObjectURL(new Blob([texto], { type: 'image/svg+xml' }));
    try {
      const img = await carregarImagem(url);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * esc));
      c.height = Math.max(1, Math.round(hh * esc));
      const ctx = c.getContext('2d');
      if (!alvo) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('o navegador não gerou o PNG'))), 'image/png'));
    } finally { URL.revokeObjectURL(url); }
  }
  const quadrosDeCima = () => est.cena.elementos.filter((e) => e.tipo === 'quadro' && !e.pai);
  function alvoPadrao() {
    const u = selecionadoUnico();
    if (u && u.tipo === 'quadro') return u.id;
    if (u && u.pai) { let p = N.porId(est.cena, u.pai); while (p && p.pai) p = N.porId(est.cena, p.pai); if (p) return p.id; }
    const qs = quadrosDeCima();
    return qs.length === 1 ? qs[0].id : '';
  }
  $('btn-exportar').addEventListener('click', () => {
    const s = $('exp-alvo');
    const padrao = alvoPadrao();
    s.replaceChildren(h('option', { value: '', texto: 'Tudo', selected: !padrao }), ...quadrosDeCima().map((q) => h('option', { value: q.id, texto: q.nome || 'Quadro', selected: q.id === padrao })));
    atualizarEscala();
    $('dlg-exportar').showModal();
  });
  const formatoEscolhido = () => (document.querySelector('input[name="exp-formato"]:checked') || {}).value || 'png';
  function atualizarEscala() { $('exp-escala-campo').hidden = formatoEscolhido() !== 'png'; }
  for (const r of document.querySelectorAll('input[name="exp-formato"]')) r.addEventListener('change', atualizarEscala);
  $('exp-baixar').addEventListener('click', async () => {
    const alvo = $('exp-alvo').value || null;
    const formato = formatoEscolhido();
    const q = alvo && N.porId(est.cena, alvo);
    const base = slug(est.cena.nome) + (q ? `-${slug(q.nome || 'quadro')}` : '');
    try {
      if (formato === 'png') baixar(await gerarPNG(alvo, Number($('exp-escala').value) || 2), `${base}.png`);
      else if (formato === 'svg') baixar(new Blob([N.paraSVG(est.cena, { quadro: alvo, medir })], { type: 'image/svg+xml' }), `${base}.svg`);
      else if (formato === 'site') baixar(new Blob([N.paraHTML(est.cena, { quadro: alvo, medir })], { type: 'text/html' }), `${base}.html`);
      else baixar(new Blob([JSON.stringify(est.cena)], { type: 'application/json' }), `${base}.design.json`);
      $('dlg-exportar').close();
    } catch (e) { dica(`Não exportou: ${e.message}`); }
  });

  // ---------------------------------------------------------------------------
  // IA
  // ---------------------------------------------------------------------------
  const iaLista = $('ia-mensagens');
  function msg(classe, texto) {
    const li = h('li', { class: `ia-msg ${classe}` });
    if (classe === 'ia' && G) li.append(G.montarMarkdown(G.analisarMarkdown(texto))); else li.textContent = texto;
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
    return li;
  }
  function marcarIA(ocupada) {
    est.iaOcupada = ocupada;
    $('faixa-ia').hidden = !ocupada;
    $('ia-enviar').textContent = ocupada ? 'Parar' : 'Enviar';
    for (const c of document.querySelectorAll('.chip')) c.disabled = ocupada;
  }
  function abrirIA(abrir = true) {
    $('ia').hidden = !abrir;
    $('btn-ia').setAttribute('aria-expanded', String(abrir));
    if (abrir) { atualizarComQuem(); $('ia-texto').focus(); }
  }
  $('btn-ia').addEventListener('click', () => abrirIA($('ia').hidden));
  $('btn-fechar-ia').addEventListener('click', () => abrirIA(false));
  async function atualizarComQuem() {
    const alvo = $('ia-com');
    if (MODO === 'sozinho') { alvo.textContent = 'com o Gemini (a sua chave)'; $('ia-chave').hidden = Boolean(localStorage.getItem('gc-design-chave')); return; }
    try {
      const j = await chamar('/api/historico', {});
      // v0.88.0: na versão web, a IA vê o quadro e devolve as mudanças (sem as ferramentas do celular)
      alvo.replaceChildren(document.createTextNode(j.aliado ? `com o aliado "${j.aliado}"` : G.modo === 'web' ? 'com o Gemini (vê o quadro e mexe nele)' : 'com o agente (vê o quadro e mexe nele)'));
      if (j.aliado) alvo.append(' ', h('button', { class: 'botao', type: 'button', texto: 'Usar o agente geral', title: 'O aliado só mexe no quadro se tiver a ferramenta "design". Trocar começa uma conversa nova.', onclick: async () => { try { await chamar('/api/aliado', { nome: null }); atualizarComQuem(); } catch (e) { dica(e.message); } } }));
    } catch { alvo.textContent = ''; }
  }
  /** O quadro que a IA vai ver: o selecionado (ou o de quem está selecionado), ou tudo. */
  const alvoDaIA = () => alvoPadrao() || null;

  /**
   * Traz a versão do servidor (a IA mudou o design, ou outra aba gravou). Entra no histórico como uma mudança:
   * "desfazer" volta ao que estava na tela.
   */
  async function recarregarDoServidor() {
    if (MODO !== 'site' || !est.arquivo) return;
    try {
      const j = await chamar('/api/design/abrir', { arquivo: est.arquivo });
      const nova = N.validarCena(j.cena);
      est.versao = j.versao;
      Object.assign(est.cena.recursos, nova.recursos);
      for (const f of nova.fontes) if (!est.cena.fontes.some((x) => x.nome === f.nome)) est.cena.fontes.push(f);
      carregarFontesDaCena();
      for (const el of nova.elementos) if (el.tipo === 'texto') ajustarTexto(el); // medido com as fontes daqui
      if (N.retrato(nova) === est.ultimoRetrato) return;
      est.cena.elementos = nova.elementos;
      est.sel = est.sel.filter((id) => N.porId(est.cena, id));
      confirmar();
      clearTimeout(timerSalvar); // é a versão gravada: nada a salvar
      est.sujo = false;
      status('Salvo');
      atualizarPainel();
      redesenhar();
    } catch { /* fica como está */ }
  }

  function cartaoPergunta(ev) {
    const li = h('li', { class: 'ia-pergunta', 'data-pergunta': String(ev.id || '') });
    const responder = async (resposta) => {
      li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await chamar('/api/confirmar', { id: ev.id, resposta }); li.append(h('p', { class: 'vazio-painel', texto: resposta === 's' ? 'Permitido.' : 'Não permitido.' })); } catch (e) { li.append(h('p', { texto: e.message })); }
    };
    li.append(h('strong', { texto: 'A IA pede a sua permissão' }), h('pre', { texto: String(ev.texto || '') }),
      h('div', { class: 'botoes' }, h('button', { class: 'botao primario', type: 'button', texto: 'Permitir', onclick: () => responder('s') }), h('button', { class: 'botao', type: 'button', texto: 'Não permitir', onclick: () => responder('n') })));
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
  }

  async function pedirIA(pedido) {
    pedido = String(pedido || '').trim();
    if (!pedido || est.iaOcupada) return;
    if (est.textoEditando) terminarTexto();
    if (MODO === 'sozinho') { await pedirGemini(pedido); return; }
    marcarIA(true);
    msg('voce', pedido);
    const st = msg('status', 'Olhando o quadro…');
    let resposta = '';
    let recebida = false; // o servidor aceitou o pedido (antes disso, um erro devolve o texto para a caixa)
    const aoVivo = G.respostaAoVivo(() => msg('ia', ''), iaLista);
    const mostrar = (final) => aoVivo(resposta, final);
    try {
      await salvarAgora(true);
      if (!est.arquivo) throw new Error('o design não foi salvo');
      const alvo = alvoDaIA();
      // a IA vê o quadro como está agora: a imagem vai junto do pedido (só na memória do servidor, nada gravado)
      const png = await gerarPNG(alvo, 1, { maxLado: 1600 });
      const previa = png.size <= 4 * 1024 * 1024 ? `data:image/png;base64,${base64(await png.arrayBuffer())}` : null;
      const res = await api('/api/conversa', { texto: pedido, design: { arquivo: est.arquivo, quadro: alvo, ...(previa ? { previa } : {}) } });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro || `HTTP ${res.status}`); }
      recebida = true;
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { resposta += ev.texto || ''; mostrar(false); } else if (ev.tipo === 'ferramenta') st.textContent = ev.nome === 'design' ? 'Mexendo no quadro…' : `Usando: ${ev.nome}`;
        else if (ev.tipo === 'design') { if (ev.arquivo === est.arquivo) await recarregarDoServidor(); } else if (ev.tipo === 'pergunta') cartaoPergunta(ev);
        else if (ev.tipo === 'pergunta-expirou') expirarPergunta(ev.id);
        else if (ev.tipo === 'resposta') { if (ev.texto) resposta = ev.texto; if (ev.interrompido) resposta = `${resposta}\n\n(parado)`; } else if (ev.tipo === 'erro') {
          msg('erro', ev.chave ? G.FALTA_CHAVE : (ev.texto || 'Erro.'));
        }
      }
      mostrar(true);
      st.remove();
    } catch (e) { st.remove(); msg('erro', `Não deu: ${e.message}`); if (!recebida) caixaIA.devolver(pedido); } finally {
      // o quadro volta a ser seu só depois de trazer o que a IA fez
      await recarregarDoServidor();
      marcarIA(false);
    }
  }
  function expirarPergunta(id) {
    const li = iaLista.querySelector(`[data-pergunta="${CSS.escape(String(id))}"]`);
    if (!li) return;
    li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    li.append(h('p', { class: 'vazio-painel', texto: 'Sem resposta a tempo: contou como "não".' }));
  }
  async function pararIA() {
    if (MODO === 'sozinho') { if (iaAbort) iaAbort.abort(); return; }
    try { await chamar('/api/parar', {}); } catch { /* já parou */ }
  }
  $('ia-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (est.iaOcupada) { pararIA(); return; }
    const t = $('ia-texto').value;
    $('ia-texto').value = '';
    pedirIA(t);
  });
  const caixaIA = G.caixaDaIA($('ia-texto'), $('ia-form')); // v0.107.0: cresce com o texto e não perde a pergunta que não foi
  $('ia-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c && !est.iaOcupada) pedirIA(c.dataset.pedido); });
  $('btn-parar-faixa').addEventListener('click', pararIA);

  // o app sozinho: a IA direto no Gemini, com a chave da pessoa (fica só neste aparelho)
  let iaAbort = null;
  const SISTEMA_IA = 'Você ajuda a pessoa num criador de design (como o Figma). Você vê a imagem do quadro e a lista dos elementos. ' +
    'Responda em português, curto. Para mudar o quadro, devolva elementos novos em "elementos" (coordenadas do desenho, as mesmas da lista; ' +
    'tipos: quadro, retangulo, elipse, linha, seta, texto) e os ids a apagar em "remover". Cores só em #rrggbb. Não invente imagens.';
  const ESQUEMA_IA = {
    type: 'OBJECT', required: ['resposta'],
    properties: {
      resposta: { type: 'STRING' },
      remover: { type: 'ARRAY', items: { type: 'STRING' } },
      elementos: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT', required: ['tipo', 'x', 'y', 'w', 'h'],
          properties: {
            tipo: { type: 'STRING', enum: ['quadro', 'retangulo', 'elipse', 'linha', 'seta', 'texto'] }, x: { type: 'NUMBER' }, y: { type: 'NUMBER' }, w: { type: 'NUMBER' }, h: { type: 'NUMBER' },
            texto: { type: 'STRING' }, fonte: { type: 'STRING' }, tamanho: { type: 'NUMBER' }, peso: { type: 'NUMBER' }, cor: { type: 'STRING' }, preenchimento: { type: 'STRING' },
            contorno: { type: 'STRING' }, espessura: { type: 'NUMBER' }, raio: { type: 'NUMBER' }, alinhamento: { type: 'STRING' }, nome: { type: 'STRING' }, pai: { type: 'STRING' },
          },
        },
      },
    },
  };
  async function pedirGemini(pedido) {
    const chave = localStorage.getItem('gc-design-chave');
    if (!chave) { $('ia-chave').hidden = false; msg('status', 'Ponha a sua chave do Gemini abaixo.'); caixaIA.devolver(pedido); return; }
    const modelo = localStorage.getItem('gc-design-modelo') || (document.querySelector('meta[name="gc-modelo"]') || {}).content || 'gemini-3.6-flash';
    if (!/^[a-z0-9.-]{3,60}$/.test(modelo)) { msg('erro', 'Nome de modelo inválido.'); return; }
    marcarIA(true);
    msg('voce', pedido);
    const st = msg('status', 'Olhando o quadro…');
    iaAbort = new AbortController();
    try {
      const alvo = alvoDaIA();
      const png = await gerarPNG(alvo, 1, { maxLado: 1600 });
      const b64 = base64(await png.arrayBuffer());
      const corpo = {
        systemInstruction: { parts: [{ text: SISTEMA_IA }] },
        contents: [{ role: 'user', parts: [{ text: `${pedido}\n\n${N.resumoParaIA(est.cena)}${alvo ? `\nQuadro em foco: ${alvo}` : ''}` }, { inlineData: { mimeType: 'image/png', data: b64 } }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: ESQUEMA_IA },
      };
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo), signal: iaAbort.signal, redirect: 'error',
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((j.error && j.error.message) || `HTTP ${res.status}`);
      const txt = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || '').join('');
      const r = JSON.parse(txt || '{}');
      const remover = new Set(Array.isArray(r.remover) ? r.remover.map(String) : []);
      if (remover.size) est.cena.elementos = est.cena.elementos.filter((e) => !remover.has(e.id));
      let n = 0;
      for (const e of Array.isArray(r.elementos) ? r.elementos.slice(0, 300) : []) {
        const el = N.validarElemento({ ...e, id: undefined }, { recursos: est.cena.recursos });
        if (!el) continue;
        if (el.pai && !N.porId(est.cena, el.pai)) el.pai = null;
        if (el.tipo === 'texto') ajustarTexto(el);
        adicionar(el, { selecionarNovo: false });
        n++;
      }
      if (n || remover.size) confirmar();
      st.remove();
      msg('ia', String(r.resposta || 'Pronto.'));
    } catch (e) { st.remove(); msg('erro', e.name === 'AbortError' ? 'Parado.' : `Não deu: ${e.message}`); caixaIA.devolver(pedido); } finally { iaAbort = null; marcarIA(false); redesenhar(); }
  }
  $('ia-chave-salvar').addEventListener('click', () => {
    const v = $('ia-chave-campo').value.trim();
    if (!/^[A-Za-z0-9_.-]{20,300}$/.test(v)) { dica('Essa não parece uma chave do Gemini.'); return; }
    localStorage.setItem('gc-design-chave', v);
    $('ia-chave-campo').value = '';
    $('ia-chave').hidden = true;
    dica('Chave salva neste aparelho.');
  });

  // ---------------------------------------------------------------------------
  // Começo
  // ---------------------------------------------------------------------------
  // a página aberta sem a chave da execução (a falta do servidor e a chave antiga são a faixa de comum.js)
  function semToken() {
    if (document.querySelector('.aviso-servidor')) return;
    document.body.append(h('div', { class: 'aviso-servidor', role: 'alert' }, h('span', { texto: 'Abra pelo endereço que o terminal mostrou (o gemini-code foi aberto de novo e o endereço mudou).' })));
  }
  $('btn-desfazer').addEventListener('click', desfazer);
  $('btn-refazer').addEventListener('click', refazer);
  $('btn-zoom').addEventListener('click', verTudo);
  if (MODO === 'sozinho') { $('btn-voltar').hidden = true; } else {
    $('btn-voltar').addEventListener('click', async (ev) => {
      if (!token) return;
      ev.preventDefault();
      if (est.sujo) await salvarAgora();
      location.href = G.enderecoCom('/chat', token);
    });
  }
  if (window.matchMedia && window.matchMedia('(max-width: 899px)').matches) $('painel').classList.add('recolhido');
  if (MODO === 'site' && G) G.registrarApp();
  else if (!window.GeminiApp && 'serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => { /* sem app offline */ });
  escolherFerramenta('mover');
  atualizarPainel();

  (async () => {
    try {
      if (MODO === 'sozinho') {
        const ds = await listar().catch(() => []);
        if (jaComecou()) return; // v0.107.0: desenhou enquanto a lista chegava: fica o desenho (salvo como um design novo)
        if (ds.length) await abrir(ds[0].arquivo, { inicial: true }); else { carregarCena(cenaNova('Meu design'), null); est.sujo = true; salvarAgora(true); }
        return;
      }
      if (!token) { semToken(); carregarCena(cenaNova('Meu design'), null); return; }
      const ds = await listar();
      const escolhido = pedidoInicial && ds.find((d) => d.arquivo === pedidoInicial);
      if (escolhido) await abrir(escolhido.arquivo);
      else if (jaComecou()) return; // v0.107.0: desenhou enquanto a lista chegava: fica o desenho (salvo como um design novo)
      else if (pedidoInicial) { carregarCena(cenaNova(pedidoInicial.replace(/-/g, ' ')), null); est.sujo = true; await salvarAgora(true); } else if (ds.length) await abrir(ds[0].arquivo, { inicial: true });
      else { carregarCena(cenaNova('Meu design'), null); est.sujo = true; await salvarAgora(true); }
    } catch (e) {
      if (!est.cena.elementos.length) carregarCena(cenaNova('Meu design'), null);
      dica(`Abriu sem salvar: ${e.message}`, 5000);
    }
  })();

  // para os testes (e para quem quiser ver o estado pelo console)
  window.__design = { est, N, selecionar, escolherFerramenta, desfazer, refazer, gerarPNG, salvarAgora, pedirIA, carregarCena, verTudo, medir };
})();
