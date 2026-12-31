'use strict';
// v0.104.0: a página "Todas as funções" (src/site/publico/funcoes-nucleo.js). Nenhum botão de enfeite: cada função
// aponta para uma página que existe naquela versão, a aba ou ferramenta pedida existe no HTML dela, e o que não roda na
// versão web aparece lá sem link e com o motivo.
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../src/site/publico/funcoes-nucleo');
const wc = require('../src/webCommands');

const PUB = path.join(__dirname, '..', 'src', 'site', 'publico');
const servidor = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'servidor.js'), 'utf8');
const htmlDoSite = (caminho) => {
  const m = new RegExp(`'${caminho === '/' ? '/' : caminho}': \\['([a-z-]+\\.html)'`).exec(servidor);
  return m ? fs.readFileSync(path.join(PUB, m[1]), 'utf8') : null;
};
const web = wc.arquivosDaWeb();

function alvos(versao) {
  const out = [];
  for (const c of F.catalogo(versao)) for (const s of c.sub) for (const f of s.funcoes) out.push({ c, s, f });
  return out;
}

test('categorias, subcategorias e funções: nada vazio, nomes únicos dentro de cada subcategoria', () => {
  for (const versao of ['app', 'web']) {
    const cats = F.catalogo(versao);
    assert.ok(cats.length >= 5);
    for (const c of cats) {
      assert.ok(c.sub.length, c.nome);
      for (const s of c.sub) {
        assert.ok(s.funcoes.length, `${c.nome} › ${s.nome}`);
        const nomes = s.funcoes.map((f) => f.nome);
        assert.equal(new Set(nomes).size, nomes.length, `${c.nome} › ${s.nome}: nome repetido`);
      }
    }
  }
  const { comAcao } = F.contar('app');
  assert.ok(comAcao >= 35, `app: ${comAcao}`);
  assert.deepEqual(F.catalogo('app').find((c) => c.id === 'criar').sub.map((s) => s.nome), ['Imagem', 'Design', 'Música', 'Modelo 3D', 'Vídeo', 'Voz', 'VTuber', 'Sites']);
});

test('no app: cada função abre uma página que o servidor serve, com a aba ou a ferramenta que ela tem', () => {
  for (const { f } of alvos('app')) {
    assert.ok(f.endereco, f.nome);
    if (f.endereco.startsWith('/chat#pedido=')) { assert.ok(F.pedidoDe(f.endereco.slice(5)).length > 3, f.nome); continue; }
    const [caminho, aba] = f.endereco.split('?aba=');
    const html = htmlDoSite(caminho);
    assert.ok(html, `${f.nome}: ${caminho} não é uma página do site`);
    if (aba) assert.match(html, new RegExp(`(aria-controls="painel-${aba}"|data-aba="${aba}"|data-ferramenta="${aba}")`), `${f.nome}: ${caminho} não tem a aba ${aba}`);
  }
});

test('na web: o que tem link aponta para uma página da versão web; o que só roda no aparelho vem sem link e com o motivo', () => {
  let semLink = 0;
  for (const { f } of alvos('web')) {
    if (!f.endereco) { semLink++; assert.match(f.motivo, /gemini-code rodando no aparelho/, f.nome); continue; }
    assert.equal(f.motivo, undefined);
    if (f.endereco.startsWith('/chat#pedido=')) continue;
    const [caminhoComHash, aba] = f.endereco.split('?aba=');
    const caminho = caminhoComHash.split(/[#?]/)[0];
    const nome = caminho === '/' ? 'index.html' : `${caminho.slice(1)}.html`;
    assert.ok(web[nome], `${f.nome}: ${caminho} não existe na versão web`);
    // a mesma página do app (o "/" da web é o chat, não a esfera)
    const doApp = alvos('app').find((a) => a.f.nome === f.nome && a.f.endereco && !a.f.endereco.startsWith('/chat#'));
    if (doApp && !caminho.startsWith('/web')) {
      const caminhoApp = doApp.f.endereco.split('?aba=')[0];
      const titulo = (h) => (/<title>([^<]*)<\/title>/.exec(h) || [])[1];
      assert.equal(titulo(web[nome]), titulo(htmlDoSite(caminhoApp)), `${f.nome}: na web ${caminho} abre outra página que no app (${caminhoApp})`);
    }
    if (aba) assert.match(web[nome], new RegExp(`(aria-controls="painel-${aba}"|data-aba="${aba}"|data-ferramenta="${aba}")`), `${f.nome}: sem a aba ${aba} na web`);
  }
  // v0.105.0: Meu dia, Automações, Plugins, Chaves e o editor rodam na web; o resto vai pelo aparelho (a ponte).
  // v0.110.0: e a cópia da própria voz também: nada mais fica sem botão
  const semAcao = alvos('web').filter((a) => !a.f.endereco).map((a) => a.f.nome);
  assert.equal(semLink, semAcao.length);
  assert.deepEqual(semAcao, []);
  const nomesWeb = alvos('web').map((a) => a.f.nome);
  for (const n of ['Chave e senha', 'Chaves', 'Meu dia', 'Automações', 'Plugins', 'Aparelho', 'Editor de vídeo e áudio']) assert.ok(nomesWeb.includes(n), n);
  const pelaPonte = alvos('web').filter((a) => a.f.ponte);
  assert.ok(pelaPonte.length >= 6 && pelaPonte.every((a) => a.f.ponte === F.PELA_PONTE && a.f.endereco), 'o que vai pelo aparelho diz como ligar');
  assert.ok(!alvos('app').some((a) => a.f.ponte), 'no app tudo roda direto');
  assert.ok(!alvos('app').map((a) => a.f.nome).includes('Chave e senha'));
  assert.ok(web['funcoes.html'] && web['funcoes-nucleo.js'] && web['funcoes.js'], 'a página vai para a versão web');
});

test('abaDe e pedidoDe conferem o que vem do endereço', () => {
  assert.equal(F.abaDe('?aba=caneta'), 'caneta');
  assert.equal(F.abaDe('?x=1&aba=painel-2'), 'painel-2');
  for (const ruim of ['?aba=<script>', '?aba=Caneta', '?aba=' + 'a'.repeat(31), '?aba=%E0%A4%A', '', null, {}]) assert.equal(F.abaDe(ruim), '', String(ruim));
  assert.equal(F.pedidoDe('#pedido=Cria%20um%20modelo%203D%20de%20'), 'Cria um modelo 3D de ');
  assert.equal(F.pedidoDe('#pedido=a%0Ab%E2%80%AEc'), 'a bc', 'sem quebra de linha nem controles de direção');
  assert.equal(F.pedidoDe('#pedido=' + encodeURIComponent('x'.repeat(500))).length, F.MAX_PEDIDO);
  for (const ruim of ['#pedido=%E0%A4%A', '#outra=1', '', undefined]) assert.equal(F.pedidoDe(ruim), '');
});

test('o chat lê o #pedido= e as páginas abrem a ?aba= (a mesma regra do núcleo)', () => {
  const chat = fs.readFileSync(path.join(PUB, 'chat.js'), 'utf8');
  assert.match(chat, /\[#&\]pedido=/);
  assert.doesNotMatch(chat.slice(chat.indexOf('pedidoInicial')), /requestSubmit|enviar\(/, 'o pedido só é escrito, nunca enviado sozinho');
  const comum = fs.readFileSync(path.join(PUB, 'comum.js'), 'utf8');
  assert.match(comum, /\[\?&\]aba=\(\[a-z0-9-\]\{1,30\}\)/);
  assert.match(fs.readFileSync(path.join(PUB, 'chat.html'), 'utf8'), /id="btn-funcoes"[^>]*href="\/funcoes"/);
});

// v0.112.0: os ícones de linha (desenhos-nucleo.js): nenhuma categoria, função ou plugin sem o seu, e nenhum traço quebrado
test('os desenhos: toda categoria, função e plugin tem o seu, e cada um é um traço dentro do quadro de 24 x 24', () => {
  const D = require('../src/site/publico/desenhos-nucleo');
  const { CATALOGO } = require('../src/plugins');
  for (const versao of ['app', 'web']) {
    for (const c of F.catalogo(versao)) assert.ok(D.tem(c.desenho), `a categoria ${c.nome} não tem desenho (${c.desenho})`);
    for (const { f } of alvos(versao)) assert.ok(D.tem(f.desenho), `${f.nome} não tem desenho (${f.desenho})`);
  }
  assert.deepEqual(Object.keys(D.PLUGINS).sort(), CATALOGO.map((p) => p.id).sort(), 'um desenho para cada plugin do catálogo');
  for (const id of Object.keys(D.PLUGINS)) assert.ok(D.tem(D.doPlugin(id)), `o plugin ${id} aponta para um desenho que não existe`);
  for (const [nome, d] of Object.entries(D.DESENHOS)) {
    assert.match(d, /^M[-\d.\s,MmLlHhVvAaCcSsQqTtZz]+$/, `${nome}: só comandos de traço`);
    assert.ok(d.length < 700, `${nome}: traço comprido demais`);
    for (const m of d.matchAll(/M\s?(-?[\d.]+)[\s,](-?[\d.]+)/g)) assert.ok(Number(m[1]) >= 0 && Number(m[1]) <= 24 && Number(m[2]) >= 0 && Number(m[2]) <= 24, `${nome}: começa fora do quadro (${m[0]})`);
  }
  for (const ruim of ['__proto__', 'constructor', '', null, {}, 'nao-existe']) { assert.equal(D.traco(ruim), D.DESENHOS.grade); assert.equal(D.doPlugin(ruim), 'grade'); }
});

// v0.115.0: na conversa, a ferramenta aparece pelo nome que uma pessoa entende ("Criar imagem"), com o desenho dela
test('as ferramentas: toda ferramenta da IA (a do aparelho, a sob demanda, a de um aliado e a da versão web) tem nome de gente e desenho', async () => {
  const D = require('../src/site/publico/desenhos-nucleo');
  const { getAllDeclarations, nomesSobDemanda } = require('../src/tools');
  const nomes = new Set([...(await getAllDeclarations()).map((d) => d.name).filter((n) => !n.startsWith('mcp__')), ...nomesSobDemanda(), 'memory_save', 'memory_forget', 'knowledge_search', 'mais_ferramentas']);
  // as que só existem na versão web: os nomes escritos nos scripts dela
  const web = path.join(__dirname, '..', 'src', 'web', 'publico');
  for (const arq of fs.readdirSync(web).filter((n) => n.endsWith('.js'))) for (const m of fs.readFileSync(path.join(web, arq), 'utf8').matchAll(/\bname: '([a-z][a-z0-9_]+)',\s*(?:\n\s*)?(?:description|descricao)/g)) nomes.add(m[1]);
  for (const n of ['criar_imagem', 'pesquisar', 'golpe', 'apresentacao', 'documento', 'model3d', 'audio']) nomes.add(n);
  assert.ok(nomes.size >= 50, `só achei ${nomes.size} ferramentas`);
  for (const n of nomes) {
    assert.ok(Object.prototype.hasOwnProperty.call(D.FERRAMENTAS, n), `a ferramenta ${n} não tem nome de gente (desenhos-nucleo.js, FERRAMENTAS)`);
    const f = D.daFerramenta(n);
    assert.ok(D.tem(f.desenho), `${n} aponta para um desenho que não existe: ${f.desenho}`);
    assert.match(f.nome, /^\p{Lu}[\p{L}\d ]{2,29}$/u, `${n}: "${f.nome}"`);
  }
  // uma de um servidor MCP, e uma que não conheço: um nome que dá para ler, nunca o de uma peça interna do JavaScript
  assert.deepEqual([D.daFerramenta('mcp__github__create_issue').nome, D.daFerramenta('mcp__github__create_issue').desenho], ['create issue (github)', 'tomada']);
  assert.equal(D.daFerramenta('faz_uma_coisa').nome, 'faz uma coisa');
  for (const ruim of ['__proto__', 'constructor', 'toString', '', null, undefined, {}, 7]) { const f = D.daFerramenta(ruim); assert.equal(typeof f.nome, 'string', String(ruim)); assert.ok(D.tem(f.desenho)); }
});
