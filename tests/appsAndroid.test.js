'use strict';
// v0.68.0: abrir e fechar apps do Android pelo NOME (src/appsAndroid.js e a ferramenta adb). O que precisa valer:
//   - o nome como a gente fala ("zap", "Mercado Pago", "configurações") acha o pacote, só entre os INSTALADOS;
//   - no celular e na TV o mesmo nome acha o pacote certo (Netflix: com.netflix.mediaclient ou com.netflix.ninja);
//   - com mais de um possível, não chuta; um nome escrito errado só vira sugestão (nunca é aberto);
//   - o pacote é escolhido ANTES da confirmação: a pergunta mostra o app de verdade, e as regras "permitir" e "negar"
//     escritas com o pacote valem para o nome também;
//   - nada do nome chega ao shell do aparelho (só o pacote conferido vai para o monkey/am);
//   - uma rotina continua guardando o pacote (o mesmo app toda vez).
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-apps-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const adb = require('../src/tools/adbTools');
const A = require('../src/appsAndroid');
const { WRAP, LOG, DEVICE_LOG, DIR, noAparelho } = require('./fixtures/adbFalso').criarAdbFalso();

test.after(() => fs.rmSync(HOME_FALSO, { recursive: true, force: true }));

// um celular comum: apps do Google (de sistema), da Samsung, bancos, e o ruído de sempre (temas, provedores)
const CELULAR = [
  'android', 'com.android.chrome', 'com.android.settings', 'com.android.vending', 'com.android.providers.calendar',
  'com.android.theme.icon.roundedrect', 'com.google.android.youtube', 'com.google.android.gm', 'com.google.android.apps.maps',
  'com.google.android.apps.photos', 'com.samsung.android.calendar', 'com.sec.android.app.camera', 'com.sec.android.gallery3d',
  'com.whatsapp', 'com.whatsapp.w4b', 'com.instagram.android', 'com.nu.production', 'com.mercadopago.wallet', 'com.mercadolibre',
  'br.com.brainweb.ifood', 'com.netflix.mediaclient', 'com.duolingo', 'com.strava', 'com.picsart.studio', 'com.exemplo.bancoum', 'com.exemplo.bancodois',
  'com.termux',
];
const TV = ['com.netflix.ninja', 'com.google.android.youtube.tv', 'com.spotify.tv.android', 'com.android.settings'];

const ok = (nome, instalados, pacote, rotulo) => {
  const r = A.resolver(nome, instalados);
  assert.deepEqual(r, { pacote, nome: rotulo }, `"${nome}"`);
};

test('o nome como a gente fala acha o pacote instalado (sem acento, sem maiúscula, os apelidos)', () => {
  ok('WhatsApp', CELULAR, 'com.whatsapp', 'WhatsApp');
  ok('zap', CELULAR, 'com.whatsapp', 'WhatsApp');
  ok('Whats App', CELULAR, 'com.whatsapp', 'WhatsApp');
  ok('WhatsApp Business', CELULAR, 'com.whatsapp.w4b', 'WhatsApp Business');
  ok('Mercado Pago', CELULAR, 'com.mercadopago.wallet', 'Mercado Pago');
  ok('mercado livre', CELULAR, 'com.mercadolibre', 'Mercado Livre');
  ok('Configurações', CELULAR, 'com.android.settings', 'Configurações');
  ok('ajustes', CELULAR, 'com.android.settings', 'Configurações');
  ok('Play Store', CELULAR, 'com.android.vending', 'Play Store');
  ok('nubank', CELULAR, 'com.nu.production', 'Nubank');
  ok('iFood', CELULAR, 'br.com.brainweb.ifood', 'iFood');
  ok('insta', CELULAR, 'com.instagram.android', 'Instagram');
  ok('gmail', CELULAR, 'com.google.android.gm', 'Gmail');
  ok('Termux', CELULAR, 'com.termux', 'Termux');
  // como a gente pede: "abre o WhatsApp", "o app do Nubank", "aplicativo da Caixa"
  ok('o WhatsApp', CELULAR, 'com.whatsapp', 'WhatsApp');
  ok('o app do Nubank', CELULAR, 'com.nu.production', 'Nubank');
  ok('aplicativo do iFood', CELULAR, 'br.com.brainweb.ifood', 'iFood');
  ok('app duolingo', CELULAR, 'com.duolingo', 'Duolingo');
  // o pacote escrito também vale (se estiver instalado)
  ok('com.whatsapp', CELULAR, 'com.whatsapp', 'WhatsApp');
  assert.deepEqual(A.resolver('com.nao.instalado', CELULAR), { nenhum: true, parecidos: [] });
});

test('o mesmo nome acha o pacote do aparelho: o do celular, o da TV, o do Google ou o da Samsung', () => {
  ok('Netflix', CELULAR, 'com.netflix.mediaclient', 'Netflix');
  ok('Netflix', TV, 'com.netflix.ninja', 'Netflix');
  ok('YouTube', CELULAR, 'com.google.android.youtube', 'YouTube');
  ok('youtube', TV, 'com.google.android.youtube.tv', 'YouTube');
  ok('Spotify', TV, 'com.spotify.tv.android', 'Spotify');
  // sem o Google Agenda, a agenda da Samsung; a câmera e a galeria da Samsung
  ok('agenda', CELULAR, 'com.samsung.android.calendar', 'Google Agenda');
  ok('câmera', CELULAR, 'com.sec.android.app.camera', 'Câmera');
  ok('galeria', CELULAR, 'com.sec.android.gallery3d', 'Galeria');
  // os dois instalados: o primeiro da lista (o do celular)
  ok('netflix', [...CELULAR, 'com.netflix.ninja'], 'com.netflix.mediaclient', 'Netflix');
});

test('os outros apps pelo nome do pacote; com mais de um possível, não chuta; o ruído (temas, provedores) nunca é escolhido', () => {
  ok('strava', CELULAR, 'com.strava', 'com.strava');
  ok('Duolingo', CELULAR, 'com.duolingo', 'Duolingo');
  ok('picsart', CELULAR, 'com.picsart.studio', 'com.picsart.studio');
  assert.deepEqual(A.resolver('banco', CELULAR), { varios: [{ pacote: 'com.exemplo.bancodois', nome: 'com.exemplo.bancodois' }, { pacote: 'com.exemplo.bancoum', nome: 'com.exemplo.bancoum' }] });
  // "calendar" é um conhecido; sem nenhum dos pacotes dele, o provedor de dados não vira "o app da agenda"
  const semAgenda = CELULAR.filter((p) => p !== 'com.samsung.android.calendar');
  assert.deepEqual(A.resolver('calendar', semAgenda), { nenhum: true, parecidos: [] });
  assert.deepEqual(A.resolver('theme', CELULAR), { nenhum: true, parecidos: [] });
  assert.deepEqual(A.resolver('', CELULAR), { nenhum: true, parecidos: [] });
  assert.deepEqual(A.resolver('!!!', CELULAR), { nenhum: true, parecidos: [] });
  assert.deepEqual(A.resolver('WhatsApp', []), { nenhum: true, parecidos: [] });
});

test('um nome escrito errado vira sugestão, nunca é aberto sozinho', () => {
  assert.deepEqual(A.resolver('watsap', CELULAR), { nenhum: true, parecidos: [{ pacote: 'com.whatsapp', nome: 'WhatsApp' }] });
  assert.deepEqual(A.resolver('instagran', CELULAR), { nenhum: true, parecidos: [{ pacote: 'com.instagram.android', nome: 'Instagram' }] });
  assert.deepEqual(A.resolver('nubenk', CELULAR), { nenhum: true, parecidos: [{ pacote: 'com.nu.production', nome: 'Nubank' }] });
  // curto demais para adivinhar
  assert.deepEqual(A.resolver('zaq', CELULAR), { nenhum: true, parecidos: [] });
  assert.equal(A.distancia('whatsapp', 'watsap'), 2);
  assert.equal(A.distancia('abc', 'abc'), 0);
  assert.equal(A.distancia('abcdefgh', 'a', 2), 3, 'para cedo');
});

test('a lista dos conhecidos: cada jeito de falar aponta para um app só, e todo pacote é um pacote válido', () => {
  const vistos = new Map();
  for (const c of A.CONHECIDOS) {
    assert.ok(c.nome && c.chaves.length && c.pacotes.length, c.nome);
    for (const k of c.chaves) {
      assert.equal(A.chave(k), k, `"${k}" já está no formato da chave`);
      assert.ok(!vistos.has(k), `"${k}" aparece em ${vistos.get(k)} e em ${c.nome}`);
      vistos.set(k, c.nome);
    }
    for (const p of c.pacotes) assert.match(p, A.PACOTE_OK, p);
  }
  assert.equal(A.nomeDoPacote('com.whatsapp'), 'WhatsApp');
  assert.equal(A.nomeDoPacote('com.google.android.apps.photos'), 'Google Fotos', 'o primeiro dono do pacote dá o nome');
  assert.equal(A.nomeDoPacote('com.exemplo'), '');
  assert.deepEqual(A.pacotesConhecidos('Netflix'), { nome: 'Netflix', pacotes: ['com.netflix.mediaclient', 'com.netflix.ninja'] });
  assert.equal(A.pacotesConhecidos('xyz'), null);
  assert.deepEqual(A.listaParaPessoa(['com.zeta', 'com.whatsapp', 'com.alfa', 'com.nu.production', 'com.whatsapp']), ['Nubank (com.nu.production)', 'WhatsApp (com.whatsapp)', 'com.alfa', 'com.zeta']);
});

// ---------------------------------------------------------------------------
// Na ferramenta adb (com o adb falso: o "aparelho" registra o que executou)
// ---------------------------------------------------------------------------
const LISTA = path.join(DIR, 'pacotes.txt');
fs.writeFileSync(LISTA, `${CELULAR.map((p) => `package:${p}`).join('\n')}\n`);
const perguntas = [];
const responde = (r) => async (q) => { perguntas.push(q); return r; };
const proibido = async () => { throw new Error('não devia perguntar'); };
const run = (args, ask = responde('s')) => adb.execute('adb', args, { ask });

test.beforeEach(() => {
  process.env.ADB_PM_LIST = LISTA;
  fs.writeFileSync(LOG, '');
  fs.writeFileSync(DEVICE_LOG, '');
  perguntas.length = 0;
  config.saveConfig({ adbPath: WRAP, adbSerial: '', adbPorta: 5555, adbConfirm: true, permissoes: { permitir: [], negar: [] } });
});
test.afterEach(() => { delete process.env.ADB_PM_LIST; });

test('abrir pelo nome: a lista do aparelho escolhe o pacote, a pergunta mostra o app de verdade e só o pacote chega ao aparelho', async () => {
  assert.equal(await run({ acao: 'abrir_app', app: 'zap' }), 'App WhatsApp (com.whatsapp) iniciado.');
  assert.match(perguntas[0], /abrir o app WhatsApp \(com\.whatsapp\)/);
  assert.deepEqual(noAparelho()[0], ['pm', 'list', 'packages']);
  assert.deepEqual(noAparelho().at(-1), ['am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', 'com.whatsapp/.Main$Tela']);

  fs.writeFileSync(DEVICE_LOG, '');
  assert.equal(await run({ acao: 'fechar_app', app: 'Nubank' }), 'App Nubank (com.nu.production) fechado.');
  assert.deepEqual(noAparelho().at(-1), ['am', 'force-stop', 'com.nu.production']);

  // "não" na pergunta: nada abre
  fs.writeFileSync(DEVICE_LOG, '');
  assert.equal(await run({ acao: 'abrir_app', app: 'Mercado Pago' }, responde('n')), 'Ação de adb cancelada pelo usuário.');
  assert.deepEqual(noAparelho(), [['pm', 'list', 'packages']], 'só a leitura da lista');
});

test('abrir pelo nome: vários possíveis ou nenhum não abrem nada (e dizem os possíveis ou os parecidos)', async () => {
  const varios = await run({ acao: 'abrir_app', app: 'banco' }, proibido);
  assert.match(varios, /^Erro: mais de um app combina com "banco": com\.exemplo\.bancodois; com\.exemplo\.bancoum\. Pergunte ao usuário/);
  const nenhum = await run({ acao: 'abrir_app', app: 'watsap' }, proibido);
  assert.match(nenhum, /^Erro: não achei o app "watsap" no aparelho\. Parecidos: WhatsApp \(com\.whatsapp\) \(confirme com o usuário\)/);
  assert.ok(!noAparelho().some((c) => c[0] === 'am'), 'nada abriu');
  assert.match(await run({ acao: 'abrir_app', app: 'x'.repeat(200) }, proibido), /longo demais/);
});

test('abrir pelo nome: o nome nunca chega ao shell do aparelho (uma "injeção" é recusada ou vira só uma busca)', async () => {
  for (const app of ['x; reboot', 'whatsapp && reboot', '$(reboot)', "a' ; reboot ; '", '`reboot`', 'a|reboot', '-x', 'zap\nreboot']) {
    fs.writeFileSync(DEVICE_LOG, '');
    const r = await run({ acao: 'abrir_app', app }, proibido);
    assert.match(r, /não achei o app|mais de um app|"app" inválido/, app);
    assert.ok(noAparelho().every((c) => c[0] === 'pm' && c[1] === 'list'), `no máximo a lista: ${app} → ${JSON.stringify(noAparelho())}`);
  }
  // os nomes de verdade passam pelo jeito de nome
  for (const nome of ['WhatsApp', 'Mercado Pago', 'Disney+', 'C6 Bank', '99', 'gov.br', 'Configurações', "McDonald's", 'Itaú']) assert.ok(A.NOME_OK.test(nome), nome);
});

test('abrir_link pelo nome do app: "abre esse vídeo no YouTube" acha o pacote antes de perguntar', async () => {
  const perguntas = [];
  const r = await run({ acao: 'abrir_link', link: 'https://www.youtube.com/watch?v=abc', app: 'YouTube' }, async (q) => { perguntas.push(q); return 's'; });
  assert.equal(r, 'Link aberto no aparelho em YouTube (com.google.android.youtube): https://www.youtube.com/watch?v=abc');
  assert.match(perguntas[0], /abrir o link https:\/\/www\.youtube\.com\/watch\?v=abc no app YouTube \(com\.google\.android\.youtube\)/);
  assert.deepEqual(noAparelho().at(-1).slice(-2), ['-p', 'com.google.android.youtube']);
  assert.match(await run({ acao: 'abrir_link', link: 'https://x.com/', app: 'app que não existe' }, proibido), /não achei o app/);
});

test('abrir pelo nome: as regras "permitir" e "negar" escritas com o PACOTE valem para o nome', async () => {
  config.saveConfig({ permissoes: { permitir: ['adb(abrir_app com.whatsapp)'], negar: ['adb(abrir_app com.nu.production)'] } });
  assert.equal(await run({ acao: 'abrir_app', app: 'WhatsApp' }, proibido), 'App WhatsApp (com.whatsapp) iniciado.', '"permitir": sem perguntar');
  fs.writeFileSync(DEVICE_LOG, '');
  const r = await run({ acao: 'abrir_app', app: 'nubank' }, proibido);
  assert.match(r, /^Bloqueado pela regra de permissão "adb\(abrir_app com\.nu\.production\)"/);
  assert.ok(!noAparelho().some((c) => c[0] === 'am'));
});

test('a lista "apps" mostra o nome dos conhecidos; o comando em texto aceita nomes com espaço', async () => {
  const apps = await run({ acao: 'apps' }, proibido);
  assert.match(apps, /Netflix \(com\.netflix\.ninja\)/);
  assert.match(apps, /para abrir ou fechar: acao abrir_app\/fechar_app com o nome/);
  assert.deepEqual(adb.argsDoComando(['abrir', 'mercado', 'pago']), { acao: 'abrir_app', app: 'mercado pago' });
  assert.deepEqual(adb.argsDoComando(['fechar', 'com.netflix.ninja']), { acao: 'fechar_app', app: 'com.netflix.ninja' });
  assert.deepEqual(adb.argsDoComando(['desinstalar', 'com.x.y', 'extra']), { acao: 'desinstalar', app: 'com.x.y' }, 'desinstalar continua só com o pacote');
  assert.deepEqual(adb.argsDoComando(['abrir']), { acao: 'abrir_app' });
});

test('desinstalar e limpar continuam só com o pacote (o nome nunca escolhe o que apagar)', async () => {
  assert.match(await run({ acao: 'desinstalar', app: 'WhatsApp' }), /informe "app"/);
  assert.match(await run({ acao: 'limpar', app: 'zap' }), /informe "app"/);
  assert.ok(!noAparelho().some((c) => c[0] === 'pm' && c[1] === 'clear'));
});

test('uma rotina guarda o pacote: com um nome, o erro já diz qual é o pacote', () => {
  const rotinas = require('../src/routines');
  assert.throws(() => rotinas.validarAcao({ type: 'adb', passos: [{ acao: 'abrir_app', app: 'Netflix' }] }), /numa rotina, use o pacote do app \(Netflix: com\.netflix\.mediaclient ou com\.netflix\.ninja\)/);
  assert.throws(() => rotinas.validarAcao({ type: 'adb', passos: [{ acao: 'abrir_app', app: 'meu app' }] }), /gemini-code adb apps/);
  const ok2 = rotinas.validarAcao({ type: 'adb', passos: [{ acao: 'abrir_app', app: 'com.netflix.ninja' }] });
  assert.equal(ok2.passos[0].app, 'com.netflix.ninja');
});
