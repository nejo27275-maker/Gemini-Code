'use strict';
// v0.103.0: o painel das câmeras (/api/cameras/*), o evento do app Android e o comando "camera ip".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const site = require('../src/site/servidor');
const { criarSistemaCameras } = require('../src/cameras');
const { eventoAndroid, copiarFoto } = require('../src/cameras/android');
const { RegistroEventos } = require('../src/cameras/runtime');
const { camerasIp } = require('../src/cameras/comandos');

function pedir(porta, caminho, { corpo, token } = {}) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, ...(token ? { authorization: `Bearer ${token}` } : {}) } }, (res) => {
      const partes = []; res.on('data', (d) => partes.push(d)); res.on('end', () => resolve({ status: res.statusCode, corpo: Buffer.concat(partes).toString('utf8') }));
    });
    req.on('error', reject); req.write(dados); req.end();
  });
}
function cofreFalso() {
  const guardados = {};
  return { guardados, estado: () => ({ existe: true, aberto: true }), guardar(nome, valor, o) { guardados[nome] = { valor, ...o }; return { nome, curto: valor.length < 6 }; }, apagar(nome) { return delete guardados[nome]; }, usar(nomes) { const r = {}; for (const n of nomes) r[n] = guardados[n].valor; return r; }, hostsDe: (n) => (guardados[n] ? guardados[n].hosts : null) };
}
const filhoFalso = () => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => c.emit('close', null, 'SIGTERM'); return c; };

test('painel: a senha vai para o cofre (presa ao IP) e nunca volta; ligar exige o "sim"; quadro só da câmera ligada', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-painel-'));
  const cofre = cofreFalso();
  let filho;
  const cameras = criarSistemaCameras({ arquivoHistorico: path.join(dir, 'e.json'), arquivoRegistro: path.join(dir, 'c.json'), cofre, spawnFn: () => (filho = filhoFalso()), detector: async () => ({ deteccoes: [], contagens: {} }) });
  const token = 'tok-' + 'x'.repeat(30);
  const s = site.criarServidorSite({ token, cameras, cofreSegredos: cofre, conversar: async () => {} });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => { s.servidor.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const porta = s.servidor.address().port;
  const api = (c, corpo) => pedir(porta, `/api/cameras/${c}`, { token, corpo });
  assert.equal((await pedir(porta, '/api/cameras/lista', {})).status, 401, 'sem a chave da página, nada');
  let r = await api('salvar', { novo: true, id: 'portao', nome: 'Portão', host: '192.168.1.50', porta: 554, caminho: '/stream1', usuario: 'admin', senha: 'Senha-Muito-Secreta-9' });
  assert.equal(r.status, 200, r.corpo);
  assert.ok(!r.corpo.includes('Senha-Muito-Secreta-9'));
  assert.deepEqual(cofre.guardados.CAMERA_PORTAO_SENHA.hosts, ['192.168.1.50']);
  assert.equal(cofre.guardados.CAMERA_PORTAO_SENHA.valor, 'Senha-Muito-Secreta-9');
  r = await api('lista');
  assert.equal(JSON.parse(r.corpo).cameras[0].segredos.senha, 'CAMERA_PORTAO_SENHA');
  assert.ok(!r.corpo.includes('Senha-Muito-Secreta-9') && !fs.readFileSync(path.join(dir, 'c.json'), 'utf8').includes('Senha-Muito'));
  // endereço público: nada guardado no cofre
  r = await api('salvar', { novo: true, id: 'fora', host: '8.8.8.8', caminho: '/a', usuario: 'u', senha: 'outra-senha-123' });
  assert.equal(r.status, 400);
  assert.ok(!('CAMERA_FORA_SENHA' in cofre.guardados));
  assert.equal((await api('iniciar', { id: 'portao' })).status, 400, 'sem consentimento');
  assert.equal((await api('quadro', { id: 'portao' })).status, 404);
  r = await api('iniciar', { id: 'portao', consentimento: true });
  assert.equal(r.status, 200, r.corpo);
  filho.stdout.emit('data', Buffer.from([0xff, 0xd8, 9, 0xff, 0xd9]));
  await new Promise((res) => setTimeout(res, 20));
  r = await api('quadro', { id: 'portao' });
  assert.match(JSON.parse(r.corpo).imagem, /^data:image\/jpeg;base64,/);
  await api('parar', { id: 'portao' });
  assert.equal((await api('quadro', { id: 'portao' })).status, 404, 'parada, sem imagem');
  assert.equal((await api('apagar-eventos', {})).status, 400);
  r = await api('remover', { id: 'portao', apagarSegredos: true });
  assert.deepEqual(JSON.parse(r.corpo).apagados.sort(), ['CAMERA_PORTAO_SENHA', 'CAMERA_PORTAO_USUARIO']);
});

test('segredo que não é de câmera nem restrito ao IP não vai para a câmera', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-seg-'));
  const s = criarSistemaCameras({ arquivoHistorico: path.join(dir, 'e.json'), cofre: { usar: () => ({ GITHUB_TOKEN: 'x', OUTRA: 'y' }), hostsDe: () => [] }, spawnFn: filhoFalso });
  s.cadastrar({ id: 'x', host: '192.168.1.9', caminho: '/a', usuarioSecret: 'GITHUB_TOKEN', senhaSecret: 'OUTRA' });
  await assert.rejects(() => s.iniciar('x', { consentimento: true }), /não é de câmera/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('evento do app Android: confere nome, idade e arquivo; analisa, registra e apaga a cópia', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-android-'));
  const agora = Date.now();
  const nome = `gemini-code-evento-${agora}.jpg`;
  fs.writeFileSync(path.join(pasta, nome), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xd9]));
  assert.throws(() => copiarFoto('../x.jpg', { pasta, agora }), /inválido/);
  assert.throws(() => copiarFoto(`gemini-code-evento-${agora - 3600000}.jpg`, { pasta, agora }), /antiga/);
  fs.writeFileSync(path.join(pasta, `gemini-code-evento-${agora + 1}.jpg`), 'não é jpeg');
  assert.throws(() => copiarFoto(`gemini-code-evento-${agora + 1}.jpg`, { pasta, agora }), /JPEG/);
  const registro = new RegistroEventos({ arquivo: path.join(pasta, 'e.json') });
  let copia;
  const avisos = [];
  const r = await eventoAndroid(nome, { pasta, agora, registro, notificar: async (e) => avisos.push(e), detectarFn: async (arq) => { copia = arq; assert.ok(fs.existsSync(arq)); return { deteccoes: [], contagens: { pessoa: 2 }, resumo: 'duas pessoas na porta' }; } });
  assert.equal(r.evento.tipo, 'pessoa');
  assert.equal(r.evento.quantidade, 2);
  assert.equal(registro.listar()[0].descricao, 'duas pessoas na porta');
  assert.equal(avisos.length, 1);
  assert.ok(!fs.existsSync(copia), 'a cópia temporária some');
  const falha = await eventoAndroid(nome, { pasta, agora, registro, notificar: async () => {}, detectarFn: async () => { throw new Error('429 quota'); } });
  assert.match(falha.erro, /cota/);
  assert.equal(registro.listar().at(-1).tipo, 'movimento');
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('comando "camera ip": adicionar, listar e testar pelo mesmo serviço', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-cli-'));
  const s = criarSistemaCameras({ arquivoHistorico: path.join(dir, 'e.json'), spawnFn: filhoFalso });
  const saida = [];
  const log = (t) => saida.push(t);
  assert.equal(await camerasIp(['adicionar', '--id', 'sala', '--host', '192.168.0.20', '--caminho', '/live', '--modo', 'intervalo'], { sistema: s, log }), 0);
  assert.equal(await camerasIp(['listar'], { sistema: s, log }), 0);
  assert.match(saida.join('\n'), /sala \(sala\) · 192\.168\.0\.20:554\/live · parada/);
  assert.equal(await camerasIp(['xyz'], { sistema: s, log }), 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('câmera nativa: até o Android 9 a foto vai pelo Termux:API (o app não publica em Pictures)', async () => {
  const { capturarComCameraNativa } = require('../src/camera');
  const chamadas = [];
  const execFileFn = (bin, args, o, cb) => { chamadas.push(bin); cb(null, bin.endsWith('pm') ? 'package:/data/app/x.apk\n' : '28\n', ''); };
  assert.equal(await capturarComCameraNativa({ destino: '/tmp/nao-usado.jpg', execFileFn }), false);
  assert.ok(!chamadas.some((b) => b.endsWith('/am')), 'não abriu a câmera');
});
