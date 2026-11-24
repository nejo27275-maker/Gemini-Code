'use strict';
// v0.69.0: "Meu dia" num Chrome/Chromium de verdade: sem o app do Google (como configurar), o "Conectar ao Google" (o
// link, a volta ao 127.0.0.1 com o PKCE de verdade e a página que se atualiza sozinha), o dia (hoje, amanhã, tarefas,
// e-mails, os links só do Google), o compromisso novo (o link do Google Agenda) e o celular. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-dia-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const C = require('../src/google/conta');
const { CLIENTE, resposta, googleFalso, autorizar } = require('./fixtures/googleFalso');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';
// v0.70.0: a voz do navegador de mentira (guarda o que seria falado) e, quando pedido, o relógio da página fixo
const FALAS = 'window.__falas = []; if (window.speechSynthesis) { speechSynthesis.speak = (u) => { __falas.push(u.text); }; speechSynthesis.cancel = () => { __falas.push("<cancelou>"); }; }';
async function abrir(url, { largura = 1280, altura = 900, celular = false, agoraFixo = null } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR + FALAS + (agoraFixo ? `; Date.now = () => ${Number(agoraFixo)};` : '') });
  await nav.abrir(url);
  return nav;
}
async function js(nav, expr) {
  const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
  return r.result ? r.result.value : undefined;
}
async function esperar(nav, expr, ms = 15000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* carregando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const texto = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).textContent`);
const visivel = (nav, id) => js(nav, `!document.getElementById(${JSON.stringify(id)}).hidden`);
const clicar = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).click()`);

/** O dia de hoje no "Google" falso: duas agendas, tarefas e um e-mail. */
function rotasDoDia(g) {
  const agora = new Date();
  const em = (dias, h, m = 0) => new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dias, h, m).toISOString();
  const dia = (dias) => { const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dias); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const ontem = dia(-1);
  g.estado.rotas = [
    [/\/profile$/, () => resposta(200, { emailAddress: 'eu@exemplo.com' })],
    [/\/users\/me\/calendarList\?/, () => resposta(200, { items: [{ id: 'eu@exemplo.com', primary: true, selected: true, summary: 'eu' }, { id: 'fam@group.calendar.google.com', selected: true, summary: 'Família' }] })],
    [/\/calendars\/primary\/events\?/, (u) => {
      const min = new Date(u.searchParams.get('timeMin'));
      const itens = [
        { summary: 'Café', start: { dateTime: em(0, 0, 10) }, end: { dateTime: em(0, 0, 20) }, htmlLink: 'https://www.google.com/calendar/event?eid=cafe' },
        { summary: 'Dentista', location: 'Clínica', start: { dateTime: em(0, 23, 30) }, end: { dateTime: em(0, 23, 50) }, htmlLink: 'https://evil.example/x' },
        { summary: 'Reunião', start: { dateTime: em(1, 10) }, end: { dateTime: em(1, 11) } },
      ];
      return resposta(200, { items: itens.filter((e) => new Date(e.end.dateTime) > min) });
    }],
    [/\/calendars\/fam%40group\.calendar\.google\.com\/events\?/, () => resposta(200, { items: [{ summary: 'Aniversário da vó', start: { date: dia(1) }, end: { date: dia(2) } }] })],
    [/\/users\/@me\/lists\?/, () => resposta(200, { items: [{ id: 'lista-um_1', title: 'Casa' }] })],
    [/\/lists\/lista-um_1\/tasks\?/, () => resposta(200, { items: [{ title: 'Pagar a luz', due: `${ontem}T00:00:00.000Z` }, { title: 'Comprar pão', due: `${dia(0)}T00:00:00.000Z`, notes: 'o integral' }, { title: 'Sem prazo' }] })],
    [/\/labels\/INBOX$/, () => resposta(200, { messagesUnread: 3, messagesTotal: 40 })],
    [/\/messages\?/, () => resposta(200, { messages: [{ id: 'm1aaaaaa' }] })],
    [/\/messages\/m1aaaaaa\?format=metadata/, () => resposta(200, { id: 'm1aaaaaa', internalDate: String(Date.now()), labelIds: ['UNREAD'], snippet: 'Seu boleto vence amanhã', payload: { headers: [{ name: 'From', value: 'Banco <b@banco.com>' }, { name: 'Subject', value: '<img src=x onerror=alert(1)> Boleto' }] } })],
  ];
}

// v0.70.0: o tempo e o versículo de mentira (o Open-Meteo e a Bíblia instalada ficam fora do teste)
const TEMPO = {
  cidades: () => ['Recife', 'São Paulo'],
  previsao: async (c) => {
    if (!['Recife', 'São Paulo'].includes(c)) throw new Error('cidade fora da lista');
    return { cidade: c, hoje: { max: 31, min: 22, chuva: 40, condicao: 'parcialmente nublado' }, amanha: { max: 30, min: 21, chuva: 85, condicao: 'chuva' }, de: Date.now() };
  },
};
function bibliaDeTeste() {
  const B = require('../src/biblia');
  return {
    ...B, traducoes: () => [{ id: 'teste', nome: 'Bíblia de Teste', abreviacao: 'BT', licenca: 'teste', atribuicao: 'Texto inventado.' }],
    traducao: () => ({ livros: [] }),
    versiculoDoDia: () => ({ referencia: 'Salmos 23:1', texto: 'Texto inventado do versículo de teste.', ref: B.refDoDia() }),
  };
}
async function subir(t, conta, g, { semExtras = false } = {}) {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({
    google: { conta, fetchFn: g.fetchFn }, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async () => ({ texto: '', historico: [] }),
    ...(semExtras ? {} : { tempo: TEMPO, biblia: bibliaDeTeste() }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  return s;
}

test('Meu dia no navegador: sem o app do Google, conectar pelo site, o dia, os links só do Google, o compromisso e o celular', { skip: pular, timeout: 180000 }, async (t) => {
  const g = googleFalso();
  rotasDoDia(g);
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav', 'google.json'), fetchFn: g.fetchFn });
  const s = await subir(t, conta, g);
  const agoraDeVerdade = new Date();
  const meioDia = new Date(agoraDeVerdade.getFullYear(), agoraDeVerdade.getMonth(), agoraDeVerdade.getDate(), 12, 0).getTime();
  const nav = await abrir(s.endereco('/dia'), { agoraFixo: meioDia });
  t.after(() => nav.fechar());

  // 1) sem o app do Google: como configurar
  await esperar(nav, '!document.getElementById("conectar").hidden');
  assert.equal(await visivel(nav, 'sem-cliente'), true);
  assert.equal(await visivel(nav, 'com-cliente'), false);
  assert.match(await texto(nav, 'sem-cliente'), /gemini-code google configurar/);

  // 2) com o app: "Conectar ao Google" mostra o link (o toque da pessoa abre) e a página espera
  conta.configurar(CLIENTE);
  await js(nav, 'location.reload()');
  await esperar(nav, '!document.getElementById("com-cliente").hidden');
  await clicar(nav, 'btn-conectar');
  await esperar(nav, '!document.getElementById("esperando").hidden');
  const link = await js(nav, 'document.getElementById("link-google").href');
  assert.ok(link.startsWith(`${C.AUTORIZAR}?`), link);
  assert.equal(await js(nav, 'document.getElementById("link-google").rel'), 'noopener noreferrer');
  // a pessoa autoriza no "Google" (outra aba) e volta: a página percebe sozinha
  assert.equal((await autorizar(g, link)).status, 200);
  await esperar(nav, '!document.getElementById("conteudo").hidden', 20000);
  assert.match(await texto(nav, 'status'), /Pronto: o Google está conectado/);

  // 3) o dia
  await esperar(nav, 'document.querySelectorAll("#lista-hoje li").length === 2');
  assert.match(await texto(nav, 't-hoje'), /^Hoje — \w/);
  assert.match(await texto(nav, 'conta'), /Conectado \(eu@exemplo\.com\)/);
  const hoje = await js(nav, '[...document.querySelectorAll("#lista-hoje li")].map((li) => li.textContent)');
  assert.match(hoje[0], /00:10–00:20Café.*já passou/);
  assert.match(hoje[1], /23:30–23:50DentistaClínica/);
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-hoje li")[0].classList.contains("passou")'), true);
  const linksHoje = await js(nav, '[...document.querySelectorAll("#lista-hoje a")].map((a) => a.href)');
  assert.deepEqual(linksHoje, ['https://www.google.com/calendar/event?eid=cafe'], 'o link que não é do Google não aparece');
  const amanha = await js(nav, '[...document.querySelectorAll("#lista-amanha li")].map((li) => li.textContent)');
  assert.equal(amanha.length, 2);
  assert.match(amanha[0], /dia todoAniversário da vóFamília/);
  assert.match(amanha[1], /10:00–11:00Reunião/);
  const tarefas = await js(nav, '[...document.querySelectorAll("#lista-tarefas li")].map((li) => li.textContent)');
  assert.match(tarefas[0], /atrasadaPagar a luz/);
  assert.match(tarefas[1], /hojeComprar pãoo integral · Casa/);
  assert.match(tarefas[2], /Sem prazo/);
  assert.equal(await texto(nav, 't-emails'), 'E-mails não lidos (3 na caixa de entrada)');
  assert.match(await texto(nav, 'emails-onde'), /Principal/);
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-emails img").length'), 0, 'o assunto é texto, nunca HTML');
  assert.match(await js(nav, 'document.querySelector("#lista-emails li").textContent'), /<img src=x onerror=alert\(1\)> Boleto/);
  assert.equal(await js(nav, 'document.querySelector("#lista-emails a").href'), 'https://mail.google.com/mail/u/0/#all/m1aaaaaa');
  assert.equal(await visivel(nav, 'erros'), false);

  // v0.70.0: o próximo compromisso (o relógio da página está ao meio-dia), o tempo, o versículo e o "Ouvir"
  assert.equal(await texto(nav, 'proximo'), 'Daqui a 11h30: Dentista (23:30, Clínica)');
  await esperar(nav, 'document.querySelectorAll("#cidade option").length === 3');
  await js(nav, `(() => { const c = document.getElementById('cidade'); c.value = 'Recife'; c.dispatchEvent(new Event('change')); })()`);
  await esperar(nav, '!document.getElementById("tempo-hoje").hidden');
  assert.equal(await texto(nav, 'tempo-hoje'), 'Hoje em Recife: 31° / 22°, chuva 40%, parcialmente nublado');
  assert.equal(await texto(nav, 'tempo-amanha'), 'Amanhã: 30° / 21°, chuva 85%, chuva');
  await esperar(nav, '!document.getElementById("secao-versiculo").hidden');
  assert.equal(await texto(nav, 'versiculo-ref'), 'Salmos 23:1');
  assert.equal(await visivel(nav, 'btn-ouvir'), true);
  await clicar(nav, 'btn-ouvir');
  const falado = (await js(nav, 'window.__falas.filter((x) => x !== "<cancelou>").join(" ")'));
  assert.match(falado, /^Boa (tarde|noite)|^Bom dia/);
  assert.match(falado, /Você tem um compromisso: às 23 e 30, Dentista, em Clínica\./);
  assert.match(falado, /1 tarefa atrasada: Pagar a luz\. Para hoje: Comprar pão\./);
  assert.match(falado, /3 e-mails não lidos na caixa de entrada\./);
  assert.match(falado, /Em Recife, máxima de 31 graus, mínima de 22, chance de chuva de 40 por cento, parcialmente nublado\./);
  assert.match(falado, /O versículo do dia, Salmos 23:1: Texto inventado do versículo de teste\./);
  assert.equal(await texto(nav, 'btn-ouvir-texto'), 'Parar de falar');
  await clicar(nav, 'btn-ouvir');
  assert.equal(await texto(nav, 'btn-ouvir-texto'), 'Ouvir o meu dia');
  // a cidade fica guardada neste aparelho: recarregando, a previsão volta sozinha (a marca na página antiga garante que a
  // espera olha a página nova, e não a que ainda está saindo)
  await js(nav, 'window.__paginaAntiga = true; location.reload()');
  await esperar(nav, '!window.__paginaAntiga && !document.getElementById("tempo-hoje").hidden');
  assert.equal(await js(nav, 'document.getElementById("cidade").value'), 'Recife');
  await esperar(nav, 'document.querySelectorAll("#lista-hoje li").length === 2');

  // 4) o compromisso novo: o link do Google Agenda (nada criado)
  const antes = g.pedidos.length;
  await js(nav, `(() => { const $ = (i) => document.getElementById(i); $('ev-titulo').value = 'Dentista'; $('ev-dia').value = '2026-11-25'; $('ev-hora').value = '15:00'; $('ev-minutos').value = '30'; $('ev-local').value = 'Clínica'; })()`);
  await js(nav, 'document.getElementById("form-evento").requestSubmit()');
  await esperar(nav, '!document.getElementById("ev-pronto").hidden');
  assert.equal(await texto(nav, 'ev-resumo'), 'Dentista — qua 25/11 15:00–15:30 (Clínica)');
  assert.match(await js(nav, 'document.getElementById("ev-abrir").href'), /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=Dentista&/);
  assert.equal(g.pedidos.length, antes, 'nenhum pedido ao Google para o compromisso');
  // sem título: a página avisa e não chama ninguém
  await js(nav, `(() => { document.getElementById('ev-titulo').value = ''; document.getElementById('form-evento').requestSubmit(); })()`);
  assert.match(await texto(nav, 'status'), /Escreva o que é o compromisso/);

  assert.deepEqual(await js(nav, 'window.__erros'), []);

  // 5) no celular: nada sai para o lado
  const cel = await abrir(s.endereco('/dia'), { largura: 390, altura: 844, celular: true });
  t.after(() => cel.fechar());
  await esperar(cel, 'document.querySelectorAll("#lista-hoje li").length === 2');
  assert.ok(await js(cel, 'document.documentElement.scrollWidth <= 390'), 'sem rolagem para o lado');
  assert.deepEqual(await js(cel, 'window.__erros'), []);
});

test('Meu dia no navegador: a entrada que acabou (7 dias) volta para o "Conectar", com o motivo', { skip: pular, timeout: 120000 }, async (t) => {
  const g = googleFalso();
  rotasDoDia(g);
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav2', 'google.json'), fetchFn: g.fetchFn });
  conta.configurar(CLIENTE);
  await conta.entrar({ abrirUrl: async (u) => { await autorizar(g, u); return true; } });
  // o acesso vence e a renovação é recusada (os 7 dias do modo de teste)
  g.estado.recusarAcesso = 'ya29.acesso-1';
  g.estado.renovacao = 'invalid_grant';
  const s = await subir(t, conta, g);
  const nav = await abrir(s.endereco('/dia'));
  t.after(() => nav.fechar());
  await esperar(nav, '!document.getElementById("conteudo").hidden || !document.getElementById("conectar").hidden');
  // a primeira leitura já descobre: cada parte diz o motivo; e a conta passa a "não conectada"
  await esperar(nav, '!document.getElementById("erros").hidden');
  assert.match(await texto(nav, 'erros'), /7 dias/);
  assert.equal(conta.estado().conectado, false);
  await js(nav, 'location.reload()');
  await esperar(nav, '!document.getElementById("com-cliente").hidden');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
