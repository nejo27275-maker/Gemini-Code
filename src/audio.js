'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const MAX_TEXT = 10000;
const TIMEOUT_MS = 120000;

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

function destinoNovo(saida, cwd = process.cwd()) {
  const base = path.resolve(cwd, saida || 'audio-gerado.wav');
  if (path.extname(base).toLowerCase() !== '.wav') {
    throw new Error('A saída de voz deve ser .wav. A conversão para MP3 pode ser feita depois com FFmpeg.');
  }
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  let destino = base;
  const extensao = path.extname(base);
  const raiz = base.slice(0, -extensao.length);
  for (let n = 2; fs.existsSync(destino); n++) destino = raiz + '-' + n + extensao;
  if (isProtected(destino) || isSecret(destino) || isProtected(path.dirname(destino)) || isSecret(path.dirname(destino))) {
    throw new Error('O destino é protegido pelo Gemini-Code. Escolha outra pasta.');
  }
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  return destino;
}

function executar(arquivo, args, execFileFn = execFile) {
  return new Promise((resolve, reject) => {
    execFileFn(arquivo, args, { timeout: TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024 }, (erro, stdout, stderr) => {
      if (erro) {
        reject(new Error('O sintetizador de voz falhou: ' + String(stderr || erro.message).trim().slice(0, 500)));
        return;
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/**
 * Gera um arquivo WAV com uma voz sintética local. Não clona nem imita a voz de uma pessoa real.
 * O mecanismo e a voz são instalados/configurados pelo usuário no próprio aparelho.
 */
async function gerarFala({ texto, saida, voz = 'pt-br', velocidade = 160, cwd = process.cwd(), enginePath, env = process.env, execFileFn = execFile } = {}) {
  const conteudo = String(texto || '').trim();
  if (!conteudo) throw new Error('Informe o texto que será falado.');
  if (conteudo.length > MAX_TEXT) throw new Error('O texto passa do limite de ' + MAX_TEXT + ' caracteres.');
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(String(voz))) throw new Error('Nome de voz inválido.');
  const ritmo = Number(velocidade);
  if (!Number.isInteger(ritmo) || ritmo < 80 || ritmo > 300) throw new Error('A velocidade deve ficar entre 80 e 300 palavras por minuto.');

  const engine = enginePath || acharPrograma(['espeak-ng', 'espeak'], env);
  if (!engine) {
    throw new Error('Não encontrei espeak-ng/espeak. Instale um sintetizador local compatível e tente novamente. Nenhum áudio foi criado.');
  }
  const destino = destinoNovo(saida, cwd);
  await executar(engine, ['-v', String(voz), '-s', String(ritmo), '-w', destino, conteudo], execFileFn);
  if (!fs.existsSync(destino) || !fs.statSync(destino).isFile() || fs.statSync(destino).size < 44) {
    try { fs.rmSync(destino, { force: true }); } catch { /* limpeza best-effort */ }
    throw new Error('O sintetizador terminou, mas não criou um WAV válido.');
  }
  return { arquivo: destino, formato: 'wav', bytes: fs.statSync(destino).size, mecanismo: path.basename(engine) };
}

module.exports = { MAX_TEXT, TIMEOUT_MS, acharPrograma, destinoNovo, gerarFala };
