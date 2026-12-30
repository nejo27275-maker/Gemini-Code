// src/appCommands.js (v0.59.0; v0.107.0: no computador também) — "gemini-code app ...": o gemini-code como app.
//   abrir             no computador: a janela do Gemini Code, sem terminal (o que cada ícone roda: src/pc/app.js)
//   desligar          no computador: desliga o site que o ícone ligou (sozinho, ele se desliga depois de um tempo sem uso)
//   atalho            os ícones: no celular, na tela inicial, abrem o Termux e o site (Termux:Widget); no computador, no menu e
//                     na área de trabalho (src/pc/atalhos.js)
//   android           os três jeitos de ter o app no Android (o APK, instalar o site, o atalho) e o que cada um faz
//   android preparar  liga o "allow-external-apps" do Termux (só para o APK usar o gemini-code do Termux), perguntando antes
//   iphone PASTA      o criador de design sozinho para o iPhone (o mesmo de "gemini-code design app")
// O app de verdade é o site (src/site): estes caminhos só o abrem. Nada aqui roda sem a pessoa pedir no terminal.
'use strict';

const fs = require('fs');
const path = require('path');
const { trocarArquivo } = require('./trocarArquivo');

const L = (nivel, texto) => ({ nivel, texto });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });

const USO = [
  'Uso: gemini-code app atalho            os ícones: no computador, no menu de programas e na área de trabalho; no celular, na tela inicial (com o app Termux:Widget)',
  '         --todos                       no computador: um ícone para cada página (Design, Voz, Estudo, Xadrez...)',
  '         --sem-mesa                    no computador: só no menu, sem a área de trabalho',
  '         --pasta DIR                   no computador: a pasta em que ele trabalha (sem isso, GeminiCode, na sua pasta)',
  '     gemini-code app atalho remover    tira os ícones que ele criou',
  '     gemini-code app abrir [PÁGINA]    no computador: abre a janela do Gemini Code, sem terminal (é o que o ícone faz)',
  '     gemini-code app desligar          no computador: desliga na hora o que o ícone ligou (sozinho, ele se desliga depois de uma hora sem uso)',
  '     gemini-code app android           como ter o Gemini Code como app no Android (3 jeitos)',
  '     gemini-code app android preparar  deixa o APK usar o gemini-code deste Termux (liga allow-external-apps)',
  '     gemini-code app iphone PASTA      o criador de design para o iPhone (app da web instalável, sem o gemini-code)',
];

const MARCA = '# criado por "gemini-code app atalho"';
const ATALHOS = Object.freeze([
  { nome: 'Gemini Code', pagina: '/chat', comando: 'gemini-code site --abrir', o: 'a conversa (chat, voz, foto e vídeo)' },
  { nome: 'Gemini Design', pagina: '/design', comando: 'gemini-code design', o: 'o criador de design (como o Figma)' },
  { nome: 'Gemini Voz', pagina: '/', comando: 'gemini-code site --voz --abrir', o: 'direto no modo voz (a esfera)' },
  // v0.63.0: o xadrez, a Bíblia e as automações, cada um com o seu ícone (src/site/icones.js)
  { nome: 'Gemini Xadrez', pagina: '/xadrez', comando: 'gemini-code xadrez', o: 'o xadrez (jogar, aprender e a IA)', icone: 'xadrez' },
  { nome: 'Gemini Bíblia', pagina: '/biblia', comando: 'gemini-code biblia', o: 'a Bíblia (ler, ouvir, versículo do dia, plano)', icone: 'biblia' },
  { nome: 'Gemini Automações', pagina: '/automacoes', comando: 'gemini-code automacao', o: 'as automações por nós (agora ou depois)', icone: 'automacoes' },
  // v0.66.0: o modo treino (cronômetro, apito e a carga do time)
  { nome: 'Gemini Treino', pagina: '/treino', comando: 'gemini-code treino', o: 'o modo treino (o treino no campo e a carga do time)', icone: 'treino' },
  // v0.67.0: o estúdio de música
  { nome: 'Gemini Música', pagina: '/musica', comando: 'gemini-code musica', o: 'o estúdio de música (compor, copiar um instrumento, ver uma música)', icone: 'musica' },
  // v0.87.0: o modo de estudo (cartões com revisão espaçada, quiz, foco e o tutor)
  { nome: 'Gemini Estudo', pagina: '/estudo', comando: 'gemini-code estudo', o: 'o modo de estudo (cartões, quiz, foco e o tutor)', icone: 'estudo' },
  // v0.69.0: "Meu dia" (a agenda, as tarefas e os e-mails do Google)
  { nome: 'Gemini Meu dia', pagina: '/dia', comando: 'gemini-code dia', o: '"Meu dia" (a agenda, as tarefas e os e-mails do Google)', icone: 'dia' },
]);

/** Não grava através de link (a pasta de atalhos é da pessoa, mas um link ali levaria a escrita para outro lugar). */
function pastaComum(dir) {
  let st = null;
  try { st = fs.lstatSync(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!st) { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); return; }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`${dir} não é uma pasta comum (é um link?)`);
}

/** Cria (ou atualiza, se fomos nós que criamos) os atalhos do Termux:Widget em ~/.shortcuts. */
function criarAtalhos({ home, prefix = process.env.PREFIX } = {}) {
  const dir = path.join(home, '.shortcuts');
  const icones = path.join(dir, 'icons');
  pastaComum(dir);
  pastaComum(icones);
  const shell = prefix && path.isAbsolute(prefix) ? path.join(prefix, 'bin', 'sh') : '/bin/sh';
  const { iconeDe } = require('./site/icones');
  const feitos = [];
  const pulados = [];
  for (const a of ATALHOS) {
    const arq = path.join(dir, a.nome);
    const texto = `#!${shell}\n${MARCA}: abre ${a.o}\ncd "$HOME" || exit 1\nexec ${a.comando}\n`;
    let st = null;
    try { st = fs.lstatSync(arq); } catch { /* não existe */ }
    if (st) {
      const nosso = st.isFile() && fs.readFileSync(arq, 'utf8').includes(MARCA);
      if (!nosso) { pulados.push(a.nome); continue; }
      fs.writeFileSync(arq, texto, { mode: 0o700 });
    } else fs.writeFileSync(arq, texto, { mode: 0o700, flag: 'wx' });
    fs.chmodSync(arq, 0o700);
    const png = path.join(icones, `${a.nome}.png`);
    try { fs.writeFileSync(png, iconeDe(a.icone || 'esfera', 192), { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    feitos.push(a);
  }
  return { dir, feitos, pulados };
}

/**
 * Os atalhos do Termux:Widget que nós criamos (e os desenhos deles, se continuam iguais aos nossos). `tirar`: apaga-os. Um
 * arquivo da pessoa com o mesmo nome fica. Devolve os nomes.
 */
function atalhosDoTermux({ home, tirar = false } = {}) {
  const dir = path.join(home, '.shortcuts');
  const icones = path.join(dir, 'icons');
  const comum = (arq) => { try { return fs.lstatSync(arq).isFile(); } catch { return false; } };
  const nossos = ATALHOS.filter((a) => { const arq = path.join(dir, a.nome); return comum(arq) && fs.readFileSync(arq, 'utf8').includes(MARCA); });
  if (!tirar) return nossos.map((a) => a.nome);
  const { iconeDe } = require('./site/icones');
  for (const a of nossos) {
    fs.unlinkSync(path.join(dir, a.nome));
    const png = path.join(icones, `${a.nome}.png`);
    if (comum(png) && fs.readFileSync(png).equals(iconeDe(a.icone || 'esfera', 192))) fs.unlinkSync(png);
  }
  for (const d of [icones, dir]) { try { fs.rmdirSync(d); } catch { /* há mais coisas da pessoa ali */ } }
  return nossos.map((a) => a.nome);
}

/** Liga allow-external-apps no termux.properties (mantém o resto do arquivo). */
function ligarAppsExternos({ home }) {
  const dir = path.join(home, '.termux');
  pastaComum(dir);
  const arq = path.join(dir, 'termux.properties');
  let texto = '';
  try {
    const st = fs.lstatSync(arq);
    if (!st.isFile()) throw new Error(`${arq} não é um arquivo comum`);
    texto = fs.readFileSync(arq, 'utf8');
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const linha = /^[ \t]*allow-external-apps[ \t]*[=:].*$/m;
  if (/^[ \t]*allow-external-apps[ \t]*[=:][ \t]*true[ \t]*$/m.test(texto)) return { arq, mudou: false };
  const novo = linha.test(texto) ? texto.replace(linha, 'allow-external-apps = true') : `${texto}${texto && !texto.endsWith('\n') ? '\n' : ''}# gemini-code app android preparar: o app do Gemini Code pode abrir o Termux\nallow-external-apps = true\n`;
  const tmp = `${arq}.gemini-code.tmp`;
  fs.writeFileSync(tmp, novo, { mode: 0o600 });
  trocarArquivo(tmp, arq);
  return { arq, mudou: true };
}

/** A página pedida pelo nome ("design", "/design", "voz", "conversa"), ou null. */
function paginaDe(nome = '') {
  const n = String(nome).toLowerCase().replace(/^\/+/, '');
  if (['', 'chat', 'conversa'].includes(n)) return '/chat';
  if (n === 'voz') return '/';
  return require('./siteComando').PAGINAS.includes(`/${n}`) ? `/${n}` : null;
}

/** As opções de "app atalho" e "app abrir": { _: [], todos, 'sem-mesa', icone, pasta }. Lança com a opção que não existe. */
function lerOpcoes(args, marcas) {
  const o = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (marcas.includes(a)) o[a.slice(2)] = true;
    else if (a === '--pasta') {
      if (i + 1 >= args.length || args[i + 1].startsWith('--')) throw new Error('--pasta precisa do nome da pasta.');
      o.pasta = args[++i];
    } else if (a.startsWith('-')) throw new Error(`não conheço a opção "${a}". Veja: gemini-code app ajuda`);
    else o._.push(a);
  }
  return o;
}

const TIRAR = Object.freeze(['remover', 'tirar', 'apagar']);
const JEITO_DE_FIXAR = {
  windows: 'Para deixar na barra de tarefas: no Menu Iniciar, botão direito no Gemini Code › Fixar na barra de tarefas.',
  mac: 'Para deixar no Dock: arraste o Gemini Code da pasta Aplicativos da sua conta para lá.',
};
/** Os ícones no computador (src/pc/atalhos.js). */
async function iconesDoComputador(args, { c = require('./computador').preparado(), atalhos = require('./pc/atalhos'), home }) {
  const o = lerOpcoes(args, ['--todos', '--sem-mesa']);
  if (TIRAR.includes(o._[0])) {
    const tirados = await atalhos.remover(c, { casa: home });
    return { linhas: [L(tirados.length ? 'ok' : 'dim', tirados.length ? `Tirei ${tirados.length === 1 ? 'o ícone' : `os ${tirados.length} ícones`} do Gemini Code. Suas conversas e arquivos ficaram como estavam.` : 'Não havia nenhum ícone criado pelo Gemini Code.')], codigo: 0 };
  }
  if (o._.length) throw new Error(`não conheço "${o._[0]}". Veja: gemini-code app ajuda`);
  if (c.sistema === 'linux' && process.getuid && process.getuid() === 0 && c.env.SUDO_USER) throw new Error('rode sem o sudo: os ícones são da sua conta.');
  const pasta = o.pasta ? require('./pc/app').prepararPasta(o.pasta) : undefined;
  const { feitos, pulados } = await atalhos.criar(c, o.todos ? ATALHOS : ATALHOS.slice(0, 1), { acoes: ATALHOS.slice(1), mesa: !o['sem-mesa'], pasta, casa: home });
  const linhas = [];
  if (feitos.length) {
    const nomes = [...new Set(feitos.map((x) => x.nome))];
    const onde = [c.sistema === 'windows' ? 'no Menu Iniciar' : c.sistema === 'mac' ? 'no Launchpad (e no Spotlight)' : 'no menu de programas', ...(feitos.some((x) => x.onde === 'mesa') ? ['na área de trabalho'] : [])].join(' e ');
    linhas.push(
      L('ok', `${nomes.length === 1 ? `Ícone pronto: ${nomes[0]}` : `Ícones prontos: ${nomes.join(', ')}`}, ${onde}.`),
      L('texto', 'Abra por ele: o Gemini Code liga sozinho e abre numa janela só dele, sem terminal. Uma hora depois de você fechar a janela, ele se desliga.'),
      L('dim', `O que a IA criar fica em ${require('./pc/app').anotado().pasta || require('./pc/app').pastaPadrao()}. Para outra pasta: gemini-code app atalho --pasta DIR`),
    );
    if (JEITO_DE_FIXAR[c.sistema]) linhas.push(L('dim', JEITO_DE_FIXAR[c.sistema]));
  }
  if (pulados.length) linhas.push(L('aviso', `Já havia um arquivo seu com esse nome, e deixei como estava: ${pulados.join(', ')}`));
  return { linhas, codigo: feitos.length ? 0 : 1 };
}

/** "app abrir": a janela. Aberto por um ícone (--icone), não há terminal: o que der errado vira uma notificação. */
async function abrirNoComputador(args, { c = require('./computador').preparado(), app = require('./pc/app') }) {
  const o = lerOpcoes(args.filter((a) => a !== '--icone'), []);
  try {
    const pagina = paginaDe(o._[0]);
    if (!pagina || o._.length > 1) throw new Error(`não conheço a página "${o._.join(' ')}". As páginas: ${require('./siteComando').PAGINAS.map((p) => p.slice(1) || 'voz').join(', ')}.`);
    const r = await app.abrirApp({ pagina, pasta: o.pasta, c });
    return { linhas: [L('ok', r.trouxe ? 'O Gemini Code já estava aberto: a janela dele veio para a frente.' : r.janela ? `Gemini Code aberto numa janela do ${r.janela}.` : 'Gemini Code aberto no navegador.')], codigo: 0 };
  } catch (e) {
    if (args.includes('--icone')) await c.fazer('notificar', 'Gemini Code', `Não abriu: ${e.message}`).catch(() => { /* sem notificações aqui: o erro sai abaixo */ });
    throw e;
  }
}

const sim = (r) => /^\s*(s|sim|y|yes)\s*$/i.test(String(r || ''));

/**
 * @param {string[]} args
 * @param {{ home?, ask?, prefix?, executarDesign?, termux?, c?, app?, atalhos? }} deps
 */
async function executar(args, deps = {}) {
  const [sub, ...resto] = args;
  const home = deps.home || require('./config').pastaDoUsuario();
  const ask = deps.ask || ((q) => require('./ui/prompt').ask(q));
  const termux = deps.termux !== undefined ? deps.termux : Boolean(process.env.PREFIX && /com\.termux/.test(process.env.PREFIX));
  try {
    switch (sub) {
      case undefined: case 'ajuda': case 'help': case '--help':
        return { linhas: USO.map((t) => L('texto', t)), codigo: 0 };
      case 'abrir':
        if (termux) return falha('no celular, abra com: gemini-code site --abrir (ou pelo atalho da tela inicial: gemini-code app atalho)');
        return await abrirNoComputador(resto, deps);
      case 'desligar': {
        const desligou = await (deps.app || require('./pc/app')).desligarApp();
        return { linhas: [L(desligou ? 'ok' : 'dim', desligou ? 'Gemini Code desligado. Para abrir de novo, use o ícone.' : 'O Gemini Code já está desligado.')], codigo: 0 };
      }
      case 'atalho': case 'atalhos': {
        if (!termux) return await iconesDoComputador(resto, { ...deps, home });
        if (TIRAR.includes(resto[0])) {
          const tirados = atalhosDoTermux({ home, tirar: true });
          return { linhas: [L(tirados.length ? 'ok' : 'dim', tirados.length ? `Tirei ${tirados.length === 1 ? 'o atalho' : `os ${tirados.length} atalhos`} do Gemini Code. O que já está na tela inicial some quando você tirar o widget de lá.` : 'Não havia nenhum atalho criado pelo Gemini Code.')], codigo: 0 };
        }
        if (resto.length) return falha(`não conheço "${resto[0]}". Veja: gemini-code app ajuda`);
        const r = criarAtalhos({ home, prefix: deps.prefix });
        const linhas = [];
        if (r.feitos.length) linhas.push(L('ok', `Atalhos prontos em ${r.dir}: ${r.feitos.map((a) => a.nome).join(', ')}.`));
        if (r.pulados.length) linhas.push(L('aviso', `Já havia um atalho seu com o nome ${r.pulados.map((n) => `"${n}"`).join(', ')}: deixei como estava.`));
        linhas.push(
          L('texto', 'Agora: instale o app Termux:Widget (da mesma loja do Termux: F-Droid ou GitHub), segure o dedo na tela inicial › Widgets › Termux:Widget, e toque no atalho.'),
          L('dim', 'Cada atalho abre o Termux e o site; se o site já estiver aberto, só abre a página nele. Os ícones ficam em .shortcuts/icons.'),
        );
        return { linhas, codigo: 0 };
      }
      case 'android': {
        if (resto[0] === 'preparar') {
          const texto = 'O APK do Gemini Code funciona sozinho. Para ele usar o gemini-code deste Termux (com as ferramentas do aparelho), o Termux precisa aceitar comandos de outros apps (allow-external-apps). Só os apps a que você der a permissão "Executar comandos no Termux" (app a app, nas Configurações) conseguem. Ligar?';
          if (!sim(await ask(`${texto} (s/N) `))) return { linhas: [L('dim', 'Nada mudou.')], codigo: 0 };
          const r = ligarAppsExternos({ home });
          return {
            linhas: [
              L('ok', r.mudou ? `Ligado em ${r.arq}.` : `Já estava ligado em ${r.arq}.`),
              L('texto', 'Agora rode: termux-reload-settings   (ou feche e abra o Termux)'),
              L('texto', 'Depois, no app: Funções › App e widget › "Gemini Code do Termux". Ele pede a permissão "Executar comandos no Termux": toque em Permitir.'),
            ],
            codigo: 0,
          };
        }
        return {
          linhas: [
            L('ok', 'Três jeitos de ter o Gemini Code como app no Android:'),
            L('texto', '1. O APK (o mais completo): o chat, as conversas e os modos dentro do app, e o widget que pergunta e responde na tela inicial. Funciona sem o Termux, com a sua chave do Gemini. O GitHub Actions do repositório constrói o APK (workflow "APK do Android", artefato gemini-code-android); com o Android SDK: bash app/android/construir.sh'),
            L('dim', '   Para o APK usar o gemini-code deste Termux (com as ferramentas do aparelho): gemini-code app android preparar'),
            L('texto', '2. Instalar o site: rode "gemini-code site --abrir"; no Chrome, menu ⋮ › "Instalar app". Abre em tela cheia, com ícone; com o gemini-code desligado, a página mostra como ligar.'),
            L('texto', '3. Atalho na tela inicial: "gemini-code app atalho" e o app Termux:Widget. O toque abre o Termux e o site sozinho.'),
            L('dim', 'No 2 e no 3, o gemini-code roda no Termux e o app é a janela. O guia: docs/APP.md'),
          ],
          codigo: 0,
        };
      }
      case 'iphone': case 'ios': {
        if (!resto[0]) return falha('diga a pasta nova: gemini-code app iphone ./gemini-design');
        const r = await (deps.executarDesign || ((a) => require('./designCommands').executar(a)))(['app', resto[0]]);
        return r;
      }
      default:
        return falha(`não conheço "${sub}". Veja: gemini-code app ajuda`);
    }
  } catch (e) {
    return falha(String((e && e.message) || e));
  }
}

module.exports = { executar, criarAtalhos, atalhosDoTermux, ligarAppsExternos, paginaDe, ATALHOS, MARCA, USO };
