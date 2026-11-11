// src/holograma.js (v0.56.0) — holograma de pirâmide com o celular deitado (o "fantasma de Pepper")
//   foto   -> uma imagem quadrada com as quatro vistas em volta do centro (ImageMagick)
//   vídeo  -> um vídeo quadrado com as quatro vistas (ffmpeg)
//   foto + girar -> um vídeo em que a foto gira como um cartão (ImageMagick + ffmpeg)
//   molde  -> as medidas da pirâmide para a tela do aparelho e um .svg em tamanho real para imprimir
// Como funciona: o celular fica deitado, com a tela para cima, e uma pirâmide transparente de quatro lados fica em pé
// no centro, com a ponta menor para baixo. Cada lado, inclinado a 45°, reflete para quem olha de frente o pedaço da
// tela que está embaixo dele — e a imagem parece flutuar dentro da pirâmide.
// A conta de cada vista (tela vista de cima, norte = o topo da tela; "lado de cima" da vista = o que fica longe do
// centro, porque o que está mais longe do centro aparece mais alto no reflexo):
//   norte  espelhada na horizontal        sul    espelhada na vertical
//   oeste  transposta (diagonal principal) leste  transposta pela outra diagonal
// Espelhadas porque um espelho inverte a imagem: assim um texto aparece legível de qualquer um dos quatro lados.
// Tudo local (sem IA, sem custo), com as travas de src/imagem.js e src/video.js: formato explícito, entrada conferida,
// saída sempre num arquivo novo, fora das áreas protegidas. Nenhum texto da pessoa ou do modelo entra num filtro.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const LADO_PADRAO = 1080;
const LADO_MIN = 360;
const LADO_MAX = 2160;
const BORDAS = ['suave', 'reta'];
const SEGUNDOS_PADRAO = 8;
const SEGUNDOS_MAX = 60;
const VOLTA_S = 4; // "girar": uma volta a cada 4 s
const FPS_GIRAR = 30;

// col/lin: a casa da vista numa grade 3x3 (o centro, onde a pirâmide apoia, fica vazio)
const VISTAS = Object.freeze([
  Object.freeze({ nome: 'norte', magick: '-flop', ffmpeg: 'hflip', col: 1, lin: 0 }),
  Object.freeze({ nome: 'sul', magick: '-flip', ffmpeg: 'vflip', col: 1, lin: 2 }),
  Object.freeze({ nome: 'oeste', magick: '-transpose', ffmpeg: 'transpose=0', col: 0, lin: 1 }),
  Object.freeze({ nome: 'leste', magick: '-transverse', ffmpeg: 'transpose=3', col: 2, lin: 1 }),
]);

/** O quadrado e as quatro casas. O lado vira múltiplo de 6 (cada vista com lado par, como o vídeo pede). */
function grade(lado = LADO_PADRAO) {
  const n = Number(lado);
  if (!Number.isFinite(n) || n < LADO_MIN || n > LADO_MAX) throw new Error(`o lado do holograma precisa ficar entre ${LADO_MIN} e ${LADO_MAX} pixels.`);
  const vista = 2 * Math.round(n / 6);
  return { lado: vista * 3, vista, casas: VISTAS.map((v) => ({ ...v, x: v.col * vista, y: v.lin * vista })) };
}

/**
 * Onde o ponto (c, l) da imagem original vai parar dentro da vista (as duas com lado `t`). É a mesma conta que o
 * ImageMagick e o ffmpeg fazem com as operações de VISTAS; fica aqui para os testes conferirem as três juntas.
 */
function pontoNaVista(nome, c, l, t) {
  const u = t - 1;
  if (nome === 'norte') return { x: u - c, y: l };
  if (nome === 'sul') return { x: c, y: u - l };
  if (nome === 'oeste') return { x: l, y: c };
  if (nome === 'leste') return { x: u - l, y: u - c };
  throw new Error(`vista desconhecida: ${nome}`);
}

// ---------------------------------------------------------------------------
// A moldura: um PNG preto com transparência que apaga a borda de cada vista aos poucos (a foto deixa de parecer um
// quadrado solto no ar). Feita aqui, sem depender de nenhum programa, e usada igual na foto e no vídeo.
// ---------------------------------------------------------------------------
const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABELA_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pedacoPng(tipo, dados) {
  const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
  const saida = Buffer.alloc(8 + dados.length + 4);
  saida.writeUInt32BE(dados.length, 0);
  corpo.copy(saida, 4);
  saida.writeUInt32BE(crc32(corpo), 8 + dados.length);
  return saida;
}
/** PNG de 8 bits em tons de cinza com transparência. `pixels`: 2 bytes por ponto (cinza, alfa), linha a linha. */
function pngCinzaAlfa(largura, altura, pixels) {
  if (pixels.length !== largura * altura * 2) throw new Error('pngCinzaAlfa: tamanho dos pixels não confere.');
  const linha = largura * 2;
  const bruto = Buffer.alloc((linha + 1) * altura); // cada linha começa com o byte do filtro (0 = nenhum)
  for (let y = 0; y < altura; y++) pixels.copy(bruto, y * (linha + 1) + 1, y * linha, (y + 1) * linha);
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(altura, 4);
  cabecalho[8] = 8; // bits por canal
  cabecalho[9] = 4; // cinza + alfa
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pedacoPng('IHDR', cabecalho), pedacoPng('IDAT', zlib.deflateSync(bruto, { level: 6 })), pedacoPng('IEND', Buffer.alloc(0)),
  ]);
}

const FAIXA_BORDA = 0.12; // a borda some ao longo de 12% do lado menor da imagem
const RAIO_CANTO = 0.2;

/** O tamanho da imagem (w x h) encaixada inteira numa vista de lado `t`. Puro. */
function encaixe(w, h, t) {
  const f = Math.min(t / w, t / h);
  return { w: Math.max(1, Math.min(t, Math.round(w * f))), h: Math.max(1, Math.min(t, Math.round(h * f))) };
}

/**
 * Quanto da imagem aparece num ponto, de 0 (some) a 1 (inteira). (dx, dy): distância do ponto ao centro da imagem;
 * (mw, mh): metade da largura e da altura dela. A borda é a de um retângulo de cantos arredondados. Puro.
 */
function visibilidade(dx, dy, mw, mh) {
  const menor = Math.min(mw, mh);
  const raio = menor * 2 * RAIO_CANTO;
  const qx = Math.abs(dx) - (mw - raio);
  const qy = Math.abs(dy) - (mh - raio);
  const fora = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - raio; // negativa do lado de dentro
  const x = Math.min(1, Math.max(0, -fora / (menor * 2 * FAIXA_BORDA)));
  return x * x * (3 - 2 * x); // suave no começo e no fim
}

/** A transparência (0 = mostra a imagem, 255 = preto) de uma vista de lado `t` com a imagem (fw x fh) no centro. */
function alfaDaVista(t, fw, fh) {
  const alfa = Buffer.alloc(t * t);
  for (let y = 0; y < t; y++) {
    for (let x = 0; x < t; x++) alfa[y * t + x] = Math.round(255 * (1 - visibilidade(x + 0.5 - t / 2, y + 0.5 - t / 2, fw / 2, fh / 2)));
  }
  return alfa;
}

/** A moldura de uma vista só (para a foto que gira: a borda some antes do giro). @returns {Buffer} PNG */
function molduraDaVista(t, fw = t, fh = t) {
  const alfa = alfaDaVista(t, fw, fh);
  const pixels = Buffer.alloc(t * t * 2);
  for (let i = 0; i < alfa.length; i++) pixels[i * 2 + 1] = alfa[i];
  return pngCinzaAlfa(t, t, pixels);
}

/**
 * A moldura do quadrado todo: preta, opaca fora das vistas e sumindo para dentro da imagem de cada uma.
 * `fw` x `fh`: o tamanho da imagem dentro da vista (src: encaixe); nas vistas de lado ela está deitada.
 * @returns {Buffer} PNG
 */
function moldura(lado = LADO_PADRAO, { fw, fh } = {}) {
  const g = grade(lado);
  const t = g.vista;
  const emPe = alfaDaVista(t, fw || t, fh || t);
  const deitada = alfaDaVista(t, fh || t, fw || t);
  const pixels = Buffer.alloc(g.lado * g.lado * 2);
  for (let i = 1; i < pixels.length; i += 2) pixels[i] = 255; // preto opaco
  for (const casa of g.casas) {
    const alfa = casa.col === 1 ? emPe : deitada;
    for (let y = 0; y < t; y++) {
      const base = ((casa.y + y) * g.lado + casa.x) * 2;
      for (let x = 0; x < t; x++) pixels[base + x * 2 + 1] = alfa[y * t + x];
    }
  }
  return pngCinzaAlfa(g.lado, g.lado, pixels);
}

function lerOpcoes(o = {}) {
  const g = grade(o.lado === undefined || o.lado === null || o.lado === '' ? LADO_PADRAO : o.lado);
  const borda = o.borda === undefined || o.borda === null || o.borda === '' ? 'suave' : String(o.borda).toLowerCase();
  if (!BORDAS.includes(borda)) throw new Error(`borda: use ${BORDAS.join(' ou ')}.`);
  let segundos = SEGUNDOS_PADRAO;
  if (o.segundos !== undefined && o.segundos !== null && o.segundos !== '') {
    segundos = Number(o.segundos);
    if (!Number.isFinite(segundos) || segundos < 2 || segundos > SEGUNDOS_MAX) throw new Error(`os segundos do giro precisam ficar entre 2 e ${SEGUNDOS_MAX}.`);
  }
  return { g, borda, girar: o.girar === true, segundos };
}

// ---------------------------------------------------------------------------
// Foto (ImageMagick)
// ---------------------------------------------------------------------------
/**
 * Os argumentos do ImageMagick (puro). A foto é lida uma vez, endireitada, posta sobre preto (a transparência de um
 * logo vira preto, que no holograma é "nada") e encaixada na vista; depois cada cópia vai para a sua casa.
 * `srgb`/`manterPerfil`: como em src/imagemEdicao.js (cores de iPhone).
 */
function argsFoto(entrada, saida, { g, molduraPng = null, srgb = null, manterPerfil = false, soVista = false } = {}) {
  const imagem = require('./imagem');
  const coderIn = imagem.CODER[path.extname(entrada).toLowerCase()];
  const coderOut = imagem.CODER[path.extname(saida).toLowerCase()];
  if (!coderIn || !coderOut) throw new Error('use .png, .jpg, .webp ou .gif');
  const t = g.vista;
  const a = [`${coderIn}:${entrada}`, '-delete', '1--1', '-auto-orient'];
  if (srgb) a.push('-profile', srgb);
  a.push('-background', 'black', '-alpha', 'remove', '-alpha', 'off', '-resize', `${t}x${t}`, '-gravity', 'center', '-extent', `${t}x${t}`, '+repage');
  if (soVista) {
    // só a vista (a foto que gira): a borda some aqui, antes do giro
    if (molduraPng) a.push('(', `png:${molduraPng}`, ')', '-gravity', 'center', '-composite');
  } else {
    a.push('(', '-size', `${g.lado}x${g.lado}`, 'xc:black', ')');
    for (const c of g.casas) a.push('(', '-clone', '0', c.magick, '-repage', `+${c.x}+${c.y}`, ')');
    if (molduraPng) a.push('(', `png:${molduraPng}`, ')');
    a.push('-delete', '0', '-background', 'black', '-flatten');
  }
  a.push(...(manterPerfil ? ['+profile', '!icc,*', '+set', 'comment'] : ['-strip']), '-depth', '8', '-quality', '92', `${coderOut}:${saida}`);
  return a;
}

// ---------------------------------------------------------------------------
// Vídeo (ffmpeg)
// ---------------------------------------------------------------------------
/**
 * O filtro do ffmpeg (puro): a entrada 0 vira a vista (encaixada sobre preto), é copiada quatro vezes, cada cópia é
 * virada do seu jeito e posta na sua casa; a moldura (entrada `entradaMoldura`) vai por cima.
 * `girar`: a entrada 0 é uma foto parada, que gira como um cartão em volta do eixo vertical.
 */
function filtroVideo({ g, entradaMoldura = null, sdr = '', girar = false, segundos = SEGUNDOS_PADRAO }) {
  const t = g.vista;
  const partes = [];
  if (girar) {
    // a largura vai de t a 2 e volta (o cosseno do ângulo); o fundo preto segura o tamanho da vista
    partes.push(`[0:v]scale=w='max(2,2*trunc(${t}*abs(cos(2*PI*t/${VOLTA_S}))/2))':h=${t}:eval=frame,setsar=1[giro]`);
    partes.push(`color=c=black:s=${t}x${t}:r=${FPS_GIRAR}:d=${segundos}[fundo]`);
    partes.push('[fundo][giro]overlay=x=(W-w)/2:y=0:shortest=1,split=4[c0][c1][c2][c3]');
  } else {
    partes.push(`[0:v]${sdr ? `${sdr},` : ''}scale=${t}:${t}:force_original_aspect_ratio=decrease,pad=${t}:${t}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,split=4[c0][c1][c2][c3]`);
  }
  g.casas.forEach((c, i) => partes.push(`[c${i}]${c.ffmpeg}[v${i}]`));
  partes.push(`[v0]pad=${g.lado}:${g.lado}:${g.casas[0].x}:${g.casas[0].y}:color=black[q0]`);
  for (let i = 1; i < g.casas.length; i++) partes.push(`[q${i - 1}][v${i}]overlay=${g.casas[i].x}:${g.casas[i].y}[q${i}]`);
  const ultimo = `q${g.casas.length - 1}`;
  partes.push(entradaMoldura !== null ? `[${ultimo}][${entradaMoldura}:v]overlay=0:0,format=yuv420p[v]` : `[${ultimo}]format=yuv420p[v]`);
  return partes.join(';');
}

function pastaTemporaria() { return fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-holograma-')); }

/**
 * Faz o holograma de uma foto ou de um vídeo.
 * @returns {Promise<{arquivo: string, tipo: 'foto'|'video', lado: number, vista: number, passos: string[], duracao?: number}>}
 */
async function criar(arquivo, opcoes = {}, { saida, cwd = process.cwd(), magick, ffmpeg, execFileFn } = {}) {
  const imagem = require('./imagem');
  const video = require('./video');
  const o = lerOpcoes(opcoes);
  if (typeof arquivo !== 'string' || !arquivo.trim()) throw new Error('informe a foto ou o vídeo.');
  const abs = path.resolve(cwd, arquivo);
  const ext = path.extname(abs).toLowerCase();
  const ehFoto = Boolean(imagem.CODER[ext]);
  const ehVideo = video.VIDEOS.has(ext);
  if (!ehFoto && !ehVideo) throw new Error(`formato não suportado (${ext || 'sem extensão'}): use uma foto (.png, .jpg, .webp, .gif) ou um vídeo (${[...video.VIDEOS].join(', ')}).`);
  if (ehVideo && o.girar) throw new Error('"girar" é para foto; um vídeo já tem o seu movimento.');
  const mg = magick === undefined ? imagem.acharMagick() : magick;
  const ff = ffmpeg === undefined ? video.acharFfmpeg() : ffmpeg;
  const passos = [`quatro vistas de ${o.g.vista}x${o.g.vista} num quadrado de ${o.g.lado}x${o.g.lado}`];
  if (o.borda === 'suave') passos.push('bordas sumindo no preto');
  const tmp = pastaTemporaria();
  // a moldura acompanha o tamanho da imagem dentro da vista (uma foto deitada não ocupa a vista inteira)
  const gravarMoldura = (w, h, { soVista = false } = {}) => {
    if (o.borda !== 'suave') return null;
    const f = encaixe(w, h, o.g.vista);
    const arq = path.join(tmp, 'moldura.png');
    fs.writeFileSync(arq, soVista ? molduraDaVista(o.g.vista, f.w, f.h) : moldura(o.g.lado, { fw: f.w, fh: f.h }));
    return arq;
  };
  try {
    if (ehFoto) {
      if (!mg) throw new Error('para fazer o holograma de uma foto, instale o ImageMagick (Termux: pkg install imagemagick; Debian/Ubuntu: sudo apt install imagemagick).');
      require('./imagens').lerImagem(abs); // segredos, formato, tamanho
      const edicao = require('./imagemEdicao');
      const { w, h, perfil } = await edicao.medidas(mg, abs);
      const perfilTmp = { caminho: () => { const p = path.join(tmp, 'srgb.icc'); if (!fs.existsSync(p)) fs.writeFileSync(p, require('./perfilCor').perfilSrgb()); return p; } };
      const cor = await edicao.planoCor(mg, perfil, perfilTmp);
      if (cor.srgb) passos.push('cores convertidas para sRGB');
      passos.push('sem a localização e os dados da câmera (EXIF)');
      if (!o.girar) {
        const extOut = ext === '.gif' ? '.png' : (ext === '.jpeg' ? '.jpg' : ext);
        const destino = imagem.destinoNovo({ saida, base: abs, sufixo: '-holograma', ext: extOut, cwd });
        await imagem.rodar(mg, argsFoto(abs, destino, { g: o.g, molduraPng: gravarMoldura(w, h), ...cor }));
        if (!fs.existsSync(destino)) throw new Error('o ImageMagick terminou sem criar a imagem.');
        return { arquivo: destino, tipo: 'foto', lado: o.g.lado, vista: o.g.vista, passos };
      }
      // girar: o ImageMagick prepara a vista (endireitada, em sRGB, sobre preto) e o ffmpeg anima
      if (!ff) throw new Error(`o holograma girando ${video.SEM_FFMPEG}`);
      const vista = path.join(tmp, 'vista.png');
      await imagem.rodar(mg, argsFoto(abs, vista, { g: o.g, soVista: true, molduraPng: gravarMoldura(w, h, { soVista: true }), ...cor }));
      const destino = video.destinoVideo({ saida, base: abs, sufixo: '-holograma', cwd });
      await video.rodar(ff, ['-hide_banner', '-loglevel', 'error', '-n', '-loop', '1', '-framerate', String(FPS_GIRAR), '-t', String(o.segundos),
        ...video.entrada(vista),
        '-filter_complex', filtroVideo({ g: o.g, girar: true, segundos: o.segundos }), '-map', '[v]',
        '-t', String(o.segundos), '-r', String(FPS_GIRAR), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an',
        `file:${destino}`], { execFileFn });
      passos.push(`girando, uma volta a cada ${VOLTA_S} s (${String(o.segundos).replace('.', ',')} s de vídeo)`);
      return { arquivo: destino, tipo: 'video', lado: o.g.lado, vista: o.g.vista, passos, duracao: o.segundos };
    }

    if (!ff) throw new Error(`fazer o holograma de um vídeo ${video.SEM_FFMPEG}`);
    const ed = require('./videoEdicao');
    video.conferirEntrada(abs, video.VIDEOS, 'o vídeo');
    const inf = await ed.info(abs, { ffmpeg: ff, execFileFn });
    if (!inf.largura) throw new Error('não achei imagem nesse arquivo (é só áudio?).');
    const hdr = await ed.planoHdr([inf], ff, execFileFn);
    if (inf.hdr) passos.push(ed.notaHdr(inf.hdr, hdr.converter));
    const destino = video.destinoVideo({ saida, base: abs, sufixo: '-holograma', cwd });
    const molduraPng = gravarMoldura(inf.largura, inf.altura);
    await video.rodar(ff, ['-hide_banner', '-loglevel', 'error', '-n', ...video.entrada(abs), ...(molduraPng ? video.entrada(molduraPng) : []),
      '-filter_complex', filtroVideo({ g: o.g, entradaMoldura: molduraPng ? 1 : null, sdr: inf.hdr && hdr.converter ? ed.cadeiaSdr(inf.hdr) : '' }),
      '-map', '[v]', ...(inf.temAudio ? ['-map', '0:a:0'] : []),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', ...hdr.marcas,
      ...(inf.temAudio ? ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000'] : ['-an']), `file:${destino}`], { execFileFn });
    return { arquivo: destino, tipo: 'video', lado: o.g.lado, vista: o.g.vista, passos, duracao: inf.duracao };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// A pirâmide: as medidas para a tela do aparelho e o molde em tamanho real
// ---------------------------------------------------------------------------
const TELA_PADRAO = 6.5; // cm: o lado menor da tela da maioria dos celulares
const TELA_MIN = 3;
const TELA_MAX = 100;

/**
 * As medidas da pirâmide (em cm) para um quadrado de `tela` cm de lado (o lado MENOR da tela, onde o holograma cabe).
 * Quatro trapézios iguais; os lados ficam a 45°, que é o que faz a imagem aparecer em pé. As vistas ocupam o quadrado
 * de tela/6 a tela/2 do centro, então a ponta menor mede tela/6 e a boca, a tela toda. Com 6 cm de tela dá o molde
 * conhecido: 1 x 6 x 3,5 cm.
 */
function medidasDaPiramide(tela = TELA_PADRAO) {
  const L = Number(String(tela).replace(',', '.'));
  if (!Number.isFinite(L) || L < TELA_MIN || L > TELA_MAX) throw new Error(`a largura da tela precisa ficar entre ${TELA_MIN} e ${TELA_MAX} cm (meça o lado menor da tela com uma régua).`);
  const maior = L;
  const menor = L / 6;
  const emPe = (maior - menor) / 2; // a altura da pirâmide montada
  return { tela: L, menor, maior, altura: emPe * Math.SQRT2, lateral: emPe * Math.sqrt(3), emPe };
}

const cm = (n) => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
const mm2 = (n) => (Math.round(n * 100) / 100).toFixed(2).replace(/\.?0+$/, '');

/**
 * O molde em .svg, em milímetros de verdade (imprimir em 100%). Até a pirâmide caber numa folha A4, as quatro faces
 * saem juntas, em leque: é cortar por fora, dobrar nas linhas tracejadas e fechar com fita. Maior que isso, sai uma
 * face só (cortar quatro iguais). Maior que a folha, não há molde: só as medidas. Sem nenhum texto de fora. Puro.
 * @returns {string|null}
 */
function svgDoMolde(m) {
  const B = m.maior * 10;
  const b = m.menor * 10;
  const alt = m.altura * 10;
  const MARGEM = 12;
  const TOPO = 32; // o título, o que fazer e a linha de conferência
  const estilo = 'fill="none" stroke="#000" stroke-width="0.35"';
  const texto = (x, y, t, tam = 3.6) => `<text x="${mm2(x)}" y="${mm2(y)}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${tam}" fill="#000">${t}</text>`;
  let W;
  let H;
  const el = [];
  const raioFora = (B / 2) * Math.sqrt(3); // do bico (que não existe: a pirâmide é cortada) até um canto da boca
  const raioDentro = (b / 2) * Math.sqrt(3);
  const abertura = 2 * Math.asin(1 / Math.sqrt(3)); // o ângulo de cada face no bico: 70,53°
  if (raioFora * 2 <= 186) {
    // leque: os cantos em volta do bico, de -2 a +2 aberturas em torno de "para cima"
    const pontos = (raio) => [0, 1, 2, 3, 4].map((k) => {
      const ang = -Math.PI / 2 + (k - 2) * abertura;
      return [raio * Math.cos(ang), raio * Math.sin(ang)];
    });
    const fora = pontos(raioFora);
    const dentro = pontos(raioDentro);
    const xs = fora.map((q) => q[0]);
    const ys = fora.map((q) => q[1]).concat(dentro.map((q) => q[1]));
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    W = Math.max(...xs) - minX + MARGEM * 2;
    H = Math.max(...ys) - minY + MARGEM * 2 + TOPO;
    const pos = ([x, y]) => `${mm2(x - minX + MARGEM)},${mm2(y - minY + MARGEM + TOPO)}`;
    el.push(`<polygon points="${[...fora, ...[...dentro].reverse()].map(pos).join(' ')}" ${estilo}/>`);
    for (const k of [1, 2, 3]) {
      const [x1, y1] = pos(dentro[k]).split(',');
      const [x2, y2] = pos(fora[k]).split(',');
      el.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="0.25" stroke-dasharray="2 1.5"/>`);
    }
    el.push(texto(MARGEM, 16, 'Corte na linha cheia, dobre nas tracejadas e feche com fita transparente.', 3.2));
  } else if (B <= 270 && alt <= 170) {
    W = B + MARGEM * 2;
    H = alt + MARGEM * 2 + TOPO;
    const y0 = MARGEM + TOPO;
    const x0 = MARGEM;
    const recuo = (B - b) / 2;
    el.push(`<polygon points="${mm2(x0 + recuo)},${mm2(y0)} ${mm2(x0 + recuo + b)},${mm2(y0)} ${mm2(x0 + B)},${mm2(y0 + alt)} ${mm2(x0)},${mm2(y0 + alt)}" ${estilo}/>`);
    el.push(texto(MARGEM, 16, 'Corte QUATRO iguais a esta e junte pelos lados inclinados com fita transparente.', 3.2));
  } else {
    return null;
  }
  W = Math.max(W, 186);
  el.unshift(texto(MARGEM, 9, `Pirâmide do holograma — tela de ${cm(m.tela)} cm: ${cm(m.menor)} x ${cm(m.maior)} x ${cm(m.altura)} cm`, 3.8));
  // a linha de conferência: 5 cm, para ver com a régua se a impressora não encolheu o molde
  el.push(texto(MARGEM, 23, 'Imprima em 100% (sem ajustar à página) e confira com a régua:', 3.2));
  const xr = MARGEM + 110;
  el.push(`<line x1="${xr}" y1="22" x2="${xr + 50}" y2="22" stroke="#000" stroke-width="0.35"/>`);
  for (const x of [0, 10, 20, 30, 40, 50]) el.push(`<line x1="${xr + x}" y1="20.5" x2="${xr + x}" y2="23.5" stroke="#000" stroke-width="0.35"/>`);
  el.push(texto(xr + 16, 27.5, '5 cm', 3.2));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${mm2(W)}mm" height="${mm2(H)}mm" viewBox="0 0 ${mm2(W)} ${mm2(H)}">\n` +
    `<rect width="100%" height="100%" fill="#fff"/>\n${el.join('\n')}\n</svg>\n`;
}

const COMO_USAR = Object.freeze([
  'Deixe o ambiente escuro e o brilho da tela no máximo.',
  'Abra o holograma em tela cheia e deite o aparelho, com a tela para cima.',
  'Apoie a ponta MENOR da pirâmide no centro da tela (a boca maior fica para cima).',
  'Olhe de lado, na altura da pirâmide (não de cima): a imagem aparece flutuando lá dentro.',
]);

/** O texto das medidas e de como montar e usar (para o terminal e para o modelo). Puro. */
function textoDoMolde(m) {
  return [
    `Pirâmide para uma tela de ${cm(m.tela)} cm (o lado menor da tela):`,
    `  4 trapézios iguais de plástico transparente fino e liso (garrafa PET, tampa de embalagem, folha de acetato):`,
    `    lado menor ${cm(m.menor)} cm · lado maior ${cm(m.maior)} cm · altura entre os dois ${cm(m.altura)} cm (os lados inclinados medem ${cm(m.lateral)} cm)`,
    `  Junte os quatro pelos lados inclinados com fita transparente. Montada, ela fica com ${cm(m.emPe)} cm de altura.`,
    'Como usar:',
    ...COMO_USAR.map((l, i) => `  ${i + 1}. ${l}`),
  ];
}

/** As medidas e, quando cabe numa folha, o molde .svg (um arquivo novo; nunca sobrescreve). */
function molde({ tela } = {}, { saida, cwd = process.cwd() } = {}) {
  const m = medidasDaPiramide(tela === undefined || tela === null || tela === '' ? TELA_PADRAO : tela);
  const svg = svgDoMolde(m);
  if (!svg) return { medidas: m, svg: null, linhas: [...textoDoMolde(m), 'Essa pirâmide não cabe numa folha: use as medidas acima para riscar o plástico.'] };
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  let alvo = path.resolve(cwd, saida ? String(saida) : 'molde-piramide.svg');
  if (path.extname(alvo).toLowerCase() !== '.svg') alvo += '.svg';
  const raiz = alvo.slice(0, -4);
  for (let i = 2; fs.existsSync(alvo); i++) alvo = `${raiz}-${i}.svg`;
  if (isProtected(alvo) || isSecret(alvo) || isProtected(path.dirname(alvo)) || isSecret(path.dirname(alvo))) throw new Error('esse caminho é protegido do gemini-code; escolha outro lugar para o molde.');
  fs.mkdirSync(path.dirname(alvo), { recursive: true });
  fs.writeFileSync(alvo, svg, { flag: 'wx' });
  return { medidas: m, svg: alvo, linhas: textoDoMolde(m) };
}

module.exports = {
  LADO_PADRAO, LADO_MIN, LADO_MAX, BORDAS, VISTAS, SEGUNDOS_PADRAO, SEGUNDOS_MAX, VOLTA_S, TELA_PADRAO, TELA_MIN, TELA_MAX, COMO_USAR,
  grade, pontoNaVista, encaixe, crc32, pngCinzaAlfa, visibilidade, alfaDaVista, moldura, molduraDaVista, lerOpcoes, argsFoto, filtroVideo, criar,
  medidasDaPiramide, svgDoMolde, textoDoMolde, molde,
};
