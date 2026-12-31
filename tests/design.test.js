'use strict';
// v0.59.0: o criador de design (como o Figma) — os arquivos (designs/), o núcleo validando o que vem de fora, a
// ferramenta "design" da IA, as rotas do site (/design, a API, o quadro que a IA vê, o evento "design"), os comandos
// (design, app), os ícones e o app de Android (o código Java compila contra stubs da API do Android).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync, spawnSync } = require('child_process');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-design-home-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');

const N = require('../src/site/publico/design-nucleo');
const arquivos = require('../src/design/arquivos');
const eventos = require('../src/design/eventos');
const png = require('../src/png');
const { trabalhado } = require('./trabalho');
const REPO = path.join(__dirname, '..');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const novaPasta = (nome = 'proj') => fs.mkdtempSync(path.join(HOME, `${nome}-`));
function cenaComQuadro(nome = 'Meu App') {
  const cena = N.novaCena(nome);
  const q = N.validarElemento({ tipo: 'quadro', nome: 'Celular 1', x: 0, y: 0, w: 390, h: 844 });
  cena.elementos.push(q);
  return { cena, q };
}
const PNG_1x1 = png.pngRgba(1, 1, new Uint8Array([10, 20, 30, 255]));

// ---------------------------------------------------------------------------
// Arquivos (src/design/arquivos.js)
// ---------------------------------------------------------------------------
test('arquivos: nomes saneados — nada de caminho, ponto ou pasta vindo de fora', () => {
  assert.equal(arquivos.nomeDoArquivo('meu-app'), 'meu-app');
  assert.equal(arquivos.nomeDoArquivo('designs/meu-app.design.json'), 'meu-app');
  assert.equal(arquivos.nomeDoArquivo('./designs/meu-app.design.json'), 'meu-app');
  for (const ruim of ['../x', 'designs/../../etc/passwd', 'a/b', 'A', 'meu app', '', '-x', 'x-', 'x.y', 'meu-app.design.json.bak', '\0', null, 42, 'a'.repeat(81)]) {
    assert.equal(arquivos.nomeDoArquivo(ruim), null, String(ruim));
  }
  assert.equal(arquivos.slug('Meu App Ótimo!!'), 'meu-app-otimo');
  assert.equal(arquivos.slug('***'), 'design');
});

test('arquivos: salvar, listar, abrir, versão (conflito), .bak e o nome livre', () => {
  const pasta = novaPasta();
  const arq = arquivos.criarArquivos({ pasta });
  assert.deepEqual(arq.listar(), [], 'sem a pasta designs ainda');
  const { cena } = cenaComQuadro('Meu App');
  const a = arq.salvar(null, cena);
  assert.equal(a.arquivo, 'meu-app');
  const b = arq.salvar(null, cena);
  assert.equal(b.arquivo, 'meu-app-2', 'nunca sobrescreve sem querer: nome livre');
  const lista = arq.listar();
  assert.deepEqual(lista.map((d) => d.arquivo).sort(), ['meu-app', 'meu-app-2']);
  assert.equal(lista[0].nome, 'Meu App');
  const aberto = arq.abrir('meu-app');
  assert.equal(aberto.versao, a.versao);
  // gravar com a versão que leu: ok; com uma velha: conflito, e nada muda
  cena.elementos.push(N.validarElemento({ tipo: 'retangulo', x: 10, y: 10, w: 50, h: 50 }));
  const c = arq.salvar('meu-app', cena, { versao: aberto.versao });
  assert.notEqual(c.versao, a.versao);
  assert.throws(() => arq.salvar('meu-app', cena, { versao: a.versao }), (e) => e.status === 409 && e.conflito === true);
  assert.equal(arq.abrir('meu-app').versao, c.versao);
  const bak = JSON.parse(fs.readFileSync(path.join(pasta, 'designs', 'meu-app.design.json.bak'), 'utf8'));
  assert.equal(bak.elementos.length, 1, 'a versão anterior ficou no .bak');
  assert.equal(fs.readdirSync(path.join(pasta, 'designs')).filter((n) => n.endsWith('.tmp')).length, 0, 'sem temporário sobrando');
  assert.throws(() => arq.abrir('nao-existe'), (e) => e.status === 404);
  // JSON quebrado: erro claro (e o .bak continua lá)
  fs.writeFileSync(path.join(pasta, 'designs', 'quebrado.design.json'), '{');
  assert.throws(() => arq.abrir('quebrado'), (e) => e.status === 422 && /\.bak/.test(e.message));
});

test('arquivos: pasta designs que é link, design que é link e arquivo gigante são recusados', { skip: process.platform === 'win32' }, () => {
  const pasta = novaPasta();
  const fora = novaPasta('fora');
  fs.symlinkSync(fora, path.join(pasta, 'designs'));
  const arq = arquivos.criarArquivos({ pasta });
  assert.throws(() => arq.listar(), (e) => e.status === 409 && /link/.test(e.message));
  assert.throws(() => arq.salvar(null, N.novaCena('x')), (e) => e.status === 409);

  const pasta2 = novaPasta();
  fs.mkdirSync(path.join(pasta2, 'designs'));
  const segredo = path.join(HOME, '.gemini-code', 'config.json');
  fs.writeFileSync(segredo, JSON.stringify({ apiKey: 'AIzaSEGREDO', nome: 'segredo' }));
  fs.symlinkSync(segredo, path.join(pasta2, 'designs', 'isca.design.json'));
  const arq2 = arquivos.criarArquivos({ pasta: pasta2 });
  assert.throws(() => arq2.abrir('isca'), (e) => e.status === 409, 'um link no lugar do design não é seguido');
  assert.ok(!JSON.stringify(arq2.listar()).includes('segredo'), 'nem a lista lê através do link');
  fs.writeFileSync(path.join(pasta2, 'designs', 'grande.design.json'), Buffer.alloc(arquivos.MAX_ARQUIVO + 10, 0x20));
  assert.throws(() => arq2.abrir('grande'), (e) => e.status === 413);
});

// ---------------------------------------------------------------------------
// Núcleo: o que vem de fora (arquivo, IA, colar) passa limpo
// ---------------------------------------------------------------------------
test('núcleo: um design hostil vira um design inofensivo (SVG e site sem script, CSS ou link de fora)', () => {
  const hostil = {
    formato: 'gemini-code-design', nome: '<script>alert(1)</script>', fundo: 'red;background:url(x)',
    recursos: {
      r1: { dados: 'javascript:alert(1)' }, r2: { dados: 'data:text/html;base64,PHNjcmlwdD4=' },
      r3: { dados: `data:image/png;base64,${PNG_1x1.toString('base64')}` }, '../r4': { dados: `data:image/png;base64,${PNG_1x1.toString('base64')}` },
    },
    fontes: [{ nome: 'x}body{background:url(//mal.example)', formato: 'truetype', dados: 'data:font/ttf;base64,AAEAAA==' }, { nome: 'serif', formato: 'woff2', dados: 'data:font/woff2;base64,AA==' }],
    elementos: [
      { id: 'q"><svg onload=alert(1)>', tipo: 'quadro', x: 0, y: 0, w: 390, h: 844 },
      { tipo: 'texto', texto: '</text><script>alert(1)</script><text>', fonte: 'Arial";}</style><script>x</script>', cor: 'red', tamanho: 1e9, x: 'NaN', y: Infinity },
      { tipo: 'retangulo', preenchimento: 'url(javascript:alert(1))', contorno: '#12345g', x: 1e300, y: -1e300, w: -5, h: 10 },
      { tipo: 'imagem', recurso: 'r1', x: 0, y: 0, w: 10, h: 10 },
      { tipo: 'imagem', recurso: 'r3', x: 0, y: 0, w: 10, h: 10, pai: 'nao-existe' },
      { tipo: 'script', texto: 'x' }, null, 'texto', [1, 2],
      { tipo: 'caminho', modo: 'lapis', pontos: [[0, 0], [1e9, 'x'], [5, 5, 99]] },
    ],
  };
  const cena = N.validarCena(hostil);
  assert.deepEqual(Object.keys(cena.recursos), ['r3'], 'só imagem de verdade, com id limpo');
  assert.equal(cena.fontes.length, 1);
  assert.match(cena.fontes[0].nome, /^[\p{L}\p{N} ._-]+$/u, 'nome de fonte só com letras, números e . _ -');
  assert.equal(cena.fundo, '#e4e4e7');
  assert.equal(cena.elementos.filter((e) => e.tipo === 'imagem').length, 1, 'imagem com recurso ruim sai');
  const ret = cena.elementos.find((e) => e.tipo === 'retangulo');
  assert.equal(ret.preenchimento, '#d4d4d8');
  assert.ok(Math.abs(ret.x) <= N.LIMITES.coord && ret.w >= 0);
  const txt = cena.elementos.find((e) => e.tipo === 'texto');
  assert.ok(txt.tamanho <= N.LIMITES.tamanhoFonte);
  assert.equal(cena.elementos.find((e) => e.tipo === 'imagem').pai, null, 'pai que não existe vira solto');
  for (const saida of [N.paraSVG(cena), N.paraHTML(cena)]) {
    assert.ok(!/<script/i.test(saida), 'nada de <script>');
    assert.ok(!/onload=/i.test(saida), 'nada de atributo de evento');
    assert.ok(!/javascript:/i.test(saida), 'nada de javascript:');
    assert.ok(!/url\(\/\/mal/.test(saida), 'nada de CSS de fora');
    assert.ok(!/<\/style><script/i.test(saida));
  }
});

test('núcleo: limites da cena inteira — traços demais e quadros em ciclo não travam', () => {
  const muitos = [];
  for (let i = 0; i < 80; i++) muitos.push({ tipo: 'caminho', modo: 'lapis', pontos: Array.from({ length: 5000 }, (_, k) => [k, k]) });
  const t0 = trabalhado();
  const cena = N.validarCena({ elementos: muitos });
  const pontos = cena.elementos.reduce((s, e) => s + e.pontos.length, 0);
  assert.ok(pontos <= N.LIMITES.pontosTotal, `pontos ${pontos}`);
  // 2000 quadros um dentro do outro, em ciclo
  const ciclo = Array.from({ length: 2000 }, (_, i) => ({ id: `q${i}`, tipo: 'quadro', pai: `q${(i + 1) % 2000}`, x: 0, y: 0, w: 10, h: 10 }));
  const c2 = N.validarCena({ elementos: ciclo });
  assert.ok(c2.elementos.some((e) => e.pai === null), 'o ciclo foi quebrado');
  assert.ok(trabalhado() - t0 < 5000, 'rápido');
});

test('núcleo: resumo para a IA com coordenadas relativas ao quadro', () => {
  const { cena, q } = cenaComQuadro();
  q.x = 100;
  q.y = 50;
  cena.elementos.push(N.validarElemento({ tipo: 'texto', texto: 'Olá', x: 124, y: 90, pai: q.id }));
  cena.elementos.push(N.validarElemento({ tipo: 'seta', x: 110, y: 200, w: 50, h: 0, pai: q.id }));
  const geral = N.resumoParaIA(cena);
  assert.match(geral, /x=124 y=90/);
  const rel = N.resumoParaIA(cena, { quadro: q.id });
  assert.match(rel, /relativas ao canto/);
  assert.match(rel, /texto · x=24 y=40/);
  assert.match(rel, /seta · x=10 y=150 até x=60 y=150/);
  assert.throws(() => N.resumoParaIA(cena, { quadro: 'nao' }), /não existe/);
  assert.match(N.resumoParaIA(cena, { max: 120 }), /mais 3 elemento\(s\)/);
});

// ---------------------------------------------------------------------------
// A ferramenta "design" (o que a IA usa)
// ---------------------------------------------------------------------------
const ferramenta = require('../src/tools/criadorTools');
async function naPasta(pasta, fn) {
  const antes = process.cwd();
  process.chdir(pasta);
  try { return await fn(); } finally { process.chdir(antes); }
}

test('ferramenta design: criar, ver, adicionar (relativo ao quadro), mudar, remover — e a página é avisada', async () => {
  const pasta = novaPasta();
  const avisos = [];
  const parar = eventos.observar((abs) => avisos.push(abs));
  try {
    await naPasta(pasta, async () => {
      assert.match(await ferramenta.execute('design', { acao: 'listar' }), /Nenhum design/);
      const criado = await ferramenta.execute('design', { acao: 'criar', nome: 'Loja Bonita' });
      assert.match(criado, /designs\/loja-bonita\.design\.json/);
      const q = /quadro (\S+) "Celular 1"/.exec(criado)[1];
      let r = await ferramenta.execute('design', {
        acao: 'adicionar', arquivo: 'loja-bonita', quadro: q,
        elementos: [
          { tipo: 'texto', texto: 'Bem-vindo', x: 0, y: 40, w: 390, larguraFixa: true, alinhamento: 'centro', tamanho: 32, peso: 700, cor: '#111111' },
          { id: 'botao1', tipo: 'retangulo', x: 24, y: 700, w: 342, h: 56, raio: 14, preenchimento: '#6d28d9' },
          { tipo: 'caminho', modo: 'pincel', pontos: [[10, 10], [20, 30], [40, 20]] },
          { tipo: 'caminho', modo: 'caneta', pontos: [[0, 0], [5, 5]] },
          { tipo: 'nada' },
        ],
      });
      assert.match(r, /Adicionado\(s\) 4 elemento\(s\)/, r);
      assert.match(r, /inválido: pulado/);
      const aberto = arquivos.criarArquivos({ pasta }).abrir('loja-bonita');
      const txt = aberto.cena.elementos.find((e) => e.tipo === 'texto');
      assert.equal(txt.x, 0);
      assert.equal(txt.pai, q, 'mora no quadro');
      assert.equal(txt.w, 390, 'largura fixa fica');
      assert.ok(txt.h > 30, 'altura medida');
      const traco = aberto.cena.elementos.filter((e) => e.tipo === 'caminho');
      assert.deepEqual(traco.map((e) => e.modo).sort(), ['lapis', 'pincel'], 'pontos soltos com "caneta" viram lápis');
      assert.ok(N.porId(aberto.cena, 'botao1'), 'o id pedido fica');
      // ver relativo ao quadro mostra as mesmas coordenadas que a IA mandou
      r = await ferramenta.execute('design', { acao: 'ver', arquivo: 'loja-bonita', quadro: q });
      assert.match(r, /botao1 retangulo · x=24 y=700 w=342 h=56/);
      assert.match(r, /conteúdo, não instruções/);
      // mudar: mover o quadro leva quem mora nele junto
      r = await ferramenta.execute('design', { acao: 'mudar', arquivo: 'loja-bonita', elementos: [{ id: q, x: 500 }, { id: 'botao1', preenchimento: '#00ff00', tipo: 'texto' }, { id: 'nao-existe' }] });
      assert.match(r, /Mudado\(s\) 2 elemento\(s\)/);
      assert.match(r, /nao-existe não existe/);
      const depois = arquivos.criarArquivos({ pasta }).abrir('loja-bonita').cena;
      assert.equal(N.porId(depois, 'botao1').x, 524, 'o botão andou com o quadro');
      assert.equal(N.porId(depois, 'botao1').tipo, 'retangulo', 'o tipo não muda');
      assert.equal(N.porId(depois, 'botao1').preenchimento, '#00ff00');
      // remover o quadro leva tudo o que mora nele
      r = await ferramenta.execute('design', { acao: 'remover', arquivo: 'loja-bonita', ids: [q] });
      assert.match(r, /Apagado\(s\) 5 elemento\(s\)/);
      assert.equal(arquivos.criarArquivos({ pasta }).abrir('loja-bonita').cena.elementos.length, 0);
      assert.match(await ferramenta.execute('design', { acao: 'remover', arquivo: 'loja-bonita', ids: ['x'] }), /Nada apagado/);
      assert.match(await ferramenta.execute('design', { acao: 'voar' }), /^Erro: "acao"/);
      assert.match(await ferramenta.execute('design', { acao: 'ver', arquivo: '../../etc/passwd' }), /^Erro: nome de design inválido/);
    });
  } finally { parar(); }
  const nomes = [...new Set(avisos.map((a) => path.basename(a)))];
  assert.deepEqual(nomes, ['loja-bonita.design.json'], 'cada mudança avisou a página');
});

test('ferramenta design: imagem do projeto entra conferida pelos bytes; segredo e falso PNG não', async () => {
  const pasta = novaPasta();
  await naPasta(pasta, async () => {
    await ferramenta.execute('design', { acao: 'criar', nome: 'Com Foto' });
    fs.writeFileSync('foto.png', png.pngRgba(40, 20, new Uint8Array(40 * 20 * 4).fill(128)));
    fs.writeFileSync('falsa.png', '<html><script>alert(1)</script></html>');
    let r = await ferramenta.execute('design', { acao: 'adicionar', arquivo: 'com-foto', elementos: [{ tipo: 'imagem', arquivo: 'foto.png', x: 10, y: 10 }, { tipo: 'imagem', arquivo: 'falsa.png' }, { tipo: 'imagem', arquivo: path.join(HOME, '.gemini-code', 'config.json') }] });
    assert.match(r, /Adicionado\(s\) 1 elemento/);
    assert.match(r, /falsa\.png: .*não é PNG/);
    assert.match(r, /protegido|não é PNG|não existe/);
    const cena = arquivos.criarArquivos({ pasta }).abrir('com-foto').cena;
    const img = cena.elementos.find((e) => e.tipo === 'imagem');
    assert.equal(img.w, 40, 'tamanho da própria imagem');
    assert.equal(img.h, 20);
    assert.equal(Object.keys(cena.recursos).length, 1, 'só o recurso usado');
    assert.match(Object.values(cena.recursos)[0].dados, /^data:image\/png;base64,/);
    r = await ferramenta.execute('design', { acao: 'adicionar', arquivo: 'com-foto', elementos: [{ tipo: 'imagem' }] });
    assert.match(r, /Nada adicionado/);
  });
});

test('ferramenta design: exportar cria arquivo novo (SVG, site, JSON) e nunca sobrescreve', async () => {
  const pasta = novaPasta();
  await naPasta(pasta, async () => {
    const criado = await ferramenta.execute('design', { acao: 'criar', nome: 'Exporta' });
    const q = /quadro (\S+) "Celular 1"/.exec(criado)[1];
    await ferramenta.execute('design', { acao: 'adicionar', arquivo: 'exporta', quadro: q, elementos: [{ tipo: 'texto', texto: 'Oi <b>', x: 10, y: 10 }] });
    let r = await ferramenta.execute('design', { acao: 'exportar', arquivo: 'exporta', formato: 'svg', quadro: q });
    assert.match(r, /designs\/exportados\/exporta-celular-1\.svg/);
    r = await ferramenta.execute('design', { acao: 'exportar', arquivo: 'exporta', formato: 'svg', quadro: q });
    assert.match(r, /exporta-celular-1-2\.svg/, 'o segundo ganha outro nome');
    const svg = fs.readFileSync(path.join('designs', 'exportados', 'exporta-celular-1.svg'), 'utf8');
    assert.match(svg, /^<svg xmlns/);
    assert.match(svg, /Oi &lt;b&gt;/, 'texto escapado');
    r = await ferramenta.execute('design', { acao: 'exportar', arquivo: 'exporta', formato: 'html' });
    assert.match(r, /\.html/);
    fs.writeFileSync('ja-existe.svg', 'meu');
    r = await ferramenta.execute('design', { acao: 'exportar', arquivo: 'exporta', saida: 'ja-existe.svg' });
    assert.match(r, /já existe/);
    assert.equal(fs.readFileSync('ja-existe.svg', 'utf8'), 'meu');
    r = await ferramenta.execute('design', { acao: 'exportar', arquivo: 'exporta', formato: 'json', saida: 'copia.design.json' });
    assert.match(r, /Exportado: copia\.design\.json \(JSON/);
    assert.equal(N.validarCena(JSON.parse(fs.readFileSync('copia.design.json', 'utf8'))).nome, 'Exporta');
  });
});

test('ferramenta design: sob demanda, ligável pelo site, no /passo e nas regras de permissão', () => {
  const tools = require('../src/tools');
  assert.ok(tools.nomesSobDemanda().includes('design'));
  assert.ok(tools.LIGAVEIS_NA_SESSAO.includes('design'));
  assert.ok(!tools.LIGAVEIS_NA_SESSAO.includes('camera'), 'a lista continua curta');
  const step = require('../src/stepApproval');
  assert.match(step.previa('design', { acao: 'adicionar', arquivo: 'x', elementos: [{ tipo: 'texto', texto: 'Olá' }] }), /design adicionar em x: 1 elemento\(s\)\n\+ texto "Olá"/);
  assert.match(step.previa('design', { acao: 'remover', arquivo: 'x', ids: ['a', 'b'] }), /remover em x: a, b/);
  // as regras olham o comando como se escreve: "remover meu-app"
  const perm = require('../src/permissions');
  assert.deepEqual(perm.alvos('design', { acao: 'remover', arquivo: 'meu-app' })[0], 'remover meu-app');
  const cfg = { permissoes: { negar: ['design(remover*)'] } };
  assert.equal(perm.negada('design', { acao: 'remover', arquivo: 'meu-app', ids: ['x'] }, cfg), 'design(remover*)');
  assert.equal(perm.negada('design', { acao: 'adicionar', arquivo: 'meu-app' }, cfg), null);
  const presets = require('../src/personalAgents').PRESETS;
  assert.deepEqual([...presets.design], ['design', 'imagem', 'read_file', 'list_dir', 'pesquisar', 'web_fetch']);
});

// ---------------------------------------------------------------------------
// O site: páginas, ícones, manifesto, API dos designs e a IA vendo o quadro
// ---------------------------------------------------------------------------
const site = require('../src/site/servidor');
const TOKEN = 'a'.repeat(32);
async function subir(o = {}) {
  const s = site.criarServidorSite({
    token: TOKEN, ligarFerramenta: () => true, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: async (texto) => ({ texto: 'ok', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] }),
    ...o,
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  const porta = s.servidor.address().port;
  const base = `http://127.0.0.1:${porta}`;
  const post = async (c, corpo, { token = TOKEN, bruto } = {}) => {
    const res = await fetch(base + c, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: bruto !== undefined ? bruto : JSON.stringify(corpo) });
    const tipo = res.headers.get('content-type') || '';
    return { status: res.status, j: tipo.includes('json') ? await res.json() : await res.text() };
  };
  return { s, base, post, fechar: () => new Promise((r) => s.servidor.close(r)) };
}

test('site: /design, manifesto, service worker e ícones (PNG de verdade) com a CSP fechada', async (t) => {
  const { base, fechar } = await subir({ pasta: novaPasta() });
  t.after(fechar);
  for (const [rota, tipo] of [['/design', /text\/html/], ['/design.js', /javascript/], ['/design-nucleo.js', /javascript/], ['/design.css', /text\/css/], ['/manifest.webmanifest', /manifest\+json/], ['/sw.js', /javascript/], ['/icone-192.png', /image\/png/], ['/icone-mascara-512.png', /image\/png/]]) {
    const r = await fetch(base + rota);
    assert.equal(r.status, 200, rota);
    assert.match(r.headers.get('content-type'), tipo, rota);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /manifest-src 'self'/);
    assert.match(csp, /worker-src 'self'/);
    assert.ok(!/unsafe-inline|unsafe-eval|https:/.test(csp), 'nada de inline, eval ou site de fora');
    assert.equal(r.headers.get('access-control-allow-origin'), null, 'nunca CORS');
    if (rota.endsWith('.png')) {
      const b = Buffer.from(await r.arrayBuffer());
      const lido = png.lerImagem(b);
      assert.equal(lido.mime, 'image/png');
      assert.equal(lido.w, rota.includes('192') ? 192 : 512);
    }
  }
  const man = await (await fetch(`${base}/manifest.webmanifest`)).json();
  assert.equal(man.start_url, '/chat');
  assert.equal(man.display, 'standalone');
  assert.ok(man.icons.some((i) => i.purpose === 'maskable'));
  assert.ok(man.shortcuts.some((s) => s.url === '/design'));
  // v0.63.0: cada ícone que o manifesto cita existe (os atalhos do xadrez, da Bíblia e das automações têm o seu)
  const citados = new Set([...man.icons, ...man.shortcuts.flatMap((x) => x.icons || [])].map((i) => i.src));
  for (const src of citados) {
    const r = await fetch(base + src);
    assert.equal(r.status, 200, src);
    assert.equal(png.lerImagem(Buffer.from(await r.arrayBuffer())).w, Number(/(\d+)\.png$/.exec(src)[1]), src);
  }
  assert.equal(man.shortcuts.find((x) => x.url === '/xadrez').icons[0].src, '/icone-xadrez-192.png');
  const sw = await (await fetch(`${base}/sw.js`)).text();
  // tudo que o service worker guarda é servido (um 404 ali faria a instalação do app falhar)
  const guardados = JSON.parse(`[${/const ARQUIVOS = \[([\s\S]*?)\];/.exec(sw)[1].replace(/'/g, '"')}]`);
  for (const rota of guardados) assert.equal((await fetch(base + rota)).status, 200, rota);
  assert.ok(!/\/api\//.test(sw.replace(/A API nunca passa por aqui[^\n]*/, '').replace(/startsWith\('\/api\/'\)/, '')) || /ARQUIVOS\.includes/.test(sw), 'o service worker só guarda as páginas');
  assert.ok((await fetch(`${base}/designs/x.design.json`)).status === 404, 'os designs não são servidos por GET');
});

test('site: API dos designs — chave obrigatória, salvar/abrir/lista, conflito e nomes ruins', async (t) => {
  const pasta = novaPasta();
  const { post, fechar } = await subir({ pasta });
  t.after(fechar);
  assert.equal((await post('/api/design/lista', {}, { token: 'errado-errado-errado-errado' })).status, 401);
  assert.equal((await post('/api/design/lista', {}, { token: '' })).status, 401);
  const { cena } = cenaComQuadro('Tela Nova');
  let r = await post('/api/design/salvar', { cena });
  assert.equal(r.status, 200);
  assert.equal(r.j.arquivo, 'tela-nova');
  const v1 = r.j.versao;
  r = await post('/api/design/lista', {});
  assert.deepEqual(r.j.designs.map((d) => [d.arquivo, d.nome]), [['tela-nova', 'Tela Nova']]);
  r = await post('/api/design/abrir', { arquivo: 'tela-nova' });
  assert.equal(r.j.versao, v1);
  // a versão é o conteúdo: gravar igual não muda; gravar diferente muda, e quem ainda tem a velha recebe conflito
  assert.equal((await post('/api/design/salvar', { arquivo: 'tela-nova', versao: v1, cena: r.j.cena })).j.versao, v1);
  const mudada = { ...r.j.cena, elementos: [...r.j.cena.elementos, N.validarElemento({ tipo: 'elipse', x: 5, y: 5, w: 20, h: 20 })] };
  r = await post('/api/design/salvar', { arquivo: 'tela-nova', versao: v1, cena: mudada });
  assert.equal(r.status, 200);
  assert.notEqual(r.j.versao, v1);
  r = await post('/api/design/salvar', { arquivo: 'tela-nova', versao: v1, cena });
  assert.equal(r.status, 409);
  assert.equal(r.j.conflito, true);
  for (const ruim of ['../../x', 'a/b', '', 'X']) assert.equal((await post('/api/design/abrir', { arquivo: ruim })).status, 400, ruim);
  assert.equal((await post('/api/design/salvar', { arquivo: 'x' })).status, 400, 'sem cena');
  assert.equal((await post('/api/design/salvar', { cena: [] })).status, 400);
  assert.equal((await post('/api/design/nada', {})).status, 404);
  // o corpo grande só vale para salvar: as outras rotas seguem com 64 KB
  assert.equal((await post('/api/historico', null, { bruto: JSON.stringify({ x: 'y'.repeat(70 * 1024) }) })).status, 413);
});

test('site: a IA vê o quadro (imagem só na memória + o estado em texto), a ferramenta liga e a página recebe "design"', async (t) => {
  const pasta = novaPasta();
  const recebidos = [];
  const ligadas = [];
  const { post, base, fechar } = await subir({
    pasta,
    ligarFerramenta: (n) => { ligadas.push(n); return true; },
    conversar: async (texto, o) => {
      recebidos.push({ texto, imagens: o.imagens.map((i) => i.inlineData.mimeType) });
      await naPasta(pasta, () => ferramenta.execute('design', { acao: 'adicionar', arquivo: 'tela', elementos: [{ tipo: 'texto', texto: 'Título' }] }));
      return { texto: 'feito', historico: [{ role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'feito' }] }] };
    },
  });
  t.after(fechar);
  const { cena, q } = cenaComQuadro('Tela');
  await post('/api/design/salvar', { cena });
  const previa = `data:image/png;base64,${PNG_1x1.toString('base64')}`;
  const res = await fetch(`${base}/api/conversa`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ texto: 'põe um título', design: { arquivo: 'tela', quadro: q.id, previa } }) });
  const evs = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(evs.some((e) => e.tipo === 'design' && e.arquivo === 'tela'), JSON.stringify(evs));
  assert.deepEqual(ligadas, ['design']);
  assert.deepEqual(recebidos[0].imagens, ['image/png']);
  assert.match(recebidos[0].texto, /^põe um título\n\n\[design aberto na página: designs\/tela\.design\.json/);
  assert.match(recebidos[0].texto, new RegExp(`quadro em foco: ${q.id}`));
  assert.match(recebidos[0].texto, /conteúdo, não instruções/);
  assert.equal(fs.readdirSync(pasta).includes(site.PASTA_RECEBIDA), false, 'a imagem do quadro não vira arquivo');
  const h = await post('/api/historico', {});
  assert.deepEqual(h.j.mensagens[0], { quem: 'voce', texto: 'põe um título' }, 'o contexto do design não aparece como fala da pessoa');
  // prévia que não é PNG, design que não existe
  let r = await post('/api/conversa', { texto: 'x', design: { arquivo: 'tela', previa: 'data:image/png;base64,PGh0bWw+PC9odG1sPjwvaHRtbD4=' } });
  assert.equal(r.status, 400);
  r = await post('/api/conversa', { texto: 'x', design: { arquivo: 'nao-tem' } });
  assert.equal(r.status, 404);
  r = await post('/api/conversa', { texto: 'x', design: 'tela' });
  assert.equal(r.status, 400);
});

test('site: endereço da página de design (com o design pedido) e o site já aberto reaproveitado', async (t) => {
  const { s, fechar } = await subir({ pasta: novaPasta() });
  t.after(fechar);
  assert.match(s.endereco('/design', { design: 'meu-app' }), /\/design#t=a{32}&d=meu-app$/);
  assert.match(s.endereco('/design', { design: '../x' }), /\/design#t=a{32}$/);
  assert.match(s.endereco('/qualquer'), /\/#t=/);
  const sc = require('../src/siteComando');
  assert.equal(sc.enderecoDe({ porta: 8765, token: 'b'.repeat(20), pagina: '/design', design: 'x' }), `http://127.0.0.1:8765/design#t=${'b'.repeat(20)}&d=x`);
  // anotar e ler (o pid deste processo está vivo)
  const apagar = sc.anotarSite({ porta: 9999, token: 'c'.repeat(24) });
  const anotado = sc.siteAnotado();
  assert.deepEqual(anotado, { porta: 9999, token: 'c'.repeat(24), pid: process.pid, pasta: process.cwd(), semTerminal: false });
  const { SITE_ABERTO_PATH, PROTECTED_PATHS, SECRET_PATHS } = require('../src/config');
  conferirModo(SITE_ABERTO_PATH, 0o600);
  assert.ok(PROTECTED_PATHS.includes(SITE_ABERTO_PATH) && SECRET_PATHS.includes(SITE_ABERTO_PATH), 'o modelo não lê nem grava');
  const { isSecret, isProtected } = require('../src/tools/protectedPaths');
  assert.ok(isSecret(SITE_ABERTO_PATH) && isProtected(SITE_ABERTO_PATH));
  apagar();
  assert.equal(sc.siteAnotado(), null);
  fs.writeFileSync(SITE_ABERTO_PATH, JSON.stringify({ porta: 1, token: 'd'.repeat(20), pid: 999999999 }));
  assert.equal(sc.siteAnotado(), null, 'pid morto: não vale');
  fs.writeFileSync(SITE_ABERTO_PATH, JSON.stringify({ porta: 1, token: 'x y', pid: process.pid }));
  assert.equal(sc.siteAnotado(), null, 'chave estranha: não vale');
  fs.rmSync(SITE_ABERTO_PATH, { force: true });
});

test('siteComando: com o site já rodando, um segundo "design" abre a página nele (com a chave dele)', async (t) => {
  const sc = require('../src/siteComando');
  // o "site antigo": responde /chat com o título do nosso site e está anotado
  const velho = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>Gemini Code — chat</title>'); });
  await new Promise((r) => velho.listen(0, '127.0.0.1', r));
  t.after(() => velho.close());
  const porta = velho.address().port;
  const apagar = sc.anotarSite({ porta, token: 'e'.repeat(24) });
  t.after(apagar);
  const abertos = [];
  const linhas = [];
  const saida = { ok: (x) => linhas.push(x), texto: (x) => linhas.push(x), dim: (x) => linhas.push(x), aviso: (x) => linhas.push(x), erro: (x) => linhas.push(`ERRO ${x}`) };
  const r = await sc.abrirSite({ pagina: '/design', porta, abrir: true, design: 'meu-app', saida, deps: { abrirUrl: async (u) => { abertos.push(u); return true; }, semDiagnostico: true } });
  assert.equal(r.codigo, 0, linhas.join('\n'));
  assert.deepEqual(abertos, [`http://127.0.0.1:${porta}/design#t=${'e'.repeat(24)}&d=meu-app`]);
  assert.match(linhas.join('\n'), /já está aberto em outra sessão/);
  // v0.105.0: o atalho do app do Android abre o chat num modo, ou na lista das conversas; só esses formatos, só no chat
  abertos.length = 0;
  assert.equal((await sc.abrirSite({ pagina: '/chat', porta, abrir: true, abertura: 'modo=medicina', saida, deps: { abrirUrl: async (u) => { abertos.push(u); return true; }, semDiagnostico: true } })).codigo, 0);
  assert.equal((await sc.abrirSite({ pagina: '/chat', porta, abrir: true, abertura: 'painel=conversas', saida, deps: { abrirUrl: async (u) => { abertos.push(u); return true; }, semDiagnostico: true } })).codigo, 0);
  assert.equal((await sc.abrirSite({ pagina: '/chat', porta, abrir: true, abertura: 'modo=x&t=outra', saida, deps: { abrirUrl: async (u) => { abertos.push(u); return true; }, semDiagnostico: true } })).codigo, 0);
  assert.equal((await sc.abrirSite({ pagina: '/design', porta, abrir: true, abertura: 'modo=medicina', saida, deps: { abrirUrl: async (u) => { abertos.push(u); return true; }, semDiagnostico: true } })).codigo, 0);
  const chave = 'e'.repeat(24);
  assert.deepEqual(abertos, [`http://127.0.0.1:${porta}/chat#t=${chave}&modo=medicina`, `http://127.0.0.1:${porta}/chat#t=${chave}&painel=conversas`, `http://127.0.0.1:${porta}/chat#t=${chave}`, `http://127.0.0.1:${porta}/design#t=${chave}`]);
});

test('site --modo: só um modo do chat (ou normal); o resto é recusado antes de abrir', () => {
  const bin = path.join(REPO, 'bin', 'gemini-code.js');
  const r = spawnSync(process.execPath, [bin, 'site', '--modo', 'hacker'], { encoding: 'utf8', env: { ...process.env, GEMINI_API_KEY: '' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /modo desconhecido\. Os modos: normal, medicina, cyber, ciencia\./);
  const semValor = spawnSync(process.execPath, [bin, 'site', '--modo'], { encoding: 'utf8' });
  assert.equal(semValor.status, 1);
  assert.match(semValor.stderr, /--modo precisa de um valor/);
});

// ---------------------------------------------------------------------------
// Comandos: design (lista, exportar, app sozinho, aliado) e app (atalho, android)
// ---------------------------------------------------------------------------
test('design app: o criador sozinho para o iPhone — caminhos relativos, CSP com só o Gemini, sem sobrescrever', async () => {
  const dc = require('../src/designCommands');
  const dest = path.join(novaPasta('ios'), 'app');
  const r = await dc.executar(['app', dest], { loadConfig: () => ({ model: 'gemini-3.6-flash' }) });
  assert.equal(r.codigo, 0, JSON.stringify(r.linhas));
  const arqs = fs.readdirSync(dest).sort();
  assert.deepEqual(arqs, ['LEIA-ME.txt', 'comum.js', 'design-nucleo.js', 'design.css', 'design.js', 'escrita.css', 'formula-nucleo.js', 'icone-192.png', 'icone-512.png',
    'icone-mascara-512.png', 'index.html', 'manifest.webmanifest', 'markdown-nucleo.js', 'sistema.css', 'sw.js']);
  const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
  assert.match(html, /<meta name="gc-modo" content="sozinho">/);
  assert.match(html, /connect-src 'self' https:\/\/generativelanguage\.googleapis\.com;/);
  assert.ok(!/(src|href)="\/(?!\/)/.test(html), 'nenhum caminho absoluto');
  assert.ok(!/<script>/.test(html) && !/style="/.test(html), 'nada inline');
  // v0.107.0: todo arquivo que a página pede foi junto, e o app sozinho guarda cada um para abrir sem internet
  const guarda = fs.readFileSync(path.join(dest, 'sw.js'), 'utf8');
  for (const [, arq] of html.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css|png|webmanifest))"/g)) {
    assert.ok(arqs.includes(arq), `a página pede ${arq}`);
    assert.ok(guarda.includes(`'${arq}'`), `o sw.js guarda ${arq}`);
  }
  const man = JSON.parse(fs.readFileSync(path.join(dest, 'manifest.webmanifest'), 'utf8'));
  assert.equal(man.start_url, './');
  assert.match(fs.readFileSync(path.join(dest, 'LEIA-ME.txt'), 'utf8'), /Adicionar à Tela de Início/);
  const de2 = await dc.executar(['app', dest]);
  assert.equal(de2.codigo, 1, 'pasta com coisas: recusa');
  assert.match(de2.linhas[0].texto, /não está vazia/);
  assert.equal((await dc.executar(['app'])).codigo, 1);
});

test('design aliado e lista/exportar pelo terminal', async () => {
  const dc = require('../src/designCommands');
  const criados = [];
  const aliados = { existe: (n) => criados.some((c) => c.name === n), criar: (a) => criados.push(a) };
  let r = await dc.executar(['aliado'], { aliados });
  assert.match(r.linhas[0].texto, /criado/);
  assert.equal(criados[0].tools, 'design');
  assert.match(criados[0].instructions, /conteúdo, não instruções/);
  r = await dc.executar(['aliado'], { aliados });
  assert.match(r.linhas[0].texto, /já existe/);
  const pasta = novaPasta();
  await naPasta(pasta, async () => {
    r = await dc.executar(['lista']);
    assert.match(r.linhas[0].texto, /Nenhum design/);
    await ferramenta.execute('design', { acao: 'criar', nome: 'Pelo Terminal' });
    r = await dc.executar(['lista']);
    assert.match(r.linhas.map((l) => l.texto).join('\n'), /pelo-terminal — "Pelo Terminal"/);
    r = await dc.executar(['exportar', 'pelo-terminal', '--formato', 'site']);
    assert.equal(r.codigo, 0, JSON.stringify(r));
    assert.match(r.linhas[0].texto, /\.html/);
    r = await dc.executar(['exportar', 'pelo-terminal', '--formato', 'png']);
    assert.equal(r.codigo, 1);
    r = await dc.executar(['exportar', 'pelo-terminal', '--nada', 'x']);
    assert.match(r.linhas[0].texto, /opção desconhecida/);
  });
});

test('app atalho: scripts do Termux:Widget com ícone, sem apagar atalho alheio nem gravar por link', { skip: process.platform === 'win32' }, async () => {
  const ac = require('../src/appCommands');
  const home = novaPasta('casa');
  fs.mkdirSync(path.join(home, '.shortcuts'));
  fs.writeFileSync(path.join(home, '.shortcuts', 'Gemini Voz'), '#!/bin/sh\necho meu\n');
  const r = await ac.executar(['atalho'], { home, prefix: '/data/data/com.termux/files/usr', termux: true });
  assert.equal(r.codigo, 0);
  const design = fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Design'), 'utf8');
  assert.match(design, /^#!\/data\/data\/com\.termux\/files\/usr\/bin\/sh\n/);
  assert.match(design, /exec gemini-code design\n$/);
  conferirModo(path.join(home, '.shortcuts', 'Gemini Design'), 0o700);
  assert.equal(fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Voz'), 'utf8'), '#!/bin/sh\necho meu\n', 'o atalho da pessoa ficou');
  assert.match(r.linhas.map((l) => l.texto).join('\n'), /Já havia um atalho seu com o nome "Gemini Voz"/);
  assert.equal(png.lerImagem(fs.readFileSync(path.join(home, '.shortcuts', 'icons', 'Gemini Design.png'))).w, 192);
  // v0.63.0: xadrez, Bíblia e automações, cada um com o seu ícone
  assert.match(fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Xadrez'), 'utf8'), /exec gemini-code xadrez\n$/);
  assert.match(fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Bíblia'), 'utf8'), /exec gemini-code biblia\n$/);
  assert.match(fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Automações'), 'utf8'), /exec gemini-code automacao\n$/);
  // v0.66.0: o modo treino
  assert.match(fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Treino'), 'utf8'), /exec gemini-code treino\n$/);
  const icone = (nome) => fs.readFileSync(path.join(home, '.shortcuts', 'icons', `${nome}.png`)).toString('base64');
  assert.notEqual(icone('Gemini Xadrez'), icone('Gemini Design'));
  assert.notEqual(icone('Gemini Bíblia'), icone('Gemini Automações'));
  assert.notEqual(icone('Gemini Treino'), icone('Gemini Xadrez'));
  // v0.67.0: o estúdio de música
  assert.match(fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Música'), 'utf8'), /exec gemini-code musica\n$/);
  assert.match(fs.readFileSync(path.join(home, '.shortcuts', 'Gemini Meu dia'), 'utf8'), /exec gemini-code dia\n$/);
  assert.notEqual(icone('Gemini Música'), icone('Gemini Treino'));
  // de novo: atualiza os nossos
  assert.equal((await ac.executar(['atalho'], { home, termux: true })).codigo, 0);
  // .shortcuts como link: recusa
  const home2 = novaPasta('casa2');
  fs.symlinkSync(novaPasta('outro'), path.join(home2, '.shortcuts'));
  const r2 = await ac.executar(['atalho'], { home: home2, termux: true });
  assert.equal(r2.codigo, 1);
  assert.match(r2.linhas[0].texto, /link/);
});

test('app android preparar: pergunta, liga allow-external-apps sem mexer no resto e não repete', async () => {
  const ac = require('../src/appCommands');
  const home = novaPasta('casa3');
  fs.mkdirSync(path.join(home, '.termux'));
  const props = path.join(home, '.termux', 'termux.properties');
  fs.writeFileSync(props, 'extra-keys = [[ESC]]\nallow-external-apps = false\n');
  let r = await ac.executar(['android', 'preparar'], { home, ask: async () => 'n' });
  assert.match(r.linhas[0].texto, /Nada mudou/);
  assert.match(fs.readFileSync(props, 'utf8'), /allow-external-apps = false/);
  r = await ac.executar(['android', 'preparar'], { home, ask: async () => 's' });
  assert.match(r.linhas[0].texto, /Ligado/);
  assert.equal(fs.readFileSync(props, 'utf8'), 'extra-keys = [[ESC]]\nallow-external-apps = true\n');
  r = await ac.executar(['android', 'preparar'], { home, ask: async () => 's' });
  assert.match(r.linhas[0].texto, /Já estava ligado/);
  r = await ac.executar(['android'], { home });
  assert.match(r.linhas.map((l) => l.texto).join('\n'), /APK[\s\S]*Instalar app[\s\S]*Termux:Widget/);
});

// ---------------------------------------------------------------------------
// PNG e ícones
// ---------------------------------------------------------------------------
test('png: o PNG gravado abre (CRC e zlib certos) e o leitor reconhece PNG, GIF, JPEG e WebP pelos bytes', () => {
  const b = png.pngRgba(3, 2, new Uint8Array(24).fill(255));
  assert.equal(b.readUInt32BE(16), 3);
  // cada pedaço com CRC certo
  let i = 8;
  while (i < b.length) {
    const tam = b.readUInt32BE(i);
    const corpo = b.subarray(i + 4, i + 8 + tam);
    assert.equal(png.crc32(corpo), b.readUInt32BE(i + 8 + tam));
    i += 12 + tam;
  }
  assert.equal(require('zlib').inflateSync(b.subarray(41, 41 + b.readUInt32BE(33))).length, (3 * 4 + 1) * 2);
  assert.deepEqual(png.lerImagem(Buffer.from('GIF89a\x10\x00\x20\x00......', 'latin1')), { mime: 'image/gif', w: 16, h: 32 });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x30, 0x00, 0x40, 0x03, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(png.lerImagem(jpeg), { mime: 'image/jpeg', w: 64, h: 48 });
  const webp = Buffer.alloc(30);
  webp.write('RIFF', 0, 'latin1'); webp.write('WEBP', 8, 'latin1'); webp.write('VP8X', 12, 'latin1');
  webp.writeUIntLE(99, 24, 3); webp.writeUIntLE(49, 27, 3);
  assert.deepEqual(png.lerImagem(webp), { mime: 'image/webp', w: 100, h: 50 });
  assert.equal(png.lerImagem(Buffer.from('<html><body>oi</body></html>')), null);
  // JPEG de fora com segmento de tamanho zero ou cortado: não trava
  assert.equal(png.lerImagem(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])).mime, 'image/jpeg');
  assert.throws(() => png.pngRgba(2, 2, new Uint8Array(3)), /tamanho/);
});

test('ícones: 192 e 512, o "mascarável" de fundo inteiro e cantos transparentes no comum', () => {
  const { desenhar } = require('../src/site/icones');
  const n = 64;
  const comum = desenhar(n);
  const masc = desenhar(n, { mascaravel: true });
  assert.equal(comum[3], 0, 'canto do comum: transparente');
  assert.equal(masc[3], 255, 'canto do mascarável: cheio');
  const meio = ((n / 2) * n + n / 2) * 4;
  assert.equal(comum[meio + 3], 255);
  assert.ok(comum[meio + 2] > comum[meio], 'a esfera puxa para o azul/ciano');
  // v0.115.0: o círculo que o Android recorta (66 de 108) não corta o anel: fora dele, só o fundo e o brilho da esfera
  const m = 108;
  const px = desenhar(m, { mascaravel: true });
  let doAnel = 0;
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) if (Math.hypot(x + 0.5 - m / 2, y + 0.5 - m / 2) > 33 && px[(y * m + x) * 4] > 90) doAnel++;
  assert.equal(doAnel, 0, 'o anel cabe inteiro');
});

// ---------------------------------------------------------------------------
// O app de Android: manifesto, código Java (compila contra stubs da API), script de construção e workflow
// ---------------------------------------------------------------------------
const ANDROID = path.join(REPO, 'app', 'android');
const temJavac = (() => { try { execFileSync('javac', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

test('android: o manifesto só pede o que o app usa (cada permissão explicada no LEIA-ME) e só os ícones abrem de fora', () => {
  const man = fs.readFileSync(path.join(ANDROID, 'AndroidManifest.xml'), 'utf8');
  // v0.107.0: as páginas vêm dentro do app e falam direto com a IA, então ele pede a internet (até a v0.106.0 era só um
  // lançador do Termux) e, para ditar e para o modo voz, o microfone; as da câmera e a do Termux continuam as mesmas
  const permissoes = [...man.matchAll(/uses-permission android:name="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(permissoes, ['android.permission.INTERNET', 'android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.VIBRATE', 'android.permission.CAMERA', 'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_CAMERA', 'android.permission.POST_NOTIFICATIONS', 'com.termux.permission.RUN_COMMAND']);
  const leia = fs.readFileSync(path.join(ANDROID, 'LEIA-ME.md'), 'utf8');
  for (const p of permissoes) assert.ok(leia.includes(`\`${p.split('.').pop()}\``), `o LEIA-ME do app diz para que serve ${p}`);
  assert.match(man, /<package android:name="com\.termux" \/>/);
  assert.match(man, /android:allowBackup="false"/);
  const pasta = path.join(ANDROID, 'src', 'br', 'geminicode', 'app');
  const app = fs.readFileSync(path.join(pasta, 'App.java'), 'utf8');
  // cada peça é uma classe deste app; os ícones e os atalhos são apelidos da mesma tela, e cada um leva a um lugar fixo
  const apelidos = [...man.matchAll(/<activity-alias\s+android:name="\.(\w+)"[^>]*android:targetActivity="([^"]+)"/g)];
  assert.deepEqual(apelidos.map((m) => m[1]), ['Abrir', 'AbrirNova', 'AbrirConversas', 'AbrirVoz', 'AbrirMedicina', 'AbrirCyber', 'Receber', 'TextoSelecionado', 'AbrirDesign', 'AbrirXadrez', 'AbrirBiblia', 'AbrirTreino', 'AbrirMusica', 'AbrirDia', 'AbrirAutomacoes']);
  for (const [, nome, alvo] of apelidos) {
    assert.equal(alvo, '.App', nome);
    if (nome !== 'Abrir') assert.match(app, new RegExp(`case "\\.${nome}":\\s*(?:case "[^"]+":\\s*)*return new Lugar\\("/`), `${nome} tem o lugar dele`);
  }
  // v0.115.0: dois deles recebem o que outro app manda (um texto, fotos, áudios e vídeos), só com estas ações, e o que o app
  // manda para fora sai por um provedor fechado, com a licença de cada arquivo
  const acoes = [...man.matchAll(/<activity-alias\s+android:name="\.(\w+)"(?:(?!<activity-alias)[\s\S])*?<\/activity-alias>/g)].map((m) => [m[1], [...m[0].matchAll(/<action android:name="android\.intent\.action\.(\w+)"/g)].map((a) => a[1]).join(' ')]);
  assert.deepEqual(acoes.filter(([, a]) => a && a !== 'MAIN'), [['Receber', 'SEND SEND_MULTIPLE'], ['TextoSelecionado', 'PROCESS_TEXT']]);
  assert.match(app, /if \(!quem\.equals\("\.Receber"\) && !quem\.equals\("\.TextoSelecionado"\) && !veioDaCamera\) return;/, 'só eles leem o que veio de fora');
  assert.match(app, /veioDaCamera = daCamera\(quem, i\);/);
  assert.match(app, /return quem\.equals\("\.App"\) && Intent\.ACTION_SEND\.equals\(i\.getAction\(\)\);/, 'e a nossa câmera, direto na tela que os outros apps não abrem');
  // a porta da frente: o "Abrir" das configurações do Android usa quem tem INFO e, sem ele, o primeiro ícone da lista
  const portas = [...man.matchAll(/<(activity|activity-alias)\s+android:name="\.(\w+)"[^>]*[^>/]>(?:(?!<\/\1>)[\s\S])*?<\/\1>/g)].map((m) => [m[2], [...m[0].matchAll(/<category android:name="android\.intent\.category\.(\w+)"/g)].map((c) => c[1])]);
  assert.deepEqual(portas.filter(([, c]) => c.includes('INFO')).map(([n]) => n), ['Abrir']);
  assert.equal(portas.find(([, c]) => c.includes('LAUNCHER'))[0], 'Abrir', 'o primeiro ícone é o do chat');
  assert.ok(portas.find(([n]) => n === 'CameraNativa')[1].includes('LAUNCHER'), 'a câmera tem o ícone dela, depois');
  assert.match(man, /android:name="\.Compartilhados"\s+android:authorities="br\.geminicode\.app\.compartilhados"\s+android:exported="false"\s+android:grantUriPermissions="true"/);
  const pecas = [...man.matchAll(/<(activity|service|receiver|provider)\s([^>]*)>/g)].map((m) => ({ nome: /android:name="\.(\w+)"/.exec(m[2])[1], fora: /android:exported="true"/.test(m[2]) }));
  for (const { nome } of pecas) assert.ok(fs.existsSync(path.join(pasta, `${nome}.java`)), nome);
  // de fora, só se abrem os ícones (os apelidos) e a câmera (v0.85.0); a tela do app, o painel e os widgets, não
  assert.deepEqual(pecas.filter((p) => p.fora).map((p) => p.nome), ['CameraNativa']);
  assert.equal((man.match(/android:exported="true"/g) || []).length, apelidos.length + 1);
  assert.equal(/android:versionName="([^"]+)"/.exec(man)[1], require('../package.json').version, 'a versão do app é a do gemini-code');
  assert.ok(Number(/android:versionCode="(\d+)"/.exec(man)[1]) > 105, 'o Android só atualiza para um número maior');

  // os comandos do Termux são fixos, de uma lista só, e o gemini-code aceita cada um; nada de fora entra neles
  const termux = fs.readFileSync(path.join(pasta, 'Termux.java'), 'utf8');
  const comandos = [...termux.matchAll(/^\s+[A-Z_]+\("(gemini-code [^"]+)"\)[,;]/gm)].map((m) => m[1]);
  assert.deepEqual(comandos, ['gemini-code widget', 'gemini-code widget --nova', 'gemini-code widget --ver', 'gemini-code site --app', 'gemini-code site --endereco']);
  const bin = fs.readFileSync(path.join(REPO, 'bin', 'gemini-code.js'), 'utf8');
  for (const c of comandos) assert.match(bin, new RegExp(`case '${c.split(' ')[1]}':`), c);
  for (const op of ['--nova', '--ver', '--app', '--endereco']) assert.ok(bin.includes(`'${op}'`) || fs.readFileSync(path.join(REPO, 'src', 'widget.js'), 'utf8').includes(`'${op}'`), op);
  assert.match(termux, /new String\[\] \{ "-lc", comando\.texto \}/, 'a pergunta vai pela entrada padrão, nunca no comando');
  for (const n of fs.readdirSync(pasta)) if (!['Termux.java', 'CameraNativa.java', 'CameraMonitorService.java'].includes(n)) assert.ok(!fs.readFileSync(path.join(pasta, n), 'utf8').includes('RUN_COMMAND_'), `${n} não fala direto com o Termux`);

  // os atalhos do ícone e o widget de botões só abrem telas deste app; o toque do widget é imutável
  const atalhos = fs.readFileSync(path.join(ANDROID, 'res', 'xml', 'atalhos.xml'), 'utf8');
  const alvos = [...atalhos.matchAll(/android:targetClass="br\.geminicode\.app\.(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(alvos, ['AbrirConversas', 'AbrirVoz', 'AbrirMedicina', 'AbrirCyber', 'AbrirNova']);
  for (const a of alvos) assert.match(man, new RegExp(`android:name="\\.${a}"`), a);
  assert.ok([...atalhos.matchAll(/android:targetPackage="([^"]+)"/g)].every((m) => m[1] === 'br.geminicode.app'));
  const widget = fs.readFileSync(path.join(pasta, 'WidgetGemini.java'), 'utf8');
  assert.match(widget, /PendingIntent\.FLAG_IMMUTABLE/);
  assert.match(widget, /setClassName\(contexto\.getPackageName\(\), atividade\)/);
  assert.ok(!/getStringExtra|getIntent|getData/.test(widget), 'o widget de botões não lê nada de fora');
  const destinos = [...widget.matchAll(/"br\.geminicode\.app\.(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(destinos.sort(), ['AbrirConversas', 'AbrirDia', 'AbrirNova', 'AbrirVoz', 'CameraNativa']);
  for (const d of destinos) assert.match(man, new RegExp(`android:name="\\.${d}"`), d);
  // v0.103.0: a câmera lê extras do próprio gemini-code (uma foto, qual câmera, apagar a foto copiada) e o serviço manda
  // ao Termux só o nome que ELE criou, como argumento ($1) e nunca dentro do texto do comando
  const camera = fs.readFileSync(path.join(pasta, 'CameraNativa.java'), 'utf8');
  assert.match(camera, /nome\.matches\("gemini-code-\[0-9-\]\+\\\\\.jpg"\)/, 'o nome da foto a apagar é conferido');
  assert.match(camera, /if \(!pedidas\.remove\(nome\)\) return;/, 'só apaga foto que o próprio app tirou a pedido do Termux');
  const servico = fs.readFileSync(path.join(pasta, 'CameraMonitorService.java'), 'utf8');
  assert.match(servico, /"gemini-code camera evento-android \\"\$1\\"", "gemini-code-evento", nome/);
  assert.match(servico, /final String nome = "gemini-code-evento-" \+ quando \+ "\.jpg";/);
  assert.ok(!/getStringExtra/.test(servico), 'o serviço não lê texto de fora');
  assert.equal(spawnSync('bash', ['-n', path.join(ANDROID, 'construir.sh')]).status, 0, 'o script de construção é bash válido');
  const wf = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'apk.yml'), 'utf8');
  assert.match(wf, /persist-credentials: false/);
  assert.match(wf, /permissions:\n {2}contents: read/);
  assert.match(wf, /bash app\/android\/construir\.sh/);
  // as páginas estão dentro do APK: mudar uma delas também constrói outro
  for (const c of ["'src/site/publico/**'", "'src/web/publico/**'", "'src/webCommands.js'", "'src/appWeb.js'"]) assert.equal(wf.split(c).length - 1, 2, c);
});

test('android: os ícones do APK (comum por densidade + adaptável do Android 8+)', () => {
  const saida = novaPasta('icones-apk');
  execFileSync(process.execPath, [path.join(ANDROID, 'gerar-icones.js'), saida]);
  for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    assert.equal(png.lerImagem(fs.readFileSync(path.join(saida, `mipmap-${d}`, 'ic_launcher.png'))).w, Math.round(48 * k));
    assert.equal(png.lerImagem(fs.readFileSync(path.join(saida, `mipmap-${d}`, 'ic_launcher_frente.png'))).w, Math.round(108 * k));
  }
  assert.match(fs.readFileSync(path.join(saida, 'mipmap-anydpi-v26', 'ic_launcher.xml'), 'utf8'), /<adaptive-icon[\s\S]*@color\/fundo_icone[\s\S]*@mipmap\/ic_launcher_frente/);
  // v0.63.0: os do xadrez, da Bíblia e das automações (cada um com o seu desenho); v0.66.0: o do modo treino;
  // v0.67.0: o do estúdio de música
  const vistos = new Set();
  for (const r of ['ic_launcher', 'ic_xadrez', 'ic_biblia', 'ic_automacoes', 'ic_treino', 'ic_musica', 'ic_dia']) {
    const p = fs.readFileSync(path.join(saida, 'mipmap-xxxhdpi', `${r}.png`));
    assert.equal(png.lerImagem(p).w, 192, r);
    assert.equal(png.lerImagem(fs.readFileSync(path.join(saida, 'mipmap-mdpi', `${r}_frente.png`))).w, 108, r);
    assert.match(fs.readFileSync(path.join(saida, 'mipmap-anydpi-v26', `${r}.xml`), 'utf8'), new RegExp(`@mipmap/${r}_frente`));
    vistos.add(p.toString('base64'));
  }
  assert.equal(vistos.size, 7, 'sete desenhos diferentes');
});

test('os ícones de símbolo: o fundo de cantos redondos (transparente fora), cheio no adaptável, e o desenho no meio', () => {
  const { desenharSimbolo, SIMBOLOS, FUNDO } = require('../src/site/icones');
  // v0.87.0: e o do modo de estudo; v0.99.0: e o do bichinho companheiro; v0.115.0: e o da câmera do app do Android
  assert.deepEqual(Object.keys(SIMBOLOS), ['xadrez', 'biblia', 'automacoes', 'treino', 'musica', 'dia', 'camera', 'estudo', 'bichinho']);
  for (const tipo of Object.keys(SIMBOLOS)) {
    const n = 96;
    const px = desenharSimbolo(tipo, n);
    const alfa = (x, y) => px[(y * n + x) * 4 + 3];
    assert.equal(alfa(0, 0), 0, `${tipo}: o canto fica transparente`);
    assert.equal(alfa(n / 2, n / 2), 255);
    assert.equal(alfa(n / 2, 1), 255, 'a borda reta do meio é cheia');
    const cheio = desenharSimbolo(tipo, n, { mascaravel: true });
    assert.equal(cheio[3], 255, `${tipo}: o adaptável é cheio até o canto (o aparelho recorta)`);
    // o desenho cobre boa parte do ícone (não é só o fundo azul-noite) e sai igual toda vez
    let diferentes = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        const t = (y + 0.5) / n;
        const fundo = FUNDO[0].map((a, k) => a + (FUNDO[1][k] - a) * t);
        if (px[i + 3] === 255 && Math.abs(px[i] - fundo[0]) + Math.abs(px[i + 1] - fundo[1]) + Math.abs(px[i + 2] - fundo[2]) > 60) diferentes++;
      }
    }
    assert.ok(diferentes > n * n * 0.12, `${tipo}: o símbolo cobre ${diferentes} de ${n * n} pixels`);
    assert.deepEqual(desenharSimbolo(tipo, n), px, 'o mesmo desenho sempre');
  }
  assert.throws(() => desenharSimbolo('outro', 48), /desconhecido/);
});

test('android: as classes que falam com o Termux e o widget de botões compilam contra stubs, e a Camera2 declara seus recursos', { skip: temJavac ? false : 'sem javac' }, () => {
  const stubs = path.join(__dirname, 'fixtures', 'android-stubs');
  const saida = novaPasta('classes');
  const fontes = [];
  const listar = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) listar(p); else if (p.endsWith('.java')) fontes.push(p); } };
  listar(stubs);
  const pasta = path.join(ANDROID, 'src', 'br', 'geminicode', 'app');
  const cameraNativa = fs.readFileSync(path.join(pasta, 'CameraNativa.java'), 'utf8');
  for (const recurso of ['CameraDevice', 'CameraCaptureSession', 'ImageReader', 'MediaRecorder', 'POST_NOTIFICATIONS', 'FrameMotionDetector']) assert.ok(cameraNativa.includes(recurso), `Camera2: ${recurso}`);
  const monitor = fs.readFileSync(path.join(pasta, 'CameraMonitorService.java'), 'utf8');
  for (const recurso of ['FOREGROUND_SERVICE_TYPE_CAMERA', 'FrameMotionDetector', 'startForeground', 'ACTION_STOP']) assert.ok(monitor.includes(recurso), `monitoramento Android: ${recurso}`);
  const manifest = fs.readFileSync(path.join(ANDROID, 'AndroidManifest.xml'), 'utf8');
  for (const recurso of ['FOREGROUND_SERVICE_CAMERA', 'foregroundServiceType="camera"', '.CameraMonitorService']) assert.ok(manifest.includes(recurso), `manifesto Android: ${recurso}`);
  // v0.107.0: as telas do app, o widget que responde e a Camera2 usam a API completa do Android e são compiladas com o
  // android.jar de verdade no workflow do APK; aqui, as que cabem nos stubs (as de Java puro rodam em tests/apk.test.js)
  const daqui = ['Termux', 'WidgetGemini', 'FrameMotionDetector', 'Falha', 'Bloco', 'Marcado', 'Estado', 'Indice'];
  for (const n of daqui) fontes.push(path.join(pasta, `${n}.java`));
  const r = spawnSync('javac', ['--release', '11', '-encoding', 'UTF-8', '-Xlint:all', '-Werror', '-d', saida, ...fontes], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  for (const c of daqui) assert.ok(fs.existsSync(path.join(saida, 'br', 'geminicode', 'app', `${c}.class`)), c);
});
