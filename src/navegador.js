// src/navegador.js (v0.44.0)
// Navegador de verdade para o agente: Chrome/Chromium/Edge sem janela, comandado pelo protocolo DevTools
// (CDP) por um PIPE (--remote-debugging-pipe). Nenhuma porta de depuração é aberta: uma página não tem
// como falar com o navegador por trás do agente.
//
// Rede: todo o tráfego do navegador (inclusive 127.0.0.1, por causa do "<-loopback>") passa por um proxy
// local que confere o endereço NA HORA DE CONECTAR, com o mesmo critério do src/redeSegura.js: rede local e
// endereços reservados ficam bloqueados (sem a brecha de DNS rebinding de "checar o DNS e depois deixar o
// navegador resolver de novo"). `navegadorPermitirLocal` libera só o loopback, para testar o próprio app.
//
// Navegação: só a página principal é vigiada. Ir para um site ainda não aprovado (clique, formulário,
// redirecionamento ou script) é barrado aqui, sem perguntar no meio de um clique; quem pergunta ao usuário
// é a ação "abrir" da ferramenta (src/tools/browserTools.js). Perfil temporário: sem contas nem cookies do
// usuário, apagado ao fechar; downloads recusados; alertas da página dispensados.
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const dns = require('dns');

// Google Chrome primeiro: traz o auxiliar da sandbox; um Chromium baixado à parte pode não conseguir usá-la (Ubuntu 23.10+).
const NOMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'microsoft-edge', 'msedge'];
const PRAZO_COMANDO_MS = 30000;
// v0.45.0: a PRIMEIRA abertura numa máquina fria (perfil novo, cache de fontes, outros processos disputando a CPU)
// passou de 20 s num runner do CI; num celular ou PC lento acontece o mesmo. Só a partida ganha mais tempo.
const PRAZO_INICIO_MS = 60000;
const PRAZO_CARREGAR_MS = 15000;

// ---------------------------------------------------------------------------
// Achar o executável
// ---------------------------------------------------------------------------

function ehArquivo(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }

function pastasDoPlaywright(env) {
  // o Chromium que o Playwright baixa (Linux): pasta da variável PLAYWRIGHT_BROWSERS_PATH ou o cache padrão
  const bases = [env.PLAYWRIGHT_BROWSERS_PATH, path.join(require('./config').pastaDoUsuario(), '.cache', 'ms-playwright')].filter(Boolean);
  const achados = [];
  for (const base of bases) {
    let itens;
    try { itens = fs.readdirSync(base).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse(); } catch { continue; }
    for (const n of itens) for (const sub of ['chrome-linux64', 'chrome-linux']) achados.push(path.join(base, n, sub, 'chrome'));
  }
  return achados;
}

/** Caminho do navegador: o do config (se existir), senão o primeiro conhecido no PATH e nos lugares de costume. */
function acharNavegador({ caminho = '', env = process.env, plataforma = process.platform } = {}) {
  if (caminho) return ehArquivo(caminho) ? caminho : null;
  const exts = plataforma === 'win32' ? ['.exe', ''] : [''];
  for (const dir of String(env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const nome of NOMES) for (const ext of exts) { const p = path.join(dir, nome + ext); if (ehArquivo(p)) return p; }
  }
  const fixos = plataforma === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
    : plataforma === 'win32'
      ? [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).flatMap((b) => [
        path.join(b, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(b, 'Microsoft', 'Edge', 'Application', 'msedge.exe')])
      : [];
  return [...fixos, ...pastasDoPlaywright(env)].find(ehArquivo) || null;
}

// ---------------------------------------------------------------------------
// Proxy que confere o destino na hora de conectar
// ---------------------------------------------------------------------------

const ehLoopback = (a) => a === '::1' || /^127\./.test(a) || /^::ffff:127\./i.test(a);

function bloqueado(endereco, permitirLocal) {
  if (permitirLocal && ehLoopback(endereco)) return false;
  return require('./routineRunner').privateAddress(endereco);
}

function erroBloqueado(host, endereco) {
  const e = new Error(host === endereco
    ? `${host} é um endereço local/privado`
    : `${host} resolve para um endereço local/privado (${endereco})`);
  e.code = 'ERR_DESTINO_PRIVADO';
  return e;
}

/** Abre uma conexão TCP só se o endereço (o resolvido NA HORA, não um de antes) for público. */
function conectarConferido(host, porta, permitirLocal) {
  return new Promise((resolve, reject) => {
    const h = String(host).replace(/^\[|\]$/g, '');
    // IP escrito direto não passa pelo `lookup`: confere aqui.
    if (net.isIP(h) && bloqueado(h, permitirLocal)) return reject(erroBloqueado(h, h));
    const lookup = (nome, opcoes, cb) => {
      const opts = typeof opcoes === 'object' && opcoes ? opcoes : { family: opcoes };
      dns.lookup(nome, { ...opts, all: true }, (err, lista) => {
        if (err) return cb(err);
        const ruim = lista.find((a) => bloqueado(a.address, permitirLocal));
        if (ruim) return cb(erroBloqueado(nome, ruim.address));
        if (opts.all) return cb(null, lista);
        return cb(null, lista[0].address, lista[0].family);
      });
    };
    const s = net.connect({ host: h, port: porta, lookup });
    s.once('connect', () => { s.removeListener('error', reject); resolve(s); });
    s.once('error', reject);
  });
}

/** v0.82.0: "host:porta" de um destino (minúsculo; IPv6 entre colchetes), a mesma chave no proxy e no Navegador. */
function chaveDoDestino(host, porta) {
  const h = String(host || '').replace(/^\[|\]$/g, '').toLowerCase();
  return `${h.includes(':') ? `[${h}]` : h}:${porta}`;
}

/**
 * v0.82.0: por que o destino não respondeu, em português, pelo código do erro do Node (nunca o texto do sistema). O
 * endereço vem da página: só letras, números e . - : [ ] _, no máximo 260 caracteres.
 */
function motivoDeRede(destino, err) {
  const a = String(destino || '').replace(/[^\w.:[\]-]/g, '').slice(0, 260) || 'o site';
  const host = a.replace(/:\d+$/, '');
  const codigo = err && typeof err.code === 'string' ? err.code : '';
  switch (codigo) {
    case 'ECONNREFUSED': return `${a} recusou a conexão: nada está rodando nesse endereço (o servidor está parado?)`;
    case 'ENOTFOUND': return `o endereço ${host} não existe (confira se está escrito certo)`;
    case 'EAI_AGAIN': return `não deu para achar ${host} agora (sem internet?)`;
    case 'ETIMEDOUT': case 'EHOSTUNREACH': case 'ENETUNREACH': case 'EHOSTDOWN': case 'ENETDOWN':
      return `${a} não respondeu (sem internet, ou o site está fora do ar)`;
    case 'ECONNRESET': case 'EPIPE': return `${a} fechou a conexão antes de responder`;
    case 'EAFNOSUPPORT': if (a.startsWith('[')) return `${a} não dá para alcançar daqui (este aparelho está sem IPv6)`; break;
    default: break;
  }
  return `${a} não respondeu${/^E[A-Z_]{2,30}$/.test(codigo) ? ` (${codigo})` : ''}`;
}

/**
 * v0.107.0: os cabeçalhos da resposta sem os que valem só entre nós e o site ("Connection: close"). Repassados, eles faziam
 * o navegador abrir uma conexão nova para cada arquivo da página, e no Windows as portas acabavam numa sequência de páginas.
 */
function semOsDaConexao(crus) {
  const l = [];
  for (let i = 0; i + 1 < crus.length; i += 2) if (!/^(?:connection|keep-alive|proxy-connection)$/i.test(crus[i])) l.push(crus[i], crus[i + 1]);
  return l;
}

/**
 * @param {object} [o]
 * @param {(destino: string, err: Error) => void} [o.aoFalhar] v0.82.0: o destino ("host:porta") não respondeu (não é
 *   o que a regra barrou: esse vai para `aoBloquear`)
 * @param {string[]} [o.apenas] v0.76.0: só estes destinos ("host:porta"); qualquer outro é recusado (o navegador do
 *   print_site chega só no servidor do site que está fotografando, nem na internet)
 */
function criarProxy({ permitirLocal = false, aoBloquear = () => {}, aoFalhar = () => {}, apenas = null } = {}) {
  const barrado = (err) => Boolean(err && (err.code === 'ERR_DESTINO_PRIVADO' || err.code === 'ERR_FORA_DA_LISTA'));
  const recusar = (host, porta, err) => {
    if (barrado(err)) aoBloquear(host, err.message);
    else aoFalhar(chaveDoDestino(host, porta), err);
  };
  // Todas as conexões (do navegador e as de saída), para `encerrar` não deixar nenhuma prendendo o processo.
  const conexoes = new Set();
  let encerrado = false;
  const guardar = (s) => {
    // v0.116.0: a conexão que só ficou pronta depois de o proxy fechar ficava aberta para sempre, e o programa não terminava
    if (encerrado) s.destroy();
    else { conexoes.add(s); s.once('close', () => conexoes.delete(s)); }
    return s;
  };
  const lista = Array.isArray(apenas) ? new Set(apenas.map((d) => String(d).toLowerCase())) : null;
  const conectar = (host, porta) => {
    if (lista && !lista.has(`${String(host).replace(/^\[|\]$/g, '').toLowerCase()}:${porta}`)) {
      return Promise.reject(Object.assign(new Error(`${host}:${porta} fica fora do site do print`), { code: 'ERR_FORA_DA_LISTA' }));
    }
    return conectarConferido(host, porta, permitirLocal).then(guardar);
  };
  const servidor = http.createServer((req, res) => {
    // HTTP sem TLS: o navegador manda a URL inteira ("absolute-form")
    let alvo;
    try { alvo = new URL(req.url); } catch { res.writeHead(400); return res.end(); }
    if (alvo.protocol !== 'http:') { res.writeHead(400); return res.end(); }
    const porta = Number(alvo.port || 80);
    conectar(alvo.hostname, porta).then((sock) => {
      if (res.destroyed || sock.destroyed) { sock.destroy(); return; } // a página já desistiu enquanto a conexão abria
      const cabecalhos = { ...req.headers };
      delete cabecalhos['proxy-connection'];
      delete cabecalhos['proxy-authorization'];
      // sem `agent`: com agent:false o Node ignora o createConnection e abriria outra conexão, sem conferir
      const ida = http.request({ createConnection: () => sock, method: req.method, path: alvo.pathname + alvo.search, headers: cabecalhos }, (volta) => {
        volta.on('error', () => res.destroy()); // conexão que cai no meio da resposta não derruba o processo
        res.writeHead(volta.statusCode, volta.statusMessage, semOsDaConexao(volta.rawHeaders));
        volta.pipe(res);
      });
      ida.on('error', () => res.destroy());
      req.on('error', () => ida.destroy());
      // v0.53.2: a página desistiu (fetch cancelado, aba fechada): o pedido de saída é cancelado também, em vez de
      // ficar aberto até o servidor responder
      res.on('close', () => { if (!res.writableFinished) ida.destroy(); });
      req.pipe(ida);
    }, (err) => {
      recusar(alvo.hostname, porta, err);
      if (barrado(err)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(`Bloqueado pelo gemini-code: ${err.message}.`);
        return;
      }
      // v0.82.0: o destino não respondeu (recusou, não existe, demorou). Para o navegador, um erro de rede, como sem
      // proxy. A página "Bloqueado pelo gemini-code: connect ECONNREFUSED" fazia o print_site fotografar um erro de um
      // servidor parado, o browser dizer "bloqueado" a quem só estava fora do ar, e o service worker não usar o cache.
      res.destroy();
    });
  });
  servidor.on('connect', (req, cliente, cabeca) => {
    cliente.on('error', () => {});
    const m = /^(\[[^\]]+\]|[^:\s]+):(\d{1,5})$/.exec(req.url || '');
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) return cliente.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    conectar(m[1], Number(m[2])).then((destino) => {
      if (cliente.destroyed || destino.destroyed) { destino.destroy(); return; }
      destino.on('error', () => cliente.destroy());
      cliente.on('error', () => destino.destroy());
      cliente.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (cabeca && cabeca.length) destino.write(cabeca);
      destino.pipe(cliente);
      cliente.pipe(destino);
    }, (err) => {
      recusar(m[1].replace(/^\[|\]$/g, ''), Number(m[2]), err);
      // v0.82.0: 403 só para o que a regra barrou; o destino que não respondeu é 502 (o túnel não abriu)
      cliente.end(barrado(err) ? 'HTTP/1.1 403 Forbidden\r\n\r\n' : 'HTTP/1.1 502 Bad Gateway\r\n\r\n');
    });
  });
  servidor.keepAliveTimeout = 60000;
  servidor.on('connection', guardar);
  servidor.encerrar = () => { encerrado = true; for (const s of conexoes) s.destroy(); servidor.close(); };
  return servidor;
}

// ---------------------------------------------------------------------------
// Scripts que rodam DENTRO da página (só os nossos, fixos; o modelo não manda JavaScript)
// ---------------------------------------------------------------------------

const SCRIPT_RETRATO = `(() => {
  const MAX = 150;
  const visivel = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  // v0.107.0: o número é do elemento enquanto a página for a mesma. Antes, um item a mais no alto mudava todos, e a segunda
  // de duas ações pedidas juntas ("digite no 37", "clique no 39") caía em outro botão
  const raiz = document.documentElement;
  const antes = new Map();
  for (const el of document.querySelectorAll('[data-gc-n]')) { antes.set(el, Number(el.getAttribute('data-gc-n'))); el.removeAttribute('data-gc-n'); }
  const numeroOk = (n) => Number.isInteger(n) && n > 0 && n < 1000000;
  const vezes = new Map();
  let ultimo = Number(raiz.getAttribute('data-gc-ultimo'));
  if (!numeroOk(ultimo)) ultimo = 0;
  for (const n of antes.values()) { vezes.set(n, (vezes.get(n) || 0) + 1); if (numeroOk(n) && n > ultimo) ultimo = n; }
  const seletor = 'a[href], button, input:not([type=hidden]), textarea, select, summary, [role=button], [role=link], '
    + '[role=checkbox], [role=tab], [role=menuitem], [role=option], [onclick], [contenteditable=""], [contenteditable=true]';
  // v0.115.0: um campo se chama como a etiqueta que a pessoa lê ("E-mail"), e não como o código o chama ("frm_eml_2"): o
  // <label> (sem o que há dentro do próprio campo, como as opções de uma lista) ou o texto para onde o aria-labelledby aponta
  const daEtiqueta = (el) => {
    const ditos = (el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean).slice(0, 5).map((id) => document.getElementById(id)).filter(Boolean);
    const campo = el.matches('textarea, select, input:not([type=submit]):not([type=button]):not([type=reset]):not([type=image])'); // o botão já diz o que é
    const donos = ditos.length ? ditos : campo ? [...(el.labels || [])].slice(0, 3) : [];
    return donos.map((dono) => {
      const copia = dono.cloneNode(true);
      for (const x of copia.querySelectorAll('input, select, textarea, button, script, style, svg')) x.remove();
      return copia.textContent;
    }).join(' ').trim();
  };
  const itens = [];
  for (const el of document.querySelectorAll(seletor)) {
    if (itens.length >= MAX) break;
    if (el.disabled || !visivel(el)) continue;
    let n = antes.get(el);
    // novo; ou um que a página copiou, com o número junto: não dá para saber qual é o de antes, e os dois ganham outro
    if (!numeroOk(n) || vezes.get(n) > 1) { ultimo += 1; n = ultimo; }
    el.setAttribute('data-gc-n', String(n));
    const tag = el.tagName.toLowerCase();
    const tipoInput = (el.getAttribute('type') || 'text').toLowerCase();
    const tipo = tag === 'a' ? 'link' : tag === 'input' ? (['checkbox', 'radio'].includes(tipoInput) ? tipoInput : 'campo ' + tipoInput)
      : tag === 'textarea' ? 'campo texto' : tag === 'select' ? 'lista' : (el.getAttribute('role') || 'botão');
    const rotulo = (el.getAttribute('aria-label') || daEtiqueta(el) || el.innerText || (tipoInput !== 'password' ? el.value : '') || el.placeholder
      || el.title || el.getAttribute('name') || el.getAttribute('alt') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
    let extra = '';
    if (tag === 'a') extra = ' -> ' + String(el.getAttribute('href')).slice(0, 120);
    else if (['checkbox', 'radio'].includes(tipoInput)) extra = el.checked ? ' (marcado)' : ' (desmarcado)';
    else if ((tag === 'input' || tag === 'textarea') && tipoInput !== 'password' && el.value) extra = ' (valor: "' + String(el.value).slice(0, 40) + '")';
    else if (tag === 'select' && el.selectedOptions[0]) extra = ' (escolhido: "' + el.selectedOptions[0].text.trim().slice(0, 40) + '")';
    itens.push('[' + n + '] ' + tipo + ' "' + rotulo + '"' + extra);
  }
  raiz.setAttribute('data-gc-ultimo', String(ultimo));
  const texto = (document.body ? document.body.innerText : '').replace(/\\n{3,}/g, '\\n\\n').trim();
  // v0.47.0: verificação humana (CAPTCHA / desafio anti-robô): o agente para e pede à pessoa — nunca tenta resolver
  const captcha = document.querySelector('iframe[src*="recaptcha"], .g-recaptcha, iframe[src*="hcaptcha"], .h-captcha, '
    + 'iframe[src*="challenges.cloudflare.com"], .cf-turnstile, #challenge-form, #cf-challenge-running, iframe[src*="arkoselabs"], iframe[src*="funcaptcha"]');
  const amostra = (document.title + ' ' + texto.slice(0, 3000)).toLowerCase();
  const frase = /just a moment|verify(ing)? (that )?you are (a )?human|checking your browser|i'?m not a robot|n[aã]o sou um rob[oô]|confirme que voc[eê] [eé] (um )?humano|verificando se voc[eê] [eé] (um )?humano|unusual traffic|tr[aá]fego incomum|attention required/.test(amostra);
  return { titulo: document.title, url: location.href, itens, texto, desafio: Boolean(captcha) || frase };
})()`;

const scriptAlvo = (n) => `(() => {
  const achados = document.querySelectorAll('[data-gc-n="${Number(n)}"]');
  if (achados.length !== 1) return null;
  const el = achados[0];
  // link que abriria outra aba abre nesta (o agente só acompanha uma)
  const a = el.closest('a[target]'); if (a) a.target = '_self';
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName.toLowerCase(), editavel: el.isContentEditable };
})()`;

const scriptEscolherOpcao = (n, texto) => `(() => {
  const el = document.querySelector('[data-gc-n="${Number(n)}"]');
  const alvo = ${JSON.stringify(String(texto))}.trim().toLowerCase();
  const op = [...el.options].find((o) => o.text.trim().toLowerCase() === alvo || o.value.toLowerCase() === alvo)
    || [...el.options].find((o) => o.text.trim().toLowerCase().includes(alvo));
  if (!op) return [...el.options].map((o) => o.text.trim()).slice(0, 30);
  el.value = op.value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`;

const scriptLimparCampo = (n) => `(() => {
  const el = document.querySelector('[data-gc-n="${Number(n)}"]');
  if (!el) return false;
  el.focus();
  if (el.isContentEditable) { document.execCommand('selectAll'); document.execCommand('delete'); }
  else if ('value' in el) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }
  return true;
})()`;

// window.open vira navegação na mesma aba (o agente acompanha uma só)
const SCRIPT_UMA_ABA = 'window.open = function (u) { if (u) location.href = u; return null; };';

const TECLAS = {
  enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  esc: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  apagar: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
  espaco: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  cima: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  baixo: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  esquerda: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  direita: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
  pageup: { key: 'PageUp', code: 'PageUp', windowsVirtualKeyCode: 33 },
  pagedown: { key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34 },
};

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * O que o Chrome disse ao falhar na partida: as linhas FATAL/ERROR (as últimas costumam ser um despejo de
 * registradores, que não ajuda), e o que fazer quando o motivo é a sandbox. A sandbox nunca é desligada sozinha.
 */
function explicarFalha(saida) {
  const linhas = String(saida || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const uteis = linhas.filter((l) => /FATAL|ERROR:|sandbox|error while loading|cannot open shared|No such file/i.test(l));
  const detalhe = (uteis.length ? uteis.slice(0, 2) : linhas.slice(-1)).join(' ').replace(/^\[[^\]]*\]\s*/, '').slice(0, 400);
  if (!detalhe) return '';
  const dica = /Socket path too long/i.test(saida)
    // v0.93.0: só acontece quando nenhuma pasta curta deu (pastaTemporariaDoChrome)
    ? ' A pasta temporária (TMPDIR) tem um caminho comprido demais para o Chrome: rode com um TMPDIR mais curto, por exemplo TMPDIR=/tmp.'
    : /sandbox|namespace/i.test(saida)
      ? ' Este Chrome/Chromium não consegue usar a própria sandbox (comum no Ubuntu 23.10+ com um Chromium baixado à parte): instale o Google Chrome ou o Chromium do sistema, ou aponte outro com gemini-code config set-navegador-path.'
      : '';
  return ` — ${detalhe}.${dica}`;
}

/**
 * Argumentos do Chrome. Perfil temporário, todo o tráfego pelo nosso proxy (que confere o endereço), sem QUIC/WebRTC
 * fora dele, sem extensões/sincronização. v0.47.0: `visivel` abre COM janela (sem --headless) — a pessoa vê, entra
 * na conta ou resolve uma verificação humana; as mesmas regras de rede e de sites aprovados continuam valendo.
 * v0.107.0: `webgl` deixa o 3D desenhar pelo processador numa máquina sem placa de vídeo (o Chrome novo não faz mais isso
 * sozinho, e um site 3D saía em branco no print). Só para as páginas da própria pessoa: num site de fora, não.
 */
function argsDoChrome({ perfil, portaProxy, visivel = false, webgl = false, root = typeof process.getuid === 'function' && process.getuid() === 0 }) {
  const args = [
    ...(visivel ? [] : ['--headless=new', '--hide-scrollbars']), '--remote-debugging-pipe', `--user-data-dir=${perfil}`,
    `--proxy-server=http://127.0.0.1:${portaProxy}`, '--proxy-bypass-list=<-loopback>',
    '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--disable-sync', '--disable-default-apps', '--disable-extensions', '--no-pings', '--disable-domain-reliability',
    '--disable-client-side-phishing-detection', '--disable-breakpad', '--metrics-recording-only', '--password-store=basic',
    '--use-mock-keychain', '--mute-audio', '--window-size=1280,900',
    '--disable-features=Translate,OptimizationHints,MediaRouter,AutofillServerCommunication',
  ];
  // Como root (contêiner, Termux com proot) o Chrome não sobe com a própria sandbox.
  if (root) args.push('--no-sandbox');
  if (webgl) args.push('--enable-unsafe-swiftshader');
  args.push('about:blank');
  return args;
}

// v0.93.0: o soquete de instância única do Chrome. Ele cria TMPDIR/<marca>.XXXXXX/SingletonSocket, e o endereço de um
// soquete Unix cabe em 108 bytes no Linux e 104 no macOS, contando o '\0'. Com um TMPDIR comprido (um executor de testes,
// um contêiner) o Chrome nem abria: "Socket path too long". Agora ele ganha uma pasta temporária só dele: dentro do perfil
// quando cabe (some junto com ele), senão uma pasta curta numa das BASES_CURTAS, apagada ao fechar. Sem nenhuma, fica o
// TMPDIR de sempre e explicarFalha diz o que fazer. De quebra, o Chrome morto à força não deixa mais pastas no /tmp.
const MAX_SOQUETE = 103; // o menor dos dois limites (macOS), sem o '\0'
const RESTO_DO_SOQUETE = 1 + 32 + 1 + 'SingletonSocket'.length; // "/<marca>.XXXXXX/SingletonSocket"; a marca mais longa conhecida tem 29
const BASES_CURTAS = ['/tmp', '/var/tmp', '/dev/shm'];

const cabeOSoquete = (pasta, max = MAX_SOQUETE) => Buffer.byteLength(String(pasta)) + RESTO_DO_SOQUETE <= max;

/**
 * A pasta temporária do Chrome (o TMPDIR dele). `apagar` é a pasta que só o perfil não leva junto ao fechar.
 * @returns {{ pasta: string|null, apagar: string|null }} pasta null: nenhuma curta deu, o Chrome fica com o TMPDIR de sempre
 */
function pastaTemporariaDoChrome(perfil, { bases = BASES_CURTAS, max = MAX_SOQUETE } = {}) {
  const dentro = path.join(perfil, 'tmp');
  if (cabeOSoquete(dentro, max)) {
    try { fs.mkdirSync(dentro, { mode: 0o700 }); return { pasta: dentro, apagar: null }; } catch { /* tenta as bases */ }
  }
  for (const base of bases) {
    let pasta = null;
    try {
      const real = fs.realpathSync(base);
      if (!fs.statSync(real).isDirectory()) continue;
      pasta = fs.mkdtempSync(path.join(real, 'gc-chrome-')); // 0700, nome novo: nunca a pasta de outra pessoa
      if (cabeOSoquete(pasta, max)) return { pasta, apagar: pasta };
    } catch { /* não existe, sem permissão: a próxima */ }
    if (pasta) try { fs.rmSync(pasta, { recursive: true, force: true }); } catch { /* melhor esforço */ }
  }
  return { pasta: null, apagar: null };
}

// ---------------------------------------------------------------------------
// O navegador
// ---------------------------------------------------------------------------

/**
 * O ambiente do Chrome. v0.107.0: no Windows, o Chrome acha a pasta padrão dele pelo USERPROFILE; se ele aponta para uma
 * pasta sem AppData, o Chrome recusa o pipe de controle ("DevTools remote debugging requires a non-default data
 * directory"), mesmo com a pasta do perfil dada por nós. Vai a pasta da conta, a de verdade.
 */
function ambienteDoChrome(tmp, { env = process.env, plataforma = process.platform, conta = () => os.userInfo().homedir } = {}) {
  const e = tmp ? { ...env, TMPDIR: tmp } : { ...env };
  if (plataforma === 'win32') { try { const casa = conta(); if (casa) e.USERPROFILE = casa; } catch { /* sem conta: fica o que veio */ } }
  return e;
}

class Navegador {
  /**
   * @param {object} o
   * @param {string} o.executavel caminho do Chrome/Chromium/Edge
   * @param {boolean} [o.permitirLocal] libera o loopback (127.0.0.1/localhost) no proxy
   * @param {(url: URL) => string|null} o.navegacaoBarrada motivo para recusar a navegação da página principal, ou null
   * @param {boolean} [o.webgl] 3D pelo processador onde não há placa de vídeo (só para páginas da própria pessoa)
   */
  constructor({ executavel, permitirLocal = false, navegacaoBarrada, visivel = false, apenas = null, webgl = false }) {
    this.executavel = executavel;
    this.webgl = webgl;
    this.permitirLocal = permitirLocal;
    this.apenas = apenas; // v0.76.0: só estes "host:porta" (o print_site)
    this.erros = []; // v0.76.0: os erros da página (console, exceção, recurso que não carregou)
    this.falhas = new Map(); // v0.82.0: "host:porta" → por que não respondeu (os últimos 20 destinos)
    this.visivel = visivel; // v0.47.0: com janela (a pessoa entra na conta ou resolve uma verificação humana ali)
    this.navegacaoBarrada = navegacaoBarrada;
    this.avisos = [];
    this.proximoId = 0;
    this.pendentes = new Map();
    this.carregando = false;
    this.navegacoes = 0;
    this.fechado = false;
  }

  aviso(texto) { if (!this.avisos.includes(texto)) this.avisos.push(texto); if (this.avisos.length > 10) this.avisos.shift(); }
  tirarAvisos() { const a = this.avisos; this.avisos = []; return a; }
  // v0.76.0: os erros da própria página (texto de fora: quem mostra limpa e marca como conteúdo da página)
  erroDaPagina(texto) {
    const t = String(texto || '').split('\n')[0].slice(0, 300);
    if (t && !this.erros.includes(t) && this.erros.length < 20) this.erros.push(t);
  }
  tirarErros() { const e = this.erros; this.erros = []; return e; }

  async iniciar() {
    this.proxy = criarProxy({
      permitirLocal: this.permitirLocal, apenas: this.apenas,
      aoBloquear: (host, motivo) => this.aviso(this.apenas ? `Bloqueado: ${motivo} (o navegador do print só abre o site do projeto).` : `Bloqueado: ${motivo} (o navegador não acessa a rede local).`),
      aoFalhar: (destino, err) => {
        this.falhas.delete(destino);
        this.falhas.set(destino, motivoDeRede(destino, err));
        if (this.falhas.size > 20) this.falhas.delete(this.falhas.keys().next().value);
      },
    });
    await new Promise((ok, falha) => { this.proxy.once('error', falha); this.proxy.listen(0, '127.0.0.1', ok); });
    this.perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-navegador-'));
    const temporaria = pastaTemporariaDoChrome(this.perfil);
    this.tmpDoChrome = temporaria.apagar;
    const args = argsDoChrome({ perfil: this.perfil, portaProxy: this.proxy.address().port, visivel: this.visivel, webgl: this.webgl });
    this.processo = spawn(this.executavel, args, {
      stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
      env: ambienteDoChrome(temporaria.pasta),
      windowsHide: true,
    });
    let erroSaida = '';
    this.processo.stderr.on('data', (d) => { if (erroSaida.length < 20000) erroSaida += d; });
    const terminou = (motivo) => {
      this.fechado = true;
      for (const [, p] of this.pendentes) p.falha(new Error(motivo));
      this.pendentes.clear();
    };
    // arquivo sem permissão de execução etc.: "error" e nenhum "exit" — sem isto, esperaria o prazo inteiro
    this.processo.on('error', (e) => terminou(`não deu para executar (${e.code || e.message}).`));
    this.processo.on('exit', () => terminou('o navegador fechou.'));
    this.limpezaNaSaida = () => this.encerrarJa();
    process.once('exit', this.limpezaNaSaida);

    const entrada = this.processo.stdio[3];
    const saida = this.processo.stdio[4];
    entrada.on('error', () => {});
    this.entrada = entrada;
    let buf = '';
    saida.setEncoding('utf8');
    saida.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\0')) >= 0) {
        const bruta = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let msg;
        try { msg = JSON.parse(bruta); } catch { continue; }
        if (msg.id && this.pendentes.has(msg.id)) {
          const p = this.pendentes.get(msg.id);
          this.pendentes.delete(msg.id);
          if (msg.error) p.falha(new Error(msg.error.message || 'erro do navegador')); else p.ok(msg.result || {});
        } else if (msg.method) {
          // um evento mal tratado não pode derrubar o processo (o erro sairia do leitor do pipe)
          try { this.aoEvento(msg); } catch (e) { this.aviso(`erro interno ao tratar ${msg.method}: ${e.message}`); }
        }
      }
    });

    try {
      const { targetId } = await this.enviar('Target.createTarget', { url: 'about:blank' }, { sessao: null, prazoMs: PRAZO_INICIO_MS });
      this.alvoId = targetId;
      // abas novas (target=_blank, formulário, script) carregariam fora da vista e da aprovação: fecha na hora
      await this.enviar('Target.setDiscoverTargets', { discover: true }, { sessao: null });
      const { sessionId } = await this.enviar('Target.attachToTarget', { targetId, flatten: true }, { sessao: null });
      this.sessao = sessionId;
      await this.enviar('Browser.setDownloadBehavior', { behavior: 'deny' }, { sessao: null }).catch(() => {});
      await this.enviar('Page.enable');
      await this.enviar('Runtime.enable');
      await this.enviar('Log.enable').catch(() => {}); // v0.76.0: o recurso que não carregou (404, bloqueado)
      await this.enviar('Page.addScriptToEvaluateOnNewDocument', { source: SCRIPT_UMA_ABA });
      const { frameTree } = await this.enviar('Page.getFrameTree');
      this.framePrincipal = frameTree.frame.id;
      await this.enviar('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }] });
    } catch (err) {
      this.encerrarJa();
      throw new Error(`não consegui iniciar o navegador (${this.executavel}): ${err.message}${explicarFalha(erroSaida)}`, { cause: err });
    }
  }

  enviar(metodo, params = {}, { sessao = this.sessao, prazoMs = PRAZO_COMANDO_MS } = {}) {
    if (this.fechado) return Promise.reject(new Error('o navegador está fechado.'));
    return new Promise((ok, falha) => {
      const id = ++this.proximoId;
      const timer = setTimeout(() => { this.pendentes.delete(id); falha(new Error(`o navegador não respondeu a ${metodo} em ${prazoMs / 1000} s.`)); }, prazoMs);
      this.pendentes.set(id, { ok: (r) => { clearTimeout(timer); ok(r); }, falha: (e) => { clearTimeout(timer); falha(e); } });
      this.entrada.write(JSON.stringify({ id, method: metodo, params, ...(sessao ? { sessionId: sessao } : {}) }) + '\0');
    });
  }

  aoEvento({ method: metodo, params = {} }) {
    if (metodo === 'Page.frameStartedLoading' && params.frameId === this.framePrincipal) { this.carregando = true; this.navegacoes++; }
    else if (metodo === 'Page.frameStoppedLoading' && params.frameId === this.framePrincipal) this.carregando = false;
    else if (metodo === 'Target.targetCreated' && params.targetInfo && params.targetInfo.type === 'page' && params.targetInfo.targetId !== this.alvoId) {
      if (params.targetInfo.openerId) this.aviso(`A página tentou abrir outra aba (${String(params.targetInfo.url || '').slice(0, 200)}); foi fechada — o agente usa uma aba só.`);
      this.enviar('Target.closeTarget', { targetId: params.targetInfo.targetId }, { sessao: null }).catch(() => {});
    } else if (metodo === 'Page.javascriptDialogOpening') {
      // alert/confirm/prompt travariam a página esperando alguém: dispensa e conta ao agente
      this.aviso(`A página abriu um aviso (${params.type}) que foi dispensado: "${String(params.message || '').slice(0, 200)}"`);
      this.enviar('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    } else if (metodo === 'Fetch.requestPaused') this.decidirNavegacao(params);
    // v0.76.0: os erros da página, para quem tira o print (o agente corrige o site)
    else if (metodo === 'Runtime.exceptionThrown') {
      const d = params.exceptionDetails || {};
      let endereco = '';
      if (d.url) {
        try { const url = new URL(String(d.url)); url.username = ''; url.password = ''; url.search = ''; url.hash = ''; endereco = `${url.origin}${url.pathname}`.slice(0, 180); }
        catch { endereco = String(d.url).split(/[?#]/, 1)[0].slice(0, 180); }
      }
      const origem = endereco ? ` @ ${endereco}:${Number(d.lineNumber || 0) + 1}:${Number(d.columnNumber || 0) + 1}` : '';
      this.erroDaPagina(`${(d.exception && d.exception.description) || d.text || 'exceção'}${origem}`);
    } else if (metodo === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'assert')) {
      this.erroDaPagina((params.args || []).map((a) => (a.value !== undefined ? String(a.value) : a.description || '')).join(' '));
    } else if (metodo === 'Log.entryAdded' && params.entry && params.entry.level === 'error') {
      this.erroDaPagina(`${params.entry.text || ''}${params.entry.url ? ` (${String(params.entry.url).slice(0, 200)})` : ''}`);
    }
  }

  decidirNavegacao({ requestId, request = {}, frameId }) {
    const continuar = () => this.enviar('Fetch.continueRequest', { requestId }).catch(() => {});
    if (frameId !== this.framePrincipal) return continuar(); // iframes: só as regras de rede valem
    let url;
    try { url = new URL(request.url); } catch { url = null; }
    let motivo;
    try {
      motivo = !url ? 'endereço inválido'
        : !['http:', 'https:'].includes(url.protocol) ? `o navegador só abre páginas http/https (pedido: ${url.protocol})`
          : this.navegacaoBarrada(url);
    } catch (e) {
      motivo = `não deu para conferir o site (${e.message})`; // na dúvida, barra — e a página não fica pendurada
    }
    if (!motivo) return continuar();
    this.aviso(`A página tentou ir para ${String(request.url).slice(0, 200)} e foi barrada: ${motivo}`);
    return this.enviar('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  }

  /** v0.47.0: espera um texto aparecer na página (sites que carregam aos poucos). Devolve se apareceu. */
  async esperarTexto(texto, ms) {
    const expr = `(() => (document.body ? document.body.innerText : '').toLowerCase().includes(${JSON.stringify(String(texto).toLowerCase())}))()`;
    const fim = Date.now() + ms;
    while (Date.now() < fim && !this.fechado) {
      try { if (await this.avaliar(expr)) return true; } catch { /* a página está trocando */ }
      await dormir(300);
    }
    return false;
  }

  /** Roda a ação e espera a página assentar (carregamento que ela tenha disparado). */
  async eEsperar(acao) {
    const antes = this.navegacoes;
    this.falhas.clear(); // v0.82.0: só o que não respondeu durante esta ação
    await acao();
    const inicio = Date.now();
    while (Date.now() - inicio < 400 && this.navegacoes === antes && !this.carregando) await dormir(50);
    const limite = Date.now() + PRAZO_CARREGAR_MS;
    while (this.carregando && Date.now() < limite && !this.fechado) await dormir(100);
    await dormir(150);
  }

  /**
   * Nossos scripts rodam num "mundo isolado" (como os de uma extensão): o DOM é o mesmo, mas o JavaScript da
   * página não alcança o nosso — antes uma página podia trocar Element.prototype.getAttribute & cia. e fazer o
   * agente ler "Cancelar" num botão que confirma. Um contexto novo a cada leitura (navegar destrói o anterior).
   */
  async avaliar(expressao) {
    const { executionContextId } = await this.enviar('Page.createIsolatedWorld', { frameId: this.framePrincipal, worldName: 'gemini-code' });
    const r = await this.enviar('Runtime.evaluate', { expression: expressao, contextId: executionContextId, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`erro ao ler a página: ${r.exceptionDetails.text || 'exceção'}`);
    return r.result ? r.result.value : undefined;
  }

  /**
   * Navega e espera; devolve o resultado do Page.navigate (errorText quando a página não carregou). v0.82.0: quando o
   * destino não respondeu, também `motivo`, em português (o errorText do Chrome diz só ERR_EMPTY_RESPONSE ou
   * ERR_TUNNEL_CONNECTION_FAILED, e não que nada está rodando na porta).
   */
  async abrir(url) {
    let r = {};
    await this.eEsperar(async () => { r = await this.enviar('Page.navigate', { url }); });
    if (r && r.errorText && this.falhas.size) {
      let chave = '';
      try { const u = new URL(url); chave = chaveDoDestino(u.hostname, u.port || (u.protocol === 'https:' ? 443 : 80)); } catch { /* sem chave */ }
      // o próprio endereço; senão (um redirecionamento para outro), o último que não respondeu
      r = { ...r, motivo: this.falhas.get(chave) || [...this.falhas.values()].pop() };
    }
    return r;
  }
  retrato() { return this.avaliar(SCRIPT_RETRATO); }
  /** v0.82.0: por que o último destino da última ação não respondeu ('' se todos responderam). */
  motivoRecente() { return [...this.falhas.values()].pop() || ''; }

  async alvo(n) {
    const a = await this.avaliar(scriptAlvo(n));
    if (!a) throw new Error(`não achei o elemento [${n}] — a página pode ter mudado; use "ler" para ver os números atuais.`);
    return a;
  }

  async clicarEm(x, y) {
    await this.enviar('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.enviar('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.enviar('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async clicar(n) {
    const a = await this.alvo(n);
    await this.eEsperar(() => this.clicarEm(a.x, a.y));
  }

  async digitar(n, texto, { enviar = false } = {}) {
    const a = await this.alvo(n);
    if (a.tag === 'select') {
      const r = await this.avaliar(scriptEscolherOpcao(n, texto));
      if (r !== true) throw new Error(`a lista [${n}] não tem a opção "${texto}". Opções: ${(r || []).join(' | ')}`);
      return;
    }
    await this.clicarEm(a.x, a.y);
    await this.avaliar(scriptLimparCampo(n));
    await this.enviar('Input.insertText', { text: String(texto) });
    if (enviar) await this.tecla('enter');
  }

  async tecla(nome) {
    const t = TECLAS[nome];
    if (!t) throw new Error(`tecla desconhecida: ${nome}. Use: ${Object.keys(TECLAS).join(', ')}`);
    await this.eEsperar(async () => {
      await this.enviar('Input.dispatchKeyEvent', { type: t.text ? 'keyDown' : 'rawKeyDown', ...t });
      await this.enviar('Input.dispatchKeyEvent', { type: 'keyUp', key: t.key, code: t.code, windowsVirtualKeyCode: t.windowsVirtualKeyCode });
    });
  }

  rolar(direcao) { return this.avaliar(`window.scrollBy(0, ${direcao === 'cima' ? '-' : ''}Math.round(innerHeight * 0.8))`); }
  voltar() { return this.eEsperar(() => this.avaliar('history.back()')); }

  async print() {
    const { data } = await this.enviar('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }

  /** v0.76.0: o tamanho da tela (celular ou computador) e o tema do sistema (claro ou escuro), antes de abrir. */
  async emular({ largura, altura, escala = 1, celular = false, tema = 'claro' }) {
    await this.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: escala, mobile: celular });
    await this.enviar('Emulation.setTouchEmulationEnabled', { enabled: celular, maxTouchPoints: celular ? 5 : 1 }).catch(() => {});
    await this.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema === 'escuro' ? 'dark' : 'light' }] });
  }

  /** v0.76.0: o print da tela ou da página inteira (até `maxAltura` de altura). */
  async printCompleto({ paginaInteira = false, maxAltura = 8000 } = {}) {
    if (!paginaInteira) return this.print();
    const m = await this.enviar('Page.getLayoutMetrics');
    const conteudo = m.cssContentSize || m.contentSize || {};
    const vista = m.cssLayoutViewport || m.layoutViewport || {};
    const largura = Math.max(1, Math.ceil(vista.clientWidth || conteudo.width || 1));
    const altura = Math.max(1, Math.min(Math.ceil(conteudo.height || vista.clientHeight || 1), maxAltura));
    const { data } = await this.enviar('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: largura, height: altura, scale: 1 } });
    return Buffer.from(data, 'base64');
  }

  async fechar() {
    if (!this.fechado && this.processo && this.processo.exitCode === null) {
      // espera o Chrome sair de verdade: apagar o perfil antes disso deixava ele recriar arquivos lá
      const saiu = new Promise((ok) => this.processo.once('exit', ok));
      await this.enviar('Browser.close', {}, { sessao: null, prazoMs: 5000 }).catch(() => {});
      await Promise.race([saiu, dormir(5000)]);
    }
    this.encerrarJa();
  }

  /** Síncrono (serve no evento "exit"): mata o processo, fecha o proxy, apaga o perfil temporário. */
  encerrarJa() {
    this.fechado = true;
    if (this.limpezaNaSaida) { process.removeListener('exit', this.limpezaNaSaida); this.limpezaNaSaida = null; }
    try { if (this.processo && this.processo.exitCode === null) this.processo.kill('SIGKILL'); } catch { /* já saiu */ }
    // v0.116.0: um auxiliar do Chrome que demora a sair (visto no Mac) fica com os canos abertos, e quem abriu o navegador não terminava
    for (const cano of (this.processo && this.processo.stdio) || []) if (cano) cano.destroy();
    if (this.processo) this.processo.unref();
    try { if (this.proxy) this.proxy.encerrar(); } catch { /* já fechado */ }
    if (this.perfil) {
      // o Chrome pode levar um instante para soltar os arquivos do perfil
      try { fs.rmSync(this.perfil, { recursive: true, force: true, maxRetries: 3 }); } catch { /* melhor esforço */ }
      this.perfil = null;
    }
    if (this.tmpDoChrome) {
      try { fs.rmSync(this.tmpDoChrome, { recursive: true, force: true, maxRetries: 3 }); } catch { /* melhor esforço */ }
      this.tmpDoChrome = null;
    }
  }
}

module.exports = {
  Navegador, acharNavegador, criarProxy, conectarConferido, explicarFalha, argsDoChrome, motivoDeRede, chaveDoDestino,
  pastaTemporariaDoChrome, ambienteDoChrome, cabeOSoquete, TECLAS, NOMES,
};
