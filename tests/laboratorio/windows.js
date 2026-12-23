'use strict';
// Laboratório temporário (sai no próximo commit): os botões do Chrome pela acessibilidade, e um cabo de som virtual.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pc = require('../../src/computador');

const c = pc.preparado();
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const cronometro = async (nome, f) => { const antes = Date.now(); let r; try { r = await f(); } catch (e) { r = `ERRO ${e.message}`; } console.log(`LAB ${nome} (${Date.now() - antes} ms): ${(typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 2500)}`); return r; };
(async () => {
  const html = path.join(os.tmpdir(), 'formulario.html');
  fs.writeFileSync(html, '<!doctype html><meta charset=utf-8><title>Formulário de teste</title><h1>Olá</h1><label>Nome <input id=n></label><label>Senha <input type=password value=segredo></label><button>Enviar</button><a href="#x">Um link</a>');
  const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find((x) => fs.existsSync(x));
  spawn(chrome, [`--user-data-dir=${path.join(os.tmpdir(), 'perfil')}`, '--no-first-run', '--no-default-browser-check', `file:///${html.replace(/\\/g, '/')}`], { stdio: 'ignore', detached: true }).unref();
  let j = null;
  for (let i = 0; i < 60 && !j; i++) { await espera(500); j = (await c.fazer('janelas')).find((x) => /Formulário de teste/.test(x.titulo)); }
  console.log('LAB Chrome', JSON.stringify(j));
  if (j) {
    await c.fazer('focar', j.id).catch((e) => console.log('LAB focar', e.message)); await espera(1500);
    const ver = async () => { const r = await c.fazer('elementos', j, 250); return `${r.itens.length} itens; da página: ${JSON.stringify(r.itens.filter((i) => /Nome|Senha|Enviar|link|Olá/.test(i.nome + i.valor)))}`; };
    await cronometro('Chrome 1', ver); await espera(1500); await cronometro('Chrome 2', ver); await espera(3000); await cronometro('Chrome 3', ver);
  }
  const r = spawnSync('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'windows.ps1')], { encoding: 'utf8', timeout: 300000 });
  console.log(r.stdout, r.stderr);
  process.exit(0);
})().catch((e) => { console.log('LAB erro', e.stack); process.exit(0); });
