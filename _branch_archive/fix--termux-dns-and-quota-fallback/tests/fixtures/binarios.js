'use strict';
// v0.57.0: montadores de arquivos binários para os testes da engenharia reversa (src/reversa). Cada um segue a
// especificação do formato, escrito aqui de novo (não usa o código de src/reversa): ZIP (com o bloco de assinatura do
// APK), o XML binário do Android (AXML), DEX, PE (Windows) e ELF. Os certificados são de teste: só a parte pública,
// gerada uma vez com o openssl (a chave foi descartada).
const zlib = require('zlib');
const { crc32 } = require('../../src/crc32');

const CERT_DEBUG = Buffer.from('MIIBxjCCAWugAwIBAgIUMtt9wIgfvq4gvHgJXfaX0eT4dpQwCgYIKoZIzj0EAwIwNzELMAkGA1UEBhMCVVMxEDAOBgNVBAoMB0FuZHJvaWQxFjAUBgNVBAMMDUFuZHJvaWQgRGVidWcwIBcNMjYxMTExMTQzNTI2WhgPMjA1NjExMDMxNDM1MjZaMDcxCzAJBgNVBAYTAlVTMRAwDgYDVQQKDAdBbmRyb2lkMRYwFAYDVQQDDA1BbmRyb2lkIERlYnVnMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE/pmTj1VAmo/Y5L9EjsxO2TB1qjE1LH7Wx5Wl5//1A2jMSnHlkCiYy05ex73Fhq0v00AIdpSCztrztb1fcoIEgKNTMFEwHQYDVR0OBBYEFNV/JSB5X+k2DXomXxolOgrxmdQkMB8GA1UdIwQYMBaAFNV/JSB5X+k2DXomXxolOgrxmdQkMA8GA1UdEwEB/wQFMAMBAf8wCgYIKoZIzj0EAwIDSQAwRgIhANYK8H8FQBL/ZvOAzyCzpCf6c4XnQjtjaVbPt1hGg4KWAiEA1CgC2nbOafisMwe6xMtJn3YAnSv9z3vKRBvrbshSjnc=', 'base64');
const CERT_LOJA = Buffer.from('MIIB0DCCAXWgAwIBAgIUZenlmJ8gLzEbSZ4bx0UrivrjjtswCgYIKoZIzj0EAwIwPDELMAkGA1UEBhMCQlIxFjAUBgNVBAoMDUxvamEgZGUgVGVzdGUxFTATBgNVBAMMDEFwcCBkZSBUZXN0ZTAgFw0yNjExMTExNDM1MjZaGA8yMDU2MTEwMzE0MzUyNlowPDELMAkGA1UEBhMCQlIxFjAUBgNVBAoMDUxvamEgZGUgVGVzdGUxFTATBgNVBAMMDEFwcCBkZSBUZXN0ZTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABA6ZLm3gXDUTsYd9U2YPWeeZOBoXJMqS0LgXkahBsQKUE9AA8yYz6k8mzLwIUEYTz729l5CKlmPgsybIbZfRlUujUzBRMB0GA1UdDgQWBBQUoWgOcaiqRoqBhqqxkNFqdxeBnjAfBgNVHSMEGDAWgBQUoWgOcaiqRoqBhqqxkNFqdxeBnjAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0kAMEYCIQC+ChYVwq/DsqXYldKUdHu+FkdlTmbhu2rBtPpzq+4vzAIhAIKTchjT90R+nmgkuvgdPLLwpMYqYuy9AhQu33PvKRu4', 'base64');
const SHA_DEBUG = 'c2c0c1f34d74839982e82384cdad1f561b9b69fff881dc51a88be54faabbace7';
const SHA_LOJA = '91f3673c2b11643760aa3c02a38245695010ca83be82f5d8f7190222c7f9ae1f';

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const ate4 = (b) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);
/** Um trecho com o tamanho na frente (4 bytes), como no bloco de assinatura do APK. */
const comTamanho = (b) => Buffer.concat([u32(b.length), b]);

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------
/**
 * @param {Array<{nome: string, dados: Buffer|string, guardar?: boolean, cifrado?: boolean, metodo?: number, crcErrado?: boolean}>} entradas
 * @param {{ bloco?: Buffer, comentario?: string }} o `bloco`: bytes postos logo antes do diretório central
 */
function zip(entradas, { bloco = null, comentario = '' } = {}) {
  const locais = [];
  const centrais = [];
  let pos = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, 'utf8');
    const dados = Buffer.isBuffer(e.dados) ? e.dados : Buffer.from(String(e.dados ?? ''), 'utf8');
    const metodo = e.metodo ?? (e.guardar ? 0 : 8);
    const corpo = metodo === 8 ? zlib.deflateRawSync(dados) : dados;
    const flags = 0x800 | (e.cifrado ? 1 : 0);
    const crc = e.crcErrado ? 0x12345678 : crc32(dados);
    const comum = Buffer.concat([u16(20), u16(flags), u16(metodo), u16(0), u16(0x5821), u32(crc), u32(corpo.length), u32(dados.length), u16(nome.length), u16(0)]);
    const local = Buffer.concat([u32(0x04034b50), comum, nome, corpo]);
    centrais.push(Buffer.concat([u32(0x02014b50), u16(20), comum, u16(0), u16(0), u16(0), u32(0), u32(pos), nome]));
    locais.push(local);
    pos += local.length;
  }
  const antes = Buffer.concat([...locais, ...(bloco ? [bloco] : [])]);
  const dir = Buffer.concat(centrais);
  const com = Buffer.from(comentario, 'latin1');
  const fim = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entradas.length), u16(entradas.length), u32(dir.length), u32(antes.length), u16(com.length), com]);
  return Buffer.concat([antes, dir, fim]);
}

/** O bloco de assinatura do APK: [tamanho][pares id-valor][tamanho]["APK Sig Block 42"]. */
function blocoDeAssinatura(pares) {
  const corpo = Buffer.concat(pares.map(([id, valor]) => Buffer.concat([u64(valor.length + 4), u32(id), valor])));
  const tam = u64(corpo.length + 24);
  return Buffer.concat([tam, corpo, tam, Buffer.from('APK Sig Block 42', 'latin1')]);
}
/** O valor do esquema v2/v3: um signatário, com os certificados dados. */
function signatario(certificados) {
  const resumos = comTamanho(Buffer.concat([comTamanho(Buffer.concat([u32(0x0103), comTamanho(Buffer.alloc(32, 7))]))]));
  const certs = comTamanho(Buffer.concat(certificados.map(comTamanho)));
  const assinados = Buffer.concat([resumos, certs, comTamanho(Buffer.alloc(0))]);
  const s = Buffer.concat([comTamanho(assinados), comTamanho(Buffer.alloc(0)), comTamanho(Buffer.alloc(0))]);
  return comTamanho(comTamanho(s));
}

// ---------------------------------------------------------------------------
// O XML binário do Android
// ---------------------------------------------------------------------------
const IDS = {
  name: 0x01010003, label: 0x01010001, permission: 0x01010006, debuggable: 0x0101000f, exported: 0x01010010, authorities: 0x01010018,
  scheme: 0x01010027, host: 0x01010028, pathPrefix: 0x0101002b, minSdkVersion: 0x0101020c, versionCode: 0x0101021b, versionName: 0x0101021c,
  targetSdkVersion: 0x01010270, allowBackup: 0x01010280, usesCleartextTraffic: 0x010104ec, compileSdkVersion: 0x01010572,
};
const NS_ANDROID = 'http://schemas.android.com/apk/res/android';

/**
 * @param {{nome: string, atributos?: object, filhos?: Array}} raiz os atributos com nome em IDS são "android:"; o resto
 *   (como "package") vai sem número. Valor: texto, número, true/false ou { ref: 0x7f... }.
 * @param {{ utf8?: boolean, semNomes?: boolean }} o `semNomes`: os nomes dos atributos "android:" vão vazios (só o número)
 */
function axml(raiz, { utf8 = false, semNomes = false } = {}) {
  // os atributos com número vêm primeiro no pool, na mesma ordem do mapa de recursos
  const comId = [];
  const visitar = (e, fn) => { fn(e); for (const f of e.filhos || []) visitar(f, fn); };
  visitar(raiz, (e) => { for (const n of Object.keys(e.atributos || {})) if (IDS[n] && !comId.includes(n)) comId.push(n); });
  const pool = comId.map((n) => (semNomes ? '' : n));
  const indice = (s) => { let i = pool.indexOf(s, comId.length); if (i < 0) { pool.push(s); i = pool.length - 1; } return i; };
  const iNs = indice(NS_ANDROID);
  const iPrefixo = indice('android');

  const corpo = [];
  const cab = (tipo, tamCorpo) => Buffer.concat([u16(tipo), u16(16), u32(16 + tamCorpo), u32(1), u32(0xffffffff)]);
  corpo.push(Buffer.concat([cab(0x0100, 8), u32(iPrefixo), u32(iNs)]));
  const escrever = (e) => {
    const attrs = Object.entries(e.atributos || {}).map(([n, v]) => {
      const doAndroid = Boolean(IDS[n]);
      const iNome = doAndroid ? comId.indexOf(n) : indice(n);
      let bruto = 0xffffffff;
      let tipo;
      let dado;
      if (typeof v === 'string') { tipo = 0x03; dado = indice(v); bruto = dado; }
      else if (typeof v === 'boolean') { tipo = 0x12; dado = v ? 0xffffffff : 0; }
      else if (typeof v === 'number') { tipo = 0x10; dado = v >>> 0; }
      else { tipo = 0x01; dado = v.ref; }
      return Buffer.concat([u32(doAndroid ? iNs : 0xffffffff), u32(iNome), u32(bruto), u16(8), Buffer.from([0, tipo]), u32(dado)]);
    });
    const dentro = Buffer.concat([u32(0xffffffff), u32(indice(e.nome)), u16(0x14), u16(0x14), u16(attrs.length), u16(0), u16(0), u16(0), ...attrs]);
    corpo.push(Buffer.concat([cab(0x0102, dentro.length), dentro]));
    for (const f of e.filhos || []) escrever(f);
    corpo.push(Buffer.concat([cab(0x0103, 8), u32(0xffffffff), u32(indice(e.nome))]));
  };
  escrever(raiz);
  corpo.push(Buffer.concat([cab(0x0101, 8), u32(iPrefixo), u32(iNs)]));

  // o pool de textos (só agora, com todos os textos conhecidos)
  const textos = pool.map((s) => {
    if (utf8) {
      const b = Buffer.from(s, 'utf8');
      const tam = (n) => (n < 0x80 ? Buffer.from([n]) : Buffer.from([0x80 | (n >> 8), n & 0xff]));
      return Buffer.concat([tam(s.length), tam(b.length), b, Buffer.from([0])]);
    }
    return Buffer.concat([u16(s.length), Buffer.from(s, 'utf16le'), u16(0)]);
  });
  const posicoes = [];
  let p = 0;
  for (const t of textos) { posicoes.push(u32(p)); p += t.length; }
  const dados = ate4(Buffer.concat(textos));
  const inicio = 28 + pool.length * 4;
  const chunkPool = Buffer.concat([u16(0x0001), u16(28), u32(inicio + dados.length), u32(pool.length), u32(0), u32(utf8 ? 0x100 : 0), u32(inicio), u32(0), ...posicoes, dados]);
  const mapa = Buffer.concat([u16(0x0180), u16(8), u32(8 + comId.length * 4), ...comId.map((n) => u32(IDS[n]))]);
  const tudo = Buffer.concat([chunkPool, mapa, ...corpo]);
  return Buffer.concat([u16(0x0003), u16(8), u32(8 + tudo.length), tudo]);
}

// ---------------------------------------------------------------------------
// DEX
// ---------------------------------------------------------------------------
function uleb(n) {
  const bytes = [];
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; bytes.push(b); } while (n);
  return Buffer.from(bytes);
}
/**
 * @param {{ classes?: string[], metodos?: Array<[string, string]>, textos?: string[] }} o
 *   classes: descritores ("Lcom/x/Y;"); metodos: [descritor da classe, nome]; textos: textos soltos (endereços...)
 */
function dex({ classes = [], metodos = [], textos = [] } = {}) {
  const tipos = [...new Set([...classes, ...metodos.map((m) => m[0])])];
  const todos = [...new Set([...tipos, ...metodos.map((m) => m[1]), ...textos])];
  const iTexto = (s) => todos.indexOf(s);
  const tamCab = 0x70;
  const posTextos = tamCab;
  const posTipos = posTextos + todos.length * 4;
  const posMetodos = posTipos + tipos.length * 4;
  const posClasses = posMetodos + metodos.length * 8;
  const posDados = posClasses + classes.length * 32;
  const itens = todos.map((s) => Buffer.concat([uleb(s.length), Buffer.from(s, 'utf8'), Buffer.from([0])]));
  const idsTextos = [];
  let p = posDados;
  for (const it of itens) { idsTextos.push(u32(p)); p += it.length; }
  const cab = Buffer.alloc(tamCab);
  cab.write('dex\n035\0', 0, 'latin1');
  cab.writeUInt32LE(p, 0x20);
  cab.writeUInt32LE(tamCab, 0x24);
  cab.writeUInt32LE(0x12345678, 0x28);
  cab.writeUInt32LE(todos.length, 0x38); cab.writeUInt32LE(posTextos, 0x3c);
  cab.writeUInt32LE(tipos.length, 0x40); cab.writeUInt32LE(posTipos, 0x44);
  cab.writeUInt32LE(metodos.length, 0x58); cab.writeUInt32LE(posMetodos, 0x5c);
  cab.writeUInt32LE(classes.length, 0x60); cab.writeUInt32LE(posClasses, 0x64);
  cab.writeUInt32LE(p - posDados, 0x68); cab.writeUInt32LE(posDados, 0x6c);
  return Buffer.concat([
    cab, ...idsTextos, ...tipos.map((t) => u32(iTexto(t))),
    ...metodos.map(([c, n]) => Buffer.concat([u16(tipos.indexOf(c)), u16(0), u32(iTexto(n))])),
    ...classes.map((c) => { const b = Buffer.alloc(32); b.writeUInt32LE(tipos.indexOf(c), 0); b.writeUInt32LE(0xffffffff, 8); return b; }),
    ...itens,
  ]);
}

// ---------------------------------------------------------------------------
// PE (um programa do Windows de 64 bits, pequeno)
// ---------------------------------------------------------------------------
/**
 * @param {{ dlls?: Array<[string, string[]]>, pdb?: string, secaoDeCodigo?: string, codigo?: Buffer, dll?: boolean, sobra?: Buffer, dllCar?: number, carimbo?: number }} o
 *   dlls: [nome, funções]; uma função "#12" é importada pelo número
 */
function pe({ dlls = [['KERNEL32.dll', ['ExitProcess', 'CreateProcessW']]], pdb = '', secaoDeCodigo = '.text', codigo = Buffer.alloc(0x200, 0x90), dll = false, sobra = null, dllCar = 0x8160, carimbo = 1700000000 } = {}) {
  const BASE_RDATA = 0x2000;
  // .rdata: tabela de importação, listas de busca, nomes, e a parte de depuração (o caminho do .pdb)
  const rdata = Buffer.alloc(0x600);
  let livre = 20 * (dlls.length + 1);
  const por = (buf) => { const onde = livre; buf.copy(rdata, onde); livre += buf.length + (buf.length % 2); return BASE_RDATA + onde; };
  dlls.forEach(([nome, funcoes], i) => {
    const lista = Buffer.alloc(8 * (funcoes.length + 1));
    const rvaLista = por(lista);
    funcoes.forEach((f, k) => {
      if (f.startsWith('#')) { lista.writeUInt32LE(Number(f.slice(1)), k * 8); lista.writeUInt32LE(0x80000000, k * 8 + 4); } else lista.writeUInt32LE(por(Buffer.concat([u16(k), Buffer.from(`${f}\0`, 'latin1')])), k * 8);
    });
    lista.copy(rdata, rvaLista - BASE_RDATA);
    const rvaNome = por(Buffer.from(`${nome}\0`, 'latin1'));
    rdata.writeUInt32LE(rvaLista, i * 20);
    rdata.writeUInt32LE(rvaNome, i * 20 + 12);
    rdata.writeUInt32LE(rvaLista, i * 20 + 16);
  });
  let rvaDepuracao = 0;
  if (pdb) {
    const registro = Buffer.concat([Buffer.from('RSDS', 'latin1'), Buffer.alloc(16, 0xab), u32(1), Buffer.from(`${pdb}\0`, 'latin1')]);
    const rvaRegistro = por(registro);
    const entrada = Buffer.alloc(28);
    entrada.writeUInt32LE(2, 12); // CodeView
    entrada.writeUInt32LE(registro.length, 16);
    entrada.writeUInt32LE(rvaRegistro, 20);
    entrada.writeUInt32LE(0x400 + (rvaRegistro - BASE_RDATA), 24); // posição no arquivo
    rvaDepuracao = por(entrada);
  }
  const dos = Buffer.alloc(64);
  dos.write('MZ', 0, 'latin1');
  dos.writeUInt32LE(64, 0x3c);
  const coff = Buffer.concat([Buffer.from('PE\0\0', 'latin1'), u16(0x8664), u16(2), u32(carimbo), u32(0), u32(0), u16(240), u16(dll ? 0x2022 : 0x0022)]);
  const op = Buffer.alloc(240);
  op.writeUInt16LE(0x20b, 0);
  op.writeUInt32LE(0x1000, 16); // ponto de entrada
  op.writeBigUInt64LE(0x140000000n, 24);
  op.writeUInt32LE(0x1000, 32); op.writeUInt32LE(0x200, 36);
  op.writeUInt32LE(0x3000, 56); op.writeUInt32LE(0x200, 60); // tamanho da imagem e dos cabeçalhos
  op.writeUInt16LE(3, 68); op.writeUInt16LE(dllCar, 70);
  op.writeUInt32LE(16, 108);
  op.writeUInt32LE(BASE_RDATA, 112 + 8); op.writeUInt32LE(20 * (dlls.length + 1), 112 + 12); // importação
  if (rvaDepuracao) { op.writeUInt32LE(rvaDepuracao, 112 + 6 * 8); op.writeUInt32LE(28, 112 + 6 * 8 + 4); }
  const secao = (nome, tamVirtual, rva, tam, pos, car) => { const b = Buffer.alloc(40); b.write(nome, 0, 'latin1'); b.writeUInt32LE(tamVirtual, 8); b.writeUInt32LE(rva, 12); b.writeUInt32LE(tam, 16); b.writeUInt32LE(pos, 20); b.writeUInt32LE(car, 36); return b; };
  const texto = Buffer.alloc(0x200);
  codigo.copy(texto, 0, 0, Math.min(codigo.length, 0x200));
  const cabecalhos = Buffer.concat([dos, coff, op, secao(secaoDeCodigo, 0x200, 0x1000, 0x200, 0x200, 0x60000020), secao('.rdata', 0x600, BASE_RDATA, 0x600, 0x400, 0x40000040)]);
  return Buffer.concat([cabecalhos, Buffer.alloc(0x200 - cabecalhos.length), texto, rdata, ...(sobra ? [sobra] : [])]);
}

// ---------------------------------------------------------------------------
// ELF (uma biblioteca de 32 bits, big-endian, MIPS: o caminho menos comum do leitor)
// ---------------------------------------------------------------------------
function elf32be({ pilhaExecutavel = true } = {}) {
  const b16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
  const b32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
  const nomes = ['', 'libc.so.6', 'libteste.so', 'system', 'minha_funcao', '/tmp/libs'];
  const dynstr = Buffer.from(`${nomes.join('\0')}\0`, 'latin1');
  const em = (s) => dynstr.indexOf(`\0${s}\0`) + 1;
  const POS_DYNSTR = 0xa0;
  const POS_DYNSYM = 0x100;
  const POS_DYNAMIC = 0x140;
  const POS_SHSTR = 0x1a0;
  const POS_SECOES = 0x1d0;
  const sym = (nome, valor, info, secao) => Buffer.concat([b32(nome), b32(valor), b32(0), Buffer.from([info, 0]), b16(secao)]);
  const dynsym = Buffer.concat([sym(0, 0, 0, 0), sym(em('system'), 0, 0x12, 0), sym(em('minha_funcao'), 0x500, 0x12, 1)]);
  const dinamica = Buffer.concat([[1, em('libc.so.6')], [14, em('libteste.so')], [29, em('/tmp/libs')], [5, POS_DYNSTR], [10, dynstr.length], [0, 0]].map(([m, v]) => Buffer.concat([b32(m), b32(v)])));
  const shstr = Buffer.from('\0.dynstr\0.dynsym\0.dynamic\0.shstrtab\0', 'latin1');
  const sn = (s) => shstr.indexOf(`\0${s}\0`) + 1;
  const ph = (tipo, pos, tam, flags) => Buffer.concat([b32(tipo), b32(pos), b32(pos), b32(pos), b32(tam), b32(tam), b32(flags), b32(4)]);
  const sh = (nome, tipo, flags, pos, tam, link, ent) => Buffer.concat([b32(nome), b32(tipo), b32(flags), b32(pos), b32(pos), b32(tam), b32(link), b32(0), b32(4), b32(ent)]);
  const secoes = Buffer.concat([
    Buffer.alloc(40),
    sh(sn('.dynstr'), 3, 2, POS_DYNSTR, dynstr.length, 0, 0),
    sh(sn('.dynsym'), 11, 2, POS_DYNSYM, dynsym.length, 1, 16),
    sh(sn('.dynamic'), 6, 3, POS_DYNAMIC, dinamica.length, 1, 8),
    sh(sn('.shstrtab'), 3, 0, POS_SHSTR, shstr.length, 0, 0),
  ]);
  const total = POS_SECOES + secoes.length;
  const cab = Buffer.concat([
    Buffer.from([0x7f, 0x45, 0x4c, 0x46, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]), b16(3), b16(8), b32(1), b32(0x500), b32(0x34), b32(POS_SECOES), b32(0),
    b16(52), b16(32), b16(3), b16(40), b16(5), b16(4),
  ]);
  const segmentos = Buffer.concat([ph(1, 0, total, 5), ph(2, POS_DYNAMIC, dinamica.length, 6), ph(0x6474e551, 0, 0, pilhaExecutavel ? 7 : 6)]);
  const arquivo = Buffer.alloc(total);
  cab.copy(arquivo, 0);
  segmentos.copy(arquivo, 0x34);
  dynstr.copy(arquivo, POS_DYNSTR);
  dynsym.copy(arquivo, POS_DYNSYM);
  dinamica.copy(arquivo, POS_DYNAMIC);
  shstr.copy(arquivo, POS_SHSTR);
  secoes.copy(arquivo, POS_SECOES);
  return arquivo;
}

module.exports = { CERT_DEBUG, CERT_LOJA, SHA_DEBUG, SHA_LOJA, IDS, zip, blocoDeAssinatura, signatario, comTamanho, axml, dex, pe, elf32be, u16, u32, u64 };
