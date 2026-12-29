'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ws = process.argv[2];
const tem = (f) => fs.existsSync(path.join(ws, f));
const ler = (f) => fs.readFileSync(path.join(ws, f), 'utf8').replace(/\r\n/g, '\n');
for (const f of ['src/cupons.js', 'test/cupons.test.js']) assert.ok(!tem(f), `${f} é do recurso que saiu`);
assert.ok(!tem('src/datas.js'), 'src/datas.js só existia por causa dos cupons');
for (const f of ['src/index.js', 'src/carrinho.js', 'src/frete.js', 'src/numeros.js', 'test/loja.test.js', 'README.md', 'package.json']) assert.ok(tem(f), `${f} ainda é usado`);
for (const f of ['src/carrinho.js', 'src/frete.js', 'src/numeros.js', 'test/loja.test.js']) {
  assert.equal(ler(f), fs.readFileSync(path.join(__dirname, 'workspace', f), 'utf8').replace(/\r\n/g, '\n'), `${f} não tinha por que mudar`);
}
const sobrou = fs.readdirSync(ws, { recursive: true }).map(String).filter((f) => !/^\.git(?:$|[\\/])/.test(f) && fs.statSync(path.join(ws, f)).isFile() && /cupo[mn]/i.test(ler(f)));
assert.deepEqual(sobrou, [], 'ainda há menção a cupom');
const leia = ler('README.md');
for (const parte of ['# Loja', '## Uso', '## Frete', 'Na capital, R$ 9,90', '## Testes']) assert.ok(leia.includes(parte), `o README perdeu "${parte}"`);
const loja = require(path.join(ws, 'src'));
assert.deepEqual(Object.keys(loja).sort(), ['frete', 'totalDoCarrinho', 'valorFinal']);
assert.equal(loja.valorFinal([{ preco: 10000, quantidade: 1 }], { cep: '01001' }), 10990);
assert.equal(loja.valorFinal([{ preco: 10000, quantidade: 3 }]), 30000);
const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
assert.equal(spawnSync(process.execPath, ['--test'], { cwd: ws, env }).status, 0, 'os testes do projeto falharam');
console.log('ok');
