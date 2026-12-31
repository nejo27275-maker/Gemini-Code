/* segredos-nucleo.js (v0.75.0) — as chaves dos projetos da pessoa (a do MongoDB, as de APIs, as senhas de banco):
 * reconhecer, achar num texto e esconder. O mesmo arquivo roda no Node (o cofre, o run_shell, o chat do terminal e o
 * site) e no navegador (o chat do site e a versão web). Nada aqui guarda nem manda um valor: só reconhece e troca por
 * um nome.
 *   - tipoDoValor: o que é um valor guardado (MongoDB, PostgreSQL, Stripe, GitHub...) e os endereços de um URI;
 *   - acharSegredos: as chaves coladas num texto (um URI com senha, um token com prefixo conhecido, "NOME=valor");
 *   - criarMascara: troca cada valor (e as formas dele: codificado, a senha do URI) por «segredo NOME»;
 *   - criarMascaradorDeFluxo: o mesmo para um texto que chega aos pedaços (a saída de um servidor de dev). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiSegredos = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // o nome de um segredo é o da variável de ambiente que o programa lê (process.env.MONGODB_URI)
  const NOME_OK = /^[A-Z][A-Z0-9_]{1,63}$/;
  const MAX_NOME = 64;
  const MAX_VALOR = 16 * 1024;
  // um valor menor que isto não é procurado nas saídas: trocaria pedaços comuns de texto
  const MIN_MASCARA = 6;
  const MAX_ACHADOS = 20;
  const HOST_OK = /^(?=.{1,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

  // nomes que mudam como os programas rodam (o caminho, o Node, o Python, o git, o proxy): um "segredo" com esse nome
  // mudaria o comando inteiro, não só entregaria uma chave
  const NOME_DO_SISTEMA = /^(?:PATH|HOME|SHELL|USER|LOGNAME|PWD|OLDPWD|TERM|LANG|LC_[A-Z_]+|TZ|TMPDIR|TMP|TEMP|IFS|PS[1-4]|ENV|BASH_ENV|CDPATH|PROMPT_COMMAND|NODE_OPTIONS|NODE_PATH|NODE_EXTRA_CA_CERTS|NODE_TLS_REJECT_UNAUTHORIZED|LD_[A-Z0-9_]+|DYLD_[A-Z0-9_]+|PYTHON[A-Z0-9_]*|PERL5?LIB|PERL5OPT|RUBYOPT|RUBYLIB|GIT_[A-Z0-9_]+|SSL_CERT_FILE|SSL_CERT_DIR|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|NPM_CONFIG_[A-Z0-9_]+|GEMINI_CODE_[A-Z0-9_]+|GEMINI_API_KEY|PREFIX|ANDROID_[A-Z0-9_]+|TERMUX_[A-Z0-9_]+)$/;

  const TIPOS = {
    mongodb: { rotulo: 'MongoDB', nome: 'MONGODB_URI' },
    postgres: { rotulo: 'PostgreSQL', nome: 'DATABASE_URL' },
    mysql: { rotulo: 'MySQL', nome: 'DATABASE_URL' },
    redis: { rotulo: 'Redis', nome: 'REDIS_URL' },
    amqp: { rotulo: 'RabbitMQ', nome: 'AMQP_URL' },
    uri: { rotulo: 'endereço com senha', nome: 'URL_COM_SENHA' },
    stripe: { rotulo: 'Stripe', nome: 'STRIPE_SECRET_KEY' },
    anthropic: { rotulo: 'Anthropic', nome: 'ANTHROPIC_API_KEY' },
    openrouter: { rotulo: 'OpenRouter', nome: 'OPENROUTER_API_KEY' },
    openai: { rotulo: 'OpenAI', nome: 'OPENAI_API_KEY' },
    groq: { rotulo: 'Groq', nome: 'GROQ_API_KEY' },
    xai: { rotulo: 'xAI (Grok)', nome: 'XAI_API_KEY' },
    perplexity: { rotulo: 'Perplexity', nome: 'PERPLEXITY_API_KEY' },
    nvidia: { rotulo: 'NVIDIA', nome: 'NVIDIA_API_KEY' },
    huggingface: { rotulo: 'Hugging Face', nome: 'HF_TOKEN' },
    cerebras: { rotulo: 'Cerebras', nome: 'CEREBRAS_API_KEY' },
    vercel: { rotulo: 'Vercel AI Gateway', nome: 'AI_GATEWAY_API_KEY' },
    github: { rotulo: 'GitHub', nome: 'GITHUB_TOKEN' },
    gitlab: { rotulo: 'GitLab', nome: 'GITLAB_TOKEN' },
    google: { rotulo: 'Google (chave de API)', nome: 'GOOGLE_API_KEY' },
    aws: { rotulo: 'AWS', nome: 'AWS_ACCESS_KEY_ID' },
    slack: { rotulo: 'Slack', nome: 'SLACK_TOKEN' },
    sendgrid: { rotulo: 'SendGrid', nome: 'SENDGRID_API_KEY' },
    telegram: { rotulo: 'Telegram (bot)', nome: 'TELEGRAM_BOT_TOKEN' },
    jwt: { rotulo: 'token JWT', nome: 'JWT_TOKEN' },
    privada: { rotulo: 'chave privada', nome: 'CHAVE_PRIVADA' },
    generico: { rotulo: 'chave', nome: 'SEGREDO' },
  };
  // v0.92.0: só as chaves da própria tabela. Um esquema "constructor://" ou um tipo "toString" achava o que o objeto herda
  // (uma função), e acharSegredos quebrava com a mensagem inteira do chat (site, terminal e versão web).
  function daTabela(tabela, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(tabela, k); }
  // v0.92.0: só texto ou número viram texto; um objeto, uma lista ou um booleano vira '' (String() de um objeto que uma
  // rota recebeu quebrava com o erro interno do V8). As saídas de comandos (Buffer) não passam por aqui.
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
  const rotuloDe = (tipo) => (daTabela(TIPOS, tipo) ? TIPOS[tipo] : TIPOS.generico).rotulo;

  const ESQUEMAS = {
    mongodb: 'mongodb', 'mongodb+srv': 'mongodb', postgres: 'postgres', postgresql: 'postgres', mysql: 'mysql', mariadb: 'mysql',
    redis: 'redis', rediss: 'redis', amqp: 'amqp', amqps: 'amqp',
  };

  // o texto que o próprio app mostra no lugar de um valor ("<db_password>", "COLE_AQUI", "sk-...", "${TOKEN}")
  const MARCADOR = /(?:<[^>]*>|\$\{|\{\{|x{4,}|\*{3,}|•{3,}|\.{3}|…|example|exemplo|your[_ -]|sua[_ -]|seu[_ -]|cole[_ -]?aqui|changeme|change[_ -]me|placeholder|process\.env|os\.environ|«segredo|segredo:)/i;
  const SENHA_DE_ENFEITE = /^(?:pass(?:word)?|senha|secret|segredo|\*+|x+|123456?|changeme|admin|user|usuario|password123)$/i;

  /** O valor é um marcador de exemplo, não uma chave de verdade? */
  const ehMarcador = (valor) => MARCADOR.test(comoTexto(valor));

  /** "host1:27017,host2" -> ['host1', 'host2'], ou null se não for uma lista de endereços. */
  function listaDeHosts(autoridade) {
    if (!autoridade) return null;
    const hosts = [];
    for (const parte of autoridade.split(',')) {
      const h = parte.replace(/^\[([^\]]*)\](?::\d+)?$/, '$1').replace(/:\d{1,5}$/, '').toLowerCase();
      if (!HOST_OK.test(h)) return null;
      if (!hosts.includes(h)) hosts.push(h);
    }
    return hosts;
  }

  /**
   * As partes de um URI ("mongodb+srv://usuario:senha@cluster0.abc.mongodb.net/banco?x=1"). A senha pode ter "@" ou
   * "/" sem codificar (é como muita gente cola): o "@" que separa é o último antes da consulta ("?") que tem endereços
   * de verdade depois dele. Um "@" no caminho (https://site.com/@pessoa) não é senha: o usuário não tem "/".
   */
  function partesDoUri(uri) {
    const m = /^([a-z][a-z0-9+.-]{0,30}):\/\/([^\s]*)$/i.exec(comoTexto(uri).trim());
    if (!m) return null;
    const esquema = m[1].toLowerCase();
    const resto = m[2];
    const fimDaAutoridade = (de) => { const r = resto.slice(de).search(/[/?#]/); return r < 0 ? resto.length : de + r; };
    const consulta = resto.search(/[?#]/);
    let arroba = consulta < 0 ? resto.lastIndexOf('@') : resto.lastIndexOf('@', consulta);
    while (arroba > 0) {
      const usuario = resto.slice(0, arroba).split(':')[0];
      const hosts = listaDeHosts(resto.slice(arroba + 1, fimDaAutoridade(arroba + 1)));
      if (hosts && !/[/?#]/.test(usuario)) {
        const cred = resto.slice(0, arroba);
        const dois = cred.indexOf(':');
        return { esquema, usuario: dois >= 0 ? cred.slice(0, dois) : cred, senha: dois >= 0 ? cred.slice(dois + 1) : '', hosts };
      }
      arroba = resto.lastIndexOf('@', arroba - 1);
    }
    return { esquema, usuario: '', senha: '', hosts: listaDeHosts(resto.slice(0, fimDaAutoridade(0))) || [] };
  }

  /** Os endereços de um valor que é URI (só os nomes, sem a porta), ou []. */
  function hostsDoValor(valor) {
    const p = partesDoUri(valor);
    return p ? p.hosts.slice(0, 20) : [];
  }

  // os valores com prefixo conhecido (a ordem importa: o da Anthropic e o do OpenRouter antes do da OpenAI, que também
  // começa com "sk-"). v0.100.0: OpenRouter (sk-or-), Groq (gsk_) e xAI (xai-); a do DeepSeek é "sk-" e 32 letras e
  // números, igual a uma da OpenAI, e fica como OpenAI. v0.107.0: Perplexity, NVIDIA, Hugging Face, Cerebras e o gateway da
  // Vercel (gemini-erros-nucleo.js CHAVES_DAS_IAS e src/securityScan.js conhecem as mesmas: mude os três juntos).
  const PADROES = [
    { tipo: 'privada', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]{20,20000}?-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----/g },
    { tipo: 'uri', re: /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/"'<>`]{1,200}:[^\s"'<>`]{1,500}@[^\s"'<>`]{1,2000}/gi },
    { tipo: 'stripe', re: /\b(?:[sr]k_(?:live|test)_[0-9A-Za-z]{16,247}|whsec_[0-9A-Za-z]{20,})\b/g },
    { tipo: 'anthropic', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
    { tipo: 'openrouter', re: /\bsk-or-[A-Za-z0-9_-]{20,}/g },
    { tipo: 'openai', re: /\bsk-(?!ant-|or-)(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g },
    { tipo: 'groq', re: /\bgsk_[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/g },
    { tipo: 'xai', re: /\bxai-[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/g },
    { tipo: 'perplexity', re: /\bpplx-[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/g },
    { tipo: 'nvidia', re: /\bnvapi-[A-Za-z0-9_-]{20,}/g },
    { tipo: 'huggingface', re: /\bhf_[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/g },
    { tipo: 'cerebras', re: /\bcsk-[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/g },
    { tipo: 'vercel', re: /\bvck_[A-Za-z0-9]{20,}(?![A-Za-z0-9_-])/g },
    { tipo: 'github', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/g },
    { tipo: 'gitlab', re: /\bglpat-[A-Za-z0-9_-]{20,}/g },
    // v0.82.0: a chave do Google nem sempre tem 39 ("AIza" e 35): uma de outro tamanho passava sem ser achada
    { tipo: 'google', re: /\bAIza[0-9A-Za-z_-]{20,100}(?![0-9A-Za-z_-])/g },
    // v0.84.0: as chaves novas do Google: "AQ." e pelo menos 20 depois (os pontos do meio contam, o ponto final de
    // uma frase não entra)
    { tipo: 'google', re: /\bAQ\.(?=(?:[0-9A-Za-z_-]|\.[0-9A-Za-z_-]){20})[0-9A-Za-z_-]{1,300}(?:\.[0-9A-Za-z_-]{1,300}){0,20}(?![0-9A-Za-z_-])/g },
    { tipo: 'aws', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
    { tipo: 'slack', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g },
    { tipo: 'sendgrid', re: /\bSG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{16,64}/g },
    { tipo: 'telegram', re: /\b\d{6,12}:AA[0-9A-Za-z_-]{30,40}(?![0-9A-Za-z_-])/g },
    { tipo: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  ];

  /** O URI tem uma senha de verdade (não "<db_password>", não "senha")? E de que tipo ele é. */
  function classificarUri(uri) {
    const p = partesDoUri(uri);
    if (!p || !p.usuario || !p.senha || p.senha.length < 3) return null;
    if (ehMarcador(p.senha) || SENHA_DE_ENFEITE.test(p.senha) || ehMarcador(p.usuario)) return null;
    return daTabela(ESQUEMAS, p.esquema) ? ESQUEMAS[p.esquema] : 'uri';
  }

  /**
   * O que é este valor (para o cofre mostrar e sugerir o nome). Um URI de banco é do tipo dele mesmo sem senha
   * ("mongodb+srv://cluster0..."): os endereços entram, para saber onde ele vale.
   */
  function tipoDoValor(valor) {
    const v = comoTexto(valor).trim();
    const p = partesDoUri(v);
    if (p && daTabela(ESQUEMAS, p.esquema)) {
      const tipo = ESQUEMAS[p.esquema];
      return { tipo, rotulo: TIPOS[tipo].rotulo, nome: TIPOS[tipo].nome, hosts: p.hosts.slice(0, 20) };
    }
    if (p && p.senha) return { tipo: 'uri', rotulo: TIPOS.uri.rotulo, nome: TIPOS.uri.nome, hosts: p.hosts.slice(0, 20) };
    for (const { tipo, re } of PADROES) {
      if (tipo === 'uri') continue;
      re.lastIndex = 0;
      const m = re.exec(v);
      if (m && m.index === 0 && m[0].length === v.length) return { tipo, rotulo: TIPOS[tipo].rotulo, nome: TIPOS[tipo].nome, hosts: [] };
    }
    return { tipo: 'generico', rotulo: TIPOS.generico.rotulo, nome: TIPOS.generico.nome, hosts: [] };
  }

  /** Um texto qualquer como nome de variável ("mongo-uri" -> "MONGO_URI"); '' se não sobrar nada. */
  function nomeDeVariavel(texto) {
    let n = comoTexto(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toUpperCase().replace(/[^A-Z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    if (!n) return '';
    if (!/^[A-Z]/.test(n)) n = `S_${n}`;
    n = n.slice(0, MAX_NOME).replace(/_+$/, '');
    return NOME_OK.test(n) ? n : '';
  }

  /** O nome é aceito no cofre? Devolve o motivo da recusa, ou ''. */
  function problemaNoNome(nome) {
    const n = comoTexto(nome);
    if (!NOME_OK.test(n)) return 'use só letras maiúsculas, números e "_", começando com letra (ex.: MONGODB_URI), até 64 caracteres';
    if (n === 'GEMINI_API_KEY') return 'a chave do Gemini do próprio gemini-code vai em "gemini-code config set-key" (ou na página Chaves), não no cofre';
    if (NOME_DO_SISTEMA.test(n)) return `${n} é um nome do sistema (muda como os programas rodam): use outro, como MEU_${n.replace(/^_+/, '')}`;
    return '';
  }

  // v0.77.0: o valor que a pessoa cola quando a IA pede uma chave (pedir_segredo), conferido antes de ir para o cofre.
  // O mesmo código roda no servidor, no terminal e na página (a dica enquanto a pessoa digita, sem mostrar o valor).

  /** O que a pessoa colou, limpo: sem os espaços das pontas, sem "NOME=" (a linha inteira do .env) e sem as aspas. */
  function normalizarValor(nome, valor) {
    let v = comoTexto(valor).replace(/\r?\n$/, '').trim();
    const n = comoTexto(nome);
    if (NOME_OK.test(n)) {
      const m = new RegExp(`^(?:export\\s+)?${n}\\s*=\\s*`).exec(v);
      if (m) v = v.slice(m[0].length).trim();
    }
    if (v.length >= 2 && /^["'`]/.test(v) && v[v.length - 1] === v[0]) v = v.slice(1, -1);
    return v;
  }

  // o endereço que o nome pede (MONGODB_URI quer mongodb://...) e a chave que o nome sugere (STRIPE_* quer sk_...)
  const FAMILIA_DE_ENDERECO = [
    { re: /MONGO/, tipo: 'mongodb' },
    { re: /POSTGRES|(?:^|_)PG(?:_|$)|PSQL/, tipo: 'postgres' },
    { re: /MYSQL|MARIADB/, tipo: 'mysql' },
    { re: /REDIS/, tipo: 'redis' },
    { re: /AMQP|RABBIT/, tipo: 'amqp' },
  ];
  const FAMILIA_DE_CHAVE = [
    { re: /STRIPE/, tipo: 'stripe' }, { re: /ANTHROPIC|CLAUDE/, tipo: 'anthropic' }, { re: /OPENROUTER/, tipo: 'openrouter' },
    { re: /OPENAI/, tipo: 'openai' }, { re: /GROQ/, tipo: 'groq' }, { re: /(?:^|_)XAI(?:_|$)|GROK/, tipo: 'xai' },
    { re: /PERPLEXITY|PPLX/, tipo: 'perplexity' }, { re: /NVIDIA/, tipo: 'nvidia' }, { re: /HUGGING_?FACE|^HF_(?:TOKEN|API|KEY)/, tipo: 'huggingface' },
    { re: /CEREBRAS/, tipo: 'cerebras' }, { re: /AI_GATEWAY/, tipo: 'vercel' },
    { re: /GITHUB|(?:^|_)GH_/, tipo: 'github' }, { re: /GITLAB/, tipo: 'gitlab' }, { re: /TELEGRAM/, tipo: 'telegram' },
    { re: /SENDGRID/, tipo: 'sendgrid' }, { re: /SLACK/, tipo: 'slack' }, { re: /^AWS_ACCESS_KEY_ID$/, tipo: 'aws' },
    { re: /GEMINI|GOOGLE_(?:AI_|MAPS_|CLOUD_)?API_?KEY|FIREBASE_API_KEY/, tipo: 'google' },
  ];
  const EXEMPLO_DE_ENDERECO = {
    mongodb: 'mongodb+srv://usuario:senha@cluster0.xxxxx.mongodb.net/banco',
    postgres: 'postgresql://usuario:senha@servidor:5432/banco',
    mysql: 'mysql://usuario:senha@servidor:3306/banco',
    redis: 'redis://:senha@servidor:6379',
    amqp: 'amqps://usuario:senha@servidor/vhost',
  };

  /** O que o nome pede: { tipo, endereco } (MONGODB_URI -> mongodb, um endereço), ou null quando o nome não diz. */
  function tipoEsperado(nome) {
    const n = comoTexto(nome);
    if (/(?:URL|URI|DSN|CONNECTION_?STRING)$/.test(n)) {
      for (const f of FAMILIA_DE_ENDERECO) if (f.re.test(n)) return { tipo: f.tipo, endereco: true };
      return null;
    }
    for (const f of FAMILIA_DE_CHAVE) if (f.re.test(n)) return { tipo: f.tipo, endereco: false };
    return null;
  }

  const ESQUEMAS_DE_BANCO = new Set(['mongodb', 'postgres', 'mysql', 'redis', 'amqp']);
  const COMPATIVEIS_COM_OPENAI = new Set(['openrouter', 'groq', 'xai', 'perplexity', 'nvidia', 'huggingface', 'cerebras', 'vercel']);
  const MARCADOR_CONHECIDO = /^(?:db_?password|password|passwd|senha|pass|username|user|usuario|db_?user|dbname|db_?name|database|banco|cluster|cluster_?name|host|hostname|port|porta|token|api_?key|key|chave|secret|segredo|valor|value)$/i;
  // o valor inteiro é o texto de exemplo de um tutorial ou de um .env.example
  const EXEMPLO_INTEIRO = /^(?:<[^>]*>|cole[_ -]?aqui|cole[_ -]a[_ -]chave.*|your[_ -][\w -]*|sua[_ -][\w -]*|seu[_ -][\w -]*|change[_ -]?me|placeholder|x{4,}|\*{3,}|•{3,}|\.{3}|…|null|undefined|none)$/i;

  /**
   * O valor (já normalizado) serve para este nome? { erro, aviso, tipo }: `erro` impede guardar (o marcador
   * <db_password> do Atlas, um exemplo, o endereço de outro banco, uma chave privada sem as quebras de linha); `aviso`
   * só avisa (parece a chave de outro serviço). Sem valor: nada.
   */
  function problemaNoValor(nome, valor) {
    const v = comoTexto(valor);
    const r = (erro, aviso, tipo) => ({ erro: erro || '', aviso: aviso || '', tipo: tipo || null });
    if (!v) return r();
    if (v.includes('\u0000')) return r('isso não é uma chave (tem um caractere nulo)');
    if (v.length > MAX_VALOR) return r(`a chave passou de ${MAX_VALOR} caracteres`);
    if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(v) && !/\n/.test(v)) {
      return r('uma chave privada (PEM) tem várias linhas e não cabe neste campo: guarde com "gemini-code segredos guardar NOME --arquivo chave.pem"');
    }
    if (EXEMPLO_INTEIRO.test(v.trim())) return r('isso é um texto de exemplo, não a chave de verdade');
    const lugar = /<([^<>\s]{1,40})>/.exec(v);
    if (lugar) {
      // só repete o marcador quando ele é um dos conhecidos: o resto do que está entre < > pode ser parte da chave
      const marcador = MARCADOR_CONHECIDO.test(lugar[1]) ? `<${lugar[1]}>` : 'o trecho entre < >';
      const p = partesDoUri(v);
      if (p && p.senha && /^<.*>$/.test(p.senha)) {
        return r(`troque ${marcador} pela senha do usuário do banco (no MongoDB Atlas: Database Access; não é a senha da sua conta)`);
      }
      return r(`troque ${marcador} pelo valor de verdade`);
    }
    const t = tipoDoValor(v);
    const esperado = tipoEsperado(nome);
    if (esperado && esperado.endereco && t.tipo !== esperado.tipo) {
      const rotulo = TIPOS[esperado.tipo].rotulo;
      if (ESQUEMAS_DE_BANCO.has(t.tipo)) return r(`isso é um endereço do ${t.rotulo}, e ${nome} espera o do ${rotulo}`, '', t);
      return r(`${nome} precisa da string de conexão inteira do ${rotulo} (como ${EXEMPLO_DE_ENDERECO[esperado.tipo]}), não só a senha ou o endereço`, '', t);
    }
    // v0.100.0: OpenRouter, Groq, xAI (e, v0.107.0, as outras) falam a língua da OpenAI, e muita gente usa o SDK da OpenAI com o endereço deles
    // e a chave em OPENAI_API_KEY: isso só avisa
    let aviso = '';
    if (esperado && !esperado.endereco && esperado.tipo === 'openai' && COMPATIVEIS_COM_OPENAI.has(t.tipo)) {
      aviso = `isso parece uma chave do ${t.rotulo}: se o programa usa o SDK da OpenAI com o endereço do ${t.rotulo}, tudo bem`;
    } else if (esperado && !esperado.endereco && t.tipo !== 'generico' && t.tipo !== esperado.tipo) {
      // dois serviços conhecidos e diferentes (uma sk_ do Stripe onde o nome pede a SG. do SendGrid): colou no campo errado
      return r(`isso parece uma chave do ${t.rotulo}, não do ${TIPOS[esperado.tipo].rotulo}: confira se colou no campo certo`, '', t);
    }
    const p = partesDoUri(v);
    if (p && p.senha && SENHA_DE_ENFEITE.test(p.senha)) aviso = `a senha no endereço parece de exemplo (${p.senha}): se for a de verdade, tudo bem`;
    return r('', aviso, t);
  }

  /** Um nome que ainda não está em `usados` (o próprio, ou com _2, _3...). */
  function nomeLivre(base, usados) {
    const u = usados instanceof Set ? usados : new Set(usados || []);
    const b = NOME_OK.test(base) && !problemaNoNome(base) ? base : 'SEGREDO';
    if (!u.has(b)) return b;
    for (let i = 2; i < 1000; i++) {
      const fim = `_${i}`;
      const n = `${b.slice(0, MAX_NOME - fim.length)}${fim}`;
      if (!u.has(n)) return n;
    }
    return `${b.slice(0, MAX_NOME - 9)}_${Date.now().toString(36).slice(-8).toUpperCase()}`;
  }

  // "NOME=valor" (.env, YAML, JSON, código): o nome já diz que o valor é segredo
  const ATRIBUICAO = /(^|[\s;,{(])(?:export\s+)?["']?([A-Za-z][A-Za-z0-9_.-]{1,63})["']?\s*[=:]\s*(?:"([^"\r\n]{8,4000})"|'([^'\r\n]{8,4000})'|([^\s"'`,;{}()<>[\]]{8,4000}))/g;
  const NOME_DE_SEGREDO = /(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASS|PWD|SENHA|CHAVE|CREDENTIALS?|AUTH|DSN|CONNECTION_?STRING|URI|URL)$/i;
  const NOME_DE_ENDERECO = /(?:DSN|CONNECTION_?STRING|URI|URL)$/i;
  const IDENTIFICADOR = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/; // req.body.senha, config.chave: código, não valor
  const PALAVRA_DE_CODIGO = /^(?:true|false|null|undefined|none|string|number|boolean|required|optional)$/i;

  function valorDeAtribuicaoOk(valor) {
    const v = String(valor);
    if (v.length < 8 || ehMarcador(v) || IDENTIFICADOR.test(v) || PALAVRA_DE_CODIGO.test(v) || /^[$@#&]/.test(v)) return false;
    if (/^(?:https?:)?\/\//i.test(v) && !/\/\/[^/\s]*:[^/\s]*@/.test(v)) return false; // um endereço sem senha não é segredo
    if (/^(.)\1+$/.test(v)) return false;
    return /\d/.test(v) || /[^A-Za-z0-9]/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v) && v.length >= 16);
  }

  /**
   * As chaves coladas num texto, na ordem, sem sobreposição: { inicio, fim, valor, tipo, rotulo, nome }. `nome` é a
   * sugestão (o nome da variável, quando veio como "NOME=valor", ou o nome comum do tipo). Não acha tudo: é uma rede de
   * segurança para o caso comum (colar a string do MongoDB ou o .env no chat), não uma garantia.
   */
  function acharSegredos(texto) {
    const t = comoTexto(texto);
    if (!t || t.length > 200000) return [];
    const achados = [];
    for (const { tipo, re } of PADROES) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(t)) !== null && achados.length < 200) {
        let valor = m[0];
        let t2 = tipo;
        if (tipo === 'uri') {
          valor = valor.replace(/[.,;:!?)\]}]+$/, ''); // a pontuação da frase não é parte do endereço
          t2 = classificarUri(valor);
          if (!t2) continue;
        } else if (ehMarcador(valor)) continue;
        achados.push({ inicio: m.index, fim: m.index + valor.length, valor, tipo: t2, nome: TIPOS[t2].nome });
      }
    }
    ATRIBUICAO.lastIndex = 0;
    let a;
    while ((a = ATRIBUICAO.exec(t)) !== null && achados.length < 400) {
      const variavel = a[2];
      const valor = a[3] !== undefined ? a[3] : a[4] !== undefined ? a[4] : a[5];
      if (valor === undefined) continue;
      const inicio = a.index + a[0].length - valor.length - (a[3] !== undefined || a[4] !== undefined ? 1 : 0);
      const fim = inicio + valor.length;
      const nome = nomeDeVariavel(variavel);
      const dentro = achados.find((x) => x.inicio < fim && inicio < x.fim);
      if (dentro) {
        if (nome && !problemaNoNome(nome) && NOME_DE_SEGREDO.test(variavel)) dentro.nome = nome;
        continue;
      }
      if (!NOME_DE_SEGREDO.test(variavel) || NOME_DE_ENDERECO.test(variavel) || !valorDeAtribuicaoOk(valor)) continue;
      const tipo = tipoDoValor(valor).tipo;
      achados.push({ inicio, fim, valor, tipo, nome: nome && !problemaNoNome(nome) ? nome : TIPOS[tipo].nome });
    }
    achados.sort((x, y) => x.inicio - y.inicio || y.fim - x.fim);
    const fora = [];
    let ate = -1;
    for (const x of achados) {
      if (x.inicio < ate) continue;
      fora.push({ ...x, rotulo: rotuloDe(x.tipo) });
      ate = x.fim;
      if (fora.length >= MAX_ACHADOS) break;
    }
    return fora;
  }

  /** Troca cada achado (com o `nome` escolhido) por "$NOME" no texto. */
  function trocarPorNomes(texto, achados) {
    let t = comoTexto(texto);
    const lista = (Array.isArray(achados) ? achados : []).filter((a) => a && Number.isInteger(a.inicio) && Number.isInteger(a.fim) && NOME_OK.test(a.nome))
      .sort((x, y) => y.inicio - x.inicio);
    for (const a of lista) t = `${t.slice(0, a.inicio)}$${a.nome}${t.slice(a.fim)}`;
    return t;
  }

  /** Troca cada achado por um aviso curto ("[chave do MongoDB tirada]"): a versão web, que não tem o cofre. */
  function tirarDoTexto(texto, achados) {
    let t = comoTexto(texto);
    const lista = (Array.isArray(achados) ? achados : []).filter((a) => a && Number.isInteger(a.inicio) && Number.isInteger(a.fim))
      .sort((x, y) => y.inicio - x.inicio);
    for (const a of lista) t = `${t.slice(0, a.inicio)}[${a.tipo === 'generico' ? 'chave' : `chave (${rotuloDe(a.tipo).replace(/\s*\(.*\)$/, '')})`} tirada]${t.slice(a.fim)}`;
    return t;
  }

  /**
   * v0.116.0: o texto de um documento sem as chaves que estavam nele (as de formato conhecido e, em "NOME=valor", as que têm cara de
   * chave: um "senha: a do cartão" fica). O documento pode ter milhões de letras: vai aos pedaços, cortados numa linha vazia.
   * @returns {{ texto: string, tirou: number }}
   */
  function tirarDeDocumento(texto) {
    const t = comoTexto(texto);
    const saida = [];
    let tirou = 0;
    for (let i = 0; i < t.length;) {
      let ate = Math.min(t.length, i + 100000);
      if (ate < t.length) {
        const vazia = t.lastIndexOf('\n\n', ate);
        const linha = t.lastIndexOf('\n', ate);
        ate = vazia > i + 50000 ? vazia + 2 : linha > i ? linha + 1 : ate;
      }
      let pedaco = t.slice(i, ate);
      for (let volta = 0; volta < 50; volta++) { // (cada volta acha no máximo MAX_ACHADOS)
        const achados = acharSegredos(pedaco).filter((a) => a.tipo !== 'generico' || (a.valor.length >= 8 && !/\s/.test(a.valor) && /\d/.test(a.valor) && /[A-Za-z]/.test(a.valor)));
        if (!achados.length) break;
        tirou += achados.length;
        pedaco = tirarDoTexto(pedaco, achados);
      }
      saida.push(pedaco);
      i = ate;
    }
    return { texto: saida.join(''), tirou };
  }

  // as formas em que um valor aparece numa saída: inteiro, codificado num endereço, escapado num JSON e, num URI, a
  // senha sozinha (o erro de um driver costuma mostrar só ela)
  function variantes(valor) {
    const v = String(valor == null ? '' : valor);
    const lista = [v, v.trim()];
    try { lista.push(encodeURIComponent(v)); } catch { /* texto com metade de um par: segue */ }
    try { lista.push(JSON.stringify(v).slice(1, -1)); } catch { /* idem */ }
    const p = partesDoUri(v);
    if (p && p.senha) {
      lista.push(p.senha);
      try { lista.push(decodeURIComponent(p.senha)); } catch { /* "%" solto: fica a forma crua */ }
      try { lista.push(encodeURIComponent(p.senha)); } catch { /* idem */ }
    }
    return [...new Set(lista)].filter((x) => x.length >= MIN_MASCARA);
  }

  const marcaDe = (nome) => `«segredo ${nome}»`;

  /**
   * A máscara de um conjunto de segredos ([{ nome, valor }]): `aplicar(texto)` troca cada valor (e as formas dele) por
   * «segredo NOME»; `maior` é o tamanho da maior forma (para quem mascara um fluxo segurar o fim).
   */
  function criarMascara(segredos) {
    const pares = [];
    for (const s of Array.isArray(segredos) ? segredos : []) {
      if (!s || typeof s.valor !== 'string' || !NOME_OK.test(s.nome)) continue;
      for (const v of variantes(s.valor)) pares.push([v, marcaDe(s.nome)]);
    }
    pares.sort((x, y) => y[0].length - x[0].length);
    const maior = pares.length ? pares[0][0].length : 0;
    function aplicar(texto) {
      if (typeof texto !== 'string' || !texto || !pares.length) return texto;
      let t = texto;
      for (const [v, marca] of pares) if (t.includes(v)) t = t.split(v).join(marca);
      return t;
    }
    return { aplicar, maior, vazia: !pares.length, formas: pares.map((p) => p[0]) };
  }

  /**
   * Mascara um texto que chega aos pedaços: segura o fim (o começo de um valor que pode estar no próximo pedaço) e
   * solta o resto já trocado. `fim()` solta o que sobrou.
   */
  function criarMascaradorDeFluxo(mascara) {
    const m = mascara && typeof mascara.aplicar === 'function' ? mascara : criarMascara(mascara);
    let buf = '';
    const segurar = Math.max(0, m.maior - 1);
    return {
      empurrar(pedaco) {
        buf += String(pedaco == null ? '' : pedaco);
        if (m.vazia) { const s = buf; buf = ''; return s; }
        let corte = Math.max(0, buf.length - segurar);
        // um valor inteiro que atravessa o corte sai junto (senão a metade dele sairia sem trocar)
        for (let volta = 0; volta < 8; volta++) {
          let mudou = false;
          for (const v of m.formas) {
            let i = buf.indexOf(v, Math.max(0, corte - v.length + 1));
            while (i >= 0 && i < corte) {
              if (i + v.length > corte) { corte = i + v.length; mudou = true; }
              i = buf.indexOf(v, i + 1);
            }
          }
          if (!mudou) break;
        }
        const pronto = buf.slice(0, corte);
        buf = buf.slice(corte);
        return m.aplicar(pronto);
      },
      fim() { const s = m.aplicar(buf); buf = ''; return s; },
    };
  }

  /** O que a IA lê quando a pessoa guardou chaves no cofre: os nomes, nunca os valores, e como usar. */
  function notaParaIA(nomes) {
    const lista = (Array.isArray(nomes) ? nomes : []).filter((n) => NOME_OK.test(n)).slice(0, 20);
    if (!lista.length) return '';
    return `[cofre de segredos: ${lista.map((n) => `$${n}`).join(', ')} ${lista.length > 1 ? 'estão guardados cifrados' : 'está guardado cifrado'} no cofre do gemini-code; você não vê ${lista.length > 1 ? 'os valores' : 'o valor'}. ` +
      'No código, leia da variável de ambiente (ex.: process.env.' + lista[0] + ') e nunca escreva a chave num arquivo; para rodar um comando com ' +
      `${lista.length > 1 ? 'eles' : 'ele'}, use run_shell com "segredos": [${lista.map((n) => `"${n}"`).join(', ')}] (o usuário confirma).]`;
  }

  return {
    NOME_OK, MAX_NOME, MAX_VALOR, MIN_MASCARA, MAX_ACHADOS, HOST_OK, TIPOS, NOME_DO_SISTEMA,
    rotuloDe, ehMarcador, partesDoUri, hostsDoValor, tipoDoValor, nomeDeVariavel, problemaNoNome, nomeLivre,
    normalizarValor, tipoEsperado, problemaNoValor,
    acharSegredos, trocarPorNomes, tirarDoTexto, tirarDeDocumento, variantes, marcaDe, criarMascara, criarMascaradorDeFluxo, notaParaIA,
  };
});
