// src/antivirus/quarentena.js (v0.60.0) — isolar um arquivo perigoso sem apagar: ele sai de onde estava (Downloads,
// a pasta do projeto...) e vai para ~/.gemini-code/quarentena, sem permissão de execução, numa pasta que o modelo não lê
// nem grava (PROTECTED_DIRS e SECRET_DIRS) e que a sandbox esconde. Dá para devolver (restaurar) ou apagar de vez.
//  - mover é atômico quando dá (rename); entre discos (o armazenamento do Android e a pasta do Termux), copia sem
//    sobrescrever, confere o SHA-256 da cópia e só então apaga o original;
//  - restaurar nunca sobrescreve: se já existe um arquivo no lugar, pede outro destino;
//  - nada daqui é chamado pela IA sem a pessoa confirmar (a ferramenta pergunta sempre).
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ID_OK = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{8}$/;
const MAX_ITENS = 2000;

const dir = () => require('../config').QUARENTENA_DIR;

function sha256DoArquivo(p) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(p, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

/** A pasta da quarentena (criada com 0700), nunca um link. */
function pasta() {
  const d = dir();
  fs.mkdirSync(path.dirname(d), { recursive: true, mode: 0o700 });
  try { fs.mkdirSync(d, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const st = fs.lstatSync(d);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('a pasta da quarentena não é uma pasta comum');
  return d;
}

function novoId(agora = new Date()) {
  const p = (n, t = 2) => String(n).padStart(t, '0');
  return `${agora.getFullYear()}${p(agora.getMonth() + 1)}${p(agora.getDate())}-${p(agora.getHours())}${p(agora.getMinutes())}${p(agora.getSeconds())}-${crypto.randomBytes(4).toString('hex')}`;
}

/** Move sem sobrescrever: rename; entre discos, cópia exclusiva conferida pelo SHA-256 e só então apaga o original. */
function mover(de, para, { sha256 } = {}) {
  try {
    fs.linkSync(de, para); // atômico e nunca sobrescreve (EEXIST)
    fs.unlinkSync(de);
    return;
  } catch (e) {
    if (e.code === 'EEXIST') throw new Error('já existe um arquivo no destino', { cause: e });
    if (!['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EMLINK', 'ENOSYS', 'EACCES'].includes(e.code)) throw e;
  }
  fs.copyFileSync(de, para, fs.constants.COPYFILE_EXCL);
  const conferido = sha256DoArquivo(para);
  if (sha256 && conferido !== sha256) { fs.rmSync(para, { force: true }); throw new Error('a cópia não bateu com o original: nada foi mudado'); }
  fs.unlinkSync(de);
}

/**
 * Isola um arquivo. @returns {{ id, original, nome, tamanho, sha256, motivo, quando }}
 * Recusa: pasta, link, dispositivo, o que é do próprio gemini-code e o que já está na quarentena.
 */
function isolar(caminho, { motivo = '', agora = new Date() } = {}) {
  if (typeof caminho !== 'string' || !caminho.trim() || caminho.includes('\0')) throw new Error('informe o arquivo.');
  const abs = path.resolve(caminho);
  const st = fs.lstatSync(abs);
  if (st.isSymbolicLink()) throw new Error('é um link: isole o arquivo de verdade.');
  if (!st.isFile()) throw new Error('só arquivos comuns vão para a quarentena.');
  const real = fs.realpathSync(abs);
  const { HOME_DIR } = require('../config');
  const casa = (() => { try { return fs.realpathSync(HOME_DIR); } catch { return path.resolve(HOME_DIR); } })();
  if (real === casa || real.startsWith(casa + path.sep)) throw new Error('esse arquivo é do próprio gemini-code.');
  const d = pasta();
  const id = novoId(agora);
  const sha256 = sha256DoArquivo(real);
  const destino = path.join(d, `${id}.bin`);
  mover(real, destino, { sha256 });
  try { fs.chmodSync(destino, 0o400); } catch { /* sistema sem permissões (FAT): segue */ }
  const item = { id, original: real, nome: path.basename(real), tamanho: st.size, modo: st.mode & 0o777, sha256, motivo: String(motivo).slice(0, 500), quando: agora.getTime() };
  fs.writeFileSync(path.join(d, `${id}.json`), JSON.stringify(item), { mode: 0o600, flag: 'wx' });
  return item;
}

function lerItem(d, id) {
  if (!ID_OK.test(String(id))) throw new Error('esse id não existe na quarentena (veja: gemini-code antivirus quarentena)');
  let item;
  try { item = JSON.parse(fs.readFileSync(path.join(d, `${id}.json`), 'utf8')); } catch (e) { throw new Error('esse id não existe na quarentena (veja: gemini-code antivirus quarentena)', { cause: e }); }
  if (!item || item.id !== id) throw new Error('a ficha desse item está estragada');
  return item;
}

/** O que está na quarentena, do mais novo ao mais velho. */
function listar() {
  let d;
  try { d = pasta(); } catch { return []; }
  const itens = [];
  for (const n of fs.readdirSync(d)) {
    const m = /^(.+)\.json$/.exec(n);
    if (!m || !ID_OK.test(m[1])) continue;
    try {
      const it = lerItem(d, m[1]);
      if (fs.existsSync(path.join(d, `${m[1]}.bin`))) itens.push(it);
    } catch { /* ficha estragada: fica de fora */ }
    if (itens.length >= MAX_ITENS) break;
  }
  return itens.sort((a, b) => b.quando - a.quando);
}

/** Devolve o arquivo (ao lugar de origem ou a `para`), nunca por cima de outro. */
function restaurar(id, { para = null } = {}) {
  const d = pasta();
  const item = lerItem(d, id);
  const destino = path.resolve(para || item.original);
  const { isProtected, isSecret } = require('../tools/protectedPaths');
  if (isProtected(destino) || isSecret(destino)) throw new Error('esse destino é protegido do gemini-code');
  if (fs.existsSync(destino)) throw new Error(`já existe um arquivo em ${destino}: escolha outro destino (--para CAMINHO)`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const bin = path.join(d, `${id}.bin`);
  try { fs.chmodSync(bin, 0o600); } catch { /* segue */ }
  mover(bin, destino, { sha256: item.sha256 });
  // volta sem o bit de execução: quem quiser rodar, liga de propósito
  try { fs.chmodSync(destino, (item.modo || 0o644) & 0o666); } catch { /* armazenamento sem permissões */ }
  fs.rmSync(path.join(d, `${id}.json`), { force: true });
  return { ...item, restauradoEm: destino };
}

/** Apaga de vez (o arquivo e a ficha). */
function apagar(id) {
  const d = pasta();
  const item = lerItem(d, id);
  const bin = path.join(d, `${id}.bin`);
  try { fs.chmodSync(bin, 0o600); } catch { /* segue */ }
  fs.rmSync(bin, { force: true });
  fs.rmSync(path.join(d, `${id}.json`), { force: true });
  return item;
}

module.exports = { isolar, listar, restaurar, apagar, sha256DoArquivo, ID_OK, pasta };
