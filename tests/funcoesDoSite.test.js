'use strict';
// v0.110.0: as funções que só existiam no celular e agora rodam direto na versão web: as ferramentas grandes do chat
// (web-extras.js), "Minha voz" (web-voz.js) e os dois apps de estudo (src/web/estudoNaWeb.js). O que precisa valer:
//   - nada pago sem a pergunta com o preço, e a resposta "não" não faz pedido nenhum;
//   - a chave só existe enquanto o pedido corre, só vai para o Google e nunca aparece no resultado;
//   - o disco de mentira do vídeo é só da família "extras/": para os outros módulos, o "fs" continua recusando;
//   - a voz só é copiada com a frase e o código certos, e a ElevenLabs não recebe nada antes disso;
//   - o telefone nunca envia; os slides não executam o que a IA escreveu; os apps de estudo não têm script no HTML.
/* global atob, btoa */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const wc = require('../src/webCommands');

const WEB = path.join(__dirname, '..', 'src', 'web', 'publico');
const SITE = path.join(__dirname, '..', 'src', 'site', 'publico');
const ler = (n) => fs.readFileSync(path.join(WEB, n), 'utf8');
const ARQUIVOS = wc.arquivosDaWeb();
const CHAVE = `AIza${'x'.repeat(35)}`;
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40, 7)]);
const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const normal = (x) => JSON.parse(JSON.stringify(x));

function navegador({ fetchFn = async () => json({}, 404), semRede = false, transcricao = '', dados = new Map() } = {}) {
  const pedidos = [];
  const janela = {
    GeminiErros: require('../src/site/publico/gemini-erros-nucleo'), GeminiImagem: require('../src/site/publico/imagem-nucleo'), MarkdownNucleo: require('../src/site/publico/markdown-nucleo'),
    crypto: require('crypto').webcrypto, chaveEmUso: 0,
    fetch: async (u, o) => { pedidos.push({ url: String(u), o }); return fetchFn(String(u), o || {}); },
  };
  janela.window = janela;
  janela.GeminiWebBase = {
    cofre: { usarChave: async (fn) => fn(CHAVE), estado: async () => ({ guardada: true, trancado: false }) },
    dados: {
      ler: async (k) => dados.get(k), guardar: async (k, v) => { dados.set(k, structuredClone(v)); },
      guardarBinario: async (k, v) => { dados.set(k, v); }, apagar: async (k) => { dados.delete(k); },
    },
    perguntarUmaVez: async (...a) => { janela.perguntou = a; return typeof transcricao === 'function' ? { texto: transcricao() } : { texto: transcricao }; },
  };
  const tags = [];
  const ctx = vm.createContext({
    window: janela, console, setTimeout, clearTimeout, structuredClone, Response, URL, AbortSignal, AbortController, TextEncoder, TextDecoder, Proxy, Blob, FormData, atob, btoa, ArrayBuffer, Uint8Array, DataView, // (os do Response daqui)
    document: { createElement: (nome) => ({ nome }), head: { append(el) {
      tags.push(el.src);
      setTimeout(() => {
        if (semRede) { el.onerror(); return; }
        const nome = el.src.slice(1);
        if (ARQUIVOS[nome] !== undefined) vm.runInContext(String(ARQUIVOS[nome]), ctx);
        for (const g of ['DescricaoNucleo', 'MusicaNucleo', 'EfeitosNucleo', 'TreinoNucleo']) if (ctx[g]) janela[g] = ctx[g];
        el.onload();
      }, 0);
    } } },
  });
  const rodar = (codigo) => { vm.runInContext(codigo, ctx); for (const g of ['GeminiModulos', 'GeminiNode']) { if (ctx[g]) janela[g] = ctx[g]; else if (janela[g]) ctx[g] = janela[g]; } };
  rodar(ler('modulos-web.js'));
  rodar(ler('node-web.js'));
  return { janela, ctx, pedidos, tags, dados, rodar };
}
function chat(o) {
  const n = navegador(o);
  n.rodar(ARQUIVOS['ferramentas-web.js']);
  n.rodar(ler('web-extras.js'));
  return { ...n, X: n.janela.GeminiWebExtras };
}

test('as declarações: as do celular sem o que a web não faz, e só as que a web roda', () => {
  const { X, tags } = chat();
  const d = normal(X.declaracoes());
  assert.deepEqual(d.map((x) => x.name).sort(), [...X.NOMES].sort());
  const de = (n) => d.find((x) => x.name === n);
  assert.ok(!de('musica').parameters.properties.acao.enum.includes('analisar'));
  assert.ok(!('salvar' in de('musica').parameters.properties) && !('arquivo' in de('musica').parameters.properties));
  assert.ok(!de('futebol').parameters.properties.acao.enum.includes('registrar'));
  assert.ok(!de('academia').parameters.properties.acao.enum.includes('progresso'));
  assert.match(de('video').description, /PAGO/);
  assert.match(de('telefone').description, /NÃO envia/);
  assert.deepEqual(tags, [], 'nada é baixado só para declarar');
});

test('futebol, academia, telefone e golpe: a conta do celular, baixada na primeira vez; sem internet, um erro claro', async () => {
  const { X, tags, pedidos } = chat();
  assert.match(await X.rodar('futebol', { acao: 'treino', idade: 12, minutos: 60, jogadores: 14, tema: 'passe' }), /^## Treino/);
  assert.match(await X.rodar('futebol', { acao: 'carga' }), /precisa das "sessoes"/);
  assert.match(await X.rodar('academia', { acao: 'exercicios', grupo: 'peito' }), /^- \*\*/);
  assert.equal(tags.filter((t) => t === '/extras-web.js').length, 1, 'uma vez só');
  const zap = await X.rodar('telefone', { por: 'whatsapp', para: '11 98765-4321', texto: 'Oi & tchau' });
  assert.match(zap, /https:\/\/wa\.me\/5511987654321\?text=Oi%20%26%20tchau/);
  assert.match(zap, /Quem envia é a pessoa/);
  assert.match(await X.rodar('telefone', { por: 'sms', para: 'abc' }), /^Erro: /);
  assert.match(await X.rodar('golpe', { texto: 'Oi mãe, troquei de número, faz um pix urgente de 900 reais' }), /^TEM CARA DE GOLPE/);
  assert.match(await X.rodar('golpe', { texto: 'https://xn--ita-wla.com-seguro.top/login' }), /letras especiais/);
  assert.equal(pedidos.length, 0, 'nada disso sai do navegador');
  assert.match(await X.rodar('rm', {}), /^Erro: /);
  const sem = chat({ semRede: true });
  assert.match(await sem.X.rodar('futebol', { acao: 'treino' }), /^Erro: essa ferramenta não carregou/);
});

test('o vídeo com IA: a pergunta tem o preço; "não" não pede nada; "sim" pede ao Google e entrega o MP4; a chave não fica', async () => {
  const google = async (u) => {
    if (u.endsWith('/interactions')) return json({ id: 'v1_abcdef123', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', uri: 'https://generativelanguage.googleapis.com/v1beta/files/xyz:download?alt=media' }] }] });
    if (u.endsWith('/files/xyz')) return json({ name: 'files/xyz', state: 'ACTIVE' });
    return new Response(MP4, { status: 200 });
  };
  const { X, pedidos, janela } = chat({ fetchFn: google });
  const perguntas = [];
  const args = { acao: 'gerar', descricao: 'um gato na praia', segundos: 5 };
  const nao = await X.rodar('video', args, { perguntar: async (q) => { perguntas.push(q); return 'n'; } });
  assert.match(perguntas[0], /US\$ 0,35/);
  assert.match(nao.texto, /não quis/);
  assert.equal(pedidos.length, 0);
  const r = await X.rodar('video', args, { perguntar: async () => 's' });
  assert.equal(Buffer.compare(Buffer.from(r.arquivos[0].bytes), MP4), 0);
  assert.equal(r.arquivos[0].video, true);
  assert.equal(JSON.parse(pedidos[0].o.body).model, 'gemini-omni-1.2-flash');
  for (const p of pedidos) { assert.equal(new URL(p.url).hostname, 'generativelanguage.googleapis.com'); assert.equal(p.o.headers['x-goog-api-key'], CHAVE); assert.notEqual(p.o.redirect, 'manual', 'o navegador não deixa ler um redirecionamento'); }
  assert.ok(!r.texto.includes(CHAVE));
  assert.equal(janela.GeminiModulos.carregar('extras/config.js').loadConfig().apiKey, '', 'a chave some quando o pedido acaba');
  assert.equal(janela.GeminiModulos.carregar('extras/disco.js').size, 0, 'e o disco de mentira fica vazio');
  assert.throws(() => janela.GeminiModulos.carregar('fs').writeFileSync('/x', 'y'), /não existe na versão web/, 'só a família "extras/" tem o disco');
});

test('um vídeo que o Google cobrou e não chegou diz como recuperar; uma recusa vira um erro sem a chave', async () => {
  const semCota = chat({ fetchFn: async () => json({ error: { code: 429, message: `limit: 0 ${CHAVE}`, status: 'RESOURCE_EXHAUSTED' } }, 429) });
  const e = await semCota.X.rodar('video', { acao: 'gerar', descricao: 'x' }, { perguntar: async () => 's' });
  assert.match(e.texto, /^Erro: /);
  assert.ok(!e.texto.includes(CHAVE));
  assert.equal(semCota.pedidos.length, 1, 'não insiste sozinho num pedido pago');
  const perdido = chat({ fetchFn: async (u) => (u.endsWith('/interactions') ? json({ id: 'v1_abcdef123', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', uri: 'https://outro.example/v.mp4' }] }] }) : json({}, 404)) });
  const f = await perdido.X.rodar('video', { acao: 'gerar', descricao: 'x' }, { perguntar: async () => 's' });
  assert.match(f.texto, /^Erro: /);
  assert.ok(perdido.pedidos.every((p) => !p.url.includes('outro.example')), 'um endereço de fora nunca é baixado');
});

test('a música: compor e o efeito saem em WAV sem internet; o instrumental pergunta com o preço', async () => {
  const mp3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413), Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413)]);
  const { X, pedidos } = chat({ fetchFn: async () => json({ id: 'v1_m', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/mpeg', data: mp3.toString('base64') }] }] }) });
  const m = await X.rodar('musica', { acao: 'compor', estilo: 'lofi', compassos: 2 });
  assert.equal(Buffer.from(m.arquivos[0].bytes).toString('latin1', 0, 4), 'RIFF');
  assert.doesNotMatch(m.texto, /só eu vi/);
  const ef = await X.rodar('musica', { acao: 'efeito', descricao: 'sino', segundos: 1 });
  assert.equal(ef.arquivos[0].base, 'efeito');
  assert.equal(pedidos.length, 0);
  const qs = [];
  const nao = await X.rodar('musica', { acao: 'instrumental', descricao: 'lo-fi piano' }, { perguntar: async (q) => { qs.push(q); return ''; } });
  assert.match(qs[0], /US\$ 0,08/);
  assert.equal(nao.arquivos, undefined);
  assert.equal(pedidos.length, 0);
  const s = await X.rodar('musica', { acao: 'instrumental', descricao: 'lo-fi piano' }, { perguntar: async () => 's' });
  assert.equal(s.arquivos[0].ext, 'mp3');
  assert.equal(JSON.parse(pedidos[0].o.body).model, 'lyria-3.5');
});

test('a apresentação: o que a IA escreveu entra como texto, nunca como HTML; sem título ou sem slides, um erro', () => {
  const { X } = chat();
  const p = X.montarApresentacao({ titulo: 'O <b>Sol</b>', slides: [{ titulo: 'A', topicos: ['- <script>alert(1)</script>', '"x" & \'y\''], notas: 'fale devagar' }] });
  assert.ok(!p.html.includes('<script>alert') && !p.html.includes('<b>Sol'));
  assert.ok(p.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.doesNotMatch(p.html, /https?:\/\//, 'nada de fora dentro do arquivo');
  assert.match(p.md, /^# O <b>Sol<\/b>\n\n## A\n\n- <script>/);
  assert.throws(() => X.montarApresentacao({ titulo: 'x', slides: [] }), /slides/);
  assert.throws(() => X.montarApresentacao({ slides: [{ titulo: 'a' }] }), /titulo/);
});

test('Minha voz: sem a frase e o código, nada vai para a ElevenLabs; com eles, copia, fala com a etiqueta e apaga', async () => {
  let frase = '';
  let certa = false;
  const eleven = async (u, o) => {
    if (u.endsWith('/v1/voices/add')) return json({ voice_id: 'abcdefgh12345678' });
    if (u.includes('/text-to-speech/')) return new Response(Buffer.alloc(300, 1), { status: 200 });
    return o.method === 'DELETE' ? json({ status: 'ok' }) : json({}, 404);
  };
  const n = navegador({ fetchFn: eleven, transcricao: () => (certa ? frase : 'oi, tudo bem?') });
  n.rodar(ARQUIVOS['voz-web.js']);
  n.rodar(ler('web-voz.js'));
  const pedir = async (rota, corpo = {}) => { const r = await n.janela.GeminiWebVoz.pedir(rota, corpo); return { status: r.status, corpo: await r.json() }; };
  assert.equal((await pedir('estado')).corpo.temChave, false);
  assert.equal((await pedir('chave', { chave: 'curta' })).status, 400);
  assert.equal((await pedir('chave', { chave: `sk_${'a'.repeat(40)}` })).status, 200);
  const audio = Buffer.alloc(60000, 5).toString('base64');
  assert.equal((await pedir('clonar', { audio, tipo: 'audio/webm' })).status, 409, 'sem a frase sorteada, não copia');
  await pedir('frase', { nome: 'Neto' });
  const nao = await pedir('clonar', { audio, tipo: 'audio/webm' });
  assert.equal(nao.status, 422);
  assert.equal(n.pedidos.length, 0, 'a ElevenLabs não recebeu nada');
  frase = (await pedir('frase', { nome: 'Neto' })).corpo.frase;
  certa = true;
  assert.equal((await pedir('clonar', { audio, tipo: 'audio/webm' })).status, 200);
  assert.ok(n.dados.has('voz-clonada') && n.dados.has('voz-clonada-gravacao'));
  assert.equal((await pedir('chave', { tirar: true })).status, 409, 'com a voz lá, a chave fica (é ela que apaga)');
  const fala = await pedir('falar', { texto: 'Oi' });
  assert.equal(Buffer.from(fala.corpo.audio, 'base64').toString('latin1', 0, 3), 'ID3');
  assert.equal((await pedir('apagar')).corpo.tinha, true);
  assert.ok(!n.dados.has('voz-clonada') && !n.dados.has('voz-clonada-gravacao'));
  assert.ok(n.pedidos.every((p) => new URL(p.url).hostname === 'api.elevenlabs.io'));
  assert.equal(n.pedidos.at(-1).o.method, 'DELETE');
  assert.match(wc.CSP_VOZ_CLONADA, /connect-src https:\/\/generativelanguage\.googleapis\.com https:\/\/api\.elevenlabs\.io;/);
});

test('os apps de estudo: sem script no HTML, com a CSP, sem falar do claude.ai, e a IA é a chave da pessoa', async () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  for (const nome of ['estudo-gamer', 'missao-saber']) {
    const h = ARQUIVOS[`${nome}.html`];
    assert.ok(h.includes(`<meta http-equiv="Content-Security-Policy" content="${wc.CSP_ESTUDO_APPS}">`));
    assert.equal(h.split('<script').length, h.split('<script defer src="/').length, 'todo script é um arquivo do site');
    assert.ok(!h.includes('<style>') && !/ on[a-z]+="/.test(h));
    for (const m of h.matchAll(/(?:src|href)="\/([^"]+)"/g)) assert.ok(ARQUIVOS[m[1]] !== undefined, `${nome} carrega ${m[1]}`);
    const js = ARQUIVOS[`${nome}.js`];
    assert.doesNotMatch(js.replace(/\/\*[\s\S]*?\*\//g, ''), /link do claude\.ai|IA \(Claude\)|conta do Claude/);
    assert.ok(!js.includes('serviceWorker'));
    new vm.Script(js); // inteiro
    const cab = vercel.headers.find((x) => x.source === `/${nome}`);
    assert.equal(cab.headers.find((x) => x.key === 'Content-Security-Policy').value, `${wc.CSP_ESTUDO_APPS}; frame-ancestors 'none'`);
  }
  assert.match(wc.CSP_ESTUDO_APPS, /script-src 'self';/);
  const n = navegador({ transcricao: 'Aqui: [{"q":"1+1?"}]' });
  n.rodar(ler('web-estudo-ia.js'));
  const ia = await n.janela.claude.use('sample');
  assert.deepEqual(normal(await ia.json('Crie', {})), [{ q: '1+1?' }]);
  let visto = '';
  await ia([{ role: 'user', content: 'REGRAS DO TUTOR' }, { role: 'user', content: 'o que é água?' }], { onText: (x) => { visto = x.text; } });
  assert.match(visto, /1\+1/);
  assert.match(n.janela.perguntou[0], /^REGRAS DO TUTOR\n\nA CONVERSA:\n\nCRIANÇA: o que é água\?/);
  assert.equal(await n.janela.claude.use('db'), null, 'a nuvem do claude.ai não existe aqui');
  const ruim = navegador({ transcricao: 'não sei' });
  ruim.rodar(ler('web-estudo-ia.js'));
  await assert.rejects((await ruim.janela.claude.use('sample')).json('x'), (e) => e.code === 'invalid_json');
});

test('os arquivos novos não usam innerHTML nem eval', () => {
  for (const n of ['web-extras.js', 'web-voz.js', 'web-estudo-ia.js', 'web-aliados.js', 'extras-web.js', 'voz-web.js', 'oficina-web.js', 'aliados-web.js']) assert.doesNotMatch(ler(n), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, n);
  for (const n of ['oficina.js', 'oficina-midia.js', 'aliados.js', 'cofre-nucleo.js']) assert.doesNotMatch(fs.readFileSync(path.join(SITE, n), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, n);
});

test('um endereço errado mostra uma página nossa, com o caminho de volta, sem script e com o status 404', async (t) => {
  const srv = wc.criarServidor();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const base = `http://127.0.0.1:${srv.address().port}`;
  for (const u of ['/naoexiste', '/404', '/chat/errado']) {
    const r = await fetch(base + u);
    const html = await r.text();
    assert.equal(r.status, 404, u);
    assert.match(r.headers.get('content-security-policy'), /^default-src 'none'; .*frame-ancestors 'none'$/);
    assert.match(html, /href="\/chat"/);
    assert.match(html, /href="\/funcoes"/);
    assert.doesNotMatch(html, /<script/);
    for (const [, a] of html.matchAll(/<link rel="(?:icon|stylesheet)" href="\/([^"]+)"/g)) assert.ok(ARQUIVOS[a], a);
  }
  assert.doesNotMatch(String(ARQUIVOS['sw.js']), /"\/404"/, 'o service worker não a guarda: a instalação dele falharia com o 404');
});
