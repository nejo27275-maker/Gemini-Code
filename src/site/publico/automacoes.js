/* automacoes.js (v0.63.0) — o editor de automações por nós do gemini-code (como o n8n): os nós no quadro, ligados por
 * linhas; arrastar, aproximar, adicionar um nó pela saída de outro, o painel com os campos do nó escolhido (e as
 * variáveis {{no.campo}} dos nós de antes), o gatilho (agora, numa data, todo dia, a cada X minutos), salvar, rodar
 * agora (com o resultado de cada nó), ativar/pausar e a IA, que só PROPÕE (a pessoa revisa e salva).
 * Tudo é montado elemento por elemento (textContent/createElementNS); o servidor confere a automação inteira. */
(function () {
  'use strict';

  const G = window.GeminiSite;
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
  const svg = (tag, attrs = {}) => { const el = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
  const clonar = (x) => JSON.parse(JSON.stringify(x));

  // ---------------------------------------------------------------------------
  // Os tipos de nó na tela
  // ---------------------------------------------------------------------------
  // símbolos de texto (não emoji): aparecem em qualquer aparelho, com a cor do nó por trás
  const VISUAL = {
    notificar: { icone: '!', cor: '#f59e0b' }, esperar: { icone: '◷', cor: '#64748b' }, http: { icone: '⇄', cor: '#0ea5e9' },
    condicao: { icone: '?', cor: '#a855f7' }, agente: { icone: '✦', cor: '#4f46e5' }, biblia: { icone: '“', cor: '#8a4b20' },
    antivirus: { icone: '◈', cor: '#16a34a' }, adb: { icone: '▣', cor: '#0891b2' }, registrar: { icone: '≡', cor: '#6b7280' },
    google: { icone: '▦', cor: '#2563eb' }, // v0.69.0: o resumo do dia do Google
  };
  const celular = () => window.matchMedia('(max-width: 700px)').matches;
  const SAIDAS = {
    notificar: ['titulo', 'texto'], esperar: ['segundos'], http: ['status', 'ok', 'texto', 'erro', 'json'], condicao: ['valor', 'resultado'],
    agente: ['texto'], biblia: ['referencia', 'texto'], antivirus: ['perigo', 'atencao', 'total', 'resumo'], adb: ['texto'], registrar: ['texto'],
    google: ['texto', 'eventos', 'tarefas', 'naoLidos'],
  };
  const PADRAO = {
    notificar: () => ({ titulo: 'gemini-code', texto: 'Escreva a mensagem' }), esperar: () => ({ segundos: 60 }),
    http: () => ({ url: 'https://', metodo: 'GET' }), condicao: () => ({ valor: '', operador: 'igual', comparar: '' }),
    agente: () => ({ prompt: 'Diga o que o agente deve fazer (ele só lê, a não ser que você libere outras ferramentas).' }),
    biblia: () => ({}), antivirus: () => ({}), adb: () => ({ passos: [{ acao: 'tecla', tecla: 'home' }] }), registrar: () => ({ texto: '' }),
    google: () => ({ dia: 'hoje' }),
  };
  const OPERADOR_TEXTO = { igual: 'é igual a', diferente: 'é diferente de', contem: 'contém', nao_contem: 'não contém', maior: 'é maior que', menor: 'é menor que', vazio: 'está vazio', nao_vazio: 'não está vazio' };
  const LIVRES = new Set(['read_file', 'list_dir', 'search_files', 'glob_files', 'pesquisar', 'web_fetch', 'read_skill']);
  const NO_W = 230;

  const est = {
    tipos: [], modelos: [], lista: [], cidades: [],
    fluxo: null, versao: null, ativo: false, sujo: false, anterior: null,
    sel: null, pan: { x: 60, y: 40 }, zoom: 1, resultado: null, rodando: false, iaOcupada: false, servico: null, ligar: null,
  };

  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code automacao)');
    const res = await api(caminho, corpo);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(j.erro || `HTTP ${res.status}`), { conflito: j.conflito, status: res.status });
    return j;
  }
  function status(texto, erro = false) {
    const el = $('status');
    el.textContent = texto || '';
    el.classList.toggle('erro', Boolean(erro));
  }
  async function confirmar(texto) {
    const { valor } = await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = texto; } });
    return valor === 'sim';
  }
  function marcarSujo() {
    est.sujo = true;
    status('Mudanças não salvas');
  }

  // ---------------------------------------------------------------------------
  // Carregar, abrir, novo
  // ---------------------------------------------------------------------------
  async function carregar() {
    try {
      const [t, m] = await Promise.all([chamar('/api/automacoes/tipos'), chamar('/api/automacoes/modelos')]);
      est.tipos = t.tipos;
      est.modelos = m.modelos;
      est.cidades = Array.isArray(m.cidades) ? m.cidades : [];
    } catch (e) { if (!est.fluxo) mostrarVazio(); status(e.message, true); return; }
    montarModelos();
    await carregarLista();
    // v0.107.0: os modelos já aparecem enquanto a lista carrega; quem tocou num deles (ou em "em branco") fica com ele:
    // o fim do carregamento não pode desenhar por cima nem apagar a escolha
    if (est.fluxo) return;
    if (est.lista.length) await abrir(est.lista[0].id, { seVazio: true }); else mostrarVazio();
  }
  async function carregarLista() {
    try {
      const r = await chamar('/api/automacoes/lista');
      est.lista = r.automacoes;
      est.servico = typeof r.servico === 'boolean' ? r.servico : null;
      est.ligar = r.ligar || null;
    } catch (e) { status(e.message, true); }
    mostrarFaixas();
    const sel = $('sel-fluxo');
    sel.textContent = '';
    if (!est.lista.length) sel.append(h('option', { value: '', texto: 'Nenhuma ainda' }));
    for (const a of est.lista) sel.append(h('option', { value: a.id, texto: `${a.ativo ? '● ' : ''}${a.nome}` }));
    if (est.fluxo && est.fluxo.id) sel.value = est.fluxo.id;
  }
  // v0.107.0: ligado, o serviço de rotinas não volta sozinho depois de reiniciar o aparelho: a página oferece
  const junto = G.faixaJunto({ oQue: 'as automações', chamar, status, aoMudar: carregarLista });
  function mostrarFaixas() {
    const temAtiva = est.lista.some((a) => a.ativo);
    // ativa sem o serviço de rotinas ligado não roda nunca: avisa (o servidor só confere o /health dele, em 127.0.0.1)
    $('faixa-servico').hidden = !(est.servico === false && temAtiva);
    junto.mostrar(est.ligar, est.servico === true && temAtiva);
    $('mais-junto').hidden = !est.ligar;
    if (est.ligar) $('mais-junto').textContent = `${est.ligar.junto ? 'Não ligar mais' : 'Ligar'} as automações junto com o ${est.ligar.onde}`;
  }
  function mostrarVazio() {
    est.fluxo = null;
    $('vazio').hidden = false;
    document.querySelector('.zoom').hidden = true;
    $('barra').hidden = true;
    $('painel').hidden = true;
    $('nos').textContent = '';
    $('ligacoes').textContent = '';
  }
  const doServidor = (a) => ({ id: a.id, nome: a.nome, ...(a.descricao ? { descricao: a.descricao } : {}), gatilho: a.gatilho, inicio: a.inicio, nos: a.nos });
  async function abrir(id, { seVazio = false } = {}) {
    try {
      const r = await chamar('/api/automacoes/abrir', { id });
      if (seVazio && est.fluxo) return; // a pessoa começou outra enquanto a primeira da lista chegava
      carregarFluxo(doServidor(r.automacao), { versao: r.automacao.versao, ativo: r.automacao.ativo });
      if (r.execucoes && r.execucoes[0]) mostrarExecucao(r.execucoes[0], { ultima: true });
    } catch (e) { status(e.message, true); }
  }
  function carregarFluxo(fluxo, { versao = null, ativo = false, sujo = false } = {}) {
    est.fluxo = fluxo;
    est.versao = versao;
    est.ativo = ativo;
    est.sujo = sujo;
    est.sel = null;
    est.resultado = null;
    esquecerDesfazer();
    $('vazio').hidden = true;
    document.querySelector('.zoom').hidden = false;
    $('barra').hidden = false;
    $('painel').hidden = true;
    $('execucao').hidden = true;
    if (precisaDeLayout(fluxo)) organizar(fluxo);
    desenhar();
    verTudo();
    status(sujo ? 'Mudanças não salvas' : '');
    if (fluxo.id) $('sel-fluxo').value = fluxo.id;
  }
  // v0.113.0: um desenho para cada modelo (o que não tem o seu leva o das automações)
  const DESENHO_DO_MODELO = Object.freeze({ 'versiculo-manha': 'biblia', 'resumo-dia': 'agenda', 'site-fora': 'site', 'downloads-antivirus': 'escudo', 'resumo-agente': 'pastabaixar', agua: 'sino', chuva: 'tempo', 'tempo-manha': 'tempo', depois: 'relogio' });
  function montarModelos() {
    for (const ul of [$('lista-modelos'), $('lista-modelos-vazio')]) {
      ul.textContent = '';
      for (const m of est.modelos) {
        const desenho = Object.prototype.hasOwnProperty.call(DESENHO_DO_MODELO, m.id) ? DESENHO_DO_MODELO[m.id] : 'fluxo';
        ul.append(h('li', {}, h('button', { type: 'button', onclick: () => { $('dlg-nova').close(); usarModelo(m); } },
          window.DesenhosNucleo.ladrilho(desenho, document),
          h('span', { class: 'textos' }, h('span', { class: 'nome-modelo', texto: m.nome }), h('span', { class: 'desc', texto: m.descricao || '' })))));
      }
    }
  }
  async function podeTrocar() {
    return !est.sujo || confirmar('Há mudanças não salvas nesta automação. Descartar?');
  }
  async function usarModelo(m) {
    if (!(await podeTrocar())) return;
    const f = clonar(m);
    delete f.id; // o id do modelo não é o da automação (ela ganha um ao salvar)
    carregarFluxo(f, { sujo: true });
  }
  async function emBranco() {
    if (!(await podeTrocar())) return;
    carregarFluxo({ nome: 'Nova automação', gatilho: { tipo: 'manual' }, inicio: 'avisar', nos: [{ id: 'avisar', tipo: 'notificar', config: PADRAO.notificar(), x: 40, y: 40 }] }, { sujo: true });
  }

  // ---------------------------------------------------------------------------
  // Desfazer (o botão e Ctrl+Z): uma cópia da automação antes de cada mudança
  // ---------------------------------------------------------------------------
  const pilhaDesfazer = [];
  function lembrar() {
    if (!est.fluxo) return;
    pilhaDesfazer.push(JSON.stringify(est.fluxo));
    if (pilhaDesfazer.length > 60) pilhaDesfazer.shift();
    $('btn-desfazer').disabled = false;
  }
  function esquecerDesfazer() {
    pilhaDesfazer.length = 0;
    $('btn-desfazer').disabled = true;
  }
  function desfazer() {
    const copia = pilhaDesfazer.pop();
    $('btn-desfazer').disabled = !pilhaDesfazer.length;
    if (!copia || !est.fluxo) return;
    est.fluxo = JSON.parse(copia);
    est.sel = null;
    $('painel').hidden = true; // os campos abertos eram do nó de antes
    marcarSujo();
    desenhar();
  }
  $('btn-desfazer').addEventListener('click', desfazer);

  // ---------------------------------------------------------------------------
  // Organizar (as propostas da IA e os modelos podem vir sem posição)
  // ---------------------------------------------------------------------------
  function precisaDeLayout(f) {
    const vistos = new Set();
    for (const n of f.nos) { const k = `${n.x || 0},${n.y || 0}`; if (vistos.has(k)) return true; vistos.add(k); }
    return false;
  }
  function organizar(f) {
    const porId = new Map(f.nos.map((n) => [n.id, n]));
    const pos = new Map();
    const fila = [[f.inicio, 0, 0]];
    while (fila.length) {
      const [id, nivel, col] = fila.shift();
      if (!id || pos.has(id) || !porId.has(id)) continue;
      pos.set(id, [col, nivel]);
      const n = porId.get(id);
      if (n.tipo === 'condicao') { fila.push([n.sim, nivel + 1, col - 1]); fila.push([n.nao, nivel + 1, col + 1]); } else fila.push([n.proximo, nivel + 1, col]);
    }
    let extra = 0;
    for (const n of f.nos) {
      const [c, l] = pos.get(n.id) || [3, extra++];
      n.x = 280 + c * 280;
      n.y = 40 + l * 240;
    }
  }

  // ---------------------------------------------------------------------------
  // Desenhar
  // ---------------------------------------------------------------------------
  const tela = $('tela');
  const mundo = $('mundo');
  const camada = $('nos');
  const linhas = $('ligacoes');
  const tipoNome = (t) => (est.tipos.find((x) => x.id === t) || { nome: t }).nome;
  const curto = (t, n = 70) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  function resumoDoNo(n) {
    const c = n.config || {};
    switch (n.tipo) {
      case 'notificar': return curto(`"${c.titulo || 'gemini-code'}": ${c.texto || ''}`);
      case 'esperar': return `${c.segundos || 60} s`;
      // só o site e o caminho (o resto do endereço, como os parâmetros de uma API, não cabe no cartão)
      case 'http': { let alvo = c.url || ''; try { const u = new URL(alvo); alvo = `${u.host}${u.pathname === '/' ? '' : u.pathname}${u.search ? '?…' : ''}`; } catch { /* como está */ } return curto(`${c.metodo || 'GET'} ${alvo}`, 48); }
      case 'condicao': return curto(`${c.valor || '…'} ${OPERADOR_TEXTO[c.operador] || ''} ${['vazio', 'nao_vazio'].includes(c.operador) ? '' : c.comparar || ''}`);
      case 'agente': return curto(c.prompt);
      case 'biblia': return 'o versículo de hoje';
      case 'antivirus': return 'verifica os downloads';
      case 'google': return `${c.dia === 'amanha' ? 'amanhã' : 'hoje'}: ${(Array.isArray(c.incluir) && c.incluir.length ? c.incluir : ['agenda', 'tarefas', 'emails']).join(', ')}`;
      case 'adb': return `${(c.passos || []).length} passo(s) no aparelho`;
      case 'registrar': return curto(c.texto);
      default: return '';
    }
  }
  function aplicarVista() { mundo.style.transform = `translate(${est.pan.x}px, ${est.pan.y}px) scale(${est.zoom})`; }

  function desenhar() {
    const f = est.fluxo;
    camada.textContent = '';
    if (!f) return;
    $('nome').value = f.nome || '';
    $('texto-gatilho').textContent = textoDoGatilho(f.gatilho);
    $('btn-ativar').textContent = est.ativo ? 'Pausar' : 'Ativar';
    $('btn-ativar').classList.toggle('ativo', est.ativo);
    $('btn-ativar').title = est.ativo ? 'Ativa: roda sozinha no horário. Toque para pausar.' : 'Agendar: roda sozinha no horário do gatilho';
    $('btn-apagar').disabled = !f.id;
    for (const n of f.nos) camada.append(cartao(n));
    desenharLigacoes();
    aplicarVista();
  }
  function cartao(n) {
    const v = VISUAL[n.tipo] || { icone: '•', cor: '#888' };
    const r = est.resultado && est.resultado.get(n.id);
    const cls = ['no', est.sel === n.id ? 'selecionado' : '', est.fluxo.inicio === n.id ? 'inicio' : '', r ? (r.ok ? 'ok' : 'falhou') : (est.resultado ? 'pulou' : '')].filter(Boolean).join(' ');
    // v0.81.0: o cartão é um grupo, e o que abre o nó é um botão de verdade dentro dele. Antes o cartão inteiro era
    // role=button com os botões "+" dentro, e o leitor de tela não anuncia o que fica dentro de um botão.
    const el = h('div', { class: cls, 'data-id': n.id, role: 'group', 'aria-label': `${tipoNome(n.tipo)} ${n.id}` });
    el.style.left = `${n.x}px`;
    el.style.top = `${n.y}px`;
    const icone = h('span', { class: 'no-icone', texto: v.icone, 'aria-hidden': 'true' });
    icone.style.background = v.cor;
    // v0.80.0: branco ou quase preto, o que tiver mais contraste (o "!" branco no âmbar tinha 2,15:1)
    if (G && G.textoSobre) icone.style.color = G.textoSobre(v.cor);
    // dentro de um botão só cabe conteúdo de frase: span, não div
    const principal = h('button', { class: 'no-principal', type: 'button', title: 'Abrir este nó (Delete apaga)' },
      h('span', { class: 'no-topo' }, icone, h('span', { class: 'no-tipo', texto: tipoNome(n.tipo) }), h('span', { class: 'no-id', texto: n.id })),
      h('span', { class: 'no-corpo', texto: resumoDoNo(n) }),
      r ? h('span', { class: `no-resultado ${r.ok ? 'ok' : 'falhou'}`, texto: `${r.ok ? '✓' : '✗'} ${curto(r.ok ? r.resumo || 'ok' : r.erro, 90)}` }) : null);
    el.append(principal);
    const saidas = h('div', { class: 'no-saidas' });
    if (n.tipo === 'condicao') {
      saidas.append(h('button', { class: 'saida sim', type: 'button', 'data-saida': 'sim', texto: n.sim ? 'sim' : '+ sim', title: 'Adicionar um nó para quando der "sim"' }));
      saidas.append(h('button', { class: 'saida nao', type: 'button', 'data-saida': 'nao', texto: n.nao ? 'não' : '+ não', title: 'Adicionar um nó para quando der "não"' }));
    } else saidas.append(h('button', { class: 'saida', type: 'button', 'data-saida': 'proximo', texto: '+', title: 'Adicionar o próximo nó', 'aria-label': 'Adicionar o próximo nó' }));
    el.append(saidas);
    return el;
  }
  function centroDaSaida(n, qual) {
    const el = camada.querySelector(`[data-id="${CSS.escape(n.id)}"]`);
    const alto = el ? el.offsetHeight : 110;
    const x = qual === 'sim' ? n.x + NO_W * 0.32 : qual === 'nao' ? n.x + NO_W * 0.68 : n.x + NO_W / 2;
    return [x, n.y + alto];
  }
  function desenharLigacoes() {
    linhas.textContent = '';
    const f = est.fluxo;
    if (!f) return;
    const porId = new Map(f.nos.map((n) => [n.id, n]));
    const O = 5000; // o svg começa em -5000, -5000
    const passou = new Set();
    if (est.resultado) {
      for (const [id, r] of est.resultado) {
        const n = porId.get(id);
        if (!n || !r.ok) continue;
        const prox = n.tipo === 'condicao' ? (r.caminho === 'sim' ? n.sim : n.nao) : n.proximo;
        if (prox) passou.add(`${id}>${prox}`);
      }
    }
    for (const n of f.nos) {
      const saidas = n.tipo === 'condicao' ? [['sim', n.sim], ['nao', n.nao]] : [['proximo', n.proximo]];
      for (const [qual, alvo] of saidas) {
        if (!alvo || !porId.has(alvo)) continue;
        const a = porId.get(alvo);
        const [x1, y1] = centroDaSaida(n, qual);
        const x2 = a.x + NO_W / 2;
        const y2 = a.y;
        const dy = Math.max(40, Math.abs(y2 - y1) / 2);
        const d = `M ${x1 + O} ${y1 + O} C ${x1 + O} ${y1 + O + dy}, ${x2 + O} ${y2 + O - dy}, ${x2 + O} ${y2 + O}`;
        linhas.append(svg('path', { d, class: `${qual === 'proximo' ? '' : qual}${passou.has(`${n.id}>${alvo}`) ? ' passou' : ''}`.trim() }));
        if (qual !== 'proximo') {
          const rotulo = svg('text', { x: x1 + O + (qual === 'sim' ? -28 : 6), y: y1 + O + 18, class: qual });
          rotulo.textContent = qual === 'sim' ? 'sim' : 'não';
          linhas.append(rotulo);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Mexer: arrastar nós, arrastar a tela, aproximar
  // ---------------------------------------------------------------------------
  let arrasto = null;
  // no celular, dois dedos aproximam e afastam (pinça) em volta do meio deles
  const toques = new Map();
  let pinca = null;
  tela.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const no = e.target.closest('.no');
    if (e.target.closest('.saida')) return;
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { tela.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
    if (toques.size >= 2) {
      if (!pinca) {
        const [p1, p2] = [...toques.values()];
        if (arrasto && arrasto.tipo === 'no' && arrasto.moveu) marcarSujo();
        arrasto = null;
        tela.classList.remove('arrastando');
        pinca = { d0: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1, z0: est.zoom };
      }
      return;
    }
    if (no) {
      const n = est.fluxo.nos.find((x) => x.id === no.dataset.id);
      arrasto = { tipo: 'no', n, el: no, x0: e.clientX, y0: e.clientY, nx: n.x, ny: n.y, moveu: false, id: e.pointerId };
    } else arrasto = { tipo: 'tela', x0: e.clientX, y0: e.clientY, px: est.pan.x, py: est.pan.y, id: e.pointerId, moveu: false };
  });
  tela.addEventListener('pointermove', (e) => {
    if (toques.has(e.pointerId)) toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinca) {
      if (toques.size < 2) return;
      const [p1, p2] = [...toques.values()];
      const alvo = Math.max(0.3, Math.min(2, (pinca.z0 * (Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1)) / pinca.d0));
      zoomEm(alvo / est.zoom, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      return;
    }
    const a = arrasto;
    if (!a || a.id !== e.pointerId) return;
    const dx = e.clientX - a.x0;
    const dy = e.clientY - a.y0;
    if (!a.moveu && Math.hypot(dx, dy) < 5) return;
    if (!a.moveu && a.tipo === 'no') lembrar(); // antes de mudar a posição
    a.moveu = true;
    if (a.tipo === 'no') {
      a.n.x = Math.round(a.nx + dx / est.zoom);
      a.n.y = Math.round(a.ny + dy / est.zoom);
      a.el.style.left = `${a.n.x}px`;
      a.el.style.top = `${a.n.y}px`;
      desenharLigacoes();
    } else {
      tela.classList.add('arrastando');
      est.pan.x = a.px + dx;
      est.pan.y = a.py + dy;
      aplicarVista();
    }
  });
  function soltar(e) {
    toques.delete(e.pointerId);
    if (pinca) { if (toques.size < 2) pinca = null; return; } // o dedo que fica não começa a arrastar
    const a = arrasto;
    if (!a || a.id !== e.pointerId) return;
    arrasto = null;
    tela.classList.remove('arrastando');
    if (a.tipo === 'no') {
      if (a.moveu) marcarSujo();
      else escolher(a.n.id);
    } else if (!a.moveu) fecharPainel();
  }
  tela.addEventListener('pointerup', soltar);
  tela.addEventListener('pointercancel', soltar);
  tela.addEventListener('click', (e) => {
    const s = e.target.closest('.saida');
    if (s) { const no = s.closest('.no'); adicionarDepois(no.dataset.id, s.dataset.saida); return; }
    // pelo teclado (Enter ou espaço no botão do nó) o clique chega com detail 0; o do mouse é tratado ao soltar
    if (e.detail === 0) { const b = e.target.closest('.no-principal'); if (b) escolher(b.closest('.no').dataset.id); }
  });
  // pelo teclado: Tab chega no botão de cada nó; Enter abre (é um botão), Delete apaga (com desfazer)
  tela.addEventListener('keydown', (e) => {
    const b = e.target.closest ? e.target.closest('.no-principal') : null;
    if (b && e.key === 'Delete') { e.preventDefault(); apagarNo(b.closest('.no').dataset.id); }
  });
  tela.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomEm(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY);
    else { est.pan.x -= e.deltaX; est.pan.y -= e.deltaY; aplicarVista(); }
  }, { passive: false });
  function zoomEm(fator, cx, cy) {
    const r = tela.getBoundingClientRect();
    const px = (cx === undefined ? r.width / 2 : cx - r.left);
    const py = (cy === undefined ? r.height / 2 : cy - r.top);
    const novo = Math.max(0.3, Math.min(2, est.zoom * fator));
    est.pan.x = px - ((px - est.pan.x) * novo) / est.zoom;
    est.pan.y = py - ((py - est.pan.y) * novo) / est.zoom;
    est.zoom = novo;
    aplicarVista();
  }
  function verTudo() {
    const f = est.fluxo;
    if (!f || !f.nos.length) return;
    const r = tela.getBoundingClientRect();
    const xs = f.nos.map((n) => n.x);
    const ys = f.nos.map((n) => n.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const larg = Math.max(...xs) - minX + NO_W;
    const alt = Math.max(...ys) - minY + 140;
    est.zoom = Math.max(0.3, Math.min(1.2, Math.min((r.width - 40) / larg, (r.height - 40) / alt)));
    est.pan.x = (r.width - larg * est.zoom) / 2 - minX * est.zoom;
    est.pan.y = Math.max(20, (r.height - alt * est.zoom) / 2) - minY * est.zoom + 10;
    aplicarVista();
  }
  $('btn-mais').addEventListener('click', () => zoomEm(1.2));
  $('btn-menos').addEventListener('click', () => zoomEm(1 / 1.2));
  $('btn-ver-tudo').addEventListener('click', verTudo);

  // ---------------------------------------------------------------------------
  // Adicionar e apagar nós
  // ---------------------------------------------------------------------------
  async function escolherTipo() {
    const dlg = $('dlg-tipo');
    const { valor } = await G.abrirDialogo(dlg, { antes: () => {
      const ul = $('lista-tipos');
      ul.textContent = '';
      for (const t of est.tipos) {
        const v = VISUAL[t.id] || {};
        ul.append(h('li', {}, h('button', { type: 'button', onclick: () => dlg.close(t.id) },
          h('span', { class: 'nome-tipo', texto: `${v.icone || '•'} ${t.nome}` }), h('span', { class: 'desc', texto: t.descricao }))));
      }
    } });
    return est.tipos.some((t) => t.id === valor) ? valor : null;
  }
  function idNovo(tipo) {
    const base = tipo.slice(0, 12);
    for (let i = 1; ; i++) { const id = `${base}${i}`; if (!est.fluxo.nos.some((n) => n.id === id)) return id; }
  }
  async function adicionarDepois(paiId, saida) {
    const tipo = await escolherTipo();
    if (!tipo) return;
    const f = est.fluxo;
    const pai = f.nos.find((n) => n.id === paiId);
    if (!pai || f.nos.length >= 40) { status('No máximo 40 nós.', true); return; }
    lembrar();
    const antes = pai[saida] || null;
    const novo = { id: idNovo(tipo), tipo, config: PADRAO[tipo](), x: pai.x + (saida === 'sim' ? -150 : saida === 'nao' ? 150 : 0), y: pai.y + 240 };
    if (tipo === 'condicao') { novo.sim = antes; novo.nao = null; } else novo.proximo = antes;
    // o que vinha depois desce para dar lugar
    if (antes) for (const n of f.nos) if (alcanca(antes, n.id)) n.y += 240;
    f.nos.push(novo);
    pai[saida] = novo.id;
    marcarSujo();
    est.sel = novo.id;
    desenhar();
    abrirPainel(novo);
  }
  /** O nó `de` chega no nó `ate` seguindo as ligações? */
  function alcanca(de, ate) {
    const porId = new Map(est.fluxo.nos.map((n) => [n.id, n]));
    const vistos = new Set();
    const pilha = [de];
    while (pilha.length) {
      const id = pilha.pop();
      if (!id || vistos.has(id)) continue;
      if (id === ate) return true;
      vistos.add(id);
      const n = porId.get(id);
      if (n) pilha.push(n.proximo, n.sim, n.nao);
    }
    return false;
  }
  function apagarNo(id) {
    const f = est.fluxo;
    if (f.nos.length <= 1) { status('A automação precisa de pelo menos um nó.', true); return; }
    const n = f.nos.find((x) => x.id === id);
    if (!n) return;
    lembrar();
    // quem apontava para ele passa a apontar para o que vinha depois (num nó simples)
    const depois = n.tipo !== 'condicao' ? n.proximo : null;
    f.nos = f.nos.filter((x) => x.id !== id);
    for (const x of f.nos) for (const k of ['proximo', 'sim', 'nao']) if (x[k] === id) x[k] = depois;
    if (f.inicio === id) f.inicio = depois || f.nos[0].id;
    est.sel = null;
    fecharPainel();
    marcarSujo();
    desenhar();
    status('Nó apagado (Ctrl+Z ou ↶ desfaz)');
  }

  // ---------------------------------------------------------------------------
  // O painel do nó
  // ---------------------------------------------------------------------------
  let ultimoCampo = null;
  function escolher(id) {
    est.sel = id;
    for (const el of camada.querySelectorAll('.no')) el.classList.toggle('selecionado', el.dataset.id === id);
    const n = est.fluxo.nos.find((x) => x.id === id);
    if (n) abrirPainel(n);
  }
  function fecharPainel() {
    $('painel').hidden = true;
    est.sel = null;
    for (const el of camada.querySelectorAll('.no.selecionado')) el.classList.remove('selecionado');
  }
  $('btn-fechar-painel').addEventListener('click', fecharPainel);

  function atualizarCartao(n) {
    const el = camada.querySelector(`[data-id="${CSS.escape(n.id)}"] .no-corpo`);
    if (el) el.textContent = resumoDoNo(n);
    desenharLigacoes();
  }
  function campo(rotulo, el) { return h('label', { class: 'campo' }, h('span', { texto: rotulo }), el); }
  /** Uma cópia para o desfazer por vez que a pessoa entra no campo (não uma por letra). */
  function umaVezPorFoco(el) {
    let feito = false;
    el.addEventListener('focus', () => { feito = false; });
    return () => { if (!feito) { feito = true; lembrar(); } };
  }
  function entrada(n, chave, { tipo = 'text', area = false, numero = false, placeholder = '' } = {}) {
    const valor = n.config[chave];
    const el = area ? h('textarea', { rows: '4', placeholder }) : h('input', { type: tipo, placeholder });
    el.value = valor === undefined || valor === null ? '' : String(valor);
    const lembrarUmaVez = umaVezPorFoco(el);
    el.addEventListener('focus', () => { ultimoCampo = el; });
    el.addEventListener('input', () => {
      lembrarUmaVez();
      if (numero) { const v = Number(el.value); n.config[chave] = el.value === '' || !Number.isFinite(v) ? undefined : Math.round(v); } else n.config[chave] = el.value;
      marcarSujo();
      atualizarCartao(n);
    });
    return el;
  }
  function selecao(n, chave, opcoes) {
    const el = h('select');
    for (const [v, t] of opcoes) el.append(h('option', { value: v, texto: t }));
    el.value = n.config[chave] || opcoes[0][0];
    el.addEventListener('change', () => { lembrar(); n.config[chave] = el.value; marcarSujo(); atualizarCartao(n); });
    return el;
  }
  /** Os nós que vêm antes deste (chegam nele): as saídas deles podem entrar nos textos como {{no.campo}}. */
  function anteriores(id) { return est.fluxo.nos.filter((x) => x.id !== id && alcanca(x.id, id)); }
  function inserirVariavel(texto) {
    const el = ultimoCampo && document.body.contains(ultimoCampo) ? ultimoCampo : null;
    if (!el) { status('Toque num campo de texto antes de escolher a variável.'); return; }
    const ini = el.selectionStart ?? el.value.length;
    const fim = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, ini) + texto + el.value.slice(fim);
    el.dispatchEvent(new Event('input'));
    el.focus();
    el.setSelectionRange(ini + texto.length, ini + texto.length);
  }
  function ligacao(n, chave, rotulo) {
    const el = h('select');
    el.append(h('option', { value: '', texto: '— terminar aqui —' }));
    for (const x of est.fluxo.nos) if (x.id !== n.id && !alcanca(x.id, n.id)) el.append(h('option', { value: x.id, texto: `${x.id} (${tipoNome(x.tipo)})` }));
    el.value = n[chave] || '';
    el.addEventListener('change', () => { lembrar(); n[chave] = el.value || null; marcarSujo(); desenhar(); escolher(n.id); });
    return campo(rotulo, el);
  }

  // v0.64.0: a previsão do tempo (Open-Meteo): trocar a cidade troca a latitude e a longitude do endereço
  function ehDoTempo(url) { try { return new URL(url).hostname === 'api.open-meteo.com'; } catch { return false; } }
  function escolhaDeCidade(n) {
    const el = h('select');
    const botao = h('button', { class: 'botao', type: 'button', texto: 'Procurar outra' });
    const u = new URL(n.config.url);
    const lat = Number(u.searchParams.get('latitude'));
    const lon = Number(u.searchParams.get('longitude'));
    const lista = G.listaDeCidades(el, botao, {
      capitais: est.cidades, chamar,
      aoEscolher: (c) => {
        lembrar();
        const novo = new URL(n.config.url);
        novo.searchParams.set('latitude', String(c.lat));
        novo.searchParams.set('longitude', String(c.lon));
        n.config.url = novo.href;
        marcarSujo();
        atualizarCartao(n);
        escolher(n.id); // o campo do endereço mostra o novo (o painel é refeito: o foco volta para a lista)
        const nova = $('painel-corpo').querySelector('.escolha-de-cidade select');
        if (nova) nova.focus();
      },
    });
    lista.mostrar(G.cidadeEm(est.cidades, lat, lon) || { nome: `Outro lugar (${lat}, ${lon})`, lat, lon });
    return h('div', { class: 'escolha-de-cidade' }, campo('Cidade (a previsão do tempo)', el), botao);
  }

  function abrirPainel(n) {
    $('painel').hidden = false;
    if (celular()) $('execucao').hidden = true; // no celular os dois sobem de baixo: um por vez
    $('painel-titulo').textContent = `${(VISUAL[n.tipo] || {}).icone || ''} ${tipoNome(n.tipo)} — ${n.id}`;
    const corpo = $('painel-corpo');
    corpo.textContent = '';
    ultimoCampo = null;
    const tipoInfo = est.tipos.find((t) => t.id === n.tipo);
    if (tipoInfo) corpo.append(h('p', { class: 'ajuda', texto: tipoInfo.descricao }));
    switch (n.tipo) {
      case 'notificar':
        corpo.append(campo('Título', entrada(n, 'titulo')), campo('Mensagem', entrada(n, 'texto', { area: true })));
        break;
      case 'esperar':
        corpo.append(campo('Segundos (até 3600)', entrada(n, 'segundos', { tipo: 'number', numero: true })));
        break;
      case 'http':
        // a previsão do tempo: a cidade primeiro (é o que a pessoa quer mudar)
        if (ehDoTempo(n.config.url) && est.cidades.length) corpo.append(escolhaDeCidade(n));
        corpo.append(campo('Endereço', entrada(n, 'url', { placeholder: 'https://...' })), campo('Método', selecao(n, 'metodo', [['GET', 'GET (lê a página)'], ['HEAD', 'HEAD (só o status)']])),
          campo('Esperar no máximo (ms)', entrada(n, 'timeoutMs', { tipo: 'number', numero: true, placeholder: '15000' })),
          h('p', { class: 'ajuda', texto: 'Fora do ar não para a automação: o status vira 0 e "ok" fica false. Use um "Se" depois.' }),
          h('p', { class: 'ajuda', texto: `Se a resposta for JSON (uma API), use {{${n.id}.json.caminho}}: cada parte do caminho é um campo ou a posição numa lista, como {{${n.id}.json.daily.temperature_2m_max.0}}.` }));
        break;
      case 'condicao':
        corpo.append(campo('Valor', entrada(n, 'valor', { placeholder: '{{site.status}}' })),
          campo('Comparação', selecao(n, 'operador', Object.entries(OPERADOR_TEXTO))),
          campo('Com', entrada(n, 'comparar', { placeholder: '200' })), ligacao(n, 'sim', 'Se sim, vai para'), ligacao(n, 'nao', 'Se não, vai para'));
        break;
      case 'agente': {
        corpo.append(campo('O pedido', entrada(n, 'prompt', { area: true })));
        const ferr = h('input', { type: 'text', placeholder: 'read_file, list_dir, search_files, glob_files' });
        ferr.value = Array.isArray(n.config.ferramentas) ? n.config.ferramentas.join(', ') : '';
        const aviso = h('p', { class: 'aviso', hidden: true });
        const conferir = () => {
          const lista = Array.isArray(n.config.ferramentas) ? n.config.ferramentas : [];
          const fortes = lista.filter((t) => !LIVRES.has(t));
          aviso.hidden = !fortes.length;
          aviso.textContent = fortes.length ? `Atenção: ${fortes.join(', ')} podem mudar coisas sem ninguém olhando. Só deixe se você entende o que o agente vai fazer.` : '';
        };
        const lembrarFerr = umaVezPorFoco(ferr);
        ferr.addEventListener('input', () => {
          lembrarFerr();
          const lista = ferr.value.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
          n.config.ferramentas = lista.length ? lista : undefined;
          conferir();
          marcarSujo();
        });
        conferir();
        corpo.append(campo('Ferramentas (vazio = só ler)', ferr), aviso, campo('Passos no máximo (1 a 60)', entrada(n, 'maxPassos', { tipo: 'number', numero: true, placeholder: '20' })));
        break;
      }
      case 'adb': {
        const area = h('textarea', { rows: '6', spellcheck: 'false' });
        area.value = JSON.stringify(n.config.passos || [], null, 2);
        const erro = h('p', { class: 'erro', hidden: true });
        const lembrarPassos = umaVezPorFoco(area);
        area.addEventListener('input', () => {
          lembrarPassos();
          try { n.config.passos = JSON.parse(area.value); erro.hidden = true; marcarSujo(); atualizarCartao(n); } catch { erro.hidden = false; erro.textContent = 'JSON inválido (ex.: [{"acao":"tecla","tecla":"home"}])'; }
        });
        corpo.append(campo('Passos (JSON)', area), erro, campo('Aparelho (opcional)', entrada(n, 'alvo', { placeholder: 'ex.: 192.168.0.20:5555' })),
          h('p', { class: 'ajuda', texto: 'Só passos seguros: tecla, abrir_app, fechar_app, abrir_link, digitar, estado, info, esperar.' }));
        break;
      }
      case 'registrar':
        corpo.append(campo('Texto', entrada(n, 'texto', { area: true })));
        break;
      case 'google': {
        // v0.69.0: o dia e o que entra no resumo (dos e-mails, só o número)
        corpo.append(campo('Qual dia', selecao(n, 'dia', [['hoje', 'Hoje'], ['amanha', 'Amanhã']])));
        const caixa = h('div', { class: 'opcoes-google' });
        const todas = [['agenda', 'Agenda'], ['tarefas', 'Tarefas'], ['emails', 'Quantos e-mails não lidos']];
        for (const [valor, rotulo] of todas) {
          const marca = h('input', { type: 'checkbox' });
          const atuais = Array.isArray(n.config.incluir) && n.config.incluir.length ? n.config.incluir : todas.map((x) => x[0]);
          marca.checked = atuais.includes(valor);
          marca.addEventListener('change', () => {
            lembrar();
            const marcadas = [...caixa.querySelectorAll('input')].map((x, i) => (x.checked ? todas[i][0] : null)).filter(Boolean);
            if (!marcadas.length) { marca.checked = true; status('Deixe pelo menos uma marcada.'); return; }
            n.config.incluir = marcadas.length === todas.length ? undefined : marcadas;
            marcarSujo();
            atualizarCartao(n);
          });
          caixa.append(h('label', { class: 'opcao' }, marca, h('span', { texto: rotulo })));
        }
        corpo.append(h('div', { class: 'campo' }, h('span', { texto: 'O que entra' }), caixa),
          h('p', { class: 'ajuda', texto: 'Precisa do Google conectado (no Termux: gemini-code google entrar). Use {{' + n.id + '.texto}} num "Avisar".' }));
        break;
      }
      default:
        break;
    }
    if (n.tipo !== 'condicao') corpo.append(ligacao(n, 'proximo', 'Depois, vai para'));
    // as variáveis dos nós de antes
    const vars = h('div', { class: 'variaveis' });
    for (const x of anteriores(n.id)) for (const c of SAIDAS[x.tipo] || []) vars.append(h('button', { type: 'button', texto: `{{${x.id}.${c}}}`, onclick: () => inserirVariavel(`{{${x.id}.${c}}}`) }));
    for (const c of ['data', 'hora']) vars.append(h('button', { type: 'button', texto: `{{agora.${c}}}`, onclick: () => inserirVariavel(`{{agora.${c}}}`) }));
    corpo.append(h('div', { class: 'campo' }, h('span', { texto: 'Variáveis (toque para pôr no campo)' }), vars));
    const botoes = h('div', { class: 'linha-botoes' });
    if (est.fluxo.inicio !== n.id) botoes.append(h('button', { class: 'botao pequeno', type: 'button', texto: 'Começar por este nó', onclick: () => { lembrar(); est.fluxo.inicio = n.id; marcarSujo(); desenhar(); escolher(n.id); } }));
    botoes.append(h('button', { class: 'botao pequeno', type: 'button', texto: 'Apagar este nó', onclick: () => apagarNo(n.id) }));
    corpo.append(botoes);
  }

  // ---------------------------------------------------------------------------
  // O gatilho
  // ---------------------------------------------------------------------------
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  function textoDoGatilho(g) {
    if (!g || g.tipo === 'manual') return 'Só quando eu mandar';
    if (g.tipo === 'uma_vez') return `Uma vez: ${new Date(g.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
    if (g.tipo === 'diario') return `Todo dia às ${g.hora}${g.dias ? ` (${g.dias.map((d) => DIAS[d]).join(', ')})` : ''}`;
    if (g.minutos % 60 === 0) return g.minutos === 60 ? 'A cada hora' : `A cada ${g.minutos / 60} horas`;
    return `A cada ${g.minutos} minutos`;
  }
  const doisDigitos = (n) => String(n).padStart(2, '0');
  function abrirGatilho() {
    const g = est.fluxo.gatilho || { tipo: 'manual' };
    const f = $('form-gatilho');
    f.elements.namedItem('tipo').value = g.tipo;
    const quando = g.tipo === 'uma_vez' ? new Date(g.quando) : new Date(Date.now() + 30 * 60000);
    $('g-quando').value = `${quando.getFullYear()}-${doisDigitos(quando.getMonth() + 1)}-${doisDigitos(quando.getDate())}T${doisDigitos(quando.getHours())}:${doisDigitos(quando.getMinutes())}`;
    $('g-hora').value = g.tipo === 'diario' ? g.hora : '07:00';
    const dias = $('g-dias');
    dias.textContent = '';
    DIAS.forEach((d, i) => {
      const cb = h('input', { type: 'checkbox', value: String(i) });
      cb.checked = g.tipo !== 'diario' || !g.dias || g.dias.includes(i);
      dias.append(h('label', {}, cb, d));
    });
    const horas = g.tipo === 'intervalo' && g.minutos % 60 === 0;
    $('g-quanto').value = String(g.tipo === 'intervalo' ? (horas ? g.minutos / 60 : g.minutos) : 15);
    $('g-unidade').value = horas ? '60' : '1';
    $('erro-gatilho').hidden = true;
    mostrarSubGatilho();
    $('dlg-gatilho').returnValue = '';
    $('dlg-gatilho').showModal();
  }
  function mostrarSubGatilho() {
    const tipo = $('form-gatilho').elements.namedItem('tipo').value;
    for (const el of document.querySelectorAll('#form-gatilho .sub')) el.hidden = el.dataset.para !== tipo;
  }
  $('form-gatilho').addEventListener('change', (e) => { if (e.target.name === 'tipo') mostrarSubGatilho(); });
  $('form-gatilho').addEventListener('submit', (e) => {
    const valor = e.submitter ? e.submitter.value : 'ok';
    if (valor !== 'ok') return;
    e.preventDefault();
    const tipo = $('form-gatilho').elements.namedItem('tipo').value;
    const erro = (t) => { $('erro-gatilho').textContent = t; $('erro-gatilho').hidden = false; };
    let g;
    if (tipo === 'uma_vez') {
      const d = new Date($('g-quando').value);
      if (!$('g-quando').value || !Number.isFinite(d.getTime())) { erro('Escolha a data e a hora.'); return; }
      if (d.getTime() <= Date.now()) { erro('Essa hora já passou.'); return; }
      g = { tipo, quando: d.toISOString() };
    } else if (tipo === 'diario') {
      const dias = [...document.querySelectorAll('#g-dias input')].filter((c) => c.checked).map((c) => Number(c.value));
      if (!dias.length) { erro('Marque pelo menos um dia.'); return; }
      g = { tipo, hora: $('g-hora').value || '07:00', ...(dias.length < 7 ? { dias } : {}) };
    } else if (tipo === 'intervalo') {
      const minutos = Math.round(Number($('g-quanto').value) * Number($('g-unidade').value));
      if (!(minutos >= 5 && minutos <= 10080)) { erro('De 5 minutos a 7 dias.'); return; }
      g = { tipo, minutos };
    } else g = { tipo: 'manual' };
    if (JSON.stringify(g) !== JSON.stringify(est.fluxo.gatilho || { tipo: 'manual' })) lembrar();
    est.fluxo.gatilho = g;
    marcarSujo();
    desenhar();
    $('dlg-gatilho').close();
  });
  $('btn-gatilho').addEventListener('click', abrirGatilho);

  // ---------------------------------------------------------------------------
  // Salvar, rodar, ativar, apagar
  // ---------------------------------------------------------------------------
  const paraSalvar = () => ({ ...(est.fluxo.id ? { id: est.fluxo.id } : {}), nome: est.fluxo.nome, ...(est.fluxo.descricao ? { descricao: est.fluxo.descricao } : {}), gatilho: est.fluxo.gatilho, inicio: est.fluxo.inicio, nos: est.fluxo.nos });
  async function salvar() {
    if (!est.fluxo) return false;
    status('Salvando…');
    try {
      const r = await chamar('/api/automacoes/salvar', { fluxo: paraSalvar(), versao: est.versao });
      est.fluxo = doServidor(r.automacao);
      est.versao = r.automacao.versao;
      est.ativo = r.automacao.ativo;
      est.sujo = false;
      est.anterior = null;
      $('faixa-proposta').hidden = true;
      await carregarLista();
      desenhar();
      status('Salvo ✓');
      return true;
    } catch (e) {
      status(e.conflito ? 'Mudou em outro lugar: abra de novo pela lista.' : e.message, true);
      const m = /\(([a-z0-9_-]{1,20})[,)]/.exec(e.message || '');
      if (m && est.fluxo.nos.some((n) => n.id === m[1])) escolher(m[1]);
      return false;
    }
  }
  async function garantirSalvo() { return (!est.sujo && est.fluxo && est.fluxo.id) || salvar(); }
  $('btn-salvar').addEventListener('click', salvar);
  const lembrarNome = umaVezPorFoco($('nome'));
  $('nome').addEventListener('input', () => { if (est.fluxo) { lembrarNome(); est.fluxo.nome = $('nome').value; marcarSujo(); } });

  const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  function mostrarExecucao(r, { ultima = false, titulo = null } = {}) {
    est.resultado = new Map(r.passos.map((p) => [p.no, p]));
    $('execucao').hidden = false;
    if (celular()) $('painel').hidden = true;
    $('execucao-titulo').textContent = titulo || (ultima ? `Última execução (${quando(r.em)})` : r.ok ? 'Rodou ✓' : r.parado ? 'Parada' : 'Parou com erro');
    const ol = $('passos');
    ol.textContent = '';
    for (const p of r.passos) {
      ol.append(h('li', {}, h('span', { class: p.ok ? 'ok' : 'falhou', texto: p.ok ? '✓ ' : '✗ ' }), `${p.no}${p.caminho ? ` (${p.caminho === 'sim' ? 'sim' : 'não'})` : ''}: ${p.ok ? p.resumo || 'ok' : p.erro}`));
    }
    if (!r.ok && r.erro && !r.passos.some((p) => !p.ok)) ol.append(h('li', { class: 'falhou', texto: r.erro }));
    desenhar();
  }
  async function rodar() {
    if (est.rodando || !est.fluxo) return;
    if (!(await garantirSalvo())) return;
    est.rodando = true;
    $('btn-rodar').disabled = true;
    $('execucao').hidden = false;
    $('execucao-titulo').textContent = 'Rodando…';
    $('passos').textContent = '';
    $('btn-parar').hidden = false;
    est.resultado = null;
    desenhar();
    try {
      const r = await chamar('/api/automacoes/rodar', { id: est.fluxo.id });
      mostrarExecucao(r);
    } catch (e) {
      $('execucao-titulo').textContent = 'Não rodou';
      $('passos').append(h('li', { class: 'falhou', texto: e.message }));
    } finally {
      est.rodando = false;
      $('btn-rodar').disabled = false;
      $('btn-parar').hidden = true;
    }
  }
  $('btn-rodar').addEventListener('click', rodar);
  $('btn-parar').addEventListener('click', () => chamar('/api/automacoes/parar').catch(() => {}));
  $('btn-fechar-execucao').addEventListener('click', () => { $('execucao').hidden = true; est.resultado = null; desenhar(); });
  $('btn-ativar').addEventListener('click', async () => {
    if (!(await garantirSalvo())) return;
    try {
      const r = await chamar(`/api/automacoes/${est.ativo ? 'pausar' : 'ativar'}`, { id: est.fluxo.id });
      est.ativo = r.automacao.ativo;
      await carregarLista();
      desenhar();
      // quando o servidor não sabe se o serviço de rotinas está ligado, lembra; quando sabe que não está, a faixa avisa
      status(est.ativo ? `Ativa: ${textoDoGatilho(est.fluxo.gatilho).toLowerCase()}${est.servico === null ? ' (ligue o serviço de rotinas: gemini-code routines ligar)' : ''}` : 'Pausada');
    } catch (e) { status(e.message, true); }
  });
  $('btn-apagar').addEventListener('click', async () => {
    if (!est.fluxo || !est.fluxo.id) return;
    if (!(await confirmar(`Apagar a automação "${est.fluxo.nome}"${est.ativo ? ' (ela está ativa)' : ''}?`))) return;
    try {
      await chamar('/api/automacoes/remover', { id: est.fluxo.id });
      est.sujo = false;
      await carregarLista();
      if (est.lista.length) await abrir(est.lista[0].id); else mostrarVazio();
    } catch (e) { status(e.message, true); }
  });
  $('sel-fluxo').addEventListener('change', async () => {
    const id = $('sel-fluxo').value;
    if (!id || (est.fluxo && est.fluxo.id === id)) return;
    if (!(await podeTrocar())) { $('sel-fluxo').value = est.fluxo && est.fluxo.id ? est.fluxo.id : ''; return; }
    abrir(id);
  });
  // v0.64.0: ligar o serviço de rotinas daqui (o servidor roda o comando fixo em segundo plano)
  $('btn-ligar-servico').addEventListener('click', async () => {
    const b = $('btn-ligar-servico');
    b.disabled = true;
    b.textContent = 'Ligando…';
    try {
      await chamar('/api/automacoes/servico', { acao: 'ligar' });
      // o serviço leva um instante para pegar a trava
      for (let i = 0; i < 8 && est.servico !== true; i++) { await new Promise((r) => setTimeout(r, 750)); await carregarLista(); }
      status(est.servico === true ? 'Serviço de rotinas ligado ✓' : 'Pedi para ligar; se a faixa continuar, rode num terminal: gemini-code routines service', est.servico !== true);
    } catch (e) { status(e.message, true); } finally {
      b.disabled = false;
      b.textContent = 'Ligar agora';
    }
  });
  $('btn-nova').addEventListener('click', async () => { if ((await G.abrirDialogo($('dlg-nova'))).valor === 'branco') emBranco(); });

  // ---------------------------------------------------------------------------
  // v0.64.0: "Mais" — o histórico, duplicar, exportar e importar
  // ---------------------------------------------------------------------------
  const ORIGEM = { site: 'pela página', terminal: 'pelo terminal', agendador: 'no horário', manual: 'à mão' };
  $('btn-opcoes').addEventListener('click', async () => {
    if (!est.fluxo) return;
    const { valor: v } = await G.abrirDialogo($('dlg-mais'), { antes: () => { $('mais-historico').disabled = !est.fluxo.id; } });
    if (v === 'historico') mostrarHistorico();
    else if (v === 'duplicar') duplicar();
    else if (v === 'exportar') exportar();
    else if (v === 'importar') { $('arquivo-importar').value = ''; $('arquivo-importar').click(); }
    else if (v === 'junto') void junto.mudar(!est.ligar.junto);
  });
  async function mostrarHistorico() {
    if (!est.fluxo || !est.fluxo.id) return;
    let lista;
    try { lista = (await chamar('/api/automacoes/execucoes', { id: est.fluxo.id })).execucoes || []; } catch (e) { status(e.message, true); return; }
    const ul = $('lista-historico');
    ul.textContent = '';
    $('historico-vazio').hidden = lista.length > 0;
    for (const e of lista) {
      const passos = Array.isArray(e.passos) ? e.passos : [];
      ul.append(h('li', {}, h('button', { type: 'button', onclick: () => { $('dlg-historico').close(); mostrarExecucao({ ...e, passos }, { titulo: `Execução de ${quando(e.em)}` }); } },
        h('span', { class: 'quando', texto: `${quando(e.em)} — ${ORIGEM[e.origem] || e.origem || ''}` }),
        h('span', { class: e.ok ? 'ok' : 'falhou', texto: e.ok ? `✓ ${passos.length} passo(s)` : `✗ ${e.erro || 'parou'}` }),
        h('span', { class: 'detalhe', texto: passos.map((p) => `${p.ok ? '✓' : '✗'} ${p.no}`).join('  ') }))));
    }
    $('dlg-historico').showModal();
  }
  async function duplicar() {
    if (!(await podeTrocar())) return;
    const copia = clonar(paraSalvar());
    delete copia.id;
    copia.nome = `${String(copia.nome || 'Automação').slice(0, 72)} (cópia)`;
    carregarFluxo(copia, { sujo: true });
    status('Cópia criada: toque em Salvar para guardar');
  }
  const nomeDeArquivo = (t) => String(t || 'automacao').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'automacao';
  function exportar() {
    const f = paraSalvar();
    const nos = f.nos.map((n) => { const c = clonar(n); delete c.x; delete c.y; return c; });
    const texto = `${JSON.stringify({ nome: f.nome, ...(f.descricao ? { descricao: f.descricao } : {}), gatilho: f.gatilho, inicio: f.inicio, nos }, null, 2)}\n`;
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = h('a', { href: url, download: `${nomeDeArquivo(f.nome)}.automacao.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    status('Exportada (o arquivo foi para os downloads)');
  }
  $('arquivo-importar').addEventListener('change', async () => {
    const arq = $('arquivo-importar').files && $('arquivo-importar').files[0];
    if (!arq) return;
    if (arq.size > 512 * 1024) { status('O arquivo passa de 512 KB.', true); return; }
    let f;
    try { f = JSON.parse(await arq.text()); } catch { status('Esse arquivo não é um JSON de automação.', true); return; }
    if (!f || typeof f !== 'object' || Array.isArray(f) || !Array.isArray(f.nos) || !f.nos.length) { status('Esse arquivo não tem uma automação (falta "nos").', true); return; }
    if (!(await podeTrocar())) return;
    delete f.id; // importar cria uma nova; o servidor confere tudo ao salvar
    carregarFluxo({ nome: String(f.nome || 'Automação importada').slice(0, 80), ...(f.descricao ? { descricao: String(f.descricao) } : {}), gatilho: f.gatilho || { tipo: 'manual' }, inicio: f.inicio, nos: clonar(f.nos) }, { sujo: true });
    status('Importada como rascunho: revise e toque em Salvar');
  });
  window.addEventListener('beforeunload', (e) => { if (est.sujo) { e.preventDefault(); e.returnValue = ''; } });

  // ---------------------------------------------------------------------------
  // A IA: ela só propõe (o rascunho aparece aqui; quem salva é a pessoa)
  // ---------------------------------------------------------------------------
  const iaLista = $('ia-lista');
  function msg(classe, texto) {
    const li = h('li', { class: `ia-msg ${classe}` });
    if (classe === 'ia' && G) li.append(G.montarMarkdown(G.analisarMarkdown(texto))); else li.textContent = texto;
    iaLista.append(li);
    iaLista.scrollTop = iaLista.scrollHeight;
    return li;
  }
  function abrirIA(abrir = true) {
    $('ia').hidden = !abrir;
    $('btn-ia').setAttribute('aria-expanded', String(abrir));
    if (abrir) $('ia-texto').focus();
  }
  function receberProposta(f) {
    if (!f || typeof f !== 'object' || !Array.isArray(f.nos) || !f.nos.length) return;
    est.anterior = est.fluxo ? { fluxo: clonar(est.fluxo), versao: est.versao, ativo: est.ativo, sujo: est.sujo } : null;
    // a mesma automação (o id dela, ou o mesmo nome): a proposta muda a aberta; outra: um rascunho novo. Um id de outra
    // automação nunca passa: a proposta vira rascunho novo (e salvar é sempre da pessoa)
    const mesma = Boolean(est.fluxo && est.fluxo.id && (f.id === est.fluxo.id || f.nome === est.fluxo.nome));
    const proposta = { ...(mesma ? { id: est.fluxo.id } : {}), nome: String(f.nome || 'Automação'), ...(f.descricao ? { descricao: String(f.descricao) } : {}), gatilho: f.gatilho || { tipo: 'manual' }, inicio: f.inicio, nos: clonar(f.nos) };
    carregarFluxo(proposta, { versao: mesma ? est.versao : null, ativo: mesma ? est.ativo : false, sujo: true });
    $('faixa-proposta').hidden = false;
  }
  $('btn-desfazer-proposta').addEventListener('click', () => {
    const a = est.anterior;
    $('faixa-proposta').hidden = true;
    est.anterior = null;
    if (a) carregarFluxo(a.fluxo, { versao: a.versao, ativo: a.ativo, sujo: a.sujo }); else mostrarVazio();
  });
  async function pedirIA(pedido) {
    pedido = String(pedido || '').trim();
    if (!pedido || est.iaOcupada) return;
    if (!api) { msg('erro', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code automacao).'); caixaIA.devolver(pedido); return; }
    est.iaOcupada = true;
    $('ia-enviar').textContent = 'Parar';
    msg('voce', pedido);
    const st = msg('status', 'Pensando nos nós…');
    let resposta = '';
    let recebida = false; // o servidor aceitou a pergunta (antes disso, um erro devolve o texto para a caixa)
    const aoVivo = G.respostaAoVivo(() => msg('ia', ''), iaLista);
    const mostrar = (final) => aoVivo(resposta, final);
    try {
      const res = await api('/api/conversa', { texto: pedido, automacao: est.fluxo ? { fluxo: paraSalvar() } : {} });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro || `HTTP ${res.status}`); }
      recebida = true;
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { resposta += ev.texto || ''; mostrar(false); } else if (ev.tipo === 'ferramenta') st.textContent = ev.nome === 'automacao' ? 'Montando os nós…' : `Usando: ${ev.nome}`;
        else if (ev.tipo === 'automacao') receberProposta(ev.fluxo);
        else if (ev.tipo === 'resposta') { if (ev.texto) resposta = ev.texto; if (ev.interrompido) resposta = `${resposta}\n\n(parado)`; } else if (ev.tipo === 'erro') {
          msg('erro', ev.chave ? 'Falta a chave da API do Gemini (ou ela foi recusada): ponha pelo chat do site ou no terminal com "gemini-code config set-key SUA_CHAVE".' : (ev.texto || 'Erro.'));
        }
      }
      mostrar(true);
      st.remove();
    } catch (e) { st.remove(); msg('erro', `Não deu: ${e.message}`); if (!recebida) caixaIA.devolver(pedido); } finally {
      est.iaOcupada = false;
      $('ia-enviar').textContent = 'Enviar';
    }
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
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { if (!$('ia').hidden) abrirIA(false); else fecharPainel(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(); }
    // Ctrl+Z num campo de texto é o desfazer do próprio campo; fora dele, desfaz a última mudança da automação
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !document.querySelector('dialog[open]') && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); desfazer(); }
  });
  window.addEventListener('resize', () => { if (est.fluxo) desenharLigacoes(); });

  // v0.111.0: uma ideia guardada na Central (/central) chega na caixa da IA; quem manda é a pessoa
  try {
    const ideia = String(sessionStorage.getItem('gc-ideia') || '').slice(0, 600);
    sessionStorage.removeItem('gc-ideia');
    if (ideia) { abrirIA(); $('ia-texto').value = ideia; $('ia-texto').dispatchEvent(new Event('input')); }
  } catch { /* sem armazenamento: a pessoa escreve de novo */ }
  carregar().finally(() => G.pronta()); // v0.112.0: até aqui a tela espera (ver G.pronta em comum.js)
  window.__automacoes = Object.freeze({ est, abrir, salvar, rodar, usarModelo, emBranco, adicionarDepois, receberProposta, escolher, desenhar, verTudo, desfazer, apagarNo });
})();
