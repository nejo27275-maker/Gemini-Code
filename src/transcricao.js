'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const ENTRADAS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.3gp', '.mp3', '.m4a', '.aac', '.ogg', '.wav', '.opus', '.flac']);
const TIMEOUT_MS = 30 * 60 * 1000;

// v0.84.0: o programa roda sem ninguém aprovar na hora — só de pasta do sistema ou do PATH fora das áreas do modelo
// (um programa plantado no projeto rodaria no lugar do de verdade), como o clamscan do antivírus e o objdump
function acharPrograma(nomes, env = process.env) {
  const sb = require('./sandbox');
  let extras = [];
  try { extras = require('./config').loadConfig().pastasGravaveis || []; } catch { /* só as áreas de sempre */ }
  const proibidas = sb.areasDoModelo({ extras });
  for (const nome of [].concat(nomes)) {
    const p = sb.acharProgramaConfiavel(nome, { env, proibidas });
    if (p) return p;
  }
  return null;
}

function destinoNovo(saida, arquivoEntrada, cwd) {
  const padrao = path.join(cwd, path.basename(arquivoEntrada, path.extname(arquivoEntrada)) + '.srt');
  const base = path.resolve(cwd, saida || padrao);
  const destinoBase = path.extname(base).toLowerCase() === '.srt' ? base : base + '.srt';
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  let destino = destinoBase;
  const raiz = destinoBase.slice(0, -4);
  for (let n = 2; fs.existsSync(destino); n++) destino = raiz + '-' + n + '.srt';
  if (isProtected(destino) || isSecret(destino) || isProtected(path.dirname(destino)) || isSecret(path.dirname(destino))) {
    throw new Error('O destino da legenda é protegido pelo Gemini-Code.');
  }
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  return destino;
}

function chamar(binario, args, execFileFn = execFile) {
  return new Promise((resolve, reject) => {
    execFileFn(binario, args, { timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (erro, stdout, stderr) => {
      if (erro) reject(new Error('A transcrição falhou: ' + String(stderr || erro.message).trim().slice(0, 700)));
      else resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/** Transcrição local com whisper.cpp. Exige um modelo já instalado; não baixa modelos sem autorização. */
async function transcrever(arquivo, { saida, modelo, idioma = 'pt', cwd = process.cwd(), env = process.env, binario, execFileFn = execFile } = {}) {
  if (!arquivo || typeof arquivo !== 'string') throw new Error('Informe o vídeo ou áudio que será transcrito.');
  const entrada = path.resolve(cwd, arquivo);
  const ext = path.extname(entrada).toLowerCase();
  if (!ENTRADAS.has(ext)) throw new Error('Formato não suportado para transcrição: ' + (ext || '(sem extensão)'));
  const { isSecret } = require('./tools/protectedPaths');
  if (isSecret(entrada)) throw new Error('Arquivo protegido não pode ser enviado ao transcritor.');
  let stat;
  try { stat = fs.statSync(entrada); } catch { throw new Error('Arquivo não encontrado: ' + arquivo); }
  if (!stat.isFile() || stat.size === 0) throw new Error('O arquivo de entrada está vazio ou não é um arquivo.');
  const engine = binario || acharPrograma('whisper-cli', env) || acharPrograma('whisper-cpp', env);
  if (!engine) throw new Error('whisper.cpp não encontrado. Instale whisper-cli e configure um modelo local em GEMINI_CODE_WHISPER_MODEL.');
  const model = modelo || env.GEMINI_CODE_WHISPER_MODEL || env.WHISPER_MODEL;
  if (!model || !fs.existsSync(model) || !fs.statSync(model).isFile()) {
    throw new Error('Modelo Whisper não encontrado. Defina GEMINI_CODE_WHISPER_MODEL com o caminho de um modelo .bin já instalado. O programa não baixa modelos sozinho.');
  }
  const destino = destinoNovo(saida, entrada, cwd);
  const pastaTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-whisper-'));
  const prefixo = path.join(pastaTemp, 'legenda');
  try {
    await chamar(engine, ['-m', model, '-f', entrada, '-l', String(idioma || 'pt'), '-osrt', '-of', prefixo], execFileFn);
    const gerado = prefixo + '.srt';
    if (!fs.existsSync(gerado) || fs.statSync(gerado).size === 0) {
      throw new Error('Whisper terminou sem criar o arquivo SRT.');
    }
    fs.copyFileSync(gerado, destino, fs.constants.COPYFILE_EXCL);
    return { arquivo: destino, bytes: fs.statSync(destino).size, mecanismo: path.basename(engine), idioma: String(idioma || 'pt') };
  } finally {
    fs.rmSync(pastaTemp, { recursive: true, force: true });
  }
}

module.exports = { ENTRADAS, TIMEOUT_MS, acharPrograma, destinoNovo, transcrever };
