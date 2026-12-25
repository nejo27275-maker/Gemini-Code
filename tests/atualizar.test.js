'use strict';
// v0.54.0: "gemini-code atualizar" (src/atualizar.js) com repositórios git DE VERDADE: um "GitHub" numa pasta
// temporária e um clone raso de um ramo só (git clone --depth 1 -b), como o do Termux. E o diagnóstico de mídia
// (src/diagnosticoMidia.js): o ffmpeg/ImageMagick instalado que não abre e o pacote do Termux:API sem o app.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-atualizar-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const at = require('../src/atualizar');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const temGit = spawnSync('git', ['--version']).status === 0;
const pular = temGit ? false : 'sem git';
const AMBIENTE = { ...process.env, GIT_AUTHOR_NAME: 'Teste', GIT_AUTHOR_EMAIL: 'teste@exemplo.invalid', GIT_COMMITTER_NAME: 'Teste', GIT_COMMITTER_EMAIL: 'teste@exemplo.invalid', GIT_TERMINAL_PROMPT: '0' };
const git = (cwd, ...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd, env: AMBIENTE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const RAMO = 'claude/ramo-de-teste';
const CHANGELOG = (versoes) => versoes.map((v) => `## ${v} — novidade da ${v}\n\ntexto\n`).join('\n');

/** Um "GitHub" (repositório nu), uma pasta de quem publica e a instalação (clone raso de um ramo só). */
function montar({ versao = '1.0.0' } = {}) {
  const base = fs.mkdtempSync(path.join(HOME, 'caso-'));
  const remoto = path.join(base, 'github.git');
  const autor = path.join(base, 'autor');
  fs.mkdirSync(remoto);
  git(remoto, 'init', '--quiet', '--bare');
  fs.mkdirSync(autor);
  git(autor, 'init', '--quiet');
  git(autor, 'checkout', '--quiet', '-b', RAMO);
  git(autor, 'remote', 'add', 'origin', `file://${remoto}`);
  const publicar = (v, { mensagem = `v${v}`, extra = {}, forcar = false } = {}) => {
    fs.writeFileSync(path.join(autor, 'package.json'), JSON.stringify({ name: 'gemini-code', version: v, dependencies: extra.dependencies || {} }, null, 2));
    fs.writeFileSync(path.join(autor, 'CHANGELOG.md'), CHANGELOG(extra.versoes || [v]));
    fs.writeFileSync(path.join(autor, 'programa.js'), extra.programa || `// versão ${v}\n`);
    git(autor, 'add', '-A');
    git(autor, 'commit', '--quiet', '-m', mensagem);
    git(autor, 'push', '--quiet', ...(forcar ? ['--force'] : []), 'origin', `HEAD:refs/heads/${RAMO}`);
  };
  publicar(versao);
  const instalacao = path.join(base, 'gemini-code-novo');
  git(base, 'clone', '--quiet', '--depth', '1', '-b', RAMO, `file://${remoto}`, instalacao);
  return { base, remoto, autor, instalacao, publicar };
}
const versaoEm = (pasta) => JSON.parse(fs.readFileSync(path.join(pasta, 'package.json'), 'utf8')).version;

test('atualizar: já na versão mais nova não muda nada; uma versão nova avança e mostra o que mudou', { skip: pular }, async () => {
  const c = montar();
  let r = await at.atualizar({ raiz: c.instalacao });
  assert.deepEqual({ ok: r.ok, mudou: r.mudou, antes: r.antes, depois: r.depois, ramo: r.ramo }, { ok: true, mudou: false, antes: '1.0.0', depois: '1.0.0', ramo: RAMO });
  assert.match(at.linhasDoResultado(r)[0].texto, /já está na versão mais nova \(v1\.0\.0/);

  c.publicar('1.0.1', { extra: { versoes: ['1.0.1', '1.0.0'] } });
  c.publicar('1.1.0', { extra: { versoes: ['1.1.0', '1.0.1', '1.0.0'] } });
  // um hook plantado na instalação não roda (o git do atualizar ignora os hooks)
  const marca = path.join(c.base, 'hook-rodou');
  fs.mkdirSync(path.join(c.instalacao, '.git', 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(c.instalacao, '.git', 'hooks', 'post-merge'), `#!/bin/sh\ntouch "${marca}"\n`, { mode: 0o755 });
  r = await at.atualizar({ raiz: c.instalacao });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual({ mudou: r.mudou, antes: r.antes, depois: r.depois }, { mudou: true, antes: '1.0.0', depois: '1.1.0' });
  assert.equal(versaoEm(c.instalacao), '1.1.0');
  assert.deepEqual(r.novidades, [{ versao: '1.1.0', titulo: 'novidade da 1.1.0' }, { versao: '1.0.1', titulo: 'novidade da 1.0.1' }], 'só o que é mais novo que a versão de antes');
  assert.equal(fs.existsSync(marca), false, 'o hook post-merge não rodou');
  const texto = at.linhasDoResultado(r).map((l) => l.texto).join('\n');
  assert.match(texto, /Atualizado: v1\.0\.0 → v1\.1\.0/);
  assert.match(texto, /1\.1\.0 — novidade da 1\.1\.0/);
  assert.match(texto, /feche \(Ctrl\+C\) e abra de novo/);
  // de novo: nada a fazer
  assert.equal((await at.atualizar({ raiz: c.instalacao })).mudou, false);
});

test('atualizar: arquivo do gemini-code mexido à mão não é descartado; a pasta à frente do GitHub não vira "atualizado"', { skip: pular }, async () => {
  const c = montar();
  fs.writeFileSync(path.join(c.instalacao, 'programa.js'), '// mexi aqui\n');
  c.publicar('1.0.1', { extra: { versoes: ['1.0.1', '1.0.0'], programa: '// versão nova do programa\n' } });
  const r = await at.atualizar({ raiz: c.instalacao });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'mudancas-locais');
  assert.match(r.texto, /alterados à mão/);
  assert.match(r.texto, /Nada foi alterado/);
  assert.equal(fs.readFileSync(path.join(c.instalacao, 'programa.js'), 'utf8'), '// mexi aqui\n', 'a mudança da pessoa continua lá');
  assert.equal(versaoEm(c.instalacao), '1.0.0');

  // a pasta À FRENTE do GitHub (um commit só daqui): o merge não muda nada, e o resultado não mente
  const d = montar();
  fs.writeFileSync(path.join(d.instalacao, 'so-meu.txt'), 'x');
  git(d.instalacao, 'add', '-A');
  git(d.instalacao, 'commit', '--quiet', '-m', 'só meu');
  const r2 = await at.atualizar({ raiz: d.instalacao });
  assert.deepEqual({ ok: r2.ok, mudou: r2.mudou }, { ok: true, mudou: false });
});

test('atualizar: o ramo refeito no GitHub pede --forcar, e --forcar só descarta depois do "sim"', { skip: pular }, async () => {
  const c = montar();
  // o ramo é refeito do zero (outra história) e publicado por cima
  fs.rmSync(path.join(c.autor, '.git'), { recursive: true, force: true });
  git(c.autor, 'init', '--quiet');
  git(c.autor, 'checkout', '--quiet', '-b', RAMO);
  git(c.autor, 'remote', 'add', 'origin', `file://${c.remoto}`);
  c.publicar('2.0.0', { extra: { versoes: ['2.0.0'] }, forcar: true });
  let r = await at.atualizar({ raiz: c.instalacao });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'divergiu');
  assert.match(r.texto, /gemini-code atualizar --forcar/);
  assert.equal(versaoEm(c.instalacao), '1.0.0');
  // --forcar com "não": nada muda
  const perguntas = [];
  r = await at.atualizar({ raiz: c.instalacao, forcar: true, confirmar: async (p) => { perguntas.push(p); return false; } });
  assert.equal(r.motivo, 'cancelado');
  assert.equal(perguntas.length, 1);
  assert.match(perguntas[0], /descarta mudanças feitas à mão/);
  assert.equal(versaoEm(c.instalacao), '1.0.0');
  // --forcar com "sim": fica igual ao GitHub
  r = await at.atualizar({ raiz: c.instalacao, forcar: true, confirmar: async () => true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual({ mudou: r.mudou, depois: r.depois }, { mudou: true, depois: '2.0.0' });
  assert.equal(versaoEm(c.instalacao), '2.0.0');
});

test('atualizar --ramo: passa para outro ramo (clone de um ramo só); o ramo que sumiu do GitHub aponta para a principal', { skip: pular }, async () => {
  const c = montar();
  // a versão principal nasce do mesmo ponto, com uma versão mais nova
  git(c.autor, 'checkout', '--quiet', '-b', 'main');
  fs.writeFileSync(path.join(c.autor, 'package.json'), JSON.stringify({ name: 'gemini-code', version: '3.0.0', dependencies: { ws: '^8.18.0' } }));
  fs.writeFileSync(path.join(c.autor, 'CHANGELOG.md'), CHANGELOG(['3.0.0', '1.0.0']));
  git(c.autor, 'add', '-A');
  git(c.autor, 'commit', '--quiet', '-m', 'v3.0.0');
  git(c.autor, 'push', '--quiet', 'origin', 'main');
  // o ramo antigo é apagado no GitHub (o PR entrou)
  git(c.autor, 'push', '--quiet', 'origin', `:refs/heads/${RAMO}`);
  let r = await at.atualizar({ raiz: c.instalacao });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'ramo-sumiu');
  assert.match(r.texto, /gemini-code atualizar --ramo main/);
  r = await at.atualizar({ raiz: c.instalacao, ramo: 'main' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual({ mudou: r.mudou, antes: r.antes, depois: r.depois, ramo: r.ramo }, { mudou: true, antes: '1.0.0', depois: '3.0.0', ramo: 'main' });
  assert.equal(git(c.instalacao, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.ok(r.avisos.some((a) => /npm install --omit=dev/.test(a)), 'as dependências mudaram: avisa');
  // daqui em diante, sem --ramo, segue na principal
  assert.deepEqual({ ok: true, mudou: false, ramo: 'main' }, (({ ok, mudou, ramo }) => ({ ok, mudou, ramo }))(await at.atualizar({ raiz: c.instalacao })));
});

test('v0.110.0: a versão nova que não abre volta sozinha para a de antes, sem perder o que foi mexido à mão; a que pede um Node mais novo nem entra', { skip: pular }, async () => {
  const c = montar();
  const bin = (texto) => { fs.mkdirSync(path.join(c.autor, 'bin'), { recursive: true }); fs.writeFileSync(path.join(c.autor, 'bin', 'gemini-code.js'), texto); };
  bin('console.log("gemini-code v1.0.1");\n');
  c.publicar('1.0.1');
  assert.equal((await at.atualizar({ raiz: c.instalacao })).depois, '1.0.1');
  fs.writeFileSync(path.join(c.instalacao, 'minha-nota.txt'), 'minha');
  // quebrada: não abre
  bin('require("./sumiu");\n');
  c.publicar('1.0.2');
  let r = await at.atualizar({ raiz: c.instalacao });
  assert.equal(r.motivo, 'nao-abriu');
  assert.match(r.texto, /não abriu neste aparelho \(.*Cannot find module.*Voltei para a v1\.0\.1/);
  assert.equal(versaoEm(c.instalacao), '1.0.1');
  assert.equal(await at.abreDeVerdade(c.instalacao), '', 'a de antes continua abrindo');
  assert.equal(fs.readFileSync(path.join(c.instalacao, 'minha-nota.txt'), 'utf8'), 'minha');
  assert.equal(git(c.instalacao, 'rev-parse', '--abbrev-ref', 'HEAD'), RAMO);
  // trocando de ramo também
  git(c.autor, 'push', '--quiet', 'origin', 'HEAD:refs/heads/outro');
  r = await at.atualizar({ raiz: c.instalacao, ramo: 'outro' });
  assert.equal(r.motivo, 'nao-abriu');
  assert.deepEqual([git(c.instalacao, 'rev-parse', '--abbrev-ref', 'HEAD'), versaoEm(c.instalacao)], [RAMO, '1.0.1']);
  // consertada: entra, e as dependências novas são instaladas (ou, sem o npm, a pessoa é avisada)
  bin('console.log("gemini-code v1.0.3");\n');
  c.publicar('1.0.3', { extra: { dependencies: { ws: '^8.0.0' } } });
  const pedidos = [];
  r = await at.atualizar({ raiz: c.instalacao, instalar: async (raiz) => { pedidos.push(raiz); return true; } });
  assert.deepEqual([r.ok, r.depois, r.avisos, pedidos], [true, '1.0.3', [], [c.instalacao]]);
  // uma que pede um Node mais novo
  const pacote = path.join(c.autor, 'package.json');
  fs.writeFileSync(pacote, JSON.stringify({ name: 'gemini-code', version: '2.0.0', engines: { node: '>=30' } }));
  git(c.autor, 'commit', '--quiet', '-am', 'v2'); git(c.autor, 'push', '--quiet', 'origin', `HEAD:refs/heads/${RAMO}`);
  r = await at.atualizar({ raiz: c.instalacao, versaoDoNode: '24.1.0' });
  assert.equal(r.motivo, 'node-antigo');
  assert.match(r.texto, /precisa do Node 30, e o daqui é o 24\.1\.0\. Nada foi alterado/);
  assert.equal(versaoEm(c.instalacao), '1.0.3');
  assert.deepEqual(['{"engines":{"node":">=22"}}', '{"engines":{"node":"22"}}', '{}', 'x', ''].map(at.nodePedido), [22, 0, 0, 0, 0]);
});

test('atualizar: nomes de ramo que virariam opção do git são recusados; pasta sem git e sem rede explicam o que fazer', { skip: pular }, async () => {
  for (const ruim of ['--upload-pack=touch x', '-x', 'a..b', 'a b', 'ramo:outro', '+forcado', 'x/', 'x.lock', '', 'a'.repeat(121)]) {
    assert.equal(at.ramoValido(ruim), false, JSON.stringify(ruim));
  }
  for (const bom of ['main', 'claude/cool-fermi-mxzrrj', 'v1.2-teste_x']) assert.equal(at.ramoValido(bom), true, bom);
  const c = montar();
  const r = await at.atualizar({ raiz: c.instalacao, ramo: '--upload-pack=touch /tmp/x' });
  assert.deepEqual({ ok: r.ok, motivo: r.motivo }, { ok: false, motivo: 'ramo-invalido' });
  // sem git (baixado em zip)
  const zip = fs.mkdtempSync(path.join(HOME, 'zip-'));
  fs.writeFileSync(path.join(zip, 'package.json'), JSON.stringify({ version: '0.1.0' }));
  const s = await at.atualizar({ raiz: zip });
  assert.equal(s.motivo, 'sem-git');
  assert.match(s.texto, /git clone/);
  // o "GitHub" fora do ar: explica, não inventa
  git(c.instalacao, 'remote', 'set-url', 'origin', `file://${path.join(c.base, 'nao-existe.git')}`);
  const f = await at.atualizar({ raiz: c.instalacao });
  assert.equal(f.ok, false);
  assert.ok(['busca', 'sem-rede'].includes(f.motivo), f.motivo);
  assert.equal(versaoEm(c.instalacao), '1.0.0');
});

test('novidades: lê os títulos do CHANGELOG até a versão de antes (travessão ou hífen), no máximo 8', () => {
  const pasta = fs.mkdtempSync(path.join(HOME, 'novidades-'));
  const versoes = Array.from({ length: 12 }, (_, i) => `2.${12 - i}.0`);
  fs.writeFileSync(path.join(pasta, 'CHANGELOG.md'), `${CHANGELOG(versoes)}\n## 1.0.0 - com hífen\n\n## 0.9.0 — antiga\n`);
  assert.equal(at.novidades(pasta, '0.0.1').length, 8);
  assert.deepEqual(at.novidades(pasta, '2.11.0'), [{ versao: '2.12.0', titulo: 'novidade da 2.12.0' }]);
  assert.deepEqual(at.novidades(pasta, '2.12.0'), []);
  assert.deepEqual(at.novidades(path.join(pasta, 'nao-existe'), '1.0.0'), []);
});

// ---------------------------------------------------------------------------
// O diagnóstico de mídia
// ---------------------------------------------------------------------------
const dm = require('../src/diagnosticoMidia');
const programa = (nome, corpo) => {
  const dir = fs.mkdtempSync(path.join(HOME, 'bin-'));
  const p = path.join(dir, nome);
  fs.writeFileSync(p, `#!/bin/sh\n${corpo}\n`, { mode: 0o755 });
  return p;
};
const BIONIC = 'CANNOT LINK EXECUTABLE "ffmpeg": library "libplacebo.so.387" not found: needed by /data/data/com.termux/files/usr/lib/libavfilter.so.12.1.102 in namespace (default)';

test('diagnóstico de mídia: instalado e funcionando, instalado e quebrado (com o conserto) e não instalado', { skip: process.platform === 'win32' ? 'só Unix' : false, timeout: 60000 }, async () => {
  const bom = programa('ffmpeg', 'echo "ffmpeg version 9.0.2 Copyright (c) 2000-2026 the FFmpeg developers"');
  const quebrado = programa('ffmpeg', `echo '${BIONIC}' >&2; exit 1`);
  const magick7 = programa('magick', 'echo "Version: ImageMagick 7.1.2-35 Q16-HDRI aarch64 23456 https://imagemagick.org"');
  let e = await dm.checarMidia({ ffmpeg: bom, magick: magick7, termux: false });
  assert.deepEqual(e.ffmpeg, { encontrado: true, funciona: true, caminho: bom, versao: '9.0.2' });
  assert.deepEqual(e.imagemagick, { encontrado: true, funciona: true, caminho: magick7, versao: '7.1.2-35' });
  assert.deepEqual(e.termuxApi, { termux: false });
  assert.deepEqual(dm.avisosDeMidia(e), [], 'tudo certo: nenhum aviso');

  e = await dm.checarMidia({ ffmpeg: quebrado, magick: null, termux: true, achar: () => null });
  assert.equal(e.ffmpeg.funciona, false);
  assert.match(e.ffmpeg.erro, /^CANNOT LINK EXECUTABLE/);
  assert.match(e.ffmpeg.dica, /"pkg upgrade"/);
  assert.deepEqual(e.imagemagick, { encontrado: false, funciona: false });
  const avisos = dm.avisosDeMidia(e);
  assert.equal(avisos.length, 1, 'não instalado não é aviso (é opcional); quebrado é');
  assert.match(avisos[0], /O ffmpeg está instalado, mas não abre.*pkg upgrade/);
  // um programa que sai com erro sem ser biblioteca: ainda assim "não abriu", com uma dica simples
  const outro = await dm.checarPrograma({ nome: 'o ffmpeg', caminho: programa('ffmpeg', 'echo "Illegal instruction" >&2; exit 132'), args: ['-version'], versao: /ffmpeg version (\S+)/ }, { termux: true });
  assert.equal(outro.funciona, false);
  assert.match(outro.dica, /pkg upgrade/);
});

test('diagnóstico de mídia: o pacote do Termux:API sem o app fica esperando — o prazo corta e o aviso diz para instalar o app', { skip: process.platform !== 'linux' ? 'precisa de /proc' : false, timeout: 60000 }, async () => {
  const responde = programa('termux-battery-status', 'echo \'{"health": "GOOD", "percentage": 80}\'');
  const travado = programa('termux-battery-status', 'sleep 60');
  let t = await dm.checarTermuxApi({ termux: true, achar: () => responde });
  assert.deepEqual(t, { termux: true, pacote: true, app: true });
  const inicio = Date.now();
  t = await dm.checarTermuxApi({ termux: true, achar: () => travado });
  assert.deepEqual(t, { termux: true, pacote: true, app: false });
  assert.ok(Date.now() - inicio < 15000, 'o prazo cortou (não esperou os 60 s)');
  const avisos = dm.avisosDeMidia({ ffmpeg: { encontrado: false }, imagemagick: { encontrado: false }, termuxApi: t });
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /O app Termux:API não respondeu.*o pacote sozinho não basta/);
  // sem o pacote: nada a avisar (quem não usa o Termux:API não é incomodado)
  assert.deepEqual(dm.avisosDeMidia({ ffmpeg: { encontrado: false }, imagemagick: { encontrado: false }, termuxApi: { termux: true, pacote: false, app: false } }), []);
  assert.deepEqual(await dm.checarTermuxApi({ termux: false }), { termux: false });
});

test('o comando de verdade: "atualizar" com opção errada explica o uso, e o "doctor" traz a mídia', { timeout: 60000 }, () => {
  const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
  const rodar = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, HOME, USERPROFILE: HOME, NO_COLOR: '1', FORCE_COLOR: '0' }, timeout: 50000 });
  const ruim = rodar('atualizar', '--nao-existe');
  assert.equal(ruim.status, 1);
  assert.match(ruim.stderr, /Uso: gemini-code atualizar \[--ramo NOME\] \[--forcar\]/);
  const doctor = JSON.parse(rodar('doctor').stdout);
  assert.equal(typeof doctor.midia.ffmpeg.encontrado, 'boolean');
  assert.equal(typeof doctor.midia.imagemagick.encontrado, 'boolean');
  assert.ok(Array.isArray(doctor.midia.avisos));
  assert.match(rodar('--help').stdout, /gemini-code atualizar/);
});
