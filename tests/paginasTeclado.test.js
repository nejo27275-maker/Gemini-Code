'use strict';
// v0.80.0: o teclado em todas as páginas do site e na versão web, num Chrome/Chromium de verdade, no computador e no
// celular (WCAG 2.1.1, 2.4.3 e 2.4.7). O Tab anda por cada página até dar a volta, e cada parada tem que estar:
//   - visível e na tela (nunca um botão escondido fora da vista, como a gaveta fechada da 0.78.0);
//   - fora de aria-hidden e de inert;
//   - com um sinal de foco: o contorno, a sombra, a borda ou o fundo do elemento ou de um pai mudou (o :focus-within da
//     caixa do chat conta; um campo de arquivo invisível por cima do botão conta pelo botão).
// Um campo de data passa por dia, mês e ano sem sair do campo; o foco que não sai do lugar é um problema.
// O que ele achou na 0.80.0: a caixa de mensagem da voz e o nome do Design sem sinal de foco, e o "Abrir…" da Música
// (o campo de arquivo invisível) sem contorno.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-teclado-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const A = require('./auditoriaPagina');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

test('o teclado em todas as páginas (e na versão web): o Tab dá a volta, cada parada visível, na tela e com sinal de foco', { skip: pular, timeout: 300000 }, async (t) => {
  const site = require('../src/site/servidor');
  const projeto = path.join(fs.mkdtempSync(path.join(HOME, 'p-')), 'loja');
  fs.mkdirSync(path.join(projeto, 'src'), { recursive: true });
  fs.writeFileSync(path.join(projeto, '.env.example'), 'MONGODB_URI=\nSTRIPE_SECRET_KEY=\n');
  fs.writeFileSync(path.join(projeto, 'src', 'app.js'), 'process.env.MONGODB_URI; process.env.STRIPE_SECRET_KEY;\n');
  const conversar = async (texto, { historico, onText }) => {
    const final = 'Pronto: a loja responde em `/produtos`.';
    onText(final);
    return { texto: final, historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: final }] }] };
  };
  const s = site.criarServidorSite({ conversar, aprendiz: A.aprendizDeExemplo(path.join(HOME, 'aprendizado')), pasta: projeto, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, melhorarPadrao: () => false });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const web = require('../src/webCommands').criarServidor();
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  t.after(() => web.close());

  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = A.criarSessao(nav);
  // a primeira visita leva a chave da sessão; uma conversa, para o chat e a lista terem o que mostrar
  await ses.abrir(s.endereco('/chat'));
  await ses.esperar('!document.getElementById("texto").disabled');
  await ses.js(`(() => { document.getElementById('texto').value = 'põe a loja no ar'; document.getElementById('form').requestSubmit(); })()`);
  await ses.esperar('document.body.innerText.includes("a loja responde")');

  const porta = s.servidor.address().port;
  for (const tela of [A.TELAS.computador, A.TELAS.celular]) {
    await ses.emular(tela, 'light');
    // v0.88.0: a versão web são as páginas do celular no modo web, mais o app (/web)
    const enderecos = [...A.PAGINAS.map((p) => [p, `http://127.0.0.1:${porta}${p}`]), ...['/', '/estudo', '/xadrez', '/musica', '/treino', '/design', '/bichinho', '/voz', '/biblia', '/funcoes', '/web'].map((p) => [`versão web ${p}`, `http://127.0.0.1:${web.address().port}${p}`])];
    for (const [nome, url] of enderecos) {
      await ses.abrir(url);
      const { achados, paradas } = await ses.teclado();
      assert.ok(paradas >= 3, `${tela.nome} ${nome}: o Tab parou só ${paradas} vezes`);
      assert.deepEqual(achados, [], `${tela.nome} ${nome} (${paradas} paradas no Tab):\n  - ${achados.join('\n  - ')}`);
    }
  }
});
