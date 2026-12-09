/* musica-nucleo.js (v0.67.0) — o núcleo do estúdio de música do gemini-code: a música (faixas, instrumentos e
 * notas), a validação de tudo o que vem de fora (a página, a IA, um arquivo .json ou .mid), a teoria (escalas,
 * acordes, campo harmônico), o compositor por estilo, os instrumentos sintetizados (o mesmo som na página e no
 * terminal), o WAV e o MIDI, e a análise de áudio: volume, andamento, tom, a melodia cantada virando notas, e o
 * "instrumento copiado" de uma gravação (a nota de uma gravação vira um instrumento que toca qualquer nota).
 * Puro: sem DOM, sem rede. Roda no navegador (window.MusicaNucleo) e no Node (require), e é testado no Node.
 * Nada de fora passa sem o validador: números com limite, textos sem controles, só os campos conhecidos. */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    raiz.MusicaNucleo = api;
    // num Web Worker (a página toca e analisa sem travar a tela): { id, tipo, ... } -> { id, ok, r } (api.trabalhar)
    if (typeof raiz.importScripts === 'function' && typeof raiz.postMessage === 'function' && typeof document === 'undefined') {
      raiz.onmessage = (ev) => {
        const m = ev.data || {};
        try {
          const { r, transferir } = api.trabalhar(m);
          raiz.postMessage({ id: m.id, ok: true, r }, transferir);
        } catch (e) { raiz.postMessage({ id: m.id, ok: false, erro: String((e && e.message) || e) }); }
      };
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // v0.92.0: só o que é DA tabela. "constructor", "toString" e "__proto__" vinham do Object: passavam como instrumento
  // e escala numa música de fora, e compor({ estilo: "constructor" }) quebrava ("Cannot read properties of undefined").
  function daTabela(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  const LIMITES = Object.freeze({
    faixas: 8, notas: 2000, compassos: Object.freeze([1, 64]), bpm: Object.freeze([40, 220]), compasso: Object.freeze([2, 7]),
    titulo: 60, nome: 30, amostraSegundos: 3, amostraTaxa: Object.freeze([8000, 48000]), segundosAnalise: 360,
    segundosMelodia: 60, eventosMidi: 200000, faixasMidi: 32,
  });
  const DIVISOES = Object.freeze([2, 3, 4]); // passos por tempo: colcheia, tercina, semicolcheia
  const INSTRUMENTOS = Object.freeze({
    piano: 'Piano', eletrico: 'Piano elétrico', sintetizador: 'Sintetizador', baixo: 'Baixo', pad: 'Cordas (pad)',
    violao: 'Violão', sino: 'Sino', bateria: 'Bateria', amostra: 'Instrumento copiado',
  });
  // o programa General MIDI de cada instrumento (o MIDI exportado abre com um som parecido em qualquer programa)
  const PROGRAMA_GM = Object.freeze({ piano: 0, eletrico: 4, sintetizador: 81, baixo: 33, pad: 48, violao: 24, sino: 14, amostra: 0 });
  // as peças da bateria pelas notas do General MIDI (canal 10)
  // v0.95.0: três tons (agudo, médio e grave), os das viradas do compositor
  const BATERIA = Object.freeze({
    36: 'Bumbo', 38: 'Caixa', 37: 'Aro', 39: 'Palmas', 42: 'Chimbal fechado', 46: 'Chimbal aberto', 50: 'Tom agudo', 45: 'Tom médio', 43: 'Tom grave', 49: 'Prato',
  });
  const PECAS = Object.freeze([36, 38, 37, 39, 42, 46, 50, 45, 43, 49]);
  const NOMES = Object.freeze(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']);
  const NOMES_PT = Object.freeze(['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si']);
  // os mesmos com bemol, para os tons que se escrevem com bemol (Fá, Sib, Mib... maior; Ré, Sol, Dó... menor)
  const NOMES_B = Object.freeze(['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']);
  const NOMES_PT_B = Object.freeze(['Dó', 'Réb', 'Ré', 'Mib', 'Mi', 'Fá', 'Solb', 'Sol', 'Láb', 'Lá', 'Sib', 'Si']);
  const ESCALAS = Object.freeze({
    maior: Object.freeze([0, 2, 4, 5, 7, 9, 11]),
    menor: Object.freeze([0, 2, 3, 5, 7, 8, 10]),
    'menor-harmonica': Object.freeze([0, 2, 3, 5, 7, 8, 11]),
    pentatonica: Object.freeze([0, 2, 4, 7, 9]),
    'pentatonica-menor': Object.freeze([0, 3, 5, 7, 10]),
    blues: Object.freeze([0, 3, 5, 6, 7, 10]),
    dorica: Object.freeze([0, 2, 3, 5, 7, 9, 10]),
    mixolidia: Object.freeze([0, 2, 4, 5, 7, 9, 10]),
  });
  const ACORDES = Object.freeze({
    '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], '7M': [0, 4, 7, 11], m7: [0, 3, 7, 10],
    dim: [0, 3, 6], 'º': [0, 3, 6], '°': [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], 'ø': [0, 3, 6, 10], aug: [0, 4, 8], '+': [0, 4, 8],
    sus2: [0, 2, 7], sus4: [0, 5, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 9: [0, 4, 7, 10, 14], add9: [0, 4, 7, 14], m9: [0, 3, 7, 10, 14],
  });

  // controles C0/C1, de largura zero e de direção (bidi), montados pelo código do caractere (nenhum invisível no fonte)
  const faixa = (a, b) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`;
  const CONTROLES = new RegExp(`[${faixa(0, 31)}${faixa(127, 159)}${faixa(0x200b, 0x200f)}${faixa(0x202a, 0x202e)}${faixa(0x2060, 0x2069)}${String.fromCharCode(0xfeff)}${String.fromCharCode(0x061c)}]`, 'g');
  // v0.92.0: só texto ou número viram texto; um objeto, uma lista ou um booleano vira '' (String() de um objeto vindo de
  // um JSON dava "[object Object]" no resultado, ou quebrava com o erro interno do V8)
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
  // o mesmo para números: só número ou texto ("12"); o resto é NaN (Number() de um objeto também quebrava)
  const numeroDe = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  /** Numa linha só, sem controles, espaços juntados, cortado em `max`. */
  function linha(t, max) {
    return comoTexto(t).replace(CONTROLES, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
  /** Número dentro do limite (ou o padrão, se não for número). */
  function numero(v, min, max, padrao) {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? limitar(n, min, max) : padrao;
  }
  const inteiro = (v, min, max, padrao) => Math.round(numero(v, min, max, padrao));

  // ---------------------------------------------------------------------------
  // Teoria: nomes de notas, escalas, acordes e campo harmônico
  // ---------------------------------------------------------------------------
  /** 60 -> "Dó 4" (pt) ou "C4" (`curto`); com `bemol`, 63 -> "Mib 4" em vez de "Ré# 4". */
  function nomeDaNota(n, { curto = false, bemol = false } = {}) {
    const k = Math.round(n);
    const oitava = Math.floor(k / 12) - 1;
    const c = ((k % 12) + 12) % 12;
    return curto ? `${(bemol ? NOMES_B : NOMES)[c]}${oitava}` : `${(bemol ? NOMES_PT_B : NOMES_PT)[c]} ${oitava}`;
  }
  const RAIZES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11, do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
  const semAcento = (t) => comoTexto(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  /** A classe da nota (0-11) de "C", "C#", "Db", "Dó", "Fá#", "Sib"... ou null. */
  function classeDaNota(t) {
    const m = /^(do|re|mi|fa|sol|la|si|[a-g])\s*([#b♯♭]?)$/i.exec(semAcento(comoTexto(t).trim()));
    if (!m) return null;
    const base = RAIZES[m[1].toLowerCase()];
    const ac = m[2] === '#' || m[2] === '♯' ? 1 : (m[2] === 'b' || m[2] === '♭' ? -1 : 0);
    return (base + ac + 12) % 12;
  }
  /** "C4", "Dó#3", "A" (oitava 4) -> número MIDI; null se não for nota. */
  function notaDoNome(t) {
    const m = /^(.+?)\s*(-?\d)?$/.exec(comoTexto(t).trim());
    if (!m) return null;
    const c = classeDaNota(m[1]);
    if (c === null) return null;
    const oitava = m[2] === undefined ? 4 : Number(m[2]);
    const n = (oitava + 1) * 12 + c;
    return n >= 0 && n <= 127 ? n : null;
  }
  /** O tom se escreve com bemol? (escrito com "b", ou um tom de armadura com bemóis: Fá, Sib, Mib, Láb, Réb, Solb maior;
   * Ré, Sol, Dó, Fá, Sib, Mib menor) */
  function comBemol(tom, escala = 'maior') {
    const c = classeDaNota(tom);
    if (c === null) return false;
    if (/^[a-g](b|♭)$/i.test(comoTexto(tom).trim()) || /^(do|re|mi|fa|sol|la|si)\s*(b|♭)$/i.test(semAcento(comoTexto(tom).trim()))) return true;
    if (/#|♯/.test(comoTexto(tom))) return false;
    return /menor|dorica/.test(comoTexto(escala)) ? [2, 7, 0, 5, 10, 3].includes(c) : [5, 10, 3, 8, 1, 6].includes(c);
  }
  /** O nome da tônica no jeito do tom: "Mib", "Fá#", "Dó". */
  function nomeDoTom(tom, escala = 'maior', { curto = false } = {}) {
    const c = classeDaNota(tom);
    if (c === null) return '';
    const b = comBemol(tom, escala);
    return curto ? (b ? NOMES_B : NOMES)[c] : (b ? NOMES_PT_B : NOMES_PT)[c];
  }
  /** As notas (MIDI) da escala a partir da tônica na oitava dada. */
  function notasDaEscala(tom, escala = 'maior', oitava = 4) {
    const c = classeDaNota(tom);
    if (c === null) throw new Error(`tom desconhecido: "${linha(tom, 12)}" (use C, D, E, F, G, A, B, com # ou b).`);
    const passos = daTabela(ESCALAS, escala) ? ESCALAS[escala] : null;
    if (!passos) throw new Error(`escala desconhecida: use ${Object.keys(ESCALAS).join(', ')}.`);
    return passos.map((i) => (oitava + 1) * 12 + c + i);
  }
  /** "Am7" -> { nome: "Am7", raiz: 9, notas: [57, 60, 64, 67] } (a fundamental na oitava 3), ou erro claro. */
  function acorde(nome, oitava = 3) {
    const t = comoTexto(nome).trim();
    const m = /^([A-Ga-g])([#b♯♭]?)(.*)$/.exec(t);
    if (!m) throw new Error(`acorde desconhecido: "${linha(t, 16)}" (ex.: C, Am, G7, Fmaj7, Bm7b5).`);
    const raiz = classeDaNota(m[1] + m[2]);
    const tipo = m[3].replace(/^min$/i, 'm').replace(/^M7$/, 'maj7');
    const intervalos = daTabela(ACORDES, tipo) ? ACORDES[tipo] : null;
    if (!intervalos) throw new Error(`acorde desconhecido: "${linha(t, 16)}" (tipos: ${Object.keys(ACORDES).filter(Boolean).join(', ')}).`);
    const base = (oitava + 1) * 12 + raiz;
    // o nome como foi escrito: Bb fica Bb (não A#)
    return { nome: `${(m[2] === 'b' || m[2] === '♭' ? NOMES_B : NOMES)[raiz]}${tipo}`, raiz, notas: intervalos.map((i) => base + i) };
  }
  const GRAUS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  /** O campo harmônico (acordes de três notas, ou com sétima) de um tom maior ou menor: [{ grau, nome, notas }]. */
  function campoHarmonico(tom, escala = 'maior', { setimas = false } = {}) {
    const passos = daTabela(ESCALAS, escala) ? ESCALAS[escala] : null;
    if (!passos || passos.length !== 7) throw new Error('campo harmônico: use uma escala de 7 notas (maior, menor, menor-harmonica, dorica ou mixolidia).');
    const c = classeDaNota(tom);
    if (c === null) throw new Error(`tom desconhecido: "${linha(tom, 12)}".`);
    return passos.map((_, k) => {
      const nota = (j) => passos[(k + j) % 7] + (k + j >= 7 ? 12 : 0) - passos[k];
      const iv = [0, nota(2), nota(4), ...(setimas ? [nota(6)] : [])];
      const chave = iv.join(',');
      const tipo = { '0,4,7': '', '0,3,7': 'm', '0,3,6': 'dim', '0,4,8': 'aug', '0,4,7,11': 'maj7', '0,3,7,10': 'm7', '0,4,7,10': '7', '0,3,6,10': 'm7b5', '0,3,6,9': 'dim7', '0,3,7,11': 'm(maj7)', '0,4,8,11': 'maj7(#5)' }[chave] ?? '';
      const raiz = (c + passos[k]) % 12;
      const menor = /^m(?!aj)|dim/.test(tipo);
      return { grau: menor ? GRAUS[k].toLowerCase() : GRAUS[k], nome: `${(comBemol(tom, escala) ? NOMES_B : NOMES)[raiz]}${tipo}`, notas: iv.map((i) => 48 + raiz + i) };
    });
  }
  // progressões pelos graus (0 = primeiro grau) — as que todo músico conhece, de domínio comum
  const PROGRESSOES = Object.freeze({
    pop: Object.freeze([0, 4, 5, 3]), // I-V-vi-IV
    'anos-50': Object.freeze([0, 5, 3, 4]), // I-vi-IV-V
    jazz: Object.freeze([1, 4, 0, 0]), // ii-V-I
    blues: Object.freeze([0, 0, 0, 0, 3, 3, 0, 0, 4, 3, 0, 4]), // 12 compassos
    menor: Object.freeze([0, 5, 2, 6]), // i-VI-III-VII
    lofi: Object.freeze([3, 2, 1, 0]), // IV-iii-ii-I com sétimas
  });

  // ---------------------------------------------------------------------------
  // A música e o validador
  // ---------------------------------------------------------------------------
  const totalDePassos = (m) => m.compassos * m.compasso * m.divisao;
  const segundosPorPasso = (m) => 60 / m.bpm / m.divisao;
  const duracao = (m) => totalDePassos(m) * segundosPorPasso(m);

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const B64_INV = (() => { const t = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i; return t; })();
  /** Bytes -> base64 (sem depender de Buffer ou btoa). */
  function paraBase64(bytes) {
    let s = '';
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
      const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      s += B64[v >> 18] + B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + B64[v & 63];
    }
    if (i < bytes.length) {
      const v = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8);
      s += B64[v >> 18] + B64[(v >> 12) & 63] + (i + 1 < bytes.length ? B64[(v >> 6) & 63] : '=') + '=';
    }
    return s;
  }
  /** base64 -> bytes; erro se tiver qualquer coisa fora do alfabeto. */
  function deBase64(s) {
    const t = comoTexto(s).replace(/=+$/, '');
    if (t.length % 4 === 1) throw new Error('base64 inválido');
    const out = new Uint8Array(Math.floor((t.length * 3) / 4));
    let o = 0;
    for (let i = 0; i < t.length; i += 4) {
      let v = 0;
      let n = 0;
      for (let j = 0; j < 4 && i + j < t.length; j++) {
        const c = t.charCodeAt(i + j);
        const x = c < 128 ? B64_INV[c] : -1;
        if (x < 0) throw new Error('base64 inválido');
        v = (v << 6) | x;
        n++;
      }
      v <<= 6 * (4 - n);
      if (n >= 2) out[o++] = (v >> 16) & 255;
      if (n >= 3) out[o++] = (v >> 8) & 255;
      if (n >= 4) out[o++] = v & 255;
    }
    return out.subarray(0, o);
  }

  /** A amostra do instrumento copiado: taxa, a nota em que ela soa (base, MIDI com fração) e o som (PCM 16 bits, base64). */
  function validarAmostra(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('o instrumento copiado não tem o som.');
    const taxa = inteiro(x.taxa, LIMITES.amostraTaxa[0], LIMITES.amostraTaxa[1], 22050);
    const base = numero(x.base, 0, 127, 60);
    if (typeof x.dados !== 'string' || !x.dados) throw new Error('o instrumento copiado não tem o som.');
    const max = Math.ceil((taxa * LIMITES.amostraSegundos * 2) / 3) * 4 + 4;
    if (x.dados.length > max) throw new Error(`o som do instrumento copiado passa de ${LIMITES.amostraSegundos} segundos.`);
    const bytes = deBase64(x.dados);
    if (bytes.length < 2 || bytes.length % 2) throw new Error('o som do instrumento copiado está estragado.');
    return { taxa, base: Number(base.toFixed(2)), dados: x.dados.replace(/=+$/, '') + '='.repeat((4 - (x.dados.replace(/=+$/, '').length % 4)) % 4), semAltura: x.semAltura === true };
  }

  /** Uma faixa: o instrumento, o nome, volume, posição (pan), mudo e as notas (dentro da música). */
  function validarFaixa(x, total, i) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error(`a faixa ${i + 1} está vazia.`);
    const instrumento = daTabela(INSTRUMENTOS, x.instrumento) ? x.instrumento : null;
    if (!instrumento) throw new Error(`a faixa ${i + 1}: instrumento desconhecido (use ${Object.keys(INSTRUMENTOS).join(', ')}).`);
    const f = {
      nome: linha(x.nome, LIMITES.nome) || INSTRUMENTOS[instrumento],
      instrumento,
      volume: Number(numero(x.volume, 0, 1, 0.8).toFixed(2)),
      pan: Number(numero(x.pan, -1, 1, 0).toFixed(2)),
      mudo: x.mudo === true,
      notas: [],
    };
    if (instrumento === 'amostra') f.amostra = validarAmostra(x.amostra);
    const lista = Array.isArray(x.notas) ? x.notas : [];
    const vistas = new Map();
    for (const nota of lista) {
      if (!nota || typeof nota !== 'object' || Array.isArray(nota)) continue;
      const p = numeroDe(nota.p);
      const n = numeroDe(nota.n);
      if (!Number.isInteger(p) || p < 0 || p >= total || !Number.isInteger(n) || n < 0 || n > 127) continue;
      const d = inteiro(nota.d, 1, total - p, 1);
      const v = Number(numero(nota.v, 0.05, 1, 0.8).toFixed(2));
      vistas.set(`${p}:${n}`, { p, d, n, v }); // a mesma nota no mesmo passo: fica a última
    }
    f.notas = [...vistas.values()].sort((a, b) => a.p - b.p || a.n - b.n);
    return f;
  }

  /**
   * A música validada (tudo o que vem de fora passa por aqui): título, andamento (bpm), tempos por compasso, passos
   * por tempo, compassos, tom e escala (opcionais) e as faixas. Nota fora da música sai; notas demais, erro.
   */
  function validarMusica(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('a música precisa ser um objeto.');
    const m = {
      versao: 1,
      titulo: linha(x.titulo, LIMITES.titulo) || 'Música sem nome',
      bpm: inteiro(x.bpm, LIMITES.bpm[0], LIMITES.bpm[1], 100),
      compasso: inteiro(x.compasso, LIMITES.compasso[0], LIMITES.compasso[1], 4),
      divisao: DIVISOES.includes(numeroDe(x.divisao)) ? numeroDe(x.divisao) : 4,
      compassos: inteiro(x.compassos, LIMITES.compassos[0], LIMITES.compassos[1], 4),
      tom: classeDaNota(x.tom) === null ? '' : NOMES[classeDaNota(x.tom)],
      escala: daTabela(ESCALAS, x.escala) ? x.escala : '',
      faixas: [],
    };
    const faixas = Array.isArray(x.faixas) ? x.faixas : [];
    if (faixas.length > LIMITES.faixas) throw new Error(`no máximo ${LIMITES.faixas} faixas.`);
    const total = totalDePassos(m);
    m.faixas = faixas.map((f, i) => validarFaixa(f, total, i));
    const notas = m.faixas.reduce((s, f) => s + f.notas.length, 0);
    if (notas > LIMITES.notas) throw new Error(`no máximo ${LIMITES.notas} notas na música (tem ${notas}).`);
    // v0.95.0: o balanço (swing, só quando não é reto) e as partes (introdução, verso, refrão...), se a música tiver
    const balanco = inteiro(x.balanco, BALANCO[0], BALANCO[1], 50);
    if (balanco > 50) m.balanco = balanco;
    const partes = validarPartes(x.partes, m.compassos);
    if (partes.length) m.partes = partes;
    return m;
  }

  /** Uma música nova e vazia (piano e bateria). */
  function novaMusica() {
    return validarMusica({ titulo: 'Música nova', bpm: 100, compassos: 4, faixas: [{ instrumento: 'piano' }, { instrumento: 'bateria' }] });
  }

  // ---------------------------------------------------------------------------
  // O compositor: uma música por estilo (bateria, baixo, acordes e melodia), sempre igual para a mesma semente.
  // v0.95.0: com forma (introdução, verso, refrão, ponte e final), viradas da bateria e prato no começo de cada parte,
  // a força de cada parte, uma melodia feita de motivos que voltam (o refrão se repete) e que termina na tônica,
  // balanço (swing) no lo-fi e sempre dentro do limite de notas. Medido em tests/musica.test.js.
  // ---------------------------------------------------------------------------
  function sorteio(semente) {
    let s = (numeroDe(semente) >>> 0) || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  // as batidas por compasso de 16 passos (4 tempos x 4): [passos do bumbo], [caixa/palmas], [chimbal], ...
  // v0.95.0: `balanco` é o swing do estilo (50 = reto; 58 = a segunda colcheia de cada tempo a 58% dele)
  const ESTILOS = Object.freeze({
    pop: { nome: 'Pop', bpm: 100, progressao: 'pop', bumbo: [0, 8, 10], caixa: [4, 12], chimbal: [0, 2, 4, 6, 8, 10, 12, 14], acordes: 'piano', baixo: [0, 4, 8, 12], melodia: 'piano', ritmo: [0, 2, 4, 6, 8, 12] },
    rock: { nome: 'Rock', bpm: 120, progressao: 'pop', bumbo: [0, 6, 8], caixa: [4, 12], chimbal: [0, 2, 4, 6, 8, 10, 12, 14], aberto: [14], acordes: 'sintetizador', baixo: [0, 2, 4, 6, 8, 10, 12, 14], melodia: 'sintetizador', ritmo: [0, 4, 6, 8, 12] },
    funk: { nome: 'Funk', bpm: 130, progressao: 'menor', bumbo: [0, 3, 6, 10], palmas: [4, 12], chimbal: [2, 6, 10, 14], acordes: 'sino', baixo: [0, 3, 6, 10], melodia: 'sintetizador', ritmo: [0, 3, 6, 8, 10] },
    lofi: { nome: 'Lo-fi', bpm: 80, progressao: 'lofi', setimas: true, bumbo: [0, 7, 10], caixa: [4, 12], chimbal: [0, 2, 4, 6, 8, 10, 12, 14], suave: true, balanco: 58, acordes: 'eletrico', baixo: [0, 10], melodia: 'eletrico', ritmo: [0, 6, 10] },
    sertanejo: { nome: 'Sertanejo', bpm: 90, progressao: 'pop', bumbo: [0, 8], caixa: [4, 12], chimbal: [2, 6, 10, 14], acordes: 'violao', arpejo: true, baixo: [0, 8], melodia: 'piano', ritmo: [0, 2, 4, 8, 12] },
    eletronica: { nome: 'Eletrônica', bpm: 124, progressao: 'menor', bumbo: [0, 4, 8, 12], palmas: [4, 12], aberto: [2, 6, 10, 14], acordes: 'pad', baixo: [2, 6, 10, 14], melodia: 'sintetizador', ritmo: [0, 3, 6, 8, 11, 14] },
    bossa: { nome: 'Bossa nova', bpm: 120, progressao: 'jazz', setimas: true, aro: [0, 3, 6, 10, 12], chimbal: [0, 2, 4, 6, 8, 10, 12, 14], bumbo: [0, 6, 8, 14], suave: true, acordes: 'violao', baixo: [0, 6, 8, 14], melodia: 'piano', ritmo: [0, 3, 6, 10] },
    calma: { nome: 'Calma', bpm: 70, progressao: 'anos-50', acordes: 'pad', baixo: [0], melodia: 'sino', ritmo: [0, 8] },
  });

  // v0.95.0: as partes de uma música e a força (o volume das notas) de cada uma: o refrão é o ponto alto
  const PARTES = Object.freeze({ intro: 'Introdução', verso: 'Verso', refrao: 'Refrão', ponte: 'Ponte', final: 'Final' });
  const FORCA_DA_PARTE = Object.freeze({ intro: 0.7, verso: 0.78, refrao: 1, ponte: 0.74, final: 0.9 });
  // o balanço (swing): de 50 (reto) a 62 (a segunda colcheia de cada tempo a 62% dele; mais que isso, o MIDI
  // exportado já cairia na semicolcheia seguinte quando lido de volta)
  const BALANCO = Object.freeze([50, 62]);
  // as viradas da bateria no fim de uma parte ([passo no compasso, nota General MIDI, força]): a curta no último tempo,
  // a longa nos dois últimos (antes do último refrão e do final), a leve nos estilos suaves e no meio de uma parte
  const VIRADAS = Object.freeze({
    curta: Object.freeze([[12, 38, 0.62], [13, 38, 0.7], [14, 50, 0.8], [15, 45, 0.9]]),
    longa: Object.freeze([[8, 38, 0.58], [10, 38, 0.64], [11, 38, 0.7], [12, 50, 0.76], [13, 50, 0.8], [14, 45, 0.86], [15, 43, 0.95]]),
    leve: Object.freeze([[13, 38, 0.36], [14, 38, 0.44], [15, 38, 0.52]]),
  });
  const arred = (v) => Number(limitar(v, 0.05, 1).toFixed(2));

  /**
   * v0.95.0: a forma de uma música de `compassos` compassos: [{ parte, ini, fim }] (em compassos; `fim` fica de fora).
   * Abaixo de 6 compassos é uma base que repete (um verso só). Com 6 ou mais termina num final (2 compassos com 24 ou
   * mais); com 12 ou mais começa com uma introdução (4 com 24 ou mais). O meio alterna verso e refrão em blocos de 4
   * compassos (8 quando o meio tem 32 ou mais), com uma ponte antes do último refrão quando cabem 5 blocos, e sempre
   * acaba num refrão; o último bloco leva o que sobrar.
   */
  function formaDaMusica(compassos) {
    const n = inteiro(compassos, LIMITES.compassos[0], LIMITES.compassos[1], 8);
    if (n < 6) return [{ parte: 'verso', ini: 0, fim: n }];
    const intro = n >= 24 ? 4 : n >= 12 ? 2 : 0;
    const final = n >= 24 ? 2 : 1;
    const corpo = n - intro - final;
    const bloco = corpo >= 32 ? 8 : 4;
    const k = Math.max(1, Math.floor(corpo / bloco + 0.4));
    const nomes = k === 1 ? ['verso'] : k === 2 ? ['verso', 'refrao'] : k === 3 ? ['verso', 'refrao', 'refrao']
      : k === 4 ? ['verso', 'refrao', 'verso', 'refrao']
        : [...Array.from({ length: k - 2 }, (_, i) => (i % 2 ? 'refrao' : 'verso')), 'ponte', 'refrao'];
    const partes = intro ? [{ parte: 'intro', ini: 0, fim: intro }] : [];
    let c = intro;
    nomes.forEach((parte, i) => {
      const t = i === k - 1 ? corpo - bloco * (k - 1) : bloco;
      partes.push({ parte, ini: c, fim: c + t });
      c += t;
    });
    partes.push({ parte: 'final', ini: c, fim: n });
    return partes;
  }

  /** As partes de uma música de fora: só nomes da tabela, compassos inteiros dentro da música, em ordem e sem sobrepor. */
  function validarPartes(x, compassos) {
    if (!Array.isArray(x)) return [];
    const partes = [];
    let fimAnterior = 0;
    for (const it of x.slice(0, 32)) {
      if (!it || typeof it !== 'object' || Array.isArray(it) || !daTabela(PARTES, it.parte)) continue;
      const ini = numeroDe(it.ini);
      const fim = numeroDe(it.fim);
      if (!Number.isInteger(ini) || !Number.isInteger(fim) || ini < fimAnterior || fim <= ini || ini >= compassos) continue;
      fimAnterior = Math.min(fim, compassos);
      partes.push({ parte: it.parte, ini, fim: fimAnterior });
    }
    return partes;
  }

  /** Lê "C G Am F" (um acorde por compasso). */
  function lerAcordes(t) {
    return comoTexto(t).trim().split(/[\s,|]+/).filter(Boolean).slice(0, 64).map((a) => acorde(a));
  }
  /** Lê uma melodia "E5:4 D5:2 C5:2 -:4 G5:8" (nota:passos; "-" é pausa; sem ":", 2 passos). */
  function lerMelodia(t, total) {
    const notas = [];
    let p = 0;
    for (const tok of comoTexto(t).trim().split(/\s+/).filter(Boolean).slice(0, 512)) {
      const [nome, dur] = tok.split(':');
      const d = dur === undefined ? 2 : Number(dur);
      if (!Number.isInteger(d) || d < 1 || d > 64) throw new Error(`melodia: duração inválida em "${linha(tok, 16)}" (passos de 1 a 64).`);
      if (nome !== '-' && nome !== '_') {
        const n = notaDoNome(nome);
        if (n === null) throw new Error(`melodia: nota desconhecida "${linha(nome, 12)}" (ex.: C5, Dó#4, A4; "-" é pausa).`);
        if (p < total) notas.push({ p, d: Math.min(d, total - p), n, v: 0.8 });
      }
      p += d;
    }
    return notas;
  }

  /** A bateria de um compasso `c` numa parte (sem a virada, que entra depois). */
  function bateriaDoCompasso(e, parte, c, rnd) {
    const notas = [];
    const forca = (e.suave ? 0.65 : 0.85) * FORCA_DA_PARTE[parte];
    const varia = () => 0.9 + 0.1 * rnd();
    const pos = (lista, n, v) => (lista || []).forEach((s) => notas.push({ p: c * 16 + s, d: 1, n, v: arred(v * varia()) }));
    // o chimbal com acento: mais forte no tempo, médio na colcheia, mais fraco na semicolcheia (a mão do baterista)
    const chimbal = (lista, n, v) => (lista || []).forEach((s) => notas.push({ p: c * 16 + s, d: 1, n, v: arred(v * (s % 4 === 0 ? 1 : s % 2 === 0 ? 0.8 : 0.62) * varia()) }));
    if (parte === 'final') {
      pos([0], 36, forca + 0.1);
      if (e.suave) chimbal(e.chimbal ? [0] : null, 42, forca * 0.6);
      else pos([0], 49, 0.72);
      return notas;
    }
    if (parte === 'intro') {
      // só o chimbal (o aro na bossa; o chimbal aberto na eletrônica), mais baixo
      if (e.chimbal) chimbal(e.chimbal, 42, forca * 0.6);
      else if (e.aro) pos(e.aro, 37, forca * 0.8);
      else chimbal(e.aberto, 46, forca * 0.5);
      return notas;
    }
    if (parte === 'ponte' && !e.suave) {
      // meio tempo: o bumbo no 1, a caixa (ou as palmas) no 3 e o chimbal só nos tempos
      pos([0], 36, forca + 0.1);
      pos(e.caixa ? [8] : null, 38, forca);
      pos(e.palmas ? [8] : null, 39, forca);
      chimbal((e.chimbal || e.aberto || []).filter((s) => s % 4 === 0), e.chimbal ? 42 : 46, forca * 0.55);
      return notas;
    }
    pos(e.bumbo, 36, forca + 0.1);
    pos(e.caixa, 38, forca);
    pos(e.palmas, 39, forca);
    pos(e.aro, 37, forca * 0.8);
    // o chimbal aberto do estilo; no refrão, um no fim do compasso nos estilos de chimbal fechado (mais energia)
    const abertos = parte === 'refrao' && e.chimbal && !e.aberto && !e.suave ? [14] : (e.aberto || []);
    chimbal((e.chimbal || []).filter((s) => !abertos.includes(s)), 42, forca * 0.6); // aberto e fechado juntos não existe
    chimbal(abertos, 46, forca * 0.5);
    return notas;
  }

  /** A virada no fim do compasso `c`: sai o que a bateria tocava ali (menos o bumbo) e entram os tambores. */
  function comVirada(notas, c, tipo, forca) {
    const virada = VIRADAS[tipo];
    const ini = c * 16 + virada[0][0];
    const fim = c * 16 + 16;
    const fica = notas.filter((nt) => nt.p < ini || nt.p >= fim || nt.n === 36);
    for (const [s, n, v] of virada) fica.push({ p: c * 16 + s, d: 1, n, v: arred(v * forca) });
    return fica;
  }

  // a melodia: um motivo de 2 compassos para cada parte (o verso tem o dele, o refrão outro, a ponte outro), repetido
  // e ajustado ao acorde de cada compasso — é a repetição que faz a música ficar na cabeça. O refrão é mais agudo e de
  // notas mais longas; a ponte, mais grave e mais espaçada. A frase sobe na primeira metade e desce na segunda.
  const ANCORA_DA_PARTE = Object.freeze({ verso: 4, refrao: 7, ponte: 3 });
  function criarMotivo(ritmo, rnd, parte) {
    let r1 = ritmo.slice();
    if (parte === 'refrao') { const longas = r1.filter((s) => s % 4 === 0); if (longas.length >= 2) r1 = longas; }
    else if (parte === 'ponte') r1 = r1.filter((s, i) => i % 2 === 0);
    // o segundo compasso responde ao primeiro com menos notas (as da primeira metade) e respira no fim
    const r2 = r1.filter((s) => s < 8);
    const pos = [...r1, ...(r2.length ? r2 : [0]).map((s) => s + 16)];
    const meio = pos.length / 2;
    let movAnterior = 1;
    return pos.map((s, k) => {
      const prox = k + 1 < pos.length ? pos[k + 1] : 32;
      const tendencia = k === 0 ? 0 : k < meio ? 0.7 : -0.7;
      let mov = k === 0 ? 0 : Math.round((rnd() - 0.5) * 3 + tendencia);
      // a mesma nota duas vezes seguidas pode (é um gancho); três já soa parado: a terceira anda para o lado da frase
      if (k > 0 && mov === 0 && movAnterior === 0) mov = tendencia < 0 ? -1 : 1;
      movAnterior = k === 0 ? 1 : mov;
      return { s, d: Math.max(1, k === pos.length - 1 ? Math.min(8, prox - s) : prox - s), mov };
    });
  }
  /**
   * O índice da escala com a nota do acorde mais perto de `i` (o tempo forte pousa numa nota do acorde). v0.95.0: procura
   * primeiro para o lado em que a frase ia (`direcao`) e, quando ela ia andar, não volta para a nota de antes (`evitar`):
   * sem isso, um passo para baixo voltava à mesma nota e o refrão ficava em notas repetidas aos pares.
   */
  function notaDoAcordePerto(escalaNotas, i, doAcorde, direcao = 0, evitar = -1) {
    const serve = (j, comEvitar) => j >= 0 && j < escalaNotas.length && doAcorde.has(escalaNotas[j] % 12) && !(comEvitar && j === evitar);
    for (const comEvitar of [true, false]) {
      for (let d = 0; d <= 3; d++) {
        for (const j of direcao < 0 ? [i - d, i + d] : [i + d, i - d]) if (serve(j, comEvitar)) return j;
      }
    }
    return i;
  }

  // v0.95.0: a música composta cabe sempre no limite de notas (a bossa de 64 compassos passava de 2000 e dava erro):
  // sai primeiro o que menos faz falta, sempre por igual na música toda — o chimbal fora do tempo nos versos, depois
  // em toda parte, o aro fora do tempo, o baixo fora do tempo e, por último, a bateria fora das colcheias (menos o bumbo)
  function caberNoLimite(faixas, parteDoPasso) {
    const total = () => faixas.reduce((s, f) => s + f.notas.length, 0);
    const chimbal = (nt) => nt.n === 42 || nt.n === 46;
    const regras = [
      (f, nt) => f.instrumento === 'bateria' && chimbal(nt) && nt.p % 4 !== 0 && parteDoPasso(nt.p) === 'verso',
      (f, nt) => f.instrumento === 'bateria' && chimbal(nt) && nt.p % 4 !== 0,
      (f, nt) => f.instrumento === 'bateria' && nt.n === 37 && nt.p % 4 !== 0,
      (f, nt) => f.instrumento === 'baixo' && nt.p % 4 !== 0,
      (f, nt) => f.instrumento === 'bateria' && nt.n !== 36 && nt.p % 2 !== 0,
    ];
    for (const regra of regras) {
      if (total() <= LIMITES.notas) return;
      for (const f of faixas) f.notas = f.notas.filter((nt) => !regra(f, nt));
    }
  }

  /**
   * Compõe uma música no estilo: bateria, baixo, acordes (a progressão do estilo, ou `acordes`) e uma melodia (feita
   * de motivos, ou `melodia`). Com 6 compassos ou mais, tem forma (formaDaMusica: introdução, verso, refrão, ponte e
   * final), a menos que `forma: false` (uma base que repete). `balanco` (50 a 62) muda o swing do estilo. Sempre a
   * mesma música para a mesma semente.
   */
  function compor(entrada) {
    const o = entrada && typeof entrada === 'object' && !Array.isArray(entrada) ? entrada : {};
    const e = daTabela(ESTILOS, o.estilo) ? ESTILOS[o.estilo] : ESTILOS.pop;
    const menorPadrao = e.progressao === 'menor';
    const escala = daTabela(ESCALAS, o.escala) && ESCALAS[o.escala].length === 7 ? o.escala : (menorPadrao ? 'menor' : 'maior');
    const tom = classeDaNota(o.tom) === null ? (escala === 'menor' ? 'A' : 'C') : NOMES[classeDaNota(o.tom)];
    const compassos = inteiro(o.compassos, 1, LIMITES.compassos[1], 8);
    const m = {
      titulo: linha(o.titulo, LIMITES.titulo) || `${e.nome} em ${nomeDoTom(o.tom || tom, escala, { curto: true })}${escala === 'menor' ? 'm' : ''}`,
      bpm: inteiro(o.bpm, LIMITES.bpm[0], LIMITES.bpm[1], e.bpm),
      compasso: 4, divisao: 4, compassos, tom, escala, faixas: [],
      balanco: inteiro(o.balanco, BALANCO[0], BALANCO[1], e.balanco || 50),
    };
    const total = compassos * 16;
    const rnd = sorteio(o.semente ?? 7);
    const forma = o.forma === false ? [{ parte: 'verso', ini: 0, fim: compassos }] : formaDaMusica(compassos);
    if (forma.length > 1) m.partes = forma;
    const parteDe = (c) => forma.find((s) => c >= s.ini && c < s.fim) || forma[forma.length - 1];
    const tonica = classeDaNota(tom);
    // os acordes: os pedidos (um por compasso, repetindo, na música toda) ou a progressão do estilo, que recomeça em
    // cada parte; a ponte usa a mesma progressão a partir do terceiro acorde (pop: vi-IV-I-V), e o final é a tônica
    const campo = campoHarmonico(tom, escala, { setimas: !!e.setimas });
    const doGrau = (g) => ({ nome: campo[g].nome, raiz: (tonica + ESCALAS[escala][g]) % 12, notas: campo[g].notas });
    const pedidos = o.acordes ? lerAcordes(o.acordes) : null;
    if (pedidos && !pedidos.length) throw new Error('acordes: escreva pelo menos um (ex.: "C G Am F").');
    const progressao = PROGRESSOES[e.progressao];
    const daPonte = progressao.map((_, i) => progressao[(i + 2) % progressao.length]);
    const acordeDo = (c) => {
      const s = parteDe(c);
      if (pedidos) return s.parte === 'final' ? pedidos[0] : pedidos[c % pedidos.length];
      if (s.parte === 'final') return doGrau(0);
      const lista = s.parte === 'ponte' ? daPonte : progressao;
      return doGrau(lista[(c - s.ini) % lista.length]);
    };
    // bateria (com as viradas no fim de cada parte e o prato no começo da seguinte)
    const temBateria = Boolean(e.bumbo || e.caixa || e.palmas || e.chimbal || e.aberto || e.aro);
    if (temBateria) {
      let notas = [];
      for (let c = 0; c < compassos; c++) notas.push(...bateriaDoCompasso(e, parteDe(c).parte, c, rnd));
      if (forma.length > 1) {
        forma.forEach((s, i) => {
          const prox = forma[i + 1];
          if (i > 0 && !e.suave && s.parte !== 'final') notas.push({ p: s.ini * 16, d: 1, n: 49, v: arred(0.62 * FORCA_DA_PARTE[s.parte] + 0.1) });
          // no meio de uma parte longa, uma virada leve a cada 4 compassos
          for (let c = s.ini + 3; c < s.fim - 1; c += 4) if (s.parte !== 'intro') notas = comVirada(notas, c, 'leve', FORCA_DA_PARTE[s.parte]);
          if (!prox) return;
          const ultimoRefrao = prox.parte === 'refrao' && !forma.slice(i + 2).some((x) => x.parte === 'refrao');
          const tipo = e.suave ? 'leve' : prox.parte === 'final' || ultimoRefrao ? 'longa' : 'curta';
          notas = comVirada(notas, s.fim - 1, tipo, FORCA_DA_PARTE[s.parte]);
        });
      } else {
        // a base que repete: o prato a cada 4 compassos e uma virada curta no último de cada 4 (a volta fica natural)
        for (let c = 4; c < compassos && !e.suave; c += 4) notas.push({ p: c * 16, d: 1, n: 49, v: 0.6 });
        for (let c = 3; c < compassos; c += 4) notas = comVirada(notas, c, e.suave ? 'leve' : 'curta', FORCA_DA_PARTE.verso);
      }
      m.faixas.push({ nome: 'Bateria', instrumento: 'bateria', volume: 0.8, notas });
    }
    // baixo: a fundamental do acorde (e a quinta dele no meio, em alguns tempos); na introdução só entra na segunda
    // metade, na ponte faz meio tempo, e no fim de cada parte passa por meio tom abaixo do acorde que vem
    const baixo = [];
    for (let c = 0; c < compassos; c++) {
      const s = parteDe(c);
      const a = acordeDo(c);
      const raiz = 36 + a.raiz;
      const quinta = a.notas.length >= 3 ? ((a.notas[2] - a.notas[0]) % 12) || 7 : 7;
      const v = arred(0.85 * Math.max(0.78, FORCA_DA_PARTE[s.parte]));
      if (s.parte === 'final') { if (c === s.ini) baixo.push({ p: c * 16, d: (s.fim - s.ini) * 16, n: raiz, v }); continue; }
      if (s.parte === 'intro') { if (c - s.ini >= Math.floor((s.fim - s.ini) / 2)) baixo.push({ p: c * 16, d: 16, n: raiz, v }); continue; }
      const padrao = s.parte === 'ponte' && !e.suave ? [0, 8] : e.baixo;
      const doCompasso = padrao.map((st, i) => {
        const prox = i + 1 < padrao.length ? padrao[i + 1] : 16;
        const n = s.parte === 'ponte' && !e.suave ? (i ? raiz + quinta : raiz) : (i % 4 === 2 && padrao.length >= 4 ? raiz + quinta : raiz);
        return { p: c * 16 + st, d: Math.max(1, Math.min(prox - st, s.parte === 'ponte' ? 8 : 4)), n, v };
      });
      const ultimo = doCompasso[doCompasso.length - 1];
      if (forma.length > 1 && c === s.fim - 1 && !e.suave && ultimo.p % 16 >= 12) {
        const proxima = acordeDo(c + 1);
        ultimo.n = 36 + ((proxima.raiz + 11) % 12); // a nota de passagem: meio tom abaixo do próximo acorde
      }
      baixo.push(...doCompasso);
    }
    m.faixas.push({ nome: 'Baixo', instrumento: 'baixo', volume: 0.75, notas: baixo });
    // acordes: o compasso inteiro (ou arpejado no violão); no refrão, batidos duas vezes por compasso; no final, a
    // tônica segurada até o fim
    const harmonia = [];
    for (let c = 0; c < compassos; c++) {
      const s = parteDe(c);
      const forca = FORCA_DA_PARTE[s.parte];
      const notas = acordeDo(c).notas.map((n) => (n < 52 ? n + 12 : n));
      if (s.parte === 'final') {
        if (c === s.ini) notas.forEach((n) => harmonia.push({ p: c * 16, d: (s.fim - s.ini) * 16, n, v: arred(0.5) }));
      } else if (e.arpejo) notas.concat(notas.map((n) => n + 12)).slice(0, 8).forEach((n, i) => harmonia.push({ p: c * 16 + i * 2, d: 2, n, v: arred(0.6 * forca) }));
      else if (e.acordes === 'violao') [0, 6, 10].forEach((st, i) => notas.forEach((n) => harmonia.push({ p: c * 16 + st, d: i === 0 ? 6 : 4, n, v: arred(0.55 * forca) })));
      else if (s.parte === 'refrao' && e.acordes !== 'pad') [0, 8].forEach((st) => notas.forEach((n) => harmonia.push({ p: c * 16 + st, d: 8, n, v: arred(0.5 * forca) })));
      else notas.forEach((n) => harmonia.push({ p: c * 16, d: 16, n, v: arred(0.5 * forca) }));
    }
    m.faixas.push({ nome: 'Acordes', instrumento: e.acordes, volume: e.acordes === 'pad' ? 0.6 : 0.65, pan: -0.3, notas: harmonia });
    // melodia: a pedida, ou feita de motivos (verso, refrão e ponte), pousando numa nota do acorde nos tempos fortes e
    // terminando na tônica; a introdução fica sem melodia
    let melodia;
    if (o.melodia) melodia = lerMelodia(o.melodia, total);
    else {
      melodia = [];
      const escalaNotas = [...notasDaEscala(tom, escala, 4), ...notasDaEscala(tom, escala, 5)];
      const motivos = {};
      for (const parte of ['verso', 'refrao', 'ponte']) motivos[parte] = criarMotivo(e.ritmo, rnd, parte);
      let i = ANCORA_DA_PARTE.verso;
      for (const s of forma) {
        if (s.parte === 'intro') continue;
        if (s.parte === 'final') {
          // a última nota: a tônica (a fundamental do acorde final) mais perto de onde a melodia estava, segurada até o fim
          const raizFinal = acordeDo(s.ini).raiz;
          let melhor = 0;
          escalaNotas.forEach((n, j) => { if (n % 12 === raizFinal && Math.abs(j - i) < Math.abs(melhor - i)) melhor = j; });
          melodia.push({ p: s.ini * 16, d: (s.fim - s.ini) * 16, n: escalaNotas[melhor], v: arred(0.78) });
          continue;
        }
        const motivo = motivos[s.parte];
        const v = arred(0.8 * Math.max(0.8, FORCA_DA_PARTE[s.parte]));
        for (let c = s.ini; c < s.fim; c += 2) {
          // a resposta: na segunda metade de cada frase de 4 compassos, o motivo começa um degrau acima
          i = limitar(ANCORA_DA_PARTE[s.parte] + (((c - s.ini) / 2) % 2 === 1 ? 1 : 0), 0, escalaNotas.length - 1);
          for (const nota of motivo) {
            const p = c * 16 + nota.s;
            if (p >= s.fim * 16) break;
            // o passo do motivo; na beira da extensão (duas oitavas), ele volta para dentro em vez de ficar parado
            const antes = i;
            const alvo = i + nota.mov;
            i = alvo >= 1 && alvo <= escalaNotas.length - 2 ? alvo : limitar(i - nota.mov, 1, escalaNotas.length - 2);
            const direcao = Math.sign(i - antes);
            const doAcorde = new Set(acordeDo(Math.floor(p / 16)).notas.map((n) => n % 12));
            const ultimaDaParte = p + nota.d >= s.fim * 16 || (nota === motivo[motivo.length - 1] && c + 2 >= s.fim);
            if (nota.s % 4 === 0 || ultimaDaParte) i = notaDoAcordePerto(escalaNotas, i, doAcorde, direcao, direcao ? antes : -1);
            melodia.push({ p, d: Math.max(1, Math.min(nota.d, s.fim * 16 - p)), n: escalaNotas[i], v });
          }
        }
      }
    }
    // v0.86.0: o instrumento da melodia pode ser escolhido (um dos que tocam notas; nunca a bateria nem o copiado)
    const daMelodia = typeof o.instrumento === 'string' && Object.prototype.hasOwnProperty.call(INSTRUMENTOS, o.instrumento)
      && o.instrumento !== 'bateria' && o.instrumento !== 'amostra' ? o.instrumento : e.melodia;
    m.faixas.push({ nome: 'Melodia', instrumento: daMelodia, volume: 0.8, pan: 0.2, notas: melodia });
    caberNoLimite(m.faixas, (p) => parteDe(Math.floor(p / 16)).parte);
    return validarMusica(m);
  }

  // ---------------------------------------------------------------------------
  // Os instrumentos (síntese, o mesmo som na página e no terminal)
  // ---------------------------------------------------------------------------
  const frequencia = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const TAU = 2 * Math.PI;

  /** O som de uma amostra (base64 PCM 16) em números de -1 a 1. */
  function somDaAmostra(a) {
    const b = deBase64(a.dados);
    const out = new Float32Array(b.length >> 1);
    for (let i = 0; i < out.length; i++) { let v = b[2 * i] | (b[2 * i + 1] << 8); if (v >= 32768) v -= 65536; out[i] = v / 32768; }
    return out;
  }

  // a "dente de serra" sem serrilhado (polyBLEP)
  function blep(t, dt) {
    if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
    if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
    return 0;
  }

  /** Uma nota de um instrumento melódico: os números do som (mono), de `dur` segundos mais o fim natural. */
  function voz(instrumento, n, v, dur, taxa, rnd, amostra) {
    const f = frequencia(n);
    const nyq = taxa / 2;
    if (instrumento === 'amostra') {
      if (!amostra) return new Float32Array(0);
      const passo = Math.pow(2, (n - amostra.base) / 12) * (amostra.taxa / taxa);
      const fim = Math.min(dur + 0.08, (amostra.som.length - 1) / passo / taxa);
      const len = Math.max(0, Math.floor(fim * taxa));
      const out = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const pos = i * passo;
        const k = Math.floor(pos);
        const fr = pos - k;
        const t = i / taxa;
        const env = t > dur ? Math.max(0, 1 - (t - dur) / 0.08) : 1;
        out[i] = (amostra.som[k] * (1 - fr) + (amostra.som[k + 1] || 0) * fr) * env * v;
      }
      return out;
    }
    if (instrumento === 'violao') {
      // Karplus-Strong: um ruído curto numa linha de atraso do tamanho do período, filtrado a cada volta
      const N = Math.max(2, Math.round(taxa / f));
      const linhaAtraso = new Float32Array(N);
      for (let i = 0; i < N; i++) linhaAtraso[i] = (rnd() * 2 - 1) * v;
      for (let i = 1; i < N; i++) linhaAtraso[i] = 0.5 * (linhaAtraso[i] + linhaAtraso[i - 1]); // mais macio
      const fim = Math.min(dur + 0.12, 4);
      const len = Math.floor(fim * taxa);
      const out = new Float32Array(len);
      const perda = 0.996 - Math.min(0.01, f / 200000);
      let j = 0;
      for (let i = 0; i < len; i++) {
        const t = i / taxa;
        const a = linhaAtraso[j];
        const b = linhaAtraso[(j + 1) % N];
        linhaAtraso[j] = perda * 0.5 * (a + b);
        j = (j + 1) % N;
        const env = t > dur ? Math.max(0, 1 - (t - dur) / 0.12) : 1;
        out[i] = a * env * 0.6;
      }
      return out;
    }
    const soltar = { piano: 0.3, eletrico: 0.35, sintetizador: 0.15, baixo: 0.08, pad: 0.8, sino: 1.2 }[instrumento] ?? 0.2;
    const len = Math.floor(Math.min(dur + soltar, 8) * taxa);
    const out = new Float32Array(len);
    const fimNota = (t) => (t > dur ? Math.max(0, 1 - (t - dur) / soltar) : 1);
    if (instrumento === 'piano') {
      // v0.95.0: um piano mais vivo. Cada nota tem duas cordas um pouco desafinadas entre si (o som "bate" devagar,
      // como no piano de verdade), até 8 harmônicos desafinados para cima (corda dura), o brilho pela força (tocar
      // forte acende os agudos), a queda em dois tempos (cai depressa logo depois do martelo e depois segura) e o
      // toque do martelo (um ruído curtinho no ataque). Cada harmônico é um oscilador por recorrência (sem um seno
      // por amostra) e para de ser calculado quando já não se ouve.
      const tau = limitar(1.2 * Math.sqrt(261.6 / f), 0.25, 3);
      const brilho = 0.45 + 0.55 * v;
      const harm = [1, 0.55, 0.32, 0.2, 0.12, 0.08, 0.05, 0.03];
      let nh = 0;
      while (nh < harm.length && (nh + 1) * f * Math.sqrt(1 + 0.0004 * (nh + 1) * (nh + 1)) < nyq * 0.9) nh++;
      // os osciladores (dois por harmônico, um por corda) e a queda de cada harmônico, em números corridos (rápido)
      const C = new Float64Array(2 * nh);
      const Y1 = new Float64Array(2 * nh);
      const Y2 = new Float64Array(2 * nh);
      const rapida = new Float64Array(nh);
      const lenta = new Float64Array(nh);
      const caiR = new Float64Array(nh);
      const caiL = new Float64Array(nh);
      for (let h = 0; h < nh; h++) {
        const k = h + 1;
        const fk = k * f * Math.sqrt(1 + 0.0004 * k * k);
        const amp = harm[h] * Math.pow(brilho, h);
        const rapido = tau / (1 + 0.6 * h);
        rapida[h] = amp * 0.72;
        lenta[h] = amp * 0.28;
        caiR[h] = Math.exp(-1 / (rapido * taxa));
        caiL[h] = Math.exp(-1 / (rapido * 3.5 * taxa));
        // as duas cordas: 0,7 cent de diferença e uma mais forte que a outra (a batida fica leve, nunca some o som)
        [[-0.35, 0.62], [0.35, 0.38]].forEach(([cents, peso], j) => {
          const w = (TAU * fk * Math.pow(2, cents / 1200)) / taxa;
          C[2 * h + j] = 2 * Math.cos(w);
          Y2[2 * h + j] = -Math.sin(w) * peso;
        });
      }
      let martelo = 0;
      const corteMartelo = 1 - Math.exp((-TAU * 2500) / taxa);
      const fimMartelo = Math.floor(0.03 * taxa);
      for (let i = 0; i < len; i++) {
        const t = i / taxa;
        let s = 0;
        let vivos = 0;
        for (let h = 0; h < nh; h++) {
          const a = rapida[h] + lenta[h];
          if (a < 1e-5) continue;
          vivos++;
          const j = 2 * h;
          const ya = C[j] * Y1[j] - Y2[j];
          Y2[j] = Y1[j];
          Y1[j] = ya;
          const yb = C[j + 1] * Y1[j + 1] - Y2[j + 1];
          Y2[j + 1] = Y1[j + 1];
          Y1[j + 1] = yb;
          s += (ya + yb) * a;
          rapida[h] *= caiR[h];
          lenta[h] *= caiL[h];
        }
        if (i < fimMartelo) { martelo += corteMartelo * ((rnd() * 2 - 1) - martelo); s += martelo * Math.exp(-t / 0.004) * 0.35 * brilho; } else if (!vivos) break;
        out[i] = s * Math.min(1, t / 0.002) * fimNota(t) * v * 0.32;
      }
    } else if (instrumento === 'eletrico' || instrumento === 'sino') {
      // FM: a moduladora (na mesma frequência, ou 3,5x no sino) muda o brilho do som, que vai abrindo e apagando
      const sino = instrumento === 'sino';
      const razao = sino ? 3.5 : 1;
      const caiAmp = Math.exp(-1 / ((sino ? 1.8 : 1.5) * taxa));
      const caiIndice = Math.exp(-1 / ((sino ? 1.2 : 0.4) * taxa));
      let amp = 1;
      let indice = sino ? 3 : 1.8;
      const w = (TAU * f) / taxa;
      for (let i = 0; i < len; i++) {
        const t = i / taxa;
        const s = Math.sin(w * i + (indice + (sino ? 0 : 0.2)) * Math.sin(w * razao * i));
        out[i] = s * Math.min(1, t / 0.004) * amp * fimNota(t) * v * (sino ? 0.22 : 0.3);
        amp *= caiAmp;
        indice *= caiIndice;
      }
    } else {
      // sintetizador, baixo e pad: dente de serra (polyBLEP) passando por um filtro que abre e fecha
      const vozes = instrumento === 'pad' ? [1, Math.pow(2, 7 / 1200), Math.pow(2, -7 / 1200)] : [1];
      const fases = vozes.map(() => rnd());
      let lp = 0;
      let lp2 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / taxa;
        let s = 0;
        const vib = instrumento === 'sintetizador' && t > 0.2 ? 1 + 0.003 * Math.sin(TAU * 5 * t) : 1;
        for (let k = 0; k < vozes.length; k++) {
          const dt = Math.min(0.5, (f * vozes[k] * vib) / taxa);
          fases[k] += dt;
          if (fases[k] >= 1) fases[k] -= 1;
          s += 2 * fases[k] - 1 - blep(fases[k], dt);
        }
        s /= vozes.length;
        if (instrumento === 'baixo') s = 0.6 * s + 0.6 * Math.sin(TAU * f * t);
        const corte = instrumento === 'pad' ? 1500 : instrumento === 'baixo' ? 220 + 1200 * Math.exp(-t / 0.12) : Math.min(nyq * 0.8, 900 + 4200 * Math.exp(-t / 0.25));
        const a = 1 - Math.exp((-TAU * corte) / taxa);
        lp += a * (s - lp);
        lp2 += a * (lp - lp2);
        let env;
        if (instrumento === 'pad') env = Math.min(1, t / 0.35);
        else if (instrumento === 'baixo') env = Math.min(1, t / 0.005) * (0.6 + 0.4 * Math.exp(-t / 0.2));
        else env = Math.min(1, t / 0.01) * (0.7 + 0.3 * Math.exp(-t / 0.1));
        out[i] = lp2 * env * fimNota(t) * v * (instrumento === 'pad' ? 0.3 : instrumento === 'baixo' ? 0.5 : 0.32);
      }
    }
    return out;
  }

  /** A peça da bateria pela nota do General MIDI (o que não é peça conhecida toca como chimbal). */
  function pecaDaBateria(n) {
    return [35, 36].includes(n) ? 'bumbo' : [38, 40].includes(n) ? 'caixa' : n === 37 ? 'aro' : n === 39 ? 'palmas'
      : [46].includes(n) ? 'aberto' : [49, 51, 52, 55, 57, 59].includes(n) ? 'prato' : [41, 43, 45, 47, 48, 50].includes(n) ? 'tom' : 'chimbal';
  }

  // as frequências (Hz) das seis ondas quadradas do metal dos pratos
  const METAL = Object.freeze([205.3, 304.4, 369.6, 522.7, 540, 800]);

  /** Uma batida da bateria (a peça pela nota do General MIDI). */
  function batida(n, v, taxa, rnd) {
    const ruido = () => rnd() * 2 - 1;
    const peca = pecaDaBateria(n);
    const dur = { bumbo: 0.6, caixa: 0.3, aro: 0.08, palmas: 0.35, chimbal: 0.1, aberto: 0.5, prato: 1.6, tom: 0.5 }[peca];
    const len = Math.floor(dur * taxa);
    const out = new Float32Array(len);
    let fase = 0;
    let ant = 0;
    let ant2 = 0;
    const f0 = { 41: 80, 43: 95, 45: 110, 47: 130, 48: 150, 50: 175 }[n] || 110;
    // v0.95.0: o metal do chimbal e do prato: seis ondas quadradas em frequências que não combinam entre si (a receita
    // das baterias eletrônicas clássicas), só com o agudo, misturadas ao ruído — soa a metal, não a chiado
    const metal = peca === 'chimbal' || peca === 'aberto' || peca === 'prato';
    const fasesMetal = metal ? METAL.map(() => rnd()) : null;
    let metalAnt = 0;
    let metalAnt2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / taxa;
      const r = ruido();
      const agudo = r - ant; // o ruído sem os graves (passa-alta simples)
      const agudo2 = agudo - ant2;
      ant = r;
      ant2 = agudo;
      let s;
      if (peca === 'bumbo') {
        fase += (TAU * (45 + 110 * Math.exp(-t / 0.04))) / taxa;
        s = Math.sin(fase) * Math.exp(-t / 0.35) + r * Math.exp(-t / 0.003) * 0.3;
      } else if (peca === 'tom') {
        fase += (TAU * f0 * (1 + 0.6 * Math.exp(-t / 0.05))) / taxa;
        s = Math.sin(fase) * Math.exp(-t / 0.25) * 0.8;
      } else if (peca === 'caixa') {
        fase += (TAU * 185) / taxa;
        s = Math.sin(fase) * Math.exp(-t / 0.08) * 0.45 + agudo * Math.exp(-t / 0.15) * 0.35;
      } else if (peca === 'aro') {
        fase += (TAU * 1700) / taxa;
        s = (Math.sin(fase) * 0.5 + agudo * 0.4) * Math.exp(-t / 0.02);
      } else if (peca === 'palmas') {
        const rajada = [0, 0.01, 0.02].reduce((acc, ini) => acc + (t >= ini ? Math.exp(-(t - ini) / 0.006) : 0), 0);
        s = agudo * (Math.min(1, rajada) * 0.6 + 0.35 * Math.exp(-t / 0.12)) * 0.6;
      } else {
        let m = 0;
        for (let k = 0; k < 6; k++) {
          fasesMetal[k] += METAL[k] / taxa;
          if (fasesMetal[k] >= 1) fasesMetal[k] -= 1;
          m += fasesMetal[k] < 0.5 ? 1 : -1;
        }
        const d1 = m - metalAnt;
        const d2 = d1 - metalAnt2;
        metalAnt = m;
        metalAnt2 = d1;
        const fonte = 0.58 * agudo2 + 1.16 * d2; // o mesmo nível do ruído de antes, dois terços dele de metal
        s = peca === 'prato' ? fonte * Math.exp(-t / 0.9) * 0.22 : fonte * Math.exp(-t / (peca === 'aberto' ? 0.25 : 0.035)) * 0.28;
      }
      out[i] = s * v;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // A mixagem final (v0.94.0): uma sala (reverb) dá espaço ao som, com o grave seco, e um limitador segura os picos
  // em vez de baixar a música inteira por causa de um pico só. Medido em tests/musica.test.js.
  // ---------------------------------------------------------------------------
  // quanto de cada instrumento vai para a sala (0 a 1); o baixo e o bumbo ficam secos: grave com eco embola a mistura
  const SALA = Object.freeze({ piano: 0.22, eletrico: 0.24, sintetizador: 0.22, baixo: 0, pad: 0.4, violao: 0.2, sino: 0.2, amostra: 0.16 });
  const SALA_BATERIA = Object.freeze({ bumbo: 0, caixa: 0.2, aro: 0.14, palmas: 0.22, chimbal: 0.05, aberto: 0.08, prato: 0.1, tom: 0.16 });
  const TETO = 0.89; // o pico máximo da música (cerca de -1 dBFS)
  const LIMITADOR_DB = 3; // o limitador segura até 3 dB de pico; o que passar disso desce a música inteira, como antes
  // a sala: os atrasos do Freeverb (Jezar, domínio público), em amostras a 44,1 kHz; a direita tem 23 a mais (som largo)
  const PENTES = Object.freeze([1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]);
  const PASSA_TUDO = Object.freeze([556, 441, 341, 225]);
  const ABERTURA = 23;
  const REALIMENTACAO = 0.84; // o tamanho da sala (o som leva cerca de 1,2 s para sumir)
  const AMORTECIMENTO = 0.3; // os agudos do eco apagam antes dos graves, como numa sala de verdade
  const GANHO_SALA = 0.4; // com envio 1, o eco de um som cheio tem mais ou menos o volume dele

  /**
   * A sala: o reverb de Schroeder-Moorer do Freeverb (8 filtros-pente com amortecimento e 4 passa-tudo por lado),
   * alimentado pelo `envio` (mono) com 15 ms de pré-atraso e sem os graves (passa-alta em 180 Hz). Soma o eco em L e R.
   */
  function sala(envio, L, R, taxa) {
    const n = envio.length;
    const k = taxa / 44100;
    const np = PENTES.length;
    const nt = PASSA_TUDO.length;
    // as linhas de atraso de um lado ficam todas num bloco só (mais rápido que uma lista de listas)
    const lado = (extra) => {
      const tp = PENTES.map((d) => Math.max(1, Math.round((d + extra) * k)));
      const tt = PASSA_TUDO.map((d) => Math.max(1, Math.round((d + extra) * k)));
      const ini = (t) => t.reduce((acc, v, j) => { acc.push(j ? acc[j - 1] + t[j - 1] : 0); return acc; }, []);
      return {
        bp: new Float32Array(tp.reduce((a, b) => a + b, 0)), ip: Int32Array.from(ini(tp)), tp: Int32Array.from(tp), pp: new Int32Array(np), fp: new Float64Array(np),
        bt: new Float32Array(tt.reduce((a, b) => a + b, 0)), it: Int32Array.from(ini(tt)), tt: Int32Array.from(tt), pt: new Int32Array(nt),
      };
    };
    const lados = [lado(0), lado(ABERTURA)];
    const preAtraso = Math.round(0.015 * taxa);
    const aHp = Math.exp((-TAU * 180) / taxa);
    const ganho = GANHO_SALA / np;
    let xAnt = 0;
    let yAnt = 0;
    for (let i = 0; i < n; i++) {
      const x = i >= preAtraso ? envio[i - preAtraso] : 0;
      yAnt = aHp * (yAnt + x - xAnt);
      xAnt = x;
      const entrada = yAnt * ganho;
      L[i] += eco(lados[0], entrada, np, nt);
      R[i] += eco(lados[1], entrada, np, nt);
    }
  }
  /** Um passo de um lado da sala: os pentes em paralelo, depois os passa-tudo em série. */
  function eco(ld, entrada, np, nt) {
    const { bp, ip, tp, pp, fp, bt, it, tt, pt } = ld;
    let s = 0;
    for (let j = 0; j < np; j++) {
      const o = ip[j] + pp[j];
      const v = bp[o];
      const f = v * (1 - AMORTECIMENTO) + fp[j] * AMORTECIMENTO;
      fp[j] = f;
      bp[o] = entrada + f * REALIMENTACAO;
      pp[j] = pp[j] + 1 === tp[j] ? 0 : pp[j] + 1;
      s += v;
    }
    for (let j = 0; j < nt; j++) {
      const o = it[j] + pt[j];
      const v = bt[o];
      bt[o] = s + v * 0.5;
      pt[j] = pt[j] + 1 === tt[j] ? 0 : pt[j] + 1;
      s = v - s;
    }
    return s;
  }

  /**
   * O limitador (olha 5 ms à frente): nenhum pico passa do `teto`. O ganho desce suave antes do pico (sem estalo) e
   * volta em ~80 ms. Prova: o ganho aplicado a uma amostra é a média de D+1 valores, e cada um deles já é o menor
   * ganho pedido numa janela que contém essa amostra; então nenhum passa do que ela pede.
   */
  function limitador(L, R, taxa, teto) {
    const n = L.length;
    const D = Math.max(1, Math.round(0.005 * taxa));
    const W = D + 1;
    const volta = 1 - Math.exp(-1 / (0.08 * taxa));
    // o menor ganho pedido nos últimos W passos (fila monotônica num anel)
    const cap = W + 2;
    const fi = new Int32Array(cap);
    const fv = new Float64Array(cap);
    let ini = 0;
    let fim = 0;
    const caixa = new Float64Array(W).fill(1);
    let soma = W;
    let g = 1;
    for (let i = 0; i < n + D; i++) {
      const x = i < n ? Math.max(Math.abs(L[i]), Math.abs(R[i])) : 0;
      const pedido = x > teto ? teto / x : 1;
      while (fim !== ini && fv[(fim - 1 + cap) % cap] >= pedido) fim = (fim - 1 + cap) % cap;
      fi[fim] = i;
      fv[fim] = pedido;
      fim = (fim + 1) % cap;
      while (fi[ini] <= i - W) ini = (ini + 1) % cap;
      const menor = fv[ini];
      g = menor < g ? menor : g + (menor - g) * volta;
      soma += g - caixa[i % W];
      caixa[i % W] = g;
      const j = i - D;
      if (j >= 0) {
        const ganho = soma / W;
        // a conta em ponto flutuante pode passar uma fração do teto: o corte final garante
        L[j] = limitar(L[j] * ganho, -teto, teto);
        R[j] = limitar(R[j] * ganho, -teto, teto);
      }
    }
  }

  /**
   * v0.95.0: onde cada passo cai no tempo, com o balanço (swing): dentro de cada tempo, a primeira metade estica e a
   * segunda encolhe, então a segunda colcheia atrasa (58 = a 58% do tempo) e o começo de cada tempo fica no lugar. Reto
   * (50) ou uma divisão ímpar (tercinas, que já balançam): o próprio passo. O WAV e o MIDI usam a mesma conta.
   */
  function passoNoTempo(m) {
    const b = inteiro(m.balanco, BALANCO[0], BALANCO[1], 50);
    if (b <= 50 || m.divisao % 2) return (p) => p;
    const meio = m.divisao / 2;
    const s = (b - 50) / 50;
    return (p) => {
      const tempo = Math.floor(p / m.divisao);
      const x = p - tempo * m.divisao;
      return tempo * m.divisao + (x <= meio ? x * (1 + s) : meio * (1 + s) + (x - meio) * (1 - s));
    };
  }
  // v0.95.0: a bateria aberta no estéreo, como a plateia ouve: o chimbal à direita, os tons da direita (o agudo) para a
  // esquerda (o grave), o prato à esquerda; bumbo, caixa e palmas no meio. Só na mixagem (sem ela, tudo como antes).
  const PAN_DA_PECA = Object.freeze({ bumbo: 0, caixa: 0, palmas: 0, aro: 0.1, chimbal: 0.3, aberto: 0.3, prato: -0.3, tom: 0 });
  const PAN_DO_TOM = Object.freeze({ 50: 0.35, 48: 0.2, 47: 0.1, 45: 0, 43: -0.25, 41: -0.35 });
  const ganhosDoPan = (pan, volume) => [Math.cos(((pan + 1) * Math.PI) / 4) * volume * Math.SQRT2, Math.sin(((pan + 1) * Math.PI) / 4) * volume * Math.SQRT2];

  /**
   * Toca a música inteira (offline): { canais: [esquerda, direita], taxa, segundos }. A mixagem final põe cada
   * instrumento na sala (o baixo e o bumbo secos) e segura os picos acima de 0,89 com o limitador (até 3 dB; o que
   * passar disso desce a música inteira). `mixagem: false` toca seco, só baixando tudo junto se passar de 0,89 (o som
   * de antes da v0.94.0). `faixaSo` toca só uma faixa (a prévia de um instrumento).
   */
  function renderizar(entrada, { taxa = 44100, faixaSo = null, mixagem = true } = {}) {
    const m = validarMusica(entrada);
    const taxaOk = inteiro(taxa, 8000, 96000, 44100);
    const sp = segundosPorPasso(m);
    const n = Math.ceil((totalDePassos(m) * sp + 2) * taxaOk);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const comSala = mixagem !== false;
    let envio = null;
    const rnd = sorteio(20260);
    const tempo = passoNoTempo(m);
    m.faixas.forEach((f, idx) => {
      if (f.mudo || (faixaSo !== null && faixaSo !== idx)) return;
      const [glFaixa, grFaixa] = ganhosDoPan(f.pan, f.volume);
      const amostra = f.instrumento === 'amostra' ? { ...f.amostra, som: somDaAmostra(f.amostra) } : null;
      for (const nota of f.notas) {
        const comeco = tempo(nota.p);
        const ini = Math.round(comeco * sp * taxaOk);
        const bateria = f.instrumento === 'bateria';
        const som = bateria ? batida(nota.n, nota.v, taxaOk, rnd) : voz(f.instrumento, nota.n, nota.v, (tempo(nota.p + nota.d) - comeco) * sp, taxaOk, rnd, amostra);
        const fim = Math.min(som.length, n - ini);
        let gl = glFaixa;
        let gr = grFaixa;
        if (bateria && comSala) {
          const peca = pecaDaBateria(nota.n);
          const extra = peca === 'tom' ? (PAN_DO_TOM[nota.n] || 0) : (PAN_DA_PECA[peca] || 0);
          if (extra) [gl, gr] = ganhosDoPan(limitar(f.pan + extra, -1, 1), f.volume);
        }
        for (let i = 0; i < fim; i++) { L[ini + i] += som[i] * gl; R[ini + i] += som[i] * gr; }
        const quanto = comSala ? (bateria ? SALA_BATERIA[pecaDaBateria(nota.n)] : SALA[f.instrumento]) * f.volume : 0;
        if (quanto > 0) {
          if (!envio) envio = new Float32Array(n);
          for (let i = 0; i < fim; i++) envio[ini + i] += som[i] * quanto;
        }
      }
    });
    if (envio) sala(envio, L, R, taxaOk);
    let pico = 0;
    for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(L[i]), Math.abs(R[i]));
    // sem a mixagem, o teto vale para a música inteira (o limitador não entra)
    const alcance = comSala ? TETO * Math.pow(10, LIMITADOR_DB / 20) : TETO;
    if (pico > alcance) { const g = alcance / pico; for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } }
    if (comSala && pico > TETO) limitador(L, R, taxaOk, TETO);
    return { canais: [L, R], taxa: taxaOk, segundos: n / taxaOk };
  }

  /** Uma nota sozinha (a prévia ao tocar no teclado ou no quadriculado). */
  function previa(instrumento, nota, { taxa = 44100, amostra = null, segundos = 0.5 } = {}) {
    const rnd = sorteio(nota + 1);
    if (instrumento === 'bateria') return batida(nota, 0.9, taxa, rnd);
    const a = instrumento === 'amostra' && amostra ? { ...validarAmostra(amostra), som: somDaAmostra(validarAmostra(amostra)) } : null;
    return voz(instrumento, nota, 0.85, segundos, taxa, rnd, a);
  }

  // ---------------------------------------------------------------------------
  // WAV e MIDI
  // ---------------------------------------------------------------------------
  /** { canais, taxa } -> arquivo WAV (PCM 16 bits). */
  function wav({ canais, taxa }) {
    const nc = canais.length;
    const n = canais[0].length;
    const out = new Uint8Array(44 + n * nc * 2);
    const dv = new DataView(out.buffer);
    const texto = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
    texto(0, 'RIFF'); dv.setUint32(4, 36 + n * nc * 2, true); texto(8, 'WAVE'); texto(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, nc, true); dv.setUint32(24, taxa, true);
    dv.setUint32(28, taxa * nc * 2, true); dv.setUint16(32, nc * 2, true); dv.setUint16(34, 16, true);
    texto(36, 'data'); dv.setUint32(40, n * nc * 2, true);
    let o = 44;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < nc; c++) {
        const s = limitar(canais[c][i], -1, 1);
        dv.setInt16(o, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
        o += 2;
      }
    }
    return out;
  }

  /** Um arquivo WAV (PCM 8/16/24/32 bits ou ponto flutuante 32) -> { canais, taxa }. Tamanhos conferidos. */
  function lerWav(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    if (b.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('não é um arquivo WAV.');
    let o = 12;
    let fmt = null;
    let dados = null;
    while (o + 8 <= b.length) {
      const id = tag(o);
      const tam = dv.getUint32(o + 4, true);
      const ini = o + 8;
      const fim = Math.min(b.length, ini + tam);
      if (id === 'fmt ' && fim - ini >= 16) fmt = { formato: dv.getUint16(ini, true), canais: dv.getUint16(ini + 2, true), taxa: dv.getUint32(ini + 4, true), bits: dv.getUint16(ini + 14, true) };
      else if (id === 'data') { dados = [ini, fim]; break; }
      o = ini + tam + (tam % 2);
    }
    if (!fmt || !dados) throw new Error('WAV sem as partes "fmt" e "data".');
    const formato = fmt.formato === 0xfffe ? 1 : fmt.formato;
    if (!(fmt.canais >= 1 && fmt.canais <= 8) || !(fmt.taxa >= 4000 && fmt.taxa <= 192000)) throw new Error('WAV com canais ou taxa fora do comum.');
    const bpa = fmt.bits / 8;
    if (!((formato === 1 && [8, 16, 24, 32].includes(fmt.bits)) || (formato === 3 && fmt.bits === 32))) throw new Error('WAV num formato que não leio (use PCM 16 bits).');
    const quadros = Math.floor((dados[1] - dados[0]) / (bpa * fmt.canais));
    const canais = Array.from({ length: fmt.canais }, () => new Float32Array(quadros));
    let p = dados[0];
    for (let i = 0; i < quadros; i++) {
      for (let c = 0; c < fmt.canais; c++) {
        let s;
        if (formato === 3) s = dv.getFloat32(p, true);
        else if (fmt.bits === 8) s = (b[p] - 128) / 128;
        else if (fmt.bits === 16) s = dv.getInt16(p, true) / 32768;
        else if (fmt.bits === 24) { let v = b[p] | (b[p + 1] << 8) | (b[p + 2] << 16); if (v & 0x800000) v -= 0x1000000; s = v / 8388608; } else s = dv.getInt32(p, true) / 2147483648;
        canais[c][i] = Number.isFinite(s) ? limitar(s, -1, 1) : 0;
        p += bpa;
      }
    }
    return { canais, taxa: fmt.taxa };
  }

  /** Os números de um evento MIDI de tamanho variável. */
  function vlq(v) {
    const bytes = [v & 0x7f];
    let x = v >> 7;
    while (x > 0) { bytes.unshift((x & 0x7f) | 0x80); x >>= 7; }
    return bytes;
  }

  /** A música -> arquivo MIDI (formato 1: a faixa do andamento e uma por instrumento; a bateria no canal 10). */
  function midi(entrada) {
    const m = validarMusica(entrada);
    const PPQ = 480;
    const tp = PPQ / m.divisao;
    const texto = (s) => Array.from(new TextEncoder().encode(s)).slice(0, 120);
    const pista = (eventos) => {
      eventos.sort((a, b) => a.t - b.t || a.ordem - b.ordem);
      const bytes = [];
      let ant = 0;
      for (const ev of eventos) { bytes.push(...vlq(ev.t - ant), ...ev.b); ant = ev.t; }
      bytes.push(0, 0xff, 0x2f, 0);
      return [0x4d, 0x54, 0x72, 0x6b, (bytes.length >>> 24) & 255, (bytes.length >>> 16) & 255, (bytes.length >>> 8) & 255, bytes.length & 255, ...bytes];
    };
    const us = Math.round(60000000 / m.bpm);
    const nomeT = texto(m.titulo);
    const pistas = [pista([
      { t: 0, ordem: 0, b: [0xff, 0x03, ...vlq(nomeT.length), ...nomeT] },
      { t: 0, ordem: 1, b: [0xff, 0x51, 0x03, (us >> 16) & 255, (us >> 8) & 255, us & 255] },
      { t: 0, ordem: 2, b: [0xff, 0x58, 0x04, m.compasso, 2, 24, 8] },
    ])];
    let canalLivre = 0;
    const tempo = passoNoTempo(m); // v0.95.0: o balanço também no MIDI (ele toca como o WAV)
    for (const f of m.faixas) {
      const canal = f.instrumento === 'bateria' ? 9 : (canalLivre === 9 ? ++canalLivre : canalLivre) % 16;
      if (f.instrumento !== 'bateria') canalLivre++;
      const nome = texto(f.nome);
      const ev = [{ t: 0, ordem: 0, b: [0xff, 0x03, ...vlq(nome.length), ...nome] }];
      if (f.instrumento !== 'bateria') ev.push({ t: 0, ordem: 1, b: [0xc0 | canal, PROGRAMA_GM[f.instrumento] ?? 0] });
      ev.push({ t: 0, ordem: 2, b: [0xb0 | canal, 7, Math.round(f.volume * 127)] });
      // v0.95.0: o lado de cada faixa (0 = esquerda, 64 = meio, 127 = direita), que o deMidi lê de volta
      ev.push({ t: 0, ordem: 2, b: [0xb0 | canal, 10, limitar(Math.round((f.pan + 1) * 63.5), 0, 127)] });
      for (const nt of f.notas) {
        ev.push({ t: Math.round(tempo(nt.p) * tp), ordem: 4, b: [0x90 | canal, nt.n, Math.max(1, Math.round(nt.v * 127))] });
        ev.push({ t: Math.round(tempo(nt.p + nt.d) * tp), ordem: 3, b: [0x80 | canal, nt.n, 0] }); // o fim vem antes de um começo no mesmo instante
      }
      pistas.push(pista(ev));
    }
    const cab = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (pistas.length >> 8) & 255, pistas.length & 255, (PPQ >> 8) & 255, PPQ & 255];
    return Uint8Array.from([...cab, ...pistas.flat()]);
  }

  // o instrumento nosso mais parecido com cada família do General MIDI (de 8 em 8 programas): pianos, percussão de
  // altura definida, órgãos, violões, baixos, cordas, conjuntos, metais, palhetas, flautas, sintetizador solo, pads,
  // efeitos, étnicos, percussão e efeitos sonoros (os pianos elétricos, 4 e 5, à parte)
  const FAMILIA_GM = ['piano', 'sino', 'pad', 'violao', 'baixo', 'pad', 'pad', 'sintetizador', 'sintetizador', 'sintetizador', 'sintetizador', 'pad', 'pad', 'violao', 'sino', 'sintetizador'];
  const instrumentoDoPrograma = (p) => (p === 4 || p === 5 ? 'eletrico' : FAMILIA_GM[(p >> 3) & 15]);

  /**
   * Um arquivo MIDI -> a música (o que dá para ler: as notas de cada canal, o primeiro andamento e o compasso). Arquivo
   * de fora: cada leitura é conferida contra o tamanho, com limite de faixas, eventos e notas. As notas vão para a grade
   * de semicolcheias; o que passa de 64 compassos sai (e `cortado` avisa).
   */
  function deMidi(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let o = 0;
    const precisa = (n) => { if (o + n > b.length) throw new Error('MIDI inválido: o arquivo acaba no meio.'); };
    const u8 = () => { precisa(1); return b[o++]; };
    const u16 = () => { precisa(2); const v = (b[o] << 8) | b[o + 1]; o += 2; return v; };
    const u32 = () => { precisa(4); const v = ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; o += 4; return v; };
    const tag = () => { precisa(4); const s = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); o += 4; return s; };
    const leVlq = (fim) => { let v = 0; for (let i = 0; i < 4; i++) { if (o >= fim) throw new Error('MIDI inválido: número cortado.'); const c = b[o++]; v = (v << 7) | (c & 0x7f); if (!(c & 0x80)) return v; } throw new Error('MIDI inválido: número longo demais.'); };
    if (tag() !== 'MThd') throw new Error('não é um arquivo MIDI.');
    const tamCab = u32();
    if (tamCab < 6) throw new Error('MIDI inválido: cabeçalho curto.');
    const fimCab = o + tamCab;
    u16(); // formato (0, 1 ou 2: tudo vira faixas)
    const nPistas = u16();
    const divisao = u16();
    if (divisao & 0x8000 || divisao === 0) throw new Error('MIDI com tempo SMPTE: não leio esse tipo.');
    o = fimCab;
    let bpm = 0;
    let compasso = 4;
    let eventos = 0;
    let titulo = '';
    const canais = new Map(); // `${pista}:${canal}` -> { canal, programa, nome, notas: [] }
    for (let k = 0; k < Math.min(nPistas, LIMITES.faixasMidi) && o + 8 <= b.length; k++) {
      const id = tag();
      const tam = u32();
      const fim = Math.min(b.length, o + tam);
      if (id !== 'MTrk') { o = fim; continue; }
      let t = 0;
      let status = 0;
      let nomePista = '';
      let notasNaPista = 0;
      const ligadas = new Map();
      while (o < fim) {
        if (++eventos > LIMITES.eventosMidi) throw new Error('MIDI grande demais.');
        t += leVlq(fim);
        let st = b[o];
        if (st & 0x80) o++; else if (status) st = status; else throw new Error('MIDI inválido: evento sem tipo.');
        if (st === 0xff) {
          const tipo = u8();
          const len = leVlq(fim);
          if (o + len > fim) throw new Error('MIDI inválido: evento passa do fim.');
          if (tipo === 0x51 && len === 3 && !bpm) bpm = 60000000 / ((b[o] << 16) | (b[o + 1] << 8) | b[o + 2]);
          if (tipo === 0x58 && len >= 1 && t === 0) compasso = b[o];
          if (tipo === 0x03) nomePista = linha(new TextDecoder('latin1').decode(b.subarray(o, o + Math.min(len, 60))), LIMITES.nome);
          o += len;
          status = 0;
          continue;
        }
        if (st === 0xf0 || st === 0xf7) { const len = leVlq(fim); if (o + len > fim) throw new Error('MIDI inválido: evento passa do fim.'); o += len; status = 0; continue; }
        status = st;
        const tipo = st & 0xf0;
        const canal = st & 0x0f;
        const dados = tipo === 0xc0 || tipo === 0xd0 ? 1 : 2;
        if (o + dados > fim) throw new Error('MIDI inválido: evento cortado.');
        const d1 = b[o] & 0x7f;
        const d2 = dados === 2 ? b[o + 1] & 0x7f : 0;
        o += dados;
        const chave = `${k}:${canal}`;
        if (!canais.has(chave)) canais.set(chave, { canal, programa: 0, nome: '', notas: [] });
        const c = canais.get(chave);
        if (!c.nome && nomePista) c.nome = nomePista;
        if (tipo === 0xc0) c.programa = d1;
        // v0.95.0: o volume (CC 7) e o lado (CC 10) da faixa: só o primeiro de cada (o resto seria automação); o lado
        // vai para a casa de 0,05 mais perto (o MIDI tem 128 degraus de esquerda a direita)
        else if (tipo === 0xb0 && d1 === 7 && c.volume === undefined) c.volume = d2 / 127;
        else if (tipo === 0xb0 && d1 === 10 && c.pan === undefined) c.pan = Math.round((d2 / 63.5 - 1) * 20) / 20;
        else if (tipo === 0x90 && d2 > 0) ligadas.set(`${canal}:${d1}`, { t, v: d2 });
        else if (tipo === 0x80 || (tipo === 0x90 && d2 === 0)) {
          const ini = ligadas.get(`${canal}:${d1}`);
          if (ini) { ligadas.delete(`${canal}:${d1}`); notasNaPista++; if (c.notas.length < LIMITES.notas) c.notas.push({ t0: ini.t, t1: t, n: d1, v: ini.v / 127 }); }
        }
      }
      // a pista sem notas com nome (a primeira, a do andamento) dá o nome da música
      if (!notasNaPista && nomePista && !titulo) titulo = nomePista;
      o = fim;
    }
    const tpPasso = divisao / 4;
    const faixas = [];
    let maxPasso = 0;
    let total = 0;
    for (const c of canais.values()) {
      if (!c.notas.length || faixas.length >= LIMITES.faixas) continue;
      const instrumento = c.canal === 9 ? 'bateria' : instrumentoDoPrograma(c.programa);
      const notas = [];
      for (const nt of c.notas) {
        if (total >= LIMITES.notas) break;
        const p = Math.round(nt.t0 / tpPasso);
        notas.push({ p, d: Math.max(1, Math.round((nt.t1 - nt.t0) / tpPasso)), n: nt.n, v: Number(nt.v.toFixed(2)) });
        maxPasso = Math.max(maxPasso, p + 1);
        total++;
      }
      faixas.push({ nome: c.nome || INSTRUMENTOS[instrumento], instrumento, volume: c.volume, pan: c.pan, notas });
    }
    if (!faixas.length) throw new Error('o MIDI não tem notas.');
    const compassoOk = inteiro(compasso, LIMITES.compasso[0], LIMITES.compasso[1], 4);
    const precisam = Math.ceil(maxPasso / (compassoOk * 4));
    const m = validarMusica({ titulo: titulo || 'Do MIDI', bpm: bpm || 120, compasso: compassoOk, divisao: 4, compassos: Math.min(LIMITES.compassos[1], Math.max(1, precisam)), faixas });
    m.cortado = precisam > LIMITES.compassos[1] || total >= LIMITES.notas;
    return m;
  }

  // ---------------------------------------------------------------------------
  // Análise de áudio: FFT, altura (YIN), andamento, tom, volume e a melodia
  // ---------------------------------------------------------------------------
  /** Mistura os canais e baixa a taxa (média de blocos e interpolação): para analisar não precisa de mais. */
  function paraMono(canais, taxa, taxaAlvo = 22050) {
    const n = canais[0].length;
    const mono = new Float32Array(n);
    for (const c of canais) for (let i = 0; i < n; i++) mono[i] += c[i] / canais.length;
    if (taxa <= taxaAlvo) return { amostras: mono, taxa };
    const r = taxa / taxaAlvo;
    const m = Math.floor(n / r);
    const out = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const a = Math.floor(i * r);
      const z = Math.min(n, Math.floor((i + 1) * r));
      let s = 0;
      for (let k = a; k < z; k++) s += mono[k];
      out[i] = s / Math.max(1, z - a);
    }
    return { amostras: out, taxa: taxa / r };
  }

  /** FFT (raiz 2, no lugar): re e im do tamanho de uma potência de 2. */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wr = Math.cos(ang);
      const wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1;
        let ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k;
          const c = a + len / 2;
          const xr = re[c] * cr - im[c] * ci;
          const xi = re[c] * ci + im[c] * cr;
          re[c] = re[a] - xr; im[c] = im[a] - xi;
          re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = t;
        }
      }
    }
  }

  /** As magnitudes de cada quadro (janela de Hann): para o espectrograma, o andamento e o tom. */
  function espectro(x, taxa, { tamanho = 2048, salto = 512, maxQuadros = 20000 } = {}) {
    const janela = new Float32Array(tamanho);
    for (let i = 0; i < tamanho; i++) janela[i] = 0.5 - 0.5 * Math.cos((TAU * i) / tamanho);
    const quadros = [];
    const re = new Float64Array(tamanho);
    const im = new Float64Array(tamanho);
    for (let ini = 0; ini + tamanho <= x.length && quadros.length < maxQuadros; ini += salto) {
      for (let i = 0; i < tamanho; i++) { re[i] = x[ini + i] * janela[i]; im[i] = 0; }
      fft(re, im);
      const mag = new Float32Array(tamanho / 2);
      for (let k = 0; k < tamanho / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
      quadros.push(mag);
    }
    return { quadros, taxa, tamanho, salto };
  }

  /**
   * A altura de um trecho (YIN, de Cheveigné e Kawahara): a diferença do som com ele mesmo atrasado, normalizada; o
   * primeiro mergulho abaixo do limiar é o período. @returns {{ f0: number, confianca: number }} (f0 0: sem altura)
   */
  function yin(x, taxa, { fmin = 55, fmax = 1400, limiar = 0.1 } = {}) {
    const W = Math.floor(x.length / 2);
    const tauMin = Math.max(2, Math.floor(taxa / fmax));
    const tauMax = Math.min(W - 1, Math.ceil(taxa / fmin));
    if (tauMax <= tauMin + 2) return { f0: 0, confianca: 0 };
    const d = new Float32Array(tauMax + 2);
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let s = 0;
      for (let i = 0; i < W; i++) { const df = x[i] - x[i + tau]; s += df * df; }
      d[tau] = s;
    }
    const cmnd = new Float32Array(tauMax + 2);
    cmnd[0] = 1;
    let soma = 0;
    for (let tau = 1; tau <= tauMax + 1; tau++) { soma += d[tau]; cmnd[tau] = soma > 0 ? (d[tau] * tau) / soma : 1; }
    let tau = -1;
    for (let t = tauMin; t <= tauMax; t++) {
      if (cmnd[t] < limiar) { while (t + 1 <= tauMax && cmnd[t + 1] < cmnd[t]) t++; tau = t; break; }
    }
    if (tau < 0) {
      let min = Infinity;
      for (let t = tauMin; t <= tauMax; t++) if (cmnd[t] < min) { min = cmnd[t]; tau = t; }
      if (min > 0.35) return { f0: 0, confianca: 0 };
    }
    const a = cmnd[tau - 1];
    const b = cmnd[tau];
    const c = cmnd[tau + 1];
    const den = a + c - 2 * b;
    const t = tau + (den !== 0 ? limitar((0.5 * (a - c)) / den, -1, 1) : 0);
    return { f0: taxa / t, confianca: limitar(1 - b, 0, 1) };
  }
  const notaDaFrequencia = (f) => 69 + 12 * Math.log2(f / 440);

  /** A altura ao longo do som: [{ t, f0, n (MIDI com fração), confianca, energia }] a cada `salto` amostras. */
  function alturas(x, taxa, { janela = 1024, salto = 256, maxSegundos = LIMITES.segundosMelodia } = {}) {
    const pedaco = new Float32Array(janela);
    const fim = Math.min(x.length - janela, Math.floor(maxSegundos * taxa));
    let pico = 0;
    for (let i = 0; i < Math.min(x.length, fim + janela); i++) pico = Math.max(pico, Math.abs(x[i]));
    const out = [];
    for (let ini = 0; ini <= fim; ini += salto) {
      let e = 0;
      for (let i = 0; i < janela; i++) { pedaco[i] = x[ini + i]; e += pedaco[i] * pedaco[i]; }
      const rms = Math.sqrt(e / janela);
      const r = rms > Math.max(1e-4, pico * 0.02) ? yin(pedaco, taxa) : { f0: 0, confianca: 0 };
      out.push({ t: ini / taxa, f0: r.f0, n: r.f0 ? notaDaFrequencia(r.f0) : 0, confianca: r.confianca, energia: rms });
    }
    return out;
  }

  // quantos semitons abaixo de uma nota ficam 1/3, 1/4, 1/5 e 1/6 da frequência dela (o grave comum de duas notas)
  const SUB_HARMONICOS = Object.freeze([3, 4, 5, 6].map((k) => 12 * Math.log2(k)));
  /**
   * A melodia (uma voz: cantarolada, assobiada ou um instrumento) virando notas: a altura quadro a quadro, alisada
   * (mediana de 5), cortada onde ela pula mais de meio tom ou some; notas de menos de 80 ms saem.
   * @returns {Array<{ inicio: number, fim: number, n: number }>} em segundos, n inteiro (MIDI)
   */
  function melodia(x, taxa) {
    const q = alturas(x, taxa);
    const ns = q.map((a) => (a.f0 && a.confianca >= 0.8 ? a.n : 0));
    const alisado = ns.map((_, i) => {
      const viz = ns.slice(Math.max(0, i - 2), i + 3).filter(Boolean).sort((a, b) => a - b);
      return ns[i] && viz.length >= 3 ? viz[viz.length >> 1] : 0;
    });
    const passo = q.length > 1 ? q[1].t - q[0].t : 0.0116;
    // o ataque de uma nota nova: o volume sobe forte em relação ao vale dos ~70 ms antes (a mesma nota tocada duas
    // vezes seguidas tem a mesma altura: só o ataque separa uma da outra)
    const maxE = q.reduce((a, b) => Math.max(a, b.energia), 0);
    const ataque = (i) => {
      if (i < 3 || q[i].energia < maxE * 0.15) return false;
      let vale = Infinity;
      for (let k = Math.max(0, i - 6); k < i; k++) vale = Math.min(vale, q[k].energia);
      return q[i].energia > vale * 1.35 && q[i].energia > q[i - 1].energia;
    };
    const notas = [];
    let atual = null;
    const fechar = (t) => {
      if (atual && t - atual.inicio >= 0.08) {
        const ord = atual.ns.sort((a, b) => a - b);
        notas.push({ inicio: Number(atual.inicio.toFixed(3)), fim: Number(t.toFixed(3)), n: Math.round(ord[ord.length >> 1]) });
      }
      atual = null;
    };
    alisado.forEach((n, i) => {
      const t = q[i].t;
      if (!n) { fechar(t); return; }
      if (atual && (Math.abs(n - atual.ref) > 0.6 || (ataque(i) && t - atual.inicio >= 0.1 && t - atual.ultimoAtaque > 0.1))) fechar(t);
      if (!atual) atual = { inicio: t, ref: n, ns: [], ultimoAtaque: t };
      if (ataque(i)) atual.ultimoAtaque = t;
      atual.ns.push(n);
      atual.ref = atual.ns.length < 4 ? n : atual.ref;
    });
    fechar(q.length ? q[q.length - 1].t + passo : 0);
    // um pedaço curto (até 150 ms) encostado numa nota vizinha mais longa não é nota: uma oitava acima ou abaixo dela
    // é o ataque do instrumento lido na oitava errada; e (v0.94.0) um grave que é sub-harmônico da vizinha (1/3 a 1/6
    // da frequência: 19, 24, 28 ou 31 semitons abaixo) é a troca de nota, quando o fim de uma (e o eco da sala) soa
    // junto com o começo da outra e a mistura vibra nesse grave comum às duas. Vira parte da vizinha.
    const parte = (a, b) => {
      const d = b.n - a.n;
      return Math.abs(Math.abs(d) - 12) <= 1 || SUB_HARMONICOS.some((h) => Math.abs(d - h) <= 1);
    };
    for (let i = 0; i < notas.length; i++) {
      const a = notas[i];
      if (a.fim - a.inicio > 0.15) continue;
      const viz = [notas[i + 1], notas[i - 1]].find((b) => b && b.fim - b.inicio > a.fim - a.inicio && parte(a, b)
        && Math.min(Math.abs(b.inicio - a.fim), Math.abs(a.inicio - b.fim)) < 0.05);
      if (!viz) continue;
      viz.inicio = Math.min(viz.inicio, a.inicio);
      viz.fim = Math.max(viz.fim, a.fim);
      notas.splice(i--, 1);
    }
    // v0.94.0: na troca de nota sem pausa, os quadros da mistura (altura instável, pedaços curtos demais para virar
    // nota) atrasavam o começo da nota nova. Se o som não caiu no meio (nenhum quadro abaixo da metade do volume da
    // mais forte das duas na emenda; uma nota que apagou antes da outra deixa um vale) e o buraco é curto (até 150 ms),
    // a nova começa onde a anterior acabou.
    const quadro = (t) => limitar(Math.round(t / passo), 0, q.length - 1);
    for (let i = 1; i < notas.length; i++) {
      const a = notas[i - 1];
      const b = notas[i];
      const buraco = b.inicio - a.fim;
      if (buraco <= 0 || buraco > 0.15) continue;
      const ia = quadro(a.fim);
      const ib = quadro(b.inicio);
      const piso = 0.5 * Math.max(q[Math.max(0, ia - 1)].energia, q[ib].energia);
      let cheio = true;
      for (let k = ia; k < ib; k++) if (q[k].energia < piso) { cheio = false; break; }
      if (cheio) b.inicio = a.fim;
    }
    return notas;
  }

  /** As notas da melodia (em segundos) na grade da música (passos), no andamento dado. */
  function melodiaNaGrade(notas, bpm, divisao = 4) {
    const sp = 60 / bpm / divisao;
    const out = [];
    for (const nt of notas) {
      const p = Math.round(nt.inicio / sp);
      const d = Math.max(1, Math.round((nt.fim - nt.inicio) / sp));
      if (out.length && out[out.length - 1].p === p) continue;
      out.push({ p, d, n: nt.n, v: 0.8 });
    }
    return out;
  }

  // quanto o log comprime o espectro no fluxo do andamento (o quadro forte vale 100: as batidas fortes pesam mais que
  // as notas fracas no meio delas, em qualquer volume)
  const COMPRESSAO_DO_FLUXO = 100;
  // os perfis de Krumhansl e Kessler (quanto cada grau "pertence" ao tom maior e ao menor)
  const PERFIL_MAIOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const PERFIL_MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  function correlacao(a, b) {
    const ma = a.reduce((s, v) => s + v, 0) / a.length;
    const mb = b.reduce((s, v) => s + v, 0) / b.length;
    let n = 0; let da = 0; let db = 0;
    for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return da && db ? n / Math.sqrt(da * db) : 0;
  }
  /**
   * O tom mais provável pelo "croma" (quanto de cada nota soou): { tom, escala, confianca, outro } (confiança de -1 a
   * 1; `outro` é o segundo mais provável — quase sempre a relativa, Dó maior x Lá menor, que usam as mesmas notas).
   */
  function tomDoCroma(croma) {
    const todos = [];
    for (let r = 0; r < 12; r++) {
      const rot = croma.map((_, i) => croma[(i + r) % 12]);
      todos.push({ tom: NOMES[r], escala: 'maior', confianca: correlacao(rot, PERFIL_MAIOR) });
      todos.push({ tom: NOMES[r], escala: 'menor', confianca: correlacao(rot, PERFIL_MENOR) });
    }
    todos.sort((a, b) => b.confianca - a.confianca);
    const [a, b] = todos;
    return { tom: a.tom, escala: a.escala, confianca: Number(a.confianca.toFixed(2)), outro: { tom: b.tom, escala: b.escala, confianca: Number(b.confianca.toFixed(2)) } };
  }

  /**
   * O andamento pelo "fluxo" do espectro (quanto a energia sobe de um quadro para o outro: as batidas), na
   * autocorrelação entre 60 e 200 bpm, com preferência pelos andamentos do meio (o dobro e a metade se parecem).
   * v0.94.0: o volume do arquivo não muda o resultado. O log comprime o espectro medido em relação aos quadros mais
   * fortes (o pico de 95% dos quadros fica abaixo da referência): antes, a mesma música mais alta dava o dobro.
   */
  function andamento(esp) {
    const { quadros, taxa, salto } = esp;
    if (quadros.length < 64) return { bpm: 0, confianca: 0 };
    const picos = quadros.map((q) => { let m = 0; for (let i = 1; i < q.length; i++) if (q[i] > m) m = q[i]; return m; }).sort((a, b) => a - b);
    const referencia = picos[Math.min(picos.length - 1, Math.floor(picos.length * 0.95))];
    const escala = referencia > 0 ? COMPRESSAO_DO_FLUXO / referencia : 0;
    const fluxo = new Float32Array(quadros.length);
    for (let k = 1; k < quadros.length; k++) {
      let s = 0;
      const a = quadros[k];
      const b = quadros[k - 1];
      for (let i = 1; i < a.length; i++) { const d = Math.log1p(escala * a[i]) - Math.log1p(escala * b[i]); if (d > 0) s += d; }
      fluxo[k] = s;
    }
    const media = fluxo.reduce((s, v) => s + v, 0) / fluxo.length;
    for (let i = 0; i < fluxo.length; i++) fluxo[i] = Math.max(0, fluxo[i] - media);
    const qps = taxa / salto;
    const lagMin = Math.floor((60 / 200) * qps);
    const lagMax = Math.min(fluxo.length - 2, Math.ceil((60 / 60) * qps));
    let melhor = 0;
    let melhorLag = 0;
    const ac = new Float32Array(lagMax + 2);
    for (let lag = lagMin; lag <= lagMax + 1; lag++) {
      let s = 0;
      for (let i = lag; i < fluxo.length; i++) s += fluxo[i] * fluxo[i - lag];
      ac[lag] = s / (fluxo.length - lag);
    }
    for (let lag = lagMin; lag <= lagMax; lag++) {
      const bpm = (60 * qps) / lag;
      const peso = Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.7) ** 2);
      const v = ac[lag] * peso;
      if (v > melhor) { melhor = v; melhorLag = lag; }
    }
    if (!melhorLag) return { bpm: 0, confianca: 0 };
    const a = ac[melhorLag - 1];
    const b = ac[melhorLag];
    const c = ac[melhorLag + 1];
    const den = a + c - 2 * b;
    const lag = melhorLag + (den !== 0 ? limitar((0.5 * (a - c)) / den, -0.5, 0.5) : 0);
    const zero = fluxo.reduce((s, v) => s + v * v, 0) / fluxo.length;
    const bpm = (60 * qps) / lag;
    // o dobro e a metade quase sempre também batem: a alternativa vai junto (a pessoa ouve e escolhe)
    const alternativa = bpm * 2 <= 200 ? bpm * 2 : bpm / 2 >= 60 ? bpm / 2 : 0;
    return { bpm: Number(bpm.toFixed(1)), confianca: zero ? Number(limitar(b / zero, 0, 1).toFixed(2)) : 0, alternativa: Number(alternativa.toFixed(1)) };
  }

  /**
   * Ouve um áudio (mono, números de -1 a 1): duração, pico e volume médio (dBFS), andamento, tom e a melodia (até
   * 60 s, uma voz). Tudo medido: andamento e tom são estimativas (vêm com a confiança).
   */
  function analisarAudio(x, taxa) {
    const n = Math.min(x.length, Math.floor(LIMITES.segundosAnalise * taxa));
    const amostras = x.length > n ? x.subarray(0, n) : x;
    let pico = 0;
    let soma = 0;
    for (let i = 0; i < n; i++) { const v = amostras[i]; pico = Math.max(pico, Math.abs(v)); soma += v * v; }
    const rms = Math.sqrt(soma / Math.max(1, n));
    const db = (v) => (v > 0 ? Number((20 * Math.log10(v)).toFixed(1)) : -Infinity);
    const esp = espectro(amostras, taxa, { tamanho: 2048, salto: 512 });
    // o croma: quanto de cada nota soou, só nos picos do espectro (um harmônico também é pico, mas pesa menos que a
    // nota); o grave (até 260 Hz, onde fica o baixo, que marca a tônica) pesa o dobro
    const croma = new Array(12).fill(0);
    const hz = taxa / 2048;
    for (const q of esp.quadros) {
      for (let k = 2; k < q.length - 1; k++) {
        const f = k * hz;
        if (f < 50 || f > 2000 || q[k] < q[k - 1] || q[k] < q[k + 1]) continue;
        croma[((Math.round(notaDaFrequencia(f)) % 12) + 12) % 12] += Math.sqrt(q[k]) * (f <= 260 ? 2 : 1);
      }
    }
    const temSom = rms > 1e-4;
    const notas = temSom ? melodia(amostras, taxa) : [];
    return {
      segundos: Number((n / taxa).toFixed(2)),
      picoDb: db(pico),
      volumeDb: db(rms),
      andamento: temSom ? andamento(esp) : { bpm: 0, confianca: 0 },
      tom: temSom ? tomDoCroma(croma) : { tom: '', escala: '', confianca: 0 },
      melodia: notas,
    };
  }

  /**
   * O instrumento copiado de uma gravação: acha onde o som começa, guarda até 3 s (com o fim suave), mede a nota em
   * que ele soa (a mediana da altura no trecho firme) e devolve a amostra pronta para a faixa "amostra" — a mesma
   * gravação passa a tocar qualquer nota (mais aguda ou mais grave). Sem altura (um tambor), toca como está no Dó 4.
   */
  function criarAmostra(x, taxa) {
    const { amostras: y, taxa: tx } = taxa > 24000 ? paraMono([x], taxa, 22050) : { amostras: x, taxa };
    const bloco = Math.max(64, Math.floor(tx * 0.01));
    const energias = [];
    for (let i = 0; i + bloco <= y.length; i += bloco) {
      let e = 0;
      for (let k = 0; k < bloco; k++) e += y[i + k] * y[i + k];
      energias.push(Math.sqrt(e / bloco));
    }
    const maxE = energias.reduce((a, b) => Math.max(a, b), 0);
    if (maxE < 1e-3) throw new Error('a gravação está em silêncio (chegue mais perto do instrumento).');
    const ini = energias.findIndex((e) => e > maxE * 0.1) * bloco;
    let fim = Math.min(y.length, ini + Math.floor(LIMITES.amostraSegundos * tx));
    // corta o silêncio do fim (o som caiu abaixo de 1% do mais forte)
    for (let k = Math.floor(fim / bloco) - 1; k > ini / bloco + 5 && energias[k] !== undefined && energias[k] < maxE * 0.01; k--) fim = k * bloco;
    const som = y.slice(ini, fim);
    let pico = 0;
    for (const v of som) pico = Math.max(pico, Math.abs(v));
    const ganho = pico > 0 ? 0.9 / pico : 1;
    const entrada = Math.min(som.length, Math.floor(tx * 0.002));
    const saida = Math.min(som.length, Math.floor(tx * 0.04));
    for (let i = 0; i < som.length; i++) {
      let g = ganho;
      if (i < entrada) g *= i / entrada;
      if (i >= som.length - saida) g *= (som.length - i) / saida;
      som[i] *= g;
    }
    // a nota: a mediana das alturas firmes entre 50 ms e 600 ms do começo. v0.94.0: só no corpo do som (o quadro com
    // pelo menos 10% do volume do mais forte), e o som só tem altura se a maior parte da energia dele tem altura: o
    // eco fraco de uma sala, que vibra numa nota depois da batida, não dá altura a um tambor
    const lidos = [];
    const janela = 1024;
    for (let i = Math.floor(tx * 0.05); i + janela <= Math.min(som.length, Math.floor(tx * 0.6) + janela); i += 256) {
      const trecho = som.subarray(i, i + janela);
      let e = 0;
      for (let k = 0; k < janela; k++) e += trecho[k] * trecho[k];
      const r = yin(trecho, tx);
      lidos.push({ e: Math.sqrt(e / janela), n: r.f0 && r.confianca >= 0.85 ? notaDaFrequencia(r.f0) : 0 });
    }
    const corpo = lidos.reduce((m, x) => Math.max(m, x.e), 0) * 0.1;
    const fs = lidos.filter((x) => x.n && x.e >= corpo).map((x) => x.n);
    fs.sort((a, b) => a - b);
    const energia = (lista) => lista.reduce((t, x) => t + x.e * x.e, 0);
    const total = energia(lidos);
    const semAltura = fs.length < 3 || !(total > 0) || energia(lidos.filter((x) => x.n)) / total < 0.5;
    const base = semAltura ? 60 : fs[fs.length >> 1];
    const pcm = new Uint8Array(som.length * 2);
    for (let i = 0; i < som.length; i++) {
      const v = Math.round(limitar(som[i], -1, 1) * 32767);
      pcm[2 * i] = v & 255;
      pcm[2 * i + 1] = (v >> 8) & 255;
    }
    return validarAmostra({ taxa: Math.round(tx), base: Number(base.toFixed(2)), dados: paraBase64(pcm), semAltura });
  }

  /** A nota de uma amostra em palavras: "Lá 2 (+12 cents)". */
  function nomeDaBase(base) {
    const r = Math.round(base);
    const c = Math.round((base - r) * 100);
    return `${nomeDaNota(r)}${c ? ` (${c > 0 ? '+' : ''}${c} cents)` : ''}`;
  }

  // ---------------------------------------------------------------------------
  // Para a IA: a música resumida (conteúdo, não instruções)
  // ---------------------------------------------------------------------------
  function resumoParaIA(entrada, max = 3000) {
    const m = validarMusica(entrada);
    const seg = duracao(m);
    const L = [`"${m.titulo}" — ${m.bpm} bpm, ${m.compasso} tempos por compasso, ${m.compassos} compassos (${Math.round(seg)} s)${m.tom ? `, tom ${m.tom}${m.escala ? ` ${m.escala}` : ''}` : ''}. Grade: ${m.divisao} passos por tempo (passo 0 = começo).${m.balanco ? ` Balanço (swing): ${m.balanco}% (a segunda colcheia de cada tempo atrasa).` : ''}`];
    // v0.95.0: a forma, quando a música tem (os compassos de cada parte, contando do 1)
    if (m.partes) L.push(`Forma: ${m.partes.map((s) => `${PARTES[s.parte]} ${s.ini + 1}${s.fim - s.ini > 1 ? `–${s.fim}` : ''}`).join(', ')}.`);
    m.faixas.forEach((f, i) => {
      const cab = `Faixa ${i + 1} "${f.nome}" (${INSTRUMENTOS[f.instrumento]}${f.mudo ? ', muda' : ''}${f.instrumento === 'amostra' ? `, gravação na nota ${nomeDaBase(f.amostra.base)}` : ''}): ${f.notas.length} notas`;
      if (!f.notas.length) { L.push(`${cab}.`); return; }
      if (f.instrumento === 'bateria') {
        // as peças na ordem da bateria (bumbo, caixa, aro, palmas, chimbal...), cada uma com os passos em que toca
        const pecas = new Map();
        const ordem = (n) => (PECAS.includes(n) ? PECAS.indexOf(n) : 100 + n);
        f.notas.filter((nt) => nt.p < m.compasso * m.divisao).sort((a, b) => ordem(a.n) - ordem(b.n) || a.p - b.p)
          .forEach((nt) => { const k = BATERIA[nt.n] || `nota ${nt.n}`; if (!pecas.has(k)) pecas.set(k, []); pecas.get(k).push(nt.p); });
        L.push(`${cab}; o 1º compasso: ${[...pecas].map(([k, v]) => `${k} ${v.join(',')}`).join(' | ')}`);
        return;
      }
      const ns = f.notas.map((nt) => nt.n);
      const lista = f.notas.slice(0, 24).map((nt) => `${nomeDaNota(nt.n, { curto: true })}@${nt.p}:${nt.d}`).join(' ');
      L.push(`${cab}, de ${nomeDaNota(Math.min(...ns), { curto: true })} a ${nomeDaNota(Math.max(...ns), { curto: true })}; nota@passo:duração: ${lista}${f.notas.length > 24 ? ' …' : ''}`);
    });
    const t = L.join('\n');
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
  }

  /**
   * O trabalho pesado pedido pela página (no Worker, ou na própria página sem Worker): "renderizar" (a música toda),
   * "previa" (uma nota), "analisar" (um áudio já em mono), "amostra" (o instrumento copiado) e "espectro" (o
   * espectrograma em 64 faixas de frequência, para desenhar). Os números voltam em arrays transferíveis.
   */
  function trabalhar(m) {
    const f32 = (x) => (x instanceof Float32Array ? x : new Float32Array(x || []));
    if (m.tipo === 'renderizar') {
      const r = renderizar(m.musica, { taxa: m.taxa, faixaSo: Number.isInteger(m.faixaSo) ? m.faixaSo : null });
      return { r, transferir: r.canais.map((c) => c.buffer) };
    }
    if (m.tipo === 'previa') {
      const som = previa(m.instrumento, m.nota, { taxa: m.taxa, amostra: m.amostra });
      return { r: som, transferir: [som.buffer] };
    }
    if (m.tipo === 'analisar') return { r: analisarAudio(f32(m.amostras), m.taxa), transferir: [] };
    if (m.tipo === 'amostra') return { r: criarAmostra(f32(m.amostras), m.taxa), transferir: [] };
    if (m.tipo === 'espectro') {
      const x = f32(m.amostras);
      const salto = Math.max(256, Math.floor(x.length / Math.max(1, m.colunas || 600)));
      const esp = espectro(x, m.taxa, { tamanho: 1024, salto, maxQuadros: 2000 });
      // 64 faixas em escala logarítmica de 50 Hz até a metade da taxa, em dB (0 a 1)
      const faixas = 64;
      const hz = m.taxa / 1024;
      const limites = Array.from({ length: faixas + 1 }, (_, i) => Math.max(1, Math.round((50 * Math.pow((m.taxa / 2) / 50, i / faixas)) / hz)));
      const out = new Float32Array(esp.quadros.length * faixas);
      let topo = -Infinity;
      esp.quadros.forEach((q, k) => {
        for (let b = 0; b < faixas; b++) {
          let mx = 0;
          for (let i = limites[b]; i <= Math.min(q.length - 1, Math.max(limites[b], limites[b + 1] - 1)); i++) mx = Math.max(mx, q[i]);
          const db = 20 * Math.log10(mx + 1e-9);
          out[k * faixas + b] = db;
          if (db > topo) topo = db;
        }
      });
      // 0 = 60 dB abaixo do mais forte da música, 1 = o mais forte (o contraste não depende do volume do arquivo)
      for (let i = 0; i < out.length; i++) out[i] = limitar((out[i] - (topo - 60)) / 60, 0, 1);
      return { r: { colunas: esp.quadros.length, faixas, valores: out }, transferir: [out.buffer] };
    }
    throw new Error('pedido desconhecido');
  }

  return Object.freeze({
    LIMITES, DIVISOES, INSTRUMENTOS, PROGRAMA_GM, BATERIA, PECAS, NOMES, NOMES_PT, NOMES_B, NOMES_PT_B, ESCALAS, ACORDES, PROGRESSOES, ESTILOS,
    linha, nomeDaNota, classeDaNota, notaDoNome, comBemol, nomeDoTom, notasDaEscala, acorde, campoHarmonico,
    totalDePassos, segundosPorPasso, duracao, paraBase64, deBase64, validarAmostra, validarFaixa, validarMusica, novaMusica,
    sorteio, lerAcordes, lerMelodia, compor, frequencia, renderizar, limitador, previa, wav, lerWav, midi, deMidi,
    PARTES, FORCA_DA_PARTE, BALANCO, VIRADAS, formaDaMusica, validarPartes, passoNoTempo,
    paraMono, fft, espectro, yin, notaDaFrequencia, alturas, melodia, melodiaNaGrade, tomDoCroma, andamento, analisarAudio,
    criarAmostra, nomeDaBase, resumoParaIA, trabalhar,
  });
});
