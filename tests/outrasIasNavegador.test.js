'use strict';
// v0.100.0: o cartão "Outras IAs" da página Chaves num Chrome/Chromium de verdade (a internet é um fetch falso no
// servidor: nada sai daqui). O que precisa valer: o campo da chave esvazia na hora do envio; a recusada não fica e a
// aceita aparece como "chave guardada ✓" sem o valor em lugar nenhum da página; Usar troca quem responde (e "Voltar ao
// de antes" desfaz); o modelo sai da lista da chave; Apagar pergunta antes. v0.107.0: a janela "Quem responde" do chat e
// da página Chaves, com todos os modelos das chaves, um para o Normal e outro para o Ultra. Pulado sem navegador.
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

  // v0.107.0: sem chave nenhuma, a lista das "minhas" fica escondida, e o catálogo (fechado) tem todas, com a busca
  const quantas = require('../src/ias').IDS.length;
  await esperar(nav, `document.querySelectorAll("#ias-catalogo li").length === ${quantas}`);
  assert.match(await texto(nav, 'ias-agora'), /^Agora responde: o modelo local — falta a chave da nuvem do automático/);
  assert.equal(await js(nav, 'document.getElementById("ias-lista").hidden && document.getElementById("t-ias-minhas").hidden && document.getElementById("ias-modelo").hidden'), true);
  assert.equal(await js(nav, 'document.getElementById("ias-todas").open'), false, 'as 47 não enchem a página');
  assert.equal(await texto(nav, 'ias-todas-titulo'), `Ver as ${quantas} IAs e onde pegar a chave`);
  assert.equal(await js(nav, 'document.getElementById("ias-voltar").hidden'), true);
  assert.equal(await js(nav, 'document.getElementById("ias-qual").options.length'), quantas);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#ias-qual optgroup")].map((g) => g.label)'), ['Uma empresa', 'Vários modelos com uma chave só']);
  // a busca do catálogo acha pelo nome ou pela empresa; "Pôr a chave" leva ao campo dela
  await js(nav, '{ document.getElementById("ias-todas").open = true; const b = document.getElementById("ias-busca"); b.value = "anthropic"; b.dispatchEvent(new Event("input")); }');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#ias-catalogo strong")].map((x) => x.textContent)'), ['Claude (Anthropic)']);
  assert.match(await texto(nav, 'ias-catalogo'), /pegue em platform\.claude\.com/);
  assert.equal(await texto(nav, 'ias-busca-msg'), '1 achada.');
  await js(nav, '{ const b = document.getElementById("ias-busca"); b.value = "moonshot"; b.dispatchEvent(new Event("input")); }');
  assert.match(await texto(nav, 'ias-catalogo'), /Kimi/);
  await js(nav, 'document.querySelector("#ias-catalogo button").click()');
  assert.equal(await js(nav, 'document.getElementById("ias-qual").value'), 'kimi');
  assert.equal(await js(nav, 'document.activeElement.id'), 'ias-chave');
  await js(nav, '{ const b = document.getElementById("ias-busca"); b.value = "nada disso"; b.dispatchEvent(new Event("input")); }');
  assert.equal(await texto(nav, 'ias-busca-msg'), 'Nenhuma IA com esse nome.');
  await js(nav, '{ const b = document.getElementById("ias-busca"); b.value = ""; b.dispatchEvent(new Event("input")); document.getElementById("ias-todas").open = false; }');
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
  assert.equal(await js(nav, 'document.querySelectorAll("#ias-lista li").length'), 1, 'só as com chave');
  assert.equal(await js(nav, 'document.querySelectorAll("#ias-catalogo li").length'), quantas - 1);
  assert.equal(await js(nav, 'document.getElementById("ias-modelo").hidden'), false);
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
  await js(nav, '{ document.getElementById("ias-modelo").open = true; const q = document.getElementById("ias-modelo-qual"); q.value = "claude"; q.dispatchEvent(new Event("change")); }');
  await js(nav, 'document.getElementById("ias-ver-modelos").click()');
  await esperar(nav, 'document.querySelectorAll("#ias-modelos option").length === 2');
  assert.equal(await texto(nav, 'ias-modelo-msg'), '2 modelos na sua chave do Claude: toque no campo para escolher. Hoje: claude-opus-5-5.');
  await js(nav, 'document.getElementById("ias-modelo-nome").value = "claude-sonnet-5-5"; document.getElementById("form-ias-modelo").requestSubmit()');
  await esperar(nav, 'document.getElementById("ias-modelo-msg").textContent === "Pronto: o Claude usa claude-sonnet-5-5."');
  assert.equal(await js(nav, `${itemDe('Claude (Anthropic)')}.querySelector("small").textContent`), 'chave guardada ✓ · modelo claude-sonnet-5-5 (escolhido por você)');
  assert.equal(await texto(nav, 'ias-agora'), 'Agora responde: o Claude (Anthropic), modelo claude-sonnet-5-5.');

  // v0.107.0: "Escolher quem responde" abre a mesma janela do chat: aqui, o Ultra fica com outro modelo
  await js(nav, 'document.getElementById("ias-quem").click()');
  await esperar(nav, 'document.getElementById("dlg-quem").open && document.querySelector(".qr-item[data-valor=\'claude:claude-opus-5-5\']")');
  assert.equal(await js(nav, 'document.querySelector(".qr-item[aria-pressed=true]").dataset.valor'), 'claude:claude-sonnet-5-5', 'o do Normal, marcado');
  await js(nav, 'document.getElementById("qr-aba-ultra").click()');
  assert.equal(await js(nav, 'document.querySelector(".qr-ligar").hidden'), true, 'o botão ⚡ é do chat');
  await js(nav, 'document.querySelector(".qr-item[data-valor=\'claude:claude-opus-5-5\']").click()');
  await esperar(nav, 'document.querySelector(".qr-msg").textContent === "Pronto: no Ultra responde Claude Opus 5.5."');
  assert.equal(config.loadConfig().modeloUltra, 'claude:claude-opus-5-5');
  await js(nav, 'document.querySelector(".qr-fechar").click()');
  assert.equal(await texto(nav, 'ias-ultra'), 'Com o ⚡ Ultra ligado: Claude Opus 5.5.');
  config.saveConfig({ modeloUltra: undefined });

  // Voltar ao de antes: o automático de novo
  await js(nav, 'document.getElementById("ias-voltar").click()');
  await esperar(nav, 'document.getElementById("ias-voltar").hidden && /^Agora responde: o modelo local/.test(document.getElementById("ias-agora").textContent)');
  assert.equal(config.loadConfig().provider, 'hybrid');

  // Apagar pergunta antes; depois, ela volta para o catálogo
  await js(nav, `[...${itemDe('Claude (Anthropic)')}.querySelectorAll("button")].find((b) => b.textContent === "Apagar").click()`);
  await esperar(nav, '/^A chave do Claude saiu deste aparelho\\./.test(document.getElementById("ias-msg").textContent)');
  assert.deepEqual(await js(nav, 'window.__confirmacoes'), ['Apagar a chave do Claude deste aparelho? Para cancelar a chave de vez, apague também no site da empresa.']);
  assert.equal(await js(nav, 'document.getElementById("ias-lista").hidden'), true);
  assert.equal(await js(nav, 'document.querySelectorAll("#ias-catalogo li").length'), quantas);
  assert.equal(config.loadConfig().iaChaves, undefined);
  // v0.109.0: a janela "Quem responde" aberta aqui também lê o catálogo público das IAs sem chave
  assert.ok(pedidos.every((u) => u === 'https://api.anthropic.com/v1/models?limit=1000' || /^https:\/\/(?:openrouter\.ai\/api|ai-gateway\.vercel\.sh)\/v1\/models$/.test(u)), pedidos.join('\n'));
  assert.ok(await semChaveNaPagina(nav));
  // no celular (390 px), nada passa da largura da tela
  assert.equal(await js(nav, 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('o chat no navegador (v0.107.0): a janela "Quem responde" escolhe entre todos os modelos, um para o Normal e outro para o Ultra; nunca durante uma resposta; o erro aparece nela; com um aliado de modelo próprio, diz por quê', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const GPT = ['sk', 'proj', parte].join('-');
  const GEMINI = ['AI', 'zaFICTICIA', parte].join('');
  config.saveConfig({ apiKey: GEMINI, iaChaves: { claude: BOA, gpt: GPT }, iaModelos: undefined, provider: undefined, providerAntesDaIa: undefined, hybridCloud: undefined, model: undefined, modeloUltra: undefined });
  require('../src/ultra')._esquecer();
  let segurar = false;
  let soltar = null;
  let soltarMelhora = null;
  // v0.108.1: o "Melhorar o pedido" parado no meio, para a ordem dos avisos ser sempre a mesma no teste
  const melhorarPedido = async () => { if (segurar) await new Promise((r) => { soltarMelhora = r; }); return null; };
  const conversar = async (texto, o) => {
    if (segurar) { o.onText('Começando a resposta, um momento'); await new Promise((r) => { soltar = r; }); }
    return { texto: 'ok', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
  };
  // um aliado com modelo próprio ("revisor") e um sem ("simples")
  const MODELOS = { revisor: 'gemini-3.6-pro', simples: '' };
  const aliados = {
    listar: () => Object.keys(MODELOS).map((nome) => ({ nome, descricao: '' })),
    abrir: (nome) => (nome ? { nome, conversar, sugestoes: null, modelo: MODELOS[nome] } : { nome: null, conversar, sugestoes: null }),
  };
  // as listas de mentira: 12 modelos do Gemini (mais dois que não respondem texto), 4 do Claude, e o GPT fora do ar
  const doGoogle = ['gemini-3.6-pro', 'gemini-3.6-flash', 'gemini-3.6-flash-lite', 'gemini-3.1-pro-preview', 'gemini-3-flash-preview', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'learnlm-2.0-flash-experimental', 'gemini-3.1-flash-image', 'gemini-2.5-flash-preview-tts']
    .map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] }));
  let gptFora = true;
  const fetchIas = async (url) => {
    if (/openrouter\.ai|ai-gateway\.vercel\.sh/.test(String(url))) return new Response('{}', { status: 503 }); // o catálogo público (v0.109.0: tests/webNavegador.test.js)
    if (String(url).startsWith('https://api.anthropic.com/')) return new Response(JSON.stringify({ data: [{ id: 'claude-opus-9', display_name: 'Claude Opus 9' }, { id: 'claude-sonnet-9' }, { id: 'claude-haiku-9' }, { id: 'claude-opus-5-5' }] }), { status: 200 });
    if (gptFora) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ data: [{ id: 'gpt-9' }, { id: 'gpt-9-mini' }, { id: 'gpt-image-9' }] }), { status: 200 });
  };
  const s = site.criarServidorSite({
    conversar, melhorarPedido, aliados, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false,
    fetchIas, lerModelosDoGemini: async () => doGoogle, lerModelosDoOllama: async () => { throw new Error('desligado'); },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/chat'));
  t.after(() => nav.fechar());
  const botao = () => js(nav, `(() => { const b = document.getElementById('btn-quem'); return (document.getElementById('quem-raio').hidden ? '' : '⚡ ') + document.getElementById('quem-nome').textContent + ' | ' + b.getAttribute('aria-label'); })()`);
  const nome = `document.getElementById('quem-nome').textContent`;
  const aberta = `Boolean(document.getElementById('dlg-quem') && document.getElementById('dlg-quem').open)`;
  const item = (valor) => `document.querySelector(${JSON.stringify(`.qr-item[data-valor="${valor}"]`)})`;
  const secoes = () => js(nav, `[...document.querySelectorAll('.qr-secao')].filter((s) => !s.hidden).map((s) => s.querySelector('.qr-ia').textContent + ': ' + [...s.querySelectorAll('.qr-item')].length)`);
  const status = () => texto(nav, 'status');
  const buscar = (v) => js(nav, `{ const c = document.querySelector('.qr-campo'); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input')); }`);
  const tecla = (alvo, key) => js(nav, `${alvo}.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true }))`);
  // como um toque de verdade no Chrome: o botão ganha o foco antes (e é para ele que o foco volta)
  const abrirJanela = async () => { await js(nav, `(() => { const b = document.getElementById('btn-quem'); b.focus(); b.click(); })()`); await esperar(nav, aberta); };
  const fechar = async () => { await js(nav, `document.querySelector('.qr-fechar').click()`); await esperar(nav, `!(${aberta})`); };

  // o botão do topo diz quem responde agora
  await esperar(nav, `!document.getElementById('ia-caixa').hidden && ${nome} === 'Gemini 3.6 Flash'`);
  assert.equal(await botao(), 'Gemini 3.6 Flash | Quem responde: Gemini 3.6 Flash');

  // a janela: o automático, uma seção por IA com chave (só quem responde texto), e as do aparelho; o erro do GPT na seção dele
  assert.match(await js(nav, `(() => { const b = document.getElementById('btn-quem'); b.focus(); b.click(); return document.querySelector('.qr-rolo').textContent; })()`), /^(?!.*Nenhum modelo de resposta).*Lendo a lista…/s, 'antes de a lista chegar, ela está "lendo", nunca vazia');
  await esperar(nav, aberta);
  await esperar(nav, `/^\\d+ modelos para escolher$/.test(document.querySelector('.qr-conta').textContent)`);
  assert.deepEqual(await secoes(), ['Gemini 12 modelos: 12', 'Claude 4 modelos: 5', 'GPT: 0', 'Neste aparelho (sem internet) 2 modelos: 2']);
  assert.equal(await js(nav, `document.querySelector('.qr-conta').textContent`), '18 modelos para escolher');
  assert.match(await js(nav, `document.querySelector('.qr-item').textContent`), /^Automático recomendadohoje: Gemini 3\.6 Flash$/);
  assert.equal(await js(nav, `document.querySelector('.qr-item[aria-pressed=true]').dataset.valor`), '');
  assert.match(await js(nav, `document.querySelector('.qr-secao .qr-erro.qr-nota').textContent`), /^Não deu para ler a lista: .*GPT.*Tentar de novo$/);
  assert.match(await js(nav, `document.querySelector('.qr-rolo').textContent`), /Os modelos do Ollama aparecem aqui quando ele estiver ligado/);
  assert.equal(await js(nav, `${item('gemini-3.1-flash-image')} === null && ${item('gemini-2.5-flash-preview-tts')} === null`), true, 'os de imagem e voz não respondem uma conversa');
  assert.equal(await js(nav, `document.querySelector('.qr').scrollWidth <= document.documentElement.clientWidth`), true);
  // v0.109.0: os de uma empresa aparecem todos, sem "Ver todos"; "Tentar de novo" lê a do GPT, que voltou
  assert.equal(await js(nav, `document.querySelector('.qr-ver') === null`), true);
  gptFora = false;
  await js(nav, `document.querySelector('.qr-erro .qr-acao').click()`);
  await esperar(nav, `Boolean(${item('gpt:gpt-9')})`);
  assert.equal(await js(nav, `${item('gpt:gpt-image-9')} === null`), true);

  // a busca acha por palavras, sem acento, em todas as IAs; setas e Enter funcionam
  await buscar('OPUS');
  assert.equal(await js(nav, `document.querySelector('.qr-conta').textContent`), '2 modelos achados', 'o "de sempre" que já está na lista conta uma vez');
  assert.deepEqual(await secoes(), ['Claude 2 modelos: 3']);
  await buscar('haiku');
  assert.equal(await js(nav, `document.querySelector('.qr-conta').textContent`), '1 modelo achado');
  await buscar('nada disso');
  assert.equal(await js(nav, `document.querySelector('.qr-conta').textContent`), 'Nenhum modelo com esse nome nas suas listas.');
  await buscar('mini');
  await js(nav, `document.querySelector('.qr-campo').focus()`);
  await tecla(`document.querySelector('.qr-campo')`, 'ArrowDown');
  assert.equal(await js(nav, 'document.activeElement.classList.contains("qr-item")'), true);

  // um toque troca quem responde no Normal, fecha a janela e vale para o terminal (é o config)
  await buscar('');
  await js(nav, `${item('claude:claude-opus-9')}.click()`);
  await esperar(nav, `!(${aberta}) && document.getElementById('status').textContent === 'Agora responde: Claude Opus 9.'`);
  assert.equal(await botao(), 'Claude Opus 9 | Quem responde: Claude Opus 9');
  await esperar(nav, 'document.activeElement.id === "btn-quem"'); // o foco volta para o botão
  assert.deepEqual([config.loadConfig().provider, config.loadConfig().iaModelos], ['claude', { claude: 'claude-opus-9' }]);

  // o Ultra: outra escolha, sem mexer no Normal; dá para ligar por ali, e o botão do topo passa a mostrar o dele
  await abrirJanela();
  await tecla(`document.getElementById('qr-aba-normal')`, 'ArrowRight');
  assert.deepEqual(await js(nav, `['normal', 'ultra'].map((m) => document.getElementById('qr-aba-' + m).getAttribute('aria-selected'))`), ['false', 'true']);
  assert.equal(await js(nav, 'document.activeElement.id'), 'qr-aba-ultra');
  await js(nav, `${item('gemini-3.6-pro')}.click()`);
  await esperar(nav, `document.querySelector('.qr-msg').textContent === 'Pronto: no Ultra responde Gemini 3.6 Pro. Para usar, ligue o Ultra aqui em cima.'`);
  assert.equal(config.loadConfig().modeloUltra, 'gemini-3.6-pro');
  assert.equal(await js(nav, nome), 'Claude Opus 9', 'o Ultra está desligado: o topo continua no Normal');
  await js(nav, `document.querySelector('.qr-ligar').click()`);
  assert.equal(await js(nav, `document.querySelector('.qr-ligar').textContent`), 'Ultra ligado: desligar');
  await fechar();
  assert.equal(await botao(), '⚡ Gemini 3.6 Pro | Quem responde no Ultra: Gemini 3.6 Pro');
  assert.equal(await js(nav, `document.getElementById('btn-ultra').getAttribute('aria-pressed')`), 'true');
  // desligar pelo ⚡ volta a mostrar o do Normal
  await js(nav, `document.getElementById('btn-ultra').click()`);
  assert.equal(await js(nav, nome), 'Claude Opus 9');

  // durante uma resposta: o botão fica desativado, e uma troca com a janela já aberta diz para esperar
  await abrirJanela();
  segurar = true;
  // v0.108.1: um pedido de criar passa pelo "Melhorar o pedido"; o "Pensando…" que vem depois dele não apaga um aviso que a
  // pessoa acabou de ver (era a corrida que aparecia às vezes no CI)
  await js(nav, `document.getElementById('texto').value = 'crie um site para a minha padaria'; document.getElementById('form').requestSubmit()`);
  await esperar(nav, 'document.getElementById("status").textContent === "Melhorando o seu pedido…"');
  await js(nav, `{ const s = document.getElementById('sel-aliado'); s.value = 'simples'; s.dispatchEvent(new Event('change')); }`);
  assert.equal(await status(), 'Espere a resposta terminar para trocar.');
  soltarMelhora();
  for (let i = 0; i < 100 && !soltar; i++) await new Promise((r) => setTimeout(r, 30));
  assert.ok(soltar, 'a resposta começou');
  await new Promise((r) => setTimeout(r, 300)); // o tempo de o "Pensando…" chegar à página
  assert.equal(await status(), 'Espere a resposta terminar para trocar.');
  await esperar(nav, `document.getElementById('btn-quem').disabled === true`);
  await js(nav, `${item('gpt:gpt-9')}.click()`);
  await esperar(nav, `document.querySelector('.qr-msg').textContent === 'Espere a resposta terminar para trocar de modelo.'`);
  assert.equal(config.loadConfig().provider, 'claude');
  segurar = false;
  soltar();
  await esperar(nav, `!document.getElementById('app').dataset.ocupado && document.getElementById('btn-quem').disabled === false`);

  // o servidor recusa (a chave do GPT saiu em outro lugar): o motivo aparece na janela, e nada muda
  config.saveConfig({ iaChaves: { claude: BOA } });
  await js(nav, `${item('gpt:gpt-9')}.click()`);
  await esperar(nav, `document.querySelector('.qr-msg').textContent === 'Nada mudou: falta a chave do GPT: guarde a chave primeiro.'`);
  assert.equal(await js(nav, `document.querySelector('.qr-msg').classList.contains('qr-erro')`), true);
  assert.equal(config.loadConfig().provider, 'claude');
  config.saveConfig({ iaChaves: { claude: BOA, gpt: GPT } });
  // o automático de novo
  await js(nav, `document.querySelector('.qr-item[data-valor=""]').click()`);
  await esperar(nav, `!(${aberta}) && ${nome} === 'Gemini 3.6 Flash'`);
  assert.equal(config.loadConfig().provider, 'hybrid');

  // o aliado de modelo próprio: o botão mostra o modelo dele, e a janela diz por que a escolha não vale (sem lista)
  await js(nav, '{ const q = document.getElementById("sel-aliado"); q.value = "revisor"; q.dispatchEvent(new Event("change")); }');
  await esperar(nav, `${nome} === 'o Gemini (gemini-3.6-pro)'`);
  await abrirJanela();
  await esperar(nav, `/^O aliado "revisor" responde com o modelo dele: o Gemini \\(gemini-3\\.6-pro\\)\\./.test(document.querySelector('.qr-explica').textContent)`);
  assert.equal(await js(nav, `document.querySelector('.qr-rolo').hidden && document.querySelector('.qr-campo').hidden`), true);
  await fechar();
  // o aliado sem modelo próprio: a escolha de sempre
  await js(nav, '{ const q = document.getElementById("sel-aliado"); q.value = "simples"; q.dispatchEvent(new Event("change")); }');
  await esperar(nav, `${nome} === 'Gemini 3.6 Flash'`);

  // trocada fora desta aba (o terminal): ao voltar para ela, o botão lê de novo
  config.saveConfig({ provider: 'gpt', providerAntesDaIa: 'hybrid', iaModelos: { gpt: 'gpt-9' } });
  await js(nav, 'document.dispatchEvent(new Event("visibilitychange"))');
  await esperar(nav, `${nome} === 'GPT-9'`);
  assert.equal((await status()).includes(GPT), false);

  // nenhuma chave em lugar nenhum da página, nada passa da largura do celular, nenhum erro
  assert.ok(await semChaveNaPagina(nav));
  assert.equal(await js(nav, `!document.documentElement.outerHTML.includes(${JSON.stringify(GEMINI)})`), true);
  assert.equal(await js(nav, 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
