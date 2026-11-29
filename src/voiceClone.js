'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFile } = require('node:child_process');

const MAX_TEXT = 8000;
const MAX_REFERENCE_TEXT = 3000;
const MAX_REFERENCE_BYTES = 50 * 1024 * 1024;
const MAX_REFERENCE_SECONDS = 30;
const MIN_REFERENCE_SECONDS = 3;
const TIMEOUT_MS = 30 * 60 * 1000;
const MODELS = Object.freeze({
  small: 'Qwen/Qwen3-TTS-12Hz-0.6B-Base',
  large: 'Qwen/Qwen3-TTS-12Hz-1.7B-Base',
});
const LANGUAGES = Object.freeze({
  zh: 'Chinese', chinese: 'Chinese',
  en: 'English', english: 'English',
  ja: 'Japanese', japanese: 'Japanese',
  ko: 'Korean', korean: 'Korean',
  de: 'German', german: 'German',
  fr: 'French', french: 'French',
  ru: 'Russian', russian: 'Russian',
  pt: 'Portuguese', 'pt-br': 'Portuguese', portuguese: 'Portuguese',
  es: 'Spanish', spanish: 'Spanish',
  it: 'Italian', italian: 'Italian',
});
const BASES_AUTORIZACAO = new Set(['minha_voz', 'permissao_documentada']);
const EXTENSOES_AUDIO = new Set(['.wav', '.mp3', '.m4a', '.flac', '.ogg', '.opus', '.aac', '.webm', '.mp4']);

function acharPrograma(nome, env = process.env) {
  for (const dir of String(env.PATH || '').split(path.delimiter).filter((d) => path.isAbsolute(d))) {
    const arquivo = path.join(dir, nome);
    try {
      fs.accessSync(arquivo, fs.constants.X_OK);
      if (fs.statSync(arquivo).isFile()) return arquivo;
    } catch { /* tenta o próximo diretório */ }
  }
  return null;
}

function normalizarIdioma(idioma = 'Portuguese') {
  const chave = String(idioma).trim().toLowerCase().replace(/_/g, '-');
  const resultado = LANGUAGES[chave];
  if (!resultado) throw new Error('Idioma não suportado. Use Chinese, English, Japanese, Korean, German, French, Russian, Portuguese, Spanish ou Italian.');
  return resultado;
}

function normalizarModelo(modelo, env = process.env) {
  const informado = String(modelo || env.GEMINI_CODE_VOICE_CLONE_MODEL || MODELS.small).trim();
  if (informado === MODELS.small || informado === MODELS.large) return informado;
  throw new Error('Modelo de clonagem inválido. Use o Qwen3-TTS Base 0.6B ou 1.7B oficial.');
}

function destinoNovo(saida, cwd = process.cwd()) {
  const base = path.resolve(cwd, saida || 'voz-clonada.wav');
  if (path.extname(base).toLowerCase() !== '.wav') throw new Error('A saída precisa ter extensão .wav.');
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  const extensao = path.extname(base);
  const raiz = base.slice(0, -extensao.length);
  let destino = base;
  for (let n = 2; fs.existsSync(destino) || fs.existsSync(destino.replace(/\.wav$/i, '.metadata.json')); n++) {
    destino = raiz + '-' + n + extensao;
  }
  if (isProtected(destino) || isSecret(destino) || isProtected(path.dirname(destino)) || isSecret(path.dirname(destino))) {
    throw new Error('O destino é protegido pelo Gemini-Code. Escolha outra pasta.');
  }
  const bloqueioConvidado = require('./tools/protectedPaths').foraDoProjetoParaConvidado(destino);
  if (bloqueioConvidado) throw new Error(bloqueioConvidado);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  return destino;
}

function executarFfmpeg(binario, args, execFileFn = execFile) {
  return new Promise((resolve, reject) => {
    execFileFn(binario, args, { timeout: 120000, maxBuffer: 2 * 1024 * 1024 }, (erro, stdout, stderr) => {
      if (erro) {
        reject(new Error('Não foi possível preparar o áudio de referência com FFmpeg: ' +
          String(stderr || erro.message).trim().slice(0, 600)));
      } else resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function executarPython(python, script, payload, {
  spawnFn = spawn, timeoutMs = TIMEOUT_MS,
} = {}) {
  return new Promise((resolve, reject) => {
    let child;
    let stdout = '';
    let stderr = '';
    let finalizado = false;
    const maxLog = 2 * 1024 * 1024;
    const timer = setTimeout(() => {
      if (child && !finalizado) child.kill('SIGKILL');
      terminar(new Error('A geração de voz excedeu o limite de 30 minutos.'));
    }, timeoutMs);
    const terminar = (erro, resultado) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      if (erro) reject(erro);
      else resolve(resultado);
    };
    try {
      child = spawnFn(python, [script], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      child.stdout.on('data', (chunk) => { if (stdout.length < maxLog) stdout += String(chunk).slice(0, maxLog - stdout.length); });
      child.stderr.on('data', (chunk) => { if (stderr.length < maxLog) stderr += String(chunk).slice(0, maxLog - stderr.length); });
      child.on('error', (erro) => terminar(new Error('Não consegui iniciar Python (' + python + '): ' + erro.message)));
      child.on('close', (codigo) => {
        if (codigo !== 0) {
          const detalhe = (stderr || stdout).trim().slice(-1800);
          const dica = /(No module named ['"]qwen_tts|ModuleNotFoundError)/i.test(detalhe)
            ? ' Instale as dependências conforme docs/CLONAGEM_DE_VOZ.md.' : '';
          terminar(new Error('Qwen3-TTS não conseguiu gerar a voz.' +
            (detalhe ? ' Detalhe: ' + detalhe : ' Código de saída: ' + codigo) + dica));
          return;
        }
        terminar(null, { stdout, stderr });
      });
      child.stdin.on('error', (erro) => {
        if (!finalizado) terminar(new Error('Falha ao enviar os parâmetros locais ao Python: ' + erro.message));
      });
      child.stdin.end(JSON.stringify(payload));
    } catch (erro) {
      terminar(new Error('Falha ao iniciar a geração local: ' + erro.message));
    }
  });
}

/**
 * Gera fala local usando um áudio de referência. Esta função exige que a confirmação interativa
 * de consentimento já tenha sido obtida por voice_clone; rotinas sem usuário presente não a recebem.
 */
async function gerar({
  texto, referencia, textoReferencia, idioma = 'Portuguese', saida, modelo,
  baseAutorizacao, consentimentoConfirmado = false, cwd = process.cwd(), env = process.env,
  ffmpegBin, pythonBin, execFileFn = execFile, spawnFn = spawn,
  executarFfmpegFn = executarFfmpeg, executarPythonFn = executarPython,
} = {}) {
  const conteudo = String(texto || '').trim();
  const referenciaTexto = String(textoReferencia || '').trim();
  if (!conteudo) throw new Error('Informe o texto que será falado.');
  if (conteudo.length > MAX_TEXT) throw new Error('O texto passa do limite de ' + MAX_TEXT + ' caracteres.');
  if (!referenciaTexto) throw new Error('Informe a transcrição exata do áudio de referência.');
  if (referenciaTexto.length > MAX_REFERENCE_TEXT) throw new Error('A transcrição de referência passa de ' + MAX_REFERENCE_TEXT + ' caracteres.');
  if (consentimentoConfirmado !== true || !BASES_AUTORIZACAO.has(baseAutorizacao)) {
    throw new Error('A clonagem foi bloqueada: falta a confirmação direta de que a voz é sua ou tem autorização documentada.');
  }
  const lang = normalizarIdioma(idioma);
  const model = normalizarModelo(modelo, env);
  if (typeof referencia !== 'string' || !referencia.trim()) throw new Error('Informe o caminho local do áudio de referência.');
  const entrada = path.resolve(cwd, referencia);
  if (!EXTENSOES_AUDIO.has(path.extname(entrada).toLowerCase())) {
    throw new Error('Formato de referência não suportado. Use WAV, MP3, M4A, FLAC, OGG, OPUS, AAC, WEBM ou MP4.');
  }
  const guardas = require('./tools/protectedPaths');
  if (guardas.isSecret(entrada)) throw new Error('O áudio de referência está em uma área privada/protegida e não pode ser usado.');
  let stat;
  try { stat = fs.statSync(entrada); } catch { throw new Error('Áudio de referência não encontrado: ' + referencia); }
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_REFERENCE_BYTES) {
    throw new Error('O áudio deve ser um arquivo válido de até 50 MB.');
  }
  const ffmpeg = ffmpegBin || acharPrograma('ffmpeg', env);
  if (!ffmpeg) throw new Error('FFmpeg não encontrado. Instale-o para converter a referência em WAV mono 24 kHz.');
  const python = pythonBin || env.GEMINI_CODE_PYTHON || acharPrograma('python3', env) || acharPrograma('python', env);
  if (!python) throw new Error('Python não encontrado. Configure GEMINI_CODE_PYTHON ou instale Python 3.12.');
  const script = path.resolve(__dirname, '..', 'scripts', 'voice_clone.py');
  if (!fs.existsSync(script)) throw new Error('O script local de voz não está instalado no Gemini-Code.');
  const destino = destinoNovo(saida, cwd);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-voice-'));
  const referenciaWav = path.join(tempDir, 'referencia-24k-mono.wav');
  try {
    await executarFfmpegFn(ffmpeg, [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      '-i', entrada, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '24000',
      '-t', String(MAX_REFERENCE_SECONDS), '-c:a', 'pcm_s16le', referenciaWav,
    ], execFileFn);
    if (!fs.existsSync(referenciaWav) || fs.statSync(referenciaWav).size < 1024) {
      throw new Error('O FFmpeg não conseguiu extrair uma gravação de voz válida.');
    }
    await executarPythonFn(python, script, {
      texto: conteudo, referencia: referenciaWav, texto_referencia: referenciaTexto,
      idioma: lang, saida: destino, modelo: model,
      base_autorizacao: baseAutorizacao, consentimento_confirmado: true,
    }, { spawnFn });
    const metadata = destino.replace(/\.wav$/i, '.metadata.json');
    if (!fs.existsSync(destino) || !fs.statSync(destino).isFile() || fs.statSync(destino).size < 1024) {
      try { fs.rmSync(destino, { force: true }); } catch { /* limpeza best effort */ }
      throw new Error('O Qwen3-TTS terminou, mas não criou um arquivo WAV válido.');
    }
    if (!fs.existsSync(metadata)) {
      try { fs.rmSync(destino, { force: true }); } catch { /* limpeza best effort */ }
      throw new Error('O Qwen3-TTS não criou o aviso de metadados do áudio sintético.');
    }
    return {
      arquivo: destino, metadados: metadata, formato: 'wav',
      bytes: fs.statSync(destino).size, modelo: model, idioma: lang,
      referenciaProcessadaLocalmente: true,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

module.exports = {
  MAX_TEXT, MAX_REFERENCE_TEXT, MAX_REFERENCE_BYTES, MAX_REFERENCE_SECONDS,
  MIN_REFERENCE_SECONDS, TIMEOUT_MS, MODELS, LANGUAGES, BASES_AUTORIZACAO,
  acharPrograma, normalizarIdioma, normalizarModelo, destinoNovo,
  executarFfmpeg, executarPython, gerar,
};
