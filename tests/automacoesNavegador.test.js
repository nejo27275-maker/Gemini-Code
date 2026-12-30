'use strict';
// v0.63.0: o editor de automações por nós num Chrome/Chromium de verdade (o do CI do GitHub ou o desta máquina): a
// tela vazia com os modelos, os nós e as ligações, o painel do nó, desfazer, salvar (e o erro que aponta o nó), um nó
// novo pela saída de outro, rodar de verdade pelo motor (com o mundo de fora falso), o gatilho, ativar (e o aviso do
// serviço de rotinas), a IA que só propõe (e o "Desfazer" da proposta), o teclado, a pinça e o celular. Pulado sem
// navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-automacoes-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';
// segura a resposta destes endereços até a página chamar __soltar() (um celular lento, sem depender do relógio)
const segurar = (caminhos) => `(() => { const quais = ${JSON.stringify(caminhos)}; const presas = []; const real = window.fetch;
  window.fetch = async function (alvo, opcoes) { const r = await real.call(this, alvo, opcoes); if (quais.includes(new URL(String(alvo && alvo.url || alvo), location.href).pathname)) await new Promise((ok) => presas.push(ok)); return r; };
  window.__presas = () => presas.length; window.__soltar = () => { while (presas.length) presas.shift()(); }; })();`;
async function abrir(url, { largura = 1280, altura = 860, celular = false, antes = '' } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR + antes });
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
    try { if (await js(nav, expr)) return true; } catch { /* trocando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const clicar = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).click()`);
const digitar = (nav, seletor, valor) => js(nav, `(() => { const el = document.querySelector(${JSON.stringify(seletor)}); el.focus(); el.value = ${JSON.stringify(valor)}; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const nos = (nav) => js(nav, '[...document.querySelectorAll("#nos .no")].map((n) => n.dataset.id)');

test('automações no navegador: modelos, nós, desfazer, salvar, nó novo, rodar, gatilho, ativar, IA, teclado e celular', { skip: pular, timeout: 240000 }, async (t) => {
  const site = require('../src/site/servidor');
  const F = require('../src/automacoes/fluxos');
  const motor = require('../src/automacoes/motor');
  const eventos = require('../src/automacoes/eventos');
  const avisos = [];
  const store = F.criarStore({ pasta: fs.mkdtempSync(path.join(HOME, 'aut-')), rotinas: { create: () => ({ id: 'r1' }), activate: () => {}, pause: () => {}, remove: () => {} } });
  // o motor de verdade; só o mundo de fora é falso (o site "caiu" com 503, a notificação "sai")
  const deps = { http: async () => ({ status: 503, ok: false, ms: 4, texto: '' }), notificar: async (ti, tx) => { avisos.push([ti, tx]); return 'enviada'; } };
  const pedidos = [];
  const s = site.criarServidorSite({
    automacoes: { store, executar: (f, o) => motor.executar(f, { ...o, deps }) },
    servicoRotinas: async () => false,
    ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto, o) => {
      pedidos.push(texto);
      eventos.mostrar({ fluxo: F.validarFluxo(F.modelo('agua')) });
      o.onText('Montei um lembrete de **água** a cada 2 horas.');
      return { texto: 'Montei um lembrete de **água** a cada 2 horas.', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
    },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/automacoes'));
  t.after(() => nav.fechar());

  // vazio: os modelos para começar
  await esperar(nav, '!document.getElementById("vazio").hidden && document.querySelectorAll("#lista-modelos-vazio button").length > 0');
  assert.equal(await js(nav, 'document.getElementById("barra").hidden'), true);
  await js(nav, '[...document.querySelectorAll("#lista-modelos-vazio button")].find((b) => b.textContent.includes("Avisar se o site cair")).click()');
  await esperar(nav, 'document.querySelectorAll("#nos .no").length === 3');
  assert.deepEqual(await nos(nav), ['site', 'caiu', 'avisar']);
  assert.equal(await js(nav, 'document.querySelectorAll("#ligacoes path").length'), 2);
  assert.equal(await js(nav, '[...document.querySelectorAll("#ligacoes text")].map((x) => x.textContent).join()'), 'sim');
  assert.equal(await js(nav, 'document.getElementById("texto-gatilho").textContent'), 'A cada 15 minutos');
  assert.equal(await js(nav, 'document.getElementById("status").textContent'), 'Mudanças não salvas');
  assert.equal(await js(nav, 'document.getElementById("btn-desfazer").disabled'), true);

  // o painel do nó: mudar o endereço muda o cartão; desfazer volta
  await js(nav, 'window.__automacoes.escolher("site")');
  await esperar(nav, '!document.getElementById("painel").hidden');
  assert.match(await js(nav, 'document.getElementById("painel-titulo").textContent'), /Abrir um site — site/);
  await digitar(nav, '#painel-corpo input[placeholder="https://..."]', 'https://meusite.com.br/');
  assert.match(await js(nav, 'document.querySelector(\'.no[data-id="site"] .no-corpo\').textContent'), /^GET meusite\.com\.br$/, 'o cartão mostra o site (sem o https://)');
  assert.equal(await js(nav, 'document.getElementById("btn-desfazer").disabled'), false);
  await clicar(nav, 'btn-desfazer');
  assert.match(await js(nav, 'document.querySelector(\'.no[data-id="site"] .no-corpo\').textContent'), /exemplo\.com\.br/, 'desfez');
  assert.equal(await js(nav, 'document.getElementById("painel").hidden'), true, 'o painel do nó de antes fecha');
  // as variáveis dos nós de antes aparecem no painel do "avisar"
  await js(nav, 'window.__automacoes.escolher("avisar")');
  const vars = await js(nav, '[...document.querySelectorAll("#painel-corpo .variaveis button")].map((b) => b.textContent)');
  assert.ok(vars.includes('{{site.status}}') && vars.includes('{{caiu.resultado}}') && vars.includes('{{agora.hora}}'), vars.join(' '));

  // salvar com erro: o status mostra e o nó culpado é escolhido
  await js(nav, 'window.__automacoes.escolher("site")');
  await digitar(nav, '#painel-corpo input[placeholder="https://..."]', 'ftp://errado');
  await clicar(nav, 'btn-salvar');
  await esperar(nav, 'document.getElementById("status").classList.contains("erro")');
  assert.match(await js(nav, 'document.getElementById("status").textContent'), /http\/https/);
  assert.equal(await js(nav, 'window.__automacoes.est.sel'), 'site');
  await digitar(nav, '#painel-corpo input[placeholder="https://..."]', 'https://meusite.com.br/');
  await clicar(nav, 'btn-salvar');
  await esperar(nav, 'document.getElementById("status").textContent === "Salvo ✓"');
  assert.equal(store.listar()[0].nos[0].config.url, 'https://meusite.com.br/');
  assert.match(await js(nav, 'document.getElementById("sel-fluxo").selectedOptions[0].textContent'), /Avisar se o site cair/);

  // um nó novo pela saída do "avisar": escolhe o tipo, ele entra ligado
  await js(nav, 'document.querySelector(\'.no[data-id="avisar"] .saida\').click()');
  await esperar(nav, 'document.getElementById("dlg-tipo").open');
  await js(nav, '[...document.querySelectorAll("#lista-tipos button")].find((b) => b.textContent.includes("Anotar")).click()');
  await esperar(nav, 'document.querySelectorAll("#nos .no").length === 4');
  assert.equal(await js(nav, 'window.__automacoes.est.fluxo.nos.find((n) => n.id === "avisar").proximo'), 'registrar1');
  await digitar(nav, '#painel-corpo textarea', 'Caiu às {{agora.hora}} com {{site.status}}');

  // rodar agora: salva antes e roda pelo motor de verdade; cada nó mostra o resultado
  await clicar(nav, 'btn-rodar');
  await esperar(nav, 'document.getElementById("execucao-titulo").textContent === "Rodou ✓"');
  const passos = await js(nav, '[...document.querySelectorAll("#passos li")].map((l) => l.textContent)');
  assert.equal(passos.length, 4, passos.join('\n'));
  assert.match(passos[0], /✓ site: .*503/);
  assert.match(passos[1], /✓ caiu \(sim\)/);
  assert.match(passos[3], /✓ registrar1: Caiu às \d\d:\d\d com 503/);
  assert.deepEqual(avisos.map((a) => a[0]), ['O site caiu']);
  assert.equal(await js(nav, 'document.querySelectorAll("#nos .no.ok").length'), 4);
  assert.equal(await js(nav, 'document.querySelectorAll("#ligacoes path.passou").length'), 3);
  assert.equal(store.execucoes(null, 5)[0].origem, 'site');

  // o gatilho: todo dia às 08:30, sem domingo
  await clicar(nav, 'btn-gatilho');
  await esperar(nav, 'document.getElementById("dlg-gatilho").open');
  await js(nav, `(() => {
    const f = document.getElementById('form-gatilho');
    f.querySelector('input[value="diario"]').click();
    document.getElementById('g-hora').value = '08:30';
    document.querySelector('#g-dias input[value="0"]').click();
    f.querySelector('button[value="ok"]').click();
  })()`);
  await esperar(nav, '!document.getElementById("dlg-gatilho").open');
  assert.equal(await js(nav, 'document.getElementById("texto-gatilho").textContent'), 'Todo dia às 08:30 (seg, ter, qua, qui, sex, sáb)');
  // "uma vez" com a hora que já passou: o diálogo avisa e não fecha
  await clicar(nav, 'btn-gatilho');
  await js(nav, `(() => {
    const f = document.getElementById('form-gatilho');
    f.querySelector('input[value="uma_vez"]').click();
    document.getElementById('g-quando').value = '2020-01-01T10:00';
    f.querySelector('button[value="ok"]').click();
  })()`);
  assert.equal(await js(nav, 'document.getElementById("dlg-gatilho").open'), true);
  assert.equal(await js(nav, 'document.getElementById("erro-gatilho").textContent'), 'Essa hora já passou.');
  await js(nav, 'document.querySelector(\'#form-gatilho button[value="cancelar"]\').click()');

  // ativar: salva, agenda e avisa que o serviço de rotinas não respondeu
  await clicar(nav, 'btn-ativar');
  await esperar(nav, 'document.getElementById("btn-ativar").textContent === "Pausar"');
  assert.equal(store.listar()[0].ativo, true);
  assert.equal(store.listar()[0].gatilho.hora, '08:30');
  await esperar(nav, '!document.getElementById("faixa-servico").hidden');
  assert.match(await js(nav, 'document.getElementById("faixa-servico").textContent'), /sem ele nada roda no horário/);
  assert.equal(await js(nav, 'document.getElementById("faixa-junto").hidden'), true, 'uma coisa por vez: primeiro, ligar');
  assert.match(await js(nav, 'document.getElementById("sel-fluxo").selectedOptions[0].textContent'), /^● /);

  // o teclado: Delete num nó apaga (o anterior passa a apontar para o seguinte); Ctrl+Z traz de volta
  await js(nav, 'document.querySelector(\'.no[data-id="avisar"] .no-principal\').focus()');
  await js(nav, 'document.querySelector(\'.no[data-id="avisar"] .no-principal\').dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }))');
  assert.deepEqual(await nos(nav), ['site', 'caiu', 'registrar1']);
  assert.equal(await js(nav, 'window.__automacoes.est.fluxo.nos.find((n) => n.id === "caiu").sim'), 'registrar1');
  await js(nav, 'document.body.focus(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }))');
  assert.deepEqual(await nos(nav), ['site', 'caiu', 'avisar', 'registrar1']);
  assert.equal(await js(nav, 'window.__automacoes.est.fluxo.nos.find((n) => n.id === "caiu").sim'), 'avisar');
  // Enter abre o painel (v0.81.0: um Enter de verdade no botão do nó, que vira um clique do teclado)
  await js(nav, 'document.querySelector(\'.no[data-id="caiu"] .no-principal\').focus()');
  for (const type of ['keyDown', 'keyUp']) await nav.enviar('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  assert.match(await js(nav, 'document.getElementById("painel-titulo").textContent'), /Se — caiu/);
  await clicar(nav, 'btn-salvar');
  await esperar(nav, 'document.getElementById("status").textContent === "Salvo ✓"');

  // a pinça: dois dedos se afastando aproximam
  const z0 = await js(nav, 'window.__automacoes.est.zoom');
  await js(nav, `(() => {
    const tela = document.getElementById('tela');
    const ev = (tipo, id, x) => tela.dispatchEvent(new PointerEvent(tipo, { pointerId: id, pointerType: 'touch', clientX: x, clientY: 500, bubbles: true }));
    ev('pointerdown', 11, 500); ev('pointerdown', 12, 600);
    ev('pointermove', 12, 650); ev('pointermove', 12, 700);
    ev('pointerup', 12, 700); ev('pointerup', 11, 500);
  })()`);
  const z1 = await js(nav, 'window.__automacoes.est.zoom');
  assert.ok(Math.abs(z1 - Math.min(2, z0 * 2)) < 0.01, `zoom ${z0} → ${z1}`);
  assert.equal(await js(nav, 'window.__automacoes.est.fluxo.nos.find((n) => n.id === "site").x'), store.listar()[0].nos[0].x, 'a pinça não arrastou nó nenhum');

  // a IA: o pedido leva o rascunho aberto; a proposta aparece como rascunho (nada salvo); "Desfazer" volta
  await clicar(nav, 'btn-ia');
  await esperar(nav, '!document.getElementById("ia").hidden');
  await js(nav, 'document.getElementById("ia-texto").value = "me lembre de beber água"; document.getElementById("ia-form").requestSubmit()');
  await esperar(nav, '!document.getElementById("faixa-proposta").hidden');
  await esperar(nav, '[...document.querySelectorAll(".ia-msg.ia")].some((l) => l.textContent.includes("água"))');
  assert.equal(await js(nav, 'document.getElementById("nome").value'), 'Beber água');
  assert.equal(await js(nav, 'document.querySelector(".ia-msg.ia strong").textContent'), 'água', 'o Markdown da resposta');
  assert.match(pedidos[0], /^me lembre de beber água\n\n\[automação aberta na página: Avisar se o site cair — todo dia às 08:30/);
  assert.equal(store.listar().length, 1, 'a proposta não foi salva');
  await clicar(nav, 'btn-desfazer-proposta');
  assert.equal(await js(nav, 'document.getElementById("nome").value'), 'Avisar se o site cair');
  assert.equal(await js(nav, 'window.__automacoes.est.sujo'), false, 'voltou como estava (salva)');
  assert.deepEqual(await js(nav, 'window.__erros'), []);

  // no celular: o painel sobe de baixo, um por vez com a execução, e nada passa da largura da tela
  const cel = await abrir(s.endereco('/automacoes'), { largura: 390, altura: 800, celular: true });
  t.after(() => cel.fechar());
  await esperar(cel, 'document.querySelectorAll("#nos .no").length === 4');
  await esperar(cel, '!document.getElementById("execucao").hidden', 5000); // a última execução aparece ao abrir
  await js(cel, 'window.__automacoes.escolher("caiu")');
  assert.equal(await js(cel, 'document.getElementById("execucao").hidden'), true, 'o painel do nó esconde a execução no celular');
  const r = await js(cel, '(() => { const b = document.getElementById("painel").getBoundingClientRect(); return { topo: b.top, base: b.bottom, larg: b.width }; })()');
  assert.ok(r.topo > 200 && r.base <= 801 && r.larg <= 391, JSON.stringify(r));
  assert.ok(await js(cel, 'document.documentElement.scrollWidth <= innerWidth'), 'sem rolagem para o lado');
  assert.ok(await js(cel, '[...document.querySelectorAll(".barra-acoes .botao")].every((b) => { const x = b.getBoundingClientRect(); return x.right <= innerWidth + 1 && x.height >= 32; })'), 'os botões cabem e dá para tocar');
  assert.deepEqual(await js(cel, 'window.__erros'), []);
});

test('automações no navegador (v0.64.0): ligar o serviço, o tempo com a cidade e o JSON, histórico, duplicar, exportar e importar', { skip: pular, timeout: 240000 }, async (t) => {
  const site = require('../src/site/servidor');
  const F = require('../src/automacoes/fluxos');
  const motor = require('../src/automacoes/motor');
  const avisos = [];
  const pedidosHttp = [];
  const store = F.criarStore({ pasta: fs.mkdtempSync(path.join(HOME, 'aut2-')), rotinas: { create: () => ({ id: 'r1' }), activate: () => {}, pause: () => {}, remove: () => {} } });
  // a "API do tempo" de mentira: amanhã, 85% de chance de chuva
  const previsao = { daily: { time: ['2026-11-18', '2026-11-19'], precipitation_probability_max: [10, 85], temperature_2m_max: [31, 27.5], temperature_2m_min: [23, 21] } };
  const deps = {
    http: async (url) => { pedidosHttp.push(url); return { status: 200, ok: true, ms: 5, texto: JSON.stringify(previsao), tipo: 'application/json; charset=utf-8' }; },
    notificar: async (ti, tx) => { avisos.push([ti, tx]); return 'enviada'; },
  };
  let servicoLigado = false;
  let pedidosLigar = 0;
  let junto = false;
  const juntos = [];
  const s = site.criarServidorSite({
    automacoes: { store, executar: (f, o) => motor.executar(f, { ...o, deps }) },
    tempo: require('../src/tempo').criarTempo(require('./fixtures/cidadesFalsas').openMeteoFalso()),
    servicoRotinas: async () => servicoLigado,
    ligarServico: () => { pedidosLigar++; servicoLigado = true; return { ja: false, iniciado: true }; },
    ligaJunto: () => ({ onde: 'computador', junto }),
    ligarJunto: async (quer) => { juntos.push(quer); junto = quer; return { onde: 'computador', junto, arquivo: '/x', ...(quer ? { aviso: 'olhe isto' } : {}) }; },
    ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async () => ({ texto: '', historico: [] }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/automacoes'));
  t.after(() => nav.fechar());
  await js(nav, 'window.__baixados = []; const _criar = URL.createObjectURL; URL.createObjectURL = (b) => { window.__baixados.push(b); return _criar.call(URL, b); }; true');

  // o modelo da chuva: a cidade vem do endereço; trocar para São Paulo troca a latitude e a longitude
  await esperar(nav, 'document.querySelectorAll("#lista-modelos-vazio button").length > 0');
  await js(nav, '[...document.querySelectorAll("#lista-modelos-vazio button")].find((b) => b.textContent.includes("Avisar se vai chover")).click()');
  await esperar(nav, 'document.querySelectorAll("#nos .no").length === 3');
  await js(nav, 'window.__automacoes.escolher("tempo")');
  assert.match(await js(nav, '[...document.querySelectorAll("#painel-corpo .ajuda")].map((p) => p.textContent).join(" ")'), /\{\{tempo\.json\.daily\.temperature_2m_max\.0\}\}/);
  const sel = '[...document.querySelectorAll("#painel-corpo label.campo")].find((l) => l.textContent.startsWith("Cidade")).querySelector("select")';
  const cidade = () => js(nav, `${sel}.selectedOptions[0].textContent`);
  const endereco = () => js(nav, 'document.querySelector(\'#painel-corpo input[placeholder="https://..."]\').value');
  assert.equal(await cidade(), 'Recife');
  // v0.114.0: qualquer cidade, procurada pelo nome (a janela é a mesma do Meu dia); no desfazer, volta a de antes
  await js(nav, '[...document.querySelectorAll("#painel-corpo .escolha-de-cidade button")][0].click()');
  await esperar(nav, 'document.getElementById("dlg-cidade").open');
  await js(nav, `(() => { const c = document.querySelector('#dlg-cidade input'); c.value = 'Santa Cruz, RN'; c.form.requestSubmit(); })()`);
  await esperar(nav, 'document.querySelectorAll("#dlg-cidade li button").length === 1');
  await js(nav, 'document.querySelector("#dlg-cidade li button").click()');
  await esperar(nav, `!document.getElementById("dlg-cidade").open && /Santa Cruz/.test(${sel}.selectedOptions[0].textContent)`);
  assert.equal(await cidade(), 'Santa Cruz (Rio Grande do Norte, Brasil)');
  assert.match(await endereco(), /latitude=-6\.23&longitude=-36\.02/);
  assert.equal(await js(nav, `document.activeElement === ${sel}`), true, 'o painel é refeito, e o foco fica na lista');
  await clicar(nav, 'btn-desfazer');
  await js(nav, 'window.__automacoes.escolher("tempo")');
  assert.equal(await cidade(), 'Recife');
  await js(nav, `(() => { const s = ${sel}; s.value = [...s.options].find((o) => o.textContent === 'São Paulo').value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  assert.match(await endereco(), /latitude=-23\.55&longitude=-46\.63/);
  assert.equal(await js(nav, 'document.getElementById("btn-desfazer").disabled'), false, 'trocar a cidade entra no desfazer');
  // as variáveis do nó do tempo incluem o json
  await js(nav, 'window.__automacoes.escolher("avisar")');
  assert.ok((await js(nav, '[...document.querySelectorAll("#painel-corpo .variaveis button")].map((b) => b.textContent)')).includes('{{tempo.json}}'));

  // rodar: o JSON da resposta passa pelo "Se" (85 > 60) e entra no aviso
  await clicar(nav, 'btn-rodar');
  await esperar(nav, 'document.getElementById("execucao-titulo").textContent === "Rodou ✓"');
  assert.match(pedidosHttp[0], /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=-23\.55&longitude=-46\.63&/);
  assert.deepEqual(avisos, [['Amanhã deve chover', 'Chance de chuva: 85%. Máxima de 27.5°. Leve o guarda-chuva.']]);
  assert.match(await js(nav, '[...document.querySelectorAll("#passos li")].map((l) => l.textContent).join("\\n")'), /✓ tempo: GET api\.open-meteo\.com: 200 \(JSON\)\n✓ chove \(sim\): "85" é maior que "60" → sim/);

  // ativar sem o serviço: a faixa aparece; "Ligar agora" liga e ela some
  await clicar(nav, 'btn-ativar');
  await esperar(nav, '!document.getElementById("faixa-servico").hidden');
  await clicar(nav, 'btn-ligar-servico');
  await esperar(nav, 'document.getElementById("faixa-servico").hidden', 15000);
  assert.equal(pedidosLigar, 1);
  assert.match(await js(nav, 'document.getElementById("status").textContent'), /Serviço de rotinas ligado/);

  // v0.107.0: ligado, a página oferece ligar junto com o computador; só com o "Sim", e dá para desfazer no "Mais"
  await esperar(nav, '!document.getElementById("faixa-junto").hidden');
  assert.match(await js(nav, 'document.getElementById("faixa-junto").textContent'), /Se o computador reiniciar, as automações param/);
  assert.deepEqual(await require('./auditoriaPagina').criarSessao(nav).emTodas(), [], 'a página com a faixa passa na auditoria');
  const responder = async (valor) => {
    await esperar(nav, 'document.getElementById("dlg-confirmar").open');
    const texto = await js(nav, 'document.getElementById("dlg-confirmar-texto").textContent');
    await js(nav, `document.querySelector('#dlg-confirmar button[value="${valor}"]').click()`);
    return texto;
  };
  await clicar(nav, 'btn-junto');
  assert.match(await responder('nao'), /sempre que você entrar na sua conta deste computador/);
  await clicar(nav, 'btn-junto');
  await responder('sim');
  await esperar(nav, 'document.getElementById("faixa-junto").hidden');
  assert.deepEqual(juntos, [true], 'o "Cancelar" não pediu nada');
  await esperar(nav, '/Pronto: liga junto com o computador\\. Atenção: olhe isto/.test(document.getElementById("status").textContent)');
  const doMais = async () => {
    await clicar(nav, 'btn-opcoes');
    await esperar(nav, 'document.getElementById("dlg-mais").open');
    const texto = await js(nav, 'document.getElementById("mais-junto").textContent');
    await clicar(nav, 'mais-junto');
    return texto;
  };
  assert.equal(await doMais(), 'Não ligar mais as automações junto com o computador');
  assert.match(await responder('sim'), /O que está ligado agora continua/);
  await esperar(nav, '!document.getElementById("faixa-junto").hidden');
  assert.deepEqual(juntos, [true, false]);
  // "Agora não": a faixa não volta, e o "Mais" continua oferecendo
  await clicar(nav, 'btn-junto-nao');
  await js(nav, 'window.__automacoes.salvar().then(() => true)'); // a lista carrega de novo
  assert.equal(await js(nav, 'document.getElementById("faixa-junto").hidden'), true);
  assert.equal(await doMais(), 'Ligar as automações junto com o computador');
  await responder('nao');
  assert.deepEqual(juntos, [true, false]);

  // o "+" aproxima; o "Mais" só abre o menu (v0.65.0: os dois tinham o mesmo id, e o "+" não fazia nada)
  const zoomAntes = await js(nav, 'window.__automacoes.est.zoom');
  await clicar(nav, 'btn-mais');
  assert.ok(await js(nav, 'window.__automacoes.est.zoom') > zoomAntes, 'o + aproxima');
  await clicar(nav, 'btn-menos');
  const zoomDepois = await js(nav, 'window.__automacoes.est.zoom');
  assert.ok(Math.abs(zoomDepois - zoomAntes) < 1e-9, 'o − volta');
  // histórico: a execução aparece; tocar mostra ela no quadro
  await clicar(nav, 'btn-opcoes');
  await esperar(nav, 'document.getElementById("dlg-mais").open');
  assert.equal(await js(nav, 'window.__automacoes.est.zoom'), zoomDepois, 'o "Mais" não mexe no zoom');
  await clicar(nav, 'mais-historico');
  await esperar(nav, 'document.getElementById("dlg-historico").open && document.querySelectorAll("#lista-historico button").length === 1');
  assert.match(await js(nav, 'document.querySelector("#lista-historico button").textContent'), /pela página.*✓ 3 passo\(s\)/);
  await js(nav, 'document.querySelector("#lista-historico button").click()');
  assert.match(await js(nav, 'document.getElementById("execucao-titulo").textContent'), /^Execução de /);
  assert.equal(await js(nav, 'document.getElementById("dlg-historico").open'), false);

  // exportar: o arquivo .json da automação (sem posições), pronto para importar
  await clicar(nav, 'btn-opcoes');
  await clicar(nav, 'mais-exportar');
  await esperar(nav, 'window.__baixados.length === 1');
  const exportado = JSON.parse(await js(nav, 'window.__baixados[0].text()'));
  assert.equal(exportado.nome, 'Avisar se vai chover amanhã');
  assert.equal(exportado.nos[0].x, undefined);
  assert.equal(exportado.id, undefined);

  // duplicar: um rascunho "(cópia)" sem id; salvar cria a segunda
  await clicar(nav, 'btn-opcoes');
  await clicar(nav, 'mais-duplicar');
  await esperar(nav, 'document.getElementById("nome").value === "Avisar se vai chover amanhã (cópia)"');
  assert.equal(await js(nav, 'window.__automacoes.est.fluxo.id'), undefined);
  await clicar(nav, 'btn-salvar');
  await esperar(nav, 'document.getElementById("status").textContent === "Salvo ✓"');
  assert.equal(store.listar().length, 2);

  // importar: o arquivo exportado vira um rascunho; um arquivo ruim só dá o aviso
  const importar = (texto) => js(nav, `(() => { const i = document.getElementById('arquivo-importar'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(texto)}], 'x.json', { type: 'application/json' })); i.files = dt.files; i.dispatchEvent(new Event('change')); })()`);
  await importar('{ isso não é json');
  await esperar(nav, 'document.getElementById("status").classList.contains("erro")');
  assert.match(await js(nav, 'document.getElementById("status").textContent'), /não é um JSON/);
  await importar(JSON.stringify({ ...exportado, nome: 'Chuva importada' }));
  await esperar(nav, 'document.getElementById("nome").value === "Chuva importada"');
  assert.match(await js(nav, 'document.getElementById("status").textContent'), /Importada como rascunho/);
  assert.equal(await js(nav, 'document.querySelectorAll("#nos .no").length'), 3);
  assert.equal(store.listar().length, 2, 'importar não salva sozinho');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('automações no navegador (v0.107.0): o modelo escolhido enquanto a página ainda carrega não some', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const F = require('../src/automacoes/fluxos');
  const store = F.criarStore({ pasta: fs.mkdtempSync(path.join(HOME, 'aut3-')), rotinas: { create: () => ({ id: 'r1' }), activate: () => {}, pause: () => {}, remove: () => {} } });
  const s = site.criarServidorSite({
    automacoes: { store, executar: async () => { throw new Error('nada roda neste teste'); } }, servicoRotinas: async () => null,
    ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async () => ({ texto: '', historico: [] }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const tocarNoModelo = (nav, nome) => js(nav, `[...document.querySelectorAll("#lista-modelos-vazio button")].find((b) => b.textContent.includes(${JSON.stringify(nome)})).click()`);
  const doisQuadros = (nav) => js(nav, 'new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => ok(true), 50))))');

  // sem nenhuma guardada: a lista chega (vazia) DEPOIS do toque; antes, o fim do carregamento apagava a escolha
  const nav = await abrir(s.endereco('/automacoes'), { antes: segurar(['/api/automacoes/lista']) });
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__presas() === 1 && document.querySelectorAll("#lista-modelos-vazio button").length > 0');
  await tocarNoModelo(nav, 'Avisar se o site cair');
  await esperar(nav, 'document.querySelectorAll("#nos .no").length === 3');
  await js(nav, 'window.__soltar()');
  await esperar(nav, '/Nenhuma ainda/.test(document.getElementById("sel-fluxo").textContent)');
  await doisQuadros(nav);
  assert.deepEqual(await nos(nav), ['site', 'caiu', 'avisar']);
  assert.equal(await js(nav, 'document.getElementById("vazio").hidden'), true);
  assert.equal(await js(nav, 'document.getElementById("status").textContent'), 'Mudanças não salvas');
  await nav.fechar();

  // com uma guardada: a página ia abrir a primeira da lista por cima do que a pessoa começou
  store.salvar(F.modelo('agua'));
  const nav2 = await abrir(s.endereco('/automacoes'), { antes: segurar(['/api/automacoes/abrir']) });
  t.after(() => nav2.fechar());
  await esperar(nav2, 'window.__presas() === 1');
  await tocarNoModelo(nav2, 'Avisar se vai chover');
  await esperar(nav2, 'document.querySelectorAll("#nos .no").length === 3');
  const antes = await nos(nav2);
  await js(nav2, 'window.__soltar()');
  await doisQuadros(nav2);
  assert.deepEqual(await nos(nav2), antes);
  assert.equal(await js(nav2, 'window.__automacoes.est.fluxo.id'), undefined, 'continua o rascunho, não a guardada');
  assert.deepEqual(await js(nav2, 'window.__erros'), []);
});
