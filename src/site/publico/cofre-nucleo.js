/* cofre-nucleo.js (v0.110.0) — o cofre de arquivos no navegador: o MESMO formato do celular (GCCRYPT, src/criptografia.js),
 * então um arquivo trancado aqui abre lá ("gemini-code decifrar") e o contrário também. AES-256-GCM do próprio navegador
 * (WebCrypto), com a chave tirada da senha:
 *  - para trancar, scrypt (N=32768, r=8, p=3): o celular abre em qualquer versão;
 *  - para abrir, scrypt e Argon2id (64 MB, 3 passadas, 2 trilhas: o que o celular usa no Node 24.7 em diante).
 * O navegador não tem nenhum dos dois: eles estão aqui, em JavaScript puro, conferidos com os vetores das RFC 7914 e 9106
 * e com o Node (tests/cofreNucleo.test.js). A senha e o arquivo não saem do aparelho e não ficam guardados. */
(function (raiz, fabrica) {
  const api = fabrica(raiz.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.GeminiCofre = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C) {
  'use strict';

  const TE = new TextEncoder();
  const MAX_ARQUIVO = 64 * 1024 * 1024;
  const MAX_ENVELOPE = 90 * 1024 * 1024;
  const SENHA_MINIMA = 16;
  const respirar = () => new Promise((r) => setTimeout(r, 0));

  // ---- scrypt (RFC 7914) ------------------------------------------------------------------------------------------------
  async function pbkdf2(senha, sal, bytes) {
    const k = await C.subtle.importKey('raw', senha, 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await C.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 1 }, k, bytes * 8));
  }
  function salsa8(B, x) {
    x.set(B);
    for (let i = 0; i < 4; i++) {
      let u;
      u = x[0] + x[12] | 0; x[4] ^= u << 7 | u >>> 25; u = x[4] + x[0] | 0; x[8] ^= u << 9 | u >>> 23; u = x[8] + x[4] | 0; x[12] ^= u << 13 | u >>> 19; u = x[12] + x[8] | 0; x[0] ^= u << 18 | u >>> 14;
      u = x[5] + x[1] | 0; x[9] ^= u << 7 | u >>> 25; u = x[9] + x[5] | 0; x[13] ^= u << 9 | u >>> 23; u = x[13] + x[9] | 0; x[1] ^= u << 13 | u >>> 19; u = x[1] + x[13] | 0; x[5] ^= u << 18 | u >>> 14;
      u = x[10] + x[6] | 0; x[14] ^= u << 7 | u >>> 25; u = x[14] + x[10] | 0; x[2] ^= u << 9 | u >>> 23; u = x[2] + x[14] | 0; x[6] ^= u << 13 | u >>> 19; u = x[6] + x[2] | 0; x[10] ^= u << 18 | u >>> 14;
      u = x[15] + x[11] | 0; x[3] ^= u << 7 | u >>> 25; u = x[3] + x[15] | 0; x[7] ^= u << 9 | u >>> 23; u = x[7] + x[3] | 0; x[11] ^= u << 13 | u >>> 19; u = x[11] + x[7] | 0; x[15] ^= u << 18 | u >>> 14;
      u = x[0] + x[3] | 0; x[1] ^= u << 7 | u >>> 25; u = x[1] + x[0] | 0; x[2] ^= u << 9 | u >>> 23; u = x[2] + x[1] | 0; x[3] ^= u << 13 | u >>> 19; u = x[3] + x[2] | 0; x[0] ^= u << 18 | u >>> 14;
      u = x[5] + x[4] | 0; x[6] ^= u << 7 | u >>> 25; u = x[6] + x[5] | 0; x[7] ^= u << 9 | u >>> 23; u = x[7] + x[6] | 0; x[4] ^= u << 13 | u >>> 19; u = x[4] + x[7] | 0; x[5] ^= u << 18 | u >>> 14;
      u = x[10] + x[9] | 0; x[11] ^= u << 7 | u >>> 25; u = x[11] + x[10] | 0; x[8] ^= u << 9 | u >>> 23; u = x[8] + x[11] | 0; x[9] ^= u << 13 | u >>> 19; u = x[9] + x[8] | 0; x[10] ^= u << 18 | u >>> 14;
      u = x[15] + x[14] | 0; x[12] ^= u << 7 | u >>> 25; u = x[12] + x[15] | 0; x[13] ^= u << 9 | u >>> 23; u = x[13] + x[12] | 0; x[14] ^= u << 13 | u >>> 19; u = x[14] + x[13] | 0; x[15] ^= u << 18 | u >>> 14;
    }
    for (let i = 0; i < 16; i++) B[i] = B[i] + x[i] | 0;
  }
  function blockMix(B, Y, r, X, t) {
    const n = 2 * r;
    X.set(B.subarray((n - 1) * 16, n * 16));
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      for (let j = 0; j < 16; j++) X[j] ^= B[o + j];
      salsa8(X, t);
      Y.set(X, ((i & 1 ? r : 0) + (i >> 1)) * 16);
    }
    B.set(Y);
  }
  /** scrypt; `aoAndar(0 a 1)`. Solta a página a cada pedaço, para ela não travar. */
  async function scrypt(senha, sal, { N, r, p, bytes = 32, aoAndar = () => {} }) {
    const tam = 128 * r;
    const B = await pbkdf2(senha, sal, p * tam);
    const palavras = tam / 4;
    const V = new Int32Array(N * palavras);
    const Y = new Int32Array(palavras);
    const X = new Int32Array(16);
    const t = new Int32Array(16);
    const dv = new DataView(B.buffer, B.byteOffset, B.byteLength);
    const PASSO = 2048;
    for (let k = 0; k < p; k++) {
      const b = new Int32Array(palavras);
      for (let i = 0; i < palavras; i++) b[i] = dv.getInt32(k * tam + i * 4, true);
      for (let i = 0; i < N; i++) {
        V.set(b, i * palavras);
        blockMix(b, Y, r, X, t);
        if (i % PASSO === PASSO - 1) { aoAndar((k + (i / N) / 2) / p); await respirar(); }
      }
      for (let i = 0; i < N; i++) {
        const j = (b[(2 * r - 1) * 16] & (N - 1)) * palavras;
        for (let q = 0; q < palavras; q++) b[q] ^= V[j + q];
        blockMix(b, Y, r, X, t);
        if (i % PASSO === PASSO - 1) { aoAndar((k + 0.5 + (i / N) / 2) / p); await respirar(); }
      }
      for (let i = 0; i < palavras; i++) dv.setInt32(k * tam + i * 4, b[i], true);
    }
    V.fill(0);
    const saida = await pbkdf2(senha, B, bytes);
    B.fill(0);
    return saida;
  }

  // ---- BLAKE2b (RFC 7693) e Argon2id (RFC 9106), com cada número de 64 bits em duas metades de 32 -------------------------
  const IV = new Uint32Array([0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a, 0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19]);
  const SIGMA = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3], [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4], [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8], [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
    [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9], [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11], [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10], [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5], [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0]];
  function blake2b(dados, tam) {
    const h = Uint32Array.from(IV);
    h[0] ^= 0x01010000 ^ tam;
    const v = new Uint32Array(32);
    const m = new Uint32Array(32);
    const soma = (a, b) => { const l = v[a] + v[b]; v[a + 1] = v[a + 1] + v[b + 1] + (l > 0xffffffff ? 1 : 0); v[a] = l; };
    const somaM = (a, k) => { const l = v[a] + m[k]; v[a + 1] = v[a + 1] + m[k + 1] + (l > 0xffffffff ? 1 : 0); v[a] = l; };
    const gira = (d, a, n) => { // d = (d ^ a) >>> n
      const l = v[d] ^ v[a];
      const g = v[d + 1] ^ v[a + 1];
      if (n === 32) { v[d] = g; v[d + 1] = l; } else if (n === 63) { v[d] = l << 1 | g >>> 31; v[d + 1] = g << 1 | l >>> 31; } else { v[d] = l >>> n | g << 32 - n; v[d + 1] = g >>> n | l << 32 - n; }
    };
    const G = (a, b, c, d, x, y) => {
      a *= 2; b *= 2; c *= 2; d *= 2;
      soma(a, b); somaM(a, x * 2); gira(d, a, 32); soma(c, d); gira(b, c, 24); soma(a, b); somaM(a, y * 2); gira(d, a, 16); soma(c, d); gira(b, c, 63);
    };
    const blocos = Math.max(1, Math.ceil(dados.length / 128));
    const bloco = new Uint8Array(128);
    const dv = new DataView(bloco.buffer);
    for (let i = 0; i < blocos; i++) {
      const ultimo = i === blocos - 1;
      bloco.fill(0);
      bloco.set(dados.subarray(i * 128, (i + 1) * 128));
      for (let k = 0; k < 32; k++) m[k] = dv.getUint32(k * 4, true);
      v.set(h, 0);
      v.set(IV, 16);
      v[24] ^= ultimo ? dados.length : (i + 1) * 128;
      if (ultimo) { v[28] = ~v[28]; v[29] = ~v[29]; }
      for (let r = 0; r < 12; r++) {
        const s = SIGMA[r % 10];
        G(0, 4, 8, 12, s[0], s[1]); G(1, 5, 9, 13, s[2], s[3]); G(2, 6, 10, 14, s[4], s[5]); G(3, 7, 11, 15, s[6], s[7]);
        G(0, 5, 10, 15, s[8], s[9]); G(1, 6, 11, 12, s[10], s[11]); G(2, 7, 8, 13, s[12], s[13]); G(3, 4, 9, 14, s[14], s[15]);
      }
      for (let k = 0; k < 16; k++) h[k] ^= v[k] ^ v[k + 16];
    }
    return new Uint8Array(h.buffer).slice(0, tam); // (os navegadores e o Node são little-endian)
  }
  const le32 = (n) => new Uint8Array([n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255]);
  function juntar(...partes) {
    const t = new Uint8Array(partes.reduce((s, x) => s + x.length, 0));
    let o = 0;
    for (const x of partes) { t.set(x, o); o += x.length; }
    return t;
  }
  function hLongo(dados, tam) {
    const comTam = juntar(le32(tam), dados);
    if (tam <= 64) return blake2b(comTam, tam);
    const saida = new Uint8Array(tam);
    let v = blake2b(comTam, 64);
    let o = 0;
    while (tam - o > 64) { saida.set(v.subarray(0, 32), o); o += 32; v = blake2b(v, tam - o > 64 ? 64 : tam - o); }
    saida.set(v, o);
    return saida;
  }
  const Q = 256; // um bloco do Argon2: 1024 bytes = 256 palavras de 32 bits
  // a = a + b + 2 * (metade baixa de a) * (metade baixa de b), em 64 bits
  function gb(R, a, b, c, d) {
    let al = R[a]; let ah = R[a + 1]; let bl = R[b]; let bh = R[b + 1]; let cl = R[c]; let ch = R[c + 1]; let dl = R[d]; let dh = R[d + 1];
    for (let volta = 0; volta < 2; volta++) {
      for (let meio = 0; meio < 2; meio++) {
        const xl = meio ? cl : al; const xh = meio ? ch : ah; const yl = meio ? dl : bl; const yh = meio ? dh : bh;
        const x0 = xl & 0xffff; const x1 = xl >>> 16; const y0 = yl & 0xffff; const y1 = yl >>> 16;
        const p0 = x0 * y0; const p1 = x1 * y0; const p2 = x0 * y1;
        const meioP = (p0 >>> 16) + (p1 & 0xffff) + (p2 & 0xffff);
        const ml = (meioP << 16 | p0 & 0xffff) >>> 0;
        const mh = x1 * y1 + (p1 >>> 16) + (p2 >>> 16) + (meioP >>> 16) >>> 0;
        const l = xl + yl + (ml << 1 >>> 0);
        const g = xh + yh + (mh << 1 | ml >>> 31) + (l / 4294967296 | 0) | 0;
        if (meio) { cl = l >>> 0; ch = g >>> 0; } else { al = l >>> 0; ah = g >>> 0; }
        const zl = meio ? bl ^ cl : dl ^ al; const zh = meio ? bh ^ ch : dh ^ ah;
        if (!meio) { if (volta === 0) { dl = zh >>> 0; dh = zl >>> 0; } else { dl = (zl >>> 16 | zh << 16) >>> 0; dh = (zh >>> 16 | zl << 16) >>> 0; } } else if (volta === 0) { bl = (zl >>> 24 | zh << 8) >>> 0; bh = (zh >>> 24 | zl << 8) >>> 0; } else { bl = (zl << 1 | zh >>> 31) >>> 0; bh = (zh << 1 | zl >>> 31) >>> 0; }
      }
    }
    R[a] = al; R[a + 1] = ah; R[b] = bl; R[b + 1] = bh; R[c] = cl; R[c + 1] = ch; R[d] = dl; R[d + 1] = dh;
  }
  function P(R, i) { // i: as 16 posições (de 64 bits)
    gb(R, i[0], i[4], i[8], i[12]); gb(R, i[1], i[5], i[9], i[13]); gb(R, i[2], i[6], i[10], i[14]); gb(R, i[3], i[7], i[11], i[15]);
    gb(R, i[0], i[5], i[10], i[15]); gb(R, i[1], i[6], i[11], i[12]); gb(R, i[2], i[7], i[8], i[13]); gb(R, i[3], i[4], i[9], i[14]);
  }
  const LINHAS = Array.from({ length: 8 }, (_, l) => Array.from({ length: 16 }, (_x, k) => (l * 16 + k) * 2));
  const COLUNAS = Array.from({ length: 8 }, (_, c) => Array.from({ length: 16 }, (_x, k) => ((k >> 1) * 16 + c * 2 + (k & 1)) * 2));
  const R1 = new Uint32Array(Q);
  const Z1 = new Uint32Array(Q);
  /** O bloco em `B[o]` = G(X[x], Y[y]) (com XOR do que já havia, da segunda passada em diante). */
  function comprimir(X, x, Y, y, B, o, comXor) {
    for (let i = 0; i < Q; i++) { R1[i] = X[x + i] ^ Y[y + i]; Z1[i] = R1[i]; }
    for (const l of LINHAS) P(Z1, l);
    for (const c of COLUNAS) P(Z1, c);
    if (comXor) for (let i = 0; i < Q; i++) B[o + i] ^= R1[i] ^ Z1[i];
    else for (let i = 0; i < Q; i++) B[o + i] = R1[i] ^ Z1[i];
  }
  async function argon2id(senha, sal, { memoria, passadas, trilhas, bytes = 32, segredo = new Uint8Array(0), dados = new Uint8Array(0), aoAndar = () => {} }) {
    const h0 = blake2b(juntar(le32(trilhas), le32(bytes), le32(memoria), le32(passadas), le32(0x13), le32(2),
      le32(senha.length), senha, le32(sal.length), sal, le32(segredo.length), segredo, le32(dados.length), dados), 64);
    const seg = Math.floor(memoria / (4 * trilhas));
    const porTrilha = seg * 4;
    const total = porTrilha * trilhas;
    const B = new Uint32Array(total * Q);
    const pos = (l, c) => (l * porTrilha + c) * Q;
    for (let l = 0; l < trilhas; l++) for (let c = 0; c < 2; c++) B.set(new Uint32Array(hLongo(juntar(h0, le32(c), le32(l)), 1024).buffer), pos(l, c));
    const zero = new Uint32Array(Q);
    const entrada = new Uint32Array(Q);
    const enderecos = new Uint32Array(Q);
    for (let t = 0; t < passadas; t++) {
      for (let s = 0; s < 4; s++) {
        const independente = t === 0 && s < 2;
        for (let l = 0; l < trilhas; l++) {
          if (independente) { entrada.fill(0); entrada[0] = t; entrada[2] = l; entrada[4] = s; entrada[6] = total; entrada[8] = passadas; entrada[10] = 2; }
          const proximos = () => { entrada[12]++; comprimir(zero, 0, entrada, 0, enderecos, 0, false); comprimir(zero, 0, enderecos.slice(), 0, enderecos, 0, false); };
          const inicio = t === 0 && s === 0 ? 2 : 0;
          if (independente && inicio) proximos();
          for (let i = inicio; i < seg; i++) {
            const col = s * seg + i;
            const antes = col === 0 ? porTrilha - 1 : col - 1;
            let j1; let j2;
            if (independente) {
              if (i % 128 === 0) proximos();
              j1 = enderecos[i % 128 * 2]; j2 = enderecos[i % 128 * 2 + 1];
            } else { const a = pos(l, antes); j1 = B[a]; j2 = B[a + 1]; }
            const rl = t === 0 && s === 0 ? l : j2 % trilhas;
            const mesma = rl === l;
            let area = t === 0 ? (s === 0 ? i - 1 : mesma ? s * seg + i - 1 : s * seg - (i === 0 ? 1 : 0)) : mesma ? porTrilha - seg + i - 1 : porTrilha - seg - (i === 0 ? 1 : 0);
            if (area < 1) area = 1;
            const x = Number(BigInt(j1) * BigInt(j1) >> 32n);
            const z = area - 1 - Number(BigInt(area) * BigInt(x) >> 32n);
            const comeco = t === 0 || s === 3 ? 0 : (s + 1) * seg;
            comprimir(B, pos(l, antes), B, pos(rl, (comeco + z) % porTrilha), B, pos(l, col), t > 0);
            if (i % 1024 === 1023) await respirar();
          }
        }
        aoAndar((t * 4 + s + 1) / (passadas * 4));
        await respirar();
      }
    }
    const fim = new Uint32Array(Q);
    for (let l = 0; l < trilhas; l++) { const o = pos(l, porTrilha - 1); for (let i = 0; i < Q; i++) fim[i] ^= B[o + i]; }
    B.fill(0);
    return hLongo(new Uint8Array(fim.buffer), bytes);
  }

  // ---- o envelope GCCRYPT ------------------------------------------------------------------------------------------------
  const paraHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  function deHex(valor, bytes, campo) {
    if (typeof valor !== 'string' || !new RegExp(`^[0-9a-f]{${bytes * 2}}$`, 'i').test(valor)) throw new Error(`este arquivo do cofre está estragado (campo ${campo}).`);
    return Uint8Array.from({ length: bytes }, (_, i) => parseInt(valor.substr(i * 2, 2), 16));
  }
  function paraBase64(b) {
    let s = '';
    for (let i = 0; i < b.length; i += 0x6000) s += btoa(String.fromCharCode.apply(null, b.subarray(i, i + 0x6000))); // múltiplo de 3: os pedaços emendam
    return s;
  }
  function deBase64(t) {
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(t) || t.length % 4) throw new Error('este arquivo do cofre está estragado (o conteúdo).');
    const s = atob(t);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  function lerSenha(senha, criar) {
    if (typeof senha !== 'string' || !senha || TE.encode(senha).length > 1024) throw new Error('digite a senha.');
    if (criar && senha.length < SENHA_MINIMA) throw new Error(`use uma senha com pelo menos ${SENHA_MINIMA} letras (uma frase curta serve).`);
    return TE.encode(senha);
  }
  const aes = (chave, uso) => C.subtle.importKey('raw', chave, 'AES-GCM', false, [uso]);
  /** Tranca os bytes com a senha. @returns {Promise<Uint8Array>} o arquivo .gcc */
  async function trancar(dados, senha, { aoAndar } = {}) {
    const s = lerSenha(senha, true);
    if (dados.length > MAX_ARQUIVO) throw new Error('esse arquivo passa de 64 MB.');
    const sal = C.getRandomValues(new Uint8Array(16));
    const iv = C.getRandomValues(new Uint8Array(12));
    const chave = await scrypt(s, sal, { N: 32768, r: 8, p: 3, aoAndar });
    const tudo = new Uint8Array(await C.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode('GEMINI-CODE/GCCRYPT/v2'), tagLength: 128 }, await aes(chave, 'encrypt'), dados));
    chave.fill(0);
    const envelope = {
      format: 'GCCRYPT', version: 2, kdf: { name: 'scrypt', N: 32768, r: 8, p: 3, salt: paraHex(sal) },
      cipher: { name: 'aes-256-gcm', iv: paraHex(iv), tag: paraHex(tudo.subarray(tudo.length - 16)) },
      payload: paraBase64(tudo.subarray(0, tudo.length - 16)),
    };
    return TE.encode(`${JSON.stringify(envelope, null, 2)}\n`);
  }
  /** Abre um arquivo .gcc (daqui ou do celular). @returns {Promise<Uint8Array>} */
  async function abrir(arquivo, senha, { aoAndar } = {}) {
    const s = lerSenha(senha, false);
    if (arquivo.length > MAX_ENVELOPE) throw new Error('esse arquivo é grande demais para o cofre.');
    let doc;
    try { doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(arquivo)); } catch { throw new Error('esse não é um arquivo do cofre (ele termina em .gcc).'); }
    if (!doc || typeof doc !== 'object' || doc.format !== 'GCCRYPT' || ![1, 2].includes(doc.version) || !doc.kdf || !doc.cipher || doc.cipher.name !== 'aes-256-gcm' || typeof doc.payload !== 'string') throw new Error('esse não é um arquivo do cofre, ou é de uma versão mais nova.');
    const sal = deHex(doc.kdf.salt, 16, 'salt');
    const iv = deHex(doc.cipher.iv, 12, 'iv');
    const tag = deHex(doc.cipher.tag, 16, 'tag');
    const corpo = deBase64(doc.payload);
    const kdf = doc.kdf;
    const nome = kdf.name || kdf.nome;
    let chave;
    // só os parâmetros que o gemini-code usa: um arquivo de fora não escolhe quanta memória gastar
    if (nome === 'scrypt' && kdf.N === 32768 && kdf.r === 8 && kdf.p === 3) chave = await scrypt(s, sal, { N: 32768, r: 8, p: 3, aoAndar });
    else if (doc.version === 2 && nome === 'argon2id' && kdf.memory === 65536 && kdf.passes === 3 && kdf.parallelism === 2) chave = await argon2id(s, sal, { memoria: 65536, passadas: 3, trilhas: 2, aoAndar });
    else throw new Error('este arquivo usa um jeito de proteger a senha que esta versão não conhece.');
    try {
      return new Uint8Array(await C.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: TE.encode(`GEMINI-CODE/GCCRYPT/v${doc.version}`), tagLength: 128 }, await aes(chave, 'decrypt'), juntar(corpo, tag)));
    } catch { throw new Error('a senha está errada ou o arquivo foi mexido: nada foi aberto.'); } finally { chave.fill(0); }
  }

  return Object.freeze({ trancar, abrir, scrypt, argon2id, blake2b, SENHA_MINIMA, MAX_ARQUIVO });
});
