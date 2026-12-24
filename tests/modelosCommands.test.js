'use strict';
// v0.107.0: "gemini-code modelos" e o "/modelos" do chat (src/modelosCommands.js): a lista numerada de todas as IAs com
// chave, a busca, a troca do Normal e do Ultra pelo número, por um pedaço do nome, pelo nome inteiro ou pelo da IA, e o
// que não pode mudar nada (uma chave colada, um nome que não existe, um número de outra lista). As listas são fictícias.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-modelos-cmd-'));
process.env.HOME = HOME; process.env.USERPROFILE = HOME;
for (const v of Object.keys(process.env)) if (/_API_KEY$/.test(v)) delete process.env[v];
const test = require('node:test');
const assert = require('node:assert/strict');
const { executar, lerAlvo, AJUDA } = require('../src/modelosCommands');
const MN = require('../src/site/publico/modelos-nucleo');
const { _esquecer } = require('../src/ultra');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// chaves FICTÍCIAS de teste, montadas em partes (a varredura de segredos do projeto não pode acusar este arquivo)
const parte = 'chaveficticiadeteste0123456789';
const GEMINI = ['AI', 'za', 'FICTICIA', parte].join('');
const CLAUDE = ['sk', 'ant', 'api03', parte].join('-');
const ROTAS = ['sk', 'or', 'v1', parte].join('-');
const doGemini = MN.arrumar('gemini', ['gemini-3.6-pro', 'gemini-3.6-flash', 'gemini-3.6-flash-lite', 'gemma-4-31b-it', 'gemini-3.6-flash-image'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })));
const doClaude = MN.arrumar('claude', ['claude-opus-9', 'claude-sonnet-9', 'claude-haiku-9'].map((id) => ({ id })));
const daRotas = MN.arrumar('openrouter', [
  { id: 'anthropic/claude-opus-9', name: 'Anthropic: Claude Opus 9', architecture: { output_modalities: ['text'] }, supported_parameters: ['tools'] },
  ...Array.from({ length: 30 }, (_, i) => ({ id: `meta-llama/llama-m${i}`, name: `Llama M${i}`, architecture: { output_modalities: ['text'] }, supported_parameters: i === 3 ? [] : ['tools'] })),
]);

/** Um config na memória, as listas fictícias e o que apareceu na tela. */
function casa(config = {}, { ollama = null, falha = {}, respostas = null, ...mais } = {}) {
  _esquecer();
  let cfg = { apiKey: GEMINI, iaChaves: { claude: CLAUDE, openrouter: ROTAS }, ...config };
  const lidas = [];
  const perguntas = [];
  const ler = {
    gemini: async (o) => { lidas.push(`gemini${o.forcar ? '!' : ''}`); if (falha.gemini) throw falha.gemini; return doGemini; },
    ia: async (id, o) => { lidas.push(`${id}${o.forcar ? '!' : ''}`); if (falha[id]) throw falha[id]; return id === 'claude' ? doClaude : id === 'openrouter' ? daRotas : []; },
    ollama: async () => { lidas.push('ollama'); if (!ollama) throw new Error('fetch failed'); return ollama; },
  };
  const rodar = async (...args) => {
    const antes = [];
    const r = await executar(args, {
      loadConfig: () => cfg,
      saveConfig: (p) => { cfg = Object.fromEntries(Object.entries({ ...cfg, ...p }).filter(([, v]) => v !== undefined)); },
      ler, mostrar: (l) => antes.push(...l),
      ...(respostas ? { interativo: true, ask: async (q) => { perguntas.push(q); return respostas.shift(); } } : {}),
      ...mais,
    });
    return { ...r, tela: [...antes, ...r.linhas].map((l) => l.texto).join('\n') };
  };
  return { rodar, cfg: () => cfg, lidas, perguntas };
}

test('modelos: a lista numerada de todas as IAs com chave, quem responde agora marcado, o limite de cada uma e o Ollama desligado sem barulho', async () => {
  const c = casa();
  const r = await c.rodar();
  assert.equal(r.codigo, 0);
  assert.deepEqual(c.lidas.sort(), ['claude', 'gemini', 'ollama', 'openrouter']);
  assert.match(r.tela, /^Lendo as listas dos seus modelos \(não gasta crédito\)\.\.\.\nNormal: automático: o modelo local nos pedidos simples e o Gemini( \([^)]+\))? nos pesados\nUltra: {2}automático: Gemini 3\.6 Pro\n/);
  assert.match(r.tela, /\nGemini · 4 modelos\n {3}1 {2}Gemini 3\.6 Pro · gemini-3\.6-pro · mais forte {2}← Ultra \(automático\)\n/);
  assert.match(r.tela, /\nClaude · 4 modelos\n {3}5 {2}O de sempre: [^\n]+\n {3}6 {2}Claude Opus 9 · claude-opus-9 · mais forte\n/);
  assert.match(r.tela, /\nOpenRouter · 32 modelos\n[\s\S]*\n {6}e mais 20: gemini-code modelos openrouter\n/);
  assert.ok(!r.tela.includes('Ollama'), 'o Ollama desligado é o normal de quem não usa');
  assert.match(r.tela, /Mais modelos: faltam as chaves de 45 IAs \(GPT, DeepSeek, /);
  // cada número leva ao valor da linha dele
  const linhas = r.linhas.concat().map((l) => l.texto).filter((t) => /^ {0,3}\d+ {2}/.test(t));
  assert.equal(r.mostrados.length, linhas.length);
  assert.equal(r.mostrados[0], 'gemini-3.6-pro');
  assert.equal(r.mostrados[4], 'claude:');
  assert.equal(r.mostrados[5], 'claude:claude-opus-9');
  assert.ok(![GEMINI, CLAUDE, ROTAS].some((k) => r.tela.includes(k)), 'nenhuma chave na tela');

  // a lista inteira de uma IA: pelo nome dela ou com --todos; --atualizar lê de novo
  const so = await c.rodar('openrouter');
  assert.ok(!/Gemini · /.test(so.tela));
  assert.equal(so.mostrados.length, 32);
  assert.match(so.tela, /Llama M3 · meta-llama\/llama-m3 · só conversa, sem ferramentas/);
  assert.ok(!so.tela.includes('e mais'));
  c.lidas.length = 0;
  const todos = await c.rodar('--todos', '--atualizar');
  assert.equal(todos.mostrados.length, 4 + 4 + 32 + 2);
  assert.match(todos.tela, /Ollama \(neste aparelho\): não respondeu \(desligado ou não instalado\)\./);
  assert.deepEqual(c.lidas.sort(), ['claude!', 'gemini!', 'ollama', 'openrouter!']);
});

test('modelos: a busca acha pelo nome, pela marca e pelo nome da IA junto; a que não acha nada diz isso; o Ollama ligado entra', async () => {
  const c = casa({}, { ollama: [{ name: 'qwen3:4b', sizeGB: 2.6 }] });
  assert.deepEqual((await c.rodar('opus')).mostrados, ['claude:', 'claude:claude-opus-9', 'openrouter:anthropic/claude-opus-9'].filter((v) => v !== 'claude:' || /opus/i.test(require('../src/ias').modeloConfigurado('claude', {}))));
  assert.deepEqual((await c.rodar('openrouter', 'llama', '7')).mostrados.sort(), ['openrouter:meta-llama/llama-m17', 'openrouter:meta-llama/llama-m27', 'openrouter:meta-llama/llama-m7']);
  assert.deepEqual((await c.rodar('RÁPIDO')).mostrados.slice(0, 2), ['gemini-3.6-flash', 'gemini-3.6-flash-lite']);
  assert.deepEqual((await c.rodar('qwen3')).mostrados, ['ollama:qwen3:4b']);
  assert.match((await c.rodar('ollama')).tela, /Ollama \(neste aparelho\) · 1 modelo\n {3}1 {2}qwen3:4b · 2\.6 GB\n/);
  const nada = await c.rodar('nadaassim');
  assert.match(nada.tela, /Nenhum modelo com "nadaassim" nas suas listas\./);
  assert.deepEqual(nada.mostrados, []);
  // o que não dá para repetir na tela (um controle do terminal) não aparece
  const estranho = await c.rodar('\u001b[31mx');
  assert.match(estranho.tela, /Nenhum modelo com isso nas suas listas\./);
  assert.ok(!estranho.tela.includes('\u001b'));
});

test('modelos normal|ultra: um pedaço do nome que só um tem, o nome inteiro, o da IA, um local e o automático — o que fica no config é o mesmo da janela do site', async () => {
  const c = casa();
  let r = await c.rodar('ultra', 'claude', 'opus', '9');
  assert.equal(r.codigo, 0);
  assert.equal(r.mudou, 'ultra');
  assert.equal(c.cfg().modeloUltra, 'claude:claude-opus-9', 'o nome igual vence o da OpenRouter, que também tem as palavras');
  assert.match(r.tela, /No Ultra agora responde: Claude Opus 9\.\n[\s\S]*Voltar ao automático: gemini-code modelos ultra auto/);
  r = await c.rodar('normal', 'gemini-3.6-pro');
  assert.deepEqual([r.codigo, c.cfg().provider, c.cfg().model], [0, 'gemini', 'gemini-3.6-pro']);
  r = await c.rodar('normal', 'openrouter:meta-llama/llama-m3');
  assert.equal(c.cfg().provider, 'openrouter');
  assert.equal(c.cfg().iaModelos.openrouter, 'meta-llama/llama-m3');
  assert.equal(c.cfg().model, 'gemini-3.6-pro', 'o Gemini de antes continua escolhido para quando voltar');
  assert.match(r.tela, /No Normal agora responde: OpenRouter · Llama M3\.\nEsse modelo não usa ferramentas: ele só conversa/);
  // só o nome da IA: o de sempre dela, sem ler lista nenhuma
  c.lidas.length = 0;
  r = await c.rodar('normal', 'Claude');
  assert.deepEqual([r.codigo, c.cfg().provider, c.lidas], [0, 'claude', []]);
  await c.rodar('normal', 'ollama');
  assert.equal(c.cfg().provider, 'ollama');
  r = await c.rodar('normal', 'Automático');
  assert.match(r.tela, /^No Normal, de volta ao automático: automático: o modelo local|^No Normal, de volta ao automático: /);
  assert.deepEqual([c.cfg().provider, 'model' in c.cfg()], ['hybrid', false]);
  r = await c.rodar('ultra', 'auto');
  assert.equal(c.cfg().modeloUltra, '');
  assert.match(r.tela, /^No Ultra, de volta ao automático: Gemini 3\.6 Pro\./);
});

test('modelos normal|ultra: o que não muda nada — vários iguais, nome que não existe, número sem lista, IA sem chave, uma chave colada e o modo solo', async () => {
  const c = casa();
  const antes = JSON.stringify(c.cfg());
  const semMudar = async (args, re, codigo = 1) => {
    const r = await c.rodar(...args);
    assert.equal(r.codigo, codigo, `${args.join(' ')}: ${r.tela}`);
    assert.match(r.tela, re, args.join(' '));
    assert.equal(r.mudou, undefined);
    assert.equal(JSON.stringify(c.cfg()), antes, args.join(' '));
    return r;
  };
  const varios = await semMudar(['ultra', 'opus'], /Claude Opus 9 · claude-opus-9[\s\S]*Anthropic: Claude Opus 9 · anthropic\/claude-opus-9[\s\S]*2 modelos com "opus": escreva mais do nome, ou escolha pelo número\./);
  assert.ok(varios.mostrados.includes('openrouter:anthropic/claude-opus-9'));
  await semMudar(['normal', 'nadaassim'], /Nenhum modelo com "nadaassim" nas suas listas\./);
  await semMudar(['normal', 'gemini-9-pro'], /Nada mudou: não achei esse nome na lista do Gemini\. Os nomes: gemini-code modelos gemini/);
  await semMudar(['ultra', 'claude:claude-nada'], /não achei esse nome na lista do Claude/);
  await semMudar(['normal', '3'], /Rode só "gemini-code modelos normal": mostro a lista e pergunto o número\./);
  await semMudar(['ultra', 'gpt'], /Nada mudou: falta a chave do GPT: guarde a chave primeiro\.\ngemini-code ia chave gpt\. Pegue a sua em /);
  await semMudar(['ultra', 'deepseek:deepseek-chat'], /falta a chave do DeepSeek/);
  // sem o modelo e sem terminal para perguntar: a lista e como escolher (é uma consulta: saída 0)
  await semMudar(['ultra'], /Hoje no Ultra: automático: Gemini 3\.6 Pro\.\nEscolha: gemini-code modelos ultra NOME/, 0);
  // uma chave colada no lugar do nome: recusada antes de qualquer leitura, e sem ser repetida
  c.lidas.length = 0;
  for (const args of [['normal', CLAUDE], ['ultra', `claude:${CLAUDE}`], [GEMINI], ['normal', ['CHAVEFICTICIA', 'DETESTE', '0123456789AB'].join('')]]) {
    const r = await semMudar(args, /Isso parece uma chave, não o nome de um modelo/);
    assert.equal(r.chave, true);
    assert.ok(!r.tela.includes(parte.slice(-12)) && !r.tela.includes('0123456789AB'));
  }
  assert.deepEqual(c.lidas, []);
  // no modo solo só o code-ia responde
  const solo = casa({ modoSolo: true });
  const r = await solo.rodar('normal', 'claude');
  assert.equal(r.codigo, 1);
  assert.match(r.tela, /Modo solo ligado/);
  assert.equal(solo.cfg().provider, undefined);
});

test('modelos: uma lista que falhou aparece com o motivo e não esconde as outras; sem poder conferir, o nome escrito inteiro vale com um aviso', async () => {
  const c = casa({}, { falha: { claude: Object.assign(new Error('[Claude] a chave foi recusada (401)'), { paraPessoa: 'a chave foi recusada\u001b[2J' }) } });
  const r = await c.rodar();
  assert.match(r.tela, /Claude: não deu para ler a lista agora \(a chave foi recusada/);
  assert.ok(!r.tela.includes('\u001b'));
  assert.match(r.tela, /Gemini · 4 modelos/);
  const t = await c.rodar('ultra', 'claude:claude-opus-9');
  assert.equal(c.cfg().modeloUltra, 'claude:claude-opus-9');
  assert.match(t.tela, /Não deu para conferir esse nome na lista agora/);
});

test('modelos normal|ultra sem o nome: mostra a lista e pergunta — o número, um pedaço do nome (que pergunta de novo se vários têm) ou Enter para não mudar', async () => {
  let c = casa({}, { respostas: ['6'] });
  let r = await c.rodar('ultra');
  assert.equal(c.cfg().modeloUltra, 'claude:claude-opus-9');
  assert.match(c.perguntas[0], /^Quem responde no Ultra\? O número, um pedaço do nome ou auto \(Enter não muda\): $/);
  assert.match(r.tela, /Hoje no Ultra: automático: Gemini 3\.6 Pro\.[\s\S]*No Ultra agora responde: Claude Opus 9\./);

  // um número que não existe, uma busca com vários, e o número DESSA lista menor
  c = casa({}, { respostas: ['999', 'opus', '2'] });
  r = await c.rodar('normal');
  assert.match(r.tela, /Os números vão de 1 a \d+\./);
  const mostrados = /2 modelos com "opus": qual deles\?/.test(r.tela);
  assert.ok(mostrados, r.tela);
  assert.equal(c.perguntas.length, 3);
  assert.equal(c.cfg().provider, 'claude');
  assert.equal(c.cfg().iaModelos.claude, 'claude-opus-9');

  c = casa({ provider: 'claude' }, { respostas: ['auto'] });
  await c.rodar('normal');
  assert.equal(c.cfg().provider, 'hybrid');
  c = casa({}, { respostas: [''] });
  r = await c.rodar('normal');
  assert.match(r.tela, /Nada mudou\./);
  assert.equal(r.codigo, 0);
  // uma chave colada na pergunta não vira nome de modelo
  c = casa({}, { respostas: [CLAUDE] });
  r = await c.rodar('ultra');
  assert.equal(r.chave, true);
  assert.equal(c.cfg().modeloUltra, undefined);
  // quem só escreve coisas sem sentido não fica preso
  c = casa({}, { respostas: Array(20).fill('nadaassim') });
  r = await c.rodar('ultra');
  assert.equal(r.codigo, 1);
  assert.ok(c.perguntas.length <= 6);
});

test('/modelos no chat: o número é o da última lista mostrada; as dicas falam os comandos do chat', async () => {
  const c = casa({}, { noChat: true });
  const lista = await c.rodar();
  assert.match(lista.tela, /Trocar: \/modelos normal N ou \/modelos ultra N/);
  assert.match(lista.tela, /e mais 20: \/modelos openrouter/);
  const com = (mostrados) => casa({}, { noChat: true, mostrados });
  let d = com(lista.mostrados);
  let r = await d.rodar('ultra', '6');
  assert.equal(d.cfg().modeloUltra, 'claude:claude-opus-9');
  assert.match(r.tela, /Ligar o Ultra: \/ultra\n[\s\S]*Voltar ao automático: \/modelos ultra auto/);
  d = com(lista.mostrados);
  r = await d.rodar('normal', '999');
  assert.match(r.tela, new RegExp(`A última lista vai de 1 a ${lista.mostrados.length}\\.`));
  d = com(null);
  r = await d.rodar('normal', '6');
  assert.match(r.tela, /O número é o da última lista mostrada: rode \/modelos antes\./);
  assert.equal(d.cfg().provider, undefined);
});

test('modelos: o que a pessoa escreveu, sem ir à rede (e a ajuda)', async () => {
  assert.deepEqual(lerAlvo('auto'), { valor: '' });
  assert.deepEqual(lerAlvo('Padrão'), { valor: '' });
  assert.deepEqual(lerAlvo('12'), { numero: 12 });
  assert.deepEqual(lerAlvo('local'), { valor: 'llamacpp:' });
  assert.deepEqual(lerAlvo('code-ia'), { valor: 'code-ia:' });
  assert.deepEqual(lerAlvo('grok'), { valor: 'xai:' });
  assert.deepEqual(lerAlvo('gemini-3.6-pro').conferir, { ia: 'gemini', modelo: 'gemini-3.6-pro' });
  assert.deepEqual(lerAlvo('claude:claude-opus-9').conferir, { ia: 'claude', modelo: 'claude-opus-9' });
  assert.deepEqual(lerAlvo('opus 9'), { texto: 'opus 9' });
  for (const estranho of ['__proto__', 'constructor', 'toString:x', '', null, undefined, {}]) assert.ok('texto' in lerAlvo(estranho), String(typeof estranho));
  const c = casa();
  for (const args of [['ajuda'], ['--help'], ['normal', '--help']]) {
    const r = await c.rodar(...args);
    assert.deepEqual(r.linhas.map((l) => l.texto), AJUDA);
  }
  assert.deepEqual(c.lidas, []);
  // --chave: os nomes que servem ao resto do gemini-code, também os de imagem
  const r = await casa({}, { listarDaChave: async () => [{ name: 'gemini-3.6-flash', displayName: 'Gemini 3.6 Flash' }, { name: 'gemini-3.6-flash-image', displayName: '' }] }).rodar('--chave');
  assert.match(r.tela, /O que a sua chave do Gemini enxerga \(2 modelos\)[^\n]*\n {2}gemini-3\.6-flash · Gemini 3\.6 Flash\n {2}gemini-3\.6-flash-image$/);
});

test('gemini-code modelos num processo de verdade: "models" é o mesmo comando, a ajuda não lê nada e a troca fica no config', () => {
  const casaDoTeste = fs.mkdtempSync(path.join(HOME, 'cli-'));
  fs.mkdirSync(path.join(casaDoTeste, '.gemini-code'));
  const config = path.join(casaDoTeste, '.gemini-code', 'config.json');
  fs.writeFileSync(config, JSON.stringify({ configVersion: 99, apiKey: GEMINI, iaChaves: { claude: CLAUDE } }));
  // a rede deste processo é fictícia: só as listas do Google e da Anthropic; o resto falha
  const rede = path.join(casaDoTeste, 'rede.js');
  fs.writeFileSync(rede, `
    const resposta = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    globalThis.fetch = async (url) => {
      const { host } = new URL(String(url && url.url ? url.url : url));
      if (host === 'generativelanguage.googleapis.com') return resposta({ models: ['gemini-3.6-pro', 'gemini-3.6-flash'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
      if (host === 'api.anthropic.com') return resposta({ data: [{ id: 'claude-opus-9', display_name: 'Claude Opus 9' }] });
      throw new TypeError('fetch failed');
    };`);
  const env = { ...process.env, HOME: casaDoTeste, USERPROFILE: casaDoTeste, NO_COLOR: '1' };
  const rodar = (...args) => spawnSync(process.execPath, ['-r', rede, path.join(__dirname, '..', 'bin', 'gemini-code.js'), ...args], { env, cwd: casaDoTeste, encoding: 'utf8', timeout: 60000, input: '' });
  let r = rodar('models');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Gemini · 2 modelos\n {3}1 {2}Gemini 3\.6 Pro · gemini-3\.6-pro[\s\S]*Claude · \d modelos?\n[\s\S]*Claude Opus 9 · claude-opus-9/);
  r = rodar('modelos', 'ultra', 'opus', '9');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).modeloUltra, 'claude:claude-opus-9');
  r = rodar('modelos', '--help');
  assert.match(r.stdout, /^Quem responde, entre todos os modelos de resposta/);
  r = rodar('modelos', 'normal', 'nadaassim');
  assert.equal(r.status, 1);
  assert.ok(![GEMINI, CLAUDE].some((k) => `${r.stdout}${r.stderr}`.includes(k)));
});
