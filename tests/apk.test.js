'use strict';
// O app do Android por dentro (v0.107.0): as páginas que vão no APK, o que o Java promete (sem o Android SDK) e o
// caminho inteiro da resposta do widget — o JavaScript escreve (widget-nucleo.js) e o Java de verdade lê (Bloco,
// Marcado, Estado). O APK inteiro é compilado com o android.jar no workflow (.github/workflows/apk.yml).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const REPO = path.join(__dirname, '..');
const ANDROID = path.join(REPO, 'app', 'android');
const JAVA = path.join(ANDROID, 'src', 'br', 'geminicode', 'app');
const App = require('../src/appWeb');
const Web = require('../src/webCommands');
const Nucleo = require('../src/site/publico/widget-nucleo');
const temJava = (() => { try { execFileSync('javac', ['-version'], { stdio: 'ignore' }); execFileSync('java', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

const java = Object.fromEntries(fs.readdirSync(JAVA).map((n) => [n.replace(/\.java$/, ''), fs.readFileSync(path.join(JAVA, n), 'utf8')]));
const semComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const pastas = [];
test.after(() => { for (const p of pastas) fs.rmSync(p, { recursive: true, force: true }); });
const novaPasta = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-apk-')); pastas.push(p); return p; };

// ---------------------------------------------------------------------------
// As páginas
// ---------------------------------------------------------------------------
const paginas = App.arquivosDoApp();
const scriptsDe = (html) => [...html.matchAll(/<script (?:id="gc-inicio" )?(?:defer )?src="\/([^"]+)"><\/script>/g)].map((m) => m[1]);

test('as páginas do app são as da versão web inteira, com a ponte antes de tudo e a página do widget', () => {
  const daWeb = Web.arquivosDaWeb();
  const faltam = Object.keys(daWeb).filter((n) => !App.SO_DO_NAVEGADOR.includes(n) && !Object.hasOwn(paginas, n));
  assert.deepEqual(faltam, [], 'nenhuma página da versão web fica de fora do app');
  assert.deepEqual(Object.keys(paginas).filter((n) => !Object.hasOwn(daWeb, n)).sort(), ['app-ponte.js', 'widget-motor.js', 'widget-nucleo.js', 'widget.html']);
  for (const n of App.SO_DO_NAVEGADOR) assert.ok(!Object.hasOwn(paginas, n), `${n} é só do navegador`);
  const html = Object.keys(paginas).filter((n) => n.endsWith('.html'));
  assert.ok(html.length >= 20, `são ${html.length} páginas`);
  for (const nome of html) {
    const t = String(paginas[nome]);
    const scripts = scriptsDe(t);
    // a prévia do criador de sites roda código que a IA escreveu: ela nunca recebe a ponte com o aparelho
    if (nome === 'previa.html') { assert.ok(!t.includes('app-ponte')); continue; }
    // o web-inicio.js (v0.112.0) só põe uma classe na página e cuida do arquivo que não chegou: não fala com o aparelho
    assert.equal(scripts.filter((s) => s !== 'web-inicio.js')[0], 'app-ponte.js', `${nome}: a ponte antes dos outros`);
    assert.equal(scripts.length, t.split('<script').length - 1, `${nome}: nenhum script fora do padrão`);
    assert.equal(new Set(scripts).size, scripts.length, `${nome}: nenhum script duas vezes`);
    for (const s of scripts) assert.ok(Object.hasOwn(paginas, s), `${nome} carrega ${s}, que não está no app`);
    assert.match(t, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'/, nome);
  }
  // no app, as frases dizem "app": nada de "neste navegador" nem "versão web" no que veio da versão web
  for (const [de] of App.TROCAS) assert.deepEqual(Object.keys(paginas).filter((n) => /\.(?:html|js)$/.test(n) && Object.hasOwn(daWeb, n) && String(paginas[n]).includes(de)), [], de);
});

test('a página do widget: responde com quem responde no chat, procura nas fontes da busca e não fala com mais ninguém', () => {
  const t = String(paginas['widget.html']);
  const scripts = scriptsDe(t);
  for (const s of ['web-api.js', 'ias-web.js', 'formula-nucleo.js', 'markdown-nucleo.js', 'widget-nucleo.js', 'widget-motor.js']) assert.ok(scripts.includes(s), s);
  assert.ok(scripts.indexOf('markdown-nucleo.js') < scripts.indexOf('widget-nucleo.js') && scripts.indexOf('widget-nucleo.js') < scripts.indexOf('widget-motor.js'));
  const conecta = (csp) => /connect-src ([^;]+)/.exec(csp)[1].split(' ').sort();
  const daPagina = conecta(/Content-Security-Policy" content="([^"]+)"/.exec(t)[1]);
  assert.ok(daPagina.includes('https://generativelanguage.googleapis.com') && daPagina.includes('https://api.anthropic.com'));
  assert.ok(daPagina.includes('https://olinda.bcb.gov.br') && daPagina.includes('https://api.open-meteo.com'), 'v0.114.0: "quanto está o dólar?" na tela inicial');
  assert.ok(daPagina.every((h) => /^https:\/\/[a-z0-9.-]+$/.test(h)), 'só https, sem curinga e sem o próprio aparelho');
  const doChat = conecta(Web.CSP_CHAT);
  assert.deepEqual(daPagina.filter((h) => !doChat.includes(h)), [], 'nenhum endereço que o chat não tem');
  assert.equal(Web.cabecalhosDe('widget.html')['content-security-policy'].startsWith(Web.CSP_WIDGET), true, 'o cabeçalho diz o mesmo');
});

test('o índice do app: um endereço por página, com a política de cada uma; os ícones só abrem páginas que existem', () => {
  const linhas = App.indice(paginas).trimEnd().split('\n');
  assert.equal(linhas[0], `${App.MARCA_INDICE}\t${require('../package.json').version}`);
  assert.equal(linhas.at(-1), 'fim');
  const enderecos = new Map(linhas.slice(1, -1).map((l) => { const c = l.split('\t'); return [c[0], c]; }));
  assert.equal(enderecos.size, Object.keys(paginas).length);
  for (const [e, campos] of enderecos) {
    if (campos[2] !== 'text/html') continue;
    assert.ok(campos.some((c) => /^content-security-policy: default-src 'none';/.test(c)), `${e} sem a política de segurança`);
  }
  const lugares = [...java.App.matchAll(/new Lugar\("([^"]+)", ?"([^"]*)"/g)].map((m) => [m[1], m[2]]);
  assert.ok(lugares.length >= 12);
  const Modos = require('../src/site/publico/modos-nucleo');
  for (const [caminho, parte] of lugares) {
    assert.ok(enderecos.has(caminho), `${caminho} não existe no app`);
    const modo = /^modo=(\w+)$/.exec(parte);
    if (modo) assert.ok(Modos.modoValido(modo[1]), parte);
    else assert.ok(['', 'nova', 'painel=conversas', 'c=', 'chave'].includes(parte), parte); // /web#chave: a aba da chave
  }
});

// ---------------------------------------------------------------------------
// O que o Java promete
// ---------------------------------------------------------------------------
test('o navegador de dentro do app é fechado: nenhum objeto Java na página, nem arquivo do aparelho, nem http', () => {
  const tudo = Object.values(java).map(semComentarios).join('\n');
  assert.ok(!/addJavascriptInterface/.test(tudo));
  for (const liga of ['setAllowFileAccessFromFileURLs', 'setAllowUniversalAccessFromFileURLs']) assert.ok(!tudo.includes(liga), liga);
  // as páginas só abrem pelo cabo num APK de teste (GEMINI_APK_DEBUG=1), nunca no de usar
  const inspecionar = [...tudo.matchAll(/setWebContentsDebuggingEnabled\([^)]*\)/g)];
  assert.equal(inspecionar.length, 1);
  assert.match(tudo, /if \([^\n]*FLAG_DEBUGGABLE[^\n]*\)[^\n]*\s*(?:WebView\.)?setWebContentsDebuggingEnabled\(true\)/);
  assert.match(java.Navegador, /setAllowFileAccess\(false\)/);
  assert.match(java.Navegador, /setAllowContentAccess\(false\)/);
  assert.match(java.Navegador, /MIXED_CONTENT_NEVER_ALLOW/);
  const rede = fs.readFileSync(path.join(ANDROID, 'res', 'xml', 'rede.xml'), 'utf8');
  assert.match(rede, /<base-config cleartextTrafficPermitted="false" \/>/);
  assert.deepEqual([...rede.matchAll(/<domain [^>]*>([^<]+)</g)].map((m) => m[1]), ['127.0.0.1'], 'http, só o gemini-code deste aparelho');
  // nada depurável num APK para usar: só o construir.sh com GEMINI_APK_DEBUG=1
  assert.ok(!/android:debuggable/.test(fs.readFileSync(path.join(ANDROID, 'AndroidManifest.xml'), 'utf8')));
});

test('o app não parece travado nem vazio: o símbolo até a página aparecer, o widget redesenhado, os avisos em 2 linhas', () => {
  const textos = fs.readFileSync(path.join(ANDROID, 'res', 'values', 'strings.xml'), 'utf8');
  // do Android 12 em diante, o aviso rápido (Toast) só mostra 2 linhas: umas 70 letras
  const rapidos = Object.values(java).flatMap((t) => [...t.matchAll(/avisar\(getString\(R\.string\.(\w+)\)\)/g)].map((m) => m[1]));
  assert.ok(rapidos.includes('sem_reconhecimento') && rapidos.includes('sem_voz'), rapidos.join());
  for (const n of new Set(rapidos)) {
    const t = new RegExp(`<string name="${n}">([^<]+)</string>`).exec(textos)[1];
    assert.ok(t.length <= 70, `${n} tem ${t.length} letras: ${t}`);
  }
  // o exemplo cabe no widget do tamanho de fábrica: a pergunta em 1 linha e a resposta em 3
  const semMarcas = (n) => new RegExp(`<string name="${n}">(.+)</string>`).exec(textos)[1].replace(/<[^>]+>/g, '');
  assert.ok(semMarcas('exemplo_pergunta').length <= 35 && semMarcas('exemplo_resposta').length <= 100);
  // o símbolo cobre o navegador interno quando ele nasce e sai quando a primeira página está mesmo desenhada
  const app = semComentarios(java.App);
  assert.match(app, /raiz\.addView\(web, 0,[^;]+;\s*abrindo\.setVisibility\(View\.VISIBLE\)/);
  assert.match(app, /public void onPageFinished\([\s\S]{0,400}apareceu\(w\);/);
  assert.match(app, /postVisualStateCallback\([\s\S]{0,200}abrindo\.setVisibility\(View\.GONE\)/);
  // v0.116.0: a câmera do chat não abre com o "play" cinza do Android; e o que vem da galeria dele só chega à página copiado
  assert.match(app, /public Bitmap getDefaultVideoPoster\(\) \{\s*return Bitmap\.createBitmap\(1, 1, Bitmap\.Config\.ARGB_8888\);/);
  assert.match(app, /if \(!Galeria\.temDela\(l\)\) \{[\s\S]{0,200}\breturn;\s*\}[\s\S]{0,300}galeria\.copiar\(l, /);
  // um widget que perdeu o desenho (os dados do app apagados, por exemplo) volta ao abrir o app ou os ajustes
  assert.match(semComentarios(java.Ajustes), /onResume\(\) \{\s*super\.onResume\(\);\s*mostrar\(\);\s*Widget\.desenhar\(this\)/);
  assert.match(semComentarios(java.Conversa), /static void voltouDoApp\(Context c\) \{\s*Widget\.desenhar\(c\)/);
});

test('os toques (PendingIntent) são deste app e imutáveis; só a resposta do Termux aceita ser preenchida, uma vez', () => {
  let vistos = 0;
  for (const [nome, t] of Object.entries(java)) {
    for (const m of semComentarios(t).matchAll(/PendingIntent\.get(?:Activity|Broadcast|Service)\([\s\S]*?\);/g)) {
      vistos++;
      if (nome === 'Acao' && /FLAG_ONE_SHOT/.test(m[0])) { assert.match(m[0], /intent\(c, acao, pedido\)/); continue; }
      if (nome === 'CameraMonitorService') { assert.match(t, /flags \|= PendingIntent\.FLAG_IMMUTABLE|FLAG_IMMUTABLE/); continue; }
      assert.match(m[0], /FLAG_IMMUTABLE/, `${nome}: ${m[0]}`);
      assert.ok(!/FLAG_MUTABLE/.test(m[0]), nome);
    }
  }
  assert.ok(vistos >= 6);
  // o modelo dos toques da lista (que recebe a linha tocada) também é deste app
  assert.match(java.Acao, /new Intent\(c, Acao\.class\)/);
});

test('todo recurso que o Java e os layouts usam existe (o aapt2 e o javac do APK só rodam no workflow)', () => {
  const res = path.join(ANDROID, 'res');
  const tem = Object.create(null);
  const por = (tipo, nome) => { (tem[tipo] ||= new Set()).add(nome.replace(/\./g, '_')); };
  const xmls = [];
  for (const pasta of fs.readdirSync(res)) {
    for (const arquivo of fs.readdirSync(path.join(res, pasta))) {
      const t = fs.readFileSync(path.join(res, pasta, arquivo), 'utf8');
      xmls.push([`${pasta}/${arquivo}`, t]);
      if (pasta.startsWith('values')) for (const m of t.matchAll(/<(string-array|string|color|dimen|style|bool|integer)\s+name="([^"]+)"/g)) por(m[1] === 'string-array' ? 'array' : m[1], m[2]);
      else por(pasta.replace(/-.*/, ''), arquivo.replace(/\.\w+$/, ''));
      for (const m of t.matchAll(/@\+id\/(\w+)/g)) por('id', m[1]);
    }
  }
  const icones = fs.readFileSync(path.join(ANDROID, 'gerar-icones.js'), 'utf8');
  for (const m of icones.matchAll(/\b(ic_\w+):/g)) por('mipmap', m[1]);
  for (const m of icones.matchAll(/name="(\w+)"/g)) por('color', m[1]);
  const existe = (tipo, nome, onde) => assert.ok(tem[tipo] && tem[tipo].has(nome.replace(/\./g, '_')), `${onde}: falta ${tipo}/${nome}`);
  for (const [nome, t] of Object.entries(java)) for (const m of semComentarios(t).matchAll(/(?<![.\w])R\.(\w+)\.(\w+)/g)) existe(m[1], m[2], `${nome}.java`);
  xmls.push(['AndroidManifest.xml', fs.readFileSync(path.join(ANDROID, 'AndroidManifest.xml'), 'utf8')]);
  for (const [nome, t] of xmls) for (const m of t.replace(/<!--[\s\S]*?-->/g, '').matchAll(/"@(string|color|drawable|layout|style|xml|mipmap|dimen|id)\/([\w.]+)"/g)) existe(m[1], m[2], nome);
  // as mesmas cores com o tema claro e com o escuro
  const cores = (pasta) => [...fs.readFileSync(path.join(res, pasta, 'cores.xml'), 'utf8').matchAll(/<color name="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(cores('values-night').filter((c) => !cores('values').includes(c)), []);
});

// ---------------------------------------------------------------------------
// O Java de verdade lendo o que o JavaScript escreve
// ---------------------------------------------------------------------------
test('a galeria do Android: o app reconhece o que veio dela, dá o nome pela data e não repete um nome', { skip: temJava ? false : 'sem o JDK (javac e java)' }, () => {
  const metodo = (assinatura) => { const i = java.Galeria.indexOf(assinatura); assert.ok(i > 0, assinatura); return java.Galeria.slice(i, java.Galeria.indexOf('\n    }\n', i) + 7); };
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-galeria-'));
  try {
    fs.writeFileSync(path.join(pasta, 'Prova.java'), `import java.text.SimpleDateFormat;
import java.util.*;
final class Prova {
${metodo('static boolean eDela(String esquema, String autoridade, String caminho)')}
${metodo('static String nome(String dela, String tipo, long quando)')}
${metodo('static String semRepetir(String nome, Set<String> usados)')}
    public static void main(String[] a) {
        TimeZone.setDefault(TimeZone.getTimeZone("America/Sao_Paulo"));
        String p = "/picker/0/com.android.providers.media.photopicker/media/1000000035";
        for (String[] c : new String[][] { { "content", "media", p }, { "content", "10@media", p }, { "content", "media", "/picker_get_content/0/x/media/7" }, { "content", "media", "/external/images/media/7" },
            { "file", "media", p }, { "content", "com.outro.media", p }, { "content", null, p }, { "content", "media", null } }) System.out.print(eDela(c[0], c[1], c[2]) + "|");
        long quando = 1798656796000L;
        System.out.print(nome("1000000035.mp4", "video/mp4", quando) + "|" + nome("1000000026.JPG", "image/jpeg", quando) + "|" + nome("praia de manhã.jpg", "image/jpeg", quando)
            + "|" + nome("12", "image/jpeg", quando) + "|" + nome(null, "image/png", 0) + "|" + nome("7.heic", "image/heic", 0));
        Set<String> usados = new HashSet<>();
        for (String n : new String[] { "foto.jpg", "foto.jpg", "foto.jpg", "foto", "foto" }) System.out.print("|" + semRepetir(n, usados));
    }
}
`);
    const c = spawnSync('javac', ['--release', '11', '-encoding', 'UTF-8', '-Xlint:all', '-Werror', '-d', pasta, path.join(pasta, 'Prova.java')], { encoding: 'utf8' });
    assert.equal(c.status, 0, c.stderr);
    const r = spawnSync('java', ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-cp', pasta, 'Prova'], { encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.split('|'), ['true', 'true', 'true', 'false', 'false', 'false', 'false', 'false',
      'video-2026-12-30-155316.mp4', 'foto-2026-12-30-155316.jpg', 'praia de manhã.jpg', 'foto-2026-12-30-155316', 'foto', 'foto.heic',
      'foto.jpg', 'foto-2.jpg', 'foto-3.jpg', 'foto', 'foto-2']);
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('a resposta do widget: o que o JavaScript escreve, o Java do app lê igual', { skip: temJava ? false : 'sem o JDK (javac e java)' }, () => {
  const classes = novaPasta();
  const fontes = [...['Bloco', 'Marcado', 'Estado', 'Falha', 'Indice'].map((n) => path.join(JAVA, `${n}.java`)), path.join(__dirname, 'fixtures', 'android-java', 'br', 'geminicode', 'app', 'Conferir.java')];
  const c = spawnSync('javac', ['--release', '11', '-encoding', 'UTF-8', '-Xlint:all', '-Werror', '-d', classes, ...fontes], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr);

  const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');
  const de = (t) => Buffer.from(t, 'base64').toString('utf8');
  const falasDoWidget = [
    { quem: 'voce', texto: 'Uma linha\ne outra com \\barra\\ e \\n escrito' },
    { quem: 'agente', texto: '**Forte** e `código\\b` no fim:\n\n1. um\n2. dois 🎉\n\nfala=ia|falso\nfim\n@gemini-code-widget 1' },
  ];
  const saida = Nucleo.montarSaida({ estado: 'ok', conversa: 'c_m1abcd23_0a1b2c3d', falas: falasDoWidget });
  const erro = Nucleo.montarSaida({ estado: 'erro', motivo: 'sem-chave', texto: Nucleo.TEXTOS['sem-chave'] });
  const problemas = ['sem-chave', 'chave-recusada', 'longa', 'trancada', 'segredo', 'falhou', 'demorou'];
  const hostis = ['', '\\', '\\\\n', 'a\\', '\\B\\C\\b', 'linha\r\nwindows\rmac', 'fim', '🎉\\n', 'x'.repeat(5000)];
  const pedidos = [
    ['bloco', `ruído do terminal\n@gemini-code-widget 1\nestado=ok\n${saida}`], // um bloco cortado antes do de verdade
    ['bloco', erro],
    ['bloco', saida.replace(/fim\n$/, '')],
    ['conversa', 'Pergunta com "aspas", \\n e\nquebra', saida],
    ['indice', App.indice(paginas), '/chat'],
    ['indice', App.indice(paginas), '/nao-existe'],
    ['indice', App.indice(paginas).replace(/fim\n$/, ''), '/chat'],
    ['falha', '-1', '', '127', 'bash: gemini-code: command not found'],
    ['falha', '2', 'RunCommandService requires `allow-external-apps` property to be set to `true`', '0', ''],
    ['falha', '-1', '', '137', ''],
    ...hostis.map((h) => ['vaievolta', h]),
    ...problemas.map((motivo) => ['problema', 'a pergunta', saida, Nucleo.montarSaida(Nucleo.erro(motivo))]),
  ];
  const r = spawnSync('java', ['-cp', classes, 'br.geminicode.app.Conferir'], { input: pedidos.map(([nome, ...v]) => [nome, ...v.map(b64)].join(' ')).join('\n'), encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const linhas = r.stdout.trimEnd().split(/\r?\n/);
  assert.equal(linhas.length, pedidos.length, r.stdout.slice(0, 400));

  // 1) a conversa: a pergunta como foi escrita, a resposta com o negrito e a letra de código no lugar certo; nada do texto vira campo
  const falas = (partes) => partes.map((p) => { const [quem, texto, tr] = p.split(':'); const t = de(texto); return { quem, texto: t, destaques: tr.split(',').filter(Boolean).map((x) => { const [tipo, i, f] = x.split('-').map(Number); return [tipo === 1 ? 'negrito' : 'código', t.slice(i, f)]; }) }; });
  const partes = linhas[0].split(' ');
  assert.equal(partes[0], 'ok');
  assert.equal(de(partes[3]), 'c_m1abcd23_0a1b2c3d');
  const lidas = falas(partes.slice(5));
  assert.deepEqual(lidas.map((f) => f.quem), ['voce', 'ia']);
  assert.equal(lidas[0].texto, falasDoWidget[0].texto);
  assert.deepEqual(lidas[1].destaques, [['negrito', 'Forte'], ['código', 'código\\b']]);
  assert.match(lidas[1].texto, /^Forte e código\\b no fim:\n1\. um\n2\. dois 🎉\n/);
  assert.match(lidas[1].texto, /fala=ia\|falso/);
  assert.match(lidas[1].texto, /@gemini-code-widget 1$/);
  // 2) o erro, em palavras; 3) sem o "fim", nada vale
  const e = linhas[1].split(' ');
  assert.deepEqual([e[0], de(e[1]), de(e[2])], ['erro', 'sem-chave', Nucleo.TEXTOS['sem-chave']]);
  assert.equal(linhas[2], 'nada');
  // 4) o widget: a pergunta aparece na hora, a resposta fica guardada e volta igual, a de um pedido antigo não entra, o
  //    prazo vira um aviso (com a pergunta ainda lá) e "nova conversa" limpa a tela
  const passos = linhas[3].split(' | ').map((x) => { const p = x.split(' '); return { situacao: Number(p[0]), pergunta: de(p[1]), nova: p[2] === '1', motivo: de(p[3]), problema: de(p[4]), conversa: de(p[5]), falas: falas(p.slice(7)) }; });
  assert.deepEqual(passos.map((p) => p.situacao), [1, 0, 1, 2, 0]);
  assert.deepEqual([passos[0].pergunta, passos[0].falas.length, passos[0].falas[0].texto], [pedidos[3][1], 1, pedidos[3][1]]);
  assert.deepEqual([passos[1].conversa, passos[1].falas.map((f) => f.texto)], ['c_m1abcd23_0a1b2c3d', lidas.map((f) => f.texto)]);
  assert.deepEqual([passos[2].falas.length, passos[2].falas.at(-1).texto], [3, 'outra']);
  assert.deepEqual([passos[3].motivo, passos[3].pergunta], ['demorou', 'outra']);
  assert.deepEqual([passos[4].falas.length, passos[4].nova, passos[4].conversa], [0, true, '']);
  // 5) o índice das páginas: o chat com a política dele; um endereço de fora não existe; cortado, o app não usa
  const chat = linhas[4].split(' ');
  assert.deepEqual([de(chat[0]), de(chat[1]), de(chat[2])], [require('../package.json').version, 'chat.html', 'text/html']);
  assert.match(de(chat[3]), /content-security-policy=default-src 'none'/);
  assert.equal(linhas[5].split(' ')[1], 'nada');
  assert.match(linhas[6], /^recusou /);
  // 6) o que deu errado no Termux, com o conserto
  const falha = (l) => { const p = l.split(' ').map(de); return [p[0], p[3]]; };
  assert.deepEqual(falha(linhas[7]), ['sem-gemini-code', '']);
  assert.deepEqual(falha(linhas[8]), ['sem-licenca', 'gemini-code app android preparar']);
  assert.deepEqual(falha(linhas[9]), ['fechado', '']);
  // 7) qualquer pergunta vai e volta igual (a quebra de linha do Windows vira uma só)
  hostis.forEach((h, i) => assert.equal(de(linhas[10 + i]), h.replace(/\r\n?/g, '\n'), JSON.stringify(h).slice(0, 60)));
  // 8) o botão do aviso resolve o problema (0 tentar, 1 colar a chave, 2 trocar a chave, 3 o chat, 4 escrever), e só a
  //    pergunta que espera a chave vai de novo sozinha; a que tinha uma chave ou senha no texto some da tela e do guardado
  const vistos = Object.fromEntries(problemas.map((motivo, i) => {
    const p = linhas[10 + hostis.length + i].split(' ');
    return [motivo, { botao: Number(p[0]), espera: p[1] === '1', situacao: Number(p[2]), pergunta: de(p[3]), texto: de(p[6]), falas: p.slice(9).map((f) => de(f.split(':')[1])) }];
  }));
  assert.deepEqual(problemas.map((m) => vistos[m].botao), [1, 2, 3, 3, 4, 0, 0]);
  assert.deepEqual(problemas.filter((m) => vistos[m].espera), ['sem-chave', 'chave-recusada']);
  for (const m of problemas) assert.deepEqual([vistos[m].situacao, vistos[m].texto], [2, Nucleo.TEXTOS[m]], m);
  assert.equal(vistos.falhou.falas.at(-1), 'a pergunta');
  assert.ok(!JSON.stringify(vistos.segredo).includes('a pergunta'));
  assert.equal(vistos.segredo.falas.length, 2, 'a conversa de antes continua');
  assert.deepEqual(vistos.trancada.falas, [], 'trancado, a conversa some');
});
