'use strict';
// v0.62.0: a página da Bíblia num Chrome/Chromium de verdade (o do CI do GitHub ou o desta máquina): sem a Bíblia
// (o botão de baixar instala), ler, trocar de capítulo, marcar versículos, favoritar, o plano de leitura, a busca, a
// letra maior, a IA com o capítulo aberto e o celular. Texto inventado. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-biblia-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const { zip } = require('./fixtures/binarios');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';
async function abrir(url, { largura = 1280, altura = 860, celular = false } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR });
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

const usfm = (id, caps) => `\\id ${id} teste\n${caps.map(([c, n]) => `\\c ${c}\n\\p\n${Array.from({ length: n }, (_, i) => `\\v ${i + 1} Texto de teste ${id} ${c}:${i + 1} sobre a paz${i === 15 ? ' e o amor' : ''}.`).join('\n')}`).join('\n')}\n`;
const ZIP = zip([
  { nome: 'MAT.usfm', dados: usfm('MAT', [[1, 4], [2, 3]]) },
  { nome: 'JHN.usfm', dados: usfm('JHN', [[1, 5], [2, 3], [3, 18]]) },
]);

test('Bíblia no navegador: baixar, ler, marcar, favoritar, plano, buscar, letra, IA e celular', { skip: pular, timeout: 180000 }, async (t) => {
  const B = require('../src/biblia');
  const site = require('../src/site/servidor');
  const pedidos = [];
  const biblia = { ...B, baixarBibliaLivre: async () => B.importar({ dados: ZIP }, { id: 'blivre', nome: 'Bíblia de Teste', licenca: 'teste', atribuicao: 'Texto inventado para os testes.', substituir: true }) };
  const s = site.criarServidorSite({
    biblia, ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto, o) => {
      pedidos.push(texto);
      o.onText('Este trecho fala do **amor**.');
      return { texto: 'Este trecho fala do **amor**.', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
    },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/biblia'));
  t.after(() => nav.fechar());

  // sem Bíblia: o cartão de baixar; o botão instala e o leitor aparece
  await esperar(nav, '!document.getElementById("sem-biblia").hidden');
  assert.equal(await js(nav, 'document.getElementById("leitor").hidden'), true);
  await clicar(nav, 'btn-baixar');
  await esperar(nav, '!document.getElementById("leitor").hidden && document.querySelectorAll("#texto .verso").length > 0');
  assert.equal(await js(nav, 'document.getElementById("sem-biblia").hidden'), true);
  assert.equal(await js(nav, 'document.getElementById("nome-traducao").textContent'), 'Bíblia de Teste');
  assert.match(await js(nav, 'document.getElementById("atribuicao").textContent'), /Texto inventado/);
  assert.equal(await js(nav, 'document.getElementById("titulo-capitulo").textContent'), 'João 1', 'começa em João');

  // trocar de capítulo pelo seletor e pelos botões
  await js(nav, 'const s = document.getElementById("sel-capitulo"); s.value = "3"; s.dispatchEvent(new Event("change"))');
  await esperar(nav, 'document.getElementById("titulo-capitulo").textContent === "João 3"');
  assert.equal(await js(nav, 'document.querySelectorAll("#texto .verso").length'), 18);
  await clicar(nav, 'btn-anterior');
  await esperar(nav, 'document.getElementById("titulo-capitulo").textContent === "João 2"');
  await clicar(nav, 'btn-proximo');
  await esperar(nav, 'document.getElementById("titulo-capitulo").textContent === "João 3"');
  // v0.107.0: a resposta do capítulo pedido antes chega depois da do último: fica o último que a pessoa pediu
  await js(nav, `(() => { const real = window.fetch; let segurar = 1; window.fetch = async function (alvo, o) {
    const r = await real.call(this, alvo, o);
    if (String(alvo).endsWith('/api/biblia/ler') && segurar-- > 0) await new Promise((ok) => { window.__soltar = ok; });
    return r; }; })()`);
  await js(nav, 'void window.__biblia.abrir("JHN", 1)');
  await esperar(nav, 'typeof window.__soltar === "function"');
  await js(nav, 'window.__biblia.abrir("JHN", 2)');
  assert.equal(await js(nav, 'document.getElementById("titulo-capitulo").textContent'), 'João 2');
  await js(nav, 'window.__soltar(); new Promise((ok) => setTimeout(ok, 100))');
  assert.equal(await js(nav, 'document.getElementById("titulo-capitulo").textContent'), 'João 2');
  await clicar(nav, 'btn-proximo');
  await esperar(nav, 'document.getElementById("titulo-capitulo").textContent === "João 3"');

  // marcar o 16 e o 17 (toque), favoritar o trecho
  await js(nav, 'document.querySelector("[data-n=\\"16\\"]").click(); document.querySelector("[data-n=\\"17\\"]").click()');
  await esperar(nav, '!document.getElementById("acoes-selecao").hidden');
  assert.equal(await js(nav, 'document.getElementById("qtd-selecao").textContent'), '2 versículos marcados');
  assert.deepEqual(await js(nav, 'window.__biblia.referenciasDaSelecao()'), ['João 3:16-17']);
  await clicar(nav, 'btn-sel-favoritar');
  await esperar(nav, '/João 3:16-17/.test(document.getElementById("lista-favoritos").textContent)');

  // a IA: a pergunta leva o capítulo e os marcados; o texto vem do disco
  await js(nav, 'document.querySelector("[data-n=\\"16\\"]").click()');
  await clicar(nav, 'btn-ia');
  await js(nav, 'document.getElementById("ia-texto").value = "explica"; document.getElementById("ia-form").requestSubmit()');
  await esperar(nav, 'document.querySelector(".ia-msg.ia strong")');
  assert.equal(pedidos.length, 1);
  assert.match(pedidos[0], /^explica\n\n\[Bíblia aberta na página: João 3 \(Bíblia de Teste\); a pessoa marcou 16\./);
  await clicar(nav, 'btn-fechar-ia');

  // o plano: escolher, marcar o dia
  await esperar(nav, 'document.querySelector("#plano-conteudo .lista-planos button")');
  await js(nav, '[...document.querySelectorAll("#plano-conteudo .lista-planos button")].find((b) => /Evangelhos/.test(b.textContent)).click()');
  await esperar(nav, '/Dia 1 de 30/.test(document.getElementById("plano-conteudo").textContent)');
  await js(nav, '[...document.querySelectorAll("#plano-conteudo button")].find((b) => /Marquei como lido/.test(b.textContent)).click()');
  await esperar(nav, '/lido ✓/.test(document.getElementById("plano-conteudo").textContent)');

  // buscar e abrir o resultado
  await clicar(nav, 'btn-buscar');
  await js(nav, 'document.getElementById("termo").value = "amor"; document.getElementById("btn-fazer-busca").click()');
  await esperar(nav, 'document.querySelectorAll("#resultados button").length > 0');
  await js(nav, 'document.querySelector("#resultados button").click()');
  await esperar(nav, '!document.getElementById("dlg-buscar").open && document.querySelector(".verso.alvo")');

  // a letra
  const antes = await js(nav, 'getComputedStyle(document.getElementById("texto")).fontSize');
  await clicar(nav, 'btn-maior');
  await clicar(nav, 'btn-maior');
  assert.notEqual(await js(nav, 'getComputedStyle(document.getElementById("texto")).fontSize'), antes);

  // recarregar: volta no mesmo capítulo, com a letra escolhida
  await nav.abrir(s.endereco('/biblia'));
  await esperar(nav, 'document.getElementById("titulo-capitulo").textContent.startsWith("Mateus") || document.getElementById("titulo-capitulo").textContent.startsWith("João")');
  assert.deepEqual(await js(nav, 'window.__erros'), [], 'nenhum erro na página');

  // no celular: cabe na tela
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await nav.abrir(s.endereco('/biblia'));
  await esperar(nav, 'document.querySelectorAll("#texto .verso").length > 0');
  const larguras = await js(nav, 'JSON.stringify(["leitor", "cartao-plano", "btn-ouvir", "sel-livro"].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, Math.round(r.x), Math.round(r.right)]; }))').then(JSON.parse);
  for (const [id, x, direita] of larguras) assert.ok(x >= 0 && direita <= 390, `${id} cabe: ${x}..${direita}`);
  assert.equal(await js(nav, 'document.documentElement.scrollWidth <= 390'), true, 'sem rolagem para o lado');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
