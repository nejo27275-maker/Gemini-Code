/* web.js (v0.73.0; v0.74.0: tudo criptografado, a senha do app e o pedido melhorado) — o app da versão web do
 * gemini-code, para qualquer navegador (sem Termux): o criador de site, a aba da chave (com a senha do app) e os
 * ajustes. A chave vai só para o endereço fixo da API (a CSP desta página não deixa ir para outro lugar), dentro do
 * cabeçalho x-goog-api-key. Tudo o que o app guarda (a chave, os sites e os ajustes) fica cifrado no IndexedDB (o cofre
 * do web-nucleo.js) e a chave nunca aparece de volta na tela. O que o modelo escreve entra na página só como texto.
 * v0.88.0: o motor (o armazenamento, os ajustes, os modelos, o pedido ao Gemini e a trava) passou para o web-base.js, o
 * mesmo de todas as páginas da versão web; a conversa virou o chat do site (a página principal, com as conversas
 * guardadas, o estudo, o xadrez...). Aqui ficam o criador de site, a chave e os ajustes. */
(function () {
  'use strict';

  // v0.74.0: hospedado de verdade (o GitHub Pages não deixa mandar o cabeçalho frame-ancestors): o app não roda dentro
  // da página de outro site, que poderia enganar os seus toques
  if (window.top !== window.self) {
    document.body.replaceChildren();
    const p = document.createElement('p');
    p.textContent = 'Por segurança, o Gemini Code Web só abre direto no endereço dele, nunca dentro de outro site.';
    const a = document.createElement('a');
    a.href = location.href;
    a.target = '_top';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Abrir direto';
    document.body.append(p, a);
    return;
  }

  const W = window.GeminiWeb;
  const Seg = window.GeminiSeguranca;
  const Mel = window.GeminiMelhorar;
  const MN = window.GeminiModelos; // v0.107.0: os modelos de resposta da chave, com o nome para a pessoa
  const Sg = window.GeminiSegredos; // v0.75.0: reconhecer uma chave colada (a string do MongoDB, um token)
  const G = window.GeminiSite;
  // v0.88.0: o motor da versão web (web-base.js): o cofre, os dados cifrados, os ajustes, os modelos, o gerar e a trava
  const B = window.GeminiWebBase;
  const { cofre, dados } = B;
  const $ = (id) => document.getElementById(id);
  // v0.83.0: uma frase de erro com a primeira letra maiúscula e o ponto final (as do núcleo de erros já vêm com ponto)
  const frase = (t) => { const s = String(t || '').trim(); const c = s.charAt(0).toUpperCase() + s.slice(1); return /[.!?)…]$/.test(c) ? c : `${c}.`; };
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

  // ---------------------------------------------------------------------------
  // Os ajustes (guardados pelo motor; aqui, só a tela). `aj()` lê sempre o valor de agora.
  // ---------------------------------------------------------------------------
  const aj = () => B.ajustes();
  function mostrarAjustes() {
    const a = aj();
    for (const r of document.querySelectorAll('input[name="seguranca"]')) r.checked = r.value === a.seguranca;
    $('filtro').checked = a.filtro;
    $('site-ultra').checked = a.siteUltra;
    for (const r of document.querySelectorAll('input[name="tamanho"]')) r.checked = r.value === a.tamanho;
    for (const r of document.querySelectorAll('input[name="pesquisa"]')) r.checked = r.value === a.pesquisa;
    $('melhorar').checked = a.melhorar;
    $('continuo').checked = a.continuo;
  }
  /** Muda e guarda (sem conseguir guardar, vale nesta página). Mexer no Ultra, no contínuo ou no modelo traz de volta os modelos de lado. */
  async function mudarAjustes(parcial) {
    await B.mudarAjustes(parcial);
    mostrarAjustes();
  }

  // ---------------------------------------------------------------------------
  // Os modelos que a chave enxerga (o motor lê a lista do Google e guarda por 1 dia)
  // ---------------------------------------------------------------------------
  const NO_CHAT = 'No chat e no modo voz, quem responde também pode ser de outra IA: toque no nome do modelo, no topo do chat.';
  function mostrarModelos() {
    const escolha = B.escolhaAtual();
    if (!escolha) { $('modelos-estado').textContent = NO_CHAT; return; }
    const a = aj();
    const opcao = (valor, texto) => { const o = criar('option', '', texto); o.value = valor; return o; };
    // v0.107.0: todos os que respondem uma conversa (os Gemini, os Gemma, os LearnLM); a lista que uma versão antiga
    // guardou só tem os nomes dos Gemini
    const modelos = Array.isArray(escolha.resposta) && escolha.resposta.length ? escolha.resposta : escolha.todos.map((id) => ({ id, nome: MN.nomeLegivel(id) }));
    for (const [id, atual, auto] of [['modelo-normal', a.modeloNormal, escolha.normal], ['modelo-ultra', a.modeloUltra, escolha.ultra]]) {
      const sel = $(id);
      sel.replaceChildren(opcao('', `Automático (${MN.nomeLegivel(auto)})`), ...modelos.map((m) => opcao(m.id, m.nome)));
      // o que está valendo aparece sempre: o de outra IA (escolhido no chat para o Ultra) ou um que saiu da lista da chave
      if (atual && !modelos.some((m) => m.id === atual)) {
        const e = MN.lerEscolha(atual, () => true);
        sel.append(opcao(atual, e && e.ia !== 'gemini' ? `${e.modelo ? MN.nomeLegivel(e.modelo) : 'O de sempre'} (de outra IA, escolhido no chat)` : `${MN.nomeLegivel(atual)} (fora da lista da sua chave)`));
      }
      sel.value = atual;
    }
    $('modelos-estado').textContent = `${modelos.length ? `A sua chave do Gemini tem ${modelos.length} ${modelos.length === 1 ? 'modelo' : 'modelos'} de resposta.` : 'Ainda não deu para ler a lista de modelos da sua chave.'} ${NO_CHAT}`;
  }

  let parador = null;
  // v0.75.0: uma chave dentro da descrição ou do código do site (um site de uma página é público)
  const rotulosDe = (achados) => [...new Set(achados.map((a) => a.rotulo))].join(', ');
  const chavesEm = (texto) => (Sg ? Sg.acharSegredos(String(texto || '').slice(0, 200000)) : []);
  function ocupado(sim) {
    $('btn-criar-site').disabled = sim;
    $('btn-site-parar').hidden = !sim;
  }

  // ---------------------------------------------------------------------------
  // O criador de site
  // ---------------------------------------------------------------------------
  const SISTEMA_SITE = `${W.REGRAS_DO_CRIADOR} ${Seg.REGRAS}`;
  let versoes = []; // os HTML, do primeiro ao atual
  let pendenteSite = null; // { base, parcial, ultra }
  function estadoDoSite(texto) { $('site-estado').hidden = !texto; $('site-estado').textContent = texto || ''; }
  const VEZES_DA_PREVIA = 3;
  let pararPrevia = () => {};
  function mostrarPrevia(html, vez = 1) {
    pararPrevia();
    const antigo = $('site-previa');
    const novo = antigo.cloneNode(false); // um documento novo a cada versão (nada da anterior fica rodando)
    const entregar = () => { if (novo.contentWindow) novo.contentWindow.postMessage({ tipo: 'gc-previa', html }, '*'); };
    const aoOuvir = (e) => { if (novo.contentWindow && e.source === novo.contentWindow && e.data && e.data.tipo === 'gc-previa-pronta') { pararPrevia(); entregar(); } };
    // v0.107.0: um arquivo da prévia que se perdeu (a rede piscou) a deixava em branco para sempre: o quadro abre de novo
    const prazo = setTimeout(() => {
      pararPrevia();
      if (vez < VEZES_DA_PREVIA) mostrarPrevia(html, vez + 1);
      else status('A prévia não abriu (confira a internet). O site está pronto: dá para baixar ou copiar o código.', true);
    }, 4000 * vez);
    pararPrevia = () => { clearTimeout(prazo); window.removeEventListener('message', aoOuvir); pararPrevia = () => {}; };
    window.addEventListener('message', aoOuvir);
    novo.addEventListener('load', entregar, { once: true });
    novo.src = '/previa'; // v0.88.0: o endereço sem ".html" (a Vercel, o Netlify, o Cloudflare e o GitHub Pages servem assim)
    antigo.replaceWith(novo);
  }
  function mostrarSite() {
    const html = versoes[versoes.length - 1];
    $('site-resultado').hidden = !html;
    $('ideias').hidden = Boolean(html);
    if (!html) return;
    $('site-versao').textContent = `Versão ${versoes.length} · ${Math.max(1, Math.round(html.length / 1024))} KB`;
    // v0.75.0: uma chave dentro do código fica pública com o site (quem abrir, vê): avisa e pergunta antes de baixar
    const achados = chavesEm(html);
    $('site-chave').hidden = !achados.length;
    $('site-chave').textContent = achados.length
      ? `⚠\ufe0f O código do site tem ${achados.length > 1 ? 'chaves' : 'uma chave'} dentro (${rotulosDe(achados)}): quem abrir o site vê. Peça "tire a chave do código" antes de publicar.`
      : '';
    $('site-desfazer').hidden = versoes.length < 2;
    mostrarPrevia(html);
  }
  function mostrarSiteMelhorado(texto) {
    $('site-melhorado').hidden = !texto;
    $('site-melhorado-texto').textContent = texto || '';
  }
  async function gerarSite({ base, ultra, continuar = false }) {
    const parcial = continuar && pendenteSite ? pendenteSite.parcial : '';
    pendenteSite = null;
    $('site-caixa-continuar').hidden = true;
    parador = new AbortController();
    ocupado(true);
    let recebidos = parcial.length;
    estadoDoSite(ultra ? 'Ultra: pensando no site…' : 'Pensando no site…');
    const r = await B.gerar({
      base, sistema: SISTEMA_SITE, ultra, filtrar: false, sinal: parador.signal, parcial,
      aoVisivel: (v) => { recebidos += v.length; estadoDoSite(`Escrevendo o site… ${Math.max(1, Math.round(recebidos / 1024))} KB`); },
      aoEstado: estadoDoSite,
    });
    parador = null;
    ocupado(false);
    if (travada) { estadoDoSite(''); return; }
    if (r.trancado) { await B.trancar({ todas: false }); return; }
    if (r.semChave || r.chaveRuim) mostrarSemChave(true);
    if (r.erro && r.pendente) {
      pendenteSite = { base, parcial: r.texto, ultra };
      $('site-erro').textContent = `Parou. ${frase(r.erro)}`;
      $('site-caixa-continuar').hidden = false;
      estadoDoSite('');
      return;
    }
    if (r.parado) { estadoDoSite('Parado.'); return; }
    if (r.erro) { estadoDoSite(''); status(frase(r.erro), true); return; }
    const html = W.extrairHtml(Seg.semMarcaEncerrar(r.texto));
    if (!html) { estadoDoSite('Não veio um site: tente descrever de outro jeito.'); return; }
    versoes.push(html);
    if (versoes.length > 20) versoes.shift();
    await dados.guardar('site', versoes).catch(() => {});
    estadoDoSite(r.aviso || 'Pronto. Veja a prévia, peça mudanças ou baixe.');
    mostrarSite();
  }
  /** O pedido do site melhorado antes (o mesmo "Melhorar o pedido" da conversa). */
  async function pedidoDoSite(texto) {
    if (!aj().melhorar || !Mel.precisaMelhorar(texto)) { mostrarSiteMelhorado(''); return texto; }
    parador = new AbortController();
    ocupado(true);
    estadoDoSite('✨ Melhorando o seu pedido…');
    const m = await B.melhorarPedido(texto, parador.signal);
    parador = null;
    ocupado(false);
    estadoDoSite('');
    if (travada) return null;
    mostrarSiteMelhorado(m.melhorado || '');
    if (m.parado) return null;
    return m.melhorado ? Mel.juntar(texto, m.melhorado) : texto;
  }
  /** v0.75.0: a descrição do site com uma chave: um site de uma página é público, então a chave sai (ou nada vai). */
  function semChaveNoPedido(texto) {
    const achados = chavesEm(texto);
    if (!achados.length) return texto;
    const ok = window.confirm(`A descrição parece ter ${achados.length > 1 ? 'chaves' : 'uma chave'} (${rotulosDe(achados)}). Um site de uma página é público: a chave não pode ir para o código. Tirar a chave e continuar?`);
    return ok ? Sg.tirarDoTexto(texto, achados) : null;
  }
  // v0.113.0: uma ideia pronta vai para o campo, no lugar de outra ideia; o que a pessoa escreveu fica, com a ideia embaixo
  const ideias = [...document.querySelectorAll('#ideias [data-pedido]')];
  for (const b of ideias) {
    b.addEventListener('click', () => {
      const campo = $('site-pedido');
      const escrito = campo.value.trim();
      const eraIdeia = ideias.some((x) => x.dataset.pedido === escrito);
      campo.value = !escrito || eraIdeia ? b.dataset.pedido : `${escrito}\n${b.dataset.pedido}`.slice(0, campo.maxLength);
      campo.focus();
      status('Mude o que quiser na descrição e toque em "Criar o site".');
    });
  }
  const chaveNoSiteOk = (html) => !chavesEm(html).length || window.confirm('O código do site tem uma chave dentro: quem abrir o site vê. Continuar mesmo assim?');
  $('form-site').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const escrito = $('site-pedido').value.trim();
    if (!escrito || parador) { if (!escrito) status('Descreva o site que você quer.', true); return; }
    const pedido = semChaveNoPedido(escrito);
    if (pedido === null) { status('Nada foi enviado: tire a chave da descrição.'); return; }
    if (pedido !== escrito) $('site-pedido').value = pedido;
    // v0.107.0: num aparelho lento, o pedido espera os ajustes e os sites guardados abrirem (senão iria com os ajustes de
    // fábrica, e o que estava guardado apagaria da tela o site recém-criado)
    ocupado(true);
    estadoDoSite('Abrindo…');
    await comeco;
    ocupado(false);
    if (travada || parador) return;
    const final = await pedidoDoSite(pedido);
    if (final === null) { estadoDoSite('Parado.'); return; }
    gerarSite({ base: [{ role: 'user', parts: [{ text: final }] }], ultra: $('site-ultra').checked });
  });
  $('form-mudar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const escrita = $('site-mudanca').value.trim();
    const atual = versoes[versoes.length - 1];
    if (!escrita || !atual || parador) return;
    const mudanca = semChaveNoPedido(escrita);
    if (mudanca === null) { status('Nada foi enviado: tire a chave do pedido.'); return; }
    $('site-mudanca').value = '';
    const final = await pedidoDoSite(mudanca);
    if (final === null) { estadoDoSite('Parado.'); return; }
    gerarSite({ base: [{ role: 'user', parts: [{ text: W.pedidoDeMudanca(atual, final) }] }], ultra: $('site-ultra').checked });
  });
  $('btn-site-continuar').addEventListener('click', () => { if (pendenteSite && !parador) gerarSite({ base: pendenteSite.base, ultra: pendenteSite.ultra, continuar: true }); });
  $('btn-site-parar').addEventListener('click', () => { if (parador) parador.abort(); });
  $('site-ultra').addEventListener('change', () => { mudarAjustes({ siteUltra: $('site-ultra').checked }); });
  $('site-baixar').addEventListener('click', () => {
    const html = versoes[versoes.length - 1];
    if (!html || !chaveNoSiteOk(html)) return;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const a = criar('a');
    a.href = url;
    a.download = 'index.html';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status('Baixado: index.html (abra no navegador ou publique de graça no Netlify Drop ou no GitHub Pages).');
  });
  $('site-copiar').addEventListener('click', () => { const html = versoes[versoes.length - 1]; if (html && chaveNoSiteOk(html)) { G.copiarTexto(html); status('Código copiado.'); } });
  $('site-desfazer').addEventListener('click', () => { if (versoes.length > 1) { versoes.pop(); dados.guardar('site', versoes).catch(() => {}); mostrarSite(); status('Voltei à versão anterior.'); } });
  $('site-tela').addEventListener('click', () => { const f = $('site-previa'); if (f.requestFullscreen) f.requestFullscreen().catch(() => status('O navegador não deixou abrir em tela cheia.', true)); });

  // ---------------------------------------------------------------------------
  // A aba da chave (só de escrita: depois de guardada, não aparece mais) e a senha do app
  // ---------------------------------------------------------------------------
  function mostrarSemChave(sem) { $('sem-chave').hidden = !sem; }
  async function mostrarEstadoDaChave() {
    let e;
    try { e = await cofre.estado(); } catch (err) { $('chave-estado').textContent = `Não dá para guardar a chave neste navegador: ${err.message}.`; mostrarSemChave(true); return; }
    $('chave-estado').textContent = e.guardada ? `Chave guardada neste aparelho desde ${new Date(e.desde).toLocaleDateString('pt-BR')}. Ela não aparece mais, nem para você.` : 'Nenhuma chave guardada.';
    $('btn-apagar-chave').hidden = !e.guardada;
    mostrarSemChave(!e.guardada);
    // a senha do app
    $('senha-estado').textContent = e.comSenha
      ? 'Com senha: a chave e as conversas só abrem depois de digitá-la.'
      : 'Sem senha: tudo fica criptografado com uma chave deste navegador, mas quem abrir este navegador consegue usar.';
    $('campo-senha-atual').hidden = !e.comSenha;
    $('btn-senha').textContent = e.comSenha ? 'Trocar a senha' : 'Pôr a senha';
    $('btn-trancar').hidden = !e.comSenha;
    $('btn-tirar-senha').hidden = !e.comSenha;
  }
  $('btn-guardar-chave').addEventListener('click', async () => {
    const campo = $('chave-nova');
    const t = campo.value.trim();
    campo.value = ''; // sai da tela na hora
    if (!W.CHAVE_OK.test(t)) { status('Formato de chave inválido: confira se você copiou a chave completa do Google AI Studio (começa com AQ. ou AIza), sem espaços ou texto extra.', true); return; }
    $('btn-guardar-chave').disabled = true;
    status('Conferindo a chave com o Google…');
    try {
      // o motor confere com o Google (a lista de modelos) e guarda no cofre; sem internet, guarda sem conferir
      const { conferida } = await B.guardarChave(t);
      mostrarModelos();
      status(conferida ? 'Chave guardada e conferida com o Google. Ela não aparece mais, nem para você.' : 'Chave guardada (não deu para conferir agora: sem internet?). Ela não aparece mais, nem para você.');
    } catch (e) {
      if (e && e.recusada) { $('btn-guardar-chave').disabled = false; status(e.message, true); return; }
      status(`Não guardei: ${e.message}`, true);
    }
    $('btn-guardar-chave').disabled = false;
    mostrarEstadoDaChave();
  });
  $('chave-nova').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); $('btn-guardar-chave').click(); } });
  /** Botões perigosos: o primeiro toque pede confirmação; o segundo (em 5 s) faz. */
  function duploToque(botao, rotuloConfirma, fazer) {
    const original = botao.textContent;
    let armado = 0;
    botao.addEventListener('click', async () => {
      if (Date.now() - armado > 5000) {
        armado = Date.now();
        botao.textContent = rotuloConfirma;
        setTimeout(() => { if (Date.now() - armado >= 5000) botao.textContent = original; }, 5100);
        return;
      }
      armado = 0;
      botao.textContent = original;
      await fazer();
    });
  }
  duploToque($('btn-apagar-chave'), 'Toque de novo para apagar a chave', async () => {
    await cofre.apagarChave().catch(() => {});
    await B.esquecerModelos();
    status('Chave apagada deste aparelho.');
    mostrarEstadoDaChave();
  });
  // pôr ou trocar a senha (os campos esvaziam na hora)
  $('form-senha').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const atual = $('senha-atual').value;
    const nova = $('senha-nova').value;
    const repetir = $('senha-repetir').value;
    for (const id of ['senha-atual', 'senha-nova', 'senha-repetir']) $(id).value = '';
    if (nova !== repetir) { status('As duas senhas novas não são iguais. Nada mudou.', true); return; }
    $('btn-senha').disabled = true;
    status('Criptografando com a senha…');
    try {
      await cofre.definirSenha(nova, { atual });
      B.abriu();
      status('Pronto: agora a chave e as conversas só abrem com a senha do app. Guarde-a bem: não tem como recuperar.');
    } catch (e) {
      status(`Não mudei: ${e.message}.`, true);
    }
    $('btn-senha').disabled = false;
    mostrarEstadoDaChave();
  });
  $('btn-tirar-senha').addEventListener('click', async () => {
    const atual = $('senha-atual').value;
    $('senha-atual').value = '';
    if (!atual) { status('Digite a senha atual (no campo "Senha atual") para tirar a senha.', true); return; }
    try {
      await cofre.tirarSenha(atual);
      status('Senha tirada: tudo continua criptografado, com a chave deste navegador.');
    } catch (e) {
      status(`Não tirei: ${e.message}.`, true);
    }
    mostrarEstadoDaChave();
  });
  // v0.88.0: o Trancar tranca todas as abas (as outras páginas da versão web também, que recarregam trancadas)
  $('btn-trancar').addEventListener('click', () => { if (parador) parador.abort(); B.trancar({ todas: true, motivo: 'Trancado.' }); });

  // ---------------------------------------------------------------------------
  // v0.74.0: a trava (com a senha do app): nada abre antes dela; tranca sozinho depois de 15 minutos sem uso. v0.88.0: a
  // trava é do motor (a mesma em todas as páginas da versão web); aqui, só a tela.
  // ---------------------------------------------------------------------------
  let travada = false;
  function mostrarTrava(sim, motivo = '') {
    $('trava').hidden = !sim;
    document.querySelector('.abas').hidden = sim;
    for (const p of ABAS) $(`aba-${p}`).hidden = sim || p !== abaAtual;
    if (sim) { mostrarSemChave(false); $('trava-erro').textContent = motivo || ''; $('senha-abrir').value = ''; $('senha-abrir').focus(); }
  }
  /** O que estava aberto sai da tela e da memória. */
  function limparTela() {
    if (parador) parador.abort();
    versoes = [];
    pendenteSite = null;
    pararPrevia();
    $('site-caixa-continuar').hidden = true;
    $('site-resultado').hidden = true;
    $('ideias').hidden = false;
    estadoDoSite('');
    mostrarSiteMelhorado('');
  }
  let apagandoAqui = false;
  B.aoMudar((ev) => {
    if (ev.tipo === 'trancado') {
      travada = true;
      limparTela();
      status('');
      mostrarTrava(true, ev.motivo);
    } else if (ev.tipo === 'apagado') {
      travada = false;
      limparTela();
      mostrarAjustes();
      mostrarTrava(false);
      mostrarEstadoDaChave();
      if (!apagandoAqui) status('Tudo foi apagado deste aparelho (em outra aba).');
    }
  });
  $('form-destrancar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const senha = $('senha-abrir').value;
    $('senha-abrir').value = '';
    if (!senha) return;
    $('btn-destrancar').disabled = true;
    $('trava-erro').textContent = 'Abrindo…';
    const r = await B.destrancar(senha);
    if (!r.ok) {
      // cada erro espera mais (até 30 s): adivinhar a senha pela tela fica lento
      $('trava-erro').textContent = `Senha errada. Tente de novo em ${r.espera} s.`;
      setTimeout(() => { $('btn-destrancar').disabled = false; if ($('trava-erro').textContent.startsWith('Senha errada')) $('trava-erro').textContent = 'Senha errada.'; }, r.espera * 1000);
      return;
    }
    travada = false;
    $('btn-destrancar').disabled = false;
    $('trava-erro').textContent = '';
    mostrarTrava(false);
    await carregarTudo();
    status('Aberto.');
  });

  // ---------------------------------------------------------------------------
  // Ajustes e abas
  // ---------------------------------------------------------------------------
  for (const r of document.querySelectorAll('input[name="seguranca"]')) r.addEventListener('change', () => { if (r.checked) { mudarAjustes({ seguranca: r.value }); status('Segurança da conversa: ' + (r.value === 'familia' ? 'família.' : 'padrão.')); } });
  $('filtro').addEventListener('change', () => { mudarAjustes({ filtro: $('filtro').checked }); });
  for (const r of document.querySelectorAll('input[name="tamanho"]')) r.addEventListener('change', () => { if (r.checked) { mudarAjustes({ tamanho: r.value }); status(`Tamanho da resposta: ${r.value === 'normal' ? 'na medida' : r.value}.`); } });
  const NOME_DA_PESQUISA = { on: 'ligada', abertas: 'só as fontes abertas', off: 'desligada' };
  for (const r of document.querySelectorAll('input[name="pesquisa"]')) r.addEventListener('change', () => { if (r.checked) { mudarAjustes({ pesquisa: r.value }); status(`Pesquisa na internet: ${NOME_DA_PESQUISA[r.value]}.`); } });
  $('melhorar').addEventListener('change', () => { const sim = $('melhorar').checked; mudarAjustes({ melhorar: sim }); status(sim ? 'Melhorar o pedido: ligado.' : 'Melhorar o pedido: desligado.'); });
  $('continuo').addEventListener('change', () => { const sim = $('continuo').checked; mudarAjustes({ continuo: sim }); status(sim ? 'Modo contínuo: ligado.' : 'Modo contínuo: desligado.'); });
  $('modelo-normal').addEventListener('change', () => { mudarAjustes({ modeloNormal: $('modelo-normal').value }); });
  $('modelo-ultra').addEventListener('change', () => { mudarAjustes({ modeloUltra: $('modelo-ultra').value }); });
  /**
   * Apaga o cofre e os dados cifrados (o motor avisa esta e as outras abas, que limpam a tela). `tudo` (o "Apagar tudo")
   * também apaga o que as outras páginas da versão web guardam sem o cofre; o "Esqueci a senha" não mexe nesses.
   */
  async function apagarTudo(mensagem, { tudo = false } = {}) {
    apagandoAqui = true;
    try { await B.apagarTudo({ tudo }); } finally { apagandoAqui = false; }
    status(mensagem);
  }
  duploToque($('btn-apagar-tudo'), 'Toque de novo para apagar TUDO deste aparelho', () => apagarTudo('Tudo apagado deste aparelho.', { tudo: true }));
  duploToque($('btn-esqueci'), 'Toque de novo: apaga a chave, as conversas, os sites, os designs e os treinos', () => apagarTudo('Tudo apagado: comece de novo pondo a sua chave na aba Chave.'));
  // v0.88.0: o menu do chat abre direto numa aba (/web#chave, /web#site, /web#ajustes)
  const ABAS = ['site', 'chave', 'ajustes'];
  const abaDoEndereco = () => { const h = location.hash.replace(/^#/, ''); return ABAS.includes(h) ? h : ''; };
  let abaAtual = abaDoEndereco() || 'site';
  function abrirAba(nome) {
    abaAtual = nome;
    for (const b of document.querySelectorAll('.aba')) b.setAttribute('aria-selected', String(b.dataset.aba === nome));
    if (!travada) for (const p of ABAS) $(`aba-${p}`).hidden = p !== nome;
    if (nome === 'ajustes') mostrarModelos();
    if (abaDoEndereco() !== nome) history.replaceState(null, '', `${location.pathname}#${nome}`);
  }
  for (const b of document.querySelectorAll('.aba')) b.addEventListener('click', () => abrirAba(b.dataset.aba));
  window.addEventListener('hashchange', () => { const h = abaDoEndereco(); if (h && h !== abaAtual) abrirAba(h); });
  abrirAba(abaAtual);

  // ---------------------------------------------------------------------------
  // Começar
  // ---------------------------------------------------------------------------
  G.registrarApp({ publicado: true });
  /** Tudo o que o app guarda, aberto (depois da senha, se houver). */
  async function carregarTudo() {
    try {
      await B.carregarAjustes();
      mostrarAjustes();
      const sites = await dados.ler('site');
      versoes = Array.isArray(sites) ? sites.filter((h) => typeof h === 'string' && h.length <= W.MAX_HTML).slice(-20) : [];
      mostrarSite();
      await mostrarEstadoDaChave();
      // a lista de modelos guardada (sem pedir ao Google agora)
      await B.escolhaGuardada();
      mostrarModelos();
    } catch (e) {
      if (e && e.trancado) { travada = true; mostrarTrava(true); return; }
      status(`Não consegui abrir o que estava guardado: ${e && e.message ? e.message : e}.`, true);
    }
  }
  const comeco = (async () => {
    let e;
    try { e = await cofre.estado(); } catch { e = null; }
    if (e && e.trancado) { travada = true; mostrarTrava(true); return; }
    await carregarTudo();
  })().finally(() => G.pronta()); // v0.112.0: até aqui a página espera, para não mostrar uma parte e trocar por outra
})();
