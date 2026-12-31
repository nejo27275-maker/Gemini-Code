/* musica.js (v0.67.0) — a página do estúdio de música do gemini-code:
 *  - criar: a música (nome, andamento, compassos, tom), as faixas (instrumento, volume, mudo) e o quadriculado das
 *    notas (o teclado do piano na vertical, o tempo na horizontal; na bateria, as peças). Tocar e exportar (WAV, MIDI,
 *    .json) usam o mesmo sintetizador do núcleo (musica-nucleo.js), num Web Worker para a tela não travar;
 *  - copiar instrumento: grava uma nota (ou abre um áudio), acha a nota dela e o som vira um instrumento da música;
 *  - ver música: a onda, o espectrograma, o andamento, o tom e a melodia de um áudio; um MIDI abre no editor;
 *  - a IA: o chat do site com a música aberta junto; a música que ela compuser aparece com "Usar esta música".
 * Tudo é montado elemento por elemento (textContent); o que vem da IA passa pelo Markdown seguro do comum.js, e toda
 * música (do localStorage, de um arquivo, da IA) passa por MusicaNucleo.validarMusica. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const N = window.MusicaNucleo;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();

  const h = (tag, props = {}, ...filhos) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'texto') el.textContent = v;
      // v0.79.0: o estilo vai pelo CSSOM (um objeto). O atributo style="..." é barrado pela CSP (style-src 'self'), e
      // por isso a cor de cada faixa nunca aparecia.
      else if (k === 'style') { for (const [p, val] of Object.entries(v)) el.style.setProperty(p, String(val)); }
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) el.append(f);
    return el;
  };
  const botao = (texto, onclick, classe = 'botao pequeno') => h('button', { class: classe, type: 'button', texto, onclick });

  const CORES = ['#2563eb', '#db2777', '#0891b2', '#16a34a', '#ea580c', '#ca8a04', '#475569', '#9333ea'];
  // v0.79.0: o número da faixa em branco ou quase preto, o que tiver mais contraste com a cor dela (todas passam de 4,5:1)
  const textoSobre = (hex) => (G && G.textoSobre ? G.textoSobre(hex) : '#ffffff');
  const CHAVE = 'gc-musica-atual';
  const MAX_ARQUIVO_AUDIO = 60 * 1024 * 1024;
  const est = {
    musica: null, faixa: 0, pagina: 0, oitava: 4, ac: null, analisador: null, tocando: null, cache: { chave: '', buffer: null },
    gravacao: null, amostraNova: null, ver: null, verTocando: null, iaOcupada: false,
    desfazer: [], refazer: [], foto: '',
  };
  const MAX_DESFAZER = 40;

  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code musica)');
    const res = await api(caminho, corpo);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.erro || `HTTP ${res.status}`);
    return d;
  }
  async function confirmar(texto) {
    const { valor } = await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = texto; } });
    return valor === 'sim';
  }

  // ---------------------------------------------------------------------------
  // O trabalho pesado num Web Worker (o próprio musica-nucleo.js; v0.86.0: e o efeitos-nucleo.js para os efeitos).
  // Sem Worker: faz aqui mesmo (`aqui`), um pouco depois.
  // ---------------------------------------------------------------------------
  function criarTrabalhador(arquivo, aqui) {
    let w = null;
    let quebrado = false;
    let seq = 0;
    const espera = new Map();
    function iniciar() {
      if (quebrado || typeof Worker !== 'function') return;
      try {
        w = new Worker(arquivo);
        w.onmessage = (ev) => {
          const m = ev.data || {};
          const p = espera.get(m.id);
          if (!p) return;
          espera.delete(m.id);
          if (m.ok) p.resolve(m.r); else p.reject(new Error(m.erro || 'falhou'));
        };
        w.onerror = (ev) => {
          if (ev && ev.preventDefault) ev.preventDefault();
          quebrado = true;
          w = null;
          for (const [id, p] of espera) { espera.delete(id); setTimeout(() => { try { p.resolve(aqui(p.msg)); } catch (e) { p.reject(e); } }, 0); }
        };
      } catch { w = null; quebrado = true; }
    }
    return {
      pedir(msg, transferir = []) {
        if (!w) iniciar();
        if (!w) return new Promise((resolve, reject) => setTimeout(() => { try { resolve(aqui(msg)); } catch (e) { reject(e); } }, 20));
        const id = ++seq;
        return new Promise((resolve, reject) => { espera.set(id, { resolve, reject, msg }); w.postMessage({ ...msg, id }, transferir); });
      },
    };
  }
  const trabalhador = criarTrabalhador('/musica-nucleo.js', (msg) => N.trabalhar(msg).r);

  // ---------------------------------------------------------------------------
  // O som (Web Audio): criado no primeiro toque (regra dos navegadores)
  // ---------------------------------------------------------------------------
  function audio() {
    if (!est.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('este navegador não toca som pela página');
      est.ac = new AC();
      est.analisador = est.ac.createAnalyser();
      est.analisador.fftSize = 256;
      est.analisador.connect(est.ac.destination);
    }
    if (est.ac.state === 'suspended') est.ac.resume().catch(() => {});
    return est.ac;
  }
  const taxaDeSom = () => Math.min(48000, Math.max(22050, Math.round(audio().sampleRate)));
  function paraBuffer({ canais, taxa }) {
    const ac = audio();
    const b = ac.createBuffer(canais.length, canais[0].length, taxa);
    canais.forEach((c, i) => b.copyToChannel(c instanceof Float32Array ? c : new Float32Array(c), i));
    return b;
  }
  /** Toca uns números de som (uma nota de prévia). */
  function tocarSom(som, taxa) {
    if (!som || !som.length) return;
    const ac = audio();
    const b = ac.createBuffer(1, som.length, taxa);
    b.copyToChannel(som instanceof Float32Array ? som : new Float32Array(som), 0);
    const src = ac.createBufferSource();
    src.buffer = b;
    src.connect(est.analisador);
    src.start();
  }
  function previaDaNota(faixa, nota) {
    try {
      const taxa = taxaDeSom();
      tocarSom(N.previa(faixa.instrumento, nota, { taxa, amostra: faixa.amostra, segundos: 0.4 }), taxa);
    } catch { /* sem som: a nota entra do mesmo jeito */ }
  }

  // ---------------------------------------------------------------------------
  // A música: guardada no navegador a cada mudança (validada ao abrir)
  // ---------------------------------------------------------------------------
  let guardarDepois = null;
  function guardar() {
    clearTimeout(guardarDepois);
    guardarDepois = setTimeout(() => {
      try { localStorage.setItem(CHAVE, JSON.stringify(est.musica)); } catch { status('O navegador não guardou a música (sem espaço): exporte o .json para não perder.', true); }
    }, 300);
  }
  function carregar() {
    try {
      const t = localStorage.getItem(CHAVE);
      if (t) return N.validarMusica(JSON.parse(t));
    } catch { /* estragada: começa uma nova */ }
    return N.novaMusica();
  }
  const faixaAtual = () => est.musica.faixas[est.faixa] || null;
  const temNotas = () => est.musica.faixas.some((f) => f.notas.length);
  const passosPorCompasso = () => est.musica.compasso * est.musica.divisao;
  const total = () => N.totalDePassos(est.musica);

  /** Troca a música aberta (validada) e desenha tudo de novo. Dá para desfazer (a anterior volta). */
  function usarMusica(m, { avisar = '' } = {}) {
    parar();
    est.musica = N.validarMusica(m);
    est.faixa = Math.min(est.faixa, Math.max(0, est.musica.faixas.length - 1));
    est.pagina = 0;
    escolherOitava();
    lembrar();
    guardar();
    desenharTudo();
    if (avisar) status(avisar);
  }
  /** Depois de mexer: guarda (e lembra para o desfazer), e se estiver tocando, toca de novo do mesmo ponto. */
  function mudou({ grade = true, faixas = true } = {}) {
    est.musica = N.validarMusica(est.musica);
    lembrar();
    guardar();
    if (faixas) desenharFaixas();
    if (grade) desenharGrade();
    desenharSubtitulo();
    if (est.tocando) recomecar();
  }

  // ---------------------------------------------------------------------------
  // Desfazer e refazer: cada mudança guarda a música de antes (no máximo 40)
  // ---------------------------------------------------------------------------
  function marcarDesfazer() {
    $('ed-desfazer').disabled = !est.desfazer.length;
    $('ed-refazer').disabled = !est.refazer.length;
  }
  function lembrar() {
    const agora = JSON.stringify(est.musica);
    if (agora === est.foto) return;
    if (est.foto) {
      est.desfazer.push(est.foto);
      if (est.desfazer.length > MAX_DESFAZER) est.desfazer.shift();
    }
    est.refazer = [];
    est.foto = agora;
    marcarDesfazer();
  }
  function aplicarFoto() {
    est.musica = N.validarMusica(JSON.parse(est.foto));
    est.faixa = Math.min(est.faixa, Math.max(0, est.musica.faixas.length - 1));
    est.pagina = Math.min(est.pagina, Math.max(0, Math.ceil(est.musica.compassos / 2) - 1));
    guardar();
    desenharTudo();
    marcarDesfazer();
    if (est.tocando) recomecar();
  }
  function desfazer() {
    if (!est.desfazer.length) return;
    est.refazer.push(est.foto);
    est.foto = est.desfazer.pop();
    aplicarFoto();
    status('Desfeito.');
  }
  function refazer() {
    if (!est.refazer.length) return;
    est.desfazer.push(est.foto);
    est.foto = est.refazer.pop();
    aplicarFoto();
    status('Refeito.');
  }
  $('ed-desfazer').addEventListener('click', desfazer);
  $('ed-refazer').addEventListener('click', refazer);
  /** O atalho é da página só fora dos campos (o evento pode vir do próprio documento, que não tem "closest"). */
  const emCampo = (alvo, extra = '') => alvo instanceof Element && Boolean(alvo.closest(`input, textarea, select, [contenteditable]${extra}`));
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || String(e.key).toLowerCase() !== 'z' || emCampo(e.target)) return;
    e.preventDefault();
    if (e.shiftKey) refazer(); else desfazer();
  });

  // ---------------------------------------------------------------------------
  // O cabeçalho da música
  // ---------------------------------------------------------------------------
  function desenharSubtitulo() {
    const m = est.musica;
    const s = Math.round(N.duracao(m));
    $('subtitulo').textContent = `${m.titulo} · ${m.bpm} bpm · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function preencherSelects() {
    for (let c = 2; c <= 7; c++) $('m-compasso').append(h('option', { value: String(c), texto: `${c}` }));
    const tons = [['', 'nenhum'], ...N.NOMES.map((n, i) => [n, `${N.NOMES_PT[i]} (${n})`])];
    for (const [v, t] of tons) { $('m-tom').append(h('option', { value: v, texto: t })); if (v) $('cp-tom').append(h('option', { value: v, texto: t })); }
    $('m-escala').append(h('option', { value: '', texto: 'nenhuma' }));
    for (const e of Object.keys(N.ESCALAS)) $('m-escala').append(h('option', { value: e, texto: ESCALA_ESCRITA[e] || e }));
    for (const [k, e] of Object.entries(N.ESTILOS)) $('cp-estilo').append(h('option', { value: k, texto: e.nome }));
    // v0.95.0: o balanço (swing): a segunda colcheia de cada tempo um pouco atrasada
    for (const [v, t] of BALANCOS) $('m-balanco').append(h('option', { value: String(v), texto: t }));
  }
  // como se escreve (no núcleo o nome não tem acento, porque ele também é digitado no terminal)
  const ESCALA_ESCRITA = { 'menor-harmonica': 'menor harmônica', pentatonica: 'pentatônica', 'pentatonica-menor': 'pentatônica menor', dorica: 'dórica', mixolidia: 'mixolídia' };
  const BALANCOS = [[50, 'reto'], [54, 'leve (54%)'], [58, 'médio (58%)'], [62, 'forte (62%)']];
  function desenharCabecalho() {
    const m = est.musica;
    $('m-titulo').value = m.titulo;
    $('m-bpm').value = String(m.bpm);
    $('m-compassos').value = String(m.compassos);
    $('m-compasso').value = String(m.compasso);
    $('m-tom').value = m.tom;
    $('m-escala').value = m.escala;
    // um balanço de arquivo fora da lista (56, por exemplo) ganha a sua opção
    const b = String(m.balanco || 50);
    if (![...$('m-balanco').options].some((o) => o.value === b)) $('m-balanco').append(h('option', { value: b, texto: `${b}%` }));
    $('m-balanco').value = b;
    desenharSubtitulo();
  }
  function lerCabecalho() {
    const m = est.musica;
    m.titulo = $('m-titulo').value;
    m.bpm = Number($('m-bpm').value) || m.bpm;
    m.compassos = Number($('m-compassos').value) || m.compassos;
    m.compasso = Number($('m-compasso').value) || m.compasso;
    m.tom = $('m-tom').value;
    m.escala = $('m-escala').value;
    m.balanco = Number($('m-balanco').value) || 50;
    est.pagina = Math.min(est.pagina, Math.max(0, Math.ceil(m.compassos / 2) - 1));
    mudou();
    desenharCabecalho();
  }
  for (const id of ['m-titulo', 'm-bpm', 'm-compassos', 'm-compasso', 'm-tom', 'm-escala', 'm-balanco']) $(id).addEventListener('change', lerCabecalho);

  // ---------------------------------------------------------------------------
  // As faixas
  // ---------------------------------------------------------------------------
  function desenharFaixas() {
    const lista = $('faixas');
    lista.replaceChildren();
    est.musica.faixas.forEach((f, i) => {
      const cor = CORES[i % CORES.length];
      const atual = i === est.faixa;
      const li = h('li', { class: 'faixa', style: { '--cor': cor, '--cor-texto': textoSobre(cor) }, 'aria-current': String(atual) });
      li.append(
        h('span', { class: 'faixa-num', 'aria-hidden': 'true', texto: String(i + 1) }),
        h('button', { class: 'faixa-escolher', type: 'button', title: 'Editar esta faixa', onclick: () => { est.faixa = i; escolherOitava(); desenharFaixas(); desenharGrade(); } },
          h('strong', { texto: f.nome }),
          h('span', { texto: `${N.INSTRUMENTOS[f.instrumento]}${f.instrumento === 'amostra' ? ` · ${N.nomeDaBase(f.amostra.base)}` : ''} · ${f.notas.length} nota${f.notas.length === 1 ? '' : 's'}` })),
        h('div', { class: 'faixa-acoes' },
          h('input', {
            type: 'range', min: '0', max: '1', step: '0.05', value: String(f.volume), title: 'Volume', 'aria-label': `Volume da faixa ${i + 1}`,
            onchange: (e) => { f.volume = Number(e.target.value); mudou({ grade: false, faixas: false }); },
          }),
          h('button', {
            class: 'botao', type: 'button', texto: 'M', title: 'Mudo', 'aria-label': `Deixar a faixa ${i + 1} muda`, 'aria-pressed': String(f.mudo),
            onclick: () => { f.mudo = !f.mudo; mudou({ grade: false }); },
          }),
          h('button', {
            class: 'botao perigo', type: 'button', texto: '✕', title: 'Tirar a faixa', 'aria-label': `Tirar a faixa ${i + 1}`,
            onclick: async () => {
              if (f.notas.length && !(await confirmar(`Tirar a faixa "${f.nome}" e as ${f.notas.length} notas dela?`))) return;
              est.musica.faixas.splice(i, 1);
              est.faixa = Math.max(0, Math.min(est.faixa, est.musica.faixas.length - 1));
              mudou();
            },
          })));
      if (atual) {
        const sel = h('select', { 'aria-label': 'Instrumento da faixa', onchange: (e) => { f.instrumento = e.target.value; if (f.instrumento !== 'amostra') delete f.amostra; escolherOitava(); mudou(); } });
        for (const [k, nome] of Object.entries(N.INSTRUMENTOS)) {
          if (k === 'amostra' && f.instrumento !== 'amostra') continue;
          sel.append(h('option', { value: k, texto: nome }));
        }
        sel.value = f.instrumento;
        li.append(h('div', { class: 'faixa-mais' },
          sel,
          h('input', { type: 'text', maxlength: '30', value: f.nome, 'aria-label': 'Nome da faixa', onchange: (e) => { f.nome = e.target.value; mudou({ grade: false }); } })));
      }
      lista.append(li);
    });
    $('btn-faixa').disabled = est.musica.faixas.length >= N.LIMITES.faixas;
  }
  $('btn-faixa').addEventListener('click', () => {
    if (est.musica.faixas.length >= N.LIMITES.faixas) return;
    const tem = new Set(est.musica.faixas.map((f) => f.instrumento));
    const instrumento = ['piano', 'baixo', 'bateria', 'pad', 'violao', 'sintetizador', 'eletrico', 'sino'].find((x) => !tem.has(x)) || 'piano';
    est.musica.faixas.push({ nome: N.INSTRUMENTOS[instrumento], instrumento, volume: 0.8, pan: 0, mudo: false, notas: [] });
    est.faixa = est.musica.faixas.length - 1;
    escolherOitava();
    mudou();
  });

  // ---------------------------------------------------------------------------
  // O quadriculado das notas
  // ---------------------------------------------------------------------------
  /** A oitava que mostra a faixa: onde estão as notas dela (ou uma boa para o instrumento). */
  function escolherOitava() {
    const f = faixaAtual();
    if (!f || f.instrumento === 'bateria') return;
    if (f.notas.length) {
      const ns = f.notas.map((n) => n.n).sort((a, b) => a - b);
      est.oitava = Math.min(8, Math.max(0, Math.floor(ns[ns.length >> 1] / 12) - 1 - (ns[ns.length >> 1] % 12 < 6 ? 1 : 0)));
    } else if (f.instrumento === 'amostra') est.oitava = Math.max(0, Math.min(8, Math.floor(Math.round(f.amostra.base) / 12) - 1));
    else est.oitava = f.instrumento === 'baixo' ? 2 : 4;
  }
  function linhasDaGrade(f) {
    if (f.instrumento === 'bateria') return N.PECAS.map((n) => ({ n, rotulo: N.BATERIA[n], classe: '' }));
    const linhas = [];
    const baixo = (est.oitava + 1) * 12;
    for (let n = Math.min(127, baixo + 23); n >= baixo; n--) {
      const pc = n % 12;
      linhas.push({ n, rotulo: N.nomeDaNota(n), classe: pc === 0 ? 'do' : ([1, 3, 6, 8, 10].includes(pc) ? 'preta' : '') });
    }
    return linhas;
  }
  function janela() {
    const pc = passosPorCompasso();
    const ini = est.pagina * 2 * pc;
    return { ini, fim: Math.min(total(), ini + 2 * pc), pc };
  }
  function desenharGrade() {
    const grade = $('grade');
    const f = faixaAtual();
    grade.replaceChildren();
    if (!f) { $('ed-nome').textContent = 'Nenhuma faixa: toque em "+ Faixa".'; return; }
    const bateria = f.instrumento === 'bateria';
    $('ed-nome').textContent = `Faixa ${est.faixa + 1}: ${f.nome}`;
    $('ed-duracao-rotulo').hidden = bateria;
    $('ed-oitava-baixo').hidden = bateria;
    $('ed-oitava-cima').hidden = bateria;
    const { ini, fim, pc } = janela();
    const paginas = Math.ceil(est.musica.compassos / 2);
    const c1 = est.pagina * 2 + 1;
    // v0.95.0: e a parte da música desses compassos (Verso, Refrão...), quando ela tem forma
    const partes = (est.musica.partes || []).filter((s) => s.ini < c1 - 1 + Math.ceil((fim - ini) / pc) && s.fim > c1 - 1);
    $('ed-pagina').textContent = `Compasso ${c1}${fim - ini > pc ? `–${c1 + 1}` : ''} de ${est.musica.compassos}${partes.length ? ` · ${partes.map((s) => N.PARTES[s.parte]).join(' → ')}` : ''}`;
    $('ed-antes').disabled = est.pagina <= 0;
    $('ed-depois').disabled = est.pagina >= paginas - 1;
    const cor = CORES[est.faixa % CORES.length];
    grade.style.setProperty('--cor', cor);
    grade.style.gridTemplateColumns = `auto repeat(${fim - ini}, var(--celula))`;
    const noTom = est.musica.tom && est.musica.escala ? new Set(N.ESCALAS[est.musica.escala].map((i) => (N.classeDaNota(est.musica.tom) + i) % 12)) : null;
    // quem ocupa cada passo de cada linha
    const ocupa = new Map();
    for (const nota of f.notas) {
      for (let p = nota.p; p < nota.p + nota.d && p < fim; p++) if (p >= ini) ocupa.set(`${nota.n}:${p}`, nota.p === p ? 'nota' : 'continua');
    }
    const frag = document.createDocumentFragment();
    for (const linha of linhasDaGrade(f)) {
      frag.append(h('div', { class: `rotulo ${linha.classe}`, 'aria-hidden': 'true', texto: linha.rotulo }));
      for (let p = ini; p < fim; p++) {
        const tipo = ocupa.get(`${linha.n}:${p}`) || '';
        const cls = ['celula'];
        if (!bateria && noTom && noTom.has(linha.n % 12)) cls.push('no-tom');
        if (p % pc === 0) cls.push('compasso'); else if (p % est.musica.divisao === 0) cls.push('tempo');
        if (tipo) cls.push(tipo);
        frag.append(h('button', {
          class: cls.join(' '), type: 'button', 'data-p': String(p), 'data-n': String(linha.n),
          'aria-pressed': String(Boolean(tipo)), 'aria-label': `${linha.rotulo}, tempo ${Math.floor((p % pc) / est.musica.divisao) + 1} do compasso ${Math.floor(p / pc) + 1}${p % est.musica.divisao ? ` (+${p % est.musica.divisao})` : ''}`,
        }));
      }
    }
    grade.append(frag);
  }
  $('grade').addEventListener('click', (e) => {
    const c = e.target.closest('.celula');
    const f = faixaAtual();
    if (!c || !f) return;
    const p = Number(c.dataset.p);
    const n = Number(c.dataset.n);
    const i = f.notas.findIndex((x) => x.n === n && p >= x.p && p < x.p + x.d);
    if (i >= 0) f.notas.splice(i, 1);
    else {
      if (est.musica.faixas.reduce((s, x) => s + x.notas.length, 0) >= N.LIMITES.notas) { status(`No máximo ${N.LIMITES.notas} notas na música.`, true); return; }
      const d = f.instrumento === 'bateria' ? 1 : Math.min(Number($('ed-duracao').value) || 4, total() - p);
      // a nota nova não passa por cima da próxima na mesma linha
      const prox = f.notas.filter((x) => x.n === n && x.p > p).reduce((a, x) => Math.min(a, x.p), Infinity);
      f.notas.push({ p, d: Math.max(1, Math.min(d, prox - p)), n, v: 0.8 });
      previaDaNota(f, n);
    }
    mudou({ faixas: true });
  });
  $('ed-antes').addEventListener('click', () => { est.pagina = Math.max(0, est.pagina - 1); desenharGrade(); });
  $('ed-depois').addEventListener('click', () => { est.pagina = Math.min(Math.ceil(est.musica.compassos / 2) - 1, est.pagina + 1); desenharGrade(); });
  // repetir: as notas desta faixa nos compassos mostrados vão para os próximos (que são trocados); a música cresce
  // se precisar (até 64 compassos)
  $('ed-repetir').addEventListener('click', () => {
    const f = faixaAtual();
    if (!f) return;
    const { ini, fim } = janela();
    const largura = fim - ini;
    const pc = passosPorCompasso();
    const precisa = Math.ceil((fim + largura) / pc);
    if (precisa > est.musica.compassos) {
      if (est.musica.compassos >= N.LIMITES.compassos[1]) { status('A música já tem 64 compassos (o máximo).', true); return; }
      est.musica.compassos = Math.min(N.LIMITES.compassos[1], precisa);
    }
    const ultimo = est.musica.compassos * pc;
    const copia = f.notas.filter((x) => x.p >= ini && x.p < fim).map((x) => ({ ...x, p: x.p + largura }));
    if (!copia.length) { status('Não há notas desta faixa nestes compassos para repetir.'); return; }
    f.notas = f.notas.filter((x) => x.p < fim || x.p >= fim + largura).concat(copia.filter((x) => x.p < ultimo).map((x) => ({ ...x, d: Math.min(x.d, ultimo - x.p) })));
    if (f.notas.reduce((a) => a + 1, 0) + est.musica.faixas.reduce((s2, x) => s2 + (x === f ? 0 : x.notas.length), 0) > N.LIMITES.notas) {
      status(`Passaria de ${N.LIMITES.notas} notas na música: não repeti.`, true);
      aplicarFoto();
      return;
    }
    est.pagina = Math.min(Math.ceil(est.musica.compassos / 2) - 1, est.pagina + 1);
    mudou();
    desenharCabecalho();
    status(`Repetido: ${copia.length} notas copiadas para os próximos compassos.`);
  });
  $('ed-oitava-baixo').addEventListener('click', () => { est.oitava = Math.max(0, est.oitava - 1); desenharGrade(); });
  $('ed-oitava-cima').addEventListener('click', () => { est.oitava = Math.min(8, est.oitava + 1); desenharGrade(); });

  // ---------------------------------------------------------------------------
  // Tocar: a música toda num buffer (feito no Worker), com o passo marcado no quadriculado
  // ---------------------------------------------------------------------------
  async function bufferDaMusica() {
    const chave = JSON.stringify(est.musica);
    if (est.cache.chave === chave && est.cache.buffer) return est.cache.buffer;
    const r = await trabalhador.pedir({ tipo: 'renderizar', musica: est.musica, taxa: taxaDeSom() });
    est.cache = { chave, buffer: paraBuffer(r) };
    return est.cache.buffer;
  }
  function marcarTocar(sim) {
    $('btn-tocar').setAttribute('aria-pressed', String(sim));
    $('btn-tocar-texto').textContent = sim ? 'Parar' : 'Tocar';
    $('icone-tocar').setAttribute('d', sim ? 'M7 6h4v12H7zM13 6h4v12h-4z' : 'M7 5v14l12-7z');
  }
  async function tocar(offset = 0) {
    const ac = audio();
    if (!temNotas()) { status('A música ainda não tem notas: toque no quadriculado ou em "Compor…".'); return; }
    status('Preparando o som…');
    let buffer;
    try { buffer = await bufferDaMusica(); } catch (e) { status(`Não deu para tocar: ${e.message}`, true); return; }
    status('');
    const dur = N.duracao(est.musica);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    if ($('m-repetir').checked) { src.loop = true; src.loopStart = 0; src.loopEnd = dur; }
    src.connect(est.analisador);
    const inicio = ac.currentTime + 0.05;
    src.start(inicio, Math.max(0, Math.min(offset, dur - 0.01)));
    est.tocando = { src, inicio: inicio - offset, dur };
    src.onended = () => { if (est.tocando && est.tocando.src === src) parar(); };
    marcarTocar(true);
    requestAnimationFrame(quadro);
  }
  function parar() {
    if (!est.tocando) return;
    const { src } = est.tocando;
    est.tocando = null;
    try { src.onended = null; src.stop(); } catch { /* já parou */ }
    marcarTocar(false);
    for (const c of document.querySelectorAll('.celula.toca')) c.classList.remove('toca');
    const cv = $('visual');
    cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
  }
  let recomecarDepois = null;
  function recomecar() {
    clearTimeout(recomecarDepois);
    recomecarDepois = setTimeout(() => {
      if (!est.tocando) return;
      const pos = posicaoAtual();
      parar();
      tocar(pos);
    }, 250);
  }
  function posicaoAtual() {
    if (!est.tocando || !est.ac) return 0;
    const t = est.ac.currentTime - est.tocando.inicio;
    return est.tocando.dur > 0 ? ((t % est.tocando.dur) + est.tocando.dur) % est.tocando.dur : 0;
  }
  let passoMarcado = -1;
  function quadro() {
    if (!est.tocando) { passoMarcado = -1; return; }
    const passo = Math.floor(posicaoAtual() / N.segundosPorPasso(est.musica));
    if (passo !== passoMarcado) {
      passoMarcado = passo;
      const { ini, fim } = janela();
      if ((passo < ini || passo >= fim) && document.activeElement?.closest?.('.grade') == null) {
        est.pagina = Math.floor(passo / (2 * passosPorCompasso()));
        desenharGrade();
      }
      for (const c of document.querySelectorAll('.celula.toca')) c.classList.remove('toca');
      for (const c of document.querySelectorAll(`.celula[data-p="${passo}"]`)) c.classList.add('toca');
    }
    desenharVisual();
    requestAnimationFrame(quadro);
  }
  function desenharVisual() {
    const cv = $('visual');
    const ctx = cv.getContext('2d');
    const dados = new Uint8Array(est.analisador.frequencyBinCount);
    est.analisador.getByteFrequencyData(dados);
    const w = cv.width;
    const hgt = cv.height;
    ctx.clearRect(0, 0, w, hgt);
    const n = 48;
    const larg = w / n;
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--acento') || '#1d5bd8';
    for (let i = 0; i < n; i++) {
      const v = dados[Math.floor((i / n) ** 1.6 * dados.length)] / 255;
      ctx.fillRect(i * larg + 1, hgt - v * hgt, larg - 2, v * hgt);
    }
  }
  $('btn-tocar').addEventListener('click', () => { if (est.tocando) parar(); else tocar(0); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || emCampo(e.target, ', button')) return;
    e.preventDefault();
    if (est.tocando) parar(); else tocar(0);
  });

  // ---------------------------------------------------------------------------
  // Nova, compor, abrir e exportar
  // ---------------------------------------------------------------------------
  $('btn-nova').addEventListener('click', async () => {
    if (temNotas() && !(await confirmar('Começar uma música nova? A aberta sai daqui (exporte o .json antes, se quiser guardar).'))) return;
    est.faixa = 0;
    usarMusica(N.novaMusica(), { avisar: 'Música nova: escolha a faixa e toque no quadriculado.' });
  });
  $('btn-compor').addEventListener('click', async () => {
    const { valor, dados } = await G.abrirDialogo($('dlg-compor'), {
      antes: () => { $('cp-tom').value = est.musica.tom || 'C'; $('cp-escala').value = est.musica.escala === 'menor' ? 'menor' : 'maior'; },
      ler: () => ({ estilo: $('cp-estilo').value, tom: $('cp-tom').value, escala: $('cp-escala').value, compassos: Number($('cp-compassos').value) || 16, forma: $('cp-forma').checked }),
    });
    if (valor !== 'sim' || !dados) return;
    if (temNotas() && !(await confirmar('Trocar a música aberta pela composta?'))) return;
    try {
      const m = N.compor({ ...dados, semente: Date.now() % 100000 });
      est.faixa = m.faixas.length - 1;
      usarMusica(m, { avisar: `Composto: ${m.titulo}. Toque em "Tocar" para ouvir e mude as notas do seu jeito.` });
    } catch (e) { status(e.message, true); }
  });
  $('m-abrir').addEventListener('change', async (e) => {
    const arq = e.target.files && e.target.files[0];
    e.target.value = '';
    if (arq) await abrirArquivoDeMusica(arq);
  });
  async function abrirArquivoDeMusica(arq) {
    try {
      const midi = /\.midi?$/i.test(arq.name) || /midi/.test(arq.type);
      if (arq.size > (midi ? 1 : 4) * 1024 * 1024) throw new Error('arquivo grande demais para uma música');
      let m;
      if (midi) m = N.deMidi(new Uint8Array(await arq.arrayBuffer()));
      else m = N.validarMusica(JSON.parse(await arq.text()));
      if (temNotas() && !(await confirmar(`Abrir "${arq.name}" no lugar da música aberta?`))) return;
      est.faixa = 0;
      usarMusica(m, { avisar: `Aberta: ${m.titulo}${m.cortado ? ' (o arquivo era maior: ficaram os primeiros compassos e notas)' : ''}.` });
      mostrarAba('criar');
    } catch (err) { status(`Não deu para abrir: ${err.message}`, true); }
  }
  const nomeDeArquivo = (t) => (String(t).normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 40) || 'musica');
  const baixar = (bytes, tipo, nome) => G.baixarArquivo(new Blob([bytes], { type: tipo }), nome);
  $('btn-exportar').addEventListener('click', async () => {
    const { valor } = await G.abrirDialogo($('dlg-exportar'));
    const nome = nomeDeArquivo(est.musica.titulo);
    try {
      if (valor === 'wav') {
        if (!temNotas()) throw new Error('a música não tem notas');
        status('Gravando o WAV…');
        const r = await trabalhador.pedir({ tipo: 'renderizar', musica: est.musica, taxa: 44100 });
        baixar(N.wav(r), 'audio/wav', `${nome}.wav`);
        status(`Pronto: ${nome}.wav (${Math.round(r.segundos)} s).`);
      } else if (valor === 'mid') {
        baixar(N.midi(est.musica), 'audio/midi', `${nome}.mid`);
        status(`Pronto: ${nome}.mid.`);
      } else if (valor === 'json') {
        baixar(new TextEncoder().encode(JSON.stringify(est.musica)), 'application/json', `${nome}.musica.json`);
        status(`Pronto: ${nome}.musica.json.`);
      }
    } catch (e) { status(`Não deu para exportar: ${e.message}`, true); }
  });

  // ---------------------------------------------------------------------------
  // As abas
  // ---------------------------------------------------------------------------
  const ABAS = ['criar', 'copiar', 'ver', 'efeitos'];
  function mostrarAba(qual) {
    for (const a of ABAS) {
      $(`aba-${a}`).setAttribute('aria-selected', String(a === qual));
      $(`painel-${a}`).hidden = a !== qual;
    }
    if (qual !== 'efeitos') $('ef-audio').pause();
  }
  for (const a of ABAS) $(`aba-${a}`).addEventListener('click', () => mostrarAba(a));

  // ---------------------------------------------------------------------------
  // v0.86.0: os efeitos sonoros (efeitos-nucleo.js): a descrição é entendida aqui, o som é feito no Web Worker (a
  // tela não trava), e a pessoa ouve e baixa o .wav. Tudo no aparelho: nada vai para o servidor nem para a IA.
  // ---------------------------------------------------------------------------
  const EF = window.EfeitosNucleo;
  const trabalhadorDeEfeitos = criarTrabalhador('/efeitos-nucleo.js', (msg) => EF.sintetizarEfeito(msg.plano));
  const efeito = { url: '', bytes: null, nome: '', ocupado: false };
  const IDEIAS = ['Chuva forte com trovão', 'Mar calmo', 'Fogueira', 'Grilos', 'Riacho com pássaros', 'Passos correndo',
    'Telefone tocando 3 vezes', 'Buzina 2 vezes', 'Coração acelerado', 'Digitando', 'Moeda', '3 bips agudos'];
  async function fazerEfeito(descricao) {
    if (efeito.ocupado) return;
    const texto = String(descricao || '').trim();
    if (!texto) { status('Escreva o som (ex.: "chuva forte com trovão").', true); $('ef-descricao').focus(); return; }
    const campo = $('ef-segundos').value.trim().replace(',', '.');
    const segundos = campo === '' ? undefined : Number(campo);
    let plano;
    try {
      plano = EF.entenderEfeito(texto, { segundos: Number.isFinite(segundos) ? segundos : undefined });
    } catch (e) { status(`Não deu: ${e.message}`, true); return; }
    efeito.ocupado = true;
    $('btn-ef-fazer').disabled = true;
    status(`Fazendo: ${EF.textoDoPlano(plano, EF.duracaoDoPlano(plano))}…`);
    try {
      const som = await trabalhadorDeEfeitos.pedir({ plano });
      mostrarEfeito(N.wav(som), plano, som.segundos);
      status(`Pronto: ${EF.textoDoPlano(plano, som.segundos)}.`);
    } catch (e) {
      status(`Não deu para fazer o som: ${e.message}`, true);
    } finally {
      efeito.ocupado = false;
      $('btn-ef-fazer').disabled = false;
    }
  }
  function mostrarEfeito(bytes, plano, segundos) {
    if (efeito.url) URL.revokeObjectURL(efeito.url);
    const som = new Blob([bytes], { type: 'audio/wav' });
    efeito.url = URL.createObjectURL(som);
    efeito.bytes = bytes;
    efeito.nome = `${nomeDeArquivo(EF.nomeDoPlano(plano))}.wav`;
    G.ligarCompartilhar($('btn-ef-compartilhar'), som, efeito.nome, (t) => status(t, true));
    const texto = EF.textoDoPlano(plano, segundos);
    $('ef-nome').textContent = texto.charAt(0).toUpperCase() + texto.slice(1);
    $('ef-avisos').textContent = plano.avisos.join(' ');
    $('ef-avisos').hidden = !plano.avisos.length;
    const audioEl = $('ef-audio');
    audioEl.src = efeito.url;
    $('ef-resultado').hidden = false;
    audioEl.play().catch(() => { /* sem permissão para tocar sozinho: o botão de tocar está ali */ });
  }
  if (EF) {
    for (const ideia of IDEIAS) {
      const b = h('button', { class: 'chip', type: 'button' }, ideia);
      b.addEventListener('click', () => { $('ef-descricao').value = ideia; fazerEfeito(ideia); });
      $('ef-ideias').append(b);
    }
    $('ef-lista').textContent = `Sei fazer: ${EF.nomesDosEfeitos()}.`;
    $('ef-form').addEventListener('submit', (e) => { e.preventDefault(); fazerEfeito($('ef-descricao').value); });
    $('btn-ef-baixar').addEventListener('click', () => {
      if (!efeito.bytes) return;
      baixar(efeito.bytes, 'audio/wav', efeito.nome);
      status(`Pronto: ${efeito.nome}.`);
    });
  } else $('aba-efeitos').hidden = true;

  // ---------------------------------------------------------------------------
  // Desenhos: a onda e o espectrograma
  // ---------------------------------------------------------------------------
  function desenharOnda(cv, x) {
    const ctx = cv.getContext('2d');
    const w = cv.width;
    const hgt = cv.height;
    ctx.clearRect(0, 0, w, hgt);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--acento') || '#1d5bd8';
    const por = Math.max(1, Math.floor(x.length / w));
    for (let i = 0; i < w; i++) {
      let mn = 0;
      let mx = 0;
      for (let k = i * por; k < Math.min(x.length, (i + 1) * por); k++) { if (x[k] < mn) mn = x[k]; if (x[k] > mx) mx = x[k]; }
      ctx.fillRect(i, hgt / 2 - mx * (hgt / 2), 1, Math.max(1, (mx - mn) * (hgt / 2)));
    }
  }
  function desenharEspectro(cv, { colunas, faixas, valores }) {
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(colunas, faixas);
    for (let c = 0; c < colunas; c++) {
      for (let b = 0; b < faixas; b++) {
        const v = valores[c * faixas + b];
        const o = ((faixas - 1 - b) * colunas + c) * 4;
        // do escuro (silêncio) ao roxo, ao laranja e ao amarelo (forte)
        const e = v * v;
        img.data[o] = Math.round(255 * Math.min(1, e * 1.5 + v * 0.25));
        img.data[o + 1] = Math.round(255 * Math.max(0, e - 0.35) * 1.4);
        img.data[o + 2] = Math.round(255 * Math.min(1, 0.12 + v * 0.75) * (1 - e * 0.85));
        img.data[o + 3] = 255;
      }
    }
    const tmp = document.createElement('canvas');
    tmp.width = colunas;
    tmp.height = faixas;
    tmp.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(tmp, 0, 0, cv.width, cv.height);
  }

  /** Um arquivo de áudio -> o som decodificado pelo navegador (AudioBuffer) e a versão mono de 22 050 Hz. */
  async function decodificar(arq) {
    if (arq.size > MAX_ARQUIVO_AUDIO) throw new Error('áudio grande demais (até 60 MB)');
    const ac = audio();
    const buffer = await ac.decodeAudioData(await arq.arrayBuffer());
    const canais = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    const { amostras, taxa } = N.paraMono(canais, buffer.sampleRate, 22050);
    return { buffer, amostras, taxa };
  }

  // ---------------------------------------------------------------------------
  // Copiar instrumento: gravar (ou abrir) uma nota e achar a nota dela
  // ---------------------------------------------------------------------------
  async function prepararAmostra(amostras, taxa) {
    status('Achando a nota…');
    const a = await trabalhador.pedir({ tipo: 'amostra', amostras: amostras.slice(0), taxa });
    est.amostraNova = a;
    $('c-resultado').hidden = false;
    $('c-nota').textContent = a.semAltura ? 'sem nota definida (um som de percussão): ele toca como gravado no Dó 4' : N.nomeDaBase(a.base);
    // a onda do som guardado
    const b = N.deBase64(a.dados);
    const som = new Float32Array(b.length >> 1);
    for (let i = 0; i < som.length; i++) { let v = b[2 * i] | (b[2 * i + 1] << 8); if (v >= 32768) v -= 65536; som[i] = v / 32768; }
    desenharOnda($('c-onda'), som);
    // um teclado de duas oitavas em volta da nota
    const teclado = $('c-teclado');
    teclado.replaceChildren();
    const meio = Math.round(a.base);
    for (let n = meio - 12; n <= meio + 12; n++) {
      if (n < 0 || n > 127) continue;
      const preta = [1, 3, 6, 8, 10].includes(n % 12);
      teclado.append(h('button', {
        class: `tecla${preta ? ' preta' : ''}`, type: 'button', texto: N.nomeDaNota(n, { curto: true }), 'aria-label': `Tocar ${N.nomeDaNota(n)}`,
        onclick: () => previaDaNota({ instrumento: 'amostra', amostra: a }, n),
      }));
    }
    status(`Pronto: ${$('c-nota').textContent}. Teste no teclado e toque em "Usar na música".`);
  }
  /**
   * Grava pelo microfone até `segundos` (tocar no botão de novo para antes) e devolve o som decodificado, ou null.
   * O microfone é solto no fim. Sem gravação pela página, explica como fazer com o gravador do celular.
   */
  async function gravar(botao, segundos, rotulo) {
    if (est.gravacao) { est.gravacao.parar(); return null; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof window.MediaRecorder !== 'function') {
      status('Este navegador não grava pela página: grave com o app de gravador do celular e abra o arquivo aqui.', true);
      return null;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      status(`Sem o microfone (${e.name === 'NotAllowedError' ? 'a permissão foi negada: libere no cadeado da barra de endereço' : e.message}).`, true);
      return null;
    }
    const partes = [];
    const rec = new window.MediaRecorder(stream);
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) partes.push(ev.data); };
    const fim = new Promise((resolve) => { rec.onstop = resolve; });
    let acabou = false;
    const parar = () => { if (!acabou) { acabou = true; try { rec.stop(); } catch { /* já parou */ } } };
    est.gravacao = { parar };
    rec.start();
    for (let s = segundos; s > 0 && !acabou; s--) {
      botao.textContent = `Gravando… ${s} (toque para parar)`;
      await Promise.race([new Promise((r) => setTimeout(r, 1000)), fim]);
    }
    parar();
    await fim;
    stream.getTracks().forEach((t) => t.stop());
    est.gravacao = null;
    botao.textContent = rotulo;
    const blob = new Blob(partes, { type: rec.mimeType || 'audio/webm' });
    return decodificar(new File([blob], 'gravacao', { type: blob.type }));
  }
  $('btn-gravar').addEventListener('click', async () => {
    try {
      const som = await gravar($('btn-gravar'), 3, 'Gravar 3 segundos');
      if (som) await prepararAmostra(som.amostras, som.taxa);
    } catch (e) { status(`Não deu: ${e.message}`, true); }
  });
  $('c-arquivo').addEventListener('change', async (e) => {
    const arq = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!arq) return;
    try {
      status('Lendo o áudio…');
      const { amostras, taxa } = await decodificar(arq);
      await prepararAmostra(amostras, taxa);
    } catch (err) { status(`Não deu para ler o áudio: ${err.message}`, true); }
  });
  $('btn-usar-amostra').addEventListener('click', () => {
    if (!est.amostraNova) return;
    if (est.musica.faixas.length >= N.LIMITES.faixas) { status(`No máximo ${N.LIMITES.faixas} faixas: tire uma antes.`, true); return; }
    est.musica.faixas.push({ nome: $('c-nome').value || 'Meu instrumento', instrumento: 'amostra', amostra: est.amostraNova, volume: 0.8, pan: 0, mudo: false, notas: [] });
    est.faixa = est.musica.faixas.length - 1;
    escolherOitava();
    mudou();
    mostrarAba('criar');
    status('O instrumento entrou na música: toque no quadriculado para pôr as notas.');
  });

  // ---------------------------------------------------------------------------
  // Ver música: medir um áudio (ou abrir um MIDI no editor)
  // ---------------------------------------------------------------------------
  function pararVer() {
    if (!est.verTocando) return;
    try { est.verTocando.onended = null; est.verTocando.stop(); } catch { /* já parou */ }
    est.verTocando = null;
    $('btn-v-tocar').textContent = 'Ouvir';
  }
  /** Mostra e mede um som (de um arquivo ou cantado agora): a onda, o espectrograma e os números. */
  async function verAudio({ buffer, amostras, taxa }, nome) {
    est.ver = { buffer, nome };
    $('v-resultado').hidden = false;
    $('v-nome').textContent = N.linha(nome, 80);
    $('btn-v-tocar').disabled = false;
    desenharOnda($('v-onda'), amostras);
    status('Medindo (andamento, tom e melodia)…');
    const [esp, an] = await Promise.all([
      trabalhador.pedir({ tipo: 'espectro', amostras: amostras.slice(0), taxa, colunas: 800 }),
      trabalhador.pedir({ tipo: 'analisar', amostras: amostras.slice(0), taxa }),
    ]);
    desenharEspectro($('v-espectro'), esp);
    mostrarAnalise(an);
    status(an.melodia.length >= 3 ? '' : 'Não achei uma melodia clara (uma voz ou um instrumento sozinho, perto do microfone, sai melhor).');
  }
  $('v-arquivo').addEventListener('change', async (e) => {
    const arq = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!arq) return;
    if (/\.midi?$/i.test(arq.name)) { await abrirArquivoDeMusica(arq); return; }
    pararVer();
    try {
      status('Lendo o áudio…');
      await verAudio(await decodificar(arq), arq.name);
    } catch (err) { status(`Não deu para ler o áudio: ${err.message}`, true); }
  });
  // cantar (ou assobiar, ou tocar) uma melodia: ela é medida como um arquivo, e "Levar a melodia" põe no editor
  $('btn-cantar').addEventListener('click', async () => {
    pararVer();
    parar();
    try {
      const som = await gravar($('btn-cantar'), 15, 'Cantar uma melodia (até 15 s)');
      if (som) await verAudio(som, 'Melodia cantada');
    } catch (e) { status(`Não deu: ${e.message}`, true); }
  });
  function mostrarAnalise(an) {
    const nomeTom = (t) => (t && t.tom ? `${N.nomeDoTom(t.tom, t.escala)} ${t.escala}` : '—');
    const dur = Math.round(an.segundos);
    const itens = [
      ['Duração', `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}`],
      ['Volume médio', Number.isFinite(an.volumeDb) ? `${an.volumeDb} dB` : '—'],
      ['Pico', Number.isFinite(an.picoDb) ? `${an.picoDb} dB` : '—'],
      ['Andamento', an.andamento.bpm ? `≈ ${Math.round(an.andamento.bpm)} bpm${an.andamento.alternativa ? ` (ou ${Math.round(an.andamento.alternativa)})` : ''}` : '—'],
      ['Tom', an.tom.tom ? `≈ ${nomeTom(an.tom)}${an.tom.outro ? ` (ou ${nomeTom(an.tom.outro)})` : ''}` : '—'],
    ];
    const dl = $('v-numeros');
    dl.replaceChildren(...itens.map(([k, v]) => h('div', {}, h('dt', { texto: k }), h('dd', { texto: v }))));
    est.ver.analise = an;
    const notas = an.melodia || [];
    $('v-melodia').hidden = notas.length < 3;
    if (notas.length >= 3) {
      const ns = notas.map((n) => n.n);
      $('v-melodia-texto').textContent = `A melodia: ${notas.length} notas, de ${N.nomeDaNota(Math.min(...ns))} a ${N.nomeDaNota(Math.max(...ns))}. Começa com ${notas.slice(0, 8).map((n) => N.nomeDaNota(n.n, { curto: true })).join(' ')}${notas.length > 8 ? '…' : ''}`;
    }
  }
  $('btn-v-tocar').addEventListener('click', () => {
    if (est.verTocando) { pararVer(); return; }
    if (!est.ver) return;
    parar();
    const ac = audio();
    const src = ac.createBufferSource();
    src.buffer = est.ver.buffer;
    src.connect(est.analisador);
    src.onended = () => pararVer();
    src.start();
    est.verTocando = src;
    $('btn-v-tocar').textContent = 'Parar';
  });
  $('btn-v-melodia').addEventListener('click', () => {
    const an = est.ver && est.ver.analise;
    if (!an || !an.melodia.length) return;
    if (est.musica.faixas.length >= N.LIMITES.faixas) { status(`No máximo ${N.LIMITES.faixas} faixas: tire uma antes.`, true); return; }
    const bpm = Math.round(an.andamento.bpm || est.musica.bpm);
    const notas = N.melodiaNaGrade(an.melodia, bpm, est.musica.divisao);
    const fim = notas.reduce((a, n) => Math.max(a, n.p + n.d), 0);
    est.musica.bpm = Math.min(220, Math.max(40, bpm));
    est.musica.compassos = Math.min(64, Math.max(est.musica.compassos, Math.ceil(fim / passosPorCompasso())));
    if (an.tom.tom && !est.musica.tom) { est.musica.tom = an.tom.tom; est.musica.escala = an.tom.escala; }
    est.musica.faixas.push({ nome: 'Melodia tirada', instrumento: 'piano', volume: 0.8, pan: 0, mudo: false, notas });
    est.faixa = est.musica.faixas.length - 1;
    escolherOitava();
    est.pagina = 0;
    mudou();
    desenharCabecalho();
    mostrarAba('criar');
    status(`A melodia entrou como a faixa ${est.faixa + 1} (${notas.length} notas, a ${bpm} bpm). Confira as notas: a medida pode errar uma ou outra.`);
  });

  // ---------------------------------------------------------------------------
  // A IA (o chat do site, com a música aberta junto; o servidor confere a música de novo)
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
    for (const c of document.querySelectorAll('#ia-chips .chip')) c.disabled = ocupada;
  }
  function abrirIA(abrir = true) {
    $('ia').hidden = !abrir;
    $('app').classList.toggle('com-ia', abrir);
    $('btn-ia').setAttribute('aria-expanded', String(abrir));
    if (abrir) $('ia-texto').focus();
  }
  function cartaoPergunta(ev) {
    const li = h('li', { class: 'ia-pergunta' });
    const responder = async (resposta) => {
      li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await chamar('/api/confirmar', { id: ev.id, resposta }); li.append(h('p', { texto: resposta === 's' ? 'Permitido.' : 'Não permitido.' })); } catch (e) { li.append(h('p', { texto: e.message })); }
    };
    li.append(h('strong', { texto: 'A IA pede a sua permissão' }), h('pre', { texto: G.lerPergunta(ev.texto).texto }),
      h('div', { class: 'botoes' }, botao('Permitir', () => responder('s'), 'botao pequeno primario'), botao('Não permitir', () => responder('n'))));
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
  }
  function cartaoProposta(musica) {
    let m;
    try { m = N.validarMusica(musica); } catch { return; }
    const s = Math.round(N.duracao(m));
    let ouvindo = null;
    const li = h('li', { class: 'ia-proposta' },
      h('strong', { texto: 'A IA compôs uma música' }),
      h('p', { texto: `${m.titulo} — ${m.faixas.length} faixa${m.faixas.length === 1 ? '' : 's'} (${m.faixas.map((f) => N.INSTRUMENTOS[f.instrumento]).join(', ')}), ${m.bpm} bpm, ${s} s` }));
    const bOuvir = botao('Ouvir', async () => {
      if (ouvindo) { try { ouvindo.stop(); } catch { /* já parou */ } ouvindo = null; bOuvir.textContent = 'Ouvir'; return; }
      parar();
      bOuvir.disabled = true;
      try {
        const r = await trabalhador.pedir({ tipo: 'renderizar', musica: m, taxa: taxaDeSom() });
        const src = audio().createBufferSource();
        src.buffer = paraBuffer(r);
        src.connect(est.analisador);
        src.onended = () => { ouvindo = null; bOuvir.textContent = 'Ouvir'; };
        src.start();
        ouvindo = src;
        bOuvir.textContent = 'Parar';
      } catch (e) { status(e.message, true); } finally { bOuvir.disabled = false; }
    });
    li.append(h('div', { class: 'botoes' }, bOuvir, botao('Usar esta música', async () => {
      if (temNotas() && !(await confirmar('Trocar a música aberta pela que a IA compôs? (exporte a aberta antes, se quiser guardar)'))) return;
      if (ouvindo) { try { ouvindo.stop(); } catch { /* já parou */ } }
      est.faixa = 0;
      usarMusica(m, { avisar: `Usando: ${m.titulo}.` });
      mostrarAba('criar');
      if (window.matchMedia('(max-width: 899px)').matches) abrirIA(false);
    }, 'botao pequeno primario')));
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
  }
  /** A música aberta para a IA: o som das gravações (instrumento copiado) não vai, só a nota delas. */
  function musicaParaIA() {
    return {
      ...est.musica,
      faixas: est.musica.faixas.map((f) => (f.instrumento === 'amostra' ? { ...f, amostra: { taxa: f.amostra.taxa, base: f.amostra.base, dados: 'AAA=' } } : f)),
    };
  }
  async function pedirIA(pedido) {
    pedido = String(pedido || '').trim();
    if (!pedido || est.iaOcupada) return;
    if (!api) { msg('erro', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code musica).'); caixaIA.devolver(pedido); return; }
    marcarIA(true);
    msg('voce', pedido);
    const st = msg('status', 'A IA está pensando…');
    let resposta = '';
    let recebida = false; // o servidor aceitou a pergunta (antes disso, um erro devolve o texto para a caixa)
    const aoVivo = G.respostaAoVivo(() => msg('ia', ''), iaLista);
    const mostrar = (final) => aoVivo(resposta, final);
    try {
      const res = await api('/api/conversa', { texto: pedido, musica: { musica: musicaParaIA() } });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro || `HTTP ${res.status}`); }
      recebida = true;
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { resposta += ev.texto || ''; mostrar(false); } else if (ev.tipo === 'ferramenta') st.textContent = ev.nome === 'musica' ? 'Compondo…' : `Usando: ${ev.nome}`;
        else if (ev.tipo === 'pergunta') cartaoPergunta(ev);
        else if (ev.tipo === 'musica' && ev.musica) cartaoProposta(ev.musica);
        else if (ev.tipo === 'resposta') { if (ev.texto) resposta = ev.texto; if (ev.interrompido) resposta = `${resposta}\n\n(parado)`; } else if (ev.tipo === 'erro') {
          msg('erro', ev.chave ? G.FALTA_CHAVE : (ev.texto || 'Erro.'));
        }
      }
      mostrar(true);
      st.remove();
    } catch (e) { st.remove(); msg('erro', `Não deu: ${e.message}`); if (!recebida) caixaIA.devolver(pedido); } finally { marcarIA(false); }
  }
  $('ia-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (est.iaOcupada) { chamar('/api/parar').catch(() => {}); return; }
    const t = $('ia-texto').value;
    $('ia-texto').value = '';
    pedirIA(t);
  });
  const caixaIA = G.caixaDaIA($('ia-texto'), $('ia-form')); // v0.107.0: cresce com o texto e não perde a pergunta que não foi
  $('ia-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c && !est.iaOcupada) pedirIA(c.dataset.pedido); });
  $('btn-ia').addEventListener('click', () => abrirIA($('ia').hidden));
  $('btn-fechar-ia').addEventListener('click', () => abrirIA(false));

  // o voltar leva a chave junto (como as outras páginas)
  $('btn-voltar').addEventListener('click', (ev) => {
    if (!token) return;
    ev.preventDefault();
    location.href = G.enderecoCom('/chat', token);
  });

  // ---------------------------------------------------------------------------
  // Começo
  // ---------------------------------------------------------------------------
  function desenharTudo() {
    desenharCabecalho();
    desenharFaixas();
    desenharGrade();
  }
  preencherSelects();
  est.musica = carregar();
  est.foto = JSON.stringify(est.musica);
  escolherOitava();
  desenharTudo();
  marcarDesfazer();
  if (!api) status('Sem a chave desta execução: a IA não responde aqui. Abra pelo endereço do terminal (gemini-code musica). O resto funciona.');
  // para os testes do navegador
  window.__musica = { est, N, tocar, parar, usarMusica, mostrarAba, prepararAmostra, mostrarAnalise, verAudio, desfazer, refazer };
})();
