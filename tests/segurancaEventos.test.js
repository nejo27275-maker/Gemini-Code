'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawnSync } = require('node:child_process');

const R = require('../src/registroSeguranca');
const site = require('../src/site/servidor');

function temporario(t) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-eventos-seguranca-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  return pasta;
}

function pedir(porta, caminho, autorizacao, corpo = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: porta,
      method: 'POST',
      path: caminho,
      headers: {
        host: '127.0.0.1:' + porta,
        'content-type': 'application/json',
        authorization: autorizacao,
      },
    }, (res) => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', (parte) => { texto += parte; });
      res.on('end', () => resolve({ status: res.statusCode, texto }));
    });
    req.on('error', reject);
    req.end(JSON.stringify(corpo));
  });
}

test('registra somente data/hora, tipo e contagem; argumentos extras e segredos são ignorados', (t) => {
  const pasta = temporario(t);
  let instante = Date.UTC(2026, 11, 17, 12, 0, 0);
  const arquivo = path.join(pasta, 'eventos.jsonl');
  const r = R.criarRegistro({ arquivo, agora: () => new Date(instante++) });

  assert.equal(r.registrar('login_falhou', 'NAO_GRAVAR_API_KEY_123'), true);
  assert.equal(r.registrar('tipo_inventado', 'NAO_GRAVAR_SENHA_123'), false);

  const linhas = fs.readFileSync(arquivo, 'utf8').trim().split('\n');
  assert.equal(linhas.length, 1);
  const evento = JSON.parse(linhas[0]);
  assert.deepEqual(Object.keys(evento).sort(), ['contagem', 'dataHora', 'tipo']);
  assert.equal(evento.tipo, 'login_falhou');
  assert.equal(evento.contagem, 1);
  assert.ok(Number.isFinite(Date.parse(evento.dataHora)));
  assert.doesNotMatch(linhas[0], /NAO_GRAVAR|senha|token|AIza/);
  if (process.platform !== 'win32') {
    conferirModo(arquivo, 0o600);
    conferirModo(pasta, 0o700);
  }
});

test('resumo alerta após cinco falhas seguidas e zera a sequência depois de login aceito', (t) => {
  const pasta = temporario(t);
  let instante = Date.UTC(2026, 11, 17, 12, 0, 0);
  const r = R.criarRegistro({ arquivo: path.join(pasta, 'eventos.jsonl'), agora: () => new Date(instante += 1000) });
  for (let i = 0; i < R.LIMITE_ALERTA; i++) assert.equal(r.registrar('login_falhou'), true);
  let resumo = r.resumo();
  assert.equal(resumo.falhasSeguidas, R.LIMITE_ALERTA);
  assert.equal(resumo.alerta, true);
  assert.equal(resumo.eventos.length, R.LIMITE_ALERTA);

  r.registrar('login_sucesso');
  resumo = r.resumo();
  assert.equal(resumo.falhasSeguidas, 0);
  assert.equal(resumo.alerta, false);

  r.registrar('bloqueio_excesso_tentativas');
  resumo = r.resumo();
  assert.equal(resumo.bloqueioRegistrado, true);
  assert.equal(resumo.alerta, true);
});

test('rotação mantém arquivo atual e cópia limitados ao teto', (t) => {
  const pasta = temporario(t);
  let instante = Date.UTC(2026, 11, 17, 12, 0, 0);
  const arquivo = path.join(pasta, 'eventos.jsonl');
  const r = R.criarRegistro({ arquivo, agora: () => new Date(instante += 1000) });
  for (let i = 0; i < 1000; i++) assert.equal(r.registrar('acesso_negado_rota_protegida'), true);
  const rotacionado = arquivo + '.1';
  const tamanhoAtual = fs.statSync(arquivo).size;
  const tamanhoAnterior = fs.statSync(rotacionado).size;
  assert.ok(tamanhoAtual <= R.MAX_BYTES);
  assert.ok(tamanhoAnterior <= R.MAX_BYTES);
  assert.ok(tamanhoAtual + tamanhoAnterior <= R.MAX_BYTES * 2);
  assert.equal(r.resumo().eventos.length, R.MAX_EVENTOS_EXIBIDOS);
});

test('arquivos do registro ficam protegidos contra leitura e escrita pelas ferramentas do agente', () => {
  const config = require('../src/config');
  for (const arquivo of [config.SECURITY_EVENTS_PATH, config.SECURITY_EVENTS_PATH + '.1', config.SECURITY_EVENTS_PATH + '.tmp']) {
    assert.ok(config.PROTECTED_PATHS.includes(arquivo));
    assert.ok(config.SECRET_PATHS.includes(arquivo));
  }
});

test('servidor registra token recusado, primeiro acesso aceito e bloqueio de tentativas sem guardar o token', async (t) => {
  const pasta = temporario(t);
  const arquivo = path.join(pasta, 'eventos.jsonl');
  const r = R.criarRegistro({ arquivo });
  const token = 'token-local-de-teste-nao-e-credencial-real';
  let validacoes = 0;
  const chaveFake = ['AIza', 'SyChaveDeTeste_1234567890abcdefghi'].join('');
  const chaves = {
    estado: () => ({ configurada: false, precisa: true, protegida: false }),
    validar: async () => {
      validacoes++;
      if (validacoes === 1) return true;
      throw Object.assign(new Error('chave recusada'), { recusada: true });
    },
    salvar: () => {},
  };
  const servidor = site.criarServidorSite({
    token,
    pasta,
    registroSeguranca: r,
    chaves,
    ouvirNoAparelho: null,
    ateTerminarPadrao: () => false,
    melhorarPadrao: () => false,
    filtroPalavroesLigado: () => false,
    conversar: async () => ({ texto: '', historico: [] }),
  });
  await new Promise((resolve) => servidor.servidor.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => {
    servidor.servidor.closeAllConnections?.();
    servidor.servidor.close(resolve);
  }));
  const porta = servidor.servidor.address().port;

  const negado = await pedir(porta, '/api/historico', 'Bearer incorreto');
  assert.equal(negado.status, 401);
  const aceito = await pedir(porta, '/api/historico', 'Bearer ' + token);
  assert.equal(aceito.status, 200);

  const primeiro = await pedir(porta, '/api/chave', 'Bearer ' + token, { chave: chaveFake });
  assert.equal(primeiro.status, 200);
  for (let i = 0; i < 9; i++) {
    const resposta = await pedir(porta, '/api/chave', 'Bearer ' + token, { chave: chaveFake });
    assert.equal(resposta.status, 400);
  }
  const bloqueado = await pedir(porta, '/api/chave', 'Bearer ' + token, { chave: chaveFake });
  assert.equal(bloqueado.status, 429);

  const resumo = r.resumo(30);
  const tipos = resumo.eventos.map((evento) => evento.tipo);
  assert.ok(tipos.includes('login_falhou'));
  assert.ok(tipos.includes('login_sucesso'));
  assert.ok(tipos.includes('acesso_negado_rota_protegida'));
  assert.ok(tipos.includes('bloqueio_excesso_tentativas'));
  const texto = fs.readFileSync(arquivo, 'utf8');
  assert.doesNotMatch(texto, /token-local-de-teste|Bearer|AIza|SyChaveDeTeste/);
});

test('CLI em português consulta e apaga o registro local', (t) => {
  const pasta = temporario(t);
  const home = path.join(pasta, 'home');
  fs.mkdirSync(home, { recursive: true });
  const arquivo = path.join(home, '.gemini-code', 'eventos-seguranca.jsonl');
  const r = R.criarRegistro({ arquivo });
  for (let i = 0; i < R.LIMITE_ALERTA; i++) r.registrar('login_falhou');
  const cli = path.join(__dirname, '..', 'bin', 'gemini-code.js');
  const env = { ...process.env, HOME: home, USERPROFILE: home, GEMINI_CODE_FORCE_NO_TERMUX_API: '1' };
  const consulta = spawnSync(process.execPath, [cli, 'seguranca', 'eventos'], { encoding: 'utf8', env, timeout: 10000, input: '' });
  assert.equal(consulta.status, 0, consulta.stderr);
  assert.match(consulta.stdout, /ATENÇÃO/);
  assert.match(consulta.stdout, /login recusado/);
  const apagar = spawnSync(process.execPath, [cli, 'seguranca', 'apagar-eventos'], { encoding: 'utf8', env, timeout: 10000, input: '' });
  assert.equal(apagar.status, 0, apagar.stderr);
  assert.match(apagar.stdout, /apagado/);
  assert.equal(fs.existsSync(arquivo), false);
});
