'use strict';
// v0.103.0: o sistema de câmeras IP de ponta a ponta. Com o FFmpeg instalado (o CI instala), uma câmera de mentira
// (tests/cameraFalsa.js) exige Digest e manda vídeo de verdade; o FFmpeg lê pelo relé autenticado, sem nunca receber a
// senha. Sem o FFmpeg, os testes que precisam dele são pulados (e dizem por quê).
const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const { criarCameraFalsa, temFfmpeg } = require('./cameraFalsa');
const { criarRelayRTSP, escolherDesafio, autorizacao } = require('../src/cameras/rtspAuth');
const { criarSistemaCameras, classificarErroIA, configDe } = require('../src/cameras');
const { DetectorMovimento } = require('../src/cameras/movimento');

const SEM_FFMPEG = temFfmpeg ? false : 'o FFmpeg não está instalado neste ambiente';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(cond, ms = 15000, passo = 50) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (await cond()) return true; await esperar(passo); }
  return false;
}
function pasta() { return fs.mkdtempSync(path.join(os.tmpdir(), 'gc-cam-ip-')); }
function cofreFalso(valores, hosts = {}) {
  return { usar(nomes) { const out = {}; for (const n of nomes) { if (!(n in valores)) throw Object.assign(new Error('falta'), { codigo: 'FALTA', faltam: [n] }); out[n] = valores[n]; } return out; }, hostsDe: (n) => hosts[n] || [] };
}
/** Um spawn que guarda os argumentos de cada FFmpeg (para conferir que a senha nunca vai neles). */
function spawnEspiao() {
  const chamadas = [];
  const fn = (bin, args, opts) => { chamadas.push({ args, env: opts && opts.env }); return spawn(bin, args, opts); };
  return { fn, chamadas };
}

test('relé: escolhe o desafio mais forte e calcula o Digest da RFC 2617', () => {
  const d = escolherDesafio(['Basic realm="x"', 'Digest realm="cam", nonce="abc", qop="auth"', 'Digest realm="cam", nonce="n2", algorithm=SHA-256']);
  assert.equal(d.algoritmo, 'SHA-256');
  assert.equal(escolherDesafio(['Basic realm="x"']).esquema, 'basic');
  assert.equal(escolherDesafio(['Digest realm="x", nonce="a", qop="auth-int"']), null, 'qop sem "auth" não é suportado');
  // exemplo da RFC 2617 (seção 3.5), com o método e a URI dela
  const md5 = escolherDesafio('Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"');
  const h = autorizacao(md5, { usuario: 'Mufasa', senha: 'Circle Of Life' }, 'GET', '/dir/index.html', 1, '0a4f113b');
  assert.match(h, /response="6629fae49393a05397450978507c4ef1"/);
  assert.match(h, /qop=auth, nc=00000001, cnonce="0a4f113b"/);
  assert.equal(autorizacao(escolherDesafio('Basic realm="x"'), { usuario: 'a', senha: 'b' }, 'DESCRIBE', 'rtsp://x/'), 'Basic YTpi');
});

test('relé: só aceita pedido com a ficha desta execução e nunca passa o desafio da câmera adiante', async () => {
  const cam = await criarCameraFalsa({ video: false, hostAnunciado: 'cam-do-quintal.local:554' });
  const relay = criarRelayRTSP({ fonte: { protocolo: 'rtsp:', host: '192.168.1.50', porta: 554, caminho: '/cam' }, credencial: { usuario: cam.usuario, senha: cam.senha }, conectarFn: () => net.connect(cam.porta, '127.0.0.1') });
  try {
  const url = await relay.pronto;
  assert.match(url, /^rtsp:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}\/cam$/);
  const porta = Number(new URL(url).port);
  const conversar = (pedido) => new Promise((resolve) => {
    const s = net.connect(porta, '127.0.0.1');
    let resp = '';
    s.on('data', (d) => { resp += d; if (resp.includes('\r\n\r\n')) { s.destroy(); resolve(resp); } });
    s.on('close', () => resolve(resp));
    s.write(pedido);
  });
  // sem a ficha: a conexão cai, nada chega à câmera
  const antes = cam.recebidos.length;
  assert.equal(await conversar('DESCRIBE rtsp://127.0.0.1:1/cam RTSP/1.0\r\nCSeq: 1\r\n\r\n'), '');
  assert.equal(cam.recebidos.length, antes);
  // com a ficha: o relé responde ao 401 sozinho, e a resposta não leva o desafio (WWW-Authenticate) nem a senha
  const r = await conversar(`DESCRIBE ${url} RTSP/1.0\r\nCSeq: 7\r\nAccept: application/sdp\r\n\r\n`);
  assert.match(r, /^RTSP\/1\.0 200 OK/);
  assert.match(r, /CSeq: 7\r\n/, 'o CSeq volta como o cliente mandou');
  assert.doesNotMatch(r, /WWW-Authenticate|cam-do-quintal/i);
  assert.ok(r.includes(`Content-Base: ${url}/`), 'o Content-Base (mesmo com outro nome anunciado) aponta para o relé');
  assert.ok(r.includes(`a=control:${url}/trackID=0`), 'e o controle do SDP também');
  assert.equal(relay.estado().autenticacao, 'digest-md5');
  for (const p of cam.recebidos) assert.ok(!p.bruto.includes(cam.senha), 'a senha nunca vai em texto puro');
  } finally { await relay.fechar(); await cam.fechar(); }
});

test('relé + FFmpeg de verdade: lê quadros de uma câmera com Digest; senha errada é recusada sem novas tentativas', { skip: SEM_FFMPEG, timeout: 60000 }, async () => {
  const cam = await criarCameraFalsa({ algoritmo: 'SHA-256' });
  let sistema;
  try {
    const dir = pasta();
    const espiao = spawnEspiao();
    sistema = criarSistemaCameras({
      arquivoHistorico: path.join(dir, 'eventos.json'), arquivoRegistro: path.join(dir, 'cameras.json'),
      cofre: cofreFalso({ CAM_U: cam.usuario, CAM_S: cam.senha, CAM_ERRADA: 'senha-errada' }),
      conectarFn: () => net.connect(cam.porta, '127.0.0.1'), spawnFn: espiao.fn,
      detector: async () => ({ deteccoes: [], contagens: {}, resumo: 'um pátio vazio' }),
    });
    sistema.cadastrar({ id: 'portao', nome: 'Portão', host: '192.168.1.50', porta: 554, caminho: '/cam', usuarioSecret: 'CAM_U', senhaSecret: 'CAM_S', analise: { modo: 'intervalo', intervaloSeg: 0, fps: 2 } });
    // o teste de conexão traz um JPEG de verdade
    const t = await sistema.testar('portao');
    assert.equal(t.ok, true, t.erro);
    assert.equal(t.autenticacao, 'digest-sha-256');
    assert.equal(t.quadro[0], 0xff); assert.equal(t.quadro[1], 0xd8);
    // ligar: quadros chegam, a IA é chamada, o último quadro fica na memória
    await sistema.iniciar('portao', { consentimento: true });
    assert.ok(await ate(() => sistema.quadroAtual('portao')), 'um quadro chegou');
    assert.ok(await ate(() => sistema.status('portao').ultimaAnalise), 'a IA analisou');
    assert.equal(sistema.status('portao').ultimaAnalise.resumo, 'um pátio vazio');
    await sistema.parar('portao');
    assert.equal(sistema.quadroAtual('portao'), null, 'parada, o quadro some da memória');
    // a senha nunca esteve nos argumentos nem no ambiente do FFmpeg, nem no cadastro guardado
    for (const c of espiao.chamadas) {
      assert.ok(!c.args.join(' ').includes(cam.senha));
      assert.ok(!c.args.join(' ').includes(cam.usuario + ':'));
      assert.ok(!JSON.stringify(c.env || {}).includes(cam.senha));
    }
    assert.ok(!fs.readFileSync(path.join(dir, 'cameras.json'), 'utf8').includes(cam.senha));
    conferirModo(path.join(dir, 'cameras.json'), 0o600);
    // senha errada: o teste diz por quê, e ligar falha sem ficar tentando
    await sistema.atualizar('portao', { senhaSecret: 'CAM_ERRADA' });
    const ruim = await sistema.testar('portao');
    assert.equal(ruim.ok, false);
    assert.match(ruim.erro, /recusou o usuário ou a senha/);
    assert.ok(!ruim.erro.includes('senha-errada'));
    await sistema.iniciar('portao', { consentimento: true });
    assert.ok(await ate(() => sistema.status('portao').estado === 'falha', 30000), `estado: ${sistema.status('portao').estado}`);
    assert.match(sistema.status('portao').ultimaFalha, /recusou/);
    assert.equal(sistema.status('portao').consentida, false);
    assert.ok(sistema.eventos({ cameraId: 'portao', tipo: 'falha' }).length >= 1);
    // o cadastro volta de outra execução, parado (nada liga sozinho)
    const outro = criarSistemaCameras({ arquivoHistorico: path.join(dir, 'eventos.json'), arquivoRegistro: path.join(dir, 'cameras.json'), cofre: cofreFalso({}) });
    assert.equal(outro.listar()[0].estado, 'parada');
    assert.equal(outro.listar()[0].nome, 'Portão');
    assert.deepEqual(outro.listar()[0].segredos, { usuario: 'CAM_U', senha: 'CAM_ERRADA' });
    fs.rmSync(dir, { recursive: true, force: true });
  } finally { if (sistema) await sistema.pararTodas(); await cam.fechar(); }
});

test('câmera que cai reconecta sozinha e registra a queda e a volta', { skip: SEM_FFMPEG, timeout: 60000 }, async () => {
  const cam = await criarCameraFalsa();
  const dir = pasta();
  let sistema;
  try {
    const alertas = [];
    sistema = criarSistemaCameras({
      arquivoHistorico: path.join(dir, 'eventos.json'), cofre: cofreFalso({ CAM_U: cam.usuario, CAM_S: cam.senha }),
      conectarFn: () => net.connect(cam.porta, '127.0.0.1'), backoffInicialMs: 100, maxTentativas: 1, esperasReconexao: [300],
      aoAlerta: (e) => alertas.push(e), detector: async () => ({ deteccoes: [], contagens: {} }),
    });
    sistema.cadastrar({ id: 'garagem', host: '10.0.0.8', caminho: '/cam', usuarioSecret: 'CAM_U', senhaSecret: 'CAM_S', analise: { modo: 'desligada', fps: 2 } });
    await sistema.iniciar('garagem', { consentimento: true });
    assert.ok(await ate(() => sistema.quadroAtual('garagem')));
    // a câmera "desliga": as tentativas rápidas acabam, ela vira desconectada e a reconexão longa fica agendada
    cam.derrubar(true);
    assert.ok(await ate(() => sistema.status('garagem').estado === 'desconectada', 20000), sistema.status('garagem').estado);
    assert.ok(sistema.status('garagem').proximaTentativaEm);
    assert.ok(sistema.eventos({ cameraId: 'garagem', tipo: 'falha' }).length >= 1);
    assert.ok(alertas.some((a) => a.tipo === 'falha'), 'a queda gera alerta');
    // volta: a próxima tentativa religa e registra a reconexão
    cam.religar();
    assert.ok(await ate(() => sistema.status('garagem').estado === 'ativa' && sistema.quadroAtual('garagem'), 30000), sistema.status('garagem').estado);
    assert.ok(sistema.eventos({ cameraId: 'garagem', tipo: 'reconexao' }).length >= 1);
    await sistema.pararTodas();
    assert.equal(sistema.status('garagem').estado, 'parada');
  } finally { if (sistema) await sistema.pararTodas(); await cam.fechar(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('várias câmeras: limite de fluxos, uma não derruba a outra, remover apaga do cadastro', async () => {
  const dir = pasta();
  const filhos = [];
  const sistema = criarSistemaCameras({
    arquivoHistorico: path.join(dir, 'e.json'), arquivoRegistro: path.join(dir, 'c.json'), maxStreams: 2,
    spawnFn: () => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => c.emit('close', null, 'SIGTERM'); filhos.push(c); return c; },
  });
  for (const [id, ip] of [['a', '192.168.0.10'], ['b', '192.168.0.11'], ['c', '192.168.0.12']]) sistema.cadastrar({ id, url: `rtsp://${ip}/live` });
  assert.throws(() => sistema.cadastrar({ id: 'a', url: 'rtsp://192.168.0.13/live' }), /duplicado/);
  await sistema.iniciar('a', { consentimento: true });
  await sistema.iniciar('b', { consentimento: true });
  await assert.rejects(() => sistema.iniciar('c', { consentimento: true }), /Limite/);
  await sistema.parar('a');
  assert.equal(sistema.status('b').estado, 'ativa', 'parar uma não mexe na outra');
  await sistema.iniciar('c', { consentimento: true });
  const r = await sistema.remover('c');
  assert.equal(r.removida, 'c');
  assert.equal(sistema.listar().length, 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'c.json'), 'utf8')).cameras.map((x) => x.id), ['a', 'b']);
  await sistema.pararTodas();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('movimento: detector local compara miniaturas, ignora mudança de brilho e respeita a sensibilidade', () => {
  const d = new DetectorMovimento({ sensibilidade: 5 });
  const base = Buffer.alloc(576, 100);
  assert.equal(d.detectar(base), false, 'a primeira amostra só guarda');
  assert.equal(d.detectar(Buffer.alloc(576, 140)), false, 'a imagem inteira mais clara não é movimento');
  const mexeu = Buffer.alloc(576, 140);
  for (let i = 0; i < 120; i++) mexeu[i] = 240; // 21% da imagem mudou de verdade
  assert.equal(d.detectar(mexeu), true);
  const pouco = Buffer.from(mexeu);
  for (let i = 200; i < 215; i++) pouco[i] = 10; // 2,6%: abaixo do limiar padrão
  assert.equal(d.detectar(pouco), false);
  const sensivel = new DetectorMovimento({ sensibilidade: 10 });
  sensivel.detectar(mexeu);
  assert.equal(sensivel.detectar(pouco), true, 'na sensibilidade máxima, 2,6% já conta');
});

test('modo movimento: a IA só é chamada quando há movimento; os alertas seguem a configuração', async () => {
  const dir = pasta();
  let filho;
  const chamadasIA = [];
  const alertas = [];
  const sistema = criarSistemaCameras({
    arquivoHistorico: path.join(dir, 'e.json'), aoAlerta: (e) => alertas.push(e),
    spawnFn: (bin, args, opts) => {
      assert.deepEqual(opts.stdio, ['ignore', 'pipe', 'pipe', 'pipe'], 'a miniatura vem no pipe:3');
      assert.ok(args.includes('pipe:3'));
      filho = new EventEmitter(); filho.stdout = new EventEmitter(); filho.stderr = new EventEmitter(); filho.stdio = [null, filho.stdout, filho.stderr, new EventEmitter()];
      filho.kill = () => filho.emit('close', null, 'SIGTERM');
      return filho;
    },
    detector: async ({ frame }) => { chamadasIA.push(frame[2]); return { deteccoes: [{ categoria: 'pessoa', caixa: { x: 10, y: 10, largura: 50, altura: 90 } }], contagens: { pessoa: 1 }, resumo: 'uma pessoa no portão' }; },
  });
  sistema.cadastrar({ id: 'quintal', url: 'rtsp://192.168.1.60/s1', analise: { modo: 'movimento', intervaloSeg: 0, fps: 1 }, alertas: { categorias: ['pessoa'], intervaloSeg: 5 } });
  await sistema.iniciar('quintal', { consentimento: true });
  const jpeg = (n) => Buffer.from([0xff, 0xd8, n, 0xff, 0xd9]);
  const amostra = (v) => Buffer.alloc(576, v);
  const mexida = () => { const b = Buffer.alloc(576, 50); for (let i = 0; i < 200; i++) b[i] = 250; return b; };
  // sem movimento: quadros chegam, a IA não é chamada
  filho.stdio[3].emit('data', amostra(50)); filho.stdout.emit('data', jpeg(1));
  filho.stdio[3].emit('data', amostra(50)); filho.stdout.emit('data', jpeg(2));
  await esperar(30);
  assert.equal(chamadasIA.length, 0);
  assert.equal(sistema.quadroAtual('quintal').jpeg[2], 2);
  // movimento: evento local e o PRÓXIMO quadro vai para a IA
  filho.stdio[3].emit('data', mexida()); filho.stdout.emit('data', jpeg(3));
  assert.ok(await ate(() => chamadasIA.length === 1, 2000));
  assert.equal(chamadasIA[0], 3);
  assert.ok(await ate(() => sistema.eventos({ tipo: 'pessoa' }).length === 1, 2000));
  const mov = sistema.eventos({ tipo: 'movimento' });
  assert.equal(mov.length, 1);
  assert.equal(sistema.eventos({ tipo: 'pessoa' })[0].descricao, 'uma pessoa no portão');
  // alertas: só a categoria escolhida (pessoa), não o movimento
  assert.deepEqual(alertas.map((a) => a.tipo), ['pessoa']);
  // a configuração muda na hora, sem religar
  await sistema.atualizar('quintal', { alertas: { categorias: ['pessoa', 'movimento'], intervaloSeg: 5 } });
  assert.deepEqual(sistema.status('quintal').alertas.categorias, ['pessoa', 'movimento']);
  await sistema.parar('quintal');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('IA indisponível: a falha vira mensagem fixa no estado e um evento, e a captura continua', async () => {
  const dir = pasta();
  let filho;
  const sistema = criarSistemaCameras({
    arquivoHistorico: path.join(dir, 'e.json'),
    spawnFn: () => { filho = new EventEmitter(); filho.stdout = new EventEmitter(); filho.stderr = new EventEmitter(); filho.kill = () => filho.emit('close', null, 'SIGTERM'); return filho; },
    detector: async () => { throw new Error('fetch failed: connect ECONNREFUSED 127.0.0.1:8080 key=AIzaSECRETO'); },
  });
  sistema.cadastrar({ id: 'sala', url: 'rtsp://192.168.1.61/s1' });
  await sistema.iniciar('sala', { consentimento: true });
  filho.stdout.emit('data', Buffer.from([0xff, 0xd8, 1, 0xff, 0xd9]));
  assert.ok(await ate(() => sistema.status('sala').ultimaAnalise, 2000));
  const st = sistema.status('sala');
  assert.equal(st.ultimaAnalise.ok, false);
  assert.match(st.ultimaAnalise.erro, /não está acessível/);
  assert.ok(!JSON.stringify(st).includes('AIza'));
  assert.equal(st.estado, 'ativa');
  assert.match(sistema.eventos({ tipo: 'falha' })[0].descricao, /^IA: /);
  await sistema.parar('sala');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('vigia: sem nenhum byte da câmera, o FFmpeg é derrubado e a captura tenta de novo', async () => {
  const dir = pasta();
  const filhos = [];
  const sistema = criarSistemaCameras({
    arquivoHistorico: path.join(dir, 'e.json'), semDadosMs: 1000, backoffInicialMs: 50, maxTentativas: 3,
    spawnFn: () => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => setImmediate(() => c.emit('close', null, 'SIGKILL')); filhos.push(c); return c; },
  });
  sistema.cadastrar({ id: 'mudo', url: 'rtsp://192.168.1.62/s1' });
  await sistema.iniciar('mudo', { consentimento: true });
  assert.ok(await ate(() => filhos.length >= 2, 5000), 'reabriu o FFmpeg depois do vigia');
  assert.match(sistema.status('mudo').ultimaFalha || '', /parou de enviar vídeo/);
  await sistema.parar('mudo');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('cadastro: valida endereço, porta, caminho e segredos; credencial na URL é recusada', () => {
  assert.throws(() => configDe({ id: 'x', url: 'rtsp://admin:123@192.168.1.5/live' }), /cofre/);
  assert.throws(() => configDe({ id: 'x', host: '8.8.8.8', caminho: '/a' }), /IPv4 privado/);
  assert.throws(() => configDe({ id: 'x', host: '192.168.1.5', porta: 70000, caminho: '/a' }), /Porta/);
  assert.throws(() => configDe({ id: 'x y', host: '192.168.1.5', caminho: '/a' }), /ID/);
  assert.throws(() => configDe({ id: 'x', host: '192.168.1.5', caminho: '/a', usuarioSecret: 'CAM_U' }), /dois segredos/);
  assert.throws(() => configDe({ id: 'x', host: '192.168.1.5', caminho: '/a', usuarioSecret: 'cam_u', senhaSecret: 'CAM_S' }), /MAIÚSCULAS/);
  const c = configDe({ id: 'x', host: '192.168.1.5', porta: '8554', caminho: 'stream1', usuarioSecret: 'CAM_U', senhaSecret: 'CAM_S', analise: { modo: 'nada', intervaloSeg: 99999 }, alertas: { categorias: ['pessoa', '__proto__', 'constructor'] } });
  assert.equal(c.porta, 8554);
  assert.equal(c.caminho, '/stream1');
  assert.equal(c.analise.modo, 'intervalo');
  assert.equal(c.analise.intervaloSeg, 3600);
  assert.deepEqual(c.alertas.categorias, ['pessoa']);
});

test('classificação dos erros da IA: mensagens fixas, sem detalhe do provedor', () => {
  assert.match(classificarErroIA(new Error('429 RESOURCE_EXHAUSTED')), /cota/);
  assert.match(classificarErroIA(new Error('model does not support image input')), /não aceita imagens/);
  assert.match(classificarErroIA(new Error('API key not valid')), /chave/);
  assert.match(classificarErroIA(new Error('Tempo limite da análise da câmera excedido.')), /demorou/);
  assert.match(classificarErroIA(new Error('Visão offline ainda não configurada.')), /projetor/);
  assert.equal(classificarErroIA(new Error('qualquer coisa http://10.0.0.1/?k=1')), 'a análise pela IA falhou');
});
