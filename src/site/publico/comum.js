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
  // A mesma página nas duas versões: na web, o que é só do celular (data-so-celular) some e o que é só da web (data-so-web,
  // escondido no celular) aparece. O CSS da versão web (web-paginas.css) também esconde o do celular.
  if (WEB && typeof document !== 'undefined') {
    for (const e of document.querySelectorAll('[data-so-celular]')) e.hidden = true;
    for (const e of document.querySelectorAll('[data-so-web]')) e.hidden = false;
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
  function registrarApp() {
    if (!('serviceWorker' in navigator)) return;
    // v0.88.0: a versão web publicada (https, ou este aparelho) também abre sem internet e se instala como app
    if (WEB ? !window.isSecureContext : !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => { /* sem app: o site funciona igual */ });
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
  const SEM_SERVIDOR = 'sem conexão com o gemini-code (o Termux com o site foi fechado?)';
  const CAIU_NO_MEIO = 'a conexão com o gemini-code caiu no meio da resposta (o Termux foi fechado?)';
  const comandoDaPagina = () => COMANDO_DA_PAGINA[location.pathname] || 'gemini-code site --abrir';
  /** A faixa fixa: tipo "servidor" (não responde) ou "sessao" (a página é de uma vez anterior do site). Uma só por vez. */
  function avisoDoServidor(tipo) {
    if (WEB || typeof document === 'undefined' || !document.body) return; // v0.88.0: na versão web não há servidor

    const antiga = document.querySelector('.aviso-servidor');
    if (antiga) {
      if (antiga.dataset.tipo === tipo || antiga.dataset.tipo === 'sessao') return;
      antiga.remove();
    }
    const criarEl = (tag, texto) => { const e = document.createElement(tag); if (texto) e.textContent = texto; return e; };
    const faixa = criarEl('div');
    faixa.className = 'aviso-servidor';
    faixa.dataset.tipo = tipo;
    faixa.setAttribute('role', 'alert');
    // o estilo vai pelo CSSOM (a CSP barra style="..."), igual em todas as páginas
    Object.assign(faixa.style, {
      position: 'fixed', left: '12px', right: '12px', bottom: '12px', zIndex: '2147483000', display: 'flex', flexWrap: 'wrap',
      alignItems: 'center', gap: '8px 10px', padding: '12px 14px', borderRadius: '14px', border: '0',
      font: '14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', boxShadow: '0 8px 28px rgba(0, 0, 0, 0.35)',
    });
    const texto = criarEl('span', tipo === 'sessao'
      ? `Esta página é de uma vez anterior do site (o gemini-code foi aberto de novo). No Termux, rode: ${comandoDaPagina()}`
      : `O gemini-code não está rodando neste aparelho. Abra o Termux e rode: ${comandoDaPagina()}`);
    texto.style.flex = '1 1 220px';
    faixa.append(texto);
    const estiloBotao = (b) => Object.assign(b.style, {
      minHeight: '36px', padding: '6px 12px', borderRadius: '10px', borderWidth: '1px', borderStyle: 'solid', background: 'transparent',
      color: 'inherit', font: 'inherit', fontWeight: '600', cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
    });
    if (/android/i.test(navigator.userAgent || '')) {
      const abrir = criarEl('a', 'Abrir o Termux');
      abrir.href = 'intent:#Intent;package=com.termux;end';
      estiloBotao(abrir);
      faixa.append(abrir);
    }
    const denovo = criarEl('button', 'Tentar de novo');
    denovo.type = 'button';
    denovo.addEventListener('click', () => location.reload());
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
    const tema = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const pintar = () => {
      // a faixa saiu da página (o ✕, outra faixa, o site de volta): para de acompanhar
      if (!faixa.isConnected) { if (tema && tema.removeEventListener) tema.removeEventListener('change', pintar); return; }
      const escuro = Boolean(tema && tema.matches);
      faixa.style.background = escuro ? '#f3f4f6' : '#111827';
      faixa.style.color = escuro ? '#111827' : '#ffffff';
      for (const b of faixa.querySelectorAll('a, button')) b.style.borderColor = escuro ? 'rgba(17, 24, 39, 0.6)' : 'rgba(255, 255, 255, 0.55)';
    };
    document.body.append(faixa);
    pintar();
    if (tema && tema.addEventListener) tema.addEventListener('change', pintar);
  }
  function criarApi(token) {
    // v0.88.0: a versão web responde aqui mesmo (web-api.js), com a mesma forma de resposta, sem rede
    if (WEB) return (caminho, corpo, { signal } = {}) => WEB.pedir(caminho, corpo || {}, { signal });
    return async (caminho, corpo, { signal } = {}) => {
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
      if (r.status === 401) avisoDoServidor('sessao');
      else {
        // respondeu: se a faixa de "não está rodando" estava aberta, o site voltou
        const faixa = typeof document !== 'undefined' && document.querySelector('.aviso-servidor[data-tipo="servidor"]');
        if (faixa) faixa.remove();
      }
      return r;
    };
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
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const linha = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (linha) { try { yield JSON.parse(linha); } catch { /* linha quebrada: ignora */ } }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Markdown: analisar (puro: texto -> blocos) e montar (blocos -> elementos)
  // ---------------------------------------------------------------------------
  const MAX_MD = 200000; // além disso, o resto entra como texto simples
  const MAX_PROF = 4; // ênfase dentro de ênfase, citação dentro de citação...
  const ESCAPAVEIS = /[\\`*_{}[\]()#+\-.!~|>]/;
  const LETRA = /[\p{L}\p{N}]/u;
  const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;

  /** Endereço aceitável para um link: só http/https; '' se não for. */
  function linkSeguro(url) {
    const u = String(url || '').trim().replace(/^<(.*)>$/, '$1');
    if (u.length > 2048 || !/^https?:\/\/\S+$/i.test(u)) return '';
    try {
      const x = new URL(u);
      return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : '';
    } catch { return ''; }
  }
  function hostDe(href) {
    try { return new URL(href).host; } catch { return ''; }
  }

  /** Fecha uma ênfase: no máximo 64 candidatos, para um texto hostil não travar a página. */
  function fechamento(s, desde, marca) {
    let k = desde;
    for (let n = 0; n < 64; n++) {
      k = s.indexOf(marca, k);
      if (k < 0) return -1;
      const antes = s[k - 1];
      const depois = s[k + marca.length];
      const ok = k > desde && !/\s/.test(antes)
        && !(marca.length === 1 && (depois === marca || antes === marca)) // um "*" não fecha no meio de "**"
        && !(marca[0] === '_' && depois !== undefined && LETRA.test(depois)); // nome_com_sublinhado não é itálico
      if (ok) return k;
      k += marca.length;
    }
    return -1;
  }

  // ---------------------------------------------------------------------------
  // v0.105.0: contas (LaTeX) no texto da IA. O Gemini escreve fórmulas como $x^2$, $$\frac{a}{b}$$, \(...\) ou \[...\];
  // sem isto elas apareciam cruas, cheias de barras. Viram texto legível com os símbolos de verdade (x², a/b, √, π, ≤),
  // que também se copia e se lê em voz alta. Dinheiro ("R$ 10", "US$ 5", "custa $5 e $10") nunca vira conta.
  // ---------------------------------------------------------------------------
  const MAX_CONTA = 2000;
  const SIMBOLOS = Object.assign(Object.create(null), {
    times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', neq: '≠', ne: '≠',
    approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝', infty: '∞', to: '→', rightarrow: '→',
    leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', leftrightarrow: '↔', implies: '⇒', iff: '⇔',
    mapsto: '↦', sum: '∑', prod: '∏', int: '∫', iint: '∬', oint: '∮', partial: '∂', nabla: '∇', in: '∈', notin: '∉',
    ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', setminus: '∖', forall: '∀',
    exists: '∃', nexists: '∄', emptyset: '∅', varnothing: '∅', neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨',
    vee: '∨', oplus: '⊕', otimes: '⊗', perp: '⊥', parallel: '∥', angle: '∠', triangle: '△', degree: '°', circ: '∘',
    bullet: '•', star: '⋆', ast: '∗', cdots: '⋯', ldots: '…', dots: '…', vdots: '⋮', ddots: '⋱', prime: '′',
    ll: '≪', gg: '≫', mid: '∣', vert: '|', lvert: '|', rvert: '|', Vert: '‖', langle: '⟨', rangle: '⟩', lfloor: '⌊',
    rfloor: '⌋', lceil: '⌈', rceil: '⌉', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', therefore: '∴',
    because: '∵', checkmark: '✓', percent: '%', '%': '%', '$': '$', '&': '&', '#': '#', _: '_', '{': '{', '}': '}',
    ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', quad: ' ', qquad: '  ', '\\': ' ',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ',
    vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ',
    varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  });
  // o que só some (a forma, não o conteúdo) e as funções que viram o próprio nome
  const SOMEM = new Set(['left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'displaystyle', 'textstyle', 'limits', 'nolimits']);
  const FUNCOES = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
    'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'dim', 'ker', 'gcd', 'mod', 'deg', 'arg']);
  const COM_TEXTO = new Set(['text', 'textrm', 'textbf', 'textit', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt',
    'operatorname', 'boldsymbol', 'bm', 'mbox', 'mathbb', 'mathcal', 'mathfrak', 'emph', 'underline', 'overline',
    'hat', 'bar', 'vec', 'dot', 'ddot', 'tilde', 'widehat', 'widetilde', 'overrightarrow', 'boxed', 'pmod']);
  const SOBRE = Object.assign(Object.create(null), { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹',
    '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', y: 'ʸ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ',
    d: 'ᵈ', e: 'ᵉ', k: 'ᵏ', m: 'ᵐ', t: 'ᵗ', '°': '°', '∘': '°', '′': '′', '*': '*' });
  const SOB = Object.assign(Object.create(null), { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉',
    '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', n: 'ₙ', m: 'ₘ',
    o: 'ₒ', r: 'ᵣ', t: 'ₜ', x: 'ₓ', u: 'ᵤ', v: 'ᵥ', p: 'ₚ', s: 'ₛ', h: 'ₕ', l: 'ₗ' });

  /** A conta em LaTeX -> texto legível (x², a/b, √x, π). Nunca lança; uma conta enorme fica como veio. */
  function contaParaTexto(tex) {
    const s = String(tex == null ? '' : tex);
    if (s.length > MAX_CONTA) return s;
    let i = 0;
    // um grupo {…} (com chaves dentro) ou o próximo sinal: o texto de dentro, já convertido
    const grupo = () => {
      while (s[i] === ' ') i++;
      if (s[i] === '{') {
        let n = 1;
        const ini = ++i;
        while (i < s.length && n) { if (s[i] === '\\') i++; else if (s[i] === '{') n++; else if (s[i] === '}') n--; i++; }
        return contaParaTexto(s.slice(ini, n ? i : i - 1));
      }
      if (s[i] === '\\') { const ini = i; const r = comando(); return r !== null ? r : s.slice(ini, i); }
      return i < s.length ? s[i++] : '';
    };
    const simples = (t) => /^[\p{L}\p{N}.,′°]+$/u.test(t) || /^[\p{L}\p{N}][′]*$/u.test(t);
    const comParenteses = (t) => (simples(t) ? t : `(${t})`);
    const indice = (t, tabela, marca) => {
      const chars = [...t];
      if (chars.length && chars.every((c) => tabela[c])) return chars.map((c) => tabela[c]).join('');
      return `${marca}${comParenteses(t)}`;
    };
    function comando() {
      i++; // a barra
      let nome = '';
      if (/[A-Za-z]/.test(s[i] || '')) { while (/[A-Za-z]/.test(s[i] || '')) nome += s[i++]; } else nome = s[i++] || '';
      if (SOMEM.has(nome)) return '';
      if (nome === 'frac' || nome === 'dfrac' || nome === 'tfrac') { const a = grupo(); const b = grupo(); return `${comParenteses(a)}/${comParenteses(b)}`; }
      if (nome === 'binom') { const a = grupo(); const b = grupo(); return `C(${a}, ${b})`; }
      if (nome === 'sqrt') {
        let raiz = '';
        if (s[i] === '[') { const f = s.indexOf(']', i); if (f > i) { raiz = contaParaTexto(s.slice(i + 1, f)); i = f + 1; } }
        const dentro = grupo();
        const marca = raiz === '3' ? '∛' : raiz === '4' ? '∜' : raiz ? `${indice(raiz, SOBRE, '')}√` : '√';
        return `${marca}${comParenteses(dentro)}`;
      }
      if (COM_TEXTO.has(nome)) return grupo();
      if (FUNCOES.has(nome)) return nome;
      if (Object.prototype.hasOwnProperty.call(SIMBOLOS, nome)) return SIMBOLOS[nome];
      return nome; // um comando desconhecido fica com o nome (sem a barra)
    }
    let out = '';
    while (i < s.length) {
      const c = s[i];
      if (c === '\\') { const r = comando(); out += r === null ? '' : r; continue; }
      if (c === '^' || c === '_') {
        i++;
        const t = grupo();
        out += t === '\\circ' || t === '∘' ? '°' : indice(t, c === '^' ? SOBRE : SOB, c);
        continue;
      }
      if (c === '{' || c === '}') { i++; continue; }
      if (c === '~') { out += ' '; i++; continue; }
      if (c === '&') { out += ' '; i++; continue; }
      out += c;
      i++;
    }
    return out.replace(/[ \t]{2,}/g, ' ').trim();
  }

  /**
   * Uma conta que começa em s[i]: { fim, tex, bloco } ou null. Aceita $$…$$, \[…\] (em destaque), \(…\) e $…$.
   * O $ simples só é conta com letra/número colado por dentro dos dois lados, sem letra ou número antes do primeiro
   * (R$, US$) e sem número logo depois do último ("$5 e $10" é dinheiro).
   */
  function contaEm(s, i) {
    const c = s[i];
    const fechaEm = (abre, fecha, bloco) => {
      if (!s.startsWith(abre, i)) return null;
      const f = s.indexOf(fecha, i + abre.length);
      if (f < 0 || f - i > MAX_CONTA) return null;
      const tex = s.slice(i + abre.length, f);
      return tex.trim() ? { fim: f + fecha.length, tex, bloco } : null;
    };
    if (c === '\\') return fechaEm('\\[', '\\]', true) || fechaEm('\\(', '\\)', false);
    if (c !== '$') return null;
    if (s[i + 1] === '$') return fechaEm('$$', '$$', true);
    if (i > 0 && /[\p{L}\p{N}$\\]/u.test(s[i - 1])) return null;
    const prox = s[i + 1];
    if (prox === undefined || /\s/.test(prox)) return null;
    for (let k = i + 1, n = 0; k < s.length && k - i <= 300 && n < 8; k++) {
      if (s[k] === '\n') return null;
      if (s[k] === '\\') { k++; continue; }
      if (s[k] !== '$') continue;
      n++;
      if (/\s/.test(s[k - 1]) || /[\p{L}\p{N}]/u.test(s[k + 1] || '') || s[k + 1] === '$') continue;
      const tex = s.slice(i + 1, k);
      // dinheiro escrito como "$5" sozinho: só número e pontuação não é conta
      if (/^[\d.,\s]+$/.test(tex)) return null;
      return { fim: k + 1, tex, bloco: false };
    }
    return null;
  }

  /** v0.105.0: as contas de um texto inteiro trocadas pelo texto legível (para a voz ler "x²" e não "dólar x circunflexo"). */
  function contasEmTexto(t) {
    const s = String(t == null ? '' : t);
    if (s.indexOf('$') < 0 && s.indexOf('\\') < 0) return s;
    let out = '';
    let i = 0;
    while (i < s.length) {
      const k = s[i] === '$' || s[i] === '\\' ? contaEm(s, i) : null;
      if (k) { out += contaParaTexto(k.tex); i = k.fim; } else out += s[i++];
    }
    return out;
  }

  /** Texto de uma linha (ou parágrafo) -> nós: texto, quebra, codigo, negrito, italico, riscado, link, conta. */
  function inline(s, prof = 0) {
    const out = [];
    let buf = '';
    const texto = () => { if (buf) { out.push({ t: 'texto', v: buf }); buf = ''; } };
    const filhos = (x) => (prof < MAX_PROF ? inline(x, prof + 1) : [{ t: 'texto', v: x }]);
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      // v0.105.0: a conta vem antes do escape (\( e \[ abrem uma conta)
      if (c === '$' || c === '\\') {
        const k = contaEm(s, i);
        if (k) { texto(); out.push({ t: 'conta', v: contaParaTexto(k.tex), tex: k.tex.trim(), bloco: k.bloco }); i = k.fim; continue; }
      }
      if (c === '\\' && i + 1 < s.length && ESCAPAVEIS.test(s[i + 1])) { buf += s[i + 1]; i += 2; continue; }
      if (c === '\n') { texto(); out.push({ t: 'quebra' }); i++; continue; }
      if (c === '`') {
        let n = 1;
        while (s[i + n] === '`') n++;
        const fim = s.indexOf('`'.repeat(n), i + n);
        if (fim > i + n) {
          texto();
          let v = s.slice(i + n, fim).replace(/\n/g, ' ');
          if (v.length > 2 && v.startsWith(' ') && v.endsWith(' ')) v = v.slice(1, -1);
          out.push({ t: 'codigo', v });
          i = fim + n;
          continue;
        }
        buf += s.slice(i, i + n);
        i += n;
        continue;
      }
      if (c === '[' || (c === '!' && s[i + 1] === '[')) {
        const ini = c === '!' ? i + 1 : i;
        const m = /^\[((?:[^\]\\\n]|\\.){1,500})\]\(\s*(<[^>\n]{1,2048}>|(?:[^\s()]|\([^\s()]*\)){1,2048})(?:\s+"[^"\n]{0,300}")?\s*\)/.exec(s.slice(ini, ini + 3000));
        if (m) {
          texto();
          const href = linkSeguro(m[2]);
          const rotulo = m[1];
          if (href) out.push({ t: 'link', href, nu: rotulo.trim() === m[2].trim(), filhos: filhos(rotulo) });
          else out.push(...filhos(rotulo)); // link que não é http/https: fica só o texto
          i = ini + m[0].length;
          continue;
        }
      }
      if ((c === 'h' || c === 'H') && (i === 0 || /[\s(<"'*_~[]/.test(s[i - 1]))) {
        const m = /^https?:\/\/[^\s<>"`]+/i.exec(s.slice(i, i + 2100));
        if (m) {
          let url = m[0];
          // pontuação no fim fica fora do link ("veja https://x.com."); parêntese só sai se estiver sobrando
          while (/[.,;:!?'")\]*_~]$/.test(url)) {
            if (url.endsWith(')') && (url.match(/\(/g) || []).length >= (url.match(/\)/g) || []).length) break;
            url = url.slice(0, -1);
          }
          const href = linkSeguro(url);
          if (href) {
            texto();
            out.push({ t: 'link', href, nu: true, filhos: [{ t: 'texto', v: url }] });
            i += url.length;
            continue;
          }
        }
      }
      if (c === '*' || c === '_' || c === '~') {
        const tripla = c !== '~' && s[i + 1] === c && s[i + 2] === c;
        const dupla = s[i + 1] === c;
        if (c === '~' && !dupla) { buf += c; i++; continue; }
        const marca = tripla ? c + c + c : dupla ? c + c : c;
        const prox = s[i + marca.length];
        const antes = s[i - 1];
        const podeAbrir = prox !== undefined && !/\s/.test(prox) && !(c === '_' && antes !== undefined && LETRA.test(antes));
        if (podeAbrir) {
          const fim = fechamento(s, i + marca.length, marca);
          if (fim > 0) {
            texto();
            const dentro = filhos(s.slice(i + marca.length, fim));
            if (tripla) out.push({ t: 'negrito', filhos: [{ t: 'italico', filhos: dentro }] });
            else out.push({ t: marca === '~~' ? 'riscado' : dupla ? 'negrito' : 'italico', filhos: dentro });
            i = fim + marca.length;
            continue;
          }
        }
        buf += marca;
        i += marca.length;
        continue;
      }
      buf += c;
      i++;
    }
    texto();
    return out;
  }

  const largura = (recuo) => recuo.replace(/\t/g, '    ').length;

  function celulas(linha) {
    let l = linha.trim();
    if (l.startsWith('|')) l = l.slice(1);
    if (l.endsWith('|') && !l.endsWith('\\|')) l = l.slice(0, -1);
    const out = [];
    let atual = '';
    let crase = false;
    for (let k = 0; k < l.length; k++) {
      const ch = l[k];
      if (ch === '\\' && l[k + 1] === '|') { atual += '\\|'; k++; continue; }
      if (ch === '`') crase = !crase;
      if (ch === '|' && !crase) { out.push(atual.trim()); atual = ''; continue; }
      atual += ch;
    }
    out.push(atual.trim());
    return out.slice(0, 40);
  }
  const SEPARADOR = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

  /**
   * Texto em Markdown -> blocos: paragrafo, titulo, regua, codigo, citacao, lista, tabela.
   * Funciona com o texto pela metade (enquanto a resposta chega): um bloco de código ainda aberto vira código.
   */
  function analisarMarkdown(texto, prof = 0) {
    let s = String(texto == null ? '' : texto);
    let resto = '';
    if (s.length > MAX_MD) { resto = s.slice(MAX_MD); s = s.slice(0, MAX_MD); }
    const linhas = s.replace(/\r\n?/g, '\n').split('\n');
    const blocos = [];
    let para = [];
    const fecharPara = () => {
      if (para.length) { blocos.push({ tipo: 'paragrafo', inline: inline(para.join('\n')) }); para = []; }
    };
    let i = 0;
    while (i < linhas.length) {
      const l = linhas[i];
      const cerca = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)/.exec(l);
      if (cerca) {
        fecharPara();
        const marca = cerca[1];
        const fimRe = new RegExp(`^ {0,3}${marca[0]}{${marca.length},}[ \\t]*$`);
        const corpo = [];
        i++;
        while (i < linhas.length && !fimRe.test(linhas[i])) corpo.push(linhas[i++]);
        const aberto = i >= linhas.length;
        if (!aberto) i++;
        blocos.push({ tipo: 'codigo', lingua: cerca[2].slice(0, 24), texto: corpo.join('\n'), aberto });
        continue;
      }
      if (!l.trim()) { fecharPara(); i++; continue; }
      const titulo = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(l);
      if (titulo) { fecharPara(); blocos.push({ tipo: 'titulo', nivel: titulo[1].length, inline: inline(titulo[2], prof) }); i++; continue; }
      if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(l)) { fecharPara(); blocos.push({ tipo: 'regua' }); i++; continue; }
      if (l.includes('|') && i + 1 < linhas.length && linhas[i + 1].includes('|') && SEPARADOR.test(linhas[i + 1])) {
        fecharPara();
        const cabecalho = celulas(l);
        const alinhamentos = celulas(linhas[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'centro' : /-+:$/.test(c) ? 'direita' : ''));
        const linhasTabela = [];
        i += 2;
        while (i < linhas.length && linhas[i].includes('|') && linhas[i].trim() && linhasTabela.length < 500) {
          const cs = celulas(linhas[i]);
          // Em células, <br> é uma quebra real; o restante do HTML continua sendo texto seguro.
          linhasTabela.push(cabecalho.map((_, k) => inline((cs[k] || '').replace(/<br\s*\/?\s*>/gi, '\n'), prof)));
          i++;
        }
        blocos.push({ tipo: 'tabela', alinhamentos, cabecalho: cabecalho.map((c) => inline(c, prof)), linhas: linhasTabela });
        continue;
      }
      if (/^ {0,3}>/.test(l)) {
        fecharPara();
        const dentro = [];
        while (i < linhas.length && /^ {0,3}>/.test(linhas[i])) dentro.push(linhas[i++].replace(/^ {0,3}> ?/, ''));
        const conteudo = dentro.join('\n');
        blocos.push({ tipo: 'citacao', blocos: prof < 3 ? analisarMarkdown(conteudo, prof + 1) : [{ tipo: 'paragrafo', inline: inline(conteudo, prof) }] });
        continue;
      }
      const item = ITEM.exec(l);
      if (item) {
        fecharPara();
        const base = largura(item[1]);
        const tipoBase = /\d/.test(item[2]);
        const itens = [];
        while (i < linhas.length) {
          const li = ITEM.exec(linhas[i]);
          if (li && !/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(linhas[i])) {
            const ordenada = /\d/.test(li[2]);
            // no primeiro nível, trocar de numerada para marcadores (ou o contrário) começa outra lista
            if (itens.length && ordenada !== tipoBase && largura(li[1]) - base < 2) break;
            let conteudo = li[3];
            let marcado = null;
            const tarefa = /^\[([ xX])\][ \t]+(.*)$/.exec(conteudo);
            if (tarefa && !ordenada) { marcado = tarefa[1] !== ' '; conteudo = tarefa[2]; }
            itens.push({
              nivel: Math.max(0, Math.min(5, Math.floor((largura(li[1]) - base) / 2))),
              ordenada,
              numero: ordenada ? Math.min(999999999, parseInt(li[2], 10)) : 0,
              marcado,
              linhas: [conteudo],
            });
            i++;
            continue;
          }
          // continuação do item: linha recuada que não abre um bloco de código
          if (itens.length && /^[ \t]+\S/.test(linhas[i]) && !/^[ \t]*(`{3,}|~{3,})/.test(linhas[i])) {
            itens[itens.length - 1].linhas.push(linhas[i].trim());
            i++;
            continue;
          }
          // linha em branco entre dois itens: a mesma lista continua
          if (!linhas[i].trim() && i + 1 < linhas.length && ITEM.test(linhas[i + 1])) { i++; continue; }
          break;
        }
        blocos.push({
          tipo: 'lista',
          itens: itens.map((x) => ({ nivel: x.nivel, ordenada: x.ordenada, numero: x.numero, marcado: x.marcado, inline: inline(x.linhas.join('\n'), prof) })),
        });
        continue;
      }
      para.push(l);
      i++;
    }
    fecharPara();
    if (resto) blocos.push({ tipo: 'paragrafo', inline: [{ t: 'texto', v: resto }] });
    return blocos;
  }

  // ---------------------------------------------------------------------------
  // Montar: blocos -> elementos (sempre textContent/createTextNode)
  // ---------------------------------------------------------------------------
  async function copiarTexto(texto, botao) {
    let ok = false;
    try { await navigator.clipboard.writeText(String(texto)); ok = true; } catch { /* sem permissão para a área de transferência */ }
    if (botao) {
      if (!botao.dataset.rotulo) botao.dataset.rotulo = botao.textContent;
      botao.textContent = ok ? 'Copiado' : 'Não consegui copiar';
      clearTimeout(botao._gcTimer);
      botao._gcTimer = setTimeout(() => { botao.textContent = botao.dataset.rotulo; }, 1600);
    }
    return ok;
  }

  function montarInline(pai, nos, doc) {
    for (const n of nos) {
      if (n.t === 'texto') pai.append(doc.createTextNode(n.v));
      else if (n.t === 'quebra') pai.append(doc.createElement('br'));
      else if (n.t === 'codigo') { const c = doc.createElement('code'); c.textContent = n.v; pai.append(c); }
      else if (n.t === 'conta') {
        // v0.105.0: a conta legível; o LaTeX original fica no title (quem quiser copiar o original)
        const c = doc.createElement('span');
        c.className = n.bloco ? 'md-conta md-conta-bloco' : 'md-conta';
        c.textContent = n.v;
        c.title = n.tex;
        c.setAttribute('role', 'math');
        c.setAttribute('aria-label', n.v);
        pai.append(c);
      }
      else if (n.t === 'link') {
        const a = doc.createElement('a');
        a.href = n.href; // já conferido: só http/https
        a.title = n.href;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        montarInline(a, n.filhos, doc);
        pai.append(a);
        if (!n.nu) {
          const h = doc.createElement('span');
          h.className = 'md-host';
          h.textContent = ` (${hostDe(n.href)})`;
          pai.append(h);
        }
      } else {
        const tag = { negrito: 'strong', italico: 'em', riscado: 'del' }[n.t];
        if (!tag) continue;
        const e = doc.createElement(tag);
        montarInline(e, n.filhos, doc);
        pai.append(e);
      }
    }
  }

  function montarLista(b, doc) {
    const nova = (it) => {
      const l = doc.createElement(it.ordenada ? 'ol' : 'ul');
      if (it.ordenada && it.numero !== 1) l.start = it.numero;
      return l;
    };
    const raiz = nova(b.itens[0]);
    const pilha = [{ lista: raiz, nivel: 0, ultimo: null, ultimoNumero: null }];
    for (const it of b.itens) {
      let topo = pilha[pilha.length - 1];
      while (it.nivel < topo.nivel && pilha.length > 1) { pilha.pop(); topo = pilha[pilha.length - 1]; }
      if (it.nivel > topo.nivel && topo.ultimo) {
        const sub = nova(it);
        topo.ultimo.append(sub);
        pilha.push({ lista: sub, nivel: it.nivel, ultimo: null, ultimoNumero: null });
        topo = pilha[pilha.length - 1];
      }
      const li = doc.createElement('li');
      // A numeração explícita pode saltar ou voltar; preserve o número escrito em cada item.
      if (it.ordenada && topo.ultimoNumero !== null && it.numero !== topo.ultimoNumero + 1) li.value = it.numero;
      if (it.marcado !== null) {
        li.className = 'md-tarefa';
        const caixa = doc.createElement('span');
        caixa.className = it.marcado ? 'md-caixa md-feito' : 'md-caixa';
        caixa.textContent = it.marcado ? '☑ ' : '☐ ';
        li.append(caixa);
      }
      montarInline(li, it.inline, doc);
      topo.lista.append(li);
      topo.ultimo = li;
      topo.ultimoNumero = it.numero;
    }
    return raiz;
  }

  // v0.80.0: os títulos do texto da IA seguem os níveis que ELA usou, a partir de h2: o menor nível do texto vira h2, o
  // seguinte h3, e assim por diante, sem buracos. Antes "## A loja no ar" virava h4 logo depois do h1 da página, e o
  // leitor de tela achava que faltavam dois níveis. A classe md-t1/md-t2/md-t3 dá o tamanho, que não muda com a tag.
  function niveisDosTitulos(blocos, base) {
    const usados = new Set();
    const andar = (lista) => { for (const b of lista) { if (b.tipo === 'titulo') usados.add(b.nivel); else if (b.tipo === 'citacao') andar(b.blocos); } };
    andar(blocos);
    const mapa = new Map();
    [...usados].sort((a, b) => a - b).forEach((n, i) => mapa.set(n, { tag: Math.min(6, base + i), classe: `md-t${Math.min(3, i + 1)}` }));
    return mapa;
  }
  function montarBloco(b, doc, niveis) {
    const el = (tag, classe) => { const e = doc.createElement(tag); if (classe) e.className = classe; return e; };
    if (b.tipo === 'paragrafo') { const p = el('p'); montarInline(p, b.inline, doc); return p; }
    if (b.tipo === 'titulo') {
      const n = (niveis && niveis.get(b.nivel)) || { tag: Math.min(6, b.nivel + 1), classe: 'md-t3' };
      const h = el(`h${n.tag}`, `md-titulo ${n.classe}`);
      montarInline(h, b.inline, doc);
      return h;
    }
    if (b.tipo === 'regua') return el('hr');
    if (b.tipo === 'citacao') { const q = el('blockquote'); for (const x of b.blocos) q.append(montarBloco(x, doc, niveis)); return q; }
    if (b.tipo === 'lista') return montarLista(b, doc);
    if (b.tipo === 'codigo') {
      const caixa = el('div', 'md-codigo');
      const topo = el('div', 'md-codigo-topo');
      const lingua = el('span', 'md-lingua');
      lingua.textContent = b.lingua || 'texto';
      const copiar = el('button', 'md-copiar');
      copiar.type = 'button';
      copiar.textContent = 'Copiar';
      copiar.addEventListener('click', () => copiarTexto(b.texto, copiar));
      topo.append(lingua, copiar);
      const pre = el('pre');
      const code = el('code');
      code.textContent = b.texto;
      pre.append(code);
      caixa.append(topo, pre);
      return caixa;
    }
    if (b.tipo === 'tabela') {
      const caixa = el('div', 'md-tabela');
      const t = el('table');
      const cab = el('thead');
      const tr = el('tr');
      const classe = (k) => (b.alinhamentos[k] ? `md-${b.alinhamentos[k]}` : '');
      b.cabecalho.forEach((c, k) => { const th = el('th', classe(k)); th.scope = 'col'; montarInline(th, c, doc); tr.append(th); });
      cab.append(tr);
      const corpo = el('tbody');
      for (const linha of b.linhas) {
        const r = el('tr');
        linha.forEach((c, k) => { const td = el('td', classe(k)); montarInline(td, c, doc); r.append(td); });
        corpo.append(r);
      }
      t.append(cab, corpo);
      caixa.append(t);
      return caixa;
    }
    return doc.createTextNode('');
  }

  /** Blocos -> um fragmento pronto para entrar na página. */
  function montarMarkdown(blocos, doc = document, { base = 2 } = {}) {
    const frag = doc.createDocumentFragment();
    const niveis = niveisDosTitulos(blocos, Math.max(2, Math.min(6, Number(base) || 2)));
    for (const b of blocos) frag.append(montarBloco(b, doc, niveis));
    return porFigurinhas(frag, doc);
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

  /** O tipo para mandar ao servidor ('' se não for foto/vídeo/áudio aceito) e a mídia: imagem, video, audio. */
  function tipoDoArquivo(arquivo) {
    const ext = (/\.([a-z0-9]{2,5})$/i.exec(arquivo.name || '') || [])[1];
    let tipo = String(arquivo.type || '').toLowerCase();
    if (!ACEITOS.has(tipo)) tipo = (ext && TIPOS[ext.toLowerCase()]) || '';
    if (!tipo && /^image\/hei[cf]$/.test(String(arquivo.type || ''))) tipo = String(arquivo.type);
    return { tipo, midia: tipo.startsWith('image/') ? 'imagem' : tipo.startsWith('video/') ? 'video' : tipo.startsWith('audio/') ? 'audio' : '' };
  }

  /**
   * Manda um arquivo para o servidor (POST /api/enviar, o arquivo cru), com o progresso.
   * @returns {{ promessa: Promise<object>, cancelar: () => void }} a promessa resolve com { id, nome, midia, tamanho, caminho }
   */
  function enviarArquivo(token, arquivo, tipo, { aoProgresso } = {}) {
    // v0.101.0: na versão web, a foto vai para o "servidor" do próprio navegador (web-api.js), sem rede: ele a desenha de
    // novo (sem o EXIF) e a guarda na memória da página até a mensagem ir. v0.102.0: o vídeo diz o andamento (os quadros)
    if (WEB) {
      const ctrl = new AbortController();
      const promessa = (async () => {
        let r;
        try { r = await WEB.pedir('/api/enviar', { arquivo, tipo }, { signal: ctrl.signal, ...(aoProgresso ? { aoProgresso } : {}) }); } catch (e) {
          if (ctrl.signal.aborted) throw Object.assign(new Error('cancelado'), { cancelado: true });
          throw e;
        }
        const j = await r.json().catch(() => ({}));
        if (ctrl.signal.aborted) throw Object.assign(new Error('cancelado'), { cancelado: true });
        if (r.status === 200 && j.ok) { if (aoProgresso) aoProgresso(1); return j; }
        throw new Error(typeof j.erro === 'string' && j.erro ? j.erro : `HTTP ${r.status}`);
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
      xhr.responseType = 'json';
      if (aoProgresso) xhr.upload.addEventListener('progress', (e) => { if (e.lengthComputable) aoProgresso(e.loaded / e.total); });
      xhr.addEventListener('load', () => {
        const r = xhr.response || {};
        if (xhr.status === 200 && r.ok) resolve(r);
        else reject(new Error(r.erro || `HTTP ${xhr.status}`));
      });
      xhr.addEventListener('error', () => reject(new Error('a conexão caiu')));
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
    const mostrar = (url, comBaixar) => {
      area.replaceChildren(elementoMidia(item.midia, url, item.nome, doc));
      if (item.midia === 'imagem' || item.midia === 'video') {
        // v0.57.1: ver na tela inteira (é assim que se vê o holograma, e serve para qualquer foto ou vídeo)
        const cheia = doc.createElement('button');
        cheia.type = 'button';
        cheia.className = 'midia-cheia';
        cheia.textContent = 'Tela cheia';
        cheia.title = 'Ver na tela inteira, em fundo preto (para o holograma: deite o aparelho e ponha a pirâmide no centro)';
        cheia.addEventListener('click', () => telaCheia(item.midia, url, item.nome, { doc }));
        legenda.append(cheia);
      }
      if (!comBaixar) return;
      const baixar = doc.createElement('a');
      baixar.className = 'midia-baixar';
      baixar.href = url;
      baixar.download = item.nome;
      baixar.textContent = 'Baixar';
      legenda.append(baixar);
    };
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
        b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            const r = await api('/api/midia', { id: a.id });
            if (!r.ok) { const e = await r.json().catch(() => ({})); b.textContent = e.erro || 'Não consegui baixar.'; return; }
            const url = URL.createObjectURL(await r.blob());
            const link = doc.createElement('a');
            link.href = url;
            link.download = a.nome;
            doc.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
          } catch { b.textContent = 'Sem conexão: tente de novo.'; } finally { b.disabled = false; }
        });
        caixa.append(b);
      }
      fig.append(caixa);
    }
    if (item.url) { mostrar(item.url, false); return fig; }
    async function carregar() {
      estado('Carregando a prévia…');
      try {
        const r = await api('/api/midia', { id: item.id });
        if (!r.ok) { const e = await r.json().catch(() => ({})); estado(e.erro || 'Não consegui carregar.'); return; }
        const url = URL.createObjectURL(await r.blob());
        if (urls) urls.add(url);
        mostrar(url, true);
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
    campo.placeholder = 'Cole a chave aqui (começa com AQ. ou AIza)';
    campo.setAttribute('aria-label', 'Chave da API do Gemini');
    const botao = el('button', 'botao botao-primario', 'Salvar e começar');
    botao.type = 'submit';
    const estado = el('p', 'chave-estado');
    estado.setAttribute('role', 'status');
    caixa.append(
      el('p', 'chave-titulo', motivo || 'Falta só a chave da API do Gemini'),
      el('p', 'chave-texto', WEB
        ? 'Com ela a IA responde aqui: a conversa, o tutor do estudo, o professor de xadrez e as outras páginas. A chave fica cifrada neste navegador e só vai para o Google, dentro de cada pedido: ela não aparece mais, nem para você.'
        : 'Com ela o site funciona sozinho: conversa, vê as suas fotos, edita e cria imagens. A chave fica guardada neste aparelho (no config do gemini-code) e nunca volta para a página.'),
      link, campo, botao, estado,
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

  /** v0.105.0: na versão web a própria página fala com o Gemini. Enquanto a pessoa escreve, ela já abre a conexão (DNS,
   * TCP e TLS) com o endereço fixo do Gemini, para o envio não esperar por isso. Renova no máximo a cada 10 s (o
   * navegador fecha uma conexão parada); nada é enviado. No modo site quem fala com o Gemini é o servidor: não faz nada. */
  const GEMINI_HOST = 'https://generativelanguage.googleapis.com';
  const RENOVAR_PRECONEXAO_MS = 10000;
  let ultimaPreconexao = -Infinity;
  function preconectarGemini(agora = Date.now(), doc = typeof document === 'undefined' ? null : document) {
    if (!WEB || !doc || !doc.head || agora - ultimaPreconexao < RENOVAR_PRECONEXAO_MS) return false;
    ultimaPreconexao = agora;
    const velho = doc.head.querySelector('link[data-preconexao]');
    if (velho) velho.remove();
    const l = doc.createElement('link');
    l.rel = 'preconnect';
    l.href = GEMINI_HOST;
    l.crossOrigin = 'anonymous'; // o fetch da página vai sem cookies: a conexão aberta é a mesma que ele usa
    l.setAttribute('data-preconexao', '');
    doc.head.append(l);
    return true;
  }

  // v0.105.0: sem controles nem caracteres invisíveis (os títulos e as pesquisas vêm do Google)
  // eslint-disable-next-line no-control-regex
  const INVISIVEIS_FONTE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\u2066-\u2069\ufeff]/g;
  const semControlesInvisiveis = (t) => String(t).replace(INVISIVEIS_FONTE, '').trim();
  /** v0.105.0: as fontes da pesquisa no Google (o evento "fontes"): os links, conferidos de novo, e o que foi pesquisado
   * (cada pesquisa abre no Google, como ele pede que apareça junto da resposta). null quando não há nada que preste. */
  function caixaDeFontes(ev, doc = typeof document === 'undefined' ? null : document) {
    if (!doc || !ev || typeof ev !== 'object') return null;
    const fontes = (Array.isArray(ev.fontes) ? ev.fontes : []).slice(0, 10)
      .map((f) => (f && typeof f === 'object' ? { href: linkSeguro(typeof f.uri === 'string' ? f.uri : ''), titulo: typeof f.titulo === 'string' ? f.titulo.slice(0, 120) : '' } : null))
      .filter((f) => f && f.href.startsWith('https://'));
    const consultas = (Array.isArray(ev.consultas) ? ev.consultas : []).filter((q) => typeof q === 'string' && q.trim()).slice(0, 6);
    if (!fontes.length && !consultas.length) return null;
    const caixa = doc.createElement('div');
    caixa.className = 'fontes';
    if (fontes.length) {
      const t = doc.createElement('p');
      t.className = 'fontes-titulo';
      t.textContent = 'Fontes';
      const ol = doc.createElement('ol');
      for (const f of fontes) {
        const li = doc.createElement('li');
        const a = doc.createElement('a');
        a.href = f.href;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        a.textContent = semControlesInvisiveis(f.titulo) || hostDe(f.href);
        li.append(a);
        ol.append(li);
      }
      caixa.append(t, ol);
    }
    if (consultas.length) {
      const p = doc.createElement('p');
      p.className = 'fontes-pesquisas';
      p.append(doc.createTextNode('Pesquisado no Google: '));
      consultas.forEach((q, k) => {
        if (k) p.append(doc.createTextNode(' · '));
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

  /** v0.105.0: segundos para ler ("0,8 s", "12 s", "1 min 5 s"). '' para um número que não é um tempo. */
  function segundosParaLer(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
    if (ms < 10000) return `${(Math.round(ms / 100) / 10).toFixed(1).replace('.', ',')} s`;
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    const min = Math.floor(s / 60);
    return s % 60 ? `${min} min ${s % 60} s` : `${min} min`;
  }
  /** v0.105.0: o tempo medido de uma resposta, embaixo dela: quanto a primeira palavra demorou e quando ficou pronta
   * (marcas de performance.now() da página; o relógio é o do aparelho, nada vai para o servidor). '' quando não dá. */
  function tempoDaResposta({ inicio, primeira, fim } = {}) {
    const num = (x) => typeof x === 'number' && Number.isFinite(x);
    if (!num(inicio) || !num(fim) || fim < inicio) return '';
    const total = segundosParaLer(fim - inicio);
    if (!num(primeira) || primeira < inicio || primeira > fim) return `Pronta em ${total}`;
    return `1ª palavra em ${segundosParaLer(primeira - inicio)} · pronta em ${total}`;
  }

  // ---------------------------------------------------------------------------
  // v0.53.0: falar em voz alta (a síntese do próprio navegador), para o chat e para a página de voz
  // ---------------------------------------------------------------------------
  /** Texto para ler em voz alta: sem blocos de código, sem marcações, links viram "(link na tela)" e cada figurinha
   * vira o nome dela ("Oi!"), para a voz não soletrar a marca. */
  function paraFala(texto) {
    const B = bicho();
    return contasEmTexto(String(B ? B.figurinhasComoNome(texto) : texto))
      .replace(/```[\s\S]*?```/g, ' (o código está na tela) ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, ' (link na tela) ')
      .replace(/[*_#>|~]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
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
  const podeFalar = () => 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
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
   * v0.53.1: o que dizer quando o reconhecimento de voz falha, pelo código do navegador. "not-allowed" é o microfone
   * bloqueado; "service-not-allowed" NÃO é o microfone (o navegador não deixa usar o reconhecimento) — antes os dois
   * diziam "permita o microfone", e permitir não resolvia. @returns {{titulo, texto, grave}|null} (null = ignorar)
   */
  function mensagemDeErroDeVoz(codigo, { site } = {}) {
    let s = site;
    if (s === undefined) { try { s = location.host; } catch { s = ''; } }
    s = String(s || 'este site').slice(0, 60);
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

  /** Recusas do navegador em que ouvir pelo Termux:API (outro app, com a sua própria permissão) pode resolver. */
  const RECUSAS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'mic-sistema', 'mic-ausente', 'reconhecedor-recusou', 'language-not-supported']);
  const navegadorRecusou = (codigo) => RECUSAS.has(codigo);

  /** Lembra (nesta aba, para o chat e a esfera) que o microfone é o do Termux. Sem valor: só lê. */
  function micPeloAparelho(valor) {
    try {
      if (valor === undefined) return sessionStorage.getItem('gc-mic-aparelho') === '1';
      if (valor) sessionStorage.setItem('gc-mic-aparelho', '1'); else sessionStorage.removeItem('gc-mic-aparelho');
    } catch { /* sem armazenamento */ }
    return Boolean(valor);
  }

  /**
   * Ouvir pelo microfone do aparelho: o servidor roda o termux-speech-to-text (do Termux:API) e devolve só o texto.
   * `ouvir()` devolve { texto } | { cancelado: true } | { erro, motivo }; `cancelar()` para na hora.
   */
  function ouvinteDoAparelho(api) {
    let ctrl = null;
    return {
      get ouvindo() { return Boolean(ctrl); },
      async ouvir() {
        if (ctrl) return { cancelado: true };
        const meu = new AbortController();
        ctrl = meu;
        try {
          const r = await api('/api/ouvir', {}, { signal: meu.signal });
          let d = {};
          try { d = await r.json(); } catch { /* sem JSON */ }
          if (meu.signal.aborted || d.cancelado) return { cancelado: true };
          if (!r.ok) return { erro: String(d.erro || `o servidor respondeu ${r.status}`).slice(0, 500), motivo: String(d.motivo || '') };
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

  window.GeminiSite = Object.freeze({
    lerToken, registrarApp, criarApi, abertura: ABERTURA, eventos, analisarMarkdown, montarMarkdown, copiarTexto, linkSeguro,
    tamanhoLegivel, tipoDoArquivo, enviarArquivo, cartaoMidia, telaCheia, pedirTelaCheia, sairDaTelaCheia, mostrarQuadro,
    MAX_ENVIO, cartaoChave, seloDoFim, segundosParaLer, tempoDaResposta, preconectarGemini, contaParaTexto, caixaDeFontes, figurinha, porFigurinhas, textoComFigurinhas,
    paraFala, frases, podeFalar, falar, pararFala, mensagemDeErroDeVoz,
    codigoDoErroDeMicrofone, pedirMicrofone, navegadorRecusou, micPeloAparelho, ouvinteDoAparelho,
    cartaoAbrir, enderecoDeAbrir, VISTAS_HOLOGRAMA, abrirDialogo, dicaDoValor, resumoDoSegredo, textoSobre,
    avisoDoServidor, comandoDaPagina, SEM_SERVIDOR, FALTA_CHAVE, enderecoCom, modo: WEB ? 'web' : 'site', abrirAbaDoEndereco,
  });
})();
