'use strict';
// v0.53.0: um site só — a troca de aliado pela página (/api/aliado), o comando "site" com a lista de aliados de
// verdade, e a página num Chromium de verdade: o seletor de aliado, o microfone (ditar e a resposta falada), o
// "Ouvir" e o vai e volta entre o chat e o modo voz com a mesma conversa. v0.53.2: o pedido de verdade do microfone
// (cada recusa com o seu caminho) e ouvir pelo Termux:API (/api/ouvir) quando o navegador não deixa.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-siteunico-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const site = require('../src/site/servidor');

const TOKEN = 'token-de-teste-site-unico-1234567890';
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const fechar = [];
test.afterEach(async () => { while (fechar.length) await fechar.pop()(); });
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const chaves = { estado: () => ({ configurada: true, precisa: false, protegida: false }), validar: async () => true, salvar: () => {} };

async function subir(opcoes = {}) {
  const s = site.criarServidorSite({ token: TOKEN, pasta: HOME, chaves, ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  fechar.push(() => new Promise((r) => { s.servidor.closeAllConnections?.(); s.servidor.close(r); }));
  return { ...s, porta: s.servidor.address().port };
}
function pedir(porta, caminho, obj, { token = TOKEN } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, method: 'POST', path: caminho, headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', authorization: `Bearer ${token}` } }, (res) => {
      let corpo = '';
      res.on('data', (d) => { corpo += d; });
      res.on('end', () => resolve({ status: res.statusCode, corpo, tipo: res.headers['content-type'] }));
    });
    req.on('error', reject);
    req.end(JSON.stringify(obj));
  });
}
const json = (r) => JSON.parse(r.corpo);

/** Um "conversar" falso por aliado: responde dizendo quem respondeu, e guarda o pedido. */
function conversarFalso(nome, pedidos, { segurar } = {}) {
  return async (texto, o) => {
    pedidos.push({ nome, texto });
    if (segurar) await segurar;
    const resposta = nome ? `Treino montado para: ${texto}` : `Geral: ${texto}`;
    o.onText(resposta);
    return { texto: resposta, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: resposta }] }] };
  };
}
const RLO = String.fromCodePoint(0x202e);
function aliadosFalsos(pedidos, extra = {}) {
  return {
    listar: () => [{ nome: 'treinador', descricao: `treinos e ${RLO}táticas` }, { nome: 'central', descricao: 'x'.repeat(400) }, { nome: '' }, null],
    abrir: (nome) => {
      if (nome === 'central' && extra.centralQuebra) throw new Error(`definição ilegível${RLO}`);
      return { nome, conversar: conversarFalso(nome, pedidos, extra), sugestoes: nome ? ['Monta o treino de amanhã', 'Planeja a semana'] : null };
    },
  };
}

test('troca de aliado: a lista vai limpa na página, a troca começa uma conversa nova e a próxima mensagem vai para o novo', async () => {
  const pedidos = [];
  const s = await subir({ conversar: conversarFalso(null, pedidos), aliados: aliadosFalsos(pedidos) });
  let h = json(await pedir(s.porta, '/api/historico', {}));
  assert.equal(h.aliado, null);
  assert.deepEqual(h.aliados.map((a) => a.nome), ['treinador', 'central'], 'sem nome vazio nem entrada quebrada');
  assert.equal(h.aliados[0].descricao, 'treinos e táticas', 'sem caractere que inverte o texto');
  assert.equal(h.aliados[1].descricao.length, 140);
  await pedir(s.porta, '/api/conversa', { texto: 'oi' });
  assert.equal(json(await pedir(s.porta, '/api/historico', {})).mensagens.length, 2);

  const r = await pedir(s.porta, '/api/aliado', { nome: 'treinador' });
  assert.equal(r.status, 200);
  assert.deepEqual(json(r), { ok: true, aliado: 'treinador', sugestoes: ['Monta o treino de amanhã', 'Planeja a semana'] });
  h = json(await pedir(s.porta, '/api/historico', {}));
  assert.equal(h.aliado, 'treinador');
  assert.deepEqual(h.mensagens, [], 'a conversa de um não vai para o outro');
  assert.deepEqual(h.sugestoes, ['Monta o treino de amanhã', 'Planeja a semana']);
  await pedir(s.porta, '/api/conversa', { texto: 'monta o treino' });
  assert.deepEqual(pedidos.map((p) => p.nome), [null, 'treinador'], 'a mensagem foi para o aliado novo');

  // de volta ao geral (null ou ""): sem sugestões do aliado
  assert.deepEqual(json(await pedir(s.porta, '/api/aliado', { nome: '' })), { ok: true, aliado: null, sugestoes: [] });
  assert.equal(json(await pedir(s.porta, '/api/historico', {})).sugestoes, undefined);
});

test('troca de aliado: só um que existe, nunca no meio de uma resposta, e um aliado quebrado não troca nada', async () => {
  const pedidos = [];
  let soltar;
  const segurar = new Promise((r) => { soltar = r; });
  const s = await subir({ conversar: conversarFalso(null, pedidos, { segurar }), aliados: aliadosFalsos(pedidos, { centralQuebra: true }) });
  assert.equal((await pedir(s.porta, '/api/aliado', { nome: 'naoexiste' })).status, 404);
  assert.equal((await pedir(s.porta, '/api/aliado', { nome: 123 })).status, 400);
  assert.equal((await pedir(s.porta, '/api/aliado', { nome: 'x'.repeat(81) })).status, 400);
  const quebrado = await pedir(s.porta, '/api/aliado', { nome: 'central' });
  assert.equal(quebrado.status, 400);
  assert.match(json(quebrado).erro, /definição ilegível/);
  assert.ok(!json(quebrado).erro.includes(RLO));
  assert.equal(json(await pedir(s.porta, '/api/historico', {})).aliado, null, 'continua com quem estava');
  // no meio de uma resposta, não
  const conversa = pedir(s.porta, '/api/conversa', { texto: 'demora' });
  while (!pedidos.length) await dormir(10);
  const ocupado = await pedir(s.porta, '/api/aliado', { nome: 'treinador' });
  assert.equal(ocupado.status, 409);
  soltar();
  await conversa;
  assert.equal((await pedir(s.porta, '/api/aliado', { nome: 'treinador' })).status, 200);
  // sem a chave da sessão, nada
  assert.equal((await pedir(s.porta, '/api/aliado', { nome: null }, { token: 'outra-chave-errada-123456' })).status, 401);
});

test('sem a troca ligada (servidor antigo, testes): /api/aliado responde que não existe e o histórico não lista aliados', async () => {
  const s = await subir({ conversar: conversarFalso(null, []), aliado: 'treinador' });
  assert.equal((await pedir(s.porta, '/api/aliado', { nome: null })).status, 404);
  const h = json(await pedir(s.porta, '/api/historico', {}));
  assert.equal(h.aliados, undefined);
  assert.equal(h.aliado, 'treinador');
});

test('o comando "site" de verdade: um link só, os aliados do usuário na página e a troca para o treinador', { timeout: 60000 }, async (t) => {
  const store = require('../src/personalAgents').createPersonalAgentStore({ dir: path.join(HOME, '.gemini-code', 'aliados') });
  await require('../src/futebolCommands').executar(['aliado'], { aliados: store });
  const proj = fs.mkdtempSync(path.join(HOME, 'proj-'));
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'bin', 'gemini-code.js'), 'site', '--porta', '0'], {
    cwd: proj, env: { ...process.env, HOME, USERPROFILE: HOME, NO_COLOR: '1', FORCE_COLOR: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } });
  let saida = '';
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stderr.on('data', (d) => { saida += d; });
  const fim = Date.now() + 30000;
  const link = () => /http:\/\/127\.0\.0\.1:(\d+)\/chat#t=([A-Za-z0-9_-]+)/.exec(saida);
  // o link sai numa linha e o resto da explicação nas seguintes (podem chegar em pedaços separados): espera as duas
  while (!(link() && /Direto na esfera:/.test(saida)) && Date.now() < fim) await dormir(100);
  const m = link();
  assert.ok(m, `o site subiu: ${saida}`);
  assert.match(saida, /Site do Gemini Code/);
  assert.match(saida, /Modo voz/);
  assert.match(saida, /Direto na esfera: http:\/\/127\.0\.0\.1:\d+\/#t=/);
  const [, porta, token] = m;
  const h = json(await pedir(Number(porta), '/api/historico', {}, { token }));
  assert.deepEqual(h.aliados.map((a) => a.nome), ['treinador']);
  assert.match(h.aliados[0].descricao, /treinador de futebol/);
  const r = json(await pedir(Number(porta), '/api/aliado', { nome: 'treinador' }, { token }));
  assert.equal(r.aliado, 'treinador');
  assert.deepEqual(r.sugestoes, require('../src/futebol').INICIADORES.slice(0, 4));
  // v0.100.0: quem responde no topo do chat relê o modelo do aliado aberto, como cada mensagem relê o aliado: um "aliados
  // editar --modelo" com o site aberto vale na hora (v0.107.0: a janela "Quem responde", /api/modelos/estado)
  const estado = async () => json(await pedir(Number(porta), '/api/modelos/estado', {}, { token }));
  let e = await estado();
  assert.equal(e.aliado, undefined, 'o treinador não tem modelo próprio');
  assert.equal(e.normal.rotulo, 'Modelo local', 'sem chave nenhuma');
  store.atualizar('treinador', { model: 'gemini-3.6-pro' });
  e = await estado();
  assert.deepEqual(e.aliado, { nome: 'treinador', modelo: 'o Gemini (gemini-3.6-pro)' });
});

// ---------------------------------------------------------------------------
// A página de verdade num Chromium
// ---------------------------------------------------------------------------
const { Navegador, acharNavegador } = require('../src/navegador');
const pular = acharNavegador() ? false : 'nenhum Chrome/Chromium instalado';

// O reconhecimento e a síntese de voz do Chrome precisam de microfone, alto-falante e internet: no teste, falsos que
// ditam uma frase e guardam o que seria falado (no mundo da própria página, antes dos scripts dela). v0.53.2: o pedido
// padrão do microfone (getUserMedia) também é falso — __erroGum = [nome, mensagem] faz o navegador recusar.
const FALSOS_DE_VOZ = `
window.__falas = []; window.__canceladas = 0; window.__iniciados = 0; window.__gum = 0; window.__soltos = 0;
window.SpeechRecognition = class {
  start() {
    window.__iniciados++;
    setTimeout(() => {
      if (window.__erroDoMic) { this.onerror && this.onerror({ error: window.__erroDoMic }); this.onend && this.onend(); return; }
      this.onstart && this.onstart();
      const r = [{ transcript: 'monta o treino de amanhã' }]; r.isFinal = true;
      this.onresult && this.onresult({ resultIndex: 0, results: [r] });
      setTimeout(() => this.onend && this.onend(), 40);
    }, 40);
  }
  stop() {} abort() {}
};
if (window.speechSynthesis) {
  window.speechSynthesis.speak = (u) => { window.__falas.push(u.text); setTimeout(() => u.dispatchEvent(new Event('end')), 300); };
  window.speechSynthesis.cancel = () => { window.__canceladas++; };
}
if (navigator.permissions && navigator.permissions.query) {
  const consultar = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = (d) => (d && d.name === 'microphone' && window.__permissaoMic ? Promise.resolve({ state: window.__permissaoMic }) : consultar(d));
}
if (navigator.mediaDevices) {
  navigator.mediaDevices.getUserMedia = () => {
    window.__gum++;
    if (window.__erroGum) return Promise.reject(new DOMException(window.__erroGum[1], window.__erroGum[0]));
    return Promise.resolve({ getTracks: () => [{ stop() { window.__soltos++; } }] });
  };
}`;

test('mensagens do microfone: cada erro com o seu caminho; "service-not-allowed" não manda permitir o microfone', () => {
  const vm = require('vm');
  const ctx = { window: {}, URL, TextDecoder, setTimeout, clearTimeout };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'comum.js'), 'utf8'), ctx);
  const G = ctx.window.GeminiSite;
  const m = G.mensagemDeErroDeVoz;
  assert.match(m('not-allowed').texto, /Permissões › Microfone › Permitir/);
  assert.match(m('not-allowed').texto, /Configurações do Android › Apps › Chrome/, 'e o caso do Chrome sem a permissão do Android');
  // v0.53.2: quando o ícone do endereço diz que o site "não tem permissões", o bloqueio é do Chrome inteiro
  assert.match(m('not-allowed', { site: '127.0.0.1:8765' }).texto, /Configurações do site › Microfone/);
  assert.match(m('not-allowed', { site: '127.0.0.1:8765' }).texto, /tire 127\.0\.0\.1:8765 dos bloqueados/);
  assert.match(m('not-allowed').texto, /este site/, 'sem location (fora do navegador), não quebra');
  assert.match(m('mic-sistema').titulo, /Android não deu o microfone ao Chrome/);
  assert.match(m('mic-fechado').texto, /toque no microfone de novo/);
  assert.match(m('reconhecedor-recusou').texto, /Apps › Google › Permissões › Microfone/);
  assert.match(m('service-not-allowed').texto, /^Não é o microfone/);
  assert.doesNotMatch(m('service-not-allowed').texto, /Permitir/);
  assert.match(m('audio-capture').texto, /outro app/);
  assert.equal(m('no-speech').grave, false, '"não ouvi nada" não é um alarme');
  assert.equal(m('aborted'), null, 'nós mesmos paramos: nada a dizer');
  assert.match(m('bad-grammar').texto, /\(bad-grammar\)/);
  assert.equal(G.podeFalar(), false, 'sem a síntese, não quebra');
  // v0.107.0: no computador, o caminho é o do sistema dele, sem Android nem Termux
  const noPc = (userAgent) => { const c = { window: {}, URL, TextDecoder, setTimeout, clearTimeout, navigator: { userAgent } }; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'comum.js'), 'utf8'), c); return c.window.GeminiSite; };
  const windows = noPc('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0');
  const mac = noPc('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15');
  for (const c of ['not-allowed', 'mic-sistema', 'mic-fechado', 'mic-ausente', 'reconhecedor-recusou', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported', 'no-speech']) {
    for (const g of [windows, mac]) assert.doesNotMatch(JSON.stringify(g.mensagemDeErroDeVoz(c)), /Android|Termux/, c);
  }
  assert.match(windows.mensagemDeErroDeVoz('mic-sistema').texto, /em Configurações do Windows › Privacidade e segurança › Microfone/);
  assert.match(mac.mensagemDeErroDeVoz('not-allowed', { site: '127.0.0.1:8765' }).texto, /para 127\.0\.0\.1:8765\..*em Ajustes do Sistema › Privacidade e Segurança › Microfone/);
  assert.match(windows.SEM_SERVIDOR, /o terminal com o site foi fechado/);
  const celular = noPc('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36');
  assert.match(celular.SEM_SERVIDOR, /o Termux com o site foi fechado/);
  assert.equal(celular.mensagemDeErroDeVoz('mic-sistema').texto, m('mic-sistema').texto);
  // o motivo que o getUserMedia dá vira o caminho certo
  const erro = (name, message) => ({ name, message });
  assert.equal(G.codigoDoErroDeMicrofone(erro('NotAllowedError', 'Permission denied')), 'not-allowed');
  assert.equal(G.codigoDoErroDeMicrofone(erro('NotAllowedError', 'Permission denied by system')), 'mic-sistema');
  assert.equal(G.codigoDoErroDeMicrofone(erro('NotAllowedError', 'Permission dismissed')), 'mic-fechado');
  assert.equal(G.codigoDoErroDeMicrofone(erro('NotFoundError', 'Requested device not found')), 'mic-ausente');
  assert.equal(G.codigoDoErroDeMicrofone(erro('NotReadableError', 'Could not start audio source')), 'audio-capture');
  assert.equal(G.codigoDoErroDeMicrofone(null), 'not-allowed');
  // o Termux só entra quando é o navegador que não deixa (não para "sem internet" nem "não ouvi nada")
  for (const c of ['not-allowed', 'service-not-allowed', 'audio-capture', 'mic-sistema', 'reconhecedor-recusou']) assert.equal(G.navegadorRecusou(c), true, c);
  for (const c of ['network', 'no-speech', 'aborted', 'mic-fechado']) assert.equal(G.navegadorRecusou(c), false, c);
});

test('navegador real: o microfone é pedido de verdade, e cada recusa aparece na tela com o seu caminho', { skip: pular, timeout: 120000 }, async (t) => {
  const s = await subir({ conversar: conversarFalso(null, []), aliados: aliadosFalsos([]), ouvirNoAparelho: null });
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const pagina = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  const alerta = () => pagina("[...document.querySelectorAll('.msg-alerta')].map((n) => n.textContent).join(' | ')");
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: FALSOS_DE_VOZ });
  await nav.enviar('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' });
  await nav.abrir(s.endereco('/chat'));
  assert.ok(await nav.esperarTexto('Como posso ajudar?', 10000));
  // v0.53.1 parava quando a consulta dizia "bloqueado", sem nem pedir: agora pede (é isso que faz o Chrome perguntar,
  // ou mostrar o microfone bloqueado no endereço) e mostra o motivo que o navegador deu
  await pagina("window.__permissaoMic = 'denied'; window.__erroGum = ['NotAllowedError', 'Permission denied']; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Microfone bloqueado', 10000), 'o aviso aparece na conversa');
  assert.equal(await pagina('window.__gum'), 1, 'pediu o microfone mesmo com a consulta dizendo "bloqueado"');
  assert.equal(await pagina('window.__iniciados'), 0, 'recusado o microfone, nem tenta o reconhecimento');
  let a = await alerta();
  assert.match(a, /Configurações do site › Microfone/, 'o caminho do Chrome inteiro');
  assert.match(a, new RegExp(`tire 127\\.0\\.0\\.1:${s.porta} dos bloqueados`), 'com o endereço deste site');
  assert.match(a, /detalhe: NotAllowedError: Permission denied; permissão do site: bloqueada/, 'o motivo exato');
  // o Android não deu o microfone ao Chrome
  await pagina("window.__permissaoMic = 'prompt'; window.__erroGum = ['NotAllowedError', 'Permission denied by system']; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('O Android não deu o microfone ao Chrome', 10000));
  assert.equal(await pagina("document.querySelectorAll('.msg-alerta').length"), 1, 'o aviso novo entra no lugar do anterior');
  // o pedido fechou sem resposta
  await pagina("window.__erroGum = ['NotAllowedError', 'Permission dismissed']; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('O pedido do microfone fechou', 10000));
  // o site tem o microfone, mas o reconhecedor do Android recusa: não é o site
  await pagina("window.__erroGum = null; window.__erroDoMic = 'not-allowed'; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('O reconhecimento de voz recusou', 10000));
  assert.equal(await pagina('window.__soltos'), 1, 'o microfone pedido foi solto na hora (o reconhecimento precisa dele livre)');
  assert.match(await alerta(), /Apps › Google › Permissões › Microfone/);
  await pagina("window.__erroDoMic = 'service-not-allowed'; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Reconhecimento de voz indisponível', 10000));
  // já liberado: nem pede de novo
  const pedidos = await pagina('window.__gum');
  await pagina("window.__permissaoMic = 'granted'; window.__erroDoMic = 'no-speech'; document.getElementById('btn-mic').click()");
  // "não ouvi nada" é só um lembrete na bandeja, não um alarme na conversa
  assert.ok(await nav.esperarTexto('fale perto dele', 10000));
  assert.equal(await pagina('window.__gum'), pedidos, 'com a permissão já liberada, não pede de novo');
  assert.equal(await pagina("document.querySelectorAll('.msg-alerta').length"), 0, 'o aviso grave anterior saiu quando tentou de novo');
  // sem o Termux no servidor, o microfone não fica preso no "pelo Termux"
  assert.equal(await pagina("sessionStorage.getItem('gc-mic-aparelho')"), null);
  // a página de voz usa as mesmas mensagens e também pede o microfone
  await nav.eEsperar(() => pagina("document.getElementById('btn-modo-voz').click()"));
  await pagina("window.__permissaoMic = 'prompt'; window.__erroGum = ['NotAllowedError', 'Permission denied by system']; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Apps › Chrome › Permissões › Microfone', 10000), 'na esfera também');
  await pagina("window.__erroGum = null; window.__erroDoMic = 'service-not-allowed'; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Não é o microfone', 10000));
  // v0.107.0: no computador, o caminho é o do navegador e do sistema dele
  await nav.enviar('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' });
  await nav.abrir(`http://127.0.0.1:${s.porta}/chat`);
  assert.ok(await nav.esperarTexto('Como posso ajudar?', 10000));
  await pagina("window.__permissaoMic = 'denied'; window.__erroGum = ['NotAllowedError', 'Permission denied']; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Microfone bloqueado', 10000));
  a = await alerta();
  assert.match(a, new RegExp(`tire 127\\.0\\.0\\.1:${s.porta} dos bloqueados\\. Confira também em Configurações do Windows › Privacidade e segurança › Microfone\\.`));
  assert.doesNotMatch(a, /Android/);
  await pagina("window.__erroGum = ['NotAllowedError', 'Permission denied by system']; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('O sistema não deu o microfone ao navegador', 10000));
});

test('navegador real: trocar de aliado no topo, ditar pelo microfone (a resposta vem falada), "Ouvir", e ir e voltar do modo voz', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [];
  const s = await subir({ conversar: conversarFalso(null, pedidos), aliados: aliadosFalsos(pedidos) });
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const pagina = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  const esperar = async (expr, ms = 10000) => {
    const ate = Date.now() + ms;
    while (Date.now() < ate) { try { if (await pagina(expr)) return true; } catch { /* trocando de página */ } await dormir(100); }
    return false;
  };
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: FALSOS_DE_VOZ });
  await nav.abrir(s.endereco('/chat'));
  assert.ok(await nav.esperarTexto('Como posso ajudar?', 10000));
  // o seletor de aliado no topo
  assert.ok(await esperar("!document.getElementById('aliado-caixa').hidden"), 'o seletor apareceu');
  assert.deepEqual(await pagina("[...document.querySelectorAll('#sel-aliado option')].map((o) => o.textContent)"), ['Agente geral', 'treinador', 'central']);
  await pagina("(() => { const s = document.getElementById('sel-aliado'); s.value = 'treinador'; s.dispatchEvent(new Event('change')); })()");
  assert.ok(await nav.esperarTexto('Monta o treino de amanhã', 10000), 'as sugestões do treinador');
  assert.equal(await pagina("document.getElementById('sel-aliado').value"), 'treinador');
  // o microfone: dita, manda sozinho, e a resposta vem falada
  assert.equal(await pagina("document.getElementById('btn-mic').hidden"), false, 'com reconhecimento de voz, o microfone aparece');
  await pagina("document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Treino montado para: monta o treino de amanhã', 10000));
  assert.deepEqual(pedidos, [{ nome: 'treinador', texto: 'monta o treino de amanhã' }]);
  assert.ok(await esperar("window.__falas.join(' ').includes('Treino montado para')"), 'a resposta foi falada');
  // "Ouvir": a fala automática usou o mesmo botão; quando ela acaba, ele solta. Tocar fala de novo; tocar de novo para.
  assert.ok(await esperar("document.querySelector('.acao-ouvir') && document.querySelector('.acao-ouvir').getAttribute('aria-pressed') === 'false'"), 'a fala automática terminou');
  await pagina("document.querySelector('.acao-ouvir').click()");
  assert.equal(await pagina("document.querySelector('.acao-ouvir').getAttribute('aria-pressed')"), 'true');
  assert.equal(await pagina("document.querySelector('.acao-ouvir').textContent"), 'Parar de ouvir');
  assert.equal(await pagina('window.__falas.length'), 2);
  const canceladas = await pagina('window.__canceladas');
  await pagina("document.querySelector('.acao-ouvir').click()");
  assert.equal(await pagina("document.querySelector('.acao-ouvir').getAttribute('aria-pressed')"), 'false', 'parou');
  assert.ok(await pagina('window.__canceladas') > canceladas, 'a fala foi cancelada de verdade');
  assert.equal(await pagina('window.__falas.length'), 2, 'parar não fala de novo');
  // o modo voz: a esfera, com a mesma conversa e o mesmo aliado
  await nav.eEsperar(() => pagina("document.getElementById('btn-modo-voz').click()"));
  assert.ok(await esperar("location.pathname === '/' && !!document.getElementById('orbe')"), 'abriu o modo voz');
  assert.ok(await nav.esperarTexto('aliado treinador', 10000), 'a esfera sabe com quem você fala');
  assert.ok(await esperar("document.getElementById('historico-lista').textContent.includes('Treino montado para')"), 'a mesma conversa');
  assert.equal(await pagina('location.hash'), '', 'a chave saiu da barra de endereço');
  // e de volta ao chat
  await nav.eEsperar(() => pagina("document.getElementById('btn-chat').click()"));
  assert.ok(await esperar("location.pathname === '/chat'"));
  assert.ok(await nav.esperarTexto('Treino montado para: monta o treino de amanhã', 10000), 'a conversa continua no chat');
  assert.equal(await pagina("document.getElementById('sel-aliado').value"), 'treinador');
});

// ---------------------------------------------------------------------------
// v0.53.2: o microfone do aparelho pelo Termux:API (/api/ouvir), quando o navegador não deixa
// ---------------------------------------------------------------------------
function ouvinteFalso({ disponivel = true, respostas = [] } = {}) {
  const f = { chamadas: 0, sinais: [], respostas };
  f.disponivel = () => (typeof disponivel === 'function' ? disponivel() : disponivel);
  f.ouvir = ({ signal } = {}) => {
    f.chamadas++;
    f.sinais.push(signal);
    const r = f.respostas.length ? f.respostas.shift() : '';
    if (typeof r === 'function') return r(signal);
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  };
  return f;
}
/** Fica "ouvindo" até alguém cancelar (a página fechar o pedido, o "Parar"). */
const ateCancelar = (signal) => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(Object.assign(new Error('cancelado'), { cancelado: true })), { once: true });
});

test('/api/ouvir: só o texto volta (limpo), um por vez, nunca no meio de uma resposta, e cancelar encerra o Termux', async () => {
  const pedidos = [];
  const linhas = [];
  let soltar;
  const segurar = new Promise((r) => { soltar = r; });
  const BEL = String.fromCodePoint(7);
  const f = ouvinteFalso({ respostas: [`  monta   o treino${RLO} de${BEL}amanhã\n `, 'x'.repeat(5000), ateCancelar, ateCancelar] });
  const s = await subir({ conversar: conversarFalso(null, pedidos, { segurar }), ouvirNoAparelho: f, log: (l) => linhas.push(String(l)) });
  assert.equal(json(await pedir(s.porta, '/api/historico', {})).ouvirNoAparelho, true);
  let r = await pedir(s.porta, '/api/ouvir', {});
  assert.equal(r.status, 200);
  assert.deepEqual(json(r), { texto: 'monta o treino de amanhã' }, 'sem controle nem caractere que inverte o texto');
  assert.ok(!linhas.join('\n').includes('monta o treino'), 'o que foi ouvido não vai para o log');
  assert.equal(json(await pedir(s.porta, '/api/ouvir', {})).texto.length, 4000);
  // um por vez
  const primeiro = pedir(s.porta, '/api/ouvir', {});
  while (f.chamadas < 3) await dormir(10);
  r = await pedir(s.porta, '/api/ouvir', {});
  assert.equal(r.status, 409);
  assert.match(json(r).erro, /já estou ouvindo/);
  // "Parar" encerra o microfone também
  assert.equal((await pedir(s.porta, '/api/parar', {})).status, 200);
  assert.equal(f.sinais[2].aborted, true);
  assert.deepEqual(json(await primeiro), { texto: '', cancelado: true });
  // a página fechou o pedido no meio (tocou de novo no microfone, recarregou): o Termux é encerrado
  const req = http.request({ host: '127.0.0.1', port: s.porta, method: 'POST', path: '/api/ouvir', headers: { host: `127.0.0.1:${s.porta}`, 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } });
  req.on('error', () => {});
  req.end('{}');
  while (f.chamadas < 4) await dormir(10);
  req.destroy();
  const ate = Date.now() + 5000;
  while (!f.sinais[3].aborted && Date.now() < ate) await dormir(10);
  assert.equal(f.sinais[3].aborted, true, 'fechar o pedido cancela');
  while (Date.now() < ate && (await pedir(s.porta, '/api/ouvir', {})).status === 409) await dormir(20); // terminou de limpar
  // no meio de uma resposta, não
  const conversa = pedir(s.porta, '/api/conversa', { texto: 'demora' });
  while (!pedidos.length) await dormir(10);
  const chamadas = f.chamadas;
  r = await pedir(s.porta, '/api/ouvir', {});
  assert.equal(r.status, 409);
  assert.match(json(r).erro, /espere a resposta terminar/);
  soltar();
  await conversa;
  // sem a chave da sessão, nada
  assert.equal((await pedir(s.porta, '/api/ouvir', {}, { token: 'outra-chave-errada-123456' })).status, 401);
  assert.equal(f.chamadas, chamadas, 'nem o 409 nem o 401 chegaram a ouvir');
});

test('/api/ouvir: a página desistiu antes de o servidor começar (tocou de novo): o microfone nem liga, e o próximo toque funciona', async () => {
  // v0.71.0: o "close" do pedido que fechou durante a conferência não volta a disparar; sem a volta pelo res.destroyed,
  // o Termux ficava ouvindo até o prazo, e o próximo toque dava "já estou ouvindo"
  let liberar;
  const porta = new Promise((r) => { liberar = r; });
  let conferiu = false;
  const f = ouvinteFalso({ disponivel: () => { conferiu = true; return porta.then(() => true); }, respostas: ['segundo toque'] });
  const s = await subir({ conversar: conversarFalso(null, []), ouvirNoAparelho: f });
  const req = http.request({ host: '127.0.0.1', port: s.porta, method: 'POST', path: '/api/ouvir', headers: { host: `127.0.0.1:${s.porta}`, 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } });
  req.on('error', () => {});
  req.end('{}');
  while (!conferiu) await dormir(10);
  req.destroy();
  // o servidor viu o pedido fechar (nenhuma conexão aberta) antes de a conferência terminar
  const conexoes = () => new Promise((ok) => s.servidor.getConnections((e, n) => ok(e ? -1 : n)));
  const ate = Date.now() + 5000;
  while ((await conexoes()) !== 0 && Date.now() < ate) await dormir(10);
  assert.equal(await conexoes(), 0);
  liberar();
  await dormir(50);
  assert.equal(f.chamadas, 0, 'o microfone do Termux nem ligou');
  const r = await pedir(s.porta, '/api/ouvir', {});
  assert.equal(r.status, 200, 'sem "já estou ouvindo"');
  assert.deepEqual(json(r), { texto: 'segundo toque' });
});

test('/api/ouvir: cada erro do Termux vira o caminho para resolver (sem detalhe interno); sem o Termux, a rota não existe', async () => {
  const f = ouvinteFalso({
    respostas: [
      Object.assign(new Error('Please grant'), { permissao: true }),
      Object.assign(new Error('o Termux:API não respondeu'), { prazo: true }),
      new Error('ENOENT /data/data/com.termux/files/segredo'),
    ],
  });
  const s = await subir({ conversar: conversarFalso(null, []), ouvirNoAparelho: f });
  let r = await pedir(s.porta, '/api/ouvir', {});
  assert.equal(r.status, 502);
  assert.equal(json(r).motivo, 'permissao');
  assert.match(json(r).erro, /toque em "Permitir"/);
  r = await pedir(s.porta, '/api/ouvir', {});
  assert.equal(json(r).motivo, 'prazo');
  assert.match(json(r).erro, /Termux:API está instalado/);
  r = await pedir(s.porta, '/api/ouvir', {});
  assert.equal(json(r).motivo, 'falhou');
  assert.ok(!json(r).erro.includes('segredo'), 'o erro interno não vai para a página');
  assert.match(json(r).erro, /pkg install termux-api/);
  // sem o Termux: o histórico diz que não tem e a rota responde 404 com o caminho
  const sem = await subir({ conversar: conversarFalso(null, []), ouvirNoAparelho: null });
  assert.equal(json(await pedir(sem.porta, '/api/historico', {})).ouvirNoAparelho, false);
  r = await pedir(sem.porta, '/api/ouvir', {});
  assert.equal(r.status, 404);
  assert.match(json(r).erro, /Termux:API/);
  // conferir se tem nunca derruba nada, e é conferido uma vez só
  let conferidas = 0;
  const quebra = await subir({ conversar: conversarFalso(null, []), ouvirNoAparelho: ouvinteFalso({ disponivel: () => { conferidas++; throw new Error('sem /proc'); } }) });
  assert.equal(json(await pedir(quebra.porta, '/api/historico', {})).ouvirNoAparelho, false);
  assert.equal((await pedir(quebra.porta, '/api/ouvir', {})).status, 404);
  assert.equal(conferidas, 1);
});

test('/api/ouvir no computador (v0.107.0): a página sabe quem transforma a fala em texto, quando pode falar e quando parou; o erro é o caminho para resolver', async () => {
  const falta = Object.assign(new Error('0x80070005 C:\\Users\\segredo'), { paraPessoa: 'o sistema não deixou usar o microfone.' });
  const f = ouvinteFalso({ respostas: ['que horas são?', falta, falta, ateCancelar] });
  const ouvirDeVerdade = f.ouvir;
  let abre = true;
  f.ouvir = async (o) => { if (abre) { o.aoAbrir(); await dormir(20); o.aoEntender(); } return ouvirDeVerdade(o); };
  f.doComputador = 'gemini';
  const s = await subir({ conversar: conversarFalso(null, []), ouvirNoAparelho: f });
  const h = json(await pedir(s.porta, '/api/historico', {}));
  assert.deepEqual([h.ouvirNoAparelho, h.ouvidoDoComputador], [true, 'gemini']);
  const linhas = (r) => r.corpo.trim().split('\n').map((l) => JSON.parse(l));
  let r = await pedir(s.porta, '/api/ouvir', { avisar: true });
  assert.equal(r.status, 200);
  assert.match(r.tipo, /^application\/x-ndjson/);
  assert.deepEqual(linhas(r), [{ aberto: true }, { entendendo: true }, { texto: 'que horas são?' }]);
  // o erro depois de aberto vem na última linha; antes, com o código de sempre
  r = await pedir(s.porta, '/api/ouvir', { avisar: true });
  assert.deepEqual(linhas(r).at(-1), { erro: 'o sistema não deixou usar o microfone.', motivo: 'falhou' });
  abre = false;
  r = await pedir(s.porta, '/api/ouvir', { avisar: true });
  assert.equal(r.status, 502);
  assert.deepEqual(json(r), { erro: 'o sistema não deixou usar o microfone.', motivo: 'falhou' });
  assert.ok(!r.corpo.includes('segredo'));
  // parar depois de aberto: a última linha diz que foi cancelado
  abre = true;
  const ouvindo = pedir(s.porta, '/api/ouvir', { avisar: true });
  while (f.chamadas < 4) await dormir(10);
  await pedir(s.porta, '/api/parar', {});
  assert.deepEqual(linhas(await ouvindo).at(-1), { texto: '', cancelado: true });
  // sem programa ou sem quem transcreva, o que falta (e a chave salva pelo site faz conferir de novo)
  let ok = false;
  const chaves = { estado: () => ({ configurada: ok, precisa: !ok }), validar: async () => true, salvar: () => { ok = true; } };
  const semChave = await subir({ conversar: conversarFalso(null, []), chaves, ouvirNoAparelho: { disponivel: () => ok, get doComputador() { return ok ? 'gemini' : ''; }, falta: 'para virar texto, a fala precisa da chave do Gemini', ouvir: async () => 'oi' } });
  assert.equal(json(await pedir(semChave.porta, '/api/historico', {})).ouvidoDoComputador, undefined);
  r = await pedir(semChave.porta, '/api/ouvir', {});
  assert.equal(r.status, 404);
  assert.match(json(r).erro, /precisa da chave do Gemini/);
  assert.equal((await pedir(semChave.porta, '/api/chave', { chave: 'AI' + 'za' + 'SyFicticio0123456789abcdefghijkl' })).status, 200);
  assert.deepEqual(json(await pedir(semChave.porta, '/api/ouvir', {})), { texto: 'oi' });
});

test('lerSaidaDoTermux: vale o último parcial; o pedido de permissão do Termux:API não vira texto', () => {
  assert.deepEqual(site.lerSaidaDoTermux('monta\nmonta o\r\nmonta o treino\n\n'), { texto: 'monta o treino', permissao: false });
  assert.deepEqual(site.lerSaidaDoTermux(''), { texto: '', permissao: false });
  assert.deepEqual(site.lerSaidaDoTermux(null), { texto: '', permissao: false });
  assert.deepEqual(site.lerSaidaDoTermux('Please grant the following permission to use this command: android.permission.RECORD_AUDIO\n'), { texto: '', permissao: true });
  assert.equal(site.erroDeOuvir({ permissao: true }).includes('Termux:API › Permissões › Microfone'), true);
});

const vivo = (pid) => {
  try { return !/^\d+ \(.*\) [ZX]/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; }
};
test('ouvirCom de verdade: o último parcial, o pedido de permissão, o prazo e o cancelar, sem deixar processo órfão', { skip: process.platform !== 'linux' ? 'precisa de /proc' : false, timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(HOME, 'termux-falso-'));
  const programa = (nome, corpo) => { const p = path.join(dir, nome); fs.writeFileSync(p, `#!/bin/sh\n${corpo}\n`, { mode: 0o755 }); return p; };
  // os parciais chegam um por linha, cada um com tudo o que ouviu até ali
  assert.equal(await site.ouvirCom(programa('parciais', 'echo monta; echo "monta o treino"; echo "monta o treino de amanhã"')), 'monta o treino de amanhã');
  await assert.rejects(site.ouvirCom(programa('permissao', 'echo "Please grant the following permission to use this command: android.permission.RECORD_AUDIO"')), (e) => e.permissao === true);
  await assert.rejects(site.ouvirCom(programa('falha', 'exit 3')), /código 3/);
  await assert.rejects(site.ouvirCom(path.join(dir, 'nao-existe')), (e) => e.code === 'ENOENT');
  // sem o app Termux:API, o termux-api fica esperando para sempre: o prazo mata o comando E o que ele abriu
  const arquivoPid = path.join(dir, 'pid');
  const inicio = Date.now();
  await assert.rejects(site.ouvirCom(programa('travado', `sleep 30 &\necho $! > "${arquivoPid}"\nwait`), { prazoMs: 400 }), (e) => e.prazo === true);
  assert.ok(Date.now() - inicio < 5000, 'não esperou os 30 s');
  const pid = Number(fs.readFileSync(arquivoPid, 'utf8'));
  const ate = Date.now() + 3000;
  while (vivo(pid) && Date.now() < ate) await dormir(20);
  assert.equal(vivo(pid), false, 'o filho do comando também morreu');
  // cancelar (a página fechou, "Parar")
  const ctrl = new AbortController();
  const ouvindo = site.ouvirCom(programa('espera', 'sleep 30'), { signal: ctrl.signal });
  setTimeout(() => ctrl.abort(), 100);
  await assert.rejects(ouvindo, (e) => e.cancelado === true && !e.prazo);
});

test('o termux-speech-to-text só vale fora das áreas do modelo: um plantado na temporária ou no projeto não roda', { skip: process.platform === 'win32' ? 'só Unix' : false }, () => {
  const antes = { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, forcar: process.env.GEMINI_CODE_FORCE_NO_TERMUX_API };
  const plantado = fs.mkdtempSync(path.join(os.tmpdir(), 'plantado-'));
  fs.writeFileSync(path.join(plantado, 'termux-speech-to-text'), '#!/bin/sh\necho oi\n', { mode: 0o755 });
  const repor = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  try {
    delete process.env.GEMINI_CODE_FORCE_NO_TERMUX_API;
    process.env.PATH = `${plantado}${path.delimiter}${antes.PATH}`;
    assert.equal(site.ouvirPadrao().disponivel(), false, 'na temporária (área do modelo): não');
    // a mesma pasta, agora fora das áreas do modelo (a temporária passa a ser outra): vale
    process.env.TMPDIR = fs.mkdtempSync(path.join(HOME, 'outra-tmp-'));
    assert.equal(site.ouvirPadrao().disponivel(), true, 'fora das áreas do modelo: sim');
    process.env.GEMINI_CODE_FORCE_NO_TERMUX_API = '1';
    assert.equal(site.ouvirPadrao().disponivel(), false, 'desligado pelo ambiente');
  } finally {
    repor('PATH', antes.PATH);
    repor('TMPDIR', antes.TMPDIR);
    repor('GEMINI_CODE_FORCE_NO_TERMUX_API', antes.forcar);
  }
});

test('navegador real: o Chrome recusa o microfone e o site ouve pelo Termux, no chat e na esfera; tocar de novo cancela', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [];
  const f = ouvinteFalso({ respostas: ['monta o treino pelo termux', ateCancelar, Object.assign(new Error('x'), { prazo: true }), 'agora na esfera', 'sem reconhecimento no navegador'] });
  const s = await subir({ conversar: conversarFalso(null, pedidos), ouvirNoAparelho: f });
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const pagina = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  const esperar = async (expr, ms = 10000) => {
    const ate = Date.now() + ms;
    while (Date.now() < ate) { try { if (await pagina(expr)) return true; } catch { /* trocando de página */ } await dormir(100); }
    return false;
  };
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: FALSOS_DE_VOZ });
  await nav.abrir(s.endereco('/chat'));
  assert.ok(await esperar("document.getElementById('btn-mic').dataset.aparelho === 'true'"), 'o servidor disse que ouve pelo Termux');
  // o Chrome recusa: ouve pelo Termux:API, e a mensagem vai sozinha (e a resposta vem falada, como no ditado)
  await pagina("window.__erroGum = ['NotAllowedError', 'Permission denied']; document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Geral: monta o treino pelo termux', 10000));
  assert.deepEqual(pedidos, [{ nome: null, texto: 'monta o treino pelo termux' }]);
  assert.ok(await esperar("window.__falas.join(' ').includes('Geral: monta o treino pelo termux')"), 'a resposta foi falada');
  assert.equal(await pagina("sessionStorage.getItem('gc-mic-aparelho')"), '1', 'lembrado nesta aba');
  assert.equal(await pagina("document.querySelectorAll('.msg-alerta').length"), 0, 'com o Termux, sem o alarme do Chrome');
  // daqui em diante, direto pelo Termux (sem pedir ao navegador); tocar de novo cancela
  assert.ok(await esperar("!document.getElementById('app').dataset.ocupado"));
  const gum = await pagina('window.__gum');
  await pagina("document.getElementById('btn-mic').click()");
  assert.ok(await esperar("document.getElementById('btn-mic').getAttribute('aria-pressed') === 'true'"), 'ouvindo');
  assert.match(await pagina("document.getElementById('texto').placeholder"), /Ouvindo pelo Termux/);
  assert.equal(await pagina('window.__gum'), gum, 'não pediu ao navegador de novo');
  // a página mostra "ouvindo" antes de o pedido chegar ao servidor: com a máquina carregada, parar cedo demais não teria
  // o que encerrar (o servidor nem começa). Toca em parar quando o servidor já está ouvindo
  const ateOuvir = Date.now() + 10000;
  while (!f.sinais[1] && Date.now() < ateOuvir) await dormir(20);
  assert.ok(f.sinais[1], 'o servidor começou a ouvir pelo Termux');
  await pagina("document.getElementById('btn-mic').click()");
  assert.ok(await esperar("document.getElementById('btn-mic').getAttribute('aria-pressed') === 'false'"), 'parou de ouvir');
  assert.ok(await esperar("document.getElementById('texto').placeholder.startsWith('Escreva')"));
  const ate = Date.now() + 5000;
  while (!(f.sinais[1] && f.sinais[1].aborted) && Date.now() < ate) await dormir(20);
  assert.equal(f.sinais[1].aborted, true, 'o servidor encerrou o Termux');
  // o Termux falhou: o caminho para resolver, e na próxima o site tenta o navegador de novo
  await pagina("document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('O Termux não ouviu', 10000));
  assert.match(await pagina("document.querySelector('.msg-alerta').textContent"), /Termux:API está instalado/);
  assert.equal(await pagina("sessionStorage.getItem('gc-mic-aparelho')"), null);
  // a esfera: o navegador recusa e ela ouve pelo Termux
  await nav.eEsperar(() => pagina("document.getElementById('btn-modo-voz').click()"));
  assert.ok(await esperar("location.pathname === '/' && document.getElementById('btn-mic').dataset.aparelho === 'true'"));
  await pagina("window.__erroGum = ['NotAllowedError', 'Permission denied']; document.getElementById('btn-mic').click()");
  assert.ok(await esperar("document.getElementById('historico-lista').textContent.includes('Geral: agora na esfera')"), 'a esfera mandou o que o Termux ouviu');
  assert.equal(await pagina("sessionStorage.getItem('gc-mic-aparelho')"), '1');
  // navegador sem reconhecimento de voz (ex.: Firefox): com o Termux, o microfone aparece e ouve por ele
  await pagina("sessionStorage.removeItem('gc-mic-aparelho')");
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: 'delete window.SpeechRecognition; delete window.webkitSpeechRecognition;' });
  await nav.abrir(s.endereco('/chat'));
  assert.ok(await esperar("!document.getElementById('btn-mic').hidden && document.getElementById('btn-mic').dataset.aparelho === 'true'"), 'o microfone aparece');
  const gum2 = await pagina('window.__gum');
  await pagina("document.getElementById('btn-mic').click()");
  assert.ok(await nav.esperarTexto('Geral: sem reconhecimento no navegador', 10000));
  assert.equal(await pagina('window.__gum'), gum2, 'sem reconhecimento no navegador, nem pede o microfone a ele');
  assert.equal(f.chamadas, 5);
});

test('navegador real (v0.107.0): no computador, num navegador que não entende a fala, quem ouve é o gemini-code; a página diz quando falar e para onde vai o som', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [];
  let abrir;
  let entender;
  const f = ouvinteFalso({ respostas: ['que horas são em Recife', Object.assign(new Error('x'), { paraPessoa: 'não achei um microfone neste computador.' }), 'agora na esfera'] });
  const ouvirDeVerdade = f.ouvir;
  f.ouvir = async (o) => {
    await new Promise((r) => { abrir = r; });
    o.aoAbrir();
    await new Promise((r) => { entender = r; });
    o.aoEntender();
    await dormir(400);
    return ouvirDeVerdade(o);
  };
  f.doComputador = 'gemini';
  const s = await subir({ conversar: conversarFalso(null, pedidos), ouvirNoAparelho: f });
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const pagina = async (expr) => { const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
  const ate = async (expr, quer, ms = 10000) => { const fim = Date.now() + ms; let v; do { v = await pagina(expr).catch(() => null); if (quer instanceof RegExp ? quer.test(String(v)) : v === quer) return; await dormir(50); } while (Date.now() < fim); assert.fail(`${expr}: veio ${v}, esperava ${quer}`); };
  const passo = async (qual) => { const fim = Date.now() + 10000; const pegar = () => (qual === 'abrir' ? abrir : entender); while (!pegar() && Date.now() < fim) await dormir(20); const g = pegar(); if (qual === 'abrir') abrir = null; else entender = null; g(); };
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `${FALSOS_DE_VOZ};delete window.SpeechRecognition; delete window.webkitSpeechRecognition;` });
  await nav.abrir(s.endereco('/chat'));
  await ate("document.getElementById('btn-mic').dataset.aparelho", 'true');
  assert.match(await pagina("document.getElementById('btn-mic').title"), /pelo microfone do computador/);
  const caixa = "document.getElementById('texto').placeholder";
  await pagina("document.getElementById('btn-mic').click()");
  await ate(caixa, 'Abrindo o microfone…'); // ainda não: o que a pessoa dissesse agora se perderia
  assert.match(await pagina("document.querySelector('.anexos-aviso').textContent"), /^O que você fala vai para o Gemini/);
  await passo('abrir');
  await ate(caixa, 'Ouvindo… fale (clique no microfone para cancelar)');
  await passo('entender');
  await ate(caixa, 'Entendendo o que você falou…');
  assert.ok(await nav.esperarTexto('Geral: que horas são em Recife', 10000));
  assert.deepEqual(pedidos, [{ nome: null, texto: 'que horas são em Recife' }]);
  assert.equal(await pagina('window.__gum'), 0, 'nem pediu o microfone ao navegador');
  await ate(caixa, /^Escreva/);
  // o microfone que não abre: o motivo, sem falar em Termux
  await ate("document.getElementById('app').dataset.ocupado || ''", '');
  await pagina("document.getElementById('btn-mic').click()");
  await passo('abrir');
  await passo('entender');
  assert.ok(await nav.esperarTexto('Não deu para ouvir: não achei um microfone neste computador.', 10000));
  assert.doesNotMatch(await pagina('document.getElementById("lista") ? document.getElementById("lista").innerText : document.body.innerText'), /Termux/);
  // e na esfera
  await nav.eEsperar(() => pagina("document.getElementById('btn-modo-voz').click()"));
  await ate("location.pathname === '/' && document.getElementById('btn-mic').dataset.aparelho", 'true');
  await pagina("document.getElementById('btn-mic').click()");
  await ate("document.getElementById('estado').textContent", 'Abrindo o microfone…');
  assert.match(await pagina("document.getElementById('ouvido').textContent"), /^O que você fala vai para o Gemini/);
  await passo('abrir');
  await ate("document.getElementById('estado').textContent", 'Ouvindo…');
  await passo('entender');
  await ate("document.getElementById('estado').textContent", 'Entendendo…');
  await ate("document.getElementById('historico-lista').textContent", /Geral: agora na esfera/);
});

// ---------------------------------------------------------------------------
// v0.54.0: "a porta está em uso" — quase sempre é o próprio site, aberto em outra sessão do Termux
// ---------------------------------------------------------------------------
test('o comando "site" com a porta ocupada: diz quando é o próprio site (em outra sessão) e quando é outro programa', { timeout: 90000 }, async (t) => {
  const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
  const proj = fs.mkdtempSync(path.join(HOME, 'proj-porta-'));
  const ambiente = { ...process.env, HOME, USERPROFILE: HOME, NO_COLOR: '1', FORCE_COLOR: '0' };
  const primeiro = spawn(process.execPath, [CLI, 'site', '--porta', '0'], { cwd: proj, env: ambiente, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { try { primeiro.kill('SIGKILL'); } catch { /* já saiu */ } });
  let saida = '';
  primeiro.stdout.on('data', (d) => { saida += d; });
  const fim = Date.now() + 30000;
  const porta = () => { const m = /http:\/\/127\.0\.0\.1:(\d+)\/chat#t=/.exec(saida); return m ? Number(m[1]) : null; };
  while (!porta() && Date.now() < fim) await dormir(100);
  assert.ok(porta(), `o primeiro site subiu: ${saida}`);
  const rodar = (p, args = ['site']) => new Promise((resolve) => {
    const filho = spawn(process.execPath, [CLI, ...args, '--porta', String(p)], { cwd: proj, env: ambiente, stdio: ['ignore', 'pipe', 'pipe'] });
    let erro = '';
    let out = '';
    filho.stderr.on('data', (d) => { erro += d; });
    filho.stdout.on('data', (d) => { out += d; });
    const prazo = setTimeout(() => { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }, 30000);
    filho.on('close', (codigo) => { clearTimeout(prazo); resolve({ codigo, erro, out }); });
  });
  // v0.59.0: o site aberto fica anotado (~/.gemini-code/site-aberto.json): o segundo comando mostra (e abre) a página
  // no site que já está rodando, com a chave dele — é o que o atalho da tela inicial faz quando é tocado de novo
  const token = /\/chat#t=([A-Za-z0-9_-]+)/.exec(saida)[1];
  const segundo = await rodar(porta());
  assert.equal(segundo.codigo, 0, segundo.erro);
  assert.match(segundo.out, /O site já está aberto em outra sessão do terminal/);
  assert.ok(segundo.out.includes(`http://127.0.0.1:${porta()}/chat#t=${token}`), segundo.out);
  const design = await rodar(porta(), ['design', '--sem-abrir']);
  assert.equal(design.codigo, 0, design.erro);
  assert.ok(design.out.includes(`http://127.0.0.1:${porta()}/design#t=${token}`), design.out);
  // sem a anotação (um site de uma versão antiga, por exemplo): o aviso de antes
  fs.rmSync(path.join(HOME, '.gemini-code', 'site-aberto.json'), { force: true });
  const semAnotacao = await rodar(porta());
  assert.equal(semAnotacao.codigo, 1);
  assert.match(semAnotacao.erro, new RegExp(`O site já está aberto em outra sessão do terminal \\(porta ${porta()}\\)`));
  assert.match(semAnotacao.erro, new RegExp(`--porta ${porta() + 1}`));
  // a porta ocupada por outro programa
  const outro = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>Outro programa</title>'); });
  await new Promise((r) => outro.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { outro.closeAllConnections?.(); outro.close(r); }));
  const terceiro = await rodar(outro.address().port);
  assert.equal(terceiro.codigo, 1);
  assert.match(terceiro.erro, /está em uso por outro programa/);
  // a função sozinha: porta sem ninguém, e um servidor que nunca responde (o prazo corta)
  assert.equal(await site.ehOSite(1), false);
  const presos = [];
  const mudo = require('net').createServer((soquete) => { presos.push(soquete); soquete.on('error', () => {}); /* aceita e não responde */ });
  await new Promise((r) => mudo.listen(0, '127.0.0.1', r));
  // um soquete que ninguém lê nunca percebe que o outro lado fechou: é preciso derrubá-lo para o servidor fechar
  t.after(() => new Promise((r) => { for (const soquete of presos) soquete.destroy(); mudo.close(r); }));
  const inicio = Date.now();
  assert.equal(await site.ehOSite(mudo.address().port, { prazoMs: 300 }), false);
  assert.ok(Date.now() - inicio < 5000);
});

// ---------------------------------------------------------------------------
// v0.55.0: o botão de "abrir um app" (WhatsApp, discador...) que as ferramentas pedem (src/abrirNaPagina.js)
// ---------------------------------------------------------------------------
const abrirNaPagina = require('../src/abrirNaPagina');
/** Um "conversar" que, como uma ferramenta, pede botões à página e conta quais foram aceitos. */
function conversarComBotoes(pedidos) {
  return async (texto, o) => {
    const aceitos = pedidos.map((p) => abrirNaPagina.oferecer(p));
    const resposta = `aceitos: ${aceitos.map((a) => (a ? 's' : 'n')).join('')}`;
    o.onText(resposta);
    return { texto: resposta, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: resposta }] }] };
  };
}
const eventos = (r) => r.corpo.trim().split('\n').map((l) => JSON.parse(l));

test('botão de abrir: a ferramenta pede e a página recebe; endereço fora da lista não passa; no máximo 5 por resposta; fora da resposta ninguém ouve', async () => {
  const RLO_ = String.fromCodePoint(0x202e);
  const pedidos = [
    { url: 'https://wa.me/5511912345678?text=oi', rotulo: `Abrir o WhatsApp${RLO_}`, detalhe: 'Para +55 11 91234-5678\noi' },
    { url: 'tel:192', rotulo: 'Abrir o discador' },
    { url: 'javascript:alert(1)', rotulo: 'x' },
    { url: 'http://wa.me/1', rotulo: 'x' },
    ...Array.from({ length: 5 }, (_, i) => ({ url: `sms:+551191234567${i}`, rotulo: 'Abrir as mensagens' })),
  ];
  const s = await subir({ conversar: conversarComBotoes(pedidos) });
  assert.equal(abrirNaPagina.oferecer(pedidos[1]), false, 'antes da conversa, ninguém ouve');
  const ev = eventos(await pedir(s.porta, '/api/conversa', { texto: 'oi' }));
  const botoes = ev.filter((e) => e.tipo === 'abrir');
  assert.equal(botoes.length, site.MAX_BOTOES_POR_RESPOSTA);
  assert.deepEqual(botoes[0], { tipo: 'abrir', url: 'https://wa.me/5511912345678?text=oi', rotulo: 'Abrir o WhatsApp', detalhe: 'Para +55 11 91234-5678\noi' }, 'sem o caractere que inverte o texto');
  assert.deepEqual(botoes[1], { tipo: 'abrir', url: 'tel:192', rotulo: 'Abrir o discador', detalhe: '' });
  assert.ok(botoes.every((b) => /^(https:\/\/wa\.me\/|tel:|sms:)/.test(b.url)));
  // quem pediu fica sabendo quais viraram botão: os dois recusados e os que passaram do limite, não
  assert.equal(ev.find((e) => e.tipo === 'resposta').texto, 'aceitos: ssnnsssnn');
  assert.equal(abrirNaPagina.oferecer(pedidos[1]), false, 'depois da resposta, ninguém ouve');
});

test('navegador real: o botão aparece no chat e na esfera com o endereço certo; um endereço perigoso nunca vira botão', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [
    { url: 'https://wa.me/5511912345678?text=Chego%20em%2010%20min', rotulo: 'Abrir o WhatsApp', detalhe: 'Para Mãe (+55 11 91234-5678)\nChego em 10 min' },
    { url: 'tel:+5511912345678', rotulo: 'Abrir o discador', detalhe: 'Para Mãe (+55 11 91234-5678)' },
  ];
  const s = await subir({ conversar: conversarComBotoes(pedidos) });
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const pagina = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  const esperar = async (expr, ms = 10000) => {
    const ate = Date.now() + ms;
    while (Date.now() < ate) { try { if (await pagina(expr)) return true; } catch { /* trocando de página */ } await dormir(100); }
    return false;
  };
  const botoesDaPagina = "[...document.querySelectorAll('.cartao-abrir')].map((c) => { const a = c.querySelector('a.botao-abrir'); return { href: a.getAttribute('href'), texto: a.textContent, alvo: a.getAttribute('target'), rel: a.getAttribute('rel'), dominio: (c.querySelector('.abrir-dominio') || {}).textContent || '', detalhe: (c.querySelector('.abrir-detalhe') || {}).textContent || '' }; })";
  const esperado = [
    { href: pedidos[0].url, texto: 'Abrir o WhatsApp', alvo: '_blank', rel: 'noopener noreferrer', dominio: 'wa.me', detalhe: pedidos[0].detalhe },
    { href: pedidos[1].url, texto: 'Abrir o discador', alvo: null, rel: 'noopener noreferrer', dominio: '', detalhe: pedidos[1].detalhe },
  ];
  await nav.abrir(s.endereco('/chat'));
  assert.ok(await nav.esperarTexto('Como posso ajudar?', 10000));
  await pagina("(() => { const c = document.getElementById('texto'); c.value = 'manda um zap'; document.getElementById('form').requestSubmit(); })()");
  assert.ok(await nav.esperarTexto('aceitos: ss', 10000));
  assert.deepEqual(await pagina(botoesDaPagina), esperado, 'o https abre em outra aba (o site continua); o tel: abre o discador');
  // a página confere o endereço de novo: nada fora de https, tel:, sms: e mailto: vira botão
  for (const ruim of ['javascript:alert(1)', 'http://wa.me/1', 'intent://x#Intent;end', 'data:text/html,x', 'https://wa.me/1 2', '']) {
    assert.equal(await pagina(`window.GeminiSite.cartaoAbrir({ url: ${JSON.stringify(ruim)}, rotulo: 'x' }) === null`), true, ruim);
  }
  assert.equal(await pagina("window.GeminiSite.enderecoDeAbrir('mailto:a@b.com?subject=x')"), 'mailto:a@b.com?subject=x');
  // na esfera (o modo voz): o mesmo botão, embaixo da resposta
  await nav.eEsperar(() => pagina("document.getElementById('btn-modo-voz').click()"));
  assert.ok(await esperar("location.pathname === '/' && !!document.getElementById('orbe')"));
  await pagina("(() => { const c = document.getElementById('texto'); c.value = 'liga para a mãe'; document.getElementById('form').requestSubmit(); })()");
  assert.ok(await esperar("document.querySelectorAll('#midias .cartao-abrir').length === 2"), 'os botões aparecem na esfera');
  assert.deepEqual(await pagina(botoesDaPagina), esperado);
});

test('v0.107.0: o servidor avalia o que o pedido precisa (nível e voz) pelo que a pessoa escreveu; o tamanho da resposta é uma lista fixa e aparece no histórico', async () => {
  const vistos = [];
  let tamanho = 'normal';
  const { porta } = await subir({
    conversar: async (texto, o) => { vistos.push([o.nivel, o.voz === true]); o.onText('ok'); return { texto: 'ok', historico: [] }; },
    tamanhoDaResposta: { ler: () => tamanho, guardar: (t) => { tamanho = t; } },
  });
  for (const corpo of [
    { texto: 'oi, tudo bem?' }, { texto: 'conte uma curiosidade', voz: true }, { texto: 'tomei dois remédios, tem problema?' },
    { texto: 'resolva a equação x² - 5x + 6 = 0' }, { texto: 'qual lance?', xadrez: { lances: ['e2e4'] } }, { texto: 'oi', voz: 'sim' },
  ]) assert.equal((await pedir(porta, '/api/conversa', corpo)).status, 200, JSON.stringify(corpo));
  assert.deepEqual(vistos, [['simples', false], ['simples', true], ['normal', false], ['dificil', false], ['normal', false], ['simples', false]]);

  assert.equal(json(await pedir(porta, '/api/historico', {})).tamanhoResposta, 'normal');
  assert.equal((await pedir(porta, '/api/resposta', { tamanho: 'completa' })).status, 200);
  assert.equal(json(await pedir(porta, '/api/historico', {})).tamanhoResposta, 'completa');
  for (const errado of ['enorme', '__proto__', 'constructor', '', null, 3, { toString: 1 }, ['curta']]) assert.equal((await pedir(porta, '/api/resposta', { tamanho: errado })).status, 400, JSON.stringify(errado));
  assert.equal(tamanho, 'completa', 'o que não vale não muda nada');
});
