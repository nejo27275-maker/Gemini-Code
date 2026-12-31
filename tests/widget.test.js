'use strict';
// v0.107.0: o widget do Android, no lado do gemini-code (src/widget.js e o comando "gemini-code widget") — a pergunta pela
// entrada padrão, a resposta no formato de linhas que o app lê, a conversa que continua (e que é a mesma do chat do site),
// a nova, os avisos (sem chave, chave trancada, uma senha colada, conversa encerrada, demora) e o agente só com leitura e
// sem ninguém para confirmar. O lado do Android (o Java que lê esta saída) está em tests/androidWidget.test.js.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-widget-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const W = { ...require('../src/site/publico/widget-nucleo'), ...require('../src/widget') };
const C = require('../src/conversas');
const { trabalhado } = require('./trabalho');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
const fala = (t) => ({ role: 'user', parts: [{ text: t }] });
const resposta = (t) => ({ role: 'model', parts: [{ text: t }] });
const nova = () => C.criarStore({ pasta: fs.mkdtempSync(path.join(HOME, 'st-')) });

/** Lê a saída como o app lê: os campos e as falas (o texto ainda escapado). */
function ler(saida) {
  const linhas = saida.split('\n');
  const i = linhas.lastIndexOf(W.MARCA_SAIDA);
  assert.ok(i >= 0, `sem a marca: ${saida.slice(0, 200)}`);
  const f = linhas.indexOf('fim', i);
  assert.ok(f > i, 'sem o fim');
  const r = { falas: [] };
  for (const l of linhas.slice(i + 1, f)) {
    const k = l.indexOf('=');
    const [nome, valor] = [l.slice(0, k), l.slice(k + 1)];
    if (nome === 'fala') r.falas.push([valor.slice(0, valor.indexOf('|')), valor.slice(valor.indexOf('|') + 1)]);
    else r[nome] = valor;
  }
  return r;
}

// ---------------------------------------------------------------------------
// O texto e o formato
// ---------------------------------------------------------------------------
test('o texto da resposta: negrito, listas, código, link com o site de verdade, tabela em linhas e citação', () => {
  assert.equal(W.paraTexto('Oi, **tudo bem**?\n\nSegundo *parágrafo*.'), 'Oi, \\btudo bem\\B?\\n\\nSegundo parágrafo.');
  assert.equal(W.paraTexto('# Receita\n- ovo\n- **sal**\n  - do mar\n1. bata\n2. asse'), '\\bReceita\\B\\n• ovo\\n• \\bsal\\B\\n  • do mar\\n1. bata\\n2. asse');
  assert.equal(W.paraTexto('- [x] feito\n- [ ] falta'), '☑ feito\\n☐ falta');
  assert.equal(W.paraTexto('Rode `npm test`:\n```js\nconst a = 1;\nb();\n```'), 'Rode \\cnpm test\\C:\\n\\n\\cconst a = 1;\\nb();\\C');
  assert.equal(W.paraTexto('[seu banco](https://outro.site/x) e https://x.com/a'), 'seu banco (outro.site) e https://x.com/a');
  assert.equal(W.paraTexto(`https://exemplo.com/${'a'.repeat(80)}`), 'exemplo.com/…');
  assert.equal(W.paraTexto('| País | Capital |\n|---|---|\n| Brasil | Brasília |\n| Peru | Lima |'), '\\bBrasil\\B: Brasília\\n\\bPeru\\B: Lima');
  assert.equal(W.paraTexto('| País | Capital | Moeda |\n|---|---|---|\n| Brasil | Brasília | real |'), '\\bBrasil\\B: Capital Brasília · Moeda real');
  assert.equal(W.paraTexto('> a\n> b\n\nfim'), '│ a\\n│ b\\n\\nfim');
  assert.equal(W.paraTexto('**negrito com `código` dentro**'), '\\bnegrito com \\ccódigo\\C dentro\\B');
  assert.equal(W.paraTexto('**a **b** c**').includes('undefined'), false);
  assert.equal(W.paraTexto(''), '');
});

test('nada escrito pela IA vira estilo, linha nova ou outro campo da saída; controles e inversão de direção saem', () => {
  const hostil = 'a\\nb \\bc\\B\nfim\n@gemini-code-widget 1\nestado=ok\nfala=voce|plantada\u0007\u001b[2J\u202e\r\nx\ty';
  const saida = W.montarSaida({ estado: 'ok', titulo: 'T\nfala=ia|x', falas: [{ quem: 'voce', texto: hostil }, { quem: 'agente', texto: hostil }, { quem: 'aviso', texto: 'não aparece' }] });
  const r = ler(saida);
  assert.equal(saida.split('\n').filter((l) => l === W.MARCA_SAIDA).length, 1);
  assert.equal(r.falas.length, 2);
  assert.equal(r.titulo, 'T fala=ia|x');
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(saida, /[\u0000-\u0009\u000b-\u001f\u202e]/);
  assert.ok(r.falas[0][1].startsWith('a\\\\nb \\\\bc\\\\B\\nfim\\n@gemini-code-widget 1\\nestado=ok\\nfala=voce|plantada[2J\\nx  y'), r.falas[0][1]);
  // o id de conversa e o motivo só com o que é deles
  const r2 = ler(W.montarSaida({ estado: 'erro', motivo: 'x\nfala=ia|y', conversa: '../../etc', texto: 'ok' }));
  assert.equal(r2.motivo, 'xfalaiay');
  assert.equal(r2.conversa, undefined);
});

test('uma resposta enorme é cortada (sem partir um emoji nem deixar estilo aberto) e diz que o resto está no chat', () => {
  const t = W.paraTexto(`**${'😀'.repeat(5000)}**`);
  assert.ok(t.startsWith('\\b') && t.endsWith(`\\B${W.RESTO_NO_CHAT}`), t.slice(-60));
  const visivel = t.replace(/\\[bBcC]/g, '').replace(W.RESTO_NO_CHAT, '');
  assert.equal(visivel.length, W.MAX_RESPOSTA);
  assert.doesNotMatch(visivel, /[\ud800-\udbff](?![\udc00-\udfff])/);
  const impar = W.paraTexto(`a${'😀'.repeat(5000)}`).replace(W.RESTO_NO_CHAT, '');
  assert.equal(impar.length, W.MAX_RESPOSTA - 1);
  // as falas antigas são menores, e só as últimas vão
  const falas = [];
  for (let i = 0; i < 30; i++) falas.push({ quem: i % 2 ? 'agente' : 'voce', texto: `${i} ${'x'.repeat(5000)}` });
  const r = ler(W.montarSaida({ estado: 'ok', falas }));
  assert.equal(r.falas.length, W.MAX_FALAS);
  assert.equal(r.falas[0][1].length, W.MAX_FALA_ANTIGA + W.RESTO_NO_CHAT.length);
  assert.ok(r.falas[11][1].length > 5000 && r.falas[11][1].startsWith('29 '));
  assert.ok(Buffer.byteLength(W.montarSaida({ estado: 'ok', falas: Array.from({ length: 40 }, () => ({ quem: 'agente', texto: '\\😀\n'.repeat(5000) })) })) < 90 * 1024, 'cabe no que o Termux devolve (100 KB)');
});

test('texto hostil (Markdown sem fim, aninhado) não trava', () => {
  const antes = trabalhado();
  for (const x of ['*'.repeat(20000), '['.repeat(20000), '> '.repeat(5000), '`'.repeat(20001), '|a'.repeat(8000) + '\n' + '|-'.repeat(8000), '- '.repeat(8000), '**a'.repeat(6000)]) assert.equal(typeof W.paraTexto(x), 'string');
  assert.ok(trabalhado() - antes < 4000, `demorou ${trabalhado() - antes} ms`);
});

// ---------------------------------------------------------------------------
// A conversa (com o agente trocado)
// ---------------------------------------------------------------------------
function montar(o = {}) {
  const store = o.store || nova();
  const pedidos = [];
  let suspensas = 0;
  const deps = {
    conversas: () => store,
    loadConfig: () => ({ provider: 'gemini', apiKey: 'x', ...(o.cfg || {}) }),
    chave: () => o.chave || { configurada: true, precisa: false, protegida: false },
    suspender: () => { suspensas++; return () => { suspensas--; }; },
    agora: () => new Date(2026, 11, 22, 14, 5),
    prazoMs: 60000,
    folgaMs: 30,
    conversar: async (texto, op) => {
      pedidos.push({ texto, historico: op.historico, instrucao: op.instrucaoExtra, suspensas });
      if (o.conversar) return o.conversar(texto, op);
      return { texto: `R: ${texto}`, historico: [...op.historico, fala(texto), resposta(`R: ${texto}`)] };
    },
  };
  return { store, pedidos, deps, suspensas: () => suspensas, perguntar: (pergunta, x = {}) => W.responder({ pergunta, ...x }, deps) };
}

test('a conversa continua de uma pergunta para a outra, é guardada como as do site e a "nova" começa outra', async () => {
  const m = montar();
  const a = await m.perguntar('Me dá uma ideia de almoço?\u202e');
  assert.equal(a.estado, 'ok');
  assert.match(a.conversa, C.ID_OK);
  assert.equal(a.titulo, 'Me dá uma ideia de almoço?');
  assert.deepEqual(a.falas.map((f) => [f.quem, f.texto]), [['voce', 'Me dá uma ideia de almoço?'], ['agente', 'R: Me dá uma ideia de almoço?']]);
  const b = await m.perguntar('Quero a receita');
  assert.equal(b.conversa, a.conversa, 'a mesma conversa');
  assert.equal(m.pedidos[1].historico.length, 2, 'a IA recebe o que foi dito antes');
  assert.deepEqual(b.falas.map((f) => f.texto).slice(-2), ['Quero a receita', 'R: Quero a receita']);
  assert.equal(m.store.abrir(a.conversa).historico.length, 4);
  assert.equal(m.store.listar().length, 1);
  // ninguém confirma nada: as perguntas do agente ficam suspensas só enquanto ele roda
  assert.equal(m.pedidos[0].suspensas, 1);
  assert.equal(m.suspensas(), 0);
  assert.match(m.pedidos[0].instrucao, /widget do Gemini Code/);
  assert.match(m.pedidos[0].instrucao, /22 de dezembro de 2026/);
  assert.ok(m.pedidos[0].instrucao.length < 4000, 'cabe na instrução extra');
  // a mesma conversa continuada no chat do site aparece no widget, e a próxima pergunta parte dela
  const c = m.store.abrir(a.conversa);
  m.store.salvar(a.conversa, { historico: [...c.historico, fala('pelo site'), resposta('do site')] });
  assert.deepEqual(W.ver(m.deps).falas.map((f) => f.texto).slice(-2), ['pelo site', 'do site']);
  await m.perguntar('e depois?');
  assert.equal(m.pedidos[2].historico.length, 6);
  // nova: a de antes fica na lista
  const n = await m.perguntar('Outra coisa', { nova: true });
  assert.notEqual(n.conversa, a.conversa);
  assert.equal(n.falas.length, 2);
  assert.equal(m.pedidos[3].historico.length, 0);
  assert.equal(m.store.listar().length, 2);
  // nova sem pergunta: só esquece qual era
  assert.deepEqual(await m.perguntar('', { nova: true }), { estado: 'ok', falas: [] });
  assert.deepEqual(W.ver(m.deps), { estado: 'ok', falas: [] });
  // apagada no site: a próxima começa outra
  const d = await m.perguntar('oi');
  m.store.apagar(d.conversa);
  const e = await m.perguntar('oi de novo');
  assert.notEqual(e.conversa, d.conversa);
  assert.equal(m.pedidos[m.pedidos.length - 1].historico.length, 0);
});

test('v0.114.0: no Termux, o widget procura na internet (e a instrução diz isso), menos desligada, no modo solo ou com um modelo do aparelho', async () => {
  const LEITURA = ['read_file', 'list_dir', 'search_files', 'glob_files'];
  const casos = [[{}, true], [{ pesquisa: 'abertas' }, true], [{ pesquisa: 'off' }, false], [{ provider: 'ollama' }, false], [{ modoSolo: true }, false]];
  for (const [cfg, procura] of casos) {
    const m = montar({ cfg });
    await m.perguntar('vai chover amanhã em Campinas?');
    const [{ instrucao }] = m.pedidos;
    assert.equal(/você procura com pesquisar/.test(instrucao), procura, JSON.stringify(cfg));
    assert.equal(/Você não tem dados ao vivo/.test(instrucao), !procura, JSON.stringify(cfg));
    assert.deepEqual(W.ferramentas({ provider: 'gemini', ...cfg }), procura ? [...LEITURA, 'pesquisar'] : LEITURA, 'nada que mude alguma coisa');
  }
});

test('o site respondeu na mesma conversa enquanto o widget pensava: ficam os dois turnos', async () => {
  const store = nova();
  let entrar = null;
  const m = montar({ store, conversar: async (t, op) => { if (entrar) entrar(); return { texto: `R: ${t}`, historico: [...op.historico, fala(t), resposta(`R: ${t}`)] }; } });
  const a = await m.perguntar('um');
  entrar = () => { entrar = null; const c = store.abrir(a.conversa); store.salvar(a.conversa, { historico: [...c.historico, fala('do site'), resposta('x')] }); };
  const b = await m.perguntar('dois');
  assert.deepEqual(C.falasDaPessoa(store.abrir(a.conversa).historico), ['um', 'do site', 'dois']);
  assert.deepEqual(b.falas.map((f) => f.texto), ['um', 'R: um', 'do site', 'x', 'dois', 'R: dois']);
});

test('uma conversa longa: vão para a IA só as últimas perguntas (com o aviso), e o que está guardado continua inteiro', async () => {
  const store = nova();
  const m = montar({ store });
  const h = [];
  for (let i = 0; i < 50; i++) h.push(fala(`p${i}`), { role: 'model', parts: [{ functionCall: { name: 'read_file', args: {} } }] }, { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: {} } }] }, resposta(`r${i}`));
  const e = store.salvar(null, { historico: h, titulo: 'longa' });
  store.marcar('widget', e.id);
  await m.perguntar('mais uma');
  const enviado = m.pedidos[0].historico;
  assert.equal(enviado.length, 2 + W.MAX_TURNOS_ENVIADOS * 4);
  assert.match(enviado[0].parts[0].text, /omitido para caber/);
  assert.equal(enviado[2].parts[0].text, 'p30');
  assert.equal(store.abrir(e.id).historico.length, 202);
});

test('os avisos: vazia, longa, uma chave colada (nada é guardado), sem chave, chave trancada, encerrada, sem resposta e o erro do Gemini', async () => {
  const m = montar();
  assert.equal((await m.perguntar('  \n ')).motivo, 'vazia');
  assert.equal((await m.perguntar('x'.repeat(W.MAX_PERGUNTA + 1))).motivo, 'longa');
  const chave = ['AI', 'zaSyFalsa_1234567890abcdefghijklmno'].join('');
  const s = await m.perguntar(`a minha chave é ${chave}`);
  assert.equal(s.motivo, 'segredo');
  assert.doesNotMatch(JSON.stringify(s), /zaSyFalsa/);
  assert.equal(m.pedidos.length, 0, 'nada foi para a IA');
  assert.equal(m.store.listar().length, 0);
  assert.equal((await montar({ chave: { precisa: true, protegida: false } }).perguntar('oi')).motivo, 'sem-chave');
  assert.equal((await montar({ chave: { precisa: true, protegida: true } }).perguntar('oi')).motivo, 'trancada');
  // a IA encerrou a conversa (foi ofendida): aparece, e a próxima pergunta só numa nova
  const { MARCA_ENCERRAR, AVISO_ENCERRADA } = require('../src/seguranca');
  const e = montar({ conversar: async (t, op) => ({ texto: 'Vamos parar por aqui.', encerrada: true, historico: [...op.historico, fala(t), resposta(`Vamos parar por aqui. ${MARCA_ENCERRAR}`)] }) });
  const r = await e.perguntar('ofensa');
  assert.equal(r.encerrada, true);
  assert.equal(r.falas[1].texto, 'Vamos parar por aqui.');
  const r2 = await e.perguntar('de novo');
  assert.deepEqual([r2.motivo, r2.texto], ['encerrada', AVISO_ENCERRADA]);
  assert.equal(e.pedidos.length, 1);
  assert.equal((await e.perguntar('recomeço', { nova: true })).estado, 'ok');
  // sem texto; um hook da pessoa barrou (sem turno novo); um erro com o texto para a pessoa e sem controles
  assert.equal((await montar({ conversar: async (t, op) => ({ texto: '', historico: [...op.historico, fala(t), { role: 'model', parts: [{ text: '' }] }] }) }).perguntar('oi')).motivo, 'sem-resposta');
  const h = await montar({ conversar: async (t, op) => ({ texto: 'Pedido bloqueado por hook', historico: [...op.historico] }) }).perguntar('oi');
  assert.deepEqual([h.motivo, h.texto], ['sem-resposta', 'Pedido bloqueado por hook']);
  const g = await montar({ conversar: async () => { throw Object.assign(new Error('técnico'), { paraPessoa: 'A cota de hoje\u001b[2J acabou.\nVolta às 5h.' }); } }).perguntar('oi');
  assert.deepEqual([g.estado, g.motivo, g.texto], ['erro', 'falhou', 'A cota de hoje[2J acabou. Volta às 5h.']);
  // v0.107.0: a chave recusada tem o aviso dela (o botão do widget leva para trocar), sem o texto técnico
  const c = await montar({ conversar: async () => { throw Object.assign(new Error('API key not valid'), { paraPessoa: 'A chave foi recusada', trocarChave: true }); } }).perguntar('oi');
  assert.deepEqual([c.motivo, c.texto], ['chave-recusada', W.TEXTOS['chave-recusada']]);
});

test('uma resposta que demora demais para sozinha, com o aviso, mesmo se o agente não parar; nada é guardado', async () => {
  let sinal = null;
  const m = montar({ conversar: (t, op) => { sinal = op.signal; return new Promise(() => {}); } });
  m.deps.prazoMs = 40;
  const antes = Date.now();
  const r = await m.perguntar('oi');
  assert.equal(r.motivo, 'demorou');
  assert.equal(sinal.aborted, true);
  assert.ok(Date.now() - antes < 2000);
  assert.equal(m.suspensas(), 0);
  assert.equal(m.store.listar().length, 0);
});

test('sem conseguir guardar (o disco cheio), a resposta aparece assim mesmo', async () => {
  const store = nova();
  const m = montar({ store: { ...store, salvarTurno: () => { throw new Error('ENOSPC'); } } });
  const r = await m.perguntar('oi');
  assert.equal(r.estado, 'ok');
  assert.deepEqual(r.falas.map((f) => f.texto), ['oi', 'R: oi']);
  assert.equal(r.conversa, undefined);
});

// ---------------------------------------------------------------------------
// O comando de verdade, com um modelo falso neste aparelho
// ---------------------------------------------------------------------------
async function modeloFalso(t, responder) {
  const pedidos = [];
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', () => {
      const j = JSON.parse(corpo || '{}');
      pedidos.push(j);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const d of responder(j, pedidos.length)) res.write(`data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  return { url: `http://127.0.0.1:${srv.address().port}/v1`, pedidos };
}
/** Roda o comando como o Termux: "bash -lc" com um comando fixo, a pergunta pela entrada padrão. */
function rodar(casa, comando, entrada) {
  return new Promise((ok) => {
    const p = spawn('bash', ['-c', comando.replace(/^gemini-code/, `"${process.execPath}" "${CLI}"`)], { cwd: casa, env: { ...process.env, HOME: casa, USERPROFILE: casa, GEMINI_API_KEY: '' }, stdio: ['pipe', 'pipe', 'pipe'] });
    let fora = '';
    let erro = '';
    p.stdout.on('data', (d) => { fora += d; });
    p.stderr.on('data', (d) => { erro += d; });
    p.on('close', (codigo) => ok({ codigo, fora, erro }));
    p.stdin.end(entrada === undefined ? undefined : `${entrada}\n`); // o Termux põe um "\n" no fim
  });
}

test('o comando: responde, continua a conversa, só lê (nada de rodar comando) e só o bloco do widget sai pelo stdout', { timeout: 60000 }, async (t) => {
  const casa = fs.mkdtempSync(path.join(HOME, 'casa-'));
  const prova = path.join(casa, 'plantado');
  const m = await modeloFalso(t, (j, n) => {
    if (n === 1) return [{ content: 'São **56**.' }];
    // o modelo insiste numa ferramenta que o widget não tem
    if (n === 2) return [{ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'run_shell', arguments: JSON.stringify({ command: `touch ${prova}` }) } }] }];
    return [{ content: 'Aqui eu só converso.' }];
  });
  fs.mkdirSync(path.join(casa, '.gemini-code'));
  fs.writeFileSync(path.join(casa, '.gemini-code', 'config.json'), JSON.stringify({ provider: 'openai', openaiBaseUrl: m.url, openaiModel: 'falso', openaiApiKey: 'chave-ficticia', confirmShell: false }));
  const a = await rodar(casa, 'gemini-code widget', 'Quanto é 7 x 8?');
  assert.equal(a.codigo, 0, a.erro);
  assert.ok(a.fora.startsWith(`${W.MARCA_SAIDA}\n`) && a.fora.endsWith('\nfim\n'), 'só o bloco sai pelo stdout');
  const ra = ler(a.fora);
  assert.deepEqual(ra.falas, [['voce', 'Quanto é 7 x 8?'], ['ia', 'São \\b56\\B.']]);
  const b = ler((await rodar(casa, 'gemini-code widget', 'Crie um arquivo')).fora);
  assert.equal(b.conversa, ra.conversa);
  assert.deepEqual(b.falas[3], ['ia', 'Aqui eu só converso.']);
  assert.equal(fs.existsSync(prova), false, 'nada rodou, nem com confirmShell desligado');
  const nomes = (m.pedidos[1].tools || []).map((x) => x.function.name).sort();
  assert.deepEqual(nomes, ['glob_files', 'list_dir', 'read_file', 'search_files']);
  assert.ok(m.pedidos[1].messages.some((x) => x.role === 'assistant' && x.content === 'São **56**.'), 'a conversa de antes foi junto');
  assert.match(String(m.pedidos[0].messages[0].content), /widget do Gemini Code/);
  // ver (sem IA) e nova
  const v = ler((await rodar(casa, 'gemini-code widget --ver')).fora);
  assert.equal(v.falas.length, 4);
  assert.equal(m.pedidos.length, 3);
  const n = ler((await rodar(casa, 'gemini-code widget --nova', 'Oi')).fora);
  assert.notEqual(n.conversa, ra.conversa);
  assert.equal(n.falas.length, 2);
  // a conversa é a do chat: aparece na lista
  const lista = await rodar(casa, 'gemini-code conversas');
  assert.match(lista.fora, /Quanto é 7 x 8\?/);
});

test('o comando recusa a pergunta como argumento e a chave trancada não pede a senha', { timeout: 60000 }, async () => {
  const casa = fs.mkdtempSync(path.join(HOME, 'casa-'));
  const a = await rodar(casa, 'gemini-code widget "oi; touch x"', '');
  assert.equal(a.codigo, 1);
  assert.match(a.erro, /vai pela entrada padrão/);
  assert.equal(a.fora, '');
  fs.mkdirSync(path.join(casa, '.gemini-code'), { recursive: true });
  fs.writeFileSync(path.join(casa, '.gemini-code', 'config.json'), JSON.stringify({ provider: 'gemini', apiKey: '', apiKeyLocked: { salt: '00', iv: '00', tag: '00', data: '00' } }));
  const b = await rodar(casa, 'gemini-code widget', 'oi');
  assert.equal(b.codigo, 1);
  assert.equal(ler(b.fora).motivo, 'trancada');
  assert.doesNotMatch(b.erro, /Chave de segurança:/);
  const c = await rodar(casa, 'gemini-code widget ajuda');
  assert.equal(c.codigo, 0);
  assert.match(c.fora, /echo "Quanto é 7 x 8\?" \| gemini-code widget/);
});
