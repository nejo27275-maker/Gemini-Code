'use strict';
// src/printSite.js (v0.76.0) — o print do site do projeto, para o gemini-code MANDAR à pessoa (aparece no chat do site,
// src/midiaGerada.js) e conferir o próprio trabalho (os erros do console voltam para a IA).
//   - um arquivo .html do projeto: um servidor só em 127.0.0.1, numa porta sorteada, servindo só a pasta daquele
//     arquivo (src/criador.js `servidor`: GET/HEAD, nada fora da pasta, nada com ponto); ou um servidor de
//     desenvolvimento local (http://127.0.0.1:PORTA, quem chama pergunta antes);
//   - um navegador só para o print (src/navegador.js), com o proxy liberando SÓ aquele "host:porta": nem a internet,
//     nem outra porta da máquina; a página principal não sai daquele endereço;
//   - celular (390x844, 2x) e/ou computador (1280x800), tema claro e/ou escuro, a tela ou a página inteira;
//   - os prints vão para <projeto>/prints/ (nunca por cima de um arquivo: "-2", "-3"...).
const fs = require('fs');
const path = require('path');

const TELAS = Object.freeze({
  celular: Object.freeze({ largura: 390, altura: 844, escala: 2, celular: true }),
  computador: Object.freeze({ largura: 1280, altura: 800, escala: 1, celular: false }),
});
const TEMAS = Object.freeze(['claro', 'escuro']);
const MAX_HTML = 10 * 1024 * 1024;
const PASTA_PRINTS = 'prints';
const ESPERA_MS = 500; // depois de carregar: as fontes, as imagens e as animações de entrada assentarem
const PRAZO_TOTAL_MS = 90000;
const HOSTS_LOCAIS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const caminhoConfigurado = () => {
  try { return String(require('./config').loadConfig().navegadorPath || ''); } catch { return ''; }
};
const contem = (base, alvo) => alvo === base || alvo.startsWith(base.endsWith(path.sep) ? base : base + path.sep);

/** O arquivo .html do projeto: { pasta, relativo, abs }. Lança com o motivo. */
function arquivoDoProjeto(arquivo, cwd = process.cwd()) {
  if (typeof arquivo !== 'string' || !arquivo.trim() || arquivo.includes('\0')) throw new Error('diga o arquivo .html do projeto (ex.: index.html)');
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  const projeto = fs.realpathSync(cwd);
  let real;
  try { real = fs.realpathSync(path.resolve(cwd, arquivo)); } catch { throw new Error(`não achei ${arquivo} no projeto`); }
  if (!contem(projeto, real)) throw new Error('o print_site só abre arquivos da pasta do projeto');
  if (!/\.html?$/i.test(real)) throw new Error('o print_site abre uma página .html (para outra coisa, abra a página que a usa)');
  if (isSecret(real) || isProtected(real)) throw new Error('esse arquivo é protegido do gemini-code');
  const st = fs.statSync(real);
  if (!st.isFile()) throw new Error(`${arquivo} não é um arquivo`);
  if (st.size > MAX_HTML) throw new Error(`${arquivo} é grande demais para o print (máx. 10 MB)`);
  const pasta = path.dirname(real);
  const relativo = path.relative(pasta, real);
  if (relativo.split(path.sep).some((p) => p.startsWith('.'))) throw new Error('um arquivo com ponto no nome não é servido');
  return { pasta, relativo, abs: real };
}

/** Um servidor de desenvolvimento local: só http(s) em 127.0.0.1, localhost ou ::1, com a porta. Lança com o motivo. */
function enderecoLocal(url) {
  let u;
  try { u = new URL(String(url || '').trim()); } catch { throw new Error('endereço inválido'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('só http:// ou https://');
  if (!HOSTS_LOCAIS.has(u.hostname.toLowerCase())) throw new Error('o print_site só abre o site do projeto: um arquivo .html ou um servidor local (http://127.0.0.1:PORTA)');
  if (u.username || u.password) throw new Error('não ponha usuário/senha no endereço');
  const porta = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('porta inválida');
  return { url: u, porta };
}

/** A pasta prints/ do projeto: criada se falta; nunca um link nem uma pasta protegida. */
function pastaDePrints(cwd = process.cwd()) {
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  const pasta = path.join(cwd, PASTA_PRINTS);
  let st = null;
  try { st = fs.lstatSync(pasta); } catch { /* ainda não existe */ }
  if (st && (st.isSymbolicLink() || !st.isDirectory())) throw new Error('a pasta prints/ do projeto não é uma pasta de verdade (é um link?): nada foi gravado');
  if (isProtected(pasta) || isSecret(pasta)) throw new Error('a pasta prints/ é protegida do gemini-code');
  if (!st) fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

/** Grava o PNG num nome livre (base.png, base-2.png...), nunca por cima. Devolve o caminho. */
function gravarNovo(pasta, base, png) {
  for (let i = 1; i < 1000; i++) {
    const destino = path.join(pasta, `${base}${i > 1 ? `-${i}` : ''}.png`);
    try {
      fs.writeFileSync(destino, png, { flag: 'wx', mode: 0o644 });
      return destino;
    } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('nomes de print demais na pasta prints/');
}

const nomeBase = (texto) => String(texto || 'site').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\.html?$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'site';

/**
 * Tira os prints. @returns {Promise<{ prints: Array<{ caminho, tela, tema, largura, altura, bytes }>, erros: string[],
 * avisos: string[], titulo: string, alvo: string, falhou?: string }>}
 */
async function tirarPrints({ arquivo, url, telas = ['celular'], temas = ['claro'], paginaInteira = false, cwd = process.cwd() } = {}, deps = {}) {
  const lista = [...new Set((Array.isArray(telas) && telas.length ? telas : ['celular']).filter((t) => TELAS[t]))];
  const cores = [...new Set((Array.isArray(temas) && temas.length ? temas : ['claro']).filter((t) => TEMAS.includes(t)))];
  if (!lista.length) throw new Error('telas: use "celular" e/ou "computador"');
  if (!cores.length) throw new Error('tema: use "claro" e/ou "escuro"');
  const acharNavegador = deps.acharNavegador || ((o) => require('./navegador').acharNavegador(o));
  const Navegador = deps.Navegador || require('./navegador').Navegador;
  // o mesmo navegador da ferramenta "browser": o caminho do `config set-navegador-path`, ou o que estiver instalado
  const configurado = deps.navegadorPath !== undefined ? String(deps.navegadorPath || '') : caminhoConfigurado();
  const executavel = acharNavegador({ caminho: configurado });
  if (!executavel) {
    throw new Error(configurado
      ? `o navegador configurado não existe: ${configurado} (corrija com: gemini-code config set-navegador-path CAMINHO).`
      : 'nenhum Chrome/Chromium encontrado para tirar o print. No Termux: pkg install x11-repo && pkg install chromium (ou aponte com: gemini-code config set-navegador-path CAMINHO).');
  }
  let servidor = null;
  let alvo;
  let hostPorta;
  let base;
  if (arquivo !== undefined && arquivo !== null && arquivo !== '') {
    const a = arquivoDoProjeto(arquivo, cwd);
    servidor = require('./criador').servidor(a.pasta);
    await new Promise((ok, falha) => { servidor.once('error', falha); servidor.listen(0, '127.0.0.1', ok); });
    const porta = servidor.address().port;
    hostPorta = `127.0.0.1:${porta}`;
    alvo = `http://${hostPorta}/${a.relativo.split(path.sep).map(encodeURIComponent).join('/')}`;
    base = nomeBase(path.basename(a.relativo));
  } else {
    const e = enderecoLocal(url);
    const host = e.url.hostname.toLowerCase() === '[::1]' ? '::1' : e.url.hostname.toLowerCase();
    hostPorta = `${host}:${e.porta}`;
    alvo = e.url.href;
    base = `local-${e.porta}`;
  }
  const origem = new URL(alvo).origin;
  const nav = new Navegador({
    executavel, permitirLocal: true, apenas: [hostPorta], webgl: true, // v0.107.0: um site 3D saía em branco sem placa de vídeo
    navegacaoBarrada: (u) => (u.origin === origem ? null : `o print fica no site do projeto (${origem})`),
  });
  const fim = Date.now() + (deps.prazoMs || PRAZO_TOTAL_MS);
  const prints = [];
  let titulo;
  let falhou = '';
  let erros;
  let avisos;
  try {
    await nav.iniciar();
    const pasta = pastaDePrints(cwd);
    for (const tela of lista) {
      for (const tema of cores) {
        if (Date.now() > fim) { falhou = 'o tempo do print acabou antes de terminar todos'; break; }
        const t = TELAS[tela];
        await nav.emular({ ...t, tema });
        const r = await nav.abrir(alvo);
        // v0.82.0: um servidor parado é "não carregou: nada rodando" (antes saía o print da página de erro do proxy)
        if (r && r.errorText) { falhou = `a página não carregou (${r.motivo || r.errorText})`; break; }
        await dormir(deps.esperaMs !== undefined ? deps.esperaMs : ESPERA_MS);
        const png = await nav.printCompleto({ paginaInteira: paginaInteira === true });
        const caminho = gravarNovo(pasta, `${base}-${tela}-${tema}`, png);
        prints.push({ caminho, tela, tema, largura: t.largura, altura: t.altura, bytes: png.length });
      }
      if (falhou) break;
    }
    try { titulo = String((await nav.avaliar('document.title')) || ''); } catch { titulo = ''; }
  } finally {
    erros = nav.tirarErros ? nav.tirarErros() : [];
    avisos = nav.tirarAvisos ? nav.tirarAvisos() : [];
    try { await nav.fechar(); } catch { /* já fechado */ }
    if (servidor) {
      if (typeof servidor.closeAllConnections === 'function') servidor.closeAllConnections();
      await new Promise((ok) => servidor.close(() => ok()));
    }
  }
  return { prints, erros: erros || [], avisos: avisos || [], titulo: titulo || '', alvo: arquivo ? String(arquivo) : alvo, ...(falhou ? { falhou } : {}) };
}

// v0.79.0: a página do teste do navegador (gemini-code testar): fixa, sem script, servida só em 127.0.0.1
const PAGINA_DE_TESTE = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>gemini-code: teste do print</title></head>'
  + '<body><h1>gemini-code</h1><p>Teste do navegador dos prints.</p></body></html>';

/**
 * v0.79.0: o teste de verdade do navegador dos prints (gemini-code testar e o "Testar tudo" da página Chaves). Acha o
 * navegador como o print acha (o `config set-navegador-path`, ou o instalado), abre de verdade (perfil temporário, o
 * proxy liberando só a página de teste) e tira um print dela. Nada é gravado em disco. "Instalado" não é "funciona": um
 * Chromium com uma biblioteca faltando só aparece aqui.
 * @returns {Promise<{ encontrado: false, configurado: string } | { encontrado: true, versao: string, bytes: number }>}
 *   lança com o motivo quando o navegador existe mas não abre ou não tira o print
 */
async function testarNavegador(deps = {}) {
  const acharNavegador = deps.acharNavegador || ((o) => require('./navegador').acharNavegador(o));
  const Navegador = deps.Navegador || require('./navegador').Navegador;
  const configurado = deps.navegadorPath !== undefined ? String(deps.navegadorPath || '') : caminhoConfigurado();
  const executavel = acharNavegador({ caminho: configurado });
  if (!executavel) return { encontrado: false, configurado };
  const servidor = require('http').createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'", 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : PAGINA_DE_TESTE);
  });
  await new Promise((ok, falha) => { servidor.once('error', falha); servidor.listen(0, '127.0.0.1', ok); });
  const hostPorta = `127.0.0.1:${servidor.address().port}`;
  const nav = new Navegador({ executavel, permitirLocal: true, apenas: [hostPorta], navegacaoBarrada: (u) => (u.host === hostPorta ? null : 'só a página de teste') });
  try {
    await nav.iniciar();
    let versao = '';
    try { versao = String(((await nav.enviar('Browser.getVersion', {}, { sessao: null })) || {}).product || ''); } catch { versao = ''; }
    await nav.emular({ ...TELAS.celular, escala: 1, tema: 'claro' });
    const r = await nav.abrir(`http://${hostPorta}/`);
    if (r && r.errorText) throw new Error(`a página de teste não carregou (${r.errorText})`);
    await dormir(deps.esperaMs !== undefined ? deps.esperaMs : 200);
    const png = await nav.printCompleto({ paginaInteira: false });
    if (!Buffer.isBuffer(png) || png.length < 67 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('o print saiu vazio');
    return { encontrado: true, versao, bytes: png.length };
  } finally {
    try { await nav.fechar(); } catch { /* já fechado */ }
    if (typeof servidor.closeAllConnections === 'function') servidor.closeAllConnections();
    await new Promise((ok) => servidor.close(() => ok()));
  }
}

module.exports = { TELAS, TEMAS, PASTA_PRINTS, PAGINA_DE_TESTE, arquivoDoProjeto, enderecoLocal, pastaDePrints, gravarNovo, nomeBase, tirarPrints, testarNavegador };
