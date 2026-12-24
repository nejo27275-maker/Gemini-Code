'use strict';
// v0.100.0: o cartão "Outras IAs" da página Chaves num Chrome/Chromium de verdade (a internet é um fetch falso no
// servidor: nada sai daqui). O que precisa valer: o campo da chave esvazia na hora do envio; a recusada não fica e a
// aceita aparece como "chave guardada ✓" sem o valor em lugar nenhum da página; Usar troca quem responde (e "Voltar ao
// de antes" desfaz); o modelo sai da lista da chave; Apagar pergunta antes. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-ias-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });
for (const v of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY']) delete process.env[v];
delete process.env.GEMINI_CODE_SOLO;
delete process.env.GEMINI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const config = require('../src/config');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// chaves FICTÍCIAS de teste, montadas em partes (nunca uma chave de verdade)
const parte = 'chaveficticiadeteste0123456789';
const BOA = ['sk', 'ant', 'api03', parte].join('-');
const RUIM = ['sk', 'ant', 'api03', parte, 'RUIM'].join('-');

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));'
  + 'window.__confirmacoes = []; window.confirm = (t) => { window.__confirmacoes.push(String(t)); return true; };';
async function abrir(url) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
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
const texto = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).textContent`);
const itemDe = (nome) => `[...document.querySelectorAll("#ias-lista li")].find((li) => li.querySelector("strong").textContent === ${JSON.stringify(nome)})`;
const semChaveNaPagina = (nav) => js(nav, `(() => { const tudo = document.documentElement.outerHTML + ' ' + document.body.innerText + ' ' + [...document.querySelectorAll('input,textarea,select')].map((e) => e.value).join(' ');
  return !tudo.includes(${JSON.stringify(BOA)}) && !tudo.includes(${JSON.stringify(RUIM)}) && !tudo.includes(${JSON.stringify(parte)}); })()`);

test('a página Chaves no navegador: Outras IAs guarda a chave conferida (o campo esvazia na hora), usa, troca o modelo, volta e apaga', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const pedidos = [];
  const fetchIas = async (url, opts = {}) => {
    const chave = (opts.headers || {})['x-api-key'] || '';
    pedidos.push(String(url));
    if (chave.endsWith('RUIM')) return new Response('{"error":{"message":"invalid x-api-key"}}', { status: 401 });
    return new Response(JSON.stringify({ data: [{ id: 'claude-opus-5-5' }, { id: 'claude-sonnet-5-5' }] }), { status: 200 });
  };
  const s = site.criarServidorSite({ conversar: async () => ({ texto: '', historico: [] }), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, fetchIas });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chaves'));
  t.after(() => nav.fechar());

  // a lista: as sete, sem chave, e quem responde agora
  await esperar(nav, 'document.querySelectorAll("#ias-lista li").length === 7');
  assert.match(await texto(nav, 'ias-agora'), /^Agora responde: o modelo local — falta a chave da nuvem do automático/);
  assert.match(await js(nav, `${itemDe('Claude (Anthropic)')}.textContent`), /sem chave · pegue em platform\.claude\.com/);
  assert.equal(await js(nav, 'document.querySelectorAll("#ias-lista button").length'), 0, 'sem chave, sem Usar nem Apagar');
  assert.equal(await js(nav, 'document.getElementById("ias-voltar").hidden'), true);
  assert.equal(await js(nav, 'document.getElementById("ias-qual").options.length'), 7);
  await js(nav, '{ const q = document.getElementById("ias-qual"); q.value = "claude"; q.dispatchEvent(new Event("change")); }');
  assert.equal(await texto(nav, 'ias-rotulo-chave'), 'A chave do Claude (começa com sk-ant-api)');
  assert.match(await texto(nav, 'ias-onde'), /^Pegue em platform\.claude\.com, em "API keys"/);

  // a recusada: o campo esvazia na hora e nada fica
  await js(nav, `document.getElementById('ias-chave').value = ${JSON.stringify(RUIM)}; document.getElementById('form-ias').requestSubmit()`);
  assert.equal(await js(nav, 'document.getElementById("ias-chave").value'), '', 'o campo esvazia na hora');
  await esperar(nav, '/^Nada foi guardado: Claude: a chave foi recusada \\(401\\)/.test(document.getElementById("ias-msg").textContent)');
  assert.equal(await js(nav, 'document.getElementById("ias-msg").classList.contains("erro")'), true);
  assert.equal(config.loadConfig().iaChaves, undefined);

  // a aceita: guardada, e a linha do Claude mostra só que há chave
  await js(nav, `document.getElementById('ias-chave').value = ${JSON.stringify(` ${BOA} `)}; document.getElementById('form-ias').requestSubmit()`);
  assert.equal(await js(nav, 'document.getElementById("ias-chave").value'), '');
  await esperar(nav, '/^Pronto: o Claude aceitou a chave \\(2 modelos na lista\\)\\. A chave do Claude está guardada\\. Para responder com ela, toque em Usar\\.$/.test(document.getElementById("ias-msg").textContent)');
  assert.equal(config.loadConfig().iaChaves.claude, BOA);
  assert.equal(await js(nav, `${itemDe('Claude (Anthropic)')}.querySelector("small").textContent`), 'chave guardada ✓ · modelo claude-opus-5-5');
  assert.deepEqual(await js(nav, `[...${itemDe('Claude (Anthropic)')}.querySelectorAll("button")].map((b) => [b.textContent, b.getAttribute("aria-label")])`),
    [['Usar', 'Usar o Claude'], ['Apagar', 'Apagar a chave do Claude']]);
  assert.match(await texto(nav, 'ias-onde'), /Já tem uma guardada: a nova fica no lugar\./);
  assert.ok(await semChaveNaPagina(nav), 'a chave não ficou em lugar nenhum da página');

  // Usar: agora responde o Claude, com a marca na linha e o "Voltar ao de antes"
  await js(nav, `${itemDe('Claude (Anthropic)')}.querySelector("button").click()`);
  await esperar(nav, 'document.getElementById("ias-agora").textContent === "Agora responde: o Claude (Anthropic), modelo claude-opus-5-5."');
  assert.equal(await texto(nav, 'ias-msg'), 'Pronto: agora responde o Claude (Anthropic), modelo claude-opus-5-5.');
  assert.equal(await js(nav, `${itemDe('Claude (Anthropic)')}.querySelector(".ias-marca").textContent`), 'responde agora');
  assert.equal(await js(nav, 'document.getElementById("ias-voltar").hidden'), false);
  assert.equal(config.loadConfig().provider, 'claude');

  // o modelo: a lista que a chave enxerga vira as opções do campo; trocar
  await js(nav, '{ document.querySelector(".ias-modelo").open = true; const q = document.getElementById("ias-modelo-qual"); q.value = "claude"; q.dispatchEvent(new Event("change")); }');
  await js(nav, 'document.getElementById("ias-ver-modelos").click()');
  await esperar(nav, 'document.querySelectorAll("#ias-modelos option").length === 2');
  assert.equal(await texto(nav, 'ias-modelo-msg'), '2 modelos na sua chave do Claude: toque no campo para escolher. Hoje: claude-opus-5-5.');
  await js(nav, 'document.getElementById("ias-modelo-nome").value = "claude-sonnet-5-5"; document.getElementById("form-ias-modelo").requestSubmit()');
  await esperar(nav, 'document.getElementById("ias-modelo-msg").textContent === "Pronto: o Claude usa claude-sonnet-5-5."');
  assert.equal(await js(nav, `${itemDe('Claude (Anthropic)')}.querySelector("small").textContent`), 'chave guardada ✓ · modelo claude-sonnet-5-5 (escolhido por você)');
  assert.equal(await texto(nav, 'ias-agora'), 'Agora responde: o Claude (Anthropic), modelo claude-sonnet-5-5.');

  // Voltar ao de antes: o automático de novo
  await js(nav, 'document.getElementById("ias-voltar").click()');
  await esperar(nav, 'document.getElementById("ias-voltar").hidden && /^Agora responde: o modelo local/.test(document.getElementById("ias-agora").textContent)');
  assert.equal(config.loadConfig().provider, 'hybrid');

  // Apagar pergunta antes; depois, a linha volta a "sem chave"
  await js(nav, `[...${itemDe('Claude (Anthropic)')}.querySelectorAll("button")].find((b) => b.textContent === "Apagar").click()`);
  await esperar(nav, '/^A chave do Claude saiu deste aparelho\\./.test(document.getElementById("ias-msg").textContent)');
  assert.deepEqual(await js(nav, 'window.__confirmacoes'), ['Apagar a chave do Claude deste aparelho? Para cancelar a chave de vez, apague também no site da empresa.']);
  assert.match(await js(nav, `${itemDe('Claude (Anthropic)')}.textContent`), /sem chave/);
  assert.equal(config.loadConfig().iaChaves, undefined);
  assert.ok(pedidos.every((u) => u === 'https://api.anthropic.com/v1/models?limit=1000'), pedidos.join('\n'));
  assert.ok(await semChaveNaPagina(nav));
  // no celular (390 px), nada passa da largura da tela
  assert.equal(await js(nav, 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('o chat no navegador: a caixa "IA" no topo troca quem responde, nunca durante uma resposta, mostra o erro do servidor e trava com um aliado de modelo próprio', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const GPT = ['sk', 'proj', parte].join('-');
  config.saveConfig({ iaChaves: undefined, iaModelos: undefined, provider: undefined, providerAntesDaIa: undefined, hybridCloud: undefined });
  let segurar = false;
  let soltar = null;
  let soltarMelhora = null;
  // v0.108.1: o "Melhorar o pedido" parado no meio, para a ordem dos avisos ser sempre a mesma no teste
  const melhorarPedido = async () => { if (segurar) await new Promise((r) => { soltarMelhora = r; }); return null; };
  const conversar = async (texto, o) => {
    if (segurar) await new Promise((r) => { soltar = r; });
    return { texto: 'ok', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
  };
  // um aliado com modelo próprio ("revisor") e um sem ("simples")
  const MODELOS = { revisor: 'gemini-3.6-pro', simples: '' };
  const aliados = {
    listar: () => Object.keys(MODELOS).map((nome) => ({ nome, descricao: '' })),
    abrir: (nome) => (nome ? { nome, conversar, sugestoes: null, modelo: MODELOS[nome] } : { nome: null, conversar, sugestoes: null }),
  };
  const s = site.criarServidorSite({ conversar, melhorarPedido, aliados, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  const leuAsIas = 'performance.getEntriesByType("resource").some((e) => e.name.endsWith("/api/chaves/ias/estado"))';
  const opcoes = () => js(nav, '[...document.getElementById("sel-ia").options].map((o) => `${o.selected ? "*" : ""}${o.value}=${o.textContent}`)');
  const escolher = (valor) => js(nav, `{ const q = document.getElementById("sel-ia"); q.value = ${JSON.stringify(valor)}; q.dispatchEvent(new Event("change")); }`);
  const status = () => js(nav, 'document.getElementById("status").textContent');

  // sem outra IA com chave: v0.108.1, nada a escolher no topo (como antes da v0.107.1); quem responde fica no menu
  await esperar(nav, `!document.getElementById("aliado-caixa").hidden && ${leuAsIas}`);
  await esperar(nav, 'document.getElementById("ia-picker-nome").textContent === "Automático (modelo local)"');
  assert.equal(await js(nav, 'document.getElementById("ia-caixa").hidden'), true);
  assert.deepEqual(await opcoes(), ['*=Automático (modelo local)'], 'uma opção só: a IA que responde agora');

  // com as chaves (guardadas pela página Chaves): a caixa aparece com quem responde primeiro
  config.saveConfig({ iaChaves: { claude: BOA, gpt: GPT } });
  // recarregar de verdade (o mesmo endereço com outro "#" nem recarrega); a chave do site volta do localStorage
  await nav.enviar('Page.reload', { ignoreCache: true });
  await esperar(nav, '!document.getElementById("ia-caixa").hidden');
  assert.deepEqual(await opcoes(), ['*=Automático (modelo local)', 'claude=Claude (Anthropic)', 'gpt=GPT (OpenAI)']);
  assert.equal(await js(nav, 'document.getElementById("sel-ia").getAttribute("aria-label")'), 'Qual IA responde');
  assert.match(await js(nav, 'document.getElementById("sel-ia").title'), /^Agora responde: o modelo local/);
  assert.equal(await js(nav, 'document.getElementById("sel-ia").disabled'), false);

  // trocar para o Claude: o config muda (vale para o site e o terminal) e a página diz quem responde
  await escolher('claude');
  await esperar(nav, 'document.getElementById("status").textContent === "Agora responde o Claude (Anthropic), modelo claude-opus-5-5."');
  assert.deepEqual(await opcoes(), ['*claude=Claude (Anthropic)', 'gpt=GPT (OpenAI)', 'voltar=Voltar ao de antes: Automático (modelo local)']);
  assert.equal(config.loadConfig().provider, 'claude');
  assert.equal(config.loadConfig().providerAntesDaIa, 'hybrid');

  // durante uma resposta: a caixa fica desativada, e uma troca forçada volta atrás com o aviso
  segurar = true;
  await js(nav, 'document.getElementById("texto").value = "oi"; document.getElementById("form").requestSubmit()');
  await esperar(nav, 'document.getElementById("status").textContent === "Melhorando o seu pedido…"');
  await esperar(nav, 'document.getElementById("sel-ia").disabled === true');
  await escolher('gpt');
  assert.equal(await status(), 'Espere a resposta terminar para trocar de IA.');
  // v0.108.1: o "Pensando…" que o servidor manda depois de melhorar o pedido não apaga o aviso que a pessoa acabou de ver
  // (era a corrida que aparecia às vezes no CI)
  soltarMelhora();
  for (let i = 0; i < 100 && !soltar; i++) await new Promise((r) => setTimeout(r, 30));
  assert.ok(soltar, 'a resposta começou');
  await new Promise((r) => setTimeout(r, 300)); // o tempo de o "Pensando…" chegar à página
  assert.equal(await status(), 'Espere a resposta terminar para trocar de IA.');
  assert.equal(await js(nav, 'document.getElementById("sel-ia").value'), 'claude');
  assert.equal(config.loadConfig().provider, 'claude');
  segurar = false;
  soltar();
  await esperar(nav, '!document.getElementById("app").dataset.ocupado && document.getElementById("sel-ia").disabled === false');

  // o servidor recusa (a chave do GPT saiu em outro lugar): a página mostra o motivo e a caixa volta
  config.saveConfig({ iaChaves: { claude: BOA } });
  await escolher('gpt');
  await esperar(nav, '[...document.querySelectorAll("#mensagens .msg-aviso")].some((li) => li.textContent === "falta a chave do GPT: guarde a chave primeiro")');
  assert.equal(await js(nav, 'document.getElementById("sel-ia").value'), 'claude');
  assert.equal(config.loadConfig().provider, 'claude');
  config.saveConfig({ iaChaves: { claude: BOA, gpt: GPT } });

  // Voltar ao de antes: o automático de novo
  await escolher('voltar');
  await esperar(nav, '/^Agora responde o modelo local/.test(document.getElementById("status").textContent)');
  assert.deepEqual((await opcoes())[0], '*=Automático (modelo local)');
  assert.equal(config.loadConfig().provider, 'hybrid');

  // o aliado de modelo próprio: a escolha não vale para ele, então a caixa mostra o modelo dele, travada, e diz por quê
  await js(nav, '{ const q = document.getElementById("sel-aliado"); q.value = "revisor"; q.dispatchEvent(new Event("change")); }');
  await esperar(nav, 'document.getElementById("sel-ia").disabled === true && document.getElementById("sel-ia").options.length === 1');
  assert.deepEqual(await opcoes(), ['*=Modelo do aliado: o Gemini (gemini-3.6-pro)']);
  assert.equal(await js(nav, 'document.getElementById("sel-ia").title'), 'O aliado "revisor" responde com o modelo dele. A escolha da IA vale para o agente geral e para os aliados sem modelo próprio.');
  // depois de uma resposta, continua travada (o fim da resposta não destrava)
  await js(nav, 'document.getElementById("texto").value = "revise isto"; document.getElementById("form").requestSubmit()');
  await esperar(nav, '!document.getElementById("app").dataset.ocupado && document.querySelectorAll("#mensagens .msg-agente").length >= 1');
  assert.equal(await js(nav, 'document.getElementById("sel-ia").disabled'), true);
  // o aliado sem modelo próprio: a escolha de sempre
  await js(nav, '{ const q = document.getElementById("sel-aliado"); q.value = "simples"; q.dispatchEvent(new Event("change")); }');
  await esperar(nav, 'document.getElementById("sel-ia").disabled === false && document.getElementById("sel-ia").options.length === 3');
  assert.deepEqual(await opcoes(), ['*=Automático (modelo local)', 'claude=Claude (Anthropic)', 'gpt=GPT (OpenAI)']);

  // a IA trocada fora desta aba (o terminal): ao voltar para a aba, a caixa lê de novo
  config.saveConfig({ provider: 'gpt', providerAntesDaIa: 'hybrid' });
  await js(nav, 'document.dispatchEvent(new Event("visibilitychange"))');
  await esperar(nav, 'document.getElementById("sel-ia").value === "gpt"');
  assert.deepEqual(await opcoes(), ['*gpt=GPT (OpenAI)', 'claude=Claude (Anthropic)', 'voltar=Voltar ao de antes: Automático (modelo local)']);

  // nenhuma chave em lugar nenhum da página, nada passa da largura do celular, nenhum erro
  assert.ok(await semChaveNaPagina(nav));
  assert.equal(await js(nav, 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
