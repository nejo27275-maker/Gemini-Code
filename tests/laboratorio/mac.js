'use strict';
// Laboratório temporário (sai no próximo commit): qual jeito de digitar um texto com acento funciona no Mac, os botões do Chrome e
// o microfone.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pc = require('../../src/computador');

const c = pc.preparado();
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const TEXTO = 'ação ç -x $(id) 😀 100%';
const jxa = (codigo, ...args) => { const antes = Date.now(); const r = spawnSync('osascript', ['-l', 'JavaScript', '-e', codigo, ...args], { encoding: 'utf8', timeout: 30000 }); return `${r.status} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}`.slice(0, 1500) + ` (${Date.now() - antes} ms)`; };
const osa = (linhas, ...args) => { const r = spawnSync('osascript', [...linhas.flatMap((l) => ['-e', l]), ...args], { encoding: 'utf8', timeout: 20000 }); return `${r.status} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}`.slice(0, 300); };

const porEvento = (por) => `ObjC.import('CoreGraphics'); ObjC.import('Foundation'); ObjC.import('AppKit'); ObjC.import('stdlib');
${por.antes || ''}
function run(argv) {
  const t = argv[0].slice(2); const l = Array.from(t); const dito = [];
  for (let i = 0; i < l.length; i += 8) {
    const letras = l.slice(i, i + 8).join('');
    for (const desce of [true, false]) {
      const e = $.CGEventCreateKeyboardEvent($(), 0, desce); $.CGEventSetFlags(e, 0);
      try { ${por.corpo} } catch (x) { dito.push(String(x)); }
      $.CGEventPost(0, e); delay(0.01);
    }
  }
  return dito.slice(0, 2).join(' | ');
}`;
const LIGA = (tipos) => `ObjC.bindFunction('CGEventKeyboardSetUnicodeString', ['void', ${JSON.stringify(tipos)}]);`;
const DADOS = 'const d = $(letras).dataUsingEncoding($.NSUTF16LittleEndianStringEncoding);';
const JEITOS = {
  'como está hoje': () => jxa(porEvento({ antes: LIGA(['id', 'unsigned long', 'void *']), corpo: `${DADOS} $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);` }), `T:${TEXTO}`),
  'sem ligar, texto do JS': () => jxa(porEvento({ corpo: '$.CGEventKeyboardSetUnicodeString(e, letras.length, letras);' }), `T:${TEXTO}`),
  'sem ligar, NSString': () => jxa(porEvento({ corpo: '$.CGEventKeyboardSetUnicodeString(e, letras.length, $(letras));' }), `T:${TEXTO}`),
  'sem ligar, lista de números': () => jxa(porEvento({ corpo: '$.CGEventKeyboardSetUnicodeString(e, letras.length, letras.split("").map((x) => x.charCodeAt(0)));' }), `T:${TEXTO}`),
  'sem ligar, bytes': () => jxa(porEvento({ corpo: `${DADOS} $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);` }), `T:${TEXTO}`),
  'pointer, bytes': () => jxa(porEvento({ antes: LIGA(['id', 'unsigned long', 'pointer']), corpo: `${DADOS} $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);` }), `T:${TEXTO}`),
  'unsigned short *, bytes': () => jxa(porEvento({ antes: LIGA(['void *', 'unsigned long', 'unsigned short *']), corpo: `${DADOS} $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);` }), `T:${TEXTO}`),
  'void * e void *': () => jxa(porEvento({ antes: LIGA(['void *', 'unsigned long', 'void *']), corpo: `${DADOS} $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);` }), `T:${TEXTO}`),
  'malloc + getCharacters': () => jxa(porEvento({ corpo: 'const p = $.malloc(letras.length * 2 + 2); $(letras).getCharacters(p); $.CGEventKeyboardSetUnicodeString(e, letras.length, p);' }), `T:${TEXTO}`),
  mutableBytes: () => jxa(porEvento({ corpo: 'const m = $.NSMutableData.dataWithLength(letras.length * 2 + 2); $(letras).getCharacters(m.mutableBytes); $.CGEventKeyboardSetUnicodeString(e, letras.length, m.mutableBytes);' }), `T:${TEXTO}`),
  'Ref com índices': () => jxa(porEvento({ corpo: "const r = Ref('unsigned short'); for (let k = 0; k < letras.length; k++) r[k] = letras.charCodeAt(k); $.CGEventKeyboardSetUnicodeString(e, letras.length, r);" }), `T:${TEXTO}`),
  NSEvent: () => jxa(`ObjC.import('AppKit'); ObjC.import('CoreGraphics');
function run(argv) {
  const l = Array.from(argv[0].slice(2)); const dito = [];
  for (let i = 0; i < l.length; i += 8) for (const tipo of [10, 11]) {
    const letras = l.slice(i, i + 8).join('');
    try {
      const n = $.NSEvent.keyEventWithTypeLocationModifierFlagsTimestampWindowNumberContextCharactersCharactersIgnoringModifiersIsARepeatKeyCode(tipo, $.NSMakePoint(0, 0), 0, 0, 0, $(), $(letras), $(letras), false, 0);
      $.CGEventPost(0, n.CGEvent);
    } catch (x) { dito.push(String(x)); }
    delay(0.01);
  }
  return dito.slice(0, 2).join(' | ');
}`, `T:${TEXTO}`),
  'NSEvent, uma por vez': () => jxa(`ObjC.import('AppKit'); ObjC.import('CoreGraphics');
function run(argv) {
  const l = Array.from(argv[0].slice(2)); const dito = [];
  for (const letra of l) for (const tipo of [10, 11]) {
    try { $.CGEventPost(0, $.NSEvent.keyEventWithTypeLocationModifierFlagsTimestampWindowNumberContextCharactersCharactersIgnoringModifiersIsARepeatKeyCode(tipo, $.NSMakePoint(0, 0), 0, 0, 0, $(), $(letra), $(letra), false, 0).CGEvent); } catch (x) { dito.push(String(x)); }
    delay(0.01);
  }
  return dito.slice(0, 2).join(' | ');
}`, `T:${TEXTO}`),
  'AXSelectedText direto': () => jxa(`ObjC.import('AppKit'); ObjC.import('ApplicationServices');
function run(argv) {
  const app = $.AXUIElementCreateApplication($.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier);
  const r = Ref(); const n = $.AXUIElementCopyAttributeValue(app, $('AXFocusedUIElement'), r); if (n) return 'foco ' + n;
  return 'pôs ' + $.AXUIElementSetAttributeValue(ObjC.castRefToObject(r[0]), $('AXSelectedText'), $(argv[0].slice(2)));
}`, `T:${TEXTO}`),
  'AXValue direto': () => jxa(`ObjC.import('AppKit'); ObjC.import('ApplicationServices');
function run(argv) {
  const app = $.AXUIElementCreateApplication($.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier);
  const r = Ref(); const n = $.AXUIElementCopyAttributeValue(app, $('AXFocusedUIElement'), r); if (n) return 'foco ' + n;
  return 'pôs ' + $.AXUIElementSetAttributeValue(ObjC.castRefToObject(r[0]), $('AXValue'), $(argv[0].slice(2)));
}`, `T:${TEXTO}`),
  'copiar e colar': () => osa(['on run argv', 'set the clipboard to (text 3 thru -1 of item 1 of argv)', 'delay 0.1', 'tell application "System Events" to keystroke "v" using command down', 'delay 0.3', 'end run'], `T:${TEXTO}`),
  keystroke: () => osa(['on run argv', 'tell application "System Events" to keystroke (text 3 thru -1 of item 1 of argv)', 'end run'], `T:${TEXTO}`),
};
const cronometro = async (nome, f) => { const antes = Date.now(); let r; try { r = await f(); } catch (e) { r = `ERRO ${e.message}`; } console.log(`LAB ${nome} (${Date.now() - antes} ms): ${(typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 2500)}`); return r; };

(async () => {
  const saida = path.join(os.tmpdir(), 'lab.txt');
  const p = spawn('osascript', ['-l', 'JavaScript', path.join(__dirname, '..', 'fixtures', 'janela', 'mac.js'), saida], { stdio: 'ignore' });
  const daJanela = async (re = /Cadastro do teste/) => (await c.fazer('janelas')).find((j) => re.test(j.titulo));
  const esperar = async (re) => { let j = null; for (let i = 0; i < 60 && !j; i++) { await espera(500); j = await daJanela(re).catch((e) => { console.log('janelas:', e.message); return null; }); } return j; };
  let j = await esperar(/Cadastro do teste/);
  console.log('LAB janela', JSON.stringify(j));
  await c.fazer('focar', j.id);
  const campoNome = async () => (await c.fazer('elementos', await daJanela(), 100)).itens.find((i) => i.nome === 'Nome' && i.tipo === 'TextField');
  await cronometro('elementos', () => c.fazer('elementos', j, 100));
  await cronometro('elementos da frente', () => c.fazer('elementos', null, 100));
  for (const [nome, digitar] of Object.entries(JEITOS)) {
    try {
      const campo = await campoNome();
      await c.fazer('clicar', campo.x + 100, campo.y + 10, { botao: 1 });
      await espera(200);
      await c.fazer('teclas', ['cmd'], 'a'); await c.fazer('teclas', [], 'delete');
      await espera(200);
      const dito = digitar();
      await espera(400);
      const depois = await campoNome();
      console.log(`LAB ${depois.valor === TEXTO ? 'CERTO ' : 'errado'} ${nome}: ${JSON.stringify(depois.valor)} ${dito}`);
    } catch (e) { console.log(`LAB falhou ${nome}: ${e.message}`); }
  }
  p.kill();
  // outros programas: a lista sai? em quanto tempo?
  spawnSync('open', ['-a', 'Finder', os.homedir()]); await espera(2500);
  await cronometro('Finder', async () => { const r = await c.fazer('elementos', null, 250); return `${r.itens.length} itens ${JSON.stringify(r).slice(0, 1800)}`; });
  const html = path.join(os.tmpdir(), 'formulario.html');
  fs.writeFileSync(html, '<!doctype html><meta charset=utf-8><title>Formulário de teste</title><h1>Olá</h1><label>Nome <input id=n></label><label>Senha <input type=password value=segredo></label><button>Enviar</button><a href="#x">Um link</a>');
  spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [`--user-data-dir=${path.join(os.tmpdir(), 'perfil')}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', `file://${html}`], { stdio: 'ignore', detached: true }).unref();
  j = await esperar(/Formulário de teste/);
  console.log('LAB Chrome', JSON.stringify(j));
  if (j) {
    await c.fazer('focar', j.id); await espera(1500);
    const ver = async () => { const r = await c.fazer('elementos', j, 250); return `${r.itens.length} itens; da página: ${JSON.stringify(r.itens.filter((i) => /Nome|Senha|Enviar|link|Olá/.test(i.nome + i.valor)))}`; };
    await cronometro('Chrome 1', ver); await espera(1500); await cronometro('Chrome 2', ver);
    const por = (nome) => jxa(`ObjC.import('ApplicationServices'); function run(argv) { const app = $.AXUIElementCreateApplication(Number(argv[0])); const r = Ref(); $.AXUIElementCopyAttributeValue(app, $('AXRole'), r); return $.AXUIElementSetAttributeValue(app, $('${nome}'), $.kCFBooleanTrue); }`, String(j.pid));
    console.log('LAB AXManualAccessibility', por('AXManualAccessibility')); await espera(1500); await cronometro('Chrome 3', ver);
    console.log('LAB AXEnhancedUserInterface', por('AXEnhancedUserInterface')); await espera(2500); await cronometro('Chrome 4', ver);
  }
  const ver = (cmd, args, tam = 1500) => { const antes = Date.now(); const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 180000 }); console.log(`LAB $ ${cmd} ${args.join(' ').slice(0, 90)} (${Date.now() - antes} ms)\n${`${r.stdout || ''}${r.stderr || ''}${r.error || ''}`.slice(-tam)}`); };
  // um cabo de som virtual, para o microfone ouvir o que o computador fala
  ver('/bin/sh', ['-c', 'brew install --cask blackhole-2ch && sudo killall coreaudiod; sleep 3; system_profiler SPAudioDataType | grep -E "^ {8}[A-Z]|Default|Channels|Rate"']);
  const padrao = `ObjC.import('CoreAudio'); ObjC.import('Foundation'); function run() { return 'ok'; }`;
  console.log('LAB CoreAudio', jxa(padrao));
  // gravar o microfone sem nada instalado: o AVAudioRecorder, que também mede o volume
  const wav = path.join(os.tmpdir(), 'mic.wav');
  const fala = spawn('say', ['-v', 'Luciana', 'Olá, este é um teste do microfone do computador.'], { stdio: 'ignore' });
  console.log('LAB gravador', jxa(`ObjC.import('AVFAudio'); ObjC.import('AVFoundation'); ObjC.import('Foundation');
function run(argv) {
  const dito = [];
  const s = $.NSMutableDictionary.alloc.init;
  s.setObjectForKey($.NSNumber.numberWithInt(1819304813), $('AVFormatIDKey')); s.setObjectForKey($.NSNumber.numberWithDouble(16000), $('AVSampleRateKey'));
  s.setObjectForKey($.NSNumber.numberWithInt(1), $('AVNumberOfChannelsKey')); s.setObjectForKey($.NSNumber.numberWithInt(16), $('AVLinearPCMBitDepthKey'));
  s.setObjectForKey($.NSNumber.numberWithBool(false), $('AVLinearPCMIsFloatKey')); s.setObjectForKey($.NSNumber.numberWithBool(false), $('AVLinearPCMIsBigEndianKey'));
  const erro = Ref();
  const g = $.AVAudioRecorder.alloc.initWithURLSettingsError($.NSURL.fileURLWithPath($(argv[0])), s, erro);
  if (g.isNil()) return 'sem gravador: ' + ObjC.unwrap(erro[0].localizedDescription);
  g.meteringEnabled = true;
  dito.push('gravou ' + g.record);
  for (let i = 0; i < 30; i++) { delay(0.1); g.updateMeters; dito.push(Math.round(g.averagePowerForChannel(0))); }
  g.stop;
  return dito.join(' ');
}`, wav));
  fala.kill();
  console.log(`LAB arquivo do gravador: ${fs.existsSync(wav) ? `${fs.statSync(wav).size} ${fs.readFileSync(wav).toString('latin1', 0, 60).replace(/[^\x20-\x7e]/g, '.')}` : 'não saiu'}`);
  process.exit(0);
})().catch((e) => { console.log('LAB erro', e.stack); process.exit(0); });
