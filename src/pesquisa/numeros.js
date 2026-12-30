// src/pesquisa/numeros.js (v0.112.0) — os números da busca na internet (src/pesquisa.js), direto de quem os publica:
//   - as moedas (a PTAX do Banco Central), hoje e o dia útil anterior;
//   - os juros, a inflação, a poupança, o salário mínimo e o desemprego (as séries do Banco Central, o SGS);
//   - as criptomoedas em reais (o Mercado Bitcoin, uma corretora: é o preço dela).
'use strict';

const { comoTexto, linha, objeto, lista, numero, numeroEmTexto, MESES, dois, dataDe, daIso, dinheiro, porCento, json } = require('./texto');

const PTAX = 'https://olinda.bcb.gov.br';
const SERIES = 'https://api.bcb.gov.br';
const CRIPTO = 'https://api.mercadobitcoin.net';

// ---------------------------------------------------------------------------
// as moedas
// ---------------------------------------------------------------------------
const MOEDAS = Object.freeze([
  ['CAD', 'dólar canadense', /d[óo]lar(?:es)? canadense|\bcad\b/iu], ['AUD', 'dólar australiano', /d[óo]lar(?:es)? australiano|\baud\b/iu],
  ['USD', 'dólar', /d[óo]lar(?:es)?|\busd\b|us\$/iu], ['EUR', 'euro', /\beuros?\b|\beur\b|€/iu], ['GBP', 'libra esterlina', /\blibras?\b|\bgbp\b|£/iu],
  ['JPY', 'iene', /\bienes?\b|\byen\b|\bjpy\b/iu], ['CHF', 'franco suíço', /francos? su[íi]ço|\bchf\b/iu], ['SEK', 'coroa sueca', /coroas? sueca|\bsek\b/iu],
  ['NOK', 'coroa norueguesa', /coroas? norueguesa|\bnok\b/iu], ['DKK', 'coroa dinamarquesa', /coroas? dinamarquesa|\bdkk\b/iu],
]);
const CRIPTOS = Object.freeze([
  ['BTC', 'Bitcoin', /\bbitcoins?\b|\bbtc\b/iu], ['ETH', 'Ethereum', /\bethereum\b|\bether\b|\beth\b/iu], ['SOL', 'Solana', /\bsolana\b/iu], ['XRP', 'XRP', /\bxrp\b|\bripple\b/iu],
  ['ADA', 'Cardano', /\bcardano\b/iu], ['DOGE', 'Dogecoin', /\bdogecoins?\b|\bdoge\b/iu], ['LTC', 'Litecoin', /\blitecoins?\b|\bltc\b/iu], ['USDT', 'Tether', /\btether\b|\busdt\b/iu], ['USDC', 'USD Coin', /\busdc\b/iu],
]);
/** Todas as que o texto cita ("dólar e euro"); "dólar canadense" não conta também como o dólar. */
function citadas(tabela, texto) {
  let t = comoTexto(texto).slice(0, 200);
  return tabela.filter(([, , re]) => { if (!re.test(t)) return false; t = t.replace(re, ' '); return true; }).slice(0, 3);
}
const moedasDe = (texto) => citadas(MOEDAS, texto);
const criptosDe = (texto) => citadas(CRIPTOS, texto);

/** Um número escrito por gente: "1.500,50" -> 1500.5, "1,5 mil" -> 1500, "10.000" -> 10000 (null: não é um). */
function lerNumero(texto, vezes = '') {
  const t = comoTexto(texto).replace(/[.,]$/, '');
  if (!/^\d[\d.,]{0,20}$/.test(t)) return null;
  // o último sinal é a vírgula dos centavos, a não ser que venha antes de três algarismos ("10.000"; mas "0,005" é menos que 1)
  const m = /^0[.,](\d{1,10})$/.test(t) ? ['', '0', t.slice(2)] : /^([\d.,]*?)(?:[.,](\d{1,2}|\d{4,8}))?$/.exec(t);
  const n = Number(`${m[1].replace(/[.,]/g, '')}${m[2] ? `.${m[2]}` : ''}`) * (/^mil$/i.test(vezes) ? 1e3 : /^mi/i.test(vezes) ? 1e6 : /^bi/i.test(vezes) ? 1e9 : 1);
  return Number.isFinite(n) && n > 0 && n <= 1e13 ? n : null;
}
const QUANTIA = '(\\d[\\d.,]*)\\s*(mil(?:h[õo]es|h[ãa]o)?|bi(?:lh[õo]es|lh[ãa]o))?(?!\\p{L})\\s*(?:de\\s+)?';
/** Quanto a pessoa quer converter: { valor, deReais } ("500 reais em euro": deReais) ou null. */
function quantiaDe(texto, re) {
  const t = comoTexto(texto).slice(0, 200);
  const daMoedaDela = new RegExp(`${QUANTIA}(?:${re.source})|(?:us\\$|€|£)\\s*(\\d[\\d.,]*)`, 'iu').exec(t);
  const emReais = new RegExp(`r\\$\\s*(\\d[\\d.,]*)\\s*(mil(?:h[õo]es|h[ãa]o)?|bi(?:lh[õo]es|lh[ãa]o))?|${QUANTIA}(?:reais|real)(?!\\p{L})`, 'iu').exec(t);
  if (daMoedaDela) { const valor = lerNumero(daMoedaDela[1] || daMoedaDela[3], daMoedaDela[2]); if (valor) return { valor, deReais: false }; }
  if (emReais) { const valor = lerNumero(emReais[1] || emReais[3], emReais[2] || emReais[4]); if (valor) return { valor, deReais: true }; }
  return null;
}
const comPontos = (n, casas) => dinheiro(n, casas).slice(3);
/** A conta pronta, no preço do dia (uma IA erra a multiplicação). */
function convertido(texto, [codigo, , re], preco) {
  const q = quantiaDe(texto, re);
  if (!q || (q.valor === 1 && !q.deReais)) return '';
  const escrito = (n) => (Number.isInteger(n) ? comPontos(n, 0) : n < 1 ? comPontos(n, 8).replace(/0+$/, '') : comPontos(n, 2));
  return q.deReais ? ` ${dinheiro(q.valor)} = ${escrito(q.valor / preco)} ${codigo}.` : ` ${escrito(q.valor)} ${codigo} = ${dinheiro(q.valor * preco)}.`;
}

/** A cotação oficial (PTAX) mais nova de uma moeda e a do dia útil anterior. */
async function daMoeda(buscar, moeda, agora, consulta = '') {
  const [codigo, nome] = moeda;
  const dia = (ms) => { const d = new Date(ms); return `'${dois(d.getMonth() + 1)}-${dois(d.getDate())}-${d.getFullYear()}'`; };
  // o OData pede os @parâmetros assim, no endereço; um período de 12 dias passa por qualquer feriado
  const j = await json(buscar, `${PTAX}/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?`
    + `%40moeda='${codigo}'&%40dataInicial=${dia(agora - 12 * 86400000)}&%40dataFinalCotacao=${dia(agora)}&%24top=100&%24format=json`);
  const cotacoes = lista(objeto(j) ? j.value : null).map((v) => {
    const hora = /^\d{4}-\d\d-\d\d[ T](\d\d:\d\d)/.exec(comoTexto(v.dataHoraCotacao));
    const compra = numero(v.cotacaoCompra, 1e-6, 1000);
    const venda = numero(v.cotacaoVenda, 1e-6, 1000);
    return hora && compra && venda ? { em: v.dataHoraCotacao.slice(0, 16), data: daIso(v.dataHoraCotacao), hora: hora[1], compra, venda, boletim: linha(v.tipoBoletim, 40) } : null;
  }).filter(Boolean).sort((a, b) => (a.em < b.em ? 1 : -1));
  if (!cotacoes.length) return null;
  const ultima = cotacoes[0];
  const antes = cotacoes.find((c) => c.data !== ultima.data);
  const variou = antes ? ((ultima.venda / antes.venda) - 1) * 100 : 0;
  return {
    titulo: `Cotação oficial (PTAX): ${nome}`, uri: 'https://dadosabertos.bcb.gov.br/dataset/taxas-de-cambio-todos-os-boletins-diarios', site: 'Banco Central do Brasil', quando: `${ultima.data} às ${ultima.hora}`,
    trecho: `1 ${codigo} = ${dinheiro(ultima.compra, 4)} (compra) e ${dinheiro(ultima.venda, 4)} (venda)${ultima.boletim ? `, boletim "${ultima.boletim}"` : ''}.${convertido(consulta, moeda, ultima.venda)}`
      + `${antes ? ` No dia útil anterior (${antes.data}), a venda era ${dinheiro(antes.venda, 4)}: ${variou >= 0 ? 'alta' : 'queda'} de ${porCento(Math.abs(variou))}.` : ''}`
      + ' É a taxa de referência do Banco Central; a do cartão e a da casa de câmbio são mais altas.',
  };
}

// ---------------------------------------------------------------------------
// as séries do Banco Central
// ---------------------------------------------------------------------------
/** A página de uma série para gente ler: o gráfico dela no próprio Banco Central, com o nome completo. */
const paginaDaSerie = (n) => `https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?method=consultarGraficoPorId&hdOidSeriesSelecionadas=${n}`;
const doMes = (data) => { const m = /^\d\d\/(\d\d)\/(\d{4})$/.exec(data); return m && MESES[Number(m[1]) - 1] ? `${MESES[Number(m[1]) - 1]} de ${m[2]}` : data; };
const INDICES = Object.freeze([
  { re: /\bselic\b|juros? b[áa]sic|taxa b[áa]sica|\bcopom\b/iu, series: [432], nome: 'Taxa Selic', uri: 'https://www.bcb.gov.br/controleinflacao/historicotaxasjuros', diz: ([s]) => `Meta da taxa Selic (os juros básicos), definida pelo Copom: ${porCento(s.valor)} ao ano.` },
  { re: /\bcdi\b/iu, series: [4389], nome: 'CDI', uri: paginaDaSerie(4389), diz: ([s]) => `CDI: ${porCento(s.valor)} ao ano (taxa do dia ${s.data}).` },
  { re: /infla[çc][ãa]o|\bipca\b/iu, series: [433, 13522], nome: 'Inflação (IPCA)', uri: 'https://www.ibge.gov.br/explica/inflacao.php', diz: ([mes, ano]) => [mes && `IPCA de ${doMes(mes.data)}: ${porCento(mes.valor)}.`, ano && `Acumulado em 12 meses até ${doMes(ano.data)}: ${porCento(ano.valor)}.`].filter(Boolean).join(' ') },
  { re: /\binpc\b/iu, series: [188], nome: 'INPC', uri: paginaDaSerie(188), diz: ([s]) => `INPC de ${doMes(s.data)}: ${porCento(s.valor)}.` },
  { re: /poupan[çc]a/iu, series: [195], nome: 'Rendimento da poupança', uri: paginaDaSerie(195), diz: ([s]) => `Um depósito feito em ${s.data} rende ${porCento(s.valor, 4)} em um mês (depósitos a partir de 04/05/2012).` },
  { re: /sal[áa]rio[ -]m[íi]nimo/iu, series: [1619], nome: 'Salário mínimo', uri: paginaDaSerie(1619), diz: ([s]) => `Salário mínimo nacional em ${doMes(s.data)}: ${dinheiro(s.valor)}.` },
  { re: /desemprego|desocupa[çc][ãa]o/iu, series: [24369], nome: 'Taxa de desemprego', uri: 'https://www.ibge.gov.br/explica/desemprego.php', diz: ([s]) => `Taxa de desocupação (PNAD Contínua, do IBGE), trimestre encerrado em ${doMes(s.data)}: ${porCento(s.valor, 1)}.` },
]);
const indicesDe = (texto) => { const t = comoTexto(texto).slice(0, 200); return INDICES.filter((i) => i.re.test(t)).slice(0, 4); };

/**
 * Os `quantos` valores mais novos de uma série, do mais novo para o mais velho: [{ data: "01/11/2026", valor }]. A ordem em que
 * ele manda varia de uma para outra. v0.115.0: às vezes o Banco Central responde "nada mudou" (HTTP 304) a quem nunca perguntou,
 * e repete no mesmo endereço. Pedir um valor a mais é outro endereço, com a mesma resposta dentro.
 */
async function daSerie(buscar, n, quantos = 3) {
  for (let q = quantos; ; q++) {
    try {
      const j = await json(buscar, `${SERIES}/dados/serie/bcdata.sgs.${n}/dados/ultimos/${q}?formato=json`);
      return lista(j).map((x) => ({ data: comoTexto(x.data), valor: numeroEmTexto(x.valor, -100, 1e7) }))
        .filter((x) => /^\d\d\/\d\d\/\d{4}$/.test(x.data) && x.valor !== null)
        .sort((a, b) => (b.data.split('/').reverse().join('') > a.data.split('/').reverse().join('') ? 1 : -1)).slice(0, quantos);
    } catch (e) { if (!e || e.status !== 304 || q >= quantos + 2) throw e; }
  }
}
async function doIndice(buscar, indice, agora) {
  const valores = await Promise.all(indice.series.map(async (n) => (await daSerie(buscar, n))[0] || null));
  if (!valores.some(Boolean) || (indice.series.length === 1 && !valores[0])) return null;
  return { titulo: indice.nome, uri: indice.uri, site: 'Banco Central do Brasil', quando: `consultado em ${dataDe(agora)}`, trecho: indice.diz(valores) };
}

// ---------------------------------------------------------------------------
// as criptomoedas
// ---------------------------------------------------------------------------
async function nasCriptos(buscar, moedas, consulta = '') {
  const j = await json(buscar, `${CRIPTO}/api/v4/tickers?symbols=${moedas.map(([c]) => `${c}-BRL`).join(',')}`);
  return moedas.map((moeda) => {
    const [codigo, nome] = moeda;
    const t = lista(j).find((x) => x.pair === `${codigo}-BRL`);
    const de = (campo) => (t ? numeroEmTexto(t[campo], 1e-9, 1e10) : null);
    const [agora, abriu, alto, baixo] = ['last', 'open', 'high', 'low'].map(de);
    if (!agora) return null;
    const casas = agora < 10 ? 4 : 2;
    const variou = abriu ? ((agora / abriu) - 1) * 100 : null;
    const em = Number.isSafeInteger(t.date) && t.date > 0 && t.date < 1e11 ? new Date(t.date * 1000) : null;
    return {
      titulo: `Preço do ${nome} em reais`, uri: 'https://www.mercadobitcoin.com.br/', site: 'Mercado Bitcoin (corretora)', ...(em ? { quando: `${dataDe(em.getTime())} às ${dois(em.getHours())}:${dois(em.getMinutes())}` } : {}),
      trecho: `1 ${codigo} = ${dinheiro(agora, casas)} (última negociação nesta corretora).${convertido(consulta, moeda, agora)}${variou === null ? '' : ` Nas últimas 24 horas: ${variou >= 0 ? 'alta' : 'queda'} de ${porCento(Math.abs(variou))}`}${variou !== null && alto && baixo ? `, entre ${dinheiro(baixo, casas)} e ${dinheiro(alto, casas)}.` : variou === null ? '' : '.'} O preço muda a cada minuto e de uma corretora para outra.`,
    };
  }).filter(Boolean);
}

/**
 * Tudo o que a busca pede e tem número: moedas, índices e criptomoedas (juntos, quando ela cita mais de um). Um que falha não
 * leva os outros. @returns {Promise<{ itens: object[], falhas: string[] }>}
 */
async function nosNumeros(buscar, { consulta, ingles = '' }, agora) {
  const falhas = [];
  const tentar = async (nome, fn) => { try { return await fn(); } catch (e) { falhas.push(`${nome}: ${linha(e && e.message, 120) || 'não respondeu'}`); return null; } };
  const de = (fn) => { const a = fn(consulta); return a.length ? a : fn(ingles); };
  const criptos = de(criptosDe);
  const partes = await Promise.all([
    ...de(moedasDe).map((m) => tentar('Banco Central', () => daMoeda(buscar, m, agora, consulta))), ...de(indicesDe).map((i) => tentar('Banco Central', () => doIndice(buscar, i, agora))),
    ...(criptos.length ? [tentar('Mercado Bitcoin', () => nasCriptos(buscar, criptos, consulta))] : []),
  ]);
  return { itens: partes.flat().filter(Boolean), falhas: [...new Set(falhas)] };
}
const temNumero = (texto) => Boolean(moedasDe(texto).length || indicesDe(texto).length || criptosDe(texto).length);
/** O texto sem os nomes dos números que ele cita (null: não cita nenhum). */
function semNumeros(texto) {
  if (!temNumero(texto)) return null;
  let t = comoTexto(texto).slice(0, 200);
  for (const re of [...MOEDAS.map((m) => m[2]), ...CRIPTOS.map((m) => m[2]), ...INDICES.map((i) => i.re)]) t = t.replace(re, ' ');
  return t;
}
/** A busca é só o nome de um número ou de vários ("dólar e euro", "taxa selic")? */
function soNumeros(texto) {
  const t = semNumeros(texto);
  return t !== null && !t.replace(/[?!.,;/+-]/g, ' ').split(/\s+/).some((p) => p && !/^(?:e|ou|o|a|os|as|do|da|de|taxa|rendimento|comercial)$/i.test(p));
}

module.exports = { PTAX, SERIES, CRIPTO, INDICES, moedasDe, criptosDe, indicesDe, temNumero, semNumeros, soNumeros, nosNumeros, lerNumero, quantiaDe, daSerie, paginaDaSerie };
