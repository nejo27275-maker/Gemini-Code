'use strict';
// v0.69.0: "Meu dia" e o resto do Google mais completo. O que precisa valer:
//   - o fuso: só no Android, só quando o Node acha UTC e ninguém escolheu um TZ, vem do próprio Android;
//   - a agenda lê todas as agendas marcadas (a principal primeiro, as escondidas e apagadas de fora, os ids conferidos);
//     uma agenda que falha fica de fora com o nome dela, só a principal falhando é erro;
//   - "hoje" é o dia inteiro; o que já passou aparece marcado; eventos de vários dias dizem de quando a quando;
//   - as tarefas atrasadas e as de hoje aparecem como tal;
//   - o resumo do dia (a notificação da manhã) é curto, sem nenhum assunto de e-mail, e diz o que não conseguiu ler;
//   - a página (/api/google/*): o estado sem token nenhum, o dia, o compromisso novo (o link do Google Agenda, nada
//     criado) e o "Conectar" pelo site (o mesmo entrar do terminal, com o PKCE de verdade);
//   - o nó "Meu dia (Google)" das automações e o modelo "Resumo do dia de manhã".
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-meudia-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/google/conta');
const S = require('../src/google/servicos');
const { CLIENTE, resposta, googleFalso, autorizar, contaConectada: conectar } = require('./fixtures/googleFalso');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

let n = 0;
const arquivoNovo = () => path.join(HOME, '.gemini-code', 'google', `d${++n}`, 'google.json');
const contaConectada = (o = {}) => conectar({ arquivo: arquivoNovo(), ...o });
const RLO = String.fromCodePoint(0x202e);
const iso = (d) => d.toISOString();

// ---------------------------------------------------------------------------
// O fuso do Termux
// ---------------------------------------------------------------------------
test('o fuso: só no Android, só quando o Node acha UTC e ninguém escolheu; um valor estranho do Android não vale', () => {
  const F = require('../src/fusoHorario');
  const tenta = (o) => { const env = { ...(o.env || {}) }; const r = F.ajustarFuso({ plataforma: 'android', atual: () => 'UTC', lerFuso: () => 'America/Sao_Paulo\n', ...o, env }); return { r, tz: env.TZ }; };
  assert.deepEqual(tenta({}), { r: 'America/Sao_Paulo', tz: 'America/Sao_Paulo' });
  assert.deepEqual(tenta({ atual: () => 'Etc/UTC' }), { r: 'America/Sao_Paulo', tz: 'America/Sao_Paulo' });
  assert.deepEqual(tenta({ plataforma: 'linux' }), { r: '', tz: undefined }, 'fora do Android, nada');
  assert.deepEqual(tenta({ env: { TZ: 'Europe/Lisbon' } }), { r: '', tz: 'Europe/Lisbon' }, 'quem escolheu um TZ manda');
  assert.deepEqual(tenta({ atual: () => 'America/Recife' }), { r: '', tz: undefined }, 'o Node já achou o fuso');
  for (const ruim of ['', 'UTC', 'GMT', '../../etc/passwd', 'America/Nao_Existe', 'a b', `America/Sao_Paulo${RLO}`, 'x'.repeat(200)]) {
    assert.deepEqual(tenta({ lerFuso: () => ruim }), { r: '', tz: undefined }, JSON.stringify(ruim));
  }
  assert.deepEqual(tenta({ lerFuso: () => { throw new Error('sem getprop'); } }), { r: '', tz: undefined });
  assert.ok(F.fusoValido('America/Argentina/Buenos_Aires'));
  assert.ok(F.ehUtc('Etc/GMT+0') && F.ehUtc('') && !F.ehUtc('America/Sao_Paulo'));
  assert.equal(F.GETPROP, '/system/bin/getprop', 'o programa do sistema, nunca um achado no PATH');
});

// ---------------------------------------------------------------------------
// A agenda: todas as agendas marcadas
// ---------------------------------------------------------------------------
const EVENTOS = (agora) => {
  const em = (dias, h, m = 0) => new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dias, h, m);
  const dia = (dias) => { const d = em(dias, 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  return {
    primary: [
      { summary: 'Café com a Ana', start: { dateTime: iso(em(0, 8)) }, end: { dateTime: iso(em(0, 9)) }, htmlLink: 'https://www.google.com/calendar/event?eid=abc' },
      { summary: 'Dentista', location: 'Clínica', start: { dateTime: iso(em(0, 15)) }, end: { dateTime: iso(em(0, 16)) }, htmlLink: 'https://evil.example/phish' },
      { summary: 'Viagem', start: { dateTime: iso(em(1, 22)) }, end: { dateTime: iso(em(2, 6)) } },
    ],
    familia: [
      { summary: `Aniversário da vó${RLO}`, start: { date: dia(1) }, end: { date: dia(2) } },
      { summary: 'Férias das crianças', start: { date: dia(0) }, end: { date: dia(3) } },
    ],
  };
};
/** Como a API de verdade: só os eventos que cruzam o período pedido (timeMin, timeMax). */
function noPeriodo(u, itens) {
  const min = new Date(u.searchParams.get('timeMin'));
  const max = new Date(u.searchParams.get('timeMax'));
  const quando = (x) => S.dataDoGoogle(x).data;
  return itens.filter((e) => quando(e.end) > min && quando(e.start) < max);
}
function rotasDaAgenda(g, agora, { falhaFamilia = false, falhaPrincipal = false } = {}) {
  const ev = EVENTOS(agora);
  g.estado.rotas = [
    [/\/users\/me\/calendarList\?/, () => resposta(200, { items: [
      { id: 'familia123@group.calendar.google.com', summary: 'Família', selected: true },
      { id: 'eu@exemplo.com', summary: 'eu@exemplo.com', primary: true, selected: true },
      { id: 'escondida@group.calendar.google.com', summary: 'Escondida', selected: true, hidden: true },
      { id: 'nao-marcada@group.calendar.google.com', summary: 'Não marcada', selected: false },
      { id: 'apagada@group.calendar.google.com', summary: 'Apagada', selected: true, deleted: true },
      { id: '../../x', summary: 'Mal', selected: true },
    ] })],
    [/\/calendars\/primary\/events\?/, (u) => (falhaPrincipal ? resposta(500, {}) : resposta(200, { items: noPeriodo(u, ev.primary) }))],
    [/\/calendars\/familia123%40group\.calendar\.google\.com\/events\?/, (u) => (falhaFamilia ? resposta(403, {}) : resposta(200, { items: noPeriodo(u, ev.familia) }))],
  ];
}

test('as agendas: só as marcadas (a principal primeiro), nada escondido, apagado ou com id estranho', async () => {
  const { g, conta } = await contaConectada();
  rotasDaAgenda(g, new Date());
  const lista = await S.agendas(S.criarApi(conta, { fetchFn: g.fetchFn }));
  assert.deepEqual(lista, [
    { id: 'eu@exemplo.com', nome: 'eu@exemplo.com', principal: true },
    { id: 'familia123@group.calendar.google.com', nome: 'Família', principal: false },
  ]);
  assert.ok(!g.pedidos.some((p) => p.url.includes('..')));
});

test('os eventos de todas as agendas, juntos e em ordem; "hoje" é o dia inteiro e o que passou fica marcado', async () => {
  const { g, conta } = await contaConectada();
  const agora = new Date(2026, 10, 19, 12, 0); // meio-dia: o café já passou, o dentista não
  rotasDaAgenda(g, agora);
  const api = S.criarApi(conta, { fetchFn: g.fetchFn });
  const r = await S.eventos(api, { periodo: 'hoje', agora });
  assert.deepEqual(r.eventos.map((e) => [e.titulo, e.agenda]), [['Férias das crianças', 'Família'], ['Café com a Ana', ''], ['Dentista', '']]);
  assert.equal(r.eventos[1].link, 'https://www.google.com/calendar/event?eid=abc');
  assert.equal(r.eventos[2].link, '', 'um link que não é do Google não passa');
  const t = S.textoDaAgenda(r);
  assert.match(t, /- qui 19\/11 a sáb 21\/11 \(o dia todo\) Férias das crianças \[Família\]/);
  assert.match(t, /- qui 19\/11 08:00–09:00 Café com a Ana \(já passou\)/);
  assert.match(t, /- qui 19\/11 15:00–16:00 Dentista \(Clínica\)\n|- qui 19\/11 15:00–16:00 Dentista \(Clínica\)$/m);
  assert.ok(!/Dentista.*já passou/.test(t));
  // amanhã: a viagem que vira a noite e o aniversário (sem o caractere de direção)
  const a = await S.eventos(api, { periodo: 'amanha', agora });
  const ta = S.textoDaAgenda(a);
  assert.match(ta, /sex 20\/11 22:00 a sáb 21\/11 06:00 Viagem/);
  assert.match(ta, /sex 20\/11 \(o dia todo\) Aniversário da vó \[Família\]/);
  assert.ok(!ta.includes(RLO));
});

test('uma agenda que falha fica de fora (com o nome); a principal falhando é erro; um período inválido também', async () => {
  const { g, conta } = await contaConectada();
  const agora = new Date(2026, 10, 19, 12, 0);
  const api = S.criarApi(conta, { fetchFn: g.fetchFn });
  rotasDaAgenda(g, agora, { falhaFamilia: true });
  const r = await S.eventos(api, { periodo: 'hoje', agora });
  assert.deepEqual(r.falhas, ['Família']);
  assert.equal(r.eventos.length, 2);
  assert.match(S.textoDaAgenda(r), /\(não consegui ler: Família\)/);
  rotasDaAgenda(g, agora, { falhaPrincipal: true });
  await assert.rejects(S.eventos(api, { periodo: 'hoje', agora }), /HTTP 500/);
  await assert.rejects(S.eventos(api, { intervalo: { ini: agora, fim: agora } }), /período inválido/);
  // sem a lista de agendas (o escopo antigo, um erro): só a principal, como antes
  g.estado.rotas = g.estado.rotas.filter(([re]) => !String(re).includes('calendarList'));
  rotasDaAgenda(g, agora);
  g.estado.rotas.shift();
  const so = await S.eventos(api, { periodo: 'hoje', agora });
  assert.deepEqual(so.eventos.map((e) => e.titulo), ['Café com a Ana', 'Dentista']);
});

test('as tarefas: as atrasadas e as de hoje aparecem como tal (no dia do aparelho)', () => {
  const agora = new Date(2026, 10, 19, 23, 30);
  assert.equal(S.situacaoDaTarefa({ prazo: '2026-11-18' }, agora), 'atrasada');
  assert.equal(S.situacaoDaTarefa({ prazo: '2026-11-19' }, agora), 'hoje');
  assert.equal(S.situacaoDaTarefa({ prazo: '2026-11-20' }, agora), '');
  assert.equal(S.situacaoDaTarefa({ prazo: '' }, agora), '');
  assert.equal(S.situacaoDaTarefa({ prazo: '2026-11-01', feita: true }, agora), '');
  const t = S.textoDasTarefas([{ lista: 'Casa', itens: [{ titulo: 'Luz', prazo: '2026-11-18', notas: '' }, { titulo: 'Pão', prazo: '2026-11-19', notas: '' }, { titulo: 'Carro', prazo: '', notas: '' }] }], { agora });
  assert.match(t, /- \[ATRASADA\] Luz \(até 18\/11\/2026\)/);
  assert.match(t, /- \[HOJE\] Pão \(até 19\/11\/2026\)/);
  assert.match(t, /- Carro$/m);
});

// ---------------------------------------------------------------------------
// O resumo do dia (a notificação da manhã)
// ---------------------------------------------------------------------------
function rotasDoDia(g, agora, extras = {}) {
  rotasDaAgenda(g, agora, extras);
  g.estado.rotas.push(
    [/\/users\/@me\/lists\?/, () => (extras.falhaTarefas ? resposta(500, {}) : resposta(200, { items: [{ id: 'lista-um_1', title: 'Casa' }] }))],
    [/\/lists\/lista-um_1\/tasks\?/, () => resposta(200, { items: [
      { title: 'Pagar a luz', due: '2026-11-18T00:00:00.000Z' }, { title: 'Comprar pão', due: '2026-11-19T00:00:00.000Z' },
      { title: 'Levar o carro', due: '2026-11-25T00:00:00.000Z' }, { title: 'Sem prazo' },
    ] })],
    [/\/labels\/INBOX$/, () => resposta(200, { messagesUnread: 5, messagesTotal: 99 })],
  );
}

test('o resumo do dia: curto, os compromissos que faltam, as tarefas até o dia, só o NÚMERO de e-mails', async () => {
  const { g, conta } = await contaConectada();
  const agora = new Date(2026, 10, 19, 12, 0);
  rotasDoDia(g, agora);
  const api = S.criarApi(conta, { fetchFn: g.fetchFn });
  const r = await S.resumoDoDia(api, { agora });
  assert.equal(r.texto, 'dia todo Férias das crianças; 15:00 Dentista · 2 tarefas (1 atrasada): Pagar a luz, Comprar pão · 5 e-mails não lidos');
  assert.deepEqual(r.falhas, []);
  assert.deepEqual(r.pedidas, ['agenda', 'tarefas', 'emails']);
  assert.ok(!g.pedidos.some((p) => /\/messages/.test(p.url)), 'nenhum e-mail é lido: só o número da caixa de entrada');
  const am = await S.resumoDoDia(api, { agora, dia: 'amanha', incluir: ['agenda'] });
  assert.equal(am.texto, 'dia todo Férias das crianças; dia todo Aniversário da vó; 22:00 Viagem');
  // uma parte que falha não derruba as outras e diz o que faltou
  rotasDoDia(g, agora, { falhaTarefas: true });
  const f = await S.resumoDoDia(api, { agora });
  assert.match(f.texto, /15:00 Dentista · 5 e-mails não lidos · não consegui ler: tarefas$/);
  assert.match(f.erro, /HTTP 500/);
  // um serviço que a entrada não inclui fica de fora
  const sem = await S.resumoDoDia(api, { agora, tem: (s) => s !== 'gmail' });
  assert.ok(!/e-mail/.test(sem.texto));
  assert.deepEqual(sem.pedidas, ['agenda', 'tarefas']);
});

// ---------------------------------------------------------------------------
// O nó "Meu dia (Google)" e o modelo da manhã
// ---------------------------------------------------------------------------
test('o nó "Meu dia (Google)": valida, roda sem IA, falha com o motivo quando nada deu certo; o modelo das 7h valida', async () => {
  const { TIPOS } = require('../src/automacoes/nos');
  const no = TIPOS.google;
  assert.deepEqual(no.validar({}), { dia: 'hoje', incluir: ['agenda', 'tarefas', 'emails'] });
  assert.deepEqual(no.validar({ dia: 'amanha', incluir: 'tarefas, agenda' }), { dia: 'amanha', incluir: ['agenda', 'tarefas'] });
  assert.throws(() => no.validar({ dia: 'ontem' }), /hoje ou amanha/);
  assert.throws(() => no.validar({ incluir: ['agenda', 'senhas'] }), /incluir/);
  assert.throws(() => no.validar({ incluir: [] }), /incluir/);
  const deps = (r, conectado = true) => ({ google: () => ({ conectado: () => conectado, resumoDoDia: async () => r }) });
  const ok = await no.executar(no.validar({}), { deps: deps({ texto: `15:00 Dentista${RLO} · 5 e-mails não lidos`, eventos: [1], tarefas: [], naoLidos: 5, falhas: [], pedidas: ['agenda', 'emails'] }) });
  assert.deepEqual(ok.saida, { texto: '15:00 Dentista · 5 e-mails não lidos', eventos: 1, tarefas: 0, naoLidos: 5 });
  await assert.rejects(no.executar(no.validar({}), { deps: deps({}, false) }), /não está conectada/);
  await assert.rejects(no.executar(no.validar({}), { deps: deps({ texto: 'x', eventos: [], tarefas: [], naoLidos: null, falhas: ['agenda'], pedidas: ['agenda'], erro: 'a entrada no Google acabou' }) }), /não consegui ler o Google: a entrada no Google acabou/);
  // o modelo pronto valida e liga o texto do nó no aviso
  const F = require('../src/automacoes/fluxos');
  const modelo = F.validarFluxo(F.MODELOS['resumo-dia']());
  assert.equal(modelo.nos[0].tipo, 'google');
  assert.equal(modelo.nos[1].config.texto, '{{dia.texto}}');
  assert.deepEqual(modelo.gatilho, { tipo: 'diario', hora: '07:00' });
});

test('o motor roda o modelo da manhã de ponta a ponta: o resumo vira a notificação', async () => {
  const F = require('../src/automacoes/fluxos');
  const M = require('../src/automacoes/motor');
  const avisos = [];
  const r = await M.executar(F.validarFluxo(F.MODELOS['resumo-dia']()), {
    deps: {
      google: () => ({ conectado: () => true, resumoDoDia: async () => ({ texto: '15:00 Dentista · 2 e-mails não lidos', eventos: [{}], tarefas: [], naoLidos: 2, falhas: [], pedidas: ['agenda', 'emails'] }) }),
      notificar: async (titulo, texto) => { avisos.push([titulo, texto]); return 'enviada'; },
    },
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(avisos, [['O seu dia', '15:00 Dentista · 2 e-mails não lidos']]);
});

// ---------------------------------------------------------------------------
// A página: /api/google/*
// ---------------------------------------------------------------------------
function pedir(porta, caminho, { corpo, token } = {}) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({
      host: '127.0.0.1', port: porta, path: caminho, method: 'POST',
      headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    }, (res) => {
      const partes = [];
      res.on('data', (d) => partes.push(d));
      res.on('end', () => resolve({ status: res.statusCode, corpo: Buffer.concat(partes).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}
async function subirSite(t, google) {
  const site = require('../src/site/servidor');
  const token = 'd'.repeat(32);
  const s = site.criarServidorSite({
    token, google, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async () => { throw new Error('a página Meu dia nunca chama a IA'); },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const api = async (caminho, corpo = {}) => { const r = await pedir(porta, caminho, { corpo, token }); return { status: r.status, j: JSON.parse(r.corpo), bruto: r.corpo }; };
  return { s, porta, token, api };
}

test('site: /dia com a CSP fechada; /api/google/* pede a chave; o estado nunca mostra um token', async (t) => {
  const g = googleFalso();
  const conta = C.criarConta({ arquivo: arquivoNovo(), fetchFn: g.fetchFn });
  const { porta, api } = await subirSite(t, { conta, fetchFn: g.fetchFn });
  const pagina = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: porta, path: '/dia', headers: { host: `127.0.0.1:${porta}` } }, (res) => {
    let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => resolve({ status: res.statusCode, corpo: c, csp: res.headers['content-security-policy'] }));
  }));
  assert.equal(pagina.status, 200);
  assert.match(pagina.csp, /default-src 'none'/);
  assert.match(pagina.corpo, /<script src="\/dia\.js"><\/script>/);
  assert.equal((await pedir(porta, '/api/google/estado', {})).status, 401);
  const e = await api('/api/google/estado');
  assert.deepEqual(e.j, { configurado: false, conectado: false, servicos: [], conta: '', pedidos: ['gmail', 'agenda', 'tarefas'], entrando: false });
  const sem = await api('/api/google/entrar');
  assert.equal(sem.status, 409);
  assert.match(sem.j.erro, /gemini-code google configurar/);
  assert.deepEqual((await api('/api/google/dia')).j.conectado, false);
  assert.equal((await api('/api/google/nada')).status, 404);
});

test('site: "Conectar ao Google" faz o entrar de verdade (o link, a volta ao 127.0.0.1, o PKCE) e o estado acompanha', async (t) => {
  const g = googleFalso();
  const conta = C.criarConta({ arquivo: arquivoNovo(), fetchFn: g.fetchFn });
  conta.configurar(CLIENTE);
  g.estado.rotas = [[/\/profile$/, () => resposta(200, { emailAddress: 'eu@exemplo.com' })]];
  const { api } = await subirSite(t, { conta, fetchFn: g.fetchFn });
  const r = await api('/api/google/entrar');
  assert.equal(r.status, 200);
  assert.ok(r.j.url.startsWith(`${C.AUTORIZAR}?`));
  assert.equal(new URL(r.j.url).searchParams.get('code_challenge_method'), 'S256');
  assert.equal((await api('/api/google/estado')).j.entrando, true);
  // de novo enquanto espera: o mesmo endereço (o mesmo state), sem um segundo servidor
  const de2 = await api('/api/google/entrar');
  assert.deepEqual(de2.j, { url: r.j.url, jaEsperando: true });
  assert.equal((await autorizar(g, r.j.url)).status, 200);
  let e;
  for (let i = 0; i < 100; i++) { e = (await api('/api/google/estado')).j; if (!e.entrando) break; await new Promise((ok) => setTimeout(ok, 20)); }
  assert.deepEqual(e, { configurado: true, conectado: true, servicos: ['gmail', 'agenda', 'tarefas'], conta: 'eu@exemplo.com', pedidos: ['gmail', 'agenda', 'tarefas'], entrando: false, ultimo: { ok: true, servicos: ['gmail', 'agenda', 'tarefas'], faltaram: [] } });
  const tudo = JSON.stringify(e);
  assert.ok(!tudo.includes('ya29') && !tudo.includes('renovacao') && !tudo.includes(CLIENTE.segredo));
});

test('site: o dia (hoje, amanhã, tarefas, e-mails) chega limpo e sem token; uma parte que falha vira um aviso', async (t) => {
  const { g, conta } = await contaConectada();
  const agora = new Date();
  // v0.70.0: a Principal primeiro
  const rotasDeEmail = [
    [/\/messages\?/, (u) => resposta(200, { messages: u.searchParams.get('q') === 'in:inbox category:primary is:unread' ? [{ id: 'm1aaaaaa' }] : [] })],
    [/\/messages\/m1aaaaaa\?format=metadata/, () => resposta(200, { id: 'm1aaaaaa', internalDate: String(Date.now()), labelIds: ['UNREAD'], snippet: 'Seu boleto', payload: { headers: [{ name: 'From', value: `Banco${RLO} <b@banco.com>` }, { name: 'Subject', value: 'Boleto' }] } })],
  ];
  rotasDoDia(g, agora);
  g.estado.rotas.push(...rotasDeEmail);
  const { api } = await subirSite(t, { conta, fetchFn: g.fetchFn });
  const d = await api('/api/google/dia');
  assert.equal(d.status, 200);
  assert.equal(d.j.conectado, true);
  assert.deepEqual(d.j.hoje.map((e) => e.titulo), ['Férias das crianças', 'Café com a Ana', 'Dentista']);
  assert.deepEqual(d.j.amanha.map((e) => e.titulo), ['Férias das crianças', 'Aniversário da vó', 'Viagem'], 'o que dura vários dias aparece nos dois');
  assert.equal(d.j.hoje[1].link, 'https://www.google.com/calendar/event?eid=abc');
  assert.equal(d.j.hoje[2].link, undefined);
  assert.equal(d.j.hoje[0].agenda, 'Família');
  assert.deepEqual(d.j.tarefas.map((x) => [x.titulo, x.lista]).slice(0, 2), [['Pagar a luz', 'Casa'], ['Comprar pão', 'Casa']]);
  assert.equal(d.j.emails.naoLidos, 5);
  assert.equal(d.j.emails.onde, 'principal');
  assert.deepEqual(d.j.emails.lista[0], { id: 'm1aaaaaa', de: 'Banco <b@banco.com>', assunto: 'Boleto', trecho: 'Seu boleto', data: d.j.emails.lista[0].data, naoLido: true, link: 'https://mail.google.com/mail/u/0/#all/m1aaaaaa' });
  assert.deepEqual(d.j.erros, {});
  assert.ok(!d.bruto.includes('ya29') && !d.bruto.includes(RLO));
  // v0.70.0: lido há pouco, o dia vem guardado (nenhum pedido novo ao Google); "Atualizar" (forcar) lê de novo
  const pedidosAntes = g.pedidos.length;
  const deNovo = await api('/api/google/dia');
  assert.equal(deNovo.j.guardado, true);
  assert.equal(g.pedidos.length, pedidosAntes, 'nenhum pedido novo');
  // as tarefas falham: o resto chega, e o aviso diz qual parte
  rotasDoDia(g, agora, { falhaTarefas: true });
  g.estado.rotas.push(...rotasDeEmail);
  const f = await api('/api/google/dia', { forcar: true });
  assert.ok(g.pedidos.length > pedidosAntes, 'forcar lê de novo');
  assert.match(f.j.erros.tarefas, /HTTP 500/);
  assert.equal(f.j.hoje.length, 3);
  // com um erro, nada fica guardado: a próxima leitura tenta de novo
  rotasDoDia(g, agora);
  g.estado.rotas.push(...rotasDeEmail);
  const ok2 = await api('/api/google/dia');
  assert.equal(ok2.j.guardado, undefined);
  assert.deepEqual(ok2.j.erros, {});
});

test('site: sem nada não lido na Principal (ou sem as categorias do Gmail), a lista vem da caixa de entrada', async (t) => {
  const { g, conta } = await contaConectada();
  rotasDoDia(g, new Date());
  g.estado.rotas.push(
    [/\/messages\?/, (u) => resposta(200, { messages: u.searchParams.get('q') === 'in:inbox is:unread' ? [{ id: 'm2bbbbbb' }] : [] })],
    [/\/messages\/m2bbbbbb\?format=metadata/, () => resposta(200, { id: 'm2bbbbbb', internalDate: String(Date.now()), payload: { headers: [{ name: 'Subject', value: 'Promoção' }] } })],
  );
  const { api } = await subirSite(t, { conta, fetchFn: g.fetchFn });
  const d = await api('/api/google/dia');
  assert.equal(d.j.emails.onde, 'entrada');
  assert.deepEqual(d.j.emails.lista.map((m) => m.assunto), ['Promoção']);
});

test('Gmail: um e-mail apagado entre a lista e a leitura fica de fora, e a busca continua', async () => {
  const { g, conta } = await contaConectada();
  g.estado.rotas = [
    [/\/messages\?/, () => resposta(200, { messages: [{ id: 'm1aaaaaa' }, { id: 'apagado1' }, { id: 'm3cccccc' }] })],
    [/\/messages\/apagado1\?/, () => resposta(404, { error: { code: 404 } })],
    [/\/messages\/m[13][ac]+\?format=metadata/, (u) => resposta(200, { id: u.pathname.split('/').pop(), internalDate: String(Date.now()), payload: { headers: [{ name: 'Subject', value: `assunto ${u.pathname.split('/').pop()}` }] } })],
  ];
  const r = await S.buscarEmails(S.criarApi(conta, { fetchFn: g.fetchFn }), { max: 10 });
  assert.deepEqual(r.emails.map((m) => m.id), ['m1aaaaaa', 'm3cccccc']);
  // outro erro (o Google negou) continua sendo erro
  g.estado.rotas[1] = [/\/messages\/apagado1\?/, () => resposta(403, {})];
  await assert.rejects(S.buscarEmails(S.criarApi(conta, { fetchFn: g.fetchFn }), { max: 10 }), /negou/);
});

test('site: o compromisso novo é só o link do Google Agenda (nada criado); dados ruins são recusados', async (t) => {
  const g = googleFalso();
  const conta = C.criarConta({ arquivo: arquivoNovo(), fetchFn: g.fetchFn });
  const { api } = await subirSite(t, { conta, fetchFn: g.fetchFn });
  const r = await api('/api/google/evento', { titulo: 'Dentista', inicio: '2026-11-25 15:00', minutos: 30, local: 'Clínica' });
  assert.equal(r.status, 200);
  const u = new URL(r.j.url);
  assert.equal(`${u.origin}${u.pathname}`, 'https://calendar.google.com/calendar/render');
  assert.equal(u.searchParams.get('text'), 'Dentista');
  assert.match(r.j.resumo, /^Dentista — qua 25\/11 15:00–15:30 \(Clínica\)$/);
  assert.equal(g.pedidos.length, 0, 'nenhum pedido ao Google: o evento não é criado por aqui');
  const dia = await api('/api/google/evento', { titulo: 'Férias', inicio: '2026-12-20' });
  assert.match(dia.j.url, /dates=20261220%2F20261221/);
  assert.equal((await api('/api/google/evento', { titulo: '', inicio: '2026-11-25' })).status, 400);
  assert.equal((await api('/api/google/evento', { titulo: 'x', inicio: 'amanhã de tarde' })).status, 400);
  assert.equal((await api('/api/google/evento', { titulo: { a: 1 }, inicio: '2026-11-25' })).status, 400);
});

// ---------------------------------------------------------------------------
// O terminal: gemini-code google hoje
// ---------------------------------------------------------------------------
test('o comando "google hoje": a agenda, as tarefas e o número de e-mails, sem as marcas para o modelo', async () => {
  const gc = require('../src/googleCommands');
  const { g, conta } = await contaConectada();
  rotasDoDia(g, new Date());
  const r = await gc.executar(['hoje'], { conta, fetchFn: g.fetchFn });
  assert.equal(r.codigo, 0);
  const txt = r.linhas.map((l) => l.texto).join('\n');
  assert.match(txt, /^Hoje:/);
  assert.match(txt, /Dentista \(Clínica\)/);
  assert.match(txt, /Férias das crianças \[Família\]/);
  assert.match(txt, /tarefa ATRASADA: Pagar a luz/);
  assert.match(txt, /5 e-mails não lidos/);
  assert.ok(!txt.includes('AGENDA DO USUÁRIO'));
  const semConta = C.criarConta({ arquivo: arquivoNovo(), fetchFn: g.fetchFn });
  assert.equal((await gc.executar(['amanha'], { conta: semConta })).codigo, 1);
});
