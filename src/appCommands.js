// src/appCommands.js (v0.59.0) — "gemini-code app ...": o gemini-code como app no celular.
//   atalho            ícones na tela inicial que abrem o Termux e o site (Termux:Widget): Gemini Code, Design e Voz
//   android           os três jeitos de ter o app no Android (o APK, instalar o site, o atalho) e o que cada um faz
//   android preparar  liga o "allow-external-apps" do Termux (só para o APK usar o gemini-code do Termux), perguntando antes
//   iphone PASTA      o criador de design sozinho para o iPhone (o mesmo de "gemini-code design app")
// O app de verdade é o site (src/site): estes caminhos só o abrem. Nada aqui roda sem a pessoa pedir no terminal.
'use strict';

const fs = require('fs');
const path = require('path');

const L = (nivel, texto) => ({ nivel, texto });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });

const USO = [
  'Uso: gemini-code app atalho            ícones na tela inicial que abrem o Termux e o site (precisa do app Termux:Widget)',
  '     gemini-code app android           como ter o Gemini Code como app no Android (3 jeitos)',
  '     gemini-code app android preparar  deixa o APK usar o gemini-code deste Termux (liga allow-external-apps)',
  '     gemini-code app iphone PASTA      o criador de design para o iPhone (app da web instalável, sem o gemini-code)',
];

const MARCA = '# criado por "gemini-code app atalho"';
const ATALHOS = Object.freeze([
  { nome: 'Gemini Code', comando: 'gemini-code site --abrir', o: 'a conversa (chat, voz, foto e vídeo)' },
  { nome: 'Gemini Design', comando: 'gemini-code design', o: 'o criador de design (como o Figma)' },
  { nome: 'Gemini Voz', comando: 'gemini-code site --voz --abrir', o: 'direto no modo voz (a esfera)' },
  // v0.63.0: o xadrez, a Bíblia e as automações, cada um com o seu ícone (src/site/icones.js)
  { nome: 'Gemini Xadrez', comando: 'gemini-code xadrez', o: 'o xadrez (jogar, aprender e a IA)', icone: 'xadrez' },
  { nome: 'Gemini Bíblia', comando: 'gemini-code biblia', o: 'a Bíblia (ler, ouvir, versículo do dia, plano)', icone: 'biblia' },
  { nome: 'Gemini Automações', comando: 'gemini-code automacao', o: 'as automações por nós (agora ou depois)', icone: 'automacoes' },
  // v0.66.0: o modo treino (cronômetro, apito e a carga do time)
  { nome: 'Gemini Treino', comando: 'gemini-code treino', o: 'o modo treino (o treino no campo e a carga do time)', icone: 'treino' },
  // v0.67.0: o estúdio de música
  { nome: 'Gemini Música', comando: 'gemini-code musica', o: 'o estúdio de música (compor, copiar um instrumento, ver uma música)', icone: 'musica' },
  // v0.87.0: o modo de estudo (cartões com revisão espaçada, quiz, foco e o tutor)
  { nome: 'Gemini Estudo', comando: 'gemini-code estudo', o: 'o modo de estudo (cartões, quiz, foco e o tutor)', icone: 'estudo' },
  // v0.69.0: "Meu dia" (a agenda, as tarefas e os e-mails do Google)
  { nome: 'Gemini Meu dia', comando: 'gemini-code dia', o: '"Meu dia" (a agenda, as tarefas e os e-mails do Google)', icone: 'dia' },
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
  fs.renameSync(tmp, arq);
  return { arq, mudou: true };
}

const sim = (r) => /^\s*(s|sim|y|yes)\s*$/i.test(String(r || ''));

/**
 * @param {string[]} args
 * @param {{ home?, ask?, prefix?, executarDesign?, termux? }} deps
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
      case 'atalho': case 'atalhos': {
        const r = criarAtalhos({ home, prefix: deps.prefix });
        const linhas = [];
        if (r.feitos.length) linhas.push(L('ok', `Atalhos prontos em ${r.dir}: ${r.feitos.map((a) => a.nome).join(', ')}.`));
        if (r.pulados.length) linhas.push(L('aviso', `Já havia um atalho seu com o nome ${r.pulados.map((n) => `"${n}"`).join(', ')}: deixei como estava.`));
        linhas.push(
          L('texto', 'Agora: instale o app Termux:Widget (da mesma loja do Termux: F-Droid ou GitHub), segure o dedo na tela inicial › Widgets › Termux:Widget, e toque no atalho.'),
          L('dim', 'Cada atalho abre o Termux e o site; se o site já estiver aberto, só abre a página nele. Os ícones ficam em .shortcuts/icons.'),
        );
        if (!termux) linhas.push(L('dim', 'Isso é para o Termux no Android. Num computador, use o site e "Instalar app" no Chrome/Edge.'));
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

module.exports = { executar, criarAtalhos, ligarAppsExternos, ATALHOS, MARCA, USO };
