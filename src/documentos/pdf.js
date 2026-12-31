// src/documentos/pdf.js (v0.116.0) — o texto de um PDF, página por página, sem programa de fora (antes, "leia o contrato.pdf"
// respondia "é um arquivo binário"). Só lê: nada do PDF é executado (JavaScript, ações, anexos e links ficam de fora).
//  - Os objetos vêm da tabela do arquivo (xref, xref comprimido, atualizações); se ela estiver quebrada, de uma varredura.
//  - Um PDF cifrado abre com a senha que a pessoa digitou, ou sem nenhuma quando só a cópia é bloqueada (documentos/cifras.js).
//  - Cada página é lida só quando alguém pede: um livro de 800 páginas não é lido inteiro para mostrar as três primeiras.
//  - O texto sai na ordem em que o PDF o desenha, com o espaço entre palavras e a quebra de linha tirados das posições.
//  - Todo número do arquivo é conferido antes de virar leitura ou laço: um PDF estragado ou hostil dá um erro ou uma página vazia,
//    nunca uma trava (tests/documentos.test.js mistura e corta arquivos de propósito).
// O mesmo código roda no aparelho e na versão web (com o pouco do Node do node-web.js).
'use strict';

const zlib = require('zlib');
const { nomeNaFonte, codificacaoDaFonte, CODIFICACOES, SIMBOLO } = require('./letras');
const { chaveDoDocumento, decifrar } = require('./cifras');
const { semEspacoNoFim, semPilhaDeAcentos } = require('./marcacao');

const MIB = 1024 * 1024;
const LIMITES = Object.freeze({
  objetos: 500000, // da tabela
  profundidade: 40, // listas e dicionários um dentro do outro
  paginas: 5000,
  fluxo: 48 * MIB, // um fluxo descompactado
  passos: 3000000, // operações de uma página
  formas: 12, // um desenho dentro do outro (Form XObject)
  letrasDaPagina: 400000,
  desenho: 48 * MIB, // as instruções de uma página, contando de novo o desenho que se repete
  leitura: 256 * MIB, // o que se lê do arquivo ao todo: cem mil objetos que nunca fecham fariam cada um ler até o fim
  larguras: 200000, // as contas das letras de uma fonte
});

const erro = (codigo, mensagem) => Object.assign(new Error(mensagem), { codigo });
const FIM = Symbol('fim');
const DELIMITADOR = new Uint8Array(256);
const BRANCO = new Uint8Array(256);
for (const c of '()<>[]{}/%') DELIMITADOR[c.charCodeAt(0)] = 1;
for (const c of [0, 9, 10, 12, 13, 32]) { BRANCO[c] = 1; DELIMITADOR[c] = 1; }

class Nome { constructor(n) { this.n = n; } }
class Ref { constructor(num, ger) { this.num = num; this.ger = ger; } }
class Palavra { constructor(k) { this.k = k; } }
class Texto { constructor(s) { this.s = s; } } // os bytes, um por letra (0 a 255)
class Fluxo { constructor(dic, inicio) { this.dic = dic; this.inicio = inicio; this.num = 0; this.ger = 0; } }

const NOMES = new Map(); // os nomes se repetem aos milhares: um objeto só para cada um
function nome(n) {
  let x = NOMES.get(n);
  if (!x) { x = new Nome(n); if (NOMES.size < 5000) NOMES.set(n, x); }
  return x;
}
const PALAVRAS = new Map();
function palavra(k) {
  let x = PALAVRAS.get(k);
  if (!x) { x = new Palavra(k); if (PALAVRAS.size < 2000) PALAVRAS.set(k, x); }
  return x;
}
const ehDic = (v) => v instanceof Map;
const ehNome = (v, n) => v instanceof Nome && (n === undefined || v.n === n);
const ehNumero = (v) => typeof v === 'number' && Number.isFinite(v);

const hex = (c) => (c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1);

/** Lê os valores de um pedaço de PDF (um objeto, ou as instruções de uma página). */
class Leitor {
  constructor(b, p = 0, fim = b.length) { this.b = b; this.p = p; this.fim = Math.min(fim, b.length); }

  pular() {
    const { b, fim } = this;
    let p = this.p;
    for (;;) {
      while (p < fim && BRANCO[b[p]]) p++;
      if (p < fim && b[p] === 37) { while (p < fim && b[p] !== 10 && b[p] !== 13) p++; } else break;
    }
    this.p = p;
  }

  /** O próximo valor (FIM quando acabou). `cru`: "12 0 R" não vira uma referência (nas instruções da página). */
  valor(cru = false, fundo = 0) {
    this.pular();
    const { b, fim } = this;
    if (this.p >= fim) return FIM;
    const c = b[this.p];
    if ((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46) return this.numero(cru);
    if (c === 47) return this.nome();
    if (c === 40) return this.texto();
    if (c === 60) return b[this.p + 1] === 60 ? this.dicionario(cru, fundo) : this.textoHex();
    if (c === 91) return this.lista(cru, fundo);
    if (c === 93 || c === 123 || c === 125 || c === 41) { this.p++; return palavra(String.fromCharCode(c)); }
    if (c === 62) { this.p += b[this.p + 1] === 62 ? 2 : 1; return palavra('>>'); }
    const ini = this.p;
    let p = ini;
    while (p < fim && !DELIMITADOR[b[p]]) p++;
    this.p = p;
    const k = b.toString('latin1', ini, Math.min(p, ini + 40));
    return k === 'true' ? true : k === 'false' ? false : k === 'null' ? null : palavra(k);
  }

  numero(cru) {
    const { b, fim } = this;
    let p = this.p;
    let sinal = 1;
    while (p < fim && (b[p] === 45 || b[p] === 43)) { if (b[p] === 45) sinal = -1; p++; }
    let v = 0;
    const ini = p;
    while (p < fim && b[p] >= 48 && b[p] <= 57) v = v * 10 + b[p++] - 48;
    let inteiro = p > ini;
    if (b[p] === 46) {
      inteiro = false;
      p++;
      let casa = 0.1;
      while (p < fim && ((b[p] >= 48 && b[p] <= 57) || b[p] === 45)) { if (b[p] !== 45) { v += (b[p] - 48) * casa; casa /= 10; } p++; }
    }
    if (p === this.p || (p === ini && b[p] !== 46 && !DELIMITADOR[b[p]] && p < fim)) { // um "-" solto, ou uma palavra que começa como número
      while (p < fim && !DELIMITADOR[b[p]]) p++;
      const k = b.toString('latin1', this.p, Math.min(p, this.p + 40));
      this.p = Math.max(p, this.p + 1);
      return palavra(k);
    }
    this.p = p;
    v *= sinal;
    if (cru || !inteiro || sinal < 0) return v;
    // "12 0 R": olha adiante sem gastar
    let q = p;
    if (q >= fim || !BRANCO[b[q]]) return v;
    while (q < fim && BRANCO[b[q]]) q++;
    const g0 = q;
    let g = 0;
    while (q < fim && b[q] >= 48 && b[q] <= 57 && q - g0 < 6) g = g * 10 + b[q++] - 48;
    if (q === g0 || q >= fim || !BRANCO[b[q]]) return v;
    while (q < fim && BRANCO[b[q]]) q++;
    if (b[q] !== 82 || (q + 1 < fim && !DELIMITADOR[b[q + 1]])) return v;
    this.p = q + 1;
    return new Ref(v, g);
  }

  nome() {
    const { b, fim } = this;
    let p = ++this.p;
    const ini = p;
    let escapa = false;
    while (p < fim && !DELIMITADOR[b[p]]) { if (b[p] === 35) escapa = true; p++; }
    this.p = p;
    let n = b.toString('latin1', ini, Math.min(p, ini + 200));
    if (escapa) n = n.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return nome(n);
  }

  texto() {
    const { b, fim } = this;
    let p = this.p + 1;
    let aberto = 1;
    let t = '';
    let ini = p; // o pedaço sem "\\" vai inteiro de uma vez: letra por letra, um texto de milhões que nunca fecha levava segundos
    const ate = (q) => { if (q > ini) t += b.toString('latin1', ini, q); };
    while (p < fim) {
      let c = b[p];
      if (c === 40) aberto++;
      else if (c === 41) { if (--aberto === 0) break; } else if (c === 92) {
        ate(p);
        p++;
        c = b[p++];
        if (c === 110) c = 10;
        else if (c === 114) c = 13;
        else if (c === 116) c = 9;
        else if (c === 98) c = 8;
        else if (c === 102) c = 12;
        else if (c === 13) { if (b[p] === 10) p++; c = -1; } else if (c === 10) c = -1;
        else if (c >= 48 && c <= 55) {
          c -= 48;
          if (b[p] >= 48 && b[p] <= 55) c = c * 8 + b[p++] - 48;
          if (b[p] >= 48 && b[p] <= 55) c = c * 8 + b[p++] - 48;
          c &= 255;
        }
        ini = p;
        if (c === undefined) break;
        if (c >= 0) t += String.fromCharCode(c);
        continue;
      }
      p++;
    }
    ate(Math.min(p, fim));
    this.p = p + 1;
    return new Texto(t);
  }

  textoHex() {
    const { b, fim } = this;
    let p = this.p + 1;
    const s = new Letras();
    let meio = -1;
    while (p < fim && b[p] !== 62) {
      const h = hex(b[p++]);
      if (h < 0) continue;
      if (meio < 0) meio = h; else { s.por(meio * 16 + h); meio = -1; }
    }
    if (meio >= 0) s.por(meio * 16);
    this.p = p + 1;
    return new Texto(s.tudo());
  }

  lista(cru, fundo) {
    this.p++;
    const l = [];
    if (fundo > LIMITES.profundidade) throw erro('fundo', 'o PDF tem listas demais, uma dentro da outra');
    for (;;) {
      const v = this.valor(cru, fundo + 1);
      if (v === FIM || (v instanceof Palavra && v.k === ']')) return l;
      if (v instanceof Palavra) { if (v.k === 'endobj' || v.k === '>>') return l; continue; }
      l.push(v);
    }
  }

  dicionario(cru, fundo) {
    this.p += 2;
    const d = new Map();
    if (fundo > LIMITES.profundidade) throw erro('fundo', 'o PDF tem dicionários demais, um dentro do outro');
    for (;;) {
      const k = this.valor(cru, fundo + 1);
      if (k === FIM || (k instanceof Palavra && (k.k === '>>' || k.k === 'endobj' || k.k === 'stream'))) return d;
      if (!(k instanceof Nome)) continue;
      const v = this.valor(cru, fundo + 1);
      if (v === FIM) return d;
      if (v instanceof Palavra) { if (v.k === '>>') return d; continue; }
      d.set(k.n, v);
    }
  }
}

/** Um texto juntado byte por byte, sem guardar a lista inteira dos códigos (um de 40 MB ocuparia dez vezes isso). */
class Letras {
  constructor() { this.t = ''; this.s = []; }

  por(c) { this.s.push(c); if (this.s.length === 4096) this.tudo(); }

  tudo() { this.t += String.fromCharCode.apply(null, this.s); this.s.length = 0; return this.t; }
}
const deTexto = (s) => Buffer.from(s, 'latin1');

// ---------------------------------------------------------------------------
// Os fluxos: descompactar
// ---------------------------------------------------------------------------
/** O zlib que não desiste de um fluxo cortado ou com sobra no fim: fica com o que deu para ler. */
function inflar(b) {
  const o = { maxOutputLength: LIMITES.fluxo, finishFlush: zlib.constants ? zlib.constants.Z_SYNC_FLUSH : 2 };
  try { return zlib.inflateSync(b, o); } catch (e) {
    if (e && e.code === 'ERR_BUFFER_TOO_LARGE') throw erro('grande', 'uma parte do PDF é grande demais depois de descompactada');
    // o cabeçalho do zlib estragado: tenta o miolo
    try { return zlib.inflateRawSync(b.subarray(2), o); } catch { return Buffer.alloc(0); }
  }
}

/** Desfaz o "preditor" (cada linha guardada como a diferença para a de cima): usado na tabela comprimida. */
function semPreditor(dados, dic) {
  const p = dic ? dic.get('Predictor') : 0;
  if (!(p > 1)) return dados;
  const num = (k, padrao, max) => { const v = dic.get(k); return ehNumero(v) && v >= 1 && v <= max ? Math.floor(v) : padrao; };
  const cores = num('Colors', 1, 32);
  const bits = num('BitsPerComponent', 8, 16);
  const larg = Math.ceil((num('Columns', 1, 100000) * cores * bits) / 8);
  const bpp = Math.max(1, Math.ceil((cores * bits) / 8));
  if (p === 2) {
    if (bits !== 8) return dados;
    const s = Buffer.from(dados);
    for (let l = 0; l + larg <= s.length; l += larg) for (let i = bpp; i < larg; i++) s[l + i] = (s[l + i] + s[l + i - bpp]) & 255;
    return s;
  }
  const linhas = Math.ceil(dados.length / (larg + 1));
  const s = Buffer.alloc(linhas * larg);
  for (let l = 0; l < linhas; l++) {
    const ini = l * (larg + 1);
    const tipo = dados[ini];
    const alvo = l * larg;
    for (let i = 0; i < larg && ini + 1 + i < dados.length; i++) {
      const v = dados[ini + 1 + i];
      const a = i >= bpp ? s[alvo + i - bpp] : 0;
      const c = l ? s[alvo - larg + i] : 0;
      const d = l && i >= bpp ? s[alvo - larg + i - bpp] : 0;
      let soma = 0;
      if (tipo === 1) soma = a;
      else if (tipo === 2) soma = c;
      else if (tipo === 3) soma = (a + c) >> 1;
      else if (tipo === 4) { const q = a + c - d; const pa = Math.abs(q - a); const pb = Math.abs(q - c); const pc = Math.abs(q - d); soma = pa <= pb && pa <= pc ? a : pb <= pc ? c : d; }
      s[alvo + i] = (v + soma) & 255;
    }
  }
  return s;
}

/** Os bytes que vão saindo de uma descompactação, com o limite. */
class Saida {
  constructor(tam) { this.b = Buffer.alloc(Math.max(1024, Math.min(tam, LIMITES.fluxo))); this.n = 0; }

  /** Abre lugar para mais `k` bytes e devolve onde eles começam. */
  abrir(k) {
    const p = this.n;
    this.n += k;
    if (this.n > LIMITES.fluxo) throw erro('grande', 'uma parte do PDF é grande demais depois de descompactada');
    if (this.n > this.b.length) { const maior = Buffer.alloc(Math.min(LIMITES.fluxo, Math.max(this.n, this.b.length * 2))); maior.set(this.b); this.b = maior; }
    return p;
  }

  tudo() { return this.b.subarray(0, this.n); }
}

function lzw(b, cedo) {
  const saida = new Saida(b.length * 3);
  // cada código é outro código mais um byte: guarda-se de quem ele vem, o byte e o tamanho
  const vem = new Uint16Array(4096);
  const ultimo = new Uint8Array(4096);
  const tamanho = new Uint16Array(4096);
  for (let i = 0; i < 256; i++) { ultimo[i] = i; tamanho[i] = 1; }
  let cheia = 258;
  let bits = 0;
  let n = 0;
  let larg = 9;
  let antes = -1;
  for (const byte of b) {
    bits = (bits << 8) | byte;
    n += 8;
    if (n < larg) continue;
    const c = (bits >>> (n - larg)) & ((1 << larg) - 1);
    n -= larg;
    bits &= (1 << n) - 1;
    if (c === 257) break;
    if (c === 256) { cheia = 258; larg = 9; antes = -1; continue; }
    const novo = c >= cheia; // o código que ainda não está na tabela: o de antes, com o primeiro byte dele repetido
    if (novo && (antes < 0 || c !== cheia)) break;
    const t = novo ? tamanho[antes] + 1 : tamanho[c];
    const p = saida.abrir(t);
    for (let x = novo ? antes : c, q = p + (novo ? t - 1 : t) - 1; q >= p; q--, x = vem[x]) saida.b[q] = ultimo[x];
    if (novo) saida.b[p + t - 1] = saida.b[p];
    if (antes >= 0 && cheia < 4096) { vem[cheia] = antes; ultimo[cheia] = saida.b[p]; tamanho[cheia] = tamanho[antes] + 1; cheia++; }
    antes = c;
    const u = cheia + cedo;
    larg = u >= 2048 ? 12 : u >= 1024 ? 11 : u >= 512 ? 10 : 9;
  }
  return saida.tudo();
}

function ascii85(b) {
  const s = new Saida(b.length);
  const por = (v, k) => { const p = s.abrir(k); for (let i = 0; i < k; i++) s.b[p + i] = Math.floor(v / 2 ** (24 - 8 * i)) & 255; };
  let g = 0;
  let n = 0;
  for (const c of b) {
    if (c === 126) break;
    if (c === 122 && !n) { por(0, 4); continue; }
    if (c < 33 || c > 117) continue;
    g = g * 85 + c - 33;
    if (++n === 5) { por(g, 4); g = 0; n = 0; }
  }
  if (n > 1) {
    for (let i = n; i < 5; i++) g = g * 85 + 84;
    por(g, n - 1);
  }
  return s.tudo();
}

function corridas(b) {
  const s = new Saida(b.length * 2);
  for (let p = 0; p < b.length;) {
    const n = b[p++];
    if (n === 128) break;
    if (n < 128) { const e = b.subarray(p, p + n + 1); const q = s.abrir(e.length); s.b.set(e, q); p += n + 1; } else { const q = s.abrir(257 - n); s.b.fill(b[p] || 0, q, q + 257 - n); p++; }
  }
  return s.tudo();
}

const FILTROS = Object.freeze(Object.assign(Object.create(null), { Fl: 'FlateDecode', LZW: 'LZWDecode', A85: 'ASCII85Decode', AHx: 'ASCIIHexDecode', RL: 'RunLengthDecode' }));

// ---------------------------------------------------------------------------
// O arquivo: a tabela, os objetos e as páginas
// ---------------------------------------------------------------------------
class Pdf {
  constructor(bytes, senha = '') {
    this.b = bytes;
    this.senha = senha;
    this.trancado = false; // só abre com a senha da pessoa
    this.cifra = null; // { chave, fluxos, textos, metadados }
    this.tabela = new Map(); // num -> { pos } | { dentro, i }
    this.prontos = new Map();
    this.caixas = new Map(); // os objetos comprimidos juntos (ObjStm)
    this.abrindo = new Set();
    this.raizes = new Map(); // o trailer
    this.varrido = false;
    this.gasto = 0;
    this.entradas = 0; // dos objetos comprimidos juntos
  }

  /** Conta o que foi lido: um arquivo feito para nunca acabar para aqui. */
  gastar(n) {
    this.gasto += n;
    if (this.gasto > LIMITES.leitura) throw erro('grande', 'este PDF é complicado demais para eu ler aqui');
  }

  /** "12 0 obj" nesta posição? Devolve onde começa o valor. */
  cabecalho(pos, num) {
    const l = new Leitor(this.b, pos, pos + 64);
    const n = l.valor(true);
    const g = l.valor(true);
    const o = l.valor(true);
    if (!ehNumero(n) || !ehNumero(g) || !(o instanceof Palavra) || !o.k.startsWith('obj')) return -1;
    if (num !== undefined && n !== num) return -1;
    this.ger = g;
    return l.p - (o.k.length - 3); // "obj<<" colado
  }

  /** Um objeto pelo número: null quando não existe. */
  objeto(num) {
    if (this.prontos.has(num)) return this.prontos.get(num);
    if (this.abrindo.has(num)) return null; // um objeto que aponta para ele mesmo
    this.abrindo.add(num);
    let v = null;
    try {
      const e = this.tabela.get(num);
      if (e && e.pos !== undefined) {
        const p = this.cabecalho(e.pos, num);
        if (p < 0) {
          if (!this.varrido) { this.varrer(); this.abrindo.delete(num); return this.objeto(num); }
        } else { const { ger } = this; v = this.decifrado(this.lerEm(p), num, ger); }
      } else if (e) v = this.dentroDe(e.dentro, num);
    } finally { this.abrindo.delete(num); }
    if (this.prontos.size > 60000) this.prontos.clear();
    this.prontos.set(num, v);
    return v;
  }

  /** Os textos de um objeto de um PDF cifrado (o que há num fluxo é decifrado em `dados`). */
  decifrado(v, num, ger, fundo = 0) {
    if (!this.cifra || v === null || typeof v !== 'object' || fundo > LIMITES.profundidade) return v;
    if (v instanceof Texto) return new Texto(decifrar(this.cifra.chave, this.cifra.textos, num, ger, deTexto(v.s)).toString('latin1'));
    if (v instanceof Fluxo) { v.num = num; v.ger = ger; this.decifrado(v.dic, num, ger, fundo + 1); } else if (Array.isArray(v)) v.forEach((x, i) => { if (x !== null && typeof x === 'object') v[i] = this.decifrado(x, num, ger, fundo + 1); });
    else if (ehDic(v)) for (const [k, x] of v) if (x !== null && typeof x === 'object') v.set(k, this.decifrado(x, num, ger, fundo + 1));
    return v;
  }

  /** O PDF diz que é cifrado: acha a chave com a senha dada (ou com a vazia). */
  prepararCifra() {
    if (this.cifra || !this.raizes.has('Encrypt')) return;
    const c = this.r(this.raizes.get('Encrypt'));
    if (!ehDic(c)) return;
    const v = this.de(c, 'V');
    const r = this.de(c, 'R');
    if (!ehNome(this.de(c, 'Filter'), 'Standard') || !(v >= 1 && v <= 5) || !(r >= 2 && r <= 6)) throw erro('protegido', 'o PDF tem um tipo de proteção que eu não abro (só o programa da empresa que o fez)');
    const bytes = (k) => { const x = this.de(c, k); return x instanceof Texto ? deTexto(x.s) : Buffer.alloc(0); };
    const id = this.r(this.raizes.get('ID'));
    const id0 = Array.isArray(id) ? this.r(id[0]) : null;
    let bits = this.de(c, 'Length');
    if (!ehNumero(bits)) bits = 40;
    if (bits < 40) bits *= 8; // há quem escreva em bytes
    const p = this.de(c, 'P');
    const metadados = this.de(c, 'EncryptMetadata') !== false;
    const campos = {
      v, r, bits: v === 4 ? 128 : v === 1 ? 40 : bits, o: bytes('O'), u: bytes('U'), oe: bytes('OE'), ue: bytes('UE'), p: ehNumero(p) ? p : 0, id: id0 instanceof Texto ? deTexto(id0.s) : Buffer.alloc(0), metadados,
    };
    const chave = chaveDoDocumento(campos, this.senha);
    if (!chave) throw this.senha ? erro('senha-errada', 'a senha não abre este PDF') : erro('senha', 'o PDF tem senha');
    this.trancado = this.senha !== '' && !chaveDoDocumento(campos, '');
    const jeito = (k) => {
      if (v < 4) return 'rc4';
      const n = this.de(c, k);
      if (!(n instanceof Nome) || n.n === 'Identity') return 'nada';
      const m = this.de(this.de(this.de(c, 'CF'), n.n), 'CFM');
      return ehNome(m, 'AESV2') ? 'aes128' : ehNome(m, 'AESV3') ? 'aes256' : ehNome(m, 'V2') ? 'rc4' : 'nada';
    };
    this.cifra = { chave, fluxos: jeito('StmF'), textos: jeito('StrF'), metadados };
    this.prontos.clear();
    this.caixas.clear();
  }

  lerEm(p) {
    const l = new Leitor(this.b, p);
    const v = l.valor();
    this.gastar(l.p - p);
    if (v === FIM || v instanceof Palavra) return null;
    if (!ehDic(v)) return v;
    l.pular();
    if (this.b.toString('latin1', l.p, l.p + 6) !== 'stream') return v;
    let q = l.p + 6;
    if (this.b[q] === 13) q++;
    if (this.b[q] === 10) q++;
    return new Fluxo(v, q);
  }

  dentroDe(caixa, num) {
    let c = this.caixas.get(caixa);
    if (!c) {
      c = new Map();
      this.caixas.set(caixa, c);
      const f = this.objeto(caixa);
      if (f instanceof Fluxo) {
        const d = this.dados(f);
        const n = this.r(f.dic.get('N'));
        const primeiro = this.r(f.dic.get('First'));
        if (ehNumero(n) && ehNumero(primeiro) && primeiro >= 0 && primeiro <= d.length) {
          const l = new Leitor(d, 0, primeiro);
          for (let i = 0; i < n && this.entradas < LIMITES.objetos * 2; i++, this.entradas++) {
            const k = l.valor(true);
            const o = l.valor(true);
            if (!ehNumero(k) || !ehNumero(o)) break;
            c.set(k, { d, p: primeiro + o });
          }
        }
      }
    }
    const e = c.get(num);
    if (!e || e.p >= e.d.length) return null;
    const l = new Leitor(e.d, e.p);
    const v = l.valor();
    this.gastar(l.p - e.p);
    return v === FIM || v instanceof Palavra ? null : v;
  }

  /** Segue a referência. */
  r(v) {
    for (let i = 0; v instanceof Ref && i < 20; i++) v = this.objeto(v.num);
    return v instanceof Ref ? null : v;
  }

  de(dic, chave) { return this.r(ehDic(dic) ? dic.get(chave) : undefined); }

  /** Os bytes de um fluxo, descompactados ("" para uma imagem e o que não se lê). */
  dados(f) {
    if (f.lido) return f.lido;
    const { b } = this;
    let fim = -1;
    const n = this.r(f.dic.get('Length'));
    if (ehNumero(n) && n >= 0 && f.inicio + n <= b.length) {
      const l = new Leitor(b, f.inicio + n, f.inicio + n + 40);
      l.pular();
      if (b.toString('latin1', l.p, l.p + 9) === 'endstream') fim = f.inicio + n;
    }
    if (fim < 0) {
      fim = b.indexOf('endstream', f.inicio);
      if (fim < 0) fim = b.length;
      if (b[fim - 1] === 10) fim--;
      if (b[fim - 1] === 13) fim--;
    }
    let d = b.subarray(f.inicio, Math.max(f.inicio, fim));
    if (this.cifra && f.num) {
      const tipo = f.dic.get('Type');
      const f0 = f.dic.get('Filter');
      const livre = ehNome(tipo, 'XRef') || (ehNome(tipo, 'Metadata') && !this.cifra.metadados) || ehNome(Array.isArray(f0) ? f0[0] : f0, 'Crypt');
      if (!livre) d = decifrar(this.cifra.chave, this.cifra.fluxos, f.num, f.ger, d);
    }
    const lista = (v) => { const x = this.r(v); return Array.isArray(x) ? x.map((y) => this.r(y)) : x === null || x === undefined ? [] : [x]; };
    const filtros = lista(f.dic.has('Filter') ? f.dic.get('Filter') : f.dic.get('F'));
    const ajustes = lista(f.dic.has('DecodeParms') ? f.dic.get('DecodeParms') : f.dic.get('DP'));
    for (let i = 0; i < filtros.length && i < 8; i++) {
      const q = filtros[i] instanceof Nome ? FILTROS[filtros[i].n] || filtros[i].n : '';
      const a = ehDic(ajustes[i]) ? ajustes[i] : null;
      if (q === 'FlateDecode') d = semPreditor(inflar(d), a);
      else if (q === 'LZWDecode') d = semPreditor(lzw(d, a && this.r(a.get('EarlyChange')) === 0 ? 0 : 1), a);
      else if (q === 'ASCII85Decode') d = ascii85(d);
      else if (q === 'ASCIIHexDecode') d = deTexto(new Leitor(Buffer.concat([Buffer.from('<'), d, Buffer.from('>')])).textoHex().s);
      else if (q === 'RunLengthDecode') d = corridas(d);
      else if (q !== 'Crypt') { d = Buffer.alloc(0); break; } // uma imagem
    }
    if (d.length < 4 * MIB) f.lido = d;
    this.gastar(d.length >> 3); // (descompactar é bem mais rápido do que ler)
    return d;
  }

  // --- a tabela -------------------------------------------------------------
  abrir() {
    const { b } = this;
    const rabo = b.subarray(Math.max(0, b.length - 2048));
    const i = rabo.lastIndexOf('startxref');
    if (i >= 0) {
      const n = new Leitor(rabo, i + 9).valor(true);
      try { if (ehNumero(n)) this.lerTabela(n); } catch { /* quebrada: a varredura resolve */ }
    }
    this.prepararCifra();
    if (!this.catalogo()) this.varrer();
    if (!this.catalogo()) throw erro('estragado', 'não achei as páginas deste PDF (o arquivo está cortado ou estragado)');
  }

  catalogo() {
    const raiz = this.r(this.raizes.get('Root'));
    return ehDic(raiz) && ehDic(this.de(raiz, 'Pages')) ? raiz : null;
  }

  juntarTrailer(d) { for (const [k, v] of d) if (!this.raizes.has(k)) this.raizes.set(k, v); }

  lerTabela(inicio) {
    const vistas = new Set();
    const fila = [inicio];
    // alguns PDFs têm lixo antes do "%PDF-": as posições contam a partir dele
    const base = Math.max(0, this.b.subarray(0, 1024).indexOf('%PDF-'));
    while (fila.length && vistas.size < 500) {
      const pos = fila.shift();
      if (!ehNumero(pos) || pos < 0 || vistas.has(pos)) continue;
      vistas.add(pos);
      let p = pos;
      if (base && this.b.toString('latin1', p, p + 4) !== 'xref' && this.cabecalho(p) < 0) p += base;
      if (p >= this.b.length) continue;
      const l = new Leitor(this.b, p);
      l.pular();
      if (this.b.toString('latin1', l.p, l.p + 4) === 'xref') {
        l.p += 4;
        for (;;) {
          l.pular();
          const antes = l.p;
          const de = l.valor(true);
          if (!ehNumero(de)) { l.p = antes; break; }
          const n = l.valor(true);
          if (!ehNumero(n) || n < 0 || n > LIMITES.objetos) throw erro('tabela', 'tabela quebrada');
          for (let i = 0; i < n; i++) {
            const o = l.valor(true);
            l.valor(true);
            const t = l.valor(true);
            if (!ehNumero(o) || !(t instanceof Palavra) || this.tabela.size > LIMITES.objetos) throw erro('tabela', 'tabela quebrada');
            if (t.k === 'n' && !this.tabela.has(de + i)) this.tabela.set(de + i, { pos: o + base });
            else if (t.k === 'f' && !this.tabela.has(de + i)) this.tabela.set(de + i, null);
          }
        }
        const t = l.valor();
        if (!(t instanceof Palavra) || !t.k.startsWith('trailer')) throw erro('tabela', 'tabela sem o fim');
        const d = l.valor();
        if (!ehDic(d)) throw erro('tabela', 'tabela sem o fim');
        this.juntarTrailer(d);
        if (ehNumero(d.get('XRefStm'))) fila.push(d.get('XRefStm'));
        if (ehNumero(d.get('Prev'))) fila.push(d.get('Prev'));
        continue;
      }
      const c = this.cabecalho(p);
      const f = c < 0 ? null : this.lerEm(c);
      if (!(f instanceof Fluxo) || !ehNome(f.dic.get('Type'), 'XRef')) throw erro('tabela', 'não achei a tabela');
      this.lerTabelaComprimida(f, base);
      this.juntarTrailer(f.dic);
      if (ehNumero(f.dic.get('Prev'))) fila.push(f.dic.get('Prev'));
    }
  }

  lerTabelaComprimida(f, base) {
    const d = this.dados(f);
    const w = f.dic.get('W');
    if (!Array.isArray(w) || w.length < 3 || !w.every((x) => ehNumero(x) && x >= 0 && x <= 8)) throw erro('tabela', 'tabela quebrada');
    const [a, c, e] = w;
    const passo = a + c + e;
    if (!passo) throw erro('tabela', 'tabela quebrada');
    const ler = (p, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + d[p + i]; return v; };
    const index = Array.isArray(f.dic.get('Index')) ? f.dic.get('Index') : [0, f.dic.get('Size')];
    let p = 0;
    for (let k = 0; k + 1 < index.length; k += 2) {
      const de = index[k];
      const n = index[k + 1];
      if (!ehNumero(de) || !ehNumero(n)) break;
      for (let i = 0; i < n && p + passo <= d.length && this.tabela.size < LIMITES.objetos; i++, p += passo) {
        const tipo = a ? ler(p, a) : 1;
        const x = ler(p + a, c);
        if (this.tabela.has(de + i)) continue;
        this.tabela.set(de + i, tipo === 1 ? { pos: x + base } : tipo === 2 ? { dentro: x } : null);
      }
    }
  }

  /** A tabela quebrada: procura "12 0 obj" no arquivo inteiro (o último vale) e o "trailer". */
  varrer() {
    this.varrido = true;
    this.prontos.clear();
    this.caixas.clear();
    const { b } = this;
    const novos = new Map();
    const trailers = [];
    for (let p = b.indexOf('obj'); p >= 0 && novos.size < LIMITES.objetos; p = b.indexOf('obj', p + 3)) {
      if (b[p - 1] === 100 || !BRANCO[b[p - 1]]) continue; // "endobj"
      let q = p - 1;
      while (q > 0 && BRANCO[b[q]]) q--;
      const g = q;
      while (q >= 0 && b[q] >= 48 && b[q] <= 57) q--;
      if (q === g || q < 0 || !BRANCO[b[q]]) continue;
      while (q > 0 && BRANCO[b[q]]) q--;
      const n = q;
      while (q >= 0 && b[q] >= 48 && b[q] <= 57) q--;
      if (q === n || n - q > 9) continue;
      novos.set(Number(b.toString('latin1', q + 1, n + 1)), { pos: q + 1 });
    }
    this.tabela = novos;
    for (let p = b.indexOf('trailer'); p >= 0 && trailers.length < 100; p = b.indexOf('trailer', p + 7)) {
      let d = null;
      try { d = new Leitor(b, p + 7, p + 65536).valor(); } catch { /* outro */ }
      if (ehDic(d)) trailers.push(d);
    }
    // as caixas de objetos e os catálogos (sem abrir os outros fluxos)
    const catalogos = [];
    const caixas = [];
    for (const [num, e] of [...novos]) {
      const c = this.cabecalho(e.pos, num);
      if (c < 0) continue;
      let v;
      const { ger } = this;
      try { v = this.lerEm(c); } catch (x) { if (x && x.codigo === 'grande') throw x; continue; }
      const d = v instanceof Fluxo ? v.dic : v;
      if (!ehDic(d)) continue;
      const t = d.get('Type');
      if (ehNome(t, 'Catalog')) catalogos.push(num);
      else if (v instanceof Fluxo && ehNome(t, 'XRef')) trailers.push(d);
      else if (v instanceof Fluxo && ehNome(t, 'ObjStm')) { v.num = num; v.ger = ger; caixas.push(v); }
    }
    for (const d of trailers.reverse()) this.juntarTrailer(d);
    this.prepararCifra(); // sem a chave, as caixas não abrem
    for (const v of caixas) {
      this.prontos.set(v.num, v);
      try { this.dentroDe(v.num, -1); } catch { continue; }
      for (const k of this.caixas.get(v.num).keys()) if (!novos.has(k)) this.tabela.set(k, { dentro: v.num });
    }
    if (!this.catalogo()) {
      const outros = [...this.tabela.keys()].filter((k) => this.tabela.get(k) && this.tabela.get(k).dentro !== undefined);
      for (const num of [...catalogos.reverse(), ...outros]) {
        const v = this.objeto(num);
        if (ehDic(v) && ehNome(v.get('Type'), 'Catalog')) { this.raizes.set('Root', new Ref(num, 0)); if (this.catalogo()) break; }
      }
    }
  }

  // --- as páginas -----------------------------------------------------------
  listarPaginas() {
    const paginas = [];
    const vistos = new Set();
    const andar = (v, herda, folha, fundo) => {
      if (paginas.length >= LIMITES.paginas || fundo > 60) return;
      if (v instanceof Ref) { if (vistos.has(v.num)) return; vistos.add(v.num); }
      const d = this.r(v);
      if (!ehDic(d)) return;
      const recursos = d.has('Resources') ? d.get('Resources') : herda;
      const caixa = d.get('CropBox') || d.get('MediaBox') || folha;
      const filhos = this.de(d, 'Kids');
      if (Array.isArray(filhos) && !ehNome(d.get('Type'), 'Page')) { for (const k of filhos) andar(k, recursos, caixa, fundo + 1); return; }
      paginas.push({ dic: d, recursos, caixa, num: v instanceof Ref ? v.num : 0 });
    };
    andar(this.catalogo().get('Pages'), undefined, undefined, 0);
    return paginas;
  }
}

// ---------------------------------------------------------------------------
// As letras de cada fonte
// ---------------------------------------------------------------------------
const deUtf16 = (s) => { let t = ''; for (let i = 0; i + 1 < s.length; i += 2) t += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1)); return t; };
const comoNumero = (s) => { let v = 0; for (let i = 0; i < s.length; i++) v = v * 256 + s.charCodeAt(i); return v; };

/** O mapa "código → letra" que vem na fonte (ToUnicode). */
function lerMapa(dados) {
  const mapa = new Map();
  const faixas = []; // as faixas compridas: [de, ate, texto]
  const larguras = new Set();
  const naFaixa = (s, k) => { const u = s.length - 1; return u < 0 ? '' : s.slice(0, u) + String.fromCharCode((s.charCodeAt(u) + k) & 0xffff); };
  let contas = 0;
  const l = new Leitor(dados);
  let pilha = [];
  for (let i = 0; i < 2000000; i++) {
    const v = l.valor(true);
    if (v === FIM) break;
    if (!(v instanceof Palavra)) { pilha.push(v); if (pilha.length > 400000) pilha = []; continue; }
    if (v.k === 'endcodespacerange') { for (let k = 0; k + 1 < pilha.length; k += 2) if (pilha[k] instanceof Texto) larguras.add(pilha[k].s.length); }
    else if (v.k === 'endbfchar') {
      for (let k = 0; k + 1 < pilha.length; k += 2) if (pilha[k] instanceof Texto && pilha[k + 1] instanceof Texto) mapa.set(comoNumero(pilha[k].s), deUtf16(pilha[k + 1].s));
    } else if (v.k === 'endbfrange') {
      for (let k = 0; k + 2 < pilha.length; k += 3) {
        const [de, ate, alvo] = [pilha[k], pilha[k + 1], pilha[k + 2]];
        if (!(de instanceof Texto) || !(ate instanceof Texto)) continue;
        const a = comoNumero(de.s);
        const z = Math.min(comoNumero(ate.s), a + 65535);
        if (Array.isArray(alvo)) { for (let c = a; c <= z && c - a < alvo.length; c++) if (alvo[c - a] instanceof Texto) mapa.set(c, deUtf16(alvo[c - a].s)); }
        else if (alvo instanceof Texto) {
          const s = deUtf16(alvo.s.slice(0, 64));
          if (z - a < 256 && (contas += z - a + 1) < 1000000) { for (let c = a; c <= z; c++) if (!mapa.has(c)) mapa.set(c, naFaixa(s, c - a)); } else if (faixas.length < 2000) faixas.push([a, z, s]);
        }
      }
    }
    pilha = [];
  }
  return {
    bytes: larguras.size === 1 ? [...larguras][0] : 0,
    vazio: !mapa.size && !faixas.length,
    letra(c) {
      let t = mapa.get(c);
      if (t === undefined && faixas.length) {
        const f = faixas.find(([a, z]) => c >= a && c <= z);
        t = f ? naFaixa(f[2], c - f[0]) : null;
        if (mapa.size < 200000) mapa.set(c, t); // (a mesma letra volta mil vezes na página)
      }
      return t === null ? undefined : t;
    },
  };
}

// as fontes que só servem para fórmulas (LaTeX, Word, LibreOffice, MathJax)
const DE_CONTAS = /^(?:CM(?:MI|SY|EX|BSY|MIB)|MS[AB]M|EU[FS]M|MT(?:MI|SY|EX)|LMMath|NewCMMath|MathJax_(?:Math|Size|AMS)|OpenSymbol|Euclid(?:Math|Extra|Symbol)|MT-?Extra)|Math(?:-?Regular|-?Italic)?$/i;
class Fonte {
  constructor(pdf, dic) {
    const tipo = pdf.de(dic, 'Subtype');
    this.composta = ehNome(tipo, 'Type0');
    const nomeDaFonte = pdf.de(dic, 'BaseFont');
    this.nome = nomeDaFonte instanceof Nome ? nomeDaFonte.n.replace(/^[A-Z]{6}\+/, '') : '';
    this.deContas = DE_CONTAS.test(this.nome);
    const uni = pdf.de(dic, 'ToUnicode');
    this.mapa = null;
    if (uni instanceof Fluxo) { const d = pdf.dados(uni); pdf.gastar(d.length); this.mapa = lerMapa(d); }
    if (this.mapa && this.mapa.vazio) this.mapa = null;
    this.escala = 0.001;
    this.larguras = new Map();
    this.padrao = 0;
    this.direto = false;
    this.tabela = null;
    const cod = pdf.de(dic, 'Encoding');
    if (this.composta) {
      const n = cod instanceof Nome ? cod.n : '';
      this.direto = /UCS2|UTF16/.test(n);
      this.bytes = (this.mapa && !/^Identity/.test(n) && this.mapa.bytes) || 2;
      const f = pdf.de(dic, 'DescendantFonts');
      const d = Array.isArray(f) ? pdf.r(f[0]) : null;
      const dw = pdf.de(d, 'DW');
      this.padrao = ehNumero(dw) ? dw : 1000;
      const w = pdf.de(d, 'W');
      if (Array.isArray(w)) {
        let contas = 0;
        for (let i = 0; i < w.length && contas < LIMITES.larguras;) {
          const a = pdf.r(w[i]);
          const b = pdf.r(w[i + 1]);
          contas++;
          if (Array.isArray(b)) { for (let k = 0; k < b.length && contas < LIMITES.larguras; k++, contas++) { const v = pdf.r(b[k]); if (ehNumero(v)) this.larguras.set(a + k, v); } i += 2; }
          else { const v = pdf.r(w[i + 2]); if (ehNumero(a) && ehNumero(b) && ehNumero(v)) for (let c = a; c <= b && contas < LIMITES.larguras; c++, contas++) this.larguras.set(c, v); i += 3; }
        }
      }
      return;
    }
    this.bytes = 1;
    const primeiro = pdf.de(dic, 'FirstChar');
    const w = pdf.de(dic, 'Widths');
    if (Array.isArray(w) && ehNumero(primeiro)) w.slice(0, 256).forEach((x, k) => { const v = pdf.r(x); if (ehNumero(v)) this.larguras.set(primeiro + k, v); });
    const desc = pdf.de(dic, 'FontDescriptor');
    const falta = pdf.de(desc, 'MissingWidth');
    this.padrao = ehNumero(falta) && falta > 0 ? falta : /Courier|Mono/i.test(this.nome) ? 600 : 500;
    if (ehNome(tipo, 'Type3')) { const m = pdf.de(dic, 'FontMatrix'); if (Array.isArray(m) && ehNumero(m[0]) && m[0]) this.escala = Math.abs(m[0]); }
    const simbolica = /^(Symbol|ZapfDingbats|Wingdings|Webdings)/i.test(this.nome);
    let base = cod instanceof Nome ? cod.n : '';
    if (ehDic(cod)) { const x = pdf.de(cod, 'BaseEncoding'); if (x instanceof Nome) base = x.n; }
    const programa = !this.mapa && !(base in CODIFICACOES) ? pdf.de(desc, 'FontFile') : null;
    let dela = null;
    if (programa instanceof Fluxo) { const d = pdf.dados(programa); pdf.gastar(d.length); dela = codificacaoDaFonte(d); }
    this.tabela = (dela || (simbolica ? (/^Symbol/i.test(this.nome) ? SIMBOLO : CODIFICACOES.vazia) : CODIFICACOES[base] || CODIFICACOES.WinAnsiEncoding)).slice();
    if (!dela && /^(Wingdings|ZapfDingbats|Webdings)/i.test(this.nome)) for (let i = 33; i < 256; i++) this.tabela[i] = '•';
    const dif = ehDic(cod) ? pdf.de(cod, 'Differences') : null;
    if (Array.isArray(dif)) {
      let c = 0;
      for (const x0 of dif.slice(0, 2000)) {
        const x = pdf.r(x0);
        if (ehNumero(x)) c = x;
        else if (x instanceof Nome) { if (c >= 0 && c < 256) { const t = nomeNaFonte(x.n, this.nome); if (t !== null) this.tabela[c] = t; else if (!this.mapa) this.tabela[c] = ''; } c++; }
      }
    }
  }

  letra(c) {
    if (this.mapa) { const t = this.mapa.letra(c); if (t !== undefined) return t; }
    if (this.direto) return String.fromCharCode(c);
    return this.tabela ? this.tabela[c] || '' : '';
  }

  largura(c) { const w = this.larguras.get(c); return (w === undefined ? this.padrao : w) * this.escala; }
}

// ---------------------------------------------------------------------------
// As instruções de uma página: o texto e onde ele fica
// ---------------------------------------------------------------------------
const vezes = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const IGUAL = Object.freeze([1, 0, 0, 1, 0, 0]);
const LIMPAR = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff\ufffe\uffff]/g; // eslint-disable-line no-control-regex -- tira os caracteres de controle e os invisíveis

const [NO_ALTO, EMBAIXO] = ['⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻', '₀₁₂₃₄₅₆₇₈₉₊₋₋'].map((s) => new Map(Array.from('0123456789+-−', (c, i) => [c, s[i]])));
/** O texto de um expoente ("²", "^(n+1)", o "o" de "nº") ou de um índice ("₂", "_i"), numa linha só. `antes`: o fim do que vem antes dele. */
function foraDaLinha(t, noAlto, antes = '') {
  if (noAlto && /^[oa]s?$/.test(t)) return t.replace('o', 'º').replace('a', 'ª');
  if (noAlto && t === 'TM') return '™';
  if (noAlto && /^(?:st|nd|rd|th)$/.test(t) && /\d$/.test(antes)) return t; // 5th
  const preco = noAlto && /^\d\d$/.test(t) ? /([$€£])\s?\d[\d.]*(,?)$/.exec(antes) : null; // os centavos de um folheto: "R$ 19" e, no alto, "99"
  if (preco) return `${preco[2] ? '' : ','}${t}`;
  const l = Array.from(t);
  const sinais = noAlto ? NO_ALTO : EMBAIXO;
  if (l.length <= 12 && l.every((c) => sinais.has(c))) return l.map((c) => sinais.get(c)).join('');
  if (l.length > 40 || !/[\p{L}\p{N}]/u.test(t)) return t; // uma nota, um asterisco, as aspas
  return `${noAlto ? '^' : '_'}${/^[\p{L}\p{N}]+$/u.test(t) ? t : `(${t})`}`;
}

/** Junta os pedaços de texto em linhas, pelas posições. */
class Folha {
  constructor() { this.saida = []; this.letras = 0; this.ult = null; this.cheia = false; this.fora = null; }

  /** Um pedaço: `x`,`y` onde começa; `x2`,`y2` onde termina; `tam`: a altura da letra; `dx`,`dy`: a direção da linha. */
  por(t, x, y, x2, y2, tam, dx, dy) {
    if (!t || this.cheia) return;
    const u = this.ult;
    if (u) {
      const vx = x - u.x2;
      const vy = y - u.y2;
      const adiante = vx * u.dx + vy * u.dy;
      const sobe = vy * u.dx - vx * u.dy;
      const reta = Math.abs(dx - u.dx) < 0.1 && Math.abs(dy - u.dy) < 0.1;
      const daqui = { t, x, y, x2, y2, tam, dx, dy };
      // o negrito de mentira: o mesmo texto desenhado de novo, quase no mesmo lugar
      if (reta && t === u.t && Math.abs(x - u.x) + Math.abs(y - u.y) < Math.min(tam, u.tam) * 0.12) return;
      // menor, encostado e mais alto ou mais baixo que a linha: um expoente, um índice, a chamada de uma nota (com menos da metade do
      // tamanho é o texto ao lado de uma letra enorme, e depois de um marcador é o item da lista)
      const linha = this.fora ? this.fora.tam : u.tam;
      const alto = (this.fora ? this.fora.alto : 0) + sobe;
      const noAlto = alto > linha * 0.18 && alto < linha * 0.75;
      if (reta && tam < linha * 0.87 && tam > linha * 0.45 && (noAlto || (alto < linha * -0.08 && alto > linha * -0.45)) && adiante > -linha && adiante < linha * 0.7 && t.trim() && !/[•▪●○■□◦‣]\s*$/.test(u.t)) {
        if (this.fora && this.fora.noAlto !== noAlto) this.voltar();
        if (!this.fora) this.fora = { tam: linha, noAlto, ini: this.saida.length };
        this.fora.alto = alto;
        this.escrever(t);
        this.ult = daqui;
        return;
      }
      const vinhaDeFora = this.fora !== null;
      if (vinhaDeFora) this.voltar();
      const fora = vinhaDeFora ? Math.abs(alto) : Math.abs(sobe);
      const ref = Math.max(1e-6, Math.min(tam, vinhaDeFora ? linha : u.tam) || tam);
      // a nota começa pelo número dela, menor e no alto: "¹ Lei 8.245"
      const depoisDoNumero = !vinhaDeFora && u.tam < tam * 0.87 && sobe < tam * -0.18 && sobe > tam * -0.75 && adiante > -tam * 0.3 && adiante < tam;
      if (depoisDoNumero && reta && /^\d{1,3}$/.test(u.t)) this.saida[this.saida.length - 1] = foraDaLinha(u.t, true);
      const maior = Math.max(tam, vinhaDeFora ? linha : u.tam); // (na mesma linha de uma tabela, a letra menor fica no meio da altura)
      const mesmaLinha = reta && (fora < Math.max(ref * 0.45, Math.min(maior * 0.35, ref * 0.7)) || depoisDoNumero);
      const colado = /\s$/.test(u.t) || /^\s/.test(t);
      if (mesmaLinha && adiante > -ref * 1.2) {
        if (adiante > ref * 1.6) this.escrever(colado ? '  ' : '   ');
        else if (adiante > ref * 0.16 && !colado) this.escrever(' ');
      } else this.escrever(fora > Math.max(tam, u.tam) * 1.75 ? '\n\n' : '\n');
    }
    this.escrever(t);
    this.ult = { t, x, y, x2, y2, tam, dx, dy };
  }

  /** O expoente (ou o índice) acabou: o que foi escrito nele vira uma marca só. */
  voltar() {
    const { ini, noAlto } = this.fora;
    this.fora = null;
    const t = this.saida.splice(ini).join('').trim();
    if (t) this.saida.push(foraDaLinha(t, noAlto, this.saida.slice(-6).join('').slice(-24)));
  }

  escrever(t) {
    this.letras += t.length;
    if (this.letras > LIMITES.letrasDaPagina) { this.cheia = true; return; }
    this.saida.push(t);
  }

  texto() {
    if (this.fora) this.voltar();
    // (o LaTeX risca o sinal antes de desenhá-lo: o risco vai para depois, e "̸=" vira "≠")
    return semEspacoNoFim(semPilhaDeAcentos(this.saida.join('').replace(/\u0338\s?([^\s\u0338])/g, '$1\u0338')).normalize('NFC').replace(/[\ufb00-\ufb06]/g, (c) => ['ff', 'fi', 'fl', 'ffi', 'ffl', 'st', 'st'][c.charCodeAt(0) - 0xfb00])
      .replace(/[\u{1d400}-\u{1d7ff}]/gu, (c) => c.normalize('NFKC')).replace(/\u00a0/g, ' ').replace(LIMPAR, '')).replace(/\n{3,}/g, '\n\n').trim();
  }
}

class Desenho {
  constructor(pdf) { this.pdf = pdf; this.fontes = new Map(); this.folha = new Folha(); this.passos = 0; this.bytes = 0; this.imagens = 0; this.coberto = 0; this.mudas = 0; this.contas = 0; }

  /** Uma imagem desenhada: ela ocupa o quadrado de 1 por 1 da posição de agora. */
  imagem(m) { this.imagens++; this.coberto += Math.abs(m[0] * m[3] - m[1] * m[2]) || 0; }

  fonte(recursos, n) {
    const f = this.pdf.de(recursos, 'Font');
    const alvo = ehDic(f) ? f.get(n) : undefined;
    const chave = alvo instanceof Ref ? alvo.num : alvo;
    if (!alvo) return null;
    let x = this.fontes.get(chave);
    if (x === undefined) {
      const d = this.pdf.r(alvo);
      try { x = ehDic(d) ? new Fonte(this.pdf, d) : null; } catch { x = null; }
      this.fontes.set(chave, x);
    }
    return x;
  }

  rodar(dados, recursos, ctm, fundo) {
    const { pdf, folha } = this;
    this.bytes += dados.length;
    const l = new Leitor(dados);
    let e = { ctm, fonte: null, tam: 0, tc: 0, tw: 0, th: 1, tl: 0, ts: 0 };
    const guardados = [];
    let tm = IGUAL;
    let tlm = IGUAL;
    let o = [];
    const marcas = []; // conteúdo marcado, um dentro do outro
    let marca = null; // o de fora que diz qual é o texto certo (ActualText)
    const num = (i) => (ehNumero(o[i]) ? o[i] : 0);
    const mostrar = (s) => {
      const f = e.fonte;
      if (!f || !s) return;
      const m = vezes([e.tam * e.th, 0, 0, e.tam, 0, e.ts], vezes(tm, e.ctm));
      const tamX = Math.hypot(m[0], m[1]) || 1e-6;
      const tam = Math.hypot(m[2], m[3]) || tamX;
      const [dx, dy] = [m[0] / tamX, m[1] / tamX];
      let t = '';
      let anda = 0;
      let iniX = 0;
      let comecou = false;
      for (let i = 0; i + f.bytes <= s.length; i += f.bytes) {
        const c = f.bytes === 1 ? s.charCodeAt(i) : f.bytes === 2 ? (s.charCodeAt(i) << 8) | s.charCodeAt(i + 1) : comoNumero(s.slice(i, i + f.bytes));
        const letra = f.letra(c);
        if (!letra) this.mudas++;
        if (f.deContas) this.contas++;
        if (!comecou && letra && letra !== ' ') { comecou = true; iniX = anda; }
        t += letra;
        anda += f.largura(c) * e.tam + e.tc + (f.bytes === 1 && c === 32 ? e.tw : 0);
      }
      const escala = e.tam ? 1 / e.tam : 0;
      const xy = (a) => [m[4] + a * escala * m[0], m[5] + a * escala * m[1]];
      if (marca) { t = marca.feito ? '' : textoDoPdf(marca.s.slice(0, 20000)); marca.feito = true; }
      const [x, y] = xy(comecou && /^ /.test(t) ? iniX : 0);
      const [x2, y2] = xy(anda);
      const util = comecou && /^ /.test(t) ? t.replace(/^ +/, '') : t;
      if (util.trim() || (t && !comecou && folha.ult)) folha.por(comecou || marca ? util : ' ', x, y, x2, y2, tam, dx, dy);
      tm = vezes([1, 0, 0, 1, anda * e.th, 0], tm);
    };
    const linhaNova = (x, y) => { tlm = vezes([1, 0, 0, 1, x, y], tlm); tm = tlm; };
    for (;;) {
      if (++this.passos > LIMITES.passos || folha.cheia) return;
      const v = l.valor(true);
      if (v === FIM) return;
      if (!(v instanceof Palavra)) { o.push(v); if (o.length > 512) o = o.slice(-64); continue; }
      switch (v.k) {
        case 'q': if (guardados.length < 512) guardados.push({ ...e }); break;
        case 'Q': if (guardados.length) e = guardados.pop(); break;
        case 'cm': if (o.length >= 6) e.ctm = vezes(o.slice(-6).map((x) => (ehNumero(x) ? x : 0)), e.ctm); break;
        case 'BT': tm = IGUAL; tlm = IGUAL; break;
        case 'Tf': e.fonte = o[0] instanceof Nome ? this.fonte(recursos, o[0].n) : null; e.tam = num(1); break;
        case 'Tc': e.tc = num(0); break;
        case 'Tw': e.tw = num(0); break;
        case 'Tz': e.th = (num(0) || 100) / 100; break;
        case 'TL': e.tl = num(0); break;
        case 'Ts': e.ts = num(0); break;
        case 'Td': linhaNova(num(0), num(1)); break;
        case 'TD': e.tl = -num(1); linhaNova(num(0), num(1)); break;
        case 'Tm': if (o.length >= 6) { tlm = o.slice(-6).map((x) => (ehNumero(x) ? x : 0)); tm = tlm; } break;
        case 'T*': linhaNova(0, -e.tl); break;
        case 'Tj': if (o[o.length - 1] instanceof Texto) mostrar(o[o.length - 1].s); break;
        case "'": linhaNova(0, -e.tl); if (o[o.length - 1] instanceof Texto) mostrar(o[o.length - 1].s); break;
        case '"': e.tw = num(0); e.tc = num(1); linhaNova(0, -e.tl); if (o[2] instanceof Texto) mostrar(o[2].s); break;
        case 'TJ':
          if (Array.isArray(o[o.length - 1])) {
            for (const x of o[o.length - 1]) {
              if (x instanceof Texto) mostrar(x.s);
              else if (ehNumero(x)) tm = vezes([1, 0, 0, 1, (-x / 1000) * e.tam * e.th, 0], tm);
            }
          }
          break;
        case 'BMC': marcas.push(null); break;
        case 'BDC': {
          let d = o[1];
          if (d instanceof Nome) d = pdf.de(pdf.de(recursos, 'Properties'), d.n);
          const a = ehDic(d) ? pdf.de(d, 'ActualText') : null;
          marcas.push(a instanceof Texto && !marca ? (marca = { s: a.s, feito: false }) : null);
          break;
        }
        case 'EMC': if (marcas.pop() === marca) marca = null; break;
        case 'Do': {
          const x = o[0] instanceof Nome ? pdf.de(pdf.de(recursos, 'XObject'), o[0].n) : null;
          if (!(x instanceof Fluxo)) break;
          if (ehNome(pdf.de(x.dic, 'Subtype'), 'Image')) { this.imagem(e.ctm); break; }
          if (!ehNome(pdf.de(x.dic, 'Subtype'), 'Form') || fundo >= LIMITES.formas || this.bytes > LIMITES.desenho) break;
          const m = pdf.de(x.dic, 'Matrix');
          const nova = Array.isArray(m) && m.length >= 6 ? vezes(m.slice(0, 6).map((y) => { const k = pdf.r(y); return ehNumero(k) ? k : 0; }), e.ctm) : e.ctm;
          const r = pdf.de(x.dic, 'Resources');
          this.rodar(pdf.dados(x), ehDic(r) ? r : recursos, nova, fundo + 1);
          break;
        }
        case 'BI': { // uma imagem no meio das instruções: pula até o "EI"
          this.imagem(e.ctm);
          let p = dados.indexOf('ID', l.p);
          if (p < 0) return;
          for (p = dados.indexOf('EI', p + 3); p >= 0; p = dados.indexOf('EI', p + 2)) {
            if (BRANCO[dados[p - 1]] && (p + 2 >= dados.length || BRANCO[dados[p + 2]])) break;
          }
          if (p < 0) return;
          l.p = p + 2;
          break;
        }
        default:
      }
      if (o.length) o = [];
    }
  }
}

/** A área da folha, em pontos quadrados (sem ela no arquivo, a de uma A4). */
function areaDaFolha(pdf, caixa) {
  const c = pdf.r(caixa);
  const [x, y, x2, y2] = Array.isArray(c) ? c.slice(0, 4).map((v) => pdf.r(v)) : [];
  const a = [x, y, x2, y2].every(ehNumero) ? Math.abs((x2 - x) * (y2 - y)) : 0;
  return a > 0 && Number.isFinite(a) ? a : 595 * 842;
}

/** Um texto do próprio PDF (o título, o nome de um campo): UTF-16 ou UTF-8 com a marca, senão uma letra por byte. */
function textoDoPdf(s) {
  let t;
  if (s.startsWith('\u00fe\u00ff')) t = deUtf16(s.slice(2));
  else if (s.startsWith('\u00ff\u00fe')) t = Buffer.from(s.slice(2), 'latin1').toString('utf16le');
  else if (s.startsWith('\u00ef\u00bb\u00bf')) t = Buffer.from(s.slice(3), 'latin1').toString('utf8');
  else { t = ''; for (let i = 0; i < s.length; i++) t += s.charCodeAt(i) < 128 ? s[i] : CODIFICACOES.WinAnsiEncoding[s.charCodeAt(i)] || s[i]; }
  return t.replace(LIMPAR, '');
}

const MAX_VALOR = 8000; // de um campo (duas posições por letra, em UTF-16)
/** Os campos preenchidos de uma página (um formulário do governo, um contrato): "nome: valor". */
function camposDaPagina(pdf, pagina) {
  const notas = pdf.de(pagina.dic, 'Annots');
  if (!Array.isArray(notas)) return [];
  const campos = [];
  for (const n0 of notas.slice(0, 2000)) {
    const n = pdf.r(n0);
    if (!ehDic(n) || !ehNome(pdf.de(n, 'Subtype'), 'Widget')) continue;
    let nomeDele = '';
    let valor;
    let tipo;
    for (let d = n, i = 0; ehDic(d) && i < 12; d = pdf.de(d, 'Parent'), i++) {
      const t = pdf.de(d, 'T');
      if (t instanceof Texto) nomeDele = `${textoDoPdf(t.s.slice(0, 500))}${nomeDele ? '.' : ''}${nomeDele}`;
      if (valor === undefined && d.has('V')) valor = pdf.de(d, 'V');
      if (tipo === undefined && d.has('FT')) tipo = pdf.de(d, 'FT');
    }
    let t = '';
    if (ehNome(tipo, 'Btn')) { const as = pdf.de(n, 'AS'); if (as instanceof Nome && as.n !== 'Off') t = 'marcado'; }
    else if (valor instanceof Texto) t = textoDoPdf(valor.s.slice(0, MAX_VALOR));
    else if (valor instanceof Fluxo) t = textoDoPdf(pdf.dados(valor).toString('latin1', 0, MAX_VALOR));
    else if (Array.isArray(valor)) t = valor.slice(0, 200).map((x) => pdf.r(x)).filter((x) => x instanceof Texto).map((x) => textoDoPdf(x.s.slice(0, 500))).join(', ');
    t = t.replace(/\s+/g, ' ').trim();
    if (t) campos.push(`${nomeDele.replace(/\s+/g, ' ').trim().slice(0, 120) || 'campo'}: ${t.slice(0, 2000)}`);
  }
  return campos;
}

/**
 * Abre um PDF que está na memória. Erros com `codigo`: 'nao-e' (não é um PDF), 'senha' (precisa de uma), 'senha-errada', 'protegido'
 * (uma proteção que não se abre com senha), 'estragado', 'grande'. @returns {{ total: number, titulo: string, trancado: boolean, pagina(n: number): { texto: string, imagens: number, cobre: number, mudas: number, contas: number } }}
 * `trancado`: só abre com a senha da pessoa; `cobre`: quanto da folha as imagens ocupam, de 0 a 1; `mudas`: as letras que não se deixam
 * ler; `contas`: as que estão numa fonte de fórmulas
 */
function abrirPdf(bytes, { senha = '' } = {}) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.subarray(0, 1024).indexOf('%PDF-') < 0) throw erro('nao-e', 'isto não é um PDF');
  const pdf = new Pdf(b, senha);
  let paginas;
  try {
    pdf.abrir();
    paginas = pdf.listarPaginas();
    if (!paginas.length && !pdf.varrido) { pdf.varrer(); paginas = pdf.catalogo() ? pdf.listarPaginas() : []; }
  } catch (e) {
    if (e && e.codigo) throw e;
    throw erro('estragado', 'não consegui ler este PDF (o arquivo está cortado ou estragado)');
  }
  if (!paginas.length) throw erro('estragado', 'este PDF não tem nenhuma página que eu consiga ler');
  const info = pdf.r(pdf.raizes.get('Info'));
  const t = pdf.de(info, 'Title');
  const fontes = new Map(); // de uma página para a outra
  return {
    total: paginas.length,
    trancado: pdf.trancado,
    titulo: t instanceof Texto ? textoDoPdf(t.s.slice(0, 2000)).replace(/\s+/g, ' ').trim().slice(0, 200) : '',
    /** O texto da página `n` (a primeira é a 1). */
    pagina(n) {
      const p = paginas[n - 1];
      if (!p) return { texto: '', imagens: 0, cobre: 0, mudas: 0, contas: 0 };
      const d = new Desenho(pdf);
      d.fontes = fontes;
      let campos = [];
      try {
        const c = pdf.de(p.dic, 'Contents');
        const partes = (Array.isArray(c) ? c.map((x) => pdf.r(x)) : [c]).filter((x) => x instanceof Fluxo);
        const pedacos = [];
        for (let i = 0, cabe = LIMITES.fluxo; i < partes.length && cabe > 0; i++) { const x = pdf.dados(partes[i]); cabe -= x.length; pedacos.push(x, Buffer.from('\n')); }
        const dados = pedacos.length === 2 ? pedacos[0] : Buffer.concat(pedacos);
        const giro = pdf.de(p.dic, 'Rotate');
        const inicio = { 90: [0, -1, 1, 0, 0, 0], 180: [-1, 0, 0, -1, 0, 0], 270: [0, 1, -1, 0, 0, 0] }[((ehNumero(giro) ? giro : 0) % 360 + 360) % 360] || IGUAL;
        d.rodar(dados, pdf.r(p.recursos), inicio, 0);
      } catch (e) { if (e && e.codigo === 'grande') throw e; /* fica com o que já saiu */ }
      try { campos = camposDaPagina(pdf, p); } catch { /* sem os campos */ }
      const texto = d.folha.texto();
      return { texto: campos.length ? `${texto}${texto ? '\n\n' : ''}Campos preenchidos:\n${campos.map((x) => `- ${x}`).join('\n')}` : texto, imagens: d.imagens, cobre: Math.min(1, d.coberto / areaDaFolha(pdf, p.caixa)), mudas: d.mudas, contas: d.contas };
    },
  };
}

module.exports = { abrirPdf, LIMITES };
