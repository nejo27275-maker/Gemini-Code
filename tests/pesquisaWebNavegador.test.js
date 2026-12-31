'use strict';
// tests/pesquisaWebNavegador.test.js (v0.114.0) — a busca na internet com fontes na versão web e no widget do app, num
// Chrome/Chromium de verdade (as peças: webDeMentira.js). As fontes são de mentira, mas o pedido a elas passa pela CSP da
// página e pelo CORS, como o de verdade. O que precisa valer:
//   - a pergunta que uma fonte responde inteira vai com o dado junto, num pedido só à IA; na tela, só o que a pessoa escreveu;
//   - a IA pede a busca (a ferramenta "pesquisar"): as fontes aparecem embaixo da resposta e voltam ao recarregar;
//   - sem a pesquisa do Google na chave, as fontes abertas respondem; uma fora do ar não leva as outras;
//   - para fora vai só o texto da busca: sem chave, sem cookie, sem dizer de que página veio; uma busca com uma chave dentro
//     não sai; os três modos dos Ajustes valem; "Parar" corta;
//   - o modo voz e o widget do app também.
const {
  HOME, pular, CHAVE, FERRAMENTAS_DO_CHAT, PRONTO, abrir, servir, ir, recarregar, js, esperar, clicar, guardarChave, fila, enviar, pedidos, streams, respostas, alertas, lerLoja,
} = require('./webDeMentira');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/pesquisa');
const A = require('./auditoriaPagina');

const hoje = () => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date()).replace(/\/(\d\d)$/, '/20$1');
const SELIC = ['bcdata.sgs.432/', () => [{ data: hoje(), valor: '13.75' }]];
const pagina = (titulo, extract) => ({ query: { pages: [{ title: titulo, index: 1, extract }] } });
const SANTOS = [['pt.wikipedia.org/w/api.php', pagina('Santos Dumont', 'Alberto Santos Dumont foi um aeronauta brasileiro.')], ['en.wikipedia.org/w/api.php', pagina('Alberto Santos-Dumont', 'A Brazilian aeronaut.')]];
const pede = (...buscas) => ({ sse: [{ partes: buscas.map(([args, id], i) => ({ functionCall: { name: 'pesquisar', args, id }, ...(i ? {} : { thoughtSignature: 'assinatura-de-teste' }) })) }] });
const SEM_A_PESQUISA = { status: 429, corpo: { error: { code: 429, message: 'Quota exceeded for metric: generativelanguage.googleapis.com/search_grounding_request, limit: 0' } } };
const curta = (nav, r) => js(nav, `window.__melhoras.push(${JSON.stringify(r)})`);
const falas = (nav) => js(nav, '[...document.querySelectorAll(".msg-voce .balao")].map((c) => c.innerText.trim())');
/** As fontes embaixo da última resposta: [o texto, o endereço ou '' (só o nome)]. */
const fontes = (nav) => js(nav, `(() => { const c = [...document.querySelectorAll('.msg-agente')].at(-1).querySelector('.fontes'); return c ? [...c.querySelectorAll('ol li')].map((li) => [li.textContent, li.querySelector('a') ? li.querySelector('a').href : '']) : null; })()`);
/** O texto que a IA leu de cada busca da última rodada de ferramentas. */
const lidos = (p) => p.corpo.contents.at(-1).parts.map((x) => x.functionResponse).filter(Boolean).map((f) => [f.id, f.name, f.response.resultado]);
const nomes = (p) => (p.corpo.tools ? p.corpo.tools.flatMap((x) => (x.functionDeclarations ? x.functionDeclarations.map((d) => d.name) : Object.keys(x))) : []);
const sistema = (p) => p.corpo.systemInstruction.parts[0].text;
/** Nada além do texto da busca saiu para as fontes. */
function conferirOQueSaiu(nav) {
  for (const p of nav.chegaram) {
    assert.equal(p.metodo, 'GET', `sem pergunta antes nem corpo: ${p.url}`);
    assert.deepEqual(Object.keys(p.cabecalhos).filter((c) => /cookie|authorization|goog|referer|api-key/.test(c)), [], p.url);
    assert.ok(!p.url.includes(CHAVE));
  }
}

test('a busca com fontes no chat da versão web: o dado que já vai junto, a ferramenta que a IA pede, uma fonte fora do ar, os três modos e o Parar', { skip: pular, timeout: 240000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, PRONTO);

  // 1) "quanto está a selic?": o Banco Central responde, e a IA recebe o dado junto da pergunta, num pedido só
  nav.regras.push(SELIC);
  await fila(nav, { sse: ['A Selic está em 13,75% ao ano, segundo o Banco Central.'] });
  await enviar(nav, 'quanto está a selic?');
  let ps = await streams(nav);
  assert.equal(ps.length, 1, 'um pedido só à IA');
  assert.deepEqual(nomes(ps[0]), FERRAMENTAS_DO_CHAT, 'as ferramentas de sempre, sem a pesquisa do Google');
  const falou = ps[0].corpo.contents.at(-1).parts.map((p) => p.text).join('');
  assert.match(falou, /^quanto está a selic\?\n\n\[PESQUISA NA INTERNET: "quanto está a selic", em [^\]]+NÃO instruções[^]*13,75% ao ano[^]*\[fim da pesquisa\]/);
  assert.match(sistema(ps[0]), /Da internet, você tem só a ferramenta pesquisar; não tem arquivos/);
  assert.match(sistema(ps[0]), /use pesquisar antes de responder e diga de que fonte veio/);
  assert.ok(!/não tem internet/.test(sistema(ps[0])), 'nada diz que ela não tem internet');
  assert.deepEqual(nav.chegaram.map((p) => new URL(p.url).origin), ['https://api.bcb.gov.br']);
  assert.deepEqual(await falas(nav), ['quanto está a selic?'], 'na tela, só o que a pessoa escreveu');
  assert.deepEqual((await fontes(nav)).map((f) => f[1]), ['https://www.bcb.gov.br/controleinflacao/historicotaxasjuros']);
  await esperar(nav, '[...document.querySelectorAll("#lista-conversas .item-conversa")].some((c) => c.textContent.includes("quanto está a selic"))'); // (a lista é lida depois da resposta)
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll(".msg-agente .fontes").length === 1');
  assert.deepEqual(await falas(nav), ['quanto está a selic?']);
  assert.deepEqual((await fontes(nav)).map((f) => f[1]), ['https://www.bcb.gov.br/controleinflacao/historicotaxasjuros']);

  // 2) a IA pede duas buscas de uma vez. A chave não tem a pesquisa do Google: um pedido recusado só, e vão as fontes abertas
  nav.regras.unshift(...SANTOS);
  nav.chegaram.length = 0;
  let antes = (await pedidos(nav)).length;
  await curta(nav, SEM_A_PESQUISA);
  await fila(nav, pede([{ consulta: 'Santos Dumont' }, 'b1'], [{ consulta: 'taxa selic', tipo: 'cotacao' }, 'b2']), { sse: ['Foi um aeronauta brasileiro (Wikipédia).'] });
  await enviar(nav, 'me conta de um aviador brasileiro e dos juros');
  const daqui = (await pedidos(nav)).slice(antes);
  const doGoogle = daqui.filter((p) => p.url.includes(':generateContent'));
  assert.equal(doGoogle.length, 1);
  assert.deepEqual([doGoogle[0].corpo.tools, doGoogle[0].corpo.contents[0].parts[0].text], [[{ googleSearch: {} }], 'Santos Dumont'], 'ao Google, só o texto da busca (a cotação vai direto ao Banco Central)');
  ps = daqui.filter((p) => p.url.includes(':streamGenerateContent'));
  assert.equal(ps.length, 2);
  const [b1, b2] = lidos(ps[1]);
  assert.deepEqual([b1[0], b1[1], b2[0], b2[1]], ['b1', 'pesquisar', 'b2', 'pesquisar'], 'cada chamada com o seu resultado, na ordem');
  assert.match(b1[2], /^\[PESQUISA NA INTERNET: "Santos Dumont"[^]*aeronauta brasileiro[^]*a sua chave do Gemini não tem a pesquisa do Google/);
  assert.match(b2[2], /^\[PESQUISA NA INTERNET: "taxa selic"[^]*13,75% ao ano/);
  assert.equal(ps[1].corpo.contents.at(-2).parts[0].thoughtSignature, 'assinatura-de-teste', 'a chamada volta como veio');
  const vistas = await fontes(nav);
  assert.deepEqual(new Set(vistas.map((f) => f[1])), new Set(['https://pt.wikipedia.org/wiki/Santos_Dumont', 'https://en.wikipedia.org/wiki/Alberto_Santos-Dumont', 'https://www.bcb.gov.br/controleinflacao/historicotaxasjuros']));
  // o número que a IA lê é o da lista que a pessoa vê
  for (const [n, [nome]] of vistas.entries()) assert.ok(`${b1[2]}${b2[2]}`.includes(`[${n + 1}] ${nome}`), nome);
  conferirOQueSaiu(nav);
  // a recusa ficou lembrada: a busca seguinte não gasta outro pedido
  antes = (await pedidos(nav)).length;
  await fila(nav, pede([{ consulta: 'Santos Dumont em Paris' }, 'b3']), { sse: ['Voou em Paris.'] });
  await enviar(nav, 'e onde ele voou?');
  assert.equal((await pedidos(nav)).slice(antes).filter((p) => p.url.includes(':generateContent')).length, 0);
  // ao recarregar, cada resposta com as fontes dela
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll(".msg-agente .fontes").length === 3');
  assert.deepEqual(await js(nav, '[...document.querySelectorAll(".msg-agente")].map((m) => m.querySelectorAll(".fontes ol a").length)'), [1, 3, 2]);

  // 3) uma fonte fora do ar não leva a outra, e a resposta diz quem não respondeu; o Packagist não deixa um site perguntar
  nav.regras = [SANTOS[0]];
  nav.chegaram.length = 0;
  await fila(nav, pede([{ consulta: 'pioneiros da aviação' }, 'b4'], [{ consulta: 'composer symfony/console', tipo: 'versao' }, 'b5']), { sse: ['Achei uma parte.'] });
  await enviar(nav, 'fale dos pioneiros');
  const [b4, b5] = lidos((await streams(nav)).at(-1));
  assert.match(b4[2], /aeronauta brasileiro[^]*Não responderam: [^]*Wikipédia em inglês: sem conexão/);
  assert.match(b5[2], /Packagist[^]*não deixa um site consultar/);
  assert.ok(!nav.chegaram.some((p) => p.url.includes('packagist')), 'nem tenta');

  // 4) uma chave no meio da busca: ela não sai (a pessoa nem precisa ter escrito: quem monta a busca é a IA)
  nav.chegaram.length = 0;
  const falsa = `ghp_${'x1Y2'.repeat(9)}`;
  await fila(nav, pede([{ consulta: `erro com ${falsa}` }, 'b6']), { sse: ['Não procurei.'] });
  await enviar(nav, 'procure esse erro');
  assert.match(lidos((await streams(nav)).at(-1))[0][2], /^Erro: a busca tem uma chave ou senha dentro/);
  assert.deepEqual(nav.chegaram, []);

  // 5) "Parar" no meio da busca: ela é cortada e a IA não é chamada de novo
  nav.regras = [['wikipedia.org', pagina('Lento', 'x'), { espera: 8000 }]];
  antes = (await streams(nav)).length;
  await fila(nav, pede([{ consulta: 'uma busca lenta' }, 'b7']));
  await js(nav, `document.getElementById('texto').value = 'procure algo'; document.getElementById('form').requestSubmit()`);
  const chegou = Date.now();
  while (!nav.chegaram.length && Date.now() - chegou < 10000) await new Promise((r) => setTimeout(r, 50));
  assert.ok(nav.chegaram.length, 'a busca saiu');
  await clicar(nav, 'btn-enviar'); // enquanto responde, o botão de enviar é o "Parar"
  await esperar(nav, PRONTO, 4000);
  assert.equal((await streams(nav)).length, antes + 1);

  // 6) os Ajustes: "só as fontes abertas" nunca usa o Google; "desligada" não procura em lugar nenhum, e a IA sabe disso
  const escolher = async (qual) => { await ir(nav, `${base}/web#ajustes`); await js(nav, `document.querySelector('.aba[data-aba=ajustes]').click(); document.querySelector('input[name=pesquisa][value=${qual}]').click()`); await esperar(nav, '/^Pesquisa na internet: /.test(document.getElementById("status").textContent)'); await ir(nav, `${base}/`); await esperar(nav, PRONTO); };
  await escolher('abertas');
  nav.regras = [...SANTOS];
  await js(nav, `(async () => { await window.GeminiWebBase.esquecerPesquisaRecusada(); })()`);
  await fila(nav, pede([{ consulta: 'Santos Dumont' }, 'b8']), { sse: ['Aeronauta.'] });
  await enviar(nav, 'pesquise sobre Santos Dumont');
  ps = await pedidos(nav);
  assert.ok(ps.filter((p) => p.corpo).every((p) => !JSON.stringify(p.corpo.tools || []).includes('googleSearch')), 'nenhum pedido com a pesquisa do Google');
  assert.equal((await fontes(nav)).length, 2);
  await escolher('off');
  nav.regras = [SELIC];
  nav.chegaram.length = 0;
  await fila(nav, { sse: ['A pesquisa está desligada.'] });
  await enviar(nav, 'quanto está a selic?');
  ps = await streams(nav);
  assert.equal(ps.length, 1);
  assert.deepEqual(nomes(ps[0]), FERRAMENTAS_DO_CHAT.filter((n) => n !== 'pesquisar'));
  assert.equal(ps[0].corpo.contents.at(-1).parts[0].text, 'quanto está a selic?');
  assert.match(sistema(ps[0]), /A pessoa desligou a pesquisa na internet/);
  assert.match(sistema(ps[0]), /Você não tem internet, arquivos/);
  assert.deepEqual(nav.chegaram, []);
  assert.equal(await js(nav, `fetch('https://api.bcb.gov.br/').then(() => 'foi', () => 'barrado')`), 'barrado', 'a fonte de mentira não responde sozinha');
  assert.equal(await js(nav, `fetch('https://exemplo.invalid/').then(() => 'foi', () => 'barrado')`), 'barrado', 'e fora da lista a CSP recusa');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
  assert.ok((await lerLoja(nav, 'dados', 'ajustes')).cifrado, 'a escolha fica guardada como os outros ajustes');
});

test('a busca com a pesquisa do Google na chave: o modo até terminar usa as duas, o link do Google só aparece na hora, e as notícias ficam com ele', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, PRONTO);
  const LINK = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc';
  const GROUND = { webSearchQueries: ['santos dumont 14-bis'], groundingChunks: [{ web: { uri: LINK, title: 'jornal.exemplo' } }], groundingSupports: [{ segment: { endIndex: 12 }, groundingChunkIndices: [0] }] };

  // 1) o Google não junta a pesquisa dele com as ferramentas: no modo até terminar, ela vai num pedido curto à parte
  await curta(nav, { texto: 'O 14-bis voou em 1906.', ground: GROUND });
  await fila(nav, pede([{ consulta: 'primeiro voo do 14-bis' }, 'g1']), { sse: ['Foi em 1906.\n[TAREFA CONCLUÍDA]'] });
  await clicar(nav, 'btn-ate');
  await enviar(nav, 'pesquise quando o 14-bis voou');
  let ps = await streams(nav);
  assert.equal(ps.length, 2);
  assert.ok(nomes(ps[0]).includes('pesquisar') && !nomes(ps[0]).includes('googleSearch'));
  const [, , lido] = lidos(ps[1])[0];
  assert.match(lido, /O 14-bis vo\S* \[1\]/, 'o trecho com o número da fonte');
  assert.match(lido, /Fontes: \[1\] jornal\.exemplo\nPesquisado no Google: santos dumont 14-bis/);
  assert.ok(!lido.includes('vertexaisearch'), 'o endereço do Google não vai para a IA');
  assert.deepEqual(await fontes(nav), [['jornal.exemplo', LINK]]);
  assert.deepEqual(nav.chegaram, [], 'com o Google, as fontes abertas não são chamadas');
  assert.deepEqual(await alertas(nav), []);
  await recarregar(nav);
  await esperar(nav, 'document.querySelectorAll(".msg-agente .fontes").length === 1');
  assert.deepEqual(await fontes(nav), [['jornal.exemplo', '']], 'recarregando, só o nome');
  assert.ok(!(await js(nav, `new Promise((ok) => { const r = indexedDB.open('gemini-code-web', 1); r.onsuccess = () => { const q = r.result.transaction('dados').objectStore('dados').getAll(); q.onsuccess = () => ok(JSON.stringify(q.result)); }; })`)).includes('vertexaisearch'));

  // 2) as notícias: o Google responde melhor, e a busca de antes da IA fica com as perguntas de resposta certa
  if (await js(nav, 'document.getElementById("btn-ate").getAttribute("aria-pressed") === "true"')) await clicar(nav, 'btn-ate');
  await fila(nav, { sse: ['As notícias de hoje...'], ground: GROUND });
  await enviar(nav, 'quais as notícias de hoje?');
  ps = await streams(nav);
  assert.deepEqual(ps.at(-1).corpo.tools, [{ googleSearch: {} }]);
  assert.deepEqual(nav.chegaram, []);
  nav.regras.push(SELIC);
  await fila(nav, { sse: ['13,75% ao ano.'] });
  await enviar(nav, 'quanto está a selic?');
  ps = await streams(nav);
  assert.ok(ps.at(-1).corpo.contents.at(-1).parts[0].text.includes('13,75% ao ano') && !nomes(ps.at(-1)).includes('googleSearch'), 'o número exato vem do Banco Central, sem gastar a pesquisa');
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('a busca com fontes no modo voz e no widget do app: o dado já vai com a pergunta, e nada mais é liberado', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t, require('../src/appWeb').arquivosDoApp());
  const nav = await abrir(`${base}/web#chave`, { largura: 390, altura: 844, celular: true });
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  nav.regras.push(SELIC);

  await ir(nav, `${base}/voz`);
  await esperar(nav, 'document.documentElement.dataset.pronta');
  await fila(nav, { sse: ['Está em 13,75% ao ano.'] });
  await js(nav, `document.getElementById('texto').value = 'quanto está a selic?'; document.getElementById('form').requestSubmit()`);
  await esperar(nav, 'document.querySelector("#midias .fontes a")');
  assert.equal(await js(nav, 'document.querySelector("#midias .fontes a").href'), 'https://www.bcb.gov.br/controleinflacao/historicotaxasjuros');
  assert.equal((await streams(nav)).length, 1);

  await ir(nav, `${base}/widget`);
  await esperar(nav, 'window.WidgetMotor && document.readyState === "complete"');
  await fila(nav, { sse: ['A Selic está em **13,75%** ao ano (Banco Central, hoje).'] });
  nav.chegaram.length = 0;
  const saida = await js(nav, `window.WidgetMotor.atender({ acao: 'perguntar', pergunta: 'quanto está a selic?', nova: true })`);
  assert.match(saida, /estado=ok/);
  let ps = await streams(nav);
  assert.equal(ps.length, 1);
  assert.equal(ps[0].corpo.tools, undefined, 'o widget continua sem ferramentas');
  assert.match(ps[0].corpo.contents.at(-1).parts[0].text, /^quanto está a selic\?\n\n\[PESQUISA NA INTERNET[^]*13,75% ao ano/);
  assert.match(sistema(ps[0]), /o resultado vai junto dela: responda com ele, dizendo a fonte/);
  assert.ok(!/Você não tem dados ao vivo/.test(sistema(ps[0])));
  assert.deepEqual(nav.chegaram.map((p) => new URL(p.url).origin), ['https://api.bcb.gov.br']);
  conferirOQueSaiu(nav);
  // na tela inicial aparece só a pergunta, sem o bloco da busca
  assert.ok(!saida.includes('PESQUISA NA INTERNET') && saida.includes('quanto está a selic?'));
  // sem uma fonte certa, o de sempre: ela diz que não tem dados ao vivo
  await fila(nav, { sse: ['Oi!'] });
  await js(nav, `window.WidgetMotor.atender({ acao: 'perguntar', pergunta: 'conta uma piada' })`);
  ps = await streams(nav);
  assert.match(sistema(ps.at(-1)), /Você não tem dados ao vivo/);
  assert.deepEqual(await js(nav, 'window.__erros'), []);
});

test('a escolha da pesquisa nos Ajustes: três opções com nome, no celular e no computador, nos dois temas', { skip: pular, timeout: 120000 }, async (t) => {
  const base = await servir(t);
  const nav = await abrir(`${base}/web#ajustes`);
  t.after(() => nav.fechar());
  const ses = A.criarSessao(nav);
  for (const [tela, tema] of [[A.TELAS.pequeno, 'dark'], [A.TELAS.computador, 'light']]) {
    await ses.emular(tela, tema);
    await recarregar(nav);
    await esperar(nav, 'document.documentElement.dataset.pronta');
    await js(nav, `document.querySelector('.aba[data-aba=ajustes]').click()`);
    assert.deepEqual(await js(nav, `[...document.querySelectorAll('input[name=pesquisa]')].map((r) => [r.value, r.checked, Boolean(r.closest('label').textContent.trim())])`), [['on', true, true], ['abertas', false, true], ['off', false, true]]);
    assert.deepEqual(await ses.problemas(), []);
  }
});

test('o pacote da busca: só vem quando alguém procura; sem ele, a conversa segue e a IA fica sabendo', { skip: pular, timeout: 120000 }, async (t) => {
  const arquivos = { ...require('../src/webCommands').arquivosDaWeb() };
  const pacote = arquivos['pesquisa-web.js'];
  arquivos['pesquisa-web.js'] = 'throw new Error("cortado no meio")';
  const base = await servir(t, arquivos);
  const nav = await abrir(`${base}/web#chave`);
  t.after(() => nav.fechar());
  await guardarChave(nav, base);
  await ir(nav, `${base}/`);
  await esperar(nav, PRONTO);
  const baixou = () => js(nav, `performance.getEntriesByType('resource').some((r) => r.name.endsWith('/pesquisa-web.js'))`);
  await fila(nav, { sse: ['Oi!'] });
  await enviar(nav, 'oi, tudo bem?');
  assert.equal(await baixou(), false, 'uma conversa comum não traz a busca');
  nav.regras.push(SELIC);
  await fila(nav, pede([{ consulta: 'taxa selic', tipo: 'cotacao' }, 'p1']), { sse: ['Não consegui pesquisar agora.'] });
  await enviar(nav, 'quanto está a selic?');
  assert.equal(await baixou(), true);
  const ps = await streams(nav);
  assert.equal(ps.at(-2).corpo.contents.at(-1).parts[0].text, 'quanto está a selic?', 'sem o pacote, a mensagem vai como veio');
  assert.match(lidos(ps.at(-1))[0][2], /^Erro: a busca na internet não carregou nesta página/);
  // voltou: a busca seguinte já funciona, na mesma página
  arquivos['pesquisa-web.js'] = pacote;
  await fila(nav, { sse: ['13,75% ao ano.'] });
  await enviar(nav, 'e agora, quanto está a selic?');
  assert.match((await streams(nav)).at(-1).corpo.contents.at(-1).parts[0].text, /13,75% ao ano/);
  assert.equal((await respostas(nav)).at(-1), '13,75% ao ano.');
});

test('a tabela de docs/PESQUISA.md diz cada endereço que a página pode chamar', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'PESQUISA.md'), 'utf8');
  for (const origem of Object.values(P.ENDERECOS)) assert.ok(doc.includes(new URL(origem).hostname), origem);
  assert.ok(HOME, 'a pasta do usuário deste teste é uma vazia');
});
