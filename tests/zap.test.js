'use strict';
// v0.104.0: o modo zap (src/zap): as regras de quem recebe resposta, o que fica guardado e o serviço inteiro com um
// WhatsApp de mentira no lugar da biblioteca Baileys (a conexão de verdade precisa do celular da pessoa).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-zap-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/zap/regras');
const { criarArmazem } = require('../src/zap/armazem');
const S = require('../src/zap/servico');
const Z = require('../src/zapCommands');
const config = require('../src/config');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const MIN = 60 * 1000;
const contato = '5511912345678@s.whatsapp.net';

test('números e JIDs', () => {
  assert.equal(R.normalizarNumero('(11) 91234-5678'), '5511912345678');
  assert.equal(R.normalizarNumero('+55 11 91234-5678'), '5511912345678');
  assert.equal(R.normalizarNumero('+1 650 555 0100'), '16505550100');
  assert.equal(R.normalizarNumero('11 91234-5678'), '5511912345678', 'sem o +, é do Brasil');
  for (const ruim of ['', 'abc', '123', '1'.repeat(16), {}, null]) assert.equal(R.normalizarNumero(ruim), '');
  assert.equal(R.numeroDoJid('5511912345678:3@s.whatsapp.net'), '5511912345678');
  assert.equal(R.numeroDoJid('12036302@g.us'), '');
  assert.equal(R.numeroDoJid('1234567890@lid'), '');
  assert.ok(R.ehGrupo('120363@g.us'));
  assert.ok(R.ehStatus('status@broadcast'));
});

test('as regras guardadas são conferidas; o padrão é desligado, sem grupos, com aviso, pausa e limite', () => {
  const p = R.validarConfig({});
  assert.deepEqual(p, { ...R.PADRAO, permitidos: [], bloqueados: [] });
  const c = R.validarConfig({ ligado: 'true', modo: 'qualquer', grupos: 1, permitidos: ['11912345678', 'x', '11912345678'], pausaMinutos: 99999, maxPorMinuto: '5', textoAviso: '  \u202eoi\u0000  ', aviso: false });
  assert.equal(c.ligado, false, 'só true liga');
  assert.equal(c.modo, 'todos');
  assert.equal(c.grupos, false);
  assert.deepEqual(c.permitidos, ['5511912345678']);
  assert.equal(c.pausaMinutos, 30);
  assert.equal(c.maxPorMinuto, 5);
  assert.equal(c.textoAviso, 'oi');
  assert.equal(c.aviso, false);
});

test('decidir: desligado, mensagem sua, status, grupo, bloqueado, só permitidos, sem texto, pausa e limites', () => {
  const e = R.criarEstado();
  const t0 = 1_000_000;
  const cfg = { ligado: true };
  const m = (extra = {}) => ({ jid: contato, texto: 'oi', ...extra });
  assert.deepEqual(R.decidir(m(), {}, e, t0), { responder: false, motivo: 'desligado' });
  assert.equal(R.decidir(m({ deMim: true }), cfg, e, t0).motivo, 'mensagem sua');
  assert.equal(R.decidir(m({ jid: 'status@broadcast' }), cfg, e, t0).motivo, 'status ou canal');
  assert.equal(R.decidir(m({ jid: '1203@g.us' }), cfg, e, t0).motivo, 'grupo (desligado)');
  assert.equal(R.decidir(m({ jid: '1203@g.us' }), { ...cfg, grupos: true }, e, t0).responder, true);
  assert.equal(R.decidir(m(), { ...cfg, bloqueados: ['11912345678'] }, e, t0).motivo, 'bloqueado');
  assert.equal(R.decidir(m(), { ...cfg, modo: 'so-permitidos' }, e, t0).motivo, 'fora da lista de permitidos');
  assert.equal(R.decidir(m(), { ...cfg, modo: 'so-permitidos', permitidos: ['5511912345678'] }, e, t0).responder, true);
  // v7 do Baileys: o contato chega como @lid e o número vem à parte
  assert.equal(R.decidir(m({ jid: '99887766@lid', numero: contato }), { ...cfg, modo: 'so-permitidos', permitidos: ['5511912345678'] }, e, t0).responder, true);
  assert.equal(R.decidir(m({ jid: '99887766@lid' }), cfg, e, t0).motivo, 'contato sem número');
  assert.equal(R.decidir(m({ texto: '   ' }), cfg, e, t0).motivo, 'sem texto');
  // pausa: você respondeu
  R.registrarMinha(e, contato, t0, { pausaMinutos: 10 });
  assert.match(R.decidir(m(), cfg, e, t0 + 9 * MIN).motivo, /pausa/);
  assert.equal(R.decidir(m(), cfg, e, t0 + 10 * MIN + 1).responder, true);
  // limites: 2 por contato e 6 no total por minuto
  const e2 = R.criarEstado();
  R.registrarEnvio(e2, contato, t0);
  R.registrarEnvio(e2, contato, t0 + 1000);
  assert.equal(R.decidir(m(), cfg, e2, t0 + 2000).motivo, 'limite do contato por minuto');
  assert.equal(R.decidir(m(), cfg, e2, t0 + MIN + 1001).responder, true, 'passou o minuto');
  for (let i = 0; i < 6; i++) R.registrarEnvio(e2, `55119000000${i}@s.whatsapp.net`, t0 + 2 * MIN);
  assert.equal(R.decidir(m({ jid: '5511888888888@s.whatsapp.net' }), cfg, e2, t0 + 2 * MIN + 10).motivo, 'limite por minuto');
});

test('o texto que vai: com o aviso (ligado por padrão), sem controles, curto; o texto que chega: de onde vier', () => {
  assert.equal(R.textoDaResposta('Oi!', {}), '🤖 Resposta automática:\nOi!');
  assert.equal(R.textoDaResposta('Oi!', { aviso: false }), 'Oi!');
  assert.equal(R.textoDaResposta('  ', {}), '');
  assert.equal(R.textoDaResposta('a\u202eb', { aviso: false }), 'ab');
  assert.ok(R.textoDaResposta('x'.repeat(9000), { aviso: false }).length <= R.LIMITES.resposta);
  assert.equal(R.textoDaMensagem({ message: { conversation: 'oi' } }), 'oi');
  assert.equal(R.textoDaMensagem({ message: { extendedTextMessage: { text: 'tudo bem?' } } }), 'tudo bem?');
  assert.equal(R.textoDaMensagem({ message: { imageMessage: { caption: 'olha' } } }), 'olha');
  assert.equal(R.textoDaMensagem({ message: { ephemeralMessage: { message: { conversation: 'some' } } } }), 'some');
  assert.equal(R.textoDaMensagem({}), '');
});

test('a pasta do modo zap é protegida e secreta (a IA nem lê nem grava a sessão, as regras e o histórico)', () => {
  assert.ok(config.PROTECTED_DIRS.includes(config.ZAP_DIR));
  assert.ok(config.SECRET_DIRS.includes(config.ZAP_DIR));
  const { isSecret } = require('../src/tools/protectedPaths');
  assert.ok(isSecret(path.join(config.ZAP_DIR, 'sessao', 'creds.json')));
});

test('armazém: regras 0600 gravadas inteiras, histórico com poda, sessão apagável', () => {
  const base = fs.mkdtempSync(path.join(HOME, 'arm-'));
  const a = criarArmazem(base);
  const c = a.mudarRegras((r) => ({ ...r, ligado: true, permitidos: ['11912345678'] }));
  assert.equal(c.ligado, true);
  assert.deepEqual(a.lerRegras().permitidos, ['5511912345678']);
  if (process.platform !== 'win32') assert.equal(fs.statSync(a.P.regras).mode & 0o777, 0o600);
  a.anotar({ para: contato, pedido: 'oi', resposta: 'olá', arquivos: ['/x/y/modelo.glb'] });
  const h = a.historico(5);
  assert.equal(h.length, 1);
  assert.equal(h[0].arquivos[0], 'modelo.glb', 'só o nome do arquivo');
  fs.writeFileSync(a.P.regras, '{ quebrado');
  assert.equal(a.lerRegras().ligado, false, 'regras quebradas = padrão (desligado)');
  assert.equal(a.temSessao(), false);
  fs.writeFileSync(path.join(a.pastaDaSessao(), 'creds.json'), '{}');
  assert.equal(a.temSessao(), true);
  a.apagarSessao();
  assert.equal(a.temSessao(), false);
});

// Um WhatsApp de mentira com a mesma forma da Baileys (makeWASocket, useMultiFileAuthState, o ev e o sendMessage)
function baileysFalsa() {
  const enviados = [];
  const codigos = [];
  let sock;
  let id = 0;
  const B = {
    Browsers: { ubuntu: (n) => [n, 'Chrome', '1'] },
    DisconnectReason: { loggedOut: 401 },
    useMultiFileAuthState: async () => ({ state: { creds: { registered: false } }, saveCreds: () => {} }),
    makeWASocket: (opcoes) => {
      assert.equal(typeof opcoes.logger.child, 'function');
      sock = {
        ev: new EventEmitter(),
        requestPairingCode: async (n) => { codigos.push(n); return 'ABCD1234'; },
        sendMessage: async (jid, conteudo) => { const r = { key: { id: `ENVIO${++id}`, fromMe: true, remoteJid: jid } }; enviados.push({ jid, conteudo, r }); return r; },
        end: () => {},
      };
      return sock;
    },
  };
  return { B, enviados, codigos, sock: () => sock };
}

const chegou = (texto, extra = {}) => ({ key: { remoteJid: contato, fromMe: false, id: `M${Math.random()}` }, message: { conversation: texto }, messageTimestamp: Math.floor(Date.now() / 1000), ...extra });

async function servicoDeTeste({ regras = { ligado: true }, runOnce, executar } = {}) {
  const base = fs.mkdtempSync(path.join(HOME, 'serv-'));
  const pasta = fs.mkdtempSync(path.join(HOME, 'trabalho-'));
  const armazem = criarArmazem(base);
  armazem.mudarRegras((r) => ({ ...r, ...regras }));
  const falsa = baileysFalsa();
  const linhas = [];
  const saida = Object.fromEntries(['ok', 'texto', 'dim', 'aviso', 'erro'].map((n) => [n, (t) => linhas.push(`${n}: ${t}`)]));
  const chamadas = [];
  const serv = S.criarServico({
    baileys: falsa.B, armazem, pasta, numero: '5511900000000', saida, suspender: () => () => {}, ...(executar ? { executar } : {}),
    runOnce: runOnce || (async (texto, o) => { chamadas.push({ texto, o }); return { text: `eco: ${texto}`, history: [{ role: 'user', parts: [{ text: texto }] }] }; }),
  });
  await serv.conectar();
  return { serv, falsa, armazem, linhas, chamadas, pasta };
}

test('serviço: na 1ª vez pede o código de pareamento pelo número; conectado, avisa', async () => {
  const { falsa, linhas } = await servicoDeTeste();
  falsa.sock().ev.emit('connection.update', { qr: 'QR' });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(falsa.codigos, ['5511900000000']);
  assert.ok(linhas.some((l) => /Código de pareamento: ABCD-1234/.test(l)));
  falsa.sock().ev.emit('connection.update', { qr: 'QR2' });
  assert.equal(falsa.codigos.length, 1, 'um pedido só');
  falsa.sock().ev.emit('connection.update', { connection: 'open' });
  assert.ok(linhas.some((l) => /Conectado/.test(l)));
});

test('serviço: responde com a IA (prompt próprio e só as ferramentas de criação), com o aviso, e anota no histórico', async () => {
  const { serv, falsa, armazem, chamadas } = await servicoDeTeste();
  serv.aoChegar({ type: 'notify', messages: [chegou('oi, tudo bem?')] });
  await serv.fila;
  assert.equal(chamadas.length, 1);
  assert.deepEqual(chamadas[0].o.allowedTools, ['imagem', 'model3d', 'musica']);
  assert.equal(chamadas[0].o.deps.buildSystemInstruction(), S.SISTEMA, 'nada do conhecimento pessoal nem do projeto');
  assert.match(S.SISTEMA, /NÃO é o dono/);
  assert.equal(falsa.enviados.length, 1);
  assert.equal(falsa.enviados[0].conteudo.text, '🤖 Resposta automática:\neco: oi, tudo bem?');
  assert.equal(armazem.historico(1)[0].para, '5511912345678');
  // a resposta que o serviço mandou volta como "sua": não pausa a conversa
  serv.aoChegar({ type: 'notify', messages: [{ key: { remoteJid: contato, fromMe: true, id: falsa.enviados[0].r.key.id }, message: { conversation: 'x' } }] });
  assert.equal(R.pausaRestante(serv.estado, contato, Date.now()), 0);
  // a cópia que a biblioteca devolve antes de o id ser anotado ("append"), ou com o aviso na frente, também não
  serv.aoChegar({ type: 'append', messages: [{ key: { remoteJid: contato, fromMe: true, id: 'AINDA-SEM-ID' }, message: { conversation: 'eco' } }] });
  serv.aoChegar({ type: 'notify', messages: [{ key: { remoteJid: contato, fromMe: true, id: 'OUTRO' }, message: { conversation: '🤖 Resposta automática:\neco' } }] });
  assert.equal(R.pausaRestante(serv.estado, contato, Date.now()), 0);
});

test('serviço: você respondeu no celular, a IA para ali; grupos, mensagens velhas e desligado ficam sem resposta', async () => {
  const { serv, falsa, armazem, chamadas } = await servicoDeTeste();
  serv.aoChegar({ type: 'notify', messages: [{ key: { remoteJid: contato, fromMe: true, id: 'DOCELULAR' }, message: { conversation: 'já vi' } }] });
  serv.aoChegar({ type: 'notify', messages: [chegou('e aí?')] });
  serv.aoChegar({ type: 'notify', messages: [chegou('grupo', { key: { remoteJid: '1203@g.us', fromMe: false, id: 'G' } })] });
  serv.aoChegar({ type: 'notify', messages: [chegou('velha', { key: { remoteJid: '5511777777777@s.whatsapp.net', fromMe: false, id: 'V' }, messageTimestamp: 1000 })] });
  serv.aoChegar({ type: 'append', messages: [chegou('sincronizada', { key: { remoteJid: '5511666666666@s.whatsapp.net', fromMe: false, id: 'A' } })] });
  await serv.fila;
  assert.equal(chamadas.length, 0);
  assert.equal(falsa.enviados.length, 0);
  armazem.mudarRegras((r) => ({ ...r, ligado: false }));
  serv.aoChegar({ type: 'notify', messages: [chegou('oi', { key: { remoteJid: '5511555555555@s.whatsapp.net', fromMe: false, id: 'D' } })] });
  await serv.fila;
  assert.equal(chamadas.length, 0, 'desligado no meio: vale na hora');
});

test('serviço: o arquivo que a ferramenta criou na pasta de trabalho vai junto (imagem como foto, 3D como documento)', async () => {
  let pastaDeTrabalho;
  const { serv, falsa, pasta } = await servicoDeTeste({
    runOnce: async () => {
      fs.writeFileSync(path.join(pastaDeTrabalho, 'cadeira.glb'), 'glTF');
      fs.writeFileSync(path.join(pastaDeTrabalho, 'cadeira-previa.png'), 'png');
      require('../src/midiaGerada').registrar(path.join(pastaDeTrabalho, 'cadeira-previa.png'));
      require('../src/midiaGerada').registrar('/etc/passwd'); // fora da pasta: nunca vai
      return { text: 'Fiz a cadeira em 3D.', history: [] };
    },
  });
  pastaDeTrabalho = pasta;
  serv.aoChegar({ type: 'notify', messages: [chegou('faz uma cadeira 3d')] });
  await serv.fila;
  const tipos = falsa.enviados.map((e) => Object.keys(e.conteudo)[0]);
  assert.deepEqual(tipos, ['text', 'image', 'document']);
  assert.equal(falsa.enviados[2].conteudo.fileName, 'cadeira.glb');
  assert.equal(falsa.enviados[2].conteudo.mimetype, 'model/gltf-binary');
  assert.ok(!falsa.enviados.some((e) => JSON.stringify(e.conteudo).includes('passwd')));
});

test('serviço: sem o número na 1ª vez, explica e para; a IA que falha não manda nada', async () => {
  const base = fs.mkdtempSync(path.join(HOME, 'semnum-'));
  const armazem = criarArmazem(base);
  const falsa = baileysFalsa();
  const linhas = [];
  const saida = { erro: (t) => linhas.push(t), texto: () => {}, ok: () => {}, dim: () => {}, aviso: () => {} };
  const serv = S.criarServico({ baileys: falsa.B, armazem, pasta: base, saida, runOnce: async () => { throw new Error('sem cota'); }, suspender: () => () => {} });
  await serv.conectar();
  falsa.sock().ev.emit('connection.update', { qr: 'QR' });
  assert.match(linhas[0], /--numero/);
  armazem.mudarRegras((r) => ({ ...r, ligado: true }));
  const s2 = await servicoDeTeste({ runOnce: async () => { throw new Error('sem cota'); } });
  s2.serv.aoChegar({ type: 'notify', messages: [chegou('oi')] });
  await s2.serv.fila;
  assert.equal(s2.falsa.enviados.length, 0);
  assert.ok(s2.linhas.some((l) => /a IA falhou/.test(l)));
});

test('gemini-code zap: regras pelo terminal, instalar com confirmação, histórico e sair', async () => {
  const base = fs.mkdtempSync(path.join(HOME, 'cmd-'));
  const armazem = criarArmazem(base);
  const texto = (r) => r.linhas.map((l) => l.texto).join('\n');
  assert.match(texto(await Z.executar([], { armazem })), /não é oficial/);
  assert.match(texto(await Z.executar(['status'], { armazem })), /Modo zap: desligado/);
  assert.match(texto(await Z.executar(['ligar'], { armazem })), /ligado/);
  assert.match(texto(await Z.executar(['bloquear', '11 91234-5678'], { armazem })), /5511912345678 nos bloqueados/);
  assert.deepEqual(armazem.lerRegras().bloqueados, ['5511912345678']);
  await Z.executar(['permitir', '11912345678'], { armazem });
  assert.deepEqual(armazem.lerRegras().bloqueados, [], 'permitir tira dos bloqueados');
  assert.equal((await Z.executar(['permitir', 'abc'], { armazem })).codigo, 1);
  await Z.executar(['modo', 'so-permitidos'], { armazem });
  await Z.executar(['grupos', 'on'], { armazem });
  await Z.executar(['aviso', 'on', 'Assistente', 'do', 'Neto:'], { armazem });
  await Z.executar(['pausa', '45'], { armazem });
  await Z.executar(['limite', '3'], { armazem });
  const c = armazem.lerRegras();
  assert.deepEqual([c.modo, c.grupos, c.textoAviso, c.pausaMinutos, c.maxPorMinuto], ['so-permitidos', true, 'Assistente do Neto:', 45, 3]);
  assert.equal((await Z.executar(['pausa', '-1'], { armazem })).codigo, 1);
  assert.equal((await Z.executar(['modo', 'xyz'], { armazem })).codigo, 1);
  assert.equal((await Z.executar(['grupos', 'talvez'], { armazem })).codigo, 1);
  // instalar: pergunta antes; "não" não roda nada; "sim" roda o npm com a versão fixa e sem scripts
  const rodadas = [];
  const rodar = async (cmd, args, o) => { rodadas.push({ cmd, args, o }); return { codigo: 0 }; };
  await Z.executar(['instalar'], { armazem, perguntar: async () => 'n', rodar, versao: '9.9.9' });
  assert.equal(rodadas.length, 0);
  assert.match(texto(await Z.executar(['instalar'], { armazem, perguntar: async () => 's', rodar, versao: '9.9.9' })), /instalada/);
  assert.ok(rodadas[0].args.includes('--ignore-scripts'));
  assert.ok(rodadas[0].args.includes('@whiskeysockets/baileys@9.9.9'));
  assert.equal(rodadas[0].o.cwd, armazem.P.lib);
  // histórico e sair
  assert.match(texto(await Z.executar(['historico'], { armazem })), /Nada enviado/);
  armazem.anotar({ para: contato, resposta: 'olá' });
  assert.match(texto(await Z.executar(['historico', '5'], { armazem })), /5511912345678: olá/);
  fs.writeFileSync(path.join(armazem.pastaDaSessao(), 'creds.json'), '{}');
  await Z.executar(['sair'], { armazem, perguntar: async () => 'n' });
  assert.equal(armazem.temSessao(), true);
  await Z.executar(['sair'], { armazem, perguntar: async () => 'sim' });
  assert.equal(armazem.temSessao(), false);
});

test('carregarBaileys: sem instalar, diz o comando; nunca carrega uma biblioteca de fora da pasta do modo zap', async () => {
  const lib = fs.mkdtempSync(path.join(HOME, 'lib-'));
  await assert.rejects(() => S.carregarBaileys(lib), /gemini-code zap instalar/);
});

test('quem escreve no WhatsApp só faz a ferramenta CRIAR: nada de abrir foto, áudio ou arquivo do aparelho nem gravar fora', async () => {
  const pasta = fs.mkdtempSync(path.join(HOME, 'pz-'));
  const r = (n, a) => S.recusaDoZap(n, a, pasta);
  assert.equal(r('imagem', { acao: 'gerar', prompt: 'um gato' }), null);
  assert.match(r('imagem', { acao: 'melhorar', arquivo: '/sdcard/DCIM/foto.jpg' }), /só é criada do zero/);
  assert.match(r('imagem', { acao: 'descrever', arquivo: 'x.png' }), /só é criada do zero/);
  assert.match(r('imagem', { acao: 'gerar', prompt: 'x', fotos: ['/sdcard/a.jpg'] }), /nenhum arquivo do aparelho/);
  assert.match(r('imagem', { acao: 'gerar', prompt: 'x', saida: '/tmp/fora.png' }), /pasta do modo zap/);
  assert.match(r('imagem', { acao: 'gerar', prompt: 'x', saida: '../fora.png' }), /pasta do modo zap/);
  assert.equal(r('imagem', { acao: 'gerar', prompt: 'x', saida: 'gato.png' }), null);
  assert.match(r('musica', { acao: 'analisar', arquivo: 'audio.mp3' }), /não lê arquivos/);
  assert.equal(r('musica', { acao: 'instrumental', descricao: 'lofi', wav: true }), null);
  assert.equal(r('musica', { acao: 'compor', estilo: 'pop', salvar: true, nome: 'minha' }), null);
  assert.match(r('musica', { acao: 'compor', salvar: true, nome: '../../.bashrc' }), /pasta do modo zap/);
  assert.equal(r('model3d', { prompt: 'cadeira', objetos: [], saida: 'cadeira.glb' }), null);
  assert.match(r('model3d', { prompt: 'cadeira', saida: '/etc/x.glb' }), /pasta do modo zap/);
  for (const outra of ['read_file', 'run_shell', 'browser', 'adb', 'web_fetch', 'camera']) assert.match(r(outra, {}), /não existe no modo zap/);

  // e o serviço passa as chamadas por essa conferência antes de executar
  const executadas = [];
  const { serv, falsa } = await servicoDeTeste({
    executar: async (n, a) => { executadas.push([n, a]); return 'ok'; },
    runOnce: async (_t, o) => {
      const ruim = await o.deps.execute('imagem', { acao: 'melhorar', arquivo: '/sdcard/DCIM/a.jpg' });
      const boa = await o.deps.execute('model3d', { prompt: 'vaso' });
      return { text: `${ruim} | ${boa}`, history: [] };
    },
  });
  serv.aoChegar({ type: 'notify', messages: [chegou('melhora a foto do celular')] });
  await serv.fila;
  assert.deepEqual(executadas, [['model3d', { prompt: 'vaso' }]], 'a foto do aparelho nunca chegou a ser aberta');
  assert.match(falsa.enviados[0].conteudo.text, /Erro: no WhatsApp a imagem só é criada do zero/);
});
