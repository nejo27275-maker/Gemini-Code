// src/png.js (v0.59.0) — PNG sem dependência (zlib do Node) e o tamanho de uma imagem pelos primeiros bytes.
// Usado pelos ícones do app (src/site/icones.js) e pela ferramenta "design" (imagem do projeto num quadro).
'use strict';

const zlib = require('zlib');

const { crc32 } = require('./crc32');

function pedaco(tipo, dados) {
  const tam = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length);
  const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tam, corpo, crc]);
}

/** RGBA (Uint8Array/Uint8ClampedArray de w*h*4) -> PNG. */
function pngRgba(w, h, rgba) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || rgba.length !== w * h * 4) throw new Error('pngRgba: tamanho errado');
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(w, 0);
  cab.writeUInt32BE(h, 4);
  cab[8] = 8; // bits
  cab[9] = 6; // RGBA
  const linha = w * 4;
  const bruto = Buffer.alloc((linha + 1) * h);
  for (let y = 0; y < h; y++) {
    bruto[y * (linha + 1)] = 0; // filtro "nenhum"
    Buffer.from(rgba.buffer, rgba.byteOffset + y * linha, linha).copy(bruto, y * (linha + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pedaco('IHDR', cab), pedaco('IDAT', zlib.deflateSync(bruto, { level: 9 })), pedaco('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * O tipo e o tamanho de uma imagem pelos bytes (PNG, JPEG, GIF, WebP), sem confiar na extensão.
 * @returns {{ mime: string, w: number|null, h: number|null } | null} null = não é uma imagem desses tipos
 */
function lerImagem(b) {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  const txt = (i, j) => b.toString('latin1', i, j);
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', w: b.length >= 24 ? b.readUInt32BE(16) : null, h: b.length >= 24 ? b.readUInt32BE(20) : null };
  }
  if (/^GIF8[79]a$/.test(txt(0, 6))) return { mime: 'image/gif', w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (txt(0, 4) === 'RIFF' && txt(8, 12) === 'WEBP') {
    const tipo = txt(12, 16);
    let w = null;
    let h = null;
    if (tipo === 'VP8 ' && b.length >= 30) { w = b.readUInt16LE(26) & 0x3fff; h = b.readUInt16LE(28) & 0x3fff; } else if (tipo === 'VP8L' && b.length >= 25) {
      const v = b.readUInt32LE(21);
      w = (v & 0x3fff) + 1;
      h = ((v >>> 14) & 0x3fff) + 1;
    } else if (tipo === 'VP8X' && b.length >= 30) { w = (b.readUIntLE(24, 3)) + 1; h = (b.readUIntLE(27, 3)) + 1; }
    return { mime: 'image/webp', w, h };
  }
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    // procura o SOF (início do quadro) pulando os segmentos, com limite (o arquivo é de fora)
    let i = 2;
    let passos = 0;
    while (i + 9 < b.length && passos++ < 10000) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const tam = b.readUInt16BE(i + 2);
      if (tam < 2) break;
      if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { mime: 'image/jpeg', w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + tam;
    }
    return { mime: 'image/jpeg', w: null, h: null };
  }
  return null;
}

module.exports = { pngRgba, lerImagem, crc32 };
