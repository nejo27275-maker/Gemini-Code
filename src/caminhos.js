// src/caminhos.js (v0.107.0) — comparar caminhos do jeito que o DISCO compara.
// No Windows e no Mac, "~/.GEMINI-CODE/hooks.json" e "~/.gemini-code/hooks.json" são o mesmo arquivo; comparar as duas
// escritas letra por letra deixava a trava dos arquivos protegidos passar quando o arquivo ainda não existia. O Windows
// ainda tem outras escritas para o mesmo lugar: "hooks.json::$DATA" (o fluxo do próprio arquivo), "hooks.json." e
// "hooks.json " (o ponto e o espaço do fim somem), "GEMINI~1" (o nome curto) e "\\localhost\C$\..." (o disco pela rede).
// Aqui tudo isso vira uma forma só, usada SÓ para comparar (nunca para abrir). No Linux e no Android nada muda.
'use strict';

const fs = require('fs');
const path = require('path');

const semCaixa = (plataforma) => plataforma === 'win32' || plataforma === 'darwin';

// invisíveis que o disco antigo do Mac (HFS+) ignora num nome: ".g<invisível>it" abria o ".git"
const IGNORADOS_NO_MAC = /[\u200C-\u200F\u202A-\u202E\u206A-\u206F\uFEFF]/g;

/** Um nome de arquivo ou pasta (sem barras) na forma de comparar. */
function dobrarNome(nome, plataforma = process.platform) {
  const n = String(nome);
  if (!semCaixa(plataforma)) return n;
  const limpo = plataforma === 'win32' ? n.replace(/:[\s\S]*$/, '').replace(/[. ]+$/, '') : n.replace(IGNORADOS_NO_MAC, '');
  // a ida e a volta pelas maiúsculas junta também o que o disco junta e o toLowerCase não (o "s" comprido, U+017F)
  return limpo.normalize('NFC').toUpperCase().toLowerCase();
}

/** Um caminho inteiro na forma de comparar. */
function dobrarCaminho(p, plataforma = process.platform) {
  const t = String(p);
  if (!semCaixa(plataforma)) return t;
  if (plataforma === 'darwin') return t.split('/').map((n) => dobrarNome(n, plataforma)).join('/');
  const direto = t.replace(/\//g, '\\')
    .replace(/^\\\\[?.]\\(?=[a-z]:)/i, '') // "\\?\C:\x"
    .replace(/^\\\\[?.]\\UNC\\/i, '\\\\') // "\\?\UNC\servidor\pasta"
    .replace(/^\\\\[^\\]+\\([a-z])\$(?=\\|$)/i, '$1:'); // "\\localhost\C$\x"
  const unidade = /^[a-z]:/i.test(direto) ? direto.slice(0, 2) : '';
  return unidade.toLowerCase() + direto.slice(unidade.length).split('\\').map((n) => dobrarNome(n, plataforma)).join('\\');
}

/** Os dois caminhos (já resolvidos) são o mesmo lugar? */
const mesmoCaminho = (a, b, plataforma = process.platform) => dobrarCaminho(a, plataforma) === dobrarCaminho(b, plataforma);

/** `alvo` é `base` ou fica dentro dela? Os dois já resolvidos (caminho real). */
function dentroDe(alvo, base, plataforma = process.platform) {
  const sep = plataforma === 'win32' ? '\\' : '/';
  const a = dobrarCaminho(alvo, plataforma);
  const b = dobrarCaminho(base, plataforma);
  return a === b || a.startsWith(b.endsWith(sep) ? b : b + sep);
}

/** As pastas e o nome de um caminho, cada um na forma de comparar (sem a unidade nem partes vazias). */
function partesDoCaminho(p, plataforma = process.platform) {
  const t = dobrarCaminho(p, plataforma);
  return t.split(plataforma === 'win32' ? '\\' : path.sep).filter((x) => x && !/^[a-z]:$/i.test(x));
}

/**
 * O caminho real de algo que existe. No Windows e no Mac, pelo próprio sistema: ele devolve o nome como está no disco
 * (maiúsculas, e "GEMINI~1" por extenso), o que o realpath do Node não faz. Lança quando não existe.
 */
function realDoDisco(p) {
  if (!semCaixa(process.platform)) return fs.realpathSync(p);
  try { return fs.realpathSync.native(p); } catch (e) {
    // um disco virtual pode não responder a essa pergunta: aí vale a conta do Node
    if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) throw e;
    return fs.realpathSync(p);
  }
}

/**
 * Por que este caminho não serve como nome de arquivo no Windows, ou null. "notas.txt:oculto" lá não cria um arquivo com
 * esse nome: grava escondido dentro do notas.txt; e "nul" ou "con" são aparelhos, não arquivos.
 */
function nomeRuimNoWindows(p, plataforma = process.platform) {
  if (plataforma !== 'win32') return null;
  const semUnidade = String(p).replace(/^\\\\[?.]\\/, '').replace(/^[a-z]:/i, '');
  for (const nome of semUnidade.split(/[\\/]/)) {
    if (!nome || nome === '.' || nome === '..') continue;
    const ruim = /[<>:"|?*]/.exec(nome);
    if (ruim) return `no Windows, um nome não pode ter ${ruim[0]} (nem < > : " | ? *)`;
    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(nome)) return `"${nome}" é um nome reservado do Windows`;
    if (/[. ]$/.test(nome)) return 'no Windows, um nome não pode terminar com ponto nem espaço';
  }
  return null;
}

const MAX_SYMLINKS = 40;

/**
 * O caminho real mesmo quando o arquivo ainda não existe: os links são seguidos, inclusive um quebrado (gravar nele cria
 * o alvo) e as pastas que são link.
 */
function caminhoReal(p, saltos = 0) {
  const abs = path.resolve(p);
  try { return realDoDisco(abs); } catch { /* não existe ou é symlink quebrado */ }
  const pai = path.dirname(abs);
  if (pai === abs || saltos > MAX_SYMLINKS) return abs;
  const paiReal = caminhoReal(pai, saltos + 1);
  try {
    if (fs.lstatSync(abs).isSymbolicLink()) return caminhoReal(path.resolve(paiReal, fs.readlinkSync(abs)), saltos + 1);
  } catch { /* não existe: segue pelo pai */ }
  return path.join(paiReal, path.basename(abs));
}

/**
 * v0.110.0: caminhoReal para uma LISTA de caminhos conferidos de uma vez só: a pasta que se repete é seguida uma vez (os
 * arquivos protegidos moram quase todos em ~/.gemini-code). O resultado é o do caminhoReal; quem chama usa numa conferência e
 * joga fora, porque um link pode mudar depois. No Windows e no Mac o nome vem do disco, inteiro, como sempre.
 */
function resolvedorDeUmaVez(plataforma = process.platform) {
  // (só o caminho: numa lista.map(...), o segundo argumento seria a posição, e o caminhoReal a leria como links já seguidos)
  if (semCaixa(plataforma)) return (p) => caminhoReal(p);
  const pastas = new Map();
  return (p) => {
    const abs = path.resolve(p);
    const pai = path.dirname(abs);
    if (pai === abs) return caminhoReal(abs);
    if (!pastas.has(pai)) pastas.set(pai, caminhoReal(pai));
    let link = false;
    try { link = fs.lstatSync(abs).isSymbolicLink(); } catch { /* não existe (ou não dá para ver): vale a pasta e o nome */ }
    return link ? caminhoReal(abs) : path.join(pastas.get(pai), path.basename(abs));
  };
}

/** O caminho relativo de quem está DENTRO da pasta; null para a própria pasta e para o que fica fora. */
function relativoDentro(base, alvo) {
  const r = path.relative(base, alvo);
  return !r || r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r) ? null : r;
}

/**
 * O caminho como a pessoa o lê: a partir da pasta em que ela está. A pasta pode ter dois nomes (um projeto aberto por um
 * atalho; no Mac, /var é um link de /private/var), e aí a conta direta dava "../../../../var/...": vale o caminho real dos
 * dois lados. O que fica fora sai do jeito mais curto, relativo ou inteiro. O relativo vai com "/" também no Windows: serve
 * em todo programa de lá, e o "\" some quando a IA cola o caminho num comando do bash.
 */
function paraMostrar(arquivo, cwd = process.cwd()) {
  const sair = (r) => (path.sep === '\\' ? r.replace(/\\/g, '/') : r);
  const abs = path.resolve(cwd, String(arquivo));
  const dentro = relativoDentro(cwd, abs);
  if (dentro) return sair(dentro);
  const pasta = caminhoReal(cwd);
  const real = caminhoReal(abs);
  const relativo = relativoDentro(pasta, real);
  if (relativo) return sair(relativo);
  if (mesmoCaminho(pasta, real)) return '.';
  const fora = path.relative(pasta, real);
  return !path.isAbsolute(fora) && fora.length < abs.length ? sair(fora) : abs;
}

/**
 * fs.openSync que nunca segue um link no fim do caminho: lança ELOOP. No Linux e no Mac quem recusa é o sistema
 * (O_NOFOLLOW). O Windows não tem essa opção, e lá o arquivo era aberto pelo link: agora confere antes, e o número do
 * arquivo aberto tem que ser o do conferido (uma troca no meio também é recusada).
 */
function abrirSemLink(p, flags = fs.constants.O_RDONLY, modo = undefined, { semSeguir = fs.constants.O_NOFOLLOW || 0 } = {}) {
  if (semSeguir) return fs.openSync(p, flags | semSeguir, modo);
  const recusar = () => Object.assign(new Error(`ELOOP: é um link, open '${p}'`), { code: 'ELOOP', syscall: 'open', path: p });
  const olhar = () => { try { return fs.lstatSync(p, { bigint: true }); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  const antes = olhar();
  if (antes && antes.isSymbolicLink()) throw recusar();
  const fd = fs.openSync(p, flags, modo);
  try {
    const aberto = fs.fstatSync(fd, { bigint: true });
    const agora = antes || olhar();
    if (!agora || agora.isSymbolicLink() || agora.ino !== aberto.ino || agora.dev !== aberto.dev) throw recusar();
  } catch (e) { fs.closeSync(fd); throw e; }
  return fd;
}

module.exports = { dobrarNome, dobrarCaminho, mesmoCaminho, dentroDe, partesDoCaminho, realDoDisco, caminhoReal, resolvedorDeUmaVez, paraMostrar, abrirSemLink, nomeRuimNoWindows, semCaixa };
