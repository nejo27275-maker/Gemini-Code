'use strict';
// v0.73.0: a segurança da conversa (src/site/publico/seguranca-nucleo.js e src/seguranca.js). O que precisa valer:
//   - as regras de conduta entram sempre na instrução de sistema do agente;
//   - os safetySettings vão ao Gemini pelo nível da config (desde o 2.5, o padrão do Google é "Off");
//   - o filtro de palavrões pega a palavra inteira (com ou sem acento, maiúscula ou não) e deixa em paz as palavras
//     comuns que só contêm uma ("computador", "disputa", "pica-pau", o "Cu" do cobre, o termo médico "escroto");
//   - no streaming, cortar o texto em qualquer ponto dá o mesmo resultado que filtrar o texto inteiro;
//   - o site e o terminal mostram filtrado (só o que o agente fala), e a config desliga.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-seguranca-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../src/site/publico/seguranca-nucleo');
const S = require('../src/seguranca');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

test('o filtro: a palavra inteira (com acento, maiúscula), sem mexer nas palavras comuns que só contêm uma', () => {
  assert.equal(N.filtrarPalavroes('Que porra é essa, seu IDIOTA? Mérda! Caralho... fdp'), 'Que p**** é essa, seu I*****? M****! C******... f**');
  for (const inocente of [
    'O computador disputa a reputação.', 'O pica-pau bicou a árvore.', 'Cu (cobre) e Fe (ferro) na tabela periódica.',
    'A bolsa escrotal e o escroto são termos médicos.', 'O pai putativo cumpriu o acordo.', 'Scunthorpe fez um assessment.',
    'Cuidado com o custo do acúmulo.', 'Pau-brasil e rola-bosta (o besouro)?',
  ]) {
    const saida = N.filtrarPalavroes(inocente);
    if (inocente.includes('rola-bosta')) assert.equal(saida, 'Pau-brasil e rola-b**** (o besouro)?', 'a palavra inteira "bosta", mesmo num nome composto');
    else assert.equal(saida, inocente, inocente);
  }
  assert.equal(N.filtrarPalavroes('vai tomar no cu'), 'vai tomar no c**', '"cu" em minúsculas sim');
  assert.equal(N.filtrarPalavroes('foda-se'), 'f***-se');
  assert.equal(N.filtrarPalavroes('What the fuck? Bullshit.'), 'What the f***? B*******.');
  assert.equal(N.filtrarPalavroes(''), '');
  assert.equal(N.filtrarPalavroes(null), '');
  assert.equal(N.ehPalavrao('IMBECIL'), true);
  assert.equal(N.ehPalavrao('imbecilidade'), false, 'só a palavra da lista, nunca um pedaço');
});

test('o filtro no streaming: cortar o texto em qualquer ponto (2 ou 3 pedaços) dá o mesmo que filtrar tudo de uma vez', () => {
  const texto = 'Calma! Não vou xingar: porra, Caralho e idiota viram estrelas; computador e disputa não. Mérda... fim';
  const esperado = N.filtrarPalavroes(texto);
  const pedacos = (cortes) => { const out = []; let ini = 0; for (const c of cortes) { out.push(texto.slice(ini, c)); ini = c; } out.push(texto.slice(ini)); return out; };
  const rodar = (lista) => { const f = N.criarFiltro(); let s = ''; for (const p of lista) s += f.empurrar(p); return s + f.fim(); };
  for (let i = 0; i <= texto.length; i++) assert.equal(rodar(pedacos([i])), esperado, `corte em ${i}`);
  for (let i = 0; i <= texto.length; i += 3) for (let j = i; j <= texto.length; j += 5) assert.equal(rodar(pedacos([i, j])), esperado, `cortes em ${i} e ${j}`);
  // letra por letra
  assert.equal(rodar([...texto]), esperado);
  // uma "palavra" enorme (um hash) não fica presa esperando
  const f = N.criarFiltro();
  const hash = 'a'.repeat(50);
  assert.equal(f.empurrar(hash), hash);
  assert.equal(f.fim(), '');
  // o fim de uma palavra espera o próximo pedaço
  const g = N.criarFiltro();
  assert.equal(g.empurrar('você é um id'), 'você é um ');
  assert.equal(g.empurrar('iota.'), 'i*****.');
});

test('os safetySettings: padrão, família e desligada; um nível desconhecido vale o padrão', () => {
  const padrao = N.configDeSeguranca('padrao');
  assert.deepEqual(padrao.map((x) => x.category), N.CATEGORIAS);
  assert.deepEqual(Object.fromEntries(padrao.map((x) => [x.category, x.threshold])), {
    HARM_CATEGORY_HARASSMENT: 'BLOCK_MEDIUM_AND_ABOVE', HARM_CATEGORY_HATE_SPEECH: 'BLOCK_MEDIUM_AND_ABOVE',
    HARM_CATEGORY_SEXUALLY_EXPLICIT: 'BLOCK_MEDIUM_AND_ABOVE', HARM_CATEGORY_DANGEROUS_CONTENT: 'BLOCK_ONLY_HIGH',
  });
  assert.ok(N.configDeSeguranca('familia').every((x) => /^BLOCK_(LOW|MEDIUM)_AND_ABOVE$/.test(x.threshold)));
  assert.equal(N.configDeSeguranca('desligada'), null);
  assert.deepEqual(N.configDeSeguranca('__proto__'), padrao);
  assert.deepEqual(N.configDeSeguranca(undefined), padrao);
  assert.equal(S.nivelDaConfig({ segurancaConversa: 'familia' }), 'familia');
  assert.equal(S.nivelDaConfig({ segurancaConversa: 'outra' }), 'padrao');
  assert.equal(S.filtroLigado({}), true);
  assert.equal(S.filtroLigado({ filtroPalavroes: false }), false);
  const desligado = S.filtroDaConfig({ filtroPalavroes: false });
  assert.equal(desligado.empurrar('porra'), 'porra');
});

test('o agente: as regras de conduta sempre na instrução de sistema', () => {
  const { buildSystemInstruction } = require('../src/agent');
  const sistema = buildSystemInstruction('Você é o treinador.', { cwd: HOME });
  assert.ok(sistema.includes(N.REGRAS));
  assert.match(N.REGRAS, /Nunca use palavrão, ofensa ou xingamento, nem se pedirem/);
  assert.match(N.REGRAS, /CVV \(188/);
  assert.ok(sistema.indexOf(N.REGRAS) < sistema.indexOf('Você é o treinador.'), 'antes do papel do aliado');
});

test('o Gemini recebe os safetySettings do nível da config (e nada com "desligada")', async () => {
  const cfgPath = path.join(HOME, '.gemini-code', 'config.json');
  const corpos = [];
  const fetchAntes = global.fetch;
  global.fetch = async (url, init) => {
    corpos.push(JSON.parse(init.body));
    return { ok: true, status: 200, statusText: 'OK', headers: new Headers(), json: async () => ({ candidates: [{ content: { parts: [{ text: 'oi' }] }, finishReason: 'STOP' }] }) };
  };
  try {
    const { saveConfig } = require('../src/config');
    fs.writeFileSync(cfgPath, JSON.stringify({ apiKey: 'K', model: 'm-fake', configVersion: 99 }));
    const { chatWithTools, generateText } = require('../src/gemini');
    await chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
    assert.deepEqual(corpos[0].safetySettings, N.configDeSeguranca('padrao'));
    saveConfig({ segurancaConversa: 'desligada' });
    await chatWithTools({ history: [{ role: 'user', parts: [{ text: 'oi' }] }] });
    assert.equal(corpos[1].safetySettings, undefined);
    saveConfig({ segurancaConversa: 'familia' });
    await generateText({ prompt: 'oi' });
    assert.deepEqual(corpos[2].safetySettings, N.configDeSeguranca('familia'));
    assert.deepEqual(corpos[2].contents, [{ role: 'user', parts: [{ text: 'oi' }] }]);
  } finally {
    global.fetch = fetchAntes;
  }
});

test('os comandos: config set-seguranca e set-palavroes (e o uso quando o valor não presta)', async () => {
  const { loadConfig, saveConfig } = require('../src/config');
  const cc = require('../src/configCommands');
  const rodar = async ([sub, ...args]) => String(cc.aplicar(sub, args, saveConfig));
  assert.match(await rodar(['set-seguranca', 'familia']), /família/);
  assert.equal(loadConfig().segurancaConversa, 'familia');
  assert.match(await rodar(['set-seguranca', 'total']), /^Uso: gemini-code config set-seguranca/);
  assert.equal(loadConfig().segurancaConversa, 'familia');
  assert.match(await rodar(['set-palavroes', 'mostrar']), /não são mais filtrados/);
  assert.equal(loadConfig().filtroPalavroes, false);
  assert.match(await rodar(['set-palavroes', 'filtrar']), /filtrados/);
  assert.equal(loadConfig().filtroPalavroes, true);
  assert.match(await rodar(['set-palavroes', 'sim']), /^Uso:/);
});

// ---------------------------------------------------------------------------
// O site: o que aparece sai filtrado (só as falas do agente)
// ---------------------------------------------------------------------------
function pedir(porta, caminho, corpo, token) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, authorization: `Bearer ${token}` } }, (res) => {
      let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => resolve({ status: res.statusCode, corpo: c }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}
async function subir(t, opcoes) {
  const site = require('../src/site/servidor');
  const token = 's'.repeat(32);
  const s = site.criarServidorSite({ token, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  return (caminho, corpo) => pedir(s.servidor.address().port, caminho, corpo, token);
}
const conversarXingando = async (texto, { historico, onText, onFerramenta }) => {
  onText('Calma, você é um id');
  onText('iota');
  onFerramenta('web_fetch');
  onText(', porra! Fim.');
  return { texto: 'Calma, você é um idiota, porra! Fim.', historico: [...historico, { role: 'user', parts: [{ text: `${texto} porra` }] }, { role: 'model', parts: [{ text: 'Calma, você é um idiota, porra! Fim.' }] }] };
};

test('site: os pedaços, a resposta e o histórico saem sem palavrão (a fala da pessoa fica como ela escreveu); desligado, não mexe', async (t) => {
  const api = await subir(t, { conversar: conversarXingando, filtroPalavroesLigado: () => true });
  const r = await api('/api/conversa', { texto: 'teste' });
  const eventos = r.corpo.trim().split('\n').map((l) => JSON.parse(l));
  const parciais = eventos.filter((e) => e.tipo === 'parcial').map((e) => e.texto);
  assert.equal(parciais.join(''), 'Calma, você é um i*****, p****! Fim.');
  assert.ok(!parciais.some((p) => /idiota|porra|\bid$/.test(p)), 'nenhum pedaço com a palavra (nem o começo dela)');
  const iFerramenta = eventos.findIndex((e) => e.tipo === 'ferramenta');
  assert.equal(eventos.slice(0, iFerramenta).filter((e) => e.tipo === 'parcial').map((e) => e.texto).join(''), 'Calma, você é um i*****', 'o que estava guardado sai antes da ferramenta');
  assert.equal(eventos.find((e) => e.tipo === 'resposta').texto, 'Calma, você é um i*****, p****! Fim.');
  const h = JSON.parse((await api('/api/historico', {})).corpo);
  assert.deepEqual(h.mensagens.map((m) => [m.quem, m.texto]), [['voce', 'teste porra'], ['agente', 'Calma, você é um i*****, p****! Fim.']]);

  const api2 = await subir(t, { conversar: conversarXingando, filtroPalavroesLigado: () => false });
  const r2 = await api2('/api/conversa', { texto: 'teste' });
  const ev2 = r2.corpo.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(ev2.filter((e) => e.tipo === 'parcial').map((e) => e.texto).join(''), 'Calma, você é um idiota, porra! Fim.');
});
