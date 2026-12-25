'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PARAMETROS = Object.freeze({ N: 32768, r: 8, p: 3, maxmem: 128 * 1024 * 1024 });
const TAMANHO_HASH = 32;

function derivar(senha, salt) {
  const material = Buffer.from(senha, 'utf8');
  try { return crypto.scryptSync(material, salt, TAMANHO_HASH, PARAMETROS); }
  finally { material.fill(0); }
}

function gravarSeguro(arquivo, registro) {
  const pasta = path.dirname(arquivo);
  fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') fs.chmodSync(pasta, 0o700);
  const temporario = arquivo + '.tmp';
  let fd;
  try {
    fd = require('./caminhos').abrirSemLink(temporario, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC, 0o600);
    if (process.platform !== 'win32') fs.fchmodSync(fd, 0o600);
    fs.writeFileSync(fd, JSON.stringify(registro) + '\n', 'utf8');
    try { fs.fsyncSync(fd); } catch { /* sistema de arquivos sem fsync */ }
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  fs.renameSync(temporario, arquivo);
  if (process.platform !== 'win32') fs.chmodSync(arquivo, 0o600);
}

function comparar(a, b) {
  return Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function criarVerificadorSenha(senha, arquivo) {
  if (typeof senha !== 'string' || senha.length < 16 || Buffer.byteLength(senha, 'utf8') > 1024) {
    throw new Error('Senha web inválida.');
  }
  const destino = path.resolve(arquivo);
  let registro;
  try {
    const st = fs.lstatSync(destino);
    if (st.isSymbolicLink() || !st.isFile() || st.size > 4096) throw new Error('Registro de autenticação inválido.');
    registro = JSON.parse(fs.readFileSync(destino, 'utf8'));
  } catch (erro) {
    if (!erro || erro.code !== 'ENOENT') throw new Error('Não foi possível ler o registro de autenticação.', { cause: erro });
  }

  function novoRegistro(valor) {
    const salt = crypto.randomBytes(16);
    const hash = derivar(valor, salt);
    try {
      const novo = { version: 1, algorithm: 'scrypt', N: PARAMETROS.N, r: PARAMETROS.r, p: PARAMETROS.p, salt: salt.toString('hex'), hash: hash.toString('hex') };
      gravarSeguro(destino, novo);
      return novo;
    } finally {
      salt.fill(0);
      hash.fill(0);
    }
  }

  if (!registro) registro = novoRegistro(senha);

  function validarRegistroAtual() {
    if (!registro || typeof registro !== 'object' || Array.isArray(registro)) throw new Error('Registro de autenticação inválido.');
    if (registro.algorithm === 'sha256' && typeof registro.digest === 'string' && /^[a-f0-9]{64}$/i.test(registro.digest)) return 'sha256';
    if (registro.version !== 1 || registro.algorithm !== 'scrypt' || registro.N !== PARAMETROS.N || registro.r !== PARAMETROS.r || registro.p !== PARAMETROS.p
      || typeof registro.salt !== 'string' || !/^[a-f0-9]{32}$/i.test(registro.salt)
      || typeof registro.hash !== 'string' || !/^[a-f0-9]{64}$/i.test(registro.hash)) {
      throw new Error('Registro de autenticação inválido.');
    }
    return 'scrypt';
  }

  let formato = validarRegistroAtual();
  // A variável de ambiente continua sendo a fonte de configuração do dono:
  // se ele trocar a senha, atualizamos o verificador sem guardar a senha em disco.
  if (formato === 'sha256') {
    // Se a senha configurada ainda corresponde ao hash legado, migra já na inicialização (não espera o próximo login).
    const legado = crypto.createHash('sha256').update(senha).digest();
    const esperado = Buffer.from(registro.digest, 'hex');
    let corresponde;
    try { corresponde = comparar(legado, esperado); }
    finally { legado.fill(0); esperado.fill(0); }
    if (corresponde) { registro = novoRegistro(senha); formato = 'scrypt'; }
  } else if (formato === 'scrypt') {
    const salt = Buffer.from(registro.salt, 'hex');
    const calculado = derivar(senha, salt);
    const esperado = Buffer.from(registro.hash, 'hex');
    let corresponde;
    try { corresponde = comparar(calculado, esperado); }
    finally { salt.fill(0); calculado.fill(0); esperado.fill(0); }
    if (!corresponde) registro = novoRegistro(senha);
  }
  return Object.freeze({
    verificar(candidato) {
      if (typeof candidato !== 'string' || Buffer.byteLength(candidato, 'utf8') > 1024) return false;
      if (formato === 'sha256') {
        const legado = crypto.createHash('sha256').update(candidato).digest();
        const esperado = Buffer.from(registro.digest, 'hex');
        const valido = comparar(legado, esperado);
        legado.fill(0);
        esperado.fill(0);
        if (valido) {
          registro = novoRegistro(candidato);
          formato = 'scrypt';
          return true;
        }
        return false;
      }
      const salt = Buffer.from(registro.salt, 'hex');
      const calculado = derivar(candidato, salt);
      const esperado = Buffer.from(registro.hash, 'hex');
      try { return comparar(calculado, esperado); }
      finally { salt.fill(0); calculado.fill(0); esperado.fill(0); }
    },
  });
}

module.exports = { PARAMETROS, criarVerificadorSenha };
