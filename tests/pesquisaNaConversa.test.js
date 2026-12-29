'use strict';
// tests/pesquisaNaConversa.test.js (v0.112.0) — a busca na internet dentro de um pedido: o agente (as fontes no resultado,
// as buscas juntas, a instrução), o terminal, a conversa guardada e o site. A internet é de mentira.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-pesquisa-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { runOnce, buildSystemInstruction } = require('../src/agent');
const T = require('../src/tools/pesquisaTools');
const P = require('../src/pesquisa');
const tools = require('../src/tools');
const C = require('../src/site/publico/conversas-nucleo');
const { linhasDasFontes } = require('../src/ui/fontesTerminal');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const calado = async (f) => { const log = console.log; console.log = () => {}; try { return await f(); } finally { console.log = log; } };
const texto = (t) => ({ functionCalls: () => [], text: () => t, rawParts: () => [{ text: t }] });
const chama = (...pedidos) => ({ functionCalls: () => pedidos.map(([name, args]) => ({ name, args })), text: () => '', rawParts: () => pedidos.map(([name, args]) => ({ functionCall: { name, args } })) });
const wiki = (url) => { const q = new URL(url).searchParams.get('srsearch'); return JSON.stringify({ query: { pages: [{ title: q, index: 1, extract: `Sobre ${q}.` }] } }); };

/** O agente com uma IA de mentira; `buscar` no lugar da internet. */
async function rodar(respostas, { buscar = async (u) => (/wikipedia/.test(u) ? wiki(u) : '{}'), cfg = { pesquisa: 'abertas' }, ...opts } = {}) {
  const rodarFerramenta = T.criarExecute({ loadConfig: () => cfg, buscar, papel: () => 'owner', solo: () => false });
  let i = 0;
  const pedidos = [];
  const r = await calado(() => runOnce('quem foi?', {
    deps: {
      loadConfig: () => ({ ...cfg }), buildSystemInstruction: () => 's',
      execute: (nome, args) => (nome === T.NOME ? rodarFerramenta(nome, args) : tools.execute(nome, args)),
      chatWithTools: async (o) => { pedidos.push(JSON.parse(JSON.stringify(o.history))); return respostas[i++]; },
    }, ...opts,
  }));
  return { r, pedidos };
}

test('o agente: as fontes que a busca achou vão com o resultado; sem busca, o resultado é o de sempre', async () => {
  const { r, pedidos } = await rodar([chama(['pesquisar', { consulta: 'Santos Dumont' }]), texto('Foi um aeronauta (Wikipédia).')]);
  assert.equal(r.text, 'Foi um aeronauta (Wikipédia).');
  assert.deepEqual(r.fontes.map((f) => f.uri), ['https://pt.wikipedia.org/wiki/Santos_Dumont', 'https://en.wikipedia.org/wiki/Santos_Dumont']);
  assert.deepEqual(r.consultas, []);
  assert.match(pedidos[1].at(-1).parts[0].functionResponse.response.result, /^\[PESQUISA NA INTERNET: "Santos Dumont"/);
  const sem = await rodar([texto('oi')]);
  assert.ok(!('fontes' in sem.r) && !('consultas' in sem.r));
});

test('o agente: buscas pedidas de uma vez saem juntas (cada uma espera a rede), na ordem em que foram pedidas', async () => {
  let abertas = 0;
  let juntas = 0;
  const buscar = async (u) => { abertas++; juntas = Math.max(juntas, abertas); await new Promise((ok) => { setTimeout(ok, 30); }); abertas--; return /wikipedia/.test(u) ? wiki(u) : '{}'; };
  const { r, pedidos } = await rodar([chama(['pesquisar', { consulta: 'um' }], ['pesquisar', { consulta: 'dois' }], ['pesquisar', { consulta: 'tres' }]), texto('pronto')], { buscar });
  assert.ok(juntas >= 6, `só ${juntas} de uma vez`);
  const respostas = pedidos[1].at(-1).parts.map((p) => /INTERNET: "(\w+)"/.exec(p.functionResponse.response.result)[1]);
  assert.deepEqual(respostas, ['um', 'dois', 'tres']);
  assert.equal(new Set(r.fontes.map((f) => f.uri)).size, r.fontes.length);
});

test('a ferramenta é oferecida quando pode funcionar, e a instrução só fala dela quando ela está ali', async () => {
  const { saveConfig } = require('../src/config');
  const nomes = async () => (await tools.getAllDeclarations()).map((d) => d.name);
  assert.ok((await nomes()).includes('pesquisar'));
  saveConfig({ pesquisa: 'off' });
  assert.ok(!(await nomes()).includes('pesquisar'));
  saveConfig({ pesquisa: 'on' });
  assert.match(buildSystemInstruction('', { ferramentas: new Set(['pesquisar']) }), /use pesquisar e diga de que fonte veio/);
  assert.doesNotMatch(buildSystemInstruction('', { ferramentas: new Set(['read_file']) }), /pesquisar/);
  // os aliados que têm a web têm a busca; a saúde, os e-mails e os contatos não
  const { PRESETS } = require('../src/personalAgents');
  for (const nome of ['pesquisa', 'tv', 'estudo', 'futebol', 'compras']) assert.ok(PRESETS[nome].includes('pesquisar'), nome);
  for (const nome of ['saude', 'secretaria', 'telefone', 'reversa', 'conversa']) assert.ok(!PRESETS[nome].includes('pesquisar'), nome);
});

test('config set-pesquisa: os três modos, e o que não existe explica o uso', () => {
  const { aplicar } = require('../src/configCommands');
  const { loadConfig, saveConfig } = require('../src/config');
  for (const m of T.MODOS) { assert.match(aplicar('set-pesquisa', [m], saveConfig), /^Busca na internet: /); assert.equal(loadConfig().pesquisa, m); }
  assert.match(aplicar('set-pesquisa', ['sim']), /^Uso: /);
  assert.match(aplicar('set-pesquisa', ['constructor']), /^Uso: /);
  assert.equal(T.modoDaPesquisa({ pesquisa: 'lixo' }), 'on');
  assert.equal(T.modoDaPesquisa(null), 'on');
});

test('"negar" vale para a busca, pelo texto dela', async () => {
  const { negada } = require('../src/permissions');
  const cfg = { permissoes: { negar: ['pesquisar(*cliente*)'] } };
  assert.ok(negada('pesquisar', { consulta: 'dívida do cliente Fulano' }, cfg));
  assert.ok(!negada('pesquisar', { consulta: 'cotação do dólar' }, cfg));
});

// ---------------------------------------------------------------------------
// o terminal
// ---------------------------------------------------------------------------
test('o terminal: a fonte aberta com o endereço, a do Google só com o nome, e nada de fora vira comando do terminal', () => {
  const r = {
    fontes: [{ titulo: 'Santos Dumont — Wikipédia', uri: 'https://pt.wikipedia.org/wiki/Santos_Dumont' }, { titulo: 'g1.exemplo', uri: `https://vertexaisearch.cloud.google.com/${'x'.repeat(200)}`, google: true },
      { titulo: 'mau\u001b]52;c;ZQ==\u0007', uri: 'https://a.exemplo/\u001b[2J' }, null, { titulo: '' }],
    consultas: ['dólar hoje', '', 7],
  };
  const simples = linhasDasFontes(r);
  assert.deepEqual(simples.slice(0, 3), ['Fontes:', '  1. Santos Dumont — Wikipédia (https://pt.wikipedia.org/wiki/Santos_Dumont)', '  2. g1.exemplo']);
  assert.equal(simples.at(-1), 'Pesquisado no Google: dólar hoje (https://www.google.com/search?q=d%C3%B3lar%20hoje)');
  // eslint-disable-next-line no-control-regex -- é o que se procura: num arquivo, nenhum código de terminal
  assert.doesNotMatch(simples.join('\n'), /[\u0000-\u0009\u000b-\u001f]/);
  const colorido = linhasDasFontes(r, { cores: true });
  assert.match(colorido[2], /^ {2}2\. \u001b\]8;;https:\/\/vertexaisearch[^\u001b]+\u001b\\g1\.exemplo\u001b\]8;;\u001b\\$/); // eslint-disable-line no-control-regex -- o link do terminal é isto
  // eslint-disable-next-line no-control-regex -- os da fonte hostil não passaram
  assert.doesNotMatch(colorido[3], /[\u001b\u0007]/);
  for (const nada of [null, {}, { fontes: 'x' }, { fontes: [], consultas: [] }]) assert.deepEqual(linhasDasFontes(nada), []);
});

// ---------------------------------------------------------------------------
// a conversa guardada e o site
// ---------------------------------------------------------------------------
const itens = [{ titulo: 'Santos Dumont', uri: 'https://pt.wikipedia.org/wiki/Santos_Dumont', site: 'Wikipédia', trecho: 'Um aeronauta.' }, { titulo: 'Manchete', uri: 'https://jornal.exemplo/a', site: 'jornal.exemplo', quando: '28/12/2026', trecho: '' }];
const ABERTA = P.paraTexto({ consulta: 'santos dumont', itens, agora: Date.UTC(2026, 11, 29) });
const DO_GOOGLE = P.textoDoGoogle({ consulta: 'dólar', texto: 'Está a R$ 5,40. [3]', fontes: [{ titulo: 'site1.exemplo', uri: 'https://x' }], consultas: ['dólar hoje', 'cotação do dólar'], agora: Date.UTC(2026, 11, 29), depoisDe: 2 });
const historia = (...resultados) => [
  { role: 'user', parts: [{ text: 'pergunta' }] }, { role: 'model', parts: resultados.map(() => ({ functionCall: { name: 'pesquisar', args: {} } })) },
  { role: 'user', parts: resultados.map((result) => ({ functionResponse: { name: 'pesquisar', response: { result } } })) }, { role: 'model', parts: [{ text: 'resposta' }] },
];

test('a conversa reaberta: as fontes voltam para a resposta; as do Google só com o nome e a pesquisa', () => {
  const [, agente] = C.paraExibicao(historia(ABERTA, DO_GOOGLE));
  assert.deepEqual(agente.fontes, [
    { titulo: 'Santos Dumont — Wikipédia', uri: 'https://pt.wikipedia.org/wiki/Santos_Dumont' }, { titulo: 'Manchete — jornal.exemplo, 28/12/2026', uri: 'https://jornal.exemplo/a' }, { titulo: 'site1.exemplo' }]);
  assert.deepEqual(agente.consultas, ['dólar hoje', 'cotação do dólar']);
  // o mesmo que a pessoa viu na hora
  assert.deepEqual(agente.fontes.slice(0, 2), P.fontesDe(itens));
  // outra ferramenta com um texto igual não vira fonte, e um resultado esquisito não derruba a lista
  const outra = historia(ABERTA);
  outra[2].parts[0].functionResponse.name = 'web_fetch';
  assert.ok(!('fontes' in C.paraExibicao(outra)[1]));
  for (const mau of [undefined, null, 7, {}, [], '[PESQUISA NA INTERNET: ', '[PESQUISA NA INTERNET: "x"]\n[1] a\njavascript:alert(1)\n[2] b\nhttps://a"onclick=1']) assert.ok(!('fontes' in C.paraExibicao(historia(mau))[1]), String(mau));
});

test('o site: as fontes chegam antes do fim da resposta e voltam ao recarregar', async (t) => {
  const site = require('../src/site/servidor');
  const token = 'p'.repeat(32);
  const s = site.criarServidorSite({
    token, pasta: fs.mkdtempSync(path.join(HOME, 'proj-')), conversas: require('../src/conversas').criarStore(), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, log: () => {},
    conversar: site.conversarComAgente({
      loadConfig: () => ({}),
      runOnce: async (p) => ({ text: 'resposta', history: [...historia(ABERTA)].map((m, i) => (i ? m : { role: 'user', parts: [{ text: p }] })), fontes: [...P.fontesDe(itens), { titulo: 'g1.exemplo', uri: 'https://vertexaisearch.exemplo/r', google: true }], consultas: ['dólar hoje'] }),
    }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const pedir = (caminho, corpo) => fetch(`http://127.0.0.1:${s.servidor.address().port}${caminho}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const eventos = (await (await pedir('/api/conversa', { texto: 'pergunta' })).text()).trim().split('\n').map((l) => JSON.parse(l));
  const tipos = eventos.map((e) => e.tipo);
  assert.ok(tipos.indexOf('fontes') >= 0 && tipos.indexOf('fontes') < tipos.indexOf('resposta'), tipos.join());
  const ev = eventos.find((e) => e.tipo === 'fontes');
  assert.deepEqual(ev.fontes, [...P.fontesDe(itens).map(({ uri, titulo }) => ({ uri, titulo })), { uri: 'https://vertexaisearch.exemplo/r', titulo: 'g1.exemplo' }]);
  assert.deepEqual(ev.consultas, ['dólar hoje']);
  const volta = await (await pedir('/api/historico', {})).json();
  assert.deepEqual(volta.mensagens.at(-1).fontes, P.fontesDe(itens));
});
