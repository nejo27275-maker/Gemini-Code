'use strict';
// v0.106.0: o node-web.js (o pouco do Node que o modelo 3D, a engenharia reversa e a verificação de segredos usam no
// navegador) conferido contra o Node de verdade, e a reversa da versão web (num vm, com o carregador da página e o
// arquivo só na memória) dando o MESMO texto que a do celular para os mesmos bytes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const N = require('../src/web/publico/node-web.js');
const B = require('./fixtures/binarios');
const { comBarra } = require('./sistemaDoTeste');

const RAIZ = path.join(__dirname, '..');
const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

test('node-web: o inflate lê o que o zlib do Node compacta (todos os níveis, texto e bytes aleatórios), e o deflate guardado é zlib válido', () => {
  for (const tam of [0, 1, 100, 70000, 300000]) {
    for (const dados of [crypto.randomBytes(tam), Buffer.from('abcabd'.repeat(tam))]) {
      for (const level of [0, 1, 6, 9]) {
        const lido = N.zlib.inflateRawSync(zlib.deflateRawSync(dados, { level }));
        assert.ok(N.Buffer.isBuffer(lido));
        assert.equal(Buffer.compare(Buffer.from(lido), dados), 0, `tamanho ${tam}, nível ${level}`);
      }
      assert.equal(Buffer.compare(Buffer.from(N.zlib.inflateSync(zlib.deflateSync(dados))), dados), 0);
    }
  }
  const raw = crypto.randomBytes(200000);
  assert.equal(Buffer.compare(zlib.inflateSync(Buffer.from(N.zlib.deflateSync(raw))), raw), 0);
  assert.equal(Buffer.compare(zlib.inflateSync(Buffer.from(N.zlib.deflateSync(Buffer.alloc(0)))), Buffer.alloc(0)), 0);
  // dados quebrados viram erro (nunca um resultado pela metade); o limite de saída vale
  assert.throws(() => N.zlib.inflateRawSync(Buffer.from([0xff, 0xff, 0xff])), /deflate inválido/);
  assert.throws(() => N.zlib.inflateRawSync(zlib.deflateRawSync(Buffer.alloc(5000))).subarray(0, 0) && N.zlib.inflateRawSync(zlib.deflateRawSync(Buffer.alloc(5000)), { maxOutputLength: 100 }), (e) => e.code === 'ERR_BUFFER_TOO_LARGE');
});

test('node-web: SHA-256 e MD5 iguais aos do Node, aos pedaços ou de uma vez', () => {
  for (const tam of [0, 3, 55, 56, 63, 64, 65, 119, 120, 1000, 100000]) {
    const d = crypto.randomBytes(tam);
    for (const alg of ['sha256', 'md5']) {
      const esperado = crypto.createHash(alg).update(d).digest('hex');
      assert.equal(N.createHash(alg).update(d).digest('hex'), esperado, `${alg} ${tam}`);
      assert.equal(N.createHash(alg).update(d.subarray(0, tam >> 1)).update(d.subarray(tam >> 1)).digest('hex'), esperado);
    }
  }
  assert.equal(N.createHash('sha256').update('olá', 'utf8').digest('hex'), crypto.createHash('sha256').update('olá', 'utf8').digest('hex'));
  assert.throws(() => N.createHash('sha1'), /não suportad|not supported/i);
  // o certificado: o mesmo nome, emissor e validade que o leitor do Node escreve
  for (const der of [B.CERT_DEBUG, B.CERT_LOJA]) {
    const a = new N.X509Certificate(der), b = new crypto.X509Certificate(der);
    for (const k of ['subject', 'issuer', 'validFrom', 'validTo']) assert.equal(a[k], b[k], k);
  }
  assert.throws(() => new N.X509Certificate(Buffer.from([0x30, 0x05, 1, 2])));
});

test('node-web: o Buffer lê e escreve como o do Node (números, textos, busca, cópia) e o path só de texto', () => {
  const d = crypto.randomBytes(64);
  const w = N.Buffer.from(d);
  for (const [f, n] of [['readUInt8', 1], ['readUInt16LE', 2], ['readUInt16BE', 2], ['readUInt32LE', 4], ['readUInt32BE', 4], ['readInt8', 1], ['readInt16LE', 2], ['readInt32LE', 4], ['readBigUInt64LE', 8], ['readBigUInt64BE', 8]]) {
    for (const o of [0, 7, 64 - n]) assert.equal(w[f](o), d[f](o), `${f}(${o})`);
    assert.throws(() => w[f](64 - n + 1), RangeError);
  }
  for (const n of [1, 3, 6]) { assert.equal(w.readUIntLE(5, n), d.readUIntLE(5, n)); assert.equal(w.readUIntBE(5, n), d.readUIntBE(5, n)); }
  for (const enc of ['utf8', 'latin1', 'hex', 'utf16le', 'base64', 'ascii']) assert.equal(w.toString(enc, 2, 40), d.toString(enc, 2, 40), enc);
  for (const enc of ['utf8', 'latin1', 'hex', 'base64', 'utf16le']) assert.equal(N.Buffer.from(d.toString(enc), enc).toString('hex'), Buffer.from(d.toString(enc), enc).toString('hex'), enc);
  const t = N.Buffer.from('abc PK\x03\x04 dex\n fim', 'latin1');
  const tn = Buffer.from('abc PK\x03\x04 dex\n fim', 'latin1');
  for (const agulha of ['PK', 'dex\n', 'nada', 'fim']) assert.equal(t.indexOf(N.Buffer.from(agulha, 'latin1')), tn.indexOf(Buffer.from(agulha, 'latin1')), agulha);
  assert.equal(t.indexOf(0x50, 5), tn.indexOf(0x50, 5));
  assert.ok(t.includes('dex') && !t.includes('xyz'));
  const sub = t.subarray(4, 8);
  assert.ok(N.Buffer.isBuffer(sub) && sub.equals(N.Buffer.from('PK\x03\x04', 'latin1')));
  const alvo = N.Buffer.alloc(10);
  t.copy(alvo, 2, 0, 3);
  assert.equal(alvo.toString('latin1', 2, 5), 'abc');
  const e = N.Buffer.alloc(16);
  e.writeUInt32LE(0xdeadbeef, 0); e.writeUInt32BE(0x01020304, 4); e.writeUInt16LE(0xabcd, 8); e.writeFloatLE(1.5, 10);
  const en = Buffer.alloc(16);
  en.writeUInt32LE(0xdeadbeef, 0); en.writeUInt32BE(0x01020304, 4); en.writeUInt16LE(0xabcd, 8); en.writeFloatLE(1.5, 10);
  assert.equal(e.toString('hex'), en.toString('hex'));
  assert.equal(N.Buffer.concat([N.Buffer.from('ab'), N.Buffer.from('cd')]).toString(), 'abcd');
  const P = path.posix;
  for (const [f, ...a] of [['basename', '/a/b/c.glb', '.glb'], ['basename', 'x.stl'], ['extname', '/a/b.c.GLB'], ['extname', '.bashrc'], ['dirname', '/a/b/c'], ['dirname', 'c'], ['join', '/a', '../b', 'c'], ['resolve', '/x/y', '../z.obj']]) {
    assert.equal(N.path[f](...a), P[f](...a), `${f} ${a}`);
  }
  assert.equal(N.path.resolve('modelo.glb'), '/modelo.glb', 'na web não há pasta atual: parte de /');
});

/** O carregador da página num vm, com o node-web.js e os módulos dados (o pacote da página faz o mesmo). */
function paginaNoVm(modulos, { comNode = true } = {}) {
  const { atob, btoa, CompressionStream } = globalThis;
  const ctx = { TextEncoder, TextDecoder, atob, btoa, setTimeout, crypto: globalThis.crypto, CompressionStream, Blob, Response };
  ctx.window = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(ler('src/web/publico/modulos-web.js'), ctx, { filename: 'modulos-web.js' });
  if (comNode) vm.runInContext(ler('src/web/publico/node-web.js'), ctx, { filename: 'node-web.js' });
  const fontes = {};
  for (const f of modulos) fontes[f] = vm.runInContext(`(function (module, exports, require, process, Buffer, setImmediate) {\n${ler(`src/${f}`)}\n})`, ctx, { filename: f });
  ctx.GeminiModulos.registrar(fontes);
  return ctx;
}
const MODULOS_DA_REVERSA = ['reversa/index.js', 'reversa/arquivo.js', 'reversa/elf.js', 'reversa/pe.js', 'reversa/zip.js', 'reversa/android.js', 'reversa/jar.js', 'crc32.js'];

test('o carregador: sem o node-web.js o Buffer, o "zlib" e o "path" continuam recusando; com ele, "node:fs" ainda recusa', () => {
  const sem = paginaNoVm([], { comNode: false });
  sem.GeminiModulos.registrar({ 'usa.js': vm.runInContext('(function (module, exports, require, process, Buffer) { module.exports = () => Buffer.from("a"); })', sem) });
  assert.throws(() => sem.GeminiModulos.carregar('usa.js')(), /Buffer\.from não existe na versão web/);
  assert.throws(() => sem.GeminiModulos.carregar('zlib'), /zlib não existe na versão web/);
  assert.throws(() => sem.GeminiModulos.carregar('node:path').join, /path\.join não existe na versão web/);
  const com = paginaNoVm([]);
  assert.throws(() => com.GeminiModulos.carregar('node:fs').readFileSync, /fs\.readFileSync não existe na versão web/, 'ler o disco nunca existe na web');
  assert.equal(com.GeminiModulos.carregar('node:path').basename('/a/b.apk'), 'b.apk');
  assert.equal(typeof com.GeminiModulos.carregar('crypto').createHash, 'function');
  assert.equal(com.GeminiModulos.carregar('os').endianness(), os.endianness());
  // a primeira chamada vale: outra página não troca o que já está em uso
  com.GeminiModulos.registrarGlobais({ zlib: { trocado: true } });
  assert.equal(com.GeminiModulos.carregar('zlib').trocado, undefined);
});

test('a reversa na versão web: o mesmo texto que a do celular, para os mesmos bytes (PE, ELF, ZIP, JAR, DEX e APK)', async () => {
  const ctx = paginaNoVm(MODULOS_DA_REVERSA);
  const Rw = ctx.GeminiModulos.carregar('reversa/index.js');
  const Aw = ctx.GeminiModulos.carregar('reversa/arquivo.js');
  const Rn = require('../src/reversa');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'reversa-web-'));
  const manifesto = B.axml({ nome: 'manifest', atributos: { package: 'com.exemplo.web', versionCode: 3 }, filhos: [
    { nome: 'uses-sdk', atributos: { minSdkVersion: 21, targetSdkVersion: 33 } },
    { nome: 'uses-permission', atributos: { name: 'android.permission.READ_SMS' } },
    { nome: 'application', atributos: { debuggable: true }, filhos: [{ nome: 'activity', atributos: { name: '.Main', exported: true } }] },
  ] });
  const dex = B.dex({ classes: ['Lcom/exemplo/web/Main;', 'Lokhttp3/OkHttpClient;'], metodos: [['Landroid/telephony/SmsManager;', 'sendTextMessage']], textos: ['https://api.exemplo.com/v1', '/system/xbin/su'] });
  const casos = {
    'prog.exe': B.pe({ pdb: 'C:\\x\\prog.pdb', sobra: Buffer.from('fim extra') }),
    'lib.so': B.elf32be(),
    'pacote.zip': B.zip([{ nome: 'a.txt', dados: 'olá mundo '.repeat(500) }, { nome: 'b/c.bin', dados: crypto.randomBytes(3000) }, { nome: 'guardado.txt', dados: 'sem compactar', guardar: true }]),
    'app.apk': B.zip([{ nome: 'AndroidManifest.xml', dados: manifesto }, { nome: 'classes.dex', dados: dex }, { nome: 'lib/x86_64/libapp.so', dados: B.elf32be() }]),
    'classes.dex': dex,
    'loja.apk': B.zip([{ nome: 'AndroidManifest.xml', dados: manifesto }], { bloco: B.blocoDeAssinatura([[0xf05368c0, B.signatario([B.CERT_LOJA])]]) }),
    'assinado.apk': B.zip([{ nome: 'AndroidManifest.xml', dados: manifesto }, { nome: 'classes.dex', dados: dex }], { bloco: B.blocoDeAssinatura([[0x7109871a, B.signatario([B.CERT_DEBUG])]]) }),
  };
  try {
    for (const [nome, bytes] of Object.entries(casos)) {
      const caminho = path.join(pasta, nome);
      fs.writeFileSync(caminho, bytes);
      const naMemoria = () => new Aw.ArquivoNaMemoria(nome, ctx.GeminiNode.Buffer.from(new Uint8Array(bytes)));
      const acoes = [['resumo'], ['textos', { limite: 50 }], ['hex', { tamanho: 128 }], ['mapa', { blocos: 8 }], ['embutidos'], ['buscar', { texto: 'exemplo' }]];
      if (/\.(zip|apk)$/.test(nome)) acoes.push(['arquivos']);
      if (nome === 'app.apk') acoes.push(['manifesto'], ['codigo'], ['resumo', { dentro: 'lib/x86_64/libapp.so' }]);
      if (nome === 'assinado.apk') acoes.push(['manifesto']);
      if (/\.(exe|so)$/.test(nome)) acoes.push(['simbolos'], ['secoes']);
      if (nome === 'classes.dex') acoes.push(['codigo']);
      for (const [acao, o = {}] of acoes) {
        const opcoes = acao === 'buscar' ? { texto: o.texto } : o;
        const daqui = await Rn[acao](caminho, opcoes).catch((e) => `ERRO ${e.message}`);
        const deLa = await Rw[acao](naMemoria(), opcoes).catch((e) => `ERRO ${e.message}`);
        assert.equal(deLa, daqui, `${nome}: ${acao}`);
        assert.ok(!/^ERRO/.test(deLa), `${nome}: ${acao} deu erro na web: ${deLa}`);
      }
    }
    // o certificado do APK assinado: o mesmo SHA-256 nos dois
    const assinado = await Rw.resumo(new Aw.ArquivoNaMemoria('assinado.apk', ctx.GeminiNode.Buffer.from(new Uint8Array(casos['assinado.apk']))));
    assert.ok(assinado.includes(B.SHA_DEBUG) && /CN=Android Debug/.test(assinado) && /DEPURAÇÃO/.test(assinado), assinado);
    // o desmontar precisa do objdump (um programa do aparelho): na web, um erro claro
    await assert.rejects(() => Rw.desmontar(new Aw.ArquivoNaMemoria('lib.so', ctx.GeminiNode.Buffer.from(new Uint8Array(casos['lib.so']))), { objdump: null }), /objdump/);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('o modelo 3D na versão web: o mesmo GLB, OBJ+MTL e STL do celular, e a prévia com os mesmos pixels (compactada no navegador)', async () => {
  const ctx = paginaNoVm(['model3d.js', 'model3dPrevia.js', 'png.js', 'crc32.js']);
  const W = ctx.GeminiModulos.carregar('model3d.js');
  const Nm = require('../src/model3d');
  // os pixels de um PNG (as linhas cruas, com o byte do filtro): o IDAT inteiro descompactado
  const pixels = (png) => {
    const idat = [];
    let largura = 0;
    for (let p = 8; p + 12 <= png.length;) {
      const n = png.readUInt32BE(p), tipo = png.toString('latin1', p + 4, p + 8);
      assert.equal(png.readUInt32BE(p + 8 + n), require('../src/crc32').crc32(png.subarray(p + 4, p + 8 + n)), `CRC do ${tipo}`);
      if (tipo === 'IHDR') largura = png.readUInt32BE(p + 8);
      if (tipo === 'IDAT') idat.push(png.subarray(p + 8, p + 8 + n));
      p += 12 + n;
    }
    return { largura, cru: zlib.inflateSync(Buffer.concat(idat)) };
  };
  const objetos = [
    { forma: 'cube', posicao: [0, 0.5, 0], escala: [1, 1, 1], cor: '#ff0000', material: 'madeira' },
    { forma: 'sphere', posicao: [0, 1.5, 0], raio: 0.5, cor: '#00ff00', material: 'metal' },
    { forma: 'lathe', perfil: [[0.2, 0], [0.3, 0.5], [0.1, 1]], posicao: [1, 0, 0] },
  ];
  for (const format of ['glb', 'obj', 'stl']) {
    // a prévia só no GLB: no vm ela é lenta (o contexto do vm intercepta o Math); no navegador leva ~1,5 s
    const pedido = { prompt: 'teste', detalhe: 'medio', format, output: `/modelo-3d.${format}`, previa: format === 'glb' ? '/modelo-3d-previa.png' : null };
    const web = W.montar({ ...pedido, objects: JSON.parse(JSON.stringify(objetos)) });
    const node = Nm.montar({ ...pedido, objects: objetos });
    assert.equal(JSON.stringify(web.resumo), JSON.stringify(node.resumo), format);
    assert.equal(JSON.stringify(web.arquivos.map((a) => a.caminho)), JSON.stringify(node.arquivos.map((a) => comBarra(a.caminho).replace(/^[A-Z]:/, ''))));
    for (let i = 0; i < node.arquivos.length; i++) {
      const a = web.arquivos[i], b = node.arquivos[i];
      if (!b.previa) { assert.equal(Buffer.compare(Buffer.from(a.bytes), b.bytes), 0, `${format}: ${b.caminho}`); continue; }
      const compacta = await ctx.GeminiNode.compactarPng(a.bytes);
      assert.ok(compacta.length < a.bytes.length / 4, `a prévia ficou compacta (${compacta.length} de ${a.bytes.length})`);
      const x = pixels(Buffer.from(compacta)), y = pixels(b.bytes);
      assert.equal(x.largura, y.largura);
      assert.equal(Buffer.compare(x.cru, y.cru), 0, 'os mesmos pixels');
    }
  }
});
