/* versão chat do modo site (v0.49.0): uma conversa por texto, comum — sem esfera nem voz. A mesma API e a mesma
 * segurança da página de voz (src/site/servidor.js); o que vem do modelo entra como texto (Markdown de comum.js).
 * v0.51.0: foto, vídeo e áudio — pelo clipe, arrastando ou colando; o arquivo sobe na hora (com o progresso), aparece
 * na sua mensagem, e o que o agente criar (a foto editada, o vídeo) aparece na resposta, com o botão de baixar.
 * v0.52.0: o pedido da chave do Gemini quando falta (o site só precisa dela) e o modo até terminar (botão no topo):
 * o agente continua sozinho, a página fechada não o para e, ao voltar, a página mostra o andamento.
 * v0.53.0: um site só — o microfone dita a mensagem (e a resposta vem falada), cada resposta tem "Ouvir", o seletor
 * troca de aliado (treinador, central...) sem sair da página, e "Modo voz" abre a esfera com a mesma conversa. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const D = window.DesenhosNucleo; // v0.115.0: os desenhos (e o nome de cada ferramenta do agente)
  // v0.88.0: a versão web (sem o Termux): a mesma página, conversando direto com o Gemini (web-api.js); o que é só do
  // celular (anexos, aliados, o modo até terminar, o modo voz) não aparece
  const WEB = G.modo === 'web';
  // v0.107.0: o que o app do Android pede no endereço: a conversa do widget (#...&c=ID; quem confere o id é o servidor,
  // ou o cofre na versão web), uma conversa nova (#...&nova), um modo (#...&modo=medicina) ou a lista das conversas
  // (#...&painel=conversas; ao abrir a página, estes dois são o G.abertura). Lido antes de lerToken, que limpa o endereço.
  // v0.115.0: chegou alguma coisa de outro app (#...&recebido; "recebido=nao": não coube no aparelho)
  const lerPedidoDoApp = () => ({
    id: (/[#&]c=(c_[a-z0-9]{6,12}_[a-f0-9]{8})(?:&|$)/.exec(location.hash) || [])[1] || '',
    nova: /[#&]nova(?:&|$)/.test(location.hash),
    modo: (/[#&]modo=([a-z]{2,20})(?:&|$)/.exec(location.hash) || [])[1] || '',
    lista: /[#&]painel=conversas(?:&|$)/.test(location.hash),
    recebido: (/[#&]recebido(=nao)?(?:&|$)/.exec(location.hash) || [''])[0].replace(/[#&]$/, '').slice(1),
  });
  const limparEndereco = (p) => { if (p.id || p.nova || p.modo || p.lista || p.recebido) history.replaceState(null, '', location.pathname); };
  const pedidoDoApp = lerPedidoDoApp();
  const token = G.lerToken();
  limparEndereco(pedidoDoApp);
  G.registrarApp(); // v0.59.0: o site como app instalável
  const api = G.criarApi(token);
  const $ = (id) => document.getElementById(id);
  // os desenhos das ações de uma resposta (o som é o mesmo do desenhos-nucleo.js)
  const TRACOS = Object.freeze({
    copiar: 'M10.5 8h8A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 9 18.5v-9A1.5 1.5 0 0 1 10.5 8zM15 8V5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H9',
    ouvir: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.2 9.3a3.8 3.8 0 0 1 0 5.4M17.8 6.7a7.5 7.5 0 0 1 0 10.6',
    compartilhar: G.TRACOS_DA_MIDIA.compartilhar,
    reagir: 'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 1 0-17 0M9 9.8v.6M15 9.8v.6M8.4 14a4.4 4.4 0 0 0 7.2 0',
  });
  const app = $('app');
  const elConversa = $('conversa');
  const elLista = $('mensagens');
  const elVazio = $('vazio');
  const elVazioChave = $('vazio-chave');
  let cartaoDaChave = null; // v0.52.0: o pedido da chave do Gemini, enquanto está na tela
  const elForm = $('form');
  const elTexto = $('texto');
  const elSugestoesComandos = $('sugestoes-comandos');
  const comandosChat = window.GeminiComandosChat;
  const elEnviar = $('btn-enviar');
  const elNova = $('btn-nova');
  const elStatus = $('status');
  const elSubtitulo = $('subtitulo');
  const elAnexos = $('anexos');
  const elArquivo = $('arquivo');
  const elAnexar = $('btn-anexar');
  const elAte = $('btn-ate');
  const elUltra = $('btn-ultra'); // v0.73.0
  const elMelhorar = $('btn-melhorar'); // v0.74.0
  const elEstudo = $('btn-estudo'); // v0.87.0: o modo de estudo (a IA vira um tutor)
  const elFaixaEstudo = $('estudo-faixa');
  const EN = window.EstudoNucleo; // o núcleo do modo de estudo (o mesmo da página /estudo e do servidor)
  const elConselho = $('btn-conselho'); // v0.89.0: o Conselho (cinco conselheiros dizem se a ideia é boa)
  const CN = window.GeminiConselho; // o núcleo do Conselho (o mesmo do servidor e da versão web)
  const BI = window.BichinhoNucleo; // v0.99.0: o núcleo do bichinho (as figurinhas do Tuim e as reações)
  const elMic = $('btn-mic');
  const elDepois = $('btn-depois'); // v0.107.0: mandar quando a resposta terminar
  const elFila = $('fila');
  const elConta = $('conta-letras');
  const elModoVoz = $('btn-modo-voz');
  const elAliadoCaixa = $('aliado-caixa');
  const elSelAliado = $('sel-aliado');
  const elQuem = $('btn-quem'); // v0.107.0: quem responde (o modelo do Normal ou o do Ultra)
  const elQuemNome = $('quem-nome');
  const elQuemRaio = $('quem-raio');
  const elCorrigir = $('btn-corrigir');
  const elResposta = $('sel-resposta'); // v0.107.0: o tamanho das respostas (curta, na medida ou completa)
  const RE = window.GeminiResposta; // v0.107.0: o núcleo da resposta (o que pedir em seguida, os tempos e os tokens)
  // v0.105.0: o modo da conversa (medicina, cyber)
  const elSelModo = $('sel-modo');
  const MODO_GUARDADO = 'gc-modo-chat';
  let modo = '';
  try { const m = sessionStorage.getItem(MODO_GUARDADO); if (m && [...elSelModo.options].some((o) => o.value === m)) modo = m; } catch { /* sem sessionStorage */ }
  // v0.105.0: aberta por um atalho de modo (o app do Android, o app instalado): o modo pedido, se existir na lista
  const modoDaAbertura = G.abertura && G.abertura.modo === 'normal' ? '' : G.abertura && G.abertura.modo;
  if (G.abertura && G.abertura.modo && (modoDaAbertura === '' || [...elSelModo.options].some((o) => o.value === modoDaAbertura))) {
    modo = modoDaAbertura;
    try { if (modo) sessionStorage.setItem(MODO_GUARDADO, modo); else sessionStorage.removeItem(MODO_GUARDADO); } catch { /* só não guarda */ }
  }
  // o pedido do atalho sai da barra (recarregar não liga o modo de novo por cima da escolha da pessoa)
  if (G.abertura && (G.abertura.modo || G.abertura.painel) && /[?&](modo|painel)=/.test(location.search)) { try { history.replaceState(null, '', location.pathname); } catch { /* fica na barra */ } }
  elSelModo.value = modo;
  elSelModo.addEventListener('change', () => {
    modo = elSelModo.value;
    try { if (modo) sessionStorage.setItem(MODO_GUARDADO, modo); else sessionStorage.removeItem(MODO_GUARDADO); } catch { /* só não guarda */ }
    const o = elSelModo.selectedOptions[0];
    anunciar(modo ? `Modo ${o ? o.textContent : modo} ligado: vale a partir da próxima mensagem.` : 'Modo normal.');
  });
  // as sugestões da página (voltam quando a conversa é com o agente geral); na versão web, as que não usam o celular
  const SUGESTOES_PADRAO = Array.from(document.querySelectorAll(`.sugestao:not([${WEB ? 'data-so-celular' : 'data-so-web'}])`), (b) => b.textContent);
  // v0.87.0: com o modo de estudo ligado, as sugestões são de estudo (as do aliado voltam quando ele desliga)
  const SUGESTOES_ESTUDO = [
    'Me explique frações passo a passo',
    'Faça um quiz de 5 perguntas sobre o sistema solar',
    'Crie cartões de revisão de verbos irregulares em inglês',
    'Monte um plano de estudo até a minha prova',
  ];
  let sugestoesBase = SUGESTOES_PADRAO;
  // no PC, Enter envia; no celular, Enter quebra a linha e quem envia é o botão
  const ponteiroFino = Boolean(window.matchMedia && window.matchMedia('(pointer: fine)').matches);

  let ocupado = false;
  let parando = false;
  let esperando = false;
  let estudo = null; // v0.87.0: o modo de estudo ligado: { nivel, materia } (fica lembrado nesta aba)
  const pendentes = new Map(); // perguntas abertas: id -> fechar(texto)

  function criar(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  const anunciar = (texto) => { elStatus.textContent = texto; };
  // v0.108.1: um aviso sobre o que a pessoa tentou fazer no meio da resposta fica à vista por alguns segundos: o
  // andamento ("Melhorando…", "Pensando…") que chega nesse tempo não passa por cima dele
  let avisoAte = 0;
  const avisarNoMeio = (texto) => { avisoAte = performance.now() + 4000; anunciar(texto); };

  // rolagem: acompanha o fim só se a pessoa já estiver lá embaixo (lendo algo mais acima, não puxa a tela)
  // v0.107.0: só deixa de acompanhar quem rola PARA CIMA. O evento de rolagem chega depois: se nesse meio-tempo a
  // resposta crescia (os botões, o tempo, uma foto) ou o teclado abria, a conta dizia "não está no fim" e a tela parava
  let noFim = true;
  let ultimoTopo = 0;
  elConversa.addEventListener('scroll', () => {
    const topo = elConversa.scrollTop;
    if (elConversa.scrollHeight - topo - elConversa.clientHeight < 80) noFim = true; else if (topo < ultimoTopo - 1) noFim = false;
    ultimoTopo = topo;
  }, { passive: true });
  function rolar(forcar) {
    // v0.107.0: sem nenhuma mensagem, o que aparece é o começo (numa tela baixa, "Como posso ajudar?" ficava cortado)
    if (!elVazio.hidden) { elConversa.scrollTop = 0; noFim = true; return; }
    if (forcar || noFim) { elConversa.scrollTop = elConversa.scrollHeight; noFim = true; }
  }
  // v0.107.0: a conversa cresceu ou a área dela encolheu (o teclado do celular abriu): quem está no fim continua no fim
  if (typeof window.ResizeObserver === 'function') {
    const olho = new window.ResizeObserver(() => { if (noFim) rolar(); });
    olho.observe(elConversa);
    olho.observe(elLista);
  }

  const atualizarVazio = () => {
    elVazio.hidden = elLista.childElementCount > 0;
    // o pedido da chave que estava na tela vazia sai com ela: se a chave ainda faltar, ele volta no meio da conversa
    if (elVazio.hidden && cartaoDaChave && elVazioChave.contains(cartaoDaChave)) { elVazioChave.replaceChildren(); cartaoDaChave = null; }
  };
  /** v0.112.0: a tela vazia tem as funções mais usadas à mão. Sem a chave, o pedido dela entra no lugar das sugestões (que
   *  precisam da IA), e os atalhos são os que funcionam sem ela. */
  function arrumarVazio(semChave) {
    G.pronta(); // até aqui ela fica invisível (class="espera"): nada aparece para depois pular
    elVazioChave.hidden = !semChave;
    if (!semChave) elVazioChave.replaceChildren();
    document.querySelector('.sugestoes').hidden = semChave;
    $('atalhos-titulo').textContent = semChave ? 'Já funciona, mesmo sem a chave' : 'Ou vá direto para';
    for (const li of $('atalhos').children) {
      const deOutraVersao = (WEB ? 'soCelular' : 'soWeb') in li.dataset;
      li.hidden = deOutraVersao || li.dataset.quando === (semChave ? 'chave' : 'sem-chave');
    }
  }
  function adicionar(li, forcar) {
    elLista.append(li);
    atualizarVazio();
    rolar(forcar);
    return li;
  }

  const urls = new Set(); // v0.51.0: os blob: das prévias (liberados na conversa nova)
  function cartoes(lista) {
    const caixa = criar('div', 'midias');
    for (const item of lista) caixa.append(G.cartaoMidia(api, item, { urls }));
    return caixa;
  }

  /** A sua mensagem; `midias`: o que você mandou junto (prévia local) ou, ao recarregar, o que o servidor guardou. */
  function msgVoce(texto, midias = []) {
    const li = criar('li', 'msg msg-voce');
    if (midias.length) li.append(cartoes(midias));
    // v0.99.0: a sua figurinha aparece desenhada no balão (o resto vai como texto, sempre: nada vira HTML)
    if (texto) li.append(balaoDaFala(texto));
    return adicionar(li, true);
  }
  /** O balão da sua fala, com as figurinhas desenhadas no meio do texto (só a figurinha, sem balão em volta). */
  function balaoDaFala(texto) {
    const balao = G.textoComFigurinhas(texto);
    const so = balao.childNodes.length === 1 && balao.firstChild.nodeType === 1 && balao.firstChild.className === 'figurinha';
    balao.className = so ? 'balao so-figurinha' : 'balao';
    return balao;
  }
  /** v0.74.0: o pedido melhorado (o que foi junto para a IA), embaixo da sua fala, fechado; ou por que não deu. */
  function mostrarMelhorado(li, texto, motivo = '') {
    if (!li) return;
    const antigo = li.querySelector('.melhorado, .melhorado-falhou');
    if (antigo) antigo.remove();
    if (texto) {
      const d = criar('details', 'melhorado');
      d.append(criar('summary', '', 'Pedido melhorado'), criar('p', '', texto));
      li.append(d);
    } else if (motivo) li.append(criar('p', 'melhorado-falhou', `Não deu para melhorar (${motivo}): foi como você escreveu.`));
  }
  const aviso = (texto, classe = 'msg-aviso') => adicionar(criar('li', `msg ${classe}`, texto));

  /** Uma resposta do agente, escrita conforme chega. */
  function msgAgente() {
    const li = criar('li', 'msg msg-agente');
    const avatar = criar('div', 'avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const corpo = criar('div', 'corpo');
    const ferramentas = criar('div', 'ferramentas');
    ferramentas.hidden = true;
    const digitando = criar('div', 'digitando');
    digitando.setAttribute('aria-hidden', 'true');
    digitando.append(criar('span'), criar('span'), criar('span'));
    const conteudo = criar('div', 'conteudo md');
    const midias = criar('div', 'midias');
    midias.hidden = true;
    const seguindo = criar('p', 'seguindo'); // v0.52.0: "continuando sozinho (2)"
    seguindo.hidden = true;
    const acoes = criar('div', 'acoes-msg');
    acoes.hidden = true;
    // v0.113.0: cada ação com o desenho dela; no celular, só o desenho (o nome continua para quem ouve a tela)
    const acao = (classe, traco, nome) => {
      const b = criar('button', `acao${classe}`);
      b.type = 'button';
      b.title = nome;
      b.append(G.icone(traco), criar('span', 'rotulo', nome));
      return b;
    };
    const copiar = acao('', TRACOS.copiar, 'Copiar resposta');
    acoes.append(copiar);
    // v0.115.0: mandar a resposta para outro app (WhatsApp, e-mail...), onde o aparelho tem isso
    const compartilhar = G.podeCompartilhar() ? acao('', TRACOS.compartilhar, 'Compartilhar') : null;
    if (compartilhar) acoes.append(compartilhar);
    // v0.53.0: ouvir a resposta em voz alta (a síntese do navegador)
    const ouvir = G.podeFalar() ? acao(' acao-ouvir', TRACOS.ouvir, 'Ouvir') : null;
    if (ouvir) {
      ouvir.setAttribute('aria-pressed', 'false');
      acoes.append(ouvir);
    }
    // v0.99.0: reagir à resposta (como no WhatsApp): o emoji fica embaixo dela, guardado só neste navegador
    const reagir = acao(' acao-reagir', TRACOS.reagir, 'Reagir');
    reagir.setAttribute('aria-haspopup', 'dialog');
    if (BI) acoes.append(reagir);
    // quanto demorou (a 1ª palavra e o total, v0.105.0); aberto, quem respondeu e os tokens
    const tempo = criar('details', 'tempo');
    const tempoTitulo = criar('summary', 'acao tempo-msg');
    const tempoDetalhe = criar('div', 'tempo-detalhe');
    tempo.hidden = true;
    tempo.append(tempoTitulo, tempoDetalhe);
    acoes.append(tempo);
    const reacoes = criar('div', 'reacoes');
    reacoes.hidden = true;
    corpo.append(ferramentas, digitando, conteudo, midias, seguindo, acoes, reacoes);
    li.append(avatar, corpo);
    li.setAttribute('aria-busy', 'true');
    adicionar(li, true);

    let texto = '';
    let separar = false;
    let agendado = false;
    const usadas = new Set();
    // v0.89.0: o andamento do conselho (um item por conselheiro, e o relator); sai quando o veredito chega (a tabela
    // dele mostra tudo). Só ids e nomes da lista do núcleo da página: o servidor manda, a página confere de novo.
    let andamento = null;
    const itemDoConselho = (id, nome, emoji, estado) => {
      const item = criar('li');
      item.dataset.id = id;
      item.dataset.estado = 'avaliando';
      const e = criar('span', 'c-emoji', emoji);
      e.setAttribute('aria-hidden', 'true');
      item.append(e, criar('span', 'c-nome', nome), criar('span', 'c-estado', estado));
      return item;
    };
    // v0.107.0: só o fim da resposta é lido e desenhado de novo a cada pedaço (antes era a resposta inteira)
    const desenhista = G.criarDesenhista(conteudo, document);
    let terminou = false;
    const desenhar = () => {
      agendado = false;
      if (terminou) desenhista.terminar(texto); else desenhista.atualizar(texto);
      rolar();
    };
    copiar.addEventListener('click', () => G.copiarResposta(texto, conteudo, copiar));
    if (compartilhar) compartilhar.addEventListener('click', () => { G.compartilhar({ texto: G.textoDaResposta(texto) }).catch((e) => avisarNaBandeja(e.message)); });
    if (ouvir) ouvir.addEventListener('click', () => falarResposta(texto, ouvir));
    reagir.addEventListener('click', () => { escolherReacao(li); });
    return {
      li,
      /** v0.107.0: esta resposta já está sendo lida (desde a primeira frase): o "Ouvir" dela é o "Parar de ouvir". */
      marcarFalando() { marcarBotaoDaFala(ouvir); },
      ferramenta(nome) {
        if (texto) separar = true; // o que o agente escrever depois da ferramenta é outro parágrafo
        const n = String(nome);
        if (usadas.has(n)) return;
        usadas.add(n);
        ferramentas.hidden = false;
        const f = D.daFerramenta(n); // v0.115.0: "Criar imagem", e não "criar_imagem" (o nome de verdade fica na dica)
        const etiqueta = criar('span', 'ferramenta');
        etiqueta.title = n;
        etiqueta.append(D.svg(f.desenho, document), criar('span', '', f.nome));
        ferramentas.append(etiqueta);
        rolar();
      },
      /** v0.51.0: um arquivo que o agente criou (foto editada, vídeo, capa, áudio). */
      midia(item) {
        midias.hidden = false;
        midias.append(G.cartaoMidia(api, item, { urls }));
        rolar();
      },
      parcial(t) {
        if (!t) return;
        if (separar) { texto += '\n\n'; separar = false; }
        texto += t;
        digitando.hidden = true;
        if (!agendado) { agendado = true; requestAnimationFrame(desenhar); }
      },
      /** v0.52.0: o texto inteiro de uma vez (o andamento visto ao voltar para a página). */
      substituir(t) {
        if (t === texto) return;
        texto = String(t || '');
        digitando.hidden = Boolean(texto);
        if (!agendado) { agendado = true; requestAnimationFrame(desenhar); }
      },
      /** v0.89.0: o andamento do conselho: o começo (os conselheiros), cada opinião que chega (a nota) e o relator. */
      conselho(ev) {
        if (!CN || !ev || typeof ev !== 'object') return;
        const tem = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(CN.POR_ID, id);
        if (ev.etapa === 'inicio') {
          if (andamento) return;
          andamento = criar('ul', 'conselho-andamento');
          andamento.setAttribute('aria-label', 'Andamento do conselho');
          for (const c of CN.CONSELHEIROS) andamento.append(itemDoConselho(c.id, c.nome, c.emoji, 'avaliando…'));
          digitando.hidden = true;
          corpo.insertBefore(andamento, conteudo);
          rolar();
          return;
        }
        if (!andamento) return;
        if (ev.etapa === 'conselheiro' && tem(ev.id)) {
          const item = Array.from(andamento.children).find((x) => x.dataset.id === ev.id);
          if (!item) return;
          const estado = ['pronto', 'recusou', 'falhou'].includes(ev.estado) ? ev.estado : 'falhou';
          const nota = estado === 'pronto' && typeof ev.nota === 'number' && Number.isFinite(ev.nota) ? Math.max(0, Math.min(10, ev.nota)) : null;
          item.dataset.estado = estado;
          item.querySelector('.c-estado').textContent = nota !== null ? `nota ${CN.fmt(nota)}` : estado === 'recusou' ? 'recusou avaliar' : 'não respondeu';
        } else if (ev.etapa === 'relator' && !andamento.querySelector('[data-id="relator"]')) {
          andamento.append(itemDoConselho('relator', 'Relator', '\u2696\uFE0F', 'juntando as opiniões no veredito…'));
        }
        rolar();
      },
      /** v0.90.0: um bloco no fim da resposta, antes de "Copiar resposta" (o "Avaliar de novo" do conselho). */
      anexar(el) { corpo.insertBefore(el, acoes); rolar(); },
      /** v0.107.0: o que pedir em seguida, embaixo dos botões da resposta. */
      seguir(el) { acoes.after(el); rolar(); },
      /** v0.107.0: o que ela aprendeu com esta conversa: o último bloco da resposta. */
      embaixo(el) { corpo.append(el); rolar(); },
      /** Quanto esta resposta demorou (as marcas da página) e, com um toque, quem respondeu e os tokens. */
      demorou({ inicio, primeira, fim, uso = null }) {
        const t = RE.tempoDaResposta({ inicio, primeira, fim });
        if (!t || !texto) return;
        // no celular, só o total: a linha das ações cabe numa só (a 1ª palavra está nos detalhes)
        const [primeiraParte, total] = t.split(' · ');
        tempoTitulo.replaceChildren(...(total ? [criar('span', 'tempo-primeira', `${primeiraParte} · `), criar('span', '', total)] : [criar('span', '', t)]));
        tempoTitulo.title = 'Quanto demorou esta resposta (toque para ver quem respondeu e os tokens)';
        const linhas = RE.detalhes(uso);
        tempoDetalhe.replaceChildren(...(linhas.length ? linhas : ['Quem respondeu não informou os tokens.']).map((l) => criar('p', '', l)));
        if (total) tempoDetalhe.prepend(criar('p', 'tempo-so-aqui', `${primeiraParte}.`));
        tempo.hidden = false;
      },
      /** v0.52.0: modo até terminar — ele parou sem terminar e segue sozinho. */
      continuando(n) {
        seguindo.hidden = false;
        seguindo.textContent = `Ainda não terminou: continuando sozinho (${n})…`;
        rolar();
      },
      /** Fim: o texto final (quando nada chegou aos pedaços), uma nota (parada), um erro ou o selo do modo até terminar. */
      fim({ final = '', nota = '', erro = '', selo = '' } = {}) {
        if (!texto && final) texto = final;
        if (andamento && texto) { andamento.remove(); andamento = null; }
        digitando.hidden = true;
        seguindo.hidden = true;
        terminou = true;
        desenhar();
        if (selo) corpo.insertBefore(criar('p', selo.startsWith('✓') ? 'selo selo-ok' : 'selo', selo), acoes);
        if (nota) corpo.insertBefore(criar('p', 'nota-msg', nota), acoes);
        if (erro) corpo.insertBefore(criar('p', 'erro-msg', erro), acoes);
        acoes.hidden = !texto;
        rolar();
        li.setAttribute('aria-busy', 'false');
        if (!texto && !nota && !erro && !usadas.size && midias.hidden) li.remove();
        atualizarVazio();
      },
    };
  }

  /** Pedido de permissão de uma ferramenta, no meio da conversa. Sem resposta em 2 min, o agente conta "não". */
  function cartaoPergunta(ev) {
    const li = criar('li', 'msg msg-pergunta');
    const cartao = criar('div', 'cartao');
    cartao.setAttribute('role', 'group');
    cartao.setAttribute('aria-label', 'Pedido de permissão');
    const botoes = criar('div', 'cartao-botoes');
    const sim = criar('button', 'botao botao-primario', 'Permitir');
    const nao = criar('button', 'botao', 'Não permitir');
    // v0.115.0: "sempre" virou um botão (só na pergunta que aceita), e o campo de escrever só aparece quando a pergunta pede
    // outra coisa (o número de um contato da lista)
    const pergunta = G.lerPergunta(ev.texto);
    const sempre = pergunta.sempre ? criar('button', 'botao', 'Permitir sempre') : null;
    for (const b of [sim, nao, sempre]) if (b) { b.type = 'button'; botoes.append(b); }
    const outra = criar('form', 'cartao-outra');
    const campo = criar('input');
    campo.type = 'text';
    campo.maxLength = 200;
    campo.placeholder = 'Outra resposta';
    campo.setAttribute('aria-label', 'Outra resposta');
    const botaoOutra = criar('button', 'botao', 'Responder');
    botaoOutra.type = 'submit';
    outra.append(campo, botaoOutra);
    const estado = criar('p', 'cartao-estado');
    estado.hidden = true;
    // v0.101.0 (versão web): as fotos que a imagem nova vai usar, para a pessoa ver qual foto vai (cada uma pela
    // /api/midia, só as que ela mesma mandou nesta conversa)
    const fotos = (Array.isArray(ev.midias) ? ev.midias : []).filter((m) => m && typeof m.id === 'string' && typeof m.nome === 'string' && m.midia === 'imagem').slice(0, 3)
      .map((m) => ({ id: m.id, nome: m.nome, midia: 'imagem', tamanho: Number.isSafeInteger(m.tamanho) && m.tamanho > 0 ? m.tamanho : 0 }));
    const titulo = criar('p', 'cartao-titulo');
    titulo.append(D.ladrilho('cadeado', document), criar('span', '', 'O agente pede a sua permissão'));
    const oQue = criar('pre', 'cartao-texto', pergunta.texto);
    if (ev.prosa === true) oQue.classList.add('cartao-prosa'); // uma frase; um comando fica na letra de máquina, em que "l" e "I" não se confundem
    cartao.append(titulo, oQue, ...(fotos.length ? [cartoes(fotos)] : []), botoes, ...(pergunta.campo ? [outra] : []), estado);
    li.append(cartao);
    adicionar(li, true);

    const fechar = (texto) => {
      if (!pendentes.delete(ev.id)) return;
      botoes.remove();
      outra.remove();
      estado.textContent = texto;
      estado.hidden = false;
    };
    const responder = async (resposta, texto) => {
      fechar(texto);
      try {
        const r = await api('/api/confirmar', { id: ev.id, resposta });
        if (!r.ok) estado.textContent = 'Essa pergunta já tinha expirado: contou como "não".';
      } catch { estado.textContent = 'Sem conexão com o agente: contou como "não".'; }
      if (ponteiroFino) elTexto.focus({ preventScroll: true });
    };
    sim.addEventListener('click', () => responder('s', 'Você permitiu.'));
    if (sempre) sempre.addEventListener('click', () => responder('sempre', 'Você permitiu, e não pergunto isto de novo.'));
    nao.addEventListener('click', () => responder('n', 'Você não permitiu.'));
    outra.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = campo.value.trim() || 'n';
      responder(r, `Você respondeu: ${r}`);
    });
    pendentes.set(ev.id, fechar);
    anunciar('O agente pede a sua permissão.');
    if (ponteiroFino) sim.focus({ preventScroll: true });
  }
  const fecharPerguntas = (texto) => { for (const fechar of [...pendentes.values()]) fechar(texto); };

  // v0.76.0 (v0.77.0: várias de uma vez): a IA pede chaves do projeto (pedir_segredo). Um campo de senha por chave; os
  // valores vão só para o servidor (/api/segredo), que confere tudo e guarda no cofre. A IA nunca vê os valores.
  // Enquanto a pessoa cola, a dica diz o que o valor parece (MongoDB, Stripe...) e o que está errado (o <db_password>
  // do Atlas), sem mostrar o valor; um valor errado segura o envio e fica no campo para a pessoa trocar.
  function cartaoSegredo(ev) {
    if (pendentes.has(ev.id)) return;
    const chaves = Array.isArray(ev.chaves) && ev.chaves.length ? ev.chaves : [{ nome: ev.nome, motivo: ev.motivo }];
    const uma = chaves.length === 1;
    const li = criar('li', 'msg msg-pergunta');
    const cartao = criar('div', 'cartao cartao-segredo');
    cartao.setAttribute('role', 'group');
    cartao.setAttribute('aria-label', uma ? 'A IA pede uma chave' : `A IA pede ${chaves.length} chaves`);
    const titulo = criar('p', 'cartao-titulo');
    if (uma) titulo.append(document.createTextNode('A IA pede uma chave para o projeto: '), criar('code', '', chaves[0].nome));
    else titulo.textContent = `A IA pede ${chaves.length} chaves para o projeto (deixe vazia a que você não tiver agora)`;
    const form = criar('form', 'cartao-segredo-form');
    form.autocomplete = 'off';
    // o mesmo motivo para todas ("todas": true): uma vez só, embaixo do título
    const motivoComum = !uma && chaves[0].motivo && chaves.every((c) => c.motivo === chaves[0].motivo) ? chaves[0].motivo : '';
    const campos = [];
    for (const c of chaves) {
      const bloco = criar('div', 'segredo-campo');
      const campo = criar('input');
      campo.type = 'password';
      campo.maxLength = 16384;
      campo.autocomplete = 'off';
      campo.spellcheck = false;
      campo.id = `segredo-${ev.id}-${campos.length}`;
      campo.placeholder = uma ? 'Cole a chave aqui' : `Cole ${c.nome}`;
      const rotulo = criar('label', 'segredo-rotulo');
      rotulo.htmlFor = campo.id;
      rotulo.append(criar('code', '', c.nome));
      if (c.trocar) rotulo.append(document.createTextNode(' (troca a que está no cofre)'));
      if (!uma || c.trocar) bloco.append(rotulo);
      else campo.setAttribute('aria-label', `O valor de ${c.nome}`);
      if (c.motivo && !motivoComum) bloco.append(criar('p', 'cartao-texto', `Para quê (segundo a IA): ${c.motivo}`));
      if (Array.isArray(c.onde) && c.onde.length) bloco.append(criar('p', 'segredo-onde', `O projeto lê em: ${c.onde.join(', ')}`));
      const dica = criar('p', 'valor-dica');
      dica.hidden = true;
      dica.setAttribute('aria-live', 'polite');
      const mostrarDica = () => {
        const d = G.dicaDoValor(c.nome, campo.value);
        dica.textContent = d.texto;
        dica.dataset.tipo = d.tipo;
        dica.hidden = !d.texto;
        campo.setAttribute('aria-invalid', d.tipo === 'erro' ? 'true' : 'false');
        return d;
      };
      campo.addEventListener('input', mostrarDica);
      bloco.append(campo, dica);
      form.append(bloco);
      campos.push({ nome: c.nome, campo, dica, mostrarDica });
    }
    const guardar = criar('button', 'botao botao-primario', 'Guardar no cofre');
    guardar.type = 'submit';
    const agoraNao = criar('button', 'botao', 'Agora não');
    agoraNao.type = 'button';
    const botoes = criar('div', 'cartao-botoes');
    botoes.append(guardar, agoraNao);
    form.append(botoes);
    const estado = criar('div', 'cartao-estado');
    estado.setAttribute('role', 'status');
    estado.hidden = true;
    const dizer = (linhas) => {
      estado.replaceChildren(...[].concat(linhas).map((l) => criar('p', '', l)));
      estado.hidden = false;
    };
    // o aviso vem antes dos campos: a pessoa lê antes de colar
    cartao.append(titulo, ...(motivoComum ? [criar('p', 'cartao-texto', `Para quê (segundo a IA): ${motivoComum}`)] : []), criar('p', 'cartao-aviso', ev.aviso || ''), form, estado);
    li.append(cartao);
    adicionar(li, true);
    const concluir = (linhas) => {
      for (const x of campos) x.campo.value = '';
      form.remove();
      dizer(linhas);
    };
    const fechar = (texto) => { if (pendentes.delete(ev.id)) concluir(texto); };
    const enviarValores = async (valores) => {
      guardar.disabled = true;
      agoraNao.disabled = true;
      dizer(Object.keys(valores).length ? 'Guardando no cofre…' : 'Avisando a IA…');
      // a resposta é desta vez: o fim da conversa (que fecha as perguntas abertas) não escreve por cima
      pendentes.delete(ev.id);
      try {
        const r = await api('/api/segredo', { id: ev.id, valores });
        const d = await r.json().catch(() => ({}));
        if (r.status === 400) {
          // nada foi guardado: cada campo com problema mostra o motivo; a pessoa cola de novo
          for (const x of campos) {
            if (d.erros && d.erros[x.nome]) { x.dica.textContent = d.erros[x.nome]; x.dica.dataset.tipo = 'erro'; x.dica.hidden = false; }
          }
          dizer(d.erro || 'Não deu para guardar: confira as chaves.');
          guardar.disabled = false;
          agoraNao.disabled = false;
          pendentes.set(ev.id, fechar);
          return;
        }
        concluir(!r.ok ? 'Esse pedido já tinha expirado.' : G.resumoDoSegredo(d));
      } catch { concluir('Sem conexão com o agente.'); }
      if (ponteiroFino) elTexto.focus({ preventScroll: true });
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const valores = {};
      let errado = null;
      for (const x of campos) {
        if (!x.campo.value.trim()) continue;
        const d = x.mostrarDica();
        if (d.tipo === 'erro') { errado = errado || x; continue; }
        valores[x.nome] = x.campo.value;
      }
      if (errado) {
        dizer(uma ? 'Confira a chave: o motivo está embaixo do campo.' : 'Confira as chaves marcadas: o motivo está embaixo de cada uma.');
        errado.campo.focus({ preventScroll: true });
        return;
      }
      if (!Object.keys(valores).length) { dizer(uma ? 'Cole a chave primeiro (ou toque em "Agora não").' : 'Cole pelo menos uma chave (ou toque em "Agora não").'); return; }
      for (const x of campos) x.campo.value = ''; // sai da tela na hora
      enviarValores(valores);
    });
    agoraNao.addEventListener('click', () => enviarValores({}));
    pendentes.set(ev.id, fechar);
    anunciar(uma ? `A IA pede a chave ${chaves[0].nome}.` : `A IA pede ${chaves.length} chaves.`);
    if (ponteiroFino) campos[0].campo.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------------------
  // Enviar, parar, conversa nova
  // ---------------------------------------------------------------------------
  function marcarOcupado(sim) {
    ocupado = sim;
    if (sim) app.dataset.ocupado = 'true'; else delete app.dataset.ocupado;
    if (sim) tirarSeguir();
    elEnviar.setAttribute('aria-label', sim ? 'Parar a resposta (Esc)' : 'Enviar');
    elEnviar.title = sim ? 'Parar a resposta (Esc)' : 'Enviar';
    elNova.disabled = sim;
    elMic.disabled = sim;
    elConselho.disabled = sim || encerrada;
    if (botaoDeNovo) botaoDeNovo.disabled = sim || encerrada;
    elSelAliado.disabled = sim; // trocar de aliado no meio de uma resposta, não
    elQuem.disabled = sim; // nem de modelo
    ajustarDepois();
  }

  // v0.74.0: a IA encerrou esta conversa (foi ofendida): a caixa trava, e só uma conversa nova continua
  const AVISO_ENCERRADA = 'Esta conversa foi encerrada porque a IA foi ofendida. Para continuar, comece uma conversa nova.';
  let encerrada = false;
  let caixaEncerrada = null;
  // v0.90.0: o "Avaliar de novo com as mudanças" do último veredito (só o último: o servidor guarda só a nota dele)
  let botaoDeNovo = null;
  function marcarEncerrada(sim) {
    encerrada = Boolean(sim);
    if (encerrada) tirarSeguir();
    elTexto.disabled = encerrada;
    elCorrigir.disabled = encerrada;
    elAnexar.disabled = encerrada;
    elMic.disabled = encerrada;
    elConselho.disabled = encerrada || ocupado;
    if (botaoDeNovo) botaoDeNovo.disabled = encerrada || ocupado;
    elTexto.placeholder = encerrada ? 'Conversa encerrada: comece uma nova' : placeholderPadrao();
    if (caixaEncerrada) { caixaEncerrada.remove(); caixaEncerrada = null; }
    if (!encerrada) return;
    const li = criar('li', 'msg msg-encerrada');
    li.append(criar('p', '', AVISO_ENCERRADA));
    const b = criar('button', 'botao botao-primario', 'Começar uma conversa nova');
    b.type = 'button';
    b.addEventListener('click', () => elNova.click());
    li.append(b);
    elLista.append(li);
    caixaEncerrada = li;
    rolar(true);
  }

  // Parar de verdade: o servidor para o agente no próximo ponto seguro e conta a pergunta aberta como "não".
  async function parar() {
    if (!ocupado || parando) return;
    parando = true;
    pararDeFalar();
    anunciar('Parando…');
    fecharPerguntas('Parado: contou como "não".');
    try { await api('/api/parar', {}); } catch { /* a conversa termina do mesmo jeito */ }
  }

  // v0.75.0: uma chave colada (a string do MongoDB, um token de API): antes de mandar, a pessoa escolhe guardar no cofre
  // (a IA recebe só o nome: $MONGODB_URI) ou mandar assim. O servidor confere de novo e só aceita com a escolha.
  const dlgSegredo = $('dlg-segredo');
  async function perguntarSegredo(achados) {
    const { valor } = await G.abrirDialogo(dlgSegredo, {
      antes: () => {
        const ul = $('segredo-lista');
        ul.replaceChildren();
        const vistos = new Set();
        for (const a of achados) {
          // v0.88.0: na versão web não há o cofre: a chave sai do texto (o que é cada uma, sem o valor)
          const chave = WEB ? a.rotulo : a.nome;
          if (vistos.has(chave)) continue;
          vistos.add(chave);
          const li = criar('li');
          if (WEB) li.textContent = a.rotulo;
          else li.append(document.createTextNode(`${a.rotulo}: vai como `), criar('code', '', `$${a.nome}`));
          ul.append(li);
        }
      },
    });
    return (WEB ? ['tirar', 'mandar'] : ['guardar', 'mandar']).includes(valor) ? valor : '';
  }
  /** A fala da pessoa com a chave trocada pelo nome (o texto que o servidor mandou) e o aviso do cofre embaixo. */
  function mostrarNoCofre(li, texto, guardados) {
    if (!li) return;
    const balao = li.querySelector('.balao');
    if (balao && texto) balao.textContent = texto;
    const antigo = li.querySelector('.no-cofre');
    if (antigo) antigo.remove();
    const novos = guardados.filter((g) => g.novo).map((g) => g.nome);
    const ja = guardados.filter((g) => !g.novo).map((g) => g.nome);
    const partes = [];
    if (novos.length) partes.push(`Guardado no cofre de segredos (cifrado): ${novos.join(', ')}`);
    if (ja.length) partes.push(`Já estava no cofre: ${ja.join(', ')}`);
    if (partes.length) li.append(criar('p', 'no-cofre', `🔒 ${partes.join('. ')}. A IA recebeu só o nome.`));
  }

  // v0.89.0: `conselho` — o pedido ao conselho (o objetivo e os dois campos, já conferidos): a ideia vai para os cinco
  // conselheiros em vez da conversa de sempre (sem anexos, Ultra, melhorar, modo até terminar nem o modo de estudo).
  // v0.90.0: `deNovo` — a ideia com as mudanças: o servidor mostra a nota de antes ao lado (se ela ainda vale)
  async function enviar(texto, { conselho = null, deNovo = false } = {}) {
    texto = String(texto || '').trim();
    const pedidoAoConselho = conselho && typeof conselho === 'object' ? conselho : null;
    const prontos = pedidoAoConselho ? [] : anexos.filter((a) => a.estado === 'pronto');
    if ((!texto && !prontos.length) || ocupado) return;
    if (encerrada) { anunciar(AVISO_ENCERRADA); return; }
    if (!token) { semChave(); return; }
    if (cartaoDaChave) { anunciar('Cole a chave da API do Gemini primeiro.'); focarChave(); return; }
    let escolhaSegredo = '';
    const S = window.GeminiSegredos;
    const achados = S && texto ? S.acharSegredos(texto) : [];
    if (achados.length) {
      escolhaSegredo = await perguntarSegredo(achados);
      if (!escolhaSegredo) {
        // cancelou: o texto volta para a caixa, para tirar a chave
        if (!elTexto.value) { elTexto.value = texto; ajustarAltura(); }
        anunciar('Nada foi enviado.');
        elTexto.focus();
        return;
      }
    }
    // v0.53.0: a mensagem que veio do microfone ganha a resposta falada
    const responderFalando = falarProxima && !pedidoAoConselho;
    falarProxima = false;
    pararDeFalar();
    const fala = responderFalando ? falarEnquantoChega() : null; // v0.107.0: a voz começa na primeira frase pronta
    marcarOcupado(true);
    // do toque até a primeira palavra e até o fim, medidos aqui (v0.105.0). Uma pergunta no meio espera a pessoa: aí só a
    // primeira palavra conta
    const inicio = performance.now();
    let primeira = null;
    let esperou = false;
    let uso = null;
    // o histórico entra primeiro: se a mensagem fosse antes, ela voltaria junto com o histórico e apareceria duas vezes
    await pronto;
    // com "guardar", a chave já sai da tela agora (o nome certo chega com o evento "segredos"); com "tirar" (a versão
    // web), ela sai do texto que vai
    const textoNaTela = escolhaSegredo === 'guardar' || escolhaSegredo === 'tirar' ? S.tirarDoTexto(texto, achados) : texto;
    const liVoce = msgVoce(pedidoAoConselho ? `${CN.PREFIXO}${textoNaTela}` : textoNaTela, prontos.map((a) => ({ nome: a.nome || a.arquivo.name, midia: a.midia, tamanho: a.tamanho || a.arquivo.size, ...(a.midia === 'documento' ? { id: a.id, sobre: a.sobre } : { url: a.url }) })));
    for (const a of prontos) tirarAnexo(a, { manterPrevia: true }); // a prévia agora é da mensagem
    // v0.99.0: os balões desta resposta (uma pergunta de permissão no meio divide em dois) e a chave dela, que chega
    // quando a conversa é guardada: as reações seguem a resposta, como ela volta ao reabrir (um balão só)
    const doTurno = [];
    let chaveDoTurno = '';
    const balaoDoTurno = () => { const b = msgAgente(); doTurno.push(b.li); if (chaveDoTurno) b.li.dataset.resposta = chaveDoTurno; return b; };
    let atual = balaoDoTurno();
    const segmento = () => { if (!atual) atual = balaoDoTurno(); return atual; };
    // v0.108.0: o último estado anunciado nesta resposta: o mesmo estado de novo (o "Pensando…" do servidor logo depois
    // do daqui) não é anunciado outra vez, e assim não apaga um aviso que veio no meio (como o de esperar para trocar de IA)
    let estadoAnunciado = pedidoAoConselho ? 'Chamando o conselho…' : 'Pensando…';
    anunciar(estadoAnunciado);
    // o resto que a resposta anuncia ("Usando: …", "Pronto: …") troca o estado: o próximo "Pensando…" volta a aparecer
    const anunciarNoFluxo = (t) => { estadoAnunciado = ''; anunciar(t); };
    let final = '';
    let interrompida = false;
    let erro = '';
    let selo = '';
    let podeContinuar = false;
    let mudouPorFora = false; // v0.107.0: o widget do Android também respondeu nesta conversa
    let fechou = false; // v0.74.0: a IA encerrou a conversa nesta resposta (ou ela já estava encerrada)
    // v0.90.0: o que o veredito deixa para avaliar de novo, e a ideia como ela foi (com $NOME no lugar de uma chave)
    let paraDeNovo = null;
    let ideiaDoConselho = pedidoAoConselho ? textoNaTela : '';
    if (caixaContinuar) { caixaContinuar.remove(); caixaContinuar = null; }
    let aprendendo = false; // v0.107.0: ela pode estar anotando o que esta conversa ensinou
    let recebida = false; // v0.107.0: o servidor aceitou a mensagem (antes disso, um erro devolve o texto para a caixa)
    try {
      const corpoDoPedido = pedidoAoConselho
        ? { texto, conselho: pedidoAoConselho, ...(deNovo ? { conselhoDeNovo: true } : {}) }
        : { texto, ...(prontos.length ? { anexos: prontos.map((a) => a.id) } : {}), ...(ateTerminar ? { ateTerminar: true } : {}), ...(ultra ? { ultra: true } : rapido ? { rapido: true } : {}), ...(melhorar ? { melhorar: true } : {}), ...(estudo ? { estudo: { nivel: estudo.nivel, materia: estudo.materia } } : {}), ...(BI ? { figurinhas: true } : {}), ...(modo ? { modo } : {}), ...(temDeFora(texto) ? { deFora: true } : {}) };
      const res = await api('/api/conversa', { ...corpoDoPedido, ...(escolhaSegredo ? { segredos: escolhaSegredo } : {}) });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        if (e.encerrada) fechou = true;
        throw new Error(e.erro || `HTTP ${res.status}`);
      }
      recebida = true;
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') {
          if (primeira === null && typeof ev.texto === 'string' && ev.texto.trim()) primeira = performance.now();
          segmento().parcial(ev.texto);
          if (fala) fala.empurrar(ev.texto);
        } else if (ev.tipo === 'estado') {
          // v0.74.0: antes de pensar, o pedido fica mais claro. v0.88.0: a versão web diz o que está fazendo (o motor do
          // xadrez analisando, o modelo trocado no modo contínuo)
          const novoEstado = typeof ev.texto === 'string' && ev.texto ? ev.texto : ev.estado === 'melhorando' ? 'Melhorando o seu pedido…' : 'Pensando…';
          if (!parando && novoEstado !== estadoAnunciado) { estadoAnunciado = novoEstado; if (performance.now() >= avisoAte) anunciar(novoEstado); }
        } else if (ev.tipo === 'melhorado') {
          mostrarMelhorado(liVoce, String(ev.texto || ''), String(ev.motivo || ''));
          rolar();
        } else if (ev.tipo === 'segredos') {
          mostrarNoCofre(liVoce, String(ev.texto || ''), Array.isArray(ev.guardados) ? ev.guardados.filter((g) => g && typeof g.nome === 'string') : []);
          if (pedidoAoConselho && typeof ev.texto === 'string' && ev.texto.startsWith(CN.PREFIXO)) ideiaDoConselho = ev.texto.slice(CN.PREFIXO.length);
          rolar();
        } else if (ev.tipo === 'ferramenta') {
          segmento().ferramenta(ev.nome);
          if (fala) fala.soltar();
          if (!parando) anunciarNoFluxo(`Usando: ${D.daFerramenta(ev.nome).nome}`);
        } else if (ev.tipo === 'alerta') {
          elLista.insertBefore(criar('li', 'msg msg-alerta', ev.texto), segmento().li);
          anunciarNoFluxo(ev.texto);
        } else if (ev.tipo === 'pergunta') {
          if (parando) continue;
          // o que o agente escreveu até aqui fica acima do pedido; o que vier depois, numa mensagem abaixo
          if (atual) { atual.fim(); atual = null; }
          if (fala) fala.calar(); // a pergunta na tela espera a pessoa: o que faltava dizer fica por escrito
          esperou = true;
          cartaoPergunta(ev);
          avisarFora('Preciso da sua resposta');
        } else if (ev.tipo === 'pergunta-expirou') {
          const f = pendentes.get(ev.id);
          if (f) f('Sem resposta em 2 minutos: contou como "não".');
        } else if (ev.tipo === 'segredo-pedido') {
          // v0.76.0: a IA pede uma chave do projeto
          if (parando) continue;
          if (atual) { atual.fim(); atual = null; }
          if (fala) fala.calar();
          esperou = true;
          cartaoSegredo(ev);
        } else if (ev.tipo === 'segredo-expirou') {
          const f = pendentes.get(ev.id);
          if (f) f('O pedido da chave expirou: contou como "agora não".');
        } else if (ev.tipo === 'midia') {
          segmento().midia(ev);
          anunciarNoFluxo(`Pronto: ${ev.nome}`);
        } else if (ev.tipo === 'abrir') {
          // v0.55.0: o botão para abrir o WhatsApp, o discador...: fica acima do texto que ainda está chegando
          const cartao = G.cartaoAbrir(ev);
          if (cartao) {
            const li = criar('li', 'msg msg-abrir');
            li.append(cartao);
            elLista.insertBefore(li, segmento().li);
            rolar();
            anunciarNoFluxo(`${ev.rotulo}: toque no botão.`);
          }
        } else if (ev.tipo === 'estudo') {
          // v0.87.0: os cartões que o tutor fez (guardar no modo de estudo é escolha da pessoa): acima do texto que chega
          const li = ev.baralho ? cartaoEstudo(ev.baralho) : null;
          if (li) {
            elLista.insertBefore(li, segmento().li);
            rolar();
            anunciarNoFluxo(li.dataset.anuncio);
          }
        } else if (ev.tipo === 'conselho') {
          // v0.89.0: o andamento do conselho (quem já opinou, com a nota; o relator). v0.90.0: no fim, as mudanças e as
          // perguntas do veredito (conferidas de novo pelo núcleo da página)
          if (ev.etapa === 'veredito') paraDeNovo = pedidoAoConselho ? CN.paraAvaliarDeNovo(ev) : null;
          else segmento().conselho(ev);
        } else if (ev.tipo === 'conversa') {
          // v0.65.0: a conversa ficou guardada (a lista do lado ganha ela, ou ela sobe para o topo)
          const nova = !conversaAtual;
          conversaAtual = { id: ev.id, titulo: ev.titulo, ...(typeof ev.versao === 'string' ? { versao: ev.versao } : {}) };
          if (ev.mudou === true) mudouPorFora = true; // v0.107.0: o widget do Android escreveu nela enquanto isso
          if (nova) G.rascunhos.guardar('', ''); // o que está na caixa agora é desta conversa
          guardarRascunho(true);
          atualizarTitulo();
          carregarConversas();
          // v0.99.0: a chave desta resposta (a mesma que ela terá ao reabrir): os balões dela ganham, e a reação feita
          // antes de a resposta terminar é guardada agora
          if (typeof ev.resposta === 'string' && CHAVE_RESPOSTA_OK.test(ev.resposta)) { chaveDoTurno = ev.resposta; chaveNoTurno(doTurno, chaveDoTurno); }
        } else if (ev.tipo === 'fontes') {
          // v0.105.0: as fontes da pesquisa no Google, embaixo da resposta (só links https, o texto pelo textContent)
          const caixa = G.caixaDeFontes(ev);
          if (caixa) { segmento().anexar(caixa); anunciarNoFluxo('Resposta com fontes da internet.'); }
        } else if (ev.tipo === 'continuando') {
          segmento().continuando(ev.n);
          if (!parando) anunciarNoFluxo(`Continuando sozinho (${ev.n})…`);
        } else if (ev.tipo === 'resposta') {
          final = ev.texto || '';
          interrompida = Boolean(ev.interrompido);
          selo = G.seloDoFim(ev.fim);
          if (ev.encerrada) fechou = true;
          uso = ev.uso || null;
          aprendendo = ev.aprendendo === true;
        } else if (ev.tipo === 'erro') {
          erro = ev.texto || 'Erro.';
          podeContinuar = ev.continuar === true; // v0.73.0: o que já foi feito ficou guardado
          if (ev.chave) pedirChave('O Gemini recusou a chave (ou ela falta): cole a sua');
        }
      }
    } catch (e) {
      erro = `Não consegui falar com o agente: ${e.message}`;
    }
    fecharPerguntas(interrompida ? 'Parado: contou como "não".' : 'A conversa terminou: contou como "não".');
    const nota = interrompida ? 'Você parou a resposta.' : '';
    const m = atual || ((final && !interrompida) || nota || erro ? balaoDoTurno() : null);
    if (m) m.fim({ final: interrompida ? '' : final, nota, erro, selo: interrompida ? '' : selo });
    if (m && final && !erro && !interrompida) m.demorou({ inicio, primeira, fim: esperou ? null : performance.now(), uso });
    if (fala && falaViva === fala) {
      if (interrompida || erro) pararDeFalar();
      else {
        fala.fim(final);
        if (m && falaViva === fala) m.marcarFalando(); // ainda falta dizer o fim dela
      }
    }
    // v0.90.0: um veredito novo tira o botão do anterior (a nota de antes passa a ser a deste) e ganha o seu
    if (pedidoAoConselho && final && !interrompida && !erro) {
      tirarDeNovo();
      if (m && paraDeNovo) oferecerDeNovo(m, { ...paraDeNovo, ideia: ideiaDoConselho, pedido: pedidoAoConselho });
    }
    if (erro && podeContinuar && !fechou) mostrarContinuar();
    // v0.107.0: a mensagem não chegou (sem o servidor, um pedido recusado): o que foi escrito volta para a caixa
    if (erro && !recebida && texto && !pedidoAoConselho && !elTexto.value.trim()) escreverNaCaixa(texto);
    parando = false;
    marcarOcupado(false);
    if (fechou) marcarEncerrada(true);
    // v0.107.0: as mensagens do widget entraram antes desta resposta: a página mostra a conversa como ela ficou guardada
    if (mudouPorFora && !erro) await carregar({ substituir: true });
    if (aprendendo && m && !erro && aprender) aprender.depois(m, prontos.length ? '' : texto); // sem esperar: chega depois
    if (m && !erro && !interrompida && !fechou && !pedidoAoConselho && !fila.length) oferecerSeguir(m, final);
    // v0.107.0: o que foi escrito enquanto a IA respondia vai agora, na ordem. Depois de um erro ou de um "Parar" sem o
    // "Mandar agora", nada vai sozinho: volta para a caixa, para a pessoa decidir
    const segue = fila.length > 0 && !fechou && !erro && (!interrompida || mandarAgora);
    mandarAgora = false;
    if (fila.length && !segue) esvaziarFila();
    if (segue) { proximaDaFila(); return; }
    anunciar(fechou ? AVISO_ENCERRADA : erro ? 'Algo deu errado.' : interrompida ? 'Resposta parada.' : 'Resposta pronta.');
    if (!interrompida) avisarFora(erro ? 'A resposta deu erro' : 'A resposta está pronta');
    if (ponteiroFino) elTexto.focus({ preventScroll: true });
  }

  // v0.107.0: embaixo da última resposta, o que dá para pedir com um toque ("Mais detalhes", "Dê um exemplo"...)
  let caixaSeguir = null;
  function tirarSeguir() {
    if (!caixaSeguir) return;
    caixaSeguir.remove();
    caixaSeguir = null;
  }
  function oferecerSeguir(m, resposta) {
    tirarSeguir();
    const pedidos = RE.paraSeguir(resposta);
    if (!pedidos.length || encerrada) return;
    const caixa = criar('div', 'seguir');
    caixa.setAttribute('role', 'group');
    caixa.setAttribute('aria-label', 'Pedir em seguida');
    caixa.append(...pedidos.map((p) => {
      const b = criar('button', 'sugestao seguir-botao', p.rotulo);
      b.type = 'button';
      b.addEventListener('click', () => enviar(p.texto));
      return b;
    }));
    m.seguir(caixa);
    caixaSeguir = caixa;
  }

  // v0.73.0: depois de um erro, o "Continuar" segue de onde o agente parou (o servidor guardou o que já tinha feito)
  let caixaContinuar = null;
  function mostrarContinuar() {
    const li = criar('li', 'msg msg-continuar');
    const b = criar('button', 'botao botao-primario', 'Continuar de onde parou');
    b.type = 'button';
    b.addEventListener('click', () => {
      li.remove();
      caixaContinuar = null;
      enviar('Continue de onde parou.');
    });
    li.append(b);
    elLista.append(li);
    caixaContinuar = li;
    rolar(true);
  }

  function semChave() {
    elLista.replaceChildren();
    aviso('Abra o endereço completo que o terminal mostrou (com #t=...). A chave muda a cada vez que o modo site é aberto.', 'msg-alerta');
    elTexto.disabled = true;
    elCorrigir.disabled = true;
    elEnviar.disabled = true;
    elNova.disabled = true;
    elAnexar.disabled = true;
    elAte.disabled = true;
    elUltra.disabled = true;
    elEstudo.disabled = true;
    elMic.disabled = true;
    elSelAliado.disabled = true;
    elResposta.disabled = true;
  }

  // ---------------------------------------------------------------------------
  // v0.52.0: a chave da API do Gemini (o site só precisa dela)
  // ---------------------------------------------------------------------------
  const focarChave = () => { const c = cartaoDaChave && cartaoDaChave.querySelector('input'); if (c) c.focus({ preventScroll: !elVazio.hidden }); };
  function pedirChave(motivo) {
    if (cartaoDaChave) { focarChave(); return; }
    const noVazio = elLista.childElementCount === 0; // v0.112.0: sem conversa nenhuma, o pedido fica na tela de começo
    const caixa = criar(noVazio ? 'div' : 'li', 'msg msg-chave');
    caixa.append(G.cartaoChave(api, {
      motivo,
      aoSalvar: () => {
        anunciar('Chave salva. Pode conversar.');
        setTimeout(() => { caixa.remove(); arrumarVazio(false); atualizarVazio(); }, 2500);
        cartaoDaChave = null;
        if (ponteiroFino) elTexto.focus({ preventScroll: true });
      },
    }));
    cartaoDaChave = caixa;
    if (noVazio) {
      const parado = elVazioChave.querySelector('.chave-campo'); // o cartão que já veio na página (a primeira visita na versão web)
      if (parado && parado.value) caixa.querySelector('.chave-campo').value = parado.value;
      arrumarVazio(true);
      elVazioChave.replaceChildren(caixa);
      rolar(true);
    } else adicionar(caixa, true);
    focarChave();
  }

  // ---------------------------------------------------------------------------
  // v0.52.0: modo até terminar (o botão do topo; fica lembrado nesta aba)
  // ---------------------------------------------------------------------------
  let ateTerminar = false;
  function marcarAte(ligado, { lembrar = true } = {}) {
    ateTerminar = Boolean(ligado);
    elAte.setAttribute('aria-pressed', String(ateTerminar));
    if (lembrar) { try { sessionStorage.setItem('gc-ate-terminar', ateTerminar ? '1' : '0'); } catch { /* sem armazenamento */ } }
  }
  // v0.73.0: o modo Ultra (o modelo mais forte da chave, pensando no máximo; fica lembrado nesta aba)
  let ultra = false;
  function marcarUltra(ligado, { lembrar = true } = {}) {
    ultra = Boolean(ligado);
    elUltra.setAttribute('aria-pressed', String(ultra));
    mostrarQuem();
    if (lembrar) { try { sessionStorage.setItem('gc-ultra', ultra ? '1' : '0'); } catch { /* sem armazenamento */ } }
  }
  // v0.110.0: a resposta rápida (o botão do PR #31): a IA pensa menos antes de escrever; fica lembrada neste aparelho. O
  // Ultra vale mais
  let rapido = false;
  const elRapido = $('btn-rapido');
  function marcarRapido(ligado, { lembrar = true } = {}) {
    rapido = Boolean(ligado);
    elRapido.setAttribute('aria-pressed', String(rapido));
    $('rapido-nome').textContent = `Resposta rápida: ${rapido ? 'sim' : 'não'}`;
    if (lembrar) { try { localStorage.setItem('gc-rapido', rapido ? '1' : '0'); } catch { /* sem armazenamento */ } }
  }
  function trocarRapido(ligado) {
    marcarRapido(ligado);
    anunciar(rapido ? `Resposta rápida ligada: a IA pensa menos e começa a escrever mais depressa.${ultra ? ' Com o Ultra ligado, ela só vale quando você desligar o Ultra.' : ''}` : 'Resposta rápida desligada: a IA pensa na medida de cada pedido.');
  }
  elRapido.addEventListener('click', () => trocarRapido(!rapido));
  // v0.110.0: avisar quando a resposta terminar. Com a página fora da vista, o título da aba diz que ela está pronta; a
  // notificação do aparelho só com o botão ligado e a permissão do navegador, e sem nada da conversa nela
  const elAvisar = $('btn-avisar');
  let avisarNoFim = false;
  function marcarAvisar(ligado) {
    avisarNoFim = Boolean(ligado) && G.deixouNotificar();
    elAvisar.setAttribute('aria-pressed', String(avisarNoFim));
    $('avisar-nome').textContent = `Avisar ao terminar: ${avisarNoFim ? 'sim' : 'não'}`;
  }
  elAvisar.hidden = !G.podeNotificar();
  try { marcarAvisar(localStorage.getItem('gc-avisar') === '1'); } catch { marcarAvisar(false); }
  elAvisar.addEventListener('click', async () => {
    const quer = !avisarNoFim;
    const deixou = quer ? await G.pedirNotificacao() : false;
    marcarAvisar(quer);
    try { localStorage.setItem('gc-avisar', avisarNoFim ? '1' : '0'); } catch { /* sem armazenamento */ }
    anunciar(avisarNoFim ? 'Aviso ligado: quando a resposta terminar e o chat não estiver à vista, o aparelho avisa.'
      : quer && !deixou ? 'O navegador não deixou notificar. Permita as notificações deste site no cadeado, ao lado do endereço, e toque de novo.' : 'Aviso desligado.');
  });
  let avisoNoTitulo = false;
  function avisarFora(texto) {
    if (!document.hidden) return;
    avisoNoTitulo = true;
    document.title = `✓ ${texto} — Gemini Code`;
    if (avisarNoFim) G.notificar('Gemini Code', `${texto}.`, { tag: 'gc-resposta' });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && avisoNoTitulo) { avisoNoTitulo = false; atualizarTitulo(); } });
  // v0.74.0: o "Melhorar o pedido" (o ✨ da caixa; ligado por padrão, como a config diz; fica lembrado neste navegador)
  let melhorar = true;
  function marcarMelhorar(ligado, { lembrar = true } = {}) {
    melhorar = Boolean(ligado);
    elMelhorar.setAttribute('aria-pressed', String(melhorar));
    if (lembrar) { try { localStorage.setItem('gc-melhorar', melhorar ? '1' : '0'); } catch { /* sem armazenamento */ } }
  }
  elMelhorar.addEventListener('click', () => {
    marcarMelhorar(!melhorar);
    anunciar(melhorar ? 'Melhorar o pedido ligado: um pedido de criar algo fica mais claro antes de ir para a IA (o seu original vai junto). As perguntas vão direto.' : 'Melhorar o pedido desligado: os pedidos vão como você escreveu.');
  });
  // ---------------------------------------------------------------------------
  // v0.87.0: o modo de estudo — a IA vira um tutor: explica passo a passo no nível da pessoa, pergunta para conferir e
  // não entrega a resposta de cara (a instrução é do servidor; daqui vão só o nível, de uma lista fixa, e a matéria).
  // O nível e a matéria são os mesmos da página /estudo, e os cartões que a IA fizer podem ser guardados lá.
  // ---------------------------------------------------------------------------
  function placeholderPadrao() {
    return estudo ? 'Pergunte o que você quer aprender…' : 'Escreva ou fale…';
  }
  /** O que a página /estudo guardou neste navegador ({ estado, estragado }; conferido pelo núcleo). */
  function lerEstudo() {
    let json = null;
    try { json = localStorage.getItem(EN.CHAVE_LOCAL); } catch { /* sem armazenamento */ }
    return EN.lerGuardado(json);
  }
  /** Grava o estado da página /estudo. Quem chama confere antes que ele não estava estragado (a página guarda uma cópia). */
  function gravarEstudo(estado) {
    localStorage.setItem(EN.CHAVE_LOCAL, JSON.stringify(estado));
  }
  function marcarEstudo(valor, { lembrar = true } = {}) {
    estudo = valor && typeof valor === 'object' && EN
      ? { nivel: EN.nivelValido(valor.nivel), materia: EN.linha(valor.materia, EN.LIMITES.materia) }
      : null;
    elEstudo.setAttribute('aria-pressed', String(Boolean(estudo)));
    elFaixaEstudo.hidden = !estudo;
    if (estudo) $('estudo-faixa-texto').textContent = `Modo de estudo · ${EN.NIVEIS[estudo.nivel].rotulo}${estudo.materia ? ` · ${estudo.materia}` : ''}`;
    if (!encerrada && !(ouvinte && ouvinte.ouvindo)) elTexto.placeholder = placeholderPadrao();
    trocarSugestoes(sugestoesBase);
    if (lembrar) {
      try {
        if (estudo) sessionStorage.setItem('gc-estudo', JSON.stringify(estudo));
        else sessionStorage.removeItem('gc-estudo');
      } catch { /* sem armazenamento */ }
    }
  }
  /**
   * O nível e a matéria (o diálogo). Ligar grava os dois também na página /estudo, se os dados dela estiverem bons.
   * `pedido`: o que veio escrito em "/estudo médio história" (o nível, se for um da lista, e a matéria já preenchidos).
   */
  async function escolherEstudo(pedido = '') {
    const sel = $('estudo-nivel');
    if (!sel.options.length) {
      for (const [k, n] of Object.entries(EN.NIVEIS)) {
        const o = criar('option', '', n.rotulo);
        o.value = k;
        sel.append(o);
      }
    }
    let atual = estudo || (() => { const { estado } = lerEstudo(); return { nivel: estado.nivel, materia: estado.materia }; })();
    if (pedido) {
      const [primeira, ...resto] = pedido.split(/\s+/);
      const nivel = primeira.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const temNivel = Object.prototype.hasOwnProperty.call(EN.NIVEIS, nivel);
      atual = { nivel: temNivel ? nivel : atual.nivel, materia: EN.linha(temNivel ? resto.join(' ') || atual.materia : pedido, EN.LIMITES.materia) };
    }
    const { valor, dados } = await G.abrirDialogo($('dlg-estudo'), {
      antes: () => {
        sel.value = EN.nivelValido(atual.nivel);
        $('estudo-materia').value = atual.materia || '';
      },
      ler: () => ({ nivel: sel.value, materia: $('estudo-materia').value }),
    });
    if (valor !== 'ligar' || !dados) return false;
    marcarEstudo(dados);
    const r = lerEstudo();
    if (!r.estragado) {
      try { gravarEstudo({ ...r.estado, nivel: estudo.nivel, materia: estudo.materia }); } catch { /* sem espaço: vale nesta aba */ }
    }
    return true;
  }
  if (!EN) elEstudo.hidden = true; // sem o núcleo (um cache antigo), o botão não aparece
  async function ligarEstudo(pedido = '') {
    if (!await escolherEstudo(pedido)) return;
    anunciar(`Modo de estudo ligado (${EN.NIVEIS[estudo.nivel].rotulo}): a IA explica passo a passo e confere se você entendeu.`);
    if (ponteiroFino) elTexto.focus({ preventScroll: true });
  }
  function desligarEstudo() {
    marcarEstudo(null);
    anunciar('Modo de estudo desligado: as respostas voltam ao normal.');
  }
  elEstudo.addEventListener('click', () => { if (estudo) desligarEstudo(); else ligarEstudo(); });
  $('btn-estudo-mudar').addEventListener('click', async () => {
    if (await escolherEstudo()) anunciar(`${$('estudo-faixa-texto').textContent}.`);
  });
  $('btn-estudo-desligar').addEventListener('click', () => {
    desligarEstudo();
    elEstudo.focus();
  });

  // ---------------------------------------------------------------------------
  // v0.89.0: o Conselho — cinco conselheiros dizem, com honestidade, se a ideia é boa de verdade (o servidor faz as
  // perguntas sem ferramentas; a nota e o teto do veredito saem do núcleo, não da IA). Daqui vão só a ideia e três
  // campos curtos, conferidos pelo mesmo núcleo antes de sair (e de novo no servidor). O objetivo e os dois campos
  // ficam lembrados nesta aba; a ideia, só na memória (para chamar de novo depois de responder às perguntas).
  // ---------------------------------------------------------------------------
  let ultimaIdeia = '';
  const selObjetivo = $('conselho-objetivo');
  const camposDoConselho = ['conselho-ideia', 'conselho-objetivo', 'conselho-recursos', 'conselho-publico'];
  function lembradoDoConselho() {
    try {
      const x = JSON.parse(sessionStorage.getItem('gc-conselho') || 'null');
      return CN.validarPedido(x && typeof x === 'object' && !Array.isArray(x) ? { objetivo: x.objetivo, recursos: x.recursos, publico: x.publico } : null);
    } catch { return CN.validarPedido(null); }
  }
  const pedidoDoDialogo = () => ({ objetivo: selObjetivo.value, recursos: $('conselho-recursos').value, publico: $('conselho-publico').value });
  // v0.90.0: o mesmo diálogo faz o "Avaliar de novo com as mudanças". Aberto assim, `emDeNovo` guarda as perguntas do
  // veredito: as respostas da pessoa (cada uma opcional) entram no fim da ideia na hora de chamar
  let emDeNovo = null;
  // cada vez que o diálogo abre ganha um número: só a vez mais recente limpa `emDeNovo` (fechar e abrir de novo bem
  // rápido termina a vez anterior DEPOIS de a nova abrir, e ela apagava as perguntas da nova)
  let vezesDoConselho = 0;
  const botaoChamar = $('form-conselho').querySelector('button[value="chamar"]');
  const TEXTOS_DO_DIALOGO = { titulo: $('dlg-conselho-titulo').textContent, dica: $('dlg-conselho-dica').textContent, botao: botaoChamar.textContent };
  const respostasDoDialogo = () => (emDeNovo ? emDeNovo.perguntas.map((_, i) => { const c = $(`conselho-resposta-${i}`); return c ? c.value : ''; }) : []);
  /** A ideia que vai: a do campo e, no "de novo", as perguntas respondidas ({ texto, fora: as que não couberam }). */
  const ideiaDoDialogo = () => (emDeNovo
    ? CN.ideiaComMudancas({ ideia: $('conselho-ideia').value, perguntas: emDeNovo.perguntas, respostas: respostasDoDialogo() })
    : { texto: $('conselho-ideia').value, fora: 0 });
  /** O que impede o pedido (a ideia curta, um campo longo, uma chave num campo curto): { campo, texto } ou null. */
  function problemaNoConselho() {
    const frase = (e) => { const t = String((e && e.message) || e); return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`; };
    const { texto, fora } = ideiaDoDialogo();
    if (fora) return { campo: 'conselho-ideia', texto: `A ideia com as respostas passou de ${CN.MAX_IDEIA} caracteres: resuma o texto.` };
    if (emDeNovo && CN.limparTexto(texto, CN.MAX_IDEIA) === CN.limparTexto(emDeNovo.ideia, CN.MAX_IDEIA)) {
      return { campo: 'conselho-ideia', texto: 'A ideia está igual à de antes: deixe uma mudança, responda a uma pergunta ou mude o texto.' };
    }
    try { CN.lerIdeia(texto); } catch (e) { return { campo: 'conselho-ideia', texto: frase(e) }; }
    try { CN.validarPedido(pedidoDoDialogo()); } catch (e) { return { campo: /para quem/.test(String(e.message)) ? 'conselho-publico' : 'conselho-recursos', texto: frase(e) }; }
    const S = window.GeminiSegredos;
    for (const id of ['conselho-recursos', 'conselho-publico']) {
      if (S && S.acharSegredos($(id).value).length) return { campo: id, texto: 'Isso parece uma chave: tire do campo (ela iria para a IA).' };
    }
    return null;
  }
  /** O motivo logo embaixo do campo que precisa mudar (ligado a ele: o leitor de tela lê junto), com o foco nele. */
  function mostrarProblemaNoConselho(p) {
    const el = $('conselho-erro');
    for (const id of camposDoConselho) { $(id).removeAttribute('aria-invalid'); $(id).removeAttribute('aria-describedby'); }
    el.hidden = !p;
    el.textContent = p ? p.texto : '';
    if (!p) return;
    const campo = $(p.campo);
    (campo.closest('label') || campo).after(el);
    campo.setAttribute('aria-invalid', 'true');
    campo.setAttribute('aria-describedby', 'conselho-erro');
    campo.focus();
  }
  // "Chamar o conselho" com a ideia curta (ou uma chave num campo) não fecha o diálogo: o motivo aparece embaixo
  $('form-conselho').addEventListener('submit', (e) => {
    if (!CN || (e.submitter ? e.submitter.value : 'chamar') !== 'chamar') return;
    const p = problemaNoConselho();
    if (!p) return;
    e.preventDefault();
    mostrarProblemaNoConselho(p);
  });
  for (const id of camposDoConselho) $(id).addEventListener('input', () => { if (!$('conselho-erro').hidden) mostrarProblemaNoConselho(null); });
  /** As perguntas do veredito, cada uma com o seu campo (a pergunta é o rótulo), ou nenhuma fora do "de novo". */
  function montarPerguntas(perguntas) {
    const caixa = $('conselho-perguntas');
    for (const l of Array.from(caixa.querySelectorAll('label'))) l.remove();
    caixa.hidden = !perguntas.length;
    perguntas.forEach((pergunta, i) => {
      const rotulo = criar('label', 'campo-nome', pergunta);
      const campo = criar('input');
      campo.id = `conselho-resposta-${i}`;
      campo.type = 'text';
      campo.maxLength = CN.MAX_RESPOSTA_DA_PESSOA;
      campo.spellcheck = true; // v0.107.0: com o corretor do teclado (o autocomplete desligado no campo o tirava)
      campo.addEventListener('input', () => { if (!$('conselho-erro').hidden) mostrarProblemaNoConselho(null); });
      rotulo.append(campo);
      caixa.append(rotulo);
    });
  }
  const dicaDeNovo = (d, fora) => [
    d.mudancas.length ? 'As mudanças que o conselho sugeriu já estão no fim da ideia: tire as que não quiser e ajuste do seu jeito.' : 'Se a ideia mudou, ajuste o texto.',
    d.perguntas.length ? 'Responda às perguntas que souber (as sem resposta ficam de fora).' : '',
    fora ? 'Nem todas as mudanças couberam no limite da ideia.' : '',
    'Um conselho novo avalia do zero, sem ver o veredito de antes; com o mesmo objetivo, a nota de antes aparece ao lado.',
  ].filter(Boolean).join(' ');
  // `deNovo`: { ideia, pedido, mudancas, perguntas } do último veredito (o botão "Avaliar de novo com as mudanças")
  async function chamarConselho({ deNovo = null } = {}) {
    if (!CN || ocupado) return;
    if (encerrada) { anunciar(AVISO_ENCERRADA); return; }
    if (!token) { semChave(); return; }
    if (!selObjetivo.options.length) {
      for (const k of Object.keys(CN.OBJETIVOS)) {
        const o = criar('option', '', CN.ROTULOS_OBJETIVO[k]);
        o.value = k;
        selObjetivo.append(o);
      }
    }
    const lembrado = deNovo ? deNovo.pedido : lembradoDoConselho();
    const daCaixa = deNovo ? '' : elTexto.value.trim();
    const comMudancas = deNovo ? CN.ideiaComMudancas({ ideia: deNovo.ideia, mudancas: deNovo.mudancas }) : null;
    // o foco volta para quem abriu: o botão do conselho ou o "Avaliar de novo" do veredito
    const voltar = () => { (deNovo && botaoDeNovo && botaoDeNovo.isConnected ? botaoDeNovo : elConselho).focus(); };
    let minhaVez = 0;
    const { valor, dados } = await G.abrirDialogo($('dlg-conselho'), {
      antes: () => {
        minhaVez = ++vezesDoConselho;
        emDeNovo = deNovo;
        $('dlg-conselho-titulo').textContent = deNovo ? 'Avaliar de novo com as mudanças' : TEXTOS_DO_DIALOGO.titulo;
        $('dlg-conselho-dica').textContent = deNovo ? dicaDeNovo(deNovo, comMudancas.fora) : TEXTOS_DO_DIALOGO.dica;
        botaoChamar.textContent = deNovo ? 'Avaliar de novo' : TEXTOS_DO_DIALOGO.botao;
        montarPerguntas(deNovo ? deNovo.perguntas : []);
        $('conselho-ideia').value = deNovo ? comMudancas.texto : (daCaixa || ultimaIdeia).slice(0, CN.MAX_IDEIA);
        selObjetivo.value = lembrado.objetivo;
        $('conselho-recursos').value = lembrado.recursos;
        $('conselho-publico').value = lembrado.publico;
        mostrarProblemaNoConselho(null);
      },
      ler: () => ({ ideia: ideiaDoDialogo().texto, ...pedidoDoDialogo() }),
    });
    const ultima = minhaVez === vezesDoConselho;
    if (ultima) emDeNovo = null;
    // terminada porque o diálogo abriu de novo: a vez nova está na tela (o foco fica nela)
    if (valor !== 'chamar' || !dados) { if (ultima) voltar(); return; }
    let pedido;
    try { pedido = CN.validarPedido({ objetivo: dados.objetivo, recursos: dados.recursos, publico: dados.publico }); } catch { voltar(); return; }
    try { sessionStorage.setItem('gc-conselho', JSON.stringify(pedido)); } catch { /* sem armazenamento: vale só agora */ }
    const ideia = String(dados.ideia || '').trim();
    ultimaIdeia = ideia;
    // a ideia veio da caixa de mensagem: ela vai para o conselho (e não fica esperando lá)
    if (daCaixa && ideia === daCaixa) { elTexto.value = ''; ajustarAltura(); }
    enviar(ideia, { conselho: pedido, deNovo: Boolean(deNovo) });
  }
  if (!CN) elConselho.hidden = true; // sem o núcleo (um cache antigo), o botão não aparece
  elConselho.addEventListener('click', () => { chamarConselho(); });

  // ---------------------------------------------------------------------------
  // v0.99.0: figurinhas e reações (como as do WhatsApp, só que o desenho é nosso — o Tuim do bichinho-nucleo.js).
  //  - o botão abre a grade: tocar numa põe "[figurinha:id]" na mensagem, e a página desenha no balão;
  //  - a IA também pode mandar uma (a instrução vai no pedido desta página);
  //  - "Reagir" põe um emoji embaixo da resposta. Ele fica só neste navegador (localStorage), por conversa e pela
  //    chave da resposta que o servidor dá (um resumo do conteúdo dela: a ordem do balão na tela mudava ao reabrir,
  //    porque uma pergunta de permissão divide uma resposta em dois balões e o histórico junta os dois); nada disso
  //    vai para o servidor nem para a IA.
  // ---------------------------------------------------------------------------
  const elFigurinhas = $('btn-figurinhas');
  if (!BI) elFigurinhas.hidden = true; // sem o núcleo (um cache antigo), o botão não aparece
  const CHAVE_REACOES = 'gemini-code-reacoes';
  // o formato da chave de uma resposta: o mesmo de conversas-nucleo.js CHAVE_RESPOSTA_OK (tests/conversas.test.js
  // compara os dois; esta página não carrega aquele núcleo)
  const CHAVE_RESPOSTA_OK = /^[0-9a-z]{1,11}\.\d{1,5}$/;
  const MAX_REACOES_POR_CONVERSA = 200;
  const MAX_CONVERSAS_COM_REACAO = 60;
  /** Põe um texto na caixa de mensagem, onde o cursor estiver (sem juntar palavras). */
  function porNaCaixa(marca) {
    const valor = elTexto.value;
    const i = typeof elTexto.selectionStart === 'number' ? elTexto.selectionStart : valor.length;
    const j = typeof elTexto.selectionEnd === 'number' ? Math.max(i, elTexto.selectionEnd) : i;
    const antes = valor.slice(0, i).replace(/[ \t]+$/, '');
    const depois = valor.slice(j).replace(/^[ \t]+/, '');
    const novo = `${antes}${antes ? ' ' : ''}${marca}${depois ? ' ' : ''}${depois}`;
    elTexto.value = novo;
    const pos = Math.min(elTexto.value.length, (antes ? antes.length + 1 : 0) + marca.length);
    try { elTexto.setSelectionRange(pos, pos); } catch { /* alguns navegadores não deixam */ }
    ajustarAltura();
    elTexto.focus();
  }
  /** A grade das figurinhas (desenhadas aqui mesmo), montada uma vez. */
  function montarFigurinhas() {
    const grade = $('figurinhas-grade');
    if (!BI || grade.childElementCount) return;
    for (const id of Object.keys(BI.FIGURINHAS)) {
      const b = criar('button', 'fig-item');
      b.type = 'submit';
      b.value = id;
      b.setAttribute('aria-label', `Figurinha ${BI.FIGURINHAS[id].nome}`);
      const desenho = G.figurinha(id);
      if (desenho) b.append(desenho);
      b.append(criar('span', 'fig-nome', BI.FIGURINHAS[id].nome));
      grade.append(b);
    }
  }
  async function escolherFigurinha() {
    if (!BI) return;
    montarFigurinhas();
    const { valor } = await G.abrirDialogo($('dlg-figurinhas'));
    if (BI.figurinhaValida(valor)) porNaCaixa(`[figurinha:${valor}]`);
  }
  elFigurinhas.addEventListener('click', () => { escolherFigurinha(); });

  /** Todas as reações guardadas neste navegador: { conversa: { ordem: reacao } }. */
  function reacoesGuardadas() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CHAVE_REACOES) || 'null'); } catch { /* estragado: nenhuma reação */ }
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  }
  const daConversa = (todas, conversa) => (Object.prototype.hasOwnProperty.call(todas, conversa) && todas[conversa] && typeof todas[conversa] === 'object' && !Array.isArray(todas[conversa]) ? todas[conversa] : {});
  /** A chave da resposta deste balão ('' enquanto a resposta não foi guardada). */
  const chaveDoBalao = (li) => (li && typeof li.dataset.resposta === 'string' && CHAVE_RESPOSTA_OK.test(li.dataset.resposta) ? li.dataset.resposta : '');
  function guardarReacao(chave, reacao) {
    const conversa = conversaAtual && conversaAtual.id ? String(conversaAtual.id) : '';
    if (!conversa || !CHAVE_RESPOSTA_OK.test(chave)) return; // conversa ainda não guardada: a reação vale só nesta tela
    const todas = reacoesGuardadas();
    // só as chaves no formato de agora (as de antes, pela ordem do balão, não acham mais a resposta certa)
    const minhas = Object.create(null);
    for (const [k, v] of Object.entries(daConversa(todas, conversa))) if (CHAVE_RESPOSTA_OK.test(k) && typeof v === 'string') minhas[k] = v;
    if (reacao) {
      if (!Object.prototype.hasOwnProperty.call(minhas, chave) && Object.keys(minhas).length >= MAX_REACOES_POR_CONVERSA) return;
      minhas[chave] = reacao;
    } else delete minhas[chave];
    const nomes = Object.keys(todas).filter((x) => x !== conversa);
    const guardar = Object.create(null); // sem protótipo: um "__proto__" guardado é só um nome
    for (const n of nomes.slice(-(MAX_CONVERSAS_COM_REACAO - 1))) guardar[n] = todas[n];
    if (Object.keys(minhas).length) guardar[conversa] = minhas;
    try { localStorage.setItem(CHAVE_REACOES, JSON.stringify(guardar)); } catch { /* sem armazenamento: vale só nesta tela */ }
  }
  // a reação feita antes de a resposta ter chave (ela ainda estava chegando): vai para o armazenamento quando a chave
  // chegar (chaveNoTurno). Sem chave nenhuma (a conversa não foi guardada), vale só nesta tela.
  let reacaoSemChave = null; // { li, reacao }
  /** Reage (ou tira, com '') a uma resposta: aparece no balão tocado e sai dos outros balões da mesma resposta. */
  function reagir(li, reacao) {
    const chave = chaveDoBalao(li);
    if (chave) for (const outro of elLista.querySelectorAll('.msg-agente')) if (outro !== li && chaveDoBalao(outro) === chave) mostrarReacao(outro, '');
    mostrarReacao(li, reacao);
    if (chave) guardarReacao(chave, reacao);
    else reacaoSemChave = { li, reacao };
  }
  /** A resposta que estava chegando foi guardada: os balões dela ganham a chave, e a reação feita no meio vai junto. */
  function chaveNoTurno(lis, chave) {
    for (const li of lis) li.dataset.resposta = chave;
    if (reacaoSemChave && lis.includes(reacaoSemChave.li)) {
      const { li, reacao } = reacaoSemChave;
      reacaoSemChave = null;
      reagir(li, reacao);
    }
  }
  /** Mostra (ou tira) a reação embaixo de uma resposta. */
  function mostrarReacao(li, reacao) {
    const caixa = li.querySelector('.reacoes');
    if (!caixa || !BI) return;
    const r = BI.REACOES;
    if (!reacao || !Object.prototype.hasOwnProperty.call(r, reacao)) { caixa.replaceChildren(); caixa.hidden = true; delete li.dataset.reacao; return; }
    const b = criar('button', 'reacao');
    b.type = 'button';
    b.setAttribute('aria-label', `Tirar a reação ${r[reacao].nome}`);
    b.append(criar('span', 'reacao-emoji', r[reacao].emoji));
    b.addEventListener('click', () => { reagir(li, ''); });
    caixa.replaceChildren(b);
    caixa.hidden = false;
    li.dataset.reacao = reacao;
  }
  function montarReacoes() {
    const grade = $('reacoes-grade');
    if (!BI || grade.childElementCount) return;
    for (const id of Object.keys(BI.REACOES)) {
      const b = criar('button', 'reacao-item');
      b.type = 'submit';
      b.value = id;
      b.setAttribute('aria-label', BI.REACOES[id].nome);
      b.append(criar('span', 'reacao-emoji', BI.REACOES[id].emoji));
      grade.append(b);
    }
  }
  async function escolherReacao(li) {
    if (!BI) return;
    montarReacoes();
    const { valor } = await G.abrirDialogo($('dlg-reacao'));
    if (!valor) return;
    const escolhida = valor === 'tirar' ? '' : valor;
    if (escolhida && !Object.prototype.hasOwnProperty.call(BI.REACOES, escolhida)) return;
    reagir(li, escolhida);
  }
  /** Depois de desenhar a conversa (ou de reabrir uma antiga): as reações que estavam guardadas voltam. */
  function voltarReacoes() {
    if (!BI) return;
    const conversa = conversaAtual && conversaAtual.id ? String(conversaAtual.id) : '';
    if (!conversa) return;
    const minhas = daConversa(reacoesGuardadas(), conversa);
    // a reação aparece no último balão da resposta (ao reabrir, a resposta é um balão só)
    const ultimo = new Map();
    for (const li of elLista.querySelectorAll('.msg-agente')) { const k = chaveDoBalao(li); if (k) ultimo.set(k, li); }
    for (const [k, li] of ultimo) {
      const r = Object.prototype.hasOwnProperty.call(minhas, k) ? minhas[k] : '';
      if (typeof r === 'string' && r) mostrarReacao(li, r);
    }
  }

  /** Tira o "Avaliar de novo" do veredito anterior (chegou outro: a nota de antes agora é a dele). */
  function tirarDeNovo() {
    if (!botaoDeNovo) return;
    if (botaoDeNovo.parentElement) botaoDeNovo.parentElement.remove();
    botaoDeNovo = null;
  }
  /** O "Avaliar de novo com as mudanças" embaixo do veredito: o diálogo abre com as mudanças e as perguntas dele. */
  function oferecerDeNovo(m, dados) {
    const caixa = criar('div', 'conselho-de-novo');
    const soPerguntas = !dados.mudancas.length;
    caixa.append(criar('p', 'conselho-de-novo-dica', soPerguntas
      ? 'O conselho deixou perguntas. Com as respostas, a ideia fica melhor?'
      : 'Com as mudanças que o conselho sugeriu, a ideia fica melhor?'));
    const b = criar('button', 'botao', soPerguntas ? 'Responder e avaliar de novo' : 'Avaliar de novo com as mudanças');
    b.type = 'button';
    b.disabled = ocupado || encerrada;
    b.addEventListener('click', () => { chamarConselho({ deNovo: dados }); });
    caixa.append(b);
    m.anexar(caixa);
    botaoDeNovo = b;
  }

  /** Os cartões que o tutor fez, com "Guardar no modo de estudo" (a revisão espaçada é na página /estudo). */
  let cartoesDoTutor = 0;
  function cartaoEstudo(bruto) {
    if (!EN) return null;
    let b;
    try { b = EN.validarBaralho(bruto, {}); } catch { return null; } // conferido de novo antes de desenhar
    const n = b.cartoes.length;
    const nCartoes = (k) => `${k} ${k === 1 ? 'cartão' : 'cartões'}`;
    const li = criar('li', 'msg msg-estudo');
    const caixa = criar('div', 'cartao cartao-estudo');
    const idTitulo = `cartoes-tutor-${++cartoesDoTutor}`;
    caixa.setAttribute('role', 'group');
    caixa.setAttribute('aria-labelledby', idTitulo);
    const titulo = criar('p', 'cartao-titulo', `${nCartoes(n)} de revisão: ${b.nome}`);
    titulo.id = idTitulo;
    const lista = criar('ol', 'estudo-lista');
    for (const c of b.cartoes.slice(0, 5)) {
      const item = criar('li');
      item.append(criar('span', 'estudo-frente', c.frente), criar('span', 'estudo-verso', c.verso));
      lista.append(item);
    }
    caixa.append(titulo, lista);
    if (n > 5) caixa.append(criar('p', 'cartao-aviso', `E mais ${nCartoes(n - 5)}.`));
    const situacao = criar('p', 'cartao-aviso');
    situacao.hidden = true;
    const botoes = criar('div', 'cartao-botoes');
    const guardar = criar('button', 'botao botao-primario', 'Guardar no modo de estudo');
    guardar.type = 'button';
    guardar.addEventListener('click', () => {
      const dizer = (t) => { situacao.hidden = false; situacao.textContent = t; anunciar(t); };
      const r = lerEstudo();
      if (r.estragado) { dizer('Os dados do modo de estudo deste navegador estão estragados: abra a página do modo de estudo (ela guarda uma cópia) e tente de novo.'); return; }
      let g;
      try {
        g = EN.guardarBaralho(r.estado, { nome: b.nome, ...(b.materia ? { materia: b.materia } : {}), cartoes: b.cartoes.map((c) => ({ frente: c.frente, verso: c.verso })) });
        gravarEstudo(g.estado);
      } catch (e) {
        dizer(e && e.name === 'QuotaExceededError'
          ? 'Não coube no navegador: apague um baralho antigo no modo de estudo e tente de novo.'
          : `Não guardei: ${String((e && e.message) || e)}.`);
        return;
      }
      const partes = [g.novos ? `${g.novos === 1 ? '1 cartão novo' : `${g.novos} cartões novos`} no baralho "${g.nome}"` : `Nada novo para o baralho "${g.nome}"`];
      if (g.repetidos) partes.push(g.repetidos === 1 ? '1 já estava lá' : `${g.repetidos} já estavam lá`);
      if (g.cortados) partes.push(`${g.cortados === 1 ? '1 não coube' : `${g.cortados} não couberam`} (o limite do modo de estudo)`);
      const abrir = criar('a', 'botao botao-primario', 'Revisar agora');
      abrir.href = '/estudo';
      abrir.addEventListener('click', (ev) => {
        if (!token) return;
        ev.preventDefault();
        pararDeFalar();
        location.href = G.enderecoCom('/estudo', token);
      });
      botoes.replaceChildren(abrir);
      dizer(`Guardado: ${partes.join('; ')}. A revisão começa hoje.`);
      abrir.focus();
    });
    botoes.append(guardar);
    caixa.append(situacao, botoes);
    li.append(caixa);
    li.dataset.anuncio = `O tutor fez ${nCartoes(n)} de revisão: toque em "Guardar no modo de estudo" para revisar depois.`;
    return li;
  }

  function trocarUltra(ligado) {
    marcarUltra(ligado);
    // v0.88.0: na web, mexer no Ultra é a pessoa pedindo outra tentativa: os modelos que o modo contínuo deixou de lado
    // (sem cota) voltam a ser tentados, como nos Ajustes do app
    if (WEB && window.GeminiWebBase) window.GeminiWebBase.esquecerPausados();
    const e = quem.estado();
    const doUltra = e && !e.aliado && !e.solo ? `responde ${e.ultra.rotulo}, ` : '';
    anunciar(ultra ? `Modo Ultra ligado: ${doUltra}pensando no máximo (mais lento, e gasta mais).` : 'Modo Ultra desligado.');
  }
  elUltra.addEventListener('click', () => trocarUltra(!ultra));
  elAte.addEventListener('click', () => {
    marcarAte(!ateTerminar);
    anunciar(ateTerminar ? 'Modo até terminar ligado: o agente continua sozinho até a tarefa estar feita (você ainda pode parar).' : 'Modo até terminar desligado.');
  });

  // ---------------------------------------------------------------------------
  // v0.53.0: voz no chat — ditar a mensagem (o reconhecimento do navegador) e ouvir as respostas
  // ---------------------------------------------------------------------------
  const Reconhecimento = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let falarProxima = false;
  let botaoFalando = null;
  let falaViva = null; // v0.107.0: a resposta que é dita enquanto chega

  function marcarBotaoDaFala(botao) {
    soltarBotaoDaFala();
    if (!botao) return;
    botao.setAttribute('aria-pressed', 'true');
    G.rotular(botao, 'Parar de ouvir');
    botaoFalando = botao;
  }
  function soltarBotaoDaFala() {
    if (!botaoFalando) return;
    botaoFalando.setAttribute('aria-pressed', 'false');
    G.rotular(botaoFalando, 'Ouvir');
    botaoFalando = null;
  }
  function pararDeFalar() {
    if (falaViva) { falaViva.parar(); falaViva = null; }
    soltarBotaoDaFala();
    G.pararFala();
  }
  /** v0.107.0: fala a resposta enquanto ela chega, frase a frase (null sem a voz no navegador). */
  function falarEnquantoChega() {
    const minha = G.falarAoVivo({ aoTerminar: () => { if (falaViva === minha) { falaViva = null; soltarBotaoDaFala(); } } });
    falaViva = minha;
    return minha;
  }
  /** Lê a resposta em voz alta; tocar de novo no mesmo "Ouvir" para. */
  function falarResposta(texto, botao) {
    const mesmo = Boolean(botao) && botao === botaoFalando;
    pararDeFalar();
    if (mesmo) return;
    marcarBotaoDaFala(botao);
    G.falar(texto, { aoTerminar: () => { if (botao && botaoFalando === botao) soltarBotaoDaFala(); } });
  }

  // v0.53.1: o erro do microfone aparece NA TELA (antes só o leitor de tela ouvia) e no lugar do anterior
  let avisoDoMic = null;
  function mostrarAvisoDoMic(texto) {
    if (avisoDoMic) avisoDoMic.remove();
    avisoDoMic = aviso(texto, 'msg-alerta');
  }
  function erroDoMic(codigo, detalhe = '') {
    const m = G.mensagemDeErroDeVoz(codigo);
    if (!m) return;
    anunciar(`${m.titulo}. ${m.texto}`);
    if (!m.grave) { avisarNaBandeja(m.texto); return; }
    // v0.53.2: o motivo exato do navegador vai junto (ajuda a achar onde está o bloqueio)
    mostrarAvisoDoMic(`${m.titulo}: ${m.texto}${detalhe ? ` (detalhe: ${detalhe})` : ''}`);
  }

  // v0.53.2: quando o navegador não deixa, o site ouve pelo Termux:API (o servidor diz se tem: ouvirNoAparelho). Ele é
  // outro app, com a sua própria permissão do microfone; daqui em diante, nesta aba, o microfone é o dele. v0.107.0: no
  // computador, quem ouve é o próprio gemini-code (o Firefox, por exemplo, não entende a fala)
  let ouvinte = null;
  let avisouDaVoz = false; // para onde vai o que a pessoa fala: dito uma vez
  let usarAparelho = G.micPeloAparelho();

  function recusou(codigo, detalhe) {
    if (ouvinte && G.navegadorRecusou(codigo)) {
      if (!usarAparelho) { avisouDaVoz = true; avisarNaBandeja(`O navegador não deixou usar o microfone: agora eu ouço ${ouvinte.textos.por}. ${ouvinte.textos.aviso || 'Fale.'}`); }
      usarAparelho = G.micPeloAparelho(true);
      ouvirPeloAparelho();
      return;
    }
    erroDoMic(codigo, detalhe);
  }

  async function ouvirPeloAparelho() {
    if (ocupado || !ouvinte || ouvinte.ouvindo) return;
    if (avisoDoMic) { avisoDoMic.remove(); avisoDoMic = null; }
    pararDeFalar();
    elMic.setAttribute('aria-pressed', 'true');
    app.dataset.ouvindo = 'true';
    const { textos } = ouvinte;
    const podeFalar = () => {
      elTexto.placeholder = `${textos.ouvindo} fale (${textos.cancelar})`;
      anunciar(`${textos.ouvindo} fale; quando você parar, a mensagem vai.`);
    };
    if (textos.abrindo) elTexto.placeholder = textos.abrindo; else podeFalar();
    if (textos.aviso && !avisouDaVoz) { avisouDaVoz = true; avisarNaBandeja(textos.aviso); }
    const r = await ouvinte.ouvir({ aoAbrir: podeFalar, aoEntender: () => { elTexto.placeholder = 'Entendendo o que você falou…'; } });
    elMic.setAttribute('aria-pressed', 'false');
    delete app.dataset.ouvindo;
    elTexto.placeholder = placeholderPadrao();
    if (r.cancelado) { anunciar('Parei de ouvir.'); return; }
    if (r.erro) {
      // o Termux:API pediu a permissão dele: na próxima, é só falar; outro erro: na próxima, tenta o navegador de novo
      if (r.motivo !== 'permissao') usarAparelho = G.micPeloAparelho(false);
      anunciar(`${textos.falhou}. ${r.erro}`);
      mostrarAvisoDoMic(`${textos.falhou}: ${r.erro}`);
      return;
    }
    if (!r.texto) { avisarNaBandeja(textos.nada); return; }
    // o que a pessoa digitou enquanto ouvia fica, antes do que foi ouvido
    elTexto.value = [elTexto.value.trim(), r.texto].filter(Boolean).join(' ');
    ajustarAltura();
    falarProxima = true;
    if (!mandar(elTexto.value)) falarProxima = false;
  }

  let preparando = false;
  async function ditar() {
    if (rec) { try { rec.stop(); } catch { /* já parou */ } return; } // tocar de novo: manda o que já ouviu
    if (ouvinte && ouvinte.ouvindo) { ouvinte.cancelar(); return; } // pelo aparelho, tocar de novo cancela
    if (ocupado || !token || preparando) return;
    G.esquentar({ ultra }); // v0.107.0: a conexão com a IA abre enquanto a pessoa fala
    const R = Reconhecimento();
    if (ouvinte && (usarAparelho || !R)) { ouvirPeloAparelho(); return; }
    if (!R) { erroDoMic('service-not-allowed'); return; }
    // v0.53.2: primeiro o pedido padrão do microfone. No Chrome do Android é ele que pergunta "Permitir?" e diz por que
    // recusou; já liberado, nem pergunta. (Na v0.53.1, uma consulta que dizia "bloqueado" parava aqui sem nem pedir.)
    preparando = true;
    let pedido;
    try { pedido = await G.pedirMicrofone(); } finally { preparando = false; }
    if (!pedido.ok) { recusou(pedido.codigo, pedido.detalhe); return; }
    if (rec || ocupado) return;
    if (avisoDoMic) { avisoDoMic.remove(); avisoDoMic = null; }
    pararDeFalar();
    const antes = elTexto.value.trim();
    let final = '';
    let recusa = null;
    rec = new R();
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => {
      elMic.setAttribute('aria-pressed', 'true');
      app.dataset.ouvindo = 'true';
      anunciar('Ouvindo… fale; quando você parar, a mensagem vai.');
    };
    rec.onresult = (ev) => {
      let parcial = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const tr = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) final += tr; else parcial += tr;
      }
      elTexto.value = [antes, (final + parcial).trim()].filter(Boolean).join(' ');
      ajustarAltura();
    };
    rec.onerror = (ev) => {
      // o site já tem o microfone e mesmo assim "not-allowed": quem recusou foi o reconhecedor do Android (o app Google)
      if (ev.error === 'not-allowed' && pedido.conferido) recusa = 'reconhecedor-recusou';
      else if (G.navegadorRecusou(ev.error)) recusa = ev.error;
      else erroDoMic(ev.error);
    };
    rec.onend = () => {
      rec = null;
      elMic.setAttribute('aria-pressed', 'false');
      delete app.dataset.ouvindo;
      if (recusa) { elTexto.value = antes; ajustarAltura(); recusou(recusa); return; }
      if (!final.trim()) { elTexto.value = antes; ajustarAltura(); return; }
      falarProxima = true;
      if (!mandar(elTexto.value)) falarProxima = false;
    };
    try { rec.start(); } catch { rec = null; }
  }
  if (Reconhecimento()) elMic.hidden = false;
  elMic.addEventListener('click', ditar);

  // ---------------------------------------------------------------------------
  // v0.53.0: um site só — o modo voz (a esfera) e a troca de aliado
  // ---------------------------------------------------------------------------
  // a esfera é a mesma conversa: a chave vai pelo fragmento do endereço (nunca para o servidor nem para o histórico)
  // v0.99.0: na versão web a esfera é o /voz (o "/" de lá é este chat)
  const ENDERECO_DA_VOZ = G.modo === 'web' ? '/voz' : '/';
  elModoVoz.setAttribute('href', ENDERECO_DA_VOZ);
  // as outras páginas, com a mesma chave no fragmento. Ctrl+clique (ou o botão do meio) abre em outra aba, como todo link
  for (const a of document.querySelectorAll('#btn-modo-voz, a.link-lateral[href^="/"], a.atalho[href^="/"]')) {
    a.addEventListener('click', (ev) => {
      if (!token || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      pararDeFalar();
      location.href = G.enderecoCom(a.getAttribute('href'), token);
    });
  }

  // v0.107.0: aprender sozinha: o aviso embaixo da resposta, o "posso estudar?", o /aprender e a página com tudo
  function abrirAprendizado() {
    if (!token) return;
    pararDeFalar();
    location.href = G.enderecoCom('/aprendizado', token);
  }
  const aprender = window.GeminiAprenderAviso && token ? window.GeminiAprenderAviso.criar({
    api, anunciar, abrirPagina: abrirAprendizado, perguntar: (t) => { if (ocupado) escreverNaCaixa(t); else enviar(t); },
  }) : null;

  let aliadoAtual = null;
  function montarAliados(lista, atual) {
    aliadoAtual = atual || null;
    if (!Array.isArray(lista)) return;
    const opcoes = [{ nome: '', rotulo: 'Agente geral', descricao: 'o Gemini Code de sempre, com as ferramentas do dia a dia' }]
      .concat(lista.map((a) => ({ nome: a.nome, rotulo: a.nome, descricao: a.descricao })));
    elSelAliado.replaceChildren(...opcoes.map((o) => {
      const op = criar('option', '', o.rotulo);
      op.value = o.nome;
      if (o.descricao) op.title = o.descricao;
      return op;
    }));
    elSelAliado.value = aliadoAtual || '';
    elAliadoCaixa.hidden = false;
    elSubtitulo.hidden = true;
  }
  elSelAliado.addEventListener('change', async () => {
    const nome = elSelAliado.value || null;
    const voltar = () => { elSelAliado.value = aliadoAtual || ''; };
    if (nome === aliadoAtual) return;
    if (ocupado) { avisarNoMeio('Espere a resposta terminar para trocar.'); voltar(); return; }
    if (elLista.childElementCount && !window.confirm(`Trocar para ${nome ? `o aliado "${nome}"` : 'o agente geral'} começa uma conversa nova. Trocar?`)) { voltar(); return; }
    let d;
    try {
      const r = await api('/api/aliado', { nome });
      d = await r.json().catch(() => ({}));
      if (!r.ok) { aviso(d.erro || 'Não consegui trocar agora.'); voltar(); return; }
    } catch { aviso('Sem conexão com o agente.'); voltar(); return; }
    aliadoAtual = d.aliado || null;
    limparTela();
    conversaAtual = null; // v0.65.0: com outro aliado, é outra conversa (a de antes fica guardada)
    atualizarTitulo();
    carregarConversas();
    trocarSugestoes(d.sugestoes && d.sugestoes.length ? d.sugestoes : SUGESTOES_PADRAO);
    lerQuem(); // v0.100.0: o aliado novo pode ter modelo próprio
    anunciar(aliadoAtual ? `Agora você conversa com o aliado "${aliadoAtual}".` : 'Agora você conversa com o agente geral.');
    if (ponteiroFino) elTexto.focus({ preventScroll: true });
  });

  // v0.107.0: quem responde, escolhido aqui entre todos os modelos das chaves da pessoa: um para o Normal e outro para o
  // Ultra (a janela é o quem-responde.js; as rotas, /api/modelos/*). O botão mostra o do modo ligado agora. A troca vale
  // para o site e para o terminal (é o config), nada muda durante uma resposta, e a conversa continua: o histórico vai
  // junto para o modelo novo. Com um aliado de modelo próprio, ou no modo solo, o botão mostra quem responde de verdade e
  // a janela diz por que a escolha não vale (nunca um modelo que não é o que responde).
  const quem = window.GeminiQuemResponde.criar({
    api, anunciar, ultraLigado: () => ultra, ligarUltra: (sim) => trocarUltra(sim), ocupado: () => ocupado, aoMudar: () => mostrarQuem(),
    abrirChaves: (desejo) => {
      pararDeFalar();
      // v0.109.0: a página Chaves já abre naquela IA e, com a chave guardada, escolhe o modelo tocado
      try { if (desejo) sessionStorage.setItem('gc-modelo-desejado', JSON.stringify(desejo)); else sessionStorage.removeItem('gc-modelo-desejado'); } catch { /* sem sessionStorage: a pessoa escolhe lá */ }
      location.href = G.enderecoCom('/chaves', token);
    },
  });
  function mostrarQuem() {
    const e = quem.estado();
    if (!e) return;
    const doAliado = e.aliado && typeof e.aliado.modelo === 'string' ? e.aliado.modelo : '';
    const nome = doAliado || (ultra ? e.ultra : e.normal).rotulo;
    const noUltra = ultra && !doAliado && !e.solo;
    elQuemNome.textContent = nome;
    elQuemRaio.hidden = !noUltra;
    elQuem.setAttribute('aria-label', `Quem responde${noUltra ? ' no Ultra' : ''}: ${nome}`);
    elQuem.title = doAliado ? `O aliado "${e.aliado.nome}" responde com o modelo dele: ${nome}`
      : e.solo ? 'Modo solo: só o code-ia responde' : `Responde${noUltra ? ' no Ultra' : ' agora'}: ${nome}. Toque para escolher outro modelo.`;
  }
  const lerQuem = () => { if (WEB || token) quem.atualizar(); };
  // v0.112.0: a versão web já traz o nome para quem chega pela primeira vez; para quem volta, ele espera a leitura
  if (!document.documentElement.classList.contains('primeira-visita')) { elQuemNome.textContent = '…'; elQuem.setAttribute('aria-label', 'Quem responde'); }
  elQuem.addEventListener('click', () => quem.abrir('', elQuem));
  // quem responde pode ter mudado fora desta aba (a página Chaves, os Ajustes, o terminal): ao voltar para ela, o botão lê
  // de novo (uma chamada local, sem custo)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lerQuem(); conferirVersao(); } });
  window.addEventListener('pageshow', (ev) => { if (ev.persisted) { lerQuem(); conferirVersao(); } });

  // v0.107.0: o widget do Android responde na mesma conversa: ao voltar para a página, se o que está guardado mudou, ela
  // mostra as mensagens novas (uma pergunta ao servidor deste aparelho, sem IA e sem custo)
  let vendoVersao = false;
  async function conferirVersao() {
    if (!token || ocupado || esperando || vendoVersao || !conversaAtual || !conversaAtual.versao) return;
    vendoVersao = true;
    const antes = conversaAtual;
    try {
      const r = await api('/api/conversas/versao', {});
      const d = r.ok ? await r.json() : null;
      const mudou = d && d.id === antes.id && typeof d.versao === 'string' && d.versao !== antes.versao && !d.ocupado;
      if (mudou && conversaAtual === antes && !ocupado && !esperando) {
        await carregar({ substituir: true });
        anunciar('A conversa continuou fora desta página (no widget): mostrei as mensagens novas.');
      }
      carregarConversas(); // o widget pode ter começado outra: ela aparece na lista
    } catch { /* sem conexão: fica como estava */ } finally { vendoVersao = false; }
  }
  // v0.107.0: o tamanho das respostas, escolhido aqui (o mesmo do config set-resposta e, na versão web, dos Ajustes):
  // vale a partir da próxima resposta
  let tamanhoAtual = 'normal';
  let trocasDeTamanho = 0; // um histórico pedido ANTES da troca não pode voltar a escolha da pessoa
  elResposta.addEventListener('change', async () => {
    trocasDeTamanho += 1;
    const tamanho = elResposta.value;
    const voltar = () => { elResposta.value = tamanhoAtual; };
    try {
      const r = await api('/api/resposta', { tamanho });
      if (!r.ok) { aviso((await r.json().catch(() => ({}))).erro || 'Não consegui mudar o tamanho das respostas agora.'); voltar(); return; }
    } catch { voltar(); return; /* o aviso de "sem o servidor" já apareceu */ }
    tamanhoAtual = tamanho;
    anunciar(`Respostas: ${elResposta.selectedOptions[0].textContent.toLowerCase()}.`);
  });

  /** v0.52.0: as sugestões do aliado no lugar das da página (como texto, cada uma um botão). */
  function trocarSugestoes(lista) {
    sugestoesBase = lista;
    const caixa = document.querySelector('.sugestoes');
    if (!caixa) return;
    caixa.replaceChildren(...(estudo ? SUGESTOES_ESTUDO : lista).slice(0, 4).map((t) => {
      const b = criar('button', 'sugestao', String(t));
      b.type = 'button';
      b.addEventListener('click', () => enviar(b.textContent));
      return b;
    }));
  }

  /**
   * A conversa que já existe (ao abrir ou recarregar a página). Se a pessoa mandou algo enquanto o histórico chegava,
   * o histórico entra ACIMA do que já está na tela (nada some); `substituir` refaz a tela inteira.
   */
  let abriu = false; // a página falou com o gemini-code (ou, na versão web, com o cofre destrancado)
  async function carregar({ substituir = false } = {}) {
    if (!token) { semChave(); return; }
    let d;
    const trocasAntes = trocasDeTamanho;
    try {
      const r = await api('/api/historico', {});
      // v0.115.0: sem o histórico (o gemini-code desligado, a chave de outra vez), o que estava escrito volta do mesmo
      // jeito: a caixa vazia parecia texto perdido, e o que se escrevia nela apagava o guardado. Trancado (423), não: o
      // rascunho está no cofre, e a página abre de novo com a senha
      if (!r.ok) {
        if (r.status === 401) semChave(); else if (!cartaoDaChave) arrumarVazio(false);
        if (r.status !== 423) rascunhoVoltou = voltarRascunho();
        return;
      }
      d = await r.json();
    } catch { if (!cartaoDaChave) arrumarVazio(false); rascunhoVoltou = voltarRascunho(); return; /* sem conexão: a página segue vazia */ }
    // v0.53.2: o servidor ouve pelo aparelho: o microfone aparece mesmo sem o reconhecimento do navegador
    if (d.ouvirNoAparelho === true && !ouvinte) {
      ouvinte = G.ouvinteDoAparelho(api, d.ouvidoDoComputador);
      elMic.hidden = false;
      elMic.dataset.aparelho = 'true';
      elMic.title = `Falar: dite a mensagem (se o navegador não deixar usar o microfone, ouço ${ouvinte.textos.por})`;
    }
    if ('conversa' in d) { conversaAtual = d.conversa || null; atualizarTitulo(); } // v0.65.0
    if (Array.isArray(d.aliados)) montarAliados(d.aliados, d.aliado); // v0.53.0: o seletor no lugar do subtítulo
    else if (d.aliado) elSubtitulo.textContent = `Chat com o aliado "${d.aliado}"`;
    trocarSugestoes(Array.isArray(d.sugestoes) && d.sugestoes.length ? d.sugestoes : SUGESTOES_PADRAO);
    let lembrado = null;
    try { lembrado = sessionStorage.getItem('gc-ate-terminar'); } catch { /* sem armazenamento */ }
    marcarAte(lembrado === null ? d.ateTerminarPadrao === true : lembrado === '1', { lembrar: false });
    try { marcarUltra(sessionStorage.getItem('gc-ultra') === '1', { lembrar: false }); } catch { /* sem armazenamento */ }
    try { marcarRapido(localStorage.getItem('gc-rapido') === '1', { lembrar: false }); } catch { /* sem armazenamento */ }
    let melhorarLembrado = null;
    try { melhorarLembrado = localStorage.getItem('gc-melhorar'); } catch { /* sem armazenamento */ }
    marcarMelhorar(melhorarLembrado === null ? d.melhorarPadrao !== false : melhorarLembrado === '1', { lembrar: false });
    // v0.87.0: o modo de estudo desta aba (conferido de novo: nível de uma lista fixa, matéria limpa)
    let estudoLembrado = null;
    try { estudoLembrado = JSON.parse(sessionStorage.getItem('gc-estudo') || 'null'); } catch { /* sem armazenamento ou estragado */ }
    marcarEstudo(estudoLembrado, { lembrar: false });
    if (substituir) { elLista.replaceChildren(); tirarDeNovo(); }
    const depois = elLista.firstChild;
    const inicio = elLista.childElementCount;
    const mensagens = Array.isArray(d.mensagens) ? d.mensagens : [];
    const feitas = []; // v0.91.0: cada mensagem mostrada (a resposta do agente), para o "Avaliar de novo" achar o veredito
    for (const m of mensagens) {
      if (m.quem === 'voce') { const li = msgVoce(m.texto, m.midias || []); if (m.melhorado) mostrarMelhorado(li, m.melhorado); feitas.push(null); }
      else if (m.quem === 'agente') {
        const a = msgAgente();
        // a chave desta resposta (o servidor tira do conteúdo dela): a reação guardada volta para a resposta certa
        if (typeof m.chave === 'string' && CHAVE_RESPOSTA_OK.test(m.chave)) a.li.dataset.resposta = m.chave;
        for (const f of m.ferramentas || []) a.ferramenta(f);
        for (const x of m.midias || []) a.midia(x);
        const fontes = m.fontes || m.consultas ? G.caixaDeFontes(m) : null; // v0.112.0: as da busca, guardadas na conversa
        if (fontes) a.anexar(fontes);
        a.fim({ final: m.texto, nota: m.interrompido ? 'Você parou esta resposta.' : m.erro ? 'Esta resposta parou por um erro (escreva "continue" para seguir de onde parou).' : '' });
        feitas.push(a);
      } else { aviso(m.texto); feitas.push(null); }
    }
    if (depois) for (const n of [...elLista.children].slice(inicio)) elLista.insertBefore(n, depois);
    // v0.91.0: o "Avaliar de novo com as mudanças" do último veredito volta depois de recarregar ou reabrir a conversa
    // (o servidor guardou; a página confere de novo com o núcleo: a posição, a ideia, o pedido e as listas)
    const deNovo = CN && d.conselhoDeNovo ? CN.lerDeNovoDaPagina(d.conselhoDeNovo, mensagens.length) : null;
    if (deNovo && feitas[deNovo.indice]) { tirarDeNovo(); oferecerDeNovo(feitas[deNovo.indice], deNovo.dados); }
    // v0.107.0: os botões de seguir voltam na última resposta (nunca no veredito do conselho nem no que parou no meio)
    const [antes, fim] = [mensagens[mensagens.length - 2], mensagens[mensagens.length - 1]];
    const doConselho = Boolean(CN && antes && antes.quem === 'voce' && String(antes.texto).startsWith(CN.PREFIXO));
    if (fim && fim.quem === 'agente' && !fim.interrompido && !fim.erro && !doConselho && !depois && !d.ocupado && !d.encerrada) oferecerSeguir(feitas[feitas.length - 1], fim.texto);
    if (trocasDeTamanho === trocasAntes && RE.TAMANHOS.includes(d.tamanhoResposta)) { tamanhoAtual = d.tamanhoResposta; elResposta.value = tamanhoAtual; }
    marcarEncerrada(d.encerrada === true); // v0.74.0: reaberta pela lista, uma conversa encerrada continua travada
    voltarReacoes(); // v0.99.0: as reações desta conversa (guardadas só neste navegador)
    abriu = true;
    rascunhoVoltou = voltarRascunho(); // v0.107.0: o que estava escrito e não foi mandado
    atualizarVazio();
    rolar(true);
    if (d.chave && d.chave.precisa) pedirChave(); else if (!cartaoDaChave) arrumarVazio(false);
    // ocupada com outra resposta (de outra aba, ou de antes de recarregar): espera terminar. A nossa, não.
    if (d.ocupado && !esperando && !ocupado) esperarLivre();
  }

  // A página recarregou no meio de uma resposta. Normalmente o servidor já mandou parar: espera terminar e mostra a
  // conversa. v0.52.0: no modo até terminar ele segue — aqui aparece o andamento (texto, ferramentas, mídias) e as
  // perguntas que esperavam por você; sem limite de tempo (a pessoa pode parar pelo botão).
  async function esperarLivre() {
    esperando = true;
    marcarOcupado(true);
    const nota = aviso('Terminando a resposta anterior…');
    let vivo = null;
    const vistas = new Set();
    const perguntasVistas = new Set();
    for (let n = 0; ; n++) {
      await new Promise((r) => setTimeout(r, 1500));
      let d = null;
      try {
        const r = await api('/api/historico', {});
        if (r.ok) d = await r.json();
      } catch { /* tenta de novo */ }
      if (d && !d.ocupado) break;
      if (!d) { if (n > 400) break; continue; }
      if (d.andamento && d.andamento.ateTerminar) {
        nota.textContent = 'O agente continua trabalhando (modo até terminar)…';
        if (!vivo) vivo = msgAgente();
        vivo.substituir(d.andamento.texto || '');
        for (const f of d.andamento.ferramentas || []) vivo.ferramenta(f);
        for (const m of d.andamento.midias || []) if (!vistas.has(m.id)) { vistas.add(m.id); vivo.midia(m); }
        if (d.andamento.continuacoes) vivo.continuando(d.andamento.continuacoes);
      } else if (n > 120) break; // fora do modo até terminar, a resposta antiga já foi parada
      for (const p of d.perguntas || []) if (!perguntasVistas.has(p.id)) { perguntasVistas.add(p.id); cartaoPergunta(p); }
      for (const p of d.pedidosDeSegredo || []) if (!perguntasVistas.has(p.id)) { perguntasVistas.add(p.id); cartaoSegredo(p); }
    }
    nota.remove();
    if (vivo) vivo.li.remove();
    parando = false;
    marcarOcupado(false);
    esperando = false;
    await carregar({ substituir: true });
  }

  /** A tela de uma conversa nova (o servidor já começou outra: /api/limpar ou a troca de aliado). */
  function limparTela() {
    pararDeFalar();
    tirarSeguir();
    elRecebido.hidden = true;
    marcarEncerrada(false);
    elLista.replaceChildren();
    pendentes.clear();
    if (!elVazioChave.contains(cartaoDaChave)) cartaoDaChave = null; // o da tela de começo não é da conversa: continua lá
    for (const a of [...anexos]) tirarAnexo(a);
    for (const u of urls) URL.revokeObjectURL(u);
    urls.clear();
    atualizarVazio();
  }

  elNova.addEventListener('click', comecarNova);
  async function comecarNova() {
    if (ocupado) return;
    try {
      const r = await api('/api/limpar', {});
      if (!r.ok) { const e = await r.json().catch(() => ({})); aviso(e.erro || 'Não consegui começar outra agora.'); return; }
    } catch { aviso('Sem conexão com o agente.'); return; }
    limparTela();
    if (conversaAtual) G.rascunhos.guardar(conversaAtual.id, ''); // o que está na caixa vai para a conversa nova
    conversaAtual = null;
    guardarRascunho(true);
    atualizarTitulo();
    carregarConversas();
    anunciar('Conversa nova.');
    elTexto.focus();
  }

  // ---------------------------------------------------------------------------
  // v0.107.0: a caixa de mensagem. O que a pessoa escreve não se perde (o rascunho de cada conversa) nem é cortado calado
  // (o aviso de tamanho), e a próxima mensagem pode ser escrita e mandada enquanto a IA ainda responde (a fila).
  // ---------------------------------------------------------------------------
  const MAX_MENSAGEM = 100000; // o mesmo do servidor e da versão web (MAX_TEXTO)
  const milhar = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
  function ajustarAltura() {
    // v0.115.0: um texto de várias linhas ganha a largura toda da caixa: os botões ficam em cima, e o "Corrigir", o microfone
    // e o enviar, embaixo. Quem decide é sempre a altura na largura estreita: a caixa não fica indo e voltando
    delete elForm.dataset.cheia;
    elTexto.style.height = 'auto';
    if (elTexto.scrollHeight > 3.7 * (parseFloat(getComputedStyle(elTexto).lineHeight) || 24)) elForm.dataset.cheia = 'sim';
    // numa tela em que nem assim cabe (o celular deitado, com o teclado aberto), os botões voltam para o lado do texto
    if (!darAltura() && elForm.dataset.cheia) { delete elForm.dataset.cheia; elTexto.style.height = 'auto'; darAltura(); }
    const n = elTexto.value.length;
    // v0.113.0: "Corrigir" aparece quando há o que corrigir, dentro da caixa (nada sai do lugar)
    elCorrigir.hidden = !/\p{L}{2}/u.test(elTexto.value);
    elConta.hidden = n < MAX_MENSAGEM * 0.8;
    if (!elConta.hidden) {
      elConta.dataset.passou = String(n > MAX_MENSAGEM);
      elConta.textContent = n > MAX_MENSAGEM
        ? `Passou ${milhar(n - MAX_MENSAGEM)} letras do limite de ${milhar(MAX_MENSAGEM)}: mande em partes (nada foi cortado).`
        : `${milhar(n)} de ${milhar(MAX_MENSAGEM)} letras`;
    }
    ajustarDepois();
  }
  /** A altura do texto: até 200 px, e menos com o teclado aberto numa tela baixa, para sobrar um pedaço da conversa.
   *  Devolve se a página inteira coube na tela. */
  function darAltura() {
    const pagina = document.documentElement;
    const passou = () => Math.max(0, pagina.scrollHeight - pagina.clientHeight);
    elTexto.style.height = `${Math.min(elTexto.scrollHeight, 200)}px`;
    const falta = 48 - $('conversa').clientHeight + passou();
    if (falta > 0) elTexto.style.height = `${Math.max(56, elTexto.offsetHeight - falta)}px`;
    return passou() === 0;
  }
  let larguraDaCaixa = 0;
  window.addEventListener('resize', () => { // virou o celular, ou o teclado abriu
    const agora = window.innerWidth + window.innerHeight / 10000;
    if (agora !== larguraDaCaixa && elTexto.value) requestAnimationFrame(ajustarAltura);
    larguraDaCaixa = agora;
  });
  /** Põe um texto na caixa (o que não foi mandado, um rascunho), como se a pessoa tivesse escrito. */
  function escreverNaCaixa(texto) {
    elTexto.value = texto;
    ajustarAltura();
    guardarRascunho(true);
  }
  let esperaDoRascunho = 0;
  let rascunhoVoltou = Promise.resolve();
  let lendoRascunho = 1; // o guardado que ainda não voltou para a caixa (começa em 1: o da abertura da página)
  // o rascunho nunca guarda uma chave colada (v0.105.0): com uma, ele é apagado
  const temSegredo = (t) => Boolean(window.GeminiSegredos && t && window.GeminiSegredos.acharSegredos(t).length);
  /** O rascunho desta conversa: o que está na fila e na caixa (se a página fechar agora, os dois voltam para a caixa). */
  function guardarRascunho(agora) {
    clearTimeout(esperaDoRascunho);
    const gravar = () => {
      const t = [...fila, elTexto.value].filter((x) => x.trim()).join('\n\n');
      // v0.110.0: a caixa vazia porque o rascunho ainda não voltou não é a pessoa apagando o texto: trocar de app logo
      // depois de abrir a página gravava esse vazio por cima do que ela tinha escrito
      if (!t && lendoRascunho) return;
      G.rascunhos.guardar(conversaAtual ? conversaAtual.id : '', temSegredo(t) ? '' : t);
    };
    if (agora === true) gravar(); else esperaDoRascunho = setTimeout(gravar, 400);
  }
  /** O rascunho que a v0.105.0 deixou nesta aba (uma vez só): quem estava escrevendo na troca de versão não perde nada. */
  function rascunhoDeAntes() {
    try {
      const t = sessionStorage.getItem('gc-rascunho-chat') || '';
      sessionStorage.removeItem('gc-rascunho-chat');
      return temSegredo(t) ? '' : t;
    } catch { return ''; }
  }
  async function voltarRascunho() {
    const id = conversaAtual ? conversaAtual.id : '';
    lendoRascunho = 1;
    const t = await G.rascunhos.ler(id) || rascunhoDeAntes();
    if (id === (conversaAtual ? conversaAtual.id : '')) lendoRascunho = 0;
    if (t && !elTexto.value && !fila.length && id === (conversaAtual ? conversaAtual.id : '')) { elTexto.value = t; ajustarAltura(); }
  }
  elTexto.addEventListener('input', () => { lendoRascunho = 0; ajustarAltura(); guardarRascunho(); seOQueChegouSaiu(); G.esquentar({ ultra }); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) guardarRascunho(true); });
  window.addEventListener('pagehide', () => guardarRascunho(true));
  document.addEventListener('gc-saindo', () => guardarRascunho(true));

  // a fila: até MAX_FILA mensagens escritas enquanto a IA responde
  const MAX_FILA = 5;
  const fila = [];
  let mandarAgora = false; // "Mandar agora": a resposta para e a fila segue
  function ajustarDepois() {
    elDepois.hidden = !(ocupado && !esperando && !encerrada && elTexto.value.trim());
    elMic.dataset.semLugar = String(!elDepois.hidden); // o microfone já não funciona agora: dá o lugar dele
  }
  function desenharFila() {
    elFila.replaceChildren(...fila.map((t, i) => {
      const li = criar('li');
      li.append(criar('span', 'fila-texto', t.replace(/\s+/g, ' ')));
      if (i === 0) {
        const b = criar('button', 'fila-botao', 'Mandar agora');
        b.type = 'button';
        b.title = 'Parar a resposta e mandar esta mensagem';
        b.addEventListener('click', () => { if (ocupado && !parando) { mandarAgora = true; parar(); } });
        li.append(b);
      }
      const x = criar('button', 'escrita-fechar', '×');
      x.type = 'button';
      x.setAttribute('aria-label', 'Tirar da fila e voltar para a caixa');
      x.title = 'Tirar da fila e voltar para a caixa';
      x.addEventListener('click', () => {
        fila.splice(i, 1);
        escreverNaCaixa([t, elTexto.value].filter((v) => v.trim()).join('\n\n'));
        desenharFila();
        elTexto.focus();
      });
      li.append(x);
      return li;
    }));
    elFila.hidden = !fila.length;
  }
  function porNaFila() {
    const t = elTexto.value.trim();
    if (!t || !ocupado || esperando) return;
    if (rodarComando(t)) return;
    if (t.length > MAX_MENSAGEM) { anunciar(elConta.textContent); return; }
    if (fila.length >= MAX_FILA) { anunciar(`A fila já tem ${MAX_FILA} mensagens: espere a resposta terminar.`); return; }
    fila.push(t);
    elTexto.value = '';
    ajustarAltura();
    guardarRascunho(true);
    desenharFila();
    anunciar('Na fila: vai quando a resposta terminar.');
  }
  /** O que não vai mais sozinho volta para a caixa, na ordem, antes do que já está nela. */
  function esvaziarFila() {
    const t = [...fila.splice(0), elTexto.value].filter((v) => v.trim()).join('\n\n');
    desenharFila();
    escreverNaCaixa(t);
  }
  function proximaDaFila() {
    const t = fila.shift();
    desenharFila();
    guardarRascunho(true);
    if (t) enviar(t);
  }
  elDepois.addEventListener('click', () => { porNaFila(); elTexto.focus(); });
  const correcao = G.corretor({ api, campo: elTexto, botao: elCorrigir, faixa: $('escrita-faixa'), anunciar, aoFaltarChave: () => pedirChave('Para corrigir a escrita, cole a sua chave do Gemini') });
  elTexto.enterKeyHint = ponteiroFino ? 'send' : 'enter';
  // v0.105.0: autocomplete slash — só completa o texto; nunca executa ações do aparelho no navegador.
  let comandosAtuais = [];
  function fecharSugestoesComandos() {
    comandosAtuais = [];
    elSugestoesComandos.hidden = true;
    elSugestoesComandos.replaceChildren();
  }
  function completarComando(item) {
    if (!item) return;
    elTexto.value = item.comando + (item.uso ? ' ' : '');
    fecharSugestoesComandos();
    ajustarAltura();
    elTexto.dispatchEvent(new Event('input', { bubbles: true }));
    elTexto.focus();
    const fim = elTexto.value.length;
    elTexto.setSelectionRange(fim, fim);
  }
  function atualizarSugestoesComandos() {
    if (!comandosChat || !elSugestoesComandos) return fecharSugestoesComandos();
    // v0.107.0: primeiro os que funcionam nesta página; os do terminal depois, marcados
    const achados = comandosChat.filtrar(elTexto.value, 100);
    comandosAtuais = [...achados.filter((c) => comandoDaqui(c.comando)), ...achados.filter((c) => !comandoDaqui(c.comando))].slice(0, 12);
    elSugestoesComandos.replaceChildren();
    if (!comandosAtuais.length) { elSugestoesComandos.hidden = true; return; }
    for (const item of comandosAtuais) {
      const botao = criar('button', 'sugestao-comando');
      botao.type = 'button';
      botao.setAttribute('role', 'option');
      botao.setAttribute('aria-selected', 'false');
      botao.append(
        criar('span', 'sugestao-comando-nome', item.comando + (item.uso ? ` ${item.uso}` : '')),
        criar('span', 'sugestao-comando-desc', `${comandoDaqui(item.comando) ? '' : '(só no terminal) '}${item.descricao}`)
      );
      botao.addEventListener('mousedown', (ev) => ev.preventDefault());
      botao.addEventListener('click', () => completarComando(item));
      elSugestoesComandos.append(botao);
    }
    elSugestoesComandos.hidden = false;
  }
  elTexto.addEventListener('input', atualizarSugestoesComandos);
  elTexto.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !elSugestoesComandos.hidden) {
      ev.preventDefault(); ev.stopPropagation(); fecharSugestoesComandos(); return;
    }
    // um pedaço ("/no") é completado; o comando já escrito inteiro ("/nova") acontece (também no celular, onde o Enter
    // é outra linha: num comando, ela não serve para nada)
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229 && !elSugestoesComandos.hidden) {
      ev.preventDefault(); ev.stopPropagation();
      const escrito = elTexto.value.trim().toLowerCase();
      if (comandosAtuais.some((c) => c.comando === escrito)) rodarComando(escrito); else completarComando(comandosAtuais[0]);
      return;
    }
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing || ev.keyCode === 229 || !ponteiroFino) return;
    ev.preventDefault();
    if (ocupado) { porNaFila(); return; }
    if (elForm.requestSubmit) elForm.requestSubmit();
    else elForm.dispatchEvent(new Event('submit', { cancelable: true }));
  });

  // v0.107.0: a lista da barra (/) traz os comandos do chat do terminal. Mandados daqui, eles iam para a IA, que não roda
  // comando: um pedido gasto à toa. Os que a página também sabe fazer acontecem aqui (só o que os botões dela já fazem,
  // nada no aparelho); os outros dizem onde funcionam, e o que a pessoa escreveu continua na caixa.
  const LIGADO = Object.freeze(Object.assign(Object.create(null), { on: true, ligar: true, sim: true, off: false, desligar: false, nao: false, 'não': false }));
  /** "/ultra on", "/ultra off" ou só "/ultra" (o contrário de agora). */
  const ligadoDepois = (resto, agora) => { const r = LIGADO[resto.toLowerCase()]; return typeof r === 'boolean' ? r : !agora; };
  /** "/modelos opus", "/modelos ultra flash", "/ia claude": a janela, com a busca escrita. "auto" e o número são do terminal. */
  function abrirQuem(resto) {
    const [primeira, ...outras] = resto.split(/\s+/);
    const aba = /^(?:normal|ultra)$/i.test(primeira) ? primeira.toLowerCase() : '';
    const busca = aba ? outras.join(' ') : resto;
    quem.abrir(aba, elQuem, /^(?:auto|config|\d{1,4})$/i.test(busca) ? '' : busca);
  }
  const comOTexto = (abrir) => (resto) => { escreverNaCaixa(resto); if (!elAnexar.disabled) abrir(); };
  /** O que o /aprender respondeu, na conversa: um texto ou o cartão do estudo. */
  function dizerDoAprender(o) {
    if (typeof o === 'string') { if (o) { aviso(o); anunciar(o); } return; }
    const li = criar('li', 'msg msg-aprender');
    li.append(o);
    adicionar(li, true);
  }
  function mostrarComandos() {
    elTexto.value = '/';
    atualizarSugestoesComandos();
    elTexto.focus();
  }
  function trocarDeAliado(resto) {
    const sair = /^(?:off|geral)$/i.test(resto);
    const alvo = resto ? [...elSelAliado.options].find((o) => (sair ? !o.value : o.value.toLowerCase() === resto.toLowerCase())) : null;
    if (!alvo) { elSelAliado.focus(); if (resto) aviso('Não achei esse aliado: escolha um na lista, no topo do chat.'); return; }
    elSelAliado.value = alvo.value;
    elSelAliado.dispatchEvent(new Event('change'));
  }
  const DAQUI = Object.freeze(Object.assign(Object.create(null), {
    '/modelos': abrirQuem, '/model': abrirQuem, '/ia': abrirQuem,
    '/local': () => quem.abrir('normal', elQuem), '/cloud': () => quem.abrir('normal', elQuem), '/auto': () => quem.abrir('normal', elQuem),
    '/codeia': () => quem.abrir('normal', elQuem, 'code-ia'),
    '/ultra': (r) => trocarUltra(ligadoDepois(r, ultra)),
    '/rapido': (r) => trocarRapido(ligadoDepois(r, rapido)),
    '/ate-terminar': (r) => { if (ligadoDepois(r, ateTerminar) !== ateTerminar) elAte.click(); },
    '/melhorar': (r) => { if (ligadoDepois(r, melhorar) !== melhorar) elMelhorar.click(); },
    '/nova': () => comecarNova(), '/clear': () => comecarNova(),
    '/session': (r) => { if (/^new\b/i.test(r)) comecarNova(); else mostrarLista(); },
    '/estudo': (r) => { if (LIGADO[r.toLowerCase()] === false) { if (estudo) desligarEstudo(); } else ligarEstudo(LIGADO[r.toLowerCase()] ? '' : r); },
    '/conselho': (r) => { if (/^de novo$/i.test(r) && botaoDeNovo && botaoDeNovo.isConnected) { botaoDeNovo.click(); return; } escreverNaCaixa(/^de novo$/i.test(r) ? '' : r); elConselho.click(); },
    '/imagem': comOTexto(() => MANDAR.fotos()), '/foto': comOTexto(() => MANDAR.camera()),
    '/aprender': (r) => { if (r) aprender.comando(r, dizerDoAprender); else abrirAprendizado(); },
    '/aliado': trocarDeAliado, '/aliados': trocarDeAliado,
    '/help': mostrarComandos, '/ajuda': mostrarComandos,
  }));
  // o que existe nesta página agora: na versão web não há modelo local nem aliado, e sem o núcleo o botão some
  const TEM = Object.freeze(Object.assign(Object.create(null), {
    '/local': () => !WEB, '/codeia': () => !WEB, '/cloud': () => !WEB,
    '/estudo': () => Boolean(EN), '/conselho': () => Boolean(CN), '/aprender': () => Boolean(aprender),
    '/aliado': () => elSelAliado.options.length > 1, '/aliados': () => elSelAliado.options.length > 1,
  }));
  function comandoDaqui(nome) { return Boolean(DAQUI[nome]) && (!TEM[nome] || TEM[nome]()); }
  const COM_TEXTO = Object.freeze(['/conselho', '/imagem', '/foto', '/estudo', '/aprender']); // o resto é um texto da pessoa
  const DURANTE_A_RESPOSTA = Object.freeze(['/help', '/ajuda', '/session']); // os outros são de botões que ela desativa
  /**
   * Um comando não vai para a IA (nem um com o nome errado: "/modelo"). Um caminho ("/etc/hosts o que é isto?") e um texto
   * comprido que só começa com o nome de um comando vão. @returns {boolean} se era um comando (e já foi resolvido aqui)
   */
  function rodarComando(t) {
    const m = /^(\/[^\s/]+)(?:\s+([\s\S]*))?$/.exec(String(t || '').trim());
    if (!m || !comandosChat) return false;
    const nome = m[1].toLowerCase();
    const resto = (m[2] || '').trim();
    if (!COM_TEXTO.includes(nome) && (resto.length > 80 || resto.includes('\n')) && comandoDaqui(nome)) return false;
    fecharSugestoesComandos();
    const naoFoi = (texto) => { aviso(`${texto} Nada foi mandado para a IA.`); anunciar(texto); return true; };
    if (!comandosChat.listar().some((c) => c.comando === nome)) {
      const parecido = comandosChat.parecido(nome);
      return naoFoi(`Comando desconhecido: ${nome.slice(0, 40)}.${parecido ? ` Você quis dizer: ${parecido}?` : ''} Escreva só / para ver a lista.`);
    }
    if (!comandoDaqui(nome)) return naoFoi(`${nome} é um comando do chat do terminal (gemini-code chat).`);
    if (ocupado && !DURANTE_A_RESPOSTA.includes(nome)) return naoFoi(`Espere a resposta terminar para usar ${nome}.`);
    escreverNaCaixa('');
    DAQUI[nome](resto);
    return true;
  }

  /** Manda o que está na caixa (texto e/ou os arquivos prontos). @returns {boolean} se foi */
  function mandar(t) {
    if (ocupado) return false;
    if (rodarComando(t)) return false;
    if (anexos.some((a) => a.estado === 'fila' || a.estado === 'enviando')) { anunciar('Espere o arquivo terminar de subir.'); avisarNaBandeja('Espere o arquivo terminar de subir para mandar.', { espera: true }); return false; }
    if (anexos.some((a) => a.estado === 'senha')) { anunciar('O PDF pede a senha.'); avisarNaBandeja('O PDF pede a senha: digite, ou tire o arquivo.', { espera: true }); return false; }
    if (!String(t || '').trim() && !anexos.some((a) => a.estado === 'pronto')) return false;
    if (String(t).trim().length > MAX_MENSAGEM) { anunciar(elConta.textContent); elTexto.focus(); return false; }
    fecharSugestoesComandos();
    elTexto.value = '';
    ajustarAltura();
    guardarRascunho(true);
    correcao.fechar();
    elRecebido.hidden = true;
    tirarAvisoDaBandeja();
    enviar(t);
    return true;
  }
  elForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ocupado) { parar(); return; } // enquanto responde, o botão de enviar é o "Parar"
    mandar(elTexto.value);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (ocupado) { ev.preventDefault(); parar(); } else if (ouvinte && ouvinte.ouvindo) ouvinte.cancelar();
    else if (botaoFalando || (G.podeFalar() && window.speechSynthesis.speaking)) pararDeFalar();
  });
  for (const b of document.querySelectorAll('.sugestao')) b.addEventListener('click', () => enviar(b.textContent));
  // v0.112.0: a tela de começo cumprimenta pela hora do aparelho, e o atalho que é um pedido só o escreve: a pessoa completa
  {
    const h = new Date().getHours(); // (as três saudações estão na página; o chat.css mostra só a da hora)
    document.documentElement.dataset.hora = h >= 5 && h < 12 ? 'manha' : h >= 12 && h < 18 ? 'tarde' : 'noite';
    for (const b of document.querySelectorAll('.atalho[data-pedido]')) b.addEventListener('click', () => escreverPedido(b.dataset.pedido));
  }

  // ---------------------------------------------------------------------------
  // v0.51.0: arquivos para mandar (a bandeja acima da caixa de mensagem)
  // ---------------------------------------------------------------------------
  const MAX_ANEXOS = 10;
  const anexos = []; // { arquivo, tipo, midia, url, estado: fila|enviando|pronto|senha|erro, id, envio, li }
  let subindo = false;
  // v0.116.0: a versão nova do site pode entrar sozinha quando recarregar não perde nada (a conversa, o rascunho e as escolhas
  // ficam guardados; uma resposta no meio, um arquivo na bandeja e o microfone aberto, não)
  let atendeuOEndereco = false; // (uma conversa, um modo, o que chegou de outro app)
  G.podeRecarregar(() => atendeuOEndereco && !ocupado && !esperando && !fila.length && !anexos.length && !subindo && app.dataset.ouvindo !== 'true' && !(ouvinte && ouvinte.ouvindo)
    && !botaoFalando && !(G.podeFalar() && window.speechSynthesis.speaking) && document.getElementById('recebido').hidden);
  // v0.101.0: na versão web, o navegador prepara a foto e a IA vê; v0.102.0: e o áudio (a IA ouve) e o vídeo (a IA vê os
  // quadros e ouve o som; o vídeo original não sai do aparelho)
  // v0.116.0: e um documento (a IA lê o que está nele)
  const Doc = window.DocumentoNucleo;
  const ACEITA_TUDO = `image/*,video/*,audio/*,${Doc.ACEITA}`;
  elArquivo.accept = ACEITA_TUDO;
  /** "1:05" (v0.102.0: a duração de um áudio ou vídeo na bandeja) */
  const duracaoLegivel = (s) => { const t = Math.max(1, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

  function avisarNaBandeja(texto, { espera = false } = {}) {
    let n = document.querySelector('.anexos-aviso');
    if (!n) { n = criar('p', 'anexos-aviso'); elAnexos.before(n); } // (em cima dos arquivos: dentro da lista, ele os empurrava para fora da tela)
    n.textContent = texto;
    n.dataset.espera = espera ? 'sim' : '';
    clearTimeout(n._gcTimer);
    n._gcTimer = setTimeout(() => n.remove(), Math.max(4000, texto.length * 90)); // o tempo de ler
  }
  /** A mensagem foi; ou (`soDeEspera`) o que ele pedia para esperar chegou, e o que diz outra coisa continua o tempo de ler. */
  function tirarAvisoDaBandeja(soDeEspera = false) { const n = document.querySelector('.anexos-aviso'); if (n && (!soDeEspera || n.dataset.espera)) n.remove(); }

  function desenharAnexo(a) {
    a.li.dataset.estado = a.estado;
    const pct = Math.round((a.progresso || 0) * 100);
    // v0.102.0: na versão web nada sobe: o navegador prepara o arquivo (o vídeo diz o andamento dos quadros; a foto e o
    // áudio, a barra sem medida)
    const fazendo = WEB ? `Preparando…${a.progresso > 0 ? ` ${pct}%` : ''}` : `Enviando… ${pct}%`;
    a.estadoEl.textContent = a.estado === 'fila' ? 'Na fila…' : a.estado === 'enviando' ? fazendo
      : a.estado === 'pronto' && a.sobre ? `${a.sobre} · pronto` : a.estado === 'pronto' ? `${a.segundos ? `${duracaoLegivel(a.segundos)} · ` : ''}${a.semSom ? 'sem som · ' : ''}${G.tamanhoLegivel(a.tamanho || a.arquivo.size)} · pronto` : (a.erro || 'Não foi.');
    a.barra.hidden = a.estado !== 'enviando';
    if (WEB && !(a.progresso > 0)) a.barra.removeAttribute('value');
    else a.barra.value = a.progresso || 0;
  }
  /** v0.116.0: o PDF tem senha: um campo no próprio cartão. Ela só serve para abrir: não fica guardada nem vai para a IA. */
  function pedirSenha(a) {
    const form = criar('form', 'anexo-senha');
    const campo = criar('input');
    campo.type = 'password';
    campo.autocomplete = 'off';
    campo.placeholder = 'Senha do PDF';
    campo.setAttribute('aria-label', `Senha de ${a.arquivo.name || 'este PDF'}`);
    const abrir = criar('button', 'botao pequeno', 'Abrir');
    form.append(campo, abrir);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!campo.value) { campo.focus(); return; }
      a.senha = campo.value;
      form.remove();
      a.estado = 'fila';
      desenharAnexo(a);
      subirFila();
    });
    a.info.append(form);
    campo.focus();
  }

  function tirarAnexo(a, { manterPrevia = false } = {}) {
    const i = anexos.indexOf(a);
    if (i >= 0) anexos.splice(i, 1);
    if (a.envio) a.envio.cancelar();
    a.li.remove();
    if (!manterPrevia && a.url) { URL.revokeObjectURL(a.url); urls.delete(a.url); }
    elAnexos.hidden = !anexos.length;
    seOQueChegouSaiu();
    if (a.midia === 'documento' && !elRecebido.hidden && elRecebido.dataset.sobre === 'documentos') sugerirPedidos();
  }

  function adicionarArquivos(lista) {
    for (const arquivo of Array.from(lista || [])) {
      if (anexos.length >= MAX_ANEXOS) { avisarNaBandeja(`No máximo ${MAX_ANEXOS} arquivos por mensagem.`); break; }
      // v0.101.0: na versão web, o navegador decide pelos bytes (o Safari abre HEIC; um arquivo sem tipo também tenta);
      // v0.102.0: o áudio e o vídeo também vão (o "servidor" do navegador diz o que o arquivo é e o prepara)
      const { tipo, midia: midiaDoTipo } = G.tipoDoArquivo(arquivo);
      const midia = midiaDoTipo || (WEB ? 'imagem' : '');
      const a = { arquivo, tipo, midia, estado: 'fila', id: null, envio: null, progresso: 0 };
      if (!WEB && /^image\/hei[cf]$/.test(tipo)) { a.estado = 'erro'; a.erro = 'foto HEIC ainda não dá: no iPhone, Ajustes > Câmera > Formatos > "Mais Compatível"'; }
      else if (!midia) { a.estado = 'erro'; a.erro = 'não conheço este tipo: mande foto, vídeo, áudio, PDF, Word, planilha ou texto'; }
      else if (!arquivo.size) { a.estado = 'erro'; a.erro = 'está vazio ou saiu do lugar: escolha de novo'; } // (o navegador diz 0 para o que sumiu)
      else if (arquivo.size > G.MAX_ENVIO) { a.estado = 'erro'; a.erro = `passa de ${G.tamanhoLegivel(G.MAX_ENVIO)}`; }
      a.li = criar('li', 'anexo');
      const previa = criar('div', 'anexo-previa');
      if (a.estado !== 'erro' && (midia === 'imagem' || midia === 'video')) {
        a.url = URL.createObjectURL(arquivo);
        urls.add(a.url);
        const el = criar(midia === 'imagem' ? 'img' : 'video');
        if (midia === 'video') { el.muted = true; el.playsInline = true; el.preload = 'metadata'; G.mostrarQuadro(el); } else el.alt = '';
        el.src = a.url;
        previa.append(el);
      } else if (a.estado !== 'erro' && midia === 'documento') {
        previa.classList.add('de-documento');
        previa.append(D.svg('documento', document));
      } else {
        previa.append(criar('span', 'anexo-icone', midia === 'audio' ? '♪' : '!'));
        if (a.estado !== 'erro') { a.url = URL.createObjectURL(arquivo); urls.add(a.url); }
      }
      const info = criar('div', 'anexo-info');
      const nome = criar('span', 'anexo-nome', arquivo.name || 'arquivo');
      nome.title = arquivo.name || '';
      a.nomeEl = nome;
      a.info = info;
      a.previa = previa;
      a.estadoEl = criar('span', 'anexo-estado');
      a.barra = criar('progress', 'anexo-barra');
      a.barra.max = 1;
      info.append(nome, a.estadoEl, a.barra);
      const tirar = criar('button', 'anexo-tirar', '×');
      tirar.type = 'button';
      tirar.setAttribute('aria-label', `Tirar ${arquivo.name || 'o arquivo'}`);
      tirar.addEventListener('click', () => tirarAnexo(a));
      a.li.append(previa, info, tirar);
      anexos.push(a);
      elAnexos.append(a.li);
      desenharAnexo(a);
    }
    elAnexos.hidden = !anexos.length;
    subirFila();
  }

  // um envio por vez (o servidor também só aceita um)
  async function subirFila() {
    if (subindo || !token) return;
    subindo = true;
    let novos = false; // chegou um documento novo
    const avisos = new Set(); // o que a pessoa precisa saber dos documentos desta leva (o de um não apaga o do outro)
    try {
      for (;;) {
        const a = anexos.find((x) => x.estado === 'fila');
        if (!a) break;
        a.estado = 'enviando';
        desenharAnexo(a);
        a.envio = G.enviarArquivo(token, a.arquivo, a.tipo, { senha: a.senha, aoProgresso: (f) => { a.progresso = f; desenharAnexo(a); } });
        a.senha = '';
        try {
          const r = await a.envio.promessa;
          a.id = r.id;
          tirarAvisoDaBandeja(true);
          // v0.101.0: na versão web, a foto que fica é a que o navegador preparou (outro nome, outro tamanho): a prévia
          // passa a ser ela, a mesma que a IA vê
          if (WEB || r.midia === 'documento') await usarAPreparada(a, r);
          if (a.midia === 'documento' && a.aviso) { avisos.add(a.aviso); avisarNaBandeja([...avisos].join(' ')); }
          a.estado = 'pronto';
          anunciar(`${a.nome || a.arquivo.name} pronto para mandar${a.aviso ? ` (${a.aviso})` : ''}.`);
        } catch (e) {
          if (e.cancelado) continue;
          a.estado = e.senha ? 'senha' : 'erro';
          a.erro = e.senha === 'errada' ? 'A senha não abriu.' : e.senha ? 'Tem senha:' : e.message;
        }
        a.envio = null;
        if (!anexos.includes(a)) continue;
        desenharAnexo(a);
        if (a.estado === 'senha') pedirSenha(a);
        else if (a.midia === 'documento' && a.estado === 'pronto') novos = true;
      }
    } finally { subindo = false; }
    if (novos) sugerirPedidos(); // (com a fila toda pronta: o pedido já fala de quantos são)
  }

  /**
   * v0.101.0 (versão web): o nome, o tamanho e a prévia da foto preparada (se a prévia não vier, fica a do arquivo).
   * v0.102.0: e o que o arquivo é de verdade (um WebM só de som é áudio), a duração e o som preparado (é o que a IA
   * ouve, e o que toca na mensagem).
   */
  async function usarAPreparada(a, r) {
    if (typeof r.nome === 'string' && r.nome) {
      a.nome = r.nome;
      a.nomeEl.textContent = r.nome;
      a.nomeEl.title = r.nome;
    }
    if (typeof r.tamanho === 'number' && r.tamanho > 0) a.tamanho = r.tamanho;
    if (r.midia === 'documento') { // v0.116.0: o que ele é ("PDF, 12 páginas") e o que a pessoa precisa saber
      a.midia = r.midia;
      a.sobre = typeof r.sobre === 'string' ? r.sobre.slice(0, 80) : '';
      a.aviso = typeof r.aviso === 'string' ? r.aviso.slice(0, 200) : '';
      return;
    }
    if (r.midia === 'imagem' || r.midia === 'audio' || r.midia === 'video') a.midia = r.midia;
    if (typeof r.segundos === 'number' && Number.isFinite(r.segundos) && r.segundos > 0) a.segundos = r.segundos;
    if (a.midia === 'audio') a.previa.replaceChildren(criar('span', 'anexo-icone', '♪'));
    // v0.102.0: o vídeo fica como a pessoa escolheu (o original toca na mensagem); a bandeja diz quando vai sem som
    if (a.midia === 'video') {
      a.semSom = Boolean(r.semSom);
      a.aviso = typeof r.aviso === 'string' ? r.aviso.slice(0, 200) : '';
      if (a.aviso) a.li.title = a.aviso;
      return;
    }
    try {
      const res = await api('/api/midia', { id: r.id });
      if (!res.ok || !anexos.includes(a)) return;
      const url = URL.createObjectURL(await res.blob());
      urls.add(url);
      if (a.url) { URL.revokeObjectURL(a.url); urls.delete(a.url); }
      a.url = url;
      if (a.midia !== 'imagem') return;
      const img = criar('img');
      img.alt = '';
      img.src = url;
      a.previa.replaceChildren(img);
    } catch { /* fica a prévia do arquivo */ }
  }

  // v0.116.0: o clipe pergunta o que mandar: só com fotos e vídeos na escolha, o celular abre a galeria (e não a lista de arquivos)
  const elMenuAnexar = $('menu-anexar');
  const oQueMandar = [...elMenuAnexar.querySelectorAll('button')];
  function escolherArquivo(aceita) { elArquivo.accept = aceita; elArquivo.click(); }
  function alternarMenuAnexar(aberto, { foco = false } = {}) {
    elMenuAnexar.hidden = !aberto;
    elAnexar.setAttribute('aria-expanded', String(aberto));
    if (aberto) { oQueMandar[0].focus(); trazerCamera().catch(() => { /* o toque em "Câmera" tenta de novo e diz */ }); } else if (foco) elAnexar.focus();
  }
  let trazendoCamera = null;
  /** A tela da câmera (tirar-foto.js e a folha dela) só vem para quem abre o menu. */
  function trazerCamera() {
    const trazer = (tag, props) => new Promise((ok, falha) => {
      const el = Object.assign(document.createElement(tag), props, { onload: ok, onerror: () => { el.remove(); falha(new Error('não carregou')); } });
      document.head.append(el);
    });
    if (!trazendoCamera) {
      trazendoCamera = Promise.all([trazer('link', { rel: 'stylesheet', href: '/tirar-foto.css' }), trazer('script', { src: '/tirar-foto.js' })])
        .then(() => window.GeminiTirarFoto).catch((e) => { trazendoCamera = null; throw e; });
    }
    return trazendoCamera;
  }
  async function abrirCamera() {
    if (anexos.length >= MAX_ANEXOS) { avisarNaBandeja(`No máximo ${MAX_ANEXOS} arquivos por mensagem.`); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { // este navegador não abre a câmera na página: a do aparelho
      elArquivo.setAttribute('capture', 'environment');
      escolherArquivo('image/*');
      elArquivo.removeAttribute('capture');
      return;
    }
    let camera;
    try { camera = await trazerCamera(); } catch { avisarNaBandeja('A câmera não carregou: confira a internet e tente de novo.'); return; }
    let tirou = 0;
    camera.abrir({
      cabem: () => MAX_ANEXOS - anexos.length,
      aoUsar: (foto) => { tirou++; adicionarArquivos([foto]); },
      escolher: () => escolherArquivo('image/*,video/*'),
      aoFechar: () => {
        if (!tirou) { elAnexar.focus(); return; }
        elTexto.focus();
        if (!elTexto.value.trim() && elRecebido.hidden) mostrarIdeias(deVarios(IDEIAS_DA_FOTO, tirou), 'foto', tirou > 1 ? 'O que você quer saber destas fotos?' : 'O que você quer saber desta foto?');
      },
    });
  }
  const MANDAR = Object.freeze({ camera: abrirCamera, fotos: () => escolherArquivo('image/*,video/*'), documento: () => escolherArquivo(Doc.ACEITA), audio: () => escolherArquivo('audio/*') });
  elAnexar.addEventListener('click', () => alternarMenuAnexar(elMenuAnexar.hidden));
  elMenuAnexar.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    alternarMenuAnexar(false, { foco: true });
    MANDAR[b.dataset.oQue]();
  });
  elMenuAnexar.addEventListener('keydown', (ev) => {
    const i = oQueMandar.indexOf(document.activeElement);
    const n = oQueMandar.length;
    const vai = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[ev.key];
    if (vai !== undefined) { ev.preventDefault(); oQueMandar[(vai + n) % n].focus(); }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); alternarMenuAnexar(false, { foco: true }); }
  });
  // tocar fora, sair com o Tab ou o "voltar" do Android fecha
  document.addEventListener('app-voltar', (ev) => { if (!elMenuAnexar.hidden) { ev.preventDefault(); alternarMenuAnexar(false, { foco: true }); } });
  document.addEventListener('pointerdown', (ev) => { if (!elMenuAnexar.hidden && !elMenuAnexar.contains(ev.target) && !elAnexar.contains(ev.target)) alternarMenuAnexar(false); });
  elMenuAnexar.addEventListener('focusout', (ev) => { if (ev.relatedTarget && !elMenuAnexar.contains(ev.relatedTarget) && ev.relatedTarget !== elAnexar) alternarMenuAnexar(false); });
  elArquivo.addEventListener('change', () => { adicionarArquivos(elArquivo.files); elArquivo.value = ''; });
  // colar uma foto (Ctrl+V) na caixa de mensagem
  elTexto.addEventListener('paste', (ev) => {
    const arquivos = ev.clipboardData && ev.clipboardData.files;
    if (arquivos && arquivos.length) { ev.preventDefault(); adicionarArquivos(arquivos); }
  });
  // arrastar para qualquer lugar da página
  const temArquivos = (ev) => ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files');
  let arrastos = 0;
  document.addEventListener('dragenter', (ev) => { if (!temArquivos(ev)) return; arrastos++; app.dataset.arrastando = 'true'; });
  document.addEventListener('dragleave', () => { if (--arrastos <= 0) { arrastos = 0; delete app.dataset.arrastando; } });
  document.addEventListener('dragover', (ev) => { if (temArquivos(ev)) ev.preventDefault(); });
  document.addEventListener('drop', (ev) => {
    if (!temArquivos(ev)) return;
    ev.preventDefault();
    arrastos = 0;
    delete app.dataset.arrastando;
    if (!elAnexar.disabled) adicionarArquivos(ev.dataTransfer.files);
  });

  // ---------------------------------------------------------------------------
  // v0.115.0: o que chega de outro app ("Compartilhar" › Gemini Code, ou um texto selecionado › Gemini Code no app do
  // Android): o texto vem para a caixa e os arquivos para a bandeja, numa conversa nova, com o que pedir a um toque. Nada
  // vai para a IA sozinho, e o que é de fora não ensina nada a ela (só o que a própria pessoa escreve ensina).
  // ---------------------------------------------------------------------------
  const CAIXA_DO_RECEBIDO = 'gemini-code-recebido'; // a de receber-sw.js
  const RECEBIDO_VALE_MS = 24 * 3600 * 1000;
  const IDEIAS_DO_RECEBIDO = Object.freeze({
    texto: [['Resumir', 'Resuma este texto:'], ['Explicar', 'Explique este texto de um jeito simples:'], ['É golpe?', 'Esta mensagem parece golpe? Diga os sinais e o que fazer:'],
      ['Responder', 'Escreva uma resposta para esta mensagem:'], ['Traduzir', 'Traduza para o português:']],
    voz: [['Continuar', 'Continue por escrito esta conversa que tivemos por voz:'], ['Resumir', 'Resuma esta conversa que tivemos por voz:'], ['O que ficou combinado', 'Liste o que ficou combinado e o que falta fazer nesta conversa:']],
    imagem: [['O que é isto?', 'O que aparece nesta foto?'], ['Ler o texto', 'Escreva o texto que aparece nesta foto.'], ['É golpe?', 'Isto parece golpe? Diga os sinais e o que fazer.']],
    audio: [['Transcrever', 'Transcreva este áudio, com a pontuação certa.'], ['Resumir', 'Resuma o que dizem neste áudio.'], ['Responder', 'Escreva uma resposta para o que dizem neste áudio.']],
    video: [['Resumir', 'Resuma o que acontece neste vídeo.'], ['Transcrever', 'Transcreva o que dizem neste vídeo.']],
  });
  /** v0.116.0: a foto que a pessoa acabou de tirar no chat. */
  const IDEIAS_DA_FOTO = Object.freeze([IDEIAS_DO_RECEBIDO.imagem[0], ['Ler o texto', 'Escreva o texto que aparece nesta foto.'], ['Resolver', 'Resolva o exercício desta foto e explique cada passo.'],
    ['Traduzir', 'Traduza para o português o texto que aparece nesta foto.'], IDEIAS_DO_RECEBIDO.imagem[2]]);
  /** Com mais de uma foto (ou vídeo, ou áudio), o pedido fala de todas. */
  const deVarios = (ideias, quantos) => (quantos > 1 ? ideias.map(([nome, frase]) => [nome, frase.replace(/\b([nd]?)est([ae]) (foto|vídeo|áudio)/g, (_, de, g, oQue) => `${de}est${g === 'a' ? 'as' : 'es'} ${oQue}s`)]) : ideias);
  const elRecebido = $('recebido');
  const deFora = []; // as frases dos textos que chegaram enquanto esta página está aberta
  /** Esta mensagem leva um texto que veio de outro app? Uma frase dele basta: mexer no resto não o torna da pessoa. */
  const temDeFora = (texto) => deFora.some((t) => texto.includes(t));
  const frasesDe = (t) => { const f = t.split(/[\n.!?;]+/).map((x) => x.trim()).filter((x) => x.length >= 12).slice(0, 500); return f.length ? f : [t]; };
  /**
   * Sem o que a pessoa não vê: os caracteres de controle e de direção, os de largura zero e os "tags", que escondem ordens
   * para a IA no meio de um texto comum. A quebra de linha e o que junta um emoji ficam.
   */
  const soVisivel = (t) => String(t || '').replace(/\r\n?|[\u2028\u2029]/g, '\n')
    // eslint-disable-next-line no-control-regex -- é justamente o que sai
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/gu, '').trim();

  /** Pega o que chegou, uma vez só (a caixa some). @returns {Promise<{ texto: string, arquivos: File[], fora: number, cortado: boolean } | null>} */
  async function pegarRecebido() {
    const doApp = window.GeminiApp && window.GeminiApp.recebido ? await window.GeminiApp.recebido() : null;
    if (doApp) return doApp;
    if (typeof caches === 'undefined' || !await caches.has(CAIXA_DO_RECEBIDO)) return null;
    const caixa = await caches.open(CAIXA_DO_RECEBIDO);
    const nota = await caixa.match('/recebido/nota');
    const d = nota ? await nota.json().catch(() => null) : null;
    const vale = Boolean(d) && Date.now() - Number(d.quando) < RECEBIDO_VALE_MS;
    const arquivos = [];
    for (let i = 0; vale && i < Math.min(Number(d.arquivos) || 0, MAX_ANEXOS); i++) {
      const r = await caixa.match(`/recebido/${i}`);
      if (!r) continue;
      let nome = '';
      try { nome = decodeURIComponent(r.headers.get('x-nome') || ''); } catch { /* um nome que não se lê */ }
      const b = await r.blob();
      arquivos.push(new File([b], nome || 'arquivo', { type: b.type }));
    }
    await caches.delete(CAIXA_DO_RECEBIDO);
    return vale ? { texto: String(d.texto || ''), arquivos, fora: Number(d.fora) || 0, cortado: d.cortado === true, daqui: d.daqui === 'voz' ? 'voz' : false } : null;
  }

  let recebendo = false;
  async function receberDeFora(chegou) {
    // trancado (a senha do app), sem o gemini-code ligado ou sem a chave da página: fica guardado até a página abrir de verdade
    if (!abriu || recebendo) return;
    recebendo = true;
    try {
      // no meio de uma resposta, espera ela acabar (até lá continua guardado: fechar a página não perde)
      if (chegou && (ocupado || esperando)) avisarNoMeio('O que chegou do outro app entra aqui quando esta resposta terminar.');
      while (ocupado || esperando) await new Promise((ok) => { setTimeout(ok, 300); });
      const r = await pegarRecebido();
      if (!r) return;
      const texto = soVisivel(r.texto);
      if (!texto && !r.arquivos.length) { if (r.fora) avisarNaBandeja('O que o outro app mandou não abriu ou é grande demais para o chat.'); return; }
      await rascunhoVoltou;
      if (conversaAtual || elLista.children.length) await comecarNova();
      if (texto) {
        deFora.push(...frasesDe(texto));
        if (!elTexto.value.includes(texto)) escreverNaCaixa([elTexto.value.trimEnd(), texto].filter(Boolean).join('\n\n')); // (compartilhar duas vezes não repete)
      }
      adicionarArquivos(r.arquivos);
      mostrarRecebido(r.arquivos.length ? G.tipoDoArquivo(r.arquivos[0]).midia || 'imagem' : r.daqui === 'voz' ? 'voz' : 'texto', r);
    } catch { avisarNaBandeja('Não consegui abrir o que veio do outro app. Compartilhe de novo.'); } finally { recebendo = false; }
  }
  /** A faixa com o que pedir: tocar só escreve o pedido no começo da caixa (outra ideia entra no lugar dele). */
  function mostrarIdeias(lista, desenho, texto, sobre = '') {
    let pedido = '';
    elRecebido.dataset.sobre = sobre;
    const ideias = lista.map(([nome, frase]) => {
      const b = criar('button', 'sugestao', nome);
      b.type = 'button';
      b.addEventListener('click', () => {
        const resto = pedido && elTexto.value.startsWith(pedido) ? elTexto.value.slice(pedido.length).trimStart() : elTexto.value;
        pedido = frase;
        escreverNaCaixa(resto ? `${frase}\n\n${resto}` : frase);
        elTexto.focus();
        elTexto.setSelectionRange(frase.length, frase.length);
        elTexto.scrollTop = 0;
      });
      return b;
    });
    $('recebido-ideias').replaceChildren(...ideias);
    const antes = elRecebido.querySelector('.ladrilho');
    if (antes) antes.remove();
    elRecebido.prepend(D.ladrilho(desenho, document));
    elRecebido.hidden = false;
    $('recebido-texto').textContent = texto;
  }
  /** v0.116.0: os documentos que a pessoa escolheu estão prontos, e ela ainda não escreveu nada. */
  function sugerirPedidos() {
    if (elTexto.value.trim() || (!elRecebido.hidden && elRecebido.dataset.sobre !== 'documentos')) return;
    const nomes = anexos.filter((a) => a.midia === 'documento' && a.estado === 'pronto').map((a) => a.nome);
    if (nomes.length) mostrarIdeias(Doc.ideias(nomes), 'documento', `O que você quer fazer com ${nomes.length > 1 ? 'estes documentos' : 'este documento'}?`, 'documentos');
    else elRecebido.hidden = true;
  }
  function mostrarRecebido(tipo, { arquivos, fora, cortado, daqui = false }) {
    const veio = tipo === 'voz' ? 'O que vocês disseram por voz está na caixa. O que você quer fazer com isso?' : `${tipo === 'video' ? 'O vídeo' : 'A foto'} da câmera está aqui. O que você quer saber?`;
    const texto = [daqui ? veio : 'Chegou de outro app: confira antes de mandar.', cortado ? 'O texto era grande demais: veio só o começo.' : '',
      fora ? (fora === 1 ? 'Um arquivo ficou de fora: não abriu ou não coube.' : `${fora} arquivos ficaram de fora: não abriram ou não couberam.`) : ''].filter(Boolean).join(' ');
    const ideias = tipo === 'documento' ? Doc.ideias(arquivos.map((a) => a.name)) : deVarios(IDEIAS_DO_RECEBIDO[tipo], arquivos.length);
    mostrarIdeias(ideias, !daqui ? 'receber' : tipo === 'voz' ? 'microfone' : tipo === 'video' ? 'video' : 'foto', texto);
  }
  $('btn-recebido-fechar').addEventListener('click', () => { elRecebido.hidden = true; elTexto.focus(); });
  /** Apagou tudo o que chegou: a faixa que falava disso vai junto. */
  function seOQueChegouSaiu() { if (!elTexto.value.trim() && !anexos.length) elRecebido.hidden = true; }

  // ---------------------------------------------------------------------------
  // v0.65.0: as conversas guardadas, como no ChatGPT — a lista do lado (no celular, desliza por cima), buscar,
  // abrir uma antiga e continuar, e o menu de cada uma (renomear, fixar, exportar, apagar)
  // ---------------------------------------------------------------------------
  const elListaConversas = $('lista-conversas');
  const elBusca = $('busca-conversas');
  const elFundoLateral = $('fundo-lateral');
  const elBtnConversas = $('btn-conversas');
  const dlgConversa = $('dlg-conversa');
  const CELULAR = window.matchMedia('(max-width: 900px)');
  const PELO_TOQUE = window.matchMedia('(pointer: coarse)');
  const noCelular = () => CELULAR.matches;
  const elLateral = $('lateral');
  const elPrincipal = document.querySelector('.principal');
  let conversaAtual = null; // { id, titulo } (null: uma conversa nova, ainda não guardada)
  let conversasVistas = [];
  const POUCAS_CONVERSAS = 5;
  const elFuncoes = $('menu-funcoes');
  const elAjustes = $('menu-ajustes');
  let mexeuNasFuncoes = false;
  let listaLida = false;
  /** v0.113.0: com poucas conversas sobra espaço na gaveta: as funções já vêm abertas embaixo (quem abriu ou fechou por conta
   *  própria fica com a escolha dele). v0.115.0: só com a lista lida; a gaveta aberta antes disso achava que não havia nenhuma. */
  let abriuSozinhoEm = -Infinity;
  function arrumarFuncoes() {
    if (!listaLida || mexeuNasFuncoes || elBusca.value.trim()) return;
    const abrir = conversasVistas.length <= POUCAS_CONVERSAS;
    if (abrir && !elFuncoes.open) abriuSozinhoEm = performance.now();
    elFuncoes.open = abrir;
  }
  elFuncoes.querySelector('summary').addEventListener('click', (ev) => {
    // v0.116.0: quem tocou em "Funções" bem na hora em que elas se abriram sozinhas queria abrir: esse toque não fecha
    if (!mexeuNasFuncoes && elFuncoes.open && ev.timeStamp - abriuSozinhoEm < 400) ev.preventDefault();
    mexeuNasFuncoes = true;
  });
  // v0.115.0: um aberto por vez, senão os dois juntos tomam o lugar da lista de conversas numa tela baixa
  for (const [um, outro] of [[elFuncoes, elAjustes], [elAjustes, elFuncoes]]) um.addEventListener('toggle', () => { if (um.open) outro.open = false; });

  function atualizarTitulo() {
    if (avisoNoTitulo) return; // "A resposta está pronta" fica até a pessoa voltar
    document.title = conversaAtual && conversaAtual.titulo ? `${conversaAtual.titulo} — Gemini Code` : 'Gemini Code — chat';
  }
  function alternarLateral(abrir) {
    if (noCelular()) {
      const sim = abrir !== undefined ? abrir : app.dataset.lateral !== 'aberta';
      if (sim) app.dataset.lateral = 'aberta'; else delete app.dataset.lateral;
      elFundoLateral.hidden = !sim;
      elBtnConversas.setAttribute('aria-expanded', String(sim));
      // v0.79.0: aberta no celular, a conversa atrás fica inerte (o Tab não passa para trás da gaveta); ao fechar com o
      // foco lá dentro, ele volta ao botão Conversas (não se perde no fim da página)
      const focoDentro = elLateral.contains(document.activeElement);
      elPrincipal.inert = sim;
      if (sim) {
        arrumarFuncoes();
        carregarConversas();
        // v0.115.0: num aparelho de toque, o foco num campo abre o teclado em cima da lista: ele fica no primeiro botão
        (PELO_TOQUE.matches ? $('btn-nova-lateral') : elBusca).focus({ preventScroll: true });
      } else if (focoDentro) elBtnConversas.focus({ preventScroll: true });
      return;
    }
    const fechar = abrir !== undefined ? !abrir : app.dataset.lateral !== 'fechada';
    if (fechar) app.dataset.lateral = 'fechada'; else delete app.dataset.lateral;
    elBtnConversas.setAttribute('aria-expanded', String(!fechar));
    try { localStorage.setItem('gc-lateral', fechar ? 'fechada' : 'aberta'); } catch { /* sem armazenamento */ }
  }
  elBtnConversas.addEventListener('click', () => alternarLateral());
  // v0.105.0: o atalho "Conversas" (o app do Android, o app instalado) abre a lista das conversas guardadas
  function mostrarLista() {
    if (noCelular() || app.dataset.lateral === 'fechada') alternarLateral(true);
    if (!noCelular()) elBusca.focus({ preventScroll: true });
  }
  $('btn-fechar-lateral').addEventListener('click', () => alternarLateral(false));
  elFundoLateral.addEventListener('click', () => alternarLateral(false));
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && app.dataset.lateral === 'aberta' && !document.querySelector('dialog[open]')) alternarLateral(false); });
  $('btn-nova-lateral').addEventListener('click', () => { if (noCelular()) alternarLateral(false); elNova.click(); });
  const lateralDoComputador = () => {
    try { if (localStorage.getItem('gc-lateral') === 'fechada') app.dataset.lateral = 'fechada'; } catch { /* sem armazenamento */ }
  };
  if (!noCelular()) lateralDoComputador();
  elBtnConversas.setAttribute('aria-expanded', String(!noCelular() && app.dataset.lateral !== 'fechada'));
  // v0.79.0: girar o tablet ou mudar o tamanho da janela com a gaveta aberta não deixa a conversa inerte nem o fundo escuro
  CELULAR.addEventListener('change', () => {
    elPrincipal.inert = false;
    elFundoLateral.hidden = true;
    if (app.dataset.lateral === 'aberta') delete app.dataset.lateral;
    if (!noCelular()) lateralDoComputador();
    elBtnConversas.setAttribute('aria-expanded', String(!noCelular() && app.dataset.lateral !== 'fechada'));
  });

  const inicioDoDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  function grupoDe(e, hoje) {
    if (e.fixada) return 'Fixadas';
    const dias = Math.round((inicioDoDia(hoje) - inicioDoDia(new Date(e.atualizadaEm))) / 86400000);
    if (dias <= 0) return 'Hoje';
    if (dias === 1) return 'Ontem';
    if (dias < 7) return 'Últimos 7 dias';
    if (dias < 30) return 'Últimos 30 dias';
    return 'Mais antigas';
  }
  function desenharConversas(lista) {
    conversasVistas = lista;
    const buscando = Boolean(elBusca.value.trim());
    elListaConversas.replaceChildren();
    $('conversas-vazio').hidden = lista.length > 0 || buscando;
    if (buscando && !lista.length) elListaConversas.append(criar('p', 'conversas-vazio', 'Nenhuma conversa com isso.'));
    const hoje = new Date();
    let grupo = null;
    for (const e of lista) {
      const g = grupoDe(e, hoje);
      if (g !== grupo) { grupo = g; elListaConversas.append(criar('div', 'grupo-conversas', g)); }
      const item = criar('div', `item-conversa${conversaAtual && conversaAtual.id === e.id ? ' atual' : ''}`);
      item.dataset.id = e.id;
      const abrir = criar('button', 'abrir-conversa', e.titulo);
      abrir.type = 'button';
      abrir.title = e.titulo;
      if (conversaAtual && conversaAtual.id === e.id) abrir.setAttribute('aria-current', 'page');
      if (e.aliado) abrir.append(' ', criar('span', 'com-aliado', e.aliado)); // o espaço é para quem ouve a página
      abrir.addEventListener('click', () => abrirConversa(e.id));
      const menu = criar('button', 'menu-conversa', '⋯');
      menu.type = 'button';
      menu.setAttribute('aria-label', `Opções da conversa "${e.titulo}"`);
      menu.addEventListener('click', () => menuDaConversa(e));
      item.append(abrir, menu);
      elListaConversas.append(item);
    }
  }
  let pedidoDaLista = 0;
  async function carregarConversas() {
    if (!token) return;
    const n = ++pedidoDaLista;
    try {
      const r = await api('/api/conversas/lista', { busca: elBusca.value.trim() });
      if (!r.ok || n !== pedidoDaLista) return;
      const d = await r.json();
      if (n !== pedidoDaLista) return;
      // o servidor sabe qual está aberta (outra aba pode ter trocado)
      if (!d.atual) conversaAtual = null;
      else if (!conversaAtual || conversaAtual.id !== d.atual) {
        const e = (d.conversas || []).find((x) => x.id === d.atual);
        conversaAtual = { id: d.atual, titulo: e ? e.titulo : '' };
      } else {
        const e = (d.conversas || []).find((x) => x.id === d.atual);
        if (e) conversaAtual.titulo = e.titulo;
      }
      atualizarTitulo();
      desenharConversas(d.conversas || []);
    } catch { /* sem conexão: a lista fica como estava */ }
    if (listaLida || n !== pedidoDaLista) return;
    listaLida = true;
    if (noCelular() && app.dataset.lateral === 'aberta') arrumarFuncoes();
  }
  let esperaDaBusca = null;
  elBusca.addEventListener('input', () => { clearTimeout(esperaDaBusca); esperaDaBusca = setTimeout(carregarConversas, 250); });
  // só daqui para baixo: a lista usa o pedidoDaLista, que ainda não existia lá em cima (o atalho abria a gaveta vazia)
  if (G.abertura && G.abertura.painel === 'conversas') mostrarLista();

  async function abrirConversa(id) {
    if (conversaAtual && conversaAtual.id === id) { if (noCelular()) alternarLateral(false); return; }
    if (ocupado || esperando) { avisarNoMeio('Espere a resposta terminar para trocar de conversa.'); return; }
    let d;
    try {
      const r = await api('/api/conversas/abrir', { id });
      d = await r.json().catch(() => ({}));
      if (!r.ok) { aviso(d.erro || 'Não consegui abrir essa conversa.'); return; }
    } catch { aviso('Sem conexão com o agente.'); return; }
    guardarRascunho(true); // v0.107.0: o que estava escrito fica com a conversa de antes; o desta volta para a caixa
    elTexto.value = '';
    ajustarAltura();
    correcao.fechar();
    conversaAtual = d.conversa || { id, titulo: '' };
    limparTela();
    if (!elAliadoCaixa.hidden) { aliadoAtual = d.aliado || null; elSelAliado.value = aliadoAtual || ''; }
    trocarSugestoes(Array.isArray(d.sugestoes) && d.sugestoes.length ? d.sugestoes : SUGESTOES_PADRAO);
    lerQuem(); // v0.100.0: a conversa pode ser com um aliado de modelo próprio
    await carregar({ substituir: true });
    if (d.aviso) aviso(d.aviso);
    if (noCelular()) alternarLateral(false);
    atualizarTitulo();
    desenharConversas(conversasVistas);
    anunciar(`Conversa aberta: ${conversaAtual.titulo}`);
  }

  // o menu ⋯ de uma conversa: a ação e o nome digitado são DESTA vez (G.abrirDialogo), mesmo com toques rápidos
  async function menuDaConversa(e) {
    const { valor: acao, dados: nome } = await G.abrirDialogo(dlgConversa, {
      antes: () => {
        $('conversa-compartilhar').hidden = !G.podeCompartilhar(new File([''], 'conversa.txt', { type: 'text/plain' }));
        $('conversa-nome').value = e.titulo;
        $('conversa-fixar').textContent = e.fixada ? 'Tirar do topo' : 'Fixar no topo';
      },
      ler: () => $('conversa-nome').value,
    });
    if (!acao) return;
    try {
      if (acao === 'renomear') {
        const titulo = String(nome || '').trim();
        if (!titulo || titulo === e.titulo) return;
        await pedirConversas('/api/conversas/renomear', { id: e.id, titulo });
        anunciar('Nome trocado.');
      } else if (acao === 'fixar') {
        await pedirConversas('/api/conversas/fixar', { id: e.id, fixada: !e.fixada });
      } else if (acao === 'exportar') {
        const d = await pedirConversas('/api/conversas/exportar', { id: e.id });
        G.baixarArquivo(new Blob([d.markdown], { type: 'text/markdown;charset=utf-8' }), `${nomeDeArquivo(d.titulo)}.md`);
        anunciar('Conversa exportada (o arquivo foi para os downloads).');
      } else if (acao === 'compartilhar') { // num arquivo de texto, que qualquer app abre
        const d = await pedirConversas('/api/conversas/exportar', { id: e.id });
        await G.compartilhar({ arquivo: new File([d.markdown], `${nomeDeArquivo(d.titulo)}.txt`, { type: 'text/plain' }) });
      } else if (acao === 'apagar') {
        if (!window.confirm(`Apagar a conversa "${e.titulo}"? Ela sai da lista e não volta.`)) return;
        const d = await pedirConversas('/api/conversas/apagar', { id: e.id });
        if (d.eraAAtual) { conversaAtual = null; limparTela(); atualizarTitulo(); }
        anunciar('Conversa apagada.');
      }
    } catch (err) { aviso(err.message || 'Sem conexão com o agente.'); }
    carregarConversas();
  }
  const nomeDeArquivo = (t) => String(t || 'conversa').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'conversa';
  async function pedirConversas(caminho, corpo) {
    const r = await api(caminho, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
    return d;
  }

  marcarOcupado(false);
  const pronto = carregar().catch(() => {});
  /** v0.107.0: "Abrir no chat" do widget e "Nova conversa" do ícone do app do Android. */
  async function atenderPedido(p) {
    if (p.id) await abrirConversa(p.id);
    else if (p.nova && (conversaAtual || elLista.children.length)) await comecarNova();
    if (p.recebido.endsWith('=nao')) avisarNaBandeja('O que você compartilhou não coube no espaço deste aparelho.');
    else await receberDeFora(Boolean(p.recebido)); // sempre: com a página trancada, o que chegou espera a senha (e a página abre de novo)
  }
  pronto.then(async () => {
    await atenderPedido(pedidoDoApp);
    atendeuOEndereco = true;
    carregarConversas();
    lerQuem();
  });
  // com a página já aberta, só o fim do endereço muda: ela atende sem recarregar
  window.addEventListener('hashchange', () => {
    const p = lerPedidoDoApp();
    if (G.lerToken() !== token) { // o site do Termux foi ligado de novo, com outra chave: a página recomeça com ela
      const parte = p.id ? `c=${p.id}` : p.nova ? 'nova' : p.modo ? `modo=${p.modo}` : p.lista ? 'painel=conversas' : p.recebido;
      if (parte) history.replaceState(null, '', `${location.pathname}#${parte}`);
      location.reload();
      return;
    }
    limparEndereco(p);
    const qual = p.modo === 'normal' ? '' : p.modo;
    if (p.modo && qual !== modo && [...elSelModo.options].some((o) => o.value === qual)) {
      elSelModo.value = qual;
      elSelModo.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (p.lista) mostrarLista();
    pronto.then(() => atenderPedido(p));
  });
  // v0.104.0: a página /funcoes abre o chat com o pedido já escrito ("#pedido=Cria um modelo 3D de "), para a pessoa
  // completar e mandar: nada sai sozinho. A regra é a do pedidoDe de funcoes-nucleo.js (sem controles, uma linha, curto).
  const pedidoInicial = (() => {
    const m = /[#&]pedido=([^&]*)/.exec(location.hash || '');
    if (!m) return '';
    let t;
    try { t = decodeURIComponent(m[1]); } catch { return ''; }
    // eslint-disable-next-line no-control-regex
    return t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').slice(0, 300).replace(/^\s+/, '');
  })();
  /** Põe um pedido começado na caixa, com o cursor no fim. O que a pessoa já tinha escrito não se perde. */
  function escreverPedido(texto) {
    if (!elTexto.value) elTexto.value = texto;
    ajustarAltura();
    elTexto.focus();
    try { elTexto.setSelectionRange(elTexto.value.length, elTexto.value.length); } catch { /* sem seleção */ }
  }
  if (pedidoInicial) {
    pronto.then(() => escreverPedido(pedidoInicial));
    try { history.replaceState(null, '', location.pathname); } catch { /* fica na barra */ }
  } else if (ponteiroFino) elTexto.focus();
})();
