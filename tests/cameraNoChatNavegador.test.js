'use strict';
// v0.116.0 — a câmera dentro do chat (tirar-foto.js) num Chrome/Chromium de verdade, com câmeras de mentira (fixtures/aoVivoFalso.js):
// o menu do clipe; abrir, virar, tirar, conferir, tirar outra, usar várias; a câmera desliga ao usar, ao fechar e quando a página sai da
// frente; o que ela diz quando não dá; e nada vai para a IA antes de a pessoa mandar.
const { CHROME, pular, PRONTO, PNG_DA_IA, abrir, servir, ir, js, esperar, guardarChave, escolherArquivos, fila, streams } = require('./webDeMentira');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const wc = require('../src/webCommands');
const { Navegador } = require('../src/navegador');
const { criarSessao, dormir, TELAS } = require('./auditoriaPagina');
const CAMERAS = require('./fixtures/aoVivoFalso');

const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-camchat-'));
test.after(() => fs.rmSync(PASTA, { recursive: true, force: true }));
const FOTOS = process.env.GC_FOTOS; // (só para quem quer ver as telas: GC_FOTOS=pasta)
const foto = async (nav, nome) => { if (FOTOS) { await dormir(250); fs.writeFileSync(path.join(FOTOS, `${nome}.png`), Buffer.from((await nav.enviar('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } };
const DEITADO = Object.freeze({ nome: 'celular deitado', width: 740, height: 340, mobile: true });
const TODAS = [[TELAS.celular, 'light'], [TELAS.pequeno, 'dark'], [DEITADO, 'dark'], [TELAS.computador, 'dark'], [TELAS.computador, 'light'], [TELAS.celular, 'dark']];

const modo = (nav) => js(nav, '(document.querySelector(".tirar-foto") || { dataset: {} }).dataset.modo');
const noModo = (nav, qual) => esperar(nav, `document.querySelector(".tirar-foto[open]") && document.querySelector(".tirar-foto").dataset.modo === ${JSON.stringify(qual)}`);
const tocar = (nav, seletor) => js(nav, `document.querySelector(${JSON.stringify(seletor)}).click()`);
const acao = (nav, nome) => js(nav, `[...document.querySelectorAll('.tirar-foto button')].find((b) => b.textContent === ${JSON.stringify(nome)} && b.checkVisibility()).click()`);
const estado = (nav) => js(nav, 'document.querySelector(".foto-estado").textContent');
const abertas = (nav) => js(nav, 'window.__cameras.filter((c) => c.fluxo && c.fluxo.getVideoTracks()[0].readyState === "live").map((c) => c.lente)');
const menu = async (nav, qual) => { await tocar(nav, '#btn-anexar'); await tocar(nav, `#menu-anexar [data-o-que="${qual}"]`); };
/** Tira a foto. No instante em que ela aparece, já está pronta (nada de tela preta), e no lugar em que a imagem estava. */
const tirar = async (nav) => {
  await esperar(nav, '!document.querySelector(".foto-disparo").disabled && document.querySelector(".foto-video").videoWidth > 0');
  await dormir(120);
  const visto = await js(nav, `(async () => { const dlg = document.querySelector('.tirar-foto'); const cena = () => { const r = document.querySelector('.foto-cena').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); };
    const antes = cena(); const i = document.querySelector('.foto-tirada');
    const apareceu = new Promise((ok) => new MutationObserver(() => { if (dlg.dataset.modo === 'foto') ok([i.complete && i.naturalWidth > 0, cena() === antes]); }).observe(dlg, { attributes: true, attributeFilter: ['data-modo'] }));
    document.querySelector('.foto-disparo').click(); return [document.querySelector('.foto-video').paused, ...(await apareceu)]; })()`);
  assert.deepEqual(visto, [true, true, true], 'congelou no toque; a foto apareceu pronta; no mesmo lugar');
};
/** A cor da foto na tela, no meio e nas duas pontas: diz de que câmera ela é e se saiu espelhada. */
const cores = (nav) => js(nav, `(async () => { const i = document.querySelector('.foto-tirada'); await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
  const cor = (x) => { const [r, v, a] = g.getImageData(Math.round(x * c.width), 20, 1, 1).data; return r > 170 && v < 70 ? 'faixa' : v > r ? 'tras' : r > a ? 'frente' : '?'; };
  return { esquerda: cor(0.05), meio: cor(0.5), direita: cor(0.95), tamanho: [c.width, c.height] }; })()`);
const ultimas = (nav, n) => js(nav, `[...document.querySelectorAll('.anexo')].slice(-${n}).map((a) => [a.dataset.estado, a.querySelector('.anexo-nome').textContent.replace(/\\d/g, '0')])`);

async function noSite(t) {
  const pasta = fs.mkdtempSync(path.join(PASTA, 'proj-'));
  const vistos = [];
  const s = require('../src/site/servidor').criarServidorSite({
    pasta, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, log() {},
    conversar: async (texto, o) => { vistos.push({ texto, imagens: (o.imagens || []).map((i) => i.inlineData.mimeType) }); o.onText('Um muro.'); return { texto: 'Um muro.', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Um muro.' }] }] }; },
  });
  await new Promise((r) => { s.servidor.listen(0, '127.0.0.1', r); });
  t.after(() => s.servidor.close());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = criarSessao(nav);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `${CAMERAS}\nwindow.__escolhas = []; HTMLInputElement.prototype.click = function () { window.__escolhas.push([this.accept.split(',').slice(0, 3).join(','), this.getAttribute('capture')]); };` });
  await ses.emular(TELAS.celular, 'light');
  await ses.abrir(s.endereco('/chat'));
  return { nav, ses, vistos, pasta, conferir: async (onde) => assert.deepEqual(await ses.emTodas(TODAS, async (tela) => { await foto(nav, `${onde}-${tela.width}x${tela.height}`); return []; }), [], onde) };
}

test('o menu do clipe: abre no toque, anda com as setas, fecha com o Esc, com o toque fora e com o Tab, e cada opção abre a escolha certa', { skip: pular, timeout: 120000 }, async (t) => {
  const { nav, ses, conferir } = await noSite(t);
  const aberto = () => js(nav, '[!document.getElementById("menu-anexar").hidden, document.getElementById("btn-anexar").getAttribute("aria-expanded"), (document.activeElement.dataset || {}).oQue || document.activeElement.id]');
  assert.equal(await js(nav, 'performance.getEntriesByType("resource").some((r) => /tirar-foto/.test(r.name))'), false, 'a câmera não pesa na abertura da página');
  await tocar(nav, '#btn-anexar');
  assert.deepEqual(await aberto(), [true, 'true', 'camera']);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#menu-anexar button")].map((b) => b.textContent)'), ['Câmera', 'Fotos e vídeos', 'Documento', 'Áudio']);
  await conferir('menu');
  await ses.tecla('ArrowRight', 'ArrowRight', 39);
  assert.equal((await aberto())[2], 'fotos');
  await ses.tecla('ArrowLeft', 'ArrowLeft', 37);
  await ses.tecla('ArrowLeft', 'ArrowLeft', 37);
  assert.equal((await aberto())[2], 'audio', 'dá a volta');
  await ses.tecla('Escape', 'Escape', 27);
  assert.deepEqual(await aberto(), [false, 'false', 'btn-anexar']);
  await tocar(nav, '#btn-anexar');
  await js(nav, 'document.querySelector(".conversa").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))');
  assert.equal((await aberto())[0], false, 'tocar fora fecha');
  await tocar(nav, '#btn-anexar');
  await ses.tecla('Tab', 'Tab', 9);
  assert.equal((await aberto())[0], false, 'sair com o Tab fecha');
  await tocar(nav, '#btn-anexar');
  assert.equal(await js(nav, 'document.dispatchEvent(new CustomEvent("app-voltar", { cancelable: true }))'), false, 'o "voltar" do app é tratado aqui...');
  assert.deepEqual(await aberto(), [false, 'false', 'btn-anexar']);
  assert.equal(await js(nav, 'document.dispatchEvent(new CustomEvent("app-voltar", { cancelable: true }))'), true, '...e com o menu fechado, não');
  for (const [qual, aceita] of [['fotos', 'image/*,video/*'], ['documento', '.pdf,application/pdf,.docx'], ['audio', 'audio/*']]) {
    await menu(nav, qual);
    assert.deepEqual(await js(nav, 'window.__escolhas.pop()'), [aceita, null]);
    assert.equal((await aberto())[0], false);
  }
  // sem a câmera da página (um endereço sem https, por exemplo), a do aparelho
  await js(nav, 'Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined })');
  await menu(nav, 'camera');
  assert.deepEqual(await js(nav, '[window.__escolhas.pop(), document.getElementById("arquivo").hasAttribute("capture")]'), [['image/*', 'environment'], false]);
});

test('a câmera no chat: abre a de trás, vira, tira, confere, tira outra, usa várias, e desliga; a foto só vai quando a pessoa manda', { skip: pular, timeout: 180000 }, async (t) => {
  const { nav, vistos, pasta, conferir } = await noSite(t);
  await js(nav, 'window.__comLuz = ["tras"]');
  await menu(nav, 'camera');
  await noModo(nav, 'vivo');
  assert.deepEqual(await js(nav, '[window.__cameras.length, window.__cameras[0].facingMode, window.__cameras[0].width.ideal]'), [1, 'environment', 2560]);
  assert.equal(await js(nav, 'document.querySelector("meta[name=theme-color]").content'), '#05070d', 'a barra do celular fica da cor da câmera');
  assert.deepEqual(await js(nav, '[document.querySelector(".foto-ligada").checkVisibility(), document.activeElement.className, document.querySelector(".foto-video").classList.contains("espelho")]'), [true, 'foto-disparo', false]);
  await conferir('vivo');
  // a luz, só na câmera que tem
  await tocar(nav, '.foto-topo [aria-pressed]');
  await esperar(nav, 'document.querySelector(".foto-topo [aria-pressed]").getAttribute("aria-pressed") === "true"');
  assert.deepEqual(await js(nav, 'window.__luzes'), [true]);

  // virar: a da frente, como num espelho; a escolha fica para a próxima vez
  await acao(nav, 'Virar');
  await esperar(nav, 'document.querySelector(".foto-video").classList.contains("espelho") && document.querySelector(".tirar-foto").dataset.modo === "vivo"');
  assert.deepEqual([await abertas(nav), await js(nav, 'localStorage.getItem("gc-chat-camera")'), await js(nav, 'document.querySelector(".foto-topo [aria-pressed]").hidden')], [['frente'], 'user', true]);

  // a foto sai do lado certo (a faixa vermelha continua na esquerda)
  await tirar(nav);
  assert.deepEqual(await cores(nav), { esquerda: 'faixa', meio: 'frente', direita: 'frente', tamanho: [360, 640] });
  await conferir('tirada');
  await acao(nav, 'Tirar outra');
  assert.equal(await modo(nav), 'vivo');
  assert.equal(await js(nav, 'document.querySelectorAll(".anexo").length'), 0, 'a que não serviu não vai para lugar nenhum');

  // dois toques na imagem também viram
  await js(nav, 'for (const t of [0, 1]) document.querySelector(".foto-video").dispatchEvent(new PointerEvent("pointerup", { isPrimary: true, bubbles: true }))');
  await esperar(nav, '!document.querySelector(".foto-video").classList.contains("espelho") && document.querySelector(".tirar-foto").dataset.modo === "vivo"');
  assert.deepEqual(await abertas(nav), ['tras']);
  await tirar(nav);
  await acao(nav, 'Usar e tirar mais');
  assert.deepEqual([await modo(nav), await estado(nav), await abertas(nav)], ['vivo', '1 foto na mensagem.', ['tras']]);
  await tirar(nav);
  assert.equal((await cores(nav)).meio, 'tras');
  assert.equal(await estado(nav), '1 foto já está na mensagem.');
  await acao(nav, 'Usar a foto');
  await esperar(nav, '!document.querySelector(".tirar-foto").open && document.activeElement.id === "texto"');
  assert.deepEqual(await abertas(nav), [], 'usou: a câmera desligou');
  assert.notEqual(await js(nav, 'document.querySelector("meta[name=theme-color]").content'), '#05070d');
  await esperar(nav, 'document.querySelectorAll(".anexo[data-estado=pronto]").length === 2');
  assert.deepEqual((await ultimas(nav, 2)).map((x) => x[1]), ['foto-0000-00-00-000000.jpg', 'foto-0000-00-00-000000.jpg']);
  assert.deepEqual(await js(nav, '[document.getElementById("recebido-texto").textContent, ...[...document.querySelectorAll("#recebido-ideias button")].map((b) => b.textContent)]'),
    ['O que você quer saber destas fotos?', 'O que é isto?', 'Ler o texto', 'Resolver', 'Traduzir', 'É golpe?']);
  assert.equal(vistos.length, 0, 'nada foi para a IA');
  await tocar(nav, '#recebido-ideias button');
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await esperar(nav, `document.querySelectorAll(".msg-agente .acoes-msg:not([hidden])").length === 1 && ${PRONTO}`);
  assert.deepEqual(vistos.map((v) => [v.texto.split('\n')[0], v.imagens]), [['O que aparece nestas fotos?', ['image/jpeg', 'image/jpeg']]]);
  assert.equal(fs.readdirSync(path.join(pasta, 'midia-recebida')).filter((n) => /^foto-\d{4}-\d\d-\d\d-\d{6}.*\.jpg$/.test(n)).length, 2);

  // a próxima abre a de antes (a de trás, que foi a última)
  await menu(nav, 'camera');
  await noModo(nav, 'vivo');
  assert.deepEqual(await abertas(nav), ['tras']);
  await tocar(nav, '.foto-redondo');
  await esperar(nav, '!document.querySelector(".tirar-foto").open && document.activeElement.id === "btn-anexar"');
  assert.deepEqual([await abertas(nav), await js(nav, 'document.querySelectorAll(".anexo").length')], [[], 0]);
});

test('a câmera que não abre, a que demora, a única do aparelho e a página que sai da frente: diz o que houve, nunca fica ligada e deixa escolher uma foto pronta', { skip: pular, timeout: 180000 }, async (t) => {
  const { nav, ses, conferir } = await noSite(t);
  await js(nav, 'window.__negar = "camera"');
  await menu(nav, 'camera');
  await noModo(nav, 'erro');
  assert.match(await estado(nav), /^O navegador não deixou usar a câmera/);
  await conferir('erro');
  await js(nav, 'window.__negar = ""; window.__ocupada = 1');
  await acao(nav, 'Tentar de novo');
  await esperar(nav, '/ocupada: feche o outro app/.test(document.querySelector(".foto-estado").textContent)');
  await js(nav, 'window.__lentes = []');
  await acao(nav, 'Tentar de novo');
  await esperar(nav, '/Não achei uma câmera/.test(document.querySelector(".foto-estado").textContent)');
  await acao(nav, 'Escolher uma foto');
  await esperar(nav, '!document.querySelector(".tirar-foto").open');
  assert.deepEqual(await js(nav, 'window.__escolhas.pop()'), ['image/*,video/*', null]);

  // só uma câmera, num computador: sem o "Virar"
  await ses.emular(TELAS.computador, 'light');
  await js(nav, 'window.__lentes = [{ id: "webcam", nome: "Webcam" }]');
  await menu(nav, 'camera');
  await noModo(nav, 'vivo');
  await esperar(nav, 'getComputedStyle(document.querySelectorAll(".foto-lado")[1]).visibility === "hidden"');
  // a página saiu da frente: desliga e espera a pessoa ligar de novo
  await js(nav, 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden');
  assert.deepEqual([await modo(nav), await estado(nav), await abertas(nav), await js(nav, 'document.querySelector(".foto-ligada").checkVisibility()')], ['erro', 'A câmera desligou porque você saiu da página.', [], false]);
  await acao(nav, 'Tentar de novo');
  await noModo(nav, 'vivo');
  // com a foto já tirada, ela continua na tela com a câmera desligada; "Tirar outra" liga de novo
  await tirar(nav);
  await js(nav, 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden');
  assert.deepEqual([await modo(nav), await abertas(nav)], ['foto', []]);
  await acao(nav, 'Tirar outra');
  await noModo(nav, 'vivo');
  assert.deepEqual(await abertas(nav), ['webcam']);
  // fechada e aberta de novo no mesmo instante: o aviso de que fechou, que chega depois, não derruba a que abriu
  await js(nav, `document.querySelector('.foto-redondo').click(); document.getElementById('btn-anexar').click(); document.querySelector('#menu-anexar [data-o-que="camera"]').click()`);
  await dormir(300);
  await noModo(nav, 'vivo');
  assert.deepEqual(await abertas(nav), ['webcam']);
  await ses.tecla('Escape', 'Escape', 27);
  await esperar(nav, '!document.querySelector(".tirar-foto").open');
  assert.deepEqual(await abertas(nav), []);

  // fechar enquanto ela ainda abre: a que chega tarde desliga na hora
  await js(nav, 'window.__demoraDaCamera = 700');
  await menu(nav, 'camera');
  await esperar(nav, '(() => { const d = document.querySelector(".tirar-foto"); return d.open && d.dataset.modo === "abrindo"; })()');
  assert.equal(await estado(nav), 'Abrindo a câmera…');
  await tocar(nav, '.foto-redondo');
  await dormir(1000);
  assert.deepEqual([await abertas(nav), await js(nav, 'document.querySelector(".tirar-foto").open')], [[], false]);
  assert.deepEqual(await js(nav, 'window.__erros || []'), []);
});

/** Escolhe um arquivo de verdade, mexe nele no disco (`lido`: só depois de o navegador anotar a data dele) e só então o entrega à página. */
async function escolherEMexer(nav, arquivo, mexer, lido) {
  await js(nav, `window.__escolheu = false; document.getElementById('arquivo').addEventListener('change', (e) => { e.stopImmediatePropagation(); const f = e.target.files[0]; (${lido} ? f.arrayBuffer() : Promise.resolve()).then(() => { window.__escolheu = true; }); }, { capture: true, once: true })`);
  await escolherArquivos(nav, '#arquivo', arquivo);
  await esperar(nav, 'window.__escolheu');
  mexer(arquivo);
  await js(nav, 'document.getElementById("arquivo").dispatchEvent(new Event("change", { bubbles: true }))');
}

test('um arquivo que muda ou some depois da escolha: os dois sites dizem isso (e não "a conexão caiu", nem o inglês do navegador); escolhido de novo, vai', { skip: pular, timeout: 180000 }, async (t) => {
  const praia = path.join(PASTA, 'praia.png');
  fs.writeFileSync(praia, PNG_DA_IA);
  const base = await servir(t, wc.arquivosDaWeb());
  const web = await abrir(`${base}/web`, { largura: 390, altura: 844, celular: true });
  t.after(() => web.fechar());
  await guardarChave(web, base);
  await ir(web, `${base}/chat`);
  await esperar(web, PRONTO);
  const outraData = (f) => fs.utimesSync(f, new Date(), new Date(Date.now() + 120000)); // é o que a galeria do Android faz
  for (const [nav, mexer, aviso] of [[web, outraData, 'mudou depois que você escolheu: escolha de novo'], [(await noSite(t)).nav, fs.unlinkSync, 'está vazio ou saiu do lugar: escolha de novo']]) {
    await escolherEMexer(nav, praia, mexer, mexer === outraData);
    await esperar(nav, 'Boolean(document.querySelector(".anexo[data-estado=erro]"))');
    assert.equal(await js(nav, 'document.querySelector(".anexo-estado").textContent'), aviso);
    await js(nav, 'document.querySelector(".anexo-tirar").click()');
    fs.writeFileSync(praia, PNG_DA_IA);
    await escolherArquivos(nav, '#arquivo', praia);
    await esperar(nav, 'document.querySelectorAll(".anexo[data-estado=pronto]").length === 1');
    await js(nav, 'document.querySelector(".anexo-tirar").click()');
  }
});

test('na versão web: a foto da câmera vai para a IA do Gemini redesenhada, com a pergunta, e a mensagem cheia avisa', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t, wc.arquivosDaWeb());
  const nav = await abrir(`${base}/web`, { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: CAMERAS });
  await ir(nav, `${base}/chat`);
  await esperar(nav, PRONTO);
  await menu(nav, 'camera');
  await noModo(nav, 'vivo');
  await tirar(nav);
  await acao(nav, 'Usar a foto');
  await esperar(nav, 'document.querySelectorAll(".anexo[data-estado=pronto]").length === 1');
  assert.equal((await streams(nav)).length, 0);
  await fila(nav, { sse: ['É uma parede verde.'] });
  await js(nav, 'document.getElementById("texto").value = "o que é isto?"; document.getElementById("form").requestSubmit()');
  await esperar(nav, '/parede verde/.test(document.querySelector(".mensagens").innerText)', 30000);
  const partes = (await streams(nav)).at(-1).corpo.contents.at(-1).parts;
  assert.ok(partes.some((p) => p.inlineData && p.inlineData.mimeType === 'image/jpeg' && p.inlineData.data.startsWith('/9j/')));
  assert.ok(partes.some((p) => /foto-\d{4}-\d\d-\d\d-\d{6}\.jpg/.test(p.text || '')));
  // dez arquivos na mensagem: a câmera nem abre, e diz por quê
  await js(nav, `(() => { const dt = new DataTransfer(); for (let i = 0; i < 10; i++) dt.items.add(new File(['nota ' + i], 'nota' + i + '.txt', { type: 'text/plain' })); const a = document.getElementById('arquivo'); a.files = dt.files; a.dispatchEvent(new Event('change')); })()`);
  await esperar(nav, 'document.querySelectorAll(".anexo[data-estado=pronto]").length === 10', 30000);
  await menu(nav, 'camera');
  assert.equal(await js(nav, 'document.querySelector(".anexos-aviso").textContent'), 'No máximo 10 arquivos por mensagem.');
  assert.equal(await js(nav, 'document.querySelector(".tirar-foto").open'), false);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
