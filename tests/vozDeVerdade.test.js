'use strict';
// v0.107.0: a voz e a webcam na máquina de verdade. Um cabo de som virtual liga o alto-falante ao microfone (o VB-Cable no
// Windows, o BlackHole no Mac, a saída de teste do PulseAudio no Linux): o gemini-code fala, ouve, e o som que chegou é comparado
// com o que foi dito. A câmera do Linux é a de teste do próprio kernel (vivid) e a do Windows, a virtual do OBS, para a qual
// tests/fixtures/cameraDoWindows.py manda a imagem.
// Roda no CI: .github/workflows/computador.yml. Nenhuma IA é chamada: quem "entende" a fala aqui é o próprio teste.
const { spawn, execFile, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const pc = require('../src/computador');
const F = require('../src/pc/fala');
const V = require('../src/pc/voz');
const webcam = require('../src/pc/webcam');
const voice = require('../src/voice/voice');
const ferramenta = require('../src/tools/computadorTools');
const { encerrarFilho } = require('../src/arvoreDeProcessos');

const semSom = process.env.GEMINI_CODE_EXIGIR_SOM === '1' ? false : 'precisa do alto-falante ligado ao microfone por um cabo virtual: só roda com GEMINI_CODE_EXIGIR_SOM=1 (o CI liga)';
const CAMERA = process.env.GEMINI_CODE_EXIGIR_CAMERA || '';
const semCamera = CAMERA ? false : 'precisa de uma câmera de teste: só roda com GEMINI_CODE_EXIGIR_CAMERA=1 (o CI liga; "nenhuma" confere a mensagem de quem não tem)';
const c = pc.preparado();
const PASTA = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-voz-real-')));
test.after(() => { V.fecharVoz(); fs.rmSync(PASTA, { recursive: true, force: true }); });

const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** O volume de cada 50 ms, a cada 10 ms (100 por segundo). */
function volumes(pcm, taxa) {
  const n = Math.round(taxa / 20);
  const soma = [0];
  for (let i = 0; i + 2 <= pcm.length; i += 2) soma.push(soma[i / 2] + (pcm.readInt16LE(i) / 32768) ** 2);
  const l = [];
  for (let i = 0; i + n < soma.length; i = Math.round((l.length * taxa) / 100)) l.push(Math.sqrt(Math.max(0, soma[i + n] - soma[i]) / n));
  return l;
}
/** O quanto o desenho de um som se parece com o do outro no melhor encaixe: 1 é igual, 0 é nada a ver. */
function parecenca(a, b) {
  let melhor = 0;
  for (let d = -300; d <= Math.max(300, b.length - a.length); d++) { // a frase inteira, onde quer que ela comece na gravação
    const x = []; const y = [];
    for (let i = 0; i < a.length; i++) { x.push(a[i]); y.push(b[i + d] || 0); }
    const media = (l) => l.reduce((s, v) => s + v, 0) / l.length;
    const [mx, my] = [media(x), media(y)];
    let xy = 0; let xx = 0; let yy = 0;
    for (let i = 0; i < x.length; i++) { xy += (x[i] - mx) * (y[i] - my); xx += (x[i] - mx) ** 2; yy += (y[i] - my) ** 2; }
    if (xx && yy) melhor = Math.max(melhor, xy / Math.sqrt(xx * yy));
  }
  return melhor;
}
const lerWav = (b) => { const f = b.indexOf('fmt '); return { taxa: b.readUInt32LE(f + 12), canais: b.readUInt16LE(f + 10), bits: b.readUInt16LE(f + 22), pcm: b.subarray(V.inicioDoSom(b)) }; };
/** A mesma fala, num arquivo, sem tocar: o que o microfone deveria ouvir. */
let n = 0;
async function comoDeveSoar(texto) {
  const arquivo = path.join(PASTA, `certo-${n += 1}.wav`);
  await V.falar(c, texto, { arquivo });
  const w = lerWav(fs.readFileSync(arquivo));
  assert.deepEqual([w.canais, w.bits], [1, 16]);
  return volumes(w.pcm, w.taxa);
}
const duracao = (pcm, taxa = F.TAXA) => `${(pcm.length / 2 / taxa).toFixed(2)} s, ${F.volume(pcm).toFixed(0)} dB`;
// num cabo virtual, quando ninguém fala não há nem o chiado de um microfone: isso chega como "mudo"
const nada = (p) => p.then((r) => (r.silencio ? 'nada' : `ouviu ${r.som ? duracao(r.som) : JSON.stringify(r)}`), (e) => (e.codigo === 'mudo' ? 'nada' : `${e.codigo}: ${e.message}`));

test('falar e ouvir: a frase que sai do alto-falante chega inteira pelo microfone, e ele não ouve o que a própria IA acabou de dizer', { skip: semSom, timeout: 240000 }, async (t) => {
  const lista = await V.vozes(c);
  t.diagnostic(`${lista.length} vozes; escolhida: ${JSON.stringify(V.escolherVoz(lista))}; em português: ${lista.filter((v) => /^pt/i.test(v.idioma)).map((v) => v.nome).join(', ') || 'nenhuma'}`);
  assert.equal(V.podeOuvir(c).ok, true);
  const mic = V.criarMicrofone(c);
  try {
    for (const frase of ['Que horas são agora em Recife?', 'Amanhã cedo eu preciso comprar pão, leite e café, e depois buscar as crianças na escola.']) {
      const certo = await comoDeveSoar(frase);
      const antes = Date.now();
      const tempos = {};
      const marcar = (nome) => () => { tempos[nome] = Date.now() - antes; };
      let abriu;
      const aberto = new Promise((r) => { abriu = r; });
      const ouvindo = mic.ouvirFala({ esperaMs: 30000, aoAbrir: () => { marcar('abriu')(); abriu(); }, aoComecar: marcar('começou') });
      await Promise.race([aberto, ouvindo]);
      await espera(300);
      marcar('falou')();
      await V.falar(c, frase);
      marcar('calou')();
      const r = await ouvindo;
      marcar('acabou')();
      const igual = parecenca(certo, volumes(r.som, F.TAXA));
      t.diagnostic(`"${frase.slice(0, 20)}…": certo ${(certo.length / 100).toFixed(2)} s, ouvido ${duracao(r.som)}, igual ${igual.toFixed(3)}; ${JSON.stringify(tempos)}`);
      assert.ok(igual > 0.8, `o som chegou diferente: ${igual}`);
      // o microfone já está aberto, e a IA fala: o fim da fala dela não pode virar "a pessoa falou"
      await V.falar(c, 'São dez horas da manhã.');
      assert.equal(await nada(mic.ouvirFala({ esperaMs: 3000 })), 'nada', 'ouviu a própria voz');
    }
  } finally { mic.fechar(); }
});

test('calar: a voz para na hora em que a pessoa manda, e a próxima frase sai normalmente', { skip: semSom, timeout: 120000 }, async (t) => {
  const mic = V.criarMicrofone(c);
  try {
    // num computador lento, a voz pode levar mais de 3,5 s para começar: aí o "parar" chega antes dela, e não há o que medir;
    // uma segunda vez, com mais tempo, mede
    let pedido; let r; let calou; let v; let ultimo;
    for (pedido of [3500, 9000]) {
      const gravando = mic.gravar(pedido / 1000 + 4.5);
      const ctrl = new AbortController();
      const antes = Date.now();
      setTimeout(() => ctrl.abort(), pedido);
      r = await V.falar(c, `Esta é uma frase muito comprida, ${'que continua por bastante tempo, para dar tempo de alguém mandar parar bem no meio dela, '.repeat(pedido > 3500 ? 3 : 1)}muito antes de ela chegar ao fim, porque ainda falta muita coisa para dizer.`, { signal: ctrl.signal });
      calou = Date.now() - antes;
      const g = await gravando;
      v = volumes(g.som, F.TAXA);
      ultimo = v.findLastIndex((x) => x > 0.003) / 100;
      t.diagnostic(`calou em ${calou} ms (o pedido foi aos ${pedido}); o último som ficou aos ${ultimo} s de ${g.segundos}; ${duracao(g.som)}`);
      if (Math.max(...v) > 0.01) break;
    }
    assert.equal(r.parado, true);
    assert.ok(calou < pedido + 1500, `demorou ${calou} ms`);
    assert.ok(Math.max(...v) > 0.01, 'a voz saiu antes de parar');
    assert.ok(ultimo < pedido / 1000 + 3, `ainda falava aos ${ultimo} s`);
    const certo = await comoDeveSoar('Pronto.');
    // grava até a frase acabar: num computador lento, a voz do Mac já levou 4 segundos para começar
    const chega = new AbortController();
    const depois = mic.gravar(60, { signal: chega.signal });
    await espera(600);
    await V.falar(c, 'Pronto.');
    await espera(1200);
    chega.abort();
    const { som } = await depois;
    const igual = parecenca(certo, volumes(som, F.TAXA));
    t.diagnostic(`a frase seguinte: ${duracao(som)}, igual ${igual.toFixed(3)}`);
    assert.ok(igual > 0.8, `a frase seguinte chegou diferente: ${igual}`);
  } finally { mic.fechar(); }
});

test('a ferramenta da IA: grava o microfone enquanto fala; a pergunta diz que o microfone vai ligar', { skip: semSom, timeout: 120000 }, async (t) => {
  const perguntas = [];
  ferramenta._testar({ ask: async (q) => { perguntas.push(q); return 's'; }, suspensas: () => false, papel: () => null, loadConfig: () => ({}) });
  const arquivo = path.join(PASTA, 'gravado.wav');
  const gravando = ferramenta.execute('computador', { acao: 'gravar_som', segundos: 6, arquivo });
  await espera(1500);
  const falou = await ferramenta.execute('computador', { acao: 'falar', texto: 'Bom dia! O café está pronto.' });
  t.diagnostic(falou.replace(/\n/g, ' '));
  assert.match(falou, /^Falei\./);
  assert.match(await gravando, /Som gravado: .*gravado\.wav \(6 s\)/);
  const w = lerWav(fs.readFileSync(arquivo));
  t.diagnostic(`gravado a ${w.taxa} Hz: ${duracao(w.pcm, w.taxa)}`);
  assert.deepEqual([w.taxa, w.canais, w.bits, w.pcm.length], [44100, 1, 16, 44100 * 2 * 6]);
  assert.ok(Math.max(...volumes(w.pcm, w.taxa)) > 0.01, 'a voz está no arquivo');
  assert.match(perguntas[0], /LIGAR O MICROFONE e gravar por 6 segundos/);
  assert.match(perguntas[1], /falar em voz alta: "Bom dia! O café está pronto\."/);
});

test('a conversa inteira por voz (live): a pessoa fala, a IA responde falando, a pessoa manda parar', { skip: semSom, timeout: 240000 }, async (t) => {
  const { runLive } = require('../src/live/live');
  const falas = ['Que horas são agora em Recife?', 'Pode parar.'];
  const ouvidas = [];
  const deVerdade = globalThis.fetch;
  // no lugar do Gemini: guarda o som que receberia e devolve a frase que a "pessoa" disse
  globalThis.fetch = async (url, o) => {
    assert.equal(new URL(String(url)).host, 'generativelanguage.googleapis.com');
    const som = JSON.parse(o.body).contents[0].parts[0].inlineData;
    assert.equal(som.mimeType, 'audio/wav');
    ouvidas.push(lerWav(Buffer.from(som.data, 'base64')).pcm);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: falas[ouvidas.length - 1] || 'eco' }] } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const cfg = { ...require('../src/config').loadConfig(), provider: 'gemini', modoSolo: false, apiKey: 'AI' + 'za' + 'SyFicticio0123456789abcdefghijkl' };
  let saida = '';
  let vez = 0;
  let disse = Promise.resolve();
  const antes = Date.now();
  const tela = { isTTY: false, write(s) { saida += s; t.diagnostic(`${((Date.now() - antes) / 1000).toFixed(1)} s: ${s.trim().replace(/\s+/g, ' ').slice(0, 120)}`); if (/ouvindo/.test(s) && falas[vez]) { const f = falas[vez]; vez += 1; disse = espera(400).then(() => V.falar(c, f)); } return true; } };
  try {
    const certas = [];
    for (const f of falas) certas.push(await comoDeveSoar(f));
    await runLive({
      caladoMaxMs: 60000,
      deps: {
        tela, teclado: { quando() {}, fechar() {} },
        voz: { falar: voice.falar, criarOuvinte: (o) => voice.criarOuvinte({ ...o, cfg }) },
        runOnce: async (fala, o) => { o.onText('Agora são dez horas da manhã em Recife. '); o.onText('Quer saber de outra cidade?'); return { text: '', history: [...o.history, fala] }; },
      },
    });
    await disse;
    assert.match(saida, /você disse: .*Que horas são agora em Recife\?[\s\S]*gemini-code: .*Agora são dez horas da manhã em Recife\. Quer saber de outra cidade\?[\s\S]*você disse: .*Pode parar\.[\s\S]*Até mais!/);
    assert.equal(ouvidas.length, 2, `ouviu ${ouvidas.length} falas: ${ouvidas.map((x) => duracao(x)).join(' | ')}`);
    ouvidas.forEach((som, i) => { const igual = parecenca(certas[i], volumes(som, F.TAXA)); t.diagnostic(`fala ${i + 1}: ${duracao(som)}, igual ${igual.toFixed(3)}`); assert.ok(igual > 0.8); });
  } finally { globalThis.fetch = deVerdade; }
});

test('gemini-code voice: a lista das vozes, e a fala salva num arquivo', { skip: semSom, timeout: 120000 }, async (t) => {
  const rodar = (...args) => new Promise((ok) => { execFile(process.execPath, [path.join(__dirname, '..', 'bin', 'gemini-code.js'), ...args], { cwd: PASTA, env: { ...process.env, HOME: PASTA, GEMINI_CODE_ALLOW_ENV_API_KEY: '' }, timeout: 60000 }, (e, saida, erro) => ok({ codigo: e ? e.code : 0, saida: `${saida}${erro}` })); });
  const vozes = await rodar('voice', 'vozes');
  t.diagnostic(vozes.saida.trim().split('\n').slice(0, 6).join(' | '));
  assert.equal(vozes.codigo, 0, vozes.saida);
  const salva = await rodar('voice', 'say', 'Olá! Bom dia.', '--salvar', 'ola.wav');
  assert.equal(salva.codigo, 0, salva.saida);
  assert.match(salva.saida, /Fala salva: .*ola\.wav/);
  const w = lerWav(fs.readFileSync(path.join(PASTA, 'ola.wav')));
  assert.ok(w.pcm.length > w.taxa && Math.max(...volumes(w.pcm, w.taxa)) > 0.01, 'tem mais de meio segundo de voz');
});

/** O tamanho e o desenho de um JPEG: { largura, altura, media, variacao } (0 a 255). */
function verFoto(arquivo) {
  const [largura, altura] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', arquivo], { encoding: 'utf8' }).trim().split(',').map(Number);
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', arquivo, '-vf', 'scale=64:36', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  const media = b.reduce((s, v) => s + v, 0) / b.length;
  return { largura, altura, media: Math.round(media), variacao: Math.round(Math.sqrt(b.reduce((s, v) => s + (v - media) ** 2, 0) / b.length)) };
}

test('webcam: a lista das câmeras e uma foto de verdade, por cada programa que o sistema tem', { skip: semCamera, timeout: 240000 }, async (t) => {
  const camera = require('../src/camera');
  if (CAMERA === 'nenhuma') {
    assert.deepEqual(await webcam.cameras(c), []);
    await assert.rejects(() => camera.foto({ cwd: PASTA }), (e) => { t.diagnostic(e.message); return /^Nenhuma câmera disponível: /.test(e.message); });
    return;
  }
  if (process.platform === 'win32') {
    const p = spawn('python', ['-I', path.join(__dirname, 'fixtures', 'cameraDoWindows.py')], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    t.after(() => encerrarFilho(p));
    let dito = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { dito += d; });
    p.on('error', (e) => { dito += e.message; });
    for (const fim = Date.now() + 60000; !/OBS Virtual Camera/.test(dito) && Date.now() < fim && p.exitCode === null;) await espera(100);
    t.diagnostic(dito.trim());
    await espera(1000);
  }
  const lista = await webcam.cameras(c);
  t.diagnostic(JSON.stringify(lista));
  assert.ok(lista.length, 'nenhuma câmera na lista');
  const antes = Date.now();
  const arquivo = await camera.foto({ cwd: PASTA, saida: 'eu.jpg' });
  const f = verFoto(arquivo);
  t.diagnostic(`${JSON.stringify(f)} em ${Date.now() - antes} ms`);
  assert.ok(f.largura >= 320 && f.altura >= 180 && f.variacao > 10, 'uma imagem, e não uma tela de uma cor só');
  if (process.env.GEMINI_CODE_GUARDAR_FOTO) fs.copyFileSync(arquivo, process.env.GEMINI_CODE_GUARDAR_FOTO);
  // o segundo jeito, de quem não tem o ffmpeg: o fswebcam no Linux, a câmera do próprio Windows
  const sem = { ...c, tem: (nome) => nome !== 'ffmpeg' && c.tem(nome) };
  const outra = await webcam.cameras(sem);
  t.diagnostic(`sem o ffmpeg: ${JSON.stringify(outra)}`);
  if (outra.length) { const r = await webcam.fotografar(sem, { saida: path.join(PASTA, 'outra.jpg') }); t.diagnostic(`${r.camera}: ${JSON.stringify(verFoto(r.arquivo))}`); assert.ok(verFoto(r.arquivo).variacao > 10); }
});
