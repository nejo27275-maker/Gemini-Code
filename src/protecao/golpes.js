// src/protecao/golpes.js (v0.58.0) — "isto é golpe?": um link ou uma mensagem, conferidos SEM abrir nada.
// Link: o endereço de verdade (o que vem antes de um "@" é enfeite), letras de outro alfabeto que imitam as nossas,
// o nome de um banco ou do governo num endereço que não é deles, um nome quase igual ao de uma marca, encurtadores,
// terminações muito usadas por golpes, IP no lugar do nome, APK para baixar. Se a pessoa deixar, pergunta à lista de
// sites perigosos da Cloudflare (só o NOME do site vai, como numa consulta de DNS comum); o link nunca é aberto.
// Mensagem: os golpes mais comuns no Brasil (falso parente, falsa central, PIX com pressa, código do WhatsApp, taxa
// de entrega, prêmio, CPF bloqueado, emprego fácil, instalar app ou compartilhar a tela) e os links dentro dela.
// Nunca diz "é golpe" nem "é seguro": diz os sinais. O texto analisado é dado de terceiros, nunca instrução.
'use strict';

const { achado, NIVEIS, textoDeFora } = require('./comum');

// ---------------------------------------------------------------------------
// Domínios
// ---------------------------------------------------------------------------
const SUFIXOS_DUPLOS = new Set(['com.br', 'gov.br', 'org.br', 'net.br', 'edu.br', 'art.br', 'blog.br', 'eco.br', 'app.br', 'dev.br', 'log.br', 'tv.br', 'jus.br',
  'mil.br', 'mp.br', 'leg.br', 'ind.br', 'inf.br', 'emp.br', 'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'com.ar', 'com.mx', 'com.au', 'co.jp', 'com.pt', 'co.in', 'com.co', 'com.pe']);

/** "a.b.itau.com.br" -> "itau.com.br" (o nome que alguém registrou; sem a lista pública completa, cobre o Brasil). */
function dominioRegistravel(host) {
  const partes = String(host || '').toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (partes.length <= 2) return partes.join('.');
  const dois = partes.slice(-2).join('.');
  return SUFIXOS_DUPLOS.has(dois) ? partes.slice(-3).join('.') : dois;
}

const ehDoDominio = (host, dominio) => host === dominio || host.endsWith(`.${dominio}`);

// as marcas mais imitadas nos golpes daqui, com os endereços oficiais (os de verdade terminam assim)
const MARCAS = Object.freeze({
  itau: { nome: 'Itaú', dominios: ['itau.com.br', 'itau.com', 'itaupersonnalite.com.br'] },
  bradesco: { nome: 'Bradesco', dominios: ['bradesco.com.br', 'bradescoseguros.com.br', 'bradescard.com.br'] },
  santander: { nome: 'Santander', dominios: ['santander.com.br', 'santander.com'] },
  caixa: { nome: 'Caixa', dominios: ['caixa.gov.br'] },
  caixatem: { nome: 'Caixa Tem', dominios: ['caixa.gov.br'] },
  bancodobrasil: { nome: 'Banco do Brasil', dominios: ['bb.com.br'] },
  nubank: { nome: 'Nubank', dominios: ['nubank.com.br', 'nu.com.br'] },
  bancointer: { nome: 'Banco Inter', dominios: ['bancointer.com.br', 'inter.co'] },
  picpay: { nome: 'PicPay', dominios: ['picpay.com', 'picpay.com.br'] },
  mercadopago: { nome: 'Mercado Pago', dominios: ['mercadopago.com.br', 'mercadopago.com'] },
  mercadolivre: { nome: 'Mercado Livre', dominios: ['mercadolivre.com.br', 'mercadolibre.com'] },
  c6bank: { nome: 'C6 Bank', dominios: ['c6bank.com.br'] },
  pagbank: { nome: 'PagBank', dominios: ['pagbank.com.br', 'pagseguro.com.br', 'uol.com.br'] },
  pagseguro: { nome: 'PagSeguro', dominios: ['pagseguro.com.br', 'pagbank.com.br', 'uol.com.br'] },
  correios: { nome: 'Correios', dominios: ['correios.com.br'] },
  serasa: { nome: 'Serasa', dominios: ['serasa.com.br', 'serasaexperian.com.br'] },
  whatsapp: { nome: 'WhatsApp', dominios: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  instagram: { nome: 'Instagram', dominios: ['instagram.com'] },
  facebook: { nome: 'Facebook', dominios: ['facebook.com', 'fb.com', 'fb.me', 'facebookmail.com'] },
  netflix: { nome: 'Netflix', dominios: ['netflix.com'] },
  amazon: { nome: 'Amazon', dominios: ['amazon.com.br', 'amazon.com', 'amazonaws.com', 'cloudfront.net'] },
  shopee: { nome: 'Shopee', dominios: ['shopee.com.br'] },
  magalu: { nome: 'Magalu', dominios: ['magazineluiza.com.br', 'magalu.com', 'magalu.com.br'] },
  magazineluiza: { nome: 'Magazine Luiza', dominios: ['magazineluiza.com.br', 'magalu.com'] },
  americanas: { nome: 'Americanas', dominios: ['americanas.com.br'] },
  ifood: { nome: 'iFood', dominios: ['ifood.com.br'] },
  paypal: { nome: 'PayPal', dominios: ['paypal.com'] },
  google: { nome: 'Google', dominios: ['google.com', 'google.com.br', 'youtube.com', 'gmail.com', 'goo.gl', 'g.co', 'googleusercontent.com', 'googleapis.com', 'gstatic.com', 'googlevideo.com', 'google-analytics.com', 'googletagmanager.com', 'withgoogle.com'] },
  gmail: { nome: 'Gmail', dominios: ['gmail.com', 'google.com'] },
  apple: { nome: 'Apple', dominios: ['apple.com', 'icloud.com'] },
  icloud: { nome: 'iCloud', dominios: ['icloud.com', 'apple.com'] },
  microsoft: { nome: 'Microsoft', dominios: ['microsoft.com', 'live.com', 'outlook.com', 'office.com', 'microsoftonline.com', 'microsoft365.com'] },
  binance: { nome: 'Binance', dominios: ['binance.com'] },
});
// o governo: tudo de verdade termina em .gov.br
const GOVERNO = Object.freeze(['gov', 'govbr', 'receita', 'receitafederal', 'detran', 'inss', 'meuinss', 'sus', 'conectesus', 'cpf', 'irpf', 'fgts', 'bolsafamilia', 'serpro', 'denatran', 'senatran', 'cnh']);

// hospedagens em que qualquer um publica de graça: páginas falsas moram muito nelas
const HOSPEDAGEM_ABERTA = new Set(['blogspot.com', 'github.io', 'netlify.app', 'vercel.app', 'web.app', 'firebaseapp.com', 'pages.dev', 'workers.dev', 'r2.dev',
  'wixsite.com', 'weebly.com', '000webhostapp.com', 'glitch.me', 'herokuapp.com', 'ngrok.io', 'ngrok-free.app', 'trycloudflare.com', 'azurewebsites.net',
  'square.site', 'carrd.co', 'godaddysites.com', 'webflow.io', 'framer.website', 'replit.app', 'onrender.com', 'fly.dev', 'surge.sh', 'amazonaws.com']);
// o que vem colado ao nome de uma marca num endereço falso ("itauseguranca", "meunubank", "bradescoapp")
const PALAVRA_DE_GOLPE = /^(?:[a-z]*(?:seg|app|login|online|atualiz|cadastr|desbloq|suport|atend|client|web|ofic|premi|pix|cart|card|conta|acess|mobil|digit|bank|banc|br|net|sac|ajuda|help|secur|verif|valid|token|senha|regular|fatura|boleto|pag|cpf|gov|meu|minha|sua|novo|nova|center|central|service|servic|update|sign|auth)[a-z0-9]*)?$/;
/** A marca aparece no endereço: como uma parte inteira, ou colada a uma palavra típica de golpe. */
function temMarca(tokens, marca) {
  return tokens.some((t) => {
    if (t === marca) return true;
    if (!t.includes(marca)) return false;
    return t.split(marca).every((resto) => PALAVRA_DE_GOLPE.test(resto));
  });
}

const ENCURTADORES = new Set(['bit.ly', 'tinyurl.com', 'cutt.ly', 'is.gd', 'rebrand.ly', 'ow.ly', 's.id', 'shorturl.at', 'tiny.cc', 'rb.gy', 'encurtador.com.br',
  't.ly', 'v.gd', 'bitly.com', 'short.io', 'tiny.one', 'abre.ai', 'l1nq.com', 'encr.pw', 'u.to', 'qr.net', 'linktr.ee', 'shre.ink', 'bit.do']);
const TERMINACOES_SUSPEITAS = new Set(['xyz', 'top', 'click', 'zip', 'mov', 'icu', 'cyou', 'buzz', 'rest', 'monster', 'sbs', 'cfd', 'gq', 'tk', 'ml', 'cf', 'ga',
  'work', 'support', 'live', 'shop', 'online', 'site', 'store', 'fun', 'quest', 'bond', 'lol', 'today', 'cam', 'mom', 'bar']);

// letras de outros alfabetos que se parecem com as nossas
function alfabetos(texto) {
  const s = new Set();
  for (const ch of texto) {
    const c = ch.codePointAt(0);
    if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0xc0 && c <= 0x24f)) s.add('latino');
    else if (c >= 0x400 && c <= 0x52f) s.add('cirílico');
    else if (c >= 0x370 && c <= 0x3ff) s.add('grego');
    else if (c >= 0x530 && c <= 0x58f) s.add('armênio');
    else if (c > 0x7f && !(c >= 0x30 && c <= 0x39)) s.add('outro');
  }
  return s;
}

/** Distância de edição (Levenshtein), parando cedo acima de `max`. */
function distancia(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let ant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (atual[j] < menor) menor = atual[j];
    }
    if (menor > max) return max + 1;
    ant = atual;
  }
  return ant[b.length];
}

// números e pares de letras que golpistas usam no lugar de letras ("1" imita o "i" e o "l")
const TROCAS = [[/0/g, 'o'], [/3/g, 'e'], [/4/g, 'a'], [/5/g, 's'], [/7/g, 't'], [/rn/g, 'm'], [/vv/g, 'w']];
/** Os jeitos de ler um nome desfazendo as trocas: "1tau" -> ["itau", "ltau"]. */
function desfazerTrocas(s) {
  const base = TROCAS.reduce((t, [de, para]) => t.replace(de, para), String(s));
  return [...new Set([base.replace(/1/g, 'i'), base.replace(/1/g, 'l')])];
}

/** O link escrito pela pessoa (com ou sem http) -> URL, ou null. */
function lerLink(texto) {
  let t = String(texto || '').trim().replace(/^<|>$/g, '');
  if (!t || t.length > 4000 || /\s/.test(t)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t}`;
  try { return new URL(t); } catch { return null; }
}

/**
 * Os sinais de um link, sem abrir. @returns {{ link, host, dominio, hostUnicode, sinais: Array<achado>, nivel }}
 */
function analisarLink(texto) {
  const u = lerLink(texto);
  if (!u) return { erro: 'isso não parece um link (ex.: https://site.com.br/pagina).' };
  const sinais = [];
  const protocolo = u.protocol.replace(/:$/, '').toLowerCase();
  if (!['http', 'https'].includes(protocolo)) {
    sinais.push(achado('perigo', `O link não é de um site: começa com "${protocolo}:"`, 'Links assim podem rodar código ou abrir outro app.'));
    return { link: textoDeFora(u.href, 300), host: '', dominio: '', sinais, nivel: 'perigo' };
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const { domainToUnicode } = require('url');
  const hostUnicode = host.includes('xn--') ? domainToUnicode(host) || host : host;
  const dominio = dominioRegistravel(host);
  const rotulo = dominio.split('.')[0] || '';
  if (u.username || u.password) sinais.push(achado('perigo', `O site de verdade é ${host}`, `O que vem antes do "@" (${textoDeFora(decodeURIComponent(u.username), 60)}) é só enfeite para enganar.`));
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) sinais.push(achado('atencao', 'O link é um número (IP), não um nome de site', 'Sites de bancos e lojas sempre usam nome.'));
  if (hostUnicode !== host) {
    const a = alfabetos(hostUnicode.replace(/\./g, ''));
    if (a.has('cirílico') || a.has('grego') || a.has('armênio')) sinais.push(achado('perigo', `O nome tem letras de outro alfabeto que imitam as nossas: ${textoDeFora(hostUnicode, 80)}`, `O endereço real é ${host}.`));
    else sinais.push(achado('info', `O nome tem acentos ou letras especiais: ${textoDeFora(hostUnicode, 80)}`, 'Confira se é mesmo o site que você conhece.'));
  }
  // o nome de uma marca num endereço que não é dela
  const tokens = host.split(/[.-]/).filter(Boolean);
  for (const [chave, m] of Object.entries(MARCAS)) {
    if (!temMarca(tokens, chave)) continue;
    if (m.dominios.some((d) => ehDoDominio(host, d))) continue;
    sinais.push(achado('perigo', `Usa o nome ${m.nome}, mas o site é ${dominio}`, `Os endereços de verdade de ${m.nome} terminam em ${m.dominios.join(' ou ')}.`));
    break;
  }
  const governoDeFora = /\.(?:gov|gob|gouv|govt)\.[a-z]{2}$|\.gov$/.test(host) && !/\.gov\.br$/.test(host);
  if (!ehDoDominio(host, 'gov.br') && !governoDeFora && (/gov[.-]?br/.test(host) || tokens.some((t) => GOVERNO.includes(t)))) {
    sinais.push(achado('perigo', `Parece do governo, mas o site é ${dominio}`, 'Todo site de verdade do governo termina em .gov.br.'));
  }
  // um nome quase igual ao de uma marca (nubamk, itaú com 1 no lugar do l...)
  if (rotulo.length >= 4 && !sinais.some((s) => s.nivel === 'perigo')) {
    for (const m of Object.values(MARCAS)) {
      const oficiais = m.dominios.map((d) => d.split('.')[0]).filter((o) => o !== rotulo && o.length >= 4);
      const leituras = desfazerTrocas(rotulo);
      const trocado = leituras.includes(rotulo) ? null : oficiais.find((o) => leituras.includes(o));
      const parecido = trocado || oficiais.find((o) => distancia(rotulo, o, 2) <= (o.length >= 7 ? 2 : 1));
      if (parecido && !m.dominios.includes(dominio)) {
        const original = m.dominios.find((d) => d.startsWith(`${parecido}.`));
        sinais.push(trocado
          ? achado('perigo', `${dominio} imita ${original} trocando letras por números`, `Golpistas registram nomes assim para parecer ${m.nome}.`)
          : achado('atencao', `${dominio} é quase igual a ${original}`, `Confira letra por letra: golpistas registram nomes parecidos com o de ${m.nome}.`));
        break;
      }
    }
  }
  if (HOSPEDAGEM_ABERTA.has(dominio)) sinais.push(achado('atencao', `Página numa hospedagem em que qualquer um publica (${dominio})`, 'Não é o site de uma empresa: páginas falsas de banco e de login moram muito nesses endereços.'));
  if (ENCURTADORES.has(dominio) || ENCURTADORES.has(host)) sinais.push(achado('atencao', `Link encurtado (${host})`, 'Não dá para saber para onde ele leva sem abrir. Golpes usam muito.', 'Desconfie, principalmente se pede login, pagamento ou para baixar algo.'));
  const tld = host.split('.').pop();
  if (TERMINACOES_SUSPEITAS.has(tld)) sinais.push(achado('atencao', `Termina em .${tld}`, 'Essa terminação é barata e muito usada em golpes (sites de verdade também usam, mas é raro em banco e governo).'));
  if (/\.apk(?:$|[?#])/i.test(u.pathname)) sinais.push(achado('perigo', 'O link baixa um app (arquivo .apk) fora da loja', 'É assim que os golpes de celular se instalam: o app pede acessibilidade e passa a controlar a tela.', 'Não instale. App de verdade se instala pela Play Store.'));
  if (protocolo === 'http') sinais.push(achado('atencao', 'Sem cadeado (http)', 'O que você digitar ali vai sem criptografia.', 'Nunca digite senha nem dados de cartão num site sem cadeado.'));
  if (u.port && !['80', '443'].includes(u.port)) sinais.push(achado('info', `Usa uma porta incomum (:${u.port})`));
  if (host.split('.').length - dominio.split('.').length >= 3) sinais.push(achado('info', 'Endereço com muitas partes antes do nome principal', `O nome principal é ${dominio}; o resto pode ser enfeite.`));
  if ((dominio.match(/-/g) || []).length >= 3) sinais.push(achado('info', 'Nome com muitos hífens', 'Comum em sites feitos para parecer outro.'));
  if (/(?:login|signin|entrar|seguranca|security|verifica|atualiza|desbloque|recadastr|resgat|premio|cupom|taxa|rastreio|regulariza|pix)/i.test(`${host}${u.pathname}`)
    && sinais.some((s) => s.nivel !== 'info')) {
    sinais.push(achado('atencao', 'Pede ação (login, atualizar, desbloquear, resgatar, pagar taxa)', 'Juntando com os outros sinais, é o formato típico de página falsa.'));
  }
  const nivel = sinais.reduce((n, s) => (NIVEIS[s.nivel] > NIVEIS[n] ? s.nivel : n), 'ok');
  return { link: textoDeFora(u.href, 300), host, hostUnicode, dominio, sinais, nivel };
}

/**
 * Pergunta à lista de sites perigosos da Cloudflare (o DNS 1.1.1.2 por HTTPS): um site bloqueado volta 0.0.0.0.
 * Só o nome do site vai. O endereço consultado é FIXO; o nome vai como parâmetro.
 * @returns {Promise<{ bloqueado: boolean, existe: boolean } | { erro: string }>}
 */
async function consultarReputacao(host, { fetchFn = globalThis.fetch, prazoMs = 7000 } = {}) {
  if (!/^[a-z0-9.-]{1,253}$/i.test(String(host || '')) || !String(host).includes('.')) return { erro: 'nome de site inválido para consultar' };
  if (typeof fetchFn !== 'function') return { erro: 'este Node não tem fetch' };
  const url = `https://security.cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`;
  try {
    const r = await fetchFn(url, { headers: { accept: 'application/dns-json' }, redirect: 'error', signal: AbortSignal.timeout(prazoMs) });
    if (!r.ok) return { erro: `a consulta respondeu ${r.status}` };
    const j = await r.json();
    const respostas = Array.isArray(j && j.Answer) ? j.Answer.filter((a) => a && a.type === 1).map((a) => String(a.data)) : [];
    if (j && j.Status === 3) return { bloqueado: false, existe: false };
    return { bloqueado: respostas.includes('0.0.0.0'), existe: respostas.length > 0 };
  } catch (e) {
    return { erro: `não deu para consultar (${String((e && (e.name === 'TimeoutError' ? 'sem resposta' : e.message)) || e).slice(0, 120)})` };
  }
}

/** Link completo: os sinais e, se a pessoa deixar, a consulta. */
async function verificarLink(texto, { consultar = true, fetchFn } = {}) {
  const r = analisarLink(texto);
  if (r.erro) return r;
  if (consultar && r.host && !/^\d/.test(r.host) && !r.host.includes(':')) {
    const c = await consultarReputacao(r.host, { fetchFn });
    r.consulta = c;
    if (c.bloqueado) r.sinais.unshift(achado('perigo', 'Está na lista de sites perigosos da Cloudflare', 'O site foi marcado como golpe ou vírus.'));
    else if (c.existe === false) r.sinais.push(achado('atencao', 'Esse site não existe (mais)', 'Golpes trocam de endereço o tempo todo; um link de um site que não existe veio de algum lugar estranho.'));
    r.nivel = r.sinais.reduce((n, s) => (NIVEIS[s.nivel] > NIVEIS[n] ? s.nivel : n), 'ok');
  }
  return r;
}

function conclusaoDoLink(r) {
  if (r.nivel === 'perigo') return 'TEM CARA DE GOLPE: não abra, não digite senha, não baixe nada. Se for do seu banco, entre pelo app oficial.';
  if (r.nivel === 'atencao') return 'Desconfie: tem sinais comuns de golpe. Se precisar, entre pelo app oficial ou digitando o endereço que você já conhece.';
  return 'Não achei os sinais comuns de golpe neste endereço. Isso não garante que o site é bom.';
}

// ---------------------------------------------------------------------------
// Mensagens
// ---------------------------------------------------------------------------
const SINAIS_MENSAGEM = Object.freeze([
  { re: /\b(?:troquei|mudei|perdi|novo)\b.{0,25}\b(?:n[uú]mero|celular|chip|whats(?:app)?|zap)\b|\b(?:esse|este)\s+(?:[eé]\s+)?(?:o\s+)?meu\s+(?:novo\s+)?(?:n[uú]mero|whats(?:app)?|zap)\b|\bsalv[ae]\s+(?:esse|este|o)\s+(?:novo\s+)?n[uú]mero\b|\bmeu\s+n[uú]mero\s+novo\b/i,
    nivel: 'perigo', titulo: 'Golpe do "troquei de número" (falso parente ou amigo)', detalhe: 'O golpista usa a foto de alguém que você conhece e logo pede um PIX.', fazer: 'Ligue para o número ANTIGO da pessoa (ou faça uma pergunta que só ela sabe) antes de qualquer coisa.' },
  { re: /\bc[oó]digo\b.{0,40}\b(?:verifica[cç][aã]o|confirma[cç][aã]o|seguran[cç]a|whats(?:app)?|sms|chegou|recebeu|6\s*d[ií]gitos)\b|\b(?:me\s+)?(?:passa|manda|envia|informe|confirme)\s+(?:o|esse|aquele)\s+c[oó]digo\b/i,
    nivel: 'perigo', titulo: 'Pede um código que chegou para você', detalhe: 'Com esse código, a pessoa entra no seu WhatsApp, banco ou e-mail.', fazer: 'Nunca passe códigos que chegam por SMS ou WhatsApp, para ninguém (nem para "o banco", nem para "o suporte").' },
  { re: /\b(?:instal[ea]r?|baix[ea]r?)\b.{0,40}\b(?:app|aplicativo|apk|anydesk|teamviewer|rustdesk|airdroid|atualiza[cç][aã]o)\b|\banydesk\b|\bteam\s?viewer\b|\bcompartilh(?:e|ar)\s+(?:a\s+)?(?:sua\s+)?tela\b/i,
    nivel: 'perigo', titulo: 'Pede para instalar um app ou mostrar a sua tela', detalhe: 'É como golpistas passam a controlar o celular (ou a ver as suas senhas) pela chamada de vídeo ou por um app de acesso remoto.', fazer: 'Banco nenhum pede isso. Desligue e ligue você para o número do cartão.' },
  { re: /\bcentral\s+de\s+(?:seguran[cç]a|atendimento|preven[cç][aã]o)\b|\bcompra\s+(?:suspeita|n[aã]o\s+reconhecida|aprovada)\b|\bcart[aã]o\s+(?:foi\s+)?(?:clonado|bloqueado)\b|\bestorno\b|\bsua\s+conta\s+(?:foi\s+|ser[aá]\s+)?(?:bloqueada|suspensa|invadida)\b/i,
    nivel: 'atencao', titulo: 'Diz que é a central do banco ou do cartão', detalhe: 'A "falsa central" assusta com uma compra ou um bloqueio para você agir rápido.', fazer: 'Desligue e ligue VOCÊ para o número que está atrás do cartão (de outro telefone, se der).' },
  { re: /\b(?:taxa|tarifa)\s+(?:de\s+)?(?:entrega|libera[cç][aã]o|alf[aâ]ndega|importa[cç][aã]o|envio|desembara[cç]o)\b|\bencomenda\s+(?:retida|taxada|parada|aguardando)\b|\bobjeto\s+(?:retido|taxado)\b/i,
    nivel: 'atencao', titulo: 'Cobra uma taxa de entrega ou de encomenda', detalhe: 'Golpe muito comum usando o nome dos Correios e de transportadoras.', fazer: 'Rastreie pelo site ou app oficial dos Correios (correios.com.br), nunca pelo link da mensagem.' },
  { re: /\b(?:voc[eê]|vc)\s+(?:foi|[eé])\s+(?:o\s+|a\s+)?(?:ganhador|ganhadora|sorteado|sorteada|premiado|premiada|contemplado|contemplada)\b|\bganhou\s+(?:um|uma|o|a)?\s*(?:pr[eê]mio|sorteio|iphone|pix)\b|\bresgat(?:e|ar)\s+(?:o\s+|seu\s+)?(?:pr[eê]mio|saldo|valor|benef[ií]cio|dinheiro)\b|\bvalores?\s+a\s+receber\b/i,
    nivel: 'atencao', titulo: 'Fala de prêmio, sorteio ou dinheiro para resgatar', detalhe: 'Prêmio de algo de que você não participou é golpe. Valores a receber de verdade só se consultam em gov.br.', fazer: 'Não clique. Para "valores a receber", entre você mesmo em valoresareceber.bcb.gov.br.' },
  { re: /\bcpf\b.{0,30}\b(?:bloquead[oa]|cancelad[oa]|irregular|suspens[oa])\b|\bregulariz(?:e|ar)\b.{0,40}\b(?:cpf|situa[cç][aã]o|pend[eê]ncia|d[ií]vida)\b|\bpend[eê]ncia\s+(?:na|com\s+a)\s+receita\b|\bd[ií]vida\s+ativa\b|\bmulta\b.{0,30}\b(?:vencida|pendente|detran)\b|\bcnh\b.{0,30}\b(?:suspensa|bloqueada|cassada)\b/i,
    nivel: 'atencao', titulo: 'Ameaça com CPF, Receita, multa ou CNH', detalhe: 'O governo não manda cobrança com link por WhatsApp ou SMS.', fazer: 'Consulte você mesmo pelo app ou site oficial (terminado em .gov.br).' },
  { re: /\b(?:trabalh[oe]|renda\s+extra|ganh[ea]r?)\b.{0,40}\b(?:em\s+casa|por\s+dia|por\s+tarefa|curtindo|avaliando)\b|\bganhe\s+r\$\s*\d+|\bcurtir\s+(?:v[ií]deos|posts)\b|\btarefas?\s+pagas?\b/i,
    nivel: 'atencao', titulo: 'Promete dinheiro fácil (curtir vídeos, tarefas)', detalhe: 'O golpe da "tarefa paga" paga pouco no começo e depois pede um depósito que você não vê mais.', fazer: 'Não deposite nada para "liberar" ganhos.' },
  { re: /\bboleto\b.{0,30}\b(?:atualizado|vencido|em\s+aberto|segunda\s+via|novo)\b|\bsegunda\s+via\b.{0,20}\bboleto\b/i,
    nivel: 'atencao', titulo: 'Manda um boleto "atualizado"', detalhe: 'Boleto falso tem o código de barras de outra conta.', fazer: 'Pegue a segunda via pelo app ou site oficial de quem cobra e confira o nome de quem recebe antes de pagar.' },
  { re: /\bpix\b|\btransfer[eê]ncia\b|\bdeposit[ae]r?\b|\bme\s+empresta\b|\bpreciso\s+de\s+(?:um\s+)?(?:dinheiro|grana|ajuda)\b/i,
    nivel: 'info', titulo: 'Pede dinheiro (PIX, transferência ou depósito)', detalhe: '', fazer: '' },
  { re: /\burgente\b|\bagora\s+mesmo\b|\bhoje\s+ainda\b|\bimediatamente\b|\b[uú]ltim[ao]\s+(?:chance|aviso|dia)\b|\bexpira\b|\bem\s+\d+\s+(?:horas|minutos)\b|\bsen[aã]o\b.{0,30}\b(?:bloque|cancel|perde)/i,
    nivel: 'info', titulo: 'Faz pressão para agir rápido', detalhe: '', fazer: '' },
  { re: /\bn[aã]o\s+(?:conte|fale|comente)\s+(?:pra|para|com)\s+ningu[eé]m\b|\bsegredo\b|\bsigilo\b/i,
    nivel: 'atencao', titulo: 'Pede segredo', detalhe: 'Golpistas pedem segredo para ninguém avisar você.', fazer: 'Conte para alguém de confiança antes de fazer qualquer coisa.' },
]);

const LINK_NO_TEXTO = /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[a-z0-9-]{2,63}(?:\.[a-z0-9-]{2,63})*\.(?:com|net|org|br|xyz|top|click|info|site|online|shop|app|io|me|ly|gl|co|cc|tk|ml|ga|cf|gq|icu|live|link)(?:\/[^\s<>"']*)?/gi;

/**
 * Os sinais de golpe numa mensagem (WhatsApp, SMS, e-mail) e dos links que estão nela.
 * @returns {Promise<{ sinais: Array, links: Array, nivel: string, conclusao: string }>}
 */
async function verificarMensagem(texto, { consultar = true, fetchFn } = {}) {
  const t = String(texto || '').slice(0, 20000);
  if (!t.trim()) return { erro: 'mande o texto da mensagem.' };
  const sinais = [];
  for (const s of SINAIS_MENSAGEM) if (s.re.test(t)) sinais.push(achado(s.nivel, s.titulo, s.detalhe, s.fazer));
  const pedeDinheiro = sinais.some((s) => s.titulo.startsWith('Pede dinheiro'));
  const pressa = sinais.some((s) => s.titulo.startsWith('Faz pressão'));
  if (pedeDinheiro && pressa) sinais.push(achado('atencao', 'Pede dinheiro COM pressa', 'É a combinação mais comum dos golpes.', 'Pare, respire e confirme por outro caminho (ligando para a pessoa ou para o banco).'));
  const vistos = new Set();
  const links = [];
  for (const m of t.matchAll(LINK_NO_TEXTO)) {
    const bruto = m[0].replace(/[).,;:!?]+$/, '');
    if (vistos.has(bruto.toLowerCase()) || links.length >= 5) continue;
    vistos.add(bruto.toLowerCase());
    const r = await verificarLink(bruto, { consultar, fetchFn });
    if (!r.erro) links.push(r);
  }
  for (const l of links) if (l.nivel === 'perigo' || l.nivel === 'atencao') sinais.push(achado(l.nivel, `Link suspeito: ${l.host || l.link}`, l.sinais.filter((s) => s.nivel !== 'info').map((s) => s.titulo).join('; ')));
  const nivel = sinais.reduce((n, s) => (NIVEIS[s.nivel] > NIVEIS[n] ? s.nivel : n), 'ok');
  const fortes = sinais.filter((s) => s.nivel === 'perigo' || s.nivel === 'atencao').length;
  let conclusao;
  if (nivel === 'perigo') conclusao = `TEM CARA DE GOLPE (${fortes} sinal(is) forte(s)): não clique, não pague, não passe códigos. Confirme por outro caminho.`;
  else if (nivel === 'atencao') conclusao = 'Tem sinais comuns de golpe: confirme por outro caminho antes de fazer qualquer coisa.';
  else conclusao = 'Não achei os sinais comuns de golpe. Isso não garante nada: na dúvida, confirme por outro caminho.';
  return { sinais, links, nivel, conclusao };
}

const DICAS = Object.freeze([
  'Banco, governo e lojas não pedem senha, código, PIX "de teste" nem para instalar app por mensagem ou ligação.',
  'Na dúvida, desligue e ligue VOCÊ para o número oficial (o de trás do cartão, o do app).',
  'WhatsApp: ligue a verificação em duas etapas (Configurações > Conta > Confirmação em duas etapas).',
  'Ninguém precisa ver a sua tela: não compartilhe a tela numa chamada de vídeo com quem você não conhece.',
  'Pediu dinheiro com pressa? Pare 5 minutos e confirme com a pessoa por outro caminho.',
]);

module.exports = {
  MARCAS, GOVERNO, ENCURTADORES, TERMINACOES_SUSPEITAS, HOSPEDAGEM_ABERTA, SINAIS_MENSAGEM, DICAS,
  dominioRegistravel, temMarca, alfabetos, distancia, desfazerTrocas, lerLink, analisarLink, consultarReputacao, verificarLink, conclusaoDoLink, verificarMensagem,
};
