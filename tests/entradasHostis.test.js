'use strict';
// v0.92.0: valores hostis que um JSON (da página, do modelo, de um arquivo, do localStorage) pode trazer. Dois tipos de
// defeito, achados pelas varreduras dos núcleos, das ferramentas e das rotas do site:
//   - String()/Number()/`${}` num objeto com "toString" ou "valueOf" que não é função lança "Cannot convert object to
//     primitive value" (o texto cru do V8 chegava à pessoa, ao modelo ou virava um 500), e um {} ou [{}] virava
//     "[object Object]";
//   - uma tabela conferida com tabela[chave] aceita as chaves herdadas do Object ("constructor", "toString",
//     "__proto__"...): virava uma opção, um tipo, um plano, uma rede ou uma extensão de arquivo "function Object()".
// A regra: texto de fora só por comoTexto/numeroDe (texto ou número finito; o resto vira '' ou NaN) e chave de tabela
// só com typeof + hasOwnProperty.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-hostis-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const T = require('../src/site/publico/treino-nucleo.js');
const E = require('../src/site/publico/estudo-nucleo.js');
const D = require('../src/site/publico/design-nucleo.js');
const M = require('../src/site/publico/musica-nucleo.js');
const Cn = require('../src/site/publico/conselho-nucleo.js');
const X = require('../src/site/publico/contexto-nucleo.js');
const V = require('../src/site/publico/conversas-nucleo.js');
const Z = require('../src/site/publico/xadrez-motor.js');
const S = require('../src/site/publico/segredos-nucleo.js');
const De = require('../src/site/publico/descricao-nucleo.js');
const Ef = require('../src/site/publico/efeitos-nucleo.js');
const Me = require('../src/site/publico/melhorar-nucleo.js');
const F = require('../src/automacoes/fluxos');

// O texto interno do V8 (ou de um objeto virando texto) que nunca pode aparecer numa mensagem ou num resultado
const INTERNO = /Cannot convert|is not a function|Cannot read prop|is not iterable|\[object Object\]|native code|Maximum call stack|Invalid array length|toFixed|toLowerCase|Invalid time value|Invalid string length/;
const HOSTIS = [
  { toString: 1, valueOf: 1 }, { valueOf: 1 }, JSON.parse('{"__proto__":{"x":1}}'), 'constructor', '__proto__', 'toString',
  [{}], ['constructor'], {}, true, 1e308, '1e999', '',
];
const nomeDe = (h) => JSON.stringify(h).slice(0, 40);
const INICIO = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function caminhos(v, base = [], fora = [], nivel = 0) {
  fora.push(base);
  if (nivel > 3 || fora.length > 80) return fora;
  if (Array.isArray(v)) v.slice(0, 2).forEach((x, i) => caminhos(x, [...base, i], fora, nivel + 1));
  else if (v && typeof v === 'object') for (const k of Object.keys(v).slice(0, 25)) caminhos(v[k], [...base, k], fora, nivel + 1);
  return fora;
}
function comTroca(exemplo, cam, h) {
  if (!cam.length) return h;
  const c = JSON.parse(JSON.stringify(exemplo));
  let o = c;
  for (let i = 0; i < cam.length - 1; i++) o = o[cam[i]];
  o[cam[cam.length - 1]] = h;
  return c;
}

test('v0.92.0: cada núcleo recebe valores hostis em cada campo sem erro interno do V8 e sem "[object Object]" no resultado', () => {
  const baralho = { nome: 'Frações', materia: 'Matemática', cartoes: [{ frente: '1/2 + 1/4', verso: '3/4', caixa: 3, proxima: '2026-12-10', acertos: 4, erros: 1, id: 'c_ok-1' }, { frente: 'b', verso: 'c' }] };
  const cena = D.novaCena('Meu design');
  cena.elementos.push(D.validarElemento({ tipo: 'retangulo', x: 10, y: 10, w: 50, h: 50 }));
  cena.elementos.push(D.validarElemento({ tipo: 'texto', x: 10, y: 100, texto: 'Olá', tamanho: 20 }));
  const ALVOS = [
    ['treino.validarSessao', (x) => T.validarSessao(x), { titulo: 'Treino', jogadores: 18, blocos: [{ nome: 'Aquecer', fase: 'aquecimento', minutos: 10 }, { nome: '4x4', fase: 'principal', series: { vezes: 5, trabalho: 190, descanso: 60 }, pse: 7.5 }] }],
    ['treino.validarSessao(academia)', (x) => T.validarSessao(x), { tipo: 'academia', titulo: 'A', exercicios: [{ nome: 'Supino', grupo: 'peito', series: 3, reps: '8 a 12', carga: 60.5, descanso: 90 }] }],
    ['estudo.validarBaralho', (x) => E.validarBaralho(x, { hoje: '2026-12-08' }), baralho],
    ['estudo.validarContexto', (x) => E.validarContexto(x), { nivel: 'medio', materia: 'Mat', aba: 'cartoes', baralho: { nome: 'F', total: 2, novos: 1, dificeis: [{ frente: 'a', verso: 'b', erros: 3 }] }, cartao: { frente: 'a', verso: 'b' }, quiz: { total: 3, acertos: 2, erradas: [{ pergunta: 'p', certa: 'c', escolhida: 'e' }] }, foco: { fase: 'foco', restante: 600, ciclo: 1 }, minutosHoje: 10 }],
    ['design.validarCena', (x) => D.validarCena(x), JSON.parse(JSON.stringify(cena))],
    ['musica.validarMusica', (x) => M.validarMusica(x), JSON.parse(JSON.stringify(M.compor({ estilo: 'pop', compassos: 1 })))],
    ['musica.compor', (x) => M.compor(x), { estilo: 'pop', tom: 'C', bpm: 100, compassos: 1, instrumento: 'piano', semente: 3 }],
    ['conselho.validarPedido', (x) => Cn.validarPedido(x), { objetivo: 'negocio', recursos: 'R$ 500', publico: 'estudantes' }],
    ['conselho.lerRelator', (x) => Cn.lerRelator(JSON.stringify(x)), { veredito: 'vale-com-mudancas', resumo: 'ok', mudancas: ['a'], perguntas: ['b'], proximoPasso: 'c' }],
    ['contexto.xadrez', (x) => X.xadrez(x, Z), { fenInicial: INICIO, lances: ['e2e4', 'e7e5'] }],
    ['conversas.validar', (x) => V.validar(x), { id: 'c_abc123', titulo: 'Oi', historico: [{ role: 'user', parts: [{ text: 'oi' }] }, { role: 'model', parts: [{ text: 'olá' }] }], fixada: false }],
    ['automacoes.validarFluxo', (x) => F.validarFluxo(x), JSON.parse(JSON.stringify(F.modelo('site-fora')))],
    ['xadrez.responder', (x) => Z.responder(x), { tipo: 'analisar', fen: INICIO, profundidade: 1, tempoMs: 50 }],
    // um endereço falso, montado em pedaços (os scanners de segredo não acusam o próprio teste)
    ['segredos.acharSegredos', (x) => S.acharSegredos(x), 'mongodb+srv://ana:' + 'SenhaFalsa' + '1@c0.abc.mongodb.net/x'],
    ['descricao.entenderMusica', (x) => De.entenderMusica(x, M), 'samba animado de 20 segundos com piano'],
    ['efeitos.entenderEfeito', (x) => Ef.entenderEfeito(x), 'chuva forte por 5 segundos'],
    ['melhorar.precisaMelhorar', (x) => Me.precisaMelhorar(x), 'faz um site de bolo para mim com preço e whatsapp'],
  ];
  const achados = [];
  for (const [nome, alvo, exemplo] of ALVOS) {
    alvo(JSON.parse(JSON.stringify(exemplo))); // o exemplo passa
    for (const cam of caminhos(exemplo)) {
      for (const h of HOSTIS) {
        const onde = `${nome} ${cam.join('.') || '(raiz)'} = ${nomeDe(h)}`;
        let r;
        try { r = alvo(comTroca(exemplo, cam, h)); } catch (e) {
          if (!(e instanceof Error)) achados.push(`${onde}: lançou algo que não é Error`);
          else if (INTERNO.test(e.message)) achados.push(`${onde}: ${e.message.slice(0, 120)}`);
          continue;
        }
        const j = JSON.stringify(r);
        if (j && /native code|\[object Object\]|function [A-Za-z]*\(/.test(j)) achados.push(`${onde}: resultado com ${j.match(/.{0,40}(?:native code|\[object Object\]|function [A-Za-z]*\().{0,20}/)[0]}`);
      }
    }
  }
  assert.deepEqual(achados, []);
});

test('v0.92.0: segredos: um endereço "constructor://" não derruba a mensagem e um tipo herdado tem o rótulo genérico', () => {
  // acharSegredos lançava "Cannot read properties of undefined (reading 'nome')": a mensagem não ia (site, terminal e web)
  const achados = S.acharSegredos('a senha está em constructor://ana:Senha123forte@banco.exemplo.com/x');
  assert.ok(Array.isArray(achados));
  assert.ok(!JSON.stringify(achados).includes('native code'));
  assert.equal(S.rotuloDe('constructor'), S.rotuloDe('generico'));
  assert.equal(S.rotuloDe({ toString: 1 }), S.rotuloDe('generico'));
  for (const v of [{ toString: 1, valueOf: 1 }, ['MONGODB_URI'], {}]) {
    assert.doesNotThrow(() => S.problemaNoNome(v));
    assert.doesNotThrow(() => S.problemaNoValor('MONGODB_URI', v));
    assert.doesNotThrow(() => S.tirarDoTexto(v));
  }
});

test('v0.92.0: automações: modelo e nó com nome herdado, hora numa lista e minutos num objeto são recusados com a frase certa', () => {
  for (const id of ['constructor', '__proto__', 'toString', { toString: 1 }, ['site-fora']]) assert.throws(() => F.modelo(id), /modelo desconhecido/);
  const base = F.modelo('site-fora');
  // a hora numa lista passava (String(['07:30']) === '07:30') e quebrava ao ativar ("g.hora.split is not a function")
  assert.throws(() => F.validarFluxo({ ...base, gatilho: { tipo: 'diario', hora: ['07:30'] } }), /a hora é HH:MM/);
  assert.throws(() => F.validarFluxo({ ...base, gatilho: { tipo: 'intervalo', minutos: { valueOf: 1 } } }), /de 5 minutos a 7 dias/);
  const trocarNo = (campo, v) => ({ ...base, nos: base.nos.map((n, i) => (i === 0 ? { ...n, [campo]: v } : n)) });
  assert.throws(() => F.validarFluxo(trocarNo('tipo', { toString: 1 })), /tipo desconhecido/);
  assert.throws(() => F.validarFluxo(trocarNo('tipo', 'hasOwnProperty')), /tipo desconhecido/);
  assert.throws(() => F.validarFluxo(trocarNo('id', ['site'])), /o id é de 1 a 20 letras/);
  // cada tipo de nó diz o que sai dele (o "Meu dia" dizia "Saída: undefined.")
  const { TIPOS } = require('../src/automacoes/nos');
  return require('../src/tools/automacaoTools').execute('automacao', { acao: 'tipos' }).then((r) => {
    for (const id of Object.keys(TIPOS)) assert.ok(r.includes(id), id);
    assert.doesNotMatch(r, /undefined/);
  });
});

test('v0.92.0: aliados: "constructor" e "toString" são argumentos, não opções herdadas', () => {
  const { lerOpcoes } = require('../src/personalAgentCommands');
  const r = lerOpcoes(['constructor', 'toString', '--descricao', 'x']);
  assert.deepEqual(r.posicionais, ['constructor', 'toString']);
  assert.ok(!Object.keys(r.op).some((k) => /native code|function/.test(k)), 'nenhuma opção com o nome de uma função');
  assert.throws(() => lerOpcoes(['--constructor']), /Opção desconhecida/);
});

test('v0.92.0: comandos do terminal: "aliados constructor" é um subcomando desconhecido e "compras" sem preço diz o que falta', async () => {
  const { cli } = require('../src/personalAgentCommands');
  for (const sub of ['constructor', '__proto__', 'toString', 'x'.repeat(500)]) {
    const r = await cli([sub], { interativo: false });
    assert.equal(r.codigo, 1);
    const texto = r.linhas.map((l) => (typeof l === 'string' ? l : l.texto || l.text || JSON.stringify(l))).join('\n');
    assert.match(texto, /Subcomando desconhecido/);
    assert.doesNotMatch(texto, /native code|\[object Object\]|x{61}/);
  }
  const { createComprasStore } = require('../src/compras');
  const store = createComprasStore({ arquivo: path.join(HOME, 'compras.json') });
  store.adicionar('arroz');
  for (const v of [undefined, null, '', '   ', { toString: 1 }]) assert.throws(() => store.preco('arroz', v), /^Error: Informe o valor \(ex\.: 25,90\)\.$/);
  assert.throws(() => store.preco('arroz', '-3'), /Valor inválido: "-3"/);
  assert.equal(store.preco('arroz', '25,90').precos.at(-1).valor, 25.9);
});

test('v0.92.0: análise de APK: um elemento <constructor> não vira componente e "x.toString" não vira permissão sensível', () => {
  const { resumirManifesto } = require('../src/reversa/android');
  const r = resumirManifesto({
    elementos: [
      { nome: 'manifest', pai: -1, atributos: { package: 'com.exemplo' } },
      { nome: 'uses-permission', pai: 0, atributos: { name: 'android.permission.toString' } },
      { nome: 'uses-permission', pai: 0, atributos: { name: 'x.constructor' } },
      { nome: 'uses-permission', pai: 0, atributos: { name: 'android.permission.CAMERA' } },
      { nome: 'application', pai: 0, atributos: {} },
      { nome: 'constructor', pai: 4, atributos: { name: '.Falso' } },
      { nome: 'activity', pai: 4, atributos: { name: '.Main' } },
    ],
  });
  assert.deepEqual(r.sensiveis.map((s) => s.nome), ['android.permission.CAMERA']);
  assert.deepEqual(r.componentes.map((c) => c.nome), ['com.exemplo.Main']);
  assert.doesNotMatch(JSON.stringify(r), /native code|function /);
});

test('v0.92.0: conversas guardadas: um id numa lista ou num objeto é recusado (o arquivo saía e a lista ficava apontando para ele)', () => {
  const { criarStore } = require('../src/conversas');
  const store = criarStore({ pasta: fs.mkdtempSync(path.join(HOME, 'conv-')) });
  const e = store.salvar(null, { historico: [{ role: 'user', parts: [{ text: 'oi' }] }, { role: 'model', parts: [{ text: 'olá' }] }], titulo: 'Teste' });
  for (const id of [[e.id], { toString: () => e.id }, { toString: 1 }]) {
    assert.throws(() => store.apagar(id), (err) => err.status === 400 && /id de conversa inválido/.test(err.message));
    assert.throws(() => store.abrir(id), (err) => err.status === 400);
    assert.throws(() => store.salvar(id, { historico: [{ role: 'user', parts: [{ text: 'x' }] }] }), /id de conversa inválido/);
  }
  assert.equal(store.abrir(e.id).id, e.id, 'a conversa continua lá');
  assert.deepEqual(store.listar().map((x) => x.id), [e.id]);
});

test('v0.92.0: xadrez, música e efeitos: números e nomes hostis viram o padrão ou um erro em português', () => {
  const pedidos = [
    { tipo: 'analisar', fen: { toString: 1 } }, { tipo: { toString: 1 }, fen: INICIO }, { tipo: 'constructor', fen: INICIO },
    { tipo: 'analisar', fen: INICIO, profundidade: { toString: 1, valueOf: 1 }, tempoMs: ['1'], linhas: {} },
    { tipo: 'lance', fen: INICIO, nivel: { valueOf: 1 } }, { tipo: 'avaliar', fen: INICIO, lance: { toString: 1 } },
  ];
  for (const p of pedidos) {
    try { assert.doesNotMatch(JSON.stringify(Z.responder(p)), /native code|\[object Object\]/); } catch (e) {
      if (e.code === 'ERR_ASSERTION') throw e;
      assert.doesNotMatch(e.message, INTERNO, JSON.stringify(p));
    }
  }
  assert.throws(() => Z.responder({ tipo: 'constructor', fen: INICIO }), /pedido desconhecido: constructor/);
  assert.throws(() => Z.responder({ tipo: { toString: 1 }, fen: INICIO }), /pedido desconhecido: object/);
  // compor(null) lançava "Cannot read properties of null"; uma lista passava como opções
  for (const o of [null, [], [{ estilo: 'rock' }], 'pop', { estilo: 'constructor', tom: { toString: 1 }, instrumento: '__proto__', bpm: { valueOf: 1 } }]) {
    const m = M.compor(o);
    assert.ok(M.validarMusica(m), JSON.stringify(o));
    assert.doesNotMatch(JSON.stringify(m), /native code|\[object Object\]/);
  }
  for (const t of [{ toString: 1, valueOf: 1 }, ['chuva'], {}]) {
    for (const f of [() => Ef.entenderEfeito(t), () => De.entenderMusica(t, M), () => Me.precisaMelhorar(t)]) {
      try { assert.doesNotMatch(JSON.stringify(f()), /native code|\[object Object\]/); } catch (e) {
        if (e.code === 'ERR_ASSERTION') throw e;
        assert.doesNotMatch(e.message, INTERNO);
      }
    }
  }
});

test('v0.92.0: config: um subcomando com nome herdado não é da tabela e não grava nada', () => {
  const { aplicar } = require('../src/configCommands');
  const gravados = [];
  for (const sub of ['toString', 'constructor', '__proto__', 'hasOwnProperty', { toString: 1 }]) {
    assert.equal(aplicar(sub, ['x'], (c) => gravados.push(c)), null, String(typeof sub === 'string' ? sub : 'objeto'));
  }
  assert.deepEqual(gravados, [], 'o config.json fica como estava');
});

test('v0.92.0: Bíblia: um plano com nome herdado é recusado e o plano.json não é gravado (a Bíblia ficava quebrada)', async () => {
  const B = require('../src/biblia');
  const { BIBLIA_PESSOAL_DIR } = require('../src/config');
  for (const id of ['hasOwnProperty', 'constructor', '__proto__', 'toString', { toString: 1 }, ['evangelhos30']]) {
    assert.equal(B.planoValido(id), false);
    assert.throws(() => B.iniciarPlano(id), /plano desconhecido/);
  }
  assert.equal(fs.existsSync(path.join(BIBLIA_PESSOAL_DIR, 'plano.json')), false);
  assert.equal(B.estadoDoPlano(), null);
  assert.throws(() => B.leiturasDoPlano('constructor'), /plano desconhecido/);
  // a ferramenta e o terminal também
  const f = require('../src/tools/bibliaTools');
  f._setDeps({ papel: () => 'dono', suspensas: () => false, ask: async () => 's', hoje: () => new Date(2026, 11, 8, 9) });
  assert.match(await f.execute('biblia_plano', { acao: 'iniciar', plano: 'constructor' }), /"plano" precisa ser um de/);
  const { executar } = require('../src/bibliaCommands');
  const r = await executar(['plano', 'iniciar', 'hasOwnProperty'], { ask: async () => 's' });
  assert.equal(r.codigo, 1);
  assert.equal(fs.existsSync(path.join(BIBLIA_PESSOAL_DIR, 'plano.json')), false);
});

test('v0.92.0: redes, futebol e subagentes: um nome herdado é desconhecido, com a frase de sempre', async () => {
  const redes = require('../src/redes');
  for (const r of ['constructor', '__proto__', 'toString', { toString: 1 }]) {
    assert.throws(() => redes.validarConta(r, {}), /Rede desconhecida/);
  }
  const store = redes.createRedesStore({ arquivo: path.join(HOME, 'redes.json') });
  assert.equal(store.conta('constructor'), null);
  assert.equal(store.desconectar('__proto__'), false);
  assert.throws(() => redes.planejar({ texto: 'oi', redes: ['constructor'] }, { store }), /"constructor" não publica por API aqui/);
  assert.throws(() => redes.planejar({ texto: 'oi', redes: [{ toString: 1 }] }, { store }), /Diga em quais redes/);
  const fut = require('../src/futebol');
  assert.throws(() => fut.lerTema('constructor'), /tema desconhecido \("constructor"\)/);
  assert.throws(() => fut.lerTema({ toString: 1, valueOf: 1 }), /tema desconhecido \("\?"\)/);
  assert.throws(() => fut.lerCategoria('__proto__'), /categoria desconhecida/);
  const sub = require('../src/subagent');
  for (const type of ['__proto__', 'constructor', { toString: 1 }]) {
    const r = await sub.execute('delegate_task', { task: 'ler o README', type });
    assert.match(r, /^Erro: tipo de subagente desconhecido: "(__proto__|constructor|object)"/);
  }
});

test('v0.92.0: mcp, adb e vídeo no terminal: um nome herdado não é servidor, preset nem apelido, e sem arquivo a frase diz o que falta', () => {
  // mcp: "off __proto__" dizia "desligado" e punha desativado=true no protótipo de todo objeto do processo
  const P = require('../src/mcpPresets');
  const { MCP_PATH, loadMcpServers } = require('../src/config');
  fs.writeFileSync(MCP_PATH, JSON.stringify({ mcpServers: { clima: { url: 'https://exemplo.com/mcp' }, quebrado: null } }));
  for (const [sub, nome] of [['off', '__proto__'], ['remove', 'constructor'], ['on', 'toString'], ['off', 'hasOwnProperty']]) {
    assert.equal(P.comando([sub, nome], { mcpPath: MCP_PATH }), `Não existe servidor "${nome}" no mcp.json.`);
  }
  assert.equal({}.desativado, undefined, 'nada no protótipo');
  assert.match(P.comando(['add', 'constructor'], { mcpPath: MCP_PATH }), /^Preset desconhecido: "constructor"/);
  assert.match(P.comando(['add', 'spotify', '--__proto__', 'x'], { mcpPath: MCP_PATH }), /não existe\(m\) para spotify: --__proto__/);
  assert.equal(P.comando(['remove', 'quebrado'], { mcpPath: MCP_PATH }), 'Servidor "quebrado" removido.');
  // a página de plugins lê o campo que "mcp off" grava (olhava "disabled": o desligado aparecia ligado)
  const plugins = require('../src/plugins');
  P.comando(['off', 'clima'], { mcpPath: MCP_PATH });
  assert.deepEqual(plugins.conectores({ loadMcpServers }), [{ nome: 'clima', tipo: 'na rede', ligado: false }]);
  P.comando(['on', 'clima'], { mcpPath: MCP_PATH });
  assert.deepEqual(plugins.conectores({ loadMcpServers }), [{ nome: 'clima', tipo: 'na rede', ligado: true }]);
  // "mcpServers" numa lista: recusado e o arquivo fica como estava ("mcp add" gravava e o servidor sumia do JSON)
  const lista = JSON.stringify({ mcpServers: [{ command: 'x' }] });
  fs.writeFileSync(MCP_PATH, lista);
  assert.throws(() => P.comando(['add', 'spotify'], { mcpPath: MCP_PATH }), /"mcpServers" é uma lista/);
  assert.equal(fs.readFileSync(MCP_PATH, 'utf8'), lista);
  assert.deepEqual(loadMcpServers(), {});
  fs.rmSync(MCP_PATH);
  // adb: "adb constructor" mostrava 'ação de adb desconhecida: "function Object()..."'
  const adb = require('../src/tools/adbTools');
  for (const a of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.equal(adb.argsDoComando([a]), null, a);
  // vídeo: sem a entrada ou a saída, a frase diz o que falta (era 'The "paths[0]" argument must be of type string')
  const media = require('../src/tools/mediaTools');
  assert.throws(() => media.editVideoLocal('__proto__', undefined, { width: 640, height: 360 }), /^Error: Diga o arquivo de saída, terminado em \.mp4/);
  assert.throws(() => media.editVideoLocal(undefined, 'x.mp4', { width: 640, height: 360 }), /^Error: Diga o vídeo de entrada/);
  assert.throws(() => media.editVideoLocal({ toString: 1 }, 'x.mp4'), /^Error: Diga o vídeo de entrada/);
  // e no terminal: "media hologram-2d" e "hologram-pyramid" sem o vídeo
  const { spawnSync } = require('child_process');
  for (const sub of ['hologram-2d', 'hologram-pyramid']) {
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'gemini-code.js'), 'media', sub], { cwd: HOME, env: { ...process.env, HOME }, encoding: 'utf8', input: '', timeout: 60000 });
    const saida = `${r.stdout}${r.stderr}`;
    assert.match(saida, new RegExp(`Diga o vídeo\\. Uso: gemini-code media ${sub} entrada\\.mp4`), saida);
    assert.doesNotMatch(saida, /paths\[0\]|ERR_INVALID_ARG_TYPE/, saida);
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// As rotas do site do celular
// ---------------------------------------------------------------------------------------------------------------------
const TOKEN = 'h'.repeat(32);
function pedirCru(porta, caminho, corpo, headers = {}) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(corpo);
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, authorization: `Bearer ${TOKEN}`, ...headers } }, (res) => {
      let c = '';
      res.on('data', (d) => { c += d; });
      res.on('end', () => resolve({ status: res.statusCode, bruto: c }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}

test('v0.92.0: site: ids e textos hostis nas rotas dão 400/404 em português (eram 500 ou o texto do V8), e um nome "__proto__" não deixa guardar as outras chaves', async (t) => {
  const site = require('../src/site/servidor');
  const Cofre = require('../src/cofre');
  const cofre = Cofre.criarCofre({ pasta: path.join(fs.mkdtempSync(path.join(HOME, 'cofre-')), 'cofre'), scrypt: { N: 16384, r: 8, p: 1 } });
  const pasta = fs.mkdtempSync(path.join(HOME, 'projeto-'));
  const s = site.criarServidorSite({
    token: TOKEN, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false,
    log: () => {}, cofreSegredos: cofre, pasta, conversar: async () => ({ texto: 'ok', historico: [] }),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const api = (caminho, corpo) => pedirCru(porta, caminho, typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
  const HOSTIL = { toString: 1, valueOf: 1 };
  const casos = [
    ['/api/confirmar', { id: HOSTIL, resposta: 's' }, 404],
    ['/api/segredo', { id: HOSTIL, valor: 'x' }, 404],
    ['/api/conversas/abrir', { id: HOSTIL }, 400],
    ['/api/conversas/apagar', { id: ['c_abc123'] }, 400],
    ['/api/automacoes/remover', { id: HOSTIL }, 400],
    ['/api/automacoes/ativar', { id: ['abc'] }, 400],
    ['/api/plugins/ligar', { id: HOSTIL, ligado: true }, 400],
    ['/api/biblia/plano', { acao: 'iniciar', id: 'hasOwnProperty' }, 400],
    ['/api/biblia/plano', { acao: 'iniciar', id: 'constructor' }, 400],
  ];
  for (const [caminho, corpo, status] of casos) {
    const r = await api(caminho, corpo);
    assert.equal(r.status, status, `${caminho} ${JSON.stringify(corpo)}: ${r.bruto}`);
    assert.doesNotMatch(r.bruto, INTERNO, caminho);
  }
  const busca = await api('/api/biblia/buscar', { termo: HOSTIL });
  assert.notEqual(busca.status, 500);
  assert.doesNotMatch(busca.bruto, INTERNO);
  // o nome "__proto__" recusado sumia dos erros (a atribuição a __proto__ é ignorada) e a outra chave era guardada
  const stripe = 'sk_' + 'test_' + 'Q1w2E3r4T5y6U7i8O9p0A1s2';
  const r = await api('/api/chaves/projeto/guardar', `{"valores":{"__proto__":"x","STRIPE_SECRET_KEY":"${stripe}"}}`);
  assert.equal(r.status, 400, r.bruto);
  assert.ok(Object.prototype.hasOwnProperty.call(JSON.parse(r.bruto).erros, '__proto__'), r.bruto);
  assert.deepEqual(cofre.nomesSeAberto(), [], 'nada foi guardado');
  // o envio de arquivo com o tipo "constructor": 415 (o nome saía "arquivofunction Object()...")
  const envio = await pedirCru(porta, '/api/enviar', 'abc', { 'content-type': 'constructor' });
  assert.equal(envio.status, 415, envio.bruto);
  assert.equal(fs.existsSync(path.join(pasta, 'midia-recebida')) ? fs.readdirSync(path.join(pasta, 'midia-recebida')).length : 0, 0);
});
