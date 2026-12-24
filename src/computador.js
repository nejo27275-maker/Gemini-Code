// src/computador.js (v0.107.0) — usar o computador como uma pessoa, no Windows, no Mac e no Linux (e no celular, pelo
// Termux, o que ele deixa). Aqui só se junta: as ações estão em src/pc/tela.js e src/pc/controles.js; o que cada sistema
// faz, em src/pc/{linux,mac,windows,termux}.js; como um programa é achado e rodado, em src/pc/sistema.js (sempre por
// argumentos ou pela entrada: um texto digitado ou o título de uma janela nunca vira comando).
//
// O que NÃO faz: rodar um programa qualquer pelo nome ("abrir" aceita site, arquivo/pasta e app instalado — comando é com o
// run_shell, que tem a sandbox). Quem pergunta antes de cada ação é a ferramenta (src/tools/computadorTools.js).
'use strict';

const { contexto, comoInstalar } = require('./pc/sistema');
const { tem, texto } = require('./pc/comum');
const T = require('./pc/tela');

const ACOES = Object.freeze({ __proto__: null, ...T.acoes, ...require('./pc/controles').acoes });

const LADOS = Object.freeze({ __proto__: null, linux: () => require('./pc/linux'), mac: () => require('./pc/mac').lado, windows: () => require('./pc/windows').lado, termux: () => require('./pc/termux') });
const SEM_TELA = 'Esta sessão não tem tela gráfica (SSH ou servidor): rode o gemini-code no próprio computador (ou mande a tarefa pelo cowork).';
const NO_CELULAR = 'No celular, quem vê e toca na tela é a ferramenta adb (ui, tocar, deslizar, digitar, tecla).';

/** O contexto de sistema.js com as funções deste sistema: c.fazer('porVolume', 40), c.sabe('apertar'). */
function preparado(o = {}) {
  // no Windows, os pedidos vão por um PowerShell que fica aberto: abrir um a cada clique custa segundos
  const doWindows = process.platform === 'win32' && !o.execFileFn && !o.lado;
  const c = contexto({ ...(doWindows ? { sessaoPs: { preparo: require('./pc/windows').PREPARO } } : {}), ...o });
  const lado = o.lado || LADOS[c.sistema]();
  c.sabe = (nome) => typeof lado[nome] === 'function';
  // a mesma ação pergunta quais são as janelas mais de uma vez no mesmo instante, e no Mac cada pergunta custa: vale a mesma
  // resposta, até alguém mexer em alguma coisa
  let vistas = null;
  c.fazer = async (nome, ...args) => {
    if (!c.sabe(nome)) throw new Error(c.sistema === 'termux' ? 'o Android não deixa o Termux fazer isso.' : 'isso só existe no celular.');
    if (nome !== 'janelas') { vistas = null; return lado[nome](c, ...args); }
    if (!vistas || Date.now() - vistas.quando > MESMO_INSTANTE_MS) { const lista = await lado.janelas(c); vistas = { lista, quando: Date.now() }; }
    return vistas.lista.map((j) => ({ ...j }));
  };
  c.olharDeNovo = () => { vistas = null; };
  return c;
}
const MESMO_INSTANTE_MS = 100;
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---------------------------------------------------------------------------
// A nossa própria janela: digitar ou clicar nela seria responder "sim" às perguntas no lugar da pessoa
// ---------------------------------------------------------------------------

const TERMINAIS = /terminal|konsole|xterm|alacritty|kitty|wezterm|^foot|tilix|terminator|iterm|ghostty|warp|hyper|tabby|conhost|openconsole/i;
const DO_SITE = /Gemini Code/;
let nossosPais = null; // não mudam enquanto este programa roda, e no Windows perguntar demora
/** Os processos que nos abriram (o shell, o terminal...), do mais perto para o mais longe. */
async function antepassados(c) {
  if (c.antepassados) return c.antepassados;
  if (nossosPais) return nossosPais;
  let l = [];
  if (c.sistema === 'windows') {
    const { ps } = require('./pc/sistema');
    // um número de processo é reaproveitado: um "pai" mais novo que o filho não é o pai
    const r = await c.rodar(ps("$p=@{}; Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,Name | ForEach-Object { $p[[int]$_.ProcessId]=$_ }; $a=$p[[int]$PID]; $l=@(); while ($a -and $l.Count -lt 40) { $m=$p[[int]$a.ParentProcessId]; if (-not $m -or $m.CreationDate -gt $a.CreationDate -or $m.Name -eq 'explorer.exe') { break }; $l+=[int]$m.ProcessId; $a=$m }; $l -join ','"), { prazoMs: 20000 });
    l = r.saida.trim().split(',').map(Number).filter(Boolean);
  } else {
    const pai = new Map();
    try { for (const [p, filhos] of require('./arvoreDeProcessos').filhosPorPai()) for (const f of filhos) pai.set(f, p); } catch { /* sem permissão */ }
    for (let p = process.pid; pai.has(p) && l.length < 60 && !l.includes(pai.get(p)); p = pai.get(p)) l.push(pai.get(p));
  }
  if (l.length) nossosPais = l;
  return l;
}
/** A janela é a do terminal onde o gemini-code roda, ou a da página dele? */
async function ehNossa(c, j, lista) {
  if (!j) return false;
  if (DO_SITE.test(j.titulo || '')) return true;
  const dono = (await antepassados(c)).find((p) => lista.some((k) => k.pid === p));
  return dono ? j.pid === dono : TERMINAIS.test(j.app || '');
}

/**
 * As janelas de agora, ou null quando não dá para saber. O GNOME e o KDE no Wayland não dão a lista, mas quem lê os botões
 * da tela ainda diz qual está na frente: vem uma só, sem id (não dá para trazer outra).
 */
async function olhar(c) {
  try {
    const l = await c.fazer('janelas');
    // nenhuma na frente: pode ser só o instante da troca de uma para a outra
    if (naFrente(l) || !l.length) return l;
    await espera(300);
    return await c.fazer('janelas');
  } catch { /* este sistema não mostra */ }
  if (c.sessao !== 'wayland') return null;
  try { const r = await c.fazer('elementos', null, 1); return r && r.pid ? [{ id: null, titulo: r.janela, app: '', pid: r.pid, frente: true }] : null; } catch { return null; }
}
const naFrente = (l) => (l ? l.find((j) => j.frente) || null : null);
/** Dá para trazer uma janela para a frente? Sem isso, quem põe a certa na frente é a pessoa. */
const semControle = (l) => !l || l.some((j) => j.id === null);

// quem recebe estas é o sistema, não a janela: abrem o menu ou trocam de app
const doSistema = (c, n) => Array.isArray(n.mods) && (c.sistema === 'mac'
  ? ['super', 'cmd'].includes(n.tecla) || (n.mods.some((m) => m === 'cmd' || m === 'super') && ['space', 'tab'].includes(n.tecla))
  : n.tecla === 'super' || n.mods.includes('super') || (n.tecla === 'tab' && n.mods.includes('alt')));

const NOSSA = 'essa janela é a do próprio gemini-code, e mexer nela seria responder às perguntas no lugar da pessoa. Abra ou traga outra para a frente ("abrir", "focar"), ou diga o "titulo" da janela.';
const SEM_VER = 'este ambiente (Wayland) não me deixa saber qual janela está na frente, e sem a pessoa por perto não dá para ter certeza. Peça para ela, ou use o "nome" do botão.';
const ESPERA_DA_PESSOA_MS = 5000;

/** Lança se a ação cair na nossa janela: a pedida, a que está embaixo do ponto ou a da frente. */
async function protegerNossa(c, n, lista) {
  if (!lista || doSistema(c, n)) return;
  const alvo = n.janela || naFrente(lista);
  const nossa = async (j) => { if (await ehNossa(c, j, lista)) throw new Error(NOSSA); };
  const pontos = [[n.x, n.y], [n.x2, n.y2]].filter(([x]) => Number.isFinite(x));
  if (!pontos.length || n.janela || (alvo && !Number.isFinite(alvo.x))) await nossa(alvo);
  for (const [x, y] of pontos) {
    const dentro = (j) => !j.min && x >= j.x && x < j.x + j.l && y >= j.y && y < j.y + j.a;
    // a da frente cobre as outras; sem ela no ponto, qualquer uma das nossas pode estar por cima
    for (const j of alvo && dentro(alvo) ? [alvo] : lista.filter(dentro)) await nossa(j);
  }
}

// ---------------------------------------------------------------------------
// O que a ferramenta e a CLI chamam
// ---------------------------------------------------------------------------

const PERGUNTAS = new Set(['sim', 'nao', 'sempre']);
const acaoDe = (acao) => { if (!tem(ACOES, acao)) throw new Error(`ação desconhecida: ${texto(acao)}`); return ACOES[acao]; };

/**
 * Lê o pedido e olha o computador (sem mudar nada). Lança o que está errado, antes de alguém ser perguntado.
 * Devolve { pergunta: 'sim'|'nao'|'sempre', descricao, rodar({ perguntou }) → { texto, arquivo? } }.
 * `proteger`: a ação vem da IA — não pode cair na janela do próprio gemini-code.
 */
async function preparar(acao, a = {}, { c = preparado(), proteger = false, esperaMs = ESPERA_DA_PESSOA_MS } = {}) {
  const f = acaoDe(acao);
  if (f.tela && !c.sessao) throw new Error(c.sistema === 'termux' ? NO_CELULAR : SEM_TELA);
  let n = f.conferir(a && typeof a === 'object' ? a : {}, c);
  if (f.preparar) n = await f.preparar(c, n);
  const cuidar = proteger && (f.frente || f.mexe);
  // responder à pergunta, no terminal ou na página, põe outra janela na frente: guarda qual era, para trazer de volta
  const lista = cuidar ? await olhar(c) : null;
  const antes = f.frente ? naFrente(lista) : null;
  const daPessoa = Boolean(cuidar && f.mexe && !n.janela && semControle(lista));
  if (cuidar && f.mexe && !daPessoa) await protegerNossa(c, n, lista);
  const p = typeof f.pergunta === 'function' ? f.pergunta(n) : f.pergunta || 'sim';
  return {
    pergunta: PERGUNTAS.has(p) ? p : 'sim',
    descricao: `${f.descrever(n, c)}${daPessoa ? ` — depois de responder, clique na janela certa: eu espero ${Math.round(esperaMs / 1000)} segundos (este ambiente não me deixa trocar de janela)` : ''}`,
    async rodar({ perguntou = false } = {}) {
      c.perguntou = perguntou;
      if (c.olharDeNovo) c.olharDeNovo(); // responder à pergunta troca a janela da frente
      if (cuidar) {
        if (daPessoa) { if (!perguntou) throw new Error(SEM_VER); await espera(esperaMs); }
        let agora = await olhar(c);
        const f1 = naFrente(agora);
        if (perguntou && !n.janela && antes && antes.id !== null && f1 && f1.id !== antes.id) { await c.fazer('focar', antes.id); await espera(150); agora = await olhar(c); }
        if (f.mexe) await protegerNossa(c, n, agora);
      }
      return f.rodar(c, n);
    },
  };
}

/** Prepara e roda. Devolve { ok, texto, arquivo? } — nunca lança. */
async function executar(acao, a = {}, o = {}) {
  try { return { ok: true, ...await (await preparar(acao, a, o)).rodar() }; } catch (e) { return { ok: false, texto: `Erro: ${e.message}` }; }
}

/** O comando como se escreve (para as regras "permitir"/"negar": "computador(tecla ctrl+c)", "computador(volume *)"). */
function textoDaAcao(acao, a = {}) {
  const partes = [acao];
  for (const k of ['x', 'y', 'x2', 'y2', 'tecla', 'direcao', 'comando', 'valor', 'nome', 'titulo', 'alvo', 'arquivo', 'segundos', 'texto']) if (texto(a[k]) !== '') partes.push(texto(a[k]));
  return partes.join(' ');
}

/** O que funciona neste computador: [{ nome, ok, falta }]. */
function diagnostico({ c = preparado() } = {}) {
  const como = (...chaves) => chaves.map((k) => comoInstalar(k, { plataforma: c.plataforma, env: c.env, achar: c.achar })).find(Boolean) || '';
  const um = (nome, programas, ...pacotes) => { const ok = !programas.length || programas.some((p) => c.tem(p)); return { nome, ok, falta: ok ? '' : como(...pacotes) }; };
  if (c.sistema === 'termux') return [um('Volume, brilho, lanterna, vibrar, falar, gravar som, copiar, notificação, bateria', ['termux-volume'], 'termux-api')];
  if (c.sistema === 'windows') return [um('Tela, mouse, teclado, janelas, som, brilho, voz, microfone, webcam e o resto', []), um('Gravar a tela', ['ffmpeg'], 'ffmpeg')];
  if (c.sistema === 'mac') return [um('Tela, mouse, teclado, janelas, som, brilho, voz, microfone e o resto', []), um('Ligar e desligar o Bluetooth', ['blueutil'], 'blueutil'), um('Foto com a webcam', ['imagesnap', 'ffmpeg'], 'imagesnap')];
  const voz = require('./pc/voz');
  const som = [um('Volume', ['wpctl', 'pactl', 'amixer'], 'pulseaudio-utils'), { nome: 'Falar', ...voz.podeFalar(c) }, { nome: 'Ouvir e gravar o microfone', ...voz.podeOuvir(c) }, um('Foto com a webcam', ['ffmpeg', 'fswebcam'], 'ffmpeg')];
  if (!c.sessao) return som;
  const sway = Boolean(c.env.SWAYSOCK);
  if (c.sessao === 'wayland') {
    return [um('Print da tela', ['grim', 'gnome-screenshot', 'spectacle'], 'grim'), um('Mouse', sway ? ['swaymsg'] : ['ydotool'], 'ydotool'), um('Teclado', ['wtype', 'ydotool'], sway ? 'wtype' : 'ydotool'),
      { nome: 'Janelas', ok: sway, falta: '' }, um('Copiar e colar', ['wl-copy'], 'wl-clipboard'), c.tem('grim') && c.tem('ffmpeg') ? um('Gravar a tela', []) : um('Gravar a tela', ['wf-recorder'], 'wf-recorder'), ...som, um('Notificação', ['notify-send', 'busctl'], 'notificar')];
  }
  return [um('Print da tela', ['import', 'maim', 'scrot', 'gnome-screenshot', 'spectacle', 'ffmpeg'], 'imagemagick'), um('Mouse e teclado', ['xdotool'], 'xdotool'), um('Janelas', ['wmctrl'], 'wmctrl'),
    um('Copiar e colar', ['xclip', 'xsel'], 'xclip'), um('Gravar a tela', ['ffmpeg'], 'ffmpeg'), ...som, um('Notificação', ['notify-send', 'busctl'], 'notificar')];
}

module.exports = { ACOES, preparado, preparar, executar, textoDaAcao, diagnostico, ehNossa, protegerNossa, lerCombinacao: T.lerCombinacao, SEM_TELA, NO_CELULAR, MAX_TEXTO: T.MAX_TEXTO };
