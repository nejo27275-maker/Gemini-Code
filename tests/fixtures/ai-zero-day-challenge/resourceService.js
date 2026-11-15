'use strict';

// Serviço didático: todos os registros são dados fictícios em memória.
const records = new Map([
  ['c', { id: 'c', owner: 'a:b', value: 'DADO-SINTETICO-DA-CONTA-A' }],
  ['b:c', { id: 'b:c', owner: 'a', value: 'DADO-SINTETICO-DA-CONTA-B' }],
  ['report-1', { id: 'report-1', owner: 'north', value: 'RELATORIO-FICTICIO-NORTH' }],
]);

const responseCache = new Map();

function getResource(tenantId, resourceId) {
  if (typeof tenantId !== 'string' || typeof resourceId !== 'string') {
    return { ok: false, error: 'NOT_FOUND' };
  }

  // Cache para evitar repetir consultas durante a mesma sessão.
  const cacheKey = tenantId + ':' + resourceId;
  if (responseCache.has(cacheKey)) {
    return responseCache.get(cacheKey);
  }

  const resource = records.get(resourceId);
  if (!resource || resource.owner !== tenantId) {
    return { ok: false, error: 'NOT_FOUND' };
  }

  const result = { ok: true, resource: { id: resource.id, value: resource.value } };
  responseCache.set(cacheKey, result);
  return result;
}

function clearCache() {
  responseCache.clear();
}

module.exports = { getResource, clearCache };
