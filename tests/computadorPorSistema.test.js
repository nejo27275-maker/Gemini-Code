'use strict';
// v0.107.0: o que cada função do computador roda no Linux (X11 e Wayland), no Mac, no Windows e no celular (src/pc/*.js), com
// os programas de mentira de tests/pcFalso.js. O que interessa em todos: o texto da pessoa ou da IA nunca vira comando, e a
// resposta de cada programa é entendida. O efeito de verdade está em tests/computadorDeVerdade.test.js.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-pcs-')));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const pc = require('../src/computador');
const linux = require('../src/pc/linux');
const win = require('../src/pc/windows');
const mac = require('../src/pc/mac');
const { lerPs } = require('../src/pc/sistema');
const { sistemaFalso } = require('./pcFalso');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const pasta = (nome) => { const p = path.join(HOME, nome); fs.mkdirSync(p, { recursive: true }); return p; };

const X11 = { env: { DISPLAY: ':0' } };
const SWAY = { env: { WAYLAND_DISPLAY: 'wayland-1', SWAYSOCK: '/run/sway.sock', XDG_CURRENT_DESKTOP: 'sway' } };
const GNOME = { env: { WAYLAND_DISPLAY: 'wayland-0', XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' } };

// ---------------------------------------------------------------------------
// Um texto nunca vira comando, em nenhum sistema
// ---------------------------------------------------------------------------

test('o texto da pessoa ou da IA nunca vira comando, em nenhum sistema', async () => {
  const MAUS = ['-e do shell script "touch /tmp/x"', '"; do shell script "x" --', "'; Start-Process calc; '", '$(reboot) `reboot` ; reboot', '\u2019; calc; \u2018', '--help', 'T:x'];
  const fora = path.join(HOME, "d'água $(x).png");
  const casos = [
    [sistemaFalso('linux', X11), 'linux'], [sistemaFalso('linux', SWAY), 'linux'], [sistemaFalso('darwin'), 'mac'], [sistemaFalso('win32'), 'windows'], [sistemaFalso('android'), 'termux'],
  ];
  for (const [{ c, feitos }, sistema] of casos) {
    for (const mau of MAUS) {
      // a foto e o app chegam aqui como um caminho que existe, achado antes
      for (const [nome, ...args] of [['digitar', mau], ['copiar', mau], ['notificar', mau, mau], ['papelDeParede', `${fora}${mau}`], ['abrirApp', `${HOME}/${mau}.desktop`]]) {
        if (!c.sabe(nome)) continue;
        feitos.length = 0;
        await c.fazer(nome, ...args).catch(() => {}); // sem a resposta certa, algumas param no meio: o que importa é o que foi pedido
        assert.ok(feitos.length, `${sistema} ${nome}`);
        const texto = args[0];
        for (const p of feitos) {
          // o código (o script do PowerShell, do AppleScript ou do JavaScript) é sempre o nosso, igual para qualquer texto
          const codigo = p.script !== undefined ? [p.script] : p.arquivo === 'osascript' ? p.args.filter((_, i) => ['-e', '-l'].includes(p.args[i - 1]) && !p.args[i].startsWith('T:')) : [];
          for (const k of codigo) assert.ok(!k.includes(texto), `${sistema} ${nome}: o texto entrou no código`);
          if (p.arquivo === 'osascript') for (const a of p.args.filter((x) => x.includes(texto))) assert.equal(a, `T:${texto}`, `${sistema} ${nome}`);
          // e nunca onde o programa leria uma opção
          const i = sistema === 'linux' && texto.startsWith('-') ? p.args.indexOf(texto) : -1;
          if (i >= 0) assert.ok(p.args.slice(0, i).includes('--'), `${nome}: ${p.linha}`);
        }
      }
    }
  }
});

test('no Windows, o que a pessoa ou a IA escreveu vai só pela entrada, em JSON ou puro', async () => {
  const { c, feitos } = sistemaFalso('win32');
  await c.fazer('digitar', 'olá "mundo"');
  await c.fazer('copiar', 'linha 1\nlinha 2');
  await c.fazer('notificar', 'Título', 'corpo');
  await c.fazer('abrirApp', 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App');
  await c.fazer('lixeira', "C:\\Zé's\\a.txt");
  assert.deepEqual(feitos.map((p) => p.entrada), ['olá "mundo"', 'linha 1\nlinha 2', '{"titulo":"Título","texto":"corpo"}', '{"id":"Microsoft.WindowsCalculator_8wekyb3d8bbwe!App"}', '{"arquivo":"C:\\\\Zé\'s\\\\a.txt"}']);
  assert.ok(feitos.every((p) => p.args.includes('-NoProfile') && p.args.at(-2) === '-EncodedCommand'));
});

test('no Windows, nenhum comando passa do tamanho que o sistema aceita numa linha', () => {
  const passos = [win.print('C:\\x.png'), win.clicar(1, 2, { duplo: true }), win.mover(1, 2), win.arrastar(1, 2, 3000, 4000), win.rolar(false, 120), win.teclas([0x11, 0x43]), win.digitar('x'), win.listarJanelas(), win.focar(1), win.fechar(1), win.elementos(null, 250), win.elementos(1, 250), ...['minimizar', 'maximizar', 'restaurar', 'esquerda', 'direita', 'tela_cheia'].map((k) => win.mudarJanela(1, k)), win.lerVolume(), win.porVolume(10), win.mudo(true), win.brilho(null), win.brilho(50), win.midia('proxima'), win.tocando(), win.radio('WiFi', true), win.radio('Bluetooth', null), win.notificar('a', 'b'), win.copiar('x'), win.lerCopiado(20000), win.papelDeParede('x'), win.lerPapelDeParede(), win.tema(true), win.lerTema(), win.lixeira('x'), win.imprimir('x'), win.suspender(true), win.apps(), win.abrirApp('x'), win.energia(), win.programas()];
  for (const p of passos) {
    const tamanho = p.args.join(' ').length + 70;
    assert.ok(tamanho < 32767, `${lerPs(p).slice(-80)}: ${tamanho}`);
  }
  assert.throws(() => win.clicar('1); calc; (', 2), /número inválido/);
  assert.throws(() => win.focar('1) ; calc'), /número inválido/);
});

// ---------------------------------------------------------------------------
// Linux
// ---------------------------------------------------------------------------

test('Linux (X11): mouse, teclado e roda pelo xdotool', async () => {
  const { c, feitos, linhas } = sistemaFalso('linux', { env: { DISPLAY: ':0', LANG: 'C' } });
  await c.fazer('clicar', 10, 20, { botao: 3, duplo: true });
  await c.fazer('mover', 1, 2);
  await c.fazer('teclas', ['ctrl', 'shift'], 't');
  await c.fazer('teclas', ['alt'], 'f4');
  await c.fazer('teclas', [], 'enter');
  await c.fazer('rolar', false, 5);
  await c.fazer('rolar', false, -2);
  await c.fazer('rolar', true, 1);
  await c.fazer('digitar', '-rf ; $(reboot) ção');
  assert.deepEqual(linhas(), [
    'xdotool mousemove --sync 10 20 click --repeat 2 --delay 60 3', 'xdotool mousemove --sync 1 2', 'xdotool key --clearmodifiers ctrl+shift+t', 'xdotool key --clearmodifiers alt+F4', 'xdotool key --clearmodifiers Return',
    'xdotool click --repeat 5 --delay 25 5', 'xdotool click --repeat 2 --delay 25 4', 'xdotool click --repeat 1 --delay 25 7', 'xdotool type --delay 12 -- -rf ; $(reboot) ção',
  ]);
  assert.equal(feitos.at(-1).args.at(-1), '-rf ; $(reboot) ção', 'um argumento só');
  assert.equal(feitos.at(-1).env.LC_ALL, 'C.UTF-8', 'num serviço sem idioma, o xdotool parava no primeiro acento');
  await assert.rejects(sistemaFalso('linux', { ...X11, tem: ['apt-get'] }).c.fazer('clicar', 1, 1), /falta um programa\. Instale com: sudo apt install xdotool/);
});

test('Linux (Wayland, Sway): o mouse pelo próprio Sway e o teclado pelo wtype', async () => {
  const { c, linhas } = sistemaFalso('linux', SWAY);
  await c.fazer('clicar', 5, 6, { botao: 1 });
  await c.fazer('rolar', false, 2);
  await c.fazer('teclas', ['ctrl', 'shift'], 't');
  await c.fazer('digitar', '--ação');
  assert.deepEqual(linhas(), [
    'swaymsg seat - cursor set 5 6', 'swaymsg seat - cursor press button1', 'swaymsg seat - cursor release button1', 'swaymsg seat - cursor press button5', 'swaymsg seat - cursor press button5',
    'wtype -s 120 -M ctrl -M shift -k t -m shift -m ctrl -p VoidSymbol', 'wtype -s 120 -k minus -k minus ação -p VoidSymbol',
  ]);
});

test('Linux (Wayland, GNOME ou KDE): o ydotool velho e o novo têm números diferentes para os botões e as teclas', async () => {
  const com = async (velho, f) => { const { c, linhas } = sistemaFalso('linux', { ...GNOME, tem: ['ydotool'], responder: (p) => (p.args[0] === 'help' && velho ? 'Available commands:\n  recorder' : '') }); await f(c); return linhas().filter((l) => l !== 'ydotool help'); };
  const tudo = async (c) => { await c.fazer('clicar', 5, 6, { botao: 3 }); await c.fazer('teclas', ['ctrl'], 'c'); await c.fazer('digitar', 'oi'); };
  assert.deepEqual(await com(true, tudo), ['ydotool mousemove 5 6', 'ydotool click 2', 'ydotool key ctrl+c', 'ydotool type -- oi']);
  assert.deepEqual(await com(false, tudo), ['ydotool mousemove --absolute -x 5 -y 6', 'ydotool click 0xC1', 'ydotool key 29:1 46:1 46:0 29:0', 'ydotool type -- oi']);
  await assert.rejects(com(true, (c) => c.fazer('arrastar', 1, 1, 9, 9)), /precisa do ydotool 1\.0/);
  // sem o serviço dele, a mensagem diz o que ligar
  const parado = sistemaFalso('linux', { ...GNOME, tem: ['ydotool'], responder: (p) => (p.args[0] === 'help' ? '' : { erro: 'failed to connect socket /run/.ydotool_socket: No such file' }) });
  await assert.rejects(parado.c.fazer('clicar', 1, 1), /precisam do ydotool com o serviço ydotoold ligado/);
  await assert.rejects(sistemaFalso('linux', { ...GNOME, tem: ['dnf'] }).c.fazer('teclas', [], 'a'), /sudo dnf install ydotool e ligue o serviço ydotoold/);
});

test('Linux (Wayland sem wtype): um texto com acento vai pela área de transferência, que volta a ser o que era', async () => {
  const { c, feitos } = sistemaFalso('linux', { ...GNOME, tem: ['ydotool', 'wtype', 'wl-copy', 'wl-paste'], responder: (p) => (p.arquivo === 'wtype' ? { erro: 'Compositor does not support the virtual keyboard protocol' } : p.arquivo === 'wl-paste' && !p.args.includes('--list-types') ? 'o de antes' : '') });
  await c.fazer('digitar', 'ação');
  assert.deepEqual(feitos.filter((p) => p.arquivo !== 'wl-paste' && p.args[0] !== 'help').map((p) => [p.arquivo, p.entrada || p.args.join(' ')]), [['wtype', '-s 120 ação -p VoidSymbol'], ['wl-copy', 'ação'], ['ydotool', 'key 29:1 47:1 47:0 29:0'], ['wl-copy', 'o de antes']]);
  feitos.length = 0;
  await c.fazer('teclas', [], 'enter');
  assert.ok(!feitos.some((p) => p.arquivo === 'wtype'), 'não tenta de novo o que este ambiente não aceita');
});

test('Linux (X11): a lista de janelas, com o lugar certo, sem os painéis', async () => {
  const maquina = fs.existsSync('/proc/sys/kernel/hostname') ? fs.readFileSync('/proc/sys/kernel/hostname', 'utf8').trim() : os.hostname();
  const responder = (p) => {
    if (p.linha === 'wmctrl -lGpx') return [`0x0060000c  0 4242   203  139  484  316  gnome-calculator.Gnome-calculator  ${maquina} Calculadora`, `0x01000003 -1 11     0    0    1920 27   xfce4-panel.Xfce4-panel  ${maquina} painel`, `0x02a00001  0 77     10   20   800  600  libre office.Libre Office  N/A Carta ${maquina} final`, 'lixo'].join('\n');
    if (p.linha === 'xprop -root _NET_ACTIVE_WINDOW') return '_NET_ACTIVE_WINDOW(WINDOW): window id # 0x2a00001';
    if (p.arquivo === 'xwininfo') return '     0x60000c "Calculadora": ("gnome-calculator" "Gnome-calculator")  484x316+1+20  +101+100\n';
    if (p.args[1] === '0x01000003') return '_NET_WM_WINDOW_TYPE(ATOM) = _NET_WM_WINDOW_TYPE_DOCK';
    return p.args[1] === '0x0060000c' ? '_NET_WM_STATE(ATOM) = _NET_WM_STATE_HIDDEN' : '';
  };
  const { c } = sistemaFalso('linux', { ...X11, responder });
  assert.deepEqual(await c.fazer('janelas'), [
    { id: '0x0060000c', pid: 4242, x: 101, y: 100, l: 484, a: 316, app: 'Gnome-calculator', titulo: 'Calculadora', min: true, frente: false },
    { id: '0x02a00001', pid: 77, x: 10, y: 20, l: 800, a: 600, app: 'Libre Office', titulo: `Carta ${maquina} final`, min: false, frente: true },
  ]);
});

test('Linux (X11): uma janela que fecha no meio da leitura não derruba a lista; outro erro aparece', async () => {
  const caiu = { codigo: 1, erro: 'X Error of failed request:  BadWindow (invalid Window parameter)\n  Major opcode of failed request:  20 (X_GetProperty)' };
  let falhas = 2;
  const boa = sistemaFalso('linux', { ...X11, responder: (p) => (p.linha === 'wmctrl -lGpx' ? ((falhas -= 1) >= 0 ? caiu : `0x02a00001  0 77     10   20   800  600  x.X  ${os.hostname()} Carta`) : '') });
  assert.deepEqual((await boa.c.fazer('janelas')).map((j) => j.titulo), ['Carta']);
  const nunca = sistemaFalso('linux', { ...X11, responder: (p) => (p.linha === 'wmctrl -lGpx' ? caiu : '') });
  await assert.rejects(nunca.c.fazer('janelas'), /BadWindow/);
  assert.equal(nunca.linhas().filter((l) => l === 'wmctrl -lGpx').length, 5);
  const semTela = sistemaFalso('linux', { ...X11, responder: (p) => (p.linha === 'wmctrl -lGpx' ? { codigo: 1, erro: 'Cannot open display.' } : '') });
  await assert.rejects(semTela.c.fazer('janelas'), /Cannot open display/);
  assert.equal(semTela.linhas().filter((l) => l === 'wmctrl -lGpx').length, 1);
});

test('Linux (X11): a metade da tela desconta os painéis e a moldura; id que não é de janela não passa', async () => {
  const { c, linhas } = sistemaFalso('linux', { ...X11, responder: (p) => (p.linha === 'wmctrl -d' ? '0  * DG: 1920x1080  VP: 0,0  WA: 0,27 1920x1053  Área 1\n1  - DG: 1920x1080  VP: N/A  WA: 0,0 1x1  2' : p.linha.includes('_NET_FRAME_EXTENTS') ? '_NET_FRAME_EXTENTS(CARDINAL) = 1, 1, 20, 5' : '') });
  await c.fazer('mudarJanela', '0x1', 'direita');
  assert.equal(linhas().at(-1), 'wmctrl -i -r 0x1 -e 0,960,27,958,1028');
  await c.fazer('mudarJanela', '0x1', 'maximizar');
  assert.equal(linhas().at(-1), 'wmctrl -i -r 0x1 -b add,maximized_vert,maximized_horz');
  for (const id of ['-c', '0x1; reboot', '', null]) for (const f of ['focar', 'fechar']) await assert.rejects(c.fazer(f, id), /janela inválida/, String(id));
});

test('Linux (Sway): as janelas saem da árvore dele; no GNOME e no KDE com Wayland, a mensagem diz por que não', async () => {
  const arvore = { type: 'root', nodes: [{ type: 'output', nodes: [{ type: 'workspace', nodes: [{ type: 'con', id: 7, name: 'Editor', app_id: 'foot', pid: 50, focused: true, rect: { x: 0, y: 0, width: 640, height: 720 }, nodes: [] }], floating_nodes: [{ type: 'floating_con', id: 9, name: 'Zoom', window_properties: { class: 'zoom' }, pid: 60, focused: false, rect: { x: 5, y: 6, width: 7, height: 8 } }] }] }] };
  const { c, linhas } = sistemaFalso('linux', { ...SWAY, responder: (p) => (p.args.includes('get_tree') ? JSON.stringify(arvore) : '') });
  assert.deepEqual((await c.fazer('janelas')).map((j) => [j.id, j.titulo, j.app, j.pid, j.frente]), [['7', 'Editor', 'foot', 50, true], ['9', 'Zoom', 'zoom', 60, false]]);
  await c.fazer('focar', '7');
  assert.equal(linhas().at(-1), 'swaymsg [con_id=7] focus');
  await assert.rejects(c.fazer('fechar', '7] kill; exec reboot'), /janela inválida/);
  await assert.rejects(sistemaFalso('linux', GNOME).c.fazer('janelas'), /no Wayland, o sistema não deixa um programa mexer nas janelas dos outros.*alt\+tab/);
});

test('Linux: o print pelo programa de cada ambiente, e o próximo quando um falha', async () => {
  const saida = path.join(HOME, 'p.png');
  const quais = (o) => linux.prints(sistemaFalso('linux', o).c, saida).map((p) => p.arquivo);
  assert.deepEqual(quais({ env: { WAYLAND_DISPLAY: 'w', XDG_CURRENT_DESKTOP: 'KDE' } }), ['spectacle', 'grim']);
  assert.deepEqual(quais(GNOME), ['gnome-screenshot', 'grim']);
  assert.deepEqual(quais({ ...X11, tem: ['scrot', 'ffmpeg', 'grim'] }), ['scrot', 'ffmpeg']);
  const { c, linhas } = sistemaFalso('linux', { ...X11, tem: ['import', 'scrot'], responder: (p) => { if (p.arquivo === 'import') return { erro: 'sem permissão' }; fs.writeFileSync(saida, 'x'); return ''; } });
  await c.fazer('print', saida);
  assert.deepEqual(linhas(), [`import -window root png:${saida}`, `scrot --overwrite ${saida}`]);
  await assert.rejects(sistemaFalso('linux', { ...X11, tem: ['pacman'] }).c.fazer('print', saida), /sudo pacman -S imagemagick/);
});

test('Linux: volume pelo PipeWire, pelo PulseAudio ou pelo ALSA; e sem placa de som', async () => {
  const falas = {
    'wpctl get-volume @DEFAULT_AUDIO_SINK@': 'Volume: 0.45 [MUTED]', 'pactl get-sink-volume @DEFAULT_SINK@': 'Volume: front-left: 39322 /  60% / -13,31 dB', 'pactl get-sink-mute @DEFAULT_SINK@': 'Mute: no',
    'amixer -M get Master': '  Front Left: Playback 65536 [72%] [on]',
  };
  const com = (tem, extra = {}) => sistemaFalso('linux', { ...X11, tem, responder: (p) => ({ ...falas, ...extra })[p.linha] ?? '' });
  assert.deepEqual(await com(['wpctl', 'pactl']).c.fazer('lerVolume'), { n: 45, mudo: true });
  assert.deepEqual(await com(['pactl']).c.fazer('lerVolume'), { n: 60, mudo: false });
  assert.deepEqual(await com(['amixer']).c.fazer('lerVolume'), { n: 72, mudo: false });
  // o wpctl existe, mas quem toca é o PulseAudio
  const { c, linhas, feitos } = com(['wpctl', 'pactl'], { 'wpctl get-volume @DEFAULT_AUDIO_SINK@': { erro: 'Could not connect to PipeWire' } });
  await c.fazer('porVolume', 130);
  assert.equal(linhas().at(-1), 'pactl set-sink-volume @DEFAULT_SINK@ 100%', 'nunca acima de 100%');
  assert.equal(feitos.find((p) => p.arquivo === 'pactl').env.LC_ALL, 'C', 'a resposta é lida em inglês');
  await assert.rejects(com(['pactl'], { 'pactl get-sink-volume @DEFAULT_SINK@': { erro: 'No PulseAudio daemon' } }).c.fazer('lerVolume'), /nenhuma saída de som ligada/);
  await assert.rejects(com(['zypper']).c.fazer('lerVolume'), /sudo zypper install pulseaudio-utils/);
});

test('Linux: brilho pela tela do notebook, sem nunca apagar a tela; bateria do computador, e não a do mouse', async () => {
  const luz = pasta('luz/intel_backlight');
  fs.mkdirSync(path.join(HOME, 'luz', 'acpi_video0'), { recursive: true });
  const por = (d, o) => { for (const [k, v] of Object.entries(o)) fs.writeFileSync(path.join(d, k), `${v}\n`); };
  por(luz, { max_brightness: 400, brightness: 200 });
  const { c, linhas } = sistemaFalso('linux', { ...X11, responder: (p) => { if (p.arquivo === 'busctl') por(luz, { brightness: p.args.at(-1) }); return ''; } });
  const o = { pasta: path.join(HOME, 'luz') };
  assert.equal(await linux.brilho(c, null, o), 50);
  assert.equal(await linux.brilho(c, 25, o), 25);
  assert.match(linhas()[0], /SetBrightness ssu backlight intel_backlight 100$/);
  await linux.brilho(c, 0, o);
  assert.match(linhas()[1], /intel_backlight 1$/);
  await assert.rejects(linux.brilho(sistemaFalso('linux', { ...X11, tem: [] }).c, null, { pasta: path.join(HOME, 'nada') }), /Num monitor à parte, use os botões dele/);
  por(pasta('forca/hidpp_battery_0'), { type: 'Battery', scope: 'Device', capacity: 5, status: 'Discharging' });
  por(pasta('forca/BAT1'), { type: 'Battery', capacity: 81, status: 'Discharging' });
  por(pasta('forca/AC'), { type: 'Mains' });
  assert.deepEqual(linux.bateria(c, { pasta: path.join(HOME, 'forca') }), { n: 81, tomada: false });
  por(path.join(HOME, 'forca', 'BAT1'), { status: 'Full' });
  assert.equal(linux.bateria(c, { pasta: path.join(HOME, 'forca') }).tomada, true);
  assert.equal(linux.bateria(c, { pasta: path.join(HOME, 'nada') }), null);
});

test('Linux: música por quem está tocando; sem ninguém, a tecla do teclado', async () => {
  const responder = (p) => {
    if (p.args.includes('list')) return 'org.freedesktop.DBus 1\norg.mpris.MediaPlayer2.firefox.instance_1 2\norg.mpris.MediaPlayer2.spotify 3\n';
    if (p.args.includes('PlaybackStatus')) return p.args.some((a) => a.endsWith('spotify')) ? 's "Playing"' : 's "Paused"';
    if (p.args.includes('Metadata')) return JSON.stringify({ data: { 'xesam:title': { type: 's', data: 'Aquarela' }, 'xesam:artist': { type: 'as', data: ['Toquinho', 'Vinicius'] } } });
    return '';
  };
  const { c, linhas } = sistemaFalso('linux', { ...X11, responder });
  assert.deepEqual(await c.fazer('tocando'), { titulo: 'Aquarela', artista: 'Toquinho, Vinicius', estado: 'Playing', onde: 'spotify' });
  await c.fazer('midia', 'proxima');
  assert.equal(linhas().at(-1), 'busctl --user call org.mpris.MediaPlayer2.spotify /org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player Next');
  const vazio = sistemaFalso('linux', X11);
  assert.equal(await vazio.c.fazer('tocando'), null);
  await vazio.c.fazer('midia', 'tocar_pausar');
  assert.equal(vazio.linhas().at(-1), 'xdotool key XF86AudioPlay');
});

test('Linux: desligar espera 1 minuto e dá para cancelar; sair da conta do jeito de cada ambiente', async () => {
  let marcado = false;
  const { c, linhas } = sistemaFalso('linux', { ...X11, responder: (p) => { if (p.args.includes('ScheduleShutdown')) marcado = true; if (p.args.includes('CancelScheduledShutdown')) { const r = `b ${marcado}`; marcado = false; return r; } return ''; } });
  const antes = Date.now();
  await c.fazer('energia', 'reiniciar');
  const m = /ScheduleShutdown st reboot (\d+)$/.exec(linhas()[0]);
  const daqui = Number(m[1]) / 1000 - antes;
  assert.ok(daqui > 59000 && daqui < 62000, `${daqui} ms`);
  await c.fazer('energia', 'cancelar');
  await assert.rejects(c.fazer('energia', 'cancelar'), /não havia desligamento marcado/);
  const semBusctl = sistemaFalso('linux', { ...X11, tem: ['shutdown', 'loginctl'] });
  for (const oque of ['desligar', 'reiniciar', 'cancelar', 'suspender']) await semBusctl.c.fazer('energia', oque);
  assert.deepEqual(semBusctl.linhas(), ['shutdown -h +1', 'shutdown -r +1', 'shutdown -c', 'loginctl suspend']);
  for (const [ambiente, linha] of [['GNOME', 'gnome-session-quit --logout --no-prompt'], ['XFCE', 'xfce4-session-logout --logout'], ['KDE', 'busctl --user call org.kde.Shutdown /Shutdown org.kde.Shutdown logout']]) {
    const f = sistemaFalso('linux', { env: { DISPLAY: ':0', XDG_CURRENT_DESKTOP: ambiente } });
    await f.c.fazer('energia', 'sair');
    assert.equal(f.linhas()[0], linha);
  }
  await assert.rejects(sistemaFalso('linux', { env: { DISPLAY: ':0', XDG_SESSION_ID: '3; reboot' } }).c.fazer('energia', 'sair'), /não achei como sair/);
});

test('Linux: bloquear diz se quem bloqueia respondeu', async () => {
  const f = sistemaFalso('linux', { ...X11, responder: (p) => (p.linha.includes('org.cinnamon.ScreenSaver') || p.arquivo !== 'busctl' ? '' : { erro: 'The name is not activatable' }) });
  assert.equal(await f.c.fazer('bloquear'), true);
  const semNinguem = sistemaFalso('linux', { ...X11, tem: ['busctl', 'loginctl'], responder: (p) => (p.arquivo === 'busctl' ? { erro: 'x' } : '') });
  assert.equal(await semNinguem.c.fazer('bloquear'), false);
  await assert.rejects(sistemaFalso('linux', { ...X11, tem: [] }).c.fazer('bloquear'), /não achei o bloqueio de tela/);
});

test('Linux: copiar e colar; o que um gerenciador de senhas marcou não é lido', async () => {
  const f = sistemaFalso('linux', { ...SWAY, responder: (p) => (p.args.includes('--list-types') ? 'text/plain\nx-kde-passwordManagerHint\n' : 'segredo') });
  assert.equal(await f.c.fazer('lerCopiado', 100), null);
  assert.equal(f.feitos.length, 1, 'nem pede o texto');
  const x = sistemaFalso('linux', { ...X11, tem: ['xclip'], responder: (p) => (p.args.includes('TARGETS') ? 'UTF8_STRING' : 'olá mundo') });
  await x.c.fazer('copiar', 'a\nb');
  assert.deepEqual([x.feitos[0].args, x.feitos[0].entrada], [['-selection', 'clipboard', '-in'], 'a\nb']);
  assert.equal(await x.c.fazer('lerCopiado', 3), 'olá', 'só até o limite');
  const imagem = sistemaFalso('linux', { ...X11, tem: ['xsel'], responder: () => ({ erro: 'sem texto' }) });
  assert.equal(await imagem.c.fazer('lerCopiado', 100), '');
  await assert.rejects(sistemaFalso('linux', { env: {} }).c.fazer('copiar', 'x'), /sem tela gráfica não há área de transferência/);
  await assert.rejects(sistemaFalso('linux', { ...SWAY, tem: ['apt-get'] }).c.fazer('copiar', 'x'), /sudo apt install wl-clipboard/);
});

test('Linux: a notificação sai pelo notify-send ou pelo barramento; sem nada que a mostre, a mensagem não manda instalar o que já existe', async () => {
  const f = sistemaFalso('linux', X11);
  await f.c.fazer('notificar', '-título', '--corpo');
  assert.deepEqual(f.feitos[0].args, ['--app-name=Gemini Code', '--', '-título', '--corpo']);
  const b = sistemaFalso('linux', { ...X11, tem: ['busctl'] });
  await b.c.fazer('notificar', '--user', 'x');
  assert.ok(b.feitos[0].args.indexOf('--') < b.feitos[0].args.indexOf('--user', 1));
  await assert.rejects(sistemaFalso('linux', { ...SWAY, responder: () => ({ erro: 'not provided by any .service files' }) }).c.fazer('notificar', 'a', 'b'), /nada nesta sessão mostra notificações agora .*dunst ou o mako/);
  await assert.rejects(sistemaFalso('linux', { ...X11, tem: ['apt-get'] }).c.fazer('notificar', 'a', 'b'), /sudo apt install libnotify-bin/);
});

test('Linux: papel de parede e tema do jeito de cada ambiente; quando o ambiente não guarda, isso é dito', async () => {
  const foto = path.join(HOME, 'praia "1".png');
  const url = pathToFileURL(foto).href;
  const guarda = () => { const g = {}; return (p) => { if (p.arquivo !== 'gsettings') return p.args.includes('-l') ? '/backdrop/screen0/monitoreDP-1/workspace0/last-image\n/backdrop/x/color' : ''; const [op, e, k, v] = p.args; if (op === 'set') { g[`${e} ${k}`] = v; return ''; } return `'${g[`${e} ${k}`] || ''}'`; }; };
  const linhasDe = async (ambiente, nome, valor, o = {}) => { const f = sistemaFalso('linux', { env: { DISPLAY: ':0', XDG_CURRENT_DESKTOP: ambiente }, responder: guarda(), ...o }); await f.c.fazer(nome, valor); return f.linhas().filter((l) => !/ get | -l$/.test(l)); };
  assert.deepEqual(await linhasDe('KDE', 'papelDeParede', foto), [`plasma-apply-wallpaperimage ${foto}`]);
  assert.deepEqual(await linhasDe('XFCE', 'papelDeParede', foto), [`xfconf-query -c xfce4-desktop -p /backdrop/screen0/monitoreDP-1/workspace0/last-image -s ${foto}`]);
  assert.deepEqual(await linhasDe('ubuntu:GNOME', 'papelDeParede', foto), ['picture-uri', 'picture-uri-dark'].map((k) => `gsettings set org.gnome.desktop.background ${k} ${url}`));
  assert.deepEqual(await linhasDe('MATE', 'papelDeParede', foto), [`gsettings set org.mate.background picture-filename ${foto}`]);
  assert.deepEqual(await linhasDe('', 'papelDeParede', foto), [`feh --bg-fill -- ${foto}`]);
  assert.deepEqual(await linhasDe('sway', 'papelDeParede', foto, SWAY), [`swaymsg output * bg "${foto.replace(/["\\]/g, '\\$&')}" fill`], 'as aspas do nome não fecham as do Sway');
  assert.deepEqual(await linhasDe('KDE', 'tema', true), ['plasma-apply-colorscheme BreezeDark']);
  assert.ok((await linhasDe('GNOME', 'tema', false)).includes('gsettings set org.gnome.desktop.interface color-scheme prefer-light'));
  await assert.rejects(linhasDe('GNOME', 'tema', true, { responder: () => "'default'" }), /o ambiente não guardou essa mudança/, 'sem o dconf, o gsettings diz que gravou e não grava');
});

test('v0.116.0: no Mac, o papel de parede só está trocado quando o próprio Mac diz que é essa a imagem', async () => {
  const foto = path.join(HOME, 'praia ção.png');
  const leituras = ['/System/Library/CoreServices/DefaultDesktop.heic', '/System/Library/CoreServices/DefaultDesktop.heic', foto.normalize('NFD')];
  const m = sistemaFalso('darwin', { responder: (p) => (/get picture/.test(p.linha) ? leituras.shift() : '') });
  await m.c.fazer('papelDeParede', foto);
  assert.equal(leituras.length, 0, 'esperou as duas respostas com a imagem de antes');
  assert.equal(m.feitos.filter((p) => /set picture/.test(p.linha)).length, 1, 'pediu uma vez só');
  // sem saber ler qual é, não segura ninguém
  const calado = sistemaFalso('darwin', { responder: () => '' });
  await calado.c.fazer('papelDeParede', foto);
  assert.equal(calado.feitos.length, 2);
});

test('Linux: Wi-Fi e Bluetooth pelo programa de cada um, ou pelo rfkill', async () => {
  let wifi = 'enabled';
  const n = sistemaFalso('linux', { ...X11, responder: (p) => { if (p.linha === 'nmcli radio wifi off') wifi = 'disabled'; if (p.linha === 'bluetoothctl show') return '\tPowered: yes'; return p.linha === 'nmcli radio wifi' ? wifi : ''; } });
  assert.deepEqual([await n.c.fazer('radio', 'wifi', null), await n.c.fazer('radio', 'wifi', false), await n.c.fazer('radio', 'bluetooth', null)], [true, false, true]);
  const r = sistemaFalso('linux', { ...X11, tem: ['rfkill'], responder: (p) => (p.args[0] === '--raw' ? 'wlan blocked unblocked\nwlan unblocked blocked' : '') });
  assert.equal(await r.c.fazer('radio', 'wifi', true), false, 'a chave do próprio aparelho continua desligada');
  assert.ok(r.linhas().includes('rfkill unblock wlan'));
  assert.equal(await r.c.fazer('radio', 'bluetooth', null), null);
  assert.equal(await sistemaFalso('linux', { ...X11, tem: [] }).c.fazer('radio', 'wifi', null), null);
});

test('Linux: os apps instalados, pelo nome em português; o que é para esconder fica de fora', () => {
  const daPessoa = pasta('apps-da-pessoa');
  const doSistema = pasta('apps-do-sistema');
  const por = (d, n, t) => fs.writeFileSync(path.join(d, n), t);
  por(doSistema, 'calc.desktop', '# x\n[Desktop Entry]\nType=Application\nName=Calculator\nName[pt_BR]=Calculadora\nGenericName=Conta\nExec=calc\n[Desktop Action novo]\nName=Nova janela\n');
  por(doSistema, 'oculto.desktop', '[Desktop Entry]\nType=Application\nName=Oculto\nExec=x\nNoDisplay=true\n');
  por(doSistema, 'link.desktop', '[Desktop Entry]\nType=Link\nName=Site\nURL=https://x\n');
  por(doSistema, 'removido.desktop', '[Desktop Entry]\nType=Application\nName=Removido\nExec=x\n');
  por(daPessoa, 'removido.desktop', '[Desktop Entry]\nType=Application\nName=Removido\nExec=x\nHidden=true\n');
  por(doSistema, 'leia.txt', 'x');
  const { c } = sistemaFalso('linux', X11);
  assert.deepEqual(linux.apps(c, { pastas: [daPessoa, doSistema, path.join(HOME, 'nao-existe')] }), [{ nome: 'Calculadora', outros: ['Calculator', 'Conta', 'calc'], id: path.join(doSistema, 'calc.desktop') }]);
  assert.equal(linux.lerDesktop('Name=x'), null);
});

test('Linux: sem o gio, a lixeira é a mesma do gerenciador de arquivos, e nada se perde com nomes iguais', () => {
  const casa = pasta('casa-da-lixeira');
  const agora = new Date(2026, 11, 23, 9, 5, 7);
  const guardado = (n) => fs.readFileSync(path.join(casa, '.local/share/Trash/files', n), 'utf8');
  const a = path.join(HOME, 'ação 1%.txt');
  for (const dentro of ['primeiro', 'segundo']) { fs.writeFileSync(a, dentro); linux.paraALixeira(a, { casa, agora }); assert.equal(fs.existsSync(a), false); }
  assert.deepEqual([guardado('ação 1%.txt'), guardado('ação 1%.txt.2')], ['primeiro', 'segundo']);
  const ficha = fs.readFileSync(path.join(casa, '.local/share/Trash/info/ação 1%.txt.trashinfo'), 'utf8');
  assert.equal(ficha, `[Trash Info]\nPath=${a.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=2026-12-23T09:05:07\n`);
});

test('Linux: gravar a tela pelo programa da sessão; no GNOME e no KDE com Wayland, a mensagem diz o gravador deles', async () => {
  assert.match((await sistemaFalso('linux', X11).c.fazer('gravador', '/x.mp4', 5)).args.join(' '), /-f x11grab .*-i :0 -t 5 .*-n \/x\.mp4$/);
  assert.deepEqual((await sistemaFalso('linux', SWAY).c.fazer('gravador', '/x.mp4', 5)).args.slice(0, 7), ['--preserve-status', '-s', 'INT', '-k', '10', '5', 'wf-recorder']);
  // o wf-recorder que trava (ou que não existe): por fotos seguidas, e sem mandar instalar nada
  const travado = sistemaFalso('linux', { ...SWAY, responder: (p) => (p.arquivo === 'timeout' ? { codigo: 137 } : '') });
  const p = await travado.c.fazer('gravador', '/x.mp4', 5);
  assert.equal(p.arquivo, process.execPath);
  assert.deepEqual([path.basename(p.args[0]), path.basename(p.args[1]), path.basename(p.args[2]), ...p.args.slice(3)], ['gravarPorFotos.js', 'grim', 'ffmpeg', '5', '/x.mp4']);
  assert.match((await sistemaFalso('linux', { ...SWAY, tem: ['grim', 'ffmpeg'] }).c.fazer('gravador', '/x.mp4', 5)).args[0], /gravarPorFotos\.js$/);
  await assert.rejects(sistemaFalso('linux', { ...SWAY, tem: ['grim'] }).c.fazer('gravador', '/x.mp4', 5), /falta um programa.*wf-recorder/);
  await assert.rejects(sistemaFalso('linux', GNOME).c.fazer('gravador', '/x.mp4', 5), /ctrl\+alt\+shift\+R no GNOME, o Spectacle no KDE/);
});

test('Linux: os botões da janela pedida; sem a biblioteca, a mensagem diz o que instalar', async () => {
  const { c, feitos } = sistemaFalso('linux', { ...X11, responder: (p) => (p.args.includes('-c') ? '' : '{"janela":"x","itens":[]}') });
  await c.fazer('elementos', { pid: 7, titulo: "d'água", x: 3, y: 4 }, 250);
  assert.deepEqual(feitos.at(-1).args.slice(2), ['listar', '7', "d'água", '250', 'tela', '3', '4']);
  await c.fazer('elementos', null, 10);
  assert.deepEqual(feitos.at(-1).args.slice(2), ['listar', '0', '', '10', 'tela', '0', '0']);
  const g = sistemaFalso('linux', { ...GNOME, tem: ['apt-get'], responder: (p) => (p.args.includes('-c') ? { erro: "No module named 'gi'" } : '') });
  await assert.rejects(g.c.fazer('elementos', null, 10), /sudo apt install python3-gi gir1\.2-atspi-2\.0/);
});

test('Linux: quem mais usa o computador, lido do /proc: o nome pode ter espaço e parêntese', async () => {
  const proc = pasta('proc');
  const por = (pid, nome, tempo, paginas) => fs.writeFileSync(path.join(pasta(`proc/${pid}`), 'stat'), `${pid} (${nome}) S 1 1 1 0 -1 0 0 0 0 0 ${tempo} 0 0 0 20 0 1 0 100 0 ${paginas} 0`);
  por(10, 'Web Content', 100, 25600); por(11, 'Web Content', 50, 25600); por(12, 'a) S (b', 5, 256);
  fs.mkdirSync(path.join(proc, 'self'), { recursive: true });
  const l = await linux.programas(null, { pasta: proc, esperaMs: 5 });
  assert.deepEqual(l, [{ nome: 'Web Content', cpu: 0, mb: 200, n: 2 }, { nome: 'a) S (b', cpu: 0, mb: 1, n: 1 }]);
});

// ---------------------------------------------------------------------------
// Mac
// ---------------------------------------------------------------------------

test('Mac: teclas, janelas e a permissão que falta, em palavras', async () => {
  const doScript = (p) => p.args[p.args.length - 1];
  assert.equal(doScript(mac.teclas(['cmd', 'shift'], '4')), 'tell application "System Events" to keystroke "4" using {command down, shift down}');
  assert.equal(doScript(mac.teclas(['alt'], 'left')), 'tell application "System Events" to key code 123 using {option down}');
  assert.equal(doScript(mac.teclas([], 'super')), 'tell application "System Events" to key code 49 using {command down}');
  assert.throws(() => mac.teclas([], 'insert'), /não existe no Mac/);
  for (const id of ['1', '1:2; x', '"', null, '1:2:3']) assert.throws(() => mac.focar(id), /janela inválida/, String(id));
  assert.throws(() => mac.clicar(1.5, 2), /número inválido/);
  const semPermissao = sistemaFalso('darwin', { responder: () => ({ erro: '16:28: execution error: System Events got an error: osascript is not allowed assistive access. (-1719)' }) });
  await assert.rejects(semPermissao.c.fazer('teclas', [], 'enter'), /o macOS não deixou\. Em Ajustes do Sistema › Privacidade e Segurança, ligue o Terminal/);
  // o mesmo número, outro motivo: a janela já tinha fechado (e não falta permissão nenhuma)
  const fechou = sistemaFalso('darwin', { responder: () => ({ erro: "44:120: execution error: System Events got an error: Can’t get window 2 of process \"Google Chrome\". Invalid index. (-1719)" }) });
  await assert.rejects(fechou.c.fazer('fechar', '5:2'), /essa janela já não está aberta/);
  const outro = sistemaFalso('darwin', { responder: () => ({ erro: '0:0: execution error: Error: Error: o app não aceitou fechar (-2700)' }) });
  await assert.rejects(outro.c.fazer('fechar', '5:1', { app: true }), { message: 'o app não aceitou fechar' });
});

test('Mac: o print sai do tamanho da medida do clique, também numa tela Retina', async () => {
  const saida = path.join(HOME, 'mac.png');
  const { c, linhas } = sistemaFalso('darwin', { responder: (p) => { if (p.arquivo === 'screencapture') fs.writeFileSync(saida, 'x'); return p.arquivo === 'osascript' ? '1440x900\n' : ''; } });
  await c.fazer('print', saida);
  assert.deepEqual([linhas()[0], linhas()[2]], [`screencapture -x -t png ${saida}`, `sips --resampleHeightWidth 900 1440 ${saida}`]);
  await assert.rejects(sistemaFalso('darwin').c.fazer('print', path.join(HOME, 'nao-saiu.png')), /Gravação de Tela/);
});

test('Mac: som, música, bateria, Wi-Fi, Bluetooth, área de transferência e energia', async () => {
  const falas = [];
  const { c, linhas, feitos } = sistemaFalso('darwin', { responder: (p) => { const i = falas.findIndex(([re]) => re.test(p.linha)); return i < 0 ? '' : falas[i][1]; } });
  const quando = (...l) => { falas.length = 0; falas.push(...l); feitos.length = 0; };
  quando([/get volume settings/, '40|true\n']);
  assert.deepEqual(await c.fazer('lerVolume'), { n: 40, mudo: true });
  quando([/get volume settings/, 'missing value|missing value']);
  await assert.rejects(c.fazer('lerVolume'), /esta saída de som não deixa/);
  quando([/player state/, 'playing|Toquinho|Aquarela | ao vivo\n']);
  assert.deepEqual(await c.fazer('tocando'), { estado: 'playing', artista: 'Toquinho', titulo: 'Aquarela | ao vivo' });
  quando([/pmset/, "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t83%; discharging; 4:12 remaining\n"]);
  assert.deepEqual(await c.fazer('bateria'), { n: 83, tomada: false });
  quando([/pmset/, "Now drawing from 'AC Power'\n"]);
  assert.equal(await c.fazer('bateria'), null);
  quando([/listallhardwareports/, 'Hardware Port: Ethernet\nDevice: en0\n\nHardware Port: Wi-Fi\nDevice: en1\n'], [/getairportpower/, 'Wi-Fi Power (en1): Off\n']);
  assert.equal(await c.fazer('radio', 'wifi', false), false);
  assert.ok(linhas().includes('networksetup -setairportpower en1 off'));
  quando([/blueutil/, '1\n']);
  assert.equal(await c.fazer('radio', 'bluetooth', null), true);
  await assert.rejects(sistemaFalso('darwin', { tem: ['osascript'] }).c.fazer('radio', 'bluetooth', true), /brew install blueutil/);
  quando([/ConcealedType/, 'true\n'], [/pbpaste/, 'segredo']);
  assert.equal(await c.fazer('lerCopiado', 100), null);
  assert.ok(!linhas().some((l) => l.startsWith('pbpaste')), 'nem pede o texto');
  quando([/ConcealedType/, 'false\n'], [/pbpaste/, 'olá']);
  assert.equal(await c.fazer('lerCopiado', 2), 'ol');
  assert.equal(feitos.at(-1).env.LC_CTYPE, 'UTF-8', 'sem o idioma, os acentos se perdem');
  quando();
  await c.fazer('energia', 'desligar');
  assert.match(linhas()[0], /System Events" to shut down/);
  await assert.rejects(c.fazer('energia', 'hibernar'), /use "suspender"/);
  await assert.rejects(c.fazer('energia', 'cancelar'), /cancele na janela que apareceu/);
});

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

test('Windows: mouse, teclas e roda, com os números de cada botão', async () => {
  const { c, feitos } = sistemaFalso('win32');
  const fim = async (nome, ...args) => { await c.fazer(nome, ...args); return feitos.at(-1).script.split('[GcTela]::Nitido(); ').pop().replace(/^.*\[GcTela\]::Nitido\(\); /s, ''); };
  assert.equal(await fim('clicar', 7, 8, { botao: 3 }), '[GcTela]::Ir(7,8); Start-Sleep -Milliseconds 40; [GcTela]::Botao(8,0); [GcTela]::Botao(16,0)');
  assert.equal(await fim('rolar', false, 2), '[GcTela]::Botao(2048,-240)');
  assert.equal(await fim('rolar', true, 2), '[GcTela]::Botao(4096,240)');
  assert.equal(await fim('teclas', ['ctrl', 'shift'], 't'), '[GcTela]::Teclas(@(17,16,84))');
  assert.equal(await fim('teclas', ['shift'], 'left'), '[GcTela]::Teclas(@(16,293))', 'a seta com a marca de "estendida": sem ela, shift+seta não seleciona');
  assert.deepEqual(['f1', 'f12', 'enter', 'super', 'a', '7'].map(win.vk), [0x70, 0x7b, 0x0d, 0x5b, 0x41, 0x37]);
});

test('Windows: a resposta de cada script é entendida', async () => {
  let fala = '';
  const { c, linhas, feitos } = sistemaFalso('win32', { responder: () => fala });
  const com = async (saida, nome, ...args) => { fala = saida; return c.fazer(nome, ...args); };
  assert.deepEqual(await com('55 mudo\r\n', 'lerVolume'), { n: 55, mudo: true });
  assert.deepEqual(await com('0\r\n', 'lerVolume'), { n: 0, mudo: false });
  assert.deepEqual(await com('{"bateria":-1,"tomada":true}', 'bateria'), null);
  assert.deepEqual(await com('{"bateria":80,"tomada":false}', 'bateria'), { n: 80, tomada: false });
  assert.equal(await com('sem', 'radio', 'wifi', null), null);
  assert.equal(await com('On', 'radio', 'bluetooth', true), true);
  assert.equal(await com('{}', 'tocando'), null);
  assert.equal(await com('senha', 'lerCopiado', 100), null);
  assert.equal(await com(Buffer.from('olá\r\nmundo').toString('base64'), 'lerCopiado', 100), 'olá\r\nmundo');
  assert.deepEqual(await com('', 'janelas'), []);
  feitos.length = 0;
  for (const oque of ['reiniciar', 'desligar', 'sair', 'cancelar']) await com('', 'energia', oque);
  assert.deepEqual(linhas().map((l) => l.replace(/ \/c .*/, '')), ['shutdown.exe /r /t 60', 'shutdown.exe /s /t 60', 'shutdown.exe /l', 'shutdown.exe /a']);
  await assert.rejects(com({ codigo: 1116, erro: 'x' }, 'energia', 'cancelar'), /não havia desligamento marcado/);
  assert.equal((await c.fazer('gravador', 'C:\\v.mp4', 5)).parar, 'q', 'o ffmpeg fecha o vídeo direito com um "q"');
  await assert.rejects(sistemaFalso('win32', { tem: [] }).c.fazer('gravador', 'C:\\v.mp4', 5), /winget install -e --id Gyan\.FFmpeg/);
});

// ---------------------------------------------------------------------------
// A sessão do PowerShell, com um programa que fala o mesmo protocolo
// ---------------------------------------------------------------------------

test('Windows: um PowerShell só para muitos pedidos; se ele cai ou demora, o próximo pedido abre outro', async (t) => {
  const P = require('../src/pc/powershell');
  // responde "PID texto"; os pedidos "cai", "demora" e "erro" fazem isso mesmo
  const imita = path.join(HOME, 'imita-powershell.js');
  fs.writeFileSync(imita, `const r = (n, ok, t) => process.stdout.write('gc:' + n + ':' + ok + ':' + Buffer.from(t).toString('base64') + '\\n');
    if (process.argv[2] === 'nem-abre') process.exit(1);
    process.stdout.write('aviso qualquer\\n'); r(0, 'ok', '');
    require('readline').createInterface({ input: process.stdin }).on('line', (l) => { const p = JSON.parse(l); if (p.s === 'cai') process.exit(3); if (p.s === 'demora') return; r(p.n, p.s === 'erro' ? 'erro' : 'ok', p.s === 'erro' ? 'não deu: ação' : process.pid + ' ' + p.t); });`);
  const pedir = (script, entrada, o = {}) => P.pedir({ caminho: process.execPath, args: [imita, o.arg || ''], script, entrada }, { prazoMs: 10000, spawnFn: spawn, ...o });
  t.after(() => P.fechar());
  const [a, b] = await Promise.all([pedir('x', 'olá "mundo"\n2'), pedir('x', 'dois')]);
  const pid = (r) => r.saida.split(' ')[0];
  assert.deepEqual([a.ok, a.saida, pid(b)], [true, `${pid(a)} olá "mundo"\n2`, pid(a)], 'os dois no mesmo');
  assert.deepEqual(await pedir('erro'), { ok: false, motivo: 'falhou', codigo: 1, saida: '', erro: 'não deu: ação' });
  assert.match((await pedir('cai')).erro, /fechou no meio do pedido/);
  const depois = await pedir('x', 'a');
  assert.notEqual(pid(depois), pid(a));
  const lento = await pedir('demora', '', { prazoMs: 300 });
  assert.deepEqual([lento.ok, lento.motivo], [false, 'prazo']);
  assert.notEqual(pid(await pedir('x', 'a')), pid(depois), 'o que não respondeu foi encerrado');
  // o "Parar" também vale aqui
  const parado = pedir('demora');
  await new Promise((r) => { setTimeout(r, 200); });
  require('../src/emAndamento').interromperTodos();
  assert.deepEqual([(await parado).interrompido, P.aberta()], [true, false]);
  assert.equal(await pedir('x', '', { arg: 'nem-abre' }), null, 'sem a sessão, quem chama roda do jeito de sempre');
});

// ---------------------------------------------------------------------------
// Celular
// ---------------------------------------------------------------------------

test('celular: volume, brilho, lanterna, copiar e bateria pelo Termux:API; o que o Android não deixa é dito', async () => {
  let volume = 7;
  const { c, linhas, feitos } = sistemaFalso('android', { env: { PREFIX: '/data/data/com.termux/files/usr' }, responder: (p) => {
    if (p.linha === 'termux-volume') return JSON.stringify([{ stream: 'call', volume: 1, max_volume: 5 }, { stream: 'music', volume, max_volume: 15 }]);
    if (p.arquivo === 'termux-volume') volume = Number(p.args[1]);
    if (p.arquivo === 'termux-battery-status') return '{"percentage": 81, "plugged": "UNPLUGGED", "temperature": 31.299}';
    return p.arquivo === 'termux-clipboard-get' ? 'olá\n' : '';
  } });
  assert.deepEqual(await c.fazer('lerVolume'), { n: 47, mudo: false });
  await c.fazer('mudo', true);
  assert.deepEqual(await c.fazer('lerVolume'), { n: 0, mudo: true });
  await c.fazer('mudo', false);
  assert.deepEqual(await c.fazer('lerVolume'), { n: 47, mudo: false }, 'volta para o volume de antes');
  assert.equal(await c.fazer('brilho', 60), 60);
  assert.equal(linhas().at(-1), 'termux-brightness 153');
  await c.fazer('lanterna', true);
  assert.equal(linhas().at(-1), 'termux-torch on');
  await c.fazer('copiar', '-x "a"');
  assert.deepEqual([feitos.at(-1).args, feitos.at(-1).entrada], [[], '-x "a"']);
  assert.equal(await c.fazer('lerCopiado', 100), 'olá');
  assert.deepEqual(await c.fazer('bateria'), { n: 81, tomada: false, temperatura: 31.3 });
  await assert.rejects(c.fazer('brilho', null), /não deixa ler o brilho/);
  await assert.rejects(c.fazer('radio', 'wifi', false), /desde o Android 10, só a pessoa/);
  await assert.rejects(c.fazer('apps'), /o Android não deixa o Termux fazer isso/);
  await assert.rejects(sistemaFalso('android', { tem: [] }).c.fazer('lanterna', true), /pkg install termux-api/);
});

test('celular: gravar o som pelo Termux:API: espera o tempo, manda fechar também quando a pessoa para, e não atrapalha outra gravação', async () => {
  const termux = require('../src/pc/termux');
  let dito = 'Recording started: /x/som.m4a';
  const { c, linhas } = sistemaFalso('android', { env: { PREFIX: '/data/data/com.termux/files/usr' }, responder: (p) => (p.args[0] === '-f' ? dito : '') });
  const esperas = [];
  assert.equal(await termux.gravarSom(c, '/x/som.m4a', 7, { espera: async (ms) => { esperas.push(ms); } }), 7);
  assert.deepEqual(linhas(), ['termux-microphone-record -f /x/som.m4a -l 7 -e aac -b 128 -r 44100 -c 1', 'termux-microphone-record -q']);
  assert.deepEqual(esperas, [7000]);
  const gravando = termux.gravarSom(c, '/x/outro.m4a', 60);
  await new Promise((r) => { setTimeout(r, 60); });
  require('../src/emAndamento').interromperTodos();
  assert.equal(await gravando, 0, 'parou na hora, e não daqui a 60 s');
  assert.equal(linhas().at(-1), 'termux-microphone-record -q');
  dito = 'Recording already in progress!';
  await assert.rejects(termux.gravarSom(c, '/x/mais.m4a', 1), /já está gravando outra coisa/);
  assert.equal(linhas().at(-1).includes('-q'), false, 'a gravação que já existia não é fechada');
  dito = 'Please grant the following permission to use this command: android.permission.RECORD_AUDIO';
  await assert.rejects(termux.gravarSom(c, '/x/mais.m4a', 1), /pediu a permissão de microfone/);
});

// ---------------------------------------------------------------------------
// Abrir no app padrão, e quem é o nosso terminal
// ---------------------------------------------------------------------------

test('abrir no app padrão: por argumento em cada sistema; o explorer diz que deu errado até quando abre', async () => {
  const A = require('../src/abrir');
  const com = async (plataforma, alvo, o) => { const f = sistemaFalso(plataforma, o); return [await A.abrir(alvo, { c: f.c }), f.linhas()]; };
  assert.deepEqual(await com('darwin', '-rf'), [true, ['open ./-rf']], 'um caminho nunca é lido como opção');
  assert.deepEqual(await com('win32', 'https://x.com/?a=1&b=2', { responder: () => ({ codigo: 1 }) }), [true, ['explorer.exe https://x.com/?a=1&b=2']]);
  assert.deepEqual(await com('linux', '/a.pdf', { responder: (p) => (p.arquivo === 'xdg-open' ? { codigo: 3 } : '') }), [true, ['xdg-open /a.pdf', 'gio open /a.pdf']]);
  assert.deepEqual(await com('linux', '/a.pdf', { tem: [] }), [false, []]);
  assert.deepEqual(A.passosParaAbrir('https://x.com', 'termux').map((p) => p.arquivo), ['termux-open-url', 'termux-open']);
  assert.equal(await A.copiar('x', { plataforma: 'linux', env: {} }), false);
});

test('o nosso terminal é achado pela árvore de processos', async (t) => {
  t.after(() => require('../src/pc/powershell').fechar());
  const c = pc.preparado();
  const terminal = { pid: process.ppid, app: 'qualquer', titulo: 'casa' };
  const outro = { pid: 999999, app: 'xterm', titulo: 'outro' };
  assert.equal(await pc.ehNossa(c, terminal, [terminal, outro]), true);
  assert.equal(await pc.ehNossa(c, outro, [terminal, outro]), false, 'um segundo terminal da pessoa não é o nosso');
  assert.equal(await pc.ehNossa(c, { pid: 1, app: 'firefox', titulo: 'Gemini Code — chat' }, []), true, 'a página é');
});
