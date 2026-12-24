'use strict';
// v0.107.0: as funções do computador usando a máquina de verdade — mouse, teclado, janelas, copiar e colar, print, gravação,
// tema, papel de parede, lixeira — pela mesma ferramenta que a IA chama. Roda no CI no Windows, no Mac e no Linux (X11 e
// Wayland, com scripts/area-de-trabalho.sh): .github/workflows/computador.yml. Nunca bloqueia, suspende nem desliga a máquina.
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const test = require('node:test');
const assert = require('node:assert/strict');
const pc = require('../src/computador');
const ferramenta = require('../src/tools/computadorTools');
const { matarArvore } = require('../src/arvoreDeProcessos');

const pular = process.env.GEMINI_CODE_EXIGIR_PC === '1' ? false : 'mexe no mouse, no teclado e no tema desta máquina: só roda com GEMINI_CODE_EXIGIR_PC=1 (o CI liga)';
const SISTEMA = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
const c = pc.preparado();
const PASTA = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-pc-real-')));
const abertas = new Set();
test.after(() => { for (const p of abertas) matarArvore(p.pid); fs.rmSync(PASTA, { recursive: true, force: true }); });

const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function ate(oQue, f, prazoMs = 30000) {
  const fim = Date.now() + prazoMs;
  for (;;) {
    const r = await f();
    if (r) return r;
    if (Date.now() > fim) assert.fail(`não aconteceu: ${oQue}`);
    await espera(250);
  }
}

const perguntas = [];
ferramenta._testar({ ask: async (q) => { perguntas.push(q); return 's'; }, suspensas: () => false, papel: () => null, loadConfig: () => ({}) });
const tempos = [];
async function usar(acao, args = {}) {
  const antes = Date.now();
  const r = await ferramenta.execute('computador', { acao, ...args });
  tempos.push(`${acao} ${Date.now() - antes} ms`);
  return r;
}
async function certo(acao, args) { const r = await usar(acao, args); assert.doesNotMatch(r, /^Erro/, `${acao} ${JSON.stringify(args || {})}`); return r; }

/** O Python do sistema que tem o GTK: em algumas máquinas, o "python3" é outro. */
const pythonComGtk = () => fs.readdirSync('/usr/bin').filter((n) => /^python3(?:\.\d+)?$/.test(n)).sort((a, b) => a.length - b.length || (a < b ? 1 : -1)).map((n) => `/usr/bin/${n}`)
  .find((p) => { try { execFileSync(p, ['-I', '-c', "import gi; gi.require_version('Gtk','3.0'); from gi.repository import Gtk"], { stdio: 'ignore' }); return true; } catch { return false; } });
/**
 * A janela do teste: um campo "Nome", um campo "Senha" e o botão "Enviar", que entrega o que foi escrito no campo. No Linux há
 * duas: em GTK 3, que tem a moldura do ambiente, e em GTK 4 (o zenity), que conta menos coisas à acessibilidade.
 */
async function janelaDoTeste({ gtk4 = false } = {}) {
  // a do teste anterior ainda pode estar saindo da tela
  await ate('a janela anterior sair', async () => !(await daJanela()));
  const saida = path.join(PASTA, `enviado-${Date.now()}.txt`);
  const F = path.join(__dirname, 'fixtures', 'janela');
  let dito = '';
  const p = SISTEMA === 'windows' ? spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(F, 'windows.ps1'), saida], { stdio: ['ignore', 'pipe', 'pipe'] })
    : SISTEMA === 'mac' ? spawn('osascript', ['-l', 'JavaScript', path.join(F, 'mac.js'), saida], { stdio: ['ignore', 'pipe', 'pipe'] })
      : !gtk4 ? spawn(pythonComGtk() || 'falta-o-gtk3', ['-I', path.join(F, 'linux.py')], { stdio: ['ignore', 'pipe', 'pipe'] })
        : spawn('zenity', ['--forms', '--title=Cadastro do teste', '--text=Teste', '--add-entry=Nome', '--add-password=Senha', '--ok-label=Enviar'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LANG: 'C.UTF-8' } });
  let erro = '';
  p.stdout.on('data', (d) => { dito += d; });
  p.stderr.on('data', (d) => { erro += d; });
  abertas.add(p);
  p.on('exit', () => abertas.delete(p));
  p.on('error', (e) => { erro += e.message; });
  try { await ate('a janela do teste abrir', async () => /Cadastro do teste/.test(await usar('janelas')), 60000); } catch (e) { throw new Error(`${e.message}\n${erro}\n${await usar('janelas')}`, { cause: e }); }
  await espera(800);
  return { p, enviado: () => (SISTEMA === 'linux' ? dito.split('|')[0].trim() : fs.existsSync(saida) ? fs.readFileSync(saida, 'utf8') : ''), fechar: () => matarArvore(p.pid) };
}
const T = { titulo: 'Cadastro do teste' };
/** "campo "Nome" = "Zé" @ 300,200" → { x, y, valor } */
function acharNaLista(texto, tipo, nome) {
  const linha = texto.split('\n').find((l) => l.startsWith(`${tipo} "${nome}"`));
  assert.ok(linha, `falta ${tipo} "${nome}" em:\n${texto}`);
  const m = / @ (\d+),(\d+)/.exec(linha);
  return { linha, x: m && Number(m[1]), y: m && Number(m[2]), valor: (/ = "(.*?)"(?: @|$)/.exec(linha) || [])[1] || '' };
}
/** As cores de um print, lidas por outro programa: { l, a, cor(x, y) → [r, g, b], quantas }. */
function lerCores(png) {
  const b = fs.readFileSync(png);
  assert.equal(b.toString('latin1', 1, 4), 'PNG');
  const [l, a] = [b.readUInt32BE(16), b.readUInt32BE(20)];
  let cor;
  if (c.tem('ffmpeg')) {
    const r = execFileSync(c.achar('ffmpeg'), ['-v', 'error', '-i', png, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
    cor = (x, y) => [...r.subarray((y * l + x) * 3, (y * l + x) * 3 + 3)];
  } else {
    execFileSync('sips', ['-s', 'format', 'bmp', png, '--out', `${png}.bmp`]);
    const r = fs.readFileSync(`${png}.bmp`);
    const [inicio, bytes, altura] = [r.readUInt32LE(10), r.readUInt16LE(28) / 8, r.readInt32LE(22)];
    cor = (x, y) => { const p = inicio + (altura > 0 ? a - 1 - y : y) * Math.ceil((l * bytes) / 4) * 4 + x * bytes; return [r[p + 2], r[p + 1], r[p]]; };
  }
  const vistas = new Set();
  for (let y = 0; y < a; y += 3) for (let x = 0; x < l; x += 3) vistas.add(cor(x, y).join());
  return { l, a, cor, quantas: vistas.size };
}
/** Um PNG de uma cor só. */
function pngLiso(l, a, cor) {
  const parte = (tipo, dados) => { const t = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]); const n = Buffer.alloc(4); n.writeUInt32BE(dados.length); const s = Buffer.alloc(4); s.writeUInt32BE(zlib.crc32(t)); return Buffer.concat([n, t, s]); };
  const cabeca = Buffer.alloc(13); cabeca.writeUInt32BE(l, 0); cabeca.writeUInt32BE(a, 4); cabeca[8] = 8; cabeca[9] = 2;
  const linha = Buffer.concat([Buffer.from([0]), ...Array.from({ length: l }, () => Buffer.from(cor))]);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), parte('IHDR', cabeca), parte('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: a }, () => linha)))), parte('IEND', Buffer.alloc(0))]);
}
const daJanela = async () => (await c.fazer('janelas')).find((j) => /Cadastro do teste/.test(j.titulo));

test('informações, programas abertos e apps instalados', { skip: pular }, async (t) => {
  const info = await certo('info');
  assert.match(info, /^Sistema: .+\n/);
  assert.match(info, /Memória: [\d,]+ GB em uso de [\d,]+ GB/);
  assert.match(info, /Disco: .+ livres de /);
  assert.match(await certo('programas'), /^Quem mais usa a memória:\n.+: [\d,]+ (?:MB|GB), [\d,]+% do processador/);
  assert.match(await certo('programas', { nome: 'NODE' }), /^node.*: \d+ MB, [\d,]+% do processador/im);
  const apps = await certo('apps');
  t.diagnostic(info.replace(/\n/g, ' | '));
  t.diagnostic(apps.split('\n').slice(0, 12).join(' | '));
  assert.match(apps, /^\d+ app\(s\):\n/);
  assert.equal(perguntas.length, 0, 'só dizer como o computador está não pergunta');
});

test('copiar e ler o que foi copiado: acento, emoji, linhas e aspas chegam iguais; o que veio de um gerenciador de senhas, não', { skip: pular }, async () => {
  const texto = 'Olá, ação ç 😀\nsegunda linha "aspas" \'simples\' $HOME `x` %PATH%\n\tfim';
  await certo('copiar', { texto });
  const lido = await certo('ler_copiado');
  assert.equal(lido.split('\n').slice(1, -1).join('\n').replace(/\r/g, ''), texto);
  if (SISTEMA === 'mac') {
    execFileSync('osascript', ['-l', 'JavaScript', '-e', "ObjC.import('AppKit'); const p = $.NSPasteboard.generalPasteboard; p.clearContents; p.setStringForType($('segredo-do-cofre'), $('public.utf8-plain-text')); p.setStringForType($(''), $('org.nspasteboard.ConcealedType'));"]);
  } else if (SISTEMA === 'windows') {
    execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', "Add-Type -AssemblyName System.Windows.Forms; $o=New-Object Windows.Forms.DataObject; $o.SetText('segredo-do-cofre'); $o.SetData('ExcludeClipboardContentFromMonitorProcessing',$true); [Windows.Forms.Clipboard]::SetDataObject($o,$true)"]);
  } else return;
  const guardado = await usar('ler_copiado');
  assert.doesNotMatch(guardado, /segredo-do-cofre/);
  assert.match(guardado, /confidencial/);
});

for (const gtk4 of SISTEMA === 'linux' ? [false, true] : [false]) test(`uma janela de verdade${gtk4 ? ' (GTK 4)' : ''}: ler os campos, preencher, clicar no botão pelo nome; a senha nunca aparece nem é escrita`, { skip: pular, timeout: 240000 }, async (t) => {
  const j = await janelaDoTeste({ gtk4 });
  try {
    let e = await certo('elementos', T);
    t.diagnostic(e.replace(/\n/g, ' | ').slice(0, 900));
    acharNaLista(e, 'campo', 'Nome');
    acharNaLista(e, 'botão', 'Enviar');
    assert.match(acharNaLista(e, 'campo', 'Senha').linha, /\(senha\)|^campo "Senha"(?: @|$)/);
    await certo('preencher', { ...T, nome: 'Nome', texto: 'Zé da Silva' });
    e = await certo('elementos', T);
    assert.equal(acharNaLista(e, 'campo', 'Nome').valor, 'Zé da Silva');
    assert.match(await usar('preencher', { ...T, nome: 'Senha', texto: 'qualquer' }), /^Erro: .*quem digita senha é a pessoa/);
    // a senha digitada por alguém não chega à lista
    const senha = acharNaLista(e, 'campo', 'Senha');
    if (senha.x || gtk4) {
      // o GTK 4 não diz a posição nem aceita pôr o cursor num campo: como uma pessoa sem mouse, pela tecla tab
      if (senha.x) await certo('clicar', { ...T, x: senha.x, y: senha.y });
      else { assert.match(await usar('clicar', { ...T, nome: 'Senha' }), /^Erro: .*chegue até ele com a "tecla" tab/); await certo('tecla', { ...T, tecla: 'tab' }); }
      await certo('digitar', { ...T, texto: 'minhasenha123' });
      e = await certo('elementos', T);
      assert.doesNotMatch(e, /minhasenha123/);
      assert.match(acharNaLista(e, 'campo', 'Senha').linha, /= \(senha\)/, 'o texto foi para o campo da senha, que só mostra que tem algo');
      assert.equal(acharNaLista(e, 'campo', 'Nome').valor, 'Zé da Silva', 'nada caiu no campo de cima');
    }
    await certo('clicar', { ...T, nome: 'Enviar' });
    assert.equal(await ate('o botão entregar o texto', () => j.enviado(), 15000), 'Zé da Silva');
  } finally { j.fechar(); }
});

test('mouse e teclado: clicar na posição, digitar com acento, selecionar tudo, trocar o texto; mover, rolar e arrastar', { skip: pular, timeout: 240000 }, async () => {
  const j = await janelaDoTeste();
  try {
    const nome = acharNaLista(await certo('elementos', T), 'campo', 'Nome');
    if (nome.x) {
      await certo('clicar', { ...T, x: nome.x, y: nome.y });
      await certo('digitar', { ...T, texto: 'olá, ação ç -x $(id) 100%' });
      assert.equal(acharNaLista(await certo('elementos', T), 'campo', 'Nome').valor, 'olá, ação ç -x $(id) 100%');
      await certo('tecla', { ...T, tecla: SISTEMA === 'mac' ? 'cmd+a' : 'ctrl+a' });
      await certo('digitar', { ...T, texto: '--trocado -k' });
      assert.equal(acharNaLista(await certo('elementos', T), 'campo', 'Nome').valor, '--trocado -k');
      await certo('mover', { x: nome.x + 5, y: nome.y });
      await certo('rolar', { ...T, direcao: 'baixo', quantidade: 2 });
      const antes = await daJanela();
      // pela barra do título, no meio
      const [x, y] = [Math.round(antes.x + antes.l / 2), antes.y + (SISTEMA === 'linux' ? -8 : 12)];
      if (c.sessao !== 'wayland' && y > 0) {
        await certo('arrastar', { ...T, x, y, x2: x + 120, y2: y + 90 });
        const depois = await ate('a janela andar', async () => { const d = await daJanela(); return d && (d.x !== antes.x || d.y !== antes.y) ? d : null; }, 8000);
        assert.ok(Math.abs(depois.x - antes.x - 120) <= 30 && Math.abs(depois.y - antes.y - 90) <= 30, JSON.stringify([antes, depois]));
      }
    }
  } finally { j.fechar(); }
});

test('janela: maximizar, metade da tela, minimizar, restaurar e fechar', { skip: pular, timeout: 240000 }, async (t) => {
  const j = await janelaDoTeste();
  try {
    const antes = await daJanela();
    const como = async (comando, serve) => { await certo('janela', { ...T, comando }); return ate(`${comando}: ${JSON.stringify(antes)}`, async () => { const d = await daJanela(); return d && serve(d) ? d : null; }, 10000); };
    if (c.sessao !== 'wayland') {
      const cheia = await como('maximizar', (d) => d.l > antes.l && d.a > antes.a);
      const metade = await como('esquerda', (d) => d.l < cheia.l * 0.7 && d.x <= cheia.x + 12);
      const outra = await como('direita', (d) => d.x > metade.x + metade.l / 2);
      t.diagnostic(`antes ${antes.x},${antes.y} ${antes.l}x${antes.a}; maximizada ${cheia.l}x${cheia.a}; metades ${metade.x},${metade.y} ${metade.l}x${metade.a} e ${outra.x},${outra.y} ${outra.l}x${outra.a}`);
      await como('minimizar', (d) => d.min || !d.frente);
    }
    await como('restaurar', (d) => !d.min);
    assert.match(await certo('focar', T), /na frente/);
    assert.match(await certo('fechar', T), /fechada/);
    assert.equal(await daJanela(), undefined);
  } finally { j.fechar(); }
});

test('nunca na janela do próprio gemini-code: nem digitar, nem apertar, nem clicar nela, nem fechar; e ninguém é perguntado', { skip: pular, timeout: 240000 }, async () => {
  const j = await janelaDoTeste();
  try {
    const dono = (await daJanela()).pid;
    const meu = { ...pc, preparar: (acao, a, o) => { const k = pc.preparado(); k.antepassados = [dono]; return pc.preparar(acao, a, { ...o, c: k }); } };
    ferramenta._testar({ computador: () => meu });
    await c.fazer('focar', (await daJanela()).id);
    await espera(300);
    const antes = perguntas.length;
    const { x, y, l, a } = await daJanela();
    for (const [acao, args] of [['digitar', { texto: 's\n' }], ['tecla', { tecla: 'enter' }], ['digitar', { ...T, texto: 's\n' }], ['clicar', { x: Math.round(x + l / 2), y: Math.round(y + a / 2) }], ['clicar', { ...T, nome: 'Enviar' }], ['preencher', { ...T, nome: 'Nome', texto: 's' }], ['fechar', T]]) {
      assert.match(await usar(acao, args), /^Erro: essa janela é a do próprio gemini-code/, `${acao} ${JSON.stringify(args)}`);
    }
    assert.equal(perguntas.length, antes, 'recusado antes de perguntar');
    assert.equal(j.enviado(), '');
  } finally { ferramenta._testar({ computador: () => pc }); j.fechar(); }
});

test('print da tela inteira, com a janela pedida nele, e gravação de 2 segundos', { skip: pular, timeout: 180000 }, async (t) => {
  const foto = path.join(PASTA, 'foto.png');
  const j = await janelaDoTeste();
  try {
    const dito = await certo('tela', { ...T, arquivo: foto });
    const { l, a, quantas } = lerCores(foto);
    t.diagnostic(`print ${l}x${a}, ${fs.statSync(foto).size} bytes, ${quantas} cores`);
    assert.ok(l >= 640 && a >= 400, dito);
    assert.ok(quantas >= 12, `a janela aparece: ${quantas} cores`);
  } finally { j.fechar(); }
  if (process.env.GEMINI_CODE_GUARDAR_PRINT) fs.copyFileSync(foto, process.env.GEMINI_CODE_GUARDAR_PRINT);
  assert.match(await usar('tela', { arquivo: foto }), /já existe/, 'nunca grava por cima');
  const video = path.join(PASTA, SISTEMA === 'mac' ? 'video.mov' : 'video.mp4');
  const antes = Date.now();
  const g = await certo('gravar_tela', { segundos: 2, arquivo: video });
  t.diagnostic(`${g} (${Date.now() - antes} ms)`);
  assert.ok(fs.statSync(video).size > 1000, g);
  if (c.tem('ffprobe')) {
    const s = Number(execFileSync(c.achar('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], { encoding: 'utf8' }));
    assert.ok(s > 1 && s < 4, `${s} s`);
  }
});

test('notificação, tema e papel de parede (e tudo volta a ser como era)', { skip: pular, timeout: 180000 }, async (t) => {
  assert.equal(await certo('notificar', { titulo: 'Teste', texto: 'Olá, "ação" <b>&amp;</b>' }), 'Notificação enviada.');
  const tema = /Tema: (claro|escuro)/.exec(await usar('tema'));
  if (tema) {
    const outro = tema[1] === 'claro' ? 'escuro' : 'claro';
    try { assert.equal(await certo('tema', { comando: outro }), `Tema: ${outro}.`); } finally { await certo('tema', { comando: tema[1] }); }
  } else t.diagnostic('este ambiente não tem tema claro e escuro');
  const foto = path.join(PASTA, 'papel ção.png');
  fs.writeFileSync(foto, pngLiso(1280, 800, [200, 30, 160]));
  const antes = c.sabe('lerPapelDeParede') ? await c.fazer('lerPapelDeParede') : null;
  try {
    await certo('papel_de_parede', { arquivo: foto });
    if (c.sabe('lerPapelDeParede')) assert.equal(path.basename(await c.fazer('lerPapelDeParede')).normalize(), path.basename(foto).normalize());
    // quem desenha o papel de parede abre a imagem no tempo dele
    let perto = 0;
    for (let i = 1; i <= 12 && perto < 3; i++) {
      await espera(700);
      const tela = path.join(PASTA, `com-papel-${i}.png`);
      await certo('tela', { arquivo: tela });
      const { l, a, cor } = lerCores(tela);
      perto = [[4, 4], [l - 5, 4], [4, a - 5], [l - 5, a - 5], [l >> 1, a >> 1]].map(([x, y]) => cor(x, y)).filter(([r, g, b]) => Math.abs(r - 200) < 25 && Math.abs(g - 30) < 25 && Math.abs(b - 160) < 25).length;
      t.diagnostic(`a cor nova aparece em ${perto} de 5 pontos da tela (${i})`);
      if (SISTEMA !== 'linux') break;
    }
    if (SISTEMA === 'linux') assert.ok(perto >= 3);
  } finally { if (antes && fs.existsSync(antes)) await c.fazer('papelDeParede', antes); }
});

test('abrir um app pelo nome, e fechar', { skip: pular, timeout: 180000 }, async (t) => {
  let nome;
  if (SISTEMA === 'linux') {
    // um app de verdade, com o nome no idioma da pessoa, como os do menu
    const pasta = path.join(PASTA, 'dados', 'applications');
    fs.mkdirSync(pasta, { recursive: true });
    fs.writeFileSync(path.join(pasta, 'br.geminicode.Teste.desktop'), `[Desktop Entry]\nType=Application\nName=Test form\nName[pt_BR]=Formulário de teste\nExec=${pythonComGtk()} -I "${path.join(__dirname, 'fixtures', 'janela', 'linux.py')}"\n`);
    process.env.XDG_DATA_DIRS = `${path.join(PASTA, 'dados')}:${process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share'}`;
    nome = 'formulario de teste';
  } else {
    const apps = (await certo('apps')).split('\n');
    nome = ['Notepad', 'Bloco de notas', 'Paint', 'Calculator', 'Calculadora', 'TextEdit'].find((n) => apps.includes(n));
    assert.ok(nome, apps.join(' | '));
  }
  const antes = new Set((await c.fazer('janelas')).map((j) => j.id));
  const aberto = await certo('abrir', { alvo: nome });
  assert.match(aberto, /^(?:Abri|Abrindo) o app /);
  const nova = await ate('a janela do app aparecer', async () => (await c.fazer('janelas')).find((j) => !antes.has(j.id) && j.titulo), 40000);
  t.diagnostic(`${nome} → ${nova.titulo} (${nova.app}): ${aberto}`);
  // quando ele diz qual é a janela, é ela mesma
  if (aberto.startsWith('Abri ')) assert.ok(aberto.includes(nova.titulo), aberto);
  assert.match(await certo('fechar', { titulo: nova.titulo }), /fechada/);
  assert.match(await usar('abrir', { alvo: 'Um App Que Não Existe' }), /^Erro: não achei o app/);
});

test('lixeira: o arquivo sai do lugar e fica na lixeira (não é apagado); a pasta da pessoa e o que é protegido, nunca', { skip: pular, timeout: 120000 }, async () => {
  const nome = `teste do gemini-code ção ${Date.now()}.txt`;
  // no Linux, a lixeira é por disco: o arquivo precisa estar no mesmo da pasta da pessoa
  const casa = require('../src/config').pastaDoUsuario();
  const arquivo = path.join(casa, nome);
  fs.writeFileSync(arquivo, 'guardado');
  try {
    assert.match(await certo('lixeira', { arquivo }), /^Na lixeira/);
    assert.equal(fs.existsSync(arquivo), false);
    const lixo = SISTEMA === 'mac' ? path.join(os.userInfo().homedir, '.Trash', nome) : path.join(process.env.XDG_DATA_HOME || path.join(casa, '.local', 'share'), 'Trash', 'files', nome);
    if (SISTEMA !== 'windows') {
      assert.equal(fs.readFileSync(lixo, 'utf8'), 'guardado');
      fs.rmSync(lixo);
      if (SISTEMA === 'linux') fs.rmSync(path.join(path.dirname(lixo), '..', 'info', `${nome}.trashinfo`));
    } else {
      const l = execFileSync('powershell.exe', ['-NoProfile', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (New-Object -ComObject Shell.Application).NameSpace(10).Items() | ForEach-Object { $_.Name }"], { encoding: 'utf8' });
      assert.ok(l.includes(nome.replace(/\.txt$/, '')), l.slice(0, 500));
    }
  } finally { fs.rmSync(arquivo, { force: true }); }
  // aqui a resposta é "não": se a trava falhasse, a lixeira de verdade não receberia nada
  const antes = perguntas.length;
  ferramenta._testar({ ask: async (q) => { perguntas.push(q); return 'n'; } });
  try {
    for (const ruim of [casa, path.parse(casa).root, path.join(casa, '.gemini-code')]) assert.match(await usar('lixeira', { arquivo: ruim }), /^Erro/, ruim);
    assert.equal(perguntas.length, antes, 'recusado sem nem perguntar');
  } finally { ferramenta._testar({ ask: async (q) => { perguntas.push(q); return 's'; } }); }
});

test('som, brilho, música, Wi-Fi e Bluetooth: funcionam, ou dizem em português por que não', { skip: pular, timeout: 180000 }, async (t) => {
  const v = await usar('volume');
  t.diagnostic(v);
  if (/^Volume: (\d+)%/.test(v)) {
    const antes = Number(/^Volume: (\d+)%/.exec(v)[1]);
    try {
      assert.match(await certo('volume', { valor: '30' }), /^Volume: (?:29|30|31)%/);
      assert.match(await certo('volume', { valor: '+10' }), /^Volume: (?:39|40|41)%/);
      assert.match(await certo('volume', { valor: 'mudo' }), /\(mudo\)/);
      assert.doesNotMatch(await certo('volume', { valor: 'som' }), /mudo/);
    } finally { await usar('volume', { valor: String(antes) }); }
  } else assert.match(v, /^Erro: (?:não achei nenhuma saída de som|esta saída de som não deixa|para mexer no som)/);
  for (const acao of ['brilho', 'midia', 'wifi', 'bluetooth']) {
    const r = await usar(acao);
    t.diagnostic(`${acao}: ${r}`);
    assert.match(r, /^(?:Brilho: \d+%|Nada tocando|\[o nome da música|(?:Wi-Fi|Bluetooth) (?:ligado|desligado)|Erro: (?:este monitor|esta tela|não achei|para |o macOS não deixou))/, acao);
  }
  assert.match(await usar('energia', { comando: 'cancelar' }), /^(?:Erro: não havia desligamento marcado|Erro: no Mac, o pedido vale na hora|Erro: |Desligamento cancelado)/);
});

test('cada pergunta diz o que vai acontecer; os tempos de cada ação', { skip: pular }, async (t) => {
  t.diagnostic(tempos.join(' · '));
  assert.ok(perguntas.length > 10);
  assert.ok(perguntas.every((q) => /^\n\[gemini-code\/computador\] O agente quer .+\nPermitir\? \(s\/n\) $/s.test(q)));
});
