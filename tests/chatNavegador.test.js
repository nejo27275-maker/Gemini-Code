'use strict';
// v0.115.0: o acabamento do chat num navegador de verdade (a versão web, com o Gemini de mentira de webDeMentira.js). As fotos
// eu olhei; aqui fica o que cada peça FAZ e mede:
//   - a resposta: as bolinhas das listas, o primeiro título na altura da pergunta, e as fontes em etiquetas numeradas;
//   - a foto que a IA fez: tocar nela abre em tela cheia, e os botões do cartão cabem numa linha só;
//   - a caixa de escrever: um texto de várias linhas usa a largura toda, na ordem do teclado, e volta quando ele sai;
//   - o que chegou de outro app toma o lugar das ideias do começo, e elas voltam quando ele é tirado.
const D = require('./webDeMentira'); // antes de tudo: ele cria a pasta pessoal do teste
const test = require('node:test');
const assert = require('node:assert/strict');
const { pular, PRONTO, abrir, servir, ir, js, esperar, guardarChave, fila } = D;
const A = require('./auditoriaPagina');

/* global document, getComputedStyle */
const naPagina = (nav, f, ...args) => js(nav, `(${f.toString()})(${args.map((a) => JSON.stringify(a)).join(', ')})`);
/** O chat da versão web, com a chave guardada, no celular ou no computador. */
async function chat(t, { largura = 390, altura = 844, celular = true } = {}) {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`, { largura, altura, celular });
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  await guardarChave(nav, base);
  await ir(nav, `${base}/chat`);
  return { nav, base, ses: A.criarSessao(nav) };
}
async function perguntar(nav, texto) {
  const antes = await js(nav, 'document.querySelectorAll(".msg-agente .acoes-msg:not([hidden])").length');
  await js(nav, `document.getElementById("texto").value = ${JSON.stringify(texto)}; document.getElementById("form").requestSubmit()`);
  await esperar(nav, `${PRONTO} && document.querySelectorAll(".msg-agente .acoes-msg:not([hidden])").length > ${antes}`, 30000);
}
const TEMAS = [[A.TELAS.pequeno, 'light'], [A.TELAS.pequeno, 'dark'], [A.TELAS.celular, 'light'], [A.TELAS.celular, 'dark']];

/** As marcas de cada nível de lista, e onde a primeira linha da resposta começa em relação ao avatar. */
function daResposta() {
  const alvo = [...document.querySelectorAll('.msg-agente')].at(-1);
  const marca = (sel) => { const l = alvo.querySelector(sel); return l ? getComputedStyle(l).listStyleType : null; };
  const primeiro = alvo.querySelector('.md > :first-child, .conteudo > :first-child') || alvo.querySelector('.md-titulo');
  return {
    niveis: [marca('ul.md-l1'), marca('ul.md-l2'), marca('ul.md-l3')], numeros: marca('ol'),
    dentroDeOutraLista: Boolean(alvo.closest('ol, ul')), margem: getComputedStyle(primeiro).marginTop, qual: primeiro.className,
  };
}
/** As fontes: o número, o texto e se cabem na tela. */
function dasFontes() {
  const c = document.querySelector('.fontes');
  const itens = [...c.querySelectorAll(':scope ol a, :scope ol span')]; // (as mensagens também são um <ol>)
  return {
    numeros: itens.map((x) => x.dataset.numero), textos: itens.map((x) => x.textContent), links: itens.filter((x) => x.href).map((x) => [x.target, x.rel]),
    buscas: [...c.querySelectorAll('.fontes-pesquisas a')].map((a) => a.textContent),
    fora: [...c.querySelectorAll('a, span')].filter((x) => x.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).length,
    baixos: itens.filter((x) => x.href && x.getBoundingClientRect().height < 24).length,
  };
}

test('a resposta: a lista tem a marca de cada nível, o primeiro título fica na altura da pergunta, e as fontes são etiquetas numeradas', { skip: pular, timeout: 120000 }, async (t) => {
  const { nav, ses } = await chat(t);
  const TEXTO = '## O dólar hoje\n\n- Compra: R$ 5,20\n  - no turismo\n    - em espécie\n- Venda: R$ 5,21\n\n1. Confira a hora\n2. Compare duas fontes';
  await fila(nav, { sse: [TEXTO], ground: { webSearchQueries: ['cotação do dólar hoje', 'dólar comercial venda'], groundingChunks: [
    { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/a', title: 'bcb.gov.br' } },
    { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/b', title: 'um-site-com-um-nome-comprido-que-nao-acaba-mais-nunca.com.br' } },
    { web: { uri: 'javascript:alert(1)', title: 'ruim.com' } }] } });
  await perguntar(nav, 'Quanto está o dólar hoje?');
  const r = await naPagina(nav, daResposta);
  assert.deepEqual(r.niveis, ['disc', 'circle', 'square'], 'as mensagens já são uma lista: sem isto, toda bolinha saía vazia');
  assert.equal(r.numeros, 'decimal');
  assert.equal(r.dentroDeOutraLista, true, 'a prova só vale se a conversa ainda for uma lista');
  assert.equal(r.margem, '0px', `o primeiro bloco (${r.qual}) começa junto da pergunta`);
  await esperar(nav, 'document.querySelector(".fontes ol a")');
  const f = await naPagina(nav, dasFontes);
  assert.deepEqual(f.numeros, f.numeros.map((_, i) => String(i + 1)), 'numeradas em ordem');
  assert.deepEqual(f.textos, ['bcb.gov.br', 'um-site-com-um-nome-comprido-que-nao-acaba-mais-nunca.com.br'], 'um endereço que não é de site não entra');
  assert.ok(f.links.every(([alvo, rel]) => alvo === '_blank' && /noopener/.test(rel)));
  assert.deepEqual(f.buscas, ['cotação do dólar hoje', 'dólar comercial venda']);
  nav.tirarErros(); // o câmbio do Banco Central está "fora do ar" nesta prova
  assert.deepEqual(await ses.emTodas(TEMAS, async () => {
    const g = await naPagina(nav, dasFontes);
    return [...(g.fora ? [`${g.fora} fontes passam da tela`] : []), ...(g.baixos ? [`${g.baixos} fontes baixas demais para o dedo`] : [])];
  }), []);
});

/** O cartão da foto: os botões, e se ficam numa linha só. */
function doCartao() {
  const f = document.querySelector('.msg-agente figure.midia-imagem');
  const botoes = [...f.querySelectorAll('.midia-acoes > *')];
  return {
    nomes: botoes.map((b) => b.textContent.trim()), linhas: new Set(botoes.map((b) => Math.round(b.getBoundingClientRect().top))).size,
    fora: botoes.filter((b) => b.getBoundingClientRect().right > f.getBoundingClientRect().right + 0.5).length,
    cortados: botoes.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent),
  };
}
test('a foto que a IA fez: tocar nela (ou o Enter no botão) abre em tela cheia, e os três botões cabem numa linha', { skip: pular, timeout: 120000 }, async (t) => {
  const { nav, ses, base } = await chat(t);
  // um navegador que compartilha arquivos (o do celular): são três botões
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: 'Object.defineProperty(navigator, "canShare", { configurable: true, value: (d) => Boolean(d) }); Object.defineProperty(navigator, "share", { configurable: true, value: async () => {} });' });
  await ir(nav, `${base}/chat?de-novo`);
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'criar_imagem', args: { descricao: 'um farol' }, id: 'i1' } }] }] }, { sse: ['Pronto.'] });
  await js(nav, 'document.getElementById("texto").value = "cria uma imagem de um farol"; document.getElementById("form").requestSubmit()');
  await esperar(nav, 'document.querySelector(".msg-pergunta .cartao-botoes")', 30000);
  await js(nav, 'document.querySelector(".msg-pergunta .cartao-botoes button").click()');
  await esperar(nav, `${PRONTO} && document.querySelector(".msg-agente figure.midia-imagem .midia-baixar")`, 60000);
  const achados = await ses.emTodas(TEMAS, async () => {
    const c = await naPagina(nav, doCartao);
    return [...(c.linhas === 1 ? [] : [`os botões em ${c.linhas} linhas`]), ...(c.fora ? ['botão fora do cartão'] : []), ...c.cortados.map((x) => `botão cortado: ${x}`),
      ...(JSON.stringify(c.nomes) === JSON.stringify(['Tela cheia', 'Compartilhar', 'Baixar']) ? [] : [`os botões: ${c.nomes}`])];
  });
  assert.deepEqual(achados, []);
  // um toque de verdade na própria foto; o Esc fecha. No teclado, o botão "Tela cheia" faz o mesmo
  const p = await js(nav, '(() => { const i = document.querySelector(".msg-agente .midia-amplia"); i.scrollIntoView({ block: "center" }); const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()');
  for (const type of ['mousePressed', 'mouseReleased']) await nav.enviar('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 });
  await esperar(nav, 'document.querySelector(".cheia img.cheia-conteudo")');
  assert.equal(await js(nav, 'document.querySelector(".cheia-conteudo").src === document.querySelector(".msg-agente figure.midia-imagem img").src'), true, 'a mesma cópia que o cartão já tem: nenhum pedido novo');
  await ses.tecla('Escape', 'Escape', 27);
  await esperar(nav, '!document.querySelector(".cheia")');
  await js(nav, 'document.querySelector(".msg-agente .midia-cheia").focus()');
  await ses.tecla('Enter', 'Enter', 13, { text: '\r' });
  await esperar(nav, 'document.querySelector(".cheia img.cheia-conteudo")');
  await ses.tecla('Escape', 'Escape', 27);
  await esperar(nav, '!document.querySelector(".cheia")');
});

/** A caixa de escrever: quanto da largura é do texto, e a ordem dos controles (a do teclado e a que se lê na tela). */
function daCaixa() {
  const caixa = document.getElementById('form');
  const campo = document.getElementById('texto');
  const c = caixa.getBoundingClientRect();
  const alvos = [...caixa.querySelectorAll('button, label, textarea, input:not([type=file])')].filter((x) => x.checkVisibility({ visibilityProperty: true }) && x.getBoundingClientRect().width > 4);
  const onde = alvos.map((x) => { const r = x.getBoundingClientRect(); return { nome: x.id || x.className, meio: r.top + r.height / 2, esquerda: r.left, topo: r.top, baixo: r.bottom, direita: r.right }; });
  // na tela: uma linha depois da outra (quem se cruza na altura está na mesma linha), da esquerda para a direita
  const naTela = [...onde].sort((a, b) => (a.meio < b.topo || b.meio < a.topo ? a.meio - b.meio : a.esquerda - b.esquerda));
  return {
    cheia: caixa.dataset.cheia || '', parte: campo.getBoundingClientRect().width / c.width, altura: campo.clientHeight,
    teclado: onde.map((x) => x.nome), tela: naTela.map((x) => x.nome), fora: onde.filter((x) => x.direita > c.right + 0.5 || x.esquerda < c.left - 0.5).map((x) => x.nome),
    embaixo: document.documentElement.scrollHeight - document.documentElement.clientHeight, conversa: document.getElementById('conversa').clientHeight,
  };
}
const LONGO = 'Preciso escrever um recado para o condomínio sobre a reforma do telhado, que começa na segunda e vai até sexta. Diga que o barulho é só das nove às cinco, que os carros da garagem de cima precisam sair, e que qualquer dúvida é com a síndica. Quero um tom gentil, mas direto.';
test('a caixa de escrever: um texto de várias linhas usa a largura toda, na mesma ordem do teclado; e volta quando ele sai', { skip: pular, timeout: 120000 }, async (t) => {
  const { nav, ses } = await chat(t);
  const escrever = (texto) => js(nav, `(() => { const c = document.getElementById("texto"); c.value = ${JSON.stringify(texto)}; c.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  // (390x420 e 390x360: o teclado aberto num celular; sobra um pedaço da conversa)
  for (const [largura, altura, celular, tetoDaAltura] of [[390, 844, true, 200], [320, 640, true, 200], [390, 420, true, 170], [390, 360, true, 120], [1280, 900, false, 200]]) {
    const onde = `${largura}x${altura}`;
    await ses.emular({ width: largura, height: altura, mobile: celular }, 'light');
    await escrever('');
    const vazia = await naPagina(nav, daCaixa);
    assert.equal(vazia.cheia, '', onde);
    await escrever('Oi, tudo bem?');
    const curta = await naPagina(nav, daCaixa);
    assert.equal(curta.cheia, '', `${onde}: uma linha fica como sempre`);
    // no computador, um texto que enche as linhas da coluna larga
    await escrever(celular ? LONGO : `${LONGO} ${LONGO}`);
    const cheia = await naPagina(nav, daCaixa);
    assert.equal(cheia.cheia, 'sim', onde);
    assert.ok(cheia.parte > 0.9, `${onde}: o texto ocupa ${Math.round(cheia.parte * 100)}% da caixa`);
    assert.ok(cheia.parte > curta.parte + 0.1, `${onde}: mais largo do que antes (${curta.parte.toFixed(2)})`);
    assert.ok(cheia.altura <= tetoDaAltura, `${onde}: ${cheia.altura}px de altura`);
    assert.deepEqual(cheia.tela, cheia.teclado, `${onde}: a ordem da tela é a do teclado`);
    assert.deepEqual(cheia.fora, [], onde);
    assert.ok(cheia.embaixo <= 0, `${onde}: a página passou ${cheia.embaixo}px da tela`);
    assert.ok(cheia.conversa >= 47, `${onde}: sobraram só ${cheia.conversa}px da conversa`);
    assert.deepEqual(await ses.problemas(), [], onde);
    await escrever('');
    assert.deepEqual(await naPagina(nav, daCaixa), vazia, `${onde}: apagou tudo, volta a ser a de antes`);
  }
  // o celular deitado com o teclado aberto: os botões ficam do lado do texto, e a página não passa da tela
  await ses.emular({ width: 844, height: 240, mobile: true }, 'light');
  await escrever(`${LONGO} ${LONGO}`);
  const deitado = await naPagina(nav, daCaixa);
  assert.deepEqual([deitado.cheia, deitado.fora, deitado.embaixo <= 0], ['', [], true], JSON.stringify(deitado));
  await escrever('');
  // quem vai escrevendo não vê a caixa ir e voltar: uma vez larga, só estreita quando o texto cai de novo
  await ses.emular(A.TELAS.celular, 'light');
  const trocas = await js(nav, `(async () => { const c = document.getElementById('texto'); let antes = ''; let n = 0; for (let i = 0; i <= ${LONGO.length}; i += 1) { c.value = ${JSON.stringify(LONGO)}.slice(0, i); c.dispatchEvent(new Event('input', { bubbles: true })); const agora = document.getElementById('form').dataset.cheia || ''; if (agora !== antes) { n += 1; antes = agora; } } return n; })()`);
  assert.equal(trocas, 1);
});

/** O começo do chat: o que está à vista. */
function doComeco() {
  const ve = (s) => [...document.querySelectorAll(s)].filter((x) => x.checkVisibility()).length;
  return { faixa: ve('#recebido'), sugestoes: ve('.vazio .sugestoes button'), atalhos: ve('.vazio .atalhos a'), campo: document.getElementById('texto').value };
}
test('o que chegou de outro app toma o lugar das ideias do começo, com o desenho dele; tirando, elas voltam', { skip: pular, timeout: 120000 }, async (t) => {
  const { nav, base, ses } = await chat(t);
  const antes = await naPagina(nav, doComeco);
  assert.ok(antes.sugestoes + antes.atalhos >= 4 && antes.faixa === 0, JSON.stringify(antes));
  await js(nav, `(async () => { const caixa = await caches.open('gemini-code-recebido'); await caixa.put('/recebido/nota', new Response(JSON.stringify({ quando: Date.now(), texto: 'A reunião foi remarcada para quinta, às 19h30.', cortado: false, arquivos: 0, fora: 0, daqui: '' }), { headers: { 'content-type': 'application/json' } })); })()`);
  await ir(nav, `${base}/chat?chegou#recebido`);
  await esperar(nav, 'document.getElementById("recebido").checkVisibility()');
  const com = await naPagina(nav, doComeco);
  assert.deepEqual([com.faixa, com.sugestoes, com.atalhos], [1, 0, 0]);
  assert.equal(await js(nav, 'document.querySelectorAll("#recebido .ladrilho svg").length'), 1);
  assert.deepEqual(await ses.emTodas(TEMAS), []);
  await ses.emular(A.TELAS.celular, 'light');
  await js(nav, 'document.getElementById("btn-recebido-fechar").click()');
  await esperar(nav, '!document.getElementById("recebido").checkVisibility()');
  const depois = await naPagina(nav, doComeco);
  assert.deepEqual([depois.sugestoes, depois.atalhos], [antes.sugestoes, antes.atalhos]);
});
