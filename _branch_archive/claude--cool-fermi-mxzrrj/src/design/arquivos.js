// src/design/arquivos.js (v0.59.0) — onde ficam os designs do criador (a página /design do site e a ferramenta
// "design"): <pasta do projeto>/designs/<nome>.design.json.
//  - o nome do arquivo é sempre um "slug" (a-z, 0-9 e "-"): nada de pasta, ponto ou caminho vindo de fora;
//  - a pasta "designs" nunca é um link, nem fica dentro do que é protegido do gemini-code; o arquivo é aberto sem
//    seguir link (O_NOFOLLOW) e só se for um arquivo comum (um link no lugar não leva a página a ler outro arquivo);
//  - tudo o que entra passa pelo validador do núcleo (design-nucleo.js) antes de ser gravado, venha da página ou da IA;
//  - gravar é atômico (arquivo temporário + rename) e a versão anterior fica em <nome>.design.json.bak;
//  - cada versão tem uma marca (o hash do conteúdo): quem grava diz qual versão leu, e se o arquivo mudou no meio (a IA
//    mexeu, outra aba gravou) a gravação é recusada com "conflito" — nada se perde sem querer.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const N = require('../site/publico/design-nucleo');

const PASTA = 'designs';
const EXT = '.design.json';
const NOME_OK = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const MAX_ARQUIVO = 48 * 1024 * 1024; // imagens (até 24 MB) e fontes (até 12 MB) em base64, mais os traços
const MAX_DESIGNS = 500;

const comStatus = (status, mensagem, extra = {}) => Object.assign(new Error(mensagem), { status, ...extra });

/** "Meu App 2!" -> "meu-app-2" (o mesmo da página). */
function slug(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '') || 'design';
}

/** "meu-app", "meu-app.design.json" ou "designs/meu-app.design.json" -> "meu-app"; qualquer outra coisa -> null. */
function nomeDoArquivo(v) {
  if (typeof v !== 'string') return null;
  let s = v.trim().replace(/\\/g, '/');
  if (s.startsWith('./')) s = s.slice(2);
  if (s.startsWith(`${PASTA}/`)) s = s.slice(PASTA.length + 1);
  if (s.endsWith(EXT)) s = s.slice(0, -EXT.length);
  return NOME_OK.test(s) ? s : null;
}

const marca = (texto) => crypto.createHash('sha1').update(texto).digest('hex').slice(0, 16);

/** O nome do design (o campo "nome") lido do começo do arquivo, sem ler as imagens inteiras. */
function nomeNoComeco(cabeca) {
  const m = /"nome"\s*:\s*("(?:[^"\\\n]|\\.){0,400}")/.exec(cabeca);
  if (!m) return '';
  try { return N.nomeLimpo(JSON.parse(m[1])); } catch { return ''; }
}

/**
 * @param {object} [o]
 * @param {string} [o.pasta] a pasta do projeto (os designs ficam em <pasta>/designs)
 */
function criarArquivos({ pasta = process.cwd() } = {}) {
  const protegidos = () => require('../tools/protectedPaths');

  /** A pasta designs (criada se `criar`), ou null se ainda não existe. Recusa link, arquivo no lugar e pasta protegida. */
  function dir({ criar = false } = {}) {
    const d = path.join(fs.realpathSync(pasta), PASTA);
    let st = null;
    try { st = fs.lstatSync(d); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!st) {
      if (!criar) return null;
      fs.mkdirSync(d);
      st = fs.lstatSync(d);
    }
    if (st.isSymbolicLink() || !st.isDirectory()) throw comStatus(409, `"${PASTA}" na pasta do projeto não é uma pasta comum (é um link?): não mexo aí`);
    const { isSecret, isProtected } = protegidos();
    if (isSecret(d) || isProtected(d)) throw comStatus(409, 'essa pasta é protegida do gemini-code: não guardo designs aí');
    return d;
  }

  const caminhoDe = (d, nome) => path.join(d, `${nome}${EXT}`);

  /** O texto do arquivo, sem seguir link e só se for um arquivo comum dentro do limite. null se não existe. */
  function lerTexto(nome) {
    const d = dir();
    if (!d) return null;
    let fd;
    try { fd = fs.openSync(caminhoDe(d, nome), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0)); } catch (e) {
      if (e.code === 'ENOENT') return null;
      if (e.code === 'ELOOP' || e.code === 'EMLINK') throw comStatus(409, 'esse design é um link: não abro');
      throw e;
    }
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile()) throw comStatus(409, 'esse design não é um arquivo comum');
      if (st.size > MAX_ARQUIVO) throw comStatus(413, 'esse design passa do tamanho máximo (48 MB)');
      return { texto: fs.readFileSync(fd, 'utf8'), mtime: st.mtimeMs };
    } finally { fs.closeSync(fd); }
  }

  /** Os designs da pasta, do mais novo ao mais velho: { arquivo, nome, alterado }. */
  function listar() {
    const d = dir();
    if (!d) return [];
    const out = [];
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.endsWith(EXT)) continue;
      const nome = ent.name.slice(0, -EXT.length);
      if (!NOME_OK.test(nome)) continue;
      let fd;
      try {
        fd = fs.openSync(path.join(d, ent.name), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        const st = fs.fstatSync(fd);
        if (!st.isFile()) continue;
        const buf = Buffer.alloc(Math.min(4096, st.size));
        fs.readSync(fd, buf, 0, buf.length, 0);
        out.push({ arquivo: nome, nome: nomeNoComeco(buf.toString('utf8')) || nome, alterado: Math.round(st.mtimeMs), tamanho: st.size });
      } catch { /* sumiu ou não abre: fica de fora */ } finally { if (fd !== undefined) fs.closeSync(fd); }
    }
    return out.sort((a, b) => b.alterado - a.alterado).slice(0, MAX_DESIGNS);
  }

  /** @returns {{ arquivo: string, cena: object, versao: string }} */
  function abrir(arquivo) {
    const nome = nomeDoArquivo(arquivo);
    if (!nome) throw comStatus(400, 'nome de design inválido');
    const lido = lerTexto(nome);
    if (!lido) throw comStatus(404, `o design "${nome}" não existe (veja os que há em ${PASTA}/)`);
    let obj;
    try { obj = JSON.parse(lido.texto); } catch { throw comStatus(422, `o arquivo ${PASTA}/${nome}${EXT} não é um JSON válido (a versão anterior pode estar no .bak)`); }
    let cena;
    try { cena = N.validarCena(obj); } catch (e) { throw comStatus(422, e.message); }
    return { arquivo: nome, cena, versao: marca(lido.texto) };
  }

  /** Um nome livre a partir do nome do design: meu-app, meu-app-2, meu-app-3... */
  function nomeLivre(d, base) {
    const b = slug(base);
    for (let i = 1; i < 10000; i++) {
      const n = i === 1 ? b : `${b.slice(0, 70)}-${i}`;
      if (!fs.existsSync(caminhoDe(d, n))) return n;
    }
    throw comStatus(409, 'designs demais com esse nome');
  }

  /**
   * Grava (validando). Sem `arquivo`, cria um novo com o nome do design. `versao` é a marca da versão que quem grava
   * leu: se o arquivo mudou desde então, recusa com conflito (status 409, `conflito: true`).
   * @returns {{ arquivo: string, versao: string, cena: object }}
   */
  function salvar(arquivo, cenaBruta, { versao = null } = {}) {
    let cena;
    try { cena = N.validarCena(cenaBruta); } catch (e) { throw comStatus(400, e.message); }
    const d = dir({ criar: true });
    let nome;
    if (arquivo === null || arquivo === undefined || arquivo === '') nome = nomeLivre(d, cena.nome);
    else {
      nome = nomeDoArquivo(arquivo);
      if (!nome) throw comStatus(400, 'nome de design inválido');
    }
    const texto = JSON.stringify(cena);
    if (Buffer.byteLength(texto) > MAX_ARQUIVO) throw comStatus(413, 'o design passou do tamanho máximo (48 MB): use imagens menores');
    const atual = lerTexto(nome);
    if (atual && typeof versao === 'string' && versao && marca(atual.texto) !== versao) {
      throw comStatus(409, 'esse design mudou em outro lugar (a IA ou outra aba) depois que você abriu', { conflito: true });
    }
    const destino = caminhoDe(d, nome);
    const tmp = path.join(d, `.${nome}.${crypto.randomBytes(6).toString('hex')}.tmp`);
    fs.writeFileSync(tmp, texto, { flag: 'wx' });
    try {
      if (atual) {
        // a versão anterior vira o .bak (um link ou uma pasta no lugar do .bak não é seguido nem apagado)
        const bak = `${destino}.bak`;
        let ok = true;
        try { const s = fs.lstatSync(bak); ok = s.isFile(); } catch { /* não existe */ }
        if (ok) fs.renameSync(destino, bak);
      }
      fs.renameSync(tmp, destino);
    } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* melhor esforço */ } throw e; }
    return { arquivo: nome, versao: marca(texto), cena };
  }

  /** O caminho do design (para mostrar ao modelo e na página), relativo ao projeto. */
  const relativo = (nome) => `${PASTA}/${nome}${EXT}`;

  /** O caminho absoluto, se for um design desta pasta (para os avisos de "design mudou"). */
  function nomeDoCaminho(abs) {
    try {
      const d = dir();
      if (!d || path.dirname(abs) !== d) return null;
      const b = path.basename(abs);
      return b.endsWith(EXT) ? nomeDoArquivo(b) : null;
    } catch { return null; }
  }

  return { dir, listar, abrir, salvar, relativo, nomeDoCaminho, caminho: (nome) => { const d = dir(); return d ? caminhoDe(d, nome) : null; } };
}

module.exports = { criarArquivos, nomeDoArquivo, slug, marca, PASTA, EXT, MAX_ARQUIVO, NOME_OK };
