/* dia.js (v0.69.0) — "Meu dia": a agenda de hoje e de amanhã (todas as agendas marcadas no Google Agenda), as
 * tarefas e os e-mails não lidos, pela API do site (/api/google/*). Nada disto vai para a IA. Tudo montado elemento por
 * elemento (textContent); os links só abrem os endereços do próprio Google (conferidos aqui e no servidor).
 * O compromisso novo vira o link do Google Agenda preenchido: o toque da pessoa abre, e quem salva é ela. */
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

  // só os endereços do próprio Google (o Gmail, o Google Agenda e a página de autorizar)
  const LINKS_OK = [
    /^https:\/\/mail\.google\.com\/mail\//, /^https:\/\/calendar\.google\.com\//, /^https:\/\/www\.google\.com\/calendar\//,
    /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/,
  ];
  function linkGoogle(url) {
    const u = String(url || '');
    if (!u || u.length > 4000 || /[\s<>"`]/.test(u)) return '';
    return LINKS_OK.some((r) => r.test(u)) ? u : '';
  }
  function link(url, texto) {
    const href = linkGoogle(url);
    if (!href) return null;
    const a = criar('a', 'abrir', texto);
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

  /** Quando é um evento, para a coluna da hora: "15:00–16:00", "dia todo", ou o texto inteiro (vários dias). */
  function quandoDoEvento(e) {
    const ini = new Date(e.inicio);
    const fim = new Date(e.fim);
    if (e.diaTodo) return / a /.test(String(e.quando || '')) ? String(e.quando).replace(' (o dia todo)', '') : 'dia todo';
    if (!Number.isNaN(fim.getTime()) && !mesmoDia(ini, fim)) return String(e.quando || '');
    return `${horaDe(e.inicio)}–${horaDe(e.fim)}`;
  }
  function itemEvento(e) {
    const li = criar('li', `evento${e.passou ? ' passou' : ''}`);
    li.append(criar('span', 'quando', quandoDoEvento(e)));
    const corpo = criar('div', 'corpo');
    corpo.append(criar('span', 'principal-texto', e.titulo || '(sem título)'));
    const det = [e.local, e.agenda, e.passou ? 'já passou' : ''].filter(Boolean).join(' · ');
    if (det) corpo.append(criar('span', 'detalhe', det));
    li.append(corpo);
    li.append(link(e.link, 'abrir') || criar('span'));
    return li;
  }
  function itemTarefa(t) {
    const li = criar('li', 'tarefa');
    li.append(criar('span', 'quando', t.prazo ? br(t.prazo) : ''));
    const corpo = criar('div', 'corpo');
    const titulo = criar('span', 'principal-texto');
    if (t.situacao === 'atrasada') titulo.append(criar('span', 'selo atrasada', 'atrasada'));
    if (t.situacao === 'hoje') titulo.append(criar('span', 'selo hoje', 'hoje'));
    titulo.append(document.createTextNode(t.titulo || ''));
    corpo.append(titulo);
    const det = [t.notas, t.lista].filter(Boolean).join(' · ');
    if (det) corpo.append(criar('span', 'detalhe', det));
    li.append(corpo, criar('span'));
    return li;
  }
  function itemEmail(m, agora) {
    const li = criar('li', 'email');
    li.append(criar('span', 'quando', quandoCurto(m.data, agora)));
    const corpo = criar('div', 'corpo');
    corpo.append(criar('span', 'principal-texto', m.assunto || '(sem assunto)'));
    corpo.append(criar('span', 'detalhe', [m.de, m.trecho].filter(Boolean).join(' — ')));
    li.append(corpo);
    li.append(link(m.link, 'abrir no Gmail') || criar('span'));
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
  /** `aviso`: o que fica no status depois de carregar (ex.: "Pronto: o Google está conectado"). */
  async function carregarDia({ aviso = '' } = {}) {
    if (carregando) return;
    carregando = true;
    status(aviso ? `${aviso} Lendo o seu dia…` : 'Lendo o seu dia…');
    try {
      const d = await chamar('/api/google/dia');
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
        preencher('lista-hoje', 'hoje-vazio', d.hoje, itemEvento);
        preencher('lista-amanha', 'amanha-vazio', d.amanha || [], itemEvento);
      } else {
        for (const [l, v] of [['lista-hoje', 'hoje-vazio'], ['lista-amanha', 'amanha-vazio']]) { $(l).textContent = ''; $(v).hidden = false; }
        if (!tem('agenda')) { $('hoje-vazio').textContent = 'A agenda não foi autorizada (toque em Conectar ao Google de novo e marque a agenda).'; $('amanha-vazio').hidden = true; }
      }
      $('secao-tarefas').hidden = !tem('tarefas');
      if (Array.isArray(d.tarefas)) preencher('lista-tarefas', 'tarefas-vazio', d.tarefas, itemTarefa);
      $('secao-emails').hidden = !tem('gmail');
      if (d.emails) {
        $('t-emails').textContent = `E-mails não lidos (${d.emails.naoLidos})`;
        preencher('lista-emails', 'emails-vazio', d.emails.lista || [], (m) => itemEmail(m, agora));
      }
      const erros = Object.entries(d.erros || {}).map(([k, v]) => `${{ agenda: 'Agenda', agendas: 'Agendas', tarefas: 'Tarefas', emails: 'E-mails' }[k] || k}: ${v}`);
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
  // conectar (o mesmo entrar do terminal; a página só mostra o link, e o toque da pessoa abre o Google)
  // ---------------------------------------------------------------------------
  let vigia = null;
  function mostrarConectar(e) {
    $('conteudo').hidden = true;
    $('conectar').hidden = false;
    $('sem-cliente').hidden = Boolean(e.configurado);
    $('com-cliente').hidden = !e.configurado;
    if (e.ultimo && e.ultimo.ok === false && !e.entrando) status(`O último "Conectar" não terminou: ${e.ultimo.erro}`, true);
  }
  function esperarConexao() {
    clearInterval(vigia);
    const desde = Date.now();
    vigia = setInterval(async () => {
      if (Date.now() - desde > 6 * 60 * 1000) { clearInterval(vigia); $('esperando').hidden = true; $('btn-conectar').disabled = false; status('O tempo para autorizar acabou. Toque em Conectar ao Google de novo.', true); return; }
      let e;
      try { e = await chamar('/api/google/estado'); } catch { return; }
      if (e.conectado && !e.entrando) {
        clearInterval(vigia);
        $('esperando').hidden = true;
        $('btn-conectar').disabled = false;
        const faltaram = e.ultimo && Array.isArray(e.ultimo.faltaram) && e.ultimo.faltaram.length ? ` Você não marcou: ${e.ultimo.faltaram.join(', ')}.` : '';
        carregarDia({ aviso: `Pronto: o Google está conectado.${faltaram}` });
      } else if (!e.entrando) {
        clearInterval(vigia);
        $('esperando').hidden = true;
        $('btn-conectar').disabled = false;
        status(e.ultimo && e.ultimo.erro ? `Não conectou: ${e.ultimo.erro}` : 'Não conectou. Toque em Conectar ao Google de novo.', true);
      }
    }, 2000);
  }
  $('btn-conectar').addEventListener('click', async () => {
    $('btn-conectar').disabled = true;
    try {
      const d = await chamar('/api/google/entrar');
      const url = linkGoogle(d.url);
      if (!url) throw new Error('o endereço do Google não veio certo');
      $('link-google').href = url;
      $('esperando').hidden = false;
      status('Toque em "Abrir o Google para autorizar".');
      esperarConexao();
    } catch (e) {
      $('btn-conectar').disabled = false;
      status(e.message, true);
    }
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
  $('btn-atualizar').addEventListener('click', () => carregarDia());
  // voltando de outra aba (o Google, o Gmail), atualiza se já faz um tempo
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !$('conteudo').hidden && Date.now() - carregadoEm > 120000) carregarDia();
  });
  // o voltar leva a chave junto (o chat abre na mesma conversa)
  $('btn-voltar').addEventListener('click', (ev) => {
    if (!token) return;
    ev.preventDefault();
    location.href = `/chat#t=${encodeURIComponent(token)}`;
  });
  (async () => {
    if (!api) { status('Abra esta página pelo endereço que o terminal mostrou (gemini-code site).', true); return; }
    let e;
    try { e = await chamar('/api/google/estado'); } catch (err) { status(err.message, true); return; }
    if (e.conectado) { carregarDia(); return; }
    mostrarConectar(e);
    if (e.entrando) { $('btn-conectar').click(); }
  })();
})();
