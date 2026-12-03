'use strict';
// v0.67.0: o estúdio de música num Chrome/Chromium de verdade: pôr e tirar notas no quadriculado, compor um começo,
// tocar (o passo marcado anda), exportar WAV, MIDI e .json (o arquivo baixado é conferido), abrir um MIDI, copiar um
// instrumento de um áudio (a nota achada e o teclado de teste), ver uma música (os números e a melodia para o editor),
// recarregar sem perder a música, a música que a IA compõe ("Usar esta música") e o celular. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-musica-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const N = require('../src/site/publico/musica-nucleo');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// os erros da página e os downloads (o nome e os primeiros bytes do arquivo baixado)
const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason))); '
  // o Blob de cada endereço blob: (a CSP do site não deixa a página buscar um blob: com fetch: lemos o próprio Blob)
  + 'window.__blobs = new Map(); const __criar = URL.createObjectURL; URL.createObjectURL = (b) => { const u = __criar.call(URL, b); __blobs.set(u, b); return u; }; '
  + 'window.__baixados = []; const __clique = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { '
  + 'if (this.download && __blobs.has(this.href)) { const nome = this.download; __blobs.get(this.href).arrayBuffer().then((b) => __baixados.push({ nome, tamanho: b.byteLength, inicio: Array.from(new Uint8Array(b.slice(0, 4))), texto: nome.endsWith(".json") ? new TextDecoder().decode(b) : "" })); return; } '
  + 'return __clique.call(this); };';
async function abrir(url, { largura = 1280, altura = 900, celular = false } = {}) {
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
async function esperar(nav, expr, ms = 30000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* trocando de página */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const clicar = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).click()`);
const texto = (nav, id) => js(nav, `document.getElementById(${JSON.stringify(id)}).textContent`);
const est = (nav, expr) => js(nav, `(() => { const M = window.__musica; return ${expr}; })()`);
async function responder(nav, dialogo, valor) {
  await esperar(nav, `document.getElementById(${JSON.stringify(dialogo)}).open`);
  await js(nav, `document.querySelector('#${dialogo} button[value="${valor}"]').click()`);
}
async function arquivo(nav, seletor, caminho) {
  const doc = await nav.enviar('DOM.getDocument', { depth: -1 });
  const { nodeId } = await nav.enviar('DOM.querySelector', { nodeId: doc.root.nodeId, selector: seletor });
  await nav.enviar('DOM.setFileInputFiles', { nodeId, files: [caminho] });
}

async function subir(t, { conversar } = {}) {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({
    chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: conversar || (async () => ({ texto: '', historico: [] })),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  return s;
}

test('estúdio no navegador: notas, compor, tocar, exportar, abrir MIDI, copiar instrumento, ver música e recarregar', { skip: pular, timeout: 240000 }, async (t) => {
  const s = await subir(t);
  const nav = await abrir(s.endereco('/musica'));
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__musica && document.querySelectorAll(".celula").length > 0');
  assert.equal(await est(nav, 'M.est.musica.faixas.map((f) => f.instrumento).join()'), 'piano,bateria', 'começa com piano e bateria');

  // pôr e tirar uma nota (a nota ocupa 1 tempo = 4 passos)
  const celula = '.celula[data-p="0"][data-n="72"]';
  await js(nav, `document.querySelector('${celula}').click()`);
  assert.deepEqual(await est(nav, 'M.est.musica.faixas[0].notas'), [{ p: 0, d: 4, n: 72, v: 0.8 }]);
  assert.equal(await js(nav, `document.querySelector('${celula}').getAttribute('aria-pressed')`), 'true');
  assert.equal(await js(nav, 'document.querySelectorAll(".celula.continua").length'), 3, 'os outros 3 passos da nota');
  await js(nav, 'document.querySelector(\'.celula[data-p="2"][data-n="72"]\').click()');
  assert.equal(await est(nav, 'M.est.musica.faixas[0].notas.length'), 0, 'tocar no meio da nota também tira');

  // compor um começo (funk)
  await clicar(nav, 'btn-compor');
  await esperar(nav, 'document.getElementById("dlg-compor").open');
  await js(nav, 'document.getElementById("cp-estilo").value = "funk"; document.getElementById("cp-compassos").value = "4";');
  await js(nav, 'document.querySelector(\'#dlg-compor button[value="sim"]\').click()');
  await esperar(nav, 'window.__musica.est.musica.faixas.length === 4');
  assert.match(await texto(nav, 'subtitulo'), /^Funk em C · 130 bpm · 0:07$/);
  assert.equal(await js(nav, 'document.querySelectorAll("#faixas li").length'), 4);

  // tocar: o botão vira "Parar" e o passo tocado fica marcado no quadriculado
  await clicar(nav, 'btn-tocar');
  await esperar(nav, 'document.getElementById("btn-tocar").getAttribute("aria-pressed") === "true"');
  await esperar(nav, 'document.querySelectorAll(".celula.toca").length > 0');
  await clicar(nav, 'btn-tocar');
  assert.equal(await js(nav, 'document.getElementById("btn-tocar").getAttribute("aria-pressed")'), 'false');

  // exportar: WAV, MIDI e .json (o arquivo baixado é conferido)
  for (const [valor, fim] of [['wav', '.wav'], ['mid', '.mid'], ['json', '.musica.json']]) {
    await clicar(nav, 'btn-exportar');
    await responder(nav, 'dlg-exportar', valor);
    await esperar(nav, `window.__baixados.some((b) => b.nome.endsWith(${JSON.stringify(fim)}))`);
  }
  const baixados = await js(nav, 'window.__baixados');
  const wav = baixados.find((b) => b.nome.endsWith('.wav'));
  assert.equal(wav.nome, 'funk-em-c.wav');
  assert.deepEqual(wav.inicio, [82, 73, 70, 70], 'RIFF');
  assert.ok(wav.tamanho > 44100 * 4 * 7, 'uns 7 s de som estéreo');
  assert.deepEqual(baixados.find((b) => b.nome.endsWith('.mid')).inicio, [77, 84, 104, 100], 'MThd');
  const json = JSON.parse(baixados.find((b) => b.nome.endsWith('.json')).texto);
  assert.equal(N.validarMusica(json).faixas.length, 4);

  // abrir um MIDI (pergunta antes de trocar a música aberta)
  const midi = path.join(HOME, 'bossa.mid');
  fs.writeFileSync(midi, Buffer.from(N.midi(N.compor({ estilo: 'bossa', titulo: 'Bossa do teste', compassos: 2 }))));
  await arquivo(nav, '#m-abrir', midi);
  await responder(nav, 'dlg-confirmar', 'sim');
  await esperar(nav, 'window.__musica.est.musica.titulo === "Bossa do teste"');
  assert.equal(await est(nav, 'M.est.musica.bpm'), 120);

  // copiar instrumento: um violão em Lá 2, gravado num arquivo
  const violao = path.join(HOME, 'violao.wav');
  fs.writeFileSync(violao, Buffer.from(N.wav(N.renderizar(N.validarMusica({ bpm: 60, compassos: 1, faixas: [{ instrumento: 'violao', notas: [{ p: 1, d: 8, n: 45 }] }] }), { taxa: 44100 }))));
  await clicar(nav, 'aba-copiar');
  await arquivo(nav, '#c-arquivo', violao);
  await esperar(nav, '!document.getElementById("c-resultado").hidden');
  assert.match(await texto(nav, 'c-nota'), /^Lá 2/);
  assert.equal(await js(nav, 'document.querySelectorAll("#c-teclado .tecla").length'), 25);
  await js(nav, 'document.querySelectorAll("#c-teclado .tecla")[12].click()');
  await js(nav, 'document.getElementById("c-nome").value = "Meu violão"');
  await clicar(nav, 'btn-usar-amostra');
  assert.equal(await est(nav, 'M.est.musica.faixas.at(-1).instrumento + "/" + M.est.musica.faixas.at(-1).nome'), 'amostra/Meu violão');
  assert.equal(await js(nav, 'document.getElementById("aba-criar").getAttribute("aria-selected")'), 'true', 'volta para o editor');
  await js(nav, 'document.querySelector(\'.celula[data-p="0"][data-n="45"]\').click()');
  assert.equal(await est(nav, 'M.est.musica.faixas.at(-1).notas.length'), 1, 'o instrumento copiado recebe notas');

  // ver música: um áudio medido e a melodia levada para o editor
  const frase = N.validarMusica({ bpm: 100, compassos: 4, faixas: [{ instrumento: 'sintetizador', notas: N.lerMelodia('C5:4 D5:4 E5:4 F5:4 G5:8 E5:4 C5:4', 64) }] });
  const audio = path.join(HOME, 'frase.wav');
  fs.writeFileSync(audio, Buffer.from(N.wav(N.renderizar(frase, { taxa: 44100 }))));
  await clicar(nav, 'aba-ver');
  await arquivo(nav, '#v-arquivo', audio);
  await esperar(nav, 'document.querySelectorAll("#v-numeros div").length === 5', 60000);
  assert.match(await js(nav, 'document.getElementById("v-numeros").textContent'), /^Duração0:1\dVolume médio-\d+(\.\d)? dBPico-?\d+(\.\d)? dB/);
  await esperar(nav, '!document.getElementById("v-melodia").hidden');
  assert.match(await texto(nav, 'v-melodia-texto'), /^A melodia: 7 notas, de Dó 5 a Sol 5\. Começa com C5 D5 E5 F5 G5 E5 C5$/);
  const antesDaMelodia = await est(nav, 'M.est.musica.faixas.length');
  await clicar(nav, 'btn-v-melodia');
  assert.equal(await est(nav, 'M.est.musica.faixas.length'), antesDaMelodia + 1);
  assert.equal(await est(nav, 'M.est.musica.faixas.at(-1).notas.map((n) => n.n).join()'), '72,74,76,77,79,76,72');

  // recarregar: a música continua (guardada no navegador, validada ao abrir)
  const faixas = await est(nav, 'M.est.musica.faixas.length');
  await new Promise((r) => setTimeout(r, 500));
  await nav.enviar('Page.reload', {});
  await esperar(nav, 'window.__musica && document.querySelectorAll(".celula").length > 0');
  assert.equal(await est(nav, 'M.est.musica.faixas.length'), faixas);
  assert.equal(await est(nav, 'M.est.musica.faixas.find((f) => f.instrumento === "amostra").nome'), 'Meu violão');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('estúdio no navegador: a música que a IA compõe aparece com "Ouvir" e "Usar esta música"; e no celular cabe na tela', { skip: pular, timeout: 180000 }, async (t) => {
  const eventos = require('../src/musica/eventos');
  const proposta = N.compor({ estilo: 'lofi', titulo: 'Da IA', compassos: 2 });
  let pedido = null;
  const s = await subir(t, {
    conversar: async (texto, op) => {
      pedido = texto;
      eventos.mostrar({ musica: proposta });
      op.onText('Compus uma lo-fi para você.');
      return { texto: 'Compus uma lo-fi para você.', historico: [...op.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
    },
  });
  const nav = await abrir(s.endereco('/musica'), { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__musica && document.querySelectorAll(".celula").length > 0');
  // no celular: a página não passa da largura da tela (o quadriculado rola dentro da caixa dele)
  assert.ok(await js(nav, 'document.documentElement.scrollWidth <= innerWidth + 1'), 'sem rolagem para o lado na página');
  assert.ok(await js(nav, '(() => { const g = document.querySelector(".grade-rolagem"); return g.scrollWidth > g.clientWidth; })()'), 'o quadriculado rola dentro da caixa');
  // pôr uma nota antes, para o "Usar" perguntar
  await js(nav, 'document.querySelector(\'.celula[data-p="0"][data-n="60"]\').click()');
  await clicar(nav, 'btn-ia');
  await js(nav, 'document.querySelector(\'#ia-chips .chip\').click()');
  await esperar(nav, 'document.querySelector("#ia-lista .ia-proposta") !== null');
  assert.match(pedido, /\[estúdio de música aberto na página: a música/);
  assert.match(await js(nav, 'document.querySelector("#ia-lista .ia-proposta p").textContent'), /^Da IA — 4 faixas \(Bateria, Baixo, Piano elétrico, Piano elétrico\), 80 bpm, \d+ s$/);
  await esperar(nav, 'document.querySelector("#ia-lista .ia-msg.ia") !== null');
  const botoes = await js(nav, '[...document.querySelectorAll("#ia-lista .ia-proposta button")].map((b) => b.textContent)');
  assert.deepEqual(botoes, ['Ouvir', 'Usar esta música']);
  await js(nav, '[...document.querySelectorAll("#ia-lista .ia-proposta button")][1].click()');
  await responder(nav, 'dlg-confirmar', 'sim');
  await esperar(nav, 'window.__musica.est.musica.titulo === "Da IA"');
  assert.equal(await js(nav, 'document.getElementById("ia").hidden'), true, 'no celular, o painel da IA fecha para mostrar a música');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('estúdio no navegador: desfazer e refazer, repetir os compassos, e cantar uma melodia que vira notas', { skip: pular, timeout: 180000 }, async (t) => {
  const s = await subir(t);
  const nav = await abrir(s.endereco('/musica'));
  t.after(() => nav.fechar());
  await esperar(nav, 'window.__musica && document.querySelectorAll(".celula").length > 0');
  assert.equal(await js(nav, 'document.getElementById("ed-desfazer").disabled'), true, 'nada para desfazer ainda');

  // desfazer e refazer uma nota
  await js(nav, 'document.querySelector(\'.celula[data-p="0"][data-n="64"]\').click()');
  await js(nav, 'document.querySelector(\'.celula[data-p="4"][data-n="67"]\').click()');
  assert.equal(await est(nav, 'M.est.musica.faixas[0].notas.length'), 2);
  await clicar(nav, 'ed-desfazer');
  assert.deepEqual(await est(nav, 'M.est.musica.faixas[0].notas.map((n) => n.n)'), [64]);
  await js(nav, 'document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }))');
  assert.equal(await est(nav, 'M.est.musica.faixas[0].notas.length'), 0, 'Ctrl+Z desfaz também');
  await clicar(nav, 'ed-refazer');
  await clicar(nav, 'ed-refazer');
  assert.deepEqual(await est(nav, 'M.est.musica.faixas[0].notas.map((n) => n.n)'), [64, 67]);
  assert.equal(await js(nav, 'document.getElementById("ed-refazer").disabled'), true);

  // repetir: os compassos 1 e 2 (desta faixa) vão para o 3 e o 4
  await clicar(nav, 'ed-repetir');
  assert.deepEqual(await est(nav, 'M.est.musica.faixas[0].notas.map((n) => `${n.n}@${n.p}`)'), ['64@0', '67@4', '64@32', '67@36']);
  assert.equal(await est(nav, 'M.est.pagina'), 1, 'vai para os compassos copiados');
  assert.match(await texto(nav, 'ed-pagina'), /^Compasso 3–4 de 4$/);
  // de novo: a música cresce (até 64 compassos)
  await clicar(nav, 'ed-repetir');
  assert.equal(await est(nav, 'M.est.musica.compassos'), 6);
  await clicar(nav, 'ed-desfazer');
  assert.equal(await est(nav, 'M.est.musica.compassos'), 4, 'o desfazer volta o tamanho também');

  // compor e desfazer: a música de antes volta inteira
  await clicar(nav, 'btn-compor');
  await responder(nav, 'dlg-compor', 'sim');
  await responder(nav, 'dlg-confirmar', 'sim');
  await esperar(nav, 'window.__musica.est.musica.faixas.length === 4');
  await clicar(nav, 'ed-desfazer');
  assert.deepEqual(await est(nav, 'M.est.musica.faixas.map((f) => f.instrumento)'), ['piano', 'bateria']);

  // cantar uma melodia: o microfone (de mentira, aqui) grava a frase; a gravação para no toque e vira notas
  const frase = N.validarMusica({ bpm: 100, compassos: 4, faixas: [{ instrumento: 'sintetizador', notas: N.lerMelodia('E5:4 D5:4 C5:4 D5:4 E5:8 E5:8', 64) }] });
  const somDaFrase = N.paraMono(N.renderizar(frase, { taxa: 22050 }).canais, 22050);
  const wav = Buffer.from(N.wav({ canais: [somDaFrase.amostras], taxa: 22050 })).toString('base64');
  await js(nav, `(() => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(wav)}), (c) => c.charCodeAt(0));
    window.__microfone = 0;
    navigator.mediaDevices.getUserMedia = async () => { window.__microfone++; return { getTracks: () => [{ stop() { window.__microfone--; } }] }; };
    window.MediaRecorder = class { constructor() { this.mimeType = 'audio/wav'; } start() { this.ondataavailable({ data: new Blob([bytes], { type: 'audio/wav' }) }); } stop() { setTimeout(() => this.onstop && this.onstop(), 10); } };
  })()`);
  await clicar(nav, 'aba-ver');
  await clicar(nav, 'btn-cantar');
  await esperar(nav, '/^Gravando… 15/.test(document.getElementById("btn-cantar").textContent)');
  await clicar(nav, 'btn-cantar'); // parar antes
  await esperar(nav, '!document.getElementById("v-melodia").hidden', 60000);
  assert.equal(await texto(nav, 'v-nome'), 'Melodia cantada');
  assert.equal(await texto(nav, 'btn-cantar'), 'Cantar uma melodia (até 15 s)');
  assert.equal(await js(nav, 'window.__microfone'), 0, 'o microfone foi solto');
  assert.match(await texto(nav, 'v-melodia-texto'), /^A melodia: 6 notas, de Dó 5 a Mi 5\. Começa com E5 D5 C5 D5 E5 E5$/);
  await clicar(nav, 'btn-v-melodia');
  assert.equal(await est(nav, 'M.est.musica.faixas.at(-1).notas.map((n) => n.n).join()'), '76,74,72,74,76,76');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('estúdio no navegador (v0.86.0): a aba Efeitos faz o som no Web Worker, igual byte a byte ao do Node, e baixa o .wav', { skip: pular, timeout: 180000 }, async (t) => {
  const E = require('../src/site/publico/efeitos-nucleo');
  const hash = (b) => require('crypto').createHash('sha256').update(Buffer.from(b)).digest('hex');
  const s = await subir(t);
  const nav = await abrir(s.endereco('/musica'));
  t.after(() => nav.fechar());
  await esperar(nav, 'Boolean(window.EfeitosNucleo) && document.querySelectorAll("#ef-ideias .chip").length === 12');
  // quem cria Web Workers (o som tem de ser feito fora da tela)
  await js(nav, 'window.__workers = []; const __W = window.Worker; window.Worker = function (u, o) { __workers.push(String(u)); return new __W(u, o); }; true');
  await clicar(nav, 'aba-efeitos');
  assert.equal(await js(nav, 'document.getElementById("painel-efeitos").hidden'), false);
  assert.match(await texto(nav, 'ef-lista'), /^Sei fazer: chuva, trovão, .*grilos, passos, digitação, telefone, rio, buzina, ruído, tempestade \(chuva, vento e trovão\)\.$/);
  // escrito à mão, com os segundos no campo
  await js(nav, 'document.getElementById("ef-descricao").value = "sino"; document.getElementById("ef-segundos").value = "2"; document.getElementById("ef-form").requestSubmit(); true');
  await esperar(nav, '!document.getElementById("ef-resultado").hidden');
  assert.equal(await texto(nav, 'ef-nome'), 'Sino, 2 s');
  assert.equal(await texto(nav, 'status'), 'Pronto: sino, 2 s.');
  assert.deepEqual(await js(nav, 'window.__workers'), ['/efeitos-nucleo.js']);
  const daPagina = async () => js(nav, `(async () => { const b = await __blobs.get(document.getElementById('ef-audio').src).arrayBuffer();
    const h = await crypto.subtle.digest('SHA-256', b); return { tamanho: b.byteLength, hash: Array.from(new Uint8Array(h)).map((x) => x.toString(16).padStart(2, '0')).join('') }; })()`);
  const noNode = E.wavDoEfeito('sino', { segundos: 2 }).bytes;
  assert.deepEqual(await daPagina(), { tamanho: noNode.length, hash: hash(noNode) }, 'o mesmo WAV, byte a byte, que o "gemini-code media sound"');
  // baixar
  await clicar(nav, 'btn-ef-baixar');
  await esperar(nav, 'window.__baixados.length === 1');
  assert.deepEqual(await js(nav, 'window.__baixados[0]'), { nome: 'sino.wav', tamanho: noNode.length, inicio: [82, 73, 70, 70], texto: '' });
  // uma ideia pronta: um toque faz o som
  await js(nav, `[...document.querySelectorAll('#ef-ideias .chip')].find((b) => b.textContent === 'Passos correndo').click(); true`);
  await esperar(nav, 'document.getElementById("ef-nome").textContent === "Passos (170 bpm), 2 s"');
  assert.equal(await js(nav, 'document.getElementById("ef-descricao").value'), 'Passos correndo');
  await js(nav, 'document.getElementById("ef-segundos").value = ""; true');
  // o que não serve: o erro na linha de status, sem repetir o texto, e o último som continua lá
  await js(nav, 'document.getElementById("ef-descricao").value = "xyzzy plugh"; document.getElementById("ef-form").requestSubmit(); true');
  await esperar(nav, 'document.getElementById("status").classList.contains("erro")');
  assert.match(await texto(nav, 'status'), /^Não deu: não reconheci nenhum efeito na descrição\. Sem IA, sei fazer: /);
  assert.ok(!(await texto(nav, 'status')).includes('xyzzy'));
  assert.equal(await texto(nav, 'ef-nome'), 'Passos (170 bpm), 2 s');
  // no campo, o próprio navegador barra mais de 60 s (e nada muda)
  await js(nav, 'document.getElementById("ef-descricao").value = "bip"; document.getElementById("ef-segundos").value = "90"; document.getElementById("ef-form").requestSubmit(); true');
  assert.equal(await js(nav, 'document.getElementById("ef-segundos").validity.rangeOverflow'), true);
  assert.equal(await texto(nav, 'ef-nome'), 'Passos (170 bpm), 2 s');
  // escrito no texto, vale o limite, com o aviso junto do som
  await js(nav, 'document.getElementById("ef-segundos").value = ""; document.getElementById("ef-descricao").value = "bip, 90 segundos"; document.getElementById("ef-form").requestSubmit(); true');
  await esperar(nav, 'document.getElementById("ef-nome").textContent === "Bip, 60 s"');
  assert.equal(await texto(nav, 'ef-avisos'), 'um efeito tem de 0,1 a 60 segundos: usei 60.');
  assert.equal(await js(nav, 'document.getElementById("ef-avisos").hidden'), false);
  assert.deepEqual(await js(nav, 'window.__workers'), ['/efeitos-nucleo.js'], 'um Worker só, reaproveitado');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
