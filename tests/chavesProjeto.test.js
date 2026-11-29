'use strict';
// v0.78.0: as chaves do projeto num lugar só, e a IA percebe quando falta uma. O que precisa valer:
//   - a página Chaves (/api/chaves/projeto): só NOMES (o que o código lê, o que está no cofre, o que falta, onde é lida,
//     as públicas, o vazamento); guardar várias confere TUDO antes de guardar qualquer uma; levar o .env para o cofre;
//     nenhum valor numa resposta ou no log; nada muda com uma resposta em andamento;
//   - o "Outras chaves" e o "segredos guardar" do terminal com a mesma conferência do pedido da IA;
//   - "gemini-code segredos projeto": a lista; --pedir pergunta escondido as que faltam (numa chamada só); --env leva o
//     .env depois do "s";
//   - depois de um comando que FALHOU, a IA fica sabendo da chave que faltou no cofre, ou da que está no cofre e o comando
//     não recebeu; nunca quando o comando deu certo, quando ele recebeu a chave, numa rotina ou para um convidado.
// Os valores de exemplo são montados em pedaços (a varredura de segredos do projeto não pode acusar este arquivo).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-chaves-projeto-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/cofre');
const prompt = require('../src/ui/prompt');
const security = require('../src/security');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const RAPIDO = { N: 16384, r: 8, p: 1 };
const pastaNova = () => path.join(fs.mkdtempSync(path.join(HOME, 'c-')), 'cofre');
const SENHA_DB = 'Senh4' + 'Forte!x9';
const URI = 'mongodb+srv://joao:' + encodeURIComponent(SENHA_DB) + '@cluster0.ab1cd.mongodb.net/loja';
const STRIPE = 'sk_' + 'test_' + 'Q1w2E3r4T5y6U7i8O9p0A1s2';
const JWT_VALOR = 'um-segredo-' + 'de-verdade-' + '4711';

let n = 0;
function projeto() {
  const raiz = path.join(HOME, `loja-${++n}`);
  const arquivos = {
    '.env.example': 'MONGODB_URI=\nSTRIPE_SECRET_KEY=\nPORT=3000\n',
    '.env': `JWT_SECRET=${JWT_VALOR}\nPORT=8080\n`,
    'src/app.js': 'const uri = process.env.MONGODB_URI;\nconst s = process.env.STRIPE_SECRET_KEY;\nconst j = process.env.JWT_SECRET;\nconst m = process.env.SENDGRID_API_KEY;\n',
    'web/main.ts': 'import.meta.env.VITE_OPENAI_API_KEY; import.meta.env.VITE_FIREBASE_API_KEY;\n',
  };
  for (const [rel, c] of Object.entries(arquivos)) {
    fs.mkdirSync(path.dirname(path.join(raiz, rel)), { recursive: true });
    fs.writeFileSync(path.join(raiz, rel), c);
  }
  return raiz;
}

function pedir(porta, caminho, corpo, token) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, authorization: `Bearer ${token}` } }, (res) => {
      let c = '';
      res.on('data', (d) => { c += d; });
      res.on('end', () => resolve({ status: res.statusCode, bruto: c }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}
async function subir(t, opcoes) {
  const site = require('../src/site/servidor');
  const token = 'p'.repeat(32);
  const logs = [];
  const s = site.criarServidorSite({ token, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false, log: (l) => logs.push(l), ...opcoes });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const api = async (caminho, corpo) => {
    const r = await pedir(porta, caminho, corpo, token);
    let j = {};
    try { j = JSON.parse(r.bruto); } catch { /* ndjson */ }
    return { status: r.status, j, bruto: r.bruto };
  };
  return { api, logs };
}

// ---------------------------------------------------------------------------------------------------------------------
// A página Chaves
// ---------------------------------------------------------------------------------------------------------------------
test('página Chaves: as chaves do projeto só pelos nomes; guardar várias confere tudo antes; o .env vai para o cofre com o toque', async (t) => {
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  cofre.guardar('SENDGRID_API_KEY', 'SG.' + 'a'.repeat(22) + '.' + 'b'.repeat(43));
  const raiz = projeto();
  let liberar;
  const conversar = (texto, o) => new Promise((ok) => { liberar = () => ok({ texto: 'ok', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] }); });
  const { api, logs } = await subir(t, { cofreSegredos: cofre, pasta: raiz, conversar });
  let r = await api('/api/chaves/projeto', {});
  assert.equal(r.status, 200);
  assert.equal(r.j.projeto, path.basename(raiz));
  assert.deepEqual(r.j.cofre, { aberto: true, danificado: false, modo: 'local' });
  const porNome = Object.fromEntries(r.j.chaves.map((c) => [c.nome, c]));
  assert.deepEqual(Object.keys(porNome), ['JWT_SECRET', 'MONGODB_URI', 'SENDGRID_API_KEY', 'STRIPE_SECRET_KEY', 'VITE_FIREBASE_API_KEY', 'VITE_OPENAI_API_KEY']);
  assert.equal(porNome.SENDGRID_API_KEY.noCofre, true);
  assert.equal(porNome.MONGODB_URI.noCofre, false);
  assert.deepEqual(porNome.MONGODB_URI.onde, ['.env.example', 'src/app.js:1']);
  assert.equal(porNome.JWT_SECRET.noEnv, '.env');
  assert.equal(porNome.VITE_OPENAI_API_KEY.vaza, true);
  assert.equal(porNome.VITE_FIREBASE_API_KEY.publica, true);
  assert.deepEqual(r.j.envs, [{ arquivo: '.env', nomes: ['JWT_SECRET'] }]);
  assert.ok(!r.bruto.includes(JWT_VALOR), 'nenhum valor do .env sai');
  // guardar: o <db_password> numa e a chave boa na outra = 400 com o motivo, NADA guardado
  const atlas = URI.replace(encodeURIComponent(SENHA_DB), '<db_password>');
  r = await api('/api/chaves/projeto/guardar', { valores: { MONGODB_URI: atlas, STRIPE_SECRET_KEY: STRIPE } });
  assert.equal(r.status, 400);
  assert.match(r.j.erros.MONGODB_URI, /troque <db_password>/);
  assert.deepEqual(cofre.nomesSeAberto(), ['SENDGRID_API_KEY'], 'nada foi guardado');
  assert.equal((await api('/api/chaves/projeto/guardar', { valores: { PATH: 'x1234567' } })).status, 400, 'o nome do sistema');
  assert.equal((await api('/api/chaves/projeto/guardar', { valores: { MONGODB_URI: '  ' } })).status, 400, 'nada para guardar');
  assert.equal((await api('/api/chaves/projeto/guardar', { valores: ['x'] })).status, 400);
  // a resposta em andamento: nada muda
  const conversa = api('/api/conversa', { texto: 'oi' });
  while (!liberar) await new Promise((rr) => setTimeout(rr, 10));
  assert.equal((await api('/api/chaves/projeto/guardar', { valores: { MONGODB_URI: URI } })).status, 409);
  assert.equal((await api('/api/chaves/projeto/levar-env', {})).status, 409);
  liberar();
  await conversa;
  // agora certo: "NOME=" e os espaços saem; a que já existe vira um erro só dela
  r = await api('/api/chaves/projeto/guardar', { valores: { MONGODB_URI: ` MONGODB_URI=${URI} `, STRIPE_SECRET_KEY: STRIPE, SENDGRID_API_KEY: 'SG.' + 'c'.repeat(22) + '.' + 'd'.repeat(43) } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.j.guardadas.map((g) => [g.nome, g.rotulo]), [['MONGODB_URI', 'MongoDB'], ['STRIPE_SECRET_KEY', 'Stripe']]);
  assert.match(r.j.erros.SENDGRID_API_KEY, /já está no cofre/);
  assert.deepEqual(cofre.usar(['MONGODB_URI', 'STRIPE_SECRET_KEY']), { MONGODB_URI: URI, STRIPE_SECRET_KEY: STRIPE });
  assert.ok(!r.bruto.includes(SENHA_DB) && !r.bruto.includes(STRIPE));
  // o .env: a que tem valor vai para o cofre; o arquivo continua
  r = await api('/api/chaves/projeto/levar-env', {});
  assert.deepEqual(r.j, { ok: true, levadas: ['JWT_SECRET'], erros: [] });
  assert.deepEqual(cofre.usar(['JWT_SECRET']), { JWT_SECRET: JWT_VALOR });
  assert.ok(fs.readFileSync(path.join(raiz, '.env'), 'utf8').includes(JWT_VALOR), 'o arquivo não foi mexido');
  assert.deepEqual((await api('/api/chaves/projeto/levar-env', {})).j.levadas, [], 'de novo: nada a levar');
  r = await api('/api/chaves/projeto', {});
  assert.ok(r.j.chaves.filter((c) => !c.publica && !c.vaza).every((c) => c.noCofre), 'tudo no cofre agora');
  assert.deepEqual(r.j.envs, []);
  const tudo = logs.join('\n');
  assert.ok(!tudo.includes(SENHA_DB) && !tudo.includes(STRIPE) && !tudo.includes(JWT_VALOR), 'nenhum valor no log');
  assert.match(tudo, /MONGODB_URI, STRIPE_SECRET_KEY guardada\(s\) pela página Chaves/);
  // o cofre com a chave de segurança, ainda não aberto nesta execução: nada é levado, e o motivo volta
  const fechado = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO, protegidoPorSenha: () => true });
  const outro = await subir(t, { cofreSegredos: fechado, pasta: projeto(), conversar });
  const rf = await outro.api('/api/chaves/projeto/levar-env', {});
  assert.deepEqual(rf.j.levadas, []);
  assert.match(rf.j.erros.join(' '), /JWT_SECRET: o cofre de segredos usa a sua chave de segurança/);
  assert.deepEqual(fechado.nomesSeAberto(), []);
});

// ---------------------------------------------------------------------------------------------------------------------
// O terminal
// ---------------------------------------------------------------------------------------------------------------------
test('"gemini-code segredos projeto": a lista; --pedir pergunta escondido numa chamada só; --env leva o .env depois do "s"', async () => {
  const { executar } = require('../src/segredosCommands');
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  cofre.guardar('STRIPE_SECRET_KEY', STRIPE);
  const raiz = projeto();
  const texto = (r) => r.linhas.map((l) => l.texto).join('\n');
  let r = await executar(['projeto'], { cofre, cwd: raiz });
  assert.equal(r.codigo, 0);
  const t1 = texto(r);
  assert.match(t1, new RegExp(`O projeto ${path.basename(raiz)} lê 4 chaves: 1 no cofre, 3 faltam\\.`));
  assert.match(t1, /STRIPE_SECRET_KEY\s+✓ no cofre {2}· lê em \.env\.example, src\/app\.js:2/);
  assert.match(t1, /JWT_SECRET\s+em texto no \.env/);
  assert.match(t1, /MONGODB_URI\s+✗ falta/);
  assert.match(t1, /VITE_OPENAI_API_KEY vai para o navegador/);
  assert.match(t1, /Públicas \([^)]*\): VITE_FIREBASE_API_KEY/);
  assert.match(t1, /gemini-code segredos projeto --env/);
  assert.match(t1, /gemini-code segredos projeto --pedir/);
  assert.ok(!t1.includes(JWT_VALOR));
  // --pedir: uma chamada só, com uma pergunta por chave que falta (as do .env ficam para o --env)
  const chamadas = [];
  const perguntarSegredos = async (perguntas) => { chamadas.push(perguntas); return [URI.replace(encodeURIComponent(SENHA_DB), '<db_password>'), '']; };
  r = await executar(['projeto', '--pedir'], { cofre, cwd: raiz, perguntarSegredos });
  assert.equal(chamadas.length, 1);
  assert.deepEqual(chamadas[0].map((p) => p.split(' ')[1]), ['MONGODB_URI', 'SENDGRID_API_KEY']);
  assert.match(texto(r), /MONGODB_URI: troque <db_password> pela senha do usuário do banco[^.]*\)\. Nada foi guardado; rode de novo/);
  assert.match(texto(r), /SENDGRID_API_KEY: ficou para depois/);
  assert.equal(cofre.nomesSeAberto().includes('MONGODB_URI'), false);
  r = await executar(['projeto', '--pedir'], { cofre, cwd: raiz, perguntarSegredos: async () => [`"${URI}"`, ''] });
  assert.match(texto(r), /MONGODB_URI foi para o cofre \(MongoDB\), cifrada\./);
  assert.deepEqual(cofre.usar(['MONGODB_URI']), { MONGODB_URI: URI }, 'sem as aspas');
  // --env: "n" não leva; "s" leva
  r = await executar(['projeto', '--env'], { cofre, cwd: raiz, ask: async () => 'n' });
  assert.match(texto(r), /O \.env ficou como está/);
  assert.equal(cofre.nomesSeAberto().includes('JWT_SECRET'), false);
  r = await executar(['projeto', '--env'], { cofre, cwd: raiz, ask: async () => 's' });
  assert.match(texto(r), /Levei para o cofre: JWT_SECRET\./);
  assert.deepEqual(cofre.usar(['JWT_SECRET']), { JWT_SECRET: JWT_VALOR });
  assert.ok(!texto(r).includes(JWT_VALOR));
  // num projeto sem chaves
  const vazio = path.join(HOME, 'vazio');
  fs.mkdirSync(path.join(vazio, 'src'), { recursive: true });
  fs.writeFileSync(path.join(vazio, 'src', 'x.js'), 'process.env.PORT');
  assert.match(texto(await executar(['projeto'], { cofre, cwd: vazio })), /Nenhuma chave encontrada em vazio/);
});

test('"gemini-code segredos guardar": a mesma conferência (o <db_password>, a senha sozinha) e o valor sem "NOME=" e sem aspas', async () => {
  const { executar } = require('../src/segredosCommands');
  const cofre = C.criarCofre({ pasta: pastaNova(), scrypt: RAPIDO });
  const texto = (r) => r.linhas.map((l) => l.texto).join('\n');
  let r = await executar(['guardar', 'MONGODB_URI'], { cofre, perguntarSegredos: async () => [URI.replace(encodeURIComponent(SENHA_DB), '<db_password>')] });
  assert.equal(r.codigo, 1);
  assert.match(texto(r), /Nada foi guardado: troque <db_password> pela senha do usuário do banco/);
  r = await executar(['guardar', 'MONGODB_URI'], { cofre, perguntarSegredos: async () => [SENHA_DB] });
  assert.match(texto(r), /Nada foi guardado: MONGODB_URI precisa da string de conexão inteira/);
  assert.deepEqual(cofre.nomesSeAberto(), []);
  r = await executar(['guardar', 'MONGODB_URI'], { cofre, perguntarSegredos: async () => [`MONGODB_URI="${URI}"`] });
  assert.equal(r.codigo, 0);
  assert.deepEqual(cofre.usar(['MONGODB_URI']), { MONGODB_URI: URI });
});

// ---------------------------------------------------------------------------------------------------------------------
// A IA percebe a chave que faltou
// ---------------------------------------------------------------------------------------------------------------------
test('depois de um comando que falhou: a chave que falta no cofre, a que está lá e não foi passada, o Mongoose; nunca quando deu certo', () => {
  const tools = require('../src/tools');
  tools.esquecerChavesAvisadas();
  const cofre = C.padrao();
  cofre.guardar('JA_NO_COFRE_TOKEN', 'um-token-guardado-123');
  const falhou = (saida) => `Erro ao executar (exit code 1):\n${saida}`;
  // falta no cofre
  let r = tools.notaDeFalta('run_shell', { command: 'npm start' }, falhou('Error: NOTA_MONGODB_URI is not defined\n    at src/db.js:3:9'));
  assert.match(r, /\[chaves\] O comando falhou e a saída fala de NOTA_MONGODB_URI, que não está no cofre de segredos\. Peça com pedir_segredo/);
  assert.equal(tools.notaDeFalta('run_shell', { command: 'npm start' }, falhou('Error: NOTA_MONGODB_URI is not defined')), falhou('Error: NOTA_MONGODB_URI is not defined'), 'uma vez por nome');
  // está no cofre, mas o comando não recebeu
  r = tools.notaDeFalta('run_shell', { command: 'node x.js' }, falhou("KeyError: 'JA_NO_COFRE_TOKEN'"));
  assert.match(r, /\[chaves\] JA_NO_COFRE_TOKEN está no cofre, mas o comando não recebeu: rode de novo com "segredos": \["JA_NO_COFRE_TOKEN"\]/);
  // recebeu (em "segredos" ou mascarado na saída): nada
  tools.esquecerChavesAvisadas();
  const comSegredo = falhou('Error: JA_NO_COFRE_TOKEN is required');
  assert.equal(tools.notaDeFalta('run_shell', { command: 'x', segredos: ['JA_NO_COFRE_TOKEN'] }, comSegredo), comSegredo);
  const mascarado = falhou('auth failed: token «segredo JA_NO_COFRE_TOKEN» is not set for user');
  assert.equal(tools.notaDeFalta('run_shell', { command: 'x' }, mascarado), mascarado);
  // deu certo: nada (um grep que mostra o código com "is not defined" não é uma falha)
  const certo = "src/db.js:  if (!process.env.OUTRA_DATABASE_URL) throw new Error('OUTRA_DATABASE_URL is not defined')\n[exit code 0]";
  assert.equal(tools.notaDeFalta('run_shell', { command: 'grep -r env src' }, certo), certo);
  // o run_checks que falhou
  r = tools.notaDeFalta('run_checks', {}, '--- npm test (falhou: exit code 1) ---\nError: Missing required environment variable CHECKS_API_KEY');
  assert.match(r, /falhou e a saída fala de CHECKS_API_KEY/);
  // o Mongoose sem o nome
  r = tools.notaDeFalta('run_shell', { command: 'npm start' }, falhou('MongooseError: The `uri` parameter to `openUri()` must be a string, got "undefined". Make sure the first parameter to `mongoose.connect()` is a string.'));
  assert.match(r, /\[chaves\] O MongoDB recebeu um endereço vazio \(undefined\)/);
  // uma porta, um nome público ou outra ferramenta: nada
  const porta = falhou('Error: PORT is not defined; VITE_X_API_KEY is missing');
  assert.equal(tools.notaDeFalta('run_shell', { command: 'x' }, porta), porta);
  assert.equal(tools.notaDeFalta('read_file', {}, falhou('NOTA_Z_API_KEY is not defined')), falhou('NOTA_Z_API_KEY is not defined'));
  // na rotina e para o convidado: nada
  tools.esquecerChavesAvisadas();
  const rotina = falhou('Error: ROTINA_API_KEY is not defined');
  const desfazer = prompt.suspenderPerguntas();
  try { assert.equal(tools.notaDeFalta('run_shell', { command: 'x' }, rotina), rotina); } finally { desfazer(); }
  const papel = security.getSessionRole;
  security.getSessionRole = () => 'guest';
  try { assert.equal(tools.notaDeFalta('run_shell', { command: 'x' }, rotina), rotina); } finally { security.getSessionRole = papel; }
});
