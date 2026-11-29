'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const TIMEOUT_MS = 2 * 60 * 1000;

function acharGodot({ env = process.env } = {}) {
  const candidatos = [env.GODOT_BIN, 'godot4', 'godot'].filter(Boolean);
  for (const nome of candidatos) {
    if (path.isAbsolute(nome)) {
      try { fs.accessSync(nome, fs.constants.X_OK); return nome; } catch { continue; }
    }
    for (const dir of String(env.PATH || '').split(path.delimiter).filter((d) => path.isAbsolute(d))) {
      const p = path.join(dir, nome);
      try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch { /* segue */ }
    }
  }
  return null;
}

function validarProjeto(root = process.cwd()) {
  const absoluto = path.resolve(root);
  let real;
  try { real = fs.realpathSync(absoluto); } catch { throw new Error('Pasta do projeto Godot não encontrada.'); }
  if (!fs.statSync(real).isDirectory()) throw new Error('O projeto Godot precisa ser uma pasta.');
  if (real === path.parse(real).root) throw new Error('Não execute o Godot a partir da raiz do sistema.');
  const config = path.join(real, 'project.godot');
  if (!fs.existsSync(config) || !fs.statSync(config).isFile()) {
    throw new Error('Não encontrei project.godot. Selecione a pasta raiz de um projeto Godot.');
  }
  const conteudo = fs.readFileSync(config, 'utf8');
  if (!/^config_version\s*=\s*\d+/m.test(conteudo)) throw new Error('project.godot não contém config_version válida.');
  return { root: real, config, bytes: fs.statSync(config).size };
}

function executar(binario, args, { timeoutMs = TIMEOUT_MS, execFileFn = execFile } = {}) {
  return new Promise((resolve, reject) => {
    execFileFn(binario, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (erro, stdout, stderr) => {
      const saida = [String(stdout || ''), String(stderr || '')].filter(Boolean).join('\n').trim();
      if (erro) reject(new Error('Godot terminou com erro: ' + (saida || erro.message).slice(-1800)));
      else resolve(saida || 'Godot terminou sem mensagens de erro.');
    });
  });
}

function encontrarRunnerDeTestes(root) {
  const candidatos = ['tests/run_tests.gd', 'tests/test_runner.gd', 'test_runner.gd'];
  for (const rel of candidatos) {
    const arquivo = path.join(root, rel);
    try { if (fs.statSync(arquivo).isFile()) return 'res://' + rel.replace(/\\/g, '/'); } catch { /* próximo */ }
  }
  return null;
}

async function executarAcao(acao, root = process.cwd(), { env = process.env, binario, execFileFn = execFile, frames = 300 } = {}) {
  const projeto = validarProjeto(root);
  const engine = binario || acharGodot({ env });
  if (!engine) throw new Error('Godot não encontrado. Instale o Godot 4 ou defina GODOT_BIN com o caminho do executável.');
  if (acao === 'validar') {
    return { projeto, engine, resultado: 'project.godot encontrado e estrutura básica válida.' };
  }
  let args;
  let runner = null;
  if (acao === 'importar') args = ['--headless', '--editor', '--path', projeto.root, '--quit'];
  else if (acao === 'testar') {
    runner = encontrarRunnerDeTestes(projeto.root);
    args = runner
      ? ['--headless', '--path', projeto.root, '--script', runner, '--quit-after', '36000']
      : ['--headless', '--editor', '--path', projeto.root, '--quit'];
  }
  else if (acao === 'executar') {
    const n = Math.max(1, Math.min(36000, Math.floor(Number(frames) || 300)));
    args = ['--headless', '--path', projeto.root, '--quit-after', String(n)];
  } else throw new Error('Ação Godot inválida. Use validar, importar, testar ou executar.');
  const saida = await executar(engine, args, { execFileFn });
  return { projeto, engine, resultado: saida, comando: args, ...(acao === 'testar' ? { runner, modoTeste: runner ? 'runner do projeto' : 'importação e análise de scripts; nenhum runner de testes foi encontrado' } : {}) };
}

module.exports = { TIMEOUT_MS, acharGodot, validarProjeto, encontrarRunnerDeTestes, executar, executarAcao };
