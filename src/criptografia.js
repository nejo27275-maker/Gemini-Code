'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FORMATO = 'GCCRYPT';
const VERSAO = 2;
const ALGORITMO = 'aes-256-gcm';
const KDF_LEGADO = Object.freeze({ name: 'scrypt', N: 32768, r: 8, p: 3 });
const KDF_ARGON2ID = Object.freeze({ name: 'argon2id', memory: 65536, passes: 3, parallelism: 2 });
const KDF = typeof crypto.argon2Sync === 'function' ? KDF_ARGON2ID : KDF_LEGADO;
const MAX_PLAINTEXT_BYTES = 64 * 1024 * 1024;
const MAX_ENVELOPE_BYTES = 90 * 1024 * 1024;
const AAD_V1 = Buffer.from('GEMINI-CODE/GCCRYPT/v1', 'utf8');
const AAD_V2 = Buffer.from('GEMINI-CODE/GCCRYPT/v2', 'utf8');

function validarSenha(senha, criar = false) {
  if (typeof senha !== 'string' || senha.length === 0 || Buffer.byteLength(senha, 'utf8') > 1024) {
    throw new Error('Informe uma senha válida (até 1024 bytes).');
  }
  if (criar && senha.length < 16) throw new Error('Use uma senha com pelo menos 16 caracteres.');
}

function criarParametrosKdf(salt) {
  return { ...KDF, salt: salt.toString('hex') };
}

function normalizarKdfLegado(kdf) {
  if (!kdf || typeof kdf !== 'object') throw new Error('Parâmetros de derivação de chave inválidos.');
  return {
    name: kdf.name || kdf.nome,
    N: kdf.N,
    r: kdf.r,
    p: kdf.p,
  };
}

function validarParametrosKdf(kdf) {
  const normalizado = normalizarKdfLegado(kdf);
  if (normalizado.name === 'argon2id') {
    if (kdf.memory !== 65536 || kdf.passes !== 3 || kdf.parallelism !== 2) {
      throw new Error('Parâmetros Argon2id inválidos ou não suportados.');
    }
    if (typeof crypto.argon2Sync !== 'function') {
      throw new Error('Este Node.js não oferece Argon2id nativo. Atualize para Node.js 24.7 ou superior para abrir este arquivo.');
    }
    return 'argon2id';
  }
  if (normalizado.name === 'scrypt' && normalizado.N === 32768 && normalizado.r === 8 && normalizado.p === 3) {
    return 'scrypt';
  }
  throw new Error('Parâmetros de derivação de chave inválidos ou não suportados.');
}

function derivarChave(senha, salt, kdf) {
  const tipo = validarParametrosKdf(kdf);
  const material = Buffer.from(senha, 'utf8');
  try {
    if (tipo === 'argon2id') {
      return crypto.argon2Sync('argon2id', {
        message: material,
        nonce: salt,
        parallelism: 2,
        tagLength: 32,
        memory: 65536,
        passes: 3,
      });
    }
    return crypto.scryptSync(material, salt, 32, {
      N: 32768, r: 8, p: 3, maxmem: 128 * 1024 * 1024,
    });
  } finally {
    material.fill(0);
  }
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
  const kdf = criarParametrosKdf(salt);
  const chave = derivarChave(senha, salt, kdf);
  try {
    const cipher = crypto.createCipheriv(ALGORITMO, chave, iv, { authTagLength: 16 });
    cipher.setAAD(AAD_V2);
    const payload = Buffer.concat([cipher.update(plano), cipher.final()]);
    const envelope = {
      format: FORMATO,
      version: VERSAO,
      kdf,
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

  if (!doc || doc.format !== FORMATO || ![1, VERSAO].includes(doc.version)) {
    throw new Error('Formato de criptografia desconhecido ou versão não suportada.');
  }
  if (!doc.kdf || !doc.cipher || doc.cipher.name !== ALGORITMO) {
    throw new Error('Parâmetros ou algoritmo de criptografia inválidos.');
  }
  const salt = hexBuffer(doc.kdf.salt, 16, 'salt');
  const iv = hexBuffer(doc.cipher.iv, 12, 'iv');
  const tag = hexBuffer(doc.cipher.tag, 16, 'tag');
  const payload = Buffer.from(typeof doc.payload === 'string' ? doc.payload : '', 'base64');
  if (typeof doc.payload !== 'string' || payload.length > MAX_PLAINTEXT_BYTES || payload.toString('base64') !== doc.payload) {
    throw new Error('Arquivo GCCRYPT inválido: conteúdo codificado incorretamente ou acima do limite.');
  }

  let kdf;
  if (doc.version === 1) {
    const legado = normalizarKdfLegado(doc.kdf);
    if (legado.name !== 'scrypt' || legado.N !== 32768 || legado.r !== 8 || legado.p !== 3) {
      throw new Error('Parâmetros de derivação de chave legados inválidos.');
    }
    kdf = { name: 'scrypt', N: 32768, r: 8, p: 3 };
  } else {
    kdf = doc.kdf;
  }
  const chave = derivarChave(senha, salt, kdf);
  try {
    const decipher = crypto.createDecipheriv(ALGORITMO, chave, iv, { authTagLength: 16 });
    decipher.setAAD(doc.version === 1 ? AAD_V1 : AAD_V2);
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
    if (erro.code === 'ELOOP') throw new Error('Por segurança, não leio um link simbólico.', { cause: erro });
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
    if (erro.code === 'EEXIST') throw new Error('O arquivo de saída já existe: ' + absoluto + '. Nada foi sobrescrito.', { cause: erro });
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
  criarParametrosKdf, derivarChave, validarSenha,
  cifrarBuffer, decifrarBuffer, cifrarArquivo, decifrarArquivo,
};
