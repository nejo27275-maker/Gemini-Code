/* editor-nucleo.js (v0.105.0) — o núcleo do editor de vídeo e áudio da versão web (editor.js), sem tela e sem rede, para
 * os testes rodarem no Node:
 *  - o trecho (início e fim conferidos contra a duração), o tempo escrito ("1:05,5") e lido;
 *  - as legendas: ler um SRT (ou WebVTT), escrever o SRT, a legenda de um instante, quebrar em linhas curtas e deslocar
 *    para o trecho cortado;
 *  - o pedido de legendas à IA (a instrução e a leitura do JSON que ela devolve, conferido item por item);
 *  - o som: cortar (amostras de cada canal), entrada e saída suaves, ajustar o volume e escrever o WAV (PCM 16 bits).
 * Nada daqui toca na rede ou no arquivo da pessoa. UMD: window.GeminiEditor no navegador, module.exports no Node. */
(function (raiz, fabrica) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiEditor = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_LEGENDAS = 2000;
  const MAX_TEXTO_LEGENDA = 300;
  const MAX_SEGUNDOS = 6 * 60 * 60;
  const MAX_SEGUNDOS_LEGENDAR = 6 * 60; // o som que vai para a IA legendar (WAV de 16 kHz mono: ~11,5 MB, cabe no pedido)
  const LINHA_LEGENDA = 42; // caracteres por linha (o costume das legendas)
  // sem os controles C0 (fora a quebra de linha) e sem os invisíveis e de direção: o texto vai para a tela e para o arquivo
  const INVISIVEIS = /[\u0000-\u0009\u000b-\u001f\u007f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g; // eslint-disable-line no-control-regex

  const numero = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : NaN);
  const limpo = (t, max = MAX_TEXTO_LEGENDA) => String(typeof t === 'string' ? t : '').replace(INVISIVEIS, '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, max);

  /** "1:05,5" / "01:02:03.250" / "65.5" -> segundos (NaN quando não é um tempo). */
  function lerTempo(t) {
    if (typeof t === 'number') return Number.isFinite(t) && t >= 0 ? t : NaN;
    const s = String(t || '').trim().replace(',', '.');
    const m = /^(?:(\d{1,2}):)?(?:(\d{1,2}):)?(\d{1,5}(?:\.\d{1,3})?)$/.exec(s);
    if (!m) return NaN;
    const partes = [m[1], m[2], m[3]].filter((x) => x !== undefined).map(Number);
    let seg = 0;
    for (const p of partes) seg = seg * 60 + p;
    return seg <= MAX_SEGUNDOS ? seg : NaN;
  }
  /** segundos -> "1:05,5" (com as horas só quando passa de uma). */
  function tempoLegivel(seg) {
    const s = Math.max(0, Number(seg) || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const resto = (Math.round(r * 10) / 10).toFixed(1).replace('.', ',').padStart(4, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${resto}` : `${m}:${resto}`;
  }
  /** O trecho conferido: { inicio, fim, segundos } dentro de [0, duracao], com pelo menos 0,1 s. Lança com o motivo. */
  function trecho(inicio, fim, duracao) {
    const d = numero(duracao);
    if (!Number.isFinite(d) || d <= 0) throw new Error('não deu para saber a duração do arquivo');
    let a = typeof inicio === 'string' ? lerTempo(inicio) : numero(inicio);
    let b = typeof fim === 'string' ? lerTempo(fim) : numero(fim);
    if (!Number.isFinite(a)) a = 0;
    if (!Number.isFinite(b)) b = d;
    a = Math.max(0, Math.min(a, d));
    b = Math.max(0, Math.min(b, d));
    if (b - a < 0.1) throw new Error('o fim precisa vir depois do início (pelo menos um décimo de segundo)');
    return { inicio: a, fim: b, segundos: b - a };
  }

  // ---------------------------------------------------------------------------
  // As legendas
  // ---------------------------------------------------------------------------
  const TEMPO_SRT = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;
  const seg = (m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
  /** Um SRT (ou WebVTT) -> [{ inicio, fim, texto }], na ordem do tempo; blocos estragados ficam de fora. */
  function lerSrt(texto) {
    const t = String(texto || '').replace(/\r\n?/g, '\n').replace(/^\ufeff/, '').replace(/^WEBVTT[^\n]*\n/, '');
    const out = [];
    for (const bloco of t.split(/\n{2,}/)) {
      const linhas = bloco.split('\n').filter((l) => l.trim() !== '');
      const i = linhas.findIndex((l) => l.includes('-->'));
      if (i < 0) continue;
      const [a, b] = linhas[i].split('-->');
      const ma = TEMPO_SRT.exec(a);
      const mb = TEMPO_SRT.exec(b || '');
      if (!ma || !mb) continue;
      const inicio = seg(ma);
      const fim = seg(mb);
      const txt = limpo(linhas.slice(i + 1).join('\n'));
      if (!(fim > inicio) || !txt) continue;
      out.push({ inicio, fim, texto: txt });
      if (out.length >= MAX_LEGENDAS) break;
    }
    return out.sort((x, y) => x.inicio - y.inicio);
  }
  const doisDigitos = (n) => String(n).padStart(2, '0');
  function tempoSrt(s) {
    const ms = Math.round(Math.max(0, s) * 1000);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const ss = Math.floor((ms % 60000) / 1000);
    return `${doisDigitos(h)}:${doisDigitos(m)}:${doisDigitos(ss)},${String(ms % 1000).padStart(3, '0')}`;
  }
  /** [{ inicio, fim, texto }] -> o texto de um .srt. */
  function srtDe(legendas) {
    return (Array.isArray(legendas) ? legendas : []).slice(0, MAX_LEGENDAS)
      .map((l, i) => `${i + 1}\n${tempoSrt(l.inicio)} --> ${tempoSrt(l.fim)}\n${limpo(l.texto)}\n`).join('\n');
  }
  /** A legenda que aparece no instante `t` (ou null). */
  function legendaEm(legendas, t) {
    for (const l of Array.isArray(legendas) ? legendas : []) if (t >= l.inicio && t < l.fim) return l;
    return null;
  }
  /** O texto em linhas de até `max` caracteres (sem cortar palavra, a não ser uma maior que a linha); no máximo 3. */
  function quebrar(texto, max = LINHA_LEGENDA) {
    const linhas = [];
    for (const paragrafo of limpo(texto).split('\n')) {
      let atual = '';
      for (const palavra of paragrafo.split(' ')) {
        const p = palavra.length > max ? `${palavra.slice(0, max - 1)}…` : palavra;
        if (!atual) atual = p;
        else if (`${atual} ${p}`.length <= max) atual = `${atual} ${p}`;
        else { linhas.push(atual); atual = p; }
      }
      if (atual) linhas.push(atual);
    }
    return linhas.slice(0, 3);
  }
  /** As legendas do arquivo inteiro -> as do trecho cortado (o tempo passa a contar do início do trecho). */
  function legendasDoTrecho(legendas, { inicio, fim }) {
    return (Array.isArray(legendas) ? legendas : [])
      .filter((l) => l.fim > inicio && l.inicio < fim)
      .map((l) => ({ inicio: Math.max(0, l.inicio - inicio), fim: Math.min(fim, l.fim) - inicio, texto: l.texto }));
  }

  // ---------------------------------------------------------------------------
  // O pedido de legendas à IA (o som do trecho vai junto)
  // ---------------------------------------------------------------------------
  const INSTRUCAO_LEGENDAR = [
    'Você transcreve o áudio para legendas. Responda SÓ com um JSON: {"legendas": [{"inicio": segundos, "fim": segundos, "texto": "a fala"}]}.',
    'Cada legenda com até 2 linhas curtas (cerca de 80 caracteres) e de 1 a 7 segundos, na ordem do tempo, sem sobrepor.',
    'Escreva no idioma falado, com a ortografia e a pontuação corretas. Não invente fala: trecho sem fala fica sem legenda. Sons importantes podem ir entre colchetes, como [música].',
  ].join(' ');
  /** O JSON da IA -> as legendas conferidas (tempos dentro do som, texto limpo, na ordem, sem sobrepor). */
  function lerLegendasDaIa(texto, duracao) {
    let j;
    try { j = JSON.parse(String(texto || '').replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new Error('a IA não devolveu as legendas no formato certo: tente de novo'); }
    const lista = Array.isArray(j) ? j : j && Array.isArray(j.legendas) ? j.legendas : null;
    if (!lista) throw new Error('a IA não devolveu as legendas no formato certo: tente de novo');
    const d = numero(duracao);
    const out = [];
    for (const l of lista.slice(0, MAX_LEGENDAS)) {
      if (!l || typeof l !== 'object') continue;
      let a = numero(l.inicio);
      let b = numero(l.fim);
      const txt = limpo(l.texto);
      if (!Number.isFinite(a) || !Number.isFinite(b) || !txt) continue;
      if (Number.isFinite(d)) { a = Math.min(Math.max(0, a), d); b = Math.min(Math.max(0, b), d); }
      if (!(b > a)) continue;
      out.push({ inicio: a, fim: b, texto: txt });
    }
    out.sort((x, y) => x.inicio - y.inicio);
    for (let i = 1; i < out.length; i++) if (out[i].inicio < out[i - 1].fim) out[i - 1].fim = out[i].inicio;
    return out.filter((l) => l.fim > l.inicio);
  }

  // ---------------------------------------------------------------------------
  // O som
  // ---------------------------------------------------------------------------
  /** Os canais (Float32Array) cortados no trecho. */
  function cortarCanais(canais, taxa, { inicio, fim }) {
    const a = Math.max(0, Math.floor(inicio * taxa));
    return canais.map((c) => c.slice(a, Math.min(c.length, Math.ceil(fim * taxa))));
  }
  /** Entrada e saída suaves (em `segundos`), no lugar. */
  function suavizar(canais, taxa, segundos = 0.5) {
    for (const c of canais) {
      const n = Math.min(Math.floor(segundos * taxa), Math.floor(c.length / 2));
      for (let i = 0; i < n; i++) { const g = i / n; c[i] *= g; c[c.length - 1 - i] *= g; }
    }
    return canais;
  }
  /** O volume ajustado para o pico chegar a `alvo` (no máximo 10 vezes mais alto), no lugar. Devolve o ganho. */
  function normalizar(canais, alvo = 0.95) {
    let pico = 0;
    for (const c of canais) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > pico) pico = v; }
    if (!pico) return 1;
    const ganho = Math.min(10, alvo / pico);
    for (const c of canais) for (let i = 0; i < c.length; i++) c[i] *= ganho;
    return ganho;
  }
  /** Os canais -> um WAV PCM de 16 bits (Uint8Array). */
  function wav(canais, taxa) {
    const nc = Math.max(1, canais.length);
    const n = canais.length ? canais[0].length : 0;
    const dados = n * nc * 2;
    const b = new Uint8Array(44 + dados);
    const v = new DataView(b.buffer);
    const txt = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    txt(0, 'RIFF'); v.setUint32(4, 36 + dados, true); txt(8, 'WAVE'); txt(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, taxa, true);
    v.setUint32(28, taxa * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, dados, true);
    let o = 44;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < nc; c++) {
        const s = Math.max(-1, Math.min(1, canais[c] ? canais[c][i] : 0));
        v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        o += 2;
      }
    }
    return b;
  }
  /** O nome do arquivo de saída: o nome original sem a extensão (só letras, números, - e _), mais o sufixo. */
  function nomeDeSaida(original, sufixo, extensao) {
    const base = String(original || 'arquivo').replace(/\.[^.]{1,5}$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'arquivo';
    return `${base}-${sufixo}.${extensao}`;
  }

  return {
    MAX_LEGENDAS, MAX_SEGUNDOS_LEGENDAR, LINHA_LEGENDA, INSTRUCAO_LEGENDAR,
    lerTempo, tempoLegivel, trecho, lerSrt, srtDe, tempoSrt, legendaEm, quebrar, legendasDoTrecho, lerLegendasDaIa,
    cortarCanais, suavizar, normalizar, wav, nomeDeSaida, limpo,
  };
});
