// src/vtuber/instalar.js (v0.104.0) — baixa uma vez o rastreador do rosto do modo VTuber para o aparelho:
// o MediaPipe Tasks Vision (o pacote oficial do Google no npm, Apache-2.0) e o modelo Face Landmarker. Cada arquivo é
// conferido por um hash fixo aqui (o pacote inteiro pelo sha512 que o npm publica, e cada arquivo tirado dele, e o
// modelo, por SHA-256): um arquivo trocado no caminho é recusado. Depois disso, a página /vtuber carrega tudo do
// próprio gemini-code (a CSP continua "só os nossos arquivos"), a câmera fica no aparelho e nada da imagem sai dele.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { trocarArquivo } = require('../trocarArquivo');

const VERSAO = '1.5.0';
const PACOTE = Object.freeze({
  url: `https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-${VERSAO}.tgz`,
  sha512: 'xO/MMBsBGxJAdFMWOh4B95tPC4sP1p7qIYL3M3Is69r/h7/Vc0dfYAj4+MQRXQDG8TwwPzflgldiH/2FGrX6EQ==',
  max: 25 * 1024 * 1024,
});
// os arquivos tirados do pacote: o nome dentro do .tgz -> o nome servido em /vtuber/mp/ e o SHA-256
const DO_PACOTE = Object.freeze({
  'package/vision_bundle.mjs': Object.freeze({ nome: 'vision_bundle.mjs', sha256: '841243fae6e875aabc14ee1578edb8ca3eb718aaa2914685dedb9ad198a5e43e' }),
  'package/wasm/vision_wasm_internal.js': Object.freeze({ nome: 'vision_wasm_internal.js', sha256: '67b4ad679449712b3711f2979a580f893980e05e6ccec74c89149094387ed8b4' }),
  'package/wasm/vision_wasm_internal.wasm': Object.freeze({ nome: 'vision_wasm_internal.wasm', sha256: '19a52123f13011bc106556d5c40f5deda922e01220ebb9acca9b2c7292bd0122' }),
  'package/LICENSE': Object.freeze({ nome: 'LICENSE', sha256: '8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8' }),
});
const MODELO = Object.freeze({
  url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  nome: 'face_landmarker.task',
  sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  max: 8 * 1024 * 1024,
});
const PRAZO_MS = 5 * 60 * 1000;
// o que a página pode pedir em /vtuber/mp/ (nada mais da pasta é servido) e o tipo de cada um
const SERVIDOS = Object.freeze({
  'vision_bundle.mjs': 'text/javascript; charset=utf-8',
  'vision_wasm_internal.js': 'text/javascript; charset=utf-8',
  'vision_wasm_internal.wasm': 'application/wasm',
  'face_landmarker.task': 'application/octet-stream',
});

function pasta() {
  return path.join(require('../config').HOME_DIR, 'vtuber');
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Baixa um endereço fixo, sem seguir redirecionamento para outro lugar, com prazo e teto de tamanho. */
async function baixar(fetchFn, url, max) {
  let r;
  try {
    r = await fetchFn(url, { redirect: 'error', signal: AbortSignal.timeout(PRAZO_MS) });
  } catch (e) {
    throw new Error(`não consegui baixar ${new URL(url).host} (${(e && e.cause && e.cause.code) || (e && e.message) || 'sem conexão'}): confira a internet`, { cause: e });
  }
  if (!r.ok) throw new Error(`${new URL(url).host} respondeu HTTP ${r.status}`);
  const tamanho = Number(r.headers && r.headers.get && r.headers.get('content-length'));
  if (Number.isFinite(tamanho) && tamanho > max) throw new Error(`o arquivo de ${new URL(url).host} é maior que o esperado`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > max) throw new Error(`o arquivo de ${new URL(url).host} é maior que o esperado`);
  return b;
}

/** Lê um .tar (já descomprimido): { nome: Buffer } só dos arquivos comuns pedidos. Sem gravar nada no disco. */
function lerTar(buf, quais) {
  const out = {};
  for (let pos = 0; pos + 512 <= buf.length;) {
    const cab = buf.subarray(pos, pos + 512);
    if (cab.every((x) => x === 0)) break;
    const texto = (i, n) => cab.toString('utf8', i, i + n).replace(/\0[\s\S]*$/, '');
    const prefixo = texto(345, 155);
    const nome = (prefixo ? `${prefixo}/` : '') + texto(0, 100);
    const tamanho = parseInt(texto(124, 12).trim() || '0', 8);
    const tipo = cab[156];
    if (!Number.isFinite(tamanho) || tamanho < 0) throw new Error('o pacote está estragado');
    const inicio = pos + 512;
    if (inicio + tamanho > buf.length) throw new Error('o pacote está cortado');
    if ((tipo === 0 || tipo === 48) && Object.prototype.hasOwnProperty.call(quais, nome)) out[nome] = buf.subarray(inicio, inicio + tamanho);
    pos = inicio + Math.ceil(tamanho / 512) * 512;
  }
  return out;
}

/** Grava sem deixar um arquivo pela metade (um temporário e depois o nome certo). */
function gravar(dir, nome, dados) {
  const alvo = path.join(dir, nome);
  const tmp = `${alvo}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, dados, { mode: 0o600 });
  trocarArquivo(tmp, alvo);
}

/**
 * Baixa, confere e guarda. `fixos` troca os endereços e hashes (só nos testes).
 * @returns {Promise<{ pasta, arquivos: string[], bytes: number }>}
 */
async function instalar({ fetchFn = (...a) => fetch(...a), destino = pasta(), fixos = {} } = {}) {
  const pacote = { ...PACOTE, ...(fixos.pacote || {}) };
  const doPacote = fixos.doPacote || DO_PACOTE;
  const modelo = { ...MODELO, ...(fixos.modelo || {}) };
  const tgz = await baixar(fetchFn, pacote.url, pacote.max);
  const integridade = crypto.createHash('sha512').update(tgz).digest('base64');
  if (integridade !== pacote.sha512) throw new Error('o pacote do MediaPipe baixado não é o esperado (o hash não bate): nada foi instalado');
  let tar;
  try { tar = zlib.gunzipSync(tgz, { maxOutputLength: 160 * 1024 * 1024 }); } catch { throw new Error('o pacote do MediaPipe está estragado'); }
  const achados = lerTar(tar, doPacote);
  const prontos = {};
  for (const [dentro, info] of Object.entries(doPacote)) {
    const b = achados[dentro];
    if (!b) throw new Error(`falta ${info.nome} no pacote do MediaPipe`);
    if (sha256(b) !== info.sha256) throw new Error(`${info.nome} não é o esperado (o hash não bate): nada foi instalado`);
    prontos[info.nome] = b;
  }
  const m = await baixar(fetchFn, modelo.url, modelo.max);
  if (sha256(m) !== modelo.sha256) throw new Error('o modelo do rosto baixado não é o esperado (o hash não bate): nada foi instalado');
  prontos[modelo.nome] = m;
  // só grava depois de tudo conferido
  fs.mkdirSync(destino, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(destino);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('a pasta do modo VTuber não é uma pasta comum');
  let bytes = 0;
  for (const [nome, dados] of Object.entries(prontos)) { gravar(destino, nome, dados); bytes += dados.length; }
  fs.writeFileSync(path.join(destino, 'versao.json'), `${JSON.stringify({ mediapipe: VERSAO, instaladoEm: new Date().toISOString() })}\n`, { mode: 0o600 });
  return { pasta: destino, arquivos: Object.keys(prontos), bytes };
}

/** Está instalado? (todos os arquivos servidos estão na pasta) */
function instalado(destino = pasta()) {
  return Object.keys(SERVIDOS).every((n) => {
    try { return fs.lstatSync(path.join(destino, n)).isFile(); } catch { return false; }
  });
}

/** Um arquivo para a página, só da lista fixa e só arquivo comum da pasta; null se não há. */
function arquivoServido(nome, destino = pasta()) {
  if (!Object.prototype.hasOwnProperty.call(SERVIDOS, nome)) return null;
  const p = path.join(destino, nome);
  try {
    const st = fs.lstatSync(p);
    if (!st.isFile()) return null;
    return { caminho: p, tipo: SERVIDOS[nome], tamanho: st.size };
  } catch { return null; }
}

function apagar(destino = pasta()) {
  fs.rmSync(destino, { recursive: true, force: true });
}

module.exports = { VERSAO, PACOTE, DO_PACOTE, MODELO, SERVIDOS, pasta, instalar, instalado, arquivoServido, apagar, lerTar };
