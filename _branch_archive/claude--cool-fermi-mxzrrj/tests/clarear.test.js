'use strict';
// v0.67.0: "deixar a foto clara" (src/clarear.js) — as medidas, a receita que sai delas e o ImageMagick de verdade.
// As fotos de teste são feitas aqui (nenhum arquivo binário no repositório): uma cena com a verdade conhecida, e a
// mesma cena estragada (escura com granulado, contraluz, névoa). O resultado tem de ficar mais perto da verdade.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-clarear-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-clarear-proj-'));
const antes = process.cwd();
process.chdir(PROJ);

const test = require('node:test');
const assert = require('node:assert/strict');
const cl = require('../src/clarear');
const imagem = require('../src/imagem');

const magick = imagem.acharMagick();
// no CI o ImageMagick é instalado: lá o teste de verdade não pode ser pulado em silêncio
const exigirMidia = process.env.GEMINI_CODE_EXIGIR_MIDIA === '1';
const pular = magick || exigirMidia ? false : 'sem ImageMagick';

test.after(() => { process.chdir(antes); for (const d of [HOME, PROJ]) fs.rmSync(d, { recursive: true, force: true }); });

// sorteio com semente: o teste dá sempre o mesmo resultado
function sorteio(semente) {
  let s = semente >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const gauss = (rnd) => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

/** Miniatura RGBA 256x256 a partir de (x, y) -> [r, g, b, a?] (0..255). */
function mini(f) {
  const b = Buffer.alloc(256 * 256 * 4);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const [r, g, bb, a = 255] = f(x, y);
      const i = (y * 256 + x) * 4;
      b[i] = byte(r); b[i + 1] = byte(g); b[i + 2] = byte(bb); b[i + 3] = byte(a);
    }
  }
  return b;
}
const medidasDe = (buf, extra = {}) => ({ ...cl.medirMiniatura(buf), w: 1200, h: 900, ruido: 0.5, ...extra });
const cinza = (v) => [v, v, v];

// ---------------------------------------------------------------------------
// As medidas (puras)
// ---------------------------------------------------------------------------
test('medirMiniatura: a luz, os extremos e a cor; o pixel transparente não conta', () => {
  const m = cl.medirMiniatura(mini(() => cinza(128)));
  assert.ok(Math.abs(m.media - 128 / 255) < 0.005);
  assert.equal(m.mediana, 128 / 255);
  assert.equal(m.p001, 128 / 255);
  assert.equal(m.p999, 128 / 255);
  assert.equal(m.croma, 0);
  assert.equal(m.transparente, false);
  const cor = cl.medirMiniatura(mini(() => [200, 100, 50]));
  assert.ok(Math.abs(cor.croma - 150 / 255) < 1e-9);
  // metade transparente e preta: só a parte opaca conta
  const meio = cl.medirMiniatura(mini((x) => (x < 128 ? [0, 0, 0, 0] : cinza(200))));
  assert.equal(meio.transparente, true);
  assert.equal(meio.mediana, 200 / 255);
  assert.equal(cl.medirMiniatura(mini(() => [9, 9, 9, 0])), null, 'toda transparente: nada para medir');
  assert.equal(cl.medirMiniatura(Buffer.alloc(0)), null);
});

test('medirRuido: acha o granulado de um degradê com ruído conhecido; o degradê e uma borda sozinhos não são granulado', () => {
  const W = 256;
  const H = 256;
  const rgb = (f) => {
    const b = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = byte(f(x, y)); b.fill(v, (y * W + x) * 3, (y * W + x) * 3 + 3); }
    return b;
  };
  const degrade = (x, y) => 50 + (120 * x) / W + (30 * y) / H;
  assert.ok(cl.medirRuido(rgb(degrade), W, H) < 0.6, 'o degradê não é granulado');
  assert.ok(cl.medirRuido(rgb((x) => (x < 100 ? 20 : 230)), W, H) < 0.6, 'uma borda forte também não');
  for (const sigma of [3, 6, 10]) {
    const rnd = sorteio(sigma);
    const r = cl.medirRuido(rgb((x, y) => degrade(x, y) + gauss(rnd) * sigma), W, H);
    assert.ok(r > sigma * 0.8 && r < sigma * 1.15, `granulado ${sigma}: mediu ${r.toFixed(2)}`);
  }
  assert.equal(cl.medirRuido(Buffer.alloc(10), 5, 5), 0, 'pequeno demais: zero, sem erro');
});

test('zonas: contraluz é lugar — metade de cima clara e a de baixo escura; um cinza com ruído não é contraluz', () => {
  const z = cl.zonas(mini((x, y) => cinza(y < 128 ? 200 : 25)));
  assert.equal(z.escuras, 0.5);
  assert.equal(z.claras, 0.5);
  assert.equal(cl.medianaDe(z.histEscuro), 25 / 255);
  assert.equal(cl.medianaDe(z.histClaro), 200 / 255);
  const uniforme = cl.zonas(mini(() => cinza(100)));
  assert.deepEqual([uniforme.escuras, uniforme.claras], [0, 0]);
  const rnd = sorteio(1);
  const ruido = cl.zonas(mini(() => cinza(rnd() * 255)));
  assert.equal(ruido.escuras, 0, 'cada célula na média é cinza médio');
  assert.equal(ruido.claras, 1);
});

// ---------------------------------------------------------------------------
// A receita (pura)
// ---------------------------------------------------------------------------
test('receita: a foto escura clareia, e o granulado sai ANTES da luz (sem nitidez quando ele era forte)', () => {
  const escura = medidasDe(mini((x, y) => cinza(10 + (100 * (x + y)) / 510)), { ruido: 3 });
  const r = cl.receita(escura);
  const iLevel = r.ops.indexOf('-level');
  const iBlur = r.ops.indexOf('-selective-blur');
  assert.ok(iLevel > 0 && iBlur > 0 && iBlur < iLevel, r.ops.join(' '));
  assert.ok(r.luz.branco < 0.6, `o branco desceu até o ponto mais claro da foto (${r.luz.branco})`);
  assert.ok(cl.curva(escura.mediana, r.luz.preto, r.luz.branco, r.luz.gama) >= 0.38, 'o meio da foto ficou claro');
  assert.ok(r.passos.some((p) => /^clareada \(o meio da foto foi de \d+% para uns \d+%\)$/.test(p)), r.passos.join('; '));
  assert.ok(r.passos.includes('menos granulado'));
  assert.ok(!r.ops.includes('-unsharp'), 'a nitidez traria o granulado de volta');
  // a mesma foto sem granulado ganha nitidez
  const limpa = cl.receita({ ...escura, ruido: 0.3 });
  assert.ok(!limpa.ops.includes('-selective-blur'));
  assert.ok(limpa.ops.includes('-unsharp'));
  // forte clareia mais que o normal, que clareia mais que o leve (numa foto com uma lâmpada acesa: o branco fica)
  // a lâmpada: 1% da foto estourada (o branco não pode descer)
  const lampada = medidasDe(mini((x, y) => cinza(x >= 230 && y >= 230 ? 255 : 15 + (60 * x) / 255)));
  const meio = (i) => { const q = cl.receita(lampada, { intensidade: i }).luz; return cl.curva(lampada.mediana, q.preto, q.branco, q.gama); };
  assert.ok(meio('leve') < meio('normal') && meio('normal') < meio('forte'), `${meio('leve')} ${meio('normal')} ${meio('forte')}`);
  assert.ok(cl.receita(lampada).luz.gama > 1.3, 'com uma lâmpada na foto, o gama clareia o resto');
});

test('receita: a foto de luz boa quase não muda (nem clareia, nem alisa)', () => {
  // do quase preto ao quase branco, com cor
  const boa = medidasDe(mini((x, y) => [byte((250 * x) / 255), byte((250 * y) / 255), 125]));
  const r = cl.receita(boa);
  assert.ok(r.luz.gama === 1 && r.luz.preto <= 0.01 && r.luz.branco >= 0.97, JSON.stringify(r.luz));
  assert.ok(!r.passos.some((p) => /clareada|véu|contraluz/.test(p)), r.passos.join('; '));
  assert.ok(!r.ops.includes('-selective-blur'));
});

test('receita: névoa — o preto e o branco de volta (um véu aperta a foto pelos dois lados)', () => {
  const nevoa = medidasDe(mini((x, y) => cinza(110 + (125 * (x + y)) / 510)));
  const r = cl.receita(nevoa);
  assert.ok(r.luz.preto >= 0.35 && r.luz.branco <= 0.95, JSON.stringify(r.luz));
  assert.ok(r.passos.some((p) => /véu/.test(p)), r.passos.join('; '));
});

test('receita: contraluz — uma cópia clareada entra só na parte escura (Multiply e Plus; nada de máscara no -composite)', () => {
  const buf = mini((x, y) => (y < 128 ? [190, 200, 230] : [40, 30, 25]));
  const r = cl.receita(medidasDe(buf));
  assert.ok(r.passos.some((p) => /^contraluz/.test(p)), r.passos.join('; '));
  assert.ok(r.ops.includes('Multiply') && r.ops.includes('Plus'));
  assert.ok(r.ops.includes('1200x900!'), 'a máscara volta ao tamanho da foto');
  // nenhum "-composite" com três imagens: antes de cada um, a lista tem duas
  let pilha = [1];
  for (let i = 0; i < r.ops.length; i++) {
    const a = r.ops[i];
    if (a === '(') pilha.push(0);
    else if (a === ')') { const n = pilha.pop(); pilha[pilha.length - 1] += n; } else if (a === '-clone' || a === '+clone') { pilha[pilha.length - 1]++; if (a === '-clone') i++; } else if (a === '-delete') { const [de, ate] = r.ops[++i].split('-').map(Number); pilha[pilha.length - 1] -= (ate ?? de) - de + 1; } else if (a === '-composite') {
      assert.equal(pilha[pilha.length - 1], 2, `-composite com ${pilha[pilha.length - 1]} imagens`);
      pilha[pilha.length - 1] = 1;
    }
  }
  assert.deepEqual(pilha, [1], 'no fim, uma foto só');
  // com transparência (um PNG), o contraluz não entra (a mistura deixaria o fundo opaco)
  const transparente = cl.receita(medidasDe(buf, { transparente: true }));
  assert.ok(!transparente.ops.includes('Multiply'));
});

test('receita: toda conta de cor tem "-clamp" antes da próxima, e os canais voltam ao padrão antes de clonar (ImageMagick 7 com HDRI)', () => {
  const CONTAS = { '-level': 1, '+level': 1, '-selective-blur': 1, '-modulate': 1, '-unsharp': 1, '-composite': 0, '-auto-level': 0 };
  const casos = {
    escura: medidasDe(mini((x, y) => cinza(10 + (100 * (x + y)) / 510)), { ruido: 3 }),
    boa: medidasDe(mini((x, y) => [byte((250 * x) / 255), byte((250 * y) / 255), 125])),
    nevoa: medidasDe(mini((x, y) => cinza(110 + (125 * (x + y)) / 510))),
    contraluz: medidasDe(mini((x, y) => (y < 128 ? [190, 200, 230] : [40, 30, 25])), { ruido: 2 }),
  };
  for (const [nome, m] of Object.entries(casos)) {
    for (const intensidade of Object.keys(cl.INTENSIDADES)) {
      for (const ampliar of [1, 2]) {
        const { ops } = cl.receita(m, { intensidade, ampliar });
        const rotulo = `${nome}/${intensidade}/${ampliar}x`;
        let aberta = null;
        let canal = false;
        for (let i = 0; i < ops.length; i++) {
          const a = ops[i];
          assert.ok(!/NaN|Infinity|undefined/.test(a), `${rotulo}: argumento "${a}"`);
          if (a === '-clamp') { aberta = null; continue; }
          if (a === '-channel') { canal = true; i++; continue; }
          if (a === '+channel') { canal = false; continue; }
          if (a === '(') assert.equal(canal, false, `${rotulo}: clonar com "-channel" ligado`);
          // ampliar (Lanczos passa um pouco do limite nas bordas): cortado logo depois
          if (a === '-filter') { assert.deepEqual([ops[i + 2], ops[i + 4]], ['-resize', '-clamp'], `${rotulo}: ampliar sem "-clamp"`); i += 4; continue; }
          assert.ok(!(aberta && a in CONTAS), `${rotulo}: "${aberta}" seguiu para "${a}" sem "-clamp"`);
          if (a in CONTAS) { aberta = a; i += CONTAS[a]; }
        }
        assert.equal(aberta, null, `${rotulo}: a última conta ficou sem "-clamp"`);
        assert.equal(ops[ops.length - 1], '+channel', `${rotulo}: os canais voltam ao padrão no fim`);
      }
    }
  }
});

test('receita: intensidade desconhecida é recusada; sem medidas, a receita fixa de antes (ampliar até 4x)', () => {
  assert.throws(() => cl.receita(null, { intensidade: 'absurda' }), /intensidade: use leve, normal, forte/);
  const fixa = cl.receita(null, { ampliar: 9 });
  assert.ok(fixa.ops.includes('-auto-level'));
  assert.equal(fixa.ops[fixa.ops.indexOf('-resize') + 1], '400%');
  assert.deepEqual(fixa.passos, ['luz, cor e nitidez (receita fixa)']);
  assert.ok(!cl.receita(null).ops.includes('-resize'));
});

test('resumo: a luz e o granulado em palavras (o granulado só quando aparece)', () => {
  assert.equal(cl.resumo({ media: 0.25, ruido: 2.9 }, { media: 0.531, ruido: 1.04 }), 'luz média 25% → 53%, granulado 2,9 → 1,0');
  assert.equal(cl.resumo({ media: 0.5, ruido: 0.4 }, { media: 0.52, ruido: 0.5 }), 'luz média 50% → 52%');
});

// ---------------------------------------------------------------------------
// Com o ImageMagick de verdade
// ---------------------------------------------------------------------------
const im = (...args) => execFileSync(magick, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
const cru = (arq) => execFileSync(magick, [arq, '-depth', '8', 'rgb:-'], { maxBuffer: 1 << 26 });
const p = (n) => path.join(PROJ, n);
const W = 480;
const H = 360;

/** A cena de verdade: céu em degradê, morro com textura, uma casa e uma placa com letras. */
function cena(nome) {
  im('-size', `${W}x${H}`, 'gradient:#5b8fd8-#d6e6f5',
    '(', '-size', `${W}x${H / 2}`, 'plasma:#4e8f3a-#2f6b25', '-blur', '0x1', ')', '-gravity', 'south', '-composite', '-gravity', 'northwest',
    '-fill', '#d8ccb4', '-draw', 'rectangle 300,120 420,230', '-fill', '#a33a2c', '-draw', 'polygon 290,122 360,70 430,122',
    '-fill', '#f2f2ee', '-draw', 'rectangle 30,250 220,310', '-fill', '#202020', '-draw', 'rectangle 45,265 205,272',
    '-draw', 'rectangle 45,285 160,292', '-quality', '95', `jpeg:${p(nome)}`);
  return p(nome);
}

/** Estraga a cena pixel a pixel (em JS, com semente) e grava em JPEG. */
function estragar(origem, nome, f) {
  const b = Buffer.from(cru(origem));
  const rnd = sorteio(nome.length * 7919);
  for (let i = 0; i < b.length; i += 3) {
    const k = i / 3;
    const [r, g, bb] = f(b[i], b[i + 1], b[i + 2], k % W, Math.floor(k / W), rnd);
    b[i] = byte(r); b[i + 1] = byte(g); b[i + 2] = byte(bb);
  }
  const raw = p(`${nome}.rgb`);
  fs.writeFileSync(raw, b);
  im('-size', `${W}x${H}`, '-depth', '8', `rgb:${raw}`, '-quality', '90', `jpeg:${p(nome)}`);
  fs.unlinkSync(raw);
  return p(nome);
}

/** A distância (RMSE, 0..255) entre duas fotos do mesmo tamanho. */
function distancia(a, b) {
  const x = cru(a);
  const y = cru(b);
  let s = 0;
  for (let i = 0; i < x.length; i++) s += (x[i] - y[i]) ** 2;
  return Math.sqrt(s / x.length);
}
const luzMedia = (arq, recorte) => Number(im(arq, ...(recorte ? ['-crop', recorte, '+repage'] : []), '-colorspace', 'Gray', '-format', '%[fx:mean]', 'info:'));
const lerResumo = (r) => { const m = /luz média (\d+)% → (\d+)%/.exec(r.resumo || ''); assert.ok(m, `resumo: ${r.resumo}`); return [Number(m[1]), Number(m[2])]; };

test('de verdade: a foto escura com granulado fica clara, com menos granulado, e mais perto da cena real', { skip: pular, timeout: 120000 }, async () => {
  assert.ok(magick, 'ImageMagick não encontrado (GEMINI_CODE_EXIGIR_MIDIA=1)');
  const verdade = cena('verdade.jpg');
  // 1,4 ponto de diafragma a menos, mais o granulado do sensor (que aparece no escuro)
  const escura = estragar(verdade, 'escura.jpg', (r, g, b, x, y, rnd) => { const n = gauss(rnd) * 5; return [r * 0.38 + n, g * 0.38 + n, b * 0.38 + n]; });
  const r = await imagem.melhorar('escura.jpg', { modo: 'local' });
  assert.equal(r.arquivo, p('escura-melhorada.jpg'));
  const [de, para] = lerResumo(r);
  assert.ok(para >= de + 15, `clareou: ${r.resumo}`);
  assert.match(r.resumo, /granulado (\d+,\d) → (\d+,\d)/);
  const [, g1, g2] = /granulado (\d+,\d) → (\d+,\d)/.exec(r.resumo).map((v) => Number(String(v).replace(',', '.')));
  assert.ok(g2 < g1, `menos granulado: ${r.resumo}`);
  assert.ok(r.passos.includes('menos granulado') && r.passos.some((x) => x.startsWith('clareada')), r.passos.join('; '));
  const antesD = distancia(verdade, escura);
  const depoisD = distancia(verdade, r.arquivo);
  assert.ok(depoisD < antesD * 0.6, `mais perto da cena real: ${antesD.toFixed(1)} -> ${depoisD.toFixed(1)}`);
  // a receita fixa de antes ficava mais longe
  const fixa = p('fixa.jpg');
  await imagem.rodar(magick, imagem.argsMelhorar(escura, fixa));
  assert.ok(depoisD < distancia(verdade, fixa), `a medida ganha da fixa: ${depoisD.toFixed(1)} x ${distancia(verdade, fixa).toFixed(1)}`);
});

test('de verdade: a foto boa quase não muda (a luz média muda menos de 5 pontos)', { skip: pular, timeout: 120000 }, async () => {
  cena('boa.jpg');
  const r = await imagem.melhorar('boa.jpg', { modo: 'local' });
  const [de, para] = lerResumo(r);
  assert.ok(Math.abs(para - de) < 5, r.resumo);
  assert.ok(!r.passos.some((x) => /clareada|véu|contraluz|granulado/.test(x)), r.passos.join('; '));
  assert.ok(distancia(p('boa.jpg'), r.arquivo) < 12, `quase igual: ${distancia(p('boa.jpg'), r.arquivo).toFixed(1)}`);
});

test('de verdade: contraluz — a parte de baixo (escura) clareia mais que o céu; névoa — o contraste volta', { skip: pular, timeout: 120000 }, async () => {
  const verdade = p('verdade.jpg');
  if (!fs.existsSync(verdade)) cena('verdade.jpg');
  // a metade de baixo três pontos de diafragma abaixo, com uma transição suave
  estragar(verdade, 'contraluz.jpg', (r, g, b, x, y) => { const k = 1 - 0.65 * Math.min(1, Math.max(0, (y - 150) / 40)); return [r * k, g * k, b * k]; });
  const r = await imagem.melhorar('contraluz.jpg', { modo: 'local' });
  assert.ok(r.passos.some((x) => x.startsWith('contraluz')), r.passos.join('; '));
  const cima = luzMedia(r.arquivo, `${W}x120+0+0`) - luzMedia(p('contraluz.jpg'), `${W}x120+0+0`);
  const baixo = luzMedia(r.arquivo, `${W}x150+0+${H - 150}`) - luzMedia(p('contraluz.jpg'), `${W}x150+0+${H - 150}`);
  assert.ok(baixo > cima + 0.04, `a parte escura clareou mais: baixo +${baixo.toFixed(3)}, céu +${cima.toFixed(3)}`);
  assert.ok(distancia(verdade, r.arquivo) < distancia(verdade, p('contraluz.jpg')), 'mais perto da cena real');
  // névoa: um véu claro por cima de tudo
  estragar(verdade, 'nevoa.jpg', (r2, g, b) => [r2 * 0.55 + 100, g * 0.55 + 100, b * 0.55 + 100]);
  const n = await imagem.melhorar('nevoa.jpg', { modo: 'local' });
  assert.ok(n.passos.some((x) => /véu/.test(x)), n.passos.join('; '));
  assert.ok(distancia(verdade, n.arquivo) < distancia(verdade, p('nevoa.jpg')) * 0.5, 'o véu saiu');
});

test('de verdade: PNG transparente continua transparente; foto de 1 pixel e GIF animado funcionam; ajustar com melhorar mede', { skip: pular, timeout: 120000 }, async () => {
  im('-size', '120x80', 'xc:none', '-fill', '#203050', '-draw', 'circle 60,40 60,10', `png:${p('logo.png')}`);
  const r = await imagem.melhorar('logo.png', { modo: 'local' });
  assert.match(im(r.arquivo, '-format', '%[pixel:p{0,0}]', 'info:'), /none|srgba\(\d+,\d+,\d+,0\)|graya\(\d+,0\)/, 'o canto continua transparente');
  im('-size', '1x1', 'xc:#336699', `png:${p('um.png')}`);
  const um = await imagem.melhorar('um.png', { modo: 'local' });
  assert.ok(fs.existsSync(um.arquivo));
  im('-size', '40x30', 'xc:red', 'xc:blue', '-loop', '0', `gif:${p('anim.gif')}`);
  const gif = await imagem.melhorar('anim.gif', { modo: 'local' });
  assert.match(gif.arquivo, /anim-melhorada\.png$/);
  assert.equal(im(gif.arquivo, '-format', '%n\n', 'info:').trim().split('\n').length, 1, 'um quadro só');
  // o "melhorar" do ajustar também mede a foto
  const ed = await require('../src/imagemEdicao').ajustar(p('escura.jpg'), { melhorar: true, intensidade: 'forte' }, { cwd: PROJ });
  assert.match(ed.passos[0], /^melhorada \(.*clareada/, ed.passos[0]);
  assert.ok(luzMedia(ed.arquivos[0].arquivo) > luzMedia(p('escura.jpg')) + 0.15);
  await assert.rejects(() => imagem.melhorar('logo.png', { modo: 'local', intensidade: 'absurda' }), /intensidade/);
});

test('ferramenta: o "melhorar" sem IA diz o antes e depois medidos e o que fez', { skip: pular, timeout: 120000 }, async () => {
  if (!fs.existsSync(p('escura.jpg'))) estragar(cena('verdade.jpg'), 'escura.jpg', (r, g, b) => [r * 0.38, g * 0.38, b * 0.38]);
  const t = require('../src/tools/imagemTools');
  const txt = await t.execute('imagem', { acao: 'melhorar', arquivo: 'escura.jpg', modo: 'local', intensidade: 'leve' });
  assert.match(txt, /^Imagem criada \(sem IA, pelo ImageMagick\): escura-melhorada-\d+\.jpg — luz média \d+% → \d+%.*\. Feito: /);
});
