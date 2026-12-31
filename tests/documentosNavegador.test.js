'use strict';
// v0.116.0 — os documentos no chat num Chrome/Chromium de verdade:
//   - no site do aparelho: escolher, a senha de um PDF no próprio cartão, as ideias que só escrevem na caixa, o que a IA recebe, o cartão
//     na conversa, baixar, recarregar, e a página inteira conferida no celular pequeno, no computador e nos dois temas;
//   - na versão web: o mesmo sem servidor (o navegador lê o arquivo), um comprido em partes com a ferramenta que procura nele, a chave que
//     sai do texto, o cofre cifrado e a conversa apagada com os documentos dela;
//   - nos aliados da versão web: o documento vira a base de um aliado.
const { CHROME, pular, PRONTO, abrir, servir, ir, js, esperar, guardarChave, escolherArquivos, fila, streams, respostas, lerLoja } = require('./webDeMentira');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const wc = require('../src/webCommands');
const { Navegador } = require('../src/navegador');
const { criarSessao, dormir, TELAS } = require('./auditoriaPagina');
const F = require('./fixtures/documentosFalsos');

const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-docnav-'));
test.after(() => fs.rmSync(PASTA, { recursive: true, force: true }));
const grava = (nome, dado) => { const p = path.join(PASTA, nome); fs.writeFileSync(p, dado); return p; };
const CHAVE_FALSA = `${'AI'}za${'SyFALSA'}${'0'.repeat(28)}`; // (não é de ninguém)
const SENHA = 'abra-FALSA'; // (a do PDF de teste)
const FOTOS = process.env.GC_FOTOS; // (só para quem quer ver as telas: GC_FOTOS=pasta)
const foto = async (nav, nome) => { if (FOTOS) fs.writeFileSync(path.join(FOTOS, `${nome}.png`), Buffer.from((await nav.enviar('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };

const cofreFechado = () => F.pdf(['segredo'], { titulo: 'x', senha: { jeito: 'aes128', senha: SENHA } });
const bandeja = (nav) => js(nav, '[...document.querySelectorAll(".anexo")].map((a) => [a.dataset.estado, a.querySelector(".anexo-nome").textContent, a.querySelector(".anexo-estado").textContent])');
const prontos = (nav, n) => esperar(nav, `document.querySelectorAll(".anexo").length === ${n} && [...document.querySelectorAll(".anexo")].every((a) => ["pronto", "erro", "senha"].includes(a.dataset.estado))`, 60000);
const cartoes = (nav) => js(nav, '[...document.querySelectorAll(".midia-documento")].map((c) => [c.querySelector(".midia-nome").textContent, c.querySelector(".midia-info").textContent])');
const ideias = (nav) => js(nav, '[...document.querySelectorAll("#recebido-ideias button")].map((b) => b.textContent)');
const aviso = (nav) => js(nav, '(document.querySelector(".anexos-aviso") || {}).textContent || ""');
const digitarSenha = (nav, senha) => js(nav, `(() => { const f = document.querySelector('.anexo-senha'); f.querySelector('input').value = ${JSON.stringify(senha)}; f.requestSubmit(); })()`);
/** Manda o que está na caixa e espera a resposta acabar. */
async function mandar(nav, texto) {
  const antes = await js(nav, 'document.querySelectorAll(".msg-agente .acoes-msg:not([hidden])").length');
  await js(nav, `document.getElementById('texto').value = ${JSON.stringify(texto)}; document.getElementById('form').requestSubmit()`);
  await esperar(nav, `document.querySelectorAll(".msg-agente .acoes-msg:not([hidden])").length > ${antes} && ${PRONTO}`, 60000);
}
/** O que o "Baixar" do primeiro cartão entrega: [tipo, bytes]. */
async function baixar(nav) {
  await js(nav, `(() => { window.__baixado = null; const antes = URL.createObjectURL; URL.createObjectURL = (b) => { b.arrayBuffer().then((x) => { let s = ''; for (const c of new Uint8Array(x)) s += String.fromCharCode(c); window.__baixado = [b.type, btoa(s)]; }); return antes.call(URL, b); }; document.querySelector('.documento-baixar').click(); })()`);
  await esperar(nav, 'window.__baixado');
  return js(nav, 'window.__baixado');
}
const QUATRO = [[TELAS.pequeno, 'light'], [TELAS.pequeno, 'dark'], [TELAS.computador, 'dark'], [TELAS.computador, 'light']];

test('no site do aparelho: a senha no cartão, as ideias, o que a IA recebe, baixar, recarregar, e nada cortado em nenhuma tela', { skip: pular, timeout: 240000 }, async (t) => {
  const pasta = fs.mkdtempSync(path.join(PASTA, 'proj-'));
  const vistos = [];
  const s = require('../src/site/servidor').criarServidorSite({
    pasta, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, log() {},
    conversar: async (texto, o) => {
      vistos.push({ texto, doc: o.documentos ? o.documentos.texto : '' });
      o.onText('A multa é de **2%**.');
      return { texto: 'A multa é de **2%**.', historico: [...o.historico, { role: 'user', parts: [{ text: `${texto}${o.documentos ? o.documentos.depois : ''}` }] }, { role: 'model', parts: [{ text: 'A multa é de **2%**.' }] }] };
    },
  });
  await new Promise((r) => { s.servidor.listen(0, '127.0.0.1', r); });
  t.after(() => s.servidor.close());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const ses = criarSessao(nav);
  // (o Chrome escreve no console todo pedido que não deu 200: um PDF que pede a senha é um 422, e um arquivo desconhecido, um 415)
  const conferir = async (onde) => { nav.tirarErros(); const p = await ses.emTodas(QUATRO, async (tela) => { await dormir(FOTOS ? 250 : 0); await foto(nav, `${onde}-${tela.width}-${await js(nav, 'matchMedia("(prefers-color-scheme: dark)").matches') ? 'escuro' : 'claro'}`); return []; }); assert.deepEqual(p, [], onde); };
  await ses.emular(TELAS.celular, 'light');
  await ses.abrir(s.endereco('/chat'));

  const cofre = F.pdf(['A multa é de 2%.', 'Fim'], { titulo: 'Contrato', senha: { jeito: 'aes256', senha: SENHA, dono: 'dono-FALSO' } });
  await escolherArquivos(nav, '#arquivo', grava('Contrato de aluguel do apartamento da rua das Flores.pdf', cofre));
  await prontos(nav, 1);
  assert.deepEqual((await bandeja(nav))[0].slice(0, 1), ['senha']);
  await conferir('senha');
  // o botão ao lado da senha nunca encolhe, nem na tela pequena
  assert.ok(await js(nav, '(() => { const b = document.querySelector(".anexo-senha button"); return b.scrollWidth <= b.clientWidth; })()'));
  // sem a senha, a mensagem não sai; com a errada, o campo volta e diz
  await js(nav, 'document.getElementById("texto").value = "oi"; document.getElementById("form").requestSubmit()');
  await esperar(nav, 'document.querySelector(".anexos-aviso")');
  assert.match(await aviso(nav), /O PDF pede a senha/);
  await digitarSenha(nav, 'chute');
  await esperar(nav, '/A senha não abriu/.test((document.querySelector(".anexo-estado") || {}).textContent)');
  await digitarSenha(nav, SENHA);
  await prontos(nav, 1);
  assert.match((await bandeja(nav))[0].join(' | '), /^pronto \| Contrato de aluguel[^|]*\.pdf \| PDF, 2 páginas · pronto$/);
  assert.equal(await aviso(nav), '', 'a senha abriu: o aviso sai');
  await js(nav, 'document.getElementById("texto").value = ""');

  // mais dois tipos, e o que pedir a um toque: a ideia só escreve na caixa
  await escolherArquivos(nav, '#arquivo', grava('gastos.xlsx', F.xlsx({ Jan: [['luz', 120], ['agua', 80]] })), grava('estranho.bin', Buffer.from([1, 2, 0, 3])));
  await prontos(nav, 3);
  assert.match((await bandeja(nav)).map((x) => x.join(' ')).join(' / '), /pronto gastos\.xlsx Excel, 1 planilha · pronto \/ erro estranho\.bin não conheço este tipo/);
  const pergunta = () => js(nav, 'document.getElementById("recebido-texto").textContent');
  assert.deepEqual(await ideias(nav), ['Resumir', 'Comparar', 'Pontos importantes', 'Prazos e valores', 'Perguntas de estudo'], 'as de dois documentos');
  assert.equal(await pergunta(), 'O que você quer fazer com estes documentos?');
  await conferir('bandeja');
  // um a menos: a faixa volta a falar de um só; e a que chegar de novo volta a falar dos dois
  await js(nav, '[...document.querySelectorAll(".anexo")].find((a) => /gastos/.test(a.textContent)).querySelector(".anexo-tirar").click()');
  assert.equal(await pergunta(), 'O que você quer fazer com este documento?');
  await escolherArquivos(nav, '#arquivo', path.join(PASTA, 'gastos.xlsx'));
  await prontos(nav, 3);
  assert.equal(await pergunta(), 'O que você quer fazer com estes documentos?');
  await js(nav, '[...document.querySelectorAll("#recebido-ideias button")][1].click()');
  assert.equal(await js(nav, 'document.getElementById("texto").value'), 'Compare estes documentos: o que é igual, o que muda e onde um desmente o outro.');
  assert.equal(vistos.length, 0, 'nada sai sem a pessoa mandar');

  await js(nav, 'document.querySelector(".anexo[data-estado=erro] .anexo-tirar").click()');
  await mandar(nav, 'qual é a multa?');
  assert.deepEqual([vistos.length, vistos[0].texto.startsWith('qual é a multa?'), vistos[0].doc.includes('A multa é de 2%.'), vistos[0].doc.includes('| luz | 120 |')], [1, true, true, true]);
  assert.ok(!JSON.stringify(vistos).includes(SENHA));
  assert.deepEqual((await cartoes(nav)).map((c) => c[1].split(' · ')[0]), ['PDF, 2 páginas', 'Excel, 1 planilha']);
  assert.equal(await js(nav, 'document.getElementById("anexos").hidden'), true);
  const largura = (seletor) => js(nav, `document.querySelector(${JSON.stringify(seletor)}).getBoundingClientRect().width`);
  assert.ok(await largura('.msg-voce .balao') < await largura('.msg-voce .midias'), 'o balão fica do tamanho da fala');
  await conferir('conversa');
  assert.deepEqual(await baixar(nav), ['application/octet-stream', cofre.toString('base64')], 'baixa o arquivo como veio, ainda com a senha dele');

  await js(nav, 'window.__antes = true; location.reload()');
  await esperar(nav, '!window.__antes && document.querySelectorAll(".midia-documento").length === 2');
  assert.match((await cartoes(nav))[0].join(' | '), /^Contrato de aluguel[^|]*\.pdf \| PDF, 2 páginas/);
  const { achados } = await ses.teclado({ max: 80 });
  assert.deepEqual(achados, []);
});

test('na versão web: o navegador lê o arquivo, o comprido vai em partes com a ferramenta que procura nele, a chave sai do texto, e apagar a conversa apaga os documentos', { skip: pular, timeout: 240000 }, async (t) => {
  const srv = wc.criarServidor(wc.arquivosDaWeb());
  const mandados = [];
  srv.prependListener('request', (req) => { if (req.method !== 'GET') mandados.push(`${req.method} ${req.url}`); });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const nav = await abrir(`${base}/web`, { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  const ses = criarSessao(nav);
  await guardarChave(nav, base);
  await ir(nav, `${base}/chat`);
  await esperar(nav, PRONTO);

  // um PDF com senha: lido aqui mesmo, sem sair do aparelho antes da mensagem
  const cofre = F.pdf(['O valor do sinal é de R$ 350,00.'], { titulo: 'Sinal', senha: { jeito: 'aes256', senha: SENHA } });
  await escolherArquivos(nav, '#arquivo', grava('sinal.pdf', cofre));
  await prontos(nav, 1);
  assert.equal((await bandeja(nav))[0][0], 'senha');
  await digitarSenha(nav, SENHA);
  await esperar(nav, 'document.querySelector(".anexo[data-estado=pronto]")');
  assert.equal((await bandeja(nav))[0][2], 'PDF, 1 página · pronto');
  assert.equal((await streams(nav)).length, 0);
  await fila(nav, { sse: ['São **R$ 350,00**.'] });
  await mandar(nav, 'qual é o valor do sinal?');
  const primeiro = (await streams(nav)).at(-1);
  const partes = primeiro.corpo.contents.at(-1).parts;
  assert.ok(partes.some((p) => (p.text || '').includes('O valor do sinal é de R$ 350,00.')), JSON.stringify(partes).slice(0, 600));
  assert.ok(!JSON.stringify(primeiro.corpo).includes(SENHA), 'a senha não vai para a IA');

  // um comprido (não cabe inteiro) e um com uma chave dentro
  const longo = Array.from({ length: 900 }, (_, i) => `Capítulo ${i + 1}. ${i === 611 ? 'O valor combinado da multa é de R$ 7.531,00 por atraso. ' : ''}${'Texto comum do capítulo que não diz nada de especial sobre o assunto. '.repeat(8)}`);
  await escolherArquivos(nav, '#arquivo', grava('notas.txt', `a minha chave é ${CHAVE_FALSA} e a reunião é às 15h`), grava('regulamento.txt', longo.join('\n\n')));
  await prontos(nav, 2);
  assert.match(await aviso(nav), /^Tirei uma chave que estava no texto/, 'o segundo documento ficou pronto, e o aviso do primeiro continua');
  await fila(nav, { sse: [{ partes: [{ functionCall: { name: 'ler_documento', args: { documento: 'regulamento.txt', procurar: 'multa por atraso' } } }] }] }, { sse: ['A multa é de R$ 7.531,00.'] });
  await mandar(nav, 'qual é o valor da multa?');
  const [ida, volta] = (await streams(nav)).slice(-2);
  const foi = ida.corpo.contents.at(-1).parts.map((p) => p.text || '');
  assert.ok(ida.corpo.tools.some((x) => (x.functionDeclarations || []).some((f) => f.name === 'ler_documento')));
  assert.ok(foi.join('').length < longo.join('').length / 2, `só partes dele: ${foi.join('').length} de ${longo.join('').length}`);
  assert.ok(foi.some((x) => x.includes('R$ 7.531,00')), 'a parte que responde vai junto');
  const tudo = JSON.stringify([ida.corpo, volta.corpo]);
  assert.ok(tudo.includes('a reunião é às 15h') && !tudo.includes(CHAVE_FALSA));
  assert.match(JSON.stringify(volta.corpo.contents.at(-1)), /functionResponse.*Capítulo 612.*7\.531,00/s);
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".ferramenta")].map((x) => [x.textContent, x.title])'), [['Ler o documento', 'ler_documento']]);
  assert.deepEqual((await respostas(nav)).at(-1), 'A multa é de R$ 7.531,00.');
  assert.deepEqual(await ses.emTodas([[TELAS.pequeno, 'dark'], [TELAS.computador, 'light'], [TELAS.celular, 'light']], async (tela) => { await foto(nav, `web-${tela.width}`); return []; }), []);

  // ao recarregar, os cartões e o arquivo de cada um continuam; no navegador guardado só há bytes cifrados
  await ir(nav, `${base}/chat?1`);
  await esperar(nav, `${PRONTO} && document.querySelectorAll(".midia-documento").length === 3`);
  assert.deepEqual((await cartoes(nav)).map((c) => c[0]), ['sinal.pdf', 'notas.txt', 'regulamento.txt']);
  assert.equal((await baixar(nav))[1], cofre.toString('base64'));
  const guardados = JSON.stringify([await lerLoja(nav, 'dados', 'documentos')]);
  assert.ok(!/sinal|regulamento|R\$/.test(guardados), guardados.slice(0, 300));
  const chaves = () => js(nav, `new Promise((ok) => { const r = indexedDB.open('gemini-code-web', 1); r.onsuccess = () => { const q = r.result.transaction('dados', 'readonly').objectStore('dados').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.filter((k) => /^documento/.test(k)).length); }; }; })`);
  assert.equal(await chaves(), 7, 'três documentos, o original de cada um e a lista');

  // no modo voz, a mesma conversa: o documento continua com ela
  await ir(nav, `${base}/voz`);
  await fila(nav, { sse: ['Trezentos e cinquenta reais.'] });
  await js(nav, 'document.getElementById("texto").value = "repete o valor do sinal"; document.getElementById("form").requestSubmit()');
  await esperar(nav, 'window.__pedidos.some((p) => p.url.includes(":streamGenerateContent"))');
  assert.ok(JSON.stringify((await streams(nav)).at(-1).corpo).includes('O valor do sinal é de R$ 350,00.'));
  await esperar(nav, '/Trezentos e cinquenta reais\\./.test(document.body.innerText)');
  await ir(nav, `${base}/chat?2`);
  await esperar(nav, PRONTO);

  // apagar a conversa apaga os documentos dela
  await js(nav, 'document.getElementById("btn-conversas").click()');
  await esperar(nav, 'document.querySelector(".menu-conversa")');
  await js(nav, 'document.querySelector(".menu-conversa").click()');
  await esperar(nav, 'document.getElementById("dlg-conversa").open');
  await js(nav, 'window.confirm = () => true; document.querySelector("#dlg-conversa button[value=apagar]").click()');
  await esperar(nav, 'document.querySelectorAll(".item-conversa").length === 0');
  await dormir(300);
  assert.ok(await chaves() <= 1, 'só a lista (vazia) pode ficar');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
  assert.deepEqual(mandados, [], 'nenhum arquivo foi para o servidor da página');
});

test('nos aliados da versão web: um PDF, um Word e um texto viram a base dele, o que não dá diz por quê, e tudo cabe em qualquer tela', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t, wc.arquivosDaWeb());
  const nav = await abrir(`${base}/web`, { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  const ses = criarSessao(nav);
  await guardarChave(nav, base);
  await ir(nav, `${base}/aliados`);
  await esperar(nav, '!document.getElementById("tudo").hidden');
  await js(nav, 'document.getElementById("c-nome").value = "corretor"; document.getElementById("c-pedido").value = "Tira dúvidas dos contratos."; document.querySelector("#form-criar button[value=eu]").click()');
  await esperar(nav, '!document.getElementById("aliado").hidden || document.querySelector("#meus button")');
  if (await js(nav, 'document.getElementById("aliado").hidden')) { await js(nav, '[...document.querySelectorAll("#meus button")].find((b) => /Abrir|Mudar|Ver/.test(b.textContent)).click()'); await esperar(nav, '!document.getElementById("aliado").hidden'); }
  const status = () => js(nav, 'document.getElementById("status").textContent');
  const arquivos = () => js(nav, '[...document.querySelectorAll("#a-arquivos .nota-texto")].map((p) => p.textContent)');
  const juntar = async (...a) => { await js(nav, 'document.getElementById("status").textContent = ""'); await escolherArquivos(nav, '#arquivo', ...a); await esperar(nav, '/^(Juntei|.*: )/.test(document.getElementById("status").textContent)', 40000); await dormir(200); return status(); };
  assert.match(await juntar(grava('contrato.pdf', F.pdf(['O aluguel é de R$ 1.200,00.', 'A multa é de 2%.'], { titulo: 'Contrato' })), grava('regras.docx', F.docx(['Regras do prédio', 'Silêncio depois das 22h.'])), grava('lista.txt', 'pintura\nchaves')), /^Juntei 3 arquivos\.$/);
  assert.deepEqual((await arquivos()).map((x) => x.replace(/ \(.*/, '')), ['contrato.pdf', 'lista.txt', 'regras.docx'], 'com o nome que a pessoa conhece');
  assert.match(await juntar(grava('digitalizado.pdf', F.pdf([null, null], { titulo: 'x' }))), /^digitalizado\.pdf: as páginas são imagens/);
  assert.match(await juntar(grava('fechado.pdf', cofreFechado())), /^fechado\.pdf: .*senha/);
  assert.equal((await arquivos()).length, 3);
  nav.tirarErros();
  assert.deepEqual(await ses.emTodas([[TELAS.pequeno, 'light'], [TELAS.pequeno, 'dark'], [TELAS.computador, 'light']], async (tela) => { await foto(nav, `aliados-${tela.width}`); return []; }), []);

  // no chat, a pergunta ao aliado leva o trecho que responde
  await ir(nav, `${base}/chat`);
  await esperar(nav, PRONTO);
  await fila(nav, { sse: ['A multa é de 2%.'] });
  await mandar(nav, '@corretor de quanto é a multa do contrato?');
  const pedido = JSON.stringify((await streams(nav)).at(-1).corpo);
  assert.ok(pedido.includes('A multa é de 2%.') && pedido.includes('contrato.pdf'), pedido.slice(0, 1500));
});

// a OpenAI de mentira: a lista de modelos e uma resposta (tudo o que chegou fica em window.__gpt)
const CHAVE_GPT = `sk-proj-FALSA${'a1B2'.repeat(9)}`;
const GPT_FALSO = `
window.__gpt = [];
const antesDoGpt = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url);
  if (!u.startsWith('https://api.openai.com/')) return antesDoGpt(url, init);
  if (u.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'gpt-5.2' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  window.__gpt.push(String(init.body));
  const linhas = [{ type: 'response.output_text.delta', item_id: 'm', delta: 'Resposta do GPT.' }, { type: 'response.output_item.done', item: { type: 'message', id: 'm', role: 'assistant', content: [{ type: 'output_text', text: 'Resposta do GPT.' }] } }, { type: 'response.completed', response: { model: 'gpt-5.2', usage: { input_tokens: 9, output_tokens: 3 } } }];
  return new Response(linhas.map((l) => 'data: ' + JSON.stringify(l) + '\\n\\n').join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
};`;

test('um PDF escaneado na versão web: o Gemini recebe o PDF; com outra IA escolhida, ela lê os documentos com texto e o Gemini responde pelo escaneado, também nas perguntas seguintes', { skip: pular, timeout: 180000 }, async (t) => {
  const base = await servir(t, wc.arquivosDaWeb());
  const nav = await abrir(`${base}/web`, { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: GPT_FALSO });
  await ir(nav, `${base}/chaves`);
  await esperar(nav, 'document.getElementById("ias-qual").options.length > 1');
  await js(nav, `document.getElementById('ias-qual').value = 'gpt'; document.getElementById('ias-qual').dispatchEvent(new Event('change')); document.getElementById('ias-chave').value = ${JSON.stringify(CHAVE_GPT)}; document.getElementById('form-ias').requestSubmit()`);
  await esperar(nav, '/aceitou a chave/.test(document.getElementById("ias-msg").textContent)');
  await js(nav, '[...document.querySelectorAll("#ias-lista button")].find((b) => b.textContent === "Usar").click()');
  await esperar(nav, '/^Agora responde: (?:o )?GPT/.test(document.getElementById("ias-agora").textContent)');
  await ir(nav, `${base}/chat`);
  await esperar(nav, PRONTO);
  const alertas = () => js(nav, '[...document.querySelectorAll(".msg-alerta")].map((li) => li.textContent)');
  const doGpt = () => js(nav, 'window.__gpt');

  await escolherArquivos(nav, '#arquivo', grava('texto.pdf', F.pdf(['O frete custa R$ 42,00.'], { titulo: 'Frete' })));
  await prontos(nav, 1);
  await mandar(nav, 'quanto é o frete?');
  assert.deepEqual([(await streams(nav)).length, (await doGpt()).length, (await respostas(nav)).at(-1)], [0, 1, 'Resposta do GPT.']);
  assert.ok((await doGpt())[0].includes('O frete custa R$ 42,00.'), 'o GPT recebe o que está escrito');

  const escaneado = F.pdf([null, null], { titulo: 'x' });
  await escolherArquivos(nav, '#arquivo', grava('escaneado.pdf', escaneado));
  await prontos(nav, 1);
  await esperar(nav, 'document.querySelector(".anexos-aviso")');
  assert.equal(await aviso(nav), 'As páginas são imagens: a IA vai olhar cada uma.');
  await fila(nav, { sse: ['É um recibo.'] }, { sse: ['Foi pago em maio.'] });
  await mandar(nav, 'o que é isto?');
  const pdfs = (p) => p.corpo.contents.flatMap((c) => c.parts).filter((x) => x.inlineData && x.inlineData.mimeType === 'application/pdf').map((x) => x.inlineData.data);
  let g = await streams(nav);
  assert.deepEqual([g.length, (await doGpt()).length, (await respostas(nav)).at(-1)], [1, 1, 'É um recibo.']);
  assert.deepEqual(pdfs(g[0]), [escaneado.toString('base64')], 'o PDF inteiro, para ele ver as páginas');
  assert.equal((await alertas()).length, 1);
  assert.match((await alertas())[0], /^O GPT .* não recebe PDF escaneado por aqui: quem responde esta é o Gemini\.$/);
  await mandar(nav, 'e quando foi pago?');
  g = await streams(nav);
  assert.deepEqual([g.length, (await doGpt()).length, (await respostas(nav)).at(-1), pdfs(g[1]).length], [2, 1, 'Foi pago em maio.', 1], 'a pergunta seguinte ainda é sobre ele');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});
