/* modo site do gemini-code (v0.49.0) — o que as duas páginas (a de voz e a de chat) usam: a chave da sessão, as
 * chamadas à API, os eventos da conversa e o Markdown seguro.
 * O Markdown é analisado por funções puras (testadas em tests/site.test.js) e montado elemento por elemento, com o
 * texto sempre em textContent/createTextNode: nada que vem do modelo vira HTML. Link só http/https, e um link com
 * texto próprio mostra o domínio de verdade ao lado (um "[seu banco](https://outro.site)" não engana ninguém). */
(function () {
  'use strict';

  // v0.88.0: a versão web (o site publicado, sem o gemini-code rodando em lugar nenhum): o "servidor" é o próprio
  // navegador (src/web/publico/web-api.js, carregado antes deste arquivo). Os pedidos /api/... vão para ele, sem rede, e
  // voltam do mesmo jeito (um Response; a conversa em NDJSON). Não há chave da sessão nem faixa de "servidor fora do ar".
  const WEB = typeof window !== 'undefined' && window.GeminiWebApi && typeof window.GeminiWebApi.pedir === 'function' ? window.GeminiWebApi : null;
  // v0.107.0: dentro do app do Android (app-ponte.js): o microfone, a tela acesa e os arquivos são os do app, não os do Chrome
  const APP = typeof window !== 'undefined' && window.GeminiApp ? window.GeminiApp : null;
  // A mesma página nas duas versões: na web, o que é só do celular (data-so-celular) some e o que é só da web (data-so-web,
  // escondido no celular) aparece. O CSS da versão web (web-paginas.css) também esconde o do celular.
  if (WEB && typeof document !== 'undefined') {
    for (const e of document.querySelectorAll('[data-so-celular]')) e.hidden = true;
    for (const e of document.querySelectorAll('[data-so-web]:not([data-quando])')) e.hidden = false; // (os atalhos do chat: chat.js, arrumarVazio)
  }
  if (APP && typeof document !== 'undefined') {
    for (const e of document.querySelectorAll('[data-so-app]')) { e.hidden = false; e.addEventListener('click', () => APP.ajustes()); }
  }

  // v0.115.0: o tema (claro, escuro ou o do aparelho). Quem guarda a escolha e veste a página é o tema.js, antes do primeiro
  // desenho; aqui, os botões de escolher, onde a página os tiver (<input type="radio" name="tema">)
  const TEMA = typeof window !== 'undefined' && window.GeminiTema ? window.GeminiTema : null;
  const temaEscuro = () => (TEMA ? TEMA.escuro() : typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (TEMA && typeof document !== 'undefined') {
    const botoes = [...document.querySelectorAll('input[name="tema"]')];
    const marcar = () => { for (const b of botoes) b.checked = b.value === TEMA.ler(); };
    for (const b of botoes) b.addEventListener('change', () => { if (b.checked) TEMA.por(b.value); });
    if (botoes.length) { marcar(); window.addEventListener('gc-tema', marcar); }
  }

  // v0.112.0: a parte da tela que depende de uma resposta (há uma chave? um baralho? o Google conectado?) espera invisível,
  // no lugar dela (class="espera", sistema.css), até a página saber o que mostrar: nada aparece para depois pular. Quase
  // toda página sabe assim que os scripts rodam; a que pergunta algo antes tem data-espera no <html> e chama `pronta()`.
  function pronta() {
    const raiz = typeof document !== 'undefined' && document.documentElement;
    if (raiz && raiz.dataset && !raiz.dataset.pronta) raiz.dataset.pronta = 'sim';
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset) {
    if (!('espera' in document.documentElement.dataset)) {
      if (document.readyState === 'complete') pronta(); else document.addEventListener('DOMContentLoaded', pronta, { once: true });
    }
    // uma pergunta que não volta (ou um erro no meio) nunca deixa a página sem uma parte dela
    window.addEventListener('load', () => setTimeout(pronta, 4000), { once: true });
  }

  // ---------------------------------------------------------------------------
  // Chave: vem no fragmento (#t=...), que não vai para o servidor nem para log. Sai da barra de endereço e fica só
  // nesta aba (sessionStorage), valendo para as duas páginas do mesmo endereço.
  // ---------------------------------------------------------------------------
  // v0.59.0: a chave desta execução também fica no localStorage (só deste endereço, 127.0.0.1:porta): o app instalado
  // (o site na tela inicial) abre sem o #t= e ainda conversa enquanto o mesmo gemini-code estiver rodando. Quando ele
  // é aberto de novo a chave muda, a antiga recebe 401 e a página pede o endereço novo.
  // v0.105.0: como a página foi aberta (o atalho do app no Android e do app instalado: "#modo=medicina" ou
  // "?modo=medicina", "painel=conversas"). Lido aqui, antes de a chave sair da barra; só nomes simples, conferidos
  // depois pela página contra a lista dela.
  const ABERTURA = (() => {
    let h;
    let q;
    try { h = new URLSearchParams(String(location.hash || '').replace(/^#/, '')); q = new URLSearchParams(String(location.search || '')); } catch { return Object.freeze({ modo: '', painel: '' }); }
    const modo = q.get('modo') || h.get('modo') || '';
    const painel = q.get('painel') || h.get('painel') || '';
    return Object.freeze({ modo: /^[a-z]{2,20}$/.test(modo) ? modo : '', painel: painel === 'conversas' ? 'conversas' : '' });
  })();

  function lerToken() {
    // v0.88.0: na versão web nada vai para um servidor: não há chave (um "#t=" de um link do celular só sai da barra)
    if (WEB) {
      if (/[#&]t=/.test(location.hash)) history.replaceState(null, '', location.pathname);
      return 'web';
    }
    const m = /[#&]t=([A-Za-z0-9_-]{16,})/.exec(location.hash);
    let t = m ? m[1] : '';
    try {
      if (t) { localStorage.setItem('gc-token', t); sessionStorage.setItem('gc-token', t); } else t = sessionStorage.getItem('gc-token') || localStorage.getItem('gc-token') || '';
    } catch { /* sem armazenamento: fica só em memória */ }
    if (m) history.replaceState(null, '', location.pathname);
    return t;
  }

  /** v0.59.0: o app instalável (service worker): a página abre mesmo com o gemini-code desligado e diz como ligar. */
  function registrarApp({ publicado = Boolean(WEB) } = {}) {
    if (APP || !('serviceWorker' in navigator)) return; // v0.107.0: no app do Android, as páginas já vêm dentro dele
    // v0.88.0: a versão web publicada (https, ou este aparelho) também abre sem internet e se instala como app
    if (publicado ? !window.isSecureContext : !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
    const sw = navigator.serviceWorker;
    const conferir = publicado && sw.controller ? seguirAVersao(sw) : null;
    // depois de a página estar pronta, para guardar os arquivos não disputar a rede com ela
    const registrar = () => sw.register('/sw.js').then(conferir).catch(() => { /* sem app: o site funciona igual */ });
    if (document.readyState === 'complete') registrar(); else window.addEventListener('load', registrar, { once: true });
  }

  // ---------------------------------------------------------------------------
  // v0.116.0: a versão nova do site já na hora de abrir. A página vem da cópia do aparelho, sem esperar a rede; por isso, depois
  // de uma atualização, quem abria o site via a tela antiga, e a nova só na vez seguinte. Agora a página confere logo que abre
  // (e quando a pessoa volta a ela depois de um tempo) e, se chega uma versão nova sem ninguém ter mexido em nada, troca sozinha:
  // ela já está inteira no aparelho, e abre num instante. Com a página em uso nada muda debaixo do dedo: a faixa oferece.
  // ---------------------------------------------------------------------------
  const LONGE_MS = 5 * 60000; // quem volta depois disso está abrindo a página de novo
  const CONFERIR_MS = 15 * 60000;
  const TROCA_MS = 60000; // no máximo uma troca sozinha por minuto: nunca um vai e volta
  let livreParaTrocar = null;
  /** Uma página que guarda tudo o que a pessoa fez diz quando recarregar não perde nada: só ela troca sozinha depois de usada. */
  const podeRecarregar = (livre) => { livreParaTrocar = livre; };
  function seguirAVersao(sw) {
    let mexeu = 'pedido' in document.documentElement.dataset; // (web-inicio.js: o endereço pedia algo, como a volta do Google)
    let agora = false; // mexeu desde que abriu, ou desde que voltou depois de um tempo longe
    let saiu = 0;
    let voltou = false;
    let pronta = false;
    let conferida = 0;
    const marcar = (ev) => { if (ev.isTrusted) mexeu = agora = true; };
    for (const tipo of ['pointerdown', 'touchstart', 'keydown', 'wheel', 'input', 'paste', 'drop']) window.addEventListener(tipo, marcar, { capture: true, passive: true });
    const podeTrocar = () => {
      const { userActivation } = navigator;
      if (userActivation && userActivation.hasBeenActive && !voltou) mexeu = agora = true; // um toque de antes de este script chegar
      if (agora || document.querySelector('dialog[open]')) return false;
      return livreParaTrocar ? Boolean(livreParaTrocar()) : !mexeu;
    };
    const trocouHaPouco = () => {
      try {
        if (Math.abs(Date.now() - Number(sessionStorage.getItem('gc-trocou-de-versao'))) < TROCA_MS) return true;
        sessionStorage.setItem('gc-trocou-de-versao', String(Date.now()));
        return false;
      } catch { return true; } // sem onde anotar, só oferece
    };
    async function trocar() {
      if (podeTrocar()) {
        await antesDeSair();
        if (podeTrocar() && !trocouHaPouco()) { location.reload(); return; }
      }
      avisoDeVersaoNova();
    }
    const conferir = () => {
      if (conferida && Date.now() - conferida < CONFERIR_MS) return;
      conferida = Date.now();
      sw.getRegistration().then((r) => r && r.update()).catch(() => { /* sem internet: fica para a próxima */ });
    };
    sw.addEventListener('controllerchange', () => { pronta = true; trocar(); }, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { saiu = Date.now(); return; }
      if (!saiu || Date.now() - saiu < LONGE_MS) return;
      voltou = true;
      agora = false;
      if (pronta) trocar(); else conferir();
    });
    return conferir;
  }
  /** v0.110.0: o rascunho que ainda está sendo gravado (cifrado, na versão web) termina antes de a página sair. */
  async function antesDeSair() {
    document.dispatchEvent(new Event('gc-saindo'));
    await Promise.race([filaDosRascunhos, new Promise((ok) => { setTimeout(ok, 1500); })]);
  }

  // ---------------------------------------------------------------------------
  // v0.110.0: a notificação do aparelho. No Chrome do Android, `new Notification` lança um erro: lá quem mostra é o service
  // worker. O texto é curto e nunca traz a conversa: ele aparece na tela bloqueada.
  // ---------------------------------------------------------------------------
  const podeNotificar = () => typeof window !== 'undefined' && !APP && typeof window.Notification === 'function' && window.isSecureContext !== false;
  const deixouNotificar = () => podeNotificar() && window.Notification.permission === 'granted';
  /** Pede uma vez, num toque da pessoa. @returns {Promise<boolean>} */
  async function pedirNotificacao() {
    if (!podeNotificar()) return false;
    try { if (window.Notification.permission === 'default') await window.Notification.requestPermission(); } catch { /* o navegador não deixou perguntar */ }
    return deixouNotificar();
  }
  /** @returns {Promise<boolean>} apareceu? */
  async function notificar(titulo, texto, { tag = 'gemini-code', abrir = '/chat' } = {}) {
    if (!deixouNotificar()) return false;
    const opcoes = { body: String(texto || '').slice(0, 300), tag, icon: '/icone-192.png', data: { abrir } };
    const nome = String(titulo || 'Gemini Code').slice(0, 80);
    try {
      const sw = navigator.serviceWorker;
      const registro = sw && sw.controller ? await sw.getRegistration() : null;
      if (registro && registro.showNotification) { await registro.showNotification(nome, opcoes); return true; }
    } catch { /* sem o service worker: tenta o jeito do computador */ }
    try {
      const n = new window.Notification(nome, opcoes);
      n.onclick = () => { window.focus(); n.close(); };
      return true;
    } catch { return false; }
  }

  // ---------------------------------------------------------------------------
  // v0.82.0: o site fora do ar ou aberto de novo. O Android fecha o Termux para poupar bateria, e a página (ou o app
  // instalado, que vem do cache) continua aberta: cada pedido falhava com o "Failed to fetch" do navegador, em inglês,
  // ou com "HTTP 401" depois de o site ser aberto de novo (com outra chave). Agora uma faixa fixa diz o que houve e o
  // comando desta página, e quem chamou recebe o erro em português. O "Parar" (AbortError) passa como antes.
  // ---------------------------------------------------------------------------
  const COMANDO_DA_PAGINA = Object.freeze({
    '/xadrez': 'gemini-code xadrez', '/biblia': 'gemini-code biblia', '/automacoes': 'gemini-code automacao', '/dia': 'gemini-code dia',
    '/chaves': 'gemini-code chaves', '/treino': 'gemini-code treino', '/musica': 'gemini-code musica', '/design': 'gemini-code design',
    '/estudo': 'gemini-code estudo', '/bichinho': 'gemini-code bichinho',
  });
  // v0.107.0: no computador não há Termux: quem está aberto é o terminal. (O site só abre no aparelho onde ele roda.)
  const NAVEGADOR = typeof navigator === 'undefined' ? '' : String(navigator.userAgent || '');
  const NO_COMPUTADOR = !APP && /Windows NT|Macintosh|X11|CrOS/.test(NAVEGADOR) && !/Android|Mobile/.test(NAVEGADOR);
  const TERMINAL = NO_COMPUTADOR ? 'terminal' : 'Termux';
  // aberto pelo ícone do computador (src/pc/app.js), não há terminal nenhum: o site roda escondido e se desliga sozinho uma
  // hora depois de a última página fechar. Esta diz de tempos em tempos que está aberta (avisarPresenca).
  const PELO_ICONE = typeof document !== 'undefined' && Boolean(document.querySelector('meta[name="gc-presenca"]'));
  const FOI_FECHADO = PELO_ICONE ? 'ele foi desligado?' : `o ${TERMINAL} foi fechado?`;
  const SEM_SERVIDOR = PELO_ICONE ? `sem conexão com o Gemini Code (${FOI_FECHADO})` : `sem conexão com o gemini-code (o ${TERMINAL} com o site foi fechado?)`;
  const CAIU_NO_MEIO = `a conexão com o gemini-code caiu no meio da resposta (${FOI_FECHADO})`;
  const comandoDaPagina = () => COMANDO_DA_PAGINA[location.pathname] || 'gemini-code site --abrir';
  /**
   * A faixa fixa: tipo "servidor" (não responde) ou "sessao" (a página é de uma vez anterior do site; `recarregar`: outra aba
   * já tem a chave nova, e recarregar esta resolve). Uma só por vez.
   */
  function avisoDoServidor(tipo, { recarregar = false } = {}) {
    if (WEB || typeof document === 'undefined' || !document.body) return; // v0.88.0: na versão web não há servidor
    const antiga = document.querySelector('.aviso-servidor');
    if (antiga) {
      if (antiga.dataset.tipo === tipo || antiga.dataset.tipo === 'sessao') return;
      antiga.remove();
    }
    const texto = recarregar ? 'O Gemini Code foi aberto de novo. Recarregue para continuar nesta página.'
      : PELO_ICONE ? 'O Gemini Code foi desligado. Abra de novo pelo ícone dele neste computador.'
        : tipo === 'sessao' ? `Esta página é de uma vez anterior do site (o gemini-code foi aberto de novo). No ${TERMINAL}, rode: ${comandoDaPagina()}`
          : `O gemini-code não está rodando neste aparelho. Abra o ${TERMINAL} e rode: ${comandoDaPagina()}`;
    montarFaixa({
      classe: 'aviso-servidor', tipo, papel: 'alert', botao: recarregar ? 'Recarregar' : 'Tentar de novo', texto,
      comTermux: !recarregar && /android/i.test(navigator.userAgent || ''),
    });
  }
  /** v0.107.0: a versão web terminou de baixar uma versão nova (esta página segue na dela até recarregar). */
  function avisoDeVersaoNova() {
    if (!document.body || document.querySelector('.aviso-versao')) return;
    montarFaixa({ classe: 'aviso-versao', papel: 'status', botao: 'Atualizar', texto: 'Uma versão nova do site está pronta.', emCima: true });
  }
  /** Uma faixa fixa com o texto, um botão (recarrega a página, ou `aoTocar`) e o ✕. `someEm`: sai sozinha depois disso (ms). */
  function montarFaixa({ classe, tipo = '', papel, texto: dizer, botao, comTermux = false, emCima = false, aoTocar = null, someEm = 0 }) {
    const criarEl = (tag, texto) => { const e = document.createElement(tag); if (texto) e.textContent = texto; return e; };
    const faixa = criarEl('div');
    faixa.className = classe;
    if (tipo) faixa.dataset.tipo = tipo;
    faixa.setAttribute('role', papel);
    // o estilo vai pelo CSSOM (a CSP barra style="..."), igual em todas as páginas
    Object.assign(faixa.style, {
      position: 'fixed', left: '12px', right: '12px', [emCima ? 'top' : 'bottom']: '12px', zIndex: '2147483000', display: 'flex', flexWrap: 'wrap',
      alignItems: 'center', gap: '8px 10px', padding: '12px 14px', borderRadius: '14px', border: '0',
      font: '14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', boxShadow: '0 8px 28px rgba(0, 0, 0, 0.35)',
      ...(emCima ? { maxWidth: '460px', margin: '0 auto', boxSizing: 'border-box' } : {}),
    });
    const texto = criarEl('span', dizer);
    texto.style.flex = emCima ? '1 1 150px' : '1 1 220px';
    faixa.append(texto);
    const estiloBotao = (b) => Object.assign(b.style, {
      minHeight: '36px', padding: '6px 12px', borderRadius: '10px', borderWidth: '1px', borderStyle: 'solid', background: 'transparent',
      color: 'inherit', font: 'inherit', fontWeight: '600', cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
    });
    if (APP && classe === 'aviso-servidor') { // v0.107.0: o app do Android liga o site do Termux de novo sozinho
      texto.textContent = tipo === 'sessao' ? 'O gemini-code do Termux foi aberto de novo: esta página é da vez anterior.' : 'O gemini-code do Termux parou.';
      const ligar = criarEl('button', 'Ligar de novo');
      ligar.type = 'button';
      ligar.addEventListener('click', () => APP.religar());
      estiloBotao(ligar);
      faixa.append(ligar);
    } else if (comTermux) {
      const abrir = criarEl('a', 'Abrir o Termux');
      abrir.href = 'intent:#Intent;package=com.termux;end';
      estiloBotao(abrir);
      faixa.append(abrir);
    }
    const denovo = criarEl('button', botao);
    denovo.type = 'button';
    denovo.addEventListener('click', async () => {
      if (aoTocar) { aoTocar(); return; }
      await antesDeSair();
      location.reload();
    });
    estiloBotao(denovo);
    const fechar = criarEl('button', '✕');
    fechar.type = 'button';
    fechar.setAttribute('aria-label', 'Fechar o aviso');
    fechar.title = 'Fechar o aviso';
    fechar.addEventListener('click', () => faixa.remove());
    estiloBotao(fechar);
    faixa.append(denovo, fechar);
    // as cores ao contrário das da página (como um aviso do sistema): escura no tema claro e clara no escuro, senão
    // ela some no fundo escuro. Acompanha a troca de tema enquanto está na tela.
    const pintar = () => {
      // a faixa saiu da página (o ✕, outra faixa, o site de volta): para de acompanhar
      if (!faixa.isConnected) { window.removeEventListener('gc-tema', pintar); return; }
      const escuro = temaEscuro();
      faixa.style.background = escuro ? '#f3f4f6' : '#111827';
      faixa.style.color = escuro ? '#111827' : '#ffffff';
      for (const b of faixa.querySelectorAll('a, button')) b.style.borderColor = escuro ? 'rgba(17, 24, 39, 0.6)' : 'rgba(255, 255, 255, 0.55)';
    };
    document.body.append(faixa);
    pintar();
    window.addEventListener('gc-tema', pintar);
    // quem está com o foco nela (o teclado, o leitor de tela) não a perde no meio
    const sair = () => { if (faixa.contains(document.activeElement)) setTimeout(sair, 3000); else faixa.remove(); };
    if (someEm) setTimeout(sair, someEm);
    return faixa;
  }
  function criarApi(token) {
    // v0.88.0: a versão web responde aqui mesmo (web-api.js), com a mesma forma de resposta, sem rede
    if (WEB) return (caminho, corpo, { signal } = {}) => WEB.pedir(caminho, corpo || {}, { signal });
    const api = async (caminho, corpo, { signal } = {}) => {
      let r;
      try {
        r = await fetch(caminho, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(corpo || {}),
          cache: 'no-store',
          ...(signal ? { signal } : {}),
        });
      } catch (e) {
        if ((e && e.name === 'AbortError') || (signal && signal.aborted)) throw e;
        avisoDoServidor('servidor');
        throw Object.assign(new Error(SEM_SERVIDOR), { semServidor: true });
      }
      if (r.status === 401) avisoDoServidor('sessao', { recarregar: pegarChaveNova(token) });
      else {
        // respondeu: se a faixa de "não está rodando" estava aberta, o site voltou
        const faixa = typeof document !== 'undefined' && document.querySelector('.aviso-servidor[data-tipo="servidor"]');
        if (faixa) faixa.remove();
      }
      return r;
    };
    avisarPresenca(api, token);
    abrirNoServidor = token ? (ultra) => { api('/api/esquentar', ultra ? { ultra: true } : {}).catch(() => { /* a faixa já disse */ }); } : null;
    return api;
  }

  /** O site foi aberto de novo noutra aba, que já guardou a chave nova: ao recarregar, esta usa a mesma. */
  function pegarChaveNova(antiga) {
    try {
      const nova = localStorage.getItem('gc-token') || '';
      if (nova === antiga || !/^[A-Za-z0-9_-]{16,}$/.test(nova)) return false;
      sessionStorage.setItem('gc-token', nova);
      return true;
    } catch { return false; }
  }
  let avisandoPresenca = false;
  /** Diz ao site do ícone que esta página está aberta, e quando ela fecha. */
  function avisarPresenca(api, token) {
    if (!PELO_ICONE || avisandoPresenca) return;
    avisandoPresenca = true;
    // um nome por janela: ao passar de uma página para outra nela, a nova toma o lugar da antiga
    let id = '';
    try { id = sessionStorage.getItem('gc-janela') || ''; } catch { /* sem sessionStorage: um nome por página */ }
    if (!id) id = `${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    try { sessionStorage.setItem('gc-janela', id); } catch { /* idem */ }
    const eu = { id, pagina: location.pathname };
    const avisar = () => { api('/api/vivo', eu).catch(() => { /* a faixa já disse */ }); };
    avisar();
    setInterval(avisar, 4 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) avisar(); });
    window.addEventListener('pageshow', (e) => { if (e.persisted) avisar(); });
    window.addEventListener('pagehide', () => {
      fetch('/api/vivo', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ ...eu, fechou: true }) }).catch(() => { /* já desligado */ });
    });
  }

  // v0.107.0: quem começa a escrever ou a falar já abre a conexão com a IA (só a conexão, sem texto nem chave): quando a
  // mensagem vai, ela não espera a rede. Na versão web é o navegador que abre; no site do celular, o servidor.
  const ESQUENTAR_DE_NOVO_MS = 9000;
  let abrirNoServidor = null;
  const esquentouEm = { normal: -ESQUENTAR_DE_NOVO_MS, ultra: -ESQUENTAR_DE_NOVO_MS };
  /** `ultra`: com o ⚡ ligado, quem responde pode ser o modelo de outra empresa: é com ela que a conexão abre. */
  function esquentar({ ultra = false } = {}) {
    const qual = ultra ? 'ultra' : 'normal';
    if (performance.now() - esquentouEm[qual] < ESQUENTAR_DE_NOVO_MS) return;
    esquentouEm[qual] = performance.now();
    if (WEB) { window.GeminiWebBase.esquentar({ ultra }); return; }
    if (abrirNoServidor) abrirNoServidor(ultra);
  }

  /** Os eventos da conversa, um JSON por linha, conforme chegam. */
  async function* eventos(res) {
    const leitor = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      let parte;
      try { parte = await leitor.read(); } catch (e) {
        // v0.82.0: a conexão caiu no meio da resposta (o Android fechou o Termux): em português e com a faixa, em vez do
        // "network error" do navegador. O "Parar" (AbortError) passa como antes.
        if ((e && e.name === 'AbortError') || WEB) throw e;
        avisoDoServidor('servidor');
        throw Object.assign(new Error(CAIU_NO_MEIO), { semServidor: true });
      }
      const { value, done } = parte;
      buf += done ? '\n' : dec.decode(value, { stream: true }); // a última linha pode vir sem a quebra
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const linha = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (linha) { try { yield JSON.parse(linha); } catch { /* linha quebrada: ignora */ } }
      }
      if (done) return;
    }
  }

  // ---------------------------------------------------------------------------
  // v0.107.0: o que a IA escreve mora em markdown-nucleo.js (e as contas, em formula-nucleo.js): o mesmo código na página,
  // na versão web e no Node. Lidos a cada uso (a ordem dos <script> da página não importa).
  // ---------------------------------------------------------------------------
  const MD = () => window.MarkdownNucleo;
  /** Texto em Markdown -> blocos (ver markdown-nucleo.js). */
  const analisarMarkdown = (texto) => MD().analisar(texto);
  /** Endereço aceitável para um link: só http/https; '' se não for. */
  const linkSeguro = (url) => MD().linkSeguro(url);
  function hostDe(href) {
    try { return new URL(href).host; } catch { return ''; }
  }
  /** Um desenho de linha (o traço num quadro de 24 x 24, como os de desenhos-nucleo.js). Quem ouve a tela não precisa dele. */
  function icone(traco, doc = document) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = doc.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const p = doc.createElementNS(NS, 'path');
    p.setAttribute('d', traco);
    s.append(p);
    return s;
  }
  /** Troca o texto de um botão sem apagar o desenho dele (o texto de um botão com desenho mora num `.rotulo`). */
  function rotular(botao, texto) { (botao.querySelector('.rotulo') || botao).textContent = texto; }
  /** O botão diz se copiou, e volta ao rótulo dele. */
  function avisarCopia(botao, ok) {
    if (!botao) return;
    if (!botao.dataset.rotulo) botao.dataset.rotulo = botao.textContent;
    rotular(botao, ok ? 'Copiado' : 'Não consegui copiar');
    botao.dataset.avisando = 'true'; // no celular, onde só o desenho aparece, o aviso aparece ao lado dele
    clearTimeout(botao._gcTimer);
    botao._gcTimer = setTimeout(() => { rotular(botao, botao.dataset.rotulo); delete botao.dataset.avisando; }, 1600);
  }
  async function copiarTexto(texto, botao) {
    let ok = false;
    try { await navigator.clipboard.writeText(String(texto)); ok = true; } catch { /* sem permissão para a área de transferência */ }
    avisarCopia(botao, ok);
    return ok;
  }
  /**
   * Uma área em que dá para soltar arquivos (além de tocar para escolher): ela fica em destaque com o arquivo em cima, e
   * `aoSoltar` recebe a lista. Solto fora dela, nada acontece (sem isto o navegador abriria o arquivo no lugar da página).
   */
  function soltarArquivos(area, aoSoltar) {
    const tem = (ev) => Boolean(ev.dataTransfer) && Array.from(ev.dataTransfer.types || []).includes('Files');
    let dentro = 0;
    const sair = () => { dentro = 0; delete area.dataset.soltando; };
    area.addEventListener('dragenter', (ev) => { if (tem(ev)) { dentro += 1; area.dataset.soltando = 'true'; } });
    area.addEventListener('dragleave', () => { dentro -= 1; if (dentro <= 0) sair(); });
    area.addEventListener('drop', (ev) => { if (!tem(ev)) return; sair(); const lista = [...ev.dataTransfer.files]; if (lista.length) aoSoltar(lista); });
    for (const tipo of ['dragover', 'drop']) window.addEventListener(tipo, (ev) => { if (tem(ev)) ev.preventDefault(); });
  }
  /** O que está na tela sem o que é só da tela: a conta em texto corrido, a figurinha pelo nome, sem o topo do código. */
  function semEnfeites(raiz) {
    const F = window.FormulaNucleo;
    for (const e of raiz.querySelectorAll('.md-codigo-topo, .md-host')) e.remove();
    for (const e of raiz.querySelectorAll('.mc')) if (F && e.dataset.tex) e.replaceWith(e.dataset.antes || '', F.paraTexto(e.dataset.tex), e.dataset.depois || '', ...(e.classList.contains('mc-bloco') ? [document.createElement('br')] : []));
    for (const e of raiz.querySelectorAll('.figurinha')) e.replaceWith((e.getAttribute('aria-label') || '').replace(/^Figurinha: /, ''));
    for (const e of raiz.querySelectorAll('table')) { e.border = '1'; e.cellPadding = '4'; e.style.borderCollapse = 'collapse'; }
    return raiz;
  }
  /** A resposta em texto limpo: as contas em texto corrido, a figurinha pelo nome e o negrito como o WhatsApp entende. */
  function textoDaResposta(texto) {
    const B = bicho();
    return MD().paraTexto(B ? B.figurinhasComoNome(texto) : texto);
  }
  /**
   * v0.107.0: "Copiar resposta": em texto limpo (as contas em texto corrido, o negrito como o WhatsApp entende) e, onde o
   * navegador deixa, também com a formatação, para colar num documento ou num e-mail com títulos, listas e tabelas.
   */
  async function copiarResposta(texto, el, botao) {
    const limpo = textoDaResposta(texto);
    if (el && typeof window.ClipboardItem === 'function' && navigator.clipboard && typeof navigator.clipboard.write === 'function') {
      try {
        const html = semEnfeites(el.cloneNode(true)).innerHTML;
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([limpo], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
        avisarCopia(botao, true);
        return true;
      } catch { /* este navegador só copia texto */ }
    }
    return copiarTexto(limpo, botao);
  }

  // ---------------------------------------------------------------------------
  // v0.115.0: compartilhar e baixar, iguais em todas as páginas. Compartilhar abre a folha do aparelho (WhatsApp, Telegram,
  // e-mail...): o app, para quem vai e se vai, quem decide é a pessoa. Só aparece onde o navegador tem isso, e só para os
  // tipos de arquivo que ele aceita. No app do Android, quem abre a folha é a ponte (app-ponte.js), com a mesma cara.
  // ---------------------------------------------------------------------------
  const MAX_COMPARTILHAR = 100000; // letras: no Android, um texto maior não passa de um app para o outro (vai como arquivo)
  // os tipos comuns, que os navegadores passam para outro app; um .json ou um .glb eles podem recusar só na hora do toque
  const TIPO_QUE_VAI = /\.(?:avif|bmp|css|csv|flac|gif|html?|ico|jpe?g|m4[av]|mp[34]|mpe?g|og[agv]|opus|pdf|png|svg|tiff?|txt|wav|web[amp])$/i;
  /** O arquivo do jeito que a folha de compartilhar aceita: o tipo sem o "; charset=...". */
  const arquivoDe = (blob, nome) => new File([blob], nome, { type: String(blob.type || '').split(';')[0] });
  /** Dá para compartilhar aqui (um texto ou, com `arquivo`, este arquivo)? */
  function podeCompartilhar(arquivo = null) {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
    if (!arquivo) return true;
    if (!APP && !TIPO_QUE_VAI.test(arquivo.name)) return false;
    try { return typeof navigator.canShare === 'function' && navigator.canShare({ files: [arquivo] }); } catch { return false; }
  }
  /** Abre a folha de compartilhar. @returns {Promise<boolean>} false: a pessoa fechou sem mandar. O erro já vem em português. */
  async function compartilhar({ texto = '', arquivo = null } = {}) {
    let dados = arquivo ? { files: [arquivo] } : { text: texto };
    if (!arquivo && texto.length > MAX_COMPARTILHAR) {
      const longo = new File([texto], 'gemini-code.txt', { type: 'text/plain' });
      if (!podeCompartilhar(longo)) throw new Error('O texto é longo demais para passar para outro app: use "Copiar".');
      dados = { files: [longo] };
    }
    try { await navigator.share(dados); return true; } catch (e) {
      if (e && e.name === 'AbortError') return false;
      if (e && e.name === 'InvalidStateError') throw new Error('Já há um compartilhamento aberto.', { cause: e });
      throw new Error(arquivo ? 'O aparelho não deixou compartilhar este arquivo: baixe e mande pelo outro app.' : 'O aparelho não deixou compartilhar: use "Copiar" e cole no outro app.', { cause: e });
    }
  }
  /** Liga um botão "Compartilhar" da página ao arquivo que acabou de ficar pronto (ele só aparece onde dá para mandar). */
  function ligarCompartilhar(botao, blob, nome, aoErrar) {
    const arquivo = arquivoDe(blob, nome);
    botao.hidden = !podeCompartilhar(arquivo);
    botao.onclick = () => { compartilhar({ arquivo }).catch((e) => aoErrar(e.message)); };
  }
  /**
   * Baixa um arquivo feito na página. No celular, onde o navegador sabe mandar esse tipo para outro app, uma faixa oferece
   * isso em seguida (o app do Android já mostra a dele, com "Abrir" e "Compartilhar").
   */
  function baixarArquivo(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    const arquivo = arquivoDe(blob, nome);
    if (APP || !window.matchMedia('(pointer: coarse)').matches || !podeCompartilhar(arquivo)) return;
    for (const antiga of document.querySelectorAll('.aviso-baixado')) antiga.remove();
    if (document.querySelector('.aviso-versao')) return; // a faixa da versão nova já está nesse lugar
    const faixa = montarFaixa({
      classe: 'aviso-baixado', papel: 'status', emCima: true, someEm: 15000, botao: 'Compartilhar', texto: `${nome} foi para os downloads.`,
      aoTocar: async () => {
        try { if (await compartilhar({ arquivo })) faixa.remove(); } catch (e) { faixa.firstChild.textContent = e.message; }
      },
    });
  }
  // copiar um pedaço selecionado que tem uma conta: sem isto, "x = −b/2a" ia para a área de transferência como "x=−b2a"
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('touchstart', () => {}, { passive: true }); // (no iPhone, o ":active" das folhas só vale com alguém ouvindo o toque)
    document.addEventListener('copy', (ev) => {
      const sel = window.getSelection && window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed || !ev.clipboardData) return;
      const pedaco = sel.getRangeAt(0).cloneContents();
      if (!pedaco.querySelector('.mc')) return;
      const caixa = document.createElement('div');
      caixa.className = 'md-copia';
      caixa.append(semEnfeites(pedaco));
      document.body.append(caixa); // o innerText só põe as quebras de linha do que está na página
      ev.clipboardData.setData('text/plain', caixa.innerText.trim());
      ev.clipboardData.setData('text/html', caixa.innerHTML);
      caixa.remove();
      ev.preventDefault();
    });
  }

  /** Blocos -> um fragmento pronto para entrar na página. */
  const montarMarkdown = (blocos, doc = document, { base = 2 } = {}) => porFigurinhas(MD().montar(blocos, doc, { base, copiar: copiarTexto }), doc);
  /** Desenha uma resposta que chega aos pedaços, refazendo só o fim dela: { atualizar(texto), terminar(texto), zerar() }. */
  const criarDesenhista = (el, doc = document, { base = 2 } = {}) => MD().criarDesenhista(el, doc, { base, copiar: copiarTexto, enfeitar: (no) => porFigurinhas(no, doc) });
  /**
   * A resposta que vai chegando num painel (o tutor do estudo, o treinador, a IA do xadrez...): no ritmo da tela e só o
   * fim dela a cada vez. A lista acompanha o fim só para quem já está nele (quem subiu para reler não é puxado).
   * `criar()` põe a mensagem vazia na lista e devolve o elemento dela.
   */
  function respostaAoVivo(criar, lista) {
    let li = null;
    let desenhista = null;
    let quadro = 0;
    let texto = '';
    const desenhar = (final) => {
      quadro = 0;
      const noFim = !lista || lista.scrollHeight - lista.scrollTop - lista.clientHeight < 80;
      if (!li) { li = criar(); desenhista = criarDesenhista(li, document); }
      if (final) desenhista.terminar(texto); else desenhista.atualizar(texto);
      if (lista && noFim) lista.scrollTop = lista.scrollHeight;
    };
    /** O texto inteiro até aqui; `final`: a resposta acabou (desenha na hora, até numa aba escondida). */
    return (t, final) => {
      if (!t) return;
      texto = t;
      if (final) { cancelAnimationFrame(quadro); desenhar(true); } else if (!quadro) quadro = requestAnimationFrame(() => desenhar(false));
    };
  }

  // ---------------------------------------------------------------------------
  // v0.107.0: os rascunhos (o que a pessoa está escrevendo, por conversa): recarregar, trocar de página ou o app fechar no
  // meio não apaga. No celular ficam neste navegador (como os cartões do estudo); na versão web, cifrados no cofre dela.
  // ---------------------------------------------------------------------------
  const CHAVE_RASCUNHOS = 'gemini-code-rascunhos';
  const MAX_RASCUNHOS = 20;
  const MAX_RASCUNHO = 200000;
  const ondeRascunhar = WEB && WEB.guardado
    ? { ler: () => WEB.guardado.ler('rascunhos'), gravar: (v) => WEB.guardado.gravar('rascunhos', v) }
    : { ler: async () => JSON.parse(localStorage.getItem(CHAVE_RASCUNHOS) || 'null'), gravar: async (v) => localStorage.setItem(CHAVE_RASCUNHOS, JSON.stringify(v)) };
  /** O guardado, conferido: pares [conversa, texto], do mais novo para o mais antigo ('' é a conversa que ainda não tem id). */
  const rascunhosDe = (l) => (Array.isArray(l) ? l : []).filter((x) => Array.isArray(x) && typeof x[0] === 'string' && /^[\w-]{0,64}$/.test(x[0])
    && typeof x[1] === 'string' && x[1].trim() && x[1].length <= MAX_RASCUNHO).slice(0, MAX_RASCUNHOS);
  let filaDosRascunhos = Promise.resolve(); // um por vez: duas gravações juntas perderiam uma
  const rascunhos = Object.freeze({
    /** O que ficou escrito nesta conversa ('' se nada, ou se o navegador não guarda). */
    async ler(conversa) {
      try { await filaDosRascunhos; const r = rascunhosDe(await ondeRascunhar.ler()).find((x) => x[0] === conversa); return r ? r[1] : ''; } catch { return ''; }
    },
    guardar(conversa, texto) {
      filaDosRascunhos = filaDosRascunhos.then(async () => {
        const antes = rascunhosDe(await ondeRascunhar.ler());
        const atual = antes.find((x) => x[0] === conversa);
        if ((atual ? atual[1] : '') === texto || (!atual && !texto.trim())) return;
        await ondeRascunhar.gravar(rascunhosDe([[conversa, texto], ...antes.filter((x) => x[0] !== conversa)]));
      }).catch(() => { /* sem espaço, trancado ou sem armazenamento: o texto continua na caixa */ });
      return filaDosRascunhos;
    },
  });

  // ---------------------------------------------------------------------------
  // v0.107.0: "Corrigir a escrita" de um campo: a ortografia, os acentos e as vírgulas, sem mudar o que a pessoa disse
  // (o servidor confere). Mostra o que mudou e dá para desfazer; enquanto corrige, o campo continua livre.
  // ---------------------------------------------------------------------------
  /** Troca o texto do campo pelo caminho do navegador (o Ctrl+Z volta), sem abrir o teclado do celular. */
  function trocarTexto(campo, novo) {
    let foi = false;
    if (document.activeElement === campo) {
      campo.select();
      try { foi = document.execCommand('insertText', false, novo) && campo.value === novo; } catch { /* este navegador não troca assim */ }
    }
    if (!foi) { campo.value = novo; campo.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  const MOSTRAR_TROCAS = 4;
  function corretor({ api, campo, botao, faixa, anunciar = () => {}, aoFaltarChave = () => {} }) {
    let mexendo = false; // a mudança do campo é nossa, não da pessoa
    const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto !== undefined) e.textContent = texto; return e; };
    const fechar = () => { faixa.hidden = true; faixa.replaceChildren(); };
    const trocar = (novo) => { mexendo = true; try { trocarTexto(campo, novo); } finally { mexendo = false; } };
    function mostrar(texto, botoes = [], trocas = []) {
      const p = el('p', 'escrita-texto', texto);
      for (const t of trocas) {
        const par = el('span', 'escrita-troca');
        par.append(el('del', '', t.de || '(nada)'), document.createTextNode(' → '), el('ins', '', t.para || '(tirei)'));
        p.append(document.createTextNode(' '), par);
      }
      const x = el('button', 'escrita-fechar', '×');
      x.type = 'button';
      x.setAttribute('aria-label', 'Fechar o aviso da correção');
      x.addEventListener('click', () => { fechar(); campo.focus({ preventScroll: true }); });
      faixa.replaceChildren(p, ...botoes, x);
      faixa.hidden = false;
      anunciar(texto);
    }
    campo.addEventListener('input', () => { if (!mexendo) fechar(); });
    botao.addEventListener('click', async () => {
      if (botao.getAttribute('aria-busy') === 'true') return;
      const texto = campo.value;
      if (!/\p{L}{2}/u.test(texto)) { mostrar('Escreva a mensagem primeiro: eu conserto os acentos, as vírgulas e a ortografia, sem mudar o que você disse.'); return; }
      botao.setAttribute('aria-busy', 'true');
      mostrar('Corrigindo a escrita…');
      let d;
      try {
        const r = await api('/api/corrigir', { texto });
        d = await r.json().catch(() => ({}));
        if (!r.ok && !d.erro) d = { motivo: `não deu agora (HTTP ${r.status})` };
      } catch (e) { d = { motivo: (e && e.message) || 'sem conexão' }; } finally { botao.removeAttribute('aria-busy'); }
      if (campo.value !== texto) { mostrar('Você mudou o texto enquanto eu corrigia: toque de novo para corrigir como ele está agora.'); return; }
      if (d.igual) { mostrar('Não achei nada para corrigir: está tudo certo.'); return; }
      if (typeof d.texto !== 'string' || !d.texto) {
        mostrar(`Não corrigi: ${d.erro || d.motivo || 'não deu agora'}.`.replace(/\.\.$/, '.'));
        if (d.chave === true) aoFaltarChave();
        return;
      }
      trocar(d.texto);
      const trocas = (Array.isArray(d.trocas) ? d.trocas : []).filter((t) => t && typeof t.de === 'string' && typeof t.para === 'string').slice(0, MOSTRAR_TROCAS);
      const n = Number.isInteger(d.n) && d.n > 0 ? d.n : 0;
      const desfazer = el('button', 'escrita-botao', 'Desfazer');
      desfazer.type = 'button';
      desfazer.addEventListener('click', () => { trocar(texto); fechar(); campo.focus({ preventScroll: true }); anunciar('Voltou como você tinha escrito.'); });
      mostrar(!n ? 'Escrita corrigida.' : `${n === 1 ? 'Corrigi 1 ponto' : `Corrigi ${n} pontos`}${trocas.length < n ? ', entre eles' : ''}:`, [desfazer], n ? trocas : []);
    });
    return { fechar };
  }

  // ---------------------------------------------------------------------------
  // v0.99.0: as figurinhas do Tuim dentro do texto ("[figurinha:oi]", como as do WhatsApp). O desenho sai do núcleo do
  // bichinho (formas de tabelas fixas, montadas com createElementNS): um id que não está na lista fica como foi
  // escrito, e dentro de código a marca nunca vira desenho. Sem o núcleo na página, nada muda.
  // ---------------------------------------------------------------------------
  // o núcleo é lido a cada uso (a ordem dos <script> da página não importa)
  const bicho = () => (typeof window !== 'undefined' && window.BichinhoNucleo ? window.BichinhoNucleo : null);
  const SEM_FIGURINHA = new Set(['CODE', 'PRE', 'TEXTAREA', 'SCRIPT', 'STYLE', 'svg']);
  /** Uma figurinha pronta para a página: o desenho num span com o nome dela (para quem ouve a tela). */
  function figurinha(id, doc = document) {
    const B = bicho();
    const svg = B ? B.svgDaFigurinha(doc, id) : null;
    if (!svg) return null;
    const span = doc.createElement('span');
    span.className = 'figurinha';
    span.setAttribute('role', 'img');
    span.setAttribute('aria-label', `Figurinha: ${B.FIGURINHAS[String(id).toLowerCase()].nome}`);
    span.append(svg);
    return span;
  }
  /** Troca as marcas de figurinha pelo desenho, no que já foi montado (texto por texto, nunca dentro de código). */
  function porFigurinhas(raiz, doc = document) {
    const B = bicho();
    if (!B || !raiz) return raiz;
    const alvos = [];
    const andar = (no) => {
      for (const filho of no.childNodes || []) {
        if (filho.nodeType === 3) { if (/\[figurinha:/i.test(filho.nodeValue || '')) alvos.push(filho); } else if (filho.nodeType === 1 && !SEM_FIGURINHA.has(filho.tagName)) andar(filho);
      }
    };
    andar(raiz);
    for (const no of alvos) {
      const partes = B.partesComFigurinhas(no.nodeValue);
      if (!partes.some((p) => p.figurinha) || !no.parentNode) continue;
      const pedaco = doc.createDocumentFragment();
      for (const p of partes) {
        const f = p.figurinha ? figurinha(p.figurinha, doc) : null;
        if (f) pedaco.append(f);
        else if (p.texto) pedaco.append(doc.createTextNode(p.texto));
      }
      no.parentNode.replaceChild(pedaco, no);
    }
    return raiz;
  }
  /** O texto de uma fala sua, com as figurinhas desenhadas (o balão do chat; o resto vai como texto). */
  function textoComFigurinhas(texto, doc = document) {
    const el = doc.createElement('div');
    el.textContent = String(texto == null ? '' : texto);
    return porFigurinhas(el, doc);
  }

  // ---------------------------------------------------------------------------
  // v0.51.0: foto, vídeo e áudio na conversa. O arquivo vem da API (com a chave), vira um blob local e só então entra
  // na página (img/video/audio com blob:); o nome entra como texto. Nada de endereço de fora.
  // ---------------------------------------------------------------------------
  // o mesmo do servidor. Na versão web (v0.101.0, v0.102.0), web-api.js confere o teto de cada tipo (a foto até 50 MB, o
  // áudio até 120 MB, o vídeo até 1 GB): o que fica é bem menor (a foto redesenhada, o som refeito, os quadros do vídeo)
  const MAX_ENVIO = 1024 * 1024 * 1024;
  const MAX_PREVIA_AUTO = 150 * 1024 * 1024; // maior que isso, a prévia só carrega se a pessoa pedir
  /** Tipos que o servidor aceita; sem tipo (alguns celulares), pela extensão. */
  const TIPOS = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
    mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', '3gp': 'video/3gpp', m4v: 'video/x-m4v',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/opus', wav: 'audio/wav',
  };
  const ACEITOS = new Set(Object.values(TIPOS).concat(['image/jpg', 'audio/mp3', 'audio/x-m4a', 'audio/x-wav', 'audio/wave']));

  function tamanhoLegivel(n) {
    const u = ['bytes', 'KB', 'MB', 'GB'];
    let v = Number(n) || 0;
    let i = 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return `${i ? v.toFixed(v < 10 ? 1 : 0).replace('.', ',') : v} ${u[i]}`;
  }

  /** O tipo para mandar ao servidor ('' se não for um arquivo aceito) e a mídia: imagem, video, audio ou (v0.116.0) documento. */
  function tipoDoArquivo(arquivo) {
    const ext = (/\.([a-z0-9]{2,5})$/i.exec(arquivo.name || '') || [])[1];
    let tipo = String(arquivo.type || '').toLowerCase();
    if (!ACEITOS.has(tipo)) tipo = (ext && TIPOS[ext.toLowerCase()]) || '';
    if (!tipo && /^image\/hei[cf]$/.test(String(arquivo.type || ''))) tipo = String(arquivo.type);
    // v0.116.0: um documento (PDF, Word, planilha, código...): o que ele é de verdade, quem diz é o conteúdo
    const Doc = window.DocumentoNucleo;
    if (!tipo && Doc && Doc.ehDocumento(arquivo.name, arquivo.type)) return { tipo: Doc.TIPO_DO_ENVIO, midia: 'documento' };
    return { tipo, midia: tipo.startsWith('image/') ? 'imagem' : tipo.startsWith('video/') ? 'video' : tipo.startsWith('audio/') ? 'audio' : '' };
  }

  /**
   * Manda um arquivo para o servidor (POST /api/enviar, o arquivo cru), com o progresso. `senha`: a de um PDF protegido (só
   * para abrir). Um erro com `senha` ('falta' ou 'errada') é o PDF pedindo a senha.
   * @returns {{ promessa: Promise<object>, cancelar: () => void }} a promessa resolve com { id, nome, midia, tamanho, caminho }
   */
  function enviarArquivo(token, arquivo, tipo, { aoProgresso, senha = '' } = {}) {
    const recusado = (r, status) => Object.assign(new Error(typeof r.erro === 'string' && r.erro ? r.erro : `HTTP ${status}`), r.senha ? { senha: r.senha } : {});
    // v0.116.0: um arquivo que muda depois da escolha (o Android troca a data dos que vêm da galeria) nenhuma leitura abre mais:
    // o motivo é esse, e não a conexão nem o que o navegador diz em inglês
    const comOMotivo = async (e) => { try { await arquivo.slice(0, 1).arrayBuffer(); return e; } catch { return new Error('mudou depois que você escolheu: escolha de novo'); } };
    // v0.101.0: na versão web, a foto vai para o "servidor" do próprio navegador (web-api.js), sem rede: ele a desenha de
    // novo (sem o EXIF) e a guarda na memória da página até a mensagem ir. v0.102.0: o vídeo diz o andamento (os quadros)
    if (WEB) {
      const ctrl = new AbortController();
      const promessa = (async () => {
        let r;
        try { r = await WEB.pedir('/api/enviar', { arquivo, tipo, ...(senha ? { senha } : {}) }, { signal: ctrl.signal, ...(aoProgresso ? { aoProgresso } : {}) }); } catch (e) {
          if (ctrl.signal.aborted) throw Object.assign(new Error('cancelado'), { cancelado: true });
          throw e;
        }
        const j = await r.json().catch(() => ({}));
        if (ctrl.signal.aborted) throw Object.assign(new Error('cancelado'), { cancelado: true });
        if (r.status === 200 && j.ok) { if (aoProgresso) aoProgresso(1); return j; }
        throw await comOMotivo(recusado(j, r.status));
      })();
      promessa.catch(() => { /* quem chamou trata */ });
      return { promessa, cancelar: () => ctrl.abort() };
    }
    const xhr = new XMLHttpRequest();
    const promessa = new Promise((resolve, reject) => {
      xhr.open('POST', '/api/enviar');
      xhr.setRequestHeader('authorization', `Bearer ${token}`);
      xhr.setRequestHeader('content-type', tipo);
      xhr.setRequestHeader('x-nome', encodeURIComponent(String(arquivo.name || 'arquivo').slice(0, 200)));
      if (senha) xhr.setRequestHeader('x-senha', encodeURIComponent(senha));
      xhr.responseType = 'json';
      if (aoProgresso) xhr.upload.addEventListener('progress', (e) => { if (e.lengthComputable) aoProgresso(e.loaded / e.total); });
      xhr.addEventListener('load', () => {
        const r = xhr.response || {};
        if (xhr.status === 200 && r.ok) resolve(r);
        else reject(recusado(r, xhr.status));
      });
      xhr.addEventListener('error', () => { comOMotivo(new Error('a conexão caiu')).then(reject); });
      xhr.addEventListener('abort', () => reject(Object.assign(new Error('cancelado'), { cancelado: true })));
      xhr.send(arquivo);
    });
    return { promessa, cancelar: () => xhr.abort() };
  }

  /**
   * Um quadro de verdade no lugar do retângulo vazio/preto (sem tocar): o navegador só desenha um quadro depois de ir a
   * algum ponto do vídeo. Vai um pouco para a frente (os vídeos editados começam escurecidos, no fade) e, se a pessoa
   * der play sem mexer na barra, volta para o começo.
   */
  function mostrarQuadro(video) {
    let alvo = null;
    video.addEventListener('loadedmetadata', () => {
      if (video.currentTime || !video.paused || !(video.duration > 0)) return;
      alvo = Math.min(1.5, video.duration / 3);
      try { video.currentTime = alvo; } catch { alvo = null; }
    }, { once: true });
    video.addEventListener('play', () => {
      if (alvo !== null && Math.abs(video.currentTime - alvo) < 0.25) video.currentTime = 0;
      alvo = null;
    }, { once: true });
  }

  function elementoMidia(midia, url, nome, doc) {
    let el;
    if (midia === 'imagem') { el = doc.createElement('img'); el.alt = nome; el.decoding = 'async'; }
    else if (midia === 'video') { el = doc.createElement('video'); el.controls = true; el.playsInline = true; el.preload = 'metadata'; mostrarQuadro(el); }
    else { el = doc.createElement('audio'); el.controls = true; el.preload = 'metadata'; }
    el.className = 'midia-conteudo';
    el.src = url;
    return el;
  }

  // v0.84.0: a página tem uma tela cheia só, e a foto, o vídeo e o holograma pedem a mesma. O Chrome aceita na hora um
  // pedido feito enquanto a anterior ainda está saindo, e a saída, quando termina, tira a nova também: fechar uma foto e
  // abrir um vídeo logo em seguida fazia o vídeo fechar sozinho (o CI pegou; no navegador de verdade, 10 vezes em 10).
  // Por isso quem sai guarda a saída, e quem pede espera ela terminar (no máximo PRAZO_SAIDA_TELA_CHEIA_MS).
  const PRAZO_SAIDA_TELA_CHEIA_MS = 2000;
  let saidaDaTelaCheia = null;
  function guardarSaida(promessa) {
    const saida = Promise.race([Promise.resolve(promessa).catch(() => {}), new Promise((ok) => setTimeout(ok, PRAZO_SAIDA_TELA_CHEIA_MS))]);
    saidaDaTelaCheia = saida;
    saida.then(() => { if (saidaDaTelaCheia === saida) saidaDaTelaCheia = null; });
    return saida;
  }
  /** Sai da tela cheia quando `de` é quem está nela, e guarda a saída para o próximo pedido esperar. */
  function sairDaTelaCheia(doc, de) {
    if (!doc.fullscreenElement || doc.fullscreenElement !== de || !doc.exitFullscreen) return saidaDaTelaCheia || Promise.resolve();
    return guardarSaida(doc.exitFullscreen());
  }
  /** Pede a tela cheia para `el` depois que a saída anterior terminar, se `ainda()` continuar verdadeiro. */
  function pedirTelaCheia(el, ainda) {
    const pedir = () => {
      if (!ainda()) throw new Error('não é mais para pedir');
      return el.requestFullscreen({ navigationUI: 'hide' });
    };
    // sem saída pendente, pede na hora, ainda dentro do toque (como antes: há navegador que só aceita assim)
    if (!saidaDaTelaCheia) { try { return Promise.resolve(pedir()); } catch (e) { return Promise.reject(e); } }
    return saidaDaTelaCheia.then(pedir);
  }

  /**
   * v0.57.1: uma foto ou um vídeo na tela inteira, num fundo preto, com a tela acesa e o vídeo em repetição. É como se
   * vê um holograma (o aparelho deitado, a pirâmide em cima), e serve para qualquer foto ou vídeo da conversa.
   * Tocar (ou Esc, ou o gesto de voltar) fecha. @returns {{ fechar: () => void }}
   */
  function telaCheia(midia, url, nome, { doc = document, nav = (typeof navigator !== 'undefined' ? navigator : {}) } = {}) {
    const fundo = doc.createElement('div');
    fundo.className = 'cheia';
    fundo.setAttribute('role', 'dialog');
    fundo.setAttribute('aria-label', 'Tela cheia: toque para sair');
    fundo.tabIndex = -1;
    let el;
    if (midia === 'video') { el = doc.createElement('video'); el.loop = true; el.autoplay = true; el.playsInline = true; el.controls = false; }
    else { el = doc.createElement('img'); el.alt = nome; }
    el.className = 'cheia-conteudo';
    el.src = url;
    const dica = doc.createElement('p');
    dica.className = 'cheia-dica';
    dica.textContent = 'Toque para sair';
    fundo.append(el, dica);
    let trava = null;
    let aberto = true;
    let entrou = false;
    let pedido = null;
    const sumirDica = setTimeout(() => { dica.hidden = true; }, 3000); // texto aceso na tela vira reflexo na pirâmide
    function fechar() {
      if (!aberto) return;
      aberto = false;
      clearTimeout(sumirDica);
      doc.removeEventListener('keydown', aoTeclar, true);
      doc.removeEventListener('fullscreenchange', aoMudar);
      if (midia === 'video') { try { el.pause(); } catch { /* já parou */ } }
      // sai ANTES de tirar o fundo da página, para a saída ter uma promessa que a próxima abertura espera; ainda
      // entrando, quem sai é o próprio pedido quando terminar, e é ele que fica guardado
      if (entrou) sairDaTelaCheia(doc, fundo); else if (pedido) guardarSaida(pedido);
      fundo.remove();
      if (trava) { const t = trava; trava = null; Promise.resolve(t.release()).catch(() => {}); }
    }
    function aoTeclar(ev) { if (ev.key === 'Escape') { ev.stopPropagation(); fechar(); } }
    function aoMudar() { if (entrou && !doc.fullscreenElement) fechar(); }
    fundo.addEventListener('click', fechar);
    doc.addEventListener('keydown', aoTeclar, true);
    doc.addEventListener('fullscreenchange', aoMudar);
    doc.body.append(fundo);
    try { fundo.focus(); } catch { /* sem foco: o toque fecha do mesmo jeito */ }
    if (fundo.requestFullscreen) {
      pedido = pedirTelaCheia(fundo, () => aberto)
        .then(() => { entrou = true; return aberto ? undefined : sairDaTelaCheia(doc, fundo); })
        .catch(() => { /* sem tela cheia (ou fechou antes): o fundo preto já cobre a página */ });
    }
    if (nav.wakeLock && nav.wakeLock.request) {
      Promise.resolve(nav.wakeLock.request('screen')).then((t) => { if (aberto) trava = t; else Promise.resolve(t.release()).catch(() => {}); }).catch(() => { /* sem a trava: a tela apaga no tempo normal */ });
    }
    if (midia === 'video') Promise.resolve(el.play && el.play()).catch(() => { /* o navegador não deixou tocar sozinho: sem controles, toque fecha */ });
    return { fechar };
  }

  // v0.115.0: os desenhos dos botões do cartão (e o de compartilhar uma resposta, no chat)
  const TRACOS_DA_MIDIA = Object.freeze({
    ampliar: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5', baixar: 'M12 4v10.5M7.8 10.6l4.2 4.2 4.2-4.2M5 19.5h14',
    compartilhar: 'M15 5.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M15 18.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8.6 10.6l6.8-3.7M8.6 13.4l6.8 3.7',
    documento: 'M6 3.5h7.5L19 9v10a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1-1.5zM13.2 3.7V9H19M8.5 13h7M8.5 16.5h5',
  });
  /**
   * v0.115.0: a pergunta do agente como a página a mostra, e o que ela aceita. O "(s/n)" do fim é do terminal (aqui são
   * botões), e a marca do programa no começo não diz nada a quem lê. `sempre`: a pergunta aceita "sempre" (vira um botão).
   * `campo`: só a que pede outra coisa (o número de um contato da lista) tem onde escrever.
   */
  function lerPergunta(texto) {
    const t = (typeof texto === 'string' ? texto : '').trim();
    const fim = ['(s/n/sempre)', '(s/n)'].find((f) => t.endsWith(f)) || '';
    return { texto: (fim ? t.slice(0, -fim.length).trimEnd() : t).replace(/^\[gemini-code(?:\/[a-z-]{1,30})?\] ?/, ''), sempre: fim === '(s/n/sempre)', campo: !fim };
  }

  /**
   * Um cartão de mídia na conversa: a prévia e, para o que veio do servidor, o botão de baixar.
   * `item`: { id, nome, midia, tamanho } (do servidor) ou { arquivo: File, nome, midia, tamanho, url } (escolhido aqui).
   * `urls` (Set) guarda os blob: criados, para a página liberar a memória depois.
   */
  function cartaoMidia(api, item, { doc = document, urls } = {}) {
    const fig = doc.createElement('figure');
    fig.className = `midia midia-${item.midia}`;
    const area = doc.createElement('div');
    area.className = 'midia-area';
    const legenda = doc.createElement('figcaption');
    legenda.className = 'midia-legenda';
    const nome = doc.createElement('span');
    nome.className = 'midia-nome';
    nome.textContent = item.nome;
    nome.title = item.nome;
    const info = doc.createElement('span');
    info.className = 'midia-info';
    info.textContent = tamanhoLegivel(item.tamanho);
    legenda.append(nome, info);
    fig.append(area, legenda);
    const estado = (t) => { const p = doc.createElement('p'); p.className = 'midia-estado'; p.textContent = t; area.replaceChildren(p); };
    // `blob`: o que veio do servidor (dá para baixar e compartilhar); o arquivo que a pessoa escolheu aqui já é dela
    const mostrar = (url, blob = null) => {
      const previa = elementoMidia(item.midia, url, item.nome, doc);
      area.replaceChildren(previa);
      const acoes = doc.createElement('div');
      acoes.className = 'midia-acoes';
      /** Um botão do cartão: o desenho e o nome (que `rotular` troca sem apagar o desenho). */
      const acao = (tag, qual, texto) => {
        const b = doc.createElement(tag);
        if (tag === 'button') b.type = 'button';
        const t = doc.createElement('span');
        t.className = 'rotulo';
        t.textContent = texto;
        b.append(icone(TRACOS_DA_MIDIA[qual], doc), t);
        acoes.append(b);
        return b;
      };
      if (item.midia === 'imagem' || item.midia === 'video') {
        // v0.57.1: ver na tela inteira (é assim que se vê o holograma, e serve para qualquer foto ou vídeo)
        const cheia = acao('button', 'ampliar', 'Tela cheia');
        cheia.className = 'midia-cheia';
        cheia.title = 'Ver na tela inteira, em fundo preto (para o holograma: deite o aparelho e ponha a pirâmide no centro)';
        const abrir = () => telaCheia(item.midia, url, item.nome, { doc });
        cheia.addEventListener('click', abrir);
        // v0.115.0: tocar na própria foto também abre (o botão continua, para o teclado e para quem ouve a tela)
        if (item.midia === 'imagem') { previa.classList.add('midia-amplia'); previa.addEventListener('click', abrir); }
      }
      if (acoes.children.length || blob) legenda.append(acoes);
      if (!blob) return;
      const arquivo = arquivoDe(blob, item.nome);
      if (podeCompartilhar(arquivo)) {
        const mandar = acao('button', 'compartilhar', 'Compartilhar');
        mandar.className = 'midia-compartilhar';
        mandar.title = 'Mandar para outro app (WhatsApp, e-mail...): quem escolhe é você';
        mandar.addEventListener('click', async () => {
          try { await compartilhar({ arquivo }); } catch (e) { mandar.disabled = true; mandar.title = e.message; rotular(mandar, 'Não deu: baixe'); }
        });
      }
      const baixar = acao('a', 'baixar', 'Baixar');
      baixar.className = 'midia-baixar';
      baixar.href = url;
      baixar.download = item.nome;
    };
    /** Baixar um arquivo guardado, a partir de um botão do cartão (o erro aparece no lugar de `onde`). */
    const aoBaixar = (b, a, onde = b) => async () => {
      b.disabled = true;
      try {
        const r = await api('/api/midia', { id: a.id });
        if (!r.ok) { const e = await r.json().catch(() => ({})); onde.textContent = e.erro || 'Não consegui baixar.'; return; }
        baixarArquivo(await r.blob(), a.nome);
      } catch { onde.textContent = 'Sem conexão: tente de novo.'; } finally { b.disabled = false; }
    };
    // v0.116.0: um documento não tem prévia: o desenho, o nome e o que ele é ("PDF, 12 páginas")
    if (item.midia === 'documento') {
      const d = doc.createElement('span');
      d.className = 'ladrilho';
      d.append(icone(TRACOS_DA_MIDIA.documento, doc));
      area.append(d);
      info.textContent = [item.sobre, tamanhoLegivel(item.tamanho).replace(' ', '\u00a0')].filter(Boolean).join(' · '); // ("2,1" e "KB" na mesma linha)
      if (item.id) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'documento-baixar';
        b.title = 'Baixar';
        b.setAttribute('aria-label', `Baixar ${item.nome}`);
        b.append(icone(TRACOS_DA_MIDIA.baixar, doc));
        b.addEventListener('click', aoBaixar(b, item, info));
        fig.append(b);
      }
      return fig;
    }
    // v0.106.0: os arquivos que vão junto da imagem (o GLB, o OBJ+MTL ou o STL de um modelo 3D, ao lado da prévia dele)
    const extras = Array.isArray(item.arquivos) ? item.arquivos.filter((a) => a && typeof a.id === 'string' && typeof a.nome === 'string').slice(0, 3) : [];
    if (extras.length) {
      const caixa = doc.createElement('div');
      caixa.className = 'midia-arquivos';
      for (const a of extras) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'botao midia-baixar-arquivo';
        b.textContent = `Baixar ${a.nome}${a.tamanho ? ` (${tamanhoLegivel(a.tamanho)})` : ''}`;
        b.addEventListener('click', aoBaixar(b, a));
        caixa.append(b);
      }
      fig.append(caixa);
    }
    if (item.url) { mostrar(item.url); return fig; }
    async function carregar() {
      estado('Carregando a prévia…');
      try {
        const r = await api('/api/midia', { id: item.id });
        if (!r.ok) { const e = await r.json().catch(() => ({})); estado(e.erro || 'Não consegui carregar.'); return; }
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        if (urls) urls.add(url);
        mostrar(url, blob);
      } catch { estado('Sem conexão com o agente.'); }
    }
    if (item.tamanho > MAX_PREVIA_AUTO) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'botao midia-mostrar';
      b.textContent = `Mostrar (${tamanhoLegivel(item.tamanho)})`;
      b.addEventListener('click', carregar);
      area.replaceChildren(b);
    } else carregar();
    return fig;
  }

  // ---------------------------------------------------------------------------
  // v0.52.0: o pedido da chave da API do Gemini (quando falta, ou o Gemini recusou). A chave vai só para o servidor
  // deste aparelho (com a chave da página) e nunca volta; o campo é de senha e se esvazia depois de salvar.
  // ---------------------------------------------------------------------------
  function cartaoChave(api, { doc = document, motivo = '', aoSalvar } = {}) {
    const el = (tag, classe, texto) => { const e = doc.createElement(tag); if (classe) e.className = classe; if (texto) e.textContent = texto; return e; };
    const caixa = el('form', 'chave');
    caixa.autocomplete = 'off';
    caixa.setAttribute('aria-label', 'Chave da API do Gemini');
    const link = el('a', 'chave-link', 'Pegar a minha chave grátis (aistudio.google.com)');
    link.href = 'https://aistudio.google.com/apikey';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const campo = el('input', 'chave-campo');
    campo.type = 'password';
    campo.autocomplete = 'off';
    campo.spellcheck = false;
    campo.placeholder = 'AQ… ou AIza…';
    campo.setAttribute('aria-label', 'Chave da API do Gemini');
    const botao = el('button', 'botao botao-primario', 'Salvar e começar');
    botao.type = 'submit';
    const estado = el('p', 'chave-estado');
    estado.setAttribute('role', 'status');
    // v0.112.0: colar com um toque (num campo de senha do celular, segurar para colar é difícil de acertar)
    const linha = el('div', 'chave-linha');
    linha.append(campo);
    const area = typeof navigator === 'undefined' ? null : navigator.clipboard;
    if (area && typeof area.readText === 'function') {
      const colar = el('button', 'botao chave-colar', 'Colar');
      colar.type = 'button';
      colar.addEventListener('click', async () => {
        const t = await area.readText().catch(() => '');
        campo.value = String(t).trim().slice(0, 300);
        estado.textContent = campo.value ? 'Colada. Agora toque em "Salvar e começar".' : 'Não veio nada: toque no campo, segure e escolha "Colar".';
        campo.focus();
      });
      linha.append(colar);
    }
    caixa.append(
      el('p', 'chave-titulo', motivo || 'Falta só a chave da API do Gemini'),
      el('p', 'chave-texto', `É grátis: toque no link, crie a chave no site do Google, copie e cole aqui. Ela fica ${WEB
        ? 'cifrada neste navegador, só vai para o Google e não aparece mais, nem para você.'
        : 'guardada neste aparelho (no config do gemini-code) e nunca volta para a página.'}`),
      link, linha, botao, estado,
    );
    caixa.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const chave = campo.value.trim();
      if (!chave) { campo.focus(); return; }
      // v0.88.0: na web, a chave sai da página na hora (vai para o cofre cifrado e não volta); recusada, cola de novo
      if (WEB) campo.value = '';
      botao.disabled = true;
      estado.textContent = 'Conferindo com o Gemini…';
      try {
        const r = await api('/api/chave', { chave });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { estado.textContent = d.erro || 'Não deu certo.'; botao.disabled = false; return; }
        campo.value = '';
        estado.textContent = d.conferida ? 'Pronto! Chave conferida e salva.' : 'Chave salva (não deu para conferir agora; a primeira conversa confere).';
        caixa.dataset.salva = 'true';
        if (aoSalvar) aoSalvar(d);
      } catch { estado.textContent = WEB ? 'Não deu para guardar a chave neste navegador.' : 'Sem conexão com o agente.'; botao.disabled = false; }
    });
    return caixa;
  }

  /** v0.52.0: o selo do fim de uma resposta no modo até terminar. '' quando não há. */
  const SELOS = Object.freeze({
    concluida: '✓ Tarefa concluída', precisa: '⚑ Precisa de você', teto: 'Parou no limite do modo até terminar',
    repetiu: 'Parou: o agente repetiu a resposta', passos: 'Parou no limite de passos',
  });
  const seloDoFim = (fim) => SELOS[fim] || '';

  const [MAX_FONTES, FONTES_A_VISTA] = [20, 4];
  // v0.105.0: sem controles nem caracteres invisíveis (os títulos e as pesquisas vêm do Google)
  // eslint-disable-next-line no-control-regex
  const INVISIVEIS_FONTE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\u2066-\u2069\ufeff]/g;
  const semControlesInvisiveis = (t) => String(t).replace(INVISIVEIS_FONTE, '').trim();
  /** v0.105.0: as fontes da pesquisa (o evento "fontes"): os links, conferidos de novo, e o que foi pesquisado (cada pesquisa
   * abre no Google, como ele pede que apareça junto da resposta). null quando não há nada que preste. v0.112.0: ao reabrir a
   * conversa, uma fonte do Google vem só com o nome (o endereço não fica guardado), e uma lista comprida abre num toque. */
  function caixaDeFontes(ev, doc = typeof document === 'undefined' ? null : document) {
    if (!doc || !ev || typeof ev !== 'object') return null;
    const fontes = (Array.isArray(ev.fontes) ? ev.fontes : []).slice(0, MAX_FONTES)
      .map((f) => (f && typeof f === 'object' ? { href: linkSeguro(typeof f.uri === 'string' ? f.uri : ''), titulo: semControlesInvisiveis(typeof f.titulo === 'string' ? f.titulo : '').slice(0, 200), semLink: f.uri === undefined } : null))
      .filter((f) => f && (f.href.startsWith('https://') || (f.semLink && f.titulo)));
    const consultas = (Array.isArray(ev.consultas) ? ev.consultas : []).filter((q) => typeof q === 'string' && q.trim()).slice(0, 6);
    if (!fontes.length && !consultas.length) return null;
    const caixa = doc.createElement('div');
    caixa.className = 'fontes';
    if (fontes.length) {
      const t = doc.createElement('p');
      t.className = 'fontes-titulo';
      t.textContent = 'Fontes';
      const listaDe = (algumas, comeco) => {
        const ol = doc.createElement('ol');
        if (comeco > 1) ol.start = comeco;
        algumas.forEach((f, k) => {
          const li = doc.createElement('li');
          const e = doc.createElement(f.semLink ? 'span' : 'a');
          if (!f.semLink) { e.href = f.href; e.rel = 'noopener noreferrer'; e.target = '_blank'; }
          e.textContent = f.titulo || hostDe(f.href);
          e.dataset.numero = String(comeco + k); // v0.115.0: cada fonte numa etiqueta com o número (sistema.css)
          li.append(e);
          ol.append(li);
        });
        return ol;
      };
      const aVista = fontes.length > FONTES_A_VISTA + 1 ? FONTES_A_VISTA : fontes.length;
      caixa.append(t, listaDe(fontes.slice(0, aVista), 1));
      if (aVista < fontes.length) {
        const mais = doc.createElement('details');
        mais.className = 'mais-sobre';
        const s = doc.createElement('summary');
        s.textContent = `Mais ${fontes.length - aVista} fontes`;
        mais.append(s, listaDe(fontes.slice(aVista), aVista + 1));
        caixa.append(mais);
      }
    }
    if (consultas.length) {
      const p = doc.createElement('p');
      p.className = 'fontes-pesquisas';
      p.append(doc.createTextNode('Pesquisado no Google: '));
      consultas.forEach((q, i) => {
        if (i) p.append(doc.createTextNode(' '));
        const a = doc.createElement('a');
        a.href = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        a.textContent = semControlesInvisiveis(q).slice(0, 200);
        p.append(a);
      });
      caixa.append(p);
    }
    return caixa;
  }

  // ---------------------------------------------------------------------------
  // v0.53.0: falar em voz alta (a síntese do próprio navegador), para o chat e para a página de voz
  // ---------------------------------------------------------------------------
  /** Texto para ler em voz alta: sem blocos de código, sem marcações, as contas em português (v0.107.0), links viram "(link
   * na tela)" e cada figurinha vira o nome dela ("Oi!"), para a voz não soletrar a marca. */
  function paraFala(texto) {
    const B = bicho();
    return MD().paraFala(B ? B.figurinhasComoNome(texto) : texto);
  }
  /** Em pedaços de até `max` letras, cortando nas frases (frase longa demais trava a síntese de alguns aparelhos). */
  function frases(texto, max = 200) {
    const out = [];
    let atual = '';
    // corta nos espaços depois de . ! ? ; ou : (o sinal fica no pedaço de antes), sem lookbehind: o Safari antigo não lê o
    // arquivo inteiro com ele (o mesmo corte de antes, conferido em teste)
    const pedacos = texto.split(/([.!?;:])\s+/);
    const juntos = [];
    for (let i = 0; i < pedacos.length; i += 2) juntos.push(pedacos[i] + (pedacos[i + 1] || ''));
    for (const f of juntos) {
      if ((atual + ' ' + f).length > max && atual) { out.push(atual); atual = f; } else atual = atual ? `${atual} ${f}` : f;
      while (atual.length > max) { out.push(atual.slice(0, max)); atual = atual.slice(max); }
    }
    if (atual) out.push(atual);
    return out;
  }
  const podeFalar = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  function escolherVoz() {
    if (!podeFalar()) return null;
    const vozes = window.speechSynthesis.getVoices();
    return vozes.find((v) => /pt[-_]BR/i.test(v.lang) && /Google/i.test(v.name))
      || vozes.find((v) => /pt[-_]BR/i.test(v.lang)) || vozes.find((v) => /^pt/i.test(v.lang)) || null;
  }
  let vozEscolhida = null;
  if (podeFalar()) {
    vozEscolhida = escolherVoz();
    window.speechSynthesis.addEventListener('voiceschanged', () => { vozEscolhida = escolherVoz(); });
  }
  /**
   * Lê o texto em voz alta (português do Brasil, a melhor voz que o aparelho tiver). Devolve false se não deu.
   * @param {{ aoTerminar?: () => void, aoPedaco?: (u) => void }} [o] aoPedaco recebe cada SpeechSynthesisUtterance
   */
  function falar(texto, { aoTerminar, aoPedaco } = {}) {
    const limpo = paraFala(texto);
    if (!limpo || !podeFalar()) { if (aoTerminar) aoTerminar(); return false; }
    window.speechSynthesis.cancel();
    const partes = frases(limpo);
    partes.forEach((p, i) => {
      const u = new window.SpeechSynthesisUtterance(p);
      u.lang = 'pt-BR';
      if (vozEscolhida) u.voice = vozEscolhida;
      u.rate = 1.04;
      if (aoPedaco) aoPedaco(u);
      if (i === partes.length - 1 && aoTerminar) { u.addEventListener('end', aoTerminar); u.addEventListener('error', aoTerminar); }
      window.speechSynthesis.speak(u);
    });
    return true;
  }
  function pararFala() { if (podeFalar()) window.speechSynthesis.cancel(); }

  /**
   * v0.107.0: fala a resposta enquanto ela chega: cada frase que termina já é lida, e a voz começa na primeira, sem
   * esperar a resposta inteira. Devolve null sem a voz no navegador; senão:
   *  - empurrar(pedaco): o texto que acabou de chegar; soltar(): o que chegou é dito agora (uma ferramenta vai rodar);
   *  - fim(texto): acabou (o `texto` inteiro só é lido se nada chegou aos pedaços); dizer(texto): uma frase à parte;
   *  - calar(): esquece o que falta dizer do que já chegou (uma pergunta apareceu); parar(): não fala mais nada.
   * `aoComecar`: a voz começou (ou voltou, depois de esperar mais texto); `aoEsperar`: disse tudo o que chegou até agora;
   * `aoTerminar`: disse a resposta inteira; `aoPedaco` recebe cada SpeechSynthesisUtterance.
   */
  function falarAoVivo({ aoComecar, aoEsperar, aoTerminar, aoPedaco } = {}) {
    const R = window.GeminiResposta;
    if (!podeFalar() || !R) return null;
    window.speechSynthesis.cancel();
    const cortador = R.criarFrases();
    let naFila = 0;
    let vez = 0; // o "calar" esquece as frases de antes: o fim delas não conta mais
    let chegou = false;
    let acabou = false;
    let parou = false;
    const conferir = () => {
      if (parou || naFila) return;
      if (acabou) { parou = true; if (aoTerminar) aoTerminar(); } else if (aoEsperar) aoEsperar();
    };
    function dizer(trecho) {
      if (parou) return;
      // uma marca de negrito que abre numa frase e fecha em outra sobra: a voz não a lê
      const limpo = paraFala(trecho).replace(/\*\*|__|~~|`/g, '').replace(/(^|\s)[*_](?=\S)/g, '$1').replace(/(\S)[*_](?=\s|$)/g, '$1').trim();
      if (!/[\p{L}\p{N}]/u.test(limpo)) return;
      for (const p of frases(limpo)) {
        const u = new window.SpeechSynthesisUtterance(p);
        u.lang = 'pt-BR';
        if (vozEscolhida) u.voice = vozEscolhida;
        u.rate = 1.04;
        if (aoPedaco) aoPedaco(u);
        const minha = vez;
        let saiu = false;
        const sair = () => { if (saiu || minha !== vez) return; saiu = true; naFila--; conferir(); };
        u.addEventListener('end', sair);
        u.addEventListener('error', sair);
        naFila++;
        if (naFila === 1 && aoComecar) aoComecar();
        window.speechSynthesis.speak(u);
      }
    }
    return {
      empurrar(pedaco) { if (parou || acabou || !pedaco) return; chegou = true; cortador.empurrar(pedaco, !naFila).forEach(dizer); },
      soltar() { if (!parou && !acabou) cortador.fim().forEach(dizer); },
      dizer,
      calar() { if (parou) return; cortador.fim(); vez++; naFila = 0; window.speechSynthesis.cancel(); },
      fim(texto = '') {
        if (parou || acabou) return;
        cortador.fim().forEach(dizer);
        if (!chegou && texto) dizer(texto);
        acabou = true;
        conferir();
      },
      parar() { parou = true; vez++; window.speechSynthesis.cancel(); },
    };
  }

  /**
   * v0.107.0: a caixa de pergunta do painel da IA (as páginas de estudo, xadrez, música...): Enter manda e Shift+Enter
   * pula a linha (um Enter que só confirma a palavra que o teclado está montando não manda nada), e o campo cresce com o
   * texto. `devolver(texto)`: a pergunta que não chegou (sem internet, recusada) volta para a caixa, se ela estiver vazia.
   */
  function caixaDaIA(campo, form) {
    const ajustar = () => {
      campo.style.height = 'auto';
      const teto = Math.max(140, Math.round(window.innerHeight * 0.4));
      campo.style.maxHeight = `${teto}px`;
      if (campo.scrollHeight > campo.clientHeight) campo.style.height = `${Math.min(campo.scrollHeight + 2, teto)}px`;
    };
    campo.addEventListener('input', () => { ajustar(); esquentar(); });
    campo.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      form.requestSubmit();
    });
    form.addEventListener('submit', () => { requestAnimationFrame(ajustar); }); // mandou: a caixa vazia volta ao tamanho dela
    return Object.freeze({
      ajustar,
      devolver(texto) { if (campo.value.trim()) return; campo.value = texto; ajustar(); },
    });
  }

  /**
   * v0.53.1: o que dizer quando o reconhecimento de voz falha, pelo código do navegador. "not-allowed" é o microfone
   * bloqueado; "service-not-allowed" NÃO é o microfone (o navegador não deixa usar o reconhecimento) — antes os dois
   * diziam "permita o microfone", e permitir não resolvia. @returns {{titulo, texto, grave}|null} (null = ignorar)
   */
  function mensagemDeErroDeVoz(codigo, { site } = {}) {
    // v0.107.0: no app do Android não há Chrome no meio: a permissão é a do próprio app
    const NO_ANDROID = 'Configurações do Android › Apps › Gemini Code › Permissões › Microfone';
    const DO_APP = {
      'app-sem-microfone': ['O microfone não foi liberado', `Toque no microfone de novo e escolha "Durante o uso do app". Se o pedido não aparecer mais, libere em ${NO_ANDROID}.`],
      'reconhecedor-recusou': ['O reconhecimento de voz recusou', 'Quem entende a fala é o app Google. Libere o microfone para ele (Configurações do Android › Apps › Google › Permissões › Microfone) e confira se nenhum outro app está ouvindo agora.'],
      'service-not-allowed': ['Sem reconhecimento de voz neste aparelho', 'O app usa o reconhecimento de voz do Android, que quase sempre é o do app Google. Instale ou ative o app Google, ou digite.'],
      'audio-capture': ['Sem acesso ao microfone', `O microfone não respondeu: outro app pode estar usando (gravador, ligação, assistente). Se continuar, confira ${NO_ANDROID}.`],
      network: ['Sem conexão para entender a voz', 'O reconhecimento de voz do Android precisa de internet (ou do português baixado para usar sem internet). Confira a conexão ou digite.'],
    };
    if (APP && Object.prototype.hasOwnProperty.call(DO_APP, codigo)) return { titulo: DO_APP[codigo][0], texto: DO_APP[codigo][1], grave: true };
    let s = site;
    if (s === undefined) { try { s = location.host; } catch { s = ''; } }
    s = String(s || 'este site').slice(0, 60);
    const NO_SISTEMA = /Windows/.test(NAVEGADOR) ? 'em Configurações do Windows › Privacidade e segurança › Microfone' : /Macintosh/.test(NAVEGADOR) ? 'em Ajustes do Sistema › Privacidade e Segurança › Microfone' : 'nas configurações de som do sistema';
    const DO_PC = {
      'not-allowed': ['Microfone bloqueado', `O navegador bloqueou o microfone para ${s}. Clique no ícone à esquerda do endereço › Microfone › Permitir e recarregue a página. Se lá não tiver o microfone, o bloqueio vale para todos os sites: nas configurações do navegador, em Privacidade e segurança › Configurações do site › Microfone, tire ${s} dos bloqueados. Confira também ${NO_SISTEMA}.`],
      'mic-sistema': ['O sistema não deu o microfone ao navegador', `Libere o microfone para o navegador ${NO_SISTEMA} e recarregue a página.`],
      'mic-fechado': ['O pedido do microfone fechou', 'O pedido sumiu sem resposta: clique no microfone de novo e escolha "Permitir".'],
      'mic-ausente': ['Sem microfone', 'O navegador não achou nenhum microfone neste computador. Ligue um ou digite.'],
      'reconhecedor-recusou': ['O reconhecimento de voz recusou', 'O site já tem o microfone, mas o reconhecimento de voz deste navegador não deixou ouvir. Abra o link no Google Chrome ou no Edge, ou digite.'],
      'service-not-allowed': ['Este navegador não entende a fala', 'Não é o microfone: este navegador não tem reconhecimento de voz (o Firefox, por exemplo). Abra o link no Google Chrome ou no Edge, ou digite.'],
      'audio-capture': ['Sem acesso ao microfone', `O microfone não respondeu: outro programa pode estar usando. Se continuar, confira ${NO_SISTEMA}.`],
      'language-not-supported': ['Sem português no reconhecimento de voz', 'O reconhecimento de voz deste navegador não tem português do Brasil. Abra o link no Google Chrome, ou digite.'],
    };
    if (NO_COMPUTADOR && Object.prototype.hasOwnProperty.call(DO_PC, codigo)) return { titulo: DO_PC[codigo][0], texto: DO_PC[codigo][1], grave: true };
    const M = {
      // v0.53.2: o caminho do Chrome inteiro (quando o ícone do endereço diz que o site "não tem permissões") e o motivo
      // exato que o pedido do microfone dá: o site, o Android, o pedido fechado, o reconhecedor do Android
      'not-allowed': ['Microfone bloqueado', `O Chrome bloqueou o microfone para ${s}. Libere assim: toque no ícone à esquerda do endereço › Permissões › Microfone › Permitir. Se lá disser que o site não tem permissões, o bloqueio é do Chrome inteiro: Chrome › ⋮ › Configurações › Configurações do site › Microfone › escolha "Os sites podem pedir para usar o microfone" (ou ligue "Perguntar primeiro") e tire ${s} dos bloqueados. Depois recarregue a página. Se nada disso aparecer, libere o microfone para o próprio Chrome: Configurações do Android › Apps › Chrome › Permissões › Microfone.`],
      'mic-sistema': ['O Android não deu o microfone ao Chrome', 'Libere em Configurações do Android › Apps › Chrome › Permissões › Microfone › "Permitir só durante o uso do app" e recarregue a página.'],
      'mic-fechado': ['O pedido do microfone fechou', 'O pedido sumiu sem resposta: toque no microfone de novo e escolha "Permitir".'],
      'mic-ausente': ['Sem microfone', 'O navegador não achou nenhum microfone neste aparelho. Você pode digitar.'],
      'reconhecedor-recusou': ['O reconhecimento de voz recusou', 'O site já tem o microfone, mas o reconhecimento de voz do Android não deixou ouvir. Confira o app Google com a permissão do microfone (Configurações do Android › Apps › Google › Permissões › Microfone), se nenhum outro app está ouvindo agora (Assistente, teclado por voz, o Termux) e se o link está aberto no Google Chrome, e não em outro navegador.'],
      'service-not-allowed': ['Reconhecimento de voz indisponível', 'Não é o microfone: este navegador não deixa usar o reconhecimento de voz. Abra o link no Chrome (e não dentro de outro app que abre links) e confira se o app Google está instalado e ativo, porque o Chrome do Android usa a voz do Google para entender o que você fala.'],
      'audio-capture': ['Sem acesso ao microfone', 'O microfone não respondeu: outro app pode estar usando (gravador, ligação, o Termux gravando) ou o Android não deu o microfone ao Chrome (Configurações do Android › Apps › Chrome › Permissões › Microfone).'],
      network: ['Sem conexão para entender a voz', 'O reconhecimento de voz do Chrome usa a internet. Confira a conexão ou digite.'],
      'language-not-supported': ['Sem português no reconhecimento de voz', 'O reconhecimento de voz deste aparelho não tem português do Brasil: instale o idioma da "Digitação por voz do Google" nas configurações do Android, ou digite.'],
      'no-speech': ['Não ouvi nada', 'Toque no microfone e fale perto dele.', false],
    };
    if (codigo === 'aborted') return null; // nós mesmos paramos
    const m = M[codigo] || ['O microfone falhou', `O reconhecimento de voz parou (${String(codigo || 'sem motivo').slice(0, 40)}). Tente de novo ou digite.`];
    return { titulo: m[0], texto: m[1], grave: m[2] !== false };
  }

  // ---------------------------------------------------------------------------
  // v0.53.2: pedir o microfone de verdade, e ouvir pelo Termux quando o navegador não deixa
  // ---------------------------------------------------------------------------
  const ESTADOS_DA_PERMISSAO = { granted: 'liberada', denied: 'bloqueada', prompt: 'perguntar' };

  /** O motivo que o getUserMedia deu, como um código de mensagemDeErroDeVoz. */
  function codigoDoErroDeMicrofone(e) {
    const nome = String((e && e.name) || '');
    const msg = String((e && e.message) || '');
    if (/NotAllowed|Security|PermissionDenied/i.test(nome)) return /system/i.test(msg) ? 'mic-sistema' : /dismiss/i.test(msg) ? 'mic-fechado' : 'not-allowed';
    if (/NotFound|DevicesNotFound|Overconstrained/i.test(nome)) return 'mic-ausente';
    if (/NotReadable|TrackStart|Abort/i.test(nome)) return 'audio-capture';
    return 'not-allowed';
  }

  /**
   * Pede o microfone pelo pedido padrão do navegador (getUserMedia) antes do reconhecimento de voz: no Chrome do
   * Android é ele que mostra "Permitir que o site use o microfone?" e que diz POR QUE recusou (o site, o Chrome inteiro
   * ou o Android). O microfone é solto na hora, porque o reconhecimento precisa dele livre. Já liberado, nem pede.
   * Devolve { ok, conferido } ou { ok: false, codigo, detalhe }.
   */
  async function pedirMicrofone() {
    if (APP) return APP.pedirMicrofone(); // v0.107.0: a permissão do app do Android, sem abrir e soltar o microfone
    let estado = '';
    try {
      const st = navigator.permissions && navigator.permissions.query ? await navigator.permissions.query({ name: 'microphone' }) : null;
      estado = st && typeof st.state === 'string' ? st.state : '';
    } catch { /* navegador sem essa consulta */ }
    if (estado === 'granted') return { ok: true, conferido: true };
    const md = navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== 'function') return { ok: true, conferido: false }; // o reconhecimento pede
    try {
      const fluxo = await md.getUserMedia({ audio: true });
      for (const faixa of fluxo.getTracks()) faixa.stop();
      await new Promise((r) => setTimeout(r, 300)); // o Android solta o microfone para o reconhecimento
      return { ok: true, conferido: true };
    } catch (e) {
      const nome = String((e && e.name) || 'erro').slice(0, 40);
      const msg = String((e && e.message) || '').slice(0, 80);
      const permissao = ESTADOS_DA_PERMISSAO[estado];
      return { ok: false, codigo: codigoDoErroDeMicrofone(e), detalhe: `${nome}${msg ? `: ${msg}` : ''}${permissao ? `; permissão do site: ${permissao}` : ''}` };
    }
  }

  /** Recusas do navegador em que ouvir pelo aparelho (o Termux:API, ou o gemini-code no computador) pode resolver. */
  const RECUSAS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'mic-sistema', 'mic-ausente', 'reconhecedor-recusou', 'language-not-supported']);
  const navegadorRecusou = (codigo) => RECUSAS.has(codigo);

  /** Lembra (nesta aba, para o chat e a esfera) que o microfone é o do aparelho, não o do navegador. Sem valor: só lê. */
  function micPeloAparelho(valor) {
    try {
      if (valor === undefined) return sessionStorage.getItem('gc-mic-aparelho') === '1';
      if (valor) sessionStorage.setItem('gc-mic-aparelho', '1'); else sessionStorage.removeItem('gc-mic-aparelho');
    } catch { /* sem armazenamento */ }
    return Boolean(valor);
  }

  // o que a página diz enquanto quem ouve é o aparelho: o Termux:API no celular; v0.107.0: o gemini-code no computador
  const QUEM_OUVE = Object.freeze({
    celular: { por: 'pelo Termux:API', abrindo: '', ouvindo: 'Ouvindo pelo Termux…', cancelar: 'toque no microfone para cancelar', falhou: 'O Termux não ouviu', nada: 'Não ouvi nada. Toque no microfone e fale perto do celular.' },
    computador: { por: 'pelo microfone do computador', abrindo: 'Abrindo o microfone…', ouvindo: 'Ouvindo…', cancelar: 'clique no microfone para cancelar', falhou: 'Não deu para ouvir', nada: 'Não ouvi nada. Clique no microfone e fale perto dele.' },
  });
  const PARA_ONDE_VAI = Object.freeze({ gemini: 'O que você fala vai para o Gemini, do Google, para virar texto.', aqui: 'O que você fala vira texto neste computador: o som não sai dele.' });
  /**
   * Ouvir pelo microfone do aparelho: o servidor ouve e devolve só o texto. No celular, com o termux-speech-to-text (do
   * Termux:API); no computador (`doComputador`: 'gemini' ou 'aqui', quem transforma a fala em texto), com o microfone dele.
   * `aoAbrir`: já dá para falar; `aoEntender`: a pessoa parou de falar. Devolve { texto }, { cancelado: true } ou { erro, motivo }.
   */
  function ouvinteDoAparelho(api, doComputador = '') {
    let ctrl = null;
    const aviso = Object.prototype.hasOwnProperty.call(PARA_ONDE_VAI, doComputador) ? PARA_ONDE_VAI[doComputador] : '';
    return {
      textos: { ...QUEM_OUVE[doComputador ? 'computador' : 'celular'], aviso },
      get ouvindo() { return Boolean(ctrl); },
      async ouvir({ aoAbrir = () => {}, aoEntender = () => {} } = {}) {
        if (ctrl) return { cancelado: true };
        const meu = new AbortController();
        ctrl = meu;
        try {
          const r = await api('/api/ouvir', { avisar: true }, { signal: meu.signal });
          let d = {};
          for await (const ev of eventos(r)) { if (ev.aberto) aoAbrir(); else if (ev.entendendo) aoEntender(); else d = ev; }
          if (meu.signal.aborted || d.cancelado) return { cancelado: true };
          if (!r.ok || d.erro) return { erro: String(d.erro || `o servidor respondeu ${r.status}`).slice(0, 500), motivo: String(d.motivo || '') };
          return { texto: String(d.texto || '').trim() };
        } catch {
          return meu.signal.aborted ? { cancelado: true } : { erro: 'Sem conexão com o Gemini Code: o terminal com o site ainda está aberto?', motivo: 'conexao' };
        } finally { if (ctrl === meu) ctrl = null; }
      },
      cancelar() { if (ctrl) ctrl.abort(); },
    };
  }

  // ---------------------------------------------------------------------------
  // v0.55.0: o botão para a pessoa abrir um app (a conversa do WhatsApp, o discador, o SMS, o e-mail). No Android, o
  // Termux em segundo plano não pode abrir outro app: quem abre é o toque dela aqui. O endereço vem do servidor (as
  // ferramentas o montam, nunca o texto do modelo) e é conferido de novo: só https, tel:, sms: e mailto:.
  // ---------------------------------------------------------------------------
  function enderecoDeAbrir(url) {
    const u = String(url || '');
    if (!u || u.length > 4000 || /[\s<>"`]/.test(u)) return '';
    if (/^(tel|sms|mailto):/.test(u)) return u;
    if (!u.startsWith('https://')) return '';
    try { return new URL(u).protocol === 'https:' ? u : ''; } catch { return ''; }
  }
  /** @returns {HTMLElement|null} null quando o endereço não é dos aceitos */
  function cartaoAbrir(ev, { doc = document } = {}) {
    const url = enderecoDeAbrir(ev && ev.url);
    if (!url) return null;
    const caixa = doc.createElement('div');
    caixa.className = 'cartao cartao-abrir';
    const botao = doc.createElement('a');
    botao.className = 'botao botao-abrir';
    botao.href = url;
    botao.rel = 'noopener noreferrer';
    if (url.startsWith('https://')) botao.target = '_blank'; // o site continua aberto nesta aba
    botao.textContent = String((ev && ev.rotulo) || 'Abrir').slice(0, 60);
    caixa.append(botao);
    if (url.startsWith('https://')) {
      const dominio = doc.createElement('span');
      dominio.className = 'abrir-dominio';
      dominio.textContent = hostDe(url);
      caixa.append(dominio);
    }
    if (ev && ev.detalhe) {
      const detalhe = doc.createElement('p');
      detalhe.className = 'abrir-detalhe';
      detalhe.textContent = String(ev.detalhe).slice(0, 600);
      caixa.append(detalhe);
    }
    return caixa;
  }


  // ---------------------------------------------------------------------------
  // v0.56.0: holograma de pirâmide — as quatro vistas em volta do centro da tela, na mesma conta de src/holograma.js
  // (um teste confere as duas juntas). O topo de cada vista aponta para fora e cada uma está espelhada, porque o lado
  // da pirâmide é um espelho. col/lin: a casa numa grade 3x3 (o centro fica vazio). m(t): a matriz do canvas
  // (a, b, c, d, e, f) que leva um desenho de lado t para a vista.
  // ---------------------------------------------------------------------------
  const VISTAS_HOLOGRAMA = Object.freeze([
    Object.freeze({ nome: 'norte', col: 1, lin: 0, m: (t) => [-1, 0, 0, 1, t, 0] }), // espelhada na horizontal
    Object.freeze({ nome: 'sul', col: 1, lin: 2, m: (t) => [1, 0, 0, -1, 0, t] }), // espelhada na vertical
    Object.freeze({ nome: 'oeste', col: 0, lin: 1, m: () => [0, 1, 1, 0, 0, 0] }), // transposta
    Object.freeze({ nome: 'leste', col: 2, lin: 1, m: (t) => [0, -1, -1, 0, t, t] }), // transposta pela outra diagonal
  ]);

  // ---------------------------------------------------------------------------
  // v0.65.0: abrir um <dialog> e saber o que a pessoa escolheu NESTA vez.
  // O Chrome dispara o "close" numa tarefa depois do clique. Se o diálogo abre de novo antes de ele chegar (um toque
  // rápido, um celular ocupado), o "close" atrasado respondia a pergunta nova (um "não", com ela ainda na tela, e o
  // "sim" da pessoa se perdia), e a pergunta antiga podia levar o valor da nova (um "Cancelar" virar "Ligar").
  // Aqui cada vez termina uma vez só, com o valor dela:
  //  - um "close" que chega com o diálogo aberto de novo é de uma vez anterior: não conta;
  //  - abrir de novo com uma vez ainda sem resposta termina essa antes, com o returnValue e os campos dela.
  // `antes()` arruma os campos desta vez (roda depois de a anterior terminar); `ler()` lê os campos no fim desta vez
  // (o nome digitado...). Devolve { valor, dados }: valor é o returnValue ('' no Esc, no voltar do celular ou num
  // botão sem valor) e dados é o que `ler()` devolveu.
  // ---------------------------------------------------------------------------
  const vezesDoDialogo = new WeakMap();
  function abrirDialogo(dlg, { antes, ler } = {}) {
    let vez = vezesDoDialogo.get(dlg);
    if (!vez) {
      vez = { terminar: null };
      vezesDoDialogo.set(dlg, vez);
      dlg.addEventListener('close', () => { if (!dlg.open && vez.terminar) vez.terminar(); });
    }
    if (dlg.open) return Promise.resolve({ valor: '', dados: undefined }); // uma pergunta de cada vez
    if (vez.terminar) vez.terminar(); // a anterior fechou, mas o "close" dela ainda não chegou
    if (antes) antes();
    return new Promise((resolve) => {
      dlg.returnValue = '';
      dlg.showModal();
      vez.terminar = () => {
        vez.terminar = null;
        let dados;
        try { dados = ler ? ler() : undefined; } catch { dados = undefined; }
        resolve({ valor: String(dlg.returnValue || ''), dados });
      };
    });
  }

  // ---------------------------------------------------------------------------
  // v0.114.0: a cidade da previsão do tempo (Meu dia e Automações): as capitais e qualquer outra, que a pessoa procura pelo
  // nome. As que ela escolheu ficam neste aparelho, para a lista mostrar o nome (e não a latitude e a longitude)
  // ---------------------------------------------------------------------------
  const CHAVE_LUGARES = 'gc-lugares';
  const MAX_LUGARES = 8;
  const lugarOk = (l) => Boolean(l) && typeof l === 'object' && typeof l.nome === 'string' && l.nome !== '' && Number.isFinite(l.lat) && Number.isFinite(l.lon);
  const mesmoLugar = (a, b) => a.lat === b.lat && a.lon === b.lon;
  function lugaresGuardados() {
    try { const l = JSON.parse(localStorage.getItem(CHAVE_LUGARES) || '[]'); return Array.isArray(l) ? l.filter(lugarOk).slice(0, MAX_LUGARES) : []; } catch { return []; }
  }
  function guardarLugar(l) {
    try { localStorage.setItem(CHAVE_LUGARES, JSON.stringify([l, ...lugaresGuardados().filter((x) => !mesmoLugar(x, l))].slice(0, MAX_LUGARES))); } catch { /* vale só agora */ }
  }
  const CHAVE_CIDADE = 'gc-dia-cidade';
  /** A cidade escolhida no "Meu dia": o lugar, ou só o nome de uma capital (como ficava guardado até a v0.113.0), ou null. */
  function cidadeDoDia() {
    let guardada = '';
    try { guardada = localStorage.getItem(CHAVE_CIDADE) || ''; } catch { /* sem armazenamento */ }
    try { const l = JSON.parse(guardada); return lugarOk(l) ? l : null; } catch { return guardada ? { nome: guardada } : null; }
  }
  function guardarCidadeDoDia(lugar) {
    try { if (lugar) localStorage.setItem(CHAVE_CIDADE, JSON.stringify(lugar)); else localStorage.removeItem(CHAVE_CIDADE); } catch { /* fica só nesta vez */ }
  }
  /** A cidade desse ponto: uma capital, ou uma que a pessoa já escolheu neste aparelho (undefined: não se sabe o nome). */
  const cidadeEm = (capitais, lat, lon) => [...capitais, ...lugaresGuardados()].find((l) => mesmoLugar(l, { lat, lon }));
  const nomeDoLugar = (l) => (typeof l.onde === 'string' && l.onde ? `${l.nome} (${l.onde})` : l.nome);

  /** A janela que procura uma cidade pelo nome. @returns {Promise<{ nome, onde, lat, lon } | null>} a que a pessoa tocou */
  let janelaDeCidade = null;
  function montarJanelaDeCidade() {
    const criar = (tag, classe, texto) => { const el = document.createElement(tag); if (classe) el.className = classe; if (texto) el.textContent = texto; return el; };
    const dlg = criar('dialog', 'dlg-cidade');
    dlg.id = 'dlg-cidade';
    dlg.setAttribute('aria-labelledby', 'dlg-cidade-titulo');
    const titulo = criar('h2', '', 'Que cidade?');
    titulo.id = 'dlg-cidade-titulo';
    const forma = criar('form');
    const rotulo = criar('label', 'campo');
    const campo = criar('input');
    Object.assign(campo, { type: 'text', name: 'cidade', maxLength: 60, required: true, placeholder: 'Campinas, ou Santa Cruz, RN', autocomplete: 'address-level2' });
    campo.setAttribute('enterkeyhint', 'search');
    rotulo.append(criar('span', '', 'O nome da cidade'), campo);
    forma.append(rotulo, criar('button', 'botao primario', 'Procurar'));
    const estado = criar('p', 'dlg-cidade-estado');
    estado.setAttribute('role', 'status');
    const achadas = criar('ul');
    const pe = criar('div', 'dlg-cidade-pe');
    const cancelar = criar('button', 'botao discreto', 'Cancelar');
    cancelar.type = 'button';
    cancelar.addEventListener('click', () => dlg.close(''));
    pe.append(criar('p', 'explica', 'Só o nome que você escrever vai para o serviço de cidades do Open-Meteo.'), cancelar);
    dlg.append(titulo, forma, estado, achadas, pe);
    document.body.append(dlg);

    const j = { dlg, chamar: null, escolhida: null, vez: 0 };
    j.limpar = () => { j.vez++; j.escolhida = null; campo.value = ''; estado.textContent = ''; achadas.replaceChildren(); };
    forma.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = campo.value.trim();
      if (nome.length < 2) return;
      const minha = ++j.vez; // a resposta de uma procura velha não entra
      achadas.replaceChildren();
      estado.textContent = 'Procurando…';
      let lugares;
      try { lugares = (await j.chamar('/api/tempo', { procurar: nome })).lugares; } catch (erro) {
        if (minha === j.vez) estado.textContent = `Não consegui procurar agora: ${erro.message}`;
        return;
      }
      if (minha !== j.vez) return;
      const boas = (Array.isArray(lugares) ? lugares : []).filter(lugarOk);
      estado.textContent = boas.length ? 'Toque na sua:' : 'Não achei. Confira o nome, ou escreva o estado junto: Santa Cruz, RN.';
      achadas.append(...boas.map((l) => {
        const b = criar('button', 'botao');
        b.type = 'button';
        b.append(criar('strong', '', l.nome), criar('span', '', typeof l.onde === 'string' ? l.onde : ''));
        b.addEventListener('click', () => { j.escolhida = l; dlg.close('ok'); });
        const item = criar('li');
        item.append(b);
        return item;
      }));
    });
    return j;
  }
  async function procurarCidade(chamar) {
    if (!janelaDeCidade) janelaDeCidade = montarJanelaDeCidade();
    const j = janelaDeCidade;
    j.chamar = chamar;
    const { valor, dados } = await abrirDialogo(j.dlg, { antes: j.limpar, ler: () => j.escolhida });
    return valor === 'ok' && dados ? { nome: dados.nome, onde: typeof dados.onde === 'string' ? dados.onde : '', lat: dados.lat, lon: dados.lon } : null;
  }

  /**
   * Enche uma lista (`el`, um select) com as cidades, e liga o botão que procura outra. `capitais`: [{ nome, lat, lon }];
   * `aoEscolher(lugar)`: a pessoa mudou (null: tirou). @returns {{ mostrar: (lugar | null) => void }} para pôr a escolhida
   */
  function listaDeCidades(el, botao, { capitais, chamar, aoEscolher }) {
    const primeira = el.options[0] || null; // "Escolha a cidade…"
    const valorDe = (l) => `${l.lat},${l.lon}`;
    let porValor = new Map();
    function mostrar(escolhida) {
      const minhas = lugaresGuardados().filter((l) => !capitais.some((c) => mesmoLugar(c, l)));
      if (escolhida && ![...capitais, ...minhas].some((l) => mesmoLugar(l, escolhida))) minhas.unshift(escolhida);
      porValor = new Map([...minhas, ...capitais].map((l) => [valorDe(l), l]));
      const grupo = (rotulo, lista) => {
        const g = document.createElement('optgroup');
        g.label = rotulo;
        for (const l of lista) { const o = document.createElement('option'); o.value = valorDe(l); o.textContent = nomeDoLugar(l); g.append(o); }
        return g;
      };
      el.replaceChildren(...(primeira ? [primeira] : []), ...(minhas.length ? [grupo('As que você procurou', minhas)] : []), grupo('Capitais', capitais));
      el.value = escolhida ? valorDe(escolhida) : '';
    }
    el.addEventListener('change', () => aoEscolher(porValor.get(el.value) || null));
    botao.addEventListener('click', async () => {
      const l = await procurarCidade(chamar);
      if (!l) return;
      guardarLugar(l);
      mostrar(l);
      aoEscolher(l);
    });
    return { mostrar };
  }

  // ---------------------------------------------------------------------------
  // v0.107.0: o serviço que roda os lembretes, os avisos e as automações, ligando junto com o aparelho (src/servicoRotinas.js):
  // a faixa das páginas Automações e Meu dia (#faixa-junto) e a pergunta (#dlg-confirmar), iguais nas duas
  // ---------------------------------------------------------------------------
  const SEM_FAIXA_JUNTO = 'gemini-code-rotinas-junto'; // "Agora não", numa página ou na outra: a faixa não volta
  /**
   * `oQue`: o que para se o aparelho reiniciar ("as automações"). `mostrar(ligar, vale)`: `ligar` é o { onde, junto } do
   * site (null: aqui não existe), e a faixa só aparece quando `vale`. `aoMudar(ligar)`: a pessoa ligou ou desligou.
   */
  function faixaJunto({ oQue, chamar, status, aoMudar = () => {} }) {
    const $ = (id) => document.getElementById(id);
    let onde = '';
    function mostrar(ligar, vale) {
      let agoraNao = false;
      try { agoraNao = localStorage.getItem(SEM_FAIXA_JUNTO) === 'nao'; } catch { /* sem memória: a faixa aparece */ }
      $('faixa-junto').hidden = !(vale && ligar && !ligar.junto && !agoraNao);
      if (!ligar) return;
      onde = ligar.onde;
      $('texto-junto').textContent = `Se o ${onde} reiniciar, ${oQue} param até o serviço de rotinas ser ligado de novo.`;
      $('btn-junto').textContent = `Ligar junto com o ${onde}`;
    }
    async function mudar(quer) {
      const pergunta = !quer ? `Os lembretes, os avisos e as automações deixam de ligar sozinhos junto com o ${onde}. O que está ligado agora continua. Tirar?`
        : onde === 'celular' ? 'O serviço que roda os lembretes, os avisos e as automações passa a ligar sozinho junto com o celular, pelo app Termux:Boot (da mesma loja do Termux, aberto uma vez depois de instalado). Ligar junto?'
          : 'O serviço que roda os lembretes, os avisos e as automações passa a ligar em segundo plano sempre que você entrar na sua conta deste computador. Para tirar depois: Automações › Mais. Ligar junto?';
      const { valor } = await abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = pergunta; } });
      if (valor !== 'sim') return;
      $('btn-junto').disabled = true;
      status('Só um instante…');
      try {
        const r = await chamar('/api/automacoes/servico', { acao: 'junto', quer });
        status(quer ? `Pronto: liga junto com o ${onde}.${r.aviso ? ` Atenção: ${r.aviso}` : ''}` : `Pronto: não liga mais junto com o ${onde}.`);
        await aoMudar(r.ligar);
      } catch (e) { status(e.message, true); } finally { $('btn-junto').disabled = false; }
    }
    $('btn-junto').addEventListener('click', () => { void mudar(true); });
    $('btn-junto-nao').addEventListener('click', () => {
      try { localStorage.setItem(SEM_FAIXA_JUNTO, 'nao'); } catch { /* sem memória: volta da próxima vez */ }
      $('faixa-junto').hidden = true;
    });
    return { mostrar, mudar };
  }

  // ---------------------------------------------------------------------------
  // v0.77.0: o pedido de chaves da IA (pedir_segredo), nas duas páginas
  // ---------------------------------------------------------------------------
  /**
   * A dica enquanto a pessoa cola uma chave: { texto, tipo: '' | 'ok' | 'aviso' | 'erro' }. Diz o que o valor parece
   * (MongoDB, Stripe...) e o que está errado (o <db_password> do Atlas, a senha sozinha no lugar da string de
   * conexão), sem nunca mostrar o valor. Usa o mesmo núcleo do servidor (segredos-nucleo.js).
   */
  function dicaDoValor(nome, valor) {
    const S = window.GeminiSegredos;
    if (!S || typeof valor !== 'string' || !valor.trim()) return { texto: '', tipo: '' };
    const v = S.normalizarValor(nome, valor);
    if (!v) return { texto: '', tipo: '' };
    const p = S.problemaNoValor(nome, v);
    if (p.erro) return { texto: p.erro.charAt(0).toUpperCase() + p.erro.slice(1) + '.', tipo: 'erro' };
    if (p.aviso) return { texto: `Atenção: ${p.aviso}.`, tipo: 'aviso' };
    const t = p.tipo || S.tipoDoValor(v);
    const onde = t.hosts && t.hosts.length ? ` (${t.hosts[0]})` : '';
    return { texto: `Parece: ${t.rotulo}${onde} · ${v.length} caracteres.`, tipo: 'ok' };
  }

  /** As linhas do resultado (a resposta de /api/segredo): o que foi para o cofre, o que ficou para depois, os erros. */
  function resumoDoSegredo(d) {
    const linhas = [];
    const guardadas = Array.isArray(d && d.guardadas) ? d.guardadas : [];
    const naoDeu = Array.isArray(d && d.naoDeu) ? d.naoDeu : [];
    const erros = d && d.erros && typeof d.erros === 'object' ? Object.entries(d.erros) : [];
    if (guardadas.length) {
      const nomes = guardadas.map((g) => g.nome).join(', ');
      linhas.push(guardadas.length === 1 ? `🔒 ${nomes} foi para o cofre (cifrado). A IA não vê o valor.` : `🔒 ${nomes} foram para o cofre (cifrado). A IA não vê os valores.`);
      for (const g of guardadas) if (g.aviso) linhas.push(`Atenção (${g.nome}): ${g.aviso}.`);
    }
    for (const [nome, erro] of erros) linhas.push(`Não deu para guardar ${nome}: ${erro}.`);
    if (naoDeu.length) linhas.push(guardadas.length || erros.length ? `Ficou para depois: ${naoDeu.join(', ')}.` : 'Você não deu a chave agora.');
    if (!linhas.length) linhas.push('Você não deu a chave agora.');
    return linhas;
  }

  // v0.80.0: a cor do texto (branco ou quase preto) com mais contraste sobre um fundo "#rrggbb" (WCAG). Usada nos
  // números das faixas da Música e nos ícones dos nós das Automações, que têm uma cor por tipo.
  function luminancia(hex) {
    const n = parseInt(String(hex).slice(1, 7), 16);
    if (!/^#[0-9a-f]{6}$/i.test(String(hex)) || !Number.isFinite(n)) return 0;
    const canal = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255);
  }
  function textoSobre(hex) {
    const l = luminancia(hex);
    return (1.05 / (l + 0.05)) >= ((l + 0.05) / (luminancia('#111111') + 0.05)) ? '#ffffff' : '#111111';
  }

  // v0.88.0: o que as páginas dizem quando falta a chave do Gemini (ou o Google recusou a que está guardada)
  const FALTA_CHAVE = WEB
    ? 'Falta a chave do Gemini (ou o Google recusou a sua): ponha em Chave, no menu do chat. É grátis em aistudio.google.com/apikey.'
    : 'Falta a chave da API do Gemini (ou ela foi recusada): ponha pelo chat do site ou no terminal com "gemini-code config set-key".';
  /** v0.88.0: o endereço de outra página levando a chave da sessão (na versão web não há chave: só o caminho). */
  const enderecoCom = (caminho, token) => (WEB || !token ? caminho : `${caminho}#t=${encodeURIComponent(token)}`);

  /**
   * v0.115.0: leva um texto desta página para a caixa de mensagem do chat, numa conversa nova, sem mandar nada: quem manda é
   * a pessoa. Vai pela mesma caixa do que chega de outro app (receber-sw.js), que o chat esvazia assim que lê. `daqui`: de
   * que página veio, para o chat dizer. Sem essa caixa no navegador, o texto vai para a área de transferência.
   */
  async function levarParaOChat(texto, daqui, token) {
    const t = String(texto || '').trim();
    if (!t) return false;
    try {
      await caches.delete('gemini-code-recebido');
      const caixa = await caches.open('gemini-code-recebido');
      await caixa.put('/recebido/nota', new Response(JSON.stringify({ quando: Date.now(), texto: t.slice(0, 500000), cortado: t.length > 500000, arquivos: 0, fora: 0, daqui: String(daqui || '') })));
    } catch { if (!await copiarTexto(t)) return false; }
    location.href = enderecoCom('/chat', token);
    return true;
  }

  // ---------------------------------------------------------------------------
  // v0.115.0: virar a câmera (a voz ao vivo e o avatar): a da frente ou a de trás, no celular; a próxima, no computador
  // ---------------------------------------------------------------------------
  const ajustesDaCamera = (stream) => { const t = stream && stream.getVideoTracks()[0]; return (t && typeof t.getSettings === 'function' && t.getSettings()) || {}; };
  const outroLado = (lado) => (lado === 'user' ? 'environment' : lado === 'environment' ? 'user' : '');
  async function camerasDoAparelho() {
    try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch { return []; }
  }
  /** Dá para virar? Mais de uma câmera na lista; ou um celular que diz de que lado é a dele (há navegador que esconde as outras). */
  async function daParaVirar(stream) {
    return (await camerasDoAparelho()).length > 1 || (Boolean(ajustesDaCamera(stream).facingMode) && window.matchMedia('(pointer: coarse)').matches);
  }
  /**
   * Os pedidos que levam à outra câmera, do melhor para o que sobra. `agora`: os ajustes da que está aberta; `lista`: as câmeras
   * do aparelho; `lado`: a que a pessoa disse ('user', a da frente; 'environment', a de trás). O pedido do lado é exato: com o
   * "de preferência", o navegador às vezes devolve a mesma.
   */
  function pedidosDaOutraCamera(agora, lista, lado = '') {
    const quer = outroLado(outroLado(lado)) || outroLado(agora.facingMode);
    const i = lista.findIndex((d) => d.deviceId && d.deviceId === agora.deviceId);
    const outras = lista.map((_, k) => lista[(i + 1 + k) % lista.length]).filter((d) => d.deviceId && d.deviceId !== agora.deviceId);
    const nome = quer === 'user' ? /front|user|selfie|facetime/i : quer ? /back|rear|traseira|environment/i : null;
    if (nome) outras.sort((a, b) => nome.test(b.label) - nome.test(a.label));
    return [...(quer ? [{ facingMode: { exact: quer } }] : []), ...outras.slice(0, 3).map((d) => ({ deviceId: { exact: d.deviceId } }))];
  }
  /**
   * Vira a câmera: solta a de agora (o celular só abre uma por vez) e abre a outra com `abrir(pedido)`. Se nenhuma outra abrir,
   * volta para a que estava. @returns {Promise<{ stream: MediaStream|null, virou: boolean }>}
   */
  async function virarCamera({ stream, abrir, lado = '' }) {
    const agora = ajustesDaCamera(stream);
    const pedidos = pedidosDaOutraCamera(agora, await camerasDoAparelho(), lado);
    for (const t of stream.getTracks()) t.stop();
    // há celular que ainda está soltando a primeira quando a outra é pedida ("em uso"): mais uma vez, um instante depois
    const abrirMesmo = async (p) => {
      try { return await abrir(p); } catch (e) {
        if (!e || e.name !== 'NotReadableError') throw e;
        await new Promise((ok) => setTimeout(ok, 350));
        return abrir(p);
      }
    };
    for (const p of pedidos) {
      let outra;
      try { outra = await abrirMesmo(p); } catch { continue; }
      if (!agora.deviceId || ajustesDaCamera(outra).deviceId !== agora.deviceId) return { stream: outra, virou: true };
      for (const t of outra.getTracks()) t.stop(); // a mesma de novo: o próximo pedido
    }
    const aMesma = agora.deviceId ? { deviceId: { exact: agora.deviceId } } : { facingMode: agora.facingMode || 'environment' };
    try { return { stream: await abrirMesmo(aMesma), virou: false }; } catch { return { stream: null, virou: false }; }
  }

  // v0.104.0: a página /funcoes abre uma aba ou uma ferramenta já escolhida ("/musica?aba=efeitos", "/design?aba=caneta").
  // A mesma regra do abaDe de funcoes-nucleo.js: só letras minúsculas, números e hífen. Clica no botão da aba que a
  // própria página tem (nunca algo que ela não mostra) e tira o "?aba=" da barra.
  function abrirAbaDoEndereco() {
    const m = /[?&]aba=([a-z0-9-]{1,30})(?:&|$)/.exec(location.search || '');
    if (!m) return false;
    const a = m[1];
    const alvo = document.querySelector(`[role="tab"][aria-controls="painel-${a}"], [role="tab"][data-aba="${a}"], button[data-ferramenta="${a}"]`);
    let abriu = false;
    if (alvo && !alvo.disabled && !alvo.hidden) {
      // o que abre o seletor de arquivo (a foto do aparelho) só abre com um toque da pessoa: aí o botão fica em foco e
      // marcado, e a página diz o que tocar (o evento "gc-aba-pedida")
      if (alvo.hasAttribute('data-precisa-toque')) {
        alvo.focus();
        alvo.classList.add('chamar-atencao');
        document.dispatchEvent(new CustomEvent('gc-aba-pedida', { detail: { aba: a, precisaToque: true } }));
      } else alvo.click();
      abriu = true;
    }
    try { history.replaceState(null, '', location.pathname + (location.hash || '')); } catch { /* sem history: fica na barra */ }
    return abriu;
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.addEventListener('load', () => setTimeout(abrirAbaDoEndereco, 0));
  }

  const API = Object.freeze({
    lerToken, registrarApp, podeRecarregar, criarApi, pronta, abertura: ABERTURA, eventos, analisarMarkdown, montarMarkdown, criarDesenhista, respostaAoVivo, icone, rotular, soltarArquivos, copiarTexto, copiarResposta, textoDaResposta, podeCompartilhar, compartilhar, ligarCompartilhar, baixarArquivo, linkSeguro, rascunhos, corretor,
    tamanhoLegivel, tipoDoArquivo, enviarArquivo, cartaoMidia, TRACOS_DA_MIDIA, lerPergunta, telaCheia, pedirTelaCheia, sairDaTelaCheia, mostrarQuadro,
    MAX_ENVIO, cartaoChave, seloDoFim, caixaDeFontes, figurinha, porFigurinhas, textoComFigurinhas,
    listaDeCidades, cidadeDoDia, guardarCidadeDoDia, cidadeEm, paraFala, frases, podeFalar, falar, falarAoVivo, pararFala, caixaDaIA, esquentar, mensagemDeErroDeVoz,
    codigoDoErroDeMicrofone, pedirMicrofone, navegadorRecusou, micPeloAparelho, ouvinteDoAparelho, ajustesDaCamera, daParaVirar, pedidosDaOutraCamera, virarCamera,
    cartaoAbrir, enderecoDeAbrir, VISTAS_HOLOGRAMA, abrirDialogo, faixaJunto, dicaDoValor, resumoDoSegredo, textoSobre,
    avisoDoServidor, comandoDaPagina, SEM_SERVIDOR, FALTA_CHAVE, enderecoCom, levarParaOChat, modo: WEB ? 'web' : 'site', noApp: Boolean(APP), abrirAbaDoEndereco, podeNotificar, deixouNotificar, pedirNotificacao, notificar,
  });
  if (typeof window !== 'undefined') window.GeminiSite = API;
  // v0.107.0: no Node, só as funções puras servem: o texto do widget do Android sai do mesmo leitor de Markdown das páginas
  if (typeof module === 'object' && module.exports) module.exports = API;
})();
