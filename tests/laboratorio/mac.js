'use strict';
// Laboratório temporário (sai no próximo commit): qual jeito de digitar um texto com acento funciona no Mac, e o que há de som.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pc = require('../../src/computador');

const c = pc.preparado();
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const TEXTO = 'ação ç -x $(id) 😀 100%';
const jxa = (codigo, ...args) => { const r = spawnSync('osascript', ['-l', 'JavaScript', '-e', codigo, ...args], { encoding: 'utf8', timeout: 20000 }); return `${r.status} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}`.slice(0, 300); };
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
const JEITOS = {
  'como está hoje': () => jxa(porEvento({ antes: LIGA(['id', 'unsigned long', 'void *']), corpo: 'const d = $(letras).dataUsingEncoding($.NSUTF16LittleEndianStringEncoding); $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);' }), `T:${TEXTO}`),
  'sem ligar, texto do JS': () => jxa(porEvento({ corpo: '$.CGEventKeyboardSetUnicodeString(e, letras.length, letras);' }), `T:${TEXTO}`),
  'sem ligar, NSString': () => jxa(porEvento({ corpo: '$.CGEventKeyboardSetUnicodeString(e, letras.length, $(letras));' }), `T:${TEXTO}`),
  'sem ligar, bytes': () => jxa(porEvento({ corpo: 'const d = $(letras).dataUsingEncoding($.NSUTF16LittleEndianStringEncoding); $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);' }), `T:${TEXTO}`),
  'pointer, bytes': () => jxa(porEvento({ antes: LIGA(['id', 'unsigned long', 'pointer']), corpo: 'const d = $(letras).dataUsingEncoding($.NSUTF16LittleEndianStringEncoding); $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes);' }), `T:${TEXTO}`),
  'malloc + getCharacters': () => jxa(porEvento({ corpo: 'const p = $.malloc(letras.length * 2 + 2); $(letras).getCharacters(p); $.CGEventKeyboardSetUnicodeString(e, letras.length, p);' }), `T:${TEXTO}`),
  'mutableBytes': () => jxa(porEvento({ corpo: 'const m = $.NSMutableData.dataWithLength(letras.length * 2 + 2); $(letras).getCharacters(m.mutableBytes); $.CGEventKeyboardSetUnicodeString(e, letras.length, m.mutableBytes);' }), `T:${TEXTO}`),
  'Ref com índices': () => jxa(porEvento({ corpo: "const r = Ref('unsigned short'); for (let k = 0; k < letras.length; k++) r[k] = letras.charCodeAt(k); $.CGEventKeyboardSetUnicodeString(e, letras.length, r);" }), `T:${TEXTO}`),
  'NSEvent': () => jxa(`ObjC.import('AppKit'); ObjC.import('CoreGraphics');
function run(argv) {
  const l = Array.from(argv[0].slice(2)); const dito = [];
  for (const letra of l) for (const tipo of [10, 11]) {
    try {
      const n = $.NSEvent.keyEventWithTypeLocationModifierFlagsTimestampWindowNumberContextCharactersCharactersIgnoringModifiersIsARepeatKeyCode(tipo, $.NSMakePoint(0, 0), 0, 0, 0, $(), $(letra), $(letra), false, 0);
      $.CGEventPost(0, n.CGEvent);
    } catch (x) { dito.push(String(x)); }
    delay(0.01);
  }
  return dito.slice(0, 2).join(' | ');
}`, `T:${TEXTO}`),
  'AXSelectedText': () => osa(['on run argv', 'set t to text 3 thru -1 of item 1 of argv', 'tell application "System Events"', 'set p to first process whose frontmost is true', 'set f to value of attribute "AXFocusedUIElement" of p', 'set value of attribute "AXSelectedText" of f to t', 'end tell', 'end run'], `T:${TEXTO}`),
  'copiar e colar': () => osa(['on run argv', 'set the clipboard to (text 3 thru -1 of item 1 of argv)', 'delay 0.1', 'tell application "System Events" to keystroke "v" using command down', 'delay 0.3', 'end run'], `T:${TEXTO}`),
  keystroke: () => osa(['on run argv', 'tell application "System Events" to keystroke (text 3 thru -1 of item 1 of argv)', 'end run'], `T:${TEXTO}`),
};

(async () => {
  const saida = path.join(os.tmpdir(), 'lab.txt');
  const p = spawn('osascript', ['-l', 'JavaScript', path.join(__dirname, '..', 'fixtures', 'janela', 'mac.js'), saida], { stdio: 'ignore' });
  const daJanela = async () => (await c.fazer('janelas')).find((j) => /Cadastro do teste/.test(j.titulo));
  let j = null;
  for (let i = 0; i < 60 && !j; i++) { await espera(500); j = await daJanela().catch((e) => { console.log('janelas:', e.message); return null; }); }
  console.log('LAB janela', JSON.stringify(j));
  for (const ms of [0, 300, 1000]) { await c.fazer('focar', j.id); await espera(ms); console.log(`LAB frente ${ms} ms depois:`, JSON.stringify((await c.fazer('janelas')).map((x) => [x.id, x.app, x.titulo, x.frente]))); }
  const frentes = `ObjC.import('AppKit'); function run() { const se = Application('System Events'); return JSON.stringify([$.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier, se.processes.whose({ backgroundOnly: false })().map((p) => [p.unixId(), p.displayedName(), p.frontmost()])]); }`;
  await c.fazer('focar', j.id);
  for (const ms of [0, 200, 500]) { await espera(ms); console.log(`LAB quem está na frente (+${ms} ms):`, jxa(frentes)); }
  // a acessibilidade pela biblioteca do sistema, sem passar pelo System Events: quanto tempo leva?
  const ax = `ObjC.import('ApplicationServices'); ObjC.import('AppKit');
const dito = [];
function um(el, nome) { const r = Ref(); const e = $.AXUIElementCopyAttributeValue(el, $(nome), r); if (e !== 0) return undefined; try { return ObjC.castRefToObject(r[0]); } catch (x) { dito.push(nome + ': ' + x); return undefined; } }
const js = (v) => { try { return v === undefined ? undefined : ObjC.unwrap(v); } catch (x) { return String(x); } };
function run(argv) {
  const app = $.AXUIElementCreateApplication(Number(argv[0]));
  const l = []; const js1 = um(app, 'AXWindows');
  if (!js1) return 'sem janelas ' + dito.join(' | ');
  const fila = []; for (let i = 0; i < js1.count; i++) fila.push(js1.objectAtIndex(i));
  while (fila.length && l.length < 200) {
    const e = fila.shift(); const f = um(e, 'AXChildren');
    if (f) for (let i = 0; i < f.count; i++) fila.push(f.objectAtIndex(i));
    const p = um(e, 'AXPosition'); const t = um(e, 'AXSize');
    l.push([js(um(e, 'AXRole')), js(um(e, 'AXSubrole')), js(um(e, 'AXTitle')), js(um(e, 'AXDescription')), js(um(e, 'AXValue')), p ? js(p.description) : '', t ? js(t.description) : '']);
  }
  return JSON.stringify(l) + ' ' + dito.slice(0, 5).join(' | ');
}`;
  for (let i = 0; i < 2; i++) { const antes = Date.now(); const r = spawnSync('osascript', ['-l', 'JavaScript', '-e', ax, String(j.pid)], { encoding: 'utf8', timeout: 30000 }); console.log(`LAB AX direto (${Date.now() - antes} ms): ${r.status} ${(r.stdout || '').slice(0, 1800)} ${(r.stderr || '').slice(0, 500)}`); }
  for (const [nome, digitar] of Object.entries(JEITOS)) {
    try {
      const { itens } = await c.fazer('elementos', await daJanela(), 100);
      const campo = itens.find((i) => i.nome === 'Nome' && i.tipo === 'Edit');
      await c.fazer('clicar', campo.x + 100, campo.y + 10, { botao: 1 });
      await espera(200);
      await c.fazer('teclas', ['cmd'], 'a'); await c.fazer('teclas', [], 'delete');
      await espera(200);
      const antes = Date.now();
      const dito = digitar();
      const ms = Date.now() - antes;
      await espera(400);
      const depois = (await c.fazer('elementos', await daJanela(), 100)).itens.find((i) => i.nome === 'Nome' && i.tipo === 'Edit');
      console.log(`LAB ${depois.valor === TEXTO ? 'CERTO ' : 'errado'} ${nome} (${ms} ms): ${JSON.stringify(depois.valor)} ${dito}`);
    } catch (e) { console.log(`LAB falhou ${nome}: ${e.message}`); }
  }
  p.kill();
  const ver = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 30000 }); console.log(`LAB $ ${cmd} ${args.join(' ').slice(0, 80)}\n${`${r.stdout || ''}${r.stderr || ''}${r.error || ''}`.slice(0, 2500)}`); };
  ver('/bin/sh', ['-c', "say -v '?' | grep -E 'pt_|en_US' | head -30"]);
  ver('system_profiler', ['SPAudioDataType']);
  ver('system_profiler', ['SPCameraDataType']);
  ver('/bin/sh', ['-c', 'for p in ffmpeg sox rec imagesnap ruby python3 perl swift clang; do printf "%s " "$p"; command -v $p || echo -; done']);
  ver('/bin/sh', ['-c', `sqlite3 "$HOME/Library/Application Support/com.apple.TCC/TCC.db" 'select service,client,auth_value from access' | grep -iE 'micro|camera|speech|access|post|screen' | head -30; sudo sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" 'select service,client,auth_value from access' | grep -iE 'micro|camera|speech|access|post|screen' | head -30`]);
  ver('/bin/sh', ['-c', `cd "${os.tmpdir()}" && time say -v Luciana 'Olá, este é um teste.' ; say -v Luciana -o f.wav --data-format=LEI16@16000 'Olá, este é um teste.' && ls -la f.wav; printf 'Olá, ação' | say -v Luciana -o g.wav --data-format=LEI16@16000 -f - && ls -la g.wav; printf 'Olá, ação' | LC_CTYPE=UTF-8 say -v Luciana -o h.wav --data-format=LEI16@16000 && ls -la h.wav`]);
  // gravar o microfone sem nada instalado: o AVAudioRecorder, que também mede o volume
  const wav = path.join(os.tmpdir(), 'mic.wav');
  const r = spawnSync('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AVFoundation'); ObjC.import('Foundation');
function run(argv) {
  const dito = [];
  dito.push('permissao ' + $.AVCaptureDevice.authorizationStatusForMediaType($('soun')));
  const s = $.NSMutableDictionary.alloc.init;
  s.setObjectForKey($.NSNumber.numberWithInt(1819304813), $('AVFormatIDKey')); s.setObjectForKey($.NSNumber.numberWithDouble(16000), $('AVSampleRateKey'));
  s.setObjectForKey($.NSNumber.numberWithInt(1), $('AVNumberOfChannelsKey')); s.setObjectForKey($.NSNumber.numberWithInt(16), $('AVLinearPCMBitDepthKey'));
  s.setObjectForKey($.NSNumber.numberWithBool(false), $('AVLinearPCMIsFloatKey')); s.setObjectForKey($.NSNumber.numberWithBool(false), $('AVLinearPCMIsBigEndianKey'));
  const erro = Ref();
  const g = $.AVAudioRecorder.alloc.initWithURLSettingsError($.NSURL.fileURLWithPath($(argv[0])), s, erro);
  if (g.isNil()) return 'sem gravador: ' + ObjC.unwrap(erro[0].localizedDescription);
  g.meteringEnabled = true;
  dito.push('gravou ' + g.record);
  for (let i = 0; i < 20; i++) { delay(0.1); g.updateMeters; dito.push(Math.round(g.averagePowerForChannel(0))); }
  g.stop;
  return dito.join(' ');
}`, wav], { encoding: 'utf8', timeout: 30000 });
  console.log(`LAB gravador: ${r.status} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}; arquivo ${fs.existsSync(wav) ? fs.statSync(wav).size : 'não saiu'}`);
  process.exit(0);
})().catch((e) => { console.log('LAB erro', e.stack); process.exit(0); });
