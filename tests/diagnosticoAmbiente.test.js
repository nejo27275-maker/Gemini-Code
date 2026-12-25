'use strict';
// v0.93.0: o diagnóstico do ambiente (src/diagnosticoAmbiente.js), mostrado no "doctor": o UDP (a ferramenta "jogo"),
// a pasta temporária e o Git. Cada caso que já apareceu como "teste falhando" num ambiente diferente vira um aviso com
// o motivo e o que fazer; tudo certo, nenhum aviso.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const d = require('../src/diagnosticoAmbiente');

/** Um socket UDP de mentira: "eco" (o pacote volta), "bind"/"send" (barrado com EPERM), "some" (descartado) ou "outro" (chega um pacote de outra porta). */
function socketFalso(modo) {
  const s = new EventEmitter();
  const barrado = (syscall) => Object.assign(new Error(`${syscall} EPERM`), { code: 'EPERM', syscall });
  s.bind = (porta, host, cb) => { process.nextTick(() => (modo === 'bind' ? s.emit('error', barrado('bind')) : cb())); return s; };
  s.address = () => ({ address: '127.0.0.1', port: 40001, family: 'IPv4' });
  s.send = (msg, porta, host, cb) => {
    process.nextTick(() => {
      if (modo === 'send') return cb(barrado('send'));
      cb(null);
      if (modo === 'eco') s.emit('message', Buffer.from(String(msg)), { address: host, port: porta });
      if (modo === 'outro') s.emit('message', Buffer.from(String(msg)), { address: '127.0.0.1', port: 9 });
      return undefined;
    });
  };
  s.close = () => {};
  return s;
}

test('UDP: o pacote para este aparelho chega, é barrado (bind ou envio) ou some — sempre com o motivo da ferramenta "jogo"', async () => {
  assert.deepEqual(await d.checarUdp({ criar: () => socketFalso('eco') }), { funciona: true });
  for (const modo of ['bind', 'send']) {
    const r = await d.checarUdp({ criar: () => socketFalso(modo) });
    assert.equal(r.funciona, false, modo);
    assert.match(r.motivo, /^Este aparelho barrou o envio por UDP \(EPERM\): um firewall, um app de VPN ou de proteção/, modo);
  }
  const some = await d.checarUdp({ criar: () => socketFalso('some'), prazoMs: 80 });
  assert.equal(some.funciona, false);
  assert.match(some.motivo, /não chegou: o UDP está sendo descartado/);
  // um pacote de outra porta (outro programa) não conta como o nosso
  assert.equal((await d.checarUdp({ criar: () => socketFalso('outro'), prazoMs: 80 })).funciona, false);
  // nem abrir o socket deu: o código do erro, e nunca a mensagem do sistema
  const lanca = await d.checarUdp({ criar: () => { throw Object.assign(new Error('sem descritores /home/x'), { code: 'EMFILE' }); } });
  assert.deepEqual(lanca, { funciona: false, motivo: 'O envio falhou (EMFILE): o aparelho está na rede?' });
  // de verdade: um resultado coerente neste ambiente (aqui o UDP pode estar barrado, e isso não é defeito)
  const real = await d.checarUdp();
  assert.equal(typeof real.funciona, 'boolean');
  if (!real.funciona) assert.equal(typeof real.motivo, 'string');
});

test('pasta temporária: os MB livres, ou null quando o sistema não diz (nunca um número inventado)', () => {
  assert.deepEqual(d.espacoTemporario({ pasta: '/tmp/x', statfs: () => ({ bavail: 51200, bsize: 4096 }) }), { pasta: '/tmp/x', livreMB: 200 });
  assert.equal(d.espacoTemporario({ statfs: () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); } }).livreMB, null);
  assert.equal(d.espacoTemporario({ statfs: () => ({ bavail: 'muito', bsize: 4096 }) }).livreMB, null);
  assert.equal(d.espacoTemporario({ statfs: () => ({ bavail: -5, bsize: 4096 }) }).livreMB, null);
  const real = d.espacoTemporario();
  assert.ok(real.livreMB === null || (Number.isInteger(real.livreMB) && real.livreMB >= 0));
});

test('Git: a versão de cada sistema, e se ela restaura as fotos do autoGit (git restore, do 2.23)', async () => {
  assert.deepEqual(d.lerVersaoDoGit('git version 2.25.1\n'), [2, 25, 1]);
  assert.deepEqual(d.lerVersaoDoGit('git version 2.39.5 (Apple Git-154)'), [2, 39, 5]);
  assert.deepEqual(d.lerVersaoDoGit('git version 2.47.1.windows.1'), [2, 47, 1]);
  assert.deepEqual(d.lerVersaoDoGit('git version 3.0'), [3, 0, 0]);
  for (const ruim of ['', 'não é git', null, { toString: 1 }, 'git version x.y']) assert.equal(d.lerVersaoDoGit(ruim), null);
  const rodar = (saida, codigo = 0, abriu = true) => async () => ({ abriu, codigo, saida, erro: '' });
  assert.deepEqual(await d.checarGit({ rodar: rodar('', null, false) }), { encontrado: false });
  assert.deepEqual(await d.checarGit({ rodar: rodar('git version 2.22.4') }), { encontrado: true, versao: '2.22.4', restauraFotos: false });
  assert.deepEqual(await d.checarGit({ rodar: rodar('git version 2.23.0') }), { encontrado: true, versao: '2.23.0', restauraFotos: true });
  assert.deepEqual(await d.checarGit({ rodar: rodar('git version 3.1.0') }), { encontrado: true, versao: '3.1.0', restauraFotos: true });
  assert.deepEqual(await d.checarGit({ rodar: rodar('git version 2.40.0', 1) }), { encontrado: true, versao: null });
  // de verdade: este ambiente tem um Git (os testes usam)
  const real = await d.checarGit();
  assert.equal(real.encontrado, true);
  assert.match(real.versao, /^\d+\.\d+\.\d+$/);
});

test('avisos: só o que atrapalha, com o que muda para a pessoa; tudo certo, nenhum', async () => {
  const bom = { udp: { funciona: true }, temporaria: { pasta: '/tmp', livreMB: 4000 }, git: { encontrado: true, versao: '2.43.0', restauraFotos: true } };
  assert.deepEqual(d.avisosDoAmbiente(bom), []);
  const ruim = {
    udp: { funciona: false, motivo: 'Este aparelho barrou o envio por UDP (EPERM): um firewall.' },
    temporaria: { pasta: '/tmp', livreMB: 120 },
    git: { encontrado: true, versao: '2.20.1', restauraFotos: false },
  };
  const avisos = d.avisosDoAmbiente(ruim);
  assert.equal(avisos.length, 3);
  assert.match(avisos[0], /^O UDP não funciona aqui: Este aparelho barrou o envio por UDP \(EPERM\): um firewall\. A ferramenta "jogo" \(ligar pela rede e os comandos do RetroArch\) não vai conseguir mandar nada; o resto do gemini-code não usa UDP\.$/);
  assert.match(avisos[1], /^A pasta temporária \(\/tmp\) tem só 120 MB livres: .* aponte o TMPDIR para uma pasta com mais espaço\.$/);
  assert.match(avisos[2], /^O Git 2\.20\.1 é antigo: restaurar as fotos automáticas \(gemini-code checkpoints\) precisa do Git 2\.23 ou mais novo\./);
  // sem medida (null) não é "pouco espaço"; sem Git não é "Git antigo"; entrada estranha não quebra
  assert.deepEqual(d.avisosDoAmbiente({ temporaria: { pasta: '/tmp', livreMB: null }, git: { encontrado: false } }), []);
  for (const estranho of [null, undefined, 'x', 7, []]) assert.deepEqual(d.avisosDoAmbiente(estranho), []);
  // tudo junto, de verdade: o formato que o "doctor" mostra
  const tudo = await d.checarAmbiente({ udp: { prazoMs: 1500 } });
  assert.deepEqual(Object.keys(tudo), ['udp', 'temporaria', 'git']);
  assert.ok(Array.isArray(d.avisosDoAmbiente(tudo)));
});

test('o "doctor" de verdade traz o ambiente: o UDP, a pasta temporária que ele usa de fato e o Git, com os avisos', { timeout: 60000 }, () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { spawnSync } = require('child_process');
  const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-doctor-'));
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-doctor-tmp-'));
  try {
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'gemini-code.js'), 'doctor'], {
      encoding: 'utf8', timeout: 50000,
      env: { ...process.env, HOME, USERPROFILE: HOME, TMPDIR: TMP, TMP, TEMP: TMP, NO_COLOR: '1', FORCE_COLOR: '0' },
    });
    assert.equal(r.status, 0, r.stderr);
    const { ambiente } = JSON.parse(r.stdout);
    assert.equal(typeof ambiente.udp.funciona, 'boolean');
    assert.equal(ambiente.temporaria.pasta, TMP, 'a pasta que o TMPDIR aponta, não um /tmp fixo');
    assert.ok(ambiente.temporaria.livreMB === null || (Number.isInteger(ambiente.temporaria.livreMB) && ambiente.temporaria.livreMB >= 0));
    assert.equal(ambiente.git.encontrado, true);
    assert.deepEqual(ambiente.avisos, d.avisosDoAmbiente(ambiente), 'os avisos são os do estado mostrado');
  } finally {
    fs.rmSync(HOME, { recursive: true, force: true });
    fs.rmSync(TMP, { recursive: true, force: true });
  }
});
