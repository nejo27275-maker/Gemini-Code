'use strict';
// v0.107.0: o Gemini Code como programa do computador: a janela própria (src/pc/janela.js), o ligar e desligar (src/pc/app.js),
// os ícones de cada sistema (src/pc/atalhos.js, src/site/icones.js) e os comandos (src/appCommands.js). Aqui, com sistemas
// de mentira; num Windows, num Mac e num Linux de verdade, tests/iconeDeVerdade.test.js.
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-app-')));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
const CASA = path.join(HOME, '.gemini-code');
fs.mkdirSync(CASA, { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const janela = require('../src/pc/janela');
const app = require('../src/pc/app');
const atalhos = require('../src/pc/atalhos');
const icones = require('../src/site/icones');
const { executar, paginaDe, ATALHOS } = require('../src/appCommands');
const { PAGINAS } = require('../src/siteComando');
const { sistemaFalso, computadorFalso } = require('./pcFalso');
const { conferirModo, WINDOWS } = require('./sistemaDoTeste');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const novaPasta = (nome) => fs.mkdtempSync(path.join(HOME, `${nome}-`));
const URL = 'http://127.0.0.1:8765/entrar?c=abc';
const jeitos = async (c, o) => (await janela.jeitos(c, o)).map((j) => ({ ...j, args: j.args(URL) }));

// ---------------------------------------------------------------------------
// A janela
// ---------------------------------------------------------------------------

test('janela: o navegador padrão da pessoa vem antes; o Firefox não tem janela própria, e fica o primeiro dos outros', async () => {
  const abrir = async (padrao, tem = true) => {
    const { c, linhas } = sistemaFalso('linux', { env: { DISPLAY: ':9' }, tem, responder: (p) => (p.arquivo === 'xdg-settings' ? padrao : '') });
    return { nomes: await jeitos(c), linhas };
  };
  const brave = await abrir('brave-browser.desktop\n');
  assert.deepEqual(brave.nomes.map((j) => j.nome), ['Brave', 'Google Chrome', 'Microsoft Edge', 'Chromium', 'Vivaldi']);
  assert.deepEqual(brave.nomes[0], { nome: 'Brave', arquivo: '/usr/bin/brave-browser', args: [`--app=${URL}`], argv0: 'brave-browser' });
  assert.equal((await abrir('firefox.desktop')).nomes[0].nome, 'Google Chrome');
  assert.deepEqual((await abrir('firefox.desktop', ['xdg-settings', 'chromium'])).nomes.map((j) => [j.nome, j.arquivo]), [['Chromium', '/usr/bin/chromium']]);
  assert.deepEqual((await abrir('firefox.desktop', ['xdg-settings'])).nomes, []);
  const caixa = await abrir('com.google.Chrome.desktop', ['xdg-settings', 'flatpak']);
  assert.deepEqual(caixa.nomes, [{ nome: 'o navegador do Flatpak', arquivo: '/usr/bin/flatpak', args: ['run', 'com.google.Chrome', `--app=${URL}`] }]);
  // o Chrome e o Edge instalados pelo sistema usam este mesmo nome: com o Flatpak ao lado, sem conhecê-lo, vai o do sistema
  const doSistema = sistemaFalso('linux', { tem: ['xdg-settings', 'flatpak', 'google-chrome'], responder: (p) => (p.arquivo === 'xdg-settings' ? 'com.google.Chrome.desktop' : p.linha === 'flatpak info com.google.Chrome' ? { codigo: 1, erro: 'error: com.google.Chrome/*unspecified*/*unspecified* not installed' } : '') });
  assert.deepEqual((await jeitos(doSistema.c)).map((j) => j.nome), ['Google Chrome']);
  assert.deepEqual((await abrir('org.outro.Programa.desktop', ['xdg-settings', 'flatpak'])).nomes, [], 'um programa do Flatpak que não é navegador conhecido não é aberto');
  // sem o xdg-settings (ou se ele não sabe), pergunta ao xdg-mime
  const { c } = sistemaFalso('linux', { responder: (p) => (p.arquivo === 'xdg-mime' ? 'microsoft-edge.desktop' : { codigo: 1 }) });
  assert.equal(await janela.padrao(c), 'microsoft-edge.desktop');
});

test('janela no Windows: só nas pastas oficiais dos programas; o padrão, pelo registro', async () => {
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\Zé\\AppData\\Local' };
  const existe = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Users\\Zé\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'];
  const achar = (nome, pastas) => pastas.map((d) => path.win32.join(d, nome)).find((p) => existe.includes(p)) || (nome === 'brave.exe' ? 'D:\\baixados\\brave.exe' : null);
  const responder = (p) => { assert.deepEqual([p.arquivo, p.args.slice(0, 1), p.args.slice(-2)], ['reg.exe', ['query'], ['/v', 'ProgId']]); return '\r\nHKEY_CURRENT_USER\\Software\\...\\UserChoice\r\n    ProgId    REG_SZ    MSEdgeHTM\r\n\r\n'; };
  const { c } = sistemaFalso('win32', { env, responder });
  assert.deepEqual(await jeitos(c, { achar }), [
    { nome: 'Microsoft Edge', arquivo: existe[0], args: [`--app=${URL}`] },
    { nome: 'Google Chrome', arquivo: existe[1], args: [`--app=${URL}`] },
  ], 'o Brave achado fora das pastas oficiais não entra');
  assert.deepEqual(await jeitos(sistemaFalso('win32', { env: {}, responder }).c, { achar }), [], 'sem as pastas do sistema, nenhum');
});

/** Um endereço novo para cada tentativa, como o site dá. `chegou(n)`: a página do n-ésimo já abriu? null: o site não sabe dizer. */
function enderecos(chegou = null) {
  let n = 0;
  return async () => { const eu = n += 1; return { url: `${URL}${eu}`, chegou: chegou && (async () => chegou(eu)) }; };
}

test('janela no Mac: pelo "open", nos aplicativos do sistema ou nos da pessoa; na primeira vez ele demora, e só um navegador abre', async () => {
  const { c, linhas, feitos } = sistemaFalso('darwin', { responder: (p) => (p.arquivo === 'osascript' ? 'com.google.Chrome\n' : '') });
  const existe = (p) => p === '/Users/ze/Applications/Google Chrome.app' || p === '/Applications/Microsoft Edge.app';
  const o = { existe, casa: '/Users/ze' };
  const lista = await jeitos(c, o);
  assert.deepEqual(lista.map((j) => j.nome), ['Google Chrome', 'Microsoft Edge']);
  assert.deepEqual(lista[0].args, ['-na', '/Users/ze/Applications/Google Chrome.app', '--args', `--app=${URL}`]);
  assert.deepEqual(await janela.abrirJanela(c, enderecos(), o), { janela: 'Google Chrome' });
  const abriu = () => linhas().filter((l) => l.startsWith('open -na ')).map((l) => /\/([^/]+)\.app/.exec(l)[1]);
  assert.deepEqual(abriu(), ['Google Chrome']);
  // o Mac confere o aplicativo inteiro na primeira vez: o "open" estoura o prazo dele, mas a página chega
  const { rodar } = c;
  c.rodar = async (p, x) => { const r = await rodar(p, x); return p.arquivo === 'open' ? { ok: false, motivo: 'prazo', saida: '', erro: 'o "open" não respondeu' } : r; };
  feitos.length = 0;
  let olhadas = 0;
  assert.deepEqual(await janela.abrirJanela(c, enderecos(() => (olhadas += 1) > 4), o), { janela: 'Google Chrome' });
  assert.deepEqual(abriu(), ['Google Chrome'], 'nenhum outro navegador');
  c.rodar = async (p, x) => (p.arquivo === 'open' && p.args[1].includes('Google') ? { ok: false, motivo: 'falhou', saida: '', erro: 'LSOpenURLsWithRole() failed' } : rodar(p, x));
  assert.deepEqual(await janela.abrirJanela(c, enderecos((n) => n === 2), o), { janela: 'Microsoft Edge' }, 'o Chrome não abriu mesmo');
  c.rodar = rodar;
  // o Safari não tem janela sem abas por comando: a página abre nele, numa aba
  const abertos = [];
  assert.deepEqual(await janela.abrirJanela(c, enderecos(), { ...o, existe: () => false, abrir: async (u) => { abertos.push(u); return true; } }), { aba: true });
  assert.deepEqual(abertos, [`${URL}1`]);
});

test('abrir a janela: só vale quando a página chega; se um navegador falha, ou trava calado, vai o próximo, com um endereço novo', async () => {
  const { c } = sistemaFalso('linux', { env: { DISPLAY: ':9' }, tem: ['google-chrome', 'chromium'] });
  const chamados = [];
  const spawnFn = (saida) => (arquivo, args, o) => {
    chamados.push({ arquivo, args, detached: o.detached, stdio: o.stdio, windowsHide: o.windowsHide });
    const f = Object.assign(new EventEmitter(), { unref() {} });
    setImmediate(() => saida(arquivo, f));
    return f;
  };
  const chamou = () => chamados.splice(0).map((x) => [path.basename(x.arquivo), ...x.args]);
  const DOIS = [['google-chrome', `--app=${URL}1`], ['chromium', `--app=${URL}2`]];
  const doChrome = (f1) => spawnFn((arquivo, f) => { if (arquivo.endsWith('chrome')) f1(f); });

  // um site que não sabe dizer se a página chegou: basta o navegador não sair logo com erro
  assert.deepEqual(await janela.abrirJanela(c, enderecos(), { esperaMs: 60, spawnFn: doChrome((f) => f.emit('exit', 1)) }), { janela: 'Chromium' }, 'o que segue vivo abriu');
  for (const x of chamados) assert.deepEqual([x.detached, x.stdio, x.windowsHide], [true, 'ignore', undefined], 'solto, e sem esconder a janela');
  assert.deepEqual(chamou(), DOIS);
  assert.deepEqual(await janela.abrirJanela(c, enderecos(), { esperaMs: 5000, spawnFn: spawnFn((_, f) => f.emit('exit', 0)) }), { janela: 'Google Chrome' }, 'já aberto: ele recebe o pedido e sai com 0');
  chamou();

  // o site conta: a página abriu
  const sempre = () => true;
  assert.deepEqual(await janela.abrirJanela(c, enderecos(sempre), { spawnFn: spawnFn(() => {}) }), { janela: 'Google Chrome' });
  assert.deepEqual(await janela.abrirJanela(c, enderecos(sempre), { spawnFn: spawnFn((_, f) => f.emit('exit', 1)) }), { janela: 'Google Chrome' }, 'saiu com erro, mas a página abriu');
  chamou();
  const soNoSegundo = (n) => n === 2;
  assert.deepEqual(await janela.abrirJanela(c, enderecos(soNoSegundo), { prazoMs: 250, spawnFn: spawnFn(() => {}) }), { janela: 'Chromium' }, 'o Chrome travou calado: nem saiu, nem abriu a página');
  assert.deepEqual(chamou(), DOIS);
  const antes = Date.now();
  assert.deepEqual(await janela.abrirJanela(c, enderecos(soNoSegundo), { prazoMs: 20000, esperaMs: 60, spawnFn: doChrome((f) => setTimeout(() => f.emit('exit', 1), 300)) }), { janela: 'Chromium' }, 'o Chrome caiu depois de um tempo');
  assert.ok(Date.now() - antes < 5000, 'sem esperar o prazo inteiro');
  assert.deepEqual(chamou(), DOIS);
  let chegando = 0;
  assert.deepEqual(await janela.abrirJanela(c, enderecos(() => (chegando += 1) > 3), { spawnFn: spawnFn((_, f) => f.emit('exit', 0)) }), { janela: 'Google Chrome' }, 'entregou ao que já estava aberto, e a página chegou logo depois');
  chamou();

  const nenhum = { esperaMs: 60, spawnFn: spawnFn((_, f) => f.emit('error', new Error('x'))) };
  const abertos = [];
  assert.deepEqual(await janela.abrirJanela(c, enderecos(() => false), { ...nenhum, abrir: async (u) => { abertos.push(u); return true; } }), { aba: true });
  assert.deepEqual(abertos, [`${URL}3`]);
  assert.equal(await janela.abrirJanela(c, enderecos(), { ...nenhum, abrir: async () => false }), null);
  assert.equal(janela.soltar(c, { arquivo: 'x', args: [] }, { spawnFn: () => { throw new Error('EACCES'); } }).falhou, true);
});

// ---------------------------------------------------------------------------
// Ligar e desligar
// ---------------------------------------------------------------------------

test('app: a pasta e o PATH anotados ao criar os ícones; o site do ícone acha os mesmos programas do terminal', () => {
  const [a, b, sumiu] = [novaPasta('bin-a'), novaPasta('bin-b'), path.join(HOME, 'nao-existe')];
  const env = { PATH: [a, 'relativa', sumiu, b].join(path.delimiter) };
  app.anotar({ env, pasta: path.join(HOME, 'Meus projetos') });
  const { APP_DIR, PROTECTED_DIRS } = require('../src/config');
  conferirModo(path.join(APP_DIR, 'app.json'), 0o600);
  assert.ok(PROTECTED_DIRS.includes(APP_DIR), 'uma pasta plantada no PATH trocaria os programas que a IA chama: o modelo não grava ali');
  assert.ok(require('../src/tools/protectedPaths').isProtected(path.join(APP_DIR, 'app.json')));
  assert.deepEqual(app.anotado(), { path: [a, sumiu, b].join(path.delimiter), pasta: path.join(HOME, 'Meus projetos'), aoLigar: '' }, 'uma pasta relativa nunca');
  const deAgora = novaPasta('bin-c');
  const r = app.ambiente({ env: { PATH: [b, deAgora].join(path.delimiter), OUTRA: '1' } });
  assert.deepEqual([r.PATH, r.OUTRA, r.GEMINI_CODE_APP], [[a, b, deAgora].join(path.delimiter), '1', '1']);
  if (WINDOWS) assert.deepEqual(Object.keys(app.ambiente({ env: { Path: deAgora } })).filter((k) => /^path$/i.test(k)), ['Path'], 'um PATH só');
  // criar os ícones de novo sem --pasta não esquece a pasta escolhida
  app.anotar({ env });
  assert.equal(app.anotado().pasta, path.join(HOME, 'Meus projetos'));
  const NADA = { path: '', pasta: '', aoLigar: '' };
  fs.writeFileSync(path.join(APP_DIR, 'app.json'), '{"path":["x"],"pasta":7,"aoLigar":"a\\u0000b"}');
  assert.deepEqual(app.anotado(), NADA);
  fs.writeFileSync(path.join(APP_DIR, 'app.json'), 'estragado');
  assert.deepEqual(app.anotado(), NADA);
  fs.rmSync(path.join(APP_DIR, 'app.json'));
  assert.deepEqual(app.anotado(), NADA);
});

test('app: a pasta de trabalho é criada; nunca uma do próprio gemini-code, nem um arquivo', () => {
  const p = app.prepararPasta(path.join(HOME, 'nova', 'dentro'));
  assert.ok(fs.statSync(p).isDirectory());
  assert.equal(app.prepararPasta(p), p, 'já existe: serve');
  assert.throws(() => app.prepararPasta(CASA), /é do próprio Gemini Code/);
  assert.throws(() => app.prepararPasta(path.join(CASA, 'conversas')), /é do próprio Gemini Code/);
  fs.writeFileSync(path.join(HOME, 'arquivo'), '');
  assert.throws(() => app.prepararPasta(path.join(HOME, 'arquivo')), /não é uma pasta/);
});

test('ligar o site: o motivo de não ter ligado chega; um processo que não responde é encerrado', async () => {
  const com = (agir) => {
    const visto = {};
    const spawnFn = (arquivo, args, o) => {
      Object.assign(visto, { arquivo, args, o });
      const f = Object.assign(new EventEmitter(), { pid: 999999999, connected: true, disconnect() { this.connected = false; visto.soltou = true; }, unref() { visto.unref = true; }, kill() { visto.matou = true; } });
      setImmediate(() => agir(f));
      return f;
    };
    return { visto, spawnFn };
  };
  const ligar = (x, o = {}) => app.ligarSite({ pasta: HOME, env: { A: '1' }, spawnFn: x.spawnFn, ...o }).then(() => 'ligou', (e) => e.message);
  const bom = com((f) => f.emit('message', { ligou: true }));
  assert.equal(await ligar(bom), 'ligou');
  assert.deepEqual([bom.visto.arquivo, bom.visto.args, bom.visto.o.cwd, bom.visto.o.detached, bom.visto.o.windowsHide, bom.visto.o.env], [process.execPath, [app.BIN, 'site', '--sem-terminal'], HOME, true, true, { A: '1' }]);
  assert.ok(bom.visto.soltou && bom.visto.unref, 'ele segue sem nós');
  assert.equal(await ligar(com((f) => f.emit('message', { erro: 'a chave está trancada' }))), 'a chave está trancada');
  assert.match(await ligar(com((f) => f.emit('exit', 7))), /não ligou \(código 7\).*gemini-code site --abrir/);
  assert.match(await ligar(com((f) => f.emit('error', Object.assign(new Error('x'), { code: 'ENOENT' })))), /não consegui ligar o Gemini Code \(ENOENT\)/);
  const mudo = com(() => {});
  assert.match(await ligar(mudo, { prazoMs: 60 }), /não ligou em 0 segundos/);
  assert.ok(mudo.visto.matou);
});

test('app abrir: com o site ligado só abre a janela; senão liga antes, na pasta da pessoa; sem navegador, não deixa nada ligado', async () => {
  const feito = [];
  const c = computadorFalso().c;
  const site = { porta: 1, token: 'a'.repeat(24), pid: 999999999, pasta: '', semTerminal: true };
  const montar = ({ ligadoAntes, abriu = { janela: 'Google Chrome' } }) => {
    let ligado = ligadoAntes;
    feito.length = 0;
    return {
      ligado: async () => (ligado ? site : null),
      ligarSite: async ({ pasta }) => { feito.push(['ligar', pasta]); ligado = true; },
      enderecoParaAbrir: async ({ porta, token, pagina }) => `http://127.0.0.1:${porta}${pagina}?${token.length}`,
      trazer: async () => false,
      abrirJanela: async (_c, endereco) => { const { url, chegou } = await endereco(); assert.equal(chegou, null, 'este endereço não é de uso único'); feito.push(['janela', url]); return abriu; },
    };
  };
  assert.deepEqual(await app.abrirApp({ pagina: '/design', c, deps: montar({ ligadoAntes: true }) }), { ligou: false, janela: 'Google Chrome' });
  assert.deepEqual(feito, [['janela', 'http://127.0.0.1:1/design?24']]);
  assert.deepEqual(await app.abrirApp({ c, deps: { ...montar({ ligadoAntes: true }), trazer: async (_c, a, pagina) => a === site && pagina === '/chat' } }), { ligou: false, trouxe: true });
  assert.deepEqual(feito, [], 'já aberta: nenhuma janela nova');
  assert.deepEqual(await app.abrirApp({ c, deps: montar({ ligadoAntes: false }) }), { ligou: true, janela: 'Google Chrome' });
  assert.deepEqual(feito, [['ligar', path.join(HOME, 'GeminiCode')], ['janela', 'http://127.0.0.1:1/chat?24']]);
  assert.ok(fs.statSync(path.join(HOME, 'GeminiCode')).isDirectory());
  app.anotar({ env: { PATH: '' }, pasta: path.join(HOME, 'escolhida') });
  await app.abrirApp({ c, deps: montar({ ligadoAntes: false }) });
  assert.deepEqual(feito[0], ['ligar', path.join(HOME, 'escolhida')]);
  await assert.rejects(app.abrirApp({ c, deps: { ...montar({ ligadoAntes: false }), ligarSite: async () => {} } }), /ligou, mas não respondeu/);
  await assert.rejects(app.abrirApp({ c, deps: montar({ ligadoAntes: false, abriu: null }) }), /não consegui abrir o navegador. Instale o Chrome/);
  assert.equal(await app.desligarApp({ deps: { ligado: async () => null } }), false);
  await assert.rejects(app.desligarApp({ deps: { ligado: async () => site } }), /não respondeu/);
});

test('clicar de novo no ícone: a janela já aberta vem para a frente; a de outra página, ou de outro programa, não', async (t) => {
  let aberta = true;
  const pedidos = [];
  const servidor = require('http').createServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', () => { pedidos.push([req.url, req.headers.authorization, JSON.parse(corpo)]); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ aberta })); });
  });
  await new Promise((ok) => { servidor.listen(0, '127.0.0.1', ok); });
  t.after(() => servidor.close());
  const a = { porta: servidor.address().port, token: 'k'.repeat(24) };
  const janelas = [
    { id: 1, titulo: 'notas — Gemini Code', app: 'kate', pid: 1 }, { id: 2, titulo: 'Gemini Code — chat - Google Chrome', app: 'chrome', pid: 2 },
    { id: 3, titulo: 'Ideias para a festa — Gemini Code', app: 'chrome', pid: 3 }, { id: 4, titulo: '24:59 · Foco — Modo de estudo', app: 'msedge', pid: 4 }, { id: 5, titulo: 'Gemini Code — Tuim (bichinho)', app: 'Brave-browser', pid: 5 },
  ];
  for (const sistema of ['linux', 'windows']) {
    const { c, feitos } = computadorFalso({ sistema, janelas });
    const trazer = (pagina) => app.trazer(c, a, pagina);
    assert.deepEqual([await trazer('/chat'), await trazer('/estudo'), await trazer('/bichinho'), await trazer('/design')], [true, true, true, false]);
    assert.deepEqual(feitos, [['focar', 3], ['focar', 4], ['focar', 5]], sistema);
  }
  assert.deepEqual(pedidos[0], ['/api/aberta', `Bearer ${a.token}`, { pagina: '/chat' }]);
  // no Mac, olhar as janelas pede uma permissão ao sistema: nem pergunta
  const mac = computadorFalso({ sistema: 'mac', janelas });
  assert.equal(await app.trazer(mac.c, a, '/chat'), false);
  // o site diz que a página não está aberta: nem olha as janelas
  aberta = false;
  const semOlhar = computadorFalso({ lado: { janelas: async () => assert.fail('não era para olhar') } });
  assert.equal(await app.trazer(semOlhar.c, a, '/chat'), false);
  aberta = true;
  const semJanelas = computadorFalso({ lado: { janelas: async () => { throw new Error('no Wayland, o sistema não deixa'); } } });
  assert.equal(await app.trazer(semJanelas.c, a, '/chat'), false, 'abre mais uma');
  for (const p of PAGINAS) assert.equal(app.tituloServe(p, /<title>(.*)<\/title>/.exec(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', p === '/' ? 'index.html' : `${p.slice(1)}.html`), 'utf8'))[1]), true, p);
});

test('app abrir e desligar de verdade: o segundo processo liga, abre e desliga; sem navegador nenhum, ele não fica ligado', async (t) => {
  const { siteAnotado } = require('../src/siteComando');
  const c = computadorFalso().c;
  t.after(() => { const a = siteAnotado(); if (a && a.semTerminal) try { process.kill(a.pid); } catch { /* já saiu */ } });
  const abertos = [];
  const abrirJanela = async (_c, endereco) => {
    const { url, chegou } = await endereco();
    abertos.push(url);
    assert.equal(await chegou(), false);
    assert.equal((await fetch(url, { redirect: 'manual' })).status, 302);
    assert.equal(await chegou(), true, 'o site conta que a página abriu');
    return { janela: 'x' };
  };
  const r = await app.abrirApp({ c, deps: { abrirJanela } });
  assert.equal(r.ligou, true);
  assert.match(abertos[0], /^http:\/\/127\.0\.0\.1:\d+\/entrar\?c=[\w-]{32}$/);
  assert.equal((await app.abrirApp({ c, deps: { abrirJanela: async () => ({ janela: 'x' }) } })).ligou, false, 'o segundo clique usa o mesmo');
  const { pid } = siteAnotado();
  assert.equal(await app.desligarApp(), true);
  assert.throws(() => process.kill(pid, 0));
  assert.equal(siteAnotado(), null);
  assert.equal(await app.desligarApp(), false, 'já desligado');
  await assert.rejects(app.abrirApp({ c, deps: { abrirJanela: async () => null } }), /não consegui abrir o navegador/);
  assert.equal(siteAnotado(), null, 'ligou só para abrir, e não abriu: desligou');
});

// ---------------------------------------------------------------------------
// Os ícones
// ---------------------------------------------------------------------------

/** O que o sistema entende de uma linha Exec: as regras da especificação dos .desktop, ao contrário. */
function lerExec(texto) {
  const cru = /^Exec=(.*)$/m.exec(texto)[1].replace(/\\(.)/g, (_, x) => ({ s: ' ', n: '\n', t: '\t', r: '\r' })[x] || x);
  const args = [];
  for (const [, aspas, solto] of cru.matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)) args.push((aspas !== undefined ? aspas.replace(/\\(["`$\\])/g, '$1') : solto).replace(/%%/g, '%'));
  return args;
}

test('ícone do Linux: a linha de comando chega igual ao programa, com qualquer caminho', () => {
  const base = { icone: '/i.png', sessao: 'x11' };
  for (const bin of ['/opt/gemini/bin/gemini-code.js', '/home/zé/meus programas/bin/x.js', '/a "b" `c` $HOME \\d/100% bom/x.js', "/com'aspas; rm -rf ~/x.js", '/a\\\\b/x.js', '/%f %U/x.js']) {
    const texto = atalhos.textoDoDesktop(ATALHOS[1], { ...base, node: '/usr/bin/node', bin });
    assert.deepEqual(lerExec(texto), ['/usr/bin/node', bin, 'app', 'abrir', '/design', '--icone'], bin);
    assert.equal(texto.split('\n').filter((l) => l.startsWith('Exec=')).length, 1);
  }
  assert.throws(() => atalhos.textoDoDesktop(ATALHOS[0], { ...base, node: '/usr/bin/node', bin: '/a\nExec=ruim/x.js' }), /quebra de linha/);
  const principal = atalhos.textoDoDesktop(ATALHOS[0], { ...base, node: '/n', bin: '/b.js', acoes: ATALHOS.slice(1) });
  assert.match(principal, /^StartupWMClass=127\.0\.0\.1__entrar$/m);
  assert.match(principal, /^Actions=gemini-code-design;gemini-code-voz;/m);
  const acoes = /^Actions=(.*)$/m.exec(principal)[1].split(';').filter(Boolean);
  assert.equal(acoes.length, ATALHOS.length - 1);
  for (const id of acoes) assert.ok(principal.includes(`\n[Desktop Action ${id}]\nName=`), id);
  assert.match(atalhos.textoDoDesktop(ATALHOS[1], { ...base, node: '/n', bin: '/b.js', sessao: 'wayland' }), /^StartupWMClass=chrome-127\.0\.0\.1__entrar_design-Default$/m);
});

const linux = (casa, env = {}, o = {}) => sistemaFalso('linux', { env: { DISPLAY: ':9', ...env }, tem: ['gio'], ...o });
const NO = '/usr/bin/node';

test('ícones no Linux: no menu e na área de trabalho da pessoa; um arquivo dela com o mesmo nome fica como está; tirar só os nossos', async () => {
  const casa = novaPasta('linux');
  fs.mkdirSync(path.join(casa, '.config'));
  fs.writeFileSync(path.join(casa, '.config', 'user-dirs.dirs'), '# x\nXDG_DOWNLOAD_DIR="$HOME/Downloads"\nXDG_DESKTOP_DIR="$HOME/Área de trabalho"\n');
  const mesa = path.join(casa, 'Área de trabalho');
  fs.mkdirSync(mesa);
  const menu = path.join(casa, '.local', 'share', 'applications');
  fs.mkdirSync(menu, { recursive: true });
  fs.writeFileSync(path.join(menu, 'gemini-code-design.desktop'), '[Desktop Entry]\nName=meu\n');
  fs.writeFileSync(path.join(menu, 'outro.desktop'), 'x');
  const { c, feitos } = linux(casa);
  const r = await atalhos.criar(c, ATALHOS.slice(0, 3), { casa, node: NO, bin: '/b.js', acoes: ATALHOS.slice(1) });
  assert.deepEqual(r.feitos.map((x) => [x.nome, x.onde, path.basename(x.arquivo)]), [['Gemini Code', 'menu', 'gemini-code.desktop'], ['Gemini Code', 'mesa', 'gemini-code.desktop'], ['Gemini Voz', 'menu', 'gemini-code-voz.desktop']]);
  assert.deepEqual(r.pulados, [path.join(menu, 'gemini-code-design.desktop')]);
  assert.equal(fs.readFileSync(path.join(menu, 'gemini-code-design.desktop'), 'utf8'), '[Desktop Entry]\nName=meu\n');
  conferirModo(path.join(mesa, 'gemini-code.desktop'), 0o755);
  const texto = fs.readFileSync(path.join(mesa, 'gemini-code.desktop'), 'utf8');
  assert.deepEqual(lerExec(texto), [NO, '/b.js', 'app', 'abrir', '/chat', '--icone']);
  const png = fs.readFileSync(/^Icon=(.*)$/m.exec(texto)[1]);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  // o GNOME e o XFCE só abrem o da área de trabalho depois de marcado como confiável
  assert.deepEqual(feitos.map((p) => p.arquivo.replace(/^.*[\\/]/, '')), ['gio', 'gio']);
  assert.deepEqual(feitos[0].args, ['set', path.join(mesa, 'gemini-code.desktop'), 'metadata::trusted', 'true']);
  assert.equal(feitos[1].args.at(-1), require('crypto').createHash('sha256').update(texto).digest('hex'));
  assert.deepEqual(fs.readdirSync(menu).sort(), ['gemini-code-design.desktop', 'gemini-code-voz.desktop', 'gemini-code.desktop', 'outro.desktop'], 'nenhum arquivo provisório sobrou');

  // de novo: troca os nossos; e um link com esse nome é trocado, nunca seguido
  const alvo = path.join(casa, 'alvo');
  fs.writeFileSync(alvo, 'intacto');
  if (!WINDOWS) { fs.rmSync(path.join(menu, 'gemini-code-voz.desktop')); fs.symlinkSync(alvo, path.join(menu, 'gemini-code-voz.desktop')); }
  const deNovo = await atalhos.criar(c, ATALHOS.slice(0, 3), { casa, node: '/novo/node', bin: '/b.js', mesa: false });
  assert.equal(fs.readFileSync(alvo, 'utf8'), 'intacto');
  assert.ok(deNovo.feitos.some((x) => x.nome === 'Gemini Code') && !deNovo.feitos.some((x) => x.onde === 'mesa'));
  assert.equal(lerExec(fs.readFileSync(path.join(menu, 'gemini-code.desktop'), 'utf8'))[0], '/novo/node');

  const tirados = await atalhos.remover(c, { casa });
  assert.ok(tirados.includes(path.join(menu, 'gemini-code.desktop')) && tirados.includes(path.join(mesa, 'gemini-code.desktop')));
  assert.ok(fs.existsSync(path.join(menu, 'gemini-code-design.desktop')) && fs.existsSync(path.join(menu, 'outro.desktop')), 'os da pessoa ficam');
  assert.ok(!fs.existsSync(path.join(menu, 'gemini-code.desktop')));
  assert.deepEqual(await atalhos.remover(c, { casa }), []);
});

test('a área de trabalho no Linux: a pasta que a pessoa usa; se for a própria conta, ou não existir, nenhuma', () => {
  const casa = novaPasta('mesa');
  const mesa = (texto, env = {}) => {
    fs.mkdirSync(path.join(casa, '.config'), { recursive: true });
    if (texto === null) fs.rmSync(path.join(casa, '.config', 'user-dirs.dirs'), { force: true }); else fs.writeFileSync(path.join(casa, '.config', 'user-dirs.dirs'), texto);
    return atalhos.mesaDoLinux({ env, casa });
  };
  assert.equal(mesa(null), null, 'sem a pasta');
  fs.mkdirSync(path.join(casa, 'Desktop'));
  assert.equal(mesa(null), path.join(casa, 'Desktop'));
  assert.equal(mesa('XDG_DESKTOP_DIR="$HOME/"\n'), null, 'a área de trabalho desligada aponta para a própria conta');
  assert.equal(mesa('#XDG_DESKTOP_DIR="$HOME/nada"\n'), path.join(casa, 'Desktop'), 'uma linha comentada não vale');
  if (!WINDOWS) { // lá uma pasta não pode ter aspas no nome
    fs.mkdirSync(path.join(casa, 'a"b'));
    assert.equal(mesa('XDG_DESKTOP_DIR="$HOME/a\\"b"\n'), path.join(casa, 'a"b'));
  }
  const outra = novaPasta('config');
  fs.writeFileSync(path.join(outra, 'user-dirs.dirs'), `XDG_DESKTOP_DIR="${casa.replace(/\\/g, '\\\\')}"\n`);
  assert.equal(atalhos.mesaDoLinux({ env: { XDG_CONFIG_HOME: outra }, casa }), null);
});

test('ícone do Mac: um aplicativo que abre o Gemini Code direto; tirar apaga só o que pusemos', async () => {
  const casa = novaPasta('mac');
  const { c } = sistemaFalso('darwin', { env: {} });
  const bin = path.join(casa, "pasta d'água", 'bin.js');
  const minha = path.join(casa, 'Applications', 'Gemini Design.app', 'Contents');
  fs.mkdirSync(minha, { recursive: true });
  fs.writeFileSync(path.join(minha, 'Info.plist'), '<plist>da pessoa</plist>');
  const r = await atalhos.criar(c, ATALHOS.slice(0, 3), { casa, node: '/opt/homebrew/opt/node/bin/node', bin });
  assert.deepEqual(r.feitos.map((x) => path.basename(x.arquivo)), ['Gemini Code.app', 'Gemini Voz.app']);
  assert.deepEqual(r.pulados, [path.dirname(minha)]);
  const dentro = path.join(casa, 'Applications', 'Gemini Code.app', 'Contents');
  const plist = fs.readFileSync(path.join(dentro, 'Info.plist'), 'utf8');
  assert.match(plist, /<key>CFBundleExecutable<\/key>\n {2}<string>gemini-code<\/string>/);
  assert.match(plist, /<key>CFBundleIdentifier<\/key>\n {2}<string>br\.geminicode\.gemini-code<\/string>/);
  assert.match(plist, /NSMicrophoneUsageDescription/);
  const programa = path.join(dentro, 'MacOS', 'gemini-code');
  conferirModo(programa, 0o755);
  assert.ok(fs.readFileSync(programa, 'utf8').includes(`'app' 'abrir' '/chat' '--icone'`));
  assert.equal(fs.readFileSync(path.join(dentro, 'Resources', 'icone.icns')).subarray(0, 4).toString(), 'icns');
  // a pessoa guardou algo dentro: a pasta fica, com só o que é dela
  fs.writeFileSync(path.join(dentro, 'Resources', 'nota.txt'), 'minha');
  const tirados = await atalhos.remover(c, { casa });
  assert.deepEqual(tirados.map((x) => path.basename(x)).sort(), ['Gemini Code.app', 'Gemini Voz.app']);
  assert.deepEqual(fs.readdirSync(dentro), ['Resources']);
  assert.deepEqual(fs.readdirSync(path.join(dentro, 'Resources')), ['nota.txt']);
  assert.ok(!fs.existsSync(path.join(casa, 'Applications', 'Gemini Voz.app')));
  assert.equal(fs.readFileSync(path.join(minha, 'Info.plist'), 'utf8'), '<plist>da pessoa</plist>');
  // um aplicativo nosso com uma pasta faltando (a pessoa mexeu) também sai
  await atalhos.criar(c, ATALHOS.slice(2, 3), { casa, node: '/n', bin });
  fs.rmSync(path.join(casa, 'Applications', 'Gemini Voz.app', 'Contents', 'MacOS'), { recursive: true });
  assert.equal((await atalhos.remover(c, { casa })).length, 1);
});

test('o programa dentro do ícone do Mac: acha o Node, passa a página, e diz quando o Gemini Code mudou de lugar', () => {
  const casa = novaPasta('programa');
  const { spawnSync } = require('child_process');
  const no = path.join(casa, "um node'zinho");
  const bin = path.join(casa, 'com espaço $x', 'bin.js');
  fs.mkdirSync(path.dirname(bin));
  fs.writeFileSync(bin, '');
  fs.writeFileSync(no, '#!/bin/sh\nfor a in "$@"; do echo "[$a]"; done\n', { mode: 0o755 });
  const rodar = (node) => {
    const [, texto] = atalhos.arquivosDoMac(ATALHOS[1], { node, bin, icone: Buffer.alloc(0) })[1];
    const arq = path.join(casa, 'programa');
    fs.writeFileSync(arq, texto.replace('/usr/bin/osascript', path.join(casa, 'avisar').replace(/ /g, '\\ ')), { mode: 0o755 });
    return spawnSync('/bin/sh', [arq], { encoding: 'utf8', env: { PATH: casa } });
  };
  fs.writeFileSync(path.join(casa, 'avisar'), '#!/bin/sh\necho "AVISO $2"\n', { mode: 0o755 });
  assert.equal(rodar(no).stdout, `[${bin}]\n[app]\n[abrir]\n[/design]\n[--icone]\n`);
  // o Node de antes sumiu: vale o que estiver no PATH
  fs.writeFileSync(path.join(casa, 'node'), '#!/bin/sh\necho "outro $1"\n', { mode: 0o755 });
  assert.equal(rodar('/sumiu/node').stdout, `outro ${bin}\n`);
  fs.rmSync(bin);
  assert.match(rodar(no).stdout, /^AVISO display alert "O Gemini Code não está mais onde estava"/);
});

test('ícones no Windows: um atalho para o Node com os argumentos, no Menu Iniciar e na área de trabalho', async () => {
  const pedidos = [];
  const { c } = sistemaFalso('win32', {
    responder: (p) => {
      const d = JSON.parse(p.entrada);
      pedidos.push({ d, script: p.script });
      if (d.pastas) return JSON.stringify(['C:\\menu\\Gemini Code.lnk']);
      return JSON.stringify(d.atalhos.flatMap((a) => a.pastas.map((pasta) => ({ nome: a.nome, pasta, arquivo: `C:\\${pasta}\\${a.nome}.lnk`, feito: a.nome !== 'Gemini Design' }))));
    },
  });
  const r = await atalhos.criar(c, ATALHOS.slice(0, 2), { casa: 'C:\\Users\\Zé', node: 'C:\\Program Files\\nodejs\\node.exe', bin: 'C:\\Users\\Zé\\gemini code\\bin\\gemini-code.js' });
  const { d, script } = pedidos[0];
  assert.equal(d.node, 'C:\\Program Files\\nodejs\\node.exe');
  assert.deepEqual(d.atalhos.map((a) => [a.nome, a.args, a.pastas]), [
    ['Gemini Code', '"C:\\Users\\Zé\\gemini code\\bin\\gemini-code.js" app abrir /chat --icone', ['Programs', 'DesktopDirectory']],
    ['Gemini Design', '"C:\\Users\\Zé\\gemini code\\bin\\gemini-code.js" app abrir /design --icone', ['Programs']],
  ]);
  for (const a of d.atalhos) {
    assert.ok(a.texto.endsWith(d.marca) && a.texto.length < 260, 'a descrição do atalho leva a marca');
    assert.equal(fs.readFileSync(a.icone).readUInt16LE(2), 1, 'um .ico');
  }
  assert.ok(!script.includes('Zé') && !script.includes('Program Files'), 'nenhum caminho dentro do script: vão pela entrada');
  assert.deepEqual(r.feitos.map((x) => [x.nome, x.onde]), [['Gemini Code', 'menu'], ['Gemini Code', 'mesa']]);
  assert.deepEqual(r.pulados, ['C:\\Programs\\Gemini Design.lnk']);
  assert.deepEqual(await atalhos.remover(c), ['C:\\menu\\Gemini Code.lnk']);
  assert.deepEqual([pedidos[1].d.pastas, pedidos[1].d.tirar, pedidos[1].d.marca], [['Programs', 'DesktopDirectory'], true, d.marca]);
  // outro uso dos atalhos (o "ligar junto com o computador") tem a marca dele: um nunca tira o do outro
  await atalhos.acharLnk(c, ['Startup'], { marca: 'outra marca' });
  assert.deepEqual([pedidos[2].d.tirar, pedidos[2].d.marca], [false, ' (outra marca)']);
});

test('o caminho do Node no ícone continua valendo depois de atualizar o Node', () => {
  const n = (execPath, existe = () => true, real = (p) => p) => atalhos.caminhoDoNode({ execPath, existe, real });
  assert.equal(n('/opt/homebrew/Cellar/node/24.11.0/bin/node'), '/opt/homebrew/opt/node/bin/node');
  assert.equal(n('/usr/local/Cellar/node@22/22.1.0_1/bin/node'), '/usr/local/opt/node@22/bin/node');
  assert.equal(n('/snap/node/9876/bin/node'), '/snap/node/current/bin/node');
  assert.equal(n('/opt/homebrew/Cellar/node/24.11.0/bin/node', () => false), '/opt/homebrew/Cellar/node/24.11.0/bin/node', 'só se existir');
  assert.equal(n('/run/user/1000/fnm_multishells/12_34/bin/node', () => true, () => '/home/ze/.local/share/fnm/node-versions/v24/installation/bin/node'), '/home/ze/.local/share/fnm/node-versions/v24/installation/bin/node');
  assert.equal(n('/run/user/1000/fnm_multishells/12_34/bin/node', () => true, () => { throw new Error('x'); }), '/run/user/1000/fnm_multishells/12_34/bin/node');
  for (const igual of ['/usr/bin/node', 'C:\\Program Files\\nodejs\\node.exe', '/home/ze/.nvm/versions/node/v24.1.0/bin/node']) assert.equal(n(igual), igual);
});

test('os desenhos: o .ico do Windows e o .icns do Mac têm todos os tamanhos, com as cores certas', () => {
  const ico = icones.icoDe('xadrez');
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 5]);
  const lados = [];
  for (let i = 0; i < 5; i++) {
    const e = 6 + 16 * i;
    const [l, bits, tam, onde] = [ico[e] || 256, ico.readUInt16LE(e + 6), ico.readUInt32LE(e + 8), ico.readUInt32LE(e + 12)];
    lados.push(l);
    assert.equal(bits, 32);
    const dados = ico.subarray(onde, onde + tam);
    assert.equal(dados.length, tam);
    if (l === 256) { assert.equal(dados.subarray(1, 4).toString(), 'PNG'); assert.equal(onde + tam, ico.length); continue; }
    assert.deepEqual([dados.readUInt32LE(0), dados.readInt32LE(4), dados.readInt32LE(8)], [40, l, l * 2]);
    const px = icones.desenharSimbolo('xadrez', l);
    for (const [x, y] of [[0, 0], [l >> 1, l >> 1], [l - 1, l - 1], [l >> 2, l >> 1]]) {
      const no = 40 + ((l - 1 - y) * l + x) * 4;
      const de = (y * l + x) * 4;
      assert.deepEqual([...dados.subarray(no, no + 4)], [px[de + 2], px[de + 1], px[de], px[de + 3]], `${l} px, ponto ${x},${y}`);
    }
  }
  assert.deepEqual(lados, [16, 24, 32, 48, 256]);

  const icns = icones.icnsDe('esfera');
  assert.equal(icns.subarray(0, 4).toString(), 'icns');
  assert.equal(icns.readUInt32BE(4), icns.length);
  const vistos = {};
  for (let i = 8; i < icns.length;) {
    const [codigo, tam] = [icns.subarray(i, i + 4).toString(), icns.readUInt32BE(i + 4)];
    const png = icns.subarray(i + 8, i + tam);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    vistos[codigo] = png.readUInt32BE(16);
    i += tam;
  }
  assert.deepEqual(vistos, { icp4: 16, ic11: 32, icp5: 32, ic12: 64, ic07: 128, ic13: 256, ic08: 256, ic14: 512, ic09: 512 });
});

// ---------------------------------------------------------------------------
// Os comandos
// ---------------------------------------------------------------------------

test('app atalho no computador: o que ele diz que fez, as opções, e o que não existe', async () => {
  const pedidos = [];
  const falsos = {
    criar: async (c, lista, o) => { pedidos.push({ nomes: lista.map((a) => a.nome), o }); return { feitos: lista.flatMap((a, i) => [{ nome: a.nome, onde: 'menu', arquivo: 'm' }, ...(i === 0 && o.mesa ? [{ nome: a.nome, onde: 'mesa', arquivo: 'd' }] : [])]), pulados: [] }; },
    remover: async () => ['a', 'b'],
  };
  const rodar = async (args, sistema = 'linux', atalhosFalsos = falsos) => { const r = await executar(args, { termux: false, home: HOME, c: computadorFalso({ sistema }).c, atalhos: atalhosFalsos }); return { codigo: r.codigo, texto: r.linhas.map((l) => l.texto).join('\n'), nivel: r.linhas[0].nivel }; };
  const um = await rodar(['atalho']);
  assert.equal(um.codigo, 0);
  assert.match(um.texto, /^Ícone pronto: Gemini Code, no menu de programas e na área de trabalho\./);
  assert.deepEqual([pedidos[0].nomes, pedidos[0].o.mesa, pedidos[0].o.pasta, pedidos[0].o.casa, pedidos[0].o.acoes.length], [['Gemini Code'], true, undefined, HOME, ATALHOS.length - 1]);
  assert.match((await rodar(['atalho', '--sem-mesa'], 'windows')).texto, /, no Menu Iniciar\.\n[\s\S]*Fixar na barra de tarefas/);
  assert.match((await rodar(['atalho', '--todos'], 'mac')).texto, /^Ícones prontos: Gemini Code, Gemini Design, .*, no Launchpad \(e no Spotlight\) e/);
  assert.equal(pedidos.at(-1).nomes.length, ATALHOS.length);
  await rodar(['atalho', '--pasta', path.join(HOME, 'minha pasta')]);
  assert.equal(pedidos.at(-1).o.pasta, path.join(HOME, 'minha pasta'));
  assert.match((await rodar(['atalho', 'remover'])).texto, /^Tirei os 2 ícones do Gemini Code\. Suas conversas e arquivos ficaram/);
  assert.match((await rodar(['atalho', 'remover'], 'linux', { ...falsos, remover: async () => [] })).texto, /Não havia nenhum ícone/);
  const antes = pedidos.length;
  for (const [args, motivo] of [[['atalho', '--todas'], /não conheço a opção "--todas"/], [['atalho', '--pasta'], /--pasta precisa/], [['atalho', '--pasta', '--todos'], /--pasta precisa/], [['atalho', 'apaga'], /não conheço "apaga"/], [['atalho', '--pasta', CASA], /do próprio Gemini Code/]]) {
    const r = await rodar(args);
    assert.equal(r.codigo, 1, args.join(' '));
    assert.match(r.texto, motivo);
  }
  assert.equal(pedidos.length, antes, 'nada foi criado com um pedido errado');
  const pulado = await rodar(['atalho'], 'linux', { ...falsos, criar: async () => ({ feitos: [], pulados: ['/x/gemini-code.desktop'] }) });
  assert.deepEqual([pulado.codigo, pulado.nivel], [1, 'aviso']);
});

test('app abrir: a página pelo nome; pelo ícone, um erro vira notificação, porque não há terminal', async () => {
  for (const [n, p] of [[undefined, '/chat'], ['', '/chat'], ['conversa', '/chat'], ['/chat', '/chat'], ['voz', '/'], ['Design', '/design'], ['/estudo', '/estudo'], ['minha-voz', '/minha-voz'], ['nada', null], ['__proto__', null], ['/../x', null]]) assert.equal(paginaDe(n), p, String(n));
  for (const a of ATALHOS) assert.ok(PAGINAS.includes(a.pagina), a.nome);
  const pedidos = [];
  const abre = { abrirApp: async (o) => { pedidos.push([o.pagina, o.pasta]); return { janela: 'Brave' }; } };
  const falha = { abrirApp: async () => { throw new Error('a chave está trancada'); } };
  const { c, feitos } = computadorFalso();
  const rodar = async (args, appFalso) => { const r = await executar(args, { termux: false, home: HOME, c, app: appFalso }); return [r.codigo, r.linhas[0].texto]; };
  assert.deepEqual(await rodar(['abrir', 'design', '--icone'], abre), [0, 'Gemini Code aberto numa janela do Brave.']);
  assert.deepEqual(await rodar(['abrir', '--pasta', '/x'], { abrirApp: async (o) => { pedidos.push([o.pagina, o.pasta]); return { aba: true }; } }), [0, 'Gemini Code aberto no navegador.']);
  assert.deepEqual(await rodar(['abrir'], { abrirApp: async () => ({ ligou: false, trouxe: true }) }), [0, 'O Gemini Code já estava aberto: a janela dele veio para a frente.']);
  assert.deepEqual(pedidos, [['/design', undefined], ['/chat', '/x']]);
  assert.deepEqual(feitos, []);
  assert.deepEqual(await rodar(['abrir'], falha), [1, 'Erro: a chave está trancada']);
  assert.deepEqual(feitos, [], 'no terminal, o erro já aparece nele');
  assert.deepEqual(await rodar(['abrir', '/chat', '--icone'], falha), [1, 'Erro: a chave está trancada']);
  assert.deepEqual(feitos, [['notificar', 'Gemini Code', 'Não abriu: a chave está trancada']]);
  assert.match((await rodar(['abrir', 'nada'], abre))[1], /não conheço a página "nada"\. As páginas: voz, chat, design/);
  assert.match((await rodar(['abrir', 'chat', 'design'], abre))[1], /não conheço a página "chat design"/);
  assert.deepEqual(await rodar(['desligar'], { desligarApp: async () => true }), [0, 'Gemini Code desligado. Para abrir de novo, use o ícone.']);
  assert.deepEqual(await rodar(['desligar'], { desligarApp: async () => { throw new Error('há uma resposta em andamento.'); } }), [1, 'Erro: há uma resposta em andamento.']);
  const noCelular = await executar(['abrir'], { termux: true, home: HOME });
  assert.match(noCelular.linhas[0].texto, /no celular, abra com: gemini-code site --abrir/);
});

test('atualizar com o Gemini Code aberto pelo ícone: ele é desligado, para abrir já na versão nova', () => {
  const { linhasDoResultado } = require('../src/atualizar');
  const r = { ok: true, mudou: true, antes: '0.1.0', depois: '0.2.0', ramo: 'main', novidades: [], avisos: [] };
  const texto = (o) => linhasDoResultado(r, o).map((l) => l.texto).join('\n');
  assert.match(texto(), /Se o site estiver aberto, feche \(Ctrl\+C\)/);
  assert.match(texto({ doIcone: '' }), /estava aberto pelo ícone, e eu desliguei: abra de novo por ele/);
  assert.match(texto({ doIcone: 'há uma resposta em andamento' }), /continua na versão antiga \(há uma resposta em andamento\).*gemini-code app desligar/);
  assert.doesNotMatch(texto(), /routines/);
  assert.match(texto({ servico: true }), /Os lembretes e as automações ainda rodam na versão antiga. Para trocar: gemini-code routines reiniciar/);
});

test('no Mac, quem precisa da permissão é quem abriu o gemini-code: o Terminal, ou o próprio ícone', () => {
  const { quemLigar } = require('../src/pc/comum');
  const antes = process.env.GEMINI_CODE_APP;
  delete process.env.GEMINI_CODE_APP;
  assert.match(quemLigar(), /^o Terminal \(ou o programa/);
  process.env.GEMINI_CODE_APP = '1';
  try { assert.match(quemLigar(), /^o Gemini Code/); } finally { if (antes === undefined) delete process.env.GEMINI_CODE_APP; else process.env.GEMINI_CODE_APP = antes; }
});
