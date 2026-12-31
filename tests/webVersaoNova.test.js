'use strict';
// v0.107.0: a versão web abre da cópia do aparelho, num Chrome/Chromium de verdade. O que precisa valer:
//   - depois da primeira visita, abrir uma página não pede nada à rede (só a conferência do /sw.js);
//   - uma versão nova é baixada em segundo plano (só o que mudou), e a página aberta avisa e continua inteira na dela:
//     os arquivos que ela ainda não tinha pedido (o motor do xadrez, num Web Worker) vêm da versão dela;
//   - "Atualizar" abre a versão nova inteira, com o que a pessoa estava escrevendo no lugar;
//   - a rede cai no meio do download: a versão de antes continua valendo, e a próxima visita baixa só o que faltou;
//   - sem internet, tudo abre.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-versao-nova-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const wc = require('../src/webCommands');
const A = require('./auditoriaPagina');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

/** Uma versão do site com a marca dela em alguns arquivos (o que muda de uma para a outra). */
function versao(marca) {
  const arquivos = { ...wc.arquivosDaWeb() };
  delete arquivos['sw.js'];
  arquivos['chat.html'] = arquivos['chat.html'].replace('</head>', `<meta name="versao" content="${marca}">\n</head>`);
  arquivos['xadrez.html'] = arquivos['xadrez.html'].replace('</head>', `<meta name="versao" content="${marca}">\n</head>`);
  arquivos['comum.js'] = `${arquivos['comum.js']}\nwindow.__comum = ${JSON.stringify(marca)};\n`;
  arquivos['chat.js'] = `${arquivos['chat.js']}\nwindow.__chat = ${JSON.stringify(marca)};\n`;
  arquivos['xadrez-motor.js'] = `${arquivos['xadrez-motor.js']}\nif (typeof importScripts === 'function') addEventListener('message', (e) => { if (e.data === 'versao') postMessage(${JSON.stringify(`motor ${marca}`)}); });\n`;
  arquivos['sw.js'] = wc.trabalhadorDoSite(arquivos);
  return arquivos;
}
const MUDARAM = ['/chat', '/chat.js', '/comum.js', '/xadrez', '/xadrez-motor.js'];
const INTEIRAS = `caches.keys().then(async (ks) => { let n = 0; for (const k of ks) if (k.startsWith('gemini-code-web-') && await caches.match('/__versao-inteira', { cacheName: k })) n++; return n; })`;
const DA_PAGINA = `({ html: document.querySelector('meta[name=versao]') && document.querySelector('meta[name=versao]').content, comum: window.__comum, chat: window.__chat })`;
const DO_MOTOR = `new Promise((ok, falha) => { const w = new Worker('/xadrez-motor.js'); const t = setTimeout(() => falha(new Error('o motor não respondeu')), 15000);
  w.onmessage = (e) => { if (/^motor /.test(e.data)) { clearTimeout(t); w.terminate(); ok(e.data); } }; w.onerror = () => falha(new Error('o motor não abriu')); w.postMessage('versao'); })`;

test('a versão web abre da cópia do aparelho; a nova entra inteira e a página aberta continua na dela', { skip: pular, timeout: 180000 }, async (t) => {
  const site = versao('A');
  const publicar = (nova) => { for (const k of Object.keys(site)) delete site[k]; Object.assign(site, nova); };
  const servidor = wc.criarServidor(site);
  const pedidos = [];
  const falhas = new Set();
  const ouvinte = servidor.listeners('request')[0];
  servidor.removeAllListeners('request');
  servidor.on('request', (req, res) => {
    pedidos.push(req.url);
    if (falhas.has(req.url)) { req.socket.destroy(); return; }
    ouvinte(req, res);
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise((ok) => { servidor.close(() => ok()); servidor.closeAllConnections(); }));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = A.criarSessao(nav);
  await ses.emular(A.TELAS.celular, 'light');
  const semSw = () => pedidos.filter((u) => u !== '/sw.js' && u !== '/receber-sw.js'); // o service worker e o que ele carrega: quem confere é o navegador
  const aviso = `(() => { const f = document.querySelector('.aviso-versao'); return f && { papel: f.getAttribute('role'), texto: f.querySelector('span').textContent, botoes: [...f.querySelectorAll('button')].map((b) => b.textContent) }; })()`;

  // 1) a primeira visita guarda a versão inteira; nenhum aviso (não havia versão de antes)
  await ses.abrir(`${base}/chat`);
  await ses.esperar(`Boolean(navigator.serviceWorker.controller) && ${INTEIRAS}.then((n) => n === 1)`, 60000);
  assert.deepEqual(await ses.js(DA_PAGINA), { html: 'A', comum: 'A', chat: 'A' });
  assert.equal(await ses.js(aviso), null);

  // 2) daí em diante, abrir uma página não pede nada à rede
  pedidos.length = 0;
  await ses.abrir(`${base}/xadrez`);
  await ses.esperar('document.querySelectorAll("#tabuleiro *").length > 60', 20000);
  await ses.abrir(`${base}/chat`);
  await A.dormir(500);
  assert.deepEqual(semSw(), [], 'só da cópia do aparelho');

  // 3) publicaram a versão B, e a rede cai no meio do download: a de antes continua, sem aviso
  publicar(versao('B'));
  falhas.add('/comum.js');
  pedidos.length = 0;
  await ses.abrir(`${base}/chat`);
  await ses.esperar('navigator.serviceWorker.getRegistration().then((r) => !r.installing && !r.waiting)', 30000);
  for (let i = 0; i < 100 && !pedidos.includes('/comum.js'); i++) await A.dormir(100);
  await A.dormir(1500);
  assert.deepEqual([...new Set(semSw())].sort(), MUDARAM, 'só baixa o que mudou');
  assert.deepEqual(await ses.js(DA_PAGINA), { html: 'A', comum: 'A', chat: 'A' });
  assert.equal(await ses.js(aviso), null);
  assert.equal(await ses.js(INTEIRAS), 1);

  // 4) a rede voltou: a próxima visita baixa só o que faltava; a página aberta avisa e continua inteira na versão A
  falhas.clear();
  pedidos.length = 0;
  await ses.abrir(`${base}/chat`);
  await ses.js(`(() => { const c = document.getElementById('texto'); c.focus(); c.value = 'um texto pela metade'; c.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await ses.esperar('Boolean(document.querySelector(".aviso-versao"))', 60000);
  assert.deepEqual(semSw(), ['/comum.js']);
  assert.deepEqual(await ses.js(aviso), { papel: 'status', texto: 'Uma versão nova do site está pronta.', botoes: ['Atualizar', '✕'] });
  assert.deepEqual(await ses.js(DA_PAGINA), { html: 'A', comum: 'A', chat: 'A' });
  assert.equal(await ses.js(DO_MOTOR), 'motor A', 'o Web Worker aberto agora vem da versão da página');
  // o aviso não atrapalha: contraste, toques, nomes, nada saindo da tela, nos dois temas
  for (const tema of ['light', 'dark']) {
    await ses.emular(A.TELAS.celular, tema);
    const achados = await ses.js(`(${A.auditar.toString()})()`);
    assert.deepEqual(achados, [], `o aviso (${tema}):\n  - ${achados.join('\n  - ')}`);
  }

  // 5) "Atualizar": a versão B inteira, sem baixar nada de novo, com o texto que estava na caixa
  pedidos.length = 0;
  await ses.js(`[...document.querySelectorAll('.aviso-versao button')].find((b) => b.textContent === 'Atualizar').click(); true`);
  await ses.esperar(`window.__chat === 'B'`, 30000);
  assert.deepEqual(await ses.js(DA_PAGINA), { html: 'B', comum: 'B', chat: 'B' });
  assert.equal(await ses.js(DO_MOTOR), 'motor B');
  await ses.esperar(`document.getElementById('texto').value === 'um texto pela metade'`, 10000);
  assert.equal(await ses.js(aviso), null);
  assert.deepEqual(semSw(), []);

  // 6) sem internet: as páginas abrem da versão B
  await new Promise((ok) => { servidor.close(() => ok()); servidor.closeAllConnections(); });
  await ses.abrir(`${base}/xadrez`);
  assert.equal((await ses.js(DA_PAGINA)).html, 'B');
  await ses.abrir(`${base}/estudo`);
  assert.match(await ses.js('document.title'), /[Ee]stud/);
});
