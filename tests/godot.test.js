'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const godot = require('../src/godot');

test('valida projeto Godot e recusa pastas sem project.godot', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-godot-'));
  fs.writeFileSync(path.join(dir, 'project.godot'), 'config_version=5\n[application]\n');
  assert.equal(godot.validarProjeto(dir).root, fs.realpathSync(dir));
  assert.throws(() => godot.validarProjeto(os.tmpdir() + '/nao-existe-godot'), /não encontrada/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('execução headless chama o binário diretamente e limita os frames', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-godot-'));
  fs.writeFileSync(path.join(dir, 'project.godot'), 'config_version=5\n');
  let chamado;
  const r = await godot.executarAcao('executar', dir, {
    binario: '/fake/godot',
    frames: 999999,
    execFileFn: (bin, args, opts, cb) => { chamado = { bin, args }; cb(null, 'OK', ''); },
  });
  assert.equal(chamado.bin, '/fake/godot');
  assert.equal(chamado.args[chamado.args.indexOf('--quit-after') + 1], '36000');
  assert.match(r.resultado, /OK/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('descobre um runner de testes e o executa por res:// no modo headless', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-godot-runner-'));
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'project.godot'), 'config_version=5\\n');
  fs.writeFileSync(path.join(dir, 'tests', 'run_tests.gd'), 'extends SceneTree\\n');
  assert.equal(godot.encontrarRunnerDeTestes(dir), 'res://tests/run_tests.gd');
  let argsVistos;
  const r = await godot.executarAcao('testar', dir, {
    binario: '/fake/godot',
    execFileFn: (bin, args, opts, cb) => { argsVistos = args; cb(null, 'TESTES OK', ''); },
  });
  assert.ok(argsVistos.includes('--script'));
  assert.ok(argsVistos.includes('res://tests/run_tests.gd'));
  assert.equal(r.modoTeste, 'runner do projeto');
  fs.rmSync(dir, { recursive: true, force: true });
});
