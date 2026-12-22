// src/ponte.js (v0.105.0) — a ponte segura entre o site da versão web (a Vercel) e o gemini-code deste aparelho: pelo
// site, a pessoa pede uma ação no celular ou no computador (rodar um comando, ler ou escrever um arquivo, listar uma
// pasta, o adb, o pendrive, o telefone), e NADA roda sem ela aprovar AQUI, no terminal deste aparelho, a cada ação.
// Quem está só na internet não aprova nada: o site não tem como responder a pergunta do terminal.
//  - Só no 127.0.0.1 (nunca na rede), numa porta escolhida, com um Host conferido (contra o "DNS rebinding").
//  - Só o endereço do site que a pessoa disse (`origem`, exato) recebe a liberação do navegador (CORS e a rede local do
//    Chrome); outra página não consegue nem ler a resposta.
//  - Um código de pareamento novo a cada vez que a ponte abre (32 bytes aleatórios), conferido em tempo constante; 5
//    erros em 10 minutos trancam a ponte por 10 minutos.
//  - Uma ação por vez, no máximo 20 por minuto; a pergunta mostra o site e o pedido inteiro (o comando, o caminho, o
//    texto), sem caracteres invisíveis; sem resposta em 90 segundos, é "não". As ferramentas continuam perguntando o
//    que já perguntavam (o comando, a escrita), e a saída passa pela máscara dos segredos (src/cofre.js).
'use strict';

const http = require('http');
const crypto = require('crypto');

const VERSAO = 1;
// a ação do site -> a ferramenta do gemini-code (nada fora desta lista roda pela ponte)
const ACOES = Object.freeze(Object.assign(Object.create(null), {
  shell: 'run_shell', ler: 'read_file', escrever: 'write_file', listar: 'list_dir', adb: 'adb', usb: 'usb', telefone: 'telefone',
}));
// v0.105.0: as ferramentas do aparelho que o chat do site pode pedir (a IA chama; cada chamada pergunta aqui no terminal,
// como as ações). Ficam de fora a memória e o conhecimento (são do aparelho, não do site) e as do MCP.
const FERRAMENTAS = Object.freeze([
  'run_shell', 'shell_status', 'read_file', 'write_file', 'edit_file', 'edit_files', 'list_dir', 'glob_files', 'search_files',
  'run_checks', 'web_fetch', 'browser', 'print_site', 'pedir_segredo', 'computador', 'camera', 'camera_ip', 'audio', 'jogo',
  'protecao', 'antivirus', 'redes', 'godot', 'reversa', 'security_scan', 'run_workflow', 'read_skill', 'delegate_task',
  'todo_write', 'saude_registrar', 'saude_consultar', 'compras', 'desafio', 'model3d', 'adb', 'usb', 'telefone',
]);
const LIBERADAS = Object.freeze([...new Set([...Object.values(ACOES), ...FERRAMENTAS])]);
const MAX_DECLARACOES = 200 * 1024;
const MAX_CORPO = 256 * 1024;
const MAX_RESPOSTA = 64 * 1024;
const PRAZO_APROVAR_MS = 90 * 1000;
const MAX_POR_MINUTO = 20;
const MAX_ERROS_CODIGO = 5;
const TRANCA_MS = 10 * 60 * 1000;
const ORIGEM_OK = /^(?:https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?::\d{1,5})?|http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5})$/;

// numa linha: sem os controles C0 e sem os invisíveis e de direção (o que vai para a pergunta do terminal)
const INVISIVEIS = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g; // eslint-disable-line no-control-regex
const visivel = (t, max = 2000) => String(typeof t === 'string' ? t : t === undefined ? '' : JSON.stringify(t)).replace(INVISIVEIS, (c) => `\\u{${c.codePointAt(0).toString(16)}}`).slice(0, max);
const objeto = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

/** A origem do site, conferida (só https, ou o próprio aparelho para testar a versão web exportada). '' se não serve. */
function origemValida(o) {
  const t = String(o || '').trim().replace(/\/+$/, '').toLowerCase();
  return ORIGEM_OK.test(t) ? t : '';
}

/** O pedido do site em palavras, para a pergunta do terminal (tudo o que vai rodar, nada escondido). */
function descrever(acao, args) {
  const a = objeto(args) ? args : {};
  switch (acao) {
    case 'shell': return `rodar o comando: ${visivel(a.command)}${a.cwd ? ` (na pasta ${visivel(a.cwd, 300)})` : ''}`;
    case 'ler': return `ler o arquivo ${visivel(a.path, 300)}`;
    case 'escrever': return `escrever no arquivo ${visivel(a.path, 300)} (${typeof a.content === 'string' ? a.content.length : 0} caracteres): ${visivel(a.content, 300)}${typeof a.content === 'string' && a.content.length > 300 ? '…' : ''}`;
    case 'listar': return `listar a pasta ${visivel(a.path || '.', 300)}`;
    case 'adb': return `usar o adb (${visivel(a.acao, 40)}): ${visivel(a, 600)}`;
    case 'usb': return `usar o pendrive (${visivel(a.acao, 40)}): ${visivel(a, 600)}`;
    case 'telefone': return `usar o telefone (${visivel(a.acao, 40)}): ${visivel(a, 600)}`;
    default: return '';
  }
}
/** A chamada de uma ferramenta pelo chat do site, em palavras (o nome e os argumentos inteiros, sem invisíveis). */
const descreverFerramenta = (nome, args) => `usar a ferramenta ${visivel(nome, 60)} com ${visivel(objeto(args) ? args : {}, 800)}`;

/** As declarações das ferramentas da ponte (só nome, descrição e parâmetros), no formato do Gemini. */
async function declaracoesDaPonte() {
  const todas = await require('./tools').getAllDeclarations([...FERRAMENTAS]);
  const lista = todas.filter((d) => d && FERRAMENTAS.includes(d.name)).map((d) => ({ name: d.name, description: String(d.description || '').slice(0, 1500), ...(objeto(d.parameters) ? { parameters: d.parameters } : {}) }));
  // nunca uma resposta enorme: corta as descrições se passar
  while (JSON.stringify(lista).length > MAX_DECLARACOES && lista.some((d) => d.description.length > 200)) for (const d of lista) d.description = d.description.slice(0, Math.max(200, Math.floor(d.description.length * 0.7)));
  return lista;
}

/**
 * @param {{ origem: string, perguntar: (texto: string, o: { prazoMs: number }) => Promise<boolean>,
 *           executar?: (nome: string, args: object) => Promise<string>, mascarar?: (t: string) => string,
 *           log?: (t: string) => void, agora?: () => number, codigo?: string, prazoMs?: number,
 *           declaracoes?: () => Promise<object[]> }} o
 */
function criarPonte({ origem, perguntar, executar = (nome, args) => require('./tools').execute(nome, args, LIBERADAS), mascarar = (t) => require('./cofre').mascararSaida(t), log = () => {}, agora = () => Date.now(), codigo = null, prazoMs = PRAZO_APROVAR_MS, declaracoes = declaracoesDaPonte } = {}) {
  const site = origemValida(origem);
  if (!site) throw new Error('diga o endereço do seu site (https://...), como --origem https://seu-site.vercel.app');
  if (typeof perguntar !== 'function') throw new Error('a ponte precisa perguntar no terminal antes de cada ação');
  const segredo = codigo || crypto.randomBytes(32).toString('base64url');
  const segredoBytes = Buffer.from(segredo);
  let porta = 0;
  let ocupada = false;
  let pedidos = [];
  let erros = [];
  let listaDeclarada = null;
  let trancadaAte = 0;

  const enviar = (res, status, corpo, comCors = true) => {
    const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (comCors) Object.assign(h, { 'access-control-allow-origin': site, vary: 'Origin' });
    res.writeHead(status, h);
    res.end(JSON.stringify(corpo));
  };
  function codigoCerto(req) {
    const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(String(req.headers.authorization || ''));
    if (!m) return false;
    const dado = Buffer.from(m[1]);
    return dado.length === segredoBytes.length && crypto.timingSafeEqual(dado, segredoBytes);
  }
  function lerCorpo(req) {
    return new Promise((ok, falha) => {
      let n = 0;
      const partes = [];
      req.on('data', (c) => { n += c.length; if (n > MAX_CORPO) { falha(Object.assign(new Error('grande'), { status: 413 })); req.destroy(); return; } partes.push(c); });
      req.on('end', () => ok(Buffer.concat(partes).toString('utf8')));
      req.on('error', falha);
    });
  }

  async function atender(req, res) {
    // o Host do próprio aparelho (uma página que aponta um nome dela para o 127.0.0.1 não passa) e a origem exata do site
    const host = String(req.headers.host || '');
    if (host !== `127.0.0.1:${porta}` && host !== `localhost:${porta}`) { enviar(res, 403, { erro: 'endereço errado' }, false); return; }
    if (String(req.headers.origin || '') !== site) { enviar(res, 403, { erro: 'este site não pode usar a ponte' }, false); return; }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': site, vary: 'Origin', 'access-control-allow-methods': 'POST',
        'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-private-network': 'true', 'access-control-max-age': '600',
      });
      res.end();
      return;
    }
    if (req.method !== 'POST' || !['/ponte/estado', '/ponte/acao'].includes(req.url)) { enviar(res, 404, { erro: 'não encontrado' }); return; }
    const t = agora();
    if (t < trancadaAte) { enviar(res, 429, { erro: 'a ponte está trancada por uns minutos (código errado demais): abra de novo no aparelho' }); return; }
    if (!codigoCerto(req)) {
      erros = erros.filter((x) => t - x < TRANCA_MS);
      erros.push(t);
      if (erros.length >= MAX_ERROS_CODIGO) { trancadaAte = t + TRANCA_MS; log('[ponte] código errado demais: trancada por 10 minutos'); }
      enviar(res, 401, { erro: 'o código de pareamento não confere: copie de novo do terminal do aparelho' });
      return;
    }
    let corpo;
    try { corpo = JSON.parse((await lerCorpo(req)) || '{}'); } catch (e) { enviar(res, e.status || 400, { erro: e.status === 413 ? 'pedido grande demais' : 'JSON inválido' }); return; }
    if (req.url === '/ponte/estado') {
      let ferramentas = [];
      if (objeto(corpo) && corpo.ferramentas === true) {
        try { if (!listaDeclarada) listaDeclarada = await declaracoes(); ferramentas = listaDeclarada.filter((d) => objeto(d) && FERRAMENTAS.includes(d.name)); } catch { ferramentas = []; }
      }
      enviar(res, 200, { ok: true, versao: VERSAO, acoes: Object.keys(ACOES), ...(objeto(corpo) && corpo.ferramentas === true ? { ferramentas } : {}) });
      return;
    }

    // uma ação (do formulário da página Aparelho) ou uma ferramenta (pedida pela IA no chat do site)
    const ehFerramenta = objeto(corpo) && corpo.acao === 'ferramenta';
    if (ehFerramenta ? typeof corpo.nome !== 'string' || !FERRAMENTAS.includes(corpo.nome) : !objeto(corpo) || typeof corpo.acao !== 'string' || !Object.prototype.hasOwnProperty.call(ACOES, corpo.acao)) {
      enviar(res, 400, { erro: ehFerramenta ? 'essa ferramenta não passa pela ponte' : `ação desconhecida (use: ${Object.keys(ACOES).join(', ')}, ferramenta)` });
      return;
    }
    const args = objeto(corpo.args) ? corpo.args : {};
    const nomeDaFerramenta = ehFerramenta ? corpo.nome : ACOES[corpo.acao];
    pedidos = pedidos.filter((x) => t - x < 60000);
    if (pedidos.length >= MAX_POR_MINUTO) { enviar(res, 429, { erro: 'pedidos demais: espere um minuto' }); return; }
    if (ocupada) { enviar(res, 409, { erro: 'o aparelho ainda está respondendo o pedido anterior' }); return; }
    pedidos.push(t);
    ocupada = true;
    try {
      const pedido = ehFerramenta ? descreverFerramenta(corpo.nome, args) : descrever(corpo.acao, args);
      let sim = false;
      // o prazo vale aqui mesmo, não só em quem pergunta: sem resposta em 90 s, é "não"
      let relogio;
      const semResposta = new Promise((ok) => { relogio = setTimeout(() => ok(false), prazoMs); });
      try { sim = (await Promise.race([Promise.resolve().then(() => perguntar(`O site ${site} pede para ${pedido}. Permitir esta vez?`, { prazoMs })), semResposta])) === true; } catch { sim = false; } finally { clearTimeout(relogio); }
      if (!sim) { log(`[ponte] recusado: ${nomeDaFerramenta}`); enviar(res, 403, { erro: 'recusado no aparelho (ou sem resposta em 90 segundos)', recusado: true }); return; }
      log(`[ponte] aprovado: ${nomeDaFerramenta}`);
      let r;
      try { r = await executar(nomeDaFerramenta, args); } catch (e) { r = `Erro: ${(e && e.message) || e}`; }
      const texto = String(mascarar(typeof r === 'string' ? r : JSON.stringify(r)) || '');
      enviar(res, 200, { ok: true, resultado: texto.slice(0, MAX_RESPOSTA), ...(texto.length > MAX_RESPOSTA ? { cortado: true } : {}) });
    } finally { ocupada = false; }
  }

  const servidor = http.createServer((req, res) => { atender(req, res).catch(() => { try { enviar(res, 500, { erro: 'deu errado' }); } catch { /* já respondeu */ } }); });
  servidor.headersTimeout = 15000;
  servidor.requestTimeout = 5 * 60 * 1000; // a pergunta do terminal pode levar até 90 s, e a ação também

  return {
    site, codigo: segredo,
    /** Abre no 127.0.0.1 (0 = uma porta livre). */
    iniciar(p = 0) {
      return new Promise((ok, falha) => {
        servidor.once('error', falha);
        servidor.listen(p, '127.0.0.1', () => { porta = servidor.address().port; ok({ porta, codigo: segredo, site }); });
      });
    },
    fechar: () => new Promise((ok) => servidor.close(() => ok())),
    get porta() { return porta; },
  };
}

module.exports = { criarPonte, origemValida, descrever, descreverFerramenta, declaracoesDaPonte, ACOES, FERRAMENTAS, LIBERADAS, VERSAO, PRAZO_APROVAR_MS, MAX_POR_MINUTO, MAX_ERROS_CODIGO };
