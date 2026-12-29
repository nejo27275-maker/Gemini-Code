'use strict';
// v0.64.0: o serviço de rotinas do jeito que um celular precisa — um só por vez (a trava; dois rodavam cada rotina duas
// vezes), a trava velha (o processo morreu ou o pid é de outro programa), parar, ligar em segundo plano, o Termux
// acordado (termux-wake-lock) e o script do Termux:Boot (só nosso, nunca por um link). E o serviço de verdade: dois
// ao mesmo tempo, Ctrl+C, "routines parar" e o token que não vai para o log.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-servico-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const sr = require('../src/servicoRotinas');
const config = require('../src/config');

const BIN = path.join(__dirname, '..', 'bin', 'gemini-code.js');
const temProc = fs.existsSync('/proc/self/cmdline');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

/** Um processo que parece (ou não) um serviço de rotinas: a linha de comando é o que conta. */
function processo(argsExtras) {
  const p = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', ...argsExtras], { stdio: 'ignore' });
  return p;
}
const morrer = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode) { r(); return; } p.once('exit', r); p.kill('SIGKILL'); });
const esperar = async (cond, ms = 15000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 100)); }
  return false;
};

test('a trava: um serviço só; a trava velha (processo morto ou pid de outro programa) é trocada; liberar só a nossa', { skip: !temProc && 'sem /proc' }, async (t) => {
  const arq = config.SERVICO_ROTINAS_PATH;
  assert.ok(require('../src/tools/protectedPaths').isProtected(arq), 'o modelo não grava a trava');
  assert.equal(sr.estado().rodando, false);
  // um "serviço" vivo (a linha de comando de um serviço) segura a trava
  const outro = processo(['/x/bin/gemini-code.js', 'routines', 'service']);
  t.after(() => morrer(outro));
  await esperar(() => sr.ehServico(outro.pid));
  const liberarOutro = sr.travar({ pid: outro.pid, porta: 8787 });
  assert.equal(sr.estado().rodando, true);
  assert.equal(sr.estado().pid, outro.pid);
  conferirModo(arq, 0o600);
  assert.throws(() => sr.travar({ porta: 1 }), (e) => e.code === 'JA_RODANDO' && /já está rodando \(pid \d+/.test(e.message));
  // ele morreu (à força: a trava ficou): a próxima vez troca a trava velha
  await morrer(outro);
  assert.equal(sr.estado().rodando, false);
  const liberar = sr.travar({ porta: 9 });
  assert.equal(JSON.parse(fs.readFileSync(arq, 'utf8')).pid, process.pid, 'a trava velha virou a deste processo');
  assert.equal(JSON.parse(fs.readFileSync(arq, 'utf8')).porta, 9);
  assert.equal(sr.aindaDono(), true);
  liberarOutro(); // a trava não é mais dele: não apaga
  assert.ok(fs.existsSync(arq));
  liberar();
  assert.equal(fs.existsSync(arq), false);
  // um pid de outro programa (o pid do serviço foi reusado): não conta como serviço
  const comum = processo([]);
  t.after(() => morrer(comum));
  fs.writeFileSync(arq, JSON.stringify({ pid: comum.pid, desde: new Date().toISOString(), porta: 1 }));
  await esperar(() => sr.pidVivo(comum.pid));
  assert.equal(sr.ehServico(comum.pid), false);
  assert.equal(sr.estado().rodando, false);
  sr.travar({ porta: 2 })();
  // lixo no lugar da trava, ou um link: não é trava
  fs.writeFileSync(arq, 'isso não é json');
  assert.equal(sr.estado().rodando, false);
  fs.rmSync(arq, { force: true });
});

test('a linha de comando de um serviço: o bin pelo caminho ou pelo nome, "routines service|servico|worker"', () => {
  const vivo = process.pid; // um pid vivo; a linha de comando vem do teste
  const como = (argv) => sr.ehServico(vivo, { plataforma: 'linux', lerCmdline: () => `${argv.join('\0')}\0` });
  assert.equal(como(['node', '/data/data/com.termux/files/usr/bin/gemini-code', 'routines', 'service']), true);
  assert.equal(como(['node', '/home/x/gemini-code/bin/gemini-code.js', 'routines', 'servico', '--port', '0']), true);
  assert.equal(como(['node', 'C:\\x\\gemini-code.js', 'routines', 'worker']), true);
  assert.equal(como(['node', '/x/gemini-code.js', 'routines', 'list']), false);
  assert.equal(como(['node', '/x/gemini-code.js', 'site']), false);
  assert.equal(como(['node', '/x/outro-gemini-code-falso.js', 'routines', 'service']), false);
  assert.equal(como(['bash', '-c', 'gemini-code routines service']), false, 'o texto dentro de outro comando não conta');
  assert.equal(sr.ehServico(999999999), false);
});

test('parar manda SIGTERM ao serviço; ligar em segundo plano usa o comando fixo e não liga um segundo', { skip: !temProc && 'sem /proc' }, async (t) => {
  assert.deepEqual(sr.parar(), { parado: false });
  const falso = processo(['/x/gemini-code.js', 'routines', 'service']);
  t.after(() => morrer(falso));
  await esperar(() => sr.ehServico(falso.pid));
  const liberar = sr.travar({ pid: falso.pid });
  t.after(liberar);
  const sinais = [];
  assert.deepEqual(sr.parar({ matar: (pid, sinal) => sinais.push([pid, sinal]) }), { parado: true, pid: falso.pid });
  assert.deepEqual(sinais, [[falso.pid, 'SIGTERM']]);
  // já rodando: não liga outro
  const chamados = [];
  const spawnFalso = (...a) => { chamados.push(a); return { pid: 4242, unref() {} }; };
  assert.equal(sr.ligarEmSegundoPlano({ spawn: spawnFalso }).ja, true);
  assert.equal(chamados.length, 0);
  await morrer(falso);
  const r = sr.ligarEmSegundoPlano({ spawn: spawnFalso, bin: '/x/bin/gemini-code.js' });
  assert.deepEqual(r, { ja: false, iniciado: true, pid: 4242 });
  assert.deepEqual(chamados[0][1], ['/x/bin/gemini-code.js', 'routines', 'service'], 'o comando é fixo');
  assert.equal(chamados[0][0], process.execPath);
  assert.equal(chamados[0][2].detached, true);
  assert.equal(chamados[0][2].stdio, 'ignore', 'a saída não vai para lugar nenhum (nada de token num log)');
});

test('o Termux acordado: termux-wake-lock ao ligar, termux-wake-unlock ao parar (uma vez); fora do Termux, nada', async () => {
  const feitos = [];
  const rodar = async (nome) => { feitos.push(nome); return { ok: true, saida: '' }; };
  const fora = await sr.acordar({ rodar, noTermux: false });
  assert.equal(fora.acordado, false);
  assert.deepEqual(feitos, []);
  const a = await sr.acordar({ rodar, achar: () => '/data/data/com.termux/files/usr/bin/termux-wake-unlock', rodarSync: (p) => feitos.push(`sync:${p}`), noTermux: true });
  assert.equal(a.acordado, true);
  await a.soltar();
  await a.soltar();
  a.soltarSync();
  assert.deepEqual(feitos, ['termux-wake-lock', 'termux-wake-unlock'], 'solta uma vez só');
  // na saída sem passar pelo soltar: o síncrono (o "exit" só roda código síncrono)
  feitos.length = 0;
  const b = await sr.acordar({ rodar, achar: () => '/usr/bin/termux-wake-unlock', rodarSync: (p) => feitos.push(`sync:${p}`), noTermux: true });
  b.soltarSync();
  b.soltarSync();
  assert.deepEqual(feitos, ['termux-wake-lock', 'sync:/usr/bin/termux-wake-unlock']);
  // o comando não existe (ou está numa pasta do modelo): segue sem
  const c = await sr.acordar({ rodar: async () => ({ ok: false, motivo: 'sem-comando' }), noTermux: true });
  assert.deepEqual([c.acordado, c.motivo], [false, 'sem-comando']);
});

test('Termux:Boot: o script nosso (0700, com a marca), nunca por cima de um alheio nem por um link; remover só o nosso', { skip: process.platform === 'win32' }, () => {
  const casa = fs.mkdtempSync(path.join(HOME, 'casa-'));
  const r = sr.instalarBoot({ home: casa, prefix: '/data/data/com.termux/files/usr' });
  assert.equal(r.criado, true);
  const texto = fs.readFileSync(r.arq, 'utf8');
  assert.match(texto, /^#!\/data\/data\/com\.termux\/files\/usr\/bin\/sh\n# criado por "gemini-code routines boot"/);
  assert.match(texto, /\ntermux-wake-lock\ncd "\$HOME" \|\| exit 1\nexec gemini-code routines service >\/dev\/null 2>&1\n$/);
  conferirModo(r.arq, 0o700);
  assert.equal(sr.bootInstalado({ home: casa }), true);
  assert.equal(sr.instalarBoot({ home: casa }).atualizado, true);
  // um script alheio com o mesmo nome fica
  fs.writeFileSync(r.arq, '#!/bin/sh\necho meu\n');
  assert.equal(sr.instalarBoot({ home: casa }).alheio, true);
  assert.equal(sr.removerBoot({ home: casa }).alheio, true);
  assert.equal(fs.readFileSync(r.arq, 'utf8'), '#!/bin/sh\necho meu\n');
  fs.rmSync(r.arq);
  assert.equal(sr.removerBoot({ home: casa }).naoHavia, true);
  sr.instalarBoot({ home: casa });
  assert.equal(sr.removerBoot({ home: casa }).removido, true);
  assert.equal(sr.bootInstalado({ home: casa }), false);
  // ~/.termux/boot como link: recusa (a escrita iria para outro lugar)
  const casa2 = fs.mkdtempSync(path.join(HOME, 'casa2-'));
  fs.mkdirSync(path.join(casa2, '.termux'));
  fs.symlinkSync(fs.mkdtempSync(path.join(HOME, 'outro-')), path.join(casa2, '.termux', 'boot'));
  assert.throws(() => sr.instalarBoot({ home: casa2 }), /link/);
});

test('o serviço de verdade: o segundo não liga; "routines parar" e Ctrl+C soltam a trava; o token não vai para o log', { skip: !temProc && 'sem /proc', timeout: 90000 }, async (t) => {
  const casa = fs.mkdtempSync(path.join(HOME, 'real-'));
  fs.mkdirSync(path.join(casa, '.gemini-code'));
  const env = { ...process.env, HOME: casa, USERPROFILE: casa, NO_COLOR: '1', PREFIX: '' };
  const trava = path.join(casa, '.gemini-code', 'rotinas-servico.json');
  const ligar = () => {
    const p = spawn(process.execPath, [BIN, 'routines', 'service', '--port', '0'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    p.saida = '';
    p.stdout.on('data', (d) => { p.saida += d; });
    p.stderr.on('data', (d) => { p.saida += d; });
    return p;
  };
  const um = ligar();
  t.after(() => morrer(um));
  assert.ok(await esperar(() => fs.existsSync(trava) && /API disponível/.test(um.saida) && /token: criado e guardado/.test(um.saida)), um.saida);
  assert.equal(JSON.parse(fs.readFileSync(trava, 'utf8')).pid, um.pid);
  assert.doesNotMatch(um.saida, /token: [0-9a-f]{20,}/i, 'sem terminal, o token novo não aparece');
  assert.match(um.saida, /token: criado e guardado/);
  // o segundo: recusa e sai sozinho
  const dois = spawnSync(process.execPath, [BIN, 'routines', 'service', '--port', '0'], { env, encoding: 'utf8', timeout: 30000 });
  assert.equal(dois.status, 0);
  assert.match(dois.stdout, /já está rodando \(pid \d+.*não ligo outro/);
  // o status mostra
  const st = JSON.parse(spawnSync(process.execPath, [BIN, 'routines', 'status'], { env, encoding: 'utf8', timeout: 30000 }).stdout);
  assert.match(st.scheduler, new RegExp(`^running \\(pid ${um.pid},`));
  // parar: sai e solta a trava
  assert.match(spawnSync(process.execPath, [BIN, 'routines', 'parar'], { env, encoding: 'utf8', timeout: 30000 }).stdout, /Pedi para o serviço de rotinas parar/);
  assert.ok(await esperar(() => um.exitCode !== null), 'saiu');
  assert.equal(fs.existsSync(trava), false, 'a trava saiu junto');
  // Ctrl+C também
  const tres = ligar();
  t.after(() => morrer(tres));
  assert.ok(await esperar(() => fs.existsSync(trava)));
  tres.kill('SIGINT');
  assert.ok(await esperar(() => tres.exitCode !== null));
  assert.equal(fs.existsSync(trava), false);
  // morto à força: a trava fica, mas o próximo assume
  const quatro = ligar();
  assert.ok(await esperar(() => fs.existsSync(trava)));
  await morrer(quatro);
  assert.ok(fs.existsSync(trava));
  const cinco = ligar();
  t.after(() => morrer(cinco));
  assert.ok(await esperar(() => { try { return JSON.parse(fs.readFileSync(trava, 'utf8')).pid === cinco.pid; } catch { return false; } }), cinco.saida);
  cinco.kill('SIGTERM');
  assert.ok(await esperar(() => cinco.exitCode !== null));
  assert.equal(fs.existsSync(trava), false);
  assert.match(spawnSync(process.execPath, [BIN, 'routines', 'parar'], { env, encoding: 'utf8', timeout: 30000 }).stdout, /não está rodando/);
});

test('em segundo plano de verdade: ligar, reiniciar, ligar junto com o computador e tirar', { skip: !temProc && 'sem /proc', timeout: 90000 }, async (t) => {
  const casa = fs.mkdtempSync(path.join(HOME, 'fundo-'));
  fs.mkdirSync(path.join(casa, '.gemini-code'));
  const env = { ...process.env, HOME: casa, USERPROFILE: casa, NO_COLOR: '1', PREFIX: '', ROUTINE_API_PORT: '0', XDG_CURRENT_DESKTOP: 'GNOME', XDG_CONFIG_HOME: '' };
  const trava = path.join(casa, '.gemini-code', 'rotinas-servico.json');
  const pid = () => { try { return JSON.parse(fs.readFileSync(trava, 'utf8')).pid; } catch { return 0; } };
  const rodar = (args, input = '') => {
    const r = spawnSync(process.execPath, [BIN, 'routines', ...args], { env, encoding: 'utf8', timeout: 40000, input, cwd: casa });
    assert.equal(r.status, 0, `${args.join(' ')}\n${r.stdout}\n${r.stderr}`);
    return r.stdout;
  };
  t.after(() => { if (pid()) { try { process.kill(pid(), 'SIGKILL'); } catch { /* já saiu */ } } });
  assert.match(rodar(['ligar']), /ligado, em segundo plano[^]*junto com o computador: gemini-code routines boot/);
  const um = pid();
  assert.ok(sr.pidVivo(um), 'continua depois do comando');
  assert.match(rodar(['ligar']), /já está ligado/);
  assert.equal(pid(), um);
  rodar(['reiniciar']);
  assert.ok(pid() && pid() !== um, 'outro processo (depois de atualizar, a versão nova)');
  assert.ok(await esperar(() => !sr.pidVivo(um)), 'o de antes saiu');
  // junto com o computador: só com o "sim"
  const arq = path.join(casa, '.config', 'autostart', 'gemini-code-rotinas.desktop');
  assert.match(rodar(['boot'], 'n\n'), /Nada mudou/);
  assert.equal(fs.existsSync(arq), false);
  rodar(['parar']);
  assert.ok(await esperar(() => !pid()));
  assert.match(rodar(['boot'], 's\n'), /Pronto \(.*gemini-code-rotinas\.desktop\): ele liga junto com o computador, e já está ligado agora/);
  assert.equal(JSON.parse(rodar(['status'])).boot, true);
  assert.ok(pid());
  assert.match(rodar(['boot', 'remover']), /não liga mais sozinho\.\nEle segue ligado agora/);
  assert.deepEqual([fs.existsSync(arq), JSON.parse(rodar(['status'])).boot], [false, false]);
  rodar(['parar']);
  assert.ok(await esperar(() => !pid()));
  assert.match(rodar(['boot', 'remover']), /já não liga junto/);
});

test('o serviço aberto pelo sistema: na pasta da pessoa, com os programas do terminal dela', { skip: !temProc && 'sem /proc', timeout: 60000 }, async (t) => {
  const casa = fs.mkdtempSync(path.join(HOME, 'sistema-'));
  const programas = fs.mkdtempSync(path.join(HOME, 'programas-'));
  fs.mkdirSync(path.join(casa, '.gemini-code', 'app'), { recursive: true });
  fs.writeFileSync(path.join(casa, '.gemini-code', 'app', 'app.json'), JSON.stringify({ path: `${programas}:/nao/existe`, pasta: '' }));
  const p = spawn(process.execPath, [BIN, 'routines', 'service', '--ao-ligar', '--port', '0'], { cwd: '/', env: { HOME: casa, PATH: '/usr/bin:/bin' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let saida = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { saida += d; });
  t.after(() => morrer(p));
  assert.ok(await esperar(() => /API disponível/.test(saida)), saida);
  assert.equal(fs.readlinkSync(`/proc/${p.pid}/cwd`), fs.realpathSync(casa));
  assert.equal(sr.ehServico(p.pid), true, 'reconhecido, com a opção a mais');
  // os programas: uma rotina http não os usa, mas um agente sim; aqui, o ambiente que o processo montou
  const { ambiente } = require('../src/pc/app');
  assert.equal(ambiente({ env: { PATH: '/usr/bin:/bin' }, lido: `${programas}:/nao/existe` }).PATH, `${programas}:/usr/bin:/bin`);
});
