'use strict';
// v0.115.0: a voz ao vivo como uma ligação de verdade, na página real e num Chrome/Chromium de verdade, com o microfone, a
// câmera e o Google de mentira (tests/fixtures/aoVivoFalso.js): de quem é a vez, silenciar, virar a câmera, a conversa que
// não cai quando o Google troca de conexão, o que ele recusa, e o que fica na tela depois. Nunca foi testado com o Google
// de verdade.
const D = require('./webDeMentira'); // antes de tudo: ele cria a pasta pessoal do teste
const test = require('node:test');
const assert = require('node:assert/strict');
const { pular, CHAVE, HOME, abrir, servir, ir, js, esperar, clicar, guardarChave, pedidos } = D;
const FALSO = require('./fixtures/aoVivoFalso');
const A = require('./auditoriaPagina');

/** Um toque de verdade (o navegador só libera o som com um gesto da pessoa). */
async function tocar(nav, seletor) {
  const p = await js(nav, `(() => { const e = document.querySelector(${JSON.stringify(seletor)}); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await nav.enviar('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
}
const vez = (nav) => js(nav, 'document.getElementById("vez").textContent');
const status = (nav) => js(nav, 'document.getElementById("status").textContent');
const aVez = (nav, texto, ms) => esperar(nav, `document.getElementById("vez").textContent === ${JSON.stringify(texto)}`, ms);
const acessos = async (nav) => (await pedidos(nav)).filter((p) => p.url.endsWith('/auth_tokens')).length;
async function ligar(nav) {
  await tocar(nav, '#confirmar-free-tier');
  await tocar(nav, '#btn-comecar');
  await aVez(nav, 'Pode falar');
}
/** A página da versão web, com a chave guardada (ou sem), pronta para a ligação. */
async function pagina(t, { chave = true, celular = true } = {}) {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`, celular ? { largura: 390, altura: 780, celular: true } : {});
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete"');
  if (chave) await guardarChave(nav, base);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: FALSO });
  await ir(nav, `${base}/aovivo`);
  return { nav, base };
}
const semErros = async (nav) => assert.deepEqual(await js(nav, 'window.__erros'), []);

test('sem a chave, ou com o microfone negado: diz o que falta, não abre nada à toa e deixa tentar de novo', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav, base } = await pagina(t, { chave: false });
  assert.equal(await js(nav, 'document.getElementById("dito").hidden && document.getElementById("vez").hidden && document.querySelector(".doca").hidden'), true, 'antes da ligação, só o convite');
  await tocar(nav, '#confirmar-free-tier');
  await tocar(nav, '#btn-comecar');
  await esperar(nav, '/Falta a chave do Gemini/.test(document.getElementById("status").textContent)');
  assert.deepEqual(await js(nav, '[document.getElementById("link-chave").hidden, document.getElementById("link-chave").getAttribute("href"), __microfones.length, __ws.length]'), [false, '/web#chave', 0, 0], 'sem a chave, o microfone nem é pedido');
  assert.equal(await js(nav, 'document.getElementById("confirmar-free-tier").checked'), false);
  await guardarChave(nav, base);
  await ir(nav, `${base}/aovivo`);
  await js(nav, 'window.__negar = "microfone"');
  await tocar(nav, '#confirmar-free-tier');
  await tocar(nav, '#btn-comecar');
  await esperar(nav, 'document.getElementById("status").classList.contains("erro")');
  assert.match(await status(nav), /^Microfone bloqueado\. .*recarregue a página/);
  assert.equal(await js(nav, '__ws.length'), 0);
  assert.equal(await acessos(nav), 0, 'sem o microfone, nenhum acesso é pedido');
  await js(nav, 'window.__negar = ""');
  await ligar(nav);
  await clicar(nav, 'btn-parar');
  await semErros(nav);
});

test('de quem é a vez: a sua voz, a dela, falar por cima, o microfone desligado (que avisa o Google) e a escrita', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav } = await pagina(t);
  await js(nav, 'document.getElementById("sel-voz").value = "Kore"; document.getElementById("sel-voz").dispatchEvent(new Event("change"))');
  await ligar(nav);
  const s = await js(nav, '__ws[0].enviados[0].setup');
  assert.equal(s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.deepEqual([s.contextWindowCompression, s.sessionResumption], [{ slidingWindow: {} }, {}]);
  assert.equal(await js(nav, 'localStorage.getItem("gc-aovivo-voz")'), 'Kore', 'a voz escolhida fica para a próxima');
  await js(nav, '__volume(0.4)');
  await aVez(nav, 'Ouvindo você');
  assert.ok(await js(nav, 'Number(getComputedStyle(document.getElementById("cena")).getPropertyValue("--nivel")) > 0.2'), 'a esfera acompanha a voz');
  await js(nav, '__volume(0)');
  await aVez(nav, 'Pode falar');
  // ela fala: o rótulo muda e, no fim do som, volta; falar por cima cala na hora
  await js(nav, '__diz("ia", "Oi!", 0.6); __fimDaVez()');
  await aVez(nav, 'Gemini falando');
  await aVez(nav, 'Pode falar');
  await js(nav, '__diz("ia", "Uma resposta comprida", 30)');
  await aVez(nav, 'Gemini falando');
  await js(nav, '__ws[0].falar({ serverContent: { interrupted: true } })');
  await aVez(nav, 'Pode falar', 3000);
  // silenciar: o Google sabe que a fala acabou, e nada mais do microfone sai
  await clicar(nav, 'btn-mic');
  await aVez(nav, 'Microfone desligado');
  assert.deepEqual(await js(nav, '[document.getElementById("btn-mic").getAttribute("aria-pressed"), document.getElementById("btn-mic").textContent.trim(), __microfones[0].getAudioTracks()[0].enabled, __ws[0].enviados.filter((m) => m.realtimeInput && m.realtimeInput.audioStreamEnd).length]'), ['true', 'Silenciar', false, 1]);
  const antes = await js(nav, '__ws[0].enviados.length');
  await js(nav, '__volume(0.4); new Promise((ok) => setTimeout(ok, 500))');
  assert.equal(await js(nav, '__ws[0].enviados.length'), antes, 'com o microfone desligado, nenhum som sai');
  await js(nav, 'document.getElementById("texto").value = "e por escrito?"; document.getElementById("form").requestSubmit()');
  assert.deepEqual(await js(nav, '__ws[0].enviados.at(-1)'), { realtimeInput: { text: 'e por escrito?' } });
  await clicar(nav, 'btn-mic');
  await aVez(nav, 'Ouvindo você');
  await esperar(nav, '__ws[0].enviados.at(-1).realtimeInput.audio');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#falas .fala")].map((li) => li.textContent)'), ['GeminiOi!', 'GeminiUma resposta comprida', 'Vocêe por escrito?']);
  await clicar(nav, 'btn-parar');
  await semErros(nav);
});

test('a conversa não cai: o Google avisa que vai fechar, a página troca de conexão no silêncio e segue do mesmo ponto; o que a pessoa falou no meio vai junto', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav } = await pagina(t);
  await ligar(nav);
  await js(nav, '__diz("voce", "Meu nome é Ana."); __fimDaVez(); __ws[0].falar({ sessionResumptionUpdate: { newHandle: "ponto-1", resumable: true } }); __ws[0].falar({ sessionResumptionUpdate: { resumable: false } })');
  await esperar(nav, 'document.querySelectorAll("#falas .fala").length === 1');
  // enquanto ela fala, a troca espera
  await js(nav, '__diz("ia", "Oi, Ana!", 1.2); __ws[0].falar({ goAway: { timeLeft: "60s" } })');
  await aVez(nav, 'Gemini falando');
  assert.equal(await js(nav, '__ws.length'), 1);
  await esperar(nav, '__ws.length === 2');
  await aVez(nav, 'Pode falar');
  assert.deepEqual(await js(nav, '[__ws[0].fechada, __ws[1].enviados[0].setup.sessionResumption, __ws[1].url === __ws[0].url]'), [true, { handle: 'ponto-1' }, true]);
  assert.equal(await acessos(nav), 1, 'voltar a uma conversa não gasta outro acesso');
  assert.equal(await js(nav, 'document.querySelectorAll("#falas .fala").length'), 2, 'o que foi dito continua na tela');

  // uma queda sem aviso, no meio da fala da pessoa
  await js(nav, '__volume(0.4)');
  await aVez(nav, 'Ouvindo você');
  await js(nav, '__ws[1].cair()');
  await esperar(nav, '__ws.length === 3 && __ws[2].enviados.length > 1');
  assert.deepEqual(await js(nav, '__ws[2].enviados[0].setup.sessionResumption'), { handle: 'ponto-1' });
  assert.ok(await js(nav, '__ws[2].enviados[1].realtimeInput.audio.data.length > 0'), 'o som da troca não se perdeu');
  await js(nav, '__volume(0)');

  // nem o ponto de retomada serve: depois de duas tentativas, uma conversa nova recebe o que já foi dito, como informação
  await aVez(nav, 'Pode falar');
  await js(nav, '{ const agora = Date.now; Date.now = () => agora() + 6000; } new Promise((ok) => setTimeout(ok, 700))'); // firme há mais de cinco segundos: a conta das tentativas recomeça
  await js(nav, '__recusas.push("session expired", "session expired"); __ws[2].cair()');
  await aVez(nav, 'Retomando a conversa…');
  await esperar(nav, '/recebeu o que vocês já tinham dito/.test(document.getElementById("status").textContent)', 15000);
  const ultimo = await js(nav, '__ws.at(-1).enviados[0].setup');
  assert.deepEqual(ultimo.sessionResumption, {});
  assert.match(ultimo.systemInstruction.parts[0].text, /⟦Pessoa: Meu nome é Ana\.\nVocê: Oi, Ana!⟧/);
  assert.ok(await acessos(nav) > 1);
  await aVez(nav, 'Pode falar');
  await clicar(nav, 'btn-parar');
  assert.match(await vez(nav), /^Conversa encerrada · 0:\d\d$/);
  await semErros(nav);
});

test('o que o Google recusa: a voz que o modelo não tem, o que ele não conhece, e a cota no fim (que não insiste)', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav } = await pagina(t);
  await js(nav, 'const v = document.getElementById("sel-voz"); v.value = "Umbriel"; v.dispatchEvent(new Event("change")); __recusas.push("voice Umbriel is not available", "Unknown name contextWindowCompression")');
  await ligar(nav);
  const pediu = await js(nav, '__ws.map((w) => { const s = w.enviados[0].setup; return [Boolean(s.generationConfig.speechConfig), Boolean(s.contextWindowCompression)]; })');
  assert.deepEqual(pediu, [[true, true], [false, true], [false, false]], 'tira só o que foi recusado, uma coisa por vez');
  assert.match(await status(nav), /Esta voz não existe neste modelo/);
  await js(nav, '__ws.at(-1).cair("You exceeded your current quota")');
  await esperar(nav, '/a cota da sua chave para a voz ao vivo acabou/.test(document.getElementById("status").textContent)');
  await js(nav, 'new Promise((ok) => setTimeout(ok, 1300))');
  assert.equal(await js(nav, '__ws.length'), 3, 'sem cota, tentar de novo daria no mesmo');
  assert.deepEqual(await js(nav, '[document.getElementById("status").classList.contains("erro"), document.getElementById("btn-comecar").disabled, __microfones[0].getAudioTracks()[0].readyState]'), [true, false, 'ended'], 'o microfone fecha junto');
  // recusada logo de cara, com um motivo: diz por quê, sem laço
  await js(nav, '__recusas.push("API key revoked")');
  await tocar(nav, '#confirmar-free-tier');
  await tocar(nav, '#btn-comecar');
  await esperar(nav, '/O Gemini fechou a conexão: API key revoked/.test(document.getElementById("status").textContent)');
  assert.equal(await js(nav, '__ws.length'), 4);
  await semErros(nav);
});

const abertas = (nav) => js(nav, '__cameras.filter((c) => c.fluxo && c.fluxo.getVideoTracks()[0].readyState === "live").map((c) => c.lente)');
const naTela = (nav) => js(nav, '(() => { const p = document.getElementById("previa"); return [p.hidden, p.classList.contains("espelho"), p.classList.contains("virando")]; })()');
/** Espera a câmera pedida abrir de vez (a da frente aparece como num espelho). */
const vendo = (nav, lente) => esperar(nav, `(() => { const l = __cameras.filter((c) => c.fluxo && c.fluxo.getVideoTracks()[0].readyState === "live").map((c) => c.lente); const p = document.getElementById("previa"); return l.length === 1 && l[0] === ${JSON.stringify(lente)} && !p.hidden && !p.classList.contains("virando") && !document.getElementById("btn-camera").disabled; })()`);
const QUADROS = 'window.__ws.at(-1).enviados.map((e) => e.realtimeInput && e.realtimeInput.video).filter(Boolean)';
/** O último quadro que foi para a IA: o tamanho e que cor há na esquerda (a faixa vermelha da câmera falsa) e no meio. */
const ultimoQuadro = (nav) => js(nav, `(async () => {
  const i = new Image(); i.src = 'data:image/jpeg;base64,' + ${QUADROS}.at(-1).data; await i.decode();
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
  const g = c.getContext('2d'); g.drawImage(i, 0, 0);
  const cor = (x) => { const [r, v, a] = g.getImageData(Math.round(i.width * x), Math.round(i.height * 0.2), 1, 1).data; return r > 170 && v < 70 ? 'vermelho' : v > r + 30 ? 'verde' : r > v + 20 && v > a ? 'marrom' : [r, v, a].join(); };
  return [i.width, i.height, cor(0.04), cor(0.6)];
})()`);
const chegar = (nav, quantos) => js(nav, `(async () => { const antes = ${QUADROS}.length; const fim = Date.now() + 20000; while (${QUADROS}.length < antes + ${quantos} && Date.now() < fim) await new Promise((ok) => setTimeout(ok, 100)); return ${QUADROS}.length - antes >= ${quantos}; })()`);
/** Um toque (ou dois) com o dedo no meio da imagem. */
async function dedo(nav, vezes, espera = 60) {
  const p = await js(nav, '(() => { const b = document.getElementById("previa").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()');
  for (let i = 0; i < vezes; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, espera));
    await nav.enviar('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await nav.enviar('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
}

test('a câmera: vira de um lado para o outro (a da frente como espelho), um segundo toque não abre outra, e nada fica ligado depois', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav } = await pagina(t);
  await ligar(nav);
  assert.equal(await js(nav, 'document.getElementById("btn-gravar").hidden && document.getElementById("btn-virar").hidden'), true);
  await js(nav, `{ window.__oficinas = []; const W = window.Worker; window.Worker = class extends W { constructor(u) { super(u); this.eu = { u, aberta: true }; __oficinas.push(this.eu); } terminate() { this.eu.aberta = false; super.terminate(); } }; }`);
  await js(nav, 'window.__demoraDaCamera = 300; document.getElementById("btn-camera").click(); document.getElementById("btn-camera").click(); document.getElementById("btn-tela").click()');
  assert.equal(await status(nav), 'Abrindo a câmera…');
  await esperar(nav, '!document.getElementById("btn-virar").hidden');
  await js(nav, 'new Promise((ok) => setTimeout(ok, 400))');
  assert.equal(await js(nav, '__cameras.length'), 1, 'enquanto a primeira abre, os outros toques esperam');
  assert.deepEqual(await js(nav, '[__cameras[0].facingMode, document.getElementById("previa").classList.contains("espelho"), document.getElementById("btn-gravar").hidden]'), ['environment', false, false]);
  assert.equal(await js(nav, 'document.getElementById("btn-virar").textContent.trim()'), 'Virar a câmera', 'o nome está escrito (o "a câmera", só para quem ouve a tela)');
  // com a página ocupada o tempo todo (a esfera, o som), a IA continua vendo um quadro por segundo: ele é feito fora da página
  const chegaram = await js(nav, `(async () => { const antes = ${QUADROS}.length; const fim = performance.now() + 4200; await new Promise((ok) => { (function gastar() { const t = performance.now(); while (performance.now() - t < 15); if (t < fim) requestAnimationFrame(gastar); else ok(); })(); }); return [${QUADROS}.length - antes, ${QUADROS}.every((q) => q.mimeType === 'image/jpeg' && q.data.startsWith('/9j/'))]; })()`);
  assert.ok(chegaram[0] >= 3 && chegaram[1], JSON.stringify(chegaram));
  assert.deepEqual(await js(nav, '__oficinas'), [{ u: '/aovivo-quadro.js', aberta: true }]);
  assert.deepEqual(await ultimoQuadro(nav), [360, 640, 'vermelho', 'verde']);
  // enquanto vira, a imagem continua na cena, e o botão espera
  await clicar(nav, 'btn-virar');
  assert.equal(await status(nav), 'Virando a câmera…');
  assert.deepEqual([await naTela(nav), await js(nav, 'document.getElementById("btn-virar").disabled'), await abertas(nav)], [[false, false, true], true, []], 'a primeira fecha antes: o celular só abre uma por vez');
  await vendo(nav, 'frente');
  assert.deepEqual([await naTela(nav), await status(nav)], [[false, true, false], 'Agora a IA vê a câmera da frente.']);
  assert.deepEqual(await js(nav, '__cameras[1].facingMode'), { exact: 'user' });
  assert.equal(await chegar(nav, 1), true);
  assert.deepEqual(await ultimoQuadro(nav), [360, 640, 'vermelho', 'marrom'], 'a da frente é um espelho só na tela: a IA recebe do lado certo');
  // a de trás não abre (outro app usando): volta para a que estava, e diz
  await js(nav, 'window.__demoraDaCamera = 0; window.__quebradas = ["tras"]; document.getElementById("btn-virar").click()');
  await esperar(nav, '/continua a mesma/.test(document.getElementById("status").textContent)');
  assert.deepEqual([await naTela(nav), await abertas(nav)], [[false, true, false], ['frente']]);
  // gravando, a câmera não vira (o vídeo gravado pararia no meio)
  await js(nav, 'window.__quebradas = []; HTMLAnchorElement.prototype.click = function () { window.__baixado = this.download; }; document.getElementById("btn-gravar").click()');
  await esperar(nav, '!document.getElementById("indicador-gravacao").hidden');
  assert.equal(await js(nav, 'document.getElementById("btn-virar").disabled'), true);
  await dedo(nav, 2);
  await esperar(nav, '/Pare de gravar para virar a câmera/.test(document.getElementById("status").textContent)');
  await js(nav, 'new Promise((ok) => setTimeout(ok, 1200))');
  assert.deepEqual(await abertas(nav), ['frente']);
  await clicar(nav, 'btn-parar');
  await esperar(nav, '/^gemini-code-live-/.test(window.__baixado || "")');
  assert.deepEqual(await abertas(nav), []);
  assert.deepEqual(await js(nav, '[__oficinas.length, __oficinas.some((o) => o.aberta)]'), [3, false], 'cada câmera teve quem fizesse os quadros dela, e ele saiu junto');
  assert.equal(await js(nav, 'document.getElementById("previa").hidden && !document.getElementById("ligacao").classList.contains("com-video")'), true);
  // a pessoa negou: diz, e a conversa continua
  await ligar(nav);
  await js(nav, 'window.__negar = "camera"; document.getElementById("btn-camera").click()');
  await esperar(nav, '/Não deu para usar a câmera/.test(document.getElementById("status").textContent)');
  assert.equal(await vez(nav), 'Pode falar');
  // um navegador sem o VideoFrame, e um em que nada sai de fora da página: a IA vê a mesma coisa
  const deOutroJeito = async (falta) => {
    await js(nav, `window.__negar = ''; ${falta}; document.getElementById('btn-camera').click()`);
    assert.equal(await chegar(nav, 2), true, falta);
    assert.deepEqual(await ultimoQuadro(nav), [360, 640, 'vermelho', 'marrom'], falta);
  };
  await deOutroJeito('window.VideoFrame = undefined');
  assert.equal(await js(nav, '__oficinas.length'), 5, 'a primeira que não deu fechou, e a segunda continua');
  await clicar(nav, 'btn-camera');
  await deOutroJeito('window.Worker = class { postMessage() { setTimeout(() => this.onerror(new Event("error")), 10); } terminate() {} }');
  await semErros(nav);
});

test('virar a câmera com dois toques na imagem ou pedindo em voz alta; o lado fica lembrado, e um celular que demora a soltar a primeira não atrapalha', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav, base } = await pagina(t);
  await ligar(nav);
  await clicar(nav, 'btn-camera');
  await vendo(nav, 'tras');
  await esperar(nav, '!document.getElementById("btn-virar").hidden');
  // um toque só, ou dois devagar, não viram
  await dedo(nav, 1);
  await js(nav, 'new Promise((ok) => setTimeout(ok, 450))');
  await dedo(nav, 2, 450);
  assert.deepEqual([await js(nav, '__cameras.length'), await abertas(nav)], [1, ['tras']]);
  await js(nav, 'new Promise((ok) => setTimeout(ok, 450)).then(() => { window.__ocupada = 1; })');
  await dedo(nav, 2);
  await vendo(nav, 'frente');
  assert.equal(await js(nav, '__cameras.length'), 3, 'a câmera "em uso" ganha mais uma tentativa');
  // em voz alta, aos pedaços, como o Google manda; o resto da mesma fala não vira de novo
  await js(nav, '__diz("voce", "Gemini, vira a "); __diz("voce", "câmera, por favor.")');
  await vendo(nav, 'tras');
  await js(nav, '__diz("voce", " E me diz o que você vê."); new Promise((ok) => setTimeout(ok, 900))');
  assert.deepEqual([await js(nav, '__cameras.length'), await abertas(nav)], [4, ['tras']]);
  await js(nav, '__fimDaVez(); __diz("ia", "Vejo uma planta."); __fimDaVez(); __diz("voce", "O que tem perto da câmera?"); new Promise((ok) => setTimeout(ok, 900))');
  assert.equal(await js(nav, '__cameras.length'), 4, 'falar de câmera não vira a câmera');
  await js(nav, '__fimDaVez(); __diz("voce", "Usa a câmera de trás.")');
  await esperar(nav, '/já está vendo a câmera de trás/.test(document.getElementById("status").textContent)');
  await js(nav, '__fimDaVez(); __diz("voce", "Então muda para a câmera da frente")');
  await vendo(nav, 'frente');
  assert.equal(await js(nav, '__cameras.length'), 5);
  // desligou no meio da virada: a que abre depois fecha na hora
  await js(nav, 'window.__demoraDaCamera = 400; document.getElementById("btn-virar").click(); document.getElementById("btn-camera").click()');
  await js(nav, 'new Promise((ok) => setTimeout(ok, 700))');
  assert.deepEqual([await abertas(nav), await js(nav, 'document.getElementById("previa").hidden'), await js(nav, 'document.getElementById("btn-camera").getAttribute("aria-pressed")')], [[], true, 'false']);
  // sem a câmera ligada, a voz não liga nenhuma
  await js(nav, 'window.__demoraDaCamera = 0; window.__n = __cameras.length; __fimDaVez(); __diz("voce", "vira a câmera"); new Promise((ok) => setTimeout(ok, 900))');
  assert.equal(await js(nav, '__cameras.length === window.__n'), true);
  // o lado em que a pessoa deixou vale para a próxima vez, também noutro dia
  await clicar(nav, 'btn-camera');
  await vendo(nav, 'frente');
  await clicar(nav, 'btn-parar');
  await ir(nav, `${base}/aovivo`);
  await ligar(nav);
  await clicar(nav, 'btn-camera');
  await vendo(nav, 'frente');
  await clicar(nav, 'btn-parar');
  await semErros(nav);
});

test('no computador, "Virar" passa para a próxima webcam e lembra dela; com uma câmera só, o botão nem aparece', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav } = await pagina(t, { celular: false });
  const ids = ['a'.repeat(64), 'b'.repeat(64)];
  await js(nav, `window.__lentes = [{ id: '${ids[0]}', nome: 'Integrated Webcam' }, { id: '${ids[1]}', nome: 'USB Camera' }]`);
  await ligar(nav);
  await clicar(nav, 'btn-camera');
  await vendo(nav, ids[0]);
  await esperar(nav, '!document.getElementById("btn-virar").hidden');
  await js(nav, 'document.getElementById("btn-virar").focus()');
  await clicar(nav, 'btn-virar');
  await vendo(nav, ids[1]);
  assert.deepEqual([await naTela(nav), await status(nav), await js(nav, 'document.activeElement.id')], [[false, false, false], 'Agora a IA vê a outra câmera.', 'btn-virar'], 'o foco do teclado não se perde');
  await clicar(nav, 'btn-camera');
  await clicar(nav, 'btn-camera');
  await vendo(nav, ids[1]);
  // a webcam lembrada foi desligada da tomada: abre a que tem, e não há para onde virar
  await clicar(nav, 'btn-camera');
  await js(nav, `window.__lentes = [{ id: '${ids[0]}', nome: 'Integrated Webcam' }]`);
  await clicar(nav, 'btn-camera');
  await vendo(nav, ids[0]);
  await esperar(nav, 'document.getElementById("btn-virar").hidden');
  await js(nav, '__fimDaVez(); __diz("voce", "vira a câmera")');
  await esperar(nav, '/Só achei uma câmera neste aparelho/.test(document.getElementById("status").textContent)');
  assert.deepEqual(await abertas(nav), [ids[0]]);
  await clicar(nav, 'btn-parar');
  await semErros(nav);
});

test('dez minutos sem ninguém falar encerram a ligação; depois dela, o que foi dito pode ser copiado ou levado para o chat, e nada sai sem a pessoa mandar', { skip: pular, timeout: 90000 }, async (t) => {
  const { nav } = await pagina(t);
  await ligar(nav);
  await js(nav, '__diz("voce", "Como faço pão "); __diz("voce", "de queijo?"); __fimDaVez(); __diz("ia", "Com polvilho azedo."); __fimDaVez()');
  await esperar(nav, 'document.querySelectorAll("#falas .fala").length === 2');
  assert.equal(await js(nav, 'document.activeElement === document.body || document.getElementById("app").contains(document.activeElement)'), true);
  await js(nav, '{ const agora = Date.now; Date.now = () => agora() + 9.5 * 60000; } new Promise((ok) => setTimeout(ok, 900))');
  assert.equal(await vez(nav), 'Pode falar', 'nove minutos e meio ainda não');
  assert.match(await js(nav, 'document.getElementById("tempo").textContent'), /^9:3\d$/);
  await js(nav, '{ const agora = Date.now; Date.now = () => agora() + 60000; }');
  await esperar(nav, '/Dez minutos sem ninguém falar/.test(document.getElementById("status").textContent)');
  assert.match(await vez(nav), /^Conversa encerrada · 10:3\d$/);
  assert.deepEqual(await js(nav, '[__ws[0].fechada, __microfones[0].getAudioTracks()[0].readyState, scrollY]'), [true, 'ended', 0]);
  assert.deepEqual(await js(nav, '["btn-copiar", "btn-levar", "form", "btn-parar"].map((id) => document.getElementById(id).getClientRects().length > 0)'), [true, true, false, false]);
  const quantos = (await pedidos(nav)).length;
  await clicar(nav, 'btn-levar');
  await esperar(nav, 'location.pathname === "/chat" && document.getElementById("texto") && document.getElementById("texto").value !== ""');
  assert.equal(await js(nav, 'document.getElementById("texto").value'), 'Eu: Como faço pão de queijo?\nGemini: Com polvilho azedo.');
  assert.match(await js(nav, 'document.getElementById("recebido-texto").textContent'), /O que vocês disseram por voz está na caixa/);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#recebido-ideias button")].map((b) => b.textContent)'), ['Continuar', 'Resumir', 'O que ficou combinado']);
  assert.ok((await pedidos(nav)).filter((p) => p.url.includes('streamGenerateContent')).length === 0 && quantos > 0, 'nada foi mandado para a IA');
  await semErros(nav);
});

test('no site do aparelho: a mesma ligação com a chave de lá, só o Google na lista de quem a página alcança, e o caminho para a chave quando falta', { skip: pular, timeout: 90000 }, async (t) => {
  const { criarServidorSite } = require('../src/site/servidor');
  let estado = { chave: false };
  let pedidosDeAcesso = 0;
  const s = criarServidorSite({
    pasta: HOME, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }),
    acessoAoVivo: { estado: () => estado, pedir: async () => { pedidosDeAcesso++; return { token: 'auth_tokens/token-de-teste-123', modelo: 'gemini-4-live', versao: 'v1beta' }; } },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => { s.servidor.close(); s.servidor.closeAllConnections(); });
  const endereco = s.endereco('/aovivo');
  assert.match(endereco, /\/aovivo#t=/, 'o site abre esta página pelo comando também');
  const nav = await abrir(endereco);
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete" && window.GeminiAoVivo');
  // a lista de quem a página alcança (a CSP): o Google da voz, e mais ninguém
  const barrados = await js(nav, `new Promise((ok) => {
    const vistos = [];
    document.addEventListener('securitypolicyviolation', (e) => vistos.push(new URL(e.blockedURI).host));
    for (const h of ['generativelanguage.googleapis.com', 'espiao.example']) { try { new WebSocket('wss://' + h + '/x').onerror = () => {}; } catch {} }
    setTimeout(() => ok(vistos), 700);
  })`);
  assert.deepEqual(barrados, ['espiao.example']);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: FALSO });
  await js(nav, 'window.__paginaAntiga = true; location.reload()');
  await esperar(nav, '!window.__paginaAntiga && document.readyState === "complete" && window.GeminiAoVivo');
  await tocar(nav, '#confirmar-free-tier');
  await tocar(nav, '#btn-comecar');
  await esperar(nav, '/Falta a chave do Gemini/.test(document.getElementById("status").textContent)');
  assert.match(await js(nav, 'document.getElementById("link-chave").getAttribute("href")'), /^\/chaves#t=/);
  estado = { chave: false, semLink: true, motivo: 'O modo solo está ligado.' };
  await tocar(nav, '#confirmar-free-tier');
  await tocar(nav, '#btn-comecar');
  await esperar(nav, '/O modo solo está ligado/.test(document.getElementById("status").textContent)');
  assert.deepEqual([await js(nav, 'document.getElementById("link-chave").hidden'), pedidosDeAcesso, await js(nav, '__microfones.length')], [true, 0, 0]);
  estado = { chave: true };
  await ligar(nav);
  assert.equal(pedidosDeAcesso, 1);
  assert.ok(!(await js(nav, '__ws[0].url')).includes(CHAVE));
  // no computador, a tela também: e trocar uma pela outra não deixa as duas
  await clicar(nav, 'btn-tela');
  await esperar(nav, 'document.getElementById("btn-tela").getAttribute("aria-pressed") === "true"');
  await clicar(nav, 'btn-camera');
  await esperar(nav, 'document.getElementById("btn-camera").getAttribute("aria-pressed") === "true"');
  assert.equal(await js(nav, 'document.getElementById("btn-tela").getAttribute("aria-pressed")'), 'false');
  await clicar(nav, 'btn-parar');
  await semErros(nav);
});

test('a auditoria da página em cada momento da ligação: contraste, alvos, nomes, a tela pequena, a baixa e o teclado', { skip: pular, timeout: 150000 }, async (t) => {
  const { nav, base } = await pagina(t);
  const ses = A.criarSessao(nav);
  const achados = [];
  const { celular, pequeno, computador } = A.TELAS;
  const TELAS = [[celular, 'light'], [celular, 'dark'], [pequeno, 'light'], [{ ...celular, nome: 'celular baixo', height: 560 }, 'dark'],
    [computador, 'light'], [computador, 'dark'], [{ ...computador, nome: 'computador baixo', width: 1024, height: 600 }, 'light']];
  // na ligação a página não rola: o que está nela tem de caber na tela, e o que foi dito tem de sobrar para ler
  const cabe = () => js(nav, `(() => {
    if (!document.getElementById('app').classList.contains('em-ligacao')) return [];
    const fora = [...document.querySelectorAll('.doca button, #form, #vez, #tempo, #btn-virar')].filter((e) => e.getClientRects().length)
      .filter((e) => { const b = e.getBoundingClientRect(); return b.top < 0 || b.left < 0 || b.bottom > innerHeight + 0.5 || b.right > innerWidth + 0.5; }).map((e) => (e.id || e.className) + ' sai da tela');
    // a prévia é o que a IA vê: do tamanho da cena, com o quadro inteiro (nada dele escondido)
    const previa = document.getElementById('previa');
    if (!previa.hidden) {
      const p = previa.getBoundingClientRect(); const c = document.getElementById('cena').getBoundingClientRect();
      if (Math.abs(p.height - c.height) > 2 || p.top < c.top - 1 || getComputedStyle(previa).objectFit !== 'contain') fora.push('a prévia não mostra o quadro inteiro');
    }
    const sobra = document.getElementById('rolagem').clientHeight;
    return sobra < 60 ? [...fora, 'só ' + sobra + ' px para ler o que foi dito'] : fora;
  })()`);
  const olhar = async (nome) => { achados.push(...(await ses.emTodas(TELAS, cabe)).map((p) => `${nome}: ${p}`)); };
  await tocar(nav, '#btn-comecar');
  await esperar(nav, '/Confirme primeiro/.test(document.getElementById("status").textContent)');
  await olhar('sem confirmar');
  await ligar(nav);
  await js(nav, '__diz("voce", "Olha esta planta, por favor: as folhas estão amareladas."); __fimDaVez(); __diz("ia", "Oi! Quase sempre é água demais."); __fimDaVez(); document.getElementById("sobre").open = true');
  await olhar('na ligação');
  await js(nav, 'document.getElementById("sobre").open = false; document.getElementById("btn-camera").click()');
  await esperar(nav, '!document.getElementById("btn-virar").hidden');
  await clicar(nav, 'btn-mic');
  await olhar('com a câmera e o microfone desligado');
  await clicar(nav, 'btn-parar');
  await esperar(nav, '/^Conversa encerrada/.test(document.getElementById("vez").textContent)');
  await olhar('depois dela');
  assert.deepEqual(achados, []);
  assert.ok(base);
  await semErros(nav);
});
