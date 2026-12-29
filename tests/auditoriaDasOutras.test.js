'use strict';
// v0.112.0: a auditoria das páginas que a paginasAuditoria não abria. Ela confere as mais usadas, com estados (uma
// resposta, a permissão, a gaveta); aqui, TODAS as outras que o site e a versão web servem, tiradas das tabelas do próprio
// programa: uma página nova já entra sozinha. As mesmas regras (tests/auditoriaPagina.js), nas mesmas telas e temas, com
// a volta do Tab, a tela com "menos movimento" e o que a página tem dobrado (cada "saiba mais" aberto, cada aba). Duas
// páginas de cada vez, em navegadores separados.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-auditoria-outras-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const A = require('./auditoriaPagina');
const wc = require('../src/webCommands');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const COMBINACOES = [
  [A.TELAS.celular, 'light'], [A.TELAS.celular, 'dark'], [A.TELAS.computador, 'light'], [A.TELAS.computador, 'dark'], [A.TELAS.pequeno, 'light'],
];
// o que cada auditoria já abre em paginasAuditoria.test.js
const JA_NO_SITE = new Set(A.PAGINAS);
const JA_NA_WEB = new Set(['/', '/chat', '/estudo', '/xadrez', '/musica', '/treino', '/design', '/bichinho', '/voz', '/biblia', '/web']);

const SERVIDOR = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'servidor.js'), 'utf8');
const doSite = [...SERVIDOR.matchAll(/^ {2}'(\/[a-z-]*)': \['[a-z-]+\.html', HTML\]/gm)].map((m) => m[1]).filter((p) => !JA_NO_SITE.has(p));
const daWeb = Object.keys(wc.PAGINAS_DO_SITE).map((n) => (n === 'index.html' ? '/' : `/${n.replace(/\.html$/, '')}`)).filter((p) => !JA_NA_WEB.has(p));

/** O que a página tem dobrado: tudo o que abre e fecha, aberto, e cada aba escolhida, uma por vez. */
async function desdobrar(ses) {
  const achados = [];
  const naTela = '((el) => el.getClientRects().length > 0)';
  const dobras = await ses.js(`(() => { const d = [...document.querySelectorAll('details:not([open])')].filter(${naTela}); d.forEach((x) => { x.open = true; }); return d.length; })()`);
  if (dobras) { await A.dormir(200); achados.push(...(await ses.problemas()).map((p) => `tudo aberto: ${p}`)); }
  const abas = await ses.js(`[...document.querySelectorAll('[role=tab]')].filter(${naTela}).length`);
  for (let i = 1; i < abas; i++) {
    const nome = await ses.js(`(() => { const b = [...document.querySelectorAll('[role=tab]')].filter(${naTela})[${i}]; b.click(); return b.textContent.trim(); })()`);
    await A.dormir(150);
    achados.push(...(await ses.problemas()).map((p) => `aba ${nome}: ${p}`));
  }
  return achados;
}

/** Cada página da fila em todas as telas e temas, o Tab no computador e as animações com "menos movimento". */
async function auditarFila(t, { fila, abrirPrimeiro = null }) {
  const problemas = [];
  const um = async () => {
    const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
    await nav.iniciar();
    try {
      const ses = A.criarSessao(nav);
      if (abrirPrimeiro) await ses.abrir(abrirPrimeiro); // a chave da sessão vem no endereço da primeira
      for (let x; (x = fila.shift());) {
        const [nome, url] = x;
        for (const [tela, tema] of COMBINACOES) {
          await ses.emular(tela, tema);
          await ses.abrir(url);
          // o `gemini-code webapp` só entrega os arquivos: a Central conta que o servidor dela não está aqui (com ele, centralNavegador)
          for (const p of (await ses.problemas()).filter((x) => !(x.includes('status of 405') && x.includes('/api/gc-backend/session')))) problemas.push(`${nome} (${tela.nome}, ${tema === 'light' ? 'claro' : 'escuro'}): ${p}`);
          if ((tela === A.TELAS.celular && tema === 'dark') || tela === A.TELAS.pequeno) for (const p of await desdobrar(ses)) problemas.push(`${nome} (${tela.nome}, ${tema === 'light' ? 'claro' : 'escuro'}), ${p}`);
        }
        await ses.emular(A.TELAS.computador, 'light', { menosMovimento: true });
        await ses.abrir(url);
        for (const p of await ses.animacoes()) problemas.push(`${nome}: ${p}`);
        const { achados, paradas } = await ses.teclado();
        if (paradas < 1) problemas.push(`${nome}: o Tab não parou em nada`);
        for (const p of achados) problemas.push(`${nome} (Tab): ${p}`);
      }
    } finally {
      await nav.fechar();
    }
  };
  await Promise.all([um(), um()]);
  assert.deepEqual([...new Set(problemas)], [], `\n  - ${[...new Set(problemas)].join('\n  - ')}`);
}

test('auditoria das outras páginas do site (as que a paginasAuditoria não abre)', { skip: pular, timeout: 240000 }, async (t) => {
  assert.ok(doSite.length >= 5, `poucas páginas lidas do servidor: ${doSite}`);
  const site = require('../src/site/servidor');
  const s = site.criarServidorSite({ conversar: async () => ({ texto: '', historico: [] }), aprendiz: A.aprendizDeExemplo(path.join(HOME, 'aprendizado')), pasta: HOME, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, melhorarPadrao: () => false });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const base = `http://127.0.0.1:${s.servidor.address().port}`;
  await auditarFila(t, { fila: doSite.map((p) => [p, `${base}${p}`]), abrirPrimeiro: s.endereco('/chat') });
});

test('auditoria das outras páginas da versão web (as que a paginasAuditoria não abre)', { skip: pular, timeout: 240000 }, async (t) => {
  assert.ok(daWeb.length >= 10, `poucas páginas lidas da versão web: ${daWeb}`);
  const s = wc.criarServidor();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => s.close());
  const base = `http://127.0.0.1:${s.address().port}`;
  await auditarFila(t, { fila: daWeb.map((p) => [`web ${p}`, `${base}${p}`]) });
});
