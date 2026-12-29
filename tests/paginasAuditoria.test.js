'use strict';
// v0.79.0: a auditoria das páginas do site num Chrome/Chromium de verdade, no celular (390 px, toque) e no computador
// (1280 px), nos temas claro e escuro; v0.80.0: também a tela de 320 px (WCAG 1.4.10, refluxo). Em cada página
// (a função está em tests/auditoriaPagina.js):
//   - nenhum erro no console e nenhuma violação da CSP (um style="..." barrado apagava a cor de cada faixa da Música);
//   - nenhuma rolagem para o lado e nada saindo da tela (fora o que está num contêiner que rola ou corta);
//   - todo controle com nome (o texto de exemplo não conta), nenhuma imagem sem alt, nenhum id repetido, nada que receba
//     o foco dentro de aria-hidden;
//   - uma região principal, um título h1 e os níveis dos títulos sem pular (v0.80.0);
//   - toques de pelo menos 24 px (WCAG 2.5.8; a caixa de marcar conta com o rótulo dela);
//   - texto com contraste de 4,5:1, ou 3:1 o grande (WCAG 1.4.3), com a camada por cima do fundo na conta.
// E estados além da página recém-aberta: o chat com uma resposta (Markdown, código, tabela, a ferramenta e a permissão
// esperando) e a gaveta de conversas aberta no celular (a conversa atrás fica inerte; fechada, ela sai do Tab). Os
// outros estados (diálogos, seleção, lance, notas...) e o teclado estão em tests/paginasEstados.test.js.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-auditoria-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const prompt = require('../src/ui/prompt');
const A = require('./auditoriaPagina');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// as combinações de tela e tema: o celular e o computador nos dois temas, e a tela de 320 px no claro
const COMBINACOES = [
  [A.TELAS.celular, 'light'], [A.TELAS.celular, 'dark'], [A.TELAS.computador, 'light'], [A.TELAS.computador, 'dark'], [A.TELAS.pequeno, 'light'],
];

const RESPOSTA = [
  '## A loja no ar',
  '',
  'Fiz **três** coisas, e o `server.js` já lê a chave do cofre. Veja [a documentação do Express](https://expressjs.com/pt-br/).',
  '',
  '1. criei a rota `/produtos`;',
  '2. liguei o banco;',
  '3. testei.',
  '',
  '> Rode de novo depois de guardar a chave.',
  '',
  '| Rota | Método |',
  '| --- | --- |',
  '| /produtos | GET |',
  '',
  '```js',
  "app.get('/produtos', async (req, res) => res.json(await Produto.find()));",
  '```',
].join('\n');

test('auditoria das páginas num navegador de verdade: celular, 320 px e computador, claro e escuro, e o chat com resposta, permissão e gaveta', { skip: pular, timeout: 300000 }, async (t) => {
  const site = require('../src/site/servidor');
  const projeto = path.join(fs.mkdtempSync(path.join(HOME, 'p-')), 'loja');
  fs.mkdirSync(path.join(projeto, 'src'), { recursive: true });
  fs.writeFileSync(path.join(projeto, '.env.example'), 'MONGODB_URI=\nSTRIPE_SECRET_KEY=\n');
  fs.writeFileSync(path.join(projeto, 'src', 'app.js'), 'process.env.MONGODB_URI; process.env.STRIPE_SECRET_KEY;\n');
  let liberar = null;
  const conversar = async (texto, { historico, onText, onFerramenta }) => {
    onFerramenta('web_fetch');
    onText(RESPOSTA);
    const pergunta = prompt.ask('O agente quer abrir https://expressjs.com/pt-br/. Permitir? (s/n) ');
    if (liberar) liberar();
    await pergunta;
    const final = `${RESPOSTA}\n\nPronto: a loja responde em /produtos.`;
    onText('\n\nPronto: a loja responde em /produtos.');
    return { texto: final, historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: final }] }] };
  };
  const s = site.criarServidorSite({ conversar, aprendiz: A.aprendizDeExemplo(path.join(HOME, 'aprendizado-a')), pasta: projeto, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, melhorarPadrao: () => false });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;

  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const { js, esperar, abrir, emular, problemas } = A.criarSessao(nav);
  const conferir = async (onde) => {
    const achados = await problemas();
    assert.deepEqual(achados, [], `${onde}:\n  - ${achados.join('\n  - ')}`);
  };

  // 1) a primeira visita leva a chave da sessão (no fragmento); as próximas usam a que a página guardou
  await emular(A.TELAS.computador, 'light');
  await abrir(s.endereco('/chat'));
  await esperar('!document.getElementById("texto").disabled');

  // 2) o chat com uma resposta e a permissão esperando: o cartão também passa na auditoria
  const pediu = new Promise((r) => { liberar = r; });
  await js(`(() => { const t = document.getElementById('texto'); t.value = 'põe a loja no ar'; document.getElementById('form').requestSubmit(); })()`);
  await pediu;
  await esperar('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Permitir")');
  await A.dormir(300);
  await conferir('computador/claro /chat com a permissão esperando');
  await js('[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Permitir").click()');
  await esperar('document.body.innerText.includes("Pronto: a loja responde em /produtos.")');
  await A.dormir(500);

  // 3) cada página, em cada tela e tema (o chat e a voz já com a conversa de cima)
  for (const [tela, tema] of COMBINACOES) {
    await emular(tela, tema);
    for (const pagina of A.PAGINAS) {
      await abrir(`http://127.0.0.1:${porta}${pagina}`);
      await conferir(`${tela.nome}/${tema} ${pagina}`);
    }
    if (tela !== A.TELAS.celular) continue;
    // 4) a gaveta de conversas no celular: aberta, a conversa atrás fica inerte e o foco vai para a busca; fechada,
    //    ela sai do Tab e do leitor de tela, e o foco volta ao botão Conversas
    await abrir(`http://127.0.0.1:${porta}/chat`);
    assert.equal(await js('getComputedStyle(document.getElementById("lateral")).visibility'), 'hidden', 'fechada, a gaveta não recebe o foco');
    await js('document.getElementById("btn-conversas").click()');
    await esperar('document.querySelector(".principal").inert === true && document.getElementById("lateral").contains(document.activeElement)');
    await esperar('document.querySelectorAll("#lista-conversas .item-conversa").length > 0');
    await esperar('document.getElementById("lateral").getBoundingClientRect().left >= -1', 3000); // só audita depois do fim real da transição
    await conferir(`${tela.nome}/${tema} /chat com a gaveta aberta`);
    await js('document.getElementById("btn-fechar-lateral").click()');
    await esperar('document.querySelector(".principal").inert === false && document.activeElement === document.getElementById("btn-conversas")');
    await esperar('getComputedStyle(document.getElementById("lateral")).visibility === "hidden"');
  }
});

test('auditoria da versão web (gemini-code webapp) num navegador de verdade (v0.88.0: as páginas do celular no modo web, cada aba do app e a tela da senha), no celular, 320 px e computador, claro e escuro', { skip: pular, timeout: 300000 }, async (t) => {
  const web = require('../src/webCommands');
  const s = web.criarServidor();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => s.close());
  const base = `http://127.0.0.1:${s.address().port}`;
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const { js, esperar, abrir, emular, problemas } = A.criarSessao(nav);
  const conferir = async (onde) => {
    const achados = await problemas();
    assert.deepEqual(achados, [], `web ${onde}:\n  - ${achados.join('\n  - ')}`);
  };
  for (const [tela, tema] of COMBINACOES) {
    await emular(tela, tema);
    // o chat (a página principal, com o cartão da chave: ainda não há uma), as outras páginas e o app
    for (const pagina of ['/', '/estudo', '/xadrez', '/musica', '/treino', '/design', '/bichinho', '/voz', '/biblia']) {
      await abrir(`${base}${pagina}`);
      await conferir(`${tela.nome}/${tema} ${pagina}`);
    }
    await abrir(`${base}/web`);
    await esperar('Boolean(document.querySelector("button.aba"))');
    for (const aba of ['site', 'chave', 'ajustes']) {
      await js(`document.querySelector('button.aba[data-aba="${aba}"]').click()`);
      await A.dormir(300);
      await conferir(`${tela.nome}/${tema} /web aba ${aba}`);
    }
  }
  // v0.101.0: a Bíblia com duas traduções guardadas neste navegador (o leitor, a escolha da tradução e a lista para
  // apagar); texto inventado
  await abrir(`${base}/biblia`);
  await esperar('!document.getElementById("sem-biblia").hidden');
  const usfm = (id, n) => `\\id ${id} Texto de teste\n\\c 1\n\\p\n${Array.from({ length: n }, (_, i) => `\\v ${i + 1} Texto de teste ${id} 1:${i + 1}, sobre a paz.`).join('\n')}\n`;
  for (const [nome, livro] of [['porbr2018_usfm.usfm', 'JHN'], ['outra-traducao.usfm', 'MAT']]) {
    const status = await js(`GeminiWebApi.pedir('/api/biblia/importar', { arquivos: [{ nome: ${JSON.stringify(nome)}, dados: new TextEncoder().encode(${JSON.stringify(usfm(livro, 12))}) }] }).then((r) => r.status)`);
    assert.equal(status, 200, nome);
  }
  for (const [tela, tema] of COMBINACOES) {
    await emular(tela, tema);
    await abrir(`${base}/biblia`);
    await esperar('document.querySelectorAll("#texto .verso").length > 0 && !document.getElementById("sel-traducao").hidden && !document.getElementById("cartao-traducoes").hidden');
    await conferir(`${tela.nome}/${tema} /biblia com duas traduções`);
  }
  // a tela da senha do app por cima das páginas (com as cores de cada uma): uma senha, e a aba "nova" (sem a sessão)
  await emular(A.TELAS.celular, 'light');
  await abrir(`${base}/web#chave`);
  await js(`(() => { document.querySelector('.aba[data-aba=chave]').click(); document.getElementById('senha-nova').value = 'senha forte 123'; document.getElementById('senha-repetir').value = 'senha forte 123'; document.getElementById('form-senha').requestSubmit(); })()`);
  await esperar('/só abrem com a senha do app/.test(document.getElementById("status").textContent)', 60000);
  await js('sessionStorage.clear()');
  for (const [tela, tema] of COMBINACOES) {
    await emular(tela, tema);
    for (const pagina of ['/', '/xadrez', '/musica']) {
      await abrir(`${base}${pagina}`);
      await esperar('Boolean(document.querySelector(".trava-web #trava-web-senha"))');
      await conferir(`${tela.nome}/${tema} ${pagina} trancada`);
    }
  }
});

test('menos movimento (v0.81.0): com prefers-reduced-motion, nenhuma página do site nem a versão web deixa uma animação sem fim rodando', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ conversar: async () => ({ texto: '', historico: [] }), aprendiz: A.aprendizDeExemplo(path.join(HOME, 'aprendizado-b')), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, melhorarPadrao: () => false });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const web = require('../src/webCommands').criarServidor();
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  t.after(() => web.close());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const { abrir, emular, animacoes } = A.criarSessao(nav);
  await emular(A.TELAS.celular, 'light', { menosMovimento: true });
  await abrir(s.endereco('/'));
  const porta = s.servidor.address().port;
  for (const [nome, url] of [...A.PAGINAS.map((p) => [p, `http://127.0.0.1:${porta}${p}`]), ...['/', '/estudo', '/xadrez', '/musica', '/treino', '/design', '/bichinho', '/voz', '/biblia', '/funcoes', '/web'].map((p) => [`versão web ${p}`, `http://127.0.0.1:${web.address().port}${p}`])]) {
    await abrir(url);
    const achados = await animacoes();
    assert.deepEqual(achados, [], `${nome}:\n  - ${achados.join('\n  - ')}`);
  }
});
