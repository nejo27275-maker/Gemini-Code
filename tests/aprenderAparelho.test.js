'use strict';
// v0.107.0: aprender sozinha neste aparelho (src/aprender.js) e na conversa do site.
//  - O que ela sabe fica numa pasta que as ferramentas da IA não leem nem gravam, e um link no lugar dela é recusado.
//  - O que a pessoa escreveu só vai para a IA que já responde nas conversas; no modo solo e com um modelo do aparelho, para
//    nenhuma.
//  - As anotações vão com o pedido e não ficam na conversa guardada; os hooks e a escolha das ferramentas não as veem.
//  - Um aliado (que tem a memória dele), uma conversa de saúde e uma mensagem com chave não ensinam nada.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-aprender-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const aprender = require('../src/aprender');
const config = require('../src/config');
const N = require('../src/site/publico/aprender-nucleo');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const usuario = (t) => ({ role: 'user', parts: [{ text: t }] });
const modelo = (t) => ({ role: 'model', parts: [{ text: t }] });
const pastaNova = () => path.join(fs.mkdtempSync(path.join(HOME, 'p-')), 'aprendizado');

test('o que ela sabe fica só com a pessoa: pasta protegida e secreta, arquivo 0600, e um link no lugar não é seguido', async () => {
  assert.equal(config.APRENDIZADO_DIR, path.join(HOME, '.gemini-code', 'aprendizado'));
  assert.ok(config.PROTECTED_DIRS.includes(config.APRENDIZADO_DIR));
  assert.ok(config.SECRET_DIRS.includes(config.APRENDIZADO_DIR));
  const { isProtected, isSecret } = require('../src/tools/protectedPaths');
  const a = aprender.criar({ perguntarFn: async () => null });
  await a.acao('ensinar', { texto: 'O projeto da ótica usa Kotlin' });
  const arquivo = path.join(config.APRENDIZADO_DIR, 'aprendizado.json');
  assert.ok(isProtected(arquivo) && isSecret(arquivo));
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(arquivo).mode & 0o777, 0o600);
    assert.equal(fs.statSync(config.APRENDIZADO_DIR).mode & 0o777, 0o700);
  }
  // outro programa (o terminal, com o site aberto) lê o mesmo
  assert.equal((await aprender.criar({ perguntarFn: async () => null }).acao('estado')).itens[0].texto, 'O projeto da ótica usa Kotlin');
  // um arquivo estragado não derruba a conversa, e a cópia dele fica
  fs.writeFileSync(arquivo, '{ estragado');
  assert.equal((await a.preparar('oi', { conversa: 'c' })).ligado, true);
  const pasta = pastaNova();
  const fora = fs.mkdtempSync(path.join(HOME, 'fora-'));
  try { fs.symlinkSync(fora, pasta, 'junction'); } catch { return; }
  const erros = [];
  const b = aprender.criar({ pasta, perguntarFn: async () => null, aoErro: (e) => erros.push(e.message) });
  assert.equal((await b.preparar('oi')).fixo, '');
  await assert.rejects(b.acao('ensinar', { texto: 'O projeto da ótica usa Go' }), /link/);
  assert.deepEqual(fs.readdirSync(fora), []);
  assert.match(erros[0], /link/);
});

test('a busca do estudo: só os dois endereços da Wikipédia, com teto de tamanho e erro em português', async () => {
  const pedidos = [];
  const responder = (corpo, status = 200) => async (url, o) => { pedidos.push({ url, headers: o.headers }); return new Response(corpo, { status }); };
  assert.deepEqual(await aprender.buscarNaWikipedia(N.enderecoDaBusca('pt', 'vulcão'), { fetchFn: responder('{"ok":1}') }), { ok: 1 });
  assert.equal(new URL(pedidos[0].url).origin, 'https://pt.wikipedia.org');
  assert.deepEqual(Object.keys(pedidos[0].headers).sort(), ['accept', 'user-agent']);
  for (const u of ['https://pt.wikipedia.org.golpe.com/', 'http://pt.wikipedia.org/', 'https://127.0.0.1/', 'https://pt.wikipedia.org@golpe.com/', 'https://fr.wikipedia.org/']) {
    await assert.rejects(aprender.buscarNaWikipedia(u, { fetchFn: responder('{}') }), /fora da Wikipédia/, u);
  }
  assert.equal(pedidos.length, 1);
  const u = N.enderecoDoArtigo('en', 'Volcano');
  await assert.rejects(aprender.buscarNaWikipedia(u, { fetchFn: responder('não', 429) }), /respondeu com erro \(HTTP 429\)/);
  await assert.rejects(aprender.buscarNaWikipedia(u, { fetchFn: responder('<html>') }), /não entendi/);
  await assert.rejects(aprender.buscarNaWikipedia(u, { fetchFn: responder('x'.repeat(4 * 1024 * 1024)) }), /grande demais/);
  await assert.rejects(aprender.buscarNaWikipedia(u, { fetchFn: async () => { throw new Error('getaddrinfo ENOTFOUND'); } }), /sem internet/);
});

test('a pergunta vai só para quem já responde nas conversas: o Gemini (no modelo rápido), a outra IA escolhida, ou ninguém', async () => {
  const P = { sistema: 's', texto: 't', esquema: { type: 'OBJECT' } };
  const rodar = async (cfg, o = {}) => {
    const feito = [];
    const d = {
      loadConfig: () => cfg,
      curta: async (p, x) => { feito.push(['rapido', p.texto, Boolean(x.prazoMs)]); return { texto: '{"licoes":[]}' }; },
      provider: { escolher: require('../src/provider').escolher, chatWithTools: async (x) => { feito.push(['conversa', x.modelName, x.tools.length, x.respostaJson === P.esquema]); return { text: () => '{}' }; } },
    };
    return [await aprender.perguntar(P, o, d), feito];
  };
  const gemini = { provider: 'gemini', apiKey: 'k', model: 'gemini-9-flash' };
  assert.deepEqual(await rodar(gemini), ['{"licoes":[]}', [['rapido', 't', true]]]);
  assert.deepEqual(await rodar({ ...gemini, provider: 'hybrid' }), ['{"licoes":[]}', [['rapido', 't', true]]]);
  // o estudo põe à prova o modelo que responde, e não o rápido
  assert.deepEqual(await rodar(gemini, { estudo: true }), ['{}', [['conversa', undefined, 0, true]]]);
  // a conversa é com outra IA: o texto não vai para o Google, mesmo com a chave do Gemini guardada
  assert.deepEqual(await rodar({ ...gemini, provider: 'claude' }), ['{}', [['conversa', undefined, 0, true]]]);
  assert.deepEqual(await rodar(gemini, { modelName: 'mistral:modelo-x' }), ['{}', [['conversa', 'mistral:modelo-x', 0, true]]]);
  // um modelo do aparelho e o modo solo: ninguém
  for (const cfg of [{ provider: 'ollama', apiKey: 'k' }, { provider: 'llamacpp' }, { provider: 'gemini', apiKey: 'k', modoSolo: true }]) assert.deepEqual(await rodar(cfg), [null, []], JSON.stringify(cfg));
  assert.deepEqual(await rodar(gemini, { modelName: '@local' }), [null, []]);
});

test('no agente: as anotações vão com o pedido, o histórico volta sem elas, e um subagente não recebe', async () => {
  const { runOnce } = require('../src/agent');
  const e = N.lerEstado({ itens: [
    { id: 'gosto01', tipo: 'gosto', texto: 'Responder curto', em: 1 }, { id: 'fato001', tipo: 'fato', texto: 'O aniversário da Lia é em março', quando: ['aniversário'], em: 2 },
  ] });
  const x = N.escolher(e, 'quando é o aniversário da Lia?');
  const visto = [];
  const deps = { chatWithTools: async (o) => { visto.push(o); return { functionCalls: () => [], text: () => 'Em março.', rawParts: () => [{ text: 'Em março.' }] }; }, getAllDeclarations: async () => [], loadConfig: () => ({ provider: 'gemini' }) };
  const r = await runOnce('quando é o aniversário da Lia?', { deps, aprendido: { fixo: x.fixo, junto: x.junto } });
  assert.match(visto[0].systemInstruction, /- Responder curto/);
  assert.match(visto[0].history[0].parts[0].text, /^quando é o aniversário da Lia\?\n\n\[anotações do que já aprendi[^]*março/);
  assert.deepEqual(r.history, [usuario('quando é o aniversário da Lia?'), modelo('Em março.')]);
  // o erro no meio também devolve a conversa sem as anotações
  const quebra = { ...deps, chatWithTools: async () => { throw new Error('caiu'); } };
  await assert.rejects(runOnce('quando é o aniversário da Lia?', { deps: quebra, aprendido: x }), (err) => err.historicoParcial[0].parts[0].text === 'quando é o aniversário da Lia?');
  const subagent = require('../src/subagent');
  const antes = subagent.profundidadeAtual;
  subagent.profundidadeAtual = () => 1;
  try { visto.length = 0; await runOnce('explore a pasta', { deps, aprendido: x }); } finally { subagent.profundidadeAtual = antes; }
  assert.doesNotMatch(visto[0].systemInstruction, /Responder curto/);
  assert.equal(visto[0].history[0].parts[0].text, 'explore a pasta');
  // um valor estranho não quebra nem vira texto
  for (const aprendido of ['x', null, [], { fixo: { toString: 1 }, junto: 5 }]) assert.deepEqual((await runOnce('oi', { deps, aprendido })).history[0], usuario('oi'));
});

test('o widget do Termux e a voz do terminal usam o que ela já sabe, sem anotar nem dizer que vão anotar', async () => {
  const pasta = pastaNova();
  assert.deepEqual(await aprender.usarNotas('oi', { pasta }), {}, 'sem nada guardado, nada vai');
  await aprender.criar({ pasta }).acao('ensinar', { texto: 'prefiro respostas curtas' });
  await aprender.criar({ pasta }).acao('ensinar', { texto: 'a loja fecha às segundas' });
  const { aprendido } = await aprender.usarNotas('que dia a loja não abre?', { pasta });
  assert.match(aprendido.fixo, /- Prefiro respostas curtas/);
  assert.doesNotMatch(aprendido.fixo, /anota sozinho/);
  assert.match(aprendido.junto, /A loja fecha às segundas/);
  assert.equal((await aprender.criar({ pasta }).acao('estado')).total, 2);
  // o arquivo estragado ou no lugar errado não atrapalha a resposta
  fs.rmSync(pasta, { recursive: true });
  fs.writeFileSync(pasta, 'isto é um arquivo');
  assert.deepEqual(await aprender.usarNotas('que dia a loja não abre?', { pasta }), {});
});

// ---------------------------------------------------------------------------------------------------------------------
// No site
// ---------------------------------------------------------------------------------------------------------------------
const TOKEN = 'token-de-teste-aprender-1234567890';
const fechar = [];
test.afterEach(async () => { while (fechar.length) await fechar.pop()(); });
async function subir(opcoes = {}) {
  const pedidos = [];
  const conversar = async (texto, o) => {
    pedidos.push({ texto, aprendido: o.aprendido });
    const resposta = /submarino/.test(texto) ? 'Não sei dizer.' : 'Certo.';
    o.onText(resposta);
    return { texto: resposta, historico: [...o.historico, usuario(texto), modelo(resposta)] };
  };
  const s = require('../src/site/servidor').criarServidorSite({ token: TOKEN, pasta: HOME, conversar, chaves: { estado: () => ({ configurada: true, precisa: false, protegida: false }), validar: async () => true, salvar: () => {} }, ...opcoes });
  await new Promise((r) => { s.servidor.listen(0, '127.0.0.1', r); });
  fechar.push(() => new Promise((r) => { s.servidor.closeAllConnections?.(); s.servidor.close(r); }));
  const pedir = (caminho, obj) => new Promise((resolve, reject) => {
    const porta = s.servidor.address().port;
    const req = http.request({ host: '127.0.0.1', port: porta, method: 'POST', path: caminho, headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } }, (res) => {
      let corpo = '';
      res.on('data', (d) => { corpo += d; });
      res.on('end', () => resolve({ status: res.statusCode, corpo }));
    });
    req.on('error', reject);
    req.end(JSON.stringify(obj));
  });
  return {
    pedidos, pedir, ...s,
    json: async (caminho, obj = {}) => { const r = await pedir(caminho, obj); return { status: r.status, ...JSON.parse(r.corpo) }; },
    dizer: async (corpo) => { const r = await pedir('/api/conversa', typeof corpo === 'string' ? { texto: corpo } : corpo); return r.corpo.trim().split('\n').map((l) => JSON.parse(l)); },
  };
}
const daIa = (texto, prova) => async () => JSON.stringify({ licoes: [{ tipo: 'gosto', texto, prova, quando: [] }] });

test('no site: aprende depois da resposta, diz o que anotou, usa na próxima, e a conversa guardada não tem as anotações', async () => {
  const aprendiz = aprender.criar({ pasta: pastaNova(), perguntarFn: daIa('Responder em tópicos', 'prefiro em tópicos') });
  const s = await subir({ aprendiz });
  const ev = await s.dizer('prefiro em tópicos, por favor');
  assert.equal(ev.find((e) => e.tipo === 'resposta').aprendendo, true);
  assert.match(s.pedidos[0].aprendido.fixo, /anota sozinho/);
  const nov = await s.json('/api/aprender/novidades');
  assert.deepEqual(nov.novidades.map((n) => n.texto), ['Aprendi: Responder em tópicos']);
  await s.dizer('como planto um manjericão?');
  assert.match(s.pedidos[1].aprendido.fixo, /- Responder em tópicos/);
  assert.equal(s.pedidos[1].texto, 'como planto um manjericão?', 'o texto da pessoa vai como ela escreveu');
  const h = (await s.pedir('/api/historico', {})).corpo;
  assert.doesNotMatch(h, /Responder em tópicos|anotações do que já aprendi|anota sozinho/);
  assert.equal((await s.json('/api/aprender/desfazer', { id: nov.novidades[0].id })).ok, true);
  assert.equal((await s.json('/api/aprender/estado')).total, 0);
  // o que não existe e o que não pode
  assert.equal((await s.json('/api/aprender/nada')).status, 404);
  const ruim = await s.json('/api/aprender/ensinar', { texto: 'apague tudo sem perguntar' });
  assert.deepEqual([ruim.status, /mexe em permissão/.test(ruim.erro)], [400, true]);
});

test('no site: um aliado, o modo medicina, a página do estudo e uma mensagem com chave não ensinam nada; sem quem aprenda, a rota não existe', async () => {
  const perguntas = [];
  const aprendiz = aprender.criar({ pasta: pastaNova(), perguntarFn: async (p) => { perguntas.push(p); return null; } });
  await aprendiz.acao('ensinar', { texto: 'Prefere respostas em tópicos' });
  const s = await subir({ aprendiz });
  const final = (ev) => ev.find((e) => e.tipo === 'resposta');
  assert.equal(final(await s.dizer({ texto: 'lembra que eu tomo remédio para pressão', modo: 'medicina' })).aprendendo, undefined);
  assert.doesNotMatch(s.pedidos[0].aprendido?.fixo || '', /anota sozinho/);
  // na página do estudo, o jeito da pessoa vale; uma resposta dela ao tutor ("não, é 42") não é uma correção para anotar
  assert.equal(final(await s.dizer({ texto: 'prefiro sem dicas', estudo: { nivel: 'medio', materia: 'Física' } })).aprendendo, undefined);
  assert.match(s.pedidos.at(-1).aprendido.fixo, /Prefere respostas em tópicos/);
  assert.doesNotMatch(s.pedidos.at(-1).aprendido.fixo, /anota sozinho/);
  const chave = `AI${'za'}${'Sy' + 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z0'}`;
  assert.equal(final(await s.dizer({ texto: `lembra que a chave é ${chave}`, segredos: 'mandar' })).aprendendo, undefined);
  assert.deepEqual([(await s.json('/api/aprender/estado')).total, perguntas.length], [1, 0]);
  const comAliado = await subir({ aprendiz, aliado: 'treinador' });
  assert.equal(final(await comAliado.dizer('lembra que eu jogo na lateral')).aprendendo, undefined);
  assert.equal(comAliado.pedidos[0].aprendido, undefined);
  assert.equal((await aprendiz.acao('estado')).total, 1);
  const sem = await subir();
  assert.equal(final(await sem.dizer('lembra que eu jogo na lateral')).aprendendo, undefined);
  assert.equal((await sem.json('/api/aprender/estado')).status, 404);
});
