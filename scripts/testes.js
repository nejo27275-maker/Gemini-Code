#!/usr/bin/env node
'use strict';

// v0.93.0: "npm test" roda a suíte com uma pasta temporária SÓ desta rodada (TMPDIR, TMP e TEMP), apagada no fim,
// mesmo com Ctrl+C ou com o CI cancelando. Os testes criam milhares de pastas no os.tmpdir(); as que um teste esquecia
// de apagar, e as de uma rodada interrompida, ficavam para trás e, rodada após rodada, enchiam o /tmp de um ambiente
// pequeno (o "falta de espaço no /tmp" que outro ambiente via; neste contêiner já eram 1,7 GB). Assim nada sobra e
// uma rodada não enxerga o lixo de outra.
//
// v0.107.0: a suíte também roda num Windows e num Mac de verdade (.github/workflows/computador.yml). O que só existe no
// Linux está em tests/soNoLinux.json, teste por teste e com o motivo; aqui ele é tirado da rodada e dito na saída.
//
// Uso: node scripts/testes.js [opções do node --test] [arquivos]. Sem arquivos, roda tests/*.test.js (o próprio
// node --test expande o padrão, também no Windows).
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const raiz = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
// um arquivo ou um padrão (e não o valor de uma opção, como o de "--test-name-pattern x")
const ehArquivo = (a) => !a.startsWith('-') && (/\.[cm]?js$/.test(a) || a.includes('*'));
const arquivos = args.some(ehArquivo) ? [] : ['tests/*.test.js'];

/** Os testes que não valem neste sistema (tests/soNoLinux.json), como opções do node --test. */
function tirarDaRodada(plataforma = process.platform) {
  const lista = JSON.parse(fs.readFileSync(path.join(raiz, 'tests', 'soNoLinux.json'), 'utf8')).filter((t) => t.fora.includes(plataforma));
  for (const t of lista) process.stderr.write(`Não vale neste sistema: "${t.teste}" (${t.motivo})\n`);
  return lista.map((t) => `--test-skip-pattern=/^${t.teste.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$/`);
}

const temporaria = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-testes-'));
let limpa = false;
function limpar() {
  if (limpa) return;
  limpa = true;
  try { fs.rmSync(temporaria, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch (e) {
    process.stderr.write(`Aviso: não consegui apagar a pasta temporária dos testes (${temporaria}): ${e.code || e.message}\n`);
  }
}

const filho = spawn(process.execPath, ['--test', ...tirarDaRodada(), ...args, ...arquivos], {
  cwd: raiz,
  stdio: 'inherit',
  env: { ...process.env, TMPDIR: temporaria, TMP: temporaria, TEMP: temporaria },
});

// Ctrl+C chega ao grupo inteiro (o node --test também recebe); o SIGTERM do CI, só a este: repassa. Em ambos, este
// processo espera o filho sair para apagar a pasta.
const sinais = ['SIGINT', 'SIGTERM', 'SIGHUP'];
for (const s of sinais) {
  process.on(s, () => { try { filho.kill(s === 'SIGINT' ? 'SIGINT' : 'SIGTERM'); } catch { /* já saiu */ } });
}
filho.on('error', (e) => {
  process.stderr.write(`Não consegui rodar o node --test: ${e.message}\n`);
  limpar();
  process.exit(1);
});
filho.on('exit', (codigo, sinal) => {
  limpar();
  if (sinal) {
    for (const s of sinais) process.removeAllListeners(s);
    process.kill(process.pid, sinal);
    return;
  }
  process.exit(codigo === null ? 1 : codigo);
});
