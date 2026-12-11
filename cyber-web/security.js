'use strict';

const crypto = require('node:crypto');

const HASH = /^[a-f0-9]{64}$/;

function erro(status, mensagem) {
  return Object.assign(new Error(mensagem), { status });
}

function hostsPermitidos(porta) {
  return new Set([`127.0.0.1:${porta}`, `localhost:${porta}`]);
}

function verificarHost(req, porta) {
  const host = String(req.headers.host || '').toLowerCase();
  if (!hostsPermitidos(porta).has(host)) throw erro(403, 'Host não permitido. Abra o painel pelo endereço local informado.');
}

function verificarOrigem(req, porta, { obrigatoria = false } = {}) {
  const origin = req.headers.origin;
  if (!origin) {
    if (obrigatoria) throw erro(403, 'Origem ausente; a alteração foi recusada para proteger o painel local contra CSRF.');
    return;
  }
  let parsed;
  try { parsed = new URL(origin); } catch { throw erro(403, 'Origem não permitida.'); }
  if (parsed.username || parsed.password || !['http://127.0.0.1:' + porta, 'http://localhost:' + porta].includes(parsed.origin)) {
    throw erro(403, 'Origem não permitida.');
  }
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') throw erro(403, 'Requisição cross-site recusada.');
}

function parseDomain(value) {
  const input = String(value || '').trim().toLowerCase();
  let host;
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
      const parsed = new URL(input);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new Error('URL não permitida');
      }
      host = parsed.hostname;
    } else {
      host = input.split(/[/?#]/)[0].replace(/:\d+$/, '');
    }
  } catch { throw new Error('Domínio inválido.'); }
  host = host.replace(/\.$/, '');
  if (host.length > 253
    || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)
    || host.endsWith('.localhost')
    || host.endsWith('.local')) {
    throw new Error('Informe um domínio público válido, como exemplo.com.');
  }
  return host;
}

function parseEvidence(value) {
  if (!Array.isArray(value)) throw new Error('Evidências devem ser uma lista.');
  if (value.length > 8) throw new Error('Registre no máximo 8 evidências por caso.');
  return value.map((item) => {
    // v0.84.0: um texto longo é recusado, não cortado (a evidência registrada é exatamente a que foi enviada)
    const label = String(item?.label || '').trim();
    if (label.length > 120) throw new Error('O texto da evidência é muito longo (no máximo 120 caracteres).');
    const rawUrl = String(item?.url || '').trim();
    let url = '';
    if (rawUrl) {
      if (rawUrl.length > 500) throw new Error('O endereço da evidência é muito longo.');
      let parsed;
      try { parsed = new URL(rawUrl); } catch { throw new Error('Endereço de evidência inválido.'); }
      if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
        throw new Error('Evidências devem usar HTTPS e não podem conter credenciais.');
      }
      url = parsed.toString();
    }
    if (!label && !url) throw new Error('Cada evidência precisa de descrição ou endereço.');
    return { label, url, id: item?.id ? String(item.id) : '' };
  });
}

function hash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function prepararEvidencia(item, agora = new Date().toISOString()) {
  const id = crypto.randomUUID();
  const fingerprint = hash(JSON.stringify({ id, recordedAt: agora, label: item.label, url: item.url }));
  return { id, label: item.label, url: item.url, recordedAt: agora, fingerprint };
}

function mesclarEvidenciasAtuais(atuais, recebidas) {
  const incoming = parseEvidence(recebidas);
  const existentes = Array.isArray(atuais) ? atuais : [];
  const porId = new Map(existentes.filter((item) => item.id).map((item) => [item.id, item]));
  const usados = new Set();
  const fingerprintsEntrada = new Set();
  const resultado = [];

  for (const item of incoming) {
    // v0.84.0: a já registrada repetida tem a mensagem dela (antes caía na de "enviada mais de uma vez")
    if (item.id && usados.has(item.id)) throw new Error('Uma evidência existente foi repetida.');
    const chaveEntrada = item.label + '\n' + item.url;
    if (fingerprintsEntrada.has(chaveEntrada)) {
      throw new Error('A mesma evidência foi enviada mais de uma vez.');
    }
    fingerprintsEntrada.add(chaveEntrada);
    if (item.id) {
      const antigo = porId.get(item.id);
      if (!antigo) throw new Error('Uma evidência existente não foi reconhecida. Atualize a página e tente novamente.');
      if (antigo.label !== item.label || antigo.url !== item.url) {
        throw new Error('Evidências já registradas são imutáveis. Adicione uma nova fonte em vez de editar a anterior.');
      }
      usados.add(item.id);
      resultado.push(antigo);
      continue;
    }

    const legado = existentes.find((old) => !old.id && old.label === item.label && old.url === item.url && !usados.has('legacy:' + item.label + '\n' + item.url));
    if (legado) {
      usados.add('legacy:' + item.label + '\n' + item.url);
      resultado.push(legado);
    } else {
      resultado.push(prepararEvidencia(item));
    }
  }

  for (const old of existentes) {
    if (old.id && !usados.has(old.id)) throw new Error('Evidências não podem ser removidas do histórico; preserve todas as fontes já registradas.');
    if (!old.id && !resultado.includes(old)) throw new Error('Evidências antigas precisam ser preservadas; atualize a página e tente novamente.');
  }

  if (resultado.length > 8) throw new Error('Registre no máximo 8 evidências por caso.');
  return resultado;
}

function fingerprintText(value) {
  return hash(String(value ?? ''));
}

function verificarEvidencias(evidencias, trilha = []) {
  if (!Array.isArray(evidencias)) return 'invalid';
  const esperadas = new Map();
  for (const evento of Array.isArray(trilha) ? trilha : []) {
    const registros = evento?.details?.evidenceRecords;
    if (!Array.isArray(registros)) continue;
    for (const registro of registros) {
      if (!registro?.id || !HASH.test(String(registro.fingerprint || ''))) return 'invalid';
      const anterior = esperadas.get(registro.id);
      if (anterior && anterior !== registro.fingerprint) return 'invalid';
      esperadas.set(registro.id, registro.fingerprint);
    }
  }

  let legado = false;
  for (const item of evidencias) {
    if (!item?.id || !item.recordedAt || !HASH.test(String(item.fingerprint || ''))) {
      legado = true;
      continue;
    }
    const expected = hash(JSON.stringify({
      id: item.id, recordedAt: item.recordedAt, label: item.label, url: item.url
    }));
    if (expected !== item.fingerprint) return 'invalid';
    const fingerprintRegistrado = esperadas.get(item.id);
    if (fingerprintRegistrado && fingerprintRegistrado !== item.fingerprint) return 'invalid';
  }

  // O histórico registra cada fonte nova. Se uma fonte for removida da lista
  // atual, a trilha continua apontando para ela e a inconsistência aparece.
  for (const [id, fingerprint] of esperadas) {
    const item = evidencias.find((entry) => entry?.id === id);
    if (!item || item.fingerprint !== fingerprint) return 'invalid';
  }
  return legado ? 'legacy' : 'verified';
}

function hashEvento(evento) {
  return hash(JSON.stringify({
    sequence: evento.sequence,
    recordedAt: evento.recordedAt,
    action: evento.action,
    details: evento.details,
    previousHash: evento.previousHash
  }));
}

function verificarTrilha(trilha, versao = 0) {
  if (trilha === undefined || trilha === null) return Number(versao) > 0 ? 'invalid' : 'legacy';
  if (!Array.isArray(trilha)) return 'invalid';
  if (trilha.length === 0) return Number(versao) > 0 ? 'invalid' : 'legacy';
  let previousHash = '0'.repeat(64);
  for (let index = 0; index < trilha.length; index++) {
    const entry = trilha[index];
    if (!entry || entry.sequence !== index + 1 || entry.previousHash !== previousHash
      || !HASH.test(String(entry.hash || '')) || hashEvento(entry) !== entry.hash) {
      return 'invalid';
    }
    previousHash = entry.hash;
  }
  return 'verified';
}

function verificarConsistenciaCaso(caso) {
  const status = verificarTrilha(caso?.auditTrail, caso?.auditVersion);
  if (status !== 'verified') return status;
  const criacao = (caso.auditTrail || []).find((entry) => entry.action === 'case_created');
  const referencia = criacao || [...caso.auditTrail].reverse().find((entry) => entry.action === 'case_updated');
  const detalhes = referencia?.details || {};

  if (detalhes.domain !== undefined && detalhes.domain !== caso.domain) return 'invalid';
  if (detalhes.category !== undefined && detalhes.category !== caso.category) return 'invalid';
  if (detalhes.reasonHash && detalhes.reasonHash !== fingerprintText(caso.reason)) return 'invalid';

  const ultimaAlteracao = [...caso.auditTrail].reverse().find((entry) =>
    entry.action === 'case_created' || entry.action === 'case_updated'
  );
  const estadoEsperado = ultimaAlteracao?.details?.to ?? ultimaAlteracao?.details?.state;
  if (estadoEsperado !== undefined && estadoEsperado !== caso.state) return 'invalid';
  const notasHash = ultimaAlteracao?.details?.notesHash;
  if (notasHash && notasHash !== fingerprintText(caso.notes)) return 'invalid';
  return 'verified';
}

function novoEvento(trilha, action, details = {}, agora = new Date().toISOString()) {
  const previousHash = trilha.length ? trilha[trilha.length - 1].hash : '0'.repeat(64);
  const entry = {
    sequence: trilha.length + 1,
    recordedAt: agora,
    action: String(action).slice(0, 60),
    details: details && typeof details === 'object' && !Array.isArray(details) ? details : {},
    previousHash
  };
  entry.hash = hashEvento(entry);
  return entry;
}

function registrarEvento(caso, action, details = {}, { legado = true } = {}) {
  if (Object.prototype.hasOwnProperty.call(caso, 'auditTrail') && !Array.isArray(caso.auditTrail)) {
    throw erro(409, 'A trilha de auditoria deste caso tem formato inválido e foi protegida contra alterações.');
  }
  const versao = Number(caso.auditVersion) || 0;
  const status = verificarTrilha(caso.auditTrail, versao);
  if (status === 'invalid') throw erro(409, 'A trilha de auditoria deste caso foi removida ou alterada. O caso foi protegido contra novas mudanças.');
  if (!Object.prototype.hasOwnProperty.call(caso, 'auditTrail')) caso.auditTrail = [];
  if (status === 'legacy' && legado) {
    caso.auditTrail.push(novoEvento(caso.auditTrail, 'legacy_import', {
      note: 'Registro anterior à trilha de auditoria; o histórico anterior não pode ser verificado.'
    }));
  }
  caso.auditVersion = 1;
  caso.auditTrail.push(novoEvento(caso.auditTrail, action, details));
  return caso.auditTrail[caso.auditTrail.length - 1];
}

module.exports = {
  verificarHost,
  verificarOrigem,
  parseDomain,
  parseEvidence,
  prepararEvidencia,
  mesclarEvidenciasAtuais,
  verificarEvidencias,
  verificarTrilha,
  verificarConsistenciaCaso,
  fingerprintText,
  registrarEvento
};
