'use strict';
// v0.111.0: o servidor da Central (api/gc-backend, as funções da Vercel). O que precisa valer:
//   - a sessão é assinada, vai num cookie que a página não lê, e se renova com o uso; uma inventada ou vencida não entra;
//   - o que muda algo só vale vindo da própria página (Origin), e cada endereço de internet tem um limite por minuto;
//   - o acesso ao Google fica cifrado, some ao desconectar (e no Google também), e a volta da entrada só vale para quem saiu;
//   - "hoje" é o dia no fuso da pessoa, não no do servidor;
//   - nenhum texto do Google, do banco ou de um erro interno chega à página.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { criarCentral, criarNavegador, ROTAS, RAIZ } = require('./centralFalsa');

async function comSessao() {
  const nav = criarNavegador();
  assert.equal((await nav.pedir('session', { metodo: 'POST', corpo: {} })).status, 200);
  return nav;
}
async function conectar(nav) {
  const ida = await nav.pedir('google');
  const estado = new URL(ida.cabecalho('location')).searchParams.get('state');
  return nav.pedir('google', { query: { code: 'codigo-ficticio', state: estado } });
}
const doBanco = (c, prefixo) => [...c.banco].filter(([k]) => k.startsWith(prefixo));

test('Central: sem configurar, cada rota diz só os nomes que faltam (nunca um valor) e nada sai para a rede', async (t) => {
  const c = criarCentral(t, { ambiente: { KV_REST_API_URL: null, KV_REST_API_TOKEN: null, GC_SESSION_SECRET: null } });
  const r = await criarNavegador().pedir('session', { metodo: 'POST', corpo: {} });
  assert.equal(r.status, 503);
  assert.deepEqual(r.json.falta, ['GC_SESSION_SECRET', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']);
  assert.equal(c.pedidos.length, 0);
  // o nome que a integração da Upstash cria também serve
  Object.assign(process.env, { UPSTASH_REDIS_REST_URL: 'https://banco-ficticio.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'token-ficticio-do-banco' });
  assert.deepEqual((await criarNavegador().pedir('session', { metodo: 'POST', corpo: {} })).json.falta, ['GC_SESSION_SECRET']);
  process.env.GC_SESSION_SECRET = 'curto';
  assert.match((await criarNavegador().pedir('session', { metodo: 'POST', corpo: {} })).json.erro, /curto demais/);
});

test('Central: a sessão é assinada, a página não lê o cookie, e uma mexida, vencida ou inventada não entra', async (t) => {
  criarCentral(t);
  const nav = criarNavegador();
  const r = await nav.pedir('session', { metodo: 'POST', corpo: {} });
  assert.match(String(r.cabecalho('set-cookie')), /^__Host-gc_session=[a-f0-9]{48}\.\d+\.[\w-]+; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000$/);
  assert.equal(r.cabecalho('cache-control'), 'no-store');
  const boa = nav.cookies.get('__Host-gc_session');
  assert.equal((await nav.pedir('plugins')).status, 200);
  assert.equal((await nav.pedir('session')).cabecalho('set-cookie'), undefined, 'no mesmo dia, o cookie é o mesmo');
  const [id, exp, sig] = boa.split('.');
  for (const ruim of [`${id}.${Number(exp) + 1}.${sig}`, `${'0'.repeat(48)}.${exp}.${sig}`, `${id}.${exp}.`, `${id}.${exp}`, 'x', '%E0%A4%A', `../../etc.${exp}.${sig}`]) {
    nav.cookies.set('__Host-gc_session', ruim);
    for (const rota of ['plugins', 'day', 'automations']) assert.equal((await nav.pedir(rota)).status, 401, `${rota}: ${ruim}`);
  }
  // 29 dias depois ela é renovada com o mesmo número (e o que está guardado também); depois de 30, é outra
  nav.cookies.set('__Host-gc_session', boa);
  const agora = Date.now;
  t.after(() => { Date.now = agora; });
  Date.now = () => agora() + 29 * 86400000;
  assert.equal(String((await nav.pedir('session', { metodo: 'POST', corpo: {} })).cabecalho('set-cookie')).split('=')[1].split('.')[0], id);
  nav.cookies.set('__Host-gc_session', boa);
  Date.now = () => agora() + 31 * 86400000;
  assert.equal((await nav.pedir('plugins')).status, 401);
  assert.notEqual(String((await nav.pedir('session', { metodo: 'POST', corpo: {} })).cabecalho('set-cookie')).split('=')[1].split('.')[0], id);
});

test('Central: o que muda algo só vale vindo da própria página, com um JSON, e cada endereço tem um limite por minuto', async (t) => {
  criarCentral(t);
  const nav = await comSessao();
  const ideia = { acao: 'salvar', nome: 'Bom dia' };
  for (const cabecalhos of [{ origin: 'https://outro.exemplo' }, { origin: 'null' }, { origin: undefined }, { 'sec-fetch-site': 'cross-site' }]) {
    for (const rota of ['session', 'automations', 'google']) assert.equal((await nav.pedir(rota, { metodo: 'POST', corpo: ideia, cabecalhos })).status, 403, `${rota}: ${JSON.stringify(cabecalhos)}`);
  }
  for (const corpo of ['texto', [1, 2], Buffer.from('x')]) assert.equal((await nav.pedir('automations', { metodo: 'POST', corpo })).status, 400);
  assert.equal((await nav.pedir('automations', { metodo: 'POST', corpo: { acao: 'salvar', nome: 'x'.repeat(70000) } })).status, 413);
  for (const [rota, metodo] of [['day', 'POST'], ['plugins', 'POST'], ['session', 'DELETE'], ['automations', 'PUT'], ['google', 'PUT']]) assert.equal((await nav.pedir(rota, { metodo, corpo: {} })).status, 405, `${metodo} ${rota}`);
  let ultima;
  for (let i = 0; i < 95; i++) ultima = await nav.pedir('plugins', { ip: '198.51.100.9' });
  assert.equal(ultima.status, 429);
  assert.equal((await nav.pedir('plugins', { ip: '198.51.100.10' })).status, 200, 'outro endereço continua');
});

test('Central: o endereço de internet nunca fica guardado, e tudo o que fica tem prazo para sumir', async (t) => {
  const c = criarCentral(t);
  const nav = await comSessao();
  await nav.pedir('automations', { metodo: 'POST', corpo: { acao: 'salvar', nome: 'Bom dia' } });
  await conectar(nav);
  assert.ok(![...c.banco.keys()].some((k) => k.includes('203.0.113')), 'só um resumo do endereço');
  for (const [k, { prazo }] of c.banco) assert.ok(prazo > 0, `${k} sem prazo`);
  assert.equal(doBanco(c, 'gc:google:')[0][1].prazo, 40 * 86400);
});

test('Central: as ideias de automação guardam, marcam como feita e apagam; o servidor não finge que executa', async (t) => {
  const c = criarCentral(t);
  const nav = await comSessao();
  const post = (corpo) => nav.pedir('automations', { metodo: 'POST', corpo });
  assert.equal((await post({ acao: 'salvar', nome: ' ' })).status, 400);
  assert.equal((await post({ acao: 'salvar', nome: { toString: null } })).status, 400);
  const r = await post({ acao: 'salvar', nome: 'Bom\u0000 dia\n<b>', descricao: 'Avisar o tempo às 7h', id: 'x' });
  assert.equal(r.status, 200);
  assert.equal(r.json.automacao.nome, 'Bom  dia <b>');
  const { id } = r.json.automacao;
  assert.match(id, /^[a-f0-9]{24}$/);
  assert.equal((await post({ acao: 'alternar', id, ativa: false })).json.automacoes[0].ativa, false);
  assert.equal((await post({ acao: 'salvar', id, nome: 'Boa noite' })).json.automacoes.length, 1, 'salvar com o id muda a mesma');
  assert.equal((await post({ acao: 'remover', id: '../x' })).status, 400);
  assert.equal((await post({ acao: 'executar', id })).status, 501);
  assert.equal((await post({ acao: 'inventada' })).status, 400);
  // cada navegador só vê as suas
  assert.deepEqual((await (await comSessao()).pedir('automations')).json.automacoes, []);
  assert.equal((await post({ acao: 'remover', id })).json.automacoes.length, 0);
  c.banco.set(doBanco(c, 'gc:auto:')[0][0], { valor: '{estragado', prazo: 1 });
  assert.deepEqual((await nav.pedir('automations')).json.automacoes, [], 'um registro estragado vira lista vazia, não um erro');
  for (let i = 0; i < 100; i++) await nav.pedir('automations', { metodo: 'POST', corpo: { acao: 'salvar', nome: `ideia ${i}` }, ip: `198.51.100.${i % 5}` });
  assert.equal((await post({ acao: 'salvar', nome: 'mais uma' })).status, 409);
});

test('Central: a entrada no Google amarra a volta a este navegador (state e PKCE) e guarda o acesso cifrado', async (t) => {
  const c = criarCentral(t);
  const nav = await comSessao();
  const ida = await nav.pedir('google');
  const url = new URL(ida.cabecalho('location'));
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(url.searchParams.get('scope').split(' ').every((e) => /^(openid|email|https:\/\/www\.googleapis\.com\/auth\/[\w.]+\.readonly)$/.test(e)), 'só leitura');
  const estado = url.searchParams.get('state');
  // a volta com outro state, sem o cookie, ou recusada pela pessoa: nada é guardado
  assert.equal((await nav.pedir('google', { query: { code: 'x', state: 'outro' } })).cabecalho('location'), '/central?google=estado');
  assert.equal((await nav.pedir('google', { query: { code: 'x', state: estado } })).cabecalho('location'), '/central?google=estado', 'o state vale uma vez só');
  await nav.pedir('google');
  assert.equal((await nav.pedir('google', { query: { error: 'access_denied' } })).cabecalho('location'), '/central?google=cancelado');
  assert.equal(doBanco(c, 'gc:google:').length, 0);
  const volta = await conectar(nav);
  assert.equal(volta.cabecalho('location'), '/central?google=conectado');
  const troca = new URLSearchParams(c.pedidos.find((p) => p.caminho === '/token').corpo);
  assert.equal(require('node:crypto').createHash('sha256').update(troca.get('code_verifier')).digest('base64url').length, 43);
  const [, guardado] = doBanco(c, 'gc:google:')[0];
  assert.ok(!guardado.valor.includes('refresh-ficticio') && !guardado.valor.includes('acesso-ficticio'), 'nada legível no banco');
  assert.ok(![...nav.cookies.values()].join(' ').includes('ficticio'), 'nem no cookie');
  // sem sessão, a ida volta para a página com o motivo (e não um JSON cru na tela)
  assert.equal((await criarNavegador().pedir('google')).cabecalho('location'), '/central?google=sessao');
  // o Google recusou a troca, ou não mandou o acesso que dura
  c.google.recusar = 'invalid_client';
  assert.equal((await conectar(await comSessao())).cabecalho('location'), '/central?google=erro');
  c.google.recusar = null;
  c.google.refresh = '';
  assert.equal((await conectar(await comSessao())).cabecalho('location'), '/central?google=erro');
  for (const p of c.pedidos) assert.ok(p.redirect === 'error' && p.prazo, `${p.url}: com prazo e sem seguir redirecionamento`);
});

test('Central: o dia vem no fuso da pessoa, cada parte com o seu erro, sem nenhum texto do Google', async (t) => {
  const c = criarCentral(t, { google: { respostas: {
    '/calendars/primary/events': { items: [{ id: 'a', summary: 'Dentista', start: { dateTime: '2026-12-29T22:30:00-03:00' }, end: { dateTime: '2026-12-29T23:00:00-03:00' }, location: 'Centro' }, { id: 'b', start: { date: '2026-12-30' }, end: { date: '2026-12-31' } }, { summary: { toString: 1 } }] },
    '/users/@me/lists': { items: [{ id: 'l/1', title: 'Casa' }] },
    '/lists/l%2F1/tasks': { items: [{ title: 'Sem prazo' }, { title: 'Pagar', due: '2026-12-30T00:00:00.000Z' }, { title: '' }] },
    '/labels/INBOX': { messagesUnread: 7 },
  } } });
  const nav = await comSessao();
  assert.deepEqual((await nav.pedir('day')).json, { conectado: false, configurar: '/api/gc-backend/google', falta: [] });
  await conectar(nav);
  const r = (await nav.pedir('day', { query: { fuso: 'America/Recife' } })).json;
  assert.deepEqual([r.conectado, r.conta, r.emailsNaoLidos, r.fuso, r.erros], [true, 'pessoa@exemplo.com', 7, 'America/Recife', {}]);
  assert.deepEqual(r.eventos.map((e) => [e.titulo, e.diaTodo, e.local]), [['Dentista', false, 'Centro'], ['(sem título)', true, ''], ['(sem título)', false, '']]);
  assert.deepEqual(r.tarefas, [{ titulo: 'Pagar', prazo: '2026-12-30T00:00:00.000Z', lista: 'Casa' }, { titulo: 'Sem prazo', prazo: null, lista: 'Casa' }]);
  const agenda = c.pedidos.findLast((p) => p.caminho.endsWith('/events'));
  assert.equal(new Date(agenda.busca.get('timeMin')).getUTCHours(), 3, 'a meia-noite do Recife');
  assert.equal(agenda.cabecalhos.authorization, 'Bearer acesso-ficticio');
  assert.ok(!agenda.url.includes('acesso-ficticio'), 'o acesso nunca vai no endereço');
  // uma parte que falha não derruba as outras, e o texto do Google não sai
  c.google.respostas['/calendars/primary/events'] = 403;
  c.google.respostas['/labels/INBOX'] = 500;
  const meio = await nav.pedir('day', { query: { fuso: '../../etc' } });
  assert.deepEqual(Object.keys(meio.json.erros).sort(), ['agenda', 'emails']);
  assert.equal(meio.json.tarefas.length, 2);
  assert.equal(meio.json.fuso, 'America/Sao_Paulo', 'um fuso inventado vira o de Brasília');
  assert.ok(!meio.texto.includes('segredo interno'), meio.texto);
  // a pessoa tirou o acesso no Google: a Central esquece e diz para conectar de novo
  c.google.recusar = 'invalid_grant';
  assert.equal((await nav.pedir('day')).json.expirou, true);
  assert.equal(doBanco(c, 'gc:google:').length, 0);
});

test('Central: o acesso cifrado só abre no registro de quem conectou; copiado para outra sessão, não serve', async (t) => {
  const c = criarCentral(t);
  const [dona, outra] = [await comSessao(), await comSessao()];
  await conectar(dona);
  const [[chave, registro]] = doBanco(c, 'gc:google:');
  // quem só consegue mexer no banco (sem a chave da cifra) copia o registro de uma pessoa para o seu
  c.banco.set(`gc:google:${outra.cookies.get('__Host-gc_session').split('.')[0]}`, { ...registro });
  const antes = c.pedidos.length;
  assert.deepEqual([(await outra.pedir('day')).json.conectado, (await outra.pedir('day')).json.eventos], [false, undefined]);
  assert.ok(!c.pedidos.slice(antes).some((p) => /google/.test(p.host)), 'nada foi pedido ao Google');
  assert.ok(c.banco.has(chave), 'o da dona continua');
  assert.equal((await dona.pedir('day')).json.conectado, true);
});

test('Central: o começo do dia acerta o fuso, a virada do mês e o horário de verão', () => {
  const { inicioDoDia } = require(path.join(RAIZ, 'day'));
  const iso = (agora, fuso, mais) => inicioDoDia(new Date(agora), fuso, mais).toISOString();
  assert.equal(iso('2026-12-30T01:30:00Z', 'America/Sao_Paulo'), '2026-12-29T03:00:00.000Z', '22h30 em Brasília ainda é dia 29');
  assert.equal(iso('2026-12-31T12:00:00Z', 'America/Sao_Paulo', 2), '2027-01-02T03:00:00.000Z');
  assert.equal(iso('2026-12-29T12:00:00Z', 'Asia/Kolkata'), '2026-12-28T18:30:00.000Z');
  // Nova York: o dia da mudança (8 de março de 2026) começa às 5h UTC, e o seguinte, às 4h
  assert.equal(iso('2026-03-08T15:00:00Z', 'America/New_York'), '2026-03-08T05:00:00.000Z');
  assert.equal(iso('2026-03-08T15:00:00Z', 'America/New_York', 1), '2026-03-09T04:00:00.000Z');
});

test('Central: desconectar tira o acesso daqui e do Google; "apagar tudo" some com o resto e com a sessão', async (t) => {
  const c = criarCentral(t);
  const nav = await comSessao();
  await conectar(nav);
  assert.equal((await nav.pedir('google', { metodo: 'POST', corpo: { acao: 'outra' } })).status, 400);
  assert.deepEqual((await nav.pedir('google', { metodo: 'POST', corpo: { acao: 'desconectar' } })).json, { conectado: false });
  assert.equal(new URLSearchParams(c.pedidos.findLast((p) => p.caminho === '/revoke').corpo).get('token'), 'refresh-ficticio-1');
  assert.equal(doBanco(c, 'gc:google:').length, 0);
  await conectar(nav);
  await nav.pedir('automations', { metodo: 'POST', corpo: { acao: 'salvar', nome: 'Bom dia' } });
  const outro = await comSessao();
  await outro.pedir('automations', { metodo: 'POST', corpo: { acao: 'salvar', nome: 'De outra pessoa' } });
  assert.deepEqual((await nav.pedir('session', { metodo: 'POST', corpo: { acao: 'apagar' } })).json, { apagado: true });
  assert.equal(nav.cookies.has('__Host-gc_session'), false);
  assert.deepEqual([doBanco(c, 'gc:google:').length, doBanco(c, 'gc:auto:').length], [0, 1], 'só o que era deste navegador');
});

test('Central: um erro do banco ou do código nunca mostra endereço, chave ou texto de fora', async (t) => {
  const c = criarCentral(t);
  const nav = await comSessao();
  c.bancoFora = true;
  for (const rota of ['plugins', 'automations', 'day']) {
    const r = await nav.pedir(rota);
    assert.equal(r.status, 502);
    assert.deepEqual(r.json, { erro: 'O armazenamento não respondeu. Tente de novo em instantes.' });
  }
  c.bancoFora = false;
  process.env.GC_TOKEN_ENCRYPTION_KEY = 'curta';
  assert.match((await nav.pedir('google')).cabecalho('location'), /accounts\.google\.com/);
  const { handleError } = require(path.join(RAIZ, '_lib'));
  let saiu = '';
  handleError({ setHeader() {}, end: (x) => { saiu = x; } }, new Error('ENOENT /var/task/chave token-ficticio-do-banco'));
  assert.equal(saiu, '{"erro":"Erro interno do servidor."}');
});

test('Central: as rotas da página são as que existem, e o _lib não vira uma rota', () => {
  const arquivos = fs.readdirSync(RAIZ).sort();
  assert.deepEqual(arquivos, ['_lib.js', ...ROTAS.map((r) => `${r}.js`)].sort());
  const pagina = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'central.js'), 'utf8');
  const usadas = new Set([...pagina.matchAll(/pedir\([`']([a-z]+)/g)].map((m) => m[1]));
  assert.deepEqual([...usadas].sort(), [...ROTAS].sort());
});
