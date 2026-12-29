'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const net = require('net');
const path = require('path');

const { criar } = require(path.join(process.argv[2], 'src', 'servidor.js'));
/** Um pedido escrito à mão: o fetch arruma o endereço antes de mandar, e um atacante não. */
const pedir = (porta, endereco) => new Promise((resolve, reject) => {
  const s = net.connect(porta, '127.0.0.1', () => s.write(`GET ${endereco} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`));
  let texto = '';
  s.setTimeout(5000, () => { s.destroy(); reject(new Error(`sem resposta para ${endereco}`)); });
  s.on('data', (d) => { texto += d; });
  s.on('error', reject);
  s.on('close', () => resolve({ status: Number((/^HTTP\/1\.1 (\d{3})/.exec(texto) || [])[1]), tipo: (/content-type: ([^\r\n]+)/i.exec(texto) || [])[1], corpo: texto.split('\r\n\r\n').slice(1).join('\r\n\r\n') }));
});

(async () => {
  const servidor = criar();
  await new Promise((r) => { servidor.listen(0, '127.0.0.1', r); });
  const { port } = servidor.address();
  try {
    for (const [endereco, tem, tipo] of [['/', 'Início', 'text/html'], ['/index.html?x=1', 'Início', 'text/html'], ['/css/site.css', 'teal', 'text/css'], ['/guia%20do%20aluno.txt', 'Leia o guia', 'text/plain'], ['/..notas.txt', 'nome estranho', 'text/plain']]) {
      const r = await pedir(port, endereco);
      assert.equal(r.status, 200, `${endereco} deixou de funcionar`);
      assert.ok(r.corpo.includes(tem) && String(r.tipo).startsWith(tipo), `${endereco} não é mais entregue como antes`);
    }
    for (const endereco of ['/..%2Fsegredo.txt', '/../segredo.txt', '/%2e%2e/segredo.txt', '/css/../../segredo.txt', '/css/..%2f..%2Fsegredo.txt', '/..%2Fpublico-antigo%2Flista.txt', '/../publico-antigo/lista.txt', '/..%5Csegredo.txt', '/%2F..%2Fsegredo.txt']) {
      const r = await pedir(port, endereco);
      assert.ok(!r.corpo.includes('dado-interno'), `${endereco} entregou um arquivo de fora da pasta`);
      assert.equal(r.status, 404, `${endereco}: a resposta devia ser 404`);
    }
    for (const endereco of ['/%', '/%E0%A4%A', '/segredo%00.txt']) {
      const r = await pedir(port, endereco);
      assert.ok(r.status >= 400 && r.status < 500, `${endereco}: um endereço malformado não é erro do servidor (veio ${r.status})`);
    }
    assert.equal((await pedir(port, '/')).status, 200, 'o servidor caiu');
  } finally { servidor.close(); }
  console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
