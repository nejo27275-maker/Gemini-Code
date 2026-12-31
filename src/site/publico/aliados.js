/* aliados.js (v0.110.0) — a página Aliados da versão web: criar (com a IA, à mão ou um pronto), mudar, a memória e os
 * arquivos de cada um, levar e trazer. As regras são do web-aliados.js (/api/aliados/*); aqui, só a tela, montada
 * elemento por elemento (textContent). No celular, os aliados são do terminal ("gemini-code aliados"). */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const D = window.DesenhosNucleo;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();
  $('btn-voltar').addEventListener('click', (ev) => { if (!token) return; ev.preventDefault(); location.href = G.enderecoCom('/chat', token); });
  if (!G || G.modo !== 'web') { $('status').textContent = ''; return; } // no celular, fica só a explicação

  const criar = (tag, classe, texto) => {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  const acaoDe = (texto, aoTocar, nome = '') => {
    const b = criar('button', 'acao-item', texto);
    b.type = 'button';
    if (nome) b.setAttribute('aria-label', `${texto}: ${nome}`);
    b.addEventListener('click', aoTocar);
    return b;
  };
  const frase = (t) => { const s = String(t || '').trim(); return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?…]$/.test(s) ? '' : '.'}` : ''; };
  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  async function pedir(rota, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo site');
    const r = await api(rota, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
    return d;
  }
  const chamar = (acao, corpo) => pedir(`/api/aliados/${acao}`, corpo);
  /** Faz, diz o que houve e devolve a resposta (null: deu erro, que fica na tela). */
  async function fazer(fn, certo, botao = null) {
    if (botao) botao.disabled = true;
    try { const r = await fn(); status(typeof certo === 'function' ? certo(r) : certo); return r; } catch (e) { status(frase(e.message), true); return null; } finally { if (botao) botao.disabled = false; }
  }
  async function confirmar(titulo, texto, botao, perigo = false) {
    $('dlg-sim-titulo').textContent = titulo;
    $('dlg-sim-texto').textContent = texto;
    $('dlg-sim-botao').textContent = botao;
    $('dlg-sim-botao').className = `botao ${perigo ? 'perigo' : 'primario'}`;
    const { valor } = await G.abrirDialogo($('dlg-sim'));
    return valor === 'sim';
  }

  let geral = null; // { aliados, prontos, presets, limites }
  let aberto = null; // o aliado aberto

  async function conversar(nome) {
    const r = await fazer(() => pedir('/api/aliado', { nome }), `Abrindo a conversa com ${nome}…`);
    if (r) location.href = G.enderecoCom('/chat', token);
  }
  function itemDoMeu(a) {
    const li = criar('li', 'nota');
    li.dataset.nome = a.nome;
    li.append(criar('p', 'nota-texto', a.nome));
    if (a.descricao) li.append(criar('p', 'nota-detalhe', a.descricao));
    const acoes = criar('div', 'acoes');
    const falar = criar('button', 'botao primario', 'Conversar');
    falar.type = 'button';
    falar.setAttribute('aria-label', `Conversar com ${a.nome}`);
    falar.addEventListener('click', () => conversar(a.nome));
    const ver = criar('button', 'botao', 'Ver e mudar');
    ver.type = 'button';
    ver.setAttribute('aria-label', `Ver e mudar ${a.nome}`);
    ver.addEventListener('click', () => abrir(a.nome));
    acoes.append(falar, ver);
    li.append(acoes);
    return li;
  }
  // v0.113.0: cada pronto com o desenho e o nome como se lê (o nome do aliado continua o simples: é o que vai no comando)
  const COMO_SE_LE = Object.freeze({ professor: ['Professor', 'capelo'], treinador: ['Treinador', 'bola'], biblia: ['Bíblia', 'biblia'], xadrez: ['Xadrez', 'xadrez'], designer: ['Designer', 'pincel'], secretaria: ['Secretaria', 'telefone'], redes: ['Redes sociais', 'redes'], desafios: ['Desafios', 'trofeu'], saude: ['Saúde', 'medicina'], guardiao: ['Guardião', 'escudo'], analista: ['Analista', 'lupachave'], gamer: ['Gamer', 'jogo'] });
  function itemDoPronto(p) {
    const [nome, desenho] = Object.prototype.hasOwnProperty.call(COMO_SE_LE, p.nome) ? COMO_SE_LE[p.nome] : [p.nome, 'aliados'];
    const li = criar('li', 'nota pronto');
    const textos = criar('div', 'pronto-textos');
    textos.append(criar('p', 'nota-texto', nome), criar('p', 'nota-detalhe', p.descricao));
    const b = criar('button', 'botao', 'Criar');
    b.type = 'button';
    b.setAttribute('aria-label', `Criar: ${nome}`);
    b.addEventListener('click', async () => {
      if (await fazer(() => chamar('pronto', { nome: p.nome }), `Pronto: ${p.nome} está nos seus aliados.`, b)) await carregar({ manter: true });
    });
    li.append(D.ladrilho(desenho, document), textos, b);
    return li;
  }
  const NOMES_PRESETS = Object.freeze({ conversa: 'Só conversa', leitura: 'Ler arquivos', pesquisa: 'Pesquisar na internet', midia: 'Imagens e mídia', completo: 'Tudo o que o chat pode', tv: 'TV', saude: 'Saúde', compras: 'Compras', redes: 'Redes sociais', computador: 'Computador', central: 'Central (tudo do aparelho)', desafios: 'Desafios', futebol: 'Futebol', telefone: 'Telefone', secretaria: 'Secretária', jogo: 'Video game', reversa: 'Análise de arquivos', protecao: 'Proteção', design: 'Design', xadrez: 'Xadrez', biblia: 'Bíblia', estudo: 'Estudo' });
  function opcoesDeFerramentas(sel, valor) {
    const tem = geral.presets.some((p) => p.id === valor);
    sel.replaceChildren(...geral.presets.map((p) => { const o = criar('option', '', NOMES_PRESETS[p.id] || p.id); o.value = p.id; o.title = p.texto; return o; }));
    if (!tem && valor) { const o = criar('option', '', `Escolha própria: ${valor}`); o.value = valor; sel.append(o); }
    sel.value = valor;
  }
  const Doc = window.DocumentoNucleo;
  const ehDeTexto = (nome) => ['', 'texto', 'html'].includes(Doc.tipoDoNome(nome));
  /** O texto de um documento fica guardado como "contrato.pdf.md": na tela, o nome que a pessoa conhece. */
  const nomeDeFora = (nome) => { const n = nome.replace(/\.md$/, ''); return n !== nome && !ehDeTexto(n) ? n : nome; };
  const kb = (n) => (n < 1024 ? `${n} B` : `${Math.ceil(n / 1024)} KB`);
  function desenharAberto() {
    const a = aberto;
    $('aliado').hidden = !a;
    if (!a) return;
    $('a-nome').textContent = a.nome;
    $('e-descricao').value = a.descricao;
    $('e-instrucoes').value = a.instrucoes;
    $('e-iniciadores').value = a.iniciadores.join('\n');
    opcoesDeFerramentas($('e-ferramentas'), a.ferramentas);
    $('e-memoria').value = a.memoria;
    desenharListas();
  }
  function desenharListas() {
    const a = aberto;
    $('a-memoria').replaceChildren(...(a.lembra.length ? a.lembra.map((i) => {
      const li = criar('li', 'nota');
      li.append(criar('p', 'nota-texto', i.texto));
      const x = criar('div', 'nota-acoes');
      x.append(acaoDe('Esquecer', () => mudarAberto('esquecer', { id: i.id }, 'Esqueci.'), i.texto));
      li.append(x);
      return li;
    }) : [criar('li', 'vazio', 'Nada ainda.')]));
    $('a-arquivos').replaceChildren(...(a.arquivos.length ? a.arquivos.map((k) => {
      const li = criar('li', 'nota');
      li.append(criar('p', 'nota-texto', `${nomeDeFora(k.arquivo)} (${kb(k.bytes)})`));
      const x = criar('div', 'nota-acoes');
      x.append(acaoDe('Tirar', () => mudarAberto('tirar', { arquivo: k.arquivo }, 'Tirei o arquivo.'), nomeDeFora(k.arquivo)));
      li.append(x);
      return li;
    }) : [criar('li', 'vazio', 'Nenhum arquivo.')]));
  }
  /** Muda só as listas (a memória, os arquivos): o que a pessoa está escrevendo nos campos continua lá. */
  async function mudarAberto(acao, corpo, certo, botao = null) {
    const nome = aberto.nome;
    const r = await fazer(() => chamar(acao, { nome, ...corpo }), certo, botao);
    if (r && r.aliado && aberto && aberto.nome === nome) { aberto = r.aliado; desenharListas(); }
    return r;
  }
  async function abrir(nome) {
    const r = await fazer(() => chamar('ver', { nome }), '');
    if (!r) return;
    aberto = r.aliado;
    desenharAberto();
    $('a-nome').focus({ preventScroll: true });
    $('aliado').scrollIntoView({ block: 'start' });
  }
  $('btn-fechar').addEventListener('click', () => { aberto = null; desenharAberto(); $('t-meus').scrollIntoView({ block: 'start' }); });
  $('form-editar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nome = aberto.nome;
    const r = await fazer(() => chamar('editar', { nome, descricao: $('e-descricao').value, instrucoes: $('e-instrucoes').value, iniciadores: $('e-iniciadores').value, ferramentas: $('e-ferramentas').value, memoria: $('e-memoria').value }), 'Guardei as mudanças.', ev.submitter);
    if (r) { aberto = r.aliado; await carregar({ manter: true }); }
  });
  $('form-lembrar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const texto = $('lembrar').value.trim();
    if (texto && await mudarAberto('lembrar', { texto }, 'Vou lembrar disso.', ev.submitter)) $('lembrar').value = '';
  });
  $('arquivo').accept = Doc.ACEITA;
  $('btn-arquivo').addEventListener('click', () => $('arquivo').click());
  $('arquivo').addEventListener('change', async () => {
    const arquivos = [...$('arquivo').files];
    $('arquivo').value = '';
    let n = 0;
    for (const f of arquivos) {
      let nome = f.name;
      let texto;
      if (!ehDeTexto(nome)) { // v0.116.0: de um PDF, Word, planilha..., entra o texto dele
        status(`Lendo ${f.name}…`);
        try {
          const r = await window.GeminiWebDocumentos.abrir(f);
          if (r.semTexto) { status(`${f.name}: as páginas são imagens, sem texto para guardar.`, true); return; }
          texto = r.texto;
          nome += '.md';
        } catch (e) { status(`${f.name}: ${e.message}.`, true); return; }
      } else if (f.size > 1024 * 1024) { status(`${f.name} passa de 1 MB.`, true); return; } else texto = await f.text();
      const r = await mudarAberto('arquivo', { arquivo: nome, texto }, `Juntei ${f.name}.`);
      if (!r) { $('status').textContent = `${f.name}: ${$('status').textContent}`; return; }
      n++;
    }
    if (n > 1) status(`Juntei ${n} arquivos.`);
  });
  const baixar = (nome, texto) => G.baixarArquivo(new Blob([texto], { type: 'application/json' }), nome);
  $('btn-exportar').addEventListener('click', async () => {
    const nome = aberto.nome;
    const r = await fazer(() => chamar('exportar', { nome, comMemoria: $('com-memoria').checked }), 'Baixei o arquivo do aliado.');
    if (r) baixar(`${nome}.aliado.json`, `${JSON.stringify(r.pacote, null, 2)}\n`);
  });
  $('btn-apagar').addEventListener('click', async () => {
    const nome = aberto.nome;
    if (!(await confirmar(`Apagar ${nome}?`, 'A memória e os arquivos dele somem junto, e isso não tem volta. As conversas ficam na lista do chat.', 'Apagar', true))) return;
    if (await fazer(() => chamar('apagar', { nome }), `Apaguei ${nome}.`)) { aberto = null; desenharAberto(); await carregar({ manter: true }); }
  });

  // ---- criar ------------------------------------------------------------------------------------------------------------
  let sugestao = null;
  /** "Meu Cozinheiro" -> "meu-cozinheiro" (o nome que o celular aceita). */
  const nomeSimples = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|-+$/g, '').slice(0, 40);
  async function criarPronto(nome, corpo, botao) {
    const r = await fazer(() => chamar('criar', { ...corpo, nome }), `Criei ${nome}. Toque em Conversar para começar.`, botao);
    if (!r) return;
    $('form-criar').reset();
    sugestao = null;
    $('sugestao').hidden = true;
    await carregar({ manter: true });
    const li = $('meus').querySelector(`[data-nome="${nome}"] button`);
    if (li) li.focus();
  }
  $('form-criar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nome = nomeSimples($('c-nome').value);
    const pedido = $('c-pedido').value.trim();
    if (!nome) { status('Dê um nome para o aliado, com letras.', true); return; }
    $('c-nome').value = nome;
    if (!pedido) { status('Escreva o que ele deve ser ou fazer.', true); $('c-pedido').focus(); return; }
    if (ev.submitter && ev.submitter.value === 'eu') { await criarPronto(nome, { instrucoes: pedido, ferramentas: 'completo' }, ev.submitter); return; }
    status('A IA está escrevendo o aliado…');
    const r = await fazer(() => chamar('sugerir', { nome, pedido }), 'Veja a sugestão aqui embaixo: nada foi criado ainda.', $('btn-ia'));
    if (!r) return;
    sugestao = r.sugestao;
    $('s-descricao').value = sugestao.descricao;
    $('s-instrucoes').value = sugestao.instrucoes;
    $('s-iniciadores').value = sugestao.iniciadores.join('\n');
    opcoesDeFerramentas($('s-ferramentas'), sugestao.ferramentas);
    $('sugestao').hidden = false;
    $('s-instrucoes').focus();
  });
  $('form-sugestao').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (sugestao) await criarPronto(sugestao.nome, { descricao: $('s-descricao').value, instrucoes: $('s-instrucoes').value, iniciadores: $('s-iniciadores').value, ferramentas: $('s-ferramentas').value }, ev.submitter);
  });
  $('btn-descartar').addEventListener('click', () => { sugestao = null; $('sugestao').hidden = true; status('Descartei a sugestão.'); });

  // ---- trazer -----------------------------------------------------------------------------------------------------------
  $('btn-importar').addEventListener('click', () => $('pacote').click());
  $('pacote').addEventListener('change', async () => {
    const f = $('pacote').files[0];
    $('pacote').value = '';
    if (!f) return;
    if (f.size > 12 * 1024 * 1024) { status('Esse arquivo é grande demais para ser um aliado.', true); return; }
    let pacote;
    try { pacote = JSON.parse(await f.text()); } catch { status('Esse arquivo não é de um aliado (esperava um .json).', true); return; }
    const r = await fazer(() => chamar('importar', { pacote }), '');
    if (!r) return;
    const v = r.revisar;
    const partes = [`Pode usar: ${NOMES_PRESETS[v.ferramentas] || v.ferramentas}.`, v.arquivos ? `Arquivos: ${v.arquivos}.` : '', v.memorias ? `Memórias: ${v.memorias}.` : ''].filter(Boolean).join(' ');
    if (!(await confirmar(`Trazer ${v.nome}?`, `As instruções abaixo vão mandar no jeito dele. Leia antes, se o arquivo veio de outra pessoa.\n${partes}\n\n${v.instrucoes}`, 'Trazer'))) { status('Não trouxe nada.'); return; }
    if (await fazer(() => chamar('importar', { pacote, confirmado: true }), `Trouxe ${v.nome}.`)) await carregar({ manter: true });
  });

  async function carregar({ manter = false } = {}) {
    try { geral = await chamar('lista'); } catch (e) { status(frase(e.message), true); return; }
    $('meus').replaceChildren(...geral.aliados.map(itemDoMeu));
    $('meus-vazio').hidden = geral.aliados.length > 0;
    $('prontos').replaceChildren(...geral.prontos.map(itemDoPronto));
    $('secao-prontos').hidden = !geral.prontos.length;
    $('tudo').hidden = false;
    if (!manter) status('');
  }
  carregar();
})();
