/* dia.js (v0.69.0) — "Meu dia": a agenda de hoje e de amanhã (todas as agendas marcadas no Google Agenda), as
 * tarefas e os e-mails não lidos, pela API do site (/api/google/*). Nada disto vai para a IA. Tudo montado elemento por
 * elemento (textContent); os links só abrem os endereços do próprio Google (conferidos aqui e no servidor).
 * O compromisso novo vira o link do Google Agenda preenchido: o toque da pessoa abre, e quem salva é ela.
 * v0.70.0: o painel da manhã — o próximo compromisso em destaque, "Ouvir o meu dia" (a voz do navegador, nada sai do
 * aparelho), a previsão do tempo da cidade escolhida (/api/tempo) e o versículo do dia (a Bíblia instalada).
 * v0.72.0: procurar no Google (os e-mails, os arquivos do Drive e os compromissos), ler um e-mail ou um arquivo na
 * própria página (o leitor, com "Ouvir") e avisar antes de um compromisso (um lembrete de uma vez, das rotinas). */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();

  const criar = (tag, classe, texto) => {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code site)');
    const r = await api(caminho, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
    return d;
  }

  // só os endereços do próprio Google (o Gmail, o Google Agenda, o Drive e os seus editores, e a página de autorizar)
  const LINKS_OK = [
    /^https:\/\/mail\.google\.com\/mail\//, /^https:\/\/calendar\.google\.com\//, /^https:\/\/www\.google\.com\/calendar\//,
    /^https:\/\/(?:docs|drive)\.google\.com\//, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/,
  ];
  function linkGoogle(url) {
    const u = String(url || '');
    if (!u || u.length > 4000 || /[\s<>"`]/.test(u)) return '';
    return LINKS_OK.some((r) => r.test(u)) ? u : '';
  }
  const desenho = (nome) => window.DesenhosNucleo.svg(nome, document);
  /** O link que abre no Google, com o nome de quem ele abre (o texto curto se repete em cada linha). */
  function link(url, texto, onde, nome) {
    const href = linkGoogle(url);
    if (!href) return null;
    const a = criar('a', 'abrir', texto);
    a.append(desenho('fora'));
    a.setAttribute('aria-label', `Abrir no ${onde}: ${nome}`);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }

  const p2 = (n) => String(n).padStart(2, '0');
  const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dataLonga = (d) => `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
  const horaDe = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const mesmoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const diaIso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const br = (iso) => String(iso || '').split('-').reverse().slice(0, 2).join('/');
  /** "hoje 09:05", "ontem 20:00", "12/11" */
  function quandoCurto(iso, agora) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    if (mesmoDia(d, agora)) return `hoje ${horaDe(iso)}`;
    const ontem = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1);
    if (mesmoDia(d, ontem)) return `ontem ${horaDe(iso)}`;
    return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
  }

  /** Quando é um evento, para a coluna da hora: "15:00–16:00", "dia todo", ou o texto inteiro (vários dias). `comDia`:
   * o texto com o dia ("qua 25/11 15:00–16:00"), para a busca (que mistura os dias). */
  function quandoDoEvento(e, comDia = false) {
    const ini = new Date(e.inicio);
    const fim = new Date(e.fim);
    if (comDia) return String(e.quando || '').replace(' (o dia todo)', ', o dia todo');
    if (e.diaTodo) return / a /.test(String(e.quando || '')) ? String(e.quando).replace(' (o dia todo)', '') : 'dia todo';
    if (!Number.isNaN(fim.getTime()) && !mesmoDia(ini, fim)) return String(e.quando || '');
    return `${horaDe(e.inicio)}–${horaDe(e.fim)}`;
  }
  // v0.72.0: a terceira coluna de cada linha junta as ações (abrir, ler, avisar)
  function acoesDaLinha(...itens) {
    const caixa = criar('div', 'acoes-item');
    for (const x of itens) if (x) caixa.append(x);
    return caixa;
  }
  function botaoDaLinha(texto, rotulo, aoTocar, classe = '') {
    const b = criar('button', `acao-item${classe ? ` ${classe}` : ''}`, texto);
    b.type = 'button';
    b.setAttribute('aria-label', rotulo);
    b.addEventListener('click', aoTocar);
    return b;
  }
  function itemEvento(e, { comDia = false } = {}) {
    const nome = e.titulo || '(sem título)';
    const li = criar('li', `evento${e.passou ? ' passou' : ''}`);
    li.append(criar('span', 'quando', quandoDoEvento(e, comDia)));
    const corpo = criar('div', 'corpo');
    corpo.append(criar('span', 'principal-texto', nome));
    const det = [e.local, e.agenda, e.passou ? 'já passou' : ''].filter(Boolean).join(' · ');
    if (det) corpo.append(criar('span', 'detalhe', det));
    li.append(corpo);
    // v0.72.0: avisar antes (só os com hora que ainda vão começar)
    const aviso = avisoDe(e);
    const botaoAvisar = aviso || podeAvisar(e)
      ? botaoDaLinha(aviso ? `aviso ${horaDe(aviso.quando)}` : 'avisar', aviso ? `Mudar ou tirar o aviso ${horaDe(aviso.quando)} de ${nome}` : `Avisar antes de ${nome}`, () => avisar(e), aviso ? 'marcado' : '')
      : null;
    if (botaoAvisar) botaoAvisar.prepend(desenho('sino'));
    li.append(acoesDaLinha(botaoAvisar, link(e.link, 'abrir', 'Google Agenda', nome)));
    return li;
  }
  function itemTarefa(t) {
    const li = criar('li', 'tarefa');
    li.append(criar('span', `quando${t.prazo ? '' : ' sem-data'}`, t.prazo ? br(t.prazo) : 'sem prazo'));
    const corpo = criar('div', 'corpo');
    const titulo = criar('span', 'principal-texto');
    if (t.situacao === 'atrasada') titulo.append(criar('span', 'selo atrasada', 'atrasada'));
    if (t.situacao === 'hoje') titulo.append(criar('span', 'selo hoje', 'hoje'));
    titulo.append(document.createTextNode(t.titulo || ''));
    corpo.append(titulo);
    const det = [t.notas, t.lista].filter(Boolean).join(' · ');
    if (det) corpo.append(criar('span', 'detalhe', det));
    li.append(corpo);
    return li;
  }
  function itemEmail(m, agora) {
    const li = criar('li', 'email');
    li.append(criar('span', 'quando', quandoCurto(m.data, agora)));
    const corpo = criar('div', 'corpo');
    corpo.append(criar('span', 'principal-texto', m.assunto || '(sem assunto)'));
    corpo.append(criar('span', 'detalhe', [m.de, m.trecho].filter(Boolean).join(' — ')));
    li.append(corpo);
    // v0.72.0: ler aqui mesmo (o leitor), ou abrir no Gmail
    const ler = m.id ? botaoDaLinha('ler', `Ler o e-mail ${m.assunto || ''}`.trim(), () => abrirLeitor('email', m.id)) : null;
    li.append(acoesDaLinha(ler, link(m.link, 'Gmail', 'Gmail', m.assunto || '(sem assunto)')));
    return li;
  }
  // v0.71.0: um arquivo do Drive (o nome, o tipo e quando mudou; abrir leva ao próprio Drive). v0.72.0: "ler" mostra o
  // texto aqui (documento, planilha, apresentação e texto)
  function itemArquivo(f, agora) {
    const li = criar('li', 'arquivo');
    li.append(criar('span', 'quando', quandoCurto(f.modificado, agora)));
    const corpo = criar('div', 'corpo');
    corpo.append(criar('span', 'principal-texto', f.nome || '(sem nome)'));
    if (f.tipo) corpo.append(criar('span', 'detalhe', f.tipo));
    li.append(corpo);
    const ler = f.id && f.legivel ? botaoDaLinha('ler', `Ler o arquivo ${f.nome || ''}`.trim(), () => abrirLeitor('arquivo', f.id)) : null;
    li.append(acoesDaLinha(ler, link(f.link, 'abrir', 'Google Drive', f.nome || '(sem nome)')));
    return li;
  }
  function preencher(lista, vazio, itens, fazer) {
    $(lista).textContent = '';
    for (const x of itens) $(lista).append(fazer(x));
    $(vazio).hidden = itens.length > 0;
  }

  // ---------------------------------------------------------------------------
  // o dia
  // ---------------------------------------------------------------------------
  let carregadoEm = 0;
  let carregando = false;
  let ultimoDia = null; // o último dia lido (para o banner do próximo compromisso e o "Ouvir")
  /** `aviso`: o que fica no status depois de carregar (ex.: "Pronto: o Google está conectado"). */
  async function carregarDia({ aviso = '', forcar = false } = {}) {
    if (carregando) return;
    carregando = true;
    status(aviso ? `${aviso} Lendo o seu dia…` : 'Lendo o seu dia…');
    try {
      const d = await chamar('/api/google/dia', forcar ? { forcar: true } : {});
      if (!d.conectado) { mostrarConectar(d.estado || {}); status(''); return; }
      $('conectar').hidden = true;
      $('conteudo').hidden = false;
      const agora = new Date(d.agora);
      const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
      $('t-hoje').textContent = `Hoje — ${dataLonga(agora)}`;
      $('t-amanha').textContent = `Amanhã — ${dataLonga(amanha)}`;
      const tem = (s) => Array.isArray(d.servicos) && d.servicos.includes(s);
      $('conta').textContent = `Conectado${d.conta ? ` (${d.conta})` : ''}. Atualizado às ${horaDe(d.agora)}.`;
      if (tem('agenda') && Array.isArray(d.hoje)) {
        // desenhados depois dos avisos (redesenharEventos), para cada linha saber do seu
      } else {
        for (const [l, v] of [['lista-hoje', 'hoje-vazio'], ['lista-amanha', 'amanha-vazio']]) { $(l).textContent = ''; $(v).hidden = false; }
        if (!tem('agenda')) { $('hoje-vazio').textContent = 'A agenda não foi autorizada (toque em Conectar ao Google de novo e marque a agenda).'; $('amanha-vazio').hidden = true; }
      }
      $('secao-tarefas').hidden = !tem('tarefas');
      if (Array.isArray(d.tarefas)) preencher('lista-tarefas', 'tarefas-vazio', d.tarefas, itemTarefa);
      $('secao-emails').hidden = !tem('gmail');
      if (d.emails) {
        $('t-emails').textContent = `E-mails não lidos (${d.emails.naoLidos} na caixa de entrada)`;
        // v0.70.0: a Principal primeiro (sem promoções e redes sociais)
        $('emails-onde').textContent = d.emails.onde === 'principal' ? 'Os mais novos da Principal (sem promoções e redes sociais).' : 'Os mais novos da caixa de entrada.';
        // v0.71.0: a contagem diz que há não lidos, mas a busca não trouxe nenhum (nem na Principal, nem na caixa toda)
        $('emails-vazio').textContent = d.emails.naoLidos ? 'Os não lidos não apareceram na busca: abra o Gmail para ver.' : 'Nenhum e-mail não lido na caixa de entrada.';
        preencher('lista-emails', 'emails-vazio', d.emails.lista || [], (m) => itemEmail(m, agora));
      }
      // v0.71.0: o Drive (conectado: os recentes; não: o convite, se a pessoa não disse "agora não")
      const comDrive = tem('drive');
      $('secao-drive').hidden = !comDrive && semConviteDoDrive();
      $('t-drive').textContent = comDrive ? 'Recentes no Drive' : 'Google Drive';
      $('drive-oferta').hidden = comDrive;
      $('lista-drive').hidden = !comDrive;
      if (comDrive && Array.isArray(d.drive)) preencher('lista-drive', 'drive-vazio', d.drive, (f) => itemArquivo(f, agora));
      else { $('lista-drive').textContent = ''; $('drive-vazio').hidden = true; }
      ultimoDia = d;
      // v0.72.0: os avisos marcados (e a faixa, se o serviço de rotinas estiver desligado)
      avisos = Array.isArray(d.avisos) ? d.avisos : [];
      mostrarFaixaServico(d);
      redesenharEventos();
      atualizarProximo();
      mostrarResumo();
      $('btn-ouvir').hidden = !(G && G.podeFalar());
      const erros = Object.entries(d.erros || {}).map(([k, v]) => `${{ agenda: 'Agenda', agendas: 'Agendas', tarefas: 'Tarefas', emails: 'E-mails', drive: 'Drive' }[k] || k}: ${v}`);
      $('erros').hidden = !erros.length;
      $('erros').textContent = erros.join(' · ');
      carregadoEm = Date.now();
      status(aviso);
    } catch (e) {
      status(`Não consegui ler o seu dia: ${e.message}`, true);
    } finally {
      carregando = false;
    }
  }

  // ---------------------------------------------------------------------------
  // v0.70.0: o próximo compromisso (conta na hora do aparelho, a cada 30 s)
  // ---------------------------------------------------------------------------
  /** "40 min", "1h20", "3 h" */
  function falta(ms) {
    const min = Math.max(1, Math.round(ms / 60000));
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h}h${p2(m)}` : `${h} h`;
  }
  function atualizarProximo() {
    const el = $('proximo');
    const lista = ultimoDia && Array.isArray(ultimoDia.hoje) ? ultimoDia.hoje.filter((e) => !e.diaTodo) : [];
    const agora = Date.now();
    const quando = (iso) => new Date(iso).getTime();
    const agoraMesmo = lista.find((e) => quando(e.inicio) <= agora && agora < quando(e.fim));
    const proximo = lista.filter((e) => quando(e.inicio) > agora).sort((a, b) => quando(a.inicio) - quando(b.inicio))[0];
    el.classList.toggle('agora', Boolean(agoraMesmo));
    const partes = [];
    if (agoraMesmo) {
      partes.push(['proximo-falta', 'Agora'], ['so-leitor', ': '], ['proximo-titulo', agoraMesmo.titulo], ['so-leitor', ' ('], ['proximo-detalhe', `até ${horaDe(agoraMesmo.fim)}`], ['so-leitor', ')']);
      if (proximo) partes.push(['so-leitor', ' · '], ['proximo-detalhe', `depois, às ${horaDe(proximo.inicio)}: ${proximo.titulo}`]);
    } else if (proximo) {
      partes.push(['proximo-falta', `Daqui a ${falta(quando(proximo.inicio) - agora)}`], ['so-leitor', ': '], ['proximo-titulo', proximo.titulo],
        ['so-leitor', ' ('], ['proximo-detalhe', [horaDe(proximo.inicio), proximo.local].filter(Boolean).join(', ')], ['so-leitor', ')']);
    } else if (lista.length) partes.push(['proximo-detalhe', 'Nada mais na agenda hoje.']);
    // o mesmo texto não é escrito de novo: o leitor de tela falaria a cada 30 segundos
    if (partes.map(([, x]) => x).join('') !== el.textContent) el.replaceChildren(...partes.map(([classe, x]) => criar('span', classe, x)));
    el.hidden = !partes.length;
  }
  setInterval(() => { if (ultimoDia) { atualizarProximo(); mostrarResumo(); } }, 30000);

  // ---------------------------------------------------------------------------
  // v0.114.0: o dia em números, logo no alto: um toque leva para a parte de cada um (no celular, a página é comprida)
  // ---------------------------------------------------------------------------
  function irPara(id) {
    const titulo = $(id).querySelector('h2');
    titulo.tabIndex = -1;
    titulo.focus({ preventScroll: true });
    $(id).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function mostrarResumo() {
    const d = ultimoDia;
    if (!d) return;
    const itens = [];
    if (Array.isArray(d.hoje)) itens.push(['agenda', d.hoje.filter((e) => e.diaTodo || new Date(e.fim).getTime() > Date.now()).length, 'na agenda', 'secao-hoje']);
    if (Array.isArray(d.tarefas)) itens.push(['lista', d.tarefas.length, plural(d.tarefas.length, 'tarefa', 'tarefas'), 'secao-tarefas']);
    if (d.emails) itens.push(['carta', d.emails.naoLidos, plural(d.emails.naoLidos, 'não lido', 'não lidos'), 'secao-emails']);
    // com uma cidade escolhida, o lugar dela fica guardado enquanto a previsão não vem
    if (cidadeAtual) {
      const h = tempoAtual && tempoAtual.hoje;
      itens.push([window.DesenhosNucleo.doTempo(h && h.condicao), h && h.max !== null && h.max !== undefined ? `${h.max}°` : '…', cidadeAtual.nome, 'secao-tempo']);
    }
    const caixa = $('resumo');
    const agora = JSON.stringify(itens);
    if (caixa.dataset.itens === agora) return; // nada mudou: o foco de quem está num deles fica
    caixa.dataset.itens = agora;
    caixa.replaceChildren(...itens.map(([nome, numero, texto, destino]) => {
      const b = criar('button', 'resumo-item');
      b.type = 'button';
      b.append(desenho(nome), criar('strong', '', String(numero)), document.createTextNode(' '), criar('span', '', texto));
      b.addEventListener('click', () => irPara(destino));
      return b;
    }));
    caixa.hidden = !itens.length;
  }

  // ---------------------------------------------------------------------------
  // v0.70.0: o tempo (a cidade escolhida fica neste aparelho) e o versículo do dia
  // ---------------------------------------------------------------------------
  let tempoAtual = null;
  let cidadeAtual = null; // a escolhida: { nome, lat, lon }
  let versiculoAtual = null;
  /** Um dia da previsão (ou só um aviso, em `texto`): o quadro dele, com o desenho do tempo. */
  function mostrarTempo(id, { dia = null, rotulo = '', texto = '' }) {
    const el = $(id);
    const quadro = el.parentElement;
    quadro.hidden = !dia && !texto;
    el.textContent = texto;
    quadro.classList.toggle('so-texto', !dia);
    if (!dia) return;
    const resto = [dia.condicao || '', dia.chuva !== null && dia.chuva !== undefined ? `chance de chuva: ${dia.chuva}%` : ''].filter(Boolean);
    el.append(criar('span', 'tempo-quando', rotulo), criar('span', 'so-leitor', ': '), criar('strong', '', `${dia.max ?? '?'}°`), criar('span', 'tempo-min', ` / ${dia.min ?? '?'}°`));
    for (const x of resto) el.append(criar('span', 'so-leitor', ', '), criar('span', 'tempo-resto', x));
    quadro.querySelector('.ladrilho').replaceChildren(desenho(window.DesenhosNucleo.doTempo(dia.condicao)));
  }
  async function carregarTempo(cidade) {
    tempoAtual = null;
    cidadeAtual = cidade || null;
    mostrarResumo();
    // v0.112.0: os dois quadros guardam o lugar enquanto a previsão não vem (o que está embaixo não pula)
    if (!cidade) { mostrarTempo('tempo-hoje', {}); mostrarTempo('tempo-amanha', {}); return; }
    if ($('tempo-hoje').parentElement.hidden) { mostrarTempo('tempo-hoje', { texto: 'Lendo a previsão…' }); mostrarTempo('tempo-amanha', { texto: '\u00a0' }); }
    try {
      const t = await chamar('/api/tempo', { lugar: { nome: cidade.nome, lat: cidade.lat, lon: cidade.lon } });
      if (cidade !== cidadeAtual) return; // já escolheu outra: a resposta que chegou tarde não vale
      tempoAtual = t;
      mostrarTempo('tempo-hoje', { dia: t.hoje, rotulo: `Hoje em ${t.cidade}` });
      mostrarTempo('tempo-amanha', { dia: t.amanha, rotulo: 'Amanhã' });
    } catch (e) {
      if (cidade !== cidadeAtual) return;
      mostrarTempo('tempo-hoje', { texto: `Não consegui a previsão agora: ${e.message}` });
      mostrarTempo('tempo-amanha', {});
    }
    mostrarResumo();
  }
  async function iniciarTempo() {
    let capitais;
    try { capitais = (await chamar('/api/tempo')).cidades; } catch { $('secao-tempo').hidden = true; return; }
    const lista = G.listaDeCidades($('cidade'), $('btn-outra-cidade'), {
      capitais, chamar,
      aoEscolher: (lugar) => {
        G.guardarCidadeDoDia(lugar);
        carregarTempo(lugar);
      },
    });
    const guardada = G.cidadeDoDia();
    const salva = guardada && (Number.isFinite(guardada.lat) ? guardada : capitais.find((c) => c.nome === guardada.nome));
    lista.mostrar(salva || null);
    if (salva) carregarTempo(salva);
  }
  async function carregarVersiculo() {
    try {
      const d = await chamar('/api/biblia/estado');
      if (!d.dia || !d.dia.texto) return; // sem a Bíblia instalada: o cartão fica escondido
      versiculoAtual = { referencia: String(d.dia.referencia || ''), texto: String(d.dia.texto) };
      $('versiculo-texto').textContent = versiculoAtual.texto;
      $('versiculo-ref').textContent = versiculoAtual.referencia;
      $('secao-versiculo').hidden = false;
    } catch { /* sem a Bíblia: nada a mostrar */ }
  }

  // ---------------------------------------------------------------------------
  // v0.70.0: "Ouvir o meu dia" — o texto montado aqui e falado pela voz do próprio navegador
  // ---------------------------------------------------------------------------
  const horaFalada = (iso) => { const d = new Date(iso); return d.getMinutes() ? `${d.getHours()} e ${p2(d.getMinutes())}` : `${d.getHours()} horas`; };
  const plural = (n, um, varios) => (n === 1 ? um : varios);
  function textoParaOuvir(agora = new Date()) {
    const h = agora.getHours();
    const partes = [`${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}! Hoje é ${dataLonga(agora)}.`];
    const d = ultimoDia;
    if (d && Array.isArray(d.hoje)) {
      const faltam = d.hoje.filter((e) => !e.passou);
      if (!faltam.length) partes.push(d.hoje.length ? 'Não há mais compromissos hoje.' : 'Você não tem compromissos hoje.');
      else {
        partes.push(`${faltam.length === 1 ? 'Você tem um compromisso' : `Você tem ${faltam.length} compromissos`}: ${faltam.slice(0, 6)
          .map((e) => `${e.diaTodo ? 'o dia todo' : `às ${horaFalada(e.inicio)}`}, ${e.titulo}${e.local ? `, em ${e.local}` : ''}`).join('; ')}.`);
      }
    }
    if (d && Array.isArray(d.tarefas)) {
      const atrasadas = d.tarefas.filter((t) => t.situacao === 'atrasada');
      const deHoje = d.tarefas.filter((t) => t.situacao === 'hoje');
      if (atrasadas.length) partes.push(`${atrasadas.length} ${plural(atrasadas.length, 'tarefa atrasada', 'tarefas atrasadas')}: ${atrasadas.slice(0, 3).map((t) => t.titulo).join(', ')}.`);
      if (deHoje.length) partes.push(`Para hoje: ${deHoje.slice(0, 3).map((t) => t.titulo).join(', ')}.`);
    }
    if (d && d.emails) partes.push(`${d.emails.naoLidos} ${plural(d.emails.naoLidos, 'e-mail não lido', 'e-mails não lidos')} na caixa de entrada.`);
    if (tempoAtual && tempoAtual.hoje) {
      const t = tempoAtual.hoje;
      partes.push(`Em ${tempoAtual.cidade}, ${[t.max !== null ? `máxima de ${t.max} graus` : '', t.min !== null ? `mínima de ${t.min}` : '', t.chuva !== null ? `chance de chuva de ${t.chuva} por cento` : '', t.condicao || ''].filter(Boolean).join(', ')}.`);
    }
    if (versiculoAtual) partes.push(`O versículo do dia, ${versiculoAtual.referencia}: ${versiculoAtual.texto.slice(0, 400)}`);
    return partes.join(' ');
  }
  let falando = false;
  function marcarFalando(sim) {
    falando = sim;
    $('btn-ouvir').classList.toggle('falando', sim);
    $('btn-ouvir-texto').textContent = sim ? 'Parar de falar' : 'Ouvir o meu dia';
  }
  $('btn-ouvir').addEventListener('click', () => {
    if (!G || !G.podeFalar()) return;
    if (falando) { G.pararFala(); marcarFalando(false); return; }
    marcarFalando(true);
    G.falar(textoParaOuvir(), { aoTerminar: () => marcarFalando(false) });
  });

  // ---------------------------------------------------------------------------
  // v0.72.0: avisar antes de um compromisso (uma rotina "lembrete" de uma vez; quem marca é a pessoa, aqui)
  // ---------------------------------------------------------------------------
  let avisos = [];
  const chaveDoTitulo = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  function avisoDe(e) {
    const ini = new Date(e.inicio);
    if (Number.isNaN(ini.getTime())) return null;
    const iso = ini.toISOString();
    return avisos.find((a) => a.inicio === iso && a.titulo === chaveDoTitulo(e.titulo)) || null;
  }
  // com hora, que ainda vai começar (daqui a mais de 6 minutos: o menor aviso é 5 min antes) e nos próximos 31 dias
  const podeAvisar = (e) => !e.diaTodo && !e.passou && new Date(e.inicio).getTime() - Date.now() > 6 * 60000 && new Date(e.inicio).getTime() - Date.now() < 31 * 86400000;
  const rotuloAntes = (min) => (min < 60 ? `${min} min` : min === 60 ? '1 hora' : `${min / 60} horas`);
  function redesenharEventos() {
    const d = ultimoDia;
    if (d && Array.isArray(d.hoje)) {
      preencher('lista-hoje', 'hoje-vazio', d.hoje, (e) => itemEvento(e));
      preencher('lista-amanha', 'amanha-vazio', d.amanha || [], (e) => itemEvento(e));
    }
    if (ultimaBusca && Array.isArray(ultimaBusca.compromissos)) {
      $('lista-busca-eventos').textContent = '';
      for (const e of ultimaBusca.compromissos) $('lista-busca-eventos').append(itemEvento(e, { comDia: true }));
    }
    desenharAvisos();
    mostrarFaixaServico();
  }
  /** "hoje 09:30", "amanhã 09:30", "qua 03/12 09:30" */
  function quandoDoAviso(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const hoje = new Date();
    const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
    if (mesmoDia(d, hoje)) return `hoje ${horaDe(iso)}`;
    if (mesmoDia(d, amanha)) return `amanhã ${horaDe(iso)}`;
    return `${DIAS[d.getDay()].slice(0, 3)} ${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${horaDe(iso)}`;
  }
  function desenharAvisos() {
    const lista = $('lista-avisos');
    lista.textContent = '';
    for (const a of avisos) {
      const li = criar('li', 'aviso-item');
      li.append(criar('span', 'quando', quandoDoAviso(a.quando)));
      const corpo = criar('div', 'corpo');
      corpo.append(criar('span', 'principal-texto', a.titulo || '(sem título)'));
      corpo.append(criar('span', 'detalhe', `${rotuloAntes(a.antes)} antes do compromisso das ${horaDe(a.inicio)}`));
      li.append(corpo);
      li.append(acoesDaLinha(botaoDaLinha('tirar', `Tirar o aviso de ${a.titulo || 'compromisso'}`, () => tirarAviso(a))));
      lista.append(li);
    }
    $('secao-avisos').hidden = !avisos.length;
  }
  async function tirarAviso(a) {
    try {
      const d = await chamar('/api/google/aviso', { tirar: a.id });
      avisos = Array.isArray(d.avisos) ? d.avisos : [];
      status('Aviso tirado.');
    } catch (err) {
      status(`Não tirei o aviso: ${err.message}`, true);
      // já tinha tocado ou foi tirado em outro lugar: a lista do servidor é a que vale
      try { const d = await chamar('/api/google/dia'); avisos = Array.isArray(d.avisos) ? d.avisos : avisos; } catch { /* fica como está */ }
    }
    redesenharEventos();
  }
  // o que o site diz do serviço que manda os avisos: { servico: ligado?, ligar: { onde, junto } }; na versão web, sem `ligar`
  const junto = G && G.faixaJunto({ oQue: 'os avisos', chamar, status, aoMudar: (ligar) => mostrarFaixaServico({ servico: true, ligar }) });
  let doServico = {};
  function mostrarFaixaServico(d = doServico) {
    doServico = d;
    $('faixa-servico').hidden = !(d.servico === false && avisos.length);
    if (junto) junto.mostrar(d.ligar || null, d.servico === true && avisos.length > 0);
  }
  async function avisar(e) {
    if (!G) return;
    const atual = avisoDe(e);
    const r = await G.abrirDialogo($('dlg-aviso'), {
      antes: () => {
        $('aviso-titulo').textContent = atual ? `Aviso marcado: ${rotuloAntes(atual.antes)} antes (às ${horaDe(atual.quando)})` : 'Avisar antes';
        $('aviso-evento').textContent = `${e.titulo || '(sem título)'} — ${quandoDoEvento(e, true) || horaDe(e.inicio)}`;
        $('aviso-tirar').hidden = !atual;
      },
    });
    const v = r.valor;
    if (!v || v === 'fechar') return;
    try {
      if (v === 'tirar') {
        if (!atual) return;
        const d = await chamar('/api/google/aviso', { tirar: atual.id });
        avisos = Array.isArray(d.avisos) ? d.avisos : [];
        status('Aviso tirado.');
      } else {
        const d = await chamar('/api/google/aviso', { titulo: e.titulo, inicio: e.inicio, local: e.local || undefined, antes: Number(v) });
        avisos = Array.isArray(d.avisos) ? d.avisos : [];
        status(d.ja ? 'Esse aviso já estava marcado.' : `Pronto: vou avisar às ${horaDe(d.aviso.quando)}${d.trocou ? ' (no lugar do de antes)' : ''}.`);
        mostrarFaixaServico(d);
      }
      redesenharEventos();
    } catch (err) {
      status(`Não marquei o aviso: ${err.message}`, true);
    }
  }
  $('btn-ligar-servico').addEventListener('click', async () => {
    $('btn-ligar-servico').disabled = true;
    try {
      const r = await chamar('/api/automacoes/servico', { acao: 'ligar' });
      // v0.105.0: na versão web, os avisos são notificações do navegador (a pessoa permite uma vez)
      if (r.web) {
        if (r.ligado) { mostrarFaixaServico({ servico: true }); status('Pronto: as notificações estão permitidas.'); } else status(r.erro || 'O navegador não deixou mostrar notificações.', true);
        return;
      }
      status('Ligando o serviço de rotinas…');
      // o serviço leva uns segundos para subir: confere algumas vezes
      for (let i = 0; i < 8; i++) {
        await new Promise((ok) => setTimeout(ok, 1500));
        const d = await chamar('/api/automacoes/servico', {}).catch(() => ({}));
        if (d.servico === true) { mostrarFaixaServico(d); status('Pronto: o serviço está ligado, e os avisos vão chegar.'); return; }
      }
      status('O serviço ainda não respondeu. Num terminal: gemini-code routines service', true);
    } catch (err) {
      status(`Não consegui ligar o serviço: ${err.message}`, true);
    } finally {
      $('btn-ligar-servico').disabled = false;
    }
  });

  // ---------------------------------------------------------------------------
  // v0.72.0: procurar no Google (sem IA): os e-mails, os arquivos do Drive e os compromissos
  // ---------------------------------------------------------------------------
  let ultimaBusca = null;
  function mostrarBusca(d) {
    const agora = new Date();
    ultimaBusca = d;
    $('secao-busca').hidden = false;
    $('t-busca').textContent = `Resultado para "${d.termo}"`;
    let total = 0;
    const partes = [
      ['emails', 'lista-busca-emails', 't-busca-emails', (m) => itemEmail(m, agora)],
      ['arquivos', 'lista-busca-arquivos', 't-busca-arquivos', (f) => itemArquivo(f, agora)],
      ['compromissos', 'lista-busca-eventos', 't-busca-eventos', (e) => itemEvento(e, { comDia: true })],
    ];
    for (const [chave, lista, titulo, fazer] of partes) {
      const itens = Array.isArray(d[chave]) ? d[chave] : [];
      $(lista).textContent = '';
      for (const x of itens) $(lista).append(fazer(x));
      $(titulo).hidden = !itens.length;
      $(lista).hidden = !itens.length;
      total += itens.length;
    }
    const erros = Object.entries(d.erros || {}).map(([k, v]) => `${{ emails: 'E-mails', arquivos: 'Drive', compromissos: 'Agenda', agendas: 'Agendas' }[k] || k}: ${v}`);
    $('busca-erros').hidden = !erros.length;
    $('busca-erros').textContent = erros.join(' · ');
    $('busca-vazio').hidden = total > 0;
    $('busca-vazio').textContent = erros.length ? 'Nada encontrado no que deu para ler.' : 'Nada encontrado.';
  }
  $('form-procurar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const termo = $('procurar').value.replace(/\s+/g, ' ').trim();
    if (termo.length < 2) { status('Escreva pelo menos 2 letras para procurar.', true); $('procurar').focus(); return; }
    $('btn-procurar').disabled = true;
    status(`Procurando "${termo}"…`);
    try {
      mostrarBusca(await chamar('/api/google/procurar', { termo }));
      status('');
    } catch (e) {
      status(`Não consegui procurar: ${e.message}`, true);
    } finally {
      $('btn-procurar').disabled = false;
    }
  });
  $('btn-fechar-busca').addEventListener('click', () => {
    ultimaBusca = null;
    $('secao-busca').hidden = true;
    $('procurar').value = '';
  });

  // ---------------------------------------------------------------------------
  // v0.72.0: o leitor — um e-mail ou um arquivo do Drive aqui mesmo (texto puro: nenhum link do texto vira link), com
  // "Ouvir" (a voz do navegador). Abrir aqui não marca o e-mail como lido (o acesso ao Google é só de leitura)
  // ---------------------------------------------------------------------------
  let falandoLeitor = false;
  let textoDoLeitor = '';
  function marcarFalandoLeitor(sim) {
    falandoLeitor = sim;
    $('leitor-ouvir').textContent = sim ? 'Parar de falar' : 'Ouvir';
    $('leitor-ouvir').classList.toggle('falando', sim);
  }
  function preencherLeitor(tipo, d) {
    const agora = new Date();
    if (tipo === 'email') {
      $('leitor-titulo').textContent = d.assunto || '(sem assunto)';
      $('leitor-meta').textContent = [`De: ${d.de || '?'}`, d.para ? `Para: ${d.para}` : '', quandoCurto(d.data, agora)].filter(Boolean).join(' · ');
      const anexos = Array.isArray(d.anexos) ? d.anexos : [];
      $('leitor-anexos').hidden = !anexos.length;
      $('leitor-anexos').textContent = anexos.length ? `Anexos (não baixados): ${anexos.map((a) => `${a.nome} (${Math.max(1, Math.round((Number(a.tamanho) || 0) / 1024))} KB)`).join(', ')}` : '';
      $('leitor-texto').textContent = d.texto || '(sem texto)';
      $('leitor-nota').textContent = 'Abrir aqui não marca o e-mail como lido.';
      textoDoLeitor = `E-mail de ${d.de || 'alguém'}. Assunto: ${d.assunto || 'sem assunto'}. ${d.texto || ''}`;
    } else {
      $('leitor-titulo').textContent = d.nome || '(sem nome)';
      $('leitor-meta').textContent = [d.tipo, d.modificado ? `mudou ${quandoCurto(d.modificado, agora)}` : ''].filter(Boolean).join(' · ');
      $('leitor-anexos').hidden = true;
      $('leitor-texto').textContent = d.motivo || d.texto || '(vazio)';
      $('leitor-nota').textContent = d.cortado ? 'O arquivo continua: abra no Drive para ler tudo.' : (d.tipo === 'planilha' ? 'Da planilha, só a primeira aba.' : '');
      textoDoLeitor = d.motivo ? '' : `${d.nome || ''}. ${d.texto || ''}`;
    }
    const href = linkGoogle(d.link);
    $('leitor-abrir').hidden = !href;
    if (href) { $('leitor-abrir').href = href; $('leitor-abrir').textContent = tipo === 'email' ? 'Abrir no Gmail' : 'Abrir no Drive'; }
    $('leitor-ouvir').hidden = !(G && G.podeFalar() && textoDoLeitor.trim());
    marcarFalandoLeitor(false);
    $('leitor-texto').scrollTop = 0;
  }
  async function abrirLeitor(tipo, id) {
    if (!G) return;
    status(tipo === 'email' ? 'Abrindo o e-mail…' : 'Abrindo o arquivo…');
    let d;
    try { d = await chamar(`/api/google/${tipo}`, { id }); } catch (e) { status(`Não consegui abrir: ${e.message}`, true); return; }
    status('');
    await G.abrirDialogo($('leitor'), { antes: () => preencherLeitor(tipo, d) });
    // fechou: a voz para junto
    if (falandoLeitor) { G.pararFala(); marcarFalandoLeitor(false); }
  }
  $('leitor-ouvir').addEventListener('click', () => {
    if (!G || !G.podeFalar()) return;
    if (falandoLeitor) { G.pararFala(); marcarFalandoLeitor(false); return; }
    marcarFalandoLeitor(true);
    G.falar(textoDoLeitor, { aoTerminar: () => marcarFalandoLeitor(false) });
  });

  // ---------------------------------------------------------------------------
  // conectar (o mesmo entrar do terminal; a página só mostra o link, e o toque da pessoa abre o Google)
  // ---------------------------------------------------------------------------
  let vigia = null;
  function mostrarConectar(e) {
    $('conteudo').hidden = true;
    $('conectar').hidden = false;
    // v0.107.0: nas páginas de dentro do app do Android, o login do Google é bloqueado: a página diz onde dá
    const noApp = Boolean(e.web && G && G.noApp);
    $('no-app').hidden = !noApp;
    $('sem-cliente').hidden = noApp || Boolean(e.configurado);
    $('com-cliente').hidden = noApp || !e.configurado;
    // v0.105.0: na versão web, os endereços que a pessoa põe no app do Google (este site e a volta para /dia)
    if (e.web && typeof e.voltaPara === 'string') { $('origem-google').textContent = location.origin; $('volta-google').textContent = e.voltaPara; }
    // v0.71.0: o Drive marcado se a pessoa já tinha escolhido (o entrar lembra os da última vez)
    $('com-drive').checked = Array.isArray(e.pedidos) && e.pedidos.includes('drive');
    if (e.ultimo && e.ultimo.ok === false && !e.entrando) status(`O último "Conectar" não terminou: ${e.ultimo.erro}`, true);
  }
  /**
   * Espera a volta do Google. `botao` e `espera` são os do Conectar (ou os do "Conectar também o Drive"). Já
   * conectado (somando o Drive), só o resultado deste entrar diz se deu certo: a conta antiga continua valendo.
   */
  function esperarConexao(botao, espera) {
    clearInterval(vigia);
    const desde = Date.now();
    const parar = () => { clearInterval(vigia); $(espera).hidden = true; $(botao).disabled = false; };
    vigia = setInterval(async () => {
      if (Date.now() - desde > 6 * 60 * 1000) { parar(); status('O tempo para autorizar acabou. Toque no botão de novo.', true); return; }
      let e;
      try { e = await chamar('/api/google/estado'); } catch { return; }
      if (e.entrando) return;
      parar();
      const deuCerto = e.conectado && (e.ultimo ? e.ultimo.ok === true : true);
      if (deuCerto) {
        const faltaram = e.ultimo && Array.isArray(e.ultimo.faltaram) && e.ultimo.faltaram.length ? ` Você não marcou: ${e.ultimo.faltaram.join(', ')}.` : '';
        carregarDia({ aviso: `Pronto: o Google está conectado.${faltaram}`, forcar: true });
      } else {
        status(e.ultimo && e.ultimo.erro ? `Não conectou: ${e.ultimo.erro}` : 'Não conectou. Toque no botão de novo.', true);
      }
    }, 2000);
  }
  async function comecarEntrar({ botao, espera, linkEl, drive }) {
    $(botao).disabled = true;
    try {
      // a escolha sempre vai explícita: desmarcar a caixa tira o Drive (sem ela, o servidor repetiria a última)
      const d = await chamar('/api/google/entrar', { drive: drive === true });
      const url = linkGoogle(d.url);
      if (!url) throw new Error('o endereço do Google não veio certo');
      $(linkEl).href = url;
      $(espera).hidden = false;
      status('Toque em "Abrir o Google para autorizar".');
      esperarConexao(botao, espera);
    } catch (e) {
      $(botao).disabled = false;
      status(e.message, true);
    }
  }
  $('btn-app-dia').addEventListener('click', () => { if (window.GeminiApp) window.GeminiApp.ajustes(); });
  $('btn-conectar').addEventListener('click', () => comecarEntrar({ botao: 'btn-conectar', espera: 'esperando', linkEl: 'link-google', drive: $('com-drive').checked }));
  $('btn-drive').addEventListener('click', () => comecarEntrar({ botao: 'btn-drive', espera: 'drive-esperando', linkEl: 'link-drive', drive: true }));
  // "Agora não": o convite do Drive some desta página (o terminal continua podendo: gemini-code google entrar --drive)
  const CHAVE_SEM_DRIVE = 'gemini-code-dia-sem-drive';
  function semConviteDoDrive() { try { return localStorage.getItem(CHAVE_SEM_DRIVE) === '1'; } catch { return false; } }
  $('btn-drive-nao').addEventListener('click', () => {
    try { localStorage.setItem(CHAVE_SEM_DRIVE, '1'); } catch { /* fica só nesta vez */ }
    $('secao-drive').hidden = true;
  });

  // ---------------------------------------------------------------------------
  // o compromisso novo
  // ---------------------------------------------------------------------------
  $('ev-dia').value = diaIso(new Date());
  $('form-evento').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('ev-pronto').hidden = true;
    const titulo = $('ev-titulo').value.trim();
    const dia = $('ev-dia').value;
    const hora = $('ev-hora').value;
    if (!titulo) { status('Escreva o que é o compromisso.', true); $('ev-titulo').focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) { status('Escolha o dia.', true); $('ev-dia').focus(); return; }
    try {
      const d = await chamar('/api/google/evento', {
        titulo, inicio: hora ? `${dia} ${hora}` : dia, minutos: Number($('ev-minutos').value) || 60, local: $('ev-local').value.trim() || undefined,
      });
      const url = /^https:\/\/calendar\.google\.com\/calendar\/render\?/.test(String(d.url || '')) ? linkGoogle(d.url) : '';
      if (!url) throw new Error('o link do Google Agenda não veio certo');
      $('ev-resumo').textContent = d.resumo || '';
      $('ev-abrir').href = url;
      $('ev-pronto').hidden = false;
      status('');
    } catch (e) {
      status(e.message, true);
    }
  });

  // ---------------------------------------------------------------------------
  // começar
  // ---------------------------------------------------------------------------
  $('btn-atualizar').addEventListener('click', () => {
    carregarDia({ forcar: true });
    if (cidadeAtual) carregarTempo(cidadeAtual);
  });
  // voltando de outra aba (o Google, o Gmail), atualiza se já faz um tempo
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !$('conteudo').hidden && Date.now() - carregadoEm > 120000) carregarDia();
  });
  // v0.73.0: a página Chaves (o app do Google pelo site), com a mesma chave da sessão
  $('link-chaves').addEventListener('click', (ev) => {
    if (!token) return;
    ev.preventDefault();
    location.href = `/chaves#t=${encodeURIComponent(token)}`;
  });
  // o voltar leva a chave junto (o chat abre na mesma conversa)
  $('btn-voltar').addEventListener('click', (ev) => {
    if (!token) return;
    ev.preventDefault();
    location.href = `/chat#t=${encodeURIComponent(token)}`;
  });
  // v0.112.0: a página aparece quando já sabe o que mostrar (ver G.pronta em comum.js); o dia que demora a vir não a segura
  (async () => {
    if (!api) { status('Abra esta página pelo endereço que o terminal mostrou (gemini-code site).', true); return; }
    // o tempo e o versículo não dependem do Google
    const aoLado = Promise.all([iniciarTempo(), carregarVersiculo()]);
    const noMaximo = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
    let e;
    try { e = await chamar('/api/google/estado'); } catch (err) { status(err.message, true); return; }
    if (e.conectado) { await Promise.race([Promise.all([carregarDia(), aoLado]), noMaximo(1200)]); return; }
    mostrarConectar(e);
    if (e.entrando) { $('btn-conectar').click(); }
    await Promise.race([aoLado, noMaximo(400)]);
  })().finally(() => { if (G) G.pronta(); });
})();
