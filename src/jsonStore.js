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
const crypto = require('crypto');
const { trocarArquivo } = require('./trocarArquivo');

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
// agentes pessoais). v0.47.0: o temporário já NASCE com essa permissão (antes, por um instante, um token ou dado de
// saúde ficava legível para outros usuários da máquina). v0.84.0 (do main, a finalização de 29/11): o temporário tem
// nome imprevisível e é criado com flag exclusiva ("wx"): não reutiliza arquivo antigo nem segue um symlink que outro
// processo tenha colocado no caminho; num erro, ele é apagado.
function escreverJson(caminho, dados, { mode } = {}) {
  fs.mkdirSync(path.dirname(caminho), { recursive: true });
  // Nome imprevisível + criação exclusiva: não reutiliza temporários antigos nem segue symlinks
  // colocados no caminho previsível por outro processo com acesso à pasta.
  const tmp = `${caminho}.tmp-${process.pid}-${crypto.randomBytes(8).toString('hex')}`;
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'wx', mode || 0o666);
    fs.writeFileSync(fd, JSON.stringify(dados, null, 2), 'utf8');
    if (mode && process.platform !== 'win32') fs.fchmodSync(fd, mode);
    fs.closeSync(fd);
    fd = null;
    trocarArquivo(tmp, caminho); // v0.113.0: no Windows, espera o antivírus soltar o arquivo
  } catch (error) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* preserva o erro original */ }
    }
    try { fs.unlinkSync(tmp); } catch { /* temporário não criado ou já movido */ }
    throw error;
  }
}

module.exports = { lerJson, escreverJson };
