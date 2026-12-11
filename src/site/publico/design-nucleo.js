/* design-nucleo.js (v0.59.0) — o núcleo do criador de design do gemini-code (estilo Figma): o modelo da cena, a
 * validação de tudo o que vem de fora (um arquivo, a IA, o colar), a geometria (caixas, toque, encaixe, alinhar), os
 * traços (lápis, pincel com pressão, marcador, caneta de curvas), o histórico e as exportações (SVG e site).
 * Puro: sem DOM. Roda no navegador (window.DesignNucleo) e no Node (require), e é testado no Node.
 * Segurança: nada de fora vira HTML/SVG sem passar pelo validador (números com limite, cores só em hexadecimal, nomes
 * de fonte só com letras, imagens e fontes só como data: de tipos conhecidos) e pelos escapes (esc, escAttr, CSS). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.DesignNucleo = api;
})(globalThis, function () {
  'use strict';

  const FORMATO = 'gemini-code-design';
  const VERSAO = 1;
  const LIMITES = Object.freeze({
    elementos: 5000, texto: 20000, pontos: 5000, nos: 1000, nome: 80, coord: 1e6, tamanhoFonte: 2000, espessura: 500,
    recurso: 6 * 1024 * 1024, recursos: 24 * 1024 * 1024, fonte: 3 * 1024 * 1024, fontes: 8, fontesBytes: 12 * 1024 * 1024,
    // a cena inteira: um arquivo de fora não pode encher a memória com milhares de traços enormes
    pontosTotal: 300000, nosTotal: 50000,
  });
  const TIPOS = Object.freeze(['quadro', 'retangulo', 'elipse', 'linha', 'seta', 'texto', 'caminho', 'imagem']);
  const MODOS_TRACO = Object.freeze(['lapis', 'pincel', 'marcador', 'caneta']);
  const ALINHAMENTOS = Object.freeze(['esquerda', 'centro', 'direita', 'justificado']);
  const CAIXAS = Object.freeze(['normal', 'maiusculas', 'minusculas', 'titulo']);
  const TRACEJADOS = Object.freeze(['', 'traco', 'ponto']);
  const AJUSTES = Object.freeze(['cobrir', 'conter', 'esticar']);
  const MIMES_IMAGEM = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  const FORMATOS_FONTE = Object.freeze({ woff2: 'font/woff2', woff: 'font/woff', truetype: 'font/ttf', opentype: 'font/otf' });
  const GENERICAS = Object.freeze(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'casual',
    'sans-serif-condensed', 'sans-serif-light', 'sans-serif-medium', 'sans-serif-black', 'sans-serif-thin', 'sans-serif-smallcaps', 'serif-monospace']);

  // as fontes que todo aparelho tem (as genéricas) e as mais comuns; as do Android têm nome próprio
  const FONTES_DO_SISTEMA = Object.freeze([
    { nome: 'Sem serifa (padrão)', css: 'sans-serif' }, { nome: 'Com serifa', css: 'serif' }, { nome: 'Monoespaçada', css: 'monospace' },
    { nome: 'Manuscrita', css: 'cursive' }, { nome: 'Do sistema', css: 'system-ui' },
    { nome: 'Casual (Android)', css: 'casual' }, { nome: 'Condensada (Android)', css: 'sans-serif-condensed' },
    { nome: 'Fina (Android)', css: 'sans-serif-light' }, { nome: 'Grossa (Android)', css: 'sans-serif-black' },
    { nome: 'Versalete (Android)', css: 'sans-serif-smallcaps' }, { nome: 'Máquina de escrever (Android)', css: 'serif-monospace' },
    { nome: 'Roboto', css: 'Roboto' }, { nome: 'Noto Sans', css: 'Noto Sans' }, { nome: 'Noto Serif', css: 'Noto Serif' },
    { nome: 'Arial', css: 'Arial' }, { nome: 'Helvetica', css: 'Helvetica' }, { nome: 'Georgia', css: 'Georgia' },
    { nome: 'Times New Roman', css: 'Times New Roman' }, { nome: 'Courier New', css: 'Courier New' }, { nome: 'Verdana', css: 'Verdana' },
    { nome: 'Trebuchet MS', css: 'Trebuchet MS' }, { nome: 'Impact', css: 'Impact' }, { nome: 'Comic Sans MS', css: 'Comic Sans MS' },
  ]);

  // tamanhos de quadro prontos (como os do Figma)
  const QUADROS_PRONTOS = Object.freeze([
    { nome: 'Celular', w: 390, h: 844 }, { nome: 'Celular grande', w: 430, h: 932 }, { nome: 'Tablet', w: 820, h: 1180 },
    { nome: 'Computador', w: 1440, h: 900 }, { nome: 'Post (quadrado)', w: 1080, h: 1080 }, { nome: 'Post (retrato)', w: 1080, h: 1350 },
    { nome: 'Story / Reels', w: 1080, h: 1920 }, { nome: 'Capa do YouTube', w: 1280, h: 720 }, { nome: 'A4', w: 595, h: 842 },
  ]);

  // ---------------------------------------------------------------------------
  // Pequenos utilitários
  // ---------------------------------------------------------------------------
  const num = (v, padrao, min = -LIMITES.coord, max = LIMITES.coord) => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    if (!Number.isFinite(n)) return padrao;
    return Math.min(max, Math.max(min, n));
  };
  const arred = (n, casas = 2) => { const f = 10 ** casas; return Math.round(n * f) / f; };
  const um = (v, lista, padrao) => (lista.includes(v) ? v : padrao);
  const bool = (v, padrao) => (typeof v === 'boolean' ? v : padrao);

  // v0.92.0: só texto ou número viram texto; um objeto, uma lista ou um booleano vira '' (String() de um objeto vindo de
  // um JSON dava "[object Object]" no resultado, ou quebrava com o erro interno do V8)
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
  /** Texto de fora: sem controles (menos a quebra de linha e o tab) e sem os que reordenam a escrita; com limite. */
  function textoLimpo(t, max) {
    let out = '';
    for (const ch of comoTexto(t)) {
      const c = ch.codePointAt(0);
      if (c === 10 || c === 9) { out += ch; continue; }
      if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)) continue;
      out += ch;
      if (out.length >= max) break;
    }
    return out.replace(/\r/g, '');
  }
  const nomeLimpo = (t, max = LIMITES.nome) => textoLimpo(t, max).replace(/[\n\t]+/g, ' ').trim();

  /** Cor: #rgb, #rrggbb, #rrggbbaa (em minúsculas) ou "none". Qualquer outra coisa vira o padrão. */
  function cor(v, padrao) {
    if (v === 'none' || v === 'transparent' || v === null) return 'none';
    const s = comoTexto(v).trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(s)) return s;
    return padrao;
  }

  /** Nome de fonte: letras, números, espaço, hífen, ponto e sublinhado (nada que feche uma string de CSS). */
  function nomeDeFonte(v, padrao = 'sans-serif') {
    const s = comoTexto(v).normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
    return s || padrao;
  }
  /** A fonte para o CSS: genérica sem aspas; as outras entre aspas, com uma genérica de reserva. */
  function cssDaFonte(familia) {
    const f = nomeDeFonte(familia);
    if (GENERICAS.includes(f)) return f === 'casual' || f.startsWith('sans-serif-') ? `${f}, sans-serif` : (f === 'serif-monospace' ? 'serif-monospace, monospace' : f);
    return `"${f}", sans-serif`;
  }

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escAttr = (s) => esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /** Um data: de imagem ou de fonte bem formado (tipo da lista, base64 de verdade, tamanho com limite). */
  function dataUrlValida(v, mimes, max) {
    if (typeof v !== 'string' || v.length > Math.ceil(max * 4 / 3) + 64) return null;
    const m = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(v);
    if (!m || !mimes.includes(m[1])) return null;
    return { mime: m[1], url: v, bytes: Math.floor(m[2].length * 3 / 4) };
  }

  let contador = 0;
  /** Um id curto e único na cena (não é segredo: só não pode repetir). */
  function novoId(prefixo = 'e') {
    contador = (contador + 1) % 1679616;
    const b = new Uint32Array(2);
    const cr = globalThis.crypto && globalThis.crypto.getRandomValues ? globalThis.crypto : null;
    if (cr) cr.getRandomValues(b);
    else { b[0] = Math.floor(Math.random() * 0xffffffff); b[1] = Math.floor(Math.random() * 0xffffffff); }
    return `${prefixo}${(b[0].toString(36) + b[1].toString(36)).slice(0, 8)}${contador.toString(36)}`;
  }
  const ID_OK = /^[A-Za-z0-9_-]{1,40}$/;

  // ---------------------------------------------------------------------------
  // Modelo
  // ---------------------------------------------------------------------------
  function novaCena(nome = 'Meu design') {
    return { formato: FORMATO, versao: VERSAO, nome: nomeLimpo(nome) || 'Meu design', fundo: '#e4e4e7', elementos: [], recursos: {}, fontes: [] };
  }

  function padroes(tipo) {
    const base = { opacidade: 1, rot: 0, visivel: true, travado: false, pai: null };
    switch (tipo) {
      case 'quadro': return { ...base, preenchimento: '#ffffff', contorno: 'none', espessura: 1, raio: 0, recortar: true };
      case 'retangulo': return { ...base, preenchimento: '#d4d4d8', contorno: 'none', espessura: 1, raio: 0, tracejado: '', sombra: null };
      case 'elipse': return { ...base, preenchimento: '#d4d4d8', contorno: 'none', espessura: 1, tracejado: '', sombra: null };
      case 'linha': return { ...base, contorno: '#18181b', espessura: 2, tracejado: '' };
      case 'seta': return { ...base, contorno: '#18181b', espessura: 2, tracejado: '', pontaInicio: false };
      case 'texto': return {
        ...base, texto: 'Texto', fonte: 'sans-serif', tamanho: 24, peso: 400, italico: false, sublinhado: false, riscado: false,
        espacamento: 0, alturaLinha: 1.25, alinhamento: 'esquerda', caixa: 'normal', cor: '#18181b', contorno: 'none', espessura: 0,
        larguraFixa: false, sombra: null,
      };
      case 'caminho': return { ...base, modo: 'lapis', cor: '#18181b', espessura: 3, preenchimento: 'none', fechado: false, pontos: [], nos: [] };
      case 'imagem': return { ...base, recurso: '', ajuste: 'cobrir', raio: 0 };
      default: return base;
    }
  }
  const ESPESSURA_DO_MODO = Object.freeze({ lapis: 3, pincel: 10, marcador: 22, caneta: 2 });

  function sombra(v) {
    if (!v || typeof v !== 'object') return null;
    return { x: num(v.x, 0, -500, 500), y: num(v.y, 4, -500, 500), desfoque: num(v.desfoque, 8, 0, 500), cor: cor(v.cor, '#00000040') };
  }

  /**
   * Um elemento de fora (arquivo, IA, colar) do jeito que o criador aceita: só os campos conhecidos, números com
   * limite, textos limpos. Devolve null se não der para salvar nada dele.
   */
  function validarElemento(e, { recursos = {} } = {}) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    const tipo = comoTexto(e.tipo);
    if (!TIPOS.includes(tipo)) return null;
    const p = padroes(tipo);
    const el = {
      id: typeof e.id === 'string' && ID_OK.test(e.id) ? e.id : novoId(),
      tipo, nome: nomeLimpo(e.nome) || '',
      x: arred(num(e.x, 0)), y: arred(num(e.y, 0)),
      w: arred(num(e.w, 100, tipo === 'linha' || tipo === 'seta' ? -LIMITES.coord : 0)), h: arred(num(e.h, tipo === 'texto' ? 30 : 100, tipo === 'linha' || tipo === 'seta' ? -LIMITES.coord : 0)),
      rot: arred(((num(e.rot, 0, -36000, 36000) % 360) + 540) % 360 - 180),
      opacidade: arred(num(e.opacidade, 1, 0, 1), 3), visivel: bool(e.visivel, true), travado: bool(e.travado, false),
      pai: typeof e.pai === 'string' && ID_OK.test(e.pai) ? e.pai : null,
    };
    if ('preenchimento' in p) el.preenchimento = cor(e.preenchimento, p.preenchimento);
    if ('contorno' in p) el.contorno = cor(e.contorno, p.contorno);
    if ('espessura' in p) el.espessura = arred(num(e.espessura, p.espessura, 0, LIMITES.espessura));
    if ('raio' in p) el.raio = arred(num(e.raio, p.raio, 0, 1e5));
    if ('tracejado' in p) el.tracejado = um(e.tracejado, TRACEJADOS, '');
    if ('sombra' in p) el.sombra = sombra(e.sombra);
    if (tipo === 'quadro') el.recortar = bool(e.recortar, true);
    if (tipo === 'seta') el.pontaInicio = bool(e.pontaInicio, false);
    if (tipo === 'texto') {
      Object.assign(el, {
        texto: textoLimpo(e.texto == null ? p.texto : e.texto, LIMITES.texto), fonte: nomeDeFonte(e.fonte, p.fonte),
        tamanho: arred(num(e.tamanho, p.tamanho, 1, LIMITES.tamanhoFonte)), peso: Math.round(num(e.peso, p.peso, 100, 900) / 100) * 100,
        italico: bool(e.italico, false), sublinhado: bool(e.sublinhado, false), riscado: bool(e.riscado, false),
        espacamento: arred(num(e.espacamento, 0, -100, 500)), alturaLinha: arred(num(e.alturaLinha, p.alturaLinha, 0.5, 5)),
        alinhamento: um(e.alinhamento, ALINHAMENTOS, 'esquerda'), caixa: um(e.caixa, CAIXAS, 'normal'), cor: cor(e.cor, p.cor),
        larguraFixa: bool(e.larguraFixa, false),
      });
      if (el.contorno === 'none') el.espessura = 0;
    }
    if (tipo === 'caminho') {
      el.modo = um(e.modo, MODOS_TRACO, 'lapis');
      el.cor = cor(e.cor, p.cor);
      el.espessura = arred(num(e.espessura, ESPESSURA_DO_MODO[el.modo], 0, LIMITES.espessura));
      el.preenchimento = cor(e.preenchimento, 'none');
      el.fechado = bool(e.fechado, false);
      el.pontos = Array.isArray(e.pontos) ? e.pontos.slice(0, LIMITES.pontos).map((q) => (Array.isArray(q)
        ? [arred(num(q[0], 0)), arred(num(q[1], 0)), arred(num(q[2], 0.5, 0, 1), 3)] : null)).filter(Boolean) : [];
      el.nos = Array.isArray(e.nos) ? e.nos.slice(0, LIMITES.nos).map((n) => {
        if (!n || typeof n !== 'object') return null;
        const x = arred(num(n.x, 0));
        const y = arred(num(n.y, 0));
        return { x, y, ex: arred(num(n.ex, x)), ey: arred(num(n.ey, y)), sx: arred(num(n.sx, x)), sy: arred(num(n.sy, y)) };
      }).filter(Boolean) : [];
      if (el.modo === 'caneta' ? el.nos.length < 1 : el.pontos.length < 1) return null;
    }
    if (tipo === 'imagem') {
      el.recurso = typeof e.recurso === 'string' && ID_OK.test(e.recurso) && recursos[e.recurso] ? e.recurso : '';
      if (!el.recurso) return null;
      el.ajuste = um(e.ajuste, AJUSTES, 'cobrir');
    }
    return el;
  }

  /** Um recurso (imagem embutida): só data: de imagem conhecida. */
  function validarRecurso(r) {
    if (!r || typeof r !== 'object') return null;
    const d = dataUrlValida(r.dados, MIMES_IMAGEM, LIMITES.recurso);
    return d ? { tipo: 'imagem', mime: d.mime, dados: d.url, bytes: d.bytes } : null;
  }

  function validarFonte(f) {
    if (!f || typeof f !== 'object') return null;
    const formato = Object.keys(FORMATOS_FONTE).includes(f.formato) ? f.formato : null;
    if (!formato) return null;
    const d = dataUrlValida(f.dados, [...Object.values(FORMATOS_FONTE), 'application/octet-stream', 'application/font-woff', 'font/sfnt'], LIMITES.fonte);
    const nome = nomeDeFonte(f.nome, '');
    if (!d || !nome || GENERICAS.includes(nome)) return null;
    return { nome, formato, dados: d.url };
  }

  /**
   * Uma cena de fora (um arquivo .design.json, o que a IA gravou): validada inteira. Lança erro só se não for uma
   * cena do criador; o que não presta dentro dela é jogado fora.
   */
  function validarCena(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('isso não é um design do gemini-code');
    if (obj.formato !== undefined && obj.formato !== FORMATO) throw new Error('isso não é um design do gemini-code');
    const cena = novaCena(obj.nome);
    cena.fundo = cor(obj.fundo, cena.fundo);
    let total = 0;
    if (obj.recursos && typeof obj.recursos === 'object' && !Array.isArray(obj.recursos)) {
      for (const [id, r] of Object.entries(obj.recursos)) {
        if (!ID_OK.test(id)) continue;
        const v = validarRecurso(r);
        if (!v || total + v.bytes > LIMITES.recursos) continue;
        total += v.bytes;
        cena.recursos[id] = { tipo: v.tipo, mime: v.mime, dados: v.dados };
      }
    }
    if (Array.isArray(obj.fontes)) {
      let bytesFontes = 0;
      for (const f of obj.fontes.slice(0, 64)) {
        if (cena.fontes.length >= LIMITES.fontes) break;
        const v = validarFonte(f);
        if (!v || cena.fontes.some((x) => x.nome === v.nome)) continue;
        const bytes = Math.floor((v.dados.length - v.dados.indexOf(',') - 1) * 3 / 4);
        if (bytesFontes + bytes > LIMITES.fontesBytes) continue;
        bytesFontes += bytes;
        cena.fontes.push(v);
      }
    }
    const ids = new Set();
    let pontos = 0;
    let nos = 0;
    for (const e of Array.isArray(obj.elementos) ? obj.elementos.slice(0, LIMITES.elementos) : []) {
      const el = validarElemento(e, { recursos: cena.recursos });
      if (!el) continue;
      if (el.tipo === 'caminho') {
        if (pontos + el.pontos.length > LIMITES.pontosTotal || nos + el.nos.length > LIMITES.nosTotal) continue;
        pontos += el.pontos.length;
        nos += el.nos.length;
      }
      if (ids.has(el.id)) el.id = novoId();
      ids.add(el.id);
      cena.elementos.push(el);
    }
    // um "pai" tem de ser um quadro que existe (e nunca o próprio elemento)
    const mapa = new Map(cena.elementos.map((e) => [e.id, e]));
    for (const el of cena.elementos) {
      const pai = el.pai && mapa.get(el.pai);
      if (el.pai && (!pai || pai.tipo !== 'quadro' || el.pai === el.id)) el.pai = null;
    }
    // ciclos de quadro dentro de quadro viram soltos (e a profundidade tem limite)
    for (const el of cena.elementos) {
      const vistos = new Set([el.id]);
      let p = el.pai;
      while (p) {
        if (vistos.has(p) || vistos.size > 32) { el.pai = null; break; }
        vistos.add(p);
        const pai = mapa.get(p);
        p = pai ? pai.pai : null;
      }
    }
    return cena;
  }

  const porId = (cena, id) => cena.elementos.find((e) => e.id === id) || null;

  /** Os filhos de um quadro (e os filhos deles), na ordem da cena. */
  function descendentes(cena, idQuadro) {
    const dentro = new Set([idQuadro]);
    let mudou = true;
    while (mudou) {
      mudou = false;
      for (const e of cena.elementos) if (e.pai && dentro.has(e.pai) && !dentro.has(e.id)) { dentro.add(e.id); mudou = true; }
    }
    dentro.delete(idQuadro);
    return cena.elementos.filter((e) => dentro.has(e.id));
  }

  // ---------------------------------------------------------------------------
  // Geometria
  // ---------------------------------------------------------------------------
  /** A caixa do elemento sem a rotação, com largura e altura positivas. */
  function caixa(el) {
    const x2 = el.x + el.w;
    const y2 = el.y + el.h;
    return { x: Math.min(el.x, x2), y: Math.min(el.y, y2), w: Math.abs(el.w), h: Math.abs(el.h) };
  }
  const centro = (el) => { const c = caixa(el); return { x: c.x + c.w / 2, y: c.y + c.h / 2 }; };

  function girarPonto(px, py, cx, cy, graus) {
    const a = graus * Math.PI / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const dx = px - cx;
    const dy = py - cy;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  }

  /** A caixa que cabe o elemento girado (para a seleção por área e o encaixe). */
  function caixaGirada(el) {
    const c = caixa(el);
    if (!el.rot) return c;
    const m = centro(el);
    const cantos = [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]].map(([x, y]) => girarPonto(x, y, m.x, m.y, el.rot));
    const xs = cantos.map((p) => p.x);
    const ys = cantos.map((p) => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }

  function caixaDeTodos(els) {
    if (!els.length) return null;
    const cs = els.map(caixaGirada);
    const x = Math.min(...cs.map((c) => c.x));
    const y = Math.min(...cs.map((c) => c.y));
    return { x, y, w: Math.max(...cs.map((c) => c.x + c.w)) - x, h: Math.max(...cs.map((c) => c.y + c.h)) - y };
  }

  function distSegmento(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function dentroDoPoligono(px, py, pts) {
    let dentro = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi) dentro = !dentro;
    }
    return dentro;
  }

  /** Os pontos do traço em coordenadas do mundo (para a caneta, amostrando as curvas). */
  function pontosDoMundo(el, amostras = 8) {
    if (el.modo === 'caneta') {
      const out = [];
      const nos = el.nos;
      const seg = (a, b) => {
        for (let k = 0; k <= amostras; k++) {
          const t = k / amostras;
          const u = 1 - t;
          const x = u * u * u * a.x + 3 * u * u * t * a.sx + 3 * u * t * t * b.ex + t * t * t * b.x;
          const y = u * u * u * a.y + 3 * u * u * t * a.sy + 3 * u * t * t * b.ey + t * t * t * b.y;
          out.push([el.x + x, el.y + y]);
        }
      };
      for (let i = 0; i + 1 < nos.length; i++) seg(nos[i], nos[i + 1]);
      if (el.fechado && nos.length > 2) seg(nos[nos.length - 1], nos[0]);
      if (nos.length === 1) out.push([el.x + nos[0].x, el.y + nos[0].y]);
      return out;
    }
    return el.pontos.map(([x, y]) => [el.x + x, el.y + y]);
  }

  /**
   * O toque/clique (px, py, no mundo) pega o elemento? `tol` é a folga em unidades do mundo (o dedo é largo).
   * O ponto é levado para o espaço do elemento (sem a rotação) antes de testar.
   */
  function tocaElemento(el, px, py, tol = 4) {
    if (!el.visivel) return false;
    const m = centro(el);
    const p = el.rot ? girarPonto(px, py, m.x, m.y, -el.rot) : { x: px, y: py };
    const c = caixa(el);
    const meia = (el.espessura || 0) / 2 + tol;
    switch (el.tipo) {
      case 'elipse': {
        const rx = c.w / 2 + tol;
        const ry = c.h / 2 + tol;
        if (rx <= 0 || ry <= 0) return false;
        return ((p.x - m.x) / rx) ** 2 + ((p.y - m.y) / ry) ** 2 <= 1;
      }
      case 'linha':
      case 'seta':
        return distSegmento(p.x, p.y, el.x, el.y, el.x + el.w, el.y + el.h) <= Math.max(meia, 6);
      case 'caminho': {
        const pts = pontosDoMundo(el);
        if (!pts.length) return false;
        if ((el.fechado || el.preenchimento !== 'none') && pts.length > 2 && dentroDoPoligono(p.x, p.y, pts)) return true;
        if (pts.length === 1) return Math.hypot(p.x - pts[0][0], p.y - pts[0][1]) <= meia;
        for (let i = 0; i + 1 < pts.length; i++) if (distSegmento(p.x, p.y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= meia) return true;
        return false;
      }
      default:
        return p.x >= c.x - tol && p.x <= c.x + c.w + tol && p.y >= c.y - tol && p.y <= c.y + c.h + tol;
    }
  }

  /**
   * O elemento no ponto: o de cima primeiro; um quadro só é pego quando nada dentro dele foi (como no Figma).
   * Travados e escondidos não são pegos.
   */
  function elementoEm(cena, px, py, { tol = 4 } = {}) {
    let quadro = null;
    for (let i = cena.elementos.length - 1; i >= 0; i--) {
      const el = cena.elementos[i];
      if (el.travado || !el.visivel || !tocaElemento(el, px, py, tol)) continue;
      if (el.tipo === 'quadro') { if (!quadro) quadro = el; continue; }
      return el;
    }
    return quadro;
  }

  const intersecta = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  const contem = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

  /** A seleção por área: quem cruza a área (ou só quem cabe inteiro, com `inteiro`). Quadros só se couberem inteiros. */
  function selecionarArea(cena, area, { inteiro = false } = {}) {
    return cena.elementos.filter((el) => {
      if (el.travado || !el.visivel) return false;
      const c = caixaGirada(el);
      return el.tipo === 'quadro' || inteiro ? contem(area, c) : intersecta(area, c);
    }).map((el) => el.id);
  }

  /** O quadro mais de cima que contém o centro do elemento (onde ele "mora"), ou null. */
  function quadroPara(cena, el) {
    const m = centro(el);
    const proibidos = new Set([el.id, ...(el.tipo === 'quadro' ? descendentes(cena, el.id).map((d) => d.id) : [])]);
    for (let i = cena.elementos.length - 1; i >= 0; i--) {
      const q = cena.elementos[i];
      if (q.tipo !== 'quadro' || proibidos.has(q.id) || !q.visivel) continue;
      const c = caixa(q);
      if (m.x >= c.x && m.x <= c.x + c.w && m.y >= c.y && m.y <= c.y + c.h) return q.id;
    }
    return null;
  }

  /**
   * Encaixe: a caixa que está sendo movida gruda nas bordas e nos centros das outras (como as guias vermelhas do
   * Figma). @returns {{ dx: number, dy: number, guias: Array<{ eixo: 'x'|'y', pos: number }> }}
   */
  function encaixar(movendo, outras, limiar = 6) {
    const xs = (c) => [c.x, c.x + c.w / 2, c.x + c.w];
    const ys = (c) => [c.y, c.y + c.h / 2, c.y + c.h];
    let melhorX = null;
    let melhorY = null;
    for (const o of outras) {
      for (const a of xs(movendo)) for (const b of xs(o)) { const d = b - a; if (Math.abs(d) <= limiar && (!melhorX || Math.abs(d) < Math.abs(melhorX.d))) melhorX = { d, pos: b }; }
      for (const a of ys(movendo)) for (const b of ys(o)) { const d = b - a; if (Math.abs(d) <= limiar && (!melhorY || Math.abs(d) < Math.abs(melhorY.d))) melhorY = { d, pos: b }; }
    }
    const guias = [];
    if (melhorX) guias.push({ eixo: 'x', pos: melhorX.pos });
    if (melhorY) guias.push({ eixo: 'y', pos: melhorY.pos });
    return { dx: melhorX ? melhorX.d : 0, dy: melhorY ? melhorY.d : 0, guias };
  }

  /**
   * Alinhar: os elementos uns com os outros; um só, com o quadro dele (ou com `ref`).
   * @returns {Object<string, {x: number, y: number}>} as posições novas
   */
  function alinhar(els, modo, ref = null) {
    const alvo = ref || caixaDeTodos(els);
    if (!alvo) return {};
    const out = {};
    for (const el of els) {
      const c = caixaGirada(el);
      let dx = 0;
      let dy = 0;
      if (modo === 'esquerda') dx = alvo.x - c.x;
      else if (modo === 'centro-h') dx = alvo.x + alvo.w / 2 - (c.x + c.w / 2);
      else if (modo === 'direita') dx = alvo.x + alvo.w - (c.x + c.w);
      else if (modo === 'topo') dy = alvo.y - c.y;
      else if (modo === 'centro-v') dy = alvo.y + alvo.h / 2 - (c.y + c.h / 2);
      else if (modo === 'base') dy = alvo.y + alvo.h - (c.y + c.h);
      out[el.id] = { x: arred(el.x + dx), y: arred(el.y + dy) };
    }
    return out;
  }

  /** Distribuir com o mesmo espaço entre eles (3 ou mais), no eixo 'x' ou 'y'. */
  function distribuir(els, eixo) {
    if (els.length < 3) return {};
    const tam = eixo === 'x' ? 'w' : 'h';
    const ordenados = [...els].sort((a, b) => caixaGirada(a)[eixo] - caixaGirada(b)[eixo]);
    const cs = ordenados.map(caixaGirada);
    const ini = cs[0][eixo];
    const fim = cs[cs.length - 1][eixo] + cs[cs.length - 1][tam];
    const ocupado = cs.reduce((s, c) => s + c[tam], 0);
    const espaco = (fim - ini - ocupado) / (els.length - 1);
    const out = {};
    let pos = ini;
    ordenados.forEach((el, i) => {
      const d = pos - cs[i][eixo];
      out[el.id] = { x: arred(el.x + (eixo === 'x' ? d : 0)), y: arred(el.y + (eixo === 'y' ? d : 0)) };
      pos += cs[i][tam] + espaco;
    });
    return out;
  }

  /**
   * Redimensionar pela alça (n, s, e, w, ne, nw, se, sw) até o ponto (no espaço do elemento, sem rotação).
   * `proporcional` mantém a proporção; `doCentro` cresce para os dois lados. @returns {{x,y,w,h}}
   */
  function redimensionar(c0, alca, px, py, { proporcional = false, doCentro = false, minimo = 1 } = {}) {
    let { x, y, w, h } = c0;
    const dir = alca.includes('e') ? 1 : alca.includes('w') ? -1 : 0;
    const vert = alca.includes('s') ? 1 : alca.includes('n') ? -1 : 0;
    if (dir === 1) w = px - x;
    if (dir === -1) { w = x + c0.w - px; x = px; }
    if (vert === 1) h = py - y;
    if (vert === -1) { h = y + c0.h - py; y = py; }
    if (proporcional && c0.w > 0 && c0.h > 0) {
      const r = c0.w / c0.h;
      if (dir && vert) { if (Math.abs(w) / r > Math.abs(h)) h = Math.sign(h || 1) * Math.abs(w) / r; else w = Math.sign(w || 1) * Math.abs(h) * r; }
      else if (dir) h = Math.abs(w) / r;
      else if (vert) w = Math.abs(h) * r;
      if (dir === -1) x = c0.x + c0.w - w;
      if (vert === -1) y = c0.y + c0.h - h;
      if (!dir) x = c0.x + (c0.w - w) / 2;
      if (!vert) y = c0.y + (c0.h - h) / 2;
    }
    if (doCentro) {
      const cx = c0.x + c0.w / 2;
      const cy = c0.y + c0.h / 2;
      if (dir) { const meio = Math.abs(dir === 1 ? px - cx : cx - px); w = meio * 2; x = cx - meio; }
      if (vert) { const meio = Math.abs(vert === 1 ? py - cy : cy - py); h = meio * 2; y = cy - meio; }
    }
    // virou do avesso: normaliza
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    return { x: arred(x), y: arred(y), w: arred(Math.max(minimo, w)), h: arred(Math.max(minimo, h)) };
  }

  /** Muda a caixa de um elemento; num traço, escala os pontos/nós junto. Devolve o elemento novo (não muda o antigo). */
  function comCaixa(el, nova) {
    const c = caixa(el);
    const out = { ...el, x: nova.x, y: nova.y, w: nova.w, h: nova.h };
    if (el.tipo === 'caminho') {
      const sx = c.w ? nova.w / c.w : 1;
      const sy = c.h ? nova.h / c.h : 1;
      out.pontos = el.pontos.map(([x, y, p]) => [arred(x * sx), arred(y * sy), p]);
      out.nos = el.nos.map((n) => ({ x: arred(n.x * sx), y: arred(n.y * sy), ex: arred(n.ex * sx), ey: arred(n.ey * sy), sx: arred(n.sx * sx), sy: arred(n.sy * sy) }));
      if (el.modo !== 'caneta' && (sx !== 1 || sy !== 1)) out.espessura = el.espessura; // o traço não engorda ao esticar
    }
    if (el.tipo === 'linha' || el.tipo === 'seta') {
      // a linha mantém o sentido (de onde para onde)
      out.x = el.w >= 0 ? nova.x : nova.x + nova.w;
      out.y = el.h >= 0 ? nova.y : nova.y + nova.h;
      out.w = el.w >= 0 ? nova.w : -nova.w;
      out.h = el.h >= 0 ? nova.h : -nova.h;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Traços
  // ---------------------------------------------------------------------------
  /** Ramer–Douglas–Peucker: tira os pontos que não mudam o desenho (o dedo manda centenas por segundo). */
  function simplificar(pontos, tol = 0.8) {
    if (pontos.length < 3) return pontos.slice();
    const manter = new Uint8Array(pontos.length);
    manter[0] = 1;
    manter[pontos.length - 1] = 1;
    const pilha = [[0, pontos.length - 1]];
    while (pilha.length) {
      const [a, b] = pilha.pop();
      let maior = 0;
      let idx = -1;
      for (let i = a + 1; i < b; i++) {
        const d = distSegmento(pontos[i][0], pontos[i][1], pontos[a][0], pontos[a][1], pontos[b][0], pontos[b][1]);
        if (d > maior) { maior = d; idx = i; }
      }
      if (idx > 0 && maior > tol) { manter[idx] = 1; pilha.push([a, idx], [idx, b]); }
    }
    return pontos.filter((_, i) => manter[i]);
  }

  /** Chaikin: arredonda os cantos (mantém o começo e o fim). */
  function suavizar(pontos, vezes = 1) {
    let pts = pontos;
    for (let k = 0; k < vezes && pts.length > 2; k++) {
      const out = [pts[0]];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, y0, p0 = 0.5] = pts[i];
        const [x1, y1, p1 = 0.5] = pts[i + 1];
        out.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1, 0.75 * p0 + 0.25 * p1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1, 0.25 * p0 + 0.75 * p1]);
      }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    return pts;
  }

  const n2 = (v) => arred(v, 2);
  /** Um traço fino (lápis, marcador): curvas passando pelos pontos do meio. */
  function dDoTraco(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M${n2(pts[0][0])} ${n2(pts[0][1])}l0.01 0`;
    if (pts.length === 2) return `M${n2(pts[0][0])} ${n2(pts[0][1])}L${n2(pts[1][0])} ${n2(pts[1][1])}`;
    let d = `M${n2(pts[0][0])} ${n2(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += `Q${n2(pts[i][0])} ${n2(pts[i][1])} ${n2(mx)} ${n2(my)}`;
    }
    const u = pts[pts.length - 1];
    return `${d}L${n2(u[0])} ${n2(u[1])}`;
  }

  /**
   * O pincel: a forma preenchida em volta do traço, mais larga onde a caneta apertou mais (a pressão de 0 a 1; mouse e
   * dedo mandam 0.5). Pontas redondas. @returns {string} o "d" de um caminho fechado
   */
  function contornoDoPincel(pts, tamanho, { afinar = 0.6 } = {}) {
    if (!pts.length) return '';
    const largura = (p) => Math.max(0.5, (tamanho / 2) * (1 - afinar + afinar * Math.min(1, Math.max(0, p == null ? 0.5 : p)) * 1.6));
    if (pts.length === 1) {
      const r = largura(pts[0][2]);
      const [x, y] = pts[0];
      return `M${n2(x - r)} ${n2(y)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0Z`;
    }
    const esq = [];
    const dir = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0];
      let dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const r = largura(pts[i][2]);
      esq.push([pts[i][0] - dy * r, pts[i][1] + dx * r]);
      dir.push([pts[i][0] + dy * r, pts[i][1] - dx * r]);
    }
    const rFim = largura(pts[pts.length - 1][2]);
    const rIni = largura(pts[0][2]);
    let d = `M${n2(esq[0][0])} ${n2(esq[0][1])}`;
    for (let i = 1; i < esq.length; i++) d += `L${n2(esq[i][0])} ${n2(esq[i][1])}`;
    const fimD = dir[dir.length - 1];
    d += `A${n2(rFim)} ${n2(rFim)} 0 0 0 ${n2(fimD[0])} ${n2(fimD[1])}`;
    for (let i = dir.length - 2; i >= 0; i--) d += `L${n2(dir[i][0])} ${n2(dir[i][1])}`;
    d += `A${n2(rIni)} ${n2(rIni)} 0 0 0 ${n2(esq[0][0])} ${n2(esq[0][1])}Z`;
    return d;
  }

  /** A caneta de curvas: cada nó com a alça de entrada (ex, ey) e a de saída (sx, sy). */
  function dDosNos(nos, fechado) {
    if (!nos.length) return '';
    let d = `M${n2(nos[0].x)} ${n2(nos[0].y)}`;
    const seg = (a, b) => `C${n2(a.sx)} ${n2(a.sy)} ${n2(b.ex)} ${n2(b.ey)} ${n2(b.x)} ${n2(b.y)}`;
    for (let i = 1; i < nos.length; i++) d += seg(nos[i - 1], nos[i]);
    if (fechado && nos.length > 2) d += `${seg(nos[nos.length - 1], nos[0])}Z`;
    if (nos.length === 1) d += 'l0.01 0';
    return d;
  }

  /** O "d" de um caminho no espaço dele (os pontos são relativos ao x/y do elemento). */
  function dDoCaminho(el) {
    if (el.modo === 'caneta') return dDosNos(el.nos, el.fechado);
    if (el.modo === 'pincel') return contornoDoPincel(el.pontos, el.espessura);
    return dDoTraco(el.pontos);
  }

  /**
   * Fecha um traço desenhado (no mundo): simplifica, mede a caixa e guarda os pontos relativos a ela.
   * @param {Array<[number, number, number]>} pts no mundo
   */
  function caminhoDoTraco(pts, modo, props = {}) {
    const limpos = simplificar(pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), modo === 'pincel' ? 0.5 : 0.8).slice(0, LIMITES.pontos);
    if (!limpos.length) return null;
    const xs = limpos.map((p) => p[0]);
    const ys = limpos.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const el = validarElemento({
      tipo: 'caminho', modo, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y,
      pontos: limpos.map(([px, py, pr]) => [px - x, py - y, pr == null ? 0.5 : pr]), ...props,
    });
    if (el && modo === 'marcador' && props.opacidade === undefined) el.opacidade = 0.45;
    return el;
  }

  /** Fecha uma curva da caneta (nós no mundo) num elemento. */
  function caminhoDosNos(nosMundo, { fechado = false, ...props } = {}) {
    if (!nosMundo.length) return null;
    const xs = nosMundo.flatMap((n) => [n.x, n.ex, n.sx]);
    const ys = nosMundo.flatMap((n) => [n.y, n.ey, n.sy]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return validarElemento({
      tipo: 'caminho', modo: 'caneta', fechado, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y,
      nos: nosMundo.map((n) => ({ x: n.x - x, y: n.y - y, ex: n.ex - x, ey: n.ey - y, sx: n.sx - x, sy: n.sy - y })), ...props,
    });
  }

  /** A ponta da seta: um triângulo no fim (e no começo, se pedido). @returns {string} "d" */
  function dDaSeta(el) {
    const tam = Math.max(8, el.espessura * 4);
    const ponta = (x1, y1, x2, y2) => {
      const a = Math.atan2(y2 - y1, x2 - x1);
      const p1 = [x2 - tam * Math.cos(a - 0.45), y2 - tam * Math.sin(a - 0.45)];
      const p2 = [x2 - tam * Math.cos(a + 0.45), y2 - tam * Math.sin(a + 0.45)];
      return `M${n2(x2)} ${n2(y2)}L${n2(p1[0])} ${n2(p1[1])}L${n2(p2[0])} ${n2(p2[1])}Z`;
    };
    const x2 = el.x + el.w;
    const y2 = el.y + el.h;
    return ponta(el.x, el.y, x2, y2) + (el.pontaInicio ? ponta(x2, y2, el.x, el.y) : '');
  }

  // ---------------------------------------------------------------------------
  // Texto
  // ---------------------------------------------------------------------------
  function aplicarCaixa(t, caixaTexto) {
    if (caixaTexto === 'maiusculas') return t.toLocaleUpperCase('pt-BR');
    if (caixaTexto === 'minusculas') return t.toLocaleLowerCase('pt-BR');
    if (caixaTexto === 'titulo') return t.replace(/(^|[\s(["'«“-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('pt-BR'));
    return t;
  }
  const fonteCss = (el) => `${el.italico ? 'italic ' : ''}${el.peso} ${el.tamanho}px ${cssDaFonte(el.fonte)}`;
  /** Medida aproximada (sem o navegador): ~0,55 da altura por letra. O navegador passa a medida de verdade. */
  const medirAprox = (texto, el) => [...texto].length * el.tamanho * 0.55 + Math.max(0, [...texto].length - 1) * el.espacamento;

  /** As linhas do texto: as quebras de quem escreveu e, com largura fixa, a quebra por palavra. */
  function linhasDoTexto(el, medir = medirAprox) {
    const brutas = aplicarCaixa(el.texto, el.caixa).split('\n');
    if (!el.larguraFixa) return brutas;
    const max = Math.abs(el.w);
    const out = [];
    for (const linha of brutas) {
      const palavras = linha.split(/(\s+)/);
      let atual = '';
      for (const p of palavras) {
        const tentativa = atual + p;
        if (atual && medir(tentativa.trimEnd(), el) > max && p.trim()) { out.push(atual.trimEnd()); atual = p.trimStart(); } else atual = tentativa;
      }
      out.push(atual);
    }
    return out;
  }

  /** A caixa que o texto ocupa (largura automática: a linha mais comprida). */
  function caixaDoTexto(el, medir = medirAprox) {
    const linhas = linhasDoTexto(el, medir);
    const w = el.larguraFixa ? Math.abs(el.w) : Math.max(4, ...linhas.map((l) => medir(l, el)));
    return { w: arred(w), h: arred(Math.max(1, linhas.length) * el.tamanho * el.alturaLinha) };
  }

  // ---------------------------------------------------------------------------
  // Histórico (desfazer/refazer): retratos dos elementos (as imagens e as fontes ficam fora: só se acrescentam)
  // ---------------------------------------------------------------------------
  function criarHistorico({ limite = 150 } = {}) {
    let pilha = [];
    let pos = -1;
    return {
      registrar(retrato) {
        if (pos >= 0 && pilha[pos] === retrato) return false;
        pilha = pilha.slice(0, pos + 1);
        pilha.push(retrato);
        if (pilha.length > limite) pilha.shift();
        pos = pilha.length - 1;
        return true;
      },
      desfazer() { if (pos <= 0) return null; pos -= 1; return pilha[pos]; },
      refazer() { if (pos >= pilha.length - 1) return null; pos += 1; return pilha[pos]; },
      podeDesfazer: () => pos > 0,
      podeRefazer: () => pos < pilha.length - 1,
      recomecar(retrato) { pilha = [retrato]; pos = 0; },
      get tamanho() { return pilha.length; },
    };
  }
  const retrato = (cena) => JSON.stringify(cena.elementos);

  // ---------------------------------------------------------------------------
  // Exportar: SVG
  // ---------------------------------------------------------------------------
  const DASH = (el) => (el.tracejado === 'traco' ? `${n2(el.espessura * 3)} ${n2(el.espessura * 2)}` : el.tracejado === 'ponto' ? `0.01 ${n2(el.espessura * 2)}` : '');
  const corSvg = (c) => (c === 'none' ? 'none' : c.length === 9 ? c.slice(0, 7) : c);
  const opacidadeDaCor = (c) => (c && c.length === 9 ? arred(parseInt(c.slice(7), 16) / 255, 3) : 1);

  function atributosDePintura(el, { preencher = true } = {}) {
    const a = [];
    if (preencher) {
      const f = el.tipo === 'caminho' ? (el.modo === 'pincel' ? el.cor : el.preenchimento) : el.preenchimento;
      a.push(`fill="${escAttr(corSvg(f || 'none'))}"`);
      if (f && opacidadeDaCor(f) < 1) a.push(`fill-opacity="${opacidadeDaCor(f)}"`);
    } else a.push('fill="none"');
    const s = el.tipo === 'caminho' ? (el.modo === 'pincel' ? 'none' : el.cor) : el.contorno;
    if (s && s !== 'none' && el.espessura > 0) {
      a.push(`stroke="${escAttr(corSvg(s))}"`, `stroke-width="${n2(el.espessura)}"`);
      if (opacidadeDaCor(s) < 1) a.push(`stroke-opacity="${opacidadeDaCor(s)}"`);
      if (el.tipo === 'caminho' || el.tipo === 'linha' || el.tipo === 'seta') a.push('stroke-linecap="round"', 'stroke-linejoin="round"');
      const dash = el.tracejado ? DASH(el) : '';
      if (dash) a.push(`stroke-dasharray="${dash}"`);
    }
    return a.join(' ');
  }

  function transformacao(el) {
    if (!el.rot) return '';
    const m = centro(el);
    return ` transform="rotate(${n2(el.rot)} ${n2(m.x)} ${n2(m.y)})"`;
  }

  /**
   * Um elemento em SVG (coordenadas do mundo). `medir` mede texto (no navegador, a medida de verdade).
   * `defs` recebe o que precisa ir no <defs> (sombras, recortes).
   */
  function elementoSvg(el, cena, { medir = medirAprox, defs = [] } = {}) {
    if (!el.visivel) return '';
    const op = el.opacidade < 1 ? ` opacity="${el.opacidade}"` : '';
    const sombraAttr = () => {
      if (!el.sombra) return '';
      const id = `s-${el.id}`;
      defs.push(`<filter id="${escAttr(id)}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${n2(el.sombra.x)}" dy="${n2(el.sombra.y)}" stdDeviation="${n2(el.sombra.desfoque / 2)}" flood-color="${escAttr(corSvg(el.sombra.cor))}" flood-opacity="${opacidadeDaCor(el.sombra.cor)}"/></filter>`);
      return ` filter="url(#${escAttr(id)})"`;
    };
    const c = caixa(el);
    const tr = transformacao(el);
    switch (el.tipo) {
      case 'quadro':
      case 'retangulo':
        return `<rect x="${n2(c.x)}" y="${n2(c.y)}" width="${n2(c.w)}" height="${n2(c.h)}"${el.raio ? ` rx="${n2(el.raio)}"` : ''} ${atributosDePintura(el)}${op}${tr}${el.tipo === 'retangulo' ? sombraAttr() : ''}/>`;
      case 'elipse':
        return `<ellipse cx="${n2(c.x + c.w / 2)}" cy="${n2(c.y + c.h / 2)}" rx="${n2(c.w / 2)}" ry="${n2(c.h / 2)}" ${atributosDePintura(el)}${op}${tr}${sombraAttr()}/>`;
      case 'linha':
        return `<line x1="${n2(el.x)}" y1="${n2(el.y)}" x2="${n2(el.x + el.w)}" y2="${n2(el.y + el.h)}" ${atributosDePintura(el, { preencher: false })}${op}${tr}/>`;
      case 'seta': {
        const cs = corSvg(el.contorno);
        return `<g${op}${tr}><line x1="${n2(el.x)}" y1="${n2(el.y)}" x2="${n2(el.x + el.w)}" y2="${n2(el.y + el.h)}" ${atributosDePintura(el, { preencher: false })}/><path d="${dDaSeta(el)}" fill="${escAttr(cs)}" stroke="${escAttr(cs)}" stroke-width="${n2(Math.max(1, el.espessura / 2))}" stroke-linejoin="round"/></g>`;
      }
      case 'caminho':
        return `<path d="${dDoCaminho(el)}" transform="translate(${n2(el.x)} ${n2(el.y)})${el.rot ? ` rotate(${n2(el.rot)} ${n2(c.w / 2)} ${n2(c.h / 2)})` : ''}" ${atributosDePintura(el, { preencher: el.modo === 'pincel' || el.fechado || el.preenchimento !== 'none' })}${op}/>`;
      case 'imagem': {
        const r = cena.recursos[el.recurso];
        if (!r) return '';
        const ajuste = el.ajuste === 'esticar' ? 'none' : el.ajuste === 'conter' ? 'xMidYMid meet' : 'xMidYMid slice';
        let recorte = '';
        if (el.raio) {
          const id = `r-${el.id}`;
          defs.push(`<clipPath id="${escAttr(id)}"><rect x="${n2(c.x)}" y="${n2(c.y)}" width="${n2(c.w)}" height="${n2(c.h)}" rx="${n2(el.raio)}"/></clipPath>`);
          recorte = ` clip-path="url(#${escAttr(id)})"`;
        }
        return `<image href="${escAttr(r.dados)}" x="${n2(c.x)}" y="${n2(c.y)}" width="${n2(c.w)}" height="${n2(c.h)}" preserveAspectRatio="${ajuste}"${recorte}${op}${tr}/>`;
      }
      case 'texto': {
        const linhas = linhasDoTexto(el, medir);
        const anchor = el.alinhamento === 'centro' ? 'middle' : el.alinhamento === 'direita' ? 'end' : 'start';
        const largura = el.larguraFixa ? Math.abs(el.w) : Math.max(4, ...linhas.map((l) => medir(l, el)));
        const tx = anchor === 'middle' ? c.x + largura / 2 : anchor === 'end' ? c.x + largura : c.x;
        const deco = [el.sublinhado ? 'underline' : '', el.riscado ? 'line-through' : ''].filter(Boolean).join(' ');
        const passo = el.tamanho * el.alturaLinha;
        const base = c.y + (passo - el.tamanho) / 2 + el.tamanho * 0.8;
        const spans = linhas.map((l, i) => `<tspan x="${n2(tx)}" y="${n2(base + i * passo)}">${esc(l) || ' '}</tspan>`).join('');
        const contorno = el.contorno !== 'none' && el.espessura > 0 ? ` stroke="${escAttr(corSvg(el.contorno))}" stroke-width="${n2(el.espessura)}" paint-order="stroke"` : '';
        return `<text font-family="${escAttr(cssDaFonte(el.fonte))}" font-size="${n2(el.tamanho)}" font-weight="${el.peso}"${el.italico ? ' font-style="italic"' : ''}${deco ? ` text-decoration="${deco}"` : ''}${el.espacamento ? ` letter-spacing="${n2(el.espacamento)}"` : ''} text-anchor="${anchor}" fill="${escAttr(corSvg(el.cor))}"${opacidadeDaCor(el.cor) < 1 ? ` fill-opacity="${opacidadeDaCor(el.cor)}"` : ''}${contorno} xml:space="preserve"${op}${tr}${sombraAttr()}>${spans}</text>`;
      }
      default:
        return '';
    }
  }

  function fontFaces(cena, usadas) {
    return cena.fontes.filter((f) => !usadas || usadas.has(f.nome))
      .map((f) => `@font-face{font-family:"${f.nome}";src:url(${f.dados}) format("${f.formato}");font-display:swap}`).join('');
  }

  /** O que entra numa exportação: um quadro (ele e o que mora nele) ou tudo. */
  function paraExportar(cena, idQuadro) {
    if (!idQuadro) return { els: cena.elementos.filter((e) => e.visivel), area: caixaDeTodos(cena.elementos.filter((e) => e.visivel)) };
    const q = porId(cena, idQuadro);
    if (!q || q.tipo !== 'quadro') throw new Error('esse quadro não existe');
    return { els: [q, ...descendentes(cena, q.id)].filter((e) => e.visivel), area: caixa(q), quadro: q };
  }

  /** A cena (ou um quadro) em SVG, com as fontes enviadas embutidas. */
  function paraSVG(cena, { quadro = null, medir = medirAprox, margem = 0 } = {}) {
    const { els, area, quadro: q } = paraExportar(cena, quadro);
    const a = area || { x: 0, y: 0, w: 100, h: 100 };
    const x = a.x - margem;
    const y = a.y - margem;
    const w = Math.max(1, a.w + margem * 2);
    const h = Math.max(1, a.h + margem * 2);
    const defs = [];
    const corpo = els.map((el) => elementoSvg(el, cena, { medir, defs })).join('');
    const usadas = new Set(els.filter((e) => e.tipo === 'texto').map((e) => e.fonte));
    const estilo = fontFaces(cena, usadas);
    let conteudo = corpo;
    if (q && q.recortar) {
      defs.push(`<clipPath id="recorte-quadro"><rect x="${n2(a.x)}" y="${n2(a.y)}" width="${n2(a.w)}" height="${n2(a.h)}"${q.raio ? ` rx="${n2(q.raio)}"` : ''}/></clipPath>`);
      conteudo = `<g clip-path="url(#recorte-quadro)">${corpo}</g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w)}" height="${n2(h)}" viewBox="${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)}">`
      + `${estilo ? `<style>${estilo}</style>` : ''}${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${conteudo}</svg>`;
  }

  // ---------------------------------------------------------------------------
  // Exportar: site (HTML de um arquivo só, que acompanha a largura da tela)
  // ---------------------------------------------------------------------------
  const pct = (v, total) => `${arred((v / (total || 1)) * 100, 4)}%`;
  const cqw = (v, largura) => `${arred((v / (largura || 1)) * 100, 4)}cqw`;
  const corCss = (c) => {
    if (c === 'none') return 'transparent';
    if (c.length === 9) return `rgba(${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${opacidadeDaCor(c)})`;
    return c;
  };

  function elementoHtml(el, cena, q, medir) {
    const fx = q.x;
    const fy = q.y;
    const W = q.w;
    const H = q.h;
    const c = caixa(el);
    const estilo = [`left:${pct(c.x - fx, W)}`, `top:${pct(c.y - fy, H)}`, `width:${pct(c.w, W)}`, `height:${pct(c.h, H)}`];
    if (el.rot) estilo.push(`transform:rotate(${n2(el.rot)}deg)`);
    if (el.opacidade < 1) estilo.push(`opacity:${el.opacidade}`);
    const sombraCss = el.sombra ? `${cqw(el.sombra.x, W)} ${cqw(el.sombra.y, W)} ${cqw(el.sombra.desfoque, W)} ${corCss(el.sombra.cor)}` : '';
    const svgDe = (conteudo) => `<svg class="el" style="${escAttr(estilo.join(';'))};overflow:visible" viewBox="${n2(c.x)} ${n2(c.y)} ${n2(Math.max(c.w, 0.01))} ${n2(Math.max(c.h, 0.01))}" preserveAspectRatio="none" aria-hidden="true">${conteudo}</svg>`;
    switch (el.tipo) {
      case 'retangulo':
      case 'elipse': {
        estilo.push(`background:${corCss(el.preenchimento)}`);
        if (el.contorno !== 'none' && el.espessura > 0) estilo.push(`border:${cqw(el.espessura, W)} ${el.tracejado === 'traco' ? 'dashed' : el.tracejado === 'ponto' ? 'dotted' : 'solid'} ${corCss(el.contorno)}`);
        estilo.push(`border-radius:${el.tipo === 'elipse' ? '50%' : cqw(el.raio || 0, W)}`);
        if (sombraCss) estilo.push(`box-shadow:${sombraCss}`);
        return `<div class="el" style="${escAttr(estilo.join(';'))}"></div>`;
      }
      case 'linha':
      case 'seta':
      case 'caminho': {
        // o desenho vai como SVG no lugar dele (as coordenadas do mundo, esticadas para a caixa)
        const semGiro = { ...el, rot: 0 };
        return svgDe(elementoSvg(semGiro, cena, { medir }));
      }
      case 'imagem': {
        const r = cena.recursos[el.recurso];
        if (!r) return '';
        estilo.push(`object-fit:${el.ajuste === 'conter' ? 'contain' : el.ajuste === 'esticar' ? 'fill' : 'cover'}`);
        if (el.raio) estilo.push(`border-radius:${cqw(el.raio, W)}`);
        return `<img class="el" style="${escAttr(estilo.join(';'))}" src="${escAttr(r.dados)}" alt="${escAttr(el.nome || '')}">`;
      }
      case 'texto': {
        const deco = [el.sublinhado ? 'underline' : '', el.riscado ? 'line-through' : ''].filter(Boolean).join(' ');
        estilo.push(`font-family:${cssDaFonte(el.fonte)}`, `font-size:${cqw(el.tamanho, W)}`, `font-weight:${el.peso}`, `line-height:${el.alturaLinha}`,
          `color:${corCss(el.cor)}`, `text-align:${{ esquerda: 'left', centro: 'center', direita: 'right', justificado: 'justify' }[el.alinhamento]}`,
          `white-space:${el.larguraFixa ? 'pre-wrap' : 'pre'}`, 'overflow-wrap:break-word', 'margin:0');
        if (el.italico) estilo.push('font-style:italic');
        if (deco) estilo.push(`text-decoration:${deco}`);
        if (el.espacamento) estilo.push(`letter-spacing:${cqw(el.espacamento, W)}`);
        if (el.caixa !== 'normal') estilo.push(`text-transform:${{ maiusculas: 'uppercase', minusculas: 'lowercase', titulo: 'capitalize' }[el.caixa]}`);
        if (el.contorno !== 'none' && el.espessura > 0) estilo.push(`-webkit-text-stroke:${cqw(el.espessura, W)} ${corCss(el.contorno)}`, 'paint-order:stroke fill');
        if (sombraCss) estilo.push(`text-shadow:${sombraCss}`);
        if (!el.larguraFixa) { estilo.splice(2, 1, `width:auto`); }
        const tag = el.tamanho >= 32 ? 'h2' : 'p';
        return `<${tag} class="el" style="${escAttr(estilo.join(';'))}">${esc(el.texto)}</${tag}>`;
      }
      case 'quadro': {
        // um quadro dentro de outro: uma caixa com o fundo dele
        estilo.push(`background:${corCss(el.preenchimento)}`, `border-radius:${cqw(el.raio || 0, W)}`);
        if (el.recortar) estilo.push('overflow:hidden');
        return `<div class="el" style="${escAttr(estilo.join(';'))}"></div>`;
      }
      default:
        return '';
    }
  }

  /**
   * O design como um site de um arquivo só: cada quadro de cima vira uma parte da página, na ordem de cima para
   * baixo. Tudo fica na proporção do quadro e acompanha a largura da tela (unidades do contêiner, "cqw").
   */
  function paraHTML(cena, { quadro = null, titulo = '', medir = medirAprox } = {}) {
    const quadros = quadro ? [paraExportar(cena, quadro).quadro]
      : cena.elementos.filter((e) => e.tipo === 'quadro' && !e.pai && e.visivel).sort((a, b) => a.y - b.y || a.x - b.x);
    const secoes = [];
    const usadas = new Set();
    const lista = quadros.length ? quadros : [null];
    for (const q of lista) {
      let area;
      let els;
      let fundo = '#ffffff';
      if (q) {
        area = caixa(q);
        els = descendentes(cena, q.id).filter((e) => e.visivel);
        fundo = q.preenchimento;
      } else {
        els = cena.elementos.filter((e) => e.visivel && e.tipo !== 'quadro');
        area = caixaDeTodos(els) || { x: 0, y: 0, w: 1, h: 1 };
      }
      for (const e of els) if (e.tipo === 'texto') usadas.add(e.fonte);
      const conteudo = els.map((e) => elementoHtml(e, cena, area, medir)).join('\n    ');
      const nomeSecao = q && q.nome ? ` aria-label="${escAttr(q.nome)}"` : '';
      secoes.push(`  <section class="quadro"${nomeSecao} style="${escAttr(`max-width:${n2(area.w)}px;aspect-ratio:${n2(area.w)} / ${n2(area.h)};background:${corCss(fundo)}`)}">\n    ${conteudo}\n  </section>`);
    }
    const t = esc(nomeLimpo(titulo || cena.nome) || 'Meu site');
    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="gemini-code design">
<title>${t}</title>
<style>
${fontFaces(cena, usadas)}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#ffffff}
.quadro{position:relative;width:100%;margin:0 auto;overflow:hidden;container-type:inline-size}
.el{position:absolute;margin:0}
img.el{display:block}
</style>
</head>
<body>
<main>
${secoes.join('\n')}
</main>
</body>
</html>
`;
  }

  // ---------------------------------------------------------------------------
  // Para a IA: o design em texto curto (sem as imagens e as fontes)
  // ---------------------------------------------------------------------------
  /**
   * A cena em texto para a IA: um elemento por linha (id, tipo, caixa, texto, fonte, cores). Com `quadro`, só ele e o
   * que mora nele, com as coordenadas relativas ao canto do quadro (as mesmas que a ferramenta "design" aceita).
   */
  function resumoParaIA(cena, { max = 12000, quadro = null } = {}) {
    let els = cena.elementos;
    let ox = 0;
    let oy = 0;
    const linhas = [];
    if (quadro) {
      const q = porId(cena, quadro);
      if (!q || q.tipo !== 'quadro') throw new Error('esse quadro não existe');
      els = [q, ...descendentes(cena, q.id)];
      ox = q.x;
      oy = q.y;
      linhas.push(`Design "${cena.nome}", quadro ${q.id} "${q.nome}" (${n2(q.w)} x ${n2(q.h)}): ${els.length - 1} elemento(s) dentro. Coordenadas relativas ao canto de cima à esquerda do quadro.`);
    } else {
      const quadros = cena.elementos.filter((e) => e.tipo === 'quadro' && !e.pai);
      linhas.push(`Design "${cena.nome}": ${cena.elementos.length} elemento(s)${quadros.length ? `, ${quadros.length} quadro(s)` : ''}. Coordenadas do desenho.`);
    }
    if (cena.fontes.length) linhas.push(`Fontes enviadas: ${cena.fontes.map((f) => f.nome).join(', ')}.`);
    const desc = (el) => {
      const c = caixa(el);
      const partes = [`${el.id} ${el.tipo}${el.nome ? ` "${el.nome}"` : ''}`, ehLinhaOuSeta(el)
        ? `x=${n2(el.x - ox)} y=${n2(el.y - oy)} até x=${n2(el.x + el.w - ox)} y=${n2(el.y + el.h - oy)}`
        : `x=${n2(c.x - ox)} y=${n2(c.y - oy)} w=${n2(c.w)} h=${n2(c.h)}`];
      if (el.tipo === 'texto') partes.push(el.larguraFixa ? 'largura fixa' : 'largura do texto', `alinhamento=${el.alinhamento}`);
      if (el.rot) partes.push(`rot=${el.rot}`);
      if (el.pai) partes.push(`dentro de ${el.pai}`);
      if (el.tipo === 'texto') partes.push(`texto=${JSON.stringify(el.texto.slice(0, 200))}`, `fonte=${el.fonte} ${el.tamanho}px peso ${el.peso}`, `cor=${el.cor}`);
      else if (el.tipo === 'caminho') partes.push(`traço ${el.modo}${el.modo === 'caneta' ? ` (${el.nos.length} nós)` : ` (${el.pontos.length} pontos)`}`, `cor=${el.cor}`);
      else if (el.tipo === 'imagem') partes.push(`imagem embutida (ajuste=${el.ajuste}${el.raio ? `, cantos ${el.raio}` : ''})`);
      else if (el.preenchimento) partes.push(`fundo=${el.preenchimento}${el.raio ? ` cantos=${el.raio}` : ''}`);
      if (el.contorno && el.contorno !== 'none' && el.tipo !== 'texto') partes.push(`${ehLinhaOuSeta(el) ? 'cor' : 'borda'}=${el.contorno} ${el.espessura}px`);
      if (el.opacidade < 1) partes.push(`opacidade=${el.opacidade}`);
      if (!el.visivel) partes.push('escondido');
      if (el.travado) partes.push('travado');
      return partes.join(' · ');
    };
    let tamanho = linhas.join('\n').length;
    for (let i = 0; i < els.length; i++) {
      const l = `- ${desc(els[i])}`;
      tamanho += l.length + 1;
      if (tamanho > max) { linhas.push(`… (mais ${els.length - i} elemento(s): veja um quadro por vez)`); break; }
      linhas.push(l);
    }
    return linhas.join('\n');
  }
  const ehLinhaOuSeta = (el) => el.tipo === 'linha' || el.tipo === 'seta';

  return Object.freeze({
    FORMATO, VERSAO, LIMITES, TIPOS, MODOS_TRACO, ALINHAMENTOS, CAIXAS, AJUSTES, MIMES_IMAGEM, FORMATOS_FONTE, GENERICAS,
    FONTES_DO_SISTEMA, QUADROS_PRONTOS, ESPESSURA_DO_MODO,
    textoLimpo, nomeLimpo, cor, nomeDeFonte, cssDaFonte, esc, escAttr, dataUrlValida, novoId,
    novaCena, padroes, validarElemento, validarRecurso, validarFonte, validarCena, porId, descendentes,
    caixa, centro, girarPonto, caixaGirada, caixaDeTodos, distSegmento, tocaElemento, elementoEm, selecionarArea, quadroPara,
    encaixar, alinhar, distribuir, redimensionar, comCaixa, pontosDoMundo,
    simplificar, suavizar, dDoTraco, contornoDoPincel, dDosNos, dDoCaminho, caminhoDoTraco, caminhoDosNos, dDaSeta,
    aplicarCaixa, fonteCss, medirAprox, linhasDoTexto, caixaDoTexto,
    criarHistorico, retrato, elementoSvg, paraSVG, paraHTML, resumoParaIA, corCss,
  });
});
