'use strict';
// v0.107.0: a versão web abre da cópia do aparelho, num Chrome/Chromium de verdade. O que precisa valer:
//   - depois da primeira visita, abrir uma página não pede nada à rede (só a conferência do /sw.js);
//   - uma versão nova é baixada em segundo plano (só o que mudou), e a página aberta avisa e continua inteira na dela:
//     os arquivos que ela ainda não tinha pedido (o motor do xadrez, num Web Worker) vêm da versão dela;
//   - "Atualizar" abre a versão nova inteira, com o que a pessoa estava escrevendo no lugar;
//   - v0.116.0: quem só abriu o site depois de uma atualização já fica na versão nova, sozinho e uma vez só, com o rascunho; e
//     também quem volta à página depois de um tempo. Nunca com a página em uso, nem com um arquivo por mandar;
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
  let portao = null; // segura a conferida da versão até o teste mexer na página: numa máquina lenta, a troca chegava antes do teclado
  const ouvinte = servidor.listeners('request')[0];
  servidor.removeAllListeners('request');
  servidor.on('request', (req, res) => {
    pedidos.push(req.url);
    if (falhas.has(req.url)) { req.socket.destroy(); return; }
    if (portao && req.url === '/sw.js') { portao.then(() => ouvinte(req, res)); return; }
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
  /** Abre a página, mexe nela, e só então a versão nova pode chegar. */
  const mexerAntes = async (url, mexer) => {
    let soltar;
    portao = new Promise((ok) => { soltar = ok; });
    try { await ses.abrir(url); await mexer(); } finally { portao = null; soltar(); }
  };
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
  await mexerAntes(`${base}/chat`, async () => {
    await ses.js(`document.getElementById('texto').focus(); true`);
    await nav.enviar('Input.insertText', { text: 'um texto pela metade' }); // como o teclado do celular: a página está em uso
  });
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

  // 6) v0.116.0: publicaram a C, e a pessoa só abre o site: ele abre na hora com a cópia e já passa para a C, sozinho e uma vez só
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `if (window === top) sessionStorage.setItem('__vezes', String(Number(sessionStorage.getItem('__vezes') || 0) + 1));` });
  const vezes = async () => Number(await ses.js(`sessionStorage.getItem('__vezes')`));
  const passouUmMinuto = `sessionStorage.removeItem('gc-trocou-de-versao'); true`;
  publicar(versao('C'));
  pedidos.length = 0;
  let quando = Date.now();
  await ses.abrir(`${base}/chat`);
  await ses.esperar(`window.__chat === 'C'`, 30000);
  t.diagnostic(`da página pedida até a versão nova na tela: ${Date.now() - quando} ms`);
  await ses.esperar(`document.getElementById('texto').value === 'um texto pela metade'`, 10000); // o rascunho veio junto
  await A.dormir(1200);
  assert.equal(await vezes(), 2, 'a que abriu e a troca, mais nenhuma');
  assert.deepEqual(await ses.js(DA_PAGINA), { html: 'C', comum: 'C', chat: 'C' });
  assert.equal(await ses.js(aviso), null, 'sem faixa: já é a nova');
  assert.deepEqual([...new Set(semSw())].sort(), MUDARAM, 'só baixa o que mudou');

  // 7) menos de um minuto depois, outra: ela só oferece (nunca um vai e volta)
  publicar(versao('D'));
  await ses.abrir(`${base}/chat`);
  await ses.esperar('Boolean(document.querySelector(".aviso-versao"))', 60000);
  assert.equal((await ses.js(DA_PAGINA)).chat, 'C');

  // 8) a página em uso não troca debaixo do dedo; quem volta depois de um tempo encontra a nova, com a conversa e o rascunho
  await ses.js(passouUmMinuto);
  await ses.abrir(`${base}/chat`);
  assert.equal((await ses.js(DA_PAGINA)).chat, 'D');
  const FORA = `Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); true`;
  const VOLTA = (minutos) => `(() => { const era = Date.now.bind(Date); Date.now = () => era() + ${minutos} * 60000; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return true; })()`;
  await ses.js(`document.getElementById('texto').focus(); true`);
  await nav.enviar('Input.insertText', { text: '!' });
  // (o navegador também confere por conta própria, um pouco depois de abrir uma página: espera essa passar)
  for (let quieto = 0; quieto < 25; quieto = pedidos.length ? 0 : quieto + 1) { pedidos.length = 0; await A.dormir(100); }
  publicar(versao('E'));
  await ses.js(FORA);
  await ses.js(VOLTA(1));
  await A.dormir(1500);
  assert.deepEqual(pedidos, [], 'saiu e voltou logo: nem confere');
  await ses.js(FORA);
  await ses.js(VOLTA(20));
  await ses.esperar(`window.__chat === 'E'`, 30000);
  await ses.esperar(`document.getElementById('texto').value.replace('!', '') === 'um texto pela metade'`, 10000);
  assert.equal(await ses.js(aviso), null);

  // 9) com um arquivo por mandar, a volta não recarrega: a faixa oferece, e o arquivo continua lá
  await ses.js(passouUmMinuto);
  const arquivo = path.join(HOME, 'lista.txt');
  fs.writeFileSync(arquivo, 'pão, leite e ovos\n');
  const { root } = await nav.enviar('DOM.getDocument', {});
  const { nodeId } = await nav.enviar('DOM.querySelector', { nodeId: root.nodeId, selector: '#arquivo' });
  await nav.enviar('DOM.setFileInputFiles', { nodeId, files: [arquivo] });
  await ses.esperar(`Boolean(document.querySelector('.anexo[data-estado=pronto]'))`, 30000);
  publicar(versao('F'));
  await ses.js(FORA);
  await ses.js(VOLTA(60));
  await ses.esperar('Boolean(document.querySelector(".aviso-versao"))', 60000);
  assert.deepEqual(await ses.js(`[window.__chat, document.querySelectorAll('.anexo').length]`), ['E', 1]);

  // 10) uma página que não diz quando pode: tocada, nunca troca sozinha; só aberta, troca
  publicar(versao('G'));
  await mexerAntes(`${base}/xadrez`, async () => {
    await ses.js(passouUmMinuto);
    await nav.enviar('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
  });
  await ses.esperar('Boolean(document.querySelector(".aviso-versao"))', 60000);
  assert.equal((await ses.js(DA_PAGINA)).html, 'F');
  await ses.js(FORA);
  await ses.js(VOLTA(60));
  await A.dormir(800);
  assert.equal((await ses.js(DA_PAGINA)).html, 'F', 'uma partida aberta não some quando a pessoa volta');
  publicar(versao('H'));
  await ses.abrir(`${base}/xadrez`);
  await ses.esperar(`document.querySelector('meta[name=versao]').content === 'H'`, 30000);

  // 11) sem internet: as páginas abrem da última versão
  await new Promise((ok) => { servidor.close(() => ok()); servidor.closeAllConnections(); });
  await ses.abrir(`${base}/xadrez`);
  assert.equal((await ses.js(DA_PAGINA)).html, 'H');
  await ses.abrir(`${base}/estudo`);
  assert.match(await ses.js('document.title'), /[Ee]stud/);
});
