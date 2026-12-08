/* xadrez-motor.js (v0.61.0) — o xadrez do gemini-code: as regras inteiras (roque, en passant, promoção, xeque,
 * xeque-mate, afogamento, 50 lances, repetição tripla, material insuficiente), FEN e PGN, a notação em português
 * (R, D, T, B, C) e em inglês, o adversário (busca alfa-beta com níveis de 1 a 8) e o professor (avaliar o lance do
 * aluno, dica em três passos, explicar um lance, aberturas, lições e problemas).
 * Puro, sem DOM: roda no Node (require), na página (window.XadrezMotor) e num Web Worker (a página pede o lance da
 * máquina sem travar a tela). Conferido pelo "perft" (a contagem de lances das posições de referência). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    raiz.XadrezMotor = api;
    // num Web Worker: { id, tipo, fen, historico, ... } -> { id, ok, r } (api.responder; a página não trava)
    if (typeof raiz.importScripts === 'function' && typeof raiz.postMessage === 'function' && typeof document === 'undefined') {
      raiz.onmessage = (ev) => {
        const m = ev.data || {};
        try { raiz.postMessage({ id: m.id, ok: true, r: api.responder(m) }); } catch (e) { raiz.postMessage({ id: m.id, ok: false, erro: String((e && e.message) || e) }); }
      };
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // v0.92.0: só texto ou número viram texto, e só número ou texto viram número: String()/Number() de um objeto vindo de
  // fora ({"toString":1,"valueOf":1}) quebrava com o erro interno do V8
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
  const numeroDe = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

  // ---------------------------------------------------------------------------
  // Peças e casas. Casa 0 = a8 ... 7 = h8, 56 = a1 ... 63 = h1 (a ordem do FEN).
  // ---------------------------------------------------------------------------
  const P = 1; const N = 2; const B = 3; const R = 4; const Q = 5; const K = 6;
  const BRANCO = 0; const PRETO = 8;
  const LETRA_FEN = ['', 'P', 'N', 'B', 'R', 'Q', 'K'];
  const LETRA_PT = { [P]: '', [N]: 'C', [B]: 'B', [R]: 'T', [Q]: 'D', [K]: 'R' };
  const LETRA_EN = { [P]: '', [N]: 'N', [B]: 'B', [R]: 'R', [Q]: 'Q', [K]: 'K' };
  const NOME_PT = { [P]: 'peão', [N]: 'cavalo', [B]: 'bispo', [R]: 'torre', [Q]: 'dama', [K]: 'rei' };
  const ARTIGO = { [P]: 'o', [N]: 'o', [B]: 'o', [R]: 'a', [Q]: 'a', [K]: 'o' };
  const VALOR = [0, 100, 320, 330, 500, 900, 0];
  const SIMBOLO = { 1: '♙', 2: '♘', 3: '♗', 4: '♖', 5: '♕', 6: '♔', 9: '♟', 10: '♞', 11: '♝', 12: '♜', 13: '♛', 14: '♚' };
  const INICIO = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const tipo = (p) => p & 7;
  const cor = (p) => p & 8;
  const col = (s) => s & 7;
  const lin = (s) => s >> 3; // 0 = oitava fileira
  const nomeCasa = (s) => `${'abcdefgh'[col(s)]}${8 - lin(s)}`;
  const casaDe = (t) => { const m = /^([a-h])([1-8])$/.exec(comoTexto(t)); return m ? (8 - Number(m[2])) * 8 + 'abcdefgh'.indexOf(m[1]) : -1; };

  // ---------------------------------------------------------------------------
  // Tabelas de movimento
  // ---------------------------------------------------------------------------
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]; // [dl, dc]: N S O L e diagonais
  const RAIOS = [];
  const CAVALO = [];
  const REI = [];
  for (let s = 0; s < 64; s++) {
    const l = lin(s);
    const c = col(s);
    RAIOS.push(DIRS.map(([dl, dc]) => {
      const r = [];
      for (let k = 1; k < 8; k++) { const nl = l + dl * k; const nc = c + dc * k; if (nl < 0 || nl > 7 || nc < 0 || nc > 7) break; r.push(nl * 8 + nc); }
      return r;
    }));
    CAVALO.push([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]].map(([dl, dc]) => [l + dl, c + dc]).filter(([a, b]) => a >= 0 && a < 8 && b >= 0 && b < 8).map(([a, b]) => a * 8 + b));
    REI.push(DIRS.map(([dl, dc]) => [l + dl, c + dc]).filter(([a, b]) => a >= 0 && a < 8 && b >= 0 && b < 8).map(([a, b]) => a * 8 + b));
  }
  const RETOS = [0, 1, 2, 3];
  const DIAGONAIS = [4, 5, 6, 7];

  // ---------------------------------------------------------------------------
  // Zobrist (duas metades de 32 bits, sementes fixas: o mesmo hash em todo lugar)
  // ---------------------------------------------------------------------------
  let semente = 0x9e3779b9;
  const rnd = () => { semente ^= semente << 13; semente ^= semente >>> 17; semente ^= semente << 5; return semente >>> 0; };
  const Z_PECA = Array.from({ length: 15 }, () => Array.from({ length: 64 }, () => [rnd(), rnd()]));
  const Z_VEZ = [rnd(), rnd()];
  const Z_ROQUE = Array.from({ length: 16 }, () => [rnd(), rnd()]);
  const Z_EP = Array.from({ length: 8 }, () => [rnd(), rnd()]);
  const chaveDe = (h) => (h[0] >>> 0) * 4294967296 + (h[1] >>> 0);

  // ---------------------------------------------------------------------------
  // A posição
  // ---------------------------------------------------------------------------
  function vazia() {
    return { t: new Int8Array(64), vez: BRANCO, roque: 0, ep: -1, meio: 0, numero: 1, reis: [-1, -1], h: [0, 0], historico: [], pilha: [] };
  }

  function recalcularHash(p) {
    let a = 0;
    let b = 0;
    for (let s = 0; s < 64; s++) if (p.t[s]) { a ^= Z_PECA[p.t[s]][s][0]; b ^= Z_PECA[p.t[s]][s][1]; }
    if (p.vez === PRETO) { a ^= Z_VEZ[0]; b ^= Z_VEZ[1]; }
    a ^= Z_ROQUE[p.roque][0]; b ^= Z_ROQUE[p.roque][1];
    if (p.ep >= 0) { a ^= Z_EP[col(p.ep)][0]; b ^= Z_EP[col(p.ep)][1]; }
    p.h = [a >>> 0, b >>> 0];
  }

  /** Lê um FEN. Recusa o que não é uma posição possível de jogar (sem um rei de cada cor, peão na 1ª/8ª...). */
  function deFen(fen) {
    const partes = String(fen || '').trim().split(/\s+/);
    if (partes.length < 2) throw new Error('FEN incompleto');
    const p = vazia();
    const linhas = partes[0].split('/');
    if (linhas.length !== 8) throw new Error('FEN: o tabuleiro precisa de 8 fileiras');
    for (let l = 0; l < 8; l++) {
      let c = 0;
      for (const ch of linhas[l]) {
        if (/[1-8]/.test(ch)) { c += Number(ch); continue; }
        const i = 'PNBRQK'.indexOf(ch.toUpperCase());
        if (i < 0 || c > 7) throw new Error(`FEN: peça desconhecida "${ch}"`);
        const peca = (i + 1) | (ch === ch.toUpperCase() ? BRANCO : PRETO);
        p.t[l * 8 + c] = peca;
        if (tipo(peca) === K) {
          if (p.reis[cor(peca) ? 1 : 0] >= 0) throw new Error('FEN: dois reis da mesma cor');
          p.reis[cor(peca) ? 1 : 0] = l * 8 + c;
        }
        if (tipo(peca) === P && (l === 0 || l === 7)) throw new Error('FEN: peão na primeira ou na última fileira');
        c++;
      }
      if (c !== 8) throw new Error(`FEN: a fileira ${8 - l} não tem 8 casas`);
    }
    if (p.reis[0] < 0 || p.reis[1] < 0) throw new Error('FEN: falta um rei');
    if (partes[1] !== 'w' && partes[1] !== 'b') throw new Error('FEN: de quem é a vez (w ou b)?');
    p.vez = partes[1] === 'w' ? BRANCO : PRETO;
    const roque = partes[2] || '-';
    if (!/^(-|K?Q?k?q?)$/.test(roque)) throw new Error('FEN: roque inválido');
    p.roque = (roque.includes('K') ? 1 : 0) | (roque.includes('Q') ? 2 : 0) | (roque.includes('k') ? 4 : 0) | (roque.includes('q') ? 8 : 0);
    // o roque só vale com o rei e a torre no lugar
    if (p.t[60] !== K) p.roque &= ~3;
    if (p.t[63] !== R) p.roque &= ~1;
    if (p.t[56] !== R) p.roque &= ~2;
    if (p.t[4] !== (K | PRETO)) p.roque &= ~12;
    if (p.t[7] !== (R | PRETO)) p.roque &= ~4;
    if (p.t[0] !== (R | PRETO)) p.roque &= ~8;
    const ep = partes[3] || '-';
    p.ep = ep === '-' ? -1 : casaDe(ep);
    if (ep !== '-' && (p.ep < 0 || ![2, 5].includes(lin(p.ep)))) throw new Error('FEN: casa de en passant inválida');
    p.meio = Math.max(0, Math.min(1000, Number(partes[4]) || 0));
    p.numero = Math.max(1, Math.min(10000, Number(partes[5]) || 1));
    // o lado que NÃO joga não pode estar em xeque (seria a vez dele de tomar o rei)
    if (atacada(p, p.reis[p.vez === BRANCO ? 1 : 0], p.vez)) throw new Error('FEN: o lado que não joga está em xeque (posição impossível)');
    recalcularHash(p);
    p.historico = [chaveDe(p.h)];
    return p;
  }

  function paraFen(p) {
    const linhas = [];
    for (let l = 0; l < 8; l++) {
      let s = '';
      let v = 0;
      for (let c = 0; c < 8; c++) {
        const x = p.t[l * 8 + c];
        if (!x) { v++; continue; }
        if (v) { s += v; v = 0; }
        const ch = LETRA_FEN[tipo(x)];
        s += cor(x) ? ch.toLowerCase() : ch;
      }
      if (v) s += v;
      linhas.push(s);
    }
    const roque = `${p.roque & 1 ? 'K' : ''}${p.roque & 2 ? 'Q' : ''}${p.roque & 4 ? 'k' : ''}${p.roque & 8 ? 'q' : ''}` || '-';
    return `${linhas.join('/')} ${p.vez === BRANCO ? 'w' : 'b'} ${roque} ${p.ep >= 0 ? nomeCasa(p.ep) : '-'} ${p.meio} ${p.numero}`;
  }

  const novaPartida = () => deFen(INICIO);
  function copiar(p) {
    return { t: new Int8Array(p.t), vez: p.vez, roque: p.roque, ep: p.ep, meio: p.meio, numero: p.numero, reis: [...p.reis], h: [...p.h], historico: [...p.historico], pilha: [] };
  }

  // ---------------------------------------------------------------------------
  // Ataques
  // ---------------------------------------------------------------------------
  /** A casa `s` é atacada por alguma peça da cor `porCor`? */
  function atacada(p, s, porCor) {
    const t = p.t;
    // peões: um peão branco ataca para cima (fileira menor)
    const l = lin(s);
    const c = col(s);
    if (porCor === BRANCO) {
      if (l < 7) { if (c > 0 && t[s + 7] === P) return true; if (c < 7 && t[s + 9] === P) return true; }
    } else if (l > 0) { if (c > 0 && t[s - 9] === (P | PRETO)) return true; if (c < 7 && t[s - 7] === (P | PRETO)) return true; }
    const cav = N | porCor;
    for (const x of CAVALO[s]) if (t[x] === cav) return true;
    const rei = K | porCor;
    for (const x of REI[s]) if (t[x] === rei) return true;
    const raios = RAIOS[s];
    for (const d of RETOS) for (const x of raios[d]) { const q = t[x]; if (q) { if (cor(q) === porCor && (tipo(q) === R || tipo(q) === Q)) return true; break; } }
    for (const d of DIAGONAIS) for (const x of raios[d]) { const q = t[x]; if (q) { if (cor(q) === porCor && (tipo(q) === B || tipo(q) === Q)) return true; break; } }
    return false;
  }
  const emXeque = (p, lado = p.vez) => atacada(p, p.reis[lado === BRANCO ? 0 : 1], lado ^ 8);

  /** Quem ataca a casa (as casas das peças da cor `porCor`). */
  function atacantes(p, s, porCor) {
    const out = [];
    const t = p.t;
    const l = lin(s);
    const c = col(s);
    if (porCor === BRANCO) { if (l < 7) { if (c > 0 && t[s + 7] === P) out.push(s + 7); if (c < 7 && t[s + 9] === P) out.push(s + 9); } } else if (l > 0) { if (c > 0 && t[s - 9] === (P | PRETO)) out.push(s - 9); if (c < 7 && t[s - 7] === (P | PRETO)) out.push(s - 7); }
    for (const x of CAVALO[s]) if (t[x] === (N | porCor)) out.push(x);
    for (const x of REI[s]) if (t[x] === (K | porCor)) out.push(x);
    for (const d of RETOS) for (const x of RAIOS[s][d]) { const q = t[x]; if (q) { if (cor(q) === porCor && (tipo(q) === R || tipo(q) === Q)) out.push(x); break; } }
    for (const d of DIAGONAIS) for (const x of RAIOS[s][d]) { const q = t[x]; if (q) { if (cor(q) === porCor && (tipo(q) === B || tipo(q) === Q)) out.push(x); break; } }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Lances. Um lance é um número: de | para << 6 | promo << 12 | marcas << 16
  // marcas: 1 captura, 2 en passant, 4 roque, 8 avanço duplo de peão
  // ---------------------------------------------------------------------------
  const L_CAPT = 1; const L_EP = 2; const L_ROQUE = 4; const L_DUPLO = 8;
  const lance = (de, para, promo = 0, marcas = 0) => de | (para << 6) | (promo << 12) | (marcas << 16);
  const deL = (m) => m & 63;
  const paraL = (m) => (m >> 6) & 63;
  const promoL = (m) => (m >> 12) & 7;
  const marcasL = (m) => m >> 16;

  function gerarPseudo(p, soCapturas = false) {
    const out = [];
    const t = p.t;
    const eu = p.vez;
    const ele = eu ^ 8;
    for (let s = 0; s < 64; s++) {
      const x = t[s];
      if (!x || cor(x) !== eu) continue;
      const ty = tipo(x);
      if (ty === P) {
        const frente = eu === BRANCO ? -8 : 8;
        const inicio = eu === BRANCO ? 6 : 1;
        const ultima = eu === BRANCO ? 0 : 7;
        const um = s + frente;
        const promover = (de, para, marcas) => { for (const pr of [Q, R, B, N]) out.push(lance(de, para, pr, marcas)); };
        if (um >= 0 && um < 64 && !t[um] && !soCapturas) {
          if (lin(um) === ultima) promover(s, um, 0);
          else {
            out.push(lance(s, um));
            const dois = um + frente;
            if (lin(s) === inicio && !t[dois]) out.push(lance(s, dois, 0, L_DUPLO));
          }
        } else if (um >= 0 && um < 64 && !t[um] && soCapturas && lin(um) === ultima) out.push(lance(s, um, Q, 0));
        for (const dc of [-1, 1]) {
          const c = col(s) + dc;
          if (c < 0 || c > 7) continue;
          const alvo = um + dc;
          if (alvo < 0 || alvo > 63) continue;
          if (t[alvo] && cor(t[alvo]) === ele) {
            if (lin(alvo) === ultima) promover(s, alvo, L_CAPT); else out.push(lance(s, alvo, 0, L_CAPT));
          } else if (alvo === p.ep) out.push(lance(s, alvo, 0, L_CAPT | L_EP));
        }
      } else if (ty === N || ty === K) {
        for (const x2 of (ty === N ? CAVALO : REI)[s]) {
          const q = t[x2];
          if (!q) { if (!soCapturas) out.push(lance(s, x2)); } else if (cor(q) === ele) out.push(lance(s, x2, 0, L_CAPT));
        }
        if (ty === K && !soCapturas) {
          // roque: rei e torre no lugar, casas vazias e o rei não passa por casa atacada
          if (eu === BRANCO && s === 60) {
            if ((p.roque & 1) && !t[61] && !t[62] && t[63] === R && !atacada(p, 60, ele) && !atacada(p, 61, ele) && !atacada(p, 62, ele)) out.push(lance(60, 62, 0, L_ROQUE));
            if ((p.roque & 2) && !t[59] && !t[58] && !t[57] && t[56] === R && !atacada(p, 60, ele) && !atacada(p, 59, ele) && !atacada(p, 58, ele)) out.push(lance(60, 58, 0, L_ROQUE));
          } else if (eu === PRETO && s === 4) {
            if ((p.roque & 4) && !t[5] && !t[6] && t[7] === (R | PRETO) && !atacada(p, 4, ele) && !atacada(p, 5, ele) && !atacada(p, 6, ele)) out.push(lance(4, 6, 0, L_ROQUE));
            if ((p.roque & 8) && !t[3] && !t[2] && !t[1] && t[0] === (R | PRETO) && !atacada(p, 4, ele) && !atacada(p, 3, ele) && !atacada(p, 2, ele)) out.push(lance(4, 2, 0, L_ROQUE));
          }
        }
      } else {
        const dirs = ty === B ? DIAGONAIS : ty === R ? RETOS : [0, 1, 2, 3, 4, 5, 6, 7];
        for (const d of dirs) {
          for (const x2 of RAIOS[s][d]) {
            const q = t[x2];
            if (!q) { if (!soCapturas) out.push(lance(s, x2)); continue; }
            if (cor(q) === ele) out.push(lance(s, x2, 0, L_CAPT));
            break;
          }
        }
      }
    }
    return out;
  }

  const xor = (p, z) => { p.h[0] = (p.h[0] ^ z[0]) >>> 0; p.h[1] = (p.h[1] ^ z[1]) >>> 0; };
  const PERDE_ROQUE = new Uint8Array(64).fill(15);
  PERDE_ROQUE[63] = 15 & ~1; PERDE_ROQUE[56] = 15 & ~2; PERDE_ROQUE[60] = 15 & ~3;
  PERDE_ROQUE[7] = 15 & ~4; PERDE_ROQUE[0] = 15 & ~8; PERDE_ROQUE[4] = 15 & ~12;

  /** Faz o lance na própria posição (rápido, para a busca). Devolve false se deixou o próprio rei em xeque (já desfeito). */
  function fazer(p, m) {
    const t = p.t;
    const de = deL(m);
    const para = paraL(m);
    const marcas = marcasL(m);
    const x = t[de];
    const eu = p.vez;
    let capturada = t[para];
    let casaCapturada = para;
    p.pilha.push({ m, capturada: 0, roque: p.roque, ep: p.ep, meio: p.meio, h0: p.h[0], h1: p.h[1], casaCapturada: para });
    const desfaz = p.pilha[p.pilha.length - 1];
    if (marcas & L_EP) { casaCapturada = eu === BRANCO ? para + 8 : para - 8; capturada = t[casaCapturada]; }
    desfaz.capturada = capturada;
    desfaz.casaCapturada = casaCapturada;
    if (p.ep >= 0) xor(p, Z_EP[col(p.ep)]);
    xor(p, Z_ROQUE[p.roque]);
    if (capturada) { xor(p, Z_PECA[capturada][casaCapturada]); t[casaCapturada] = 0; }
    xor(p, Z_PECA[x][de]);
    t[de] = 0;
    const final = promoL(m) ? (promoL(m) | eu) : x;
    t[para] = final;
    xor(p, Z_PECA[final][para]);
    if (tipo(x) === K) p.reis[eu === BRANCO ? 0 : 1] = para;
    if (marcas & L_ROQUE) {
      const [td, tp] = para === 62 ? [63, 61] : para === 58 ? [56, 59] : para === 6 ? [7, 5] : [0, 3];
      const torre = t[td];
      t[td] = 0; t[tp] = torre;
      xor(p, Z_PECA[torre][td]); xor(p, Z_PECA[torre][tp]);
    }
    p.roque &= PERDE_ROQUE[de] & PERDE_ROQUE[para];
    xor(p, Z_ROQUE[p.roque]);
    p.ep = (marcas & L_DUPLO) ? (de + para) >> 1 : -1;
    if (p.ep >= 0) xor(p, Z_EP[col(p.ep)]);
    p.meio = (tipo(x) === P || capturada) ? 0 : p.meio + 1;
    if (eu === PRETO) p.numero++;
    p.vez = eu ^ 8;
    xor(p, Z_VEZ);
    p.historico.push(chaveDe(p.h));
    if (atacada(p, p.reis[eu === BRANCO ? 0 : 1], p.vez)) { desfazer(p); return false; }
    return true;
  }

  function desfazer(p) {
    const d = p.pilha.pop();
    if (!d) return;
    p.historico.pop();
    const t = p.t;
    const m = d.m;
    const de = deL(m);
    const para = paraL(m);
    p.vez ^= 8;
    const eu = p.vez;
    const final = t[para];
    const original = promoL(m) ? (P | eu) : final;
    t[para] = 0;
    t[de] = original;
    if (d.capturada) t[d.casaCapturada] = d.capturada;
    if (tipo(original) === K) p.reis[eu === BRANCO ? 0 : 1] = de;
    if (marcasL(m) & L_ROQUE) {
      const [td, tp] = para === 62 ? [63, 61] : para === 58 ? [56, 59] : para === 6 ? [7, 5] : [0, 3];
      t[td] = t[tp]; t[tp] = 0;
    }
    if (eu === PRETO) p.numero--;
    p.roque = d.roque; p.ep = d.ep; p.meio = d.meio; p.h = [d.h0, d.h1];
  }

  function lancesLegais(p) {
    const out = [];
    for (const m of gerarPseudo(p)) { if (fazer(p, m)) { desfazer(p); out.push(m); } }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Fim de jogo
  // ---------------------------------------------------------------------------
  function materialInsuficiente(p) {
    const pecas = [];
    for (let s = 0; s < 64; s++) { const x = p.t[s]; if (x && tipo(x) !== K) pecas.push([x, s]); }
    if (!pecas.length) return true;
    if (pecas.length === 1 && (tipo(pecas[0][0]) === N || tipo(pecas[0][0]) === B)) return true;
    // só bispos, todos na mesma cor de casa
    if (pecas.every(([x]) => tipo(x) === B)) { const cores = new Set(pecas.map(([, s]) => (lin(s) + col(s)) % 2)); return cores.size === 1; }
    return false;
  }
  const repeticoes = (p) => { const k = p.historico[p.historico.length - 1]; let n = 0; for (const h of p.historico) if (h === k) n++; return n; };

  /** @returns {{ fim: boolean, resultado?: '1-0'|'0-1'|'1/2-1/2', motivo?: string, xeque: boolean }} */
  function situacao(p) {
    const xeque = emXeque(p);
    if (!lancesLegais(p).length) {
      if (xeque) return { fim: true, xeque, resultado: p.vez === BRANCO ? '0-1' : '1-0', motivo: 'xeque-mate' };
      return { fim: true, xeque, resultado: '1/2-1/2', motivo: 'afogamento (rei sem lance e sem estar em xeque)' };
    }
    if (p.meio >= 100) return { fim: true, xeque, resultado: '1/2-1/2', motivo: 'regra dos 50 lances' };
    if (repeticoes(p) >= 3) return { fim: true, xeque, resultado: '1/2-1/2', motivo: 'repetição tripla da posição' };
    if (materialInsuficiente(p)) return { fim: true, xeque, resultado: '1/2-1/2', motivo: 'material insuficiente para dar mate' };
    return { fim: false, xeque };
  }

  // ---------------------------------------------------------------------------
  // Notação
  // ---------------------------------------------------------------------------
  /** O lance em notação algébrica (SAN): inglês (PGN) ou português (R D T B C). Calcula a desambiguação e o +/#. */
  function san(p, m, { idioma = 'pt', legais = null } = {}) {
    const letras = idioma === 'en' ? LETRA_EN : LETRA_PT;
    const de = deL(m);
    const para = paraL(m);
    const x = p.t[de];
    let s;
    if (marcasL(m) & L_ROQUE) s = col(para) === 6 ? 'O-O' : 'O-O-O';
    else {
      const ty = tipo(x);
      const capt = marcasL(m) & L_CAPT;
      if (ty === P) s = `${capt ? `${'abcdefgh'[col(de)]}x` : ''}${nomeCasa(para)}${promoL(m) ? `=${letras[promoL(m)]}` : ''}`;
      else {
        const outros = (legais || lancesLegais(p)).filter((o) => o !== m && paraL(o) === para && p.t[deL(o)] === x);
        let des = '';
        if (outros.length) {
          const mesmaCol = outros.some((o) => col(deL(o)) === col(de));
          const mesmaLin = outros.some((o) => lin(deL(o)) === lin(de));
          if (!mesmaCol) des = 'abcdefgh'[col(de)];
          else if (!mesmaLin) des = String(8 - lin(de));
          else des = nomeCasa(de);
        }
        s = `${letras[ty]}${des}${capt ? 'x' : ''}${nomeCasa(para)}`;
      }
    }
    if (fazer(p, m)) {
      const xq = emXeque(p);
      const mate = xq && !lancesLegais(p).length;
      desfazer(p);
      if (mate) s += '#'; else if (xq) s += '+';
    }
    return s;
  }

  /** O lance no formato UCI: e2e4, e7e8q. */
  const uci = (m) => `${nomeCasa(deL(m))}${nomeCasa(paraL(m))}${promoL(m) ? 'nbrq'[promoL(m) - 2] : ''}`;

  /**
   * Lê um lance escrito por uma pessoa ou pela IA: SAN em português ("Cf3", "Dxe5+", "e8=D", "O-O") ou inglês
   * ("Nf3", "Qxe5", "e8=Q"), UCI ("e2e4", "e7e8q") ou "e2-e4". `preferir: 'en'` para o PGN. @returns {number|null}
   */
  function lerLance(p, texto, { preferir = 'pt' } = {}) {
    const legais = lancesLegais(p);
    let tx = String(texto || '').trim().replace(/[+#!?]+$/g, '').replace(/^\d+\.(\.\.)?\s*/, '').replace(/0/g, 'O');
    if (!tx || tx.length > 12) return null;
    // "nf3", "td1", "qd2", "kf1", "rf1": a letra da peça em minúscula (só as que não são nome de coluna: b, c e d são)
    if (/^[nqktr][a-h1-8x]/.test(tx)) tx = tx[0].toUpperCase() + tx.slice(1);
    const u = /^([a-h][1-8])\s*[-x]?\s*([a-h][1-8])\s*=?([qrbnQRBNdtcDTC])?$/.exec(tx);
    if (u) {
      const de = casaDe(u[1]);
      const para = casaDe(u[2]);
      const pr = u[3] ? { q: Q, r: R, b: B, n: N, d: Q, t: R, c: N }[u[3].toLowerCase()] : 0;
      const certos = legais.filter((m) => deL(m) === de && paraL(m) === para && (promoL(m) === pr || (!pr && promoL(m) === Q)));
      if (certos.length) return certos.find((m) => promoL(m) === (pr || (promoL(certos[0]) ? Q : 0))) || certos[0];
    }
    if (/^O-O(-O)?$/i.test(tx)) {
      const longo = /^O-O-O$/i.test(tx);
      return legais.find((m) => (marcasL(m) & L_ROQUE) && (col(paraL(m)) === (longo ? 2 : 6))) || null;
    }
    // SAN: compara com o SAN de cada lance legal, em português e em inglês (sem +/#, com ou sem "x": "ed5" = "exd5")
    const norm = (s) => s.replace(/[+#]/g, '').replace(/x/g, '').replace(/=/g, '');
    const alvo = norm(tx);
    // "Rf1" é o rei em português e a torre em inglês: vale primeiro o idioma preferido (o PGN é sempre em inglês)
    for (const idioma of preferir === 'en' ? ['en', 'pt'] : ['pt', 'en']) {
      const achados = legais.filter((m) => norm(san(p, m, { idioma, legais })) === alvo);
      if (achados.length === 1) return achados[0];
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Avaliação (do ponto de vista de quem joga). Tabelas montadas por regra: centro, avanço, segurança do rei.
  // ---------------------------------------------------------------------------
  const centro = (s) => { const dl = Math.abs(lin(s) - 3.5); const dc = Math.abs(col(s) - 3.5); return 3.5 - Math.max(dl, dc); }; // 0 (borda) a 3 (centro)
  const TAB = { [P]: [], [N]: [], [B]: [], [R]: [], [Q]: [], [K]: [], rf: [] };
  for (let s = 0; s < 64; s++) {
    const avanco = 6 - lin(s); // para as brancas: fileira 2 -> 0 ... fileira 7 -> 5
    const cc = centro(s);
    const colunaCentral = col(s) >= 2 && col(s) <= 5;
    TAB[P][s] = lin(s) === 0 || lin(s) === 7 ? 0 : avanco * avanco * 3 + (colunaCentral ? cc * 6 : 0) - (avanco === 0 && (col(s) === 3 || col(s) === 4) ? 10 : 0);
    TAB[N][s] = Math.round(cc * 12 - 25 + (lin(s) === 7 ? -5 : 0));
    TAB[B][s] = Math.round(cc * 6 - 8 + (lin(s) === 7 ? -6 : 0));
    TAB[R][s] = (lin(s) === 1 ? 18 : 0) + (col(s) === 3 || col(s) === 4 ? 4 : 0) - (col(s) === 0 || col(s) === 7 ? 2 : 0);
    TAB[Q][s] = Math.round(cc * 3 - 5);
    // rei no meio-jogo: no canto, atrás dos peões (roque); no final: no centro
    TAB[K][s] = lin(s) === 7 ? ([20, 30, 10, 0, 0, 10, 30, 20][col(s)]) : lin(s) === 6 ? -5 : -20 - (6 - lin(s)) * 8;
    TAB.rf[s] = Math.round(cc * 10 - 15);
  }
  const espelho = (s) => s ^ 56; // a casa vista pelo lado das pretas

  /** A avaliação em centipeões, positiva para quem joga. */
  function avaliar(p) {
    const t = p.t;
    let mat = [0, 0];
    let pos = [0, 0];
    let fase = 0; // 0 = final, 24 = começo
    const bispos = [0, 0];
    const peoesCol = [new Int8Array(8), new Int8Array(8)];
    for (let s = 0; s < 64; s++) {
      const x = t[s];
      if (!x) continue;
      const ty = tipo(x);
      const i = cor(x) ? 1 : 0;
      const sq = i ? espelho(s) : s;
      mat[i] += VALOR[ty];
      if (ty !== K) pos[i] += TAB[ty][sq];
      if (ty === N || ty === B) fase += 1;
      else if (ty === R) fase += 2;
      else if (ty === Q) fase += 4;
      if (ty === B) bispos[i]++;
      if (ty === P) peoesCol[i][col(s)]++;
    }
    fase = Math.min(24, fase);
    for (const i of [0, 1]) {
      const rei = p.reis[i];
      const sq = i ? espelho(rei) : rei;
      pos[i] += Math.round((TAB[K][sq] * fase + TAB.rf[sq] * (24 - fase)) / 24);
      if (bispos[i] >= 2) pos[i] += 30;
      for (let c = 0; c < 8; c++) {
        const n = peoesCol[i][c];
        if (n > 1) pos[i] -= 15 * (n - 1); // dobrados
        if (n && !(c > 0 && peoesCol[i][c - 1]) && !(c < 7 && peoesCol[i][c + 1])) pos[i] -= 12 * n; // isolados
      }
    }
    // torres em coluna aberta e peões passados
    for (let s = 0; s < 64; s++) {
      const x = t[s];
      if (!x) continue;
      const i = cor(x) ? 1 : 0;
      const ty = tipo(x);
      if (ty === R) {
        if (!peoesCol[i][col(s)]) pos[i] += peoesCol[1 - i][col(s)] ? 8 : 16;
      } else if (ty === P) {
        let passado = true;
        const frente = i ? 8 : -8;
        for (let s2 = s + frente; s2 >= 0 && s2 < 64 && passado; s2 += frente) {
          for (const dc of [-1, 0, 1]) {
            const c2 = col(s2) + dc;
            if (c2 < 0 || c2 > 7) continue;
            if (t[lin(s2) * 8 + c2] === (P | (i ? BRANCO : PRETO))) passado = false;
          }
        }
        if (passado) { const avanco = i ? lin(s) - 1 : 6 - lin(s); pos[i] += 10 + avanco * avanco * 4; }
      }
    }
    const total = (mat[0] + pos[0]) - (mat[1] + pos[1]);
    return p.vez === BRANCO ? total : -total;
  }

  // ---------------------------------------------------------------------------
  // Busca: aprofundamento iterativo, alfa-beta (negamax), quiescência, tabela de transposição, matadores
  // ---------------------------------------------------------------------------
  const MATE = 100000;
  const TT_MAX = 200000; // no celular a memória conta: a tabela recomeça quando enche

  function criarBusca({ tempoMs = 1000, maxNos = 2e6 } = {}) {
    return { tt: new Map(), matadores: [], historia: new Int32Array(4096), nos: 0, inicio: Date.now(), tempoMs, maxNos, parou: false };
  }
  function tempoEsgotado(b) {
    if ((b.nos & 1023) === 0 && (Date.now() - b.inicio > b.tempoMs || b.nos > b.maxNos)) b.parou = true;
    return b.parou;
  }
  function ordenar(p, lances, melhor, ply, b) {
    const nota = (m) => {
      if (m === melhor) return 1e9;
      let n;
      if (marcasL(m) & L_CAPT) {
        // a vítima mais valiosa primeiro, tomada pela peça mais barata (MVV-LVA)
        const vitima = marcasL(m) & L_EP ? P : tipo(p.t[paraL(m)]);
        n = 1e7 + VALOR[vitima] * 10 - VALOR[tipo(p.t[deL(m)])] / 10;
      } else if (b.matadores[ply] && (b.matadores[ply][0] === m || b.matadores[ply][1] === m)) n = 1e6;
      else n = b.historia[m & 4095];
      if (promoL(m)) n += 5e6 + VALOR[promoL(m)];
      return n;
    };
    return lances.map((m) => [nota(m), m]).sort((a, c) => c[0] - a[0]).map((x) => x[1]);
  }
  function quiescencia(p, alfa, beta, b, ply) {
    b.nos++;
    if (tempoEsgotado(b)) return 0;
    const parado = avaliar(p);
    if (parado >= beta) return beta;
    if (parado > alfa) alfa = parado;
    if (ply > 40) return alfa;
    for (const m of ordenar(p, gerarPseudo(p, true), 0, 63, b)) {
      // corte grosseiro: nem tomando a peça chega ao alfa
      if (!promoL(m) && parado + VALOR[marcasL(m) & L_EP ? P : tipo(p.t[paraL(m)])] + 200 < alfa) continue;
      if (!fazer(p, m)) continue;
      const v = -quiescencia(p, -beta, -alfa, b, ply + 1);
      desfazer(p);
      if (b.parou) return 0;
      if (v >= beta) return beta;
      if (v > alfa) alfa = v;
    }
    return alfa;
  }
  function negamax(p, prof, alfa, beta, ply, b) {
    b.nos++;
    if (tempoEsgotado(b)) return 0;
    if (ply > 0) {
      if (p.meio >= 100 || repeticoes(p) >= 2 || materialInsuficiente(p)) return 0;
    }
    const xq = emXeque(p);
    if (xq) prof++; // xeque: olha um lance a mais
    if (prof <= 0) return quiescencia(p, alfa, beta, b, ply);
    const chave = chaveDe(p.h);
    const entrada = b.tt.get(chave);
    let melhorTT = 0;
    if (entrada) {
      melhorTT = entrada.m;
      if (entrada.prof >= prof && ply > 0) {
        if (entrada.tipo === 0) return entrada.v;
        if (entrada.tipo === 1 && entrada.v >= beta) return entrada.v;
        if (entrada.tipo === 2 && entrada.v <= alfa) return entrada.v;
      }
    }
    const alfa0 = alfa;
    let melhor = 0;
    let melhorV = -Infinity;
    let jogou = 0;
    for (const m of ordenar(p, gerarPseudo(p), melhorTT, ply, b)) {
      if (!fazer(p, m)) continue;
      jogou++;
      const v = -negamax(p, prof - 1, -beta, -alfa, ply + 1, b);
      desfazer(p);
      if (b.parou) return 0;
      if (v > melhorV) { melhorV = v; melhor = m; }
      if (v > alfa) alfa = v;
      if (alfa >= beta) {
        if (!(marcasL(m) & L_CAPT)) {
          const k = b.matadores[ply] || (b.matadores[ply] = [0, 0]);
          if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
          b.historia[m & 4095] += prof * prof;
        }
        break;
      }
    }
    if (!jogou) return xq ? -MATE + ply : 0;
    if (b.tt.size > TT_MAX) b.tt.clear();
    b.tt.set(chave, { prof, v: melhorV, m: melhor, tipo: melhorV <= alfa0 ? 2 : melhorV >= beta ? 1 : 0 });
    return melhorV;
  }

  /**
   * Os melhores lances da posição (para a máquina e para o professor).
   * @returns {{ lances: { m: number, v: number }[], profundidade: number, nos: number, ms: number }} v em centipeões, para quem joga
   */
  function buscar(p0, { profundidade = 4, tempoMs = 1500, multi = 1, maxNos } = {}) {
    const p = copiar(p0);
    p.historico = [...p0.historico];
    const b = criarBusca({ tempoMs, maxNos });
    const legais = lancesLegais(p);
    if (!legais.length) return { lances: [], profundidade: 0, nos: 0, ms: 0 };
    let resultado = legais.map((m) => ({ m, v: 0 }));
    let feita = 0;
    for (let prof = 1; prof <= profundidade; prof++) {
      const atual = [];
      const ordem = ordenar(p, resultado.map((x) => x.m), resultado[0].m, 0, b);
      for (const m of ordem) {
        fazer(p, m);
        // os primeiros com janela inteira (para ter a nota de verdade de cada um)
        const v = -negamax(p, prof - 1, -MATE - 1, MATE + 1, 1, b);
        desfazer(p);
        if (b.parou) break;
        atual.push({ m, v });
      }
      if (b.parou && atual.length < ordem.length) {
        // iteração incompleta: aproveita o que já se sabe (os que deram melhor que o antigo melhor)
        if (atual.length) {
          const vistos = new Set(atual.map((x) => x.m));
          resultado = [...atual, ...resultado.filter((x) => !vistos.has(x.m))].sort((a, c) => c.v - a.v);
        }
        break;
      }
      resultado = atual.sort((a, c) => c.v - a.v);
      feita = prof;
      if (Math.abs(resultado[0].v) > MATE - 1000) break; // achou mate
    }
    return { lances: resultado.slice(0, Math.max(1, multi)), todos: resultado, profundidade: feita, nos: b.nos, ms: Date.now() - b.inicio };
  }

  // ---------------------------------------------------------------------------
  // A máquina (níveis de 1 a 8)
  // ---------------------------------------------------------------------------
  const NIVEIS = Object.freeze([
    null,
    { profundidade: 1, tempoMs: 150, ruido: 350, aleatorio: 0.3, nome: 'iniciante' },
    { profundidade: 1, tempoMs: 200, ruido: 180, aleatorio: 0.12, nome: 'aprendiz' },
    { profundidade: 2, tempoMs: 300, ruido: 90, aleatorio: 0.04, nome: 'casual' },
    { profundidade: 3, tempoMs: 500, ruido: 45, aleatorio: 0, nome: 'clube' },
    { profundidade: 4, tempoMs: 800, ruido: 15, aleatorio: 0, nome: 'forte' },
    { profundidade: 5, tempoMs: 1500, ruido: 0, aleatorio: 0, nome: 'muito forte' },
    { profundidade: 6, tempoMs: 3000, ruido: 0, aleatorio: 0, nome: 'mestre' },
    { profundidade: 8, tempoMs: 6000, ruido: 0, aleatorio: 0, nome: 'máximo' },
  ]);

  /** O lance da máquina no nível pedido. @returns {{ uci, san, sanEn, avaliacao, profundidade, nivel }} */
  function lanceDaMaquina(p, { nivel = 4, aleatorio = Math.random } = {}) {
    const n = NIVEIS[Math.max(1, Math.min(8, Math.round(numeroDe(nivel) || 4)))];
    const legais = lancesLegais(p);
    if (!legais.length) return null;
    const r = buscar(p, { profundidade: n.profundidade, tempoMs: n.tempoMs, multi: 64 });
    let escolhido = r.todos[0];
    if (n.aleatorio && aleatorio() < n.aleatorio) escolhido = r.todos[Math.floor(aleatorio() * r.todos.length)];
    else if (n.ruido) {
      const candidatos = r.todos.filter((x) => x.v >= r.todos[0].v - n.ruido);
      escolhido = candidatos[Math.floor(aleatorio() * candidatos.length)];
    }
    return { uci: uci(escolhido.m), san: san(p, escolhido.m), sanEn: san(p, escolhido.m, { idioma: 'en' }), avaliacao: escolhido.v, profundidade: r.profundidade, nivel: Math.round(numeroDe(nivel) || 4) };
  }

  // ---------------------------------------------------------------------------
  // O professor
  // ---------------------------------------------------------------------------
  /** A nota em palavras ("as brancas estão um peão melhor"). */
  function notaEmPalavras(v, vez) {
    // v é para quem joga; o texto fala de brancas/pretas
    const brancas = vez === BRANCO ? v : -v;
    if (Math.abs(brancas) > MATE - 1000) {
      const lances = Math.ceil((MATE - Math.abs(brancas)) / 2);
      return `${brancas > 0 ? 'as brancas' : 'as pretas'} dão mate em ${lances} ${lances === 1 ? 'lance' : 'lances'}`;
    }
    const peoes = Math.abs(brancas) / 100;
    if (peoes < 0.3) return 'a posição está equilibrada';
    const quem = brancas > 0 ? 'as brancas' : 'as pretas';
    if (peoes < 1) return `${quem} estão um pouco melhor`;
    if (peoes < 2.5) return `${quem} estão melhor (uns ${peoes.toFixed(1).replace('.', ',')} peões de vantagem)`;
    return `${quem} estão ganhando (uns ${peoes.toFixed(1).replace('.', ',')} peões de vantagem)`;
  }

  const maiuscula = (f) => f.charAt(0).toUpperCase() + f.slice(1);
  const nomeDaPeca = (x) => NOME_PT[tipo(x)];
  const comArtigo = (x) => `${ARTIGO[tipo(x)]} ${nomeDaPeca(x)}`;

  /** Peças do lado `lado` atacadas e sem defesa (ou atacadas por uma peça de menor valor). */
  function pendurados(p, lado) {
    const out = [];
    for (let s = 0; s < 64; s++) {
      const x = p.t[s];
      if (!x || cor(x) !== lado || tipo(x) === K) continue;
      const atq = atacantes(p, s, lado ^ 8);
      if (!atq.length) continue;
      const def = atacantes(p, s, lado);
      const menor = Math.min(...atq.map((a) => VALOR[tipo(p.t[a])] || 1000));
      if (!def.length || menor < VALOR[tipo(x)]) out.push(s);
    }
    return out;
  }

  /**
   * O que um lance faz, em português simples: a peça, captura, xeque, roque, promoção, garfo, peças atacadas,
   * peças que ficaram penduradas, desenvolvimento e centro na abertura.
   */
  function explicar(p0, m, { deQuem = 'eu' } = {}) {
    const p = copiar(p0);
    const x = p.t[deL(m)];
    const eu = p.vez;
    const frases = [];
    const capt = marcasL(m) & L_CAPT ? (marcasL(m) & L_EP ? (P | (eu ^ 8)) : p.t[paraL(m)]) : 0;
    const s = san(p, m);
    if (marcasL(m) & L_ROQUE) frases.push(`roque ${col(paraL(m)) === 6 ? 'pequeno' : 'grande'}: o rei vai para um lugar seguro e a torre entra no jogo.`);
    else frases.push(`${comArtigo(x)} vai de ${nomeCasa(deL(m))} para ${nomeCasa(paraL(m))}${capt ? `, tomando ${comArtigo(capt)}${marcasL(m) & L_EP ? ' (en passant)' : ''}` : ''}.`);
    if (promoL(m)) frases.push(`o peão chega à última fileira e vira ${NOME_PT[promoL(m)]}.`);
    fazer(p, m);
    const mate = emXeque(p) && !lancesLegais(p).length;
    if (emXeque(p)) frases.push(mate ? 'é XEQUE-MATE!' : 'dá xeque no rei adversário.');
    // o que a peça que andou ataca agora
    const alvos = [];
    for (let s2 = 0; s2 < 64; s2++) {
      const y = p.t[s2];
      if (!y || cor(y) === eu || tipo(y) === K) continue;
      if (atacantes(p, s2, eu).includes(paraL(m))) alvos.push(s2);
    }
    const valiosos = alvos.filter((a) => VALOR[tipo(p.t[a])] >= VALOR[tipo(p.t[paraL(m)])] || !atacantes(p, a, eu ^ 8).length);
    if (valiosos.length >= 2 || (valiosos.length >= 1 && emXeque(p))) frases.push(`ataque duplo (garfo): ameaça ${valiosos.map((a) => `${comArtigo(p.t[a])} em ${nomeCasa(a)}`).join(' e ')}${emXeque(p) ? ' e o rei' : ''}.`);
    else if (valiosos.length === 1) frases.push(`ameaça ${comArtigo(p.t[valiosos[0]])} em ${nomeCasa(valiosos[0])}.`);
    const meusPendurados = mate ? [] : pendurados(p, eu);
    if (meusPendurados.length) {
      const quais = `${meusPendurados.map((a) => `${comArtigo(p.t[a])} em ${nomeCasa(a)}`).join(' e ')} ${meusPendurados.length > 1 ? 'ficam' : 'fica'} sem defesa suficiente`;
      // contando o lance do adversário para a pessoa: o que ficou sem defesa é uma chance dela, não um aviso
      frases.push(deQuem === 'adversario' ? `repare: ${quais}. Dá para aproveitar?` : `cuidado: ${quais}.`);
    }
    // abertura (de verdade: ainda com quase todas as peças): desenvolver, o centro, a dama e o rei
    let pecas = 0;
    for (let s2 = 0; s2 < 64; s2++) if (p0.t[s2]) pecas++;
    if (!mate && p0.numero <= 12 && pecas >= 24) {
      const fileiraInicial = eu === BRANCO ? 7 : 0;
      if ((tipo(x) === N || tipo(x) === B) && lin(deL(m)) === fileiraInicial) frases.push('desenvolve uma peça (tira da fileira de trás): é o que se quer na abertura.');
      if ([27, 28, 35, 36].includes(paraL(m)) && (tipo(x) === P || tipo(x) === N)) frases.push('ocupa o centro do tabuleiro.');
      if (tipo(x) === Q && p0.numero <= 6) frases.push('a dama sai cedo: ela pode virar alvo das peças menores do adversário.');
      if (tipo(x) === K && !(marcasL(m) & L_ROQUE) && (p0.roque & (eu === BRANCO ? 3 : 12))) frases.push('mexer o rei cedo perde o direito ao roque.');
    }
    desfazer(p);
    return { san: s, texto: frases.map(maiuscula).join(' '), frases };
  }

  /** Classifica o lance do aluno comparando com o melhor (perda em centipeões). */
  function avaliarLance(p0, m, { profundidade = 4, tempoMs = 2000, anteriores = null } = {}) {
    if (!m) throw new Error('lance ilegal');
    const r = buscar(p0, { profundidade, tempoMs, multi: 64 });
    const melhor = r.todos[0];
    const meu = r.todos.find((x) => x.m === m);
    if (!meu) throw new Error('lance ilegal');
    const perda = Math.max(0, melhor.v - meu.v);
    let classe;
    if (m === melhor.m || perda <= 10) classe = 'melhor';
    else if (perda <= 40) classe = 'bom';
    else if (perda <= 100) classe = 'imprecisao';
    else if (perda <= 250) classe = 'erro';
    else classe = 'erro grave';
    const ROT = { melhor: 'Ótimo lance!', bom: 'Bom lance.', imprecisao: 'Imprecisão.', erro: 'Erro.', 'erro grave': 'Erro grave!' };
    const exp = explicar(p0, m);
    // a armadilha conhecida vale mais que a busca curta (que pode achar o lance bom: a refutação está longe)
    const arm = Array.isArray(anteriores) ? armadilha(anteriores, san(p0, m, { idioma: 'en' })) : null;
    if (arm && (classe === 'melhor' || classe === 'bom' || classe === 'imprecisao')) classe = 'erro';
    const out = {
      classe, rotulo: ROT[classe], perda, san: exp.san, avaliacao: meu.v,
      explicacao: arm ? `${exp.texto} Cuidado, é a ${arm.nome}: ${arm.aviso}` : exp.texto, ...(arm ? { armadilha: arm } : {}),
    };
    if (classe !== 'melhor' && classe !== 'bom') {
      // com a armadilha, o "melhor" da busca curta pode ser o próprio lance: aí vale o segundo
      const alt = arm && melhor.m === m ? r.todos.find((x) => x.m !== m) : melhor;
      if (alt) { const eM = explicar(p0, alt.m); out.melhor = { san: eM.san, uci: uci(alt.m), explicacao: eM.texto }; }
    }
    return out;
  }

  /** Dica em três passos: 1) a peça; 2) a ideia; 3) o lance. */
  function dica(p0, { passo = 1, profundidade = 4, tempoMs = 2000 } = {}) {
    const r = buscar(p0, { profundidade, tempoMs });
    const m = r.lances[0] && r.lances[0].m;
    if (!m) return { texto: 'Não há lance: a partida acabou.' };
    const x = p0.t[deL(m)];
    if (passo <= 1) return { texto: `Olhe para ${comArtigo(x)} em ${nomeCasa(deL(m))}.`, casa: nomeCasa(deL(m)) };
    const e = explicar(p0, m);
    if (passo === 2) {
      const ideia = e.frases.slice(1).filter((f) => !/^cuidado/.test(f));
      return { texto: ideia.length ? `A ideia: ${ideia.map((f, i) => (i ? maiuscula(f) : f)).join(' ')}` : `Procure um lance com ${comArtigo(x)} que melhore a posição ${tipo(x) === R || tipo(x) === Q ? 'dela' : 'dele'}.`, casa: nomeCasa(deL(m)) };
    }
    return { texto: `O lance: ${e.san}. ${e.texto}`, uci: uci(m), san: e.san };
  }

  /** A análise da posição: a nota e as melhores continuações. */
  function analisar(p0, { profundidade = 5, tempoMs = 2500, linhas = 3 } = {}) {
    const r = buscar(p0, { profundidade, tempoMs, multi: Math.max(1, Math.min(5, linhas)) });
    const sit = situacao(p0);
    return {
      fen: paraFen(p0), situacao: sit, profundidade: r.profundidade, nos: r.nos,
      melhores: r.lances.map((x) => ({ san: san(p0, x.m), uci: uci(x.m), avaliacao: x.v, emPalavras: notaEmPalavras(x.v, p0.vez) })),
      avaliacao: r.lances[0] ? r.lances[0].v : 0,
      emPalavras: r.lances[0] ? notaEmPalavras(r.lances[0].v, p0.vez) : sit.motivo,
    };
  }

  // ---------------------------------------------------------------------------
  // Aberturas (nomes em português) e lições
  // ---------------------------------------------------------------------------
  const ABERTURAS = [
    ['e4 e5 Nf3 Nc6 Bb5', 'Abertura Espanhola (Ruy López)', 'pressiona o cavalo que defende o peão de e5.'],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'Giuoco Piano (Italiana)', 'bispos apontando para f7/f2: desenvolva rápido e faça o roque.'],
    ['e4 e5 Nf3 Nc6 Bc4 Nd4', 'Defesa Blackburne-Shilling', 'uma armadilha: as pretas deixam o peão de e5; se 4.Cxe5? vem 4...Dg5!. Melhor: 4.Cxd4 ou o roque.'],
    ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'Defesa dos Dois Cavalos', 'as pretas contra-atacam e4 em vez de defender.'],
    ['e4 e5 Nf3 Nc6 Bc4', 'Abertura Italiana', 'o bispo mira f7, a casa mais fraca no começo.'],
    ['e4 e5 Nf3 Nc6 d4', 'Abertura Escocesa', 'as brancas abrem o centro cedo.'],
    ['e4 e5 Nf3 Nf6', 'Defesa Petrov (Russa)', 'as pretas copiam e contra-atacam e4.'],
    ['e4 e5 Nf3 d6', 'Defesa Philidor', 'sólida, mas um pouco passiva.'],
    ['e4 e5 f4', 'Gambito do Rei', 'as brancas entregam um peão para abrir a coluna f e atacar.'],
    ['e4 e5 Nf3', 'Abertura do Cavalo do Rei', 'o cavalo ataca e5 e se desenvolve.'],
    ['e4 e5', 'Jogo Aberto (1.e4 e5)', 'os dois lados disputam o centro com peões.'],
    ['e4 c5', 'Defesa Siciliana', 'a resposta mais combativa a 1.e4: o peão de c5 disputa d4.'],
    ['e4 e6', 'Defesa Francesa', 'as pretas preparam d5 com um centro sólido.'],
    ['e4 c6', 'Defesa Caro-Kann', 'como a Francesa, mas sem trancar o bispo de c8.'],
    ['e4 d5', 'Defesa Escandinava', 'as pretas atacam e4 na hora.'],
    ['e4 Nf6', 'Defesa Alekhine', 'o cavalo provoca os peões brancos a avançar demais.'],
    ['e4 d6', 'Defesa Pirc', 'as pretas deixam as brancas ocuparem o centro para atacá-lo depois.'],
    ['d4 d5 c4 e6', 'Gambito da Dama Recusado', 'as pretas mantêm o peão de d5 e jogam sólido.'],
    ['d4 d5 c4 dxc4', 'Gambito da Dama Aceito', 'as pretas tomam o peão; as brancas recuperam e ganham o centro.'],
    ['d4 d5 c4 c6', 'Defesa Eslava', 'defende d5 sem trancar o bispo de c8.'],
    ['d4 d5 c4', 'Gambito da Dama', 'as brancas oferecem o peão de c4 para tirar o peão preto do centro.'],
    ['d4 Nf6 c4 g6', 'Defesa Índia do Rei', 'as pretas fazem o roque e atacam o centro depois.'],
    ['d4 Nf6 c4 e6', 'Defesas Índias com ...e6 (Nimzo-Índia, Índia da Dama)', 'controle flexível de e4 e d5.'],
    ['d4 Nf6', 'Defesa Índia', 'o cavalo controla e4 antes de comprometer os peões.'],
    ['d4 d5', 'Jogo Fechado (1.d4 d5)', 'disputa do centro com os peões da dama.'],
    ['d4 f5', 'Defesa Holandesa', 'as pretas controlam e4 com o peão f.'],
    ['c4', 'Abertura Inglesa', 'controla d5 pelo flanco.'],
    ['Nf3', 'Abertura Réti', 'flexível: decide o centro depois.'],
    ['e4', 'Abertura do Peão do Rei (1.e4)', 'ocupa o centro e abre caminho para o bispo e a dama.'],
    ['d4', 'Abertura do Peão da Dama (1.d4)', 'ocupa o centro; o peão já fica defendido pela dama.'],
  ];

  // Armadilhas de abertura: o lance que CAI nelas, depois dos lances de antes (SAN em inglês). O motor do celular, na
  // profundidade de ensinar, nem sempre enxerga tão longe (a de Blackburne-Shilling pede 6 lances); as outras ele já
  // acha sozinho, e aqui ganham o nome. "linha" é a refutação: os testes jogam e conferem que termina em mate ou com
  // material perdido por quem caiu.
  const ARMADILHAS = Object.freeze([
    { antes: 'e4 e5 Nf3 Nc6 Bc4 Nd4', lance: 'Nxe5', nome: 'armadilha de Blackburne-Shilling', linha: 'Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#',
      aviso: '4...Dg5! ataca o cavalo e o peão de g2; se 5.Cxf7? Dxg2 6.Tf1 Dxe4+ 7.Be2 Cf3# (mate). Melhor: 4.Cxd4, 4.c3 ou o roque.' },
    { antes: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5', lance: 'Bxd1', nome: 'mate de Légal', linha: 'Bxf7+ Ke7 Nd5#',
      aviso: 'tomar a dama perde na hora: 6.Bxf7+ Re7 7.Cd5# (mate). Melhor: 5...dxe5 (fica só um peão atrás).' },
    { antes: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5', lance: 'Nxd5', nome: 'armadilha do elefante', linha: 'Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8',
      aviso: 'o cavalo de f6 parece cravado, mas 6...Cxd5! 7.Bxd8 Bb4+ 8.Dd2 Bxd2+ 9.Rxd2 Rxd8 e as pretas ficam com uma peça a mais.' },
    { antes: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2', lance: 'Bc3', nome: 'armadilha do Gambito Englund', linha: 'Bb4 Qd2 Bxc3 Qxc3 Qc1#',
      aviso: '6...Bb4! 7.Dd2 Bxc3 8.Dxc3 Dc1# (mate). Melhor: 6.Cc3.' },
    { antes: 'e4 e5 Bc4 Nc6 Qh5', lance: 'Nf6', nome: 'mate do pastor', linha: 'Qxf7#', aviso: 'perde para 4.Dxf7# (mate). Defenda f7 com ...g6 ou ...De7.' },
    { antes: 'e4 e5 Qh5 Nc6 Bc4', lance: 'Nf6', nome: 'mate do pastor', linha: 'Qxf7#', aviso: 'perde para 4.Dxf7# (mate). Defenda f7 com ...g6 ou ...De7.' },
    { antes: 'f3 e5', lance: 'g4', nome: 'mate do louco', linha: 'Qh4#', aviso: 'perde para 2...Dh4# (mate): o mate mais rápido do xadrez.' },
    { antes: 'f4 e5', lance: 'g4', nome: 'mate do louco', linha: 'Qh4#', aviso: 'perde para 2...Dh4# (mate): o mate mais rápido do xadrez.' },
  ]);
  /** A armadilha em que o lance (SAN em inglês) cai, depois dos lances anteriores (em inglês), ou null. */
  function armadilha(anterioresEn, lanceEn) {
    const limpo = (x) => String(x).replace(/[+#!?]/g, '');
    const antes = (Array.isArray(anterioresEn) ? anterioresEn : []).map(limpo).join(' ');
    const l = limpo(lanceEn || '');
    const a = ARMADILHAS.find((x) => limpo(x.antes) === antes && limpo(x.lance) === l);
    return a ? { nome: a.nome, aviso: a.aviso, linha: a.linha } : null;
  }

  /** A abertura da partida, pelos lances em inglês (SAN sem +/#). */
  function abertura(lancesEn) {
    const texto = (Array.isArray(lancesEn) ? lancesEn : []).map((s) => String(s).replace(/[+#]/g, '')).join(' ');
    for (const [seq, nome, ideia] of ABERTURAS) if (texto === seq || texto.startsWith(`${seq} `)) return { nome, ideia, lances: seq };
    return null;
  }

  // As lições: cada uma com o texto e, quando dá, uma posição e uma tarefa conferida pelo motor.
  const LICOES = Object.freeze([
    { id: 'pecas', titulo: 'Como as peças andam', texto: 'Rei: uma casa em qualquer direção. Dama: quantas casas quiser em linha reta ou na diagonal. Torre: linhas retas. Bispo: diagonais (fica sempre na mesma cor). Cavalo: em "L" (duas casas e uma para o lado) e pula as outras peças. Peão: anda uma casa para a frente (duas na primeira vez) e toma na diagonal.' },
    { id: 'xeque', titulo: 'Xeque e xeque-mate', texto: 'Xeque é atacar o rei. Quem leva xeque é obrigado a sair dele: mover o rei, tomar a peça que ataca ou colocar uma peça no caminho. Xeque-mate é o xeque sem saída: acaba a partida.' },
    { id: 'especiais', titulo: 'Roque, en passant e promoção', texto: 'Roque: o rei anda duas casas para o lado da torre e a torre pula para o outro lado dele — só se nenhum dos dois se mexeu, se não há peças no meio e se o rei não está, não passa e não chega em casa atacada. En passant: um peão que avança duas casas e para ao lado de um peão adversário pode ser tomado como se tivesse andado uma só, no lance seguinte. Promoção: o peão que chega à última fileira vira dama, torre, bispo ou cavalo.' },
    { id: 'abertura', titulo: 'Princípios da abertura', texto: '1) Ocupe e controle o centro (e4, d4, e5, d5). 2) Desenvolva cavalos e bispos antes de mexer de novo a mesma peça. 3) Faça o roque cedo. 4) Não saia com a dama logo: ela vira alvo. 5) Ligue as torres.' },
    { id: 'taticas', titulo: 'Táticas: garfo, cravada, espeto, ataque descoberto', texto: 'Garfo: uma peça ataca duas ao mesmo tempo (o cavalo é o rei disso). Cravada: a peça atacada não pode sair porque descobriria uma mais valiosa atrás. Espeto: o contrário — a mais valiosa está na frente e, ao sair, entrega a de trás. Ataque descoberto: uma peça sai da frente e revela o ataque de outra.' },
    { id: 'mate-dama', titulo: 'Mate com dama e rei', texto: 'Empurre o rei adversário para a borda com a dama (sempre a um "pulo de cavalo" dele, sem dar afogamento), traga o seu rei para perto e dê o mate na borda com a dama protegida pelo rei.', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1' },
    { id: 'mate-torre', titulo: 'Mate com torre e rei', texto: 'A torre corta o rei adversário em linhas; o seu rei se aproxima em "oposição" (rei de frente para o rei, com uma casa entre eles) e a torre dá o xeque na borda.', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1' },
    { id: 'oposicao', titulo: 'Final de rei e peão: a oposição', texto: 'Com rei e peão contra rei, quem fica com a "oposição" (os reis frente a frente com uma casa entre eles, e é a vez do outro jogar) costuma decidir se o peão coroa. Coloque o seu rei NA FRENTE do peão.', fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1' },
  ]);

  // Problemas (feitos para o gemini-code e conferidos pelo motor nos testes): mate em 1 e táticas.
  const PROBLEMAS = Object.freeze([
    { id: 'mate-corredor', titulo: 'Mate do corredor', tarefa: 'mate em 1', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', solucao: 'Rd8#', dica: 'O rei preto está preso pelos próprios peões. Qual peça chega à última fileira?' },
    { id: 'mate-dama', titulo: 'Dama na última fileira', tarefa: 'mate em 1', fen: '7k/8/6K1/8/8/8/8/4Q3 w - - 0 1', solucao: 'Qe8#', dica: 'O seu rei já cobre g7 e h7. A dama fecha o resto.' },
    { id: 'mate-abafado', titulo: 'Mate abafado', tarefa: 'mate em 1', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', solucao: 'Nf7#', dica: 'O rei preto está cercado pelas próprias peças. Só o cavalo pula...' },
    { id: 'mate-escada', titulo: 'Escada de torres', tarefa: 'mate em 1', fen: 'k7/7R/8/8/8/8/8/6RK w - - 0 1', solucao: 'Rg8#', dica: 'Uma torre já corta a sétima fileira. A outra fecha a oitava.' },
    { id: 'mate-preto', titulo: 'As pretas dão mate', tarefa: 'mate em 1', fen: '1r4k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', solucao: 'Rb1#', dica: 'Agora é a vez das pretas: o rei branco não tem para onde ir.' },
    { id: 'garfo-cavalo', titulo: 'Garfo de cavalo', tarefa: 'ganhe a dama', fen: 'q3k3/7p/8/1N6/8/8/7P/4K3 w - - 0 1', solucao: 'Nc7+', dica: 'Ache a casa em que o cavalo ataca o rei e a dama ao mesmo tempo.', ganho: 800 },
    { id: 'espeto-bispo', titulo: 'Espeto', tarefa: 'ganhe a torre', fen: '8/7p/1r6/8/3k4/8/7P/K3B3 w - - 0 1', solucao: 'Bf2+', dica: 'Dê xeque de um jeito que, quando o rei sair, a peça de trás fique na mira.', ganho: 400 },
    { id: 'cravada', titulo: 'Aproveite a cravada', tarefa: 'ganhe o cavalo', fen: '4k3/7p/8/4n3/8/8/5P1P/4R1K1 w - - 0 1', solucao: 'f4', dica: 'O cavalo preto não pode sair da coluna e: o rei está atrás dele. Ataque-o com um peão.', ganho: 250 },
  ]);

  /** Confere a resposta de um problema (o lance da pessoa). */
  function conferirProblema(prob, textoLance) {
    const p = deFen(prob.fen);
    const m = lerLance(p, textoLance);
    if (!m) return { certo: false, texto: 'Esse lance não é legal nesta posição.' };
    const certo = lerLance(p, prob.solucao);
    if (m === certo) return { certo: true, texto: `Isso! ${explicar(p, m).texto}` };
    // outro lance que também cumpre a tarefa (mate em 1 com outro lance, por exemplo)
    if (prob.tarefa === 'mate em 1') {
      const q = copiar(p);
      fazer(q, m);
      if (emXeque(q) && !lancesLegais(q).length) return { certo: true, texto: 'Mate! (outro caminho, também certo)' };
    }
    return { certo: false, texto: `Ainda não. Dica: ${prob.dica}` };
  }

  // ---------------------------------------------------------------------------
  // A partida (a API para a página, a ferramenta e o terminal)
  // ---------------------------------------------------------------------------
  /** Uma partida: a posição inicial, os lances (UCI) e a posição atual. */
  function criarPartida(fen = INICIO) {
    const inicial = deFen(fen);
    return { fenInicial: paraFen(inicial), lances: [], sans: [], sansEn: [], pos: inicial };
  }
  /** Joga um lance (texto em qualquer notação). @returns {{ ok, san, uci, situacao }} */
  function jogar(partida, texto, { preferir = 'pt' } = {}) {
    const m = typeof texto === 'number' ? texto : lerLance(partida.pos, texto, { preferir });
    if (!m || !lancesLegais(partida.pos).includes(m)) return { ok: false, erro: 'lance ilegal nesta posição' };
    const s = san(partida.pos, m);
    const sEn = san(partida.pos, m, { idioma: 'en' });
    fazer(partida.pos, m);
    partida.pos.pilha = [];
    partida.lances.push(uci(m));
    partida.sans.push(s);
    partida.sansEn.push(sEn);
    return { ok: true, san: s, sanEn: sEn, uci: uci(m), situacao: situacao(partida.pos) };
  }
  /** Volta `n` lances (refaz a partida desde o começo). */
  function voltar(partida, n = 1) {
    const lances = partida.lances.slice(0, Math.max(0, partida.lances.length - n));
    const nova = criarPartida(partida.fenInicial);
    for (const u of lances) jogar(nova, u);
    Object.assign(partida, nova);
    return partida;
  }

  /** O PGN da partida (lances em inglês, como manda o padrão). */
  function paraPgn(partida, { brancas = '?', pretas = '?', evento = 'Partida no gemini-code', data = '????.??.??' } = {}) {
    const sit = situacao(partida.pos);
    const res = sit.fim ? sit.resultado : '*';
    const tags = [['Event', evento], ['Site', 'gemini-code'], ['Date', data], ['White', brancas], ['Black', pretas], ['Result', res]];
    if (partida.fenInicial !== INICIO) tags.push(['SetUp', '1'], ['FEN', partida.fenInicial]);
    const limpa = (v) => String(v).replace(/["\\\n\r]/g, ' ').slice(0, 100);
    const inicial = deFen(partida.fenInicial);
    let num = inicial.numero;
    let vez = inicial.vez;
    const partes = [];
    partida.sansEn.forEach((s, i) => {
      if (vez === BRANCO) partes.push(`${num}. ${s}`); else partes.push(i === 0 ? `${num}... ${s}` : s);
      if (vez === PRETO) num++;
      vez ^= 8;
    });
    return `${tags.map(([k, v]) => `[${k} "${limpa(v)}"]`).join('\n')}\n\n${[...partes, res].join(' ')}\n`;
  }

  /** Lê os lances de um PGN (as tags FEN e os comentários são respeitados; variantes ignoradas). */
  function dePgn(texto) {
    const t = String(texto || '').slice(0, 200000);
    const fen = (/\[FEN\s+"([^"]{10,100})"\]/.exec(t) || [])[1];
    const partida = criarPartida(fen || INICIO);
    const corpo = t.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    let semVariantes = '';
    let nivel = 0;
    for (const ch of corpo) { if (ch === '(') nivel++; else if (ch === ')') nivel = Math.max(0, nivel - 1); else if (!nivel) semVariantes += ch; }
    for (const tok of semVariantes.split(/\s+/)) {
      const lim = tok.replace(/^\d+\.(\.\.)?/, '').replace(/\$\d+/, '');
      if (!lim || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(lim)) continue;
      const r = jogar(partida, lim, { preferir: 'en' });
      if (!r.ok) throw new Error(`lance ilegal no PGN: ${lim.slice(0, 20)}`);
      if (partida.lances.length > 1000) break;
    }
    return partida;
  }

  /** O tabuleiro em texto (para o terminal e para a IA). */
  function desenhar(p, { brancasEmBaixo = true, unicode = true } = {}) {
    const linhas = [];
    const ordemL = brancasEmBaixo ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
    const ordemC = brancasEmBaixo ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
    for (const l of ordemL) {
      const cel = ordemC.map((c) => {
        const x = p.t[l * 8 + c];
        if (!x) return unicode ? ((l + c) % 2 ? '·' : ' ') : '.'; // sem desenhos (para a IA): toda casa vazia é "."
        return unicode ? SIMBOLO[x] : (cor(x) ? LETRA_FEN[tipo(x)].toLowerCase() : LETRA_FEN[tipo(x)]);
      });
      linhas.push(`${8 - l} ${cel.join(' ')}`);
    }
    linhas.push(`  ${ordemC.map((c) => 'abcdefgh'[c]).join(' ')}`);
    return linhas.join('\n');
  }

  /**
   * Um pedido de cálculo (o mesmo do Web Worker, da página sem Worker e do servidor): a posição pelo FEN, o histórico
   * (as posições anteriores, para a repetição) e o que calcular. Os números vêm de fora: limitados aqui.
   * tipo: 'lance' (a máquina) | 'analisar' | 'avaliar' (o lance do aluno) | 'dica' | 'explicar'
   */
  function responder(m) {
    const pedido = m && typeof m === 'object' ? m : {};
    const p = deFen(comoTexto(pedido.fen).slice(0, 120));
    if (Array.isArray(pedido.historico)) {
      const h = pedido.historico.filter((x) => typeof x === 'number' && Number.isFinite(x)).slice(-400);
      if (h.length && h[h.length - 1] === p.historico[0]) p.historico = h; // só se terminar nesta posição
    }
    const prof = (v, padrao) => Math.max(1, Math.min(8, Math.round(numeroDe(v) || padrao)));
    const tempo = (v, padrao) => Math.max(50, Math.min(10000, Math.round(numeroDe(v) || padrao)));
    const lanceDe = () => { const l = lerLance(p, comoTexto(pedido.lance).slice(0, 12)); if (!l) throw new Error('lance ilegal nesta posição'); return l; };
    const anteriores = Array.isArray(pedido.anteriores) ? pedido.anteriores.slice(0, 600).map((x) => comoTexto(x).slice(0, 12)) : null;
    switch (pedido.tipo) {
      case 'analisar': return analisar(p, { profundidade: prof(pedido.profundidade, 5), tempoMs: tempo(pedido.tempoMs, 2500), linhas: Math.max(1, Math.min(5, numeroDe(pedido.linhas) || 3)) });
      case 'avaliar': return avaliarLance(p, lanceDe(), { profundidade: prof(pedido.profundidade, 4), tempoMs: tempo(pedido.tempoMs, 2000), anteriores });
      case 'dica': return dica(p, { passo: Math.max(1, Math.min(3, numeroDe(pedido.passo) || 1)), profundidade: prof(pedido.profundidade, 4), tempoMs: tempo(pedido.tempoMs, 2000) });
      case 'explicar': return explicar(p, lanceDe(), { deQuem: pedido.deQuem === 'adversario' ? 'adversario' : 'eu' });
      case 'lance': case undefined: return lanceDaMaquina(p, { nivel: pedido.nivel });
      default: throw new Error(`pedido desconhecido: ${comoTexto(pedido.tipo).slice(0, 20) || typeof pedido.tipo}`);
    }
  }

  /** Conta os lances até a profundidade (o teste padrão de um gerador de lances). */
  function perft(p, prof) {
    if (prof === 0) return 1;
    let n = 0;
    for (const m of gerarPseudo(p)) {
      if (!fazer(p, m)) continue;
      n += prof === 1 ? 1 : perft(p, prof - 1);
      desfazer(p);
    }
    return n;
  }

  return Object.freeze({
    INICIO, NIVEIS, LICOES, PROBLEMAS, ABERTURAS, BRANCO, PRETO, P, N, B, R, Q, K, SIMBOLO, NOME_PT,
    deFen, paraFen, novaPartida, copiar, lancesLegais, gerarPseudo, fazer, desfazer, situacao, emXeque, atacada, atacantes,
    san, uci, lerLance, avaliar, buscar, lanceDaMaquina, analisar, explicar, avaliarLance, dica, notaEmPalavras, abertura, armadilha, ARMADILHAS,
    conferirProblema, criarPartida, jogar, voltar, paraPgn, dePgn, desenhar, perft, nomeCasa, casaDe, pendurados, responder,
    deL, paraL, promoL, marcasL, tipo, cor,
  });
});
