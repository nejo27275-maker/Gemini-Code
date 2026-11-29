'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const usb = require('../src/tools/usbTools');
const tools = require('../src/tools');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-usb-'));
}
function volume(montagem) {
  return {
    id: '/dev/sdb1',
    dispositivo: '/dev/sdb',
    nome: 'PENDRIVE_TESTE',
    tamanho: '16G',
    sistemaArquivos: 'exfat',
    montagem,
    montado: true,
    origem: 'teste'
  };
}
function execFake(respostas = {}) {
  const chamadas = [];
  const fn = (binario, args, options, callback) => {
    chamadas.push([binario, args]);
    const chave = binario + ' ' + args.join(' ');
    if (respostas[chave] instanceof Error) callback(respostas[chave], '', respostas[chave].message);
    else callback(null, respostas[chave] || '', '');
  };
  return { fn, chamadas };
}

test('usb está registrada como ferramenta nativa e respeita allowlist vazia', async () => {
  assert.ok(tools.nomesNativos().includes('usb'));
  assert.ok((await tools.getAllDeclarations(['usb'])).some((d) => d.name === 'usb'));
  assert.equal((await tools.getAllDeclarations([])).some((d) => d.name === 'usb'), false);
  assert.equal(usb.declarations[0].name, 'usb');
});

test('lsblk identifica partições de disco USB removível e ignora disco interno', () => {
  const resultado = usb.volumesLsblk({ blockdevices: [
    { name: 'nvme0n1', path: '/dev/nvme0n1', type: 'disk', tran: 'nvme', rm: false, children: [
      { name: 'nvme0n1p1', path: '/dev/nvme0n1p1', type: 'part', mountpoints: ['/'] }
    ] },
    { name: 'sdb', path: '/dev/sdb', type: 'disk', tran: 'usb', rm: true, size: '16G', children: [
      { name: 'sdb1', path: '/dev/sdb1', type: 'part', fstype: 'exfat', label: 'ARQUIVOS', size: '16G', mountpoints: ['/media/teste/ARQUIVOS'] }
    ] }
  ] });
  assert.equal(resultado.length, 1);
  assert.equal(resultado[0].id, '/dev/sdb1');
  assert.equal(resultado[0].dispositivo, '/dev/sdb');
  assert.equal(resultado[0].montado, true);
  assert.equal(resultado[0].nome, 'ARQUIVOS');
});

test('fallback Android/Termux encontra volume OTG e não confunde armazenamento interno', () => {
  const mounts = [
    '/dev/fuse /storage/emulated fuse rw 0 0',
    '/dev/block/vold/public:8,1 /storage/ABCD-1234 exfat rw 0 0',
    '/dev/block/vold/public:8,1 /mnt/media_rw/ABCD-1234 exfat rw 0 0'
  ].join('\n');
  const r = usb.volumesMounts(mounts, true);
  assert.equal(r.length, 1, 'um único dispositivo mesmo quando Android expõe dois pontos de montagem');
  assert.equal(r[0].montagem, '/storage/ABCD-1234');
  assert.equal(usb.detectarTermux({ PREFIX: '/data/data/com.termux/files/usr' }, 'linux'), true);
});

test('listar mostra estado do pendrive sem pedir confirmação', async () => {
  const out = await usb.execute('usb', { acao: 'listar' }, {
    platform: 'linux',
    detectado: { volumes: [volume('/tmp/pendrive')], aviso: 'aviso de teste' },
    ask: async () => { throw new Error('listar não deve pedir confirmação'); }
  });
  assert.match(out, /PENDRIVE_TESTE/);
  assert.match(out, /\/dev\/sdb1/);
  assert.match(out, /aviso de teste/);
});

test('copia arquivo do projeto para o pendrive somente após confirmação e nunca sobrescreve', async () => {
  const dir = tempDir();
  const projeto = path.join(dir, 'projeto');
  const pendrive = path.join(dir, 'pendrive');
  fs.mkdirSync(projeto);
  fs.mkdirSync(pendrive);
  fs.writeFileSync(path.join(projeto, 'relatorio.txt'), 'conteudo importante');
  const deps = { cwd: projeto, detectado: { volumes: [volume(pendrive)] }, ask: async () => 's' };
  try {
    const out = await usb.execute('usb', { acao: 'copiar_para', id: '/dev/sdb1', arquivo: 'relatorio.txt' }, deps);
    assert.match(out, /Arquivo copiado para o pendrive/);
    assert.equal(fs.readFileSync(path.join(pendrive, 'relatorio.txt'), 'utf8'), 'conteudo importante');
    const again = await usb.execute('usb', { acao: 'copiar_para', id: '/dev/sdb1', arquivo: 'relatorio.txt' }, deps);
    assert.match(again, /já existe/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('cópia cancelada não altera o pendrive e caminho de origem não pode escapar do projeto', async () => {
  const dir = tempDir();
  const projeto = path.join(dir, 'projeto');
  const pendrive = path.join(dir, 'pendrive');
  fs.mkdirSync(projeto);
  fs.mkdirSync(pendrive);
  fs.writeFileSync(path.join(dir, 'fora.txt'), 'fora');
  const deps = { cwd: projeto, detectado: { volumes: [volume(pendrive)] }, ask: async () => 'n' };
  try {
    const cancelada = await usb.execute('usb', { acao: 'copiar_para', id: '/dev/sdb1', arquivo: '../fora.txt' }, deps);
    assert.match(cancelada, /não consegui preparar a cópia/i);
    assert.equal(fs.readdirSync(pendrive).length, 0);
    fs.writeFileSync(path.join(projeto, 'ok.txt'), 'ok');
    const out = await usb.execute('usb', { acao: 'copiar_para', id: '/dev/sdb1', arquivo: 'ok.txt' }, deps);
    assert.match(out, /Cópia cancelada/);
    assert.equal(fs.readdirSync(pendrive).length, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('copia arquivo do pendrive para o projeto e bloqueia sobrescrita e destino protegido por travessia', async () => {
  const dir = tempDir();
  const projeto = path.join(dir, 'projeto');
  const pendrive = path.join(dir, 'pendrive');
  fs.mkdirSync(projeto);
  fs.mkdirSync(pendrive);
  fs.writeFileSync(path.join(pendrive, 'foto.txt'), 'foto');
  const deps = { cwd: projeto, detectado: { volumes: [volume(pendrive)] }, ask: async () => 'sim' };
  try {
    const out = await usb.execute('usb', { acao: 'copiar_do', id: '/dev/sdb1', arquivo: 'foto.txt' }, deps);
    assert.match(out, /Arquivo copiado do pendrive para o projeto/);
    assert.equal(fs.readFileSync(path.join(projeto, 'foto.txt'), 'utf8'), 'foto');
    const overwrite = await usb.execute('usb', { acao: 'copiar_do', id: '/dev/sdb1', arquivo: 'foto.txt' }, deps);
    assert.match(overwrite, /já existe/);
    const traversal = await usb.execute('usb', { acao: 'copiar_do', id: '/dev/sdb1', arquivo: 'foto.txt', destino: '../vazamento.txt' }, deps);
    assert.match(traversal, /não consegui preparar a cópia/i);
    assert.equal(fs.existsSync(path.join(dir, 'vazamento.txt')), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('ejeção Linux pede confirmação e chama apenas udisksctl com os IDs detectados', async () => {
  const fake = execFake();
  const dir = tempDir();
  try {
    const out = await usb.execute('usb', { acao: 'ejetar', id: '/dev/sdb1' }, {
      platform: 'linux',
      cwd: dir,
      detectado: { volumes: [volume(path.join(dir, 'pendrive'))] },
      ask: async () => 's',
      execFileFn: fake.fn
    });
    assert.match(out, /ejetado com segurança/);
    assert.deepEqual(fake.chamadas, [
      ['udisksctl', ['unmount', '-b', '/dev/sdb1']],
      ['udisksctl', ['power-off', '-b', '/dev/sdb']]
    ]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('ejeção cancelada não executa comando e volume não montado não permite cópia', async () => {
  const fake = execFake();
  const dir = tempDir();
  const semMontagem = { ...volume(''), montado: false };
  try {
    const cancelada = await usb.execute('usb', { acao: 'ejetar', id: '/dev/sdb1' }, {
      platform: 'linux', cwd: dir, detectado: { volumes: [volume(dir)] },
      ask: async () => 'n', execFileFn: fake.fn
    });
    assert.match(cancelada, /Ejeção cancelada/);
    assert.equal(fake.chamadas.length, 0);
    const indisponivel = await usb.execute('usb', { acao: 'copiar_para', id: '/dev/sdb1', arquivo: 'x' }, {
      cwd: dir, detectado: { volumes: [semMontagem] }, ask: async () => 's'
    });
    assert.match(indisponivel, /não está montado\/acessível/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('ejeção em Termux orienta usar o Android e não executa udisksctl', async () => {
  const fake = execFake();
  const dir = tempDir();
  try {
    const out = await usb.execute('usb', { acao: 'ejetar', id: '/dev/block/vold/public:8,1' }, {
      platform: 'linux',
      env: { PREFIX: '/data/data/com.termux/files/usr' },
      cwd: dir,
      detectado: { volumes: [{
        id: '/dev/block/vold/public:8,1',
        dispositivo: '/dev/block/vold/public:8,1',
        nome: 'OTG', montagem: dir, montado: true
      }] },
      ask: async () => { throw new Error('não deve pedir confirmação no Termux'); },
      execFileFn: fake.fn
    });
    assert.match(out, /notificação do Android/);
    assert.equal(fake.chamadas.length, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
