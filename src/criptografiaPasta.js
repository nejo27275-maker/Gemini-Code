'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const criptografia = require('./criptografia');

const FORMATO = 'GCCRYPT-DIR';
const VERSAO = 1;
const MAX_ARQUIVOS = 50000;
const MAX_TOTAL = 45 * 1024 * 1024;

function caminhoSeguro(relativo) {
  if (typeof relativo !== 'string' || !relativo || relativo.length > 4096 || relativo.includes('\\') || path.isAbsolute(relativo)) return false;
  const partes = relativo.split('/');
  return partes.every((p) => p && p !== '.' && p !== '..' && !/[<>:"|?*\x00-\x1f]/.test(p) && !/[. ]$/.test(p));
}

function listarArquivos(raiz) {
  const arquivos = [];
  let total = 0;
  function visitar(pasta, prefixo) {
    for (const entrada of fs.readdirSync(pasta, { withFileTypes: true })) {
      const absoluto = path.join(pasta, entrada.name);
      const relativo = prefixo ? prefixo + '/' + entrada.name : entrada.name;
      const st = fs.lstatSync(absoluto);
      if (st.isSymbolicLink()) throw new Error('A pasta contém link simbólico; remova-o antes de criar o cofre: ' + relativo);
      if (st.isDirectory()) visitar(absoluto, relativo);
      else if (st.isFile()) {
        total += st.size;
        if (total > MAX_TOTAL) throw new Error('A pasta excede o limite total de 45 MiB.');
        arquivos.push({ absoluto, caminho: relativo, bytes: st.size });
        if (arquivos.length > MAX_ARQUIVOS) throw new Error('A pasta excede 50.000 arquivos.');
      } else throw new Error('A pasta contém um item especial não suportado: ' + relativo);
    }
  }
  const st = fs.lstatSync(raiz);
  if (!st.isDirectory() || st.isSymbolicLink()) throw new Error('A origem precisa ser uma pasta comum, sem link simbólico.');
  visitar(raiz, '');
  return { arquivos, total };
}

function gravarNovo(destino, buffer) {
  const fd = fs.openSync(destino, 'wx', 0o600);
  try { fs.writeFileSync(fd, buffer); fs.fsyncSync(fd); }
  catch (error) { try { fs.unlinkSync(destino); } catch {} throw error; }
  finally { fs.closeSync(fd); }
  return path.resolve(destino);
}

function criptografarPasta(origem, destino, senha) {
  criptografia.validarSenha(senha, true);
  const raiz = path.resolve(origem);
  const saida = path.resolve(destino || (raiz + '.gccvault'));
  if (raiz === saida || saida.startsWith(raiz + path.sep) || raiz.startsWith(saida + path.sep)) {
    throw new Error('O cofre precisa ficar fora da pasta de origem.');
  }
  if (fs.existsSync(saida)) throw new Error('O destino já existe. Nada foi sobrescrito: ' + saida);
  const { arquivos, total } = listarArquivos(raiz);
  const manifest = { format: FORMATO, version: VERSAO, files: [] };
  for (const item of arquivos) {
    const bytes = fs.readFileSync(item.absoluto);
    if (bytes.length !== item.bytes) throw new Error('Um arquivo mudou durante a leitura: ' + item.caminho);
    manifest.files.push({ path: item.caminho, data: bytes.toString('base64'), size: bytes.length });
    bytes.fill(0);
  }
  const json = Buffer.from(JSON.stringify(manifest), 'utf8');
  try {
    const envelope = criptografia.cifrarBuffer(json, senha);
    try { return { caminho: gravarNovo(saida, envelope), arquivos: arquivos.length, bytes: total }; }
    finally { envelope.fill(0); }
  } finally { json.fill(0); }
}

function decifrarPasta(arquivo, destino, senha) {
  criptografia.validarSenha(senha);
  const origem = path.resolve(arquivo);
  const saida = path.resolve(destino || (origem + '.recuperada'));
  if (saida === origem || saida.startsWith(origem + path.sep)) throw new Error('O destino precisa ser diferente do arquivo-cofre.');
  const st = fs.lstatSync(origem);
  if (!st.isFile() || st.isSymbolicLink() || st.size > 90 * 1024 * 1024) throw new Error('O arquivo-cofre é inválido ou excede o limite.');
  if (fs.existsSync(saida)) throw new Error('A pasta de destino já existe. Nada foi sobrescrito: ' + saida);
  const cifrado = fs.readFileSync(origem);
  const json = criptografia.decifrarBuffer(cifrado, senha);
  cifrado.fill(0);
  let manifest;
  try { manifest = JSON.parse(json.toString('utf8')); }
  catch { json.fill(0); throw new Error('Índice autenticado do cofre inválido.'); }
  if (!manifest || manifest.format !== FORMATO || manifest.version !== VERSAO || !Array.isArray(manifest.files) || manifest.files.length > MAX_ARQUIVOS) {
    json.fill(0); throw new Error('Índice autenticado do cofre inválido ou acima do limite.');
  }
  let total = 0;
  const vistos = new Set();
  for (const item of manifest.files) {
    if (!item || !caminhoSeguro(item.path) || vistos.has(item.path) || !Number.isSafeInteger(item.size) || item.size < 0 || typeof item.data !== 'string') {
      json.fill(0); throw new Error('O índice do cofre contém um caminho ou arquivo inválido.');
    }
    vistos.add(item.path);
    const dados = Buffer.from(item.data, 'base64');
    if (dados.length !== item.size || dados.toString('base64') !== item.data) { json.fill(0); throw new Error('Um arquivo do cofre tem tamanho ou codificação inválida.'); }
    total += dados.length;
    dados.fill(0);
    if (total > MAX_TOTAL) { json.fill(0); throw new Error('O conteúdo do cofre excede o limite de 45 MiB.'); }
  }
  const pai = path.dirname(saida);
  fs.mkdirSync(pai, { recursive: true });
  const staging = path.join(pai, '.gccrypt-stage-' + crypto.randomBytes(12).toString('hex'));
  fs.mkdirSync(staging, { mode: 0o700 });
  try {
    for (const item of manifest.files) {
      const partes = item.path.split('/');
      const destinoArquivo = path.join(staging, ...partes);
      const resolvido = path.resolve(destinoArquivo);
      if (!resolvido.startsWith(path.resolve(staging) + path.sep)) throw new Error('Caminho bloqueado durante a extração.');
      fs.mkdirSync(path.dirname(destinoArquivo), { recursive: true, mode: 0o700 });
      const dados = Buffer.from(item.data, 'base64');
      try { const fd = fs.openSync(destinoArquivo, 'wx', 0o600); try { fs.writeFileSync(fd, dados); } finally { fs.closeSync(fd); } }
      finally { dados.fill(0); }
    }
    if (fs.existsSync(saida)) throw new Error('O destino apareceu durante a extração; nada foi sobrescrito.');
    fs.renameSync(staging, saida);
    json.fill(0);
    return { caminho: saida, arquivos: manifest.files.length, bytes: total };
  } catch (erro) {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch {}
    json.fill(0);
    throw erro;
  }
}

module.exports = { FORMATO, VERSAO, criptografarPasta, decifrarPasta };
