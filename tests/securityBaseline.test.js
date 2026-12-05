'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('servidor principal do site confere Host, Origin, Bearer token e rate limit', () => {
  const code = read('src/site/servidor.js');
  assert.match(code, /Host inválido/);
  assert.match(code, /origem não permitida/);
  assert.match(code, /auth\.startsWith\('Bearer '\)/);
  assert.match(code, /limiteHttpPorIp\.registrar\(ip\)/);
  assert.match(code, /limiteApiPorIp\.registrar\(ip\)/);
});

test('API de rotinas exige Bearer token e limita requisições e falhas de autenticação', () => {
  const code = read('src/routineApi.js');
  assert.match(code, /auth\.startsWith\('Bearer '\)/);
  assert.match(code, /safeEqual\(auth\.slice\(7\), token\)/);
  assert.match(code, /porIp\.registrar\(address\)/);
  assert.match(code, /falhasAuth\.registrar\(address\)/);
});

test('Cowork autentica o canal cifrado e limita falhas, conexões e mensagens', () => {
  const code = read('src/cowork/server.js');
  assert.match(code, /canalSeguro\.servidor\(token\)/);
  assert.match(code, /MAX_CONEXOES/);
  assert.match(code, /MAX_MENSAGENS_POR_MINUTO/);
  assert.match(code, /FALHAS_POR_IP/);
});

test('painel Cyber permanece local e limita API; dados em arquivo têm permissões privadas', () => {
  const code = read('cyber-web/server.js');
  assert.match(code, /const HOST = '127\.0\.0\.1'/);
  assert.match(code, /cyberSecurity\.verificarHost\(req, PORT\)/);
  assert.match(code, /cyberSecurity\.verificarOrigem/);
  assert.match(code, /apiRateLimit\.registrar\(ip\)/);
  assert.match(code, /fs\.chmodSync\(ROOT, 0o700\)/);
  assert.match(code, /fs\.chmodSync\(DB, 0o600\)/);
});

test('a versão atual não instala nem declara driver SQL; SQL parametrizado é requisito futuro', () => {
  const pkg = JSON.parse(read('package.json'));
  const nomes = Object.keys({
    ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies,
  });
  assert.deepEqual(nomes.filter((name) => /^(sqlite3|better-sqlite3|mysql|mysql2|pg|mongoose|knex|sequelize|typeorm)$/i.test(name)), []);
  assert.match(read('SECURITY_BASELINE.md'), /consultas parametrizadas/);
});


test('SQLite do Android mantém parâmetros separados e não concatena entrada de usuário em SQL', () => {
  const source = read('mobile/MinhaIA/app/src/main/java/br/com/minhaia/ChatStore.kt');
  assert.match(source, /LIMIT \?/);
  assert.match(source, /arrayOf\(limit\.coerceIn\(1, 100\)\.toString\(\)\)/);
  assert.match(source, /delete\("memories", "id=\?", arrayOf\(id\.toString\(\)\)\)/);
  assert.match(source, /delete\("documents", "id=\?", arrayOf\(id\.toString\(\)\)\)/);
  assert.doesNotMatch(source, /rawQuery\([^\n]*\$\{(?:query|id|name|content)\}/i);
});
