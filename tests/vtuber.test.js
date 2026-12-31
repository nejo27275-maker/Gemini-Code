'use strict';
// v0.104.0: o modo VTuber. O núcleo (os pontos do rosto viram a pose do boneco, o espelho, a suavização, os bonecos e o
// boneco pela descrição), o instalador do rastreador (cada arquivo conferido por hash; nada gravado se um não bate), as
// rotas do site (a CSP com wasm só nessa página, a câmera só nela, os arquivos só da lista fixa) e o comando.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-vtuber-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const N = require('../src/site/publico/vtuber-nucleo');
const I = require('../src/vtuber/instalar');
const cmds = require('../src/vtuberCommands');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

/** Um rosto de frente (478 pontos), com o que `mudar` pedir. */
function rosto(mudar = {}) {
  const p = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const por = (i, x, y) => { p[i] = { x, y, z: 0 }; };
  por(10, 0.5, 0.30); por(152, 0.5, 0.70); por(234, 0.34, 0.5); por(454, 0.66, 0.5); por(1, 0.5, 0.5);
  por(33, 0.38, 0.42); por(133, 0.46, 0.42); por(159, 0.42, 0.405); por(145, 0.42, 0.43);
  por(263, 0.62, 0.42); por(362, 0.54, 0.42); por(386, 0.58, 0.405); por(374, 0.58, 0.43);
  por(13, 0.5, 0.58); por(14, 0.5, 0.585); por(61, 0.44, 0.59); por(291, 0.56, 0.59);
  for (const [i, xy] of Object.entries(mudar)) por(Number(i), xy[0], xy[1]);
  return p;
}
const perto = (a, b, tol = 0.02) => assert.ok(Math.abs(a - b) <= tol, `${a} não está perto de ${b}`);

test('rosto de frente: o boneco de frente, olhos abertos, boca fechada', () => {
  const p = N.poseDoRosto(rosto());
  assert.equal(p.visto, true);
  perto(p.yaw, 0); perto(p.pitch, 0); perto(p.roll, 0);
  assert.equal(p.olhoEsq, 1); assert.equal(p.olhoDir, 1);
  assert.equal(p.boca, 0);
  perto(p.x, 0); perto(p.escala, 1, 0.01);
});

test('espelho: virar, inclinar e ir para o lado trocam de sinal; os olhos trocam de lado', () => {
  const virado = rosto({ 1: [0.55, 0.5] }); // o nariz para a direita da imagem crua
  const esp = N.poseDoRosto(virado, { espelho: true });
  const cru = N.poseDoRosto(virado, { espelho: false });
  assert.ok(esp.yaw < -0.3 && cru.yaw > 0.3, `${esp.yaw} ${cru.yaw}`);
  perto(esp.yaw, -cru.yaw, 1e-9);
  const inclinado = N.poseDoRosto(rosto({ 33: [0.38, 0.40], 263: [0.62, 0.44] }), { espelho: true });
  assert.ok(inclinado.roll < -0.1);
  assert.ok(N.poseDoRosto(rosto({ 33: [0.38, 0.40], 263: [0.62, 0.44] }), { espelho: false }).roll > 0.1);
  // fechar o olho que aparece à esquerda da imagem crua: no espelho é o da direita da tela
  const piscando = rosto({ 159: [0.42, 0.42], 145: [0.42, 0.42] });
  assert.deepEqual([N.poseDoRosto(piscando, { espelho: true }).olhoEsq, N.poseDoRosto(piscando, { espelho: true }).olhoDir], [1, 0]);
  assert.deepEqual([N.poseDoRosto(piscando, { espelho: false }).olhoEsq, N.poseDoRosto(piscando, { espelho: false }).olhoDir], [0, 1]);
  // o rosto mais à esquerda da imagem crua: no espelho o boneco vai para a direita da tela
  const deslocado = rosto(Object.fromEntries([10, 152, 234, 454, 1].map((i) => [i, [rosto()[i].x - 0.1, rosto()[i].y]])));
  assert.ok(N.poseDoRosto(deslocado, { espelho: true }).x > 0.1);
});

test('boca aberta, cabeça levantada e o sorriso das expressões; Centralizar acerta o "de frente"', () => {
  assert.ok(N.poseDoRosto(rosto({ 14: [0.5, 0.64] })).boca > 0.8);
  assert.ok(N.poseDoRosto(rosto({ 1: [0.5, 0.42] })).pitch < -0.3, 'nariz mais perto da testa: olhando para cima');
  assert.equal(N.sorrisoDasExpressoes([{ categoryName: 'mouthSmileLeft', score: 0.8 }, { categoryName: 'mouthSmileRight', score: 0.6 }]), 0.7);
  assert.equal(N.sorrisoDasExpressoes(null), 0);
  // quem fica um pouco virado na posição normal: depois de Centralizar, essa posição vira o zero
  const torto = rosto({ 1: [0.53, 0.47] });
  const neutro = N.calibrar(torto);
  const p = N.poseDoRosto(torto, { neutro });
  perto(p.yaw, 0, 1e-9); perto(p.pitch, 0, 1e-9);
});

test('pontos faltando, estragados ou de outro tamanho: pose neutra, sem erro', () => {
  for (const ruim of [null, [], rosto().slice(0, 100), 'x', rosto({ 1: [NaN, 0.5] })]) assert.deepEqual(N.poseDoRosto(ruim), N.poseNeutra());
  const p = rosto(); p[33] = null;
  assert.equal(N.poseDoRosto(p).visto, false);
});

test('suavizar: segue aos poucos, pisca na hora e volta ao neutro sem rosto', () => {
  const a = N.poseNeutra();
  const alvo = { ...N.poseNeutra(), yaw: 1, olhoEsq: 0, visto: true };
  const s = N.suavizar(a, alvo, 0.5);
  perto(s.yaw, 0.5, 1e-9);
  assert.equal(s.olhoEsq, 0, 'piscar não espera a suavização');
  const sem = N.suavizar({ ...N.poseNeutra(), yaw: 1 }, null);
  assert.ok(sem.yaw < 1 && sem.yaw > 0.8, 'volta devagar');
  assert.equal(sem.visto, false);
});

test('os bonecos: 8 prontos, ids únicos, todos válidos; o que vem de fora é conferido', () => {
  assert.equal(N.AVATARES.length, 8);
  assert.equal(new Set(N.AVATARES.map((a) => a.id)).size, 8);
  for (const a of N.AVATARES) assert.deepEqual(N.validarAvatar(a), { ...a });
  const ruim = N.validarAvatar({ id: '../x', nome: '<img src=x>'.repeat(10), especie: 'dragao', cor: 'red', cor2: '#12345G', olhos: '#ABCDEF', acessorio: 'espada' });
  assert.equal(ruim.id, 'meu');
  assert.ok(!/[<>]/.test(ruim.nome) && ruim.nome.length <= 40);
  assert.equal(ruim.especie, N.AVATARES[0].especie);
  assert.equal(ruim.olhos, '#abcdef');
  assert.equal(ruim.acessorio, 'nenhum');
  assert.deepEqual(N.validarAvatar(null), { ...N.AVATARES[0] });
});

test('boneco pela descrição: bicho, cores na ordem e acessório; sem nada reconhecido, diz que não achou', () => {
  let r = N.avatarDaDescricao('uma raposa azul com detalhe branco e óculos');
  assert.deepEqual([r.avatar.especie, r.avatar.cor, r.avatar.cor2, r.avatar.acessorio], ['raposa', '#1e88e5', '#fafafa', 'oculos']);
  assert.deepEqual(r.entendido, ['raposa', 'óculos', 'azul', 'branco']);
  r = N.avatarDaDescricao('Robô prata com fone gamer');
  assert.deepEqual([r.avatar.especie, r.avatar.cor, r.avatar.acessorio], ['robo', '#cfd8dc', 'fone']);
  r = N.avatarDaDescricao('gatinha rosa de laço');
  assert.deepEqual([r.avatar.especie, r.avatar.cor, r.avatar.acessorio], ['gato', '#f06292', 'laco']);
  r = N.avatarDaDescricao('xyz');
  assert.equal(r.achouAlgo, false);
  assert.equal(r.avatar.especie, 'pessoa');
  assert.equal(N.avatarDaDescricao('a'.repeat(5000)).avatar.especie, 'pessoa', 'texto enorme não trava');
});

/** Um .tgz com os arquivos dados (o formato ustar que o npm usa). */
function tgz(arquivos) {
  const blocos = [];
  for (const [nome, dados] of Object.entries(arquivos)) {
    const cab = Buffer.alloc(512);
    cab.write(nome, 0, 100, 'utf8');
    cab.write('0000644\0', 100); cab.write('0000000\0', 108); cab.write('0000000\0', 116);
    cab.write(`${dados.length.toString(8).padStart(11, '0')}\0`, 124);
    cab.write('00000000000\0', 136);
    cab[156] = 48;
    cab.write('ustar\0', 257); cab.write('00', 263);
    cab.write('        ', 148);
    let soma = 0; for (const b of cab) soma += b;
    cab.write(`${soma.toString(8).padStart(6, '0')}\0 `, 148);
    blocos.push(cab, dados, Buffer.alloc((512 - (dados.length % 512)) % 512));
  }
  blocos.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocos));
}
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

function falsos() {
  const arquivos = { 'package/vision_bundle.mjs': Buffer.from('export const FaceLandmarker = {};'), 'package/wasm/vision_wasm_internal.js': Buffer.from('/*w*/'),
    'package/wasm/vision_wasm_internal.wasm': Buffer.from([0, 97, 115, 109]), 'package/LICENSE': Buffer.from('Apache-2.0'), 'package/README.md': Buffer.from('nao vai') };
  const pacote = tgz(arquivos);
  const modelo = Buffer.from('modelo-do-rosto');
  const doPacote = {};
  for (const [dentro, info] of Object.entries(I.DO_PACOTE)) doPacote[dentro] = { nome: info.nome, sha256: sha256(arquivos[dentro]) };
  const fixos = {
    pacote: { url: 'https://registry.npmjs.org/x.tgz', sha512: crypto.createHash('sha512').update(pacote).digest('base64') },
    doPacote, modelo: { url: 'https://storage.googleapis.com/m.task', sha256: sha256(modelo) },
  };
  const pedidos = [];
  const fetchFn = async (url, init) => {
    pedidos.push({ url, redirect: init.redirect });
    const corpo = url.endsWith('.tgz') ? pacote : modelo;
    return new Response(corpo, { status: 200 });
  };
  return { fixos, fetchFn, pedidos, arquivos, modelo };
}

test('instalar: baixa os dois, confere cada hash, grava só os arquivos da lista (0600) e não segue redirecionamento', async () => {
  const destino = path.join(HOME, 'vt1');
  const f = falsos();
  const r = await I.instalar({ destino, fetchFn: f.fetchFn, fixos: f.fixos });
  assert.deepEqual(f.pedidos.map((p) => p.redirect), ['error', 'error']);
  assert.deepEqual(r.arquivos.sort(), ['LICENSE', 'face_landmarker.task', 'vision_bundle.mjs', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm']);
  assert.ok(!fs.existsSync(path.join(destino, 'README.md')));
  assert.equal(fs.readFileSync(path.join(destino, 'face_landmarker.task'), 'utf8'), 'modelo-do-rosto');
  conferirModo(path.join(destino, 'vision_bundle.mjs'), 0o600);
  assert.equal(I.instalado(destino), true);
});

test('instalar: um hash que não bate (o pacote, um arquivo dele ou o modelo) recusa tudo e não grava nada', async () => {
  for (const estraga of ['pacote', 'arquivo', 'modelo']) {
    const destino = path.join(HOME, `vt-${estraga}`);
    const f = falsos();
    if (estraga === 'pacote') f.fixos.pacote.sha512 = 'AAAA';
    if (estraga === 'arquivo') f.fixos.doPacote['package/wasm/vision_wasm_internal.wasm'].sha256 = '0'.repeat(64);
    if (estraga === 'modelo') f.fixos.modelo.sha256 = '0'.repeat(64);
    await assert.rejects(I.instalar({ destino, fetchFn: f.fetchFn, fixos: f.fixos }), /não é o esperado \(o hash não bate\)/);
    assert.ok(!fs.existsSync(destino), `${estraga}: nada gravado`);
  }
  const f = falsos();
  await assert.rejects(I.instalar({ destino: path.join(HOME, 'vt-off'), fixos: f.fixos, fetchFn: async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }); } }), /não consegui baixar registry\.npmjs\.org \(ENOTFOUND\)/);
  await assert.rejects(I.instalar({ destino: path.join(HOME, 'vt-404'), fixos: f.fixos, fetchFn: async () => new Response('x', { status: 404 }) }), /HTTP 404/);
});

test('o que a página pode pedir: só os nomes da lista e só arquivo comum da pasta', () => {
  const destino = path.join(HOME, 'vt1');
  assert.equal(I.arquivoServido('vision_bundle.mjs', destino).tipo, 'text/javascript; charset=utf-8');
  assert.equal(I.arquivoServido('vision_wasm_internal.wasm', destino).tipo, 'application/wasm');
  for (const ruim of ['LICENSE', 'versao.json', '../config.json', 'vision_bundle.mjs/..', '', '__proto__', 'constructor']) assert.equal(I.arquivoServido(ruim, destino), null, ruim);
});

test('o site: /vtuber com wasm e câmera só nela; os arquivos do rastreador da pasta do aparelho, ou 404', async (t) => {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const base = `http://127.0.0.1:${s.servidor.address().port}`;
  const pagina = await fetch(`${base}/vtuber`);
  assert.equal(pagina.status, 200);
  assert.match(pagina.headers.get('content-security-policy'), /script-src 'self' 'wasm-unsafe-eval';/);
  assert.doesNotMatch(pagina.headers.get('content-security-policy'), /'unsafe-eval'|unsafe-inline|https:/);
  assert.match(pagina.headers.get('permissions-policy'), /camera=\(self\)/);
  assert.doesNotMatch((await fetch(`${base}/chat`)).headers.get('content-security-policy'), /wasm/);
  assert.match((await fetch(`${base}/funcoes`)).headers.get('permissions-policy'), /camera=\(\)/);
  for (const f of ['/vtuber.js', '/vtuber.css', '/vtuber-nucleo.js']) assert.equal((await fetch(`${base}${f}`)).status, 200, f);
  // sem o rastreador: 404 com a dica
  const sem = await fetch(`${base}/vtuber/mp/vision_bundle.mjs`);
  assert.equal(sem.status, 404);
  assert.match((await sem.json()).erro, /gemini-code vtuber instalar/);
  // com os arquivos na pasta do aparelho: servidos com o tipo certo
  const f = falsos();
  await I.instalar({ destino: I.pasta(), fetchFn: f.fetchFn, fixos: f.fixos });
  const mjs = await fetch(`${base}/vtuber/mp/vision_bundle.mjs`);
  assert.equal(mjs.status, 200);
  assert.equal(mjs.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(await mjs.text(), 'export const FaceLandmarker = {};');
  assert.equal((await fetch(`${base}/vtuber/mp/vision_wasm_internal.wasm`)).headers.get('content-type'), 'application/wasm');
  for (const ruim of ['/vtuber/mp/versao.json', '/vtuber/mp/LICENSE', '/vtuber/mp/..%2F..%2Fconfig.json', '/vtuber/mp/']) assert.equal((await fetch(`${base}${ruim}`)).status, 404, ruim);
  I.apagar();
});

test('o comando: instalar pergunta antes (não = nada), status e apagar', async () => {
  const destino = path.join(HOME, 'vt-cmd');
  let r = await cmds.executar(['instalar'], { destino, perguntar: async () => 'n' });
  assert.match(r.linhas[0].texto, /Nada baixado/);
  assert.ok(!fs.existsSync(destino));
  r = await cmds.executar(['status'], { destino });
  assert.match(r.linhas[0].texto, /não instalado/);
  r = await cmds.executar([], {});
  assert.match(r.linhas[0].texto, /^Uso: gemini-code vtuber/);
  fs.mkdirSync(destino);
  r = await cmds.executar(['apagar'], { destino, perguntar: async () => 's' });
  assert.match(r.linhas[0].texto, /apagado/);
  assert.ok(!fs.existsSync(destino));
});
