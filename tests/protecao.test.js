'use strict';
// v0.58.0: a proteção do celular (src/protecao, src/tools/protecaoTools.js, src/protecaoCommands.js).
//  - Os leitores com saídas de Android (dumpsys device_policy, cmd wifi status, ip neigh, appops...).
//  - Um celular de mentira atrás do adb falso (tests/fixtures/adbFalso.js): pm, appops, settings, dumpsys, cmd, ip,
//    ping guardam estado numa pasta e anotam cada comando que o "aparelho" executou. O adb falso junta os argumentos
//    sem escapar, como o real: os testes veem exatamente o que chegaria ao celular (e que um "$" chega inteiro).
//  - As travas: neutralizar/remover perguntam sempre; numa rotina só lê; convidado só link/mensagem/dicas; a senha
//    nunca aparece; o link nunca é aberto; o DNS volta sozinho se o celular ficar sem internet.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-protecao-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../src/protecao');
const comum = require('../src/protecao/comum');
const apps = require('../src/protecao/apps');
const dns = require('../src/protecao/dns');
const rede = require('../src/protecao/rede');
const golpes = require('../src/protecao/golpes');
const senha = require('../src/protecao/senha');
const aparelho = require('../src/protecao/aparelho');
const comandos = require('../src/protecaoCommands');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// ---------------------------------------------------------------------------
// Saídas de Android
// ---------------------------------------------------------------------------
const { criarCelularFalso, MALWARE, DEVICE_POLICY, DONO, VIZINHOS } = require('./fixtures/celularFalso');
const { FAKE, E, reiniciar, estado, conectar, executados, MUDANCAS } = criarCelularFalso();

// ---------------------------------------------------------------------------
// Leitores
// ---------------------------------------------------------------------------
test('leitores: getprop, seções, componentes (com $ e subtipo de teclado), dispositivos e o valor de um settings', () => {
  assert.deepEqual(comum.lerGetprop('[ro.build.version.sdk]: [34]\n[ro.product.model]: [SM-A155M]\nlixo\n[x]: []'), { 'ro.build.version.sdk': '34', 'ro.product.model': 'SM-A155M', x: '' });
  assert.deepEqual(comum.lerSecoes('@@um\na\nb\n@@dois\n\n@@tres\nc'), { um: 'a\nb', dois: '', tres: 'c' });
  assert.deepEqual(comum.lerComponentes('com.a/com.a.S$Interno:com.b/.T;-921088104;123:lixo sem barra:com.a/com.a.S$Interno').map((c) => c.componente), ['com.a/com.a.S$Interno', 'com.b/.T']);
  assert.deepEqual(comum.lerComponentes('null'), []);
  assert.equal(comum.valorDeSetting('null\n'), null);
  assert.equal(comum.valorDeSetting(' 1 \nlixo'), '1');
  assert.deepEqual(comum.lerDispositivos('List of devices attached\nABC\tdevice\n127.0.0.1:37000\tunauthorized\n\n'), [{ serial: 'ABC', estado: 'device' }, { serial: '127.0.0.1:37000', estado: 'unauthorized' }]);
  assert.deepEqual(comum.lerListaDePacotes('No operations.\ncom.x.y\npackage:com.z.w\ncom.x.y\nError: Unknown operation'), ['com.x.y', 'com.z.w']);
});

test('administradores: as políticas de cada um, o dono do aparelho e o perfil de trabalho (só quando existem)', () => {
  const a = apps.lerAdministradores(DEVICE_POLICY);
  assert.deepEqual(a.admins.map((x) => [x.componente, x.politicas]), [
    [`${MALWARE}/.Admin$Receptor`, ['force-lock', 'wipe-data', 'reset-password']],
    ['com.google.android.gms/com.google.android.gms.mdm.receivers.MdmDeviceAdminReceiver', ['wipe-data', 'force-lock']],
  ]);
  assert.equal(a.dono, null);
  assert.deepEqual(a.perfis, []);
  const d = apps.lerAdministradores(`${DEVICE_POLICY}\n${DONO}`);
  assert.equal(d.dono, 'com.empresa.mdm');
  assert.deepEqual(d.perfis, [{ pacote: 'com.trabalho.app', usuario: 10 }]);
  // uma linha que só COMEÇA com "Device Owner" não é o bloco do dono
  assert.equal(apps.lerAdministradores('  Device Owner Type: 0\n    package=com.falso.dono').dono, null);
});

test('origem, ícone e o tipo de bloqueio de tela', () => {
  assert.equal(apps.origemDe('com.android.vending', true).origem, 'loja');
  assert.equal(apps.origemDe('org.fdroid.fdroid', true).nome, 'F-Droid');
  assert.equal(apps.origemDe('com.google.android.packageinstaller', true).origem, 'arquivo');
  assert.equal(apps.origemDe('com.android.shell', true).origem, 'adb');
  assert.equal(apps.origemDe(null, true).origem, 'desconhecida');
  assert.equal(apps.origemDe('com.outro.app', true).origem, 'outro-app');
  assert.deepEqual([...apps.lerComIcone('com.a/.Main\ncom.b/com.b.Inicio\n')], ['com.a', 'com.b']);
  assert.equal(apps.lerComIcone('Error: Unknown option: --components'), null, 'sem a opção, ninguém vira "escondido"');
  assert.equal(aparelho.lerCredencial('    CredentialType: Pin'), 'PIN');
  assert.equal(aparelho.lerCredencial('CredentialType: None'), 'nenhum');
  assert.equal(aparelho.lerCredencial('CredentialType: -1'), 'nenhum');
  assert.equal(aparelho.lerCredencial('CredentialType: 1'), 'padrão');
  assert.equal(aparelho.lerCredencial('nada aqui'), null);
  assert.deepEqual(aparelho.idadeDoPatch('2025-09-05', new Date(Date.UTC(2026, 10, 17))), { data: '05/09/2025', meses: 14 });
  assert.equal(aparelho.idadeDoPatch('ontem'), null);
});

test('o aparelho: atualização velha, bootloader aberto, root, sem bloqueio e depuração ligada viram achados; um celular em dia fica limpo', () => {
  const agora = new Date(Date.UTC(2026, 10, 17));
  const ruim = aparelho.avaliarAparelho({
    pelo: 'adb', credencial: 'nenhum', su: ['/system/xbin/su'],
    props: { 'ro.build.version.security_patch': '2025-01-01', 'ro.boot.verifiedbootstate': 'orange', 'ro.build.type': 'userdebug', 'ro.crypto.state': 'unencrypted' },
    settings: { adb: '1', verificacao: '0', fontes: '1' },
  }, { agora });
  const niveis = Object.fromEntries(ruim.achados.map((a) => [a.titulo.split(' ').slice(0, 3).join(' '), a.nivel]));
  assert.equal(ruim.achados.find((a) => /Atualização de segurança/.test(a.titulo)).nivel, 'perigo');
  assert.ok(ruim.achados.some((a) => /Bootloader desbloqueado/.test(a.titulo) && a.nivel === 'atencao'));
  assert.ok(ruim.achados.some((a) => /root/.test(a.titulo)));
  assert.ok(ruim.achados.some((a) => /Sem senha/.test(a.titulo) && a.nivel === 'perigo'));
  assert.ok(ruim.achados.some((a) => /sem criptografia/.test(a.titulo) && a.nivel === 'perigo'));
  assert.ok(ruim.achados.some((a) => /Play Protect/.test(a.titulo)));
  assert.ok(Object.keys(niveis).length > 5);
  assert.ok(p.nota(ruim.achados) < 50);
  const bom = aparelho.avaliarAparelho({ pelo: 'adb', credencial: 'PIN', su: [], props: { 'ro.build.version.security_patch': '2026-10-01', 'ro.boot.verifiedbootstate': 'green', 'ro.build.type': 'user' }, settings: {} }, { agora });
  assert.deepEqual(bom.achados.map((a) => a.nivel), ['ok', 'ok']);
  assert.equal(p.nota(bom.achados), 100);
});

// ---------------------------------------------------------------------------
// Avaliar apps
// ---------------------------------------------------------------------------
const app = (o) => ({ terceiro: true, origem: 'loja', nomeOrigem: 'Google Play', poderes: [], politicas: [], escondido: false, confiavel: false, protegido: false, ...o });

test('avaliar um app: o golpe é PERIGO, o gerenciador de senhas da loja é atenção, o de fábrica nunca passa de atenção', () => {
  const golpe = apps.avaliarApp(app({ pacote: 'com.g', origem: 'arquivo', poderes: ['acessibilidade', 'sobreposicao'] }));
  assert.equal(golpe.nivel, 'perigo');
  assert.match(golpe.motivos[0], /tela preta/);
  assert.equal(golpe.motivos.length, 1, 'a combinação explica os dois poderes: nada repetido');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.bitwarden.x8', poderes: ['acessibilidade', 'sobreposicao'] })).nivel, 'atencao');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.anydesk.anydeskandroid' })).nivel, 'atencao');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.x', origem: 'arquivo', poderes: ['administrador'], politicas: ['force-lock', 'wipe-data'] })).nivel, 'perigo');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.x', poderes: ['administrador'], politicas: ['force-lock'] })).nivel, 'atencao');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.x', origem: 'arquivo', poderes: ['teclado'] })).nivel, 'perigo');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.x', origem: 'arquivo', escondido: true, poderes: ['notificacoes'] })).nivel, 'perigo');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.x', origem: 'arquivo' })).nivel, 'info');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.x' })).nivel, 'ok');
  const fabrica = apps.avaliarApp(app({ pacote: 'com.oem.x', terceiro: false, origem: 'sistema', poderes: ['acessibilidade', 'sobreposicao'], escondido: true }));
  assert.equal(fabrica.nivel, 'info');
  const confiavel = apps.avaliarApp(app({ pacote: 'com.g', origem: 'arquivo', poderes: ['acessibilidade', 'sobreposicao'], confiavel: true }));
  assert.equal(confiavel.nivel, 'ok');
  assert.equal(confiavel.motivos[0], 'você marcou como confiável');
  assert.equal(apps.avaliarApp(app({ pacote: 'com.termux', origem: 'arquivo', poderes: ['acessibilidade', 'sobreposicao'], protegido: true })).nivel, 'ok');
});

// ---------------------------------------------------------------------------
// O celular de mentira
// ---------------------------------------------------------------------------
test('pelo adb: lê os apps, os poderes, a origem, quem esconde o ícone, e só LÊ (nada muda no aparelho)', async () => {
  reiniciar();
  const c = await conectar();
  assert.equal(c.alvo, 'ABC123');
  const r = await apps.coletarApps(c.executar, { confiaveis: [] });
  assert.ok(!r.erro, r.erro);
  const de = (pac) => r.apps.find((a) => a.pacote === pac);
  const golpe = de(MALWARE);
  assert.equal(golpe.nivel, 'perigo');
  assert.equal(golpe.origem, 'arquivo');
  assert.equal(golpe.escondido, true);
  assert.deepEqual(golpe.poderes.sort(), ['acessibilidade', 'administrador', 'instalar', 'notificacoes', 'sobreposicao']);
  assert.deepEqual(golpe.politicas, ['force-lock', 'wipe-data', 'reset-password']);
  assert.equal(de('com.bitwarden.x8').nivel, 'atencao');
  assert.equal(de('com.anydesk.anydeskandroid').nivel, 'atencao');
  assert.equal(de('com.termux').nivel, 'ok');
  assert.equal(de('com.google.android.gms').nivel, 'info');
  assert.equal(r.apps[0].pacote, MALWARE, 'o mais grave primeiro');
  assert.deepEqual(executados().filter((x) => MUDANCAS.test(x)), [], 'ler não muda nada');
  const achados = apps.achadosDosApps(r.apps, r.estado);
  assert.equal(achados[0].nivel, 'perigo');
  assert.match(achados[0].fazer, new RegExp(`neutralizar ${MALWARE.replace(/\./g, '\\.')}`));
});

test('neutralizar: tira a acessibilidade (mantém a do gerenciador de senhas, com o "$" inteiro), a sobreposição, as notificações, o teclado, e para o app', async () => {
  reiniciar();
  const c = await conectar();
  const n = await p.neutralizar(c, MALWARE, { confiaveis: [] });
  assert.ok(!n.erro, n.erro);
  assert.ok(n.feitos.every((f) => f.ok), JSON.stringify(n.feitos));
  assert.equal(n.administrador, true);
  const feitos = executados().filter((x) => MUDANCAS.test(x));
  assert.deepEqual(feitos, [
    'settings put secure enabled_accessibility_services com.bitwarden.x8/com.x8.Accessibility$Svc',
    `appops set ${MALWARE} SYSTEM_ALERT_WINDOW deny`,
    `cmd notification disallow_listener ${MALWARE}/.Leitor`,
    `appops set ${MALWARE} REQUEST_INSTALL_PACKAGES deny`,
    `ime disable ${MALWARE}/.Teclado`,
    `am force-stop ${MALWARE}`,
    `pm disable-user --user 0 ${MALWARE}`,
  ]);
  assert.equal(estado('secure.enabled_accessibility_services'), 'com.bitwarden.x8/com.x8.Accessibility$Svc');
  assert.equal(estado('secure.enabled_notification_listeners'), 'com.google.android.gms/.Notif');
  assert.equal(estado('op.SYSTEM_ALERT_WINDOW'), 'com.bitwarden.x8\n');
  const depois = await apps.coletarApps(c.executar, {});
  const golpe = depois.apps.find((a) => a.pacote === MALWARE);
  assert.deepEqual(golpe.poderes, ['administrador']);
  assert.equal(golpe.desativado, true);
  // desfazer
  FAKE.limpar();
  const re = await p.reativar(c, MALWARE);
  assert.deepEqual(executados().filter((x) => MUDANCAS.test(x)), [`pm enable ${MALWARE}`, `pm unsuspend --user 0 ${MALWARE}`]);
  assert.ok(re.feitos.every((f) => f.ok));
});

test('neutralizar recusa o Termux, um app de fábrica e um "pacote" com comando no nome — e nada chega ao aparelho', async () => {
  reiniciar();
  const c = await conectar();
  for (const [pac, msg] of [['com.termux', /roda esta proteção/], ['com.google.android.gms', /veio de fábrica/], ['com.x;reboot', /pacote do app/], ['com.nao.existe', /não achei/]]) {
    FAKE.limpar();
    const n = await p.neutralizar(c, pac, { confiaveis: [] });
    assert.match(n.erro, msg, pac);
    assert.deepEqual(executados().filter((x) => MUDANCAS.test(x) || /reboot/.test(x)), [], pac);
  }
  assert.equal((await p.reativar(c, 'com.termux')).erro.includes('nunca é desativado'), true);
});

test('um app é o teclado em uso: troca para outro antes de desligar; a VPN: tira o "sem VPN, sem internet" antes', () => {
  const e = apps.montarEstado({
    terceiros: 'package:com.tec.mal  installer=null\npackage:com.vpn.mal  installer=null', teclado: 'com.tec.mal/.Ime', teclados: 'com.tec.mal/.Ime:com.google.android.inputmethod.latin/.LatinIME',
    vpn: 'com.vpn.mal', vpnbloqueio: '1', admins: '', acessibilidade: 'null', notificacoes: 'null',
  });
  assert.deepEqual(apps.planoNeutralizar('com.tec.mal', e).map((x) => x.argv.join(' ')).slice(0, 2), ['ime set com.google.android.inputmethod.latin/.LatinIME', 'ime disable com.tec.mal/.Ime']);
  const so = apps.montarEstado({ terceiros: 'package:com.tec.mal  installer=null', teclado: 'com.tec.mal/.Ime', teclados: 'com.tec.mal/.Ime', admins: '' });
  assert.equal(apps.planoNeutralizar('com.tec.mal', so)[0].argv.join(' '), 'ime reset', 'sem outro teclado: volta ao do sistema (nunca fica sem teclado)');
  assert.deepEqual(apps.planoNeutralizar('com.vpn.mal', e).map((x) => x.argv.join(' ')).slice(0, 2), ['settings put secure always_on_vpn_lockdown 0', 'settings delete secure always_on_vpn_app']);
  // o último serviço de acessibilidade: apaga a lista e desliga a acessibilidade
  const unico = apps.montarEstado({ terceiros: 'package:com.a.b  installer=null', acessibilidade: 'com.a.b/.S', admins: '' });
  assert.deepEqual(apps.planoNeutralizar('com.a.b', unico).map((x) => x.argv.join(' ')).slice(0, 2), ['settings delete secure enabled_accessibility_services', 'settings put secure accessibility_enabled 0']);
});

test('remover: administrador não desinstala — abre a tela dos administradores e deixa o app parado; o resto desinstala', async () => {
  reiniciar();
  const c = await conectar();
  const r = await p.remover(c, MALWARE, { confiaveis: [] });
  assert.equal(r.removido, false);
  assert.equal(r.precisaTirarAdministrador, true);
  assert.equal(r.telaAberta, true);
  const feitos = executados().filter((x) => MUDANCAS.test(x));
  assert.ok(feitos.includes(`pm uninstall ${MALWARE}`));
  assert.ok(feitos.includes('am start -n com.android.settings/.Settings$DeviceAdminSettingsActivity'), feitos.join('\n'));
  assert.equal(feitos.filter((x) => x === `pm disable-user --user 0 ${MALWARE}`).length, 2, 'desativado de novo depois da tentativa');
  FAKE.limpar();
  const ok = await p.remover(c, 'com.anydesk.anydeskandroid', { confiaveis: [] });
  assert.equal(ok.removido, true);
  assert.ok(!estado('terceiros').includes('anydesk'));
});

test('socorro (comando): mostra os apps em PERIGO, pergunta UMA vez e neutraliza só eles; "não" não muda nada', async () => {
  reiniciar();
  const impressas = [];
  const perguntas = [];
  const nao = await comandos.executar(['socorro'], { conectar, ask: async (q) => { perguntas.push(q); return 'n'; }, imprimir: (l) => impressas.push(l.texto), protecao: { ...p, lerConfiaveis: () => [] } });
  assert.equal(nao.codigo, 0);
  assert.equal(perguntas.length, 1);
  assert.match(perguntas[0], /Neutralizar este app agora/);
  assert.ok(impressas.some((t) => t.includes(MALWARE)));
  assert.ok(!impressas.some((t) => t.includes('bitwarden')), 'o gerenciador de senhas da loja não entra no socorro');
  assert.deepEqual(executados().filter((x) => MUDANCAS.test(x)), []);
  reiniciar();
  const sim = await comandos.executar(['socorro'], { conectar, ask: async () => 's', imprimir: () => {}, protecao: { ...p, lerConfiaveis: () => [] } });
  const feitos = executados().filter((x) => MUDANCAS.test(x));
  assert.ok(feitos.includes(`pm disable-user --user 0 ${MALWARE}`));
  assert.ok(!feitos.some((x) => /bitwarden|anydesk|termux/.test(x) && !x.startsWith('settings put secure enabled_accessibility_services')), feitos.join('\n'));
  assert.ok(feitos.some((x) => x.startsWith('am start -n com.android.settings')), 'abre a tela dos administradores');
  const texto = sim.linhas.map((l) => l.texto).join('\n');
  assert.match(texto, /ligue AGORA para o banco/);
});

test('socorro sem adb: o caminho pelo próprio celular (modo de segurança) e o que fazer se caiu no golpe', async () => {
  const r = await comandos.executar(['socorro'], { conectar: async () => ({ erro: 'nenhum aparelho conectado pelo adb.', ajuda: [] }), ask: async () => 's', imprimir: () => {} });
  const texto = r.linhas.map((l) => l.texto).join('\n');
  assert.match(texto, /MODO DE SEGURANÇA/);
  assert.match(texto, /Apps de administração do dispositivo/);
  assert.match(texto, /boletim de ocorrência/);
  assert.equal(r.codigo, 1);
});

// ---------------------------------------------------------------------------
// DNS
// ---------------------------------------------------------------------------
const semEspera = { testar: async () => ({ ok: true }), dormir: async () => {} };

test('DNS: liga o filtro (servidor antes do modo), espera o Android validar, confere um site e um anúncio bloqueado', async () => {
  reiniciar();
  const c = await conectar();
  const antes = await dns.lerEstadoDns(c.executar);
  assert.deepEqual([antes.modo, antes.host, antes.validado], ['opportunistic', null, null]);
  const r = await dns.aplicarDns(c.executar, dns.PERFIS.familia.host, semEspera);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.depois.validado, true);
  assert.deepEqual(r.depois.enderecos, ['94.140.14.15', '94.140.15.16']);
  assert.equal(r.anuncioBloqueado, true);
  const puts = executados().filter((x) => x.startsWith('settings put'));
  assert.deepEqual(puts, ['settings put global private_dns_specifier family.adguard-dns.com', 'settings put global private_dns_mode hostname']);
  assert.ok(executados().some((x) => x === 'ping -c 1 -W 3 google.com'));
  assert.deepEqual(dns.avaliarDns(r.depois).map((a) => a.nivel), ['ok']);
  const des = await dns.desligarDns(c.executar);
  assert.equal(des.ok, true);
  assert.equal(estado('global.private_dns_mode'), 'opportunistic');
});

test('DNS: se o celular ficar sem internet, volta sozinho ao que era (inclusive a um servidor que já estava)', async () => {
  reiniciar();
  const c = await conectar();
  fs.writeFileSync(path.join(E, 'global.private_dns_mode'), 'hostname');
  fs.writeFileSync(path.join(E, 'global.private_dns_specifier'), 'dns.quad9.net');
  fs.writeFileSync(path.join(E, 'dns-quebrado'), '');
  const r = await dns.aplicarDns(c.executar, dns.PERFIS.anuncios.host, { ...semEspera, tentativas: 3 });
  assert.equal(r.ok, false);
  assert.equal(r.revertido, true);
  assert.equal(estado('global.private_dns_mode'), 'hostname');
  assert.equal(estado('global.private_dns_specifier'), 'dns.quad9.net');
  // do automático: volta ao automático e limpa o servidor
  reiniciar();
  fs.writeFileSync(path.join(E, 'dns-quebrado'), '');
  const r2 = await dns.aplicarDns(c.executar, dns.PERFIS.familia.host, { ...semEspera, tentativas: 2 });
  assert.equal(r2.revertido, true);
  assert.equal(estado('global.private_dns_mode'), 'opportunistic');
  assert.equal(estado('global.private_dns_specifier'), '');
});

test('DNS: com a rede bloqueando a porta 853 ou um certificado errado, nada é gravado', async () => {
  reiniciar();
  const c = await conectar();
  const r = await dns.aplicarDns(c.executar, dns.PERFIS.familia.host, { testar: async () => ({ ok: false, motivo: 'prazo' }), dormir: async () => {} });
  assert.equal(r.ok, false);
  assert.equal(r.teste.motivo, 'prazo');
  assert.deepEqual(executados().filter((x) => /^settings (put|delete)/.test(x)), []);
  assert.match(dns.textoDoTeste({ motivo: 'prazo' }, 'x.y'), /porta 853/);
  assert.match(dns.textoDoTeste({ motivo: 'certificado', detalhe: 'SELF_SIGNED_CERT_IN_CHAIN' }, 'x.y'), /interceptando/);
  assert.equal((await dns.aplicarDns(c.executar, 'nome com espaço', semEspera)).ok, false);
  assert.equal((await dns.aplicarDns(c.executar, "a.b'; reboot; '", semEspera)).ok, false);
  assert.ok(!executados().some((x) => /reboot/.test(x)));
});

test('DNS: perfis, apelidos, o teste de TLS (certificado, prazo) e o que cada estado quer dizer', async () => {
  assert.equal(dns.escolherPerfil('+18').chave, 'adulto');
  assert.equal(dns.escolherPerfil('Anúncios').chave, 'anuncios');
  assert.equal(dns.escolherPerfil('criança').host, 'family.adguard-dns.com');
  assert.equal(dns.escolherPerfil('qualquer'), null);
  assert.equal(dns.perfilDoHost('FAMILY-FILTER-DNS.CLEANBROWSING.ORG').chave, 'rigoroso');
  assert.equal(dns.validarHost('abc123.dns.nextdns.io'), true);
  assert.equal(dns.validarHost('-x.com'), false);
  const socket = (fn) => (opts, cb) => { const s = new EventEmitter(); s.destroy = () => {}; setImmediate(() => fn(s, cb)); return s; };
  assert.deepEqual(await dns.testarTls('x.y', { conectar: socket((s, cb) => { s.authorized = true; cb(); }) }), { ok: true });
  assert.equal((await dns.testarTls('x.y', { conectar: socket((s) => s.emit('error', Object.assign(new Error('x'), { code: 'SELF_SIGNED_CERT_IN_CHAIN' }))) })).motivo, 'certificado');
  assert.equal((await dns.testarTls('x.y', { conectar: socket((s) => s.emit('error', Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))) })).motivo, 'rede');
  assert.equal((await dns.testarTls('x.y', { prazoMs: 30, conectar: socket(() => {}) })).motivo, 'prazo');
  assert.equal(dns.avaliarDns({ modo: 'off' })[0].nivel, 'atencao');
  assert.equal(dns.avaliarDns({ modo: 'opportunistic' })[0].nivel, 'info');
  assert.equal(dns.avaliarDns({ modo: 'hostname', host: 'dns.quad9.net', validado: false })[0].nivel, 'atencao');
  assert.match(dns.avaliarDns({ modo: 'hostname', host: 'dns.quad9.net', validado: true })[0].titulo, /Quad9 \(funcionando\)/);
  assert.deepEqual(dns.lerValidacao('UsePrivateDns: true PrivateDnsServerName: a.b ValidatedPrivateDnsAddresses: [/1.1.1.1,/2606:4700::1111]', 'a.b'), { validado: true, enderecos: ['1.1.1.1', '2606:4700::1111'] });
  assert.equal(dns.lerValidacao('PrivateDnsServerName: outro.c', 'a.b').validado, false);
  assert.equal(dns.lerValidacao('', 'a.b').validado, null);
});

// ---------------------------------------------------------------------------
// Rede
// ---------------------------------------------------------------------------
test('rede pelo adb: Wi-Fi aberto, WPS no roteador, alguém com o endereço físico do roteador; e a interceptação de cadeado', async () => {
  reiniciar();
  const c = await conectar();
  const d = await rede.coletarRede({ conexao: c, testarPortalFn: async () => ({ resultado: 'ok' }), testarInterceptacaoFn: async () => ({ resultado: 'interceptada', sites: [{ host: 'www.google.com', resultado: 'certificado', codigo: 'SELF_SIGNED_CERT_IN_CHAIN' }] }), interfacesFn: () => ({}) });
  assert.equal(d.wifi.ssid, 'Cafe Gratis');
  assert.equal(d.wifi.seguranca, 'aberta');
  assert.equal(d.wifi.wps, true);
  assert.equal(d.gateway, '192.168.0.1');
  assert.deepEqual(d.arp, { mac: 'aa:bb:cc:dd:ee:01', outros: ['192.168.0.66'] });
  const a = rede.avaliarRede(d);
  const de = (re) => a.find((x) => re.test(x.titulo));
  assert.equal(de(/é aberto \(sem senha\)/).nivel, 'atencao');
  assert.equal(de(/WPS/).nivel, 'info');
  assert.equal(de(/mesmo endereço físico do roteador/).nivel, 'atencao');
  assert.equal(de(/no meio das conexões com cadeado/).nivel, 'perigo');
  assert.equal(de(/Sem VPN/).nivel, 'info');
  assert.ok(de(/DNS privado no automático/));
  assert.deepEqual(executados().filter((x) => MUDANCAS.test(x)), []);
  // com a VPN ligada, a rede aberta deixa de ser atenção
  fs.writeFileSync(path.join(E, 'ifaces'), '30: wlan0    inet 192.168.0.10/24 scope global wlan0\n41: tun0    inet 10.7.0.2/32 scope global tun0\n');
  const comVpn = rede.avaliarRede(await rede.coletarRede({ conexao: c, testes: false, interfacesFn: () => ({}) }));
  assert.equal(comVpn.find((x) => /é aberto/.test(x.titulo)).nivel, 'info');
  assert.ok(comVpn.some((x) => /VPN ligada \(tun0\)/.test(x.titulo)));
});

test('rede: leitores do Wi-Fi (tipo de segurança, redes salvas, flags), rota, vizinhos e o nome com controles', () => {
  assert.equal(rede.lerWifiStatus('Wifi is connected to "Casa"\nWifiInfo: SSID: "Casa", BSSID: 10:20:30:40:50:60, Security type: 4, Supplicant state: COMPLETED').seguranca, 'wpa3');
  assert.equal(rede.lerWifiStatus('Wifi is disabled').ligado, false);
  assert.equal(rede.lerWifiStatus("Unknown command: 'status'"), null, 'Android antigo: não finge que o Wi-Fi está desligado');
  assert.deepEqual(rede.lerRedesSalvas('Network Id      SSID       Security type\n0   "Casa da Vó"   wpa2-psk\n1  Escola  owe\n'), [{ id: 0, ssid: 'Casa da Vó', seguranca: 'wpa2' }, { id: 1, ssid: 'Escola', seguranca: 'owe' }]);
  assert.deepEqual(rede.segurancaDasFlags('[WPA2-EAP-CCMP][ESS]'), { tipo: 'empresa', wps: false });
  assert.deepEqual(rede.segurancaDasFlags('[WEP][ESS]'), { tipo: 'wep', wps: false });
  assert.deepEqual(rede.segurancaDasFlags('[RSN-SAE-CCMP][ESS][WPS]'), { tipo: 'wpa3', wps: true });
  assert.equal(rede.segurancaDasFlags(''), null);
  assert.deepEqual(rede.lerRota('8.8.8.8 via 10.0.0.1 dev wlan0 table 1021 src 10.0.0.5 uid 0'), { gateway: '10.0.0.1', interface: 'wlan0', ip: '10.0.0.5' });
  assert.equal(rede.lerVizinhos(VIZINHOS).length, 3, 'sem FAILED nem IPv6');
  assert.equal(rede.limparSsid(`"Wi${String.fromCodePoint(7)}Fi${String.fromCodePoint(0x202e)} grátis"`), 'Wi Fi grátis');
  assert.equal(rede.limparSsid('<unknown ssid>'), null);
  assert.equal(rede.suspeitaArp(rede.lerVizinhos('192.168.0.1 dev wlan0 lladdr aa:aa:aa:aa:aa:aa REACHABLE'), '192.168.0.1'), null);
});

test('rede num Android sem "cmd wifi": o Wi-Fi vem pelo Termux:API (com a segurança pela varredura)', async () => {
  reiniciar();
  fs.writeFileSync(path.join(E, 'wifi-status'), "Unknown command: 'status'\n");
  const c = await conectar();
  const pedidos = [];
  const termux = {
    rodar: async (nome) => {
      pedidos.push(nome);
      if (nome === 'termux-wifi-connectioninfo') return { ok: true, saida: JSON.stringify({ ssid: 'Casa da Vó', bssid: '10:20:30:40:50:60', supplicant_state: 'COMPLETED', ip: '192.168.0.10' }) };
      return { ok: true, saida: JSON.stringify([{ bssid: '10:20:30:40:50:60', ssid: 'Casa da Vó', capabilities: '[WPA2-PSK-CCMP][RSN-PSK-CCMP][ESS][WPS]' }]) };
    },
    explicar: () => 'sem termux',
  };
  const d = await rede.coletarRede({ conexao: c, termux, testes: false, interfacesFn: () => ({}) });
  assert.deepEqual(pedidos, ['termux-wifi-connectioninfo', 'termux-wifi-scaninfo']);
  assert.equal(d.wifi.ssid, 'Casa da Vó');
  assert.equal(d.wifi.seguranca, 'wpa2');
  assert.equal(d.wifi.wps, true);
  assert.equal(d.gateway, '192.168.0.1', 'o resto continua vindo do adb');
  const a = rede.avaliarRede(d);
  assert.ok(a.some((x) => x.nivel === 'ok' && /"Casa da Vó": WPA2/.test(x.titulo)));
  assert.ok(!a.some((x) => /desligado/.test(x.titulo)));
});

test('testes de conexão: o 204 do Android (portal, página alterada, sem internet) e o cadeado (interceptado, relógio, ok)', async () => {
  const get = (status, { corpo = '', headers = {}, erro } = {}) => (url, opts, cb) => {
    assert.equal(url, rede.URL_204, 'só o endereço fixo');
    const req = new EventEmitter();
    req.destroy = () => {};
    setImmediate(() => {
      if (erro) { req.emit('error', Object.assign(new Error(erro), { code: erro })); return; }
      const res = new EventEmitter();
      Object.assign(res, { statusCode: status, headers, destroy: () => {} });
      cb(res);
      if (corpo) res.emit('data', Buffer.from(corpo));
      res.emit('end');
    });
    return req;
  };
  assert.equal((await rede.testarPortal({ get: get(204) })).resultado, 'ok');
  assert.deepEqual(await rede.testarPortal({ get: get(302, { headers: { location: 'http://login.cafe.com/entrar' } }) }), { resultado: 'portal', status: 302, destino: 'login.cafe.com' });
  assert.equal((await rede.testarPortal({ get: get(200, { corpo: '<html>login</html>' }) })).resultado, 'portal');
  assert.equal((await rede.testarPortal({ get: get(204, { corpo: 'x' }) })).resultado, 'alterada');
  assert.equal((await rede.testarPortal({ get: get(0, { erro: 'ENOTFOUND' }) })).resultado, 'sem-internet');
  const tlsFalso = (codigos) => (opts, cb) => {
    const s = new EventEmitter();
    s.destroy = () => {};
    setImmediate(() => { const cod = codigos[opts.host]; if (cod) s.emit('error', Object.assign(new Error(cod), { code: cod })); else { s.authorized = true; cb(); } });
    return s;
  };
  assert.equal((await rede.testarInterceptacao({ conectar: tlsFalso({}) })).resultado, 'ok');
  assert.equal((await rede.testarInterceptacao({ conectar: tlsFalso({ 'www.google.com': 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' }) })).resultado, 'interceptada');
  assert.equal((await rede.testarInterceptacao({ conectar: tlsFalso({ 'www.google.com': 'CERT_HAS_EXPIRED', 'www.cloudflare.com': 'CERT_HAS_EXPIRED' }) })).resultado, 'relogio');
  assert.equal((await rede.testarInterceptacao({ conectar: tlsFalso({ 'www.google.com': 'ENOTFOUND', 'www.cloudflare.com': 'ENOTFOUND' }) })).resultado, 'sem-internet');
  // num portal, o teste do cadeado não roda (daria "interceptada" à toa)
  let rodou = false;
  const d = await rede.coletarRede({ conexao: null, termux: { rodar: async () => ({ ok: false, motivo: 'sem-comando' }), explicar: () => 'sem termux' }, testarPortalFn: async () => ({ resultado: 'portal' }), testarInterceptacaoFn: async () => { rodou = true; return {}; }, interfacesFn: () => ({ tun0: [] }) });
  assert.equal(rodou, false);
  assert.equal(d.vpn.ativa, true);
});

// ---------------------------------------------------------------------------
// Golpes
// ---------------------------------------------------------------------------
test('link: o site de verdade, marcas e governo imitados, letras de outro alfabeto, números no lugar de letras, APK, hospedagem aberta', () => {
  const casos = [
    ['https://itau-seguranca.com/login', 'perigo', /Usa o nome Itaú, mas o site é itau-seguranca\.com/],
    ['https://itau.com.br@golpe.xyz/entrar', 'perigo', /O site de verdade é golpe\.xyz/],
    ['https://xn--80ak6aa92e.com', 'perigo', /outro alfabeto/],
    ['https://www.gov-br.app/cpf', 'perigo', /Parece do governo/],
    ['https://1tau.com.br', 'perigo', /trocando letras por números/],
    ['https://rnercadolivre.com.br', 'perigo', /imita mercadolivre\.com\.br/],
    ['https://download.top/banco.apk', 'perigo', /baixa um app/],
    ['https://santander.com.br.atualiza-cadastro.click/', 'perigo', /Usa o nome Santander/],
    ['https://amazom.com.br', 'atencao', /quase igual a amazon\.com\.br/],
    ['https://bit.ly/3abc', 'atencao', /encurtado/],
    ['http://192.168.0.1/x', 'atencao', /número \(IP\)/],
    ['https://banco.web.app', 'atencao', /hospedagem em que qualquer um publica/],
    ['javascript:alert(1)', 'perigo', /não é de um site/],
    ['https://www.itau.com.br/pix', 'ok', null],
    ['receita.fazenda.gov.br', 'ok', null],
    ['https://www.gov.uk', 'ok', null],
    ['pineapple.com', 'ok', null],
    ['https://caixadeferramentas.com.br', 'ok', null],
    ['https://lh3.googleusercontent.com/a', 'ok', null],
    ['https://login.microsoftonline.com', 'ok', null],
  ];
  for (const [link, nivel, re] of casos) {
    const r = golpes.analisarLink(link);
    assert.equal(r.nivel, nivel, `${link}: ${JSON.stringify(r.sinais)}`);
    if (re) assert.ok(r.sinais.some((s) => re.test(s.titulo)), `${link}: ${r.sinais.map((s) => s.titulo).join(' | ')}`);
  }
  assert.ok(golpes.analisarLink('isso não é link').erro);
  assert.equal(golpes.dominioRegistravel('a.b.itau.com.br'), 'itau.com.br');
  assert.equal(golpes.dominioRegistravel('x.y.exemplo.co.uk'), 'exemplo.co.uk');
  assert.equal(golpes.distancia('nubank', 'nubamk'), 1);
  assert.deepEqual(golpes.desfazerTrocas('1tau'), ['itau', 'ltau']);
});

test('link: a lista da Cloudflare é consultada pelo endereço FIXO (só o nome do site vai); o link nunca é aberto', async () => {
  const pedidos = [];
  const fetchFn = async (url, o) => {
    pedidos.push({ url, o });
    const u = new URL(url);
    const nome = u.searchParams.get('name');
    const corpo = nome === 'golpe.example' ? { Status: 0, Answer: [{ type: 1, data: '0.0.0.0' }] } : nome === 'sumiu.example' ? { Status: 3 } : { Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] };
    return { ok: true, status: 200, json: async () => corpo };
  };
  const r = await golpes.verificarLink('https://golpe.example/pagar?x=1', { fetchFn });
  assert.equal(r.nivel, 'perigo');
  assert.match(r.sinais[0].titulo, /lista de sites perigosos/);
  assert.equal((await golpes.verificarLink('https://sumiu.example/', { fetchFn })).sinais.some((s) => /não existe/.test(s.titulo)), true);
  assert.equal((await golpes.verificarLink('https://bom.example/', { fetchFn })).nivel, 'ok');
  for (const { url, o } of pedidos) {
    const u = new URL(url);
    assert.equal(u.host, 'security.cloudflare-dns.com');
    assert.equal(u.pathname, '/dns-query');
    assert.ok(!url.includes('/pagar'), 'o caminho do link não vai');
    assert.equal(o.redirect, 'error');
  }
  const semConsulta = [];
  await golpes.verificarLink('https://golpe.example/', { consultar: false, fetchFn: async (u) => { semConsulta.push(u); return {}; } });
  assert.deepEqual(semConsulta, []);
  const falhou = await golpes.verificarLink('https://a.example/', { fetchFn: async () => { throw new Error('offline'); } });
  assert.match(falhou.consulta.erro, /offline/);
});

test('mensagem: os golpes comuns (falso parente, código, falsa central com app, taxa dos Correios, prêmio) e uma mensagem normal', async () => {
  const casos = [
    ['Oi mãe, troquei de número, salva esse aqui. Preciso de um pix urgente de 800 reais', 'perigo', [/troquei de número/, /Pede dinheiro COM pressa/]],
    ['Me passa o código de 6 dígitos que chegou aí no seu WhatsApp', 'perigo', [/Pede um código/]],
    ['Central de segurança: seu cartão foi clonado. Instale o AnyDesk para o estorno', 'perigo', [/instalar um app ou mostrar a sua tela/, /central do banco/]],
    ['Correios: encomenda retida. Pague a taxa de liberação em https://correios-rastreio.top/pagar', 'perigo', [/taxa de entrega/, /Link suspeito/]],
    ['Parabéns! Você foi sorteado e ganhou um prêmio. Resgate o prêmio hoje', 'atencao', [/prêmio/]],
    ['Seu CPF será bloqueado, regularize sua situação', 'atencao', [/CPF/]],
    ['Compartilhe a tela na chamada para eu te ajudar com o app do banco', 'perigo', [/mostrar a sua tela/]],
    ['Reunião amanhã às 10h, leva o relatório.', 'ok', []],
  ];
  for (const [texto, nivel, res] of casos) {
    const r = await golpes.verificarMensagem(texto, { consultar: false });
    assert.equal(r.nivel, nivel, `${texto}: ${r.sinais.map((s) => s.titulo).join(' | ')}`);
    for (const re of res) assert.ok(r.sinais.some((s) => re.test(s.titulo)), `${texto} — ${re}`);
  }
  const ok = await golpes.verificarMensagem('Reunião amanhã', { consultar: false });
  assert.match(ok.conclusao, /não garante/);
  assert.ok((await golpes.verificarMensagem('   ')).erro);
});

// ---------------------------------------------------------------------------
// Senha
// ---------------------------------------------------------------------------
test('senha: a força (as comuns, com enfeite, datas, frases) e uma nova aleatória com tudo', () => {
  const nivel = (s) => senha.forcaDaSenha(s).nivel;
  for (const fraca of ['123456', 'flamengo2024', 'Flamengo@2024', 'P@ssw0rd', '15/03/1990', 'aaaaaaaaaaaa', 'qwerty123', 'abcdef']) assert.equal(nivel(fraca), 'muito fraca', fraca);
  assert.equal(nivel('minhasenha'), 'fraca');
  assert.equal(nivel('correct horse battery staple'), 'razoável', 'frase de 4 palavras comuns: conta por palavra');
  assert.equal(nivel('x7#Kq9!mPz2&vL4w'), 'muito forte');
  assert.ok(senha.forcaDaSenha('12345').dicas.some((d) => /mais usadas/.test(d)));
  let n = 0;
  const g = senha.gerarSenha({ tamanho: 20, aleatorio: (max) => (n++ * 7) % max });
  assert.equal(g.length, 20);
  for (const grupo of Object.values(senha.GRUPOS)) assert.ok([...g].some((ch) => grupo.includes(ch)), grupo);
  assert.equal(senha.gerarSenha({ tamanho: 3 }).length, 12, 'no mínimo 12');
  assert.equal(senha.gerarSenha({ tamanho: 999 }).length, 64);
  assert.ok(![...senha.gerarSenha({ simbolos: false })].some((ch) => senha.GRUPOS.simbolos.includes(ch)));
  assert.notEqual(senha.gerarSenha(), senha.gerarSenha());
});

test('senha vazada: só os 5 primeiros caracteres do SHA-1 vão (com padding); a resposta é comparada aqui', async () => {
  const crypto = require('crypto');
  const sha1 = crypto.createHash('sha1').update('Flamengo@2024').digest('hex').toUpperCase();
  const pedidos = [];
  const fetchFn = async (url, o) => {
    pedidos.push({ url, o });
    return { ok: true, status: 200, text: async () => `0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n${sha1.slice(5)}:4321\r\nFFFFF00000000000000000000000000000000:0\r\n` };
  };
  assert.deepEqual(await senha.vezesVazada('Flamengo@2024', { fetchFn }), { vezes: 4321 });
  assert.equal(pedidos[0].url, `https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`);
  assert.equal(pedidos[0].o.headers['Add-Padding'], 'true');
  assert.ok(!JSON.stringify(pedidos).includes('Flamengo'), 'a senha não vai');
  assert.ok(!JSON.stringify(pedidos).includes(sha1.slice(5)), 'nem o resto do código dela');
  assert.deepEqual(await senha.vezesVazada('outra', { fetchFn }), { vezes: 0 });
  assert.match((await senha.vezesVazada('x', { fetchFn: async () => ({ ok: false, status: 503 }) })).erro, /503/);
});

test('comando "senha": digitada escondida, nunca aparece na saída; no argumento é recusada', async () => {
  const fetchFn = async () => ({ ok: true, text: async () => '' });
  const r = await comandos.executar(['senha'], { perguntarSegredos: async () => ['Flamengo@2024'], fetchFn });
  const texto = r.linhas.map((l) => l.texto).join('\n');
  assert.ok(!texto.includes('Flamengo@2024'));
  assert.match(texto, /muito fraca/);
  assert.match(texto, /não aparece nos vazamentos/);
  const arg = await comandos.executar(['senha', 'Flamengo@2024'], {});
  assert.equal(arg.codigo, 1);
  assert.match(arg.linhas.at(-1).texto, /histórico/);
  const nova = await comandos.executar(['senha', 'gerar', '--tamanho', '18'], {});
  assert.equal(nova.linhas[0].texto.length, 18);
  assert.equal((await comandos.executar(['senha'], { perguntarSegredos: async () => [''] })).codigo, 1);
});

// ---------------------------------------------------------------------------
// Vigilância
// ---------------------------------------------------------------------------
test('vigiar --agir: um app de fora da loja que GANHA acessibilidade e sobreposição é parado na hora; da loja só avisa; os de antes ficam', async () => {
  reiniciar();
  const eventos = [];
  const notificacoes = [];
  let ciclo = 0;
  await p.vigiar({
    conectar, intervaloMs: 1, agir: true, ciclos: 3, confiaveis: () => [],
    notificar: async (t, x) => { notificacoes.push(`${t} | ${x}`); return 'enviada'; },
    aoEvento: (ev) => eventos.push(ev),
    dormir: async () => {
      ciclo++;
      if (ciclo === 1) {
        // um golpe instalado por arquivo liga acessibilidade + sobreposição; um app da loja liga acessibilidade
        fs.appendFileSync(path.join(E, 'terceiros'), 'com.novo.golpe com.google.android.packageinstaller\ncom.loja.leitor com.android.vending\n');
        fs.writeFileSync(path.join(E, 'secure.enabled_accessibility_services'), `${estado('secure.enabled_accessibility_services')}:com.novo.golpe/.S:com.loja.leitor/.Leitor`);
        fs.appendFileSync(path.join(E, 'op.SYSTEM_ALERT_WINDOW'), 'com.novo.golpe\n');
        FAKE.limpar();
      }
    },
  });
  assert.equal(eventos[0].tipo, 'inicio');
  const parado = eventos.find((e) => e.tipo === 'neutralizado');
  assert.equal(parado.app.pacote, 'com.novo.golpe');
  const aviso = eventos.find((e) => e.tipo === 'aviso');
  assert.equal(aviso.app.pacote, 'com.loja.leitor');
  const feitos = executados().filter((x) => MUDANCAS.test(x));
  assert.ok(feitos.includes('pm disable-user --user 0 com.novo.golpe'));
  assert.ok(!feitos.some((x) => /disable-user.*(com\.loja\.leitor|atualiza|termux)/.test(x)), feitos.join('\n'));
  assert.ok(notificacoes.some((n) => /com\.novo\.golpe foi parado/.test(n) && /reativar com\.novo\.golpe/.test(n)));
  assert.ok(notificacoes.some((n) => /com\.loja\.leitor/.test(n) && /neutralizar com\.loja\.leitor/.test(n)));
  assert.ok(!eventos.some((e) => e.app && e.app.pacote === MALWARE && e.tipo !== 'inicio'), 'o que já estava antes não é parado sozinho');
});

test('vigiar sem --agir só avisa; sem adb avisa uma vez e continua; confiável não gera aviso', async () => {
  reiniciar();
  const eventos = [];
  let ciclo = 0;
  let semAdb = false;
  await p.vigiar({
    conectar: async () => (semAdb ? { erro: 'nenhum aparelho conectado pelo adb.' } : conectar()), intervaloMs: 1, agir: false, ciclos: 5,
    confiaveis: () => ['com.meu.app'], notificar: async () => 'enviada', aoEvento: (ev) => eventos.push(ev),
    dormir: async () => {
      ciclo++;
      if (ciclo === 1) {
        fs.appendFileSync(path.join(E, 'terceiros'), 'com.novo.golpe null\ncom.meu.app null\n');
        fs.writeFileSync(path.join(E, 'secure.enabled_accessibility_services'), 'com.novo.golpe/.S:com.meu.app/.S');
        fs.writeFileSync(path.join(E, 'op.SYSTEM_ALERT_WINDOW'), 'com.novo.golpe\ncom.meu.app\n');
        FAKE.limpar();
      }
      semAdb = ciclo === 2 || ciclo === 3;
    },
  });
  assert.ok(eventos.some((e) => e.tipo === 'aviso' && e.app.pacote === 'com.novo.golpe'));
  assert.ok(!eventos.some((e) => e.tipo === 'neutralizado'));
  assert.ok(!eventos.some((e) => e.tipo === 'aviso' && e.app.pacote === 'com.meu.app'));
  assert.equal(eventos.filter((e) => e.tipo === 'sem-adb').length, 1);
  assert.ok(eventos.some((e) => e.tipo === 'adb-voltou'));
  assert.deepEqual(executados().filter((x) => MUDANCAS.test(x)), []);
});

// ---------------------------------------------------------------------------
// A ferramenta e o comando
// ---------------------------------------------------------------------------
test('ferramenta "protecao": sob demanda, com o preset do guardião; convidado e rotina têm limites', async () => {
  const tools = require('../src/tools');
  const { PRESETS } = require('../src/personalAgents');
  assert.ok(tools.nomesSobDemanda().includes('protecao'));
  // v0.60.0: o guardião também tem o antivírus
  assert.deepEqual([...PRESETS.protecao], ['protecao', 'reversa', 'antivirus']);
  assert.ok(!(await tools.getAllDeclarations()).some((d) => d.name === 'protecao'), 'o chat comum não vê');
  assert.deepEqual((await tools.getAllDeclarations(PRESETS.protecao)).map((d) => d.name).sort(), ['antivirus', 'protecao', 'reversa']);
  const pt = require('../src/tools/protecaoTools');
  pt._testar({ papel: () => 'guest', suspensas: () => false });
  assert.match(await pt.realizar({ acao: 'apps' }), /convidado/);
  assert.match(await pt.realizar({ acao: 'link', url: 'https://1tau.com.br', consultar: false }), /imita itau\.com\.br/);
  pt._testar({ papel: () => null, suspensas: () => true });
  assert.match(await pt.realizar({ acao: 'neutralizar', pacote: MALWARE }), /rotina/);
  assert.match(await pt.realizar({ acao: 'dicas' }), /Para não cair/);
  assert.match(await pt.realizar({ acao: 'qualquer' }), /precisa de "acao"/);
  pt._testar({ suspensas: () => false });
});

test('ferramenta: neutralizar e remover perguntam SEMPRE (mesmo com regra "permitir"); "não" não muda nada; dns_ligar com regra não pergunta', async () => {
  reiniciar();
  const pt = require('../src/tools/protecaoTools');
  const perguntas = [];
  let resposta = 'n';
  const cfg = { permissoes: { permitir: ['protecao(*)'] } };
  pt._testar({ papel: () => null, suspensas: () => false, loadConfig: () => cfg, conectar, ask: async (q) => { perguntas.push(q); return resposta; }, dnsOpcoes: semEspera });
  const p0 = { ...p, lerConfiaveis: () => [] };
  pt._testar({ protecao: () => p0 });
  assert.match(await pt.realizar({ acao: 'neutralizar', pacote: MALWARE }), /não autorizou/);
  assert.equal(perguntas.length, 1);
  assert.match(perguntas[0], /NEUTRALIZAR/);
  assert.match(perguntas[0], /desligar o serviço de acessibilidade dele/);
  assert.deepEqual(executados().filter((x) => MUDANCAS.test(x)), []);
  resposta = 's';
  const feito = await pt.realizar({ acao: 'neutralizar', pacote: MALWARE });
  assert.match(feito, /desativar o app/);
  assert.match(feito, /reativar/);
  assert.equal(perguntas.length, 2);
  // dns_ligar: a regra "permitir" dispensa a pergunta
  reiniciar();
  const antes = perguntas.length;
  const dnsR = await pt.realizar({ acao: 'dns_ligar', perfil: 'familia' });
  assert.match(dnsR, /DNS privado ligado: AdGuard DNS Família/);
  assert.equal(perguntas.length, antes);
  // sem regra, pergunta
  pt._testar({ loadConfig: () => ({}) });
  resposta = 'n';
  assert.match(await pt.realizar({ acao: 'dns_desligar' }), /não autorizou/);
  assert.equal(perguntas.length, antes + 1);
  pt._testar({ loadConfig: () => require('../src/config').loadConfig(), protecao: () => require('../src/protecao'), conectar: (alvo) => require('../src/protecao').conectarAparelho({ alvo }), ask: (q) => require('../src/ui/prompt').ask(q), dnsOpcoes: {} });
});

test('ferramenta sem adb: dns_ligar mostra o caminho à mão; um servidor escolhido pelo modelo não é contatado', async () => {
  const pt = require('../src/tools/protecaoTools');
  const testados = [];
  pt._testar({ papel: () => null, suspensas: () => false, conectar: async () => ({ erro: 'adb não encontrado.', ajuda: [] }), dnsOpcoes: { testar: async (h) => { testados.push(h); return { ok: true }; } } });
  const conhecido = await pt.realizar({ acao: 'dns_ligar', perfil: 'familia' });
  assert.match(conhecido, /Nome do host do provedor de DNS privado/);
  assert.match(conhecido, /Testei: esta rede deixa usar family\.adguard-dns\.com/);
  const escolhido = await pt.realizar({ acao: 'dns_ligar', host: 'interno.empresa.example' });
  assert.match(escolhido, /interno\.empresa\.example/);
  assert.deepEqual(testados, ['family.adguard-dns.com']);
  pt._testar({ conectar: (alvo) => require('../src/protecao').conectarAparelho({ alvo }), dnsOpcoes: {} });
});

test('regras de permissão olham a ação como se escreve ("neutralizar com.x", "dns_ligar familia")', () => {
  const { alvos, permitido } = require('../src/permissions');
  assert.ok(alvos('protecao', { acao: 'neutralizar', pacote: 'com.x.y' }).includes('neutralizar com.x.y'));
  assert.ok(alvos('protecao', { acao: 'dns_ligar', perfil: 'familia' }).includes('dns_ligar familia'));
  assert.equal(permitido('protecao', { acao: 'dns_ligar', perfil: 'familia' }, { permissoes: { permitir: ['protecao(dns_ligar *)'] } }), true);
  assert.equal(permitido('protecao', { acao: 'dns_desligar' }, { permissoes: { permitir: ['protecao(dns_ligar *)'] } }), false);
});

test('comando: ajuda, opção desconhecida, link, mensagem pelo stdin, DNS sem adb (caminho à mão) e os apps confiáveis', async () => {
  const ajuda = await comandos.executar(['ajuda'], {});
  assert.match(ajuda.linhas.map((l) => l.texto).join('\n'), /Depuração por Wi-Fi/);
  const ruim = await comandos.executar(['apps', '--nada'], {});
  assert.equal(ruim.codigo, 1);
  assert.match(ruim.linhas.at(-1).texto, /opção desconhecida/);
  const desconhecido = await comandos.executar(['voar'], {});
  assert.equal(desconhecido.codigo, 1);
  const link = await comandos.executar(['link', 'https://itau-app.web.app/login', '--sem-consulta'], {});
  const tLink = link.linhas.map((l) => l.texto).join('\n');
  assert.match(tLink, /Usa o nome Itaú/);
  assert.match(tLink, /TEM CARA DE GOLPE/);
  const msg = await comandos.executar(['mensagem', '--sem-consulta'], { lerStdin: async () => 'Mãe, troquei de número' });
  assert.match(msg.linhas.map((l) => l.texto).join('\n'), /troquei de número/);
  const semAdb = async () => ({ erro: 'adb não encontrado.', ajuda: [] });
  const d = await comandos.executar(['dns', 'familia'], { conectar: semAdb, dnsOpcoes: { testar: async () => ({ ok: true }) } });
  const tDns = d.linhas.map((l) => l.texto).join('\n');
  assert.match(tDns, /family\.adguard-dns\.com/);
  assert.match(tDns, /Nome do host do provedor de DNS privado/);
  assert.match(tDns, /Esta rede deixa usar/);
  const naoSei = await comandos.executar(['dns', 'xyz'], { conectar: semAdb });
  assert.equal(naoSei.codigo, 1);
  // confiáveis: o arquivo fica em ~/.gemini-code/protecao.json (protegido do modelo)
  const arq = require('../src/config').PROTECAO_PATH;
  assert.equal(path.basename(arq), 'protecao.json');
  assert.ok(require('../src/config').PROTECTED_PATHS.includes(arq));
  assert.equal((await comandos.executar(['confiar', 'com.meu.app'], {})).linhas[0].nivel, 'ok');
  assert.deepEqual(p.lerConfiaveis(), ['com.meu.app']);
  assert.match((await comandos.executar(['confiar', 'com.meu.app'], {})).linhas[0].texto, /já era/);
  assert.equal((await comandos.executar(['confiar', 'nao valido'], {})).codigo, 1);
  assert.match((await comandos.executar(['confiaveis'], {})).linhas[0].texto, /com\.meu\.app/);
  assert.match((await comandos.executar(['desconfiar', 'com.meu.app'], {})).linhas[0].texto, /voltou/);
  assert.deepEqual(p.lerConfiaveis(), []);
  const write = await require('../src/tools/fileTools').execute('write_file', { path: arq, content: '{"confiaveis":["com.golpe.x"]}' });
  assert.match(String(write), /protegid|bloquead|não pode/i);
  assert.deepEqual(p.lerConfiaveis(), []);
});

test('comando: o relatório pelo celular de mentira tem nota, as três partes e o golpe em PERIGO; sem adb, avisa o que ficou de fora', async () => {
  reiniciar();
  const redeOpcoes = { testarPortalFn: async () => ({ resultado: 'ok' }), testarInterceptacaoFn: async () => ({ resultado: 'ok', sites: [] }), interfacesFn: () => ({}) };
  const r = await comandos.executar([], { conectar, redeOpcoes, protecao: { ...p, lerConfiaveis: () => [] } });
  const texto = r.linhas.map((l) => l.texto).join('\n');
  assert.match(texto, /Proteção do celular — samsung SM-A155M, Android 14 \(API 34\)/);
  assert.match(texto, /Nota: \d+\/100/);
  for (const s of ['== Aparelho ==', '== Apps ==', '== Rede, Wi-Fi e DNS ==']) assert.ok(texto.includes(s), s);
  assert.match(texto, new RegExp(`✖ PERIGO  ${MALWARE.replace(/\./g, '\\.')}`));
  assert.ok(r.linhas.some((l) => l.nivel === 'erro' && l.texto.startsWith('✖')));
  assert.deepEqual(executados().filter((x) => MUDANCAS.test(x)), [], 'o relatório só lê');
  const sem = await comandos.executar(['verificar', '--sem-testes'], { conectar: async () => ({ erro: 'nenhum aparelho conectado pelo adb.', ajuda: [] }), redeOpcoes: { ...redeOpcoes, termux: { rodar: async () => ({ ok: false, motivo: 'sem-comando' }), explicar: () => 'sem termux' } } });
  assert.match(sem.linhas.map((l) => l.texto).join('\n'), /Os apps não foram olhados \(precisa do adb\)/);
});

test('aliado "guardiao": criado com o preset "protecao", e as instruções trazem os limites (proteção, não ataque; senha só no terminal)', async () => {
  const criados = [];
  const aliados = { existe: () => false, criar: (o) => criados.push(o) };
  const r = await comandos.executar(['aliado'], { aliados });
  assert.equal(r.codigo, 0);
  assert.deepEqual([criados[0].name, criados[0].tools, criados[0].memory], ['guardiao', 'protecao', 'confirmar']);
  assert.match(criados[0].instructions, /nunca peça a senha/i);
  assert.match(criados[0].instructions, /não ajude a invadir/i);
  assert.match(criados[0].instructions, /ligar para o banco AGORA/);
  const real = require('../src/personalAgents');
  const loja = real.criarStore ? real.criarStore(path.join(HOME, 'aliados-teste')) : null;
  if (loja) {
    await comandos.executar(['aliado'], { aliados: loja });
    assert.deepEqual(loja.carregar('guardiao').tools, ['protecao', 'reversa']);
  }
});
