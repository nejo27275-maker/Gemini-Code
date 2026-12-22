'use strict';
// v0.59.0: o criador de design num Chrome/Chromium de verdade (o do CI do GitHub ou o desta máquina), pelo motor de
// navegador do próprio gemini-code (src/navegador.js, por CDP): desenhar com o mouse (retângulo, lápis, caneta de
// curvas), escrever, trocar a fonte (inclusive uma enviada), desfazer, exportar PNG, a IA mexendo no quadro, o topo no
// celular e o app sozinho (o do iPhone) salvando no aparelho. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-design-nav-'));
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

async function abrir(url, { largura = 1280, altura = 800, celular = false, antes = '' } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR + antes });
  await nav.abrir(url);
  return nav;
}
/** Roda no mundo da página (o window.__design é dela). */
async function js(nav, expr) {
  const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
  return r.result ? r.result.value : undefined;
}
async function esperar(nav, expr, ms = 15000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* a página está trocando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const mouse = (nav, type, x, y) => nav.enviar('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse' });
async function arrastar(nav, pontos) {
  await nav.enviar('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pontos[0][0], y: pontos[0][1] });
  await mouse(nav, 'mousePressed', ...pontos[0]);
  for (const p of pontos.slice(1)) await mouse(nav, 'mouseMoved', ...p);
  await mouse(nav, 'mouseReleased', ...pontos[pontos.length - 1]);
}
const clicar = (nav, x, y) => arrastar(nav, [[x, y]]);
async function tecla(nav, key, { ctrl = false, shift = false } = {}) {
  const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
  const vk = key.length === 1 ? key.toUpperCase().charCodeAt(0) : { Enter: 13, Escape: 27 }[key];
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await nav.enviar('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, modifiers });
  await nav.enviar('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers });
}
const contar = (nav, tipo) => js(nav, `window.__design.est.cena.elementos.filter((e) => e.tipo === ${JSON.stringify(tipo)}).length`);

// uma fonte de verdade do sistema (para "enviar fonte"); sem nenhuma, essa parte é pulada
function acharFonte() {
  for (const d of ['/usr/share/fonts', '/System/Library/Fonts', 'C:\\Windows\\Fonts']) {
    const pilha = [d];
    while (pilha.length) {
      const atual = pilha.pop();
      let itens;
      try { itens = fs.readdirSync(atual, { withFileTypes: true }); } catch { continue; }
      for (const i of itens) {
        const p = path.join(atual, i.name);
        if (i.isDirectory()) pilha.push(p);
        else if (/\.ttf$/i.test(i.name) && fs.statSync(p).size < 2 * 1024 * 1024) return p;
      }
    }
  }
  return null;
}

test('criador de design no navegador: desenhar, escrever, trocar a fonte, desfazer, exportar e a IA mexendo', { skip: pular, timeout: 120000 }, async (t) => {
  const pasta = fs.mkdtempSync(path.join(HOME, 'proj-'));
  const site = require('../src/site/servidor');
  const ferramenta = require('../src/tools/criadorTools');
  const pedidos = [];
  const s = site.criarServidorSite({
    pasta, ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto, o) => {
      pedidos.push({ texto, imagens: o.imagens.length });
      const m = /arquivo "([a-z0-9-]+)"\); quadro em foco: (\S+)/.exec(texto);
      const antes = process.cwd();
      process.chdir(pasta);
      try {
        await ferramenta.execute('design', { acao: 'adicionar', arquivo: m[1], quadro: m[2], elementos: [{ tipo: 'retangulo', nome: 'Botão', x: 24, y: 700, w: 342, h: 56, raio: 14, preenchimento: '#6d28d9' }] });
      } finally { process.chdir(antes); }
      o.onText('Pus o botão.');
      return { texto: 'Pus o botão.', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Pus o botão.' }] }] };
    },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/design'));
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__design && window.__design.est.arquivo === "meu-design"');
  assert.equal(await contar(nav, 'quadro'), 1, 'um design novo já vem com um quadro de celular');
  const r = await js(nav, 'JSON.stringify(document.getElementById("tela").getBoundingClientRect())').then(JSON.parse);
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;

  // retângulo arrastando
  await js(nav, 'window.__design.escolherFerramenta("retangulo")');
  await arrastar(nav, [[cx - 100, cy - 150], [cx - 60, cy - 110], [cx, cy - 60]]);
  assert.equal(await contar(nav, 'retangulo'), 1);
  // lápis com muitos pontos
  await js(nav, 'window.__design.escolherFerramenta("lapis")');
  await arrastar(nav, Array.from({ length: 25 }, (_, i) => [cx - 120 + i * 8, cy + 40 + Math.round(Math.sin(i / 3) * 25)]));
  // caneta de curvas: dois cliques e Enter
  await js(nav, 'window.__design.escolherFerramenta("caneta")');
  await clicar(nav, cx + 40, cy - 200);
  await arrastar(nav, [[cx + 100, cy - 150], [cx + 120, cy - 130], [cx + 140, cy - 120]]);
  await tecla(nav, 'Enter');
  const caminhos = await js(nav, 'JSON.stringify(window.__design.est.cena.elementos.filter((e) => e.tipo === "caminho").map((e) => [e.modo, e.pontos.length, e.nos.length]))').then(JSON.parse);
  assert.equal(caminhos.length, 2, JSON.stringify(caminhos));
  assert.ok(caminhos.some(([m, p]) => m === 'lapis' && p > 5), 'o traço do lápis tem os pontos');
  assert.ok(caminhos.some(([m, , n]) => m === 'caneta' && n === 2), 'a curva da caneta tem os nós');

  // texto: clicar, escrever, Esc
  await js(nav, 'window.__design.escolherFerramenta("texto")');
  await clicar(nav, cx - 120, cy - 250);
  await esperar(nav, 'document.activeElement && document.activeElement.id === "editor-texto"');
  await nav.enviar('Input.insertText', { text: 'Olá, design!' });
  await tecla(nav, 'Escape');
  await esperar(nav, 'window.__design.est.cena.elementos.some((e) => e.tipo === "texto" && e.texto === "Olá, design!")');

  // a fonte pelo painel (selecionado o texto): serif, depois negrito
  await js(nav, 'window.__design.selecionar([window.__design.est.cena.elementos.find((e) => e.tipo === "texto").id])');
  await js(nav, `(() => { const s = document.querySelector('#aba-propriedades select[aria-label="Fonte"]'); s.value = 'serif'; s.dispatchEvent(new Event('change')); })()`);
  await js(nav, `(() => { const s = document.querySelector('#aba-propriedades select[aria-label="Peso"]'); s.value = '700'; s.dispatchEvent(new Event('change')); })()`);
  let texto = await js(nav, 'JSON.stringify(window.__design.est.cena.elementos.find((e) => e.tipo === "texto"))').then(JSON.parse);
  assert.equal(texto.fonte, 'serif');
  assert.equal(texto.peso, 700);
  const fonte = acharFonte();
  if (fonte) {
    const b64 = fs.readFileSync(fonte).toString('base64');
    await js(nav, `(() => { const b = Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([b], 'MinhaFonte.ttf', { type: 'font/ttf' })); const i = document.getElementById('arq-fonte'); i.files = dt.files; i.dispatchEvent(new Event('change')); })()`);
    await esperar(nav, 'window.__design.est.cena.fontes.length === 1 && window.__design.est.cena.elementos.find((e) => e.tipo === "texto").fonte === "MinhaFonte"');
    assert.equal(await js(nav, 'document.fonts.check("20px MinhaFonte")'), true, 'a fonte enviada carregou no navegador');
  }

  // desfazer e refazer pelo teclado
  const n = await js(nav, 'window.__design.est.cena.elementos.length');
  await tecla(nav, 'z', { ctrl: true });
  texto = await js(nav, 'JSON.stringify(window.__design.est.cena.elementos.find((e) => e.tipo === "texto"))').then(JSON.parse);
  assert.notEqual(texto.fonte, 'MinhaFonte', 'desfez a última mudança');
  await tecla(nav, 'z', { ctrl: true, shift: true });
  assert.equal(await js(nav, 'window.__design.est.cena.elementos.length'), n);

  // salvar e o arquivo no disco
  await js(nav, 'window.__design.salvarAgora(true)');
  const gravado = JSON.parse(fs.readFileSync(path.join(pasta, 'designs', 'meu-design.design.json'), 'utf8'));
  assert.equal(gravado.elementos.length, n);

  // exportar o PNG do quadro (2x)
  const dims = await js(nav, `(async () => { const q = window.__design.est.cena.elementos.find((e) => e.tipo === 'quadro'); const b = await window.__design.gerarPNG(q.id, 2); const i = await createImageBitmap(b); return [b.type, i.width, i.height]; })()`);
  assert.deepEqual(dims, ['image/png', 780, 1688]);

  // a IA: quadro selecionado, pedido pela caixa, a ferramenta de verdade põe o botão e a página recarrega
  await js(nav, 'window.__design.selecionar([window.__design.est.cena.elementos.find((e) => e.tipo === "quadro").id])');
  await js(nav, 'document.getElementById("btn-ia").click()');
  await js(nav, '(() => { document.getElementById("ia-texto").value = "põe um botão de entrar"; document.getElementById("ia-enviar").click(); })()');
  await esperar(nav, 'window.__design.est.cena.elementos.some((e) => e.nome === "Botão") && !window.__design.est.iaOcupada');
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].imagens, 1, 'a IA recebeu a imagem do quadro');
  assert.match(await js(nav, 'document.getElementById("ia-mensagens").textContent'), /Pus o botão\./);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('criador de design (v0.107.0): o que a pessoa desenha enquanto a página ainda carrega não some', { skip: pular, timeout: 60000 }, async (t) => {
  const pasta = fs.mkdtempSync(path.join(HOME, 'proj-cedo-'));
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ pasta, ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const segurar = (caminho) => `(() => { const real = window.fetch; window.fetch = async function (alvo, o) { const r = await real.call(this, alvo, o); if (String(alvo).endsWith(${JSON.stringify(caminho)}) && !window.__soltar) await new Promise((ok) => { window.__soltar = ok; }); return r; }; })();`;
  const desenhar = async (nav) => {
    const r = await js(nav, 'JSON.stringify(document.getElementById("tela").getBoundingClientRect())').then(JSON.parse);
    const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
    await js(nav, 'window.__design.escolherFerramenta("retangulo")');
    await arrastar(nav, [[cx - 100, cy - 100], [cx - 60, cy - 60], [cx, cy]]);
    assert.equal(await contar(nav, 'retangulo'), 1);
  };
  // a lista de designs demora: o retângulo já está lá quando ela chega, e é salvo como um design novo
  const nav = await abrir(s.endereco('/design'), { antes: segurar('/api/design/lista') });
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__design && typeof window.__soltar === "function"');
  await desenhar(nav);
  await js(nav, 'window.__soltar()');
  await esperar(nav, 'window.__design.est.arquivo && !window.__design.est.sujo');
  assert.equal(await contar(nav, 'retangulo'), 1);
  const primeiro = await js(nav, 'window.__design.est.arquivo');
  assert.ok(fs.existsSync(path.join(pasta, 'designs', `${primeiro}.design.json`)));
  await nav.fechar();

  // o último design guardado demora a abrir: o desenho novo fica na tela, e o guardado continua inteiro
  const guardado = fs.readFileSync(path.join(pasta, 'designs', `${primeiro}.design.json`), 'utf8');
  const nav2 = await abrir(s.endereco('/design'), { antes: segurar('/api/design/abrir') });
  t.after(() => nav2.fechar());
  await esperar(nav2, 'window.__design && typeof window.__soltar === "function"');
  await desenhar(nav2);
  await js(nav2, 'window.__soltar()');
  await esperar(nav2, 'window.__design.est.arquivo && !window.__design.est.sujo');
  assert.notEqual(await js(nav2, 'window.__design.est.arquivo'), primeiro);
  assert.equal(await contar(nav2, 'retangulo'), 1);
  assert.equal(fs.readFileSync(path.join(pasta, 'designs', `${primeiro}.design.json`), 'utf8'), guardado);
  assert.deepEqual(await js(nav2, 'window.__erros'), []);
});

test('criador de design no celular: o topo cabe (Abrir e Exportar viram ícones) e as ferramentas de desenhar vêm primeiro', { skip: pular, timeout: 60000 }, async (t) => {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ pasta: fs.mkdtempSync(path.join(HOME, 'cel-')), ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const nav = await abrir(s.endereco('/design'), { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__design && window.__design.est.arquivo');
  const topo = await js(nav, `(() => { const t = document.querySelector('.topo'); const vis = (id) => { const e = document.getElementById(id); const r = e.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth + 0.5; }; return { cabe: t.scrollWidth <= t.clientWidth + 1, abrir: vis('btn-abrir'), exportar: vis('btn-exportar'), ia: vis('btn-ia') }; })()`);
  assert.deepEqual(topo, { cabe: true, abrir: true, exportar: true, ia: true });
  const ordem = await js(nav, `[...document.querySelectorAll('#ferramentas > *')].map((e) => [e.dataset.ferramenta || 'cor', e.getBoundingClientRect().left]).sort((a, b) => a[1] - b[1]).slice(0, 6).map((x) => x[0])`);
  assert.deepEqual(ordem, ['mover', 'lapis', 'pincel', 'marcador', 'borracha', 'cor']);
  assert.equal(await js(nav, 'document.getElementById("ia").getBoundingClientRect().height'), 0, 'o painel da IA escondido não cobre nada');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('app sozinho (o do iPhone): abre sem o gemini-code, salva no aparelho e a IA usa a chave da pessoa no cabeçalho', { skip: pular, timeout: 60000 }, async (t) => {
  const dc = require('../src/designCommands');
  const dest = path.join(fs.mkdtempSync(path.join(HOME, 'ios-')), 'app');
  const r = await dc.executar(['app', dest], { loadConfig: () => ({ model: 'gemini-3.6-flash' }) });
  assert.equal(r.codigo, 0);
  const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(dest, path.normalize(p));
    if (!f.startsWith(dest) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  t.after(() => srv.close());
  // o Gemini falso: troca o fetch da página só para o endereço do Gemini (o resto segue normal)
  const falso = `(() => { const orig = window.fetch.bind(window); window.__pedidoGemini = null; window.fetch = (u, o) => {
    if (String(u).startsWith('https://generativelanguage.googleapis.com/')) { window.__pedidoGemini = { url: String(u), chave: o.headers['x-goog-api-key'], corpo: JSON.parse(o.body) };
      const resp = { resposta: 'Pus um título.', elementos: [{ tipo: 'texto', texto: 'Meu App', x: 24, y: 60, w: 300, h: 40, tamanho: 34, peso: 700, cor: '#111827' }, { tipo: 'retangulo', x: 0, y: 0, w: 10, h: 10, preenchimento: 'url(javascript:alert(1))' }] };
      return Promise.resolve(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(resp) }] } }] }), { status: 200, headers: { 'content-type': 'application/json' } })); }
    return orig(u, o); }; })();`;
  const nav = await abrir(`http://127.0.0.1:${srv.address().port}/`, { largura: 390, altura: 844, celular: true, antes: falso });
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__design && window.__design.est.arquivo');
  assert.equal(await js(nav, 'document.querySelector("meta[name=gc-modo]").content'), 'sozinho');
  const box = await js(nav, 'JSON.stringify(document.getElementById("tela").getBoundingClientRect())').then(JSON.parse);
  await js(nav, 'window.__design.escolherFerramenta("lapis")');
  await arrastar(nav, Array.from({ length: 15 }, (_, i) => [box.x + 80 + i * 10, box.y + box.height / 2 + (i % 2) * 15]));
  await js(nav, 'window.__design.salvarAgora(true)');
  await nav.abrir(`http://127.0.0.1:${srv.address().port}/`);
  await esperar(nav, 'window.__design && window.__design.est.cena.elementos.some((e) => e.tipo === "caminho")');
  // a IA com a chave da pessoa (montada em partes: a varredura de segredos do projeto acusaria o texto inteiro)
  const CHAVE_TESTE = 'AI' + 'zaTESTE0123456789abcdefghijklmn';
  await js(nav, 'document.getElementById("btn-ia").click()');
  await js(nav, '(() => { document.getElementById("ia-chave-campo").value = "' + CHAVE_TESTE + '"; document.getElementById("ia-chave-salvar").click(); document.getElementById("ia-texto").value = "põe um título"; document.getElementById("ia-enviar").click(); })()');
  await esperar(nav, 'window.__design.est.cena.elementos.some((e) => e.texto === "Meu App") && !window.__design.est.iaOcupada');
  const pedido = await js(nav, 'window.__pedidoGemini');
  assert.equal(pedido.chave, CHAVE_TESTE);
  assert.ok(!pedido.url.includes('AIza'), 'a chave nunca vai no endereço');
  assert.match(pedido.url, /\/models\/gemini-3\.6-flash:generateContent$/);
  assert.ok(pedido.corpo.contents[0].parts.some((p) => p.inlineData && p.inlineData.mimeType === 'image/png'), 'a IA vê o quadro');
  const ret = await js(nav, 'JSON.stringify(window.__design.est.cena.elementos.filter((e) => e.tipo === "retangulo").map((e) => e.preenchimento))').then(JSON.parse);
  assert.deepEqual(ret, ['#d4d4d8'], 'o que a IA manda passa pelo validador');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
