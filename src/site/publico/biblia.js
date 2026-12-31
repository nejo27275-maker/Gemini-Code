/* biblia.js (v0.62.0) — a página da Bíblia do gemini-code: ler (com a letra do tamanho que a pessoa quiser), ouvir
 * em voz alta (a voz do aparelho, versículo por versículo), o versículo do dia, o plano de leitura, os favoritos, a
 * busca e a IA que lê o capítulo aberto. O texto vem do servidor (a tradução instalada no aparelho); tudo é montado
 * elemento por elemento, com textContent, e o que vem da IA passa pelo Markdown seguro do comum.js.
 * v0.101.0: a mesma página na versão web (o "servidor" é o navegador: web-api.js e biblia-web.js), onde a pessoa escolhe
 * o arquivo da tradução (o da Bíblia Livre, baixado do eBible.org) e ele é lido e guardado cifrado aqui; e a escolha da
 * tradução quando há mais de uma (nas duas versões). */
(function () {
  'use strict';

  const G = window.GeminiSite;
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
  const botao = (texto, onclick, classe = 'botao pequeno') => h('button', { class: classe, type: 'button', texto, onclick });

  const est = {
    estado: null,
    livro: null,
    capitulo: null,
    leitura: null, // a resposta de /api/biblia/ler
    traducao: null, // o id da tradução aberta (null: a primeira)
    selecao: new Set(),
    letra: 19,
    lendo: false,
    iaOcupada: false,
  };
  const CHAVE_ONDE = 'gc-biblia-onde';
  const CHAVE_LETRA = 'gc-biblia-letra';
  const CHAVE_TRADUCAO = 'gc-biblia-traducao';
  const TRADUCAO_OK = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const MAX_ARQUIVO = 60 * 1024 * 1024; // o mesmo teto do celular (src/biblia/textos.js)
  const web = Boolean(G && G.modo === 'web');
  const comTraducao = (corpo = {}) => (est.traducao ? { ...corpo, traducao: est.traducao } : corpo);
  function guardarTraducao() {
    try { if (est.traducao) localStorage.setItem(CHAVE_TRADUCAO, est.traducao); else localStorage.removeItem(CHAVE_TRADUCAO); } catch { /* sem armazenamento */ }
  }

  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code biblia)');
    const res = await api(caminho, corpo);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(j.erro || `HTTP ${res.status}`), { status: res.status, dados: j });
    return j;
  }

  async function confirmar(texto) {
    const { valor } = await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = texto; } });
    return valor === 'sim';
  }

  // ---------------------------------------------------------------------------
  // O estado: traduções, livros, versículo do dia, plano, favoritos
  // ---------------------------------------------------------------------------
  /** O estado; `reabrir`: abre de novo o capítulo (outra tradução foi escolhida, guardada ou apagada). */
  async function carregarEstado({ reabrir = false } = {}) {
    let e;
    try { e = await chamar('/api/biblia/estado', comTraducao()); } catch (err) {
      $('sem-biblia').hidden = false;
      $('estado-baixar').textContent = err.message;
      $('btn-baixar').disabled = true;
      return;
    }
    est.estado = e;
    const instalada = e.traducoes.length > 0;
    // a tradução aberta: a que o servidor abriu (a lembrada, se ainda existe; senão a primeira)
    const atual = instalada ? (e.traducoes.find((t) => t.id === e.atual) || e.traducoes[0]) : null;
    est.traducao = atual ? atual.id : null;
    $('sem-biblia').hidden = instalada;
    $('btn-baixar').disabled = Boolean(e.baixando);
    if (e.baixando) $('estado-baixar').textContent = 'Baixando…';
    $('leitor').hidden = !instalada;
    $('cartao-dia').hidden = !instalada;
    $('cartao-plano').hidden = false;
    $('nome-traducao').textContent = atual ? atual.nome : '';
    $('atribuicao').textContent = atual ? (atual.atribuicao || `Licença: ${atual.licenca}`) : '';
    montarTraducoes(e.traducoes, atual);
    mostrarDia();
    mostrarPlano();
    mostrarFavoritos();
    if (instalada) {
      montarLivros();
      if (!est.livro || reabrir) {
        let onde = est.livro ? { livro: est.livro, capitulo: est.capitulo } : null;
        if (!onde) { try { onde = JSON.parse(localStorage.getItem(CHAVE_ONDE) || 'null'); } catch { onde = null; } }
        const valido = onde && e.livros.some((l) => l.id === onde.livro && Number.isInteger(onde.capitulo) && onde.capitulo >= 1 && onde.capitulo <= l.capitulos);
        const inicio = valido ? onde : { livro: e.livros.some((l) => l.id === 'JHN') ? 'JHN' : e.livros[0].id, capitulo: 1 };
        $('sel-capitulo').textContent = ''; // os capítulos da outra tradução podem ser outros
        await abrir(inicio.livro, inicio.capitulo, { rolar: false });
      }
    } else {
      pararDeOuvir();
      est.livro = null;
      est.capitulo = null;
      est.leitura = null;
    }
  }

  /** A escolha da tradução (com mais de uma) e, na versão web, a lista para importar outra e apagar. */
  function montarTraducoes(lista, atual) {
    const sel = $('sel-traducao');
    sel.textContent = '';
    for (const t of lista) sel.append(h('option', { value: t.id, texto: t.nome }));
    sel.hidden = lista.length < 2;
    if (atual) sel.value = atual.id;
    $('cartao-traducoes').hidden = !(web && lista.length);
    const ul = $('lista-traducoes');
    ul.textContent = '';
    if (!web) return;
    for (const t of lista) {
      const versos = Number.isInteger(t.versos) ? `${t.versos.toLocaleString('pt-BR')} versículos · ` : '';
      ul.append(h('li', {},
        h('span', { class: 'sobre' }, h('span', { class: 'ref', texto: t.nome }), h('span', { class: 'trecho', texto: `${versos}Licença: ${t.licenca}` })),
        h('button', { class: 'botao pequeno', type: 'button', texto: 'Apagar', 'aria-label': `Apagar ${t.nome}`, onclick: () => apagarTraducao(t) })));
    }
  }
  $('sel-traducao').addEventListener('change', () => {
    const id = $('sel-traducao').value;
    if (!TRADUCAO_OK.test(id) || id === est.traducao) return;
    est.traducao = id;
    guardarTraducao();
    carregarEstado({ reabrir: true });
  });

  // ---------------------------------------------------------------------------
  // v0.101.0 (versão web): guardar uma tradução a partir do arquivo (lido aqui, no navegador) e apagar
  // ---------------------------------------------------------------------------
  const botoesDeImportar = () => [$('btn-escolher'), $('btn-importar-outra')];
  async function importar(arquivos, { substituir = false } = {}) {
    const lista = [...arquivos];
    if (!lista.length) return;
    const status = est.estado && est.estado.traducoes.length ? $('estado-traducoes') : $('estado-baixar');
    if (lista.reduce((a, f) => a + f.size, 0) > MAX_ARQUIVO) { status.textContent = 'Arquivo grande demais (até 60 MB).'; return; }
    for (const b of botoesDeImportar()) b.disabled = true;
    status.textContent = 'Lendo o arquivo… (pode levar alguns segundos)';
    try {
      const dados = [];
      for (const f of lista) dados.push({ nome: f.name, dados: new Uint8Array(await f.arrayBuffer()) });
      const r = await chamar('/api/biblia/importar', { arquivos: dados, ...(substituir ? { substituir: true } : {}) });
      est.traducao = r.traducao.id;
      guardarTraducao();
      await carregarEstado({ reabrir: true });
      $('estado-traducoes').textContent = `Pronto: ${r.traducao.nome} está guardada neste navegador (${Number(r.traducao.versos).toLocaleString('pt-BR')} versículos).`;
    } catch (e) {
      if (e.dados && e.dados.existe && !substituir) {
        for (const b of botoesDeImportar()) b.disabled = false;
        if (await confirmar(`Já existe "${String(e.dados.nome || '')}" neste navegador. Trocar pela tradução deste arquivo?`)) { await importar(lista, { substituir: true }); return; }
        status.textContent = 'Nada mudou.';
      } else status.textContent = `Não deu: ${e.message}`;
    } finally {
      for (const b of botoesDeImportar()) b.disabled = false;
    }
  }
  async function apagarTraducao(t) {
    if (!(await confirmar(`Apagar "${t.nome}" deste navegador? Para ler de novo, é preciso escolher o arquivo outra vez.`))) return;
    try {
      await chamar('/api/biblia/remover', { id: t.id });
      if (est.traducao === t.id) { est.traducao = null; guardarTraducao(); }
      await carregarEstado({ reabrir: true });
      $('estado-traducoes').textContent = `${t.nome} saiu deste navegador.`;
    } catch (e) { $('estado-traducoes').textContent = `Não deu: ${e.message}`; }
  }
  for (const b of botoesDeImportar()) b.addEventListener('click', () => $('arquivo-biblia').click());
  $('arquivo-biblia').addEventListener('change', () => {
    const arquivos = [...$('arquivo-biblia').files];
    $('arquivo-biblia').value = '';
    importar(arquivos);
  });

  function mostrarDia() {
    const d = est.estado && est.estado.dia;
    if (!d) return;
    $('dia-texto').textContent = d.texto || 'Este versículo não está na tradução instalada.';
    $('dia-ref').textContent = d.referencia;
    $('btn-dia-ouvir').hidden = !d.texto || !(G && G.podeFalar());
    $('btn-dia-ler').hidden = !d.texto;
    $('btn-dia-favoritar').hidden = !d.texto;
  }

  function mostrarPlano() {
    const box = $('plano-conteudo');
    box.textContent = '';
    const p = est.estado && est.estado.plano;
    if (!p) {
      box.append(h('p', { class: 'plano-info', texto: 'Ler um pouco por dia, com um caminho certo. Escolha um plano:' }));
      const lista = h('div', { class: 'lista-planos' });
      for (const pl of (est.estado && est.estado.planos) || []) {
        lista.append(h('button', { class: 'botao', type: 'button', onclick: () => iniciarPlano(pl.id) }, h('span', { texto: pl.nome }), h('span', { class: 'plano-info', texto: `${pl.dias} dias` })));
      }
      box.append(lista);
      return;
    }
    box.append(h('p', { class: 'plano-nome', texto: p.nome }));
    box.append(h('p', { class: 'plano-hoje', texto: `Dia ${p.diaDeHoje} de ${p.dias}${p.lidoHoje ? ' — lido ✓' : ''}` }));
    const chips = h('div', { class: 'chips-leitura' });
    for (const c of p.hoje.capitulos) {
      const nome = nomeDoLivro(c.livro);
      chips.append(h('button', { class: `chip${p.lidoHoje ? ' lido' : ''}`, type: 'button', texto: `${nome} ${c.capitulo}`, onclick: () => abrir(c.livro, c.capitulo) }));
    }
    box.append(chips);
    const barra = h('div', { class: 'progresso', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(p.porcentagem) }, h('div'));
    barra.firstChild.style.width = `${p.porcentagem}%`;
    box.append(barra);
    box.append(h('p', { class: 'plano-info', texto: `${p.porcentagem}% feito · sequência de ${p.sequencia} ${p.sequencia === 1 ? 'dia' : 'dias'}${p.atrasados.length ? ` · ${p.atrasados.length} ${p.atrasados.length === 1 ? 'dia atrasado' : 'dias atrasados'}` : ''}` }));
    if (p.terminou) box.append(h('p', { class: 'plano-nome', texto: 'Você terminou o plano. Parabéns!' }));
    const botoes = h('div', { class: 'botoes' });
    if (!p.lidoHoje) botoes.append(botao('Marquei como lido', () => marcarPlano(null), 'botao pequeno primario'));
    else botoes.append(botao('Desmarcar hoje', () => marcarPlano(null, false)));
    if (p.atrasados.length) {
      const primeiro = p.atrasados[0];
      // o primeiro atrasado é o primeiro não lido (o servidor manda os capítulos dele)
      const caps = p.proximoNaoLido && p.proximoNaoLido.dia === primeiro ? p.proximoNaoLido.capitulos : null;
      if (caps && caps[0]) botoes.append(botao(`Ler o dia ${primeiro} (${caps.map((c) => `${nomeDoLivro(c.livro)} ${c.capitulo}`).join(', ')})`, () => abrir(caps[0].livro, caps[0].capitulo)));
      botoes.append(botao(`Marcar o dia ${primeiro}`, () => marcarPlano(primeiro)));
    }
    botoes.append(botao('Parar o plano', pararPlano));
    box.append(botoes);
  }
  async function iniciarPlano(id) {
    try {
      const r = await chamar('/api/biblia/plano', comTraducao({ acao: 'iniciar', id }));
      est.estado.plano = r.plano;
      mostrarPlano();
      const c = r.plano.hoje.capitulos[0];
      if (c && !$('leitor').hidden) abrir(c.livro, c.capitulo);
    } catch (e) { avisar(e.message); }
  }
  async function marcarPlano(dia, lido = true) {
    try {
      const r = await chamar('/api/biblia/plano', { acao: lido ? 'marcar' : 'desmarcar', ...(dia ? { dia } : {}) });
      est.estado.plano = r.plano;
      mostrarPlano();
    } catch (e) { avisar(e.message); }
  }
  async function pararPlano() {
    const p = est.estado.plano;
    if (!(await confirmar(`Parar o plano "${p.nome}" (${p.porcentagem}% feito)? O progresso se perde.`))) return;
    try { await chamar('/api/biblia/plano', { acao: 'parar' }); est.estado.plano = null; mostrarPlano(); } catch (e) { avisar(e.message); }
  }

  function mostrarFavoritos() {
    const ul = $('lista-favoritos');
    ul.textContent = '';
    const lista = (est.estado && est.estado.favoritos) || [];
    $('cartao-favoritos').hidden = !lista.length;
    for (const f of lista.slice(0, 200)) {
      ul.append(h('li', {}, h('button', { class: 'item', type: 'button', onclick: () => abrir(f.ref.livro, f.ref.capitulo, { verso: f.ref.inicio }) }, h('span', { class: 'ref', texto: f.referencia }))));
    }
  }
  async function favoritar(referencia) {
    try {
      const r = await chamar('/api/biblia/favoritos', { acao: 'adicionar', referencia });
      est.estado.favoritos = r.favoritos;
      mostrarFavoritos();
      avisar(`${referencia} guardado nos favoritos.`);
    } catch (e) { avisar(e.message); }
  }

  let avisoTimer = null;
  function avisar(texto) {
    const el = $('qtd-selecao');
    const antes = el.textContent;
    el.textContent = texto;
    $('acoes-selecao').hidden = false;
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => { el.textContent = antes; atualizarSelecao(); }, 2500);
  }

  // ---------------------------------------------------------------------------
  // Ler
  // ---------------------------------------------------------------------------
  const nomeDoLivro = (id) => { const l = est.estado && est.estado.livros.find((x) => x.id === id); return l ? l.nome : id; };

  function montarLivros() {
    const sel = $('sel-livro');
    sel.textContent = '';
    for (const [t, rotulo] of [['AT', 'Antigo Testamento'], ['NT', 'Novo Testamento']]) {
      const grupo = h('optgroup', { label: rotulo });
      for (const l of est.estado.livros.filter((x) => x.testamento === t)) grupo.append(h('option', { value: l.id, texto: l.nome }));
      if (grupo.children.length) sel.append(grupo);
    }
  }
  function montarCapitulos(livro) {
    const sel = $('sel-capitulo');
    sel.textContent = '';
    const l = est.estado.livros.find((x) => x.id === livro);
    for (let c = 1; c <= (l ? l.capitulos : 0); c++) sel.append(h('option', { value: String(c), texto: `Capítulo ${c}` }));
  }

  let vezDeAbrir = 0; // v0.107.0: só a última leitura pedida aparece (as respostas podem chegar trocadas)
  async function abrir(livro, capitulo, { verso = null, rolar = true } = {}) {
    pararDeOuvir();
    const vez = ++vezDeAbrir;
    let r;
    try { r = await chamar('/api/biblia/ler', comTraducao({ livro, capitulo })); } catch (e) { if (vez === vezDeAbrir) avisar(e.message); return; }
    if (vez !== vezDeAbrir) return;
    est.livro = r.livro;
    est.capitulo = r.capitulo;
    est.leitura = r;
    est.selecao.clear();
    try { localStorage.setItem(CHAVE_ONDE, JSON.stringify({ livro: r.livro, capitulo: r.capitulo })); } catch { /* sem armazenamento */ }
    if ($('sel-livro').value !== r.livro || $('sel-capitulo').options.length === 0) { $('sel-livro').value = r.livro; montarCapitulos(r.livro); }
    $('sel-capitulo').value = String(r.capitulo);
    $('titulo-capitulo').textContent = r.referencia;
    $('btn-anterior').disabled = !r.anterior;
    $('btn-proximo').disabled = !r.proximo;
    const caixa = $('texto');
    caixa.textContent = '';
    for (const v of r.versos) {
      caixa.append(h('span', { class: 'verso', tabindex: '0', role: 'button', 'aria-pressed': 'false', 'data-n': String(v.n) }, h('sup', { texto: String(v.n) }), `${v.t} `));
    }
    $('ia-contexto').textContent = `lê ${r.referencia}`;
    atualizarSelecao();
    if (verso) {
      const el = caixa.querySelector(`[data-n="${Number(verso)}"]`);
      if (el) { el.classList.add('alvo'); el.scrollIntoView({ block: 'center' }); }
    } else if (rolar) $('titulo-capitulo').scrollIntoView({ block: 'start' });
  }

  function atualizarSelecao() {
    const n = est.selecao.size;
    for (const el of $('texto').querySelectorAll('.verso')) {
      const marcado = est.selecao.has(Number(el.dataset.n));
      el.classList.toggle('marcado', marcado);
      el.setAttribute('aria-pressed', String(marcado));
    }
    $('acoes-selecao').hidden = n === 0;
    $('qtd-selecao').textContent = n ? `${n} ${n === 1 ? 'versículo marcado' : 'versículos marcados'}` : '';
  }
  function alternar(el) {
    const n = Number(el.dataset.n);
    if (est.selecao.has(n)) est.selecao.delete(n); else est.selecao.add(n);
    atualizarSelecao();
  }
  $('texto').addEventListener('click', (e) => { const el = e.target.closest('.verso'); if (el) alternar(el); });
  $('texto').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('verso')) { e.preventDefault(); alternar(e.target); } });

  /** A referência da seleção: "João 3:16-18" se for seguida; senão cada versículo. */
  function referenciasDaSelecao() {
    const ns = [...est.selecao].sort((a, b) => a - b);
    if (!ns.length) return [];
    const nome = nomeDoLivro(est.livro);
    const seguidos = ns.every((n, i) => i === 0 || n === ns[i - 1] + 1);
    if (seguidos) return [`${nome} ${est.capitulo}:${ns[0]}${ns.length > 1 ? `-${ns[ns.length - 1]}` : ''}`];
    return ns.map((n) => `${nome} ${est.capitulo}:${n}`);
  }
  function textoDaSelecao() {
    const ns = new Set(est.selecao);
    const versos = est.leitura.versos.filter((v) => ns.has(v.n));
    const refs = referenciasDaSelecao();
    return `${versos.map((v) => `${v.n} ${v.t}`).join('\n')}\n— ${refs.join('; ')} (${est.leitura.traducao.nome})`;
  }

  $('sel-livro').addEventListener('change', () => { montarCapitulos($('sel-livro').value); abrir($('sel-livro').value, 1); });
  $('sel-capitulo').addEventListener('change', () => abrir($('sel-livro').value, Number($('sel-capitulo').value)));
  $('btn-anterior').addEventListener('click', () => { const a = est.leitura && est.leitura.anterior; if (a) abrir(a.livro, a.capitulo); });
  $('btn-proximo').addEventListener('click', () => { const p = est.leitura && est.leitura.proximo; if (p) abrir(p.livro, p.capitulo); });
  function aplicarLetra() {
    document.documentElement.style.setProperty('--letra', `${est.letra}px`);
    try { localStorage.setItem(CHAVE_LETRA, String(est.letra)); } catch { /* sem armazenamento */ }
  }
  $('btn-menor').addEventListener('click', () => { est.letra = Math.max(14, est.letra - 2); aplicarLetra(); });
  $('btn-maior').addEventListener('click', () => { est.letra = Math.min(34, est.letra + 2); aplicarLetra(); });
  $('btn-sel-limpar').addEventListener('click', () => { est.selecao.clear(); atualizarSelecao(); });
  $('btn-sel-favoritar').addEventListener('click', async () => { for (const r of referenciasDaSelecao()) await favoritar(r); est.selecao.clear(); atualizarSelecao(); });
  $('btn-sel-copiar').addEventListener('click', (e) => { if (G) G.copiarTexto(textoDaSelecao(), e.currentTarget); });
  $('btn-sel-ia').addEventListener('click', () => { abrirIA(true); $('ia-texto').value = 'Explique os versículos que marquei.'; $('ia-texto').focus(); });

  // ---------------------------------------------------------------------------
  // Ouvir: versículo por versículo, com o que está sendo lido marcado
  // ---------------------------------------------------------------------------
  let filaLeitura = null;
  function pararDeOuvir() {
    filaLeitura = null;
    est.lendo = false;
    if (G) G.pararFala();
    $('btn-ouvir').setAttribute('aria-pressed', 'false');
    for (const el of document.querySelectorAll('.verso.lendo')) el.classList.remove('lendo');
  }
  function ouvirCapitulo() {
    if (!G || !G.podeFalar() || !est.leitura) { avisar('Este navegador não tem voz para ler.'); return; }
    if (est.lendo) { pararDeOuvir(); return; }
    est.lendo = true;
    $('btn-ouvir').setAttribute('aria-pressed', 'true');
    const versos = est.selecao.size ? est.leitura.versos.filter((v) => est.selecao.has(v.n)) : est.leitura.versos;
    const fila = { i: 0, versos };
    filaLeitura = fila;
    const proximo = () => {
      if (filaLeitura !== fila) return;
      for (const el of document.querySelectorAll('.verso.lendo')) el.classList.remove('lendo');
      if (fila.i >= fila.versos.length) { pararDeOuvir(); return; }
      const v = fila.versos[fila.i++];
      const el = $('texto').querySelector(`[data-n="${v.n}"]`);
      if (el) { el.classList.add('lendo'); el.scrollIntoView({ block: 'nearest' }); }
      const prefixo = fila.i === 1 ? `${est.leitura.referencia.replace(/:/g, ', versículo ')}. ` : '';
      G.falar(`${prefixo}${v.t}`, { aoTerminar: proximo });
    };
    proximo();
  }
  $('btn-ouvir').addEventListener('click', ouvirCapitulo);

  // ---------------------------------------------------------------------------
  // O versículo do dia, baixar e buscar
  // ---------------------------------------------------------------------------
  $('btn-dia-ler').addEventListener('click', () => { const r = est.estado.dia.ref; abrir(r.livro, r.capitulo, { verso: r.inicio }); });
  $('btn-dia-ouvir').addEventListener('click', () => { const d = est.estado.dia; if (G && d.texto) G.falar(`${d.referencia}. ${d.texto}`); });
  $('btn-dia-favoritar').addEventListener('click', () => favoritar(est.estado.dia.referencia));
  $('btn-baixar').addEventListener('click', async () => {
    $('btn-baixar').disabled = true;
    $('estado-baixar').textContent = 'Baixando a Bíblia Livre… (pode levar um minuto)';
    try {
      const r = await chamar('/api/biblia/baixar');
      $('estado-baixar').textContent = `Pronto: ${r.traducao.nome} instalada.`;
      await carregarEstado();
    } catch (e) {
      $('estado-baixar').textContent = `Não deu: ${e.message}. No terminal: gemini-code biblia baixar`;
      $('btn-baixar').disabled = false;
    }
  });

  $('btn-buscar').addEventListener('click', () => { $('dlg-buscar').showModal(); $('termo').focus(); });
  $('form-buscar').addEventListener('submit', async (e) => {
    const valor = e.submitter ? e.submitter.value : 'buscar';
    if (valor !== 'buscar') return;
    e.preventDefault();
    const termo = $('termo').value.trim();
    const ul = $('resultados');
    ul.textContent = '';
    if (termo.length < 2) { $('resumo-busca').textContent = 'Escreva pelo menos 2 letras.'; return; }
    $('resumo-busca').textContent = 'Buscando…';
    try {
      const r = await chamar('/api/biblia/buscar', comTraducao({ termo }));
      $('resumo-busca').textContent = r.total ? `${r.total} ${r.total === 1 ? 'versículo' : 'versículos'}${r.total > r.resultados.length ? ` (os primeiros ${r.resultados.length})` : ''}` : 'Nenhum versículo com isso.';
      for (const x of r.resultados) {
        ul.append(h('li', {}, h('button', { class: 'item', type: 'button', onclick: () => { $('dlg-buscar').close(); abrir(x.livro, x.capitulo, { verso: x.verso }); } },
          h('span', { class: 'ref', texto: x.referencia }), h('span', { class: 'trecho', texto: x.trecho }))));
      }
    } catch (err) { $('resumo-busca').textContent = err.message; }
  });

  // ---------------------------------------------------------------------------
  // A IA (o chat do site, com o capítulo aberto junto; o servidor lê o texto do disco)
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
    $('btn-ia').setAttribute('aria-expanded', String(abrir));
    if (abrir) $('ia-texto').focus();
  }
  function cartaoPergunta(ev) {
    const li = h('li', { class: 'ia-pergunta', 'data-pergunta': String(ev.id || '') });
    const responder = async (resposta) => {
      li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await chamar('/api/confirmar', { id: ev.id, resposta }); li.append(h('p', { texto: resposta === 's' ? 'Permitido.' : 'Não permitido.' })); } catch (e) { li.append(h('p', { texto: e.message })); }
    };
    li.append(h('strong', { texto: 'A IA pede a sua permissão' }), h('pre', { texto: G.lerPergunta(ev.texto).texto }),
      h('div', { class: 'botoes' }, botao('Permitir', () => responder('s'), 'botao pequeno primario'), botao('Não permitir', () => responder('n'))));
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
  }
  async function pedirIA(pedido) {
    pedido = String(pedido || '').trim();
    if (!pedido || est.iaOcupada) return;
    if (!api) { msg('erro', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code biblia).'); caixaIA.devolver(pedido); return; }
    marcarIA(true);
    msg('voce', pedido);
    const st = msg('status', 'Lendo o trecho…');
    let resposta = '';
    let recebida = false; // o servidor aceitou a pergunta (antes disso, um erro devolve o texto para a caixa)
    const aoVivo = G.respostaAoVivo(() => msg('ia', ''), iaLista);
    const mostrar = (final) => aoVivo(resposta, final);
    try {
      const contexto = est.leitura ? comTraducao({ livro: est.livro, capitulo: est.capitulo, versos: [...est.selecao].sort((a, b) => a - b).slice(0, 60) }) : null;
      const res = await api('/api/conversa', { texto: pedido, ...(contexto ? { biblia: contexto } : {}) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro || `HTTP ${res.status}`); }
      recebida = true;
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { resposta += ev.texto || ''; mostrar(false); } else if (ev.tipo === 'ferramenta') st.textContent = ev.nome === 'biblia' ? 'Lendo a Bíblia…' : `Usando: ${ev.nome}`;
        else if (ev.tipo === 'pergunta') cartaoPergunta(ev);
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
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('ia').hidden && !document.querySelector('dialog[open]')) abrirIA(false);
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft' && !document.querySelector('dialog[open]')) $('btn-anterior').click();
    if (e.key === 'ArrowRight' && !document.querySelector('dialog[open]')) $('btn-proximo').click();
  });

  try { const l = Number(localStorage.getItem(CHAVE_LETRA)); if (l >= 14 && l <= 34) est.letra = l; } catch { /* padrão */ }
  try { const t = localStorage.getItem(CHAVE_TRADUCAO); if (typeof t === 'string' && TRADUCAO_OK.test(t)) est.traducao = t; } catch { /* a primeira */ }
  aplicarLetra();
  carregarEstado().finally(() => G.pronta()); // v0.112.0: até aqui a página espera (ver G.pronta em comum.js)

  window.__biblia = Object.freeze({ est, abrir, carregarEstado, pedirIA, ouvirCapitulo, pararDeOuvir, referenciasDaSelecao, importar });
})();
