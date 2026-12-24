'use strict';
// tests/vozNoComputador.test.js (v0.107.0) — falar e ouvir no computador, sem som de verdade: quando a pessoa começou e parou de
// falar (src/pc/fala.js), o que cada sistema roda para falar e gravar (src/pc/voz.js) e a fala em texto (src/ditado.js).
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-voz-pc-'));
process.env.HOME = casa;
process.env.USERPROFILE = casa;
test.after(() => fs.rmSync(casa, { recursive: true, force: true }));

const F = require('../src/pc/fala');
const V = require('../src/pc/voz');
const D = require('../src/ditado');
const { sistemaFalso } = require('./pcFalso');
const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---------------------------------------------------------------------------
// O detector, com som feito aqui
// ---------------------------------------------------------------------------

let semente = 7;
const acaso = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return (semente / 1073741824) - 1; };
/** Um som de `ms`: `amostra(t em segundos)` de -1 a 1. */
function som(ms, amostra) {
  const n = Math.round((ms * F.TAXA) / 1000);
  const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(amostra(i / F.TAXA) * 32767))), i * 2);
  return b;
}
const vale = (db) => 10 ** (db / 20);
const quieto = (ms) => som(ms, () => acaso() * vale(-66));
const ventilador = (ms, db = -40) => som(ms, () => acaso() * vale(db));
/** Uma voz: um tom com harmônicos que sobe e desce quatro vezes por segundo, como as sílabas. */
const voz = (ms, db = -14, fundo = -66) => som(ms, (t) => vale(db) * Math.max(0, Math.sin(2 * Math.PI * 4 * t - 1)) * (0.6 * Math.sin(2 * Math.PI * 180 * t) + 0.3 * Math.sin(2 * Math.PI * 720 * t) + 0.2 * Math.sin(2 * Math.PI * 1900 * t)) + acaso() * vale(fundo));
/** Passa o som ao ouvido em pedaços de tamanhos diferentes; devolve quando (ms) disse cada coisa e o que guardou. */
function ouvir(pcm, opcoes) {
  const o = F.criarOuvido(opcoes);
  const dito = [];
  for (let i = 0, k = 0; i < pcm.length; k++) {
    const p = pcm.subarray(i, i + [1280, 322, 6400, 958][k % 4]);
    i += p.length;
    const r = o.empurrar(p);
    if (r) dito.push([r, Math.round(i / F.BYTES_POR_MS)]);
    if (r === 'acabou' || r === 'silencio') break;
  }
  return { dito, som: o.som() };
}
const nomes = (r) => r.dito.map(([n]) => n);

test('fala: percebe quando a pessoa começou e parou, e guarda a frase inteira sem o silêncio do fim', () => {
  const r = ouvir(Buffer.concat([quieto(1500), voz(2000), quieto(4000)]));
  assert.deepEqual(nomes(r), ['comecou', 'acabou']);
  assert.ok(r.dito[0][1] < 2000, `começou aos ${r.dito[0][1]} ms`);
  assert.ok(r.dito[1][1] >= 4400 && r.dito[1][1] <= 5200, `acabou aos ${r.dito[1][1]} ms: ~1,2 s depois da última palavra`);
  const ms = r.som.length / F.BYTES_POR_MS;
  assert.ok(ms > 2300 && ms < 3800, `${ms} ms guardados`);
  // a primeira sílaba está lá: há voz antes de o detector perceber
  assert.ok(F.volume(r.som.subarray(0, 1400 * F.BYTES_POR_MS)) > -40);
  // uma pausa curta, de quem pensa, não termina a frase
  assert.deepEqual(nomes(ouvir(Buffer.concat([quieto(800), voz(900), quieto(700), voz(900), quieto(3000)]))), ['comecou', 'acabou']);
});

test('fala: num lugar com barulho, só a voz conta; um estalo, um motor grave ou um som parado, não', () => {
  const opcoes = { esperaMs: 5000 };
  assert.deepEqual(nomes(ouvir(ventilador(6000), opcoes)), ['silencio'], 'um ventilador ligado');
  assert.deepEqual(nomes(ouvir(Buffer.concat([ventilador(1500), voz(1500, -14, -40), ventilador(4000)]), opcoes)), ['comecou', 'acabou'], 'a voz por cima dele');
  const estalo = Buffer.concat([quieto(1500), som(30, () => acaso() * 0.6), quieto(1500), som(40, () => acaso() * 0.6), quieto(4000)]);
  assert.deepEqual(nomes(ouvir(estalo, opcoes)), ['silencio'], 'uma tecla');
  assert.deepEqual(nomes(ouvir(som(6000, (t) => 0.3 * Math.sin(2 * Math.PI * 50 * t) + acaso() * vale(-66)), opcoes)), ['silencio'], 'o zumbido da rede elétrica');
  // um motor que liga no meio: pode parecer fala por um instante, mas não segura o microfone aberto
  const r = ouvir(Buffer.concat([quieto(1500), ventilador(9000, -20)]), opcoes);
  assert.ok(r.dito.at(-1)[1] <= 5100, JSON.stringify(r.dito));
});

test('fala: quem já falava quando o microfone abriu é ouvido, e uma fala sem fim termina no limite', () => {
  assert.deepEqual(nomes(ouvir(Buffer.concat([voz(2500), quieto(3000)]))), ['comecou', 'acabou']);
  const r = ouvir(voz(9000), { limiteMs: 4000 });
  assert.equal(nomes(r).at(-1), 'acabou');
  assert.ok(r.dito.at(-1)[1] <= 5200);
});

test('wav: o arquivo diz o tamanho e a taxa certos, e o começo do som é achado também num que ainda está sendo gravado', () => {
  const b = F.wav(Buffer.from([1, 0, 2, 0]), 44100);
  assert.equal(b.length, 48);
  assert.deepEqual([b.toString('latin1', 0, 4), b.toString('latin1', 8, 16), b.readUInt32LE(4), b.readUInt32LE(24), b.readUInt32LE(28), b.readUInt16LE(34), b.readUInt32LE(40)], ['RIFF', 'WAVEfmt ', 40, 44100, 88200, 16, 4]);
  assert.equal(V.inicioDoSom(b), 44);
  // o do Mac: um bloco JUNK antes do fmt e um FLLR antes do data, com o tamanho do data ainda em zero
  const bloco = (nome, dados) => { const c = Buffer.alloc(8); c.write(nome, 0, 'latin1'); c.writeUInt32LE(nome === 'data' ? 0 : dados.length, 4); return Buffer.concat([c, dados]); };
  const mac = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVE', 'latin1'), bloco('JUNK', Buffer.alloc(28)), bloco('fmt ', Buffer.alloc(16)), bloco('FLLR', Buffer.alloc(100)), bloco('data', Buffer.from([9, 9]))]);
  assert.equal(V.inicioDoSom(mac), mac.length - 2);
  assert.equal(V.inicioDoSom(mac.subarray(0, 60)), -1, 'ainda não chegou');
});

// ---------------------------------------------------------------------------
// Falar
// ---------------------------------------------------------------------------

const DO_SAY = ['Alex                en_US    # Most people recognize me by my voice.', 'Eddy (Portuguese (Brazil)) pt_BR    # Olá! Meu nome é Eddy.', 'Joana               pt_PT    # Olá!', 'Luciana             pt_BR    # Olá! Meu nome é Luciana.', 'Luciana (Enhanced)  pt_BR    # Olá!', ''].join('\n');
const DO_ESPEAK = ['Pty Language       Age/Gender VoiceName          File                 Other Languages', ' 5  pt              --/M      Portuguese_(Portugal) roa/pt               (pt-pt 5)', ' 5  pt-br           --/M      Portuguese_(Brazil) roa/pt-BR            (pt 6)', ' 5  en-us           --/M      English_(America)  gmw/en-US'].join('\n');

test('vozes: a melhor em português do Brasil, pelo nome, por um pedaço dele ou pelo idioma', async () => {
  const mac = await V.vozes(sistemaFalso('darwin', { responder: () => DO_SAY }).c);
  assert.deepEqual(mac.map((v) => `${v.nome}|${v.idioma}`), ['Alex|en-US', 'Eddy (Portuguese (Brazil))|pt-BR', 'Joana|pt-PT', 'Luciana|pt-BR', 'Luciana (Enhanced)|pt-BR']);
  assert.equal(V.escolherVoz(mac).nome, 'Luciana (Enhanced)');
  assert.equal(V.escolherVoz(mac, 'luciana').nome, 'Luciana', 'o nome inteiro vale mais que um pedaço');
  assert.equal(V.escolherVoz(mac, 'joa').nome, 'Joana');
  assert.equal(V.escolherVoz(mac, 'en').nome, 'Alex');
  assert.equal(V.escolherVoz(mac, 'não existe').nome, 'Luciana (Enhanced)');
  assert.equal(V.escolherVoz([{ nome: 'David', idioma: 'en-US' }]), null, 'sem português, fica a do sistema');
  const linux = await V.vozes(sistemaFalso('linux', { tem: ['espeak-ng'], responder: () => DO_ESPEAK }).c);
  assert.equal(V.escolherVoz(linux).nome, 'pt-br', 'no espeak-ng, "pt" sozinho é o de Portugal');
  const windows = await V.vozes(sistemaFalso('win32', { responder: () => '{"nome":"Microsoft Maria Desktop","idioma":"pt-BR","tipo":"sapi"}' }).c);
  assert.deepEqual(windows, [{ nome: 'Microsoft Maria Desktop', idioma: 'pt-BR', tipo: 'sapi' }], 'com uma voz só, o PowerShell não manda uma lista');
  assert.deepEqual(await V.vozes(sistemaFalso('win32', { responder: () => ({ codigo: 1, erro: 'x' }) }).c), []);
});

test('falar: cada sistema com o seu programa, e o texto sempre pela entrada, nunca num argumento nem dentro do script', async () => {
  const mau = '-e "; $(calc) `id` \' ação';
  const casos = [
    ['darwin', { responder: (p) => (p.args.includes('?') ? DO_SAY : '') }, (p) => assert.deepEqual(p.args, ['-v', 'Luciana (Enhanced)', '-r', '270', '-f', '-'])],
    ['linux', { tem: ['espeak-ng'], responder: (p) => (p.args.includes('--voices') ? DO_ESPEAK : '') }, (p) => assert.deepEqual(p.args, ['-v', 'pt-br', '-s', '248', '-b', '1', '--stdin'])],
    ['linux', { tem: ['spd-say'] }, (p) => assert.deepEqual(p.args, ['-w', '-e', '-l', 'pt-BR', '-r', '50'])],
    ['win32', { responder: (p) => (/GetInstalledVoices/.test(p.script) ? '[{"nome":"Microsoft Maria Desktop","idioma":"pt-BR","tipo":"sapi"}]' : '') }, (p) => { assert.match(p.script, /\$s\.SelectVoice\(\$d\.voz\)/); const d = JSON.parse(p.entrada); assert.deepEqual([d.texto, d.voz, d.ritmo], [mau, 'Microsoft Maria Desktop', 4]); }],
    ['android', { env: { PREFIX: '/data/data/com.termux/files/usr' } }, (p) => assert.deepEqual([p.arquivo, ...p.args], ['termux-tts-speak', '-r', '1.5'])],
  ];
  for (const [sistema, o, conferir] of casos) {
    const { c, feitos } = sistemaFalso(sistema, o);
    const r = await V.falar(c, mau, { velocidade: 1.5 });
    assert.equal(r.portugues, true, sistema);
    const p = feitos.at(-1);
    conferir(p);
    assert.ok(p.entrada.includes(sistema === 'win32' ? JSON.stringify(mau).slice(1, -1) : mau), sistema);
    assert.ok(!p.args.some((a) => a.includes('calc')) && !String(p.script || '').includes('calc'), `${sistema}: o texto só vai pela entrada`);
  }
  assert.deepEqual([V.lerVelocidade('1,5'), V.lerVelocidade(''), V.lerVelocidade(9), V.lerVelocidade('x')], [1.5, 1, 2, 1]);
  // gravando num arquivo, no lugar de tocar
  const { c, feitos } = sistemaFalso('darwin', { responder: (p) => (p.args.includes('?') ? DO_SAY : '') });
  await V.falar(c, 'oi', { arquivo: '/x/fala.wav' });
  assert.deepEqual(feitos.at(-1).args.slice(2), ['-o', '/x/fala.wav', '--file-format=WAVE', '--data-format=LEI16@22050', '-f', '-']);
  await assert.rejects(() => V.falar(sistemaFalso('linux', { tem: ['spd-say', 'apt-get'] }).c, 'oi', { arquivo: '/x/f.wav' }), /falta o espeak-ng\. Instale com: sudo apt install espeak-ng/);
  // sem nada para falar, o que instalar; um erro do programa chega em palavras
  await assert.rejects(() => V.falar(sistemaFalso('linux', { tem: ['apt-get'] }).c, 'oi'), /falta um sintetizador de voz\. Instale com: sudo apt install espeak-ng/);
  await assert.rejects(() => V.falar(sistemaFalso('linux', { tem: ['spd-say'], responder: () => ({ codigo: 1, erro: 'sem servidor de som' }) }).c, 'oi'), /não consegui falar: sem servidor de som/);
  assert.deepEqual(await V.falar(sistemaFalso('linux', { tem: [] }).c, '  '), { voz: '', portugues: true }, 'sem texto, não faz nada');
});

test('falante: uma frase de cada vez, na ordem; calar corta a de agora e esquece as da fila; um erro aparece no fim', async () => {
  const feitas = [];
  const f = V.criarFalante(async (frase, { signal }) => { feitas.push(`+${frase}`); await dormir(10); feitas.push(`${signal.aborted ? 'x' : '-'}${frase}`); });
  f.dizer('a'); f.dizer('b');
  assert.equal(f.falando, true);
  await f.esperar();
  assert.deepEqual(feitas, ['+a', '-a', '+b', '-b']);
  assert.equal(f.falando, false);
  f.dizer('c'); f.dizer('d');
  await dormir(2);
  f.calar();
  f.dizer('e');
  await f.esperar();
  assert.deepEqual(feitas.slice(4), ['+c', 'xc', '+e', '-e']);
  const g = V.criarFalante(async () => { throw new Error('sem som'); });
  g.dizer('a');
  await assert.rejects(() => g.esperar(), /sem som/);
  await g.esperar(); // o erro é dito uma vez
});

// ---------------------------------------------------------------------------
// Ouvir
// ---------------------------------------------------------------------------

/** Um microfone de mentira: quem ouve recebe o que o teste mandar. */
function microfoneFalso(opcoes = {}) {
  const m = { abertos: 0, parados: 0, manda: null, acaba: null };
  const { c } = sistemaFalso(opcoes.sistema || 'win32', { tem: ['parec'] });
  m.mic = V.criarMicrofone(c, { abrirMs: 60, ...opcoes, abrir: (_c, o) => { m.abertos += 1; m.taxa = o.taxa; m.manda = o.aoReceber; m.acaba = o.aoAcabar; return { parar() { m.parados += 1; } }; } });
  m.mandar = (pcm, tamanho = 3200) => { for (let i = 0; i < pcm.length; i += tamanho) m.manda(pcm.subarray(i, i + tamanho)); };
  return m;
}

test('microfone: abre no primeiro pedido, avisa quando já dá para falar, devolve a fala e continua aberto para a próxima', async () => {
  const m = microfoneFalso();
  const passos = [];
  let p = m.mic.ouvirFala({ aoAbrir: () => passos.push('abriu'), aoComecar: () => passos.push('começou') });
  await assert.rejects(() => m.mic.ouvirFala(), /já está ouvindo/);
  assert.deepEqual(passos, [], 'abrir o programa não basta: só quando chega som');
  m.mandar(Buffer.concat([quieto(1000), voz(1500), quieto(2000)]));
  const r = await p;
  assert.ok(r.som.length > 1500 * F.BYTES_POR_MS);
  assert.deepEqual(passos, ['abriu', 'começou']);
  // o que chega sem ninguém pedir é jogado fora, e o fim do que a própria IA falou também
  m.mandar(voz(3000));
  p = m.mic.ouvirFala({ esperaMs: 3000 });
  m.mandar(Buffer.concat([voz(240), quieto(4000)]));
  assert.deepEqual(await p, { silencio: true });
  assert.equal(m.abertos, 1);
  m.mic.fechar();
  assert.deepEqual([m.parados, m.mic.aberto], [1, false]);
});

test('microfone: mudo, sem resposta, parado pela pessoa ou fechado sozinho: cada caso com o seu motivo', async () => {
  let m = microfoneFalso();
  let p = m.mic.ouvirFala({ esperaMs: 1000 });
  m.mandar(Buffer.alloc(2000 * F.BYTES_POR_MS));
  await assert.rejects(() => p, (e) => e.codigo === 'mudo' && /Configurações › Privacidade e segurança › Microfone/.test(e.message));
  m = microfoneFalso();
  await assert.rejects(() => m.mic.ouvirFala(), (e) => e.codigo === 'demorou');
  assert.equal(m.parados, 1, 'o que não respondeu não fica aberto');
  p = m.mic.ouvirFala({ esperaMs: 1000 }); // e dá para tentar de novo
  m.mandar(quieto(2000));
  assert.deepEqual(await p, { silencio: true });
  assert.equal(m.abertos, 2);
  const ctrl = new AbortController();
  p = m.mic.ouvirFala({ signal: ctrl.signal });
  ctrl.abort();
  assert.deepEqual(await p, { parado: true });
  p = m.mic.ouvirFala();
  m.acaba(V.erroDoMicrofone(sistemaFalso('linux').c, 'parou'));
  await assert.rejects(() => p, /parou no meio/);
  assert.equal(m.mic.aberto, false);
});

test('microfone: gravar por um tempo certo, ou até a pessoa parar', async () => {
  const m = microfoneFalso({ taxa: 44100 });
  let p = m.mic.gravar(2);
  m.mandar(Buffer.alloc(44100 * 2 * 3, 1), 5000);
  let r = await p;
  assert.equal(m.taxa, 44100);
  assert.deepEqual([r.som.length, r.segundos, r.zerado], [44100 * 2 * 2, 2, false]);
  m.mic.fechar();
  const ctrl = new AbortController();
  p = m.mic.gravar(60, { signal: ctrl.signal });
  m.mandar(Buffer.alloc(44100, 0), 44100);
  ctrl.abort();
  r = await p;
  assert.deepEqual([r.segundos, r.parado, r.zerado], [0.5, true, true]);
});

/** O spawn de mentira: `sair(codigo)`, `som(pedaço)`; nunca abre um programa. */
function spawnFalso() {
  const filhos = [];
  return {
    filhos,
    spawnFn(arquivo, args, o) {
      const f = Object.assign(new EventEmitter(), { arquivo, args, opcoes: o, pid: 999999999, exitCode: null, signalCode: null, stdout: Object.assign(new EventEmitter(), { resume() {} }), stderr: new EventEmitter(), mortes: 0, kill() { f.mortes += 1; } });
      f.sair = (codigo, erro = '') => { if (erro) f.stderr.emit('data', erro); f.exitCode = codigo; f.emit('close', codigo); };
      filhos.push(f);
      return f;
    },
  };
}
test('abrir o som: 16 bits inteiros mesmo com pedaços cortados, o próximo programa quando um falha e o motivo de cada sistema', () => {
  const abrir = (sistema, o = {}) => { const s = spawnFalso(); const r = { recebido: [], erro: null, ...s }; r.som = V.abrirSom(sistemaFalso(sistema, o).c, { spawnFn: s.spawnFn, aoReceber: (p) => r.recebido.push(Buffer.from(p)), aoAcabar: (e) => { r.erro = e; } }); return r; };
  let r = abrir('linux', { tem: ['parec', 'arecord', 'ffmpeg'] });
  assert.deepEqual([r.filhos[0].arquivo, r.filhos[0].args.includes('--rate=16000')], ['/usr/bin/parec', true]);
  r.filhos[0].sair(1, 'Connection refused');
  assert.equal(r.filhos[1].arquivo, '/usr/bin/arecord');
  r.filhos[1].stdout.emit('data', Buffer.from([1, 2, 3]));
  r.filhos[1].stdout.emit('data', Buffer.from([4, 5, 6]));
  assert.deepEqual(Buffer.concat(r.recebido), Buffer.from([1, 2, 3, 4, 5, 6]));
  assert.ok(r.recebido.every((p) => p.length % 2 === 0));
  r.som.parar();
  assert.equal(r.filhos[1].mortes, 1);
  r.filhos[1].sair(null);
  assert.equal(r.erro, null, 'parado por nós: não é um erro');
  // nenhum funciona
  r = abrir('linux', { tem: ['parec'] });
  r.filhos[0].sair(1, 'No such device');
  assert.equal(r.erro.codigo, 'sem-microfone');
  assert.equal(abrir('linux', { tem: ['apt-get'] }).erro.codigo, 'falta-programa');
  // no Windows, o número diz o motivo
  for (const [codigo, motivo] of [[102, 'sem-microfone'], [106, 'sem-microfone'], [101, 'recusado'], [1, 'recusado']]) { r = abrir('win32'); r.filhos[0].sair(codigo); assert.equal(r.erro.codigo, motivo, String(codigo)); }
  r = abrir('win32');
  r.filhos[0].stdout.emit('data', Buffer.alloc(4));
  r.filhos[0].sair(0);
  assert.equal(r.erro.codigo, 'parou');
});

test('abrir o som no Mac: lê o arquivo enquanto ele cresce, e apaga a pasta no fim', async () => {
  const s = spawnFalso();
  const recebido = [];
  const som = V.abrirSom(sistemaFalso('darwin').c, { spawnFn: s.spawnFn, aoReceber: (p) => recebido.push(p), aoAcabar: (e) => assert.fail(e.message) });
  const arquivo = s.filhos[0].args.at(-1).slice(2);
  assert.match(s.filhos[0].args[3], /getppid\(\) === pai/, 'se o gemini-code sair, o gravador percebe e para');
  const w = F.wav(Buffer.alloc(0));
  fs.writeFileSync(arquivo, Buffer.concat([w, Buffer.from([1, 0, 2])]));
  await dormir(150);
  fs.appendFileSync(arquivo, Buffer.from([0, 3, 0]));
  await dormir(150);
  som.parar();
  assert.deepEqual(Buffer.concat(recebido), Buffer.from([1, 0, 2, 0, 3, 0]));
  assert.equal(fs.existsSync(path.dirname(arquivo)), false);
});

test('os programas escritos em C# têm nomes só deles: na mesma sessão do PowerShell, um nome repetido faria o segundo não existir', () => {
  const pasta = path.join(__dirname, '..', 'src', 'pc');
  const todos = fs.readdirSync(pasta).filter((n) => n.endsWith('.js')).flatMap((n) => [...fs.readFileSync(path.join(pasta, n), 'utf8').matchAll(/^public static class (\w+)/gm)].map((m) => m[1]));
  assert.ok(todos.length >= 6, todos.join());
  assert.deepEqual(todos.filter((n, i) => todos.indexOf(n) !== i), []);
});

// ---------------------------------------------------------------------------
// A fala em texto
// ---------------------------------------------------------------------------

const cfg = { ...require('../src/config').loadConfig(), provider: 'gemini', apiKey: 'AI' + 'za' + 'SyFicticio0123456789abcdefghijkl' };

test('ditado: quem transforma em texto, e o pedido ao Gemini com o som inteiro e a chave só no cabeçalho', async () => {
  assert.equal(D.quem({ cfg, env: {} }).onde, 'gemini');
  assert.match(D.quem({ cfg: { ...cfg, apiKey: '' }, env: {} }).motivo, /chave do Gemini/);
  assert.match(D.quem({ cfg: { ...cfg, modoSolo: true }, env: {} }).motivo, /modo solo nada sai deste computador/);
  const pedidos = [];
  const fetchFn = async (url, o) => { pedidos.push({ url: String(url), o }); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ' "Que horas\u202e são?" \n' }] } }] }), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const pcm = voz(500);
  assert.deepEqual(await D.escrever(pcm, { cfg, env: {}, fetchFn }), { texto: 'Que horas são?' });
  const { url, o } = pedidos[0];
  assert.equal(new URL(url).host, 'generativelanguage.googleapis.com');
  assert.ok(!url.includes(cfg.apiKey));
  assert.equal(o.headers['x-goog-api-key'], cfg.apiKey);
  assert.equal(o.redirect, 'error');
  const corpo = JSON.parse(o.body);
  const som = Buffer.from(corpo.contents[0].parts[0].inlineData.data, 'base64');
  assert.deepEqual(som, F.wav(pcm));
  assert.match(corpo.systemInstruction.parts[0].text, /Não responda à pergunta nem faça o pedido/);
  // um erro vira um motivo em palavras; parar, não
  const recusa = async () => new Response(JSON.stringify({ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' } }), { status: 400 });
  const r = await D.escrever(pcm, { cfg, env: {}, fetchFn: recusa });
  assert.match(r.motivo, /^não consegui passar a fala para texto: /);
  assert.ok(!JSON.stringify(r).includes(cfg.apiKey));
  const ctrl = new AbortController();
  const p = D.escrever(pcm, { cfg, env: {}, signal: ctrl.signal, fetchFn: (_u, x) => new Promise((_r, nao) => { x.signal.addEventListener('abort', () => nao(new Error('aborted'))); }) });
  ctrl.abort();
  assert.equal((await p).parado, true);
});

test('ditado: com o Whisper neste computador, o som não sai dele e o arquivo temporário some', async () => {
  const modelo = path.join(casa, 'modelo.bin');
  fs.writeFileSync(modelo, 'x');
  const audio = require('../src/audio');
  const processo = require('../src/processoComPrazo');
  const antes = [audio.acharPrograma, processo.rodarComPrazo];
  const pcm = voz(300);
  let visto;
  let volta = { abriu: true, codigo: 0, saida: '\n [Música]\n' };
  audio.acharPrograma = () => '/usr/bin/whisper-cli';
  processo.rodarComPrazo = async (programa, args) => { visto = { programa, args, som: fs.readFileSync(args[args.indexOf('-f') + 1]) }; return volta; };
  const fetchFn = () => assert.fail('nada sai daqui');
  const o = { cfg: { ...cfg, modoSolo: true }, env: { GEMINI_CODE_WHISPER_MODEL: modelo }, fetchFn };
  try {
    assert.equal(D.quem(o).onde, 'aqui', 'vale também no modo solo');
    assert.deepEqual(await D.escrever(pcm, o), { texto: '' }, 'só um som, nenhuma palavra');
    assert.deepEqual(visto.som, F.wav(pcm));
    assert.equal(fs.existsSync(visto.args[visto.args.indexOf('-f') + 1]), false);
    volta = { abriu: true, codigo: 0, saida: ' Olá, mundo.\n' };
    assert.deepEqual(await D.escrever(pcm, o), { texto: 'Olá, mundo.' });
    volta = { abriu: true, codigo: 3, saida: '', erro: 'failed to load model /home/x/modelo.bin' };
    assert.match((await D.escrever(pcm, o)).motivo, /confira o modelo em GEMINI_CODE_WHISPER_MODEL/);
  } finally { [audio.acharPrograma, processo.rodarComPrazo] = antes; }
});

test('ditado: fica só o que foi dito', () => {
  for (const [veio, fica] of [['[nada]', ''], ['(risos) [aplausos]', ''], ['♪ la la ♪', ''], ['“Oi.”', 'Oi.'], ['compre (hoje) pão', 'compre (hoje) pão'], ['a\u0007b\u200b\n', 'a b'], [null, '']]) assert.equal(D.limpar(veio), fica, JSON.stringify(veio));
  assert.equal(D.limpar('a'.repeat(9000)).length, D.MAX_TEXTO);
});
