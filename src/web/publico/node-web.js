/* node-web.js (v0.106.0) — o pouco do Node que o modelo 3D e a engenharia reversa do celular precisam para rodar no
 * navegador, sem mudar uma linha deles: um Buffer (o pedaço que eles usam), o zlib (descompactar o deflate de um ZIP e
 * compactar o PNG da prévia), os resumos SHA-256 e MD5, o nome e a validade de um certificado,
 * um "path" só de texto e um setImmediate. Tudo em JavaScript puro, sem rede e sem
 * eval; nada aqui lê ou grava arquivo (o "fs" continua recusando). Os módulos recebem isto pelo carregador
 * (modulos-web.js registrarGlobais): o resto da página não muda. Testado no Node contra o Buffer, o zlib e o crypto
 * de verdade (tests/nodeWeb.test.js). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    raiz.GeminiNode = api; // a página monta o Buffer do arquivo escolhido (ArrayBuffer -> Buffer)
    if (raiz.GeminiModulos) raiz.GeminiModulos.registrarGlobais(api);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TE = new TextEncoder();
  const TD = new TextDecoder('utf-8');

  class Buf extends Uint8Array {
    static from(x, a, b) {
      if (typeof x === 'string') return Buf.deTexto(x, a || 'utf8');
      if (x instanceof ArrayBuffer) return new Buf(x, a || 0, b === undefined ? x.byteLength - (a || 0) : b);
      if (ArrayBuffer.isView(x)) { const c = new Buf(x.byteLength); c.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)); return c; }
      if (Array.isArray(x)) return new Buf(x.map((n) => n & 0xff));
      throw new TypeError('Buffer.from: tipo não suportado na versão web');
    }
    static deTexto(s, enc) {
      const e = String(enc).toLowerCase();
      if (e === 'utf8' || e === 'utf-8') { const u = TE.encode(s); return new Buf(u.buffer, u.byteOffset, u.byteLength); }
      if (e === 'latin1' || e === 'binary' || e === 'ascii') { const b = new Buf(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; }
      if (e === 'hex') { const n = Math.floor(s.length / 2); const b = new Buf(n); for (let i = 0; i < n; i++) b[i] = parseInt(s.substr(i * 2, 2), 16); return b; }
      if (e === 'utf16le' || e === 'ucs2' || e === 'utf-16le') { const b = new Buf(s.length * 2); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[i * 2] = c & 0xff; b[i * 2 + 1] = c >> 8; } return b; }
      if (e === 'base64') { const t = atob(s.replace(/[^A-Za-z0-9+/=]/g, '')); return Buf.deTexto(t, 'latin1'); }
      throw new TypeError(`Buffer.from: codificação ${e} não suportada na versão web`);
    }
    static alloc(n, fill = 0) { const b = new Buf(Math.max(0, n | 0)); if (fill) b.fill(typeof fill === 'string' ? fill.charCodeAt(0) : fill); return b; }
    static concat(lista, total) {
      const t = total === undefined ? lista.reduce((s, x) => s + x.length, 0) : total;
      const b = new Buf(t);
      let p = 0;
      for (const x of lista) { if (p >= t) break; b.set(x.length > t - p ? x.subarray(0, t - p) : x, p); p += x.length; }
      return b;
    }
    static isBuffer(x) { return x instanceof Buf; }
    static byteLength(s, enc = 'utf8') { return Buf.deTexto(String(s), enc).length; }
    subarray(a, b) { const v = super.subarray(a, b); return new Buf(v.buffer, v.byteOffset, v.byteLength); }
    slice(a, b) { return this.subarray(a, b); } // como no Node: a mesma memória
    get dv() { return new DataView(this.buffer, this.byteOffset, this.byteLength); }
    confere(o, n) { if (!Number.isInteger(o) || o < 0 || o + n > this.length) throw new RangeError(`fora do buffer (${o}+${n} de ${this.length})`); }
    readUInt8(o = 0) { this.confere(o, 1); return this[o]; }
    readUInt16LE(o = 0) { this.confere(o, 2); return this.dv.getUint16(o, true); }
    readUInt16BE(o = 0) { this.confere(o, 2); return this.dv.getUint16(o, false); }
    readUInt32LE(o = 0) { this.confere(o, 4); return this.dv.getUint32(o, true); }
    readUInt32BE(o = 0) { this.confere(o, 4); return this.dv.getUint32(o, false); }
    readInt8(o = 0) { this.confere(o, 1); return this.dv.getInt8(o); }
    readInt16LE(o = 0) { this.confere(o, 2); return this.dv.getInt16(o, true); }
    readInt32LE(o = 0) { this.confere(o, 4); return this.dv.getInt32(o, true); }
    readBigUInt64LE(o = 0) { this.confere(o, 8); return this.dv.getBigUint64(o, true); }
    readBigUInt64BE(o = 0) { this.confere(o, 8); return this.dv.getBigUint64(o, false); }
    readUIntLE(o, n) { this.confere(o, n); let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + this[o + i]; return v; }
    readUIntBE(o, n) { this.confere(o, n); let v = 0; for (let i = 0; i < n; i++) v = v * 256 + this[o + i]; return v; }
    writeUInt8(v, o = 0) { this.confere(o, 1); this[o] = v; return o + 1; }
    writeUInt16LE(v, o = 0) { this.confere(o, 2); this.dv.setUint16(o, v, true); return o + 2; }
    writeUInt16BE(v, o = 0) { this.confere(o, 2); this.dv.setUint16(o, v, false); return o + 2; }
    writeUInt32LE(v, o = 0) { this.confere(o, 4); this.dv.setUint32(o, v >>> 0, true); return o + 4; }
    writeUInt32BE(v, o = 0) { this.confere(o, 4); this.dv.setUint32(o, v >>> 0, false); return o + 4; }
    writeInt32LE(v, o = 0) { this.confere(o, 4); this.dv.setInt32(o, v, true); return o + 4; }
    writeFloatLE(v, o = 0) { this.confere(o, 4); this.dv.setFloat32(o, v, true); return o + 4; }
    write(s, o = 0, enc = 'utf8') { const b = Buf.deTexto(String(s), typeof enc === 'string' ? enc : 'utf8'); const n = Math.min(b.length, this.length - o); this.set(b.subarray(0, n), o); return n; }
    toString(enc = 'utf8', a = 0, b = this.length) {
      const v = super.subarray(a, b);
      const e = String(enc).toLowerCase();
      if (e === 'utf8' || e === 'utf-8') return TD.decode(v);
      if (e === 'latin1' || e === 'binary') { let s = ''; for (let i = 0; i < v.length; i += 0x2000) s += String.fromCharCode.apply(null, v.subarray(i, i + 0x2000)); return s; }
      if (e === 'ascii') { let s = ''; for (let i = 0; i < v.length; i++) s += String.fromCharCode(v[i] & 0x7f); return s; }
      if (e === 'hex') { let s = ''; for (let i = 0; i < v.length; i++) s += v[i].toString(16).padStart(2, '0'); return s; }
      if (e === 'utf16le' || e === 'ucs2') { // como o Node: um "meio caractere" solto fica como está (o TextDecoder trocaria)
        let s = '';
        for (let i = 0; i + 1 < v.length; i += 2) s += String.fromCharCode(v[i] | (v[i + 1] << 8));
        return s;
      }
      if (e === 'base64') return btoa(this.toString('latin1', a, b));
      throw new TypeError(`toString: codificação ${e} não suportada na versão web`);
    }
    equals(o) { if (!o || o.length !== this.length) return false; for (let i = 0; i < this.length; i++) if (this[i] !== o[i]) return false; return true; }
    indexOf(x, de = 0) {
      if (typeof x === 'number') return super.indexOf(x & 0xff, de);
      const agulha = typeof x === 'string' ? Buf.deTexto(x, 'utf8') : x;
      if (!agulha.length) return Math.min(de, this.length);
      const primeiro = agulha[0];
      for (let i = super.indexOf(primeiro, de); i !== -1 && i <= this.length - agulha.length; i = super.indexOf(primeiro, i + 1)) {
        let ok = true;
        for (let j = 1; j < agulha.length; j++) if (this[i + j] !== agulha[j]) { ok = false; break; }
        if (ok) return i;
      }
      return -1;
    }
    includes(x, de = 0) { return this.indexOf(x, de) !== -1; }
    lastIndexOf(x, de = this.length) {
      if (typeof x === 'number') return super.lastIndexOf(x & 0xff, de);
      const agulha = typeof x === 'string' ? Buf.deTexto(x, 'utf8') : x;
      for (let i = Math.min(de, this.length - agulha.length); i >= 0; i--) {
        let j = 0;
        while (j < agulha.length && this[i + j] === agulha[j]) j++;
        if (j === agulha.length) return i;
      }
      return -1;
    }
    copy(alvo, inicioAlvo = 0, a = 0, b = this.length) { const v = super.subarray(a, Math.min(b, a + alvo.length - inicioAlvo)); alvo.set(v, inicioAlvo); return v.length; }
    toJSON() { return { type: 'Buffer', data: Array.from(this) }; }
  }

  // ---------------------------------------------------------------------------
  // O deflate (RFC 1951): descompactar (o ZIP) e compactar sem comprimir (blocos guardados, para o PNG da prévia)
  // ---------------------------------------------------------------------------
  const ORDEM = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  const BASE_C = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const EXTRA_C = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const BASE_D = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const EXTRA_D = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  // v0.116.0: a tabela lê até RAPIDOS bits de uma vez (antes era um bit por vez: um documento grande levava segundos)
  const RAPIDOS = 10;
  const INVERTIDO = new Uint8Array(256).map((_, i) => { let r = 0; for (let k = 0; k < 8; k++) if (i & (1 << k)) r |= 128 >> k; return r; });
  function arvore(tamanhos) {
    const cont = new Uint16Array(16);
    for (const t of tamanhos) cont[t]++;
    cont[0] = 0;
    const desloc = new Uint16Array(16);
    const primeiro = new Uint16Array(17);
    for (let i = 1; i < 16; i++) { desloc[i] = desloc[i - 1] + cont[i - 1]; primeiro[i + 1] = (primeiro[i] + cont[i]) << 1; }
    const simb = new Uint16Array(tamanhos.length);
    const rapida = new Uint16Array(1 << RAPIDOS); // (símbolo << 4) | tamanho; 0 = um código mais comprido (ou que não existe)
    for (let i = 0; i < tamanhos.length; i++) {
      const t = tamanhos[i];
      if (!t) continue;
      simb[desloc[t]++] = i;
      const codigo = primeiro[t]++;
      if (t > RAPIDOS || codigo >= 1 << t) continue;
      const v = ((INVERTIDO[codigo & 0xff] << 8) | INVERTIDO[codigo >> 8]) >> (16 - t);
      for (let k = v; k < 1 << RAPIDOS; k += 1 << t) rapida[k] = (i << 4) | t;
    }
    return { cont, simb, rapida };
  }
  /** `finishFlush` (como no Node): o fluxo cortado devolve o que deu para ler, em vez de um erro. */
  function inflateRawSync(entrada, { maxOutputLength = 256 * 1024 * 1024, finishFlush = 0 } = {}) {
    const src = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
    const fim = src.length;
    let pos = 0;
    let bits = 0;
    let nbits = 0;
    let out = new Uint8Array(Math.min(maxOutputLength, Math.max(1024, fim * 4)));
    let n = 0;
    const erro = (m) => { const e = new Error(`deflate inválido: ${m}`); e.code = 'Z_DATA_ERROR'; return e; };
    const acabou = () => { const e = erro('acabou no meio'); e.code = 'Z_BUF_ERROR'; return e; };
    const encher = () => { while (nbits <= 24 && pos < fim) { bits |= src[pos++] << nbits; nbits += 8; } };
    const bit = (k) => {
      if (nbits < k) { encher(); if (nbits < k) throw acabou(); }
      const v = bits & ((1 << k) - 1);
      bits >>>= k; nbits -= k;
      return v;
    };
    const decodificar = (t) => {
      if (nbits < 15) encher();
      const r = t.rapida[bits & ((1 << RAPIDOS) - 1)];
      if (r) {
        const k = r & 15;
        if (k > nbits) throw acabou();
        bits >>>= k; nbits -= k;
        return r >> 4;
      }
      let codigo = 0, primeiro = 0, indice = 0;
      for (let len = 1; len < 16; len++) {
        codigo |= bit(1);
        const c = t.cont[len];
        if (codigo - c < primeiro) return t.simb[indice + (codigo - primeiro)];
        indice += c; primeiro += c; primeiro <<= 1; codigo <<= 1;
      }
      throw erro('código ruim');
    };
    const caber = (k) => {
      if (n + k > maxOutputLength) { const e = new Error('grande demais'); e.code = 'ERR_BUFFER_TOO_LARGE'; throw e; }
      if (n + k <= out.length) return;
      const novo = new Uint8Array(Math.min(maxOutputLength, Math.max(out.length * 2, n + k)));
      novo.set(out.subarray(0, n)); out = novo;
    };
    let fixa = null;
    try {
      for (let ultimo = 0; !ultimo;) {
        ultimo = bit(1);
        const tipo = bit(2);
        if (tipo === 0) {
          pos -= nbits >> 3; // os bytes inteiros que já estavam na mão voltam
          bits = 0; nbits = 0;
          if (pos + 4 > fim) throw acabou();
          const len = src[pos] | (src[pos + 1] << 8);
          const nlen = src[pos + 2] | (src[pos + 3] << 8);
          if ((len ^ 0xffff) !== nlen) throw erro('tamanho do bloco guardado');
          pos += 4;
          const ha = Math.min(len, fim - pos);
          caber(ha); out.set(src.subarray(pos, pos + ha), n); n += ha; pos += ha;
          if (ha < len) throw acabou();
          continue;
        }
        let lit, dist;
        if (tipo === 1) {
          if (!fixa) {
            const t = new Uint8Array(288);
            t.fill(8, 0, 144); t.fill(9, 144, 256); t.fill(7, 256, 280); t.fill(8, 280, 288);
            fixa = { lit: arvore(t), dist: arvore(new Uint8Array(30).fill(5)) };
          }
          ({ lit, dist } = fixa);
        } else if (tipo === 2) {
          const hlit = bit(5) + 257, hdist = bit(5) + 1, hclen = bit(4) + 4;
          const tc = new Uint8Array(19);
          for (let i = 0; i < hclen; i++) tc[ORDEM[i]] = bit(3);
          const ac = arvore(tc);
          const tams = new Uint8Array(hlit + hdist);
          for (let i = 0; i < hlit + hdist;) {
            const s = decodificar(ac);
            if (s < 16) tams[i++] = s;
            else {
              let rep, v = 0;
              if (s === 16) { if (!i) throw erro('repetição no começo'); v = tams[i - 1]; rep = 3 + bit(2); } else if (s === 17) rep = 3 + bit(3); else rep = 11 + bit(7);
              if (i + rep > hlit + hdist) throw erro('repetição longa');
              tams.fill(v, i, i + rep); i += rep;
            }
          }
          lit = arvore(tams.subarray(0, hlit)); dist = arvore(tams.subarray(hlit));
        } else throw erro('tipo de bloco');
        for (;;) {
          const s = decodificar(lit);
          if (s < 256) { if (n >= out.length) caber(1); out[n++] = s; continue; }
          if (s === 256) break;
          const i = s - 257;
          if (i >= 29) throw erro('comprimento');
          const len = BASE_C[i] + bit(EXTRA_C[i]);
          const ds = decodificar(dist);
          if (ds >= 30) throw erro('distância');
          const d = BASE_D[ds] + bit(EXTRA_D[ds]);
          if (d > n) throw erro('distância antes do começo');
          caber(len);
          if (d >= len) out.copyWithin(n, n - d, n - d + len);
          else for (let k = 0; k < len; k++) out[n + k] = out[n + k - d];
          n += len;
        }
      }
    } catch (e) { if (!(finishFlush && e.code === 'Z_BUF_ERROR')) throw e; }
    return Buf.from(out.subarray(0, n));
  }
  function adler32(b) { let a = 1, c = 0; for (let i = 0; i < b.length; i++) { a = (a + b[i]) % 65521; c = (c + a) % 65521; } return ((c << 16) | a) >>> 0; }
  /** zlib sem comprimir (blocos guardados): o PNG fica válido, só maior. */
  function deflateSync(entrada) {
    const src = entrada instanceof Uint8Array ? entrada : Buf.from(entrada);
    const blocos = Math.max(1, Math.ceil(src.length / 65535));
    const out = Buf.alloc(2 + src.length + blocos * 5 + 4);
    out[0] = 0x78; out[1] = 0x01;
    let p = 2;
    for (let i = 0; i < blocos; i++) {
      const pedaco = src.subarray(i * 65535, Math.min(src.length, (i + 1) * 65535));
      out[p++] = i === blocos - 1 ? 1 : 0;
      out[p++] = pedaco.length & 0xff; out[p++] = pedaco.length >> 8;
      out[p++] = ~pedaco.length & 0xff; out[p++] = (~pedaco.length >> 8) & 0xff;
      out.set(pedaco, p); p += pedaco.length;
    }
    out.writeUInt32BE(adler32(src), p);
    return out;
  }
  function inflateSync(entrada, o) {
    const b = entrada instanceof Uint8Array ? entrada : Buf.from(entrada);
    if (b.length >= 2 && ((b[0] & 15) !== 8 || ((b[0] << 8) | b[1]) % 31 || (b[1] & 32))) { const e = new Error('incorrect header check'); e.code = 'Z_DATA_ERROR'; throw e; }
    return inflateRawSync(b.subarray(2), o);
  }

  // ---------------------------------------------------------------------------
  // Os resumos (crypto.createHash): SHA-256 e MD5, aos pedaços (update) e no fim (digest)
  // ---------------------------------------------------------------------------
  const K256 = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const S_MD5 = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K_MD5 = new Uint32Array(64).map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const rotl = (x, n) => (x << n) | (x >>> (32 - n));
  function criarResumo(alg) {
    const a = String(alg).toLowerCase().replace('-', '');
    if (a !== 'sha256' && a !== 'md5') throw new Error(`Digest method not supported na versão web: ${alg}`);
    const md5 = a === 'md5';
    const h = md5 ? new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476])
      : new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const bloco = new Uint8Array(64);
    let usados = 0;
    let total = 0;
    const w = new Uint32Array(64);
    function processar(b) {
      if (md5) {
        const m = new Uint32Array(16);
        for (let i = 0; i < 16; i++) m[i] = b[i * 4] | (b[i * 4 + 1] << 8) | (b[i * 4 + 2] << 16) | (b[i * 4 + 3] << 24);
        let [A, B, C, D] = h;
        for (let i = 0; i < 64; i++) {
          let F, g;
          if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = (7 * i) % 16; }
          F = (F + A + K_MD5[i] + m[g]) >>> 0;
          A = D; D = C; C = B; B = (B + rotl(F, S_MD5[i])) >>> 0;
        }
        h[0] += A; h[1] += B; h[2] += C; h[3] += D;
        return;
      }
      for (let i = 0; i < 16; i++) w[i] = (b[i * 4] << 24) | (b[i * 4 + 1] << 16) | (b[i * 4 + 2] << 8) | b[i * 4 + 3];
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [A, B, C, D, E, F, G, H] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (H + (rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25)) + ((E & F) ^ (~E & G)) + K256[i] + w[i]) >>> 0;
        const t2 = ((rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22)) + ((A & B) ^ (A & C) ^ (B & C))) >>> 0;
        H = G; G = F; F = E; E = (D + t1) >>> 0; D = C; C = B; B = A; A = (t1 + t2) >>> 0;
      }
      h[0] += A; h[1] += B; h[2] += C; h[3] += D; h[4] += E; h[5] += F; h[6] += G; h[7] += H;
    }
    const r = {
      update(dados, enc) {
        const d = typeof dados === 'string' ? Buf.deTexto(dados, enc || 'utf8') : dados;
        total += d.length;
        let i = 0;
        if (usados) { const k = Math.min(64 - usados, d.length); bloco.set(d.subarray(0, k), usados); usados += k; i = k; if (usados === 64) { processar(bloco); usados = 0; } }
        for (; i + 64 <= d.length; i += 64) processar(d.subarray(i, i + 64));
        if (i < d.length) { bloco.set(d.subarray(i), 0); usados = d.length - i; }
        return r;
      },
      digest(enc) {
        const bitsTotais = total * 8;
        const fim = new Uint8Array(usados < 56 ? 64 : 128);
        fim.set(bloco.subarray(0, usados));
        fim[usados] = 0x80;
        const alto = Math.floor(bitsTotais / 2 ** 32) >>> 0, baixo = bitsTotais >>> 0;
        const p = fim.length - 8;
        if (md5) { for (let i = 0; i < 4; i++) { fim[p + i] = (baixo >>> (8 * i)) & 0xff; fim[p + 4 + i] = (alto >>> (8 * i)) & 0xff; } } else { for (let i = 0; i < 4; i++) { fim[p + i] = (alto >>> (24 - 8 * i)) & 0xff; fim[p + 4 + i] = (baixo >>> (24 - 8 * i)) & 0xff; } }
        for (let i = 0; i < fim.length; i += 64) processar(fim.subarray(i, i + 64));
        const out = Buf.alloc(h.length * 4);
        for (let i = 0; i < h.length; i++) { if (md5) out.writeUInt32LE(h[i], i * 4); else out.writeUInt32BE(h[i], i * 4); }
        return enc ? out.toString(enc) : out;
      },
    };
    return r;
  }

  // ---------------------------------------------------------------------------
  // O "path" só de texto (POSIX): monta nomes, nunca abre nada. "resolve" parte de "/" (não há pasta atual na web).
  // ---------------------------------------------------------------------------
  function normalizar(p) {
    const abs = p.startsWith('/');
    const partes = [];
    for (const x of p.split('/')) {
      if (!x || x === '.') continue;
      if (x === '..') { if (partes.length && partes[partes.length - 1] !== '..') partes.pop(); else if (!abs) partes.push('..'); } else partes.push(x);
    }
    const r = (abs ? '/' : '') + partes.join('/');
    return r || (abs ? '/' : '.');
  }
  const caminho = Object.freeze({
    sep: '/',
    basename(p, ext) { const b = String(p).replace(/\/+$/, '').split('/').pop() || ''; return ext && b.endsWith(ext) && b !== ext ? b.slice(0, -ext.length) : b; },
    extname(p) { const b = caminho.basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
    dirname(p) { const s = String(p).replace(/\/+$/, ''); const i = s.lastIndexOf('/'); return i < 0 ? '.' : (i === 0 ? '/' : s.slice(0, i)); },
    join(...ps) { return normalizar(ps.map(String).filter(Boolean).join('/')); },
    resolve(...ps) { let r = ''; for (const x of ps.map(String)) r = x.startsWith('/') ? x : `${r}/${x}`; return normalizar(r.startsWith('/') ? r : `/${r}`); },
    isAbsolute(p) { return String(p).startsWith('/'); },
  });

  // ---------------------------------------------------------------------------
  // O leitor de certificado (crypto.X509Certificate) só no que a reversa usa: quem é (subject), quem emitiu (issuer) e
  // a validade, escritos como o Node escreve. Lê o DER; nada é conferido criptograficamente (o Node aqui também não).
  // ---------------------------------------------------------------------------
  const NOMES_OID = { '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST', '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.5': 'serialNumber', '1.2.840.113549.1.9.1': 'emailAddress' };
  const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function der(b, pos) {
    if (pos + 2 > b.length) throw new Error('certificado cortado');
    const tag = b[pos];
    let len = b[pos + 1];
    let ini = pos + 2;
    if (len & 0x80) {
      const n = len & 0x7f;
      if (!n || n > 4 || ini + n > b.length) throw new Error('certificado com tamanho inválido');
      len = 0;
      for (let i = 0; i < n; i++) len = len * 256 + b[ini + i];
      ini += n;
    }
    if (ini + len > b.length) throw new Error('certificado cortado');
    return { tag, ini, fim: ini + len };
  }
  const filhos = (b, no) => { const r = []; for (let p = no.ini; p < no.fim;) { const f = der(b, p); r.push(f); p = f.fim; } return r; };
  function oid(b, no) {
    const v = b.subarray(no.ini, no.fim);
    const partes = [Math.floor(v[0] / 40), v[0] % 40];
    let n = 0;
    for (let i = 1; i < v.length; i++) { n = n * 128 + (v[i] & 0x7f); if (!(v[i] & 0x80)) { partes.push(n); n = 0; } }
    return partes.join('.');
  }
  function textoDer(b, no) {
    const v = Buf.from(b.subarray(no.ini, no.fim));
    if (no.tag === 0x1e) { let s = ''; for (let i = 0; i + 1 < v.length; i += 2) s += String.fromCharCode((v[i] << 8) | v[i + 1]); return s; }
    return no.tag === 0x0c ? v.toString('utf8') : v.toString('latin1');
  }
  function nomeDer(b, no) {
    const linhas = [];
    for (const conjunto of filhos(b, no)) {
      for (const par of filhos(b, conjunto)) {
        const [o, valor] = filhos(b, par);
        if (!o || !valor || o.tag !== 0x06) continue;
        const k = oid(b, o);
        linhas.push(`${NOMES_OID[k] || k}=${textoDer(b, valor)}`);
      }
    }
    return linhas.join('\n');
  }
  function dataDer(b, no) {
    const t = Buf.from(b.subarray(no.ini, no.fim)).toString('latin1');
    const m = no.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(t) : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(t);
    if (!m) throw new Error('data do certificado inválida');
    let ano = Number(m[1]);
    if (no.tag === 0x17) ano += ano < 50 ? 2000 : 1900;
    const mes = MESES[Number(m[2]) - 1];
    if (!mes) throw new Error('data do certificado inválida');
    return `${mes} ${String(Number(m[3])).padStart(2, ' ')} ${m[4]}:${m[5]}:${m[6]} ${ano} GMT`;
  }
  class Certificado {
    constructor(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : Buf.from(bytes);
      const cert = der(b, 0);
      const tbs = der(b, cert.ini);
      const partes = filhos(b, tbs);
      const k = partes[0] && partes[0].tag === 0xa0 ? 1 : 0; // a versão (opcional)
      const [, , emissor, validade, sujeito] = partes.slice(k);
      if (!sujeito || emissor.tag !== 0x30 || validade.tag !== 0x30 || sujeito.tag !== 0x30) throw new Error('não é um certificado X.509');
      const [de, ate] = filhos(b, validade);
      this.issuer = nomeDer(b, emissor);
      this.subject = nomeDer(b, sujeito);
      this.validFrom = dataDer(b, de);
      this.validTo = dataDer(b, ate);
      Object.freeze(this);
    }
  }

  // ---------------------------------------------------------------------------
  // O PNG da prévia do modelo 3D sai do celular com o deflate de verdade; aqui o deflateSync só guarda (fica grande).
  // compactarPng refaz o IDAT com o CompressionStream do navegador: os mesmos pixels, bem menor. Sem ele, fica como veio.
  // ---------------------------------------------------------------------------
  let TABELA_CRC = null;
  function crc32(b) {
    if (!TABELA_CRC) { TABELA_CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABELA_CRC[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  const PNG_ASSINATURA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  async function compactarPng(entrada) {
    const b = Buf.from(entrada);
    const Compactar = globalThis.CompressionStream;
    if (typeof Compactar !== 'function' || b.length < 8 || PNG_ASSINATURA.some((x, i) => b[i] !== x)) return b;
    const pedacos = [];
    const idat = [];
    for (let p = 8; p + 12 <= b.length;) {
      const n = b.readUInt32BE(p);
      const tipo = b.toString('latin1', p + 4, p + 8);
      if (p + 12 + n > b.length) return b;
      if (tipo === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + n)); else pedacos.push([tipo, b.subarray(p + 8, p + 8 + n)]);
      p += 12 + n;
    }
    if (!idat.length) return b;
    let cru;
    try { cru = inflateSync(Buf.concat(idat)); } catch { return b; }
    const fluxo = new Blob([cru]).stream().pipeThrough(new Compactar('deflate'));
    const novo = Buf.from(new Uint8Array(await new Response(fluxo).arrayBuffer()));
    if (novo.length >= Buf.concat(idat).length) return b;
    const pedaco = (tipo, dados) => {
      const c = Buf.alloc(12 + dados.length);
      c.writeUInt32BE(dados.length, 0);
      c.write(tipo, 4, 'latin1');
      c.set(dados, 8);
      c.writeUInt32BE(crc32(c.subarray(4, 8 + dados.length)), 8 + dados.length);
      return c;
    };
    const fim = pedacos.findIndex(([t]) => t === 'IEND');
    const antes = (fim < 0 ? pedacos : pedacos.slice(0, fim)).map(([t, d]) => pedaco(t, d));
    return Buf.concat([Buf.from(PNG_ASSINATURA), ...antes, pedaco('IDAT', novo), pedaco('IEND', Buf.alloc(0))]);
  }

  const setImmediate = (f, ...a) => setTimeout(() => f(...a), 0);
  return Object.freeze({ Buffer: Buf, setImmediate, createHash: criarResumo, X509Certificate: Certificado, compactarPng, path: caminho, zlib: Object.freeze({ inflateRawSync, inflateSync, deflateSync, constants: Object.freeze({ Z_SYNC_FLUSH: 2 }) }) });
});
