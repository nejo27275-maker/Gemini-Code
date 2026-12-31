'use strict';
// v0.104.0: o modo VTuber num Chrome/Chromium de verdade (o do CI). Sem o rastreador: o boneco segue o mouse, a galeria
// troca o boneco na hora, a descrição monta um boneco e a câmera não liga sozinha. Com o rastreador de verdade (baixado
// e conferido por hash; pulado sem internet): o MediaPipe carrega com a CSP da página, a "câmera" (um vídeo feito num
// canvas, no lugar da câmera) é lida quadro a quadro, o selo "Câmera ligada" aparece e desligar solta a câmera.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-vtuber-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// a "câmera": um canvas animado virando MediaStream (o Chrome sem câmera de verdade); conta quem parou as faixas
const ANTES = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason))); '
  + 'window.__pediuCamera = 0; window.__parou = 0; window.__pedidos = []; navigator.mediaDevices.getUserMedia = async (o) => { __pediuCamera++; __pedidos.push(o.video); '
  + 'const lado = (o.video.facingMode && o.video.facingMode.exact) || o.video.facingMode; '
  + 'const c = document.createElement("canvas"); c.width = 320; c.height = 240; const g = c.getContext("2d"); let n = 0; '
  + 'setInterval(() => { g.fillStyle = `hsl(${(n += 7) % 360} 60% 50%)`; g.fillRect(0, 0, 320, 240); }, 40); '
  + 'const s = c.captureStream(25); for (const t of s.getTracks()) { const stop = t.stop.bind(t); t.stop = () => { __parou++; stop(); }; t.getSettings = () => ({ facingMode: lado, deviceId: lado === "user" ? "frente" : "tras" }); } return s; }; '
  + 'navigator.mediaDevices.enumerateDevices = async () => ["frente", "tras"].map((deviceId) => ({ kind: "videoinput", deviceId, label: "" }));';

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
  throw new Error(`não aconteceu: ${expr}\nstatus: ${await js(nav, 'document.getElementById("status").textContent').catch(() => '?')}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}

async function abrirPagina(t) {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  // o rastreador precisa do WebGL, e o Chrome de uma máquina sem placa de vídeo não tem mais um por conta própria
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null, webgl: true });
  await nav.iniciar();
  t.after(() => nav.fechar());
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 800, height: 1000, deviceScaleFactor: 1, mobile: false });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: ANTES });
  await nav.abrir(s.endereco('/vtuber'));
  await esperar(nav, 'Boolean(window.__vtuber)');
  return nav;
}

test('VTuber sem o rastreador: a câmera não liga sozinha, o boneco segue o mouse, troca de boneco e monta pela descrição', { skip: pular, timeout: 120000 }, async (t) => {
  const nav = await abrirPagina(t);
  assert.equal(await js(nav, 'document.getElementById("camera-selo").hidden'), true);
  assert.equal(await js(nav, 'window.__pediuCamera'), 0, 'a câmera só com o toque');
  // o mouse à direita do palco: o boneco vira para a direita (yaw positivo)
  const r = await js(nav, 'JSON.stringify(document.getElementById("palco").getBoundingClientRect())').then(JSON.parse);
  await nav.enviar('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + r.width * 0.95, y: r.y + r.height / 2 });
  await esperar(nav, 'window.__vtuber.est.pose.yaw > 0.4');
  // a galeria: tocar no robô troca na hora
  await js(nav, 'document.querySelector(\'#galeria [data-avatar="byte"]\').click()');
  assert.equal(await js(nav, 'window.__vtuber.est.avatar.especie'), 'robo');
  assert.equal(await js(nav, 'document.querySelector(\'#galeria [data-avatar="byte"]\').getAttribute("aria-pressed")'), 'true');
  // a descrição
  await js(nav, 'document.getElementById("descricao").value = "coelha rosa com coroa"; document.getElementById("form-criar").requestSubmit()');
  assert.deepEqual(await js(nav, '[window.__vtuber.est.avatar.especie, window.__vtuber.est.avatar.acessorio]'), ['coelho', 'coroa']);
  assert.match(await js(nav, 'document.getElementById("entendido").textContent'), /^Montei: coelho, coroa, rosa\.$/);
  // ligar sem o rastreador: avisa como instalar e não pede a câmera
  await js(nav, 'document.getElementById("btn-camera").click()');
  await esperar(nav, '!document.getElementById("instalar").hidden');
  assert.equal(await js(nav, 'window.__pediuCamera'), 0);
  // a escolha fica guardada neste navegador
  await js(nav, 'window.__antes = true');
  await nav.eEsperar(() => nav.enviar('Page.reload', {}));
  await esperar(nav, '!window.__antes && Boolean(window.__vtuber)');
  assert.equal(await js(nav, 'window.__vtuber.est.avatar.especie'), 'coelho');
  assert.deepEqual(await js(nav, 'JSON.stringify(window.__erros)').then(JSON.parse), []);
});

test('VTuber: a placa de vídeo que falha a cada quadro passa o rastreador para o processador; se nem ele lê, a câmera desliga e a página diz', { skip: pular, timeout: 120000 }, async (t) => {
  // um rastreador de mentira no lugar do MediaPipe: sobe nos dois, e só lê os quadros onde este teste deixa
  const pasta = path.join(HOME, '.gemini-code', 'vtuber');
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'vision_bundle.mjs'), `export const FaceLandmarker = { createFromOptions: async (f, o) => {
    const onde = o.baseOptions.delegate;
    window.__subiu = [...(window.__subiu || []), onde];
    return { close() { window.__fechou = [...(window.__fechou || []), onde]; }, detectForVideo() { if (!window.__le.includes(onde)) throw new Error('sem ' + onde); window.__leu = onde; return { faceLandmarks: [] }; } };
  } };`);
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const nav = await abrirPagina(t);
  await js(nav, 'window.__le = ["CPU"]; window.__vtuber.est.alvo = { ...window.__vtuber.est.alvo, visto: true }; document.getElementById("btn-camera").click()');
  await esperar(nav, 'window.__leu === "CPU"');
  assert.deepEqual(await js(nav, '[window.__subiu, window.__fechou]'), [['GPU', 'CPU'], ['GPU']]);
  assert.equal(await js(nav, 'window.__vtuber.est.alvo.visto'), false);
  await esperar(nav, 'document.getElementById("status").textContent.startsWith("Pronto")');
  assert.equal(await js(nav, 'document.getElementById("camera-selo").hidden'), false, 'a câmera segue ligada');
  // v0.115.0: virar a câmera, com o rastreador e o boneco como estão (o "aparelho" daqui tem duas)
  await esperar(nav, '!document.getElementById("btn-virar").hidden');
  await js(nav, 'window.__leu = ""; window.__vtuber.est.neutro = { yaw: 1, pitch: 1 }; document.getElementById("btn-virar").click()');
  await esperar(nav, '!document.getElementById("btn-virar").disabled && window.__leu === "CPU"');
  assert.deepEqual(await js(nav, '[window.__pedidos.map((v) => v.facingMode), window.__parou, window.__vtuber.est.stream.getVideoTracks()[0].getSettings().deviceId, window.__vtuber.est.neutro.yaw === 1, window.__subiu.length, document.getElementById("camera-selo").hidden]'),
    [['user', { exact: 'environment' }], 1, 'tras', false, 2, false], 'a primeira soltou antes, e o "de frente" que era dela não vale para a outra');
  // agora nem o processador lê
  await js(nav, 'window.__le = []');
  await esperar(nav, 'document.getElementById("camera-selo").hidden');
  assert.match(await js(nav, 'document.getElementById("status").textContent'), /não conseguiu ler a câmera/);
  assert.ok(await js(nav, 'window.__parou') >= 1, 'a faixa da câmera foi parada');
  // um navegador sem o WebGL: a página diz o que fazer, e nem pede a câmera
  const antes = await js(nav, 'window.__pediuCamera');
  await js(nav, 'HTMLCanvasElement.prototype.getContext = ((de) => function (tipo, ...o) { return /^webgl/.test(tipo) ? null : de.call(this, tipo, ...o); })(HTMLCanvasElement.prototype.getContext); document.getElementById("btn-camera").click()');
  await esperar(nav, '/sem o WebGL.*aceleração gráfica/.test(document.getElementById("status").textContent)');
  assert.deepEqual(await js(nav, '[window.__pediuCamera, document.getElementById("camera-selo").hidden, document.getElementById("instalar").hidden, document.getElementById("btn-camera").disabled]'), [antes, true, true, false]);
  assert.deepEqual(await js(nav, 'JSON.stringify(window.__erros)').then(JSON.parse), []);
});

test('VTuber com o rastreador de verdade: o MediaPipe carrega com a CSP da página e lê a câmera; desligar solta a câmera', { skip: pular, timeout: 300000 }, async (t) => {
  const I = require('../src/vtuber/instalar');
  try {
    await I.instalar();
  } catch (e) {
    t.skip(`sem baixar o rastreador aqui: ${e.message}`);
    return;
  }
  const nav = await abrirPagina(t);
  await js(nav, 'document.getElementById("btn-camera").click()');
  await esperar(nav, '!document.getElementById("camera-selo").hidden', 120000);
  assert.equal(await js(nav, 'window.__pediuCamera'), 1);
  assert.equal(await js(nav, 'Boolean(window.__vtuber.est.rastreador)'), true, 'o FaceLandmarker subiu');
  // os quadros da "câmera" passam pelo rastreador (sem rosto no vídeo: o boneco fica neutro, sem erro)
  await esperar(nav, 'window.__vtuber.est.ultimoQuadro > 0.5', 60000);
  assert.equal(await js(nav, 'window.__vtuber.est.alvo.visto'), false);
  await js(nav, 'document.getElementById("btn-camera").click()');
  await esperar(nav, 'document.getElementById("camera-selo").hidden');
  assert.ok(await js(nav, 'window.__parou') >= 1, 'a faixa da câmera foi parada');
  assert.deepEqual(await js(nav, 'JSON.stringify(window.__erros)').then(JSON.parse), []);
});
