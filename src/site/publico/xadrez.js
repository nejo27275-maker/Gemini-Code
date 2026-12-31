/* xadrez.js (v0.61.0) — a página de xadrez do gemini-code: jogar contra a máquina (níveis de 1 a 8) ou com outra
 * pessoa no mesmo aparelho, o professor que comenta cada lance (o que ele faz e se havia um melhor), dica em três
 * passos, análise, revisão da partida, problemas, lições, PGN e a IA que vê o tabuleiro e mostra lances nele.
 * As regras e a busca são do xadrez-motor.js. A busca roda em dois Web Workers (a máquina e o professor), e a tela
 * nunca trava. O que vem da IA passa pelo Markdown seguro do comum.js. As setas e as posições que ela manda são
 * conferidas aqui antes de aparecer. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const X = window.XadrezMotor;
  const $ = (id) => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();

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
  // Constantes
  // ---------------------------------------------------------------------------
  const VS = '\ufe0e'; // "desenho de texto": sem isto, o ♟ vira emoji em alguns celulares
  const GLIFO = ['', '♟', '♞', '♝', '♜', '♛', '♚']; // o desenho cheio para as duas cores, pintado pelo CSS
  const NOME = { 1: ['peão', 'm'], 2: ['cavalo', 'm'], 3: ['bispo', 'm'], 4: ['torre', 'f'], 5: ['dama', 'f'], 6: ['rei', 'm'] };
  const VALOR = [0, 1, 3, 3, 5, 9, 0];
  const INICIAL = [0, 8, 2, 2, 2, 1, 1];
  const SINAL = { imprecisao: '?!', erro: '?', 'erro grave': '??' };
  const CLASSES = ['melhor', 'bom', 'imprecisao', 'erro', 'erro grave'];
  const classeCss = (c) => String(c || '').replace(/\s+/g, '-');
  const maiuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  const CHAVE = 'gc-xadrez-v1';
  const CHAVE_RESOLVIDOS = 'gc-xadrez-resolvidos';
  const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
  const CASA = /^[a-h][1-8]$/;

  /** Tira os caracteres de controle e os que invertem a direção do texto (o que vem da IA para um título). */
  function semControles(t) {
    let out = '';
    for (const ch of String(t || '')) {
      const c = ch.codePointAt(0);
      const ruim = c < 32 || (c >= 0x7f && c <= 0x9f) || (c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff;
      out += ruim ? ' ' : ch;
    }
    return out.replace(/\s+/g, ' ').trim();
  }

  // ---------------------------------------------------------------------------
  // O estado
  // ---------------------------------------------------------------------------
  const est = {
    partida: X.criarPartida(),
    modo: 'maquina', // 'maquina' | 'dois' | 'problema'
    cor: X.BRANCO, // o lado da pessoa (contra a máquina e nos problemas)
    nivel: 3,
    professor: true,
    fala: false,
    virado: false,
    sel: -1,
    arrasto: null,
    pensando: false,
    geracao: 0, // muda a cada "voltar" e partida nova: resposta atrasada do motor é jogada fora
    dicaPasso: 0,
    marcas: [], // a classe do professor de cada lance
    problema: null, // { prob, resolvido }
    vista: null, // outra posição na tela (revisão, IA): { pos, setas, casas, titulo, ultimo }
    setas: [],
    casas: [],
    comentario: null, // o que o professor mostra: { meu, maquina, dica, analise, fim, problema, revisao }
    avaliacao: null, // centipeões do lado das brancas (a última conta)
    revisao: null,
    iaOcupada: false,
  };

  function salvar() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify({
        fenInicial: est.partida.fenInicial, lances: est.partida.lances, modo: est.modo, cor: est.cor, nivel: est.nivel,
        professor: est.professor, fala: est.fala, virado: est.virado, marcas: est.marcas, problema: est.problema ? est.problema.prob.id : null,
      }));
    } catch { /* sem armazenamento: a partida fica só nesta aba */ }
  }
  function restaurar() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch { d = null; }
    if (!d || typeof d !== 'object') return;
    if (['maquina', 'dois', 'problema'].includes(d.modo)) est.modo = d.modo;
    est.cor = d.cor === X.PRETO ? X.PRETO : X.BRANCO;
    est.nivel = Math.max(1, Math.min(8, Math.round(Number(d.nivel) || 3)));
    est.professor = d.professor !== false;
    est.fala = d.fala === true;
    est.virado = d.virado === true;
    if (est.modo === 'problema') {
      const prob = X.PROBLEMAS.find((x) => x.id === d.problema);
      if (prob) { est.problema = { prob, resolvido: false }; est.partida = X.criarPartida(prob.fen); est.cor = est.partida.pos.vez; return; }
      est.modo = 'dois';
    }
    try {
      const p = X.criarPartida(typeof d.fenInicial === 'string' ? d.fenInicial : X.INICIO);
      for (const u of Array.isArray(d.lances) ? d.lances.slice(0, 1000) : []) { if (!X.jogar(p, String(u)).ok) break; }
      est.partida = p;
    } catch { return; }
    est.marcas = Array.isArray(d.marcas) ? d.marcas.slice(0, est.partida.lances.length).map((m) => (CLASSES.includes(m) ? m : null)) : [];
  }
  function resolvidos() {
    try { const r = JSON.parse(localStorage.getItem(CHAVE_RESOLVIDOS) || '[]'); return Array.isArray(r) ? r.filter((x) => typeof x === 'string') : []; } catch { return []; }
  }
  function marcarResolvido(id) {
    const r = new Set(resolvidos());
    r.add(id);
    try { localStorage.setItem(CHAVE_RESOLVIDOS, JSON.stringify([...r])); } catch { /* sem armazenamento */ }
  }

  // ---------------------------------------------------------------------------
  // O motor em segundo plano (Web Worker). Sem Worker: calcula na página mesmo, um pouco depois.
  // ---------------------------------------------------------------------------
  function calculista() {
    let w = null;
    let quebrado = false;
    let seq = 0;
    const espera = new Map();
    function iniciar() {
      if (quebrado || typeof Worker !== 'function') return;
      try {
        w = new Worker('/xadrez-motor.js');
        w.onmessage = (ev) => {
          const m = ev.data || {};
          const p = espera.get(m.id);
          if (!p) return;
          espera.delete(m.id);
          if (m.ok) p.resolve(m.r); else p.reject(new Error(m.erro || 'o motor falhou'));
        };
        w.onerror = (ev) => {
          if (ev && ev.preventDefault) ev.preventDefault();
          quebrado = true;
          w = null;
          // o que estava esperando é calculado aqui mesmo
          for (const [id, p] of espera) { espera.delete(id); setTimeout(() => { try { p.resolve(X.responder(p.msg)); } catch (e) { p.reject(e); } }, 0); }
        };
      } catch { w = null; quebrado = true; }
    }
    return {
      pedir(msg) {
        if (!w) iniciar();
        if (!w) return new Promise((resolve, reject) => setTimeout(() => { try { resolve(X.responder(msg)); } catch (e) { reject(e); } }, 30));
        const id = ++seq;
        return new Promise((resolve, reject) => { espera.set(id, { resolve, reject, msg }); w.postMessage({ ...msg, id }); });
      },
      /** Para o que estiver calculando (a resposta não interessa mais). */
      cancelar() {
        if (w && espera.size) { w.terminate(); w = null; }
        for (const [id, p] of espera) { espera.delete(id); p.reject(Object.assign(new Error('cancelado'), { cancelado: true })); }
      },
    };
  }
  const maquina = calculista();
  const professor = calculista();

  function novaGeracao() {
    est.geracao++;
    maquina.cancelar();
    professor.cancelar();
    est.pensando = false;
    est.revisao = null;
  }

  // ---------------------------------------------------------------------------
  // O tabuleiro
  // ---------------------------------------------------------------------------
  const tab = $('tabuleiro');
  const setasSvg = $('setas');
  const fantasma = $('fantasma');
  const celulas = [];
  for (let v = 0; v < 64; v++) { const b = h('button', { class: 'casa', type: 'button' }); celulas.push(b); tab.append(b); }
  const casaDaCelula = (v) => (est.virado ? 63 - v : v);
  const celulaDaCasa = (s) => (est.virado ? 63 - s : s);
  const posAtual = () => (est.vista ? est.vista.pos : est.partida.pos);

  function pecaEl(x) {
    return h('span', { class: `peca ${X.cor(x) ? 'preta' : 'branca'}`, texto: `${GLIFO[X.tipo(x)]}${VS}` });
  }
  function nomeDaPeca(x) {
    const [nome, genero] = NOME[X.tipo(x)];
    const corTxt = X.cor(x) ? (genero === 'f' ? 'preta' : 'preto') : (genero === 'f' ? 'branca' : 'branco');
    return `${nome} ${corTxt}`;
  }
  function ultimoDaPartida() {
    const u = est.partida.lances[est.partida.lances.length - 1];
    return u ? [X.casaDe(u.slice(0, 2)), X.casaDe(u.slice(2, 4))] : null;
  }
  const destinosDe = (s) => X.lancesLegais(est.partida.pos).filter((m) => X.deL(m) === s);

  function desenhar() {
    const pos = posAtual();
    const ult = est.vista ? est.vista.ultimo : ultimoDaPartida();
    const destinos = new Set();
    if (est.sel >= 0 && !est.vista) for (const m of destinosDe(est.sel)) destinos.add(X.paraL(m));
    const reiEmXeque = X.emXeque(pos) ? pos.reis[pos.vez === X.BRANCO ? 0 : 1] : -1;
    const destacadas = new Set(est.vista ? est.vista.casas : est.casas);
    for (let v = 0; v < 64; v++) {
      const s = casaDaCelula(v);
      const b = celulas[v];
      const x = pos.t[s];
      const l = s >> 3;
      const c = s & 7;
      const cls = ['casa', (l + c) % 2 ? 'escura' : 'clara'];
      if (ult && (ult[0] === s || ult[1] === s)) cls.push('ultimo');
      if (s === est.sel && !est.vista) cls.push('selecionada');
      if (destinos.has(s)) cls.push('alvo', ...(x ? ['ocupada'] : []));
      if (s === reiEmXeque) cls.push('xeque');
      if (destacadas.has(s)) cls.push('destaque');
      if (est.arrasto && est.arrasto.moveu && est.arrasto.de === s) cls.push('arrastando');
      b.className = cls.join(' ');
      b.dataset.casa = String(s);
      b.setAttribute('aria-label', `${X.nomeCasa(s)}: ${x ? nomeDaPeca(x) : 'vazia'}${destinos.has(s) ? ' (dá para ir aqui)' : ''}`);
      b.textContent = '';
      if ((v >> 3) === 7) b.append(h('span', { class: 'coord col', texto: 'abcdefgh'[c], 'aria-hidden': 'true' }));
      if ((v & 7) === 0) b.append(h('span', { class: 'coord lin', texto: String(8 - l), 'aria-hidden': 'true' }));
      if (x) b.append(pecaEl(x));
    }
    desenharSetas();
    atualizarJogadores();
    atualizarEstado();
    atualizarBarra();
    $('faixa-vista').hidden = !est.vista;
    if (est.vista) $('vista-titulo').textContent = est.vista.titulo;
  }

  function centro(s) { const v = celulaDaCasa(s); return [(v & 7) + 0.5, (v >> 3) + 0.5]; }
  function seta(de, para, classe) {
    const [x1, y1] = centro(de);
    const [x2, y2] = centro(para);
    const comp = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / comp;
    const uy = (y2 - y1) / comp;
    const nx = -uy;
    const ny = ux;
    const larg = 0.09;
    const largCab = 0.25;
    const cab = Math.min(0.42, comp * 0.5);
    const sx = x1 + ux * 0.26;
    const sy = y1 + uy * 0.26;
    const ex = x2 - ux * 0.1;
    const ey = y2 - uy * 0.1;
    const bx = ex - ux * cab;
    const by = ey - uy * cab;
    const pts = [[sx + nx * larg, sy + ny * larg], [bx + nx * larg, by + ny * larg], [bx + nx * largCab, by + ny * largCab], [ex, ey],
      [bx - nx * largCab, by - ny * largCab], [bx - nx * larg, by - ny * larg], [sx - nx * larg, sy - ny * larg]];
    const el = document.createElementNS(SVGNS, 'polygon');
    el.setAttribute('points', pts.map(([a, b]) => `${a.toFixed(3)},${b.toFixed(3)}`).join(' '));
    el.setAttribute('class', `seta${classe ? ` ${classe}` : ''}`);
    return el;
  }
  function desenharSetas() {
    setasSvg.textContent = '';
    for (const s of est.vista ? est.vista.setas : est.setas) if (s.de >= 0 && s.para >= 0 && s.de !== s.para) setasSvg.append(seta(s.de, s.para, s.classe));
  }
  const setaDeUci = (u, classe = '') => ({ de: X.casaDe(u.slice(0, 2)), para: X.casaDe(u.slice(2, 4)), classe });

  function nomeDoLado(lado) {
    const corTxt = lado === X.BRANCO ? 'brancas' : 'pretas';
    if (est.modo === 'maquina') return lado === est.cor ? `Você (${corTxt})` : `Máquina — nível ${est.nivel} (${X.NIVEIS[est.nivel].nome})`;
    if (est.modo === 'problema') return lado === est.cor ? `Você (${corTxt})` : maiuscula(corTxt);
    return maiuscula(corTxt);
  }
  function atualizarJogadores() {
    const pos = posAtual();
    const baixo = est.virado ? X.PRETO : X.BRANCO;
    const fim = !est.vista && X.situacao(est.partida.pos).fim;
    const conta = { [X.BRANCO]: [0, 0, 0, 0, 0, 0, 0], [X.PRETO]: [0, 0, 0, 0, 0, 0, 0] };
    for (let s = 0; s < 64; s++) { const x = pos.t[s]; if (x) conta[X.cor(x)][X.tipo(x)]++; }
    const material = (lado) => conta[lado].reduce((a, q, t) => a + q * VALOR[t], 0);
    const padrao = !est.vista && est.partida.fenInicial === X.INICIO;
    for (const [lado, onde] of [[baixo, 'baixo'], [baixo ^ 8, 'cima']]) {
      const nome = $(`nome-${onde}`);
      nome.textContent = nomeDoLado(lado);
      nome.classList.toggle('vez', !est.vista && !fim && pos.vez === lado);
      const caixa = $(`capturas-${onde}`);
      caixa.textContent = '';
      const outro = lado ^ 8;
      if (padrao) {
        let t = '';
        for (const tipo of [5, 4, 3, 2, 1]) t += `${GLIFO[tipo]}${VS}`.repeat(Math.max(0, INICIAL[tipo] - conta[outro][tipo]));
        caixa.append(t);
      }
      const dif = material(lado) - material(outro);
      if (dif > 0) caixa.append(h('span', { class: 'vantagem', texto: `+${dif}` }));
    }
  }
  function atualizarEstado(extra) {
    const el = $('estado');
    if (extra) { el.textContent = extra; return; }
    if (est.vista) { el.textContent = 'Vendo outra posição'; return; }
    const pos = est.partida.pos;
    const sit = X.situacao(pos);
    const lado = pos.vez === X.BRANCO ? 'brancas' : 'pretas';
    const xq = sit.xeque ? ' — xeque!' : '';
    let t;
    if (sit.fim) t = sit.motivo === 'xeque-mate' ? `Xeque-mate: ${sit.resultado === '1-0' ? 'as brancas venceram' : 'as pretas venceram'}` : `Empate (${sit.motivo})`;
    else if (est.pensando) t = 'A máquina está pensando…';
    else if (est.revisao) t = `Revisando… ${est.revisao.feitos}/${est.revisao.total}`;
    else if (est.modo === 'dois') t = `Vez das ${lado}${xq}`;
    else t = pos.vez === est.cor ? `Sua vez (${lado})${xq}` : `Vez das ${lado}${xq}`;
    el.textContent = t;
  }
  function atualizarBarra() {
    const cp = est.avaliacao;
    const pct = cp === null || cp === undefined ? 50 : 50 + 50 * Math.tanh(cp / 450);
    $('barra-brancas').style.height = `${Math.max(2, Math.min(98, pct)).toFixed(1)}%`;
    $('barra').classList.toggle('virada', est.virado);
    $('barra').title = cp === null || cp === undefined ? 'Toque em Analisar para ver quem está melhor' : `Pela última conta: ${X.notaEmPalavras(cp, X.BRANCO)}`;
  }

  // ---------------------------------------------------------------------------
  // Tocar e arrastar
  // ---------------------------------------------------------------------------
  function celulaNoPonto(x, y) {
    const r = tab.getBoundingClientRect();
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return -1;
    const vc = Math.min(7, Math.floor(((x - r.left) / r.width) * 8));
    const vl = Math.min(7, Math.floor(((y - r.top) / r.height) * 8));
    return casaDaCelula(vl * 8 + vc);
  }
  function podeMexer(s) {
    if (est.vista || est.pensando || est.revisao) return false;
    const pos = est.partida.pos;
    const x = pos.t[s];
    if (!x || X.cor(x) !== pos.vez || X.situacao(pos).fim) return false;
    if (est.modo !== 'dois' && pos.vez !== est.cor) return false;
    if (est.modo === 'problema' && (!est.problema || est.problema.resolvido)) return false;
    return true;
  }
  const ehDestino = (de, para) => de >= 0 && destinosDe(de).some((m) => X.paraL(m) === para);

  tab.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const s = celulaNoPonto(e.clientX, e.clientY);
    if (s < 0) return;
    e.preventDefault();
    if (est.sel >= 0 && s !== est.sel && ehDestino(est.sel, s)) { tentarLance(est.sel, s); return; }
    if (podeMexer(s)) {
      const jaEra = est.sel === s;
      est.sel = s;
      est.arrasto = { de: s, id: e.pointerId, x0: e.clientX, y0: e.clientY, moveu: false, jaEra };
      try { tab.setPointerCapture(e.pointerId); } catch { /* sem captura: o arrasto ainda funciona dentro do tabuleiro */ }
      desenhar();
    } else if (est.sel >= 0) { est.sel = -1; desenhar(); }
  });
  tab.addEventListener('pointermove', (e) => {
    const a = est.arrasto;
    if (!a || a.id !== e.pointerId) return;
    if (!a.moveu && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 6) return;
    if (!a.moveu) {
      a.moveu = true;
      fantasma.textContent = '';
      fantasma.append(pecaEl(est.partida.pos.t[a.de]));
      fantasma.hidden = false;
      desenhar();
    }
    const r = tab.getBoundingClientRect();
    fantasma.style.left = `${e.clientX - r.left}px`;
    fantasma.style.top = `${e.clientY - r.top}px`;
  });
  function soltar(e, cancelou) {
    const a = est.arrasto;
    if (!a || a.id !== e.pointerId) return;
    est.arrasto = null;
    fantasma.hidden = true;
    if (a.moveu && !cancelou) {
      const s = celulaNoPonto(e.clientX, e.clientY);
      if (s >= 0 && s !== a.de && ehDestino(a.de, s)) { tentarLance(a.de, s); return; }
    } else if (!a.moveu && a.jaEra) est.sel = -1; // tocar de novo na peça escolhida: solta
    desenhar();
  }
  tab.addEventListener('pointerup', (e) => soltar(e, false));
  tab.addEventListener('pointercancel', (e) => soltar(e, true));
  // pelo teclado (Enter ou espaço numa casa): o clique que não veio de um toque
  tab.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    const b = e.target.closest('.casa');
    if (!b) return;
    const s = Number(b.dataset.casa);
    if (est.sel >= 0 && s !== est.sel && ehDestino(est.sel, s)) { tentarLance(est.sel, s); return; }
    est.sel = podeMexer(s) && est.sel !== s ? s : -1;
    desenhar();
  });

  async function escolherPromocao(lado) {
    const dlg = $('dlg-promocao');
    const PECAS = [X.Q, X.R, X.B, X.N];
    const { valor } = await G.abrirDialogo(dlg, { antes: () => {
      const caixa = $('opcoes-promocao');
      caixa.textContent = '';
      for (const t of PECAS) {
        caixa.append(h('button', { type: 'button', 'aria-label': NOME[t][0], title: NOME[t][0], onclick: () => dlg.close(String(t)) }, pecaEl(t | lado)));
      }
    } });
    return PECAS.find((t) => String(t) === valor) ?? null;
  }

  async function tentarLance(de, para) {
    const pos = est.partida.pos;
    const certos = X.lancesLegais(pos).filter((m) => X.deL(m) === de && X.paraL(m) === para);
    est.sel = -1;
    if (!certos.length) { desenhar(); return; }
    let m = certos[0];
    if (certos.length > 1) {
      const escolha = await escolherPromocao(pos.vez);
      if (!escolha || est.partida.pos !== pos) { desenhar(); return; }
      m = certos.find((x) => X.promoL(x) === escolha) || certos[0];
    }
    fazerLance(m);
  }

  // ---------------------------------------------------------------------------
  // A partida
  // ---------------------------------------------------------------------------
  function fazerLance(m, { daMaquina = false } = {}) {
    const p = est.partida;
    const antes = { fen: X.paraFen(p.pos), historico: [...p.pos.historico], anteriores: [...p.sansEn], indice: p.lances.length, vez: p.pos.vez };
    const explicacao = daMaquina ? X.explicar(p.pos, m, { deQuem: 'adversario' }).texto : '';
    const r = X.jogar(p, m);
    if (!r.ok) { desenhar(); return; }
    est.sel = -1;
    est.dicaPasso = 0;
    est.setas = [];
    est.casas = [];
    est.marcas.length = antes.indice;
    est.marcas[antes.indice] = null;
    if (daMaquina) est.comentario = { ...(est.comentario || {}), maquina: { san: r.san, texto: explicacao }, dica: null, analise: null };
    else est.comentario = est.modo === 'problema' ? est.comentario : null;
    salvar();
    desenhar();
    listarLances();
    if (est.modo === 'problema') { conferirProblema(r); return; }
    if (!daMaquina && est.professor) comentar(antes, r); else mostrarProfessor();
    if (r.situacao.fim) { fimDePartida(r.situacao); return; }
    if (est.modo === 'maquina' && p.pos.vez !== est.cor) jogarMaquina();
  }

  async function comentar(antes, r) {
    est.comentario = { meu: { carregando: true, san: r.san, indice: antes.indice } };
    mostrarProfessor();
    try {
      const a = await professor.pedir({ tipo: 'avaliar', fen: antes.fen, historico: antes.historico, lance: r.uci, anteriores: antes.anteriores, profundidade: 4, tempoMs: 2000 });
      if (est.partida.lances[antes.indice] !== r.uci) return; // o lance foi desfeito
      est.marcas[antes.indice] = a.classe;
      est.avaliacao = antes.vez === X.BRANCO ? a.avaliacao : -a.avaliacao;
      if (est.comentario && est.comentario.meu && est.comentario.meu.indice === antes.indice) est.comentario.meu = { ...a, indice: antes.indice };
      salvar();
      listarLances();
      mostrarProfessor();
      atualizarBarra();
      if (est.fala) falar(`${a.rotulo} ${a.explicacao}${a.melhor ? ` Melhor era ${a.melhor.san}.` : ''}`);
    } catch (e) {
      if (e.cancelado || !est.comentario || !est.comentario.meu || est.comentario.meu.indice !== antes.indice) return;
      est.comentario.meu = { erro: e.message, indice: antes.indice };
      mostrarProfessor();
    }
  }

  async function jogarMaquina() {
    const g = est.geracao;
    est.pensando = true;
    atualizarEstado();
    const p = est.partida.pos;
    const respiro = new Promise((r) => setTimeout(r, 300)); // o lance da máquina não aparece no mesmo instante
    try {
      const [r] = await Promise.all([maquina.pedir({ tipo: 'lance', fen: X.paraFen(p), historico: [...p.historico], nivel: est.nivel }), respiro]);
      if (g !== est.geracao) return;
      est.pensando = false;
      const m = r && X.lerLance(est.partida.pos, r.uci);
      if (!m) { atualizarEstado(); return; }
      fazerLance(m, { daMaquina: true });
    } catch (e) {
      if (g !== est.geracao || e.cancelado) return;
      est.pensando = false;
      atualizarEstado(`A máquina não conseguiu jogar: ${e.message}`);
    }
  }

  function fimDePartida(sit) {
    let titulo;
    let texto;
    if (sit.motivo === 'xeque-mate') {
      titulo = 'Xeque-mate!';
      const brancasVenceram = sit.resultado === '1-0';
      if (est.modo === 'maquina') texto = brancasVenceram === (est.cor === X.BRANCO) ? 'Você venceu! Parabéns.' : 'A máquina venceu. Revise a partida para ver onde ela virou.';
      else texto = brancasVenceram ? 'As brancas venceram.' : 'As pretas venceram.';
    } else {
      titulo = 'Empate.';
      texto = `Por ${sit.motivo}.`;
    }
    est.comentario = { ...(est.comentario || {}), fim: { titulo, texto } };
    mostrarProfessor();
    atualizarEstado();
    if (est.fala) falar(`${titulo} ${texto}`);
  }

  function comecar({ modo = 'maquina', cor = X.BRANCO, nivel = est.nivel, professor: prof = est.professor, fala = est.fala, fen = X.INICIO } = {}) {
    novaGeracao();
    let partida;
    try { partida = X.criarPartida(fen); } catch (e) { atualizarEstado(`Posição inválida: ${e.message}`); return; }
    est.modo = modo;
    est.cor = cor;
    est.nivel = Math.max(1, Math.min(8, Math.round(Number(nivel) || 3)));
    est.professor = Boolean(prof);
    est.fala = Boolean(fala);
    est.partida = partida;
    est.problema = null;
    est.vista = null;
    est.marcas = [];
    est.setas = [];
    est.casas = [];
    est.sel = -1;
    est.dicaPasso = 0;
    est.comentario = null;
    est.avaliacao = null;
    est.virado = modo === 'maquina' ? cor === X.PRETO : false;
    salvar();
    desenhar();
    listarLances();
    mostrarProfessor();
    trocarAba('partida');
    if (modo === 'maquina' && est.partida.pos.vez !== cor && !X.situacao(est.partida.pos).fim) jogarMaquina();
  }

  function desfazer() {
    if (est.vista) { sairDaVista(); return; }
    if (est.modo === 'problema') { if (est.problema) abrirProblema(est.problema.prob); return; }
    const p = est.partida;
    if (!p.lances.length) return;
    // contra a máquina: volta até ser a sua vez de novo (o seu lance e o dela)
    const n = est.modo === 'maquina' && !est.pensando && p.pos.vez === est.cor && p.lances.length >= 2 ? 2 : 1;
    voltarPara(p.lances.length - n);
  }
  function voltarPara(indice, { setas = [], comentario = null } = {}) {
    const p = est.partida;
    novaGeracao();
    X.voltar(p, Math.max(0, p.lances.length - indice));
    est.marcas.length = p.lances.length;
    est.comentario = comentario;
    est.setas = setas;
    est.casas = [];
    est.sel = -1;
    est.dicaPasso = 0;
    salvar();
    desenhar();
    listarLances();
    mostrarProfessor();
    if (est.modo === 'maquina' && p.pos.vez !== est.cor && !X.situacao(p.pos).fim) jogarMaquina();
  }

  async function pedirDica() {
    if (est.vista || est.pensando || est.revisao) return;
    const p = est.partida.pos;
    if (X.situacao(p).fim) return;
    if (est.modo === 'problema' && est.problema) {
      est.comentario = { ...(est.comentario || {}), dica: { texto: est.problema.prob.dica } };
      mostrarProfessor();
      return;
    }
    est.dicaPasso = Math.min(3, est.dicaPasso + 1);
    const passo = est.dicaPasso;
    const n = est.partida.lances.length;
    est.comentario = { ...(est.comentario || {}), dica: { carregando: true, passo } };
    mostrarProfessor();
    try {
      const d = await professor.pedir({ tipo: 'dica', fen: X.paraFen(p), historico: [...p.historico], passo, profundidade: 4, tempoMs: 2000 });
      if (n !== est.partida.lances.length || !est.comentario) return;
      est.comentario.dica = { texto: d.texto, passo };
      est.casas = d.casa && passo < 3 ? [X.casaDe(d.casa)] : [];
      est.setas = passo >= 3 && d.uci ? [setaDeUci(d.uci, 'melhor')] : [];
      desenhar();
      mostrarProfessor();
      if (est.fala) falar(d.texto);
    } catch (e) {
      if (e.cancelado || !est.comentario) return;
      est.comentario.dica = { texto: `Não consegui a dica: ${e.message}` };
      mostrarProfessor();
    }
  }

  async function analisar() {
    if (est.revisao) return;
    const pos = posAtual();
    const alvo = est.vista || est;
    const sit = X.situacao(pos);
    if (sit.fim) { est.comentario = { ...(est.comentario || {}), analise: { texto: `A partida acabou: ${sit.motivo}.` } }; mostrarProfessor(); return; }
    const vista = est.vista;
    const n = est.partida.lances.length;
    est.comentario = { ...(est.comentario || {}), analise: { carregando: true } };
    mostrarProfessor();
    try {
      const a = await professor.pedir({ tipo: 'analisar', fen: X.paraFen(pos), historico: [...pos.historico], profundidade: 5, tempoMs: 3000, linhas: 3 });
      if (est.vista !== vista || n !== est.partida.lances.length || !est.comentario) return;
      est.comentario.analise = a;
      est.avaliacao = pos.vez === X.BRANCO ? a.avaliacao : -a.avaliacao;
      alvo.setas = a.melhores.slice(0, 3).map((x, i) => setaDeUci(x.uci, i === 0 ? 'melhor' : ''));
      desenhar();
      mostrarProfessor();
      if (est.fala) falar(`${maiuscula(a.emPalavras)}. O melhor lance é ${a.melhores[0] ? a.melhores[0].san : 'nenhum'}.`);
    } catch (e) {
      if (e.cancelado || !est.comentario) return;
      est.comentario.analise = { texto: `Não consegui analisar: ${e.message}` };
      mostrarProfessor();
    }
  }

  /** O professor confere os lances da partida (os seus, contra a máquina; todos, com outra pessoa). */
  async function revisar() {
    if (est.revisao || est.vista || !est.partida.lances.length || est.modo === 'problema') return;
    professor.cancelar();
    const g = est.geracao;
    const lances = [...est.partida.lances];
    const copia = X.criarPartida(est.partida.fenInicial);
    const conta = { melhor: 0, bom: 0, imprecisao: 0, erro: 0, 'erro grave': 0 };
    const erros = [];
    const quais = quemConfere(lances);
    est.revisao = { feitos: 0, total: quais.filter(Boolean).length };
    est.comentario = { revisao: { carregando: true } };
    mostrarProfessor();
    atualizarEstado();
    try {
      for (let i = 0; i < lances.length; i++) {
        if (quais[i]) {
          const pos = copia.pos;
          const a = await professor.pedir({ tipo: 'avaliar', fen: X.paraFen(pos), historico: [...pos.historico], lance: lances[i], anteriores: [...copia.sansEn], profundidade: 3, tempoMs: 900 });
          if (g !== est.geracao || est.partida.lances[i] !== lances[i]) return;
          est.marcas[i] = a.classe;
          conta[a.classe] = (conta[a.classe] || 0) + 1;
          if (a.melhor && (a.classe === 'imprecisao' || a.classe === 'erro' || a.classe === 'erro grave')) erros.push({ i, fen: X.paraFen(pos), uci: lances[i], a });
          est.revisao.feitos++;
          listarLances();
          atualizarEstado();
        }
        X.jogar(copia, lances[i]);
      }
      est.revisao = null;
      est.comentario = { revisao: { conta, erros } };
      salvar();
      mostrarProfessor();
      atualizarEstado();
      if (est.fala) falar(textoDaRevisao(conta));
    } catch (e) {
      if (g !== est.geracao) return;
      est.revisao = null;
      est.comentario = e.cancelado ? null : { revisao: { erro: e.message } };
      mostrarProfessor();
      atualizarEstado();
    }
  }
  /** Quais lances o professor confere: os da pessoa contra a máquina; todos, com outra pessoa. */
  function quemConfere(lances) {
    const q = X.criarPartida(est.partida.fenInicial);
    return lances.map((u) => { const minha = est.modo === 'dois' || q.pos.vez === est.cor; X.jogar(q, u); return minha; });
  }
  function textoDaRevisao(conta) {
    const partes = [];
    const nomes = { melhor: ['ótimo', 'ótimos'], bom: ['bom', 'bons'], imprecisao: ['imprecisão', 'imprecisões'], erro: ['erro', 'erros'], 'erro grave': ['erro grave', 'erros graves'] };
    for (const c of CLASSES) if (conta[c]) partes.push(`${conta[c]} ${conta[c] === 1 ? nomes[c][0] : nomes[c][1]}`);
    return partes.length ? `Revisão: ${partes.join(', ')}.` : 'Revisão: nenhum lance para conferir.';
  }

  // ---------------------------------------------------------------------------
  // Ver outra posição (um erro da revisão, uma posição que a IA mostrou)
  // ---------------------------------------------------------------------------
  function abrirVista({ fen, setas = [], casas = [], titulo = '', ultimo = null }) {
    let pos;
    try { pos = X.deFen(fen); } catch { return; }
    est.vista = { pos, setas, casas, titulo: titulo || 'Outra posição', ultimo };
    est.sel = -1;
    desenhar();
  }
  function sairDaVista() {
    est.vista = null;
    desenhar();
  }

  // ---------------------------------------------------------------------------
  // O professor (a caixa de comentários)
  // ---------------------------------------------------------------------------
  const botaoPequeno = (texto, onclick, primario = false) => h('button', { class: `botao pequeno${primario ? ' primario' : ''}`, type: 'button', texto, onclick });

  function textoVazio() {
    if (est.modo === 'dois') return est.professor ? 'Dois jogadores no mesmo aparelho. O professor comenta cada lance; "Analisar" mostra quem está melhor.' : 'Dois jogadores no mesmo aparelho. "Analisar" mostra quem está melhor.';
    if (!est.professor) return 'O professor está desligado (em "Nova", marque "Professor comenta"). "Dica" e "Analisar" funcionam igual.';
    return 'Jogue um lance. O professor comenta cada lance seu: o que ele faz e se havia um melhor.';
  }

  function mostrarProfessor() {
    const box = $('professor');
    const c = est.comentario || {};
    const frase = box.children.length === 1 ? box.firstElementChild : null;
    if (frase && frase.className === 'professor-vazio' && frase.textContent === textoVazio() && !Object.values(c).some(Boolean)) return; // já está dito
    box.textContent = '';
    box.className = 'professor';
    let algo = false;
    if (c.problema) {
      algo = true;
      if (c.problema.certo) box.classList.add('melhor');
      else if (c.problema.errado) box.classList.add('erro');
      box.append(h('p', {}, h('span', { class: 'rotulo', texto: c.problema.titulo }), ` ${c.problema.texto}`));
      const botoes = h('div', { class: 'botoes' });
      if (c.problema.certo) botoes.append(botaoPequeno('Próximo problema', proximoProblema, true));
      else {
        botoes.append(botaoPequeno('Dica', pedirDica));
        botoes.append(botaoPequeno('Ver a solução', verSolucao));
      }
      box.append(botoes);
    }
    if (c.meu) {
      algo = true;
      const m = c.meu;
      if (m.carregando) box.append(h('p', { texto: `${m.san}: o professor está olhando…` }));
      else if (m.erro) box.append(h('p', { texto: `Não consegui avaliar o lance: ${m.erro}` }));
      else {
        box.classList.add(classeCss(m.classe));
        box.append(h('p', {}, h('span', { class: 'rotulo', texto: m.rotulo }), ` ${m.san}: ${m.explicacao}`));
        if (m.melhor) box.append(h('p', { texto: `Melhor era ${m.melhor.san}: ${m.melhor.explicacao}` }));
        if (m.melhor && est.modo !== 'problema') {
          box.append(h('div', { class: 'botoes' },
            botaoPequeno('Tentar de novo', () => voltarPara(m.indice, { comentario: { dica: { texto: 'Pense de novo: qual lance melhora a sua posição?' } } })),
            botaoPequeno('Mostrar o melhor', () => voltarPara(m.indice, { setas: [setaDeUci(m.melhor.uci, 'melhor')], comentario: { dica: { texto: `A seta verde é o melhor lance (${m.melhor.san}). Jogue ele, ou outro, para seguir.` } } }))));
        }
      }
    }
    if (c.maquina) { algo = true; box.append(h('p', { class: 'maquina', texto: `A máquina jogou ${c.maquina.san}${c.maquina.texto ? `. ${c.maquina.texto}` : '.'}` })); }
    if (c.dica) {
      algo = true;
      box.append(h('p', { class: 'secao' }, h('span', { class: 'rotulo', texto: c.dica.passo ? `Dica ${c.dica.passo}/3:` : 'Dica:' }), ` ${c.dica.carregando ? 'pensando…' : c.dica.texto}`));
    }
    if (c.analise) {
      algo = true;
      const a = c.analise;
      const sec = h('div', { class: 'secao' });
      if (a.carregando) sec.append(h('p', { texto: 'Analisando a posição…' }));
      else if (a.texto) sec.append(h('p', { texto: a.texto }));
      else {
        sec.append(h('p', {}, h('span', { class: 'rotulo', texto: 'Análise:' }), ` ${maiuscula(a.emPalavras)} (olhando ${a.profundidade} ${a.profundidade === 1 ? 'lance' : 'lances'} à frente).`));
        const ol = h('ol', { class: 'linhas' });
        for (const x of a.melhores) ol.append(h('li', { texto: `${x.san} — ${x.emPalavras}` }));
        sec.append(ol);
      }
      box.append(sec);
    }
    if (c.revisao) {
      algo = true;
      const r = c.revisao;
      const sec = h('div', { class: 'secao' });
      if (r.carregando) sec.append(h('p', { texto: 'O professor está revisando a partida lance a lance…' }));
      else if (r.erro) sec.append(h('p', { texto: `Não consegui revisar: ${r.erro}` }));
      else {
        sec.append(h('p', {}, h('span', { class: 'rotulo', texto: 'Revisão.' }), ` ${textoDaRevisao(r.conta).replace(/^Revisão: /, '')}`));
        if (r.erros.length) {
          const ul = h('ul', { class: 'erros' });
          for (const e of r.erros.slice(0, 12)) {
            const pos = X.deFen(e.fen);
            const num = `${pos.numero}${pos.vez === X.BRANCO ? '.' : '...'}`;
            const titulo = `${num} ${e.a.san}${SINAL[e.a.classe] || ''} — melhor era ${e.a.melhor.san}`;
            ul.append(h('li', {}, h('span', { texto: titulo }), botaoPequeno('Ver', () => abrirVista({ fen: e.fen, setas: [setaDeUci(e.uci), setaDeUci(e.a.melhor.uci, 'melhor')], titulo: `${titulo} (laranja: o jogado; verde: o melhor)` }))));
          }
          sec.append(ul);
        } else sec.append(h('p', { texto: 'Nenhum erro: muito bem!' }));
      }
      box.append(sec);
    }
    if (c.fim) {
      algo = true;
      box.append(h('p', { class: 'secao' }, h('span', { class: 'rotulo', texto: c.fim.titulo }), ` ${c.fim.texto}`));
      box.append(h('div', { class: 'botoes' }, botaoPequeno('Nova partida', abrirNova, true), botaoPequeno('Revisar a partida', revisar)));
    }
    if (!algo) box.append(h('p', { class: 'professor-vazio', texto: textoVazio() }));
  }

  const semPecas = (t) => String(t || '').replace(/[♔-♟]\ufe0e?/g, ''); // o desenho da peça não se lê em voz alta
  function falar(texto) {
    if (!G || !G.podeFalar()) return;
    try { G.pararFala(); G.falar(semPecas(texto)); } catch { /* sem voz */ }
  }

  // ---------------------------------------------------------------------------
  // Lances, abertura e abas
  // ---------------------------------------------------------------------------
  function listarLances() {
    const ol = $('lances');
    ol.textContent = '';
    const p = est.partida;
    const inicial = X.deFen(p.fenInicial);
    let num = inicial.numero;
    let vez = inicial.vez;
    let li = null;
    p.sans.forEach((s, i) => {
      if (vez === X.BRANCO || !li) {
        li = h('li', {}, h('span', { class: 'num', texto: `${num}.` }));
        if (vez === X.PRETO) li.append(h('span', { class: 'lance', texto: '…' }));
        ol.append(li);
      }
      const marca = est.marcas[i];
      li.append(h('span', { class: `lance${i === p.sans.length - 1 ? ' atual' : ''}` }, s, marca && SINAL[marca] ? h('span', { class: `marca ${classeCss(marca)}`, texto: SINAL[marca], title: maiuscula(marca === 'imprecisao' ? 'imprecisão' : marca) }) : null));
      if (vez === X.PRETO) num++;
      vez ^= 8;
    });
    ol.scrollTop = ol.scrollHeight;
    const ab = p.fenInicial === X.INICIO ? X.abertura(p.sansEn) : null;
    const el = $('abertura');
    el.hidden = !ab;
    el.textContent = '';
    if (ab) el.append(h('strong', { texto: ab.nome }), ` — ${ab.ideia}`);
  }

  function trocarAba(nome) {
    for (const b of document.querySelectorAll('.aba-botao')) b.setAttribute('aria-selected', String(b.dataset.aba === nome));
    for (const a of ['partida', 'problemas', 'licoes']) $(`aba-${a}`).hidden = a !== nome;
  }

  // ---------------------------------------------------------------------------
  // Problemas e lições
  // ---------------------------------------------------------------------------
  function listarProblemas() {
    const ul = $('lista-problemas');
    ul.textContent = '';
    const feitos = new Set(resolvidos());
    for (const prob of X.PROBLEMAS) {
      ul.append(h('li', {}, h('button', { type: 'button', onclick: () => abrirProblema(prob) },
        h('span', {}, feitos.has(prob.id) ? h('span', { class: 'feito', texto: '✓ ' }) : null, prob.titulo),
        h('span', { class: 'tarefa', texto: prob.tarefa }))));
    }
  }
  function abrirProblema(prob) {
    novaGeracao();
    est.modo = 'problema';
    est.problema = { prob, resolvido: false };
    est.partida = X.criarPartida(prob.fen);
    est.cor = est.partida.pos.vez;
    est.virado = est.cor === X.PRETO;
    est.marcas = [];
    est.setas = [];
    est.casas = [];
    est.sel = -1;
    est.vista = null;
    est.avaliacao = null;
    est.comentario = { problema: { titulo: prob.titulo, texto: `${maiuscula(prob.tarefa)}. Jogam as ${est.cor === X.BRANCO ? 'brancas' : 'pretas'}.` } };
    salvar();
    desenhar();
    listarLances();
    mostrarProfessor();
    trocarAba('partida');
  }
  function conferirProblema(r) {
    const prob = est.problema && est.problema.prob;
    if (!prob) return;
    const c = X.conferirProblema(prob, r.uci);
    if (c.certo) {
      est.problema.resolvido = true;
      marcarResolvido(prob.id);
      est.comentario = { problema: { titulo: `✓ ${prob.titulo}.`, texto: c.texto, certo: true } };
    } else {
      est.comentario = { problema: { titulo: `${prob.titulo}.`, texto: c.texto, errado: true } };
      const g = est.geracao;
      setTimeout(() => {
        if (g !== est.geracao || est.modo !== 'problema' || !est.partida.lances.length) return;
        X.voltar(est.partida, est.partida.lances.length);
        salvar();
        desenhar();
        listarLances();
      }, 1200);
    }
    mostrarProfessor();
    listarProblemas();
    if (est.fala) falar(c.texto);
  }
  function verSolucao() {
    const prob = est.problema && est.problema.prob;
    if (!prob) return;
    const pos = X.deFen(prob.fen);
    const m = X.lerLance(pos, prob.solucao);
    if (!m) return;
    if (est.partida.lances.length) X.voltar(est.partida, est.partida.lances.length);
    est.setas = [setaDeUci(X.uci(m), 'melhor')];
    est.comentario = { problema: { titulo: `${prob.titulo}.`, texto: `A solução é ${X.san(pos, m)}: ${X.explicar(pos, m).texto} Jogue o lance para conferir.` } };
    desenhar();
    listarLances();
    mostrarProfessor();
  }
  function proximoProblema() {
    const feitos = new Set(resolvidos());
    const atual = est.problema ? X.PROBLEMAS.indexOf(est.problema.prob) : -1;
    const ordem = [...X.PROBLEMAS.slice(atual + 1), ...X.PROBLEMAS.slice(0, atual + 1)];
    abrirProblema(ordem.find((p) => !feitos.has(p.id)) || ordem[0]);
  }

  let licaoAberta = null;
  function listarLicoes() {
    const ul = $('lista-licoes');
    ul.textContent = '';
    for (const l of X.LICOES) ul.append(h('li', {}, h('button', { type: 'button', onclick: () => abrirLicao(l) }, h('span', { texto: l.titulo }), l.fen ? h('span', { class: 'tarefa', texto: 'com prática' }) : null)));
  }
  function abrirLicao(l) {
    licaoAberta = l;
    $('licao').hidden = false;
    $('licao-titulo').textContent = l.titulo;
    $('licao-texto').textContent = l.texto;
    $('btn-praticar').hidden = !l.fen;
    if (l.fen) abrirVista({ fen: l.fen, titulo: `Lição: ${l.titulo}` });
  }

  // ---------------------------------------------------------------------------
  // Nova partida, PGN e FEN
  // ---------------------------------------------------------------------------
  function nomeNivel() {
    const n = Number($('nivel').value);
    $('nome-nivel').textContent = `${n} — ${X.NIVEIS[n].nome}`;
  }
  function campoDoModo() {
    const modo = $('form-nova').elements.namedItem('modo').value;
    $('campo-cor').hidden = modo !== 'maquina';
    $('campo-nivel').hidden = modo !== 'maquina';
  }
  async function abrirNova() {
    const f = $('form-nova');
    // o returnValue volta a '' a cada vez (senão o Esc repetia o "Começar" da última vez); os campos são lidos no fim
    // DESTA vez, antes de a próxima arrumá-los
    const { valor, dados } = await G.abrirDialogo($('dlg-nova'), {
      antes: () => {
        f.elements.namedItem('modo').value = est.modo === 'dois' ? 'dois' : 'maquina';
        f.elements.namedItem('cor').value = est.cor === X.PRETO ? 'b' : 'w';
        $('nivel').value = String(est.nivel);
        $('opt-professor').checked = est.professor;
        $('opt-fala').checked = est.fala;
        const meio = est.modo !== 'problema' && (est.partida.lances.length > 0 || est.partida.fenInicial !== X.INICIO) && !X.situacao(est.partida.pos).fim;
        $('campo-daqui').hidden = !meio;
        $('opt-daqui').checked = false;
        nomeNivel();
        campoDoModo();
      },
      ler: () => ({
        modo: f.elements.namedItem('modo').value === 'dois' ? 'dois' : 'maquina', c: f.elements.namedItem('cor').value,
        nivel: Number($('nivel').value), professor: $('opt-professor').checked, fala: $('opt-fala').checked,
        daqui: $('opt-daqui').checked && !$('campo-daqui').hidden,
      }),
    });
    if (valor !== 'comecar' || !dados) return;
    const cor = dados.c === 'b' ? X.PRETO : dados.c === '?' ? (Math.random() < 0.5 ? X.BRANCO : X.PRETO) : X.BRANCO;
    comecar({ modo: dados.modo, cor, nivel: dados.nivel, professor: dados.professor, fala: dados.fala, fen: dados.daqui ? X.paraFen(est.partida.pos) : X.INICIO });
  }
  $('form-nova').addEventListener('change', (e) => { if (e.target.name === 'modo') campoDoModo(); });
  $('nivel').addEventListener('input', nomeNivel);

  function lerTextoDePartida(t) {
    if (!t) throw new Error('cole um PGN ou um FEN');
    if (/^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}\s+[wb]\b/.test(t)) return X.criarPartida(t);
    const p = X.dePgn(t);
    if (!p.lances.length && !/\[FEN\s/.test(t)) throw new Error('não achei lances nem uma posição');
    return p;
  }
  $('form-importar').addEventListener('submit', (e) => {
    const valor = e.submitter ? e.submitter.value : 'abrir';
    if (valor !== 'abrir') return;
    e.preventDefault();
    const erro = $('erro-importar');
    try {
      const partida = lerTextoDePartida($('texto-importar').value.trim());
      novaGeracao();
      est.modo = 'dois';
      est.partida = partida;
      est.problema = null;
      est.vista = null;
      est.marcas = [];
      est.setas = [];
      est.casas = [];
      est.comentario = { dica: { texto: 'Partida aberta. Jogue daqui (os dois lados) ou toque em "Nova" › contra a máquina › "Começar da posição que está no tabuleiro".' } };
      est.avaliacao = null;
      est.virado = false;
      salvar();
      desenhar();
      listarLances();
      mostrarProfessor();
      trocarAba('partida');
      $('dlg-importar').close();
    } catch (err) {
      erro.textContent = `Não deu para abrir: ${err.message}`;
      erro.hidden = false;
    }
  });
  $('btn-importar').addEventListener('click', () => { $('erro-importar').hidden = true; $('dlg-importar').showModal(); });
  $('btn-pgn').addEventListener('click', (e) => {
    const hoje = new Date();
    const data = `${hoje.getFullYear()}.${String(hoje.getMonth() + 1).padStart(2, '0')}.${String(hoje.getDate()).padStart(2, '0')}`;
    const nome = (lado) => (est.modo === 'maquina' ? (lado === est.cor ? 'Você' : `Gemini Code (nível ${est.nivel})`) : '?');
    const pgn = X.paraPgn(est.partida, { brancas: nome(X.BRANCO), pretas: nome(X.PRETO), data });
    if (G) G.copiarTexto(pgn, e.currentTarget);
  });

  // ---------------------------------------------------------------------------
  // A IA (o chat do site, com o tabuleiro junto)
  // ---------------------------------------------------------------------------
  const iaLista = $('ia-lista');
  function msg(classe, texto) {
    const li = h('li', { class: `ia-msg ${classe}` });
    if (classe === 'ia' && G) li.append(G.montarMarkdown(G.analisarMarkdown(texto))); else li.textContent = texto;
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
    return li;
  }
  function marcarIA(ocupada) {
    est.iaOcupada = ocupada;
    $('ia-enviar').textContent = ocupada ? 'Parar' : 'Enviar';
    for (const c of document.querySelectorAll('.chip')) c.disabled = ocupada;
  }
  function abrirIA(abrir = true) {
    $('ia').hidden = !abrir;
    $('btn-ia').setAttribute('aria-expanded', String(abrir));
    if (abrir) $('ia-texto').focus();
  }
  async function chamar(caminho, corpo) {
    const res = await api(caminho, corpo);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.erro || `HTTP ${res.status}`);
    return j;
  }
  function cartaoPergunta(ev) {
    const li = h('li', { class: 'ia-pergunta', 'data-pergunta': String(ev.id || '') });
    const responder = async (resposta) => {
      li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await chamar('/api/confirmar', { id: ev.id, resposta }); li.append(h('p', { texto: resposta === 's' ? 'Permitido.' : 'Não permitido.' })); } catch (e) { li.append(h('p', { texto: e.message })); }
    };
    li.append(h('strong', { texto: 'A IA pede a sua permissão' }), h('pre', { texto: G.lerPergunta(ev.texto).texto }),
      h('div', { class: 'botoes' }, botaoPequeno('Permitir', () => responder('s'), true), botaoPequeno('Não permitir', () => responder('n'))));
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
  }
  function expirarPergunta(id) {
    const li = iaLista.querySelector(`[data-pergunta="${CSS.escape(String(id))}"]`);
    if (!li) return;
    li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    li.append(h('p', { texto: 'Sem resposta a tempo: contou como "não".' }));
  }

  /** O que a ferramenta "xadrez" (ação "mostrar") manda para o tabuleiro: conferido de novo aqui. */
  function mostrarDaIA(ev) {
    const setas = (Array.isArray(ev.setas) ? ev.setas : []).filter((u) => typeof u === 'string' && UCI.test(u)).slice(0, 8).map((u) => setaDeUci(u));
    const casas = (Array.isArray(ev.casas) ? ev.casas : []).filter((c) => typeof c === 'string' && CASA.test(c)).slice(0, 16).map(X.casaDe);
    const titulo = semControles(ev.texto).slice(0, 160) || 'Mostrado pela IA';
    if (typeof ev.fen === 'string' && ev.fen) {
      let pos;
      try { pos = X.deFen(ev.fen.slice(0, 120)); } catch { return; }
      const igual = (a, b) => X.paraFen(a).split(' ').slice(0, 4).join(' ') === X.paraFen(b).split(' ').slice(0, 4).join(' ');
      if (!igual(pos, posAtual())) { abrirVista({ fen: X.paraFen(pos), setas, casas, titulo }); return; }
    }
    const alvo = est.vista || est;
    alvo.setas = setas;
    alvo.casas = casas;
    desenhar();
  }

  async function pedirIA(pedido) {
    pedido = String(pedido || '').trim();
    if (!pedido || est.iaOcupada) return;
    if (!api) { msg('erro', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code xadrez): sem a chave da sessão a IA não responde. O tabuleiro funciona igual.'); caixaIA.devolver(pedido); return; }
    marcarIA(true);
    msg('voce', pedido);
    const st = msg('status', 'Olhando o tabuleiro…');
    let resposta = '';
    let recebida = false; // o servidor aceitou a pergunta (antes disso, um erro devolve o texto para a caixa)
    const aoVivo = G.respostaAoVivo(() => msg('ia', ''), iaLista);
    const mostrar = (final) => aoVivo(resposta, final);
    const voz = est.fala ? G.falarAoVivo() : null; // v0.107.0: com "Falar", a resposta é dita enquanto chega
    try {
      // a partida inteira (o servidor refaz cada lance pelo motor) e, se for o caso, a outra posição que está na tela
      const xadrez = {
        fenInicial: est.partida.fenInicial, lances: est.partida.lances.slice(0, 1000), modo: est.modo,
        ...(est.modo !== 'dois' ? { cor: est.cor === X.BRANCO ? 'brancas' : 'pretas' } : {}),
        ...(est.modo === 'maquina' ? { nivel: est.nivel } : {}),
        ...(est.vista ? { vista: { fen: X.paraFen(est.vista.pos), titulo: est.vista.titulo.slice(0, 200) } } : {}),
        ...(est.problema ? { problema: est.problema.prob.titulo } : {}),
      };
      const res = await api('/api/conversa', { texto: pedido, xadrez });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro || `HTTP ${res.status}`); }
      recebida = true;
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { resposta += ev.texto || ''; mostrar(false); if (voz) voz.empurrar(semPecas(ev.texto)); } else if (ev.tipo === 'ferramenta') st.textContent = ev.nome === 'xadrez' ? 'Calculando no tabuleiro…' : `Usando: ${ev.nome}`;
        else if (ev.tipo === 'xadrez') mostrarDaIA(ev);
        else if (ev.tipo === 'pergunta') cartaoPergunta(ev);
        else if (ev.tipo === 'pergunta-expirou') expirarPergunta(ev.id);
        else if (ev.tipo === 'resposta') { if (ev.texto) resposta = ev.texto; if (ev.interrompido) resposta = `${resposta}\n\n(parado)`; } else if (ev.tipo === 'erro') {
          msg('erro', ev.chave ? G.FALTA_CHAVE : (ev.texto || 'Erro.'));
        }
      }
      mostrar(true);
      st.remove();
      if (voz) { if (est.fala && resposta && !/\(parado\)$/.test(resposta)) voz.fim(semPecas(resposta)); else voz.parar(); }
    } catch (e) { if (voz) voz.parar(); st.remove(); msg('erro', `Não deu: ${e.message}`); if (!recebida) caixaIA.devolver(pedido); } finally { marcarIA(false); }
  }
  async function pararIA() { try { await chamar('/api/parar', {}); } catch { /* já parou */ } }
  $('ia-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (est.iaOcupada) { pararIA(); return; }
    const t = $('ia-texto').value;
    $('ia-texto').value = '';
    pedirIA(t);
  });
  const caixaIA = G.caixaDaIA($('ia-texto'), $('ia-form')); // v0.107.0: cresce com o texto e não perde a pergunta que não foi
  $('ia-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c && !est.iaOcupada) pedirIA(c.dataset.pedido); });

  // ---------------------------------------------------------------------------
  // Botões e começo
  // ---------------------------------------------------------------------------
  $('btn-nova').addEventListener('click', abrirNova);
  $('btn-ia').addEventListener('click', () => abrirIA($('ia').hidden));
  $('btn-fechar-ia').addEventListener('click', () => abrirIA(false));
  $('btn-desfazer').addEventListener('click', desfazer);
  $('btn-virar').addEventListener('click', () => { est.virado = !est.virado; salvar(); desenhar(); });
  $('btn-dica').addEventListener('click', pedirDica);
  $('btn-analisar').addEventListener('click', analisar);
  $('btn-revisar').addEventListener('click', revisar);
  $('btn-sair-vista').addEventListener('click', sairDaVista);
  $('btn-praticar').addEventListener('click', () => {
    if (!licaoAberta || !licaoAberta.fen) return;
    const pos = X.deFen(licaoAberta.fen);
    comecar({ modo: 'maquina', cor: pos.vez, nivel: Math.max(est.nivel, 4), fen: licaoAberta.fen });
  });
  for (const b of document.querySelectorAll('.aba-botao')) b.addEventListener('click', () => trocarAba(b.dataset.aba));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('ia').hidden && !document.querySelector('dialog[open]')) abrirIA(false); });

  restaurar();
  listarProblemas();
  listarLicoes();
  desenhar();
  listarLances();
  mostrarProfessor();
  if (est.modo === 'maquina' && est.partida.pos.vez !== est.cor && !X.situacao(est.partida.pos).fim) jogarMaquina();

  // para os testes (a página no Chromium) e para quem quiser brincar pelo console
  window.__xadrez = Object.freeze({ est, X, comecar, abrirProblema, pedirDica, analisar, revisar, desfazer, mostrarDaIA, tentarLance, fazerLance, abrirVista, sairDaVista });
})();
