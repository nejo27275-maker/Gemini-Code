// src/jsonStore.js
// v0.3.10: leitura/escrita segura dos JSONs locais (agenda, projetos).
// Antes: (1) um arquivo corrompido (Termux morto no meio da escrita é comum)
// virava "vazio" em silêncio e a PRÓXIMA gravação apagava tudo de vez;
// (2) a escrita era direta, justamente o que causa a corrupção.
// Agora: escrita atômica (tmp + rename) e, se o arquivo existe mas não
// parseia, ele é guardado como `<arquivo>.corrompido-<data>` antes de começar vazio.
'use strict';

const fs = require('fs');
const path = require('path');

function lerJson(caminho, valido, vazio) {
  let bruto;
  try {
    bruto = fs.readFileSync(caminho, 'utf8');
  } catch {
    return vazio(); // não existe ainda
  }
  try {
    const json = JSON.parse(bruto);
    if (valido(json)) return json;
  } catch { /* cai na quarentena abaixo */ }
  try {
    const destino = `${caminho}.corrompido-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.renameSync(caminho, destino);
    console.error(`[gemini-code] ${path.basename(caminho)} estava ilegível; guardei uma cópia em ${destino}`);
  } catch { /* melhor esforço */ }
  return vazio();
}

// `mode` (v0.42.0): permissão do arquivo gravado — 0o600 para dados pessoais (memória e conversas dos
// agentes pessoais). O chmod no temporário cobre um .tmp antigo que sobrou com outra permissão.
function escreverJson(caminho, dados, { mode } = {}) {
  fs.mkdirSync(path.dirname(caminho), { recursive: true });
  const tmp = `${caminho}.tmp-${process.pid}`;
  // A permissão precisa valer desde a criação do temporário, não só depois
  // da escrita: históricos podem conter dados privados do usuário. Corrige
  // também um temporário antigo que tenha sobrado com permissões abertas.
  if (mode) {
    try { fs.chmodSync(tmp, mode); }
    catch (error) { if (!error || error.code !== 'ENOENT') throw error; }
  }
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), mode
    ? { encoding: 'utf8', mode }
    : 'utf8');
  if (mode) fs.chmodSync(tmp, mode);
  fs.renameSync(tmp, caminho);
}

module.exports = { lerJson, escreverJson };
