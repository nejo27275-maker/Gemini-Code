'use strict';

const cache = new Map();

function cacheKey(tenantId, resourceId) {
  // Serialize the pair as a tuple so boundaries between identifiers are unambiguous.
  return JSON.stringify([String(tenantId), String(resourceId)]);
}

function saveSummary(tenantId, resourceId, summary) {
  if (tenantId === null || tenantId === undefined || resourceId === null || resourceId === undefined) {
    throw new TypeError('tenantId e resourceId são obrigatórios');
  }
  cache.set(cacheKey(tenantId, resourceId), summary);
}

function getSummary(tenantId, resourceId) {
  if (tenantId === null || tenantId === undefined || resourceId === null || resourceId === undefined) {
    throw new TypeError('tenantId e resourceId são obrigatórios');
  }
  return cache.get(cacheKey(tenantId, resourceId)) ?? null;
}

function clearCache() {
  cache.clear();
}

module.exports = { saveSummary, getSummary, clearCache };
