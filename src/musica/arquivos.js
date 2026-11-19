// src/musica/arquivos.js (v0.67.0) — os arquivos do estúdio de música fora da página (a ferramenta "musica" e o comando
// gemini-code musica):
//  - salvar: <pasta do projeto>/musicas/<nome>.musica.json, .mid e .wav (o mesmo sintetizador da página). A pasta
//    "musicas" nunca é um link nem fica dentro do que é protegido do gemini-code; os arquivos são sempre NOVOS (wx: com
//    o nome ocupado, "-2", "-3"...).
//  - ler um áudio para analisar: .wav pelo próprio núcleo; .mid vira a música; o resto (mp3, ogg, m4a...) o ffmpeg
//    decodifica para um arquivo temporário (entrada "file:" com -protocol_whitelist file, saída nova com -n, prazo),
//    pelo video.rodar. O arquivo de entrada nunca é segredo do gemini-code e precisa ser um arquivo comum.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const PASTA = 'musicas';
const MAX_ENTRADA = 200 * 1024 * 1024;
const AUDIOS = new Set(['.wav', '.mp3', '.ogg', '.oga', '.opus', '.m4a', '.aac', '.flac', '.webm', '.mp4', '.3gp', '.amr', '.wma']);
const MIDIS = new Set(['.mid', '.midi']);

const nucleo = () => require('../site/publico/musica-nucleo');

/** "Minha Música!" -> "minha-musica" (só [a-z0-9-], no máximo 40). */
function nomeDeArquivo(t) {
  const s = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'musica';
}

/** A pasta musicas do projeto (criada se precisar). Recusa link, arquivo no lugar e pasta protegida. */
function pastaDasMusicas(raiz = process.cwd()) {
  const d = path.join(fs.realpathSync(raiz), PASTA);
  let st = null;
  try { st = fs.lstatSync(d); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!st) { fs.mkdirSync(d); st = fs.lstatSync(d); }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`"${PASTA}" na pasta do projeto não é uma pasta comum (é um link?): não gravo aí.`);
  const { isSecret, isProtected } = require('../tools/protectedPaths');
  if (isSecret(d) || isProtected(d)) throw new Error('essa pasta é protegida do gemini-code: não gravo músicas aí.');
  return d;
}

/**
 * Grava a música (validada) em <projeto>/musicas: o .musica.json, o .mid e, se `wav`, o .wav. Nada é sobrescrito.
 * @returns {{ arquivos: string[], segundos: number }}
 */
function salvar(musica, { nome, raiz = process.cwd(), wav = true } = {}) {
  const N = nucleo();
  const m = N.validarMusica(musica);
  const d = pastaDasMusicas(raiz);
  const base = nomeDeArquivo(nome || m.titulo);
  // o mesmo número para os três arquivos: "nome-2.musica.json", "nome-2.mid", "nome-2.wav"
  let raizNome = base;
  for (let i = 2; ['.musica.json', '.mid', '.wav'].some((e) => fs.existsSync(path.join(d, `${raizNome}${e}`))); i++) {
    if (i > 999) throw new Error('músicas demais com esse nome.');
    raizNome = `${base}-${i}`;
  }
  const gravar = (ext, dados) => {
    const p = path.join(d, `${raizNome}${ext}`);
    fs.writeFileSync(p, dados, { flag: 'wx' });
    return p;
  };
  const arquivos = [gravar('.musica.json', `${JSON.stringify(m, null, 1)}\n`), gravar('.mid', Buffer.from(N.midi(m)))];
  if (wav) arquivos.push(gravar('.wav', Buffer.from(N.wav(N.renderizar(m, { taxa: 44100 })))));
  return { arquivos, segundos: N.duracao(m) };
}

/** O arquivo de entrada conferido: caminho real, comum, não secreto, dentro do limite. */
function conferirEntrada(arquivo, { cwd = process.cwd() } = {}) {
  const entrada = path.resolve(cwd, String(arquivo || ''));
  const { isSecret, caminhoReal } = require('../tools/protectedPaths');
  if (!arquivo || isSecret(entrada) || isSecret(caminhoReal(entrada))) throw new Error('esse arquivo é protegido do gemini-code.');
  let st;
  try { st = fs.statSync(entrada); } catch { throw new Error(`não encontrei ${arquivo}.`); }
  if (!st.isFile()) throw new Error(`${arquivo} não é um arquivo comum.`);
  if (st.size > MAX_ENTRADA) throw new Error('arquivo grande demais (até 200 MB).');
  const ext = path.extname(entrada).toLowerCase();
  if (!AUDIOS.has(ext) && !MIDIS.has(ext) && !ext.endsWith('.json')) throw new Error('use um áudio (wav, mp3, ogg, m4a, flac...), um MIDI (.mid) ou uma música (.musica.json).');
  return { entrada, ext, tamanho: st.size };
}

/**
 * Lê um arquivo para o estúdio: { tipo: 'musica', musica } (um .mid ou .musica.json) ou { tipo: 'audio', amostras,
 * taxa } (mono, 22 050 Hz, até 6 minutos).
 */
async function ler(arquivo, { cwd = process.cwd(), ffmpeg, rodar } = {}) {
  const N = nucleo();
  const { entrada, ext } = conferirEntrada(arquivo, { cwd });
  if (MIDIS.has(ext)) return { tipo: 'musica', musica: N.deMidi(fs.readFileSync(entrada)) };
  if (ext.endsWith('.json')) return { tipo: 'musica', musica: N.validarMusica(JSON.parse(fs.readFileSync(entrada, 'utf8'))) };
  if (ext === '.wav') {
    try {
      const w = N.lerWav(fs.readFileSync(entrada));
      const { amostras, taxa } = N.paraMono(w.canais, w.taxa, 22050);
      return { tipo: 'audio', amostras: amostras.subarray(0, Math.floor(N.LIMITES.segundosAnalise * taxa)), taxa };
    } catch (e) {
      if (!/formato que não leio/.test(e.message)) throw e; // um WAV comprimido: o ffmpeg tenta
    }
  }
  const video = require('../video');
  const bin = ffmpeg === undefined ? video.acharFfmpeg() : ffmpeg;
  if (!bin) throw new Error(`para ler ${ext} instale o ffmpeg (Termux: pkg install ffmpeg). Um .wav eu leio sem ele.`);
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-musica-'));
  try {
    const saida = path.join(pasta, 'audio.raw');
    await (rodar || video.rodar)(bin, ['-v', 'error', '-nostdin', '-n', ...video.entrada(entrada), '-t', String(N.LIMITES.segundosAnalise),
      '-vn', '-ac', '1', '-ar', '22050', '-f', 's16le', `file:${saida}`]);
    const b = fs.readFileSync(saida);
    const amostras = new Float32Array(b.length >> 1);
    for (let i = 0; i < amostras.length; i++) amostras[i] = b.readInt16LE(i * 2) / 32768;
    return { tipo: 'audio', amostras, taxa: 22050 };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

/** A análise em texto (para a IA e para o terminal): números medidos, e as estimativas com a alternativa. */
function textoDaAnalise(an, nome) {
  const N = nucleo();
  const tom = (t) => `${N.NOMES_PT[N.classeDaNota(t.tom)]} ${t.escala}`;
  const s = Math.round(an.segundos);
  const L = [`${nome}: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} analisados.`];
  L.push(`Volume médio ${Number.isFinite(an.volumeDb) ? `${an.volumeDb} dBFS` : '—'}, pico ${Number.isFinite(an.picoDb) ? `${an.picoDb} dBFS` : '—'}.`);
  if (an.andamento.bpm) L.push(`Andamento ≈ ${Math.round(an.andamento.bpm)} bpm${an.andamento.alternativa ? ` (ou ${Math.round(an.andamento.alternativa)}: o dobro e a metade se parecem)` : ''}.`);
  else L.push('Andamento: não deu para medir (sem batida clara).');
  if (an.tom.tom) L.push(`Tom ≈ ${tom(an.tom)}${an.tom.outro ? ` (ou ${tom(an.tom.outro)})` : ''}; confiança ${an.tom.confianca}.`);
  if (an.melodia.length >= 3) {
    const ns = an.melodia.map((n) => n.n);
    L.push(`Melodia (uma voz; com banda inteira sai em pedaços): ${an.melodia.length} notas, de ${N.nomeDaNota(Math.min(...ns))} a ${N.nomeDaNota(Math.max(...ns))}. `
      + `Começo: ${an.melodia.slice(0, 16).map((n) => `${N.nomeDaNota(n.n, { curto: true })}@${n.inicio}s`).join(' ')}${an.melodia.length > 16 ? ' …' : ''}`);
  } else L.push('Melodia: nenhuma voz sozinha clara o bastante.');
  L.push('O andamento e o tom são estimativas medidas no som, não certezas.');
  return L.join('\n');
}

module.exports = { PASTA, AUDIOS, MIDIS, nomeDeArquivo, pastaDasMusicas, salvar, conferirEntrada, ler, textoDaAnalise };
