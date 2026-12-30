// src/appsAndroid.js (v0.68.0) — abrir e fechar apps do Android pelo NOME ("WhatsApp", "mercado pago",
// "configurações"), sem a pessoa precisar saber o pacote (com.whatsapp). Duas fontes:
//   - os apps conhecidos: o nome como a gente fala -> os pacotes possíveis (o do celular antes do da TV, o do Google
//     antes do da Samsung);
//   - para os outros, o próprio nome do pacote ("duolingo" acha com.duolingo).
// Só escolhe entre os pacotes INSTALADOS (a lista vem do `pm list packages` do aparelho). Com mais de um possível, não
// chuta: devolve os possíveis para a pessoa escolher. Um nome escrito errado ("watsap") só vira sugestão.
// Funções puras: nada roda aqui (quem fala com o aparelho é src/tools/adbTools.js).
'use strict';

const { semAcentos } = require('./datas');

const PACOTE_OK = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const MAX_NOME = 80;
// v0.69.0: o jeito de um nome de app ("WhatsApp", "Mercado Pago", "Disney+", "C6 Bank", "99"): começa com letra ou
// número; ";", "$", "`", "|", "<" e companhia nunca são de um nome (e o nome nunca vai ao aparelho, de qualquer jeito)
const NOME_OK = /^[\p{L}\p{N}][\p{L}\p{N} .,+&'()!-]{0,79}$/u;

// [nome, [jeitos de falar, já sem acento, espaço nem pontuação], [pacotes, na ordem de preferência]]
const LISTA = [
  ['WhatsApp', ['whatsapp', 'whats', 'zap', 'zapzap', 'wpp', 'wats'], ['com.whatsapp']],
  ['WhatsApp Business', ['whatsappbusiness', 'whatsbusiness', 'zapbusiness'], ['com.whatsapp.w4b']],
  ['Instagram', ['instagram', 'insta'], ['com.instagram.android']],
  ['Facebook', ['facebook', 'face', 'fb'], ['com.facebook.katana']],
  ['Messenger', ['messenger'], ['com.facebook.orca']],
  ['Telegram', ['telegram'], ['org.telegram.messenger']],
  ['TikTok', ['tiktok'], ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill']],
  ['Kwai', ['kwai'], ['com.kwai.video']],
  ['X (Twitter)', ['x', 'twitter'], ['com.twitter.android']],
  ['Discord', ['discord'], ['com.discord']],
  ['Snapchat', ['snapchat', 'snap'], ['com.snapchat.android']],
  ['Pinterest', ['pinterest'], ['com.pinterest']],
  ['LinkedIn', ['linkedin'], ['com.linkedin.android']],
  ['YouTube', ['youtube', 'yt'], ['com.google.android.youtube', 'com.google.android.youtube.tv']],
  ['YouTube Music', ['youtubemusic', 'ytmusic'], ['com.google.android.apps.youtube.music']],
  ['YouTube Kids', ['youtubekids'], ['com.google.android.apps.youtube.kids']],
  ['Netflix', ['netflix'], ['com.netflix.mediaclient', 'com.netflix.ninja']],
  ['Spotify', ['spotify'], ['com.spotify.music', 'com.spotify.tv.android']],
  ['Prime Video', ['primevideo', 'prime', 'amazonprime', 'amazonprimevideo'], ['com.amazon.avod.thirdpartyclient', 'com.amazon.amazonvideo.livingroom']],
  ['Disney+', ['disney', 'disneyplus', 'disneymais'], ['com.disney.disneyplus']],
  ['Max', ['max', 'hbomax', 'hbo'], ['com.wbd.stream', 'com.hbo.hbonow']],
  ['Globoplay', ['globoplay'], ['com.globo.globotv']],
  ['Twitch', ['twitch'], ['tv.twitch.android.app']],
  ['Chrome', ['chrome', 'googlechrome', 'navegador'], ['com.android.chrome']],
  ['Google', ['google'], ['com.google.android.googlequicksearchbox']],
  ['Gmail', ['gmail', 'email', 'emails'], ['com.google.android.gm']],
  ['Google Agenda', ['agenda', 'googleagenda', 'calendario', 'calendar', 'googlecalendar'], ['com.google.android.calendar', 'com.samsung.android.calendar']],
  ['Google Maps', ['maps', 'googlemaps', 'mapa', 'mapas'], ['com.google.android.apps.maps']],
  ['Google Fotos', ['fotos', 'googlefotos', 'photos', 'googlephotos'], ['com.google.android.apps.photos']],
  ['Google Drive', ['drive', 'googledrive'], ['com.google.android.apps.docs']],
  ['Google Keep', ['keep', 'googlekeep', 'notas'], ['com.google.android.keep']],
  ['Google Meet', ['meet', 'googlemeet'], ['com.google.android.apps.tachyon', 'com.google.android.apps.meetings']],
  ['Google Home', ['googlehome'], ['com.google.android.apps.chromecast.app']],
  ['Arquivos', ['arquivos', 'files', 'meusarquivos', 'gerenciadordearquivos'], ['com.google.android.apps.nbu.files', 'com.sec.android.app.myfiles', 'com.mi.android.globalFileexplorer', 'com.android.documentsui']],
  ['Galeria', ['galeria', 'gallery'], ['com.sec.android.gallery3d', 'com.miui.gallery', 'com.android.gallery3d', 'com.google.android.apps.photos']],
  ['Câmera', ['camera', 'cam'], ['com.google.android.GoogleCamera', 'com.sec.android.app.camera', 'com.android.camera', 'com.android.camera2']],
  ['Telefone', ['telefone', 'discador', 'ligacoes', 'phone'], ['com.google.android.dialer', 'com.samsung.android.dialer']],
  ['Mensagens', ['mensagens', 'sms', 'messages'], ['com.google.android.apps.messaging', 'com.samsung.android.messaging']],
  ['Contatos', ['contatos', 'contacts'], ['com.google.android.contacts']],
  ['Relógio', ['relogio', 'alarme', 'despertador', 'clock'], ['com.google.android.deskclock', 'com.sec.android.app.clockpackage']],
  ['Calculadora', ['calculadora', 'calculator'], ['com.google.android.calculator', 'com.sec.android.app.popupcalculator', 'com.android.calculator2']],
  ['Configurações', ['configuracoes', 'configuracao', 'config', 'ajustes', 'settings', 'definicoes'], ['com.android.settings']],
  ['Play Store', ['playstore', 'googleplay', 'loja', 'lojadeapps'], ['com.android.vending']],
  ['Termux', ['termux'], ['com.termux']],
  ['Gemini Code', ['geminicode'], ['br.geminicode.app']],
  ['Nubank', ['nubank', 'nu'], ['com.nu.production']],
  ['Mercado Pago', ['mercadopago'], ['com.mercadopago.wallet']],
  ['Mercado Livre', ['mercadolivre', 'mercadolibre'], ['com.mercadolibre']],
  ['PicPay', ['picpay'], ['com.picpay']],
  ['Caixa Tem', ['caixatem'], ['br.gov.caixa.tem']],
  ['Itaú', ['itau'], ['com.itau']],
  ['Bradesco', ['bradesco'], ['com.bradesco']],
  ['Banco do Brasil', ['bancodobrasil', 'bb'], ['br.com.bb.android']],
  ['Inter', ['inter', 'bancointer'], ['br.com.intermedium']],
  ['Santander', ['santander'], ['com.santander.app']],
  ['C6 Bank', ['c6', 'c6bank'], ['com.c6bank.app']],
  ['gov.br', ['govbr', 'gov'], ['br.gov.meugovbr']],
  ['Meu INSS', ['meuinss', 'inss'], ['br.gov.dataprev.meuinss']],
  ['iFood', ['ifood'], ['br.com.brainweb.ifood']],
  ['Uber', ['uber'], ['com.ubercab']],
  ['99', ['99', 'noventaenove', '99app', '99taxi'], ['com.taxis99']],
  ['Waze', ['waze'], ['com.waze']],
  ['Shopee', ['shopee'], ['com.shopee.br']],
  ['Amazon', ['amazon', 'amazonshopping'], ['com.amazon.mShop.android.shopping']],
  ['Duolingo', ['duolingo'], ['com.duolingo']],
  ['Zoom', ['zoom'], ['us.zoom.videomeetings']],
  ['Microsoft Teams', ['teams', 'microsoftteams'], ['com.microsoft.teams']],
  ['Outlook', ['outlook'], ['com.microsoft.office.outlook']],
];

const CONHECIDOS = Object.freeze(LISTA.map(([nome, chaves, pacotes]) => Object.freeze({ nome, chaves: Object.freeze(chaves), pacotes: Object.freeze(pacotes) })));
const POR_PACOTE = new Map();
for (const c of CONHECIDOS) for (const p of c.pacotes) if (!POR_PACOTE.has(p)) POR_PACOTE.set(p, c.nome);

// pedaços de pacote que não dizem nada sobre o app ("com", "android", "app")
const GENERICOS = new Set(['com', 'br', 'org', 'net', 'io', 'me', 'co', 'tv', 'gov', 'android', 'app', 'apps', 'mobile', 'client', 'google', 'samsung', 'sec', 'miui']);
// pacotes que não são apps de abrir (sobreposições de tema, provedores de dados, serviços)
const RUIDO = /(^|\.)(overlay\w*|providers?|auto_generated\w*|resources?|res|rro\w*|theme\w*|service|services|plugin\w*)(\.|$)/i;

/** "Mercado Pago!" -> "mercadopago" (sem acento, sem espaço, sem pontuação). */
const chave = (t) => semAcentos(String(t ?? '').toLowerCase()).replace(/[^a-z0-9]/g, '');
// "abrir o WhatsApp", "o app do Nubank", "aplicativo da Caixa": as palavras do começo que não são o nome
const VAZIAS = /^(?:(?:o|a|os|as|app|apps|aplicativo|aplicativos|do|da|dos|das|de)\s+)+/;
/** O nome sem as palavras vazias do começo (sobra o nome inteiro se só houver elas). */
function semVazias(t) {
  const s = semAcentos(String(t ?? '').trim().toLowerCase()).replace(/\s+/g, ' ');
  const resto = s.replace(VAZIAS, '');
  return resto || s;
}

/** O nome conhecido de um pacote ("com.whatsapp" -> "WhatsApp"), ou ''. */
const nomeDoPacote = (p) => POR_PACOTE.get(String(p)) || '';

/** Os pacotes que um nome conhecido usa (para as mensagens: "WhatsApp é com.whatsapp"). */
function pacotesConhecidos(nome) {
  const k = chave(semVazias(nome));
  const c = CONHECIDOS.find((x) => x.chaves.includes(k));
  return c ? { nome: c.nome, pacotes: [...c.pacotes] } : null;
}

/** A distância de edição (para "watsap" -> WhatsApp), parando cedo acima de `max`. */
function distancia(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let antes = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const agora = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      agora[j] = Math.min(antes[j] + 1, agora[j - 1] + 1, antes[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (agora[j] < menor) menor = agora[j];
    }
    if (menor > max) return max + 1;
    antes = agora;
  }
  return antes[b.length];
}

const item = (pacote) => ({ pacote, nome: nomeDoPacote(pacote) || pacote });

/**
 * O nome que a pessoa falou -> o pacote INSTALADO.
 * @param {string} nome "WhatsApp", "mercado pago", "duolingo" (um pacote também vale)
 * @param {string[]} instalados os pacotes do aparelho (de `pm list packages`)
 * @returns {{ pacote: string, nome: string } | { varios: {pacote: string, nome: string}[] } | { nenhum: true, parecidos: {pacote: string, nome: string}[] }}
 */
function resolver(nome, instalados) {
  const lista = new Set((Array.isArray(instalados) ? instalados : []).map((p) => String(p).trim()).filter((p) => PACOTE_OK.test(p)));
  const bruto = String(nome ?? '').trim().slice(0, MAX_NOME);
  if (PACOTE_OK.test(bruto)) return lista.has(bruto) ? item(bruto) : { nenhum: true, parecidos: [] };
  const k = chave(semVazias(bruto));
  if (!k) return { nenhum: true, parecidos: [] };

  // 1) um app conhecido: o primeiro pacote dele que estiver instalado
  const conhecido = CONHECIDOS.find((c) => c.chaves.includes(k));
  if (conhecido) {
    const p = conhecido.pacotes.find((x) => lista.has(x));
    if (p) return { pacote: p, nome: conhecido.nome };
  }

  // 2) o nome do pacote: um pedaço igual (com.duolingo), depois um pedaço que começa com o nome, depois o nome dentro
  const pontos = (p) => {
    if (RUIDO.test(p)) return 0;
    const partes = p.toLowerCase().split('.').filter((x) => !GENERICOS.has(x));
    if (partes.includes(k)) return 3;
    if (k.length >= 3 && partes.some((x) => x.startsWith(k))) return 2;
    if (k.length >= 4 && partes.join('').includes(k)) return 1;
    return 0;
  };
  let melhor = 0;
  let ganhadores = [];
  for (const p of lista) {
    const n = pontos(p);
    if (n > melhor) { melhor = n; ganhadores = [p]; } else if (n === melhor && n > 0) ganhadores.push(p);
  }
  if (melhor > 0) {
    ganhadores.sort();
    return ganhadores.length === 1 ? item(ganhadores[0]) : { varios: ganhadores.slice(0, 8).map(item) };
  }

  // 3) nada: um conhecido instalado com o nome parecido vira sugestão (nunca é aberto sozinho)
  const parecidos = [];
  if (k.length >= 4) {
    for (const c of CONHECIDOS) {
      const p = c.pacotes.find((x) => lista.has(x));
      if (p && c.chaves.some((x) => x.length >= 4 && distancia(k, x) <= (k.length >= 5 ? 2 : 1))) parecidos.push({ pacote: p, nome: c.nome });
    }
  }
  return { nenhum: true, parecidos: parecidos.slice(0, 5) };
}

/** A lista de pacotes como a pessoa entende: "WhatsApp (com.whatsapp)" primeiro, depois os outros pelo pacote. */
function listaParaPessoa(pacotes) {
  const conhecidos = [];
  const outros = [];
  for (const p of [...new Set(pacotes)]) {
    const n = nomeDoPacote(p);
    if (n) conhecidos.push(`${n} (${p})`); else outros.push(p);
  }
  return [...conhecidos.sort((a, b) => a.localeCompare(b, 'pt-BR')), ...outros.sort()];
}

module.exports = { CONHECIDOS, PACOTE_OK, MAX_NOME, NOME_OK, chave, nomeDoPacote, pacotesConhecidos, distancia, resolver, listaParaPessoa };
