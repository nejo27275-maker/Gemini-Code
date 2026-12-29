/* formula-nucleo.js (v0.107.0) — as contas que a IA escreve em LaTeX ($x^2$, $$\frac{a}{b}$$, \(...\), \[...\]). Antes elas
 * apareciam cruas na tela ("$$x = \frac{-b \pm ..."). Um arquivo só faz tudo:
 *  - acha a conta no texto (delimitada, blocoDeConta) sem confundir com dinheiro ("de R$ 10 para R$ 25", "US$ 5") nem com
 *    variável de terminal ("$HOME e $PATH"), e troca as contas de um texto sem mexer no que é código (trocar);
 *  - lê o LaTeX (ler): só uma lista fixa de comandos e ambientes. O que não está na lista aparece como foi escrito, uma
 *    conta pela metade (a resposta chegando) fecha sozinha e nada dá erro: um texto hostil vira, no máximo, letras;
 *  - desenha (montar): MathML montado com createElementNS (nunca innerHTML), que o navegador arruma sozinho. A raiz e os
 *    parênteses que crescem são desenhados aqui (SVG de caminhos fixos): celular não tem fonte de matemática, e sem ela
 *    o navegador deixava a raiz do tamanho de uma letra. Uma conta comprida quebra a linha antes de um "=" ou de um "+";
 *  - em texto corrido (paraTexto: "x = (−b ± √(b² − 4ac))/(2a)"), para copiar, o terminal e o widget;
 *  - para ouvir (paraFala: "x igual a menos b mais ou menos raiz quadrada de..."), a voz e o leitor de tela.
 * O mesmo arquivo roda nas páginas, na versão web e no Node. A aparência está em escrita.css. */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.FormulaNucleo = api;
})(globalThis, function () {
  'use strict';

  const MAX_TEX = 6000; // uma conta
  const MAX_LINHA = 1200; // uma conta no meio da frase ($...$)
  const MAX_NOS = 3000;
  const MAX_PROF = 24;
  const MAX_LINHAS = 60; // de uma matriz ou de um passo a passo
  const MAX_COLUNAS = 20;

  const tabela = (o) => Object.freeze(Object.assign(Object.create(null), o));
  const tem = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
  /** Um valor de fora como texto: um texto, ou um número finito; qualquer outra coisa vira ''. */
  function comoTexto(v) {
    if (typeof v === 'string') return v;
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    return '';
  }
  // eslint-disable-next-line no-control-regex
  const CONTROLES = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

  // ---------------------------------------------------------------------------
  // A lista fixa do que a conta pode ter
  // ---------------------------------------------------------------------------
  const GREGAS = tabela({
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ',
    iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', varpi: 'π', rho: 'ρ', varrho: 'ρ',
    sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', micro: 'μ',
  });
  const GREGAS_MAIUSCULAS = tabela({
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    varGamma: 'Γ', varDelta: 'Δ', varOmega: 'Ω', ohm: 'Ω',
  });
  // o sinal e o jeito dele: bin (entre dois termos), rel (compara: respira mais), abre, fecha, sep, ord (uma letra)
  const SINAIS = tabela({
    pm: ['±', 'bin'], mp: ['∓', 'bin'], times: ['×', 'bin'], div: ['÷', 'bin'], cdot: ['·', 'bin'], ast: ['∗', 'bin'], star: ['⋆', 'bin'],
    circ: ['∘', 'bin'], bullet: ['•', 'bin'], oplus: ['⊕', 'bin'], ominus: ['⊖', 'bin'], otimes: ['⊗', 'bin'], odot: ['⊙', 'bin'],
    cap: ['∩', 'bin'], cup: ['∪', 'bin'], setminus: ['∖', 'bin'], smallsetminus: ['∖', 'bin'], wedge: ['∧', 'bin'], land: ['∧', 'bin'],
    vee: ['∨', 'bin'], lor: ['∨', 'bin'], sqcup: ['⊔', 'bin'], sqcap: ['⊓', 'bin'], dagger: ['†', 'ord'], ddagger: ['‡', 'ord'],
    leq: ['≤', 'rel'], le: ['≤', 'rel'], leqslant: ['≤', 'rel'], geq: ['≥', 'rel'], ge: ['≥', 'rel'], geqslant: ['≥', 'rel'],
    neq: ['≠', 'rel'], ne: ['≠', 'rel'], lt: ['<', 'rel'], gt: ['>', 'rel'], approx: ['≈', 'rel'], equiv: ['≡', 'rel'], sim: ['∼', 'rel'], simeq: ['≃', 'rel'],
    cong: ['≅', 'rel'], propto: ['∝', 'rel'], ll: ['≪', 'rel'], gg: ['≫', 'rel'], doteq: ['≐', 'rel'], triangleq: ['≜', 'rel'], coloneqq: ['≔', 'rel'],
    in: ['∈', 'rel'], notin: ['∉', 'rel'], ni: ['∋', 'rel'], subset: ['⊂', 'rel'], supset: ['⊃', 'rel'], subseteq: ['⊆', 'rel'],
    supseteq: ['⊇', 'rel'], nsubseteq: ['⊈', 'rel'], subsetneq: ['⊊', 'rel'], perp: ['⊥', 'rel'], parallel: ['∥', 'rel'], nparallel: ['∦', 'rel'],
    mid: ['|', 'rel'], nmid: ['∤', 'rel'], models: ['⊨', 'rel'], vdash: ['⊢', 'rel'], asymp: ['≍', 'rel'],
    to: ['→', 'rel'], rightarrow: ['→', 'rel'], longrightarrow: ['→', 'rel'], leftarrow: ['←', 'rel'], gets: ['←', 'rel'], longleftarrow: ['←', 'rel'],
    leftrightarrow: ['↔', 'rel'], longleftrightarrow: ['↔', 'rel'], Rightarrow: ['⇒', 'rel'], Longrightarrow: ['⇒', 'rel'], implies: ['⇒', 'rel'],
    Leftarrow: ['⇐', 'rel'], Longleftarrow: ['⇐', 'rel'], impliedby: ['⇐', 'rel'], Leftrightarrow: ['⇔', 'rel'], Longleftrightarrow: ['⇔', 'rel'], iff: ['⇔', 'rel'],
    mapsto: ['↦', 'rel'], longmapsto: ['↦', 'rel'], hookrightarrow: ['↪', 'rel'], rightleftharpoons: ['⇌', 'rel'], leftrightharpoons: ['⇋', 'rel'],
    uparrow: ['↑', 'ord'], downarrow: ['↓', 'ord'], updownarrow: ['↕', 'ord'], Uparrow: ['⇑', 'ord'], Downarrow: ['⇓', 'ord'],
    nearrow: ['↗', 'rel'], searrow: ['↘', 'rel'], swarrow: ['↙', 'rel'], nwarrow: ['↖', 'rel'],
    forall: ['∀', 'ord'], exists: ['∃', 'ord'], nexists: ['∄', 'ord'], neg: ['¬', 'ord'], lnot: ['¬', 'ord'], emptyset: ['∅', 'ord'], varnothing: ['∅', 'ord'],
    infty: ['∞', 'ord'], partial: ['∂', 'ord'], nabla: ['∇', 'ord'], angle: ['∠', 'ord'], measuredangle: ['∠', 'ord'], triangle: ['△', 'ord'],
    square: ['□', 'ord'], Box: ['□', 'ord'], blacksquare: ['■', 'ord'], degree: ['°', 'ord'], therefore: ['∴', 'rel'], because: ['∵', 'rel'],
    ldots: ['…', 'ord'], dots: ['…', 'ord'], dotsc: ['…', 'ord'], dotso: ['…', 'ord'], cdots: ['⋯', 'ord'], dotsb: ['⋯', 'ord'], dotsm: ['⋯', 'ord'], dotsi: ['⋯', 'ord'],
    vdots: ['⋮', 'ord'], ddots: ['⋱', 'ord'], prime: ['′', 'ord'], hbar: ['ℏ', 'ord'], ell: ['ℓ', 'ord'], Re: ['ℜ', 'ord'], Im: ['ℑ', 'ord'], aleph: ['ℵ', 'ord'],
    checkmark: ['✓', 'ord'], surd: ['√', 'ord'], top: ['⊤', 'ord'], bot: ['⊥', 'ord'], imath: ['ı', 'ord'], jmath: ['ȷ', 'ord'],
    pounds: ['£', 'ord'], euro: ['€', 'ord'], copyright: ['©', 'ord'], S: ['§', 'ord'], celsius: ['°C', 'ord'], percent: ['%', 'ord'],
    langle: ['⟨', 'abre'], rangle: ['⟩', 'fecha'], lfloor: ['⌊', 'abre'], rfloor: ['⌋', 'fecha'], lceil: ['⌈', 'abre'], rceil: ['⌉', 'fecha'],
    lbrace: ['{', 'abre'], rbrace: ['}', 'fecha'], lbrack: ['[', 'abre'], rbrack: [']', 'fecha'], lparen: ['(', 'abre'], rparen: [')', 'fecha'],
    lvert: ['|', 'abre'], rvert: ['|', 'fecha'], vert: ['|', 'ord'], lVert: ['‖', 'abre'], rVert: ['‖', 'fecha'], Vert: ['‖', 'ord'],
    colon: [':', 'sep'], textbackslash: ['\\', 'ord'], textdegree: ['°', 'ord'], textasciitilde: ['~', 'ord'],
  });
  // [o sinal, com os limites em cima e embaixo]
  const GRANDES = tabela({
    sum: ['∑', true], prod: ['∏', true], coprod: ['∐', true], bigcup: ['⋃', true], bigcap: ['⋂', true], bigvee: ['⋁', true], bigwedge: ['⋀', true],
    bigoplus: ['⊕', true], bigotimes: ['⊗', true], int: ['∫', false], iint: ['∬', false], iiint: ['∭', false], oint: ['∮', false], smallint: ['∫', false],
  });
  // o nome que aparece e se os limites vão embaixo (lim, max...). As do babel em português (\sen, \tg) também
  const FUNCOES = tabela({
    sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc', arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan', sinh: 'sinh', cosh: 'cosh',
    tanh: 'tanh', coth: 'coth', log: 'log', ln: 'ln', lg: 'lg', exp: 'exp', dim: 'dim', ker: 'ker', hom: 'hom', arg: 'arg', deg: 'deg',
    sen: 'sen', tg: 'tg', cotg: 'cotg', cossec: 'cossec', arcsen: 'arcsen', arctg: 'arctg', senh: 'senh', tgh: 'tgh', mdc: 'mdc', mmc: 'mmc',
    lim: 'lim', max: 'max', min: 'min', sup: 'sup', inf: 'inf', det: 'det', gcd: 'gcd', lcm: 'lcm', Pr: 'Pr', limsup: 'lim sup', liminf: 'lim inf', argmax: 'arg max', argmin: 'arg min',
  });
  const COM_LIMITE = new Set(['lim', 'max', 'min', 'sup', 'inf', 'lim sup', 'lim inf', 'arg max', 'arg min', 'det', 'Pr']);
  const ACENTOS = tabela({
    hat: '^', widehat: '^', tilde: '~', widetilde: '~', dot: '˙', ddot: '¨', dddot: '⃛', vec: '→', overrightarrow: '→', overleftarrow: '←', overleftrightarrow: '↔',
    acute: '´', grave: '`', check: 'ˇ', breve: '˘', mathring: '˚',
  });
  const ESPACOS = tabela({ quad: 1, qquad: 2, enspace: 0.5, thinspace: 0.17, medspace: 0.22, thickspace: 0.28, space: 0.25, nobreakspace: 0.25 });
  // comandos que não aparecem (só mudam o tamanho, a numeração...) e quantos argumentos levam embora
  const SEM_DESENHO = tabela({
    displaystyle: 0, textstyle: 0, scriptstyle: 0, scriptscriptstyle: 0, limits: 0, nolimits: 0, nonumber: 0, notag: 0, hline: 0, hfill: 0, allowbreak: 0, nobreak: 0,
    centering: 0, normalsize: 0, small: 0, large: 0, Large: 0, big: 0, Big: 0, bigg: 0, Bigg: 0, label: 1, require: 1, color: 1, hspace: 1, vspace: 1, cline: 1, middle: 0,
    mathstrut: 0, strut: 0, mathop: 0, mathbin: 0, mathrel: 0, mathord: 0, mathopen: 0, mathclose: 0, mathinner: 0, mathpunct: 0, qedhere: 0,
  });
  const DUPLAS = tabela({ C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' });
  const CURSIVAS = tabela({ B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ' });
  const NEGADOS = tabela({ '=': '≠', '∈': '∉', '⊂': '⊄', '⊆': '⊈', '<': '≮', '>': '≯', '≡': '≢', '∃': '∄', '∼': '≁', '≈': '≉', '≤': '≰', '≥': '≱', '|': '∤', '→': '↛', '⇒': '⇏' });
  // ambiente: o jeito e o que abre e fecha
  const AMBIENTES = tabela({
    matrix: ['matriz', '', ''], smallmatrix: ['matriz', '', ''], pmatrix: ['matriz', '(', ')'], bmatrix: ['matriz', '[', ']'], Bmatrix: ['matriz', '{', '}'],
    vmatrix: ['matriz', '|', '|'], Vmatrix: ['matriz', '‖', '‖'], cases: ['casos', '{', ''], dcases: ['casos', '{', ''], rcases: ['casos', '', '}'],
    array: ['matriz', '', ''], tabular: ['matriz', '', ''], aligned: ['passos', '', ''], align: ['passos', '', ''], alignat: ['passos', '', ''], alignedat: ['passos', '', ''], split: ['passos', '', ''],
    eqnarray: ['passos', '', ''], flalign: ['passos', '', ''], gather: ['centro', '', ''], gathered: ['centro', '', ''], multline: ['centro', '', ''], equation: ['centro', '', ''], displaymath: ['centro', '', ''], math: ['centro', '', ''],
  });
  const PARES = tabela({ '(': ')', '[': ']', '{': '}', '|': '|', '‖': '‖', '⟨': '⟩', '⌊': '⌋', '⌈': '⌉' });

  // ---------------------------------------------------------------------------
  // Ler: LaTeX -> uma árvore de nós conhecidos
  // ---------------------------------------------------------------------------
  const grupo = (f) => ({ t: 'grupo', f });
  const VOGAL = /[aeiouáéíóúâêôãõà]/i;
  /** Uma palavra de verdade (velocidade, distância) escrita sem \text, e não um produto de letras (mgh, ABCD). */
  const ehPalavra = (w) => w.length >= 4 && VOGAL.test(w) && w.slice(1) === w.slice(1).toLowerCase();

  /**
   * Lê uma conta. Nunca dá erro. `parcial`: a resposta ainda está chegando (um comando cortado no fim, "\fra", espera).
   * @returns {{ t: 'grupo', f: object[] }}
   */
  function ler(tex, { parcial = false } = {}) {
    let s = comoTexto(tex).replace(CONTROLES, ' ').slice(0, MAX_TEX);
    if (parcial) s = s.replace(/\\[a-zA-Z]{0,30}$/, '');
    let i = 0;
    let nos = 0;
    let prof = 0;
    let fins = []; // o que termina a lista que está sendo lida (a de dentro e as de fora)
    let estilo = { reto: false, negrito: false };

    const letra = (c) => c !== undefined && /[a-zA-Z]/.test(c);
    const comeca = (cmd) => s.startsWith(cmd, i) && !letra(s[i + cmd.length]);
    const pular = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    const novo = (t, resto) => { nos++; return { t, ...resto }; };
    const FIM = {
      chave: () => s[i] === '}',
      colchete: () => s[i] === ']',
      direita: () => comeca('\\right') || (s[i] === '\\' && /^\\(?:big|Big|bigg|Bigg)r?\s*(?:[)\]]|\\[}]|\\r(?:angle|brace|floor|ceil|vert|Vert)\b)/.test(s.slice(i, i + 24))),
      celula: () => s[i] === '&' || (s[i] === '\\' && s[i + 1] === '\\') || comeca('\\end') || comeca('\\cr') || comeca('\\tabularnewline'),
    };
    /** Lê com outros terminadores (e, se pedido, outro estilo) e volta aos de antes. */
    function com(novosFins, fn, novoEstilo = null) {
      const antes = fins;
      const estiloAntes = estilo;
      fins = novosFins;
      if (novoEstilo) estilo = { ...estilo, ...novoEstilo };
      try { return fn(); } finally { fins = antes; estilo = estiloAntes; }
    }
    /** O texto cru entre chaves (o de \text), com as chaves de dentro casadas. */
    function cru() {
      pular();
      if (s[i] !== '{') { const c = s[i] || ''; i++; return c; }
      let fundo = 0;
      const ini = i + 1;
      for (; i < s.length; i++) {
        if (s[i] === '\\') { i++; continue; }
        if (s[i] === '{') fundo++;
        else if (s[i] === '}' && --fundo === 0) break;
      }
      const v = s.slice(ini, Math.min(i, s.length));
      i++;
      return v;
    }
    const textoLimpo = (v) => v.replace(/\\([%$#&_{} ,])/g, (_, c) => (c === ',' ? ' ' : c)).replace(/\\(?:text|mathrm|textrm|mbox)\b/g, '').replace(/[{}$]/g, '').replace(/~/g, ' ').replace(/\s+/g, ' ');
    function opcional() {
      pular();
      if (s[i] !== '[') return null;
      i++;
      const l = com([FIM.colchete], lista);
      if (s[i] === ']') i++;
      return l;
    }

    function lista() {
      let f = [];
      if (prof >= MAX_PROF) { // fundo demais: o resto deste grupo vira letras
        const ini = i;
        while (i < s.length && !fins.some((x) => x())) i++;
        return grupo([novo('txt', { v: s.slice(ini, i) })]);
      }
      prof++;
      while (i < s.length) {
        pular();
        if (i >= s.length || fins.some((x) => x())) break;
        if (nos > MAX_NOS) { f.push({ t: 'txt', v: '…' }); i = s.length; break; }
        const antes = i;
        const meio = /^\\(over|atop|choose)(?![a-zA-Z])/.exec(s.slice(i, i + 12));
        if (meio) { // {a \over b}: o que já veio em cima, o que falta embaixo
          i += meio[0].length;
          const n = grupo(f);
          const d = lista();
          const fr = novo('frac', { n, d, sem: meio[1] !== 'over' });
          f = [meio[1] === 'choose' ? novo('cerca', { a: '(', f: grupo([fr]), z: ')' }) : fr];
          break;
        }
        const a = atomo();
        if (a) f.push(comExpoentes(a));
        if (i === antes) i++; // nunca fica parado no mesmo lugar
      }
      prof--;
      return grupo(f);
    }

    function numero() {
      const m = /^[0-9]+(?:(?:[.,]|\{[.,]\})[0-9]+)*/.exec(s.slice(i, i + 80))[0]; // 1.250,75 e 28{,}3
      i += m.length;
      return novo('num', { v: m.replace(/[{}]/g, ''), ...(estilo.negrito ? { negrito: true } : {}) });
    }
    function letras() {
      const w = /^\p{L}+/u.exec(s.slice(i, i + 80));
      if (!w) return null;
      const estranha = /[^a-zA-Z\u0370-\u03ff]/.test(w[0]) && w[0].length >= 3; // "área": letra com acento é palavra
      const depois = /^ +(\p{L}+)/u.exec(s.slice(i + w[0].length, i + w[0].length + 60));
      if (ehPalavra(w[0]) || estranha || (w[0].length >= 2 && depois && ehPalavra(depois[1]))) {
        let v = w[0];
        i += v.length;
        for (;;) { // "taxa de juros": as palavras seguintes, com o espaço
          const m = /^ +(\p{L}+)/u.exec(s.slice(i, i + 60));
          if (!m || !(m[1].length > 1 || /^[aeo]$/.test(m[1])) || v.length > 200) break;
          v += ` ${m[1]}`;
          i += m[0].length;
        }
        return novo('palavra', { v, ...estilo });
      }
      const c = String.fromCodePoint(s.codePointAt(i));
      i += c.length;
      return novo('id', { v: c, ...estilo });
    }

    function atomo() {
      const c = s[i];
      if (c === '{') {
        i++;
        const l = com([FIM.chave], lista);
        if (s[i] === '}') i++;
        return l;
      }
      if (c === '\\') return comando();
      if (c === '}' || c === '&') { i++; return null; }
      if (c === '~') { i++; return novo('esp', { v: 0.25 }); }
      if (c === '^' || c === '_') return grupo([]); // sem base: o expoente gruda no vazio
      if (/[0-9]/.test(c)) return numero();
      if (/\p{L}/u.test(String.fromCodePoint(s.codePointAt(i)))) { const l = letras(); if (l) return l; }
      i++;
      if (c === '-' || c === '−' || c === '–') return novo('op', { v: '−', c: 'bin' });
      if (c === '+' || c === '±' || c === '×' || c === '÷' || c === '·' || c === '∩' || c === '∪') return novo('op', { v: c, c: 'bin' });
      if (c === '*') return novo('op', { v: '∗', c: 'bin' });
      if (c === '/') return novo('op', { v: '/', c: 'barra' });
      if ('=<>≤≥≠≈≡→⇒⇔∈∉⊂'.includes(c)) return novo('op', { v: c, c: 'rel' });
      if (c === ':') return novo('op', { v: s[i] === '=' ? (i++, '≔') : ':', c: 'rel' });
      if (c === '(' || c === '[') return novo('op', { v: c, c: 'abre' });
      if (c === ')' || c === ']') return novo('op', { v: c, c: 'fecha' });
      if (c === ',' || c === ';') return novo('op', { v: c, c: 'sep' });
      if (c === "'" || c === '’') { i--; return grupo([]); }
      const inteiro = String.fromCodePoint(s.codePointAt(i - 1)); // um emoji ou um sinal fora do plano básico
      i += inteiro.length - 1;
      return novo('op', { v: inteiro, c: 'ord' });
    }

    /** O argumento de um comando: o grupo, um comando ou uma letra só (\frac12). `solto`: "10^23" e "10^-3" valem inteiros. */
    function argumento(solto = false) {
      pular();
      if (i >= s.length) return grupo([]);
      const c = s[i];
      if (c === '}' || c === '&' || c === '^' || c === '_' || fins.some((x) => x())) return grupo([]);
      if (solto) {
        const m = /^[-−+]?[0-9]+/.exec(s.slice(i, i + 40));
        if (m) {
          i += m[0].length;
          const n = novo('num', { v: m[0].replace(/^[-−+]/, '') });
          return /^[-−+]/.test(m[0]) ? grupo([novo('op', { v: m[0][0] === '+' ? '+' : '−', c: 'bin' }), n]) : grupo([n]);
        }
      } else if (/[0-9]/.test(c)) { i++; return grupo([novo('num', { v: c })]); }
      if (letra(c)) { i++; return grupo([novo('id', { v: c, ...estilo })]); }
      const antes = i;
      const a = atomo();
      if (i === antes) i++;
      return a ? (a.t === 'grupo' ? a : grupo([a])) : grupo([]);
    }

    function comExpoentes(base) {
      let sub = null;
      let sup = null;
      let linhas = 0;
      let lim = null;
      const juntar = (a, b) => (a ? grupo([...a.f, ...b.f]) : b);
      for (;;) {
        pular();
        const c = s[i];
        if (c === '^') { i++; sup = juntar(sup, argumento(true)); continue; }
        if (c === '_') { i++; sub = juntar(sub, argumento(true)); continue; }
        if (c === "'" || c === '’') { i++; linhas++; continue; }
        if (comeca('\\limits')) { i += 7; lim = true; continue; }
        if (comeca('\\nolimits')) { i += 9; lim = false; continue; }
        break;
      }
      if (linhas) sup = juntar(grupo([novo('op', { v: '′'.repeat(Math.min(linhas, 4)), c: 'ord' })]), sup || grupo([]));
      if (!sub && !sup) return base;
      const comLim = lim !== null ? lim : Boolean((base.t === 'grande' || base.t === 'fun') && base.lim) || (base.t === 'cx' && base.chave === true);
      return novo('scr', { b: base, sub, sup, lim: comLim, sempre: lim === true || base.t === 'cx' });
    }

    /** O que vem depois de \left, \right, \big: um sinal de abrir ou fechar ('' = o ponto, nada). */
    function delimitador() {
      pular();
      const c = s[i];
      if (c === undefined) return '';
      if (c === '\\') {
        i++;
        const m = /^[a-zA-Z]+/.exec(s.slice(i, i + 24));
        if (!m) { const d = s[i++]; return d === '|' ? '‖' : d === '{' || d === '}' ? d : ''; }
        i += m[0].length;
        return tem(SINAIS, m[0]) ? SINAIS[m[0]][0] : '';
      }
      i++;
      if (c === '.') return '';
      return c === '<' ? '⟨' : c === '>' ? '⟩' : c;
    }

    /** \begin{...}: as linhas (separadas por \\) e as colunas (por &). */
    function ambiente() {
      const nome = cru().trim().replace(/\*$/, '');
      const [jeito, a, z] = tem(AMBIENTES, nome) ? AMBIENTES[nome] : ['centro', '', ''];
      let colunas = '';
      if (nome === 'array' || nome === 'tabular') { opcional(); colunas = cru().replace(/[^lcr]/g, '').slice(0, MAX_COLUNAS); } else if (nome === 'alignat' || nome === 'alignedat') cru();
      const linhas = [];
      let linha = [];
      // \hline antes de uma linha: o risco da conta armada (48 + 27, risco, 75). v0.110.0: ele sumia
      const risco = () => { const m = /^\s*\\hline(?![a-zA-Z])/.exec(s.slice(i, i + 40)); if (m) { i += m[0].length; if (linhas.length) linha.risco = true; } };
      while (i < s.length) {
        if (!linha.length) risco();
        const c = com([FIM.celula], lista);
        if (linha.length < MAX_COLUNAS) linha.push(c);
        if (i >= s.length) break;
        if (s[i] === '&') { i++; continue; }
        if (comeca('\\end')) { i += 4; cru(); break; }
        // \\ (com o espaço opcional, "\\[4pt]") ou \cr
        i += comeca('\\cr') ? 3 : comeca('\\tabularnewline') ? 15 : 2;
        const esp = /^\*?\s*\[\s*-?[\d.]+\s*(?:pt|em|ex|mm|cm|px|in)\s*\]/.exec(s.slice(i, i + 24));
        if (esp) i += esp[0].length;
        if (linhas.length < MAX_LINHAS) linhas.push(linha);
        linha = [];
      }
      if (linha.some((c) => c.f.length) || !linhas.length) linhas.push(linha);
      return novo('tab', { jeito, linhas, a, z, colunas });
    }

    /** \ce{2H2 + O2 -> 2H2O}: a química do pacote mhchem (o básico: índices, cargas, setas e o estado). */
    function quimica(v) {
      const f = [];
      const SETAS = tabela({ '->': '→', '<-': '←', '<->': '↔', '<=>': '⇌', '=>': '⇒' });
      let depoisDeLetra = false;
      let k = 0;
      while (k < v.length && nos < MAX_NOS) {
        const r = v.slice(k, k + 60);
        let m;
        if ((m = /^\s*(<=>|<->|->|<-|=>)\s*/.exec(r))) { f.push(novo('op', { v: SETAS[m[1]], c: 'rel' })); depoisDeLetra = false; } else if ((m = /^\s+\+\s+/.exec(r))) { f.push(novo('op', { v: '+', c: 'bin' })); depoisDeLetra = false; } else if ((m = /^\s+/.exec(r))) { f.push(novo('esp', { v: 0.17 })); depoisDeLetra = false; } else if ((m = /^(?:\^\{([^{}]{1,12})\}|\^([0-9]*[+-]))/.exec(r)) || (depoisDeLetra && (m = /^([+-])(?=\s|$|\))/.exec(r)))) {
          const carga = novo('txt', { v: (m[1] || m[2] || '').replace(/-/g, '−') });
          const b = f.pop() || grupo([]);
          f.push(b.t === 'scr' && !b.sup ? { ...b, sup: grupo([carga]) } : novo('scr', { b, sub: null, sup: grupo([carga]), lim: false }));
        } else if (depoisDeLetra && (m = /^_?\{?([0-9]+|[a-z])\}?/.exec(r)) && (/^[_0-9]/.test(r))) {
          f.push(novo('scr', { b: f.pop() || grupo([]), sub: grupo([novo('num', { v: m[1] })]), sup: null, lim: false }));
        } else if ((m = /^\((?:aq|s|l|g|ℓ)\)/.exec(r))) { f.push(novo('txt', { v: m[0] })); depoisDeLetra = false; } else if ((m = /^[0-9]+(?:[.,/][0-9]+)?/.exec(r))) { f.push(novo('num', { v: m[0] })); depoisDeLetra = false; } else if ((m = /^[A-Z][a-z]?/.exec(r)) || (m = /^[)\]]/.exec(r))) { f.push(novo('id', { v: m[0], reto: true, negrito: false })); depoisDeLetra = true; } else { m = [String.fromCodePoint(r.codePointAt(0))]; if (!/[{}\\$]/.test(m[0])) f.push(novo('id', { v: m[0], reto: true, negrito: false })); depoisDeLetra = false; }
        k += m[0].length;
      }
      return grupo(f);
    }

    function comando() {
      i++; // a barra
      const m = /^[a-zA-Z]+/.exec(s.slice(i, i + 40));
      if (!m) {
        const c = s[i];
        if (c === undefined) return null;
        i++;
        if (c === '\\') return novo('quebra', {});
        if (c === ',' || c === ':' || c === '>' || c === ';' || c === ' ' || c === '\n') return novo('esp', { v: c === ',' ? 0.17 : c === ';' ? 0.28 : 0.22 });
        if (c === '{') return novo('op', { v: '{', c: 'abre' });
        if (c === '}') return novo('op', { v: '}', c: 'fecha' });
        if (c === '|') return novo('op', { v: '‖', c: 'ord' });
        if (c === '$') return novo('txt', { v: /^[ \d]/.test(s.slice(i, i + 1)) ? '$ ' : '$' });
        if ('%#&_'.includes(c)) return novo('txt', { v: c });
        return null; // \! \( \) \[ \] \/ ...
      }
      const nome = m[0];
      i += nome.length;
      if (tem(GREGAS, nome)) return novo('id', { v: GREGAS[nome], reto: false, negrito: estilo.negrito });
      if (tem(GREGAS_MAIUSCULAS, nome)) return novo('id', { v: GREGAS_MAIUSCULAS[nome], reto: true, negrito: estilo.negrito });
      if (tem(SINAIS, nome)) return novo('op', { v: SINAIS[nome][0], c: SINAIS[nome][1] });
      if (tem(GRANDES, nome)) return novo('grande', { v: GRANDES[nome][0], lim: GRANDES[nome][1] });
      if (tem(FUNCOES, nome)) return novo('fun', { v: FUNCOES[nome], lim: COM_LIMITE.has(FUNCOES[nome]) });
      if (tem(ESPACOS, nome)) return novo('esp', { v: ESPACOS[nome] });
      if (tem(ACENTOS, nome)) return novo('ac', { b: argumento(), v: ACENTOS[nome] });
      switch (nome) {
        case 'frac': case 'dfrac': case 'tfrac': case 'cfrac': case 'nicefrac': case 'sfrac': {
          const n = argumento();
          return novo('frac', { n, d: argumento(), sem: false, tam: nome === 'dfrac' || nome === 'cfrac' ? 'grande' : nome === 'tfrac' ? 'pequena' : '' });
        }
        case 'binom': case 'dbinom': case 'tbinom': {
          const n = argumento();
          return novo('cerca', { a: '(', f: grupo([novo('frac', { n, d: argumento(), sem: true })]), z: ')', binomio: true });
        }
        case 'sqrt': { const ind = opcional(); return novo('raiz', { i: ind && ind.f.length ? ind : null, r: argumento() }); }
        case 'text': case 'textrm': case 'textnormal': case 'mbox': case 'hbox': case 'textsf': case 'texttt': case 'textup': return novo('txt', { v: textoLimpo(cru()) });
        case 'textbf': return novo('txt', { v: textoLimpo(cru()), negrito: true });
        case 'textit': case 'emph': return novo('txt', { v: textoLimpo(cru()), italico: true });
        case 'operatorname': {
          let lim = false;
          if (s[i] === '*') { i++; lim = true; }
          return novo('fun', { v: textoLimpo(cru()).trim(), lim });
        }
        case 'mathrm': case 'rm': case 'mathsf': case 'mathtt': case 'mathnormal': case 'mathit': {
          const reto = nome !== 'mathit' && nome !== 'mathnormal';
          pular();
          // \mathrm{sen} x e \mathrm{km/h}: só letras é um nome; o resto é lido como conta, com as letras retas
          const so = reto && /^\{\s*([a-zA-ZÀ-ÿ]{2,20})\s*\}/.exec(s.slice(i, i + 30));
          if (so) { i += so[0].length; return tem(FUNCOES, so[1]) ? novo('fun', { v: so[1], lim: COM_LIMITE.has(so[1]) }) : novo('txt', { v: so[1] }); }
          return com(fins, () => argumento(), { reto });
        }
        case 'mathbf': case 'bf': case 'boldsymbol': case 'bm': case 'pmb': case 'mathbfit':
          return com(fins, () => argumento(), { negrito: true, reto: nome === 'mathbf' || nome === 'bf' });
        case 'mathbb': case 'Bbb': case 'mathcal': case 'mathscr': case 'mathfrak': {
          const v = cru().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
          const t = nome === 'mathbb' || nome === 'Bbb' ? DUPLAS : nome === 'mathfrak' ? tabela({}) : CURSIVAS;
          return grupo(Array.from(v).map((c) => novo('id', { v: tem(t, c) ? t[c] : c, reto: tem(t, c) || t === DUPLAS, negrito: t === DUPLAS && !tem(t, c) })));
        }
        case 'overline': case 'bar': return novo('cx', { jeito: 'sobre', b: argumento() });
        case 'underline': case 'underbar': return novo('cx', { jeito: 'sob', b: argumento() });
        case 'overbrace': return novo('cx', { jeito: 'sobre', chave: true, b: argumento() });
        case 'underbrace': return novo('cx', { jeito: 'sob', chave: true, b: argumento() });
        case 'boxed': case 'fbox': case 'framebox': return novo('cx', { jeito: 'caixa', b: nome === 'boxed' ? argumento() : grupo([novo('txt', { v: textoLimpo(cru()) })]) });
        case 'cancel': case 'bcancel': case 'xcancel': case 'sout': return novo('cx', { jeito: 'risco', b: argumento() });
        case 'phantom': case 'hphantom': case 'vphantom': argumento(); return null;
        case 'overset': case 'stackrel': { const cima = argumento(); return novo('pilha', { b: argumento(), cima, baixo: null }); }
        case 'underset': { const baixo = argumento(); return novo('pilha', { b: argumento(), cima: null, baixo }); }
        case 'xrightarrow': case 'xleftarrow': case 'xRightarrow': case 'xrightleftharpoons': {
          const baixo = opcional();
          const v = nome === 'xleftarrow' ? '←' : nome === 'xRightarrow' ? '⇒' : nome === 'xrightleftharpoons' ? '⇌' : '→';
          return novo('pilha', { b: grupo([novo('op', { v, c: 'rel' })]), cima: argumento(), baixo, seta: true });
        }
        case 'left': case 'bigl': case 'Bigl': case 'biggl': case 'Biggl': case 'big': case 'Big': case 'bigg': case 'Bigg': {
          const antes = i;
          const a = delimitador();
          // \Big( ... \Big) sem o "l" e o "r": só vale como par quando abre
          if (nome !== 'left' && !tem(PARES, a)) { i = antes; return null; }
          const f = com([FIM.direita, ...fins], lista);
          let z = '';
          const fecha = /^\\(?:right|bigr|Bigr|biggr|Biggr|big|Big|bigg|Bigg)(?![a-zA-Z])/.exec(s.slice(i, i + 10));
          if (fecha && FIM.direita()) { i += fecha[0].length; z = delimitador(); }
          return novo('cerca', { a, f, z });
        }
        case 'right': case 'bigr': case 'Bigr': case 'biggr': case 'Biggr': { const z = delimitador(); return z ? novo('op', { v: z, c: 'fecha' }) : null; }
        case 'begin': return ambiente();
        case 'end': cru(); return null;
        case 'substack': {
          pular();
          if (s[i] === '{') i++;
          const linhas = [];
          while (i < s.length && s[i] !== '}' && linhas.length < MAX_LINHAS) {
            linhas.push([com([FIM.celula, FIM.chave], lista)]);
            if (s[i] === '\\' && s[i + 1] === '\\') i += 2; else if (s[i] !== '}') i++;
          }
          i++;
          return novo('tab', { jeito: 'centro', linhas, a: '', z: '', colunas: '' });
        }
        case 'not': {
          const a = argumento();
          const o = a.f[0];
          if (o && o.t === 'op' && a.f.length === 1) return { ...o, v: tem(NEGADOS, o.v) ? NEGADOS[o.v] : `${o.v}\u0338` };
          return a;
        }
        case 'pmod': return grupo([novo('esp', { v: 0.5 }), novo('txt', { v: '(mod ' }), argumento(), novo('txt', { v: ')' })]);
        case 'bmod': case 'mod': return grupo([novo('esp', { v: 0.25 }), novo('txt', { v: 'mod' }), novo('esp', { v: 0.25 })]);
        case 'tag': return grupo([novo('esp', { v: 1 }), novo('txt', { v: `(${textoLimpo(cru())})` })]);
        case 'textcolor': case 'colorbox': cru(); return argumento();
        case 'href': cru(); return novo('txt', { v: textoLimpo(cru()) });
        case 'ce': case 'cee': return quimica(cru());
        case 'pu': return novo('txt', { v: textoLimpo(cru()) });
        case 'SI': case 'qty': { const n = textoLimpo(cru()); return grupo([novo('txt', { v: n }), novo('esp', { v: 0.17 }), novo('txt', { v: textoLimpo(cru()).replace(/\\/g, '') })]); }
        case 'si': case 'unit': return novo('txt', { v: textoLimpo(cru()).replace(/\\/g, '') });
        case 'num': return novo('txt', { v: textoLimpo(cru()) });
        default: break;
      }
      if (tem(SEM_DESENHO, nome)) { for (let k = 0; k < SEM_DESENHO[nome]; k++) cru(); return null; }
      return novo('txt', { v: `\\${nome}` }); // não está na lista: aparece como foi escrito
    }

    const r = lista();
    while (i < s.length) { const mais = lista(); r.f.push(...mais.f); if (i < s.length) i++; } // sobrou um fecha solto
    return r;
  }

  // ---------------------------------------------------------------------------
  // O jeito de cada nó na linha (o espaço em volta segue a regra do TeX)
  // ---------------------------------------------------------------------------
  function jeitoDe(no) {
    if (no.t === 'op') return no.c;
    if (no.t === 'scr') return no.b.t === 'op' || no.b.t === 'fun' || no.b.t === 'grande' ? jeitoDe(no.b) : 'ord';
    if (no.t === 'fun' || no.t === 'grande' || no.t === 'esp' || no.t === 'quebra') return no.t;
    if (no.t === 'pilha') return no.seta || (no.b.f.length === 1 && no.b.f[0].t === 'op' && no.b.f[0].c === 'rel') ? 'rel' : 'ord';
    return 'ord';
  }
  const ANTES_DE_UM_SINAL = new Set(['', 'bin', 'rel', 'abre', 'sep', 'grande', 'fun', 'quebra', 'barra']);
  /** Cada nó com o jeito final: um "−" no começo (ou depois de "=", "(") é o sinal do número, não uma conta entre dois. */
  function comJeitos(f, comeco = '') {
    let antes = comeco;
    return f.map((no) => {
      let j = jeitoDe(no);
      if (j === 'bin' && ANTES_DE_UM_SINAL.has(antes)) j = 'ord';
      if (j !== 'esp') antes = j;
      return { no, j };
    });
  }
  /** Um grupo com um grupo só dentro ({{x}}) é o de dentro. */
  function solto(no) {
    let x = no;
    while (x && x.t === 'grupo' && x.f.length === 1) x = x.f[0];
    return x || grupo([]);
  }
  const vazio = (no) => !no || (no.t === 'grupo' && !no.f.length);

  // ---------------------------------------------------------------------------
  // Desenhar: a árvore -> MathML (e, na raiz e nos parênteses altos, um SVG que estica junto)
  // ---------------------------------------------------------------------------
  const NS = 'http://www.w3.org/1998/Math/MathML';
  const NS_SVG = 'http://www.w3.org/2000/svg';
  // os sinais que esticam, num quadro de 10 x 40
  const TRACOS = tabela({
    '(': 'M8.5 .8Q1.5 20 8.5 39.2', ')': 'M1.5 .8Q8.5 20 1.5 39.2', '[': 'M8 .8H3V39.2H8', ']': 'M2 .8H7V39.2H2',
    '{': 'M8.5 .8Q5 .8 5 5V15Q5 20 1.5 20Q5 20 5 25V35Q5 39.2 8.5 39.2', '}': 'M1.5 .8Q5 .8 5 5V15Q5 20 8.5 20Q5 20 5 25V35Q5 39.2 1.5 39.2',
    '|': 'M5 .8V39.2', '‖': 'M3 .8V39.2M7 .8V39.2', '⟨': 'M8 .8L2.5 20L8 39.2', '⟩': 'M2 .8L7.5 20L2 39.2',
    '⌊': 'M3 .8V39.2H8', '⌋': 'M7 .8V39.2H2', '⌈': 'M8 .8H3V39.2', '⌉': 'M2 .8H7V39.2', '/': 'M8.5 .8L1.5 39.2',
  });
  const RADICAL = 'M.4 24.5L2.6 22.6L5.2 38.6L10 .7';

  /** A altura aproximada, em linhas (para saber se o parêntese precisa crescer). */
  function altura(no) {
    if (!no) return 0;
    if (no.t === 'grupo') return no.f.reduce((a, x) => Math.max(a, altura(x)), 0);
    if (no.t === 'frac') return altura(no.n) + altura(no.d) + 0.2;
    if (no.t === 'raiz') return altura(no.r) + 0.15;
    if (no.t === 'scr') return no.lim ? altura(no.b) + 0.7 * ((no.sub ? 1 : 0) + (no.sup ? 1 : 0)) : altura(no.b) + (no.sup ? 0.3 * Math.max(1, altura(no.sup)) : 0) + (no.sub ? 0.15 : 0);
    if (no.t === 'grande') return 1.5;
    if (no.t === 'cerca') return altura(no.f);
    if (no.t === 'tab') return no.linhas.reduce((a, l) => a + Math.max(1, ...l.map(altura)), 0) * 1.15;
    if (no.t === 'pilha') return altura(no.b) + (no.cima ? 0.7 : 0) + (no.baixo ? 0.7 : 0);
    if (no.t === 'cx' || no.t === 'ac') return altura(no.b) + 0.1;
    return 1;
  }

  const sondados = new WeakMap();
  /**
   * O navegador desenha contas? Mede uma vez por página, numa conta escondida: num navegador antigo, "x elevado a 2" sairia
   * "x2" (e aí a conta aparece em texto corrido). Sem fonte de matemática (todo celular), o navegador deixa uma sobra
   * depois do expoente: a classe mc-sem-fonte tira (escrita.css).
   */
  function sondar(doc) {
    if (sondados.has(doc)) return sondados.get(doc);
    const corpo = doc.body;
    if (!corpo || typeof corpo.getBoundingClientRect !== 'function') return true; // sem tela
    const caixa = doc.createElement('span');
    caixa.className = 'mc mc-sonda';
    caixa.setAttribute('aria-hidden', 'true');
    const por = (tag, ...f) => { const e = doc.createElementNS(NS, tag); e.append(...f); return e; };
    const base = por('mi', 'r');
    const cima = por('mn', '2');
    const potencia = por('msup', base, cima);
    caixa.append(por('math', potencia));
    corpo.append(caixa);
    const [b, c, t] = [base, cima, potencia].map((e) => e.getBoundingClientRect());
    caixa.remove();
    if (!t.width) return true; // a página está escondida (display: none): tenta de novo na próxima
    const desenha = c.top < b.top && c.left >= b.right - 1;
    if (desenha && t.right - c.right > 0.12 * t.height) doc.documentElement.classList.add('mc-sem-fonte');
    sondados.set(doc, desenha);
    return desenha;
  }
  /** A conta em texto corrido, para o navegador que não desenha. */
  function semDesenho(doc, arvore, { bloco, antes, depois }) {
    const e = doc.createElement('span');
    e.className = bloco ? 'mc mc-bloco mc-texto' : 'mc mc-texto';
    e.textContent = `${antes}${textoDaArvore(arvore)}${depois}`;
    return e;
  }

  /**
   * A conta desenhada: um <span class="mc"> (o leitor de tela ouve a conta em português, paraFala) com um ou mais <math>.
   * `bloco`: a conta sozinha numa linha; `parcial`: ainda chegando; `antes`/`depois`: o "(" e a vírgula grudados nela, para
   * a linha não quebrar entre a conta e a pontuação.
   */
  function montar(doc, tex, { bloco = false, parcial = false, antes = '', depois = '' } = {}) {
    const arvore = ler(tex, { parcial });
    // a página guarda a conta como veio: "Copiar" põe no lugar do desenho o texto corrido dela
    const comOrigem = (e) => { e.dataset.tex = comoTexto(tex); if (antes) e.dataset.antes = antes; if (depois) e.dataset.depois = depois; return e; };
    if (!sondar(doc)) return comOrigem(semDesenho(doc, arvore, { bloco, antes, depois }));
    const mm = (tag, attrs, ...filhos) => {
      const e = doc.createElementNS(NS, tag);
      if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== '') e.setAttribute(k, v);
      e.append(...filhos.filter((x) => x !== null && x !== undefined && x !== ''));
      return e;
    };
    const html = (tag, classe, ...filhos) => { const e = doc.createElement(tag); if (classe) e.className = classe; e.append(...filhos); return e; };
    const svg = (classe, caixa, d) => {
      const e = doc.createElementNS(NS_SVG, 'svg');
      e.setAttribute('class', classe);
      e.setAttribute('viewBox', caixa);
      e.setAttribute('preserveAspectRatio', 'none');
      e.setAttribute('aria-hidden', 'true');
      const p = doc.createElementNS(NS_SVG, 'path');
      p.setAttribute('d', d);
      e.append(p);
      return e;
    };
    const letrasDe = (no, extra = '') => [no.reto || no.t === 'fun' ? 'mc-reto' : '', no.negrito ? 'mc-negrito' : '', extra].filter(Boolean).join(' ');
    const em = (n) => `${n}em`;

    /** Um grupo num elemento só (os filhos de mfrac, msup... são um elemento cada). */
    const um = (no, ctx) => { const x = emLinha(no.t === 'grupo' ? no.f : [no], ctx); return x.length === 1 ? x[0] : mm('mrow', null, ...x); };
    const dentroDoHtml = (no, ctx) => mm('math', { displaystyle: ctx.bloco ? 'true' : 'false' }, ...emLinha(no.t === 'grupo' ? no.f : [no], ctx));
    /** Uma conta alta entre parênteses (colchetes, chaves...) que crescem com ela. Um lado sem sinal (um sistema) fica livre. */
    function cercado(a, z, math) {
      const caixa = html('span', 'mc-cerca', html('span', 'mc-dentro', math));
      if (tem(TRACOS, a)) { caixa.classList.add('mc-abre'); caixa.prepend(svg('mc-par mc-par-a', '0 0 10 40', TRACOS[a])); }
      if (tem(TRACOS, z)) { caixa.classList.add('mc-fecha'); caixa.append(svg('mc-par mc-par-z', '0 0 10 40', TRACOS[z])); }
      return mm('mtext', null, caixa);
    }

    function sinal(v, j, ctx) {
      const e = j === 'bin' ? 0.22 : j === 'rel' ? 0.28 : j === 'barra' ? 0.06 : 0;
      const esp = ctx.menor ? (j === 'rel' || j === 'bin' ? 0.08 : 0) : e;
      return mm('mo', { form: j === 'bin' || j === 'rel' ? 'infix' : undefined, stretchy: 'false', lspace: em(j === 'sep' ? 0 : esp), rspace: em(j === 'sep' ? (ctx.menor ? 0.08 : 0.2) : esp) }, v);
    }
    /** Cada item vira os elementos dele, com o espaço que ele pede ao vizinho. */
    function porItem(itens, ctx) {
      const fino = () => mm('mspace', { width: em(0.17) });
      return itens.map(({ no, j }, k) => {
        const prox = itens[k + 1];
        const ant = itens[k - 1];
        const nome = j === 'fun' || j === 'grande';
        // "2 sen x": o nome da função e o somatório respiram dos dois lados (menos antes de um parêntese)
        const antesDele = (nome && ant && (ant.j === 'ord' || ant.j === 'fecha')) || (no.t === 'cerca' && ant && ant.no.t === 'cerca');
        const depoisDele = nome && prox && !['abre', 'esp', 'fecha', 'sep'].includes(prox.j) && prox.no.t !== 'cerca';
        return [...(antesDele ? [fino()] : []), elemento(no, j, ctx), ...(depoisDele ? [fino()] : [])];
      });
    }
    const emLinha = (f, ctx, antes) => porItem(comJeitos(f, antes), ctx).flat();
    function elemento(no, j, ctx) {
      switch (no.t) {
        case 'num': return mm('mn', { class: letrasDe(no) }, no.v);
        case 'id': return mm('mi', { class: letrasDe(no) }, no.v);
        case 'palavra': return mm('mi', { class: letrasDe(no) }, no.v.replace(/ /g, '\u00a0'));
        case 'fun': return mm('mi', { class: 'mc-reto' }, no.v.replace(/ /g, '\u00a0'));
        case 'txt': return mm('mtext', { class: [no.negrito ? 'mc-negrito' : '', no.italico ? 'mc-italico' : ''].filter(Boolean).join(' ') }, no.v.replace(/ /g, '\u00a0'));
        case 'op': return sinal(no.v, j, ctx);
        case 'esp': return mm('mspace', { width: em(no.v) });
        case 'grande': return mm('mo', { class: ctx.bloco && !ctx.menor ? 'mc-grande' : 'mc-medio', stretchy: 'false', largeop: 'false', movablelimits: 'false', lspace: '0', rspace: '0' }, no.v);
        case 'grupo': return um(no, ctx);
        case 'frac': {
          const dentro = { ...ctx, bloco: false };
          const e = mm('mfrac', no.sem ? { linethickness: '0' } : null, um(no.n, dentro), um(no.d, dentro));
          return no.tam ? mm('mstyle', { displaystyle: no.tam === 'grande' ? 'true' : 'false', scriptlevel: '0' }, e) : e;
        }
        case 'raiz': {
          const caixa = html('span', 'mc-raiz', svg('mc-radical', '0 0 10 40', RADICAL), html('span', 'mc-radicando', dentroDoHtml(no.r, ctx)));
          return mm('mtext', null, no.i ? html('span', 'mc-com-indice', html('span', 'mc-indice', mm('math', null, ...emLinha(no.i.f, { bloco: false, menor: true }))), caixa) : caixa);
        }
        case 'scr': {
          const dentro = { bloco: false, menor: true };
          const base = elemento(no.b, jeitoDe(no.b) === 'bin' ? 'ord' : jeitoDe(no.b), ctx);
          // f′: o sinal já é alto na própria fonte (num expoente de verdade, ele sumia lá em cima)
          if (!no.sub && no.sup.f.length === 1 && no.sup.f[0].v && /^′+$/.test(no.sup.f[0].v)) return mm('mrow', null, base, mm('mo', { stretchy: 'false', lspace: '0', rspace: '0' }, no.sup.f[0].v));
          const emCima = no.lim && ((ctx.bloco && !ctx.menor) || no.sempre);
          const sub = no.sub ? um(no.sub, dentro) : null;
          const sup = no.sup ? um(no.sup, dentro) : null;
          if (sub && sup) return mm(emCima ? 'munderover' : 'msubsup', null, base, sub, sup);
          return sub ? mm(emCima ? 'munder' : 'msub', null, base, sub) : mm(emCima ? 'mover' : 'msup', null, base, sup);
        }
        case 'ac': return mm('mover', { accent: 'true' }, um(no.b, ctx), mm('mo', { stretchy: 'false', class: 'mc-acento', lspace: '0', rspace: '0' }, no.v));
        case 'cx': return mm('mrow', { class: `mc-${no.jeito}` }, ...emLinha(no.b.f, ctx));
        case 'pilha': {
          const dentro = { bloco: false, menor: true };
          const base = um(no.b, ctx);
          if (no.cima && no.baixo) return mm('munderover', null, base, um(no.baixo, dentro), um(no.cima, dentro));
          return no.cima ? mm('mover', null, base, um(no.cima, dentro)) : mm('munder', null, base, no.baixo ? um(no.baixo, dentro) : mm('mrow', null));
        }
        case 'cerca': {
          if (altura(no.f) > 1.35 || no.binomio) return cercado(no.a, no.z, dentroDoHtml(no.f, ctx));
          return mm('mrow', null, no.a ? sinal(no.a, 'abre', ctx) : null, ...emLinha(no.f.f, ctx), no.z ? sinal(no.z, 'fecha', ctx) : null);
        }
        case 'tab': {
          const passos = no.jeito === 'passos';
          const ladoDe = (k) => (passos ? (k % 2 ? 'mc-esq' : 'mc-dir') : no.jeito === 'casos' ? 'mc-esq' : no.colunas[k] === 'l' ? 'mc-esq' : no.colunas[k] === 'r' ? 'mc-dir' : 'mc-meio');
          const dentro = { bloco: passos || no.jeito === 'centro' ? ctx.bloco : false, menor: ctx.menor };
          const n = Math.max(1, ...no.linhas.map((l) => l.length));
          const t = mm('mtable', { class: `mc-tabela mc-${no.jeito}`, ...(dentro.bloco ? { displaystyle: 'true' } : {}) }, ...no.linhas.map((l) => mm('mtr', null,
            ...Array.from({ length: n }, (_, k) => mm('mtd', { class: l.risco ? `${ladoDe(k)} mc-risca` : ladoDe(k) }, ...(l[k] ? emLinha(l[k].f, dentro, passos && k % 2 ? 'ord' : '') : []))))));
          return no.a || no.z ? cercado(no.a, no.z, mm('math', null, t)) : t;
        }
        default: return mm('mrow', null);
      }
    }

    // em pedaços: a linha pode quebrar antes de um "=" ou de um "+" que não está dentro de parênteses
    const ctx = { bloco, menor: false };
    const itens = comJeitos(arvore.f);
    const elementos = porItem(itens, ctx);
    const pedacos = [[]];
    let fundo = 0;
    itens.forEach(({ j }, k) => {
      if (j === 'quebra') { pedacos.push(null, []); return; }
      if (j === 'abre') fundo++;
      else if (j === 'fecha') fundo = Math.max(0, fundo - 1);
      else if (fundo === 0 && k > 0 && (j === 'rel' || (j === 'bin' && itens.length > 8)) && pedacos[pedacos.length - 1].length) pedacos.push([]);
      pedacos[pedacos.length - 1].push(...elementos[k]);
    });
    const caixa = html('span', bloco ? 'mc mc-bloco' : 'mc');
    const contas = pedacos.filter((p) => p === null || p.length).map((p) => (p === null ? doc.createElement('br') : mm('math', { displaystyle: bloco ? 'true' : 'false' }, ...p)));
    if (!contas.length) contas.push(mm('math', null));
    const ultimo = contas.length - 1;
    if (antes) contas[0] = html('span', 'mc-junto', antes, contas[0]);
    if (depois) contas[ultimo] = html('span', 'mc-junto', contas[ultimo], depois);
    const desenho = html('span', 'mc-desenho', ...contas);
    desenho.setAttribute('role', 'img');
    desenho.setAttribute('aria-label', [antes, falaDaArvore(arvore), depois].filter(Boolean).join(' ').slice(0, 1500) || 'conta');
    caixa.append(desenho);
    return comOrigem(caixa);
  }

  // ---------------------------------------------------------------------------
  // Em texto corrido: x = (−b ± √(b² − 4ac))/(2a)
  // ---------------------------------------------------------------------------
  const EM_CIMA = tabela({
    0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '−': '⁻', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ',
    a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', k: 'ᵏ', m: 'ᵐ', o: 'ᵒ', p: 'ᵖ', t: 'ᵗ', x: 'ˣ', y: 'ʸ', z: 'ᶻ', T: 'ᵀ', '′': '′', '∘': '°', '°': '°',
  });
  const EM_BAIXO = tabela({
    0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '−': '₋', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
    a: 'ₐ', e: 'ₑ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
  });
  function pequeno(t, mapa) {
    const cs = Array.from(t.replace(/\s+/g, ''));
    return cs.length && cs.length <= 12 && cs.every((c) => tem(mapa, c)) ? cs.map((c) => mapa[c]).join('') : null;
  }
  function textoDaArvore(raizDaConta) {
    // `s`: o texto; `uma`: é uma coisa só (não precisa de parênteses para elevar, ou para ficar embaixo de uma divisão);
    // `produto`: sem soma nem "=" (em cima de uma divisão, "n(n + 1)/2" já é claro)
    const nada = { s: '', uma: true };
    const emParenteses = (x) => (x.uma ? x.s : `(${x.s})`);
    const UMA_COISA = /^(?:\S|[Δδ∂d]\S|\p{L}\([^()]*\)|\p{L}{4,}|[\d.,]+)$/u; // x, Δt, P(B), tempo, 2,5
    function doGrupo(f, separador = '; ') {
      const itens = comJeitos(f);
      if (itens.length === 1) return doNo(itens[0].no, separador);
      let s = '';
      itens.forEach(({ no, j }, k) => {
        const v = doNo(no, separador).s;
        if (j === 'bin' || j === 'rel') s = `${s.replace(/ $/, '')} ${v} `;
        else if (j === 'sep') s += `${v} `;
        else if (j === 'fun' || j === 'grande') {
          const prox = itens[k + 1];
          s += `${s && !/[\s(]$/.test(s) ? ' ' : ''}${v}${prox && prox.j !== 'abre' && prox.no.t !== 'cerca' ? ' ' : ''}`;
        } else if (j === 'esp') s += /\s$/.test(s) ? '' : ' ';
        else s += v;
      });
      s = s.replace(/ {2,}/g, ' ').trim();
      return { s, uma: UMA_COISA.test(s), produto: !itens.some((x) => x.j === 'bin' || x.j === 'rel' || x.j === 'barra' || x.j === 'sep') };
    }
    function doNo(no, separador = '; ') {
      switch (no.t) {
        case 'num': case 'id': case 'palavra': case 'fun': case 'op': case 'grande': return { s: no.v, uma: !/ /.test(no.v) };
        case 'txt': return { s: no.v, uma: !/\S\s\S/.test(no.v.trim()) };
        case 'esp': return { s: ' ', uma: true };
        case 'quebra': return { s: '\n', uma: true };
        case 'grupo': return no.f.length ? doGrupo(no.f, separador) : nada;
        case 'frac': {
          const n = doNo(no.n);
          return { s: no.sem ? `${n.s}, ${doNo(no.d).s}` : `${n.produto && no.n.t === 'grupo' ? n.s : emParenteses(n)}/${emParenteses(doNo(no.d))}`, uma: false };
        }
        case 'raiz': {
          const ind = no.i ? doNo(no.i).s : '2';
          const sinal = ind === '2' ? '√' : ind === '3' ? '∛' : ind === '4' ? '∜' : `${pequeno(ind, EM_CIMA) || `[${ind}]`}√`;
          return { s: `${sinal}${emParenteses(doNo(no.r))}`, uma: true };
        }
        case 'scr': {
          const base = doNo(no.b);
          const comBase = no.b.t === 'grupo' && !vazio(no.b) ? emParenteses(base) : base.s;
          const sup = no.sup ? doNo(no.sup) : null;
          const sub = no.sub ? doNo(no.sub) : null;
          let s = comBase;
          if (no.lim && sub && !sup && no.b.t === 'fun') return { s: `${s}(${sub.s})`, uma: true };
          if (sub) s += pequeno(sub.s, EM_BAIXO) || (sub.uma ? `_${sub.s}` : `_(${sub.s})`);
          if (sup) s += pequeno(sup.s, EM_CIMA) || (sup.uma ? `^${sup.s}` : `^(${sup.s})`);
          return { s, uma: true };
        }
        case 'ac': return { s: no.v === '→' ? `${doNo(no.b).s}⃗` : doNo(no.b).s, uma: true };
        case 'cx': return no.jeito === 'caixa' ? { s: `[ ${doNo(no.b).s} ]`, uma: true } : doNo(no.b);
        case 'pilha': {
          const notas = [no.baixo, no.cima].filter((x) => x && !vazio(x)).map((x) => doNo(x).s);
          return { s: `${doNo(no.b).s}${notas.length ? `(${notas.join('; ')})` : ''}`, uma: true };
        }
        case 'cerca': return { s: `${no.binomio ? 'C' : ''}${no.a}${doNo(no.f).s}${no.z}`, uma: Boolean(no.a && no.z) };
        case 'tab': {
          const linhas = no.linhas.map((l) => l.map((c) => doNo(c).s).filter((x) => x !== '').join(no.jeito === 'passos' ? ' ' : no.jeito === 'casos' ? ', ' : '  ').replace(/ {3,}/g, '  ').trim());
          if (no.jeito === 'passos' || no.jeito === 'centro') return { s: linhas.map((l, k) => (no.linhas[k].risco && l ? `───\n${l}` : l)).join('\n'), uma: false };
          const a = no.a || (no.jeito === 'matriz' ? '[' : '');
          const z = no.z || (no.jeito === 'matriz' ? ']' : '');
          return { s: `${a}${no.jeito === 'casos' ? ' ' : ''}${linhas.join('; ')}${z}`, uma: Boolean(a && z) };
        }
        default: return nada;
      }
    }
    return doNo(raizDaConta).s.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').trim();
  }

  // ---------------------------------------------------------------------------
  // Para ouvir: a conta em português
  // ---------------------------------------------------------------------------
  const FALA = tabela({
    '−': 'menos', '+': 'mais', '±': 'mais ou menos', '∓': 'menos ou mais', '×': 'vezes', '·': 'vezes', '∗': 'vezes', '÷': 'dividido por', '/': 'sobre', '=': 'igual a', '≠': 'diferente de',
    '≈': 'aproximadamente', '≃': 'aproximadamente', '≅': 'congruente a', '≡': 'equivalente a', '∼': 'semelhante a', '∝': 'proporcional a', '<': 'menor que', '>': 'maior que', '≤': 'menor ou igual a', '≥': 'maior ou igual a',
    '≪': 'muito menor que', '≫': 'muito maior que', '∈': 'pertence a', '∉': 'não pertence a', '⊂': 'está contido em', '⊆': 'está contido em', '⊃': 'contém', '∩': 'interseção', '∪': 'união', '∅': 'conjunto vazio',
    '→': 'leva a', '⇒': 'implica', '⇔': 'se e somente se', '↔': 'ida e volta', '⇌': 'em equilíbrio com', '←': 'vem de', '↦': 'leva a', '∞': 'infinito', '∂': 'derivada parcial', '∇': 'nabla', '∀': 'para todo', '∃': 'existe', '∄': 'não existe',
    '¬': 'não', '∧': 'e', '∨': 'ou', '∠': 'ângulo', '△': 'triângulo', '⊥': 'perpendicular a', '∥': 'paralelo a', '∴': 'portanto', '∵': 'porque', '…': 'e assim por diante', '⋯': 'e assim por diante', '⋮': '', '⋱': '', '°': 'graus', '°C': 'graus Celsius', '∘': 'composta com',
    '%': 'por cento', '′': 'linha', '(': '', ')': '', '[': '', ']': '', '{': '', '}': '', '|': '', '‖': '', '⟨': '', '⟩': '', ',': ',', ';': ';', ':': 'para', '!': 'fatorial', '≔': 'definido como', '⋆': 'estrela', '•': 'vezes', '⊕': 'ou exclusivo', '∖': 'menos',
    α: 'alfa', β: 'beta', γ: 'gama', δ: 'delta', ε: 'épsilon', ζ: 'zeta', η: 'eta', θ: 'teta', ϑ: 'teta', ι: 'iota', κ: 'capa', λ: 'lambda', μ: 'mi', ν: 'ni', ξ: 'csi', π: 'pi', ρ: 'rô', σ: 'sigma', ς: 'sigma', τ: 'tau', υ: 'ípsilon', φ: 'fi', χ: 'qui', ψ: 'psi', ω: 'ômega',
    Γ: 'gama', Δ: 'delta', Θ: 'teta', Λ: 'lambda', Ξ: 'csi', Π: 'pi', Σ: 'sigma', Υ: 'ípsilon', Φ: 'fi', Ψ: 'psi', Ω: 'ômega',
    ℝ: 'os reais', ℕ: 'os naturais', ℤ: 'os inteiros', ℚ: 'os racionais', ℂ: 'os complexos', ℏ: 'agá cortado', ℓ: 'ele',
    '∑': 'somatório', '∏': 'produtório', '∫': 'integral', '∬': 'integral dupla', '∭': 'integral tripla', '∮': 'integral de linha', '⋃': 'união', '⋂': 'interseção',
    sin: 'seno', sen: 'seno', cos: 'cosseno', tan: 'tangente', tg: 'tangente', cot: 'cotangente', cotg: 'cotangente', sec: 'secante', csc: 'cossecante', cossec: 'cossecante', arcsin: 'arco seno', arcsen: 'arco seno', arccos: 'arco cosseno', arctan: 'arco tangente', arctg: 'arco tangente',
    log: 'log', ln: 'logaritmo natural', lim: 'limite', max: 'máximo', min: 'mínimo', det: 'determinante', mdc: 'MDC', mmc: 'MMC', gcd: 'MDC', lcm: 'MMC', exp: 'exponencial',
  });
  function falaDaArvore(raizDaConta) {
    const nome = (v) => (tem(FALA, v) ? FALA[v] : v);
    const composto = (no) => { const x = solto(no); return x.t === 'grupo' && comJeitos(x.f).some((k) => k.j === 'bin' || k.j === 'rel'); };
    const DE_FUNCAO = new Set(['f', 'g', 'h', 'F', 'G', 'H', 'P', 'E', 'u', 'v', 'y']); // f(x) é "f de x"; n(n + 1) é "n vezes"
    const letraDe = (no) => (no.t === 'id' ? no.v : no.t === 'scr' && no.b.t === 'id' ? no.b.v : '');
    function lista(f) {
      const itens = comJeitos(f);
      let fundo = 0;
      return itens.map(({ no, j }, k) => {
        const v = um(no);
        const prox = itens[k + 1];
        const ant = itens[k - 1];
        if (j === 'abre') fundo++;
        if (j === 'fecha') fundo--;
        if (j === 'grande' || (j === 'fun' && prox)) return `${v} de`;
        if (no.t === 'op' && no.v === '|' && fundo > 0 && ant && prox) return 'dado';
        if (prox && (prox.j === 'abre' || (prox.no.t === 'cerca' && prox.no.a !== '|')) && (j === 'ord' || j === 'fecha') && no.t !== 'op') return DE_FUNCAO.has(letraDe(no)) ? `${v} de` : `${v} vezes`;
        return j === 'fecha' && prox && prox.j === 'ord' && prox.no.t !== 'op' ? `${v} vezes` : v;
      }).join(' ');
    }
    function um(no) {
      switch (no.t) {
        case 'num': case 'palavra': return no.v;
        case 'txt': return tem(FALA, no.v) ? FALA[no.v] : no.v.replace(/−/g, ' menos').replace(/\+/g, ' mais');
        case 'id': case 'op': case 'fun': case 'grande': return nome(no.v);
        case 'esp': return '';
        case 'quebra': return ';';
        case 'grupo': return lista(no.f);
        case 'frac': {
          if (no.sem) return `${um(no.n)} e ${um(no.d)}`;
          const n = um(no.n);
          const d = um(no.d);
          return `${n}${composto(no.n) ? ', tudo sobre' : ' sobre'} ${d}${composto(no.d) ? ',' : ''}`;
        }
        case 'raiz': {
          const i = no.i ? um(no.i).trim() : '2';
          const qual = i === '2' ? 'raiz quadrada' : i === '3' ? 'raiz cúbica' : i === '4' ? 'raiz quarta' : `raiz de índice ${i}`;
          return `${qual} de ${um(no.r)}${composto(no.r) ? ',' : ''}`;
        }
        case 'scr': {
          const base = um(no.b);
          const sub = no.sub ? um(no.sub).replace(/\s+/g, ' ').trim() : '';
          const sup = no.sup ? um(no.sup).replace(/\s+/g, ' ').trim() : '';
          if (no.b.t === 'grande') return `${base}${sub ? ` de ${sub}` : ''}${sup ? ` até ${sup}` : ''}`;
          if (no.b.t === 'fun' && no.b.v === 'lim' && sub) return `limite, quando ${sub.replace('leva a', 'tende a')},`;
          if (no.b.t === 'fun' && no.b.v === 'log' && sub) return `log na base ${sub}${sup ? ` elevado a ${sup}` : ''}`;
          if (sub && sup && (no.b.t === 'cerca' || (no.b.t === 'op' && no.b.c === 'fecha'))) return `${base}, de ${sub} até ${sup}`;
          let s = base + (sub ? ` ${sub}` : '');
          if (sup === 'composta com' || sup === 'graus') s += ' graus';
          else if (/^(?:linha ?)+$/.test(sup)) s += ` ${sup}`;
          else if (sup === '2') s += ' ao quadrado';
          else if (sup === '3') s += ' ao cubo';
          else if (sup) s += ` elevado a ${sup}`;
          return s;
        }
        case 'ac': return no.v === '→' ? `vetor ${um(no.b)}` : um(no.b);
        case 'cx': return um(no.b);
        case 'pilha': return `${um(no.b)}${no.cima ? `, ${um(no.cima)}` : ''}`;
        case 'cerca': return no.binomio ? `binomial de ${um(no.f)}` : no.a === '|' ? `módulo de ${um(no.f)}` : um(no.f);
        case 'tab': {
          const celulas = (l) => l.map(um).filter((x) => x.trim());
          if (no.jeito === 'matriz') return `matriz: ${no.linhas.map((l, k) => `linha ${k + 1}: ${celulas(l).join(', ')}`).join('; ')}`;
          return `${no.jeito === 'casos' ? 'sistema: ' : ''}${no.linhas.map((l) => celulas(l).join(no.jeito === 'casos' ? ', ' : ' ')).join('; ')}`;
        }
        default: return '';
      }
    }
    return um(raizDaConta).replace(/\s+/g, ' ').replace(/ ([,;])/g, '$1').replace(/([,;])(?:\s*[,;])+/g, '$1').replace(/graus C\b/g, 'graus Celsius').replace(/^[\s,;]+|[\s,;]+$/g, '');
  }

  const paraTexto = (tex, o) => textoDaArvore(ler(tex, o));
  const paraFala = (tex, o) => falaDaArvore(ler(tex, o));

  // ---------------------------------------------------------------------------
  // Achar a conta no texto
  // ---------------------------------------------------------------------------
  const PALAVRA_OU_NUMERO = /[\p{L}\p{N}]/u;
  /** O que está entre dois "$" é uma conta? "5 e US" (dinheiro numa frase) não é. */
  function pareceConta(v) {
    const t = v.trim();
    if (!t) return false;
    if (/\\[a-zA-Z{},;:!|%]|[\^_=<>{}±×÷√≤≥≠≈∑∫→]/.test(t)) return true;
    // duas palavras (ou números) separadas só por espaço são uma frase, não uma conta
    if (/[\p{L}\p{N},.;:!?]\s+[\p{L}\p{N}]/u.test(t)) return false;
    return !/[?"“”@#&]/.test(t);
  }
  /**
   * A conta que começa em `i` ($, $$, \( ou \[). @returns {{ tex: string, fim: number, bloco: boolean } | null} null: não é
   * conta (dinheiro, uma variável do terminal, um "$" solto, ou ainda não fechou).
   */
  function delimitada(s, i) {
    if (s[i] === '\\') {
      const fecha = s[i + 1] === '(' ? '\\)' : s[i + 1] === '[' ? '\\]' : '';
      if (!fecha) return null;
      const k = s.slice(i + 2, i + 2 + MAX_TEX).indexOf(fecha);
      const tex = k > 0 ? s.slice(i + 2, i + 2 + k) : '';
      return tex.trim() && !/\n[ \t]*\n/.test(tex) ? { tex, fim: i + 2 + k + 2, bloco: fecha === '\\]' } : null;
    }
    if (s[i] !== '$') return null;
    if (s[i + 1] === '$') {
      const k = s.slice(i + 2, i + 2 + MAX_TEX).indexOf('$$');
      const tex = k > 0 ? s.slice(i + 2, i + 2 + k) : '';
      return tex.trim() && !/\n[ \t]*\n/.test(tex) ? { tex, fim: i + 2 + k + 2, bloco: true } : null;
    }
    // "R$ 10", "US$ 5", "$ 10": o "$" do dinheiro vem colado numa letra ou seguido de espaço
    if ((i > 0 && (PALAVRA_OU_NUMERO.test(s[i - 1]) || s[i - 1] === '$')) || s[i + 1] === undefined || /\s/.test(s[i + 1])) return null;
    const ate = Math.min(s.length, i + 1 + MAX_LINHA);
    for (let k = i + 1; k < ate; k++) {
      const c = s[k];
      if (c === '\\') { k++; continue; }
      if (c === '\n' && /^\n[ \t]*\n/.test(s.slice(k, k + 40))) return null;
      if (c !== '$') continue;
      if (/\s/.test(s[k - 1]) || (s[k + 1] !== undefined && (PALAVRA_OU_NUMERO.test(s[k + 1]) || s[k + 1] === '$'))) return null;
      const tex = s.slice(i + 1, k);
      return pareceConta(tex) ? { tex, fim: k + 1, bloco: false } : null;
    }
    return null;
  }

  // quantos pedaços entre chaves cada comando pede
  const SOLTAS = tabela({ frac: 2, dfrac: 2, tfrac: 2, cfrac: 2, binom: 2, sqrt: 1, boxed: 1, vec: 1, overline: 1, text: 1, textbf: 1, mathrm: 1, mathbf: 1 });
  const SINAIS_SOLTOS = /^\\(?:times|cdot|div|pm|approx|neq|leq|geq|infty|Rightarrow|rightarrow|degree|circ)(?![a-zA-Z])/;
  const COMECOS_SOLTOS = [...Object.keys(SOLTAS), 'times', 'cdot', 'approx', 'infty', 'Rightarrow', 'rightarrow', 'degree'];
  const GRUPO = /^\s{0,2}\{(?:[^{}\n]|\{(?:[^{}\n]|\{[^{}\n]*\})*\})*\}/;
  /**
   * v0.110.0: a conta que a IA escreveu sem os "$" em volta: "\frac{1}{2}", "\boxed{42}", "3 \times 4". Só os comandos da
   * lista e só com os pedaços fechados; um caminho do Windows ("C:\times\a") não é conta.
   * @returns {{ tex: string, fim: number, bloco: false } | null | 'metade'} 'metade': ainda está chegando
   */
  function solta(s, i) {
    if (s[i] !== '\\' || (i > 0 && /[\\:/\w]/.test(s[i - 1]) && !/\d/.test(s[i - 1]))) return null;
    const resto = s.slice(i, i + MAX_LINHA);
    const sinal = SINAIS_SOLTOS.exec(resto);
    if (sinal) return resto[sinal[0].length] === '\\' ? null : { tex: sinal[0], fim: i + sinal[0].length, bloco: false };
    const nome = /^\\([a-zA-Z]+)/.exec(resto);
    if (nome && nome[0] === s.slice(i) && !tem(SOLTAS, nome[1]) && COMECOS_SOLTOS.some((n) => n.startsWith(nome[1]))) return 'metade'; // "\\fra", no fim do texto
    if (!nome || !tem(SOLTAS, nome[1])) return null;
    let k = nome[0].length;
    if (nome[1] === 'sqrt') { const indice = /^\[[^\]\n{}]{1,6}\]/.exec(resto.slice(k)); if (indice) k += indice[0].length; }
    for (let n = 0; n < SOLTAS[nome[1]]; n++) {
      const g = GRUPO.exec(resto.slice(k));
      if (!g) return /^\s{0,2}(?:\{[^\n]*)?$/.test(resto.slice(k)) ? 'metade' : null;
      k += g[0].length;
    }
    const elevado = /^(?:[\^_](?:\{[^{}\n]{1,40}\}|[a-zA-Z0-9]))+/.exec(resto.slice(k));
    if (elevado) k += elevado[0].length;
    return { tex: resto.slice(0, k), fim: i + k, bloco: false };
  }

  const ABRE_AMBIENTE = /^\\begin\{([a-zA-Z]+)\*?\}/;
  /**
   * Uma conta que ocupa linhas inteiras, a partir de `linhas[i]` ("$$" ou "\[" sozinhos numa linha, ou "\begin{align}").
   * @returns {{ tex, ate: number, depois: string, aberto: boolean } | null} `ate`: a linha seguinte; `depois`: o que sobrou
   *   na linha que fecha; `aberto`: o texto acabou antes de fechar (a resposta chegando)
   */
  function blocoDeConta(linhas, i) {
    const l = linhas[i].trim();
    const amb = ABRE_AMBIENTE.exec(l);
    const abre = l.startsWith('$$') ? '$$' : l.startsWith('\\[') ? '\\[' : amb && tem(AMBIENTES, amb[1]) ? 'begin' : '';
    if (!abre) return null;
    const fecha = abre === '$$' ? '$$' : abre === '\\[' ? '\\]' : `\\end{${/^\\begin\{([a-zA-Z]+\*?)\}/.exec(l)[1]}}`;
    let texto = abre === 'begin' ? l : l.slice(2);
    let total = 0;
    for (let k = i; k < linhas.length; k++) {
      if (k > i) {
        if (!linhas[k].trim()) return null; // uma linha em branco no meio: não é conta
        texto += `\n${linhas[k]}`;
      }
      total += linhas[k].length;
      if (total > MAX_TEX) return null;
      const f = texto.indexOf(fecha, Math.max(0, texto.length - linhas[k].length - fecha.length));
      if (f >= 0) {
        const tex = abre === 'begin' ? texto.slice(0, f + fecha.length) : texto.slice(0, f);
        if (!tex.trim()) return null;
        return { tex, ate: k + 1, depois: texto.slice(f + fecha.length).trim(), aberto: false };
      }
    }
    return texto.trim() ? { tex: texto, ate: linhas.length, depois: '', aberto: true } : null;
  }

  /**
   * Troca cada conta de um texto em Markdown pelo que `fn(tex, bloco)` devolver, sem mexer no que é código (```...``` e
   * `...`) e no que é dinheiro. É o que o "Copiar", a voz e o terminal usam.
   */
  function trocar(texto, fn) {
    const s = comoTexto(texto);
    if (!/[$\\]/.test(s)) return s;
    let out = '';
    let i = 0;
    let inicioDeLinha = true;
    while (i < s.length) {
      const c = s[i];
      if (inicioDeLinha) {
        const cerca = /^[ \t]*(`{3,}|~{3,})/.exec(s.slice(i, i + 80));
        if (cerca) { // o bloco de código inteiro vai como está
          const fim = new RegExp(`\\n[ \\t]*${cerca[1][0]}{${cerca[1].length},}[ \\t]*(?=\\n|$)`).exec(s.slice(i + cerca[0].length));
          const ate = fim ? i + cerca[0].length + fim.index + fim[0].length : s.length;
          out += s.slice(i, ate);
          i = ate;
          inicioDeLinha = false;
          continue;
        }
        const amb = c === '\\' ? /^\\begin\{([a-zA-Z]+\*?)\}/.exec(s.slice(i, i + 40)) : null;
        if (amb && tem(AMBIENTES, amb[1].replace('*', ''))) {
          const fecha = `\\end{${amb[1]}}`;
          const k = s.slice(i, i + MAX_TEX).indexOf(fecha);
          if (k > 0) { out += fn(s.slice(i, i + k + fecha.length), true); i += k + fecha.length; inicioDeLinha = false; continue; }
        }
      }
      if (c === '`') {
        let n = 1;
        while (s[i + n] === '`') n++;
        const k = s.slice(i + n, i + n + 4000).indexOf('`'.repeat(n));
        const ate = k >= 0 ? i + n + k + n : i + n;
        out += s.slice(i, ate);
        i = ate;
        inicioDeLinha = false;
        continue;
      }
      if (c === '$' || c === '\\') {
        const d = delimitada(s, i);
        if (d) { out += fn(d.tex, d.bloco); i = d.fim; inicioDeLinha = false; continue; }
        const e = solta(s, i);
        if (e && e.tex) { out += fn(e.tex, false); i = e.fim; inicioDeLinha = false; continue; }
        if (c === '\\' && i + 1 < s.length) { out += s.slice(i, i + 2); inicioDeLinha = s[i + 1] === '\n'; i += 2; continue; }
      }
      out += c;
      inicioDeLinha = c === '\n';
      i++;
    }
    return out;
  }
  /** O texto com as contas em texto corrido (para copiar, para o terminal). */
  const contasEmTexto = (texto) => trocar(texto, (tex) => paraTexto(tex));
  /** O texto com as contas em português (para a voz). */
  const contasEmFala = (texto) => trocar(texto, (tex) => ` ${paraFala(tex)} `);

  return Object.freeze({
    MAX_TEX, MAX_LINHA, AMBIENTES, ler, montar, paraTexto, paraFala, delimitada, solta, blocoDeConta, pareceConta, trocar, contasEmTexto, contasEmFala,
  });
});
