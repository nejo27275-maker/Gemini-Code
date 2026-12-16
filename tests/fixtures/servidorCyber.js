'use strict';
// Sobe o painel Gemini Cyber (cyber-web/server.js) para um teste, com uma pasta de usuário só dele.
// Os testes esperavam no máximo 4 a 5 s com a saída descartada: no CI, com a suíte inteira rodando em paralelo,
// uma subida lenta (ou uma porta tomada) falhava como "servidor iniciou: false !== true", sem dizer por quê.
// Aqui: a porta vem do sistema; a espera é pela linha que o servidor escreve já ligado ("Gemini Cyber: http://...",
// depois do listen e do init), com prazo largo; se a porta foi tomada entre a sondagem e o listen (EADDRINUSE),
// tenta outra; se o servidor cai, o erro traz o código de saída e o fim do que ele escreveu.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const SERVIDOR = path.resolve(__dirname, '../../cyber-web/server.js');
const PRAZO_MS = 30000;
const TENTATIVAS = 3;
const MAX_SAIDA = 16 * 1024;

async function portaLivre() {
  const sonda = net.createServer();
  await new Promise((resolve, reject) => {
    sonda.once('error', reject);
    sonda.listen(0, '127.0.0.1', resolve);
  });
  const { port } = sonda.address();
  await new Promise((resolve) => sonda.close(resolve));
  return port;
}

const fimDe = (texto) => texto.slice(-2000).trim() || '(nada)';

/** Uma tentativa: resolve com o processo quando ele diz que ligou; rejeita (com `portaTomada`) se ele sair antes. */
function subirUmaVez(home, port) {
  const child = spawn(process.execPath, [SERVIDOR], {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, HOME: home, USERPROFILE: home, GEMINI_CYBER_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  let erros = '';
  const pronto = `Gemini Cyber: http://127.0.0.1:${port}`;
  return new Promise((resolve, reject) => {
    let acabou = false;
    const prazo = setTimeout(() => {
      if (acabou) return;
      acabou = true;
      child.kill('SIGKILL');
      reject(new Error(`o Gemini Cyber não ligou em ${PRAZO_MS / 1000} s.\nsaída: ${fimDe(saida)}\nerros: ${fimDe(erros)}`));
    }, PRAZO_MS);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      if (saida.length < MAX_SAIDA) saida += d;
      if (!acabou && saida.includes(pronto)) {
        acabou = true;
        clearTimeout(prazo);
        resolve(child);
      }
    });
    child.stderr.on('data', (d) => { if (erros.length < MAX_SAIDA) erros += d; });
    child.once('error', (err) => {
      if (acabou) return;
      acabou = true;
      clearTimeout(prazo);
      reject(err);
    });
    child.once('exit', (codigo, sinal) => {
      if (acabou) return;
      acabou = true;
      clearTimeout(prazo);
      const err = new Error(`o Gemini Cyber saiu antes de ligar (código ${codigo}, sinal ${sinal}).\nerros: ${fimDe(erros)}`);
      err.portaTomada = /EADDRINUSE/.test(erros);
      reject(err);
    });
  });
}

/**
 * Sobe o servidor para o teste `t` e devolve { base, home, port, child }. Ao fim do teste, o processo é encerrado
 * (e esperado) e a pasta de usuário apagada.
 */
async function subirCyber(t, { prefixo = 'gemini-cyber-' } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), prefixo));
  let child = null;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const saiu = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGTERM');
      await saiu;
    }
    fs.rmSync(home, { recursive: true, force: true });
  });
  for (let tentativa = 1; ; tentativa++) {
    const port = await portaLivre();
    try {
      child = await subirUmaVez(home, port);
      return { base: `http://127.0.0.1:${port}`, home, port, child };
    } catch (err) {
      if (!err.portaTomada || tentativa >= TENTATIVAS) throw err;
    }
  }
}

module.exports = { subirCyber, portaLivre };
