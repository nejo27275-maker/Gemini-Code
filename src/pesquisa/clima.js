// src/pesquisa/clima.js (v0.112.0) — o tempo agora e nos próximos dias em qualquer cidade, para a busca na internet
// (src/pesquisa.js): o Open-Meteo, sem chave (CC BY 4.0). Da pessoa só sai o nome da cidade que ela perguntou.
'use strict';

const { condicao } = require('../tempo');
const { comoTexto, linha, objeto, lista, numero, semAcento, DIAS, comBusca, json } = require('./texto');

const LUGARES = 'https://geocoding-api.open-meteo.com';
const PREVISAO = 'https://api.open-meteo.com';

const ESTADOS = Object.freeze({
  __proto__: null, ac: 'acre', al: 'alagoas', ap: 'amapa', am: 'amazonas', ba: 'bahia', ce: 'ceara', df: 'distrito federal', es: 'espirito santo', go: 'goias', ma: 'maranhao',
  mt: 'mato grosso', ms: 'mato grosso do sul', mg: 'minas gerais', pa: 'para', pb: 'paraiba', pr: 'parana', pe: 'pernambuco', pi: 'piaui', rj: 'rio de janeiro', rn: 'rio grande do norte',
  rs: 'rio grande do sul', ro: 'rondonia', rr: 'roraima', sc: 'santa catarina', sp: 'sao paulo', se: 'sergipe', to: 'tocantins',
});
/** "previsão do tempo em Campinas SP amanhã" -> { nome: 'Campinas', regiao: 'sao paulo' } */
function lerLugar(texto) {
  let t = linha(texto, 120);
  t = t.replace(/^(?:qual (?:é )?|como (?:est[áa]|fica|vai estar) )?(?:[ao] )?(?:previs[ãa]o(?: do tempo)?|tempo|clima|temperatura|vai chover|chuva)\b(?:.{0,40}?\s(?:em|no|na|nos|nas|para|pra|de|do|da)\s+|\s+|$)/iu, '');
  for (let antes = ''; antes !== t;) { antes = t; t = t.replace(/[\s,]+(?:hoje|amanh[ãa]|agora|(?:n?est[ae]|n?o fim de|nos pr[óo]ximos|pr[óo]ximos)\b.{0,20}|depois)[?!.\s]*$/iu, '').replace(/[?!.\s]+$/, ''); }
  const partes = t.split(/\s*[,/()]\s*|\s+-\s+/).filter(Boolean);
  let nome = partes[0] || '';
  let regiao = partes.slice(1).map(semAcento).find(Boolean) || '';
  const fim = /^(.{2,})\s([A-Z]{2})$/.exec(nome);
  if (!regiao && fim && ESTADOS[fim[2].toLowerCase()]) { nome = fim[1]; regiao = fim[2].toLowerCase(); }
  return { nome: nome.slice(0, 80), regiao: ESTADOS[regiao] || regiao };
}

/** O tempo agora e nos próximos dias, em qualquer cidade. */
async function noTempo(buscar, { consulta }) {
  const { nome, regiao } = lerLugar(consulta);
  if (nome.length < 2) return [];
  const g = await json(buscar, comBusca(LUGARES, '/v1/search', { name: nome, count: '10', language: 'pt', format: 'json' }));
  const achados = lista(objeto(g) ? g.results : null).map((r) => ({
    nome: linha(r.name, 80), estado: linha(r.admin1, 80), pais: linha(r.country, 80), sigla: comoTexto(r.country_code).toUpperCase(),
    lat: numero(r.latitude, -90, 90), lon: numero(r.longitude, -180, 180), gente: numero(r.population, 0, 1e9) || 0,
  })).filter((r) => r.nome && r.lat !== null && r.lon !== null);
  const daRegiao = regiao ? achados.filter((r) => [r.estado, r.pais, r.sigla].some((x) => semAcento(x) === regiao)) : [];
  // entre cidades de mesmo nome vale a maior; a do Brasil só perde para uma dez vezes maior ("Santiago" é a do Chile)
  const peso = (r) => (semAcento(r.nome) === semAcento(nome) ? 1e9 : 0) + r.gente * (r.sigla === 'BR' ? 10 : 1);
  const lugar = (daRegiao.length ? daRegiao : achados).sort((a, b) => peso(b) - peso(a))[0];
  if (!lugar) return [];
  const p = await json(buscar, comBusca(PREVISAO, '/v1/forecast', {
    latitude: lugar.lat.toFixed(2), longitude: lugar.lon.toFixed(2), timezone: 'auto', forecast_days: '7',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max',
  }));
  const c = objeto(p) && objeto(p.current) ? p.current : {};
  const d = objeto(p) && objeto(p.daily) ? p.daily : {};
  const graus = (v) => { const n = numero(v, -90, 65); return n === null ? '' : `${Math.round(n)}°`; };
  const linhas = [];
  if (graus(c.temperature_2m)) {
    const partes = [graus(c.temperature_2m), graus(c.apparent_temperature) && `sensação de ${graus(c.apparent_temperature)}`, condicao(c.weather_code)];
    if (numero(c.relative_humidity_2m, 0, 100) !== null) partes.push(`umidade ${Math.round(c.relative_humidity_2m)}%`);
    if (numero(c.wind_speed_10m, 0, 400) !== null) partes.push(`vento ${Math.round(c.wind_speed_10m)} km/h`);
    linhas.push(`Agora: ${partes.filter(Boolean).join(', ')}.`);
  }
  const dias = Array.isArray(d.time) ? d.time.slice(0, 7) : [];
  dias.forEach((dia, i) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(comoTexto(dia));
    const de = (campo) => (Array.isArray(d[campo]) ? d[campo][i] : null);
    if (!m || (!graus(de('temperature_2m_max')) && !graus(de('temperature_2m_min')))) return;
    const chuva = numero(de('precipitation_probability_max'), 0, 100);
    const mm = numero(de('precipitation_sum'), 0, 2000);
    const partes = [`${graus(de('temperature_2m_min')) || '?'} a ${graus(de('temperature_2m_max')) || '?'}`, condicao(de('weather_code'))];
    if (chuva !== null) partes.push(`chance de chuva ${Math.round(chuva)}%${mm ? ` (${mm.toFixed(1).replace('.', ',')} mm)` : ''}`);
    linhas.push(`${i === 0 ? 'Hoje, ' : i === 1 ? 'Amanhã, ' : ''}${DIAS[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()]} ${m[3]}/${m[2]}: ${partes.filter(Boolean).join(', ')}.`);
  });
  if (!linhas.length) return [];
  const onde = [lugar.nome, lugar.estado, lugar.pais].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
  return [{ titulo: `O tempo em ${onde}`, uri: 'https://open-meteo.com/', site: 'Open-Meteo', trecho: linhas.join('\n') }];
}

module.exports = { LUGARES, PREVISAO, lerLugar, noTempo };
