'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { trocarArquivo } = require('./trocarArquivo');
const criptografia = require('./criptografia');

const FORMATO = 'GCCRYPT-DIR';
const VERSAO = 1;
const MAX_ARQUIVOS = 50000;
const MAX_TOTAL = 45 * 1024 * 1024;

// eslint-disable-next-line no-control-regex -- recusar caracteres de controle num nome de arquivo é o objetivo
const PROIBIDOS_NO_NOME = /[<>:"|?*\x00-\x1f]/;

function caminhoSeguro(relativo) {
  if (typeof relativo !== 'string' || !relativo || relativo.length > 4096 || relativo.includes('\\') || path.isAbsolute(relativo)) return false;
  const partes = relativo.split('/');
  return partes.every((p) => p && p !== '.' && p !== '..' && !PROIBIDOS_NO_NOME.test(p) && !/[. ]$/.test(p));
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
    if (!item || !caminhoSeguro(item.path) || vistos.has(item.path) || !Number.isSafeInteger(item.size) || item.size < 0 || typeof item.data !== 'string' || (item.mode !== undefined && ![0o644, 0o755].includes(item.mode))) {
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
      try { const fd = fs.openSync(destinoArquivo, 'wx', item.mode === 0o755 ? 0o700 : 0o600); try { fs.writeFileSync(fd, dados); } finally { fs.closeSync(fd); } }
      finally { dados.fill(0); }
    }
    if (fs.existsSync(saida)) throw new Error('O destino apareceu durante a extração; nada foi sobrescrito.');
    trocarArquivo(staging, saida);
    json.fill(0);
    return { caminho: saida, arquivos: manifest.files.length, bytes: total };
  } catch (erro) {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch {}
    json.fill(0);
    throw erro;
  }
}


function executarGit(args, cwd, opcoes = {}) {
  const { execFileSync } = require('node:child_process');
  return execFileSync('git', args, {
    cwd,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
    ...opcoes,
  });
}

function criptografarBranch(diretorio, destino, senha) {
  criptografia.validarSenha(senha, true);
  const solicitado = path.resolve(diretorio || '.');
  const raiz = executarGit(['rev-parse', '--show-toplevel'], solicitado, { encoding: 'utf8' }).trim();
  const commit = executarGit(['rev-parse', 'HEAD'], raiz, { encoding: 'utf8' }).trim();
  // v0.93.0: "symbolic-ref" e não "branch --show-current" (só existe a partir do Git 2.22): num Git mais antigo, o
  // comando falhava e o cofre do branch não era criado. Com o HEAD solto, ele sai com erro e quieto (-q).
  let branch = '(detached HEAD)';
  try { branch = executarGit(['symbolic-ref', '--short', '-q', 'HEAD'], raiz, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || branch; } catch { /* HEAD solto */ }
  const lista = executarGit(['ls-tree', '-rz', '--full-tree', 'HEAD'], raiz);
  const saida = path.resolve(destino || (raiz + '.gccbranchvault'));
  if (saida === raiz || saida.startsWith(raiz + path.sep) || raiz.startsWith(saida + path.sep)) {
    throw new Error('O arquivo-cofre precisa ficar fora da pasta do repositório.');
  }
  if (fs.existsSync(saida)) throw new Error('O destino já existe. Nada foi sobrescrito: ' + saida);

  const entradas = lista.toString('utf8').split('\0').filter(Boolean);
  if (!entradas.length) throw new Error('O branch não possui arquivos rastreados no commit atual.');
  if (entradas.length > MAX_ARQUIVOS) throw new Error('O branch excede 50.000 arquivos.');
  const arquivos = [];
  for (const linha of entradas) {
    const tab = linha.indexOf('\t');
    if (tab < 0) throw new Error('O índice Git contém uma entrada inválida.');
    const metadados = linha.slice(0, tab).split(' ');
    const modo = metadados[0];
    const tipo = metadados[1];
    const blob = metadados[2];
    const relativo = linha.slice(tab + 1);
    if (!caminhoSeguro(relativo) || tipo !== 'blob' || !['100644', '100755'].includes(modo) || !/^[0-9a-f]{40,64}$/i.test(blob || '')) {
      throw new Error('O branch contém um caminho, link simbólico ou submódulo não suportado: ' + relativo);
    }
    arquivos.push({ caminho: relativo, blob, mode: modo === '100755' ? 0o755 : 0o644 });
  }

  // Lê todos os blobs em uma única chamada do Git, sem iniciar um processo por arquivo.
  const resposta = executarGit(['cat-file', '--batch'], raiz, {
    input: Buffer.from(arquivos.map((item) => item.blob).join('\n') + '\n'),
  });
  const manifest = { format: FORMATO, version: VERSAO, kind: 'git-branch', branch, commit, files: [] };
  let total = 0;
  let offset = 0;
  try {
    for (const item of arquivos) {
      const fimCabecalho = resposta.indexOf(10, offset);
      if (fimCabecalho < 0) throw new Error('Resposta incompleta do banco de objetos Git.');
      const cabecalho = resposta.subarray(offset, fimCabecalho).toString('ascii').split(' ');
      if (cabecalho[1] !== 'blob') throw new Error('O Git retornou um objeto que não é arquivo.');
      const tamanho = Number(cabecalho[2]);
      if (!Number.isSafeInteger(tamanho) || tamanho < 0 || offset + (fimCabecalho - offset) + 1 + tamanho >= resposta.length + 1) {
        throw new Error('Tamanho de blob inválido na leitura do Git.');
      }
      const inicioDados = fimCabecalho + 1;
      const fimDados = inicioDados + tamanho;
      const dados = resposta.subarray(inicioDados, fimDados);
      if (resposta[fimDados] !== 10) throw new Error('Separador de blob inválido na resposta do Git.');
      total += tamanho;
      if (total > MAX_TOTAL) throw new Error('O branch excede o limite total de 45 MiB.');
      manifest.files.push({
        path: item.caminho,
        data: dados.toString('base64'),
        size: tamanho,
        mode: item.mode,
      });
      offset = fimDados + 1;
    }

    const json = Buffer.from(JSON.stringify(manifest), 'utf8');
    try {
      const envelope = criptografia.cifrarBuffer(json, senha);
      try {
        const caminho = gravarNovo(saida, envelope);
        return { caminho, arquivos: manifest.files.length, bytes: total, branch, commit };
      } finally { envelope.fill(0); }
    } finally { json.fill(0); }
  } finally { resposta.fill(0); }
}

module.exports = { FORMATO, VERSAO, criptografarPasta, decifrarPasta, criptografarBranch };
