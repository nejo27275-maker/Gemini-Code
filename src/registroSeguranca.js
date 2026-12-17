'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 16 * 1024;
const LIMITE_ALERTA = 5;
const MAX_EVENTOS_EXIBIDOS = 20;

const ROTULOS = Object.freeze({
  login_falhou: 'login recusado',
  login_sucesso: 'login aceito',
  bloqueio_excesso_tentativas: 'bloqueio por excesso de tentativas',
  acesso_negado_rota_protegida: 'acesso negado a rota protegida',
});
const TIPOS = Object.freeze(Object.keys(ROTULOS));

function criarRegistro({ arquivo, agora = () => new Date() } = {}) {
  const destino = path.resolve(arquivo || require('./config').SECURITY_EVENTS_PATH);
  const rotacionado = destino + '.1';
  const pasta = path.dirname(destino);

  function prepararPasta() {
    fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
    const st = fs.lstatSync(pasta);
    if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('Pasta do registro inválida.');
  }

  function estadoDoArquivo(caminho) {
    try {
      const st = fs.lstatSync(caminho);
      if (st.isSymbolicLink() || !st.isFile()) throw new Error('Arquivo do registro inválido.');
      return st;
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  }

  function removerRotacionado() {
    try {
      const st = fs.lstatSync(rotacionado);
      if (st.isDirectory()) throw new Error('Arquivo rotacionado inválido.');
      // unlink remove um link simbólico sem seguir o destino.
      fs.unlinkSync(rotacionado);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
  }

  function registrar(tipo) {
    if (!TIPOS.includes(tipo)) return false;
    const valor = agora();
    const data = valor instanceof Date ? valor : new Date(valor);
    if (!Number.isFinite(data.getTime())) return false;

    const linha = JSON.stringify({ dataHora: data.toISOString(), tipo, contagem: 1 }) + '\n';
    const bytes = Buffer.byteLength(linha, 'utf8');
    if (bytes > MAX_BYTES) return false;

    prepararPasta();
    let st = estadoDoArquivo(destino);
    // Um arquivo alterado externamente acima do teto não pode crescer nem ser copiado para a rotação.
    if (st && st.size > MAX_BYTES) {
      fs.unlinkSync(destino);
      st = null;
    }
    if (st && st.size + bytes > MAX_BYTES) {
      removerRotacionado();
      fs.renameSync(destino, rotacionado);
    }

    const semSeguirLinks = fs.constants.O_NOFOLLOW || 0;
    const flags = fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | semSeguirLinks;
    const fd = fs.openSync(destino, flags, 0o600);
    try {
      if (process.platform !== 'win32') fs.fchmodSync(fd, 0o600);
      fs.writeSync(fd, linha, null, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    return true;
  }

  function lerArquivo(caminho) {
    const st = estadoDoArquivo(caminho);
    if (!st || st.size > MAX_BYTES) return [];
    const semSeguirLinks = fs.constants.O_NOFOLLOW || 0;
    const fd = fs.openSync(caminho, fs.constants.O_RDONLY | semSeguirLinks);
    let bruto;
    try {
      const conferido = fs.fstatSync(fd);
      if (!conferido.isFile() || conferido.size > MAX_BYTES) return [];
      bruto = fs.readFileSync(fd, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    const saida = [];
    for (const linha of bruto.split('\n')) {
      if (!linha || Buffer.byteLength(linha, 'utf8') > 512) continue;
      let item;
      try { item = JSON.parse(linha); } catch { continue; }
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const chaves = Object.keys(item).sort().join(',');
      if (chaves !== 'contagem,dataHora,tipo') continue;
      if (!TIPOS.includes(item.tipo)) continue;
      if (!Number.isSafeInteger(item.contagem) || item.contagem < 1 || item.contagem > 1000000) continue;
      if (typeof item.dataHora !== 'string') continue;
      const data = new Date(item.dataHora);
      if (!Number.isFinite(data.getTime()) || data.toISOString() !== item.dataHora) continue;
      saida.push({ dataHora: item.dataHora, tipo: item.tipo, contagem: item.contagem });
    }
    return saida;
  }

  function todos() {
    return [...lerArquivo(rotacionado), ...lerArquivo(destino)]
      .sort((a, b) => Date.parse(a.dataHora) - Date.parse(b.dataHora));
  }

  function resumo(limite = MAX_EVENTOS_EXIBIDOS) {
    const lista = todos();
    let falhasSeguidas = 0;
    let bloqueioRegistrado = false;
    for (const evento of lista) {
      if (evento.tipo === 'login_sucesso') falhasSeguidas = 0;
      else if (evento.tipo === 'login_falhou') falhasSeguidas += evento.contagem;
      else if (evento.tipo === 'bloqueio_excesso_tentativas') bloqueioRegistrado = true;
    }
    const quantidade = Number.isInteger(limite) ? Math.max(1, Math.min(100, limite)) : MAX_EVENTOS_EXIBIDOS;
    return {
      eventos: lista.slice(-quantidade),
      falhasSeguidas,
      bloqueioRegistrado,
      alerta: falhasSeguidas >= LIMITE_ALERTA || bloqueioRegistrado,
    };
  }

  function apagar() {
    let removidos = 0;
    for (const caminho of [destino, rotacionado]) {
      try {
        const st = fs.lstatSync(caminho);
        if (st.isDirectory()) throw new Error('Arquivo do registro inválido.');
        fs.unlinkSync(caminho);
        removidos++;
      } catch (err) {
        if (!err || err.code !== 'ENOENT') throw err;
      }
    }
    return removidos;
  }

  return Object.freeze({ registrar, resumo, apagar });
}

function registrar(tipo) {
  try { return criarRegistro().registrar(tipo); } catch { return false; }
}
function resumo(limite) {
  return criarRegistro().resumo(limite);
}
function apagar() {
  return criarRegistro().apagar();
}

module.exports = {
  MAX_BYTES,
  LIMITE_ALERTA,
  MAX_EVENTOS_EXIBIDOS,
  TIPOS,
  ROTULOS,
  criarRegistro,
  registrar,
  resumo,
  apagar,
};
