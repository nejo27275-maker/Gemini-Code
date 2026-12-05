'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FORMATO = 'GCCRYPT';
const VERSAO = 1;
const ALGORITMO = 'aes-256-gcm';
const KDF = Object.freeze({ nome: 'scrypt', N: 32768, r: 8, p: 3 });
const MAX_PLAINTEXT_BYTES = 64 * 1024 * 1024;
const MAX_ENVELOPE_BYTES = 90 * 1024 * 1024;
const AAD = Buffer.from('GEMINI-CODE/GCCRYPT/v1', 'utf8');
const MAXMEM = 128 * 1024 * 1024;

function validarSenha(senha, criar = false) {
  if (typeof senha !== 'string' || senha.length === 0 || Buffer.byteLength(senha, 'utf8') > 1024) {
    throw new Error('Informe uma senha válida (até 1024 bytes).');
  }
  if (criar && senha.length < 12) throw new Error('Use uma senha com pelo menos 12 caracteres.');
}

function derivarChave(senha, salt) {
  return crypto.scryptSync(Buffer.from(senha, 'utf8'), salt, 32, {
    N: KDF.N, r: KDF.r, p: KDF.p, maxmem: MAXMEM,
  });
}

function cifrarBuffer(dados, senha) {
  if (!Buffer.isBuffer(dados) && !(dados instanceof Uint8Array)) {
    throw new TypeError('Os dados precisam ser Buffer ou Uint8Array.');
  }
  validarSenha(senha, true);
  const plano = Buffer.from(dados);
  if (plano.length > MAX_PLAINTEXT_BYTES) throw new Error('Arquivo maior que o limite de 64 MiB.');

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const chave = derivarChave(senha, salt);
  try {
    const cipher = crypto.createCipheriv(ALGORITMO, chave, iv, { authTagLength: 16 });
    cipher.setAAD(AAD);
    const payload = Buffer.concat([cipher.update(plano), cipher.final()]);
    const envelope = {
      format: FORMATO,
      version: VERSAO,
      kdf: { ...KDF, salt: salt.toString('hex') },
      cipher: {
        name: ALGORITMO,
        iv: iv.toString('hex'),
        tag: cipher.getAuthTag().toString('hex'),
      },
      payload: payload.toString('base64'),
    };
    return Buffer.from(JSON.stringify(envelope, null, 2) + '\n', 'utf8');
  } finally {
    chave.fill(0);
    plano.fill(0);
  }
}

function hexBuffer(valor, bytes, campo) {
  if (typeof valor !== 'string' || !new RegExp('^[0-9a-f]{' + (bytes * 2) + '}$', 'i').test(valor)) {
    throw new Error('Arquivo GCCRYPT inválido: campo ' + campo + ' incorreto.');
  }
  return Buffer.from(valor, 'hex');
}

function decifrarBuffer(arquivoCifrado, senha) {
  validarSenha(senha);
  const entrada = Buffer.isBuffer(arquivoCifrado) ? arquivoCifrado : Buffer.from(arquivoCifrado);
  if (entrada.length > MAX_ENVELOPE_BYTES) throw new Error('Arquivo cifrado excede o limite permitido.');

  let doc;
  try { doc = JSON.parse(entrada.toString('utf8')); }
  catch { throw new Error('Arquivo inválido: não é um envelope GCCRYPT válido.'); }

  if (!doc || doc.format !== FORMATO || doc.version !== VERSAO) {
    throw new Error('Formato de criptografia desconhecido ou versão não suportada.');
  }
  if (!doc.kdf || doc.kdf.name !== KDF.nome || doc.kdf.N !== KDF.N || doc.kdf.r !== KDF.r || doc.kdf.p !== KDF.p) {
    throw new Error('Parâmetros de derivação de chave inválidos.');
  }
  if (!doc.cipher || doc.cipher.name !== ALGORITMO) throw new Error('Algoritmo de criptografia não suportado.');
  if (typeof doc.payload !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(doc.payload)) {
    throw new Error('Arquivo GCCRYPT inválido: conteúdo codificado incorretamente.');
  }

  const salt = hexBuffer(doc.kdf.salt, 16, 'salt');
  const iv = hexBuffer(doc.cipher.iv, 12, 'iv');
  const tag = hexBuffer(doc.cipher.tag, 16, 'tag');
  const payload = Buffer.from(doc.payload, 'base64');
  if (payload.length > MAX_PLAINTEXT_BYTES) throw new Error('Conteúdo maior que o limite permitido.');

  const chave = derivarChave(senha, salt);
  try {
    const decipher = crypto.createDecipheriv(ALGORITMO, chave, iv, { authTagLength: 16 });
    decipher.setAAD(AAD);
    decipher.setAuthTag(tag);
    try {
      const resultado = Buffer.concat([decipher.update(payload), decipher.final()]);
      if (resultado.length > MAX_PLAINTEXT_BYTES) {
        resultado.fill(0);
        throw new Error('Conteúdo maior que o limite permitido.');
      }
      return resultado;
    } catch {
      throw new Error('Senha incorreta ou arquivo adulterado. Nenhum dado foi recuperado.');
    }
  } finally {
    chave.fill(0);
  }
}

function lerArquivoRegular(caminho, limite) {
  const absoluto = path.resolve(caminho);
  let fd;
  try {
    const noFollow = fs.constants.O_NOFOLLOW || 0;
    fd = fs.openSync(absoluto, fs.constants.O_RDONLY | noFollow);
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error('A origem precisa ser um arquivo comum, sem link simbólico.');
    if (st.size > limite) throw new Error('Arquivo maior que o limite de ' + limite + ' bytes.');
    return fs.readFileSync(fd);
  } catch (erro) {
    if (erro.code === 'ELOOP') throw new Error('Por segurança, não leio um link simbólico.');
    throw erro;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function gravarArquivoNovo(caminho, dados) {
  const absoluto = path.resolve(caminho);
  let fd;
  let criado = false;
  try {
    const noFollow = fs.constants.O_NOFOLLOW || 0;
    fd = fs.openSync(absoluto, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | noFollow, 0o600);
    criado = true;
    fs.writeFileSync(fd, dados);
    try { fs.fsyncSync(fd); } catch { /* alguns sistemas de arquivos não oferecem fsync */ }
  } catch (erro) {
    if (criado) {
      try { fs.unlinkSync(absoluto); } catch { /* limpeza best-effort */ }
    }
    if (erro.code === 'EEXIST') throw new Error('O arquivo de saída já existe: ' + absoluto + '. Nada foi sobrescrito.');
    throw erro;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  try { fs.chmodSync(absoluto, 0o600); } catch { /* permissões POSIX podem não existir */ }
  return absoluto;
}

function cifrarArquivo(entrada, saida, senha) {
  const origem = path.resolve(entrada);
  const destino = path.resolve(saida || (origem + '.gcc'));
  if (origem === destino) throw new Error('A saída não pode ser o próprio arquivo de origem.');
  const plano = lerArquivoRegular(origem, MAX_PLAINTEXT_BYTES);
  const cifrado = cifrarBuffer(plano, senha);
  try { return { caminho: gravarArquivoNovo(destino, cifrado), bytes: plano.length }; }
  finally { plano.fill(0); cifrado.fill(0); }
}

function decifrarArquivo(entrada, saida, senha) {
  const origem = path.resolve(entrada);
  const destino = path.resolve(saida || (origem.toLowerCase().endsWith('.gcc')
    ? origem.slice(0, -4) : (origem + '.decifrado')));
  if (origem === destino) throw new Error('A saída não pode ser o próprio arquivo de origem.');
  const cifrado = lerArquivoRegular(origem, MAX_ENVELOPE_BYTES);
  const plano = decifrarBuffer(cifrado, senha);
  try { return { caminho: gravarArquivoNovo(destino, plano), bytes: plano.length }; }
  finally { cifrado.fill(0); plano.fill(0); }
}

module.exports = {
  FORMATO, VERSAO, KDF, MAX_PLAINTEXT_BYTES,
  cifrarBuffer, decifrarBuffer, cifrarArquivo, decifrarArquivo,
};
