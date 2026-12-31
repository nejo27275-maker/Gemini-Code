/* chaves.js (v0.73.0; v0.75.0: as outras chaves, no cofre de segredos; v0.78.0: as chaves deste projeto; v0.100.0: as
 * outras IAs) — a aba Chaves do site: a chave do Gemini, as das outras IAs (Claude, GPT, DeepSeek...), o app do Google
 * (o cliente OAuth) e as chaves dos projetos (MongoDB, APIs, bancos), só de escrita.
 * O servidor diz só SE há uma chave (nunca o valor); os campos esvaziam na hora do envio; nada daqui vai para a IA.
 * E o "Testar tudo": o teste de verdade (src/testeReal.js), mostrado só com textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();

  function mensagem(id, texto, erro = false) {
    $(id).textContent = texto || '';
    $(id).classList.toggle('erro', Boolean(erro));
  }
  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code site)');
    const r = await api(caminho, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
    return d;
  }
  async function carregar() {
    let d;
    try { d = await chamar('/api/chaves/estado'); } catch (e) { mensagem('gemini-msg', e.message, true); return; }
    const g = d.gemini || {};
    $('gemini-estado').textContent = g.protegida ? 'A chave está protegida por senha: troque pelo terminal (gemini-code config remove-passphrase e depois set-key).'
      : g.configurada ? 'Chave guardada ✓ (ela não aparece mais, nem para você).' : 'Nenhuma chave guardada.';
    $('gemini-estado').classList.toggle('ok', Boolean(g.configurada));
    $('gemini-salvar').disabled = Boolean(g.protegida);
    const o = d.google || {};
    const servicos = Array.isArray(o.servicos) && o.servicos.length ? ` (${o.servicos.join(', ')})` : '';
    $('google-estado').textContent = !o.configurado ? 'Nenhum app do Google guardado.'
      : o.conectado ? `App do Google guardado ✓ e conectado${servicos}.` : 'App do Google guardado ✓. Falta conectar: abra Meu dia e toque em "Conectar ao Google".';
    $('google-estado').classList.toggle('ok', Boolean(o.configurado));
    // v0.105.0: na versão web, os endereços que vão no app do Google
    // v0.107.0: por dentro do app para Android o Google bloqueia o login: o aviso no lugar do formulário
    const noApp = Boolean(o.web && G.noApp);
    for (const id of ['google-estado', 'form-google', 'google-web']) if (noApp) $(id).hidden = true;
    $('google-no-app').hidden = !noApp;
    if (o.web && typeof o.voltaPara === 'string') { $('google-origem').textContent = location.origin; $('google-volta').textContent = o.voltaPara; }
  }

  $('form-gemini').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const campo = $('gemini-chave');
    const chave = campo.value.trim();
    campo.value = ''; // sai da tela na hora
    if (!chave) { mensagem('gemini-msg', 'Cole a chave primeiro.', true); return; }
    $('gemini-salvar').disabled = true;
    mensagem('gemini-msg', 'Conferindo com o Google…');
    try {
      const d = await chamar('/api/chave', { chave });
      mensagem('gemini-msg', d.conferida ? 'Pronto: chave conferida e guardada.' : 'Chave guardada (não deu para conferir agora; a primeira conversa confere).');
    } catch (e) {
      mensagem('gemini-msg', e.message, true);
    }
    $('gemini-salvar').disabled = false;
    carregar();
  });

  $('form-google').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const json = $('google-json').value.trim();
    const id = $('google-id').value.trim();
    const segredo = $('google-segredo').value.trim();
    // os campos esvaziam na hora (o que foi colado não fica na tela)
    $('google-json').value = '';
    $('google-segredo').value = '';
    // v0.105.0: na versão web, só o ID do cliente (o app do Google é do tipo Aplicativo da Web)
    const web = G.modo === 'web';
    if (!json && !(id && (segredo || web))) { mensagem('google-msg', web ? 'Cole o conteúdo do arquivo, ou digite o ID do cliente.' : 'Cole o conteúdo do arquivo, ou digite o ID e a chave secreta.', true); return; }
    $('google-salvar').disabled = true;
    try {
      const d = await chamar('/api/chaves/google', json ? { json } : { id, segredo });
      $('google-id').value = '';
      mensagem('google-msg', d.mudou ? 'Pronto: app do Google guardado. Agora conecte na página Meu dia.' : 'É o mesmo app de antes: nada mudou.');
    } catch (e) {
      mensagem('google-msg', e.message, true);
    }
    $('google-salvar').disabled = false;
    carregar();
  });

  // v0.100.0: as outras IAs (o Claude, o GPT, o DeepSeek...). Como a do Gemini: o servidor diz só SE há uma chave e
  // de onde ela vem (guardada aqui ou de uma variável do ambiente), nunca o valor; o campo esvazia na hora do envio.
  let iasAtuais = [];
  const DE_ONDE = { guardada: 'chave guardada ✓', ambiente: 'chave do ambiente ✓' };
  const temChave = (ia) => Object.prototype.hasOwnProperty.call(DE_ONDE, ia.chave);
  /** As opções, com as empresas de um lado e as que servem modelos de várias empresas do outro. */
  function opcoesDasIas(select, ias) {
    const antes = select.value;
    select.replaceChildren();
    for (const [titulo, grupo] of [['Uma empresa', ias.filter((ia) => !ia.varias)], ['Vários modelos com uma chave só', ias.filter((ia) => ia.varias)]]) {
      if (!grupo.length) continue;
      const g = document.createElement('optgroup');
      g.label = titulo;
      for (const ia of grupo) {
        const o = document.createElement('option');
        o.value = ia.id;
        o.textContent = ia.curto || ia.rotulo; // v0.115.0: o nome inteiro cabe; o que a empresa oferece vai embaixo
        g.append(o);
      }
      select.append(g);
    }
    if (ias.some((ia) => ia.id === antes)) select.value = antes;
  }
  /** As que ainda não têm chave: o nome, onde pegar a chave, e o botão que leva ao campo dela. */
  function desenharCatalogo() {
    const faltam = iasAtuais.filter((ia) => !temChave(ia));
    const busca = $('ias-busca').value.trim();
    const achadas = window.GeminiModelos.procurar(faltam.map((ia) => ({ nome: ia.rotulo, id: `${ia.nome} ${ia.id}`, marcas: [ia.ondePegar], ia })), busca).map((x) => x.ia);
    $('ias-catalogo').replaceChildren(...achadas.map((ia) => {
      const li = criar('li', 'ias-item');
      const textos = criar('div', 'ias-textos');
      const titulo = criar('div', 'ias-titulo');
      titulo.append(criar('strong', '', ia.rotulo));
      textos.append(titulo, criar('small', '', `pegue em ${ia.ondePegar}`));
      const por = criar('button', 'botao', 'Pôr a chave');
      por.type = 'button';
      por.setAttribute('aria-label', `Pôr a chave do ${ia.nome}`);
      por.addEventListener('click', () => {
        $('ias-qual').value = ia.id;
        dicaDaChave();
        $('t-ias-guardar').scrollIntoView({ block: 'start' });
        $('ias-chave').focus({ preventScroll: true });
      });
      li.append(textos, por);
      return li;
    }));
    $('ias-todas').hidden = !faltam.length;
    $('ias-todas-titulo').textContent = faltam.length === iasAtuais.length ? `Ver as ${faltam.length} IAs e onde pegar a chave` : `Ver as outras ${faltam.length} IAs e onde pegar a chave`;
    mensagem('ias-busca-msg', !busca ? '' : achadas.length ? `${achadas.length} ${achadas.length === 1 ? 'achada' : 'achadas'}.` : 'Nenhuma IA com esse nome.');
  }
  $('ias-busca').addEventListener('input', desenharCatalogo);
  function iaEscolhida(select) {
    return iasAtuais.find((ia) => ia.id === select.value) || null;
  }
  function dicaDaChave() {
    const ia = iaEscolhida($('ias-qual'));
    $('ias-rotulo-chave').textContent = ia ? `A chave do ${ia.nome}${ia.prefixo ? ` (começa com ${ia.prefixo})` : ''}` : 'A chave';
    const sobre = ia && ia.curto && ia.curto !== ia.rotulo ? `${ia.rotulo}. ` : '';
    $('ias-onde').textContent = ia ? `${sobre}Pegue em ${ia.ondePegar}.${ia.chave === 'guardada' ? ' Já tem uma guardada: a nova fica no lugar.' : ia.chave === 'ambiente' ? ` Hoje ela vem da variável ${ia.variavel}; a guardada passa a valer no lugar.` : ''}` : '';
  }
  function desenharIas(d) {
    iasAtuais = Array.isArray(d.ias) ? d.ias.filter((ia) => ia && typeof ia.id === 'string' && typeof ia.rotulo === 'string') : [];
    const ul = $('ias-lista');
    ul.replaceChildren();
    const minhas = iasAtuais.filter(temChave);
    for (const ia of minhas) {
      const li = criar('li', `ias-item${ia.emUso ? ' em-uso' : ''}`);
      const textos = criar('div', 'ias-textos');
      const titulo = criar('div', 'ias-titulo');
      titulo.append(criar('strong', '', ia.rotulo));
      if (ia.emUso) titulo.append(criar('span', 'ias-marca', 'responde agora'));
      else if (ia.nuvem) titulo.append(criar('span', 'ias-marca', 'nuvem do automático'));
      const modelo = ia.modelo ? `modelo ${ia.modelo}${ia.escolhido ? ' (escolhido por você)' : ''}` : 'o modelo mais novo da sua chave';
      textos.append(titulo, criar('small', '', `${DE_ONDE[ia.chave]}${ia.chave === 'ambiente' && ia.variavel ? ` (${ia.variavel})` : ''} · ${modelo}`));
      li.append(textos);
      const acoes = criar('div', 'ias-acoes');
      if (!ia.emUso && !d.solo) {
        const usar = criar('button', 'botao', 'Usar');
        usar.type = 'button';
        usar.setAttribute('aria-label', `Usar o ${ia.nome}`);
        usar.addEventListener('click', () => usarIa(ia.id, usar));
        acoes.append(usar);
      }
      if (ia.chave === 'guardada') {
        const apagar = criar('button', 'botao', 'Apagar');
        apagar.type = 'button';
        apagar.setAttribute('aria-label', `Apagar a chave do ${ia.nome}`);
        apagar.addEventListener('click', async () => {
          if (!window.confirm(`Apagar a chave do ${ia.nome} deste aparelho? Para cancelar a chave de vez, apague também no site da empresa.`)) return;
          apagar.disabled = true;
          try {
            const r = await chamar('/api/chaves/ias/apagar', { id: ia.id });
            mensagem('ias-msg', [`A chave do ${ia.nome} saiu deste aparelho.`, ...(Array.isArray(r.avisos) ? r.avisos : [])].join(' '), Boolean(r.avisos && r.avisos.length));
            desenharIas(r.estado || {});
          } catch (e) { mensagem('ias-msg', e.message, true); carregarIas(); }
        });
        acoes.append(apagar);
      }
      if (acoes.children.length) li.append(acoes);
      ul.append(li);
    }
    ul.hidden = !minhas.length;
    $('t-ias-minhas').hidden = !minhas.length;
    $('ias-agora').textContent = d.agora ? `Agora responde: ${d.agora}.` : '';
    $('ias-agora').classList.toggle('ok', Boolean(d.outra));
    $('ias-voltar').hidden = !d.outra || Boolean(d.solo);
    opcoesDasIas($('ias-qual'), iasAtuais);
    opcoesDasIas($('ias-modelo-qual'), minhas);
    $('ias-modelo').hidden = !minhas.length; // sem chave, não há lista de modelos para escolher
    desenharCatalogo();
    dicaDaChave();
    return quem ? quem.atualizar() : null;
  }
  async function carregarIas() {
    try { await desenharIas(await chamar('/api/chaves/ias/estado')); } catch (e) { mensagem('ias-msg', e.message, true); }
  }
  // v0.107.0: a mesma janela do chat, com todos os modelos das chaves: um para o Normal e outro para o Ultra
  let respondia = '';
  const quem = api && window.GeminiQuemResponde ? window.GeminiQuemResponde.criar({
    api,
    abrirChaves: (d) => { if (d) pedirChaveDe(d); else $('t-ias-guardar').scrollIntoView({ block: 'start' }); },
    anunciar: (t) => mensagem('ias-msg', t),
    aoMudar: (e) => {
      $('ias-ultra').textContent = e.solo ? '' : `Com o Ultra ligado: ${e.ultra.mesmo ? 'o mesmo do Normal, pensando no máximo' : e.ultra.rotulo}.`;
      $('ias-ultra').hidden = Boolean(e.solo);
      const agora = `${e.normal.ia} ${e.normal.modelo}`;
      const mudou = respondia && respondia !== agora;
      respondia = agora;
      if (mudou) carregarIas(); // a lista marca quem responde agora
    },
  }) : null;
  // v0.109.0: o modelo sem chave que a pessoa tocou na janela "Quem responde" ({ modo, ia, id, nome }): esta página já abre
  // naquela IA e, com a chave guardada, escolhe o modelo sozinha
  let desejo = null;
  function pedirChaveDe(d) {
    const texto = (t, max) => (typeof t === 'string' ? window.GeminiModelos.limpar(t, max) : '');
    const d2 = d && typeof d === 'object' ? { modo: d.modo === 'ultra' ? 'ultra' : 'normal', ia: texto(d.ia, 40), id: texto(d.id, 140), nome: texto(d.nome, 120) } : null;
    desejo = null;
    if (!d2 || !d2.id || !d2.nome) return;
    if (d2.ia === 'gemini') { $('t-gemini').scrollIntoView({ block: 'start' }); return; }
    const ia = iasAtuais.find((x) => x.id === d2.ia);
    if (!ia) return;
    desejo = d2;
    $('ias-qual').value = ia.id;
    dicaDaChave();
    mensagem('ias-msg', `Cole a chave do ${ia.nome}: com ela guardada, o ${d2.nome} passa a responder no ${d2.modo === 'ultra' ? 'Ultra' : 'Normal'}.`);
    $('t-ias-guardar').scrollIntoView({ block: 'start' });
    $('ias-chave').focus({ preventScroll: true });
  }
  /** O mesmo modelo na lista da empresa: o catálogo escreve "claude-opus-9.1" onde ela escreve "claude-opus-9-1" ou "...-20270101". */
  function acharDesejado(modelos, d) {
    const igual = (t) => String(t).toLowerCase().replace(/[._]/g, '-');
    const quero = igual(d.id);
    const nomes = (Array.isArray(modelos) ? modelos : []).filter((m) => m && typeof m.id === 'string' && typeof m.valor === 'string' && m.deSempre !== true);
    return nomes.find((m) => igual(m.id) === quero) || nomes.find((m) => igual(m.id.split('/').pop()) === quero) || nomes.find((m) => igual(m.id).startsWith(`${quero}-`) && /^(?:latest|\d{4,8}|\d{4}-\d{2}-\d{2})$/.test(igual(m.id).slice(quero.length + 1))) || null;
  }
  async function escolherDesejado(ia) {
    const d = desejo;
    if (!d || d.ia !== ia.id) return '';
    desejo = null;
    try {
      const lista = await chamar('/api/modelos/lista', { ia: ia.id });
      const m = acharDesejado(lista.modelos, d);
      if (!m) return ` O ${d.nome} não está na lista da sua chave: toque em "Escolher quem responde" para ver os que ela tem.`;
      await chamar('/api/modelos/escolher', { modo: d.modo, valor: m.valor });
      return ` Agora o ${d.nome} responde no ${d.modo === 'ultra' ? 'Ultra' : 'Normal'}: já pode voltar para o chat.`;
    } catch (e) { return ` Falta escolher o modelo (${e.message}): toque em "Escolher quem responde".`; }
  }
  $('ias-quem').addEventListener('click', () => { if (quem) quem.abrir('', $('ias-quem')); });
  async function usarIa(id, botao) {
    botao.disabled = true;
    try {
      const r = await chamar('/api/chaves/ias/usar', { id });
      desenharIas(r.estado || {});
      mensagem('ias-msg', r.estado && r.estado.agora ? `Pronto: agora responde ${r.estado.agora}.` : 'Pronto.');
    } catch (e) { mensagem('ias-msg', e.message, true); botao.disabled = false; }
  }
  $('ias-qual').addEventListener('change', dicaDaChave);
  $('ias-voltar').addEventListener('click', () => usarIa('voltar', $('ias-voltar')));
  $('form-ias').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ia = iaEscolhida($('ias-qual'));
    const campo = $('ias-chave');
    const chave = campo.value.trim();
    campo.value = ''; // sai da tela na hora
    if (!ia) { mensagem('ias-msg', 'Escolha a IA primeiro.', true); return; }
    if (!chave) { mensagem('ias-msg', 'Cole a chave primeiro.', true); return; }
    $('ias-salvar').disabled = true;
    mensagem('ias-msg', `Conferindo com o ${ia.nome} (só a lista de modelos: não gasta crédito)…`);
    try {
      const d = await chamar('/api/chaves/ias/guardar', { id: ia.id, chave });
      desenharIas(d.estado || {});
      const feito = await escolherDesejado(ia);
      if (feito) await carregarIas();
      const usar = feito || (ia.emUso ? '' : ' Para responder com ela, toque em Usar.');
      mensagem('ias-msg', d.conferida ? `Pronto: ${d.motivo || 'a chave foi conferida.'} A chave do ${ia.nome} está guardada.${usar}`
        : `Chave do ${ia.nome} guardada, mas não deu para conferir agora: ${d.motivo || 'sem resposta.'} Se ela estiver errada, o primeiro pedido avisa.${feito}`, !d.conferida);
    } catch (e) {
      mensagem('ias-msg', e.message, true);
    }
    $('ias-salvar').disabled = false;
  });
  $('ias-modelo-qual').addEventListener('change', () => { $('ias-modelos').replaceChildren(); $('ias-modelo-nome').value = ''; mensagem('ias-modelo-msg', ''); });
  $('ias-ver-modelos').addEventListener('click', async () => {
    const ia = iaEscolhida($('ias-modelo-qual'));
    if (!ia) return;
    const botao = $('ias-ver-modelos');
    botao.disabled = true;
    mensagem('ias-modelo-msg', `Lendo a lista do ${ia.nome} (não gasta crédito)…`);
    try {
      const d = await chamar('/api/chaves/ias/modelos', { id: ia.id });
      const lista = $('ias-modelos');
      lista.replaceChildren();
      for (const nome of Array.isArray(d.modelos) ? d.modelos : []) {
        if (typeof nome !== 'string') continue;
        const o = document.createElement('option');
        o.value = nome;
        lista.append(o);
      }
      const total = Number(d.total) || lista.children.length;
      mensagem('ias-modelo-msg', `${total} ${total === 1 ? 'modelo' : 'modelos'} na sua chave do ${ia.nome}: toque no campo para escolher.${d.emUso ? ` Hoje: ${d.emUso}${d.naLista ? '' : ' (não está na lista da sua chave)'}.` : ''}`, Boolean(d.emUso && !d.naLista));
      $('ias-modelo-nome').focus();
    } catch (e) { mensagem('ias-modelo-msg', e.message, true); }
    botao.disabled = false;
  });
  $('form-ias-modelo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ia = iaEscolhida($('ias-modelo-qual'));
    if (!ia) return;
    const modelo = $('ias-modelo-nome').value.trim();
    $('ias-modelo-trocar').disabled = true;
    try {
      const d = await chamar('/api/chaves/ias/modelo', { id: ia.id, modelo });
      desenharIas(d.estado || {});
      const agora = iasAtuais.find((x) => x.id === ia.id);
      mensagem('ias-modelo-msg', `Pronto: o ${ia.nome} usa ${agora && agora.modelo ? agora.modelo : 'o modelo mais novo da sua chave'}${modelo ? '' : ' (o padrão)'}.`);
      $('ias-modelo-nome').value = '';
    } catch (e) { mensagem('ias-modelo-msg', e.message, true); }
    $('ias-modelo-trocar').disabled = false;
  });

  // v0.75.0: o cofre de segredos — as chaves dos projetos (MongoDB, APIs, bancos). Só de escrita como as outras: a
  // lista tem o nome, o tipo e os endereços, nunca o valor; o campo do valor esvazia na hora do envio.
  const S = window.GeminiSegredos;
  function dataCurta(iso) {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString('pt-BR') : '';
  }
  function desenharCofre(d) {
    const ul = $('cofre-lista');
    ul.replaceChildren();
    const lista = Array.isArray(d.segredos) ? d.segredos : [];
    for (const s of lista) {
      if (!s || typeof s.nome !== 'string') continue;
      const li = document.createElement('li');
      li.className = 'cofre-item';
      const textos = document.createElement('div');
      textos.className = 'cofre-textos';
      const nome = document.createElement('strong');
      nome.textContent = s.nome;
      const info = document.createElement('small');
      info.textContent = [s.rotulo, ...(Array.isArray(s.hosts) ? s.hosts.slice(0, 3) : []), s.descricao, s.atualizado ? `guardada em ${dataCurta(s.atualizado)}` : ''].filter(Boolean).join(' · ');
      textos.append(nome, info);
      const apagar = document.createElement('button');
      apagar.type = 'button';
      apagar.className = 'botao';
      apagar.textContent = 'Apagar';
      apagar.setAttribute('aria-label', `Apagar ${s.nome} do cofre`);
      apagar.addEventListener('click', async () => {
        if (!window.confirm(`Apagar ${s.nome} do cofre? Não tem como desfazer.`)) return;
        apagar.disabled = true;
        try { await chamar('/api/chaves/segredos/apagar', { nome: s.nome }); mensagem('cofre-msg', `${s.nome} saiu do cofre.`); } catch (e) { mensagem('cofre-msg', e.message, true); }
        carregarCofre();
      });
      li.append(textos, apagar);
      ul.append(li);
    }
    ul.hidden = !ul.children.length;
    const protegido = d.modo === 'senha' ? ' (protegidas pela sua chave de segurança)' : '';
    $('cofre-estado').textContent = d.danificado ? 'O cofre está danificado: nada foi mudado nele. Veja no terminal: gemini-code segredos'
      : !d.aberto ? 'O cofre está protegido pela chave de segurança e fechado agora: abra o gemini-code de novo e digite a chave.'
        : lista.length ? `${lista.length} ${lista.length > 1 ? 'chaves guardadas' : 'chave guardada'} ✓${protegido}. Os valores não aparecem mais.` : 'Nenhuma chave guardada ainda.';
    $('cofre-estado').classList.toggle('ok', Boolean(d.aberto && lista.length));
    $('cofre-salvar').disabled = !d.aberto || Boolean(d.danificado);
  }
  async function carregarCofre() {
    try { desenharCofre(await chamar('/api/chaves/segredos/lista')); } catch (e) { mensagem('cofre-msg', e.message, true); }
  }
  // colou o valor e o nome está vazio: o nome comum do tipo (a string do MongoDB vira MONGODB_URI)
  let nomeAutomatico = true;
  $('cofre-nome').addEventListener('input', () => { nomeAutomatico = !$('cofre-nome').value; });
  $('cofre-valor').addEventListener('input', () => {
    if (S && nomeAutomatico) {
      const v = $('cofre-valor').value;
      $('cofre-nome').value = v ? S.tipoDoValor(v).nome : '';
    }
    dicaDoCofre();
  });
  $('cofre-nome').addEventListener('input', dicaDoCofre);
  // v0.78.0: a mesma dica do pedido da IA (o <db_password> do Atlas, a senha sozinha, o campo errado), sem o valor
  function dicaDoCofre() {
    const d = G ? G.dicaDoValor($('cofre-nome').value.trim().toUpperCase(), $('cofre-valor').value) : { texto: '', tipo: '' };
    $('cofre-dica').textContent = d.texto;
    $('cofre-dica').dataset.tipo = d.tipo;
    $('cofre-dica').hidden = !d.texto;
    return d;
  }
  $('form-cofre').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    // um valor errado (o <db_password> do Atlas...) fica no campo para a pessoa trocar
    if (dicaDoCofre().tipo === 'erro') { mensagem('cofre-msg', 'Confira o valor: o motivo está embaixo do campo.', true); return; }
    const valor = $('cofre-valor').value;
    const nome = $('cofre-nome').value.trim().toUpperCase();
    const descricao = $('cofre-descricao').value.trim();
    $('cofre-valor').value = ''; // sai da tela na hora
    dicaDoCofre();
    if (!valor.trim()) { mensagem('cofre-msg', 'Cole o valor primeiro.', true); return; }
    if (!nome) { mensagem('cofre-msg', 'Dê um nome (como MONGODB_URI).', true); return; }
    if (S && S.problemaNoNome(nome)) { mensagem('cofre-msg', `Nome recusado: ${S.problemaNoNome(nome)}.`, true); return; }
    $('cofre-salvar').disabled = true;
    const guardar = (substituir) => chamar('/api/chaves/segredos/guardar', { nome, valor, ...(descricao ? { descricao } : {}), ...(substituir ? { substituir: true } : {}) });
    try {
      let d;
      try { d = await guardar(false); } catch (e) {
        if (!/já existe/.test(e.message) || !window.confirm(`Já existe ${nome} no cofre. Trocar pelo valor novo?`)) throw e;
        d = await guardar(true);
      }
      $('cofre-nome').value = '';
      $('cofre-descricao').value = '';
      nomeAutomatico = true;
      mensagem('cofre-msg', `Pronto: ${d.nome} ${d.novo ? 'guardada' : 'trocada'} (${d.rotulo}${d.hosts && d.hosts.length ? `: ${d.hosts.join(', ')}` : ''}). No código: process.env.${d.nome}${d.curto ? '. Ela é curta (menos de 6 caracteres): não dá para escondê-la das saídas dos comandos.' : ''}`);
    } catch (e) {
      mensagem('cofre-msg', e.message, true);
    }
    $('cofre-salvar').disabled = false;
    carregarCofre();
    carregarProjeto();
  });

  // v0.78.0: as chaves deste projeto — o que o código lê, o que já está no cofre e o que falta, com um campo para cada
  // uma que falta (a dica de sempre, sem mostrar o valor) e o .env levado para o cofre com um toque. Nenhum valor vem
  // do servidor: só nomes.
  let camposDoProjeto = [];
  function criar(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function desenharProjeto(d) {
    const ul = $('projeto-lista');
    ul.replaceChildren();
    camposDoProjeto = [];
    const chaves = Array.isArray(d.chaves) ? d.chaves.filter((c) => c && typeof c.nome === 'string') : [];
    const segredos = chaves.filter((c) => !c.publica && !c.vaza);
    const faltam = segredos.filter((c) => !c.noCofre);
    const aberto = Boolean(d.cofre && d.cofre.aberto);
    for (const c of segredos) {
      const li = criar('li', 'projeto-item');
      const cab = criar('div', 'projeto-cab');
      cab.append(criar('strong', '', c.nome), criar('span', `projeto-situacao${c.noCofre ? ' ok' : ''}`, c.noCofre ? '✓ no cofre' : c.noEnv ? `em texto no ${c.noEnv}` : 'falta'));
      li.append(cab);
      if (Array.isArray(c.onde) && c.onde.length) li.append(criar('small', 'projeto-onde', `O projeto lê em: ${c.onde.join(', ')}`));
      if (!c.noCofre && aberto) {
        const campo = criar('input');
        campo.type = 'password';
        campo.maxLength = 16384;
        campo.autocomplete = 'off';
        campo.spellcheck = false;
        campo.placeholder = `Cole ${c.nome}`;
        campo.setAttribute('aria-label', `O valor de ${c.nome}`);
        const dica = criar('p', 'valor-dica');
        dica.hidden = true;
        dica.setAttribute('aria-live', 'polite');
        const mostrarDica = () => {
          const x = G.dicaDoValor(c.nome, campo.value);
          dica.textContent = x.texto;
          dica.dataset.tipo = x.tipo;
          dica.hidden = !x.texto;
          campo.setAttribute('aria-invalid', x.tipo === 'erro' ? 'true' : 'false');
          return x;
        };
        campo.addEventListener('input', mostrarDica);
        li.append(campo, dica);
        camposDoProjeto.push({ nome: c.nome, campo, dica, mostrarDica });
      }
      ul.append(li);
    }
    const nome = d.projeto ? ` (${d.projeto})` : '';
    $('projeto-estado').textContent = !segredos.length
      ? `Nenhuma chave encontrada neste projeto${nome}: nenhuma variável com nome de segredo no .env.example ou no código.`
      : `O projeto${nome} lê ${segredos.length} ${segredos.length > 1 ? 'chaves' : 'chave'}: ${segredos.length - faltam.length} no cofre ✓` +
        `${faltam.length ? `, ${faltam.length} ${faltam.length > 1 ? 'faltam' : 'falta'}` : ''}.` +
        `${!aberto && faltam.length ? ' O cofre está fechado agora: abra o gemini-code de novo e digite a chave de segurança.' : ''}` +
        `${d.cortado ? ' (A procura parou no limite: pode faltar alguma.)' : ''}`;
    $('projeto-estado').classList.toggle('ok', Boolean(segredos.length && !faltam.length));
    $('form-projeto').hidden = !camposDoProjeto.length;
    const noEnv = aberto ? [...new Set((Array.isArray(d.envs) ? d.envs : []).flatMap((x) => (Array.isArray(x.nomes) ? x.nomes : [])))] : [];
    $('projeto-env').hidden = !noEnv.length;
    $('projeto-env').textContent = `Levar do .env para o cofre (${noEnv.join(', ')})`;
    $('projeto-env').dataset.quantas = String(noEnv.length);
    const publicas = chaves.filter((c) => c.publica && !c.vaza).map((c) => c.nome);
    const vazam = chaves.filter((c) => c.vaza).map((c) => c.nome);
    const avisos = [];
    if (vazam.length) avisos.push(`⚠ ${vazam.join(', ')} ${vazam.length > 1 ? 'vão' : 'vai'} para o navegador de quem abre o site: uma chave secreta com esse nome fica pública. Leia a chave num servidor (uma função) com um nome sem o prefixo.`);
    if (publicas.length) avisos.push(`Públicas (vão no site para qualquer um; não são segredo e ficam no .env normal): ${publicas.join(', ')}.`);
    $('projeto-avisos').textContent = avisos.join(' ');
    $('projeto-avisos').hidden = !avisos.length;
  }
  async function carregarProjeto() {
    try { desenharProjeto(await chamar('/api/chaves/projeto')); } catch (e) { mensagem('projeto-msg', e.message, true); }
  }
  $('form-projeto').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const valores = {};
    let errado = null;
    for (const x of camposDoProjeto) {
      if (!x.campo.value.trim()) continue;
      if (x.mostrarDica().tipo === 'erro') { errado = errado || x; continue; }
      valores[x.nome] = x.campo.value;
    }
    if (errado) { mensagem('projeto-msg', 'Confira as chaves marcadas: o motivo está embaixo de cada uma.', true); errado.campo.focus(); return; }
    if (!Object.keys(valores).length) { mensagem('projeto-msg', 'Cole pelo menos uma chave.', true); return; }
    for (const x of camposDoProjeto) x.campo.value = ''; // sai da tela na hora
    $('projeto-salvar').disabled = true;
    mensagem('projeto-msg', 'Guardando no cofre…');
    try {
      const r = await api('/api/chaves/projeto/guardar', { valores });
      const d = await r.json().catch(() => ({}));
      if (r.status === 400 && d.erros) {
        for (const x of camposDoProjeto) {
          if (d.erros[x.nome]) { x.dica.textContent = d.erros[x.nome]; x.dica.dataset.tipo = 'erro'; x.dica.hidden = false; }
        }
        mensagem('projeto-msg', d.erro || 'Confira as chaves marcadas.', true);
      } else if (!r.ok) {
        mensagem('projeto-msg', d.erro || `HTTP ${r.status}`, true);
      } else {
        const nomes = (d.guardadas || []).map((g) => g.nome);
        const falhas = Object.entries(d.erros || {}).map(([n, m]) => `${n}: ${m}`);
        mensagem('projeto-msg', [nomes.length ? `Pronto: ${nomes.join(', ')} no cofre (cifrado${nomes.length > 1 ? 's' : ''}).` : '', falhas.length ? `Não deu: ${falhas.join('; ')}.` : ''].filter(Boolean).join(' '), Boolean(falhas.length));
      }
    } catch (e) { mensagem('projeto-msg', e.message, true); }
    $('projeto-salvar').disabled = false;
    carregarProjeto();
    carregarCofre();
  });
  $('projeto-env').addEventListener('click', async () => {
    const n = Number($('projeto-env').dataset.quantas) || 0;
    if (!window.confirm(`Levar ${n > 1 ? `as ${n} chaves` : 'a chave'} do .env para o cofre (cifrado)? O arquivo continua como está.`)) return;
    $('projeto-env').disabled = true;
    try {
      const d = await chamar('/api/chaves/projeto/levar-env');
      const levadas = Array.isArray(d.levadas) ? d.levadas : [];
      mensagem('projeto-msg', levadas.length
        ? `Levei ${levadas.join(', ')} para o cofre. O .env continua com ${levadas.length > 1 ? 'elas' : 'ela'} em texto: para tirar, apague o arquivo e rode o projeto com gemini-code segredos rodar -- npm start.`
        : 'Nada para levar: o .env não tem chave que falte no cofre.', Boolean(d.erros && d.erros.length));
    } catch (e) { mensagem('projeto-msg', e.message, true); }
    $('projeto-env').disabled = false;
    carregarProjeto();
    carregarCofre();
  });

  // "Testar tudo" (o mesmo teste do "gemini-code testar"): cada linha com o ícone, o nome, o texto e o conserto
  const ICONES = { ok: '✓', aviso: '!', falhou: '✗', pulado: '–' };
  const ROTULOS = { ok: 'funcionando', aviso: 'aviso', falhou: 'problema', pulado: 'não testado' };
  function mostrarResultados(lista) {
    const ul = $('testar-lista');
    ul.replaceChildren();
    for (const r of Array.isArray(lista) ? lista : []) {
      const estado = Object.prototype.hasOwnProperty.call(ICONES, r && r.estado) ? r.estado : 'falhou';
      const li = document.createElement('li');
      li.className = `res res-${estado}`;
      const icone = document.createElement('span');
      icone.className = 'res-icone';
      icone.textContent = ICONES[estado];
      icone.setAttribute('aria-label', ROTULOS[estado]);
      const corpo = document.createElement('div');
      const nome = document.createElement('strong');
      nome.textContent = String((r && r.nome) || '');
      const texto = document.createElement('span');
      texto.textContent = `: ${String((r && r.texto) || '')}`;
      corpo.append(nome, texto);
      if (r && r.dica) {
        const dica = document.createElement('small');
        dica.className = 'res-dica';
        dica.textContent = `→ ${String(r.dica)}`;
        corpo.append(dica);
      }
      li.append(icone, corpo);
      ul.append(li);
    }
    ul.hidden = !ul.children.length;
  }
  $('form-testar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = $('testar');
    if (botao.disabled) return;
    botao.disabled = true;
    $('testar-lista').hidden = true;
    mensagem('testar-msg', 'Testando de verdade… pode levar até 1 minuto.');
    const c = G.cidadeDoDia();
    const cidade = !c ? {} : Number.isFinite(c.lat) ? { lugar: { nome: c.nome, lat: c.lat, lon: c.lon } } : { cidade: c.nome };
    try {
      const d = await chamar('/api/chaves/testar', { ultra: $('testar-ultra').checked, notificar: $('testar-notificar').checked, ...cidade });
      mostrarResultados(d.resultados);
      mensagem('testar-msg', String(d.resumo || ''), (d.resultados || []).some((r) => r && r.estado === 'falhou'));
    } catch (e) {
      mensagem('testar-msg', e.message, true);
    }
    botao.disabled = false;
  });

  // as outras páginas, com a mesma chave da sessão
  for (const [id, pagina] of [['btn-voltar', '/chat'], ['link-dia', '/dia']]) {
    $(id).addEventListener('click', (ev) => {
      if (!token) return;
      ev.preventDefault();
      location.href = `${pagina}#t=${encodeURIComponent(token)}`;
    });
  }

  if (!api) {
    for (const id of ['gemini-estado', 'ias-agora', 'ias-ultra', 'google-estado']) $(id).textContent = ''; // sem a sessão, não dá para saber
    mensagem('gemini-msg', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code site).', true);
    if (G) G.pronta();
    return;
  }
  // v0.112.0: a página aparece quando já sabe quais chaves há (ver G.pronta em comum.js); uma parte que demora não a segura
  const asDuas = [carregar(), carregarIas()];
  Promise.race([Promise.allSettled(asDuas), new Promise((ok) => { setTimeout(ok, 1500); })]).then(() => G.pronta());
  asDuas[1].then(() => {
    // vindo da janela "Quem responde" do chat: o pedido vale uma vez
    let d = null;
    try { d = JSON.parse(sessionStorage.getItem('gc-modelo-desejado') || 'null'); sessionStorage.removeItem('gc-modelo-desejado'); } catch { /* nada pedido */ }
    if (d) pedirChaveDe(d);
  });
  // v0.105.0: na versão web não há projeto nem cofre de chaves para comandos (isso é do gemini-code instalado)
  if (G.modo !== 'web') { carregarCofre(); carregarProjeto(); }
})();
