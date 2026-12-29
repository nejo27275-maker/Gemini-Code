'use strict';
// src/web/estudoNaWeb.js (v0.110.0) — os dois apps de estudo (site/estudo-gamer e site/missao-saber) na versão web, em
// /estudo-gamer e /missao-saber. O app é o mesmo arquivo; no build:
//  - o CSS e os scripts que estavam dentro da página viram arquivos dela, para a página ter a CSP das outras (nenhum
//    script escrito no HTML roda);
//  - a IA do tutor, que só funcionava dentro do claude.ai, passa a ser o Gemini, com a chave que a pessoa guardou no site
//    (web-estudo-ia.js), e os textos que falavam do claude.ai dizem isso;
//  - o service worker é o do site. Se um trecho mudar no app, o build falha alto em vez de publicar um texto errado.
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', '..', 'site');
const APPS = Object.freeze({ 'estudo-gamer': 'eg', 'missao-saber': 'ms' }); // o endereço -> o começo do nome dos ícones
const FONTES = 'https://fonts.googleapis.com/css2?family=Orbitron:wght@600;800&family=Nunito:wght@500;700;800;900&display=swap';
const SEM_CHAVE = 'guarde a sua chave do Gemini em Chave e senha, no menu do chat';
// [o trecho do app, o novo]
const TROCAS = Object.freeze([
  ['Sua sessão do Claude expirou. Entre de novo no claude.ai.', 'O Gemini Code está trancado com a sua senha. Destranque no chat e abra esta página de novo.'],
  ['(Modo offline: abra o app pelo link do claude.ai para conversar com a IA.)', `(Modo offline: para conversar com a IA, ${SEM_CHAVE}.)`],
  ['Tarefas escolhidas pela IA (Claude)', 'Tarefas escolhidas pela IA (Gemini)'],
  ['Disponível quando o app é aberto pelo link do claude.ai.', 'Precisa da sua chave do Gemini (em Chave e senha, no menu do chat).'],
  ['IA conectada (Claude)', 'IA conectada (Gemini)'],
  ['A IA funciona quando o app é aberto pelo link do claude.ai (usa a conta do Claude de quem está jogando).', `Para ligar a IA, ${SEM_CHAVE}.`],
  ["Na primeira vez, o claude.ai pede permissão para o ' + APP.bot + ' usar a IA. É só aceitar!", "O ' + APP.bot + ' usa a chave do Gemini guardada neste navegador."],
  [' Pelo link do claude.ai, a IA cria aulas sobre qualquer tema!', ' Com a sua chave do Gemini, a IA cria aulas sobre qualquer tema!'],
  [' Abrindo pelo link do claude.ai (com login), ela também fica salva na nuvem.', ' Para levar para outro aparelho, use o <b>código da conta</b>.'],
  ['☁️ Sua conta fica <b>salva na nuvem</b> quando você abre pelo link do claude.ai', '💾 Sua conta fica <b>salva neste aparelho</b>, e o código dela leva para outro'],
  ["Quando o app é aberto pelo <b>link do claude.ai</b>, o ' + APP.bot + ' usa a IA <b>Claude</b> para", "Com a sua chave do Gemini, o ' + APP.bot + ' usa a <b>IA</b> para"],
  ["A IA usa a conta do Claude de quem está jogando, e o navegador pede permissão na primeira vez.<br><br>No arquivo baixado (fora do claude.ai), o ' + APP.bot + ' funciona", "A IA pode errar: confira no livro.<br><br>Sem a chave ou sem internet, o ' + APP.bot + ' funciona"],
  [`'<p class="foot">' + APP.fonte + '`, `'<p class="foot"><a href="/estudo" style="color:inherit">‹ Voltar para o Gemini Code</a><br><br>' + APP.fonte + '`],
]);
const EM_TODO_LUGAR = Object.freeze([['Abra pelo link do claude.ai para usar a IA', 'Guarde a sua chave do Gemini em Chave e senha para usar a IA']]);
const MOTOR_DO_APP = Object.freeze(['seguranca-nucleo.js', 'ate-terminar-nucleo.js', 'resposta-nucleo.js', 'melhorar-nucleo.js', 'segredos-nucleo.js', 'gemini-erros-nucleo.js', 'imagem-nucleo.js',
  'modelos-nucleo.js', 'web-nucleo.js', 'aovivo-nucleo.js', 'web-base.js', 'web-estudo-ia.js']);

/* v0.110.0: na versão web, os dois jogos usam a letra e o azul do site (o jogo, as perguntas e as contas são os mesmos):
   o roxo e o rosa viram azul, o brilho em volta das coisas sai e nenhum texto fica abaixo de 12,5 px. Sem a letra do
   Google Fonts, a página também não espera por outro site para aparecer. */
const VISUAL = `
/* ===== v0.110.0: o visual do Gemini Code ===== */
:root{--cyan:#7ba6ff;--pur:#3b7bf0;--pink:#5b95ff;--mut:#aab4d4}
body,.orb{font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;letter-spacing:0}
body::before{background:var(--bg)}
body::after{display:none}
.sec-t{font-size:15px;text-transform:none;letter-spacing:0;color:var(--txt)}
.st{min-height:40px}
:focus-visible{outline:3px solid #7ba6ff;outline-offset:2px}
`;
const cssNoVisualDoSite = (css) => css
  .replace(/rgba\((?:168, ?85, ?247|255, ?45, ?149|0, ?229, ?255)/g, 'rgba(91,149,255')
  .replace(/box-shadow:0 0 [^;}]+/g, 'box-shadow:none')
  .replace(/filter:drop-shadow\(0 0 [^;}]+/g, 'filter:none')
  .replace(/text-shadow:[^;}]+/g, 'text-shadow:none')
  .replace(/font-family:Orbitron(?:,Nunito)?,sans-serif/g, 'font-family:system-ui,sans-serif')
  .replace(/font-size:(?:8|9|10|11|12)(?:\.5)?px/g, 'font-size:12.5px') + VISUAL;

const conta = (t, trecho) => t.split(trecho).length - 1;
function trocar(texto, de, para, onde) {
  if (conta(texto, de) !== 1) throw new Error(`versão web: ${onde} mudou (esperava um "${de.slice(0, 70)}")`);
  return texto.replace(de, () => para);
}

/** Os arquivos dos dois apps: nome -> conteúdo. `cspDe(endereco)` dá a CSP de cada um. */
function arquivosDoEstudo(cspDe) {
  const arquivos = {};
  for (const [nome, icone] of Object.entries(APPS)) {
    let h = fs.readFileSync(path.join(SITE, nome, 'index.html'), 'utf8');
    for (const [de, para] of TROCAS) h = trocar(h, de, para, nome);
    for (const [de, para] of EM_TODO_LUGAR) { if (!h.includes(de)) throw new Error(`versão web: ${nome} mudou ("${de}")`); h = h.split(de).join(para); }
    h = trocar(h, '<meta charset="UTF-8">\n', `<meta charset="UTF-8">\n<meta http-equiv="Content-Security-Policy" content="${cspDe(`/${nome}`)}">\n<meta name="referrer" content="no-referrer">\n`, nome);
    h = trocar(h, '<link rel="manifest" href="manifest.webmanifest">', '<link rel="manifest" href="/manifest.webmanifest">', nome);
    for (const n of [192, 180]) h = trocar(h, `../icons/${icone}-${n}.png`, `/icone-${nome}-${n}.png`, nome);
    h = trocar(h, '<script>window.SITE = true;</script>\n', '', nome);
    if (!h.includes(`<link href="${FONTES}" rel="stylesheet">`)) throw new Error(`versão web: ${nome} mudou (as fontes)`);
    h = h.replace(/<link [^>]*fonts\.g(?:oogleapis|static)\.com[^>]*>\n?/g, '');
    const css = /<style>\n([\s\S]*?)<\/style>\n/.exec(h);
    if (!css || conta(h, '<style>') !== 1) throw new Error(`versão web: ${nome} mudou (o CSS)`);
    h = h.replace(css[0], () => `<link rel="stylesheet" href="/${nome}.css">\n`);
    arquivos[`${nome}.css`] = cssNoVisualDoSite(css[1]);
    const fim = /<script>if \('serviceWorker' in navigator[^\n]*<\/script>\n/.exec(h);
    if (!fim) throw new Error(`versão web: ${nome} mudou (o service worker)`);
    h = h.replace(fim[0], () => '');
    const js = /<script>\n([\s\S]*?)<\/script>\n/.exec(h);
    if (!js || conta(h, '<script') !== 1) throw new Error(`versão web: ${nome} mudou (os scripts)`);
    h = h.replace(js[0], () => `${[...MOTOR_DO_APP, `${nome}.js`].map((s) => `<script defer src="/${s}"></script>`).join('\n')}\n`);
    arquivos[`${nome}.js`] = `window.SITE = true;\n${js[1]}`;
    arquivos[`${nome}.html`] = h;
    for (const n of [180, 192]) arquivos[`icone-${nome}-${n}.png`] = fs.readFileSync(path.join(SITE, 'icons', `${icone}-${n}.png`));
  }
  return arquivos;
}

module.exports = { APPS, MOTOR_DO_APP, TROCAS, arquivosDoEstudo };
