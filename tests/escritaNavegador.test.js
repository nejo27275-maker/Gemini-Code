'use strict';
// v0.107.0: a escrita e a resposta num Chromium de verdade, na página do chat do celular:
//   - o que a IA escreve: aos pedaços, a tela fica igual à resposta desenhada de uma vez; nada do texto vira elemento fora
//     da lista, nem atributo de estilo ou de evento;
//   - escrever: "Corrigir a escrita" troca e desfaz (sem perder o que mudou no meio), o rascunho volta depois de
//     recarregar, e o que se escreve com a IA respondendo vai em seguida (ou volta para a caixa, se ela for parada);
//   - a resposta: quanto demorou (com os detalhes), os botões de pedir em seguida e o tamanho escolhido no topo.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-escrita-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const site = require('../src/site/servidor');
const { Navegador, acharNavegador } = require('../src/navegador');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
const TOKEN = 'ab'.repeat(32);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const fechar = [];
test.after(async () => {
  for (const f of fechar) await f();
  await dormir(200); // o último rascunho e o registro terminam de gravar
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 5 });
});
const chaves = { estado: () => ({ configurada: true, precisa: false, protegida: false }), validar: async () => true, salvar: () => {} };

async function abrir(t, opcoes, { largura = 1000, altura = 800, celular = false } = {}) {
  const s = site.criarServidorSite({ token: TOKEN, pasta: HOME, chaves, ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  fechar.push(() => new Promise((r) => { s.servidor.closeAllConnections?.(); s.servidor.close(r); }));
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));' });
  const js = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text} ${(r.exceptionDetails.exception || {}).description || ''}`);
    return r.result.value;
  };
  const esperar = async (expr, oQue, ms = 15000) => {
    const ate = Date.now() + ms;
    while (Date.now() < ate) { try { if (await js(expr)) return; } catch { /* trocando de página */ } await dormir(40); }
    const como = await js('JSON.stringify({ pronta: document.readyState, antiga: window.__antiga, caixa: (document.getElementById("texto") || {}).value, guardado: localStorage.getItem("gemini-code-rascunhos"), faixa: (document.querySelector(".aviso-servidor") || {}).textContent, erros: window.__erros })').catch((e) => e.message);
    assert.fail(`não aconteceu: ${oQue || expr} (a página: ${como})`);
  };
  await nav.abrir(s.endereco('/chat'));
  await esperar("document.readyState === 'complete' && !!window.MarkdownNucleo && !!window.GeminiResposta");
  return { s, nav, js, esperar };
}
const LIVRE = '!document.getElementById("app").dataset.ocupado';

// o que a IA escreve: respostas de verdade e o que tenta virar outra coisa
const TEXTOS = [
  '# Título\n\nUm **negrito**, *itálico*, `código` e [um link](https://exemplo.com/a).\n\n1. um\n   - a\n   - b\n\n   ```js\n   const x = 1 < 2;\n   ```\n2. dois\n\n| A | B |\n|---|---:|\n| 1 | $x^2$ |\n\n> [!TIP]\n> uma dica\n\nFim.',
  'A conta: $$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$ e o preço é R$ 10,00 (ou $5).\n\n## Outro título\n\n- [x] feito\n- [ ] falta\n\n---\n\nH<sub>2</sub>O, <b>forte</b> e linha<br>nova.',
  '<script>window.__invadiu = 1</script><img src=x onerror="window.__invadiu = 1"> <a href="javascript:window.__invadiu=1">x</a> <b style="color:red" onclick="window.__invadiu=1">y</b>\n\n[z](javascript:window.__invadiu=1) ![f](https://exemplo.com/f.png)\n\n<iframe src="https://exemplo.com"></iframe> <svg onload=alert(1)>',
  'Uma lista longa:\n\n* primeiro item com **negrito que\ncontinua** na outra linha\n* segundo\n\n  parágrafo do segundo\n* terceiro\n\nTexto depois.\n\n### Três\n\n# Um\n\ntexto\n\n```\naberto sem fim\nlinha 2',
  // v0.115.0: o código em cores (o que atravessa a linha, um <script> dentro do HTML, dois códigos seguidos, um que não fecha)
  'Dois códigos:\n\n```python\ndef soma(a, b):\n    """Soma\n    dois números"""\n    return a + b  # fim\n```\n\n```html\n<p class="a" onclick="window.__invadiu=1">x</p>\n<script>window.__invadiu = 1; // "aspas"</script>\n<!-- um\ndois -->\n```\n\nE mais um, que não fechou:\n\n```javascript\nconst t = `duas\nlinhas ${1 + 1}`; /* e\num comentário */ let x = \'sem fim',
];

test('navegador real: aos pedaços, a tela fica igual à resposta desenhada de uma vez; o texto da IA nunca vira marca, estilo nem evento', { skip: pular, timeout: 120000 }, async (t) => {
  const { js } = await abrir(t, { conversar: async () => ({ texto: 'ok', historico: [] }) });
  const r = await js(`(() => {
    const M = window.MarkdownNucleo;
    const textos = ${JSON.stringify(TEXTOS)};
    let s = 7;
    const acaso = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
    const TAGS = new Set(['P','H2','H3','H4','H5','H6','UL','OL','LI','STRONG','EM','DEL','U','SUB','SUP','MARK','KBD','SMALL','CODE','PRE','A','TABLE','THEAD','TBODY','TR','TH','TD','BLOCKQUOTE','HR','BR','DIV','SPAN','INPUT','BUTTON']);
    const problemas = [];
    const conferir = (raiz, n) => {
      for (const e of raiz.querySelectorAll('*')) {
        if (e.closest('math, svg')) continue; // as contas: elementos nossos
        if (!TAGS.has(e.tagName)) problemas.push(n + ': <' + e.tagName + '>');
        for (const a of e.attributes) if (/^on|^style$|^src$/.test(a.name)) problemas.push(n + ': ' + e.tagName + ' ' + a.name);
        if (e.tagName === 'A' && !/^https?:/.test(e.getAttribute('href') || '')) problemas.push(n + ': link ' + e.getAttribute('href'));
      }
      if (raiz.querySelector('[style]')) problemas.push(n + ': atributo style');
    };
    const html = (el) => el.innerHTML;
    let comparadas = 0;
    textos.forEach((texto, n) => {
      const inteiro = document.createElement('div');
      M.criarDesenhista(inteiro, document).terminar(texto);
      conferir(inteiro, n);
      for (let vez = 0; vez < 12; vez++) {
        const aos = document.createElement('div');
        const d = M.criarDesenhista(aos, document);
        for (let i = 0; i < texto.length;) { i += 1 + Math.floor(acaso() * (vez % 3 ? 9 : 40)); d.atualizar(texto.slice(0, i)); if (vez === 1) conferir(aos, n + ' no meio'); }
        d.terminar(texto);
        if (html(aos) !== html(inteiro)) problemas.push(n + ': aos pedaços ficou diferente (vez ' + vez + ')');
        comparadas++;
      }
    });
    return { problemas: problemas.slice(0, 10), comparadas, invadiu: window.__invadiu || 0 };
  })()`);
  assert.deepEqual(r, { problemas: [], comparadas: 12 * TEXTOS.length, invadiu: 0 });

  // v0.115.0: o código que cresce: as linhas prontas são os mesmos elementos (nada pisca, o que a pessoa selecionou fica), e
  // "Copiar" leva o que está na tela, mesmo quando o nome da linguagem chegou pela metade
  const c = await js(`(() => {
    const M = window.MarkdownNucleo;
    const el = document.createElement('div');
    let copiado = null;
    const d = M.criarDesenhista(el, document, { copiar: (texto) => { copiado = texto; } });
    const cerca = '\\x60\\x60\\x60';
    d.atualizar('Veja:\\n\\n' + cerca + 'java\\nconst a = 1;');
    d.atualizar('Veja:\\n\\n' + cerca + 'javascript\\nconst a = 1;\\nlet b');
    const primeira = el.querySelector('pre code').firstChild;
    d.atualizar('Veja:\\n\\n' + cerca + 'javascript\\nconst a = 1;\\nlet b = "x";\\n// f');
    const texto = 'Veja:\\n\\n' + cerca + 'javascript\\nconst a = 1;\\nlet b = "x";\\n// fim\\n' + cerca + '\\n\\nPronto.';
    d.atualizar(texto);
    d.terminar(texto);
    el.querySelector('.md-copiar').click();
    const code = el.querySelector('pre code');
    return { mesma: primeira === code.firstChild && primeira.className, copiado, lingua: el.querySelector('.md-lingua').textContent, cores: [...code.querySelectorAll('span')].map((e) => e.className + '=' + e.textContent), quantos: el.querySelectorAll('pre').length };
  })()`);
  assert.deepEqual(c, { mesma: 'cod-k', copiado: 'const a = 1;\nlet b = "x";\n// fim', lingua: 'JavaScript', cores: ['cod-k=const', 'cod-n=1', 'cod-k=let', 'cod-t="x"', 'cod-c=// fim'], quantos: 1 });
});

test('navegador real: corrigir a escrita (troca, mostra, desfaz), o que mudou no meio fica, e o rascunho volta depois de recarregar', { skip: pular, timeout: 120000 }, async (t) => {
  const recebidos = [];
  let soltar = null;
  const { js, esperar, nav, s } = await abrir(t, {
    conversar: async (texto) => ({ texto: 'ok', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] }),
    corrigirEscrita: async (texto) => {
      recebidos.push(texto);
      if (texto.startsWith('devagar')) await new Promise((r) => { soltar = r; });
      if (texto.startsWith('numero')) return { motivo: 'a correção mudaria um número, um link ou um código: deixei como estava' };
      return require('../src/site/publico/melhorar-nucleo').lerCorrigido('Você vai na festa amanhã?', texto);
    },
  });
  // o teclado do celular: o corretor dele ligado, a primeira letra maiúscula, e o campo sem o "desliga" do formulário
  assert.deepEqual(await js('(() => { const c = document.getElementById("texto"); return [c.spellcheck, c.autocapitalize, c.getAttribute("autocorrect"), c.hasAttribute("autocomplete"), c.getAttribute("aria-label")]; })()'), [true, 'sentences', 'on', false, 'Mensagem para o agente']);
  const escrever = (v) => js(`(() => { const c = document.getElementById('texto'); c.focus(); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const caixa = () => js('document.getElementById("texto").value');
  const faixa = () => js('document.getElementById("escrita-faixa").hidden ? "" : document.querySelector(".escrita-texto").textContent');
  const corrigir = () => js('document.getElementById("btn-corrigir").click()');

  await corrigir();
  assert.match(await faixa(), /Escreva a mensagem primeiro/);
  await escrever('vc vai na festa amanha');
  await corrigir();
  await esperar('document.getElementById("texto").value === "Você vai na festa amanhã?"', 'a correção entrou');
  assert.equal(await faixa(), 'Corrigi 2 pontos: vc → Você amanha → amanhã?');
  await js('[...document.querySelectorAll(".escrita-botao")].find((b) => b.textContent === "Desfazer").click()');
  assert.equal(await caixa(), 'vc vai na festa amanha', 'desfazer volta exatamente o que estava');
  assert.equal(await faixa(), '');
  // o Ctrl+Z do navegador também volta
  await corrigir();
  await esperar('document.getElementById("texto").value === "Você vai na festa amanhã?"');
  await js('document.getElementById("texto").focus(); document.execCommand("undo")');
  assert.equal(await caixa(), 'vc vai na festa amanha');
  // a correção que mudaria outra coisa não entra
  await escrever('numero 10');
  await corrigir();
  await esperar('/mudaria um número/.test(document.querySelector(".escrita-texto").textContent)');
  assert.equal(await caixa(), 'numero 10');
  // quem continua escrevendo não perde nada
  await escrever('devagar vc');
  await corrigir();
  await esperar('document.getElementById("btn-corrigir").getAttribute("aria-busy") === "true"');
  await escrever('devagar vc e mais isto');
  while (!soltar) await dormir(20);
  soltar();
  await esperar('/Você mudou o texto/.test(document.querySelector(".escrita-texto").textContent)');
  assert.equal(await caixa(), 'devagar vc e mais isto');
  // uma chave no texto nem sai do aparelho
  const antes = recebidos.length;
  await escrever(`minha chave é ${['AI', 'za', 'FICTICIAdeTESTE0123456789012345'].join('')}`);
  await corrigir();
  await esperar('/chave ou senha/.test(document.querySelector(".escrita-texto").textContent)');
  assert.equal(recebidos.length, antes, 'a IA não recebeu');

  // o rascunho: recarregar no meio não perde o que estava escrito
  await escrever('um texto que ainda não mandei');
  await dormir(600);
  await js('window.__antiga = true; location.reload()');
  await esperar('!window.__antiga && document.getElementById("texto").value === "um texto que ainda não mandei"', 'o rascunho voltou');
  // mandado, ele não volta mais
  await js('document.getElementById("form").requestSubmit()');
  await esperar(`${LIVRE} && document.querySelectorAll(".msg-agente").length === 1`);
  await dormir(500);
  await js('window.__antiga = true; location.reload()');
  await esperar('!window.__antiga && document.readyState === "complete" && document.querySelectorAll(".msg-voce").length === 1');
  await dormir(300);
  assert.equal(await caixa(), '');
  assert.deepEqual(await js('window.__erros'), []);
  void nav; void s;
});

test('navegador real: a fila (vai em seguida; parada, volta para a caixa), o tempo da resposta, os botões de seguir e o tamanho', { skip: pular, timeout: 120000 }, async (t) => {
  const LONGA = 'A luz do sol solta elétrons do silício e cria uma corrente elétrica dentro da placa. '.repeat(4);
  const pedidos = [];
  let soltar = null;
  const guardado = { tamanho: 'normal' };
  const usage = require('../src/usage');
  const { js, esperar } = await abrir(t, {
    tamanhoDaResposta: { ler: () => guardado.tamanho, guardar: (v) => { guardado.tamanho = v; } },
    conversar: async (texto, o) => {
      pedidos.push(texto);
      o.onText(LONGA.slice(0, 50));
      if (texto === 'espera') await new Promise((r) => { soltar = r; o.signal.addEventListener('abort', r, { once: true }); });
      if (o.signal.aborted) return { texto: LONGA.slice(0, 50), interrompido: true, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: LONGA.slice(0, 50) }] }] };
      o.onText(LONGA.slice(50));
      usage.registrar({ modelo: 'gemini-3.6-flash', uso: { promptTokenCount: 1284, cachedContentTokenCount: 1024, thoughtsTokenCount: 96, totalTokenCount: 1692 } });
      return { texto: LONGA, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: LONGA }] }] };
    },
  }, { largura: 390, altura: 780, celular: true });
  const mandar = (v) => js(`(() => { const c = document.getElementById('texto'); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('form').requestSubmit(); })()`);
  const escrever = (v) => js(`(() => { const c = document.getElementById('texto'); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const seguir = () => js('[...document.querySelectorAll(".seguir button")].map((b) => b.textContent)');

  await mandar('como funciona a energia solar?');
  await esperar(`${LIVRE} && document.querySelector(".tempo:not([hidden])")`);
  assert.match(await js('document.querySelector(".tempo summary").textContent'), /^1ª palavra em \d+,\d s · pronta em \d+,\d s$/);
  await js('document.querySelector(".tempo summary").click()');
  const detalhe = await js('[...document.querySelectorAll(".tempo-detalhe p")].map((p) => p.textContent)');
  assert.match(detalhe.shift(), /^1ª palavra em \d+,\d s\.$/); // v0.113.0: no celular, a linha de fora mostra só o total
  assert.deepEqual(detalhe, ['Quem respondeu: gemini-3.6-flash.', 'Tokens: 1.284 de entrada (1.024 do cache, mais baratos) e 408 de saída (96 pensando).']);
  assert.ok(await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'nada sai para o lado');

  // pedir em seguida com um toque: só embaixo da última resposta
  assert.deepEqual(await seguir(), ['Mais detalhes', 'Dê um exemplo', 'Mais simples']);
  await js('document.querySelector(".seguir button").click()');
  await esperar(`${LIVRE} && document.querySelectorAll(".msg-agente").length === 2`);
  assert.equal(pedidos[1], 'Explique com mais detalhes.');
  assert.equal(await js('document.querySelectorAll(".seguir").length'), 1);
  assert.ok(await js('[...document.querySelectorAll(".msg-agente")].pop().contains(document.querySelector(".seguir"))'));

  // escrever enquanto ela responde: vai em seguida, sozinho
  await mandar('espera');
  await esperar('document.getElementById("app").dataset.ocupado === "true"');
  assert.deepEqual(await seguir(), [], 'com a IA respondendo, os botões somem');
  await escrever('e depois?');
  await js('document.getElementById("btn-depois").click()');
  assert.deepEqual(await js('[...document.querySelectorAll("#fila .fila-texto")].map((x) => x.textContent)'), ['e depois?']);
  while (!soltar) await dormir(20);
  soltar();
  await esperar(`${LIVRE} && document.querySelectorAll(".msg-agente").length === 4`);
  assert.deepEqual(pedidos.slice(2), ['espera', 'e depois?']);
  // parada no meio: a fila volta para a caixa, e nada vai sozinho
  soltar = null;
  await mandar('espera');
  await esperar('document.getElementById("app").dataset.ocupado === "true"');
  await escrever('esta não vai sozinha');
  await js('document.getElementById("btn-depois").click()');
  while (!soltar) await dormir(20);
  await js('document.getElementById("form").requestSubmit()');
  await esperar(LIVRE);
  assert.equal(await js('document.getElementById("texto").value'), 'esta não vai sozinha');
  assert.equal(pedidos.length, 5);
  assert.deepEqual(await seguir(), [], 'nem os botões numa resposta parada');

  // o tamanho das respostas, no topo
  assert.equal(await js('document.getElementById("sel-resposta").value'), 'normal');
  await js('(() => { const s = document.getElementById("sel-resposta"); s.value = "completa"; s.dispatchEvent(new Event("change", { bubbles: true })); })()');
  const ate = Date.now() + 5000;
  while (guardado.tamanho !== 'completa' && Date.now() < ate) await dormir(20);
  assert.equal(guardado.tamanho, 'completa');
  await js('window.__antiga = true; location.reload()');
  await esperar('!window.__antiga && document.readyState === "complete" && document.getElementById("sel-resposta").value === "completa"', 'o tamanho continua depois de recarregar');
  assert.deepEqual(await js('window.__erros'), []);
});

test('navegador real: a conversa fica no fim — com os botões da resposta à vista, com o teclado abrindo e fechando —, e quem subiu para ler não é puxado', { skip: pular, timeout: 120000 }, async (t) => {
  const PARTE = 'Uma linha da resposta, comprida o bastante para virar duas ou três na tela do celular. ';
  let soltar = null;
  const { nav, js, esperar } = await abrir(t, {
    conversar: async (texto, o) => {
      o.onText(PARTE.repeat(6));
      if (texto === 'espera') { await new Promise((r) => { soltar = r; }); o.onText(PARTE.repeat(6)); }
      const inteira = PARTE.repeat(texto === 'espera' ? 12 : 6);
      return { texto: inteira, historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: inteira }] }] };
    },
  }, { largura: 390, altura: 780, celular: true });
  const mandar = (v) => js(`(() => { const c = document.getElementById('texto'); c.value = ${JSON.stringify(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('form').requestSubmit(); })()`);
  const falta = () => js(`(() => { const c = document.getElementById('conversa'); return Math.round(c.scrollHeight - c.scrollTop - c.clientHeight); })()`);
  const altura = (h) => nav.enviar('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 1, mobile: true });
  const aVista = (seletor) => js(`(() => { const c = document.getElementById('conversa').getBoundingClientRect(); const e = [...document.querySelectorAll(${JSON.stringify(seletor)})].pop().getBoundingClientRect(); return e.height > 0 && e.top >= c.top - 1 && e.bottom <= c.bottom + 1; })()`);
  const quadros = () => js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))))');

  // duas respostas: a conversa passa do tamanho da tela, e o fim dela (com os botões e o tempo) está à vista
  for (const n of [1, 2]) {
    await mandar(`pergunta ${n}`);
    await esperar(`${LIVRE} && document.querySelectorAll('.msg-agente .tempo:not([hidden])').length === ${n}`);
  }
  await quadros();
  await esperar('(() => { const c = document.getElementById("conversa"); return c.scrollHeight > c.clientHeight + 200; })()', 'a conversa passa da tela');
  assert.ok(await js(`(() => { const c = document.getElementById('conversa'); return c.scrollHeight > c.clientHeight + 200; })()`), 'a conversa passa da tela');
  assert.ok(await falta() <= 1, `no fim (faltam ${await falta()} px)`);
  assert.equal(await aVista('.msg-agente .acoes-msg'), true, 'os botões da resposta aparecem');
  // o teclado abre (a página encolhe) e fecha: continua no fim
  await altura(430);
  await quadros();
  assert.ok(await falta() <= 1, `com o teclado aberto, no fim (faltam ${await falta()} px)`);
  await altura(780);
  await quadros();
  assert.ok(await falta() <= 1);
  // quem abriu os detalhes do tempo, no fim, vê os detalhes inteiros
  await js(`[...document.querySelectorAll('.tempo summary')].pop().click()`);
  await quadros();
  assert.ok(await falta() <= 1);

  // quem subiu para ler não é puxado quando a resposta cresce nem quando ela termina
  await mandar('espera');
  while (!soltar) await dormir(20);
  await quadros();
  await js(`document.getElementById('conversa').scrollBy(0, -400)`);
  await quadros();
  const onde = await js(`document.getElementById('conversa').scrollTop`);
  soltar();
  await esperar(`${LIVRE} && document.querySelectorAll('.msg-agente .tempo:not([hidden])').length === 3`);
  await quadros();
  assert.equal(await js(`document.getElementById('conversa').scrollTop`), onde, 'a tela ficou onde a pessoa estava lendo');
  assert.ok(await falta() > 300);
  // voltou ao fim: acompanha de novo
  await js(`(() => { const c = document.getElementById('conversa'); c.scrollTop = c.scrollHeight; })()`);
  await quadros();
  await altura(430);
  await quadros();
  assert.ok(await falta() <= 1);
  assert.deepEqual(await js('window.__erros'), []);
});

test('navegador real: em todas as páginas com IA, a pergunta que não chegou ao servidor volta para a caixa (e a caixa cresce com o texto)', { skip: pular, timeout: 180000 }, async (t) => {
  const { s, nav, js, esperar } = await abrir(t, { conversar: async () => ({ texto: 'ok', historico: [] }) }, { largura: 1280, altura: 900 });
  for (const pagina of ['/biblia', '/estudo', '/musica', '/treino', '/xadrez', '/automacoes', '/design', '/bichinho']) {
    await nav.abrir(s.endereco(pagina));
    const [campo, form] = pagina === '/bichinho' ? ['texto', 'form'] : ['ia-texto', 'ia-form'];
    await esperar(`document.readyState === 'complete' && !!document.getElementById('${campo}')`, pagina);
    await dormir(300);
    // uma pergunta de várias linhas: a caixa cresce; a internet caiu bem na hora de mandar
    const pergunta = `Primeira linha da pergunta em ${pagina}\nsegunda linha\nterceira linha\nquarta linha\nquinta linha`;
    const r = await js(`(() => {
      const c = document.getElementById(${JSON.stringify(campo)});
      const antes = c.getBoundingClientRect().height;
      c.value = ${JSON.stringify(pergunta)};
      c.dispatchEvent(new Event('input', { bubbles: true }));
      const depois = c.getBoundingClientRect().height;
      window.__fetch = window.fetch;
      window.fetch = (u, o) => (String(u).includes('/api/conversa') ? Promise.reject(new TypeError('Failed to fetch')) : window.__fetch(u, o));
      document.getElementById(${JSON.stringify(form)}).requestSubmit();
      return { visivel: antes > 0, cresceu: depois > antes, vazia: c.value === '' };
    })()`);
    assert.equal(r.vazia, true, `${pagina}: mandou`);
    if (r.visivel) assert.equal(r.cresceu, true, `${pagina}: a caixa cresce com o texto`);
    await esperar(`document.getElementById(${JSON.stringify(campo)}).value === ${JSON.stringify(pergunta)}`, `${pagina}: a pergunta voltou`);
    // o que a pessoa já começou a escrever no lugar não é trocado
    await js(`(() => {
      const c = document.getElementById(${JSON.stringify(campo)});
      document.getElementById(${JSON.stringify(form)}).requestSubmit();
      c.value = 'outra coisa';
    })()`);
    await dormir(250);
    assert.equal(await js(`document.getElementById(${JSON.stringify(campo)}).value`), 'outra coisa', `${pagina}: o texto novo fica`);
  }
});
