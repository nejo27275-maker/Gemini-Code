// src/pc/linux.js (v0.107.0) — o lado Linux das funções do computador. Cada distribuição e cada ambiente (GNOME, KDE, XFCE,
// Sway...) tem os seus programas: aqui se tenta primeiro o que já vem instalado e, quando falta algo, a mensagem diz o que
// instalar. Tudo por argumentos (src/pc/sistema.js), nunca por uma linha de shell.
// `c` é o contexto de sistema.js: { sessao, env, tem(programa), rodar(passo), exigir(passo), falta(para, pacote...) }.
'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const limitar = (n, min = 0, max = 100) => Math.min(max, Math.max(min, Math.round(n)));
const ambienteDe = (c) => String(c.env.XDG_CURRENT_DESKTOP || '').toLowerCase();
const noSway = (c) => Boolean(c.env.SWAYSOCK) && c.tem('swaymsg');
const lerArquivo = (p) => { try { return fs.readFileSync(p, 'utf8').trim(); } catch { return ''; } };
const listar = (p) => { try { return fs.readdirSync(p); } catch { return []; } };

// ---------------------------------------------------------------------------
// Tela, mouse e teclado
// ---------------------------------------------------------------------------

/** Os passos que tiram o print, na ordem de tentar. */
function prints(c, saida) {
  const P = {
    grim: ['grim', [saida]], import: ['import', ['-window', 'root', `png:${saida}`]], maim: ['maim', [saida]], scrot: ['scrot', ['--overwrite', saida]],
    'gnome-screenshot': ['gnome-screenshot', ['-f', saida]], spectacle: ['spectacle', ['-b', '-n', '-f', '-o', saida]],
    ffmpeg: ['ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'x11grab', '-i', c.env.DISPLAY || ':0', '-frames:v', '1', '-n', saida]],
  };
  const a = ambienteDe(c);
  const ordem = c.sessao === 'wayland'
    ? (/kde/.test(a) ? ['spectacle', 'grim'] : /gnome|unity/.test(a) ? ['gnome-screenshot', 'grim'] : ['grim', 'spectacle', 'gnome-screenshot'])
    : ['import', 'maim', 'scrot', 'gnome-screenshot', 'spectacle', 'ffmpeg'];
  return ordem.filter((n) => c.tem(n)).map((n) => ({ arquivo: P[n][0], args: P[n][1] }));
}
async function print(c, saida) {
  const passos = prints(c, saida);
  if (!passos.length) c.falta('tirar o print', c.sessao === 'wayland' ? 'grim' : 'imagemagick');
  let ultimo = '';
  for (const p of passos) {
    const r = await c.rodar(p);
    if (r.ok && fs.existsSync(saida)) return;
    ultimo = r.erro || 'o print não foi gerado';
  }
  throw new Error(ultimo);
}

/** A versão do ydotool muda tudo: na 0.1 o botão é um número e a tecla vai pelo nome; na 1.x, só pelos códigos do Linux. */
async function ydotool(c) {
  if (!c.tem('ydotool')) return null;
  if (c.ydotoolNovo === undefined) { const r = await c.rodar({ arquivo: 'ydotool', args: ['help'] }); c.ydotoolNovo = !/recorder/.test(`${r.saida}${r.erro}`); }
  return { novo: c.ydotoolNovo };
}
const SEM_YDOTOOL = 'no Wayland, o mouse e o teclado precisam do ydotool com o serviço ydotoold ligado';
const comYdotool = async (c, montar) => {
  const y = await ydotool(c);
  if (!y) { try { c.falta('usar o mouse e o teclado no Wayland', 'ydotool'); } catch (e) { throw new Error(`${e.message} e ligue o serviço ydotoold (ou entre numa sessão X11).`, { cause: e }); } }
  for (const args of montar(y.novo)) {
    const r = await c.rodar({ arquivo: 'ydotool', args });
    if (!r.ok) throw new Error(/socket|ydotoold|uinput|No such file/i.test(r.erro) ? `${SEM_YDOTOOL}.` : r.erro);
  }
};
// sem um idioma em UTF-8 no ambiente (um serviço, uma rotina), o xdotool para no primeiro acento
const emUtf8 = (env) => (/utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '') ? env : { ...env, LC_ALL: 'C.UTF-8' });
const xdotool = (c, args) => { if (!c.tem('xdotool')) c.falta('usar o mouse e o teclado', 'xdotool'); return c.exigir({ arquivo: 'xdotool', args: args.map(String) }, { env: emUtf8(c.env) }); };
const sway = (c, ...args) => c.exigir({ arquivo: 'swaymsg', args: args.map(String) });

const BOTAO_SWAY = { 1: 'button1', 2: 'button2', 3: 'button3' };
const BOTAO_YD = { 1: ['0xC0', '1'], 2: ['0xC2', '3'], 3: ['0xC1', '2'] };
const BOTAO_X = { 1: '1', 2: '2', 3: '3' };

async function mover(c, x, y) {
  if (c.sessao === 'x11') return void await xdotool(c, ['mousemove', '--sync', x, y]);
  if (noSway(c)) return void await sway(c, 'seat', '-', 'cursor', 'set', x, y);
  await comYdotool(c, (novo) => [novo ? ['mousemove', '--absolute', '-x', String(x), '-y', String(y)] : ['mousemove', String(x), String(y)]]);
}
async function clicar(c, x, y, { botao = 1, duplo = false } = {}) {
  if (c.sessao === 'x11') return void await xdotool(c, ['mousemove', '--sync', x, y, 'click', ...(duplo ? ['--repeat', '2', '--delay', '60'] : []), BOTAO_X[botao]]);
  await mover(c, x, y);
  for (let i = 0; i < (duplo ? 2 : 1); i++) {
    if (noSway(c)) { for (const q of ['press', 'release']) await sway(c, 'seat', '-', 'cursor', q, BOTAO_SWAY[botao]); }
    else await comYdotool(c, (novo) => [['click', BOTAO_YD[botao][novo ? 0 : 1]]]);
  }
}
async function arrastar(c, x, y, x2, y2) {
  const pontos = Array.from({ length: 12 }, (_, i) => [Math.round(x + ((x2 - x) * (i + 1)) / 12), Math.round(y + ((y2 - y) * (i + 1)) / 12)]);
  if (c.sessao === 'x11') return void await xdotool(c, ['mousemove', '--sync', x, y, 'sleep', '0.08', 'mousedown', '1', 'sleep', '0.12', ...pontos.flatMap(([a, b]) => ['mousemove', a, b, 'sleep', '0.025']), 'sleep', '0.12', 'mouseup', '1']);
  await mover(c, x, y);
  if (noSway(c)) {
    await sway(c, 'seat', '-', 'cursor', 'press', 'button1');
    try { for (const [a, b] of pontos) await sway(c, 'seat', '-', 'cursor', 'set', a, b); } finally { await sway(c, 'seat', '-', 'cursor', 'release', 'button1'); }
    return;
  }
  const y0 = await ydotool(c);
  if (y0 && !y0.novo) throw new Error('arrastar no Wayland precisa do ydotool 1.0 ou mais novo.');
  await comYdotool(c, () => [['click', '0x40'], ...pontos.map(([a, b]) => ['mousemove', '--absolute', '-x', String(a), '-y', String(b)]), ['click', '0x80']]);
}
/** `n` passos da roda; positivo desce (ou vai para a direita). */
async function rolar(c, horizontal, n) {
  const vezes = Math.abs(n);
  if (c.sessao === 'x11') return void await xdotool(c, ['click', '--repeat', vezes, '--delay', '25', horizontal ? (n > 0 ? 7 : 6) : (n > 0 ? 5 : 4)]);
  if (noSway(c)) {
    const b = horizontal ? (n > 0 ? 'button7' : 'button6') : (n > 0 ? 'button5' : 'button4');
    for (let i = 0; i < vezes; i++) await sway(c, 'seat', '-', 'cursor', 'press', b); // aqui o "release" rolaria de novo
    return;
  }
  const y0 = await ydotool(c);
  if (y0 && !y0.novo) return teclas(c, [], { baixo: 'pagedown', cima: 'pageup', direita: 'right', esquerda: 'left' }[horizontal ? (n > 0 ? 'direita' : 'esquerda') : (n > 0 ? 'baixo' : 'cima')]);
  // na roda do Linux, para cima é positivo
  await comYdotool(c, () => [['mousemove', '--wheel', '-x', String(horizontal ? n : 0), '-y', String(horizontal ? 0 : -n)]]);
}

// os nomes do X (xdotool, wtype) e os códigos do Linux (ydotool 1.x; input-event-codes.h)
const NOMES_X = Object.freeze({ __proto__: null, enter: 'Return', tab: 'Tab', esc: 'Escape', space: 'space', backspace: 'BackSpace', delete: 'Delete', insert: 'Insert', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End', pageup: 'Prior', pagedown: 'Next', print: 'Print', menu: 'Menu', capslock: 'Caps_Lock', ctrl: 'Control_L', alt: 'Alt_L', shift: 'Shift_L', super: 'Super_L', cmd: 'Super_L', plus: 'plus', minus: 'minus' });
const nomeX = (t) => NOMES_X[t] || (/^f\d+$/.test(t) ? t.toUpperCase() : t);
const CODIGOS = Object.freeze({
  __proto__: null, enter: 28, tab: 15, esc: 1, space: 57, backspace: 14, delete: 111, insert: 110, up: 103, down: 108, left: 105, right: 106, home: 102, end: 107, pageup: 104, pagedown: 109, print: 99, menu: 127, capslock: 58,
  ctrl: 29, alt: 56, shift: 42, super: 125, cmd: 125, plus: 13, minus: 12,
  f1: 59, f2: 60, f3: 61, f4: 62, f5: 63, f6: 64, f7: 65, f8: 66, f9: 67, f10: 68, f11: 87, f12: 88,
  ...Object.fromEntries([...'1234567890'].map((t, i) => [t, i + 2])),
  ...Object.fromEntries([...'qwertyuiop'].map((t, i) => [t, i + 16])), ...Object.fromEntries([...'asdfghjkl'].map((t, i) => [t, i + 30])), ...Object.fromEntries([...'zxcvbnm'].map((t, i) => [t, i + 44])),
});
const MOD_X = { ctrl: 'ctrl', alt: 'alt', shift: 'shift', super: 'super', cmd: 'super' };
const MOD_WTYPE = { ctrl: 'ctrl', alt: 'alt', shift: 'shift', super: 'logo', cmd: 'logo' };

/** O wtype só funciona nos ambientes que têm o teclado virtual do wlroots (Sway, Hyprland, labwc...). */
async function comWtype(c, args) {
  if (!c.tem('wtype') || c.semWtype) return false;
  // a pausa: sem ela, a primeira letra se perde enquanto o ambiente aceita o teclado novo. A tecla vazia no fim: o GTK 3 não
  // vê a última do teclado virtual (um ctrl+a sozinho não selecionava nada)
  const r = await c.rodar({ arquivo: 'wtype', args: ['-s', '120', ...args, '-p', 'VoidSymbol'] }, { env: emUtf8(c.env) });
  if (r.ok) return true;
  c.semWtype = true;
  return false;
}
async function teclas(c, mods, tecla) {
  if (c.sessao === 'x11') return void await xdotool(c, ['key', '--clearmodifiers', [...mods.map((m) => MOD_X[m]), nomeX(tecla)].join('+')]);
  if (await comWtype(c, [...mods.flatMap((m) => ['-M', MOD_WTYPE[m]]), '-k', nomeX(tecla), ...[...mods].reverse().flatMap((m) => ['-m', MOD_WTYPE[m]])])) return;
  await comYdotool(c, (novo) => {
    if (!novo) return [['key', [...mods.map((m) => MOD_X[m]), { enter: 'enter', pageup: 'pageup', pagedown: 'pagedown' }[tecla] || tecla].join('+')]];
    const k = [...mods, tecla].map((t) => CODIGOS[t]);
    if (k.some((x) => !x)) throw new Error(`não sei apertar "${tecla}" no Wayland.`);
    return [['key', ...k.map((x) => `${x}:1`), ...[...k].reverse().map((x) => `${x}:0`)]];
  });
}
async function digitar(c, texto) {
  if (c.sessao === 'x11') return void await xdotool(c, ['type', '--delay', '12', '--', texto]);
  // um texto começando com "-" seria lido como opção
  const tracos = /^-*/.exec(texto)[0].length;
  if (await comWtype(c, [...Array.from({ length: tracos }, () => ['-k', 'minus']).flat(), ...(texto.length > tracos ? [texto.slice(tracos)] : [])])) return;
  if (/^[\x20-\x7e\n\t]*$/.test(texto)) return comYdotool(c, () => [['type', '--', texto]]);
  // o ydotool aperta teclas de um teclado americano: não há "ã" lá. O texto vai pela área de transferência, que volta a ser
  // o que era
  let antes = null;
  try { antes = await lerCopiado(c, 1e6); } catch { /* vazia ou com uma imagem: não dá para devolver */ }
  await copiar(c, texto);
  await teclas(c, ['ctrl'], 'v');
  await new Promise((r) => setTimeout(r, 400));
  if (antes) await copiar(c, antes);
}

// ---------------------------------------------------------------------------
// Janelas
// ---------------------------------------------------------------------------

const SEM_JANELAS = 'no Wayland, o sistema não deixa um programa mexer nas janelas dos outros. Troque pelo teclado: tecla "alt+tab" ou "super"';
const doX = async (c, arquivo, args) => (c.tem(arquivo) ? (await c.rodar({ arquivo, args }, { ingles: true })).saida : '');

/** Uma janela que fecha bem no meio da leitura derruba o wmctrl inteiro ("BadWindow"): aí ele lê de novo. */
async function listaDoWmctrl(c) {
  for (let vez = 1; ; vez++) {
    const r = await c.rodar({ arquivo: 'wmctrl', args: ['-lGpx'] });
    if (r.ok) return r.saida;
    if (vez >= 5 || !/BadWindow/.test(r.erro)) throw new Error(r.erro);
  }
}
/** Uma linha do "wmctrl -lGpx". O nome do computador separa a classe do título (as duas podem ter espaço). */
function linhaDoWmctrl(linha, maquina) {
  const m = /^(0x[0-9a-f]+)\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s+(.*)$/i.exec(linha);
  if (!m) return null;
  const resto = m[8];
  const corte = [maquina, 'N/A'].map((n) => { const i = resto.indexOf(` ${n}`); return i < 0 ? null : [i, i + 1 + n.length]; }).filter(Boolean).sort((a, b) => a[0] - b[0])[0];
  const [classe, titulo] = corte ? [resto.slice(0, corte[0]), resto.slice(corte[1])] : resto.split(/\s+(.*)/s);
  return { id: m[1].toLowerCase(), area: Number(m[2]), pid: Number(m[3]), x: Number(m[4]), y: Number(m[5]), l: Number(m[6]), a: Number(m[7]), app: String(classe || '').trim().split('.').pop(), titulo: String(titulo || '').trim() };
}
const mesmaJanela = (a, b) => Number(a) === Number(b); // "0x60000c" e "6291468" são a mesma

async function janelas(c) {
  if (noSway(c)) {
    const l = [];
    const ver = (n) => {
      if ((n.type === 'con' || n.type === 'floating_con') && n.pid) l.push({ id: String(n.id), titulo: n.name || '', app: n.app_id || (n.window_properties && n.window_properties.class) || '', pid: n.pid, x: n.rect.x, y: n.rect.y, l: n.rect.width, a: n.rect.height, min: false, frente: n.focused === true });
      for (const f of [...(n.nodes || []), ...(n.floating_nodes || [])]) ver(f);
    };
    ver(JSON.parse(await c.exigir({ arquivo: 'swaymsg', args: ['-t', 'get_tree', '-r'] })));
    return l;
  }
  if (c.sessao === 'wayland') throw new Error(`${SEM_JANELAS}.`);
  if (!c.tem('wmctrl')) c.falta('mexer nas janelas', 'wmctrl');
  const maquina = lerArquivo('/proc/sys/kernel/hostname') || require('os').hostname();
  const todas = (await listaDoWmctrl(c)).split('\n').map((l) => linhaDoWmctrl(l, maquina)).filter(Boolean).slice(0, 80);
  const frente = (/0x[0-9a-f]+/i.exec(await doX(c, 'xprop', ['-root', '_NET_ACTIVE_WINDOW'])) || [''])[0] || (await doX(c, 'xdotool', ['getactivewindow'])).trim();
  // o wmctrl conta a moldura duas vezes; o lugar certo é o do xwininfo ("0x60000c ...  484x316+1+20  +101+100")
  const lugares = new Map([...(await doX(c, 'xwininfo', ['-root', '-tree'])).matchAll(/^\s*(0x[0-9a-f]+) .*\d+x\d+[+-]+\d+[+-]+\d+\s+\+(-?\d+)\+(-?\d+)\s*$/gm)].map((m) => [Number.parseInt(m[1], 16), [Number(m[2]), Number(m[3])]]));
  const l = await Promise.all(todas.map(async ({ area: _area, ...j }) => {
    const p = await doX(c, 'xprop', ['-id', j.id, '_NET_WM_STATE', '_NET_WM_WINDOW_TYPE']);
    const [x, y] = lugares.get(Number.parseInt(j.id, 16)) || [j.x, j.y];
    return { ...j, x, y, painel: /_TYPE_(DESKTOP|DOCK)/.test(p), min: /_STATE_HIDDEN/.test(p), frente: Boolean(frente) && mesmaJanela(frente, j.id) };
  }));
  return l.filter((j) => !j.painel).map(({ painel: _painel, ...j }) => j);
}
const ID_DE_JANELA = /^(?:0x[0-9a-f]{1,16}|\d{1,12})$/i;
const idOk = (id) => { if (!ID_DE_JANELA.test(String(id))) throw new Error('janela inválida.'); return String(id); };
const wm = (c, ...args) => c.exigir({ arquivo: 'wmctrl', args: ['-i', ...args] });
async function focar(c, id) { idOk(id); if (noSway(c)) await sway(c, `[con_id=${id}]`, 'focus'); else await wm(c, '-a', id); }
async function fechar(c, id) { idOk(id); if (noSway(c)) await sway(c, `[con_id=${id}]`, 'kill'); else await wm(c, '-c', id); }
async function mudarJanela(c, id, comando) {
  idOk(id);
  if (noSway(c)) {
    const S = { tela_cheia: ['fullscreen', 'enable'], restaurar: ['fullscreen', 'disable'], minimizar: ['move', 'scratchpad'], maximizar: ['fullscreen', 'enable'], esquerda: ['move', 'left'], direita: ['move', 'right'] };
    return void await sway(c, `[con_id=${id}]`, ...S[comando]);
  }
  if (comando === 'minimizar') return void await xdotool(c, ['windowminimize', id]);
  if (comando === 'tela_cheia') { await focar(c, id); return void await wm(c, '-r', id, '-b', 'add,fullscreen'); }
  await wm(c, '-r', id, '-b', 'remove,fullscreen');
  if (comando === 'maximizar') { await focar(c, id); return void await wm(c, '-r', id, '-b', 'add,maximized_vert,maximized_horz'); }
  await wm(c, '-r', id, '-b', 'remove,maximized_vert,maximized_horz');
  await focar(c, id);
  if (comando === 'restaurar') return;
  // a área livre (sem os painéis) da área de trabalho atual: "0  * DG: 1920x1080  VP: 0,0  WA: 0,27 1920x1053  nome"
  const m = /^\d+\s+\*.*?WA: (\d+),(\d+) (\d+)x(\d+)/m.exec(await c.exigir({ arquivo: 'wmctrl', args: ['-d'] }));
  if (!m) throw new Error('não consegui saber o tamanho da área de trabalho.');
  const [x, y, l, a] = m.slice(1).map(Number);
  const meio = Math.floor(l / 2);
  // o tamanho pedido é o de dentro: a moldura fica por fora ("_NET_FRAME_EXTENTS(CARDINAL) = 1, 1, 20, 5")
  const [e, d, cima, baixo] = ((/EXTENTS[^=]*= *([\d, ]+)/.exec(await doX(c, 'xprop', ['-id', id, '_NET_FRAME_EXTENTS'])) || ['', '0,0,0,0'])[1]).split(',').map(Number);
  await wm(c, '-r', id, '-e', `0,${comando === 'direita' ? x + meio : x},${y},${meio - e - d},${a - cima - baixo}`);
}

// Botões, campos e links pela acessibilidade do Linux (AT-SPI), com o Python e a biblioteca que já vêm no GNOME, no KDE, no
// XFCE e no Cinnamon.
const LEITOR = path.join(__dirname, 'elementos.py');
async function python(c) {
  if (c.python !== undefined) return c.python;
  c.python = null;
  const nomes = listar('/usr/bin').filter((n) => /^python3\.\d+$/.test(n)).sort((a, b) => Number(b.split('.')[1]) - Number(a.split('.')[1]));
  for (const n of ['python3', ...nomes]) {
    const r = await c.rodar({ arquivo: `/usr/bin/${n}`, args: ['-I', '-c', "import gi; gi.require_version('Atspi','2.0'); from gi.repository import Atspi"] }, { prazoMs: 8000 });
    if (r.ok) { c.python = `/usr/bin/${n}`; break; }
  }
  return c.python;
}
async function acessibilidade(c, args, entrada) {
  const p = await python(c);
  if (!p) c.falta('ler os botões e campos da tela', 'acessibilidade');
  return JSON.parse(await c.exigir({ arquivo: p, args: ['-I', LEITOR, ...args.map(String)], ...(entrada === undefined ? {} : { entrada }) }, { prazoMs: 25000 }));
}
/** `janela`: uma da lista de janelas(), ou null (a da frente). No Wayland, a posição só existe quando se sabe a da janela. */
const elementos = (c, janela, max) => {
  const j = janela && Number.isInteger(janela.x) ? janela : null;
  return acessibilidade(c, ['listar', janela ? janela.pid || 0 : 0, janela ? janela.titulo || '' : '', max, c.sessao === 'x11' ? 'tela' : j ? 'janela' : 'sem', j ? j.x : 0, j ? j.y : 0]);
};
/** Aperta um elemento da lista pela acessibilidade, sem o mouse. false: ele não aceitou. */
const apertar = async (c, item) => (await acessibilidade(c, ['apertar', item.pid, item.caminho, item.nome])).feito === true;
/** Escreve num campo da lista, sem o teclado. false: ele não aceitou. */
const preencher = async (c, item, texto) => (await acessibilidade(c, ['preencher', item.pid, item.caminho, item.nome], texto)).feito === true;

// ---------------------------------------------------------------------------
// Som, brilho e música
// ---------------------------------------------------------------------------

const SOM = [
  { p: 'wpctl', ler: [['get-volume', '@DEFAULT_AUDIO_SINK@']], por: (n) => ['set-volume', '@DEFAULT_AUDIO_SINK@', `${n}%`], mudo: (m) => ['set-mute', '@DEFAULT_AUDIO_SINK@', m ? '1' : '0'],
    entender: ([v]) => { const m = /Volume:\s*([\d.]+)(\s*\[MUTED\])?/.exec(v); return m && { n: Math.round(Number(m[1]) * 100), mudo: Boolean(m[2]) }; } },
  { p: 'pactl', ler: [['get-sink-volume', '@DEFAULT_SINK@'], ['get-sink-mute', '@DEFAULT_SINK@']], por: (n) => ['set-sink-volume', '@DEFAULT_SINK@', `${n}%`], mudo: (m) => ['set-sink-mute', '@DEFAULT_SINK@', m ? '1' : '0'],
    entender: ([v, m]) => { const n = /(\d+)%/.exec(v); return n && { n: Number(n[1]), mudo: /yes/.test(m) }; } },
  { p: 'amixer', ler: [['-M', 'get', 'Master']], por: (n) => ['-q', '-M', 'set', 'Master', `${n}%`], mudo: (m) => ['-q', 'set', 'Master', m ? 'mute' : 'unmute'],
    entender: ([v]) => { const m = /\[(\d+)%\](?:.*\[(on|off)\])?/.exec(v); return m && { n: Number(m[1]), mudo: m[2] === 'off' }; } },
];
async function som(c) {
  for (const s of SOM) {
    if (!c.tem(s.p)) continue;
    const saidas = [];
    for (const args of s.ler) { const r = await c.rodar({ arquivo: s.p, args }, { ingles: true, prazoMs: 6000 }); if (!r.ok) break; saidas.push(r.saida); }
    const v = saidas.length === s.ler.length && s.entender(saidas);
    if (v) return { ...v, s };
  }
  if (SOM.some((s) => c.tem(s.p))) throw new Error('não achei nenhuma saída de som ligada neste computador.');
  return c.falta('mexer no som', 'pulseaudio-utils');
}
const lerVolume = async (c) => { const { n, mudo } = await som(c); return { n, mudo }; };
const porVolume = async (c, n) => { const { s } = await som(c); await c.exigir({ arquivo: s.p, args: s.por(limitar(n)) }); };
const mudo = async (c, sim) => { const { s } = await som(c); await c.exigir({ arquivo: s.p, args: s.mudo(sim) }); };

async function brilho(c, n, { pasta = '/sys/class/backlight' } = {}) {
  const telas = listar(pasta);
  const tela = telas.find((x) => !/^acpi_video/.test(x)) || telas[0];
  if (tela) {
    const d = path.join(pasta, tela);
    const max = Number(lerArquivo(path.join(d, 'max_brightness'))) || 0;
    const ler = () => limitar((Number(lerArquivo(path.join(d, 'brightness'))) * 100) / max);
    if (max > 0) {
      if (n === null) return ler();
      const alvo = String(Math.max(1, Math.round((max * n) / 100))); // zero apaga a tela de alguns notebooks
      const pelo = [
        { arquivo: 'busctl', args: ['call', 'org.freedesktop.login1', '/org/freedesktop/login1/session/auto', 'org.freedesktop.login1.Session', 'SetBrightness', 'ssu', 'backlight', tela, alvo] },
        { arquivo: 'brightnessctl', args: ['-q', '-c', 'backlight', '-d', tela, 'set', alvo] },
      ].filter((p) => c.tem(p.arquivo));
      for (const p of pelo) if ((await c.rodar(p, { prazoMs: 6000 })).ok) return ler();
      return c.falta('mudar o brilho', 'brightnessctl');
    }
  }
  if (c.tem('ddcutil')) {
    if (n !== null) await c.exigir({ arquivo: 'ddcutil', args: ['setvcp', '10', String(limitar(n))] });
    const m = /VCP 10 C (\d+) (\d+)/.exec(await c.exigir({ arquivo: 'ddcutil', args: ['getvcp', '10', '--brief'] }));
    if (m && Number(m[2]) > 0) return limitar((Number(m[1]) * 100) / Number(m[2]));
  }
  throw new Error('não achei como mudar o brilho desta tela. Num monitor à parte, use os botões dele ou o ddcutil.');
}

const MPRIS = ['/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player'];
const METODO = Object.freeze({ __proto__: null, tocar_pausar: 'PlayPause', proxima: 'Next', anterior: 'Previous', parar: 'Stop' });
const TECLA_DE_MIDIA = Object.freeze({ __proto__: null, tocar_pausar: 'XF86AudioPlay', proxima: 'XF86AudioNext', anterior: 'XF86AudioPrev', parar: 'XF86AudioStop' });
/** Quem está tocando (Spotify, navegador, VLC...), pelo barramento da sessão. { nome, estado } ou null. */
async function tocador(c) {
  const nomes = c.tem('busctl') ? ((await c.rodar({ arquivo: 'busctl', args: ['--user', '--no-pager', '--no-legend', '--acquired', 'list'] }, { prazoMs: 6000 })).saida.match(/^org\.mpris\.MediaPlayer2\.[\w.-]+/gm) || []) : [];
  const l = [];
  for (const nome of nomes.slice(0, 12)) l.push({ nome, estado: (/"(\w+)"/.exec((await c.rodar({ arquivo: 'busctl', args: ['--user', 'get-property', nome, ...MPRIS, 'PlaybackStatus'] }, { prazoMs: 4000 })).saida) || [])[1] || '' });
  return l.find((x) => x.estado === 'Playing') || l.find((x) => x.estado === 'Paused') || l[0] || null;
}
async function midia(c, comando) {
  const t = await tocador(c);
  if (t && (await c.rodar({ arquivo: 'busctl', args: ['--user', 'call', t.nome, ...MPRIS, METODO[comando]] }, { prazoMs: 6000 })).ok) return;
  if (c.sessao === 'x11' && c.tem('xdotool')) return void await xdotool(c, ['key', TECLA_DE_MIDIA[comando]]);
  if (await comWtype(c, ['-k', TECLA_DE_MIDIA[comando]])) return;
  throw new Error('não achei nada tocando neste computador.');
}
async function tocando(c) {
  const t = await tocador(c);
  if (!t) return null;
  let d = {};
  try { d = JSON.parse((await c.rodar({ arquivo: 'busctl', args: ['--user', '--json=short', 'get-property', t.nome, ...MPRIS, 'Metadata'] }, { prazoMs: 4000 })).saida).data || {}; } catch { /* sem os dados da música */ }
  const v = (k) => { const x = d[k] && d[k].data; return Array.isArray(x) ? x.join(', ') : typeof x === 'string' ? x : ''; };
  return { titulo: v('xesam:title'), artista: v('xesam:artist'), estado: t.estado, onde: t.nome.slice('org.mpris.MediaPlayer2.'.length).split('.')[0] };
}

// ---------------------------------------------------------------------------
// Bloquear, desligar...
// ---------------------------------------------------------------------------

/** Devolve true quando quem bloqueia a tela respondeu; false quando só deu para pedir. */
async function bloquear(c) {
  if (c.tem('busctl')) {
    for (const [nome, caminho] of [['org.gnome.ScreenSaver', '/org/gnome/ScreenSaver'], ['org.freedesktop.ScreenSaver', '/ScreenSaver'], ['org.cinnamon.ScreenSaver', '/org/cinnamon/ScreenSaver'], ['org.mate.ScreenSaver', '/org/mate/ScreenSaver'], ['org.xfce.ScreenSaver', '/org/xfce/ScreenSaver']]) {
      if ((await c.rodar({ arquivo: 'busctl', args: ['--user', '--timeout=4', 'call', nome, caminho, nome, 'Lock'] }, { prazoMs: 6000 })).ok) return true;
    }
  }
  if (c.env.SWAYSOCK && c.tem('swaylock')) return (await c.rodar({ arquivo: 'swaylock', args: ['-f'] })).ok;
  const pelo = [{ arquivo: 'loginctl', args: ['lock-session', ...(/^[\w-]+$/.test(c.env.XDG_SESSION_ID || '') ? [c.env.XDG_SESSION_ID] : [])] }, { arquivo: 'xdg-screensaver', args: ['lock'] }];
  for (const p of pelo) if (c.tem(p.arquivo) && (await c.rodar(p, { prazoMs: 8000 })).ok) return false;
  throw new Error('não achei o bloqueio de tela deste ambiente.');
}

const LOGIND = ['call', 'org.freedesktop.login1', '/org/freedesktop/login1', 'org.freedesktop.login1.Manager'];
const DAQUI_A_UM_MINUTO = () => String((Date.now() + 60000) * 1000); // em microssegundos
async function energia(c, oque) {
  const login = (...args) => c.exigir({ arquivo: 'busctl', args: [...LOGIND, ...args] });
  if (oque === 'suspender' || oque === 'hibernar') {
    const acao = oque === 'suspender' ? 'suspend' : 'hibernate';
    return void await c.exigir({ arquivo: c.tem('systemctl') ? 'systemctl' : 'loginctl', args: [acao] });
  }
  if (oque === 'reiniciar' || oque === 'desligar') {
    if (c.tem('busctl')) return void await login('ScheduleShutdown', 'st', oque === 'reiniciar' ? 'reboot' : 'poweroff', DAQUI_A_UM_MINUTO());
    return void await c.exigir({ arquivo: 'shutdown', args: [oque === 'reiniciar' ? '-r' : '-h', '+1'] });
  }
  if (oque === 'cancelar') {
    if (!c.tem('busctl')) return void await c.exigir({ arquivo: 'shutdown', args: ['-c'] });
    if (/false/.test(await login('CancelScheduledShutdown'))) throw new Error('não havia desligamento marcado.');
    return;
  }
  // sair da conta
  const a = ambienteDe(c);
  const pelo = [
    [/gnome|unity|budgie/, 'gnome-session-quit', ['--logout', '--no-prompt']], [/cinnamon/, 'cinnamon-session-quit', ['--logout', '--no-prompt']], [/mate/, 'mate-session-save', ['--logout']],
    [/xfce/, 'xfce4-session-logout', ['--logout']], [/lxqt/, 'lxqt-leave', ['--logout']], [/kde/, 'busctl', ['--user', 'call', 'org.kde.Shutdown', '/Shutdown', 'org.kde.Shutdown', 'logout']], [/sway/, 'swaymsg', ['exit']],
  ].find(([re, p]) => re.test(a) && c.tem(p));
  if (pelo) return void await c.exigir({ arquivo: pelo[1], args: pelo[2] });
  if (!/^[\w-]+$/.test(c.env.XDG_SESSION_ID || '')) throw new Error('não achei como sair desta sessão.');
  await c.exigir({ arquivo: 'loginctl', args: ['terminate-session', c.env.XDG_SESSION_ID] });
}

/** { n, tomada } da bateria do computador (a do mouse sem fio não conta), ou null. */
function bateria(c, { pasta = '/sys/class/power_supply' } = {}) {
  const b = listar(pasta).map((n) => path.join(pasta, n)).find((d) => lerArquivo(path.join(d, 'type')) === 'Battery' && lerArquivo(path.join(d, 'scope')) !== 'Device');
  const n = b ? Number(lerArquivo(path.join(b, 'capacity')) || NaN) : NaN;
  return Number.isFinite(n) ? { n: limitar(n), tomada: !/^Discharging$/.test(lerArquivo(path.join(b, 'status'))) } : null;
}

// ---------------------------------------------------------------------------
// Copiar, notificar, papel de parede, tema
// ---------------------------------------------------------------------------

const COPIAR = {
  wayland: [{ p: 'wl-copy', por: ['--type', 'text/plain;charset=utf-8'], leitor: 'wl-paste', ler: ['--no-newline', '--type', 'text/plain'], tipos: ['--list-types'] }],
  x11: [{ p: 'xclip', por: ['-selection', 'clipboard', '-in'], leitor: 'xclip', ler: ['-selection', 'clipboard', '-out'], tipos: ['-selection', 'clipboard', '-t', 'TARGETS', '-out'] }, { p: 'xsel', por: ['--clipboard', '--input'], leitor: 'xsel', ler: ['--clipboard', '--output'] }],
};
function daArea(c) {
  if (!c.sessao) throw new Error('sem tela gráfica não há área de transferência.');
  const e = (COPIAR[c.sessao] || []).find((x) => c.tem(x.p) && c.tem(x.leitor));
  return e || c.falta('copiar e colar', c.sessao === 'wayland' ? 'wl-clipboard' : 'xclip');
}
// o programa fica vivo segurando o texto até alguém copiar outra coisa: só se espera ele aceitar
const copiar = async (c, texto) => { const e = daArea(c); await c.exigir({ arquivo: e.p, args: e.por, entrada: texto, solta: true }); };
const DE_SENHA = /^x-kde-passwordManagerHint$/mi; // o KeePassXC e o Bitwarden marcam assim o que copiam
/** O texto copiado; '' quando não há texto, e null quando um gerenciador de senhas pediu para ninguém ler. */
async function lerCopiado(c, max) {
  const e = daArea(c);
  if (e.tipos && DE_SENHA.test((await c.rodar({ arquivo: e.leitor, args: e.tipos })).saida)) return null;
  const r = await c.rodar({ arquivo: e.leitor, args: e.ler }, { maxSaida: max * 4 });
  return r.ok ? r.saida.slice(0, max) : ''; // vazia, ou com uma imagem: os programas saem com erro
}

async function notificar(c, titulo, texto) {
  const pelo = [
    { arquivo: 'notify-send', args: ['--app-name=Gemini Code', '--', titulo, texto] },
    { arquivo: 'busctl', args: ['--user', '--timeout=5', '--', 'call', 'org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications', 'Notify', 'susssasa{sv}i', 'Gemini Code', '0', '', titulo, texto, '0', '0', '10000'] },
  ].filter((p) => c.tem(p.arquivo));
  for (const p of pelo) if ((await c.rodar(p, { prazoMs: 8000 })).ok) return;
  if (pelo.length) throw new Error('nada nesta sessão mostra notificações agora (sem um ambiente completo, é preciso um programa como o dunst ou o mako aberto).');
  c.falta('mostrar uma notificação', 'notificar');
}

const gset = async (c, esquema, chave, valor) => {
  await c.exigir({ arquivo: 'gsettings', args: ['set', esquema, chave, valor] });
  // sem o dconf o gsettings diz que gravou e não grava nada
  const ficou = (await c.exigir({ arquivo: 'gsettings', args: ['get', esquema, chave] })).trim().replace(/^'|'$/g, '');
  if (ficou !== valor) throw new Error('o ambiente não guardou essa mudança.');
};
const temEsquema = async (c, esquema, chave) => c.tem('gsettings') && (await c.rodar({ arquivo: 'gsettings', args: ['get', esquema, chave] })).ok;

async function papelDeParede(c, arquivo) {
  const a = ambienteDe(c);
  const url = pathToFileURL(arquivo).href;
  if (/kde/.test(a) && c.tem('plasma-apply-wallpaperimage')) return void await c.exigir({ arquivo: 'plasma-apply-wallpaperimage', args: [arquivo] });
  if (/xfce/.test(a) && c.tem('xfconf-query')) {
    const props = (await c.exigir({ arquivo: 'xfconf-query', args: ['-c', 'xfce4-desktop', '-l'] })).split('\n').filter((p) => /^\/backdrop\/[\w/-]+\/last-image$/.test(p));
    for (const p of props) await c.exigir({ arquivo: 'xfconf-query', args: ['-c', 'xfce4-desktop', '-p', p, '-s', arquivo] });
    if (props.length) return;
  }
  if (/lxqt/.test(a) && c.tem('pcmanfm-qt')) return void await c.exigir({ arquivo: 'pcmanfm-qt', args: [`--set-wallpaper=${arquivo}`] });
  if (/mate/.test(a) && c.tem('gsettings')) return gset(c, 'org.mate.background', 'picture-filename', arquivo);
  if (/cinnamon/.test(a) && c.tem('gsettings')) return gset(c, 'org.cinnamon.desktop.background', 'picture-uri', url);
  if (/gnome|unity|budgie|pantheon/.test(a) && c.tem('gsettings')) {
    await gset(c, 'org.gnome.desktop.background', 'picture-uri', url);
    if (await temEsquema(c, 'org.gnome.desktop.background', 'picture-uri-dark')) await gset(c, 'org.gnome.desktop.background', 'picture-uri-dark', url);
    return;
  }
  if (noSway(c)) return void await sway(c, 'output', '*', 'bg', `"${arquivo.replace(/["\\]/g, '\\$&')}"`, 'fill');
  if (c.sessao === 'x11' && c.tem('feh')) return void await c.exigir({ arquivo: 'feh', args: ['--bg-fill', '--', arquivo] });
  if (c.sessao === 'x11') return c.falta('trocar o papel de parede deste ambiente', 'feh');
  throw new Error('não sei trocar o papel de parede deste ambiente.');
}

const DO_TEMA = 'org.gnome.desktop.interface';
async function tema(c, escuro) {
  if (/kde/.test(ambienteDe(c)) && c.tem('plasma-apply-colorscheme')) return void await c.exigir({ arquivo: 'plasma-apply-colorscheme', args: [escuro ? 'BreezeDark' : 'BreezeLight'] });
  const valor = escuro ? 'prefer-dark' : 'prefer-light';
  let feito = false;
  for (const esquema of ['org.x.apps.portal', DO_TEMA]) if (await temEsquema(c, esquema, 'color-scheme')) { await gset(c, esquema, 'color-scheme', valor); feito = true; }
  if (!feito) throw new Error('não sei trocar o tema deste ambiente.');
}
async function lerTema(c) {
  if (await temEsquema(c, DO_TEMA, 'color-scheme')) return /dark/.test(await c.exigir({ arquivo: 'gsettings', args: ['get', DO_TEMA, 'color-scheme'] })) ? 'escuro' : 'claro';
  throw new Error('não sei ler o tema deste ambiente.');
}

// ---------------------------------------------------------------------------
// Arquivos, rádios, apps e gravação
// ---------------------------------------------------------------------------

/** A lixeira de sempre (a mesma do gerenciador de arquivos), pela regra do FreeDesktop, quando não há o gio. */
function paraALixeira(arquivo, { casa, agora = new Date() }) {
  const base = path.join(casa, '.local', 'share', 'Trash');
  const [guardados, fichas] = ['files', 'info'].map((n) => { const d = path.join(base, n); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d; });
  const nome = path.basename(arquivo);
  const p2 = (n) => String(n).padStart(2, '0');
  const quando = `${agora.getFullYear()}-${p2(agora.getMonth() + 1)}-${p2(agora.getDate())}T${p2(agora.getHours())}:${p2(agora.getMinutes())}:${p2(agora.getSeconds())}`;
  for (let i = 1; i < 1000; i++) {
    const n = i === 1 ? nome : `${nome}.${i}`;
    const ficha = path.join(fichas, `${n}.trashinfo`);
    if (fs.existsSync(path.join(guardados, n))) continue;
    try { fs.writeFileSync(ficha, `[Trash Info]\nPath=${arquivo.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=${quando}\n`, { flag: 'wx', mode: 0o600 }); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    try { fs.renameSync(arquivo, path.join(guardados, n)); return; } catch (e) {
      fs.rmSync(ficha, { force: true });
      if (e.code === 'EXDEV') throw new Error('esse arquivo está em outro disco, que não tem lixeira.', { cause: e });
      throw e;
    }
  }
  throw new Error('a lixeira já tem arquivos demais com esse nome.');
}
async function lixeira(c, arquivo) {
  if (c.tem('gio') && (await c.rodar({ arquivo: 'gio', args: ['trash', '--', arquivo] })).ok) return;
  paraALixeira(arquivo, { casa: require('../config').pastaDoUsuario() });
}
async function imprimir(c, arquivo) {
  if (!c.tem('lp')) c.falta('imprimir', 'cups');
  const r = await c.rodar({ arquivo: 'lp', args: ['--', arquivo] }, { ingles: true });
  if (!r.ok) throw new Error(/no default destination|No destinations|not accepting|Connection refused|No such file or directory|scheduler/i.test(r.erro) ? 'não achei nenhuma impressora configurada neste computador.' : r.erro);
}

/** `ligar`: true, false ou null (só dizer como está). Devolve true, false ou null (não tem). */
async function radio(c, tipo, ligar) {
  const wifi = tipo === 'wifi';
  const p = wifi ? 'nmcli' : 'bluetoothctl';
  if (c.tem(p)) {
    const ler = async () => { const r = await c.rodar({ arquivo: p, args: wifi ? ['radio', 'wifi'] : ['show'] }, { ingles: true, prazoMs: 8000 }); const m = wifi ? /^(enabled|disabled)/m.exec(r.saida) : /Powered:\s*(yes|no)/.exec(r.saida); return r.ok && m ? /enabled|yes/.test(m[1]) : null; };
    const antes = await ler();
    if (antes !== null && ligar !== null) { await c.exigir({ arquivo: p, args: wifi ? ['radio', 'wifi', ligar ? 'on' : 'off'] : ['power', ligar ? 'on' : 'off'] }, { ingles: true, prazoMs: 12000 }); return ler(); }
    if (antes !== null) return antes;
  }
  if (!c.tem('rfkill')) return null;
  const ler = async () => { const l = (await c.rodar({ arquivo: 'rfkill', args: ['--raw', '--noheadings', '--output', 'TYPE,SOFT,HARD'] }, { ingles: true })).saida.split('\n').map((x) => x.trim().split(/\s+/)).filter((x) => x[0] === (wifi ? 'wlan' : 'bluetooth')); return l.length ? l.some((x) => x[1] === 'unblocked' && x[2] === 'unblocked') : null; };
  const antes = await ler();
  if (antes === null || ligar === null) return antes;
  await c.exigir({ arquivo: 'rfkill', args: [ligar ? 'unblock' : 'block', wifi ? 'wlan' : 'bluetooth'] });
  return ler();
}

/** O nome (no idioma da pessoa), e se é um app para mostrar, de um arquivo .desktop. null: não é um app. */
function lerDesktop(texto, idiomas = ['pt_BR', 'pt']) {
  const parte = /^\[Desktop Entry\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(String(texto));
  if (!parte) return null;
  const v = Object.create(null);
  for (const l of parte[1].split('\n')) { const m = /^([A-Za-z-]+(?:\[[\w@.]+\])?)\s*=\s*(.*)$/.exec(l.trim()); if (m && v[m[1]] === undefined) v[m[1]] = m[2].trim(); }
  if (v.Type !== 'Application' || !v.Exec || v.NoDisplay === 'true' || v.Hidden === 'true') return null;
  const nomes = [...idiomas.map((i) => v[`Name[${i}]`]), v.Name].filter(Boolean);
  return nomes.length ? { nome: nomes[0], outros: [...new Set([...nomes.slice(1), v['GenericName[pt_BR]'], v.GenericName].filter(Boolean))] } : null;
}
function pastasDeApps(c) {
  const casa = require('../config').pastaDoUsuario();
  const de = (t) => String(t || '').split(':').filter((d) => path.isAbsolute(d));
  return [...new Set([...de(c.env.XDG_DATA_HOME || path.join(casa, '.local/share')), ...de(c.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share'), path.join(casa, '.local/share/flatpak/exports/share'), '/var/lib/flatpak/exports/share', '/var/lib/snapd/desktop'])].map((d) => path.join(d, 'applications'));
}
function apps(c, { pastas = pastasDeApps(c) } = {}) {
  const vistos = new Map();
  for (const d of pastas) {
    for (const n of listar(d).filter((x) => x.endsWith('.desktop')).slice(0, 2000)) {
      if (vistos.has(n)) continue; // o da pessoa vale mais que o do sistema
      const app = lerDesktop(lerArquivo(path.join(d, n)));
      vistos.set(n, app && { nome: app.nome, outros: [...app.outros, n.slice(0, -8)], id: path.join(d, n) });
    }
  }
  return [...vistos.values()].filter(Boolean);
}
async function abrirApp(c, id) {
  const pelo = [{ arquivo: 'gio', args: ['launch', id] }, { arquivo: 'gtk-launch', args: [path.basename(id, '.desktop')] }].filter((p) => c.tem(p.arquivo));
  for (const p of pelo) if ((await c.rodar({ ...p, solta: true })).ok) return;
  throw new Error(pelo.length ? 'o app não abriu.' : 'não achei o programa que abre os apps (gio ou gtk-launch).');
}

// o wf-recorder grava até receber um Ctrl+C; sem o -D, ele só anda (e só para) quando algo muda na tela, e sem o -r diz ao
// codificador que são 90000 quadros por segundo
const wfRecorder = (saida, segundos, matarEm) => ({ arquivo: 'timeout', args: ['--preserve-status', '-s', 'INT', '-k', String(matarEm), String(segundos), 'wf-recorder', '-D', '-r', '30', '-y', '-x', 'yuv420p', '-f', saida] });
/** Uma gravação de meio segundo, para saber antes de a pessoa contar com ele: em alguns pacotes, o wf-recorder trava. */
async function wfRecorderTrava(c) {
  const pasta = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gemini-code-grava-'));
  try { return (await c.rodar(wfRecorder(path.join(pasta, 'x.mp4'), 0.4, 0.8), { prazoMs: 5000 })).codigo === 137; } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
}
/** O passo que grava a tela por `segundos`, sem som. */
async function gravador(c, saida, segundos) {
  if (c.sessao === 'x11') {
    if (!c.tem('ffmpeg')) c.falta('gravar a tela', 'ffmpeg');
    return { arquivo: 'ffmpeg', args: ['-hide_banner', '-loglevel', 'error', '-f', 'x11grab', '-framerate', '20', '-i', c.env.DISPLAY, '-t', String(segundos), '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-n', saida] };
  }
  if (/gnome|unity|kde/.test(ambienteDe(c))) throw new Error('neste ambiente (Wayland), só o gravador do próprio sistema grava a tela: ctrl+alt+shift+R no GNOME, o Spectacle no KDE.');
  const porFotos = c.tem('grim') && c.tem('ffmpeg');
  if (c.tem('wf-recorder') && !(porFotos && await wfRecorderTrava(c))) return wfRecorder(saida, segundos, 10);
  if (!porFotos) c.falta('gravar a tela no Wayland', 'wf-recorder');
  return { arquivo: process.execPath, args: [path.join(__dirname, 'gravarPorFotos.js'), c.achar('grim'), c.achar('ffmpeg'), String(segundos), saida] };
}

/** Quanto cada programa usa de processador e memória, lendo o /proc duas vezes. */
async function programas(c, { pasta = '/proc', esperaMs = 700 } = {}) {
  const ler = () => {
    const l = new Map();
    for (const pid of fs.readdirSync(pasta)) {
      if (!/^\d+$/.test(pid)) continue;
      const t = lerArquivo(path.join(pasta, pid, 'stat'));
      const m = /^\d+ \((.*)\) \S (.*)$/s.exec(t);
      if (!m) continue;
      const v = m[2].split(' ');
      l.set(pid, { nome: m[1], tempo: Number(v[10]) + Number(v[11]), mb: (Number(v[20]) * 4096) / 1048576 });
    }
    return l;
  };
  const antes = ler();
  const t0 = process.hrtime.bigint();
  await new Promise((r) => setTimeout(r, esperaMs));
  const segundos = Number(process.hrtime.bigint() - t0) / 1e9;
  const nucleos = require('os').cpus().length || 1;
  const soma = new Map();
  for (const [pid, p] of ler()) {
    const a = antes.get(pid);
    const s = soma.get(p.nome) || { nome: p.nome, cpu: 0, mb: 0, n: 0 };
    s.cpu += a ? ((p.tempo - a.tempo) / 100 / segundos / nucleos) * 100 : 0;
    s.mb += p.mb;
    s.n += 1;
    soma.set(p.nome, s);
  }
  return [...soma.values()].map((s) => ({ ...s, cpu: Math.round(s.cpu * 10) / 10, mb: Math.round(s.mb) }));
}

module.exports = {
  prints, print, mover, clicar, arrastar, rolar, teclas, digitar,
  janelas, focar, fechar, mudarJanela, elementos, apertar, preencher,
  lerVolume, porVolume, mudo, brilho, midia, tocando, bloquear, energia, bateria,
  copiar, lerCopiado, notificar, papelDeParede, tema, lerTema, lixeira, imprimir, radio,
  apps, abrirApp, gravador, programas,
  linhaDoWmctrl, lerDesktop, paraALixeira,
};
