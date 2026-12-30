'use strict';
// v0.43.x: ferramenta adb (src/tools/adbTools.js), sem aparelho nem adb de verdade.
//
// O `adb` FALSO imita o real onde importa para a segurança: em `adb shell a b c` ele JUNTA os argumentos
// com espaço, sem escapar (como o adb real e o ssh), e roda o resultado num /bin/sh cujo PATH só tem
// comandos falsos do "aparelho" (input, reboot, settings, pm...). Cada comando falso registra o que
// recebeu em DEVICE_LOG. Assim os testes veem exatamente o que a TV executaria — inclusive uma injeção.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-adb-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const adb = require('../src/tools/adbTools');

// adb falso compartilhado (tests/fixtures/adbFalso.js): junta os argumentos do `shell` como o real e roda
// num /bin/sh com comandos falsos do aparelho que registram o que receberam.
const { DIR, FAKE, WRAP, WRAP_FALHA, LOG, DEVICE_LOG, chamadas, noAparelho } = require('./fixtures/adbFalso').criarAdbFalso();
const sim = async () => 's';
const nao = async () => 'n';
const proibido = async () => { throw new Error('não devia perguntar'); };
const run = (args, ask = sim) => adb.execute('adb', args, { ask });
/** Roda `fn` com estas variáveis (o adb falso as lê) e devolve o ambiente como estava. */
const comAmbiente = async (vars, fn) => {
  const antes = Object.keys(vars).map((k) => [k, process.env[k]]);
  Object.assign(process.env, vars);
  try { return await fn(); } finally { for (const [k, v] of antes) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
};

test.beforeEach(() => {
  fs.writeFileSync(LOG, '');
  fs.writeFileSync(DEVICE_LOG, '');
  config.saveConfig({ adbPath: WRAP, adbSerial: '', adbPorta: 5555, adbConfirm: true, permissoes: { permitir: [], negar: [] } });
});

// ---------------------------------------------------------------------------
// Injeção no shell do aparelho (o adb junta os argumentos sem escapar)
// ---------------------------------------------------------------------------

test('digitar: ; $() crases e aspas chegam LITERAIS no "input text" — nada roda no aparelho', async () => {
  for (const texto of ['a;reboot', 'x$(reboot)y', 'x`reboot`y', "it's && reboot", 'a|rm -rf /sdcard']) {
    fs.writeFileSync(DEVICE_LOG, '');
    await run({ acao: 'digitar', texto });
    assert.deepEqual(noAparelho(), [['input', 'text', texto.replace(/ /g, '%s')]], `texto: ${texto}`);
  }
});

test('config: o valor também chega literal (antes "1; reboot" reiniciava a TV)', async () => {
  await run({ acao: 'config', espaco: 'system', chave: 'screen_brightness', valor: '1; reboot' });
  assert.deepEqual(noAparelho(), [['settings', 'put', 'system', 'screen_brightness', '1; reboot']]);
});

test('o shell LIVRE continua interpretando (é a função dele), mas sempre pede confirmação', async () => {
  config.saveConfig({ adbConfirm: false, permissoes: { permitir: ['adb'], negar: [] } });
  assert.match(await run({ acao: 'shell', comando: 'reboot' }, nao), /cancelada/);
  assert.deepEqual(noAparelho(), [], 'cancelado: nada rodou');
  await run({ acao: 'shell', comando: 'reboot' }, sim);
  assert.deepEqual(noAparelho(), [['reboot']]);
});

// ---------------------------------------------------------------------------
// Leitura: não pede confirmação
// ---------------------------------------------------------------------------

test('dispositivos, info, apps e estado leem sem pedir confirmação', async () => {
  assert.match(await run({ acao: 'dispositivos' }, proibido), /ABC123\tdevice/);
  assert.deepEqual(chamadas()[0], ['devices', '-l']);
  const info = await run({ acao: 'info' }, proibido);
  assert.match(info, /marca: Sony/);
  assert.match(info, /modelo: BRAVIA/);
  assert.match(info, /Android: 11 \(API 30\)/);
  assert.match(info, /tipo: tv/);
  const apps = await run({ acao: 'apps' }, proibido);
  // v0.68.0: os conhecidos com o nome ao lado do pacote, em ordem
  assert.match(apps, /Apps instalados pelo usuário \(2\):\nNetflix \(com\.netflix\.ninja\)\nSpotify \(com\.spotify\.tv\.android\)\n/, 'ordenados');
  // v0.70.0: com o nome dos conhecidos
  assert.match(await run({ acao: 'estado' }, proibido), /App em foco agora: Netflix \(com\.netflix\.ninja\/\.MainActivity\)/);
});

test('tela: salva só um .png NOVO, fora das áreas protegidas', async () => {
  const destino = path.join(DIR, 'print.png');
  assert.match(await run({ acao: 'tela', arquivo: destino }, proibido), /Print salvo/);
  assert.deepEqual([...fs.readFileSync(destino).subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.match(await run({ acao: 'tela', arquivo: destino }), /já existe/, 'não sobrescreve');
  const fonte = path.join(DIR, 'codigo.js');
  fs.writeFileSync(fonte, 'importante');
  assert.match(await run({ acao: 'tela', arquivo: fonte }), /arquivo \.png/);
  assert.equal(fs.readFileSync(fonte, 'utf8'), 'importante');
  assert.match(await run({ acao: 'tela', arquivo: path.join(config.ALIADOS_DIR, 'x', 'tela.png') }), /protegido/);
});

// ---------------------------------------------------------------------------
// Alvo (-s), porta e validação
// ---------------------------------------------------------------------------

test('aparelho padrão (adbSerial) vira -s; o alvo da chamada tem prioridade; alvo com cara de flag é recusado', async () => {
  config.saveConfig({ adbSerial: 'ABC123' });
  await run({ acao: 'apps' });
  assert.deepEqual(chamadas()[0].slice(0, 2), ['-s', 'ABC123']);
  fs.writeFileSync(LOG, '');
  await run({ acao: 'apps', alvo: '192.168.0.9:5555' });
  assert.deepEqual(chamadas()[0].slice(0, 2), ['-s', '192.168.0.9:5555']);
  fs.writeFileSync(LOG, '');
  assert.match(await run({ acao: 'apps', alvo: '-rf' }), /alvo inválido/);
  assert.equal(chamadas().length, 0, 'o adb nem foi chamado');
});

test('conectar: "ip" ganha a porta padrão; porta inválida é recusada; "n" cancela sem chamar o adb', async () => {
  assert.match(await run({ acao: 'conectar', alvo: '192.168.0.50' }, nao), /cancelada/);
  assert.equal(chamadas().length, 0);
  assert.match(await run({ acao: 'conectar', alvo: '192.168.0.50' }), /connected to 192\.168\.0\.50:5555/);
  await run({ acao: 'conectar', alvo: '10.0.0.4:5600' });
  assert.deepEqual(chamadas().at(-1), ['connect', '10.0.0.4:5600']);
  assert.match(await run({ acao: 'conectar', alvo: '10.0.0.4:99999' }), /porta inválida/);
  assert.match(await run({ acao: 'tcpip', porta: 'abc' }), /porta inválida/);
  assert.match(await run({ acao: 'voar' }), /ação de adb desconhecida/);
});

test('descobrir (leitura) lista aparelhos anunciando depuração por Wi-Fi e diz o próximo passo', async () => {
  const out = await run({ acao: 'descobrir' }, proibido);
  assert.match(out, /192\.168\.0\.50:37099 {2}adb-SALA-abc {2}\(pareamento: use acao:"parear"/);
  assert.match(out, /192\.168\.0\.50:41235 {2}adb-SALA-abc {2}\(pronto para acao:"conectar"\)/);
  assert.deepEqual(chamadas()[0], ['mdns', 'services']);
});

test('parear (Android 11+): exige ip:porta de pareamento e código de 6 dígitos; confirma; código errado aparece', async () => {
  assert.match(await run({ acao: 'parear', alvo: '192.168.0.50:37099', codigo: '12345' }), /6 dígitos/);
  assert.match(await run({ acao: 'parear', alvo: '192.168.0.50', codigo: '123456' }), /ip:porta DE PAREAMENTO/);
  assert.equal(chamadas().length, 0);
  assert.match(await run({ acao: 'parear', alvo: '192.168.0.50:37099', codigo: '123456' }, nao), /cancelada/);
  const ok = await run({ acao: 'parear', alvo: '192.168.0.50:37099', codigo: '123456' });
  assert.match(ok, /Successfully paired[\s\S]*Agora conecte/);
  assert.deepEqual(chamadas().at(-1), ['pair', '192.168.0.50:37099', '123456']);
  assert.match(await run({ acao: 'parear', alvo: '192.168.0.50:37099', codigo: '654321' }), /Wrong password/);
});

// ---------------------------------------------------------------------------
// Ações comuns
// ---------------------------------------------------------------------------

test('tecla: nome amigável vira KEYCODE_*; desconhecida é recusada', async () => {
  await run({ acao: 'tecla', tecla: 'ok' });
  await run({ acao: 'tecla', tecla: 'KEYCODE_HOME' });
  assert.deepEqual(noAparelho(), [['input', 'keyevent', 'KEYCODE_DPAD_CENTER'], ['input', 'keyevent', 'KEYCODE_HOME']]);
  assert.match(await run({ acao: 'tecla', tecla: 'xy;reboot' }), /desconhecida/);
});

test('abrir_app: valida o pacote e avisa quando o app não existe (o monkey sai com 0 mesmo assim)', async () => {
  assert.match(await run({ acao: 'abrir_app' }), /informe "app"/);
  // v0.68.0: um texto que não é pacote é um NOME: procurado na lista do aparelho (aqui, não existe)
  assert.match(await run({ acao: 'abrir_app', app: 'nao e pacote' }), /não achei o app "nao e pacote"/);
  assert.match(await run({ acao: 'abrir_app', app: 'com.netflix.ninja' }), /iniciado/);
  assert.deepEqual(noAparelho().at(-1), ['am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LEANBACK_LAUNCHER', '-f', '0x10200000', '-n', 'com.netflix.ninja/.MainActivity']);
  assert.ok(!noAparelho().some((c) => c[0] === 'monkey'), 'o monkey sorteia a porta: só no Android antigo');
  assert.match(await run({ acao: 'abrir_app', app: 'com.nao.existe' }), /não consegui abrir/);
});

test('v0.115.0: abrir_app escolhe a porta da frente (INFO), e não a primeira que aparece; no Android antigo, o monkey', async () => {
  await run({ acao: 'abrir_app', app: 'br.geminicode.app' });
  assert.equal(noAparelho().at(-1).at(-1), 'br.geminicode.app/.Abrir', 'o chat, e não a câmera');
  await run({ acao: 'abrir_app', app: 'com.exemplo.app' });
  assert.equal(noAparelho().at(-1).at(-1), 'com.exemplo.app/.Main$Tela', 'o $ do nome da tela não é interpretado pelo aparelho');
  await comAmbiente({ ADB_ANTIGO: '1' }, async () => {
    assert.match(await run({ acao: 'abrir_app', app: 'com.exemplo.app' }), /iniciado/);
    assert.deepEqual(noAparelho().at(-1), ['monkey', '-p', 'com.exemplo.app', '-c', 'android.intent.category.LAUNCHER', '1']);
  });
});

test('v0.115.0: o app na frente em cada Android (o nome do campo mudou no 12 e no 13)', () => {
  const casos = [
    ['  topResumedActivity=ActivityRecord{3f34174 u0 br.geminicode.app/.Receber} t47}\n    ResumedActivity: ActivityRecord{1 u0 com.outro/.X t1}\n', 'br.geminicode.app/.Receber'],
    ['    mResumedActivity: ActivityRecord{1a2b u0 com.netflix.ninja/.MainActivity t12}\n', 'com.netflix.ninja/.MainActivity'],
    ['  ResumedActivity: ActivityRecord{1a2b u0 com.app/com.app.Tela$Dentro t12}\n', 'com.app/com.app.Tela$Dentro'],
    ['  mFocusedApp=AppWindowToken{9f token=Token{5 ActivityRecord{77 u0 com.antigo/.Tela t3}}}\n', 'com.antigo/.Tela'],
    ['  mFocusedApp=null\n  topResumedActivity=null\n', ''],
    ['', ''],
  ];
  for (const [texto, esperado] of casos) assert.equal(adb.appNaFrente(texto), esperado, texto);
});

test('v0.115.0: digitar com acento usa as teclas mortas do aparelho; o que não dá é dito antes de perguntar', async () => {
  let pergunta = '';
  const r = await run({ acao: 'digitar', texto: 'Olá “São” 1º %s' }, async (q) => { pergunta = q; return 's'; });
  assert.match(pergunta, /digitar: "Olá "São" 1o %s"/, 'a pergunta mostra o que vai ser escrito de verdade');
  assert.equal(r, 'Texto enviado. (troquei o que o teclado não tem: “ → "  ” → "  º → o)');
  assert.deepEqual(noAparelho(), [
    ['input'],
    ['input', 'text', 'Ol'], ['input', 'keycombination', '57', '33'], ['input', 'keyevent', '29'],
    ['input', 'text', '%s"S'], ['input', 'keycombination', '57', '42'], ['input', 'keyevent', '29'],
    ['input', 'text', 'o"%s1o%s%'], ['input', 'text', 's'],
  ]);
  fs.writeFileSync(LOG, '');
  for (const texto of ['oi 😀', 'привет', 'a\u001b[2K', 'tudo\u202Egnp']) assert.match(await run({ acao: 'digitar', texto }, proibido), /o teclado do Android não escreve/, texto);
  assert.equal(chamadas().length, 0);
  // o Android que não aperta duas teclas juntas escreve sem os acentos, e diz
  await comAmbiente({ ADB_ANTIGO: '1' }, async () => {
    fs.writeFileSync(DEVICE_LOG, '');
    assert.equal(await run({ acao: 'digitar', texto: 'São João, maçã' }), 'Texto enviado. (este Android não escreve acento por adb: foi sem os acentos)');
    assert.deepEqual(noAparelho().at(-1), ['input', 'text', 'Sao%sJoao,%smaça']);
  });
  // um texto comprido vai em partes, cada uma numa chamada
  fs.writeFileSync(LOG, '');
  await run({ acao: 'digitar', texto: 'ã'.repeat(50) });
  assert.equal(chamadas().length, 1 + 3, 'a pergunta ao "input" e 100 teclas de 40 em 40');
});

test('v0.115.0: uma página que ainda não mostrou o que tem é lida de novo', async () => {
  const xml = process.env.ADB_UI_XML;
  const no = (dentro) => `<?xml version='1.0'?><hierarchy rotation="0"><node text="" class="android.widget.FrameLayout" content-desc="" bounds="[0,0][1080,2400]"><node text="" class="android.webkit.WebView" content-desc="" bounds="[0,0][1080,2000]"${dentro ? `>${dentro}</node>` : ' />'}<node text="Barra" class="android.widget.TextView" content-desc="" clickable="true" bounds="[0,2000][1080,2100]" /></node></hierarchy>`;
  assert.equal(adb.paginaVazia(no('')), true);
  assert.equal(adb.paginaVazia(no('<node text="" class="android.view.View" content-desc="" bounds="[0,0][9,9]" />')), true, 'só caixas sem texto');
  assert.equal(adb.paginaVazia(no('<node text="" content-desc=""><node text="Olá" content-desc="" bounds="[0,0][9,9]" /></node>')), false);
  assert.equal(adb.paginaVazia(fs.readFileSync(xml, 'utf8')), false, 'sem página nenhuma');
  fs.writeFileSync(`${xml}.primeira`, no(''));
  const r = await run({ acao: 'ui' }, proibido);
  assert.match(r, /"Pesquisar" \(campo de texto\)/, 'a segunda leitura');
  assert.doesNotMatch(r, /Barra/);
  assert.equal(chamadas().length, 2);
  // tocar logo depois de abrir: o botão que ainda não estava na tela é procurado mais uma vez
  fs.writeFileSync(`${xml}.primeira`, no('<node text="Carregando" class="android.view.View" bounds="[0,0][9,9]" />'));
  assert.equal(await run({ acao: 'tocar', texto: 'Enviar' }), 'Toquei "Enviar" (1010,2250).');
});

test('v0.115.0: gravar_tela faz um .mp4 novo, sempre pergunta e não deixa nada no aparelho; "Parar" corta', async () => {
  const destino = path.join(DIR, 'demo.mp4');
  let pergunta = '';
  const r = await run({ acao: 'gravar_tela', segundos: 5, arquivo: destino }, async (q) => { pergunta = q; return 's'; });
  assert.match(pergunta, /gravar um vídeo da tela por 5 s em .*demo\.mp4 \(tudo o que aparecer nela entra no vídeo\)/);
  assert.match(r, /^Vídeo da tela salvo: .*demo\.mp4 \(5 s, 3 KB, sem som\)\.$/);
  const gravou = noAparelho()[0];
  assert.deepEqual(gravou.slice(0, 3), ['screenrecord', '--time-limit', '5']);
  assert.match(gravou[3], /^\/sdcard\/gemini-code-tela-[0-9a-f]{12}\.mp4$/);
  assert.deepEqual(noAparelho().at(-1), ['rm', '-f', gravou[3]]);
  // o que não serve é dito antes de perguntar: um arquivo que existe, outro final, tempo demais, uma pasta protegida
  assert.match(await run({ acao: 'gravar_tela', arquivo: destino }, proibido), /já existe/);
  assert.match(await run({ acao: 'gravar_tela', arquivo: path.join(DIR, 'x.png') }, proibido), /\.mp4/);
  assert.match(await run({ acao: 'gravar_tela', segundos: 999 }, proibido), /de 1 a 180/);
  assert.match(await run({ acao: 'gravar_tela', arquivo: path.join(process.env.HOME, '.gemini-code', 'aliados', 'x.mp4') }, proibido), /protegido/);
  assert.match(await run({ acao: 'gravar_tela', segundos: 2, arquivo: path.join(DIR, 'nao.mp4') }, nao), /cancelada/);
  await comAmbiente({ ADB_VIDEO: 'vazio' }, async () => assert.match(await run({ acao: 'gravar_tela', segundos: 1, arquivo: path.join(DIR, 'vazio.mp4') }), /não gravou a tela/));
  await comAmbiente({ ADB_ANTIGO: '1' }, async () => assert.match(await run({ acao: 'gravar_tela', segundos: 1, arquivo: path.join(DIR, 'antigo.mp4') }), /não grava a tela por adb/));
  // "Parar" no meio
  fs.writeFileSync(DEVICE_LOG, '');
  await comAmbiente({ ADB_GRAVA_MS: '20000' }, async () => {
    const antes = Date.now();
    const indo = run({ acao: 'gravar_tela', segundos: 20, arquivo: path.join(DIR, 'parado.mp4') });
    setTimeout(() => require('../src/emAndamento').interromperTodos(), 700);
    assert.match(await indo, /interrompida pelo usuário/);
    assert.ok(Date.now() - antes < 10000, 'não espera a gravação acabar');
  });
  assert.deepEqual(noAparelho().map((c) => c[0]), ['pkill', 'rm']);
  assert.deepEqual(['demo.mp4', 'nao.mp4', 'vazio.mp4', 'antigo.mp4', 'parado.mp4'].filter((n) => fs.existsSync(path.join(DIR, n))), ['demo.mp4']);
});

test('v0.115.0: tema escuro, claro ou auto (do Android 10 em diante)', async () => {
  assert.equal(await run({ acao: 'tema', valor: 'Escuro' }), 'Tema: escuro.');
  assert.equal(await run({ acao: 'tema', valor: 'automático' }), 'Tema: automático.');
  assert.deepEqual(noAparelho(), [['cmd', 'uimode', 'night', 'yes'], ['cmd', 'uimode', 'night', 'auto']]);
  for (const valor of [undefined, 'azul', '__proto__', 'constructor', 'yes; reboot']) assert.match(await run({ acao: 'tema', valor }, proibido), /escuro, claro ou auto/);
  await comAmbiente({ ADB_ANTIGO: '1' }, async () => assert.match(await run({ acao: 'tema', valor: 'claro' }), /não muda o tema por adb/));
});

test('config: sem valor lê; com valor grava; espaço e chave são validados', async () => {
  await run({ acao: 'config', espaco: 'system', chave: 'screen_brightness' });
  assert.match(await run({ acao: 'config', espaco: 'system', chave: 'screen_brightness', valor: '200' }), /= 200/);
  assert.deepEqual(noAparelho(), [['settings', 'get', 'system', 'screen_brightness'], ['settings', 'put', 'system', 'screen_brightness', '200']]);
  assert.match(await run({ acao: 'config', espaco: 'xpto', chave: 'a' }), /system, secure ou global/);
  assert.match(await run({ acao: 'config', espaco: 'system', chave: 'a b' }), /chave/);
});

test('instalar: exige um .apk que exista', async () => {
  assert.match(await run({ acao: 'instalar', arquivo: path.join(DIR, 'nao-existe.apk') }), /não encontrado/);
  assert.match(await run({ acao: 'instalar', arquivo: FAKE }), /\.apk/);
  const apk = path.join(DIR, 'app.apk');
  fs.writeFileSync(apk, 'PK');
  await run({ acao: 'instalar', arquivo: apk });
  assert.deepEqual(chamadas().at(-1), ['install', '-r', apk]);
});

// ---------------------------------------------------------------------------
// Confirmação
// ---------------------------------------------------------------------------

test('adbConfirm:false e "permitir" dispensam a confirmação de ação comum', async () => {
  config.saveConfig({ adbConfirm: false });
  await run({ acao: 'tecla', tecla: 'home' }, proibido);
  config.saveConfig({ adbConfirm: true, permissoes: { permitir: ['adb'], negar: [] } });
  await run({ acao: 'fechar_app', app: 'com.netflix.ninja' }, proibido);
  assert.deepEqual(noAparelho(), [['input', 'keyevent', 'KEYCODE_HOME'], ['am', 'force-stop', 'com.netflix.ninja']]);
});

test('reiniciar, desinstalar, limpar e gravar em secure/global confirmam SEMPRE', async () => {
  config.saveConfig({ adbConfirm: false, permissoes: { permitir: ['adb'], negar: [] } });
  for (const args of [
    { acao: 'reiniciar' },
    { acao: 'desinstalar', app: 'com.netflix.ninja' },
    { acao: 'limpar', app: 'com.netflix.ninja' },
    { acao: 'config', espaco: 'global', chave: 'package_verifier_enable', valor: '0' },
  ]) {
    assert.match(await run(args, nao), /cancelada/, JSON.stringify(args));
  }
  assert.equal(chamadas().length, 0, 'nada chegou ao adb');
  // Ler secure/global e gravar em system seguem a regra comum.
  await run({ acao: 'config', espaco: 'global', chave: 'adb_enabled' }, proibido);
  await run({ acao: 'config', espaco: 'system', chave: 'screen_brightness', valor: '9' }, proibido);
});

test('a pergunta mostra o texto sem o terminal interpretar \\r, ESC ou caracteres que invertem o texto', async () => {
  let pergunta = '';
  await run({ acao: 'config', espaco: 'system', chave: 'x', valor: 'oi\r\u001b[2Ktudo certo\u202Egnp' }, async (q) => { pergunta = q; return 'n'; });
  // eslint-disable-next-line no-control-regex -- procurar ESC na pergunta \u00e9 o objetivo do teste
  assert.ok(!/[\r\u001b\u202e]/.test(pergunta), JSON.stringify(pergunta));
  assert.match(pergunta, /\\x0D\\x1B\[2Ktudo certo<U\+202E>gnp/);
});

// ---------------------------------------------------------------------------
// Erros e registro
// ---------------------------------------------------------------------------

test('adb ausente e aparelho offline viram mensagens claras', async () => {
  config.saveConfig({ adbPath: path.join(DIR, 'nao-existe-adb') });
  assert.match(await run({ acao: 'dispositivos' }), /adb não encontrado/);
  config.saveConfig({ adbPath: WRAP_FALHA });
  assert.match(await run({ acao: 'apps' }), /adb falhou.*device offline/s);
});

test('a ferramenta adb está nas declarações e em nomesNativos', async () => {
  const tools = require('../src/tools');
  assert.ok((await tools.getAllDeclarations([])).length === 0);
  assert.ok((await tools.getAllDeclarations(['adb'])).some((d) => d.name === 'adb'));
  assert.ok(tools.nomesNativos().includes('adb'));
});

test('doctor mostra se o adb foi encontrado (pelo adbPath do config) e se o cowork tem o pacote ws', () => {
  const { spawnSync } = require('child_process');
  const doctor = () => JSON.parse(spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'gemini-code.js'), 'doctor'], {
    encoding: 'utf8', env: { ...process.env, HOME: HOME_FALSO, USERPROFILE: HOME_FALSO }, timeout: 20000,
  }).stdout);
  config.saveConfig({ adbSerial: '192.168.0.50:5555' });
  const r = doctor();
  assert.deepEqual(r.adb, { encontrado: true, caminho: WRAP, aparelhoPadrao: '192.168.0.50:5555', confirmar: true });
  assert.equal(typeof r.cowork.ws, 'boolean');
  config.saveConfig({ adbPath: path.join(DIR, 'nao-existe-adb') });
  assert.equal(doctor().adb.encontrado, false);
});

// ---------------------------------------------------------------------------
// v0.44.1: abrir_link, teclas dormir/acordar e comandos em texto
// ---------------------------------------------------------------------------

test('abrir_link: VIEW do Android com o endereço entre aspas; injeção chega literal; só http/https', async () => {
  const perguntas = [];
  const r = await run({ acao: 'abrir_link', link: 'https://www.youtube.com/watch?v=abc&t=10' }, async (q) => { perguntas.push(q); return 's'; });
  assert.match(r, /Link aberto no aparelho: https:\/\/www\.youtube\.com\/watch\?v=abc&t=10/);
  assert.match(perguntas[0], /abrir o link https:\/\/www\.youtube\.com\/watch\?v=abc&t=10/);
  assert.deepEqual(noAparelho(), [['am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'https://www.youtube.com/watch?v=abc&t=10']]);

  fs.writeFileSync(DEVICE_LOG, '');
  await run({ acao: 'abrir_link', link: "https://x.com/a';reboot;'", app: 'com.google.android.youtube.tv' });
  const [comando] = noAparelho();
  assert.equal(comando[0], 'am', 'nada além do am rodou (o reboot não)');
  assert.deepEqual(comando.slice(-2), ['-p', 'com.google.android.youtube.tv']);
  assert.ok(comando.includes("https://x.com/a';reboot;'"), JSON.stringify(comando));

  fs.writeFileSync(DEVICE_LOG, '');
  for (const link of ['file:///sdcard/x', 'javascript:alert(1)', 'intent://x#Intent;end', 'https://u:s@x.com/']) {
    assert.match(await run({ acao: 'abrir_link', link }), /^Erro:/, link);
  }
  assert.match(await run({ acao: 'abrir_link', link: 'https://x.com/', app: '-x' }), /"app" inválido/);
  assert.deepEqual(noAparelho(), []);
  assert.match(await run({ acao: 'abrir_link', link: 'https://nao-abre.example/' }), /não abriu o link/);
  assert.equal(await run({ acao: 'abrir_link', link: 'https://x.com/' }, nao), 'Ação de adb cancelada pelo usuário.');
});

test('teclas: dormir/acordar não alternam (power alterna); "liga" acorda', async () => {
  for (const [tecla, codigo] of [['dormir', 'KEYCODE_SLEEP'], ['desligar', 'KEYCODE_SLEEP'], ['acordar', 'KEYCODE_WAKEUP'], ['liga', 'KEYCODE_WAKEUP'], ['power', 'KEYCODE_POWER']]) {
    fs.writeFileSync(DEVICE_LOG, '');
    await run({ acao: 'tecla', tecla });
    assert.deepEqual(noAparelho(), [['input', 'keyevent', codigo]], tecla);
  }
  assert.equal(adb.teclaValida('dormir'), true);
  assert.equal(adb.teclaValida('KEYCODE_TV'), true);
  assert.equal(adb.teclaValida('a;reboot'), false);
});

test('argsDoComando: o terminal e as rotinas leem os comandos do mesmo jeito', () => {
  assert.deepEqual(adb.argsDoComando(['tecla', 'dormir']), { acao: 'tecla', tecla: 'dormir' });
  assert.deepEqual(adb.argsDoComando(['abrir', 'com.netflix.ninja']), { acao: 'abrir_app', app: 'com.netflix.ninja' });
  assert.deepEqual(adb.argsDoComando(['link', 'https://youtu.be/x', 'com.google.android.youtube.tv']), { acao: 'abrir_link', link: 'https://youtu.be/x', app: 'com.google.android.youtube.tv' });
  assert.deepEqual(adb.argsDoComando(['digitar', 'filme', 'de', 'ação']), { acao: 'digitar', texto: 'filme de ação' });
  assert.deepEqual(adb.argsDoComando([]), { acao: 'dispositivos' });
  assert.equal(adb.argsDoComando(['voar']), null);
});

test('regras do adb escritas como o comando: "adb(tecla *)" libera as teclas e só elas (antes nunca batia)', async () => {
  config.saveConfig({ permissoes: { permitir: ['adb(tecla *)', 'adb(abrir_app com.netflix*)'], negar: [] } });
  assert.equal(await run({ acao: 'tecla', tecla: 'ok' }, proibido), 'Tecla ok enviada.');
  assert.equal(await run({ acao: 'abrir_app', app: 'com.netflix.ninja' }, proibido), 'App com.netflix.ninja iniciado.');
  assert.equal(await run({ acao: 'digitar', texto: 'tecla x' }, nao), 'Ação de adb cancelada pelo usuário.', 'digitar não vira "tecla" pelo texto');
  assert.equal(await run({ acao: 'abrir_app', app: 'com.spotify.tv.android' }, nao), 'Ação de adb cancelada pelo usuário.');
  config.saveConfig({ permissoes: { permitir: ['adb(reiniciar*)'], negar: [] } });
  assert.equal(await run({ acao: 'reiniciar' }, nao), 'Ação de adb cancelada pelo usuário.', 'sensível pergunta mesmo com "permitir"');
});

test('v0.90.0: o que falta ou não serve é dito ANTES da confirmação (ela mostrava "parear com undefined")', async () => {
  const casos = [
    [{ acao: 'parear' }, /informe "codigo" com os 6 dígitos/],
    [{ acao: 'parear', codigo: '123456' }, /informe "alvo" como ip:porta DE PAREAMENTO/],
    [{ acao: 'conectar' }, /informe "alvo" com o ip do aparelho/],
    [{ acao: 'abrir_app' }, /informe "app": o nome/],
    [{ acao: 'fechar_app' }, /informe "app" \(o nome/],
    [{ acao: 'desinstalar' }, /informe "app"\./],
    [{ acao: 'limpar' }, /informe "app"\./],
    [{ acao: 'instalar', arquivo: 'nao-e-apk.txt' }, /informe "arquivo" com um \.apk/],
    [{ acao: 'tecla', tecla: 'constructor' }, /tecla "constructor" desconhecida/],
    [{ acao: 'tecla', tecla: '__proto__' }, /tecla "__proto__" desconhecida/],
    [{ acao: 'digitar' }, /informe "texto"/],
    [{ acao: 'digitar', texto: 'oi 😀' }, /não escreve 😀/],
    [{ acao: 'config', espaco: 'outro', chave: 'x' }, /"espaco" deve ser system, secure ou global/],
    [{ acao: 'shell' }, /informe "comando"/],
    [{ acao: 'tocar' }, /"x" precisa ser um número inteiro/],
    [{ acao: 'deslizar', x: 1, y: 2 }, /"x2" precisa ser um número inteiro/],
    [{ acao: 'abrir_link', link: 'javascript:alert(1)' }, /http:\/\/ ou https:\/\//],
  ];
  for (const [args, esperado] of casos) {
    fs.writeFileSync(LOG, '');
    const r = await run(args, proibido);
    assert.match(r, esperado, JSON.stringify(args));
    assert.equal(chamadas().length, 0, `${JSON.stringify(args)}: nada chega ao adb`);
  }
  // com tudo certo, continua perguntando como antes
  let perguntou = '';
  await run({ acao: 'parear', alvo: '192.168.0.5:37000', codigo: '123456' }, async (q) => { perguntou = q; return 'n'; });
  assert.match(perguntou, /parear com 192\.168\.0\.5:37000/);
});
