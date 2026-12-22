'use strict';
// v0.105.0: a ponte segura entre o site da versão web e o gemini-code do aparelho (src/ponte.js). O que precisa valer:
//   - só no 127.0.0.1, com o Host do próprio aparelho, e só o site dito (a origem exata) recebe a liberação do navegador;
//   - o código de pareamento conferido; errar 5 vezes tranca por 10 minutos;
//   - NADA roda sem o "sim" no terminal do aparelho, a cada ação: a pergunta mostra o site e o pedido inteiro, sem
//     caracteres invisíveis; "não" e sem resposta não rodam nada;
//   - só as ações da lista (shell, ler, escrever, listar, adb, usb, telefone), uma por vez, no máximo 20 por minuto;
//   - a saída passa pela máscara dos segredos e é cortada.
const http = require('http');
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarPonte, origemValida, descrever, descreverFerramenta, ACOES, FERRAMENTAS, declaracoesDaPonte } = require('../src/ponte');

const SITE = 'https://meu-gemini.vercel.app';

function pedir(porta, caminho, { metodo = 'POST', corpo, cabecalhos = {} } = {}) {
  return new Promise((ok, falha) => {
    const dados = corpo === undefined ? '' : JSON.stringify(corpo);
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: metodo, headers: { host: `127.0.0.1:${porta}`, origin: SITE, 'content-type': 'application/json', ...cabecalhos } }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* vazio */ } ok({ status: res.statusCode, cab: res.headers, corpo: j }); });
    });
    req.on('error', falha);
    req.end(dados);
  });
}

async function abrir(t, o = {}) {
  const perguntas = [];
  const rodadas = [];
  const ponte = criarPonte({
    origem: SITE,
    perguntar: async (texto, op) => { perguntas.push({ texto, op }); return o.responder ? o.responder(texto) : true; },
    executar: async (nome, args) => { rodadas.push({ nome, args }); return o.resultado ? o.resultado(nome, args) : `rodou ${nome}`; },
    mascarar: (x) => x.replace(/SEGREDO123/g, '«segredo X»'),
    ...(o.agora ? { agora: o.agora } : {}),
    ...(o.prazoMs ? { prazoMs: o.prazoMs } : {}),
    ...(o.declaracoes ? { declaracoes: o.declaracoes } : {}),
  });
  const { porta, codigo } = await ponte.iniciar(0);
  t.after(() => ponte.fechar());
  const auth = { authorization: `Bearer ${codigo}` };
  return { ponte, porta, codigo, auth, perguntas, rodadas };
}

test('a origem: só https (ou o próprio aparelho, para testar), exata, sem caminho', () => {
  assert.equal(origemValida('https://Meu-Gemini.vercel.app/'), 'https://meu-gemini.vercel.app');
  assert.equal(origemValida('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  for (const ruim of ['http://meu.site', 'https://meu.site/caminho', '*', 'https://', 'javascript:alert(1)', 'https://a.b@evil.com', '']) assert.equal(origemValida(ruim), '', ruim);
  assert.throws(() => criarPonte({ origem: 'http://evil.com', perguntar: async () => true }), /https/);
  assert.throws(() => criarPonte({ origem: SITE }), /perguntar/);
});

test('só o site dito, só pelo endereço do aparelho; a liberação do navegador (CORS e rede local) só para ele', async (t) => {
  const { porta, auth } = await abrir(t);
  const pre = await pedir(porta, '/ponte/acao', { metodo: 'OPTIONS' });
  assert.equal(pre.status, 204);
  assert.equal(pre.cab['access-control-allow-origin'], SITE);
  assert.equal(pre.cab['access-control-allow-private-network'], 'true');
  const outro = await pedir(porta, '/ponte/estado', { cabecalhos: { ...auth, origin: 'https://evil.example' } });
  assert.equal(outro.status, 403);
  assert.equal(outro.cab['access-control-allow-origin'], undefined, 'outra página nem lê a resposta');
  const rebinding = await pedir(porta, '/ponte/estado', { cabecalhos: { ...auth, host: `evil.example:${porta}` } });
  assert.equal(rebinding.status, 403);
  const e = await pedir(porta, '/ponte/estado', { cabecalhos: auth });
  assert.equal(e.status, 200);
  assert.deepEqual(e.corpo.acoes, Object.keys(ACOES));
  assert.equal((await pedir(porta, '/ponte/outra', { cabecalhos: auth })).status, 404);
  assert.equal((await pedir(porta, '/ponte/estado', { metodo: 'GET', cabecalhos: auth })).status, 404);
});

test('o código de pareamento: sem ele nada; 5 erros trancam por 10 minutos (nem o certo entra)', async (t) => {
  let agora = 1_000_000;
  const { porta, auth } = await abrir(t, { agora: () => agora });
  assert.equal((await pedir(porta, '/ponte/estado')).status, 401); // sem código também conta como erro (1 de 5)
  for (let i = 0; i < 3; i++) assert.equal((await pedir(porta, '/ponte/estado', { cabecalhos: { authorization: `Bearer ${'x'.repeat(43)}` } })).status, 401);
  assert.equal((await pedir(porta, '/ponte/estado', { cabecalhos: { authorization: `Bearer ${'y'.repeat(43)}` } })).status, 401);
  assert.equal((await pedir(porta, '/ponte/estado', { cabecalhos: auth })).status, 429, 'trancada');
  agora += 11 * 60 * 1000;
  assert.equal((await pedir(porta, '/ponte/estado', { cabecalhos: auth })).status, 200, 'abre de novo depois de 10 minutos');
});

test('cada ação pergunta no aparelho com o site e o pedido inteiro; "não" não roda nada; o "sim" roda só aquela', async (t) => {
  let resposta = false;
  const { porta, auth, perguntas, rodadas } = await abrir(t, { responder: () => resposta, resultado: () => 'saída com SEGREDO123 dentro' });
  const RLO = String.fromCodePoint(0x202e);
  const r1 = await pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao: 'shell', args: { command: `ls${RLO}; rm -rf ~` } } });
  assert.equal(r1.status, 403);
  assert.equal(r1.corpo.recusado, true);
  assert.deepEqual(rodadas, [], 'recusado: nada rodou');
  assert.match(perguntas[0].texto, new RegExp(`^O site ${SITE.replace(/\./g, '\\.')} pede para rodar o comando: ls\\\\u\\{202e\\}; rm -rf ~\\. Permitir esta vez\\?$`));
  assert.equal(perguntas[0].op.prazoMs, 90000);
  resposta = true;
  const r2 = await pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao: 'ler', args: { path: 'notas.txt' } } });
  assert.equal(r2.status, 200);
  assert.equal(r2.corpo.resultado, 'saída com «segredo X» dentro', 'a máscara dos segredos');
  assert.deepEqual(rodadas, [{ nome: 'read_file', args: { path: 'notas.txt' } }]);
  // só as ações da lista
  for (const acao of ['run_shell', 'apagar', '__proto__', 'constructor']) {
    assert.equal((await pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao, args: {} } })).status, 400, acao);
  }
  assert.equal(rodadas.length, 1);
  // a pergunta que dá erro vale "não"
  const quebrada = await abrir(t, { responder: () => { throw new Error('sem terminal'); } });
  assert.equal((await pedir(quebrada.porta, '/ponte/acao', { cabecalhos: quebrada.auth, corpo: { acao: 'listar', args: {} } })).status, 403);
  assert.deepEqual(quebrada.rodadas, []);
  // ninguém respondeu no prazo: vale "não" (o prazo vale na própria ponte)
  const muda = await abrir(t, { responder: () => new Promise(() => {}), prazoMs: 80 });
  assert.equal((await pedir(muda.porta, '/ponte/acao', { cabecalhos: muda.auth, corpo: { acao: 'listar', args: {} } })).status, 403);
  assert.deepEqual(muda.rodadas, []);
});

test('uma ação por vez, no máximo 20 por minuto; a saída grande é cortada', async (t) => {
  let soltar;
  const espera = new Promise((ok) => { soltar = ok; });
  const { porta, auth } = await abrir(t, { responder: () => espera.then(() => true), resultado: () => 'x'.repeat(70 * 1024) });
  const primeiro = pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao: 'listar', args: {} } });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao: 'listar', args: {} } })).status, 409);
  soltar();
  const r = await primeiro;
  assert.equal(r.corpo.resultado.length, 64 * 1024);
  assert.equal(r.corpo.cortado, true);
  const rapido = await abrir(t);
  let ultimo;
  for (let i = 0; i < 21; i++) ultimo = await pedir(rapido.porta, '/ponte/acao', { cabecalhos: rapido.auth, corpo: { acao: 'listar', args: {} } });
  assert.equal(ultimo.status, 429);
  assert.equal(rapido.rodadas.length, 20);
});

test('a descrição de cada ação mostra o que vai acontecer', () => {
  assert.equal(descrever('escrever', { path: 'a.txt', content: 'oi' }), 'escrever no arquivo a.txt (2 caracteres): oi');
  assert.equal(descrever('listar', {}), 'listar a pasta .');
  assert.match(descrever('telefone', { acao: 'sms', numero: '+5581999999999', texto: 'oi' }), /^usar o telefone \(sms\): .*\+5581999999999/);
  assert.match(descrever('adb', { acao: 'tecla', tecla: 'HOME' }), /^usar o adb \(tecla\)/);
  assert.equal(descrever('nada', {}), '');
});

test('as ferramentas do aparelho pelo chat do site: só as da lista, cada chamada com o "sim" no terminal (o nome e os argumentos inteiros)', async (t) => {
  let resposta = true;
  const { porta, auth, perguntas, rodadas } = await abrir(t, { responder: () => resposta, declaracoes: async () => [{ name: 'edit_file', description: 'edita', parameters: { type: 'object' } }, { name: 'memory_save', description: 'não' }] });
  const e = await pedir(porta, '/ponte/estado', { cabecalhos: auth, corpo: { ferramentas: true } });
  assert.deepEqual(e.corpo.ferramentas.map((d) => d.name), ['edit_file'], 'só as da lista saem (a memória fica no aparelho)');
  assert.equal((await pedir(porta, '/ponte/estado', { cabecalhos: auth, corpo: {} })).corpo.ferramentas, undefined, 'sem pedir, sem a lista');
  const r = await pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao: 'ferramenta', nome: 'edit_file', args: { path: 'a.js', old_string: 'x', new_string: 'y' } } });
  assert.equal(r.status, 200);
  assert.deepEqual(rodadas, [{ nome: 'edit_file', args: { path: 'a.js', old_string: 'x', new_string: 'y' } }]);
  assert.equal(perguntas.at(-1).texto, `O site ${SITE} pede para usar a ferramenta edit_file com {"path":"a.js","old_string":"x","new_string":"y"}. Permitir esta vez?`);
  for (const nome of ['memory_save', 'knowledge_search', 'mcp__x__y', '__proto__', 'constructor', 'toString']) {
    assert.equal((await pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao: 'ferramenta', nome, args: {} } })).status, 400, nome);
  }
  resposta = false;
  assert.equal((await pedir(porta, '/ponte/acao', { cabecalhos: auth, corpo: { acao: 'ferramenta', nome: 'run_shell', args: { command: 'ls' } } })).status, 403);
  assert.equal(rodadas.length, 1, 'recusado: nada rodou');
  assert.match(descreverFerramenta('x', { a: String.fromCodePoint(0x202e) }), /\\u\{202e\}/);
});

test('a lista da ponte: as 37 ferramentas que o site não roda sozinho (com as declarações do próprio gemini-code)', async () => {
  assert.equal(FERRAMENTAS.length, 37);
  assert.ok(!FERRAMENTAS.some((n) => /^memory_|^knowledge_|^mcp__/.test(n)));
  const l = await declaracoesDaPonte();
  assert.deepEqual(l.map((d) => d.name).sort(), [...FERRAMENTAS].sort());
  assert.ok(JSON.stringify(l).length <= 200 * 1024);
});
