'use strict';
// v0.104.0: "Minha voz" (src/vozClonada.js) com a ElevenLabs e o Gemini simulados: a frase com o código sorteado, a
// conferência da autorização (sem ela nada vai para a ElevenLabs), a voz guardada no aparelho e apagada lá e aqui, o MP3
// marcado como sintético, a chave que nunca volta, as rotas do site e que a voz não é ferramenta do agente nem do zap.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-voz-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../src/vozClonada');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// montada aqui (uma chave falsa escrita inteira acende o scanner de segredos do próprio projeto)
const CHAVE = ['sk_', 'teste0123456789abcdef0123456789abcdef'].join('');
const AUDIO = Buffer.alloc(V.MIN_AUDIO + 10, 7);
const MP3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(400, 1)]);

function elevenFalsa({ add = () => ({ status: 200, json: { voice_id: 'abcDEF123456' } }), tts = () => ({ status: 200, corpo: MP3 }), del = () => ({ status: 200, json: {} }) } = {}) {
  const pedidos = [];
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    pedidos.push({ url: String(url), metodo: init.method, chave: init.headers['xi-api-key'], redirect: init.redirect, corpo: init.body });
    let r;
    if (u.pathname === '/v1/voices/add') r = add(init);
    else if (u.pathname.startsWith('/v1/text-to-speech/')) r = tts(init);
    else if (init.method === 'DELETE') r = del(init);
    else r = { status: 404, json: {} };
    const corpo = r.corpo || Buffer.from(JSON.stringify(r.json || {}));
    return new Response(corpo, { status: r.status });
  };
  return { fetchFn, pedidos };
}

function servico({ transcricao = (f) => f, agora = () => 1000, eleven = elevenFalsa(), codigo = '4821', dir } = {}) {
  const armazem = V.criarArmazem(dir || fs.mkdtempSync(path.join(HOME, 'voz-')));
  let ultimaFrase = '';
  const s = V.criarServico({
    armazem, fetchFn: eleven.fetchFn, chave: () => CHAVE, agora, sortear: () => codigo,
    transcreverFn: async () => transcricao(ultimaFrase),
  });
  const novaFrase = s.novaFrase;
  s.novaFrase = (nome) => { const r = novaFrase(nome); ultimaFrase = r.frase; return r; };
  return { s, armazem, eleven };
}

test('a frase: o nome limpo e o código falado algarismo por algarismo; o sorteio dá 4 algarismos', () => {
  assert.equal(V.fraseDeAutorizacao('Neto', '4821'), 'Eu, Neto, autorizo o Gemini Code a criar uma cópia da minha própria voz. O meu código é quatro, oito, dois, um.');
  assert.equal(V.fraseDeAutorizacao('<b>x</b>1', '0000'), 'Eu, bxb, autorizo o Gemini Code a criar uma cópia da minha própria voz. O meu código é zero, zero, zero, zero.');
  assert.match(V.sortearCodigo(), /^\d{4}$/);
});

test('a conferência: aceita o código falado ou em algarismos, recusa sem o código, fora de ordem ou sem o "autorizo"', () => {
  const ok = (t) => V.conferirAutorizacao(t, '4821').ok;
  assert.equal(ok('Eu, Neto, autorizo o Gemini Code a criar uma cópia da minha própria voz. O meu código é 4, 8, 2, 1.'), true);
  assert.equal(ok('eu autorizo a criar uma copia da minha propria voz o meu codigo e quatro oito dois um'), true);
  assert.equal(ok('Autorizo uma cópia da minha voz. Código 4821.'), true);
  assert.equal(V.conferirAutorizacao('autorizo minha própria voz código 4812', '4821').motivo, 'não ouvi o código certo na gravação');
  assert.equal(V.conferirAutorizacao('minha própria voz código 4821', '4821').motivo, 'não ouvi o "autorizo" da frase');
  assert.equal(V.conferirAutorizacao('autorizo código 4821', '4821').motivo, 'não ouvi o "minha própria voz" da frase');
  assert.equal(V.conferirAutorizacao('autorizo minha voz 4821', 'abcd').ok, false);
  assert.equal(V.conferirAutorizacao(null, '4821').ok, false);
});

test('o MP3 sai com a etiqueta de sintético (ID3); uma etiqueta que já vinha é trocada', () => {
  const m = V.marcarSintetico(MP3, { quando: new Date('2026-12-19T12:00:00Z') });
  assert.equal(m.toString('latin1', 0, 3), 'ID3');
  const t = ((m[6] & 0x7f) << 21) | ((m[7] & 0x7f) << 14) | ((m[8] & 0x7f) << 7) | (m[9] & 0x7f);
  const tag = m.subarray(10, 10 + t);
  for (const q of ['TIT2', 'TPE1', 'COMM', 'TXXX']) assert.ok(tag.includes(Buffer.from(q, 'latin1')), q);
  assert.ok(tag.includes(Buffer.from('AI_GENERATED', 'utf16le')));
  assert.ok(tag.includes(Buffer.from('Voz sintética gerada por IA', 'utf16le')));
  assert.deepEqual(m.subarray(10 + t), MP3, 'o áudio fica igual depois da etiqueta');
  const duas = V.marcarSintetico(m);
  assert.equal(duas.length, m.length, 'não empilha duas etiquetas');
});

test('copiar: sem frase, frase vencida, áudio curto ou de outro tipo: recusado e nada vai para a ElevenLabs', async () => {
  let agora = 1000;
  const { s, eleven } = servico({ agora: () => agora });
  await assert.rejects(s.clonar({ audio: AUDIO, mime: 'audio/webm' }), /frase de autorização venceu/);
  s.novaFrase('Neto');
  agora += V.PRAZO_FRASE_MS + 1;
  await assert.rejects(s.clonar({ audio: AUDIO, mime: 'audio/webm' }), /venceu/);
  s.novaFrase('Neto');
  await assert.rejects(s.clonar({ audio: Buffer.alloc(100), mime: 'audio/webm' }), /curta demais/);
  await assert.rejects(s.clonar({ audio: AUDIO, mime: 'video/mp4' }), /formato de gravação não aceito/);
  await assert.rejects(s.clonar({ audio: Buffer.alloc(V.MAX_AUDIO + 1), mime: 'audio/webm' }), /passou de 6 MB/);
  assert.equal(eleven.pedidos.length, 0);
});

test('copiar: a transcrição sem o código não copia (e a frase não vale de novo); com o código, copia e guarda no aparelho', async () => {
  const ruim = servico({ transcricao: () => 'oi tudo bem, isso aqui é outra pessoa falando' });
  ruim.s.novaFrase('Neto');
  await assert.rejects(ruim.s.clonar({ audio: AUDIO, mime: 'audio/webm' }), (e) => { assert.equal(e.status, 422); assert.match(e.message, /não copiei a voz: não ouvi o "autorizo"/); return true; });
  assert.equal(ruim.eleven.pedidos.length, 0, 'nada foi para a ElevenLabs');
  await assert.rejects(ruim.s.clonar({ audio: AUDIO, mime: 'audio/webm' }), /venceu/, 'uma frase, uma tentativa');

  const bom = servico();
  bom.s.novaFrase('Neto');
  const r = await bom.s.clonar({ audio: AUDIO, mime: 'audio/webm;codecs=opus' });
  assert.equal(r.ok, true);
  const p = bom.eleven.pedidos[0];
  assert.equal(p.url, 'https://api.elevenlabs.io/v1/voices/add');
  assert.equal(p.chave, CHAVE);
  assert.equal(p.redirect, 'error');
  assert.ok(p.corpo instanceof FormData);
  assert.equal(p.corpo.get('files').size, AUDIO.length);
  assert.match(p.corpo.get('name'), /Minha voz \(Gemini Code\) - Neto/);
  const v = bom.armazem.ler();
  assert.equal(v.voiceId, 'abcDEF123456');
  assert.equal(v.autorizacao.codigo, '4821');
  assert.match(v.autorizacao.transcricao, /autorizo/);
  assert.ok(fs.existsSync(path.join(bom.armazem.dir, 'autorizacao.webm')), 'a gravação da autorização fica guardada como prova');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(bom.armazem.dir, 'voz.json')).mode & 0o777, 0o600);
  assert.ok(!fs.readFileSync(path.join(bom.armazem.dir, 'voz.json'), 'utf8').includes(CHAVE), 'a chave não fica no arquivo');
  bom.s.novaFrase('Neto');
  await assert.rejects(bom.s.clonar({ audio: AUDIO, mime: 'audio/webm' }), /já tem uma voz copiada/);
});

test('falar: o MP3 marcado; texto vazio, longo ou sem voz copiada é recusado; os erros da ElevenLabs em português', async () => {
  const { s, eleven } = servico();
  await assert.rejects(s.falar('oi'), /ainda não copiou/);
  s.novaFrase('Neto');
  await s.clonar({ audio: AUDIO, mime: 'audio/webm' });
  const mp3 = await s.falar('Olá, tudo bem?');
  assert.equal(mp3.toString('latin1', 0, 3), 'ID3');
  const p = eleven.pedidos.at(-1);
  assert.equal(p.url, 'https://api.elevenlabs.io/v1/text-to-speech/abcDEF123456?output_format=mp3_44100_128');
  assert.deepEqual(JSON.parse(p.corpo), { text: 'Olá, tudo bem?', model_id: V.MODELO_TTS });
  await assert.rejects(s.falar('   '), /escreva o que a voz vai falar/);
  await assert.rejects(s.falar('a'.repeat(V.MAX_TEXTO + 1)), /no máximo 1000/);
  assert.equal(V.erroDaElevenLabs(401, {}), 'a ElevenLabs recusou a chave (confira se copiou inteira)');
  assert.match(V.erroDaElevenLabs(400, { detail: { status: 'can_not_use_instant_voice_cloning', message: 'upgrade' } }), /plano .* não inclui clonar voz/);
  assert.match(V.erroDaElevenLabs(429, {}), /créditos ou o limite/);
});

test('apagar: lá e aqui; se lá já não existe (404) apaga aqui; outro erro lá não apaga nada aqui', async () => {
  let resposta = { status: 500, json: { detail: 'x' } };
  const { s, armazem, eleven } = servico({ eleven: elevenFalsa({ del: () => resposta }) });
  s.novaFrase('Neto');
  await s.clonar({ audio: AUDIO, mime: 'audio/webm' });
  await assert.rejects(s.apagar(), /não consegui apagar lá na ElevenLabs/);
  assert.ok(armazem.ler(), 'continua aqui');
  resposta = { status: 404, json: {} };
  assert.deepEqual(await s.apagar(), { ok: true, tinha: true });
  assert.equal(armazem.ler(), null);
  assert.ok(!fs.existsSync(armazem.dir));
  assert.equal(eleven.pedidos.filter((p) => p.metodo === 'DELETE')[0].url, 'https://api.elevenlabs.io/v1/voices/abcDEF123456');
});

test('a chave: do ambiente ou do cofre (só para api.elevenlabs.io); sem ela, a dica de como guardar', () => {
  const antes = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  try {
    assert.equal(V.chaveDaElevenLabs({ cofre: () => ({ usar: () => ({ ELEVENLABS_API_KEY: CHAVE }), hostsDe: () => ['api.elevenlabs.io'] }) }), CHAVE);
    assert.throws(() => V.chaveDaElevenLabs({ cofre: () => ({ usar: () => ({ ELEVENLABS_API_KEY: CHAVE }), hostsDe: () => ['outro.com'] }) }), /não está liberada para api\.elevenlabs\.io/);
    assert.throws(() => V.chaveDaElevenLabs({ cofre: () => ({ usar: () => { throw Object.assign(new Error('x'), { code: 'FALTA' }); } }) }), /gemini-code segredos guardar ELEVENLABS_API_KEY --hosts api\.elevenlabs\.io/);
    assert.throws(() => V.chaveDaElevenLabs({ cofre: () => ({ usar: () => { throw Object.assign(new Error('x'), { code: 'TRANCADO' }); } }) }), /cofre está trancado/);
    process.env.ELEVENLABS_API_KEY = ` ${CHAVE} `;
    assert.equal(V.chaveDaElevenLabs({ cofre: () => { throw new Error('não deveria abrir o cofre'); } }), CHAVE);
  } finally {
    if (antes === undefined) delete process.env.ELEVENLABS_API_KEY; else process.env.ELEVENLABS_API_KEY = antes;
  }
});

test('o site: as rotas de /api/voz/ (a chave nunca volta) e a página Minha voz', async (t) => {
  const { s } = servico();
  const site = require('../src/site/servidor');
  const srv = site.criarServidorSite({ chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }), voz: s });
  await new Promise((r) => srv.servidor.listen(0, '127.0.0.1', r));
  t.after(() => srv.servidor.close());
  const base = `http://127.0.0.1:${srv.servidor.address().port}`;
  const post = (c, corpo) => fetch(`${base}/api/voz/${c}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${srv.token}` }, body: JSON.stringify(corpo) });
  assert.equal((await fetch(`${base}/minha-voz`)).status, 200);
  assert.equal((await fetch(`${base}/api/voz/estado`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401, 'sem a chave da página');
  let r = await post('estado', {});
  const estado = await r.text();
  assert.ok(!estado.includes(CHAVE));
  assert.equal(JSON.parse(estado).clonada, false);
  r = await post('frase', { nome: 'Neto' });
  assert.match((await r.json()).frase, /^Eu, Neto, autorizo/);
  r = await post('clonar', { audio: AUDIO.toString('base64'), tipo: 'audio/webm' });
  assert.equal(r.status, 200, await r.clone().text());
  r = await post('falar', { texto: 'Oi' });
  const j = await r.json();
  assert.equal(j.sintetico, true);
  assert.equal(Buffer.from(j.audio, 'base64').toString('latin1', 0, 3), 'ID3');
  r = await post('clonar', { audio: AUDIO.toString('base64'), tipo: 'audio/webm' });
  assert.equal(r.status, 409);
  assert.equal((await post('apagar', {})).status, 200);
});

test('não é ferramenta do agente nem do modo zap: nenhuma ferramenta usa a voz copiada', () => {
  const pasta = path.join(__dirname, '..', 'src', 'tools');
  for (const f of fs.readdirSync(pasta)) {
    const t = fs.readFileSync(path.join(pasta, f), 'utf8');
    assert.ok(!/vozClonada|elevenlabs/i.test(t), `${f} não pode usar a voz copiada`);
  }
  const zap = require('../src/zap/servico');
  assert.deepEqual(zap.FERRAMENTAS_CRIACAO, ['imagem', 'model3d', 'musica']);
  assert.ok(!/vozClonada|elevenlabs/i.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'zap', 'servico.js'), 'utf8')));
});
