// src/pesquisa/antes.js (v0.112.0) — a busca que dá para fazer ANTES de perguntar à IA: a mensagem inteira da pessoa é uma
// pergunta de resposta certa ("quanto está o dólar?", "vai chover amanhã em Campinas?", "que horas são em Tóquio?", "qual a
// última versão do node?", "de onde é o CEP 01001-000?", "quais as notícias de hoje?"). O dado vai junto da mensagem, e a IA
// responde num pedido só, em vez de dois (o primeiro servia só para ela pedir a busca).
//
// Só vale quando não sobra nada na mensagem além da pergunta: qualquer outra coisa é com a IA, que leu a conversa. Da pessoa
// sai o mesmo que sairia com a IA pedindo: a cidade, o nome do programa, o CEP ou o canal da notícia. Roda no Node e no navegador.
'use strict';

const { comoTexto, linha, semAcento } = require('./texto');
const { palavrasDe } = require('./palavras');
const { semNumeros } = require('./numeros');
const { REGISTROS, lerAlvo } = require('./versoes');
const { cepDe } = require('./saber');
const { semCanais } = require('./noticias');
const { podeSerCerta } = require('./declaracao');

const MAX = 140; // (o dobro é o que o podeSerCerta aceita)

// ---------------------------------------------------------------------------
// o que não muda a pergunta
// ---------------------------------------------------------------------------
const NO_COMECO = /^(?:(?:oi|ol[áa]|opa|ei|e a[íi]|bom dia|boa tarde|boa noite|por favor|por gentileza|gemini|ent[ãa]o|me (?:diz|diga|fala|fale|conta|conte|responde|responda)|(?:voc[êe] )?(?:sabe|pode|consegue)(?: me)? (?:dizer|falar|informar|ver)|(?:eu )?(?:queria|quero|gostaria de|preciso) saber|sabe)(?:[\s,.!:]+|$))+/iu;
const NO_FIM = /(?:[\s,.!?:]+(?:por favor|por gentileza|obrigad[oa]|valeu|pfv?|a[íi]|gemini))*[\s?!.…]*$/iu;
const semCortesia = (t) => t.replace(NO_COMECO, '').replace(NO_FIM, '').trim();

const QUANDO = '(?:hoje|agora|neste momento|nesse momento|amanh[ãa]|depois de amanh[ãa]|(?:es[st]a|nes[st]a) (?:semana|noite|tarde|manh[ãa])|(?:n?o |nes[st]e |es[st]e )?(?:fim|final) de semana|(?:n?os )?pr[óo]ximos dias|[àa] (?:noite|tarde)|de (?:manh[ãa]|tarde|noite)|mais tarde)';
const E_QUANDO = new RegExp(`(?:^|[\\s,]+)(?:para |pra |de )?${QUANDO}$`, 'iu');

// ---------------------------------------------------------------------------
// um número: moedas, juros, inflação
// ---------------------------------------------------------------------------
const PERGUNTA_O_VALOR = /^(?:quanto|qual|quais|como|cotacao|valor|preco|cambio|hoje|agora|atual|vale|valendo|custa|custam|custando|subiu|caiu|baixou|aumentou|fechou|rende|rendendo)$/;
const DE_VALOR = /^(?:e|ou|o|a|os|as|um|uma|do|da|dos|das|de|em|no|na|ao|por|para|pra|que|se|eh|esta|estao|ta|tao|valem|valores|precos|cotacoes|taxa|rendimento|comercial|oficial|atualmente|momento|neste|nesse|dia|reais|real|brl|r\$|mil|mes|ano|acumulad[oa]|12|doze|meses|ultimos|hj|\d{1,3}(?:[.,]\d{1,3})*|\d{4,9}[.,]?\d{0,2})$/;
function doValor(t) {
  const resto = semNumeros(t);
  if (resto === null) return null;
  const palavras = semAcento(resto).split(/[\s?!;:()/+-]+|[.,](?=\s|$)/).filter(Boolean);
  // "a inflação de 2015" não é a de hoje
  if (palavras.some((p) => /^(?:19|20)\d\d$/.test(p) || !(PERGUNTA_O_VALOR.test(p) || DE_VALOR.test(p))) || !palavras.some((p) => PERGUNTA_O_VALOR.test(p))) return null;
  return { consulta: t, tipo: 'cotacao', certa: true };
}

// ---------------------------------------------------------------------------
// o tempo e a hora num lugar
// ---------------------------------------------------------------------------
const EM = '(?:em|no|na|nos|nas)';
const PERGUNTA_O_TEMPO = [
  new RegExp(`^(?:(?:qual|quais|como)(?: (?:é|eh|e|est[áa]|t[áa]|vai estar|vai ficar|vai ser|fica|ser[áa]|anda))? )?(?:[ao] )?(?:previs[ãa]o do tempo|tempo|clima|temperatura)(?: (?:de |para |pra )?${QUANDO})? ${EM} (.+)$`, 'iu'),
  new RegExp(`^(?:qual (?:é |eh |e )?)?(?:a )?previs[ãa]o do tempo(?: (?:de |para |pra )?${QUANDO})? (?:para|pra|de|do|da)(?: [oa])? (.+)$`, 'iu'),
  new RegExp(`^(?:ser[áa] que )?(?:vai|pode|deve|est[áa]|t[áa]|faz|tem) (?:chover|chovendo|chuva|fazer (?:muito )?(?:frio|calor|sol)|fazendo (?:muito )?(?:frio|calor|sol)|ter (?:sol|chuva)|sol|esfriar|esquentar|nevar|nevando|frio|calor|quente)(?: (?:de |para )?${QUANDO})? ${EM} (.+)$`, 'iu'),
  new RegExp(`^(?:quantos graus|que temperatura|qual (?:é |eh |e )?a temperatura)(?: (?:faz|est[áa] fazendo|t[áa] fazendo|est[áa]|t[áa]|vai fazer|tem))?(?: ${QUANDO})? ${EM} (.+)$`, 'iu'),
];
const PERGUNTA_A_HORA = new RegExp(`^(?:que horas? (?:s[ãa]o|[ée])|qual (?:é |eh |e )?a hora(?: certa)?|hora certa|horas?)(?: (?:agora|atual|certa|neste momento))?(?: ${EM} (.+?))?(?: agora| neste momento)?$`, 'iu');
// o que vem depois de "em" e não é um lugar com nome
const NAO_E_LUGAR = /^(?:o|a|os|as|um|uma|uns|umas|meu|minha|meus|minhas|nosso|nossa|seu|sua|teu|tua|aqui|ai|ali|la|onde|todo|toda|todos|todas|qualquer|cada|que|cima|baixo|casa|cidade|bairro|regiao|rua|praia|campo|forno|geladeira|freezer|panela|agua|corpo|sol|lua|marte|venus|jupiter|espaco|ceu|mar|motor|processador|celular|computador|brasil|mundo|planeta|terra|inverno|verao|outono|primavera|ano|mes|semana|dia|noite|tarde|manha|jogo|treino|trabalho|empresa|escola|equipe|familia|politica|horario|geral|media|graus|celsius|fahrenheit|ingles|portugues|espanhol)(?![\p{L}])/iu;
function lugarDe(texto) {
  let t = texto.trim();
  for (let antes = ''; antes !== t;) { antes = t; t = t.replace(E_QUANDO, '').replace(/[\s,]+$/, '').trim(); }
  const palavras = t.split(/[\s,/()-]+/).filter(Boolean);
  // só letras (com o estado ou o país depois de uma vírgula), e nenhuma outra frase dentro ("no inverno em Gramado")
  return t.length <= 60 && palavras.length >= 1 && palavras.length <= 7 && /^\p{L}[\p{L}\p{M} ,.'’()/-]*$/u.test(t) && !NAO_E_LUGAR.test(semAcento(t))
    && !palavras.slice(1).some((p) => /^(?:em|no|na|nos|nas|para|pra|e|ou|que|se|com|sem|por|quando|hoje|amanh[ãa]|ontem|agora)$/iu.test(p)) && !/^(?:de|do|da|dos|das)$/i.test(palavras.at(-1)) ? t : '';
}
function doTempo(t) {
  for (const re of PERGUNTA_O_TEMPO) {
    const lugar = lugarDe((re.exec(t) || [])[1] || '');
    if (lugar) return { consulta: lugar, tipo: 'tempo', certa: true };
  }
  return null;
}
function daHora(t) {
  const m = PERGUNTA_A_HORA.exec(t);
  if (!m || (!m[1] && /^horas?$/i.test(t))) return null;
  if (!m[1]) return { consulta: 'que horas são', tipo: 'hora', certa: true };
  const lugar = lugarDe(m[1]);
  return lugar ? { consulta: `que horas são em ${lugar}`, tipo: 'hora', certa: true } : null;
}

// ---------------------------------------------------------------------------
// uma versão, um CEP, as notícias
// ---------------------------------------------------------------------------
const PERGUNTA_A_VERSAO = /\b(?:ultima|mais nova|nova|atual|recente|estavel|lts) versao\b|\bversao (?:mais (?:nova|recente)|atual|estavel|lts)\b|\blatest (?:stable )?version\b/;
function daVersao(t) {
  if (!PERGUNTA_A_VERSAO.test(semAcento(t))) return null;
  const { registro, alvo } = lerAlvo(t);
  const palavras = alvo.split(/\s+/).filter(Boolean);
  const s = semAcento(t);
  if (!alvo || s.lastIndexOf(palavras[0]) < s.search(/\bvers(?:ao|ion)\b/) || palavras.length > 3 || !/^[\w@][\w@./+#: -]*$/.test(alvo) || /^(?:ele|ela|isso|isto|esse|essa|este|esta|meu|minha|seu|sua|app|aplicativo|programa|site|livro|filme|jogo|lei|texto)\b/.test(alvo)) return null;
  return { consulta: t, tipo: 'versao', certa: true, ...(registro && REGISTROS[registro] ? { registro } : {}) };
}
function doCep(t) {
  const cep = cepDe(t);
  if (!cep) return null;
  const resto = semAcento(t).replace(/\d{5}-?\d{3}/, ' ').split(/[^a-z0-9]+/).filter(Boolean);
  return resto.every((p) => /^(?:de|onde|qual|que|e|eh|o|a|do|da|desse|deste|esse|este|cep|endereco|rua|cidade|bairro|fica|consulta|consultar|buscar|busca|procura|procurar|para|pra)$/.test(p)) ? { consulta: `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`, tipo: 'geral', certa: true } : null;
}
const PEDE_NOTICIA = /\bnoticias?\b|\bmanchetes?\b|\bo que (?:esta |ta )?acontece(?:u|ndo)?\b/;
const DE_NOTICIA = /^(?:me|mostra|mostre|traz|traga|resume|resuma|resumo|lista|liste|ver|ler|quero|saber|sao|sairam|tem|ha|importantes?|recentes?|jornal|jornais|agora|hj|nesta|neste|nessa|nesse|semana|area|assunto|tema|noticiario|no|na)$/;
function daNoticia(t) {
  const s = semAcento(t);
  if (!PEDE_NOTICIA.test(s)) return null;
  return semCanais(palavrasDe(t)).every((p) => DE_NOTICIA.test(p)) ? { consulta: t, tipo: 'noticias', certa: false } : null;
}

/**
 * A mensagem inteira é uma pergunta que uma fonte responde? @returns {{ consulta: string, tipo: string, certa: boolean } | null}
 * `certa`: a fonte dá a resposta exata, melhor que uma pesquisa geral (o Google); as notícias, não.
 */
function antesDaIA(texto) {
  const bruto = comoTexto(texto);
  if (!podeSerCerta(bruto) || /[\r\n`{}<>|\\=]|https?:/.test(bruto.trim())) return null;
  const t = semCortesia(linha(bruto.normalize('NFC'), MAX * 2));
  if (t.length < 4 || t.length > MAX) return null;
  return doCep(t) || doValor(t) || daHora(t) || doTempo(t) || daVersao(t) || daNoticia(t);
}

module.exports = { antesDaIA, _lugarDe: lugarDe };
