/* app-ponte.js (v0.107.0) — a ponte entre as páginas e o app do Gemini Code para Android (app/android). Só faz alguma
 * coisa dentro do app (o navegador interno dele, o WebView, se identifica no fim do user agent); em outro navegador, nada.
 *
 * O WebView do Android não tem o que as páginas usam no Chrome: a voz que lê (speechSynthesis), a que escuta
 * (SpeechRecognition), a tela acesa (wakeLock), baixar um arquivo feito na página (blob:) e o "voltar" que fecha um
 * diálogo. Aqui cada um desses vira um pedido ao app, com a mesma cara do navegador: as páginas não mudam.
 *
 * O caminho é um canal de mensagens (WebMessagePort) que o Android entrega só à página principal do nosso endereço, e
 * nunca um objeto global de Java (addJavascriptInterface): a prévia do criador de sites roda código que a IA escreveu
 * num iframe, e não pode falar com o aparelho. Carregado antes de todos os outros scripts da página. */
(function () {
  'use strict';

  const m = / GeminiCodeApp\/([0-9][0-9.]{0,15})/.exec(navigator.userAgent);
  if (!m || window.GeminiApp || window.top !== window.self) return;

  const PARTE = 384 * 1024; // o arquivo vai em pedaços (em base64: o canal só leva texto), um depois do outro
  const PRAZO_MS = 20000;
  let porta = null;
  let proximo = 1;
  const fila = []; // o que a página pediu antes de o canal chegar
  const esperando = new Map(); // id -> { ok, falha, relogio }
  const ouvintes = Object.assign(Object.create(null), { fala: new Set(), voz: new Set(), widget: new Set(), estado: new Set() });

  function mandar(msg) {
    const t = JSON.stringify(msg);
    if (porta) porta.postMessage(t);
    else if (fila.length < 500) fila.push(t);
  }
  /** Um pedido que o app responde: resolve com a resposta ou rejeita com o erro (em português). `prazo` 0: sem prazo. */
  function pedir(acao, dados = {}, prazo = PRAZO_MS) {
    return new Promise((ok, falha) => {
      const id = proximo++;
      const relogio = prazo ? setTimeout(() => { esperando.delete(id); falha(new Error('o app não respondeu')); }, prazo) : null;
      esperando.set(id, { ok, falha, relogio });
      mandar({ ...dados, id, acao });
    });
  }

  function chegou(ev) {
    let d;
    try { d = JSON.parse(ev.data); } catch { return; }
    if (!d || typeof d !== 'object') return;
    if (typeof d.evento === 'string') {
      if (d.evento === 'voltar') { mandar({ acao: 'voltou', tratou: voltar() }); return; }
      if (d.evento === 'estado') guardarEstado(d);
      const quem = Object.prototype.hasOwnProperty.call(ouvintes, d.evento) ? ouvintes[d.evento] : null;
      if (quem) for (const fn of [...quem]) { try { fn(d); } catch (e) { console.error(e); } }
      return;
    }
    const e = esperando.get(d.id);
    if (!e) return;
    esperando.delete(d.id);
    clearTimeout(e.relogio);
    if (d.ok === true) e.ok(d); else e.falha(Object.assign(new Error(typeof d.erro === 'string' && d.erro ? d.erro : 'o app não conseguiu'), { codigo: d.codigo }));
  }
  window.addEventListener('message', (ev) => {
    // quem entrega o canal é o próprio Android: sem janela e sem origem (uma página ou um iframe sempre tem origem)
    if (porta || !ev.isTrusted || ev.data !== 'gemini-code-app' || ev.source !== null || ev.origin !== '' || !ev.ports || ev.ports.length !== 1) return;
    ev.stopImmediatePropagation();
    porta = ev.ports[0];
    porta.onmessage = chegou;
    mandarFila();
  });
  function mandarFila() {
    porta.postMessage(JSON.stringify({ acao: 'pronta', pagina: location.pathname }));
    for (const t of fila.splice(0)) porta.postMessage(t);
  }

  // ---------------------------------------------------------------------------
  // O que o app diz de si: { versao, modo: 'app'|'termux', termux, podeWidget }
  // ---------------------------------------------------------------------------
  let estado = Object.freeze({ versao: m[1], modo: '', termux: false, podeWidget: false });
  function guardarEstado(d) {
    estado = Object.freeze({
      versao: m[1], modo: d.modo === 'termux' ? 'termux' : 'app', termux: d.termux === true, podeWidget: d.podeWidget === true,
    });
  }

  // eventos com on<nome> e addEventListener, como os do navegador
  function disparar(alvo, nome, dados) {
    const ev = new Event(nome);
    for (const k of Object.keys(dados || {})) Object.defineProperty(ev, k, { value: dados[k] });
    const on = alvo[`on${nome}`];
    if (typeof on === 'function') { try { on.call(alvo, ev); } catch (e) { console.error(e); } }
    alvo.dispatchEvent(ev);
  }
  const definir = (onde, nome, valor) => { try { Object.defineProperty(onde, nome, { value: valor, configurable: true, writable: true }); } catch { /* o navegador não deixa trocar: fica o dele */ } };

  // ---------------------------------------------------------------------------
  // A voz que lê: speechSynthesis e SpeechSynthesisUtterance (o TextToSpeech do Android)
  // ---------------------------------------------------------------------------
  class Fala extends EventTarget {
    constructor(texto = '') {
      super();
      this.text = String(texto);
      this.lang = '';
      this.voice = null;
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
      this.onstart = null; this.onend = null; this.onerror = null; this.onboundary = null; this.onpause = null; this.onresume = null; this.onmark = null;
    }
  }
  class Leitor extends EventTarget {
    constructor() {
      super();
      this.onvoiceschanged = null;
      this.paused = false;
      this._vozes = [];
      this._fila = new Map(); // id -> { fala, comecou }
      ouvintes.fala.add((d) => this._chegou(d));
      pedir('vozes').then((r) => {
        this._vozes = (Array.isArray(r.vozes) ? r.vozes : []).slice(0, 300).map((v) => Object.freeze({
          name: String(v.nome || ''), lang: String(v.idioma || ''), voiceURI: String(v.nome || ''), localService: v.local === true, default: v.padrao === true,
        }));
        disparar(this, 'voiceschanged', {});
      }).catch(() => { /* sem voz no aparelho: speak() avisa */ });
    }
    get speaking() { return [...this._fila.values()].some((x) => x.comecou); }
    get pending() { return [...this._fila.values()].some((x) => !x.comecou); }
    getVoices() { return this._vozes.slice(); }
    speak(fala) {
      if (!(fala instanceof Fala)) throw new TypeError('speak espera um SpeechSynthesisUtterance');
      const id = proximo++;
      this._fila.set(id, { fala, comecou: false });
      const n = (v, min, max) => { const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : 1; };
      mandar({
        acao: 'falar', fala: id, texto: fala.text.slice(0, 3900), idioma: String(fala.lang || 'pt-BR').slice(0, 20),
        voz: fala.voice && typeof fala.voice.name === 'string' ? fala.voice.name.slice(0, 200) : '',
        velocidade: n(fala.rate, 0.3, 3), tom: n(fala.pitch, 0.3, 2), volume: n(fala.volume, 0, 1),
      });
    }
    cancel() {
      if (!this._fila.size) return;
      const antes = [...this._fila.values()];
      this._fila.clear();
      mandar({ acao: 'calar' });
      // como no Chrome: a que estava falando é "interrupted", as da fila "canceled"; o aviso chega depois
      setTimeout(() => { for (const x of antes) disparar(x.fala, 'error', { error: x.comecou ? 'interrupted' : 'canceled', utterance: x.fala }); }, 0);
    }
    pause() { /* o Android não pausa a fala: continua até o fim */ }
    resume() { /* idem */ }
    _chegou(d) {
      const x = this._fila.get(d.fala);
      if (!x) return;
      if (d.tipo === 'inicio') { x.comecou = true; disparar(x.fala, 'start', { utterance: x.fala, charIndex: 0 }); }
      else if (d.tipo === 'palavra') disparar(x.fala, 'boundary', { utterance: x.fala, name: 'word', charIndex: Number(d.em) || 0 });
      else if (d.tipo === 'fim') { this._fila.delete(d.fala); disparar(x.fala, 'end', { utterance: x.fala, charIndex: x.fala.text.length }); }
      else if (d.tipo === 'erro') { this._fila.delete(d.fala); disparar(x.fala, 'error', { utterance: x.fala, error: String(d.codigo || 'synthesis-failed') }); }
    }
  }
  definir(window, 'SpeechSynthesisUtterance', Fala);
  definir(window, 'speechSynthesis', new Leitor());

  // ---------------------------------------------------------------------------
  // A voz que escuta: SpeechRecognition (o reconhecedor de voz do Android; quase sempre o do app Google)
  // ---------------------------------------------------------------------------
  let ouvindo = null; // uma escuta por vez, como no navegador
  class Reconhecimento extends EventTarget {
    constructor() {
      super();
      this.lang = '';
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      for (const n of ['start', 'audiostart', 'soundstart', 'speechstart', 'speechend', 'soundend', 'audioend', 'result', 'nomatch', 'error', 'end']) this[`on${n}`] = null;
      this._id = 0;
      this._finais = [];
    }
    start() {
      if (this._id) throw new DOMException('a escuta já começou', 'InvalidStateError');
      if (ouvindo) ouvindo.abort();
      this._id = proximo++;
      this._finais = [];
      ouvindo = this;
      mandar({ acao: 'ouvir', voz: this._id, idioma: String(this.lang || document.documentElement.lang || 'pt-BR').slice(0, 20), parciais: this.interimResults === true });
    }
    stop() { if (this._id) mandar({ acao: 'parar-ouvir', voz: this._id }); }
    abort() {
      if (!this._id) return;
      mandar({ acao: 'cancelar-ouvir', voz: this._id });
      this._acabou('aborted');
    }
    _acabou(erro, mensagem = '') {
      if (!this._id) return;
      this._id = 0;
      if (ouvindo === this) ouvindo = null;
      setTimeout(() => {
        if (erro) disparar(this, 'error', { error: erro, message: mensagem });
        disparar(this, 'end', {});
      }, 0);
    }
    _resultado(texto, final) {
      const r = [Object.freeze({ transcript: texto, confidence: 0.9 })];
      r.isFinal = final;
      const lista = [...this._finais, r];
      if (final) this._finais.push(r);
      disparar(this, 'result', { resultIndex: lista.length - 1, results: lista });
    }
    _chegou(d) {
      if (d.tipo === 'inicio') { disparar(this, 'start', {}); disparar(this, 'audiostart', {}); }
      else if (d.tipo === 'som') { disparar(this, 'soundstart', {}); disparar(this, 'speechstart', {}); }
      else if (d.tipo === 'calou') { disparar(this, 'speechend', {}); disparar(this, 'soundend', {}); }
      else if (d.tipo === 'parcial') { if (this.interimResults && typeof d.texto === 'string' && d.texto) this._resultado(d.texto, false); }
      else if (d.tipo === 'final') { if (typeof d.texto === 'string' && d.texto) this._resultado(d.texto, true); this._acabou(''); }
      else if (d.tipo === 'erro') this._acabou(String(d.codigo || 'audio-capture'), String(d.mensagem || ''));
    }
  }
  ouvintes.voz.add((d) => { if (ouvindo && ouvindo._id === d.voz) ouvindo._chegou(d); });
  definir(window, 'SpeechRecognition', Reconhecimento);
  definir(window, 'webkitSpeechRecognition', Reconhecimento);

  // ---------------------------------------------------------------------------
  // A tela acesa (navigator.wakeLock)
  // ---------------------------------------------------------------------------
  const travas = new Set();
  class Trava extends EventTarget {
    constructor() { super(); this.type = 'screen'; this.released = false; this.onrelease = null; }
    async release() {
      if (this.released) return;
      this.released = true;
      travas.delete(this);
      if (!travas.size) mandar({ acao: 'tela-acesa', sim: false });
      disparar(this, 'release', {});
    }
  }
  definir(navigator, 'wakeLock', Object.freeze({
    async request() {
      const t = new Trava();
      travas.add(t);
      if (travas.size === 1) mandar({ acao: 'tela-acesa', sim: true });
      return t;
    },
  }));

  // ---------------------------------------------------------------------------
  // Copiar (o WebView nega em alguns aparelhos) e compartilhar (não existe no WebView)
  // ---------------------------------------------------------------------------
  const areaDoNavegador = navigator.clipboard;
  definir(navigator, 'clipboard', Object.freeze({
    writeText: async (t) => { await pedir('copiar', { texto: String(t).slice(0, 500000) }); },
    readText: async () => { if (!areaDoNavegador) throw new DOMException('sem área de transferência', 'NotAllowedError'); return areaDoNavegador.readText(); },
  }));
  // v0.115.0: compartilhar arquivos também (uma foto, um áudio, a conversa): o outro app lê de uma pasta só deste app
  const paraMandar = (dados) => {
    const d = dados && typeof dados === 'object' ? dados : {};
    return {
      texto: [d.title, d.text, d.url].filter((x) => typeof x === 'string' && x).join('\n').slice(0, 100000),
      arquivos: d.files ? Array.from(d.files).filter((f) => f instanceof Blob) : [],
    };
  };
  const cabe = ({ texto, arquivos }) => Boolean(texto || arquivos.length) && arquivos.length <= 10 && arquivos.reduce((n, f) => n + f.size, 0) <= 300 * 1024 * 1024;
  definir(navigator, 'canShare', (dados) => cabe(paraMandar(dados)));
  definir(navigator, 'share', async (dados) => {
    const m = paraMandar(dados);
    if (!cabe(m)) throw new TypeError(m.texto || m.arquivos.length ? 'grande demais para compartilhar' : 'nada para compartilhar');
    const passados = [];
    try {
      for (const f of m.arquivos) passados.push(await passar(f, f.name));
      await pedir('compartilhar', { texto: m.texto, arquivos: passados });
    } catch (e) {
      for (const arquivo of passados) mandar({ acao: 'arquivo-desistir', arquivo });
      throw e;
    }
  });

  // ---------------------------------------------------------------------------
  // Baixar: um <a download> para um blob: ou data: feito na página vira um arquivo na pasta Downloads
  // ---------------------------------------------------------------------------
  const feitos = new Map(); // blob: -> o Blob (a CSP das páginas não deixa ler um blob: pelo endereço)
  const criarURL = URL.createObjectURL.bind(URL);
  const revogarURL = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (o) => { const u = criarURL(o); if (o instanceof Blob) feitos.set(u, o); return u; };
  // quem baixa costuma revogar o endereço logo depois do clique: aqui já temos o Blob
  URL.revokeObjectURL = (u) => { feitos.delete(u); revogarURL(u); };

  function blobDe(href) {
    if (feitos.has(href)) return feitos.get(href);
    const d = /^data:([^,;]*)((?:;[^,;]*)*),([\s\S]*)$/.exec(href);
    if (!d) return null;
    try {
      if (!/;base64$/i.test(d[2])) return new Blob([decodeURIComponent(d[3])], { type: d[1] || 'text/plain' });
      return new Blob([bytesDe(d[3])], { type: d[1] });
    } catch { return null; }
  }
  function emBase64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function bytesDe(base64) {
    const cru = atob(base64);
    const bytes = new Uint8Array(cru.length);
    for (let i = 0; i < cru.length; i++) bytes[i] = cru.charCodeAt(i);
    return bytes;
  }
  /** Passa um arquivo da página para o app, em pedaços. @returns {Promise<number>} o número dele no app */
  async function passar(blob, nome) {
    const { arquivo } = await pedir('arquivo', { nome: String(nome || 'arquivo').slice(0, 200), tipo: String(blob.type || '').split(';')[0].slice(0, 100), tamanho: blob.size });
    try {
      for (let i = 0; i < blob.size; i += PARTE) {
        await pedir('arquivo-parte', { arquivo, dados: emBase64(new Uint8Array(await blob.slice(i, i + PARTE).arrayBuffer())) });
      }
      return arquivo;
    } catch (e) {
      mandar({ acao: 'arquivo-desistir', arquivo });
      throw e;
    }
  }
  async function salvar(blob, nome) {
    const arquivo = await passar(blob, nome);
    try {
      await pedir('arquivo-fim', { arquivo }, 0); // pode abrir a escolha da pasta: sem prazo
    } catch (e) {
      mandar({ acao: 'arquivo-desistir', arquivo });
      throw e;
    }
  }
  /** Baixa pelo app se o link é de um arquivo feito na página. @returns {boolean} se cuidou dele */
  function baixar(a) {
    if (!a.hasAttribute('download')) return false;
    const blob = blobDe(a.href);
    if (!blob) return false;
    salvar(blob, a.download).catch((e) => { if (e.codigo !== 'cancelado') mandar({ acao: 'aviso', texto: `Não deu para salvar: ${e.message}` }); });
    return true;
  }
  definir(HTMLAnchorElement.prototype, 'click', function click() { if (!baixar(this)) HTMLElement.prototype.click.call(this); });
  document.addEventListener('click', (ev) => {
    const a = ev.target instanceof Element ? ev.target.closest('a[download]') : null;
    if (a && !ev.defaultPrevented && baixar(a)) ev.preventDefault();
  });

  // ---------------------------------------------------------------------------
  // O "voltar" do Android: primeiro fecha o que está aberto por cima da página; sem nada aberto, o app cuida
  // ---------------------------------------------------------------------------
  function voltar() {
    const visivel = (e) => e && !e.hidden && e.getClientRects().length > 0;
    const cheia = document.querySelector('.cheia');
    if (cheia) { cheia.click(); return true; }
    const abertos = [...document.querySelectorAll('dialog[open]')];
    if (abertos.length) {
      const d = abertos[abertos.length - 1];
      if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); // como o Esc
      return true;
    }
    for (const id of ['btn-fechar-lateral', 'fundo-lateral']) { // a gaveta das conversas, aberta por cima
      const e = document.getElementById(id);
      const fundo = document.getElementById('fundo-lateral');
      if (visivel(fundo) && e) { e.click(); return true; }
    }
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return true; }
    // uma página pode tratar o seu (a aba do estudo, o holograma): cancelar o evento é dizer que tratou
    return !document.dispatchEvent(new CustomEvent('app-voltar', { cancelable: true }));
  }

  // ---------------------------------------------------------------------------
  // v0.107.0: a conversa aberta continua a mesma quando o Android fecha o app para poupar memória (no navegador, cada aba
  // tem a sua, no sessionStorage, que some junto). Só no app: aqui há uma tela só.
  // ---------------------------------------------------------------------------
  const DA_ABA = 'gc-web-conversa';
  const DO_APP = 'gc-app-conversa';
  try {
    if (sessionStorage.getItem('gc-app-aberta') !== '1') {
      sessionStorage.setItem('gc-app-aberta', '1');
      const guardada = localStorage.getItem(DO_APP);
      if (guardada && !sessionStorage.getItem(DA_ABA) && location.pathname !== '/widget') sessionStorage.setItem(DA_ABA, guardada);
    }
  } catch { /* sem armazenamento */ }
  function lembrarConversa() {
    if (location.pathname === '/widget') return; // o widget tem a conversa dele
    try {
      const id = sessionStorage.getItem(DA_ABA);
      if (id) localStorage.setItem(DO_APP, id); else localStorage.removeItem(DO_APP);
    } catch { /* sem armazenamento */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') lembrarConversa(); });
  window.addEventListener('pagehide', lembrarConversa);

  // ---------------------------------------------------------------------------
  // As barras do Android (a do relógio, em cima, e a de navegar, embaixo) da cor da página em cada ponta
  // ---------------------------------------------------------------------------
  function emHex(css) {
    const c = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(css);
    if (!c || (c[4] !== undefined && Number(c[4]) < 1)) return '';
    return `#${[1, 2, 3].map((i) => Number(c[i]).toString(16).padStart(2, '0')).join('')}`;
  }
  /** A cor de quem vai de um lado ao outro da tela naquela altura (um botão ou um cartão no caminho não conta). */
  function corEm(y) {
    for (let e = document.elementFromPoint(window.innerWidth / 2, y); e; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (r.left > 1 || r.right < document.documentElement.clientWidth - 1) continue;
      const c = emHex(getComputedStyle(e).backgroundColor);
      if (c) return c;
    }
    return window.GeminiTema && window.GeminiTema.escuro() ? '#121212' : '#ffffff'; // a página sem cor de fundo
  }
  let coresDadas = '';
  function darCores() {
    // o que está por cima escurece as pontas; a câmera do chat (v0.116.0) é a tela toda, e as barras ficam da cor dela
    if (document.querySelector('dialog[open]:not(.tirar-foto)') || document.fullscreenElement) return;
    const cores = { topo: corEm(1), base: corEm(window.innerHeight - 2) };
    if (JSON.stringify(cores) === coresDadas) return;
    coresDadas = JSON.stringify(cores);
    mandar({ acao: 'cor', ...cores });
  }
  window.addEventListener('load', () => { darCores(); setTimeout(darCores, 1200); }); // a página monta parte dela depois
  // v0.115.0: o tema que a pessoa escolheu na página (tema.js) vale nas telas do app também (Escolhas.java)
  const darTema = () => { if (window.GeminiTema) mandar({ acao: 'tema', tema: window.GeminiTema.ler() }); };
  darTema();
  window.addEventListener('gc-tema', () => { darTema(); setTimeout(darCores, 60); });
  window.addEventListener('gc-camera', () => setTimeout(darCores, 60)); // a câmera do chat abriu ou fechou (tirar-foto.js)

  // o que as páginas usam do app (o item "App e widget" do menu, o pedido do microfone)
  document.documentElement.classList.add('no-app');
  window.GeminiApp = Object.freeze({
    versao: m[1],
    estado: () => estado,
    aoMudar(fn) { ouvintes.estado.add(fn); },
    /** A permissão do microfone do app: { ok: true, conferido: true } ou { ok: false, codigo, detalhe } (como comum.js). */
    async pedirMicrofone() {
      try { await pedir('microfone', {}, 0); return { ok: true, conferido: true }; }
      catch { return { ok: false, codigo: 'app-sem-microfone', detalhe: '' }; }
    },
    /**
     * v0.115.0: o que outro app mandou ("Compartilhar" › Gemini Code, ou um texto selecionado), uma vez só. Quem diz o que
     * é de fora e o que não coube é o app (Recebido.java); a página só mostra (chat.js, receberDeFora).
     * @returns {Promise<{ texto: string, arquivos: File[], fora: number, cortado: boolean, daqui: boolean } | null>}
     */
    async recebido() {
      const r = await pedir('recebido', {}, 60000).catch((e) => { if (e.codigo === 'desconhecido') return {}; throw e; }); // um app mais antigo que o gemini-code do Termux
      if (r.tem !== true) return null;
      const arquivos = [];
      let fora = Number(r.fora) || 0;
      for (const [n, a] of (Array.isArray(r.arquivos) ? r.arquivos : []).entries()) {
        const partes = [];
        try {
          for (let fim = false; !fim;) {
            const p = await pedir('recebido-parte', { arquivo: n }, 120000); // um arquivo da nuvem é baixado na hora
            if (p.dados) partes.push(bytesDe(p.dados));
            fim = p.fim === true;
          }
          arquivos.push(new File(partes, String(a.nome || 'arquivo'), { type: String(a.tipo || '') }));
        } catch { fora++; } // o outro app apagou, ou tirou a licença
      }
      return { texto: String(r.texto || ''), arquivos, fora, cortado: r.cortado === true, daqui: r.daqui === true };
    },
    ajustes: () => mandar({ acao: 'ajustes' }),
    porWidget: () => mandar({ acao: 'por-widget' }),
    religar: () => mandar({ acao: 'religar' }),
    // a página do widget (widget-motor.js)
    aoPedidoDoWidget(fn) { ouvintes.widget.add(fn); },
    responderWidget: (pedido, bloco) => mandar({ acao: 'widget-saida', pedido, bloco: String(bloco) }),
  });
})();
