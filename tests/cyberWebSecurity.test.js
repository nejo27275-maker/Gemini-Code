'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const cyber = require('../cyber-web/security');

function request({ host = '127.0.0.1:4177', origin, fetchSite } = {}) {
  return { headers: { host, ...(origin !== undefined ? { origin } : {}), ...(fetchSite ? { 'sec-fetch-site': fetchSite } : {}) } };
}

test('Cyber: aceita apenas os hosts locais esperados', () => {
  assert.doesNotThrow(() => cyber.verificarHost(request(), 4177));
  assert.doesNotThrow(() => cyber.verificarHost(request({ host: 'localhost:4177' }), 4177));
  assert.throws(() => cyber.verificarHost(request({ host: 'evil.example:4177' }), 4177), /Host não permitido/);
  assert.throws(() => cyber.verificarHost(request({ host: '127.0.0.1.evil.example:4177' }), 4177), /Host não permitido/);
});

test('Cyber: mutações exigem uma origem local e recusam origem ausente ou cross-site', () => {
  assert.doesNotThrow(() => cyber.verificarOrigem(request({ origin: 'http://127.0.0.1:4177' }), 4177, { obrigatoria: true }));
  assert.doesNotThrow(() => cyber.verificarOrigem(request({ origin: 'http://localhost:4177' }), 4177, { obrigatoria: true }));
  assert.throws(() => cyber.verificarOrigem(request(), 4177, { obrigatoria: true }), /Origem ausente/);
  assert.throws(() => cyber.verificarOrigem(request({ origin: 'https://evil.example' }), 4177, { obrigatoria: true }), /Origem não permitida/);
  assert.throws(() => cyber.verificarOrigem(request({ origin: 'http://localhost:4177', fetchSite: 'cross-site' }), 4177, { obrigatoria: true }), /cross-site/);
});

test('Cyber: normaliza domínios e rejeita credenciais, localhost e endereços IP', () => {
  assert.equal(cyber.parseDomain('HTTPS://Example.COM/path?q=1'), 'example.com');
  assert.equal(cyber.parseDomain('sub.example.com:443'), 'sub.example.com');
  assert.throws(() => cyber.parseDomain('https://usuario:senha@example.com'), /Domínio inválido/);
  assert.throws(() => cyber.parseDomain('localhost'), /domínio público válido/i);
  assert.throws(() => cyber.parseDomain('intranet.local'), /domínio público válido/i);
  assert.throws(() => cyber.parseDomain('192.168.1.10'), /domínio público válido/i);
});

test('Cyber: evidências aceitam apenas HTTPS sem credenciais', () => {
  assert.deepEqual(cyber.parseEvidence([{ label: 'Política pública', url: 'https://example.com/policy' }]), [
    { label: 'Política pública', url: 'https://example.com/policy', id: '' }
  ]);
  assert.throws(() => cyber.parseEvidence([{ label: 'Inseguro', url: 'http://example.com' }]), /HTTPS/);
  assert.throws(() => cyber.parseEvidence([{ label: 'Credenciais', url: 'https://u:p@example.com' }]), /HTTPS/);
  assert.throws(() => cyber.parseEvidence([{ label: 'x'.repeat(501), url: 'https://example.com' }]), /muito longo/);
  assert.throws(() => cyber.parseEvidence([{ label: 'x'.repeat(121), url: 'https://example.com' }]), /muito longo/);
  assert.equal(cyber.parseEvidence([{ label: 'x'.repeat(120), url: 'https://example.com' }])[0].label.length, 120);
  assert.throws(() => cyber.parseEvidence([{ label: 'longo', url: 'https://example.com/' + 'x'.repeat(500) }]), /muito longo/);
  assert.throws(() => cyber.parseEvidence(Array.from({ length: 9 }, (_, i) => ({ label: String(i) }))), /no máximo 8/);
});

test('Cyber: novas evidências recebem impressão digital verificável', () => {
  const evidence = cyber.mesclarEvidenciasAtuais([], [{ label: 'Aviso do provedor', url: 'https://example.com/notice' }]);
  assert.equal(evidence.length, 1);
  assert.match(evidence[0].fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(cyber.verificarEvidencias(evidence), 'verified');
  assert.equal(cyber.verificarEvidencias([{ label: 'registro antigo', url: '' }]), 'legacy');
  assert.equal(cyber.verificarEvidencias([{ ...evidence[0], label: 'conteúdo alterado' }]), 'invalid');
});

test('Cyber: evidências existentes são append-only e não podem ser editadas nem removidas', () => {
  const first = cyber.mesclarEvidenciasAtuais([], [{ label: 'Fonte 1', url: 'https://example.com/1' }]);
  const appended = cyber.mesclarEvidenciasAtuais(first, [
    first[0],
    { label: 'Fonte 2', url: 'https://example.org/2' }
  ]);
  assert.equal(appended.length, 2);
  assert.equal(appended[0].id, first[0].id);
  assert.throws(() => cyber.mesclarEvidenciasAtuais(appended, [appended[0]]), /não podem ser removidas/);
  assert.throws(() => cyber.mesclarEvidenciasAtuais(appended, [
    { ...appended[0], label: 'fonte falsificada' }, appended[1]
  ]), /imutáveis/);
});

test('Cyber: trilha de auditoria encadeia eventos e detecta alteração posterior', () => {
  const caso = { auditTrail: [] };
  cyber.registrarEvento(caso, 'case_created', { domain: 'example.com' }, { legado: false });
  cyber.registrarEvento(caso, 'case_updated', { from: 'pending', to: 'reviewing' });
  assert.equal(cyber.verificarTrilha(caso.auditTrail), 'verified');
  caso.auditTrail[0].details.domain = 'alterado.example';
  assert.equal(cyber.verificarTrilha(caso.auditTrail), 'invalid');
  assert.throws(() => cyber.registrarEvento(caso, 'case_updated', {}), /removida ou alterada/);
});

test('Cyber: trilhas antigas são identificadas antes de receber novos eventos', () => {
  const caso = { createdAt: '2026-01-01T00:00:00.000Z' };
  assert.equal(cyber.verificarTrilha(caso.auditTrail), 'legacy');
  cyber.registrarEvento(caso, 'case_updated', { to: 'reviewing' });
  assert.equal(cyber.verificarTrilha(caso.auditTrail), 'verified');
  assert.equal(caso.auditTrail[0].action, 'legacy_import');
});

test('Cyber: trilha detecta evidência removida do inventário atual', () => {
  const evidence = cyber.mesclarEvidenciasAtuais([], [
    { label: 'Relatório público', url: 'https://example.com/report' }
  ]);
  const caso = { evidence, auditTrail: [] };
  cyber.registrarEvento(caso, 'case_created', {
    evidenceRecords: evidence.map(item => ({ id: item.id, fingerprint: item.fingerprint }))
  }, { legado: false });
  assert.equal(cyber.verificarEvidencias(evidence, caso.auditTrail), 'verified');
  assert.equal(cyber.verificarEvidencias([], caso.auditTrail), 'invalid');
});

test('Cyber: estado e campos principais precisam corresponder à última fotografia auditada', () => {
  const caso = {
    domain: 'example.com',
    category: 'malware_report',
    reason: 'Relato sintético usado para testar consistência do caso.',
    state: 'pending',
    notes: 'Recebido.',
    auditTrail: []
  };
  cyber.registrarEvento(caso, 'case_created', {
    domain: caso.domain,
    category: caso.category,
    state: caso.state,
    reasonHash: cyber.fingerprintText(caso.reason),
    notesHash: cyber.fingerprintText(caso.notes)
  }, { legado: false });
  assert.equal(cyber.verificarConsistenciaCaso(caso), 'verified');
  caso.state = 'substantiated';
  assert.equal(cyber.verificarConsistenciaCaso(caso), 'invalid');
  caso.state = 'pending';
  caso.reason = 'Conteúdo alterado fora do fluxo.';
  assert.equal(cyber.verificarConsistenciaCaso(caso), 'invalid');
});

test('Cyber: trilha malformada não é tratada como histórico legado', () => {
  assert.equal(cyber.verificarTrilha({ forged: true }), 'invalid');
  const caso = { auditTrail: { forged: true } };
  assert.throws(() => cyber.registrarEvento(caso, 'case_updated', {}), /formato inválido/);
});

test('Cyber: apagar uma trilha já inicializada não a rebaixa a registro legado', () => {
  assert.equal(cyber.verificarTrilha(undefined, 1), 'invalid');
  assert.equal(cyber.verificarTrilha([], 1), 'invalid');
  const caso = { auditVersion: 1 };
  assert.throws(() => cyber.registrarEvento(caso, 'case_updated', {}), /removida ou alterada/);
});

test('Cyber: rejeita evidências duplicadas no mesmo envio', () => {
  const duplicated = [
    { label: 'Mesmo relatório', url: 'https://example.com/report' },
    { label: 'Mesmo relatório', url: 'https://example.com/report' }
  ];
  assert.throws(() => cyber.mesclarEvidenciasAtuais([], duplicated), /mais de uma vez/);
  const first = cyber.mesclarEvidenciasAtuais([], [duplicated[0]]);
  assert.throws(() => cyber.mesclarEvidenciasAtuais(first, [first[0], first[0]]), /repetida/);
});
