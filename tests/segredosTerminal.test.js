'use strict';
// v0.73.0: a chave da API e as chaves de segurança pedidas no terminal não aparecem na tela enquanto são digitadas (nem
// ficam no histórico do shell, porque não vão no comando). Num pseudo-terminal de verdade (o "script", do util-linux):
//   - "config set-key" sem a chave pede escondido (antes, ele sozinho APAGAVA a chave e dizia "API key salva");
//   - "config set-passphrase" e o desbloqueio (aqui, o do "testar") não mostram a senha;
//   - sem terminal (um pipe), a chave vem da linha.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
const temScript = (() => {
  if (process.platform !== 'linux') return false;
  try { execFileSync('script', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
})();
const pular = temScript ? false : 'sem o "script" (util-linux) para abrir um pseudo-terminal';
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
// eslint-disable-next-line no-control-regex -- tirar as cores e os controles do terminal da tela é o objetivo
const LIMPAR = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\r/g;
const CHAVE = `AIza${'Sy0_-'.repeat(7)}`;

function casa(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-segredos-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(path.join(home, '.gemini-code'));
  return home;
}
const config = (home) => JSON.parse(fs.readFileSync(path.join(home, '.gemini-code', 'config.json'), 'utf8'));
const escreverConfig = (home, cfg) => fs.writeFileSync(path.join(home, '.gemini-code', 'config.json'), JSON.stringify({ configVersion: 99, ...cfg }));

/** Roda o comando num pseudo-terminal, respondendo cada pergunta (regex -> texto) na ordem; devolve a tela e o código. */
async function noTerminal(t, home, args, respostas) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, TERM: 'xterm-256color', COLUMNS: '160', LINES: '40' };
  for (const k of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'NO_COLOR']) delete env[k];
  const comando = [process.execPath, CLI, ...args].map((a) => `'${a}'`).join(' ');
  const p = spawn('script', ['-qfec', comando, '/dev/null'], { cwd: home, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let tela = '';
  let codigo = null;
  p.stdout.on('data', (d) => { tela += String(d).replace(LIMPAR, ''); });
  const saiu = new Promise((r) => p.on('exit', (c) => { codigo = c; r(); }));
  t.after(() => { if (codigo === null) p.kill('SIGKILL'); });
  let desde = 0;
  for (const [pergunta, texto] of respostas) {
    const fim = Date.now() + 20000;
    let m = null;
    while (Date.now() < fim && codigo === null) {
      m = pergunta.exec(tela.slice(desde));
      if (m) break;
      await dormir(30);
    }
    assert.ok(m, `não apareceu ${pergunta}. Tela:\n${tela}`);
    desde += m.index + m[0].length;
    await dormir(80);
    p.stdin.write(`${texto}\r`);
  }
  await Promise.race([saiu, dormir(30000)]);
  assert.notEqual(codigo, null, `não terminou sozinho. Tela:\n${tela}`);
  return { tela, codigo };
}

test('config set-key sem a chave: pedida sem aparecer na tela; vazia não apaga a que já existe; com a chave no comando, a dica', { skip: pular, timeout: 120000 }, async (t) => {
  const home = casa(t);
  escreverConfig(home, {});
  let r = await noTerminal(t, home, ['config', 'set-key'], [[/Cole a chave da API do Gemini \(ela não aparece na tela\): /, CHAVE]]);
  assert.ok(!r.tela.includes(CHAVE), `a chave apareceu na tela:\n${r.tela}`);
  assert.match(r.tela, /API key salva \(ela não aparece mais\)/);
  assert.equal(config(home).apiKey, CHAVE);
  // vazia: nada muda (antes, "set-key" sozinho apagava a chave)
  r = await noTerminal(t, home, ['config', 'set-key'], [[/Cole a chave/, '']]);
  assert.match(r.tela, /Nada mudou: a chave veio vazia/);
  assert.equal(config(home).apiKey, CHAVE);
  // com espaço no meio não é uma chave
  r = await noTerminal(t, home, ['config', 'set-key'], [[/Cole a chave/, 'isso não é chave']]);
  assert.match(r.tela, /não parece uma chave/);
  assert.equal(config(home).apiKey, CHAVE);
  // a chave no comando ainda vale, com a dica do jeito escondido
  const outra = `AIza${'Zz9_-'.repeat(7)}`;
  r = await noTerminal(t, home, ['config', 'set-key', outra], []);
  assert.equal(config(home).apiKey, outra);
  assert.match(r.tela, /da próxima vez, rode só "gemini-code config set-key"/);
});

test('a chave de segurança não aparece na tela: set-passphrase (as duas vezes) e o desbloqueio do testar', { skip: pular, timeout: 120000 }, async (t) => {
  const home = casa(t);
  escreverConfig(home, { apiKey: CHAVE });
  const SENHA = 'senha-secreta-do-teste-42';
  let r = await noTerminal(t, home, ['config', 'set-passphrase'], [[/Defina a chave MESTRA[^\n]*: /, SENHA], [/Confirme a chave mestra: /, SENHA]]);
  assert.ok(!r.tela.includes(SENHA), `a senha apareceu na tela:\n${r.tela}`);
  assert.match(r.tela, /Chave mestra definida/);
  const cfg = config(home);
  assert.equal(cfg.apiKey, '');
  assert.ok(cfg.apiKeyLocked, 'a chave ficou cifrada');
  // o testar pede a senha escondida, desbloqueia e termina sozinho (sem rede aqui: só o aparelho é testado)
  r = await noTerminal(t, home, ['testar', '--sem-gerar'], [[/Chave de segurança: /, SENHA]]);
  assert.ok(!r.tela.includes(SENHA), `a senha apareceu na tela:\n${r.tela}`);
  assert.match(r.tela, /Resumo: /);
  assert.ok(!r.tela.includes(CHAVE), 'nem a chave');
  // a senha errada três vezes: não desbloqueia, e também não aparece
  r = await noTerminal(t, home, ['testar', '--sem-gerar'], [[/Chave de segurança: /, 'errada-1'], [/Chave de segurança: /, 'errada-2'], [/Chave de segurança: /, 'errada-3']]);
  assert.match(r.tela, /Não foi possível desbloquear/);
  assert.ok(!/errada-\d/.test(r.tela), `uma senha errada apareceu na tela:\n${r.tela}`);
});

test('sem terminal (um pipe): config set-key lê a chave da linha', async (t) => {
  const home = casa(t);
  escreverConfig(home, {});
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const k of ['GEMINI_API_KEY', 'GOOGLE_API_KEY']) delete env[k];
  const saida = execFileSync(process.execPath, [CLI, 'config', 'set-key'], { input: `${CHAVE}\n`, env, cwd: home, encoding: 'utf8', timeout: 30000 });
  assert.match(saida, /API key salva/);
  assert.ok(!saida.includes(CHAVE));
  assert.equal(config(home).apiKey, CHAVE);
});
