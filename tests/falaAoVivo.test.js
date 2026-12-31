'use strict';
// v0.107.0: a resposta falada enquanto ela chega. O corte em frases (resposta-nucleo.js criarFrases), a fala (comum.js
// falarAoVivo) e, num Chromium de verdade, o modo voz, o chat ditado e o bichinho: a voz começa na primeira frase pronta,
// com a resposta ainda chegando; uma pergunta na tela cala o que faltava; "Parar" não deixa sobrar fala; e a mensagem que
// não chegou ao servidor volta para a caixa.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-falaaovivo-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const R = require('../src/site/publico/resposta-nucleo');
const site = require('../src/site/servidor');
const { VOZ_FALSA } = require('./vozFalsa');
const { Navegador, acharNavegador } = require('../src/navegador');
const { trabalhado } = require('./trabalho');

const PUBLICO = path.join(__dirname, '..', 'src', 'site', 'publico');
const TOKEN = 'token-de-teste-fala-ao-vivo-1234567890';
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const pular = acharNavegador() ? false : 'sem um navegador nesta máquina';
const fechar = [];
test.afterEach(async () => { while (fechar.length) await fechar.pop()(); });
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// ---------------------------------------------------------------------------
// O corte em frases
// ---------------------------------------------------------------------------
const emFrases = (texto, passo) => {
  const f = R.criarFrases();
  const out = [];
  for (let i = 0; i < texto.length; i += passo) out.push(...f.empurrar(texto.slice(i, i + passo)));
  out.push(...f.fim());
  return out;
};

test('frases: a primeira sai logo, as outras não ficam picadas, e nada se perde em nenhum tamanho de pedaço', () => {
  const t = 'Sim, pode sim. Oi. Leve um casaco, porque à noite esfria bastante. A Dra. Ana chega às 15 h. São R$ 10.50 no total! Certo?\n\nAté mais.';
  for (const passo of [1, 2, 3, 7, 25, 1000]) assert.equal(emFrases(t, passo).join('').replace(/\s+/g, ' ').trim(), t.replace(/\s+/g, ' ').trim(), `pedaços de ${passo}`);
  const f = emFrases(t, 1);
  assert.equal(f[0].trim(), 'Sim, pode sim.', 'a primeira frase curta já é falada');
  assert.ok(f.every((x) => !/Dra\.\s*$/.test(x)), 'a abreviação não termina a frase');
  assert.ok(f.every((x) => !/10\.\s*$/.test(x)), 'nem o ponto de um número');
  assert.equal(f.some((x) => x.trim() === 'Oi.'), false, 'no meio, a frase curtinha vai junto da seguinte');
});

test('frases: código, conta e tabela não saem pela metade; entradas estranhas não quebram nem demoram', () => {
  const codigo = 'Use assim:\n```js\nconst a = 1; console.log(a);\nif (a) { b(); }\n```\nPronto. É só isso.';
  const f = emFrases(codigo, 1);
  assert.ok(f.some((x) => /```js[\s\S]*```/.test(x)), 'o bloco de código vai inteiro (e a fala o pula)');
  assert.ok(f.every((x) => ((x.match(/```/g) || []).length % 2) === 0));
  const conta = 'A fórmula é:\n$$x = \\frac{1}{2}. \\quad y$$\nFim da conta.';
  assert.ok(emFrases(conta, 1).every((x) => ((x.match(/\$\$/g) || []).length % 2) === 0));
  const tabela = 'Veja:\n| a | b |\n|---|---|\n| 1 | 2 |\n\nAcabou a tabela.';
  assert.ok(emFrases(tabela, 1).some((x) => /\| a \| b \|\n\|---\|---\|\n\| 1 \| 2 \|/.test(x)), 'a tabela inteira de uma vez');
  const x = R.criarFrases();
  for (const p of [null, undefined, {}, [], { toString: 1 }, NaN]) assert.deepEqual(x.empurrar(p), []);
  assert.deepEqual(x.fim(), []);
  const antes = trabalhado();
  const longo = R.criarFrases();
  for (let i = 0; i < 4000; i++) longo.empurrar('palavra sem fim ');
  longo.fim();
  assert.ok(trabalhado() - antes < 4000, `um texto sem pontuação não trava (${trabalhado() - antes} ms)`);
});

// ---------------------------------------------------------------------------
// falarAoVivo (comum.js), com uma voz falsa
// ---------------------------------------------------------------------------
function carregarComum() {
  const ditas = [];
  const voz = { canceladas: 0 };
  class Fala {
    constructor(texto) { this.text = texto; this.ouvintes = {}; }
    addEventListener(tipo, fn) { (this.ouvintes[tipo] = this.ouvintes[tipo] || []).push(fn); }
    acabar(tipo = 'end') { for (const fn of this.ouvintes[tipo] || []) fn(); }
  }
  const ctx = {
    SpeechSynthesisUtterance: Fala, URL, TextDecoder, setTimeout, clearTimeout,
    speechSynthesis: { getVoices: () => [], addEventListener() {}, speak: (u) => ditas.push(u), cancel: () => { voz.canceladas++; } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['comum.js', 'markdown-nucleo.js', 'formula-nucleo.js', 'resposta-nucleo.js']) vm.runInContext(fs.readFileSync(path.join(PUBLICO, f), 'utf8'), ctx);
  return { G: ctx.GeminiSite, ditas, voz };
}

test('falarAoVivo: diz cada frase que termina, espera o resto e só termina no fim', () => {
  const { G, ditas } = carregarComum();
  const passos = [];
  const f = G.falarAoVivo({ aoComecar: () => passos.push('começou'), aoEsperar: () => passos.push('espera'), aoTerminar: () => passos.push('terminou') });
  f.empurrar('A resposta é **sim');
  assert.equal(ditas.length, 0);
  f.empurrar(', pode**. E tem');
  assert.deepEqual(ditas.map((u) => u.text), ['A resposta é sim, pode.'], 'a primeira frase, sem as marcas do negrito');
  assert.deepEqual(passos, ['começou']);
  ditas[0].acabar();
  assert.deepEqual(passos, ['começou', 'espera'], 'disse o que tinha: espera o resto');
  ditas[0].acabar('error');
  assert.deepEqual(passos, ['começou', 'espera'], 'o mesmo trecho não conta duas vezes');
  f.empurrar(' mais um detalhe para você saber');
  f.fim('ignorado: já chegou aos pedaços');
  assert.deepEqual(ditas.map((u) => u.text), ['A resposta é sim, pode.', 'E tem mais um detalhe para você saber']);
  assert.deepEqual(passos, ['começou', 'espera', 'começou']);
  ditas[1].acabar();
  assert.deepEqual(passos, ['começou', 'espera', 'começou', 'terminou']);
  f.empurrar('Depois do fim, nada. ');
  f.dizer('Nem isto.');
  assert.equal(ditas.length, 2);
});

test('falarAoVivo: calar esquece o que faltava e segue com o resto; parar é de vez; sem pedaços, lê a resposta inteira', () => {
  const { G, ditas, voz } = carregarComum();
  const fim = [];
  const f = G.falarAoVivo({ aoTerminar: () => fim.push(1) });
  f.empurrar('Vou apagar o arquivo antigo. Antes, uma');
  const canceladas = voz.canceladas;
  f.calar();
  assert.equal(voz.canceladas, canceladas + 1);
  ditas[0].acabar(); // o "end" atrasado da frase cancelada não mexe na conta nova
  f.empurrar('Pronto, apaguei. ');
  assert.equal(ditas.at(-1).text, 'Pronto, apaguei.', 'a metade de antes da pergunta não volta');
  f.fim();
  assert.equal(fim.length, 0, 'ainda falta dizer');
  ditas.at(-1).acabar();
  assert.equal(fim.length, 1);

  const g = G.falarAoVivo({ aoTerminar: () => fim.push(2) });
  g.parar();
  g.empurrar('Nada disto sai. ');
  g.fim('Nem isto.');
  assert.equal(ditas.at(-1).text, 'Pronto, apaguei.');
  assert.deepEqual(fim, [1]);

  const h = G.falarAoVivo({ aoTerminar: () => fim.push(3) });
  h.fim('Veio tudo de uma vez.');
  assert.equal(ditas.at(-1).text, 'Veio tudo de uma vez.');
  ditas.at(-1).acabar();
  assert.deepEqual(fim, [1, 3]);

  const vazio = G.falarAoVivo({ aoTerminar: () => fim.push(4) });
  vazio.fim('');
  assert.deepEqual(fim, [1, 3, 4], 'sem nada a dizer, termina na hora (quem espera não fica preso)');

  const k = G.falarAoVivo();
  const antes = ditas.length;
  k.empurrar(`${'uma frase bem comprida sem ponto nenhum '.repeat(20)}. `);
  assert.ok(ditas.length - antes > 3 && ditas.slice(antes).every((u) => u.text.length <= 200), 'a frase longa vai em pedaços que a voz do aparelho aguenta');
  k.empurrar('```js\nconst a = 1;\n```\n🙂 ');
  k.empurrar('--- \n');
  assert.ok(ditas.slice(antes).every((u) => !/const a|🙂|---/.test(u.text)), 'código, emoji sozinho e linha não são lidos');
});

test('falarAoVivo: sem a voz no navegador, devolve null e a página segue por escrito', () => {
  const ctx = { window: {}, URL, TextDecoder, setTimeout, clearTimeout };
  ctx.window.window = ctx.window;
  vm.runInNewContext(fs.readFileSync(path.join(PUBLICO, 'comum.js'), 'utf8'), ctx);
  assert.equal(ctx.window.GeminiSite.falarAoVivo({}), null);
});

// ---------------------------------------------------------------------------
// Num Chromium de verdade
// ---------------------------------------------------------------------------
// a fala só termina quando o teste manda (__acabar): dá para ver o que já foi dito com a resposta ainda chegando
const VOZ = `${VOZ_FALSA} window.__us = []; speechSynthesis.speak = (u) => { __falas.push(u.text); __us.push(u); }; window.__acabar = () => { for (const u of __us.splice(0)) u.dispatchEvent(new Event('end')); };`;
const chaves = { estado: () => ({ configurada: true, precisa: false, protegida: false }), validar: async () => true, salvar: () => {} };

async function abrir(t, caminho, conversar) {
  const s = site.criarServidorSite({ token: TOKEN, pasta: HOME, chaves, conversar });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  fechar.push(() => new Promise((r) => { s.servidor.closeAllConnections?.(); s.servidor.close(r); }));
  const nav = new Navegador({ executavel: acharNavegador(), permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const js = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text} ${(r.exceptionDetails.exception || {}).description || ''}`);
    return r.result.value;
  };
  const esperar = async (expr, oQue, ms = 15000) => {
    const ate = Date.now() + ms;
    while (Date.now() < ate) { try { if (await js(expr)) return; } catch { /* trocando de página */ } await dormir(50); }
    assert.fail(`não aconteceu: ${oQue || expr} (falas: ${JSON.stringify(await js('window.__falas').catch(() => null))})`);
  };
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: VOZ });
  await nav.abrir(s.endereco(caminho));
  return { s, nav, js, esperar };
}
/** Um agente falso comandado pelo teste: cada pedaço só sai quando o teste libera. */
function agente(pedidos, portoes, roteiro) {
  return async (texto, o) => {
    pedidos.push({ texto, voz: o.voz === true, nivel: o.nivel || '' });
    const inteiro = await roteiro(o, async (n) => { await portoes[n].espera; });
    return { texto: inteiro, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: inteiro }] }] };
  };
}
const portao = () => { const p = {}; p.espera = new Promise((r) => { p.abrir = r; }); return p; };

test('navegador real: no modo voz, a primeira frase é falada com a resposta ainda chegando', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [];
  const portoes = [portao(), portao()];
  const { js, esperar } = await abrir(t, '/', agente(pedidos, portoes, async (o, passar) => {
    o.onText('Hoje faz sol. ');
    await passar(0);
    o.onFerramenta('list_files');
    o.onText('À noite esfria, então leve um casaco. ');
    await passar(1);
    o.onText('Bom passeio!');
    return 'Hoje faz sol. À noite esfria, então leve um casaco. Bom passeio!';
  }));
  await esperar("!!document.getElementById('texto') && !!window.GeminiResposta");
  const falar = (t2) => js(`(() => { document.getElementById('texto').value = ${JSON.stringify(t2)}; document.getElementById('form').requestSubmit(); })()`);
  await falar('como está o tempo?');
  await esperar("window.__falas.join('|') === 'Hoje faz sol.'", 'a primeira frase falada');
  assert.equal(await js("document.getElementById('app').dataset.ocupado"), 'true', 'a resposta ainda está chegando');
  assert.equal(await js("document.getElementById('app').dataset.estado"), 'falando');
  // o que se escreve enquanto ela responde fica na caixa
  await falar('e amanhã?');
  assert.equal(await js("document.getElementById('texto').value"), 'e amanhã?');
  await js('window.__acabar()');
  await esperar("document.getElementById('app').dataset.estado === 'pensando'", 'disse o que tinha: volta a pensar');
  portoes[0].abrir();
  await esperar("window.__falas.length === 2 && window.__falas[1] === 'À noite esfria, então leve um casaco.'", 'a segunda frase');
  portoes[1].abrir();
  await esperar("window.__falas.length === 3 && window.__falas[2] === 'Bom passeio!'", 'o fim da resposta');
  assert.equal(await js("document.getElementById('app').dataset.estado"), 'falando', 'a resposta chegou, mas a voz ainda está no meio');
  await js('window.__acabar()');
  await esperar("document.getElementById('app').dataset.estado === 'ocioso'");
  assert.deepEqual(pedidos, [{ texto: 'como está o tempo?', voz: true, nivel: 'simples' }], 'a IA sabe que a resposta vai ser ouvida');
});

test('navegador real: no modo voz, "Parar" cala na hora, e a mensagem que não chegou volta para a caixa', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [];
  const { s, js, esperar } = await abrir(t, '/', async (texto, o) => {
    pedidos.push(texto);
    o.onText('Era uma vez um reino distante. ');
    await new Promise((r) => { o.signal.addEventListener('abort', r, { once: true }); });
    o.onText('Isto não pode ser falado. ');
    return { texto: '(interrompido)', interrompido: true, historico: o.historico };
  });
  await esperar("!!document.getElementById('texto') && !!window.GeminiResposta");
  const falar = (t2) => js(`(() => { document.getElementById('texto').value = ${JSON.stringify(t2)}; document.getElementById('form').requestSubmit(); })()`);
  await falar('conte uma história');
  await esperar("window.__falas.length === 1");
  const antes = await js('window.__cancelados');
  await js("document.getElementById('btn-mic').click()");
  await esperar("!document.getElementById('app').dataset.ocupado");
  assert.ok(await js('window.__cancelados') > antes, 'a voz parou');
  assert.equal(await js('window.__falas.length'), 1, 'nada mais foi dito');
  assert.equal(await js("document.getElementById('app').dataset.estado"), 'ocioso');
  // o servidor some: o que foi escrito não se perde
  await new Promise((r) => { s.servidor.closeAllConnections(); s.servidor.close(r); });
  await falar('minha pergunta comprida');
  await esperar("document.getElementById('app').dataset.estado === 'erro'");
  assert.equal(await js("document.getElementById('texto').value"), 'minha pergunta comprida');
  assert.equal(await js('window.__falas.length'), 1, 'o erro fica na tela, não é lido');
});

test('navegador real: no chat ditado, a resposta é falada enquanto chega; a pergunta na tela cala; o botão é "Parar de ouvir"', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [];
  const portoes = [portao(), portao()];
  const { ask } = require('../src/ui/prompt');
  const { js, esperar } = await abrir(t, '/chat', agente(pedidos, portoes, async (o, passar) => {
    o.onText('Encontrei dois arquivos antigos. Vou apagar o primeiro');
    await passar(0);
    o.onFerramenta('run_shell'); // como o agente de verdade: a ferramenta aparece antes da pergunta dela
    const sim = /^s/i.test(await ask('Apagar velho.txt? (s/n) '));
    o.onText(sim ? '\n\nPronto, apaguei o arquivo. ' : '\n\nCerto, deixei como estava. ');
    await passar(1);
    o.onText('Quer ver o resto?');
    return 'Pronto, apaguei o arquivo. Quer ver o resto?';
  }));
  await esperar("!document.getElementById('btn-mic').hidden && !!window.GeminiResposta");
  await js("document.getElementById('btn-mic').click()");
  await esperar('window.__reconhecedores.length === 1 || typeof window.__soltarMic === "function"');
  await js('window.__soltarMic && window.__soltarMic()');
  await esperar('window.__reconhecedores.length === 1');
  await js(`(() => { const r = [{ transcript: 'apague os arquivos velhos' }]; r.isFinal = true; const x = window.__reconhecedores[0]; x.onresult({ resultIndex: 0, results: [r] }); x.onend(); })()`);
  await esperar("window.__falas.join('|') === 'Encontrei dois arquivos antigos.'", 'a primeira frase');
  const antes = await js('window.__cancelados'); // antes de abrir o portão: a pergunta pode chegar na mesma hora
  portoes[0].abrir();
  await esperar("!!document.querySelector('.msg-pergunta')", 'o cartão da permissão');
  assert.equal(await js("window.__falas.join('|')"), 'Encontrei dois arquivos antigos.|Vou apagar o primeiro', 'antes da ferramenta, o que faltava da frase');
  assert.ok(await js('window.__cancelados') > antes, 'com a pergunta na tela, a voz para');
  await js("[...document.querySelectorAll('.msg-pergunta button')].find((b) => /Permitir/.test(b.textContent)).click()");
  await esperar("window.__falas.at(-1) === 'Pronto, apaguei o arquivo.'", 'segue depois do sim');
  portoes[1].abrir();
  await esperar("window.__falas.at(-1) === 'Quer ver o resto?'");
  await esperar("[...document.querySelectorAll('.acao-ouvir')].at(-1).textContent === 'Parar de ouvir'", 'ainda falando: o botão para');
  await js('window.__acabar()');
  await esperar("[...document.querySelectorAll('.acao-ouvir')].every((b) => b.textContent === 'Ouvir' && b.getAttribute('aria-pressed') === 'false')", 'terminou: volta a ser "Ouvir"');
  assert.deepEqual(pedidos.map((p) => ({ texto: p.texto, voz: p.voz })), [{ texto: 'apague os arquivos velhos', voz: false }], 'no chat a resposta também é lida na tela: vem completa');
});

test('navegador real: o bichinho ouvido pela voz responde falando enquanto a resposta chega', { skip: pular, timeout: 120000 }, async (t) => {
  const pedidos = [];
  const portoes = [portao()];
  const { js, esperar } = await abrir(t, '/bichinho', agente(pedidos, portoes, async (o, passar) => {
    o.onText('Dormi muito bem hoje! ');
    await passar(0);
    o.onText('E você?');
    return 'Dormi muito bem hoje! E você?';
  }));
  await esperar("!!document.getElementById('chk-falar') && !!window.GeminiResposta");
  // "Falar as respostas" ligado: a pergunta escrita também ganha a voz
  await js("(() => { const c = document.getElementById('chk-falar'); c.checked = true; c.dispatchEvent(new Event('change')); document.getElementById('texto').value = 'dormiu bem?'; document.getElementById('form').requestSubmit(); })()");
  await esperar("window.__falas.join('|') === 'Dormi muito bem hoje!'", 'a primeira frase com a resposta chegando');
  assert.equal(await js("document.getElementById('btn-enviar').textContent"), 'Parar');
  portoes[0].abrir();
  await esperar("window.__falas.at(-1) === 'E você?'");
  await js('window.__acabar()');
  await esperar("document.getElementById('btn-enviar').textContent === 'Enviar'");
  assert.deepEqual(pedidos.map((p) => p.voz), [false], 'escrita: a resposta não precisa ser só para ouvir');
  // desligar no meio cala
  const cancelados = await js('window.__cancelados');
  await js("(() => { document.getElementById('texto').value = 'e agora?'; document.getElementById('form').requestSubmit(); })()");
  await esperar('window.__falas.length > 3');
  await js("(() => { const c = document.getElementById('chk-falar'); c.checked = false; c.dispatchEvent(new Event('change')); })()");
  assert.ok(await js('window.__cancelados') > cancelados);
});
