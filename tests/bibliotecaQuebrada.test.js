'use strict';
// v0.53.3: o ffmpeg ou o ImageMagick que nem abre porque falta uma biblioteca (no Termux, uma atualização pela metade:
// o "pkg install ffmpeg" subiu o ffmpeg para a 9 e o libplacebo ficou para trás). A mensagem agora diz o conserto
// ("pkg upgrade"), o "info" do vídeo não finge que o arquivo não tem imagem e a prancheta entrega o SVG mesmo assim.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-biblioteca-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const { dicaDeBiblioteca, ehTermux } = require('../src/bibliotecaQuebrada');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// a mensagem de verdade, do Termux de quem testou (v0.53.2)
const BIONIC = 'CANNOT LINK EXECUTABLE "ffmpeg": library "libplacebo.so.387" not found: needed by /data/data/com.termux/files/usr/lib/libavfilter.so.12.1.102 in namespace (default)';
const GLIBC = 'ffmpeg: error while loading shared libraries: libplacebo.so.387: cannot open shared object file: No such file or directory';
const DYLD = 'dyld[4242]: Library not loaded: /opt/homebrew/opt/libplacebo/lib/libplacebo.351.dylib';

test('dicaDeBiblioteca: reconhece o linker do Android, do Linux e do macOS; um erro comum não ganha dica', () => {
  for (const msg of [BIONIC, GLIBC, DYLD, 'CANNOT LINK EXECUTABLE "magick": cannot locate symbol "jxl_x" referenced by "libMagickCore-7.Q16HDRI.so"']) {
    assert.match(dicaDeBiblioteca(msg, { programa: 'o ffmpeg', termux: true }), /^ — o ffmpeg não abre porque falta uma biblioteca: é uma atualização pela metade\. Atualize tudo junto com "pkg upgrade"/, msg);
  }
  assert.match(dicaDeBiblioteca(GLIBC, { programa: 'o ffmpeg', termux: false }), /sudo apt full-upgrade/);
  assert.doesNotMatch(dicaDeBiblioteca(GLIBC, { programa: 'o ffmpeg', termux: false }), /pkg upgrade/, 'fora do Termux, não manda o comando do Termux');
  for (const comum of ['', null, undefined, 'Invalid data found when processing input', 'file:x.mp4: No such file or directory', 'convert: unable to open image']) {
    assert.equal(dicaDeBiblioteca(comum, { termux: true }), '', String(comum));
  }
  assert.equal(ehTermux({ PREFIX: '/data/data/com.termux/files/usr' }), true);
  assert.equal(ehTermux({ TERMUX_VERSION: '0.118.3' }), true);
  assert.equal(ehTermux({ PREFIX: '/usr' }), false);
  assert.equal(ehTermux({}), false);
});

const comoTermux = (t) => {
  const antes = process.env.PREFIX;
  process.env.PREFIX = '/data/data/com.termux/files/usr';
  t.after(() => { if (antes === undefined) delete process.env.PREFIX; else process.env.PREFIX = antes; });
};
const quebrado = (stderr) => (arquivo, args, opcoes, cb) => {
  setImmediate(() => cb(Object.assign(new Error('Command failed'), { code: 1 }), '', `${stderr}\n`));
  return { pid: 1 };
};

test('o ffmpeg que não abre: o erro diz "pkg upgrade", e o "info" não finge que o vídeo não tem imagem', async (t) => {
  comoTermux(t);
  const video = require('../src/video');
  await assert.rejects(video.rodar('/usr/bin/ffmpeg', ['-version'], { execFileFn: quebrado(BIONIC) }), (e) => {
    assert.match(e.message, /^o ffmpeg falhou: CANNOT LINK EXECUTABLE/);
    assert.match(e.message, /libplacebo\.so\.387/, 'o motivo original continua');
    assert.match(e.message, /"pkg upgrade"/);
    return true;
  });
  // um erro comum do ffmpeg continua como era, sem dica
  await assert.rejects(video.rodar('/usr/bin/ffmpeg', [], { execFileFn: quebrado('Invalid data found when processing input') }), (e) => !/pkg upgrade/.test(e.message));
  const arquivo = path.join(HOME, 'jogo.mp4');
  fs.writeFileSync(arquivo, 'não é um vídeo de verdade');
  const { info } = require('../src/videoEdicao');
  await assert.rejects(info(arquivo, { ffmpeg: '/usr/bin/ffmpeg', execFileFn: quebrado(BIONIC) }), /"pkg upgrade"/);
  // com o ffmpeg bom, o "info" segue lendo a saída (sai com código 1 sem arquivo de saída: normal)
  const r = await info(arquivo, { ffmpeg: '/usr/bin/ffmpeg', execFileFn: quebrado("Input #0, mov,mp4, from 'file:x':\n  Duration: 00:00:10.00, start: 0.000000, bitrate: 1000 kb/s") });
  assert.equal(r.arquivo, arquivo);
});

test('o ImageMagick que não abre: o erro diz "pkg upgrade", e a prancheta entrega o SVG com o motivo', { skip: process.platform === 'win32' ? 'só Unix' : false }, async (t) => {
  comoTermux(t);
  const bin = fs.mkdtempSync(path.join(HOME, 'bin-'));
  const magick = path.join(bin, 'magick');
  fs.writeFileSync(magick, `#!/bin/sh\necho '${BIONIC.replace(/ffmpeg/g, 'magick')}' >&2\nexit 1\n`, { mode: 0o755 });
  const imagem = require('../src/imagem');
  await assert.rejects(imagem.rodar(magick, ['-version']), (e) => /^magick falhou: CANNOT LINK EXECUTABLE/.test(e.message) && /"pkg upgrade"/.test(e.message));
  // a prancheta: o SVG fica salvo e o motivo vai junto (antes, a prancheta inteira dava erro)
  const proj = fs.mkdtempSync(path.join(HOME, 'proj-'));
  const futebol = require('../src/futebol');
  const r = await futebol.desenharPrancheta({ formacao: '4-3-3', titulo: 'Titulares' }, { cwd: proj, magick });
  assert.equal(r.png, null);
  assert.ok(fs.existsSync(r.svg), 'o SVG foi salvo');
  assert.match(r.erroPng, /"pkg upgrade"/);
  // o comando mostra o aviso, e a ferramenta conta para o modelo
  const cmd = require('../src/futebolCommands');
  const saida = await cmd.executar(['prancheta', '4-4-2'], { cwd: proj, magick });
  const texto = saida.linhas.map((l) => `${l.nivel}: ${l.texto}`).join('\n');
  assert.match(texto, /^ok: Prancheta salva: .*\.svg$/m);
  assert.match(texto, /^aviso: O PNG não saiu: .*pkg upgrade/m);
  assert.equal(saida.codigo || 0, 0, 'não é uma falha: a prancheta saiu em SVG');
});
