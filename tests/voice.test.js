// tests/voice.test.js — a voz do terminal (src/voice/): o que dá para fazer em cada aparelho, ouvir uma vez, falar sem nunca
// derrubar quem chamou e os comandos "gemini-code voice ...".
// Num celular de verdade o Termux:API existe: GEMINI_CODE_FORCE_NO_TERMUX_API deixa o teste igual em qualquer máquina.
'use strict';

process.env.GEMINI_CODE_FORCE_NO_TERMUX_API = '1';
const fs = require('fs');
const os = require('os');
const path = require('path');
const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-voice-'));
process.env.HOME = casa;
process.env.USERPROFILE = casa;

const test = require('node:test');
const assert = require('node:assert/strict');
const voice = require('../src/voice/voice');
const comandos = require('../src/voice/comandos');
const V = require('../src/pc/voz');
const config = require('../src/config');
const { sistemaFalso } = require('./pcFalso');
test.after(() => fs.rmSync(casa, { recursive: true, force: true }));

const SEM_CHAVE = { ...config.loadConfig(), provider: 'gemini', apiKey: '' };
const COM_CHAVE = { ...SEM_CHAVE, apiKey: 'AI' + 'za' + 'SyFicticio0123456789abcdefghijkl' };
const env = {};

test('podeOuvir: onde se ouve, quem transforma em texto e, quando não dá, o que falta', () => {
  const linux = sistemaFalso('linux', { tem: ['parec'] }).c;
  assert.deepEqual(voice.podeOuvir({ c: linux, cfg: COM_CHAVE, env }), { ok: true, onde: 'computador', para: 'gemini' });
  assert.match(voice.podeOuvir({ c: linux, cfg: SEM_CHAVE, env }).falta, /chave do Gemini.*ou do Whisper/);
  assert.match(voice.podeOuvir({ c: linux, cfg: { ...COM_CHAVE, modoSolo: true }, env }).falta, /modo solo/);
  assert.match(voice.podeOuvir({ c: sistemaFalso('linux', { tem: ['apt-get'] }).c, cfg: COM_CHAVE, env }).falta, /falta um programa de gravação\. Instale com: sudo apt install pulseaudio-utils/);
  for (const s of ['win32', 'darwin']) assert.equal(voice.podeOuvir({ c: sistemaFalso(s, { tem: [] }).c, cfg: COM_CHAVE, env }).ok, true, `${s}: nada para instalar`);
  assert.match(voice.podeOuvir({ c: sistemaFalso('android', { env: { PREFIX: '/data/data/com.termux/files/usr' } }).c, cfg: COM_CHAVE, env }).falta, /pkg install termux-api/);
  assert.throws(() => voice.criarOuvinte({ c: linux, cfg: SEM_CHAVE }), (e) => /chave do Gemini/.test(e.paraPessoa));
});

test('criarOuvinte: a fala vira texto; o silêncio, a parada e cada erro voltam do jeito que a tela precisa', async () => {
  const { c } = sistemaFalso('linux', { tem: ['parec'] });
  const criar = V.criarMicrofone;
  const ditado = require('../src/ditado');
  const escrever = ditado.escrever;
  let proximo;
  let texto = { texto: 'olá' };
  V.criarMicrofone = () => ({ ouvirFala: async (o) => { if (o.aoAbrir) o.aoAbrir(); if (proximo instanceof Error) throw proximo; return proximo; }, fechar() {} });
  ditado.escrever = async () => texto;
  try {
    const o = voice.criarOuvinte({ c, cfg: COM_CHAVE });
    const passos = [];
    proximo = { som: Buffer.alloc(10) };
    assert.deepEqual(await o.ouvir({ aoAbrir: () => passos.push('abriu'), aoEntender: () => passos.push('entendendo') }), { texto: 'olá' });
    assert.deepEqual(passos, ['abriu', 'entendendo']);
    texto = { texto: '' };
    assert.deepEqual(await o.ouvir(), { silencio: true }, 'havia som, mas nenhuma palavra');
    texto = { motivo: 'não consegui passar a fala para texto: sem internet' };
    await assert.rejects(() => o.ouvir(), (e) => e.texto === true && /sem internet/.test(e.paraPessoa));
    proximo = { parado: true };
    assert.deepEqual(await o.ouvir(), { parado: true });
    proximo = V.erroDoMicrofone(c, 'parou', 'pa_context_connect: segredo do sistema');
    await assert.rejects(() => o.ouvir(), (e) => e.paraPessoa === 'o microfone parou no meio.' && !e.paraPessoa.includes('segredo'));
  } finally { V.criarMicrofone = criar; ditado.escrever = escrever; }
});

test('falar: a voz e a velocidade escolhidas; sem português, avisa uma vez só', async () => {
  const { c, feitos } = sistemaFalso('darwin', { responder: (p) => (p.args.includes('?') ? 'Samantha            en_US    # Hello\n' : '') });
  const r = await voice.falar('oi', { c, cfg: { vozDoComputador: '', velocidadeDaVoz: 1 } });
  assert.match(r.aviso, /baixe a Luciana/);
  assert.equal((await voice.falar('oi', { c, cfg: { vozDoComputador: '', velocidadeDaVoz: 2 } })).aviso, undefined);
  assert.deepEqual(feitos.at(-1).args, ['-r', '360', '-f', '-']);
  await voice.falar('oi', { c, cfg: { vozDoComputador: 'Samantha', velocidadeDaVoz: 1 } });
  assert.deepEqual(feitos.at(-1).args, ['-v', 'Samantha', '-f', '-']);
});

test('speak: sem voz no aparelho, escreve o que diria e não lança', async () => {
  const { erroOriginal, logs } = { erroOriginal: console.log, logs: [] };
  const falar = V.falar;
  V.falar = async () => { throw new Error('sem saída de som.'); };
  console.log = (t) => logs.push(t);
  try { assert.deepEqual(await voice.speak('teste'), { falou: false }); } finally { console.log = erroOriginal; V.falar = falar; }
  assert.match(logs.join('\n'), /não consegui falar/);
  assert.match(logs.join('\n'), /\(diria\): teste/);
});

test('gemini-code voice: escolher a voz e a velocidade, falar, ouvir e responder', async () => {
  const antes = { ...voice };
  const falados = [];
  const saida = [];
  const log = console.log;
  voice.vozes = async () => [{ nome: 'Luciana', idioma: 'pt-BR' }, { nome: 'Samantha', idioma: 'en-US' }];
  voice.speak = async (t) => { falados.push(t); return { falou: true }; };
  voice.podeOuvir = () => ({ ok: true, onde: 'computador', para: 'gemini' });
  voice.listen = async ({ aoAbrir }) => { aoAbrir(); return 'que dia é hoje?'; };
  const textos = (r) => r.linhas.map((l) => l.texto).join('\n');
  try {
    assert.match(textos(await comandos.executar([])), /gemini-code voice say/);
    assert.match(textos(await comandos.executar(['vozes', 'pt'])), /→ Luciana \(pt-BR\)\n1 voz/);
    assert.equal((await comandos.executar(['usar', 'sam'])).codigo, undefined);
    assert.equal(config.loadConfig().vozDoComputador, 'Samantha');
    assert.equal((await comandos.executar(['usar', 'ninguém'])).codigo, 1);
    assert.equal(config.loadConfig().vozDoComputador, 'Samantha', 'uma voz que não existe não muda nada');
    await comandos.executar(['usar', 'auto']);
    assert.equal(config.loadConfig().vozDoComputador, '');
    assert.match(textos(await comandos.executar(['velocidade', '1,3'])), /1,3/);
    assert.equal(config.loadConfig().velocidadeDaVoz, 1.3);
    for (const v of ['3', '0', 'rápido', '']) assert.equal((await comandos.executar(['velocidade', v])).codigo, 1, v);
    await comandos.executar(['say', 'oi', 'gente', '--velocidade', '1.5']);
    assert.deepEqual(falados, ['oi gente']);
    console.log = (t) => saida.push(t);
    const pedidos = [];
    await comandos.executar(['listen'], { responder: async (t) => { pedidos.push(t); return `**Hoje** é quinta. ${'Mais uma frase. '.repeat(100)}`; } });
    await comandos.executar(['listen', '--so-texto'], { responder: async () => assert.fail('não era para responder') });
    console.log = log;
    assert.deepEqual(pedidos, ['que dia é hoje?']);
    assert.match(falados[1], /^Hoje é quinta\. /, 'sem os sinais do Markdown');
    assert.match(falados[1], /Mais uma frase\. O resto está na tela\.$/, 'uma resposta comprida termina numa frase inteira');
    assert.ok(falados[1].length < 960);
    assert.deepEqual(saida, ['Você disse: que dia é hoje?', 'que dia é hoje?']);
    voice.listen = async () => '';
    assert.equal((await comandos.executar(['listen'])).codigo, 1);
    assert.equal((await comandos.executar(['cantar'])).codigo, 1);
  } finally { console.log = log; Object.assign(voice, antes); }
});
