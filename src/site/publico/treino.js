/* treino.js (v0.66.0) — a página do modo treino do gemini-code:
 *  - montar: com o treinador (/api/treino/montar: src/futebol.js) ou do seu jeito (blocos com tempo, ou séries de
 *    trabalho e descanso — serve para futebol, corrida, academia);
 *  - o plano: os blocos, os lembretes de segurança (sempre), o apito, a voz e o lembrete da água;
 *  - ao vivo: o cronômetro roda AQUI, pelo relógio do aparelho (nada de contar tiques: segundo plano e recarregar não
 *    perdem o tempo), com apito (Web Audio), bipes nos 3 segundos finais, a voz do aparelho, vibração e a tela acesa
 *    (Wake Lock); pausar, voltar, pular, +1 min e encerrar;
 *  - o fim: a PSE (quanto cansou, de 0 a 10) e os minutos vão para o registro (/api/treino/registrar);
 *  - a carga: o gráfico dos 28 dias, os números (src/futebol.js calcularCarga) e os treinos anotados;
 *  - a IA: o chat do site com o treino aberto junto; o treino que ela montar aparece com "Usar este treino".
 * Tudo é montado elemento por elemento (textContent, createElementNS); o que vem da IA passa pelo Markdown seguro do
 * comum.js, e todo treino (do servidor, da IA, do localStorage) passa por TreinoNucleo.validarSessao. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const N = window.TreinoNucleo;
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
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) el.append(f);
    return el;
  };
  const svg = (tag, attrs = {}, texto) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    if (texto !== undefined) el.textContent = texto;
    return el;
  };
  const botao = (texto, onclick, classe = 'botao pequeno') => h('button', { class: classe, type: 'button', texto, onclick });
  const dois = (n) => String(n).padStart(2, '0');
  const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`; };
  const dataBr = (iso) => String(iso).split('-').reverse().join('/');
  const virgula = (n) => String(n).replace('.', ',');

  const CHAVE = 'gc-treino'; // o treino aberto e o andamento (recarregar a página não perde o treino)
  const CHAVE_PREF = 'gc-treino-pref'; // o apito, a voz e o time
  const VISTAS = ['montar', 'plano', 'aovivo', 'academia', 'fim', 'carga'];
  const SUBTITULOS = {
    montar: 'Monte o treino e comece', plano: 'Confira e comece', aovivo: 'Ao vivo', academia: 'Série por série', fim: 'Quanto cansou?', carga: 'A carga e o progresso',
  };

  const est = {
    opcoes: null,
    sessao: null,
    vista: 'montar',
    aoVivo: null,
    ac: null, // v0.66.0: a academia ao vivo (o passo, o descanso, as séries anotadas, as cargas)
    sugestoes: {}, // a carga de hoje de cada exercício (pelo registro)
    acPref: {}, // a última escolha da academia (objetivo, nível, divisão, dia)
    editandoAc: null,
    som: true,
    voz: true,
    grupo: '',
    pse: null,
    fimManual: false,
    carga: null,
    iaOcupada: false,
    editando: null, // o treino que está sendo editado à mão (para manter a categoria, os lembretes...)
    desvio: 0, // só nos testes (__treino.avancar): o relógio adiantado
    apitos: 0,
    bipes: 0,
    falas: [],
    telaAcesa: false,
  };

  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  function anunciar(texto) { $('anuncio').textContent = texto; }
  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code treino)');
    const res = await api(caminho, corpo);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.erro || `HTTP ${res.status}`);
    return d;
  }

  // ---------------------------------------------------------------------------
  // Guardar no aparelho (o treino aberto, o andamento e as preferências)
  // ---------------------------------------------------------------------------
  function salvar() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify({ sessao: est.sessao, aoVivo: est.aoVivo, ac: est.ac }));
      localStorage.setItem(CHAVE_PREF, JSON.stringify({ som: est.som, voz: est.voz, grupo: est.grupo, ac: est.acPref }));
    } catch { /* sem espaço ou sem permissão: segue sem guardar */ }
  }
  /** O andamento guardado, conferido número por número (o localStorage é texto de fora). */
  function aoVivoValido(a, sessao) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
    const acumulado = num(a.acumulado, 24 * 3600);
    if (acumulado === null) return null;
    const rodandoDesde = a.rodandoDesde === null ? null : num(a.rodandoDesde, 1e14);
    if (rodandoDesde === null && a.rodandoDesde !== null) return null;
    const segmentos = N.linhaDoTempo(sessao).segmentos.length;
    const extras = {};
    if (a.extras && typeof a.extras === 'object' && !Array.isArray(a.extras)) {
      for (const [k, v] of Object.entries(a.extras)) {
        const i = Number(k);
        const s = num(v, N.LIMITES.extra);
        if (Number.isInteger(i) && i >= 0 && i < segmentos && s !== null) extras[i] = Math.round(s);
      }
    }
    return {
      acumulado, rodandoDesde, extras,
      ultimaAgua: num(a.ultimaAgua, 24 * 3600) || 0,
      ultimoIndice: Number.isInteger(a.ultimoIndice) && a.ultimoIndice >= 0 && a.ultimoIndice < segmentos ? a.ultimoIndice : null,
      ultimoBipe: null,
      comecouEm: typeof a.comecouEm === 'string' ? a.comecouEm.slice(0, 40) : '',
      fimEm: typeof a.fimEm === 'string' ? a.fimEm.slice(0, 40) : null,
      minutosReais: num(a.minutosReais, 300),
    };
  }
  function carregarGuardado() {
    try {
      const p = JSON.parse(localStorage.getItem(CHAVE_PREF) || '{}') || {};
      if (typeof p.som === 'boolean') est.som = p.som;
      if (typeof p.voz === 'boolean') est.voz = p.voz;
      if (typeof p.grupo === 'string') est.grupo = N.linha(p.grupo, N.LIMITES.rotulo);
      if (p.ac && typeof p.ac === 'object') {
        for (const k of ['objetivo', 'nivel', 'divisao', 'dia']) if (typeof p.ac[k] === 'string' && /^[a-zA-Z-]{1,20}$/.test(p.ac[k])) est.acPref[k] = p.ac[k];
      }
    } catch { /* preferências estragadas: os padrões */ }
    try {
      const g = JSON.parse(localStorage.getItem(CHAVE) || 'null');
      if (g && g.sessao) {
        est.sessao = N.validarSessao(g.sessao);
        const academia = est.sessao.tipo === 'academia';
        est.aoVivo = academia ? null : aoVivoValido(g.aoVivo, est.sessao);
        est.ac = academia ? acValido(g.ac, est.sessao) : null;
      }
    } catch { est.sessao = null; est.aoVivo = null; est.ac = null; }
  }

  function mostrarVista(v) {
    if (!VISTAS.includes(v)) return;
    est.vista = v;
    $('app').dataset.vista = v;
    for (const id of VISTAS) $(`vista-${id}`).hidden = id !== v;
    $('subtitulo').textContent = SUBTITULOS[v];
    garantirRelogio();
    if (v === 'aovivo') tique();
    if (v === 'academia') tiqueAcademia();
    salvar();
    window.scrollTo(0, 0);
  }
  function vistaDeVolta() {
    if (est.ac && !est.ac.fimEm) return 'academia';
    if (est.ac && est.ac.fimEm) return 'fim';
    if (est.aoVivo && !est.aoVivo.fimEm) return 'aovivo';
    if (est.aoVivo && est.aoVivo.fimEm) return 'fim';
    return est.sessao ? 'plano' : 'montar';
  }

  // ---------------------------------------------------------------------------
  // Montar: com o treinador
  // ---------------------------------------------------------------------------
  async function carregarOpcoes() {
    try {
      const d = await chamar('/api/treino/opcoes');
      est.opcoes = d;
      $('tema').replaceChildren(...d.temas.map((t) => h('option', { value: t.id, texto: t.nome })));
      $('categoria').replaceChildren(...d.categorias.map((c) => h('option', { value: c.id, texto: `${c.id} (${c.duracao} min)` })));
      $('categoria').value = 'adulto';
      ajustarDuracao();
      const ac = d.academia;
      if (ac) {
        $('ac-objetivo').replaceChildren(...ac.objetivos.map((o) => h('option', { value: o.id, texto: o.nome })));
        $('ac-nivel').replaceChildren(...ac.niveis.map((o) => h('option', { value: o.id, texto: o.nome })));
        $('ac-divisao').replaceChildren(...ac.divisoes.map((o) => h('option', { value: o.id, texto: o.nome })));
        const p = est.acPref;
        if (p.objetivo && ac.objetivos.some((o) => o.id === p.objetivo)) $('ac-objetivo').value = p.objetivo;
        if (p.nivel && ac.niveis.some((o) => o.id === p.nivel)) $('ac-nivel').value = p.nivel;
        $('ac-divisao').value = p.divisao && ac.divisoes.some((o) => o.id === p.divisao) ? p.divisao : ($('ac-nivel').value === 'iniciante' ? 'corpo-todo' : 'abc');
        ajustarDias();
        if (p.dia && [...$('ac-dia').options].some((o) => o.value === p.dia)) $('ac-dia').value = p.dia;
      }
    } catch (e) { status(e.message, true); }
  }
  function ajustarDias() {
    const d = est.opcoes && est.opcoes.academia && est.opcoes.academia.divisoes.find((x) => x.id === $('ac-divisao').value);
    if (!d) return;
    const atual = $('ac-dia').value;
    $('ac-dia').replaceChildren(...d.dias.map((x) => h('option', { value: x, texto: `Treino ${x}` })));
    if (d.dias.includes(atual)) $('ac-dia').value = atual;
    $('ac-frequencia').textContent = d.frequencia;
  }
  $('ac-divisao').addEventListener('change', ajustarDias);
  $('ac-nivel').addEventListener('change', () => { $('ac-divisao').value = $('ac-nivel').value === 'iniciante' ? 'corpo-todo' : 'abc'; ajustarDias(); });
  $('painel-academia').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('btn-ac-montar');
    b.disabled = true;
    status('Montando o treino…');
    const escolha = { objetivo: $('ac-objetivo').value, nivel: $('ac-nivel').value, divisao: $('ac-divisao').value, dia: $('ac-dia').value };
    try {
      const d = await chamar('/api/treino/academia', { ...escolha, minutos: Number($('ac-minutos').value) });
      est.acPref = escolha;
      if (usarSessao(d.sessao)) status('');
    } catch (err) { status(err.message, true); } finally { b.disabled = false; }
  });
  function ajustarDuracao() {
    const c = est.opcoes && est.opcoes.categorias.find((x) => x.id === $('categoria').value);
    if (!c) return;
    $('duracao').value = String(c.duracao);
    if (c.idade <= 9) { $('jogadores').value = '12'; $('goleiros').value = '0'; }
  }
  $('categoria').addEventListener('change', ajustarDuracao);
  $('painel-treinador').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('btn-montar');
    b.disabled = true;
    status('O treinador está montando…');
    try {
      const d = await chamar('/api/treino/montar', {
        tema: $('tema').value, categoria: $('categoria').value,
        jogadores: Number($('jogadores').value), goleiros: Number($('goleiros').value), duracao: Number($('duracao').value),
      });
      if (usarSessao(d.sessao)) status('');
    } catch (err) { status(err.message, true); } finally { b.disabled = false; }
  });

  function usarSessao(s) {
    let v;
    try { v = N.validarSessao(s); } catch (e) { status(`Esse treino veio inválido: ${e.message}`, true); return false; }
    est.sessao = v;
    est.aoVivo = null;
    est.ac = null;
    est.sugestoes = {};
    est.editando = null;
    est.editandoAc = null;
    manterTelaAcesa(false);
    desenharPlano();
    mostrarVista('plano');
    buscarSugestoes();
    return true;
  }
  /** A carga de hoje de cada exercício da academia, pelo que foi anotado (sem registro: sem sugestão). */
  async function buscarSugestoes() {
    if (!est.sessao || est.sessao.tipo !== 'academia' || !api) return;
    const sessao = est.sessao;
    try {
      const d = await chamar('/api/treino/sugestoes', { sessao });
      if (est.sessao !== sessao) return; // trocou de treino no meio
      est.sugestoes = d.exercicios || {};
      if (est.vista === 'plano') desenharPlano();
    } catch { /* sem registro: sem sugestão */ }
  }

  // ---------------------------------------------------------------------------
  // Montar: do meu jeito (o editor de blocos)
  // ---------------------------------------------------------------------------
  const livre = { blocos: [] };
  const blocoVazio = () => ({ nome: '', fase: 'principal', minutos: 10, series: false, vezes: 4, trabalho: 40, descanso: 20, texto: '' });
  /** As abas: 'academia', 'treinador' (futebol) ou 'livre' (por tempo). */
  function trocarAba(qual) {
    for (const [aba, painel] of [['aba-academia', 'painel-academia'], ['aba-treinador', 'painel-treinador'], ['aba-livre', 'painel-livre']]) {
      const sim = aba === `aba-${qual}`;
      $(aba).setAttribute('aria-selected', String(sim));
      $(painel).hidden = !sim;
    }
    $('painel-ac-editor').hidden = true;
    if (qual === 'livre' && !livre.blocos.length) { livre.blocos.push({ ...blocoVazio(), nome: 'Aquecimento', fase: 'aquecimento', minutos: 10 }, blocoVazio()); desenharLivre(); }
  }
  $('aba-academia').addEventListener('click', () => trocarAba('academia'));
  $('aba-treinador').addEventListener('click', () => trocarAba('treinador'));
  $('aba-livre').addEventListener('click', () => trocarAba('livre'));

  function campoNumero(rotulo, valor, { min, max, step = 1 }, aoMudar) {
    return h('label', {}, rotulo, h('input', { type: 'number', min: String(min), max: String(max), step: String(step), value: String(valor), inputmode: 'decimal', oninput: (e) => aoMudar(e.target.value) }));
  }
  function linhaLivre(b, i) {
    const li = h('li', { class: 'livre-bloco', 'data-fase': b.fase });
    const fases = Object.entries(N.FASES).map(([id, nome]) => { const o = h('option', { value: id, texto: nome }); if (id === b.fase) o.selected = true; return o; });
    const mover = (d) => { const j = i + d; if (j < 0 || j >= livre.blocos.length) return; [livre.blocos[i], livre.blocos[j]] = [livre.blocos[j], livre.blocos[i]]; desenharLivre(); };
    li.append(h('div', { class: 'livre-linha' },
      h('label', {}, `Bloco ${i + 1}`, h('input', { type: 'text', maxlength: String(N.LIMITES.nome), value: b.nome, placeholder: 'Ex.: Rondo 4x1, Tiros de 30 m, Prancha', oninput: (e) => { b.nome = e.target.value; } })),
      h('div', { class: 'livre-acoes' },
        h('button', { class: 'botao', type: 'button', title: 'Subir', 'aria-label': `Subir o bloco ${i + 1}`, texto: '↑', onclick: () => mover(-1) }),
        h('button', { class: 'botao', type: 'button', title: 'Descer', 'aria-label': `Descer o bloco ${i + 1}`, texto: '↓', onclick: () => mover(1) }),
        h('button', { class: 'botao perigo', type: 'button', title: 'Tirar', 'aria-label': `Tirar o bloco ${i + 1}`, texto: '✕', onclick: () => { livre.blocos.splice(i, 1); desenharLivre(); } }))));
    const tempo = h('div', { class: 'livre-tempo' },
      h('label', {}, 'Fase', h('select', { onchange: (e) => { b.fase = e.target.value; li.dataset.fase = b.fase; } }, ...fases)));
    if (b.series) {
      tempo.append(
        campoNumero('Vezes', b.vezes, { min: 2, max: N.LIMITES.vezes[1] }, (v) => { b.vezes = v; }),
        campoNumero('Cada uma (s)', b.trabalho, { min: N.LIMITES.trabalho[0], max: N.LIMITES.trabalho[1] }, (v) => { b.trabalho = v; }),
        campoNumero('Descanso (s)', b.descanso, { min: 0, max: N.LIMITES.descanso[1] }, (v) => { b.descanso = v; }));
    } else tempo.append(campoNumero('Minutos', b.minutos, { min: 0.5, max: N.LIMITES.minutos[1], step: 0.5 }, (v) => { b.minutos = v; }));
    const serie = h('input', { type: 'checkbox', onchange: (e) => { b.series = e.target.checked; desenharLivre(); } });
    serie.checked = b.series;
    li.append(tempo, h('label', { class: 'livre-series' }, serie, 'Em séries (trabalho e descanso, com apito em cada uma)'),
      h('textarea', { maxlength: String(N.LIMITES.texto), placeholder: 'Como fazer (opcional): organização, regras, o que corrigir', oninput: (e) => { b.texto = e.target.value; } }, b.texto));
    return li;
  }
  function desenharLivre() { $('livre-blocos').replaceChildren(...livre.blocos.map(linhaLivre)); }
  $('btn-livre-bloco').addEventListener('click', () => {
    if (livre.blocos.length >= N.LIMITES.blocos) { erroLivre(`No máximo ${N.LIMITES.blocos} blocos.`); return; }
    livre.blocos.push(blocoVazio());
    desenharLivre();
  });
  function erroLivre(t) { $('livre-erro').textContent = t; $('livre-erro').hidden = !t; }
  $('btn-livre-usar').addEventListener('click', () => {
    erroLivre('');
    const base = est.editando || {};
    const blocos = livre.blocos.map((b) => {
      const comum = { nome: b.nome, fase: b.fase, texto: b.texto, ...(b.pse !== undefined ? { pse: b.pse } : {}) };
      if (b.series) return { ...comum, series: { vezes: b.vezes, trabalho: b.trabalho, descanso: b.descanso } };
      const m = Number(String(b.minutos).trim().replace(',', '.'));
      // minutos com meio minuto (o validador confere em segundos); vazio ou texto: o erro fala de minutos
      return String(b.minutos).trim() && Number.isFinite(m) ? { ...comum, segundos: Math.round(m * 60) } : { ...comum, minutos: '' };
    });
    let v;
    try {
      v = N.validarSessao({
        ...base, titulo: $('livre-titulo').value || base.titulo || 'Meu treino', origem: base.origem || 'livre', blocos,
        lembretes: base.lembretes || [], agua: base.agua === undefined ? N.AGUA_PADRAO : base.agua,
      });
    } catch (e) { erroLivre(e.message.replace(/^./, (c) => c.toUpperCase())); return; }
    usarSessao(v);
  });
  function editarSessao() {
    const s = est.sessao;
    if (!s) return;
    est.editando = s;
    $('livre-titulo').value = s.titulo;
    livre.blocos = s.blocos.map((b) => ({
      nome: b.nome, fase: b.fase, texto: b.texto || '', ...(b.pse !== undefined ? { pse: b.pse } : {}),
      series: Boolean(b.series), vezes: b.series ? b.series.vezes : 4, trabalho: b.series ? b.series.trabalho : 40, descanso: b.series ? b.series.descanso : 20,
      minutos: b.series ? 10 : Math.round((b.segundos / 60) * 100) / 100,
    }));
    desenharLivre();
    trocarAba('livre');
    mostrarVista('montar');
  }

  // ---------------------------------------------------------------------------
  // O plano
  // ---------------------------------------------------------------------------
  function previsao(s) {
    const comPse = s.blocos.filter((b) => b.pse !== undefined);
    if (!comPse.length || comPse.length < s.blocos.length / 2) return null;
    const seg = comPse.reduce((a, b) => a + b.segundos, 0);
    const pse = Math.round((comPse.reduce((a, b) => a + b.pse * b.segundos, 0) / seg) * 10) / 10;
    return { pse, ua: Math.round(pse * (s.total / 60)) };
  }
  const tempoDoBloco = (b) => (b.series
    ? `${b.series.vezes} × ${N.formatarTempo(b.series.trabalho)}${b.series.descanso ? ` · descanso ${N.formatarTempo(b.series.descanso)}` : ''} (${N.formatarTempo(b.segundos)})`
    : N.formatarTempo(b.segundos));
  function desenharPlano() {
    const s = est.sessao;
    if (!s) return;
    $('plano-titulo').textContent = s.titulo;
    if (s.tipo === 'academia') { desenharPlanoAcademia(s); return; }
    $('campo-agua').hidden = false;
    const prev = previsao(s);
    $('plano-meta').textContent = [
      `${s.blocos.length} ${s.blocos.length === 1 ? 'bloco' : 'blocos'}`, N.formatarTempo(s.total), s.categoria,
      s.jogadores ? `${s.jogadores} jogadores${s.goleiros ? ` (${s.goleiros} goleiros)` : ''}` : '',
      prev ? `carga prevista ≈ ${prev.ua} UA (PSE ${virgula(prev.pse)})` : '',
    ].filter(Boolean).join(' · ');
    $('plano-lembretes').replaceChildren(...s.lembretes.map((l) => h('li', { texto: l })));
    $('opt-som').checked = est.som;
    $('opt-voz').checked = est.voz;
    $('opt-agua').value = String(s.agua);
    $('plano-blocos').replaceChildren(...s.blocos.map((b, i) => {
      const li = h('li', { class: 'plano-bloco', 'data-fase': b.fase },
        h('div', { class: 'plano-bloco-topo' }, h('span', { class: 'fase-chip', texto: `${i + 1}. ${N.FASES[b.fase]}` }), h('span', { class: 'plano-bloco-tempo', texto: tempoDoBloco(b) })),
        h('div', { class: 'plano-bloco-nome', texto: b.nome }));
      if (b.texto) li.append(h('details', {}, h('summary', { texto: 'Como fazer' }), h('p', { class: 'texto-bloco', texto: b.texto })));
      return li;
    }));
  }
  $('opt-som').addEventListener('change', (e) => { est.som = e.target.checked; desenharBotoesSom(); salvar(); });
  $('opt-voz').addEventListener('change', (e) => { est.voz = e.target.checked; desenharBotoesSom(); salvar(); });
  $('opt-agua').addEventListener('change', (e) => {
    if (!est.sessao) return;
    try { est.sessao.agua = N.inteiro(e.target.value, 'a água', N.LIMITES.agua); } catch { e.target.value = String(est.sessao.agua); return; }
    salvar();
  });
  function desenharPlanoAcademia(s) {
    $('plano-meta').textContent = [`${s.exercicios.length} exercícios`, `uns ${N.formatarTempo(s.total)}`, s.nivel, s.objetivo].filter(Boolean).join(' · ');
    $('plano-lembretes').replaceChildren(...s.lembretes.map((l) => h('li', { texto: l })));
    $('opt-som').checked = est.som;
    $('opt-voz').checked = est.voz;
    $('campo-agua').hidden = true;
    $('plano-blocos').replaceChildren(...s.exercicios.map((e, i) => {
      const fase = e.grupo === 'cardio' ? 'aquecimento' : e.grupo === 'alongamento' ? 'final' : 'principal';
      const li = h('li', { class: 'plano-bloco', 'data-fase': fase },
        h('div', { class: 'plano-bloco-topo' }, h('span', { class: 'fase-chip', texto: `${i + 1}. ${N.GRUPOS[e.grupo]}` }), h('span', { class: 'plano-bloco-tempo', texto: N.textoDoExercicio(e) })),
        h('div', { class: 'plano-bloco-nome', texto: e.nome }));
      const hist = est.sugestoes[e.nome];
      if (hist && hist.sugestao) li.append(h('p', { class: 'sugestao', texto: `Carga de hoje: ${virgula(hist.sugestao.kg)} kg — ${hist.sugestao.motivo}.` }));
      if (hist && hist.ultima) li.append(h('p', { class: 'ultima', texto: `Última vez (${dataBr(hist.ultima.data)}): ${hist.ultima.series.map((x) => `${virgula(x.kg)} kg × ${x.reps}`).join(', ')}` }));
      if (e.texto) li.append(h('details', {}, h('summary', { texto: 'Como fazer' }), h('p', { class: 'texto-bloco', texto: e.texto })));
      return li;
    }));
  }

  $('btn-comecar').addEventListener('click', () => (est.sessao && est.sessao.tipo === 'academia' ? comecarAcademia() : comecar()));
  $('btn-editar').addEventListener('click', () => (est.sessao && est.sessao.tipo === 'academia' ? abrirEditorAc(est.sessao) : editarSessao()));
  $('btn-novo').addEventListener('click', () => { est.editando = null; livre.blocos = []; $('livre-titulo').value = ''; trocarAba('academia'); mostrarVista('montar'); });

  // ---------------------------------------------------------------------------
  // O som (apito e bipes, gerados aqui: nenhum arquivo), a voz, a vibração e a tela acesa
  // ---------------------------------------------------------------------------
  let ctxAudio = null;
  function audio() {
    if (!ctxAudio) {
      try { const C = window.AudioContext || window.webkitAudioContext; ctxAudio = C ? new C() : null; } catch { ctxAudio = null; }
    }
    if (ctxAudio && ctxAudio.state === 'suspended') ctxAudio.resume().catch(() => {});
    return ctxAudio;
  }
  function tom(c, { freq, inicio, dur, tipo = 'sine', volume = 0.2, trinado = 0 }) {
    const osc = c.createOscillator();
    const vol = c.createGain();
    osc.type = tipo;
    osc.frequency.value = freq;
    if (trinado) { // o "trinado" da bolinha do apito: a frequência balança rápido
      const lfo = c.createOscillator();
      const prof = c.createGain();
      lfo.frequency.value = trinado;
      prof.gain.value = freq * 0.06;
      lfo.connect(prof);
      prof.connect(osc.frequency);
      lfo.start(inicio);
      lfo.stop(inicio + dur + 0.05);
    }
    vol.gain.setValueAtTime(0.0001, inicio);
    vol.gain.exponentialRampToValueAtTime(volume, inicio + 0.015);
    vol.gain.setValueAtTime(volume, Math.max(inicio + 0.02, inicio + dur - 0.04));
    vol.gain.exponentialRampToValueAtTime(0.0001, inicio + dur);
    osc.connect(vol);
    vol.connect(c.destination);
    osc.start(inicio);
    osc.stop(inicio + dur + 0.05);
  }
  function apito(tipo = 'longo') {
    est.apitos++;
    if (!est.som) return;
    const c = audio();
    if (!c) return;
    try {
      const t0 = c.currentTime + 0.02;
      const sopro = (ini, dur) => tom(c, { freq: 3100, inicio: ini, dur, tipo: 'triangle', volume: 0.22, trinado: 32 });
      if (tipo === 'final') { sopro(t0, 0.45); sopro(t0 + 0.6, 0.45); sopro(t0 + 1.2, 1.1); } else sopro(t0, tipo === 'curto' ? 0.3 : 0.7);
    } catch { /* som indisponível: o resto segue */ }
  }
  function bipe(freq = 880) {
    est.bipes++;
    if (!est.som) return;
    const c = audio();
    if (!c) return;
    try { tom(c, { freq, inicio: c.currentTime + 0.01, dur: 0.14, volume: 0.25 }); } catch { /* sem som */ }
  }
  function falar(texto) {
    est.falas.push(texto);
    if (est.falas.length > 30) est.falas.shift();
    if (est.voz && G && G.podeFalar()) G.falar(texto);
  }
  function vibrar(padrao) {
    // v0.80.0: só depois de a pessoa tocar na página (antes disso o Chrome recusa a vibração e avisa no console)
    try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(padrao); } catch { /* sem vibração */ }
  }
  let trava = null;
  // v0.88.0: na versão web, a trava da senha (15 minutos sem uso) espera o treino: ela cobriria o relógio no meio dele
  let ocupado = null;
  function ocupar(sim) {
    if (sim && !ocupado && window.GeminiWebBase) ocupado = window.GeminiWebBase.ocupar();
    else if (!sim && ocupado) { ocupado(); ocupado = null; }
  }
  async function manterTelaAcesa(sim) {
    ocupar(sim);
    try {
      if (sim && !trava && navigator.wakeLock && document.visibilityState === 'visible') {
        trava = await navigator.wakeLock.request('screen');
        est.telaAcesa = true;
        trava.addEventListener('release', () => { trava = null; est.telaAcesa = false; });
      } else if (!sim && trava) {
        const t = trava;
        trava = null;
        est.telaAcesa = false;
        await t.release();
      }
    } catch { trava = null; est.telaAcesa = false; /* sem permissão ou sem suporte: a tela pode apagar */ }
  }

  // ---------------------------------------------------------------------------
  // Ao vivo: o relógio
  // ---------------------------------------------------------------------------
  const agora = () => Date.now() + est.desvio;
  const linha = () => N.linhaDoTempo(est.sessao, est.aoVivo ? est.aoVivo.extras : {});
  function decorrido() {
    const a = est.aoVivo;
    return a.acumulado + (a.rodandoDesde !== null ? Math.max(0, (agora() - a.rodandoDesde) / 1000) : 0);
  }
  const rodando = () => Boolean(est.aoVivo && !est.aoVivo.fimEm && est.aoVivo.rodandoDesde !== null);
  let relogio = null;
  function garantirRelogio() {
    const precisa = Boolean((est.aoVivo && !est.aoVivo.fimEm) || (est.ac && !est.ac.fimEm));
    if (precisa && !relogio) relogio = setInterval(tique, 200);
    if (!precisa && relogio) { clearInterval(relogio); relogio = null; }
  }

  function comecar() {
    if (!est.sessao) return;
    audio(); // o toque em "Começar" destrava o som do navegador
    est.aoVivo = { acumulado: 0, rodandoDesde: agora(), extras: {}, ultimaAgua: 0, ultimoIndice: null, ultimoBipe: null, comecouEm: new Date().toISOString(), fimEm: null, minutosReais: null };
    $('av-agua').hidden = true;
    manterTelaAcesa(true);
    mostrarVista('aovivo');
  }
  function pausarOuContinuar() {
    const a = est.aoVivo;
    if (!a || a.fimEm) return;
    if (a.rodandoDesde !== null) { a.acumulado = decorrido(); a.rodandoDesde = null; ocupar(false); anunciar('Pausado'); } else {
      audio();
      a.rodandoDesde = agora();
      manterTelaAcesa(true);
      anunciar('Valendo');
    }
    salvar();
    tique();
  }
  function irPara(t) {
    const a = est.aoVivo;
    if (!a || a.fimEm) return;
    a.acumulado = Math.max(0, t);
    if (a.rodandoDesde !== null) a.rodandoDesde = agora();
    salvar();
    tique();
  }
  function proximo() {
    if (!est.aoVivo || est.aoVivo.fimEm) return;
    const l = linha();
    const p = N.posicao(l, decorrido());
    const prox = l.segmentos[p.indice + 1];
    if (prox) irPara(prox.inicio); else terminar();
  }
  function anterior() {
    if (!est.aoVivo || est.aoVivo.fimEm) return;
    const l = linha();
    const p = N.posicao(l, decorrido());
    const alvo = p.noSegmento > 3 || p.indice === 0 ? p.segmento : l.segmentos[p.indice - 1];
    irPara(alvo.inicio);
  }
  function maisUmMinuto() {
    const a = est.aoVivo;
    if (!a || a.fimEm) return;
    const p = N.posicao(linha(), decorrido());
    const atual = a.extras[p.indice] || 0;
    if (atual + 60 > N.LIMITES.extra) { status('No máximo 30 minutos a mais num mesmo trecho.', true); return; }
    a.extras[p.indice] = atual + 60;
    anunciar('Mais um minuto');
    salvar();
    tique();
  }
  function terminar({ porTempo = false, silencioso = false } = {}) {
    const a = est.aoVivo;
    if (!a || a.fimEm) return;
    const t = Math.min(decorrido(), linha().total);
    a.acumulado = t;
    a.rodandoDesde = null;
    a.fimEm = new Date().toISOString();
    a.minutosReais = Math.max(1, Math.round(t / 60));
    if (porTempo && !silencioso) {
      apito('final');
      falar('Fim do treino. Bom trabalho, equipe!');
      vibrar([300, 120, 300, 120, 600]);
    }
    manterTelaAcesa(false);
    prepararFim();
    mostrarVista('fim');
  }

  function lembrarAgua() {
    $('av-agua').hidden = false;
    apito('curto');
    falar('Hora da água: pausa curta, todo mundo bebe.');
    vibrar([200, 100, 200]);
  }
  $('btn-agua-ok').addEventListener('click', () => { $('av-agua').hidden = true; });

  function tique() {
    if (est.ac && !est.ac.fimEm) { tiqueAcademia(); return; }
    const a = est.aoVivo;
    if (!a || a.fimEm || !est.sessao) return;
    const l = linha();
    const t = decorrido();
    const p = N.posicao(l, t);
    if (p.fim) { terminar({ porTempo: true }); return; }
    if (p.indice !== a.ultimoIndice) {
      const primeira = a.ultimoIndice === null;
      a.ultimoIndice = p.indice;
      a.ultimoBipe = null;
      salvar();
      const seg = p.segmento;
      if (rodando()) {
        apito(primeira || seg.tipo !== 'descanso' ? 'longo' : 'curto');
        vibrar(seg.tipo === 'descanso' ? [150] : [250, 80, 250]);
      }
      falar(N.anuncio(est.sessao, seg));
      anunciar(`${N.rotuloDoTrecho(est.sessao, seg)}: ${est.sessao.blocos[seg.bloco].nome}`);
    }
    if (rodando()) {
      // 3, 2, 1: um bipe por segundo no fim de cada trecho (trechos curtos não bipam)
      const r = Math.ceil(p.restante - 1e-6);
      if (r >= 1 && r <= 3 && p.segmento.segundos >= 10 && a.ultimoBipe !== r) { a.ultimoBipe = r; bipe(r === 1 ? 1320 : 880); }
      if (est.sessao.agua > 0 && t - a.ultimaAgua >= est.sessao.agua * 60) { a.ultimaAgua = t; salvar(); lembrarAgua(); }
    }
    desenharAoVivo(l, p, t);
  }

  function descreverProximo(l, p) {
    const s = est.sessao;
    const prox = l.segmentos[p.indice + 1];
    if (!prox) return 'Depois: fim do treino';
    if (prox.tipo === 'descanso') return `Depois: descanso de ${N.formatarTempo(prox.segundos)}`;
    if (prox.tipo === 'trabalho' && prox.bloco === p.segmento.bloco) return `Depois: série ${prox.serie} de ${prox.de}`;
    const b = s.blocos[prox.bloco];
    return `Depois: ${b.nome} (${N.formatarTempo(b.segundos)})`;
  }
  const mudar = (id, texto) => { const el = $(id); if (el.textContent !== texto) el.textContent = texto; };
  function desenharAoVivo(l, p, t) {
    if (est.vista !== 'aovivo') return;
    const s = est.sessao;
    const seg = p.segmento;
    const b = s.blocos[seg.bloco];
    const palco = $('av-palco');
    palco.dataset.fase = b.fase;
    palco.dataset.tipo = seg.tipo;
    const anda = rodando();
    palco.classList.toggle('pausado', !anda);
    palco.classList.toggle('fim3', anda && p.restante <= 3.05);
    $('vista-aovivo').classList.toggle('pausado', !anda);
    $('btn-pausar').setAttribute('aria-label', anda ? 'Pausar' : 'Continuar');
    mudar('av-rotulo', `${N.rotuloDoTrecho(s, seg)}${anda ? '' : ' · pausado'}`);
    mudar('av-nome', b.nome);
    mudar('av-tempo', N.formatarTempo(Math.ceil(p.restante - 1e-6)));
    $('av-barra-trecho').style.width = `${Math.min(100, (p.noSegmento / seg.segundos) * 100).toFixed(2)}%`;
    mudar('av-total', `${N.formatarTempo(t)} de ${N.formatarTempo(l.total)} · bloco ${seg.bloco + 1} de ${s.blocos.length}`);
    mudar('av-depois', descreverProximo(l, p));
    mudar('av-texto', b.texto || 'Sem descrição: siga o nome do bloco.');
  }
  function desenharBotoesSom() {
    $('btn-som').setAttribute('aria-pressed', String(est.som));
    $('btn-voz').setAttribute('aria-pressed', String(est.voz));
    $('btn-ac-som').setAttribute('aria-pressed', String(est.som));
    $('btn-ac-voz').setAttribute('aria-pressed', String(est.voz));
    $('opt-som').checked = est.som;
    $('opt-voz').checked = est.voz;
  }

  $('btn-pausar').addEventListener('click', pausarOuContinuar);
  $('btn-proximo').addEventListener('click', proximo);
  $('btn-anterior').addEventListener('click', anterior);
  $('btn-mais-minuto').addEventListener('click', maisUmMinuto);
  $('btn-som').addEventListener('click', () => { est.som = !est.som; if (est.som) audio(); desenharBotoesSom(); salvar(); });
  $('btn-voz').addEventListener('click', () => { est.voz = !est.voz; if (!est.voz && G) G.pararFala(); desenharBotoesSom(); salvar(); });
  $('btn-encerrar').addEventListener('click', async () => {
    if (!est.aoVivo || est.aoVivo.fimEm) return;
    const t = decorrido();
    const total = linha().total;
    const { valor } = await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = `Encerrar o treino agora? Foram ${N.formatarTempo(t)} de ${N.formatarTempo(total)}.`; } });
    if (valor === 'sim') terminar();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (est.ac && !est.ac.fimEm) { manterTelaAcesa(true); tiqueAcademia(); return; }
    if (!est.aoVivo || est.aoVivo.fimEm) return;
    if (rodando()) manterTelaAcesa(true); // o Android solta a trava quando a tela sai
    tique();
  });
  document.addEventListener('keydown', (e) => {
    // num botão ou campo, a tecla é dele (o espaço num botão já é o clique: pausaria duas vezes)
    if (e.target && /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(e.target.tagName)) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && !$('ia').hidden) { abrirIA(false); return; }
    if (est.vista !== 'aovivo') return;
    if (e.key === ' ') { e.preventDefault(); pausarOuContinuar(); } else if (e.key === 'ArrowRight') proximo(); else if (e.key === 'ArrowLeft') anterior();
  });

  // ---------------------------------------------------------------------------
  // Academia ao vivo (v0.66.0): série por série. A série de repetições espera o "Fiz a série" (com as repetições e a
  // carga); a de tempo (prancha, esteira) conta depois do "Começar"; o descanso conta sozinho, com os bipes 3-2-1.
  // Tudo pelo relógio do aparelho: com a tela em segundo plano, o que acabou avança na volta.
  // ---------------------------------------------------------------------------
  const ehAcademia = () => Boolean(est.sessao && est.sessao.tipo === 'academia');
  const passosAc = () => N.passosDaAcademia(est.sessao);
  /** O andamento guardado, conferido número por número (o localStorage é texto de fora). */
  function acValido(a, sessao) {
    if (!a || typeof a !== 'object' || Array.isArray(a) || !sessao || sessao.tipo !== 'academia') return null;
    const total = N.passosDaAcademia(sessao).length;
    const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
    if (!Number.isInteger(a.i) || a.i < 0 || a.i >= total) return null;
    const qtd = sessao.exercicios.length;
    const feitas = {};
    if (a.feitas && typeof a.feitas === 'object' && !Array.isArray(a.feitas)) {
      for (const [k, lista] of Object.entries(a.feitas)) {
        const ex = Number(k);
        if (!Number.isInteger(ex) || ex < 0 || ex >= qtd || !Array.isArray(lista)) continue;
        feitas[ex] = lista.slice(0, 10).filter((x) => x && Number.isInteger(x.reps) && x.reps >= 0 && x.reps <= 100 && num(x.kg, 500) !== null).map((x) => ({ reps: x.reps, kg: x.kg }));
      }
    }
    const cargas = {};
    if (a.cargas && typeof a.cargas === 'object' && !Array.isArray(a.cargas)) {
      for (const [k, v] of Object.entries(a.cargas)) {
        const ex = Number(k);
        if (Number.isInteger(ex) && ex >= 0 && ex < qtd && num(v, 500) !== null) cargas[ex] = v;
      }
    }
    return {
      i: a.i, ate: num(a.ate, 1e14), feitas, cargas, inicio: num(a.inicio, 1e14) || Date.now(), ultimoBipe: null,
      fimEm: typeof a.fimEm === 'string' ? a.fimEm.slice(0, 40) : null, minutosReais: num(a.minutosReais, 300),
    };
  }

  function comecarAcademia() {
    if (!ehAcademia()) return;
    audio(); // o toque em "Começar" destrava o som do navegador
    const cargas = {};
    est.sessao.exercicios.forEach((e, ex) => {
      const s = est.sugestoes[e.nome] && est.sugestoes[e.nome].sugestao;
      const kg = s ? s.kg : e.carga;
      if (typeof kg === 'number') cargas[ex] = kg;
    });
    est.ac = { i: 0, ate: null, feitas: {}, cargas, inicio: agora(), ultimoBipe: null, fimEm: null, minutosReais: null };
    manterTelaAcesa(true);
    mostrarVista('academia');
    entrarNoPasso({ primeiro: true });
  }
  /** Entra no passo atual: o descanso já conta (a partir de `quando`); a série espera. O apito e a voz anunciam. */
  function entrarNoPasso({ primeiro = false, quando = agora(), quieto = false } = {}) {
    const a = est.ac;
    const p = passosAc()[a.i];
    const e = est.sessao.exercicios[p.ex];
    a.ultimoBipe = null;
    a.ate = p.tipo === 'descanso' ? quando + p.segundos * 1000 : null;
    if (p.tipo === 'serie' && !e.tempo) {
      const anteriores = a.feitas[p.ex] || [];
      $('ac-reps').value = String(anteriores.length ? anteriores[anteriores.length - 1].reps : e.reps.max);
      $('ac-kg').value = a.cargas[p.ex] !== undefined ? String(a.cargas[p.ex]) : '';
    }
    if (!quieto) {
      if (p.tipo === 'serie') {
        apito(primeiro || p.serie === 1 ? 'longo' : 'curto');
        vibrar([200, 80, 200]);
        const quanto = e.tempo ? N.tempoFalado(e.tempo) : `${N.textoReps(e.reps).replace('-', ' a ')} repetições`;
        falar(p.serie === 1 ? `${e.nome}. ${e.series} ${e.series === 1 ? 'série' : 'séries'} de ${quanto}.` : `Série ${p.serie} de ${p.de}.`);
      } else {
        const prox = p.troca ? est.sessao.exercicios[p.ex + 1] : null;
        falar(`Descanso: ${N.tempoFalado(p.segundos)}.${prox ? ` Depois: ${prox.nome}.` : ''}`);
      }
    }
    salvar();
    desenharAcademia();
  }
  function avancarAc(opcoes = {}) {
    const a = est.ac;
    if (a.i + 1 >= passosAc().length) { terminarAcademia({ porTempo: true }); return; }
    a.i++;
    entrarNoPasso(opcoes);
  }
  function lerNumeroDoCampo(id) {
    const t = String($(id).value).trim().replace(',', '.');
    return t === '' ? null : Number(t);
  }
  function fizSerie() {
    const a = est.ac;
    if (!a || a.fimEm) return;
    const p = passosAc()[a.i];
    if (p.tipo !== 'serie' || est.sessao.exercicios[p.ex].tempo) return;
    const reps = lerNumeroDoCampo('ac-reps');
    const kg = lerNumeroDoCampo('ac-kg');
    if (reps === null || !Number.isInteger(reps) || reps < 0 || reps > 100) { status('Quantas repetições? (de 0 a 100)', true); return; }
    if (kg !== null && (!Number.isFinite(kg) || kg < 0 || kg > 500)) { status('A carga vai de 0 a 500 kg (vazio: sem carga).', true); return; }
    status('');
    const carga = kg === null ? 0 : Math.round(kg * 2) / 2;
    (a.feitas[p.ex] = a.feitas[p.ex] || []).push({ reps, kg: carga });
    if (kg !== null) a.cargas[p.ex] = carga;
    anunciar(`Série ${p.serie} anotada: ${reps} repetições${carga ? ` com ${virgula(carga)} quilos` : ''}`);
    avancarAc();
  }
  function comecarTempo() {
    const a = est.ac;
    const p = a && passosAc()[a.i];
    if (!p || p.tipo !== 'serie' || !p.segundos || a.ate !== null) return;
    audio();
    a.ate = agora() + p.segundos * 1000;
    apito('curto');
    salvar();
    desenharAcademia();
  }
  function pularDescanso() {
    const a = est.ac;
    const p = a && !a.fimEm && passosAc()[a.i];
    if (p && p.tipo === 'descanso') avancarAc();
  }
  function maisTrintaSegundos() {
    const a = est.ac;
    const p = a && !a.fimEm && passosAc()[a.i];
    if (!p || p.tipo !== 'descanso' || a.ate === null) return;
    a.ate += 30000;
    a.ultimoBipe = null;
    anunciar('Mais 30 segundos de descanso');
    salvar();
    desenharAcademia();
  }
  /** Volta para a última série anotada (o que foi digitado volta para os campos). */
  function desfazerSerie() {
    const a = est.ac;
    if (!a || a.fimEm) return;
    const passos = passosAc();
    for (let j = a.i - 1; j >= 0; j--) {
      const p = passos[j];
      if (p.tipo !== 'serie') continue;
      const lista = a.feitas[p.ex];
      if (!lista || !lista.length) return;
      const ultima = lista.pop();
      a.i = j;
      a.ate = null;
      a.ultimoBipe = null;
      salvar();
      desenharAcademia();
      if (!est.sessao.exercicios[p.ex].tempo) { $('ac-reps').value = String(ultima.reps); $('ac-kg').value = ultima.kg ? String(ultima.kg) : ''; }
      anunciar(`Série ${p.serie} de volta para anotar`);
      return;
    }
  }
  function tiqueAcademia() {
    const a = est.ac;
    if (!a || a.fimEm || !ehAcademia()) return;
    // o que acabou com a tela em segundo plano: avança em sequência, cada trecho contando do fim do anterior
    let voltas = 0;
    while (a.ate !== null && agora() >= a.ate && voltas++ < 100) {
      const p = passosAc()[a.i];
      const fim = a.ate;
      if (p.tipo === 'serie') (a.feitas[p.ex] = a.feitas[p.ex] || []).push({ reps: 0, kg: 0 }); // a série de tempo terminou
      if (a.i + 1 >= passosAc().length) { terminarAcademia({ porTempo: true }); return; }
      a.i++;
      entrarNoPasso({ quando: fim });
    }
    if (a.ate !== null) {
      const r = Math.ceil((a.ate - agora()) / 1000 - 1e-6);
      if (r >= 1 && r <= 3 && a.ultimoBipe !== r) { a.ultimoBipe = r; bipe(r === 1 ? 1320 : 880); }
    }
    desenharAcademia();
  }
  function terminarAcademia({ porTempo = false, silencioso = false } = {}) {
    const a = est.ac;
    if (!a || a.fimEm) return;
    a.fimEm = new Date().toISOString();
    a.ate = null;
    a.minutosReais = Math.max(1, Math.min(300, Math.round((agora() - a.inicio) / 60000)));
    if (porTempo && !silencioso) {
      apito('final');
      falar('Fim do treino. Bom trabalho!');
      vibrar([300, 120, 300, 120, 600]);
    }
    manterTelaAcesa(false);
    prepararFim();
    mostrarVista('fim');
  }
  /** As séries de repetições anotadas, no formato do registro (a de tempo não entra na progressão de carga). */
  function seriesDaAcademia() {
    const a = est.ac;
    if (!a || !ehAcademia()) return [];
    const lista = [];
    est.sessao.exercicios.forEach((e, ex) => {
      if (e.tempo) return;
      const series = (a.feitas[ex] || []).slice(0, 10);
      if (series.length) lista.push({ nome: e.nome, series });
    });
    return lista.slice(0, 20);
  }
  function descreverProximoAc(passos, i) {
    const prox = passos[i + 1];
    if (!prox) return 'Depois: fim do treino';
    const e = est.sessao.exercicios[prox.ex];
    if (prox.tipo === 'descanso') return `Depois: descanso de ${N.formatarTempo(prox.segundos)}`;
    return prox.serie === 1 ? `Depois: ${e.nome} (${N.textoDoExercicio(e)})` : `Depois: série ${prox.serie} de ${prox.de}`;
  }
  function desenharAcademia() {
    if (est.vista !== 'academia' || !est.ac || !ehAcademia()) return;
    const a = est.ac;
    const s = est.sessao;
    const passos = passosAc();
    const p = passos[a.i];
    const e = s.exercicios[p.ex];
    const palco = $('ac-palco');
    palco.dataset.tipo = p.tipo === 'descanso' ? 'descanso' : 'serie';
    palco.dataset.fase = e.grupo === 'cardio' ? 'aquecimento' : e.grupo === 'alongamento' ? 'final' : 'principal';
    const contando = a.ate !== null;
    const restante = contando ? Math.max(0, (a.ate - agora()) / 1000) : 0;
    if (p.tipo === 'descanso') {
      const faltam = p.de - p.serie;
      mudar('ac-rotulo', p.troca ? 'Descanso — troca de exercício' : `Descanso — falta${faltam === 1 ? '' : 'm'} ${faltam} ${faltam === 1 ? 'série' : 'séries'}`);
      const prox = p.troca ? s.exercicios[p.ex + 1] : e;
      mudar('ac-nome', p.troca ? `Agora: ${prox.nome}` : e.nome);
      mudar('ac-alvo', p.troca ? N.textoDoExercicio(prox) : `Próxima: série ${p.serie + 1} de ${p.de}`);
    } else {
      mudar('ac-rotulo', `Série ${p.serie} de ${p.de}`);
      mudar('ac-nome', e.nome);
      mudar('ac-alvo', e.tempo ? `${N.formatarTempo(e.tempo)} por série` : `${N.textoReps(e.reps)} repetições${a.cargas[p.ex] !== undefined ? ` · ${virgula(a.cargas[p.ex])} kg` : ''}`);
    }
    const temRelogio = p.tipo === 'descanso' || Boolean(e.tempo);
    $('ac-tempo').hidden = !temRelogio;
    mudar('ac-tempo', N.formatarTempo(contando ? Math.ceil(restante - 1e-6) : (p.tipo === 'descanso' ? p.segundos : e.tempo || 0)));
    const dur = p.tipo === 'descanso' ? p.segundos : e.tempo || 0;
    $('ac-barra').style.width = contando && dur ? `${Math.min(100, (1 - restante / dur) * 100).toFixed(2)}%` : '0%';
    palco.classList.toggle('fim3', contando && restante <= 3.05);
    mudar('ac-total', `Exercício ${p.ex + 1} de ${s.exercicios.length} · ${N.formatarTempo((agora() - a.inicio) / 1000)} de treino`);
    mudar('ac-depois', descreverProximoAc(passos, a.i));
    const anotar = p.tipo === 'serie' && !e.tempo;
    $('ac-anotar').hidden = !anotar;
    $('btn-ac-fiz').hidden = !anotar;
    $('btn-ac-comecar').hidden = !(p.tipo === 'serie' && e.tempo && !contando);
    $('btn-ac-pular').hidden = p.tipo !== 'descanso';
    $('btn-ac-mais30').hidden = p.tipo !== 'descanso';
    mudar('ac-texto', e.texto || 'Movimento controlado, sem dor.');
    $('ac-feitas').replaceChildren(...(a.feitas[p.ex] || []).map((x, k) => h('li', { texto: e.tempo ? `${k + 1}ª ✓` : `${k + 1}ª: ${x.kg ? `${virgula(x.kg)} kg × ` : ''}${x.reps}` })));
  }
  const ajustarCampo = (id, delta, { min, max, casas = 0 }) => {
    const atual = lerNumeroDoCampo(id) || 0;
    const novo = Math.min(max, Math.max(min, Math.round((atual + delta) * 2) / 2));
    $(id).value = casas ? String(novo) : String(Math.round(novo));
  };
  $('btn-ac-reps-menos').addEventListener('click', () => ajustarCampo('ac-reps', -1, { min: 0, max: 100 }));
  $('btn-ac-reps-mais').addEventListener('click', () => ajustarCampo('ac-reps', 1, { min: 0, max: 100 }));
  $('btn-ac-kg-menos').addEventListener('click', () => ajustarCampo('ac-kg', -2.5, { min: 0, max: 500, casas: 1 }));
  $('btn-ac-kg-mais').addEventListener('click', () => ajustarCampo('ac-kg', 2.5, { min: 0, max: 500, casas: 1 }));
  $('btn-ac-fiz').addEventListener('click', fizSerie);
  $('btn-ac-comecar').addEventListener('click', comecarTempo);
  $('btn-ac-pular').addEventListener('click', pularDescanso);
  $('btn-ac-mais30').addEventListener('click', maisTrintaSegundos);
  $('btn-ac-desfazer').addEventListener('click', desfazerSerie);
  $('btn-ac-som').addEventListener('click', () => { est.som = !est.som; if (est.som) audio(); desenharBotoesSom(); salvar(); });
  $('btn-ac-voz').addEventListener('click', () => { est.voz = !est.voz; if (!est.voz && G) G.pararFala(); desenharBotoesSom(); salvar(); });
  $('btn-ac-encerrar').addEventListener('click', async () => {
    if (!est.ac || est.ac.fimEm) return;
    const feitas = seriesDaAcademia().reduce((t, e) => t + e.series.length, 0);
    const { valor } = await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = `Encerrar o treino agora? ${feitas} ${feitas === 1 ? 'série anotada' : 'séries anotadas'}.`; } });
    if (valor === 'sim') terminarAcademia();
  });

  // ---------------------------------------------------------------------------
  // A academia do seu jeito (e o "Editar" de um treino de academia)
  // ---------------------------------------------------------------------------
  const acEd = { lista: [] };
  const exVazio = () => ({ nome: '', grupo: 'peito', series: 3, reps: '10', porTempo: false, tempo: 40, carga: '', descanso: 60, texto: '' });
  function erroAc(t) { $('ac-ed-erro').textContent = t; $('ac-ed-erro').hidden = !t; }
  function abrirEditorAc(base) {
    est.editandoAc = base || null;
    $('ac-ed-titulo').value = base ? base.titulo : '';
    acEd.lista = base
      ? base.exercicios.map((e) => ({ nome: e.nome, grupo: e.grupo, series: e.series, reps: e.reps ? N.textoReps(e.reps) : '10', porTempo: Boolean(e.tempo), tempo: e.tempo || 40, carga: e.carga === undefined ? '' : String(e.carga), descanso: e.descanso, texto: e.texto || '' }))
      : [exVazio()];
    desenharEditorAc();
    trocarAba('academia');
    $('painel-academia').hidden = true;
    $('painel-ac-editor').hidden = false;
    erroAc('');
    mostrarVista('montar');
  }
  function linhaAc(x, i) {
    const li = h('li', { class: 'livre-bloco', 'data-fase': x.grupo === 'cardio' ? 'aquecimento' : x.grupo === 'alongamento' ? 'final' : 'principal' });
    const grupos = Object.entries(N.GRUPOS).map(([id, nome]) => { const o = h('option', { value: id, texto: nome }); if (id === x.grupo) o.selected = true; return o; });
    const mover = (d) => { const j = i + d; if (j < 0 || j >= acEd.lista.length) return; [acEd.lista[i], acEd.lista[j]] = [acEd.lista[j], acEd.lista[i]]; desenharEditorAc(); };
    li.append(h('div', { class: 'livre-linha' },
      h('label', {}, `Exercício ${i + 1}`, h('input', { type: 'text', maxlength: String(N.LIMITES.nome), value: x.nome, placeholder: 'Ex.: Supino reto, Leg press, Prancha', oninput: (e) => { x.nome = e.target.value; } })),
      h('div', { class: 'livre-acoes' },
        h('button', { class: 'botao', type: 'button', title: 'Subir', 'aria-label': `Subir o exercício ${i + 1}`, texto: '↑', onclick: () => mover(-1) }),
        h('button', { class: 'botao', type: 'button', title: 'Descer', 'aria-label': `Descer o exercício ${i + 1}`, texto: '↓', onclick: () => mover(1) }),
        h('button', { class: 'botao perigo', type: 'button', title: 'Tirar', 'aria-label': `Tirar o exercício ${i + 1}`, texto: '✕', onclick: () => { acEd.lista.splice(i, 1); desenharEditorAc(); } }))));
    const campos = h('div', { class: 'ac-ed-linha' },
      h('label', {}, 'Grupo', h('select', { onchange: (e) => { x.grupo = e.target.value; } }, ...grupos)),
      campoNumero('Séries', x.series, { min: 1, max: 10 }, (v) => { x.series = v; }),
      x.porTempo
        ? campoNumero('Tempo (s)', x.tempo, { min: 5, max: 3600, step: 5 }, (v) => { x.tempo = v; })
        : h('label', {}, 'Repetições', h('input', { type: 'text', inputmode: 'numeric', maxlength: '7', value: x.reps, placeholder: '8-12', oninput: (e) => { x.reps = e.target.value; } })),
      x.porTempo ? null : campoNumero('Carga (kg)', x.carga, { min: 0, max: 500, step: 0.5 }, (v) => { x.carga = v; }),
      campoNumero('Descanso (s)', x.descanso, { min: 0, max: 600, step: 5 }, (v) => { x.descanso = v; }));
    const tempo = h('input', { type: 'checkbox', onchange: (e) => { x.porTempo = e.target.checked; desenharEditorAc(); } });
    tempo.checked = x.porTempo;
    li.append(campos, h('label', { class: 'livre-series' }, tempo, 'Por tempo (prancha, esteira, bicicleta)'));
    return li;
  }
  function desenharEditorAc() { $('ac-ed-lista').replaceChildren(...acEd.lista.map(linhaAc)); }
  $('btn-ac-meu').addEventListener('click', () => abrirEditorAc(null));
  $('btn-ac-ed-mais').addEventListener('click', () => {
    if (acEd.lista.length >= N.LIMITES_ACADEMIA.exercicios) { erroAc(`No máximo ${N.LIMITES_ACADEMIA.exercicios} exercícios.`); return; }
    acEd.lista.push(exVazio());
    desenharEditorAc();
  });
  $('btn-ac-ed-usar').addEventListener('click', () => {
    erroAc('');
    const base = est.editandoAc || {};
    const exercicios = acEd.lista.map((x) => ({
      nome: x.nome, grupo: x.grupo, series: x.series, ...(x.porTempo ? { tempo: x.tempo } : { reps: x.reps }),
      ...(!x.porTempo && String(x.carga).trim() !== '' ? { carga: x.carga } : {}), descanso: x.descanso, texto: x.texto,
    }));
    let v;
    try {
      v = N.validarSessao({ ...base, tipo: 'academia', titulo: $('ac-ed-titulo').value || base.titulo || 'Meu treino de academia', origem: base.origem || 'livre', exercicios, lembretes: base.lembretes || [] });
    } catch (e) { erroAc(e.message.replace(/^./, (c) => c.toUpperCase())); return; }
    usarSessao(v);
  });

  // ---------------------------------------------------------------------------
  // O fim: a PSE
  // ---------------------------------------------------------------------------
  function desenharPse() {
    const caixa = $('pse-botoes');
    caixa.replaceChildren(...Array.from({ length: 11 }, (_, n) => h('button', {
      class: 'pse-botao', type: 'button', role: 'radio', 'aria-checked': String(est.pse === n), title: N.rotuloPse(n), texto: String(n),
      onclick: () => { est.pse = n; desenharPse(); erroFim(''); },
    })));
    $('pse-rotulo').textContent = est.pse === null ? 'Toque num número' : `${est.pse} — ${N.rotuloPse(est.pse)}`;
  }
  function erroFim(t) { $('fim-erro').textContent = t; $('fim-erro').hidden = !t; }
  function prepararFim({ manual = false } = {}) {
    est.pse = null;
    est.fimManual = manual;
    desenharPse();
    erroFim('');
    const academia = !manual && est.ac && est.ac.fimEm && ehAcademia();
    const a = academia ? est.ac : est.aoVivo;
    $('fim-titulo').textContent = manual ? 'Anotar um treino ou jogo' : 'Treino concluído';
    if (academia) {
      const series = seriesDaAcademia();
      const n = series.reduce((t, e) => t + e.series.length, 0);
      const volume = series.reduce((t, e) => t + e.series.reduce((u, x) => u + x.reps * x.kg, 0), 0);
      $('fim-resumo').textContent = `${est.sessao.titulo}: ${a.minutosReais} min · ${n} ${n === 1 ? 'série anotada' : 'séries anotadas'}${volume ? ` · volume ${Math.round(volume).toLocaleString('pt-BR')} kg (repetições × carga)` : ''}. As séries vão junto para o registro: da próxima vez, a página sugere a carga.`;
    } else {
      $('fim-resumo').textContent = manual || !a || !est.sessao
        ? 'Os jogos também contam na carga: anote os minutos e quanto cansou.'
        : `${est.sessao.titulo}: ${a.minutosReais} min de treino (o plano era ${N.formatarTempo(est.sessao.total)}).`;
    }
    $('fim-minutos').value = manual || !a || !a.minutosReais ? '' : String(a.minutosReais);
    $('fim-data').value = hojeLocal();
    $('fim-data').max = hojeLocal();
    $('fim-grupo').value = est.grupo || (academia ? 'Academia' : (est.sessao && est.sessao.categoria) || '');
    $('fim-titulo-treino').value = manual || !est.sessao ? '' : est.sessao.titulo;
    $('fim-nota').value = '';
  }
  $('form-fim').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (est.pse === null) { erroFim('Toque num número de 0 a 10: quanto cansou.'); return; }
    const b = $('btn-salvar-fim');
    b.disabled = true;
    try {
      const academia = !est.fimManual && est.ac && est.ac.fimEm && ehAcademia();
      const series = academia ? seriesDaAcademia() : [];
      const d = await chamar('/api/treino/registrar', {
        minutos: Number($('fim-minutos').value), pse: est.pse, data: $('fim-data').value || undefined,
        grupo: $('fim-grupo').value.trim(), titulo: $('fim-titulo-treino').value.trim(), nota: $('fim-nota').value.trim(),
        ...(series.length ? { academia: series } : {}),
      });
      est.grupo = d.entrada.grupo;
      if (academia) proximoDia();
      if (!est.fimManual) { est.aoVivo = null; est.ac = null; } // o treino acabou de vez
      mostrarCarga(d);
      status(`Anotado: ${d.entrada.minutos} min, PSE ${virgula(d.entrada.pse)} = ${Math.round(d.entrada.pse * d.entrada.minutos)} UA.${d.aviso ? ` (${d.aviso})` : ''}`);
    } catch (err) { erroFim(err.message); } finally { b.disabled = false; }
  });
  /** Volta para onde o treino está (o ao vivo, o fim de um treino que acabou, o plano ou o montar). */
  function voltarAoTreino() {
    const v = vistaDeVolta();
    if (v === 'fim') prepararFim();
    if (v === 'plano') desenharPlano();
    mostrarVista(v);
  }
  /** Depois de um treino de academia montado aqui, a próxima vez já vem no dia seguinte da divisão (A → B → C → A). */
  function proximoDia() {
    const p = est.acPref;
    const d = est.opcoes && est.opcoes.academia && est.opcoes.academia.divisoes.find((x) => x.id === p.divisao);
    if (!d || !est.sessao || est.sessao.dia !== p.dia) return;
    p.dia = d.dias[(d.dias.indexOf(p.dia) + 1) % d.dias.length];
    if ([...$('ac-dia').options].some((o) => o.value === p.dia) && $('ac-divisao').value === p.divisao) $('ac-dia').value = p.dia;
    salvar();
  }
  $('btn-pular-fim').addEventListener('click', () => {
    if (!est.fimManual) { est.aoVivo = null; est.ac = null; } // "agora não" no fim de um treino: ele acabou de vez
    voltarAoTreino();
  });

  // ---------------------------------------------------------------------------
  // A carga do time
  // ---------------------------------------------------------------------------
  async function abrirCarga(grupo) {
    status('');
    try {
      const g = grupo !== undefined ? grupo : est.grupo;
      mostrarCarga(await chamar('/api/treino/carga', g ? { grupo: g } : {}));
    } catch (e) { status(e.message, true); }
  }
  function desenharGrafico(dias) {
    const W = 560; // o viewBox é 560 x 200
    const esq = 40;
    const base = 176;
    const topo = 12;
    const maior = Math.max(...dias.map((d) => d.ua), 0);
    const passo = maior <= 500 ? 100 : maior <= 1500 ? 250 : maior <= 4000 ? 500 : 1000;
    const max = Math.max(passo, Math.ceil(maior / passo) * passo);
    const largura = (W - esq - 6) / dias.length;
    const filhos = [
      svg('line', { class: 'eixo', x1: esq, y1: base, x2: W - 4, y2: base }),
      svg('text', { class: 'rotulo-eixo', x: esq - 6, y: base, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, '0'),
      svg('text', { class: 'rotulo-eixo', x: esq - 6, y: topo + 4, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, String(max)),
      svg('line', { class: 'eixo', x1: esq, y1: topo, x2: W - 4, y2: topo, 'stroke-dasharray': '3 4' }),
    ];
    dias.forEach((d, i) => {
      const alt = d.ua ? Math.max(2, ((base - topo) * d.ua) / max) : 0;
      const x = esq + i * largura + largura * 0.15;
      if (alt) {
        const r = svg('rect', { class: `barra${i === dias.length - 1 ? ' hoje' : ''}`, x: x.toFixed(1), y: (base - alt).toFixed(1), width: (largura * 0.7).toFixed(1), height: alt.toFixed(1), rx: 2 });
        r.append(svg('title', {}, `${dataBr(d.dia)}: ${d.ua} UA`));
        filhos.push(r);
      }
      if (i % 7 === 0 || i === dias.length - 1) filhos.push(svg('text', { class: 'rotulo-eixo', x: (x + largura * 0.35).toFixed(1), y: base + 16, 'text-anchor': 'middle' }, i === dias.length - 1 ? 'hoje' : dataBr(d.dia).slice(0, 5)));
    });
    $('carga-grafico').replaceChildren(...filhos);
  }
  function numero(rotulo, valor, classe = '') { return h('div', {}, h('dt', { texto: rotulo }), h('dd', { class: classe, texto: valor })); }
  function mostrarCarga(d) {
    est.carga = d;
    const nomes = d.grupos.map((g) => g.grupo);
    if (!nomes.includes(d.grupo)) nomes.unshift(d.grupo);
    const sel = $('carga-grupo');
    sel.replaceChildren(...nomes.map((n) => h('option', { value: n, texto: n })));
    sel.value = d.grupo;
    $('lista-grupos').replaceChildren(...d.grupos.map((g) => h('option', { value: g.grupo })));
    $('carga-vazio').hidden = d.total > 0;
    $('carga-conteudo').hidden = !d.total;
    desenharGrafico(d.dias);
    const c = d.carga;
    const corAcwr = !c || c.acwr === null || c.comBase === false ? '' : c.acwr > 1.5 ? 'vermelho' : c.acwr > 1.3 ? 'amarelo' : c.acwr >= 0.8 ? 'verde' : '';
    $('carga-numeros').replaceChildren(
      numero('Últimos 7 dias (aguda)', c ? `${c.aguda} UA` : '—'),
      numero('Média semanal de 4 semanas (crônica)', c ? `${c.cronica} UA` : '—'),
      // sem 3 semanas de registros o ACWR sai alto sem significar nada (src/futebol.js): mostra "—", não um número que assusta
      numero(`ACWR (aguda/crônica)${c && c.comBase === false ? ' — precisa de 3 semanas de registros' : ''}`, c && c.acwr !== null && c.comBase !== false ? virgula(c.acwr) : '—', corAcwr),
      numero('Monotonia', c && c.monotonia !== null ? virgula(c.monotonia) : '—', c && c.monotonia !== null && c.monotonia > 2 ? 'amarelo' : ''));
    $('carga-leitura').replaceChildren(...(c ? c.leitura : ['Nenhum treino nos últimos 28 dias.']).map((l) => h('li', { texto: l })));
    $('carga-lista').replaceChildren(...d.sessoes.map((s) => h('li', { class: 'carga-item' },
      h('div', { class: 'info' },
        h('div', { class: 'linha1', texto: `${dataBr(s.data)} · ${s.minutos} min · PSE ${virgula(s.pse)} · ${Math.round(s.pse * s.minutos)} UA` }),
        h('div', { class: 'linha2', texto: [s.titulo, s.nota].filter(Boolean).join(' — ') || s.grupo })),
      botao('Apagar', () => apagarTreino(s), 'botao pequeno perigo'))));
    if (d.aviso) status(d.aviso, true);
    mostrarVista('carga');
    carregarProgresso();
  }
  async function carregarProgresso() {
    let d;
    try { d = await chamar('/api/treino/progresso'); } catch { return; }
    const nomes = Object.keys(d.exercicios || {});
    $('progresso').hidden = !nomes.length;
    $('progresso-lista').replaceChildren(...nomes.map((n) => {
      const x = d.exercicios[n];
      return h('li', { class: 'carga-item' }, h('div', { class: 'info' },
        h('div', { class: 'linha1', texto: n }),
        h('div', { class: 'linha2', texto: `Última vez (${dataBr(x.ultima.data)}): ${x.ultima.series.map((s) => `${s.kg ? `${virgula(s.kg)} kg × ` : ''}${s.reps}`).join(', ')}${x.melhor ? ` · melhor: ${virgula(x.melhor.kg)} kg × ${x.melhor.reps} (1RM estimado ${virgula(x.melhor.rm)} kg)` : ''}` })));
    }));
  }
  async function apagarTreino(s) {
    const { valor } = await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = `Apagar do registro o treino de ${dataBr(s.data)} (${s.minutos} min, PSE ${virgula(s.pse)})?`; } });
    if (valor !== 'sim') return;
    try { mostrarCarga(await chamar('/api/treino/apagar', { id: s.id })); status('Apagado do registro.'); } catch (e) { status(e.message, true); }
  }
  $('btn-carga').addEventListener('click', () => abrirCarga());
  $('carga-grupo').addEventListener('change', (e) => { est.grupo = e.target.value; salvar(); abrirCarga(e.target.value); });
  $('btn-fechar-carga').addEventListener('click', voltarAoTreino);
  $('btn-anotar').addEventListener('click', () => { prepararFim({ manual: true }); mostrarVista('fim'); });

  // ---------------------------------------------------------------------------
  // A IA (o chat do site, com o treino aberto junto; o servidor confere o treino de novo)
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
    li.append(h('strong', { texto: 'A IA pede a sua permissão' }), h('pre', { texto: String(ev.texto || '') }),
      h('div', { class: 'botoes' }, botao('Permitir', () => responder('s'), 'botao pequeno primario'), botao('Não permitir', () => responder('n'))));
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
  }
  function cartaoProposta(sessao) {
    let v;
    try { v = N.validarSessao(sessao); } catch { return; }
    const li = h('li', { class: 'ia-proposta' },
      h('strong', { texto: 'O treinador montou um treino' }),
      h('p', { texto: `${v.titulo} — ${v.tipo === 'academia' ? `${v.exercicios.length} exercícios, uns` : `${v.blocos.length} blocos,`} ${N.formatarTempo(v.total)}` }),
      h('div', { class: 'botoes' }, botao('Usar este treino', async () => {
        if ((est.aoVivo && !est.aoVivo.fimEm) || (est.ac && !est.ac.fimEm)) {
          const { valor } = await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = 'Há um treino em andamento. Trocar por este? (o tempo do atual se perde)'; } });
          if (valor !== 'sim') return;
        }
        if (usarSessao(v) && window.matchMedia('(max-width: 899px)').matches) abrirIA(false);
      }, 'botao pequeno primario')));
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
  }
  function contextoDoTreino() {
    if (!est.sessao) return {};
    const ctx = { sessao: est.sessao };
    if (est.ac && !est.ac.fimEm && ehAcademia()) {
      const p = passosAc()[est.ac.i];
      const e = est.sessao.exercicios[p.ex];
      ctx.andamento = { ex: p.ex, serie: p.tipo === 'serie' || p.troca ? p.serie : Math.min(p.serie + 1, e.series), descanso: p.tipo === 'descanso' };
    } else if (est.aoVivo && !est.aoVivo.fimEm) {
      const p = N.posicao(linha(), decorrido());
      ctx.andamento = { bloco: p.segmento.bloco, decorrido: Math.round(p.decorrido), pausado: !rodando() };
    }
    return ctx;
  }
  async function pedirIA(pedido) {
    pedido = String(pedido || '').trim();
    if (!pedido || est.iaOcupada) return;
    if (!api) { msg('erro', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code treino).'); return; }
    marcarIA(true);
    msg('voce', pedido);
    const st = msg('status', 'O treinador está pensando…');
    let resposta = '';
    let li = null;
    let ultimo = 0;
    const mostrar = (final) => {
      if (!resposta) return;
      const t = Date.now();
      if (!final && t - ultimo < 250) return;
      ultimo = t;
      const novo = msg('ia', resposta);
      if (li) li.replaceWith(novo); else iaLista.append(novo);
      li = novo;
    };
    try {
      const res = await api('/api/conversa', { texto: pedido, treino: contextoDoTreino() });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro || `HTTP ${res.status}`); }
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { resposta += ev.texto || ''; mostrar(false); } else if (ev.tipo === 'ferramenta') st.textContent = ev.nome === 'futebol' ? 'Usando o treinador…' : `Usando: ${ev.nome}`;
        else if (ev.tipo === 'pergunta') cartaoPergunta(ev);
        else if (ev.tipo === 'treino' && ev.sessao) cartaoProposta(ev.sessao);
        else if (ev.tipo === 'resposta') { if (ev.texto) resposta = ev.texto; if (ev.interrompido) resposta = `${resposta}\n\n(parado)`; } else if (ev.tipo === 'erro') {
          msg('erro', ev.chave ? G.FALTA_CHAVE : (ev.texto || 'Erro.'));
        }
      }
      mostrar(true);
      st.remove();
    } catch (e) { st.remove(); msg('erro', `Não deu: ${e.message}`); } finally { marcarIA(false); }
  }
  $('ia-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (est.iaOcupada) { chamar('/api/parar').catch(() => {}); return; }
    const t = $('ia-texto').value;
    $('ia-texto').value = '';
    pedirIA(t);
  });
  $('ia-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('ia-form').requestSubmit(); } });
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
  carregarGuardado();
  desenharBotoesSom();
  carregarOpcoes();
  if (!api) status('Abra esta página pelo endereço que o terminal mostrou (gemini-code treino): montar pelo treinador e anotar a carga precisam dele.', true);
  if (est.sessao) desenharPlano();
  if (est.aoVivo && !est.aoVivo.fimEm && N.posicao(linha(), decorrido()).fim) terminar({ silencioso: true }); // acabou com a página fechada
  if ((est.aoVivo && est.aoVivo.fimEm) || (est.ac && est.ac.fimEm)) { prepararFim(); mostrarVista('fim'); } else mostrarVista(vistaDeVolta());
  if (est.aoVivo && !est.aoVivo.fimEm && rodando()) manterTelaAcesa(true);
  if (est.ac && !est.ac.fimEm) { manterTelaAcesa(true); desenharAcademia(); }
  if (ehAcademia()) buscarSugestoes();

  window.__treino = Object.freeze({
    est, tique, usarSessao, comecar, terminar, linha, decorrido, abrirCarga, pedirIA,
    comecarAcademia, fizSerie, tiqueAcademia, passosAc, terminarAcademia,
    /** Só para os testes: adianta o relógio. */
    avancar(segundos) { est.desvio += Number(segundos) * 1000; tique(); },
  });
})();
