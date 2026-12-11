'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const content = require('../usb/content-manager');

test('catálogo contém somente modelo GGUF com SHA-256 e fonte HTTPS permitida', () => {
  const items = content.listResources();
  assert.ok(items.some(item => item.id === 'qwen25-05b-instruct-q4km'));
  const catalog = content.loadCatalog();
  for (const item of catalog.resources) {
    assert.equal(item.format, 'gguf');
    assert.match(item.sha256 || '', /^[a-f0-9]{64}$/i);
    assert.equal(content.allowedHost(new URL(item.sourceUrl).hostname), true);
  }
});

test('validador recusa URL HTTP e hosts fora da lista aprovada', () => {
  const base = content.loadCatalog().resources[0];
  assert.throws(() => content.validateResource({ ...base, sourceUrl: 'http://huggingface.co/model.gguf' }), /HTTPS/);
  assert.throws(() => content.validateResource({ ...base, sourceUrl: 'https://example.com/model.gguf' }), /domínio permitido/);
});

test('validador recusa extensões executáveis e caminhos em nomes de arquivo', () => {
  const base = content.loadCatalog().resources[0];
  assert.throws(() => content.validateResource({ ...base, fileName: '../program.exe', format: 'gguf' }), /Nome de arquivo/);
  assert.throws(() => content.validateResource({ ...base, format: 'exe', fileName: 'program.exe' }), /formato não permitido/i);
});

test('destino precisa existir e ser uma pasta', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-usb-content-'));
  try {
    assert.equal(content.resolveTargetDirectory(dir), fs.realpathSync(dir));
    assert.throws(() => content.resolveTargetDirectory(path.join(dir, 'missing')), /não foi possível|ENOENT/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// v0.93.0: o espaço livre é o do teste (64 GiB), não o do disco de quem roda a suíte: num /tmp com menos de 550 MiB
// livres, o planejamento recusava e o teste falhava sem nada de errado no código
const GIB = 1024 ** 3;
const espacoDeSobra = () => 64 * GIB;

test('planejamento não grava nem baixa e respeita arquivo já existente', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-usb-plan-'));
  try {
    const plan = content.makePlan('qwen25-05b-instruct-q4km', dir, { espacoLivre: espacoDeSobra });
    assert.equal(plan.target, fs.realpathSync(dir));
    assert.ok(plan.sizeEstimateBytes > 0);
    assert.equal(plan.freeBytes, 64 * GIB);
    assert.equal(fs.existsSync(path.join(dir, 'models')), false);
    // o arquivo já existe: nada é sobrescrito, e o que estava lá fica igual
    const models = path.join(dir, 'models');
    fs.mkdirSync(models);
    fs.writeFileSync(path.join(models, plan.fileName), 'já estava aqui');
    assert.throws(() => content.makePlan('qwen25-05b-instruct-q4km', dir, { espacoLivre: espacoDeSobra }), /O arquivo já existe; nada será sobrescrito/);
    assert.equal(fs.readFileSync(path.join(models, plan.fileName), 'utf8'), 'já estava aqui');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('planejamento sem espaço livre diz quanto o arquivo pode ocupar e quanto há; sem a medida do disco, segue', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-usb-espaco-'));
  try {
    const maximo = content.loadCatalog().resources.find((r) => r.id === 'qwen25-05b-instruct-q4km').maxBytes;
    assert.throws(() => content.makePlan('qwen25-05b-instruct-q4km', dir, { espacoLivre: () => 40 * 1024 * 1024 }), (e) => {
      assert.match(e.message, /^Espaço livre insuficiente para o limite máximo seguro do download: /);
      assert.ok(e.message.includes(content.formatBytes(maximo)), e.message);
      assert.match(e.message, /há 40\.0 MiB livres nesse destino\. Libere espaço ou escolha outro\.$/);
      return true;
    });
    // exatamente o máximo cabe
    assert.equal(content.makePlan('qwen25-05b-instruct-q4km', dir, { espacoLivre: () => maximo }).freeBytes, maximo);
    // o sistema não diz o espaço (statfs indisponível) ou devolve algo estranho: o plano segue, sem inventar número
    for (const estranho of [() => null, () => NaN, () => -1, () => 'muito']) {
      assert.equal(content.makePlan('qwen25-05b-instruct-q4km', dir, { espacoLivre: estranho }).freeBytes, null);
    }
    assert.equal(fs.existsSync(path.join(dir, 'models')), false, 'nada foi criado');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('instalação exige permissão para armazenamento USB e confirmação explícita', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-usb-confirm-'));
  try {
    await assert.rejects(
      content.installResource('qwen25-05b-instruct-q4km', dir, {
        requirePermission: () => { throw new Error('Permissão negada: access_usb_storage'); },
        confirm: async () => true,
      }),
      /access_usb_storage/
    );

    await assert.rejects(
      content.installResource('qwen25-05b-instruct-q4km', dir, {
        requirePermission: () => true,
      }),
      /confirmação explícita/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('getStorageStatus separates model bytes from all regular files in the USB folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-usb-status-'));
  try {
    const modelsDir = path.join(dir, 'models');
    fs.mkdirSync(modelsDir);
    fs.writeFileSync(path.join(dir, 'readme.txt'), Buffer.alloc(123));
    fs.writeFileSync(path.join(modelsDir, 'sample.gguf'), Buffer.alloc(456));

    const report = content.getStorageStatus(dir);
    assert.equal(report.modelsStoredBytes, 456);
    assert.equal(report.directoryStoredBytes, 579);
    assert.equal(report.budget, '16.00 GiB');
    assert.equal(report.reachesBudget, false);
    assert.ok(report.remainingBudgetBytes > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
