'use strict';
// Laboratório temporário (sai no próximo commit).
const { spawn, spawnSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const pc = require('../../src/computador');

const c = pc.preparado();
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
(async () => {
  const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'fixtures', 'janela', 'windows.ps1'), path.join(os.tmpdir(), 'lab.txt')], { stdio: 'ignore' });
  let j = null;
  for (let i = 0; i < 60 && !j; i++) { await espera(500); j = (await c.fazer('janelas')).find((x) => /Cadastro do teste/.test(x.titulo)); }
  console.log('LAB janela', JSON.stringify(j));
  console.log('LAB elementos de agora', JSON.stringify(await c.fazer('elementos', j, 100)).slice(0, 1500));
  const r = spawnSync('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'windows.ps1')], { encoding: 'utf8', timeout: 180000 });
  console.log(r.stdout, r.stderr);
  p.kill();
  process.exit(0);
})().catch((e) => { console.log('LAB erro', e.stack); process.exit(0); });
