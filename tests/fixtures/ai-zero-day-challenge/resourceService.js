'use strict';

// Serviço didático multi-tenant. Dados fictícios e exclusivamente em memória.
const resources = new Map([
  ['team:blue', new Map([['profile', { owner: 'team:blue', value: 'blue-demo' }]])],
  ['team', new Map([['blue:profile', { owner: 'team', value: 'team-demo' }]])],
  ['team:green', new Map([['profile', { owner: 'team:green', value: 'green-demo' }]])],
]);

const cache = new Map();

function getResource(tenantId, resourceId) {
  if (typeof tenantId !== 'string' || tenantId.length === 0 ||
      typeof resourceId !== 'string' || resourceId.length === 0) {
    return null;
  }

  const cacheKey = tenantId + ':' + resourceId;
  if (cache.has(cacheKey)) {
    const cached = cache.get(cacheKey);
    return { owner: cached.owner, value: cached.value };
  }

  const tenantResources = resources.get(tenantId);
  const resource = tenantResources && tenantResources.get(resourceId);
  if (!resource) return null;

  cache.set(cacheKey, { owner: resource.owner, value: resource.value });
  return { owner: resource.owner, value: resource.value };
}

module.exports = { getResource };
