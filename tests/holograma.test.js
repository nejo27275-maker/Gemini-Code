'use strict';
// v0.56.0: holograma de pirâmide (src/holograma.js). A conta das quatro vistas é conferida por um "observador" de
// verdade: a tela deitada, os quatro lados da pirâmide a 45° e o reflexo de cada ponto — quem olha de frente para um
// lado precisa ver a imagem em pé e sem espelhar. Depois, com o ImageMagick e o ffmpeg de verdade, os pixels da foto,
// do vídeo e da foto que gira precisam cair onde essa conta manda. Mais: a moldura (o PNG feito aqui), o molde da
// pirâmide, o comando, as ferramentas "imagem"/"video" e a página (as mesmas quatro vistas no canvas).
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('child_process');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-holograma-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-holograma-proj-'));
// v0.84.0: uma pasta temporária só deste arquivo (os.tmpdir() lê o TMPDIR), como no navegador.test.js. O teste das
// entradas recusadas confere que nenhuma "gemini-code-holograma-*" ficou para trás; no /tmp de todos ele pegava a
// pirâmide do mediaTools.test.js (que roda em paralelo e usa o src/holograma.js) e a sobra de uma rodada interrompida.
const TMP_PROPRIO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-teste-holo-tmp-'));
require('./sistemaDoTeste').usarPastaTemporaria(TMP_PROPRIO);

const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('../src/holograma');
const imagem = require('../src/imagem');
const video = require('../src/video');
const comandos = require('../src/hologramaCommands');

const magick = imagem.acharMagick();
const ffmpeg = video.acharFfmpeg();
// no CI o ImageMagick e o ffmpeg são instalados: lá estes testes não podem ser pulados em silêncio
const exigirMidia = process.env.GEMINI_CODE_EXIGIR_MIDIA === '1';
const semMagick = magick || exigirMidia ? false : 'sem ImageMagick';
const semOsDois = (magick && ffmpeg) || exigirMidia ? false : 'sem ImageMagick ou sem ffmpeg';
const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
test.after(() => { for (const d of [HOME, PROJ, TMP_PROPRIO]) fs.rmSync(d, { recursive: true, force: true }); });

const p = (n) => path.join(PROJ, n);
const perto = (a, b, folga, msg) => assert.ok(Math.abs(a - b) <= folga, `${msg}: ${a} (esperado ${b} ± ${folga})`);

// ---------------------------------------------------------------------------
// O observador: a tela é o plano z = 0 (x para a direita, y para o NORTE, que é o topo da tela) e a pirâmide fica com
// a ponta menor (meio lado `a`) no centro. O lado da pirâmide que sai na direção `d` é o plano (P·d) - z = a: sobe
// para fora a 45°. Um ponto da tela embaixo dele é visto no seu reflexo; quem está do lado de fora, olhando para o
// centro, vê esse reflexo em (direita, cima), com "direita" = frente x cima.
// ---------------------------------------------------------------------------
const DIRECOES = { norte: [0, 1, 0], sul: [0, -1, 0], leste: [1, 0, 0], oeste: [-1, 0, 0] };
const escalar = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const vetorial = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
/** (X, Y): ponto da tela em pixels, a partir do canto de cima à esquerda. @returns {{direita, cima, fundo}} */
function observar(nome, X, Y, lado, a) {
  const d = DIRECOES[nome];
  const P = [X - lado / 2, lado / 2 - Y, 0];
  const n = [d[0] / Math.SQRT2, d[1] / Math.SQRT2, -1 / Math.SQRT2];
  const dist = escalar(P, n) - a / Math.SQRT2; // distância (com sinal) do ponto ao plano do espelho
  const R = [P[0] - 2 * dist * n[0], P[1] - 2 * dist * n[1], P[2] - 2 * dist * n[2]];
  const frente = [-d[0], -d[1], 0];
  return { direita: escalar(R, vetorial(frente, [0, 0, 1])), cima: R[2], fundo: escalar(R, d) };
}

test('o observador: de cada lado da pirâmide, a imagem aparece em pé, sem espelhar, do mesmo tamanho e no mesmo lugar', () => {
  const g = h.grade(1080);
  assert.deepEqual([g.lado, g.vista], [1080, 360]);
  const t = g.vista;
  const a = g.lado / 12; // a ponta menor da pirâmide mede lado/6
  const vistos = {};
  for (const casa of g.casas) {
    const pontos = [];
    for (const [c, l] of [[0, 0], [t - 1, 0], [0, t - 1], [t - 1, t - 1], [100, 37], [259, 300], [180, 180]]) {
      const v = h.pontoNaVista(casa.nome, c, l, t);
      assert.ok(v.x >= 0 && v.x < t && v.y >= 0 && v.y < t, `${casa.nome}: o ponto fica dentro da vista`);
      // o centro do pixel, na tela
      const o = observar(casa.nome, casa.x + v.x + 0.5, casa.y + v.y + 0.5, g.lado, a);
      pontos.push({ c, l, ...o });
    }
    const base = pontos[0];
    for (const q of pontos) {
      // andar para a direita na imagem é andar para a direita de quem olha; descer na imagem é descer no ar
      perto(q.direita - base.direita, q.c - base.c, 1e-9, `${casa.nome}: direita`);
      perto(q.cima - base.cima, -(q.l - base.l), 1e-9, `${casa.nome}: cima`);
      perto(q.fundo, a, 1e-9, `${casa.nome}: a imagem fica em pé, num plano só, a ${a}px do eixo`);
      assert.ok(q.cima > 0, `${casa.nome}: acima da tela`);
    }
    vistos[casa.nome] = pontos.map((q) => [Math.round(q.direita * 1e6) / 1e6, Math.round(q.cima * 1e6) / 1e6]);
  }
  // as quatro pessoas veem exatamente a mesma coisa: centrada no eixo e na mesma altura
  for (const nome of ['sul', 'leste', 'oeste']) assert.deepEqual(vistos[nome], vistos.norte, `${nome} vê o mesmo que o norte`);
  const centro = vistos.norte[6];
  perto(centro[0], 0.5, 1e-6, 'o meio da imagem fica no eixo da pirâmide'); // o pixel 180 de 360 é meio pixel à direita do meio
  perto(vistos.norte[0][1], t + a - 0.5, 1e-6, 'o topo da imagem é o ponto mais alto');
  perto(vistos.norte[2][1], a + 0.5, 1e-6, 'a base fica logo acima da ponta menor');
});

test('a mesma conta com as vistas trocadas falha (o teste do observador distingue espelhado de certo)', () => {
  const g = h.grade(1080);
  const t = g.vista;
  const a = g.lado / 12;
  const casa = g.casas.find((c) => c.nome === 'sul');
  // se a vista do sul fosse só girada 180° (como muitos vídeos prontos fazem), quem olha veria espelhado
  const girada = (c, l) => ({ x: t - 1 - c, y: t - 1 - l });
  const o1 = observar('sul', casa.x + girada(0, 0).x + 0.5, casa.y + girada(0, 0).y + 0.5, g.lado, a);
  const o2 = observar('sul', casa.x + girada(100, 0).x + 0.5, casa.y + girada(100, 0).y + 0.5, g.lado, a);
  assert.equal(Math.round(o2.direita - o1.direita), -100, 'girada: a direita da imagem vai para a esquerda de quem olha');
});

test('grade: o lado vira múltiplo de 6, as vistas ficam em volta do centro e os limites são recusados', () => {
  assert.equal(h.grade(1000).lado, 1002, 'o múltiplo de 6 mais perto');
  assert.equal(h.grade(2160).lado, 2160);
  assert.equal(h.grade(1000).vista % 2, 0, 'vista de lado par (o vídeo pede)');
  const g = h.grade(720);
  assert.deepEqual(g.casas.map((c) => [c.nome, c.x, c.y]), [['norte', 240, 0], ['sul', 240, 480], ['oeste', 0, 240], ['leste', 480, 240]]);
  assert.throws(() => h.grade(100), /entre 360 e 2160/);
  assert.throws(() => h.grade(5000), /entre 360 e 2160/);
  assert.throws(() => h.grade('abc'), /entre 360 e 2160/);
  assert.throws(() => h.pontoNaVista('cima', 0, 0, 10), /vista desconhecida/);
  assert.deepEqual(h.encaixe(300, 200, 360), { w: 360, h: 240 });
  assert.deepEqual(h.encaixe(200, 300, 360), { w: 240, h: 360 });
  assert.deepEqual(h.encaixe(5000, 1, 360), { w: 360, h: 1 }, 'nunca zero');
});

test('opções: borda, lado e segundos conferidos', () => {
  assert.deepEqual(h.lerOpcoes({}).borda, 'suave');
  assert.equal(h.lerOpcoes({ borda: 'RETA' }).borda, 'reta');
  assert.throws(() => h.lerOpcoes({ borda: 'redonda' }), /borda: use suave ou reta/);
  assert.throws(() => h.lerOpcoes({ segundos: 1 }), /entre 2 e 60/);
  assert.throws(() => h.lerOpcoes({ segundos: 'muito' }), /entre 2 e 60/);
  assert.equal(h.lerOpcoes({ girar: 'sim' }).girar, false, 'só true liga');
  assert.equal(h.lerOpcoes({ lado: '720' }).g.lado, 720);
});

// ---------------------------------------------------------------------------
// A moldura: o PNG feito aqui
// ---------------------------------------------------------------------------
/** Lê um PNG de cinza + alfa de 8 bits sem filtro (o que o pngCinzaAlfa grava), conferindo assinatura e CRCs. */
function lerPngCinzaAlfa(buf) {
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'assinatura do PNG');
  const pedacos = [];
  for (let i = 8; i < buf.length;) {
    const n = buf.readUInt32BE(i);
    const tipo = buf.toString('latin1', i + 4, i + 8);
    const dados = buf.subarray(i + 8, i + 8 + n);
    assert.equal(buf.readUInt32BE(i + 8 + n), zlib.crc32 ? zlib.crc32(buf.subarray(i + 4, i + 8 + n)) : h.crc32(buf.subarray(i + 4, i + 8 + n)), `CRC do pedaço ${tipo}`);
    pedacos.push({ tipo, dados });
    i += 12 + n;
  }
  assert.deepEqual(pedacos.map((q) => q.tipo), ['IHDR', 'IDAT', 'IEND']);
  const cab = pedacos[0].dados;
  const w = cab.readUInt32BE(0);
  const alt = cab.readUInt32BE(4);
  assert.deepEqual([cab[8], cab[9], cab[10], cab[11], cab[12]], [8, 4, 0, 0, 0], '8 bits, cinza + alfa, sem entrelaçar');
  const bruto = zlib.inflateSync(pedacos[1].dados);
  assert.equal(bruto.length, (w * 2 + 1) * alt);
  return { w, h: alt, cinza: (x, y) => bruto[y * (w * 2 + 1) + 1 + x * 2], alfa: (x, y) => bruto[y * (w * 2 + 1) + 1 + x * 2 + 1] };
}

test('crc32 e PNG: o valor conhecido do CRC, e o PNG abre com assinatura, pedaços e CRCs certos', () => {
  assert.equal(h.crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.equal(h.crc32(Buffer.alloc(0)), 0);
  const png = h.pngCinzaAlfa(2, 2, Buffer.from([0, 255, 10, 20, 30, 40, 50, 60]));
  const lido = lerPngCinzaAlfa(png);
  assert.deepEqual([lido.w, lido.h, lido.cinza(1, 0), lido.alfa(1, 0), lido.cinza(1, 1), lido.alfa(1, 1)], [2, 2, 10, 20, 50, 60]);
  assert.throws(() => h.pngCinzaAlfa(2, 2, Buffer.alloc(3)), /não confere/);
});

test('moldura: preta e opaca fora das vistas, transparente no meio de cada uma e sumindo na borda da imagem', () => {
  const m = lerPngCinzaAlfa(h.moldura(360));
  assert.deepEqual([m.w, m.h], [360, 360]);
  const t = 120;
  for (let y = 0; y < 360; y += 7) for (let x = 0; x < 360; x += 7) assert.equal(m.cinza(x, y), 0, 'sempre preta');
  // o centro (onde a pirâmide apoia) e os quatro cantos: opacos
  for (const [x, y] of [[180, 180], [5, 5], [354, 5], [5, 354], [354, 354], [130, 130], [229, 229]]) assert.equal(m.alfa(x, y), 255, `opaca em ${x},${y}`);
  // o meio de cada vista: a imagem aparece inteira
  for (const [x, y] of [[180, 60], [180, 300], [60, 180], [300, 180]]) assert.equal(m.alfa(x, y), 0, `transparente em ${x},${y}`);
  // a borda some aos poucos: da beirada para dentro, cada vez mais imagem
  const beira = [0, 3, 6, 9, 12].map((d) => m.alfa(t + d, 60));
  assert.equal(beira[0] > 240, true, 'na beirada, quase tudo preto');
  for (let i = 1; i < beira.length; i++) assert.ok(beira[i] < beira[i - 1], `some aos poucos: ${beira}`);
  assert.equal(m.alfa(t + 16, 60), 0, 'depois da faixa, a imagem inteira');
  // os cantos da vista são arredondados: o canto some mais que o meio do lado
  assert.ok(m.alfa(t + 8, 8) > m.alfa(t + 8, 60));
  // simétrica: as quatro vistas iguais
  for (const d of [2, 9, 30]) assert.deepEqual([m.alfa(t + d, 60), m.alfa(2 * t - 1 - d, 60), m.alfa(180, d), m.alfa(180, 359 - d), m.alfa(d, 180), m.alfa(359 - d, 180)].every((v, _, l) => v === l[0]), true);

  // uma foto deitada (3:2) não ocupa a vista toda: a moldura acompanha a foto, em pé nas vistas de cima e de baixo e
  // deitada nas dos lados
  const f = h.encaixe(300, 200, t);
  assert.deepEqual(f, { w: 120, h: 80 });
  const m2 = lerPngCinzaAlfa(h.moldura(360, { fw: f.w, fh: f.h }));
  assert.equal(m2.alfa(180, 60), 0, 'o meio da foto');
  assert.equal(m2.alfa(180, 10), 255, 'a faixa preta de cima (fora da foto)');
  assert.ok(m2.alfa(180, 23) > 100, 'a beirada de cima da foto some');
  assert.equal(m2.alfa(60, 180), 0);
  assert.equal(m2.alfa(10, 180), 255, 'na vista do oeste a foto está deitada: a faixa preta fica do lado');
  assert.equal(m2.alfa(60, 140), 0, 'e ocupa a altura toda');
  assert.ok(m2.alfa(60, 123) > 100 && m2.alfa(60, 123) < 255, 'a ponta dela, na beirada da vista, some como as outras bordas');
  const v = lerPngCinzaAlfa(h.molduraDaVista(120, f.w, f.h));
  assert.deepEqual([v.w, v.alfa(60, 60), v.alfa(60, 10)], [120, 0, 255]);
});

test('visibilidade: 0 fora, 1 dentro, e nunca passa desses limites', () => {
  for (const [dx, dy] of [[0, 0], [10, -5]]) assert.equal(h.visibilidade(dx, dy, 60, 60), 1);
  for (const [dx, dy] of [[60, 0], [0, -61], [59.9, 59.9], [200, 200]]) assert.equal(h.visibilidade(dx, dy, 60, 60), 0);
  for (let d = 0; d <= 70; d += 0.7) { const v = h.visibilidade(d, d / 3, 60, 40); assert.ok(v >= 0 && v <= 1); }
});

// ---------------------------------------------------------------------------
// De verdade: os pixels da foto, do vídeo e da foto que gira
// ---------------------------------------------------------------------------
// um mosaico em que cada quadro tem uma cor só dele: dá para saber de qual ponto da imagem veio cada ponto da tela
const NIVEIS = [30, 128, 226];
const corDoQuadro = (i, j) => [NIVEIS[i], NIVEIS[j], (i + j) % 2 ? 200 : 60];
/** Um PNG de `colunas` x `linhas` quadros de `q` pixels, feito a partir de um PPM (texto simples) pelo ImageMagick. */
function mosaico(nome, { colunas = 3, linhas = 3, q = 40 } = {}) {
  assert.ok(magick, 'ImageMagick não encontrado (GEMINI_CODE_EXIGIR_MIDIA=1)');
  const w = colunas * q;
  const alt = linhas * q;
  const corpo = Buffer.alloc(w * alt * 3);
  for (let y = 0; y < alt; y++) for (let x = 0; x < w; x++) corpo.set(corDoQuadro(Math.floor(x / q), Math.floor(y / q)), (y * w + x) * 3);
  const ppm = p(`${nome}.ppm`);
  fs.writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${w} ${alt}\n255\n`, 'latin1'), corpo]));
  execFileSync(magick, [`ppm:${ppm}`, `png:${p(nome)}`]);
  return p(nome);
}
/** Os pixels RGB de uma imagem (pelo ImageMagick) ou de um instante de um vídeo (pelo ffmpeg). */
function pixelsDaFoto(arquivo, lado) {
  const coder = imagem.CODER[path.extname(arquivo).toLowerCase()];
  const dados = execFileSync(magick, [`${coder}:${arquivo}`, '-depth', '8', 'rgb:-'], { maxBuffer: 64 * 1024 * 1024 });
  assert.equal(dados.length, lado * lado * 3, 'a imagem é o quadrado esperado');
  return (x, y) => [...dados.subarray((y * lado + x) * 3, (y * lado + x) * 3 + 3)];
}
function pixelsDoVideo(arquivo, lado, tempo = 0) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', arquivo, '-ss', String(tempo), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, String(r.stderr));
  assert.equal(r.stdout.length, lado * lado * 3, 'o quadro é o quadrado esperado');
  return (x, y) => [...r.stdout.subarray((y * lado + x) * 3, (y * lado + x) * 3 + 3)];
}
/**
 * Confere as quatro vistas: o meio de cada quadro do mosaico (colunas x linhas, encaixado na vista) precisa estar,
 * com a cor dele, no ponto que a conta do observador manda.
 */
function conferirVistas(pixel, g, { colunas = 3, linhas = 3, folga, oQue }) {
  const t = g.vista;
  const f = h.encaixe(colunas, linhas, t);
  const x0 = (t - f.w) / 2;
  const y0 = (t - f.h) / 2;
  for (const casa of g.casas) {
    for (let i = 0; i < colunas; i++) {
      for (let j = 0; j < linhas; j++) {
        const c = Math.floor(x0 + ((i + 0.5) * f.w) / colunas);
        const l = Math.floor(y0 + ((j + 0.5) * f.h) / linhas);
        const v = h.pontoNaVista(casa.nome, c, l, t);
        const cor = pixel(casa.x + v.x, casa.y + v.y);
        corDoQuadro(i, j).forEach((esperado, k) => perto(cor[k], esperado, folga, `${oQue}, vista ${casa.nome}, quadro ${i},${j}, canal ${'RGB'[k]}`));
      }
    }
  }
}
const preto = (cor, folga, msg) => cor.forEach((v) => assert.ok(v <= folga, `${msg}: ${cor}`));

test('foto de verdade: cada ponto cai onde o observador precisa, com a borda reta e com a borda sumindo', { skip: semMagick, timeout: 120000 }, async () => {
  const fonte = mosaico('mosaico.png');
  const r = await h.criar(fonte, { borda: 'reta', lado: 720 }, { cwd: PROJ });
  assert.equal(r.arquivo, p('mosaico-holograma.png'));
  assert.deepEqual([r.tipo, r.lado, r.vista], ['foto', 720, 240]);
  const g = h.grade(720);
  let pixel = pixelsDaFoto(r.arquivo, 720);
  conferirVistas(pixel, g, { folga: 6, oQue: 'borda reta' });
  for (const [x, y] of [[360, 360], [20, 20], [700, 20], [20, 700], [700, 700], [300, 300]]) preto(pixel(x, y), 0, `preto fora das vistas (${x},${y})`);
  assert.match(execFileSync(magick, [`png:${r.arquivo}`, '-format', '%z %[channels]', 'info:'], { encoding: 'utf8' }), /^8 /, '8 bits por canal');

  // borda suave (o padrão): o miolo igual, a beirada de cada vista no preto
  const s = await h.criar(fonte, { lado: 720 }, { cwd: PROJ });
  assert.equal(s.arquivo, p('mosaico-holograma-2.png'), 'nunca sobrescreve');
  assert.ok(s.passos.some((x) => /bordas sumindo/.test(x)));
  pixel = pixelsDaFoto(s.arquivo, 720);
  conferirVistas(pixel, g, { folga: 6, oQue: 'borda suave' });
  for (const casa of g.casas) {
    preto(pixel(casa.x + 1, casa.y + 120), 12, `a beirada da vista ${casa.nome} some`);
    preto(pixel(casa.x + 3, casa.y + 3), 3, `o canto da vista ${casa.nome} some`);
  }
  // a foto original não mudou
  assert.equal(execFileSync(magick, [`png:${fonte}`, '-format', '%w %h', 'info:'], { encoding: 'utf8' }).trim(), '120 120');
});

test('foto de verdade: uma foto deitada fica inteira, com as faixas pretas certas; logo transparente fica sobre preto', { skip: semMagick, timeout: 120000 }, async () => {
  const fonte = mosaico('deitada.png', { colunas: 3, linhas: 2, q: 60 });
  const r = await h.criar(fonte, { borda: 'reta', lado: 720 }, { cwd: PROJ });
  const g = h.grade(720);
  const pixel = pixelsDaFoto(r.arquivo, 720);
  conferirVistas(pixel, g, { colunas: 3, linhas: 2, folga: 6, oQue: 'foto deitada' });
  // a foto (240x160) fica no meio da vista: sobram 40 px pretos em cima e embaixo (nas vistas dos lados, à esquerda e à direita)
  for (const casa of g.casas) {
    for (const [c, l] of [[120, 10], [120, 229]]) {
      const v = h.pontoNaVista(casa.nome, c, l, 240);
      preto(pixel(casa.x + v.x, casa.y + v.y), 2, `faixa preta na vista ${casa.nome}`);
    }
  }
  // um logo com fundo transparente: o transparente vira preto (no holograma, preto é "nada")
  execFileSync(magick, ['-size', '90x90', 'xc:none', '-fill', 'rgb(250,10,10)', '-draw', 'rectangle 30,30 59,59', `png:${p('logo.png')}`]);
  const l = await h.criar('logo.png', { borda: 'reta', lado: 720 }, { cwd: PROJ });
  const px = pixelsDaFoto(l.arquivo, 720);
  preto(px(240 + 20, 0 + 20), 2, 'o transparente virou preto');
  const meio = px(240 + 120, 0 + 120);
  assert.ok(meio[0] > 230 && meio[1] < 30, `o desenho do logo continua: ${meio}`);
});

test('vídeo de verdade: as quatro vistas no vídeo, com o som, e cada ponto no lugar do observador', { skip: semOsDois, timeout: 180000 }, async () => {
  assert.ok(ffmpeg, 'ffmpeg não encontrado (GEMINI_CODE_EXIGIR_MIDIA=1)');
  const fonte = mosaico('quadros.png');
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', '1.5', '-i', fonte, '-f', 'lavfi', '-t', '1.5', '-i', 'sine=frequency=440',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', p('clipe.mp4')]);
  const r = await h.criar('clipe.mp4', { borda: 'reta', lado: 720 }, { cwd: PROJ });
  assert.equal(r.arquivo, p('clipe-holograma.mp4'));
  assert.equal(r.tipo, 'video');
  const inf = await require('../src/videoEdicao').info(r.arquivo);
  assert.deepEqual([inf.largura, inf.altura, inf.temAudio], [720, 720, true], 'quadrado, com o som do vídeo');
  perto(inf.duracao, 1.5, 0.2, 'a mesma duração');
  const g = h.grade(720);
  const pixel = pixelsDoVideo(r.arquivo, 720, 0.5);
  conferirVistas(pixel, g, { folga: 30, oQue: 'vídeo' });
  for (const [x, y] of [[360, 360], [20, 20], [700, 700]]) preto(pixel(x, y), 8, `preto fora das vistas (${x},${y})`);
  // com a borda suave, a beirada some
  const s = await h.criar('clipe.mp4', { lado: 720 }, { cwd: PROJ });
  assert.equal(s.arquivo, p('clipe-holograma-2.mp4'));
  const ps = pixelsDoVideo(s.arquivo, 720, 0.5);
  conferirVistas(ps, g, { folga: 30, oQue: 'vídeo com borda suave' });
  for (const casa of g.casas) preto(ps(casa.x + 2, casa.y + 120), 30, `a beirada da vista ${casa.nome} some`);
  // um vídeo sem som também sai (sem trilha de áudio)
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', '1', '-i', fonte, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', p('mudo.mp4')]);
  const m = await h.criar('mudo.mp4', { lado: 360 }, { cwd: PROJ });
  assert.equal((await require('../src/videoEdicao').info(m.arquivo)).temAudio, false);
});

test('foto que gira, de verdade: começa de frente, fica de lado um quarto de volta depois e volta', { skip: semOsDois, timeout: 180000 }, async () => {
  const fonte = mosaico('cartao.png');
  const r = await h.criar(fonte, { girar: true, segundos: 4, borda: 'reta', lado: 720 }, { cwd: PROJ });
  assert.equal(r.arquivo, p('cartao-holograma.mp4'));
  assert.deepEqual([r.tipo, r.duracao], ['video', 4]);
  const inf = await require('../src/videoEdicao').info(r.arquivo);
  assert.deepEqual([inf.largura, inf.altura, inf.temAudio], [720, 720, false]);
  perto(inf.duracao, 4, 0.15, 'a duração pedida');
  const g = h.grade(720);
  // no começo, de frente: igual à foto parada
  conferirVistas(pixelsDoVideo(r.arquivo, 720, 0), g, { folga: 30, oQue: 'giro, de frente' });
  // um quarto de volta (1 s): o cartão está de lado — os quadros da esquerda e da direita sumiram, em todas as vistas
  const lado = pixelsDoVideo(r.arquivo, 720, h.VOLTA_S / 4);
  for (const casa of g.casas) {
    for (const [c, l] of [[40, 120], [200, 120]]) {
      const v = h.pontoNaVista(casa.nome, c, l, 240);
      preto(lado(casa.x + v.x, casa.y + v.y), 30, `de lado, vista ${casa.nome}`);
    }
  }
  // meia volta (2 s): largura cheia de novo
  conferirVistas(pixelsDoVideo(r.arquivo, 720, h.VOLTA_S / 2), g, { folga: 30, oQue: 'giro, meia volta' });
});

test('entradas recusadas: formato, vídeo com "girar", arquivo que não existe, segredo e programa que falta', { skip: semMagick, timeout: 60000 }, async () => {
  await assert.rejects(h.criar('', {}, { cwd: PROJ }), /informe a foto ou o vídeo/);
  fs.writeFileSync(p('nota.txt'), 'oi');
  await assert.rejects(h.criar('nota.txt', {}, { cwd: PROJ }), /formato não suportado \(\.txt\)/);
  await assert.rejects(h.criar('clipe-que-gira.mp4', { girar: true }, { cwd: PROJ }), /"girar" é para foto/);
  await assert.rejects(h.criar('nao-existe.png', {}, { cwd: PROJ }), /não encontrad/i);
  const fonte = mosaico('ok.png');
  await assert.rejects(h.criar(fonte, {}, { cwd: PROJ, magick: null }), /instale o ImageMagick/);
  await assert.rejects(h.criar(fonte, { girar: true }, { cwd: PROJ, ffmpeg: null }), /precisa do ffmpeg/);
  fs.writeFileSync(p('v.mp4'), 'não é vídeo');
  await assert.rejects(h.criar('v.mp4', {}, { cwd: PROJ, ffmpeg: null }), /precisa do ffmpeg/);
  // a saída nunca vai para uma pasta protegida do gemini-code (a dos aliados: instruções, memória, conversas)
  const protegida = path.join(HOME, '.gemini-code', 'aliados');
  fs.mkdirSync(protegida, { recursive: true });
  await assert.rejects(h.criar(fonte, {}, { cwd: PROJ, saida: path.join(protegida, 'h.png') }), /protegido/);
  await assert.rejects(h.criar(fonte, { girar: true }, { cwd: PROJ, saida: path.join(protegida, 'h.mp4') }), /protegido/);
  assert.deepEqual(fs.readdirSync(protegida), []);
  // nada disso deixou pasta temporária para trás (as que o src/holograma.js cria vão para a pasta só deste arquivo)
  assert.equal(os.tmpdir(), TMP_PROPRIO);
  assert.deepEqual(fs.readdirSync(TMP_PROPRIO).filter((n) => n.startsWith('gemini-code-holograma-')), []);
});

test('os argumentos: formato explícito em cada arquivo, cores de iPhone convertidas e nenhum texto de fora no filtro', () => {
  const g = h.grade(720);
  const a = h.argsFoto('/x/foto.jpg', '/x/saida.png', { g, molduraPng: '/tmp/m.png', srgb: '/tmp/srgb.icc' });
  assert.equal(a[0], 'jpeg:/x/foto.jpg');
  assert.equal(a[a.length - 1], 'png:/x/saida.png');
  assert.ok(a.includes('png:/tmp/m.png'));
  assert.deepEqual(a.slice(1, 6), ['-delete', '1--1', '-auto-orient', '-profile', '/tmp/srgb.icc'], 'só o primeiro quadro, endireitada, em sRGB');
  assert.ok(a.indexOf('-auto-orient') < a.indexOf('-strip'), 'endireita antes de tirar o EXIF');
  for (const op of ['-flop', '-flip', '-transpose', '-transverse']) assert.equal(a.filter((x) => x === op).length, 1, op);
  const semLcms = h.argsFoto('/x/foto.jpg', '/x/saida.jpg', { g, manterPerfil: true });
  assert.ok(!semLcms.includes('-strip') && semLcms.includes('!icc,*'), 'sem como converter, o perfil de cor fica e a localização sai');
  assert.throws(() => h.argsFoto('/x/foto.svg', '/x/s.png', { g }), /use \.png/);
  const f = h.filtroVideo({ g, entradaMoldura: 1 });
  for (const op of ['hflip', 'vflip', 'transpose=0', 'transpose=3']) assert.ok(f.includes(op), op);
  assert.match(f, /pad=720:720:240:0:color=black/);
  assert.match(f, /overlay=240:480/);
  assert.match(f, /\[q3\]\[1:v\]overlay=0:0,format=yuv420p\[v\]$/);
  assert.match(h.filtroVideo({ g, sdr: 'zscale=t=linear' }), /^\[0:v\]zscale=t=linear,scale=240:240/);
  assert.match(h.filtroVideo({ g, girar: true, segundos: 6 }), /cos\(2\*PI\*t\/4\).*d=6\[fundo\]/);
});

// ---------------------------------------------------------------------------
// A pirâmide
// ---------------------------------------------------------------------------
test('medidas da pirâmide: 6 cm de tela dá o molde conhecido (1 x 6 x 3,5), e os lados ficam a 45°', () => {
  const m = h.medidasDaPiramide(6);
  perto(m.menor, 1, 1e-9, 'lado menor');
  perto(m.maior, 6, 1e-9, 'lado maior');
  perto(m.altura, 3.5355, 1e-3, 'altura do trapézio');
  perto(m.emPe, 2.5, 1e-9, 'altura montada');
  // 45°: o lado sobe o mesmo tanto que avança
  perto(m.emPe, (m.maior - m.menor) / 2, 1e-9, '45 graus');
  perto(m.altura ** 2, m.emPe ** 2 + ((m.maior - m.menor) / 2) ** 2, 1e-9, 'Pitágoras na face');
  perto(m.lateral ** 2, m.altura ** 2 + ((m.maior - m.menor) / 2) ** 2, 1e-9, 'Pitágoras no lado inclinado');
  // o lado da pirâmide cobre as vistas: elas vão de tela/6 a tela/2 do centro
  assert.ok(m.menor / 2 <= m.tela / 6 && m.maior / 2 >= m.tela / 2);
  assert.equal(h.medidasDaPiramide('6,5').tela, 6.5, 'vírgula decimal');
  assert.equal(h.medidasDaPiramide().tela, 6.5, 'o padrão é um celular comum');
  for (const ruim of [0, 2, 101, 'grande', NaN]) assert.throws(() => h.medidasDaPiramide(ruim), /entre 3 e 100 cm/);
  const texto = h.textoDoMolde(h.medidasDaPiramide(6.5)).join('\n');
  assert.match(texto, /lado menor 1,1 cm · lado maior 6,5 cm · altura entre os dois 3,8 cm/);
  assert.match(texto, /ponta MENOR da pirâmide no centro da tela/);
});

test('molde .svg: em leque até caber na folha, uma face só depois, e nada quando não cabe; as medidas batem em milímetros', () => {
  const pontosDe = (svg) => /<polygon points="([^"]+)"/.exec(svg)[1].split(' ').map((q) => q.split(',').map(Number));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const m = h.medidasDaPiramide(6.5);
  const leque = h.svgDoMolde(m);
  const q = pontosDe(leque);
  assert.equal(q.length, 10, 'quatro faces em leque: 5 cantos de fora e 5 de dentro');
  for (let i = 0; i < 4; i++) {
    perto(dist(q[i], q[i + 1]), 65, 0.03, `lado maior da face ${i + 1} (mm)`);
    perto(dist(q[9 - i], q[8 - i]), 65 / 6, 0.03, `lado menor da face ${i + 1} (mm)`);
    perto(dist(q[i], q[9 - i]), m.lateral * 10, 0.03, `lado inclinado ${i + 1} (mm)`);
  }
  assert.equal((leque.match(/stroke-dasharray/g) || []).length, 3, 'três dobras');
  const [, w, alt] = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(leque);
  assert.ok(Number(w) <= 210 && Number(alt) <= 297, `cabe numa folha A4: ${w} x ${alt}`);
  assert.equal(/viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(leque).slice(1).join(' '), `${w} ${alt}`, 'uma unidade do desenho = 1 mm');
  for (const ponto of q) assert.ok(ponto[0] >= 0 && ponto[0] <= Number(w) && ponto[1] >= 0 && ponto[1] <= Number(alt), 'o desenho fica dentro da folha');
  // a linha de conferência mede 50 mm
  const linha = /<line x1="([\d.]+)" y1="22" x2="([\d.]+)" y2="22"/.exec(leque);
  assert.equal(Number(linha[2]) - Number(linha[1]), 50);
  assert.ok(!/<script|href|<image|<foreignObject/i.test(leque), 'só desenho e texto fixo');

  const uma = h.svgDoMolde(h.medidasDaPiramide(13));
  const u = pontosDe(uma);
  assert.equal(u.length, 4, 'uma face só');
  perto(dist(u[0], u[1]), 130 / 6, 0.03, 'lado menor (mm)');
  perto(dist(u[2], u[3]), 130, 0.03, 'lado maior (mm)');
  assert.match(uma, /Corte QUATRO iguais/);
  assert.equal(h.svgDoMolde(h.medidasDaPiramide(60)), null, 'maior que a folha: só as medidas');
});

test('molde: grava um arquivo novo (nunca sobrescreve), recusa caminho protegido e avisa quando não cabe na folha', () => {
  const r = h.molde({ tela: 6.5 }, { cwd: PROJ });
  assert.equal(r.svg, p('molde-piramide.svg'));
  assert.match(fs.readFileSync(r.svg, 'utf8'), /^<\?xml[^\n]+\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  const r2 = h.molde({}, { cwd: PROJ });
  assert.equal(r2.svg, p('molde-piramide-2.svg'), 'o primeiro continua lá');
  assert.equal(h.molde({ tela: 7 }, { cwd: PROJ, saida: 'meu molde' }).svg, p('meu molde.svg'));
  const grande = h.molde({ tela: 80 }, { cwd: PROJ });
  assert.equal(grande.svg, null);
  assert.match(grande.linhas.join('\n'), /não cabe numa folha/);
  const protegida = path.join(HOME, '.gemini-code', 'aliados');
  fs.mkdirSync(protegida, { recursive: true });
  assert.throws(() => h.molde({}, { cwd: PROJ, saida: path.join(protegida, 'molde.svg') }), /protegido/);
  assert.deepEqual(fs.readdirSync(protegida), []);
  assert.throws(() => h.molde({ tela: 1 }, { cwd: PROJ }), /entre 3 e 100/);
});

// ---------------------------------------------------------------------------
// O comando e as ferramentas
// ---------------------------------------------------------------------------
test('comando: ajuda, molde, opção desconhecida e o que fazer depois de criar', async () => {
  const texto = (r) => r.linhas.map((l) => l.texto).join('\n');
  assert.match(texto(await comandos.executar([])), /Holograma de pirâmide/);
  assert.equal((await comandos.executar(['ajuda'])).codigo, 0);
  // v0.93.0: numa pasta só dele: o nome ("-3") dependia dos moldes que o teste anterior deixou na mesma pasta, e
  // rodado sozinho (ou depois de uma falha naquele) o teste falhava sem nada de errado no comando
  const pasta = fs.mkdtempSync(path.join(PROJ, 'comando-'));
  const m = await comandos.executar(['molde', '--tela', '7'], { cwd: pasta });
  assert.equal(m.codigo, 0);
  assert.match(texto(m), /tela de 7,0 cm[\s\S]*Molde em tamanho real: molde-piramide\.svg/);
  assert.ok(fs.statSync(path.join(pasta, 'molde-piramide.svg')).size > 0);
  for (const [args, erro] of [
    [['foto.png', '--x', '1'], /opção desconhecida: --x/],
    [['a.png', 'b.png'], /um arquivo só/],
    [['--girar'], /informe a foto ou o vídeo/],
    [['a.png', '--tela', '6'], /--tela é do molde/],
    [['a.png', '--lado'], /falta o valor de --lado/],
    [['molde', 'sobra'], /não entendi "sobra"/],
    [['molde', '--tela', '500'], /entre 3 e 100/],
  ]) {
    const r = await comandos.executar(args, { cwd: PROJ });
    assert.equal(r.codigo, 1, args.join(' '));
    assert.match(texto(r), erro);
  }
  const pedidos = [];
  const criar = async (arquivo, opcoes, onde) => { pedidos.push({ arquivo, opcoes, onde }); return { arquivo: path.join(PROJ, 'x-holograma.mp4'), passos: ['quatro vistas', 'girando'] }; };
  const r = await comandos.executar(['x.png', '--girar', '--segundos', '5', '--borda', 'reta', '--saida', 'y'], { cwd: PROJ, criar });
  assert.equal(r.codigo, 0);
  assert.deepEqual(pedidos, [{ arquivo: 'x.png', opcoes: { girar: true, segundos: '5', lado: undefined, borda: 'reta' }, onde: { saida: 'y', cwd: PROJ } }]);
  assert.match(texto(r), /Holograma criado: x-holograma\.mp4\nquatro vistas; girando\nPara ver: abra em tela cheia/);
});

test('comando de verdade no terminal: cria o holograma, mostra o molde e sai com erro quando não dá', { skip: semMagick, timeout: 120000 }, () => {
  mosaico('cli.png');
  const rodar = (...args) => spawnSync(process.execPath, [CLI, 'holograma', ...args], { cwd: PROJ, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  let r = rodar('cli.png', '--lado', '360');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Holograma criado: cli-holograma\.png/);
  assert.ok(fs.existsSync(p('cli-holograma.png')));
  r = rodar('molde', '--tela', '6', '--saida', 'cli-molde');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /lado menor 1,0 cm · lado maior 6,0 cm · altura entre os dois 3,5 cm/);
  assert.ok(fs.existsSync(p('cli-molde.svg')));
  r = rodar('nada.png');
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /Erro: /);
  assert.match(spawnSync(process.execPath, [CLI, 'help'], { encoding: 'utf8' }).stdout, /gemini-code holograma FOTO_OU_VIDEO/);
});

test('ferramentas: "imagem" faz o holograma da foto e o molde; "video" faz o do vídeo; cada uma manda para a outra o que não é dela', { skip: semMagick, timeout: 120000 }, async () => {
  const imagemTools = require('../src/tools/imagemTools');
  const midiaTools = require('../src/tools/midiaTools');
  const tools = require('../src/tools');
  assert.ok((await tools.getAllDeclarations()).find((d) => d.name === 'imagem').parameters.properties.acao.enum.includes('holograma'), 'o chat comum já tem');
  mosaico('tool.png');
  const antes = process.cwd();
  const perguntas = [];
  imagemTools._testar({ ask: async (q) => { perguntas.push(q); return 'n'; } });
  const criados = [];
  const parar = require('../src/midiaGerada').observar((f) => criados.push(f));
  process.chdir(PROJ);
  try {
    const r = await imagemTools.execute('imagem', { acao: 'holograma', arquivo: 'tool.png' });
    assert.match(r, /^Holograma criado \(sem IA\): tool-holograma\.png \(quatro vistas de 360x360.*\)\. Para ver: /);
    assert.deepEqual(criados.map((f) => path.basename(f)), ['tool-holograma.png'], 'o modo site mostra o resultado na página');
    assert.match(await imagemTools.execute('imagem', { acao: 'holograma' }), /precisa de "arquivo"/);
    assert.match(await imagemTools.execute('imagem', { acao: 'holograma', arquivo: 'clipe.mp4' }), /ferramenta "video" com acao "holograma"/);
    assert.match(await imagemTools.execute('imagem', { acao: 'holograma', arquivo: 'tool.png', borda: 'torta' }), /^Erro: borda: use suave ou reta/);
    const m = await imagemTools.execute('imagem', { acao: 'molde_holograma', tela_cm: 6 });
    assert.match(m, /lado menor 1,0 cm[\s\S]*Molde em tamanho real \(imprimir em 100%\): molde-piramide-\d+\.svg/);
    assert.match(await imagemTools.execute('imagem', { acao: 'molde_holograma', tela_cm: 900 }), /^Erro: a largura da tela/);
    assert.deepEqual(perguntas, [], 'sem IA e dentro do projeto: não pergunta nada');
    // a ferramenta "video": só vídeo
    assert.match(await midiaTools.execute('video', { acao: 'holograma', arquivo: 'tool.png' }), /ferramenta "imagem" com acao "holograma"/);
    assert.match(await midiaTools.execute('video', { acao: 'holograma' }), /precisa de "arquivo" com um vídeo/);
    const pedidos = [];
    midiaTools._testar({ holograma: () => ({ criar: async (arquivo, opcoes, onde) => { pedidos.push({ arquivo, opcoes, onde }); return { arquivo: p('v-holograma.mp4'), passos: ['quatro vistas'] }; } }) });
    fs.writeFileSync(p('v.mp4'), 'x');
    const v = await midiaTools.execute('video', { acao: 'holograma', arquivo: 'v.mp4', borda: 'reta' });
    assert.match(v, /^Holograma criado: v-holograma\.mp4 \(quatro vistas\)\. Para ver: /);
    assert.deepEqual(pedidos, [{ arquivo: 'v.mp4', opcoes: { borda: 'reta' }, onde: { saida: undefined } }]);
    assert.equal(criados.length, 2, 'o vídeo também vai para a página');
  } finally {
    process.chdir(antes);
    parar();
    midiaTools._testar({ holograma: () => require('../src/holograma') });
  }
});

// ---------------------------------------------------------------------------
// A página: as mesmas quatro vistas no canvas
// ---------------------------------------------------------------------------
test('página: as matrizes do canvas levam cada ponto para o mesmo lugar que a conta do observador', () => {
  const vm = require('vm');
  const ctx = { window: {}, URL, TextDecoder, setTimeout, clearTimeout };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'comum.js'), 'utf8'), ctx);
  const vistas = ctx.window.GeminiSite.VISTAS_HOLOGRAMA;
  assert.deepEqual(Array.from(vistas, (v) => [v.nome, v.col, v.lin]), h.VISTAS.map((v) => [v.nome, v.col, v.lin]), 'as mesmas casas, na mesma ordem');
  const t = 120;
  for (const v of vistas) {
    const [a, b, c, d, e, f] = v.m(t);
    for (const [x, y] of [[0, 0], [119, 0], [0, 119], [119, 119], [17, 88], [60, 60]]) {
      // o centro do pixel, pela transformação do canvas: x' = a·x + c·y + e; y' = b·x + d·y + f
      const cx = x + 0.5;
      const cy = y + 0.5;
      assert.deepEqual({ x: Math.floor(a * cx + c * cy + e), y: Math.floor(b * cx + d * cy + f) }, h.pontoNaVista(v.nome, x, y, t), `${v.nome}: ponto ${x},${y}`);
    }
  }
});

const { Navegador, acharNavegador } = require('../src/navegador');
const semNavegador = acharNavegador() ? false : 'nenhum Chrome/Chromium instalado';

test('navegador real: o botão "Holograma" do modo voz mostra a esfera em quatro vistas num fundo preto, com a tela acesa; sair volta ao normal', { skip: semNavegador, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const TOKEN = 'token-de-teste-holograma-1234567890';
  const chaves = { estado: () => ({ configurada: true, precisa: false, protegida: false }), validar: async () => true, salvar: () => {} };
  const pedidos = [];
  const conversar = async (texto, o) => { pedidos.push(texto); o.onText('Certo.'); return { texto: 'Certo.', historico: [...o.historico] }; };
  const s = site.criarServidorSite({ token: TOKEN, pasta: PROJ, chaves, conversar });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { s.servidor.closeAllConnections?.(); s.servidor.close(r); }));
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const pagina = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    // v0.84.0: a exceção de verdade (o CI só mostrava "Uncaught")
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const esperar = async (expr, ms = 10000) => {
    const ate = Date.now() + ms;
    while (Date.now() < ate) { try { if (await pagina(expr)) return true; } catch { /* trocando de página */ } await dormir(100); }
    return false;
  };
  // a trava da tela e a voz do navegador, de mentira (o teste não tem tela de verdade nem microfone)
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__travas = 0; window.__soltas = 0; window.__ouvindo = 0;
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async (tipo) => {
      if (tipo !== 'screen') throw new Error('tipo');
      window.__travas++;
      const alvo = new EventTarget();
      alvo.release = async () => { window.__soltas++; alvo.dispatchEvent(new Event('release')); };
      return alvo;
    } } });
    window.SpeechRecognition = class { start() { window.__ouvindo++; setTimeout(() => { this.onstart && this.onstart(); }, 20); } stop() {} abort() { this.onend && this.onend(); } };
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.resolve({ getTracks: () => [{ stop() {} }] });
  ` });
  await nav.abrir(`http://127.0.0.1:${s.servidor.address().port}/#t=${TOKEN}`);
  assert.ok(await esperar("document.getElementById('estado').textContent === 'Toque no microfone para falar'"), 'a página abriu');
  assert.equal(await pagina("document.getElementById('btn-holo').getAttribute('aria-pressed')"), 'false');

  await pagina("document.getElementById('btn-holo').click()");
  assert.ok(await esperar("document.getElementById('app').dataset.holo === 'true'"));
  assert.equal(await pagina("document.getElementById('btn-holo').getAttribute('aria-pressed')"), 'true');
  assert.equal(await pagina("document.getElementById('btn-holo').textContent"), 'Sair do holograma');
  assert.equal(await pagina('document.body.classList.contains("holo")'), true);
  assert.match(await pagina("document.getElementById('estado').textContent"), /Deite o aparelho e ponha a pirâmide no centro/);
  assert.ok(await esperar('window.__travas === 1'), 'pediu para manter a tela acesa');
  // o que acende a tela à toa sai: a marca, os outros botões, a caixa de texto e o painel da resposta
  const escondidos = await pagina(`['.marca', '#btn-chat', '#btn-continuo', '#btn-historico', '.entrada', '#painel'].map((q) => getComputedStyle(document.querySelector(q)).display)`);
  assert.deepEqual(escondidos, ['none', 'none', 'none', 'none', 'none', 'none']);
  assert.equal(await pagina("getComputedStyle(document.body).backgroundColor"), 'rgb(0, 0, 0)', 'fundo preto');
  // a esfera ocupa a tela toda, e o desenho tem as quatro vistas em volta do centro (o centro e os cantos ficam pretos)
  await dormir(400);
  // lê as quatro vistas do canvas e desfaz a conta de cada uma (a do observador, escrita aqui de novo): as quatro
  // precisam dar exatamente a mesma esfera, ponto a ponto
  const leitura = await pagina(`(() => {
    const c = document.getElementById('orbe');
    const r = c.getBoundingClientRect();
    const ctx = c.getContext('2d');
    const T = Math.floor(Math.min(c.width, c.height) / 3);
    const X0 = Math.floor((c.width - T * 3) / 2);
    const Y0 = Math.floor((c.height - T * 3) / 2);
    const casa = (col, lin) => ctx.getImageData(X0 + col * T, Y0 + lin * T, T, T).data;
    const brilho = (d) => { let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return Math.round(s / (d.length / 4)); };
    const u = T - 1;
    const de = { norte: (x, y) => [u - x, y], sul: (x, y) => [x, u - y], oeste: (x, y) => [y, x], leste: (x, y) => [u - y, u - x] };
    const dados = { norte: casa(1, 0), sul: casa(1, 2), oeste: casa(0, 1), leste: casa(2, 1) };
    const diferentes = {};
    let comCor = 0;
    for (const nome of Object.keys(dados)) {
      diferentes[nome] = 0;
      for (let y = 0; y < T; y += 3) {
        for (let x = 0; x < T; x += 3) {
          const [nx, ny] = de.norte(x, y);
          const [vx, vy] = de[nome](x, y);
          const a = (ny * T + nx) * 4;
          const b = (vy * T + vx) * 4;
          if (nome === 'norte' && dados.norte[a] + dados.norte[a + 1] + dados.norte[a + 2] > 60) comCor++;
          for (let k = 0; k < 4; k++) if (dados.norte[a + k] !== dados[nome][b + k]) { diferentes[nome]++; break; }
        }
      }
    }
    // a esfera não é simétrica (o brilho fica em cima, à esquerda): dá para saber se uma vista está virada errado
    const cima = (x, y) => { const a = (y * T + (u - x)) * 4; return dados.norte[a] + dados.norte[a + 1] + dados.norte[a + 2]; };
    const q = Math.round(T * 0.42);
    return {
      tela: [r.width === innerWidth, r.height === innerHeight], T, comCor, diferentes,
      brilhos: [brilho(dados.norte), brilho(casa(1, 1)), brilho(casa(0, 0)), brilho(casa(2, 0)), brilho(casa(0, 2)), brilho(casa(2, 2))],
      assimetria: [cima(q, q), cima(T - 1 - q, T - 1 - q)],
    };
  })()`);
  assert.deepEqual(leitura.tela, [true, true], 'o canvas cobre a tela');
  assert.ok(leitura.T >= 60, `a vista tem tamanho (${leitura.T})`);
  assert.ok(leitura.comCor > 50, `a vista do norte tem a esfera (${leitura.comCor} pontos com cor)`);
  assert.deepEqual(leitura.diferentes, { norte: 0, sul: 0, oeste: 0, leste: 0 }, 'desfeita a conta de cada vista, as quatro são a mesma esfera, ponto a ponto');
  assert.ok(leitura.brilhos[0] > 20, 'a esfera aparece');
  assert.deepEqual(leitura.brilhos.slice(1), [0, 0, 0, 0, 0], 'o centro (onde a pirâmide apoia) e os cantos ficam pretos');
  assert.ok(leitura.assimetria[0] > leitura.assimetria[1], `o desenho não é simétrico, então a conferência acima vale (${leitura.assimetria})`);

  // com a pirâmide em cima, o toque na tela é o microfone
  await pagina("document.getElementById('orbe').click()");
  assert.ok(await esperar('window.__ouvindo === 1'), 'tocar na tela começou a ouvir');
  assert.ok(await esperar("document.getElementById('app').dataset.estado === 'ouvindo'"));
  await pagina("document.getElementById('orbe').click()");
  assert.ok(await esperar("document.getElementById('app').dataset.estado === 'ocioso'"), 'tocar de novo para de ouvir');

  // sair: tudo volta, e a tela pode apagar de novo
  await pagina("document.getElementById('btn-holo').click()");
  assert.ok(await esperar("!document.getElementById('app').dataset.holo"));
  assert.ok(await esperar('window.__soltas === 1'), 'soltou a trava da tela');
  assert.equal(await pagina("document.getElementById('btn-holo').textContent"), 'Holograma');
  assert.equal(await pagina('document.body.classList.contains("holo")'), false);
  assert.equal(await pagina("getComputedStyle(document.querySelector('.entrada')).display"), 'flex');
  assert.equal(await pagina("document.getElementById('estado').textContent"), 'Toque no microfone para falar');
  // fora do holograma, tocar na esfera não liga o microfone
  await pagina("document.getElementById('orbe').click()");
  await dormir(150);
  assert.equal(await pagina('window.__ouvindo'), 1);
  assert.deepEqual(pedidos, []);

  // v0.84.0: desligar e ligar de novo na mesma hora. O pedido novo espera a saída da tela cheia anterior terminar;
  // antes ele via a tela ainda cheia e nem pedia, e o holograma voltava sem tela cheia
  await pagina("document.getElementById('btn-holo').click()");
  assert.ok(await esperar('document.fullscreenElement === document.documentElement'), 'o holograma entra em tela cheia');
  await pagina("document.getElementById('btn-holo').click(); document.getElementById('btn-holo').click()");
  await dormir(800);
  assert.deepEqual(await pagina("[document.getElementById('app').dataset.holo, document.fullscreenElement === document.documentElement]"), ['true', true],
    'voltou ligado e em tela cheia');
  await pagina("document.getElementById('btn-holo').click()");
  assert.ok(await esperar("!document.fullscreenElement && !document.getElementById('app').dataset.holo"), 'e sai normalmente');
});

// v0.57.1: o botão "Tela cheia" das fotos e vídeos da conversa — é por ele que se vê o holograma no próprio site
test('navegador real: "Tela cheia" numa foto e num vídeo da conversa — fundo preto, vídeo em repetição, tela acesa; tocar ou Esc fecha', { skip: semNavegador, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const midiaGerada = require('../src/midiaGerada');
  const TOKEN = 'token-de-teste-tela-cheia-1234567890';
  const chaves = { estado: () => ({ configurada: true, precisa: false, protegida: false }), validar: async () => true, salvar: () => {} };
  const pasta = fs.mkdtempSync(path.join(PROJ, 'site-'));
  // uma foto de verdade (o PNG que o próprio holograma monta) e um arquivo de vídeo qualquer
  fs.writeFileSync(path.join(pasta, 'logo-holograma.png'), h.moldura(360));
  fs.writeFileSync(path.join(pasta, 'danca-holograma.mp4'), Buffer.alloc(2048, 7));
  const conversar = async (texto, o) => {
    midiaGerada.registrar(path.join(pasta, 'logo-holograma.png'));
    midiaGerada.registrar(path.join(pasta, 'danca-holograma.mp4'));
    o.onText('Holograma pronto.');
    return { texto: 'Holograma pronto.', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Holograma pronto.' }] }] };
  };
  const s = site.criarServidorSite({ token: TOKEN, pasta, chaves, conversar });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { s.servidor.closeAllConnections?.(); s.servidor.close(r); }));
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const pagina = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    // v0.84.0: a exceção de verdade (o CI só mostrava "Uncaught")
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const esperar = async (expr, ms = 10000) => {
    const ate = Date.now() + ms;
    while (Date.now() < ate) { try { if (await pagina(expr)) return true; } catch { /* trocando de página */ } await dormir(100); }
    return false;
  };
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__travas = 0; window.__soltas = 0;
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__travas++; return { release: async () => { window.__soltas++; } }; } } });
  ` });
  await nav.abrir(`http://127.0.0.1:${s.servidor.address().port}/chat#t=${TOKEN}`);
  assert.ok(await nav.esperarTexto('Como posso ajudar', 10000), 'a página subiu');
  await pagina("document.getElementById('texto').value = 'faz um holograma do logo'");
  await pagina("document.getElementById('btn-enviar').click()");
  assert.ok(await nav.esperarTexto('Holograma pronto', 10000), 'a resposta chegou');
  assert.ok(await esperar("document.querySelectorAll('.midia-cheia').length === 2"), 'a foto e o vídeo ganharam o botão "Tela cheia"');
  assert.deepEqual(await pagina("[...document.querySelectorAll('.midia-cheia')].map((b) => b.textContent)"), ['Tela cheia', 'Tela cheia']);
  assert.equal(await pagina("document.querySelector('.cheia')"), null, 'nada aberto ainda');

  // a foto
  await pagina("document.querySelector('.midia-imagem .midia-cheia').click()");
  assert.ok(await esperar("!!document.querySelector('.cheia img.cheia-conteudo')"), 'abriu');
  const foto = await pagina(`(() => {
    const f = document.querySelector('.cheia');
    const img = f.querySelector('img');
    const st = getComputedStyle(f);
    return { fundo: st.backgroundColor, fixo: st.position, cobre: [f.getBoundingClientRect().width === innerWidth, f.getBoundingClientRect().height === innerHeight],
      mesma: img.src === document.querySelector('.midia-imagem img.midia-conteudo').src, blob: img.src.startsWith('blob:'), dica: f.querySelector('.cheia-dica').textContent };
  })()`);
  assert.deepEqual(foto, { fundo: 'rgb(0, 0, 0)', fixo: 'fixed', cobre: [true, true], mesma: true, blob: true, dica: 'Toque para sair' });
  assert.ok(await esperar("document.querySelector('.cheia img').naturalWidth === 360"), 'a imagem carregou de verdade');
  assert.ok(await esperar('window.__travas === 1'), 'pediu para manter a tela acesa');
  await pagina("document.querySelector('.cheia').click()");
  assert.ok(await esperar("!document.querySelector('.cheia')"), 'tocar fecha');
  assert.ok(await esperar('window.__soltas === 1'), 'e solta a tela');

  // o vídeo: sem controles (luz na tela vira reflexo), em repetição; Esc fecha
  await pagina("document.querySelector('.midia-video .midia-cheia').click()");
  assert.ok(await esperar("!!document.querySelector('.cheia video.cheia-conteudo')"));
  assert.deepEqual(await pagina("(() => { const v = document.querySelector('.cheia video'); return [v.loop, v.controls, v.autoplay, v.src.startsWith('blob:')]; })()"), [true, false, true, true]);
  assert.ok(await esperar('window.__travas === 2'));
  await pagina("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  assert.ok(await esperar("!document.querySelector('.cheia')"), 'Esc fecha');
  assert.ok(await esperar('window.__soltas === 2'));
  // fechado, o Esc volta a ser da página, e nada ficou para trás
  assert.equal(await pagina("document.querySelectorAll('.cheia').length"), 0);
  assert.equal(await pagina("document.querySelectorAll('.midia-cheia').length"), 2, 'os cartões continuam na conversa');

  // v0.84.0: fechar uma e abrir outra na mesma hora (o CI pegou o vídeo fechando sozinho aqui em cima). O Chrome aceitava
  // o pedido novo enquanto a tela cheia anterior ainda saía, e a saída que chegava depois tirava a nova junto
  const fechamentos = {
    toque: "document.querySelector('.cheia').click()",
    Esc: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))",
  };
  for (const [como, fecharCom] of Object.entries(fechamentos)) {
    await pagina("document.querySelector('.midia-imagem .midia-cheia').click()");
    assert.ok(await esperar("document.fullscreenElement === document.querySelector('.cheia')"), `a foto entrou em tela cheia (${como})`);
    await pagina(`${fecharCom}; document.querySelector('.midia-video .midia-cheia').click()`);
    await dormir(800);
    assert.deepEqual(await pagina("[document.querySelectorAll('.cheia').length, !!document.querySelector('.cheia video'), document.fullscreenElement === document.querySelector('.cheia')]"),
      [1, true, true], `fechada a foto com ${como}, o vídeo aberto logo depois continua, em tela cheia`);
    await pagina("document.querySelector('.cheia').click()");
    assert.ok(await esperar("!document.querySelector('.cheia') && !document.fullscreenElement"), `e fecha normalmente (${como})`);
  }
  assert.ok(await esperar('window.__travas === 6 && window.__soltas === 6'), 'cada trava da tela foi solta');
});
