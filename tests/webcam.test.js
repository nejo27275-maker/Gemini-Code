'use strict';
// tests/webcam.test.js (v0.107.0) — a webcam do computador (src/pc/webcam.js): quais existem e uma foto em cada sistema, com os
// programas de mentira. Com uma câmera de verdade (a virtual das máquinas do GitHub), tests/vozDeVerdade.test.js.
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-webcam-'));
process.env.HOME = casa;
process.env.USERPROFILE = casa;
test.after(() => fs.rmSync(casa, { recursive: true, force: true }));

const W = require('../src/pc/webcam');
const camera = require('../src/camera');
const { sistemaFalso } = require('./pcFalso');

// o que o ffmpeg escreve de verdade ao listar (sempre com erro no fim)
const DSHOW = ['[dshow @ 000001f0] "Integrated Camera" (video)', '[dshow @ 000001f0]   Alternative name "@device_pnp_\\\\?\\usb#vid_04f2&pid_b7be#global"', '[dshow @ 000001f0] "OBS Virtual Camera" (none)', '[dshow @ 000001f0]   Alternative name "@device_sw_{860BB310}\\{A3FCE0F5}"', '[dshow @ 000001f0] "Microfone (Realtek(R) Audio)" (audio)', '[dshow @ 000001f0]   Alternative name "@device_cm_{33D9A762}"', 'dummy: Immediate exit requested'].join('\r\n');
const DSHOW_ANTIGO = ['[dshow @ 03] DirectShow video devices (some may be both video and audio devices)', '[dshow @ 03]  "USB Cam"', '[dshow @ 03]     Alternative name "@device_pnp_x"', '[dshow @ 03] DirectShow audio devices', '[dshow @ 03]  "Microfone"', '[dshow @ 03]     Alternative name "@device_cm_y"'].join('\n');
const AVF = ['[AVFoundation indev @ 0x7f] AVFoundation video devices:', '[AVFoundation indev @ 0x7f] [0] FaceTime HD Camera', '[AVFoundation indev @ 0x7f] [1] Capture screen 0', '[AVFoundation indev @ 0x7f] AVFoundation audio devices:', '[AVFoundation indev @ 0x7f] [0] MacBook Pro Microphone', ': Input/output error'].join('\n');

test('webcam: quais existem — sem o microfone, sem a tela do Mac e sem a segunda entrada da mesma câmera no Linux', () => {
  assert.deepEqual(W.doDshow(DSHOW), [{ nome: 'Integrated Camera', id: '@device_pnp_\\\\?\\usb#vid_04f2&pid_b7be#global' }, { nome: 'OBS Virtual Camera', id: '@device_sw_{860BB310}\\{A3FCE0F5}' }]);
  assert.deepEqual(W.doDshow(DSHOW_ANTIGO), [{ nome: 'USB Cam', id: '@device_pnp_x' }]);
  assert.deepEqual(W.doAvfoundation(AVF), [{ nome: 'FaceTime HD Camera', id: '0' }]);
  assert.deepEqual([W.doDshow(''), W.doAvfoundation('')], [[], []]);
  const pasta = path.join(casa, 'video4linux');
  for (const [n, nome, indice] of [['video10', 'Outra', '0'], ['video0', 'Integrada: Integrada', '0'], ['video1', 'Integrada: Integrada', '1'], ['v4l-subdev0', 'x', '0']]) {
    fs.mkdirSync(path.join(pasta, n), { recursive: true });
    fs.writeFileSync(path.join(pasta, n, 'name'), `${nome}\n`);
    fs.writeFileSync(path.join(pasta, n, 'index'), `${indice}\n`);
  }
  assert.deepEqual(W.noLinux(pasta), [{ nome: 'Integrada: Integrada', id: '/dev/video0' }, { nome: 'Outra', id: '/dev/video10' }]);
  assert.deepEqual(W.noLinux(path.join(casa, 'nada')), []);
});

const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');
/** Programas que listam e fotografam; `ruins`: quantas tentativas de foto falham antes. */
function comCamera(plataforma, { tem, ruins = 0, erro = 'Could not set video options' } = {}) {
  const pasta = path.join(casa, 'video4linux');
  let faltam = ruins;
  const s = sistemaFalso(plataforma, {
    tem,
    responder(p) {
      if (p.arquivo === 'system_profiler') return JSON.stringify({ SPCameraDataType: [{ _name: 'FaceTime HD Camera' }, { _name: 'iPhone de Zé' }] });
      if (p.linha.includes('-list_devices')) return { codigo: 1, erro: plataforma === 'darwin' ? AVF : DSHOW };
      if (p.script && /FindAllAsync/.test(p.script)) return '[{"nome":"Integrated Camera","id":"\\\\\\\\?\\\\USB#1"}]';
      if (faltam > 0) { faltam -= 1; return { codigo: 1, erro }; }
      fs.writeFileSync(p.script ? JSON.parse(p.entrada).arquivo : p.args.at(-1), JPEG);
      return '';
    },
  });
  // as fotos tiradas (sem as consultas); a entrada do PowerShell chega depois
  return { ...s, pasta, fotos: () => s.feitos.filter((p) => !p.linha.includes('-list_devices') && p.arquivo !== 'system_profiler' && !/FindAllAsync/.test(p.script || '')) };
}
let n = 0;
const nova = () => path.join(casa, `foto-${n += 1}.jpg`);

test('webcam: a foto em cada sistema, depois de a luz acertar, e num arquivo novo', async () => {
  const caso = async (plataforma, tem, conferir, o = {}) => {
    const s = comCamera(plataforma, { tem, ...o });
    const saida = nova();
    const r = await W.fotografar(s.c, { saida, pasta: s.pasta, qual: o.qual });
    assert.deepEqual(fs.readFileSync(saida), JPEG);
    conferir(s.fotos().at(-1), r, s);
  };
  await caso('linux', ['ffmpeg'], (p, r) => { assert.deepEqual(p.args.slice(3, -8), ['-f', 'v4l2', '-video_size', '1280x720', '-i', '/dev/video0']); assert.deepEqual(p.args.slice(-8, -1), ['-ss', '1', '-frames:v', '1', '-q:v', '2', '-n']); assert.equal(r.camera, 'Integrada: Integrada'); });
  await caso('linux', ['fswebcam'], (p) => assert.deepEqual(p.args.slice(0, -1), ['-q', '-d', '/dev/video10', '--no-banner', '-r', '1280x720', '-S', '20']), { qual: '1' });
  await caso('darwin', ['imagesnap', 'system_profiler'], (p) => assert.deepEqual(p.args.slice(0, -1), ['-q', '-w', '1', '-d', 'iPhone de Zé']), { qual: 1 });
  await caso('darwin', ['ffmpeg'], (p) => assert.ok(p.args.join(' ').includes('-f avfoundation -video_size 1280x720 -framerate 30 -i 0:none')));
  // a câmera não tem esse tamanho: tenta com o dela
  await caso('win32', ['ffmpeg'], (p, r, s) => { assert.equal(s.fotos().length, 2); assert.ok(!p.args.includes('-video_size')); assert.equal(p.args[p.args.indexOf('-i') + 1], 'video=@device_pnp_\\\\?\\usb#vid_04f2&pid_b7be#global'); }, { ruins: 1 });
  // sem o ffmpeg, a do próprio Windows; e também quando ele não consegue
  await caso('win32', ['powershell.exe'], (p) => { assert.match(p.script, /CapturePhotoToStreamAsync/); assert.equal(JSON.parse(p.entrada).id, '\\\\?\\USB#1'); });
  await caso('win32', ['ffmpeg', 'powershell.exe'], (p) => assert.match(p.script, /MediaCapture/), { ruins: 2 });
  // nada fica na pasta temporária
  assert.deepEqual(fs.readdirSync(os.tmpdir()).filter((x) => x.startsWith('gemini-code-webcam-')), []);
});

test('webcam: quando não dá, o motivo e o caminho para resolver', async () => {
  const recusa = (s, o = {}) => W.fotografar(s.c, { saida: nova(), pasta: s.pasta, ...o });
  await assert.rejects(() => recusa(comCamera('linux', { tem: ['ffmpeg'] }), { qual: 5 }), /não achei a câmera 6: aqui há 2 \(Integrada: Integrada, Outra\)/);
  await assert.rejects(() => recusa(comCamera('linux', { tem: ['ffmpeg'] }), { pasta: path.join(casa, 'nada') }), /não achei uma webcam neste computador/);
  await assert.rejects(() => recusa(comCamera('linux', { tem: ['apt-get'] })), /falta um programa que tire a foto\. Instale com: sudo apt install ffmpeg/);
  await assert.rejects(() => recusa(comCamera('darwin', { tem: [] })), /Instale com: brew install imagesnap/);
  await assert.rejects(() => recusa(comCamera('linux', { tem: ['ffmpeg'], ruins: 9, erro: '/dev/video0: Device or resource busy' })), /outro programa está usando a câmera/);
  await assert.rejects(() => recusa(comCamera('linux', { tem: ['ffmpeg'], ruins: 9, erro: '/dev/video0: Permission denied' })), /usermod -aG video/);
  await assert.rejects(() => recusa(comCamera('win32', { tem: ['powershell.exe'], ruins: 9, erro: 'Acesso negado. [80070005]' })), /Configurações › Privacidade e segurança › Câmera/);
  await assert.rejects(() => recusa(comCamera('win32', { tem: ['powershell.exe'], ruins: 9, erro: 'algo estranho [80004005]' })), /a câmera não tirou a foto\. \(algo estranho/);
  // um arquivo que já existe nunca é trocado
  const saida = nova();
  fs.writeFileSync(saida, 'meu');
  await assert.rejects(() => recusa(comCamera('linux', { tem: ['ffmpeg'] }), { saida }), /EEXIST/);
  assert.equal(fs.readFileSync(saida, 'utf8'), 'meu');
});

test('câmera: no computador, "camera foto" usa a webcam, com um nome novo que termina em .jpg', async () => {
  const { c } = comCamera('win32', { tem: ['powershell.exe'] });
  const f = await camera.foto({ c, plataforma: 'win32', cwd: casa, saida: 'eu' });
  assert.equal(f, path.join(casa, 'eu.jpg'));
  assert.equal(await camera.foto({ c, plataforma: 'win32', cwd: casa, saida: 'eu.jpg' }), path.join(casa, 'eu-2.jpg'));
  await assert.rejects(() => camera.foto({ c, plataforma: 'win32', cwd: casa, saida: 'eu.png' }), /a foto sai em \.jpg/);
});
