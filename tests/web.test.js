'use strict';
// v0.73.0: a versão web (src/web/publico/web-nucleo.js e src/webCommands.js). O que precisa valer:
//   - os modelos vêm da lista da própria chave: o "flash" mais novo no normal e o "pro" mais novo no ultra (sem lite,
//     imagem ou embedding); o ultra pensa no máximo e escreve até o limite do modelo;
//   - o pedido só vai ao endereço fixo da API, com um nome de modelo conferido; a chave nunca entra na URL;
//   - o streaming (SSE) é lido mesmo com o \r\n partido entre pedaços; um evento estragado não derruba a resposta;
//   - os erros: o passageiro repete sozinho (com a espera que o Google pedir, até 60 s), o "limit: 0" e a chave ruim
//     não; a mensagem do Google vai curta e sem caracteres de controle;
//   - o cofre: a chave só cifrada no armazenamento, com uma chave mestra que não pode ser exportada;
//   - o criador de site: o HTML tirado da resposta (até de uma cortada), nada que não seja um site;
//   - o servidor deste aparelho: só os arquivos do app, a CSP do app e a da prévia, o Host conferido; exportar só numa
//     pasta nova ou vazia.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-web-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../src/web/publico/web-nucleo');
const wc = require('../src/webCommands');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const modelo = (nome, extra = {}) => ({ name: `models/${nome}`, supportedGenerationMethods: ['generateContent'], outputTokenLimit: 65536, ...extra });

test('os modelos: o flash mais novo no normal e o pro mais novo no ultra (sem lite, imagem, embedding); o estável ganha da prévia', () => {
  const e = W.escolherModelos([
    modelo('gemini-2.5-pro'), modelo('gemini-2.5-flash'), modelo('gemini-3.6-flash'), modelo('gemini-3.6-flash-preview-09-2026'),
    modelo('gemini-3.6-pro-preview'), modelo('gemini-3.6-flash-lite'), modelo('gemini-3.6-flash-image'), modelo('gemini-3.6-pro-tts'),
    modelo('gemini-4-ultra'), { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    modelo('gemini-9.9-pro', { supportedGenerationMethods: ['embedContent'] }), modelo('../../evil'), null, { name: 42 },
  ]);
  assert.equal(e.normal, 'gemini-3.6-flash', 'o estável ganha da prévia na mesma versão');
  assert.equal(e.ultra, 'gemini-3.6-pro-preview');
  assert.deepEqual(e.todos, ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3.6-flash', 'gemini-3.6-flash-preview-09-2026', 'gemini-3.6-pro-preview']);
  assert.equal(e.limites['gemini-2.5-pro'], 65536);
  // sem pro: o ultra é o melhor flash; sem nada: o padrão
  assert.deepEqual([W.escolherModelos([modelo('gemini-3.6-flash')]).ultra, W.escolherModelos([]).normal, W.escolherModelos(null).ultra], ['gemini-3.6-flash', W.PADRAO.normal, W.PADRAO.normal]);
});

test('o pedido: o normal deixa o modelo decidir; o ultra pensa no máximo e escreve até o limite; a segurança e o sistema vão junto', () => {
  const hist = [{ role: 'user', parts: [{ text: 'oi' }] }];
  const seg = [{ category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }];
  assert.deepEqual(W.montarPedido({ historico: hist, sistema: 'S', modelo: 'gemini-3.6-flash', seguranca: seg }), {
    contents: hist, systemInstruction: { parts: [{ text: 'S' }] }, safetySettings: seg,
  });
  assert.deepEqual(W.montarPedido({ historico: hist, ultra: true, modelo: 'gemini-3.6-pro', limites: { 'gemini-3.6-pro': 131072 } }).generationConfig, { thinkingConfig: { thinkingLevel: 'high' }, maxOutputTokens: W.MAX_SAIDA_ULTRA });
  assert.deepEqual(W.montarPedido({ historico: hist, ultra: true, modelo: 'gemini-2.5-pro', limites: { 'gemini-2.5-pro': 8192 } }).generationConfig, { thinkingConfig: { thinkingBudget: 32768 }, maxOutputTokens: 8192 });
  assert.deepEqual(W.montarPedido({ historico: hist, ultra: true, modelo: 'gemini-2.5-flash', limites: { __proto__: 999 } }).generationConfig, { thinkingConfig: { thinkingBudget: 24576 }, maxOutputTokens: 32768 });
  assert.equal(W.pensamentoPara('gemini-2.0-flash', true), null);
  assert.equal(W.pensamentoPara('gemini-3.6-pro', false), null);
  // o endereço: fixo, o modelo conferido, nada de chave
  assert.equal(W.enderecoDe('gemini-3.6-flash'), 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:streamGenerateContent?alt=sse');
  assert.equal(W.enderecoDe('gemini-3.6-flash', { streaming: false }), 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent');
  for (const ruim of ['../models/x', 'gemini-3?key=AIza', 'https://evil.example/', 'gpt-4', '', null]) assert.throws(() => W.enderecoDe(ruim), /modelo inválido/, String(ruim));
});

test('o streaming: \\r\\n partido entre pedaços, várias linhas de data, [DONE], evento estragado e o último sem linha em branco', () => {
  const ev = (o) => `data: ${JSON.stringify(o)}`;
  const bruto = `${ev({ a: 1 })}\r\n\r\n${ev({ b: 2 })}\r\n\r\ndata: {estragado\r\n\r\ndata: [DONE]\r\n\r\ndata: {"c":\r\ndata: 3}\r\n\r\n${ev({ d: 4 })}`;
  const esperado = [{ a: 1 }, { b: 2 }, { c: 3 }, { d: 4 }];
  for (let i = 0; i <= bruto.length; i++) {
    const l = W.criarLeitorSSE();
    assert.deepEqual([...l.empurrar(bruto.slice(0, i)), ...l.empurrar(bruto.slice(i)), ...l.fim()], esperado, `corte em ${i}`);
  }
  const l = W.criarLeitorSSE();
  assert.deepEqual([...bruto].flatMap((c) => l.empurrar(c)).concat(l.fim()), esperado, 'letra por letra');
  // as partes de um evento: o pensamento fica de fora
  assert.deepEqual(W.partesDoEvento({ candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: 'Olá' }, { inlineData: {} }, { text: '!' }] }, finishReason: 'STOP' }] }), { texto: 'Olá!', fim: 'STOP', bloqueio: '' });
  assert.deepEqual(W.partesDoEvento({ promptFeedback: { blockReason: 'SAFETY' } }), { texto: '', fim: '', bloqueio: 'SAFETY' });
  assert.deepEqual(W.partesDoEvento(null), { texto: '', fim: '', bloqueio: '' });
  assert.ok(W.FIM_BLOQUEADO.has('SAFETY') && !W.FIM_BLOQUEADO.has('STOP') && !W.FIM_BLOQUEADO.has('MAX_TOKENS'));
});

test('os erros: o passageiro repete (com a espera pedida, até 60 s); "limit: 0", a chave ruim e o modelo sumido não; a mensagem sai limpa', () => {
  const ESC = String.fromCodePoint(27);
  const RLO = String.fromCodePoint(0x202e);
  assert.deepEqual(W.classificarErro({ status: 503, corpo: { error: { message: 'overloaded' } } }), { repetir: true, esperaMs: 0, mensagem: 'o Gemini está ocupado' });
  const espera = W.classificarErro({ status: 429, corpo: { error: { message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12.4s' }] } } });
  assert.deepEqual([espera.repetir, espera.esperaMs], [true, 14000]);
  assert.equal(W.classificarErro({ status: 429, corpo: { error: { message: 'x' } }, retryAfter: '30' }).esperaMs, 31000);
  assert.equal(W.classificarErro({ status: 429, corpo: { error: { message: 'Please retry in 5.2s.' } } }).esperaMs, 7000);
  assert.equal(W.classificarErro({ status: 429, corpo: { error: { message: 'x' } }, retryAfter: '300' }).repetir, false, 'espera longa demais: não fica pendurado');
  const zero = W.classificarErro({ status: 429, corpo: { error: { message: `Quota exceeded: limit: 0, model: gemini-3.6-pro${ESC}[2J${RLO}` } } });
  assert.equal(zero.limiteZero, true);
  assert.equal(zero.repetir, false);
  assert.ok(!zero.mensagem.includes(ESC) && !zero.mensagem.includes(RLO));
  assert.equal(W.classificarErro({ status: 400, corpo: { error: { message: 'API key not valid. Please pass a valid API key.' } } }).chaveRuim, true);
  assert.equal(W.classificarErro({ status: 403, corpo: {} }).chaveRuim, true);
  assert.equal(W.classificarErro({ status: 404, corpo: { error: { message: 'models/x is not found' } } }).modeloSumiu, true);
  assert.match(W.classificarErro({ status: 418, corpo: { error: { message: 'x'.repeat(500) } } }).mensagem, /HTTP 418\) \(o Google disse: x{200}\)$/);
  // continuar: o que já veio e o pedido para seguir
  assert.deepEqual(W.pedidoParaContinuar([{ role: 'user', parts: [{ text: 'a' }] }], 'meio'), [
    { role: 'user', parts: [{ text: 'a' }] }, { role: 'model', parts: [{ text: 'meio' }] }, { role: 'user', parts: [{ text: W.CONTINUAR }] },
  ]);
});

test('o cofre: a chave só cifrada no armazenamento, a chave mestra não exportável; apagar tira as duas', async () => {
  const guardado = new Map();
  const cofre = W.criarCofre({ cripto: globalThis.crypto, guardar: async (k, v) => { guardado.set(k, v); }, ler: async (k) => guardado.get(k), apagar: async (k) => { guardado.delete(k); } });
  assert.deepEqual(await cofre.estado(), { guardada: false });
  await assert.rejects(cofre.usarChave(async () => 'x'), (e) => e.semChave === true);
  await assert.rejects(cofre.guardarChave('sk-outra-coisa'), /não parece uma chave do Gemini/);
  const chave = `AIza${'Ab1_-'.repeat(7)}`;
  assert.equal(chave.length, 39);
  await cofre.guardarChave(`  ${chave} `);
  const e = await cofre.estado();
  assert.equal(e.guardada, true);
  assert.ok(!('chave' in e) && !JSON.stringify(e).includes('AIza'), 'o estado nunca devolve a chave');
  const registro = guardado.get('chave');
  assert.ok(!Buffer.from(registro.dados).toString('latin1').includes('AIza'), 'no armazenamento, só cifrada');
  assert.equal(registro.iv.length, 12);
  assert.equal(guardado.get('mestra').extractable, false);
  await assert.rejects(globalThis.crypto.subtle.exportKey('raw', guardado.get('mestra')), /not extractable|extractable/i);
  assert.equal(await cofre.usarChave(async (k) => k), chave);
  // uma segunda chave troca a primeira (e o iv muda)
  const outra = `AIza${'Zz9-_'.repeat(7)}`;
  await cofre.guardarChave(outra);
  assert.notDeepEqual(guardado.get('chave').iv, registro.iv);
  assert.equal(await cofre.usarChave(async (k) => k), outra);
  // a mestra perdida (o navegador limpou): erro claro, nunca a chave
  const semMestra = W.criarCofre({ cripto: globalThis.crypto, guardar: async () => {}, ler: async (k) => (k === 'chave' ? guardado.get('chave') : undefined), apagar: async () => {} });
  await assert.rejects(semMestra.usarChave(async (k) => k), (err) => err.semChave === true);
  await cofre.apagarChave();
  assert.equal(guardado.size, 0);
});

test('o criador de site: o HTML da resposta (o bloco, mesmo cortado; o HTML solto; um pedaço vira página); nada que não seja site', () => {
  const pagina = '<!doctype html>\n<html><body><h1>Oi</h1></body></html>';
  assert.equal(W.extrairHtml(`Aqui está:\n\`\`\`html\n${pagina}\n\`\`\`\nGostou?`), pagina);
  assert.equal(W.extrairHtml(`\`\`\`html\n${pagina}`), pagina, 'a resposta cortada (sem fechar o bloco)');
  assert.equal(W.extrairHtml(pagina), pagina);
  const pedaco = W.extrairHtml('```\n<main><h1>Padaria</h1></main>\n```');
  assert.match(pedaco, /^<!doctype html>[\s\S]*<main><h1>Padaria<\/h1><\/main>[\s\S]*<\/html>$/);
  assert.equal(W.extrairHtml('Desculpe, não posso ajudar com isso.'), '');
  assert.equal(W.extrairHtml(''), '');
  assert.equal(W.extrairHtml(`<!doctype html><p>${'x'.repeat(W.MAX_HTML)}</p>`), '', 'grande demais');
  assert.match(W.pedidoDeMudanca(pagina, 'fundo azul'), /^Este é o site atual:\n```html\n<!doctype html>[\s\S]*```\n\nFaça esta mudança e devolva o arquivo inteiro: fundo azul$/);
  assert.match(W.REGRAS_DO_CRIADOR, /Nunca crie uma página que imite um banco/);
});

// ---------------------------------------------------------------------------
// O comando e o servidor deste aparelho
// ---------------------------------------------------------------------------
function pedir(porta, caminho, { metodo = 'GET', host = `127.0.0.1:${porta}` } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: metodo, headers: { host } }, (res) => {
      const partes = []; res.on('data', (d) => partes.push(d)); res.on('end', () => resolve({ status: res.statusCode, cab: res.headers, corpo: Buffer.concat(partes).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('o servidor deste aparelho: só os arquivos do app, a CSP do app e a da prévia, o Host conferido, só GET/HEAD', async (t) => {
  const srv = wc.criarServidor();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const porta = srv.address().port;
  const raiz = await pedir(porta, '/');
  assert.equal(raiz.status, 200);
  assert.equal(raiz.cab['content-security-policy'], wc.CSP_APP);
  assert.match(raiz.cab['content-security-policy'], /connect-src https:\/\/generativelanguage\.googleapis\.com;/, 'a chave só pode ir para o Google');
  assert.match(raiz.cab['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(raiz.cab['x-content-type-options'], 'nosniff');
  assert.equal(raiz.cab['referrer-policy'], 'no-referrer');
  assert.match(raiz.corpo, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self';/);
  const previa = await pedir(porta, '/previa.html');
  assert.equal(previa.cab['content-security-policy'], wc.CSP_PREVIA);
  assert.match(wc.CSP_PREVIA, /connect-src 'none'/, 'o site da prévia não acessa a internet');
  assert.match(wc.CSP_PREVIA, /form-action 'none'/);
  assert.equal((await pedir(porta, '/previa.js')).cab['cross-origin-resource-policy'], 'cross-origin', 'o quadro isolado (origem opaca) carrega o script dele');
  assert.equal((await pedir(porta, '/web.js')).cab['cross-origin-resource-policy'], 'same-origin');
  assert.match((await pedir(porta, '/sw.js')).corpo, /const CACHE = 'gemini-code-web-\d+\.\d+\.\d+';/);
  assert.equal((await pedir(porta, '/icone-192.png')).cab['content-type'], 'image/png');
  for (const ruim of ['/../../etc/passwd', '/%2e%2e/package.json', '/.env', '/src/webCommands.js', '/nada']) assert.equal((await pedir(porta, ruim)).status, 404, ruim);
  assert.equal((await pedir(porta, '/', { host: 'evil.example' })).status, 421, 'outro Host (DNS rebinding)');
  assert.equal((await pedir(porta, '/', { metodo: 'POST' })).status, 405);
  const head = await pedir(porta, '/', { metodo: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.corpo, '');
});

test('exportar: a pasta pronta para publicar (só numa pasta nova ou vazia); o comando e as opções', async () => {
  const pasta = path.join(HOME, 'gemini-web');
  const feitos = wc.exportar(pasta);
  assert.deepEqual(feitos.sort(), [...wc.ARQUIVOS_DO_APP, 'sw.js', 'LEIA-ME.txt'].sort());
  assert.match(fs.readFileSync(path.join(pasta, 'index.html'), 'utf8'), /http-equiv="Content-Security-Policy"/);
  const leiaMe = fs.readFileSync(path.join(pasta, 'LEIA-ME.txt'), 'utf8');
  assert.match(leiaMe, /Netlify Drop/);
  assert.match(leiaMe, /Quem publica este app não vê a\s+chave de ninguém/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(pasta, 'manifest.webmanifest'), 'utf8')).start_url, './');
  assert.throws(() => wc.exportar(pasta), /não está vazia/);
  fs.writeFileSync(path.join(HOME, 'um-arquivo'), 'x');
  assert.throws(() => wc.exportar(path.join(HOME, 'um-arquivo')), /não é uma pasta/);
  assert.throws(() => wc.exportar(path.join(HOME, '.gemini-code', 'web')), /protegida/);
  assert.throws(() => wc.exportar(''), /diga a pasta nova/);
  // o comando
  const r = await wc.executar(['exportar', path.join(HOME, 'outra')]);
  assert.equal(r.codigo, 0);
  assert.match(r.linhas.map((l) => l.texto).join('\n'), /netlify\.com\/drop/);
  assert.equal((await wc.executar(['exportar'])).codigo, 1);
  assert.deepEqual((await wc.executar([])).servir, { porta: 8090, abrir: true });
  assert.deepEqual((await wc.executar(['servir', '--porta', '0', '--sem-abrir'])).servir, { porta: 0, abrir: false });
  assert.equal((await wc.executar(['--porta', 'abc'])).codigo, 1);
  assert.equal((await wc.executar(['apagar-tudo'])).codigo, 1);
  assert.match((await wc.executar(['ajuda'])).linhas.map((l) => l.texto).join('\n'), /gemini-code webapp exportar PASTA/);
});
