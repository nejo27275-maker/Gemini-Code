'use strict';
// v0.115.0 — compartilhar e receber, sem navegador: o que o service worker guarda do que chega de outro app (os limites, o
// texto repetido, o aparelho sem espaço), a ponte com o app do Android (o arquivo que não abre, um app antigo, o que não cabe) e
// as contas do lado do Java. O caminho inteiro, num navegador de verdade: tests/compartilharNavegador.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync, spawnSync } = require('node:child_process');

/* global DOMException, EventTarget, Event, CustomEvent, File, atob, btoa */
const PUB = path.join(__dirname, '..', 'src', 'site', 'publico');
const JAVA = path.join(__dirname, '..', 'app', 'android', 'src', 'br', 'geminicode', 'app');
const ler = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const temJava = (() => { try { execFileSync('javac', ['-version'], { stdio: 'ignore' }); execFileSync('java', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

/** O receber-sw.js com um Cache Storage de mentira; `semEspaco`: guardar um arquivo falha, como num aparelho cheio. */
function receptor({ semEspaco = false } = {}) {
  const caixas = new Map();
  const caches = {
    async delete(n) { return caixas.delete(n); },
    async open(n) {
      if (!caixas.has(n)) caixas.set(n, new Map());
      return { async put(k, r) { if (semEspaco) throw new DOMException('cheio', 'QuotaExceededError'); caixas.get(n).set(k, r); } };
    },
  };
  const self = { location: { origin: 'https://site.exemplo' } };
  vm.runInNewContext(ler(PUB, 'receber-sw.js'), { self, caches, Response, URL, Date, JSON, String, encodeURIComponent });
  const R = self.GeminiReceber;
  return {
    R, caixas,
    async chega(campos, arquivos = []) {
      const itens = Object.entries(campos);
      const formData = async () => ({ get: (n) => (Object.hasOwn(campos, n) ? itens.find(([k]) => k === n)[1] : null), getAll: (n) => (n === 'arquivos' ? arquivos : []) });
      const r = await R.responder({ formData });
      const caixa = caixas.get(R.CAIXA);
      const nota = caixa && caixa.get('/recebido/nota');
      return { para: r.headers.get('location'), status: r.status, nota: nota ? await nota.json() : null, guardados: caixa ? [...caixa.keys()].filter((k) => k !== '/recebido/nota') : [], caixa };
    },
  };
}
const arquivo = (nome, tamanho, tipo = 'image/png') => ({ name: nome, size: tamanho, type: tipo, stream: () => new Blob([]).stream(), arrayBuffer: async () => new ArrayBuffer(0) });

test('o que chega de outro app: só o formulário do próprio site, os limites, o texto sem repetir e o aparelho cheio', async () => {
  const { R } = receptor();
  const pedido = (method, url) => R.eh({ method }, new URL(url));
  assert.deepEqual([pedido('POST', 'https://site.exemplo/receber'), pedido('GET', 'https://site.exemplo/receber'), pedido('POST', 'https://site.exemplo/api/conversa'), pedido('POST', 'https://outro.exemplo/receber')], [true, false, false, false]);

  const texto = (campos) => R.textoDe(new Map(Object.entries(campos)));
  assert.equal(texto({ titulo: 'Notícia', texto: 'Veja isto', link: 'https://exemplo.com' }), 'Notícia\nVeja isto\nhttps://exemplo.com');
  assert.equal(texto({ titulo: 'Notícia', texto: 'Notícia: o texto inteiro https://exemplo.com', link: 'https://exemplo.com' }), 'Notícia: o texto inteiro https://exemplo.com', 'nem o título, nem o link que já estão no texto');
  assert.equal(texto({ titulo: '  ', texto: 'só o texto\n' }), 'só o texto');
  assert.equal(texto({}), '');

  // doze fotos: entram dez, e a página fica sabendo das outras; um arquivo vazio nem conta
  const muitas = await receptor().chega({ texto: 'olha' }, [arquivo('vazio.png', 0), ...Array.from({ length: 12 }, (_, i) => arquivo(`foto ${i}.png`, 1000)), 'um campo de texto']);
  assert.deepEqual([muitas.status, muitas.para, muitas.guardados.length], [303, 'https://site.exemplo/chat#recebido', 10]);
  assert.deepEqual([muitas.nota.arquivos, muitas.nota.fora, muitas.nota.texto, muitas.nota.cortado], [10, 2, 'olha', false]);
  assert.equal(decodeURIComponent(muitas.caixa.get('/recebido/0').headers.get('x-nome')), 'foto 0.png');
  assert.equal([...muitas.caixa.keys()].at(-1), '/recebido/nota', 'a nota por último: sem ela, o que está na caixa ficou pela metade');
  // o que passa do tamanho fica de fora, e o que ainda cabe depois dele entra
  const grandes = await receptor().chega({}, [arquivo('filme.mp4', 400 * 1024 * 1024, 'video/mp4'), arquivo('outro.mp4', 200 * 1024 * 1024, 'video/mp4'), arquivo('foto.png', 1000)]);
  assert.deepEqual([grandes.nota.arquivos, grandes.nota.fora], [2, 1]);
  const livro = await receptor().chega({ texto: 'a'.repeat(500001) });
  assert.deepEqual([livro.nota.texto.length, livro.nota.cortado], [500000, true]);
  // nada dentro: o chat abre e não há o que mostrar
  const nada = await receptor().chega({ titulo: ' ' });
  assert.deepEqual([nada.para, nada.nota], ['https://site.exemplo/chat#recebido', null]);
  // o aparelho sem espaço: o chat abre e diz, e não sobra meia caixa
  const cheio = receptor({ semEspaco: true });
  const r = await cheio.chega({ texto: 'olha' }, [arquivo('foto.png', 1000)]);
  assert.deepEqual([r.para, cheio.caixas.size], ['https://site.exemplo/chat#recebido=nao', 0]);
});

test('a caixa tem o mesmo nome em quem guarda, em quem lê, em quem leva para o chat e em quem apaga tudo; e os limites combinam', () => {
  const nome = /const CAIXA = '([a-z-]+)'/.exec(ler(PUB, 'receber-sw.js'))[1];
  for (const p of [[PUB, 'chat.js'], [PUB, 'comum.js'], [PUB, '..', '..', 'web', 'publico', 'web-base.js']]) assert.ok(ler(...p).includes(`'${nome}'`), p.at(-1));
  const doSw = Number(/const MAX_ARQUIVOS = (\d+)/.exec(ler(PUB, 'receber-sw.js'))[1]);
  assert.equal(Number(/const MAX_ANEXOS = (\d+)/.exec(ler(PUB, 'chat.js'))[1]), doSw);
  assert.equal(Number(/static final int MAX_ARQUIVOS = (\d+)/.exec(ler(JAVA, 'Recebido.java'))[1]), doSw);
  const doTexto = Number(/const MAX_TEXTO = (\d+)/.exec(ler(PUB, 'receber-sw.js'))[1]);
  assert.equal(Number(/static final int MAX_TEXTO = (\d+)/.exec(ler(JAVA, 'Recebido.java'))[1]), doTexto);
});

test('v0.116.0: o "Compartilhar" aceita os documentos que o chat lê, os mesmos no site instalado e no app do Android', () => {
  const { COMPARTILHAVEIS } = require('../src/site/publico/documento-nucleo');
  const todos = ['image/*', 'audio/*', 'video/*', ...COMPARTILHAVEIS].sort();
  assert.ok(todos.includes('application/pdf') && todos.includes('text/*'));
  const alvo = JSON.parse(require('../src/webCommands').arquivosDaWeb()['manifest.webmanifest']).share_target;
  assert.deepEqual([...new Set(alvo.params.files.flatMap((f) => f.accept.filter((a) => a.includes('/'))))].sort(), todos);
  // (no Android, "text/*" já diz a página HTML)
  const receber = /android:name="\.Receber"[^]*?<\/activity-alias>/.exec(ler(JAVA, '..', '..', '..', '..', 'AndroidManifest.xml'))[0];
  const filtros = receber.split('<intent-filter>').slice(1).map((f) => [/action\.(\w+)"/.exec(f)[1], [...f.matchAll(/mimeType="([^"]+)"/g)].map((m) => m[1]).sort()]);
  assert.deepEqual(filtros, ['SEND', 'SEND_MULTIPLE'].map((a) => [a, todos.filter((t) => t !== 'text/html')]));
});

/** O app-ponte.js com um Android de mentira: `atender(pedido)` devolve a resposta, ou { erro, codigo }. */
function ponteComApp(atender) {
  const pedidos = [];
  let entregar;
  const janela = { addEventListener: (nome, fn) => { if (nome === 'message') entregar = fn; }, innerWidth: 390, innerHeight: 800 };
  janela.top = janela.self = janela;
  const guarda = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  class HTMLElement extends EventTarget { click() {} }
  class HTMLAnchorElement extends HTMLElement {}
  const URLs = class extends URL {};
  URLs.createObjectURL = () => 'blob:x';
  URLs.revokeObjectURL = () => {};
  const navigator = { userAgent: 'Mozilla/5.0 (Linux; Android 13) GeminiCodeApp/0.115.0' };
  vm.runInNewContext(ler(PUB, 'app-ponte.js'), {
    window: janela, navigator, location: { pathname: '/chat' }, sessionStorage: guarda(), localStorage: guarda(),
    document: { addEventListener() {}, documentElement: { classList: { add() {} } }, querySelector: () => null },
    HTMLElement, HTMLAnchorElement, Element: HTMLElement, EventTarget, Event, CustomEvent, Blob, File, URL: URLs, DOMException,
    atob, btoa, setTimeout, clearTimeout, console, Uint8Array, TypeError,
  });
  const porta = {
    postMessage(t) {
      const m = JSON.parse(t);
      pedidos.push(m);
      if (!m.id) return;
      const r = atender(m) || {};
      queueMicrotask(() => porta.onmessage({ data: JSON.stringify(r.erro ? { id: m.id, ok: false, erro: r.erro, codigo: r.codigo } : { id: m.id, ok: true, ...r }) }));
    },
  };
  entregar({ isTrusted: true, data: 'gemini-code-app', source: null, origin: '', ports: [porta], stopImmediatePropagation() {} });
  return { app: janela.GeminiApp, navigator, pedidos };
}

test('no app do Android: o que chegou vem inteiro, o arquivo que não abre só conta como de fora, e um app antigo não quebra a página', async () => {
  const b64 = (t) => Buffer.from(t).toString('base64');
  const partes = { 0: [{ dados: b64('uma ') }, { dados: b64('foto'), fim: true }], 1: [{ erro: 'não existe mais' }] };
  const { app } = ponteComApp((m) => {
    if (m.acao === 'recebido') return { tem: true, texto: 'olha', fora: 1, cortado: false, daqui: true, arquivos: [{ nome: 'praia.png', tipo: 'image/png' }, { nome: 'sumiu.png', tipo: 'image/png' }] };
    if (m.acao === 'recebido-parte') return partes[m.arquivo].shift();
    return {};
  });
  const r = await app.recebido();
  assert.deepEqual([r.texto, r.fora, r.cortado, r.daqui, r.arquivos.length], ['olha', 2, false, true, 1]);
  assert.deepEqual([r.arquivos[0].name, r.arquivos[0].type, await r.arquivos[0].text()], ['praia.png', 'image/png', 'uma foto']);
  assert.equal(await ponteComApp(() => ({})).app.recebido(), null, 'nada chegou');
  assert.equal(await ponteComApp((m) => (m.acao === 'recebido' ? { erro: 'não conheço', codigo: 'desconhecido' } : {})).app.recebido(), null, 'o app de antes');
  await assert.rejects(ponteComApp((m) => (m.acao === 'recebido' ? { erro: 'o app parou' } : {})).app.recebido(), /o app parou/);
});

test('no app do Android, compartilhar: os arquivos vão em pedaços antes do pedido; o que não cabe nem começa, e o que falha no meio é largado', async () => {
  let n = 0;
  const { navigator, pedidos } = ponteComApp((m) => (m.acao === 'arquivo' ? { arquivo: ++n } : {}));
  const do_ = (acao) => pedidos.filter((p) => p.acao === acao);
  await navigator.share({ title: 'Conversa', text: 'o texto', files: [new File(['a'.repeat(500 * 1024)], 'conversa.txt', { type: 'text/plain;charset=utf-8' })] });
  assert.deepEqual(do_('arquivo').map((p) => [p.nome, p.tipo, p.tamanho]), [['conversa.txt', 'text/plain', 500 * 1024]]);
  assert.equal(do_('arquivo-parte').length, 2);
  assert.equal(do_('arquivo-parte').reduce((t, p) => t + Buffer.from(p.dados, 'base64').length, 0), 500 * 1024);
  assert.deepEqual(do_('compartilhar').map((p) => [p.texto, p.arquivos]), [['Conversa\no texto', [1]]]);
  // o navegador diz antes se dá: nada, mais de dez arquivos, mais de 300 MB
  const de = (quantos, tamanho = 1) => ({ files: Array.from({ length: quantos }, () => Object.defineProperty(new File(['x'], 'x.png', { type: 'image/png' }), 'size', { value: tamanho })) });
  assert.deepEqual([{}, null, { text: 'oi' }, de(10), de(11), de(1, 301 * 1024 * 1024)].map((d) => navigator.canShare(d)), [false, false, true, true, false, false]);
  await assert.rejects(navigator.share({}), /nada para compartilhar/);
  await assert.rejects(navigator.share(de(11)), /grande demais/);
  // a folha não abriu: o arquivo que já tinha passado não fica esquecido no app
  const falha = ponteComApp((m) => (m.acao === 'arquivo' ? { arquivo: 7 } : m.acao === 'compartilhar' ? { erro: 'nenhum app abre isto' } : {}));
  await assert.rejects(falha.navigator.share({ files: [new File(['x'], 'x.bin')] }), /nenhum app abre isto/);
  assert.deepEqual(falha.pedidos.filter((p) => p.acao === 'arquivo-desistir').map((p) => p.arquivo), [7]);
});

test('no Java do app: o título e o texto sem repetir, e só um arquivo que é mesmo de outro app', { skip: temJava ? false : 'sem o JDK (javac e java)' }, () => {
  const fonte = ler(JAVA, 'Recebido.java');
  const metodo = (assinatura) => { const i = fonte.indexOf(assinatura); assert.ok(i > 0, assinatura); return fonte.slice(i, fonte.indexOf('\n    }\n', i) + 7); };
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-recebido-'));
  try {
    fs.writeFileSync(path.join(pasta, 'Prova.java'), `final class Prova {
${metodo('static String juntar(CharSequence titulo, CharSequence corpo)')}
${metodo('static boolean deOutroApp(String esquema, String autoridade, String nosso)')}
    public static void main(String[] a) {
        String n = "br.geminicode.app";
        System.out.print(juntar("Notícia", "https://exemplo.com") + "|" + juntar("Igual", "Igual") + "|" + juntar(null, " só o texto ") + "|" + juntar("Só o título", null) + "|" + juntar(null, null));
        for (String[] c : new String[][] { { "content", "com.android.providers.media.documents" }, { "content", "10@media" }, { "file", "" }, { "content", null }, { "content", "" }, { "content", n },
            { "content", n + ".compartilhados" }, { "content", "10@" + n + ".compartilhados" }, { "content", n + "outro" }, { null, "media" } }) System.out.print("|" + deOutroApp(c[0], c[1], n));
    }
}
`);
    const c = spawnSync('javac', ['--release', '11', '-encoding', 'UTF-8', '-Xlint:all', '-Werror', '-d', pasta, path.join(pasta, 'Prova.java')], { encoding: 'utf8' });
    assert.equal(c.status, 0, c.stderr);
    const r = spawnSync('java', ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-cp', pasta, 'Prova'], { encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'Notícia\nhttps://exemplo.com|Igual|só o texto|Só o título||true|true|false|false|false|false|false|false|true|false');
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});
