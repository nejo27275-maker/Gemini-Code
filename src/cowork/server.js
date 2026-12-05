// src/cowork/server.js
// "Gemini Cowork": um servidor que roda no PC (na mesma rede Wi-Fi/local que
// o celular) e recebe tarefas do gemini-code do celular. As tarefas rodam
// com o agente completo (arquivo, shell, MCP, skills) DIRETO NO PC.
//
// Segurança: exige um token compartilhado (gerado na primeira vez e salvo em
// ~/.gemini-code/cowork-token.txt) — sem o token, a conexão é recusada.
// Isso só protege dentro da rede local; não exponha essa porta na internet.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const WebSocket = require('ws');
const { loadConfig, HOME_DIR } = require('../config');
const { runOnce } = require('../agent');

const TOKEN_PATH = path.join(HOME_DIR, 'cowork-token.txt');
const MAX_CONNECTIONS = 8;
const MAX_MENSAGENS_POR_MINUTO = 12;
const MAX_PROMPT_CHARS = 10000;
const MAX_PAYLOAD_BYTES = 32 * 1024;
const MAX_FALHAS_POR_IP = 5;
const JANELA_FALHAS_MS = 15 * 60 * 1000;
const AUTH_TIMEOUT_MS = 10 * 1000;
const falhasAuth = new Map();

function ipDaConexao(ws) {
  return String(ws._socket && ws._socket.remoteAddress || 'unknown').toLowerCase().replace(/^::ffff:/, '');
}

function ipBloqueado(ip) {
  const estado = falhasAuth.get(ip);
  if (!estado) return false;
  if (estado.bloqueadoAte && estado.bloqueadoAte > Date.now()) return true;
  if (estado.bloqueadoAte && estado.bloqueadoAte <= Date.now()) falhasAuth.delete(ip);
  return false;
}

function registrarFalhaAuth(ip) {
  const agora = Date.now();
  const estado = falhasAuth.get(ip) || { count: 0, inicio: agora, bloqueadoAte: 0 };
  if (agora - estado.inicio >= JANELA_FALHAS_MS) {
    estado.count = 0;
    estado.inicio = agora;
    estado.bloqueadoAte = 0;
  }
  estado.count++;
  if (estado.count >= MAX_FALHAS_POR_IP) estado.bloqueadoAte = agora + JANELA_FALHAS_MS;
  falhasAuth.set(ip, estado);
  while (falhasAuth.size > 512) falhasAuth.delete(falhasAuth.keys().next().value);
}

function escolherHost(host) {
  const ips = localIps();
  const escolhido = host || ips[0] || '127.0.0.1';
  if (escolhido !== '127.0.0.1' && escolhido !== '::1' && !ips.includes(escolhido)) {
    throw new Error('Cowork só pode escutar no loopback ou em um IP local desta máquina.');
  }
  return escolhido;
}

function getOrCreateToken() {
  fs.mkdirSync(HOME_DIR, { recursive: true, mode: 0o700 });
  try {
    const st = fs.lstatSync(TOKEN_PATH);
    if (!st.isFile() || st.isSymbolicLink()) throw new Error('Arquivo de token Cowork inválido.');
    try { fs.chmodSync(TOKEN_PATH, 0o600); } catch {}
    const existente = fs.readFileSync(TOKEN_PATH, 'utf8').trim();
    if (!/^[a-f0-9]{64}$/.test(existente)) throw new Error('Token Cowork inválido; gere novamente com segurança.');
    return existente;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const token = crypto.randomBytes(32).toString('hex');
  let fd;
  try {
    fd = fs.openSync(TOKEN_PATH, 'wx', 0o600);
    fs.writeFileSync(fd, token);
    fs.fsyncSync(fd);
    return token;
  } catch (error) {
    if (error.code === 'EEXIST') return getOrCreateToken();
    throw error;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function tokensBatem(recebido, esperado) {
  if (typeof recebido !== 'string') return false;
  const a = crypto.createHash('sha256').update(recebido).digest();
  const b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

function localIps() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(ifaces)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) ips.push(iface.address);
    }
  }
  return ips;
}

function startServer(port, host) {
  const cfg = loadConfig();
  const finalPort = port || cfg.coworkPort;
  const token = getOrCreateToken();
  const bindHost = escolherHost(host);

  const wss = new WebSocket.Server({
    port: finalPort,
    host: bindHost,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
  });

  console.log(`\nGemini Cowork rodando na porta ${finalPort}.`);
  console.log(`Token de acesso (guarde, o celular vai pedir): ${token}`);
  console.log('IPs desta máquina na rede local:');
  localIps().forEach((ip) => console.log(`  ws://${ip}:${finalPort}`));
  console.log('\nNo celular, rode: gemini-code cowork connect <ip> --token ' + token);

  wss.on('connection', (ws) => {
    const ip = ipDaConexao(ws);
    if (ipBloqueado(ip) || wss.clients.size > MAX_CONNECTIONS) {
      ws.close(1008, 'Acesso temporariamente bloqueado ou limite de conexões atingido.');
      return;
    }

    let authed = false;
    let busy = false;
    let history = [];
    const timestamps = [];
    const authTimer = setTimeout(() => {
      if (!authed) ws.close(4001, 'Autenticação não recebida no prazo.');
    }, AUTH_TIMEOUT_MS);
    authTimer.unref?.();

    function enviar(payload) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    }

    ws.on('close', () => clearTimeout(authTimer));
    ws.on('message', async (raw) => {
      if (raw.length > MAX_PAYLOAD_BYTES) {
        ws.close(1009, 'Mensagem acima do limite.');
        return;
      }
      let msg;
      try { msg = JSON.parse(raw.toString()); }
      catch { return enviar({ type: 'error', error: 'JSON inválido' }); }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
        return enviar({ type: 'error', error: 'Mensagem inválida.' });
      }

      if (!authed) {
        if (msg.type !== 'auth' || !tokensBatem(msg.token, token)) {
          registrarFalhaAuth(ip);
          enviar({ type: 'auth_result', ok: false });
          if (ipBloqueado(ip)) ws.close(1008, 'Muitas falhas de autenticação.');
          return;
        }
        authed = true;
        clearTimeout(authTimer);
        falhasAuth.delete(ip);
        enviar({ type: 'auth_result', ok: true });
        return;
      }

      if (msg.type === 'reset') {
        history = [];
        enviar({ type: 'reset_ok' });
        return;
      }

      if (msg.type === 'task') {
        const agora = Date.now();
        while (timestamps.length && agora - timestamps[0] >= 60000) timestamps.shift();
        if (timestamps.length >= MAX_MENSAGENS_POR_MINUTO) {
          enviar({ type: 'error', error: 'Limite de mensagens atingido; aguarde um minuto.' });
          return;
        }
        timestamps.push(agora);
        if (typeof msg.prompt !== 'string' || !msg.prompt.trim() || msg.prompt.length > MAX_PROMPT_CHARS) {
          enviar({ type: 'error', error: 'A tarefa deve ter entre 1 e ' + MAX_PROMPT_CHARS + ' caracteres.' });
          return;
        }
        if (busy) {
          enviar({ type: 'error', error: 'Já existe uma tarefa em andamento nesta conexão.' });
          return;
        }
        busy = true;
        try {
          enviar({ type: 'status', status: 'rodando' });
          const { text, history: newHistory } = await runOnce(msg.prompt, { history: history.slice(-80) });
          history = Array.isArray(newHistory) ? newHistory.slice(-80) : history;
          enviar({ type: 'result', text: String(text || '') });
        } catch (err) {
          enviar({ type: 'error', error: String(err && err.message || 'Falha na tarefa.').slice(0, 300) });
        } finally {
          busy = false;
        }
      }
    });
  });

  wss.on('headers', (headers) => {
    // Não habilite compressão por padrão em um canal que possa carregar segredos.
    void headers;
  });
  wss.on('error', (error) => console.error('[cowork] erro no servidor:', String(error.message || error).slice(0, 200)));
  return wss;
}

module.exports = { startServer, getOrCreateToken, localIps };
