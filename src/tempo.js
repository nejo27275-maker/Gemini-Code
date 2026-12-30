// src/tempo.js (v0.70.0) — a previsão do tempo de hoje e de amanhã para a página "Meu dia": o Open-Meteo (sem chave), para as
// capitais da lista das automações (src/automacoes/fluxos.js) ou, v0.114.0, para qualquer cidade que a pessoa procurar e
// escolher. Sai só a latitude e a longitude com 2 casas (e, ao procurar, o nome escrito), pelo mesmo caminho seguro do nó
// "http" (src/redeSegura.js), com prazo e um cache de 30 minutos por lugar (abrir a página de novo não pede de novo). O
// número de cada dia vem conferido: um valor estranho vira "sem dado", nunca texto da resposta.
'use strict';

const { CIDADES, cidade: acharCidade } = require('./automacoes/fluxos');
const { condicao } = require('./condicaoDoTempo');
const { comOutraTentativa } = require('./pesquisa/tentativa');
const { semControlesInvisiveis } = require('./ui/textoSeguro');

const HOST = 'api.open-meteo.com';
const MAX_CACHE = 50;
const CACHE_MS = 30 * 60 * 1000;
const PRAZO_MS = 12000;

/** O endereço da previsão (hoje e amanhã: máxima, mínima, chance de chuva e o código do tempo), no fuso do lugar. */
function enderecoDaPrevisao({ lat, lon }, { comCodigo = true } = {}) {
  const q = new URLSearchParams({
    latitude: String(Math.round(Number(lat) * 100) / 100), longitude: String(Math.round(Number(lon) * 100) / 100),
    daily: `${comCodigo ? 'weather_code,' : ''}temperature_2m_max,temperature_2m_min,precipitation_probability_max`,
    timezone: 'auto', forecast_days: '2',
  });
  return `https://${HOST}/v1/forecast?${q}`;
}

/** Um número da resposta (ou null): só um número de verdade, dentro de uma faixa que faz sentido. */
function numero(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null;
}

/** A resposta do Open-Meteo -> { hoje, amanha } (cada um { max, min, chuva, condicao }). */
function lerPrevisao(json) {
  const d = json && typeof json === 'object' ? json.daily : null;
  if (!d || typeof d !== 'object') throw new Error('a previsão veio num formato inesperado');
  const lista = (nome) => (Array.isArray(d[nome]) ? d[nome] : []);
  const dia = (i) => ({
    max: numero(lista('temperature_2m_max')[i], -60, 60), min: numero(lista('temperature_2m_min')[i], -60, 60),
    chuva: numero(lista('precipitation_probability_max')[i], 0, 100), condicao: condicao(lista('weather_code')[i]),
  });
  const hoje = dia(0);
  if (hoje.max === null && hoje.min === null) throw new Error('a previsão veio sem as temperaturas');
  return { hoje, amanha: dia(1) };
}

/** "31° / 22°, parcialmente nublado, chance de chuva: 40%" */
function textoDoDia(d) {
  if (!d) return '';
  const partes = [];
  if (d.max !== null || d.min !== null) partes.push(`${d.max ?? '?'}° / ${d.min ?? '?'}°`);
  if (d.condicao) partes.push(d.condicao);
  if (d.chuva !== null) partes.push(`chance de chuva: ${d.chuva}%`);
  return partes.join(', ');
}

// os caracteres de controle e os invisíveis: um nome de cidade é uma linha só
// eslint-disable-next-line no-control-regex -- é para tirar os caracteres de controle mesmo
const INVISIVEIS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
const NAO_ENTENDI = 'não entendi esse lugar: escolha a cidade de novo';
/** Um lugar que a pessoa escolheu (o que `procurar` devolveu e a página guardou), conferido de novo: { nome, lat, lon }, ou null. */
function lerLugar(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const nome = typeof x.nome === 'string' ? x.nome.slice(0, 400).replace(INVISIVEIS, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  const grau = (v, max) => (typeof v === 'number' && Math.abs(v) <= max ? Math.round(v * 100) / 100 : null);
  const lat = grau(x.lat, 90);
  const lon = grau(x.lon, 180);
  return nome && lat !== null && lon !== null ? { nome, lat, lon } : null;
}

/**
 * A previsão de uma capital da lista (o nome) ou de um lugar escolhido ({ nome, lat, lon }), e a procura de uma cidade.
 * `http`: o mesmo do nó "http" das automações; `buscar`: a rede da busca na internet (trocáveis nos testes).
 * `achar(nome)`: a cidade que um nome escrito quer dizer (o --cidade de um comando), sem ninguém para escolher na lista.
 * @returns {{ previsao: (lugar) => Promise<{ cidade: string, hoje: object, amanha: object, de: number }>, procurar, achar, cidades }}
 */
function criarTempo({
  http = (url, o) => require('./automacoes/motor').httpPadrao(url, o),
  buscar = (url, o) => require('./tools/pesquisaTools').buscarNaRede(url, o),
  agora = () => Date.now(),
} = {}) {
  const cache = new Map();
  // v0.115.0: um tropeço (a conexão não abriu, o serviço com problema ou calado por 2,5 s) ganha outra tentativa, no mesmo prazo
  const naPrevisao = comOutraTentativa(async (url, { prazoMs, signal }) => {
    const r = await http(url, { metodo: 'GET', timeoutMs: prazoMs, signal });
    if (!r || !r.status) throw Object.assign(new Error('sem conexão com a previsão do tempo agora'), { passageiro: true });
    if (r.status >= 500) throw Object.assign(new Error(`a previsão do tempo não respondeu bem (HTTP ${r.status})`), { passageiro: true });
    return r;
  });
  const pedir = (url) => naPrevisao(url, { prazoMs: PRAZO_MS });
  const nasCidades = comOutraTentativa(buscar);
  async function previsao(pedido) {
    const c = typeof pedido === 'object' ? lerLugar(pedido) : acharCidade(String(pedido || '').slice(0, 60)); // um nome solto: só as capitais
    if (!c) throw Object.assign(new Error(NAO_ENTENDI), { status: 400 });
    const chave = `${c.lat},${c.lon}`;
    const guardado = cache.get(chave);
    if (guardado && agora() - guardado.de < CACHE_MS) return { ...guardado, cidade: c.nome };
    let r = await pedir(enderecoDaPrevisao(c));
    // um código do tempo que o serviço não aceite não derruba a previsão: pede de novo sem ele
    if (r.status === 400) r = await pedir(enderecoDaPrevisao(c, { comCodigo: false }));
    if (!r.ok) throw new Error(`a previsão do tempo não respondeu bem (HTTP ${r.status})`);
    let json;
    try { json = JSON.parse(r.texto); } catch { throw new Error('a previsão veio estragada'); }
    const dados = { cidade: c.nome, ...lerPrevisao(json), de: agora() };
    cache.set(chave, dados);
    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
    return dados;
  }
  /** As cidades com esse nome (src/pesquisa/clima.js), para a pessoa escolher a dela. */
  const procurar = (nome) => require('./pesquisa/clima').procurarCidades(nasCidades, nome);
  /** Uma capital da lista, ou a mais provável com esse nome: { nome, onde, lat, lon } (`onde` vazio: uma capital). */
  async function achar(nome) {
    const escrito = String(nome || '').slice(0, 60);
    try { return { ...acharCidade(escrito), onde: '' }; } catch { /* não é uma capital */ }
    const [lugar] = await procurar(escrito);
    if (!lugar) throw Object.assign(new Error(`não achei a cidade "${escrito.replace(INVISIVEIS, ' ')}": confira o nome, ou diga o estado junto (Santa Cruz, RN)`), { status: 404 });
    return lugar;
  }
  return { previsao, procurar, achar, cidades: () => CIDADES };
}

/**
 * O /api/tempo, igual no site e na versão web: sem nada, as capitais; `procurar`, as cidades com esse nome; `cidade` (uma
 * capital) ou `lugar` (o que a pessoa escolheu), a previsão. @returns {Promise<{ status: number, dados: object }>}
 */
async function rota(servico, { procurar, cidade, lugar }) {
  const erro = (status, texto) => ({ status, dados: { erro: texto } });
  try {
    if (procurar !== undefined) {
      const nome = typeof procurar === 'string' ? procurar.trim() : '';
      if (nome.length < 2 || nome.length > 60) return erro(400, 'escreva o nome da cidade');
      return { status: 200, dados: { lugares: await servico.procurar(nome) } };
    }
    if (cidade === undefined && lugar === undefined) return { status: 200, dados: { cidades: servico.cidades() } };
    if (lugar === undefined && (typeof cidade !== 'string' || !cidade.trim() || cidade.length > 60)) return erro(400, 'escolha a cidade');
    if (lugar !== undefined && !lerLugar(lugar)) return erro(400, NAO_ENTENDI);
    const p = await servico.previsao(lugar === undefined ? cidade : lugar);
    return { status: 200, dados: { cidade: p.cidade, hoje: p.hoje, amanha: p.amanha, de: new Date(p.de).toISOString() } };
  } catch (e) {
    const texto = semControlesInvisiveis(String((e && e.message) || 'falhou')).slice(0, 300);
    return erro((e && e.status) || (/fora da lista/.test(texto) ? 400 : 502), texto);
  }
}

module.exports = { criarTempo, rota, lerLugar, enderecoDaPrevisao, lerPrevisao, textoDoDia, condicao, HOST, CACHE_MS };
