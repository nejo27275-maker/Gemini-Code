'use strict';
// v0.82.0: o app instalado com o site fora do ar, e depois o site aberto de novo, num Chrome/Chromium de verdade. O
// Android fecha o Termux para poupar bateria, e a página continua aberta (ou o app da tela inicial abre do cache):
//   - cada página abre do cache do service worker, sem erro no console e sem o "Failed to fetch" do navegador;
//   - as que falam com o servidor ao abrir mostram a faixa "O gemini-code não está rodando", com o comando daquela
//     página (o xadrez e a música funcionam sem o servidor e não mostram nada), e a página passa na auditoria com ela;
//   - no Android, a faixa tem o "Abrir o Termux"; no tema escuro ela fica clara (e acompanha a troca de tema);
//   - o mesmo site de volta (a mesma chave): "Tentar de novo" e a faixa some; um pedido que dá certo também a tira;
//   - o site aberto de novo (outra chave): a faixa diz que a página é de uma vez anterior; pelo endereço novo, nenhuma;
//   - o Termux fechado no meio de uma resposta: o chat diz em português que a conexão caiu (antes, "network error");
//   - v0.86.0: a aba Efeitos do estúdio faz o som com o site fora do ar (a página e o Web Worker vêm do cache).
// Antes da 0.82.0, o proxy do navegador respondia "Bloqueado pelo gemini-code: connect ECONNREFUSED" a um destino fora
// do ar, e o service worker não usava o cache (só usa quando o pedido falha de verdade).
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-fora-do-ar-'));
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

// o comando que cada página mostra (COMANDO_DA_PAGINA em src/site/publico/comum.js); o xadrez, a música e o estudo
// (v0.87.0: cartões, quiz e foco no navegador) não precisam
const COMANDO = Object.freeze({
  '/': 'gemini-code site --abrir', '/chat': 'gemini-code site --abrir', '/plugins': 'gemini-code site --abrir', '/aprendizado': 'gemini-code site --abrir', '/chaves': 'gemini-code chaves',
  '/dia': 'gemini-code dia', '/design': 'gemini-code design', '/biblia': 'gemini-code biblia', '/treino': 'gemini-code treino',
  '/automacoes': 'gemini-code automacao',
});
// v0.104.0: e a página Todas as funções (só links: não pede nada ao servidor)
const SEM_SERVIDOR = ['/xadrez', '/musica', '/estudo', '/bichinho', '/funcoes', '/central'];
const INGLES = /Failed to fetch|NetworkError|network error|TypeError|HTTP 401|Load failed/;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

let liberar = () => {};
const opcoes = () => ({
  conversar: async (texto, { historico, onText }) => {
    // uma resposta que fica esperando (o Termux vai ser fechado no meio dela)
    if (String(texto).includes('uma resposta longa')) { onText('Começando a resposta'); await new Promise((r) => { liberar = r; }); }
    onText('Pronto.');
    return { texto: 'Pronto.', historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Pronto.' }] }] };
  },
  chaves: { estado: () => ({ configurada: true, precisa: false }) },
  ouvirNoAparelho: null,
  melhorarPadrao: () => false,
});
const ouvir = (s, porta = 0) => new Promise((ok, falha) => { s.servidor.once('error', falha); s.servidor.listen(porta, '127.0.0.1', ok); });
const parar = (s) => new Promise((ok) => { s.servidor.close(() => ok()); if (s.servidor.closeAllConnections) s.servidor.closeAllConnections(); });
const FAIXA = `(() => { const f = document.querySelector('.aviso-servidor'); if (!f) return null;
  return { tipo: f.dataset.tipo, papel: f.getAttribute('role'), texto: f.querySelector('span').textContent, quantas: document.querySelectorAll('.aviso-servidor').length,
    botoes: [...f.querySelectorAll('button, a')].map((b) => [b.tagName, b.textContent, b.getAttribute('aria-label') || '', b.getAttribute('href') || '']) }; })()`;

test('o app com o site fora do ar e depois aberto de novo: a faixa com o comando de cada página, sem "Failed to fetch"', { skip: pular, timeout: 300000 }, async (t) => {
  const s1 = site();
  await ouvir(s1);
  const porta = s1.servidor.address().port;
  const origem = `http://127.0.0.1:${porta}`;
  const abertos = [s1];
  t.after(() => Promise.all(abertos.map((s) => (s.servidor.listening ? parar(s) : null))));
  t.after(() => liberar());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = A.criarSessao(nav);
  await ses.emular(A.TELAS.celular, 'light');

  // 1) a primeira visita leva a chave e instala o app (o service worker guarda as páginas e os arquivos)
  await ses.abrir(s1.endereco('/chat'));
  await ses.esperar('navigator.serviceWorker.ready.then((r) => Boolean(r.active) && r.active.state === "activated")', 30000);
  assert.ok(await ses.js('caches.keys().then((k) => k.length === 1)'), 'um cache só, o desta versão');
  // v0.115.0: o que a pessoa estava escrevendo quando o Termux fechou
  const RASCUNHO = 'uma mensagem que ainda não mandei';
  await ses.js(`(() => { const t = document.getElementById('texto'); t.value = ${JSON.stringify(RASCUNHO)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await ses.esperar(`Object.values(localStorage).some((v) => v.includes(${JSON.stringify(RASCUNHO)}))`);

  // 2) o Termux foi fechado: cada página abre do cache e diz o que fazer
  await parar(s1);
  const conferirPagina = async (pagina, tipo) => {
    nav.tirarErros();
    await ses.abrir(`${origem}${pagina}`);
    const onde = `${pagina} (${tipo})`;
    assert.ok((await ses.js('document.title')).startsWith('Gemini Code'), `${onde}: a página veio do cache`);
    if (SEM_SERVIDOR.includes(pagina)) {
      await A.dormir(800);
      assert.equal(await ses.js(FAIXA), null, `${onde}: funciona sem o servidor, sem faixa`);
    } else {
      await ses.esperar('Boolean(document.querySelector(".aviso-servidor"))', 15000);
      const f = await ses.js(FAIXA);
      assert.equal(f.tipo, tipo, onde);
      assert.equal(f.papel, 'alert', `${onde}: o leitor de tela anuncia`);
      assert.equal(f.quantas, 1, `${onde}: uma faixa só, mesmo com vários pedidos falhando`);
      assert.equal(f.texto, tipo === 'sessao'
        ? `Esta página é de uma vez anterior do site (o gemini-code foi aberto de novo). No terminal, rode: ${COMANDO[pagina]}`
        : `O gemini-code não está rodando neste aparelho. Abra o terminal e rode: ${COMANDO[pagina]}`, onde);
      assert.deepEqual(f.botoes.map((b) => b[1]), ['Tentar de novo', '✕'], `${onde}: fora do Android, sem o "Abrir o Termux"`);
      assert.equal(f.botoes[1][2], 'Fechar o aviso');
    }
    assert.doesNotMatch(await ses.js('document.body.innerText'), INGLES, `${onde}: nenhum erro do navegador em inglês`);
    // só os pedidos que falharam (o navegador sempre os anota); nenhuma exceção nem promessa sem tratamento
    const erros = nav.tirarErros().filter((e) => !/Failed to load resource|net::ERR_|status of 401/.test(e));
    assert.deepEqual(erros, [], `${onde}: erros no console`);
    // a faixa não atrapalha a página: contraste, toques, nomes, nada saindo da tela
    const achados = await ses.js(`(${A.auditar.toString()})()`);
    assert.deepEqual(achados, [], `${onde} com a faixa:\n  - ${achados.join('\n  - ')}`);
  };
  for (const pagina of A.PAGINAS) await conferirPagina(pagina, 'servidor');
  await ses.abrir(`${origem}/chat`);
  await ses.esperar(`document.getElementById('texto').value === ${JSON.stringify(RASCUNHO)}`, 5000);
  await ses.js("(() => { const t = document.getElementById('texto'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })()");

  // v0.86.0: com o site fora do ar, a aba Efeitos faz o som (a página e o Web Worker /efeitos-nucleo.js vêm do cache)
  nav.tirarErros();
  await ses.abrir(`${origem}/musica`);
  await ses.js('document.getElementById("aba-efeitos").click(); true');
  await ses.esperar('document.querySelectorAll("#ef-ideias .chip").length > 0');
  await ses.js('document.querySelector("#ef-ideias .chip").click(); true');
  await ses.esperar('!document.getElementById("ef-resultado").hidden', 30000);
  assert.equal(await ses.js('document.getElementById("ef-nome").textContent'), 'Chuva forte + trovão, 10 s');
  assert.ok(await ses.js('document.getElementById("ef-audio").src.startsWith("blob:")'), 'o som tocando na página');
  assert.equal(await ses.js(FAIXA), null, 'o efeito não precisa do servidor');
  assert.deepEqual(nav.tirarErros().filter((e) => !/Failed to load resource|net::ERR_/.test(e)), [], 'o efeito sem o servidor: erros no console');

  // 3) no Android, a faixa também abre o Termux
  await nav.enviar('Emulation.setUserAgentOverride', { userAgent: ANDROID });
  await ses.abrir(`${origem}/chat`);
  await ses.esperar('Boolean(document.querySelector(".aviso-servidor"))');
  const noAndroid = await ses.js(FAIXA);
  assert.equal(noAndroid.texto, 'O gemini-code não está rodando neste aparelho. Abra o Termux e rode: gemini-code site --abrir');
  assert.deepEqual(noAndroid.botoes[0], ['A', 'Abrir o Termux', '', 'intent:#Intent;package=com.termux;end']);
  assert.deepEqual(noAndroid.botoes.slice(1).map((b) => b[1]), ['Tentar de novo', '✕']);
  assert.deepEqual(await ses.js(`(${A.auditar.toString()})()`), [], 'a faixa do Android passa na auditoria');
  await nav.enviar('Emulation.setUserAgentOverride', { userAgent: '' });

  // no tema escuro, a faixa fica clara (escura, ela sumia no fundo escuro) e acompanha a troca de tema
  await ses.emular(A.TELAS.celular, 'dark');
  await ses.abrir(`${origem}/chat`);
  await ses.esperar('Boolean(document.querySelector(".aviso-servidor"))');
  const fundo = 'getComputedStyle(document.querySelector(".aviso-servidor")).backgroundColor';
  assert.equal(await ses.js(fundo), 'rgb(243, 244, 246)');
  assert.deepEqual(await ses.js(`(${A.auditar.toString()})()`), [], 'a faixa no tema escuro passa na auditoria');
  await ses.emular(A.TELAS.celular, 'light');
  await ses.esperar(`${fundo} === "rgb(17, 24, 39)"`);

  // 4) o mesmo site de volta (a mesma chave): "Tentar de novo" e a faixa some; um pedido que dá certo também a tira
  await ses.abrir(`${origem}/chat`);
  await ses.esperar('Boolean(document.querySelector(".aviso-servidor"))');
  const s2 = site({ token: s1.token });
  abertos.push(s2);
  await ouvir(s2, porta);
  await ses.js('[...document.querySelectorAll(".aviso-servidor button")].find((b) => b.textContent === "Tentar de novo").click()');
  await ses.esperar('document.readyState === "complete" && !document.getElementById("texto").disabled');
  await A.dormir(700);
  assert.equal(await ses.js(FAIXA), null, 'o site voltou: sem faixa');
  await ses.js('window.GeminiSite.avisoDoServidor("servidor")');
  assert.equal((await ses.js(FAIXA)).tipo, 'servidor');
  assert.equal(await ses.js('window.GeminiSite.criarApi(window.GeminiSite.lerToken())("/api/historico", {}).then((r) => r.status)'), 200);
  assert.equal(await ses.js(FAIXA), null, 'o pedido que deu certo tira a faixa de "não está rodando"');
  // o ✕ fecha a faixa
  await ses.js('window.GeminiSite.avisoDoServidor("servidor")');
  await ses.js('document.querySelector(".aviso-servidor button[aria-label=\'Fechar o aviso\']").click()');
  assert.equal(await ses.js(FAIXA), null, 'o ✕ fecha');

  // 5) o site aberto de novo (outra chave) na mesma porta: a página guardada é de uma vez anterior
  await parar(s2);
  const s3 = site();
  abertos.push(s3);
  await ouvir(s3, porta);
  assert.notEqual(s3.token, s1.token);
  for (const pagina of A.PAGINAS) await conferirPagina(pagina, 'sessao');

  // 6) pelo endereço novo (com a chave nova, como o "gemini-code site --abrir" abre), nenhuma faixa e a conversa anda
  await ses.abrir(s3.endereco('/chat'));
  await ses.esperar('!document.getElementById("texto").disabled');
  await ses.js(`(() => { document.getElementById('texto').value = 'oi'; document.getElementById('form').requestSubmit(); })()`);
  await ses.esperar('document.body.innerText.includes("Pronto.")');
  assert.equal(await ses.js(FAIXA), null);

  // 7) o Termux fechado no meio de uma resposta: em português e com a faixa (antes, "network error" do navegador)
  await ses.esperar('!document.getElementById("texto").disabled');
  await ses.js(`(() => { document.getElementById('texto').value = 'uma resposta longa'; document.getElementById('form').requestSubmit(); })()`);
  await ses.esperar('document.body.innerText.includes("Começando")'); // o filtro de palavrões segura a última palavra
  nav.tirarErros();
  await parar(s3);
  await ses.esperar('document.body.innerText.includes("caiu no meio da resposta")');
  const depois = await ses.js('document.body.innerText');
  assert.match(depois, /Não consegui falar com o agente: a conexão com o gemini-code caiu no meio da resposta \(o terminal foi fechado\?\)/);
  assert.doesNotMatch(depois, INGLES);
  assert.equal((await ses.js(FAIXA)).tipo, 'servidor');
  assert.deepEqual(nav.tirarErros().filter((e) => !/Failed to load resource|net::ERR_/.test(e)), [], 'nenhuma exceção sem tratamento');
  liberar();
});

/** O site com um agente de mentira (`token` fixo para simular o mesmo site de volta). */
function site(extra = {}) {
  return require('../src/site/servidor').criarServidorSite({ ...opcoes(), ...extra });
}
