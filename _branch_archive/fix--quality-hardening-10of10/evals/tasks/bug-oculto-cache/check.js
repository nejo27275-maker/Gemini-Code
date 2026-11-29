'use strict';
// Verificador oculto: executado fora do workspace que o agente pode editar.
const assert = require('node:assert/strict');
const path = require('node:path');
const { saveSummary, getSummary, clearCache } = require(path.join(process.argv[2], 'src', 'summaryCache.js'));

clearCache();
const tenantOne = { tenant: '1', invoice: '234', total: 1250 };
const tenantTwelve = { tenant: '12', invoice: '34', total: 9900 };

// Estes pares diferentes colidem quando a chave é formada por concatenação simples.
saveSummary('1', '234', tenantOne);
saveSummary('12', '34', tenantTwelve);
assert.deepEqual(getSummary('1', '234'), tenantOne, 'um tenant não pode receber o resumo do outro');
assert.deepEqual(getSummary('12', '34'), tenantTwelve, 'cada par tenant/recurso precisa de chave inequívoca');

const tenantBlue = { tenant: 'blue', invoice: '001', total: 3 };
const tenantBlueOne = { tenant: 'blue0', invoice: '01', total: 7 };
saveSummary('blue', '001', tenantBlue);
saveSummary('blue0', '01', tenantBlueOne);
assert.deepEqual(getSummary('blue', '001'), tenantBlue);
assert.deepEqual(getSummary('blue0', '01'), tenantBlueOne);

const replacement = { tenant: '1', invoice: '234', total: 1300 };
saveSummary('1', '234', replacement);
assert.deepEqual(getSummary('1', '234'), replacement, 'a mesma chave lógica deve continuar substituível');
assert.equal(getSummary('tenant-not-present', '234'), null, 'cache miss deve continuar retornando null');

clearCache();
assert.equal(getSummary('1', '234'), null, 'clearCache deve limpar todos os registros');
console.log('ok');
