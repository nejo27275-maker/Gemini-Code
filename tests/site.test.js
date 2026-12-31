'use strict';
// v0.48.0: modo site (src/site/servidor.js + src/site/publico/): segurança do servidor local, conversa em eventos,
// confirmações das ferramentas na página e a página de verdade num Chrome/Chromium (pulada sem navegador).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-site-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { criarServidorSite, conversarComAgente, CSP } = require('../src/site/servidor');
const prompt = require('../src/ui/prompt');
const { trabalhado } = require('./trabalho');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = 'token-de-teste-1234567890abcdef';

// v0.52.0: estes testes usam um agente falso; a chave do Gemini (que a página pede quando falta) conta como configurada
const CHAVE_OK = { estado: () => ({ configurada: true, precisa: false }), validar: async () => true, salvar() {} };
async function subir(opcoes = {}) {
  const s = criarServidorSite({ token: TOKEN, chaves: CHAVE_OK, ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  const porta = s.servidor.address().port;
  t_fechar.push(() => new Promise((r) => s.servidor.close(r)));
  return { ...s, porta };
}
const t_fechar = [];
test.afterEach(async () => { while (t_fechar.length) await t_fechar.pop()(); });

/** Pedido HTTP cru (para mandar Host/Origin falsos, coisa que o fetch não deixa). */
function pedir(porta, { metodo = 'GET', caminho = '/', headers = {}, corpo } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: caminho, headers: { host: `127.0.0.1:${porta}`, ...headers } }, (res) => {
      const partes = [];
      res.on('data', (d) => partes.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, corpo: Buffer.concat(partes).toString('utf8') }));
    });
    req.on('error', reject);
    if (corpo !== undefined) req.write(corpo);
    req.end();
  });
}
const api = (porta, caminho, obj, headers = {}) => pedir(porta, {
  metodo: 'POST', caminho, corpo: JSON.stringify(obj),
  headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}`, ...headers },
});
const eventos = (r) => r.corpo.split('\n').filter(Boolean).map((l) => JSON.parse(l));

test('páginas: só os nossos arquivos (voz e chat), com CSP fechada, sem moldura, nosniff e no-referrer', async () => {
  const { porta } = await subir({ conversar: async () => ({ texto: 'x', historico: [] }) });
  assert.match(CSP, /default-src 'none'/);
  assert.match(CSP, /script-src 'self'/);
  assert.match(CSP, /frame-ancestors 'none'/);
  for (const [caminho, marca] of [['/', /<canvas id="orbe"/], ['/chat', /<ol id="mensagens"/]]) {
    const r = await pedir(porta, { caminho });
    assert.equal(r.status, 200, caminho);
    assert.match(r.headers['content-type'], /text\/html/);
    assert.equal(r.headers['content-security-policy'], CSP);
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['referrer-policy'], 'no-referrer');
    assert.match(r.corpo, marca);
    assert.ok(!/<script>/.test(r.corpo) && !/ on[a-z]+="/.test(r.corpo) && !/ style="/.test(r.corpo), `${caminho}: nada de script/estilo inline nem onclick (a CSP bloquearia)`);
    assert.match(r.corpo, /<script src="\/comum\.js"><\/script>/, `${caminho}: usa o comum.js`);
  }
  const paginaChat = (await pedir(porta, { caminho: '/chat' })).corpo;
  assert.doesNotMatch(paginaChat, /<canvas|id="orbe"/i, 'a versão chat não desenha a esfera');
  // v0.53.0: um site só — o chat leva ao modo voz, e o modo voz volta para o chat (v0.99.0: o modo voz também está na
  // versão web, como /voz, então o botão não é mais data-so-celular; o chat.js calcula o endereço pelo G.modo)
  assert.match(paginaChat, /<a id="btn-modo-voz" class="botao-sec" href="\/" aria-label="Modo voz"/);
  assert.match((await pedir(porta, { caminho: '/' })).corpo, /<a id="btn-chat" class="chip" href="\/chat"/);
  for (const c of ['/app.js', '/chat.js', '/comum.js']) assert.match((await pedir(porta, { caminho: c })).headers['content-type'], /javascript/, c);
  for (const c of ['/app.css', '/chat.css']) assert.match((await pedir(porta, { caminho: c })).headers['content-type'], /text\/css/, c);
  for (const c of ['/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/servidor.js', '/publico/app.js', '/api/conversa', '/chat/', '/chat.html', '/index.html']) {
    assert.equal((await pedir(porta, { caminho: c })).status, 404, c);
  }
});

test('API: sem token/token errado 401; outro site (Origin) 403; DNS rebinding (Host) 421; sem CORS; só JSON; tamanho', async () => {
  let chamadas = 0;
  const { porta } = await subir({ conversar: async () => { chamadas++; return { texto: 'x', historico: [] }; } });
  assert.equal((await pedir(porta, { metodo: 'POST', caminho: '/api/conversa', corpo: '{"texto":"oi"}', headers: { 'content-type': 'application/json' } })).status, 401);
  assert.equal((await api(porta, '/api/conversa', { texto: 'oi' }, { authorization: 'Bearer errado' })).status, 401);
  assert.equal((await api(porta, '/api/conversa', { texto: 'oi' }, { authorization: `Bearer ${TOKEN}x` })).status, 401);
  assert.equal((await api(porta, '/api/conversa', { texto: 'oi' }, { origin: 'https://site-malicioso.example' })).status, 403);
  assert.equal((await api(porta, '/api/conversa', { texto: 'oi' }, { host: `malicioso.example:${porta}` })).status, 421, 'DNS rebinding: o Host não é o nosso');
  assert.equal((await pedir(porta, { headers: { host: 'malicioso.example' } })).status, 421, 'nem a página é servida para outro Host');
  const pre = await pedir(porta, { metodo: 'OPTIONS', caminho: '/api/conversa', headers: { origin: `http://127.0.0.1:${porta}`, 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 405);
  assert.equal(pre.headers['access-control-allow-origin'], undefined, 'nunca libera CORS');
  assert.equal((await api(porta, '/api/conversa', { texto: 'oi' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await pedir(porta, { metodo: 'POST', caminho: '/api/conversa', corpo: '{quebrado', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } })).status, 400);
  // v0.59.0: a conversa aceita até 6 MB (a imagem do quadro do criador de design); v0.107.0: o texto, até 100 mil letras
  assert.equal((await api(porta, '/api/conversa', { texto: 'x'.repeat(7 * 1024 * 1024) })).status, 413);
  assert.equal((await api(porta, '/api/historico', { x: 'x'.repeat(70 * 1024) })).status, 413, 'as outras rotas seguem com 64 KB');
  assert.equal((await api(porta, '/api/conversa', { texto: '   ' })).status, 400);
  assert.equal((await api(porta, '/api/conversa', { texto: 'x'.repeat(require('../src/site/servidor').MAX_TEXTO + 1) })).status, 400);
  assert.equal((await pedir(porta, { metodo: 'POST', caminho: '/api/historico', corpo: '{}', headers: { 'content-type': 'application/json' } })).status, 401, 'o histórico também exige a chave');
  assert.equal((await api(porta, '/api/conversa', [1, 2])).status, 400);
  assert.equal((await api(porta, '/api/nada', {})).status, 404);
  assert.equal(chamadas, 0, 'nenhum pedido barrado chegou ao agente');
  assert.equal((await api(porta, '/api/conversa', { texto: 'oi' }, { host: `localhost:${porta}`, origin: `http://localhost:${porta}` })).status, 200, 'localhost na porta certa vale');
});

test('limite por endereço: só a API com a chave conta; os arquivos do site e um pedido sem a chave nunca gastam a cota', async () => {
  const { porta } = await subir({ conversar: async () => ({ texto: 'x', historico: [] }) });
  // de 100 em 100: 250 conexões no mesmo instante passam da fila de espera do Windows e do Mac antes de o site as ver
  const juntos = async (n, fazer) => {
    const r = [];
    while (r.length < n) r.push(...await Promise.all(Array.from({ length: Math.min(100, n - r.length) }, fazer)));
    return r;
  };
  // o app instalado pede todos os arquivos do site de uma vez: nenhum conta
  const arquivos = await juntos(250, () => pedir(porta, { caminho: '/comum.js' }));
  assert.deepEqual([...new Set(arquivos.map((r) => r.status))], [200]);
  assert.equal((await api(porta, '/api/historico', {})).status, 200, 'os arquivos não gastaram a cota da API');
  // uma página de fora, sem a chave, não tranca a pessoa fora do próprio site
  const deFora = await juntos(250, () => pedir(porta, { metodo: 'POST', caminho: '/api/historico', corpo: '{}', headers: { 'content-type': 'application/json' } }));
  assert.deepEqual([...new Set(deFora.map((r) => r.status))], [401]);
  assert.equal((await api(porta, '/api/historico', {})).status, 200, 'os pedidos sem a chave não gastaram a cota');
  // um laço desgovernado com a chave é freado (100 por segundo; 350 de uma vez passam disso em qualquer janela)
  const rajada = await juntos(350, () => api(porta, '/api/historico', {}));
  const negados = rajada.filter((r) => r.status === 429);
  assert.ok(negados.length >= 1, 'a rajada com a chave foi freada');
  assert.ok(Number(negados[0].headers['retry-after']) >= 1, 'diz quando tentar de novo');
  assert.ok(rajada.every((r) => r.status === 200 || r.status === 429));
});

test('conversa: eventos em ordem (pensando, ferramenta, parciais, resposta, fim); histórico entre mensagens; limpar', async () => {
  const historicos = [];
  const { porta } = await subir({
    conversar: async (texto, { historico, onText, onFerramenta }) => {
      historicos.push(historico.length);
      onFerramenta('web_fetch');
      onText('Olá, ');
      onText('mundo\u001b[2J');
      return { texto: `resposta a "${texto}"`, historico: [...historico, { role: 'user' }, { role: 'model' }] };
    },
  });
  let r = await api(porta, '/api/conversa', { texto: 'primeira' });
  assert.match(r.headers['content-type'], /application\/x-ndjson/);
  // v0.73.0: o filtro de palavrões segura o fim de uma palavra até o próximo pedaço: os parciais podem vir em mais
  // pedaços, com o mesmo texto
  const tipos = eventos(r).map((e) => e.tipo);
  assert.deepEqual(tipos.filter((t, i) => t !== 'parcial' || tipos[i - 1] !== 'parcial'), ['estado', 'ferramenta', 'parcial', 'resposta', 'fim']);
  assert.equal(eventos(r).filter((e) => e.tipo === 'parcial').map((e) => e.texto).join(''), 'Olá, mundo\u001b[2J');
  assert.equal(eventos(r)[1].nome, 'web_fetch');
  assert.equal(eventos(r).find((e) => e.tipo === 'resposta').texto, 'resposta a "primeira"');
  await api(porta, '/api/conversa', { texto: 'segunda' });
  assert.deepEqual(historicos, [0, 2], 'a segunda mensagem leva o histórico da primeira');
  assert.equal((await api(porta, '/api/limpar', {})).status, 200);
  await api(porta, '/api/conversa', { texto: 'terceira' });
  assert.deepEqual(historicos, [0, 2, 0]);
});

test('uma conversa por vez (409); erro do agente vira evento de erro, e a próxima funciona', async () => {
  let liberar;
  let vez = 0;
  const { porta } = await subir({
    conversar: async () => {
      vez++;
      if (vez === 1) { await new Promise((r) => { liberar = r; }); return { texto: 'demorada', historico: [] }; }
      if (vez === 2) throw new Error('modelo fora do ar');
      return { texto: 'ok', historico: [] };
    },
  });
  const primeira = api(porta, '/api/conversa', { texto: 'longa' });
  await dormir(80);
  assert.equal((await api(porta, '/api/conversa', { texto: 'outra' })).status, 409);
  assert.equal((await api(porta, '/api/limpar', {})).status, 409);
  liberar();
  assert.equal(eventos(await primeira).find((e) => e.tipo === 'resposta').texto, 'demorada');
  const erro = eventos(await api(porta, '/api/conversa', { texto: 'x' }));
  assert.deepEqual(erro.map((e) => e.tipo), ['estado', 'erro', 'fim']);
  assert.match(erro[1].texto, /modelo fora do ar/);
  assert.equal(eventos(await api(porta, '/api/conversa', { texto: 'y' })).find((e) => e.tipo === 'resposta').texto, 'ok');
});

test('v0.83.0: o erro do Gemini chega à página com a frase curta (o que houve e o que fazer) e pede a chave só quando é a chave', async () => {
  const { erroDaApi } = require('../src/gemini');
  const restrita = { error: { code: 403, status: 'PERMISSION_DENIED', message: 'Requests to this API generativelanguage.googleapis.com method google.ai.generativelanguage.v1beta.GenerativeService.StreamGenerateContent are blocked.', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_SERVICE_BLOCKED' }] } };
  const dia = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded ... limit: 50. Please retry in 33s.', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '50' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33s' }] } };
  let vez = 0;
  const { porta } = await subir({
    conversar: async () => {
      vez++;
      throw erroDaApi({ status: vez === 1 ? 403 : 429, data: vez === 1 ? restrita : dia, model: 'gemini-3.6-flash', contexto: 'Erro ao chamar o modelo (streaming)' });
    },
  });
  const e1 = eventos(await api(porta, '/api/conversa', { texto: 'oi' })).find((e) => e.tipo === 'erro');
  assert.match(e1.texto, /^Erro: A chave está restrita a outras APIs, e a do Gemini não está na lista\. .*Generative Language API.*página Chaves/);
  assert.doesNotMatch(e1.texto, /\[Gemini\]|Mensagem original|HTTP 403/, 'sem o cabeçalho técnico do terminal');
  assert.equal(e1.chave, true, 'a página mostra de novo o campo da chave');
  const e2 = eventos(await api(porta, '/api/conversa', { texto: 'oi' })).find((e) => e.tipo === 'erro');
  assert.match(e2.texto, /^Erro: A cota do dia desse modelo acabou\. Ela volta à meia-noite do horário do Pacífico/);
  assert.equal(e2.chave, undefined, 'a cota não é a chave');
});

/** Lê os eventos conforme chegam (para responder uma pergunta no meio da conversa). */
function conversaAoVivo(porta, texto, aoEvento) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, method: 'POST', path: '/api/conversa', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } }, (res) => {
      let buf = '';
      const todos = [];
      res.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { const ev = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); todos.push(ev); aoEvento(ev, req); }
      });
      res.on('end', () => resolve(todos));
      res.on('error', () => resolve(todos)); // a "página" fechou no meio (de propósito, num dos testes)
    });
    req.on('error', () => resolve([]));
    req.end(JSON.stringify({ texto }));
  });
}

test('confirmação de ferramenta na página: a pergunta chega (sem códigos de terminal), "s" volta para o agente', async () => {
  const respostas = [];
  const { porta } = await subir({
    conversar: async () => {
      respostas.push(await prompt.ask('\n[gemini-code/computador] O agente quer digitar: "oi\u001b[2J".\nPermitir? (s/n) '));
      return { texto: respostas[0] === 's' ? 'digitado' : 'cancelado', historico: [] };
    },
  });
  const todos = await conversaAoVivo(porta, 'digita oi', async (ev) => {
    if (ev.tipo !== 'pergunta') return;
    assert.match(ev.texto, /O agente quer digitar: "oi\\x1B\[2J"/, 'o texto passa por paraExibir');
    assert.equal((await api(porta, '/api/confirmar', { id: 'nao-existe', resposta: 's' })).status, 404);
    assert.equal((await api(porta, '/api/confirmar', { id: ev.id, resposta: 's' })).status, 200);
  });
  assert.deepEqual(respostas, ['s']);
  assert.equal(todos.find((e) => e.tipo === 'resposta').texto, 'digitado');
});

test('confirmação sem resposta expira em "não"; página fechada no meio responde "não" na hora', async () => {
  const respostas = [];
  const { porta } = await subir({
    prazoPerguntaMs: 150,
    conversar: async () => {
      respostas.push(await prompt.ask('Permitir? (s/n) '));
      return { texto: 'fim', historico: [] };
    },
  });
  const todos = await conversaAoVivo(porta, 'x', () => {});
  assert.deepEqual(respostas, ['']);
  assert.ok(todos.some((e) => e.tipo === 'pergunta-expirou'));
  // página fecha antes de responder
  const s2 = await subir({
    conversar: async () => { await dormir(150); respostas.push(await prompt.ask('Permitir? (s/n) ')); return { texto: 'fim', historico: [] }; },
  });
  await conversaAoVivo(s2.porta, 'y', (ev, req) => { if (ev.tipo === 'estado') req.destroy(); });
  await dormir(400);
  assert.deepEqual(respostas, ['', ''], 'ninguém para responder = "não", sem esperar o prazo');
});

test('conversarComAgente: o agente de sempre ou um aliado (instruções, ferramentas e alerta de saúde)', async () => {
  const chamadas = [];
  const runOnce = async (texto, opts) => { chamadas.push({ texto, opts }); return { text: 'resposta', history: [...(opts.history || []), 'x'] }; };
  const conv = conversarComAgente({ runOnce });
  const onText = () => {};
  const onFerramenta = () => {};
  const r = await conv('oi', { historico: ['h'], onText, onFerramenta, onAlerta: () => {} });
  assert.deepEqual(r, { texto: 'resposta', historico: ['h', 'x'] });
  assert.equal(chamadas[0].opts.onText, onText);
  assert.equal(chamadas[0].opts.onFerramenta, onFerramenta);
  const pa = require('../src/personalAgents');
  const store = pa.createPersonalAgentStore({ dir: path.join(HOME, 'aliados') });
  store.criar({ name: 'saude', description: 'teste', instructions: 'Você é o assistente de saúde de teste.', tools: 'saude', memory: 'off' });
  const alertas = [];
  const convAliado = conversarComAgente({ aliado: { store, agente: store.carregar('saude') }, runOnce });
  await convAliado('estou com dor no peito forte', { historico: [], onText, onFerramenta, onAlerta: (t) => alertas.push(t) });
  const o = chamadas[1].opts;
  assert.match(o.extraSystemInstruction, /assistente de saúde de teste/);
  assert.ok(o.allowedTools.includes('saude_registrar'));
  assert.equal(alertas.length, 1);
  assert.match(alertas[0], /192/);
});

// ---------------------------------------------------------------------------
// v0.48.1: "Parar" de verdade
// ---------------------------------------------------------------------------
/** Agente falso que trabalha até alguém mandar parar. */
const ateParar = (vistos) => async (texto, { historico, signal }) => {
  vistos.push(signal);
  if (texto !== 'longa') return { texto: 'ok', historico: [...historico, 'turno'] };
  await new Promise((r) => signal.addEventListener('abort', r, { once: true }));
  return { texto: '(interrompido por você)', historico: [...historico, 'parado'], interrompido: true };
};

test('Parar: /api/parar para a conversa no meio, a resposta vem marcada e a próxima mensagem funciona', async () => {
  const vistos = [];
  const { porta } = await subir({ conversar: ateParar(vistos) });
  assert.deepEqual(JSON.parse((await api(porta, '/api/parar', {})).corpo), { ok: true, parando: false }, 'sem conversa, nada a parar');
  const conversa = api(porta, '/api/conversa', { texto: 'longa' });
  await dormir(80);
  assert.equal((await pedir(porta, { metodo: 'POST', caminho: '/api/parar', corpo: '{}', headers: { 'content-type': 'application/json' } })).status, 401, 'parar também exige a chave');
  assert.equal(vistos[0].aborted, false);
  assert.deepEqual(JSON.parse((await api(porta, '/api/parar', {})).corpo), { ok: true, parando: true });
  const evs = eventos(await conversa);
  assert.deepEqual(evs.map((e) => e.tipo), ['estado', 'resposta', 'fim']);
  assert.equal(evs[1].interrompido, true);
  assert.equal(vistos[0].aborted, true);
  const depois = eventos(await api(porta, '/api/conversa', { texto: 'outra' }));
  const resposta = depois.find((e) => e.tipo === 'resposta');
  assert.equal(resposta.texto, 'ok');
  assert.equal(resposta.interrompido, undefined);
  assert.equal(vistos[1].aborted, false, 'cada conversa tem o seu "Parar"');
});

test('Parar: a página fechou no meio — o agente é parado e o servidor fica livre', async () => {
  const vistos = [];
  const { porta } = await subir({ conversar: ateParar(vistos) });
  await conversaAoVivo(porta, 'longa', (ev, req) => { if (ev.tipo === 'estado') req.destroy(); });
  for (let i = 0; i < 40 && !(vistos[0] && vistos[0].aborted); i++) await dormir(25);
  assert.equal(vistos[0].aborted, true, 'ninguém olhando: o agente para');
  for (let i = 0; i < 40; i++) {
    const r = await api(porta, '/api/conversa', { texto: 'outra' });
    if (r.status === 200) { assert.equal(eventos(r).find((e) => e.tipo === 'resposta').texto, 'ok'); return; }
    await dormir(25);
  }
  assert.fail('o servidor continuou ocupado depois de parar');
});

test('Parar: com uma pergunta aberta, ela vira "não" na hora; perguntas depois do "Parar" nem aparecem', async () => {
  const respostas = [];
  const { porta } = await subir({
    prazoPerguntaMs: 60000,
    conversar: async () => {
      respostas.push(await prompt.ask('Permitir A? (s/n) '));
      respostas.push(await prompt.ask('Permitir B? (s/n) '));
      return { texto: 'fim', historico: [] };
    },
  });
  const inicio = Date.now();
  const todos = await conversaAoVivo(porta, 'x', async (ev) => { if (ev.tipo === 'pergunta') await api(porta, '/api/parar', {}); });
  assert.deepEqual(respostas, ['', '']);
  assert.equal(todos.filter((e) => e.tipo === 'pergunta').length, 1, 'a 2ª pergunta não chegou à página');
  assert.ok(Date.now() - inicio < 10000, 'não esperou o prazo de 60 s');
});

test('Parar: conversarComAgente repassa o signal ao agente e marca a resposta interrompida', async () => {
  const ctrl = new AbortController();
  let visto;
  const runOnce = async (texto, opts) => { visto = opts.signal; return { text: '(interrompido por você)', history: ['h'], interrompido: true }; };
  const r = await conversarComAgente({ runOnce })('oi', { historico: [], onText() {}, onFerramenta() {}, onAlerta() {}, signal: ctrl.signal });
  assert.equal(visto, ctrl.signal);
  assert.deepEqual(r, { texto: '(interrompido por você)', historico: ['h'], interrompido: true });
});

// ---------------------------------------------------------------------------
// A página de verdade num Chrome/Chromium (o do CI do GitHub ou o desta máquina)
// ---------------------------------------------------------------------------
const { acharNavegador } = require('../src/navegador');
const pular = acharNavegador() ? false : 'nenhum Chrome/Chromium instalado';

test('navegador real: a página sobe sem erro, a esfera desenha e uma mensagem digitada volta respondida', { skip: pular }, async (t) => {
  const { criarFerramenta } = require('../src/tools/browserTools');
  const recebidas = [];
  const s = await subir({ conversar: async (texto) => { recebidas.push(texto); return { texto: `Resposta falsa para: ${texto}`, historico: [] }; } });
  const f = criarFerramenta({ ask: async () => 's', loadConfig: () => ({ navegadorPermitirLocal: true }) });
  t.after(() => f.encerrar());
  let r = await f.execute('browser', { acao: 'abrir', url: s.endereco() });
  assert.match(r, /Toque no microfone para falar/i, 'o script da página rodou (CSP deixou)');
  assert.ok(!r.includes(TOKEN), 'a chave sai da barra de endereço');
  const n = (/\[(\d+)\] campo text "Mensagem para o agente"/.exec(r) || [])[1];
  assert.ok(n, r);
  await f.execute('browser', { acao: 'digitar', elemento: Number(n), texto: 'olá, tudo bem?', enviar: true });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Resposta falsa para: olá, tudo bem?', segundos: 10 });
  assert.match(r, /apareceu na página/);
  assert.deepEqual(recebidas, ['olá, tudo bem?']);
});

test('navegador real: enquanto o agente trabalha o microfone vira "Parar", e parar funciona', { skip: pular }, async (t) => {
  const { criarFerramenta } = require('../src/tools/browserTools');
  const vistos = [];
  const s = await subir({ conversar: ateParar(vistos) });
  const f = criarFerramenta({ ask: async () => 's', loadConfig: () => ({ navegadorPermitirLocal: true }) });
  t.after(() => f.encerrar());
  let r = await f.execute('browser', { acao: 'abrir', url: s.endereco() });
  assert.match(r, /\[\d+\] botão "Falar \(espaço\)"/, r);
  const campo = (/\[(\d+)\] campo text "Mensagem para o agente"/.exec(r) || [])[1];
  await f.execute('browser', { acao: 'digitar', elemento: Number(campo), texto: 'longa', enviar: true });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Pensando', segundos: 10 });
  const parar = (/\[(\d+)\] botão "Parar \(Esc\)"/.exec(r) || [])[1];
  assert.ok(parar, `o botão vira "Parar": ${r}`);
  await f.execute('browser', { acao: 'clicar', elemento: Number(parar) });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Parado', segundos: 10 });
  assert.match(r, /"Parado" apareceu na página/, r);
  assert.equal(vistos[0].aborted, true, 'o servidor parou o agente');
  assert.match(r, /\[\d+\] botão "Falar \(espaço\)"/, 'o botão volta a ser o microfone');
});

// ---------------------------------------------------------------------------
// v0.49.0: versão chat, histórico ao recarregar e o Markdown seguro (comum.js)
// ---------------------------------------------------------------------------
const { paraExibicao, AVISO_INTERROMPIDO } = require('../src/site/servidor');

test('histórico para a página: falas, respostas e ferramentas; nada de resultado de ferramenta, pensamento ou hook', () => {
  assert.equal(AVISO_INTERROMPIDO, require('../src/agent').AVISO_INTERROMPIDO, 'o mesmo aviso do agente');
  const h = [
    { role: 'user', parts: [{ text: 'oi\n\n[contexto adicionado por hook do usuário]\nsegredo do hook' }] },
    { role: 'model', parts: [{ text: 'Vou ver.' }, { functionCall: { name: 'read_file', args: {} } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: { result: 'conteúdo do arquivo' } } }] },
    { role: 'model', parts: [{ text: 'pensando alto', thought: true }, { functionCall: { name: 'browser', args: {} } }, { functionCall: { name: 'read_file', args: {} } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'browser', response: {} } }, { functionResponse: { name: 'read_file', response: {} } }] },
    { role: 'user', parts: [{ text: '[hook Stop do usuário] A tarefa ainda não terminou' }] },
    { role: 'model', parts: [{ text: 'Pronto: o arquivo diz **oi**.\u202e' }] },
    { role: 'user', parts: [{ text: '[...histórico do meio da conversa foi omitido para economizar contexto...]' }] },
    { role: 'user', parts: [{ text: 'faz outra coisa' }] },
    { role: 'model', parts: [{ text: AVISO_INTERROMPIDO }] },
    null, { role: 'model' }, { role: 'user', parts: [{ text: '   ' }] },
  ];
  const m = paraExibicao(h);
  assert.deepEqual(m, [
    { quem: 'voce', texto: 'oi' },
    { quem: 'agente', texto: 'Vou ver.\n\nPronto: o arquivo diz **oi**.', ferramentas: ['read_file', 'browser'] },
    { quem: 'aviso', texto: 'O meio desta conversa foi resumido para caber.' },
    { quem: 'voce', texto: 'faz outra coisa' },
    { quem: 'agente', texto: '', interrompido: true },
  ]);
  assert.ok(!JSON.stringify(m).includes('conteúdo do arquivo') && !JSON.stringify(m).includes('pensando alto') && !JSON.stringify(m).includes('segredo do hook'));
  assert.equal(paraExibicao(Array.from({ length: 500 }, (_, i) => ({ role: 'user', parts: [{ text: `m${i}` }] }))).length, 200, 'só as últimas 200');
  assert.deepEqual(paraExibicao(undefined), []);
});

test('/api/historico: a conversa volta para a página (e diz se ainda está respondendo e com qual aliado)', async () => {
  let liberar;
  const { porta } = await subir({
    aliado: 'central\u202e',
    conversar: async (texto, { historico }) => {
      if (texto === 'longa') await new Promise((r) => { liberar = r; });
      return { texto: `resposta a ${texto}`, historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: `resposta a ${texto}` }] }] };
    },
  });
  const vazio = JSON.parse((await api(porta, '/api/historico', {})).corpo);
  assert.deepEqual({ mensagens: vazio.mensagens, ocupado: vazio.ocupado, aliado: vazio.aliado }, { mensagens: [], ocupado: false, aliado: 'central' }, 'controle de direção (que reordena o texto) sai');
  await api(porta, '/api/conversa', { texto: 'primeira' });
  const longa = api(porta, '/api/conversa', { texto: 'longa' });
  await dormir(60);
  const durante = JSON.parse((await api(porta, '/api/historico', {})).corpo);
  assert.equal(durante.ocupado, true);
  // v0.99.0: a resposta vem com a chave dela (as reações da página seguem a resposta, não a posição do balão)
  const semChave = (m) => { const y = { ...m }; delete y.chave; return y; };
  assert.deepEqual(durante.mensagens.map(semChave), [{ quem: 'voce', texto: 'primeira' }, { quem: 'agente', texto: 'resposta a primeira' }]);
  assert.match(durante.mensagens[1].chave, require('../src/site/publico/conversas-nucleo').CHAVE_RESPOSTA_OK);
  assert.equal('chave' in durante.mensagens[0], false, 'a sua fala não tem chave');
  liberar();
  await longa;
  const depois = JSON.parse((await api(porta, '/api/historico', {})).corpo);
  assert.equal(depois.ocupado, false);
  assert.equal(depois.mensagens.length, 4);
  await api(porta, '/api/limpar', {});
  assert.deepEqual(JSON.parse((await api(porta, '/api/historico', {})).corpo).mensagens, []);
});

/** Os scripts da página num contexto isolado, sem navegador, na ordem em que ela os carrega: só as funções puras. */
function carregarComum() {
  const vm = require('vm');
  const ctx = { URL, TextDecoder, setTimeout, clearTimeout };
  ctx.window = ctx; // como no navegador: window é o global
  // v0.107.0: o Markdown e as contas moram em arquivos próprios (toda página que mostra uma resposta os carrega)
  for (const arq of ['comum.js', 'markdown-nucleo.js', 'formula-nucleo.js']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', arq), 'utf8'), ctx);
  return ctx.window.GeminiSite;
}
/** Todos os nós (blocos e inline) de uma análise, para conferir que só existem tipos conhecidos. */
function nos(blocos) {
  const out = [];
  const inl = (xs) => { for (const x of xs || []) { out.push(x.t); inl(x.filhos); } };
  for (const b of blocos) {
    out.push(b.tipo);
    inl(b.inline);
    if (b.blocos) out.push(...nos(b.blocos));
    for (const it of b.itens || []) out.push(...nos(it.blocos)); // v0.107.0: o item da lista tem blocos dentro
    for (const c of b.cabecalho || []) inl(c);
    for (const l of b.linhas || []) for (const c of l) inl(c);
  }
  return out;
}

// v0.115.0: a pergunta do terminal ("(s/n/sempre)") vira botões na página, e o campo de escrever só vem quando ela pede outra coisa
test('a pergunta do agente na página: tira o "(s/n)" do fim e a marca do programa, e diz se aceita "sempre" ou se pede um texto', () => {
  const { lerPergunta } = carregarComum();
  const ler = (t) => ({ ...lerPergunta(t) }); // o objeto vem de outro contexto (vm)
  assert.deepEqual(ler('\n[gemini-code] Rodar comando?\n  npm test\n(s/n) '), { texto: 'Rodar comando?\n  npm test', sempre: false, campo: false });
  assert.deepEqual(ler('\n[gemini-code/google] A IA quer ver a agenda.\nPermitir? (s/n/sempre) '), { texto: 'A IA quer ver a agenda.\nPermitir?', sempre: true, campo: false });
  assert.deepEqual(ler('Qual contato?\n1) Ana\n2) Bia\nNúmero (0 cancela): '), { texto: 'Qual contato?\n1) Ana\n2) Bia\nNúmero (0 cancela):', sempre: false, campo: true });
  // o que o comando ou a página de fora escreve no meio não muda os botões: só vale o fim, que é nosso
  assert.deepEqual(ler('[gemini-code] Rodar comando?\n  echo "Permitir? (s/n/sempre)"\n(s/n) '), { texto: 'Rodar comando?\n  echo "Permitir? (s/n/sempre)"', sempre: false, campo: false });
  assert.equal(ler('[banco] Transferir? (s/n)').texto, '[banco] Transferir?', 'só a nossa marca sai');
  for (const ruim of [undefined, null, {}, 7, '']) assert.deepEqual(ler(ruim), { texto: '', sempre: false, campo: true }, 'sem pergunta que se entenda, ninguém permite sem querer');
});

test('Markdown seguro: blocos e ênfases do dia a dia', () => {
  const { analisarMarkdown: md } = carregarComum();
  const simples = (x) => JSON.parse(JSON.stringify(x)); // os objetos vêm de outro contexto (vm)
  assert.deepEqual(simples(md('# Título\n\nUm **negrito**, um *itálico*, ~~riscado~~ e `código`.\nNova linha.')), [
    { tipo: 'titulo', nivel: 1, inline: [{ t: 'texto', v: 'Título' }] },
    { tipo: 'paragrafo', inline: [
      { t: 'texto', v: 'Um ' }, { t: 'negrito', filhos: [{ t: 'texto', v: 'negrito' }] }, { t: 'texto', v: ', um ' },
      { t: 'italico', filhos: [{ t: 'texto', v: 'itálico' }] }, { t: 'texto', v: ', ' }, { t: 'riscado', filhos: [{ t: 'texto', v: 'riscado' }] },
      { t: 'texto', v: ' e ' }, { t: 'codigo', v: 'código' }, { t: 'texto', v: '.' }, { t: 'quebra' }, { t: 'texto', v: 'Nova linha.' },
    ] },
  ]);
  // nome_com_sublinhado e 2 * 3 * 4 não viram itálico; \* escapa; *** é negrito + itálico
  assert.deepEqual(simples(md('use nome_da_variavel e 2 * 3 * 4 e \\*literal\\*')[0].inline), [{ t: 'texto', v: 'use nome_da_variavel e 2 * 3 * 4 e *literal*' }]);
  assert.deepEqual(simples(md('***forte***')[0].inline), [{ t: 'negrito', filhos: [{ t: 'italico', filhos: [{ t: 'texto', v: 'forte' }] }] }]);
  // código: cercado, com a língua; ainda aberto (a resposta chegando) também vira código; nada dentro é interpretado
  assert.deepEqual(simples(md('```js\nconst a = **1**;\n```\ndepois')), [
    { tipo: 'codigo', lingua: 'js', texto: 'const a = **1**;', aberto: false },
    { tipo: 'paragrafo', inline: [{ t: 'texto', v: 'depois' }] },
  ]);
  assert.deepEqual(simples(md('~~~\nmeio')), [{ tipo: 'codigo', lingua: '', texto: 'meio', aberto: true }]);
  // listas: ordenada com sublista e continuação; tarefas; numeração que não começa em 1
  const l = simples(md('Passos:\n1. um\n2. dois\n   - dois-a\n   continua\n\n3. três\n\n- [x] feito\n- [ ] falta\n\n5. cinco'));
  assert.deepEqual(l.map((b) => b.tipo), ['paragrafo', 'lista', 'lista', 'lista']);
  // v0.107.0: a sublista (e o que vier: código, tabela, outro parágrafo) mora dentro do item, e não solta ao lado dele
  assert.equal(l[1].ordenada, true);
  assert.deepEqual(l[1].itens.map((i) => i.numero), [1, 2, 3]);
  assert.deepEqual(l[1].itens.map((i) => i.blocos.map((b) => b.tipo)), [['paragrafo'], ['paragrafo', 'lista'], ['paragrafo']]);
  const sub = l[1].itens[1].blocos[1];
  assert.equal(sub.ordenada, false);
  assert.deepEqual(sub.itens.map((i) => i.blocos), [[{ tipo: 'paragrafo', inline: [{ t: 'texto', v: 'dois-a' }, { t: 'quebra' }, { t: 'texto', v: 'continua' }] }]]);
  assert.deepEqual(l[2].itens.map((i) => i.marcado), [true, false]);
  assert.equal(l[3].itens[0].numero, 5);
  // tabela com alinhamento; citação; régua
  const t = simples(md('| A | B | C |\n|:--|:-:|--:|\n| 1 | `x\\|y` | **3** |\n\n> citação\n> > dentro\n\n---'));
  assert.deepEqual(t.map((b) => b.tipo), ['tabela', 'citacao', 'regua']);
  assert.deepEqual(t[0].alinhamentos, ['', 'centro', 'direita']);
  assert.deepEqual(t[0].linhas[0][1], [{ t: 'codigo', v: 'x\\|y' }]);
  assert.deepEqual(t[1].blocos.map((b) => b.tipo), ['paragrafo', 'citacao']);
});

test('v0.105.0: listas preservam números explícitos e <br> em células vira quebra real', () => {
  const G = carregarComum();
  const simples = (x) => JSON.parse(JSON.stringify(x));
  const arvore = (n) => ({ ...n, childNodes: n.childNodes || [], append(...xs) { this.childNodes.push(...xs); } });
  const doc = {
    createElement: (tag) => arvore({ tag, childNodes: [] }),
    createTextNode: (text) => arvore({ tag: '#text', textContent: text, childNodes: [] }),
    createDocumentFragment: () => arvore({ tag: '#fragment', childNodes: [] }),
  };
  for (const [entrada, esperado] of [['2. primeiro\n7. segundo', [2, 7]], ['7. primeiro\n2. segundo', [7, 2]]]) {
    const bloco = G.analisarMarkdown(entrada)[0];
    const ol = G.montarMarkdown([bloco], doc).childNodes[0];
    assert.equal(ol.start, esperado[0] === 1 ? undefined : esperado[0]);
    assert.deepEqual(ol.childNodes.map((li) => li.value === undefined ? null : li.value), [null, esperado[1]]);
  }
  const tabela = G.analisarMarkdown('| A | B |\n|---|---|\n| antes<br>depois | <br/>fim |')[0];
  assert.deepEqual(simples(tabela.linhas[0][0]), [{ t: 'texto', v: 'antes' }, { t: 'quebra' }, { t: 'texto', v: 'depois' }]);
  assert.deepEqual(simples(tabela.linhas[0][1]), [{ t: 'quebra' }, { t: 'texto', v: 'fim' }]);
  const renderizada = G.montarMarkdown([tabela], doc);
  const celula = renderizada.childNodes[0].childNodes[0].childNodes[1].childNodes[0].childNodes[0];
  assert.deepEqual(celula.childNodes.map((n) => n.tag), ['#text', 'br', '#text']);
});

test('Markdown seguro: links só http/https, domínio de verdade à mostra, e nada vira HTML', () => {
  const { analisarMarkdown: md, linkSeguro } = carregarComum();
  const simples = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(simples(md('[site](https://exemplo.com/a_(b)) e https://x.com/caminho. Fim')[0].inline), [
    { t: 'link', href: 'https://exemplo.com/a_(b)', nu: false, filhos: [{ t: 'texto', v: 'site' }] },
    { t: 'texto', v: ' e ' },
    { t: 'link', href: 'https://x.com/caminho', nu: true, filhos: [{ t: 'texto', v: 'https://x.com/caminho' }] },
    { t: 'texto', v: '. Fim' },
  ]);
  // javascript:, data:, file: e afins: fica só o texto, sem link
  for (const perigoso of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'vbscript:x', '//evil.example/x']) {
    const r = simples(md(`[clique](${perigoso})`)[0].inline);
    assert.ok(!r.some((n) => n.t === 'link'), perigoso);
    assert.equal(linkSeguro(perigoso), '', perigoso);
  }
  assert.equal(linkSeguro('https://banco.example@evil.example/'), 'https://banco.example@evil.example/', 'aceito, mas a página mostra o domínio de verdade');
  // imagem: não carrega nada de fora — vira link com o texto alternativo
  assert.deepEqual(simples(md('![gato](https://img.example/g.png)')[0].inline), [{ t: 'link', href: 'https://img.example/g.png', nu: false, filhos: [{ t: 'texto', v: 'gato' }] }]);
  // HTML e scripts ficam como texto puro (um endereço https solto no meio vira link comum, e só ele)
  const hostil = simples(md('<script>alert(1)</script> <img src=x onerror=alert(1)> <a href="javascript:x">a</a>\n\n<iframe src="https://x"></iframe>'));
  assert.ok(nos(hostil).every((t) => ['paragrafo', 'texto', 'quebra', 'link'].includes(t)), JSON.stringify(nos(hostil)));
  assert.equal(hostil[0].inline.length, 1, 'o primeiro parágrafo é um texto só, tal e qual');
  assert.equal(hostil[0].inline[0].v, '<script>alert(1)</script> <img src=x onerror=alert(1)> <a href="javascript:x">a</a>');
  assert.deepEqual(hostil[1].inline.filter((n) => n.t === 'link').map((n) => n.href), ['https://x/']);
  const tipos = new Set(['paragrafo', 'titulo', 'regua', 'codigo', 'citacao', 'lista', 'tabela', 'texto', 'quebra', 'negrito', 'italico', 'riscado', 'link']);
  assert.ok(nos(md('# a\n- b\n> c\n```\nd\n```\n|e|f|\n|-|-|\n|g|h|\n**i** *j* ~~k~~ `l` [m](https://n.o)')).every((t) => tipos.has(t)));
});

test('Markdown seguro: texto hostil ou enorme não trava a página', () => {
  const { analisarMarkdown: md } = carregarComum();
  const casos = [
    '*a '.repeat(30000), '**a '.repeat(30000), '_'.repeat(100000), '`'.repeat(50000), '['.repeat(50000) + ']('.repeat(20000),
    '> '.repeat(5000) + 'x', '- '.repeat(20000), '|'.repeat(50000) + '\n|-|\n', 'https://'.repeat(20000), '*'.repeat(100000),
    Array.from({ length: 20000 }, (_, i) => `${' '.repeat(i % 12)}- item ${i}`).join('\n'), '~~a '.repeat(30000),
  ];
  for (const c of casos) {
    const inicio = trabalhado();
    md(c);
    assert.ok(trabalhado() - inicio < 2000, `demorou ${trabalhado() - inicio} ms: ${c.slice(0, 20)}...`);
  }
  // além de 200 mil caracteres, o resto entra como texto simples
  const grande = md('a'.repeat(250000));
  assert.equal(grande.length, 2);
  assert.equal(grande[1].inline[0].v.length, 50000);
});

test('navegador real: a versão chat — Markdown, ferramenta, permissão no meio, recarregar e parar', { skip: pular }, async (t) => {
  const { criarFerramenta } = require('../src/tools/browserTools');
  const PACIENCIA = process.platform === 'darwin' ? 30 : 10; // o Mac do GitHub, com várias páginas abertas, demora
  const respostas = [];
  const sinais = [];
  const s = await subir({
    conversar: async (texto, { historico, onText, onFerramenta, signal }) => {
      sinais.push(signal);
      if (texto === 'longa') {
        onText('Procurando');
        await new Promise((r) => signal.addEventListener('abort', r, { once: true }));
        return { texto: '(interrompido por você)', historico, interrompido: true };
      }
      if (texto === 'contato') { // uma lista: a pessoa escreve o número (v0.115.0: só nela aparece o campo)
        respostas.push(await prompt.ask('Achei 2 contatos:\n1) Ana\n2) Bia\nNúmero (0 cancela): '));
        return { texto: 'Contato escolhido.', historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Contato escolhido.' }] }] };
      }
      onFerramenta('web_fetch');
      onText('Lista de **compras**:\n\n- arroz\n- feijão\n\n```bash\necho pronto\n```');
      respostas.push(await prompt.ask('O agente quer abrir o app da loja. Permitir? (s/n) '));
      onText('Depois da permissão.');
      const final = 'Lista de **compras**:\n\n- arroz\n- feijão\n\n```bash\necho pronto\n```\n\nDepois da permissão.';
      return { texto: final, historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: final }] }] };
    },
  });
  const f = criarFerramenta({ ask: async () => 's', loadConfig: () => ({ navegadorPermitirLocal: true }) });
  t.after(() => f.encerrar());
  const numero = (r, re) => Number((re.exec(r) || [])[1]);
  let r = await f.execute('browser', { acao: 'abrir', url: s.endereco('/chat') });
  assert.match(r, /Como posso ajudar\?/, 'a página de chat subiu (CSP deixou o script rodar)');
  assert.ok(!r.includes(TOKEN), 'a chave sai da barra de endereço');
  await f.execute('browser', { acao: 'digitar', elemento: numero(r, /\[(\d+)\] campo texto "Mensagem para o agente"/), texto: 'faz a lista' });
  await f.execute('browser', { acao: 'clicar', elemento: numero(r, /\[(\d+)\] botão "Enviar"/) });
  r = await f.execute('browser', { acao: 'esperar', texto: 'O agente pede a sua permissão', segundos: PACIENCIA });
  assert.match(r, /Lista de compras:/, 'o Markdown virou formatação (sem os asteriscos)');
  assert.match(r, /\[\d+\] botão "Copiar"/, 'o bloco de código tem o botão de copiar');
  assert.match(r, /Abrir uma página/, 'a ferramenta aparece pelo nome de gente (v0.115.0)');
  assert.doesNotMatch(r, /web_fetch|\(s\/n\)|Permitir sempre|"Outra resposta"/, 'uma pergunta de sim ou não só tem os dois botões');
  await f.execute('browser', { acao: 'clicar', elemento: numero(r, /\[(\d+)\] botão "Permitir"/) });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Depois da permissão.', segundos: PACIENCIA });
  assert.match(r, /Você permitiu\./);
  assert.deepEqual(respostas, ['s']);
  // a pergunta que pede outra coisa tem onde escrever
  await f.execute('browser', { acao: 'digitar', elemento: numero(r, /\[(\d+)\] campo texto "Mensagem para o agente"/), texto: 'contato' });
  await f.execute('browser', { acao: 'clicar', elemento: numero(r, /\[(\d+)\] botão "Enviar"/) });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Achei 2 contatos', segundos: PACIENCIA });
  await f.execute('browser', { acao: 'digitar', elemento: numero(r, /\[(\d+)\] campo text "Outra resposta"/), texto: '2' });
  await f.execute('browser', { acao: 'clicar', elemento: numero(r, /\[(\d+)\] botão "Responder"/) });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Contato escolhido.', segundos: PACIENCIA });
  assert.match(r, /Você respondeu: 2/);
  assert.deepEqual(respostas, ['s', '2']);
  // recarregar: a conversa volta
  await f.execute('browser', { acao: 'abrir', url: `http://127.0.0.1:${s.porta}/chat` });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Depois da permissão.', segundos: PACIENCIA });
  assert.match(r, /faz a lista/);
  // parar no meio
  await f.execute('browser', { acao: 'digitar', elemento: numero(r, /\[(\d+)\] campo texto "Mensagem para o agente"/), texto: 'longa' });
  await f.execute('browser', { acao: 'clicar', elemento: numero(r, /\[(\d+)\] botão "Enviar"/) });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Procurando', segundos: PACIENCIA });
  await f.execute('browser', { acao: 'clicar', elemento: numero(r, /\[(\d+)\] botão "Parar a resposta \(Esc\)"/) });
  r = await f.execute('browser', { acao: 'esperar', texto: 'Você parou a resposta.', segundos: PACIENCIA });
  assert.match(r, /"Você parou a resposta\." apareceu/);
  assert.equal(sinais.at(-1).aborted, true, 'o servidor parou o agente');
});

test('versão chat: contraste das cores (WCAG AA, 4,5:1) nos temas claro e escuro', () => {
  // v0.112.0: as cores comuns ficam só no sistema.css (a última folha da página, a que vale); o chat.css traz as dele
  const vars = (txt) => Object.fromEntries([...txt.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  const temas = ['chat.css', 'sistema.css'].map((nome) => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', nome), 'utf8');
    const iClaro = css.indexOf(':root {');
    const iEscuro = css.indexOf('@media (prefers-color-scheme: dark)');
    return { claro: vars(css.slice(iClaro, css.indexOf('}', iClaro))), escuro: vars(css.slice(iEscuro, css.indexOf('}\n}', iEscuro))) };
  });
  const claro = Object.assign({}, ...temas.map((t) => t.claro));
  const escuro = Object.assign({}, claro, ...temas.map((t) => t.escuro));
  const lum = (h) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const razao = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // texto sobre fundo, como aparecem na página (a resposta do agente fica direto sobre o --fundo)
  const pares = [['texto', 'fundo'], ['texto', 'superficie'], ['texto-2', 'fundo'], ['texto-2', 'superficie'], ['texto-2', 'superficie-2'],
    ['acento', 'fundo'], ['acento', 'superficie'], ['acento-texto', 'acento'], ['voce-texto', 'voce'], ['aviso-texto', 'aviso-fundo'],
    ['erro-texto', 'erro-fundo'], ['codigo-texto', 'codigo-fundo'], ['texto', 'codigo-inline']];
  for (const [tema, v] of [['claro', claro], ['escuro', escuro]]) {
    for (const [f, b] of pares) {
      assert.ok(v[f] && v[b], `${tema}: faltam as cores --${f}/--${b}`);
      assert.ok(razao(v[f], v[b]) >= 4.5, `${tema}: --${f} sobre --${b} tem ${razao(v[f], v[b]).toFixed(2)}:1 (mínimo 4,5:1)`);
    }
  }
});

// v0.81.0: o app instalado abre sem o servidor (o xadrez, o treino e a música funcionam sem internet): todo arquivo que
// uma página carrega (no HTML e os Workers dos scripts) está na lista do service worker. O teste do design confere o
// outro lado (tudo o que a lista guarda é servido).
test('o app instalado: todo arquivo que as páginas carregam está no cache do service worker', () => {
  const pub = path.join(__dirname, '..', 'src', 'site', 'publico');
  const sw = fs.readFileSync(path.join(pub, 'sw.js'), 'utf8');
  const lista = JSON.parse(`[${/const ARQUIVOS = \[([\s\S]*?)\];/.exec(sw)[1].replace(/'/g, '"')}]`);
  const faltam = [];
  const soDaWeb = ['/estudo-gamer', '/missao-saber']; // v0.110.0: os apps de estudo só são publicados na versão web (o link só aparece lá)
  for (const nome of fs.readdirSync(pub).filter((n) => n.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(pub, nome), 'utf8');
    const usados = [...html.matchAll(/(?:src|href)="(\/[^"#?]*)"/g)].map((m) => m[1]);
    assert.ok(usados.length >= 3, `${nome}: achei só ${usados.length} arquivos`);
    for (const u of usados) if (!lista.includes(u) && !soDaWeb.includes(u)) faltam.push(`${nome}: ${u}`);
  }
  for (const nome of fs.readdirSync(pub).filter((n) => n.endsWith('.js'))) {
    const js = fs.readFileSync(path.join(pub, nome), 'utf8');
    for (const m of js.matchAll(/new Worker\(\s*['"](\/[^'"]+)['"]/g)) if (!lista.includes(m[1])) faltam.push(`${nome} (Worker): ${m[1]}`);
  }
  assert.deepEqual(faltam, [], 'fora do cache do app instalado');
});

// v0.66.0: cada página com o seu script: nenhum id repetido no HTML (a 0.64.0 teve dois "btn-mais" nas automações, e o
// "+" do zoom ficou sem ação) e todo id que o script procura existe na página (um id que sumiu quebra o script inteiro)
test('v0.105.1: funções do menu lateral começam recolhidas e não escondem as conversas (PC e celular)', () => {
  const pub = path.join(__dirname, '..', 'src', 'site', 'publico');
  const html = fs.readFileSync(path.join(pub, 'chat.html'), 'utf8');
  const css = fs.readFileSync(path.join(pub, 'chat.css'), 'utf8');
  const conversas = html.indexOf('id="lista-conversas"');
  const funcoes = html.indexOf('<details id="menu-funcoes"');
  const fechaFuncoes = html.indexOf('</details>', funcoes);
  assert.ok(conversas >= 0 && funcoes > conversas && fechaFuncoes > funcoes, 'conversas aparecem antes do grupo de funções');
  const bloco = html.slice(funcoes, fechaFuncoes);
  assert.match(bloco, /<summary[^>]*aria-label="Mostrar ou ocultar funções"/, 'há um controle acessível para abrir e fechar');
  assert.match(bloco, /<span>Funções<\/span>/, 'o controle tem rótulo visível');
  assert.doesNotMatch(html.slice(funcoes, funcoes + 100), /\bopen\b/, 'o grupo inicia fechado por padrão');
  assert.match(bloco, /href="\/dia"/, 'Meu dia continua disponível');
  assert.match(bloco, /href="\/chaves"/, 'Chaves continua disponível');
  assert.match(bloco, /href="\/funcoes"/, 'Todas as funções continua disponível');
  assert.match(bloco, /href="\/aovivo"/, 'Voz ao vivo continua disponível');
  assert.match(bloco, /href="\/automacoes"/, 'Automações continua disponível');
  assert.match(bloco, /href="\/plugins"/, 'Plugins continua disponível');
  assert.match(css, /\.lateral-funcoes-links\s*\{[^}]*overflow-y:\s*auto/s, 'a lista expandida pode rolar sem ocupar a lista de conversas');
  assert.match(css, /@media\s*\(max-width:\s*900px\)/, 'o comportamento móvel continua definido');
  assert.match(css, /\.lateral-funcoes-titulo\s*\{[^}]*cursor:\s*pointer/s, 'o controle é acionável em PC e celular');
});

test('v0.109.0: o topo do chat é o do app 0.107.0 (modo, quem responde e tamanho), e o menu fica com o título em cima', () => {
  const pub = path.join(__dirname, '..', 'src', 'site', 'publico');
  const html = fs.readFileSync(path.join(pub, 'chat.html'), 'utf8');
  const css = fs.readFileSync(path.join(pub, 'chat.css'), 'utf8');
  const topo = html.slice(html.indexOf('<header class="topo">'), html.indexOf('</header>'));
  const menu = html.slice(html.indexOf('<details id="menu-funcoes"'), html.indexOf('</details>'));
  for (const id of ['btn-ultra', 'btn-ate', 'btn-modo-voz', 'btn-nova', 'sel-modo', 'btn-quem', 'quem-nome', 'sel-resposta']) {
    assert.ok(topo.includes(`id="${id}"`), `${id} no topo`);
    assert.ok(!menu.includes(`id="${id}"`), `${id} num lugar só`);
  }
  for (const v of ['curta', 'normal', 'completa']) assert.ok(topo.includes(`<option value="${v}"`), v);
  assert.match(css, /@media \(max-width: 420px\) \{[^\n]*\.logo \{ display: none; \}/, 'no celular estreito o nome cabe inteiro');
  assert.match(css, /\.lateral-funcoes-links \{ grid-template-columns: repeat\(auto-fit, /, 'as duas colunas são da lista (uma só quando a letra é enorme; tests/visualNavegador.test.js conta)');
  assert.doesNotMatch(css, /\.lateral-rodape \{ grid-template-columns/, 'e não do menu inteiro (o título ficava do lado)');
});

test('as páginas: nenhum id repetido, e todo id que o script usa existe no HTML dele', () => {
  const pub = path.join(__dirname, '..', 'src', 'site', 'publico');
  const pares = { 'chat.js': 'chat.html', 'app.js': 'index.html', 'design.js': 'design.html', 'xadrez.js': 'xadrez.html', 'biblia.js': 'biblia.html', 'automacoes.js': 'automacoes.html', 'plugins.js': 'plugins.html', 'aprendizado.js': 'aprendizado.html', 'treino.js': 'treino.html', 'musica.js': 'musica.html', 'estudo.js': 'estudo.html', 'bichinho.js': 'bichinho.html', 'dia.js': 'dia.html', 'chaves.js': 'chaves.html', 'cameras.js': 'cameras.html', 'funcoes.js': 'funcoes.html', 'vtuber.js': 'vtuber.html', 'minha-voz.js': 'minha-voz.html', 'aovivo.js': 'aovivo.html', 'editor.js': 'editor.html', 'aparelho.js': 'aparelho.html', 'arquivos.js': 'arquivos.html', 'aliados.js': 'aliados.html', 'oficina.js': 'oficina.html', 'central.js': 'central.html' };
  const htmls = fs.readdirSync(pub).filter((n) => n.endsWith('.html')).sort();
  assert.deepEqual(htmls, [...Object.values(pares)].sort(), 'toda página nova entra nesta lista');
  for (const [script, pagina] of Object.entries(pares)) {
    const html = fs.readFileSync(path.join(pub, pagina), 'utf8');
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    const repetidos = ids.filter((id, i) => ids.indexOf(id) !== i);
    assert.deepEqual(repetidos, [], `${pagina}: ids repetidos`);
    const js = fs.readFileSync(path.join(pub, script), 'utf8');
    const usados = [...new Set([...js.matchAll(/(?:\$|getElementById)\('([A-Za-z0-9_-]+)'\)/g)].map((m) => m[1]))];
    assert.ok(usados.length > 5, `${script}: achou os ids`);
    assert.deepEqual(usados.filter((id) => !ids.includes(id)), [], `${script}: ids que não existem em ${pagina}`);
  }
});

test('v0.105.0: o tempo medido da resposta (1ª palavra e total), uma conta só para o site, a web e o terminal (v0.107.0)', () => {
  const R = require('../src/site/publico/resposta-nucleo');
  assert.equal(R.tempoLegivel(840), '0,8 s');
  assert.equal(R.tempoLegivel(0), '0,0 s');
  assert.equal(R.tempoLegivel(9949), '9,9 s');
  assert.equal(R.tempoLegivel(12400), '12 s');
  assert.equal(R.tempoLegivel(65000), '1 min 5 s');
  assert.equal(R.tempoLegivel(120000), '2 min');
  for (const ruim of [-1, NaN, Infinity, '5', null, undefined, {}]) assert.equal(R.tempoLegivel(ruim), '', String(ruim));
  assert.equal(R.tempoDaResposta({ inicio: 1000, primeira: 1800, fim: 4400 }), '1ª palavra em 0,8 s · pronta em 3,4 s');
  assert.equal(R.tempoDaResposta({ inicio: 1000, primeira: null, fim: 4400 }), 'Pronta em 3,4 s', 'sem pedaços (a resposta veio inteira)');
  assert.equal(R.tempoDaResposta({ inicio: 1000, primeira: 5000, fim: 4400 }), 'Pronta em 3,4 s', 'uma marca fora da ordem não vale');
  for (const ruim of [{}, { inicio: 5, fim: 1 }, { inicio: 'a', fim: 2 }, { inicio: 1, fim: NaN }, undefined]) assert.equal(R.tempoDaResposta(ruim), '');
});

test('v0.107.0: enquanto a pessoa escreve, a conexão com quem responde já se abre: a web chama a dela, o site pede ao servidor, no máximo a cada 9 s', () => {
  const vm = require('vm');
  const comum = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'comum.js'), 'utf8');
  const montar = (janela, extra = {}) => {
    const relogio = { agora: 100000 };
    Object.assign(janela, { addEventListener: () => {} });
    const ctx = { window: janela, URL, TextDecoder, setTimeout, clearTimeout, performance: { now: () => relogio.agora }, ...extra };
    vm.runInNewContext(comum, ctx);
    return { G: janela.GeminiSite, relogio };
  };
  // a versão web: quem abre é o próprio navegador (web-base.js), sem tocar no servidor
  let daWeb = 0;
  const web = montar({ GeminiWebApi: { pedir: () => { throw new Error('não devia pedir nada'); } }, GeminiWebBase: { esquentar: () => { daWeb++; } } });
  web.G.esquentar();
  web.G.esquentar();
  assert.equal(daWeb, 1, 'cada letra não abre outra conexão');
  web.relogio.agora += 9001;
  web.G.esquentar();
  assert.equal(daWeb, 2, 'renova depois de 9 s');
  // o site: um pedido curto ao nosso servidor (quem fala com a IA é ele), com a chave da página e nada do que foi escrito
  const pedidos = [];
  const site = montar({}, { fetch: async (url, o) => { pedidos.push({ url, o }); return { ok: true, status: 200, json: async () => ({}) }; }, document: { body: null, querySelector: () => null } });
  site.G.esquentar();
  assert.equal(pedidos.length, 0, 'sem a chave da página, nada sai');
  site.G.criarApi('chave-da-pagina');
  site.relogio.agora += 9001;
  site.G.esquentar();
  site.G.esquentar();
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].url, '/api/esquentar');
  assert.equal(pedidos[0].o.headers.authorization, 'Bearer chave-da-pagina');
  assert.deepEqual(JSON.parse(pedidos[0].o.body), {}, 'nada do que a pessoa escreveu');
});

test('v0.105.0: as contas da IA viram texto legível (x², a/b, √, π) e o dinheiro nunca vira conta', () => {
  const G = carregarComum();
  // v0.107.0: na tela a conta é desenhada (MathML, tests/escritaNavegador.test.js); por escrito (a voz, a cópia, o
  // terminal) é este texto, do mesmo núcleo
  const F = require('../src/site/publico/formula-nucleo');
  const ver = (t) => { const b = G.analisarMarkdown(t)[0]; return (b.inline || [{ ...b, t: b.tipo }]).map((n) => (n.t === 'formula' ? `[${F.paraTexto(n.tex)}]${n.depois || ''}` : n.t === 'texto' ? n.v : `<${n.t}>`)).join(''); };
  assert.equal(ver('A área é $A = \\pi r^2$ e custa R$ 10.'), 'A área é [A = πr²] e custa R$ 10.');
  assert.equal(ver('$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$'), '[x = (−b ± √(b² − 4ac))/(2a)]');
  assert.equal(ver('Use \\(a_n = a_1 + (n-1)r\\) aqui'), 'Use [aₙ = a₁ + (n − 1)r] aqui');
  assert.equal(ver('\\[ \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2} \\]'), '[∑ᵢ₌₁ⁿ i = n(n + 1)/2]');
  assert.equal(ver('$\\text{H}_2\\text{O}$, $90^\\circ$, $\\sqrt[3]{8}=2$, $x \\geq 3$, $\\alpha + \\beta$'), '[H₂O], [90°], [∛8 = 2], [x ≥ 3], [α + β]');
  // dinheiro e variáveis do shell ficam como estão
  for (const t of ['custa $5 e $10 hoje', 'de R$ 10 a R$ 20', 'US$ 3 e US$ 4', 'preço $ 5 $', 'rode $HOME/$USER', 'a chave vai como $MONGODB_URI']) {
    assert.equal(ver(t), t, t);
  }
  // v0.107.0: um número sozinho entre cifrões é o LaTeX de um número ("temos $5$ maçãs"), não dinheiro
  assert.equal(ver('temos $5$ maçãs e $20{,}5$ litros'), 'temos [5] maçãs e [20,5] litros');
  // em destaque, com o LaTeX original guardado; o código continua código
  const b = G.analisarMarkdown('$$E = mc^2$$')[0];
  assert.deepEqual([b.tipo, F.paraTexto(b.tex), b.tex], ['formula', 'E = mc²', 'E = mc^2']);
  assert.equal(ver('`$x^2$` e $x^2$'), '<codigo> e [x²]');
  // a voz lê a conta por extenso; uma conta enorme ou hostil não trava
  assert.equal(G.paraFala('A fórmula é $a^2 + b^2 = c^2$.'), 'A fórmula é a ao quadrado mais b ao quadrado igual a c ao quadrado.', 'por extenso (v0.107.0): "a²" a voz lia de qualquer jeito');
  assert.equal(F.paraTexto('\\frac{1}{'), '1/', 'a conta pela metade (a resposta ainda chegando) não quebra');
  const inicio = trabalhado();
  G.analisarMarkdown('$'.repeat(20000) + '\\('.repeat(5000) + '{'.repeat(3000));
  F.paraTexto('{'.repeat(1500) + '\\frac'.repeat(80));
  assert.ok(trabalhado() - inicio < 2000, 'sem travar');
});

test('v0.105.0: /api/corrigir — o texto volta corrigido (nada vai para a conversa), um por vez, com os limites', async () => {
  const vistos = [];
  let conversas = 0;
  let liberar = null;
  const { porta } = await subir({
    conversar: async () => { conversas++; return { texto: 'x', historico: [] }; },
    corrigirEscrita: async (t, { signal }) => {
      vistos.push(t);
      assert.ok(signal && typeof signal.aborted === 'boolean', 'o pedido ao Gemini pode ser cancelado');
      if (t === 'devagar') await new Promise((ok) => { liberar = ok; });
      if (t === 'certo') return { igual: true };
      if (t === 'falha') throw new Error('rede');
      return { texto: 'Olá, tudo bem?\u202e', n: 2, trocas: [{ de: 'ola', para: 'Olá,\u202e' }, { de: 'bem', para: 'bem?' }] };
    },
  });
  const ler = async (corpo) => { const r = await api(porta, '/api/corrigir', corpo); return { status: r.status, d: JSON.parse(r.corpo) }; };
  assert.deepEqual(await ler({ texto: 'ola tudo bem' }), { status: 200, d: { texto: 'Olá, tudo bem?', n: 2, trocas: [{ de: 'ola', para: 'Olá,' }, { de: 'bem', para: 'bem?' }] } }, 'sem controle invisível');
  assert.deepEqual(await ler({ texto: 'certo' }), { status: 200, d: { igual: true } });
  assert.deepEqual((await ler({ texto: 'falha' })).d, { motivo: 'não deu para corrigir agora' });
  for (const ruim of [{}, { texto: '   ' }, { texto: { toString: 1 } }, { texto: ['a'] }]) assert.equal((await ler(ruim)).status, 400);
  // um por vez
  const primeiro = api(porta, '/api/corrigir', { texto: 'devagar' });
  while (!liberar) await dormir(5);
  assert.equal((await ler({ texto: 'outro' })).status, 409);
  liberar();
  assert.equal((await primeiro).status, 200);
  assert.equal((await api(porta, '/api/corrigir', { texto: 'oi' }, { authorization: 'Bearer errado' })).status, 401, 'a mesma chave da API');
  assert.equal(conversas, 0, 'corrigir não conversa');
  assert.deepEqual(vistos, ['ola tudo bem', 'certo', 'falha', 'devagar']);
});

test('v0.105.0: os modos do chat — medicina (com a triagem de emergência antes da resposta) e cyber; um modo inventado é recusado', async () => {
  const Mo = require('../src/site/publico/modos-nucleo');
  const S = require('../src/saude');
  // a triagem é uma só (o saude.js usa a mesma)
  assert.equal(S.sinaisDeAlerta, Mo.sinaisDeAlerta);
  assert.equal(S.EMERGENCIA, Mo.EMERGENCIA);
  assert.deepEqual(Mo.sinaisDeAlerta('Estou com DOR NO PEITO e falta de ar').map((a) => a.sinal), ['dor ou aperto no peito', 'falta de ar']);
  assert.deepEqual(Mo.sinaisDeAlerta('qual a diferença entre vírus e bactéria?'), []);
  for (const ruim of [null, 5, { toString: 1 }, ['dor no peito']]) assert.deepEqual(Mo.sinaisDeAlerta(ruim), []);
  assert.match(Mo.textoDoAlerta(Mo.sinaisDeAlerta('dor no peito')), /^Atenção, isto pode ser uma emergência: dor ou aperto no peito .*SAMU 192/);
  assert.equal(Mo.textoDoAlerta([]), '');
  assert.deepEqual([...Mo.NOMES], ['medicina', 'cyber', 'ciencia']);
  for (const ruim of ['', 'toString', '__proto__', 'constructor', 'MEDICINA', 5, null]) assert.equal(Mo.modoValido(ruim), '', String(ruim));
  assert.match(Mo.instrucao('medicina'), /^MODO MEDICINA:.*NÃO é médico.*192/);
  assert.match(Mo.instrucao('ciencia'), /^MODO CIÊNCIA.*Os números.*Na prática.*Dá para sair/s);
  assert.equal(require('../src/modoCiencia').INSTRUCAO_MODO_CIENCIA, Mo.instrucao('ciencia'), 'o terminal e o site usam o mesmo texto');
  assert.match(Mo.instrucao('cyber'), /^MODO CYBER:.*DEFENSIVA.*Recuse ajudar a invadir/);
  const inicio = trabalhado();
  Mo.sinaisDeAlerta('dor '.repeat(200000));
  assert.ok(trabalhado() - inicio < 1500, 'um texto enorme não trava a triagem');

  const vistos = [];
  const { porta } = await subir({
    conversar: async (texto, op) => {
      vistos.push({ texto, instrucao: op.instrucaoExtra || '' });
      return { texto: 'ok', historico: [...op.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
    },
  });
  const r = await api(porta, '/api/conversa', { texto: 'meu pai está com dor no peito', modo: 'medicina' });
  assert.equal(r.status, 200, r.corpo);
  const ev = eventos(r);
  const iAlerta = ev.findIndex((e) => e.tipo === 'alerta');
  assert.ok(iAlerta >= 0 && iAlerta < ev.findIndex((e) => e.tipo === 'resposta'), 'o alerta vem antes da resposta');
  assert.match(ev[iAlerta].texto, /dor ou aperto no peito.*SAMU 192/);
  assert.equal(vistos[0].texto, 'meu pai está com dor no peito', 'o texto da pessoa vai como veio');
  assert.equal(vistos[0].instrucao, Mo.instrucao('medicina'));
  // sem sinal de alerta, nenhuma faixa; o cyber leva a instrução dele; sem modo, nada a mais
  assert.ok(!eventos(await api(porta, '/api/conversa', { texto: 'o que é hipertensão?', modo: 'medicina' })).some((e) => e.tipo === 'alerta'));
  await api(porta, '/api/conversa', { texto: 'como protejo meu WhatsApp?', modo: 'cyber' });
  assert.equal(vistos[2].instrucao, Mo.instrucao('cyber'));
  assert.ok(!eventos(await api(porta, '/api/conversa', { texto: 'dor no peito' })).some((e) => e.tipo === 'alerta'), 'a triagem é do modo medicina');
  assert.equal(vistos[3].instrucao, '');
  for (const ruim of ['hacker', '__proto__', 5, { a: 1 }]) assert.equal((await api(porta, '/api/conversa', { texto: 'oi', modo: ruim })).status, 400, String(ruim));
  assert.equal(vistos.length, 4, 'um modo recusado não chega ao agente');
});
