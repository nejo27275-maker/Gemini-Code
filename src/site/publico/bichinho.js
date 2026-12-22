/* bichinho.js (v0.99.0) — a página do bichinho companheiro do gemini-code:
 *  - o Tuim (o passarinho de tela) desenhado com as formas fixas do BichinhoNucleo, numa animação que nunca para de
 *    variar: o núcleo sorteia a próxima (o jeito de mexer, os olhos, o bico, o efeito, a velocidade e a paleta) pelo
 *    que está acontecendo (parado, digitando, pensando, falando, ouvindo, comendo...), pelo humor e pelo assunto;
 *  - as necessidades (barriga, energia, alegria) passam com o tempo e param no piso: ele nunca adoece nem morre, e ao
 *    voltar continua de onde parou (com saudade, se a pessoa ficou longe);
 *  - a conversa: o chat do site (ou da versão web) com o jeito do bichinho (o nome que a pessoa deu, o humor, o
 *    assunto), a resposta no balão e, se a pessoa quiser, em voz alta (a voz do navegador);
 *  - chamar pelo nome: com a página aberta e a tela ligada, o reconhecimento de voz do navegador escuta, e a frase que
 *    começa pelo nome vira a pergunta (o reconhecimento do Chrome usa o serviço online do Google);
 *  - levar para outro aparelho: um código (sem servidor no meio).
 * Tudo fica neste navegador (localStorage) e passa pelo núcleo ao ler. A página é montada elemento por elemento
 * (textContent, createElementNS); o que vem da IA passa pelo Markdown seguro do comum.js. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const N = window.BichinhoNucleo;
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
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) el.append(f);
    return el;
  };
  const svgEl = (tag) => document.createElementNS(N.SVG_NS, tag);

  const CHAVE = N.CHAVE_LOCAL;
  const CHAVE_ESTRAGADO = `${CHAVE}-estragado`; // a cópia do que não abriu (nunca gravamos por cima sem guardar antes)
  const CHAVE_PREF = `${CHAVE}-pref`; // falar as respostas, chamar pelo nome
  const MAX_FALAS = 40; // a conversa na página (a mais nova primeiro); a conversa inteira fica no chat
  const BALAO_MAX = 280;
  const PRAZO_DIGITANDO_MS = 2500;
  const PRAZO_PERGUNTA_MS = 8000; // chamou só o nome: a próxima frase, até 8 s, é a pergunta
  const GUARDAR_A_CADA_MS = 60000;
  const ESPERA_ESCUTA_MS = [300, 600, 1200, 2400, 4000]; // a escuta parou sem ouvir nada: volta, cada vez mais devagar

  const HUMOR = Object.freeze({
    radiante: ['radiante', 'Está ótimo: converse, brinque ou faça carinho.'],
    contente: ['contente', 'Toque nele para fazer carinho.'],
    'com-fome': ['com fome', 'Que tal dar comida?'],
    cansado: ['cansado', 'Ele precisa descansar: toque em Dormir.'],
    'com-saudade': ['com saudade', 'Ele sentiu a sua falta: brinque ou converse com ele.'],
    dormindo: ['dormindo', 'Toque em Acordar quando quiser (ou converse, que ele acorda).'],
  });
  const RECUSA = Object.freeze({
    dormindo: 'Zzz… estou dormindo. Toque em Acordar primeiro.',
    cheio: 'Estou de barriga cheia!',
    cansado: 'Estou cansado demais para brincar… vamos descansar?',
  });
  const FRASE_DA_ACAO = Object.freeze({
    comer: ['Hum, que delícia!', 'Obrigado pela comida!', 'Nham nham!'],
    brincar: ['Eba, vamos brincar!', 'De novo, de novo!', 'Essa foi boa!'],
    carinho: ['Hihi, que bom!', 'Gostei!', 'Mais um pouquinho?'],
    dormir: ['Boa noite… zzz'],
    acordar: ['Bom dia! Dormi bem.', 'Acordei!'],
    saudade: ['Você voltou! Que saudade!', 'Oba, você voltou!'],
  });

  const est = {
    estado: N.estadoNovo(Date.now()),
    estragado: false, // o guardado não abriu e a cópia não coube: nada é gravado por cima
    anim: null, // a animação na tela (a chave dela não se repete na próxima)
    semente: 1,
    modo: 'ocioso', // o que está acontecendo: ocioso, digitando, pensando, falando, ouvindo
    temaAoVivo: '', // o assunto do que está sendo escrito ou conversado agora (antes de ir para o guardado)
    timer: 0,
    timerDigitando: 0,
    timerBalao: 0,
    ocupado: false, // uma conversa em andamento
    falando: false, // a voz do navegador lendo a resposta
    vezDaFala: 0,
    fala: null, // v0.103.0: a resposta que é dita enquanto chega
    ditado: null, // o reconhecimento do botão do microfone
    preparandoDitado: false,
    escutar: false, // "Chamar pelo nome" ligado
    escuta: null, // o reconhecimento que espera o nome
    timerEscuta: 0,
    pausas: 0, // quantas vezes seguidas a escuta parou sem ouvir nada
    conferido: false, // o microfone já estava liberado (um "not-allowed" então é do reconhecedor)
    esperandoPergunta: 0, // até quando a próxima frase é a pergunta (chamou só o nome)
    falar: false, // "Falar as respostas"
    desvio: 0, // só nos testes (__bichinho.avancar): o relógio adiantado
  };
  const agora = () => Date.now() + est.desvio;
  const nivel = () => N.nivelDe(est.estado.xp);
  const um = (lista) => lista[Math.floor(Math.random() * lista.length)];

  function status(texto, erro = false) {
    const s = $('status');
    s.textContent = texto || '';
    s.classList.toggle('erro', Boolean(texto) && erro);
  }
  function vibrar(padrao) {
    try {
      if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(padrao);
    } catch { /* sem vibração */ }
  }

  // ---------------------------------------------------------------------------
  // Guardar (localStorage) e continuar de onde parou
  // ---------------------------------------------------------------------------
  function carregar() {
    let bruto;
    try { bruto = localStorage.getItem(CHAVE); } catch { bruto = null; }
    const r = N.lerGuardado(bruto, agora());
    est.estado = r.estado;
    est.estragado = false;
    if (r.estragado && bruto) {
      let copiou;
      try { localStorage.setItem(CHAVE_ESTRAGADO, bruto); copiou = true; } catch { copiou = false; }
      if (copiou) status('O bichinho guardado neste navegador não abriu (estragado ou de outra versão): guardei uma cópia à parte e comecei um novo.', true);
      else {
        est.estragado = true;
        status('O bichinho guardado neste navegador não abriu, e não coube uma cópia: para não perder, nada é gravado por cima.', true);
      }
    }
    return r;
  }
  function salvar() {
    if (est.estragado) return false;
    try {
      localStorage.setItem(CHAVE, JSON.stringify(est.estado));
      return true;
    } catch {
      status('Não deu para guardar o bichinho neste navegador (sem espaço?). Use "Levar" para copiar o código dele.', true);
      return false;
    }
  }
  function carregarPref() {
    try {
      const x = JSON.parse(localStorage.getItem(CHAVE_PREF) || 'null');
      if (x && typeof x === 'object') return { falar: x.falar === true, nome: x.nome === true };
    } catch { /* sem preferências */ }
    return { falar: false, nome: false };
  }
  function salvarPref() {
    try { localStorage.setItem(CHAVE_PREF, JSON.stringify({ falar: est.falar, nome: est.escutar })); } catch { /* fica só nesta vez */ }
  }
  /** O tempo que passou (só com a página à vista: longe dos olhos, ele sente saudade). */
  function passar() {
    const r = N.passarTempo(est.estado, agora());
    est.estado = r.estado;
    salvar();
    atualizar();
    return r;
  }

  // ---------------------------------------------------------------------------
  // O desenho
  // ---------------------------------------------------------------------------
  const svg = svgEl('svg');
  svg.setAttribute('viewBox', '0 0 200 200');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const gFundo = svgEl('g');
  const gTuim = svgEl('g');
  const gEfeitos = svgEl('g');
  gFundo.setAttribute('class', 'fundo');
  gEfeitos.setAttribute('class', 'efeitos');
  gFundo.append(...N.construir(document, N.formaDoTuim().fundo));
  svg.append(gFundo, gTuim, gEfeitos);
  $('btn-tuim').append(svg);

  function desenhar() {
    const a = est.anim;
    if (!a) return;
    svg.setAttribute('class', `tuim-svg cor-${est.estado.cor} paleta-${a.paleta}`);
    gTuim.setAttribute('class', `tuim corpo-${a.corpo} vel-${a.velocidade}${est.modo === 'falando' ? ' falando' : ''}`);
    gTuim.replaceChildren(...N.construir(document, N.formaDoTuim({ olhos: a.olhos, bico: a.bico, enfeite: est.estado.enfeite }).corpo));
    gEfeitos.replaceChildren(...N.particulasDoEfeito(a.efeito, a.semente).map((p) => {
      const lugar = svgEl('g');
      lugar.setAttribute('transform', p.transform);
      const mexe = svgEl('g');
      mexe.setAttribute('class', `part mexe-${p.mexe} atraso-${p.atraso}`);
      mexe.append(...N.construir(document, p.forma));
      lugar.append(mexe);
      return lugar;
    }));
  }
  /**
   * A próxima animação: o acontecimento (`evento`) agora e, quando ela acabar, a de novo pelo que estiver acontecendo
   * (est.modo). Nunca a mesma duas vezes seguidas. Com a página escondida, para (volta ao aparecer).
   */
  function tocar(evento) {
    clearTimeout(est.timer);
    est.anim = N.proximaAnimacao({
      evento, tema: est.temaAoVivo || est.estado.tema, humor: N.humorDe(est.estado), semente: est.semente,
      anterior: est.anim ? est.anim.chave : '',
    });
    est.semente = est.anim.semente;
    desenhar();
    if (!document.hidden) est.timer = setTimeout(() => tocar(est.modo), est.anim.duracaoMs);
  }
  function mudarModo(modo) {
    if (est.modo === modo) return;
    est.modo = modo;
    tocar(modo);
  }

  // ---------------------------------------------------------------------------
  // O que aparece: o balão, o humor, as barras
  // ---------------------------------------------------------------------------
  function balao(texto, { pensando = false, some = 0 } = {}) {
    const b = $('balao');
    const t = String(texto || '');
    clearTimeout(est.timerBalao);
    b.hidden = !t;
    b.classList.toggle('pensando', pensando);
    b.textContent = t.length > BALAO_MAX ? `${t.slice(0, BALAO_MAX - 1)}…` : t;
    if (t && some) est.timerBalao = setTimeout(() => { b.hidden = true; }, some);
  }
  function atualizar() {
    const e = est.estado;
    const hu = N.humorDe(e);
    const [humor, dica] = HUMOR[hu] || HUMOR.contente;
    const mudar = (id, texto) => { if ($(id).textContent !== texto) $(id).textContent = texto; };
    mudar('subtitulo', `${e.nomeDaIA} · ${e.nomeDoAparelho} · nível ${nivel()}`);
    const assunto = e.tema !== 'geral' && N.TEMAS[e.tema] ? ` Assunto: ${N.TEMAS[e.tema].nome}.` : '';
    mudar('humor', `${e.nomeDaIA} está ${humor}. ${dica}${assunto}`);
    for (const k of ['fome', 'energia', 'alegria']) {
      const p = $(`b-${k}`);
      const v = Math.round(e[k]);
      if (Number(p.value) !== v) p.value = v;
      p.setAttribute('aria-valuetext', `${v} de 100`);
    }
    mudar('btn-dormir', e.dormindo ? 'Acordar' : 'Dormir');
    document.title = `Gemini Code — ${e.nomeDaIA} (bichinho)`; // o começo igual ao das outras páginas (o app instalado)
    $('chk-nome').parentElement.lastChild.textContent = `Chamar pelo nome (“${e.nomeDaIA}”)`;
  }

  // ---------------------------------------------------------------------------
  // As ações da pessoa
  // ---------------------------------------------------------------------------
  function agirCom(acao) {
    let r;
    try { r = N.agir(est.estado, acao, agora()); } catch { return null; }
    est.estado = r.estado;
    salvar();
    atualizar();
    if (r.recusou) {
      balao(RECUSA[r.recusou], { some: 4000 });
      status(RECUSA[r.recusou]);
    } else if (r.subiu) {
      balao(`Subi para o nível ${r.nivel}!`, { some: 5000 });
      status(`${est.estado.nomeDaIA} subiu para o nível ${r.nivel}!`);
      vibrar([30, 40, 30]);
    } else if (Object.prototype.hasOwnProperty.call(FRASE_DA_ACAO, r.evento) && acao !== 'conversar') {
      balao(um(FRASE_DA_ACAO[r.evento]), { some: 3500 });
      status('');
    }
    if (acao !== 'conversar') { tocar(r.evento); vibrar(15); }
    return r;
  }
  $('btn-tuim').addEventListener('click', () => agirCom('carinho'));
  $('btn-comer').addEventListener('click', () => agirCom('comer'));
  $('btn-brincar').addEventListener('click', () => agirCom('brincar'));
  $('btn-dormir').addEventListener('click', () => agirCom(est.estado.dormindo ? 'acordar' : 'dormir'));

  // ---------------------------------------------------------------------------
  // A conversa
  // ---------------------------------------------------------------------------
  const lista = $('falas');
  function fala(classe, texto) {
    const li = h('li', { class: `fala ${classe}` });
    if (classe === 'ia' && G) li.append(G.montarMarkdown(G.analisarMarkdown(texto))); else li.textContent = texto;
    lista.prepend(li);
    while (lista.children.length > MAX_FALAS) lista.lastElementChild.remove();
    return li;
  }
  function cartaoPergunta(ev) {
    const li = h('li', { class: 'pergunta' });
    const responder = async (resposta) => {
      li.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        const res = await api('/api/confirmar', { id: ev.id, resposta });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        li.append(h('p', { texto: resposta === 's' ? 'Permitido.' : 'Não permitido.' }));
      } catch (e) { li.append(h('p', { texto: e.message })); }
    };
    li.append(h('strong', { texto: 'O bichinho pede a sua permissão' }), h('pre', { texto: String(ev.texto || '') }),
      h('div', { class: 'botoes' },
        h('button', { class: 'botao primario', type: 'button', texto: 'Permitir', onclick: () => responder('s') }),
        h('button', { class: 'botao', type: 'button', texto: 'Não permitir', onclick: () => responder('n') })));
    lista.prepend(li);
  }
  /** O que vai junto da pergunta (o servidor confere cada campo com o mesmo núcleo). */
  function contexto(voz) {
    const e = est.estado;
    return {
      nomeDaIA: e.nomeDaIA, nomeDoAparelho: e.nomeDoAparelho, humor: N.humorDe(e), tema: est.temaAoVivo || e.tema,
      cor: e.cor, nivel: nivel(), voz: Boolean(voz),
    };
  }
  function marcarOcupado(ocupado) {
    est.ocupado = ocupado;
    const b = $('btn-enviar');
    b.textContent = ocupado ? 'Parar' : 'Enviar';
    b.classList.toggle('primario', !ocupado);
  }
  /**
   * Conversa com o bichinho. `porVoz`: a pergunta veio pela voz (ditado ou chamar pelo nome), então a resposta é
   * falada e a IA sabe que é para ouvir (sem emojis nem listas).
   */
  async function conversar(texto, { porVoz = false } = {}) {
    const pedido = String(texto || '').trim().slice(0, N.LIMITES.texto);
    if (!pedido || est.ocupado) return;
    if (!api) {
      fala('erro', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code bichinho): a conversa precisa dele. Dar comida, brincar e fazer carinho funcionam sem ele.');
      return;
    }
    pararFalaAtual();
    pararEscuta();
    const r = agirCom('conversar'); // acorda, fica alegre e ganha experiência
    marcarOcupado(true);
    fala('voce', pedido);
    clearTimeout(est.timerDigitando);
    const doPedido = N.temaDoTexto(pedido);
    est.temaAoVivo = doPedido.pontos > 0 ? doPedido.tema : '';
    est.modo = 'pensando';
    tocar(r && r.subiu ? 'nivel' : 'pensando');
    balao('…', { pensando: true });
    status(`${est.estado.nomeDaIA} está pensando…`);
    let resposta = '';
    let erro = '';
    let interrompido = false;
    let devolver = false; // a pergunta escrita não foi: volta para o campo (a pessoa não perde o que escreveu)
    let ultimo = 0;
    const voz = porVoz || est.falar ? falarEnquantoChega() : null; // v0.103.0: a voz começa na primeira frase pronta
    const aoVivo = G.respostaAoVivo(() => fala('ia', ''));
    const mostrar = (final) => {
      if (!resposta) return;
      aoVivo(resposta, final);
      const t = Date.now();
      if (!final && t - ultimo < 250) return; // o balão mostra só um trecho: não precisa do ritmo da tela
      ultimo = t;
      balao(resposta);
    };
    try {
      const res = await api('/api/conversa', { texto: pedido, bichinho: contexto(porVoz), ...(porVoz ? { voz: true } : {}) });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        devolver = !porVoz;
        // uma chave colada: o chat oferece o que fazer com ela (guardar no cofre ou tirar); aqui só avisa
        throw new Error(`${j.erro || `HTTP ${res.status}`}${j.segredo ? ' Mande pelo chat, que oferece o que fazer com a chave.' : ''}`);
      }
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') {
          resposta += ev.texto || '';
          if (est.modo !== 'falando') mudarModo('falando');
          mostrar(false);
          if (voz) voz.empurrar(ev.texto);
        } else if (ev.tipo === 'ferramenta') { if (voz) voz.soltar(); balao(`Usando: ${String(ev.nome || '')}…`, { pensando: true }); } else if (ev.tipo === 'pergunta') { if (voz) voz.calar(); cartaoPergunta(ev); }
        else if (ev.tipo === 'resposta') { if (ev.texto) resposta = ev.texto; if (ev.interrompido) interrompido = true; } else if (ev.tipo === 'erro') {
          erro = ev.chave ? G.FALTA_CHAVE : String(ev.texto || 'Erro.');
        }
      }
    } catch (e) {
      erro = e && e.name === 'AbortError' ? '' : `Não deu: ${e && e.message ? e.message : 'erro'}`;
      if (erro && !resposta && !porVoz) devolver = true;
    } finally {
      marcarOcupado(false);
    }
    if (devolver && !$('texto').value) $('texto').value = pedido;
    const paraFalar = resposta;
    if (interrompido && resposta) resposta = `${resposta}\n\n(parado)`;
    mostrar(true);
    if (!resposta) balao('');
    if (erro) fala('erro', erro);
    status(erro ? 'Não deu para conversar agora.' : '');
    // o assunto da conversa fica guardado (ele muda as animações daqui em diante)
    const tema = N.temaDaConversa(pedido, resposta);
    if (tema.pontos > 0 && tema.tema !== est.estado.tema) {
      est.estado = { ...est.estado, tema: tema.tema };
      salvar();
      atualizar();
    }
    est.temaAoVivo = '';
    if (voz && est.fala === voz && resposta && !erro && !interrompido) {
      est.falando = true;
      est.modo = 'falando';
      tocar('falando');
      voz.fim(paraFalar); // o que falta dizer; no fim, ele volta a escutar o nome
      return;
    }
    pararFalaAtual();
    est.modo = 'ocioso';
    tocar(resposta && !erro ? 'falando' : 'ocioso');
    retomarEscuta();
  }
  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (est.ocupado) { if (api) api('/api/parar', {}).catch(() => {}); return; }
    const t = $('texto').value;
    $('texto').value = '';
    conversar(t);
  });
  $('texto').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); }
  });
  // digitando: ele presta atenção, e o assunto do que está escrito já muda o jeito dele
  $('texto').addEventListener('input', () => {
    if (est.ocupado) return;
    const t = $('texto').value;
    clearTimeout(est.timerDigitando);
    const r = N.temaDoTexto(t);
    const antes = est.temaAoVivo;
    est.temaAoVivo = t.trim() && r.pontos > 0 ? r.tema : '';
    if (!t.trim()) { if (est.modo === 'digitando') mudarModo('ocioso'); return; }
    if (est.modo !== 'digitando') mudarModo('digitando');
    else if (est.temaAoVivo !== antes) tocar('digitando');
    est.timerDigitando = setTimeout(() => { if (est.modo === 'digitando') mudarModo('ocioso'); }, PRAZO_DIGITANDO_MS);
  });

  // ---------------------------------------------------------------------------
  // A voz: falar as respostas (a voz do navegador)
  // ---------------------------------------------------------------------------
  /** v0.103.0: fala a resposta enquanto ela chega, frase a frase (null sem a voz no navegador). */
  function falarEnquantoChega() {
    if (!G || !G.podeFalar()) return null;
    pararEscuta(); // para não ouvir a si mesmo
    const minha = ++est.vezDaFala;
    est.fala = G.falarAoVivo({
      aoComecar: () => { if (minha === est.vezDaFala) est.falando = true; },
      aoTerminar: () => {
        if (minha !== est.vezDaFala) return;
        est.fala = null;
        est.falando = false;
        if (est.modo === 'falando') mudarModo('ocioso');
        retomarEscuta();
      },
    });
    return est.fala;
  }
  function pararFalaAtual() {
    if (est.fala) { est.fala.parar(); est.fala = null; est.vezDaFala++; }
    if (!est.falando) return;
    est.vezDaFala++;
    est.falando = false;
    if (G) G.pararFala();
  }
  $('chk-falar').addEventListener('change', () => {
    est.falar = $('chk-falar').checked;
    if (!est.falar) pararFalaAtual();
    salvarPref();
  });

  // ---------------------------------------------------------------------------
  // O microfone (ditado) e chamar pelo nome: só o reconhecimento de voz do navegador; sem ele, nem aparecem
  // ---------------------------------------------------------------------------
  const Reconhecimento = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  function avisoVoz(texto) {
    $('aviso-voz').hidden = !texto;
    $('aviso-voz').textContent = texto || '';
  }
  function erroDeVoz(codigo, detalhe) {
    const m = G.mensagemDeErroDeVoz(codigo);
    if (m) avisoVoz(`${m.titulo}: ${m.texto}${detalhe && m.grave ? ` (detalhe: ${detalhe})` : ''}`);
    return m;
  }
  const textoDaEscuta = () => `Escutando o nome “${est.estado.nomeDaIA}”: fale o nome e, na mesma frase ou logo depois, a pergunta. Só funciona com esta página aberta e a tela ligada (não é um assistente do sistema). O reconhecimento de voz do navegador recebe o que o microfone ouve enquanto escuta: no Chrome, é o serviço online do Google. No Android, o aparelho pode apitar cada vez que volta a escutar.`;

  async function ditar() {
    if (est.ditado) { try { est.ditado.stop(); } catch { /* já parou */ } return; } // tocar de novo: confere o que já ouviu
    const R = Reconhecimento();
    if (!R || est.preparandoDitado || est.ocupado) return;
    avisoVoz('');
    est.preparandoDitado = true;
    let pedido;
    try { pedido = await G.pedirMicrofone(); } finally { est.preparandoDitado = false; }
    if (!pedido.ok) { erroDeVoz(pedido.codigo, pedido.detalhe); return; }
    if (est.ditado || est.ocupado) return;
    pararEscuta();
    pararFalaAtual();
    const campo = $('texto');
    const botao = $('btn-mic');
    const antes = campo.value.trim();
    let final = '';
    const juntar = (ouvido) => [antes, ouvido.trim()].filter(Boolean).join(' ').slice(0, N.LIMITES.texto);
    const rec = new R();
    const ativo = () => est.ditado === rec;
    est.ditado = rec;
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => {
      if (!ativo()) return;
      botao.setAttribute('aria-pressed', 'true');
      mudarModo('ouvindo');
      status('Ouvindo… pode falar.');
    };
    rec.onresult = (ev) => {
      if (!ativo()) return;
      let ouvido = '';
      let parcial = '';
      const l = (ev && ev.results) || [];
      for (let i = 0; i < l.length; i++) {
        const alt = l[i] && l[i][0];
        const tr = String((alt && alt.transcript) || '');
        if (l[i].isFinal) ouvido += tr; else parcial += tr;
      }
      final = ouvido;
      campo.value = juntar(`${ouvido}${parcial}`);
    };
    rec.onerror = (ev) => {
      if (!ativo()) return;
      const codigo = ev && ev.error;
      erroDeVoz(codigo === 'not-allowed' && pedido.conferido ? 'reconhecedor-recusou' : codigo);
    };
    rec.onend = () => {
      if (!ativo()) return;
      est.ditado = null;
      botao.setAttribute('aria-pressed', 'false');
      status('');
      campo.value = juntar(final);
      if (est.modo === 'ouvindo') mudarModo('ocioso');
      if (final.trim()) {
        const t = campo.value;
        campo.value = '';
        conversar(t, { porVoz: true });
      } else retomarEscuta();
    };
    try { rec.start(); } catch { est.ditado = null; botao.setAttribute('aria-pressed', 'false'); retomarEscuta(); }
  }
  $('btn-mic').addEventListener('click', ditar);

  /** Liga ou desliga "Chamar pelo nome" (a pessoa tocou, ou a preferência guardada ao abrir). */
  async function ligarEscuta(ligar) {
    est.escutar = Boolean(ligar) && Boolean(Reconhecimento());
    $('chk-nome').checked = est.escutar;
    salvarPref();
    if (!est.escutar) { pararEscuta(); avisoVoz(''); return; }
    const pedido = await G.pedirMicrofone();
    if (!est.escutar) return;
    if (!pedido.ok) {
      est.escutar = false;
      $('chk-nome').checked = false;
      salvarPref();
      erroDeVoz(pedido.codigo, pedido.detalhe);
      return;
    }
    est.conferido = Boolean(pedido.conferido);
    est.pausas = 0;
    avisoVoz(textoDaEscuta());
    comecarEscuta();
  }
  function comecarEscuta() {
    clearTimeout(est.timerEscuta);
    const R = Reconhecimento();
    if (!R || !est.escutar || est.escuta || est.ditado || est.preparandoDitado || est.falando || est.ocupado || document.hidden) return;
    const rec = new R();
    const ativo = () => est.escuta === rec;
    est.escuta = rec;
    rec.lang = 'pt-BR';
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      if (!ativo()) return;
      const l = (ev && ev.results) || [];
      const de = Number.isInteger(ev && ev.resultIndex) ? ev.resultIndex : 0;
      for (let i = Math.max(0, de); i < l.length; i++) {
        if (!l[i] || !l[i].isFinal) continue;
        const alt = l[i][0];
        ouvido(String((alt && alt.transcript) || ''));
      }
    };
    rec.onerror = (ev) => {
      if (!ativo()) return;
      const codigo = ev && ev.error;
      if (codigo === 'no-speech' || codigo === 'aborted') return; // silêncio: volta a escutar no onend
      if (codigo === 'network') { avisoVoz(`${textoDaEscuta()} Agora: sem conexão para entender a voz; tento de novo.`); return; }
      // o resto não passa sozinho (o microfone bloqueado, sem reconhecimento em português...): desliga e diz por quê
      est.escuta = null;
      est.escutar = false;
      $('chk-nome').checked = false;
      salvarPref();
      try { rec.abort(); } catch { /* já parou */ }
      erroDeVoz(codigo === 'not-allowed' && est.conferido ? 'reconhecedor-recusou' : codigo);
    };
    rec.onend = () => {
      if (!ativo()) return;
      est.escuta = null;
      // o reconhecimento contínuo para sozinho de tempos em tempos: volta a escutar, mais devagar se não ouviu nada
      const espera = ESPERA_ESCUTA_MS[Math.min(est.pausas, ESPERA_ESCUTA_MS.length - 1)];
      est.pausas++;
      if (est.escutar) est.timerEscuta = setTimeout(comecarEscuta, espera);
    };
    try { rec.start(); } catch {
      est.escuta = null;
      est.timerEscuta = setTimeout(comecarEscuta, ESPERA_ESCUTA_MS[ESPERA_ESCUTA_MS.length - 1]);
    }
  }
  function pararEscuta() {
    clearTimeout(est.timerEscuta);
    const r = est.escuta;
    est.escuta = null;
    if (r) { try { r.abort(); } catch { /* já parou */ } }
  }
  function retomarEscuta() {
    if (!est.escutar || est.escuta) return;
    clearTimeout(est.timerEscuta);
    est.timerEscuta = setTimeout(comecarEscuta, ESPERA_ESCUTA_MS[0]);
  }
  /**
   * Uma frase que o reconhecimento ouviu enquanto esperava o nome: o nome e a pergunta (na mesma frase) viram a
   * pergunta; só o nome, ele espera a próxima frase (até PRAZO_PERGUNTA_MS); o nome de novo nessa espera também vale
   * (a pergunta sem o nome). O resto (a conversa da sala, a TV) não vai para lugar nenhum.
   */
  function ouvido(frase) {
    est.pausas = 0;
    if (est.ocupado) return;
    const esperando = est.esperandoPergunta > agora();
    est.esperandoPergunta = 0;
    const r = N.ouviuONome(frase, est.estado.nomeDaIA);
    if (r.chamou) {
      piar();
      vibrar(20);
      if (r.resto) conversar(r.resto, { porVoz: true }); else esperarPergunta();
      return;
    }
    const t = String(frase || '').trim();
    if (esperando && t) conversar(t, { porVoz: true });
  }
  function esperarPergunta() {
    est.esperandoPergunta = agora() + PRAZO_PERGUNTA_MS;
    mudarModo('ouvindo');
    balao('Oi! Pode falar.', { some: PRAZO_PERGUNTA_MS });
    status(`${est.estado.nomeDaIA} está ouvindo: pode falar.`);
    setTimeout(() => {
      if (!est.esperandoPergunta || est.esperandoPergunta > agora()) return; // a pergunta veio, ou chamou de novo
      est.esperandoPergunta = 0;
      if (est.modo === 'ouvindo') mudarModo('ocioso');
      status('');
    }, PRAZO_PERGUNTA_MS + 50);
  }
  $('chk-nome').addEventListener('change', () => { ligarEscuta($('chk-nome').checked); });

  // um piado curto quando ouve o nome (Web Audio, só depois de a pessoa ter tocado na página)
  let audio = null;
  function piar() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A || !(navigator.userActivation && navigator.userActivation.hasBeenActive)) return;
    try {
      audio = audio || new A();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const t0 = audio.currentTime + 0.02;
      for (const [ini, de, para] of [[0, 2300, 3300], [0.13, 2600, 3700]]) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(de, t0 + ini);
        o.frequency.exponentialRampToValueAtTime(para, t0 + ini + 0.08);
        g.gain.setValueAtTime(0.0001, t0 + ini);
        g.gain.exponentialRampToValueAtTime(0.15, t0 + ini + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + ini + 0.09);
        o.connect(g);
        g.connect(audio.destination);
        o.start(t0 + ini);
        o.stop(t0 + ini + 0.1);
      }
    } catch { /* sem som */ }
  }

  // ---------------------------------------------------------------------------
  // Personalizar: o nome da IA, o nome do aparelho, a cor e o enfeite (muda quando quiser)
  // ---------------------------------------------------------------------------
  function preencherSelect(id, tabela, atual) {
    const s = $(id);
    if (!s.options.length) for (const k of Object.keys(tabela)) s.append(h('option', { value: k, texto: tabela[k] }));
    s.value = atual;
  }
  const ERRO_NOME = 'use letras ou números (até 32; vale espaço, ponto, apóstrofo e hífen)';
  $('dlg-personalizar').querySelector('form').addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'salvar') return;
    const erros = [];
    if (!N.nomeValido($('p-nome').value)) erros.push(`O nome da IA não serve: ${ERRO_NOME}.`);
    if (!N.nomeValido($('p-aparelho').value)) erros.push(`O nome do aparelho não serve: ${ERRO_NOME}.`);
    if (erros.length) {
      e.preventDefault();
      $('p-erro').textContent = erros.join(' ');
      $('p-erro').hidden = false;
      (N.nomeValido($('p-nome').value) ? $('p-aparelho') : $('p-nome')).focus();
    }
  });
  $('btn-personalizar').addEventListener('click', async () => {
    const { valor, dados } = await G.abrirDialogo($('dlg-personalizar'), {
      antes: () => {
        $('p-nome').value = est.estado.nomeDaIA;
        $('p-aparelho').value = est.estado.nomeDoAparelho;
        preencherSelect('p-cor', N.CORES, est.estado.cor);
        preencherSelect('p-enfeite', N.ENFEITES, est.estado.enfeite);
        $('p-erro').hidden = true;
        $('p-erro').textContent = '';
      },
      ler: () => ({ nome: $('p-nome').value, aparelho: $('p-aparelho').value, cor: $('p-cor').value, enfeite: $('p-enfeite').value }),
    });
    if (valor !== 'salvar' || !dados) return;
    const nomeDaIA = N.nomeValido(dados.nome);
    const nomeDoAparelho = N.nomeValido(dados.aparelho);
    if (!nomeDaIA || !nomeDoAparelho) return;
    const novo = N.validarEstado({ ...est.estado, nomeDaIA, nomeDoAparelho, cor: dados.cor, enfeite: dados.enfeite }, agora());
    const mudouONome = novo.nomeDaIA !== est.estado.nomeDaIA;
    est.estado = novo;
    salvar();
    atualizar();
    tocar('carinho');
    balao(mudouONome ? `Agora eu sou ${novo.nomeDaIA}!` : 'Gostei do meu visual!', { some: 4000 });
    status('Guardado.');
    if (est.escutar) avisoVoz(textoDaEscuta());
  });

  // ---------------------------------------------------------------------------
  // Levar para outro aparelho: o código (base64 do estado), sem servidor no meio
  // ---------------------------------------------------------------------------
  let trocaPendente = '';
  function erroLevar(texto) {
    $('l-erro').textContent = texto || '';
    $('l-erro').hidden = !texto;
  }
  $('l-copiar').addEventListener('click', () => G.copiarTexto($('l-codigo').value, $('l-copiar')));
  $('dlg-levar').querySelector('form').addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'usar') return;
    const texto = $('l-colar').value.trim();
    let novo;
    try { novo = N.deCodigo(texto, agora()); } catch {
      e.preventDefault();
      erroLevar('Este código não serve: copie o código inteiro do outro aparelho (começa com "tuim1.").');
      $('l-colar').focus();
      return;
    }
    // outro bichinho no lugar de um que já cresceu aqui: pede o segundo toque (o de agora está no código de cima)
    const atual = est.estado;
    if (novo.criadoEm !== atual.criadoEm && atual.xp > 0 && trocaPendente !== texto) {
      e.preventDefault();
      trocaPendente = texto;
      erroLevar(`Isto troca ${atual.nomeDaIA} (nível ${N.nivelDe(atual.xp)}) deste aparelho por ${novo.nomeDaIA} (nível ${N.nivelDe(novo.xp)}). Se quiser guardar o de agora, copie o código de cima antes. Toque de novo em "Usar este código" para trocar.`);
    }
  });
  $('btn-levar').addEventListener('click', async () => {
    const { valor, dados } = await G.abrirDialogo($('dlg-levar'), {
      antes: () => {
        passar();
        $('l-codigo').value = N.paraCodigo(est.estado, agora());
        $('l-colar').value = '';
        trocaPendente = '';
        erroLevar('');
      },
      ler: () => $('l-colar').value.trim(),
    });
    if (valor !== 'usar' || !dados) return;
    let novo;
    try { novo = N.deCodigo(dados, agora()); } catch { return; }
    const r = N.passarTempo(novo, agora());
    est.estado = r.estado;
    est.estragado = false; // a pessoa escolheu este: pode gravar (a cópia do que não abriu continua à parte)
    salvar();
    atualizar();
    tocar(r.saudade ? 'saudade' : 'carinho');
    balao(`Oi! Sou ${est.estado.nomeDaIA}, continuando de onde parei.`, { some: 5000 });
    status(`Pronto: ${est.estado.nomeDaIA} (nível ${nivel()}) agora mora neste navegador também.`);
    if (est.escutar) avisoVoz(textoDaEscuta());
  });

  // ---------------------------------------------------------------------------
  // Outra aba, a página escondida e o voltar
  // ---------------------------------------------------------------------------
  window.addEventListener('storage', (e) => {
    if (e.key !== CHAVE || !e.newValue) return;
    const r = N.lerGuardado(e.newValue, agora());
    if (r.estragado) return;
    est.estado = r.estado;
    est.estragado = false;
    atualizar();
    desenhar();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(est.timer);
      pararEscuta();
      salvar();
      return;
    }
    const r = passar();
    if (r.saudade) {
      balao(um(FRASE_DA_ACAO.saudade), { some: 5000 });
      tocar('saudade');
    } else if (r.acordou) {
      balao(um(FRASE_DA_ACAO.acordar), { some: 4000 });
      tocar('acordar');
    } else tocar(est.modo);
    retomarEscuta();
  });
  window.addEventListener('pagehide', () => { salvar(); });
  setInterval(() => { if (!document.hidden) passar(); }, GUARDAR_A_CADA_MS);
  $('btn-voltar').addEventListener('click', (ev) => {
    if (!token || !G) return;
    ev.preventDefault();
    location.href = G.enderecoCom('/chat', token);
  });

  // ---------------------------------------------------------------------------
  // Começo
  // ---------------------------------------------------------------------------
  const inicio = carregar();
  const voltou = N.passarTempo(est.estado, agora());
  est.estado = voltou.estado;
  est.semente = 1 + Math.floor(Math.random() * 4294967294);
  salvar();
  atualizar();
  if (inicio.novo) {
    balao(`Oi! Eu sou ${est.estado.nomeDaIA}. Toque em Personalizar para me dar outro nome.`, { some: 8000 });
    tocar('saudade');
  } else if (voltou.saudade) {
    balao(um(FRASE_DA_ACAO.saudade), { some: 5000 });
    tocar('saudade');
  } else if (voltou.acordou) {
    balao(um(FRASE_DA_ACAO.acordar), { some: 4000 });
    tocar('acordar');
  } else tocar('ocioso');

  const pref = carregarPref();
  est.falar = pref.falar && Boolean(G && G.podeFalar());
  $('chk-falar').checked = est.falar;
  $('chk-falar').parentElement.hidden = !(G && G.podeFalar());
  const temReconhecimento = Boolean(Reconhecimento());
  $('btn-mic').hidden = !temReconhecimento;
  $('btn-mic').setAttribute('aria-pressed', 'false');
  $('linha-nome').hidden = !temReconhecimento;
  if (temReconhecimento && pref.nome) ligarEscuta(true);

  window.__bichinho = Object.freeze({
    est, tocar, agirCom, conversar, ouvido, contexto, ligarEscuta,
    /** Só para os testes: adianta o relógio (em horas) e passa o tempo, como ao voltar para a página. */
    avancar(horas) { est.desvio += Number(horas) * 3600 * 1000; return passar(); },
  });
})();
