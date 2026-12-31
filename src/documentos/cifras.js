// src/documentos/cifras.js (v0.116.0) — abrir um PDF cifrado do jeito que todo leitor de PDF abre: com a senha que a pessoa digitou ou,
// quando só a cópia é bloqueada (boleto, documento do governo), com a senha vazia. RC4, AES e SHA-384/512 em JavaScript puro, porque o
// navegador não os tem de forma síncrona e o Node novo não traz mais o RC4 (conferidos contra o do Node em tests/documentosPdf.test.js).
// Nada aqui adivinha senha: sem a certa, o documento não abre.
'use strict';

const crypto = require('crypto');

const resumo = (alg, ...partes) => { const h = crypto.createHash(alg); for (const p of partes) h.update(p); return h.digest(); };

function rc4(chave, dados) {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + chave[i % chave.length]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t; }
  const saida = Buffer.alloc(dados.length);
  for (let k = 0, i = 0, j = 0; k < dados.length; k++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    const t = s[i]; s[i] = s[j]; s[j] = t;
    saida[k] = dados[k] ^ s[(s[i] + s[j]) & 255];
  }
  return saida;
}

// ---------------------------------------------------------------------------
// AES (blocos de 16 bytes, em CBC)
// ---------------------------------------------------------------------------
const CAIXA = new Uint8Array(256);
const VOLTA = new Uint8Array(256);
const [T0, D0] = [new Uint32Array(256), new Uint32Array(256)];
const dobro = (x) => ((x << 1) ^ (x & 128 ? 0x11b : 0)) & 255;
const vezes = (a, b) => { let r = 0; for (let x = a, y = b; y; y >>= 1) { if (y & 1) r ^= x; x = dobro(x); } return r; };
(function montar() {
  let p = 1;
  let q = 1;
  do { // p anda por todos os valores; q é sempre o inverso dele
    p = p ^ dobro(p);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
    if (q & 128) q ^= 9;
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    CAIXA[p] = (x ^ 0x63) & 255;
  } while (p !== 1);
  CAIXA[0] = 0x63;
  for (let i = 0; i < 256; i++) VOLTA[CAIXA[i]] = i;
  for (let i = 0; i < 256; i++) {
    const s = CAIXA[i];
    T0[i] = ((dobro(s) << 24) | (s << 16) | (s << 8) | (dobro(s) ^ s)) >>> 0;
    const v = VOLTA[i];
    D0[i] = ((vezes(v, 14) << 24) | (vezes(v, 9) << 16) | (vezes(v, 13) << 8) | vezes(v, 11)) >>> 0;
  }
})();
const gira = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;

function chavesDoAes(chave) {
  const nk = chave.length / 4;
  const voltas = nk + 6;
  const w = new Uint32Array(4 * (voltas + 1));
  for (let i = 0; i < nk; i++) w[i] = ((chave[4 * i] << 24) | (chave[4 * i + 1] << 16) | (chave[4 * i + 2] << 8) | chave[4 * i + 3]) >>> 0;
  const trocar = (x) => ((CAIXA[x >>> 24] << 24) | (CAIXA[(x >>> 16) & 255] << 16) | (CAIXA[(x >>> 8) & 255] << 8) | CAIXA[x & 255]) >>> 0;
  let r = 1;
  for (let i = nk; i < w.length; i++) {
    let t = w[i - 1];
    if (i % nk === 0) { t = (trocar(gira(t, 24)) ^ (r << 24)) >>> 0; r = dobro(r); } else if (nk > 6 && i % nk === 4) t = trocar(t);
    w[i] = (w[i - nk] ^ t) >>> 0;
  }
  return { w, voltas };
}
/** As chaves para decifrar: as mesmas, ao contrário e misturadas. */
function chavesDaVolta({ w, voltas }) {
  const d = new Uint32Array(w.length);
  for (let v = 0; v <= voltas; v++) {
    for (let i = 0; i < 4; i++) {
      const x = w[4 * (voltas - v) + i];
      d[4 * v + i] = v === 0 || v === voltas ? x : (D0[CAIXA[x >>> 24]] ^ gira(D0[CAIXA[(x >>> 16) & 255]], 8) ^ gira(D0[CAIXA[(x >>> 8) & 255]], 16) ^ gira(D0[CAIXA[x & 255]], 24)) >>> 0;
    }
  }
  return { w: d, voltas };
}
const palavra = (b, p) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
function porPalavra(b, p, v) { b[p] = v >>> 24; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; }

/** Um bloco: `volta` = decifrar. Os quatro números de 32 bits em `s` viram os da saída. */
function bloco(s, { w, voltas }, volta) {
  const T = volta ? D0 : T0;
  const C = volta ? VOLTA : CAIXA;
  const [a1, a2, a3] = volta ? [3, 2, 1] : [1, 2, 3];
  let [a, b, c, d] = [s[0] ^ w[0], s[1] ^ w[1], s[2] ^ w[2], s[3] ^ w[3]];
  const t = [0, 0, 0, 0];
  for (let r = 1; r <= voltas; r++) {
    const x = [a >>> 0, b >>> 0, c >>> 0, d >>> 0];
    for (let i = 0; i < 4; i++) {
      const [e0, e1, e2, e3] = [x[i] >>> 24, (x[(i + a1) & 3] >>> 16) & 255, (x[(i + a2) & 3] >>> 8) & 255, x[(i + a3) & 3] & 255];
      t[i] = r < voltas ? T[e0] ^ gira(T[e1], 8) ^ gira(T[e2], 16) ^ gira(T[e3], 24) ^ w[4 * r + i] : ((C[e0] << 24) | (C[e1] << 16) | (C[e2] << 8) | C[e3]) ^ w[4 * r + i];
    }
    [a, b, c, d] = t;
  }
  s[0] = a >>> 0; s[1] = b >>> 0; s[2] = c >>> 0; s[3] = d >>> 0;
}
function aesDecifrar(chave, iv, dados) {
  const k = chavesDaVolta(chavesDoAes(chave));
  const n = dados.length - (dados.length % 16);
  const saida = Buffer.alloc(n);
  let antes = [palavra(iv, 0), palavra(iv, 4), palavra(iv, 8), palavra(iv, 12)];
  const s = [0, 0, 0, 0];
  for (let p = 0; p < n; p += 16) {
    const c = [palavra(dados, p), palavra(dados, p + 4), palavra(dados, p + 8), palavra(dados, p + 12)];
    s[0] = c[0]; s[1] = c[1]; s[2] = c[2]; s[3] = c[3];
    bloco(s, k, true);
    for (let i = 0; i < 4; i++) porPalavra(saida, p + 4 * i, s[i] ^ antes[i]);
    antes = c;
  }
  return saida;
}
function aesCifrar(chave, iv, dados) {
  const k = chavesDoAes(chave);
  const saida = Buffer.alloc(dados.length);
  const s = [palavra(iv, 0), palavra(iv, 4), palavra(iv, 8), palavra(iv, 12)];
  for (let p = 0; p + 16 <= dados.length; p += 16) {
    for (let i = 0; i < 4; i++) s[i] = (s[i] ^ palavra(dados, p + 4 * i)) >>> 0;
    bloco(s, k, false);
    for (let i = 0; i < 4; i++) porPalavra(saida, p + 4 * i, s[i]);
  }
  return saida;
}

// ---------------------------------------------------------------------------
// SHA-512 e SHA-384 (o "crypto" da versão web só tem SHA-256 e MD5): cada número de 64 bits em dois de 32
// ---------------------------------------------------------------------------
const [K_ALTO, K_BAIXO, INICIO_512, INICIO_384] = (function constantes() {
  // as raízes dos primeiros primos, com 64 bits depois da vírgula
  const primos = [];
  for (let n = 2; primos.length < 80; n++) if (primos.every((p) => n % p)) primos.push(n);
  const raiz = (n, grau) => { // a parte fracionária da raiz de n, em 64 bits
    const alvo = BigInt(n) << BigInt(64 * grau);
    let [de, ate] = [0n, 1n << 70n];
    while (ate - de > 1n) { const m = (de + ate) >> 1n; if (m ** BigInt(grau) <= alvo) de = m; else ate = m; }
    return de & 0xffffffffffffffffn;
  };
  const partir = (l) => [Int32Array.from(l, (x) => Number(x >> 32n) | 0), Int32Array.from(l, (x) => Number(x & 0xffffffffn) | 0)];
  const [ka, kb] = partir(primos.map((p) => raiz(p, 3)));
  return [ka, kb, partir(primos.slice(0, 8).map((p) => raiz(p, 2))), partir(primos.slice(8, 16).map((p) => raiz(p, 2)))];
})();

function sha512(dados, tamanho = 512) {
  const n = dados.length;
  const total = (((n + 16) >> 7) + 1) << 7;
  const m = new Uint8Array(total);
  m.set(dados);
  m[n] = 128;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 8, Math.floor(n / 0x20000000));
  dv.setUint32(total - 4, (n << 3) >>> 0);
  const [ha, hb] = (tamanho === 384 ? INICIO_384 : INICIO_512).map((x) => Int32Array.from(x));
  const wa = new Int32Array(80);
  const wb = new Int32Array(80);
  for (let p = 0; p < total; p += 128) {
    for (let i = 0; i < 16; i++) { wa[i] = dv.getInt32(p + 8 * i); wb[i] = dv.getInt32(p + 8 * i + 4); }
    for (let i = 16; i < 80; i++) {
      const [xa, xb, ya, yb] = [wa[i - 15], wb[i - 15], wa[i - 2], wb[i - 2]];
      const s0a = ((xa >>> 1) | (xb << 31)) ^ ((xa >>> 8) | (xb << 24)) ^ (xa >>> 7);
      const s0b = ((xb >>> 1) | (xa << 31)) ^ ((xb >>> 8) | (xa << 24)) ^ ((xb >>> 7) | (xa << 25));
      const s1a = ((ya >>> 19) | (yb << 13)) ^ ((yb >>> 29) | (ya << 3)) ^ (ya >>> 6);
      const s1b = ((yb >>> 19) | (ya << 13)) ^ ((ya >>> 29) | (yb << 3)) ^ ((yb >>> 6) | (ya << 26));
      const baixo = (wb[i - 16] >>> 0) + (s0b >>> 0) + (wb[i - 7] >>> 0) + (s1b >>> 0);
      wb[i] = baixo | 0;
      wa[i] = (wa[i - 16] + s0a + wa[i - 7] + s1a + Math.floor(baixo / 4294967296)) | 0;
    }
    const a = Int32Array.from(ha); // as oito, a parte alta
    const b = Int32Array.from(hb); // e a baixa
    for (let i = 0; i < 80; i++) {
      const [ea, eb, aa, ab] = [a[4], b[4], a[0], b[0]];
      const S1a = ((ea >>> 14) | (eb << 18)) ^ ((ea >>> 18) | (eb << 14)) ^ ((eb >>> 9) | (ea << 23));
      const S1b = ((eb >>> 14) | (ea << 18)) ^ ((eb >>> 18) | (ea << 14)) ^ ((ea >>> 9) | (eb << 23));
      const cha = (ea & a[5]) ^ (~ea & a[6]);
      const chb = (eb & b[5]) ^ (~eb & b[6]);
      const t1b = (b[7] >>> 0) + (S1b >>> 0) + (chb >>> 0) + (K_BAIXO[i] >>> 0) + (wb[i] >>> 0);
      const t1a = (a[7] + S1a + cha + K_ALTO[i] + wa[i] + Math.floor(t1b / 4294967296)) | 0;
      const S0a = ((aa >>> 28) | (ab << 4)) ^ ((ab >>> 2) | (aa << 30)) ^ ((ab >>> 7) | (aa << 25));
      const S0b = ((ab >>> 28) | (aa << 4)) ^ ((aa >>> 2) | (ab << 30)) ^ ((aa >>> 7) | (ab << 25));
      const maa = (aa & a[1]) ^ (aa & a[2]) ^ (a[1] & a[2]);
      const mab = (ab & b[1]) ^ (ab & b[2]) ^ (b[1] & b[2]);
      const t2b = (S0b >>> 0) + (mab >>> 0);
      const t2a = (S0a + maa + Math.floor(t2b / 4294967296)) | 0;
      a.copyWithin(1, 0, 7);
      b.copyWithin(1, 0, 7);
      const novoE = (b[4] >>> 0) + (t1b % 4294967296);
      b[4] = novoE | 0;
      a[4] = (a[4] + t1a + Math.floor(novoE / 4294967296)) | 0;
      const novoA = (t1b % 4294967296) + (t2b % 4294967296);
      b[0] = novoA | 0;
      a[0] = (t1a + t2a + Math.floor(novoA / 4294967296)) | 0;
    }
    for (let i = 0; i < 8; i++) { const s = (hb[i] >>> 0) + (b[i] >>> 0); hb[i] = s | 0; ha[i] = (ha[i] + a[i] + Math.floor(s / 4294967296)) | 0; }
  }
  const saida = Buffer.alloc(64);
  for (let i = 0; i < 8; i++) { porPalavra(saida, 8 * i, ha[i]); porPalavra(saida, 8 * i + 4, hb[i]); }
  return saida.subarray(0, tamanho / 8);
}

// ---------------------------------------------------------------------------
// O "manipulador de segurança padrão" do PDF (ISO 32000-1 7.6 e ISO 32000-2)
// ---------------------------------------------------------------------------
const ENCHIMENTO = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
const iguais = (a, b, n) => { for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false; return a.length >= n && b.length >= n; };

/** A conta do PDF 2.0 (revisão 6): dezenas de voltas de AES e SHA para cada tentativa. */
function contaDaRevisao6(senha, sal, dono) {
  let k = resumo('sha256', senha, sal, dono);
  for (let i = 0; i < 2048; i++) {
    const um = Buffer.concat([senha, k, dono]);
    const k1 = Buffer.alloc(um.length * 64);
    for (let j = 0; j < 64; j++) k1.set(um, j * um.length);
    const e = aesCifrar(k.subarray(0, 16), k.subarray(16, 32), k1);
    let resto = 0;
    for (let j = 0; j < 16; j++) resto += e[j];
    k = resto % 3 === 0 ? resumo('sha256', e) : sha512(e, resto % 3 === 1 ? 384 : 512);
    if (i >= 63 && e[e.length - 1] <= i - 31) break;
  }
  return k.subarray(0, 32);
}

/** A senha, do jeito que o PDF a guarda: até a revisão 4, uma letra por byte; depois, UTF-8. */
function bytesDaSenha(senha, revisao) {
  if (revisao >= 5) return Buffer.from(senha.normalize('NFKC'), 'utf8').subarray(0, 127);
  return Buffer.from(Array.from(senha.slice(0, 32), (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63)));
}

/**
 * A chave do documento, com a senha dada. @param {{ v, r, bits, o, u, oe, ue, p, id, metadados }} s os campos do dicionário Encrypt (O, U,
 * OE, UE e o ID como Buffer). @returns {Buffer|null} null quando a senha não é esta.
 */
function chaveDoDocumento(s, senha) {
  const pw = bytesDaSenha(senha, s.r);
  const nada = Buffer.alloc(0);
  if (s.r >= 5) {
    const conta = s.r === 5 ? (...x) => resumo('sha256', ...x) : contaDaRevisao6;
    const iv = Buffer.alloc(16);
    const u48 = s.u.subarray(0, 48);
    if (iguais(conta(pw, s.u.subarray(32, 40), nada), s.u, 32)) return aesDecifrar(conta(pw, s.u.subarray(40, 48), nada), iv, s.ue.subarray(0, 32));
    if (iguais(conta(pw, s.o.subarray(32, 40), u48), s.o, 32)) return aesDecifrar(conta(pw, s.o.subarray(40, 48), u48), iv, s.oe.subarray(0, 32));
    return null;
  }
  const n = s.r === 2 ? 5 : Math.min(16, Math.max(5, s.bits >> 3));
  const cheia = (x) => Buffer.concat([x, ENCHIMENTO], 32);
  const p = Buffer.alloc(4);
  p.writeInt32LE(s.p | 0);
  const comUsuario = (x) => {
    let k = resumo('md5', cheia(x), s.o.subarray(0, 32), p, s.id, s.r >= 4 && !s.metadados ? Buffer.from([255, 255, 255, 255]) : nada);
    if (s.r >= 3) for (let i = 0; i < 50; i++) k = resumo('md5', k.subarray(0, n));
    k = k.subarray(0, n);
    let conferir;
    if (s.r === 2) conferir = rc4(k, ENCHIMENTO);
    else { conferir = rc4(k, resumo('md5', ENCHIMENTO, s.id)); for (let i = 1; i < 20; i++) conferir = rc4(k.map((b) => b ^ i), conferir); }
    return iguais(conferir, s.u, s.r === 2 ? 32 : 16) ? k : null;
  };
  const direto = comUsuario(pw);
  if (direto) return direto;
  // a senha do dono abre a do usuário
  let k = resumo('md5', cheia(pw));
  if (s.r >= 3) for (let i = 0; i < 50; i++) k = resumo('md5', k);
  k = k.subarray(0, n);
  let usuario = s.o.subarray(0, 32);
  if (s.r === 2) usuario = rc4(k, usuario); else for (let i = 19; i >= 0; i--) usuario = rc4(k.map((b) => b ^ i), usuario);
  return comUsuario(usuario);
}

/** Decifra um texto ou um fluxo do objeto `num`,`ger`. `jeito`: 'rc4', 'aes128', 'aes256' ou 'nada'. */
function decifrar(chave, jeito, num, ger, dados) {
  if (jeito === 'nada' || !dados.length) return dados;
  let k = chave;
  if (jeito !== 'aes256') {
    const extra = Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, ger & 255, (ger >> 8) & 255]);
    k = resumo('md5', chave, extra, jeito === 'aes128' ? Buffer.from('sAlT', 'latin1') : Buffer.alloc(0)).subarray(0, Math.min(16, chave.length + 5));
  }
  if (jeito === 'rc4') return rc4(k, dados);
  if (dados.length < 32) return Buffer.alloc(0);
  const d = aesDecifrar(k, dados.subarray(0, 16), dados.subarray(16));
  const sobra = d[d.length - 1];
  return sobra >= 1 && sobra <= 16 ? d.subarray(0, d.length - sobra) : d;
}

module.exports = { chaveDoDocumento, decifrar, rc4, aesDecifrar, aesCifrar, sha512 };
