'use strict';
// Uma câmera IP de mentira para os testes (v0.103.0): um servidor RTSP em 127.0.0.1 que exige Digest MD5 (como as
// câmeras de verdade) e, depois do PLAY, manda vídeo de verdade intercalado no TCP. O vídeo vem do próprio FFmpeg
// (testsrc → MJPEG → RTP/JPEG em UDP local), então o teste exercita o caminho inteiro: FFmpeg cliente → relé
// autenticado → "câmera" → RTP → FFmpeg decodifica os quadros. Também guarda o que recebeu, para o teste conferir que
// a senha nunca passou em texto puro.
const net = require('node:net');
const dgram = require('node:dgram');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { encerrarFilho } = require('../src/arvoreDeProcessos');

const temFfmpeg = (() => { try { return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0; } catch { return false; } })();

function lerPedidos(buf) {
  const out = [];
  for (;;) {
    if (buf.length && buf[0] === 0x24) { if (buf.length < 4) break; const t = 4 + buf.readUInt16BE(2); if (buf.length < t) break; buf = buf.subarray(t); continue; }
    const fim = buf.indexOf('\r\n\r\n');
    if (fim < 0) break;
    const texto = buf.subarray(0, fim).toString('latin1');
    const linhas = texto.split('\r\n');
    const [metodo, uri] = linhas[0].split(' ');
    const cab = {};
    for (const l of linhas.slice(1)) { const i = l.indexOf(':'); cab[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
    const tam = Number(cab['content-length'] || 0);
    if (buf.length < fim + 4 + tam) break;
    out.push({ metodo, uri, cab, bruto: texto });
    buf = buf.subarray(fim + 4 + tam);
  }
  return { pedidos: out, resto: buf };
}

async function criarCameraFalsa({ usuario = 'admin', senha = 'S3nh@:Forte!', video = true, algoritmo = 'MD5', hostAnunciado } = {}) {
  const realm = 'CamFalsa';
  const nonce = crypto.randomBytes(12).toString('hex');
  const recebidos = [];
  const conexoes = new Set();
  let rtp = null, ffmpeg = null;
  const assinantes = new Set();

  async function iniciarVideo() {
    if (!video || rtp) return;
    rtp = dgram.createSocket('udp4');
    let primeiro;
    const chegou = new Promise((r) => { primeiro = r; });
    rtp.on('message', (pacote) => {
      primeiro();
      for (const s of assinantes) {
        if (s.destroyed) { assinantes.delete(s); continue; }
        const cab = Buffer.from([0x24, 0, 0, 0]);
        cab.writeUInt16BE(pacote.length, 2);
        s.write(Buffer.concat([cab, pacote]));
      }
    });
    await new Promise((r) => rtp.bind(0, '127.0.0.1', r));
    ffmpeg = spawn('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=5',
      '-c:v', 'mjpeg', '-huffman', 'default', '-pix_fmt', 'yuvj420p', '-q:v', '8', '-f', 'rtp', `rtp://127.0.0.1:${rtp.address().port}`], { stdio: 'ignore' });
    ffmpeg.on('error', () => primeiro());
    await Promise.race([chegou, new Promise((r) => setTimeout(r, 10000))]);
  }

  const hash = (t) => crypto.createHash(algoritmo === 'SHA-256' ? 'sha256' : 'md5').update(t).digest('hex');
  function autorizado(p) {
    const a = p.cab.authorization || '';
    if (!a.startsWith('Digest ')) return false;
    const v = {};
    for (const m of a.slice(7).matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]+))/g)) v[m[1]] = m[2] !== undefined ? m[2] : m[3];
    if (v.username !== usuario || v.realm !== realm || v.nonce !== nonce || v.uri !== p.uri) return false;
    const ha1 = hash(`${usuario}:${realm}:${senha}`), ha2 = hash(`${p.metodo}:${p.uri}`);
    const esperado = v.qop ? hash(`${ha1}:${nonce}:${v.nc}:${v.cnonce}:${v.qop}:${ha2}`) : hash(`${ha1}:${nonce}:${ha2}`);
    return v.response === esperado;
  }

  let recusando = false;
  const servidor = net.createServer((s) => {
    if (recusando) { s.destroy(); return; }
    conexoes.add(s);
    let buf = Buffer.alloc(0);
    s.on('error', () => {});
    s.on('close', () => { conexoes.delete(s); assinantes.delete(s); });
    s.on('data', async (d) => {
      buf = Buffer.concat([buf, d]);
      const { pedidos, resto } = lerPedidos(buf);
      buf = resto;
      for (const p of pedidos) {
        recebidos.push(p);
        const cseq = p.cab.cseq || '0';
        const responder = (linha, cab = {}, corpo = '') => {
          const h = Object.entries({ CSeq: cseq, ...cab, ...(corpo ? { 'Content-Length': Buffer.byteLength(corpo) } : {}) }).map(([k, v]) => `${k}: ${v}`);
          s.write(`RTSP/1.0 ${linha}\r\n${h.join('\r\n')}\r\n\r\n${corpo}`);
        };
        if (p.metodo === 'OPTIONS') { responder('200 OK', { Public: 'OPTIONS, DESCRIBE, SETUP, PLAY, TEARDOWN, GET_PARAMETER' }); continue; }
        if (!autorizado(p)) {
          responder('401 Unauthorized', { 'WWW-Authenticate': `Digest realm="${realm}", nonce="${nonce}"${algoritmo !== 'MD5' ? `, algorithm=${algoritmo}` : ''}` });
          continue;
        }
        const base = `rtsp://${hostAnunciado || `127.0.0.1:${servidor.address().port}`}/cam/`;
        if (p.metodo === 'DESCRIBE') {
          const sdp = ['v=0', 'o=- 0 0 IN IP4 127.0.0.1', 's=Camera', 'c=IN IP4 0.0.0.0', 't=0 0', 'm=video 0 RTP/AVP 26', `a=control:${base}trackID=0`, ''].join('\r\n');
          responder('200 OK', { 'Content-Base': base, 'Content-Type': 'application/sdp' }, sdp);
        } else if (p.metodo === 'SETUP') {
          responder('200 OK', { Transport: 'RTP/AVP/TCP;unicast;interleaved=0-1', Session: '12345678;timeout=60' });
        } else if (p.metodo === 'PLAY') {
          responder('200 OK', { Session: '12345678', 'RTP-Info': `url=${base}trackID=0` });
          assinantes.add(s);
        } else if (p.metodo === 'TEARDOWN') {
          responder('200 OK'); assinantes.delete(s);
        } else responder('200 OK', { Session: '12345678' });
      }
    });
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  await iniciarVideo(); // o vídeo já corre antes do PLAY, como numa câmera ligada
  return {
    porta: servidor.address().port,
    recebidos,
    usuario, senha,
    /** Derruba as conexões abertas e, com `true`, recusa as novas (a câmera "desligada"). */
    derrubar(recusar = false) { recusando = recusar; for (const s of conexoes) s.destroy(); },
    religar() { recusando = false; },
    fechar: async () => {
      for (const s of conexoes) s.destroy();
      if (ffmpeg) encerrarFilho(ffmpeg, 'SIGKILL');
      if (rtp) rtp.close();
      await new Promise((r) => servidor.close(r));
    },
  };
}

module.exports = { criarCameraFalsa, temFfmpeg };
