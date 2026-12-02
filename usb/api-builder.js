'use strict';

const fs = require('node:fs');
const path = require('node:path');
const permissions = require('./permissions');

const TEMPLATE = `'use strict';

const http = require('node:http');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 4381);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT deve ser um número entre 1 e 65535.');
}

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, service: 'local-api' }));
    return;
  }
  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, HOST, () => {
  console.log('API local: http://' + HOST + ':' + PORT);
});
`;

function buildApi(targetDir, requireAccess = permissions.requirePermission) {
  requireAccess('create_local_api');
  if (typeof targetDir !== 'string' || !targetDir.trim()) throw new Error('Informe uma pasta de destino.');
  const destination = path.resolve(targetDir);
  if (fs.existsSync(destination)) throw new Error('A pasta de destino já existe; nenhum arquivo foi sobrescrito.');
  fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
  try {
    fs.mkdirSync(destination, { mode: 0o700 });
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('A pasta de destino já existe; nenhum arquivo foi sobrescrito.', { cause: error });
    throw error;
  }
  try {
    fs.writeFileSync(path.join(destination, 'server.js'), TEMPLATE, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(path.join(destination, 'README.md'),
      '# API local\n\nExecute com Node.js 18+: `node server.js`. A API escuta somente em 127.0.0.1.\n',
      { flag: 'wx', mode: 0o600 });
  } catch (error) {
    fs.rmSync(destination, { recursive: true, force: true });
    throw error;
  }
  return { directory: destination, files: ['server.js', 'README.md'], host: '127.0.0.1', port: 4381 };
}

module.exports = { buildApi, TEMPLATE };
