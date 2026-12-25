/* aprendizado.js (v0.107.0) — "O que eu aprendi": o que a IA anotou sozinha com a pessoa, para ver, corrigir, parar e
 * apagar; ensinar uma frase; mandar estudar um assunto (e parar); os assuntos que ela não soube; levar e trazer.
 * A mesma página no site do celular e na versão web (/api/aprender/*). As regras são do núcleo (aprender-nucleo.js), no
 * servidor dela; aqui, só a tela, montada elemento por elemento (textContent). */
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
  const acaoDe = (texto, aoTocar, nome = '') => {
    const b = criar('button', 'acao-item', texto);
    b.type = 'button';
    if (nome) b.setAttribute('aria-label', `${texto}: ${nome}`);
    b.addEventListener('click', aoTocar);
    return b;
  };
  const frase = (t) => { const s = String(t || '').trim(); return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?…]$/.test(s) ? '' : '.'}` : ''; };
  const quantas = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const dia = (ms) => new Date(ms).toLocaleDateString('pt-BR');
  /** Sem acento nem maiúscula: "cafe" acha "Café". */
  const simples = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  async function chamar(acao, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code site)');
    const r = await api(`/api/aprender/${acao}`, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
    return d;
  }

  let dados = null;
  let filtro = '';
  let novas = new Set(); // as que chegaram agora: um destaque curto, para a pessoa achar

  /** Faz a ação, mostra o que houve e lê tudo de novo; um erro fica na tela, e nada some. */
  async function fazer(acao, corpo, certo, { botao = null } = {}) {
    if (botao) botao.disabled = true;
    try {
      const r = await chamar(acao, corpo);
      const texto = typeof certo === 'function' ? certo(r) : certo;
      await carregar();
      status(texto);
      return r;
    } catch (e) { status(frase(e.message), true); return null; } finally { if (botao) botao.disabled = false; }
  }

  // ---- as anotações -----------------------------------------------------------------------------------------------------
  function detalheDa(i) {
    const partes = [i.pedida ? 'você me ensinou' : 'anotei sozinha', dia(i.em)];
    if (i.usos) partes.push(`usei ${quantas(i.usos, 'vez', 'vezes')}`);
    if (i.ajudou + i.errou) partes.push(`serviu em ${i.ajudou} de ${i.ajudou + i.errou}`);
    if (i.parada) partes.push('parada: não uso');
    return partes.join(' · ');
  }
  function itemDaNota(i) {
    const li = criar('li', `nota${i.parada ? ' parada' : ''}${novas.has(i.id) ? ' nova' : ''}`);
    li.dataset.id = i.id;
    li.dataset.tipo = i.tipo;
    li.append(criar('p', 'nota-texto', i.texto));
    if (i.passos) { const ol = criar('ol'); ol.append(...i.passos.map((p) => criar('li', '', p))); li.append(ol); }
    if (i.fatos) { const ul = criar('ul'); ul.append(...i.fatos.map((f) => criar('li', '', f))); li.append(ul); }
    if (i.fontes && i.fontes.length) {
      const p = criar('p', 'nota-detalhe', 'Fonte: ');
      i.fontes.forEach((f, n) => {
        const href = G.linkSeguro(f.url);
        if (!href) return;
        const a = criar('a', '', f.titulo);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        if (n) p.append(', ');
        p.append(a);
      });
      if (i.nota) p.append(` · na prova, ${i.nota.sem} de ${i.nota.de} antes e ${i.nota.com} depois`);
      li.append(p);
    }
    if (i.prova && !i.fontes && simples(i.prova) !== simples(i.texto)) li.append(criar('p', 'nota-detalhe', `De onde veio: “${i.prova}”`));
    li.append(criar('p', 'nota-detalhe', `${i.rotulo} · ${detalheDa(i)}`));
    const acoes = criar('div', 'nota-acoes');
    acoes.append(acaoDe('Corrigir', () => editar(i), i.texto),
      acaoDe(i.parada ? 'Voltar a usar' : 'Parar de usar', () => fazer('parar', { id: i.id, parar: !i.parada }, i.parada ? 'Voltei a usar.' : 'Não uso mais essa anotação.'), i.texto));
    if (i.antes) acoes.append(acaoDe('Desfazer', () => fazer('desfazer', { id: i.id }, `Voltou a ser: ${i.antes}`), i.texto));
    acoes.append(acaoDe('Apagar', () => fazer('apagar', { id: i.id }, 'Apaguei.'), i.texto));
    li.append(acoes);
    return li;
  }
  async function editar(i) {
    const { valor, dados: texto } = await G.abrirDialogo($('dlg-editar'), { antes: () => { $('editar-texto').value = i.texto; }, ler: () => $('editar-texto').value.trim() });
    if (valor !== 'sim' || !texto || texto === i.texto) return;
    await fazer('editar', { id: i.id, texto }, 'Corrigi a anotação.');
  }
  function desenharNotas() {
    const tipos = new Map();
    for (const i of dados.itens) tipos.set(i.tipo, { rotulo: i.rotulo, n: ((tipos.get(i.tipo) || {}).n || 0) + 1 });
    if (filtro && !tipos.has(filtro)) filtro = '';
    const chips = tipos.size > 1 ? [['', { rotulo: 'Todas', n: dados.itens.length }], ...tipos] : [];
    $('filtros').replaceChildren(...chips.map(([tipo, t]) => {
      const b = criar('button', 'filtro', `${t.rotulo} (${t.n})`);
      b.type = 'button';
      b.dataset.tipo = tipo;
      b.setAttribute('aria-pressed', String(filtro === tipo));
      b.addEventListener('click', () => { filtro = tipo; desenharNotas(); const de = $('filtros').querySelector(`[data-tipo="${tipo}"]`); if (de) de.focus(); });
      return b;
    }));
    $('busca').hidden = dados.itens.length < 8;
    const termo = $('busca').hidden ? '' : simples($('busca').value.trim());
    const lista = dados.itens.filter((i) => (!filtro || i.tipo === filtro) && (!termo || simples([i.texto, ...(i.passos || []), ...(i.fatos || [])].join(' ')).includes(termo)));
    $('notas').replaceChildren(...lista.map(itemDaNota));
    $('vazio').hidden = lista.length > 0;
    $('vazio').textContent = dados.itens.length ? 'Nenhuma anotação com isso.' : 'Ainda não aprendi nada com você. É só conversar: quando você me corrige ou diz do que gosta, eu anoto.';
  }

  // ---- o estudo ---------------------------------------------------------------------------------------------------------
  let estudando = false;
  function mostrarEstudo(assunto, etapa = '') {
    $('estudando').hidden = !assunto;
    $('btn-estudar').disabled = Boolean(assunto);
    if (assunto) $('estudando-texto').textContent = `Estudando ${assunto}${etapa ? `: ${etapa}` : ''}…`;
  }
  async function estudar(corpo, assunto) {
    if (estudando) { status('Já estou estudando: espere terminar ou toque em Parar.', true); return; }
    estudando = true;
    $('estudei').hidden = true;
    mostrarEstudo(assunto, 'procurando uma fonte');
    status(`Estudando ${assunto}…`);
    const relogio = setInterval(async () => {
      try { const e = (await chamar('estado')).estudando; if (estudando && e) mostrarEstudo(e.assunto, e.etapa); } catch { /* na próxima */ }
    }, 1500);
    let r = null;
    let erro = '';
    try { r = await chamar('estudar', corpo); } catch (e) { erro = e.message; }
    clearInterval(relogio);
    estudando = false;
    mostrarEstudo('');
    const caixa = $('estudei');
    const texto = r ? frase(`${r.assunto ? `${r.assunto}: ` : ''}${r.motivo}`) : frase(erro);
    caixa.replaceChildren(criar('p', '', texto));
    if (r && r.fontes && r.fontes.length) {
      const ul = criar('ul');
      for (const f of r.fontes) {
        const href = G.linkSeguro(f.url);
        if (!href) continue;
        const a = criar('a', '', f.titulo);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        const li = criar('li');
        li.append(a);
        ul.append(li);
      }
      caixa.append(ul);
    }
    caixa.hidden = false;
    novas = new Set(((r && r.novidades) || []).map((n) => n.id));
    try { await carregar(); } catch { /* a tela fica como estava */ }
    status(texto, !r || r.erro === true);
  }
  function desenharLacunas() {
    $('lacunas-caixa').hidden = !dados.lacunas.length;
    $('lacunas').replaceChildren(...dados.lacunas.map((l) => {
      const li = criar('li', 'nota');
      li.dataset.id = l.id;
      const acoes = criar('div', 'nota-acoes');
      acoes.append(acaoDe('Estudar', () => estudar({ id: l.id, assunto: l.assunto }, l.assunto), l.assunto), acaoDe('Tirar da lista', () => fazer('tirar-lacuna', { id: l.id }, 'Tirei da lista.'), l.assunto));
      li.append(criar('p', 'nota-texto', l.assunto), criar('p', 'nota-detalhe', `${dia(l.em)}${l.vezes > 1 ? ` · ${l.vezes} vezes` : ''}`), acoes);
      return li;
    }));
  }

  // ---- a tela -----------------------------------------------------------------------------------------------------------
  function desenhar() {
    const t = dados;
    $('tudo').hidden = false;
    $('btn-ligado').setAttribute('aria-checked', String(t.ligado));
    $('sel-estudo').value = t.estudo;
    $('opcao-estudo').hidden = !t.podeEstudar;
    $('secao-estudar').hidden = !t.podeEstudar;
    $('numeros').textContent = !t.total ? 'Nenhuma anotação ainda.'
      : `${quantas(t.total, 'anotação', 'anotações')}${t.estudos ? ` (${quantas(t.estudos, 'estudo', 'estudos')})` : ''}, já usadas ${quantas(t.usos, 'vez', 'vezes')}${t.conferidas ? `; serviram em ${t.ajudou} das ${t.conferidas} que deu para conferir` : ''}.${t.ligado ? '' : ' Desligado: não anoto nem uso.'}`;
    $('btn-exportar').disabled = !t.total;
    $('btn-esquecer').disabled = !t.total && !t.lacunas.length;
    if (!estudando) mostrarEstudo(t.estudando ? t.estudando.assunto : '', t.estudando ? t.estudando.etapa : '');
    desenharLacunas();
    desenharNotas();
  }
  async function carregar() {
    dados = await chamar('estado');
    desenhar();
  }

  $('btn-ligado').addEventListener('click', () => {
    const ligar = !dados.ligado;
    fazer('ligar', { ligado: ligar }, ligar ? 'Aprender ligado.' : 'Aprender desligado: o que eu sabia continua guardado, sem uso.', { botao: $('btn-ligado') });
  });
  $('sel-estudo').addEventListener('change', () => {
    const v = $('sel-estudo').value;
    fazer('estudo', { estudo: v }, v === 'sozinha' ? 'Quando eu não souber algo e a conversa ficar parada, eu estudo sozinha.' : v === 'nao' ? 'Não estudo mais o que eu não souber.' : 'Pergunto antes de estudar.');
  });
  $('form-ensinar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const texto = $('ensinar').value.trim();
    if (!texto) { $('ensinar').focus(); return; }
    novas = new Set();
    const r = await fazer('ensinar', { texto }, (x) => { novas = new Set((x.novidades || []).map((n) => n.id)); return x.recado || (x.novidades || []).map((n) => n.texto).join(' '); });
    if (r) { $('ensinar').value = ''; $('ensinar').focus(); }
  });
  $('form-estudar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const assunto = $('estudar').value.trim();
    if (!assunto) { $('estudar').focus(); return; }
    $('estudar').value = '';
    await estudar({ assunto }, assunto);
  });
  $('btn-parar-estudo').addEventListener('click', async () => { try { await chamar('parar-estudo'); if (!estudando) await carregar(); } catch (e) { status(frase(e.message), true); } });
  $('busca').addEventListener('input', desenharNotas);
  $('btn-exportar').addEventListener('click', async () => {
    try {
      const x = await chamar('exportar');
      const url = URL.createObjectURL(new Blob([x.texto], { type: 'application/json;charset=utf-8' }));
      const a = criar('a');
      a.href = url;
      a.download = /^[\w.-]{1,80}$/.test(x.nome) ? x.nome : 'aprendizado-gemini-code.json';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      status('Baixei um arquivo com as anotações. No outro aparelho: "Trazer de um arquivo".');
    } catch (e) { status(frase(e.message), true); }
  });
  $('btn-importar').addEventListener('click', () => $('arquivo').click());
  $('arquivo').addEventListener('change', async () => {
    const f = $('arquivo').files[0];
    $('arquivo').value = '';
    if (!f) return;
    if (f.size > 1024 * 1024) { status('Esse arquivo é grande demais para ser um aprendizado.', true); return; }
    const texto = await f.text().catch(() => '');
    await fazer('importar', { texto }, (r) => `Entraram ${r.entraram} de ${r.de}${r.entraram < r.de ? ' (as outras eu já tinha, ou não podem ser guardadas)' : ''}.`);
  });
  $('btn-esquecer').addEventListener('click', async () => {
    const { valor } = await G.abrirDialogo($('dlg-esquecer'), { antes: () => {
      $('dlg-esquecer-texto').textContent = `Apago ${dados.total === 1 ? 'a única anotação' : `as ${dados.total} anotações`} e a lista do que estudar. Não dá para desfazer (para guardar uma cópia, baixe o arquivo antes).`;
    } });
    if (valor === 'sim') await fazer('esquecer', { confirmado: true }, 'Esqueci tudo.');
  });
  // o voltar leva a chave junto (como as outras páginas)
  $('btn-voltar').addEventListener('click', (ev) => {
    if (!token) return;
    ev.preventDefault();
    location.href = G.enderecoCom('/chat', token);
  });

  carregar().then(() => status(''), (e) => status(e.message === 'não encontrado' ? 'Nesta sessão (de convidado), ela não aprende nem mostra o que sabe do dono.' : frase(e.message), true));
  window.__aprendizado = Object.freeze({ carregar });
})();
