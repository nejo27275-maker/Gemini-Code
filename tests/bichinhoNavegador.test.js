'use strict';
// v0.99.0: o bichinho companheiro num Chrome/Chromium de verdade, conferindo o efeito de cada passo (não só a tela):
//  - o Tuim desenhado, a animação que nunca se repete em seguida, digitar que muda o assunto, as ações (carinho, comida,
//    brincar, dormir e acordar, as recusas), o nível, o piso (nunca adoece nem morre, nem depois de anos) e recarregar,
//    que continua de onde parou (e, longe por horas, com saudade);
//  - personalizar (o nome que não serve deixa o diálogo aberto com o motivo; cancelar não muda nada), levar para outro
//    aparelho pelo código (o lixo é recusado, trocar um bichinho que já cresceu pede o segundo toque, outro navegador
//    continua de onde parou) e o guardado estragado (a cópia à parte, um novo no lugar);
//  - a conversa: o link do chat (a chave vai junto), a instrução do companheiro, o texto como veio, o assunto guardado,
//    falar as respostas, a chave colada (a mensagem e o texto de volta no campo);
//  - chamar pelo nome com a voz falsa (tests/vozFalsa.js): sem o nome, nada vai; o nome e a pergunta; só o nome e
//    depois a pergunta; o nome de novo na espera; a espera que acaba; a escuta parada enquanto conversa e fala; o
//    reconhecimento que recusa desliga com o motivo; o ditado pelo microfone. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-bichinho-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const N = require('../src/site/publico/bichinho-nucleo');
const { VOZ_FALSA } = require('./vozFalsa');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COLETOR = 'window.__erros = []; addEventListener("error", (e) => __erros.push(String(e.message))); '
  + 'addEventListener("unhandledrejection", (e) => __erros.push(String((e.reason && e.reason.message) || e.reason)));';
async function abrir(url, { largura = 1280, altura = 900, celular = false, voz = false } = {}) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: celular });
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: COLETOR + (voz ? VOZ_FALSA : '') });
  await nav.abrir(url);
  return nav;
}
async function js(nav, expr) {
  const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
  return r.result ? r.result.value : undefined;
}
async function esperar(nav, expr, ms = 30000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try { if (await js(nav, expr)) return true; } catch { /* trocando de página */ }
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error(`não aconteceu: ${expr}\nerros na página: ${await js(nav, 'JSON.stringify(window.__erros)').catch(() => '?')}`);
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (s) => JSON.stringify(s);
const clicar = (nav, id) => js(nav, `document.getElementById(${q(id)}).click()`);
const texto = (nav, id) => js(nav, `document.getElementById(${q(id)}).textContent`);
const oculto = (nav, id) => js(nav, `document.getElementById(${q(id)}).hidden`);
const valor = (nav, id, v) => js(nav, `document.getElementById(${q(id)}).value = ${q(v)}`);
const estado = (nav) => js(nav, 'JSON.parse(JSON.stringify(window.__bichinho.est.estado))');
const guardado = (nav) => js(nav, `localStorage.getItem(${q(N.CHAVE_LOCAL)})`);
const aberto = (nav, dlg) => js(nav, `document.getElementById(${q(dlg)}).open`);
const botaoDo = (nav, dlg, v) => js(nav, `document.querySelector('#${dlg} button[value="${v}"]').click()`);
async function responder(nav, dlg, v) {
  await esperar(nav, `document.getElementById(${q(dlg)}).open`);
  await botaoDo(nav, dlg, v);
  await esperar(nav, `!document.getElementById(${q(dlg)}).open`);
}
/** Outra página do mesmo site e de volta (o pagehide guarda o bichinho ao sair: só depois dá para mexer no guardado). */
async function ir(nav, url) {
  await js(nav, 'window.__antes = true');
  await nav.abrir(url);
  await esperar(nav, '!window.__antes && document.readyState === "complete"');
}
async function recarregar(nav) {
  await js(nav, 'window.__antes = true');
  await nav.eEsperar(() => nav.enviar('Page.reload', {}));
  await esperar(nav, '!window.__antes && Boolean(window.__bichinho)');
}
async function subir(t, { conversar } = {}) {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({
    chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null,
    conversar: conversar || (async () => ({ texto: '', historico: [] })),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  return s;
}
/** O reconhecedor n "ouve": a lista inteira de frases [texto, final?] e de qual mudou (como o Chrome manda). */
const ouvir = (nav, n, frases, desde = 0) => js(nav, `window.__reconhecedores[${n}].onresult({ resultIndex: ${desde}, results: ${q(frases)}.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })) })`);
const respostas = (nav) => js(nav, 'document.querySelectorAll("#falas .fala.ia").length');
const SAUDADE = ['Você voltou! Que saudade!', 'Oba, você voltou!'];

test('bichinho no navegador: o Tuim desenhado, a animação que nunca se repete, digitar muda o assunto, as ações, o piso (nunca morre), dormir e acordar, e recarregar continua de onde parou', { skip: pular, timeout: 180000 }, async (t) => {
  const s = await subir(t);
  const nav = await abrir(s.endereco('/bichinho'), { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await esperar(nav, 'Boolean(window.__bichinho)');
  // novo: o cumprimento com o nome de fábrica, e já guardado neste navegador
  assert.equal(await texto(nav, 'balao'), 'Oi! Eu sou Mestre Supremo. Toque em Personalizar para me dar outro nome.');
  assert.equal(await texto(nav, 'subtitulo'), 'Mestre Supremo · Tuim · nível 1');
  assert.equal(await js(nav, 'document.title'), 'Gemini Code — Mestre Supremo (bichinho)');
  assert.match(await texto(nav, 'humor'), /^Mestre Supremo está radiante\. Está ótimo/);
  const lido = N.lerGuardado(await guardado(nav), Date.now());
  assert.equal(lido.novo, false);
  assert.equal(lido.estado.nomeDaIA, 'Mestre Supremo');
  // o desenho: só formas do núcleo, escondido do leitor de tela (o botão tem o nome "Fazer carinho")
  const desenho = await js(nav, `(() => { const svg = document.querySelector('#btn-tuim svg'); const g = svg.querySelector('g.tuim');
    return { svg: svg.getAttribute('class'), g: g.getAttribute('class'), formas: g.querySelectorAll('*').length, oculto: svg.getAttribute('aria-hidden'), nome: document.getElementById('btn-tuim').getAttribute('aria-label') }; })()`);
  assert.match(desenho.svg, /^tuim-svg cor-verde paleta-[a-z]+$/);
  assert.match(desenho.g, /^tuim corpo-[a-z-]+ vel-(lenta|normal|rapida)$/);
  assert.ok(desenho.formas > 10, `${desenho.formas} formas`);
  assert.equal(desenho.oculto, 'true');
  assert.equal(desenho.nome, 'Fazer carinho');

  // a animação nunca se repete em seguida, e varia de verdade
  const chaves = await js(nav, '(() => { const b = window.__bichinho; const r = []; for (let i = 0; i < 40; i++) { b.tocar("ocioso"); r.push(b.est.anim.chave); } return r; })()');
  for (let i = 1; i < chaves.length; i++) assert.notEqual(chaves[i], chaves[i - 1], `a animação ${i} repetiu a anterior`);
  assert.ok(new Set(chaves).size >= 30, `só ${new Set(chaves).size} animações diferentes em 40`);
  assert.ok(N.totalDeCombinacoes() > 500000);

  // digitando: ele presta atenção, e o assunto do que está escrito já muda o jeito dele
  const escrever = (v) => js(nav, `(() => { const c = document.getElementById('texto'); c.value = ${q(v)}; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await escrever('Viu o gol do time ontem?');
  assert.equal(await js(nav, 'window.__bichinho.est.modo'), 'digitando');
  assert.equal(await js(nav, 'window.__bichinho.est.temaAoVivo'), 'esporte');
  await escrever('');
  assert.equal(await js(nav, 'window.__bichinho.est.modo'), 'ocioso');
  assert.equal(await js(nav, 'window.__bichinho.est.temaAoVivo'), '');

  // as ações: carinho, comida (de barriga cheia ele recusa), brincar, e o nível que sobe
  const e0 = await estado(nav);
  await clicar(nav, 'btn-tuim');
  let e = await estado(nav);
  assert.equal(e.carinhos, 1);
  assert.equal(e.xp, 1);
  assert.ok(Math.abs(e.alegria - Math.min(100, e0.alegria + 8)) < 0.5);
  assert.ok(['Hihi, que bom!', 'Gostei!', 'Mais um pouquinho?'].includes(await texto(nav, 'balao')));
  await clicar(nav, 'btn-comer');
  e = await estado(nav);
  assert.equal(e.fome, 100);
  assert.equal(e.refeicoes, 1);
  assert.equal(await js(nav, 'document.getElementById("b-fome").getAttribute("aria-valuetext")'), '100 de 100');
  await clicar(nav, 'btn-comer');
  assert.equal(await texto(nav, 'balao'), 'Estou de barriga cheia!');
  assert.equal((await estado(nav)).refeicoes, 1, 'recusar não conta');
  await clicar(nav, 'btn-brincar');
  await clicar(nav, 'btn-brincar');
  e = await estado(nav);
  assert.equal(e.brincadeiras, 2);
  assert.equal(e.xp, 13);
  assert.equal(await texto(nav, 'balao'), 'Subi para o nível 2!');
  assert.equal(await texto(nav, 'status'), 'Mestre Supremo subiu para o nível 2!');
  assert.equal(await texto(nav, 'subtitulo'), 'Mestre Supremo · Tuim · nível 2');

  // longe por mil horas, e por três anos: tudo para no piso (ele nunca adoece nem morre) e a volta é com saudade
  const longe = await js(nav, 'JSON.parse(JSON.stringify(window.__bichinho.avancar(1000)))');
  assert.equal(longe.saudade, true);
  e = await estado(nav);
  assert.deepEqual([e.fome, e.energia, e.alegria], [N.PISO, N.PISO, N.PISO + 10]);
  assert.match(await texto(nav, 'humor'), /^Mestre Supremo está com fome\. Que tal dar comida\?$/);
  await js(nav, 'window.__bichinho.avancar(24 * 365 * 3)');
  e = await estado(nav);
  assert.deepEqual([e.fome, e.energia, e.alegria], [N.PISO, N.PISO, N.PISO + 10], 'nem depois de anos');
  assert.equal(e.xp, 13, 'o que ele aprendeu fica');
  await clicar(nav, 'btn-brincar');
  assert.equal(await texto(nav, 'balao'), 'Estou cansado demais para brincar… vamos descansar?');

  // dormir: dormindo, não come; dez horas depois acorda sozinho, descansado
  await clicar(nav, 'btn-dormir');
  assert.equal((await estado(nav)).dormindo, true);
  assert.equal(await texto(nav, 'btn-dormir'), 'Acordar');
  assert.match(await texto(nav, 'humor'), /^Mestre Supremo está dormindo\./);
  await clicar(nav, 'btn-comer');
  assert.equal(await texto(nav, 'balao'), 'Zzz… estou dormindo. Toque em Acordar primeiro.');
  const sono = await js(nav, 'JSON.parse(JSON.stringify(window.__bichinho.avancar(10)))');
  assert.equal(sono.acordou, true);
  e = await estado(nav);
  assert.equal(e.dormindo, false);
  assert.equal(e.energia, 100);
  assert.equal(await texto(nav, 'btn-dormir'), 'Dormir');

  // recarregar: continua de onde parou (não começa outro)
  const antes = await estado(nav);
  await recarregar(nav);
  const depois = await estado(nav);
  for (const k of ['nomeDaIA', 'xp', 'fome', 'energia', 'alegria', 'dormindo', 'carinhos', 'refeicoes', 'brincadeiras', 'criadoEm']) assert.deepEqual(depois[k], antes[k], k);
  assert.notEqual(await texto(nav, 'balao'), 'Oi! Eu sou Mestre Supremo. Toque em Personalizar para me dar outro nome.');
  assert.equal(await texto(nav, 'subtitulo'), 'Mestre Supremo · Tuim · nível 2');

  // a página fechada por sete horas (ele nasceu há um mês): o tempo passou para ele também, e ele comemora a volta
  await ir(nav, s.endereco('/estudo'));
  await js(nav, `(() => { const x = JSON.parse(localStorage.getItem(${q(N.CHAVE_LOCAL)})); x.criadoEm = Date.now() - 30 * 24 * 3600 * 1000; x.vistoEm = Date.now() - 7 * 3600 * 1000; localStorage.setItem(${q(N.CHAVE_LOCAL)}, JSON.stringify(x)); })()`);
  await ir(nav, s.endereco('/bichinho'));
  await esperar(nav, 'Boolean(window.__bichinho)');
  assert.ok(SAUDADE.includes(await texto(nav, 'balao')), await texto(nav, 'balao'));
  e = await estado(nav);
  assert.equal(e.xp, 13);
  assert.ok(Math.abs(e.energia - (100 - 3 * 7)) < 0.5, `energia ${e.energia}`);
  assert.equal(await js(nav, 'document.documentElement.scrollWidth <= 390'), true, 'nada sai para o lado no celular');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('bichinho no navegador: personalizar (o nome que não serve e o cancelar), levar para outro aparelho pelo código e o guardado estragado', { skip: pular, timeout: 180000 }, async (t) => {
  const s = await subir(t);
  const nav = await abrir(s.endereco('/bichinho'));
  t.after(() => nav.fechar());
  await esperar(nav, 'Boolean(window.__bichinho)');

  // um nome que não serve: o diálogo fica aberto, com o motivo e o foco no campo
  await clicar(nav, 'btn-personalizar');
  await esperar(nav, 'document.getElementById("dlg-personalizar").open');
  assert.equal(await js(nav, 'document.getElementById("p-nome").value'), 'Mestre Supremo');
  assert.equal(await js(nav, 'document.getElementById("p-aparelho").value'), 'Tuim');
  assert.equal(await js(nav, 'document.getElementById("p-cor").options.length'), Object.keys(N.CORES).length);
  await valor(nav, 'p-nome', 'Mestre!');
  await botaoDo(nav, 'dlg-personalizar', 'salvar');
  await esperar(nav, '!document.getElementById("p-erro").hidden');
  assert.match(await texto(nav, 'p-erro'), /^O nome da IA não serve: use letras ou números \(até 32/);
  assert.equal(await aberto(nav, 'dlg-personalizar'), true);
  assert.equal(await js(nav, 'document.activeElement.id'), 'p-nome');
  assert.equal((await estado(nav)).nomeDaIA, 'Mestre Supremo', 'nada mudou');
  // agora certo: o nome, o aparelho, a cor e o enfeite
  await valor(nav, 'p-nome', 'Zé Pipoca');
  await valor(nav, 'p-aparelho', 'PC do quarto');
  await valor(nav, 'p-cor', 'azul');
  await valor(nav, 'p-enfeite', 'coroa');
  await responder(nav, 'dlg-personalizar', 'salvar');
  await esperar(nav, 'window.__bichinho.est.estado.nomeDaIA === "Zé Pipoca"'); // o "close" chega numa tarefa depois
  let e = await estado(nav);
  assert.deepEqual([e.nomeDaIA, e.nomeDoAparelho, e.cor, e.enfeite], ['Zé Pipoca', 'PC do quarto', 'azul', 'coroa']);
  assert.equal(await texto(nav, 'subtitulo'), 'Zé Pipoca · PC do quarto · nível 1');
  assert.equal(await texto(nav, 'balao'), 'Agora eu sou Zé Pipoca!');
  assert.match(await js(nav, 'document.querySelector("#btn-tuim svg").getAttribute("class")'), /\bcor-azul\b/);
  assert.equal(await js(nav, 'Boolean(document.querySelector("#btn-tuim .enfeite-coroa"))'), true);
  assert.equal(await js(nav, 'document.getElementById("chk-nome").parentElement.textContent'), 'Chamar pelo nome (“Zé Pipoca”)');
  assert.equal(N.lerGuardado(await guardado(nav), Date.now()).estado.nomeDaIA, 'Zé Pipoca', 'guardado');
  // cancelar não muda nada
  await clicar(nav, 'btn-personalizar');
  await esperar(nav, 'document.getElementById("dlg-personalizar").open');
  await valor(nav, 'p-nome', 'Outro Nome');
  await responder(nav, 'dlg-personalizar', 'cancelar');
  await dormir(300);
  assert.equal((await estado(nav)).nomeDaIA, 'Zé Pipoca');

  // levar: o código deste bichinho; o lixo é recusado (o diálogo fica aberto)
  await clicar(nav, 'btn-tuim'); // cresceu um pouco aqui: trocar por outro vai pedir o segundo toque
  await clicar(nav, 'btn-levar');
  await esperar(nav, 'document.getElementById("dlg-levar").open');
  const codigo = await js(nav, 'document.getElementById("l-codigo").value');
  assert.match(codigo, /^tuim1\.[A-Za-z0-9_-]+$/);
  const doCodigo = N.deCodigo(codigo, Date.now());
  assert.deepEqual([doCodigo.nomeDaIA, doCodigo.nomeDoAparelho, doCodigo.cor, doCodigo.xp], ['Zé Pipoca', 'PC do quarto', 'azul', 1]);
  for (const lixo of ['tuim1.!!!', 'oi', `tuim1.${'A'.repeat(5000)}`]) {
    await valor(nav, 'l-colar', lixo);
    await botaoDo(nav, 'dlg-levar', 'usar');
    await esperar(nav, '!document.getElementById("l-erro").hidden');
    assert.equal(await texto(nav, 'l-erro'), 'Este código não serve: copie o código inteiro do outro aparelho (começa com "tuim1.").');
    assert.equal(await aberto(nav, 'dlg-levar'), true);
  }
  // outro bichinho no lugar deste (que já cresceu): o primeiro toque só avisa; o segundo troca
  const outro = N.paraCodigo({ ...N.estadoNovo(Date.now() - 48 * 3600 * 1000), nomeDaIA: 'Bolinha', nomeDoAparelho: 'Celular', cor: 'rosa', xp: 100, vistoEm: Date.now() - 8 * 3600 * 1000 }, Date.now());
  await valor(nav, 'l-colar', outro);
  await botaoDo(nav, 'dlg-levar', 'usar');
  await esperar(nav, '/Toque de novo/.test(document.getElementById("l-erro").textContent)');
  assert.equal(await texto(nav, 'l-erro'), 'Isto troca Zé Pipoca (nível 1) deste aparelho por Bolinha (nível 4). Se quiser guardar o de agora, copie o código de cima antes. Toque de novo em "Usar este código" para trocar.');
  assert.equal((await estado(nav)).nomeDaIA, 'Zé Pipoca', 'o primeiro toque não troca');
  await responder(nav, 'dlg-levar', 'usar');
  await esperar(nav, 'window.__bichinho.est.estado.nomeDaIA === "Bolinha"');
  e = await estado(nav);
  assert.deepEqual([e.nomeDaIA, e.nomeDoAparelho, e.cor, e.xp], ['Bolinha', 'Celular', 'rosa', 100]);
  assert.equal(await texto(nav, 'balao'), 'Oi! Sou Bolinha, continuando de onde parei.');
  assert.equal(await texto(nav, 'status'), 'Pronto: Bolinha (nível 4) agora mora neste navegador também.');
  assert.ok(e.alegria > 80 - 2.5 * 8, 'oito horas longe: passou o tempo e veio a alegria da volta');

  // outro navegador (outro aparelho): colar o código continua de onde parou, sem servidor no meio
  await clicar(nav, 'btn-levar');
  await esperar(nav, 'document.getElementById("dlg-levar").open');
  const deBolinha = await js(nav, 'document.getElementById("l-codigo").value');
  await responder(nav, 'dlg-levar', 'fechar');
  const outroNav = await abrir(s.endereco('/bichinho'), { largura: 390, altura: 844, celular: true });
  t.after(() => outroNav.fechar());
  await esperar(outroNav, 'Boolean(window.__bichinho)');
  assert.equal((await estado(outroNav)).nomeDaIA, 'Mestre Supremo', 'um navegador novo começa com um bichinho novo');
  await clicar(outroNav, 'btn-levar');
  await esperar(outroNav, 'document.getElementById("dlg-levar").open');
  await valor(outroNav, 'l-colar', deBolinha);
  await responder(outroNav, 'dlg-levar', 'usar'); // o de lá ainda não cresceu: troca no primeiro toque
  await esperar(outroNav, 'window.__bichinho.est.estado.nomeDaIA === "Bolinha"');
  const la = await estado(outroNav);
  assert.deepEqual([la.nomeDaIA, la.xp, la.criadoEm], ['Bolinha', 100, e.criadoEm]);
  assert.equal(N.lerGuardado(await guardado(outroNav), Date.now()).estado.nomeDaIA, 'Bolinha');

  // o guardado estragado (de outra versão): a cópia à parte, um novo no lugar, e o aviso
  await ir(outroNav, s.endereco('/estudo'));
  await js(outroNav, `localStorage.setItem(${q(N.CHAVE_LOCAL)}, '{"v":99,"nomeDaIA":"Bolinha"}')`);
  await ir(outroNav, s.endereco('/bichinho'));
  await esperar(outroNav, 'Boolean(window.__bichinho)');
  assert.equal(await texto(outroNav, 'status'), 'O bichinho guardado neste navegador não abriu (estragado ou de outra versão): guardei uma cópia à parte e comecei um novo.');
  assert.equal(await js(outroNav, `localStorage.getItem(${q(`${N.CHAVE_LOCAL}-estragado`)})`), '{"v":99,"nomeDaIA":"Bolinha"}');
  assert.equal((await estado(outroNav)).nomeDaIA, 'Mestre Supremo');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
  assert.deepEqual(await js(outroNav, 'window.__erros'), []);
});

test('bichinho no navegador: a conversa (a instrução do companheiro, o assunto, falar a resposta, a chave colada) e chamar pelo nome com a voz do navegador', { skip: pular, timeout: 180000 }, async (t) => {
  const vistos = [];
  let resposta = 'Golaço! Eu vi tudo.';
  const s = await subir(t, {
    conversar: async (txt, op) => {
      vistos.push({ texto: txt, instrucao: op.instrucaoExtra });
      op.onText(resposta);
      return { texto: resposta, historico: [...op.historico, { role: 'user', parts: [{ text: txt }] }, { role: 'model', parts: [{ text: resposta }] }] };
    },
  });
  // pelo link do chat: a chave da conversa vai junto
  const nav = await abrir(s.endereco('/chat'), { voz: true });
  t.after(() => nav.fechar());
  await esperar(nav, 'document.readyState === "complete" && Boolean(document.getElementById("btn-bichinho"))');
  await js(nav, 'window.__antes = true; document.getElementById("btn-bichinho").click()');
  await esperar(nav, '!window.__antes && location.pathname === "/bichinho" && Boolean(window.__bichinho)');
  assert.equal(await js(nav, 'location.hash'), '', 'a página tira a chave do endereço');
  assert.equal(await oculto(nav, 'btn-mic'), false, 'com reconhecimento de voz, o microfone');
  assert.equal(await oculto(nav, 'linha-nome'), false, 'e o "Chamar pelo nome"');
  assert.deepEqual(await js(nav, 'window.__reconhecedores.length'), 0, 'ninguém escuta antes de a pessoa ligar');

  // escrevendo: a pergunta vai como veio, com a instrução do companheiro; a resposta no balão e na conversa
  await valor(nav, 'texto', 'Viu o gol do time ontem?');
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await esperar(nav, '!window.__bichinho.est.ocupado && document.querySelectorAll("#falas .fala.ia").length === 1');
  assert.equal(vistos[0].texto, 'Viu o gol do time ontem?');
  assert.match(vistos[0].instrucao, /que se chama "Mestre Supremo"/);
  assert.match(vistos[0].instrucao, /O assunto da conversa: esporte\./);
  assert.match(vistos[0].instrucao, /Pode usar um emoji/);
  assert.equal(await texto(nav, 'balao'), 'Golaço! Eu vi tudo.');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll("#falas li")].map((l) => [l.className, l.textContent])'),
    [['fala ia', 'Golaço! Eu vi tudo.'], ['fala voce', 'Viu o gol do time ontem?']]);
  let e = await estado(nav);
  assert.deepEqual([e.tema, e.conversas, e.xp], ['esporte', 1, 3]);
  assert.match(await texto(nav, 'humor'), /Assunto: esporte\.$/);
  assert.deepEqual(await js(nav, 'window.__falas'), [], 'sem "Falar as respostas", nada é falado');

  // "Falar as respostas": a resposta na voz do navegador (e a preferência guardada)
  resposta = 'Corri muito hoje.';
  await clicar(nav, 'chk-falar');
  await valor(nav, 'texto', 'E a corrida?');
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await esperar(nav, 'window.__falas.join(" ").includes("Corri muito hoje")');
  assert.equal(await js(nav, 'window.__bichinho.est.modo'), 'falando');
  await js(nav, 'window.__ultimaFala.dispatchEvent(new Event("end"))');
  await esperar(nav, 'window.__bichinho.est.modo === "ocioso"');
  await clicar(nav, 'chk-falar');
  assert.deepEqual(JSON.parse(await js(nav, `localStorage.getItem(${q(`${N.CHAVE_LOCAL}-pref`)})`)), { falar: false, nome: false });

  // uma chave colada: o servidor recusa (409), a página diz o que fazer e o texto volta para o campo
  const CHAVE_FALSA = `minha chave de teste: ${'AI'}za${'Xy1_-'.repeat(7)}`;
  await valor(nav, 'texto', CHAVE_FALSA);
  await js(nav, 'document.getElementById("form").requestSubmit()');
  await esperar(nav, 'document.querySelectorAll("#falas .fala.erro").length === 1');
  assert.match(await js(nav, 'document.querySelector("#falas .fala.erro").textContent'), /^Não deu: Sua mensagem parece ter uma chave \(.+\)\. Guarde no cofre de segredos e mande só o nome, ou tire a chave\. Mande pelo chat, que oferece o que fazer com a chave\.$/);
  assert.equal(await js(nav, 'document.getElementById("texto").value'), CHAVE_FALSA, 'a pessoa não perde o que escreveu');
  assert.equal(vistos.length, 2, 'a chave não chegou à IA');
  await valor(nav, 'texto', '');

  // chamar pelo nome: liga, escuta contínua em português e o aviso honesto
  await clicar(nav, 'chk-nome');
  await esperar(nav, 'window.__reconhecedores.length === 1 && !document.getElementById("aviso-voz").hidden');
  assert.deepEqual(await js(nav, '({ c: window.__reconhecedores[0].continuous, l: window.__reconhecedores[0].lang, p: window.__reconhecedores[0].interimResults })'), { c: true, l: 'pt-BR', p: false });
  assert.match(await texto(nav, 'aviso-voz'), /^Escutando o nome “Mestre Supremo”: fale o nome[\s\S]*com esta página aberta e a tela ligada[\s\S]*serviço online do Google/);
  assert.deepEqual(JSON.parse(await js(nav, `localStorage.getItem(${q(`${N.CHAVE_LOCAL}-pref`)})`)), { falar: false, nome: true });
  // sem o nome, nada vai (a conversa da sala não sai daqui)
  await ouvir(nav, 0, [['que dia bonito hoje', true]]);
  await dormir(300);
  assert.equal(vistos.length, 2);
  // o nome e a pergunta na mesma frase: a pergunta sem o nome, por voz (e a resposta falada)
  resposta = 'Paris é a capital da França.';
  await ouvir(nav, 0, [['que dia bonito hoje', true], ['Mestre Supremo qual é a capital da França', true]], 1);
  await esperar(nav, 'window.__falas.join(" ").includes("Paris")');
  assert.equal(vistos[2].texto, 'qual é a capital da França');
  assert.match(vistos[2].instrucao, /A pessoa está falando por voz e ouve a resposta/);
  assert.equal(await js(nav, 'window.__reconhecedores[0].parado'), 'abort', 'a escuta para durante a conversa (não ouve a própria resposta)');
  await dormir(700);
  assert.equal(await js(nav, 'window.__reconhecedores.length'), 1, 'enquanto fala, ninguém escuta');
  await js(nav, 'window.__ultimaFala.dispatchEvent(new Event("end"))');
  await esperar(nav, 'window.__reconhecedores.length === 2', 5000);

  // só o nome: ele avisa que está ouvindo e a próxima frase é a pergunta
  resposta = 'Era uma vez um passarinho.';
  await ouvir(nav, 1, [['Mestre Supremo', true]]);
  await esperar(nav, 'document.getElementById("balao").textContent === "Oi! Pode falar."');
  assert.equal(await js(nav, 'window.__bichinho.est.modo'), 'ouvindo');
  assert.equal(await texto(nav, 'status'), 'Mestre Supremo está ouvindo: pode falar.');
  await ouvir(nav, 1, [['Mestre Supremo', true], ['me conta uma história', true]], 1);
  await esperar(nav, 'window.__falas.join(" ").includes("passarinho")');
  assert.equal(vistos[3].texto, 'me conta uma história');
  await js(nav, 'window.__ultimaFala.dispatchEvent(new Event("end"))');
  await esperar(nav, 'window.__reconhecedores.length === 3', 5000);
  // o nome de novo durante a espera: a pergunta vai sem o nome
  resposta = 'Agora são três horas.';
  await ouvir(nav, 2, [['Mestre Supremo', true]]);
  await esperar(nav, 'document.getElementById("balao").textContent === "Oi! Pode falar."');
  await ouvir(nav, 2, [['Mestre Supremo', true], ['Mestre Supremo que horas são', true]], 1);
  await esperar(nav, 'window.__falas.join(" ").includes("três horas")');
  assert.equal(vistos[4].texto, 'que horas são');
  await js(nav, 'window.__ultimaFala.dispatchEvent(new Event("end"))');
  await esperar(nav, 'window.__reconhecedores.length === 4', 5000);
  // a espera acaba: depois dela, uma frase sem o nome não vai
  await ouvir(nav, 3, [['Mestre Supremo', true]]);
  await esperar(nav, 'window.__bichinho.est.modo === "ouvindo"');
  await js(nav, 'window.__bichinho.avancar(0.01)'); // 36 segundos depois
  await ouvir(nav, 3, [['Mestre Supremo', true], ['abre a geladeira', true]], 1);
  await dormir(300);
  assert.equal(vistos.length, 5, 'a espera acabou: a frase sem o nome ficou aqui');

  // o reconhecimento recusa (o site já tem o microfone): desliga, com o motivo
  await js(nav, 'window.__reconhecedores[3].onerror({ error: "not-allowed" })');
  await esperar(nav, '!document.getElementById("chk-nome").checked');
  assert.match(await texto(nav, 'aviso-voz'), /^O reconhecimento de voz recusou: O site já tem o microfone/);
  assert.deepEqual(JSON.parse(await js(nav, `localStorage.getItem(${q(`${N.CHAVE_LOCAL}-pref`)})`)), { falar: false, nome: false });
  assert.equal(await js(nav, 'window.__bichinho.est.escuta'), null);

  // o ditado pelo microfone: o que vai sendo ouvido aparece no campo; tocar de novo confere e manda por voz
  resposta = 'Anotado!';
  const n = await js(nav, 'window.__reconhecedores.length');
  await clicar(nav, 'btn-mic');
  await esperar(nav, `window.__reconhecedores.length === ${n + 1} && document.getElementById("btn-mic").getAttribute("aria-pressed") === "true"`);
  assert.equal(await js(nav, `window.__reconhecedores[${n}].interimResults`), true);
  await ouvir(nav, n, [['compra pão', false]]);
  assert.equal(await js(nav, 'document.getElementById("texto").value'), 'compra pão');
  await ouvir(nav, n, [['compra pão amanhã', true]]);
  await clicar(nav, 'btn-mic');
  await esperar(nav, 'window.__falas.join(" ").includes("Anotado")');
  assert.equal(vistos[5].texto, 'compra pão amanhã');
  assert.match(vistos[5].instrucao, /falando por voz/);
  assert.equal(await js(nav, 'document.getElementById("btn-mic").getAttribute("aria-pressed")'), 'false');
  assert.equal(await respostas(nav), 6, JSON.stringify(await js(nav, '[...document.querySelectorAll("#falas li")].map((l) => l.className + ": " + l.textContent)')) + JSON.stringify(vistos.map((v) => v.texto)));
  e = await estado(nav);
  assert.equal(e.conversas, 7, 'a mensagem com a chave também conta: ele ouviu (só não foi para a IA)');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
