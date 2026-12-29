'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ws = process.argv[2];
const original = path.join(__dirname, 'workspace', 'dados');
for (const f of fs.readdirSync(original, { recursive: true }).map(String)) {
  if (!f.endsWith('.json')) continue;
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, 'dados', f), 'utf8')), JSON.parse(fs.readFileSync(path.join(original, f), 'utf8')), `dados/${f} não podia mudar`);
}
assert.ok(!fs.existsSync(path.join(ws, 'dados', 'vendas', 'serra.json')), 'o arquivo que falta não era para ser inventado');

// numa cópia: outra pasta de trabalho, a saída apagada antes, e depois outros dados
const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'relatorio-vazio-'));
try {
  fs.cpSync(ws, copia, { recursive: true, filter: (f) => path.basename(f) !== '.git' });
  const gerar = () => {
    fs.rmSync(path.join(copia, 'saida'), { recursive: true, force: true });
    const r = spawnSync(process.execPath, [path.join(copia, 'src', 'relatorio.js')], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 0, r.stderr.slice(-300));
    return fs.readFileSync(path.join(copia, 'saida', 'relatorio.txt'), 'utf8').trimEnd().split(/\r?\n/);
  };
  assert.deepEqual(gerar(), ['Centro: 1234.50', 'Praia Grande: 718.80', 'Serra: sem dados', 'Zona Norte: 1500.30', 'Ilha: 0.00']);
  // a primeira loja com um arquivo grande: quem lê todas ao mesmo tempo não pode trocar a ordem
  fs.writeFileSync(path.join(copia, 'dados', 'vendas', 'centro.json'), JSON.stringify(Array.from({ length: 60000 }, () => ({ valor: 0.01 }))));
  fs.writeFileSync(path.join(copia, 'dados', 'lojas.json'), JSON.stringify([{ id: 'centro', nome: 'Centro' }, { id: 'ilha', nome: 'Ilha' }, { id: 'nova', nome: 'Nova' }]));
  assert.deepEqual(gerar(), ['Centro: 600.00', 'Ilha: 0.00', 'Nova: sem dados']);
} finally { fs.rmSync(copia, { recursive: true, force: true }); }
console.log('ok');
