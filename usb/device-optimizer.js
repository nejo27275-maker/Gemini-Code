#!/usr/bin/env node
'use strict';

// Read-only diagnostics and safe optimization guidance for the host device.
// This tool never changes OS settings, kills processes, deletes files, or alters swap.

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

function inspect(targetPath = process.cwd()) {
  const total = os.totalmem();
  const free = os.freemem();
  const cpus = os.cpus();
  const report = {
    mode: 'read-only',
    platform: os.platform(),
    release: os.release(),
    architecture: os.arch(),
    cpuCores: cpus.length,
    cpuModel: cpus[0]?.model || 'unknown',
    memory: {
      totalBytes: total,
      availableBytes: free,
      usedBytes: Math.max(0, total - free),
      availablePercent: total ? Math.round((free / total) * 100) : null
    },
    storage: { path: path.resolve(targetPath), totalBytes: null, availableBytes: null },
    recommendations: []
  };

  try {
    if (typeof fs.statfsSync === 'function') {
      const disk = fs.statfsSync(targetPath);
      report.storage.totalBytes = Number(disk.blocks) * Number(disk.bsize);
      report.storage.availableBytes = Number(disk.bavail) * Number(disk.bsize);
    } else {
      report.storage.note = 'Filesystem capacity is unavailable in this Node.js runtime.';
    }
  } catch (error) {
    report.storage.note = 'Could not inspect the selected path: ' + error.message;
  }

  if (report.memory.availablePercent !== null && report.memory.availablePercent < 15) {
    report.recommendations.push('Pouca RAM disponível: feche aplicativos que você reconhece e não está usando; salve seu trabalho antes.');
  } else {
    report.recommendations.push('RAM disponível em nível razoável no momento da leitura.');
  }
  if (report.storage.availableBytes !== null && report.storage.availableBytes < 2 * 1024 ** 3) {
    report.recommendations.push('Pouco espaço livre: revise arquivos pessoais e backups antes de remover qualquer coisa.');
  } else if (report.storage.availableBytes !== null) {
    report.recommendations.push('Há espaço livre detectável no destino selecionado.');
  }
  report.recommendations.push('Desative apenas aplicativos de inicialização que você reconhece e não precisa; mantenha proteção e atualizações de segurança.');
  report.recommendations.push('Use modelos de IA compatíveis com a RAM real do dispositivo. Armazenamento USB não aumenta RAM física.');
  report.recommendations.push('Este diagnóstico não aplica alterações. Faça backups antes de qualquer manutenção.');

  return report;
}

function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const target = args.find((arg) => !arg.startsWith('--')) || process.cwd();
  const report = inspect(target);
  if (json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    return;
  }
  console.log('=== GEMINI-CODE DEVICE CHECK (SOMENTE LEITURA) ===');
  console.log('Sistema: ' + report.platform + ' ' + report.release + ' (' + report.architecture + ')');
  console.log('CPU: ' + report.cpuModel + ' | Núcleos lógicos: ' + report.cpuCores);
  console.log('RAM total: ' + (report.memory.totalBytes / 1024 ** 3).toFixed(2) + ' GiB');
  console.log('RAM disponível: ' + (report.memory.availableBytes / 1024 ** 3).toFixed(2) + ' GiB');
  console.log('Destino: ' + report.storage.path);
  if (report.storage.availableBytes !== null) {
    console.log('Armazenamento livre: ' + (report.storage.availableBytes / 1024 ** 3).toFixed(2) + ' GiB');
  } else {
    console.log('Armazenamento: ' + report.storage.note);
  }
  console.log('\nRecomendações:');
  for (const item of report.recommendations) console.log('- ' + item);
  console.log('\nNenhuma configuração foi modificada.');
}

if (require.main === module) main();
module.exports = { inspect };
