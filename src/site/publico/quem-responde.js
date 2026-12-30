/* quem-responde.js (v0.107.0) — a janela "Quem responde": a pessoa escolhe o modelo do Normal e o do Ultra entre TODOS os
 * modelos de resposta que ela tem (os da chave do Gemini, os de cada outra IA com chave e, no aparelho, os locais).
 *   - as listas são lidas da empresa de cada chave quando a janela abre (/api/modelos/lista, sem gastar crédito): nenhum
 *     nome de modelo mora aqui, então um modelo novo aparece sozinho;
 *   - v0.109.0: as IAs que ainda não têm chave também aparecem, com os modelos delas (/api/modelos/catalogo, um catálogo
 *     público): um toque diz qual chave falta e leva para guardar, já com aquela IA e aquele modelo escolhidos;
 *   - um toque já vale (/api/modelos/escolher), no site do celular, no terminal (é o mesmo config) e na versão web;
 *   - o que vem de fora (o nome do modelo, o motivo de um erro) entra só como texto (textContent).
 * As páginas chamam GeminiQuemResponde.criar({ api, ... }) e desenham o botão delas com o estado (aoMudar). */
(function () {
  'use strict';
  const G = window.GeminiSite;
  const MN = window.GeminiModelos;
  const raio = () => { const s = G.icone('M13 2 4 14h7l-1 8 9-12h-7z'); s.classList.add('raio'); return s; };
  const POUCOS = 8; // de quem serve os modelos de todas as empresas, como o OpenRouter (o "Ver todos" abre o resto)
  const DE_UMA_EMPRESA = 40; // v0.109.0: os de uma empresa aparecem todos (só uma lista muito comprida tem o "Ver todos")
  const MUITOS = 60; // com uma IA só, e na busca
  const JUNTAS = 4; // listas lidas ao mesmo tempo
  const MODOS = Object.freeze({ normal: 'Normal', ultra: 'Ultra' });
  const DO_APARELHO = 'aparelho'; // a seção que junta o llama.cpp, o code-ia e o Ollama

  function criar(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }
  function botao(classe, texto, aoTocar) {
    const b = criar('button', classe, texto);
    b.type = 'button';
    b.addEventListener('click', aoTocar);
    return b;
  }
  const linha = (t, max = 300) => MN.limpar(t, max);
  const numero = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  /** O tamanho do que o modelo lê de uma vez: 1048576 é "1 mi", 200000 é "200 mil" (as empresas contam em 1000 ou 1024). */
  function tamanho(n) {
    if (!Number.isFinite(n) || n < 1000) return '';
    const base = n % 1024 === 0 ? 1024 : 1000;
    return n >= base * base ? `${numero(n / (base * base))} mi` : `${numero(Math.round(n / base))} mil`;
  }
  /** Os itens que a página recebeu, no formato que ela desenha (um torto fica de fora). */
  function lerItens(lista) {
    return (Array.isArray(lista) ? lista : []).filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && typeof m.nome === 'string' && MN.lerEscolha(m.valor, () => true))
      .map((m) => ({
        valor: m.valor, id: linha(m.id, 140), nome: linha(m.nome, 120) || linha(m.id, 140),
        marcas: (Array.isArray(m.marcas) ? m.marcas : []).filter((x) => typeof x === 'string').slice(0, 4).map((x) => linha(x, 30)),
        contexto: tamanho(Number(m.contexto)), semFerramentas: m.semFerramentas === true, deSempre: m.deSempre === true,
      }));
  }
  const ehEscolha = (e) => Boolean(e) && typeof e === 'object' && typeof e.valor === 'string' && typeof e.rotulo === 'string';

  /**
   * A janela de uma página. `api(rota, corpo)`: o pedido ao servidor dela. `ultraLigado`/`ligarUltra`: o botão ⚡ da página
   * (sem ele, a aba Ultra só escolhe). `ocupado`: uma resposta está saindo (não troca). `aoMudar(estado)`: quem responde
   * mudou ou foi lido agora. `abrirChaves(desejo)`: leva à página Chaves (sem ela, a janela não oferece); `desejo` é o
   * modelo sem chave que a pessoa tocou ({ modo, ia, id, nome }), ou undefined.
   */
  function janela({ api, ultraLigado = () => false, ligarUltra = null, ocupado = () => false, aoMudar = () => {}, anunciar = () => {}, abrirChaves = null }) {
    let estado = null;
    let modo = 'normal';
    let trocando = false;
    let vez = 0; // uma leitura antiga nunca passa por cima de uma troca mais nova
    const listas = new Map(); // a IA -> { itens } | { erro } | { desligado } (o Ollama), com { lendo } enquanto chega
    const inteiras = new Set(); // as seções com "Ver todos"
    let secoes = [];
    let catalogo = { grupos: [], outras: [] }; // v0.109.0: as IAs sem chave e os modelos delas; { lendo } e { erro }
    let querendo = null; // o modelo sem chave tocado por último: { valor, ia } (mostra a chave que falta embaixo dele)
    let p = null; // as partes da janela (montada na primeira vez que abre)

    const escolha = (m = modo) => (estado && ehEscolha(estado[m]) ? estado[m] : null);
    const modoAtivo = () => (ultraLigado() ? 'ultra' : 'normal');
    const travada = () => Boolean(estado && (estado.solo || estado.aliado));

    function receber(novo) {
      if (!novo || !ehEscolha(novo.normal) || !ehEscolha(novo.ultra)) return;
      estado = novo;
      aoMudar(estado);
      if (p && p.dlg.open) desenhar();
    }
    async function atualizar() {
      if (trocando) return;
      const minha = ++vez;
      try {
        const r = await api('/api/modelos/estado', {});
        if (!r.ok) return;
        const d = await r.json();
        if (minha === vez) receber(d);
      } catch { /* sem conexão: fica o que já estava */ }
    }

    // ---- as listas ------------------------------------------------------------------------------------------------------
    async function lerLista(id, { forcar = false } = {}) {
      const antes = listas.get(id);
      if (antes && antes.lendo) return;
      if (antes && antes.itens && !forcar) return;
      listas.set(id, { ...(antes && antes.itens ? { itens: antes.itens } : {}), lendo: true });
      desenharSecaoDe(id);
      let lida;
      try {
        const r = await api('/api/modelos/lista', { ia: id, ...(forcar ? { forcar: true } : {}) });
        const d = await r.json().catch(() => ({}));
        lida = !r.ok ? { erro: linha(d.erro) || 'não deu para ler a lista agora' } : d.desligado === true ? { desligado: true } : { itens: lerItens(d.modelos) };
        // a lista da chave do Gemini também diz quem é o automático de agora
        if (r.ok && d.estado && !trocando) receber(d.estado);
      } catch { lida = { erro: 'sem conexão' }; }
      listas.set(id, lida);
      desenharSecaoDe(id);
      contar();
    }
    /** O motivo de a lista não ter vindo, sem repetir "não deu para ler a lista" quando ele já diz isso. */
    function avisoDaLista(erro) {
      const motivo = erro.replace(/[.\s]+$/, '');
      return /^não deu para ler a lista/i.test(motivo) ? motivo.charAt(0).toUpperCase() + motivo.slice(1) : `Não deu para ler a lista: ${motivo}`;
    }
    /** Lê o que falta, quem responde agora primeiro e as outras algumas por vez. */
    async function lerTudo({ forcar = false } = {}) {
      if (!estado || travada()) return;
      const faltam = estado.grupos.map((g) => g.id).filter((id) => forcar || !(listas.get(id) || {}).itens);
      let proxima = 0;
      const seguir = async () => { while (proxima < faltam.length) await lerLista(faltam[proxima++], { forcar }); };
      await Promise.all(Array.from({ length: Math.min(JUNTAS, faltam.length) }, seguir));
    }

    /** v0.109.0: o que as IAs sem chave têm (o catálogo público). Uma falha aqui não atrapalha as listas de quem tem chave. */
    async function lerCatalogo({ forcar = false } = {}) {
      if (!estado || travada() || catalogo.lendo || (catalogo.lido && !forcar)) return;
      catalogo = { ...catalogo, lendo: true, erro: '' };
      if (p && p.dlg.open) desenharSecoes();
      try {
        const r = await api('/api/modelos/catalogo', forcar ? { forcar: true } : {});
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(linha(d.erro) || 'não deu para ler agora');
        const grupos = (Array.isArray(d.grupos) ? d.grupos : []).filter((g) => g && typeof g.id === 'string' && typeof g.nome === 'string')
          .map((g) => ({ id: linha(g.id, 40), nome: linha(g.nome, 60), empresa: linha(g.empresa, 120), ondePegar: linha(g.ondePegar, 200), varias: g.varias === true, via: typeof g.via === 'string', itens: lerItens(g.modelos) }))
          .filter((g) => g.itens.length);
        catalogo = { lido: true, grupos, outras: (Array.isArray(d.outras) ? d.outras : []).filter((n) => typeof n === 'string').slice(0, 60).map((n) => linha(n, 40)) };
      } catch (e) { catalogo = { ...catalogo, lendo: false, erro: linha(e && e.message) || 'sem conexão' }; }
      if (p && p.dlg.open) { desenharSecoes(); contar(); }
    }

    // ---- a troca --------------------------------------------------------------------------------------------------------
    function dizer(texto, erro = false) {
      p.msg.textContent = texto;
      p.msg.classList.toggle('qr-erro', erro);
    }
    async function escolher(valor) {
      if (trocando) return;
      const de = modo;
      if (ocupado()) { dizer('Espere a resposta terminar para trocar de modelo.', true); return; }
      trocando = true;
      vez += 1;
      p.dlg.setAttribute('aria-busy', 'true');
      let d;
      let ok = false;
      try {
        const r = await api('/api/modelos/escolher', { modo: de, valor });
        d = await r.json().catch(() => ({}));
        ok = r.ok;
        if (!ok) dizer(linha(d.erro) || 'Não consegui trocar agora.', true);
      } catch { dizer('Sem conexão com o agente: nada mudou.', true); } finally {
        trocando = false;
        p.dlg.removeAttribute('aria-busy');
      }
      if (!ok) return;
      receber(d.estado);
      const agora = escolha(de);
      const quem = agora ? agora.rotulo : 'o modelo escolhido';
      if (de === modoAtivo()) {
        p.dlg.close();
        anunciar(`Agora responde${de === 'ultra' ? ' no Ultra' : ''}: ${quem}.`);
      } else if (de === 'ultra') dizer(`Pronto: no Ultra responde ${quem}.${ligarUltra ? ' Para usar, ligue o Ultra aqui em cima.' : ''}`);
      else dizer(`Pronto: no Normal responde ${quem}. O Ultra está ligado: quem responde agora é ${escolha('ultra').rotulo}.`);
    }

    // ---- o desenho ------------------------------------------------------------------------------------------------------
    function montar() {
      if (p) return;
      const dlg = criar('dialog', 'qr');
      dlg.id = 'dlg-quem';
      dlg.setAttribute('aria-labelledby', 'qr-titulo');
      const titulo = criar('h2', 'qr-titulo', 'Quem responde');
      titulo.id = 'qr-titulo';
      const fechar = botao('qr-fechar', '', () => dlg.close());
      fechar.setAttribute('aria-label', 'Fechar');
      const x = criar('span', '', '✕');
      x.setAttribute('aria-hidden', 'true');
      fechar.append(x);
      const topo = criar('div', 'qr-topo');
      topo.append(titulo, fechar);

      const abas = criar('div', 'qr-abas');
      abas.setAttribute('role', 'tablist');
      abas.setAttribute('aria-label', 'Escolher para qual modo');
      const daAba = {};
      for (const m of Object.keys(MODOS)) {
        const b = botao('qr-aba', undefined, () => mudarModo(m));
        b.id = `qr-aba-${m}`;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', 'qr-painel');
        const nome = criar('span', 'qr-aba-modo');
        if (m === 'ultra') nome.append(raio());
        nome.append(document.createTextNode(MODOS[m]));
        const quem = criar('span', 'qr-aba-quem');
        b.append(nome, quem);
        daAba[m] = { b, quem };
        abas.append(b);
      }
      abas.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        mudarModo(modo === 'normal' ? 'ultra' : 'normal');
        daAba[modo].b.focus();
      });

      const painel = criar('div', 'qr-painel');
      painel.id = 'qr-painel';
      painel.setAttribute('role', 'tabpanel');
      const explica = criar('p', 'qr-explica');
      const chaveUltra = botao('qr-ligar', '', () => {
        ligarUltra(!ultraLigado());
        dizer('');
        desenhar();
      });
      const campo = criar('input', 'qr-campo');
      campo.type = 'search';
      campo.placeholder = 'Procurar modelo';
      campo.setAttribute('aria-label', 'Procurar modelo');
      campo.maxLength = 80;
      campo.autocomplete = 'off';
      campo.spellcheck = false;
      campo.setAttribute('autocapitalize', 'none');
      campo.setAttribute('enterkeyhint', 'search');
      campo.addEventListener('input', () => { desenharSecoes(); contar(); rolo.scrollTop = 0; });
      campo.addEventListener('keydown', (e) => {
        const itens = itensNaTela();
        if (e.key === 'ArrowDown' && itens.length) { e.preventDefault(); itens[0].focus(); }
        if (e.key === 'Enter') {
          e.preventDefault();
          // um resultado só: o Enter escolhe; com mais, vai para o primeiro
          const achados = itens.filter((b) => b.dataset.valor !== '');
          if (campo.value.trim() && achados.length === 1) achados[0].click(); else if (achados.length) achados[0].focus();
        }
      });
      const msg = criar('p', 'qr-msg');
      msg.setAttribute('role', 'status');
      msg.setAttribute('aria-live', 'polite');
      const rolo = criar('div', 'qr-rolo');
      rolo.addEventListener('keydown', (e) => {
        const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        const itens = passo ? itensNaTela() : [];
        const i = itens.indexOf(document.activeElement);
        if (i < 0) return;
        e.preventDefault();
        if (i + passo < 0) campo.focus(); else if (itens[i + passo]) itens[i + passo].focus();
      });
      const conta = criar('p', 'qr-conta');
      // v0.109.0: um toque leva até os modelos daquela IA
      const atalhos = criar('div', 'qr-atalhos');
      atalhos.setAttribute('role', 'group');
      atalhos.setAttribute('aria-label', 'Ir para os modelos de uma IA');
      painel.append(explica, chaveUltra, campo, atalhos, conta, msg, rolo);

      const mais = criar('p', 'qr-mais');
      const lerDeNovo = botao('qr-acao', 'Ler as listas de novo', async () => {
        lerDeNovo.disabled = true;
        dizer('Lendo as listas de novo…');
        await Promise.all([lerTudo({ forcar: true }), lerCatalogo({ forcar: true })]);
        lerDeNovo.disabled = false;
        dizer('Listas lidas agora.');
      });
      const pe = criar('div', 'qr-pe');
      pe.append(mais, lerDeNovo);
      dlg.append(topo, abas, painel);
      // um toque fora da janela fecha (o alvo é o próprio dialog só no fundo escuro: por dentro, tudo tem elemento)
      dlg.addEventListener('click', (e) => {
        if (e.target !== dlg) return;
        const r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
      });
      document.body.append(dlg);
      p = { dlg, daAba, painel, explica, chaveUltra, campo, atalhos, conta, msg, rolo, mais, pe, lerDeNovo };
    }
    const itensNaTela = () => [...p.rolo.querySelectorAll('.qr-item')];

    function mudarModo(m) {
      if (modo === m) return;
      modo = m;
      querendo = null;
      dizer('');
      desenhar();
      p.rolo.scrollTop = 0;
    }

    /** O que falta para usar um modelo sem chave, embaixo dele: de quem é a chave, onde pegar e o botão que leva até lá. */
    function oQueFalta(m, g) {
      const caixa = criar('div', 'qr-falta');
      caixa.id = 'qr-falta';
      caixa.append(criar('p', '', `Para o ${m.nome} responder${modo === 'ultra' ? ' no Ultra' : ''}, falta a chave do ${g.nome}. Pegue em ${g.ondePegar}.`));
      const desejo = (ia) => ({ modo, ia, id: m.id, nome: m.nome });
      const acoes = criar('div', 'qr-falta-acoes');
      if (abrirChaves) acoes.append(botao('qr-acao qr-forte', `Colocar a chave do ${g.nome}`, () => { p.dlg.close(); abrirChaves(desejo(g.id)); }));
      caixa.append(acoes);
      return caixa;
    }
    function itemSemChave(m, g) {
      const aberto = Boolean(querendo) && querendo.valor === m.valor && querendo.ia === g.id;
      const b = botao('qr-item qr-sem-chave', undefined, () => {
        // só as seções que mudam (a do aviso que fecha e a do que abre), e o modelo tocado fica onde estava: com a lista
        // inteira refeita, as seções de cima voltavam à altura estimada e o aviso saía da tela
        const topo = b.getBoundingClientRect().top;
        const mudam = secoes.filter((s) => s.caixa.contains(b) || s.caixa.querySelector('.qr-falta'));
        querendo = aberto ? null : { valor: m.valor, ia: g.id };
        dizer('');
        mudam.forEach(desenharSecao);
        const de = [...p.rolo.querySelectorAll('.qr-sem-chave')].find((x) => x.dataset.valor === m.valor && x.dataset.ia === g.id);
        if (!de) return;
        de.focus({ preventScroll: true });
        p.rolo.scrollTop += de.getBoundingClientRect().top - topo;
        if (!aberto) de.parentElement.scrollIntoView({ block: 'nearest' });
      });
      b.dataset.valor = m.valor;
      b.dataset.ia = g.id;
      b.setAttribute('aria-expanded', String(aberto));
      const nome = criar('span', 'qr-nome', m.nome);
      for (const marca of [...m.marcas, 'precisa da chave']) nome.append(document.createTextNode(' '), criar('span', `qr-marca${marca === 'precisa da chave' ? ' qr-marca-chave' : ''}`, marca));
      b.append(nome);
      const detalhe = [m.id === m.nome ? '' : m.id, m.contexto ? `lê ${m.contexto} de tokens` : ''].filter(Boolean).join(' · ');
      if (detalhe) b.append(criar('span', 'qr-detalhe', detalhe));
      const li = criar('li', 'qr-li');
      li.append(b);
      if (aberto) { b.setAttribute('aria-controls', 'qr-falta'); li.classList.add('qr-li-aberta'); li.append(oQueFalta(m, g)); }
      return li;
    }

    function itemDoModelo(m) {
      const e = escolha();
      const escolhido = Boolean(e) && e.valor === m.valor;
      const b = botao('qr-item', undefined, () => escolher(m.valor));
      b.dataset.valor = m.valor;
      b.setAttribute('aria-pressed', String(escolhido));
      const nome = criar('span', 'qr-nome', m.nome);
      for (const marca of [...m.marcas, ...(m.semFerramentas ? ['só conversa'] : [])]) nome.append(document.createTextNode(' '), criar('span', 'qr-marca', marca));
      b.append(nome);
      const detalhe = [m.detalhe || (m.id === m.nome ? '' : m.id), m.contexto ? `lê ${m.contexto} de tokens` : ''].filter(Boolean).join(' · ');
      if (detalhe) b.append(criar('span', 'qr-detalhe', detalhe));
      const li = criar('li', 'qr-li');
      li.append(b);
      return li;
    }

    /** As seções na ordem da tela: uma por IA, com os modelos do próprio aparelho juntos numa só. */
    function montarSecoes() {
      const novas = [];
      for (const g of estado.grupos) {
        if (!g || typeof g.id !== 'string') continue;
        if (g.local) {
          const s = novas.find((n) => n.chave === DO_APARELHO);
          if (s) s.ids.push(g.id); else novas.push({ chave: DO_APARELHO, titulo: 'Neste aparelho (sem internet)', ids: [g.id] });
        } else novas.push({ chave: g.id, titulo: linha(g.nome, 60), ids: [g.id], varias: g.varias === true });
      }
      // v0.109.0: depois delas, as IAs sem chave (o que já está na lista de quem tem chave não se repete)
      for (const g of catalogo.grupos) {
        if (novas.some((n) => n.chave === g.id)) continue;
        novas.push({ chave: `catalogo:${g.id}`, titulo: g.varias ? `${g.nome} (outras empresas)` : g.nome, ids: [g.id], varias: g.varias, fora: g });
      }
      const mesmas = novas.length === secoes.length && novas.every((n, i) => n.chave === secoes[i].chave && n.ids.join() === secoes[i].ids.join() && n.fora === secoes[i].fora);
      if (mesmas) return;
      secoes = novas.map((n) => ({ ...n, caixa: criar('section', 'qr-secao') }));
    }
    const desenharSecaoDe = (id) => { const s = secoes.find((x) => !x.fora && x.ids.includes(id)); if (s && p && p.dlg.open) desenharSecao(s); };

    function desenharSecao(s) {
      const focado = s.caixa.contains(document.activeElement) ? document.activeElement.dataset.valor : undefined;
      const fechada = Boolean(s.fora) && !s.fora.via; // os modelos de uma IA sem chave
      const lidas = s.fora ? [{ id: s.fora.id, itens: s.fora.itens }] : s.ids.map((id) => ({ id, ...(listas.get(id) || {}) }));
      const todos = lidas.flatMap((l) => l.itens || []);
      const busca = p.campo.value.trim();
      const achados = MN.procurar(todos, busca, [s.titulo, ...s.ids, ...(s.fora ? [s.fora.nome, s.fora.empresa] : [])]);
      // a lista que ainda não foi pedida (a janela acabou de abrir) também está "lendo": "nenhum modelo" seria mentira
      const lendo = lidas.some((l) => !l.itens && (l.lendo || (!l.erro && !l.desligado && !travada())));
      const erros = lidas.filter((l) => l.erro);
      // "o de sempre" de uma IA costuma estar na lista dela também: cada modelo conta uma vez
      const distintos = (lista) => new Set(lista.map((m) => m.id)).size;
      s.achados = distintos(achados);
      s.total = distintos(todos);
      s.lendo = lendo;
      s.caixa.hidden = Boolean(busca) && !achados.length && !lendo;
      const titulo = criar('h3', 'qr-ia', s.titulo);
      const quantos = busca ? s.achados : s.total;
      if (quantos) titulo.append(document.createTextNode(' '), criar('span', 'qr-quantos', `${numero(quantos)} ${quantos === 1 ? 'modelo' : 'modelos'}${fechada ? ' · sem chave ainda' : s.fora ? ' · pela sua chave do OpenRouter' : ''}`));
      const partes = [titulo];
      // o escolhido aparece sempre, mesmo que esteja lá embaixo na lista
      const limite = busca || secoes.length === 1 ? MUITOS : s.varias ? POUCOS : DE_UMA_EMPRESA;
      let mostrados = inteiras.has(s.chave) ? achados : achados.slice(0, limite);
      const e = escolha();
      const meu = e && !e.automatico ? achados.find((m) => m.valor === e.valor) : null;
      if (meu && !mostrados.includes(meu)) mostrados = [meu, ...mostrados];
      if (mostrados.length) {
        const ul = criar('ul', 'qr-itens');
        ul.append(...mostrados.map((m) => (fechada ? itemSemChave(m, s.fora) : itemDoModelo(m))));
        partes.push(ul);
      }
      if (lendo) partes.push(criar('p', 'qr-nota', 'Lendo a lista…'));
      if (!busca && lidas.some((l) => l.desligado)) partes.push(criar('p', 'qr-nota', 'Os modelos do Ollama aparecem aqui quando ele estiver ligado (ollama serve).'));
      for (const l of erros) {
        const nota = criar('p', 'qr-nota qr-erro', `${avisoDaLista(l.erro)}. `);
        nota.append(botao('qr-acao', 'Tentar de novo', () => lerLista(l.id, { forcar: true })));
        partes.push(nota);
      }
      if (!lendo && !erros.length && !todos.length) partes.push(criar('p', 'qr-nota', 'Nenhum modelo de resposta nesta lista.'));
      const falta = achados.length - Math.min(achados.length, limite);
      if (falta > 0) {
        const aberta = inteiras.has(s.chave);
        const ver = botao('qr-acao qr-ver', aberta ? 'Mostrar menos' : `Ver todos os ${numero(achados.length)}`, () => {
          if (aberta) inteiras.delete(s.chave); else inteiras.add(s.chave);
          desenharSecao(s);
          const outro = s.caixa.querySelector('.qr-ver');
          if (outro) outro.focus({ preventScroll: !aberta });
        });
        ver.setAttribute('aria-expanded', String(aberta));
        partes.push(ver);
      }
      s.caixa.replaceChildren(...partes);
      if (focado !== undefined) { const b = [...s.caixa.querySelectorAll('.qr-item')].find((x) => x.dataset.valor === focado); if (b) b.focus({ preventScroll: true }); }
    }

    function desenharSecoes() {
      if (!estado) { p.rolo.replaceChildren(criar('p', 'qr-nota', 'Lendo quem responde…')); return; }
      montarSecoes();
      for (const s of secoes) desenharSecao(s);
      const automatico = criar('ul', 'qr-itens');
      const deHoje = estado.automatico && typeof estado.automatico[modo] === 'string' ? linha(estado.automatico[modo], 160) : '';
      automatico.append(itemDoModelo({ valor: '', id: '', nome: 'Automático', marcas: ['recomendado'], detalhe: deHoje ? `hoje: ${deHoje}` : '' }));
      // o rodapé rola junto com a lista: num celular pequeno, o espaço é dela
      const outras = [];
      if (catalogo.lendo && !catalogo.lido) outras.push(criar('p', 'qr-nota', 'Lendo os modelos das outras IAs…'));
      if (catalogo.erro) {
        const nota = criar('p', 'qr-nota qr-erro', `Não deu para ler os modelos das IAs sem chave: ${catalogo.erro.replace(/[.\s]+$/, '')}. `);
        nota.append(botao('qr-acao', 'Tentar de novo', () => lerCatalogo({ forcar: true })));
        outras.push(nota);
      }
      p.rolo.replaceChildren(...(p.campo.value.trim() ? [] : [automatico]), ...secoes.map((s) => s.caixa), ...outras, p.pe);
      desenharAtalhos();
      desenharMais();
    }
    /** Uma fila com o nome de cada IA: um toque leva até os modelos dela. */
    function desenharAtalhos() {
      p.atalhos.hidden = travada() || secoes.length < 3 || Boolean(p.campo.value.trim());
      const nomes = secoes.map((s) => (s.fora ? s.fora.nome : s.chave === DO_APARELHO ? 'Neste aparelho' : s.titulo));
      if (p.atalhos.dataset.nomes === nomes.join('|')) return;
      p.atalhos.dataset.nomes = nomes.join('|');
      p.atalhos.replaceChildren(...nomes.map((nome, i) => botao('qr-atalho', nome, () => {
        const s = secoes[i];
        // as seções de cima podem ainda não ter sido desenhadas: rola, e acerta depois do desenho
        const ir = () => { p.rolo.scrollTop += s.caixa.getBoundingClientRect().top - p.rolo.getBoundingClientRect().top; };
        ir();
        requestAnimationFrame(ir);
        const primeiro = s.caixa.querySelector('.qr-item');
        if (primeiro) primeiro.focus({ preventScroll: true });
      })));
    }
    /** Quantos modelos há (ou quantos a busca achou), numa linha que o leitor de tela também lê. */
    function contar() {
      if (!p || !estado || travada()) return;
      const lendo = secoes.some((s) => s.lendo);
      const busca = p.campo.value.trim();
      const soma = (lista) => lista.reduce((t, s) => t + (busca ? s.achados : s.total), 0);
      const semChave = secoes.filter((s) => s.fora && !s.fora.via);
      const n = soma(secoes.filter((s) => busca || !semChave.includes(s)));
      const fora = busca ? 0 : soma(semChave);
      p.conta.textContent = busca
        ? (n ? `${numero(n)} ${n === 1 ? 'modelo achado' : 'modelos achados'}` : lendo ? 'Procurando…' : catalogo.lendo ? 'Procurando…' : 'Nenhum modelo com esse nome nas suas listas.')
        : n ? `${numero(n)} ${n === 1 ? 'modelo' : 'modelos'} para escolher${lendo ? ' (lendo as outras listas…)' : ''}` : '';
      // v0.109.0: a conta soma todas as IAs, e diz quantos já respondem
      if (fora && !lendo) p.conta.textContent = `${numero(n + fora)} modelos: ${n ? `${numero(n)} ${n === 1 ? 'pronto' : 'prontos'}, ${numero(fora)} pedem` : 'todos pedem'} a chave`;
    }

    function desenhar() {
      for (const m of Object.keys(MODOS)) {
        const { b, quem } = p.daAba[m];
        b.setAttribute('aria-selected', String(modo === m));
        b.tabIndex = modo === m ? 0 : -1;
        const e = escolha(m);
        quem.textContent = !e || estado.aliado ? '' : e.mesmo ? 'O mesmo do Normal' : e.rotulo;
      }
      p.painel.setAttribute('aria-labelledby', `qr-aba-${modo}`);
      const fixa = travada();
      for (const el of [p.campo, p.atalhos, p.conta, p.rolo]) el.hidden = fixa;
      p.chaveUltra.hidden = fixa || modo !== 'ultra' || !ligarUltra;
      const ligado = ultraLigado();
      p.chaveUltra.textContent = ligado ? 'Ultra ligado: desligar' : 'Ligar o Ultra';
      p.chaveUltra.setAttribute('aria-pressed', String(ligado));
      if (estado && estado.solo) {
        p.explica.textContent = 'O modo solo está ligado: só o code-ia, o modelo próprio deste aparelho, responde. Para escolher outro, desligue no terminal: gemini-code solo off';
        return;
      }
      if (estado && estado.aliado) {
        p.explica.textContent = `O aliado "${linha(estado.aliado.nome, 80)}" responde com o modelo dele: ${linha(estado.aliado.modelo, 160)}. A escolha daqui vale para o agente geral e para os aliados sem modelo próprio.`;
        return;
      }
      p.explica.textContent = modo === 'ultra'
        ? 'Quem responde com o Ultra ligado, pensando no máximo: mais lento, e gasta mais.'
        : 'Quem responde as mensagens do dia a dia. Toque num modelo para trocar.';
      desenharSecoes();
      contar();
    }
    function desenharMais() {
      const faltam = estado && estado.semChave && Array.isArray(estado.semChave.nomes) ? estado.semChave : null;
      p.mais.hidden = !faltam || !faltam.nomes.length;
      if (faltam && faltam.nomes.length) {
        const nomes = faltam.nomes.map((n) => linha(n, 40)).join(', ');
        const resto = Number(faltam.total) - faltam.nomes.length;
        // com o catálogo na tela, aqui ficam só as IAs que ele não lista
        const texto = !catalogo.lido ? `Quer mais modelos? Guarde a chave de outra IA: ${nomes}${resto > 0 ? ` e mais ${resto}` : ''}. `
          : `${catalogo.grupos.some((g) => g.varias) ? 'Uma chave do OpenRouter abre os modelos de quase todas de uma vez. ' : ''}${catalogo.outras.length ? `Também dá para guardar a chave de: ${catalogo.outras.join(', ')}. ` : ''}`;
        p.mais.replaceChildren(document.createTextNode(texto));
        if (abrirChaves) p.mais.append(botao('qr-acao', 'Abrir as chaves', () => { p.dlg.close(); abrirChaves(); }));
      }
    }

    /**
     * `voltarPara`: o botão da página que abriu (o foco volta para ele também onde tocar num botão não dá o foco, como no
     * Safari). `busca`: o que já vem escrito em "Procurar modelo" (o /modelos do chat).
     */
    async function abrir(qual, voltarPara = null, busca = '') {
      montar();
      if (p.dlg.open) return;
      const fim = G.abrirDialogo(p.dlg, {
        antes: () => {
          modo = Object.prototype.hasOwnProperty.call(MODOS, qual) ? qual : modoAtivo();
          p.campo.value = linha(busca, 80);
          querendo = null;
          dizer('');
        },
      });
      desenhar();
      p.rolo.scrollTop = 0;
      // no computador, dá para escrever o nome direto; no celular, o teclado cobriria a lista
      if (!travada() && window.matchMedia && window.matchMedia('(pointer: fine)').matches) p.campo.focus({ preventScroll: true });
      await atualizar();
      lerTudo();
      lerCatalogo();
      await fim;
      if (voltarPara && (!document.activeElement || document.activeElement === document.body)) voltarPara.focus({ preventScroll: true });
    }

    return Object.freeze({ abrir, atualizar, estado: () => estado });
  }

  window.GeminiQuemResponde = Object.freeze({ criar: janela, tamanho, lerItens });
})();
