'use strict';
// src/chavesDoProjeto.js (v0.77.0) — as chaves que o projeto da pessoa usa, para a IA pedir TODAS de uma vez
// (pedir_segredo com "todas": true) e saber quais chaves o código que ela acabou de escrever precisa. Só NOMES:
//   - dos arquivos de exemplo (.env.example, .env.sample, .env.template, .env.dist...);
//   - do código que lê o ambiente: process.env.X, import.meta.env.X, os.environ['X'], os.getenv('X'), ENV['X'],
//     getenv('X'), env('X'), os.Getenv("X"), env::var("X"), System.getenv("X"), Deno.env.get('X'), Bun.env.X...;
//   - do docker compose (${X});
//   - de um .env de verdade, só os NOMES que têm valor (o valor nunca sai daqui).
// Fica de fora: node_modules, .git, dist, build e parecidos; pastas com ponto; links; o que é protegido ou secreto do
// gemini-code; arquivos grandes. O que é segredo vem do nome (KEY, TOKEN, SECRET, PASSWORD... ou o endereço de um
// banco). As públicas (VITE_, NEXT_PUBLIC_, REACT_APP_...) vão para o navegador de quem abre o site: nunca podem ter
// um segredo, e uma delas com nome de segredo é um vazamento.
const fs = require('fs');
const path = require('path');

const NOME_OK = /^[A-Z][A-Z0-9_]{1,63}$/;
const MAX_ARQUIVOS = 5000;
const MAX_BYTES_ARQUIVO = 512 * 1024;
const MAX_BYTES_TOTAL = 40 * 1024 * 1024;
const MAX_PROFUNDIDADE = 14;
const PRAZO_MS = 6000;
const MAX_ONDE = 3;
const MAX_CHAVES = 80;

// pastas que não são o código da pessoa (dependências, saídas de build, caches) ou que são do próprio gemini-code
const PASTAS_FORA = new Set([
  'node_modules', 'bower_components', 'jspm_packages', 'vendor', 'dist', 'build', 'out', 'target', 'coverage',
  '__pycache__', 'site-packages', 'Pods', 'DerivedData', 'prints', 'midia-recebida', 'musicas', 'designs',
]);
const EXTENSOES_DE_CODIGO = new Set([
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.vue', '.svelte', '.astro', '.py', '.rb', '.php',
  '.go', '.rs', '.java', '.kt', '.kts', '.cs', '.dart', '.swift', '.ex', '.exs', '.scala',
]);
const COMPOSE = /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/i;
// .env, .env.local, .env.production, env.example, example.env...: o que tem "example", "sample"... é exemplo
const ARQUIVO_ENV = /^(?:\.env(?:\..+)?|[\w-]+\.env|env\.[\w-]+)$/i;
const ENV_DE_EXEMPLO = /(?:example|sample|template|dist|defaults|tpl|modelo|exemplo)/i;

// --------------------------------------------------------------------------------------------------------------------
// O que é segredo, pelo nome
// --------------------------------------------------------------------------------------------------------------------
// a palavra de segredo no fim do nome (ou seguida de UM pedaço curto: API_KEY_V2, SECRET_KEY_BASE); os pedaços que só
// descrevem a chave (TOKEN_TTL, KEY_PREFIX, SALT_ROUNDS, PRIVATE_KEY_PATH) não são o segredo
const PALAVRA_DE_SEGREDO = /(?:^|_)(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|PASS|PWD|SENHA|CHAVE|CREDENTIALS?|SALT|PEPPER|AUTH)(?:_([A-Z0-9]{1,8}))?$/;
const DESCREVE_A_CHAVE = /^(?:TTL|EXPIRES?|EXPIRY|EXPIRATION|LIFETIME|LENGTH|LEN|SIZE|HEADER|NAME|TYPE|PREFIX|ALGORITHM|ALG|ISSUER|AUDIENCE|URL|URI|PATH|FILE|DIR|ENABLED|DISABLED|MODE|COOKIE|ROUNDS|COUNT|LIMIT|TIMEOUT|RETRIES|VERSION|REQUIRED|OPTIONAL|MIN|MAX|FIELD|PARAM|LOCATION|FORMAT|ENCODING|STRATEGY)$/;
// o endereço de um banco (ou de um serviço) leva a senha dentro: mongodb+srv://usuario:senha@...
const ENDERECO_COM_SENHA = /(?:^|_)(?:DATABASE|DB|MONGO(?:DB)?|POSTGRES(?:QL)?|PG|PSQL|MYSQL|MARIADB|REDIS|AMQP|RABBIT(?:MQ)?|ELASTIC(?:SEARCH)?|KAFKA|NEO4J|COUCH(?:DB)?|CLOUDINARY|SMTP|MAIL|CONNECTION)(?:_[A-Z0-9]+)*_(?:URL|URI|DSN|STRING)$|(?:^|_)CONNECTION_?STRING$/;
// as que são públicas por natureza (a publicável do Stripe, a do reCAPTCHA no site, a anon do Supabase)
const PUBLICA_POR_NATUREZA = /(?:PUBLISHABLE|PUBLIC_KEY|SITE_KEY|ANON_KEY|CLIENT_KEY)/;
// um caminho para o arquivo da chave, não a chave
const SO_O_CAMINHO = /^GOOGLE_APPLICATION_CREDENTIALS$/;
// os prefixos que o build põe dentro do JavaScript que vai para o navegador
const PREFIXO_PUBLICO = /^(?:NEXT_PUBLIC_|VITE_|REACT_APP_|EXPO_PUBLIC_|NUXT_PUBLIC_|PUBLIC_|GATSBY_|VUE_APP_)/;
// com um prefixo público, isto é vazamento: o segredo vai para quem abrir o site
const SEGREDO_DE_VERDADE = /(?:SECRET|PASSWORD|PASSWD|PRIVATE|SERVICE_ROLE|ADMIN|OPENAI|ANTHROPIC|GEMINI|DATABASE|MONGO|POSTGRES|MYSQL|REDIS|SENDGRID|TWILIO|AWS_)/;

/** O nome diz que o valor é um segredo (MONGODB_URI, STRIPE_SECRET_KEY, JWT_SECRET, DB_PASSWORD)? */
function ehNomeDeSegredo(nome) {
  const n = String(nome || '');
  if (!NOME_OK.test(n) || SO_O_CAMINHO.test(n)) return false;
  if (ENDERECO_COM_SENHA.test(n)) return true;
  const m = PALAVRA_DE_SEGREDO.exec(n);
  if (!m) return false;
  if (m[1] && DESCREVE_A_CHAVE.test(m[1])) return false;
  return true;
}

/** Vai para o navegador de quem abre o site (VITE_X, NEXT_PUBLIC_X...) ou é pública por natureza (pk_ do Stripe)? */
const ehPublica = (nome) => PREFIXO_PUBLICO.test(String(nome || '')) || PUBLICA_POR_NATUREZA.test(String(nome || ''));

/** Um nome público com cara de segredo de verdade: VITE_OPENAI_API_KEY, NEXT_PUBLIC_STRIPE_SECRET_KEY. */
const vazaNoNavegador = (nome) => PREFIXO_PUBLICO.test(String(nome || '')) && SEGREDO_DE_VERDADE.test(String(nome || ''));

// --------------------------------------------------------------------------------------------------------------------
// Os nomes num texto
// --------------------------------------------------------------------------------------------------------------------
const N = '([A-Z][A-Z0-9_]{1,63})';
const Q = '[\'"`]';
const PADROES_DE_CODIGO = [
  new RegExp(`\\bprocess\\.env\\??\\.${N}\\b`, 'g'),
  new RegExp(`\\bprocess\\.env\\[\\s*${Q}${N}${Q}\\s*\\]`, 'g'),
  new RegExp(`\\bimport\\.meta\\.env\\??\\.${N}\\b`, 'g'),
  new RegExp(`\\bBun\\.env\\.${N}\\b`, 'g'),
  new RegExp(`\\bDeno\\.env\\.get\\(\\s*${Q}${N}${Q}`, 'g'),
  new RegExp(`\\benviron(?:\\.get)?\\s*[[(]\\s*['"]${N}['"]`, 'g'), // os.environ['X'], os.environ.get('X')
  new RegExp(`\\b(?:os\\.)?getenv\\(\\s*['"]${N}['"]`, 'g'), // Python, PHP, C
  new RegExp(`\\bos\\.(?:Getenv|LookupEnv)\\(\\s*"${N}"`, 'g'), // Go
  new RegExp(`\\bENV(?:\\.fetch)?\\s*[[(]\\s*['"]${N}['"]`, 'g'), // Ruby
  new RegExp(`\\$_ENV\\[\\s*['"]${N}['"]`, 'g'), // PHP
  new RegExp(`\\benv\\(\\s*['"]${N}['"]`, 'g'), // Laravel, django-environ
  new RegExp(`\\bconfig\\(\\s*['"]${N}['"]`, 'g'), // python-decouple
  new RegExp(`\\benv::var(?:_os)?\\(\\s*"${N}"`, 'g'), // Rust
  new RegExp(`\\benv!\\(\\s*"${N}"`, 'g'), // Rust (na compilação)
  new RegExp(`\\bSystem\\.getenv\\(\\s*"${N}"`, 'g'), // Java, Kotlin
  new RegExp(`\\bEnvironment\\.GetEnvironmentVariable\\(\\s*"${N}"`, 'g'), // C#
  new RegExp(`\\bPlatform\\.environment\\[\\s*['"]${N}['"]`, 'g'), // Dart
  new RegExp(`\\bSystem\\.(?:get_env|fetch_env!?)\\(\\s*"${N}"`, 'g'), // Elixir
];
// const { MONGODB_URI, PORT = 3000, JWT_SECRET: segredo } = process.env
const DESESTRUTURACAO = /\{([^{}]{1,600})\}\s*=\s*(?:process\.env|import\.meta\.env|Bun\.env)\b/g;
// docker compose: ${X}, ${X:-padrão}, ${X?erro}
const VARIAVEL_DO_COMPOSE = /\$\{([A-Z][A-Z0-9_]{1,63})(?:(?::?[-?+])[^}]{0,200})?\}/g;

function linhaDe(texto, indice, inicios) {
  // busca binária no começo de cada linha
  let a = 0;
  let b = inicios.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (inicios[m] <= indice) a = m; else b = m - 1;
  }
  return a + 1;
}

/** Os nomes que um código lê do ambiente: [{ nome, linha }] (na ordem em que aparecem). */
function nomesNoCodigo(texto, { compose = false } = {}) {
  const t = String(texto == null ? '' : texto);
  const inicios = [0];
  for (let i = t.indexOf('\n'); i >= 0; i = t.indexOf('\n', i + 1)) inicios.push(i + 1);
  const achados = [];
  const juntar = (nome, indice) => { if (NOME_OK.test(nome)) achados.push({ nome, linha: linhaDe(t, indice, inicios) }); };
  for (const re of compose ? [VARIAVEL_DO_COMPOSE] : PADROES_DE_CODIGO) {
    re.lastIndex = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) juntar(m[1], m.index);
  }
  if (!compose) {
    DESESTRUTURACAO.lastIndex = 0;
    for (let m = DESESTRUTURACAO.exec(t); m; m = DESESTRUTURACAO.exec(t)) {
      for (const parte of m[1].split(',')) {
        const nome = parte.replace(/^\s*\.\.\./, '').split(/[:=]/)[0].trim();
        if (!parte.trim().startsWith('...')) juntar(nome, m.index);
      }
    }
  }
  return achados.sort((x, y) => x.linha - y.linha);
}

/**
 * Os nomes de um arquivo .env (NOME=valor): [{ nome, comValor }]. Só diz SE há um valor (não vazio e que não é um
 * exemplo como "COLE_AQUI"): o valor nunca sai daqui.
 */
function nomesNoEnv(texto) {
  const Nucleo = require('./site/publico/segredos-nucleo');
  const vistos = new Map();
  for (const bruta of String(texto == null ? '' : texto).replace(/^\ufeff/, '').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(bruta);
    if (!m || !NOME_OK.test(m[1])) continue;
    let v = m[2].trim();
    if (/^["'`]/.test(v)) v = v.slice(1, v.lastIndexOf(v[0]) > 0 ? v.lastIndexOf(v[0]) : undefined);
    else v = v.replace(/\s+#.*$/, '');
    const comValor = v.trim().length > 0 && !Nucleo.ehMarcador(v);
    vistos.set(m[1], { nome: m[1], comValor: comValor || Boolean(vistos.get(m[1]) && vistos.get(m[1]).comValor) });
  }
  return [...vistos.values()];
}

// --------------------------------------------------------------------------------------------------------------------
// A varredura do projeto
// --------------------------------------------------------------------------------------------------------------------
function lerPequeno(arquivo, maxBytes) {
  let fd;
  try {
    fd = fs.openSync(arquivo, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > maxBytes) return null;
    const buf = Buffer.alloc(st.size);
    let lido = 0;
    while (lido < st.size) {
      const n = fs.readSync(fd, buf, lido, st.size - lido, lido);
      if (n <= 0) break;
      lido += n;
    }
    const b = buf.subarray(0, lido);
    if (b.subarray(0, 8000).includes(0)) return null; // binário
    return { texto: b.toString('utf8'), stat: st };
  } catch { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* já fechado */ } }
}

/**
 * As chaves que o projeto usa. @returns {{
 *   chaves: Array<{ nome, onde: string[], publica: boolean, vaza: boolean, noEnv: string }>,
 *   envs: Array<{ arquivo, nomes: string[] }>, lidos: number, cortado: boolean }}
 * `chaves` tem só os nomes com cara de segredo (e os públicos com cara de segredo, marcados); `noEnv` é o primeiro .env
 * de verdade em que a chave tem valor; `envs`, os .env de verdade e os nomes com valor de cada um.
 */
function chavesDoProjeto(raiz = process.cwd(), opcoes = {}) {
  const o = {
    maxArquivos: MAX_ARQUIVOS, maxBytesArquivo: MAX_BYTES_ARQUIVO, maxBytesTotal: MAX_BYTES_TOTAL,
    maxProfundidade: MAX_PROFUNDIDADE, prazoMs: PRAZO_MS, ...opcoes,
  };
  const { isProtected, verificadorDeSegredos } = require('./tools/protectedPaths');
  // v0.84.0: sem a regra pelo nome (.env, chave privada): aqui só os segredos do próprio gemini-code ficam de fora
  const ehSegredoDoGemini = verificadorDeSegredos({ porNome: false });
  const base = (() => { try { return fs.realpathSync(raiz); } catch { return path.resolve(raiz); } })();
  const fim = Date.now() + o.prazoMs;
  const porNome = new Map();
  const envs = [];
  let lidos = 0;
  let bytes = 0;
  let cortado = false;

  const anotar = (nome, onde, { noEnv = '' } = {}) => {
    if (!ehNomeDeSegredo(nome)) return;
    let c = porNome.get(nome);
    if (!c) { c = { nome, onde: [], publica: ehPublica(nome), vaza: vazaNoNavegador(nome), noEnv: '' }; porNome.set(nome, c); }
    if (onde && c.onde.length < MAX_ONDE && !c.onde.includes(onde)) c.onde.push(onde);
    if (noEnv && !c.noEnv) c.noEnv = noEnv;
  };

  const pilha = [{ dir: base, nivel: 0 }];
  while (pilha.length) {
    const { dir, nivel } = pilha.pop();
    let entradas;
    try { entradas = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    entradas.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const subpastas = [];
    for (const e of entradas) {
      if (lidos >= o.maxArquivos || bytes >= o.maxBytesTotal || Date.now() > fim) { cortado = true; break; }
      if (e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || PASTAS_FORA.has(e.name) || nivel + 1 > o.maxProfundidade) continue;
        if (fs.existsSync(path.join(p, 'pyvenv.cfg'))) continue; // um ambiente virtual do Python (venv, env...)
        subpastas.push({ dir: p, nivel: nivel + 1 });
        continue;
      }
      if (!e.isFile()) continue;
      const ext = path.extname(e.name).toLowerCase();
      const ehEnv = ARQUIVO_ENV.test(e.name);
      const ehCompose = COMPOSE.test(e.name);
      if (!ehEnv && !ehCompose && !EXTENSOES_DE_CODIGO.has(ext)) continue;
      if (/\.min\.[cm]?js$/i.test(e.name)) continue;
      if (isProtected(p) || ehSegredoDoGemini(p)) continue;
      const lido = lerPequeno(p, o.maxBytesArquivo);
      if (!lido || ehSegredoDoGemini(p, lido.stat)) continue;
      lidos++;
      bytes += lido.stat.size;
      const rel = path.relative(base, p).split(path.sep).join('/');
      if (ehEnv) {
        const nomes = nomesNoEnv(lido.texto);
        if (ENV_DE_EXEMPLO.test(e.name)) { for (const n of nomes) anotar(n.nome, rel); continue; }
        const comValor = nomes.filter((n) => n.comValor && ehNomeDeSegredo(n.nome)).map((n) => n.nome);
        if (comValor.length) envs.push({ arquivo: rel, nomes: comValor });
        for (const n of nomes) anotar(n.nome, rel, { noEnv: n.comValor ? rel : '' });
        continue;
      }
      for (const a of nomesNoCodigo(lido.texto, { compose: ehCompose })) anotar(a.nome, `${rel}:${a.linha}`);
    }
    // a ordem da pilha: as pastas em ordem alfabética, a de cima primeiro
    for (let i = subpastas.length - 1; i >= 0; i--) pilha.push(subpastas[i]);
    if (cortado) break;
  }
  const chaves = [...porNome.values()].sort((a, b) => (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0));
  if (chaves.length > MAX_CHAVES) cortado = true;
  return { chaves: chaves.slice(0, MAX_CHAVES), envs, lidos, cortado };
}

/** As chaves com cara de segredo que um texto (um arquivo que a IA acabou de escrever) lê do ambiente. */
function segredosQueOCodigoLe(texto, arquivo = '') {
  const nome = path.basename(String(arquivo || ''));
  const compose = COMPOSE.test(nome);
  const ehEnv = ARQUIVO_ENV.test(nome);
  if (ehEnv) return [];
  if (!compose && arquivo && !EXTENSOES_DE_CODIGO.has(path.extname(nome).toLowerCase())) return [];
  const vistos = new Set();
  const lista = [];
  for (const a of nomesNoCodigo(texto, { compose })) {
    if (vistos.has(a.nome) || !ehNomeDeSegredo(a.nome)) continue;
    vistos.add(a.nome);
    lista.push({ nome: a.nome, publica: ehPublica(a.nome), vaza: vazaNoNavegador(a.nome) });
  }
  return lista;
}

module.exports = {
  PASTAS_FORA, ehNomeDeSegredo, ehPublica, vazaNoNavegador, nomesNoCodigo, nomesNoEnv, chavesDoProjeto,
  segredosQueOCodigoLe, lerPequeno,
};
