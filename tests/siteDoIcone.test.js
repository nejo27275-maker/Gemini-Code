'use strict';
// v0.107.0: o site aberto pelo ícone do computador (src/siteComando.js, src/site/servidor.js, src/site/publico/comum.js):
//   - /entrar: o endereço que vai no comando do navegador vale uma vez, por 3 minutos, e não mostra a chave da página;
//   - as páginas dizem que estão abertas; sem nenhuma, ele se desliga (e o tempo do computador dormindo não conta);
//   - a porta: a de sempre, ou as próximas; dois cliques juntos não ligam dois; a chave com senha diz o que fazer;
//   - aberto num terminal em outra pasta, o do terminal toma o lugar dele;
//   - a página de um site desligado manda abrir pelo ícone, e a de um aberto de novo só pede para recarregar.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-icone-')));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/siteComando');
const app = require('../src/pc/app');
const { criarServidorSite, ehOSite } = require('../src/site/servidor');
const { Navegador, acharNavegador } = require('../src/navegador');
const A = require('./auditoriaPagina');

const CHROME = acharNavegador();
test.after(() => fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

let responder = async () => 'Pronto.';
const opcoes = (extra) => ({
  conversar: async (texto, { historico, onText }) => {
    const r = await responder(texto);
    onText(r);
    return { texto: r, historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: r }] }] };
  },
  chaves: { estado: () => ({ configurada: true, precisa: false }) },
  ouvirNoAparelho: null,
  melhorarPadrao: () => false,
  ...extra,
});
const parar = (s) => new Promise((ok) => { s.servidor.close(() => ok()); s.servidor.closeAllConnections(); });
/** O site de verdade, com um agente de mentira. */
async function subir(t, extra = {}, porta = 0) {
  const s = criarServidorSite(opcoes(extra));
  await new Promise((ok, falha) => { s.servidor.once('error', falha); s.servidor.listen(porta, '127.0.0.1', ok); });
  t.after(() => (s.servidor.listening ? parar(s) : null));
  const base = `http://127.0.0.1:${s.servidor.address().port}`;
  const pedir = async (caminho, corpo = {}, cab = {}) => {
    const r = await fetch(base + caminho, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.token}`, ...cab }, body: JSON.stringify(corpo) });
    return { status: r.status, corpo: await r.json().catch(() => null) };
  };
  return { s, base, pedir };
}
const abrir = async (url, o = {}) => { const r = await fetch(url, { redirect: 'manual', ...o }); return { status: r.status, para: r.headers.get('location'), cache: r.headers.get('cache-control'), texto: await r.text() }; };

/** O relógio deste processo, para o que depende da hora. */
function comRelogio(t) {
  const deVerdade = Date.now;
  let somar = 0;
  Date.now = () => deVerdade() + somar;
  t.after(() => { Date.now = deVerdade; });
  return { andar: (ms) => { somar += ms; } };
}

test('/entrar: o endereço do navegador vale uma vez, não mostra a chave e abre a página pedida', async (t) => {
  const { s, base } = await subir(t);
  const url = s.entrada();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/entrar\?c=[\w-]{32}$/);
  assert.ok(!url.includes(s.token));
  assert.equal((await abrir(url, { method: 'HEAD' })).status, 404, 'só olhar não abre');
  const um = await abrir(url);
  assert.deepEqual([um.status, um.para, um.cache], [302, `/chat#t=${s.token}`, 'no-store']);
  const dois = await abrir(url);
  assert.equal(dois.status, 410);
  assert.match(dois.texto, /já foi usado/);
  assert.ok(!dois.texto.includes(s.token) && !dois.para);

  // cada página entra por um caminho com o nome dela (é por ele que o sistema põe a janela no ícone certo)
  const design = s.entrada({ pagina: '/design', design: 'meu-app' });
  assert.match(design, /\/entrar\/design\?c=/);
  assert.equal((await abrir(design)).para, `/design#t=${s.token}&d=meu-app`);
  const voz = s.entrada({ pagina: '/' });
  assert.match(voz, /\/entrar\?c=/);
  assert.equal((await abrir(voz)).para, `/#t=${s.token}`);
  assert.equal((await abrir(s.entrada({ pagina: '/minha-voz' }))).para, `/minha-voz#t=${s.token}`);
  assert.equal((await abrir(s.entrada({ pagina: '/chat', abertura: 'modo=medicina' }))).para, `/chat#t=${s.token}&modo=medicina`);
  for (const ruim of ['/entrar', '/entrar?c=', '/entrar?c=__proto__', '/entrar/chat?c=constructor', `/entrar?c=${s.token}`]) assert.equal((await abrir(base + ruim)).status, 410, ruim);
  assert.equal((await abrir(`${base}/entrar/a/b?c=x`)).status, 404);
  // de outro endereço (um site que aponta o nome dele para 127.0.0.1), nem a entrada responde
  const r = await new Promise((ok, falha) => { http.get(s.entrada(), { headers: { host: 'site.exemplo' } }, (x) => { x.resume(); ok(x.statusCode); }).on('error', falha); });
  assert.ok(r >= 400 && r !== 410, `Host de fora: ${r}`);
});

test('/entrar: vence em 3 minutos, e só as 20 últimas valem', async (t) => {
  const { s } = await subir(t);
  const relogio = comRelogio(t);
  const url = s.entrada();
  relogio.andar(3 * 60 * 1000 + 1000);
  assert.equal((await abrir(url)).status, 410, 'venceu');
  const muitas = Array.from({ length: 21 }, () => s.entrada());
  assert.equal((await abrir(muitas[0])).status, 410, 'a mais antiga saiu');
  assert.equal((await abrir(muitas[1])).status, 302);
  assert.equal((await abrir(muitas[20])).status, 302);
});

test('/api/entrada: pede a chave da página, e o comando que abre o navegador nunca leva a chave', async (t) => {
  const { s, base, pedir } = await subir(t);
  assert.equal((await pedir('/api/entrada', {}, { authorization: 'Bearer errada' })).status, 401);
  assert.equal((await pedir('/api/entrada', {}, { origin: 'https://site.exemplo' })).status, 403);
  const r = await pedir('/api/entrada', { pagina: '/estudo' });
  assert.equal(r.status, 200);
  assert.equal((await abrir(r.corpo.endereco)).para, `/estudo#t=${s.token}`);
  const estranho = await pedir('/api/entrada', { pagina: { toString: 1 }, design: ['x'], conversa: 7, abertura: 'modo=x&t=y' });
  assert.equal(estranho.status, 200, 'um valor torto não derruba');
  assert.ok((await abrir(estranho.corpo.endereco)).para.endsWith(`#t=${s.token}`));

  const { porta, token } = { porta: s.servidor.address().port, token: s.token };
  const url = await S.enderecoParaAbrir({ porta, token, pagina: '/design', design: 'x' });
  assert.match(url, /\/entrar\/design\?c=/);
  const chegou = S.jaChegou({ porta, token }, url);
  assert.equal(await chegou(), false);
  assert.equal((await abrir(url)).para, `/design#t=${token}&d=x`);
  assert.equal(await chegou(), true, 'o ícone fica sabendo que a janela abriu');
  assert.equal(await S.jaChegou({ porta, token: 'errada' }, url)(), false, 'sem a chave, ninguém fica sabendo');
  for (const outro of [`http://127.0.0.1:${porta}/chat#t=${token}`, 'http://site.exemplo/entrar?c=aaaaaaaaaaaaaaaaaaaaaaaaa', '']) assert.equal(S.jaChegou({ porta, token }, outro), null, outro);
  // um gemini-code mais antigo, sem a entrada: o endereço de sempre; e o que ele responder de estranho não é aberto
  const antigo = http.createServer((req, res) => { req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ endereco: 'http://site.exemplo/entrar?c=aaaaaaaaaaaaaaaaaaaaaaaaa' })); });
  await new Promise((ok) => { antigo.listen(0, '127.0.0.1', ok); });
  t.after(() => antigo.close());
  assert.equal(await S.enderecoParaAbrir({ porta: antigo.address().port, token, pagina: '/chat' }), `http://127.0.0.1:${antigo.address().port}/chat#t=${token}`);
  assert.ok(base);
});

test('desligar: só o do ícone, só com a chave, e nunca no meio de uma resposta', async (t) => {
  const doTerminal = await subir(t);
  const nao = await doTerminal.pedir('/api/desligar');
  assert.equal(nao.status, 409);
  assert.match(nao.corpo.erro, /aberto num terminal/);

  let desligou = 0;
  const { s, base, pedir } = await subir(t, { presenca: true, desligar: () => { desligou++; } });
  assert.equal((await pedir('/api/desligar', {}, { authorization: 'Bearer errada' })).status, 401);
  assert.equal((await pedir('/api/vivo')).status, 200);
  let soltar;
  responder = () => new Promise((ok) => { soltar = () => ok('Pronto.'); });
  t.after(() => { responder = async () => 'Pronto.'; });
  const conversa = fetch(`${base}/api/conversa`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.token}` }, body: '{"texto":"oi"}' }).then((r) => r.text());
  while (!soltar) await A.dormir(10);
  assert.equal(s.ocupado(), true);
  const ocupado = await pedir('/api/desligar');
  assert.equal(ocupado.status, 409);
  assert.match(ocupado.corpo.erro, /resposta em andamento/);
  assert.equal(desligou, 0);
  soltar();
  await conversa;
  assert.equal((await pedir('/api/desligar')).status, 200);
  while (!desligou) await A.dormir(10);
  assert.equal(desligou, 1);
});

test('quais páginas estão abertas: cada uma avisa que abriu e que fechou; a que sumiu sem avisar vence em 5 minutos', async (t) => {
  const { pedir } = await subir(t, { presenca: true });
  const relogio = comRelogio(t);
  const aberta = async (pagina) => (await pedir('/api/aberta', { pagina })).corpo.aberta;
  assert.equal(await aberta('/chat'), false);
  await pedir('/api/vivo', { id: 'aaaaaaaa1', pagina: '/chat' });
  await pedir('/api/vivo', { id: 'bbbbbbbb2', pagina: '/chat' });
  assert.deepEqual([await aberta('/chat'), await aberta('/design')], [true, false]);
  await pedir('/api/vivo', { id: 'aaaaaaaa1', pagina: '/chat', fechou: true });
  assert.equal(await aberta('/chat'), true, 'a outra janela segue aberta');
  // a mesma janela em outra página; o "fechei" da página de antes pode chegar depois
  await pedir('/api/vivo', { id: 'cccccccc3', pagina: '/musica' });
  await pedir('/api/vivo', { id: 'cccccccc3', pagina: '/treino' });
  await pedir('/api/vivo', { id: 'cccccccc3', pagina: '/musica', fechou: true });
  assert.deepEqual([await aberta('/musica'), await aberta('/treino')], [false, true]);
  relogio.andar(4 * 60 * 1000);
  await pedir('/api/vivo', { id: 'bbbbbbbb2', pagina: '/chat' });
  relogio.andar(4 * 60 * 1000);
  assert.equal(await aberta('/chat'), true, 'avisou de novo');
  relogio.andar(2 * 60 * 1000);
  assert.equal(await aberta('/chat'), false, 'sumiu sem avisar');
  for (const torto of [{}, { id: 'curto', pagina: '/xadrez' }, { id: 'aaaaaaaa1', pagina: '/nada' }, { id: ['aaaaaaaa1'], pagina: '/xadrez' }, { id: 'aaaaaaaa1', pagina: ['/xadrez'] }, { id: '__proto__', pagina: '/xadrez' }]) assert.equal((await pedir('/api/vivo', torto)).status, 200);
  assert.deepEqual([await aberta('/xadrez'), await aberta(['/xadrez']), await aberta(undefined)], [false, false, false]);
});

test('só as páginas do site do ícone dizem que estão abertas', async (t) => {
  const com = await subir(t, { presenca: true });
  const sem = await subir(t);
  for (const pagina of S.PAGINAS) {
    const [a, b] = await Promise.all([com, sem].map((x) => fetch(x.base + pagina).then((r) => r.text())));
    assert.equal(a.split('<meta name="gc-presenca" content="1">').length, 2, pagina);
    assert.ok(!b.includes('gc-presenca'), pagina);
    assert.equal(a.replace('\n<meta name="gc-presenca" content="1">', ''), b, `${pagina}: o resto é igual`);
  }
  const js = await fetch(`${com.base}/comum.js`).then((r) => r.text());
  assert.equal(js, fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'comum.js'), 'utf8'), 'um arquivo que não é página não muda');
});

test('sem nenhuma página aberta ele se desliga; um pedido ou uma resposta em andamento recomeçam a conta; dormindo não conta', async (t) => {
  const relogio = comRelogio(t);
  const ligar = (ocupado = () => false) => {
    const servidor = http.createServer();
    const r = { desligou: 0, servidor };
    S.desligarSemUso({ servidor, ocupado }, 400, { saida: { dim: () => {} }, aoDesligar: () => { r.desligou++; } });
    t.after(() => servidor.emit('close'));
    return r;
  };
  const um = ligar();
  await A.dormir(200);
  um.servidor.emit('request');
  await A.dormir(300);
  assert.equal(um.desligou, 0, 'o pedido recomeçou a conta');
  // o notebook fechado a noite toda: um pulo de 8 horas no relógio vale por um instante
  relogio.andar(8 * 60 * 60 * 1000);
  const dois = ligar(() => true);
  const antes = Date.now();
  while (!um.desligou && Date.now() - antes < 5000) await A.dormir(20);
  assert.equal(um.desligou, 1);
  await A.dormir(600);
  assert.equal(um.desligou, 1, 'uma vez só');
  assert.equal(dois.desligou, 0, 'no meio de uma resposta, nunca');

  const tres = ligar();
  await A.dormir(50);
  relogio.andar(8 * 60 * 60 * 1000);
  await A.dormir(100);
  assert.equal(tres.desligou, 0, 'as horas dormindo não contaram');
});

test('a porta do site do ícone: a próxima, se a de sempre é de outro programa; com a chave trancada, diz o que fazer', async (t) => {
  const deps = (aoDesligar = () => {}) => ({ site: { ...require('../src/site/servidor') }, aoDesligar });
  const outro = http.createServer((req, res) => res.end('outro programa'));
  await new Promise((ok) => { outro.listen(0, '127.0.0.1', ok); });
  t.after(() => outro.close());
  const livre = await new Promise((ok) => { const x = http.createServer(); x.listen(0, '127.0.0.1', () => { const { port } = x.address(); x.close(() => ok(port)); }); });

  const trancado = await S.siteDoComputador({ deps: { ...deps(), trancada: () => true } });
  assert.equal(trancado.codigo, 1);
  assert.match(trancado.erro, /guardada com senha.*gemini-code site --abrir/);

  const r = await S.siteDoComputador({ deps: { ...deps(), trancada: () => false }, portas: [outro.address().port, livre] });
  assert.equal(r.codigo, 0, r.erro);
  t.after(() => (r.servidor.servidor.listening ? parar(r.servidor) : null));
  assert.equal(r.servidor.servidor.address().port, livre);
  const anotado = S.siteAnotado();
  assert.deepEqual([anotado.porta, anotado.semTerminal, anotado.pasta], [livre, true, process.cwd()]);
  // o segundo clique: já há um, e ele não liga outro
  const outroClique = await S.siteDoComputador({ deps: { ...deps(), trancada: () => false }, portas: [livre, 0] });
  assert.deepEqual([outroClique.codigo, outroClique.servidor], [0, null]);
  // os dois ao mesmo tempo: o primeiro já pegou a porta, e ainda não anotou o endereço
  const registro = require('../src/config').SITE_ABERTO_PATH;
  const guardado = fs.readFileSync(registro);
  fs.rmSync(registro);
  setTimeout(() => fs.writeFileSync(registro, guardado), 150);
  const juntos = await S.siteDoComputador({ deps: { ...deps(), trancada: () => false }, portas: [livre, 0] });
  assert.deepEqual([juntos.codigo, juntos.servidor], [0, null], 'não ligou um segundo em outra porta');
  await parar(r.servidor);
  fs.rmSync(registro, { force: true });

  const nenhuma = await S.siteDoComputador({ deps: { ...deps(), trancada: () => false }, portas: [outro.address().port] });
  assert.equal(nenhuma.codigo, 1);
  assert.match(nenhuma.erro, /está em uso por outro programa/);
});

test('de verdade: o ícone liga o site num segundo processo; um site aberto num terminal, em outra pasta, toma o lugar dele', async (t) => {
  const pasta = path.join(HOME, 'GeminiCode');
  fs.mkdirSync(pasta);
  const erro = await app.ligarSite({ pasta }).then(() => '', (e) => e.message);
  assert.equal(erro, '');
  const a = S.siteAnotado();
  t.after(() => { try { process.kill(a.pid); } catch { /* já saiu */ } });
  assert.ok(a.pid !== process.pid && a.semTerminal, JSON.stringify(a));
  assert.equal(fs.realpathSync(a.pasta), pasta, 'ele trabalha na pasta da pessoa');
  assert.equal(await ehOSite(a.porta), true);
  assert.deepEqual(await app.ligado().then((x) => x.porta), a.porta);
  const url = await S.enderecoParaAbrir({ ...a, pagina: '/chat' });
  assert.equal((await abrir(url)).para, `/chat#t=${a.token}`);
  assert.match(await fetch(`http://127.0.0.1:${a.porta}/chat`).then((r) => r.text()), /gc-presenca/);

  const linhas = [];
  const saida = Object.fromEntries(['ok', 'texto', 'dim', 'aviso', 'erro'].map((k) => [k, (x) => linhas.push(`${k}: ${x}`)]));
  const abertos = [];
  const deps = { semDiagnostico: true, abrirUrl: async (u) => { abertos.push(u); return true; } };
  // na mesma pasta: abre no que já está ligado
  const antes = process.cwd();
  t.after(() => process.chdir(antes));
  process.chdir(pasta);
  assert.equal((await S.abrirSite({ porta: a.porta, abrir: true, saida, deps })).servidor, undefined);
  assert.match(linhas.join('\n'), /já está aberto pelo ícone/);
  assert.match(abertos[0], /\/entrar\?c=/);
  // noutra pasta: o do ícone sai, e este fica no lugar
  process.chdir(antes);
  linhas.length = 0;
  const r = await S.abrirSite({ porta: a.porta, saida, deps });
  t.after(() => (r.servidor && r.servidor.servidor.listening ? parar(r.servidor) : null));
  assert.equal(r.codigo, 0, linhas.join('\n'));
  assert.equal(r.servidor.servidor.address().port, a.porta);
  assert.match(linhas.join('\n'), /trabalhava em outra pasta .*desliguei aquele, e este toma o lugar/);
  assert.throws(() => process.kill(a.pid, 0), 'o do ícone terminou');
  assert.deepEqual([S.siteAnotado().pid, S.siteAnotado().semTerminal], [process.pid, false], 'e não apagou a anotação do novo');
  assert.doesNotMatch(await fetch(`http://127.0.0.1:${a.porta}/chat`).then((x) => x.text()), /gc-presenca/);
  await parar(r.servidor);
});

test('a página do ícone: avisa que está aberta, diz para abrir pelo ícone quando ele desliga, e só recarrega se ele voltou', { skip: CHROME ? false : 'nenhum Chrome/Chromium instalado', timeout: 120000 }, async (t) => {
  const { s, base } = await subir(t, { presenca: true, desligar: () => {} });
  const porta = s.servidor.address().port;
  const aberta = async (pagina) => (await fetch(`${base}/api/aberta`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.token}` }, body: JSON.stringify({ pagina }) }).then((r) => r.json())).aberta;
  const ateSer = async (pagina, valor) => { for (let i = 0; await aberta(pagina) !== valor; i++) { if (i > 100) assert.fail(`${pagina} aberta: ${!valor}`); await A.dormir(50); } };
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = A.criarSessao(nav);
  await ses.emular(A.TELAS.computador, 'light');
  const FAIXA = '(() => { const f = document.querySelector(".aviso-servidor"); return f ? [f.dataset.tipo, f.querySelector("span").textContent, [...f.querySelectorAll("button, a")].map((b) => b.textContent)] : null; })()';

  await ses.abrir(s.entrada());
  assert.deepEqual(await ses.js('[location.pathname, location.search, location.hash]'), ['/chat', '', ''], 'nem o código nem a chave ficam no endereço');
  await ateSer('/chat', true);
  // ela avisa quando fecha; e o código de entrada não fica na lista das visitadas: voltar não cai no "já foi usado"
  await ses.abrir(`${base}/plugins`);
  await ateSer('/plugins', true);
  await ateSer('/chat', false);
  await ses.js('history.back(); true');
  await ses.esperar('location.pathname === "/chat" && document.readyState === "complete"');
  await ateSer('/chat', true);
  await ateSer('/plugins', false);

  // desligado: a faixa e o erro da conversa falam do ícone, não de um terminal que não existe
  await parar(s);
  await ses.js(`(() => { document.getElementById('texto').value = 'oi'; document.getElementById('form').requestSubmit(); })()`);
  await ses.esperar('Boolean(document.querySelector(".aviso-servidor"))');
  assert.deepEqual(await ses.js(FAIXA), ['servidor', 'O Gemini Code foi desligado. Abra de novo pelo ícone dele neste computador.', ['Tentar de novo', '✕']]);
  await ses.esperar('/sem conexão com o Gemini Code \\(ele foi desligado\\?\\)/.test(document.body.innerText)');
  assert.doesNotMatch(await ses.js('document.body.innerText'), /terminal|Termux|Failed to fetch/);
  const auditoria = await ses.js(`(${A.auditar.toString()})()`);
  assert.deepEqual(auditoria, [], `a faixa passa na auditoria:\n  - ${auditoria.join('\n  - ')}`);

  // aberto de novo pelo ícone, em outra aba, que guardou a chave nova: aqui basta recarregar
  const { s: novo } = await subir(t, { presenca: true, desligar: () => {} }, porta);
  assert.notEqual(novo.token, s.token);
  await ses.js(`localStorage.setItem('gc-token', ${JSON.stringify(novo.token)}); true`);
  await ses.js('document.querySelector(".aviso-servidor button[aria-label=\'Fechar o aviso\']").click(); document.dispatchEvent(new Event("visibilitychange")); true');
  await ses.esperar('Boolean(document.querySelector(".aviso-servidor"))');
  assert.deepEqual(await ses.js(FAIXA), ['sessao', 'O Gemini Code foi aberto de novo. Recarregue para continuar nesta página.', ['Recarregar', '✕']]);
  await ses.js('document.querySelector(".aviso-servidor button").click(); true');
  await ses.esperar('!document.querySelector(".aviso-servidor") && document.readyState === "complete" && document.getElementById("texto") && !document.getElementById("texto").disabled');
  await ses.js(`(() => { document.getElementById('texto').value = 'oi'; document.getElementById('form').requestSubmit(); })()`);
  await ses.esperar('document.body.innerText.includes("Pronto.")');
  assert.equal(await ses.js(FAIXA), null);
  assert.deepEqual(nav.tirarErros().filter((e) => !/Failed to load resource|net::ERR_|status of 401/.test(e)), []);
});
