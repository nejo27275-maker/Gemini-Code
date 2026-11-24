'use strict';
// v0.70.0: a previsão do tempo da página "Meu dia" (src/tempo.js e /api/tempo). O que precisa valer:
//   - só as capitais da lista (a latitude e a longitude com 2 casas); outra cidade é erro, sem pedido nenhum;
//   - só o endereço fixo do Open-Meteo, pelo mesmo caminho seguro do nó "http" das automações;
//   - cada número da resposta é conferido (um valor estranho vira "sem dado", nunca texto da resposta);
//   - o código do tempo vira palavras; se o serviço recusar o código (HTTP 400), a previsão vem sem ele;
//   - 30 minutos de cache por cidade (abrir a página de novo não pede de novo).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-tempo-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/tempo');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const RESPOSTA = {
  daily: {
    time: ['2026-11-24', '2026-11-25'], weather_code: [2, 61],
    temperature_2m_max: [31.4, 29.6], temperature_2m_min: [22.2, 21.5], precipitation_probability_max: [40, 85],
  },
};
function falso(respostas) {
  const pedidos = [];
  const fila = [...respostas];
  const http = async (url, o) => { pedidos.push({ url, o }); const r = fila.length > 1 ? fila.shift() : fila[0]; return typeof r === 'function' ? r(url) : r; };
  return { http, pedidos };
}
const ok = (json) => ({ status: 200, ok: true, texto: typeof json === 'string' ? json : JSON.stringify(json), tipo: 'application/json' });

test('o endereço: só o host fixo, a latitude e a longitude com 2 casas, hoje e amanhã', () => {
  const u = new URL(T.enderecoDaPrevisao({ lat: -23.5505, lon: -46.6333 }));
  assert.equal(u.origin, 'https://api.open-meteo.com');
  assert.equal(u.pathname, '/v1/forecast');
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    latitude: '-23.55', longitude: '-46.63', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto', forecast_days: '2',
  });
  assert.equal(new URL(T.enderecoDaPrevisao({ lat: 1, lon: 2 }, { comCodigo: false })).searchParams.get('daily'), 'temperature_2m_max,temperature_2m_min,precipitation_probability_max');
});

test('a resposta: os números conferidos, o código do tempo em palavras, o texto do dia', () => {
  assert.deepEqual(T.lerPrevisao(RESPOSTA), {
    hoje: { max: 31, min: 22, chuva: 40, condicao: 'parcialmente nublado' },
    amanha: { max: 30, min: 22, chuva: 85, condicao: 'chuva' },
  });
  // valores estranhos viram "sem dado"; um texto nunca passa como número
  const estranho = T.lerPrevisao({ daily: { temperature_2m_max: [30, 99], temperature_2m_min: ['<script>', 20], precipitation_probability_max: [-5, 101], weather_code: [42, 'x'] } });
  assert.deepEqual(estranho.hoje, { max: 30, min: null, chuva: null, condicao: '' });
  assert.deepEqual(estranho.amanha, { max: null, min: 20, chuva: null, condicao: '' });
  // hoje sem nenhuma temperatura que preste: "não consegui", nunca "?° / ?°"
  assert.throws(() => T.lerPrevisao({ daily: { temperature_2m_max: [99], temperature_2m_min: ['<b>'] } }), /sem as temperaturas/);
  assert.throws(() => T.lerPrevisao({}), /formato inesperado/);
  assert.throws(() => T.lerPrevisao({ daily: { temperature_2m_max: [], temperature_2m_min: [] } }), /sem as temperaturas/);
  for (const [c, nome] of [[0, 'céu limpo'], [3, 'nublado'], [45, 'neblina'], [53, 'garoa'], [81, 'pancadas de chuva'], [95, 'trovoadas'], [99, 'trovoadas com granizo'], [7, '']]) assert.equal(T.condicao(c), nome, String(c));
  assert.equal(T.textoDoDia({ max: 31, min: 22, chuva: 40, condicao: 'chuva' }), '31° / 22°, chuva 40%, chuva');
  assert.equal(T.textoDoDia({ max: 31, min: null, chuva: null, condicao: '' }), '31° / ?°');
});

test('a previsão: só as capitais (outra cidade é erro, sem pedido); 30 minutos de cache por cidade', async () => {
  const f = falso([ok(RESPOSTA)]);
  let agora = 1000;
  const tempo = T.criarTempo({ http: f.http, agora: () => agora });
  const a = await tempo.previsao('sao paulo');
  assert.equal(a.cidade, 'São Paulo');
  assert.deepEqual(a.hoje, { max: 31, min: 22, chuva: 40, condicao: 'parcialmente nublado' });
  assert.match(f.pedidos[0].url, /latitude=-23\.55&longitude=-46\.63/);
  assert.equal(f.pedidos[0].o.metodo, 'GET');
  await tempo.previsao('São Paulo');
  assert.equal(f.pedidos.length, 1, 'do cache');
  agora += T.CACHE_MS + 1;
  await tempo.previsao('São Paulo');
  assert.equal(f.pedidos.length, 2, 'o cache venceu');
  await assert.rejects(tempo.previsao('Campinas'), /fora da lista/);
  await assert.rejects(tempo.previsao('https://evil.example/'), /fora da lista/);
  assert.equal(f.pedidos.length, 2, 'cidade fora da lista: nenhum pedido');
  assert.equal(tempo.cidades().length, 27);
});

test('a previsão: o código recusado (HTTP 400) pede de novo sem ele; sem rede e resposta estragada viram erro claro', async () => {
  const f = falso([{ status: 400, ok: false, texto: '{"error":true}' }, ok({ daily: { temperature_2m_max: [30, 31], temperature_2m_min: [20, 21], precipitation_probability_max: [10, 20] } })]);
  const p = await T.criarTempo({ http: f.http }).previsao('Recife');
  assert.equal(p.hoje.condicao, '');
  assert.equal(p.hoje.max, 30);
  assert.ok(!new URL(f.pedidos[1].url).searchParams.get('daily').includes('weather_code'));
  await assert.rejects(T.criarTempo({ http: falso([{ status: 0, ok: false, erro: 'ECONNREFUSED' }]).http }).previsao('Recife'), /sem conexão/);
  await assert.rejects(T.criarTempo({ http: falso([{ status: 503, ok: false, texto: '' }]).http }).previsao('Recife'), /HTTP 503/);
  await assert.rejects(T.criarTempo({ http: falso([ok('{estragado')]).http }).previsao('Recife'), /estragada/);
});

test('site: /api/tempo dá a lista das capitais, a previsão da escolhida e recusa outra cidade', async (t) => {
  const site = require('../src/site/servidor');
  const token = 'p'.repeat(32);
  const f = falso([ok(RESPOSTA)]);
  const s = site.criarServidorSite({ token, tempo: T.criarTempo({ http: f.http }), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const pedir = (corpo, comToken = true) => new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo));
    const req = http.request({ host: '127.0.0.1', port: porta, path: '/api/tempo', method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, ...(comToken ? { authorization: `Bearer ${token}` } : {}) } }, (res) => {
      let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => resolve({ status: res.statusCode, j: JSON.parse(c) }));
    });
    req.on('error', reject);
    req.end(dados);
  });
  assert.equal((await pedir({ cidade: 'Recife' }, false)).status, 401);
  const lista = await pedir({});
  assert.equal(lista.status, 200, 'sem cidade: a lista das capitais');
  assert.equal(lista.j.cidades.length, 27);
  assert.ok(lista.j.cidades.includes('São Paulo'));
  assert.equal((await pedir({ cidade: '' })).status, 400);
  assert.equal((await pedir({ cidade: 42 })).status, 400);
  const r = await pedir({ cidade: 'Recife' });
  assert.equal(r.status, 200);
  assert.deepEqual({ cidade: r.j.cidade, hoje: r.j.hoje }, { cidade: 'Recife', hoje: { max: 31, min: 22, chuva: 40, condicao: 'parcialmente nublado' } });
  const fora = await pedir({ cidade: 'Atlântida' });
  assert.equal(fora.status, 400);
  assert.match(fora.j.erro, /fora da lista/);
  assert.equal((await pedir({ cidade: 'x'.repeat(200) })).status, 400);
  assert.equal(f.pedidos.length, 1);
});
