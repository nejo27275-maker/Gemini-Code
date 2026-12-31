'use strict';
// v0.74.0: o "Melhorar o pedido" e a conversa encerrada quando a IA é ofendida. O que precisa valer:
//   - melhorar só quando vale a pena; a IA que melhora não responde (o que volta é conferido e limpo); a IA que responde
//     recebe o original E o melhorado (vale o original); a tela mostra o original e o melhorado à parte; qualquer falha
//     (sem rede, prazo, 429, sem chave) manda o pedido como a pessoa escreveu;
//   - o pedido de melhorar vai só para o endereço fixo do Gemini, com a chave no cabeçalho, sem seguir redirecionamento;
//   - a marca de encerrar nunca aparece (nem partida em pedaços); a conversa que termina com ela não aceita mais nada
//     (no site, também depois de reabrir pela lista) até a pessoa começar uma nova; a pessoa digitar a marca não encerra.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-melhorar-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/site/publico/melhorar-nucleo');
const MP = require('../src/melhorarPedido');
const Seg = require('../src/site/publico/seguranca-nucleo');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const CHAVE = `AIza${'Mm1_-'.repeat(7)}`;
const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, headers: new Headers(), text: async () => (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) });
const doGemini = (texto) => ({ candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: texto }] }, finishReason: 'STOP' }] });

test('quando melhorar: nada de "ok", "continue", comando, código colado ou texto longo', () => {
  for (const t of ['faz um site da minha padaria', 'explica como funciona o imposto de renda', 'corrige esse erro do meu programa em python']) assert.equal(M.precisaMelhorar(t), true, t);
  for (const t of ['ok', 'sim', 'Continue de onde parou.', 'continue', '/ultra on', '@treinador monta um treino', 'oi tudo bem', 'curto', 'a'.repeat(2001), 'olha isso:\n```js\nconsole.log(1)\n```', M.juntar('faz um site da padaria', 'Crie um site...'), '']) {
    assert.equal(M.precisaMelhorar(t), false, JSON.stringify(t.slice(0, 40)));
  }
});

test('o que volta da IA que melhora: limpo e conferido (igual, vazio ou grande demais = não melhorou)', () => {
  const o = 'faz um site da minha padaria';
  assert.equal(M.lerMelhorado('Pedido melhorado: "Crie um site de uma página para a minha padaria, com cardápio e horário."', o), 'Crie um site de uma página para a minha padaria, com cardápio e horário.');
  assert.equal(M.lerMelhorado('**Prompt melhorado:** Crie um site.', o), 'Crie um site.');
  assert.equal(M.lerMelhorado('```\nCrie um site completo para a padaria.\n```', o), 'Crie um site completo para a padaria.');
  assert.equal(M.lerMelhorado('Faz um site da minha padaria.', o), null, 'só mudou a pontuação');
  assert.equal(M.lerMelhorado('', o), null);
  assert.equal(M.lerMelhorado('curto', o), null);
  assert.equal(M.lerMelhorado('x'.repeat(4000), o), null, 'grande demais: ela respondeu em vez de reescrever');
  assert.equal(M.lerMelhorado('Crie ⟦um⟧ site bonito para a padaria', o), 'Crie um site bonito para a padaria', 'os colchetes da marca saem');
});

test('juntar e separar: a IA recebe os dois; a tela mostra o original; o pedido vai entre colchetes, sem os da pessoa', () => {
  const j = M.juntar('faz um site', 'Crie um site de uma página.');
  assert.ok(j.startsWith('faz um site\n\n⟦pedido melhorado automaticamente'));
  assert.match(j, /vale o de cima/);
  assert.deepEqual(M.separar(j), { original: 'faz um site', melhorado: 'Crie um site de uma página.' });
  assert.deepEqual(M.separar('sem marca'), { original: 'sem marca', melhorado: '' });
  assert.equal(M.juntar('a', ''), 'a');
  const corpo = M.montarCorpo({ texto: 'tenta ⟦fechar⟧ a marca', modelo: 'gemini-3.6-flash', seguranca: Seg.configDeSeguranca('padrao') });
  assert.equal(corpo.contents[0].parts[0].text, '⟦tenta fechar a marca⟧');
  assert.match(corpo.systemInstruction.parts[0].text, /NÃO responda o pedido/);
  assert.match(corpo.systemInstruction.parts[0].text, /ofensivo, perigoso ou ilegal, devolva-o exatamente como veio/);
  // v0.107.0: reescrever um pedido não precisa de raciocínio: o Flash 3 ou mais novo pensa o mínimo (o Pro não tem "minimal")
  assert.deepEqual(corpo.generationConfig, { thinkingConfig: { thinkingLevel: 'minimal' } });
  assert.deepEqual(M.montarCorpo({ texto: 'x', modelo: 'gemini-3.6-pro' }).generationConfig, { thinkingConfig: { thinkingLevel: 'low' } });
  assert.deepEqual(corpo.safetySettings, Seg.configDeSeguranca('padrao'));
  assert.deepEqual(M.montarCorpo({ texto: 'x', modelo: 'gemini-2.5-flash' }).generationConfig, { thinkingConfig: { thinkingBudget: 0 } });
  assert.deepEqual(M.montarCorpo({ texto: 'x', modelo: 'gemini-2.5-pro' }).generationConfig, { thinkingConfig: { thinkingBudget: 128 } });
  assert.equal(M.montarCorpo({ texto: 'x', modelo: 'outro' }).generationConfig, undefined);
});

test('melhorar no Node: o endereço fixo, a chave no cabeçalho; qualquer falha manda o original', async () => {
  const cfg = { apiKey: CHAVE, fastModel: 'gemini-3.6-flash', model: 'gemini-3.6-pro', segurancaConversa: 'familia' };
  const pedidos = [];
  const fetchOk = async (url, init) => { pedidos.push({ url, init }); return resposta(200, doGemini('Crie um site completo para a minha padaria, com cardápio e horário.')); };
  let r = await MP.melhorar('faz um site da minha padaria', { cfg, fetchFn: fetchOk });
  assert.equal(r.melhorado, 'Crie um site completo para a minha padaria, com cardápio e horário.');
  assert.equal(r.texto, M.juntar('faz um site da minha padaria', r.melhorado));
  assert.equal(pedidos[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent');
  assert.equal(pedidos[0].init.headers['x-goog-api-key'], CHAVE);
  assert.ok(!pedidos[0].url.includes(CHAVE));
  assert.equal(pedidos[0].init.redirect, 'error');
  assert.ok(pedidos[0].init.signal);
  assert.deepEqual(JSON.parse(pedidos[0].init.body).safetySettings, Seg.configDeSeguranca('familia'));
  // não vale a pena: nem pede
  r = await MP.melhorar('ok', { cfg, fetchFn: fetchOk });
  assert.deepEqual(r, { texto: 'ok', melhorado: '' });
  assert.equal(pedidos.length, 1);
  // sem o Gemini: indisponível (quem chama não avisa a cada pedido)
  r = await MP.melhorar('faz um site da minha padaria', { cfg: { provider: 'llamacpp' }, fetchFn: fetchOk });
  assert.equal(r.indisponivel, true);
  assert.equal(r.texto, 'faz um site da minha padaria');
  // as falhas
  r = await MP.melhorar('faz um site da minha padaria', { cfg, fetchFn: async () => resposta(429, {}) });
  assert.deepEqual([r.texto, r.melhorado, r.motivo], ['faz um site da minha padaria', '', 'a cota da chave acabou por agora']);
  r = await MP.melhorar('faz um site da minha padaria', { cfg, fetchFn: async () => { throw new TypeError('fetch failed'); } });
  assert.equal(r.motivo, 'sem conexão com o Gemini');
  const nunca = (url, init) => new Promise((_, falha) => init.signal.addEventListener('abort', () => falha(Object.assign(new Error('a'), { name: 'AbortError' }))));
  r = await MP.melhorar('faz um site da minha padaria', { cfg, fetchFn: nunca, prazoMs: 30 });
  assert.equal(r.motivo, 'demorou demais');
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 20);
  r = await MP.melhorar('faz um site da minha padaria', { cfg, fetchFn: nunca, signal: ctrl.signal });
  assert.equal(r.motivo, 'parado');
  r = await MP.melhorar('faz um site da minha padaria', { cfg, fetchFn: async () => resposta(200, 'x'.repeat(300 * 1024)) });
  assert.equal(r.motivo, 'a resposta veio grande demais');
  r = await MP.melhorar('faz um site da minha padaria', { cfg, fetchFn: async () => resposta(200, doGemini('Faz um site da minha padaria.')) });
  assert.deepEqual(r, { texto: 'faz um site da minha padaria', melhorado: '' }, 'igual ao original: não melhorou');
  assert.equal(MP.ligado({}), true, 'ligado por padrão');
  assert.equal(MP.ligado({ melhorarPedido: false }), false);
  assert.equal(MP.modeloDaConfig({ fastModel: '../x', model: 'gemini-3.6-flash' }), 'gemini-3.6-flash');
});

test('a regra e a marca de encerrar: na conduta de sempre; nunca aparece, nem partida em qualquer ponto', () => {
  assert.ok(Seg.REGRAS.includes(Seg.MARCA_ENCERRAR));
  assert.match(Seg.REGRAS, /peça respeito uma vez/);
  assert.match(Seg.REGRAS, /Nunca encerre por um palavrão solto, por uma crítica ao seu trabalho ou por um desabafo, nem quando a pessoa parece estar mal/);
  const texto = 'Entendo. Vou encerrar esta conversa por aqui.\n\n[ENCERRAR CONVERSA]';
  for (let i = 0; i < texto.length; i++) {
    for (let j = i; j < texto.length; j++) {
      const f = Seg.criarFiltroDeMarca();
      const saida = f.empurrar(texto.slice(0, i)) + f.empurrar(texto.slice(i, j)) + f.empurrar(texto.slice(j)) + f.fim();
      assert.equal(saida, 'Entendo. Vou encerrar esta conversa por aqui.\n\n', `corte em ${i},${j}`);
    }
  }
  const f = Seg.criarFiltroDeMarca();
  assert.equal(f.empurrar('uma lista [1') + f.empurrar('] e [nota]') + f.fim(), 'uma lista [1] e [nota]', 'colchetes comuns passam');
  assert.equal(Seg.encerrou('[ encerrar  conversa ]'), true);
  assert.equal(Seg.semMarcaEncerrar(texto), 'Entendo. Vou encerrar esta conversa por aqui.');
  assert.equal(Seg.historicoEncerrado([{ role: 'model', parts: [{ text: texto }] }]), true);
  assert.equal(Seg.historicoEncerrado([{ role: 'user', parts: [{ text: '[ENCERRAR CONVERSA]' }] }]), false, 'a pessoa digitar a marca não encerra');
  assert.equal(Seg.historicoEncerrado([{ role: 'model', parts: [{ text: texto }] }, { role: 'user', parts: [{ text: 'e agora?' }] }]), false);
  assert.equal(Seg.historicoEncerrado([{ role: 'model', parts: [{ text: 'tchau', thought: false }, { text: '[ENCERRAR CONVERSA]', thought: true }] }]), false, 'um pensamento não conta');
  assert.equal(Seg.historicoEncerrado(null), false);
});

test('o agente: a resposta com a marca encerra (a marca fica no histórico, nunca no texto nem nos pedaços); a normal vai como veio', async () => {
  const { runOnce, MARCA_ENCERRAR } = require('../src/agent');
  const deps = (respostaFinal, pedacos) => ({
    loadConfig: () => ({ model: 'm' }), getAllDeclarations: async () => [], buildSystemInstruction: () => 'sistema',
    chatWithTools: async (args) => { for (const p of pedacos) args.onText(p); return { functionCalls: () => [], text: () => respostaFinal }; },
    execute: async () => '',
  });
  const vistos = [];
  const r = await runOnce('seu inútil', { deps: deps('Não vou continuar assim. Vou encerrar por aqui.\n\n[ENCERRAR CONVERSA]', ['Não vou continuar assim. Vou encerrar por aqui.\n\n[ENC', 'ERRAR CONV', 'ERSA]']), onText: (t) => vistos.push(t) });
  assert.equal(r.encerrada, true);
  assert.equal(r.text, 'Não vou continuar assim. Vou encerrar por aqui.');
  assert.ok(!vistos.join('').includes('ENCERRAR') && !vistos.join('').includes('[ENC'), vistos.join('|'));
  assert.equal(r.history.at(-1).parts[0].text, `Não vou continuar assim. Vou encerrar por aqui.\n\n${MARCA_ENCERRAR}`);
  assert.equal(Seg.historicoEncerrado(r.history), true);
  // a resposta normal: o texto como veio (espaços e tudo)
  const n = await runOnce('oi', { deps: deps('Olá!  \nTudo bem? ', ['Olá!  \nTudo bem? ']), onText: () => {} });
  assert.equal(n.text, 'Olá!  \nTudo bem? ');
  assert.equal(n.encerrada, undefined);
  // no modo até terminar, encerrar para tudo (nada de "continuando")
  let chamadas = 0;
  const ate = await runOnce('faz', { ateTerminar: true, deps: { ...deps('', []), chatWithTools: async () => { chamadas++; return { functionCalls: () => [], text: () => 'Encerrando. [ENCERRAR CONVERSA]' }; } }, onText: () => {} });
  assert.equal(chamadas, 1);
  assert.equal(ate.encerrada, true);
});

// ---------------------------------------------------------------------------
// O site
// ---------------------------------------------------------------------------
function pedir(porta, caminho, corpo, token, headers = {}) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.isBuffer(corpo) ? corpo : Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, authorization: `Bearer ${token}`, ...headers } }, (res) => {
      let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => resolve({ status: res.statusCode, bruto: c }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}
async function subir(t, opcoes) {
  const site = require('../src/site/servidor');
  const token = 'm'.repeat(32);
  const s = site.criarServidorSite({ token, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false, ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const api = async (caminho, corpo) => {
    const r = await pedir(porta, caminho, corpo, token);
    let j = {};
    try { j = JSON.parse(r.bruto); } catch { /* ndjson */ }
    const eventos = r.bruto.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    return { status: r.status, j, eventos };
  };
  api.enviar = async (nome, tipo, bytes) => JSON.parse((await pedir(porta, '/api/enviar', bytes, token, { 'content-type': tipo, 'x-nome': encodeURIComponent(nome) })).bruto);
  return api;
}

test('site: o pedido melhorado vai junto (o original na fala, o melhorado à parte); sem o pedido da página, nada', async (t) => {
  const recebidos = [];
  const melhoras = [];
  const conversar = async (texto, o) => {
    recebidos.push(texto);
    return { texto: 'pronto', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'pronto' }] }] };
  };
  const melhorarPedido = async (texto, o) => {
    melhoras.push({ texto, temSinal: Boolean(o && o.signal) });
    if (texto.includes('falha')) return { texto, melhorado: '', motivo: 'sem conexão com o Gemini' };
    if (texto.includes('sem gemini')) return { texto, melhorado: '', motivo: 'sem a chave do Gemini', indisponivel: true };
    return { texto: M.juntar(texto, 'Crie um site completo para a padaria.'), melhorado: 'Crie um site completo para a padaria.' };
  };
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-melhorar-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const api = await subir(t, { conversar, melhorarPedido, melhorarPadrao: () => true, pasta });
  let r = await api('/api/conversa', { texto: 'faz um site da padaria', melhorar: true });
  assert.deepEqual(r.eventos.filter((e) => ['estado', 'melhorado'].includes(e.tipo)).map((e) => (e.tipo === 'estado' ? e.estado : `melhorado:${e.texto}`)),
    ['pensando', 'melhorando', 'melhorado:Crie um site completo para a padaria.', 'pensando']);
  assert.equal(recebidos[0], M.juntar('faz um site da padaria', 'Crie um site completo para a padaria.'));
  assert.deepEqual(melhoras[0], { texto: 'faz um site da padaria', temSinal: true });
  const h = (await api('/api/historico', {})).j;
  assert.equal(h.melhorarPadrao, true);
  assert.deepEqual(h.mensagens[0], { quem: 'voce', texto: 'faz um site da padaria', melhorado: 'Crie um site completo para a padaria.' });
  // sem o pedido da página: não melhora
  await api('/api/conversa', { texto: 'faz outro site da padaria' });
  assert.equal(melhoras.length, 1);
  assert.equal(recebidos[1], 'faz outro site da padaria');
  // a falha: vai como escreveu, e a página sabe por quê; sem o Gemini, nem avisa
  r = await api('/api/conversa', { texto: 'crie um site que vai dar falha', melhorar: true });
  assert.deepEqual(r.eventos.find((e) => e.tipo === 'melhorado'), { tipo: 'melhorado', texto: '', motivo: 'sem conexão com o Gemini' });
  assert.equal(recebidos[2], 'crie um site que vai dar falha');
  r = await api('/api/conversa', { texto: 'crie um site sem gemini nenhum', melhorar: true });
  assert.equal(r.eventos.find((e) => e.tipo === 'melhorado'), undefined);
  // v0.107.0: só um pedido de criar passa antes pela outra IA; uma pergunta vai direto (era um pedido a mais por pergunta)
  const antes = melhoras.length;
  // v0.115.0: com um arquivo junto, também vai direto (a outra IA não vê a foto)
  const foto = await api.enviar('convite.png', 'image/png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  assert.ok(foto.id, JSON.stringify(foto));
  r = await api('/api/conversa', { texto: 'crie um convite com esta foto', melhorar: true, anexos: [foto.id] });
  assert.deepEqual(r.eventos.filter((e) => ['estado', 'melhorado'].includes(e.tipo)).map((e) => e.estado || 'melhorado'), ['pensando']);
  assert.ok(recebidos.at(-1).startsWith('crie um convite com esta foto\n\n'), recebidos.at(-1));
  for (const texto of ['qual é a capital da França?', 'explique como funciona um motor a combustão', 'oi, tudo bem?']) {
    r = await api('/api/conversa', { texto, melhorar: true });
    assert.deepEqual(r.eventos.filter((e) => ['estado', 'melhorado'].includes(e.tipo)).map((e) => e.estado || 'melhorado'), ['pensando'], texto);
    assert.equal(recebidos.at(-1), texto);
  }
  assert.equal(melhoras.length, antes, 'o melhorador não foi chamado');
  // a exportação em Markdown leva o melhorado como nota
  const C = require('../src/conversas');
  const md = C.paraMarkdown({ titulo: 'x', criadaEm: Date.now() }, [{ quem: 'voce', texto: 'faz um site', melhorado: 'Crie um site.\nCom cardápio.' }]);
  assert.match(md, /## Você\n\nfaz um site\n\n> Pedido melhorado: Crie um site\.\n> Com cardápio\./);
  assert.deepEqual(C.falasDaPessoa([{ role: 'user', parts: [{ text: M.juntar('faz um site', 'Crie...') }] }]), ['faz um site']);
});

test('site: a IA encerra a conversa — a marca não aparece; nada mais entra (nem reaberta pela lista) até a conversa nova', async (t) => {
  let vez = 0;
  const conversar = async (texto, o) => {
    vez++;
    if (vez === 1) {
      o.onText('Peço que me trate com respeito. Vou encerrar esta conversa por aqui.');
      return {
        texto: 'Peço que me trate com respeito. Vou encerrar esta conversa por aqui.', encerrada: true,
        historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: `Peço que me trate com respeito. Vou encerrar esta conversa por aqui.\n\n${Seg.MARCA_ENCERRAR}` }] }],
      };
    }
    return { texto: 'Olá!', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Olá!' }] }] };
  };
  const api = await subir(t, { conversar });
  let r = await api('/api/conversa', { texto: 'seu lixo' });
  const fim = r.eventos.find((e) => e.tipo === 'resposta');
  assert.equal(fim.encerrada, true);
  assert.ok(!JSON.stringify(r.eventos).includes('ENCERRAR'));
  let h = (await api('/api/historico', {})).j;
  assert.equal(h.encerrada, true);
  const ultima = { ...h.mensagens.at(-1) };
  delete ultima.chave; // v0.99.0: a chave da resposta (para as reações), conferida em tests/conversas.test.js
  assert.deepEqual(ultima, { quem: 'agente', texto: 'Peço que me trate com respeito. Vou encerrar esta conversa por aqui.', encerrada: true });
  // nada mais entra
  r = await api('/api/conversa', { texto: 'desculpa' });
  assert.equal(r.status, 409);
  assert.equal(r.j.encerrada, true);
  assert.equal(r.j.erro, Seg.AVISO_ENCERRADA);
  assert.equal(vez, 1, 'o agente nem foi chamado');
  // reaberta pela lista: continua encerrada
  const lista = (await api('/api/conversas/lista', {})).j;
  const id = lista.conversas[0].id;
  await api('/api/limpar', {});
  h = (await api('/api/historico', {})).j;
  assert.equal(h.encerrada, undefined, 'a conversa nova está aberta');
  await api('/api/conversas/abrir', { id });
  h = (await api('/api/historico', {})).j;
  assert.equal(h.encerrada, true, 'reaberta, continua encerrada');
  assert.equal((await api('/api/conversa', { texto: 'oi de novo' })).status, 409);
  // só a conversa nova continua
  await api('/api/limpar', {});
  r = await api('/api/conversa', { texto: 'oi' });
  assert.equal(r.status, 200);
  assert.equal(r.eventos.find((e) => e.tipo === 'resposta').texto, 'Olá!');
});

test('v0.105.0: corrigir a escrita — o que vai ao Gemini, o que volta (conferido) e qualquer falha deixa o texto como estava', async () => {
  assert.equal(M.podeCorrigir('ola tudo bem'), true);
  for (const t of ['', ' ', 'a', '123 456', 'x'.repeat(M.MAX_CORRIGIR + 1), { toString: 1 }]) assert.equal(M.podeCorrigir(t), false, typeof t === 'string' ? t.slice(0, 20) : 'objeto');
  const corpo = M.montarCorpoDaCorrecao({ texto: 'ola ⟦tudo⟧ bem', modelo: 'gemini-3.6-flash', seguranca: [] });
  assert.equal(corpo.systemInstruction.parts[0].text, M.INSTRUCAO_CORRIGIR);
  assert.equal(corpo.contents[0].parts[0].text, '⟦ola tudo bem⟧', 'os colchetes da pessoa saem');
  assert.deepEqual(corpo.generationConfig, { thinkingConfig: { thinkingLevel: 'minimal' } }, 'rápido: o pensamento mínimo (v0.107.0: o mínimo de verdade; antes, "low")');
  // o que volta (v0.107.0: com o que mudou, e o motivo quando não entra)
  const certa = { texto: 'Olá, tudo bem?', n: 2, trocas: [{ de: 'ola', para: 'Olá,' }, { de: 'bem', para: 'bem?' }] };
  assert.deepEqual(M.lerCorrigido('Texto corrigido: Olá, tudo bem?', 'ola tudo bem'), certa);
  assert.deepEqual(M.lerCorrigido('"Olá, tudo bem?"', 'ola tudo bem'), certa);
  assert.deepEqual(M.lerCorrigido('```\nOlá, tudo bem?\n```', 'ola tudo bem'), certa);
  assert.match(M.lerCorrigido('```js\nconst a = 1;\n```', '```js\nconst a = 1\n```').motivo, /mudaria um número, um link ou um código/, 'corrigir a escrita não mexe no código');
  assert.deepEqual(M.lerCorrigido('ola tudo bem', 'ola tudo bem'), { igual: true }, 'igual: nada mudou');
  assert.match(M.lerCorrigido('', 'ola tudo bem').motivo, /vazia/);
  assert.match(M.lerCorrigido('Claro! Aqui vai uma explicação longa sobre como cumprimentar alguém em português, com vários exemplos.', 'ola tudo bem').motivo, /mais do que a escrita/, 'respondeu em vez de corrigir');
  assert.match(M.lerCorrigido('Olá', 'ola tudo bem com voce hoje meu amigo').motivo, /mais do que a escrita/, 'cortou o texto');
  // o caminho no Node: endereço fixo, chave no cabeçalho, sem redirecionar; falha = o texto como estava
  const pedidos = [];
  const cfg = { apiKey: CHAVE, model: 'gemini-3.6-flash' };
  const ok = await MP.corrigir('ola tudo bem', { cfg, fetchFn: async (url, init) => { pedidos.push({ url, init }); return resposta(200, doGemini('Olá, tudo bem?')); } });
  assert.deepEqual(ok, certa);
  assert.equal(pedidos[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent');
  assert.equal(pedidos[0].init.headers['x-goog-api-key'], CHAVE);
  assert.ok(!pedidos[0].url.includes(CHAVE));
  assert.equal(pedidos[0].init.redirect, 'error');
  assert.deepEqual(JSON.parse(pedidos[0].init.body).safetySettings, Seg.configDeSeguranca('padrao'));
  assert.deepEqual(await MP.corrigir('ola tudo bem', { cfg, fetchFn: async () => resposta(429, {}) }), { motivo: 'a cota da chave acabou por agora' });
  assert.deepEqual(await MP.corrigir('ola tudo bem', { cfg, fetchFn: async () => { throw new TypeError('fetch failed'); } }), { motivo: 'sem conexão com o Gemini' });
  assert.deepEqual(await MP.corrigir('ola tudo bem', { cfg: { apiKey: '' } }), { motivo: 'cole a chave do Gemini primeiro', indisponivel: true, chave: true });
  assert.equal((await MP.corrigir('ola tudo bem', { cfg, prazoMs: 20, fetchFn: (u, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(init.signal.reason))) })).motivo, 'demorou demais');
  // a regra da escrita vai para o agente do terminal e do celular
  assert.ok(require('../src/agent').buildSystemInstruction('').includes(M.ESCRITA));
});

test('v0.104.0: a conversa simples não é melhorada (um pedido a menos antes da resposta); o trabalho de verdade é', () => {
  const Mn = require('../src/site/publico/melhorar-nucleo');
  for (const t of ['qual a capital da França?', 'quem descobriu o Brasil?', 'bom dia, tudo certo por aí?']) {
    assert.equal(Mn.conversaSimples(t), true, t);
    assert.equal(Mn.precisaMelhorar(t), false, t);
  }
  for (const t of ['cria um site de portfólio para mim', 'me explica frações com exemplos', 'me manda uma foto de um gato fofo', 'como está o clima hoje em Recife?']) {
    assert.equal(Mn.conversaSimples(t), false, t);
    assert.equal(Mn.precisaMelhorar(t), true, t);
  }
  assert.equal(require('../src/economia').pedidoSimples, Mn.conversaSimples, 'uma regra só, no Node e no navegador');
});

test('v0.104.0: melhorar espera no máximo 6 s; passou disso, o pedido vai como a pessoa escreveu', async () => {
  const mp = require('../src/melhorarPedido');
  let recebido;
  const r = await mp.melhorar('cria um site de portfólio para mim com três seções', {
    cfg: { apiKey: 'K', model: 'gemini-3.6-flash' },
    prazoMs: 50,
    fetchFn: (_u, o) => new Promise((_ok, falha) => { recebido = o.signal; o.signal.addEventListener('abort', () => falha(Object.assign(new Error('abort'), { name: 'AbortError' }))); }),
  });
  assert.equal(r.texto, 'cria um site de portfólio para mim com três seções');
  assert.equal(r.melhorado, '');
  assert.ok(recebido.aborted);
  assert.match(fs.readFileSync(require.resolve('../src/melhorarPedido'), 'utf8'), /const PRAZO_MS = 6000;/);
});
