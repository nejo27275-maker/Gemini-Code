// src/cowork/transporte.js (v0.85.0) — o pacote "ws" do cowork, carregado e conferido num lugar só (o servidor e o
// cliente). O "gemini-code atualizar" e o "git pull" trazem o código novo, mas o node_modules fica como estava até um
// "npm install": uma instalação antiga subia o cowork com o ws 8.21.3, que tem a falha GHSA-37g9-w4hg-h9qr (alta):
// quem manda ping e não lê as respostas enche a memória, e o servidor aceita o WebSocket antes da autenticação. Abaixo
// da versão corrigida, o cowork não abre e diz o comando que resolve.
'use strict';

const path = require('path');

/** A primeira versão corrigida do ws 8 (o aviso do npm: ">=8.0.0 <8.23.0"; o 5, o 6 e o 7 têm as suas). */
const WS_MINIMO = '8.23.0';

/** A pasta do gemini-code (onde o "npm install" tem de rodar). */
const PASTA = path.resolve(__dirname, '..', '..');

/** "8.23.1" -> { numeros: [8, 23, 1], pre: false }; "8.23.0-beta.1" -> pre: true; outra coisa -> null. */
function lerVersao(v) {
  const m = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.exec(String(v === null || v === undefined ? '' : v).trim());
  return m ? { numeros: [Number(m[1]), Number(m[2]), Number(m[3])], pre: Boolean(m[4]) } : null;
}

/**
 * A versão é a corrigida ou mais nova? Do 8.23.0 em diante (um 9 também); o "8.23.0-beta" vem antes do 8.23.0 e não
 * conta. Um ws 7 corrigido também fica de fora: o cowork é feito para o 8 (o package.json pede ^8.23.1).
 */
function wsSeguro(versao) {
  const v = lerVersao(versao);
  if (!v) return false;
  const min = lerVersao(WS_MINIMO).numeros;
  for (let i = 0; i < 3; i++) if (v.numeros[i] !== min[i]) return v.numeros[i] > min[i];
  return !v.pre;
}

/** A pasta entre aspas só quando precisa (um espaço no caminho quebraria o "cd"). */
function pastaNoComando(p = PASTA) {
  if (/^[\w@%+=:,./-]+$/.test(p)) return p;
  return process.platform === 'win32' ? `"${p}"` : `'${p.replace(/'/g, "'\\''")}'`;
}

/** O comando que resolve: as dependências do package.json, na pasta do gemini-code. */
function comandoQueResolve() {
  // no Windows, o "cd" não troca de disco e o PowerShell que vem com ele não entende "&&"
  if (process.platform === 'win32') return `npm install --omit=dev --prefix ${pastaNoComando()}`;
  return `cd ${pastaNoComando()} && npm install --omit=dev`;
}

/** A versão do ws instalada (a do package.json dele) ou null. */
function versaoDoWs(requerer = require) {
  try {
    const v = requerer('ws/package.json').version;
    return typeof v === 'string' && v ? v : null;
  } catch {
    return null;
  }
}

/**
 * O ws para o `papel` ("servidor" ou "cliente"). Sem ele, ou numa versão com a falha, um erro que diz o comando (e
 * nada foi criado: o servidor chama isto antes do token e da configuração).
 * @param {'servidor'|'cliente'} papel
 * @param {{ requerer?: Function }} [opcoes] `requerer` existe para o teste
 */
function carregarWs(papel, { requerer = require } = {}) {
  let WebSocket;
  try {
    WebSocket = requerer('ws');
  } catch (err) {
    const e = new Error(`O ${papel} do cowork precisa do pacote ws. Instale as dependências (com internet): ${comandoQueResolve()}`);
    e.cause = err;
    throw e;
  }
  const versao = versaoDoWs(requerer);
  if (!wsSeguro(versao)) {
    throw new Error(`O ${papel} do cowork não abre com o ws ${versao || 'desta instalação (versão desconhecida)'}: ele precisa do ${WS_MINIMO} ou mais ` +
      'novo (antes dele, o ws 8 tem a falha GHSA-37g9-w4hg-h9qr: quem manda ping sem ler as respostas enche a memória). ' +
      `Atualize as dependências: ${comandoQueResolve()}`);
  }
  return WebSocket;
}

/** Para o "gemini-code doctor": { ws, versao, seguro, dica? } (sem carregar o ws). */
function estadoDoWs(requerer = require) {
  const versao = versaoDoWs(requerer);
  if (!versao) return { ws: false, dica: `rode: ${comandoQueResolve()}` };
  const seguro = wsSeguro(versao);
  return { ws: true, versao, seguro, ...(seguro ? {} : { dica: `o cowork não abre com essa versão (falha GHSA-37g9-w4hg-h9qr); rode: ${comandoQueResolve()}` }) };
}

module.exports = { WS_MINIMO, wsSeguro, carregarWs, estadoDoWs, comandoQueResolve, pastaNoComando };
