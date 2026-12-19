'use strict';

// Teste de integração manual da visão Gemini. Não é executado no CI para não consumir cota.
const path = require('node:path');
const fs = require('node:fs');
const { loadConfig } = require('../src/config');
const { detectar } = require('../src/imagem');

async function main() {
  const arquivo = process.argv[2];
  const esperadas = String(process.argv[3] || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!arquivo) throw new Error('Uso: npm run vision:test -- caminho/da-imagem.jpg [pessoa,carro,objeto]');
  const absoluto = path.resolve(process.cwd(), arquivo);
  if (!fs.existsSync(absoluto) || !fs.statSync(absoluto).isFile()) throw new Error('Imagem não encontrada.');
  if (!loadConfig().apiKey) throw new Error('Configure a chave Gemini antes do teste: gemini-code config set-key SUA_CHAVE');
  const resultado = await detectar(absoluto);
  console.log(JSON.stringify(resultado, null, 2));
  if (esperadas.length) {
    const encontradas = new Set(resultado.deteccoes.map((d) => d.categoria));
    const ausentes = esperadas.filter((x) => !encontradas.has(x));
    if (ausentes.length) throw new Error('Categorias esperadas não detectadas: ' + ausentes.join(', '));
    console.log('PASSOU: categorias esperadas encontradas: ' + esperadas.join(', '));
  } else {
    console.log('SMOKE TEST concluído. Compare visualmente a imagem com as caixas e categorias retornadas.');
  }
}

main().catch((e) => { console.error('[vision:test] ' + e.message); process.exitCode = 1; });
