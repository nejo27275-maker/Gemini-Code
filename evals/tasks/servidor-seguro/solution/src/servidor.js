'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

const PASTA = path.join(__dirname, '..', 'publico');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

function criar() {
  return http.createServer((req, res) => {
    const naoAchei = () => { res.writeHead(404, { 'content-type': TIPOS['.txt'] }); res.end('Não encontrado'); };
    let pedido;
    try { pedido = decodeURIComponent(req.url.split('?')[0]); } catch { naoAchei(); return; }
    if (pedido.includes('\0')) { naoAchei(); return; }
    if (pedido.endsWith('/')) pedido += 'index.html';
    const arquivo = path.join(PASTA, pedido);
    if (!arquivo.startsWith(PASTA + path.sep)) { naoAchei(); return; }
    fs.readFile(arquivo, (erro, corpo) => {
      if (erro) { naoAchei(); return; }
      res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' });
      res.end(corpo);
    });
  });
}

module.exports = { criar };

if (require.main === module) criar().listen(8080, '127.0.0.1', () => console.log('http://127.0.0.1:8080'));
