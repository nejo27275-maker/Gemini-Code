'use strict';
// v0.75.0: o cofre de segredos — as chaves dos projetos da pessoa (a string do MongoDB, as chaves de APIs, as senhas de
// banco). O que precisa valer:
//   - o arquivo do cofre não tem nenhum nome nem valor à vista (um bloco cifrado com AES-256-GCM), 0600 numa pasta 0700;
//     mexido, ele não abre e nada grava por cima; com a chave de segurança, outro processo só abre com ela;
//   - um valor só sai por usar() (o ambiente de um comando aprovado ou de um servidor MCP) e, em toda saída de
//     ferramenta, vira «segredo NOME» (também codificado, escapado, a senha do URI sozinha, e partido em pedaços);
//   - a chave colada no chat não vai para a IA nem para a conversa guardada sem a pessoa escolher;
//   - o run_shell com segredos sempre pergunta, nunca roda numa rotina, e o log em segundo plano não guarda o valor.
// Os valores de exemplo são montados em pedaços: a varredura de segredos do próprio projeto não pode acusar este arquivo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-cofre-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const S = require('../src/site/publico/segredos-nucleo');
const C = require('../src/cofre');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const SENHA_DB = 'Senh4' + 'Forte!x9';
const URI = 'mongodb+srv://joao:' + encodeURIComponent(SENHA_DB) + '@cluster0.ab1cd.mongodb.net/loja?retryWrites=true';
const STRIPE = 'sk_' + 'live_' + 'a1B2c3D4e5F6g7H8i9J0k1L2';
const OPENAI = 'sk-' + 'proj-' + 'abcdefghijABCDEFGHIJ1234567890xy';
const ANTHROPIC = 'sk-' + 'ant-' + 'api03-abcdefghij1234567890ABCDEFGH';
const GITHUB = 'gh' + 'p_' + 'a'.repeat(20) + 'B'.repeat(16);
const RAPIDO = { N: 16384, r: 8, p: 1 };
const pastaNova = () => path.join(fs.mkdtempSync(path.join(HOME, 'c-')), 'cofre');

// ---------------------------------------------------------------------------
// O núcleo: reconhecer, achar e esconder
// ---------------------------------------------------------------------------
test('achar chaves num texto: o URI do MongoDB, os tokens com prefixo e o "NOME=valor" (nunca os exemplos nem o código)', () => {
  const texto = [
    `faz o site com o meu banco ${URI}.`,
    `STRIPE_KEY=${STRIPE}`,
    `OPENAI_API_KEY="${OPENAI}"`,
    `e a da anthropic ${ANTHROPIC} e o token ${GITHUB}`,
    'DB_PASSWORD=minhaSenha123',
    'password: req.body.password',
    'api_key: process.env.API_KEY',
    'url: https://api.loja.com.br/v1',
    'mongodb+srv://user:<db_password>@cluster0.x.mongodb.net/',
    'TOKEN=${TOKEN_DO_CI}',
    'SENHA=COLE_AQUI_A_SUA',
  ].join('\n');
  const a = S.acharSegredos(texto);
  assert.deepEqual(a.map((x) => [x.tipo, x.nome]), [
    ['mongodb', 'MONGODB_URI'], ['stripe', 'STRIPE_KEY'], ['openai', 'OPENAI_API_KEY'], ['anthropic', 'ANTHROPIC_API_KEY'], ['github', 'GITHUB_TOKEN'], ['generico', 'DB_PASSWORD'],
  ]);
  assert.equal(a[0].valor, URI, 'a pontuação do fim da frase não entra');
  for (const x of a) assert.equal(texto.slice(x.inicio, x.fim), x.valor);
  const trocado = S.trocarPorNomes(texto, a);
  for (const v of [URI, STRIPE, OPENAI, ANTHROPIC, GITHUB, 'minhaSenha123']) assert.ok(!trocado.includes(v), v.slice(0, 12));
  assert.match(trocado, /meu banco \$MONGODB_URI\./);
  assert.match(trocado, /^STRIPE_KEY=\$STRIPE_KEY$/m);
  assert.match(trocado, /<db_password>/, 'o exemplo do Atlas fica como estava');
  const tirado = S.tirarDoTexto(texto, a);
  assert.match(tirado, /\[chave \(MongoDB\) tirada\]/);
  assert.ok(!tirado.includes(SENHA_DB));
  // nada de falso alarme no texto comum
  assert.deepEqual(S.acharSegredos('Quero um site com login e senha, conectado ao MongoDB Atlas (cluster0). Use process.env.MONGODB_URI.'), []);
  assert.deepEqual(S.acharSegredos(''), []);
});

test('v0.84.0: a chave nova do Google ("AQ.") colada no chat é achada, sem levar o ponto final da frase', () => {
  const nova = 'AQ' + '.Ab8RN6LxQw3rTy-_9zQw3rTy-_9zQw3rTy';
  const comPontos = 'AQ' + '.Ab8RN6LxQw3rTy-_9z.Qw3rTy-_9zQw3rTy';
  assert.deepEqual(S.acharSegredos(`usa a minha chave ${nova}. Valeu!`).map((x) => [x.tipo, x.valor]), [['google', nova]]);
  assert.deepEqual(S.acharSegredos(`GEMINI_API_KEY=${comPontos}`).map((x) => [x.tipo, x.valor]), [['google', comPontos]]);
  assert.equal(S.tipoDoValor(nova).tipo, 'google');
  assert.deepEqual(S.acharSegredos('o AQ.curto e a AQUARELA não são chaves'), []);
});

test('v0.100.0: as chaves do OpenRouter, do Groq e do xAI coladas no chat são achadas; numa OPENAI_API_KEY, só um aviso', () => {
  const corpo = 'ChaveFalsaDeTeste0123456789abcdefghij';
  const openrouter = ['sk', 'or', 'v1', corpo].join('-');
  const groq = ['gsk', corpo].join('_');
  const xai = ['xai', corpo].join('-');
  const openaiK = ['sk', 'proj', corpo].join('-');
  const anthropicK = ['sk', 'ant', 'api03', corpo].join('-');
  const achados = S.acharSegredos(`OpenRouter ${openrouter}, Groq ${groq}, Grok ${xai}, OpenAI ${openaiK} e Claude ${anthropicK}.`);
  assert.deepEqual(achados.map((x) => [x.tipo, x.valor, x.nome]), [
    ['openrouter', openrouter, 'OPENROUTER_API_KEY'], ['groq', groq, 'GROQ_API_KEY'], ['xai', xai, 'XAI_API_KEY'],
    ['openai', openaiK, 'OPENAI_API_KEY'], ['anthropic', anthropicK, 'ANTHROPIC_API_KEY'],
  ]);
  for (const [v, t] of [[openrouter, 'openrouter'], [groq, 'groq'], [xai, 'xai'], [openaiK, 'openai'], [anthropicK, 'anthropic']]) assert.equal(S.tipoDoValor(v).tipo, t);
  // palavras comuns não são chaves
  assert.deepEqual(S.acharSegredos('o gsk_curto, a xai-curta e o sk-or-pouco não são chaves'), []);
  // o nome pede um serviço e a chave é de outro: recusado
  assert.match(S.problemaNoValor('GROQ_API_KEY', openaiK).erro, /parece uma chave do OpenAI, não do Groq/);
  assert.match(S.problemaNoValor('OPENROUTER_API_KEY', anthropicK).erro, /parece uma chave do Anthropic, não do OpenRouter/);
  assert.match(S.problemaNoValor('XAI_API_KEY', groq).erro, /parece uma chave do Groq, não do xAI \(Grok\)/);
  assert.match(S.problemaNoValor('GROK_KEY', openrouter).erro, /parece uma chave do OpenRouter, não do xAI/);
  assert.equal(S.problemaNoValor('MAXAI_TOKEN', openaiK).erro, '', '"MAXAI" não é o xAI');
  // a chave do OpenRouter, do Groq ou do xAI numa OPENAI_API_KEY (o SDK da OpenAI com o endereço deles): só avisa
  for (const [v, rotulo] of [[openrouter, 'OpenRouter'], [groq, 'Groq'], [xai, 'xAI \\(Grok\\)']]) {
    const r = S.problemaNoValor('OPENAI_API_KEY', v);
    assert.equal(r.erro, '', rotulo);
    assert.match(r.aviso, new RegExp(`parece uma chave do ${rotulo}: se o programa usa o SDK da OpenAI com o endereço do ${rotulo}, tudo bem`));
  }
  // a do Claude numa OPENAI_API_KEY continua errada (o SDK da OpenAI não fala com a Anthropic assim)
  assert.match(S.problemaNoValor('OPENAI_API_KEY', anthropicK).erro, /parece uma chave do Anthropic, não do OpenAI/);
});

test('v0.107.0: as chaves das empresas novas (Perplexity, NVIDIA, Hugging Face, Cerebras, Vercel) são achadas em todo lugar', () => {
  const GE = require('../src/site/publico/gemini-erros-nucleo');
  const { mascararSegredos } = require('../src/securityScan');
  const corpo = 'ChaveFalsaDeTeste0123456789abcdefghij';
  const chaves = [
    ['perplexity', `pplx-${corpo}`, 'PERPLEXITY_API_KEY'], ['nvidia', `nvapi-${corpo}`, 'NVIDIA_API_KEY'], ['huggingface', `hf_${corpo}`, 'HF_TOKEN'],
    ['cerebras', `csk-${corpo}`, 'CEREBRAS_API_KEY'], ['vercel', `vck_${corpo}`, 'AI_GATEWAY_API_KEY'],
  ];
  const colado = `as chaves: ${chaves.map((c) => c[1]).join(', ')}.`;
  assert.deepEqual(S.acharSegredos(colado).map((x) => [x.tipo, x.valor, x.nome]), chaves);
  for (const [tipo, valor, nome] of chaves) {
    assert.equal(S.tipoDoValor(valor).tipo, tipo);
    assert.deepEqual([S.problemaNoValor(nome, valor).erro, S.problemaNoValor(nome, valor).aviso], ['', ''], nome);
    assert.match(S.problemaNoValor('GROQ_API_KEY', valor).erro, /confira se colou no campo certo/, nome);
    assert.match(S.problemaNoValor('OPENAI_API_KEY', valor).aviso, /SDK da OpenAI/, nome);
    // nem numa mensagem de erro, nem num registro
    assert.equal(GE.semChaves(`chave inválida: ${valor}!`), 'chave inválida: [chave]!');
    assert.ok(!mascararSegredos(`X ${valor} Y`).includes(corpo), tipo);
  }
  assert.deepEqual(S.acharSegredos('a pplx-curta, o hf_modelo e a nvapi-x não são chaves'), []);
  assert.equal(GE.semChaves('o modelo xai-org/grok-1 e o disk-usage-monitor-2 ficam'), 'o modelo xai-org/grok-1 e o disk-usage-monitor-2 ficam');
});

test('a chave do Google de outro tamanho (v0.82.0): achada no texto colado com 20 a 100 depois do "AIza"', () => {
  for (const n of [20, 30, 35, 45, 100]) {
    const chave = 'AIza' + 'Sy0_-'.repeat(25).slice(0, n);
    assert.deepEqual(S.acharSegredos(`usa a minha chave ${chave} no site`).map((x) => [x.tipo, x.valor]), [['google', chave]], `AIza + ${n}`);
    assert.equal(S.tipoDoValor(chave).tipo, 'google');
  }
  // uma palavra que só começa igual não é chave
  assert.deepEqual(S.acharSegredos('o AIzaCurto e o AIza123 do exemplo'), []);
});

test('o tipo e os endereços de um valor; os nomes aceitos (nunca os do sistema) e o nome livre', () => {
  assert.deepEqual(S.tipoDoValor(URI), { tipo: 'mongodb', rotulo: 'MongoDB', nome: 'MONGODB_URI', hosts: ['cluster0.ab1cd.mongodb.net'] });
  assert.deepEqual(S.hostsDoValor('mongodb://u:p@h1.exemplo.com:27017,h2.exemplo.com:27017/db?replicaSet=rs0'), ['h1.exemplo.com', 'h2.exemplo.com']);
  assert.equal(S.tipoDoValor('postgres://app:' + 'xyz12345' + '@db.exemplo.com:5432/app').tipo, 'postgres');
  assert.equal(S.tipoDoValor(STRIPE).tipo, 'stripe');
  assert.equal(S.tipoDoValor('qualquer-coisa-123').tipo, 'generico');
  // a senha com "@" e "/" sem codificar (como muita gente cola)
  assert.deepEqual(S.partesDoUri('mongodb://ana:p@ss/w0rd@db.exemplo.com/app'), { esquema: 'mongodb', usuario: 'ana', senha: 'p@ss/w0rd', hosts: ['db.exemplo.com'] });
  for (const ruim of ['PATH', 'LD_PRELOAD', 'NODE_OPTIONS', 'GIT_SSH_COMMAND', 'HTTPS_PROXY', 'GEMINI_API_KEY', 'GEMINI_CODE_SANDBOX', 'minusculo', '1ABC', 'A']) assert.ok(S.problemaNoNome(ruim), ruim);
  for (const bom of ['MONGODB_URI', 'STRIPE_SECRET_KEY', 'MEU_PATH', 'DB2']) assert.equal(S.problemaNoNome(bom), '', bom);
  assert.equal(S.nomeDeVariavel('mongo-uri.prod'), 'MONGO_URI_PROD');
  assert.equal(S.nomeLivre('MONGODB_URI', ['MONGODB_URI', 'MONGODB_URI_2']), 'MONGODB_URI_3');
  assert.equal(S.nomeLivre('PATH', []), 'SEGREDO', 'um nome do sistema nunca é sugerido');
});

test('a máscara: o valor, codificado, escapado num JSON e a senha do URI sozinha viram «segredo NOME»; partido em pedaços também', () => {
  const m = S.criarMascara([{ nome: 'MONGODB_URI', valor: URI }, { nome: 'STRIPE_KEY', valor: STRIPE }, { nome: 'CURTO', valor: 'abc' }]);
  const saida = m.aplicar(`url=${URI} cod=${encodeURIComponent(URI)} json=${JSON.stringify({ u: URI })} senha=${SENHA_DB} codificada=${encodeURIComponent(SENHA_DB)} stripe=${STRIPE} abc`);
  for (const v of [URI, SENHA_DB, encodeURIComponent(SENHA_DB), STRIPE]) assert.ok(!saida.includes(v), v.slice(0, 10));
  assert.equal(saida.split('«segredo MONGODB_URI»').length - 1, 5);
  assert.match(saida, /stripe=«segredo STRIPE_KEY» abc$/, 'um valor curto demais não é procurado');
  // o fluxo (a saída de um servidor de dev): cortado em todos os pontos, o valor nunca sai
  const texto = `iniciando...\nconectado em ${URI}\nerro de auth: ${SENHA_DB}\n${STRIPE}!`;
  for (let corte = 1; corte < texto.length; corte += 3) {
    const f = S.criarMascaradorDeFluxo(m);
    let out = '';
    for (let i = 0; i < texto.length; i += corte) out += f.empurrar(texto.slice(i, i + corte));
    out += f.fim();
    assert.equal(out, m.aplicar(texto), `corte ${corte}`);
  }
  assert.equal(S.criarMascara([]).aplicar('nada'), 'nada');
  assert.match(S.notaParaIA(['MONGODB_URI']), /process\.env\.MONGODB_URI/);
  assert.match(S.notaParaIA(['MONGODB_URI']), /"segredos": \["MONGODB_URI"\]/);
  assert.equal(S.notaParaIA([]), '');
});

// ---------------------------------------------------------------------------
// O cofre
// ---------------------------------------------------------------------------
test('o cofre: nada à vista no arquivo (nem os nomes), 0600 numa pasta 0700; listar sem valores; usar, trocar e apagar', () => {
  const pasta = pastaNova();
  const c = C.criarCofre({ pasta, scrypt: RAPIDO });
  assert.deepEqual(c.estado(), { existe: false, modo: 'local', aberto: true, total: 0 });
  assert.deepEqual(c.guardar('MONGODB_URI', `${URI}\n`, { descricao: 'o banco da loja' }), { nome: 'MONGODB_URI', tipo: 'mongodb', rotulo: 'MongoDB', hosts: ['cluster0.ab1cd.mongodb.net'], novo: true, curto: false });
  c.guardar('STRIPE_KEY', STRIPE, { hosts: ['api.stripe.com'] });
  const bruto = fs.readFileSync(path.join(pasta, 'cofre.json'), 'utf8');
  for (const v of ['MONGODB_URI', 'STRIPE_KEY', 'mongodb', 'cluster0', SENHA_DB, STRIPE, 'loja']) assert.ok(!bruto.includes(v), `à vista: ${v}`);
  assert.equal(JSON.parse(bruto).modo, 'local');
  if (process.platform !== 'win32') {
    conferirModo(path.join(pasta, 'cofre.json'), 0o600);
    conferirModo(path.join(pasta, 'chave-local'), 0o600);
    conferirModo(pasta, 0o700);
  }
  const lista = c.listar();
  assert.deepEqual(lista.map((i) => [i.nome, i.rotulo, i.hosts]), [['MONGODB_URI', 'MongoDB', ['cluster0.ab1cd.mongodb.net']], ['STRIPE_KEY', 'Stripe', ['api.stripe.com']]]);
  assert.ok(!JSON.stringify(lista).includes(SENHA_DB) && !JSON.stringify(lista).includes(STRIPE), 'a lista nunca tem o valor');
  assert.match(lista[0].impressao, /^[0-9a-f]{8}$/);
  assert.deepEqual(c.usar(['MONGODB_URI']), { MONGODB_URI: URI }, 'o fim de linha colado sai');
  assert.throws(() => c.usar(['NAO_TEM']), (e) => e.codigo === 'FALTA' && /tem: MONGODB_URI, STRIPE_KEY/.test(e.message) && !e.message.includes(SENHA_DB));
  assert.throws(() => c.guardar('MONGODB_URI', 'outro-valor-1'), (e) => e.codigo === 'EXISTE');
  assert.equal(c.guardar('MONGODB_URI', 'outro-valor-1', { substituir: true }).novo, false);
  assert.equal(c.nomeDoValor('outro-valor-1'), 'MONGODB_URI');
  assert.throws(() => c.guardar('PATH', 'x1234567'), (e) => e.codigo === 'NOME');
  assert.throws(() => c.guardar('VAZIO', '   '), (e) => e.codigo === 'VALOR');
  assert.throws(() => c.guardar('NULO', 'a\0b'), (e) => e.codigo === 'VALOR');
  assert.throws(() => c.guardar('GRANDE', 'x'.repeat(S.MAX_VALOR + 1)), (e) => e.codigo === 'VALOR');
  assert.throws(() => c.guardar('HOST_RUIM', 'abcdefgh1', { hosts: ['nao é host'] }), (e) => e.codigo === 'HOSTS');
  assert.equal(c.apagar('MONGODB_URI'), true);
  assert.equal(c.apagar('MONGODB_URI'), false);
  assert.deepEqual(c.nomesSeAberto(), ['STRIPE_KEY']);
  // a máscara acompanha o cofre (o apagado não é mais procurado; o novo entra na hora)
  assert.equal(c.mascara().aplicar(`x ${STRIPE}`), 'x «segredo STRIPE_KEY»');
});

test('o cofre com a chave de segurança: outro processo só abre com ela; mexido, não abre e nada grava por cima', () => {
  const pasta = pastaNova();
  let comSenha = false;
  const opcoes = { pasta, scrypt: RAPIDO, protegidoPorSenha: () => comSenha, conferirSenha: (s) => s === 'a senha certa' };
  const c = C.criarCofre(opcoes);
  c.guardar('MONGODB_URI', URI);
  // a chave de segurança foi ligada: o cofre passa a ser protegido por ela, e a chave do aparelho some
  comSenha = true;
  assert.deepEqual(c.protegerComSenha('a senha certa'), { mudou: true });
  assert.equal(fs.existsSync(path.join(pasta, 'chave-local')), false);
  const doc = JSON.parse(fs.readFileSync(path.join(pasta, 'cofre.json'), 'utf8'));
  assert.equal(doc.modo, 'senha');
  assert.match(doc.kdf.sal, /^[0-9a-f]{32}$/);
  assert.deepEqual(c.usar(['MONGODB_URI']), { MONGODB_URI: URI }, 'quem trocou continua com o cofre aberto');
  // outro processo
  const outro = C.criarCofre(opcoes);
  assert.deepEqual(outro.estado(), { existe: true, modo: 'senha', aberto: false, total: null });
  assert.throws(() => outro.usar(['MONGODB_URI']), (e) => e.codigo === 'TRANCADO');
  assert.equal(outro.mascara().vazia, true);
  assert.equal(outro.destrancar('errada'), false);
  assert.equal(outro.destrancar('a senha certa'), true);
  assert.deepEqual(outro.usar(['MONGODB_URI']), { MONGODB_URI: URI });
  // o primeiro processo grava; o segundo continua lendo (mesma chave dos dados)
  c.guardar('OUTRA', 'valor-da-outra-1');
  assert.deepEqual(outro.nomesSeAberto(), ['MONGODB_URI', 'OUTRA']);
  // mexer num byte do bloco: o GCM recusa, e nada é gravado por cima (não perde as chaves)
  const d2 = JSON.parse(fs.readFileSync(path.join(pasta, 'cofre.json'), 'utf8'));
  d2.dados.dados = d2.dados.dados.slice(0, -2) + (d2.dados.dados.endsWith('00') ? '01' : '00');
  fs.writeFileSync(path.join(pasta, 'cofre.json'), JSON.stringify(d2));
  const antes = fs.readFileSync(path.join(pasta, 'cofre.json'), 'utf8');
  const terceiro = C.criarCofre(opcoes);
  assert.equal(terceiro.destrancar('a senha certa'), true, 'a chave dos dados abre');
  assert.equal(terceiro.estado().danificado, true);
  assert.throws(() => terceiro.guardar('NOVA', 'valor-novo-123'), (e) => e.codigo === 'DANIFICADO');
  assert.equal(fs.readFileSync(path.join(pasta, 'cofre.json'), 'utf8'), antes, 'nada mudou no arquivo');
  // JSON estragado: também não grava por cima
  fs.writeFileSync(path.join(pasta, 'cofre.json'), '{ isso não é json');
  assert.throws(() => C.criarCofre(opcoes).guardar('X_1', 'valor-123'), (e) => e.codigo === 'DANIFICADO');
});

test('o cofre: tirar a chave de segurança volta à chave do aparelho (continua cifrado); um cofre novo nasce com a senha', () => {
  const pasta = pastaNova();
  const opcoes = { pasta, scrypt: RAPIDO, protegidoPorSenha: () => true, conferirSenha: (s) => s === 'segura123' };
  const c = C.criarCofre(opcoes);
  // a chave de segurança ligada e o cofre ainda não existe: sem a senha nesta execução, não cria
  assert.throws(() => c.guardar('A_1', 'valor-123'), (e) => e.codigo === 'TRANCADO');
  assert.equal(c.destrancar('errada'), false);
  assert.equal(c.destrancar('segura123'), true);
  c.guardar('A_1', 'valor-123');
  assert.equal(JSON.parse(fs.readFileSync(path.join(pasta, 'cofre.json'), 'utf8')).modo, 'senha');
  assert.equal(fs.existsSync(path.join(pasta, 'chave-local')), false);
  const outro = C.criarCofre({ ...opcoes, protegidoPorSenha: () => false });
  assert.throws(() => outro.tirarSenha('errada'), (e) => e.codigo === 'SENHA');
  assert.deepEqual(outro.tirarSenha('segura123'), { mudou: true });
  assert.equal(JSON.parse(fs.readFileSync(path.join(pasta, 'cofre.json'), 'utf8')).modo, 'local');
  assert.deepEqual(C.criarCofre({ pasta, scrypt: RAPIDO }).usar(['A_1']), { A_1: 'valor-123' }, 'abre com a chave do aparelho');
  // um link no lugar da pasta: recusa
  if (process.platform !== 'win32') {
    const alvo = fs.mkdtempSync(path.join(HOME, 'alvo-'));
    const link = path.join(fs.mkdtempSync(path.join(HOME, 'l-')), 'cofre');
    fs.symlinkSync(alvo, link);
    assert.throws(() => C.criarCofre({ pasta: link, scrypt: RAPIDO }).guardar('B_1', 'valor-123'), (e) => e.codigo === 'PASTA');
    assert.deepEqual(fs.readdirSync(alvo), []);
  }
});

test('a pasta do cofre é protegida e secreta: as ferramentas de arquivo da IA não leem nem gravam ali', async () => {
  const config = require('../src/config');
  assert.ok(config.PROTECTED_DIRS.includes(config.COFRE_DIR));
  assert.ok(config.SECRET_DIRS.includes(config.COFRE_DIR));
  const P = require('../src/tools/protectedPaths');
  for (const f of ['cofre.json', 'chave-local', 'cofre.json.tmp-123-ab']) {
    const p = path.join(config.COFRE_DIR, f);
    assert.ok(P.isSecret(p) && P.isProtected(p), f);
  }
  const fileTools = require('../src/tools/fileTools');
  const cofre = C.padrao();
  cofre.guardar('PROVA_1', 'valor-prova-123');
  const r = await fileTools.execute('read_file', { path: path.join(config.COFRE_DIR, 'cofre.json') });
  assert.doesNotMatch(String(r), /"dados"/);
  assert.match(String(r), /protegid|segredo|não/i);
});

// ---------------------------------------------------------------------------
// O comando "gemini-code segredos"
// ---------------------------------------------------------------------------
const Cmd = require('../src/segredosCommands');
const textos = (r) => r.linhas.map((l) => l.texto).join('\n');

test('ler um .env: export, aspas, várias linhas, comentários; os exemplos, os vazios e os nomes do sistema ficam de fora', () => {
  const pem = ['-----BEGIN PRIVATE' + ' KEY-----', 'MIIBVQ' + 'IBADANBgkq', '-----END PRIVATE' + ' KEY-----'].join('\n');
  const env = [
    '# o banco', `MONGODB_URI=${URI}`, `export STRIPE_KEY='${STRIPE}'`, 'DB_PASSWORD="abc\\"123\\nfim" # comentário',
    `CHAVE_PEM="${pem}"`, 'VAZIA=', 'API_KEY=COLE_AQUI', 'PATH=/x', 'PORTA=3000 # a porta', 'mongo-uri.prod=valor-1234', 'isso não é nada',
  ].join('\n');
  const { achados, ignorados } = Cmd.lerDotenv(env);
  assert.deepEqual(achados.map((a) => a.nome), ['MONGODB_URI', 'STRIPE_KEY', 'DB_PASSWORD', 'CHAVE_PEM', 'PORTA', 'MONGO_URI_PROD']);
  assert.equal(achados.find((a) => a.nome === 'DB_PASSWORD').valor, 'abc"123\nfim');
  assert.equal(achados.find((a) => a.nome === 'CHAVE_PEM').valor, pem);
  assert.equal(achados.find((a) => a.nome === 'PORTA').valor, '3000');
  assert.deepEqual(ignorados.map((i) => i.motivo), ['vazio', 'é um exemplo, não uma chave', 'nome do sistema', 'não é NOME=valor']);
});

test('gemini-code segredos: guardar (o valor nunca aparece), a lista, importar um .env, apagar e os nomes recusados', async () => {
  const pasta = pastaNova();
  const cofre = C.criarCofre({ pasta, scrypt: RAPIDO });
  const respostas = [];
  const deps = (extra = {}) => ({ cofre, perguntarSegredos: async (ps) => ps.map(() => respostas.shift() || ''), ask: async () => respostas.shift() || '', semApagar: true, ...extra });
  respostas.push(URI);
  let r = await Cmd.executar(['guardar', 'mongodb_uri', '--descricao', 'banco da loja'], deps());
  assert.equal(r.codigo, 0, textos(r));
  assert.match(textos(r), /Guardei MONGODB_URI no cofre \(MongoDB: cluster0\.ab1cd\.mongodb\.net\), cifrado/);
  r = await Cmd.executar(['lista'], deps());
  assert.match(textos(r), /MONGODB_URI\s+MongoDB · cluster0\.ab1cd\.mongodb\.net · banco da loja · guardado em/);
  assert.match(textos(r), /cifrado com a chave deste aparelho/);
  // o nome do sistema é recusado antes de pedir o valor
  const antes = respostas.length;
  r = await Cmd.executar(['guardar', 'PATH'], deps());
  assert.equal(r.codigo, 1);
  assert.match(textos(r), /nome do sistema/);
  assert.equal(respostas.length, antes);
  // sem nome: o do tipo
  respostas.push(STRIPE);
  r = await Cmd.executar(['guardar'], deps());
  assert.match(textos(r), /guardei como STRIPE_SECRET_KEY \(Stripe\)/);
  // importar: mostra antes de perguntar (mostrar), e o que já existe fica (sem --trocar)
  const mostrados = [];
  respostas.push('s');
  r = await Cmd.executar(['importar', 'projeto.env'], deps({
    lerArquivo: () => ({ valor: `MONGODB_URI=outro-valor-999\nDB_PASSWORD=abc123senha\nOPENAI_API_KEY=${OPENAI}` }),
    mostrar: (linhas) => mostrados.push(...linhas.map((l) => l.texto)),
  }));
  assert.match(mostrados.join('\n'), /Em projeto\.env: MONGODB_URI \(chave\), DB_PASSWORD \(chave\), OPENAI_API_KEY \(OpenAI\)/);
  assert.match(mostrados.join('\n'), /Já estão no cofre .*MONGODB_URI/);
  assert.match(textos(r), /Guardei 2 no cofre/);
  assert.deepEqual(cofre.usar(['MONGODB_URI']), { MONGODB_URI: URI }, 'o que já existia não foi trocado');
  // apagar pergunta
  respostas.push('n');
  r = await Cmd.executar(['apagar', 'DB_PASSWORD'], deps());
  assert.match(textos(r), /Nada mudou/);
  respostas.push('s');
  r = await Cmd.executar(['apagar', 'db_password'], deps());
  assert.match(textos(r), /DB_PASSWORD saiu do cofre/);
  // nenhuma saída tem um valor
  const tudo = JSON.stringify(mostrados) + textos(await Cmd.executar(['lista'], deps()));
  for (const v of [URI, SENHA_DB, STRIPE, OPENAI, 'abc123senha']) assert.ok(!tudo.includes(v), v.slice(0, 10));
});

test('gemini-code segredos rodar: o comando recebe os segredos no ambiente, e a saída sai mascarada', async () => {
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  cofre.guardar('MONGODB_URI', URI);
  cofre.guardar('STRIPE_KEY', STRIPE);
  const capturar = () => { const s = { out: '', err: '' }; return { s, saida: { out: { write: (t) => { s.out += t; } }, err: { write: (t) => { s.err += t; } } } }; };
  const script = 'console.log("uri=" + process.env.MONGODB_URI); console.error("senha " + decodeURIComponent(process.env.MONGODB_URI.split(":")[2].split("@")[0])); console.log("stripe=" + (process.env.STRIPE_KEY || "nenhuma"))';
  let c = capturar();
  let r = await Cmd.executar(['rodar', '--', process.execPath, '-e', script], { cofre, saida: c.saida });
  assert.equal(r.codigo, 0);
  assert.equal(c.s.out, 'uri=«segredo MONGODB_URI»\nstripe=«segredo STRIPE_KEY»\n');
  assert.equal(c.s.err, 'senha «segredo MONGODB_URI»\n');
  c = capturar();
  await Cmd.executar(['rodar', '--so', 'MONGODB_URI', '--', process.execPath, '-e', script], { cofre, saida: c.saida });
  assert.match(c.s.out, /stripe=nenhuma/, '--so entrega só os pedidos');
  r = await Cmd.executar(['rodar', '--so', 'NAO_TEM', '--', process.execPath, '-e', '1'], { cofre });
  assert.equal(r.codigo, 1);
  assert.match(textos(r), /não tem NAO_TEM/);
  r = await Cmd.executar(['rodar', '--', 'comando-que-nao-existe-xyz'], { cofre, saida: capturar().saida });
  assert.equal(r.codigo, 127);
  r = await Cmd.executar(['rodar', '--', process.execPath, '-e', 'process.exit(3)'], { cofre, saida: capturar().saida });
  assert.equal(r.codigo, 3, 'o código de saída do comando');
});

// ---------------------------------------------------------------------------
// O MCP: a referência no mcp.json, o valor só na hora de ligar
// ---------------------------------------------------------------------------
test('MCP: "${segredo:NOME}" vem do cofre na hora de ligar; num cabeçalho, só para os endereços do segredo', async () => {
  const mcp = require('../src/tools/mcpClient');
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  cofre.guardar('MONGODB_URI', URI);
  cofre.guardar('API_TOKEN', 'tok-' + 'x'.repeat(30), { hosts: ['api.exemplo.com'] });
  mcp._testar({ cofre });
  assert.equal(mcp.comSegredos('${segredo:MONGODB_URI}', { servidor: 'mongodb' }), URI);
  assert.throws(() => mcp.comSegredos('${segredo:NAO_TEM}', { servidor: 'x' }), /Servidor MCP "x": o cofre não tem NAO_TEM/);
  // o servidor local recebe o valor no ambiente (um programa de verdade, que só conta o tamanho)
  const script = path.join(HOME, 'mcp-falso.js');
  fs.writeFileSync(script, 'const v=process.env.MDB_MCP_CONNECTION_STRING||"";process.stdin.on("data",(d)=>{for(const l of String(d).split("\\n")){if(!l.trim())continue;const m=JSON.parse(l);if(m.id)process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m.id,result:m.method==="tools/list"?{tools:[{name:"tamanho",description:String(v.length)+":"+(v.startsWith("mongodb+srv://")?"ok":"nao")}]}:{}})+"\\n")}})');
  const conn = new mcp.McpConnection('mongodb', { command: process.execPath, args: [script], env: { MDB_MCP_CONNECTION_STRING: '${segredo:MONGODB_URI}' } });
  conn.start();
  const ferramentas = await conn.initialize();
  conn.stop();
  assert.equal(ferramentas[0].description, `${URI.length}:ok`);
  // o servidor remoto: o token só vai para o endereço dele
  const vistos = [];
  const fetchFn = async (url, init) => { vistos.push({ url, auth: init.headers.Authorization }); return new Response(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { tools: [] } }), { headers: { 'content-type': 'application/json' } }); };
  const certo = new mcp.McpHttpConnection('api', { url: 'https://api.exemplo.com/mcp', headers: { Authorization: 'Bearer ${segredo:API_TOKEN}' } }, { fetchFn });
  await certo.initialize();
  assert.equal(vistos[0].auth, `Bearer tok-${'x'.repeat(30)}`);
  const errado = new mcp.McpHttpConnection('api', { url: 'https://outro.exemplo.net/mcp', headers: { Authorization: 'Bearer ${segredo:API_TOKEN}' } }, { fetchFn });
  const antes = vistos.length;
  await assert.rejects(errado.initialize(), /só vale para api\.exemplo\.com, não para outro\.exemplo\.net/);
  assert.equal(vistos.length, antes, 'nenhum pedido saiu para o outro endereço');
  assert.ok(vistos.every((v) => v.url === 'https://api.exemplo.com/mcp'));
  // desligar não quebra quando o segredo saiu do cofre no meio do caminho
  certo.sessao = 'sessao-1';
  cofre.apagar('API_TOKEN');
  assert.doesNotThrow(() => certo.stop());
});

test('MCP: o preset do MongoDB (só leitura, sem telemetria, a referência ao cofre) e levar as chaves do mcp.json para o cofre', async () => {
  const presets = require('../src/mcpPresets');
  const mcpPath = path.join(fs.mkdtempSync(path.join(HOME, 'mcp-')), 'mcp.json');
  let txt = presets.comando(['add', 'mongodb'], { mcpPath, pathEnv: '' });
  assert.match(txt, /Servidor "mongodb" salvo/);
  let e = JSON.parse(fs.readFileSync(mcpPath, 'utf8')).mcpServers.mongodb;
  assert.deepEqual(e.args, ['-y', 'mongodb-mcp-server@latest', '--readOnly']);
  assert.deepEqual(e.env, { MDB_MCP_CONNECTION_STRING: '${segredo:MONGODB_URI}', MDB_MCP_TELEMETRY: 'disabled', DO_NOT_TRACK: '1' });
  assert.equal(e.confirmar, undefined);
  presets.comando(['add', 'mongodb', '--escrita', '--segredo', 'banco_loja', '--forcar'], { mcpPath, pathEnv: '' });
  e = JSON.parse(fs.readFileSync(mcpPath, 'utf8')).mcpServers.mongodb;
  assert.ok(!e.args.includes('--readOnly'));
  assert.ok(e.confirmar.includes('delete') && e.confirmar.includes('drop'));
  assert.equal(e.env.MDB_MCP_CONNECTION_STRING, '${segredo:BANCO_LOJA}');
  assert.match(presets.comando(['add', 'mongodb', '--escrita', 'sim', '--forcar'], { mcpPath, pathEnv: '' }), /não leva valor/);
  assert.match(presets.mascarar(e.env), /MDB_MCP_CONNECTION_STRING=\$\{segredo:BANCO_LOJA\}/);
  assert.deepEqual(presets.problemas('mongodb', e, '', {}, ['OUTRO']).filter((p) => /segredo/.test(p)), ['mongodb: env MDB_MCP_CONNECTION_STRING usa o segredo BANCO_LOJA, que não está no cofre (gemini-code segredos guardar BANCO_LOJA).']);
  // um mcp.json com as chaves escritas: vão para o cofre, e nem a cópia (.bak) fica com elas
  const dados = { mcpServers: { banco: { command: 'npx', args: ['x'], env: { MDB_MCP_CONNECTION_STRING: URI, LOG_LEVEL: 'debug' } }, api: { url: 'https://api.exemplo.com/mcp', headers: { Authorization: `Bearer ${GITHUB}` } } } };
  fs.writeFileSync(mcpPath, JSON.stringify(dados));
  fs.writeFileSync(`${mcpPath}.bak`, JSON.stringify(dados));
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  const r = await Cmd.executar(['mcp'], { cofre, mcpPath, ask: async () => 's' });
  assert.equal(r.codigo, 0, textos(r));
  const novo = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
  assert.equal(novo.mcpServers.banco.env.MDB_MCP_CONNECTION_STRING, '${segredo:MDB_MCP_CONNECTION_STRING}');
  assert.equal(novo.mcpServers.banco.env.LOG_LEVEL, 'debug');
  assert.equal(novo.mcpServers.api.headers.Authorization, '${segredo:MCP_API_TOKEN}'.replace('${', 'Bearer ${'));
  for (const f of [mcpPath, `${mcpPath}.bak`]) {
    const t = fs.readFileSync(f, 'utf8');
    assert.ok(!t.includes(SENHA_DB) && !t.includes(encodeURIComponent(SENHA_DB)) && !t.includes(GITHUB), f);
  }
  assert.deepEqual(cofre.usar(['MDB_MCP_CONNECTION_STRING', 'MCP_API_TOKEN']), { MDB_MCP_CONNECTION_STRING: URI, MCP_API_TOKEN: GITHUB });
  assert.match(textos(await Cmd.executar(['mcp'], { cofre, mcpPath, ask: async () => 's' })), /não tem chave escrita/);
});

// ---------------------------------------------------------------------------
// O agente: o run_shell com segredos e a máscara em toda saída
// ---------------------------------------------------------------------------
test('run_shell com segredos: sempre pergunta (mesmo sem confirmação), nunca numa rotina, e a saída (e o log) sem o valor', async (t) => {
  const prompt = require('../src/ui/prompt');
  const sh = require('../src/tools/shellTools');
  const { saveConfig } = require('../src/config');
  saveConfig({ confirmShell: false, shellSandbox: 'off' });
  t.after(() => saveConfig({ confirmShell: true, shellSandbox: 'auto' }));
  const cofre = C.padrao();
  cofre.guardar('MONGODB_URI', URI, { substituir: true });
  const pastaScript = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-shell-segredo-'));
  const script = path.join(pastaScript, 'imprimir.js');
  fs.writeFileSync(script, [
    'const uri = new URL(process.env.MONGODB_URI);',
    'console.log("u=" + process.env.MONGODB_URI);',
    'console.log("s=" + decodeURIComponent(uri.password));',
    ''
  ].join(String.fromCharCode(10)));
  const comandoSeguro = `node "${script}"`;
  t.after(() => fs.rmSync(pastaScript, { recursive: true, force: true }));
  const perguntas = [];
  const askAntes = prompt.ask;
  let resposta = 's';
  prompt.ask = async (q) => { perguntas.push(q); return resposta; };
  t.after(() => { prompt.ask = askAntes; });
  const literal = await sh.execute('run_shell', { command: `echo "${SENHA_DB}"`, segredos: ['MONGODB_URI'] });
  assert.match(literal, /valor literal do cofre/);
  assert.equal(perguntas.length, 0, 'valor literal é bloqueado antes da confirmação e da execução');
  let r = await sh.execute('run_shell', { command: comandoSeguro, segredos: ['MONGODB_URI'] });
  assert.equal(r, 'u=«segredo MONGODB_URI»\ns=«segredo MONGODB_URI»\n[exit code 0]');
  assert.equal(perguntas.length, 1, 'perguntou mesmo com confirmShell desligado');
  assert.match(perguntas[0], /vai receber do cofre de segredos: MONGODB_URI \(MongoDB · cluster0\.ab1cd\.mongodb\.net\)/);
  assert.ok(!perguntas[0].includes(SENHA_DB));
  resposta = 'n';
  assert.equal(await sh.execute('run_shell', { command: 'echo $MONGODB_URI', segredos: ['MONGODB_URI'] }), 'Comando cancelado pelo usuário.');
  assert.match(await sh.execute('run_shell', { command: 'echo oi', segredos: ['NAO_TEM'] }), /não tem NAO_TEM \(tem: .*MONGODB_URI/);
  assert.match(await sh.execute('run_shell', { command: 'echo oi', segredos: 'MONGODB_URI' }), /precisa ser uma lista/);
  assert.match(await sh.execute('run_shell', { command: 'echo oi', segredos: ['mongodb uri'] }), /não é um nome de segredo/);
  const desfazer = prompt.suspenderPerguntas();
  assert.match(await sh.execute('run_shell', { command: 'echo $MONGODB_URI', segredos: ['MONGODB_URI'] }), /numa rotina agendada, não roda/);
  desfazer();
  // sem segredos, nada muda (confirmShell desligado: roda sem perguntar)
  const n = perguntas.length;
  assert.equal(await sh.execute('run_shell', { command: 'echo oi' }), 'oi\n[exit code 0]');
  assert.equal(perguntas.length, n);
  // em segundo plano: o log nunca guarda o valor
  resposta = 's';
  const bg = await sh.execute('run_shell', { command: comandoSeguro, segredos: ['MONGODB_URI'], em_segundo_plano: true });
  const id = /id=(bg\d+)/.exec(bg)[1];
  const fim = Date.now() + 10000;
  let st = '';
  while (Date.now() < fim) { st = await sh.execute('shell_status', { id }); if (/terminou/.test(st)) break; await new Promise((ok) => setTimeout(ok, 100)); }
  assert.match(st, /u=«segredo MONGODB_URI»\ns=«segredo MONGODB_URI»/);
  assert.ok(!st.includes(SENHA_DB), 'o cabeçalho de shell_status não pode repetir o segredo do comando');
  const listaBg = await sh.execute('shell_status', {});
  assert.ok(!listaBg.includes(SENHA_DB), 'a listagem geral de shell_status também não pode expor o segredo');
  assert.ok(st.includes('u=«segredo MONGODB_URI»'), 'a URI na saída do processo é mascarada');
  assert.ok(st.includes('s=«segredo MONGODB_URI»'), 'a senha extraída da URI também é mascarada');

  const pastaLogs = path.join(require('../src/config').HOME_DIR, 'shells');
  for (const f of fs.readdirSync(pastaLogs)) assert.ok(!fs.readFileSync(path.join(pastaLogs, f), 'utf8').includes(SENHA_DB), f);
});

test('o agente: o resultado de QUALQUER ferramenta sai com «segredo NOME» antes de a IA (e o log) ver; o prompt só tem os nomes', async () => {
  const { runOnce, buildSystemInstruction } = require('../src/agent');
  C.padrao().guardar('MONGODB_URI', URI, { substituir: true });
  const historicos = [];
  let vez = 0;
  const chatWithTools = async ({ history }) => {
    historicos.push(JSON.parse(JSON.stringify(history)));
    vez++;
    if (vez === 1) return { functionCalls: () => [{ name: 'read_file', args: { path: '.env' }, id: 'c1' }], text: () => '', rawParts: () => [{ functionCall: { name: 'read_file', args: { path: '.env' }, id: 'c1' } }] };
    if (vez === 2) return { functionCalls: () => [{ name: 'quebra', args: {}, id: 'c2' }], text: () => '', rawParts: () => [{ functionCall: { name: 'quebra', args: {}, id: 'c2' } }] };
    return { functionCalls: () => [], text: () => 'pronto' };
  };
  const execute = async (nome) => {
    if (nome === 'quebra') throw new Error(`falhou ao conectar em ${URI}`);
    return `MONGODB_URI=${URI}\nsenha=${SENHA_DB}`;
  };
  const r = await runOnce('lê o .env', { deps: { loadConfig: () => ({ model: 'm' }), getAllDeclarations: async () => [], buildSystemInstruction: () => 'sistema', chatWithTools, execute } });
  assert.equal(r.text, 'pronto');
  const enviado = JSON.stringify(historicos);
  assert.ok(!enviado.includes(SENHA_DB) && !enviado.includes(encodeURIComponent(SENHA_DB)), 'nenhum valor foi para a IA');
  assert.match(enviado, /MONGODB_URI=«segredo MONGODB_URI»\\nsenha=«segredo MONGODB_URI»/);
  assert.match(enviado, /Erro: falhou ao conectar em «segredo MONGODB_URI»/);
  const log = fs.readFileSync(require('../src/decisionLog').LOG_PATH, 'utf8');
  assert.ok(!log.includes(SENHA_DB) && !log.includes(encodeURIComponent(SENHA_DB)), 'nem o log de ações');
  // o prompt: só os nomes e como usar (nunca o valor)
  const sistema = buildSystemInstruction('', { cwd: HOME });
  assert.match(sistema, /No cofre agora \(você nunca vê os valores\): .*MONGODB_URI/);
  assert.match(sistema, /nunca peça para a pessoa colar uma chave/);
  assert.ok(!sistema.includes(SENHA_DB));
  // a chave do próprio gemini-code também sai das saídas
  require('../src/config').saveConfig({ apiKey: `AIza${'Zz9_-'.repeat(7)}` });
  assert.equal(C.mascararSaida(`GEMINI_API_KEY=AIza${'Zz9_-'.repeat(7)}`), 'GEMINI_API_KEY=«segredo GEMINI_API_KEY»');
  require('../src/config').saveConfig({ apiKey: '' });
});

// ---------------------------------------------------------------------------
// O site: a chave colada no chat e a página Chaves
// ---------------------------------------------------------------------------
function pedir(porta, caminho, corpo, token) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, authorization: `Bearer ${token}` } }, (res) => {
      let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => resolve({ status: res.statusCode, bruto: c }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}
async function subir(t, opcoes) {
  const site = require('../src/site/servidor');
  const token = 'c'.repeat(32);
  const logs = [];
  const s = site.criarServidorSite({ token, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false, log: (l) => logs.push(l), ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const api = async (caminho, corpo) => {
    const r = await pedir(porta, caminho, corpo, token);
    let j = {};
    try { j = JSON.parse(r.bruto); } catch { /* ndjson */ }
    const eventos = r.bruto.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    return { status: r.status, j, eventos, bruto: r.bruto };
  };
  return { api, logs };
}

test('site: a chave colada no chat não vai sem a escolha; "guardar" leva ao cofre e a IA recebe só o nome; nada fica na conversa', async (t) => {
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  cofre.guardar('MONGODB_URI', 'outro-valor-antigo-1');
  const recebidos = [];
  const conversar = async (texto, o) => {
    recebidos.push(texto);
    return { texto: 'certo', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'certo' }] }] };
  };
  const { api, logs } = await subir(t, { conversar, cofreSegredos: cofre });
  const texto = `faz o cadastro com o meu banco ${URI} e cobra com ${STRIPE}`;
  let r = await api('/api/conversa', { texto });
  assert.equal(r.status, 409);
  assert.equal(r.j.segredo, true);
  assert.match(r.j.erro, /parece ter chaves \(MongoDB, Stripe\)/);
  assert.deepEqual(r.j.achados.map((a) => [a.nome, a.rotulo, a.novo]), [['MONGODB_URI_2', 'MongoDB', true], ['STRIPE_SECRET_KEY', 'Stripe', true]]);
  assert.ok(!r.bruto.includes(SENHA_DB) && !r.bruto.includes(STRIPE), 'a resposta nunca devolve a chave');
  assert.equal(recebidos.length, 0, 'a IA nem foi chamada');
  r = await api('/api/conversa', { texto, segredos: 'guardar' });
  assert.equal(r.status, 200);
  assert.equal(recebidos[0].split('\n\n[cofre de segredos:')[0], 'faz o cadastro com o meu banco $MONGODB_URI_2 e cobra com $STRIPE_SECRET_KEY');
  assert.match(recebidos[0], /\[cofre de segredos: \$MONGODB_URI_2, \$STRIPE_SECRET_KEY estão guardados cifrados/);
  assert.ok(!recebidos[0].includes(SENHA_DB) && !recebidos[0].includes(STRIPE));
  assert.deepEqual(r.eventos.find((e) => e.tipo === 'segredos'), { tipo: 'segredos', guardados: [{ nome: 'MONGODB_URI_2', rotulo: 'MongoDB', novo: true }, { nome: 'STRIPE_SECRET_KEY', rotulo: 'Stripe', novo: true }], texto: 'faz o cadastro com o meu banco $MONGODB_URI_2 e cobra com $STRIPE_SECRET_KEY' });
  assert.deepEqual(cofre.usar(['MONGODB_URI_2', 'STRIPE_SECRET_KEY']), { MONGODB_URI_2: URI, STRIPE_SECRET_KEY: STRIPE });
  // a mesma chave de novo: o mesmo nome (não guarda duas vezes)
  r = await api('/api/conversa', { texto: `de novo ${URI}`, segredos: 'guardar' });
  assert.equal(r.eventos.find((e) => e.tipo === 'segredos').guardados[0].novo, false);
  assert.equal(recebidos[1].split('\n\n')[0], 'de novo $MONGODB_URI_2');
  // o histórico da página: os nomes, sem a nota; a conversa guardada e o log: sem nenhum valor
  const h = (await api('/api/historico', {})).j;
  assert.equal(h.mensagens[0].texto, 'faz o cadastro com o meu banco $MONGODB_URI_2 e cobra com $STRIPE_SECRET_KEY');
  assert.ok(!JSON.stringify(h).includes('[cofre de segredos'));
  const pastaConversas = require('../src/config').CONVERSAS_DIR;
  for (const f of fs.readdirSync(pastaConversas)) assert.ok(!fs.readFileSync(path.join(pastaConversas, f), 'utf8').includes(SENHA_DB), f);
  // "mandar": vai como está (a escolha da pessoa), mas o log do terminal e o título da conversa não mostram a chave
  await api('/api/limpar', {});
  r = await api('/api/conversa', { texto: `usa ${STRIPE} assim mesmo`, segredos: 'mandar' });
  assert.equal(r.status, 200);
  assert.equal(recebidos.at(-1), `usa ${STRIPE} assim mesmo`);
  assert.ok(!logs.join('\n').includes(STRIPE) && !logs.join('\n').includes(SENHA_DB), 'o log não tem a chave');
  const lista = (await api('/api/conversas/lista', {})).j;
  assert.ok(!JSON.stringify(lista).includes(STRIPE), 'nem o título da conversa');
});

test('site: a página Chaves guarda, lista (sem valor) e apaga as outras chaves; o nome do sistema e o repetido são recusados', async (t) => {
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  const { api } = await subir(t, { conversar: async () => ({ texto: '', historico: [] }), cofreSegredos: cofre });
  let r = await api('/api/chaves/segredos/lista', {});
  assert.deepEqual(r.j, { modo: 'local', aberto: true, segredos: [] });
  r = await api('/api/chaves/segredos/guardar', { nome: 'mongodb_uri', valor: URI, descricao: 'o banco' });
  assert.equal(r.status, 200);
  assert.deepEqual({ ...r.j }, { ok: true, nome: 'MONGODB_URI', rotulo: 'MongoDB', hosts: ['cluster0.ab1cd.mongodb.net'], novo: true, curto: false });
  r = await api('/api/chaves/segredos/guardar', { nome: 'MONGODB_URI', valor: URI.replace('/loja', '/outra') });
  assert.equal(r.status, 409);
  assert.equal(r.j.existe, true);
  // v0.78.0: a mesma conferência do pedido da IA — a senha sozinha (ou o <db_password> do Atlas) não vira MONGODB_URI
  r = await api('/api/chaves/segredos/guardar', { nome: 'MONGODB_URI', valor: 'outro-123' });
  assert.equal(r.status, 400);
  assert.match(r.j.erro, /^MONGODB_URI precisa da string de conexão inteira do MongoDB[\s\S]*nada foi guardado$/);
  r = await api('/api/chaves/segredos/guardar', { nome: 'OUTRO_MONGODB_URI', valor: URI.replace(encodeURIComponent(SENHA_DB), '<db_password>') });
  assert.equal(r.status, 400);
  assert.match(r.j.erro, /^Troque <db_password> pela senha do usuário do banco/);
  r = await api('/api/chaves/segredos/guardar', { nome: 'MONGODB_URI', valor: URI, substituir: true });
  assert.equal(r.j.novo, false);
  assert.equal((await api('/api/chaves/segredos/guardar', { nome: 'PATH', valor: 'x1234567' })).status, 400);
  assert.equal((await api('/api/chaves/segredos/guardar', { nome: 'VAZIO', valor: '' })).status, 400);
  r = await api('/api/chaves/segredos/lista', {});
  assert.deepEqual(r.j.segredos.map((s) => [s.nome, s.rotulo, s.hosts, s.descricao]), [['MONGODB_URI', 'MongoDB', ['cluster0.ab1cd.mongodb.net'], '']]);
  assert.ok(!r.bruto.includes(SENHA_DB) && !r.bruto.includes(encodeURIComponent(SENHA_DB)), 'a lista nunca tem o valor');
  assert.equal((await api('/api/chaves/segredos/apagar', { nome: 'NAO_TEM' })).status, 404);
  assert.equal((await api('/api/chaves/segredos/apagar', { nome: 'MONGODB_URI' })).status, 200);
  assert.deepEqual((await api('/api/chaves/segredos/lista', {})).j.segredos, []);
  // o cofre com a chave de segurança e fechado: a página diz, e não grava
  const fechado = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO, protegidoPorSenha: () => true });
  const s2 = await subir(t, { conversar: async () => ({ texto: '', historico: [] }), cofreSegredos: fechado });
  assert.equal((await s2.api('/api/chaves/segredos/guardar', { nome: 'A_1', valor: 'valor-123' })).status, 423);
});

// ---------------------------------------------------------------------------
// O teste de verdade (gemini-code testar): o estado do cofre, sem nome nem valor
// ---------------------------------------------------------------------------
test('testar: o cofre protegido pela chave de segurança é "ok"; com a chave do aparelho é um aviso com o conserto', async () => {
  const T = require('../src/testeReal');
  const rodar = async (estadoCofre) => {
    const linhas = [];
    await T.testarTudo({ gerar: false }, {
      loadConfig: () => ({}), fetchFn: async () => { throw new Error('sem rede'); }, testarPortal: async () => ({ resultado: 'sem-internet' }),
      plataforma: 'linux', estadoCofre, aoTestar: (r) => linhas.push(r), checarMidia: async () => [], estadoRotinas: () => ({ ativo: false }), rotinasAtivas: () => 0,
      testarNavegador: async () => ({ encontrado: false, configurado: '' }),
    }).catch(() => {});
    return linhas.filter((l) => l.nome === 'Cofre de segredos');
  };
  assert.deepEqual((await rodar(() => ({ existe: true, modo: 'senha', aberto: true, total: 2 }))).map((l) => [l.estado, l.texto]), [['ok', 'cifrado e protegido pela sua chave de segurança (2 chaves)']]);
  const aviso = await rodar(() => ({ existe: true, modo: 'local', aberto: true, total: 1 }));
  assert.equal(aviso[0].estado, 'aviso');
  assert.match(aviso[0].dica, /gemini-code config set-passphrase/);
  assert.deepEqual(await rodar(() => ({ existe: false })), []);
  assert.equal((await rodar(() => ({ existe: true, danificado: true })))[0].estado, 'falhou');
});
