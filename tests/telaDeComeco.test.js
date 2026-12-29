'use strict';
// v0.112.0: a tela de começo do chat, num navegador de verdade (a versão web e o site do celular). O que precisa valer:
//   - ela cumprimenta pela hora do aparelho;
//   - sem a chave, o pedido dela fica no alto, com o botão "Salvar e começar" à vista sem rolar no celular, e os atalhos
//     são só os que funcionam sem a chave; com ela, o cartão sai sozinho e os atalhos mudam;
//   - "Colar" põe a chave no campo com um toque (e, sem permissão, diz o que fazer);
//   - um atalho que é um pedido só escreve o começo: nada sai sem a pessoa mandar, e o que ela já escreveu não se perde;
//   - todo atalho abre uma página que existe; com uma conversa na tela, a de começo some, e na nova ela volta.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-comeco-'));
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

const CHAVE = `AI${'za'}${'Tq7_-'.repeat(7)}`; // de mentira
// a lista de modelos (o que confere uma chave) é a única coisa que a página pede; nada sai para a internet
const GOOGLE_FALSO = `
window.__pedidos = [];
const deVerdade = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url && url.url ? url.url : url);
  if (u.startsWith(location.origin) || u.startsWith('/')) return deVerdade(url, init);
  window.__pedidos.push(u);
  return new Response(JSON.stringify({ models: [{ name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] }] }), { status: 200, headers: { 'content-type': 'application/json' } });
};
`;
const naTela = '[...document.querySelectorAll("#atalhos > li")].filter((li) => li.getBoundingClientRect().width > 0)';
const visiveis = `${naTela}.map((li) => li.textContent.trim())`;
const enderecos = `${naTela}.map((li) => li.querySelector("a")).filter(Boolean).map((a) => a.getAttribute("href"))`;

async function navegador(t) {
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: GOOGLE_FALSO });
  return { nav, ses: A.criarSessao(nav) };
}
/** Um fuso em que agora são cerca de `hora` horas (Etc/GMT+3 é 3 horas A MENOS que a de Londres). */
function fusoCom(hora) {
  const falta = ((hora - new Date().getUTCHours() + 36) % 24) - 12; // de -12 a +11
  return falta === 0 ? 'Etc/GMT' : `Etc/GMT${falta > 0 ? '-' : '+'}${Math.abs(falta)}`;
}

test('tela de começo, versão web: a saudação da hora, a chave à vista, os atalhos que já funcionam, "Colar", e o que muda com a chave', { skip: pular, timeout: 120000 }, async (t) => {
  const web = require('../src/webCommands');
  const s = web.criarServidor();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => s.close());
  const base = `http://127.0.0.1:${s.address().port}`;
  const { nav, ses } = await navegador(t);
  await ses.emular(A.TELAS.celular, 'light');

  // a saudação segue o relógio do aparelho
  for (const [hora, saudacao] of [[9, 'Bom dia'], [15, 'Boa tarde'], [22, 'Boa noite'], [3, 'Boa noite']]) {
    await nav.enviar('Emulation.setTimezoneOverride', { timezoneId: fusoCom(hora) });
    await ses.abrir(`${base}/`, { espera: 0 });
    assert.equal(await ses.js('document.getElementById("vazio-titulo").innerText.trim()'), `${saudacao}! Como posso ajudar?`, `às ${hora}h`);
  }

  // sem a chave: o cartão no alto, e o botão dele aparece sem rolar (acima da caixa de escrever)
  await ses.esperar('!document.getElementById("vazio-chave").hidden && Boolean(document.querySelector("#vazio-chave .chave-campo"))');
  assert.equal(await ses.js('document.querySelector("#lista .msg-chave, #mensagens .msg-chave") === null'), true, 'sem conversa, o cartão não entra no meio das mensagens');
  assert.equal(await ses.js(`(() => {
    const b = [...document.querySelectorAll('#vazio-chave button')].find((x) => x.textContent === 'Salvar e começar').getBoundingClientRect();
    const caixa = document.getElementById('form').getBoundingClientRect();
    return b.top >= 0 && b.bottom <= caixa.top;
  })()`), true, 'o botão "Salvar e começar" aparece sem rolar no celular');
  assert.equal(await ses.js('document.querySelector(".sugestoes").hidden'), true, 'as sugestões precisam da IA');
  assert.deepEqual(await ses.js(visiveis), ['Estudar', 'Design', 'Música', 'Editar vídeo', 'Xadrez', 'Treino', 'Oficina', 'Todas']);
  assert.match(await ses.js('document.getElementById("atalhos-titulo").textContent'), /sem a chave/);
  const semChave = await ses.js(enderecos);

  // "Colar": com a permissão, a chave entra no campo; sem ela, a página diz o que fazer
  await ses.js('Object.defineProperty(navigator.clipboard, "readText", { configurable: true, value: async () => { throw new DOMException("negado", "NotAllowedError"); } }); document.querySelector(".chave-colar").click()');
  await ses.esperar('/segure e escolha "Colar"/.test(document.querySelector(".chave-estado").textContent)');
  await ses.js(`Object.defineProperty(navigator.clipboard, "readText", { configurable: true, value: async () => ${JSON.stringify(`  ${CHAVE}\n`)} }); document.querySelector(".chave-colar").click()`);
  await ses.esperar('/^Colada/.test(document.querySelector(".chave-estado").textContent)');
  assert.equal(await ses.js('document.querySelector(".chave-campo").value'), CHAVE, 'sem os espaços em volta');
  assert.equal(await ses.js('document.querySelector(".chave-campo").type'), 'password');
  assert.deepEqual(await ses.js('window.__pedidos'), [], 'colar não manda nada: quem manda é o botão');

  // guardada, o cartão conta e sai sozinho; as sugestões e os outros atalhos entram
  await ses.js('[...document.querySelectorAll("#vazio-chave button")].find((b) => b.textContent === "Salvar e começar").click()');
  await ses.esperar('/^Pronto!/.test((document.querySelector(".chave-estado") || {}).textContent || "")');
  assert.equal(await ses.js('document.querySelector(".chave-campo").value'), '', 'a chave não fica na página');
  await ses.esperar('document.getElementById("vazio-chave").hidden && !document.querySelector(".sugestoes").hidden');
  assert.equal(await ses.js('document.querySelector("#vazio-chave .chave") === null'), true);
  assert.deepEqual(await ses.js(visiveis), ['Voz ao vivo', 'Criar imagem', 'Estudar', 'Criar site', 'Design', 'Música', 'Editar vídeo', 'Todas']);
  assert.equal(await ses.js('document.getElementById("atalhos-titulo").textContent'), 'Ou vá direto para');

  // o atalho que é um pedido só escreve o começo; o que já estava escrito fica
  const criarImagem = '[...document.querySelectorAll(".atalho")].find((b) => b.dataset.pedido).click()';
  const pedidosAntes = await ses.js('window.__pedidos.length');
  await ses.js(criarImagem);
  assert.deepEqual(await ses.js('(() => { const t = document.getElementById("texto"); return [t.value, document.activeElement === t, t.selectionStart]; })()'), ['Cria uma imagem de ', true, 'Cria uma imagem de '.length]);
  await ses.js(`document.getElementById("texto").value = "o que eu já tinha escrito"; ${criarImagem}`);
  assert.equal(await ses.js('document.getElementById("texto").value'), 'o que eu já tinha escrito');
  assert.equal(await ses.js('window.__pedidos.filter((u) => /generateContent/i.test(u)).length'), 0, 'nada saiu sem a pessoa mandar');
  assert.ok(await ses.js('window.__pedidos.length') >= pedidosAntes);

  // todo atalho abre uma página que a versão web serve
  for (const e of new Set([...semChave, ...(await ses.js(enderecos))])) {
    const r = await fetch(`${base}${e.split('#')[0]}`);
    assert.equal(r.status, 200, `o atalho ${e}`);
    assert.match(r.headers.get('content-type') || '', /html/, e);
  }
  // no computador, os oito numa linha só, sem rolar para o lado
  await ses.emular(A.TELAS.computador, 'dark');
  await ses.abrir(`${base}/`);
  assert.deepEqual(await ses.js(`(() => { const l = ${naTela}; return [l.length, new Set(l.map((li) => Math.round(li.getBoundingClientRect().top))).size]; })()`), [8, 1]);
  assert.deepEqual(await ses.problemas(), []);
});

test('tela de começo, no site do celular: os atalhos do aparelho, a conversa que a tira da tela e a nova que a traz de volta', { skip: pular, timeout: 90000 }, async (t) => {
  const site = require('../src/site/servidor');
  let configurada = false;
  const s = site.criarServidorSite({
    conversar: async (texto, { historico, onText }) => { onText('Oi!'); return { texto: 'Oi!', historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'Oi!' }] }] }; },
    pasta: HOME, ouvirNoAparelho: null, melhorarPadrao: () => false,
    chaves: { estado: () => ({ configurada, precisa: !configurada }), protegida: () => false, validar: async () => ({ valida: true, conferida: true }), salvar: () => { configurada = true; } },
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const { ses } = await navegador(t);
  await ses.emular(A.TELAS.celular, 'dark');
  await ses.abrir(s.endereco('/chat'));
  await ses.esperar('!document.getElementById("vazio-chave").hidden');
  assert.deepEqual(await ses.js(visiveis), ['Estudar', 'Design', 'Música', 'Xadrez', 'Treino', 'Bichinho', 'Bíblia', 'Todas']);
  const semChave = await ses.js(enderecos);
  assert.deepEqual(await ses.problemas(), [], 'a tela de começo sem a chave passa na auditoria');

  await ses.js(`document.querySelector(".chave-campo").value = ${JSON.stringify(CHAVE)}; document.querySelector(".chave").requestSubmit()`);
  await ses.esperar('document.getElementById("vazio-chave").hidden && !document.querySelector(".sugestoes").hidden');
  const comChave = await ses.js(visiveis);
  assert.ok(comChave.includes('Modo voz') && comChave.includes('Meu dia') && comChave.includes('Criar imagem'), String(comChave));
  assert.ok(!comChave.some((n) => /Voz ao vivo|Criar site|Editar vídeo/.test(n)), 'o que é só da versão web não aparece');
  const porta = s.servidor.address().port;
  for (const e of new Set([...semChave, ...(await ses.js(enderecos))])) assert.equal((await fetch(`http://127.0.0.1:${porta}${e.split('#')[0]}`)).status, 200, `o atalho ${e}`);

  await ses.js('[...document.querySelectorAll(".sugestao")].find((b) => b.offsetParent).click()');
  await ses.esperar('document.body.innerText.includes("Oi!")');
  assert.equal(await ses.js('document.getElementById("vazio").hidden'), true, 'com uma conversa, a tela de começo sai');
  await ses.js('document.getElementById("btn-nova").click()');
  await ses.esperar('!document.getElementById("vazio").hidden');
  assert.equal(await ses.js('document.getElementById("vazio-chave").hidden'), true, 'a chave já está guardada: nada pede de novo');
});
