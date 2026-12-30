// src/pesquisa/clima.js (v0.112.0) — o tempo agora e nos próximos dias em qualquer cidade, e que horas são nela, para a busca
// na internet (src/pesquisa.js): o Open-Meteo, sem chave (CC BY 4.0). Da pessoa só sai o nome da cidade que ela perguntou;
// a hora daqui é a do próprio aparelho, sem internet.
'use strict';

const { condicao } = require('../condicaoDoTempo');
const { comoTexto, linha, objeto, lista, numero, semAcento, DIAS, dois, comBusca, json } = require('./texto');
const { ESTADOS, conhecidos, siglaDoPais } = require('./lugares');

const LUGARES = 'https://geocoding-api.open-meteo.com';
const PREVISAO = 'https://api.open-meteo.com';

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

/** Os lugares com esse nome no serviço de cidades, do mais provável para o menos: { nome, estado, pais, lat, lon, fuso }. */
async function noServicoDeCidades(buscar, { nome, regiao }) {
  if (nome.length < 2) return [];
  // com o estado ou o país dito, a lista inteira: "Santa Cruz, RN" não está entre as dez primeiras Santa Cruz do mundo
  const g = await json(buscar, comBusca(LUGARES, '/v1/search', { name: nome, count: regiao ? '100' : '20', language: 'pt', format: 'json' }));
  const tudo = lista(objeto(g) ? g.results : null).map((r) => ({
    nome: linha(r.name, 80), estado: linha(r.admin1, 80), pais: linha(r.country, 80), sigla: comoTexto(r.country_code).toUpperCase(), tipo: comoTexto(r.feature_code),
    lat: numero(r.latitude, -90, 90), lon: numero(r.longitude, -180, 180), gente: numero(r.population, 0, 2e9) || 0, fuso: linha(r.timezone, 60),
  })).filter((r) => r.nome && r.lat !== null && r.lon !== null);
  const daGente = tudo.filter((r) => /^(?:|PPL.*|PCL.*|ADM.*|ISL.*)$/.test(r.tipo)); // sem os aeroportos e as montanhas de mesmo nome
  const mesmoNome = (r) => semAcento(r.nome) === semAcento(nome);
  let achados = daGente.length ? daGente : tudo;
  if (regiao) {
    const pais = siglaDoPais(regiao);
    const daRegiao = achados.filter((r) => (pais && r.sigla === pais) || [r.estado, r.pais, r.sigla].some((x) => semAcento(x) === regiao));
    // o estado errado ("Campinas, RJ"): a cidade de mesmo nome no Brasil; em outro país, não é a que a pessoa quis
    achados = daRegiao.length ? daRegiao : achados.filter((r) => mesmoNome(r) && (Object.values(ESTADOS).includes(regiao) ? r.sigla === 'BR' : !pais));
  }
  // O serviço traz também os nomes que só começam igual. O nome exato vale trinta vezes a gente que tem, e o Brasil, dez:
  // "Santa Maria" é a do Rio Grande do Sul, e um lugarejo não passa na frente da cidade grande que todo mundo quer dizer.
  const peso = (r) => (mesmoNome(r) ? 30 * Math.max(r.gente, 500) : r.gente) * (r.sigla === 'BR' ? 10 : 1);
  return achados.sort((a, b) => peso(b) - peso(a));
}
/** Os lugares que a pessoa quis dizer: { lugares, doPais?, daLista? } (null: não achou). */
async function acharLugares(buscar, pedido) {
  const daqui = conhecidos(pedido);
  if (daqui) return { ...daqui, daLista: true };
  const [lugar] = await noServicoDeCidades(buscar, pedido);
  return lugar ? { lugares: [lugar] } : null;
}

/**
 * v0.114.0: as cidades com esse nome, para a pessoa escolher a dela (o tempo do Meu dia e das automações), a mais provável
 * primeiro: [{ nome, onde: 'São Paulo, Brasil', lat, lon }]. Vai para fora só o nome escrito.
 */
async function procurarCidades(buscar, texto, { quantas = 6 } = {}) {
  const pedido = lerLugar(texto);
  const daqui = conhecidos(pedido);
  let doServico = [];
  try { doServico = await noServicoDeCidades(buscar, pedido); } catch (e) { if (!daqui) throw e; } // sem internet, valem as da lista
  const todas = [];
  const perto = (a, b) => Math.abs(a.lat - b.lat) < 0.3 && Math.abs(a.lon - b.lon) < 0.3;
  for (const c of [...(daqui ? daqui.lugares : []), ...doServico]) if (todas.length < quantas && !todas.some((x) => perto(x, c))) todas.push(c);
  const duasCasas = (n) => Math.round(n * 100) / 100;
  return todas.map((c) => ({ nome: c.nome, onde: [c.estado, c.pais].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), lat: duasCasas(c.lat), lon: duasCasas(c.lon) }));
}
const ondeFica = (lugar) => [lugar.nome, lugar.estado, lugar.pais].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');

/** O tempo agora e nos próximos dias, em qualquer cidade. */
async function noTempo(buscar, { consulta }) {
  const achado = await acharLugares(buscar, lerLugar(consulta));
  if (!achado) return [];
  const lugar = achado.lugares[0];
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
  return [{ titulo: `O tempo em ${ondeFica(lugar)}`, uri: 'https://open-meteo.com/', site: 'Open-Meteo', trecho: linhas.join('\n') }];
}

// ---------------------------------------------------------------------------
// que horas são
// ---------------------------------------------------------------------------
/** O relógio num fuso: { texto: "17:55 de terça, 29/12/2026", minutos: -180 } (null: o aparelho não conhece esse fuso). */
function relogioEm(fuso, agora) {
  let partes;
  try {
    partes = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(agora)).map((p) => [p.type, Number(p.value)]));
  } catch { return null; }
  const { year, month, day, hour, minute } = partes;
  const la = Date.UTC(year, month - 1, day, hour, minute);
  if (!Number.isFinite(la)) return null;
  return { texto: `${dois(hour)}:${dois(minute)} de ${DIAS[new Date(la).getUTCDay()]}, ${dois(day)}/${dois(month)}/${year}`, minutos: Math.round((la - agora) / 60000 / 15) * 15 };
}
const comoUtc = (minutos) => { const m = Math.abs(minutos); return `UTC${minutos < 0 ? '-' : '+'}${Math.floor(m / 60)}${m % 60 ? `:${dois(m % 60)}` : ''}`; };
const emHoras = (minutos) => { const h = Math.floor(minutos / 60); const m = minutos % 60; return [h && `${h} hora${h > 1 ? 's' : ''}`, m && `${m} minutos`].filter(Boolean).join(' e '); };
const fusoDaqui = () => { try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
/** O lugar de "que horas são em Tóquio?" ('' quando a pergunta é a hora daqui). */
function lugarDaHora(texto) {
  const t = linha(texto, 120).replace(/^(?:(?:que|qual) (?:(?:s[ãa]o|[ée]|eh) )?(?:as |a )?)?horas?(?!\p{L})(?:\s+(?:s[ãa]o|[ée]|eh|certa|atual|agora|neste momento)(?!\p{L}))*/iu, '').replace(/^[\s,?!.]*(?:(?:em|no|na|nos|nas|de|do|da)\s+)?/iu, '');
  const { nome, regiao } = lerLugar(t);
  return /^(?:|aqui|agora|hoje|local|certa|atual|neste momento|meu (?:celular|aparelho|computador))$/.test(semAcento(nome)) ? { nome: '', regiao: '' } : { nome, regiao };
}
/** O fuso de um lugar que o serviço de cidades trouxe sem ele (um país inteiro). */
async function fusoDe(buscar, lugar) {
  const p = await json(buscar, comBusca(PREVISAO, '/v1/forecast', { latitude: lugar.lat.toFixed(2), longitude: lugar.lon.toFixed(2), timezone: 'auto', current: 'temperature_2m' }));
  return linha(objeto(p) ? p.timezone : '', 60);
}
/** Que horas são: no lugar que a busca diz, ou neste aparelho. Só um lugar fora da nossa lista precisa de internet. */
async function noRelogio(buscar, { consulta }, agora) {
  const pedido = lugarDaHora(consulta);
  const aqui = relogioEm(fusoDaqui(), agora);
  const NO_APARELHO = { uri: '', site: 'o relógio do aparelho' };
  if (!pedido.nome) return aqui ? [{ titulo: 'A hora neste aparelho', ...NO_APARELHO, trecho: `Agora são ${aqui.texto} (${fusoDaqui()}, ${comoUtc(aqui.minutos)}).` }] : [];
  const achado = await acharLugares(buscar, pedido);
  if (!achado) return [];
  const horas = [];
  for (const lugar of achado.lugares) {
    const fuso = lugar.fuso || await fusoDe(buscar, lugar);
    const la = fuso ? relogioEm(fuso, agora) : null;
    if (la) horas.push({ lugar, fuso, la });
  }
  if (!horas.length) return [];
  const fonte = achado.daLista ? NO_APARELHO : { uri: 'https://open-meteo.com/', site: 'Open-Meteo (o fuso) e o relógio do aparelho' };
  const daqui = aqui ? `\nNo aparelho da pessoa são ${aqui.texto} (${comoUtc(aqui.minutos)})` : '';
  if (horas.length > 1) {
    return [{ titulo: `A hora: ${achado.doPais}`, ...fonte, trecho: `${achado.doPais}, com mais de um fuso horário. Agora são:\n${horas.map(({ lugar, la }) => `- ${la.texto} em ${[...new Set([lugar.nome, lugar.estado].filter(Boolean))].join(', ')} (${comoUtc(la.minutos)})`).join('\n')}${daqui && `${daqui}.`}` }];
  }
  const [{ lugar, fuso, la }] = horas;
  const mais = aqui ? la.minutos - aqui.minutos : 0;
  return [{
    titulo: `A hora em ${ondeFica(lugar)}`, ...fonte,
    trecho: `Agora são ${la.texto} em ${ondeFica(lugar)} (${fuso}, ${comoUtc(la.minutos)}).${!aqui ? '' : mais ? `${daqui}: lá são ${emHoras(Math.abs(mais))} a ${mais > 0 ? 'mais' : 'menos'}.` : '\nÉ a mesma hora do aparelho da pessoa.'}`,
  }];
}

module.exports = { LUGARES, PREVISAO, lerLugar, acharLugares, procurarCidades, lugarDaHora, noTempo, noRelogio };
