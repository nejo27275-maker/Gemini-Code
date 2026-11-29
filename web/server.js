#!/usr/bin/env node
'use strict';

// Ponto de entrada compatível da interface web local.
// Toda a implementação HTTP fica em src/webServer.js e é coberta por tests/webServer.test.js.
const { startWebServer } = require('../src/webServer');

let app = null;
let pendingSignal = null;
let closing = false;

async function stop(signal) {
  if (!app) {
    pendingSignal = signal;
    return;
  }
  if (closing) return;
  closing = true;
  try {
    await app.close();
  } catch (error) {
    console.error('[web] erro ao encerrar após ' + signal + ': ' + String(error && error.message || error));
    process.exitCode = 1;
  }
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => { void stop(signal); });
}

startWebServer()
  .then((running) => {
    app = running;
    if (pendingSignal) return stop(pendingSignal);
    return undefined;
  })
  .catch((error) => {
    console.error('[web] não foi possível iniciar: ' + String(error && error.message || error));
    process.exitCode = 1;
  });
