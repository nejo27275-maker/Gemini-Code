// src/tempo.js (v0.70.0) — a previsão do tempo de hoje e de amanhã para a página "Meu dia": o Open-Meteo (sem chave),
// só para as capitais da lista das automações (src/automacoes/fluxos.js: a latitude e a longitude com 2 casas; nada
// mais sobre a pessoa sai), pelo mesmo caminho seguro do nó "http" (src/redeSegura.js), com prazo e um cache de 30
// minutos por cidade (abrir a página de novo não pede de novo). O número de cada dia vem conferido: um valor estranho
// vira "sem dado", nunca texto da resposta.
'use strict';

const { CIDADES, cidade: acharCidade } = require('./automacoes/fluxos');

const HOST = 'api.open-meteo.com';
const CACHE_MS = 30 * 60 * 1000;
const PRAZO_MS = 12000;

// o código do tempo de cada dia (a tabela da OMM que o Open-Meteo usa), em palavras
const CONDICOES = [
  [[0], 'céu limpo'], [[1], 'quase limpo'], [[2], 'parcialmente nublado'], [[3], 'nublado'], [[45, 48], 'neblina'],
  [[51, 53, 55, 56, 57], 'garoa'], [[61, 63, 65, 66, 67], 'chuva'], [[71, 73, 75, 77, 85, 86], 'neve'],
  [[80, 81, 82], 'pancadas de chuva'], [[95], 'trovoadas'], [[96, 99], 'trovoadas com granizo'],
];
const POR_CODIGO = new Map(CONDICOES.flatMap(([codigos, nome]) => codigos.map((c) => [c, nome])));
const condicao = (codigo) => (Number.isInteger(codigo) ? POR_CODIGO.get(codigo) || '' : '');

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

/** "31° / 22°, chuva 40%, parcialmente nublado" */
function textoDoDia(d) {
  if (!d) return '';
  const partes = [];
  if (d.max !== null || d.min !== null) partes.push(`${d.max ?? '?'}° / ${d.min ?? '?'}°`);
  if (d.chuva !== null) partes.push(`chuva ${d.chuva}%`);
  if (d.condicao) partes.push(d.condicao);
  return partes.join(', ');
}

/**
 * A previsão de uma capital da lista. `http`: o mesmo do nó "http" das automações (trocável nos testes).
 * @returns {Promise<{ cidade: string, hoje: object, amanha: object, de: number }>}
 */
function criarTempo({ http = (url, o) => require('./automacoes/motor').httpPadrao(url, o), agora = () => Date.now() } = {}) {
  const cache = new Map();
  async function pedir(url) {
    const r = await http(url, { metodo: 'GET', timeoutMs: PRAZO_MS });
    if (!r || !r.status) throw new Error('sem conexão com a previsão do tempo agora');
    return r;
  }
  async function previsao(nome) {
    const c = acharCidade(String(nome || '').slice(0, 60)); // fora da lista: erro (só as capitais)
    const guardado = cache.get(c.nome);
    if (guardado && agora() - guardado.de < CACHE_MS) return guardado;
    let r = await pedir(enderecoDaPrevisao(c));
    // um código do tempo que o serviço não aceite não derruba a previsão: pede de novo sem ele
    if (r.status === 400) r = await pedir(enderecoDaPrevisao(c, { comCodigo: false }));
    if (!r.ok) throw new Error(`a previsão do tempo não respondeu bem (HTTP ${r.status})`);
    let json;
    try { json = JSON.parse(r.texto); } catch { throw new Error('a previsão veio estragada'); }
    const dados = { cidade: c.nome, ...lerPrevisao(json), de: agora() };
    cache.set(c.nome, dados);
    return dados;
  }
  return { previsao, cidades: () => CIDADES.map((c) => c.nome) };
}

module.exports = { criarTempo, enderecoDaPrevisao, lerPrevisao, textoDoDia, condicao, HOST, CACHE_MS };
