'use strict';
// v0.85.0: o pacote ws do cowork conferido num lugar só (src/cowork/transporte.js). Uma instalação antiga (o código
// novo com o node_modules de antes) subia o cowork com o ws 8.21.3, que tem a falha GHSA-37g9-w4hg-h9qr: agora o
// servidor e o cliente recusam abrir e dizem o comando. Estes testes não precisam do ws de verdade.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const T = require('../src/cowork/transporte');

const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
const PASTA = path.resolve(__dirname, '..');

test('o ws do cowork serve do 8.23.4 em diante (GHSA-25qv-j4h4-x525 e as de antes); pré-lançamento, ws 7 e versão estranha não', () => {
  assert.equal(T.WS_MINIMO, '8.23.4');
  for (const v of ['8.23.4', '8.23.5', '8.30.2', '9.0.0', '8.24.0-rc.1', '8.23.4+build.5', ' 8.23.4 ']) assert.equal(T.wsSeguro(v), true, v);
  for (const v of ['8.23.3', '8.23.1', '8.23.0', '8.21.3', '8.0.0', '7.5.14', '6.2.7', '8.23.4-beta.1', '8.23', '8', 'v8.23.4', 'latest', '', null, undefined, 8.23, {}]) {
    assert.equal(T.wsSeguro(v), false, String(v));
  }
});

test('v0.116.0: o piso do ws é um só: o do código, o do package.json e o que o package-lock.json traz', () => {
  const pacote = require('../package.json');
  const trava = require('../package-lock.json');
  assert.equal(pacote.dependencies.ws, `^${T.WS_MINIMO}`);
  assert.equal(trava.packages[''].dependencies.ws, `^${T.WS_MINIMO}`);
  assert.equal(T.wsSeguro(trava.packages['node_modules/ws'].version), true, trava.packages['node_modules/ws'].version);
});

test('carregarWs: sem o pacote ou com a falha, o erro diz o comando na pasta do gemini-code; corrigido, devolve o ws', () => {
  const comando = process.platform === 'win32' ? `npm install --omit=dev --prefix "${PASTA}"` : `cd ${PASTA} && npm install --omit=dev`;
  const falso = { Server: function Server() {} };
  const com = (versao) => (pedido) => {
    if (pedido === 'ws') return falso;
    if (pedido === 'ws/package.json') return { name: 'ws', version: versao };
    throw new Error(`pedido inesperado: ${pedido}`);
  };
  assert.equal(T.carregarWs('servidor', { requerer: com('8.23.4') }), falso);
  const antigo = (() => { try { T.carregarWs('servidor', { requerer: com('8.21.3') }); } catch (e) { return e.message; } return ''; })();
  assert.match(antigo, /^O servidor do cowork não abre com o ws 8\.21\.3: ele precisa do 8\.23\.4 ou mais novo/);
  assert.ok(antigo.includes('GHSA-25qv-j4h4-x525') && antigo.endsWith(`Atualize as dependências: ${comando}`), antigo);
  assert.throws(() => T.carregarWs('cliente', { requerer: com(undefined) }), /^Error: O cliente do cowork não abre com o ws desta instalação \(versão desconhecida\)/);
  const sem = (() => { try { T.carregarWs('cliente', { requerer: () => { throw Object.assign(new Error('Cannot find module'), { code: 'MODULE_NOT_FOUND' }); } }); } catch (e) { return e; } return null; })();
  assert.equal(sem.message, `O cliente do cowork precisa do pacote ws. Instale as dependências (com internet): ${comando}`);
  assert.equal(sem.cause.code, 'MODULE_NOT_FOUND');
  // o doctor: a versão e se ela serve, sem carregar o ws
  assert.deepEqual(T.estadoDoWs(com('8.23.4')), { ws: true, versao: '8.23.4', seguro: true });
  assert.deepEqual(T.estadoDoWs(com('8.23.1')), { ws: true, versao: '8.23.1', seguro: false, dica: `o cowork não abre com essa versão (falhas conhecidas que derrubam o servidor ou enchem a memória, a mais nova GHSA-25qv-j4h4-x525); rode: ${comando}` });
  assert.deepEqual(T.estadoDoWs(() => { throw new Error('x'); }), { ws: false, dica: `rode: ${comando}` });
  // a pasta entre aspas só quando precisa
  assert.equal(T.pastaNoComando('/data/data/com.termux/files/home/gemini-code'), '/data/data/com.termux/files/home/gemini-code');
  if (process.platform !== 'win32') assert.equal(T.pastaNoComando("/home/ana/meus apps/o'gemini"), "'/home/ana/meus apps/o'\\''gemini'");
});

test('cowork server e connect com um ws antigo: "Erro:" com o comando, saída 1, e nenhum token criado', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-cowork-ws-home-'));
  const apoio = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-cowork-ws-apoio-'));
  t.after(() => { for (const d of [home, apoio]) fs.rmSync(d, { recursive: true, force: true }); });
  // um ws 8.21.3 de mentira, só neste processo filho: o servidor de verdade nunca chega a ser criado
  const falso = path.join(apoio, 'ws-antigo.js');
  fs.writeFileSync(falso, [
    "'use strict';",
    "const Module = require('module');",
    'const carregar = Module._load;',
    'Module._load = function (pedido, ...resto) {',
    "  if (pedido === 'ws/package.json') return { name: 'ws', version: '8.21.3' };",
    "  if (pedido === 'ws') return { Server: function Server() { throw new Error('o servidor não devia ser criado'); } };",
    '  return carregar.call(this, pedido, ...resto);',
    '};',
    '',
  ].join('\n'));
  const rodar = (...args) => spawnSync(process.execPath, ['--require', falso, CLI, ...args], {
    cwd: apoio, encoding: 'utf8', timeout: 60000, input: '', env: { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1', GEMINI_API_KEY: '', GEMINI_CODE_SOLO: '' },
  });
  const servidor = rodar('cowork', 'server', '0');
  assert.equal(servidor.status, 1, servidor.stdout + servidor.stderr);
  assert.match(servidor.stderr, /Erro: O servidor do cowork não abre com o ws 8\.21\.3: .*GHSA-25qv-j4h4-x525.*Atualize as dependências: (?:cd .+ && npm install --omit=dev|npm install --omit=dev --prefix ".+")/);
  assert.doesNotMatch(servidor.stderr, /Erro fatal|\n {4}at /, 'sem a pilha');
  assert.equal(fs.existsSync(path.join(home, '.gemini-code', 'cowork-token.txt')), false, 'o token não é criado');
  const cliente = rodar('cowork', 'connect', '127.0.0.1', '--token', 'a'.repeat(32), '--port', '1');
  assert.equal(cliente.status, 1, cliente.stdout + cliente.stderr);
  assert.match(cliente.stderr, /Erro: O cliente do cowork não abre com o ws 8\.21\.3/);
});


test('ws é dependência de runtime: cliente e servidor o carregam dinamicamente pelo transporte Cowork', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const pacote = require('../package.json');
  const transporte = fs.readFileSync(path.join(__dirname, '../src/cowork/transporte.js'), 'utf8');
  const cliente = fs.readFileSync(path.join(__dirname, '../src/cowork/client.js'), 'utf8');
  const servidor = fs.readFileSync(path.join(__dirname, '../src/cowork/server.js'), 'utf8');
  assert.equal(typeof pacote.dependencies.ws, 'string');
  assert.equal(pacote.devDependencies && pacote.devDependencies.ws, undefined);
  assert.match(transporte, /requerer\(['"]ws['"]\)/);
  assert.match(cliente, /carregarWs\(['"]cliente['"]\)/);
  assert.match(servidor, /carregarWs\(['"]servidor['"]\)/);
});
