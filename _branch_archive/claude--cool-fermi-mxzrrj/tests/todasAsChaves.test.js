'use strict';
// v0.77.0: a IA pede TODAS as chaves do projeto de uma vez. O que precisa valer:
//   - a procura (src/chavesDoProjeto.js): os nomes do .env.example e do código (process.env, import.meta.env,
//     os.environ, getenv, ENV[], os.Getenv, env::var, System.getenv, ${X} do compose, a desestruturação); só os que têm
//     cara de segredo; as públicas (VITE_...) marcadas e o vazamento (VITE_OPENAI_API_KEY) apontado; nada de
//     node_modules, venv, pastas com ponto, links ou arquivos grandes; de um .env de verdade, só o NOME (nunca o valor);
//   - o valor colado (segredos-nucleo.js): a linha "NOME=valor" e as aspas saem; o <db_password> do Atlas, o texto de
//     exemplo, a senha sozinha no lugar da string de conexão e o endereço de outro banco são recusados; um pedaço da
//     chave entre < > nunca volta na mensagem;
//   - pedir_segredo com "chaves" e "todas": um cartão só, o .env levado para o cofre só com o "s", o que já está no
//     cofre e os nomes do sistema fora, no máximo 8 por cartão, "trocar" substitui, e a IA nunca recebe um valor;
//   - a rota /api/segredo com "valores": tudo conferido antes de guardar qualquer um (400 por chave, nada guardado), o
//     resultado real por chave, o "Parar";
//   - depois de gravar código, a IA fica sabendo das chaves que faltam (uma vez por nome; nunca numa rotina ou para um
//     convidado; nunca quando a gravação não aconteceu).
// Os valores de exemplo são montados em pedaços (a varredura de segredos do projeto não pode acusar este arquivo).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-todas-chaves-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.GEMINI_API_KEY;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const prompt = require('../src/ui/prompt');
const security = require('../src/security');
const C = require('../src/cofre');
const N = require('../src/site/publico/segredos-nucleo');
const P = require('../src/chavesDoProjeto');
const ST = require('../src/tools/segredosTools');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const SENHA_DB = 'Senh4' + 'Forte!x9';
const URI = 'mongodb+srv://joao:' + encodeURIComponent(SENHA_DB) + '@cluster0.ab1cd.mongodb.net/loja';
const STRIPE = 'sk_' + 'test_' + 'Q1w2E3r4T5y6U7i8O9p0A1s2';
const JWT_VALOR = 'um-segredo-' + 'de-verdade-' + '4711';

let nProjeto = 0;
function projeto(arquivos) {
  const raiz = path.join(HOME, `proj-${++nProjeto}`);
  for (const [rel, conteudo] of Object.entries(arquivos)) {
    const abs = path.join(raiz, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, conteudo);
  }
  fs.mkdirSync(raiz, { recursive: true });
  return raiz;
}

// ---------------------------------------------------------------------------------------------------------------------
// A procura
// ---------------------------------------------------------------------------------------------------------------------
test('nomes: o que é segredo, o que é público e o que vaza para o navegador', () => {
  const segredo = ['MONGODB_URI', 'DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'SECRET_KEY_BASE', 'API_KEY_V2', 'NEXTAUTH_SECRET',
    'GOOGLE_CLIENT_SECRET', 'AWS_SECRET_ACCESS_KEY', 'SMTP_PASS', 'CLOUDINARY_URL', 'DB_DSN', 'AZURE_STORAGE_CONNECTION_STRING',
    'SUPABASE_SERVICE_ROLE_KEY', 'POSTGRES_PASSWORD', 'STRIPE_WEBHOOK_SECRET', 'TELEGRAM_BOT_TOKEN', 'PASSPHRASE'];
  const naoSegredo = ['TOKEN_TTL', 'JWT_EXPIRES_IN', 'ACCESS_TOKEN_EXPIRES_IN', 'PASSWORD_MIN_LENGTH', 'MAX_TOKENS', 'AUTH_URL',
    'NEXTAUTH_URL', 'GOOGLE_CLIENT_ID', 'SALT_ROUNDS', 'KEY_PREFIX', 'PRIVATE_KEY_PATH', 'GOOGLE_APPLICATION_CREDENTIALS', 'SMTP_USER',
    'API_URL', 'BASE_URL', 'SENTRY_DSN', 'PORT', 'NODE_ENV', 'minusculo_key'];
  for (const n of segredo) assert.equal(P.ehNomeDeSegredo(n), true, n);
  for (const n of naoSegredo) assert.equal(P.ehNomeDeSegredo(n), false, n);
  assert.equal(P.ehPublica('VITE_FIREBASE_API_KEY'), true);
  assert.equal(P.ehPublica('STRIPE_PUBLISHABLE_KEY'), true);
  assert.equal(P.vazaNoNavegador('VITE_FIREBASE_API_KEY'), false);
  for (const n of ['VITE_OPENAI_API_KEY', 'NEXT_PUBLIC_STRIPE_SECRET_KEY', 'REACT_APP_DATABASE_URL', 'EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY']) {
    assert.equal(P.vazaNoNavegador(n), true, n);
  }
});

test('nomes no código: as linguagens, a desestruturação, o compose e as linhas; no .env, só o nome e se tem valor', () => {
  const codigo = [
    'const a = process.env.MONGODB_URI;',
    "const b = process.env['REDIS_URL'] ?? process.env?.SESSION_SECRET;",
    'const { STRIPE_SECRET_KEY, PORT = 3000, JWT_SECRET: segredo, ...resto } = process.env;',
    'const c = import.meta.env.VITE_OPENAI_API_KEY;',
    "x = os.environ['DATABASE_URL']; y = os.environ.get(\"SENDGRID_API_KEY\"); z = os.getenv('SMTP_PASS')",
    'k := os.Getenv("GITHUB_TOKEN")',
    'let v = std::env::var("ANTHROPIC_API_KEY");',
    'String s = System.getenv("AWS_SECRET_ACCESS_KEY");',
    "ENV['RAILS_SECRET_KEY'] + ENV.fetch('MAILGUN_API_KEY')",
    "$k = env('DB_PASSWORD'); $j = getenv('PUSHER_APP_SECRET'); $_ENV['APP_KEY'];",
    "Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'); Bun.env.OPENAI_API_KEY",
  ].join('\n');
  const achados = P.nomesNoCodigo(codigo);
  const nomes = new Set(achados.map((a) => a.nome));
  for (const n of ['MONGODB_URI', 'REDIS_URL', 'SESSION_SECRET', 'STRIPE_SECRET_KEY', 'PORT', 'JWT_SECRET', 'VITE_OPENAI_API_KEY',
    'DATABASE_URL', 'SENDGRID_API_KEY', 'SMTP_PASS', 'GITHUB_TOKEN', 'ANTHROPIC_API_KEY', 'AWS_SECRET_ACCESS_KEY',
    'RAILS_SECRET_KEY', 'MAILGUN_API_KEY', 'DB_PASSWORD', 'PUSHER_APP_SECRET', 'APP_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'OPENAI_API_KEY']) {
    assert.ok(nomes.has(n), `achou ${n}`);
  }
  assert.ok(!nomes.has('resto'));
  assert.equal(achados.find((a) => a.nome === 'GITHUB_TOKEN').linha, 6);
  assert.deepEqual(P.nomesNoCodigo('db:\n  environment:\n    POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-troque}\n    X: ${API_TOKEN?falta}\n', { compose: true }).map((a) => a.nome), ['POSTGRES_PASSWORD', 'API_TOKEN']);
  const env = P.nomesNoEnv(`# comentário\nJWT_SECRET=${JWT_VALOR}\nOPENAI_API_KEY=\nSTRIPE_SECRET_KEY=COLE_AQUI\nexport TOKEN_X="${JWT_VALOR}"\nminusculo=1\n`);
  assert.deepEqual(env, [
    { nome: 'JWT_SECRET', comValor: true }, { nome: 'OPENAI_API_KEY', comValor: false },
    { nome: 'STRIPE_SECRET_KEY', comValor: false }, { nome: 'TOKEN_X', comValor: true },
  ]);
  assert.ok(!JSON.stringify(env).includes(JWT_VALOR), 'o valor nunca sai');
  // o código que a IA acabou de escrever
  assert.deepEqual(P.segredosQueOCodigoLe('const k = process.env.STRIPE_SECRET_KEY; const p = process.env.PORT;', 'src/pagar.js').map((s) => s.nome), ['STRIPE_SECRET_KEY']);
  assert.deepEqual(P.segredosQueOCodigoLe('process.env.STRIPE_SECRET_KEY', 'LEIAME.md'), [], 'não é código');
  assert.deepEqual(P.segredosQueOCodigoLe(`JWT_SECRET=${JWT_VALOR}`, '.env'), [], 'um .env não é código');
});

test('a procura no projeto: só nomes; pula node_modules, venv, pastas com ponto, links, arquivos grandes e binários; para no limite', () => {
  const raiz = projeto({
    '.env.example': 'MONGODB_URI=\nSTRIPE_SECRET_KEY=sk_test_COLE_AQUI\nPORT=3000\n',
    '.env': `JWT_SECRET=${JWT_VALOR}\nOPENAI_API_KEY=\nPORT=8080\n`,
    'src/db.js': 'const uri = process.env.MONGODB_URI;\nconst { SESSION_SECRET } = process.env;\nconst r = process.env.REDIS_URL;\n',
    'app.py': 'import os\nurl = os.environ.get("DATABASE_URL")\n',
    'docker-compose.yml': 'services:\n  db:\n    environment:\n      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}\n',
    'web/src/main.ts': 'const k = import.meta.env.VITE_OPENAI_API_KEY;\nconst f = import.meta.env.VITE_FIREBASE_API_KEY;\n',
    'node_modules/x/index.js': 'process.env.NPM_TOKEN',
    'venv/pyvenv.cfg': 'home = /usr\n',
    'venv/lib/x.py': "os.getenv('VENV_SECRET')",
    '.github/workflows/ci.yml': 'TOKEN: ${{ secrets.DEPLOY_TOKEN }}',
    'dist/app.min.js': 'process.env.DIST_SECRET',
    'src/vendor.min.js': 'process.env.MIN_SECRET',
    'src/grande.js': `process.env.GRANDE_SECRET\n${'x'.repeat(600 * 1024)}`,
    'src/binario.js': Buffer.concat([Buffer.from('process.env.BINARIO_SECRET'), Buffer.alloc(16)]),
  });
  fs.writeFileSync(path.join(HOME, 'fora.js'), 'process.env.FORA_SECRET');
  if (process.platform !== 'win32') fs.symlinkSync(path.join(HOME, 'fora.js'), path.join(raiz, 'src', 'link.js'));
  const r = P.chavesDoProjeto(raiz);
  const nomes = r.chaves.map((c) => c.nome);
  assert.deepEqual(nomes, ['DATABASE_URL', 'JWT_SECRET', 'MONGODB_URI', 'OPENAI_API_KEY', 'POSTGRES_PASSWORD', 'REDIS_URL', 'SESSION_SECRET',
    'STRIPE_SECRET_KEY', 'VITE_FIREBASE_API_KEY', 'VITE_OPENAI_API_KEY']);
  for (const fora of ['NPM_TOKEN', 'VENV_SECRET', 'DEPLOY_TOKEN', 'DIST_SECRET', 'MIN_SECRET', 'GRANDE_SECRET', 'BINARIO_SECRET', 'FORA_SECRET']) {
    assert.ok(!nomes.includes(fora), `${fora} ficou de fora`);
  }
  const porNome = Object.fromEntries(r.chaves.map((c) => [c.nome, c]));
  assert.deepEqual(porNome.MONGODB_URI.onde, ['.env.example', 'src/db.js:1']);
  assert.equal(porNome.JWT_SECRET.noEnv, '.env');
  assert.equal(porNome.OPENAI_API_KEY.noEnv, '', 'sem valor no .env: é pedida');
  assert.equal(porNome.VITE_OPENAI_API_KEY.vaza, true);
  assert.equal(porNome.VITE_FIREBASE_API_KEY.publica, true);
  assert.deepEqual(r.envs, [{ arquivo: '.env', nomes: ['JWT_SECRET'] }]);
  assert.ok(!JSON.stringify(r).includes(JWT_VALOR), 'nenhum valor do .env sai da procura');
  assert.equal(r.cortado, false);
  // o limite
  const curta = P.chavesDoProjeto(raiz, { maxArquivos: 2 });
  assert.equal(curta.cortado, true);
  assert.ok(curta.lidos <= 2);
});

// ---------------------------------------------------------------------------------------------------------------------
// O valor colado
// ---------------------------------------------------------------------------------------------------------------------
test('o valor colado: a linha do .env e as aspas saem; o <db_password>, o exemplo, a senha sozinha e o outro banco são recusados', () => {
  assert.equal(N.normalizarValor('MONGODB_URI', `  export MONGODB_URI="${URI}"  \n`), URI);
  assert.equal(N.normalizarValor('X_KEY', "'abc123'"), 'abc123');
  assert.equal(N.normalizarValor('X_KEY', 'OUTRO_NOME=abc'), 'OUTRO_NOME=abc', 'só tira o NOME que foi pedido');
  const atlas = URI.replace(encodeURIComponent(SENHA_DB), '<db_password>');
  assert.match(N.problemaNoValor('MONGODB_URI', atlas).erro, /troque <db_password> pela senha do usuário do banco/);
  assert.equal(N.problemaNoValor('MONGODB_URI', URI).erro, '');
  assert.equal(N.problemaNoValor('MONGODB_URI', URI).tipo.tipo, 'mongodb');
  assert.equal(N.problemaNoValor('MONGODB_URI', 'mongodb://localhost:27017/loja').erro, '', 'um banco local sem senha vale');
  assert.match(N.problemaNoValor('MONGODB_URI', SENHA_DB).erro, /precisa da string de conexão inteira do MongoDB/);
  assert.match(N.problemaNoValor('MONGODB_URI', `postgresql://u:${encodeURIComponent(SENHA_DB)}@db.exemplo.com:5432/x`).erro, /é um endereço do PostgreSQL, e MONGODB_URI espera o do MongoDB/);
  assert.equal(N.problemaNoValor('DATABASE_URL', 'file:./dev.db').erro, '', 'o SQLite do Prisma vale');
  assert.match(N.problemaNoValor('OPENAI_API_KEY', 'COLE_AQUI').erro, /texto de exemplo/);
  assert.match(N.problemaNoValor('JWT_SECRET', 'your_jwt_secret').erro, /texto de exemplo/);
  const pemNumaLinha = '-----BEGIN ' + 'PRIVATE KEY-----' + 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC' + '-----END ' + 'PRIVATE KEY-----';
  assert.match(N.problemaNoValor('CHAVE_PEM', pemNumaLinha).erro, /várias linhas/);
  assert.match(N.problemaNoValor('STRIPE_SECRET_KEY', `ghp_${'b'.repeat(36)}`).erro, /parece uma chave do GitHub, não do Stripe: confira se colou no campo certo/);
  assert.equal(N.problemaNoValor('GITHUB_CLIENT_SECRET', 'a'.repeat(40)).erro, '', 'um formato que o gemini-code não conhece passa');
  assert.equal(N.problemaNoValor('STRIPE_SECRET_KEY', STRIPE).aviso, '');
  assert.match(N.problemaNoValor('REDIS_URL', 'redis://:password@localhost:6379').aviso, /parece de exemplo/);
  // um pedaço da chave entre < > nunca volta na mensagem
  const p = N.problemaNoValor('API_KEY', 'abc<parte-da-chave-9>xyz');
  assert.match(p.erro, /troque o trecho entre < > pelo valor de verdade/);
  assert.ok(!p.erro.includes('parte-da-chave'));
});

// ---------------------------------------------------------------------------------------------------------------------
// pedir_segredo: várias e todas
// ---------------------------------------------------------------------------------------------------------------------
/** Um pedidor de mentira: cola os valores dados (pela função guardar do pedido, como o site e o terminal). */
function pedidor(valores, pedidos) {
  return async (p) => {
    pedidos.push(p);
    const guardadas = [];
    const naoDeu = [];
    const erros = {};
    for (const c of p.chaves) {
      const v = valores[c.nome];
      const conf = v === undefined ? { vazio: true } : p.conferir(c.nome, v);
      if (conf.vazio) { naoDeu.push(c.nome); continue; }
      if (conf.erro) { erros[c.nome] = conf.erro; continue; }
      try { guardadas.push(p.guardar(c.nome, v)); } catch (e) { erros[c.nome] = e.message; }
    }
    return { guardadas, naoDeu, erros };
  };
}

test('pedir_segredo com "chaves": um cartão só; o que já está no cofre, o nome do sistema e o vazamento ficam fora; "trocar" substitui', async (t) => {
  const antes = prompt.pedirSegredo;
  t.after(() => { prompt.pedirSegredo = antes; });
  const pedidos = [];
  C.padrao().guardar('JA_GUARDADA_KEY', 'valor-antigo-123456');
  prompt.pedirSegredo = pedidor({ LOJA_MONGODB_URI: ` LOJA_MONGODB_URI=${URI} `, LOJA_STRIPE_SECRET_KEY: STRIPE }, pedidos);
  const r = await ST.execute('pedir_segredo', {
    motivo: 'a loja',
    chaves: [
      { nome: 'LOJA_MONGODB_URI', motivo: 'o banco da loja' }, { nome: 'LOJA_STRIPE_SECRET_KEY' }, { nome: 'LOJA_SENDGRID_API_KEY' },
      { nome: 'JA_GUARDADA_KEY' }, { nome: 'PATH' }, { nome: 'VITE_OPENAI_API_KEY' }, { nome: 'LOJA_MONGODB_URI' },
    ],
  });
  assert.equal(pedidos.length, 1, 'um pedido só');
  assert.deepEqual(pedidos[0].chaves.map((c) => c.nome), ['LOJA_MONGODB_URI', 'LOJA_STRIPE_SECRET_KEY', 'LOJA_SENDGRID_API_KEY']);
  assert.equal(pedidos[0].chaves[1].motivo, 'a loja', 'sem motivo próprio, vale o geral');
  assert.match(pedidos[0].texto, /A IA pede 3 chaves para o projeto:[\s\S]*LOJA_MONGODB_URI — para quê \(segundo a IA\): o banco da loja/);
  assert.match(r, /^Guardadas no cofre: LOJA_MONGODB_URI \(MongoDB · cluster0\.ab1cd\.mongodb\.net\), LOJA_STRIPE_SECRET_KEY \(Stripe\)\./m);
  assert.match(r, /A pessoa não deu agora: LOJA_SENDGRID_API_KEY\. Não insista/);
  assert.match(r, /Já estavam no cofre \(não precisa pedir\): JA_GUARDADA_KEY/);
  assert.match(r, /Nomes recusados: PATH \(PATH é um nome do sistema[^;]*\); VITE_OPENAI_API_KEY \(vai para o navegador/);
  assert.match(r, /run_shell com "segredos": \["LOJA_MONGODB_URI", "LOJA_STRIPE_SECRET_KEY", "JA_GUARDADA_KEY"\]/);
  assert.ok(!r.includes(SENHA_DB) && !r.includes(encodeURIComponent(SENHA_DB)) && !r.includes(STRIPE), 'a IA nunca recebe um valor');
  assert.deepEqual(C.padrao().usar(['LOJA_MONGODB_URI', 'LOJA_STRIPE_SECRET_KEY']), { LOJA_MONGODB_URI: URI, LOJA_STRIPE_SECRET_KEY: STRIPE }, 'sem "NOME=" e sem espaços');
  // "trocar": a que já está no cofre é pedida de novo e substituída
  pedidos.length = 0;
  prompt.pedirSegredo = pedidor({ JA_GUARDADA_KEY: 'valor-novo-654321' }, pedidos);
  const r2 = await ST.execute('pedir_segredo', { nome: 'JA_GUARDADA_KEY', motivo: 'a antiga não funcionou', trocar: true });
  assert.equal(pedidos[0].chaves[0].trocar, true);
  assert.match(pedidos[0].texto, /JA_GUARDADA_KEY \(troca a que está no cofre\)/);
  assert.match(r2, /^Guardada no cofre: JA_GUARDADA_KEY/);
  assert.deepEqual(C.padrao().usar(['JA_GUARDADA_KEY']), { JA_GUARDADA_KEY: 'valor-novo-654321' });
  // sem motivo nenhum: recusa antes de perguntar
  assert.match(await ST.execute('pedir_segredo', { chaves: [{ nome: 'SEM_MOTIVO_KEY' }] }), /diga em "motivo" para que SEM_MOTIVO_KEY serve/);
  assert.match(await ST.execute('pedir_segredo', {}), /diga a chave/);
  // o convidado e a rotina nunca
  const papel = security.getSessionRole;
  security.getSessionRole = () => 'guest';
  try { assert.match(await ST.execute('pedir_segredo', { todas: true }), /sessão de convidado/); } finally { security.getSessionRole = papel; }
  const desfazer = prompt.suspenderPerguntas();
  try { assert.match(await ST.execute('pedir_segredo', { todas: true }), /numa rotina agendada ninguém pode dar a chave/); } finally { desfazer(); }
  assert.equal(pedidos.length, 1);
});

test('pedir_segredo com "todas": acha as que faltam, leva o .env para o cofre só com o "s", avisa as públicas e o vazamento, e no máximo 8 por cartão', async (t) => {
  const antesPedir = prompt.pedirSegredo;
  const antesAsk = prompt.ask;
  t.after(() => { prompt.pedirSegredo = antesPedir; prompt.ask = antesAsk; });
  const raiz = projeto({
    '.env.example': 'TODAS_MONGODB_URI=\nTODAS_STRIPE_SECRET_KEY=\n',
    '.env': `TODAS_JWT_SECRET=${JWT_VALOR}\n`,
    'src/app.js': 'process.env.TODAS_MONGODB_URI; process.env.TODAS_SESSION_SECRET; process.env.JA_GUARDADA_KEY;',
    'web/main.ts': 'import.meta.env.VITE_TODAS_OPENAI_API_KEY; import.meta.env.VITE_TODAS_MAPS_API_KEY;',
  });
  const perguntas = [];
  const pedidos = [];
  let resposta = 'n';
  prompt.ask = async (q) => { perguntas.push(q); return resposta; };
  prompt.pedirSegredo = pedidor({ TODAS_MONGODB_URI: URI }, pedidos);
  // "n": o .env fica como está
  let r = await ST.pedirSegredo({ todas: true, motivo: 'rodar a loja' }, { cwd: raiz });
  assert.match(perguntas[0], /O projeto tem esta chave em texto puro em \.env: TODAS_JWT_SECRET\.[\s\S]*Levar para o cofre/);
  assert.deepEqual(pedidos[0].chaves.map((c) => c.nome), ['TODAS_MONGODB_URI', 'TODAS_SESSION_SECRET', 'TODAS_STRIPE_SECRET_KEY']);
  assert.deepEqual(pedidos[0].chaves[0].onde, ['.env.example', 'src/app.js:1']);
  assert.match(pedidos[0].texto, /o projeto lê em \.env\.example, src\/app\.js:1/);
  assert.match(r, /Guardada no cofre: TODAS_MONGODB_URI \(MongoDB/);
  assert.match(r, /A pessoa não deu agora: TODAS_SESSION_SECRET, TODAS_STRIPE_SECRET_KEY/);
  assert.match(r, /Ficaram só no \.env \(a pessoa não levou para o cofre agora\): TODAS_JWT_SECRET/);
  assert.match(r, /Já estavam no cofre \(não precisa pedir\): JA_GUARDADA_KEY/);
  assert.match(r, /Públicas \(vão para o navegador[^)]*\)[^:]*: VITE_TODAS_MAPS_API_KEY/);
  assert.match(r, /VAZAMENTO: VITE_TODAS_OPENAI_API_KEY vai para o navegador/);
  assert.equal(C.padrao().nomesSeAberto().includes('TODAS_JWT_SECRET'), false);
  // "s": o valor vai do .env para o cofre (a IA não vê)
  resposta = 's';
  pedidos.length = 0;
  r = await ST.pedirSegredo({ todas: true, motivo: 'rodar a loja' }, { cwd: raiz });
  assert.match(r, /^Levada do \.env para o cofre: TODAS_JWT_SECRET\. O \.env continua com ela em texto/m);
  assert.deepEqual(C.padrao().usar(['TODAS_JWT_SECRET']), { TODAS_JWT_SECRET: JWT_VALOR });
  assert.ok(!r.includes(JWT_VALOR));
  assert.deepEqual(pedidos[0].chaves.map((c) => c.nome), ['TODAS_SESSION_SECRET', 'TODAS_STRIPE_SECRET_KEY'], 'o que já foi guardado não é pedido de novo');
  // mais de 8: o cartão leva 8, e a IA sabe das outras
  const muitas = projeto({ 'src/a.js': Array.from({ length: 11 }, (_, i) => `process.env.MUITAS_${String.fromCharCode(65 + i)}_API_KEY;`).join('\n') });
  pedidos.length = 0;
  r = await ST.pedirSegredo({ todas: true, motivo: 'o app' }, { cwd: muitas });
  assert.equal(pedidos[0].chaves.length, ST.MAX_POR_PEDIDO);
  assert.match(r, /Faltam ainda: MUITAS_I_API_KEY, MUITAS_J_API_KEY, MUITAS_K_API_KEY \(chame pedir_segredo de novo/);
  // nenhuma chave no projeto
  r = await ST.pedirSegredo({ todas: true }, { cwd: projeto({ 'src/x.js': 'const porta = process.env.PORT;' }) });
  assert.match(r, /Não achei nenhuma chave no projeto/);
});

// ---------------------------------------------------------------------------------------------------------------------
// O site: a rota /api/segredo com várias
// ---------------------------------------------------------------------------------------------------------------------
function pedir(porta, caminho, corpo, token, aoEvento) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo || {}));
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, authorization: `Bearer ${token}` } }, (res) => {
      let c = '';
      res.on('data', (d) => {
        c += d;
        if (aoEvento) for (const l of String(d).split('\n').filter(Boolean)) { try { aoEvento(JSON.parse(l)); } catch { /* pedaço */ } }
      });
      res.on('end', () => resolve({ status: res.statusCode, bruto: c, json: () => JSON.parse(c) }));
    });
    req.on('error', reject);
    req.end(dados);
  });
}

test('site: /api/segredo com "valores" confere tudo antes de guardar (400 por chave, nada guardado); depois guarda e devolve o resultado de cada uma', async (t) => {
  const site = require('../src/site/servidor');
  const token = 'v'.repeat(32);
  const resultados = [];
  const logs = [];
  const conversar = async (texto, o) => {
    resultados.push(await ST.execute('pedir_segredo', { motivo: 'o site', chaves: [{ nome: 'SITE_MONGODB_URI' }, { nome: 'SITE_STRIPE_SECRET_KEY' }, { nome: 'SITE_SENDGRID_API_KEY' }] }));
    return { texto: 'ok', historico: [...o.historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: 'ok' }] }] };
  };
  const s = site.criarServidorSite({ token, conversar, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, filtroPalavroesLigado: () => false, log: (l) => logs.push(l) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  let ev = null;
  const conversa = pedir(porta, '/api/conversa', { texto: 'configura o site' }, token, (e) => { if (e.tipo === 'segredo-pedido') ev = e; });
  const fim = Date.now() + 10000;
  while (!ev && Date.now() < fim) await new Promise((r) => setTimeout(r, 20));
  assert.ok(ev, 'o cartão chegou');
  assert.deepEqual(ev.chaves.map((c) => c.nome), ['SITE_MONGODB_URI', 'SITE_STRIPE_SECRET_KEY', 'SITE_SENDGRID_API_KEY']);
  assert.equal(ev.nome, 'SITE_MONGODB_URI', 'a página antiga ainda entende');
  assert.deepEqual(JSON.parse((await pedir(porta, '/api/historico', {}, token)).bruto).pedidosDeSegredo[0].chaves.length, 3);
  // o <db_password> numa e uma chave boa na outra: 400, o motivo da que está errada, NADA guardado
  const atlas = URI.replace(encodeURIComponent(SENHA_DB), '<db_password>');
  let r = await pedir(porta, '/api/segredo', { id: ev.id, valores: { SITE_MONGODB_URI: atlas, SITE_STRIPE_SECRET_KEY: STRIPE } }, token);
  assert.equal(r.status, 400);
  assert.match(r.json().erros.SITE_MONGODB_URI, /troque <db_password>/);
  assert.equal(r.json().erros.SITE_STRIPE_SECRET_KEY, undefined);
  assert.equal(C.padrao().nomesSeAberto().includes('SITE_STRIPE_SECRET_KEY'), false, 'nada foi guardado');
  assert.equal((await pedir(porta, '/api/segredo', { id: ev.id, valores: { OUTRA_KEY: STRIPE } }, token)).status, 400, 'uma chave que não foi pedida');
  assert.equal((await pedir(porta, '/api/segredo', { id: ev.id, valores: ['x'] }, token)).status, 400);
  // agora certo: duas dadas, uma vazia
  r = await pedir(porta, '/api/segredo', { id: ev.id, valores: { SITE_MONGODB_URI: URI, SITE_STRIPE_SECRET_KEY: STRIPE, SITE_SENDGRID_API_KEY: '' } }, token);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json().guardadas.map((g) => [g.nome, g.rotulo]), [['SITE_MONGODB_URI', 'MongoDB'], ['SITE_STRIPE_SECRET_KEY', 'Stripe']]);
  assert.deepEqual(r.json().naoDeu, ['SITE_SENDGRID_API_KEY']);
  assert.ok(!r.bruto.includes(SENHA_DB) && !r.bruto.includes(STRIPE), 'a resposta não traz valor');
  const final = await conversa;
  assert.match(resultados[0], /Guardadas no cofre: SITE_MONGODB_URI \(MongoDB · cluster0\.ab1cd\.mongodb\.net\), SITE_STRIPE_SECRET_KEY \(Stripe\)/);
  assert.match(resultados[0], /A pessoa não deu agora: SITE_SENDGRID_API_KEY/);
  assert.deepEqual(C.padrao().usar(['SITE_MONGODB_URI', 'SITE_STRIPE_SECRET_KEY']), { SITE_MONGODB_URI: URI, SITE_STRIPE_SECRET_KEY: STRIPE });
  const tudo = final.bruto + logs.join('\n') + (await pedir(porta, '/api/historico', {}, token)).bruto;
  assert.ok(!tudo.includes(SENHA_DB) && !tudo.includes(encodeURIComponent(SENHA_DB)) && !tudo.includes(STRIPE), 'nenhum valor nos eventos, no log ou no histórico');
  assert.match(logs.join('\n'), /a IA pediu 3 chaves \(SITE_MONGODB_URI, SITE_STRIPE_SECRET_KEY, SITE_SENDGRID_API_KEY\)/);
  // "Parar" com o pedido aberto: nenhuma guardada, todas "não deu"
  let ev2 = null;
  const conversa2 = pedir(porta, '/api/conversa', { texto: 'de novo' }, token, (e) => { if (e.tipo === 'segredo-pedido') ev2 = e; });
  const fim2 = Date.now() + 10000;
  while (!ev2 && Date.now() < fim2) await new Promise((rr) => setTimeout(rr, 20));
  assert.ok(ev2);
  assert.deepEqual(ev2.chaves.map((c) => c.nome), ['SITE_SENDGRID_API_KEY'], 'o que já está no cofre não é pedido de novo');
  await pedir(porta, '/api/parar', {}, token);
  await conversa2;
  assert.match(resultados[1], /A pessoa não deu agora: SITE_SENDGRID_API_KEY/);
  assert.equal((await pedir(porta, '/api/segredo', { id: ev2.id, valores: { SITE_SENDGRID_API_KEY: STRIPE } }, token)).status, 404);
});

test('o limite de chaves por cartão é o mesmo no servidor e na ferramenta', () => {
  const fonte = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'servidor.js'), 'utf8');
  assert.match(fonte, new RegExp(`const MAX_CHAVES_POR_PEDIDO = ${ST.MAX_POR_PEDIDO};`));
});

// ---------------------------------------------------------------------------------------------------------------------
// Depois de gravar código
// ---------------------------------------------------------------------------------------------------------------------
test('depois de gravar código, a IA fica sabendo das chaves que faltam (uma vez por nome); nunca numa rotina, para um convidado ou sem gravar', async (t) => {
  const tools = require('../src/tools');
  tools.esquecerChavesAvisadas();
  const ok = 'Arquivo salvo: src/pagar.js (arquivo novo, 3 linhas)';
  let r = tools.notaDeChaves('write_file', { path: 'src/pagar.js', content: 'const k = process.env.NOTA_STRIPE_SECRET_KEY;\nconst p = process.env.PORT;\nconst j = process.env.JA_GUARDADA_KEY;' }, ok);
  assert.match(r, /\[chaves\] Este código lê NOTA_STRIPE_SECRET_KEY, que não está no cofre de segredos\. Antes de rodar ou entregar, peça com pedir_segredo/);
  assert.ok(!/PORT|JA_GUARDADA_KEY/.test(r.split('\n').slice(1).join('\n')), 'nem a porta, nem a que já está no cofre');
  assert.equal(tools.notaDeChaves('write_file', { path: 'src/outro.js', content: 'process.env.NOTA_STRIPE_SECRET_KEY' }, ok), ok, 'cada nome uma vez');
  // edit_files: o texto NOVO de cada edição; o vazamento também
  r = tools.notaDeChaves('edit_files', { edits: [
    { path: 'src/a.js', old_text: 'x', new_text: 'process.env.NOTA_OPENAI_API_KEY' },
    { path: 'web/b.ts', old_text: 'y', new_text: 'import.meta.env.VITE_NOTA_OPENAI_API_KEY' },
  ] }, 'Editado: src/a.js (backup)\nEditado: web/b.ts (backup)');
  assert.match(r, /Este código lê NOTA_OPENAI_API_KEY/);
  assert.match(r, /Atenção: VITE_NOTA_OPENAI_API_KEY vai para o navegador de quem abre o site/);
  // sem gravar, na rotina, para o convidado, num arquivo que não é código: nada
  assert.equal(tools.notaDeChaves('write_file', { path: 'src/c.js', content: 'process.env.NOTA_C_API_KEY' }, 'Erro: nada foi gravado.'), 'Erro: nada foi gravado.');
  assert.equal(tools.notaDeChaves('write_file', { path: 'LEIAME.md', content: 'process.env.NOTA_D_API_KEY' }, 'Arquivo salvo: LEIAME.md (arquivo novo, 1 linha)'), 'Arquivo salvo: LEIAME.md (arquivo novo, 1 linha)');
  const desfazer = prompt.suspenderPerguntas();
  try { assert.equal(tools.notaDeChaves('write_file', { path: 'src/e.js', content: 'process.env.NOTA_E_API_KEY' }, ok), ok); } finally { desfazer(); }
  const papel = security.getSessionRole;
  security.getSessionRole = () => 'guest';
  try { assert.equal(tools.notaDeChaves('write_file', { path: 'src/f.js', content: 'process.env.NOTA_F_API_KEY' }, ok), ok); } finally { security.getSessionRole = papel; }
  // pela ferramenta de verdade, num projeto
  const raiz = projeto({});
  const cwd = process.cwd();
  process.chdir(raiz);
  t.after(() => process.chdir(cwd));
  r = await tools.execute('write_file', { path: 'src/db.js', content: 'module.exports = process.env.NOTA_DATABASE_URL;\n' });
  assert.match(r, /^Arquivo salvo: src\/db\.js/);
  assert.match(r, /\[chaves\] Este código lê NOTA_DATABASE_URL/);
});
