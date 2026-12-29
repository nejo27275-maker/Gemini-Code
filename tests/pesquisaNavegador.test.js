'use strict';
// tests/pesquisaNavegador.test.js (v0.112.0) — as fontes da busca na internet num Chrome/Chromium de verdade: embaixo da
// resposta do chat, no celular em pé e no computador; a lista comprida abre num toque; ao recarregar elas continuam lá (as do
// Google só com o nome); e no modo voz. Pulado sem navegador.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-pesquisa-nav-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const P = require('../src/pesquisa');
const A = require('./auditoriaPagina');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const AGORA = Date.UTC(2026, 11, 29, 15);
const itens = Array.from({ length: 9 }, (_, i) => ({ titulo: `Artigo número ${i + 1} com um título comprido o bastante para passar da largura de um celular em pé`, uri: `https://pt.wikipedia.org/wiki/Artigo_${i + 1}`, site: 'Wikipédia', trecho: 'Um trecho.' }));
const DO_GOOGLE = { uri: `https://vertexaisearch.cloud.google.com/grounding-api-redirect/${'A'.repeat(180)}`, titulo: 'jornal.exemplo' };

test('as fontes embaixo da resposta: no chat (na hora, abrindo a lista e ao recarregar) e no modo voz', { skip: pular, timeout: 120000 }, async (t) => {
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({
    conversas: require('../src/conversas').criarStore(), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, log: () => {},
    conversar: async (texto, o) => {
      const r = 'Segundo a Wikipédia, foi em 1906.';
      o.onText(r);
      const resultados = [P.paraTexto({ consulta: 'x', itens, agora: AGORA }), P.textoDoGoogle({ consulta: 'x', texto: 'y', fontes: [DO_GOOGLE], consultas: ['primeiro voo'], agora: AGORA, depoisDe: 9 })];
      return {
        texto: r, fontes: [...P.fontesDe(itens), { ...DO_GOOGLE, google: true }], consultas: ['primeiro voo'],
        historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: resultados.map(() => ({ functionCall: { name: 'pesquisar', args: {} } })) },
          { role: 'user', parts: resultados.map((result) => ({ functionResponse: { name: 'pesquisar', response: { result } } })) }, { role: 'model', parts: [{ text: r }] }],
      };
    },
  });
  await new Promise((ok) => s.servidor.listen(0, '127.0.0.1', ok));
  t.after(() => s.servidor.close());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const { js, esperar, abrir, emular, problemas } = A.criarSessao(nav);

  for (const [i, [tela, tema]] of [[A.TELAS.pequeno, 'dark'], [A.TELAS.computador, 'light']].entries()) {
    await emular(tela, tema);
    await abrir(s.endereco('/chat'));
    await esperar('document.documentElement.dataset.pronta');
    await js(`(() => { document.getElementById('texto').value = 'quando foi o primeiro voo?'; document.getElementById('form').requestSubmit(); })()`);
    await esperar(`document.querySelectorAll(".msg-agente .fontes").length === ${i + 1}`);
    const visto = () => js(`(() => {
      const f = [...document.querySelectorAll('.msg-agente')].at(-1).querySelector('.fontes');
      return { aVista: [...f.querySelectorAll(':scope > ol > li')].map((l) => l.textContent.slice(0, 16)), mais: f.querySelector('summary').textContent, comeco: f.querySelector('details ol').start,
        guardadas: f.querySelectorAll('details li').length, doGoogle: f.querySelector('details li:last-child a') ? 'link' : 'nome', pesquisa: f.querySelector('.fontes-pesquisas').textContent,
        links: [...f.querySelectorAll('a')].every((a) => a.rel === 'noopener noreferrer' && a.target === '_blank' && a.href.startsWith('https://')) };
    })()`);
    const esperado = { aVista: ['Artigo número 1 ', 'Artigo número 2 ', 'Artigo número 3 ', 'Artigo número 4 '], mais: 'Mais 6 fontes', comeco: 5, guardadas: 6, pesquisa: 'Pesquisado no Google: primeiro voo', links: true };
    assert.deepEqual(await visto(), { ...esperado, doGoogle: 'link' });
    await js(`[...document.querySelectorAll('.fontes details')].at(-1).open = true`);
    await esperar('!document.getElementById("app").dataset.ocupado');
    assert.deepEqual(await problemas(), [], 'contraste, alvos, nomes e nada passando da tela, com a lista aberta');
    // recarregar: as fontes continuam; a do Google só com o nome (o endereço dela não fica guardado)
    await js('window.__antes = true; location.reload()');
    await esperar(`!window.__antes && document.querySelectorAll(".msg-agente .fontes").length === ${i + 1}`);
    assert.deepEqual(await visto(), { ...esperado, doGoogle: 'nome' });
  }

  await emular(A.TELAS.celular, 'light');
  await abrir(s.endereco('/'));
  await esperar('document.documentElement.dataset.pronta');
  await js(`(() => { document.getElementById('texto').value = 'e no modo voz?'; document.getElementById('form').requestSubmit(); })()`);
  await esperar('document.querySelector("#midias .fontes")');
  assert.equal(await js('document.querySelectorAll("#midias .fontes a").length'), 11);
  assert.deepEqual(await problemas(), []);
});
