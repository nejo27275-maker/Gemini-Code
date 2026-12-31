// src/pc/mac.js (v0.107.0) — o lado Mac das funções do computador: AppleScript e JavaScript do sistema (osascript) e os
// programas que vêm com o macOS. Nada para instalar. Um texto da pessoa ou da IA vai sempre por argumento, com o prefixo
// "T:" (veja osa e jxa em src/pc/sistema.js), nunca dentro do script.
// O macOS pede duas permissões para o Terminal (Ajustes do Sistema › Privacidade e Segurança): Acessibilidade, para mouse,
// teclado e janelas; e Gravação de Tela, para o print e o vídeo.
'use strict';

const path = require('path');
const { osa, osaArg, jxa } = require('./sistema');
const { quemLigar } = require('./comum');

const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const inteiro = (n) => { if (!Number.isInteger(n)) throw new Error('número inválido.'); return n; };
const compacto = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
const script = (s, argv) => jxa(compacto(s), argv);
/** Uma linha do AppleScript que recebe os textos em "a1", "a2"... */
const comTexto = (linhas, argv) => osa(['on run argv', ...argv.map((_, i) => `set a${i + 1} to ${osaArg(i + 1)}`), ...linhas, 'end run'], argv);

// ---------------------------------------------------------------------------
// Tela, mouse e teclado
// ---------------------------------------------------------------------------

const print = (saida) => ({ arquivo: 'screencapture', args: ['-x', '-t', 'png', saida] });
/** O tamanho da tela em pontos, a medida do clique (numa tela Retina, o print sai com o dobro). */
const tamanhoDaTela = () => script(`ObjC.import('AppKit');
  function run() { const f = $.NSScreen.screens.objectAtIndex(0).frame; return Math.round(f.size.width) + 'x' + Math.round(f.size.height); }`);
/** Deixa o print do tamanho da tela em pontos: a posição de algo no print passa a ser a do clique. */
const ajustarPrint = (arquivo, largura, altura) => ({ arquivo: 'sips', args: ['--resampleHeightWidth', String(inteiro(altura)), String(inteiro(largura)), arquivo] });

const MOUSE = `ObjC.import('CoreGraphics');
  function mandar(tipo, x, y, botao, cliques) {
    const e = $.CGEventCreateMouseEvent($(), tipo, $.CGPointMake(x, y), botao);
    if (cliques) $.CGEventSetIntegerValueField(e, 1, cliques);
    $.CGEventPost(0, e);
  }`;
const mover = (x, y) => script(`${MOUSE}
  function run() { mandar(5, ${inteiro(x)}, ${inteiro(y)}, 0); }`);
const clicar = (x, y, { botao = 1, duplo = false } = {}) => {
  const [baixo, cima, b] = botao === 3 ? [3, 4, 1] : botao === 2 ? [25, 26, 2] : [1, 2, 0];
  return script(`${MOUSE}
    function run() {
      mandar(5, ${inteiro(x)}, ${inteiro(y)}, 0); delay(0.05);
      for (let n = 1; n <= ${duplo ? 2 : 1}; n++) { mandar(${baixo}, ${x}, ${y}, ${b}, n); delay(0.03); mandar(${cima}, ${x}, ${y}, ${b}, n); delay(0.05); }
    }`);
};
const arrastar = (x, y, x2, y2) => script(`${MOUSE}
  function run() {
    const [x, y, x2, y2] = [${[x, y, x2, y2].map(inteiro).join(', ')}];
    mandar(5, x, y, 0); delay(0.08); mandar(1, x, y, 0, 1); delay(0.12);
    for (let i = 1; i <= 12; i++) { mandar(6, x + (x2 - x) * i / 12, y + (y2 - y) * i / 12, 0, 1); delay(0.025); }
    delay(0.12); mandar(2, x2, y2, 0, 1);
  }`);
const rolar = (vertical, horizontal) => script(`ObjC.import('CoreGraphics');
  ObjC.bindFunction('CGEventCreateScrollWheelEvent2', ['id', ['id', 'unsigned int', 'unsigned int', 'int', 'int', 'int']]);
  function run() { $.CGEventPost(0, $.CGEventCreateScrollWheelEvent2($(), 1, 2, ${inteiro(vertical)}, ${inteiro(horizontal)}, 0)); }`);
// O "keystroke" do AppleScript só escreve o que existe no teclado configurado: um "ã" num teclado americano saía "a". Aqui
// vai o próprio caractere, em pedaços curtos.
const digitar = (texto) => script(`ObjC.import('CoreGraphics'); ObjC.import('Foundation');
  ObjC.bindFunction('CGEventKeyboardSetUnicodeString', ['void', ['void *', 'unsigned long', 'void *']]);
  function tecla(codigo, letras) {
    for (const desce of [true, false]) {
      const e = $.CGEventCreateKeyboardEvent($(), codigo, desce);
      $.CGEventSetFlags(e, 0);
      if (letras) { const d = $(letras).dataUsingEncoding($.NSUTF16LittleEndianStringEncoding); $.CGEventKeyboardSetUnicodeString(e, letras.length, d.bytes); }
      $.CGEventPost(0, e); delay(0.008);
    }
  }
  function run(argv) {
    for (const parte of argv[0].slice(2).split(/(\\r\\n|\\n|\\t)/)) {
      if (/^\\r?\\n$/.test(parte)) tecla(36); else if (parte === '\\t') tecla(48);
      else { const l = Array.from(parte); for (let i = 0; i < l.length; i += 8) tecla(0, l.slice(i, i + 8).join('')); }
    }
  }`, [texto]);

// ---------------------------------------------------------------------------
// Janelas
// ---------------------------------------------------------------------------

// ler a tela direto da acessibilidade do macOS: pelo System Events, as mesmas perguntas levam várias vezes mais tempo
const ACESSIBILIDADE = `ObjC.import('ApplicationServices'); ObjC.import('AppKit');
function ler(e, nome) {
  const r = Ref(); const n = $.AXUIElementCopyAttributeValue(e, $(nome), r);
  if (n === -25211) throw new Error('not allowed assistive access');
  if (n !== 0) return null;
  try { return ObjC.castRefToObject(r[0]); } catch (x) { return null; }
}
function valor(e, nome) { const v = ler(e, nome); if (v === null) return null; const u = ObjC.unwrap(v); return typeof u === 'object' ? null : u; }
function texto(e, nome, tam) { const v = valor(e, nome); return v === null || v === undefined ? '' : String(v).slice(0, tam); }
function medida(e, nome) { const v = ler(e, nome); const m = v === null ? null : /[xw]:(-?[0-9.]+) [yh]:(-?[0-9.]+)/.exec(ObjC.unwrap(v.description)); return m ? [Number(m[1]), Number(m[2])] : null; }
function filhos(e, nome) { const v = ler(e, nome); const l = []; if (v !== null) for (let i = 0; i < v.count && i < 400; i++) l.push(v.objectAtIndex(i)); return l; }
function sim(v) { return v === true || v === 1; }`;

// Uma janela que está entrando ou saindo do Dock fica um instante sem posição: ela continua na lista, só sem o lugar. (Um app
// de fundo, como o Dock, só aparece quando tem janela.) Alguns avisos do próprio macOS não deixam ninguém ver as janelas deles, com
// o mesmo erro de quando a permissão falta: ela só falta de verdade se nenhum app respondeu.
const listarJanelas = () => script(`${ACESSIBILIDADE}
function run() {
  let negou = null; let respondeu = false;
  const l = []; const ws = $.NSWorkspace.sharedWorkspace; const f = ws.frontmostApplication; const daFrente = f.isNil() ? 0 : f.processIdentifier;
  const apps = ws.runningApplications;
  for (let i = 0; i < apps.count && l.length < 80; i++) {
    const a = apps.objectAtIndex(i); const tipo = a.activationPolicy; if (tipo === 2) continue;
    const pid = a.processIdentifier; const nome = ObjC.unwrap(a.localizedName) || ''; const frente = pid === daFrente;
    const app = $.AXUIElementCreateApplication(pid); $.AXUIElementSetMessagingTimeout(app, 1.5);
    let abertas = [];
    try { abertas = filhos(app, 'AXWindows'); respondeu = respondeu || abertas.length > 0; } catch (x) { negou = x; }
    if (!abertas.length) { if (tipo === 0 || frente) l.push({ id: pid + ':0', titulo: '', app: nome, pid: pid, frente: frente, min: false }); continue; }
    abertas.forEach(function (w, n) {
      const j = { id: pid + ':' + (n + 1), titulo: texto(w, 'AXTitle', 400), app: nome, pid: pid, frente: frente && n === 0, min: sim(valor(w, 'AXMinimized')) };
      const pos = medida(w, 'AXPosition'); const tam = medida(w, 'AXSize');
      if (pos && tam) { j.x = pos[0]; j.y = pos[1]; j.l = tam[0]; j.a = tam[1]; }
      l.push(j);
    });
  }
  if (negou && !respondeu) throw negou;
  return JSON.stringify(l);
}`);
// "PID:N": a janela N do processo (0: o app não tem janela aberta)
const partes = (id) => { const m = /^(\d{1,9}):(\d{1,3})$/.exec(String(id)); if (!m) throw new Error('janela inválida.'); return [Number(m[1]), Number(m[2])]; };
const naJanela = (id, corpo) => { const [pid, n] = partes(id); return osa(['tell application "System Events"', `set p to first process whose unix id is ${pid}`, ...corpo(n ? `window ${n} of p` : null), 'end tell']); };
const FRENTE = (w) => ['set frontmost of p to true', ...(w ? ['try', `set value of attribute "AXMinimized" of ${w} to false`, 'end try', `perform action "AXRaise" of ${w}`] : [])];
const focar = (id) => naJanela(id, FRENTE);
const mudarJanela = (id, comando) => {
  if (!partes(id)[1]) throw new Error('esse app não tem janela aberta.');
  if (comando === 'minimizar' || comando === 'restaurar') return naJanela(id, (w) => (comando === 'minimizar' ? [`set value of attribute "AXMinimized" of ${w} to true`] : ['try', `set value of attribute "AXFullScreen" of ${w} to false`, 'end try', ...FRENTE(w)]));
  if (comando === 'tela_cheia') return naJanela(id, (w) => [...FRENTE(w), `set value of attribute "AXFullScreen" of ${w} to true`]);
  // maximizar, esquerda e direita: na área livre da tela (sem a barra de menus nem o Dock)
  const [pid, n] = partes(id);
  return script(`ObjC.import('AppKit');
    function run() {
      const t = $.NSScreen.screens.objectAtIndex(0).frame; const v = $.NSScreen.mainScreen.visibleFrame;
      const topo = t.size.height - (v.origin.y + v.size.height); const meio = Math.floor(v.size.width / 2);
      const p = Application('System Events').processes.whose({ unixId: ${pid} })[0]; const w = p.windows[${n - 1}];
      try { w.attributes.byName('AXMinimized').value = false; } catch (e) {}
      const pos = [v.origin.x + ${comando === 'direita' ? 'meio' : '0'}, topo]; const tam = [${comando === 'maximizar' ? 'v.size.width' : 'meio'}, v.size.height];
      w.position = pos; w.size = tam; w.position = pos;
    }`);
};
/** Pede para o app sair, como o cmd+Q (ele ainda pode perguntar se quer salvar), ou fecha só uma janela dele. */
const fechar = (id, soAJanela) => (soAJanela && partes(id)[1]
  ? naJanela(id, (w) => [`click (first button of ${w} whose subrole is "AXCloseButton")`])
  : script(`ObjC.import('AppKit');
    function run() { const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(${partes(id)[0]}); if (a.isNil() || !a.terminate) throw new Error('o app não aceitou fechar'); }`));

// Botões, campos e links da janela, com o lugar de cada um. O valor de um campo de senha nem é pedido. Os menus do app, que no
// Mac ficam no alto da tela e não na janela, vêm no fim (`barra`), com o que estiver aberto neles. O Chrome e os apps feitos com ele (VS Code, Discord...) só
// montam a lista da página quando um programa pede (AXManualAccessibility), e ela demora um instante para chegar.
const elementos = (janela, max) => script(`${ACESSIBILIDADE}
const fim = Date.now() + 14000; const itens = [];
const DA_JANELA = { AXCloseButton: 'Fechar', AXMinimizeButton: 'Minimizar', AXZoomButton: 'Ampliar', AXFullScreenButton: 'Tela cheia' };
function ehChromium(pid) {
  const r = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
  if (r.isNil() || r.bundleURL.isNil()) return false;
  const l = $.NSFileManager.defaultManager.contentsOfDirectoryAtPathError($(ObjC.unwrap(r.bundleURL.path) + '/Contents/Frameworks'), $());
  return !l.isNil() && ObjC.deepUnwrap(l).some(function (n) { return /(Chrom|Electron|Edge|Brave|Opera|Vivaldi|Arc).*[.]framework$/.test(n); });
}
function nomeDe(e, papel) {
  const sub = papel === 'AXButton' ? valor(e, 'AXSubrole') : null; if (sub && DA_JANELA[sub]) return DA_JANELA[sub];
  const n = (papel === 'AXStaticText' ? texto(e, 'AXValue', 160) : '') || texto(e, 'AXTitle', 160) || texto(e, 'AXDescription', 160); if (n) return n;
  if (/^AX(TextField|TextArea|ComboBox|PopUpButton|CheckBox|RadioButton|Slider)$/.test(papel)) { const r = ler(e, 'AXTitleUIElement'); const t = r === null ? '' : texto(r, 'AXValue', 160) || texto(r, 'AXTitle', 160); return t || texto(e, 'AXPlaceholderValue', 160); }
  if (!/^AX(Link|Button|Cell|Heading|MenuButton)$/.test(papel)) return '';
  let t = ''; for (const f of filhos(e, 'AXChildren').slice(0, 6)) t += ' ' + (texto(f, 'AXValue', 160) || texto(f, 'AXTitle', 160) || texto(f, 'AXDescription', 160));
  return t.trim().slice(0, 160) || texto(e, 'AXHelp', 160) || (valor(e, 'AXSubrole') ? texto(e, 'AXRoleDescription', 60) : '');
}
function guardar(e, papel, barra, area) {
  const pos = medida(e, 'AXPosition'); const tam = medida(e, 'AXSize'); if (!pos || !tam || tam[0] < 1 || tam[1] < 1) return;
  const x = pos[0] + tam[0] / 2; const y = pos[1] + tam[1] / 2;
  if (area && (x < area[0] || y < area[1] || x > area[2] || y > area[3])) return;
  const senha = valor(e, 'AXSubrole') === 'AXSecureTextField';
  const v = senha ? '(senha)' : /TextField|TextArea|ComboBox|PopUp|CheckBox|RadioButton|Slider/.test(papel) ? texto(e, 'AXValue', 120) : '';
  const lig = valor(e, 'AXEnabled');
  itens.push({ tipo: papel.replace(/^AX/, ''), nome: nomeDe(e, papel), valor: v, ligado: lig === null || lig === undefined || sim(lig), x: pos[0], y: pos[1], l: tam[0], a: tam[1], barra: barra });
}
function run(argv) {
  const pid = ${janela ? partes(janela.id)[0] : '$.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier'};
  const app = $.AXUIElementCreateApplication(pid);
  $.AXUIElementSetMessagingTimeout(app, 3);
  const daWeb = ehChromium(pid); if (daWeb) $.AXUIElementSetAttributeValue(app, $('AXManualAccessibility'), $.kCFBooleanTrue);
  const abertas = filhos(app, 'AXWindows'); const pedida = argv[0].slice(2);
  let w = ${janela ? `abertas.find(function (j) { return texto(j, 'AXTitle', 400) === pedida; }) || abertas[${Math.max(0, partes(janela.id)[1] - 1)}]` : "ler(app, 'AXFocusedWindow')"} || abertas[0];
  if (!w) return JSON.stringify({ semJanela: true });
  const onde = medida(w, 'AXPosition'); const tam = medida(w, 'AXSize');
  const area = onde && tam ? [onde[0], onde[1], onde[0] + tam[0], onde[1] + tam[1]] : null;
  for (let vez = 0; vez < (daWeb ? 6 : 1); vez++) {
  let pagina = false; let fila = filhos(w, 'AXChildren'); itens.length = 0;
  for (let i = 0; i < fila.length && itens.length < ${inteiro(max)} && Date.now() < fim; i++) {
    const papel = texto(fila[i], 'AXRole', 60);
    if (papel === 'AXWebArea' && filhos(fila[i], 'AXChildren').length) pagina = true;
    if (!/^AX(Group|SplitGroup|ScrollArea|List|Table|Outline|Toolbar|TabGroup|WebArea|Unknown|Splitter|ScrollBar|LayoutArea|Browser)$/.test(papel)) guardar(fila[i], papel, false, area);
    if (!/^AX(Button|StaticText|Image|TextField|CheckBox|RadioButton|MenuButton|PopUpButton|Slider|ScrollBar|Splitter|Link|Heading)$/.test(papel)) fila = fila.concat(filhos(fila[i], 'AXChildren'));
  }
  if (pagina || vez === 5) break;
  if (daWeb) delay(0.3);
  }
  const barra = ler(app, 'AXMenuBar');
  if (barra !== null) filhos(barra, 'AXChildren').slice(1, 25).forEach(function (m) {
    guardar(m, 'AXMenuBarItem', true);
    if (sim(valor(m, 'AXSelected'))) filhos(m, 'AXChildren').slice(0, 1).forEach(function (l) { filhos(l, 'AXChildren').slice(0, 60).forEach(function (o) { if (texto(o, 'AXTitle', 10)) guardar(o, 'AXMenuItem', true); }); });
  });
  return JSON.stringify({ janela: texto(w, 'AXTitle', 300), itens: itens });
}`, [janela ? janela.titulo : '']);

// ---------------------------------------------------------------------------
// Som, brilho e música
// ---------------------------------------------------------------------------

const lerVolume = () => osa(['set v to get volume settings', 'return ((output volume of v) as text) & "|" & ((output muted of v) as text)']);
const porVolume = (n) => osa([`set volume output volume ${inteiro(n)}`]);
const mudo = (sim) => osa([`set volume output muted ${sim ? 'true' : 'false'}`]);

// a tela do MacBook e os monitores da Apple, pelo serviço do próprio sistema
const brilho = (n) => script(`ObjC.import('CoreGraphics'); ObjC.import('Foundation');
  function run() {
    $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/DisplayServices.framework').load;
    ObjC.bindFunction('DisplayServicesCanChangeBrightness', ['bool', ['unsigned int']]);
    ObjC.bindFunction('DisplayServicesGetBrightness', ['int', ['unsigned int', 'float *']]);
    ObjC.bindFunction('DisplayServicesSetBrightness', ['int', ['unsigned int', 'float']]);
    const telas = $.NSScreen ? ObjC.unwrap($.NSScreen.screens).map(function (s) { return ObjC.unwrap(s.deviceDescription.objectForKey('NSScreenNumber')); }) : [$.CGMainDisplayID()];
    for (const t of telas) {
      if (!$.DisplayServicesCanChangeBrightness(t)) continue;
      ${n === null ? '' : `$.DisplayServicesSetBrightness(t, ${inteiro(n) / 100});`}
      const v = Ref(); if ($.DisplayServicesGetBrightness(t, v) === 0) return String(Math.round(v[0] * 100));
    }
    return 'sem';
  }`.replace("ObjC.import('CoreGraphics');", "ObjC.import('CoreGraphics'); ObjC.import('AppKit');"));

// a tecla de música do teclado, para quem estiver tocando
const TECLA_DE_MIDIA = Object.freeze({ __proto__: null, tocar_pausar: 16, proxima: 17, anterior: 18 });
const midia = (comando) => (comando === 'parar'
  ? osa(['repeat with n in {"Spotify", "Music"}', 'if application (n as text) is running then tell application (n as text) to pause', 'end repeat'])
  : script(`ObjC.import('AppKit');
    function run() {
      for (const desce of [true, false]) {
        const e = $.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2(14, $.NSMakePoint(0, 0), desce ? 0xa00 : 0xb00, 0, 0, $(), 8, (${TECLA_DE_MIDIA[comando]} << 16) | ((desce ? 0xa : 0xb) << 8), -1);
        $.CGEventPost(0, e.CGEvent); delay(0.05);
      }
    }`));
const tocando = () => osa([
  'repeat with n in {"Spotify", "Music"}', 'if application (n as text) is running then', 'try',
  'tell application (n as text)', 'if player state is playing or player state is paused then return (player state as text) & "|" & (artist of current track) & "|" & (name of current track)', 'end tell',
  'end try', 'end if', 'end repeat', 'return ""',
]);

// ---------------------------------------------------------------------------
// O resto
// ---------------------------------------------------------------------------

const bloquear = () => script(`ObjC.import('Foundation');
  function run() {
    $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/login.framework').load;
    ObjC.bindFunction('SACLockScreenImmediate', ['int', []]);
    $.SACLockScreenImmediate();
  }`);
const energia = Object.freeze({
  __proto__: null,
  suspender: () => ({ arquivo: 'pmset', args: ['sleepnow'] }),
  reiniciar: () => osa(['tell application "System Events" to restart']),
  desligar: () => osa(['tell application "System Events" to shut down']),
  sair: () => osa(['tell application "System Events" to log out']),
});
const bateria = () => ({ arquivo: 'pmset', args: ['-g', 'batt'] });
const copiar = (texto) => ({ arquivo: 'pbcopy', args: [], entrada: texto });
const lerCopiado = () => ({ arquivo: 'pbpaste', args: ['-Prefer', 'txt'] });
// a marca que os gerenciadores de senha combinaram entre si (nspasteboard.org)
const copiadoEhSenha = () => script(`ObjC.import('AppKit');
  function run() { return String((ObjC.deepUnwrap($.NSPasteboard.generalPasteboard.types) || []).some(function (t) { return /^(org\\.nspasteboard\\.ConcealedType|com\\.agilebits\\.onepassword)$/.test(t); })); }`);
const notificar = (titulo, texto) => comTexto(['display notification a2 with title a1'], [titulo, texto]);
const papelDeParede = (arquivo) => comTexto(['tell application "System Events" to set picture of every desktop to a1'], [arquivo]);
const lerPapelDeParede = () => osa(['tell application "System Events" to get picture of current desktop']);
const tema = (escuro) => osa([`tell application "System Events" to tell appearance preferences to set dark mode to ${escuro ? 'true' : 'false'}`]);
const lerTema = () => osa(['tell application "System Events" to tell appearance preferences to get dark mode']);
const lixeira = (arquivo) => script(`ObjC.import('Foundation');
  function run(argv) {
    const e = Ref();
    if (!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(argv[0].slice(2)), $(), e)) throw new Error(ObjC.unwrap(e[0].localizedDescription));
  }`, [arquivo]);
const portasDeRede = () => ({ arquivo: 'networksetup', args: ['-listallhardwareports'] });
const lerWifi = (porta) => ({ arquivo: 'networksetup', args: ['-getairportpower', porta] });
const porWifi = (porta, ligar) => ({ arquivo: 'networksetup', args: ['-setairportpower', porta, ligar ? 'on' : 'off'] });
const lerBluetooth = () => ({ arquivo: 'blueutil', args: ['-p'] });
const porBluetooth = (ligar) => ({ arquivo: 'blueutil', args: ['-p', ligar ? '1' : '0'] });
// os apps instalados, com o nome que a pessoa vê ("Calculadora", e não "Calculator.app")
const apps = () => script(`ObjC.import('Foundation');
  function run() {
    const f = $.NSFileManager.defaultManager; const l = []; const casa = ObjC.unwrap($.NSHomeDirectory());
    for (const d of ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', casa + '/Applications']) {
      const nomes = ObjC.deepUnwrap(f.contentsOfDirectoryAtPathError(d, $())) || [];
      for (const n of nomes) if (/\\.app$/.test(n)) { const c = d + '/' + n; l.push({ nome: ObjC.unwrap(f.displayNameAtPath(c)).replace(/\\.app$/, ''), id: c }); }
    }
    return JSON.stringify(l);
  }`);
const abrirApp = (caminho) => ({ arquivo: 'open', args: ['-a', caminho] });
const gravarTela = (saida, segundos) => ({ arquivo: 'screencapture', args: ['-v', '-x', `-V${inteiro(segundos)}`, saida] });


// ---------------------------------------------------------------------------
// Teclas
// ---------------------------------------------------------------------------

const CODIGO = Object.freeze({
  __proto__: null, enter: 36, tab: 48, esc: 53, space: 49, backspace: 51, delete: 117, up: 126, down: 125, left: 123, right: 124, home: 115, end: 119, pageup: 116, pagedown: 121, capslock: 57, plus: 24, minus: 27,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
});
const MOD = { ctrl: 'control down', alt: 'option down', shift: 'shift down', cmd: 'command down', super: 'command down' };
function teclas(mods, tecla) {
  const usando = mods.length ? ` using {${mods.map((m) => MOD[m]).join(', ')}}` : '';
  if (CODIGO[tecla] !== undefined) return osa([`tell application "System Events" to key code ${CODIGO[tecla]}${usando}`]);
  if (/^[a-z0-9]$/.test(tecla)) return osa([`tell application "System Events" to keystroke "${tecla}"${usando}`]);
  if (tecla === 'super' || tecla === 'cmd') return osa(['tell application "System Events" to key code 49 using {command down}']); // Spotlight
  throw new Error(`a tecla "${tecla}" não existe no Mac.`);
}

// ---------------------------------------------------------------------------
// O lado: as mesmas funções de linux.js e windows.js, com o contexto `c` (src/pc/sistema.js) — é por aqui que o resto chama
// ---------------------------------------------------------------------------

const semPermissao = () => `o macOS não deixou. Em Ajustes do Sistema › Privacidade e Segurança, ligue ${quemLigar()} em Acessibilidade, Automação e Gravação de Tela, e tente de novo.`;
// o -1719 vem em dois casos: a permissão que falta e a janela que já fechou (o número dela na lista não existe mais)
const JA_FECHOU = /Invalid index|Índice inválido|Can.t get window/i;
const explicar = (e) => (/not allowed assistive|assistive access|-25211|-1743|Not authori[sz]ed|not allowed to send keystrokes|1002/i.test(e) || (/-1719/.test(e) && !JA_FECHOU.test(e)) ? semPermissao() : JA_FECHOU.test(e) ? 'essa janela já não está aberta: veja a lista das janelas de novo.' : e.replace(/^\d+:\d+: execution error: (?:Error: )*/, '').replace(/ \(-?\d+\)$/, ''));
async function ler(c, passo, o) { const r = await c.rodar(passo, o); if (!r.ok) throw new Error(explicar(r.erro)); return r.saida.trim(); }
const fazer = async (c, passo, o) => { await ler(c, passo, o); };
const json = async (c, passo, o) => JSON.parse((await ler(c, passo, o)) || 'null');

const lado = Object.freeze({
  __proto__: null,
  async print(c, saida) {
    await fazer(c, print(saida));
    if (!require('fs').existsSync(saida)) throw new Error(semPermissao());
    const m = /^(\d+)x(\d+)$/.exec(await ler(c, tamanhoDaTela()));
    if (m) await fazer(c, ajustarPrint(saida, Number(m[1]), Number(m[2])));
  },
  mover: (c, x, y) => fazer(c, mover(x, y)),
  clicar: (c, x, y, o) => fazer(c, clicar(x, y, o)),
  arrastar: (c, x, y, x2, y2) => fazer(c, arrastar(x, y, x2, y2)),
  // na roda do Mac, para cima e para a esquerda são positivos
  rolar: (c, horizontal, n) => fazer(c, rolar(horizontal ? 0 : -3 * n, horizontal ? -3 * n : 0)),
  teclas: (c, mods, tecla) => fazer(c, teclas(mods, tecla)),
  digitar: (c, texto) => fazer(c, digitar(texto), { prazoMs: 60000 }),
  janelas: async (c) => (await json(c, listarJanelas(), { prazoMs: 30000 })) || [],
  focar: (c, id) => fazer(c, focar(id)),
  fechar: (c, id, { app = false } = {}) => fazer(c, fechar(id, !app)),
  mudarJanela: (c, id, comando) => fazer(c, mudarJanela(id, comando)),
  elementos: (c, janela, max) => json(c, elementos(janela, max), { prazoMs: 30000 }),
  async lerVolume(c) { const [n, m] = (await ler(c, lerVolume())).split('|'); if (!/^\d+$/.test(n)) throw new Error('esta saída de som não deixa o Mac mudar o volume.'); return { n: Number(n), mudo: m === 'true' }; },
  porVolume: (c, n) => fazer(c, porVolume(n)),
  mudo: (c, sim) => fazer(c, mudo(sim)),
  async brilho(c, n) { const r = await ler(c, brilho(n)); if (!/^\d+$/.test(r)) throw new Error('esta tela não deixa o Mac mudar o brilho: use os botões dela.'); return Number(r); },
  midia: (c, comando) => fazer(c, midia(comando)),
  async tocando(c) { const [estado, artista, ...titulo] = (await ler(c, tocando())).split('|'); return titulo.length ? { estado, artista, titulo: titulo.join('|') } : null; },
  bloquear: async (c) => { await fazer(c, bloquear()); return true; },
  async energia(c, oque) {
    if (oque === 'hibernar') throw new Error('o Mac decide sozinho quando hibernar: use "suspender".');
    if (oque === 'cancelar') throw new Error('no Mac, o pedido vale na hora: cancele na janela que apareceu na tela.');
    if (oque === 'suspender') return void await c.exigir({ ...energia.suspender(), solta: true }, { prazoMs: 12 * 3600 * 1000 });
    await fazer(c, energia[oque]());
  },
  async bateria(c) { const t = await ler(c, bateria()); const m = /InternalBattery[^\n]*?(\d+)%/.exec(t); return m ? { n: Number(m[1]), tomada: /AC Power/.test(t) } : null; },
  copiar: (c, texto) => fazer(c, copiar(texto), { env: { ...c.env, LC_CTYPE: 'UTF-8' } }), // sem o idioma, o pbcopy troca os acentos
  lerCopiado: async (c, max) => ((await ler(c, copiadoEhSenha())) === 'true' ? null : (await c.exigir(lerCopiado(), { env: { ...c.env, LC_CTYPE: 'UTF-8' }, maxSaida: max * 4 })).slice(0, max)),
  notificar: (c, titulo, texto) => fazer(c, notificar(titulo, texto)),
  // o Mac aceita o pedido e troca no tempo dele: enquanto ele diz que a imagem é outra, espera (até uns 10 s)
  async papelDeParede(c, arquivo) {
    await fazer(c, papelDeParede(arquivo));
    for (let i = 0; i < 20; i++) {
      const agora = String(await ler(c, lerPapelDeParede()).catch(() => ''));
      if (!agora || path.basename(agora).normalize() === path.basename(arquivo).normalize()) return;
      await espera(500);
    }
  },
  lerPapelDeParede: (c) => ler(c, lerPapelDeParede()),
  tema: (c, escuro) => fazer(c, tema(escuro)),
  lerTema: async (c) => ((await ler(c, lerTema())) === 'true' ? 'escuro' : 'claro'),
  lixeira: (c, arquivo) => fazer(c, lixeira(arquivo)),
  imprimir: (c, arquivo) => require('./linux').imprimir(c, arquivo), // o mesmo CUPS
  async radio(c, tipo, ligar) {
    if (tipo === 'bluetooth') {
      if (!c.tem('blueutil')) return ligar === null ? null : c.falta('ligar e desligar o Bluetooth', 'blueutil');
      if (ligar !== null) await fazer(c, porBluetooth(ligar));
      return (await ler(c, lerBluetooth())) === '1';
    }
    const porta = /Hardware Port: (?:Wi-Fi|AirPort)\s*\nDevice: (en\d+)/.exec(await ler(c, portasDeRede()));
    if (!porta) return null;
    if (ligar !== null) await fazer(c, porWifi(porta[1], ligar));
    return /: On\s*$/.test(await ler(c, lerWifi(porta[1])));
  },
  apps: async (c) => (await json(c, apps(), { prazoMs: 30000 })) || [],
  abrirApp: (c, id) => fazer(c, abrirApp(id)),
  gravador: (_c, saida, segundos) => gravarTela(saida, segundos),
  async programas(c) {
    const soma = new Map();
    const nucleos = require('os').cpus().length || 1;
    for (const l of (await ler(c, { arquivo: 'ps', args: ['-Aceo', 'pcpu=,rss=,comm='] })).split('\n')) {
      const m = /^\s*([\d.,]+)\s+(\d+)\s+(.+)$/.exec(l);
      if (!m) continue;
      const s = soma.get(m[3]) || { nome: m[3], cpu: 0, mb: 0, n: 0 };
      s.cpu += Number(m[1].replace(',', '.')) / nucleos; s.mb += Number(m[2]) / 1024; s.n += 1;
      soma.set(m[3], s);
    }
    return [...soma.values()].map((s) => ({ ...s, cpu: Math.round(s.cpu * 10) / 10, mb: Math.round(s.mb) }));
  },
});

module.exports = {
  lado, teclas,
  print, tamanhoDaTela, ajustarPrint, clicar, mover, arrastar, rolar, digitar,
  listarJanelas, focar, mudarJanela, fechar, elementos,
  lerVolume, porVolume, mudo, brilho, midia, tocando, bloquear, energia, bateria,
  copiar, lerCopiado, copiadoEhSenha, notificar, papelDeParede, lerPapelDeParede, tema, lerTema, lixeira,
  portasDeRede, lerWifi, porWifi, lerBluetooth, porBluetooth, apps, abrirApp, gravarTela,
};
