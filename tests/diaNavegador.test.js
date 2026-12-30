'use strict';
// v0.69.0: "Meu dia" num Chrome/Chromium de verdade: sem o app do Google (como configurar), o "Conectar ao Google" (o
// link, a volta ao 127.0.0.1 com o PKCE de verdade e a página que se atualiza sozinha), o dia (hoje, amanhã, tarefas,
// e-mails, os links só do Google), o compromisso novo (o link do Google Agenda), o celular, (v0.71.0) o Drive e (v0.72.0)
// a busca, o leitor e o aviso antes do compromisso. Pulado sem navegador.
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
// v0.70.0: a voz do navegador de mentira (guarda o que seria falado)
const FALAS = 'window.__falas = []; if (window.speechSynthesis) { speechSynthesis.speak = (u) => { __falas.push(u.text); }; speechSynthesis.cancel = () => { __falas.push("<cancelou>"); }; }';
// v0.88.0: um relógio só, parado ao meio-dia do dia em que o teste começa, para a página (o `Date.now()` e o `new Date()`),
// o servidor (a opção `agora`) e o "Google" falso. Antes só o `Date.now()` da página ficava ao meio-dia e o servidor
// seguia o relógio de verdade: perto da meia-noite o compromisso das 23:30 já tinha passado para o servidor e não para a
// página (o CI de 06/12 às 23:54), e logo depois da meia-noite o café das 00:10 ainda não tinha passado.
function meioDiaDeHoje() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0).getTime();
}
const RELOGIO = (ms) => `;(() => { const Real = Date; const fixo = ${Number(ms)}; class Data extends Real { constructor(...a) { if (a.length) super(...a); else super(fixo); } static now() { return fixo; } } window.Date = Data; })();`;
async function abrir(url, { largura = 1280, altura = 900, celular = false, agora } = {}) {
  assert.ok(Number.isFinite(agora), 'a página abre com o relógio do teste');
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR + FALAS + RELOGIO(agora) });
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

/** O dia de hoje no "Google" falso (o dia do relógio do teste): duas agendas, tarefas e um e-mail. */
function rotasDoDia(g, relogio) {
  const agora = new Date(relogio);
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
    [/\/messages\/m1aaaaaa\?format=metadata/, () => resposta(200, { id: 'm1aaaaaa', internalDate: String(relogio), labelIds: ['UNREAD'], snippet: 'Seu boleto vence amanhã', payload: { headers: [{ name: 'From', value: 'Banco <b@banco.com>' }, { name: 'Subject', value: '<img src=x onerror=alert(1)> Boleto' }] } })],
  ];
}

// v0.70.0: o tempo e o versículo de mentira (o Open-Meteo e a Bíblia instalada ficam fora do teste)
const { openMeteoFalso } = require('./fixtures/cidadesFalsas');
const { criarSessao } = require('./auditoriaPagina');
function bibliaDeTeste() {
  const B = require('../src/biblia');
  return {
    ...B, traducoes: () => [{ id: 'teste', nome: 'Bíblia de Teste', abreviacao: 'BT', licenca: 'teste', atribuicao: 'Texto inventado.' }],
    traducao: () => ({ livros: [] }),
    versiculoDoDia: () => ({ referencia: 'Salmos 23:1', texto: 'Texto inventado do versículo de teste.', ref: B.refDoDia() }),
  };
}
// a lista das cidades: escolher uma capital pelo nome, e o texto da escolhida
const escolherCapital = (nome) => `(() => { const c = document.getElementById('cidade'); c.value = [...c.options].find((o) => o.textContent === ${JSON.stringify(nome)}).value; c.dispatchEvent(new Event('change')); })()`;
const CIDADE_ESCOLHIDA = 'document.getElementById("cidade").selectedOptions[0].textContent';
async function subir(t, conta, g, { semExtras = false, relogio, meteo = openMeteoFalso() } = {}) {
  assert.ok(Number.isFinite(relogio), 'o servidor sobe com o relógio do teste');
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({
    agora: () => new Date(relogio),
    google: { conta, fetchFn: g.fetchFn }, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async () => ({ texto: '', historico: [] }),
    ...(semExtras ? {} : { tempo: require('../src/tempo').criarTempo(meteo), biblia: bibliaDeTeste() }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  return s;
}

test('Meu dia no navegador: sem o app do Google, conectar pelo site, o dia, os links só do Google, o compromisso e o celular', { skip: pular, timeout: 180000 }, async (t) => {
  const meioDia = meioDiaDeHoje();
  const g = googleFalso();
  rotasDoDia(g, meioDia);
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav', 'google.json'), fetchFn: g.fetchFn });
  const s = await subir(t, conta, g, { relogio: meioDia });
  const nav = await abrir(s.endereco('/dia'), { agora: meioDia });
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
  assert.match(tarefas[2], /^sem prazoSem prazo/);
  assert.equal(await texto(nav, 't-emails'), 'E-mails não lidos (3 na caixa de entrada)');
  assert.match(await texto(nav, 'emails-onde'), /Principal/);
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-emails img").length'), 0, 'o assunto é texto, nunca HTML');
  assert.match(await js(nav, 'document.querySelector("#lista-emails li").textContent'), /<img src=x onerror=alert\(1\)> Boleto/);
  assert.equal(await js(nav, 'document.querySelector("#lista-emails a").href'), 'https://mail.google.com/mail/u/0/#all/m1aaaaaa');
  assert.equal(await visivel(nav, 'erros'), false);

  // v0.70.0: o próximo compromisso (o relógio da página está ao meio-dia), o tempo, o versículo e o "Ouvir"
  assert.equal(await texto(nav, 'proximo'), 'Daqui a 11h30: Dentista (23:30, Clínica)');
  await esperar(nav, 'document.querySelectorAll("#cidade option").length === 28');
  await js(nav, escolherCapital('Recife'));
  await esperar(nav, '/Recife/.test(document.getElementById("tempo-hoje").textContent)'); // antes, a linha diz "Lendo a previsão…"
  assert.equal(await texto(nav, 'tempo-hoje'), 'Hoje em Recife: 31° / 22°, parcialmente nublado, chance de chuva: 40%');
  assert.equal(await texto(nav, 'tempo-amanha'), 'Amanhã: 30° / 21°, chuva, chance de chuva: 85%');
  // v0.114.0: o dia em números, logo no alto (o que já passou não conta); um toque leva para a parte, com o foco nela
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#resumo button")].map((b) => b.textContent)'), ['1 na agenda', '3 tarefas', '3 não lidos', '31° Recife']);
  await js(nav, 'document.querySelectorAll("#resumo button")[1].click()');
  assert.equal(await js(nav, 'document.activeElement.textContent'), 'Tarefas');
  await js(nav, 'document.querySelectorAll("#resumo button")[3].click()');
  assert.equal(await js(nav, 'document.activeElement.textContent'), 'Tempo');
  // o desenho de cada dia é o do tempo dele, e o nome de cada link diz o que ele abre
  const D = require('../src/site/publico/desenhos-nucleo');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".tempo-dia path")].map((p) => p.getAttribute("d"))'), [D.traco('tempo'), D.traco('chuva')]);
  assert.equal(await js(nav, 'document.querySelector("#lista-hoje a").getAttribute("aria-label")'), 'Abrir no Google Agenda: Café');
  assert.match(await js(nav, 'document.querySelector("#lista-emails a").getAttribute("aria-label")'), /^Abrir no Gmail: <img src=x/);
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
  await esperar(nav, '!window.__paginaAntiga && /Recife/.test(document.getElementById("tempo-hoje").textContent)');
  assert.equal(await js(nav, CIDADE_ESCOLHIDA), 'Recife');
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
  const cel = await abrir(s.endereco('/dia'), { largura: 390, altura: 844, celular: true, agora: meioDia });
  t.after(() => cel.fechar());
  await esperar(cel, 'document.querySelectorAll("#lista-hoje li").length === 2');
  assert.ok(await js(cel, 'document.documentElement.scrollWidth <= 390'), 'sem rolagem para o lado');
  assert.deepEqual(await js(cel, 'window.__erros'), []);
});

// v0.114.0: a previsão em qualquer cidade: a janela que procura pelo nome, e a escolhida que fica neste aparelho
test('Meu dia no navegador: procurar uma cidade que não é capital, escolher, desistir, e a que já estava guardada', { skip: pular, timeout: 120000 }, async (t) => {
  const meioDia = meioDiaDeHoje();
  const g = googleFalso();
  const meteo = openMeteoFalso();
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav-cidade', 'google.json'), fetchFn: g.fetchFn });
  const s = await subir(t, conta, g, { relogio: meioDia, meteo });
  const nav = await abrir(s.endereco('/dia'), { largura: 390, altura: 844, celular: true, agora: meioDia });
  t.after(() => nav.fechar());
  const recarregar = async () => { await js(nav, 'window.__paginaAntiga = true; location.reload()'); await esperar(nav, '!window.__paginaAntiga && document.querySelectorAll("#cidade option").length >= 28'); };
  const procurar = async (nome) => {
    await js(nav, `(() => { const c = document.querySelector('#dlg-cidade input'); c.value = ${JSON.stringify(nome)}; c.form.requestSubmit(); })()`);
    await esperar(nav, '!/Procurando/.test(document.querySelector("#dlg-cidade [role=status]").textContent)');
  };
  const achadas = () => js(nav, '[...document.querySelectorAll("#dlg-cidade li")].map((li) => li.innerText.replace(/\\s*\\n\\s*/g, " · "))');
  await esperar(nav, 'document.querySelectorAll("#cidade option").length === 28');
  assert.equal(await js(nav, CIDADE_ESCOLHIDA), 'Escolha a cidade…');
  assert.deepEqual(meteo.pedidos, [], 'nada é pedido antes de a pessoa escolher');

  // procurar com o estado: a certa primeiro; o toque escolhe, a janela fecha e a previsão aparece
  await clicar(nav, 'btn-outra-cidade');
  await esperar(nav, 'document.getElementById("dlg-cidade").open');
  assert.equal(await js(nav, 'document.activeElement === document.querySelector("#dlg-cidade input")'), true, 'dá para escrever na hora');
  await procurar('Santa Cruz, RN');
  assert.deepEqual(await achadas(), ['Santa Cruz · Rio Grande do Norte, Brasil']);
  assert.deepEqual(meteo.pedidos.map((u) => new URL(u).searchParams.get('name')), ['Santa Cruz'], 'saiu só o nome');
  await js(nav, 'document.querySelector("#dlg-cidade li button").click()');
  await esperar(nav, '!document.getElementById("dlg-cidade").open && /Santa Cruz/.test(document.getElementById("tempo-hoje").textContent)');
  assert.equal(await texto(nav, 'tempo-hoje'), 'Hoje em Santa Cruz: 31° / 22°, parcialmente nublado, chance de chuva: 40%');
  assert.equal(await js(nav, CIDADE_ESCOLHIDA), 'Santa Cruz (Rio Grande do Norte, Brasil)');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#cidade optgroup")].map((x) => [x.label, x.children.length])'), [['As que você procurou', 1], ['Capitais', 27]]);

  // o "Atualizar" pede de novo a previsão da mesma cidade
  const vezes = 'performance.getEntriesByType("resource").filter((r) => r.name.endsWith("/api/tempo")).length';
  const antes = await js(nav, vezes);
  await clicar(nav, 'btn-atualizar');
  await esperar(nav, `${vezes} === ${antes + 1}`);
  await js(nav, 'new Promise((ok) => setTimeout(ok, 150))');
  assert.equal(await texto(nav, 'tempo-hoje'), 'Hoje em Santa Cruz: 31° / 22°, parcialmente nublado, chance de chuva: 40%');

  // ela fica: ao voltar, a previsão já é a dela; e o nome que veio de fora é texto, nunca HTML
  await recarregar();
  await esperar(nav, '/Santa Cruz/.test(document.getElementById("tempo-hoje").textContent)');
  assert.equal(await js(nav, CIDADE_ESCOLHIDA), 'Santa Cruz (Rio Grande do Norte, Brasil)');
  await js(nav, '(() => { const b = document.getElementById("btn-outra-cidade"); b.focus(); b.click(); })()');
  await esperar(nav, 'document.getElementById("dlg-cidade").open');
  assert.deepEqual(await achadas(), [], 'a janela abre limpa');
  await procurar('imagem');
  assert.deepEqual(await achadas(), ['<img src=x onerror=alert(1)> · Bahia, Brasil']);
  assert.equal(await js(nav, 'document.querySelectorAll("#dlg-cidade img").length'), 0);
  // não achou, e sem internet: a janela diz, e nada muda; "Cancelar" deixa a de antes
  await procurar('Lugar Nenhum');
  assert.match(await js(nav, 'document.querySelector("#dlg-cidade [role=status]").textContent'), /^Não achei\. Confira o nome, ou escreva o estado junto/);
  meteo.foraDoAr = true;
  await procurar('Campinas');
  assert.match(await js(nav, 'document.querySelector("#dlg-cidade [role=status]").textContent'), /^Não consegui procurar agora: sem conexão/);
  meteo.foraDoAr = false;
  await js(nav, '[...document.querySelectorAll("#dlg-cidade button")].find((b) => b.textContent === "Cancelar").click()');
  await esperar(nav, '!document.getElementById("dlg-cidade").open');
  assert.equal(await js(nav, CIDADE_ESCOLHIDA), 'Santa Cruz (Rio Grande do Norte, Brasil)');
  assert.equal(await js(nav, 'document.activeElement.id'), 'btn-outra-cidade', 'o foco volta para o botão');

  // quem já usava (até a v0.113.0, o nome da capital) continua com a dela; tirar a cidade para de pedir
  await js(nav, `localStorage.setItem('gc-dia-cidade', 'São Paulo')`);
  await recarregar();
  await esperar(nav, '/São Paulo/.test(document.getElementById("tempo-hoje").textContent)');
  assert.equal(await js(nav, CIDADE_ESCOLHIDA), 'São Paulo');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#cidade optgroup")].map((x) => x.children.length)'), [1, 27], 'a que ela procurou continua na lista');
  await js(nav, `(() => { const c = document.getElementById('cidade'); c.value = ''; c.dispatchEvent(new Event('change')); })()`);
  assert.equal(await js(nav, 'localStorage.getItem("gc-dia-cidade")'), null);
  // um guardado que não abre não derruba a página
  await js(nav, `localStorage.setItem('gc-dia-cidade', '{"nome":{}}'); localStorage.setItem('gc-lugares', '[{"nome":"x"},null,7]')`);
  await recarregar();
  assert.equal(await js(nav, CIDADE_ESCOLHIDA), 'Escolha a cidade…');
  assert.equal(await js(nav, 'document.querySelectorAll("#cidade optgroup").length'), 1);
  assert.ok(await js(nav, 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'nada sai para o lado');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('Meu dia no navegador: a entrada que acabou (7 dias) volta para o "Conectar", com o motivo', { skip: pular, timeout: 120000 }, async (t) => {
  const meioDia = meioDiaDeHoje();
  const g = googleFalso();
  rotasDoDia(g, meioDia);
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav2', 'google.json'), fetchFn: g.fetchFn });
  conta.configurar(CLIENTE);
  await conta.entrar({ abrirUrl: async (u) => { await autorizar(g, u); return true; } });
  // o acesso vence e a renovação é recusada (os 7 dias do modo de teste)
  g.estado.recusarAcesso = 'ya29.acesso-1';
  g.estado.renovacao = 'invalid_grant';
  const s = await subir(t, conta, g, { relogio: meioDia });
  const nav = await abrir(s.endereco('/dia'), { agora: meioDia });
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

// v0.71.0: o Drive na página — a caixa "Também o Google Drive" no Conectar, o convite para quem já está conectado sem
// ele (com o "Agora não", que fica guardado neste aparelho) e os recentes, com os links só do Google
function rotasDoDrive(g, relogio) {
  const agora = relogio;
  g.estado.rotas.push([/\/drive\/v3\/files\?/, () => resposta(200, { files: [
    { id: '1PlanAbCdEfGhIjKlMn', name: 'Orçamento 2026', mimeType: 'application/vnd.google-apps.spreadsheet', modifiedTime: new Date(agora - 3600e3).toISOString(), webViewLink: 'https://docs.google.com/spreadsheets/d/1PlanAbCdEfGhIjKlMn/edit' },
    { id: '1DocAbCdEfGhIjKlMnOp', name: '<img src=x onerror=alert(1)> Contrato', mimeType: 'application/vnd.google-apps.document', modifiedTime: new Date(agora - 30 * 3600e3).toISOString(), webViewLink: 'https://evil.example/doc' },
    { id: '1FotoAbCdEfGhIjKlMn', name: 'foto.jpg', mimeType: 'image/jpeg', modifiedTime: '2026-01-10T10:00:00.000Z', webViewLink: 'https://drive.google.com/file/d/1FotoAbCdEfGhIjKlMn/view' },
  ] })]);
}

test('Meu dia no navegador: o Drive — a caixa no Conectar, o convite com o "Agora não", e os recentes com os links só do Google', { skip: pular, timeout: 180000 }, async (t) => {
  // 1) sem conexão: a caixa do Drive começa desmarcada; marcada, o Conectar pede o Drive também
  const meioDia = meioDiaDeHoje();
  const g = googleFalso();
  rotasDoDia(g, meioDia);
  rotasDoDrive(g, meioDia);
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav3', 'google.json'), fetchFn: g.fetchFn });
  conta.configurar(CLIENTE);
  const s = await subir(t, conta, g, { semExtras: true, relogio: meioDia });
  const nav = await abrir(s.endereco('/dia'), { agora: meioDia });
  t.after(() => nav.fechar());
  await esperar(nav, '!document.getElementById("com-cliente").hidden');
  assert.equal(await js(nav, 'document.getElementById("com-drive").checked'), false, 'o Drive nunca vem marcado de saída');
  await js(nav, 'document.getElementById("com-drive").click()');
  await clicar(nav, 'btn-conectar');
  await esperar(nav, '!document.getElementById("esperando").hidden');
  const link = await js(nav, 'document.getElementById("link-google").href');
  assert.ok(new URL(link).searchParams.get('scope').split(' ').includes(C.ESCOPOS.drive));
  assert.equal((await autorizar(g, link)).status, 200);
  await esperar(nav, '!document.getElementById("conteudo").hidden && document.querySelectorAll("#lista-drive li").length === 3', 20000);
  assert.equal(await texto(nav, 't-drive'), 'Recentes no Drive');
  assert.equal(await visivel(nav, 'drive-oferta'), false);
  const itens = await js(nav, '[...document.querySelectorAll("#lista-drive li")].map((li) => li.textContent)');
  // v0.72.0: "ler" nos que dá para ler aqui (documento, planilha, apresentação, texto)
  assert.match(itens[0], /^hoje \d\d:\d\dOrçamento 2026planilhalerabrir$/);
  assert.match(itens[1], /<img src=x onerror=alert\(1\)> Contratodocumentoler$/, 'o nome é texto, e o link de fora do Google não aparece');
  assert.match(itens[2], /^10\/01foto\.jpgimagemabrir$/, 'uma imagem não tem "ler"');
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-drive img").length'), 0);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#lista-drive a")].map((a) => [a.href, a.rel, a.target])'), [
    ['https://docs.google.com/spreadsheets/d/1PlanAbCdEfGhIjKlMn/edit', 'noopener noreferrer', '_blank'],
    ['https://drive.google.com/file/d/1FotoAbCdEfGhIjKlMn/view', 'noopener noreferrer', '_blank'],
  ]);
  assert.deepEqual(await js(nav, 'window.__erros'), []);

  // 2) conectado sem o Drive: o convite; "Agora não" some e fica guardado; "Conectar também o Drive" soma o Drive
  const g2 = googleFalso();
  rotasDoDia(g2, meioDia);
  rotasDoDrive(g2, meioDia);
  const conta2 = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav4', 'google.json'), fetchFn: g2.fetchFn });
  conta2.configurar(CLIENTE);
  await conta2.entrar({ abrirUrl: async (u) => { await autorizar(g2, u); return true; } });
  const s2 = await subir(t, conta2, g2, { semExtras: true, relogio: meioDia });
  const nav2 = await abrir(s2.endereco('/dia'), { agora: meioDia });
  t.after(() => nav2.fechar());
  await esperar(nav2, 'document.querySelectorAll("#lista-hoje li").length === 2');
  assert.equal(await visivel(nav2, 'secao-drive'), true);
  assert.equal(await visivel(nav2, 'drive-oferta'), true);
  assert.equal(await visivel(nav2, 'lista-drive'), false);
  assert.equal(await texto(nav2, 't-drive'), 'Google Drive');
  assert.ok(!g2.pedidos.some((p) => p.url.includes('/drive/')), 'sem o Drive na entrada, nada é pedido ao Drive');
  await clicar(nav2, 'btn-drive-nao');
  assert.equal(await visivel(nav2, 'secao-drive'), false);
  await js(nav2, 'window.__paginaAntiga = true; location.reload()');
  await esperar(nav2, '!window.__paginaAntiga && document.querySelectorAll("#lista-hoje li").length === 2');
  assert.equal(await visivel(nav2, 'secao-drive'), false, 'o "Agora não" ficou guardado neste aparelho');
  await js(nav2, 'localStorage.removeItem("gemini-code-dia-sem-drive"); window.__paginaAntiga = true; location.reload()');
  await esperar(nav2, '!window.__paginaAntiga && !document.getElementById("drive-oferta").hidden');
  await clicar(nav2, 'btn-drive');
  await esperar(nav2, '!document.getElementById("drive-esperando").hidden');
  const link2 = await js(nav2, 'document.getElementById("link-drive").href');
  assert.deepEqual(new URL(link2).searchParams.get('scope').split(' '), Object.values(C.ESCOPOS), 'os de antes e o Drive');
  assert.equal((await autorizar(g2, link2)).status, 200);
  await esperar(nav2, 'document.querySelectorAll("#lista-drive li").length === 3', 20000);
  assert.match(await texto(nav2, 'status'), /Pronto: o Google está conectado/);
  assert.equal(await visivel(nav2, 'drive-oferta'), false);
  assert.deepEqual(conta2.estado().servicos, Object.keys(C.ESCOPOS));

  // 3) somar o Drive e a pessoa recusar no Google: a conta antiga continua, e a página diz que não conectou
  const g3 = googleFalso();
  rotasDoDia(g3, meioDia);
  const conta3 = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav5', 'google.json'), fetchFn: g3.fetchFn });
  conta3.configurar(CLIENTE);
  await conta3.entrar({ abrirUrl: async (u) => { await autorizar(g3, u); return true; } });
  const s3 = await subir(t, conta3, g3, { semExtras: true, relogio: meioDia });
  const nav3 = await abrir(s3.endereco('/dia'), { agora: meioDia });
  t.after(() => nav3.fechar());
  await esperar(nav3, '!document.getElementById("drive-oferta").hidden');
  await clicar(nav3, 'btn-drive');
  await esperar(nav3, '!document.getElementById("drive-esperando").hidden');
  const link3 = await js(nav3, 'document.getElementById("link-drive").href');
  const volta = new URL(new URL(link3).searchParams.get('redirect_uri'));
  volta.searchParams.set('state', new URL(link3).searchParams.get('state'));
  volta.searchParams.set('error', 'access_denied');
  await new Promise((ok) => require('http').get(volta.href, (r) => { r.resume(); r.on('end', ok); }));
  await esperar(nav3, '/Não conectou/.test(document.getElementById("status").textContent)', 20000);
  assert.equal(await visivel(nav3, 'drive-esperando'), false);
  assert.equal(await js(nav3, 'document.getElementById("btn-drive").disabled'), false);
  assert.equal(conta3.estado().conectado, true, 'a conta de antes continua');
  assert.deepEqual(conta3.estado().servicos, C.PADRAO);
  assert.deepEqual(await js(nav3, 'window.__erros'), []);
  assert.deepEqual(await js(nav2, 'window.__erros'), []);
});

// v0.72.0: procurar no Google pela página, ler um e-mail ou um arquivo ali mesmo (com "Ouvir") e avisar antes de um
// compromisso (uma rotina "lembrete" de uma vez; a faixa e o "Ligar agora" quando o serviço de rotinas está desligado)
test('Meu dia no navegador: procurar, ler na página (e ouvir) e avisar antes de um compromisso', { skip: pular, timeout: 180000 }, async (t) => {
  const { b64url } = require('./fixtures/googleFalso');
  const meioDia = meioDiaDeHoje();
  const hoje = new Date(meioDia);
  const g = googleFalso();
  rotasDoDia(g, meioDia);
  const amanhaAs = (h) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1, h, 0);
  g.estado.rotas.unshift(
    // a busca na Agenda (com o termo): um compromisso daqui a 9 dias na principal; nada na da família
    [/\/calendars\/fam%40group\.calendar\.google\.com\/events\?.*[?&]q=/, () => resposta(200, { items: [] })],
    [/\/calendars\/primary\/events\?.*[?&]q=/, () => { const ini = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 9, 10, 0); return resposta(200, { items: [{ summary: 'Dentista (retorno)', location: 'Clínica', start: { dateTime: ini.toISOString() }, end: { dateTime: new Date(ini.getTime() + 3600e3).toISOString() } }] }); }],
    [/\/messages\/m1aaaaaa\?format=full/, () => resposta(200, { id: 'm1aaaaaa', internalDate: String(meioDia), labelIds: ['UNREAD'], payload: {
      mimeType: 'multipart/mixed', headers: [{ name: 'From', value: 'Banco <b@banco.com>' }, { name: 'To', value: 'eu@exemplo.com' }, { name: 'Subject', value: 'Boleto' }],
      parts: [
        { mimeType: 'text/plain', body: { data: b64url(Buffer.from('Seu boleto vence amanhã.\n<img src=x onerror=alert(1)>\nhttps://evil.example/pagar')) } },
        { mimeType: 'application/pdf', filename: 'boleto.pdf', body: { size: 51200, attachmentId: 'x' } },
      ] } })],
    [/\/drive\/v3\/files\?/, () => resposta(200, { files: [
      { id: '1DocAbCdEfGhIjKlMnOp', name: 'Plano', mimeType: 'application/vnd.google-apps.document', modifiedTime: new Date(meioDia - 3600e3).toISOString(), webViewLink: 'https://docs.google.com/document/d/1DocAbCdEfGhIjKlMnOp/edit' },
      { id: '1PdfAbCdEfGhIjKlMnO', name: 'recibo.pdf', mimeType: 'application/pdf', modifiedTime: '2026-01-10T10:00:00.000Z', webViewLink: 'https://drive.google.com/file/d/1PdfAbCdEfGhIjKlMnO/view' },
    ] })],
    [/\/drive\/v3\/files\/1DocAbCdEfGhIjKlMnOp\/export\?/, () => resposta(200, 'Plano de tratamento\n1. Limpeza')],
    [/\/drive\/v3\/files\/1DocAbCdEfGhIjKlMnOp\?/, () => resposta(200, { id: '1DocAbCdEfGhIjKlMnOp', name: 'Plano', mimeType: 'application/vnd.google-apps.document', modifiedTime: new Date(meioDia - 3600e3).toISOString(), webViewLink: 'https://docs.google.com/document/d/1DocAbCdEfGhIjKlMnOp/edit' })],
  );
  const conta = C.criarConta({ arquivo: path.join(HOME, '.gemini-code', 'google', 'nav6', 'google.json'), fetchFn: g.fetchFn });
  conta.configurar(CLIENTE);
  await conta.entrar({ servicos: [...C.PADRAO, 'drive'], abrirUrl: async (u) => { await autorizar(g, u); return true; } });
  const R = require('../src/routines');
  const pasta = fs.mkdtempSync(path.join(HOME, 'rotinas-'));
  const rotinas = R.createRoutineStore({ dataPath: path.join(pasta, 'routines.json'), executionsPath: path.join(pasta, 'execucoes.json') });
  let [ligado, junto] = [false, false];
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({
    agora: () => new Date(meioDia),
    google: { conta, fetchFn: g.fetchFn }, rotinas, servicoRotinas: async () => ligado, ligarServico: () => { ligado = true; return { ja: false }; },
    ligaJunto: () => ({ onde: 'computador', junto }), ligarJunto: async (quer) => { junto = quer; return { onde: 'computador', junto, arquivo: '/x' }; },
    chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/dia'), { agora: meioDia });
  t.after(() => nav.fechar());
  await esperar(nav, 'document.querySelectorAll("#lista-amanha li").length === 2');

  // 1) avisar antes da reunião de amanhã (10:00): 30 min antes
  const reuniao = 'document.querySelectorAll("#lista-amanha li")[1]';
  assert.match(await js(nav, `${reuniao}.textContent`), /Reunião/);
  assert.equal(await js(nav, `${reuniao}.querySelector(".acao-item").textContent`), 'avisar');
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-hoje li")[0].querySelector(".acao-item")'), null, 'o que já passou não tem "avisar"');
  await js(nav, `${reuniao}.querySelector(".acao-item").click()`);
  await esperar(nav, 'document.getElementById("dlg-aviso").open');
  assert.match(await texto(nav, 'aviso-evento'), /^Reunião — (?:dom|seg|ter|qua|qui|sex|sáb) \d\d\/\d\d 10:00–11:00$/);
  assert.equal(await visivel(nav, 'aviso-tirar'), false);
  await js(nav, 'document.querySelector("#dlg-aviso button[value=\'30\']").click()');
  await esperar(nav, `${reuniao}.querySelector(".acao-item.marcado") !== null`);
  assert.equal(await js(nav, `${reuniao}.querySelector(".acao-item").textContent`), 'aviso 09:30');
  assert.match(await texto(nav, 'status'), /Pronto: vou avisar às 09:30/);
  assert.equal(await visivel(nav, 'faixa-servico'), true, 'o serviço de rotinas está desligado: a faixa avisa');
  let lista = rotinas.list({ category: 'meu-dia' });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].trigger.runAt, new Date(amanhaAs(10).getTime() - 30 * 60000).toISOString());
  assert.equal(lista[0].action.texto, 'Reunião às 10:00');
  // a lista "Avisos marcados"
  assert.equal(await visivel(nav, 'secao-avisos'), true);
  assert.equal(await js(nav, 'document.querySelector("#lista-avisos li").textContent'), 'amanhã 09:30Reunião30 min antes do compromisso das 10:00tirar');

  // 2) trocar para 1 hora antes (o de antes sai)
  await js(nav, `${reuniao}.querySelector(".acao-item").click()`);
  await esperar(nav, 'document.getElementById("dlg-aviso").open');
  assert.match(await texto(nav, 'aviso-titulo'), /Aviso marcado: 30 min antes \(às 09:30\)/);
  assert.equal(await visivel(nav, 'aviso-tirar'), true);
  await js(nav, 'document.querySelector("#dlg-aviso button[value=\'60\']").click()');
  await esperar(nav, `${reuniao}.querySelector(".acao-item").textContent === "aviso 09:00"`);
  lista = rotinas.list({ category: 'meu-dia' });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].action.titulo, 'Daqui a 1 hora');

  // 3) "Ligar agora": a faixa some quando o serviço responde
  await clicar(nav, 'btn-ligar-servico');
  await esperar(nav, 'document.getElementById("faixa-servico").hidden', 20000);
  assert.equal(ligado, true);
  assert.match(await texto(nav, 'status'), /o serviço está ligado, e os avisos vão chegar/);
  // v0.107.0: e a página oferece ligar junto com o computador; só com o "Sim"
  assert.equal(await visivel(nav, 'faixa-junto'), true);
  assert.match(await texto(nav, 'faixa-junto'), /Se o computador reiniciar, os avisos param até o serviço de rotinas ser ligado de novo/);
  assert.deepEqual(await criarSessao(nav).emTodas(), [], 'a página com a faixa passa na auditoria');
  await clicar(nav, 'btn-junto');
  await esperar(nav, 'document.getElementById("dlg-confirmar").open');
  assert.match(await texto(nav, 'dlg-confirmar'), /sempre que você entrar na sua conta deste computador/);
  await js(nav, 'document.querySelector("#dlg-confirmar button[value=\'nao\']").click()');
  await esperar(nav, '!document.getElementById("dlg-confirmar").open');
  assert.equal(junto, false);
  await clicar(nav, 'btn-junto');
  await esperar(nav, 'document.getElementById("dlg-confirmar").open');
  await js(nav, 'document.querySelector("#dlg-confirmar button[value=\'sim\']").click()');
  await esperar(nav, 'document.getElementById("faixa-junto").hidden');
  assert.equal(junto, true);
  await esperar(nav, '/Pronto: liga junto com o computador/.test(document.getElementById("status").textContent)');

  // 4) recarregando, o aviso continua (vem do servidor); "Tirar o aviso" tira. Um aviso de um compromisso que mudou de hora
  // no Google (não tem mais linha) aparece em "Avisos marcados", e o "tirar" dali tira
  const { criarAvisos } = require('../src/google/avisos');
  const orfao = criarAvisos({ rotinas, agora: () => new Date(meioDia) }).criar({ titulo: 'Consulta que mudou', inicio: new Date(amanhaAs(10).getTime() + 2 * 86400000).toISOString(), antes: 15 });
  await js(nav, 'window.__paginaAntiga = true; location.reload()');
  await esperar(nav, `!window.__paginaAntiga && document.querySelectorAll("#lista-amanha li").length === 2 && ${reuniao}.querySelector(".acao-item.marcado") !== null`);
  await js(nav, `${reuniao}.querySelector(".acao-item").click()`);
  await esperar(nav, 'document.getElementById("dlg-aviso").open');
  await clicar(nav, 'aviso-tirar');
  await esperar(nav, `${reuniao}.querySelector(".acao-item").textContent === "avisar"`);
  assert.match(await texto(nav, 'status'), /Aviso tirado/);
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-avisos li").length'), 1);
  assert.match(await js(nav, 'document.querySelector("#lista-avisos li").textContent'), /^(?:dom|seg|ter|qua|qui|sex|sáb) \d\d\/\d\d 09:45Consulta que mudou15 min antes do compromisso das 10:00tirar$/);
  await js(nav, 'document.querySelector("#lista-avisos li .acao-item").click()');
  await esperar(nav, 'document.getElementById("secao-avisos").hidden');
  assert.equal(rotinas.list({ category: 'meu-dia' }).length, 0);
  assert.equal(rotinas.get(orfao.aviso.id), null);

  // 5) procurar: os e-mails, os arquivos e os compromissos (os nomes como texto, os links só do Google)
  await js(nav, 'document.getElementById("procurar").value = "  dentista  "');
  await js(nav, 'document.getElementById("form-procurar").requestSubmit()');
  await esperar(nav, '!document.getElementById("secao-busca").hidden && document.querySelectorAll("#lista-busca-eventos li").length === 1');
  assert.equal(await texto(nav, 't-busca'), 'Resultado para "dentista"');
  assert.equal(await js(nav, 'document.querySelectorAll("#lista-busca-emails li").length'), 1);
  const arquivos = await js(nav, '[...document.querySelectorAll("#lista-busca-arquivos li")].map((li) => li.textContent)');
  assert.match(arquivos[0], /Planodocumentolerabrir$/);
  assert.match(arquivos[1], /recibo\.pdfPDFabrir$/, 'um PDF não tem "ler"');
  assert.match(await js(nav, 'document.querySelector("#lista-busca-eventos li").textContent'), /^(?:dom|seg|ter|qua|qui|sex|sáb) \d\d\/\d\d 10:00–11:00Dentista \(retorno\)Clínicaavisar$/);
  const links = await js(nav, '[...document.querySelectorAll("#secao-busca a")].map((a) => new URL(a.href).host)');
  assert.ok(links.length && links.every((h) => ['mail.google.com', 'docs.google.com', 'drive.google.com'].includes(h)), links.join(' '));
  assert.equal(await visivel(nav, 'busca-vazio'), false);

  // 6) o leitor: o e-mail como texto puro (nada vira imagem nem link), "Ouvir" e fechar para a voz
  await js(nav, 'document.querySelector("#lista-busca-emails li .acao-item").click()');
  await esperar(nav, 'document.getElementById("leitor").open');
  assert.equal(await texto(nav, 'leitor-titulo'), 'Boleto');
  assert.match(await texto(nav, 'leitor-meta'), /^De: Banco <b@banco\.com> · Para: eu@exemplo\.com · hoje \d\d:\d\d$/);
  assert.equal(await texto(nav, 'leitor-anexos'), 'Anexos (não baixados): boleto.pdf (50 KB)');
  assert.equal(await texto(nav, 'leitor-texto'), 'Seu boleto vence amanhã.\n<img src=x onerror=alert(1)>\nhttps://evil.example/pagar');
  assert.equal(await js(nav, 'document.querySelectorAll("#leitor-texto *").length'), 0, 'só texto: nenhum elemento dentro');
  assert.equal(await texto(nav, 'leitor-nota'), 'Abrir aqui não marca o e-mail como lido.');
  assert.equal(await js(nav, 'document.getElementById("leitor-abrir").href'), 'https://mail.google.com/mail/u/0/#all/m1aaaaaa');
  assert.equal(await visivel(nav, 'leitor-ouvir'), true);
  await js(nav, 'window.__falas.length = 0');
  await clicar(nav, 'leitor-ouvir');
  assert.match(await js(nav, 'window.__falas.filter((x) => x !== "<cancelou>").join(" ")'), /^E-mail de Banco/);
  assert.equal(await texto(nav, 'leitor-ouvir'), 'Parar de falar');
  await clicar(nav, 'leitor-fechar');
  await esperar(nav, '!document.getElementById("leitor").open');
  await esperar(nav, 'document.getElementById("leitor-ouvir").textContent === "Ouvir"');
  assert.ok(await js(nav, 'window.__falas.includes("<cancelou>")'), 'fechar o leitor para a voz');
  assert.ok(!g.pedidos.some((p) => /modify|attachments/.test(p.url)), 'ler não marca como lido nem baixa o anexo');

  // 7) o leitor do Drive
  await js(nav, 'document.querySelector("#lista-busca-arquivos li .acao-item").click()');
  await esperar(nav, 'document.getElementById("leitor").open');
  assert.equal(await texto(nav, 'leitor-titulo'), 'Plano');
  assert.equal(await texto(nav, 'leitor-texto'), 'Plano de tratamento\n1. Limpeza');
  assert.equal(await js(nav, 'document.getElementById("leitor-abrir").textContent'), 'Abrir no Drive');
  assert.equal(await visivel(nav, 'leitor-anexos'), false);
  await clicar(nav, 'leitor-fechar');
  await esperar(nav, '!document.getElementById("leitor").open');

  // 8) fechar a busca; procurar com uma letra só não chama ninguém
  await clicar(nav, 'btn-fechar-busca');
  assert.equal(await visivel(nav, 'secao-busca'), false);
  const antes = g.pedidos.length;
  await js(nav, 'document.getElementById("procurar").value = "a"; document.getElementById("form-procurar").requestSubmit()');
  assert.match(await texto(nav, 'status'), /pelo menos 2 letras/);
  assert.equal(g.pedidos.length, antes);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
