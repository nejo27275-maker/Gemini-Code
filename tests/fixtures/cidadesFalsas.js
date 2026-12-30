'use strict';
// tests/fixtures/cidadesFalsas.js (v0.114.0) — o serviço de cidades e a previsão do Open-Meteo, de mentira, no formato das respostas
// de verdade, para os testes da escolha de cidade (Meu dia e Automações). Os lugares e os números daqui são do teste.
const lugar = (name, admin1, latitude, longitude, population, extra = {}) => ({ name, admin1, latitude, longitude, population, country: 'Brasil', country_code: 'BR', feature_code: 'PPLA2', timezone: 'America/Sao_Paulo', ...extra });
const CIDADES = [
  lugar('Santa Cruz do Sul', 'Rio Grande do Sul', -29.71749, -52.42746, 119997),
  lugar('Santa Cruz', 'Rio Grande do Norte', -6.22944, -36.02278, 29000),
  lugar('Santa Cruz', 'Pernambuco', -8.24, -40.34, 13000),
  // o nome é texto de fora: na página, nunca vira HTML
  lugar('<img src=x onerror=alert(1)>', 'Bahia', -12.5, -40.5, 500),
];
const DIAS = { time: ['2026-12-30', '2026-12-31'], weather_code: [2, 61], temperature_2m_max: [31.4, 29.6], temperature_2m_min: [22.2, 21.4], precipitation_probability_max: [40, 85] };

/** @returns {{ http, buscar, pedidos: string[], foraDoAr: boolean }} as duas redes que o criarTempo (src/tempo.js) usa */
function openMeteoFalso() {
  const f = { pedidos: [], foraDoAr: false };
  const responder = (url) => {
    f.pedidos.push(url);
    const u = new URL(url);
    if (u.hostname === 'api.open-meteo.com') return JSON.stringify({ daily: DIAS });
    if (u.hostname !== 'geocoding-api.open-meteo.com') throw new Error(`endereço fora do teste: ${u.hostname}`);
    const nome = u.searchParams.get('name').toLowerCase();
    return JSON.stringify({ results: nome === 'imagem' ? CIDADES.slice(3) : CIDADES.filter((c) => c.name.toLowerCase().startsWith(nome)) });
  };
  f.http = async (url) => (f.foraDoAr ? { status: 0, ok: false, erro: 'ECONNREFUSED' } : { status: 200, ok: true, texto: responder(url), tipo: 'application/json' });
  f.buscar = async (url) => { if (f.foraDoAr) throw new Error('sem conexão'); return responder(url); };
  return f;
}
module.exports = { openMeteoFalso, CIDADES, DIAS };
