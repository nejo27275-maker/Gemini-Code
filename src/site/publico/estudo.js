/* estudo.js (v0.87.0) — a página do modo de estudo do gemini-code:
 *  - os cartões (flashcards) com revisão espaçada: baralhos, cartões, colar vários, importar e exportar; a revisão
 *    vira o cartão (espaço) e anota errei, difícil ou acertei (1, 2, 3) nas caixas de Leitner do núcleo;
 *  - o quiz: dos próprios cartões (sem IA) ou o que o tutor montar, com a correção e a explicação de cada pergunta;
 *  - o foco (pomodoro) pelo relógio do aparelho: segundo plano e recarregar não perdem o tempo, e cada parte para no
 *    fim (a pessoa toca para seguir), para um cronômetro esquecido não contar horas de foco;
 *  - o progresso: a sequência de dias, os últimos 14 dias, o plano até a prova (as datas saem do núcleo) e os quizzes;
 *  - o tutor: o chat do site com o modo de estudo ligado (o nível, a matéria e o que está aberto vão junto); os
 *    cartões, o quiz e o plano que ele fizer aparecem aqui com "Guardar" ou "Fazer".
 * Tudo fica neste navegador (localStorage, a mesma chave do "Guardar" do chat) e passa pelo EstudoNucleo ao ler. A
 * página é montada elemento por elemento (textContent); o que vem da IA passa pelo Markdown seguro do comum.js. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const N = window.EstudoNucleo;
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
  const botao = (texto, onclick, classe = 'botao pequeno', extra = {}) => h('button', { class: classe, type: 'button', texto, onclick, ...extra });
  const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const maiuscula = (t) => { const s = String(t || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const mudar = (id, texto) => { const el = $(id); if (el.textContent !== texto) el.textContent = texto; };
  const LETRAS = 'ABCDE';

  const CHAVE = N.CHAVE_LOCAL; // os baralhos, os dias, o plano... (o "Guardar" do chat grava aqui também)
  const CHAVE_FOCO = `${CHAVE}-foco`; // o cronômetro em andamento
  const CHAVE_QUIZ = `${CHAVE}-quiz`; // o quiz pela metade
  const CHAVE_PREF = `${CHAVE}-pref`; // a aba e o som
  const CHAVE_ESTRAGADO = `${CHAVE}-estragado`; // a cópia do que não abriu (nunca gravamos por cima sem guardar antes)
  const POR_PAGINA = 200;
  const MAX_FILA = 200;
  const MAX_VOLTAS = 3; // um cartão errado volta no fim da mesma revisão até 3 vezes
  const TITULO = document.title;
  const ROTULO_FASE = Object.freeze({ foco: 'Foco', pausa: 'Pausa', longa: 'Pausa longa' });
  const VISTAS = Object.freeze({ lista: 'vista-lista', baralho: 'vista-baralho', revisao: 'vista-revisao', fim: 'vista-fim-revisao' });

  function focoVazio() { return { rodandoDesde: null, acumulado: 0, fimDaFase: null, creditado: 0, pulado: 0 }; }

  const est = {
    estado: N.validarEstado(null).estado,
    estragado: false, // o guardado não abriu e a cópia não coube: nada é gravado até a pessoa baixar o que havia
    bruto: null,
    aba: 'cartoes',
    vista: 'lista',
    aberto: null, // o baralho aberto
    editando: null, // o cartão em edição
    editandoPlano: false,
    mostrar: POR_PAGINA,
    busca: '', // v0.91.0: o que a pessoa procura nos cartões do baralho aberto
    rev: null, // a revisão em andamento: { fila: [{ b, c }], i, revelado, feitos, acertos, erros, voltas, vistos, pendentes, desfazer, baralho, pratica }
    fimRev: null, // o fim da revisão (e a revisão, em .rev, para o "Desfazer a última nota")
    quiz: null, // o quiz em andamento: { q, respostas, i, respondida }
    vistaQuiz: 'inicio',
    ultimoQuiz: null, // { q, r } do último quiz terminado (o resultado e o contexto do tutor)
    proposto: null, // o quiz que o tutor fez e ainda não foi feito
    foco: focoVazio(),
    som: true,
    iaOcupada: false,
    desvio: 0, // só nos testes (__estudo.avancar): o relógio adiantado
    sons: 0,
  };

  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  function anunciar(texto) { $('anuncio').textContent = texto; }
  function focarTitulo(id) {
    const el = $(id);
    if (!el) return;
    el.tabIndex = -1;
    el.focus();
  }
  const agora = () => Date.now() + est.desvio;
  const hoje = () => N.diaLocal(new Date(agora()));
  /** "amanhã", "qui 10/12 (em 7 dias)" */
  function quando(dia) {
    const n = N.diasEntre(hoje(), dia);
    if (n <= 0) return 'hoje';
    return n === 1 ? 'amanhã' : `${N.diaCurto(dia)} (em ${n} dias)`;
  }
  const chaveDe = (c) => `${N.linha(c.frente, 200).toLowerCase()}\n${N.linha(c.verso, 200).toLowerCase()}`;

  // ---------------------------------------------------------------------------
  // Guardar no navegador
  // ---------------------------------------------------------------------------
  function carregar() {
    let bruto;
    try { bruto = localStorage.getItem(CHAVE); } catch { bruto = null; }
    const r = N.lerGuardado(bruto, { hoje: hoje() });
    est.estado = r.estado;
    est.estragado = false;
    est.bruto = null;
    if (r.estragado && bruto) {
      let copiou;
      try { localStorage.setItem(CHAVE_ESTRAGADO, bruto); copiou = true; } catch { copiou = false; }
      if (copiou) status('O que estava guardado neste navegador não abriu (estragado ou de outra versão): guardei uma cópia à parte e comecei do zero. Para não perder, toque em "Baixar a cópia".', true);
      else {
        est.estragado = true;
        est.bruto = bruto;
        status('O que estava guardado neste navegador não abriu. Para não perder, nada é gravado por cima: toque em Exportar para baixar uma cópia do que havia.', true);
      }
    } else if (r.descartados) status(`${pl(r.descartados, 'baralho estragado ficou', 'baralhos estragados ficaram')} de fora.`, true);
  }
  function salvar() {
    if (est.estragado) {
      status('Nada foi guardado: o que estava neste navegador não abriu. Toque em Exportar para baixar uma cópia; depois disso, o que você fizer fica guardado.', true);
      return false;
    }
    try {
      localStorage.setItem(CHAVE, JSON.stringify(est.estado));
      return true;
    } catch {
      status('Não deu para guardar neste navegador (sem espaço?). Exporte os seus cartões para não perder.', true);
      return false;
    }
  }
  function carregarPref() {
    try {
      const x = JSON.parse(localStorage.getItem(CHAVE_PREF) || 'null');
      if (x && typeof x === 'object') {
        if (typeof x.som === 'boolean') est.som = x.som;
        if (N.ABAS.includes(x.aba)) est.aba = x.aba;
      }
    } catch { /* sem preferências */ }
    $('foco-som').checked = est.som;
  }
  function salvarPref() {
    try { localStorage.setItem(CHAVE_PREF, JSON.stringify({ som: est.som, aba: est.aba })); } catch { /* sem armazenamento */ }
  }
  function carregarFoco() {
    est.foco = focoVazio();
    try {
      const x = JSON.parse(localStorage.getItem(CHAVE_FOCO) || 'null');
      if (!x || typeof x !== 'object') return;
      const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : 0);
      const f = focoVazio();
      f.acumulado = num(x.acumulado, 1e7);
      f.creditado = Math.floor(num(x.creditado, 1e6));
      f.pulado = num(x.pulado, 1e7);
      if (typeof x.rodandoDesde === 'number' && Number.isFinite(x.rodandoDesde) && x.rodandoDesde <= agora() + 60000
        && typeof x.fimDaFase === 'number' && Number.isFinite(x.fimDaFase) && x.fimDaFase > f.acumulado && x.fimDaFase <= 1e7) {
        f.rodandoDesde = Math.min(x.rodandoDesde, agora());
        f.fimDaFase = x.fimDaFase;
      }
      est.foco = f;
    } catch { est.foco = focoVazio(); }
  }
  function salvarFoco() {
    try { localStorage.setItem(CHAVE_FOCO, JSON.stringify(est.foco)); } catch { /* sem armazenamento: segue em memória */ }
  }
  function carregarQuiz() {
    est.quiz = null;
    try {
      const x = JSON.parse(localStorage.getItem(CHAVE_QUIZ) || 'null');
      if (!x || typeof x !== 'object') return;
      const q = N.validarQuiz(x.q);
      const resp = Array.isArray(x.respostas) ? x.respostas : [];
      const respostas = q.perguntas.map((p, i) => (Number.isInteger(resp[i]) && resp[i] >= 0 && resp[i] < p.opcoes.length ? resp[i] : null));
      const i = Number.isInteger(x.i) ? Math.min(Math.max(0, x.i), q.perguntas.length - 1) : 0;
      est.quiz = { q, respostas, i, respondida: respostas[i] !== null };
    } catch { est.quiz = null; }
  }
  function salvarQuiz() {
    try {
      if (est.quiz) localStorage.setItem(CHAVE_QUIZ, JSON.stringify(est.quiz)); else localStorage.removeItem(CHAVE_QUIZ);
    } catch { /* sem armazenamento */ }
  }

  const baralhoPorId = (id) => est.estado.baralhos.find((b) => b.id === id) || null;
  const totalDeCartoes = () => est.estado.baralhos.reduce((s, b) => s + b.cartoes.length, 0);
  function trocarBaralho(id, fn) { est.estado = { ...est.estado, baralhos: est.estado.baralhos.map((b) => (b.id === id ? fn(b) : b)) }; }
  /** Os cartões novos que ainda cabem hoje (no máximo NOVOS_POR_DIA por dia, somando todos os baralhos). */
  function novosPermitidos() {
    const d = est.estado.dias[hoje()];
    return Math.max(0, N.NOVOS_POR_DIA - (d ? d.novos : 0));
  }
  const podeQuiz = (b) => new Set(b.cartoes.map((c) => N.linha(c.verso, 201).toLowerCase())).size >= 2;

  /**
   * Guarda cartões (do tutor, colados, de um arquivo) no baralho de mesmo nome ou num novo. `salvo` diz se ficou
   * guardado no navegador: sem espaço (ou com o guardado estragado), os cartões ficam só na página e salvar() já avisou
   * (quem chama não escreve "Guardei" por cima do aviso).
   */
  function guardar(baralho) {
    let r;
    try { r = N.guardarBaralho(est.estado, baralho, { hoje: hoje() }); } catch (e) { return { erro: maiuscula(e.message) + '.' }; }
    const estado = { ...r.estado };
    delete estado.aberto;
    est.estado = estado;
    return { ...r, salvo: salvar() };
  }
  function textoGuardado(r) {
    return `Guardei ${pl(r.novos, 'cartão novo', 'cartões novos')} em "${r.nome}"`
      + `${r.repetidos ? ` (${pl(r.repetidos, 'já estava', 'já estavam')} lá)` : ''}`
      + `${r.cortados ? `; ${pl(r.cortados, 'não coube', 'não couberam')} (o limite de cartões)` : ''}.`;
  }

  // ---------------------------------------------------------------------------
  // As abas
  // ---------------------------------------------------------------------------
  // v0.92.0: a voz da revisão (declarada antes de tudo que pode chamar pararDitado/pararDeOuvir): o reconhecimento em
  // andamento, se o microfone está sendo pedido, e a fala do cartão (ímpar = falando; cada fala nova soma)
  let ditado = null;
  let preparandoDitado = false;
  let falaDoCartao = 0;
  function trocarAba(qual) {
    if (!N.ABAS.includes(qual)) qual = 'cartoes';
    if (qual !== est.aba) { pararDitado(); pararDeOuvir(); } // o microfone e a voz não continuam em outra aba
    est.aba = qual;
    for (const a of N.ABAS) {
      $(`aba-${a}`).setAttribute('aria-selected', String(a === qual));
      $(`painel-${a}`).hidden = a !== qual;
    }
    salvarPref();
    redesenhar();
  }
  function redesenhar() {
    desenharSubtitulo();
    if (est.aba === 'cartoes') desenharCartoes();
    else if (est.aba === 'quiz') desenharQuiz();
    else if (est.aba === 'foco') desenharFoco();
    else desenharProgresso();
  }
  for (const a of N.ABAS) $(`aba-${a}`).addEventListener('click', () => trocarAba(a));
  // as setas andam entre as abas (como num app)
  document.querySelector('.abas').addEventListener('keydown', (e) => {
    const i = N.ABAS.indexOf(est.aba);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: N.ABAS.length - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault();
    const a = N.ABAS[(j + N.ABAS.length) % N.ABAS.length];
    trocarAba(a);
    $(`aba-${a}`).focus();
  });

  function desenharSubtitulo() {
    const n = N.NIVEIS[N.nivelValido(est.estado.nivel)];
    mudar('subtitulo', `${n.rotulo}${est.estado.materia ? ` · ${est.estado.materia}` : ''}`);
  }

  // ---------------------------------------------------------------------------
  // Os cartões: a lista dos baralhos e o "Hoje"
  // ---------------------------------------------------------------------------
  function mostrarVista(v) {
    if (v !== 'revisao') { pararDitado(); pararDeOuvir(); } // fora da revisão, o microfone e a voz do cartão param
    est.vista = v;
    for (const [k, id] of Object.entries(VISTAS)) $(id).hidden = k !== v;
    desenharCartoes();
  }
  function desenharCartoes() {
    if (est.vista === 'baralho') desenharBaralho();
    else if (est.vista === 'revisao') desenharRevisao();
    else if (est.vista === 'fim') desenharFimRevisao();
    else desenharLista();
  }
  function itemBaralho(b, dia, restam) {
    const k = N.contagem(b, { hoje: dia });
    const paraHoje = k.vencidos + Math.min(k.novos, restam);
    const numeros = [pl(k.total, 'cartão', 'cartões')];
    if (k.vencidos) numeros.push(`${k.vencidos} para revisar`);
    if (k.novos) numeros.push(pl(k.novos, 'novo', 'novos'));
    if (k.dominados) numeros.push(pl(k.dominados, 'dominado', 'dominados'));
    const nome = h('span', { class: 'baralho-nome', texto: b.nome });
    if (paraHoje) nome.append(' ', h('span', { class: 'selo', texto: `${paraHoje} hoje` }));
    return h('li', { class: 'baralho' },
      h('div', { class: 'baralho-info' }, nome, h('span', { class: 'baralho-numeros', texto: `${b.materia ? `${b.materia} · ` : ''}${numeros.join(' · ')}` })),
      h('div', { class: 'botoes' },
        paraHoje ? botao(`Revisar (${paraHoje})`, () => comecarRevisao(b.id), 'botao pequeno primario', { 'aria-label': `Revisar (${paraHoje}): ${b.nome}` }) : null,
        botao('Abrir', () => abrirBaralho(b.id), 'botao pequeno', { 'aria-label': `Abrir: ${b.nome}` })));
  }
  function desenharLista() {
    const dia = hoje();
    const bs = est.estado.baralhos;
    $('lista-vazia').hidden = bs.length > 0;
    const restam = novosPermitidos();
    $('baralhos').replaceChildren(...bs.map((b) => itemBaralho(b, dia, restam)));
    desenharHoje();
    desenharCopia();
  }
  const rotuloTarefa = (t) => `${N.ROTULO_TAREFA[t.tipo]}${t.assunto ? `: ${t.assunto}` : ''} (${t.minutos} min)`;
  function planoHoje() {
    if (!est.estado.plano) return null;
    try { return N.planoDoDia(est.estado.plano, hoje()); } catch { return null; }
  }
  function textoDoPlanoHoje(pd) {
    if (!pd) return '';
    if (pd.situacao === 'prova') return 'Hoje é o dia da prova: só uma olhada leve nos cartões. Boa prova!';
    if (pd.situacao === 'passou') return `A prova do plano (${N.diaCurto(pd.plano.prova)}) já passou. Faça um plano novo em Progresso.`;
    if (pd.situacao !== 'hoje') return '';
    const faltam = pd.faltam === 1 ? 'a prova é amanhã' : `faltam ${pd.faltam} dias para a prova`;
    return `Plano de hoje (${faltam}): ${pd.tarefas.map(rotuloTarefa).join('; ')}.`;
  }
  function desenharHoje() {
    const dia = hoje();
    const restam = novosPermitidos();
    let vencidos = 0;
    let novosTotal = 0;
    let total = 0;
    let proximo = null;
    for (const b of est.estado.baralhos) {
      const k = N.contagem(b, { hoje: dia });
      vencidos += k.vencidos;
      novosTotal += k.novos;
      total += k.total;
      if (k.proximo && (!proximo || k.proximo < proximo)) proximo = k.proximo;
    }
    const novos = Math.min(novosTotal, restam);
    const d = est.estado.dias[dia] || N.validarDia({});
    const seq = N.sequencia(est.estado.dias, dia);
    const partes = [];
    if (!total) partes.push('Crie um baralho (ou peça ao tutor) para começar a revisar.');
    else if (vencidos + novos) partes.push(`Para hoje: ${pl(vencidos + novos, 'cartão', 'cartões')}${vencidos && novos ? ` (${vencidos} para revisar e ${pl(novos, 'novo', 'novos')})` : ''}.`);
    else partes.push(proximo ? `Tudo revisado! O próximo cartão volta ${quando(proximo)}.` : 'Tudo revisado por hoje!');
    if (novosTotal > novos && !restam) partes.push(`Os cartões novos de hoje já foram (${N.NOVOS_POR_DIA} por dia): amanhã vêm mais.`);
    if (d.cartoes || d.foco) partes.push(`Hoje: ${pl(d.cartoes, 'cartão revisado', 'cartões revisados')}${d.foco ? `, ${d.foco} min de foco` : ''}.`);
    if (seq) partes.push(`${pl(seq, 'dia seguido', 'dias seguidos')} estudando.`);
    mudar('hoje-resumo', partes.join(' '));
    const b = $('btn-revisar-tudo');
    b.hidden = !(vencidos + novos);
    mudar('btn-revisar-tudo', `Revisar agora (${vencidos + novos})`);
    const tp = textoDoPlanoHoje(planoHoje());
    $('hoje-plano').hidden = !tp;
    mudar('hoje-plano', tp);
  }

  // ---------------------------------------------------------------------------
  // Um baralho: os cartões, escrever, colar, editar e apagar
  // ---------------------------------------------------------------------------
  /** Sem a busca nos cartões (o campo vazio e a lista inteira de novo). */
  function semBusca() {
    est.busca = '';
    $('busca-cartoes').value = '';
  }
  function abrirBaralho(id) {
    if (!baralhoPorId(id)) return;
    est.aberto = id;
    est.mostrar = POR_PAGINA;
    semBusca();
    limparFormCartao();
    mostrarVista('baralho');
    focarTitulo('bar-nome');
  }
  function desenharBaralho() {
    const b = baralhoPorId(est.aberto);
    if (!b) { est.aberto = null; mostrarVista('lista'); return; }
    const dia = hoje();
    const k = N.contagem(b, { hoje: dia });
    const paraHoje = k.vencidos + Math.min(k.novos, novosPermitidos());
    mudar('bar-nome', b.nome);
    const meta = [];
    if (b.materia) meta.push(b.materia);
    meta.push(pl(k.total, 'cartão', 'cartões'));
    if (k.vencidos) meta.push(`${k.vencidos} para revisar hoje`);
    if (k.novos) meta.push(pl(k.novos, 'novo', 'novos'));
    if (k.dominados) meta.push(pl(k.dominados, 'dominado', 'dominados'));
    if (!paraHoje && k.proximo) meta.push(`o próximo volta ${quando(k.proximo)}`);
    mudar('bar-meta', meta.join(' · '));
    const rev = $('btn-revisar');
    mudar('btn-revisar', paraHoje ? `Revisar (${paraHoje})` : 'Praticar todos');
    rev.title = paraHoje ? '' : 'Nada vence hoje: um treino com todos os cartões, sem mudar quando cada um volta';
    rev.disabled = !k.total;
    // v0.91.0: treinar só os que a pessoa mais erra (só treino: a agenda deles não muda)
    const dificeis = N.filaDosDificeis(b);
    $('btn-dificeis').hidden = !dificeis.length;
    if (dificeis.length) mudar('btn-dificeis', `Treinar os que mais erro (${dificeis.length})`);
    $('btn-quiz-baralho').disabled = !podeQuiz(b);
    $('cartoes-vazio').hidden = b.cartoes.length > 0;
    // v0.91.0: procurar nos cartões (aparece a partir de 2 cartões; sem acento e sem maiúscula)
    $('busca-caixa').hidden = b.cartoes.length < 2 && !est.busca;
    const achados = est.busca ? N.buscarCartoes(b, est.busca) : b.cartoes;
    const termos = N.termosDaBusca(est.busca);
    mudar('busca-resultado', !termos.length ? ''
      : achados.length ? `${pl(achados.length, 'cartão tem', 'cartões têm')} “${N.linha(est.busca, 60)}” (de ${b.cartoes.length}).`
        : `Nenhum cartão tem “${N.linha(est.busca, 60)}”.`);
    // os mais novos primeiro: o cartão que a pessoa acabou de escrever aparece em cima
    const lista = achados.slice().reverse();
    $('lista-cartoes').replaceChildren(...lista.slice(0, est.mostrar).map((c) => itemCartao(c, dia)));
    const resto = lista.length - est.mostrar;
    $('btn-mais-cartoes').hidden = resto <= 0;
    if (resto > 0) mudar('btn-mais-cartoes', `Mostrar mais (${resto})`);
  }
  function itemCartao(c, dia) {
    const meta = [];
    if (!(c.caixa > 0)) meta.push('novo');
    else meta.push(c.proxima <= dia ? 'para revisar hoje' : `volta ${quando(c.proxima)}`);
    if (c.caixa >= N.DOMINADO) meta.push('dominado');
    if (c.acertos || c.erros) meta.push(`${pl(c.acertos, 'acerto', 'acertos')}, ${pl(c.erros, 'erro', 'erros')}`);
    const curta = N.linha(c.frente, 60);
    // v0.91.0: o que a busca achou fica marcado (<mark>, montado pedaço por pedaço com textContent)
    const comMarcas = (classe, texto) => (est.busca
      ? h('p', { class: classe }, ...N.trechosDaBusca(texto, est.busca).map((t) => (t.achou ? h('mark', { texto: t.texto }) : t.texto)))
      : h('p', { class: classe, texto }));
    return h('li', { class: 'ci' },
      h('div', { class: 'ci-texto' },
        comMarcas('ci-frente', c.frente),
        comMarcas('ci-verso', c.verso),
        h('p', { class: 'ci-meta', texto: meta.join(' · ') })),
      h('div', { class: 'ci-acoes' },
        botao('Editar', () => editarCartao(c.id), 'botao pequeno', { 'aria-label': `Editar: ${curta}` }),
        botao('Apagar', () => apagarCartao(c.id), 'botao pequeno perigo', { 'aria-label': `Apagar: ${curta}` })));
  }
  function erroCartao(t) { $('cartao-erro').textContent = t || ''; $('cartao-erro').hidden = !t; }
  function limparFormCartao() {
    est.editando = null;
    $('novo-frente').value = '';
    $('novo-verso').value = '';
    mudar('t-form-cartao', 'Novo cartão');
    mudar('btn-salvar-cartao', 'Adicionar');
    $('btn-cancelar-edicao').hidden = true;
    erroCartao('');
  }
  function editarCartao(id) {
    const b = baralhoPorId(est.aberto);
    const c = b && b.cartoes.find((x) => x.id === id);
    if (!c) return;
    est.editando = id;
    $('novo-frente').value = c.frente;
    $('novo-verso').value = c.verso;
    mudar('t-form-cartao', 'Editar o cartão');
    mudar('btn-salvar-cartao', 'Salvar');
    $('btn-cancelar-edicao').hidden = false;
    erroCartao('');
    $('form-cartao').scrollIntoView({ block: 'nearest' });
    $('novo-frente').focus();
  }
  async function apagarCartao(id) {
    const b = baralhoPorId(est.aberto);
    const c = b && b.cartoes.find((x) => x.id === id);
    if (!c) return;
    if (!(await confirmar(`Apagar o cartão "${N.linha(c.frente, 80)}"?`, 'Apagar'))) return;
    trocarBaralho(b.id, (x) => ({ ...x, cartoes: x.cartoes.filter((y) => y.id !== id) }));
    if (est.editando === id) limparFormCartao();
    salvar();
    desenharBaralho();
    anunciar('Cartão apagado.');
    focarTitulo('bar-nome');
  }
  $('form-cartao').addEventListener('submit', (e) => {
    e.preventDefault();
    const b = baralhoPorId(est.aberto);
    if (!b) return;
    erroCartao('');
    let c;
    try {
      c = N.validarCartao({ frente: $('novo-frente').value, verso: $('novo-verso').value }, 0, hoje());
    } catch (err) {
      erroCartao(`${maiuscula(String(err.message).replace(/^cartão 1: /, ''))}.`);
      ($('novo-frente').value.trim() ? $('novo-verso') : $('novo-frente')).focus();
      return;
    }
    const k = chaveDe(c);
    if (b.cartoes.some((x) => x.id !== est.editando && chaveDe(x) === k)) { erroCartao('Este cartão já está no baralho.'); return; }
    if (est.editando) {
      const id = est.editando;
      trocarBaralho(b.id, (x) => ({ ...x, cartoes: x.cartoes.map((y) => (y.id === id ? { ...y, frente: c.frente, verso: c.verso } : y)) }));
      anunciar('Cartão alterado.');
    } else {
      if (b.cartoes.length >= N.LIMITES.cartoesPorBaralho) { erroCartao(`No máximo ${N.LIMITES.cartoesPorBaralho} cartões num baralho: crie outro baralho.`); return; }
      if (totalDeCartoes() >= N.LIMITES.cartoesNoTotal) { erroCartao(`No máximo ${N.LIMITES.cartoesNoTotal} cartões no total: apague alguns antes.`); return; }
      const novo = { id: N.novoId('c'), frente: c.frente, verso: c.verso, caixa: 0, proxima: hoje(), acertos: 0, erros: 0 };
      trocarBaralho(b.id, (x) => ({ ...x, cartoes: [...x.cartoes, novo] }));
      anunciar('Cartão adicionado.');
      semBusca(); // v0.91.0: o cartão novo aparece em cima, mesmo que a busca aberta não ache ele
    }
    salvar();
    limparFormCartao();
    desenharBaralho();
    $('novo-frente').focus();
  });
  $('btn-cancelar-edicao').addEventListener('click', () => { limparFormCartao(); $('novo-frente').focus(); });
  $('btn-colar').addEventListener('click', () => {
    const b = baralhoPorId(est.aberto);
    if (!b) return;
    erroCartao('');
    const { cartoes, ignoradas } = N.lerCartoesDeTexto($('colar-texto').value);
    if (!cartoes.length) {
      erroCartao(ignoradas ? 'Nenhuma linha tinha "pergunta ; resposta" (use ; tab | ou dois-pontos entre as duas).' : 'Cole as linhas dos cartões primeiro.');
      $('colar-texto').focus();
      return;
    }
    const r = guardar({ nome: b.nome, cartoes: cartoes.slice(0, N.LIMITES.cartoesPorBaralho) });
    if (r.erro) { erroCartao(r.erro); return; }
    $('colar-texto').value = '';
    if (r.novos) semBusca(); // os colados aparecem em cima, como um cartão novo (guardados ou só na página)
    const fora = cartoes.length - Math.min(cartoes.length, N.LIMITES.cartoesPorBaralho) + r.cortados;
    if (r.salvo) status(`${textoGuardado({ ...r, cortados: fora }).replace(/\.$/, '')}${ignoradas ? `; ${pl(ignoradas, 'linha ficou', 'linhas ficaram')} de fora (sem separador)` : ''}.`);
    desenharBaralho();
  });
  $('btn-mais-cartoes').addEventListener('click', () => { est.mostrar += POR_PAGINA; desenharBaralho(); });
  $('btn-fechar-baralho').addEventListener('click', () => { est.aberto = null; mostrarVista('lista'); focarTitulo('t-hoje'); });
  $('btn-revisar').addEventListener('click', () => {
    const b = baralhoPorId(est.aberto);
    if (!b) return;
    const k = N.contagem(b, { hoje: hoje() });
    const paraHoje = k.vencidos + Math.min(k.novos, novosPermitidos());
    comecarRevisao(b.id, { pratica: !paraHoje });
  });
  $('btn-quiz-baralho').addEventListener('click', () => { const b = baralhoPorId(est.aberto); if (b) quizDosCartoes(b, 10); });
  // v0.91.0: treinar só os que mais erra; procurar nos cartões do baralho aberto
  $('btn-dificeis').addEventListener('click', () => {
    const b = baralhoPorId(est.aberto);
    if (b) comecarRevisao(b.id, { pratica: true, so: N.filaDosDificeis(b) });
  });
  $('busca-cartoes').addEventListener('input', () => {
    est.busca = $('busca-cartoes').value.slice(0, N.MAX_BUSCA);
    est.mostrar = POR_PAGINA;
    desenharBaralho();
  });
  $('btn-revisar-tudo').addEventListener('click', () => comecarRevisao(null));

  // ---------------------------------------------------------------------------
  // Os diálogos: confirmar, o baralho (novo, renomear, importar) e o nível
  // ---------------------------------------------------------------------------
  async function confirmar(texto, sim = 'Sim') {
    const { valor } = await G.abrirDialogo($('dlg-confirmar'), {
      antes: () => { $('dlg-confirmar-texto').textContent = texto; $('dlg-confirmar-sim').textContent = sim; },
    });
    return valor === 'sim';
  }
  /**
   * O nome e a matéria de um baralho (repete o diálogo com o erro até ficar certo ou a pessoa cancelar). `juntar`:
   * um nome que já existe vale (os cartões vão para esse baralho, sem repetir); senão, é recusado.
   */
  async function pedirBaralho({ titulo, nome = '', materia = '', exceto = null, juntar = false }) {
    let erro = '';
    for (;;) {
      const { valor, dados } = await G.abrirDialogo($('dlg-baralho'), {
        antes: () => {
          $('t-dlg-baralho').textContent = titulo;
          $('baralho-nome').value = nome;
          $('baralho-materia').value = materia;
          $('baralho-erro').textContent = erro;
          $('baralho-erro').hidden = !erro;
          $('baralho-dica').hidden = !juntar;
        },
        ler: () => ({ nome: $('baralho-nome').value, materia: $('baralho-materia').value }),
      });
      if (valor !== 'salvar' || !dados) return null;
      nome = N.linha(dados.nome, N.LIMITES.nome);
      materia = N.linha(dados.materia, N.LIMITES.materia);
      if (!nome) erro = 'Escreva o nome do baralho (o assunto).';
      else if (!juntar && est.estado.baralhos.some((b) => b.id !== exceto && b.nome.toLowerCase() === nome.toLowerCase())) erro = `Já existe um baralho "${nome}": escolha outro nome.`;
      else return { nome, materia };
    }
  }
  $('btn-novo-baralho').addEventListener('click', async () => {
    if (est.estado.baralhos.length >= N.LIMITES.baralhos) { status(`No máximo ${N.LIMITES.baralhos} baralhos: apague um antes de criar outro.`, true); return; }
    const d = await pedirBaralho({ titulo: 'Novo baralho', materia: est.estado.materia });
    if (!d) return;
    const b = { id: N.novoId('b'), nome: d.nome, cartoes: [], criado: hoje() };
    if (d.materia) b.materia = d.materia;
    est.estado = { ...est.estado, baralhos: [...est.estado.baralhos, b] };
    salvar();
    est.aberto = b.id;
    est.mostrar = POR_PAGINA;
    limparFormCartao();
    mostrarVista('baralho');
    $('novo-frente').focus();
  });
  $('btn-renomear').addEventListener('click', async () => {
    const b = baralhoPorId(est.aberto);
    if (!b) return;
    const d = await pedirBaralho({ titulo: 'Renomear o baralho', nome: b.nome, materia: b.materia || '', exceto: b.id });
    if (!d) return;
    trocarBaralho(b.id, (x) => {
      const y = { ...x, nome: d.nome };
      if (d.materia) y.materia = d.materia; else delete y.materia;
      return y;
    });
    salvar();
    desenharBaralho();
  });
  $('btn-apagar-baralho').addEventListener('click', async () => {
    const b = baralhoPorId(est.aberto);
    if (!b) return;
    if (!(await confirmar(`Apagar o baralho "${b.nome}" e os seus ${pl(b.cartoes.length, 'cartão', 'cartões')}? Não dá para desfazer (exporte antes, se quiser guardar uma cópia).`, 'Apagar'))) return;
    est.estado = { ...est.estado, baralhos: est.estado.baralhos.filter((x) => x.id !== b.id) };
    const salvo = salvar();
    est.aberto = null;
    mostrarVista('lista');
    if (salvo) status(`Apaguei o baralho "${b.nome}".`);
    focarTitulo('t-hoje');
  });
  $('btn-nivel').addEventListener('click', async () => {
    const sel = $('nivel');
    const { valor, dados } = await G.abrirDialogo($('dlg-nivel'), {
      antes: () => {
        if (!sel.options.length) sel.append(...Object.entries(N.NIVEIS).map(([k, n]) => h('option', { value: k, texto: n.rotulo })));
        sel.value = N.nivelValido(est.estado.nivel);
        $('materia').value = est.estado.materia || '';
      },
      ler: () => ({ nivel: sel.value, materia: $('materia').value }),
    });
    if (valor !== 'salvar' || !dados) return;
    est.estado = { ...est.estado, nivel: N.nivelValido(dados.nivel), materia: N.linha(dados.materia, N.LIMITES.materia) };
    salvar();
    desenharSubtitulo();
    desenharTemas();
    anunciar(`Nível: ${N.NIVEIS[est.estado.nivel].rotulo}.`);
  });

  // ---------------------------------------------------------------------------
  // A revisão (o cartão na tela, virar e a nota)
  // ---------------------------------------------------------------------------
  function montarFila(ids, { pratica = false, so = null } = {}) {
    const dia = hoje();
    // v0.91.0: só estes cartões (os que mais erra), nesta ordem: só treino
    if (pratica && Array.isArray(so)) {
      const b = baralhoPorId(ids[0]);
      if (!b) return [];
      const existe = new Set(b.cartoes.map((c) => c.id));
      return so.filter((id) => existe.has(id)).map((c) => ({ b: b.id, c })).slice(0, MAX_FILA);
    }
    if (pratica) {
      const fila = [];
      for (const id of ids) {
        const b = baralhoPorId(id);
        if (b) for (const c of N.embaralhar(b.cartoes)) fila.push({ b: b.id, c: c.id });
      }
      return fila.slice(0, MAX_FILA);
    }
    let restam = novosPermitidos();
    const vistos = [];
    const novos = [];
    for (const id of ids) {
      const b = baralhoPorId(id);
      if (!b) continue;
      for (const c of N.filaDeRevisao(b, { hoje: dia, novosHoje: N.NOVOS_POR_DIA - restam, max: MAX_FILA })) {
        if (c.caixa > 0) vistos.push({ b: b.id, c: c.id, proxima: c.proxima, caixa: c.caixa });
        else if (restam > 0) { novos.push({ b: b.id, c: c.id }); restam--; }
      }
    }
    vistos.sort((x, y) => (x.proxima < y.proxima ? -1 : x.proxima > y.proxima ? 1 : x.caixa - y.caixa));
    return [...vistos.map(({ b, c }) => ({ b, c })), ...novos].slice(0, MAX_FILA);
  }
  function comecarRevisao(id, { pratica = false, so = null } = {}) {
    const ids = id ? [id] : est.estado.baralhos.map((b) => b.id);
    const fila = montarFila(ids, { pratica, so: id ? so : null });
    if (!fila.length) { status('Nada para revisar agora.'); desenharCartoes(); return false; }
    // vistos: os cartões diferentes desta revisão; pendentes: os que ficaram com "errei" na última resposta (voltam hoje)
    // desfazer: o que cada nota mudou, a mais recente no fim (o "Desfazer a última nota" volta uma por vez)
    est.rev = { fila, i: 0, revelado: false, feitos: 0, acertos: 0, erros: 0, voltas: {}, vistos: new Set(), pendentes: new Set(), desfazer: [], baralho: id || null, pratica, dificeis: Boolean(id && so) };
    limparResposta();
    status('');
    if (est.aba !== 'cartoes') trocarAba('cartoes');
    mostrarVista('revisao');
    focarTitulo('flashcard');
    return true;
  }
  function cartaoAtual() {
    const r = est.rev;
    if (!r || r.i >= r.fila.length) return null;
    const it = r.fila[r.i];
    const b = baralhoPorId(it.b);
    const c = b && b.cartoes.find((x) => x.id === it.c);
    return c ? { b, c } : null;
  }
  function desenharRevisao() {
    const r = est.rev;
    if (!r) { mostrarVista(est.aberto && baralhoPorId(est.aberto) ? 'baralho' : 'lista'); return; }
    while (r.i < r.fila.length && !cartaoAtual()) r.i++; // apagado em outra aba
    if (r.i >= r.fila.length) { terminarRevisao(); return; }
    const { b, c } = cartaoAtual();
    mudar('rev-progresso', `${r.i + 1} de ${r.fila.length}${r.dificeis ? ' · os que mais erro (só treino)' : r.pratica ? ' · só treino' : ''}`);
    $('rev-barra').style.setProperty('width', `${Math.round((r.i / r.fila.length) * 100)}%`);
    mudar('rev-baralho', b.nome);
    mudar('rev-frente', c.frente);
    mudar('rev-verso', c.verso);
    $('rev-verso-caixa').hidden = !r.revelado;
    mudar('rev-rotulo', c.caixa > 0 ? 'Pergunta' : 'Pergunta · cartão novo');
    $('btn-virar').hidden = r.revelado;
    $('rev-notas').hidden = !r.revelado;
    // quando o cartão volta com cada nota: a conta é a do núcleo (a mesma que a nota faz)
    const quandos = r.pratica ? ['só treino', 'só treino', 'só treino'] : N.diasDeCadaNota(c, hoje()).map(textoDosDias);
    ['btn-errei', 'btn-dificil', 'btn-acertei'].forEach((id, i) => { const s = $(id).querySelector('.nota-quando'); if (s.textContent !== quandos[i]) s.textContent = quandos[i]; });
    mudar('btn-dica', r.revelado ? 'O tutor explica este cartão' : 'Pedir uma dica ao tutor');
    $('btn-desfazer-nota').hidden = !r.desfazer.length;
    // v0.92.0: o campo da resposta antes de virar; depois de virar, o que a pessoa respondeu e a comparação (o núcleo
    // compara; a nota sugerida ganha a palavra "sugerida", e quem dá a nota continua sendo a pessoa)
    $('rev-resposta-caixa').hidden = r.revelado;
    const conf = r.revelado ? r.conferencia : null;
    $('rev-conferencia').hidden = !conf;
    if (conf) {
      mudar('rev-sua-resposta', r.resposta);
      mudar('rev-veredito', conf.texto);
      $('rev-veredito').className = `rev-veredito ${conf.resultado}`;
    }
    ['btn-errei', 'btn-dificil', 'btn-acertei'].forEach((id, i) => {
      const sugerida = Boolean(conf && conf.nota === N.NOTAS[i]);
      $(id).classList.toggle('sugerida', sugerida);
      $(id).querySelector('.nota-sugerida').hidden = !sugerida;
    });
    $('btn-ouvir-cartao').setAttribute('aria-label', r.revelado ? 'Ouvir a resposta' : 'Ouvir a pergunta');
  }
  function textoDosDias(n) { return n <= 0 ? 'de novo hoje' : n === 1 ? 'amanhã' : `em ${n} dias`; }
  const NOME_DA_NOTA = Object.freeze({ errei: 'Errei', dificil: 'Difícil', acertei: 'Acertei' });
  function virar() {
    if (!est.rev || est.rev.revelado) return;
    pararDitado();
    pararDeOuvir();
    const r = est.rev;
    const atual = cartaoAtual();
    // o que a pessoa escreveu (ou falou) antes de virar: o núcleo compara com o verso e sugere uma nota
    const digitada = N.linha($('rev-resposta').value, N.MAX_RESPOSTA);
    const conf = atual && digitada ? N.conferirResposta(digitada, atual.c.verso) : null;
    r.resposta = digitada;
    r.conferencia = conf && conf.resultado !== 'vazia' ? conf : null;
    r.usandoCampo = Boolean(digitada); // no próximo cartão, o foco volta para o campo
    r.revelado = true;
    avisoDaResposta('');
    desenharRevisao();
    if (atual) {
      const c = r.conferencia;
      anunciar(`Resposta: ${atual.c.verso}${c ? `. ${c.texto}${c.nota ? ` Nota sugerida: ${NOME_DA_NOTA[c.nota]}.` : ''}` : ''}`);
    }
    focarTitulo('flashcard');
  }
  /** O campo da resposta vazio para o próximo cartão (e nada da comparação anterior). */
  function limparResposta() {
    pararDitado();
    $('rev-resposta').value = '';
    avisoDaResposta('');
    if (est.rev) { est.rev.resposta = ''; est.rev.conferencia = null; }
  }
  function avisoDaResposta(t) {
    const el = $('rev-resposta-aviso');
    if (el.textContent !== (t || '')) el.textContent = t || '';
    el.hidden = !t;
  }
  $('rev-resposta').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    virar();
  });

  // falar a resposta: só o reconhecimento de voz do navegador (o microfone é pedido antes e solto na hora); sem ele, o
  // botão nem aparece. O que foi ouvido vai para o campo e o cartão vira sozinho, como um Enter.
  const Reconhecimento = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  /**
   * Para o ditado em andamento (virar, ouvir, sair da revisão ou da aba): o campo fica como a pessoa está vendo, e é
   * isso que vale se ela virou o cartão no meio da fala.
   */
  function pararDitado() {
    const d = ditado;
    ditado = null;
    if (d) { try { d.abort(); } catch { /* já parou */ } }
    $('btn-ditar-resposta').setAttribute('aria-pressed', 'false');
  }
  function erroDeVoz(codigo, detalhe) {
    const m = G.mensagemDeErroDeVoz(codigo);
    if (m) avisoDaResposta(`${m.titulo}: ${m.texto}${detalhe && m.grave ? ` (detalhe: ${detalhe})` : ''}`);
  }
  async function ditarResposta() {
    if (ditado) { try { ditado.stop(); } catch { /* já parou */ } return; } // tocar de novo: confere o que já ouviu
    const R = Reconhecimento();
    const rev = est.rev;
    if (!R || preparandoDitado || !rev || rev.revelado) return;
    const noCartao = rev.i;
    avisoDaResposta('');
    preparandoDitado = true;
    let pedido;
    try { pedido = await G.pedirMicrofone(); } finally { preparandoDitado = false; }
    if (!pedido.ok) { erroDeVoz(pedido.codigo, pedido.detalhe); return; }
    // enquanto o microfone era pedido, a pessoa pode ter virado, dado a nota ou saído: só ouve no mesmo cartão
    const mesmoCartao = () => est.rev === rev && !rev.revelado && rev.i === noCartao && est.aba === 'cartoes' && est.vista === 'revisao';
    if (ditado || !mesmoCartao()) return;
    pararDeOuvir();
    const campo = $('rev-resposta');
    const botao = $('btn-ditar-resposta');
    const antes = campo.value.trim();
    let final = '';
    const juntar = (ouvido) => N.linha([antes, ouvido.trim()].filter(Boolean).join(' '), N.MAX_RESPOSTA);
    const rec = new R();
    const ativo = () => ditado === rec;
    ditado = rec;
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => {
      if (!ativo()) return;
      botao.setAttribute('aria-pressed', 'true');
      anunciar('Ouvindo… fale a resposta.');
    };
    rec.onresult = (ev) => {
      if (!ativo()) return;
      // a lista inteira a cada vez (sem "continuous", ela tem tudo desta fala): o que é certo e o que ainda muda
      let ouvido = '';
      let parcial = '';
      const lista = (ev && ev.results) || [];
      for (let i = 0; i < lista.length; i++) {
        const alt = lista[i] && lista[i][0];
        const tr = String((alt && alt.transcript) || '');
        if (lista[i].isFinal) ouvido += tr; else parcial += tr;
      }
      final = ouvido;
      campo.value = juntar(`${ouvido}${parcial}`);
    };
    rec.onerror = (ev) => {
      if (!ativo()) return;
      // o site já tem o microfone e mesmo assim "not-allowed": quem recusou foi o reconhecedor do Android
      const codigo = ev && ev.error;
      erroDeVoz(codigo === 'not-allowed' && pedido.conferido ? 'reconhecedor-recusou' : codigo);
    };
    rec.onend = () => {
      if (!ativo()) return;
      ditado = null;
      botao.setAttribute('aria-pressed', 'false');
      // terminou sozinho: fica o que foi ouvido de certo (nada certo, como num erro ou no silêncio: o campo volta ao que era)
      campo.value = juntar(final);
      if (final.trim() && mesmoCartao()) virar(); // ouviu a resposta: vira, como um Enter
    };
    try { rec.start(); } catch { ditado = null; botao.setAttribute('aria-pressed', 'false'); }
  }
  $('btn-ditar-resposta').addEventListener('click', ditarResposta);
  $('btn-ditar-resposta').hidden = !Reconhecimento();

  // ouvir o cartão: a pergunta antes de virar, a resposta depois, com a voz que o navegador tiver (G.falar). A página
  // não manda o texto a lugar nenhum; uma voz "Google" do Chrome no computador é do próprio navegador e usa a internet
  function pararDeOuvir() {
    if (falaDoCartao % 2) G.pararFala();
    falaDoCartao += falaDoCartao % 2; // par = calado
    $('btn-ouvir-cartao').setAttribute('aria-pressed', 'false');
  }
  $('btn-ouvir-cartao').addEventListener('click', () => {
    if (falaDoCartao % 2) { pararDeOuvir(); return; }
    const atual = cartaoAtual();
    if (!atual || !G.podeFalar()) return;
    pararDitado();
    const minha = ++falaDoCartao; // ímpar = falando
    $('btn-ouvir-cartao').setAttribute('aria-pressed', 'true');
    G.falar(est.rev.revelado ? atual.c.verso : atual.c.frente, {
      aoTerminar: () => {
        if (minha !== falaDoCartao) return;
        falaDoCartao++;
        $('btn-ouvir-cartao').setAttribute('aria-pressed', 'false');
      },
    });
  });
  $('btn-ouvir-cartao').hidden = !G.podeFalar();
  function notar(nota) {
    const r = est.rev;
    if (!r || !r.revelado || !N.NOTAS.includes(nota)) return;
    const atual = cartaoAtual();
    if (atual) {
      const { b, c } = atual;
      const certo = nota !== 'errei';
      const dia = hoje();
      const soma = { cartoes: 1, acertos: certo ? 1 : 0 };
      if (!r.pratica && !(c.caixa > 0)) soma.novos = 1;
      const chave = `${b.id}/${c.id}`;
      // o que esta nota muda, para desfazer depois: a agenda do cartão, a conta do dia e a revisão
      r.desfazer.push({
        b: b.id, c: c.id, frente: c.frente, dia, soma, agenda: r.pratica ? null : N.agendaDoCartao(c),
        i: r.i, feitos: r.feitos, acertos: r.acertos, erros: r.erros, tamanho: r.fila.length,
        chave, visto: r.vistos.has(chave), pendente: r.pendentes.has(chave), voltas: r.voltas[c.id],
      });
      if (!r.pratica) {
        const novo = N.revisar(c, nota, dia);
        trocarBaralho(b.id, (x) => ({ ...x, cartoes: x.cartoes.map((y) => (y.id === c.id ? novo : y)) }));
      }
      est.estado = { ...est.estado, dias: N.anotarNoDia(est.estado.dias, dia, soma) };
      salvar();
      r.feitos++;
      if (certo) r.acertos++; else r.erros++;
      r.vistos.add(chave);
      if (certo) r.pendentes.delete(chave); else r.pendentes.add(chave);
      if (!certo && (r.voltas[c.id] || 0) < MAX_VOLTAS) {
        r.voltas[c.id] = (r.voltas[c.id] || 0) + 1;
        r.fila.push({ b: b.id, c: c.id }); // volta no fim desta revisão
      }
    }
    r.i++;
    r.revelado = false;
    limparResposta();
    pararDeOuvir();
    if (r.i >= r.fila.length) { terminarRevisao(); return; }
    desenharRevisao();
    const proximo = cartaoAtual();
    if (proximo) anunciar(`Próximo: ${proximo.c.frente}`);
    // quem respondeu no campo continua nele (no celular, o teclado não fecha a cada cartão)
    if (r.usandoCampo) $('rev-resposta').focus(); else focarTitulo('flashcard');
  }
  /**
   * Desfaz a última nota desta revisão (também do fim dela, que volta para a revisão): o cartão volta para a agenda de
   * antes, a conta do dia perde o que a nota somou, e o cartão aparece de novo com a resposta, para escolher outra nota.
   */
  function desfazerNota() {
    if (!podeDesfazer()) return;
    if (est.vista === 'fim') { est.rev = est.fimRev.rev; est.fimRev = null; }
    const r = est.rev;
    const v = r.desfazer.pop();
    if (v.agenda) trocarBaralho(v.b, (x) => ({ ...x, cartoes: x.cartoes.map((y) => (y.id === v.c ? N.voltarAgenda(y, v.agenda) : y)) }));
    est.estado = { ...est.estado, dias: N.tirarDoDia(est.estado.dias, v.dia, v.soma) };
    salvar();
    Object.assign(r, { i: v.i, feitos: v.feitos, acertos: v.acertos, erros: v.erros });
    r.fila.length = v.tamanho; // o errado que tinha voltado para o fim sai da fila
    if (!v.visto) r.vistos.delete(v.chave);
    if (v.pendente) r.pendentes.add(v.chave); else r.pendentes.delete(v.chave);
    if (v.voltas === undefined) delete r.voltas[v.c]; else r.voltas[v.c] = v.voltas;
    limparResposta(); // a comparação era do cartão de agora; desfeita a nota, fica só a resposta do cartão
    pararDeOuvir();
    r.revelado = Boolean(cartaoAtual()); // apagado em outra aba: o próximo aparece sem a resposta
    mostrarVista('revisao');
    anunciar(`Desfiz a nota de "${v.frente}". Escolha de novo.`);
    focarTitulo('flashcard');
  }
  /** A pilha do "Desfazer" que vale agora: a da revisão na tela ou a do fim dela. */
  function podeDesfazer() {
    const r = est.vista === 'revisao' ? est.rev : est.vista === 'fim' && est.fimRev ? est.fimRev.rev : null;
    return Boolean(r && r.desfazer.length);
  }
  function terminarRevisao() {
    pararDitado();
    pararDeOuvir();
    const r = est.rev;
    est.rev = null;
    est.fimRev = r && r.feitos ? { feitos: r.feitos, cartoes: r.vistos.size, pendentes: r.pendentes.size, acertos: r.acertos, erros: r.erros, baralho: r.baralho, pratica: r.pratica, rev: r } : null;
    if (!est.fimRev) { mostrarVista(est.aberto && baralhoPorId(est.aberto) ? 'baralho' : 'lista'); return; }
    mostrarVista('fim');
    focarTitulo('t-fim-revisao');
  }
  /** O baralho do quiz depois de uma revisão: o revisado ou, numa revisão de tudo, todos juntos. */
  function baralhoDoFim() {
    const f = est.fimRev;
    const b = f && f.baralho ? baralhoPorId(f.baralho) : null;
    if (b) return b;
    return { nome: 'todos os baralhos', cartoes: est.estado.baralhos.flatMap((x) => x.cartoes) };
  }
  function desenharFimRevisao() {
    const f = est.fimRev;
    if (!f) { mostrarVista('lista'); return; }
    const dia = hoje();
    // um cartão errado volta no fim da mesma revisão: as respostas podem ser mais que os cartões
    const respostas = f.feitos > f.cartoes ? ` (${f.feitos} respostas, contando os que voltaram)` : '';
    const partes = [`Você revisou ${pl(f.cartoes, 'cartão', 'cartões')}${respostas}: ${pl(f.acertos, 'acerto', 'acertos')} e ${pl(f.erros, 'erro', 'erros')}.`];
    if (f.pratica) partes.push('Foi só treino: a agenda dos cartões não mudou.');
    // só os que terminaram em "errei" voltam hoje (um errado que depois você acertou já subiu de caixa)
    else if (f.pendentes) partes.push(`${pl(f.pendentes, 'cartão ficou', 'cartões ficaram')} para rever ainda hoje: revise de novo mais tarde.`);
    let proximo = null;
    for (const b of f.baralho ? [baralhoPorId(f.baralho)].filter(Boolean) : est.estado.baralhos) {
      const k = N.contagem(b, { hoje: dia });
      if (k.proximo && (!proximo || k.proximo < proximo)) proximo = k.proximo;
    }
    if (proximo) partes.push(`O próximo volta ${quando(proximo)}.`);
    const seq = N.sequencia(est.estado.dias, dia);
    if (seq) partes.push(`${pl(seq, 'dia seguido', 'dias seguidos')} estudando.`);
    mudar('fim-rev-texto', partes.join(' '));
    $('btn-fim-rev-quiz').hidden = !podeQuiz(baralhoDoFim());
    $('btn-fim-rev-desfazer').hidden = !(f.rev && f.rev.desfazer.length);
  }
  $('btn-virar').addEventListener('click', virar);
  $('btn-errei').addEventListener('click', () => notar('errei'));
  $('btn-dificil').addEventListener('click', () => notar('dificil'));
  $('btn-acertei').addEventListener('click', () => notar('acertei'));
  $('btn-parar-revisao').addEventListener('click', () => terminarRevisao());
  $('btn-desfazer-nota').addEventListener('click', desfazerNota);
  $('btn-fim-rev-desfazer').addEventListener('click', desfazerNota);
  $('btn-fim-rev-ok').addEventListener('click', () => { est.fimRev = null; est.aberto = null; mostrarVista('lista'); focarTitulo('t-hoje'); });
  $('btn-fim-rev-quiz').addEventListener('click', () => quizDosCartoes(baralhoDoFim(), 10));
  $('btn-dica').addEventListener('click', () => {
    const revelado = Boolean(est.rev && est.rev.revelado);
    abrirIA(true, { focar: false });
    pedirIA(revelado ? 'Me explique a resposta deste cartão de um jeito fácil de lembrar, com um exemplo.' : 'Me dê uma dica para lembrar a resposta deste cartão, sem dizer a resposta.');
  });
  // os atalhos da revisão e do quiz (nunca dentro de um campo, de um diálogo ou do painel do tutor)
  document.addEventListener('keydown', (e) => {
    if (e.altKey || document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t && t.closest && (t.closest('input, textarea, select, [contenteditable="true"]') || t.closest('#ia'))) return;
    if (e.ctrlKey || e.metaKey) {
      // Ctrl+Z (Cmd+Z no Mac): desfaz a última nota, na revisão e no fim dela
      if (!e.shiftKey && String(e.key).toLowerCase() === 'z' && est.aba === 'cartoes' && podeDesfazer()) { e.preventDefault(); desfazerNota(); }
      return;
    }
    const noBotao = Boolean(t && t.closest && t.closest('button, a, summary'));
    if (est.aba === 'cartoes' && est.vista === 'revisao' && est.rev) {
      if ((e.key === ' ' || e.key === 'Enter') && !est.rev.revelado && !noBotao) { e.preventDefault(); virar(); return; }
      const i = ['1', '2', '3'].indexOf(e.key);
      if (i >= 0 && est.rev.revelado) { e.preventDefault(); notar(N.NOTAS[i]); }
      return;
    }
    if (est.aba === 'quiz' && est.quiz) {
      const z = est.quiz;
      const p = z.q.perguntas[z.i];
      let k = ['1', '2', '3', '4', '5'].indexOf(e.key);
      if (k < 0) k = 'abcde'.indexOf(String(e.key).toLowerCase());
      if (!z.respondida && k >= 0 && k < p.opcoes.length && e.key.length === 1) { e.preventDefault(); responder(k); return; }
      if (z.respondida && e.key === 'Enter' && !noBotao) { e.preventDefault(); proxima(); }
    }
  });

  // ---------------------------------------------------------------------------
  // O quiz
  // ---------------------------------------------------------------------------
  function erroQuiz(t) { $('quiz-erro').textContent = t || ''; $('quiz-erro').hidden = !t; }
  function quizDosCartoes(b, n) {
    let q;
    try { q = N.quizDoBaralho(b, { n, hoje: hoje() }); } catch (e) {
      trocarAba('quiz');
      erroQuiz(`${maiuscula(e.message)}.`);
      return;
    }
    comecarQuiz(q);
  }
  async function comecarQuiz(q) {
    if (est.quiz && est.quiz.respostas.some((x) => x !== null)) {
      if (!(await confirmar('Há um quiz pela metade. Trocar por este? (as respostas do atual se perdem)', 'Trocar'))) return false;
    }
    est.quiz = { q, respostas: q.perguntas.map(() => null), i: 0, respondida: false };
    est.vistaQuiz = 'rodando';
    erroQuiz('');
    salvarQuiz();
    if (est.aba !== 'quiz') trocarAba('quiz'); else desenharQuiz();
    focarTitulo('quiz-pergunta');
    return true;
  }
  function desenharQuiz() {
    const v = est.quiz ? 'rodando' : est.vistaQuiz === 'resultado' && est.ultimoQuiz ? 'resultado' : 'inicio';
    $('quiz-inicio').hidden = v !== 'inicio';
    $('quiz-rodando').hidden = v !== 'rodando';
    $('quiz-resultado').hidden = v !== 'resultado';
    if (v === 'inicio') desenharQuizInicio();
    else if (v === 'rodando') desenharPergunta();
    else desenharResultado();
  }
  function desenharQuizInicio() {
    const p = est.proposto;
    $('quiz-proposto').hidden = !p;
    if (p) mudar('quiz-proposto-texto', `"${p.titulo}" — ${pl(p.perguntas.length, 'pergunta', 'perguntas')}${p.materia ? ` de ${p.materia}` : ''}.`);
    const sel = $('quiz-baralho');
    const antes = sel.value;
    const bons = est.estado.baralhos.filter(podeQuiz);
    sel.replaceChildren(...(bons.length
      ? bons.map((b) => h('option', { value: b.id, texto: `${b.nome} (${pl(b.cartoes.length, 'cartão', 'cartões')})` }))
      : [h('option', { value: '', texto: 'Nenhum baralho com 2 respostas diferentes ainda' })]));
    if (bons.some((b) => b.id === antes)) sel.value = antes;
    else if (est.aberto && bons.some((b) => b.id === est.aberto)) sel.value = est.aberto;
    sel.disabled = !bons.length;
    $('btn-quiz-cartoes').disabled = !bons.length;
    desenharTemas();
  }
  // v0.104.0: do 6º ao 9º ano, os temas da BNCC do ano viram atalhos para o assunto do quiz do tutor
  function desenharTemas() {
    const temas = N.temasDoNivel(est.estado.nivel);
    $('quiz-temas').hidden = !temas;
    if (!temas) return;
    const sel = $('quiz-temas-materia');
    const materias = Object.keys(temas);
    const antes = sel.value;
    if (sel.options.length !== materias.length || [...sel.options].some((o, i) => o.value !== materias[i])) {
      sel.replaceChildren(...materias.map((m) => h('option', { value: m, texto: m })));
    }
    const daPessoa = materias.find((m) => N.paraComparar(m) === N.paraComparar(est.estado.materia || ''));
    sel.value = materias.includes(antes) ? antes : daPessoa || materias[0];
    $('quiz-temas-lista').replaceChildren(...temas[sel.value].map((t) => h('button', {
      type: 'button', class: 'chip', texto: t, title: `Usar "${t}" como assunto`,
      onclick: () => { $('quiz-assunto').value = N.linha(`${sel.value}: ${t}`, 120); $('quiz-assunto').focus(); },
    })));
  }
  $('quiz-temas-materia').addEventListener('change', desenharTemas);
  function desenharPergunta() {
    const z = est.quiz;
    const q = z.q;
    const p = q.perguntas[z.i];
    const total = q.perguntas.length;
    mudar('quiz-progresso', `Pergunta ${z.i + 1} de ${total}`);
    $('quiz-barra').style.setProperty('width', `${Math.round(((z.i + (z.respondida ? 1 : 0)) / total) * 100)}%`);
    mudar('quiz-titulo', q.titulo);
    mudar('quiz-pergunta', p.pergunta);
    const escolhida = z.respostas[z.i];
    $('quiz-opcoes').replaceChildren(...p.opcoes.map((o, k) => {
      const b = h('button', { class: 'opcao', type: 'button', disabled: z.respondida, onclick: () => responder(k) },
        h('span', { class: 'opcao-letra', texto: LETRAS[k] }), h('span', { class: 'opcao-texto', texto: o }));
      if (z.respondida && k === p.certa) b.classList.add('certa');
      else if (z.respondida && k === escolhida) b.classList.add('errada');
      return b;
    }));
    $('quiz-retorno').hidden = !z.respondida;
    if (z.respondida) {
      const certa = `${LETRAS[p.certa]}: ${p.opcoes[p.certa]}`;
      mudar('quiz-retorno-texto', escolhida === p.certa ? 'Certo!' : `Não foi desta vez. A certa é ${certa}.`);
      mudar('quiz-explicacao', p.explicacao || '');
    }
    $('btn-quiz-proxima').hidden = !z.respondida;
    mudar('btn-quiz-proxima', z.i + 1 < total ? 'Próxima' : 'Ver o resultado');
  }
  function responder(k) {
    const z = est.quiz;
    if (!z || z.respondida) return;
    const p = z.q.perguntas[z.i];
    if (!Number.isInteger(k) || k < 0 || k >= p.opcoes.length) return;
    z.respostas[z.i] = k;
    z.respondida = true;
    salvarQuiz();
    desenharPergunta();
    anunciar(k === p.certa ? 'Certo!' : `Errado. A certa é ${LETRAS[p.certa]}: ${p.opcoes[p.certa]}.`);
    $('btn-quiz-proxima').focus({ preventScroll: true });
    $('quiz-retorno').scrollIntoView({ block: 'nearest' });
  }
  function proxima() {
    const z = est.quiz;
    if (!z || !z.respondida) return;
    if (z.i + 1 < z.q.perguntas.length) {
      z.i++;
      z.respondida = z.respostas[z.i] !== null;
      salvarQuiz();
      desenharPergunta();
      focarTitulo('quiz-pergunta');
      return;
    }
    terminarQuiz();
  }
  function terminarQuiz() {
    const z = est.quiz;
    if (!z) return;
    const r = N.corrigir(z.q, z.respostas);
    const historico = [...est.estado.historico, { dia: hoje(), titulo: z.q.titulo, acertos: r.acertos, total: r.total }].slice(-N.LIMITES.historico);
    est.estado = { ...est.estado, historico, dias: N.anotarNoDia(est.estado.dias, hoje(), { quizzes: 1 }) };
    salvar();
    est.ultimoQuiz = { q: z.q, r };
    est.quiz = null;
    salvarQuiz();
    est.vistaQuiz = 'resultado';
    desenharQuiz();
    focarTitulo('t-quiz-resultado');
  }
  function desenharResultado() {
    const { q, r } = est.ultimoQuiz;
    mudar('quiz-nota', `${N.mensagemDoResultado(r)} (${r.porcentagem}%)`);
    const erradas = r.itens.map((it, i) => ({ it, p: q.perguntas[i] })).filter((x) => !x.it.ok);
    $('quiz-erradas').replaceChildren(...erradas.map(({ it, p }) => h('li', {},
      h('strong', { texto: p.pergunta }),
      h('p', { texto: it.escolhida === null ? 'Você não respondeu.' : `Você marcou: ${p.opcoes[it.escolhida]}` }),
      h('p', { texto: `Certa: ${p.opcoes[p.certa]}` }),
      p.explicacao ? h('p', { texto: p.explicacao }) : null)));
    $('quiz-erradas').hidden = !erradas.length;
    $('btn-quiz-explicar').hidden = !erradas.length;
    $('btn-quiz-refazer').hidden = !erradas.length;
  }
  $('btn-quiz-proxima').addEventListener('click', proxima);
  $('btn-parar-quiz').addEventListener('click', async () => {
    const z = est.quiz;
    if (!z) return;
    if (z.respostas.some((x) => x !== null) && !(await confirmar('Parar o quiz? As respostas até aqui ficam de fora do progresso.', 'Parar'))) return;
    est.quiz = null;
    salvarQuiz();
    est.vistaQuiz = 'inicio';
    desenharQuiz();
    $('aba-quiz').focus();
  });
  $('btn-quiz-refazer').addEventListener('click', async () => {
    const u = est.ultimoQuiz;
    const q = u && N.refazerErradas(u.q, u.r.itens);
    if (q) await comecarQuiz(q);
  });
  $('btn-quiz-outro').addEventListener('click', () => { est.vistaQuiz = 'inicio'; desenharQuiz(); $('quiz-baralho').focus(); });
  $('btn-quiz-explicar').addEventListener('click', () => {
    abrirIA(true, { focar: false });
    pedirIA('Explique, passo a passo e no meu nível, as perguntas que eu errei no quiz.');
  });
  $('form-quiz-cartoes').addEventListener('submit', (e) => {
    e.preventDefault();
    erroQuiz('');
    const b = baralhoPorId($('quiz-baralho').value);
    if (!b) { erroQuiz('Escolha um baralho.'); return; }
    const n = Math.min(N.LIMITES.perguntas, Math.max(2, Math.round(Number($('quiz-n').value)) || 10));
    $('quiz-n').value = String(n);
    quizDosCartoes(b, n);
  });
  $('form-quiz-ia').addEventListener('submit', (e) => {
    e.preventDefault();
    const assunto = N.linha($('quiz-assunto').value, 120);
    if (!assunto) { status('Escreva o assunto do quiz.', true); $('quiz-assunto').focus(); return; }
    $('quiz-assunto').value = '';
    abrirIA(true, { focar: false });
    pedirIA(`Monte um quiz de 5 perguntas de múltipla escolha sobre: ${assunto}. No meu nível, com a explicação de cada uma.`);
  });
  $('btn-quiz-proposto').addEventListener('click', async () => {
    const q = est.proposto;
    if (q && (await comecarQuiz(q))) est.proposto = null;
  });
  $('btn-quiz-descartar').addEventListener('click', () => { est.proposto = null; desenharQuiz(); $('aba-quiz').focus(); });

  // ---------------------------------------------------------------------------
  // O foco (pomodoro): o relógio do aparelho; cada parte para no fim e espera um toque
  // ---------------------------------------------------------------------------
  const cfgFoco = () => est.estado.foco;
  const focoRodando = () => est.foco.rodandoDesde !== null;
  function decorridoFoco() {
    const f = est.foco;
    return f.acumulado + (f.rodandoDesde !== null ? Math.max(0, (agora() - f.rodandoDesde) / 1000) : 0);
  }
  /** Os minutos de foco feitos (sem os pulados) que ainda não entraram no dia. */
  function creditarFoco() {
    const f = est.foco;
    const p = N.posicaoNoFoco(cfgFoco(), decorridoFoco());
    const feitos = Math.floor(Math.max(0, p.focoFeito - f.pulado) / 60);
    if (feitos > f.creditado) {
      est.estado = { ...est.estado, dias: N.anotarNoDia(est.estado.dias, hoje(), { foco: feitos - f.creditado }) };
      f.creditado = feitos;
      salvar();
      salvarFoco();
    }
  }
  let ctxAudio = null;
  function audio() {
    if (!ctxAudio) {
      try { const C = window.AudioContext || window.webkitAudioContext; ctxAudio = C ? new C() : null; } catch { ctxAudio = null; }
    }
    if (ctxAudio && ctxAudio.state === 'suspended') ctxAudio.resume().catch(() => {});
    return ctxAudio;
  }
  function tom(c, freq, inicio, dur) {
    const osc = c.createOscillator();
    const vol = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    vol.gain.setValueAtTime(0.0001, inicio);
    vol.gain.exponentialRampToValueAtTime(0.2, inicio + 0.02);
    vol.gain.exponentialRampToValueAtTime(0.0001, inicio + dur);
    osc.connect(vol);
    vol.connect(c.destination);
    osc.start(inicio);
    osc.stop(inicio + dur + 0.05);
  }
  /** Três notas: subindo para voltar ao foco, descendo para a pausa (nenhum arquivo de som). */
  function tocar(fase) {
    est.sons++;
    if (!est.som) return;
    const c = audio();
    if (!c) return;
    try {
      const t0 = c.currentTime + 0.02;
      const notas = fase === 'foco' ? [523.25, 659.25, 783.99] : [783.99, 659.25, 523.25];
      notas.forEach((f, i) => tom(c, f, t0 + i * 0.22, 0.45));
    } catch { /* sem som: o aviso na tela basta */ }
  }
  function vibrar(padrao) {
    // só depois de a pessoa tocar na página (antes disso o Chrome recusa a vibração e avisa no console)
    try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(padrao); } catch { /* sem vibração */ }
  }
  function avisarFase(p) {
    tocar(p.fase);
    vibrar([200, 100, 200]);
    const t = p.fase === 'foco'
      ? 'A pausa acabou: toque em "Começar o foco" quando estiver pronto.'
      : `Hora da ${p.fase === 'longa' ? 'pausa longa' : 'pausa'} (${N.formatarTempo(p.restante)}): levante, beba água e olhe para longe. Toque em "Começar a pausa".`;
    status(t);
    anunciar(t);
  }
  let relogio = null;
  // v0.88.0: na versão web, a trava (15 minutos sem uso) espera o cronômetro parar: ela cobriria o tempo no meio do foco
  let ocupado = null;
  function garantirRelogio() {
    if (!relogio) relogio = setInterval(tique, 250);
    if (!ocupado && window.GeminiWebBase) ocupado = window.GeminiWebBase.ocupar();
  }
  function pararRelogio() {
    if (relogio) { clearInterval(relogio); relogio = null; }
    if (ocupado) { ocupado(); ocupado = null; }
  }
  function tique() {
    const f = est.foco;
    if (focoRodando() && f.fimDaFase !== null && decorridoFoco() >= f.fimDaFase) {
      // a parte acabou (também com a página fechada): para exatamente no fim dela
      f.acumulado = f.fimDaFase;
      f.rodandoDesde = null;
      f.fimDaFase = null;
      creditarFoco();
      salvarFoco();
      avisarFase(N.posicaoNoFoco(cfgFoco(), f.acumulado));
    } else if (focoRodando()) creditarFoco();
    desenharFoco();
    if (!focoRodando()) pararRelogio();
  }
  function desenharFoco() {
    const cfg = cfgFoco();
    const t = decorridoFoco();
    const p = N.posicaoNoFoco(cfg, t);
    const rodando = focoRodando();
    const palco = $('foco-palco');
    if (palco.dataset.fase !== p.fase) palco.dataset.fase = p.fase;
    palco.classList.toggle('parado', !rodando);
    mudar('foco-fase', `${ROTULO_FASE[p.fase]}${!rodando && t >= 0.5 ? ' · parado' : ''}`);
    const tempo = N.formatarTempo(p.restante);
    mudar('foco-tempo', tempo);
    const dur = p.fim - p.inicio;
    $('foco-barra').style.setProperty('width', `${dur > 0 ? Math.min(100, Math.max(0, ((dur - p.restante) / dur) * 100)).toFixed(1) : 0}%`);
    const n = ((p.ciclo - 1) % cfg.ciclos) + 1;
    mudar('foco-ciclo', p.fase === 'longa' ? `Pausa longa depois de ${cfg.ciclos} focos` : `Foco ${n} de ${cfg.ciclos} até a pausa longa`);
    const noComeco = Math.abs(t - p.inicio) < 0.5;
    mudar('btn-foco', rodando ? 'Pausar' : t < 0.5 ? 'Começar' : noComeco ? (p.fase === 'foco' ? 'Começar o foco' : 'Começar a pausa') : 'Continuar');
    $('btn-foco-zerar').disabled = !rodando && t < 0.5;
    // os tempos travam assim que o cronômetro anda (a parte que corre já tem o seu fim): mudar no primeiro meio
    // segundo deixava o fim antigo valendo com os tempos novos na tela
    const travar = rodando || t >= 0.5;
    for (const id of ['foco-min', 'pausa-min', 'longa-min', 'ciclos-n']) $(id).disabled = travar;
    mudar('foco-ajuste-dica', travar
      ? 'Para mudar os tempos, zere o cronômetro (os minutos já feitos continuam anotados).'
      : `O padrão é ${N.FOCO_PADRAO.foco} minutos de foco e ${N.FOCO_PADRAO.pausa} de pausa, com uma pausa longa a cada ${N.FOCO_PADRAO.ciclos} focos.`);
    const d = est.estado.dias[hoje()];
    const seq = N.sequencia(est.estado.dias, hoje());
    mudar('foco-hoje', `Hoje: ${d ? d.foco : 0} min de foco${seq ? ` · ${pl(seq, 'dia seguido', 'dias seguidos')} estudando` : ''}.`);
    const titulo = rodando ? `${tempo} · ${ROTULO_FASE[p.fase]} — Modo de estudo` : TITULO;
    if (document.title !== titulo) document.title = titulo;
  }
  function preencherFoco() {
    const c = cfgFoco();
    $('foco-min').value = String(c.foco);
    $('pausa-min').value = String(c.pausa);
    $('longa-min').value = String(c.longa);
    $('ciclos-n').value = String(c.ciclos);
  }
  $('btn-foco').addEventListener('click', () => {
    const f = est.foco;
    audio(); // o som só toca depois de um toque na página
    if (focoRodando()) {
      f.acumulado = decorridoFoco();
      f.rodandoDesde = null;
      f.fimDaFase = null;
      creditarFoco();
      salvarFoco();
      desenharFoco();
      pararRelogio();
      anunciar('Cronômetro parado.');
      return;
    }
    const p = N.posicaoNoFoco(cfgFoco(), f.acumulado);
    f.rodandoDesde = agora();
    f.fimDaFase = p.fim;
    salvarFoco();
    status('');
    desenharFoco();
    garantirRelogio();
    anunciar(`${ROTULO_FASE[p.fase]}: ${N.formatarTempo(p.restante)}.`);
  });
  $('btn-foco-pular').addEventListener('click', () => {
    const f = est.foco;
    const cfg = cfgFoco();
    const p = N.posicaoNoFoco(cfg, decorridoFoco());
    if (p.fase === 'foco') f.pulado += p.restante; // o foco pulado não conta como feito
    const estava = focoRodando();
    f.acumulado = p.fim;
    const q = N.posicaoNoFoco(cfg, p.fim);
    if (estava) { f.rodandoDesde = agora(); f.fimDaFase = q.fim; } else { f.rodandoDesde = null; f.fimDaFase = null; }
    creditarFoco();
    salvarFoco();
    desenharFoco();
    anunciar(`${ROTULO_FASE[q.fase]}: ${N.formatarTempo(q.restante)}.`);
  });
  $('btn-foco-zerar').addEventListener('click', async () => {
    if (decorridoFoco() >= 0.5 && !(await confirmar('Zerar o cronômetro? Os minutos de foco já feitos continuam anotados.', 'Zerar'))) return;
    creditarFoco();
    est.foco = focoVazio();
    salvarFoco();
    pararRelogio();
    desenharFoco();
    status('');
  });
  for (const [id, k] of [['foco-min', 'foco'], ['pausa-min', 'pausa'], ['longa-min', 'longa'], ['ciclos-n', 'ciclos']]) {
    $(id).addEventListener('change', () => {
      if (focoRodando() || decorridoFoco() >= 0.5) { preencherFoco(); return; }
      const [min, max] = N.FAIXAS_FOCO[k];
      const v = Math.round(Number($(id).value));
      const n = Number.isFinite(v) && $(id).value !== '' ? Math.min(max, Math.max(min, v)) : N.FOCO_PADRAO[k];
      est.estado = { ...est.estado, foco: N.validarFoco({ ...cfgFoco(), [k]: n }) };
      salvar();
      preencherFoco();
      desenharFoco();
    });
  }
  $('foco-som').addEventListener('change', () => { est.som = $('foco-som').checked; salvarPref(); if (est.som) audio(); });

  // ---------------------------------------------------------------------------
  // O progresso e o plano até a prova
  // ---------------------------------------------------------------------------
  function desenharProgresso() {
    const dia = hoje();
    const dias = est.estado.dias;
    const d = dias[dia] || N.validarDia({});
    let total = 0;
    let dominados = 0;
    for (const b of est.estado.baralhos) {
      const k = N.contagem(b, { hoje: dia });
      total += k.total;
      dominados += k.dominados;
    }
    const hist = est.estado.historico;
    const media = hist.length ? Math.round((hist.reduce((s, x) => s + x.acertos / x.total, 0) / hist.length) * 100) : null;
    let semana = 0;
    for (let i = 0; i < 7; i++) { const x = dias[N.somarDias(dia, -i)]; if (x) semana += x.foco; }
    const numero = (rotulo, valor) => h('div', {}, h('dt', { texto: rotulo }), h('dd', { texto: String(valor) }));
    $('numeros').replaceChildren(
      numero('Dias seguidos', N.sequencia(dias, dia)),
      numero('Foco hoje', `${d.foco} min`),
      numero('Foco em 7 dias', `${semana} min`),
      numero('Cartões hoje', d.cartoes),
      numero('Dominados', `${dominados} de ${total}`),
      numero('Quizzes', media === null ? '0' : `${hist.length} · ${media}%`));
    const itens = [];
    for (let i = 0; i < 14; i++) {
      const k = N.somarDias(dia, -i);
      const x = dias[k];
      const partes = [];
      if (x && x.cartoes) partes.push(pl(x.cartoes, 'cartão', 'cartões'));
      if (x && x.foco) partes.push(`${x.foco} min de foco`);
      if (x && x.quizzes) partes.push(pl(x.quizzes, 'quiz', 'quizzes'));
      itens.push(h('li', { class: i === 0 ? 'hoje' : '' },
        h('span', { class: 'dia', texto: i === 0 ? 'hoje' : N.diaCurto(k) }),
        h('span', { class: partes.length ? '' : 'vazio', texto: partes.length ? partes.join(' · ') : 'sem estudo' })));
    }
    $('dias').replaceChildren(...itens);
    desenharPlano();
    $('historico-vazio').hidden = hist.length > 0;
    $('historico').replaceChildren(...hist.slice().reverse().slice(0, 30).map((x) =>
      h('li', { texto: `${N.diaCurto(x.dia)} — ${x.titulo}: ${x.acertos} de ${x.total} (${Math.round((x.acertos / x.total) * 100)}%)` })));
  }
  function erroPlano(t) { $('plano-erro').textContent = t || ''; $('plano-erro').hidden = !t; }
  function desenharPlano() {
    const dia = hoje();
    $('plano-prova').min = N.somarDias(dia, 1);
    $('plano-prova').max = N.somarDias(dia, N.LIMITES.diasDoPlano);
    const pd = est.editandoPlano ? null : planoHoje();
    $('btn-plano-cancelar').hidden = !(est.editandoPlano && est.estado.plano);
    if (!pd) { $('plano-mostrado').hidden = true; $('form-plano').hidden = false; return; }
    $('plano-mostrado').hidden = false;
    $('form-plano').hidden = true;
    const t = textoDoPlanoHoje(pd);
    mudar('plano-hoje', t || `O plano começa ${quando(est.estado.plano.criado)}.`);
    const dias = pd.plano.dias.filter((x) => x.dia >= dia);
    const itens = (dias.length ? dias : pd.plano.dias).map((x) => h('li', { class: x.dia === dia ? 'hoje' : '' },
      h('strong', { texto: N.diaCurto(x.dia) }), ` — ${x.tarefas.map(rotuloTarefa).join('; ')}`));
    itens.push(h('li', { class: pd.plano.prova === dia ? 'hoje' : '' },
      h('strong', { texto: N.diaCurto(pd.plano.prova) }), ' — dia da prova: só uma olhada leve nos cartões, boa noite de sono antes e café da manhã.'));
    $('plano-dias').replaceChildren(...itens);
  }
  $('form-plano').addEventListener('submit', (e) => {
    e.preventDefault();
    erroPlano('');
    const dia = hoje();
    const prova = $('plano-prova').value;
    const assuntos = $('plano-assuntos').value.split('\n').map((x) => x.trim()).filter(Boolean);
    const minutos = Math.round(Number($('plano-minutos').value));
    try {
      if (!N.diaValido(prova)) throw new Error('escolha a data da prova');
      N.montarPlano({ hoje: dia, prova, assuntos, minutos });
    } catch (err) {
      erroPlano(`${maiuscula(err.message)}.`);
      return;
    }
    const p = N.validarPlano({ criado: dia, prova, assuntos, minutos });
    if (!p) { erroPlano('O plano não deu certo: confira a data e os assuntos.'); return; }
    est.estado = { ...est.estado, plano: p };
    est.editandoPlano = false;
    salvar();
    desenharProgresso();
    anunciar('Plano pronto.');
    focarTitulo('t-plano');
  });
  $('btn-plano-outro').addEventListener('click', () => {
    const p = est.estado.plano;
    est.editandoPlano = true;
    if (p) {
      $('plano-prova').value = p.prova > hoje() ? p.prova : '';
      $('plano-minutos').value = String(p.minutos);
      $('plano-assuntos').value = p.assuntos.join('\n');
    }
    erroPlano('');
    desenharPlano();
    $('plano-prova').focus();
  });
  $('btn-plano-cancelar').addEventListener('click', () => { est.editandoPlano = false; erroPlano(''); desenharPlano(); focarTitulo('t-plano'); });
  $('btn-plano-apagar').addEventListener('click', async () => {
    if (!(await confirmar('Apagar o plano até a prova?', 'Apagar'))) return;
    const estado = { ...est.estado };
    delete estado.plano;
    est.estado = estado;
    salvar();
    desenharProgresso();
    focarTitulo('t-plano');
  });

  // ---------------------------------------------------------------------------
  // Importar e exportar
  // ---------------------------------------------------------------------------
  function baixar(nome, texto, tipo = 'application/json;charset=utf-8') {
    const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
    const a = h('a', { href: url, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  $('btn-exportar').addEventListener('click', () => {
    if (est.estragado && est.bruto) {
      baixar(`estudo-estragado-${hoje()}.json`, est.bruto);
      est.estragado = false;
      est.bruto = null;
      status('Baixei o que estava guardado (o arquivo que não abriu). Daqui em diante, o que você fizer fica guardado neste navegador.');
      return;
    }
    const dados = { formato: 'gemini-code-estudo', exportado: hoje(), ...est.estado };
    delete dados.aberto;
    baixar(`estudo-${hoje()}.json`, JSON.stringify(dados, null, 1));
    status(`Baixei os seus ${pl(totalDeCartoes(), 'cartão', 'cartões')} e o progresso (estudo-${hoje()}.json). Para trazer de volta, toque em Importar.`);
  });
  // a cópia do que não abriu (carregar() guardou à parte): a pessoa baixa e, se quiser, apaga
  function lerCopia() {
    try { return localStorage.getItem(CHAVE_ESTRAGADO) || ''; } catch { return ''; }
  }
  function desenharCopia() { $('copia').hidden = !lerCopia(); }
  $('btn-baixar-copia').addEventListener('click', () => {
    const copia = lerCopia();
    desenharCopia();
    if (!copia) return;
    const nome = `estudo-estragado-${hoje()}.json`;
    baixar(nome, copia);
    status(`Baixei a cópia (${nome}). Se não precisar mais dela, toque em "Apagar a cópia".`);
  });
  $('btn-apagar-copia').addEventListener('click', async () => {
    if (!(await confirmar('Apagar a cópia do que não abriu? Não dá para desfazer (baixe antes, se quiser guardar).', 'Apagar'))) return;
    try { localStorage.removeItem(CHAVE_ESTRAGADO); } catch { /* sem acesso ao armazenamento: a cópia fica */ }
    desenharCopia();
    if (lerCopia()) { status('Não deu para apagar a cópia neste navegador.', true); return; }
    status('Apaguei a cópia do que não abriu.');
    focarTitulo('t-hoje');
  });
  $('btn-importar').addEventListener('click', () => $('arquivo').click());
  // v0.93.0: um baralho para o Anki ou para planilha (o núcleo monta o texto; nada sai do navegador)
  $('btn-exportar-baralho').addEventListener('click', async () => {
    const b = baralhoPorId(est.aberto);
    if (!b) return;
    if (!b.cartoes.length) { status('Este baralho ainda não tem cartões para exportar.', true); return; }
    const { valor, dados } = await G.abrirDialogo($('dlg-exportar'), {
      ler: () => { const r = document.querySelector('input[name="exportar-formato"]:checked'); return { formato: r ? r.value : '' }; },
    });
    if (valor !== 'baixar' || !dados) return;
    const base = N.nomeDeArquivo(b.nome);
    const quantos = pl(b.cartoes.length, 'cartão', 'cartões');
    if (dados.formato === 'planilha') {
      baixar(`${base}.csv`, N.paraPlanilha(b), 'text/csv;charset=utf-8');
      status(`Baixei os ${quantos} de "${b.nome}" para planilha (${base}.csv): a 1ª coluna é a pergunta, a 2ª a resposta.`);
    } else if (dados.formato === 'anki') {
      baixar(`${base}-anki.txt`, N.paraAnki(b), 'text/plain;charset=utf-8');
      status(`Baixei os ${quantos} de "${b.nome}" para o Anki (${base}-anki.txt). No Anki: Arquivo › Importar.`);
    }
  });
  /** Uma cópia inteira (a exportação): junta os baralhos pelo nome, sem repetir cartões, e soma o que faltar. */
  function mesclar(x) {
    const dia = hoje();
    const { estado: vindo, descartados } = N.validarEstado(x, { hoje: dia });
    const atual = est.estado;
    const baralhos = atual.baralhos.map((b) => ({ ...b, cartoes: b.cartoes.slice() }));
    let noTotal = baralhos.reduce((s, b) => s + b.cartoes.length, 0);
    let novosB = 0;
    let novosC = 0;
    let fora = 0;
    for (const vb of vindo.baralhos) {
      let alvo = baralhos.find((b) => b.nome.toLowerCase() === vb.nome.toLowerCase());
      if (!alvo) {
        if (baralhos.length >= N.LIMITES.baralhos) { fora += vb.cartoes.length; continue; }
        alvo = { ...vb, id: baralhos.some((b) => b.id === vb.id) ? N.novoId('b') : vb.id, cartoes: [] };
        baralhos.push(alvo);
        novosB++;
      }
      const chaves = new Set(alvo.cartoes.map(chaveDe));
      const ids = new Set(alvo.cartoes.map((c) => c.id));
      for (const c of vb.cartoes) {
        const k = chaveDe(c);
        if (chaves.has(k)) continue;
        if (alvo.cartoes.length >= N.LIMITES.cartoesPorBaralho || noTotal >= N.LIMITES.cartoesNoTotal) { fora++; continue; }
        chaves.add(k);
        alvo.cartoes.push(ids.has(c.id) ? { ...c, id: N.novoId('c') } : c);
        ids.add(c.id);
        noTotal++;
        novosC++;
      }
    }
    // os dias: o maior de cada número (importar a mesma cópia duas vezes não conta em dobro)
    const dias = { ...atual.dias };
    for (const [k, v] of Object.entries(vindo.dias)) {
      const a = dias[k];
      dias[k] = a ? Object.fromEntries(Object.keys(v).map((c) => [c, Math.max(a[c] || 0, v[c] || 0)])) : v;
    }
    const vistos = new Set(atual.historico.map((y) => JSON.stringify(y)));
    const historico = [...atual.historico, ...vindo.historico.filter((y) => !vistos.has(JSON.stringify(y)))]
      .sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0)).slice(-N.LIMITES.historico);
    const novo = { ...atual, baralhos, dias, historico };
    if (!novo.plano && vindo.plano) novo.plano = vindo.plano;
    est.estado = N.validarEstado(novo, { hoje: dia }).estado;
    delete est.estado.aberto;
    if (!salvar()) return;
    status(`Importei ${pl(novosC, 'cartão', 'cartões')}${novosB ? ` (${pl(novosB, 'baralho novo', 'baralhos novos')})` : ''}`
      + `${fora ? `; ${pl(fora, 'não coube', 'não couberam')} (o limite)` : ''}`
      + `${descartados ? `; ${pl(descartados, 'baralho estragado ficou', 'baralhos estragados ficaram')} de fora` : ''}.`);
  }
  async function importarCartoes(cartoes, ignoradas, nomeBase, motivo = 'sem separador') {
    if (!cartoes.length) { status('Nenhum cartão no arquivo (uma linha por cartão: pergunta ; resposta).', true); return; }
    const d = await pedirBaralho({ titulo: `Importar ${pl(cartoes.length, 'cartão', 'cartões')} para o baralho`, nome: nomeBase, materia: est.estado.materia, juntar: true });
    if (!d) return;
    const existente = est.estado.baralhos.find((b) => b.nome.toLowerCase() === d.nome.toLowerCase());
    const cabe = cartoes.slice(0, N.LIMITES.cartoesPorBaralho);
    const r = guardar({ nome: d.nome, ...(d.materia && !existente ? { materia: d.materia } : {}), cartoes: cabe });
    if (r.erro) { status(r.erro, true); return; }
    if (r.salvo) status(`${textoGuardado({ ...r, cortados: r.cortados + cartoes.length - cabe.length }).replace(/\.$/, '')}${ignoradas ? `; ${pl(ignoradas, 'linha ficou', 'linhas ficaram')} de fora (${motivo})` : ''}.`);
  }
  $('arquivo').addEventListener('change', async () => {
    const f = $('arquivo').files && $('arquivo').files[0];
    $('arquivo').value = '';
    if (!f) return;
    if (f.size > N.MAX_GUARDADO) { status('Arquivo grande demais (até 8 MB).', true); return; }
    let txt;
    try { txt = await f.text(); } catch { status('Não deu para ler o arquivo.', true); return; }
    const nomeBase = N.linha(String(f.name || '').replace(/\.[a-z0-9]{1,5}$/i, ''), N.LIMITES.nome) || 'Importados';
    if (/\.json$/i.test(f.name) || /^\s*[[{]/.test(txt)) {
      let x;
      try { x = JSON.parse(txt); } catch { status('O arquivo .json não abriu (o texto está estragado).', true); return; }
      if (Array.isArray(x)) await importarCartoes(x.filter((c) => c && typeof c === 'object'), 0, nomeBase);
      else if (x && typeof x === 'object' && Array.isArray(x.baralhos)) mesclar(x);
      else if (x && typeof x === 'object' && Array.isArray(x.cartoes)) await importarCartoes(x.cartoes.filter((c) => c && typeof c === 'object'), 0, N.linha(x.nome, N.LIMITES.nome) || nomeBase);
      else { status('Este .json não é dos cartões do modo de estudo.', true); return; }
    } else {
      // v0.93.0: o Anki (os cabeçalhos dele), uma planilha ou a lista "pergunta ; resposta" — o núcleo decide
      const r = N.lerArquivoDeCartoes(txt, f.name);
      await importarCartoes(r.cartoes, r.ignoradas, r.nome || nomeBase, r.formato === 'texto' ? 'sem separador' : 'sem pergunta ou sem resposta');
    }
    redesenhar();
  });

  // ---------------------------------------------------------------------------
  // O tutor (o chat do site com o modo de estudo; o servidor confere tudo de novo)
  // ---------------------------------------------------------------------------
  const iaLista = $('ia-lista');
  const ESTREITA = window.matchMedia('(max-width: 899px)');
  function rolar() { iaLista.scrollTop = iaLista.scrollHeight; }
  function msg(classe, texto) {
    const li = h('li', { class: `ia-msg ${classe}` });
    if (classe === 'ia' && G) li.append(G.montarMarkdown(G.analisarMarkdown(texto))); else li.textContent = texto;
    iaLista.append(li);
    rolar();
    return li;
  }
  function marcarIA(ocupada) {
    est.iaOcupada = ocupada;
    $('ia-enviar').textContent = ocupada ? 'Parar' : 'Enviar';
    for (const c of document.querySelectorAll('#ia-chips .chip')) c.disabled = ocupada;
  }
  /** No celular o painel cobre a página: o que está atrás fica inerte (o Tab não passa para trás dele). */
  function ajustarInerte() {
    const sim = !$('ia').hidden && ESTREITA.matches;
    $('topo').inert = sim;
    $('principal').inert = sim;
  }
  function abrirIA(abrir = true, { focar = true } = {}) {
    const painel = $('ia');
    const focoDentro = painel.contains(document.activeElement);
    painel.hidden = !abrir;
    $('app').classList.toggle('com-ia', abrir);
    $('btn-ia').setAttribute('aria-expanded', String(abrir));
    ajustarInerte();
    if (abrir && (focar || ESTREITA.matches)) $('ia-texto').focus();
    else if (!abrir && focoDentro) $('btn-ia').focus();
  }
  const fecharIANoCelular = () => { if (ESTREITA.matches) abrirIA(false); };
  ESTREITA.addEventListener('change', ajustarInerte);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('ia').hidden && !document.querySelector('dialog[open]')) abrirIA(false);
  });
  function cartaoPergunta(ev) {
    const li = h('li', { class: 'ia-pergunta' });
    const responderPedido = async (resposta) => {
      li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        const res = await api('/api/confirmar', { id: ev.id, resposta });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        li.append(h('p', { texto: resposta === 's' ? 'Permitido.' : 'Não permitido.' }));
      } catch (e) { li.append(h('p', { texto: e.message })); }
    };
    li.append(h('strong', { texto: 'O tutor pede a sua permissão' }), h('pre', { texto: String(ev.texto || '') }),
      h('div', { class: 'botoes' }, botao('Permitir', () => responderPedido('s'), 'botao pequeno primario'), botao('Não permitir', () => responderPedido('n'))));
    iaLista.append(li);
    rolar();
  }
  const NAO_FICOU = 'Está na página, mas não ficou guardado neste navegador: veja o aviso no alto da página.';
  function propostaDeCartoes(baralho) {
    let b;
    try { b = N.validarBaralho(baralho, { hoje: hoje() }); } catch { return; }
    const botoes = h('div', { class: 'botoes' });
    const li = h('li', { class: 'ia-proposta' },
      h('strong', { texto: `O tutor fez ${pl(b.cartoes.length, 'cartão', 'cartões')}: ${b.nome}` }),
      h('ol', {}, ...b.cartoes.slice(0, 5).map((c) => h('li', { texto: `${N.linha(c.frente, 120)} → ${N.linha(c.verso, 120)}` }))),
      b.cartoes.length > 5 ? h('p', { texto: `e mais ${b.cartoes.length - 5}.` }) : null,
      botoes);
    const guardarBtn = botao(`Guardar ${pl(b.cartoes.length, 'cartão', 'cartões')}`, () => {
      const r = guardar(b);
      if (r.erro) { li.append(h('p', { texto: r.erro })); return; }
      guardarBtn.disabled = true;
      guardarBtn.textContent = r.salvo ? 'Guardado' : 'Na página';
      li.insertBefore(h('p', { texto: r.salvo ? textoGuardado(r) : NAO_FICOU }), botoes);
      botoes.append(botao('Revisar agora', () => { fecharIANoCelular(); comecarRevisao(r.id); }, 'botao pequeno'));
      redesenhar();
    }, 'botao pequeno primario');
    botoes.append(guardarBtn);
    iaLista.append(li);
    rolar();
  }
  function propostaDeQuiz(quiz) {
    let q;
    try { q = N.validarQuiz(quiz); } catch { return; }
    est.proposto = q;
    if (est.aba === 'quiz' && !est.quiz) desenharQuiz();
    const li = h('li', { class: 'ia-proposta' },
      h('strong', { texto: 'O tutor fez um quiz' }),
      h('p', { texto: `"${q.titulo}" — ${pl(q.perguntas.length, 'pergunta', 'perguntas')}.` }),
      h('div', { class: 'botoes' }, botao('Fazer o quiz', async () => {
        if (await comecarQuiz(q)) { est.proposto = null; fecharIANoCelular(); }
      }, 'botao pequeno primario')));
    iaLista.append(li);
    rolar();
  }
  function propostaDePlano(plano) {
    const p = plano && typeof plano === 'object' ? N.validarPlano({ criado: hoje(), prova: plano.prova, assuntos: plano.assuntos, minutos: plano.minutos }) : null;
    if (!p) return;
    const botoes = h('div', { class: 'botoes' });
    const li = h('li', { class: 'ia-proposta' },
      h('strong', { texto: 'O tutor fez o plano até a prova' }),
      h('p', { texto: `Prova: ${N.diaCurto(p.prova)} · ${pl(p.assuntos.length, 'assunto', 'assuntos')} · ${p.minutos} min por dia.` }),
      botoes);
    const guardarBtn = botao('Guardar o plano', async () => {
      if (est.estado.plano && !(await confirmar('Trocar o plano que você já tem por este?', 'Trocar'))) return;
      est.estado = { ...est.estado, plano: p };
      est.editandoPlano = false;
      const salvo = salvar();
      guardarBtn.disabled = true;
      guardarBtn.textContent = salvo ? 'Guardado' : 'Na página';
      li.insertBefore(h('p', { texto: salvo ? 'Guardado: o plano aparece em Progresso e no "Hoje" dos cartões.' : NAO_FICOU }), botoes);
      botoes.append(botao('Ver o plano', () => { fecharIANoCelular(); trocarAba('progresso'); focarTitulo('t-plano'); }, 'botao pequeno'));
      redesenhar();
    }, 'botao pequeno primario');
    botoes.append(guardarBtn);
    iaLista.append(li);
    rolar();
  }
  /** O que está aberto, para o tutor (o servidor confere cada campo e corta os textos). */
  function contexto() {
    const dia = hoje();
    const ctx = { nivel: est.estado.nivel, materia: est.estado.materia, aba: est.aba };
    const atual = est.vista === 'revisao' ? cartaoAtual() : null;
    const b = atual ? atual.b : est.vista === 'baralho' ? baralhoPorId(est.aberto) : null;
    if (b && est.aba === 'cartoes') {
      const k = N.contagem(b, { hoje: dia });
      ctx.baralho = {
        nome: b.nome, total: k.total, vencidos: k.vencidos, novos: k.novos, dominados: k.dominados,
        dificeis: N.dificeis(b).map((c) => ({ frente: N.linha(c.frente, 200), verso: N.linha(c.verso, 200), erros: Math.min(100000, c.erros) })),
      };
      if (b.materia) ctx.baralho.materia = b.materia;
    }
    if (atual && est.aba === 'cartoes') {
      const revelado = Boolean(est.rev && est.rev.revelado);
      ctx.cartao = { frente: atual.c.frente, verso: atual.c.verso, revelado };
      // v0.92.0: o que a pessoa respondeu antes de virar vai só DEPOIS de virar (antes, o tutor dá dicas sem julgar)
      if (revelado && est.rev.resposta) ctx.cartao.resposta = est.rev.resposta;
    }
    const resumoQuiz = (q, respostas, terminado) => {
      const r = N.corrigir(q, respostas);
      const respondidas = r.itens.filter((x) => x.escolhida !== null || terminado);
      return {
        titulo: q.titulo, total: r.total, acertos: r.acertos, terminado,
        erradas: r.itens.map((x, i) => ({ x, p: q.perguntas[i] })).filter(({ x }) => !x.ok && respondidas.includes(x)).slice(0, N.LIMITES.erradas)
          .map(({ x, p }) => ({ pergunta: N.linha(p.pergunta, 300), certa: p.opcoes[p.certa], escolhida: x.escolhida === null ? '' : p.opcoes[x.escolhida] })),
      };
    };
    if (est.quiz) ctx.quiz = resumoQuiz(est.quiz.q, est.quiz.respostas, false);
    else if (est.ultimoQuiz) ctx.quiz = resumoQuiz(est.ultimoQuiz.q, est.ultimoQuiz.r.itens.map((x) => x.escolhida), true);
    const t = decorridoFoco();
    if (t >= 0.5) {
      const p = N.posicaoNoFoco(cfgFoco(), t);
      ctx.foco = { fase: p.fase, restante: Math.round(p.restante), ciclo: Math.min(1000, p.ciclo), pausado: !focoRodando() };
    }
    const d = est.estado.dias[dia];
    ctx.minutosHoje = Math.min(24 * 60, d ? d.foco : 0);
    ctx.sequencia = Math.min(10000, N.sequencia(est.estado.dias, dia));
    return ctx;
  }
  async function pedirIA(pedido) {
    pedido = String(pedido || '').trim();
    if (!pedido || est.iaOcupada) return;
    if (!api) { msg('erro', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code estudo): o tutor precisa dele. Os cartões, o quiz e o foco funcionam sem ele.'); return; }
    marcarIA(true);
    msg('voce', pedido);
    const st = msg('status', 'O tutor está pensando…');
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
      const res = await api('/api/conversa', { texto: pedido, estudo: contexto() });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro || `HTTP ${res.status}`); }
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { resposta += ev.texto || ''; mostrar(false); } else if (ev.tipo === 'ferramenta') st.textContent = ev.nome === 'estudo' ? 'O tutor está preparando…' : `Usando: ${ev.nome}`;
        else if (ev.tipo === 'pergunta') cartaoPergunta(ev);
        else if (ev.tipo === 'estudo') {
          if (ev.baralho) propostaDeCartoes(ev.baralho);
          if (ev.quiz) propostaDeQuiz(ev.quiz);
          if (ev.plano) propostaDePlano(ev.plano);
        } else if (ev.tipo === 'resposta') { if (ev.texto) resposta = ev.texto; if (ev.interrompido) resposta = `${resposta}\n\n(parado)`; } else if (ev.tipo === 'erro') {
          msg('erro', ev.chave ? G.FALTA_CHAVE : (ev.texto || 'Erro.'));
        }
      }
      mostrar(true);
      st.remove();
    } catch (e) { st.remove(); msg('erro', `Não deu: ${e.message}`); } finally { marcarIA(false); }
  }
  $('ia-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (est.iaOcupada) { if (api) api('/api/parar', {}).catch(() => {}); return; }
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

  // outra aba (o "Guardar" do chat, outra página do estudo) mudou o que está guardado: lê de novo
  window.addEventListener('storage', (e) => {
    if (e.key === CHAVE) { carregar(); redesenhar(); } else if (e.key === CHAVE_ESTRAGADO) desenharCopia();
    else if (e.key === CHAVE_FOCO) {
      carregarFoco();
      desenharFoco();
      if (focoRodando()) garantirRelogio(); else pararRelogio();
    }
  });
  // de volta à página (o dia pode ter virado, a parte do foco pode ter acabado)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tique(); redesenhar(); } });

  // ---------------------------------------------------------------------------
  // Começo
  // ---------------------------------------------------------------------------
  carregar();
  carregarPref();
  carregarFoco();
  carregarQuiz();
  preencherFoco();
  let abaInicial = est.aba;
  if (est.estado.aberto && baralhoPorId(est.estado.aberto)) {
    // o "Guardar" do chat abre o baralho que acabou de guardar
    est.aberto = est.estado.aberto;
    est.vista = 'baralho';
    abaInicial = 'cartoes';
    const estado = { ...est.estado };
    delete estado.aberto;
    est.estado = estado;
    salvar();
  } else if (focoRodando()) abaInicial = 'foco';
  else if (est.quiz) { abaInicial = 'quiz'; est.vistaQuiz = 'rodando'; }
  for (const [k, id] of Object.entries(VISTAS)) $(id).hidden = k !== est.vista;
  trocarAba(abaInicial);
  tique(); // uma parte do foco que acabou com a página fechada
  if (focoRodando()) garantirRelogio();

  window.__estudo = Object.freeze({
    est, comecarRevisao, comecarQuiz, pedirIA, tique, contexto, trocarAba,
    /** Só para os testes: troca o que está guardado (passa pelo validador, como o que vem do navegador). */
    usar(estado) { est.estado = N.validarEstado(estado, { hoje: hoje() }).estado; salvar(); redesenhar(); },
    /** Só para os testes: adianta o relógio. */
    avancar(segundos) { est.desvio += Number(segundos) * 1000; tique(); },
  });
})();
