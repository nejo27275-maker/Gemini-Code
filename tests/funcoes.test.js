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
    const caminho = caminhoComHash.split('#')[0];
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
  // v0.105.0: Meu dia, Automações, Plugins, Chaves e o editor rodam na web; o resto vai pelo aparelho (a ponte) e só
  // a cópia da própria voz fica no app (ela grava a autorização na hora)
  const semAcao = alvos('web').filter((a) => !a.f.endereco).map((a) => a.f.nome);
  assert.equal(semLink, semAcao.length);
  assert.deepEqual(semAcao, ['Minha voz']);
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
